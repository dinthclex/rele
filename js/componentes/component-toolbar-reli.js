/**
 * component-toolbar-reli.js
 *
 * Componente "Relé (ícone)" — mesma função elétrica do "Relé" e do "Relé
 * (reconstruído)" (bobina + comum/NF/NA), só que com a representação visual
 * pedida pelo usuário: um ícone pequeno e esquemático (haste azul na
 * diagonal = contato móvel, "onda" preta = bobina), em vez da caixa grande
 * com haste animada dentro de um retângulo. Layout (seguindo as proporções
 * do desenho): NF em cima à esquerda, NA em cima à direita, um contato da
 * bobina embaixo à esquerda, comum embaixo no meio, o outro contato da
 * bobina embaixo à direita.
 *
 * Montado como a Lâmpada (component-toolbar-lamp.js): só os 5 TERMINAIS vêm
 * do editor "Criar componente" (ferramenta "Terminal", um em cada canto/
 * posição); o desenho inteiro (haste, bobina, contatos) é um drawScript
 * escrito à mão, no painel "Script" do editor — ainda "passa" pelo editor,
 * só que a peça de desenho em si é código em vez de retas/caixas prontas.
 *
 * kind: "relay" + workingVoltage: 12 (mesmo mecanismo do "Relé" original,
 * component-toolbar-rele.js): sem "logicRules" nenhuma, cai no limiar
 * legado (diferença de tensão na bobina >= workingVoltage liga comum-NA,
 * senão comum-NF) — é o que popula opts.state.armProgress (haste em
 * trânsito, 0 = NF, 1 = NA) e opts.state.energized, lidos abaixo no
 * drawScript para desenhar a haste na posição certa e detectar o estado.
 * "resistors" (coilA-coilB): evita curto-circuito entre os dois lados da
 * bobina, igual aos demais relés.
 *
 * Para usar: salve este arquivo na mesma pasta do index.html e adicione,
 * em index.html (antes de main.js), a linha:
 *   <script src="component-toolbar-reli.js"></script>
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  id: 'component-1785700000000-reli',
  name: 'Relé (ícone)',
  width: 90,
  height: 110,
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
    { id: 't1', x: -30, y: -45, role: 'nf' },
    { id: 't2', x: 30, y: -45, role: 'na' },
    { id: 't3', x: -30, y: 45, role: 'coilA' },
    { id: 't4', x: 0, y: 45, role: 'common' },
    { id: 't5', x: 30, y: 45, role: 'coilB' },
  ],
  drawScript: `
    // Posições fixas (seguindo as proporções do desenho do usuário): NF em
    // cima-esquerda, NA em cima-direita, um contato da bobina embaixo-
    // esquerda, comum embaixo-meio, o outro contato da bobina embaixo-direita.
    var nf = { x: -30, y: -45 };
    var na = { x: 30, y: -45 };
    var coilA = { x: -30, y: 45 };
    var common = { x: 0, y: 45 };
    var coilB = { x: 30, y: 45 };

    // bobina: "onda" em espiral entre os dois contatos dela, igual ao
    // rabisco preto do desenho original.
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(coilA.x, coilA.y);
    ctx.lineTo(coilA.x, 28);
    for (var i = 0; i < 4; i++) {
      var x0 = coilA.x + i * 15;
      var x1 = coilA.x + (i + 1) * 15;
      var midY = (i % 2 === 0) ? 10 : 28;
      ctx.quadraticCurveTo((x0 + x1) / 2, midY, x1, 28);
    }
    ctx.lineTo(coilB.x, coilB.y);
    ctx.stroke();

    // haste (contato móvel, a "linha azul" do desenho): pivô perto do
    // comum, ponta interpolada entre NF e NA conforme armProgress (0 = NF,
    // 1 = NA, com o trecho intermediário representando a haste em trânsito
    // — mesmo dado usado pelo "Relé" original, ver kind "relay" acima).
    var progress = (opts.state && opts.state.armProgress) || 0;
    var pivot = { x: 0, y: 32 };
    var tipX = nf.x + (na.x - nf.x) * progress;
    ctx.strokeStyle = '#2196f3';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pivot.x, pivot.y);
    ctx.lineTo(tipX, nf.y);
    ctx.stroke();

    // contatos fixos (NF/NA): círculos vazados, igual aos "o" do desenho.
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ccc';
    [nf, na].forEach(function (p) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.stroke();
    });

    // terminais (bolinha preenchida + anel colorido, mesmo padrão visual
    // dos demais componentes — verde para contato, azul-claro para bobina).
    var pins = [
      { p: nf, color: '#4caf50' },
      { p: na, color: '#4caf50' },
      { p: common, color: '#4caf50' },
      { p: coilA, color: '#4fc3f7' },
      { p: coilB, color: '#4fc3f7' },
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
  __sourceFile: 'component-toolbar-reli.js',
});
