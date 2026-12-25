/**
 * planta.js — v0.195
 *
 * PLANTA AUTOMÁTICA: posiciona as peças de um circuito em fileiras e passa
 * todos os fios sem amontoar — é com isto que os exemplos grandes (computador
 * a relés, banco de registradores) são montados. Quem usa só diz quais peças
 * existem, em que fileira/posição ficam e o NOME da rede de cada terminal; dois
 * terminais com a mesma rede saem ligados.
 *
 * O método é o "roteamento por canais" das placas e dos circuitos integrados:
 *   - entre duas fileiras fica um CANAL. Um terminal de cima da peça sai para o
 *     canal acima dela; um de baixo, para o canal abaixo;
 *   - dentro do canal cada rede ganha uma TRILHA horizontal só dela naquele
 *     trecho (a altura do canal cresce conforme a necessidade);
 *   - uma rede com terminais em canais diferentes ganha um TRONCO vertical, que
 *     atravessa as fileiras pelos vãos entre as peças. O melhor caminho é
 *     escolhido por programação dinâmica (menos comprimento e menos desvios);
 *   - GND e Vcc não atravessam nada: cada canal tem o seu símbolo na margem.
 * Horizontais e verticais nunca dividem o mesmo lugar, então dois fios só se
 * encontram CRUZANDO em ângulo reto (cruzar não liga: só um nó liga).
 *
 * Uso:
 *   const P = new Planta();
 *   P.zona(0, 2000);                                   // faixa de x com peças
 *   P.peca(0, ID, 100, { coilA: 'SEL', common: 'Q0', coilB: 'GND' }, { nome: '...' });
 *   const sessao = P.montar({ tensao: 12 });           // mesmo formato de "Salvar sessão"
 */

const PLANTA_IDS = {
  rele: 'component-1785700000010-rel2', vcc: 'component-1785399999999-vcc', gnd: 'component-1785399999999-gnd', chave: 'component-chave-default',
  botao: 'component-1795000000013-botao', diodo: 'component-1785800000000-diodo', texto: 'component-1785500000000-texto', lampada: 'component-1785299999997-lamp',
  ledVermelho: 'component-1795000000005-led-vermelho', ledVerde: 'component-1795000000006-led-verde', ledAmbar: 'component-1795000000007-led-ambar',
  display: 'component-1795000000008-display7', tambor: 'component-1795000000004-motor-tambor12', chaveHex: 'component-1795000000014-chave-hex', visorHex: 'component-1795000000015-visor-hex',
};
/** Altura reservada em cima da peça para a legenda dela. */
const PLANTA_LEGENDA = 17;

class Planta {
  constructor(op) {
    this.passo = (op && op.passo) || 10; // distância entre trilhas vizinhas e entre troncos vizinhos
    this.folga = 16; // entre a peça e a primeira trilha do canal
    this.itens = []; this.textos = []; this.zonas = []; this.preferencias = new Map(); this.pontes = new Map(); this.avisos = [];
    this._defs = new Map();
  }

  /** Faixa de x onde ficam peças. As margens entre uma zona e outra são dos símbolos de GND/Vcc; uma rede presente em várias zonas tem um tronco em cada uma, unidos num canal só. */
  zona(x0, x1) { this.zonas.push({ x0, x1 }); return this.zonas.length - 1; }

  /** Tronco da rede: prefere passar perto de x (para juntar linhas numa "calha"). */
  preferir(rede, x, zona) { this.preferencias.set(`${rede}|${zona || 0}`, x); }

  /** Canal em que uma rede presente em várias zonas passa de uma para a outra (sem isto, o mais vazio). */
  ponte(rede, canal) { this.pontes.set(rede, canal); }

  _definicao(id, giro) {
    const chave = `${id}|${giro}`;
    if (!this._defs.has(chave)) {
      const base = (window.BUNDLED_COMPONENTS || []).find((c) => c.id === id);
      if (!base) throw new Error(`componente de fábrica ausente: ${id}`);
      const d = rotateComponentDefinition(base, giro); const pinos = new Map();
      (d.terminals || []).forEach((t) => { if (t.role && !pinos.has(t.role)) pinos.set(t.role, t); });
      (d.terminals || []).forEach((t) => pinos.set(t.id, t));
      this._defs.set(chave, { d, pinos });
    }
    return this._defs.get(chave);
  }

  /**
   * Peça na fileira "fil", com o centro em x. "liga": { terminal (id ou papel): rede }.
   * op: giro (passos de 90°), nome, legenda (texto pequeno em cima da peça), estado (logicState),
   * campos (relayOverride etc.), alinhar ('cima' | 'baixo' | 'centro').
   */
  peca(fil, id, x, liga, op) {
    const o = op || {}; const giro = o.giro || 0; const { d, pinos } = this._definicao(id, giro); const extra = o.legenda ? PLANTA_LEGENDA : 0;
    const item = { fil, id, x, giro, w: d.width, h: d.height + extra, extra, legenda: o.legenda || null, nome: o.nome || null, estado: o.estado || null, campos: o.campos || null, pinos: [] };
    for (const papel of Object.keys(liga || {})) {
      const rede = liga[papel]; if (!rede) continue;
      const t = pinos.get(papel); if (!t) throw new Error(`${d.name} não tem o terminal "${papel}"`);
      item.pinos.push({ item, t: t.id, dx: t.x, dy: t.y, rede, lado: t.y < 0 ? -1 : 1 });
    }
    const lados = new Set(item.pinos.map((p) => p.lado));
    item.alinhar = o.alinhar || (lados.size === 1 ? (lados.has(1) ? 'baixo' : 'cima') : 'centro');
    this.itens.push(item);
    return item;
  }

  /** Letreiro em x, na altura do meio da fileira "fil" — ou na de uma peça, se "fil" for a peça (dy desloca). op: tamanho, cor, alinhar. Nenhum tronco passa por cima dele. */
  texto(fil, x, texto, op) {
    const item = typeof fil === 'object' ? fil : null; const t = { fil: item ? item.fil : fil, item, x, texto, tamanho: 22, alinhar: 'left', ...(op || {}) };
    t.w = measureTextWidth(`${t.tamanho}px sans-serif`, texto) + 6; t.x0 = t.alinhar === 'right' ? x - t.w : (t.alinhar === 'center' ? x - t.w / 2 : x);
    this.textos.push(t);
  }

  // ------------------------------------------------------------------------

  montar(op) {
    const nf = 1 + this.itens.reduce((m, i) => Math.max(m, i.fil), 0);
    const filas = Array.from({ length: nf }, () => []); this.itens.forEach((i) => filas[i.fil].push(i));
    filas.forEach((f) => f.sort((a, b) => a.x - b.x));
    const alturas = filas.map((f) => f.reduce((m, i) => Math.max(m, i.h), 20));
    for (let tentativa = 0; ; tentativa++) {
      this.avisos = []; this._desencontrar(filas);
      try { return this._desenhar(filas, alturas, this._trechos(filas, nf), op || {}); } catch (err) {
        if (!err.semVao || tentativa > 200) throw err;
        this._abrirVao(filas[err.semVao.fil], err.semVao.x); // nenhum fio fica sem passar: abre espaço e refaz
      }
    }
  }

  /** Abre espaço para mais troncos: tudo que está à direita do vão mais próximo de x, na fileira cheia, anda para a direita. */
  _abrirVao(fila, x) {
    const MAIS = 40; let corte = x; let perto = Infinity;
    for (let i = 0; i <= fila.length; i++) {
      const b = i === 0 ? fila[0].x - fila[0].w / 2 - 1 : (i === fila.length ? fila[i - 1].x + fila[i - 1].w / 2 + 1 : (fila[i - 1].x + fila[i - 1].w / 2 + fila[i].x - fila[i].w / 2) / 2);
      if (Math.abs(b - x) < perto) { perto = Math.abs(b - x); corte = b; }
    }
    for (const i of this.itens) if (i.x > corte) i.x += MAIS;
    for (const t of this.textos) if (t.x0 > corte) { t.x += MAIS; t.x0 += MAIS; }
    for (const z of this.zonas) { if (z.x0 > corte) z.x0 += MAIS; if (z.x1 >= corte) z.x1 += MAIS; }
    for (const [k, v] of this.preferencias) if (v > corte) this.preferencias.set(k, v + MAIS);
  }

  /** Dois terminais de redes diferentes no mesmo canal não podem ter a mesma vertical: desloca um pouco a peça de baixo. */
  _desencontrar(filas) {
    const MIN = 6;
    for (let r = 1; r < filas.length; r++) {
      const acima = []; for (const i of filas[r - 1]) for (const p of i.pinos) if (p.lado > 0) acima.push({ x: i.x + p.dx, rede: p.rede });
      acima.sort((a, b) => a.x - b.x);
      const livre = (item, x) => item.pinos.every((p) => {
        if (p.lado > 0) return true;
        const px = x + p.dx; let lo = 0; let hi = acima.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (acima[m].x < px - MIN) lo = m + 1; else hi = m; }
        for (; lo < acima.length && acima[lo].x <= px + MIN; lo++) if (acima[lo].rede !== p.rede && Math.abs(acima[lo].x - px) < MIN) return false;
        return true;
      });
      filas[r].forEach((item, k) => {
        if (livre(item, item.x)) return;
        const ant = filas[r][k - 1]; const prox = filas[r][k + 1];
        for (let d = 2; d <= 24; d += 2) {
          for (const s of [d, -d]) {
            const x = item.x + s;
            if ((ant && x - item.w / 2 < ant.x + ant.w / 2 + 4) || (prox && x + item.w / 2 > prox.x - prox.w / 2 - 4) || !livre(item, x)) continue;
            item.x = x; return;
          }
        }
        this.avisos.push(`fileira ${r}: "${item.nome || item.id}" ficou com um terminal na vertical de outro fio`);
      });
    }
  }

  _zonaDe(x) { for (let z = 0; z < this.zonas.length; z++) if (x >= this.zonas[z].x0 && x <= this.zonas[z].x1) return z; throw new Error(`peça fora de qualquer zona (x = ${x})`); }

  /** Decide troncos e trechos horizontais. Devolve, por canal, a lista de trechos { rede, xs: [{x, pino?, sobe?, desce?}] }. */
  _trechos(filas, nf) {
    const { passo } = this; const X0 = Math.min(...this.zonas.map((z) => z.x0)); const NX = Math.ceil((Math.max(...this.zonas.map((z) => z.x1)) - X0) / passo) + 1;
    const fil = Array.from({ length: nf }, () => new Uint8Array(NX)); const canal = Array.from({ length: nf + 1 }, () => new Uint8Array(NX));
    const ocupar = (v, a, b) => { for (let i = Math.max(0, Math.ceil((a - X0) / passo)); i < NX && X0 + i * passo <= b; i++) v[i] = 1; };
    const redes = new Map(); const forca = [];
    this.zonas.forEach((z, k) => { const fim = k + 1 < this.zonas.length ? this.zonas[k + 1].x0 : Infinity; fil.forEach((v) => ocupar(v, z.x1 + 1, fim - 1)); });
    for (const t of this.textos) if (fil[t.fil]) ocupar(fil[t.fil], t.x0 - 6, t.x0 + t.w + 6);
    filas.forEach((lista, r) => lista.forEach((item) => {
      ocupar(fil[r], item.x - item.w / 2 - 7, item.x + item.w / 2 + 7);
      const z = this._zonaDe(item.x);
      for (const p of item.pinos) {
        const c = p.lado < 0 ? r : r + 1; const x = item.x + p.dx; p.x = x; p.canal = c;
        ocupar(canal[c], x - 5.99, x + 5.99);
        if (p.rede === 'GND' || p.rede === 'VCC') { const k = c * 1000 + z; const f = forca[k] || (forca[k] = {}); (f[p.rede] || (f[p.rede] = { canal: c, zona: z, rede: p.rede, xs: [] })).xs.push({ x, pino: p }); continue; }
        if (!redes.has(p.rede)) redes.set(p.rede, new Map());
        const porZona = redes.get(p.rede); if (!porZona.has(z)) porZona.set(z, { zona: z, canais: new Map() });
        const cs = porZona.get(z).canais; if (!cs.has(c)) cs.set(c, []);
        cs.get(c).push({ x, pino: p });
      }
    }));

    // Canal onde uma rede de várias zonas passa de uma para a outra: dentro do que as duas já usam, o menos cheio.
    const carga = new Float64Array(nf + 1); const partes = [];
    for (const [nome, porZona] of redes) {
      const lista = [...porZona.values()].map((pz) => { const cs = [...pz.canais.keys()]; return { nome, ...pz, de: Math.min(...cs), ate: Math.max(...cs) }; });
      let ponte = -1;
      if (lista.length > 1) {
        const a = Math.max(...lista.map((p) => p.de)); const b = Math.min(...lista.map((p) => p.ate));
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        ponte = this.pontes.has(nome) ? this.pontes.get(nome) : lo;
        if (!this.pontes.has(nome)) for (let c = lo; c <= hi; c++) if (carga[c] < carga[ponte]) ponte = c;
        carga[ponte]++;
        lista.forEach((p) => { p.de = Math.min(p.de, ponte); p.ate = Math.max(p.ate, ponte); });
      }
      lista.forEach((p) => { p.ponte = ponte; partes.push(p); });
    }

    // Troncos: primeiro os que têm lugar marcado, depois os mais compridos (os mais difíceis de encaixar).
    const ordem = partes.filter((p) => p.ate > p.de);
    const pref = (p) => this.preferencias.get(`${p.nome}|${p.zona}`);
    ordem.sort((p, q) => (pref(q) !== undefined) - (pref(p) !== undefined) || (q.ate - q.de) - (p.ate - p.de));
    for (const p of ordem) this._tronco(p, pref(p), fil, canal, X0, NX);

    const porCanal = Array.from({ length: nf + 1 }, () => []);
    const naPonte = new Map();
    for (const p of partes) {
      for (let c = p.de; c <= p.ate; c++) {
        const xs = (p.canais.get(c) || []).slice();
        const cima = c > p.de ? p.colunas[c - p.de - 1] : null; const baixo = c < p.ate ? p.colunas[c - p.de] : null;
        if (!xs.length && c !== p.ponte && cima !== null && cima === baixo) continue; // só atravessa
        if (cima !== null) xs.push({ x: cima, sobe: { parte: p, fil: c - 1 } });
        if (baixo !== null) xs.push({ x: baixo, desce: { parte: p, fil: c } });
        if (c === p.ponte && naPonte.has(p.nome)) { naPonte.get(p.nome).xs.push(...xs); continue; }
        const t = { rede: p.nome, xs }; porCanal[c].push(t);
        if (c === p.ponte) naPonte.set(p.nome, t);
      }
    }
    for (const f of forca) { // símbolo de GND/Vcc na margem esquerda da zona
      if (!f) continue;
      for (const s of Object.values(f)) { const x = this.zonas[s.zona].x0 - (s.rede === 'GND' ? 30 : 80); s.xs.push({ x, simbolo: s.rede }); porCanal[s.canal].push({ rede: s.rede, xs: s.xs }); }
    }
    for (const lista of porCanal) for (const t of lista) if (t.xs.length < 2) this.avisos.push(`a rede "${t.rede}" tem um terminal só`);
    return { porCanal: porCanal.map((l) => l.filter((t) => t.xs.length > 1)), partes, X0 };
  }

  /** Melhor coluna para a rede atravessar cada fileira entre os canais p.de e p.ate (programação dinâmica, fileira a fileira). */
  _tronco(p, preferida, fil, canal, X0, NX) {
    const { passo } = this; const z = this.zonas[p.zona]; const i0 = Math.max(0, Math.ceil((z.x0 - X0) / passo)); const i1 = Math.min(NX - 1, Math.floor((z.x1 - X0) / passo));
    const n = i1 - i0 + 1; const nr = p.ate - p.de; const DESVIO = 70;
    const faixa = (c) => { const l = p.canais.get(c); return l ? [Math.min(...l.map((q) => q.x)), Math.max(...l.map((q) => q.x))] : null; };
    const dist = (x, f) => (!f ? 0 : x < f[0] ? f[0] - x : x > f[1] ? x - f[1] : 0);
    let custo = new Float64Array(n); const veio = [];
    for (let k = 0; k < nr; k++) {
      const r = p.de + k; const fa = faixa(r); const fb = faixa(r + 1); const pa = k === 0 ? 1 : 0.5; const pb = k === nr - 1 ? 1 : 0.5;
      const de = new Int32Array(n); const novo = new Float64Array(n);
      if (k === 0) { for (let i = 0; i < n; i++) de[i] = i; } else {
        // Vir da mesma coluna é de graça; de outra, custa a distância mais um desvio (varredura de ida e de volta).
        const melhor = custo.slice(); const org = new Int32Array(n); for (let i = 0; i < n; i++) org[i] = i;
        for (let i = 1; i < n; i++) if (melhor[i - 1] + passo < melhor[i]) { melhor[i] = melhor[i - 1] + passo; org[i] = org[i - 1]; }
        for (let i = n - 2; i >= 0; i--) if (melhor[i + 1] + passo < melhor[i]) { melhor[i] = melhor[i + 1] + passo; org[i] = org[i + 1]; }
        for (let i = 0; i < n; i++) if (melhor[i] + DESVIO < custo[i]) { novo[i] = melhor[i] + DESVIO; de[i] = org[i]; } else { novo[i] = custo[i]; de[i] = i; }
      }
      for (let i = 0; i < n; i++) {
        const j = i0 + i;
        if (fil[r][j] || canal[r][j] || canal[r + 1][j]) { novo[i] = Infinity; continue; }
        const x = X0 + j * passo; novo[i] += pa * dist(x, fa) + pb * dist(x, fb) + (preferida !== undefined ? 0.6 * Math.abs(x - preferida) : 0);
      }
      custo = novo; veio.push(de);
      if (!custo.some(Number.isFinite)) {
        const f = fa || fb || [preferida === undefined ? (z.x0 + z.x1) / 2 : preferida, preferida === undefined ? (z.x0 + z.x1) / 2 : preferida];
        throw Object.assign(new Error(`não há vão livre para a rede "${p.nome}" na fileira ${r}`), { semVao: { fil: r, x: (f[0] + f[1]) / 2 } });
      }
    }
    let i = 0; for (let k = 1; k < n; k++) if (custo[k] < custo[i]) i = k;
    p.colunas = new Array(nr);
    for (let k = nr - 1; k >= 0; k--) {
      const j = i0 + i; p.colunas[k] = X0 + j * passo;
      fil[p.de + k][j] = 1; canal[p.de + k][j] = 1; canal[p.de + k + 1][j] = 1;
      i = veio[k][i];
    }
  }

  /** Trilha de cada trecho do canal (algoritmo da borda esquerda) — e as trilhas em ordem: quem liga mais para cima fica mais em cima. */
  _trilhas(lista) {
    for (const t of lista) { t.a = Math.min(...t.xs.map((p) => p.x)); t.b = Math.max(...t.xs.map((p) => p.x)); }
    lista.sort((s, t) => s.a - t.a || t.b - s.b);
    const trilhas = [];
    for (const t of lista) {
      let boa = null;
      for (const l of trilhas) if (l.fim + 14 <= t.a && (!boa || l.fim > boa.fim)) boa = l;
      if (!boa) { boa = { fim: 0, peso: 0, itens: [] }; trilhas.push(boa); }
      boa.fim = t.b; boa.itens.push(t);
      for (const p of t.xs) boa.peso += (p.sobe || (p.pino && p.pino.lado > 0) || p.simbolo === 'VCC') ? 1 : -1;
    }
    trilhas.sort((s, t) => t.peso - s.peso);
    trilhas.forEach((l, k) => l.itens.forEach((t) => { t.trilha = k; }));
    return trilhas.length;
  }

  _desenhar(filas, alturas, { porCanal, partes, X0 }, op) {
    const { passo, folga } = this;
    const qtd = porCanal.map((l) => this._trilhas(l));
    const yCanal = []; const yFila = []; let y = 0;
    for (let c = 0; c <= filas.length; c++) { yCanal[c] = y; y += Math.max(30, 2 * folga + Math.max(0, qtd[c] - 1) * passo); if (c < filas.length) { yFila[c] = y; y += alturas[c]; } }
    const placed = []; const nodes = []; const wires = [];
    const por = (id, x, yy, giro, extra) => { placed.push({ componentId: id, x, y: yy, rotationSteps: giro || 0, autoNumber: null, logicState: null, ...(extra || {}) }); return placed.length - 1; };
    filas.forEach((lista, r) => lista.forEach((i) => {
      const topo = i.alinhar === 'baixo' ? yFila[r] + alturas[r] - i.h : i.alinhar === 'cima' ? yFila[r] : yFila[r] + (alturas[r] - i.h) / 2;
      i.y = topo + i.extra + (i.h - i.extra) / 2;
      i.indice = por(i.id, i.x, i.y, i.giro, { ...(i.nome ? { instanceLabel: i.nome, hideLabel: true } : { hideLabel: true }), ...(i.campos || {}), logicState: i.estado });
      if (i.legenda) { // cabe entre os fios que sobem dos terminais de cima
        const cima = i.pinos.filter((p) => p.lado < 0).map((p) => p.dx); const esq = Math.max(-i.w / 2, ...cima.filter((x) => x < 0)); const dir = Math.min(i.w / 2, ...cima.filter((x) => x >= 0)); const cabe = dir - esq - 6;
        const tam = Math.max(7, Math.min(13, Math.floor((13 * cabe) / Math.max(1, measureTextWidth('13px sans-serif', i.legenda)))));
        por(PLANTA_IDS.texto, i.x + (esq + dir) / 2, topo + PLANTA_LEGENDA / 2, 0, { textOverride: { text: i.legenda, fontSize: tam, color: '#b0bec5', align: 'center' }, hideLabel: true });
      }
    }));

    // Cada rede vira uma árvore de pontos; quebras viram o caminho do fio e só as junções de verdade viram nós.
    const arvores = new Map(); // rede (ou símbolo de força) -> Map "x,y" -> ponto
    const ponto = (g, x, yy, ref) => { const k = `${x.toFixed(2)},${yy.toFixed(2)}`; let p = g.get(k); if (!p) { p = { x, y: yy, ref: null, viz: new Set() }; g.set(k, p); } if (ref) p.ref = ref; return p; };
    const unir = (a, b) => { if (a !== b) { a.viz.add(b); b.viz.add(a); } };
    const alturaNoCanal = new Map(); // parte|canal -> y
    porCanal.forEach((lista, c) => lista.forEach((t, k) => {
      const yy = yCanal[c] + folga + t.trilha * passo; t.y = yy;
      const chave = t.rede === 'GND' || t.rede === 'VCC' ? `${t.rede}#${c}#${k}` : t.rede;
      if (!arvores.has(chave)) arvores.set(chave, new Map());
      const g = arvores.get(chave); const pts = t.xs.map((q) => ({ q, p: ponto(g, q.x, yy) })).sort((a, b) => a.q.x - b.q.x);
      for (let i = 1; i < pts.length; i++) unir(pts[i - 1].p, pts[i].p);
      for (const { q, p } of pts) {
        if (q.pino) unir(p, ponto(g, q.x, q.pino.item.y + q.pino.dy, { index: q.pino.item.indice, terminalId: q.pino.t }));
        else if (q.simbolo) {
          const cima = q.simbolo === 'VCC'; // Vcc: símbolo ao lado da fileira de cima; GND: da de baixo
          const yp = cima ? yCanal[c] - 6 : (c < filas.length ? yFila[c] : yCanal[c] + 2 * folga + (qtd[c] - 1) * passo) + 6;
          const i = por(cima ? PLANTA_IDS.vcc : PLANTA_IDS.gnd, q.x, yp + (cima ? -20 : 20), 0, { hideLabel: true });
          unir(p, ponto(g, q.x, yp, { index: i, terminalId: this._definicao(cima ? PLANTA_IDS.vcc : PLANTA_IDS.gnd, 0).d.terminals[0].id }));
        } else { const v = q.sobe || q.desce; alturaNoCanal.set(`${partes.indexOf(v.parte)}|${c}`, yy); }
      }
    }));
    partes.forEach((p, n) => {
      if (!p.colunas) return; const g = arvores.get(p.nome);
      const no = (c, x) => { const k = `${n}|${c}`; return ponto(g, x, alturaNoCanal.has(k) ? alturaNoCanal.get(k) : yCanal[c] + 1); };
      p.colunas.forEach((x, k) => unir(no(p.de + k, x), no(p.de + k + 1, x)));
    });
    for (const g of arvores.values()) this._emitir(g, nodes, wires);

    for (const t of this.textos) {
      const yy = (t.item ? t.item.y : t.fil < 0 ? 0 : t.fil >= filas.length ? y : yFila[t.fil] + alturas[t.fil] / 2) + (t.dy || 0);
      por(PLANTA_IDS.texto, t.x, yy, 0, { textOverride: { text: t.texto, fontSize: t.tamanho, color: t.cor || '#e8a33d', align: t.alinhar }, hideLabel: true });
    }
    const usados = new Set(placed.map((p) => p.componentId)); const xs = placed.map((p) => p.x); const ys = placed.map((p) => p.y);
    const lim = { x0: Math.min(X0, ...xs) - 60, x1: Math.max(...xs) + 100, y0: Math.min(...ys) - 80, y1: Math.max(...ys) + 80 };
    const w = window.innerWidth || 1600; const h = window.innerHeight || 900; const scale = Math.min(w / (lim.x1 - lim.x0), h / (lim.y1 - lim.y0));
    return {
      version: 2, savedAt: new Date().toISOString(),
      camera: { x: w / 2 - ((lim.x0 + lim.x1) / 2) * scale, y: h / 2 - ((lim.y0 + lim.y1) / 2) * scale, scale },
      components: [...usados].map((id) => { const d = this._definicao(id, 0).d; return id === PLANTA_IDS.vcc ? { id, name: d.name, workingVoltage: op.tensao || 12 } : { id, name: d.name }; }),
      placed, nodes, wires, composites: [], selection: [], appSettings: { lodByZoom: true, highlightEnergizedWires: true },
      limites: lim, yFila, alturas,
    };
  }

  /** Pontos de uma rede -> nós (só onde se juntam 3 ou mais trechos) e fios em ângulo reto. */
  _emitir(g, nodes, wires) {
    const fim = (p) => p.ref || p.viz.size !== 2;
    for (const p of g.values()) if (!p.ref && p.viz.size > 2) { nodes.push({ x: p.x, y: p.y }); p.ref = { nodeIndex: nodes.length - 1 }; }
    for (const p of g.values()) {
      if (!p.ref) continue;
      for (const v of p.viz) {
        const caminho = []; let ant = p; let q = v;
        while (!fim(q)) {
          const prox = [...q.viz].find((k) => k !== ant);
          if (!((ant.x === q.x && q.x === prox.x) || (ant.y === q.y && q.y === prox.y))) caminho.push({ x: q.x, y: q.y });
          ant = q; q = prox;
        }
        if (!q.ref || (q.feitos && q.feitos.has(ant)) || q === p) continue;
        (p.feitos || (p.feitos = new Set())).add(v); // o mesmo trecho não é emitido de novo a partir da outra ponta
        wires.push({ from: p.ref, to: q.ref, path: caminho });
      }
    }
  }
}

/** Objetos de uma sessão montada FORA da grade (para os autotestes simularem sem tocar no projeto aberto). */
function objetosDaSessao(sessao) {
  const fabrica = new Map((window.BUNDLED_COMPONENTS || []).map((c) => [c.id, c])); const salvos = new Map(sessao.components.map((c) => [c.id, c])); const defs = new Map(); const objetos = [];
  const def = (id, giro) => {
    const k = `${id}|${giro}`;
    if (!defs.has(k)) { const s = salvos.get(id); const b = fabrica.get(id); defs.set(k, rotateComponentDefinition(b ? { ...b, ...(typeof s.workingVoltage === 'number' ? { workingVoltage: s.workingVoltage } : {}) } : s, giro)); }
    return defs.get(k);
  };
  const comps = sessao.placed.map((p, i) => {
    const o = copiarCamposDaInstancia(p, new CustomComponentObject(def(p.componentId, p.rotationSteps || 0), p.x, p.y, p.rotationSteps || 0, i + 1));
    if (p.logicState) o.logicState = { ...p.logicState };
    objetos.push(o); return o;
  });
  const nos = sessao.nodes.map((n, i) => { const g = new GridNode(`fora-${i}`, n.x, n.y); objetos.push(g); return g; });
  const ponta = (r) => (typeof r.nodeIndex === 'number' ? [null, null, nos[r.nodeIndex]] : [comps[r.index], r.terminalId, null]);
  for (const w of sessao.wires) {
    const [ao, at, an] = ponta(w.from); const [bo, bt, bn] = ponta(w.to);
    const f = new WireObject(ao, at, bo, bt, w.path.map((p) => ({ x: p.x, y: p.y }))); f.fromNode = an; f.toNode = bn; objetos.push(f);
  }
  return objetos;
}

/**
 * Confere uma sessão montada: fios de redes diferentes deitados um sobre o
 * outro, fios passando por cima de peças e pontas soltas. Usado nos autotestes.
 */
function conferirPlanta(sessao) {
  const erros = { sobrepostos: 0, sobrePecas: 0, exemplos: [] }; const defs = new Map();
  const def = (p) => { const k = `${p.componentId}|${p.rotationSteps}`; if (!defs.has(k)) defs.set(k, rotateComponentDefinition(window.BUNDLED_COMPONENTS.find((c) => c.id === p.componentId), p.rotationSteps)); return defs.get(k); };
  const onde = (r) => { if (r.nodeIndex !== undefined) return sessao.nodes[r.nodeIndex]; const p = sessao.placed[r.index]; const t = def(p).terminals.find((x) => x.id === r.terminalId); return { x: p.x + t.x, y: p.y + t.y }; };
  const hor = new Map(); const ver = new Map(); const segs = [];
  sessao.wires.forEach((w, n) => {
    const pts = [onde(w.from), ...w.path, onde(w.to)];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]; const b = pts[i]; const deitado = Math.abs(a.y - b.y) < 0.01;
      const s = deitado ? { n, k: a.y, a: Math.min(a.x, b.x), b: Math.max(a.x, b.x), deitado } : { n, k: a.x, a: Math.min(a.y, b.y), b: Math.max(a.y, b.y), deitado };
      const m = deitado ? hor : ver; const ch = Math.round(s.k * 10); if (!m.has(ch)) m.set(ch, []); m.get(ch).push(s); segs.push(s);
    }
  });
  for (const m of [hor, ver]) for (const l of m.values()) {
    l.sort((p, q) => p.a - q.a); let ate = -Infinity;
    for (const s of l) { if (s.a < ate - 0.5) { erros.sobrepostos++; if (erros.exemplos.length < 5) erros.exemplos.push({ tipo: 'sobreposto', ...s }); } ate = Math.max(ate, s.b); }
  }
  const CEL = 400; const grade = new Map();
  sessao.placed.forEach((p, i) => {
    const d = def(p); if (d.kind === 'text-label') return;
    const c = { i, x0: p.x - d.width / 2 + 3, x1: p.x + d.width / 2 - 3, y0: p.y - d.height / 2 + 3, y1: p.y + d.height / 2 - 3 };
    for (let gx = Math.floor(c.x0 / CEL); gx <= Math.floor(c.x1 / CEL); gx++) for (let gy = Math.floor(c.y0 / CEL); gy <= Math.floor(c.y1 / CEL); gy++) { const k = `${gx},${gy}`; if (!grade.has(k)) grade.set(k, []); grade.get(k).push(c); }
  });
  for (const s of segs) {
    const w = sessao.wires[s.n]; const x0 = s.deitado ? s.a : s.k; const x1 = s.deitado ? s.b : s.k; const y0 = s.deitado ? s.k : s.a; const y1 = s.deitado ? s.k : s.b; const vistos = new Set();
    for (let gx = Math.floor(x0 / CEL); gx <= Math.floor(x1 / CEL); gx++) for (let gy = Math.floor(y0 / CEL); gy <= Math.floor(y1 / CEL); gy++) for (const c of grade.get(`${gx},${gy}`) || []) {
      if (vistos.has(c.i) || c.i === w.from.index || c.i === w.to.index || x1 <= c.x0 || x0 >= c.x1 || y1 <= c.y0 || y0 >= c.y1) continue;
      vistos.add(c.i); erros.sobrePecas++; if (erros.exemplos.length < 5) erros.exemplos.push({ tipo: 'sobre peça', peca: c.i, ...s });
    }
  }
  return erros;
}
