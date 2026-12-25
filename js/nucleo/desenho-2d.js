/**
 * desenho-2d.js — v0.195
 *
 * DESENHO RÁPIDO DA GRADE 2D. Medido com o exemplo de 1536 relés (≈ 3 mil
 * componentes, 11 mil fios), numa máquina SEM placa de vídeo: o desenho antigo
 * levava 250 a 350 ms por quadro com tudo na tela.
 *
 * Em vez de guardar pedaços prontos da tela e torcer para lembrar de refazê-los
 * quando algo muda, aqui cada peça ficou barata o bastante para a tela inteira
 * ser refeita a cada mudança — não há o que ficar desatualizado:
 *
 *   - COMPONENTES: o desenho de verdade (script ou peças) roda uma vez por
 *     modelo × estado × zoom e vira uma figurinha num atlas; cada instância é só
 *     uma cópia dela. 1500 relés parados = 1 desenho + 1500 cópias.
 *   - FIOS: um traçado só por cor, em vez de um stroke por fio, e a geometria
 *     sai direto das pontas (sem criar um objeto por ponto).
 *   - TEXTOS (nome, tensão): figurinhas também.
 *   - LONGE (zoom < 40%): milhares de fios de 1 pixel. Aí é mais rápido pintar
 *     os pixels diretamente numa imagem e copiá-la de uma vez do que pedir cada
 *     linha ao canvas (16 mil segmentos: 72 ms → 6 ms).
 *
 * O caminho antigo (um .render() por objeto) continua em engine.js e volta se
 * "Desenho rápido" for desligado nas Configurações, ou sozinho se algo aqui
 * falhar. Quem desenha de um jeito que não dá para copiar (barramento,
 * instrumentos, caixas montadas, anotações, itens selecionados) continua
 * passando pelo próprio .render().
 */

/** Abaixo deste zoom a grade é pintada pixel a pixel. */
const D2_ZOOM_LONGE = 0.4;
/** Abaixo deste zoom as tensões dos terminais não são escritas (ficariam umas por cima das outras). */
const D2_ZOOM_TENSOES = 0.55;
/** A palavra "flutuando" é comprida: abaixo deste zoom uma cobriria a outra. */
const D2_ZOOM_FLUTUANDO = 0.85;
/** Abaixo deste zoom somem os nomes automáticos ("Relé 37") e os papéis dos terminais ("coilA"): só se sobreporiam. Nomes dados pela pessoa continuam. */
const D2_ZOOM_NOMES = 0.6;
/** Lado (px) e quantidade máxima de páginas do atlas. */
const D2_ATLAS_LADO = 1024;
const D2_ATLAS_PAGINAS = 8;
/** Componente maior que isto na tela é desenhado direto (há poucos visíveis, e a figurinha seria enorme). */
const D2_FIGURINHA_MAX = 320;
/** Tipos que sempre passam pelo próprio .render(). */
const D2_DIRETOS = new Set(['composite', 'busbar', 'voltmeter', 'ammeter', 'oscilloscope', 'motor', 'cam-motor', 'text-label', 'arrow-shape', 'rect-shape', 'ellipse-shape', 'bezier-line']);
/** Desses, os que ficam POR CIMA dos fios no zoom afastado (os outros ficam por baixo, o que obriga a uma cópia a mais da tela). */
const D2_POR_CIMA = new Set(['text-label', 'motor', 'cam-motor', 'voltmeter', 'ammeter', 'oscilloscope']);
/**
 * No zoom afastado, só vira retângulo simplificado o componente menor que isto
 * (px) na tela: com figurinhas, o desenho de verdade não custa mais. Um relé
 * vira retângulo antes: pequeno, a cor diz melhor que a haste se está armado.
 */
const D2_SIMPLES_MAX = 12; const D2_SIMPLES_MAX_RELE = 22;

const D2_COR_FIO = '#4fc3f7';
const D2_COR_ENERGIZADO = '#ffca28';

/** '#rrggbb' -> inteiro na ordem dos bytes do ImageData (opaco). */
function _d2Pixel(hex) {
  const n = parseInt(hex.slice(1), 16);
  return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
}
const D2_PX_FIO = _d2Pixel(D2_COR_FIO);
const D2_PX_ENERGIZADO = _d2Pixel(D2_COR_ENERGIZADO);

/** Pontos do último fio pedido a fioPontos: x, y, x, y... (em coordenadas do mundo). */
let FIO_PTS = new Float64Array(256);

/**
 * Pontos de um fio (extremo, quebras, extremo) em FIO_PTS, sem criar objeto
 * nenhum — o mesmo que wire.worldPoints(), para quem percorre milhares de fios
 * (desenho e busca do que está sob o cursor). Devolve quantos pontos, ou 0 se
 * alguma ponta sumiu.
 */
function fioPontos(w) {
  const n = w.path.length + 2;
  if (FIO_PTS.length < n * 2) FIO_PTS = new Float64Array(n * 4);
  const P = FIO_PTS; const a = w.fromNode; const b = w.toNode; const oa = w.fromObject; const ob = w.toObject;
  if ((a || oa || w)._compositeGroup || (b || ob || w)._compositeGroup) { // ponta dentro de uma caixa montada: vai para o terminal da caixa
    const p = w.worldPoints(); if (!p) return 0;
    for (let i = 0; i < p.length; i++) { P[i * 2] = p[i].x; P[i * 2 + 1] = p[i].y; }
    return p.length;
  }
  if (a) { P[0] = a.x; P[1] = a.y; } else {
    if (!oa) return 0;
    if (w._d2da !== oa.definition || w._d2ia !== w.fromTerminalId) { w._d2da = oa.definition; w._d2ia = w.fromTerminalId; w._d2ta = oa.definition.terminals.find((t) => t.id === w.fromTerminalId) || null; }
    if (!w._d2ta) return 0;
    P[0] = oa.x + w._d2ta.x; P[1] = oa.y + w._d2ta.y;
  }
  const u = (n - 1) * 2;
  if (b) { P[u] = b.x; P[u + 1] = b.y; } else {
    if (!ob) return 0;
    if (w._d2db !== ob.definition || w._d2ib !== w.toTerminalId) { w._d2db = ob.definition; w._d2ib = w.toTerminalId; w._d2tb = ob.definition.terminals.find((t) => t.id === w.toTerminalId) || null; }
    if (!w._d2tb) return 0;
    P[u] = ob.x + w._d2tb.x; P[u + 1] = ob.y + w._d2tb.y;
  }
  for (let i = 1; i < n - 1; i++) { const p = w.path[i - 1]; P[i * 2] = p.x; P[i * 2 + 1] = p.y; }
  return n;
}

/** A partir de quantos objetos vale montar o índice espacial, e o lado (unidades do mundo) de cada célula dele. */
const D2_INDICE_MIN = 1500;
const D2_CELULA = 256;

/**
 * Sinal de "alguém pode ter mudado algo de lugar": sobe a cada clique, tecla ou
 * arquivo solto. Enquanto um botão do mouse está apertado (arrastando peças ou
 * fios) nada fica guardado. Arrastar a CÂMERA com a Mão não conta.
 */
const D2_EDICAO = { n: 0, arrastando: false };
(function () {
  const soCamera = (e) => typeof engine !== 'undefined' && engine.activeTool && engine.activeTool.id === 'hand' && e.target && e.target.tagName === 'CANVAS';
  const aperta = (e) => { if (!soCamera(e)) { D2_EDICAO.n++; D2_EDICAO.arrastando = true; } };
  const solta = () => { if (D2_EDICAO.arrastando) { D2_EDICAO.n++; D2_EDICAO.arrastando = false; } };
  ['pointerdown', 'mousedown'].forEach((t) => window.addEventListener(t, aperta, true));
  ['pointerup', 'mouseup', 'pointercancel', 'blur'].forEach((t) => window.addEventListener(t, solta, true));
  ['keydown', 'keyup', 'drop', 'paste', 'change', 'input', 'click'].forEach((t) => window.addEventListener(t, (e) => { if (!soCamera(e)) D2_EDICAO.n++; }, true));
})();

/** Índice espacial da grade: o que há em cada quadrado de D2_CELULA × D2_CELULA. Só vale para a cena parada em que foi montado. */
class IndiceDaGrade {
  constructor(engine) {
    this.ref = engine.objects; this.n = engine.objects.length; this.versao = window._topologyEditVersion || 0; this.edicao = D2_EDICAO.n;
    this.sempre = []; this.comps = []; this.nos = []; this.fios = []; this.folga = 60; this.celulas = new Map(); this._carimbo = 0;
    const dentro = !!engine._isCompositeSubEditor;
    for (const o of engine.objects) {
      if (o._compositeGroup && !dentro) continue; // dentro de uma caixa "Montar componente": quem mostra é a caixa
      if (o instanceof WireObject) { this.fios.push(o); o._d2v = 0; this._porFio(o); } else if (o instanceof GridNode) { this.nos.push(o); this._celula(Math.floor(o.x / D2_CELULA), Math.floor(o.y / D2_CELULA)).nos.push(o); } else if (o instanceof CustomComponentObject && !D2_DIRETOS.has(o.definition.kind)) {
        this.comps.push(o); this.folga = Math.max(this.folga, Math.max(o.definition.width || 40, o.definition.height || 40) / 2 + 30);
        this._celula(Math.floor(o.x / D2_CELULA), Math.floor(o.y / D2_CELULA)).comps.push(o);
      } else this.sempre.push(o); // anotações, instrumentos, barramentos: poucos e de tamanho variável
    }
  }

  serve(engine) { return this.ref === engine.objects && this.n === engine.objects.length && this.versao === (window._topologyEditVersion || 0) && this.edicao === D2_EDICAO.n; }

  _celula(i, j) { const k = i * 65536 + j; let c = this.celulas.get(k); if (!c) { c = { comps: [], nos: [], fios: [] }; this.celulas.set(k, c); } return c; }

  _porFio(w) {
    const n = fioPontos(w); const P = FIO_PTS;
    for (let s = 1; s < n; s++) {
      const xa = P[s * 2 - 2]; const ya = P[s * 2 - 1]; const xb = P[s * 2]; const yb = P[s * 2 + 1];
      const i1 = Math.floor(Math.max(xa, xb) / D2_CELULA); const j1 = Math.floor(Math.max(ya, yb) / D2_CELULA);
      for (let i = Math.floor(Math.min(xa, xb) / D2_CELULA); i <= i1; i++) for (let j = Math.floor(Math.min(ya, yb) / D2_CELULA); j <= j1; j++) { const f = this._celula(i, j).fios; if (f[f.length - 1] !== w) f.push(w); }
    }
  }

  /** O que encosta no retângulo (mundo). Com quase tudo à vista, devolve as listas inteiras. */
  buscar(esq, topo, dir, base) {
    const f = this.folga; const i0 = Math.floor((esq - f) / D2_CELULA); const i1 = Math.floor((dir + f) / D2_CELULA); const j0 = Math.floor((topo - f) / D2_CELULA); const j1 = Math.floor((base + f) / D2_CELULA);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > this.celulas.size * 0.7) return this;
    const r = { comps: [], nos: [], fios: [] }; const c = ++this._carimbo;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const q = this.celulas.get(i * 65536 + j); if (!q) continue;
      for (const o of q.comps) r.comps.push(o);
      for (const o of q.nos) r.nos.push(o);
      for (const w of q.fios) if (w._d2v !== c) { w._d2v = c; r.fios.push(w); }
    }
    return r;
  }
}

class Desenho2D {
  constructor() {
    this._paginas = [];
    this._rascunho = document.createElement('canvas');
    this._rctx = this._rascunho.getContext('2d', { willReadFrequently: true });
    this._corte = new Int32Array(4); // retângulo (pixels) em que o modo "longe" pode pintar: x0, y0, x1, y1
    this._esquecer();
  }

  /** A cena mudou: joga fora figurinhas, índice e a imagem do quadro anterior. */
  invalidar() { this._esquecer(); this._indice = null; this._foto = null; }

  /** Joga fora todas as figurinhas (mudou uma opção de desenho, ou um modelo foi editado). */
  _esquecer() {
    this._modelos = new Map(); // definição -> { zoom, porEstado: Map }
    this._textos = new Map(); // fonte|cor|texto -> figurinha
    this._pagina = 0;
    for (const p of this._paginas) { p.x = 0; p.y = 0; p.alt = 0; p.ctx.clearRect(0, 0, D2_ATLAS_LADO, D2_ATLAS_LADO); }
  }

  /** Reserva um retângulo w × h no atlas. */
  _alocar(w, h) {
    for (;;) {
      let p = this._paginas[this._pagina];
      if (!p) {
        const cv = document.createElement('canvas'); cv.width = D2_ATLAS_LADO; cv.height = D2_ATLAS_LADO;
        p = { cv, ctx: cv.getContext('2d'), x: 0, y: 0, alt: 0 }; this._paginas.push(p);
      }
      if (p.x + w > D2_ATLAS_LADO) { p.x = 0; p.y += p.alt; p.alt = 0; }
      if (p.y + h <= D2_ATLAS_LADO) {
        const r = { cv: p.cv, ctx: p.ctx, x: p.x, y: p.y, w, h };
        p.x += w + 1; p.alt = Math.max(p.alt, h + 1);
        return r;
      }
      if (this._pagina + 1 >= D2_ATLAS_PAGINAS) { this._cheio = true; this._esquecer(); } else this._pagina++;
    }
  }

  /**
   * Faz uma figurinha: roda desenhar(ctx, camera) num rascunho com folga em
   * volta, recorta o que foi pintado e guarda no atlas (e, no modo "longe",
   * também os pixels).
   */
  _figurinha(larg, alt, zoom, desenhar) {
    const mx = Math.ceil(larg * zoom * 0.75 + 45 * zoom + 45); const my = Math.ceil(alt * zoom * 0.75 + 45 * zoom + 45);
    const W = mx * 2; const H = my * 2; const g = this._rctx;
    if (this._rascunho.width < W || this._rascunho.height < H) { this._rascunho.width = Math.max(W, this._rascunho.width); this._rascunho.height = Math.max(H, this._rascunho.height); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    desenhar(g, { x: mx, y: my, scale: zoom });
    const px = new Uint32Array(g.getImageData(0, 0, W, H).data.buffer);
    let x0 = W; let y0 = H; let x1 = -1; let y1 = -1;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (px[i] >>> 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return { w: 0, h: 0 };
    const w = x1 - x0 + 1; const h = y1 - y0 + 1;
    if (this._longe) { // só os pixels interessam
      const pix = new Uint32Array(w * h);
      for (let y = 0; y < h; y++) pix.set(px.subarray((y0 + y) * W + x0, (y0 + y) * W + x0 + w), y * w);
      return { w, h, ox: x0 - mx, oy: y0 - my, pix };
    }
    if (w > D2_ATLAS_LADO || h > D2_ATLAS_LADO) return null;
    const s = this._alocar(w, h);
    s.ctx.drawImage(this._rascunho, x0, y0, w, h, s.x, s.y, w, h);
    s.ox = x0 - mx; s.oy = y0 - my;
    return s;
  }

  /** Um número/texto que identifica como o estado do componente aparece no desenho. */
  static _chaveEstado(kind, st) {
    if (!st) return '';
    if (st.animId === undefined) {
      if (kind === 'relay' || kind === 'impulse-relay') return Math.round((st.armProgress || 0) * 24) * 4 + (st.energized ? 2 : 0) + (st.latched ? 1 : 0);
      if (kind === 'switch' || kind === 'lamp' || kind === 'led') return st.on ? 1 : 0;
    }
    let s = '';
    for (const k in st) { const v = st[k]; const t = typeof v; if (t === 'number') s += `${k}${Math.round(v * 60) / 60};`; else if (t !== 'object') s += `${k}${v};`; }
    return s;
  }

  _figurinhaDo(o, zoom, pedeSimples) {
    const def = o.definition; let m = this._modelos.get(def);
    const simples = pedeSimples && (appSettings.simplifiedRendering || Math.max(def.width || 40, def.height || 40) * zoom < (def.kind === 'relay' || def.kind === 'impulse-relay' ? D2_SIMPLES_MAX_RELE : D2_SIMPLES_MAX));
    if (!m) { m = { zoom: -1, porEstado: null }; this._modelos.set(def, m); }
    if (m.zoom !== zoom || m.simples !== simples || m.volts !== def.workingVoltage || m.longe !== this._longe) { m.zoom = zoom; m.simples = simples; m.longe = this._longe; m.volts = def.workingVoltage; m.porEstado = new Map(); }
    const st = o.logicState; const onda = o.sourceOverride && o.sourceOverride.wave; // fonte com a forma de onda trocada: outro símbolo
    const chave = onda ? `${onda}|${Desenho2D._chaveEstado(def.kind, st)}` : Desenho2D._chaveEstado(def.kind, st);
    let s = m.porEstado.get(chave);
    if (s === undefined) {
      if (m.porEstado.size > 200) m.porEstado.clear(); // estado contínuo (animação longa): não guarda para sempre
      const estado = st && typeof st.armProgress === 'number' ? { ...st, armProgress: Math.round(st.armProgress * 24) / 24 } : st;
      this._cheio = false;
      s = this._figurinha(def.width || 40, def.height || 40, zoom, (g, cam) => {
        if (simples) drawComponentSimplified(g, cam, def, 0, 0, { state: estado }); else drawComponentShape(g, cam, onda ? o.effectiveDefinition() : def, 0, 0, { alpha: 1, ghost: false, state: estado, hideTerminalLabels: zoom < D2_ZOOM_NOMES });
      });
      if (this._cheio) return this._figurinhaDo(o, zoom, pedeSimples); // o atlas foi esvaziado no meio: refaz já no novo
      m.porEstado.set(chave, s);
    }
    return s;
  }

  /** Escreve um texto já pronto no atlas. alinha: 0 = esquerda, 1 = centro, 2 = direita; base: 0 = topo, 1 = meio, 2 = embaixo. */
  _texto(ctx, txt, px, cor, x, y, alinha, base) {
    const chave = `${px}|${cor}|${txt}`; let s = this._textos.get(chave);
    if (!s) {
      const g = this._rctx; g.setTransform(1, 0, 0, 1, 0, 0); g.font = `${px}px sans-serif`;
      const w = Math.min(D2_ATLAS_LADO, Math.ceil(g.measureText(txt).width) + 2); const h = Math.ceil(px * 1.35);
      s = this._alocar(w, h); s.ctx.font = g.font; s.ctx.textAlign = 'left'; s.ctx.textBaseline = 'middle'; s.ctx.fillStyle = cor; s.ctx.fillText(txt, s.x + 1, s.y + h / 2);
      this._textos.set(chave, s);
    }
    const dx = alinha === 1 ? s.w / 2 : (alinha === 2 ? s.w - 1 : 1); const dy = base === 0 ? s.h * 0.13 : (base === 1 ? s.h / 2 : s.h * 0.87);
    ctx.drawImage(s.cv, s.x, s.y, s.w, s.h, Math.round(x - dx), Math.round(y - dy), s.w, s.h);
  }

  // ------------------------------------------------------------------------

  /** Desenha tudo que está em engine.objects. */
  desenhar(engine) {
    const { ctx, canvas, camera } = engine; const zoom = camera.scale; const ajuste = typeof appSettings !== 'undefined' ? appSettings : {};
    const cfg = `${ajuste.monochromeRendering ? `${ajuste.monochromeColor}${ajuste.monochromeFillColor}` : ''}|${ajuste.hideComponentTexts ? ajuste.hideComponentTextsCondition : ''}|${ajuste.polygonalShapeSimplification}|${ajuste.disableAntialiasing}`;
    if (cfg !== this._cfg) { this._cfg = cfg; this._esquecer(); this._foto = null; }

    const motor = engine.simulationActive && ajuste.highlightEnergizedWires !== false ? engine._motorCircuito : null;
    this._longe = zoom < D2_ZOOM_LONGE;
    let idx = null; // cena grande e parada: índice espacial em vez de percorrer tudo a cada quadro
    if (engine.objects.length >= D2_INDICE_MIN && !D2_EDICAO.arrastando) { if (!this._indice || !this._indice.serve(engine)) this._indice = new IndiceDaGrade(engine); idx = this._indice; }
    const mud = engine._mudancas;
    if (!(this._longe && idx && mud && this._repintar(engine, ctx, canvas, camera, idx, motor, mud))) {
      const v = this._visiveis(engine, zoom, idx); v.motor = motor; v.idx = idx;
      engine._lastFrameVisibleCount = v.comps.length + v.diretos.length + v.nos.length + v.fios.length;
      if (this._longe) this._desenharLonge(engine, ctx, canvas, camera, v); else { engine._limparTela(ctx, canvas); this._foto = null; this._desenharPerto(engine, ctx, canvas, camera, ajuste, v); }
    }
    if (mud) { mud.tudo = false; mud.comps.clear(); mud.redes.clear(); }
  }

  /** O que está à vista, separado por como é desenhado. */
  _visiveis(engine, zoom, idx) {
    const r = engine._computeVisibleWorldRect(); const { left: esq, top: topo, right: dir, bottom: base } = r;
    const v = { fundo: [], comps: [], diretos: [], fios: [], nos: [] }; const dentro = !!engine._isCompositeSubEditor;
    const comp = (o) => {
      const def = o.definition;
      if (D2_DIRETOS.has(def.kind) || o.selected || Math.max(def.width || 40, def.height || 40) * zoom > D2_FIGURINHA_MAX) { if (!o.isOutsideViewport(r)) v.diretos.push(o); return; }
      const m = Math.max(def.width || 40, def.height || 40) / 2 + 30;
      if (o.x + m >= esq && o.x - m <= dir && o.y + m >= topo && o.y - m <= base) v.comps.push(o);
    };
    const no = (o) => { if (o.x >= esq && o.x <= dir && o.y >= topo && o.y <= base) v.nos.push(o); };
    for (const o of idx ? idx.sempre : engine.objects) {
      if (!idx && o._compositeGroup && !dentro) continue; // dentro de uma caixa "Montar componente": quem mostra é a caixa
      if (o instanceof WireObject) v.fios.push(o); else if (o instanceof GridNode) no(o); else if (o instanceof CustomComponentObject) comp(o); else if (typeof o.render === 'function') v.fundo.push(o);
    }
    if (idx) { const q = idx.buscar(esq, topo, dir, base); q.comps.forEach(comp); q.nos.forEach(no); v.fios = q.fios; }
    return v;
  }

  /** Quem se desenha sozinho. No zoom afastado, um letreiro grande continua legível e um pequeno demais some (o modo simplificado o trocaria por uma caixa). */
  static _direto(o, ctx, camera, canvas, engine) {
    if (o.definition && o.definition.kind === 'text-label' && !o.selected) {
      const base = (o.definition.texts && o.definition.texts[0]) || {}; const p = o.textOverride || base; const px = (p.fontSize || base.fontSize || 14) * camera.scale;
      if (px < 5 && camera.scale < D2_ZOOM_NOMES) return;
      const simples = !o.rotationSteps && !(p.bold || p.italic || p.fontFamily || base.bold || base.italic || base.fontFamily);
      if (simples && px <= 40 && !shouldHideComponentTexts(camera) && !appSettings.monochromeRendering) { // letreiro comum: figurinha do texto (um projeto grande tem centenas)
        const alinha = p.align || base.align || 'center';
        engine._desenho2d._texto(ctx, p.text || base.text || '', Math.round(px), p.color || base.color || '#ffffff', (o.x + (base.x || 0)) * camera.scale + camera.x, (o.y + (base.y || 0)) * camera.scale + camera.y, alinha === 'left' ? 0 : (alinha === 'right' ? 2 : 1), 1);
        return;
      }
      if (camera.scale < D2_ZOOM_NOMES) { if (!shouldHideComponentTexts(camera)) drawComponentShape(ctx, camera, o.effectiveDefinition(), o.x, o.y, { alpha: 1, ghost: false }); return; }
    }
    o.render(ctx, camera, canvas, engine);
  }

  // ---- Perto: figurinhas + um traçado por cor ----

  _desenharPerto(engine, ctx, canvas, camera, ajuste, { fundo, comps, diretos, fios, nos, motor }) {
    const zoom = camera.scale; const cx = camera.x; const cy = camera.y; const L = canvas.width; const A = canvas.height;
    PerfProfiler.begin('Desenho2D: fundo e anotações');
    for (const o of fundo) o.render(ctx, camera, canvas, engine);
    for (const o of diretos) if (!o.selected) Desenho2D._direto(o, ctx, camera, canvas, engine);
    PerfProfiler.end();

    PerfProfiler.begin('Desenho2D: componentes');
    const simples = shouldUseSimplifiedRendering(camera); const pontes = []; // jumpers: saltam POR CIMA dos fios, então são desenhados depois deles
    const peca = (o) => {
      const s = this._figurinhaDo(o, zoom, simples);
      if (s === null) o.render(ctx, camera, canvas, engine);
      else if (s.w) ctx.drawImage(s.cv, s.x, s.y, s.w, s.h, Math.round(o.x * zoom + cx) + s.ox, Math.round(o.y * zoom + cy) + s.oy, s.w, s.h);
    };
    for (const o of comps) if (o.definition.kind === 'jumper') pontes.push(o); else peca(o);
    PerfProfiler.end();

    PerfProfiler.begin('Desenho2D: fios');
    const setas = !!motor && ajuste.showCurrentDirection !== false; if (setas) atualizarSentidoDosFios(engine);
    const apagados = new Path2D(); const acesos = new Path2D(); const pontas = new Path2D(); let temSeta = false; const escolhidos = [];
    const tam = Math.max(5, 7 * zoom);
    for (const w of fios) {
      if (w.selected) { escolhidos.push(w); continue; }
      const n = fioPontos(w); if (!n) continue;
      const P = FIO_PTS; let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (let i = 0; i < n * 2; i += 2) { const x = P[i] * zoom + cx; const y = P[i + 1] * zoom + cy; P[i] = x; P[i + 1] = y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < -4 || x0 > L + 4 || y1 < -4 || y0 > A + 4) continue;
      const aceso = motor !== null && motor.redeEnergizada(w._rede); const t = aceso ? acesos : apagados;
      t.moveTo(P[0], P[1]); for (let i = 2; i < n * 2; i += 2) t.lineTo(P[i], P[i + 1]);
      if (aceso && setas && w._sentido) temSeta = this._seta(pontas, P, n, w._sentido, tam) || temSeta;
    }
    ctx.lineWidth = Math.max(1.5, 2.5 * zoom); ctx.lineCap = 'round'; ctx.lineJoin = ctx.lineWidth > 3 ? 'round' : 'miter'; ctx.miterLimit = 3;
    ctx.strokeStyle = D2_COR_FIO; ctx.stroke(apagados);
    ctx.strokeStyle = D2_COR_ENERGIZADO; ctx.stroke(acesos);
    if (temSeta) { ctx.fillStyle = D2_COR_ENERGIZADO; ctx.fill(pontas); ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.lineJoin = 'miter'; ctx.stroke(pontas); }
    PerfProfiler.end();

    if (nos.length) {
      const raio = Math.max(3, 5 * zoom); const a = new Path2D(); const b = new Path2D();
      for (const n of nos) { if (n.selected) continue; const t = motor !== null && motor.redeEnergizada(n._rede) ? b : a; const x = n.x * zoom + cx; const y = n.y * zoom + cy; t.moveTo(x + raio, y); t.arc(x, y, raio, 0, Math.PI * 2); }
      ctx.fillStyle = D2_COR_FIO; ctx.fill(a); ctx.fillStyle = D2_COR_ENERGIZADO; ctx.fill(b);
    }
    pontes.forEach(peca);

    PerfProfiler.begin('Desenho2D: textos');
    if (!simples) this._textosDosComponentes(engine, ctx, camera, comps);
    PerfProfiler.end();
    for (const w of escolhidos) w.render(ctx, camera, canvas, engine);
    for (const n of nos) if (n.selected) n.render(ctx, camera);
    for (const o of diretos) if (o.selected) o.render(ctx, camera, canvas, engine);
  }

  _textosDosComponentes(engine, ctx, camera, comps) {
    const zoom = camera.scale; const cx = camera.x; const cy = camera.y;
    if (engine.simulationActive && zoom >= D2_ZOOM_TENSOES) {
      const px = Math.max(8, Math.round(9 * zoom)); const abaixo = 7 * zoom;
      for (const o of comps) {
        const nets = o._netVoltages; if (!nets || o.definition.hideVoltages) continue;
        for (const t of o.definition.terminals) {
          const v = nets.get(t.id); if (v === undefined) continue;
          const x = (o.x + t.x) * zoom + cx; const y = (o.y + t.y) * zoom + cy + abaixo;
          if (o._netFloating && o._netFloating.has(t.id)) { if (zoom >= D2_ZOOM_FLUTUANDO) this._texto(ctx, 'flutuando', px, '#bdbdbd', x, y, 1, 0); } else this._texto(ctx, `${formatVoltage(v)}V`, px, '#ffd54f', x, y, 1, 0);
        }
      }
    }
    if (shouldHideComponentTexts(camera)) return;
    const px = Math.round(Math.max(9, Math.min(13, 11 * zoom)));
    for (const o of comps) {
      if (o.hideLabel || (zoom < D2_ZOOM_NOMES && !o.instanceLabel)) continue;
      const def = o.definition; const p = def.namePosition; const txt = o.displayLabel(engine);
      if (p) this._texto(ctx, txt, px, '#ccc', (o.x + p.x) * zoom + cx, (o.y + p.y) * zoom + cy, 1, 1);
      else this._texto(ctx, txt, px, '#ccc', (o.x - def.width / 2) * zoom + cx, (o.y - def.height / 2) * zoom + cy - 4, 0, 2);
    }
  }

  /** Setinha de sentido da corrente no meio do fio. Devolve true se coube. */
  _seta(t, P, n, sentido, tam) {
    let total = 0; for (let i = 2; i < n * 2; i += 2) total += Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]);
    if (total < tam * 3) return false;
    let falta = total / 2; let i = 2;
    for (; i < n * 2 - 2; i += 2) { const c = Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]); if (falta <= c) break; falta -= c; }
    const c = Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]) || 1; let ux = (P[i] - P[i - 2]) / c; let uy = (P[i + 1] - P[i - 1]) / c;
    const mx = P[i - 2] + ux * Math.min(falta, c); const my = P[i - 1] + uy * Math.min(falta, c);
    if (sentido < 0) { ux = -ux; uy = -uy; }
    const k = tam * 0.6;
    t.moveTo(mx + ux * tam, my + uy * tam); t.lineTo(mx - ux * k - uy * k, my - uy * k + ux * k); t.lineTo(mx - ux * k + uy * k, my - uy * k - ux * k); t.closePath();
    return true;
  }

  // ---- Longe: pinta os pixels ----

  _desenharLonge(engine, ctx, canvas, camera, { fundo, comps, diretos, fios, nos, motor, idx }) {
    const L = canvas.width; const A = canvas.height; const zoom = camera.scale; const cx = camera.x; const cy = camera.y;
    if (!this._img || this._img.width !== L || this._img.height !== A) { this._img = new ImageData(L, A); this._u32 = new Uint32Array(this._img.data.buffer); }
    // Sem nada que precise do canvas por baixo, a imagem já leva os pontos da
    // grade e é copiada direto; senão ela é colada por cima, com transparência.
    const embaixo = diretos.some((o) => !o.selected && !D2_POR_CIMA.has(o.definition.kind)) || fundo.some((o) => !(o instanceof DotGrid) && !Desenho2D._invisivel(o));
    const u = this._u32; const pxFundo = !embaixo && engine._opaco ? _d2Pixel(CANVAS_BACKGROUND) : 0; u.fill(pxFundo); this._cortar(0, 0, L, A);
    const grade = embaixo ? null : fundo.find((o) => o instanceof DotGrid) || null; if (grade) this._pontosDaGrade(u, L, grade, camera);
    const foto = { idx, x: cx, y: cy, zoom, L, A, motor, fundo: pxFundo, grade, fios: null, nos: null, diretos: null }; // ver _repintar

    PerfProfiler.begin('Desenho2D: componentes');
    const simples = shouldUseSimplifiedRendering(camera);
    for (const o of comps) {
      const s = this._figurinhaDo(o, zoom, simples); if (!s || !s.w) { o._d2foto = null; continue; }
      const x = Math.round(o.x * zoom + cx) + s.ox; const y = Math.round(o.y * zoom + cy) + s.oy;
      this._colar(u, L, s, x, y); o._d2foto = foto; o._d2fig = s; o._d2x = x; o._d2y = y;
    }
    PerfProfiler.end();

    PerfProfiler.begin('Desenho2D: fios');
    const acesos = []; const escolhidos = [];
    for (const w of fios) {
      if (w.selected) escolhidos.push(w);
      else if (motor !== null && motor.redeEnergizada(w._rede)) acesos.push(w);
      else this._linhaDeFio(u, L, w, zoom, cx, cy, D2_PX_FIO);
    }
    for (const w of acesos) this._linhaDeFio(u, L, w, zoom, cx, cy, D2_PX_ENERGIZADO);
    for (const n of nos) this._ponto(u, L, n, zoom, cx, cy, motor !== null && motor.redeEnergizada(n._rede) ? D2_PX_ENERGIZADO : D2_PX_FIO);
    PerfProfiler.end();

    if (!embaixo) ctx.putImageData(this._img, 0, 0); else {
      engine._limparTela(ctx, canvas);
      for (const o of fundo) o.render(ctx, camera, canvas, engine);
      for (const o of diretos) if (!o.selected && !D2_POR_CIMA.has(o.definition.kind)) o.render(ctx, camera, canvas, engine);
      if (!this._camada || this._camada.width !== L || this._camada.height !== A) { this._camada = document.createElement('canvas'); this._camada.width = L; this._camada.height = A; }
      this._camada.getContext('2d').putImageData(this._img, 0, 0); ctx.drawImage(this._camada, 0, 0);
    }
    foto.fios = escolhidos; foto.nos = nos.filter((n) => n.selected); foto.diretos = diretos.filter((o) => o.selected || D2_POR_CIMA.has(o.definition.kind));
    this._foto = embaixo || !idx ? null : foto;
    this._porCima(foto, ctx, camera, canvas, engine);
  }

  /** O que fica por cima da imagem pintada: letreiros, instrumentos e itens selecionados. */
  _porCima(foto, ctx, camera, canvas, engine) {
    for (const o of foto.diretos) if (!o.selected) Desenho2D._direto(o, ctx, camera, canvas, engine);
    for (const w of foto.fios) w.render(ctx, camera, canvas, engine);
    for (const n of foto.nos) n.render(ctx, camera);
    for (const o of foto.diretos) if (o.selected) o.render(ctx, camera, canvas, engine);
  }

  /**
   * Longe, com a câmera parada: em vez de pintar tudo de novo, conserta na
   * imagem do quadro anterior só o que a simulação mudou — os fios das redes
   * que acenderam/apagaram e as peças que mudaram de estado (com os fios que
   * passam por elas). Devolve false se mudou qualquer outra coisa.
   */
  _repintar(engine, ctx, canvas, camera, idx, motor, mud) {
    const f = this._foto; const L = canvas.width; const A = canvas.height; const zoom = camera.scale; const cx = camera.x; const cy = camera.y;
    if (!f || f.idx !== idx || f.x !== cx || f.y !== cy || f.zoom !== zoom || f.L !== L || f.A !== A || f.motor !== motor || mud.tudo || mud.comps.size + mud.redes.size > 6000) return false;
    PerfProfiler.begin('Desenho2D: repintura parcial');
    const u = this._u32; const simples = shouldUseSimplifiedRendering(camera); const cor = (o) => (motor !== null && motor.redeEnergizada(o._rede) ? D2_PX_ENERGIZADO : D2_PX_FIO);
    this._cortar(0, 0, L, A);
    if (motor !== null) for (const n of mud.redes) {
      const c = motor.redeEnergizada(n) ? D2_PX_ENERGIZADO : D2_PX_FIO;
      for (const w of motor.fiosDaRede(n)) if (!w.selected) this._linhaDeFio(u, L, w, zoom, cx, cy, c);
      for (const o of motor.nosDaRede(n)) if (!o.selected) this._ponto(u, L, o, zoom, cx, cy, c);
    }
    for (const o of mud.comps) {
      if (o._d2foto !== f) continue; // fora da tela, ou desenhado por cima
      const s = this._figurinhaDo(o, zoom, simples); const v = o._d2fig; if (s === v || !s || !s.w) continue;
      const x = Math.round(o.x * zoom + cx) + s.ox; const y = Math.round(o.y * zoom + cy) + s.oy;
      const x0 = Math.max(0, Math.min(x, o._d2x)); const y0 = Math.max(0, Math.min(y, o._d2y)); const x1 = Math.min(L, Math.max(x + s.w, o._d2x + v.w)); const y1 = Math.min(A, Math.max(y + s.h, o._d2y + v.h));
      o._d2fig = s; o._d2x = x; o._d2y = y;
      if (x1 <= x0 || y1 <= y0) continue;
      this._cortar(x0, y0, x1, y1);
      for (let j = y0; j < y1; j++) u.fill(f.fundo, j * L + x0, j * L + x1);
      if (f.grade) this._pontosDaGrade(u, L, f.grade, camera);
      const w0 = (x0 - cx) / zoom; const w1 = (x1 - cx) / zoom; const h0 = (y0 - cy) / zoom; const h1 = (y1 - cy) / zoom; const fios = []; const nos = [];
      const i1 = Math.floor((w1 + 60) / D2_CELULA); const j1 = Math.floor((h1 + 60) / D2_CELULA);
      for (let i = Math.floor((w0 - 60) / D2_CELULA); i <= i1; i++) for (let j = Math.floor((h0 - 60) / D2_CELULA); j <= j1; j++) {
        const q = idx.celulas.get(i * 65536 + j); if (!q) continue;
        for (const p of q.comps) if (p._d2foto === f && p._d2x < x1 && p._d2x + p._d2fig.w > x0 && p._d2y < y1 && p._d2y + p._d2fig.h > y0) this._colar(u, L, p._d2fig, p._d2x, p._d2y);
        if ((i + 1) * D2_CELULA < w0 || i * D2_CELULA > w1 || (j + 1) * D2_CELULA < h0 || j * D2_CELULA > h1) continue;
        for (const w of q.fios) if (!w.selected) fios.push(w);
        for (const p of q.nos) if (!p.selected) nos.push(p);
      }
      for (const w of fios) if (cor(w) === D2_PX_FIO) this._linhaDeFio(u, L, w, zoom, cx, cy, D2_PX_FIO);
      if (motor !== null) for (const w of fios) if (cor(w) !== D2_PX_FIO) this._linhaDeFio(u, L, w, zoom, cx, cy, D2_PX_ENERGIZADO);
      for (const p of nos) this._ponto(u, L, p, zoom, cx, cy, cor(p));
    }
    PerfProfiler.end();
    ctx.putImageData(this._img, 0, 0);
    this._porCima(f, ctx, camera, canvas, engine);
    return true;
  }

  /** Objetos de cena que não desenham nada na grade (o simulador, o HUD). */
  static _invisivel(o) { return o instanceof CircuitSimulator || (typeof Hud !== 'undefined' && o instanceof Hud); }

  _pontosDaGrade(u, L, grade, camera) {
    const [x0, y0, x1, y1] = this._corte; const passo = grade._effectiveSpacing(camera); const cor = _d2Pixel(grade.color.length === 4 ? `#${[...grade.color.slice(1)].map((c) => c + c).join('')}` : grade.color);
    const lado = grade.dotRadius * Math.sqrt(camera.scale) > 0.75 ? 2 : 1;
    for (let j = Math.floor((y0 - 2 - camera.y) / passo); ; j++) {
      const y = Math.round(camera.y + j * passo); if (y >= y1) break;
      for (let i = Math.floor((x0 - 2 - camera.x) / passo); ; i++) {
        const x = Math.round(camera.x + i * passo); if (x >= x1) break;
        for (let b = 0; b < lado; b++) this._horizontal(u, L, x, x + lado - 1, y + b, cor);
      }
    }
  }

  /** Limita a pintura ao retângulo de pixels [x0, x1) × [y0, y1). */
  _cortar(x0, y0, x1, y1) { const c = this._corte; c[0] = x0; c[1] = y0; c[2] = x1; c[3] = y1; }

  _linhaDeFio(u, L, w, zoom, cx, cy, cor) {
    const n = fioPontos(w); if (!n) return;
    const P = FIO_PTS; const c = this._corte; let xa = Math.round(P[0] * zoom + cx); let ya = Math.round(P[1] * zoom + cy);
    for (let i = 1; i < n; i++) {
      const xb = Math.round(P[i * 2] * zoom + cx); const yb = Math.round(P[i * 2 + 1] * zoom + cy);
      if (ya === yb) this._horizontal(u, L, xa < xb ? xa : xb, xa < xb ? xb : xa, ya, cor);
      else if (xa === xb) { if (xa >= c[0] && xa < c[2]) { const a = Math.max(c[1], ya < yb ? ya : yb); const b = Math.min(c[3] - 1, ya < yb ? yb : ya); for (let y = a, k = a * L + xa; y <= b; y++, k += L) u[k] = cor; } } else this._diagonal(u, L, xa, ya, xb, yb, cor);
      xa = xb; ya = yb;
    }
  }

  /** Nó (junção de fios): um quadradinho, com os cantos arredondados quando cabe. */
  _ponto(u, L, n, zoom, cx, cy, cor) {
    const lado = Math.max(2, Math.round(9 * zoom)); const meio = lado >> 1; const cantos = lado > 3; const x = Math.round(n.x * zoom + cx) - meio; const y = Math.round(n.y * zoom + cy) - meio;
    for (let j = 0; j < lado; j++) { const f = cantos && (j === 0 || j === lado - 1) ? 1 : 0; this._horizontal(u, L, x + f, x + lado - 1 - f, y + j, cor); }
  }

  _horizontal(u, L, x0, x1, y, cor) {
    const c = this._corte; if (y < c[1] || y >= c[3] || x1 < c[0] || x0 >= c[2]) return;
    const a = y * L + (x0 < c[0] ? c[0] : x0); const b = y * L + (x1 >= c[2] ? c[2] - 1 : x1);
    if (b - a > 24) u.fill(cor, a, b + 1); else for (let i = a; i <= b; i++) u[i] = cor;
  }

  _diagonal(u, L, x0, y0, x1, y1, cor) {
    const [ex, ey, dx1, dy1] = this._corte;
    if (Math.max(x0, x1) < ex || Math.min(x0, x1) >= dx1 || Math.max(y0, y1) < ey || Math.min(y0, y1) >= dy1) return;
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); const dx = (x1 - x0) / n; const dy = (y1 - y0) / n;
    // Só o trecho que cai na tela (um fio longo com zoom grande teria milhares de passos à toa).
    let a = 0; let b = n;
    const corta = (p, d, min, max) => { if (Math.abs(d) < 1e-9) return; const t0 = (min - p) / d; const t1 = (max - 1 - p) / d; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); };
    corta(x0, dx, ex, dx1); corta(y0, dy, ey, dy1);
    for (let t = Math.ceil(a); t <= b; t++) { const x = Math.round(x0 + dx * t); const y = Math.round(y0 + dy * t); if (x >= ex && x < dx1 && y >= ey && y < dy1) u[y * L + x] = cor; }
  }

  /** Cola os pixels de uma figurinha na imagem, respeitando a transparência dela. */
  _colar(u, L, s, x, y) {
    const c4 = this._corte; const { pix, w, h } = s; const i0 = Math.max(0, c4[0] - x); const j0 = Math.max(0, c4[1] - y); const i1 = Math.min(w, c4[2] - x); const j1 = Math.min(h, c4[3] - y);
    for (let j = j0; j < j1; j++) {
      let a = j * w + i0; let b = (y + j) * L + x + i0;
      for (let i = i0; i < i1; i++, a++, b++) {
        const p = pix[a]; const al = p >>> 24; if (al === 0) continue;
        const d = u[b];
        if (al === 255 || d === 0) { u[b] = p; continue; }
        const f = al / 255; const da = (d >>> 24) / 255 * (1 - f); const t = f + da; const c = (q) => (((p >>> q) & 255) * f + ((d >>> q) & 255) * da) / t;
        u[b] = ((Math.round(t * 255) << 24) | (c(16) << 16) | (c(8) << 8) | c(0)) >>> 0;
      }
    }
  }
}
