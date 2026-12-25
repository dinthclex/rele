/**
 * component-toolbar-and.js
 *
 * Componente "Porta E" (AND, duas entradas) — símbolo clássico (corpo "D":
 * lado esquerdo reto, lado direito arredondado) entre duas entradas e uma
 * saída. Montado do mesmo jeito que o "Relé2 (ícone)": só os 3 TERMINAIS vêm
 * do editor "Criar componente" (ferramenta "Terminal") + a ferramenta
 * "Porta E" (2 cliques de entrada + 1 de saída — ver class GatePiece,
 * component-editor.js), e o desenho inteiro (corpo + fios + pinos) é um
 * drawScript escrito à mão, no painel "Script" (o corpo arredondado de
 * verdade — ctx.arc — não dá para fazer só com a ferramenta "Reta").
 *
 * Lógica: definition.gates ([{ type: 'and', inputs: ['t1','t2'], output:
 * 't3' }]) — o motor de simulação (evaluateLogicGates/computeCircuitNets,
 * tools.js) trata a saída como uma fonte de tensão fixa (0V ou o nível
 * lógico alto, definition.workingVoltage, 5V de fábrica), recalculada a cada
 * quadro: alta só quando AS DUAS entradas estão em nível alto (>= metade da
 * tensão nominal). Dá para colocar quantas portas "E" quiser na mesma grade
 * — cada uma com sua própria avaliação, independente das demais.
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  id: 'component-1785900000000-and',
  name: 'Porta E',
  width: 70,
  height: 50,
  kind: 'and',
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
    { type: 'and', inputs: ['t1', 't2'], output: 't3' },
  ],
  drawScript: `
    // Corpo "D": lado esquerdo reto (x=-18), lados de cima/baixo retos até
    // x=8, arredondado (arco de -90 a 90 graus) daí até x=23.
    var left = -18;
    var flatEnd = 8;
    var halfHeight = 15;
    var radius = 15;
    ctx.strokeStyle = '#e8a33d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, -halfHeight);
    ctx.lineTo(flatEnd, -halfHeight);
    ctx.arc(flatEnd, 0, radius, -Math.PI / 2, Math.PI / 2, false);
    ctx.lineTo(left, halfHeight);
    ctx.closePath();
    ctx.stroke();

    // fios "de chumbo": das duas entradas até o corpo, e do corpo até a saída
    ctx.beginPath();
    ctx.moveTo(-30, -12);
    ctx.lineTo(left, -12);
    ctx.moveTo(-30, 12);
    ctx.lineTo(left, 12);
    ctx.moveTo(flatEnd + radius, 0);
    ctx.lineTo(30, 0);
    ctx.stroke();

    // terminais (bolinha preenchida + anel colorido — mesmo padrão visual
    // dos outros componentes com drawScript próprio, ex.: Relé2).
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
  __sourceFile: 'component-toolbar-and.js',
});
