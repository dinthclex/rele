/**
 * component-toolbar-or.js
 *
 * Componente "Porta OU" (OR, duas entradas) — símbolo clássico (parte de
 * trás côncava, ponta na frente) entre duas entradas e uma saída. Mesma
 * ideia de montagem do "Porta E" (component-toolbar-and.js): 3 TERMINAIS via
 * editor + drawScript escrito à mão para o corpo curvo de verdade.
 *
 * Lógica: definition.gates ([{ type: 'or', inputs: ['t1','t2'], output:
 * 't3' }]) — saída alta quando PELO MENOS UMA entrada está em nível alto
 * (>= metade da tensão nominal, definition.workingVoltage). Mesmo mecanismo
 * de avaliação por quadro da Porta E (ver evaluateLogicGates, tools.js).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  id: 'component-1785900000001-or',
  name: 'Porta OU',
  width: 70,
  height: 50,
  kind: 'or',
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
    { id: 't1', x: -30, y: -12, role: 'in1' },
    { id: 't2', x: -30, y: 12, role: 'in2' },
    { id: 't3', x: 30, y: 0, role: 'out' },
  ],
  gates: [
    { type: 'or', inputs: ['t1', 't2'], output: 't3' },
  ],
  drawScript: `
    // Corpo: trás côncava (curva "para dentro"), topo/base curvos que se
    // encontram numa ponta na frente — aproximado com curvas quadráticas
    // (sem precisar de bezier cúbica).
    ctx.strokeStyle = '#e8a33d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-18, -15);
    // trás côncava: da ponta de cima da trás até a de baixo, "puxando" o
    // ponto de controle para a DIREITA (dentro do corpo), o que faz a curva
    // encurvar para dentro (côncava), não para fora.
    ctx.quadraticCurveTo(-10, 0, -18, 15);
    // base: da trás até a ponta da frente
    ctx.quadraticCurveTo(0, 15, 22, 0);
    // topo: da ponta da frente de volta até a trás
    ctx.quadraticCurveTo(0, -15, -18, -15);
    ctx.stroke();

    // fios "de chumbo": das duas entradas até o corpo, e do corpo até a saída
    ctx.beginPath();
    ctx.moveTo(-30, -12);
    ctx.lineTo(-14, -12);
    ctx.moveTo(-30, 12);
    ctx.lineTo(-14, 12);
    ctx.moveTo(22, 0);
    ctx.lineTo(30, 0);
    ctx.stroke();

    // terminais (bolinha preenchida + anel colorido)
    var pins = [
      { x: -30, y: -12 },
      { x: -30, y: 12 },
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
  __sourceFile: 'component-toolbar-or.js',
});
