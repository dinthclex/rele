/**
 * instrumentos.js — v0.192
 *
 * Instrumentos de medida e mais alguns componentes para o catálogo (botão
 * "Componentes"). Tudo aqui usa só o que o motor já oferece:
 *
 *   - Voltímetro (kind "voltmeter"): dois terminais, SEM ligação elétrica
 *     entre eles (impedância infinita — não altera o circuito). Mostra
 *     V(+) − V(−), lido das tensões que a simulação calculou para cada
 *     terminal (obj._netVoltages).
 *   - Amperímetro (kind "ammeter"): um resistor de 1 mΩ entre os dois
 *     terminais (queda desprezível — entra em série sem alterar o circuito).
 *     Mostra a corrente que o próprio solucionador nodal calculou para esse
 *     resistor (obj._resistorCurrent), positiva entrando pelo terminal "+".
 *   - Osciloscópio (kind "oscilloscope"): ponta de prova + referência, sem
 *     ligação elétrica entre elas. A tela tem OSCILOSCOPIO_COLUNAS colunas;
 *     cada uma guarda o menor e o maior valor daquele pedacinho de tempo
 *     SIMULADO (o motor amostra a cada passo — ver MotorCircuito._amostrar),
 *     então a onda sai certa em qualquer velocidade e nenhum pulso se perde.
 *     Tempo na tela: obj.scopeOverride.window (segundos; padrão 4).
 *   - Fusível, Potenciômetro, Resistor 220 Ω, Resistor 1 kΩ: resistores
 *     (kind "resistor") — o valor continua editável por duplo-clique na grade.
 *   - Chave (começa ligada): a chave de sempre, já nascendo fechada.
 *
 * instrumentosAtualizar(engine) é chamado uma vez por quadro (Engine._tick) e só
 * preenche a leitura de cada instrumento — não participa do cálculo do circuito.
 */

/** Colunas da tela do osciloscópio e segundos que ela mostra quando a pessoa não escolheu outro valor. */
const OSCILOSCOPIO_COLUNAS = 240;
const OSCILOSCOPIO_JANELA_S = 4;

window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];

(function () {
  const pinos = "\nvar pins = definition.terminals || [];\nfor (var i = 0; i < pins.length; i++) {\n  ctx.beginPath(); ctx.arc(pins[i].x, pins[i].y, 4, 0, Math.PI * 2);\n  ctx.fillStyle = '#1e1e1e'; ctx.fill();\n  ctx.strokeStyle = i === 0 ? '#ef5350' : '#90a4ae'; ctx.lineWidth = 1.8; ctx.stroke();\n}\n";

  // Mostrador comum do voltímetro e do amperímetro: caixa, letra do instrumento e a leitura com unidade.
  const mostrador = (letra, cor, unidade) => ""
    + "var s = opts.state || {};\n"
    + "var v = typeof s.reading === 'number' ? s.reading : null;\n"
    + "ctx.lineWidth = 1.5; ctx.strokeStyle = '" + cor + "';\n"
    + "ctx.beginPath(); ctx.moveTo(-35, 0); ctx.lineTo(-26, 0); ctx.moveTo(26, 0); ctx.lineTo(35, 0); ctx.stroke();\n"
    + "ctx.fillStyle = '#16181c'; ctx.fillRect(-26, -20, 52, 40); ctx.strokeRect(-26, -20, 52, 40);\n"
    + "ctx.textAlign = 'center'; ctx.textBaseline = 'middle';\n"
    + "ctx.fillStyle = '" + cor + "'; ctx.font = 'bold 10px sans-serif'; ctx.fillText('" + letra + "', 0, -11);\n"
    + "var txt = '--';\n"
    + "if (v !== null) {\n"
    + "  if (s.floating) { txt = 'flutuando'; }\n"
    + "  else {\n"
    + "    var a = Math.abs(v); var u = '" + unidade + "'; var x = v;\n"
    + "    if (a > 0 && a < 0.001) { x = v * 1e6; u = '\\u00b5" + unidade + "'; }\n"
    + "    else if (a > 0 && a < 1) { x = v * 1000; u = 'm" + unidade + "'; }\n"
    + "    var ax = Math.abs(x);\n"
    + "    txt = (ax >= 100 ? x.toFixed(0) : ax >= 10 ? x.toFixed(1) : x.toFixed(2)) + ' ' + u;\n"
    + "  }\n"
    + "}\n"
    + "ctx.fillStyle = '#e8f6ff'; ctx.font = 'bold 9px monospace'; ctx.fillText(txt, 0, 6);\n"
    + "ctx.fillStyle = '#ef5350'; ctx.font = 'bold 8px sans-serif'; ctx.fillText('+', -30, -9);\n"
    + pinos;

  const osciloscopio = ""
    + "var s = opts.state || {};\n"
    + "var on = s.onda;\n"
    + "ctx.fillStyle = '#16181c'; ctx.strokeStyle = '#8bc34a'; ctx.lineWidth = 1.5;\n"
    + "ctx.fillRect(-58, -46, 124, 92); ctx.strokeRect(-58, -46, 124, 92);\n"
    + "ctx.beginPath(); ctx.moveTo(-70, -20); ctx.lineTo(-58, -20); ctx.moveTo(-70, 20); ctx.lineTo(-58, 20); ctx.stroke();\n"
    + "var x0 = -52, x1 = 60, y0 = -34, y1 = 38, ym = (y0 + y1) / 2;\n"
    + "ctx.fillStyle = '#07140c'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);\n"
    + "ctx.strokeStyle = 'rgba(139,195,74,0.22)'; ctx.lineWidth = 0.5; ctx.beginPath();\n"
    + "for (var gx = 1; gx < 8; gx++) { var px = x0 + (x1 - x0) * gx / 8; ctx.moveTo(px, y0); ctx.lineTo(px, y1); }\n"
    + "for (var gy = 1; gy < 6; gy++) { var py = y0 + (y1 - y0) * gy / 6; ctx.moveTo(x0, py); ctx.lineTo(x1, py); }\n"
    + "ctx.stroke();\n"
    + "ctx.strokeStyle = 'rgba(139,195,74,0.55)'; ctx.beginPath(); ctx.moveTo(x0, ym); ctx.lineTo(x1, ym); ctx.stroke();\n"
    + "var esc = 1;\n"
    + "if (on) {\n"
    + "  // Escala vertical em degraus (1, 2, 5, 10, 20, 50...) para a onda não 'respirar' a cada amostra.\n"
    + "  var pico = 0; for (var q = 0; q < on.n; q++) pico = Math.max(pico, Math.abs(on.min[q]), Math.abs(on.max[q]));\n"
    + "  var deg = [1, 2, 5]; for (var e = 0; e < 12 && esc < pico - 1e-6; e++) esc = deg[e % 3] * Math.pow(10, Math.floor(e / 3));\n"
    + "  var cap = on.min.length, py = function (v) { return Math.max(y0, Math.min(y1, ym - (v / esc) * (y1 - y0) * 0.45)); };\n"
    + "  ctx.strokeStyle = '#b6ff5c'; ctx.lineWidth = 1.2; ctx.lineJoin = 'round'; ctx.beginPath();\n"
    + "  for (var k = 0, ant = 0; k < on.n; k++) {\n"
    + "    var i = (on.col - on.n + 1 + k + cap) % cap; var xx = x1 - (x1 - x0) * (on.n - 1 - k) / (cap - 1);\n"
    + "    var a = on.min[i], b = on.max[i]; if (Math.abs(b - ant) < Math.abs(a - ant)) { var t = a; a = b; b = t; }\n"
    + "    if (k === 0) ctx.moveTo(xx, py(a)); else ctx.lineTo(xx, py(a));\n"
    + "    if (a !== b) ctx.lineTo(xx, py(b)); ant = b;\n"
    + "  }\n"
    + "  ctx.stroke();\n"
    + "}\n"
    + "ctx.fillStyle = '#b6ff5c'; ctx.font = '7px monospace'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';\n"
    + "ctx.fillText('\\u00b1' + (esc >= 10 ? esc.toFixed(0) : esc.toFixed(1)) + ' V', x0, -40);\n"
    + "ctx.textAlign = 'right';\n"
    + "ctx.fillText(typeof s.reading === 'number' ? s.reading.toFixed(2) + ' V' : '--', x1, -40);\n"
    + "ctx.textAlign = 'center'; ctx.fillStyle = '#8bc34a';\n"
    + "ctx.fillText((on ? String(+on.janela.toPrecision(3)).replace('.', ',') : '--') + ' s na tela', (x0 + x1) / 2, 43);\n"
    + pinos;

  window.BUNDLED_COMPONENTS.push({
    id: 'component-1792000000001-voltimetro',
    name: 'Voltímetro',
    width: 70, height: 50, kind: 'voltmeter',
    boxes: [], lines: [],
    terminals: [{ id: 't1', x: -35, y: 0 }, { id: 't2', x: 35, y: 0 }],
    nodes: [], contacts: [], sources: [],
    drawScript: mostrador('V', '#7fd3f9', 'V'),
    __sourceFile: 'instrumentos.js',
  });

  window.BUNDLED_COMPONENTS.push({
    id: 'component-1792000000002-amperimetro',
    name: 'Amperímetro',
    width: 70, height: 50, kind: 'ammeter',
    boxes: [], lines: [],
    terminals: [{ id: 't1', x: -35, y: 0 }, { id: 't2', x: 35, y: 0 }],
    nodes: [], contacts: [], sources: [],
    resistors: [{ a: 't1', b: 't2', ohms: 0.001 }],
    drawScript: mostrador('A', '#ffb74d', 'A'),
    __sourceFile: 'instrumentos.js',
  });

  window.BUNDLED_COMPONENTS.push({
    id: 'component-1792000000003-osciloscopio',
    name: 'Osciloscópio',
    width: 140, height: 100, kind: 'oscilloscope',
    boxes: [], lines: [],
    terminals: [{ id: 't1', x: -70, y: -20 }, { id: 't2', x: -70, y: 20 }],
    nodes: [], contacts: [], sources: [],
    drawScript: osciloscopio,
    __sourceFile: 'instrumentos.js',
  });

  // Resistores com outro desenho/valor de fábrica.
  const cor = '#e8a33d';
  window.BUNDLED_COMPONENTS.push({
    id: 'component-1792000000004-fusivel',
    name: 'Fusível',
    width: 60, height: 20, kind: 'resistor',
    boxes: [{ x: -15, y: -6, width: 30, height: 12 }],
    lines: [{ id: 'fio', x1: -30, y1: 0, x2: 30, y2: 0, color: cor }],
    terminals: [{ id: 't1', x: -30, y: 0 }, { id: 't2', x: 30, y: 0 }],
    nodes: [], contacts: [], sources: [],
    resistors: [{ a: 't1', b: 't2', ohms: 0.1 }],
    __sourceFile: 'instrumentos.js',
  });

  const resistorBase = window.BUNDLED_COMPONENTS.find((c) => c && c.kind === 'resistor' && c.name === 'Resistor');
  if (resistorBase) {
    const variante = (id, name, ohms, extra) => window.BUNDLED_COMPONENTS.push({
      ...JSON.parse(JSON.stringify(resistorBase)),
      id, name,
      resistors: [{ a: 't1', b: 't2', ohms }],
      ...(extra || {}),
      __sourceFile: 'instrumentos.js',
    });
    variante('component-1792000000005-resistor220', 'Resistor 220 Ω', 220);
    variante('component-1792000000006-resistor1k', 'Resistor 1 kΩ', 1000);
    // Potenciômetro (como reostato de dois terminais): o zigue-zague do resistor com a seta de ajuste por cima.
    variante('component-1792000000007-potenciometro', 'Potenciômetro', 5000, {
      height: 30,
      lines: resistorBase.lines.concat([
        { id: 'seta', x1: -12, y1: 13, x2: 12, y2: -13, color: '#7fd3f9' },
        { id: 'seta-a', x1: 12, y1: -13, x2: 5, y2: -11, color: '#7fd3f9' },
        { id: 'seta-b', x1: 12, y1: -13, x2: 10, y2: -6, color: '#7fd3f9' },
      ]),
    });
  }

  const chaveBase = window.BUNDLED_COMPONENTS.find((c) => c && c.kind === 'switch' && c.name === 'Chave liga/desliga');
  if (chaveBase) {
    window.BUNDLED_COMPONENTS.push({
      ...JSON.parse(JSON.stringify(chaveBase)),
      id: 'component-1792000000008-chave-ligada',
      name: 'Chave (começa ligada)',
      defaultOn: true,
      __sourceFile: 'instrumentos.js',
    });
  }
})();

let _instrumentosCache = null;

/** Lista (em cache) dos instrumentos colocados na grade — refeita só quando a grade muda. */
function _instrumentosDaGrade(engine) {
  const versao = window._topologyEditVersion || 0;
  const c = _instrumentosCache;
  if (c && c.ref === engine.objects && c.tamanho === engine.objects.length && c.versao === versao) return c.lista;
  const lista = [];
  for (let i = 0; i < engine.objects.length; i++) {
    const o = engine.objects[i];
    const k = o && o.definition && o.definition.kind;
    if (k === 'voltmeter' || k === 'ammeter' || k === 'oscilloscope') lista.push(o);
  }
  _instrumentosCache = { ref: engine.objects, tamanho: engine.objects.length, versao, lista };
  return lista;
}

/** Diferença de tensão entre os dois terminais do instrumento: { v, flutuando } ou null se a simulação ainda não os calculou. */
function _instrumentoTensao(obj) {
  const nets = obj._netVoltages; const [ta, tb] = obj.definition.terminals || []; // os dois primeiros: um instrumento feito no editor pode ter outros ids
  if (!ta || !tb || !nets || typeof nets.has !== 'function' || !nets.has(ta.id) || !nets.has(tb.id)) return null;
  const flut = obj._netFloating && typeof obj._netFloating.has === 'function' && (obj._netFloating.has(ta.id) || obj._netFloating.has(tb.id));
  return { v: nets.get(ta.id) - nets.get(tb.id), flutuando: !!flut };
}

function instrumentosAtualizar(engine) {
  if (!engine || !Array.isArray(engine.objects)) return;
  if (window._simulationPaused && engine.simulationActive) return; // pausada: a leitura fica congelada
  let mudou = false;
  for (const obj of _instrumentosDaGrade(engine)) {
    const st = obj.logicState || (obj.logicState = {}); let leitura = null; let solto = false;
    if (engine.simulationActive) {
      if (obj.definition.kind === 'ammeter') { if (obj._resistorCurrent && typeof obj._resistorCurrent[0] === 'number') leitura = obj._resistorCurrent[0]; } else {
        const t = _instrumentoTensao(obj); if (t) { leitura = t.v; solto = t.flutuando; }
      }
    }
    if (st.reading !== leitura || st.floating !== solto) { st.reading = leitura; st.floating = solto; mudou = true; }
  }
  if (mudou && typeof engine.requestRender === 'function') engine.requestRender();
}
