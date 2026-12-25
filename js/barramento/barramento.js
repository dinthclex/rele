/**
 * barramento.js — v0.195
 *
 * Barramento novo, portado do projeto "Barramento" (v9) para JS puro, no
 * padrão deste app (sem build, sem React). Substitui bus-component.js e
 * bus-editor.js, que saíram do projeto.
 *
 * IDEIA CENTRAL (o que mantém isto leve): um barramento é um COMPONENTE comum
 * (CustomComponentObject, kind "busbar") com uma definição própria por
 * instância. Por ser um componente:
 *   - a simulação já o entende: cada via é um conjunto de terminais ligados
 *     entre si por "logicRules" (o mesmo motor de regras do Relé/Chave);
 *   - fio liga nele com a ferramenta "Fio" de sempre (clicando num terminal);
 *   - salvar/abrir sessão, Ctrl+Z, selecionar, mover, girar e apagar já
 *     funcionam, sem nenhum código especial espalhado pelo resto do app.
 *
 * O que veio do v9: traçado por pontos (polilinha) com encaixe na grade, vias
 * internas paralelas com canto em esquadria, capa (translúcida/sólida/
 * contorno/oculta), pontas (arredondada/plana/seta/seta preenchida), cor,
 * espessura automática, nomes das vias, ramos ligados via a via, união de dois
 * barramentos, derivações no meio de uma via ("via splice"), movimento
 * articulado dos vértices, destaque da via sob o cursor, interligação de
 * barramentos com quantidades de vias diferentes (via a via ou deslocada), nome
 * e terminais de cada via, giro dos terminais de um vértice e escolha da via
 * quando a capa é sólida. Na simulação, as vias energizadas aparecem acesas.
 *
 * Dados (definition.bus), sempre em coordenadas LOCAIS do componente:
 *   { vias, esp, espAuto, espessura, cor, capa, inicio, fim, nomes,
 *     alinhamento, polis: [{ id, pts: [{x, y, giro?}], ini?: {poli}, fim?: {poli} }],
 *     taps: [{ id, poli, seg, t, via }], nextId,
 *     nomesVias?: { via: nome }, semTerm?: { idDoTerminal: true }, abertos? }
 * "ini"/"fim" marcam a ponta que está ligada a outro pedaço (ramo).
 */

const BAR_KIND = 'busbar';

/** Padrões de um barramento novo — também é o que o painel edita sem nada selecionado. */
const BAR_DEFAULTS = {
  vias: 8, esp: 10, espAuto: true, espessura: 30, cor: '#ffd43b',
  capa: 'translucido', inicio: 'arredondado', fim: 'arredondado',
  nomes: true, alinhamento: 'centro',
};

const BAR_DRAW_SCRIPT = 'if (typeof barramentoDraw === "function") barramentoDraw(ctx, definition, opts);';

const BAR_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="20" height="20">
    <rect x="2.5" y="7" width="19" height="10" rx="5" fill="rgba(255,212,59,0.35)" stroke="#ffd43b" stroke-width="1.4"/>
    <path d="M5 10h14M5 12h14M5 14h14" stroke="#eee" stroke-width="1" fill="none"/>
  </svg>`;

/** Geometria calculada, guardada por objeto "bus" (cada edição cria um "bus" novo, então o cache se renova sozinho). */
const _barGeomCache = new WeakMap();

/** Via em destaque agora: { id (da definição), via } ou null. */
window._barHover = null;

// ---------------------------------------------------------------------------
// Geometria
// ---------------------------------------------------------------------------

function barClonar(bus) { return JSON.parse(JSON.stringify(bus)); }

function barEspessura(bus) {
  if (bus.espAuto === false) return Math.max(4, bus.espessura || 30);
  const folgaGrade = (bus.alinhamento === 'grade' && bus.vias % 2 === 0) ? bus.esp : 0;
  return Math.max(0, bus.vias - 1) * bus.esp + Math.max(10, bus.esp) + folgaGrade;
}

/** Deslocamento lateral da via i em relação ao eixo do traçado. */
function barOffset(bus, i) {
  if (bus.alinhamento === 'grade') return (i - Math.floor((bus.vias - 1) / 2)) * bus.esp;
  return (i - (bus.vias - 1) / 2) * bus.esp;
}

function _barNormal(a, b) {
  const dx = b.x - a.x; const dy = b.y - a.y; const l = Math.hypot(dx, dy);
  return l < 1e-9 ? null : { x: -dy / l, y: dx / l };
}

/** Polilinha paralela ao traçado, deslocada "off" — cantos em esquadria (mesma distância entre vias em qualquer direção). */
function barLanePts(pts, off) {
  const n = pts.length; const out = [];
  for (let i = 0; i < n; i++) {
    const b = pts[i];
    let n1 = i > 0 ? _barNormal(pts[i - 1], b) : null;
    let n2 = i < n - 1 ? _barNormal(b, pts[i + 1]) : null;
    if (!n1) n1 = n2;
    if (!n2) n2 = n1;
    if (!n1) { out.push({ x: b.x, y: b.y }); continue; }
    let mx = n1.x + n2.x; let my = n1.y + n2.y; const ml = Math.hypot(mx, my);
    if (ml < 1e-6) { out.push({ x: b.x + n1.x * off, y: b.y + n1.y * off }); continue; }
    mx /= ml; my /= ml;
    if (b.giro) { const a = Math.atan2(my, mx) + (b.giro * Math.PI) / 180; out.push({ x: b.x + Math.cos(a) * off, y: b.y + Math.sin(a) * off }); continue; } // terminais deste vértice girados à mão
    const k = Math.max(0.25, mx * n1.x + my * n1.y); // limita o esticão em curva muito fechada
    out.push({ x: b.x + (mx * off) / k, y: b.y + (my * off) / k });
  }
  return out;
}

/** Ponto mais próximo de P numa polilinha: { x, y, seg, t, d }. */
function barNearest(P, poly) {
  let best = null;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i]; const b = poly[i + 1];
    const dx = b.x - a.x; const dy = b.y - a.y; const l2 = dx * dx + dy * dy;
    let t = l2 < 1e-12 ? 0 : ((P.x - a.x) * dx + (P.y - a.y) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    const x = a.x + dx * t; const y = a.y + dy * t;
    const d = Math.hypot(P.x - x, P.y - y);
    if (!best || d < best.d) best = { x, y, seg: i, t, d };
  }
  if (!best && poly.length) best = { x: poly[0].x, y: poly[0].y, seg: 0, t: 0, d: Math.hypot(P.x - poly[0].x, P.y - poly[0].y) };
  return best;
}

/** Cruzamento da reta (P, direção d) com uma polilinha — o mais perto de P. Null se não cruza. */
function _barRayHit(P, d, poly) {
  let best = null;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i]; const b = poly[i + 1];
    const ex = b.x - a.x; const ey = b.y - a.y;
    const den = d.x * ey - d.y * ex;
    if (Math.abs(den) < 1e-9) continue;
    const wx = a.x - P.x; const wy = a.y - P.y;
    const u = (wx * ey - wy * ex) / den;
    const v = (wx * d.y - wy * d.x) / den;
    if (v < -0.001 || v > 1.001) continue;
    if (!best || Math.abs(u) < Math.abs(best.u)) best = { u, x: P.x + d.x * u, y: P.y + d.y * u };
  }
  return best;
}

function _barPointAt(poly, seg, t) {
  const a = poly[Math.min(seg, poly.length - 1)]; const b = poly[Math.min(seg + 1, poly.length - 1)];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * Tudo que o desenho e a parte elétrica precisam, calculado uma vez por
 * "bus": vias de cada pedaço (já esticadas até a via correspondente do pedaço
 * em que estão ligadas), junções, terminais, caixas e tamanho.
 */
function barGeom(bus) {
  const cached = _barGeomCache.get(bus);
  if (cached) return cached;

  const esp = barEspessura(bus);
  const base = {}; const vias = {};
  bus.polis.forEach((p) => {
    base[p.id] = [];
    for (let i = 0; i < bus.vias; i++) base[p.id].push(barLanePts(p.pts, barOffset(bus, i)));
    vias[p.id] = base[p.id].map((l) => l.slice());
  });

  const juncoes = [];
  bus.polis.forEach((p) => {
    ['ini', 'fim'].forEach((lado) => {
      const j = p[lado];
      if (!j || !base[j.poli]) return;
      for (let i = 0; i < bus.vias; i++) {
        const l = vias[p.id][i];
        if (l.length < 2) continue;
        const P = lado === 'ini' ? l[0] : l[l.length - 1];
        const Q = lado === 'ini' ? l[1] : l[l.length - 2];
        const hit = _barRayHit(P, { x: P.x - Q.x, y: P.y - Q.y }, base[j.poli][i]);
        if (hit) {
          // Mesma reta do 1º trecho: só troca a ponta (a via não fica enviesada).
          if (lado === 'ini') l[0] = { x: hit.x, y: hit.y }; else l[l.length - 1] = { x: hit.x, y: hit.y };
          juncoes.push({ x: hit.x, y: hit.y, via: i });
        } else {
          const near = barNearest(P, base[j.poli][i]);
          if (!near) continue;
          if (lado === 'ini') l.unshift({ x: near.x, y: near.y }); else l.push({ x: near.x, y: near.y });
          juncoes.push({ x: near.x, y: near.y, via: i });
        }
      }
    });
  });

  const r2 = (v) => Math.round(v * 100) / 100;
  const terminais = [];
  bus.polis.forEach((p) => {
    [['ini', 's'], ['fim', 'e']].forEach(([lado, tag]) => {
      if (p[lado]) return; // ponta ligada a outro pedaço: sem terminal
      for (let i = 0; i < bus.vias; i++) {
        if (bus.semTerm && bus.semTerm[`b${p.id}${tag}${i}`]) continue; // terminal desligado pela pessoa
        const l = base[p.id][i];
        const pt = lado === 'ini' ? l[0] : l[l.length - 1];
        terminais.push({ id: `b${p.id}${tag}${i}`, x: r2(pt.x), y: r2(pt.y), via: i, poli: p.id, lado });
      }
    });
  });
  (bus.taps || []).forEach((t) => {
    const l = base[t.poli] && base[t.poli][t.via];
    if (!l) return;
    const pt = _barPointAt(l, t.seg, t.t);
    terminais.push({ id: `t${t.id}`, x: r2(pt.x), y: r2(pt.y), via: t.via, tap: true });
  });

  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  const caixas = [];
  const r = esp / 2 + 2;
  bus.polis.forEach((p) => {
    for (let i = 0; i < p.pts.length - 1; i++) {
      const a = p.pts[i]; const b = p.pts[i + 1];
      const x0 = Math.min(a.x, b.x) - r; const y0 = Math.min(a.y, b.y) - r;
      const x1 = Math.max(a.x, b.x) + r; const y1 = Math.max(a.y, b.y) + r;
      caixas.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
      minX = Math.min(minX, x0); minY = Math.min(minY, y0); maxX = Math.max(maxX, x1); maxY = Math.max(maxY, y1);
    }
  });
  if (!caixas.length) { minX = -r; minY = -r; maxX = r; maxY = r; caixas.push({ x: -r, y: -r, width: 2 * r, height: 2 * r }); }

  const g = {
    esp, base, vias, juncoes, terminais, caixas,
    largura: Math.max(2 * Math.max(Math.abs(minX), Math.abs(maxX)), 10),
    altura: Math.max(2 * Math.max(Math.abs(minY), Math.abs(maxY)), 10),
  };
  _barGeomCache.set(bus, g);
  return g;
}

/** Preenche a definição do componente a partir de "bus" (troca as propriedades por objetos NOVOS — o Ctrl+Z guarda os antigos). */
function barAplicar(def, bus) {
  const g = barGeom(bus);
  def.kind = BAR_KIND;
  def.name = def.name || 'Barramento';
  def.bus = bus;
  def.terminals = g.terminais.map((t) => ({ id: t.id, x: t.x, y: t.y }));
  const porVia = {};
  g.terminais.forEach((t) => { (porVia[t.via] = porVia[t.via] || []).push(t.id); });
  const pares = [];
  Object.keys(porVia).forEach((v) => {
    const ids = porVia[v];
    for (let k = 1; k < ids.length; k++) pares.push([ids[0], ids[k]]);
  });
  def.logicRules = [{ when: [], connect: pares }];
  def.boxes = g.caixas;
  def.width = g.largura;
  def.height = g.altura;
  def.contacts = [];
  def.sources = [];
  def.hideVoltages = true;
  def.drawScript = BAR_DRAW_SCRIPT;
  return def;
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------

/** Contorno único de um pedaço (laterais + cantos redondos + pontas) — portado de canvasUtils.js do v9. */
function _barTraceOutline(ctx, points, radius) {
  const n = points.length;
  if (n < 2) return;
  const dirs = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x; const dy = points[i + 1].y - points[i].y;
    const len = Math.hypot(dx, dy) || 1e-6;
    const nx = -dy / len; const ny = dx / len;
    dirs.push({ nx, ny, angle: Math.atan2(ny, nx) });
  }
  const shortArc = (cx, cy, from, to) => {
    let diff = to - from;
    while (diff <= -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    ctx.arc(cx, cy, radius, from, from + diff, diff < 0);
  };
  // Canto i (entre os trechos i-1 e i): por fora, arco; por dentro, o encontro das duas laterais (um arco ali faria um laço).
  const curva = (i) => dirs[i - 1].nx * dirs[i].ny - dirs[i - 1].ny * dirs[i].nx; // > 0: o lado +n é o de dentro
  const dentro = (i, lado) => { const a = dirs[i - 1]; const b = dirs[i]; const mx = a.nx + b.nx; const my = a.ny + b.ny; const k = (2 * radius) / Math.max(0.2, mx * mx + my * my); ctx.lineTo(points[i].x + mx * k * lado, points[i].y + my * k * lado); };
  const first = points[0]; const d0 = dirs[0];
  ctx.moveTo(first.x + d0.nx * radius, first.y + d0.ny * radius);
  for (let i = 0; i < n - 1; i++) {
    const d = dirs[i]; const p2 = points[i + 1];
    if (i < n - 2 && curva(i + 1) > 1e-6) { dentro(i + 1, 1); continue; }
    ctx.lineTo(p2.x + d.nx * radius, p2.y + d.ny * radius);
    if (i < n - 2) shortArc(p2.x, p2.y, d.angle, dirs[i + 1].angle);
  }
  const last = points[n - 1]; const dLast = dirs[n - 2];
  ctx.arc(last.x, last.y, radius, dLast.angle, dLast.angle - Math.PI, true);
  for (let i = n - 2; i >= 0; i--) {
    const d = dirs[i]; const p1 = points[i];
    if (i > 0 && curva(i) < -1e-6) { dentro(i, -1); continue; }
    ctx.lineTo(p1.x - d.nx * radius, p1.y - d.ny * radius);
    if (i > 0) shortArc(p1.x, p1.y, d.angle + Math.PI, dirs[i - 1].angle + Math.PI);
  }
  ctx.arc(first.x, first.y, radius, d0.angle + Math.PI, d0.angle, true);
  ctx.closePath();
}

/** Ponta do barramento (plana/seta/seta preenchida) — portado de drawBusEndCap do v9. A arredondada já sai junto com a capa. */
function _barPonta(ctx, fim, antes, estilo, esp, cor) {
  const dx = fim.x - antes.x; const dy = fim.y - antes.y;
  if (!Math.hypot(dx, dy)) return;
  ctx.save();
  ctx.translate(fim.x, fim.y);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.fillStyle = cor; ctx.strokeStyle = cor;
  if (estilo === 'plano') {
    ctx.beginPath(); ctx.moveTo(0, -esp / 2); ctx.lineTo(0, esp / 2); ctx.lineWidth = 3; ctx.stroke();
  } else if (estilo === 'seta') {
    const al = Math.max(16, esp * 0.9); const aw = Math.max(12, esp * 0.7);
    ctx.beginPath(); ctx.moveTo(-al, -aw); ctx.lineTo(0, 0); ctx.lineTo(-al, aw);
    ctx.lineWidth = Math.max(6, esp * 0.3); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
  } else if (estilo === 'seta_preenchida') {
    const al = Math.max(19, esp * 1.05); const aw = Math.max(14, esp * 0.82);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-al, -aw); ctx.lineTo(-al, aw); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/**
 * Desenha um barramento em coordenadas locais. "viaHL" = via em destaque (-1 =
 * nenhuma), "acesas" = Set das vias energizadas. Usado pelo componente na grade
 * e pela prévia do traçado.
 */
function barDesenhar(ctx, bus, viaHL, acesas) {
  const g = barGeom(bus);
  const r = g.esp / 2;
  const cor = bus.cor || '#ffd43b';
  const alpha0 = ctx.globalAlpha;
  const capa = bus.capa || 'translucido';

  // Trechos com a capa ABERTA (como "uncoveredSegments" do v9): bus.abertos
  // = { "idDoPedaço:índiceDoTrecho": true }. Num trecho aberto a capa some e
  // fica só um contorno tracejado apagado — as vias aparecem mesmo com a capa
  // sólida no resto.
  const abertos = bus.abertos || {};
  const aberto = (pid, i) => !!abertos[`${pid}:${i}`];

  // Capa: UMA forma só (união dos trechos fechados, cantos e pontas redondas,
  // todos no mesmo sentido) — pintada de uma vez, o translúcido não escurece
  // onde os pedaços se sobrepõem (ramo entrando no tronco, cantos).
  const capaPreenchida = (opacidade) => {
    ctx.beginPath();
    bus.polis.forEach((p) => {
      const pts = p.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        if (aberto(p.id, i)) continue;
        const a = pts[i]; const b = pts[i + 1]; const n = _barNormal(a, b);
        if (!n) continue;
        ctx.moveTo(a.x + n.x * r, a.y + n.y * r);
        ctx.lineTo(a.x - n.x * r, a.y - n.y * r);
        ctx.lineTo(b.x - n.x * r, b.y - n.y * r);
        ctx.lineTo(b.x + n.x * r, b.y + n.y * r);
        ctx.closePath();
      }
      pts.forEach((pt, i) => {
        const antesFechado = i > 0 && !aberto(p.id, i - 1);
        const depoisFechado = i < pts.length - 1 && !aberto(p.id, i);
        if (!antesFechado && !depoisFechado) return; // vértice só de trechos abertos: sem tampa
        const lado = i === 0 ? 'ini' : (i === pts.length - 1 ? 'fim' : null);
        const redondo = !lado || p[lado] || bus[lado === 'ini' ? 'inicio' : 'fim'] === 'arredondado';
        if (redondo) { ctx.moveTo(pt.x + r, pt.y); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); }
      });
    });
    ctx.fillStyle = cor;
    ctx.globalAlpha = alpha0 * opacidade;
    ctx.fill();
    ctx.globalAlpha = alpha0;
  };
  const desenharVias = () => {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const ligada of acesas && acesas.size ? [false, true] : [false]) {
      const cor2 = ligada ? '#ffca28' : '#ececec'; ctx.strokeStyle = cor2; ctx.lineWidth = ligada ? 2.2 : 1.2;
      ctx.beginPath();
      bus.polis.forEach((p) => {
        g.vias[p.id].forEach((l, i) => {
          if (i === viaHL || !!(acesas && acesas.has(i)) !== ligada) return;
          l.forEach((pt, k) => { if (k === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
        });
      });
      ctx.stroke();
      ctx.fillStyle = cor2;
      g.juncoes.forEach((j) => { if (j.via !== viaHL && !!(acesas && acesas.has(j.via)) === ligada) { ctx.beginPath(); ctx.arc(j.x, j.y, ligada ? 2.4 : 1.8, 0, Math.PI * 2); ctx.fill(); } });
    }
  };

  if (capa === 'solido') {
    // Sólida: a capa cobre as vias (como num cabo de verdade); nos trechos abertos elas aparecem.
    desenharVias();
    capaPreenchida(1);
  } else if (capa === 'translucido') {
    capaPreenchida(0.32);
    desenharVias();
  } else if (capa === 'contorno' || capa === 'contorno_liso') {
    ctx.save();
    ctx.strokeStyle = cor; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    if (capa === 'contorno') ctx.setLineDash([Math.max(2, g.esp * 0.18), Math.max(1.5, g.esp * 0.11)]);
    bus.polis.forEach((p) => { ctx.beginPath(); _barTraceOutline(ctx, p.pts, r); ctx.stroke(); });
    ctx.restore();
    desenharVias();
  } else {
    desenharVias(); // oculta: só as vias
  }

  // Contorno dos trechos abertos.
  if (capa !== 'oculta' && Object.keys(abertos).length) {
    ctx.save();
    ctx.strokeStyle = cor; ctx.globalAlpha = alpha0 * 0.55; ctx.lineWidth = 1.2;
    ctx.setLineDash([Math.max(2, g.esp * 0.25), Math.max(1.5, g.esp * 0.18)]);
    ctx.beginPath();
    bus.polis.forEach((p) => {
      for (let i = 0; i < p.pts.length - 1; i++) {
        if (!aberto(p.id, i)) continue;
        const a = p.pts[i]; const b = p.pts[i + 1]; const n = _barNormal(a, b);
        if (!n) continue;
        ctx.moveTo(a.x + n.x * r, a.y + n.y * r); ctx.lineTo(b.x + n.x * r, b.y + n.y * r);
        ctx.moveTo(a.x - n.x * r, a.y - n.y * r); ctx.lineTo(b.x - n.x * r, b.y - n.y * r);
      }
    });
    ctx.stroke();
    ctx.restore();
  }

  // Pontas não arredondadas.
  if (capa !== 'oculta') {
    bus.polis.forEach((p) => {
      const pts = p.pts;
      if (pts.length < 2) return;
      if (!p.ini && bus.inicio !== 'arredondado') _barPonta(ctx, pts[0], pts[1], bus.inicio, g.esp, cor);
      if (!p.fim && bus.fim !== 'arredondado') _barPonta(ctx, pts[pts.length - 1], pts[pts.length - 2], bus.fim, g.esp, cor);
    });
  }
  if (viaHL >= 0 && viaHL < bus.vias) {
    ctx.strokeStyle = '#7fd3f9'; ctx.lineWidth = 2.4;
    ctx.beginPath();
    bus.polis.forEach((p) => {
      g.vias[p.id][viaHL].forEach((pt, k) => { if (k === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
    });
    ctx.stroke();
    ctx.fillStyle = '#7fd3f9';
    g.juncoes.forEach((j) => { if (j.via === viaHL) { ctx.beginPath(); ctx.arc(j.x, j.y, 2.6, 0, Math.PI * 2); ctx.fill(); } });
  }

  // Terminais (pontas livres e derivações) + nomes das vias.
  const tr = ctx.getTransform ? ctx.getTransform() : null;
  const escala = tr ? Math.hypot(tr.a, tr.b) : 1;
  const raio = Math.min(3, Math.max(1.6, bus.esp * 0.32));
  g.terminais.forEach((t) => {
    ctx.beginPath(); ctx.arc(t.x, t.y, raio, 0, Math.PI * 2);
    ctx.fillStyle = acesas && acesas.has(t.via) ? '#ffca28' : '#1e1e1e'; ctx.fill();
    ctx.strokeStyle = t.via === viaHL ? '#7fd3f9' : (t.tap ? '#ffb74d' : '#4caf50');
    ctx.lineWidth = 1.2; ctx.stroke();
  });
  if (bus.nomes !== false && escala * bus.esp >= 7) {
    ctx.fillStyle = '#cfcfcf';
    ctx.font = `${Math.max(4, Math.min(7, bus.esp * 0.6))}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    g.terminais.forEach((t) => { // o nome sai do terminal para fora, no sentido da ponta
      if (t.tap) return;
      const p = bus.polis.find((q) => q.id === t.poli);
      if (!p || p.pts.length < 2) return;
      const a = t.lado === 'ini' ? p.pts[0] : p.pts[p.pts.length - 1];
      const b = t.lado === 'ini' ? p.pts[1] : p.pts[p.pts.length - 2];
      const ang = Math.atan2(a.y - b.y, a.x - b.x); const vira = Math.cos(ang) < -0.01;
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(vira ? ang + Math.PI : ang); ctx.textAlign = vira ? 'right' : 'left'; ctx.fillText(barNomeDaVia(bus, t.via), (vira ? -1 : 1) * (raio + 4), 0); ctx.restore();
    });
  }
}

function barNomeDaVia(bus, via) { return (bus.nomesVias && bus.nomesVias[via]) || String(via + 1); }

/** Chamado pelo drawScript de cada barramento colocado na grade. */
function barramentoDraw(ctx, definition, opts) {
  if (!definition || !definition.bus) return;
  const hv = window._barHover; let acesas = null;
  if (opts && opts.tensoes && (typeof appSettings === 'undefined' || appSettings.highlightEnergizedWires !== false)) {
    acesas = new Set(); for (const t of barGeom(definition.bus).terminais) if (!(opts.flutuando && opts.flutuando.has(t.id)) && Math.abs(opts.tensoes.get(t.id) || 0) > 0.3) acesas.add(t.via);
  }
  barDesenhar(ctx, definition.bus, hv && hv.id === definition.id ? hv.via : -1, acesas);
}

// ---------------------------------------------------------------------------
// Objetos na grade
// ---------------------------------------------------------------------------

function barObjetos(engine) {
  return (engine.objects || []).filter((o) => o instanceof CustomComponentObject && o.definition && o.definition.kind === BAR_KIND && o.definition.bus);
}

function barParaLocal(obj, w) {
  return rotatePoint90(w.x - obj.x, w.y - obj.y, (4 - (obj.rotationSteps || 0)) % 4);
}

function barParaMundo(obj, l) {
  const r = rotatePoint90(l.x, l.y, obj.rotationSteps || 0);
  return { x: obj.x + r.x, y: obj.y + r.y };
}

function _barRegistrarBase(def) {
  if (typeof componentCatalogById !== 'undefined') componentCatalogById.set(def.id, def);
}

/** Definição BASE (sem giro) deste barramento — é ela que a sessão salva. */
function barBase(obj) {
  const id = obj.definition.id;
  if (typeof componentCatalogById !== 'undefined' && componentCatalogById.has(id)) return componentCatalogById.get(id);
  if (!obj.rotationSteps) return obj.definition;
  return barAplicar({ id, name: obj.definition.name }, obj.definition.bus);
}

/** Apaga fios que ficaram apontando para um terminal que deixou de existir. Devolve quantos saíram. */
function barPodarFios(engine, obj) {
  const ids = new Set(obj.definition.terminals.map((t) => t.id));
  const antes = engine.objects.length;
  engine.objects = engine.objects.filter((o) => !(o instanceof WireObject
    && ((o.fromObject === obj && !ids.has(o.fromTerminalId)) || (o.toObject === obj && !ids.has(o.toTerminalId)))));
  return antes - engine.objects.length;
}

/** Ponta ligada (ramo) sempre em cima do eixo do pedaço em que está ligada — é o que dá o movimento articulado. */
function barReancorar(bus) {
  for (let passo = 0; passo < 2; passo++) {
    bus.polis.forEach((p) => {
      ['ini', 'fim'].forEach((lado) => {
        const j = p[lado];
        if (!j) return;
        const pai = bus.polis.find((q) => q.id === j.poli);
        if (!pai || pai === p) { delete p[lado]; return; }
        const idx = lado === 'ini' ? 0 : p.pts.length - 1;
        const near = barNearest(p.pts[idx], pai.pts);
        if (near) p.pts[idx] = { x: near.x, y: near.y };
      });
    });
  }
}

/**
 * Aplica um "bus" NOVO (já clonado e editado por quem chama) ao objeto:
 * recentra, refaz terminais/regras/caixas, reaplica o giro e avisa a
 * simulação que a topologia mudou.
 */
function barRecriar(engine, obj, bus) {
  barReancorar(bus);
  bus.taps = (bus.taps || []).filter((t) => t.via < bus.vias && bus.polis.some((p) => p.id === t.poli && t.seg < p.pts.length - 1));
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  bus.polis.forEach((p) => p.pts.forEach((pt) => {
    minX = Math.min(minX, pt.x); minY = Math.min(minY, pt.y); maxX = Math.max(maxX, pt.x); maxY = Math.max(maxY, pt.y);
  }));
  const cx = (minX + maxX) / 2; const cy = (minY + maxY) / 2;
  if (isFinite(cx) && isFinite(cy) && (Math.abs(cx) > 1e-6 || Math.abs(cy) > 1e-6)) {
    bus.polis.forEach((p) => p.pts.forEach((pt) => { pt.x -= cx; pt.y -= cy; }));
    const r = rotatePoint90(cx, cy, obj.rotationSteps || 0);
    obj.x += r.x; obj.y += r.y;
  }
  let base = barBase(obj);
  // Cópia colada (Ctrl+C/Ctrl+V) nasce apontando para a MESMA definição do
  // original: na primeira edição, este objeto ganha uma definição só dele.
  if (engine.objects.some((o) => o !== obj && o instanceof CustomComponentObject && o.definition && o.definition.id === base.id)) {
    base = { id: `busbar-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, name: base.name };
  }
  barAplicar(base, bus);
  _barRegistrarBase(base);
  obj.definition = rotateComponentDefinition(base, obj.rotationSteps || 0);
  window._topologyEditVersion = (window._topologyEditVersion || 0) + 1;
  const removidos = barPodarFios(engine, obj);
  if (engine && typeof engine.requestRender === 'function') engine.requestRender();
  return removidos;
}

/** Barramento sob um ponto do mundo: { obj, poli, near (local), d } ou null. "menos" = { obj, poli }: um pedaço que não conta. */
function barEm(engine, world, folga, menos) {
  let best = null;
  barObjetos(engine).forEach((obj) => {
    const bus = obj.definition.bus;
    const local = barParaLocal(obj, world);
    const lim = barEspessura(bus) / 2 + (folga || 0);
    bus.polis.forEach((p) => {
      if (menos && menos.obj === obj && menos.poli === p.id) return;
      const near = barNearest(local, p.pts);
      if (near && near.d <= lim && (!best || near.d < best.d)) best = { obj, poli: p.id, near, d: near.d, local };
    });
  });
  return best;
}

function _barAvisar(msg) {
  if (typeof notificationCenter !== 'undefined' && notificationCenter) notificationCenter.notify(msg);
}

/**
 * Une o barramento B dentro de "busA" (clone em edição do barramento A):
 * traz pedaços e derivações, religa em A os fios que estavam em B e tira B da
 * grade. Devolve o mapa { id antigo do pedaço de B -> id novo em A }.
 */
function barFundir(engine, objA, busA, objB) {
  const busB = objB.definition.bus;
  const mapa = {}; const mapaTap = {};
  busB.polis.forEach((p) => { mapa[p.id] = busA.nextId++; });
  busB.polis.forEach((p) => {
    const novo = { id: mapa[p.id], pts: p.pts.map((pt) => barParaLocal(objA, barParaMundo(objB, pt))) };
    if (p.ini && mapa[p.ini.poli]) novo.ini = { poli: mapa[p.ini.poli] };
    if (p.fim && mapa[p.fim.poli]) novo.fim = { poli: mapa[p.fim.poli] };
    busA.polis.push(novo);
  });
  (busB.taps || []).forEach((t) => {
    mapaTap[t.id] = busA.nextId++;
    busA.taps.push({ id: mapaTap[t.id], poli: mapa[t.poli], seg: t.seg, t: t.t, via: t.via });
  });
  const traduz = (id) => {
    const m = /^b(\d+)([se])(\d+)$/.exec(id);
    if (m) return `b${mapa[m[1]]}${m[2]}${m[3]}`;
    const k = /^t(\d+)$/.exec(id);
    return k ? `t${mapaTap[k[1]]}` : id;
  };
  engine.objects.forEach((o) => {
    if (!(o instanceof WireObject)) return;
    if (o.fromObject === objB) { o.fromObject = objA; o.fromTerminalId = traduz(o.fromTerminalId); }
    if (o.toObject === objB) { o.toObject = objA; o.toTerminalId = traduz(o.toTerminalId); }
  });
  engine.objects = engine.objects.filter((o) => o !== objB);
  Object.keys(busB.abertos || {}).forEach((k) => {
    const [pid, seg] = k.split(':');
    if (mapa[pid]) { busA.abertos = busA.abertos || {}; busA.abertos[`${mapa[pid]}:${seg}`] = true; }
  });
  return mapa;
}

/** Ao inserir (+1) ou remover (-1) um vértice depois do trecho "desde", os índices dos trechos abertos seguintes andam junto. */
function _barDeslocarAbertos(bus, poliId, desde, delta) {
  if (!bus.abertos) return;
  const novo = {};
  Object.keys(bus.abertos).forEach((k) => {
    const [pid, segTxt] = k.split(':');
    const seg = Number(segTxt);
    if (Number(pid) !== poliId || seg < desde) { novo[k] = true; return; }
    if (delta > 0) {
      if (seg === desde) { novo[`${pid}:${seg}`] = true; novo[`${pid}:${seg + 1}`] = true; } // o trecho partido continua aberto nas duas metades
      else novo[`${pid}:${seg + 1}`] = true;
    } else if (seg > desde) novo[`${pid}:${seg - 1}`] = true;
    else novo[k] = true;
  });
  bus.abertos = novo;
}

/**
 * v0.194 — "ligar um fio de fora ao barramento e se conectar a um de seus
 * fios internos" (pedido do usuário, como no v9). Chamado pela ferramenta
 * Fio (WireTool.onClick, tools.js) ANTES de procurar o terminal sob o
 * cursor: se o clique caiu numa via de um barramento e não há terminal ali,
 * cria uma derivação exatamente no ponto da via mais próxima — e o fio liga
 * nela como em qualquer terminal. A ligação é real: a derivação entra nas
 * regras de ligação da via (mesmo motor de simulação do Relé/Chave).
 */
function barAutoDerivacao(engine, world) {
  if (!engine || !world || findEndpointAt(engine, world.x, world.y)) return null; const v = barViaEm(engine, world); if (!v) return null;
  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Derivação criada no barramento');
  return { obj: v.obj, terminalId: barDerivar(engine, v.obj, v), via: v.via };
}

/** Via mais próxima de um ponto do mundo: { obj, poli, via, seg, t, d } ou null. */
function barViaEm(engine, world) {
  const hit = barEm(engine, world, 4); if (!hit) return null; const { bus } = hit.obj.definition; const g = barGeom(bus); let best = null;
  bus.polis.forEach((p) => g.base[p.id].forEach((l, via) => { const n = barNearest(hit.local, l); if (n && (!best || n.d < best.d)) best = { obj: hit.obj, poli: p.id, via, seg: n.seg, t: n.t, d: n.d }; }));
  return best && best.d <= Math.max(bus.esp * 0.6, 5) ? best : null;
}

/** Acende a via sob o cursor (ferramentas Fio e Barramento). Devolve a via ou null. */
function barRealcarVia(engine, world) {
  const v = barViaEm(engine, world); const novo = v ? { id: v.obj.definition.id, via: v.via } : null; const antigo = window._barHover;
  if ((novo && (!antigo || antigo.id !== novo.id || antigo.via !== novo.via)) || (!novo && antigo)) { window._barHover = novo; if (typeof engine.requestRender === 'function') engine.requestRender(); }
  return v;
}

/** Acrescenta uma derivação a um "bus" em edição (ou reaproveita a que já existe naquele ponto da via). Devolve o id do terminal. */
function _barPorDerivacao(bus, v) {
  const p = bus.polis.find((q) => q.id === v.poli); const a = p.pts[v.seg]; const b = p.pts[v.seg + 1]; const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ja = bus.taps.find((t) => t.poli === v.poli && t.via === v.via && t.seg === v.seg && Math.abs(t.t - v.t) * len < 2); if (ja) return `t${ja.id}`;
  const id = bus.nextId++; bus.taps.push({ id, poli: v.poli, seg: v.seg, t: v.t, via: v.via }); return `t${id}`;
}

function barDerivar(engine, obj, v) { const bus = barClonar(obj.definition.bus); const id = _barPorDerivacao(bus, v); barRecriar(engine, obj, bus); return id; }

/** Janela simples no estilo do app: título, conteúdo e botões [[texto, valor, principal], ...]. Resolve com o valor (Esc, fora ou X = null). */
function _barJanela(titulo, corpo, botoes, largura) {
  return new Promise((resolve) => {
    const o = document.createElement('div'); o.className = 'choice-dialog-overlay'; const p = document.createElement('div'); p.className = 'choice-dialog-panel'; if (largura) p.style.maxWidth = `${largura}px`; o.appendChild(p);
    const t = document.createElement('div'); t.className = 'choice-dialog-title'; t.textContent = titulo; const acoes = document.createElement('div'); acoes.className = 'choice-dialog-actions';
    const fim = (v) => { o.remove(); document.removeEventListener('keydown', tecla, true); resolve(v); }; const tecla = (e) => { if (e.key === 'Escape') { e.stopPropagation(); fim(null); } };
    botoes.forEach(([texto, valor, principal]) => { const b = document.createElement('button'); b.type = 'button'; b.className = `choice-dialog-btn${principal ? ' primary' : ''}`; b.textContent = texto; b.addEventListener('click', () => fim(typeof valor === 'function' ? valor() : valor)); acoes.appendChild(b); });
    corpo.addEventListener('bar-fim', (e) => fim(e.detail)); p.append(t, corpo, acoes); o.addEventListener('mousedown', (e) => { if (e.target === o) fim(null); }); document.addEventListener('keydown', tecla, true); document.body.appendChild(o);
  });
}

/**
 * Capa sólida e fechada: não dá para ver as vias, então pergunta em qual ligar. Devolve true se perguntou; quando a pessoa escolhe, cria a
 * derivação e chama depois(posição dela no mundo).
 */
function barPerguntarVia(engine, world, depois) {
  if (findEndpointAt(engine, world.x, world.y)) return false; const hit = barEm(engine, world, 4); if (!hit) return false; const { bus } = hit.obj.definition;
  if (bus.capa !== 'solido' || (bus.abertos || {})[`${hit.poli}:${hit.near.seg}`]) return false;
  const c = document.createElement('div'); c.className = 'bar-escolha'; for (let i = 0; i < bus.vias; i++) { const b = document.createElement('button'); b.type = 'button'; b.className = 'choice-dialog-btn'; b.textContent = bus.nomesVias && bus.nomesVias[i] ? `${i + 1} · ${bus.nomesVias[i]}` : `Via ${i + 1}`; b.addEventListener('click', () => c.dispatchEvent(new CustomEvent('bar-fim', { detail: i }))); c.appendChild(b); }
  _barInjetarCss(); _barJanela('Ligar em qual via do barramento?', c, [['Cancelar', null]]).then((via) => {
    if (via === null || !engine.objects.includes(hit.obj)) return; const n = barNearest(hit.local, barGeom(hit.obj.definition.bus).base[hit.poli][via]); if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Derivação criada no barramento');
    const id = barDerivar(engine, hit.obj, { poli: hit.poli, seg: n.seg, t: n.t, via }); const t = hit.obj.definition.terminals.find((q) => q.id === id); depois({ x: hit.obj.x + t.x, y: hit.obj.y + t.y });
  });
  return true;
}

/**
 * Janela "quais vias ligam com quais": arraste-e-solte não é preciso — clique numa via da esquerda e depois na da direita; ou use "Em ordem",
 * "Invertida" e o deslocamento. a/b: { vias, nome, nomesVias }. Devolve [[viaA, viaB], ...] ou null.
 */
function barDialogoVias(a, b) {
  const L = 24; const W = 340; const c = document.createElement('div'); c.className = 'bar-vias'; let par = Array.from({ length: a.vias }, (_, i) => (i < b.vias ? i : -1)); let desl = 0; let inv = false; let escolhida = -1;
  const topo = document.createElement('div'); topo.className = 'bar-vias-topo'; const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const conta = document.createElement('div'); conta.className = 'bar-dica'; const rol = document.createElement('div'); rol.className = 'bar-vias-rol'; rol.appendChild(svg);
  const aplicar = () => { par = par.map((_, i) => { const j = (inv ? b.vias - 1 - i : i) + desl; return j >= 0 && j < b.vias ? j : -1; }); desenhar(); };
  const nome = (q, i) => (q.nomesVias && q.nomesVias[i] ? `${i + 1} · ${q.nomesVias[i]}` : `Via ${i + 1}`); const botao = (t, title, fn) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'bar-modo'; x.textContent = t; x.title = title; x.addEventListener('click', fn); topo.appendChild(x); return x; };
  botao('Em ordem', 'Via 1 com via 1, 2 com 2…', () => { inv = false; desl = 0; aplicar(); }); botao('Invertida', 'Primeira com última', () => { inv = true; desl = 0; aplicar(); }); botao('▲', 'Desloca uma via para cima', () => { desl--; aplicar(); }); botao('▼', 'Desloca uma via para baixo', () => { desl++; aplicar(); }); botao('Limpar', 'Tira todas as ligações', () => { par = par.map(() => -1); desenhar(); });
  function desenhar() {
    const h = Math.max(a.vias, b.vias) * L + 26; svg.setAttribute('width', W); svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${W} ${h}`); svg.textContent = ''; const el = (t, at, texto) => { const x = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k of Object.keys(at)) x.setAttribute(k, at[k]); if (texto) x.textContent = texto; svg.appendChild(x); return x; };
    el('text', { x: 60, y: 14, class: 'tit' }, a.nome); el('text', { x: W - 60, y: 14, class: 'tit' }, b.nome); const y = (i) => 26 + i * L + L / 2;
    par.forEach((j, i) => { if (j >= 0) el('line', { x1: 122, y1: y(i), x2: W - 122, y2: y(j), class: 'lig' }); });
    const lado = (q, x0, dir, usado, clique) => { for (let i = 0; i < q.vias; i++) { const g = el('rect', { x: x0, y: y(i) - L / 2 + 2, width: 112, height: L - 4, rx: 4, class: `cx${usado(i) ? ' on' : ''}${!dir && i === escolhida ? ' sel' : ''}` }); g.addEventListener('click', () => clique(i)); el('text', { x: x0 + 56, y: y(i) + 4, class: 'nm' }, nome(q, i)); el('circle', { cx: dir ? x0 : x0 + 112, cy: y(i), r: 4, class: `pt${usado(i) ? ' on' : ''}` }); } };
    lado(a, 10, false, (i) => par[i] >= 0, (i) => { if (par[i] >= 0) { par[i] = -1; escolhida = -1; } else escolhida = escolhida === i ? -1 : i; desenhar(); }); lado(b, W - 122, true, (j) => par.includes(j), (j) => { if (escolhida < 0) par = par.map((x) => (x === j ? -1 : x)); else { par = par.map((x) => (x === j ? -1 : x)); par[escolhida] = j; escolhida = -1; } desenhar(); });
    conta.textContent = `${par.filter((j) => j >= 0).length} via(s) ligada(s). Clique numa via da esquerda e depois na da direita; clique numa já ligada para soltar.`;
  }
  _barInjetarCss(); c.append(topo, rol, conta); desenhar(); return _barJanela('Interligar barramentos', c, [['Cancelar', null], ['Ligar', () => par.map((j, i) => [i, j]).filter(([, j]) => j >= 0), true]], 420);
}

/** Fios que estavam nos terminais de uma ponta que vai deixar de existir (foi ligada a outro pedaço) passam para derivações logo antes dela. */
function _barSoltarPonta(engine, obj, bus, ponta, recuo) {
  const p = bus.polis.find((q) => q.id === ponta.poli); const ini = ponta.lado === 'ini'; const seg = ini ? 0 : p.pts.length - 2; const len = Math.hypot(p.pts[seg + 1].x - p.pts[seg].x, p.pts[seg + 1].y - p.pts[seg].y); const k = Math.min(0.95, recuo / Math.max(1, len)); const re = new RegExp(`^b${p.id}${ini ? 's' : 'e'}(\\d+)$`);
  for (const w of engine.objects) if (w instanceof WireObject) for (const [o, t] of [['fromObject', 'fromTerminalId'], ['toObject', 'toTerminalId']]) { const m = w[o] === obj && re.exec(w[t]); if (m) w[t] = _barPorDerivacao(bus, { poli: p.id, seg, t: ini ? k : 1 - k, via: Number(m[1]) }); }
}

/** Liga a ponta livre de um barramento a outro com o MESMO número de vias (via a via): os dois viram um só. */
function barUnirPonta(engine, obj, ponta, alvo, poliAlvo) {
  const bus = barClonar(obj.definition.bus); _barSoltarPonta(engine, obj, bus, ponta, barEspessura(alvo.definition.bus) / 2 + 12); const id = alvo === obj ? poliAlvo : barFundir(engine, obj, bus, alvo)[poliAlvo];
  bus.polis.find((q) => q.id === ponta.poli)[ponta.lado] = { poli: id }; barRecriar(engine, obj, bus);
}

/**
 * Interliga a ponta livre de um barramento com as vias de OUTRO (qualquer quantidade): cada par [via daqui, via de lá] vira um fio de verdade,
 * do terminal da ponta até uma derivação na via. A ponta recua para fora da capa do outro, para os fios ficarem à vista.
 */
function barInterligar(engine, obj, ponta, alvo, poliAlvo, pares) {
  const bus = barClonar(obj.definition.bus); const p = bus.polis.find((q) => q.id === ponta.poli); const ini = ponta.lado === 'ini'; const i = ini ? 0 : p.pts.length - 1; const viz = p.pts[ini ? 1 : i - 1]; const P = p.pts[i]; const len = Math.hypot(P.x - viz.x, P.y - viz.y) || 1; const u = { x: (P.x - viz.x) / len, y: (P.y - viz.y) / len };
  const eixo = alvo.definition.bus.polis.find((q) => q.id === poliAlvo).pts; const perto = barNearest(barParaLocal(alvo, barParaMundo(obj, P)), eixo); const passo = (v) => Math.ceil(v / 10) * 10; const recuo = passo(barEspessura(alvo.definition.bus) / 2 + 16 - perto.d);
  if (recuo > 0) { const r = Math.min(recuo, Math.max(0, len - 10)); p.pts[i] = { ...P, x: P.x - u.x * r, y: P.y - u.y * r }; barRecriar(engine, obj, bus); }
  const busA = barClonar(alvo.definition.bus); const vias = barGeom(alvo.definition.bus).base[poliAlvo]; const zero = barParaLocal(alvo, { x: 0, y: 0 }); const w0 = barParaMundo(obj, { x: 0, y: 0 }); const w1 = barParaMundo(obj, u); const d0 = barParaLocal(alvo, { x: w1.x - w0.x, y: w1.y - w0.y }); const d = { x: d0.x - zero.x, y: d0.y - zero.y }; const ligar = [];
  for (const [a, b] of pares) {
    const id = `b${ponta.poli}${ini ? 's' : 'e'}${a}`; const t = obj.definition.terminals.find((q) => q.id === id); if (!t || !vias[b]) continue; const pl = barParaLocal(alvo, { x: obj.x + t.x, y: obj.y + t.y }); const h = _barRayHit(pl, d, vias[b]); const n = barNearest(h && h.u > 0 ? h : pl, vias[b]);
    ligar.push([id, _barPorDerivacao(busA, { poli: poliAlvo, seg: n.seg, t: n.t, via: b })]);
  }
  barRecriar(engine, alvo, busA); for (const [de, para] of ligar) engine.add(new WireObject(obj, de, alvo, para, [])); return ligar.length;
}

/** Duplo-clique num barramento (com qualquer ferramenta): abre a ferramenta Barramento no modo Editar, com ele selecionado. */
function barAbrirEdicao(engine, obj) {
  const tb = typeof toolbar !== 'undefined' ? toolbar : null;
  const tool = tb && tb.tools.find((t) => t instanceof BusTool);
  if (!tool) return false;
  engine.setActiveTool(tool);
  if (typeof tb._syncButtons === 'function') tb._syncButtons();
  tool._setModo('editar');
  tool._sel = obj;
  tool._sincronizarPainel();
  if (typeof engine.requestRender === 'function') engine.requestRender();
  return true;
}

// ---------------------------------------------------------------------------
// Depuração visual (F9, ou o botão "Debug barramento" do HUD)
// ---------------------------------------------------------------------------

let _barDebug = false;
function isBusDebugOverlayEnabled() { return _barDebug; }
function toggleBusDebugOverlay() { _barDebug = !_barDebug; return _barDebug; }

/** Desenha por cima de cada barramento: contagens, número e posição de cada vértice, comprimento e ângulo de cada trecho, a que cada ponta está ligada e as derivações. */
function _renderBusDebugOverlay(ctx, camera, engine) {
  ctx.save(); ctx.font = '11px monospace'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.lineWidth = 1;
  const tela = (p) => ({ x: p.x * camera.scale + camera.x, y: p.y * camera.scale + camera.y });
  const balao = (x, y, linhas, cor) => {
    const w = Math.max(...linhas.map((t) => ctx.measureText(t).width)) + 8; const h = linhas.length * 13 + 4;
    ctx.fillStyle = 'rgba(10,14,18,0.85)'; ctx.fillRect(x - w / 2, y - h / 2, w, h); ctx.strokeStyle = cor; ctx.strokeRect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = cor; linhas.forEach((t, i) => ctx.fillText(t, x, y - h / 2 + 8.5 + i * 13));
  };
  barObjetos(engine).forEach((o, k) => {
    const { bus } = o.definition; const mundo = (p) => barParaMundo(o, p); const base = barGeom(bus).base;
    for (const p of bus.polis) {
      const pts = p.pts.map(mundo); const ult = pts.length - 1;
      for (let i = 0; i < ult; i++) {
        const a = tela(pts[i]); const b = tela(pts[i + 1]); if (Math.hypot(b.x - a.x, b.y - a.y) < 90) continue; // trecho curto demais na tela para um balão
        const dx = pts[i + 1].x - pts[i].x; const dy = pts[i + 1].y - pts[i].y;
        balao((a.x + b.x) / 2, (a.y + b.y) / 2, [`${p.id}: trecho ${i + 1}`, `${Math.round(Math.hypot(dx, dy))} un, ${Math.round((Math.atan2(-dy, dx) * 180) / Math.PI)}°`], '#80d8ff');
      }
      pts.forEach((q, i) => {
        const t = tela(q); const ponta = i === 0 ? (p.ini ? `ligada em ${p.ini.poli}` : 'solta') : (i === ult ? (p.fim ? `ligada em ${p.fim.poli}` : 'solta') : null);
        ctx.fillStyle = ponta ? '#ff8a80' : '#ffd43b'; ctx.beginPath(); ctx.arc(t.x, t.y, 4, 0, Math.PI * 2); ctx.fill();
        balao(t.x, t.y - 24, [`${p.id}.${i + 1}${ponta ? ` ${ponta}` : ''}`, `${Math.round(q.x)}, ${Math.round(q.y)}`], ponta ? '#ff8a80' : '#ffd43b');
      });
    }
    for (const d of bus.taps || []) { const via = base[d.poli] && base[d.poli][d.via]; if (!via || !via[d.seg + 1]) continue; const a = via[d.seg]; const b = via[d.seg + 1]; const t = tela(mundo({ x: a.x + (b.x - a.x) * d.t, y: a.y + (b.y - a.y) * d.t })); ctx.fillStyle = '#69f0ae'; ctx.beginPath(); ctx.arc(t.x, t.y, 3.5, 0, Math.PI * 2); ctx.fill(); }
    const p0 = tela(mundo(bus.polis[0].pts[0]));
    balao(p0.x, p0.y + 30, [`B${k + 1}: ${bus.vias} vias, ${bus.polis.length} pedaço(s)`, `${bus.polis.reduce((n, p) => n + Math.max(0, p.pts.length - 2), 0)} dobra(s), ${(bus.taps || []).length} derivação(ões)`], '#ffffff');
  });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Ferramenta da barra lateral
// ---------------------------------------------------------------------------

function _barInjetarCss() {
  if (document.getElementById('bar-css')) return;
  const st = document.createElement('style');
  st.id = 'bar-css';
  st.textContent = `
    .bar-painel { position: fixed; top: calc(var(--app-header-h, 30px) + 6px); left: 104px; right: 12px; z-index: 2100;
      display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 6px 10px;
      background: rgba(28,28,28,0.95); border: 1px solid rgba(255,212,59,0.45); border-radius: 6px;
      color: #ddd; font: 11px sans-serif; pointer-events: auto; }
    .bar-painel label { display: flex; align-items: center; gap: 4px; white-space: nowrap; }
    .bar-painel input[type=number] { width: 50px; }
    .bar-painel input[type=number], .bar-painel select { height: 20px; box-sizing: border-box; background: #1a1a1a; color: #ddd;
      border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; font-size: 11px; }
    .bar-painel input[type=color] { width: 26px; height: 20px; padding: 0; border: 1px solid rgba(255,255,255,0.18); background: #1a1a1a; }
    .bar-modo { height: 22px; padding: 0 9px; border-radius: 3px; border: 1px solid rgba(255,255,255,0.2); background: #2a2a2a; color: #ddd; font-size: 11px; cursor: pointer; }
    .bar-modo.ativo { background: #ffd43b; color: #1e1e1e; border-color: #ffd43b; font-weight: 600; }
    .bar-dica { flex-basis: 100%; color: #999; }
    .bar-cores { display: flex; gap: 3px; } .bar-cores button { width: 14px; height: 14px; padding: 0; border-radius: 50%; border: 1px solid rgba(255,255,255,0.35); cursor: pointer; }
    .bar-escolha { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; max-height: 50vh; overflow-y: auto; margin: 8px 0; }
    .bar-vias { font: 12px sans-serif; color: #ddd; } .bar-vias-topo { display: flex; gap: 6px; margin: 6px 0; } .bar-vias-rol { max-height: 52vh; overflow-y: auto; background: #161616; border: 1px solid rgba(255,255,255,0.12); border-radius: 4px; }
    .bar-vias svg text { fill: #ccc; font: 11px sans-serif; text-anchor: middle; pointer-events: none; } .bar-vias svg .tit { fill: #ffd43b; font-weight: 600; } .bar-vias svg .cx { fill: #262626; stroke: rgba(255,255,255,0.15); cursor: pointer; } .bar-vias svg .cx:hover { stroke: #ffd43b; }
    .bar-vias svg .cx.on { fill: #1d3a2a; stroke: #34d399; } .bar-vias svg .cx.sel { fill: #4a3a0c; stroke: #ffd43b; } .bar-vias svg .pt { fill: #555; } .bar-vias svg .pt.on { fill: #34d399; } .bar-vias svg .lig { stroke: #34d399; stroke-width: 2; }
    .bar-nomes { display: grid; gap: 4px 8px; max-height: 52vh; overflow-y: auto; align-items: center; margin: 8px 0; font: 12px sans-serif; color: #ddd; } .bar-nomes input[type=text] { background: #1a1a1a; color: #ddd; border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; height: 22px; padding: 0 6px; min-width: 0; } .bar-nomes b { color: #ffd43b; font-weight: 600; } .bar-nomes label { justify-self: center; }
  `;
  document.head.appendChild(st);
}

class BusTool extends Tool {
  constructor() {
    super('bus', 'Barramento', BAR_ICON_SVG);
    this.pointerWorld = { x: 0, y: 0 };
    this.modo = 'desenhar'; // 'desenhar' | 'editar'
    this._pts = []; // traçado em andamento, em coordenadas do mundo
    this._iniJoin = null; // { obj, poli } quando o traçado nasceu em cima de um barramento
    this._sel = null; // barramento selecionado (modo editar)
    this._drag = null; // { poli, idx } vértice sendo arrastado
    this._shift = false;
    this._painel = null;
    this._engine = null;
    this._campos = {};
  }

  // ---- painel -------------------------------------------------------------

  _config() {
    return (this._sel && this._sel.definition.bus) || BAR_DEFAULTS;
  }

  _montarPainel() {
    _barInjetarCss();
    const el = document.createElement('div');
    el.className = 'bar-painel';
    const add = (rotulo, title, input) => {
      const lb = document.createElement('label');
      lb.title = title;
      lb.appendChild(document.createTextNode(rotulo));
      lb.appendChild(input);
      el.appendChild(lb);
      return input;
    };
    const num = (min, max) => { const i = document.createElement('input'); i.type = 'number'; i.min = min; i.max = max; return i; };
    const sel = (ops) => {
      const s = document.createElement('select');
      ops.forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; s.appendChild(o); });
      return s;
    };
    const chk = () => { const i = document.createElement('input'); i.type = 'checkbox'; return i; };

    const modos = [
      ['desenhar', 'Desenhar', 'Desenhar: clique para marcar os pontos do barramento; Enter ou duplo-clique termina; Esc cancela; Backspace desfaz o último ponto; Shift trava em 0°/45°/90°. Começar ou terminar em cima de um barramento existente cria um ramo ligado via a via.'],
      ['editar', 'Editar', 'Editar: clique seleciona um barramento; arraste os círculos para mover os vértices (Shift alinha com os vizinhos; soltar uma ponta em cima de outro barramento liga os dois); duplo-clique num trecho cria um vértice; Shift+clique num círculo o remove; R gira os terminais do vértice sob o cursor; Alt+clique numa via cria (ou remove) uma derivação para ligar fios no meio dela.'],
    ];
    this._botoesModo = modos.map(([id, texto, title]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'bar-modo'; b.textContent = texto; b.title = title;
      b.addEventListener('click', () => this._setModo(id));
      el.appendChild(b);
      return { id, b };
    });

    const c = this._campos;
    c.vias = add('Vias:', 'Quantidade de vias (fios internos) do barramento', num(1, 64));
    c.esp = add('Distância:', 'Distância entre as vias, em unidades da grade', num(2, 80));
    c.espAuto = add('Espessura auto', 'Capa com a espessura calculada pelo número de vias e pela distância', chk());
    c.espessura = add('px:', 'Espessura da capa quando "Espessura auto" está desligada', num(4, 400));
    c.cor = add('Cor:', 'Cor da capa do barramento', (() => { const i = document.createElement('input'); i.type = 'color'; return i; })());
    const cores = document.createElement('span'); cores.className = 'bar-cores'; [['Amarelo', '#ffd43b'], ['Laranja', '#ff922b'], ['Azul', '#38bdf8'], ['Verde', '#34d399'], ['Vermelho', '#f43f5e'], ['Roxo', '#c084fc'], ['Cinza', '#94a3b8']].forEach(([nome, cor]) => { const b = document.createElement('button'); b.type = 'button'; b.title = nome; b.style.background = cor; b.addEventListener('click', () => { c.cor.value = cor; this._aoMudarCampo('cor'); }); cores.appendChild(b); }); el.appendChild(cores);
    c.capa = add('Capa:', 'Como a capa é desenhada', sel([['translucido', 'Translúcida'], ['solido', 'Sólida (esconde as vias)'], ['contorno_liso', 'Só contorno'], ['contorno', 'Contorno tracejado'], ['oculta', 'Oculta (só as vias)']]));
    const pontas = [['arredondado', 'Arredondada'], ['plano', 'Plana'], ['seta', 'Seta'], ['seta_preenchida', 'Seta preenchida']];
    c.inicio = add('Início:', 'Formato da ponta inicial', sel(pontas));
    c.fim = add('Fim:', 'Formato da ponta final', sel(pontas));
    c.alinhamento = add('Posição:', 'Centro: vias centradas no traçado. Na grade: vias caem em cima dos pontos da grade (útil com número par de vias).', sel([['centro', 'Centradas'], ['grade', 'Na grade']]));
    c.nomes = add('Nomes', 'Mostrar o número de cada via nas pontas', chk());

    [['Abrir capa', 'Tira a capa de todo o barramento selecionado (as vias ficam à mostra; Ctrl+clique abre/fecha só um trecho)', true],
      ['Fechar capa', 'Recoloca a capa em todo o barramento selecionado', false]].forEach(([texto, title, abrir]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'bar-modo'; b.textContent = texto; b.title = title;
      b.addEventListener('click', () => this._capaToda(abrir));
      el.appendChild(b);
    });
    const vias = document.createElement('button'); vias.type = 'button'; vias.className = 'bar-modo'; vias.textContent = 'Vias…'; vias.title = 'Dá nome a cada via e liga ou desliga os terminais dela nas pontas'; vias.addEventListener('click', () => this._janelaVias()); el.appendChild(vias);

    const dica = document.createElement('div');
    dica.className = 'bar-dica';
    el.appendChild(dica);
    this._dica = dica;

    Object.keys(c).forEach((k) => c[k].addEventListener('change', () => this._aoMudarCampo(k)));
    // Teclas digitadas nos campos não devem virar atalho da grade.
    el.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(el);
    this._painel = el;
    this._sincronizarPainel();
  }

  _sincronizarPainel() {
    if (!this._painel) return;
    const cfg = this._config(); const c = this._campos;
    c.vias.value = cfg.vias; c.esp.value = cfg.esp;
    c.espAuto.checked = cfg.espAuto !== false;
    c.espessura.value = cfg.espessura || 30;
    c.espessura.disabled = cfg.espAuto !== false;
    c.cor.value = cfg.cor || '#ffd43b';
    c.capa.value = cfg.capa || 'translucido';
    c.inicio.value = cfg.inicio || 'arredondado';
    c.fim.value = cfg.fim || 'arredondado';
    c.alinhamento.value = cfg.alinhamento || 'centro';
    c.nomes.checked = cfg.nomes !== false;
    this._botoesModo.forEach(({ id, b }) => b.classList.toggle('ativo', id === this.modo));
    this._textoDica = this.modo === 'desenhar'
      ? 'Clique para marcar pontos · Shift trava o ângulo · Enter/duplo-clique termina · Esc cancela · começar ou terminar sobre um barramento cria um ramo'
      : (this._sel ? 'Barramento selecionado: as opções acima valem para ele · arraste os círculos (Shift alinha; solte uma ponta sobre outro barramento para ligar) · duplo-clique cria vértice · Shift+clique remove · R gira os terminais · Alt+clique numa via cria/remove derivação · Ctrl+clique abre/fecha a capa do trecho'
        : 'Clique num barramento para selecioná-lo (ou dê duplo-clique nele com qualquer ferramenta) · Com a ferramenta Fio, clique numa via para ligar um fio nela');
    this._dica.textContent = this._textoDica;
  }

  /** Nome de cada via e em quais pontas ela tem terminal. */
  _janelaVias() {
    const obj = this._sel; if (!obj || !this._engine || !this._engine.objects.includes(obj)) { _barAvisar('Selecione um barramento primeiro (modo Editar, clique nele).'); return; }
    const bus = obj.definition.bus; const pontas = []; bus.polis.forEach((p) => [['ini', 's'], ['fim', 'e']].forEach(([lado, tag]) => { if (!p[lado]) pontas.push(`b${p.id}${tag}`); }));
    const c = document.createElement('div'); c.className = 'bar-nomes'; c.style.gridTemplateColumns = `44px 1fr${' 54px'.repeat(pontas.length)}`; const cel = (e) => { c.appendChild(e); return e; }; const txt = (t) => { const b = document.createElement('b'); b.textContent = t; return b; };
    cel(txt('Via')); cel(txt('Nome')); pontas.forEach((_, k) => { const b = cel(txt(`Ponta ${k + 1}`)); b.title = 'Terminal desta via nesta ponta'; }); const nomes = []; const marcas = [];
    for (let i = 0; i < bus.vias; i++) {
      cel(txt(String(i + 1))); const n = document.createElement('input'); n.type = 'text'; n.maxLength = 16; n.placeholder = `Via ${i + 1}`; n.value = (bus.nomesVias && bus.nomesVias[i]) || ''; nomes.push(cel(n));
      pontas.forEach((id) => { const lb = document.createElement('label'); const m = document.createElement('input'); m.type = 'checkbox'; m.checked = !(bus.semTerm && bus.semTerm[id + i]); m.dataset.id = id + i; lb.appendChild(m); marcas.push(m); cel(lb); });
    }
    _barJanela('Vias do barramento', c, [['Cancelar', null], ['Salvar', true, true]], 520).then((ok) => {
      if (!ok || !this._engine.objects.includes(obj)) return; if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Vias do barramento alteradas'); const novo = barClonar(obj.definition.bus); novo.nomesVias = {}; nomes.forEach((n, i) => { if (n.value.trim()) novo.nomesVias[i] = n.value.trim(); }); novo.semTerm = {}; marcas.forEach((m) => { if (!m.checked) novo.semTerm[m.dataset.id] = true; });
      const fora = barRecriar(this._engine, obj, novo); if (fora) _barAvisar(`${fora} fio(s) que estavam em terminais desligados foram removidos.`);
    });
  }

  _aoMudarCampo(k) {
    const c = this._campos;
    const valor = (k === 'espAuto' || k === 'nomes') ? c[k].checked
      : (k === 'vias' || k === 'esp' || k === 'espessura') ? Math.max(Number(c[k].min) || 1, Math.min(Number(c[k].max) || 999, Math.round(Number(c[k].value) || 1)))
        : c[k].value;
    BAR_DEFAULTS[k] = valor; // vale também para o próximo barramento desenhado
    if (k === 'vias' && !this._sel) this._viasEscolhidas = true; // a pessoa disse quantas vias quer: um ramo com outra quantidade precisa perguntar
    if (this._sel && this._engine && this._engine.objects.includes(this._sel)) {
      if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Barramento alterado');
      const bus = barClonar(this._sel.definition.bus);
      bus[k] = valor;
      const removidos = barRecriar(this._engine, this._sel, bus);
      if (removidos) _barAvisar(`${removidos} fio(s) ligado(s) a vias que deixaram de existir foram removidos.`);
    }
    this._sincronizarPainel();
    if (this._engine && typeof this._engine.requestRender === 'function') this._engine.requestRender();
  }

  _setModo(modo) {
    this.modo = modo;
    this._pts = []; this._iniJoin = null; this._drag = null;
    if (modo === 'desenhar') this._sel = null;
    this._sincronizarPainel();
    if (this._engine && typeof this._engine.requestRender === 'function') this._engine.requestRender();
  }

  // ---- ciclo de vida ------------------------------------------------------

  onActivate(engine) {
    this._engine = engine;
    if (!this._painel) this._montarPainel();
  }

  onDeactivate() {
    this._pts = []; this._iniJoin = null; this._drag = null; this._sel = null;
    window._barHover = null;
    if (this._painel) { this._painel.remove(); this._painel = null; }
  }

  cursorFor() { return this.modo === 'desenhar' ? 'crosshair' : 'default'; }

  // ---- utilidades ---------------------------------------------------------

  _snap(world) {
    return typeof snapToWorldGrid === 'function' ? snapToWorldGrid(world) : { x: Math.round(world.x), y: Math.round(world.y) };
  }

  /** Próximo ponto do traçado: encaixado na grade e, com Shift, na direção múltipla de 45° mais próxima (ver encaixarAngulo, tools.js). */
  _proximoPonto(world) {
    const ult = this._pts[this._pts.length - 1];
    return ult && (this._shift || modifierKeyDown('shift')) ? encaixarAngulo(ult, world, 45, true) : this._snap(world);
  }

  _raioAlca(engine) { return 8 / ((engine.camera && engine.camera.scale) || 1); }

  /** Vértice do barramento selecionado sob o cursor: { poli, idx } ou null. */
  _alcaEm(engine, world) {
    if (this._sel && !engine.objects.includes(this._sel)) this._sel = null; // sumiu da grade (apagado, Ctrl+Z)
    if (!this._sel) return null;
    const lim = this._raioAlca(engine);
    let best = null;
    this._sel.definition.bus.polis.forEach((p) => p.pts.forEach((pt, idx) => {
      const w = barParaMundo(this._sel, pt);
      const d = Math.hypot(w.x - world.x, w.y - world.y);
      if (d <= lim && (!best || d < best.d)) best = { poli: p.id, idx, d };
    }));
    return best;
  }

  // ---- eventos ------------------------------------------------------------

  onPointerMove(worldPos, engine, e) {
    this.pointerWorld = worldPos;
    this._shift = !!(e && e.shiftKey);
    const v = barRealcarVia(engine, worldPos); if (!this._dica) return; let texto = this._textoDica;
    if (v) { // identifica a via sob o cursor
      const { bus } = v.obj.definition; const t = barGeom(bus).terminais.find((q) => q.via === v.via); const vt = t && engine.simulationActive && v.obj._netVoltages ? v.obj._netVoltages.get(t.id) : undefined; const solta = t && v.obj._netFloating && v.obj._netFloating.has(t.id);
      texto = `Via ${v.via + 1}${bus.nomesVias && bus.nomesVias[v.via] ? ` (${bus.nomesVias[v.via]})` : ''}${vt === undefined ? '' : ` · ${solta ? 'sem tensão definida' : `${formatVoltage(vt)} V`}`} — ${this._textoDica}`;
    }
    if (this._dica.textContent !== texto) this._dica.textContent = texto;
  }

  onClick(worldPos, engine, e) {
    this._shift = !!(e && e.shiftKey);
    if (this.modo === 'editar') { this._cliqueEditar(worldPos, engine, e); return; }

    const sobre = barEm(engine, worldPos, 4);
    if (!this._pts.length) {
      if (sobre) {
        this._iniJoin = { obj: sobre.obj, poli: sobre.poli };
        this._pts.push(barParaMundo(sobre.obj, sobre.near));
      } else {
        this._iniJoin = null;
        this._pts.push(this._snap(worldPos));
      }
      return;
    }
    if (sobre) { // terminou em cima de um barramento: liga e conclui
      this._pts.push(barParaMundo(sobre.obj, sobre.near));
      this._concluir(engine, { obj: sobre.obj, poli: sobre.poli });
      return;
    }
    const p = this._proximoPonto(worldPos);
    const ult = this._pts[this._pts.length - 1];
    if (Math.hypot(p.x - ult.x, p.y - ult.y) > 1e-6) this._pts.push(p);
  }

  onDoubleClick(worldPos, engine) {
    if (this.modo === 'desenhar') { if (this._pts.length >= 2) this._concluir(engine, null); return; }
    // Editar: duplo-clique num trecho do barramento selecionado cria um vértice ali.
    if (!this._sel) return;
    const local = barParaLocal(this._sel, worldPos);
    const bus0 = this._sel.definition.bus;
    let best = null;
    bus0.polis.forEach((p) => { const n = barNearest(local, p.pts); if (n && (!best || n.d < best.n.d)) best = { p, n }; });
    if (!best || best.n.d > barEspessura(bus0) / 2 + 4) return;
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Vértice criado no barramento');
    const bus = barClonar(bus0);
    const poli = bus.polis.find((p) => p.id === best.p.id);
    const novo = barParaLocal(this._sel, this._snap(barParaMundo(this._sel, best.n)));
    poli.pts.splice(best.n.seg + 1, 0, novo);
    bus.taps.forEach((t) => { if (t.poli === poli.id && t.seg > best.n.seg) t.seg += 1; });
    _barDeslocarAbertos(bus, poli.id, best.n.seg, +1);
    barRecriar(engine, this._sel, bus);
  }

  _cliqueEditar(worldPos, engine, e) {
    if (e && e.altKey) { this._alternarDerivacao(worldPos, engine); return; }
    if (e && (e.ctrlKey || e.metaKey)) { this._alternarCapaTrecho(worldPos, engine); return; }
    const alca = this._alcaEm(engine, worldPos);
    if (alca && e && e.shiftKey) { this._removerVertice(engine, alca); return; }
    if (alca) return;
    const sobre = barEm(engine, worldPos, 4);
    this._sel = sobre ? sobre.obj : null;
    this._sincronizarPainel();
    if (typeof engine.requestRender === 'function') engine.requestRender();
  }

  _removerVertice(engine, alca) {
    const bus = barClonar(this._sel.definition.bus);
    const poli = bus.polis.find((p) => p.id === alca.poli);
    if (!poli || poli.pts.length <= 2) { _barAvisar('Um pedaço de barramento precisa de pelo menos dois pontos.'); return; }
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Vértice removido do barramento');
    poli.pts.splice(alca.idx, 1);
    bus.taps = bus.taps.filter((t) => !(t.poli === poli.id && (t.seg === alca.idx || t.seg === alca.idx - 1)));
    bus.taps.forEach((t) => { if (t.poli === poli.id && t.seg > alca.idx) t.seg -= 1; });
    _barDeslocarAbertos(bus, poli.id, Math.max(0, alca.idx - 1), -1);
    barRecriar(engine, this._sel, bus);
  }

  /** Ctrl+clique num trecho: abre (tira a capa) ou fecha a capa só daquele trecho. */
  _alternarCapaTrecho(worldPos, engine) {
    const sobre = barEm(engine, worldPos, 4);
    if (!sobre) return;
    const obj = sobre.obj;
    const bus = barClonar(obj.definition.bus);
    const chave = `${sobre.poli}:${sobre.near.seg}`;
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Capa do trecho alterada');
    bus.abertos = bus.abertos || {};
    if (bus.abertos[chave]) delete bus.abertos[chave]; else bus.abertos[chave] = true;
    barRecriar(engine, obj, bus);
    this._sel = obj;
    this._sincronizarPainel();
  }

  /** Abre ou fecha a capa de TODOS os trechos do barramento selecionado. */
  _capaToda(abrir) {
    if (!this._sel || !this._engine || !this._engine.objects.includes(this._sel)) { _barAvisar('Selecione um barramento primeiro (modo Editar, clique nele).'); return; }
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot(abrir ? 'Capa aberta' : 'Capa fechada');
    const bus = barClonar(this._sel.definition.bus);
    bus.abertos = {};
    if (abrir) bus.polis.forEach((p) => { for (let i = 0; i < p.pts.length - 1; i++) bus.abertos[`${p.id}:${i}`] = true; });
    barRecriar(this._engine, this._sel, bus);
  }

  /** Alt+clique numa via: cria uma derivação ali — ou remove a que já existir sob o cursor. */
  _alternarDerivacao(worldPos, engine) {
    const v = barViaEm(engine, worldPos);
    if (!v) return;
    const obj = v.obj; const bus = barClonar(obj.definition.bus);
    const local = barParaLocal(obj, worldPos);
    const g = barGeom(obj.definition.bus);
    const existente = g.terminais.find((t) => t.tap && Math.hypot(t.x - local.x, t.y - local.y) <= 5);
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot(existente ? 'Derivação removida' : 'Derivação criada');
    if (existente) {
      const id = Number(existente.id.slice(1));
      bus.taps = bus.taps.filter((t) => t.id !== id);
    } else {
      bus.taps.push({ id: bus.nextId++, poli: v.poli, seg: v.seg, t: v.t, via: v.via });
    }
    const removidos = barRecriar(engine, obj, bus);
    if (removidos) _barAvisar(`${removidos} fio(s) que estavam na derivação foram removidos.`);
    this._sel = obj;
    this._sincronizarPainel();
  }

  onPointerDown(worldPos, engine, e) {
    if (this.modo !== 'editar' || !this._sel || (e && (e.altKey || e.shiftKey))) return false;
    const alca = this._alcaEm(engine, worldPos);
    if (!alca) return false;
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Vértice do barramento movido');
    this._drag = { poli: alca.poli, idx: alca.idx, moveu: false };
    return true;
  }

  onPointerDrag(worldPos, engine, e) {
    if (!this._drag || !this._sel) return;
    const eng = engine || this._engine;
    const bus = barClonar(this._sel.definition.bus);
    const poli = bus.polis.find((p) => p.id === this._drag.poli);
    if (!poli) return;
    const { idx } = this._drag; const viz = (k) => (poli.pts[k] ? barParaMundo(this._sel, poli.pts[k]) : null); this._drag.moveu = true;
    const w = (e && e.shiftKey) || modifierKeyDown('shift') ? encaixarEntre(viz(idx - 1), viz(idx + 1), worldPos, 45, 14) : this._snap(worldPos); // Shift: em ângulo certo com os vértices vizinhos
    poli.pts[idx] = { ...poli.pts[idx], ...barParaLocal(this._sel, w) };
    barRecriar(eng, this._sel, bus);
  }

  onPointerUp(worldPos, engine) {
    const d = this._drag; this._drag = null; if (!d || !d.moveu || !this._sel) return; const p = this._sel.definition.bus.polis.find((q) => q.id === d.poli); if (!p) return;
    const lado = d.idx === 0 ? 'ini' : (d.idx === p.pts.length - 1 ? 'fim' : null); if (!lado || p[lado]) return; // só ponta livre
    const alvo = barEm(engine, barParaMundo(this._sel, p.pts[d.idx]), 2, { obj: this._sel, poli: p.id }); if (alvo) this._oferecerLigacao(engine, this._sel, { poli: p.id, lado }, alvo.obj, alvo.poli);
  }

  /** Uma ponta foi solta em cima de outro barramento (ou de outro pedaço do mesmo): une via a via, ou pergunta quais vias ligar. */
  async _oferecerLigacao(engine, obj, ponta, alvo, poliAlvo) {
    const a = obj.definition.bus; const b = alvo.definition.bus; const iguais = a.vias === b.vias; const nome = (o) => (typeof o.displayLabel === 'function' ? o.displayLabel(engine) : 'Barramento');
    const r = await showChoiceDialog({ title: 'Ligar a ponta ao barramento?', message: iguais ? 'A ponta foi solta em cima de um barramento com a mesma quantidade de vias.' : `A ponta tem ${a.vias} vias e o barramento embaixo dela, ${b.vias}. Escolha quais vias ligam com quais.`, choices: [...(iguais ? [{ label: 'Unir via a via', value: 'unir', primary: true }] : []), ...(alvo !== obj ? [{ label: 'Escolher as vias…', value: 'vias', primary: !iguais }] : []), { label: 'Não ligar', value: 'nao' }] });
    if (r === 'unir') { if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Barramentos unidos'); barUnirPonta(engine, obj, ponta, alvo, poliAlvo); } else if (r === 'vias') await this._interligar(engine, obj, ponta, alvo, poliAlvo, nome);
    this._sincronizarPainel();
  }

  async _interligar(engine, obj, ponta, alvo, poliAlvo, nome) {
    const n = nome || ((o) => (typeof o.displayLabel === 'function' ? o.displayLabel(engine) : 'Barramento')); const a = obj.definition.bus; const b = alvo.definition.bus;
    const pares = await barDialogoVias({ vias: a.vias, nome: n(obj), nomesVias: a.nomesVias }, { vias: b.vias, nome: n(alvo), nomesVias: b.nomesVias }); if (!pares || !pares.length || !engine.objects.includes(obj) || !engine.objects.includes(alvo)) return;
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Barramentos interligados'); const q = barInterligar(engine, obj, ponta, alvo, poliAlvo, pares); _barAvisar(`${q} via(s) interligada(s) com fios de verdade.`);
  }

  /** Gira os terminais do vértice sob o cursor (45° por vez; com Shift, para o outro lado). */
  _girarVertice(engine, volta) {
    const alca = this._alcaEm(engine, this.pointerWorld); if (!alca) return false; if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Terminais do vértice girados');
    const bus = barClonar(this._sel.definition.bus); const pt = bus.polis.find((p) => p.id === alca.poli).pts[alca.idx]; pt.giro = ((((pt.giro || 0) + (volta ? -45 : 45)) % 360) + 360) % 360; if (!pt.giro) delete pt.giro; barRecriar(engine, this._sel, bus); return true;
  }

  onKeyDown(e, engine) {
    if (e.key === 'Shift') { this._shift = true; return false; }
    if (this.modo === 'editar' && this._sel && e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) return this._girarVertice(engine, e.shiftKey);
    if (this.modo === 'desenhar') {
      if (e.key === 'Enter' && this._pts.length >= 2) { this._concluir(engine, null); return true; }
      if (e.key === 'Backspace' && this._pts.length) {
        this._pts.pop();
        if (!this._pts.length) this._iniJoin = null;
        if (typeof engine.requestRender === 'function') engine.requestRender();
        return true;
      }
      if (e.key === 'Escape' && this._pts.length) {
        this._pts = []; this._iniJoin = null;
        if (typeof engine.requestRender === 'function') engine.requestRender();
        return true;
      }
      return false;
    }
    if (e.key === 'Escape' && this._sel) { this._sel = null; this._sincronizarPainel(); return true; }
    return false;
  }

  // ---- conclusão do traçado ----------------------------------------------

  _concluir(engine, fimJoin) {
    const pts = [];
    this._pts.forEach((p) => {
      const u = pts[pts.length - 1];
      if (!u || Math.hypot(p.x - u.x, p.y - u.y) > 1e-6) pts.push({ x: p.x, y: p.y });
    });
    const iniJoin = this._iniJoin;
    this._pts = []; this._iniJoin = null;
    if (pts.length < 2) return;
    // A pessoa escolheu uma quantidade de vias diferente da do barramento em que o traçado encosta: ramo dele, ou barramento novo interligado?
    const encosta = iniJoin || fimJoin;
    if (encosta && this._viasEscolhidas && encosta.obj.definition.bus.vias !== BAR_DEFAULTS.vias) {
      const n = encosta.obj.definition.bus.vias;
      showChoiceDialog({ title: 'Quantidade de vias diferente', message: `O traçado encosta num barramento de ${n} vias, e o campo "Vias" está em ${BAR_DEFAULTS.vias}.`, choices: [{ label: `Ramo com ${n} vias`, value: 'ramo', primary: true }, { label: `Barramento de ${BAR_DEFAULTS.vias} vias, interligado…`, value: 'novo' }, { label: 'Cancelar', value: 'nao' }] }).then((r) => {
        if (r === 'ramo') this._criar(engine, pts, iniJoin, fimJoin); else if (r === 'novo') { const obj = this._criar(engine, pts, null, null); this._interligar(engine, obj, { poli: 1, lado: iniJoin ? 'ini' : 'fim' }, encosta.obj, encosta.poli); }
      });
      return;
    }
    this._criar(engine, pts, iniJoin, fimJoin);
  }

  /** Põe o traçado na grade: ramo de um barramento existente (quando encosta nele) ou barramento novo. Devolve o objeto. */
  _criar(engine, pts, iniJoin, fimJoin) {
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Barramento desenhado');

    if (iniJoin && engine.objects.includes(iniJoin.obj)) {
      // Ramo: entra como mais um pedaço do MESMO barramento, ligado via a via.
      const obj = iniJoin.obj;
      const bus = barClonar(obj.definition.bus);
      const poli = { id: bus.nextId++, pts: pts.map((p) => barParaLocal(obj, p)), ini: { poli: iniJoin.poli } };
      if (fimJoin && fimJoin.obj === obj) {
        poli.fim = { poli: fimJoin.poli };
      } else if (fimJoin) {
        if (fimJoin.obj.definition.bus.vias === bus.vias) {
          const mapa = barFundir(engine, obj, bus, fimJoin.obj);
          poli.fim = { poli: mapa[fimJoin.poli] };
        } else { // quantidades diferentes: o ramo chega até lá e a pessoa escolhe quais vias ligam com quais
          bus.polis.push(poli); barRecriar(engine, obj, bus); this._interligar(engine, obj, { poli: poli.id, lado: 'fim' }, fimJoin.obj, fimJoin.poli); return obj;
        }
      }
      bus.polis.push(poli);
      barRecriar(engine, obj, bus);
      return obj;
    }
    if (fimJoin) {
      // Só o FIM caiu num barramento: vira ramo dele (traçado invertido, para nascer no barramento).
      const obj = fimJoin.obj;
      const bus = barClonar(obj.definition.bus);
      bus.polis.push({ id: bus.nextId++, pts: pts.slice().reverse().map((p) => barParaLocal(obj, p)), ini: { poli: fimJoin.poli } });
      barRecriar(engine, obj, bus);
      return obj;
    }

    const def = { id: `busbar-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, name: 'Barramento' };
    const bus = { ...BAR_DEFAULTS, polis: [{ id: 1, pts }], taps: [], nextId: 2 };
    barAplicar(def, bus);
    _barRegistrarBase(def);
    const numero = typeof nextAutoLabelNumber === 'function' ? nextAutoLabelNumber(engine, def.name) : null;
    const obj = new CustomComponentObject(def, 0, 0, 0, numero);
    engine.add(obj);
    barRecriar(engine, obj, barClonar(bus)); return obj;
  }

  // ---- prévia e alças -----------------------------------------------------

  renderGhost(ctx, camera, engine) {
    if (this.modo === 'desenhar' && this._pts.length) {
      const sobre = barEm(engine, this.pointerWorld, 4);
      const prox = sobre ? barParaMundo(sobre.obj, sobre.near) : this._proximoPonto(this.pointerWorld);
      const pts = this._pts.concat([prox]);
      const cfg = this._iniJoin ? this._iniJoin.obj.definition.bus : BAR_DEFAULTS;
      const previa = { ...BAR_DEFAULTS, ...cfg, polis: [{ id: 1, pts }], taps: [], nextId: 2 };
      ctx.save();
      ctx.translate(camera.x, camera.y);
      ctx.scale(camera.scale, camera.scale);
      ctx.globalAlpha = 0.7;
      try { barDesenhar(ctx, previa, -1); } catch (err) { /* prévia nunca derruba o desenho da grade */ }
      ctx.restore();
    }
    if (this.modo === 'editar' && this._sel && engine.objects.includes(this._sel)) {
      ctx.save();
      this._sel.definition.bus.polis.forEach((p) => p.pts.forEach((pt, idx) => {
        const w = barParaMundo(this._sel, pt);
        const sx = w.x * camera.scale + camera.x; const sy = w.y * camera.scale + camera.y;
        const ligada = (idx === 0 && p.ini) || (idx === p.pts.length - 1 && p.fim);
        ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fillStyle = ligada ? '#7fd3f9' : '#ffd43b'; ctx.fill();
        ctx.strokeStyle = '#1e1e1e'; ctx.lineWidth = 1.5; ctx.stroke();
      }));
      ctx.restore();
    }
  }
}
