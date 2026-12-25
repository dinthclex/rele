/**
 * roteador.js — v0.195
 *
 * ROTEADOR de fios (as trilhas da Placa e do 3D). Acha o caminho entre duas
 * pontas só com ângulos retos, contornando componentes, sem deitar um fio sobre
 * o outro, com o mínimo de dobras e cruzamentos.
 *
 * Como funciona:
 *   - A janela em volta das pontas vira uma malha de linhas de 10 em 10 unidades
 *     (mais as linhas fora do passo em que já há pontas ou fios). Cada cruzamento
 *     da malha é marcado com o que há ali: corpo de componente, terminal, fio
 *     deitado, fio em pé, vizinhança de cada um.
 *   - A* sobre a malha: cada dobra, cruzamento, trecho colado em outro fio ou
 *     rente a um componente custa como se fosse um pedaço a mais de fio.
 *   - Pontas da mesma ligação ajudam: se o caminho novo segue por um fio que já
 *     sai do mesmo terminal, ele começa numa emenda (nó) onde os dois se separam.
 *   - JUMPER: quando não há passagem, ou quando a placa é de uma face só (as
 *     trilhas não podem se cruzar), o caminho salta com o componente Jumper.
 *   - Refazer uma ligação inteira: os nós são desfeitos e ela é ligada de novo,
 *     terminal por terminal, sempre pelo ponto mais perto do que já está ligado.
 *     No fim confere que os mesmos terminais continuam ligados entre si; se não,
 *     desfaz tudo.
 */

/** Quanto de desvio (em unidades da grade) se aceita para evitar cada coisa. */
const ROTA = { passo: 10, dobra: 26, cruzar: 16, perto: 1.2, borda: 0.6, proprio: 5, barra: 3, salto: 130, forcar: 45 };
const ROTA_CELULA = 200;
/** Marcas de cada ponto da malha. */
const ROTA_CORPO = 1; const ROTA_PROPRIO = 2; const ROTA_BORDA = 4; const ROTA_PONTO = 8; const ROTA_H = 16; const ROTA_V = 32; const ROTA_PERTO_H = 64; const ROTA_PERTO_V = 128; const ROTA_BARRA = 256;

/** Ponto do trecho a–b mais perto de p, andando de casa em casa da grade SEM sair do trecho (num trecho em pé fora da grade, só a altura encaixa). */
function pontoNoTrecho(a, b, p) {
  const g = typeof appSettings !== 'undefined' && appSettings.gridSnapEnabled === false ? 0 : _effectiveGridSnapSpacing(); const casa = (v) => (g ? Math.round(v / g) * g : v); const entre = (v, m, n) => Math.max(Math.min(m, n), Math.min(Math.max(m, n), v));
  if (Math.abs(a.y - b.y) < 0.01) return { x: entre(casa(p.x), a.x, b.x), y: a.y };
  if (Math.abs(a.x - b.x) < 0.01) return { x: a.x, y: entre(casa(p.y), a.y, b.y) };
  const q = closestPointOnSegment(p.x, p.y, a.x, a.y, b.x, b.y); const s = { x: casa(q.x), y: casa(q.y) }; const r = closestPointOnSegment(s.x, s.y, a.x, a.y, b.x, b.y); return r.dist < 0.01 ? s : { x: q.x, y: q.y };
}

/** Os dois pedaços de um fio cortado num ponto que está em cima dele, e o nó que os une: { no, a, b }. Não mexe na grade. */
function dividirFio(wire, p) {
  const pts = wire.worldPoints(); if (!pts) return null; let k = 0; let menor = Infinity;
  for (let i = 0; i < pts.length - 1; i++) { const d = closestPointOnSegment(p.x, p.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y).dist; if (d < menor - 1e-6) { menor = d; k = i; } }
  const longe = (q) => Math.hypot(q.x - p.x, q.y - p.y) > 0.01; const no = new GridNode(nextGridNodeId(), p.x, p.y);
  const a = new WireObject(wire.fromObject, wire.fromTerminalId, null, null, pts.slice(1, k + 1).filter(longe)); a.fromNode = wire.fromNode; a.toNode = no;
  const b = new WireObject(null, null, wire.toObject, wire.toTerminalId, pts.slice(k + 1, -1).filter(longe)); b.fromNode = no; b.toNode = wire.toNode; a.label = wire.label; b.label = wire.label;
  _propagateBusGroupOnSplit(wire, a, b); return { no, a, b };
}

/** Emenda: corta um fio da grade num ponto dele, com um nó. Devolve { no, a, b }. */
function emendarFio(engine, wire, p) {
  const e = dividirFio(wire, p); if (!e) return null; const i = engine.objects.indexOf(wire); if (i >= 0) engine.objects.splice(i, 1, e.a, e.b); else engine.objects.push(e.a, e.b);
  engine.objects.push(e.no); return e;
}

class Roteador {
  /** op.cruzar: 'livre' (um fio pode cruzar outro em ângulo reto) ou 'jumper' (não pode: salta com um Jumper). */
  constructor(engine, op) {
    this.engine = engine; this.op = { cruzar: 'livre', ...op }; this.cel = new Map(); this.info = new Map(); this.pecas = new Map(); this.pontas = new Map(); this._ids = new WeakMap(); this._n = 0;
    this.novos = null; // refazendo ligações: o que vai entrar na grade no fim, de uma vez (até lá a grade — e a simulação — não veem nada)
    for (const o of engine.objects) { if (o._compositeGroup) continue; if (o instanceof WireObject) this.porFio(o); else if (o instanceof CustomComponentObject) this.porPeca(o); }
  }

  // ---- índice do que há na grade (atualizado enquanto o roteador trabalha) ----

  _celulas(x0, y0, x1, y1) { const l = []; for (let i = Math.floor(x0 / ROTA_CELULA); i <= Math.floor(x1 / ROTA_CELULA); i++) for (let j = Math.floor(y0 / ROTA_CELULA); j <= Math.floor(y1 / ROTA_CELULA); j++) l.push(i * 65536 + j); return l; }

  _celula(k) { let c = this.cel.get(k); if (!c) { c = { fios: new Set(), pecas: new Set() }; this.cel.set(k, c); } return c; }

  /** Chave de uma ponta: o próprio nó, ou "peça|terminal". */
  _chave(no, obj, t) { if (no) return no; if (!this._ids.has(obj)) this._ids.set(obj, ++this._n); return `${this._ids.get(obj)}|${t}`; }

  _chaves(w) { return [this._chave(w.fromNode, w.fromObject, w.fromTerminalId), this._chave(w.toNode, w.toObject, w.toTerminalId)]; }

  porFio(w) {
    const n = fioPontos(w); if (!n) return; const pts = Array.from(FIO_PTS.subarray(0, n * 2)); const cel = new Set();
    for (let i = 2; i < pts.length; i += 2) for (const k of this._celulas(Math.min(pts[i - 2], pts[i]), Math.min(pts[i - 1], pts[i + 1]), Math.max(pts[i - 2], pts[i]), Math.max(pts[i - 1], pts[i + 1]))) cel.add(k);
    const pontas = this._chaves(w); this.info.set(w, { pts, cel, pontas }); for (const k of cel) this._celula(k).fios.add(w); for (const k of pontas) { if (!this.pontas.has(k)) this.pontas.set(k, new Set()); this.pontas.get(k).add(w); }
  }

  tirarFio(w) { const f = this.info.get(w); if (!f) return; for (const k of f.cel) this.cel.get(k).fios.delete(w); for (const k of f.pontas) this.pontas.get(k).delete(w); this.info.delete(w); }

  porPeca(o) {
    const d = o.definition; if (['arrow-shape', 'bezier-line', 'rect-shape', 'ellipse-shape'].includes(d.kind)) return; const caixas = []; const w = (d.width || 40) / 2; const h = (d.height || 40) / 2;
    if (d.kind === 'text-label') { const c = componentBoxes(d, o)[0]; caixas.push({ tipo: 'texto', x0: o.x + c.x, y0: o.y + c.y, x1: o.x + c.x + c.width, y1: o.y + c.y + c.height }); } else if (d.kind === 'busbar' && d.bus) {
      const e = (typeof barEspessura === 'function' ? barEspessura(d.bus) : 30) / 2;
      for (const p of d.bus.polis) for (let i = 1; i < p.pts.length; i++) { const a = p.pts[i - 1]; const b = p.pts[i]; const reto = Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5; if (reto) caixas.push({ tipo: 'barra', x0: o.x + Math.min(a.x, b.x) - e, y0: o.y + Math.min(a.y, b.y) - e, x1: o.x + Math.max(a.x, b.x) + e, y1: o.y + Math.max(a.y, b.y) + e }); else { const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 20); for (let q = 0; q <= n; q++) { const x = o.x + a.x + ((b.x - a.x) * q) / n; const y = o.y + a.y + ((b.y - a.y) * q) / n; caixas.push({ tipo: 'barra', x0: x - e, y0: y - e, x1: x + e, y1: y + e }); } } }
    } else if (d.kind === 'jumper') { const [a, b] = d.terminals; caixas.push({ tipo: 'salto', x0: o.x + Math.min(a.x, b.x), y0: o.y + Math.min(a.y, b.y), x1: o.x + Math.max(a.x, b.x), y1: o.y + Math.max(a.y, b.y) }); } else {
      caixas.push({ tipo: 'corpo', x0: o.x - w + 3, y0: o.y - h + 3, x1: o.x + w - 3, y1: o.y + h - 3 });
      if (!o.hideLabel) { const n = o.displayLabel(this.engine).length * 6; const p = d.namePosition; caixas.push(p ? { tipo: 'texto', x0: o.x + p.x - n / 2, y0: o.y + p.y - 7, x1: o.x + p.x + n / 2, y1: o.y + p.y + 7 } : { tipo: 'texto', x0: o.x - w, y0: o.y - h - 16, x1: o.x - w + n, y1: o.y - h - 3 }); } // o nome escrito em cima dela
    }
    const q = { o, caixas, terms: (d.terminals || []).map((t) => ({ x: o.x + t.x, y: o.y + t.y })) }; const c = [...caixas, ...q.terms.map((t) => ({ x0: t.x, y0: t.y, x1: t.x, y1: t.y }))]; if (!c.length) return;
    const cel = this._celulas(Math.min(...c.map((r) => r.x0)) - 8, Math.min(...c.map((r) => r.y0)) - 8, Math.max(...c.map((r) => r.x1)) + 8, Math.max(...c.map((r) => r.y1)) + 8); for (const k of cel) this._celula(k).pecas.add(q); this.pecas.set(o, { q, cel });
  }

  tirarPeca(o) { const p = this.pecas.get(o); if (!p) return; for (const k of p.cel) this.cel.get(k).pecas.delete(p.q); this.pecas.delete(o); }

  _em(x0, y0, x1, y1) { const fios = new Set(); const pecas = new Set(); for (const k of this._celulas(x0, y0, x1, y1)) { const c = this.cel.get(k); if (c) { for (const w of c.fios) fios.add(w); for (const p of c.pecas) pecas.add(p); } } return { fios, pecas }; }

  /** Todos os fios ligados (por nós e terminais) a uma ponta. */
  rede(ponta) { const r = new Set(); const vistos = new Set([ponta]); const fila = [ponta]; while (fila.length) for (const w of this.pontas.get(fila.pop()) || []) { if (r.has(w)) continue; r.add(w); for (const k of this.info.get(w).pontas) if (!vistos.has(k)) { vistos.add(k); fila.push(k); } } return r; }

  redeDoFio(w) { return this.info.has(w) ? this.rede(this.info.get(w).pontas[0]) : new Set([w]); }

  // ---- a busca --------------------------------------------------------------

  /**
   * Caminho mais barato de "de" ({x, y}) até os alvos. op: { alvos: [{x, y}], redeAlvo: fios em que se pode chegar em qualquer ponto,
   * livres: fios que não atrapalham, pecas: componentes das pontas }. Devolve { pts, custo, cruza, forcado } ou null.
   */
  buscar(de, op) {
    if ((op.alvos || []).some((a) => Math.abs(a.x - de.x) < 0.01 && Math.abs(a.y - de.y) < 0.01)) return { pts: [{ x: de.x, y: de.y }, { x: de.x, y: de.y }], custo: 0, cruza: 0, forcado: false }; // uma ponta em cima da outra
    for (const [margem, forcar] of [[60, false], [420, false], [160, true]]) { const r = this._tentar(de, op, margem, forcar); if (r) return r; }
    return null;
  }

  _tentar(de, op, margem, forcar) {
    const { alvos = [], redeAlvo = null, livres = new Set(), pecas: proprias = new Set() } = op; let x0 = de.x; let x1 = de.x; let y0 = de.y; let y1 = de.y; const cresce = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    if (redeAlvo) { // só o pedaço da rede perto de "de" interessa: quem está muito além do ponto mais próximo nunca será o alvo
      let perto = Infinity; const caixas = []; for (const w of redeAlvo) { const { pts } = this.info.get(w); for (let i = 2; i < pts.length; i += 2) { const q = closestPointOnSegment(de.x, de.y, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]); perto = Math.min(perto, q.dist); caixas.push(q); } }
      for (const a of alvos) perto = Math.min(perto, Math.hypot(a.x - de.x, a.y - de.y)); for (const q of [...caixas, ...alvos.map((a) => ({ x: a.x, y: a.y, dist: Math.hypot(a.x - de.x, a.y - de.y) }))]) if (q.dist <= perto * 1.5 + 60) cresce(q.x, q.y);
    } else for (const a of alvos) cresce(a.x, a.y);
    const m = margem + 0.25 * (x1 - x0 + y1 - y0); x0 -= m; x1 += m; y0 -= m; y1 += m; const { fios, pecas } = this._em(x0, y0, x1, y1);

    // As linhas da malha.
    const ex = [de.x]; const ey = [de.y]; for (const a of alvos) { ex.push(a.x); ey.push(a.y); }
    for (const w of fios) { const { pts } = this.info.get(w); for (let i = 2; i < pts.length; i += 2) { if (Math.abs(pts[i] - pts[i - 2]) < 0.01) ex.push(pts[i]); else if (Math.abs(pts[i + 1] - pts[i - 1]) < 0.01) ey.push(pts[i + 1]); } }
    const eixo = (a, b, extras) => { let p = ROTA.passo; while ((b - a) / p > 700) p *= 2; const s = new Set(); for (let v = Math.ceil(a / p) * p; v <= b; v += p) s.add(v); for (const v of extras) if (v >= a && v <= b) s.add(v); return Float64Array.from(s).sort(); };
    const xs = eixo(x0, x1, ex); const ys = eixo(y0, y1, ey); const nx = xs.length; const ny = ys.length; const N = nx * ny; const f = new Uint16Array(N); const alvo = new Uint8Array(N);
    const onde = (v, t) => { let a = 0; let b = v.length; while (a < b) { const c = (a + b) >> 1; if (v[c] < t) a = c + 1; else b = c; } return a; }; // primeiro índice com valor >= t
    const marca = (ax, ay, bx, by, flag) => { const i0 = onde(xs, ax); const i1 = onde(xs, bx + 1e-6); const j0 = onde(ys, ay); const j1 = onde(ys, by + 1e-6); for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) f[j * nx + i] |= flag; };
    const ehPonta = (x, y) => (Math.abs(x - de.x) < 0.5 && Math.abs(y - de.y) < 0.5) || alvos.some((a) => Math.abs(x - a.x) < 0.5 && Math.abs(y - a.y) < 0.5);

    const saidas = [];
    for (const p of pecas) {
      for (const c of p.caixas) {
        if (c.tipo === 'texto') marca(c.x0, c.y0, c.x1, c.y1, ROTA_BARRA); else if (c.tipo === 'barra') marca(c.x0, c.y0, c.x1, c.y1, proprias.has(p.o) ? ROTA_PROPRIO : ROTA_BARRA); else if (c.tipo === 'salto') marca(c.x0, c.y0, c.x1, c.y1, c.x1 - c.x0 > c.y1 - c.y0 ? ROTA_H : ROTA_V); else { marca(c.x0 - 8, c.y0 - 8, c.x1 + 8, c.y1 + 8, ROTA_BORDA); marca(c.x0, c.y0, c.x1, c.y1, ROTA_CORPO); }
      }
      for (const t of p.terms) {
        if (!ehPonta(t.x, t.y)) { marca(t.x - 6, t.y - 6, t.x + 6, t.y + 6, ROTA_PONTO); continue; } const c = p.caixas[0]; if (!c || c.tipo !== 'corpo' || t.x <= c.x0 || t.x >= c.x1 || t.y <= c.y0 || t.y >= c.y1) continue;
        const d = [t.x - c.x0, c.x1 - t.x, t.y - c.y0, c.y1 - t.y]; const m2 = Math.min(...d) + 2; if (d[0] <= m2) saidas.push([c.x0, t.y, t.x, t.y]); if (d[1] <= m2) saidas.push([t.x, t.y, c.x1, t.y]); if (d[2] <= m2) saidas.push([t.x, c.y0, t.x, t.y]); if (d[3] <= m2) saidas.push([t.x, t.y, t.x, c.y1]); // ponta DENTRO do corpo: abre um corredor até a borda mais próxima
      }
    }
    for (const [ax, ay, bx, by] of saidas) { const i0 = onde(xs, ax - 0.01); const i1 = onde(xs, bx + 0.01); const j0 = onde(ys, ay - 0.01); const j1 = onde(ys, by + 0.01); for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) f[j * nx + i] = (f[j * nx + i] & ~ROTA_CORPO) | ROTA_PROPRIO; }
    for (const w of fios) {
      const { pts } = this.info.get(w); const meu = redeAlvo && redeAlvo.has(w);
      if (meu) { for (let i = 2; i < pts.length; i += 2) { const i0 = onde(xs, Math.min(pts[i - 2], pts[i]) - 1e-6); const i1 = onde(xs, Math.max(pts[i - 2], pts[i]) + 1e-6); const j0 = onde(ys, Math.min(pts[i - 1], pts[i + 1]) - 1e-6); const j1 = onde(ys, Math.max(pts[i - 1], pts[i + 1]) + 1e-6); if (Math.abs(pts[i] - pts[i - 2]) < 0.01 || Math.abs(pts[i + 1] - pts[i - 1]) < 0.01) for (let j = j0; j < j1; j++) for (let k = i0; k < i1; k++) if (!(f[j * nx + k] & (ROTA_CORPO | ROTA_PROPRIO))) alvo[j * nx + k] = 1; } continue; } // (sem emendas em cima de um componente)
      if (livres.has(w)) continue;
      for (let i = 0; i < pts.length; i += 2) {
        const r = (i === 0 || i === pts.length - 2) ? 6 : 3; if (!ehPonta(pts[i], pts[i + 1])) marca(pts[i] - r, pts[i + 1] - r, pts[i] + r, pts[i + 1] + r, ROTA_PONTO); if (!i) continue;
        const ax = Math.min(pts[i - 2], pts[i]); const bx = Math.max(pts[i - 2], pts[i]); const ay = Math.min(pts[i - 1], pts[i + 1]); const by = Math.max(pts[i - 1], pts[i + 1]);
        if (by - ay < 0.01) { marca(ax, ay - 7, bx, by + 7, ROTA_PERTO_H); marca(ax, ay - 3, bx, by + 3, ROTA_H); } else if (bx - ax < 0.01) { marca(ax - 7, ay, bx + 7, by, ROTA_PERTO_V); marca(ax - 3, ay, bx + 3, by, ROTA_V); } else { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 5); for (let q = 0; q <= n; q++) { const x = pts[i - 2] + ((pts[i] - pts[i - 2]) * q) / n; const y = pts[i - 1] + ((pts[i + 1] - pts[i - 1]) * q) / n; marca(x - 5, y - 5, x + 5, y + 5, ROTA_H | ROTA_V); } }
      }
    }
    for (const a of alvos) { const i = onde(xs, a.x - 1e-6); const j = onde(ys, a.y - 1e-6); if (i < nx && j < ny && Math.abs(xs[i] - a.x) < 0.01 && Math.abs(ys[j] - a.y) < 0.01) alvo[j * nx + i] = 1; } // (um alvo pode estar fora da janela)

    // A* — estado = ponto × direção de chegada (0 deitado, 1 em pé).
    const ini = onde(ys, de.y - 1e-6) * nx + onde(xs, de.x - 1e-6); const g = new Float64Array(N * 2).fill(Infinity); const veio = new Int32Array(N * 2).fill(-1); const fechado = new Uint8Array(N * 2);
    let bx0 = Infinity; let bx1 = -Infinity; let by0 = Infinity; let by1 = -Infinity; for (let n = 0; n < N; n++) if (alvo[n]) { const x = xs[n % nx]; const y = ys[(n / nx) | 0]; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; } if (bx1 < bx0) return null;
    const falta = (n) => { const x = xs[n % nx]; const y = ys[(n / nx) | 0]; const dx = Math.max(bx0 - x, 0, x - bx1); const dy = Math.max(by0 - y, 0, y - by1); return dx + dy + (dx > 0 && dy > 0 ? ROTA.dobra : 0); };
    let hk = []; let hv = []; // fila de prioridade (heap binário)
    const poe = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
    const tira = () => { const v = hv[0]; const k = hk.pop(); const u = hv.pop(); const n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = u; } return v; };
    g[ini * 2] = 0; g[ini * 2 + 1] = 0; poe(falta(ini), ini * 2); poe(falta(ini), ini * 2 + 1); let fim = -1; const cruzar = this.op.cruzar === 'jumper' ? ROTA.salto : ROTA.cruzar;
    while (hk.length) {
      const s = tira(); if (fechado[s]) continue; fechado[s] = 1; const n = s >> 1; const d = s & 1; if (alvo[n] && n !== ini) { fim = s; break; }
      const i = n % nx; const j = (n / nx) | 0;
      for (let q = 0; q < 4; q++) {
        const nd = q >> 1; let w; let dist; if (q === 0) { if (i + 1 >= nx) continue; w = n + 1; dist = xs[i + 1] - xs[i]; } else if (q === 1) { if (!i) continue; w = n - 1; dist = xs[i] - xs[i - 1]; } else if (q === 2) { if (j + 1 >= ny) continue; w = n + nx; dist = ys[j + 1] - ys[j]; } else { if (!j) continue; w = n - nx; dist = ys[j] - ys[j - 1]; }
        const t = w * 2 + nd; if (fechado[t]) continue; let c = g[s]; const fn = f[n]; const fw = f[w]; const chega = alvo[w];
        if (nd !== d && n !== ini) { if (fn & (ROTA_H | ROTA_V)) { if (!forcar) continue; c += ROTA.forcar; } c += fn & ROTA_BARRA ? ROTA.dobra * 2 : ROTA.dobra; }
        if (!chega && (fw & (ROTA_CORPO | ROTA_PONTO))) { if (!forcar) continue; c += ROTA.forcar + dist * 4; }
        if (nd === 0 ? (fn & ROTA_H && fw & ROTA_H) : (fn & ROTA_V && fw & ROTA_V)) { if (!forcar) continue; c += ROTA.forcar + dist * 4; } // deitaria em cima de outro fio
        c += dist * (1 + (fw & ROTA_PROPRIO ? ROTA.proprio : 0) + (fw & ROTA_BORDA ? ROTA.borda : 0) + (fw & ROTA_BARRA ? ROTA.barra : 0) + (fw & (nd ? ROTA_PERTO_V : ROTA_PERTO_H) ? ROTA.perto : 0));
        if (!chega && (fw & (nd ? ROTA_H : ROTA_V))) c += cruzar;
        if (c < g[t]) { g[t] = c; veio[t] = s; poe(c + falta(w), t); }
      }
    }
    hk = null; hv = null; if (fim < 0) return null;
    const pts = []; let cruza = 0; for (let s = fim; s >= 0; s = veio[s]) { const n = s >> 1; if (s !== fim && n !== ini && (f[n] & (s & 1 ? ROTA_H : ROTA_V))) cruza++; pts.push({ x: xs[n % nx], y: ys[(n / nx) | 0] }); }
    return { pts: Roteador.limpar(pts.reverse()), custo: g[fim], cruza, forcado: forcar };
  }

  /** Tira pontos repetidos e os do meio de uma reta. */
  static limpar(pts) { const r = []; for (const p of pts) { const a = r[r.length - 1]; if (a && Math.abs(a.x - p.x) < 0.01 && Math.abs(a.y - p.y) < 0.01) continue; const b = r[r.length - 2]; if (b && ((Math.abs(b.x - a.x) < 0.01 && Math.abs(a.x - p.x) < 0.01) || (Math.abs(b.y - a.y) < 0.01 && Math.abs(a.y - p.y) < 0.01))) r.pop(); r.push(p); } return r; }

  // ---- jumpers ----------------------------------------------------------------

  static modelos() { if (!Roteador._modelos) Roteador._modelos = (window.BUNDLED_COMPONENTS || []).filter((d) => d.kind === 'jumper').map((def) => ({ def, L: Math.abs(def.terminals[0].x - def.terminals[1].x) })).sort((a, b) => a.L - b.L); return Roteador._modelos; }

  /** Troca por Jumpers os lugares em que o caminho passa por cima de outro fio (ou do que não deu para contornar). Devolve { partes: [{ pts }, { salto, de, ate, deitado }, ...], sobrou }. */
  _saltar(pts, livres, proprias, forcado) {
    const partes = []; let atual = [pts[0]]; let sobrou = 0; const ult = pts.length - 1;
    for (let i = 1; i <= ult; i++) {
      const a = pts[i - 1]; const b = pts[i]; const deitado = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y); const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y); const s = Math.sign(deitado ? b.x - a.x : b.y - a.y); const onde = (t) => (deitado ? { x: a.x + s * t, y: a.y } : { x: a.x, y: a.y + s * t });
      const l = this._impedimentos(a, b, deitado, len, s, livres, proprias, forcado); let t0 = i === 1 ? 10 : 0; const t1 = i === ult ? len - 10 : len; let k = 0;
      while (k < l.length) {
        let ok = null; let j = k; for (; j < l.length; j++) { ok = this._cabe(l[k].ini, l[j].fim, t0, t1, onde, deitado, livres); if (ok || l[j].fim - l[k].ini > 146) break; }
        if (!ok) { sobrou++; k++; continue; }
        atual.push(onde(ok.t)); partes.push({ pts: Roteador.limpar(atual) }, { salto: ok.modelo, de: onde(ok.t), ate: onde(ok.t + ok.modelo.L), deitado }); atual = [onde(ok.t + ok.modelo.L)]; t0 = ok.t + ok.modelo.L; k = j + 1;
      }
      atual.push(b);
    }
    partes.push({ pts: Roteador.limpar(atual) }); return { partes, sobrou };
  }

  /** Trechos [ini, fim] (distância a partir de a) em que o segmento a–b atropela alguma coisa, em ordem e já juntados. */
  _impedimentos(a, b, deitado, len, s, livres, proprias, forcado) {
    const l = []; const x0 = Math.min(a.x, b.x); const x1 = Math.max(a.x, b.x); const y0 = Math.min(a.y, b.y); const y1 = Math.max(a.y, b.y); const { fios, pecas } = this._em(x0, y0, x1, y1); const pos = (v) => (v - (deitado ? a.x : a.y)) * s; const fixo = deitado ? a.y : a.x;
    for (const w of fios) {
      if (livres.has(w)) continue; const { pts } = this.info.get(w);
      for (let i = 2; i < pts.length; i += 2) {
        const [u0, v0, u1, v1] = deitado ? [pts[i - 2], pts[i - 1], pts[i], pts[i + 1]] : [pts[i - 1], pts[i - 2], pts[i + 1], pts[i]]; // u = ao longo do segmento, v = através
        if (Math.abs(v1 - v0) < 0.01) { if (forcado && Math.abs(v0 - fixo) < 3) { const p = pos(u0); const q = pos(u1); if (Math.max(p, q) > 0.5 && Math.min(p, q) < len - 0.5) l.push({ ini: Math.max(0, Math.min(p, q)), fim: Math.min(len, Math.max(p, q)) }); } continue; }
        const k = (fixo - v0) / (v1 - v0); if (k < 0 || k > 1) continue; const t = pos(u0 + (u1 - u0) * k); if (t > 0.5 && t < len - 0.5) l.push({ ini: t, fim: t });
      }
    }
    if (forcado) for (const p of pecas) { if (proprias.has(p.o)) continue; for (const c of p.caixas) { if (c.tipo !== 'corpo' || c.x1 < x0 || c.x0 > x1 || c.y1 < y0 || c.y0 > y1) continue; const u = pos(deitado ? c.x0 : c.y0); const v = pos(deitado ? c.x1 : c.y1); l.push({ ini: Math.max(0, Math.min(u, v)), fim: Math.min(len, Math.max(u, v)) }); } }
    l.sort((p, q) => p.ini - q.ini); const r = []; for (const t of l) { const u = r[r.length - 1]; if (u && t.ini <= u.fim + 0.5) u.fim = Math.max(u.fim, t.fim); else r.push({ ...t }); } return r;
  }

  /** Menor Jumper que cobre [p, q] com os dois pés em lugar livre, dentro de [t0, t1]. */
  _cabe(p, q, t0, t1, onde, deitado, livres) {
    for (const modelo of Roteador.modelos()) {
      const { L } = modelo; if (L < q - p + 14) continue; const centro = (p + q) / 2 - L / 2; const base = onde(0); const b = deitado ? base.x : base.y; const s = Math.sign((deitado ? onde(1).x : onde(1).y) - b);
      for (let k = 0; k <= 8; k++) for (const lado of k ? [1, -1] : [1]) {
        const mundo = Math.round((b + s * centro) / 5) * 5 + k * lado * 5; const t = (mundo - b) * s; if (t < t0 - 0.01 || t + L > t1 + 0.01 || t > p - 7 || t + L < q + 7) continue;
        if (this._livre(onde(t), livres) && this._livre(onde(t + L), livres)) return { modelo, t };
      }
    }
    return null;
  }

  _livre(p, livres) {
    const { fios, pecas } = this._em(p.x - 12, p.y - 12, p.x + 12, p.y + 12);
    for (const w of fios) { if (livres.has(w)) continue; const { pts } = this.info.get(w); for (let i = 2; i < pts.length; i += 2) if (closestPointOnSegment(p.x, p.y, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]).dist < 6.9) return false; }
    for (const q of pecas) { for (const t of q.terms) if (Math.hypot(t.x - p.x, t.y - p.y) < 9.9) return false; for (const c of q.caixas) if (c.tipo !== 'texto' && p.x > c.x0 - 4 && p.x < c.x1 + 4 && p.y > c.y0 - 4 && p.y < c.y1 + 4) return false; }
    return true;
  }

  // ---- ligar ------------------------------------------------------------------

  /** Posição de uma ponta ({ kind: 'node', node } ou { kind: 'terminal', object, terminalId }). */
  static posicao(p) {
    if (p.kind === 'node') return { x: p.node.x, y: p.node.y };
    const r = typeof findCompositeTerminalPosition === 'function' ? findCompositeTerminalPosition(p.object, p.terminalId) : null; if (r) return { x: r.x, y: r.y };
    const t = p.object.definition.terminals.find((q) => q.id === p.terminalId); return t ? { x: p.object.x + t.x, y: p.object.y + t.y } : null;
  }

  chaveDe(p) { return this._chave(p.kind === 'node' ? p.node : null, p.object, p.terminalId); }

  /**
   * Planeja a ligação entre duas pontas, sem mexer na grade (serve também para a prévia). Devolve null, ou
   * { partes, inicio, fim, custo, cruza, forcado, sobrou }: inicio/fim = { fio, x, y } quando a ligação começa ou termina no meio de um fio da mesma rede.
   */
  planejar(de, ate) {
    const A = Roteador.posicao(de); const B = Roteador.posicao(ate); if (!A || !B) return null; const redeA = this.rede(this.chaveDe(de)); const redeB = this.rede(this.chaveDe(ate)); let juntas = false; for (const w of redeA) if (redeB.has(w)) { juntas = true; break; }
    const livres = juntas ? new Set() : new Set([...redeA, ...redeB]); const proprias = new Set([de.object, ate.object].filter(Boolean)); const r = this.buscar(A, { alvos: [B], livres, pecas: proprias }); if (!r) return null;
    let { pts } = r; let inicio = null; let fim = null;
    if (!juntas) { // segue por cima de um fio da mesma ligação? começa onde se separa dele (e termina onde encontra a outra)
      const toca = (rede, ultimo, desde) => { // posição (ao longo do caminho) do último/primeiro ponto que está em cima de um fio da rede
        let melhor = null; let s0 = 0;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1]; const b = pts[i]; const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y); const ux = (b.x - a.x) / (len || 1); const uy = (b.y - a.y) / (len || 1);
          for (const w of rede) {
            const q = this.info.get(w).pts;
            for (let k = 2; k < q.length; k += 2) {
              const px = q[k - 2]; const py = q[k - 1]; const vx = q[k] - px; const vy = q[k + 1] - py; const det = ux * vy - uy * vx; const cand = [];
              if (Math.abs(det) < 1e-9) { if (Math.abs((px - a.x) * uy - (py - a.y) * ux) < 0.5) { const t0 = (px - a.x) * ux + (py - a.y) * uy; const t1 = t0 + vx * ux + vy * uy; const lo = Math.max(0, Math.min(t0, t1)); const hi = Math.min(len, Math.max(t0, t1)); if (hi >= lo) cand.push(lo, hi); } } else { const t = ((px - a.x) * vy - (py - a.y) * vx) / det; const u = ((px - a.x) * uy - (py - a.y) * ux) / det; if (t >= -0.01 && t <= len + 0.01 && u >= -1e-6 && u <= 1 + 1e-6) cand.push(t); }
              for (const t of cand) { const s = s0 + t; if (s < desde - 0.01) continue; if (!melhor || (ultimo ? s > melhor.s + 0.01 : s < melhor.s - 0.01)) melhor = { s, fio: w, x: a.x + ux * t, y: a.y + uy * t }; }
            }
          }
          s0 += len;
        }
        return melhor;
      };
      const total = pts.reduce((s, p, i) => (i ? s + Math.abs(p.x - pts[i - 1].x) + Math.abs(p.y - pts[i - 1].y) : 0), 0); inicio = toca(redeA, true, 0); if (inicio && inicio.s < 0.5) inicio = null; fim = toca(redeB, false, inicio ? inicio.s : 0); if (fim && fim.s > total - 0.5) fim = null;
      if (inicio || fim) { // corta o caminho nas emendas
        const s0 = inicio ? inicio.s : 0; const s1 = fim ? fim.s : total; const novo = []; let s = 0; if (inicio) novo.push({ x: inicio.x, y: inicio.y });
        pts.forEach((p, i) => { if (i) s += Math.abs(p.x - pts[i - 1].x) + Math.abs(p.y - pts[i - 1].y); if (s >= s0 - 0.01 && s <= s1 + 0.01) novo.push(p); }); if (fim) novo.push({ x: fim.x, y: fim.y }); pts = Roteador.limpar(novo);
      }
    }
    const { partes, sobrou } = this.op.cruzar === 'jumper' || r.forcado ? this._saltar(pts, livres, proprias, r.forcado) : { partes: [{ pts }], sobrou: 0 };
    return { partes, inicio, fim, custo: r.custo, cruza: r.cruza, forcado: r.forcado, sobrou };
  }

  /** O que existe, num fio, exatamente num ponto dele: a ponta (nó/terminal) ou uma emenda nova. */
  _emendar(fio, p) {
    const { pts } = this.info.get(fio); const n = pts.length; const perto = (x, y) => Math.abs(x - p.x) < 0.5 && Math.abs(y - p.y) < 0.5;
    if (perto(pts[0], pts[1])) return fio.fromNode ? { kind: 'node', node: fio.fromNode } : { kind: 'terminal', object: fio.fromObject, terminalId: fio.fromTerminalId };
    if (perto(pts[n - 2], pts[n - 1])) return fio.toNode ? { kind: 'node', node: fio.toNode } : { kind: 'terminal', object: fio.toObject, terminalId: fio.toTerminalId };
    const e = this.novos ? dividirFio(fio, p) : emendarFio(this.engine, fio, p); if (this.novos) { this.novos.delete(fio); for (const o of [e.a, e.b, e.no]) this.novos.add(o); }
    this.tirarFio(fio); this.porFio(e.a); this.porFio(e.b); return { kind: 'node', node: e.no, nova: true };
  }

  _por(...l) { for (const o of l) { if (this.novos) this.novos.add(o); else this.engine.objects.push(o); if (o instanceof WireObject) this.porFio(o); else this.porPeca(o); } }

  _fio(de, ate, pts) { const w = new WireObject(de.object || null, de.terminalId || null, ate.object || null, ate.terminalId || null, pts.slice(1, -1).map((p) => ({ x: p.x, y: p.y }))); w.fromNode = de.node || null; w.toNode = ate.node || null; return w; }

  /** Executa um plano: cria emendas, fios e jumpers na grade. Devolve { fios, jumpers }. */
  executar(de, ate, plano) {
    const { engine } = this; const fios = []; const jumpers = []; let atual = plano.inicio ? this._emendar(plano.inicio.fio, plano.inicio) : de; const final = plano.fim ? this._emendar(plano.fim.fio, plano.fim) : ate;
    const { partes } = plano; let pts = null;
    for (const q of partes) {
      if (!q.salto) { pts = q.pts; continue; }
      const giro = q.deitado ? 0 : 1; const def = this._modeloGirado(q.salto.def, giro); const cx = (q.de.x + q.ate.x) / 2; const cy = (q.de.y + q.ate.y) / 2;
      this._numero = (this._numero || nextAutoLabelNumber(engine, def.name) - 1) + 1; const j = new CustomComponentObject(def, cx, cy, giro, this._numero); j.hideLabel = true; j.rotaAuto = true; const [t1, t2] = def.terminals; const direto = Math.hypot(cx + t1.x - q.de.x, cy + t1.y - q.de.y) < 1; const entra = direto ? t1 : t2; const sai = direto ? t2 : t1;
      const w = this._fio(atual, { kind: 'terminal', object: j, terminalId: entra.id }, pts); this._por(j, w); fios.push(w); jumpers.push(j); atual = { kind: 'terminal', object: j, terminalId: sai.id };
    }
    const w = this._fio(atual, final, pts); this._por(w); fios.push(w); return { fios, jumpers };
  }

  _modeloGirado(def, giro) { const k = `${def.id}|${giro}`; if (!this._girados) this._girados = new Map(); if (!this._girados.has(k)) this._girados.set(k, rotateComponentDefinition((typeof componentCatalogById !== 'undefined' && componentCatalogById.get(def.id)) || def, giro)); return this._girados.get(k); }

  // ---- refazer ----------------------------------------------------------------

  /** Refaz só o traçado de um fio (as pontas não mudam). Com Jumper no caminho, o fio vira dois ou mais. */
  refazerFio(w) {
    this.tirarFio(w); const de = w.fromNode ? { kind: 'node', node: w.fromNode } : { kind: 'terminal', object: w.fromObject, terminalId: w.fromTerminalId }; const ate = w.toNode ? { kind: 'node', node: w.toNode } : { kind: 'terminal', object: w.toObject, terminalId: w.toTerminalId };
    const A = Roteador.posicao(de); const B = Roteador.posicao(ate); const proprias = new Set([de.object, ate.object].filter(Boolean)); const r = A && B ? this.buscar(A, { alvos: [B], pecas: proprias }) : null; if (!r) { this.porFio(w); return false; }
    const { partes } = this.op.cruzar === 'jumper' || r.forcado ? this._saltar(r.pts, new Set(), proprias, r.forcado) : { partes: [{ pts: r.pts }] };
    if (partes.length === 1) { w.path = r.pts.slice(1, -1); this.porFio(w); return true; }
    this.engine.objects.splice(this.engine.objects.indexOf(w), 1); this.executar(de, ate, { partes }); return true;
  }

  /** Assinatura das ligações: para cada grupo de terminais ligados entre si, a lista deles. Serve para conferir que rotear não mudou o circuito. */
  assinatura() {
    const pai = new Map(); const raiz = (x) => { while (pai.get(x) !== x) x = pai.get(x); return x; }; const une = (a, b) => { if (!pai.has(a)) pai.set(a, a); if (!pai.has(b)) pai.set(b, b); const p = raiz(a); const q = raiz(b); if (p !== q) pai.set(p, q); }; const auto = new Set();
    for (const f of this.info.values()) une(...f.pontas); for (const o of this.pecas.keys()) if (o.rotaAuto && o.definition.kind === 'jumper') { const [a, b] = o.definition.terminals.map((t) => this._chave(null, o, t.id)); une(a, b); auto.add(a); auto.add(b); }
    const g = new Map(); for (const k of pai.keys()) { if (typeof k !== 'string' || auto.has(k)) continue; const r = raiz(k); if (!g.has(r)) g.set(r, []); g.get(r).push(k); } return [...g.values()].filter((l) => l.length > 1).map((l) => l.sort().join(',')).sort().join(';');
  }

  /** Desfaz os Jumpers que o próprio roteador pôs nestes fios: jumper + dois fios voltam a ser um fio só. Devolve o conjunto atualizado. */
  _juntarJumpers(fios) {
    const s = new Set(fios); const sai = (o) => { if (!this.novos.delete(o)) this.saem.add(o); };
    for (const j of [...this.pecas.keys()].filter((o) => o.rotaAuto && o.definition.kind === 'jumper')) {
      const lados = j.definition.terminals.map((t) => [...(this.pontas.get(this._chave(null, j, t.id)) || [])]); if (lados.some((l) => l.length !== 1) || lados[0][0] === lados[1][0] || !lados.some((l) => s.has(l[0]))) continue;
      const [a, b] = [lados[0][0], lados[1][0]]; const fora = (w) => (w.fromObject === j ? { node: w.toNode, object: w.toObject, terminalId: w.toTerminalId } : { node: w.fromNode, object: w.fromObject, terminalId: w.fromTerminalId });
      const w = this._fio(fora(a), fora(b), [{}, {}]); for (const x of [a, b]) { this.tirarFio(x); s.delete(x); sai(x); } this.tirarPeca(j); sai(j); this._por(w); s.add(w);
    }
    return s;
  }

  /** Liga todos os pontos de uma rede: começa pelo par mais próximo e vai trazendo o ponto mais perto do que já está ligado. Devolve { fios, extras (nós e jumpers), cruza, forcado }. */
  _ligarRede(pontos) {
    const arvore = new Set(); const extras = []; let cruza = 0; let forcado = false; const dist = (p, w) => { const q = this.info.get(w).pts; let d = Infinity; for (let i = 2; i < q.length; i += 2) d = Math.min(d, closestPointOnSegment(p.x, p.y, q[i - 2], q[i - 1], q[i], q[i + 1]).dist); return d; };
    let par = [0, 1]; let menor = Infinity; for (let i = 0; i < pontos.length; i++) for (let j = i + 1; j < pontos.length; j++) { const d = Math.abs(pontos[i].x - pontos[j].x) + Math.abs(pontos[i].y - pontos[j].y); if (d < menor) { menor = d; par = [i, j]; } }
    const ligar = (p, rota, chega) => {
      cruza += rota.cruza; if (rota.forcado) forcado = true; const partes = this.op.cruzar === 'jumper' || rota.forcado ? this._saltar(rota.pts, new Set(arvore), new Set([p.ponta.object, chega.object].filter(Boolean)), rota.forcado).partes : [{ pts: rota.pts }];
      const f = this.executar(p.ponta, chega, { partes }); f.fios.forEach((w) => arvore.add(w)); extras.push(...f.jumpers); return f.fios;
    };
    const ligados = [pontos[par[1]]]; { const p = pontos[par[0]]; const rota = this.buscar(p, { alvos: ligados, pecas: new Set([p.ponta.object, ligados[0].ponta.object].filter(Boolean)) }); if (rota) ligar(p, rota, ligados[0].ponta); ligados.push(p); }
    const faltam = pontos.filter((_, i) => !par.includes(i)).map((p) => ({ ...p, d: Math.min(...[...arvore].map((w) => dist(p, w)), Infinity) }));
    while (faltam.length) {
      let i = 0; for (let k = 1; k < faltam.length; k++) if (faltam[k].d < faltam[i].d) i = k; const [p] = faltam.splice(i, 1); const rota = this.buscar(p, { alvos: ligados, redeAlvo: arvore, pecas: new Set([p.ponta.object].filter(Boolean)) }); if (!rota) continue;
      const q = rota.pts[rota.pts.length - 1]; const terminal = ligados.find((l) => Math.abs(l.x - q.x) < 0.5 && Math.abs(l.y - q.y) < 0.5); let chega = terminal ? terminal.ponta : null; let novos = [];
      if (!chega) { // chegou no meio de um fio da rede: emenda ali
        const fio = [...arvore].find((w) => dist(q, w) < 0.6); if (!fio) continue; chega = this._emendar(fio, q);
        if (chega.nova) { arvore.delete(fio); extras.push(chega.node); novos = [...this.pontas.get(chega.node)]; novos.forEach((w) => arvore.add(w)); }
      }
      novos = ligar(p, rota, chega); ligados.push(p); for (const x of faltam) for (const w of novos) x.d = Math.min(x.d, dist(x, w));
    }
    return { fios: arvore, extras, cruza, forcado };
  }

  /** Tira uma rede pronta (ou, com volta = true, põe de novo). */
  _soltarRede(e, volta) { for (const o of [...e.fios, ...e.extras]) { if (volta) { this.novos.add(o); if (o instanceof WireObject) this.porFio(o); else if (!(o instanceof GridNode)) this.porPeca(o); } else { this.novos.delete(o); this.tirarFio(o); this.tirarPeca(o); } } }

  /** Quanto custa uma rede pronta: comprimento, dobras, jumpers e cruzamentos com as outras. */
  _custoDaRede(e) {
    let c = e.extras.filter((o) => o.definition).length * ROTA.salto + (e.forcado ? 1000 : 0); let cruza = 0;
    for (const w of e.fios) {
      const { pts } = this.info.get(w); c += (pts.length / 2 - 2) * ROTA.dobra;
      for (let i = 2; i < pts.length; i += 2) {
        const ax = Math.min(pts[i - 2], pts[i]); const bx = Math.max(pts[i - 2], pts[i]); const ay = Math.min(pts[i - 1], pts[i + 1]); const by = Math.max(pts[i - 1], pts[i + 1]); c += bx - ax + by - ay; const deitado = by - ay < 0.01;
        for (const x of this._em(ax, ay, bx, by).fios) { if (e.fios.has(x)) continue; const q = this.info.get(x).pts; for (let k = 2; k < q.length; k += 2) { const emPe = Math.abs(q[k] - q[k - 2]) < 0.01; if (emPe !== deitado) continue; if (deitado ? (q[k] > ax && q[k] < bx && ay > Math.min(q[k - 1], q[k + 1]) && ay < Math.max(q[k - 1], q[k + 1])) : (q[k + 1] > ay && q[k + 1] < by && ax > Math.min(q[k - 2], q[k]) && ax < Math.max(q[k - 2], q[k]))) cruza++; } }
      }
    }
    e.cruza = cruza; return c + cruza * (this.op.cruzar === 'jumper' ? ROTA.salto * 2 : ROTA.cruzar);
  }

  /**
   * Refaz as ligações inteiras a que estes fios pertencem: desfaz os nós e liga de novo, terminal por terminal; depois tenta melhorar, uma por
   * uma, as que ainda cruzam outras. Só mexe nos fios dados; nós em que chega algum outro fio ficam onde estão. É um gerador: devolve o
   * andamento (0 a 1) entre uma ligação e outra. A grade só muda em aplicar().
   */
  * refazerRedes(lista) {
    this.novos = new Set(); this.saem = new Set(); const fios = this._juntarJumpers(lista); const redes = []; const vistos = new Set();
    for (const w of fios) {
      if (vistos.has(w) || !this.info.has(w)) continue; const meus = new Set(); const pontas = new Map(); const fila = [w];
      while (fila.length) { const x = fila.pop(); if (meus.has(x)) continue; meus.add(x); vistos.add(x); const de = x.fromNode ? { kind: 'node', node: x.fromNode } : { kind: 'terminal', object: x.fromObject, terminalId: x.fromTerminalId }; const ate = x.toNode ? { kind: 'node', node: x.toNode } : { kind: 'terminal', object: x.toObject, terminalId: x.toTerminalId }; for (const p of [de, ate]) { const k = this.chaveDe(p); if (!pontas.has(k)) pontas.set(k, p); for (const y of this.pontas.get(k)) if (fios.has(y) && !meus.has(y)) fila.push(y); } }
      const pontos = []; const nosFora = []; for (const [k, p] of pontas) { const ligados = this.pontas.get(k); if (p.kind === 'node' && ligados.size > 1 && [...ligados].every((y) => meus.has(y))) nosFora.push(p.node); else { const q = Roteador.posicao(p); if (q) pontos.push({ ...q, ponta: p }); } }
      if (pontos.length < 2) continue; const xs = pontos.map((p) => p.x); const ys = pontos.map((p) => p.y); redes.push({ meus, pontos, nosFora, tam: Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) });
    }
    for (const r of redes) { for (const w of r.meus) { this.tirarFio(w); if (!this.novos.delete(w)) this.saem.add(w); } for (const n of r.nosFora) this.saem.add(n); }
    redes.sort((a, b) => (a.pontos.length > 2 !== b.pontos.length > 2 ? (a.pontos.length > 2 ? 1 : -1) : a.tam - b.tam)); // as curtas primeiro: são as que têm menos por onde ir
    const t0 = performance.now(); let feitas = 0; for (const r of redes) { r.pronta = this._ligarRede(r.pontos); feitas++; yield (feitas / redes.length) * 0.7; }
    for (let volta = 1; volta <= 3 && performance.now() - t0 < 6000; volta++) { // agora que todas têm lugar: tira uma, liga de novo e fica com a melhor das duas
      let melhorou = false; const lista2 = redes.filter((r) => { r.custo = this._custoDaRede(r.pronta); return r.pronta.cruza || r.pronta.forcado || r.pronta.extras.some((o) => o.definition); }).sort((a, b) => b.pronta.cruza - a.pronta.cruza); let k = 0;
      for (const r of lista2) {
        const velha = r.pronta; const custo = this._custoDaRede(velha); this._soltarRede(velha); const nova = this._ligarRede(r.pontos); if (this._custoDaRede(nova) < custo - 1) { r.pronta = nova; melhorou = true; } else { this._soltarRede(nova); this._soltarRede(velha, true); }
        k++; yield 0.7 + 0.1 * (volta - 1 + k / lista2.length); if (performance.now() - t0 > 12000) break;
      }
      if (!melhorou) break;
    }
    this.total = { fios: 0, jumpers: 0, forcados: 0, cruza: 0 }; for (const r of redes) { this._custoDaRede(r.pronta); this.total.fios += r.pronta.fios.size; this.total.jumpers += r.pronta.extras.filter((o) => o.definition).length; this.total.cruza += r.pronta.cruza; if (r.pronta.forcado) this.total.forcados++; } this.total.cruza = Math.round(this.total.cruza / 2); // cada cruzamento foi contado pelas duas redes
    return this.total;
  }

  /** Leva para a grade, de uma vez, o que refazerRedes() preparou. */
  aplicar() { const { objects } = this.engine; const ficam = objects.filter((o) => !this.saem.has(o)); objects.length = 0; for (const o of ficam) objects.push(o); for (const o of this.novos) objects.push(o); this.novos = null; }
}

/** Fios em que o roteador pode mexer: os da grade principal que não são vias internas de um barramento antigo. */
function fiosRoteaveis(engine) { return engine.objects.filter((o) => o instanceof WireObject && !o._compositeGroup && !o._busGroup && ![o.fromObject, o.toObject, o.fromNode, o.toNode].some((p) => p && p._compositeGroup)); }

/** Fios da seleção: os marcados e os ligados a algum componente ou nó marcado. */
function fiosDaSelecao(engine) { const s = new Set(typeof getMultiSelection === 'function' ? getMultiSelection(engine) : []); for (const o of engine.objects) if (o.selected) s.add(o); return fiosRoteaveis(engine).filter((w) => s.has(w) || s.has(w.fromObject) || s.has(w.toObject) || s.has(w.fromNode) || s.has(w.toNode)); }

/** Depois de arrastar componentes, com "Refazer o traçado ao mover" ligado: refaz os fios que saem do que foi movido (os que ficam entre peças movidas andaram junto). */
function rerotearAoMover(engine, movidos) {
  if (typeof appSettings === 'undefined' || !appSettings.rerouteOnMove) return; const s = new Set(movidos); const dentro = (o, n) => s.has(n || o); const fios = fiosRoteaveis(engine).filter((w) => dentro(w.fromObject, w.fromNode) !== dentro(w.toObject, w.toNode)); if (!fios.length) return;
  const r = new Roteador(engine, { cruzar: appSettings.wireCrossing }); for (const w of fios) r.tirarFio(w); for (const w of fios) r.refazerFio(w); _rotaMudou(engine);
}

/** Avisa quem desenha que os fios mudaram de lugar. */
function _rotaMudou(engine) { window._topologyEditVersion = (window._topologyEditVersion || 0) + 1; if (typeof engine.invalidateStaticLayer === 'function') engine.invalidateStaticLayer(); if (typeof engine.requestRender === 'function') engine.requestRender(); }

/**
 * Roteia de novo uma lista de fios (as ligações inteiras, com os nós). Muitos fios: mostra o andamento e deixa cancelar.
 * Devolve { ok, fios, jumpers, forcados, cruza, ms } — ok false = nada mudou.
 */
async function rotearFios(engine, fios, op = {}) {
  if (!fios.length) return { ok: false, motivo: 'nenhum fio para rotear' }; const t0 = performance.now(); const r = new Roteador(engine, op); const antes = r.assinatura(); const n0 = engine.objects.length;
  let painel = null; let cancelado = false; let pausa = performance.now();
  try {
    const g = r.refazerRedes(fios); let p = g.next();
    while (!p.done) {
      if (performance.now() - pausa > 40 && !op.sincrono) {
        if (!painel && performance.now() - t0 > 350) { painel = document.createElement('div'); painel.className = 'choice-dialog-overlay rota-andamento'; painel.innerHTML = '<div class="choice-dialog-panel"><div class="choice-dialog-title">Roteando…</div><progress max="1" style="width:260px"></progress><div class="choice-dialog-actions" style="margin-top:12px"><button type="button" class="choice-dialog-btn">Cancelar</button></div></div>'; painel.querySelector('button').addEventListener('click', () => { cancelado = true; }); document.body.appendChild(painel); }
        if (painel) painel.querySelector('progress').value = p.value; await new Promise((ok) => setTimeout(ok, 0)); pausa = performance.now(); if (cancelado) break;
      }
      p = g.next();
    }
  } catch (err) { console.error(err); return { ok: false, motivo: err.message || String(err) }; } finally { if (painel) painel.remove(); }
  if (cancelado) return { ok: false, motivo: 'cancelado' }; if (engine.objects.length !== n0) return { ok: false, motivo: 'a grade mudou enquanto o roteador trabalhava' };
  if (r.assinatura() !== antes) return { ok: false, motivo: 'a ligação mudaria — nada foi alterado' };
  if (typeof recordUndoSnapshot === 'function' && op.desfazer !== false) recordUndoSnapshot(fios.length > 1 ? `Roteamento (${fios.length} fios)` : 'Roteamento do fio');
  r.aplicar(); _rotaMudou(engine); return { ok: true, ...r.total, ms: Math.round(performance.now() - t0) };
}

/** Botão "Rotear trilhas" da barra lateral: refazer a seleção ou tudo, e as opções do roteador. */
function createRouterAction(engine) {
  return {
    id: 'router-action', label: 'Rotear trilhas (refazer o traçado dos fios)', isAction: true,
    icon: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 19V8h7v8h9" fill="none" stroke="#e8a33d" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 4h12v7" fill="none" stroke="#4fc3f7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="20" cy="16" r="2" fill="none" stroke="#e8a33d" stroke-width="1.5"/><circle cx="16" cy="13" r="2" fill="none" stroke="#4fc3f7" stroke-width="1.5"/></svg>',
    onInvoke: () => abrirPainelDeRota(engine),
  };
}

function abrirPainelDeRota(engine) {
  const todos = fiosRoteaveis(engine); const sel = fiosDaSelecao(engine); const o = document.createElement('div'); o.className = 'choice-dialog-overlay'; const p = document.createElement('div'); p.className = 'choice-dialog-panel'; o.appendChild(p);
  const el = (tag, cls, texto) => { const e = document.createElement(tag); e.className = cls; if (texto) e.textContent = texto; return e; }; p.append(el('div', 'choice-dialog-title', 'Rotear trilhas'), el('div', 'choice-dialog-message', 'Refaz o caminho dos fios só com ângulos retos, contornando componentes e sem deitar um fio sobre o outro. As ligações não mudam (isso é conferido no fim), e dá para desfazer com Ctrl+Z.'));
  const form = el('div', 'form-dialog-fields'); p.appendChild(form); const fechar = () => { o.remove(); document.removeEventListener('keydown', esc, true); }; const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } }; document.addEventListener('keydown', esc, true); o.addEventListener('mousedown', (e) => { if (e.target === o) fechar(); });
  const cruza = _appendChoiceRow(form, 'Quando uma trilha precisa cruzar outra', appSettings.wireCrossing, [['livre', 'cruza em ângulo reto'], ['jumper', 'salta com um Jumper']]); cruza.addEventListener('change', () => { appSettings.wireCrossing = cruza.value; });
  const novos = _appendYesNoRow(form, 'Rotear também os fios novos', appSettings.organizeWireRouting); novos.addEventListener('change', () => { appSettings.organizeWireRouting = novos.value === 'sim'; });
  const mover = _appendYesNoRow(form, 'Refazer ao mover componentes', appSettings.rerouteOnMove); mover.addEventListener('change', () => { appSettings.rerouteOnMove = mover.value === 'sim'; });
  const acoes = el('div', 'choice-dialog-actions'); p.appendChild(acoes); const botao = (texto, principal, fn, ligado) => { const b = el('button', `choice-dialog-btn${principal ? ' primary' : ''}`, texto); b.type = 'button'; b.disabled = !ligado; b.addEventListener('click', () => { fechar(); if (fn) fn(); }); acoes.appendChild(b); };
  const op = () => ({ cruzar: appSettings.wireCrossing }); botao(`Rotear a seleção (${sel.length})`, sel.length > 0, () => rotearEAvisar(engine, fiosDaSelecao(engine), op()), sel.length > 0); botao(`Rotear tudo (${todos.length})`, sel.length === 0, () => rotearEAvisar(engine, fiosRoteaveis(engine), op()), todos.length > 0); botao('Fechar', false, null, true); document.body.appendChild(o);
}

/** Roteia e conta o resultado numa notificação. */
async function rotearEAvisar(engine, fios, op) {
  const r = await rotearFios(engine, fios, op); if (typeof notificationCenter === 'undefined') return r; const s = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  notificationCenter.notify(r.ok ? `Roteado: ${s(r.fios, 'fio', 'fios')}, ${s(r.cruza, 'cruzamento', 'cruzamentos')}${r.jumpers ? `, ${s(r.jumpers, 'jumper', 'jumpers')}` : ''}.` : `Não roteou: ${r.motivo}.`); return r;
}
