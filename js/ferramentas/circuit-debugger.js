/**
 * circuit-debugger.js — v0.195
 *
 * "Depurador de circuito" (botão DBGC): explica em português por que um relé não
 * arma, um LED não acende etc. Só lê o que o motor de simulação já calculou
 * (motor-simulacao.js) e usa os mesmos limites dele, então o que diz aqui é o que
 * a simulação fez. A resposta a perguntas é por palavra-chave ("relé", "LED"…).
 *
 * Módulo isolado: se falhar, o resto do app continua funcionando.
 */

/** Tensão (V) de um terminal pelo papel ou id; null se ele não existe. */
function _debugTensao(obj, papel) {
  const t = resolveTerminal(obj.definition, papel);
  return t && obj._netVoltages ? obj._netVoltages.get(t.id) || 0 : null;
}

/** O terminal não chega a nenhuma fonte, Vcc ou GND? */
function _debugSolto(obj, papel) {
  const t = resolveTerminal(obj.definition, papel);
  return !!(t && obj._netFloating && obj._netFloating.has(t.id));
}

/** Diagnóstico de um componente: { obj, label, lines, problema } — "problema" é o que a varredura automática mostra. */
function diagnoseComponent(engine, obj) {
  const { kind } = obj.definition; const lines = []; const d = { obj, label: obj.displayLabel(engine) || obj.definition.name, lines, problema: false };
  const V = (v) => medidaComUnidade(v, 'V'); const ruim = (texto) => { d.problema = true; lines.push(texto); };
  if (!engine.simulationActive) { lines.push('A simulação está parada: ligue-a para ver o diagnóstico.'); return d; }
  const agora = lerComponente(obj, engine).map((x) => x.texto).join(' · '); if (agora) lines.push(`Agora: ${agora}.`);
  const dif = (a, b) => { const x = _debugTensao(obj, a); const y = _debugTensao(obj, b); return x === null || y === null ? null : x - y; };

  if (kind === 'relay' || kind === 'impulse-relay') {
    const nominal = effectiveRelayWorkingVoltage(obj, obj.definition.workingVoltage); const pega = nominal * RELAY_PICKUP_RATIO; const v = Math.abs(dif('coilA', 'coilB') || 0); const armado = (obj.logicState && obj.logicState.armProgress) >= 1;
    if (dif('coilA', 'coilB') === null) ruim('Este relé não tem terminais com o papel coilA e coilB: não há como saber a tensão da bobina.');
    else if (_debugSolto(obj, 'coilA') && _debugSolto(obj, 'coilB')) lines.push('A bobina não está ligada a nada: falta um caminho de uma fonte (ou do Vcc) até ela e dela até o GND.');
    else if ((obj.definition.logicRules || []).length || obj.definition.logicScript) lines.push(`Bobina com ${V(v)}. Este relé arma pelas regras escritas no editor de componentes, não pela tensão de trabalho.`);
    else if (!armado && v > 0.05 && v < pega) ruim(`A bobina recebe só ${V(v)} e este relé arma a partir de ${V(pega)} (80% da tensão de trabalho, ${V(nominal)}). Veja se há um resistor ou outra bobina em série roubando tensão, ou mude a tensão de trabalho (dois cliques no relé).`);
    else if (!armado && v >= pega) lines.push('A tensão já basta: a haste está a caminho.');
    else if (!armado) lines.push('Sem tensão na bobina: é o estado de repouso.');
    if (armado && kind === 'relay' && v < pega && v > 0.05) lines.push(`Ele se mantém armado com ${V(v)}: depois de armar, só solta abaixo de ${V(nominal * RELAY_HOLD_RATIO)}.`);
  } else if (kind === 'led') {
    const v = dif('anode', 'cathode'); const precisa = tensaoDeTrabalho(obj, 2); const aceso = !!(obj.logicState && obj.logicState.on); const i = Math.abs((obj._diodeCurrent && obj._diodeCurrent[0]) || 0);
    if (v === null) ruim('Este LED não tem terminais com o papel anode e cathode.');
    else if (aceso && i > 0.05) ruim(`Passam ${medidaComUnidade(i, 'A')} por ele. Um LED de verdade queimaria (o normal é até 20 mA): ponha um resistor em série.`);
    else if (!aceso && v < -0.5) ruim(`A tensão está ao contrário (${V(v)}): o cátodo está mais positivo que o ânodo. Vire o LED ou a fonte.`);
    else if (!aceso && v > 0.05) ruim(`Chegam só ${V(v)} e ele precisa de ${V(precisa)} para acender. Diminua o resistor em série ou aumente a tensão.`);
  } else if (kind === 'lamp') {
    const v = Math.abs(dif('a', 'b') || 0); const precisa = tensaoDeTrabalho(obj, 12) * MOTOR_LAMPADA_FRACAO;
    if (v > 0.05 && v < precisa) ruim(`Chegam só ${V(v)} e ela acende a partir de ${V(precisa)}. Aumente a tensão, ou diminua a tensão de trabalho dela (dois cliques).`);
  } else if (kind === 'motor' || kind === 'cam-motor') {
    const v = Math.abs(dif('motorA', 'motorB') || 0); if (v > 0.05) lines.push(`Gira a ${Math.round((v / tensaoDeTrabalho(obj, 12)) * 100)}% da velocidade nominal, a mesma proporção da tensão.`);
  } else if (kind === 'switch') lines.push(obj.logicState && obj.logicState.on ? 'Fechada: deixa passar a corrente.' : 'Aberta: funciona como um fio cortado.');
  if (lines.length < 2) (obj.definition.terminals || []).forEach((t) => lines.push(`${terminalDisplayLabel(obj, t.id)}: ${_debugSolto(obj, t.id) ? 'solto (não chega a nenhuma fonte)' : V(_debugTensao(obj, t.id))}`));
  return d;
}

/** Procura problemas na grade inteira. Devolve uma lista de diagnósticos. */
function scanCircuitForAnomalies(engine) {
  if (!engine || !engine.simulationActive) return [];
  const achados = []; const motor = engine._motorCircuito;
  if (motor && motor.emCurtoCircuito()) {
    const quem = motor.culpadosDoCurto();
    achados.push({ obj: quem[0] || null, label: 'Curto-circuito', problema: true, lines: [`Um ponto com tensão está ligado direto a outro com tensão diferente (por exemplo, Vcc no GND), sem nenhuma carga no caminho.${quem.length ? ` Passa por: ${quem.slice(0, 8).map((o) => o.displayLabel(engine)).join(', ')}${quem.length > 8 ? '…' : ''}.` : ' O contato é feito só por fios.'}`] });
  }
  for (const o of engine.objects) {
    if (!(o instanceof CustomComponentObject) || !['relay', 'impulse-relay', 'led', 'lamp'].includes(o.definition.kind)) continue;
    const d = diagnoseComponent(engine, o); if (d.problema) achados.push(d);
  }
  return achados;
}

const _DEBUGGER_KEYWORDS = [
  { re: /rel[eé]/i, kinds: ['relay', 'impulse-relay'] },
  { re: /\bleds?\b/i, kinds: ['led'] },
  { re: /l[âa]mpada/i, kinds: ['lamp'] },
  { re: /chave|interruptor|bot[ãa]o/i, kinds: ['switch', 'seletor'] },
  { re: /diodo/i, kinds: ['diodo'] },
  { re: /resist/i, kinds: ['resistor'] },
  { re: /capacitor/i, kinds: ['capacitor'] },
  { re: /indutor|bobina/i, kinds: ['indutor'] },
  { re: /motor/i, kinds: ['motor', 'cam-motor'] },
  { re: /porta/i, kinds: ['and', 'or', 'not'] },
];

/** Responde uma pergunta: diagnostica a peça selecionada, se for do tipo citado (ou se nenhum tipo foi citado); senão, todas desse tipo. null = não entendeu. */
function answerCircuitQuestion(engine, question, selectedObject) {
  const tipos = new Set(_DEBUGGER_KEYWORDS.filter(({ re }) => re.test(question)).flatMap(({ kinds }) => kinds));
  if (selectedObject && (!tipos.size || tipos.has(selectedObject.definition.kind))) return [diagnoseComponent(engine, selectedObject)];
  if (!tipos.size) return null;
  return engine.objects.filter((o) => o instanceof CustomComponentObject && tipos.has(o.definition.kind)).map((o) => diagnoseComponent(engine, o)).sort((a, b) => (b.problema ? 1 : 0) - (a.problema ? 1 : 0));
}

/** Botão DBGC, na mesma barra do HUD/minimapa. */
function initCircuitDebuggerIconButton(engine) {
  const bar = document.getElementById('panel-icon-bar'); if (!bar) return;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'panel-icon-btn'; btn.title = 'Depurador de circuito'; btn.textContent = 'DBGC';
  btn.addEventListener('click', () => openCircuitDebuggerDialog(engine));
  bar.appendChild(btn);
}

/** Quantos diagnósticos a janela mostra de uma vez (um projeto pode ter milhares de relés). */
const DEPURADOR_MAX = 40;

/** Abre a janela do depurador de circuito. */
function openCircuitDebuggerDialog(engine) {
  const el = (tag, classe, texto) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texto) e.textContent = texto; return e; };
  const overlay = el('div', 'choice-dialog-overlay'); const panel = el('div', 'choice-dialog-panel circuit-debugger-panel'); overlay.appendChild(panel);
  panel.appendChild(el('div', 'choice-dialog-title', 'Depurador de circuito'));
  panel.appendChild(el('div', 'choice-dialog-message', 'Pergunte sobre um tipo de peça ("por que o relé não arma?") ou selecione uma peça na grade antes de abrir. Clique no nome de um resultado para ir até ele.'));

  const linha = el('div', 'circuit-debugger-ask-row'); const campo = el('input', 'circuit-debugger-ask-input'); campo.type = 'text'; campo.placeholder = 'Ex.: por que o LED não acende?';
  const perguntar = el('button', 'choice-dialog-btn primary', 'Perguntar'); perguntar.type = 'button'; linha.append(campo, perguntar); panel.appendChild(linha);
  const respostas = el('div', 'circuit-debugger-results'); panel.appendChild(respostas);

  const fechar = () => { overlay.remove(); document.removeEventListener('keydown', tecla); }; const tecla = (e) => { if (e.key === 'Escape') fechar(); };
  const irAte = (obj) => {
    const c = engine.camera; c.x = engine.canvas.width / 2 - obj.x * c.scale; c.y = engine.canvas.height / 2 - obj.y * c.scale;
    setMultiSelection(engine, [obj]); if (typeof engine.requestRender === 'function') engine.requestRender(); fechar();
  };
  const mostrar = (onde, lista, vazio) => {
    onde.textContent = ''; if (!lista.length) { onde.appendChild(el('p', 'circuit-debugger-vazio', vazio)); return; }
    lista.slice(0, DEPURADOR_MAX).forEach((d) => {
      const bloco = el('div', `circuit-debugger-block${d.problema ? ' problema' : ''}`); const nome = el(d.obj ? 'button' : 'div', 'circuit-debugger-block-title', d.label); if (d.obj) { nome.type = 'button'; nome.title = 'Ir até ele na grade'; nome.addEventListener('click', () => irAte(d.obj)); }
      const ul = el('ul'); d.lines.forEach((t) => ul.appendChild(el('li', '', t))); bloco.append(nome, ul); onde.appendChild(bloco);
    });
    if (lista.length > DEPURADOR_MAX) onde.appendChild(el('p', 'circuit-debugger-vazio', `… e mais ${lista.length - DEPURADOR_MAX}.`));
  };

  const selecao = multiSelectionArray(engine).filter((o) => o instanceof CustomComponentObject); const selecionado = selecao.length === 1 ? selecao[0] : null;
  const responder = () => {
    const q = campo.value.trim(); if (!q) return; const lista = answerCircuitQuestion(engine, q, selecionado);
    mostrar(respostas, lista || [], lista ? 'Não há nenhuma peça desse tipo na grade.' : 'Não entendi de que tipo de peça você está falando. Cite "relé", "LED", "lâmpada", "chave", "diodo", "resistor", "capacitor", "motor" ou "porta".');
  };
  perguntar.addEventListener('click', responder); campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') responder(); });
  if (selecionado) mostrar(respostas, [diagnoseComponent(engine, selecionado)], '');

  const auto = el('div', 'circuit-debugger-auto-section'); auto.appendChild(el('div', 'circuit-debugger-auto-title', 'Problemas encontrados na grade')); const achados = el('div'); auto.appendChild(achados); panel.appendChild(auto);
  mostrar(achados, scanCircuitForAnomalies(engine), engine.simulationActive ? 'Nenhum.' : 'A simulação está parada: ligue-a e abra esta janela de novo.');

  const botoes = el('div', 'choice-dialog-buttons'); const fecha = el('button', 'choice-dialog-btn', 'Fechar'); fecha.type = 'button'; fecha.addEventListener('click', fechar); botoes.appendChild(fecha); panel.appendChild(botoes);
  document.addEventListener('keydown', tecla); overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) fechar(); });
  document.body.appendChild(overlay); campo.focus();
}
