/**
 * component-toolbar-rel2.js
 *
 * Componente "Relé2 (ícone)" — mesma função elétrica do "Relé (ícone)"
 * (component-toolbar-reli.js), mais fiel ao desenho original do usuário:
 *   1. A haste PARTE do centro do terminal comum, e o pino do comum é
 *      desenhado por CIMA dela (ordem: haste primeiro, pino do comum por
 *      último) — dá a impressão de o contato comum estar "em cima" da
 *      haste, como no desenho.
 *   2. A haste é maior que a distância até a lateral interna de NF/NA: ela
 *      ULTRAPASSA esse ponto (indo de baixo para cima, como quem atravessa
 *      o terminal), continuando um pouco além na mesma direção, em vez de
 *      parar bem em cima dele. A referência de encosto continua sendo a
 *      lateral INTERNA (lado direito do NF, lado esquerdo do NA, voltado
 *      para o centro) — nunca a externa, nunca o centro do terminal.
 *   3. O contato comum fica só um pouco ABAIXO dos contatos da bobina (não
 *      muito afastado, como numa versão anterior).
 *   4. Sem contorno claro/vazado nenhum em volta de NF/NA — só a bolinha
 *      preenchida de sempre (mesmo padrão visual dos outros terminais).
 *   5. Bobina em 3 "meios-círculos" (elipses) emendados direto um no outro,
 *      em vez de um zigue-zague de picos angulosos — cor um pouco
 *      destacada (bronze), em vez do cinza neutro de antes.
 *   6. A distância entre os terminais da bobina continua bem menor que a
 *      distância entre NF e NA (vão de cima bem mais largo que o de baixo).
 *
 * Montado do mesmo jeito que o "Relé (ícone)" e a Lâmpada: só os 5
 * TERMINAIS vêm do editor "Criar componente" (ferramenta "Terminal"); o
 * desenho inteiro é um drawScript escrito à mão, no painel "Script".
 *
 * kind: "relay" + workingVoltage: 12, sem "logicRules" (cai no limiar
 * legado: bobina >= tensão de trabalho liga comum-NA, senão comum-NF) —
 * mesmo mecanismo do "Relé" original, é o que popula opts.state.armProgress
 * (0 = NF, 1 = NA, com o trecho intermediário = haste em trânsito) lido no
 * drawScript abaixo.
 *
 * Para usar: salve este arquivo na mesma pasta do index.html e adicione,
 * em index.html (antes de main.js), a linha:
 *   <script src="component-toolbar-rel2.js"></script>
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  id: 'component-1785700000010-rel2',
  name: 'Relé2 (ícone)',
  width: 100,
  height: 124,
  kind: 'relay',
  workingVoltage: 12,
  resistors: [
    { a: 'coilA', b: 'coilB', ohms: 350 },
  ],
  boxes: [],
  lines: [],
  ellipses: [],
  texts: [],
  nodes: [],
  contacts: [],
  sources: [],
  timers: [],
  terminals: [
    { id: 't1', x: -35, y: -45, role: 'nf' },
    { id: 't2', x: 35, y: -45, role: 'na' },
    { id: 't3', x: -18, y: 45, role: 'coilA' },
    { id: 't4', x: 0, y: 52, role: 'common' },
    { id: 't5', x: 18, y: 45, role: 'coilB' },
  ],
  drawScript: `
    // Posições fixas (vão de cima, NF/NA, bem mais largo que o vão de
    // baixo, dos dois contatos da bobina; comum um pouco abaixo deles).
    var nf = { x: -35, y: -45 };
    var na = { x: 35, y: -45 };
    var coilA = { x: -18, y: 45 };
    var coilB = { x: 18, y: 45 };
    var common = { x: 0, y: 52 };

    // bobina: 3 "meios-círculos" (elipses) emendados direto um no outro —
    // cada um começa exatamente onde o anterior termina, sem trecho reto
    // entre eles — ligada aos dois contatos dela por um fio curto. Cor um
    // pouco destacada (bronze), em vez do cinza-escuro neutro de antes.
    var baseY = 38;
    var humpCount = 3;
    var humpWidth = (coilB.x - coilA.x) / humpCount;
    var humpRadius = humpWidth / 2;
    ctx.strokeStyle = '#9c7a3c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(coilA.x, coilA.y);
    ctx.lineTo(coilA.x, baseY);
    for (var i = 0; i < humpCount; i++) {
      var centerX = coilA.x + humpWidth * (i + 0.5);
      ctx.ellipse(centerX, baseY, humpRadius, humpRadius * 1.3, 0, Math.PI, Math.PI * 2, false);
    }
    ctx.lineTo(coilB.x, coilB.y);
    ctx.stroke();

    // haste (contato móvel): parte do CENTRO do comum, indo de baixo para
    // cima — a referência de encosto é a lateral INTERNA dos terminais
    // (lado direito do NF, lado esquerdo do NA, voltado para o centro), mas
    // a haste é maior que essa referência: ela ULTRAPASSA esse ponto,
    // continuando um pouco além na mesma direção (como se atravessasse o
    // terminal de baixo para cima), em vez de parar bem em cima dele.
    var contactRadius = 5;
    var overshoot = 10;
    var progress = (opts.state && opts.state.armProgress) || 0;
    var refX = (nf.x + contactRadius) + ((na.x - contactRadius) - (nf.x + contactRadius)) * progress;
    var refY = nf.y;
    var dx = refX - common.x;
    var dy = refY - common.y;
    var dist = Math.sqrt(dx * dx + dy * dy) || 1;
    var tipX = refX + (dx / dist) * overshoot;
    var tipY = refY + (dy / dist) * overshoot;
    ctx.strokeStyle = '#e53935';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(common.x, common.y);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // terminais (bolinha preenchida + anel colorido, sem nenhum contorno
    // claro/vazado extra) — desenhados por ÚLTIMO, por cima de tudo: o
    // pino do comum fica visualmente "em cima" da haste, como no desenho.
    var pins = [
      { p: nf, color: '#4caf50' },
      { p: na, color: '#4caf50' },
      { p: coilA, color: '#4fc3f7' },
      { p: coilB, color: '#4fc3f7' },
      { p: common, color: '#4caf50' },
    ];
    pins.forEach(function (item) {
      ctx.beginPath();
      ctx.arc(item.p.x, item.p.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1e1e';
      ctx.fill();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  `,
  __sourceFile: 'component-toolbar-rel2.js',
});
