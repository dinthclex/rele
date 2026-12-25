/**
 * component-toolbar-not.js
 *
 * Componente "Porta NÃO" (NOT, inversor, uma entrada) — símbolo clássico
 * (triângulo + bolinha "de inversão" na ponta) entre uma entrada e uma
 * saída. Mesma ideia de montagem do "Porta E"/"Porta OU": terminais via
 * editor + drawScript escrito à mão.
 *
 * Lógica: definition.gates ([{ type: 'not', inputs: ['t1'], output: 't2' }])
 * — saída INVERTIDA (alta quando a única entrada está em nível BAIXO, e
 * vice-versa). Mesmo mecanismo de avaliação por quadro da Porta E/OU (ver
 * evaluateLogicGates, tools.js).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  id: 'component-1785900000002-not',
  name: 'Porta NÃO',
  width: 70,
  height: 40,
  kind: 'not',
  workingVoltage: 5,
  boxes: [],
  lines: [],
  ellipses: [],
  texts: [],
  nodes: [],
  contacts: [],
  sources: [],
  timers: [],
  resistors: [],
  diodes: [],
  terminals: [
    { id: 't1', x: -30, y: 0, role: 'in' },
    { id: 't2', x: 30, y: 0, role: 'out' },
  ],
  gates: [
    { type: 'not', inputs: ['t1'], output: 't2' },
  ],
  drawScript: `
    // Triângulo (do fio de entrada até a bolinha de inversão) + bolinha.
    var triLeft = -18;
    var triRight = 12;
    var bubbleRadius = 3;
    var bubbleX = triRight + bubbleRadius;
    ctx.strokeStyle = '#e8a33d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(triLeft, -14);
    ctx.lineTo(triLeft, 14);
    ctx.lineTo(triRight, 0);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(bubbleX, 0, bubbleRadius, 0, Math.PI * 2);
    ctx.stroke();

    // fios "de chumbo": da entrada até o triângulo, e da bolinha até a saída
    ctx.beginPath();
    ctx.moveTo(-30, 0);
    ctx.lineTo(triLeft, 0);
    ctx.moveTo(bubbleX + bubbleRadius, 0);
    ctx.lineTo(30, 0);
    ctx.stroke();

    // terminais (bolinha preenchida + anel colorido)
    var pins = [
      { x: -30, y: 0 },
      { x: 30, y: 0 },
    ];
    pins.forEach(function (p) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1e1e';
      ctx.fill();
      ctx.strokeStyle = '#4caf50';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  `,
  __sourceFile: 'component-toolbar-not.js',
});
