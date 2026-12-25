/**
 * interacao.js — v0.195
 *
 * Ler e mexer num componente sem abrir janela: é o que a mira do 3D usa para
 * mostrar as medidas do que está sendo apontado e para mudar o valor com a roda
 * do mouse, com a simulação rodando. (Acionar chaves e botões: ver
 * acionarComponente, tools.js.)
 */

/** 0.0034 A -> "3,4 mA"; 12 V -> "12 V". */
function medidaComUnidade(v, unidade) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return `— ${unidade}`;
  const a = Math.abs(v); const [f, p] = a === 0 ? [1, ''] : a >= 1e6 ? [1e-6, 'M'] : a >= 1e3 ? [1e-3, 'k'] : a >= 1 ? [1, ''] : a >= 1e-3 ? [1e3, 'm'] : a >= 1e-6 ? [1e6, 'µ'] : [1e9, 'n'];
  return `${String(+(v * f).toPrecision(3)).replace('.', ',')} ${p}${unidade}`;
}

/** Tensão num terminal (por papel ou id), ou null se está flutuando ou não calculada. */
function _tensaoNoTerminal(o, papel) {
  const t = (o.definition.terminals || []).find((x) => x.id === papel || x.role === papel); const v = o._netVoltages;
  return t && v && v.has(t.id) && !(o._netFloating && o._netFloating.has(t.id)) ? v.get(t.id) : null;
}

/** O que o componente está fazendo agora, em poucas palavras: [{ texto, forte }]. */
function lerComponente(o, engine) {
  const d = o.definition; const st = o.logicState || {}; const sim = !!engine.simulationActive; const out = []; const diz = (texto, forte) => out.push({ texto, forte: !!forte }); const i0 = o._resistorCurrent && o._resistorCurrent[0];
  const entre = (a, b) => { const x = _tensaoNoTerminal(o, a); const y = _tensaoNoTerminal(o, b); return x === null || y === null ? null : x - y; };
  if (d.kind === 'relay' || d.kind === 'impulse-relay') {
    const p = st.armProgress || 0; diz(p >= 1 ? 'armado: comum ligado no NA' : (p <= 0 ? 'em repouso: comum ligado no NF' : 'em movimento'), p >= 1);
    if (sim) { const v = entre('coilA', 'coilB'); diz(`bobina ${medidaComUnidade(v === null ? 0 : Math.abs(v), 'V')}${o._forcado ? ' · empurrado com o dedo' : ''}`); }
  } else if (d.kind === 'switch') diz(st.on ? 'ligada' : 'desligada', st.on);
  else if (d.kind === 'seletor' || d.kind === 'hex-display') diz(`valor ${(st.valor || 0).toString(16).toUpperCase()} (${st.valor || 0})`, true);
  else if (d.kind === 'led' || d.kind === 'lamp') { const c = (o._diodeCurrent && o._diodeCurrent[0]) || i0; const a = d.kind === 'lamp' ? 'a' : 'o'; diz(st.on ? `aces${a}` : `apagad${a}`, st.on); if (sim && c) diz(medidaComUnidade(Math.abs(c), 'A')); } else if (d.kind === 'resistor') {
    diz(medidaComUnidade(effectiveResistorOhms(o, 0, ((d.resistors || [])[0] || {}).ohms), 'Ω'), true); if (sim) { diz(`${medidaComUnidade(Math.abs(entre('t1', 't2') || 0), 'V')} · ${medidaComUnidade(Math.abs(i0 || 0), 'A')}`); }
  } else if ((d.capacitors || []).length || (d.inductors || []).length) {
    const c = (d.capacitors || []).length > 0; diz(medidaComUnidade(MotorCircuito.valorReativo(o, c ? 'C0' : 'L0', c ? d.capacitors[0].farads : d.inductors[0].henrys), c ? 'F' : 'H'), true); if (sim) diz(medidaComUnidade(entre('t1', 't2') || 0, 'V'));
  } else if (d.kind === 'motor' || d.kind === 'cam-motor') { diz(st.speed ? `girando: ${Math.abs(st.speed).toFixed(2).replace('.', ',')} volta/s` : 'parado', !!st.speed); if (sim) diz(medidaComUnidade(entre('motorA', 'motorB') || 0, 'V')); } else if (d.kind === 'vcc') diz(medidaComUnidade(d.workingVoltage || 5, 'V'), true);
  else if (d.kind === 'voltmeter' || d.kind === 'oscilloscope' || d.kind === 'ammeter') { if (typeof st.reading === 'number' || sim) diz(medidaComUnidade(st.reading, d.kind === 'ammeter' ? 'A' : 'V'), true); }
  else if ((d.sources || []).length) { diz(medidaComUnidade(MotorCircuito.tensaoDaFonte(o, d.sources[0]), 'V'), true); const p = o.sourceOverride; if (MotorCircuito.ondaDaFonte(o, d.sources[0]) !== 'dc') diz(medidaComUnidade(p && typeof p.freq === 'number' ? p.freq : d.sources[0].freq || 1, 'Hz')); } else if (d.kind === 'and' || d.kind === 'or' || d.kind === 'not') { const s = (d.gates || [])[0]; if (s) { const v = _tensaoNoTerminal(o, s.output); diz(`saída ${v && v > 0.3 ? 1 : 0}`, v && v > 0.3); } }
  return out;
}

/**
 * Os valores elétricos de um componente que a pessoa pode mudar. Uma lista só
 * para as duas janelas: a de UMA peça (duplo clique na grade) e a do modelo
 * ("Editar valores padrão", janela Componentes). Cada item tem:
 *   label; ok(v): que números servem; opcoes: lista fechada em vez de número;
 *   ler(o) e gravar(o, v): o valor da peça (null = voltar a seguir o modelo);
 *   lerModelo(d) e gravarModelo(d, v): o do modelo.
 */
function valoresEletricos(def) {
  const { kind } = def; const lista = []; const positivo = (v) => v > 0; const por = (item) => lista.push({ ok: positivo, ...item });
  const proprio = (onde, chave) => (o, v) => { const p = { ...(o[onde] || {}) }; if (v === null) delete p[chave]; else p[chave] = v; o[onde] = Object.keys(p).length ? p : null; };
  const naLista = (onde, i) => (o, v) => { const l = (o[onde] || []).slice(); l[i] = v; o[onde] = l.some((x) => typeof x === 'number') ? l : null; };

  const rele = kind === 'relay' || kind === 'impulse-relay'; const bobina = rele ? indiceDaBobina(def) : -1;
  if (rele) {
    por({
      label: `Resistência da bobina (Ω) — 0 é um fio${bobina < 0 ? '; vazio, só lê a tensão' : ''}`, ok: (v) => v >= 0, vazio: bobina < 0, ler: effectiveRelayCoilOhms, gravar: proprio('relayOverride', 'coilOhms'),
      lerModelo: (d) => effectiveRelayCoilOhms({ definition: d }), gravarModelo: (d, v) => { if (bobina >= 0 && v > 0) { d.resistors[bobina].ohms = v; delete d.relayCoilOhms; } else d.relayCoilOhms = v; },
    });
    por({ label: 'Tensão de trabalho (V) — arma com 80% dela', ler: (o) => effectiveRelayWorkingVoltage(o, o.definition.workingVoltage), gravar: proprio('relayOverride', 'workingVoltage'), lerModelo: (d) => effectiveRelayWorkingVoltage({}, d.workingVoltage), gravarModelo: (d, v) => { d.workingVoltage = v; } });
    por({ label: 'Tempo de ativação (ms)', ler: (o) => effectiveRelayActivationMs(o, o.definition.activationMs), gravar: proprio('relayOverride', 'activationMs'), lerModelo: (d) => effectiveRelayActivationMs({}, d.activationMs), gravarModelo: (d, v) => { d.activationMs = v; } });
  }

  const trabalho = { lamp: ['Tensão de trabalho (V) — acende com 90% dela', 12], led: ['Tensão de trabalho (V)', 2], motor: ['Tensão nominal (V)', 12], 'cam-motor': ['Tensão nominal (V)', 12] }[kind];
  if (trabalho) {
    const dentro = kind === 'led' && (def.diodes || []).length > 0; // LED: é também a queda do diodo de dentro
    por({
      label: trabalho[0], ler: (o) => tensaoDeTrabalho(o, trabalho[1]), gravar: (o, v) => { o.voltageOverride = v; if (dentro) naLista('diodeDropOverride', 0)(o, v); },
      lerModelo: (d) => tensaoDeTrabalho({ definition: d }, trabalho[1]), gravarModelo: (d, v) => { d.workingVoltage = v; if (dentro) d.diodes[0].dropVoltage = v; },
    });
  }
  if (kind === 'motor' || kind === 'cam-motor') por({ label: 'Velocidade na tensão nominal (voltas por segundo)', ler: (o) => (o.sourceOverride && typeof o.sourceOverride.freq === 'number' ? o.sourceOverride.freq : o.definition.turnsPerSecond || 1), gravar: proprio('sourceOverride', 'freq'), lerModelo: (d) => d.turnsPerSecond || 1, gravarModelo: (d, v) => { d.turnsPerSecond = v; } });
  if (kind === 'oscilloscope') por({ label: 'Tempo na tela (s)', ler: (o) => (o.scopeOverride && o.scopeOverride.window) || OSCILOSCOPIO_JANELA_S, gravar: proprio('scopeOverride', 'window') });

  if ((def.sources || []).length === 1) {
    const s = (d) => d.sources[0]; const ondas = [['dc', 'Contínua (DC)'], ['seno', 'Senoidal (AC)'], ['quadrada', 'Quadrada (0 a V)'], ['triangular', 'Triangular']].map(([value, label]) => ({ value, label }));
    por({ label: 'Tensão (V) — a de pico, se não for contínua', ok: Number.isFinite, ler: (o) => MotorCircuito.tensaoDaFonte(o, s(o.definition)), gravar: proprio('sourceOverride', 'voltage'), lerModelo: (d) => s(d).voltage || 0, gravarModelo: (d, v) => { s(d).voltage = v; } });
    por({ nome: 'onda', label: 'Forma de onda', opcoes: ondas, ler: (o) => MotorCircuito.ondaDaFonte(o, s(o.definition)), gravar: (o, v) => proprio('sourceOverride', 'wave')(o, v === MotorCircuito.ondaDaFonte({}, s(o.definition)) ? null : v), lerModelo: (d) => MotorCircuito.ondaDaFonte({}, s(d)), gravarModelo: (d, v) => { s(d).wave = v; s(d).type = v === 'dc' ? 'dc' : 'ac'; } });
    por({ label: 'Frequência (Hz)', exceto: ['onda', 'dc'], ler: (o) => (o.sourceOverride && typeof o.sourceOverride.freq === 'number' ? o.sourceOverride.freq : s(o.definition).freq || 1), gravar: proprio('sourceOverride', 'freq'), lerModelo: (d) => s(d).freq || 1, gravarModelo: (d, v) => { s(d).freq = v; } });
  }

  // As peças de dentro: num componente feito no editor podem ser várias, cada uma com o seu nome.
  const pecas = (campo, nome, valor, ler, gravar, ok = positivo) => (def[campo] || []).forEach((p, i) => {
    if (campo === 'resistors' && i === bobina) return;
    const [oque, unidade] = nome; por({ label: `${oque}${def[campo].length > 1 ? ` ${p.name || p.id || i + 1}` : ''} (${unidade})`, ok, ler: (o) => ler(o, i, o.definition[campo][i][valor]), gravar: gravar(i), lerModelo: (d) => ler({}, i, d[campo][i][valor]), gravarModelo: (d, v) => { d[campo][i][valor] = v; } });
  });
  pecas('resistors', ['Resistência', 'Ω'], 'ohms', effectiveResistorOhms, (i) => naLista('resistorOhmsOverride', i));
  pecas('capacitors', ['Capacitância', 'F'], 'farads', (o, i, fab) => MotorCircuito.valorReativo(o, `C${i}`, fab), (i) => proprio('reactiveOverride', `C${i}`));
  pecas('inductors', ['Indutância', 'H'], 'henrys', (o, i, fab) => MotorCircuito.valorReativo(o, `L${i}`, fab), (i) => proprio('reactiveOverride', `L${i}`));
  if (kind !== 'led' && kind !== 'led-display') pecas('diodes', ['Queda de tensão do diodo', 'V'], 'dropVoltage', effectiveDiodeDrop, (i) => naLista('diodeDropOverride', i), (v) => v >= 0);
  return lista;
}

/**
 * Campos de formulário (showFormDialog) para os itens de valoresEletricos.
 * "ler(item)" dá o valor mostrado; "apagar" diz se um campo pode ficar vazio.
 * Devolve { fields, mudou(resultado) }, este com os [item, valor] que a pessoa
 * mudou (valor null = campo apagado).
 */
function camposDosValores(itens, ler, apagar) {
  const chaves = {}; const linhas = itens.map((item, i) => { const key = `v${i}`; if (item.nome) chaves[item.nome] = key; return { item, key, antes: item.opcoes ? ler(item) : escreverMedida(ler(item)) }; });
  const fields = linhas.map(({ item, key, antes }) => (item.opcoes ? { key, type: 'select', label: item.label, value: antes, options: item.opcoes } : {
    key, type: 'text', label: item.label, value: antes, disabledWhen: item.exceto ? { key: chaves[item.exceto[0]], equals: item.exceto[1] } : null,
    valida: (t) => (t.trim() ? (item.ok(lerMedida(t)) ? null : 'Valor inválido. Exemplos: 470 · 4k7 · 2,5 · 100u') : (apagar || item.vazio ? null : 'Falta o valor.')),
  }));
  return { fields, mudou: (r) => linhas.filter(({ key, antes }) => r[key] !== antes).map(({ item, key }) => [item, item.opcoes ? r[key] : (r[key].trim() ? lerMedida(r[key]) : null)]) };
}

/** Próximo valor da série 1 – 2 – 5 (ou 1,0 1,2 1,5 … se "fina"). */
function _proximoValor(v, passo, fina) {
  const serie = fina ? [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2] : [1, 2, 5]; const e = Math.floor(Math.log10(v) + 1e-9); const m = v / 10 ** e;
  let i = 0; for (let k = 0; k < serie.length; k++) if (serie[k] <= m * 1.0001) i = k;
  i += passo; const r = serie[((i % serie.length) + serie.length) % serie.length] * 10 ** (e + Math.floor(i / serie.length));
  return +r.toPrecision(6);
}

let _ajusteAnterior = { o: null, t: 0 };

/** Muda o valor principal do componente um degrau (passo = +1 ou −1). Devolve o texto do novo valor, ou null se não há o que ajustar. Dá para desfazer. */
function ajustarComponente(o, engine, passo) {
  const d = o.definition; const { kind } = d; const fonte = (d.sources || [])[0];
  const pode = (kind === 'resistor' && (d.resistors || []).length) || kind === 'vcc' || kind === 'seletor' || kind === 'motor' || kind === 'cam-motor' || kind === 'oscilloscope' || fonte || (d.capacitors || []).length || (d.inductors || []).length;
  if (!pode) return null;
  const agora = performance.now(); if ((_ajusteAnterior.o !== o || agora - _ajusteAnterior.t > 1500) && kind !== 'seletor' && typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Valor ajustado');
  _ajusteAnterior = { o, t: agora }; let texto = null; const freio = (v, a, b) => +Math.min(b, Math.max(a, v)).toFixed(3);
  if (kind === 'seletor') { acionarComponente(o, engine, passo > 0 ? -1 : 1); texto = `valor ${(o.logicState.valor || 0).toString(16).toUpperCase()}`; } else if (kind === 'resistor') {
    const v = _proximoValor(effectiveResistorOhms(o, 0, d.resistors[0].ohms) || 1, passo, true); const l = Array.isArray(o.resistorOhmsOverride) ? o.resistorOhmsOverride.slice() : []; l[0] = Math.min(1e7, Math.max(0.1, v)); o.resistorOhmsOverride = l; texto = medidaComUnidade(l[0], 'Ω');
  } else if (kind === 'vcc') { // o Vcc é um só no projeto inteiro
    const v = freio((d.workingVoltage || 5) + passo * 0.5, 0.5, 48); for (const x of engine.objects) if (x instanceof CustomComponentObject && x.definition.kind === 'vcc') x.definition.workingVoltage = v; if (typeof componentCatalogById !== 'undefined' && componentCatalogById.get(d.id)) componentCatalogById.get(d.id).workingVoltage = v; texto = medidaComUnidade(v, 'V');
  } else if (kind === 'motor' || kind === 'cam-motor') { const p = o.sourceOverride || {}; const f = freio((typeof p.freq === 'number' ? p.freq : d.turnsPerSecond || 1) + passo * 0.05, 0.05, 10); o.sourceOverride = { ...p, freq: f }; texto = `${String(f).replace('.', ',')} volta/s na tensão nominal`; } else if (kind === 'oscilloscope') { const w = _proximoValor((o.scopeOverride && o.scopeOverride.window) || OSCILOSCOPIO_JANELA_S, passo, false); o.scopeOverride = { window: Math.min(100, Math.max(0.05, w)) }; texto = `${String(o.scopeOverride.window).replace('.', ',')} s na tela`; } else if (fonte) { const p = o.sourceOverride || {}; const v = freio(MotorCircuito.tensaoDaFonte(o, fonte) + passo * 0.5, -48, 48); o.sourceOverride = { ...p, voltage: v }; texto = medidaComUnidade(v, 'V'); } else {
    const c = (d.capacitors || []).length > 0; const k = c ? 'C0' : 'L0'; const v = Math.min(c ? 1 : 1000, Math.max(1e-9, _proximoValor(MotorCircuito.valorReativo(o, k, c ? d.capacitors[0].farads : d.inductors[0].henrys), passo, true))); o.reactiveOverride = { ...(o.reactiveOverride || {}), [k]: v }; texto = medidaComUnidade(v, c ? 'F' : 'H');
  }
  engine._simDirty = true; if (typeof engine.requestRender === 'function') engine.requestRender();
  return texto;
}

/** Empurra (ou solta) a haste de um relé com o dedo: enquanto empurrado, ele fica armado mesmo sem corrente na bobina. */
function empurrarRele(o, engine, sim) { if (!!o._forcado === !!sim) return; o._forcado = !!sim; engine._simDirty = true; }
