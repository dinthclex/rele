/**
 * motor-simulacao.js — v0.195
 *
 * O MOTOR ELÉTRICO do app: calcula tensões e correntes e faz relés, lâmpadas,
 * LEDs, chaves e portas reagirem. Substitui o cálculo antigo
 * (computeCircuitNets + CircuitSimulator._stepOnce, tools.js), que continua no
 * projeto só como referência dos autotestes.
 *
 * O PROBLEMA DO ANTIGO. 60 vezes por segundo simulado ele remontava a rede
 * elétrica INTEIRA do zero, mesmo com nada mudando. Medido com 1536 relés:
 * 41 ms por passo — sozinho, mais de duas vezes o tempo real.
 *
 * COMO ESTE FUNCIONA. Entre um evento e outro (um contato que abre, uma chave
 * acionada) a solução elétrica é constante. Então:
 *   1. COMPILAR (só quando o circuito é editado): tudo que está ligado por fio
 *      vira uma REDE numerada; cada contato de relé/chave vira uma ARESTA que
 *      liga duas redes; o resto (resistor, bobina, diodo, capacitor, indutor,
 *      fonte solta) vira um RAMO entre duas redes.
 *   2. A cada passo só são tocados os relés com a haste em movimento. Quando um
 *      contato muda, resolve-se só a REGIÃO afetada: as redes alcançáveis a
 *      partir dele por contatos fechados e ramos, parando nas redes de tensão
 *      imposta (GND, Vcc, polos de fonte, saídas de porta).
 *   3. Só os componentes ligados às redes cuja tensão mudou são reavaliados.
 *
 * A CONTA (leis de Ohm e Kirchhoff, análise nodal). Todo ramo é uma
 * condutância g em série com uma tensão e: a corrente de a para b é
 * I = g·((Va − Vb) − e).
 *      resistor / bobina   g = 1/R        e = 0
 *      diodo conduzindo    g = 1/(1 Ω)    e = queda (bloqueado: circuito aberto)
 *      fonte solta         g = 1/(1 mΩ)   e = tensão da fonte
 *      capacitor           g = C/dt       e = tensão que ele tinha no passo anterior
 *      indutor             g = dt/L       e = −(corrente que ele tinha)/g
 * Somando as correntes de cada rede (tem de dar zero) sai um sistema de
 * equações por "ilha" de redes ligadas por ramos, resolvido por eliminação
 * (ver _motorEliminar).
 *
 * REFERÊNCIA (0 V): o GND. Uma fonte com o "−" sem fio nenhum é tratada como
 * aterrada; num circuito sem GND nem Vcc, o "−" da primeira fonte é o 0 V.
 * Fontes em série somam.
 *
 * O estado continua morando nos objetos (obj.logicState, obj._netVoltages,
 * obj._netFloating, obj._resistorCurrent, obj._diodeCurrent...), que é onde o
 * desenho, o 3D e os instrumentos leem.
 */

/** A cada tantos quadros confere se algum parâmetro/ligação mudou por um caminho que não avisou (rede de segurança). */
const MOTOR_CONFERENCIA_QUADROS = 60;
/** Resistência interna (ohms) de uma fonte que não está presa ao terra. */
const MOTOR_FONTE_OHMS = 0.001;
/** Corrente mínima (A) para um LED acender. */
const MOTOR_LED_CORRENTE_MINIMA = 1e-4;
/** Uma lâmpada acende a partir desta fração da tensão de trabalho. */
const MOTOR_LAMPADA_FRACAO = 0.9;
/** Constante de tempo (s) com que um motor ganha e perde velocidade. */
const MOTOR_INERCIA_S = 0.12;
/** Quantas vezes as portas lógicas podem se realimentar dentro de um passo (ímpar: um oscilador de verdade alterna a cada passo). */
const MOTOR_PORTAS_MAX = 63;

const MOTOR_SEM_TENSOES = new Map();
const MOTOR_SEM_FLUTUANTES = new Set();

/**
 * Resolve um sistema de análise nodal por eliminação de nós (transformação
 * estrela-malha), sempre pelo nó com menos vizinhos — em circuitos de verdade
 * (ramos em série, em paralelo, escadas) quase não aparece ligação nova, então
 * o custo é praticamente proporcional ao tamanho do circuito. Só há somas de
 * números positivos, por isso não perde precisão mesmo misturando 1 mΩ e 1 MΩ.
 *   viz[i]: Map(vizinho -> condutância); gk[i]: condutância para tensões já
 *   conhecidas; b[i]: corrente injetada; devolve as tensões em x.
 */
function _motorEliminar(viz, gk, b, x) {
  const n = gk.length;
  if (n === 1) { x[0] = gk[0] > 0 ? b[0] / gk[0] : 0; return; }
  const fora = new Uint8Array(n); const d = new Float64Array(n); const ordem = new Int32Array(n); const linhas = new Array(n);
  const baldes = []; // por número de vizinhos; entradas velhas são descartadas ao sair
  const por = (i) => { const g = viz[i].size; (baldes[g] || (baldes[g] = [])).push(i); };
  for (let i = 0; i < n; i++) por(i);
  for (let feito = 0; feito < n; feito++) {
    let k = -1;
    for (let g = 0; g < baldes.length && k < 0; g++) {
      const lista = baldes[g];
      while (lista && lista.length) { const c = lista.pop(); if (!fora[c] && viz[c].size === g) { k = c; break; } }
    }
    fora[k] = 1; ordem[feito] = k;
    const vs = [...viz[k]]; linhas[k] = vs;
    let dk = gk[k];
    for (const v of vs) dk += v[1];
    d[k] = dk;
    for (let p = 0; p < vs.length; p++) {
      const i = vs[p][0]; viz[i].delete(k);
      if (!(dk > 0)) continue;
      const f = vs[p][1] / dk; gk[i] += f * gk[k]; b[i] += f * b[k];
      for (let q = p + 1; q < vs.length; q++) {
        const j = vs[q][0]; const g = f * vs[q][1];
        viz[i].set(j, (viz[i].get(j) || 0) + g); viz[j].set(i, (viz[j].get(i) || 0) + g);
      }
    }
    for (const v of vs) por(v[0]);
  }
  for (let q = n - 1; q >= 0; q--) {
    const k = ordem[q]; let s = b[k];
    for (const v of linhas[k]) s += v[1] * x[v[0]];
    x[k] = d[k] > 0 ? s / d[k] : 0;
  }
}

class MotorCircuito {
  constructor() {
    this._ref = null; // engine.objects para o qual está compilado
    this._qtd = -1;
    this._versao = -1;
    this.N = 0;
    this.ativo = false; // simulação ligada no último passo
    this.tempo = 0; // segundos simulados desde que ligou
    this.tudo = true; // o próximo passo resolve o circuito inteiro
    this.reavaliar = true; // o próximo passo reavalia a lógica de todo mundo
    this.curtoFixo = false; this.nCurtos = 0;
    this.sujas = []; this.movendo = []; this.filaRegras = []; this.filaPortas = []; this.filaReles = [];
    this.girando = false; this.apertado = false; // há motor girando / botão de toque apertado
    this._mudadas = []; this._quadros = 0; this._passoN = 0; this._dt = 0;
    this.estat = { passos: 0, regioes: 0, redesVisitadas: 0, compilacoes: 0, msCompilacao: 0 };
    // O que mudou de aparência desde a última vez que o desenho olhou (quem
    // desenha esvazia isto a cada quadro).
    this.visual = { tudo: true, comps: new Set(), redes: new Set() };
    this.versaoVisual = 0; // sobe a cada passo que mudou alguma coisa (para quem desenha à parte: 3D, Placa)
  }

  // ------------------------------------------------------------------------
  // Compilação
  // ------------------------------------------------------------------------

  /** Garante que o motor está compilado para o circuito atual. Devolve true se precisou recompilar. */
  sincronizar(engine, conferir) {
    const versao = window._topologyEditVersion || 0;
    if (this._ref === engine.objects && this._qtd === engine.objects.length && this._versao === versao
      && !(conferir && this._ligacoesMudaram())) return false;
    const t0 = performance.now();
    this._compilar(engine);
    this._ref = engine.objects; this._qtd = engine.objects.length; this._versao = versao;
    this.estat.compilacoes++; this.estat.msCompilacao = performance.now() - t0;
    return true;
  }

  /** Alguma ponta de fio foi religada, ou a definição de um componente foi trocada, sem o tamanho da lista mudar? */
  _ligacoesMudaram() {
    const p = this._pontas; let k = 0;
    for (const w of this.fios) {
      if (p[k] !== w.fromObject || p[k + 1] !== w.fromTerminalId || p[k + 2] !== w.fromNode
        || p[k + 3] !== w.toObject || p[k + 4] !== w.toTerminalId || p[k + 5] !== w.toNode) return true;
      k += 6;
    }
    for (let i = 0; i < this.comps.length; i++) if (this._defs[i] !== this.comps[i].definition) return true;
    return false;
  }

  /** Onde está cada terminal/nó interno de uma definição, por id e por papel — e de que a lógica dela depende. */
  static _molde(def) {
    const terms = def.terminals || []; const nos = def.nodes || [];
    const porId = new Map(); const porPapel = new Map(); const porNo = new Map();
    terms.forEach((t, i) => { porId.set(t.id, i); if (t.role && !porPapel.has(t.role)) porPapel.set(t.role, t.id); });
    nos.forEach((n, i) => { porNo.set(n.id, terms.length + i); });
    const porChave = (id) => (porId.has(id) ? porId.get(id) : (porNo.has(id) ? porNo.get(id) : -1));
    return {
      terms, nt: terms.length, tam: terms.length + nos.length, porChave,
      papel: (r) => (porPapel.has(r) ? porId.get(porPapel.get(r)) : -1),
      // Mesma ordem de busca de resolveTerminal (tools.js): id, papel, nó interno.
      resolver: (r) => (!r ? -1 : porId.has(r) ? porId.get(r) : porPapel.has(r) ? porId.get(porPapel.get(r)) : porChave(r)),
      regra: MotorCircuito._classificarRegra(def),
    };
  }

  /**
   * De que a lógica declarativa depende: de nada (ligação permanente, como as
   * vias de um barramento), só do estado (chave) ou também das tensões. Um
   * script do usuário é código qualquer: se usar relógio ou sorteio, é
   * reavaliado a cada passo.
   */
  static _classificarRegra(def) {
    const r = { tem: false, constante: false, pares: [], tensao: false, chaves: [], script: false, volatil: false };
    if (Array.isArray(def.logicRules) && def.logicRules.length) {
      r.tem = true;
      const ver = (c) => {
        if (Array.isArray(c)) c.forEach(ver);
        else if (c && c.state !== undefined) { if (!r.chaves.includes(c.state)) r.chaves.push(c.state); } else if (c) r.tensao = true;
      };
      def.logicRules.forEach((x) => ver(x.when || []));
      const primeira = def.logicRules[0];
      if ((!primeira.when || !primeira.when.length) && !(def.timers || []).length) { r.constante = true; r.pares = primeira.connect || []; }
    } else if (def.logicScript && def.logicScript.trim()) {
      r.tem = true; r.script = true; r.tensao = true;
      r.volatil = /\b(Date|random|performance|window|globalThis|document|definition|this)\b/.test(def.logicScript);
    } else if (def.kind === 'switch') r.chaves = ['on'];
    return r;
  }

  _compilar(engine) {
    const comps = []; const fios = []; const nos = [];
    for (const o of engine.objects) {
      if (o instanceof CustomComponentObject) comps.push(o);
      else if (o instanceof WireObject) fios.push(o);
      else if (o instanceof GridNode) nos.push(o);
    }
    this.comps = comps; this.fios = fios;
    const nc = comps.length;
    this._defs = comps.map((o) => o.definition);
    const pontas = []; this._pontas = pontas;

    const moldes = new Map(); const molde = new Array(nc);
    const base = new Int32Array(nc + 1); const indice = new Map(); let nh = 0;
    for (let i = 0; i < nc; i++) {
      const def = comps[i].definition; let m = moldes.get(def);
      if (!m) { m = MotorCircuito._molde(def); moldes.set(def, m); }
      molde[i] = m; base[i] = nh; nh += m.tam; indice.set(comps[i], i);
    }
    base[nc] = nh;
    const noInd = new Map(); for (const n of nos) noInd.set(n, nh++);

    // 1. Tudo que está ligado para sempre (fio, contato fixo, GND com GND, Vcc com Vcc, via de barramento) é uma rede só.
    const pai = new Int32Array(nh); for (let i = 0; i < nh; i++) pai[i] = i;
    const achar = (i) => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
    const unir = (a, b) => { if (a < 0 || b < 0) return; const x = achar(a); const y = achar(b); if (x !== y) pai[x] = y; };
    const daPonta = (obj, id, no) => {
      if (no) { const k = noInd.get(no); return k === undefined ? -1 : k; }
      const i = obj ? indice.get(obj) : undefined; if (i === undefined) return -1;
      const k = molde[i].porChave(id); return k < 0 ? -1 : base[i] + k;
    };
    const pontaFio = new Int32Array(fios.length);
    for (let i = 0; i < fios.length; i++) {
      const w = fios[i]; pontas.push(w.fromObject, w.fromTerminalId, w.fromNode, w.toObject, w.toTerminalId, w.toNode);
      const a = daPonta(w.fromObject, w.fromTerminalId, w.fromNode); const b = daPonta(w.toObject, w.toTerminalId, w.toNode);
      unir(a, b); pontaFio[i] = a >= 0 ? a : b;
    }
    let gnd = -1; let vcc = -1; this._compVcc = null;
    for (let i = 0; i < nc; i++) {
      const def = comps[i].definition; const m = molde[i]; const kind = def.kind;
      const par = (a, b) => { if (a >= 0 && b >= 0) unir(base[i] + a, base[i] + b); };
      for (const c of def.contacts || []) par(m.porChave(c.from), m.porChave(c.to));
      if (m.regra.constante && kind !== 'relay' && kind !== 'impulse-relay') for (const [x, y] of m.regra.pares) par(m.resolver(x), m.resolver(y));
      if (kind === 'gnd' && m.nt) { if (gnd < 0) gnd = base[i]; else unir(base[i], gnd); }
      if (kind === 'vcc' && m.nt) { if (vcc < 0) { vcc = base[i]; this._compVcc = comps[i]; } else unir(base[i], vcc); }
    }

    const redeDe = new Int32Array(nh); const numero = new Int32Array(nh).fill(-1); let N = 0;
    for (let i = 0; i < nh; i++) { const r = achar(i); if (numero[r] < 0) numero[r] = N++; redeDe[i] = numero[r]; }
    this.N = N; this.base = base; this.redeDe = redeDe;
    this.redeGnd = gnd >= 0 ? redeDe[gnd] : -1; this.redeVcc = vcc >= 0 ? redeDe[vcc] : -1;

    // 2. Rede -> terminais (para devolver as tensões) e se ela tem algum fio.
    const tIni = new Int32Array(N + 1);
    for (let i = 0; i < nc; i++) for (let k = 0; k < molde[i].nt; k++) tIni[redeDe[base[i] + k] + 1]++;
    for (let i = 0; i < N; i++) tIni[i + 1] += tIni[i];
    const pos = tIni.slice(0, N); const tComp = new Int32Array(tIni[N]); const tId = new Array(tIni[N]);
    for (let i = 0; i < nc; i++) for (let k = 0; k < molde[i].nt; k++) { const p = pos[redeDe[base[i] + k]]++; tComp[p] = i; tId[p] = molde[i].terms[k].id; }
    this.tIni = tIni; this.tComp = tComp; this.tId = tId;
    const temFio = new Uint8Array(N); this.temFio = temFio;
    for (let i = 0; i < fios.length; i++) { const r = pontaFio[i] >= 0 ? redeDe[pontaFio[i]] : -1; fios[i]._rede = r; if (r >= 0) temFio[r] = 1; }
    for (const n of nos) n._rede = redeDe[noInd.get(n)];
    this._fiosPorRede = null; this._nosPorRede = null; this.nos = nos;

    // 3. Contatos (arestas), ramos e componentes com lógica.
    this.eA = []; this.eB = []; this.eF = []; this.adjE = new Array(N);
    this.ramos = []; this.adj = new Array(N);
    this.reles = []; this.luzes = []; this.regras = []; this.fontes = []; this.portas = []; this.reativos = [];
    this.portasDe = new Array(N); this.saidasDe = new Map(); this.motores = []; this.toques = []; this.escopos = [];
    this.compRele = new Int32Array(nc).fill(-1); this.compLuz = new Int32Array(nc).fill(-1); this.compRegra = new Int32Array(nc).fill(-1); this.compMotor = new Int32Array(nc).fill(-1);
    const ramo = (tipo, a, b, o, idx, fab) => {
      if (a < 0 || b < 0) return null;
      const n = this.ramos.length;
      const r = { n, tipo, a, b, g: 0, e: 0, i: 0, on: tipo === 'R' || tipo === 'D', lig: false, o, idx, fab, valor: 0 };
      this.ramos.push(r);
      if (a !== b) { (this.adj[a] || (this.adj[a] = [])).push(n); (this.adj[b] || (this.adj[b] = [])).push(n); }
      return r;
    };

    for (let i = 0; i < nc; i++) {
      const o = comps[i]; const def = o.definition; const m = molde[i]; const kind = def.kind;
      const rede = (k) => (k < 0 ? -1 : redeDe[base[i] + k]);
      const rele = kind === 'relay' || kind === 'impulse-relay';
      if (rele) {
        const c = rede(m.papel('common')); const a = rede(m.papel('coilA')); const b = rede(m.papel('coilB'));
        const r = {
          o, eNF: this._novaAresta(c, rede(m.papel('nf'))), eNA: this._novaAresta(c, rede(m.papel('na'))), eBob: this._novaAresta(a, b), a, b,
          impulso: kind === 'impulse-relay', regra: kind === 'relay' && m.regra.tem, comNA: c >= 0 && m.papel('na') >= 0,
          estadoNaRegra: m.regra.script || m.regra.chaves.length > 0,
          pega: 0, segura: 0, taxa: 0, movendo: false, naFila: false, contato: 9, bobina: indiceDaBobina(def) < 0 ? ramo('B', a, b, o, 'coil') : null, // modelo sem resistor na bobina: a resistência pode vir da peça
        };
        this.compRele[i] = this.reles.length; this.reles.push(r);
        if (!o.logicState) o.logicState = r.impulso ? { latched: false, coilWasEnergized: false, armProgress: 0 } : { energized: false, armProgress: 0 };
      } else if (kind === 'switch' && !o.logicState) o.logicState = { on: false };
      else if (kind === 'seletor' && !o.logicState) o.logicState = { valor: 0 }; // sem isto, o que a posição 0 liga só valia depois do primeiro clique
      if (!rele && !m.regra.constante && (m.regra.tem || kind === 'switch')) {
        this.compRegra[i] = this.regras.length;
        this.regras.push({ o, i, m, info: m.regra, arestas: new Map(), fechadas: [], estado: undefined, naFila: false });
      }
      (def.sources || []).forEach((s) => {
        const mais = s.nodeAId || (m.terms[0] && m.terms[0].id); const menos = s.nodeBId || (m.terms[1] && m.terms[1].id);
        const a = mais ? rede(m.porChave(mais)) : -1; const b = menos ? rede(m.porChave(menos)) : -1;
        this.fontes.push({ o, s, mais: a, menos: b, base: 0, v: 0, ramo: a !== b ? ramo('F', a, b, o, 'fonte') : null });
      });
      (def.resistors || []).forEach((r, k) => { const x = ramo('R', rede(m.resolver(r.a)), rede(m.resolver(r.b)), o, k, r.ohms); if (x) x.daBobina = rele && k === indiceDaBobina(def); });
      (def.capacitors || []).forEach((r, k) => { const x = ramo('C', rede(m.resolver(r.a)), rede(m.resolver(r.b)), o, `C${k}`, r.farads); if (x) this.reativos.push(x); });
      (def.inductors || []).forEach((r, k) => { const x = ramo('L', rede(m.resolver(r.a)), rede(m.resolver(r.b)), o, `L${k}`, r.henrys); if (x) this.reativos.push(x); });
      const dio = (def.diodes || []).map((d, k) => { const x = ramo('D', rede(m.resolver(d.a)), rede(m.resolver(d.b)), o, k, d.dropVoltage); if (x) x.serie = d.ohms > 0 ? d.ohms : 0; return x; });
      if (kind === 'motor' || kind === 'cam-motor') {
        if (!o.logicState) o.logicState = { angle: 0, speed: 0 };
        this.compMotor[i] = this.motores.length;
        this.motores.push({
          o, a: rede(m.papel('motorA')), b: rede(m.papel('motorB')), vnom: 12, rps: 1, inercia: MOTOR_INERCIA_S,
          cames: (def.cams || []).map((c) => ({ e: this._novaAresta(rede(m.resolver(c.a)), rede(m.resolver(c.b))), de: c.from, ate: c.to })),
        });
      }
      if (kind === 'switch' && def.momentaryMs > 0) this.toques.push(o);
      if (kind === 'oscilloscope' && m.nt > 1) this.escopos.push({ o, a: rede(0), b: rede(1), v: NaN, iguais: 0 });
      (def.gates || []).forEach((g, k) => {
        const ent = (g.inputs || []).map((x) => rede(m.resolver(x))); const sai = rede(m.resolver(g.output));
        if (sai < 0 || ent.some((x) => x < 0)) return;
        const p = { tipo: g.type, ent, sai, alta: 5, v: (o._saidasPorta && o._saidasPorta[k]) || 0, o, idx: k, naFila: false };
        this.portas.push(p);
        for (const n of new Set(ent)) (this.portasDe[n] || (this.portasDe[n] = [])).push(p);
        if (!this.saidasDe.has(sai)) this.saidasDe.set(sai, []);
        this.saidasDe.get(sai).push(p);
      });
      if (kind === 'hex-display') { // visor: só lê os níveis (não consome corrente)
        if (!o.logicState) o.logicState = { valor: 0 };
        this.compLuz[i] = this.luzes.length; this.luzes.push({ o, a: -1, b: -1, led: true, minimo: 0, bits: ['b0', 'b1', 'b2', 'b3'].map((t) => rede(m.resolver(t))) });
      }
      if (kind === 'lamp' || kind === 'led' || kind === 'led-display') {
        const led = kind !== 'lamp';
        if (!o.logicState) o.logicState = { on: false };
        this.compLuz[i] = this.luzes.length;
        this.luzes.push({
          o, a: rede(m.papel(led ? 'anode' : 'a')), b: rede(m.papel(led ? 'cathode' : 'b')), led, minimo: 0,
          diodo: led ? dio.find((d) => d) || null : null, segmentos: kind === 'led-display' ? dio : null,
        });
      }
    }

    // 4. Estado elétrico e áreas de trabalho.
    const nr = this.ramos.length;
    this.V = new Float64Array(N); this.DEF = new Uint8Array(N); this.escrita = new Uint8Array(N); this.emCurto = new Uint8Array(N);
    this.fixa = new Uint8Array(N); this.vFixa = new Float64Array(N); this.porPorta = new Uint8Array(N); this._imp = new Uint8Array(N); this._impV = new Float64Array(N);
    this._marca = new Int32Array(N); this._marcaR = new Int32Array(nr); this._marcaM = new Int32Array(N); this._carimbo = 0;
    this._grupoDe = new Int32Array(N); this._redes = new Int32Array(N); this._ini = new Int32Array(N + 1); this._inicial = new Uint8Array(N);
    this._gDef = new Uint8Array(N); this._gSol = new Uint8Array(N); this._gCurto = new Uint8Array(N); this._gVal = new Float64Array(N);
    this._gG = new Float64Array(N); this._gB = new Float64Array(N); this._agl = new Int32Array(N); this._visto = new Int32Array(N); this._loc = new Int32Array(N);
    this._compMarca = new Int32Array(nc); this._usados = []; this._mistos = [];
    this.sujas = []; this.movendo = []; this.filaRegras = []; this.filaPortas = []; this.filaReles = []; this._mudadas = [];
    this.nCurtos = 0; this._dt = 0;
    this._relerParametros();
    this._relerEstados();
    this.tudo = true;
  }

  _novaAresta(a, b) {
    if (a < 0 || b < 0 || a === b) return -1;
    const e = this.eA.length;
    this.eA.push(a); this.eB.push(b); this.eF.push(0);
    (this.adjE[a] || (this.adjE[a] = [])).push(e); (this.adjE[b] || (this.adjE[b] = [])).push(e);
    return e;
  }

  // ------------------------------------------------------------------------
  // Parâmetros e estados que mudam por fora (edição, clique numa chave, Ctrl+Z)
  // ------------------------------------------------------------------------

  /** Relê dos componentes tudo que pode ser editado sem mudar as ligações. Devolve true se algo mudou. */
  _relerParametros() {
    let mudou = false;
    const por = (alvo, campo, v) => { if (alvo[campo] !== v) { alvo[campo] = v; mudou = true; } };
    const vcc = this._compVcc && typeof this._compVcc.definition.workingVoltage === 'number' ? this._compVcc.definition.workingVoltage : 5;
    por(this, 'vcc', vcc);
    for (const p of this.portas) por(p, 'alta', effectiveGateHighVoltage(p.o, p.idx, p.o.definition.workingVoltage, this.redeVcc >= 0 ? vcc : undefined));
    for (const f of this.fontes) por(f, 'base', MotorCircuito.tensaoDaFonte(f.o, f.s));
    this.variaveis = this.fontes.some((f) => MotorCircuito.ondaDaFonte(f.o, f.s) !== 'dc');
    if (this._imporTensoes(true)) mudou = true;
    for (const r of this.ramos) {
      if (r.tipo === 'R') {
        const ohms = r.daBobina ? effectiveRelayCoilOhms(r.o) : effectiveResistorOhms(r.o, r.idx, r.fab); por(r, 'g', ohms > 0 ? 1 / ohms : 1e6);
      } else if (r.tipo === 'D') {
        por(r, 'e', effectiveDiodeDrop(r.o, r.idx, r.fab)); r.g = 1 / (DIODE_FORWARD_RESISTANCE_OHMS + r.serie); // "serie": resistor embutido (LED de painel, display)
      } else if (r.tipo === 'C' || r.tipo === 'L') por(r, 'valor', MotorCircuito.valorReativo(r.o, r.idx, r.fab));
    }
    for (const r of this.reles) {
      const def = r.o.definition; const w = effectiveRelayWorkingVoltage(r.o, def.workingVoltage); const ohms = effectiveRelayCoilOhms(r.o);
      por(r, 'pega', w * RELAY_PICKUP_RATIO - 0.001); por(r, 'segura', w * RELAY_HOLD_RATIO - 0.001);
      por(r, 'taxa', 1000 / effectiveRelayActivationMs(r.o, def.activationMs));
      const direta = ohms === 0 ? 1 : 0; // bobina de 0 ohm: fio ideal
      if (r.eBob >= 0 && this.eF[r.eBob] !== direta) { this.eF[r.eBob] = direta; mudou = true; }
      if (r.bobina) { por(r.bobina, 'on', ohms !== null && ohms > 0); por(r.bobina, 'g', ohms > 0 ? 1 / ohms : 0); }
    }
    for (const l of this.luzes) por(l, 'minimo', l.led ? tensaoDeTrabalho(l.o, 2) - 0.001 : tensaoDeTrabalho(l.o, 12) * MOTOR_LAMPADA_FRACAO);
    for (const g of this.motores) {
      const d = g.o.definition; const p = g.o.sourceOverride;
      por(g, 'vnom', tensaoDeTrabalho(g.o, 12));
      por(g, 'rps', p && typeof p.freq === 'number' ? p.freq : (typeof d.turnsPerSecond === 'number' ? d.turnsPerSecond : 1));
      por(g, 'inercia', d.inertiaSeconds > 0 ? d.inertiaSeconds : MOTOR_INERCIA_S);
    }
    if (mudou) this._dt = 0; // força recalcular as condutâncias de capacitores/indutores
    return mudou;
  }

  /** Tensão nominal de uma fonte: a própria desta instância (obj.sourceOverride) ou a do modelo. */
  static tensaoDaFonte(o, s) {
    const p = o.sourceOverride;
    return p && typeof p.voltage === 'number' ? p.voltage : (s.voltage || 0);
  }

  /** Forma de onda de uma fonte ('dc', 'seno', 'quadrada' ou 'triangular'): a desta peça ou a do modelo ("Fonte" com tipo CA = senoide). */
  static ondaDaFonte(o, s) { return (o.sourceOverride && o.sourceOverride.wave) || s.wave || (s.type === 'ac' ? 'seno' : 'dc'); }

  /** Capacitância (F, idx "C0"...) ou indutância (H, idx "L0"...) efetiva: a da instância (obj.reactiveOverride) ou a do modelo. */
  static valorReativo(o, idx, fab) {
    const p = o.reactiveOverride && o.reactiveOverride[idx];
    if (typeof p === 'number' && p > 0) return p;
    return typeof fab === 'number' && fab > 0 ? fab : (idx[0] === 'C' ? 1e-4 : 1);
  }

  /** Tensão de uma fonte agora — as que têm forma de onda (seno, quadrada, triangular) variam com o tempo simulado. */
  _tensaoAgora(f) {
    const onda = MotorCircuito.ondaDaFonte(f.o, f.s);
    if (onda === 'dc') return f.base;
    const p = f.o.sourceOverride || {}; const hz = typeof p.freq === 'number' ? p.freq : (f.s.freq || 1);
    const fase = (this.tempo * hz) % 1; const desvio = f.s.offset || 0;
    if (onda === 'seno') return desvio + f.base * Math.sin(2 * Math.PI * fase);
    if (onda === 'triangular') return desvio + f.base * (fase < 0.5 ? 4 * fase - 1 : 3 - 4 * fase);
    return desvio + (fase < 0.5 ? f.base : 0); // quadrada: metade do tempo ligada
  }

  /**
   * Decide quais redes têm tensão IMPOSTA e qual: GND, Vcc e os polos das
   * fontes alcançados a partir deles (fontes em série somam). Uma fonte que não
   * se prende a nada disso fica "solta" e entra na conta como um ramo.
   * Devolve true se algo mudou.
   */
  _imporTensoes(completo) {
    const { N, fontes, _imp: imp, _impV: v } = this;
    imp.fill(0); this.curtoFixo = false;
    let algum = false;
    const por = (n, x) => {
      if (n < 0) return;
      if (imp[n] && Math.abs(v[n] - x) > 1e-9) this.curtoFixo = true;
      if (!imp[n] || x > v[n]) v[n] = x;
      imp[n] = 1; algum = true;
    };
    if (this.redeGnd >= 0) por(this.redeGnd, 0);
    if (this.redeVcc >= 0) por(this.redeVcc, this.vcc);
    let faltam = [];
    for (const f of fontes) {
      f.v = this._tensaoAgora(f);
      if (f.menos < 0 || f.mais < 0) { por(f.mais, f.v); por(f.menos, 0); } else if (f.mais === f.menos) { this.curtoFixo = true; if (!imp[f.mais]) por(f.mais, 0); } else faltam.push(f);
    }
    const espalhar = () => {
      for (let andou = true; andou;) {
        andou = false;
        faltam = faltam.filter((f) => {
          const a = imp[f.mais]; const b = imp[f.menos];
          if (!a && !b) return true;
          andou = true;
          if (a && b) { if (Math.abs(v[f.mais] - v[f.menos] - f.v) > 1e-6) this.curtoFixo = true; } else if (b) por(f.mais, v[f.menos] + f.v); else por(f.menos, v[f.mais] - f.v);
          return false;
        });
      }
    };
    espalhar();
    while (faltam.length) {
      const f = faltam.find((x) => !this.temFio[x.menos]) || (algum ? null : faltam[0]);
      if (!f) break;
      por(f.menos, 0); espalhar();
    }
    let mudou = false;
    for (const f of fontes) {
      if (!f.ramo) continue;
      const solta = faltam.includes(f);
      if (f.ramo.on === solta && (!solta || f.ramo.e === f.v)) continue;
      f.ramo.on = solta; f.ramo.g = 1 / MOTOR_FONTE_OHMS; f.ramo.e = f.v; mudou = true;
      if (!completo) { this._sujar(f.mais); this._sujar(f.menos); }
    }
    for (const [n, ps] of this.saidasDe) { this.porPorta[n] = imp[n] ? 0 : 1; if (!imp[n]) { imp[n] = 1; v[n] = MotorCircuito._maior(ps); } }
    for (let n = 0; n < N; n++) {
      if (this.fixa[n] === imp[n] && (!imp[n] || this.vFixa[n] === v[n])) continue;
      this.fixa[n] = imp[n]; this.vFixa[n] = v[n]; mudou = true;
      if (!completo) { this._gravarRede(n, 1, v[n]); this._sujarVizinhos(n); }
    }
    return mudou;
  }

  static _maior(ps) { let v = ps[0].v; for (const p of ps) if (p.v > v) v = p.v; return v; }

  /** Relê o estado de cada relé e chave. */
  _relerEstados() {
    this.movendo = [];
    for (const r of this.reles) { r.movendo = false; r.contato = 9; this._contatosDoRele(r); }
    for (const g of this.regras) this._enfileirarRegra(g);
    for (const g of this.motores) this._contatosDoMotor(g);
    this.girando = this.motores.length > 0;
    this.reavaliar = true;
  }

  /**
   * Ligar a simulação com todos os relés em repouso = ligar a energia: os relés
   * marcados "começa armado" (relayOverride.startOn) partem armados, como a
   * condição inicial (.IC) de um simulador SPICE. É assim que uma memória a
   * relés já nasce com um programa gravado. Se algum relé está armado (projeto
   * salvo no meio do funcionamento), vale o que foi salvo.
   */
  _estadoInicial() {
    if (this.reles.some((r) => r.o.logicState.armProgress > 0)) return;
    for (const r of this.reles) {
      const p = r.o.relayOverride; if (!p || !p.startOn || r.impulso) continue;
      r.o.logicState.energized = true; r.o.logicState.armProgress = 1; this._contatosDoRele(r);
    }
  }

  _enfileirarRegra(g) { if (!g.naFila) { g.naFila = true; this.filaRegras.push(g); } }

  /** O pedaço do estado do componente que a lógica dele lê (ex.: "on" de uma chave), para saber se mudou desde a última avaliação. */
  static _estadoLido(g) {
    const st = g.o.logicState; const ch = g.info.chaves;
    if (!st) return undefined;
    if (g.info.script) { let v = ''; for (const k in st) if (k !== 'animId' && k !== 'animTime') v += `${k}:${st[k]};`; return v; }
    return ch.length === 1 ? st[ch[0]] : (ch.length ? ch.map((k) => st[k]).join('|') : undefined);
  }

  /** Uma vez por quadro: chaves clicadas e, de vez em quando, edições feitas por um caminho que não avisou (_simDirty). */
  conferirMudancasDeFora(engine) {
    if (this._ref !== engine.objects) return;
    for (const g of this.regras) if (MotorCircuito._estadoLido(g) !== g.estado) this._enfileirarRegra(g);
    if (++this._quadros < MOTOR_CONFERENCIA_QUADROS) return;
    this._quadros = 0;
    if (this._ligacoesMudaram()) { this._ref = null; return; }
    if (this._relerParametros()) { this.tudo = true; this.reavaliar = true; }
  }

  // ------------------------------------------------------------------------
  // Contatos
  // ------------------------------------------------------------------------

  _sujar(n) { if (n >= 0 && !this.fixa[n]) this.sujas.push(n); }

  /** A tensão imposta da rede n mudou: tudo que ela alimenta diretamente precisa ser resolvido de novo. */
  _sujarVizinhos(n) {
    const le = this.adjE[n];
    if (le) for (const e of le) if (this.eF[e]) this._sujar(this.eA[e] === n ? this.eB[e] : this.eA[e]);
    const lr = this.adj[n];
    if (lr) for (const i of lr) { const r = this.ramos[i]; if (!r.on) continue; const o = r.a === n ? r.b : r.a; if (this.fixa[o]) this._corrente(r, true); else this.sujas.push(o); }
  }

  _mudarAresta(e, fechar) {
    if (e < 0 || this.eF[e] === fechar) return;
    this.eF[e] = fechar; this._sujar(this.eA[e]); this._sujar(this.eB[e]);
  }

  /** Contato fechado conforme a posição da haste: 0 = NF, 1 = NA, no meio do curso = nenhum (abre antes de fechar). */
  _contatosDoRele(r) {
    const p = r.o.logicState.armProgress; const c = p >= 1 ? 1 : (p <= 0 ? 0 : 2);
    if (c === r.contato) return;
    r.contato = c; this._mudarAresta(r.eNF, c === 0 ? 1 : 0); this._mudarAresta(r.eNA, c === 1 ? 1 : 0);
  }

  /** Motor com cames: cada came fecha o seu contato enquanto o eixo está entre "de" e "até" (frações de volta; pode passar pelo zero). */
  _contatosDoMotor(g) {
    const a = g.o.logicState.angle || 0;
    for (const c of g.cames) this._mudarAresta(c.e, (c.de <= c.ate ? a >= c.de && a < c.ate : a >= c.de || a < c.ate) ? 1 : 0);
  }

  /** Gira os motores: a velocidade acompanha a tensão (e o sentido, a polaridade), com inércia. */
  _girarMotores(dt) {
    let girando = false;
    for (const g of this.motores) {
      const st = g.o.logicState;
      const alvo = this.ativo && g.a >= 0 && g.b >= 0 ? g.rps * (this.V[g.a] - this.V[g.b]) / g.vnom : 0;
      let v = st.speed || 0; v += (alvo - v) * (1 - Math.exp(-dt / g.inercia));
      if (Math.abs(alvo) < 1e-6 && Math.abs(v) < 0.02) v = 0;
      st.speed = v;
      if (v === 0) continue;
      girando = true; st.angle = (((st.angle || 0) + v * dt) % 1 + 1) % 1;
      this._contatosDoMotor(g); this.visual.comps.add(g.o);
    }
    this.girando = girando;
    return girando;
  }

  /** Botões de toque: soltam sozinhos depois do tempo do modelo. Devolve true enquanto algum está apertado. */
  _soltarToques(dt) {
    let algum = false;
    for (const o of this.toques) {
      const st = o.logicState; if (!st || !st.on) continue;
      st.pressedMs = (st.pressedMs || 0) + dt * 1000;
      if (st.pressedMs >= o.definition.momentaryMs) { st.on = false; st.pressedMs = 0; this.visual.comps.add(o); }
      algum = true;
    }
    return algum;
  }

  /** Componentes com lógica própria (chave, script, relé reconstruído no editor): pergunta as ligações ao código de sempre. */
  _avaliarRegra(g, dt) {
    const agora = []; g.estado = MotorCircuito._estadoLido(g);
    for (const [x, y] of componentInternalConnections(g.o, dt)) {
      const chave = x < y ? `${x}|${y}` : `${y}|${x}`;
      let e = g.arestas.get(chave);
      if (e === undefined) {
        const a = g.m.porChave(x); const b = g.m.porChave(y);
        e = a < 0 || b < 0 ? -1 : this._novaAresta(this.redeDe[this.base[g.i] + a], this.redeDe[this.base[g.i] + b]);
        g.arestas.set(chave, e);
      }
      if (e >= 0 && !agora.includes(e)) agora.push(e);
    }
    for (const e of g.fechadas) if (!agora.includes(e)) this._mudarAresta(e, 0);
    for (const e of agora) this._mudarAresta(e, 1);
    g.fechadas = agora;
    const t = g.o._delayedPairState; // temporizador contando: precisa ser perguntado de novo no próximo passo
    if (g.info.volatil || (t && t.pending !== null && t.pending !== undefined)) this._enfileirarRegra(g);
  }

  // ------------------------------------------------------------------------
  // Solução elétrica
  // ------------------------------------------------------------------------

  _resolver() {
    if (this.tudo) {
      this.tudo = false; this.sujas = [];
      for (let n = 0; n < this.N; n++) if (this.fixa[n]) this._gravarRede(n, 1, this.vFixa[n]); else this.sujas.push(n);
      for (const r of this.ramos) if (r.on && (r.a === r.b || (this.fixa[r.a] && this.fixa[r.b]))) this._corrente(r, true);
      for (const p of this.portas) if (!p.naFila) { p.naFila = true; this.filaPortas.push(p); }
    }
    for (let volta = 0; volta < MOTOR_PORTAS_MAX && (this.sujas.length || this.filaPortas.length); volta++) {
      if (this.sujas.length) this._resolverRegiao();
      if (!this.filaPortas.length) continue;
      const fila = this.filaPortas; this.filaPortas = [];
      for (const p of fila) p.naFila = false;
      for (const p of fila) {
        const alto = (n) => this.V[n] >= p.alta / 2;
        const v = (p.tipo === 'and' ? p.ent.every(alto) : p.tipo === 'or' ? p.ent.some(alto) : p.tipo === 'not' ? !alto(p.ent[0]) : false) ? p.alta : 0;
        if (v === p.v) continue;
        p.v = v; (p.o._saidasPorta || (p.o._saidasPorta = []))[p.idx] = v;
        if (!this.porPorta[p.sai]) continue; // saída ligada direto no Vcc/GND: quem manda é a alimentação
        const m = MotorCircuito._maior(this.saidasDe.get(p.sai));
        if (this.vFixa[p.sai] !== m) { this.vFixa[p.sai] = m; this._gravarRede(p.sai, 1, m); this._sujarVizinhos(p.sai); }
      }
    }
  }

  /**
   * Resolve a região em volta das redes de this.sujas. "Grupo" = redes ligadas
   * por contatos fechados (todas na mesma tensão); uma rede de tensão imposta
   * dá a tensão ao grupo, mas não é atravessada. Os ramos ligam os grupos.
   */
  _resolverRegiao() {
    const { eA, eB, eF, adjE, adj, ramos, fixa, vFixa } = this;
    const marca = this._marca; const marcaR = this._marcaR; const grupoDe = this._grupoDe; const redes = this._redes; const ini = this._ini; const inicial = this._inicial;
    const gDef = this._gDef; const gSol = this._gSol; const gCurto = this._gCurto; const gVal = this._gVal; const gG = this._gG; const gB = this._gB; const agl = this._agl;
    const usados = this._usados; const mistos = this._mistos; usados.length = 0; mistos.length = 0;
    const car = ++this._carimbo; let nr = 0; let ng = 0;
    const formar = (n0, comeco) => {
      const id = ng++; ini[id] = nr; inicial[id] = comeco; agl[id] = id;
      let d = 0; let v = 0; let curto = 0;
      marca[n0] = car; grupoDe[n0] = id; redes[nr++] = n0;
      for (let q = ini[id]; q < nr; q++) {
        const n = redes[q]; const l = adjE[n]; if (!l) continue;
        for (let k = 0; k < l.length; k++) {
          const e = l[k]; if (!eF[e]) continue;
          const o = eA[e] === n ? eB[e] : eA[e];
          if (fixa[o]) {
            if (!d) { d = 1; v = vFixa[o]; } else if (vFixa[o] !== v) { curto = 1; if (vFixa[o] > v) v = vFixa[o]; }
          } else if (marca[o] !== car) { marca[o] = car; grupoDe[o] = id; redes[nr++] = o; }
        }
      }
      gDef[id] = d; gVal[id] = v; gCurto[id] = curto; gSol[id] = 0; gG[id] = 0; gB[id] = 0;
      return id;
    };
    const achar = (i) => { while (agl[i] !== i) { agl[i] = agl[agl[i]]; i = agl[i]; } return i; };
    for (const n of this.sujas) if (!fixa[n] && marca[n] !== car) formar(n, 1);
    this.sujas = [];

    // Atravessa os ramos: dos grupos que mudaram e dos que não têm tensão
    // definida. Um vizinho com tensão definida é só fronteira.
    for (let id = 0; id < ng; id++) {
      if (gDef[id] && !inicial[id]) continue;
      for (let q = ini[id], fim = id + 1 < ng ? ini[id + 1] : nr; q < fim; q++) {
        const l = adj[redes[q]]; if (!l) continue;
        for (let k = 0; k < l.length; k++) {
          const i = l[k]; if (marcaR[i] === car) continue;
          marcaR[i] = car;
          const r = ramos[i]; if (!r.on) continue;
          usados.push(r); r.lig = r.tipo !== 'D';
          const ga = fixa[r.a] ? -1 : (marca[r.a] === car ? grupoDe[r.a] : formar(r.a, 0));
          const gb = fixa[r.b] ? -1 : (marca[r.b] === car ? grupoDe[r.b] : formar(r.b, 0));
          if (ga === gb) { if (r.tipo === 'F') gCurto[ga] = 1; continue; } // os dois lados ligados por contato (uma fonte assim está em curto)
          const da = ga < 0 || gDef[ga] === 1; const db = gb < 0 || gDef[gb] === 1;
          if (da && db) continue;
          if (r.tipo === 'D' || (!da && !db)) {
            mistos.push(r);
            if (!da && !db) { const x = achar(ga); const y = achar(gb); if (x !== y) agl[x] = y; }
          } else if (da) { gG[gb] += r.g; gB[gb] += r.g * ((ga < 0 ? vFixa[r.a] : gVal[ga]) - r.e); } else { gG[ga] += r.g; gB[ga] += r.g * ((gb < 0 ? vFixa[r.b] : gVal[gb]) + r.e); }
        }
      }
    }

    const visto = this._visto;
    if (mistos.length) { // ramos entre redes soltas, e diodos: cada ilha é um sistema de equações
      const ilhas = new Map();
      for (const r of mistos) {
        const ga = fixa[r.a] ? -1 : grupoDe[r.a]; const gb = fixa[r.b] ? -1 : grupoDe[r.b];
        const sa = ga >= 0 && !gDef[ga]; const sb = gb >= 0 && !gDef[gb];
        const raiz = achar(sa ? ga : gb); let ilha = ilhas.get(raiz);
        if (!ilha) { ilha = { nos: [], ramos: [] }; ilhas.set(raiz, ilha); }
        ilha.ramos.push(r);
        if (sa && visto[ga] !== car) { visto[ga] = car; ilha.nos.push(ga); }
        if (sb && visto[gb] !== car) { visto[gb] = car; ilha.nos.push(gb); }
      }
      ilhas.forEach((i) => this._resolverIlha(i.nos, i.ramos));
    }
    for (let id = 0; id < ng; id++) {
      if (gDef[id]) { if (!inicial[id]) continue; } else if (visto[id] !== car && gG[id] > 0) { gVal[id] = gB[id] / gG[id]; gSol[id] = 1; }
      const d = gDef[id] || gSol[id] ? 1 : 0; const v = d ? gVal[id] : 0; const c = gCurto[id];
      for (let q = ini[id], fim = id + 1 < ng ? ini[id + 1] : nr; q < fim; q++) {
        const n = redes[q]; this._gravarRede(n, d, v);
        if (this.emCurto[n] !== c) { this.emCurto[n] = c; this.nCurtos += c ? 1 : -1; }
      }
    }
    for (const r of usados) this._corrente(r, false);
    this.estat.regioes++; this.estat.redesVisitadas += nr;
  }

  /**
   * Um grupo de redes sem tensão conhecida, ligadas entre si por ramos. Diodo:
   * começa todo mundo bloqueado, resolve, troca quem ficou incoerente e repete.
   * Depois de 8 tentativas troca um só por vez, o que garante que a busca
   * termina (método de Murty) em vez de ficar alternando.
   */
  _resolverIlha(nos, ligs) {
    const { fixa, vFixa, _grupoDe: grupoDe, _gDef: gDef, _gVal: gVal, _gSol: gSol, _loc: loc } = this;
    const n = nos.length; for (let i = 0; i < n; i++) loc[nos[i]] = i;
    const no = (rede) => (fixa[rede] || gDef[grupoDe[rede]] ? -1 : loc[grupoDe[rede]]);
    const conhecida = (rede) => (fixa[rede] ? vFixa[rede] : gVal[grupoDe[rede]]);
    const diodos = ligs.filter((r) => r.tipo === 'D'); const x = new Float64Array(n); const alc = new Uint8Array(n);
    const v = (rede) => { const i = no(rede); return i < 0 ? conhecida(rede) : (alc[i] ? x[i] : 0); };
    for (let tentativa = 0, limite = 8 + 4 * diodos.length; ; tentativa++) {
      const viz = []; const gk = new Float64Array(n); const b = new Float64Array(n);
      for (let i = 0; i < n; i++) { viz.push(new Map()); gk[i] = this._gG[nos[i]]; b[i] = this._gB[nos[i]]; }
      for (const r of ligs) {
        if (!r.lig) continue;
        const i = no(r.a); const j = no(r.b); const g = r.g;
        if (i >= 0 && j >= 0) {
          viz[i].set(j, (viz[i].get(j) || 0) + g); viz[j].set(i, (viz[j].get(i) || 0) + g); b[i] += g * r.e; b[j] -= g * r.e;
        } else if (i >= 0) { gk[i] += g; b[i] += g * (conhecida(r.b) + r.e); } else { gk[j] += g; b[j] += g * (conhecida(r.a) - r.e); }
      }
      // Quem alcança uma tensão conhecida. O pedaço que não alcança nenhuma, mas
      // tem fonte (ou capacitor carregado) dentro, ganha o próprio 0 V: o lado "−" dela.
      alc.fill(0); const pilha = []; let faltam = n;
      const espalhar = () => { while (pilha.length) { faltam--; for (const j of viz[pilha.pop()].keys()) if (!alc[j]) { alc[j] = 1; pilha.push(j); } } };
      for (let i = 0; i < n; i++) if (gk[i] > 0) { alc[i] = 1; pilha.push(i); }
      espalhar();
      if (faltam > 0) {
        const ativos = ligs.filter((r) => r.tipo !== 'D' && r.e !== 0).sort((p, q) => (q.tipo === 'F') - (p.tipo === 'F') || p.n - q.n);
        for (const r of ativos) { const j = no(r.b); if (j >= 0 && !alc[j]) { gk[j] += 1; alc[j] = 1; pilha.push(j); espalhar(); } }
      }
      _motorEliminar(viz, gk, b, x);
      let trocou = false;
      for (const r of diodos) {
        const dv = v(r.a) - v(r.b);
        if (r.lig ? (dv - r.e) * r.g >= -1e-6 : dv <= r.e + 1e-6) continue;
        r.lig = !r.lig; trocou = true;
        if (tentativa >= 8) break;
      }
      if (!trocou || tentativa >= limite) break;
    }
    for (let i = 0; i < n; i++) { gSol[nos[i]] = alc[i]; gVal[nos[i]] = x[i]; }
  }

  _gravarRede(n, d, v) {
    if (this.escrita[n] && this.DEF[n] === d && this.V[n] === v) return;
    const antes = this.escrita[n] === 1 && this.DEF[n] === 1 && Math.abs(this.V[n]) > 0.3;
    this.V[n] = v; this.DEF[n] = d; this.escrita[n] = 1;
    if (this._marcaM[n] !== this._passoN) { this._marcaM[n] = this._passoN; this._mudadas.push(n); }
    if (antes !== (d === 1 && Math.abs(v) > 0.3)) this.visual.redes.add(n);
    const l = this.portasDe[n];
    if (l) for (const p of l) if (!p.naFila) { p.naFila = true; this.filaPortas.push(p); }
  }

  /** Corrente de um ramo (de a para b), gravada no componente dono — lida pela caixa de informações, pelo amperímetro e pelo LED. */
  _corrente(r, decidirDiodo) {
    const dv = this.V[r.a] - this.V[r.b]; const o = r.o;
    if (r.tipo === 'D') {
      if (r.a === r.b) r.lig = false;
      else if (decidirDiodo || (!r.lig && this.DEF[r.a] && this.DEF[r.b])) r.lig = dv > r.e + 1e-6;
      r.i = r.lig ? (dv - r.e) * r.g : 0;
      (o._diodeCurrent || (o._diodeCurrent = {}))[r.idx] = r.i; (o._diodeOnState || (o._diodeOnState = {}))[r.idx] = r.lig;
      return;
    }
    r.i = r.a === r.b ? 0 : (dv - r.e) * r.g;
    if (r.tipo === 'R' || r.tipo === 'B') (o._resistorCurrent || (o._resistorCurrent = {}))[r.idx] = r.i;
    else if (r.tipo === 'F') o._sourceCurrent = -r.i; else (o._reactiveCurrent || (o._reactiveCurrent = {}))[r.idx] = r.i;
  }

  // ------------------------------------------------------------------------
  // Um passo
  // ------------------------------------------------------------------------

  /** Avança a simulação "dt" segundos. Devolve true se alguma coisa mudou. */
  passo(dt, engine) {
    const sujo = !!engine._simDirty; engine._simDirty = false;
    const novo = this.sincronizar(engine, sujo);
    if (sujo && !novo) { if (this._relerParametros()) this.tudo = true; this._relerEstados(); }
    this.estat.passos++; this._passoN++; this._mudadas.length = 0;
    const ativo = !!engine.simulationActive; let mudou = novo;

    if (novo || ativo !== this.ativo) { // ligou, desligou, ou o circuito é outro: todo mundo recebe as tensões de novo
      mudou = true; this.tudo = true; this.reavaliar = true;
      if (!ativo || !this.ativo) { // energia cortada: capacitor descarregado, indutor parado, portas em nível baixo
        this.tempo = 0;
        for (const r of this.reativos) { r.e = 0; r.o._cargaReativa = null; }
        for (const p of this.portas) { p.v = 0; p.o._saidasPorta = null; }
        this._dt = 0;
        if (ativo) { this._estadoInicial(); for (const s of this.escopos) if (s.o.logicState && s.o.logicState.onda) s.o.logicState.onda = null; }
      }
      this.ativo = ativo;
      this._imporTensoes(true);
      this.V.fill(0); this.DEF.fill(0); this.escrita.fill(0); this.emCurto.fill(0); this.nCurtos = 0; this.visual.tudo = true;
      for (const o of this.comps) { o._netVoltages = ativo ? new Map() : MOTOR_SEM_TENSOES; o._netFloating = ativo ? new Set() : MOTOR_SEM_FLUTUANTES; }
      if (!ativo) for (const r of this.ramos) { r.lig = false; r.i = 0; const o = r.o; o._resistorCurrent = null; o._diodeCurrent = null; o._diodeOnState = null; o._reactiveCurrent = null; o._sourceCurrent = null; }
    }

    if (ativo) {
      PerfProfiler.begin('CircuitSimulator.computeCircuitNets');
      this.tempo += dt;
      if (this.reativos.length && this._dt !== dt) this._prepararReativos(dt);
      if (this.variaveis) this._imporTensoes(false);
      if (this.filaRegras.length) { // ligações decididas por regra/script, com as tensões do passo anterior
        const fila = this.filaRegras; this.filaRegras = [];
        for (const g of fila) g.naFila = false;
        for (const g of fila) this._avaliarRegra(g, dt);
      }
      if (this.tudo || this.sujas.length || this.filaPortas.length) this._resolver();
      PerfProfiler.end();
      PerfProfiler.begin('CircuitSimulator.dispatchLogic');
      if (this._mudadas.length) { mudou = true; this._devolverTensoes(); }
      PerfProfiler.end();
    }
    if (this.reavaliar) {
      this.reavaliar = false;
      for (const r of this.reles) this._logicaDoRele(r);
      for (const l of this.luzes) this._logicaDaLuz(l);
    } else if (this.filaReles.length) {
      const fila = this.filaReles; this.filaReles = [];
      for (const r of fila) r.naFila = false;
      for (const r of fila) this._logicaDoRele(r);
    }
    if (this.movendo.length) { mudou = true; this._moverHastes(dt); }
    if (this.girando && this._girarMotores(dt)) mudou = true;
    this.apertado = this.toques.length > 0 && this._soltarToques(dt);
    if (this.apertado) { mudou = true; for (const g of this.regras) if (MotorCircuito._estadoLido(g) !== g.estado) this._enfileirarRegra(g); }
    if (ativo && this.reativos.length && this._avancarReativos()) mudou = true;
    if (ativo && this.escopos.length) this.amostrar(dt);
    if (mudou) this.versaoVisual++;
    return mudou;
  }

  /**
   * Osciloscópios: anota a tensão de agora na coluna atual da tela, que vale um
   * pedacinho do tempo simulado (menor e maior valor). Também é chamada com o
   * circuito parado — o tempo continua passando na tela mesmo sem nada mudar.
   */
  amostrar(dt) {
    for (const s of this.escopos) {
      const st = s.o.logicState || (s.o.logicState = {}); const p = s.o.scopeOverride; const janela = p && p.window > 0 ? p.window : OSCILOSCOPIO_JANELA_S;
      let w = st.onda;
      if (!w || w.janela !== janela) { // fora do que é salvo na sessão (propriedade não enumerável)
        w = { janela, min: new Float32Array(OSCILOSCOPIO_COLUNAS), max: new Float32Array(OSCILOSCOPIO_COLUNAS), col: 0, n: 0, t: 0 }; s.iguais = 0;
        Object.defineProperty(st, 'onda', { value: w, enumerable: false, writable: true, configurable: true });
      }
      const v = this.DEF[s.a] && this.DEF[s.b] ? this.V[s.a] - this.V[s.b] : 0;
      if (w.n === 0) { w.n = 1; w.min[0] = v; w.max[0] = v; } else { if (v < w.min[w.col]) w.min[w.col] = v; if (v > w.max[w.col]) w.max[w.col] = v; }
      s.iguais = v === s.v ? s.iguais : 0; s.v = v; w.t += dt;
      const passo = janela / OSCILOSCOPIO_COLUNAS; let n = Math.floor(w.t / passo); if (!n) continue;
      w.t -= n * passo; n = Math.min(n, OSCILOSCOPIO_COLUNAS);
      for (; n > 0; n--) { w.col = (w.col + 1) % OSCILOSCOPIO_COLUNAS; w.min[w.col] = v; w.max[w.col] = v; if (w.n < OSCILOSCOPIO_COLUNAS) w.n++; s.iguais++; }
      if (s.iguais <= OSCILOSCOPIO_COLUNAS) this.visual.comps.add(s.o); // com a tela toda numa reta só, não há o que redesenhar
    }
  }

  /** Leva as tensões que mudaram aos componentes ligados a elas e reavalia a lógica de cada um. */
  _devolverTensoes() {
    const { tIni, tComp, tId, comps, V, DEF } = this; const marca = this._compMarca; const car = this._passoN; const tocados = [];
    for (const n of this._mudadas) {
      const v = V[n]; const d = DEF[n];
      for (let p = tIni[n]; p < tIni[n + 1]; p++) {
        const i = tComp[p]; const o = comps[i]; const id = tId[p];
        o._netVoltages.set(id, v);
        if (d) o._netFloating.delete(id); else o._netFloating.add(id);
        if (marca[i] !== car) { marca[i] = car; tocados.push(i); }
      }
    }
    for (const i of tocados) {
      if (this.compRele[i] >= 0) this._logicaDoRele(this.reles[this.compRele[i]]);
      else if (this.compLuz[i] >= 0) this._logicaDaLuz(this.luzes[this.compLuz[i]]);
      if (this.compRegra[i] >= 0) { const g = this.regras[this.compRegra[i]]; if (g.info.tensao) this._enfileirarRegra(g); }
      if (this.compMotor[i] >= 0) this.girando = true;
      this.visual.comps.add(comps[i]);
    }
  }

  _logicaDoRele(r) {
    const st = r.o.logicState; const antes = r.impulso ? st.latched : st.energized;
    const dif = this.ativo && r.a >= 0 && r.b >= 0 ? Math.abs(this.V[r.a] - this.V[r.b]) : 0;
    let alvo;
    if (r.impulso) { // relé de impulso: cada nova energização inverte a posição
      const on = r.a >= 0 && r.b >= 0 && dif >= (st.coilWasEnergized ? r.segura : r.pega);
      if (on && !st.coilWasEnergized) st.latched = !st.latched;
      st.coilWasEnergized = on; alvo = st.latched ? 1 : 0;
    } else {
      if (r.regra) { // relé com regras próprias: energizado = as regras mandam ligar comum–NA
        const def = r.o.definition; const tv = r.o._netVoltages; const c = findTerminalByRole(def, 'common'); const na = findTerminalByRole(def, 'na');
        const pares = computeComponentConnections(def, {
          voltage: (q) => { const t = resolveTerminal(def, q); return t && tv ? (tv.get(t.id) || 0) : 0; },
          state: (k) => st[k],
        }) || [];
        st.energized = !!(c && na && pares.some(([x, y]) => (x === c.id && y === na.id) || (x === na.id && y === c.id)));
      } else st.energized = r.comNA && r.a >= 0 && r.b >= 0 && dif >= (st.energized ? r.segura : r.pega);
      alvo = st.energized || r.o._forcado ? 1 : 0; // _forcado: empurrado com o dedo (ver empurrarRele, interacao.js)
    }
    if (st.armProgress !== alvo && !r.movendo) { r.movendo = true; this.movendo.push(r); }
    if (antes !== (r.impulso ? st.latched : st.energized)) {
      this.visual.comps.add(r.o);
      if (r.regra && r.estadoNaRegra && !r.naFila) { r.naFila = true; this.filaReles.push(r); }
    }
  }

  _logicaDaLuz(l) {
    const st = l.o.logicState || (l.o.logicState = { on: false }); let on = false;
    if (l.bits) {
      let v = 0; if (this.ativo) l.bits.forEach((n, k) => { if (n >= 0 && this.DEF[n] && this.V[n] > 2) v += 1 << k; });
      if (st.valor !== v) { st.valor = v; this.visual.comps.add(l.o); }
      return;
    }
    if (l.segmentos) { // display/matriz: um bit por segmento aceso
      let mascara = 0;
      if (this.ativo) l.segmentos.forEach((d, k) => { if (d && d.lig && d.i >= MOTOR_LED_CORRENTE_MINIMA) mascara += 2 ** k; });
      if (st.mask !== mascara) { st.mask = mascara; st.on = mascara !== 0; this.visual.comps.add(l.o); }
      return;
    }
    if (this.ativo && l.a >= 0 && l.b >= 0) {
      const dv = this.V[l.a] - this.V[l.b];
      // LED: precisa de CORRENTE no sentido certo (com o cátodo solto há tensão, mas não acende). Sem diodo no modelo, vale a tensão.
      on = l.led ? (l.diodo ? !!l.diodo.lig && l.diodo.i >= MOTOR_LED_CORRENTE_MINIMA : dv >= l.minimo) : Math.abs(dv) >= l.minimo;
    }
    if (st.on !== on) { st.on = on; this.visual.comps.add(l.o); }
  }

  _moverHastes(dt) {
    const fila = this.movendo; let k = 0;
    for (let q = 0; q < fila.length; q++) {
      const r = fila[q]; const st = r.o.logicState; const alvo = (r.impulso ? st.latched : st.energized || r.o._forcado) ? 1 : 0; const dif = alvo - st.armProgress;
      st.armProgress = Math.min(1, Math.max(0, st.armProgress + Math.sign(dif) * Math.min(Math.abs(dif), r.taxa * dt)));
      this._contatosDoRele(r); this.visual.comps.add(r.o);
      if (r.regra && r.estadoNaRegra && !r.naFila) { r.naFila = true; this.filaReles.push(r); }
      if (st.armProgress !== alvo) fila[k++] = r; else r.movendo = false;
    }
    fila.length = k;
  }

  // ---- Capacitores e indutores ----

  _prepararReativos(dt) {
    this._dt = dt;
    for (const r of this.reativos) {
      const guardado = (r.o._cargaReativa && r.o._cargaReativa[r.idx]) || 0;
      r.g = r.tipo === 'C' ? r.valor / dt : dt / r.valor;
      r.e = r.tipo === 'C' ? guardado : -guardado / r.g;
      r.on = true; this._sujar(r.a); this._sujar(r.b);
    }
  }

  /** O fim deste passo é o começo do próximo: o capacitor guarda a tensão; o indutor, a corrente. Devolve true enquanto algo ainda varia. */
  _avancarReativos() {
    let varia = false;
    for (const r of this.reativos) {
      if (!r.on) continue;
      const dv = this.V[r.a] - this.V[r.b]; const e = r.tipo === 'C' ? dv : r.e - dv;
      const guarda = r.o._cargaReativa || (r.o._cargaReativa = {}); guarda[r.idx] = r.tipo === 'C' ? dv : -e * r.g;
      if (Math.abs(e - r.e) <= 1e-6) continue;
      r.e = e; varia = true; this._sujar(r.a); this._sujar(r.b);
      if (this.fixa[r.a] && this.fixa[r.b]) this._corrente(r, false);
    }
    this._reativosVariam = varia;
    return varia;
  }

  // ------------------------------------------------------------------------
  // Consultas (laço da simulação, desenho, 3D, HUD)
  // ------------------------------------------------------------------------

  /**
   * true = o próximo passo, com certeza, deixaria tudo igual: nenhuma haste em
   * movimento, nenhum contato que acabou de mudar esperando a conta ser
   * refeita, nenhum temporizador contando, nenhuma edição pendente. É isto que
   * "Simulação: atualização sob demanda" usa para parar.
   */
  assentado(engine) {
    if (engine._simDirty || this._ref !== engine.objects || this._qtd !== engine.objects.length || this._versao !== (window._topologyEditVersion || 0)
      || this.ativo !== !!engine.simulationActive || this.movendo.length || this.reavaliar || this.filaReles.length || this.girando || this.apertado) return false;
    return !this.ativo || !(this.tudo || this.sujas.length || this.filaRegras.length || this.filaPortas.length || this.variaveis || (this.reativos.length && this._reativosVariam));
  }

  /** { voltage, floating } de um fio, ou null com a simulação desligada ou se ele não chega a componente nenhum. */
  tensaoDoFio(w) {
    const n = w._rede;
    if (!this.ativo || n === undefined || n < 0 || n >= this.N || !this.escrita[n] || this.tIni[n + 1] === this.tIni[n]) return null;
    return { voltage: this.V[n], floating: !this.DEF[n] };
  }

  /** true se a rede tem tensão de verdade (não flutuando) acima do limiar de "fio energizado". */
  redeEnergizada(n) { return this.ativo && n >= 0 && n < this.N && this.DEF[n] === 1 && Math.abs(this.V[n]) > 0.3 && this.tIni[n + 1] > this.tIni[n]; }

  /** Há Vcc encostando no GND, ou fontes diferentes encostadas uma na outra? */
  emCurtoCircuito() {
    if (!this.ativo) return false;
    if (this.curtoFixo || this.nCurtos > 0) return true;
    for (const r of this.reles) if (this._arestaEmCurto(r.eNF) || this._arestaEmCurto(r.eNA) || this._arestaEmCurto(r.eBob)) return true;
    for (const g of this.regras) for (const e of g.fechadas) if (this._arestaEmCurto(e)) return true;
    return false;
  }

  _arestaEmCurto(e) {
    if (e < 0 || !this.eF[e]) return false;
    const a = this.eA[e]; const b = this.eB[e];
    return !!this.fixa[a] && !!this.fixa[b] && this.vFixa[a] !== this.vFixa[b];
  }

  /** Os componentes que estão fechando o curto (fontes, relés e chaves com tensões diferentes juntadas neles). Pode vir vazio: curto só por fios. */
  culpadosDoCurto() {
    const s = new Set(); const juntou = (e) => e >= 0 && !!this.eF[e] && (this._arestaEmCurto(e) || this.emCurto[this.eA[e]] === 1);
    for (const f of this.fontes) if (f.mais >= 0 && f.mais === f.menos) s.add(f.o);
    for (const r of this.reles) if (juntou(r.eNF) || juntou(r.eNA) || juntou(r.eBob)) s.add(r.o);
    for (const g of this.regras) if (g.fechadas.some(juntou)) s.add(g.o);
    return [...s];
  }

  /** Fios de uma rede (lista montada na 1ª consulta depois de cada compilação). */
  fiosDaRede(n) {
    if (!this._fiosPorRede) {
      this._fiosPorRede = new Array(this.N);
      for (const w of this.fios) if (w._rede >= 0) (this._fiosPorRede[w._rede] || (this._fiosPorRede[w._rede] = [])).push(w);
    }
    return this._fiosPorRede[n] || [];
  }

  /** Nós (junções) de uma rede, também sob demanda. */
  nosDaRede(n) {
    if (!this._nosPorRede) {
      this._nosPorRede = new Array(this.N);
      for (const o of this.nos) if (o._rede >= 0) (this._nosPorRede[o._rede] || (this._nosPorRede[o._rede] = [])).push(o);
    }
    return this._nosPorRede[n] || [];
  }
}

/** Tempo máximo (ms) que a simulação pode gastar por quadro: passando disso ela atrasa em relação ao relógio em vez de travar a tela. */
const MOTOR_ORCAMENTO_MS = 12;

/**
 * Objeto de cena invisível que roda o motor dentro do laço do app. O tempo real
 * decorrido vira passos de tamanho FIXO (SIMULATION_FIXED_DT, tools.js), então
 * o resultado da lógica não depende de quantos quadros por segundo a tela faz.
 */
class CircuitSimulator {
  constructor() {
    this._accumulator = 0; // tempo real (s) ainda não gasto em passos
    this.velocidadeReal = 1; // quantos segundos simulados saem por segundo de verdade (média)
    this.motor = new MotorCircuito();
  }

  update(dt, engine) {
    const motor = this.motor; engine._motorCircuito = motor; engine._simulador = this;
    // Pausado (HUD): sai sem gastar nem acumular tempo — ao despausar, continua de onde parou.
    if (window._simulationPaused) return;
    // Simulação desligada e tudo já em repouso (ou nunca ligada: relés de uma sessão salva ficam como foram salvos).
    if (!engine.simulationActive && !motor.ativo && !motor.movendo.length && !motor.girando) { this._accumulator = 0; return; }

    motor.conferirMudancasDeFora(engine);
    const ajuste = typeof appSettings !== 'undefined' ? appSettings : {};
    const sobDemanda = ajuste.simulationOnDemand !== false;
    if (sobDemanda && motor.assentado(engine)) {
      if (motor.ativo && motor.escopos.length) motor.amostrar(Math.min(dt, SIMULATION_MAX_ACCUMULATED_DT) * (window._simulationTimeScale > 0 ? window._simulationTimeScale : 1));
      this._accumulator = 0;
      window._simOnDemandSkipped = (window._simOnDemandSkipped || 0) + 1;
      return;
    }

    // Capacitor, indutor e gerador de onda pedem passos mais finos que os 1/60 s dos relés.
    const fino = motor.reativos && (motor.reativos.length || motor.variaveis) ? 4 : 1;
    const passo = SIMULATION_FIXED_DT / fino;
    const escala = window._simulationTimeScale > 0 ? window._simulationTimeScale : 1; // "Velocidade" (HUD)
    const folga = Math.max(1, escala);
    const teto = (ajuste.maxSubstepsPerFrame > 0 ? ajuste.maxSubstepsPerFrame : SIMULATION_MAX_SUBSTEPS_PER_FRAME) * folga * fino;
    this._accumulator = Math.min(this._accumulator + dt * escala, SIMULATION_MAX_ACCUMULATED_DT * folga);
    const inicio = performance.now(); let feitos = 0; let assentou = false;
    for (let n = 0; this._accumulator >= passo && n < teto; n++) {
      this._accumulator -= passo;
      motor.passo(passo, engine); feitos++;
      if (sobDemanda && motor.assentado(engine)) { this._accumulator = 0; assentou = true; break; }
      if (performance.now() - inicio > MOTOR_ORCAMENTO_MS) break;
    }
    // Velocidade que a máquina conseguiu de fato (o HUD avisa quando é menor que a pedida).
    if (dt > 0) this.velocidadeReal += ((assentou ? escala : feitos * passo / dt) - this.velocidadeReal) * 0.05;
  }

  /** Um passo avulso, fora do laço (autotestes, testarULA). */
  _stepOnce(dt, engine) { engine._motorCircuito = this.motor; return this.motor.passo(dt, engine); }

  render() {} // não desenha nada
}
