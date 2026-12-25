/**
 * component-editor.js
 * Editor de componentes: um modal com sua própria mini-superfície de desenho
 * onde o usuário monta um componente a partir de peças simples (terminal,
 * contato e caixa), pode editar um componente já criado, baixar a composição
 * resultante como arquivo .json (sem servidor) e carregar um arquivo salvo
 * anteriormente de volta.
 */

/**
 * Peça: terminal (círculo verde). "role" é opcional e não tem UI própria
 * ainda — é preservado ao editar/salvar, e serve para a lógica de
 * componentes especiais (ex.: "coilA"/"coilB"/"common"/"na"/"nf" no Relé)
 * identificar qual terminal é qual. Defina/edite pelo painel "Script" (aba
 * JSON), adicionando "role": "..." ao terminal desejado.
 */
class Terminal {
  constructor(id, x, y, role = null) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.role = role || null;
  }
}

/**
 * Peça: nó (círculo verde menor, sem o anel do terminal). Um nó NÃO é um
 * terminal — não tem papel/role, não é ponto de entrada/saída do componente
 * para fora — é só um ponto de amarração onde vários contatos se encontram
 * (ex.: 3 terminais ligados entre si por um nó comum). É uma peça de
 * primeira classe, como o terminal: tem posição própria e se move sozinho
 * (arrastando), e qualquer contato que o referencie (por id, em fromId/toId)
 * segue automaticamente, porque a posição é sempre lida ao vivo por id.
 */
class Node {
  constructor(id, x, y) {
    this.id = id;
    this.x = x;
    this.y = y;
  }
}

/**
 * Peça: contato (linha) que liga dois PONTOS — cada um pode ser um terminal
 * OU um nó (ver Node acima); "path" são as quebras intermediárias (pontos
 * {x,y}, sem id, puramente visuais) que dobram o traçado — mesmo sistema de
 * "quebra" do fio da barra lateral (ver WireObject/WireTool em tools.js), só
 * que aqui não há câmera (pan/zoom).
 *
 * "name" é um rótulo opcional, só para identificar o contato (ex.: no
 * diálogo aberto com duplo-clique) — não tem efeito elétrico nenhum.
 */
class Contact {
  constructor(id, fromId, toId, path = [], name = null) {
    this.id = id;
    this.fromId = fromId;
    this.toId = toId;
    this.path = path;
    this.name = name || null;
  }

  /** Lista completa de pontos do traçado: início (terminal ou nó), quebras, fim (terminal ou nó). Null se um dos dois extremos não existir mais. */
  points(terminals, nodes) {
    const from = terminals.find((t) => t.id === this.fromId) || (nodes || []).find((n) => n.id === this.fromId);
    const to = terminals.find((t) => t.id === this.toId) || (nodes || []).find((n) => n.id === this.toId);
    if (!from || !to) return null;
    return [from, ...this.path, to];
  }
}

/**
 * Ligações de dois pontos com valor (ver ResistorPiece): para que lista da
 * definição cada uma vai e com que campo — é o que o motor de simulação lê
 * (motor-simulacao.js). A came só tem efeito nos tipos com motor.
 */
const LIGACOES = {
  resistor: { nome: 'Resistor', lista: 'resistors', campo: 'ohms', unidade: 'Ω', padrao: 100, rotulo: 'Resistência (ex.: 470 · 4k7 · 1M)' },
  capacitor: { nome: 'Capacitor', lista: 'capacitors', campo: 'farads', unidade: 'F', padrao: 1e-4, rotulo: 'Capacitância (ex.: 100u · 1m · 0,001)' },
  indutor: { nome: 'Indutor', lista: 'inductors', campo: 'henrys', unidade: 'H', padrao: 1, rotulo: 'Indutância (ex.: 10m · 1)' },
  came: { nome: 'Came', lista: 'cams', campo: null, unidade: '', padrao: 0 },
};

/**
 * Desenha o símbolo de uma ligação de dois pontos (resistor, capacitor,
 * indutor, came ou diodo) de p1 a p2, com a cor e a espessura que já estiverem
 * no ctx. "corpo" é o comprimento do símbolo e "amp" a meia-altura dele.
 */
function desenharLigacao(ctx, tipo, p1, p2, corpo, amp) {
  const dx = p2.x - p1.x; const dy = p2.y - p1.y; const len = Math.hypot(dx, dy) || 1; const ux = dx / len; const uy = dy / len;
  const c = Math.min(len, corpo); const ini = (len - c) / 2; const meio = len / 2;
  const para = (s, t) => ctx.lineTo(p1.x + ux * s - uy * t, p1.y + uy * s + ux * t); // s: ao longo da ligação; t: para o lado
  const salta = (s, t) => ctx.moveTo(p1.x + ux * s - uy * t, p1.y + uy * s + ux * t);
  ctx.beginPath(); ctx.moveTo(p1.x, p1.y);
  if (tipo === 'diodo') { // triângulo do ânodo até a ponta + barra no cátodo
    para(ini, 0); salta(ini, amp); para(ini, -amp); para(ini + c, 0); para(ini, amp); salta(ini + c, amp); para(ini + c, -amp); salta(ini + c, 0);
  } else if (tipo === 'capacitor') { // duas placas
    const v = Math.min(3, len / 4); para(meio - v, 0); salta(meio - v, -amp * 1.5); para(meio - v, amp * 1.5); salta(meio + v, -amp * 1.5); para(meio + v, amp * 1.5); salta(meio + v, 0);
  } else if (tipo === 'indutor') { // quatro voltas
    para(ini, 0); const v = c / 4;
    for (let i = 0; i < 4; i++) {
      const s = ini + v * i; const q = (a, t) => [p1.x + ux * a - uy * t, p1.y + uy * a + ux * t];
      ctx.bezierCurveTo(...q(s, -amp * 1.8), ...q(s + v, -amp * 1.8), ...q(s + v, 0));
    }
  } else if (tipo === 'came') { // contato aberto com a roda da came embaixo
    const v = Math.min(8, len / 3); para(meio - v, 0); para(meio + v * 0.7, -amp * 1.4); salta(meio + v, 0);
    const cx = p1.x + ux * meio - uy * amp * 1.5; const cy = p1.y + uy * meio + ux * amp * 1.5; const px = p1.x + ux * (meio + v); const py = p1.y + uy * (meio + v);
    ctx.moveTo(cx + amp, cy); ctx.arc(cx, cy, amp, 0, Math.PI * 2); ctx.moveTo(px, py);
  } else { // resistor: zigue-zague
    para(ini, 0); for (let i = 1; i <= 6; i++) para(ini + (c * i) / 7, i % 2 ? amp : -amp); para(ini + c, 0);
  }
  ctx.lineTo(p2.x, p2.y); ctx.stroke();
}

/**
 * Peça: RESISTOR entre dois PONTOS (terminal ou nó) — ao lado do "Contato"
 * na barra do editor, mas com uma diferença elétrica importante: um Contato
 * é um fio IDEAL (sem resistência) — os dois lados ficam sempre na MESMA
 * rede/tensão (ver computeCircuitNets, tools.js, que funde os dois num só
 * "net" via union-find). Um Resistor, ao contrário, NÃO funde nada — ele
 * vira uma entrada em definition.resistors ({ a, b, ohms }), o mesmo
 * mecanismo já usado (só editável via JSON até agora) pela bobina do relé e
 * pela Lâmpada/LED: os dois lados PODEM ficar em tensões diferentes (dá pra
 * medir uma queda de verdade), e só ficam "presos" na mesma tensão quando um
 * dos lados está com o circuito aberto (sem fonte). Por isso um Resistor
 * NUNCA entra em this.contacts — só em this.resistorPieces (ver
 * ComponentEditor), que gera as entradas de definition.resistors na hora de
 * exportar, junto com as que já existiam à mão (edição JSON).
 *
 * Mais simples que o Contato: sem sistema de quebra/ramificação/nó
 * promovido — só um traçado reto entre os dois pontos escolhidos (2
 * cliques). "ohms" é a resistência (editável por duplo-clique).
 *
 * v0.195: a mesma peça serve para CAPACITOR, INDUTOR e CAME ("tipo") — são
 * todas ligações de dois pontos com um valor; só mudam o símbolo e a lista da
 * definição para onde vão (ver LIGACOES).
 */
class ResistorPiece {
  constructor(id, fromId, toId, valor, name = null, tipo = 'resistor') {
    this.id = id;
    this.fromId = fromId;
    this.toId = toId;
    this.tipo = LIGACOES[tipo] ? tipo : 'resistor';
    this.valor = typeof valor === 'number' ? valor : LIGACOES[this.tipo].padrao;
    this.name = name || null;
    if (this.tipo === 'came') { this.de = 0; this.ate = 0.5; } // pedaço da volta (0 a 1) em que o eixo fecha o contato
  }

  get ohms() { return this.valor; }

  set ohms(v) { this.valor = v; }

  /** Os dois pontos (terminal ou nó) que este resistor liga — null se algum já não existir mais. */
  points(terminals, nodes) {
    const from = terminals.find((t) => t.id === this.fromId) || (nodes || []).find((n) => n.id === this.fromId);
    const to = terminals.find((t) => t.id === this.toId) || (nodes || []).find((n) => n.id === this.toId);
    if (!from || !to) return null;
    return [from, to];
  }
}

/**
 * Peça: DIODO entre dois PONTOS (terminal ou nó) — ao lado do "Resistor" na
 * barra do editor, mesmo mecanismo de fundo (NÃO funde as duas redes
 * elétricas — vira uma entrada em definition.diodes, lida por
 * computeCircuitNets em tools.js exatamente como "resistors", só que numa
 * via SÓ: propaga tensão de "fromId" (ânodo) para "toId" (cátodo), nunca o
 * contrário — é isso que dá a lógica de diodo (deixa passar corrente/nível
 * num sentido, bloqueia no outro). Por isso, ao contrário do Contato/
 * Resistor (onde a ordem dos dois cliques não importa), aqui a ORDEM
 * importa: o 1º clique é sempre o ânodo, o 2º é sempre o cátodo.
 *
 * Mesma simplicidade do Resistor: sem quebra/ramificação/nó promovido — só
 * um traçado reto entre os dois pontos escolhidos (2 cliques).
 */
class DiodePiece {
  constructor(id, fromId, toId, dropVoltage = 0.7, name = null) {
    this.id = id;
    this.fromId = fromId; // ânodo
    this.toId = toId; // cátodo
    this.dropVoltage = dropVoltage; // queda de tensão (V) em condução — 0,7V (silício) de fábrica, editável por duplo-clique
    this.ohms = 0; // resistor já embutido em série (LED de painel, display); 0 = sem
    this.name = name || null;
  }

  /** Os dois pontos (terminal ou nó) que este diodo liga — null se algum já não existir mais. */
  points(terminals, nodes) {
    const from = terminals.find((t) => t.id === this.fromId) || (nodes || []).find((n) => n.id === this.fromId);
    const to = terminals.find((t) => t.id === this.toId) || (nodes || []).find((n) => n.id === this.toId);
    if (!from || !to) return null;
    return [from, to];
  }
}

// Quantos terminais de ENTRADA cada tipo de porta lógica espera, antes do
// clique final (a SAÍDA) — ver GatePiece/_handleGateClick. "not" só tem uma
// entrada (inversor); "and"/"or" têm duas ("E"/"OU" de duas entradas, como
// pedido) — a "quantidade de portas" em si não é um número fixo aqui: dá pra
// colocar quantas portas E/OU/NÃO quiser dentro do mesmo componente, cada
// clique-sequência (entradas + saída) vira uma entrada nova em
// definition.gates, exatamente como Resistor/Diodo permitem vários por
// componente.
const GATE_INPUT_COUNTS = { and: 2, or: 2, not: 1 };
const GATE_LABELS = { and: 'E', or: 'OU', not: 'NÃO' };

/**
 * Ícones dos flash cards de peça (task #341: "ícone por tipo de flash card,
 * como a Lógica já tem, para os 14 botões da barra") — mesmo SVG de cada
 * botão em ce-piece-toolbar/_buildDom, só copiado aqui para não depender do
 * DOM da barra (o card pode ser recriado sem a barra por perto). Chave =
 * "pieceKind" salvo em cada bloco {id, kind:'piece', pieceKind, pieceId} de
 * this._scriptBlocks — ver _pieceCardIconHtml/_renderScriptFlow.
 */
const PIECE_CARD_ICONS = {
  terminal: '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="6" fill="none" stroke="#4caf50" stroke-width="2"/></svg>',
  contact: '<svg viewBox="0 0 24 24" width="18" height="18"><line x1="6" y1="18" x2="18" y2="6" stroke="#8bc34a" stroke-width="2"/><circle cx="6" cy="18" r="2.5" fill="#4caf50"/><circle cx="18" cy="6" r="2.5" fill="#4caf50"/></svg>',
  resistor: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 12h3l1.5-4 3 8 3-8 3 8 1.5-4H21" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  capacitor: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M2 12h8M14 12h8M10 5v14M14 5v14" fill="none" stroke="#e8a33d" stroke-width="1.8" stroke-linecap="round"/></svg>',
  indutor: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M1.5 14h3c0-7 5-7 5 0 0-7 5-7 5 0 0-7 5-7 5 0h3" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  came: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M2 9h6l9-4M17 9h5" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linecap="round"/><path d="M12 11a5 5 0 1 0 5 5l-5 0z" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  diodo: '<svg viewBox="0 0 24 24" width="18" height="18"><line x1="3" y1="12" x2="8" y2="12" stroke="#e8a33d" stroke-width="1.6"/><path d="M8 6v12l10-6z" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round"/><line x1="18" y1="6" x2="18" y2="18" stroke="#e8a33d" stroke-width="1.6"/><line x1="18" y1="12" x2="21" y2="12" stroke="#e8a33d" stroke-width="1.6"/></svg>',
  and: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 5v14h4a7 7 0 0 0 0-14z" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round"/><line x1="2" y1="8" x2="6" y2="8" stroke="#e8a33d" stroke-width="1.6"/><line x1="2" y1="16" x2="6" y2="16" stroke="#e8a33d" stroke-width="1.6"/><line x1="17" y1="12" x2="22" y2="12" stroke="#e8a33d" stroke-width="1.6"/></svg>',
  or: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 5q6 1 6 7t-6 7q7 0 9-7t-9-7z" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round"/><line x1="1.5" y1="8" x2="5" y2="8" stroke="#e8a33d" stroke-width="1.6"/><line x1="1.5" y1="16" x2="5" y2="16" stroke="#e8a33d" stroke-width="1.6"/><line x1="18" y1="12" x2="22" y2="12" stroke="#e8a33d" stroke-width="1.6"/></svg>',
  not: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 5v14l12-7z" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round"/><circle cx="18.5" cy="12" r="2" fill="none" stroke="#e8a33d" stroke-width="1.6"/><line x1="1.5" y1="12" x2="4" y2="12" stroke="#e8a33d" stroke-width="1.6"/><line x1="20.5" y1="12" x2="22.5" y2="12" stroke="#e8a33d" stroke-width="1.6"/></svg>',
  source: '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="7" fill="none" stroke="#4fc3f7" stroke-width="2"/><line x1="7.5" y1="12" x2="10.5" y2="12" stroke="#4fc3f7" stroke-width="1.5"/><line x1="9" y1="10.5" x2="9" y2="13.5" stroke="#4fc3f7" stroke-width="1.5"/><line x1="13.5" y1="12" x2="16.5" y2="12" stroke="#4fc3f7" stroke-width="1.5"/></svg>',
  timer: '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="13" r="8" fill="none" stroke="#4fc3f7" stroke-width="1.5"/><path d="M12 8v5l4 2" stroke="#4fc3f7" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.5 2h5" stroke="#4fc3f7" stroke-width="1.5" stroke-linecap="round"/><path d="M12 2v2" stroke="#4fc3f7" stroke-width="1.5" stroke-linecap="round"/></svg>',
  box: '<svg viewBox="0 0 24 24" width="18" height="18"><rect x="5" y="4" width="14" height="16" rx="1" fill="none" stroke="#ccc" stroke-width="1.5"/></svg>',
  line: '<svg viewBox="0 0 24 24" width="18" height="18"><line x1="4" y1="20" x2="20" y2="4" stroke="#ccc" stroke-width="2"/><circle cx="4" cy="20" r="2" fill="#ccc"/><circle cx="20" cy="4" r="2" fill="#ccc"/></svg>',
  ellipse: '<svg viewBox="0 0 24 24" width="18" height="18"><ellipse cx="12" cy="12" rx="9" ry="6" fill="none" stroke="#ccc" stroke-width="1.5"/></svg>',
  text: '<svg viewBox="0 0 24 24" width="18" height="18"><text x="12" y="17" font-size="15" font-family="sans-serif" font-weight="bold" fill="#ccc" text-anchor="middle">T</text></svg>',
};

/**
 * "pieceKind" (chave do flash card) -> nome do array de this (ComponentEditor)
 * onde a peça de verdade mora — usado tanto para achar a peça por id (ver
 * _findPiece) quanto para varrer todas as peças existentes e sincronizar os
 * flash cards automaticamente (ver _syncPieceCards). "gate" cobre and/or/not
 * juntos (this.gatePieces, cada um com seu próprio .type) — o ícone certo
 * (and/or/not) é escolhido à parte, por piece.type (ver _pieceCardIconHtml).
 */
const PIECE_KIND_ARRAYS = {
  // Nesta ordem de propósito: é a ordem de desenho de sempre (drawComponentShape),
  // então um componente que nunca teve os cards reordenados continua com os
  // terminais por cima das caixas.
  box: 'boxes', line: 'lines', ellipse: 'ellipses', text: 'texts', terminal: 'terminals', source: 'sources',
  contact: 'contacts', resistor: 'resistorPieces', diodo: 'diodePieces', gate: 'gatePieces', timer: 'timers',
};

/**
 * Peças com DESENHO próprio (participam de definition.pieceOrder — ver
 * drawComponentShape, tools.js: box/line/ellipse/text/terminal/source, os
 * mesmos 6 tipos interleaved na ordem dos flash cards, task #342) — as
 * únicas em que "editar o código do flash card" (ver _openPieceCodeEditor)
 * faz sentido de verdade: contato/resistor/diodo/porta/temporizador são
 * elementos de LIGAÇÃO elétrica pura, sem nenhum desenho próprio (nunca
 * aparecem na grade de simulação — só dentro do editor), então não haveria
 * nenhum "código de desenho" razoável para gerar a partir deles.
 */
const PIECE_DRAWABLE_KINDS = new Set(['box', 'line', 'ellipse', 'text', 'terminal', 'source']);

/**
 * Peça: PORTA LÓGICA (E/OU/NÃO) entre N terminais de ENTRADA e 1 de SAÍDA —
 * ao lado do Resistor/Diodo na barra do editor, mesmo mecanismo de fundo:
 * NÃO funde nenhuma rede elétrica (diferente de um Contato) — vira uma
 * entrada em definition.gates ({ type, inputs: [id, id2, ...], output }),
 * lida por computeCircuitNets (tools.js) como uma "fonte" cuja tensão de
 * saída (0V ou o nível lógico alto — definition.workingVoltage, 5V de
 * fábrica) é recalculada a cada quadro a partir da tensão das entradas:
 *   - "and": saída alta só se TODAS as entradas estiverem em nível alto.
 *   - "or": saída alta se PELO MENOS UMA entrada estiver em nível alto.
 *   - "not": saída invertida (alta quando a única entrada está baixa).
 * Suporta encadeamento (a saída de uma porta pode ser a entrada de outra)
 * dentro do mesmo quadro, via um pequeno número de iterações (ver
 * evaluateLogicGates, tools.js) — mesma ideia da consistência liga/desliga
 * do Diodo.
 *
 * Clique-a-clique: primeiro as ENTRADAS (2 para E/OU, 1 para NÃO), depois um
 * último clique para a SAÍDA — sem sistema de quebra/ramificação/nó
 * promovido, só pontos retos (terminal ou nó), como o Resistor/Diodo.
 */
class GatePiece {
  constructor(id, type, inputIds, outputId, name = null) {
    this.id = id;
    this.type = type; // 'and' | 'or' | 'not'
    this.inputIds = [...inputIds];
    this.outputId = outputId;
    this.name = name || null;
  }

  /** Pontos (terminal ou nó) das entradas + saída, nessa ordem — null se algum já não existir mais. */
  points(terminals, nodes) {
    const find = (id) => terminals.find((t) => t.id === id) || (nodes || []).find((n) => n.id === id);
    const inputs = this.inputIds.map(find);
    const output = find(this.outputId);
    if (!output || inputs.some((p) => !p)) return null;
    return [...inputs, output];
  }
}

/** Peça: caixa que representa o corpo do componente. */
/**
 * Elementos de desenho (retângulo/reta/elipse — ver ce-draw-toolbar): ao
 * contrário de terminal/contato/fonte (elementos de CIRCUITO, ligados à
 * simulação elétrica), estes só existem para o desenho e podem ser
 * animados por quadros-chave. Cada um guarda, em .keyframes (mapa índice
 * do quadro -> instantâneo da forma NAQUELE quadro), só os quadros em que
 * foi de fato posicionado com um quadro-chave selecionado (ver
 * _captureKeyframeIfActive/_selectKeyframe em ComponentEditor); fora disso,
 * os campos (x/y/width/height, ou x1/y1/x2/y2) valem como a forma "de
 * repouso" (parada, sem nenhum quadro-chave selecionado).
 */
class ComponentBox {
  constructor(id, x, y, width, height) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.keyframes = {};
    // Cor e largura do traço (duplo-clique no elemento abre o diálogo) —
    // null/undefined usa o padrão de sempre (a mesma cor/largura do resto
    // do componente — ver drawComponentShape em tools.js). Fixos (não
    // variam por quadro-chave, só a geometria varia).
    this.color = null;
    this.strokeWidth = null;
    // Preenchimento (opcional) e traço tracejado — mesmas regras de
    // color/strokeWidth: fixos, não animados por quadro-chave.
    this.filled = false;
    this.fillColor = null;
    this.dashed = false;
  }
}

/**
 * Elemento de desenho: reta — duas pontas móveis independentemente, MAIS
 * dois pontos de controle de uma curva de Bézier cúbica (cx1/cy1 "puxa" a
 * ponta 1, cx2/cy2 "puxa" a ponta 2) — mesma técnica/convenção de arquivo da
 * "Linha (curva)" da barra lateral da grade de simulação (kind
 * "bezier-line" — ver effectiveBezierCurve/LineDrawTool, tools.js), só que
 * aqui é a PRÓPRIA reta do editor de componentes (definition.lines): toda
 * reta já nasce com pontos de controle (mesmo sem o usuário ter mexido
 * neles ainda — ver defaultLineControlPoints), sempre EM CIMA do próprio
 * segmento (a 1/3 e 2/3 do caminho), o que desenha uma reta perfeitamente
 * reta; só fica curva de verdade depois que uma das duas alças é arrastada
 * (ver _renderLineCurveHandles/_hitTestLineControlHandle/_updateLineDrag,
 * modo "curve").
 *
 * v0.195: enquanto ninguém puxa uma alça, os pontos de controle NÃO são
 * guardados — são calculados das pontas na hora (this._curva é null). Antes
 * eram fixados ao criar, e mover só uma ponta (ou animar a reta por
 * quadros-chave) deixava os dois para trás e entortava a reta sozinha.
 */
class DrawLine {
  constructor(id, x1, y1, x2, y2, cx1 = null, cy1 = null, cx2 = null, cy2 = null) {
    this.id = id;
    this.x1 = x1;
    this.y1 = y1;
    this.x2 = x2;
    this.y2 = y2;
    this._curva = null; // { cx1, cy1, cx2, cy2 }, só numa reta que foi curvada
    if ([cx1, cy1, cx2, cy2].every((v) => typeof v === 'number')) {
      const d = defaultLineControlPoints(x1, y1, x2, y2);
      if (Math.max(Math.abs(cx1 - d.cx1), Math.abs(cy1 - d.cy1), Math.abs(cx2 - d.cx2), Math.abs(cy2 - d.cy2)) > 0.01) this._curva = { cx1, cy1, cx2, cy2 };
    }
    this.keyframes = {};
    this.color = null; // ver ComponentBox.color
    this.strokeWidth = null; // ver ComponentBox.strokeWidth
    this.dashed = false; // ver ComponentBox.dashed (reta não tem preenchimento)
    this.arrowStyle = null; // 'arrow' = ponta de seta na 2ª extremidade (ver component-toolbar-seta.js)
    this.arrowSize = null;
  }

  get curva() { return !!this._curva; }

  _controle(campo) { return (this._curva || defaultLineControlPoints(this.x1, this.y1, this.x2, this.y2))[campo]; }

  _fixar(campo, v) { if (!this._curva) this._curva = defaultLineControlPoints(this.x1, this.y1, this.x2, this.y2); this._curva[campo] = v; }

  get cx1() { return this._controle('cx1'); }

  set cx1(v) { this._fixar('cx1', v); }

  get cy1() { return this._controle('cy1'); }

  set cy1(v) { this._fixar('cy1', v); }

  get cx2() { return this._controle('cx2'); }

  set cx2(v) { this._fixar('cx2', v); }

  get cy2() { return this._controle('cy2'); }

  set cy2(v) { this._fixar('cy2', v); }

  /** Volta a ser reta. */
  endireitar() { this._curva = null; }

  /** Leva a reta inteira (com a curva, se tiver) por (dx, dy). */
  deslocar(dx, dy) {
    this.x1 += dx; this.y1 += dy; this.x2 += dx; this.y2 += dy;
    const c = this._curva; if (c) { c.cx1 += dx; c.cy1 += dy; c.cx2 += dx; c.cy2 += dy; }
  }
}

/** Elemento de desenho: elipse (definida por um retângulo delimitador, como a caixa). */
class DrawEllipse {
  constructor(id, x, y, width, height) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.keyframes = {};
    this.color = null; // ver ComponentBox.color
    this.strokeWidth = null; // ver ComponentBox.strokeWidth
    this.filled = false; // ver ComponentBox.filled
    this.fillColor = null; // ver ComponentBox.fillColor
    this.dashed = false; // ver ComponentBox.dashed
  }
}

/**
 * Elemento de desenho: caixa de texto (âncora em x,y — sem retângulo
 * delimitador próprio; a área de clique/seleção é calculada a partir da
 * medida real do texto, ver _textBoxSize). Ao contrário de caixa/reta/elipse,
 * NÃO é animável por quadro-chave ainda (fica sempre na posição/forma "de
 * repouso") — mas tem TODAS as características de texto editáveis via
 * duplo-clique (ver _openTextDialog): conteúdo, fonte, tamanho, negrito,
 * itálico, alinhamento e cor.
 */
class DrawText {
  constructor(id, x, y, text = 'Texto') {
    this.id = id;
    this.x = x;
    this.y = y;
    this.text = text;
    this.fontFamily = 'sans-serif';
    this.fontSize = 14;
    this.bold = false;
    this.italic = false;
    this.align = 'center'; // 'left' | 'center' | 'right'
    this.color = null; // null = cor padrão do componente
  }
}

/**
 * Peça: temporizador — guarda um tempo de ativação (ms) PRÓPRIO (diferente
 * de definition.activationMs, que é um valor único para o componente
 * inteiro, usado hoje só pelo Relé) e tem DOIS NÓS PRÓPRIOS (nodeAId/
 * nodeBId — ver class Node), para poder ser ligado, via "Contato", a
 * terminais de verdade do componente. Como cada temporizador tem seu par de
 * nós, dá para colocar vários num mesmo componente sem um atrapalhar o
 * outro.
 *
 * Importante: por enquanto esta peça só guarda o DADO (posição, tempo,
 * quais nós são seus) e fica disponível na definição exportada
 * (definition.timers) — ainda não liga automaticamente nodeA a nodeB depois
 * do tempo configurado sozinho; isso pode ser lido por um logicScript
 * customizado (definition.timers, por id) para decidir a ligação, mesmo
 * jeito que outras peças "de lógica" já funcionam neste app.
 *
 * NÃO aparece desenhada na grade de simulação (ver drawComponentShape,
 * tools.js — não itera definition.timers) — só no editor, para não poluir a
 * grade com um ícone que não tem efeito visual na vida real. Os dois nós
 * dele, porém, aparecem normalmente (são nós comuns, como qualquer outro).
 */
class TimerPiece {
  constructor(id, x, y, nodeAId, nodeBId) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.activationMs = 150;
    this.nodeAId = nodeAId;
    this.nodeBId = nodeBId;
    // Orientação visual dos ponteiros do ícone (símbolo de relógio), em graus
    // (0/90/180/270) — gira com o clique do meio (ver _rotatePieceInPlace).
    // Não afeta a lógica nem as ligações aos nós, só o desenho dos ponteiros.
    this.rotation = 0;
  }
}

/**
 * Peça: fonte de tensão ideal (corrente infinita), contínua (DC) ou alternada (AC).
 *
 * "nodeAId"/"nodeBId" são os terminais PRÓPRIOS dela (polo "+" e polo "−"
 * respectivamente) — mesmo esquema do TimerPiece: reaproveita a class Node
 * (ver acima) em vez de inventar um novo tipo de ponto de ligação, então
 * tudo que já existe para nó (desenho, arrastar, contato/fio, apagar) já
 * funciona sozinho aqui. Antes dessa mudança, o polo "+"/"−" era decidido
 * só pela ORDEM dos terminais do componente (o 1º e o 2º terminal, sempre —
 * ver computeCircuitNets em tools.js), o que quebrava fácil se o componente
 * tivesse mais terminais ou mais de uma fonte. Com um nó próprio para cada
 * polo, a ligação fica explícita: o usuário liga (com um Contato) o nó da
 * fonte ao terminal de verdade que deve receber aquela tensão.
 *
 * Uma fonte carregada de um arquivo salvo ANTES dessa mudança (sem
 * nodeAId/nodeBId) é migrada automaticamente ao ser reaberta no editor —
 * ver _migrateLegacySourceNodes — criando os dois nós e um contato para
 * cada um dos dois primeiros terminais, preservando o comportamento de
 * antes. tools.js também aceita o formato antigo (sem nós) como reserva,
 * então um arquivo assim exportado continua funcionando na simulação mesmo
 * sem ser reaberto no editor.
 */
class PowerSource {
  constructor(id, x, y, voltage = 12, sourceType = 'dc', nodeAId = null, nodeBId = null) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.voltage = voltage;
    this.sourceType = sourceType;
    this.nodeAId = nodeAId;
    this.nodeBId = nodeBId;
    // Forma de onda (v0.195 — ver MotorCircuito._tensaoAgora): null = contínua
    // (ou senoide, se o tipo for "ac"), 'seno', 'quadrada' ou 'triangular'.
    this.wave = null;
    this.freq = null; // Hz (null = 1)
    this.offset = null; // V somados à onda
  }
}

/** Nome da forma de onda de uma fonte (peça do editor), para mostrar. */
function ondaDaFonte(f) {
  return { seno: 'senoide', quadrada: 'onda quadrada', triangular: 'onda triangular' }[f.wave] || (f.sourceType === 'ac' && f.wave !== 'dc' ? 'senoide' : 'contínua');
}

// Onde fica a origem (0,0 = centro do componente) no espaço do editor. Múltiplo
// do passo da grade: com ela no meio de um canvas de 330 de altura (165), tudo
// que era aberto aqui ficava 5 fora da grade e voltava 5 deslocado ao salvar.
const CE_ORIGEM = { x: 200, y: 170 };

/** Cópia dos campos de "o" que não estão em "conhecidos" (nem são cache interno, "_..."), ou null. */
function camposExtras(o, conhecidos) {
  let r = null;
  for (const k of Object.keys(o || {})) {
    if (conhecidos.has(k) || k[0] === '_' || o[k] === undefined || typeof o[k] === 'function') continue;
    (r = r || {})[k] = typeof o[k] === 'object' && o[k] !== null ? JSON.parse(JSON.stringify(o[k])) : o[k];
  }
  return r;
}

// Campos que o editor conhece em cada peça e na definição. Qualquer OUTRO campo
// de um componente aberto aqui é guardado como veio e devolvido ao salvar —
// antes, abrir e salvar um Motor perdia a velocidade, as cames etc.
const CAMPOS_PECA = {
  forma: new Set(['id', 'x', 'y', 'width', 'height', 'color', 'strokeWidth', 'filled', 'fillColor', 'dashed', 'keyframes']),
  reta: new Set(['id', 'x1', 'y1', 'x2', 'y2', 'cx1', 'cy1', 'cx2', 'cy2', 'color', 'strokeWidth', 'dashed', 'keyframes', 'arrowStyle', 'arrowSize']),
  texto: new Set(['id', 'x', 'y', 'text', 'fontFamily', 'fontSize', 'bold', 'italic', 'align', 'color']),
  terminal: new Set(['id', 'x', 'y', 'role']),
  no: new Set(['id', 'x', 'y']),
  contato: new Set(['id', 'from', 'to', 'path', 'name']),
  fonte: new Set(['id', 'x', 'y', 'voltage', 'type', 'nodeAId', 'nodeBId', 'wave', 'freq', 'offset']),
  ligacao: new Set(['id', 'a', 'b', 'from', 'to', 'ohms', 'farads', 'henrys', 'dropVoltage', 'name']),
  porta: new Set(['id', 'type', 'inputs', 'output', 'name']),
};
const CAMPOS_DEFINICAO = new Set(['id', 'name', 'width', 'height', 'boxes', 'lines', 'ellipses', 'curves', 'texts', 'timers', 'animations', 'terminals', 'nodes', 'contacts',
  'sources', 'pieceOrder', 'namePosition', 'drawScript', 'kind', 'workingVoltage', 'activationMs', 'defaultOn', 'resistorPieces', 'resistors', 'diodePieces', 'diodes',
  'gatePieces', 'gates', 'capacitors', 'inductors', 'cams', 'logicRules', 'logicScript', 'animStartTime', 'animEndTime', 'animFrameCount', 'animLoop']);

const SNAP_STEP = 10;
const TERMINAL_RADIUS = 6;
const TERMINAL_HIT_RADIUS = 10;
const BOX_DEFAULT_WIDTH = 30;
const BOX_DEFAULT_HEIGHT = 50;
const BOX_MIN_SIZE = 10;
const BOX_MAX_SIZE = 200;
const BOX_HANDLE_RADIUS = 8;
// Tamanho da caixa (largura/altura), ao crescer/encolher pela roda do mouse,
// é sempre arredondado para um múltiplo de BOX_WHEEL_SIZE_STEP (não de
// SNAP_STEP direto): assim METADE da largura/altura é sempre um múltiplo de
// SNAP_STEP também, garantindo que o centro do desenho (ghost ou caixa já
// colocada) nunca se desloque — com um múltiplo ÍMPAR de SNAP_STEP, a borda
// ficava fora da grade por metade de um passo, dando a impressão de que a
// caixa "andava sozinha" a cada volta da roda.
const BOX_WHEEL_SIZE_STEP = SNAP_STEP * 2;
const CONTACT_HIT_DISTANCE = 6;
const CONTACT_BREAK_RADIUS = 4;      // raio de desenho de uma quebra do contato
const CONTACT_BREAK_HIT_RADIUS = 8;  // raio de clique/arrasto sobre uma quebra já existente
// Cinza (não-verde) DE PROPÓSITO: uma quebra é só uma dobra visual do
// traçado (sem significado elétrico próprio) — precisa ser claramente
// diferente do verde do NÓ de ligação (Node), que representa uma amarração
// elétrica de verdade entre vários contatos. Nunca devem parecer a mesma coisa.
const CONTACT_BREAK_COLOR = '#9e9e9e';
const SOURCE_RADIUS = 8;
const SOURCE_HIT_RADIUS = 12;
const SOURCE_NODE_OFFSET = 14; // distância (px) dos 2 nós próprios (polo +/-) até o centro da fonte, ao criá-los
const NODE_RADIUS = 5;      // raio de desenho do nó de ligação (bolinha verde cheia, sem anel — não é um terminal)
const NODE_HIT_RADIUS = 9;  // raio de clique/arrasto sobre um nó já existente
const TIMER_RADIUS = 9;      // raio do ícone do temporizador (só no editor — ver class TimerPiece)
const TIMER_HIT_RADIUS = 13; // raio de clique/arrasto sobre um temporizador já existente

// Distância (pixels de tela) para diferenciar um clique parado de um
// arrasto de verdade do retângulo de seleção ("Selecionar" — ver
// this._editorMarquee), mesma ideia de SELECT_DRAG_THRESHOLD na grade
// principal (tools.js).
const SELECT_DRAG_THRESHOLD_EDITOR = 5;
// Abaixo desse comprimento (px), o próprio traço da reta fica pequeno demais
// para se ver — sem a ferramenta "Reta" ativa (que desenha os quadradinhos
// de ponta), ela ficava praticamente invisível, dificultando muito apagar
// uma reta assim com a Borracha. Nesse caso, o realce de hover/borracha
// desenha um círculo no ponto médio dela em vez de tentar realçar o traço
// (ver _renderLineHighlight).
const TINY_LINE_LENGTH = 6;

/** Distância de um ponto (px,py) até o segmento de reta (x1,y1)-(x2,y2). */
function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/** Como distanceToSegment, mas também devolve o ponto mais próximo (para inserir uma quebra ali). */
function closestPointOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  const x = x1 + t * dx;
  const y = y1 + t * dy;
  return { x, y, dist: Math.hypot(px - x, py - y) };
}

function randomId() {
  return `component-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Pontos de controle PADRÃO (a 1/3 e 2/3 do caminho) de uma reta — usados
 * como valor de fábrica de DrawLine.cx1/cy1/cx2/cy2 quando o dado de origem
 * não trouxer os seus próprios: em cima do próprio segmento reto, fazem a
 * curva de Bézier resultante desenhar uma reta perfeitamente reta — só fica
 * curva de verdade depois que o usuário arrasta uma das duas alças. Mesma
 * convenção da "Linha (curva)" da barra lateral da grade de simulação (ver
 * LineDrawTool, tools.js).
 */
function defaultLineControlPoints(x1, y1, x2, y2) {
  return {
    cx1: x1 + (x2 - x1) / 3,
    cy1: y1 + (y2 - y1) / 3,
    cx2: x1 + (x2 - x1) * 2 / 3,
    cy2: y1 + (y2 - y1) * 2 / 3,
  };
}

/** "4k7", "100u", "10 mF", "0,5", "1e-6" -> número (prefixos p n u µ m k M G); NaN se não der para entender. */
function lerMedida(texto) {
  const s = String(texto).trim().replace(',', '.').replace(/[ΩFHVA]|ohms?/gi, '').trim(); if (!s) return NaN;
  const P = { p: 1e-12, n: 1e-9, u: 1e-6, µ: 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
  const meio = /^(\d+)([pnuµmkKMG])(\d+)$/.exec(s); if (meio) return Number(`${meio[1]}.${meio[3]}`) * P[meio[2]]; // 4k7
  const r = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([pnuµmkKMG]?)$/i.exec(s); if (!r) return NaN;
  return Number(r[1]) * (r[2] ? P[r[2]] || NaN : 1);
}

/** Número para mostrar num campo que "lerMedida" lê de volta: 0.0001 -> "100u". */
function escreverMedida(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  const a = Math.abs(v); const [f, p] = a === 0 || (a >= 0.1 && a < 1e3) ? [1, ''] : a >= 1e6 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'k'] : a >= 1e-3 ? [1e-3, 'm'] : a >= 1e-6 ? [1e-6, 'u'] : a >= 1e-9 ? [1e-9, 'n'] : [1e-12, 'p'];
  return `${String(+(v / f).toPrecision(6)).replace('.', ',')}${p}`;
}

/**
 * Tipos de componente (definition.kind) que a simulação conhece: o nome na lista
 * "Tipo", os PAPÉIS que os terminais precisam ter para ele funcionar, os
 * parâmetros próprios (ver PARAMETROS) e o que falta fazer à mão. É com isto que
 * qualquer componente do catálogo pode ser montado do zero só com o editor.
 */
const TIPOS_DE_COMPONENTE = [
  { grupo: 'Relés e chaves', kind: 'relay', nome: 'Relé', papeis: ['coilA', 'coilB', 'common', 'na', 'nf'], campos: ['workingVoltage', 'activationMs'], dica: 'Ponha um Resistor entre coilA e coilB: é a bobina. Em repouso o common fica ligado no nf; armado, no na. No código de desenho, opts.state.armProgress vai de 0 (repouso) a 1 (armado).' },
  { grupo: 'Relés e chaves', kind: 'impulse-relay', nome: 'Relé de impulso', papeis: ['coilA', 'coilB', 'common', 'na', 'nf'], campos: ['workingVoltage', 'activationMs'], dica: 'Cada pulso na bobina troca o contato, que fica onde parou mesmo sem corrente.' },
  { grupo: 'Relés e chaves', kind: 'switch', nome: 'Chave ou botão', campos: ['defaultOn', 'momentaryMs'], dica: "O clique muda state('on'). Sem nada na Lógica, liga os dois primeiros terminais enquanto está ligada." },
  { grupo: 'Relés e chaves', kind: 'seletor', nome: 'Chave seletora', campos: ['positions'], dica: "Cada clique passa para a posição seguinte. Na Lógica, use state('valor') == 0, 1, 2… para dizer o que cada posição liga." },
  { grupo: 'Luzes e visores', kind: 'lamp', nome: 'Lâmpada', papeis: ['a', 'b'], campos: ['workingVoltage'], dica: 'Ponha um Resistor entre a e b (o filamento). Acesa: opts.state.on.' },
  { grupo: 'Luzes e visores', kind: 'led', nome: 'LED', papeis: ['anode', 'cathode'], campos: ['workingVoltage'], dica: 'Ponha um Diodo do anode para o cathode; a "resistência em série" dele poupa o resistor de fora. Aceso: opts.state.on.' },
  { grupo: 'Luzes e visores', kind: 'led-display', nome: 'Display de LEDs', dica: 'Cada Diodo é um segmento, na ordem dos cards. No código de desenho, (opts.state.mask >> i) & 1 diz se o segmento i está aceso.' },
  { grupo: 'Luzes e visores', kind: 'hex-display', nome: 'Visor hexadecimal', papeis: ['b0', 'b1', 'b2', 'b3'], dica: 'Só lê: opts.state.valor é o número formado por b0 (1), b1 (2), b2 (4) e b3 (8).' },
  { grupo: 'Motores', kind: 'motor', nome: 'Motor', papeis: ['motorA', 'motorB'], campos: ['workingVoltage', 'turnsPerSecond', 'inertiaSeconds'], dica: 'Ponha um Resistor entre motorA e motorB (o enrolamento). opts.state.angle, de 0 a 1 volta, gira o desenho.' },
  { grupo: 'Motores', kind: 'cam-motor', nome: 'Motor com cames', papeis: ['motorA', 'motorB'], campos: ['workingVoltage', 'turnsPerSecond', 'inertiaSeconds'], dica: 'Como o Motor, mais uma peça Came para cada contato que o eixo fecha num pedaço da volta.' },
  { grupo: 'Fontes', kind: 'vcc', nome: 'Vcc', campos: ['workingVoltage'], dica: 'O primeiro terminal é o ponto de alimentação. A tensão vale para todos os Vcc do projeto.' },
  { grupo: 'Fontes', kind: 'gnd', nome: 'GND', dica: 'O primeiro terminal é o 0 V.' },
  { grupo: 'Fontes', kind: 'gerador', nome: 'Gerador', dica: 'Ponha uma Fonte e escolha nela a forma de onda e a frequência.' },
  { grupo: 'Passivos', kind: 'resistor', nome: 'Resistor', dica: 'Ponha um Resistor entre os terminais.' },
  { grupo: 'Passivos', kind: 'capacitor', nome: 'Capacitor', dica: 'Ponha um Capacitor entre os terminais.' },
  { grupo: 'Passivos', kind: 'indutor', nome: 'Indutor', dica: 'Ponha um Indutor entre os terminais.' },
  { grupo: 'Passivos', kind: 'diodo', nome: 'Diodo', dica: 'Ponha um Diodo entre os terminais (ânodo primeiro).' },
  { grupo: 'Passivos', kind: 'jumper', nome: 'Jumper', dica: 'Ponha um Contato entre os dois terminais. Na grade ele passa por cima dos fios.' },
  { grupo: 'Portas lógicas', kind: 'and', nome: 'Porta E', campos: ['workingVoltage'], dica: 'Ponha uma peça Porta E: as entradas e, por último, a saída.' },
  { grupo: 'Portas lógicas', kind: 'or', nome: 'Porta OU', campos: ['workingVoltage'], dica: 'Ponha uma peça Porta OU: as entradas e, por último, a saída.' },
  { grupo: 'Portas lógicas', kind: 'not', nome: 'Porta NÃO', campos: ['workingVoltage'], dica: 'Ponha uma peça Porta NÃO: a entrada e depois a saída.' },
  { grupo: 'Medidores', kind: 'voltmeter', nome: 'Voltímetro', dica: 'Mede entre os dois primeiros terminais; a leitura vai para opts.state.reading.' },
  { grupo: 'Medidores', kind: 'ammeter', nome: 'Amperímetro', dica: 'Ponha um Resistor de 1 mΩ (1m) entre os terminais: a corrente dele é a leitura, em opts.state.reading.' },
  { grupo: 'Medidores', kind: 'oscilloscope', nome: 'Osciloscópio', dica: 'Mostra a tensão entre os dois primeiros terminais ao longo do tempo.' },
  { grupo: 'Anotações', kind: 'text-label', nome: 'Texto', dica: 'Só desenho: a primeira caixa de texto.' },
  { grupo: 'Anotações', kind: 'arrow-shape', nome: 'Seta', dica: 'Só desenho: a primeira reta (duplo-clique nela para a ponta de seta).' },
  { grupo: 'Anotações', kind: 'bezier-line', nome: 'Linha curva', dica: 'Só desenho: a primeira reta; curve-a pelas alças.' },
  { grupo: 'Anotações', kind: 'rect-shape', nome: 'Retângulo', dica: 'Só desenho: o primeiro retângulo.' },
  { grupo: 'Anotações', kind: 'ellipse-shape', nome: 'Elipse', dica: 'Só desenho: a primeira elipse.' },
];

/** Parâmetros que um tipo pode ter: rótulo, unidade e onde ficam (variável do editor ou this.extras). */
const PARAMETROS = {
  workingVoltage: { rotulo: 'Tensão', un: 'V', campo: 'workingVoltage', dica: 'Tensão de trabalho: 12 para um relé de 12 V; num LED, a queda dele; numa porta lógica, o nível alto; no Vcc, a tensão fornecida' },
  activationMs: { rotulo: 'Arma em', un: 'ms', campo: 'activationMs', min: 0, dica: 'Tempo que a haste leva de um contato ao outro (vazio = 150)' },
  defaultOn: { rotulo: 'começa ligada', campo: 'switchDefaultOn', caixa: true, dica: 'Já nasce ligada ao ser colocada na grade' },
  momentaryMs: { rotulo: 'Solta sozinha em', un: 'ms', min: 0, dica: 'Botão de toque: volta a desligar depois desse tempo (vazio = fica onde está)' },
  positions: { rotulo: 'Posições', min: 2, dica: 'Quantas posições a chave seletora tem (vazio = 16)' },
  turnsPerSecond: { rotulo: 'Velocidade', un: 'volta/s', min: 0, dica: 'Voltas por segundo na tensão de trabalho; com metade da tensão, metade da velocidade' },
  inertiaSeconds: { rotulo: 'Inércia', un: 's', min: 0, dica: 'Tempo para ganhar ou perder velocidade (vazio = o padrão; perto de 0 = para na hora, como um motorredutor)' },
};

class ComponentEditor {
  constructor() {
    this.terminals = [];
    this.nodes = [];
    this.contacts = [];
    // Peças "Resistor" (ver class ResistorPiece) — ao lado do Contato, mas
    // sem fundir os dois lados na mesma rede elétrica (ver comentário da
    // classe). Cada uma gera uma entrada em definition.resistors ao
    // exportar, junto das que já existiam à mão (edição JSON, this.resistors
    // abaixo).
    this.resistorPieces = [];
    // Peças "Diodo" (ver class DiodePiece) — mesma ideia do Resistor acima,
    // só que numa via só (fromId = ânodo, toId = cátodo); gera uma entrada
    // em definition.diodes ao exportar.
    this.diodePieces = [];
    // Peças "Porta lógica" (E/OU/NÃO — ver class GatePiece): mesma ideia do
    // Resistor/Diodo acima, mas com N entradas + 1 saída (2+1 para E/OU, 1+1
    // para NÃO); gera uma entrada em definition.gates ao exportar.
    this.gatePieces = [];
    this.boxes = [];
    this.lines = [];
    this.ellipses = [];
    this.texts = []; // ver class DrawText — caixa de texto (não animável por quadro-chave ainda)
    this.sources = [];
    this.timers = []; // ver class TimerPiece — cada um com seu próprio par de nós

    // Estrutura de animação por quadros-chave — comum aos 3 "elementos de
    // desenho" (retângulo/this.boxes, reta/this.lines, elipse/this.ellipses;
    // ver ce-draw-toolbar). Um componente pode ter VÁRIAS animações (ex.:
    // "Animação 1", "Animação 2", ...), cada uma com sua PRÓPRIA linha do
    // tempo (startTime/endTime em segundos, frameCount de 2 a 20, loop) e,
    // opcionalmente, uma condição "when" (mesmo formato de logicRules.when)
    // que decide, na grade principal, qual animação toca — ver
    // pickActiveAnimation em tools.js. Cada elemento de desenho guarda, em
    // .keyframes, um mapa animationId -> { índice do quadro -> instantâneo
    // da forma } — os quadros-chave de cada animação são independentes dos
    // de outra (o mesmo retângulo pode ter posições diferentes na Animação 1
    // e na Animação 2). this._activeAnimationId diz qual delas está sendo
    // editada agora (a que aparece na faixa de quadros e nos campos
    // Início/Fim/Quadros/Repetir/Quando).
    this.animations = [this._makeAnimation()];
    this._activeAnimationId = this.animations[0].id;
    this._activeKeyframeIndex = 0; // quadro selecionado na faixa — sempre um, nunca fica sem seleção nenhuma

    // Posição (e, indiretamente, o texto — ver this.nameInput) da caixa de
    // nome: onde o rótulo do componente aparece quando ele é colocado na
    // grade principal. null = ainda não posicionada (cai no comportamento
    // padrão de sempre, acima-esquerda do componente).
    this.namePos = null;
    this._nameInlineInput = null; // <input> flutuante aberto por duplo-clique na caixa de nome

    // Código à mão de todos os blocos juntos (ver _rebuildDrawScriptFromBlocks).
    this.drawScript = '';
    this._scriptPanelOpen = false;

    // Fluxo da aba "Script": { id, kind, text? } — kind 'piece' (um card por
    // peça), 'code' (bloco de código de desenho escrito à mão, em qualquer
    // posição) e 'logic' (this.logicRules/this.logicScript, editado por
    // duplo-clique — ver _openLogicCardEditor). A ordem é a de desenho.
    this._scriptBlocks = [];
    this._scriptBlockCounter = 0;

    // Tipo do componente: o comportamento embutido dele na simulação (ver
    // TIPOS_DE_COMPONENTE); null = só o que as peças e a Lógica fizerem.
    this.kind = null;
    this.workingVoltage = null; // V (bobina do relé, lâmpada, LED, Vcc...)
    this.activationMs = null; // relé: tempo da haste de um contato ao outro; null = o padrão (150 ms)
    this.switchDefaultOn = false; // chave: já nasce ligada

    // v0.195 — tudo que a definição tem e que não é peça nem tem variável
    // própria aqui: velocidade do motor, tempo do botão de toque, posições da
    // chave seletora, esconder papéis/tensões... (ver PARAMETROS e
    // camposExtras). Editado em "Parâmetros" e devolvido ao salvar.
    this.extras = {};
    // Tamanho dado à mão; null = automático (até onde vão as peças e o desenho).
    this.tamanho = { w: null, h: null };
    // true: só o código à mão aparece na grade (é assim nos componentes de
    // fábrica, em que o código desenha tudo). false: código e peças juntos, na
    // ordem dos cards.
    this.soCodigo = false;
    // true: a origem (0,0) do componente é a do editor; false: ao salvar, vira o
    // meio das peças (componente novo feito só de peças).
    this._origemFixa = false;

    // "Lógica" condicional do componente (separada do desenho): decide quais
    // terminais ficam dinamicamente ligados, conforme a tensão de outros
    // terminais — either regras declarativas (this.logicRules) OU um script
    // equivalente (this.logicScript), igual à dualidade JSON/Script do
    // desenho. Ver evaluateLogicRules/runComponentLogicScript em tools.js.
    this.logicRules = [];
    this.logicScript = '';

    this._terminalCounter = 0;
    this._contactCounter = 0;    // gera o "id" de cada Contact
    this._resistorCounter = 0;   // gera o "id" de cada ResistorPiece
    this._diodeCounter = 0;      // gera o "id" de cada DiodePiece
    this._gateCounter = 0;       // gera o "id" de cada GatePiece
    this._nodeCounter = 0;       // gera o "id" de cada Node (nó — peça de amarração entre contatos)
    this._lineCounter = 0;       // gera o "id" de cada DrawLine (reta — elemento de desenho)
    this._textCounter = 0;       // gera o "id" de cada DrawText (caixa de texto — elemento de desenho)
    this._timerCounter = 0;      // gera o "id" de cada TimerPiece (temporizador)
    // Caixa/elipse/fonte não tinham "id" até agora (só existiam por posição
    // na lista) — precisam de um, estável entre salvar/carregar, para o
    // "grupo baseline" do botão Cancelar conseguir reconhecer a MESMA peça
    // depois de um Desfazer/Refazer, que sempre recria os objetos do zero a
    // partir de um snapshot (ver _captureOpenBaseline/_cancel).
    this._boxCounter = 0;        // gera o "id" de cada ComponentBox
    this._ellipseCounter = 0;    // gera o "id" de cada DrawEllipse
    this._sourceCounter = 0;     // gera o "id" de cada PowerSource
    this.activePiece = null;      // 'terminal' | 'contact' | 'resistor' | 'diodo' | 'and' | 'or' | 'not' | 'box' | 'line' | 'ellipse' | 'text' | 'source' | 'name' | 'timer' | 'erase' | null
    // Filtro puramente visual do editor (botõezinhos de olho ao lado dos
    // rótulos "Circuito"/"Desenho" na barra de peças — ver _buildDom): não
    // afeta o que é salvo nem o que aparece na grade de simulação, só ajuda
    // a reduzir a poluição visual AQUI quando o componente tem muitas
    // ligações e/ou desenhos/animações.
    this._showCircuit = true;
    this._showDrawing = true;
    this._contactStartId = null;  // terminal OU nó selecionado aguardando o 2º clique (ver _hitTestEndpoint)
    this._contactPath = [];       // quebras já colocadas no NOVO contato, ainda em desenho (entre o 1º e o 2º clique)
    this._resistorStartId = null; // terminal OU nó selecionado aguardando o 2º clique de um Resistor novo (ver _handleResistorClick — mais simples que o Contato, sem quebras)
    this._diodeStartId = null;    // terminal OU nó (o ÂNODO) aguardando o 2º clique (o CÁTODO) de um Diodo novo (ver _handleDiodoClick — mesma ideia do Resistor, mas com ordem fixa)
    this._gatePendingIds = [];    // terminais OU nós já clicados (entradas, depois a saída) de uma Porta lógica nova (ver _handleGateClick) — esvazia sozinho quando a porta é concluída/cancelada
    this._pointer = { x: -1000, y: -1000 };

    // Câmera própria do editor (pan/zoom): { x, y, scale } — mesma ideia da
    // classe Camera da grade principal (engine.js), só que bem mais simples
    // (sem classe própria, já que só o editor usa). "x"/"y" é a translação
    // em pixels de TELA aplicada ANTES do zoom (ver ctx.setTransform em
    // _render() e a conversão inversa em _canvasPoint) — canto do mundo
    // (0,0) desenhado em (x,y) na tela quando scale=1. Botão do meio do
    // mouse move x/y (ver _onCanvasMouseDown/Move/Up); a roda do mouse (fora
    // de quando redimensiona caixa/elipse selecionada — ver _onCanvasWheel)
    // muda "scale", mantendo o ponto sob o cursor fixo na tela.
    this._editorCamera = { x: 0, y: 0, scale: 1 };
    this._editorPanning = null; // { lastScreenX, lastScreenY } enquanto o botão do meio está pressionado

    // Sistema de "quebra" do contato — mesmo esquema do fio da barra lateral
    // (ver WireTool em tools.js): um contato selecionado pode ganhar quebras
    // clicando sobre o seu traçado; elas podem ser arrastadas depois. São só
    // pontos {x,y} visuais (sem id) — quem precisa ser referenciável de
    // verdade (para amarrar vários contatos) é um Node, não uma quebra.
    this._selectedContact = null;    // contato atualmente selecionado (pela linha)
    this._selectedNodeObj = null;    // Node atualmente selecionado (ver _selectNodeObj) — realça TODOS os contatos ligados a ele
    this._followingContactBreak = null; // { contact, index } quebra recém-inserida, ainda seguindo o cursor
    this._activeContactBreak = null;    // { contact, index } quebra "em foco" (Esc a remove)

    // Clicar (sem arrastar) numa quebra já fixada começa um desenho PENDENTE
    // a partir dela — mas NÃO promove a quebra a um Node ainda (isso só
    // aconteceria se, ao final, ela realmente for ligada a outra coisa). Se
    // o usuário cancelar (Esc, ou clicar de novo no mesmo ponto) sem fechar
    // em nenhum terminal/nó, nada muda: a quebra continua uma quebra comum,
    // sem nó nenhum criado (ver _promoteBreakpointToNode, chamado só na hora
    // de fechar o desenho, dentro de _handleContactClick).
    this._branchOrigin = null; // { contact, index } — a quebra "candidata" a virar nó

    // Consome o "click" fantasma que o navegador sempre dispara depois de um
    // mousedown+mouseup no mesmo elemento — usado para não deixar esse clique
    // fantasma iniciar um novo contato logo após soltar um nó recém-movido.
    this._suppressNextClick = false;

    // Peça "pega" aguardando um novo clique para ser solta em nova posição.
    this._moving = null;

    // Ver _onCanvasMouseUp/_onCanvasClick: true logo depois de um arrasto
    // terminar, só até o "click" fantasma seguinte ser consumido — evita
    // gravar um instantâneo de desfazer duplicado para o mesmo arrasto.
    this._dragJustEnded = false;

    // Seleção MÚLTIPLA do editor (ferramenta "Selecionar", data-piece
    // "select"): Set com QUALQUER peça (terminal, nó, caixa, reta, elipse,
    // texto, fonte, temporizador — contatos ficam de fora, por serem só
    // ligações entre outras peças, sem posição própria pra mover). Marcada
    // via retângulo de seleção (arrastar em área vazia) ou Shift+clique
    // numa peça, igual à grade principal (ver getMultiSelection, tools.js) —
    // aqui é local ao editor (this._editorSelection), não engine._multiSelected.
    this._editorSelection = new Set();
    // Retângulo em desenho: { start, startScreen, current, additive }.
    this._editorMarquee = null;
    // Arrasto do GRUPO inteiro: { pieces, inicio, feito }.
    this._editorGroupDrag = null;

    // Arrasto em andamento na caixa (criar / redimensionar / mover).
    this._boxDrag = null;

    // Caixa selecionada (clicada) com a ferramenta de caixa: a roda do mouse a redimensiona.
    this._selectedBox = null;

    // Mesma ideia de _boxDrag/_selectedBox, só que para os outros dois
    // elementos de desenho (reta e elipse) — ver _onCanvasMouseDown/
    // _updateEllipseDrag/_updateLineDrag.
    this._ellipseDrag = null;
    this._selectedEllipse = null;
    this._lineDrag = null;
    this._selectedLine = null;

    // Tamanho usado ao INSERIR uma caixa nova (clique simples, sem arrastar).
    // Com a ferramenta "Caixa" ativa e NENHUMA caixa selecionada, a roda do
    // mouse ajusta este tamanho (em vez de redimensionar uma caixa já
    // colocada) — assim dá pra escolher o tamanho antes de inserir, não só
    // depois (ver _onCanvasWheel/_resizeDefaultBoxByWheel).
    this._boxDefaultWidth = BOX_DEFAULT_WIDTH;
    this._boxDefaultHeight = BOX_DEFAULT_HEIGHT;

    // true quando a versão atual das peças já foi baixada via "Baixar componente".
    this._downloaded = true;

    // Identifica a sessão de edição atual (novo componente ou edição de um existente).
    this._currentComponentId = null;

    // Presente quando se está editando um componente já existente (em vez de criar um novo).
    this._editTarget = null;

    // Como o componente estava quando o editor abriu (texto JSON do
    // instantâneo) — é para onde o botão "Cancelar" volta (ver _cancel).
    // v0.195: antes guardava só os IDS que já existiam, e Cancelar apenas
    // tirava as peças novas: o que tinha sido movido, apagado ou trocado (por
    // exemplo ao carregar outro "Tipo") ficava.
    this._openBaseline = null;

    // Registro de todo componente já concluído ("Pronto") nesta página:
    // id -> { name, downloaded }. Usado para avisar sobre componentes não baixados.
    this._registry = new Map();

    // Chamado com a definição do componente quando o usuário clica em "Pronto"
    // (apenas para componentes novos; edições usam o callback passado a openForEdit).
    this.onFinish = null;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onBeforeUnload = this._onBeforeUnload.bind(this);
    window.addEventListener('beforeunload', this._onBeforeUnload);

    this._buildDom();

    // Desfazer/Refazer PRÓPRIO do editor (ver history.js) — pilha
    // COMPLETAMENTE separada da grade principal (aqui: this._undoManager;
    // lá: undoManager, em main.js). As duas instâncias de UndoManager não
    // sabem uma da outra; Ctrl+Z aqui dentro do editor nunca mexe na grade
    // por trás, e vice-versa (ver o guard em main.js que ignora o atalho
    // global enquanto this.overlay estiver "open"). snapshotFn/restoreFn
    // reaproveitam o mesmo par já usado por "Baixar componente"/reabrir
    // para edição (_buildCenteredDefinition/_loadDefinition), no modo
    // "instantâneo": tudo exatamente onde está na tela, sem recentralizar.
    this._undoManager = new UndoManager(() => this._instantaneo(), (data) => this._restaurar(data));
  }

  /** Tudo que há no editor agora, para o Desfazer e o Cancelar. */
  _instantaneo() { return this._buildCenteredDefinition({ instantaneo: true }); }

  _restaurar(data) {
    this._clearStalePieceState();
    this._editorSelection.clear(); // as peças vão ser recriadas: a seleção apontaria para as antigas
    this._selectedLine = null; this._selectedBox = null; this._selectedEllipse = null; this._selectedContact = null; this._selectedNodeObj = null;
    const quadro = this._activeKeyframeIndex; const anim = this._activeAnimationId;
    this._loadDefinition(data);
    if (quadro > 0 || anim !== this._activeAnimationId) { // continua no quadro-chave em que se estava
      if (this.animations.some((a) => a.id === anim)) this._activeAnimationId = anim;
      this._activeKeyframeIndex = Math.min(quadro, this._activeAnimation().frameCount - 1);
      this._refreshAnimList(); this._refreshAnimTimelineInputs(); this._renderAnimStrip(); this._applyKeyframeDisplay(this._activeKeyframeIndex);
    }
    this._markDirty();
    this._render();
  }

  /**
   * Rótulo genérico para o Histórico (ver history.js), baseado só na
   * ferramenta ativa no momento — usado pelos pontos de gravação
   * "guarda-chuva" (mousedown/click) que cobrem várias peças diferentes de
   * uma vez, sem saber ainda se o gesto vai inserir, mover ou fechar algo.
   */
  _activePieceLabel() {
    const names = {
      select: 'Seleção feita',
      terminal: 'Terminal movido',
      contact: 'Fio do componente modificado',
      resistor: 'Resistor modificado',
      capacitor: 'Capacitor modificado',
      indutor: 'Indutor modificado',
      came: 'Came modificada',
      diodo: 'Diodo modificado',
      and: 'Porta E modificada',
      or: 'Porta OU modificada',
      not: 'Porta NÃO modificada',
      source: 'Fonte modificada',
      name: 'Nome reposicionado',
      text: 'Texto modificado',
      timer: 'Temporizador modificado',
      erase: 'Peça apagada',
      box: 'Caixa modificada',
      line: 'Reta modificada',
      ellipse: 'Elipse modificada',
    };
    return names[this.activePiece] || 'Peça modificada';
  }

  /**
   * Chamado ANTES de qualquer ação que insira/apague/mova uma peça no
   * editor. "label" é o texto que aparece na janela de Histórico própria do
   * editor (ver createHistoryAction/showHistoryDialog, history.js) — cai
   * num rótulo genérico se quem chamou não passar nada.
   */
  _recordEditorUndo(label) {
    if (!this._undoManager) return;
    this._undoManager.record(label);
    this._syncUndoRedoButtons();
  }

  /** Guarda como o componente está ao abrir (ver this._openBaseline). */
  _captureOpenBaseline() { this._openBaseline = JSON.stringify(this._instantaneo()); }

  /** true se alguma coisa mudou desde que o editor abriu. */
  _hasPendingAdditions() { return !!this._openBaseline && JSON.stringify(this._instantaneo()) !== this._openBaseline; }

  /** Botão "Cancelar": volta ao que era quando o editor abriu. Dá para desfazer (Ctrl+Z). */
  _cancel() {
    if (!this._hasPendingAdditions()) return;
    this._recordEditorUndo('Alterações canceladas');
    this._restaurar(JSON.parse(this._openBaseline));
    this._syncCancelButton();
  }

  /**
   * Limpa qualquer referência a uma peça que não exista mais em nenhum dos
   * arrays (ver _cancel) — seleção atual, arrasto/desenho em andamento,
   * ghost pendente — para não deixar nenhum resquício desenhado na tela.
   */
  _clearStalePieceState() {
    if (this._selectedLine && !this.lines.includes(this._selectedLine)) this._selectedLine = null;
    if (this._selectedBox && !this.boxes.includes(this._selectedBox)) this._selectedBox = null;
    if (this._selectedEllipse && !this.ellipses.includes(this._selectedEllipse)) this._selectedEllipse = null;
    if (this._selectedContact && !this.contacts.includes(this._selectedContact)) this._selectedContact = null;
    if (this._selectedNodeObj && !this.nodes.includes(this._selectedNodeObj)) this._selectedNodeObj = null;

    if (this._editorSelection) {
      Array.from(this._editorSelection).forEach((piece) => {
        if (!this._allSelectablePieces().includes(piece)) this._editorSelection.delete(piece);
      });
    }

    // Qualquer arrasto/desenho "em andamento" no momento do Cancelar não faz
    // mais sentido (a peça pendente pode ter acabado de ser removida) —
    // encerra tudo, sem deixar nada "pela metade" na tela.
    this._editorGroupDrag = null;
    this._editorMarquee = null;
    this._moving = null;
    this._boxDrag = null;
    this._ellipseDrag = null;
    this._lineDrag = null;
    this._contactStartId = null;
    this._contactPath = [];
    this._branchOrigin = null;
    this._resistorStartId = null;
    this._diodeStartId = null;
    this._gatePendingIds = [];
    this._followingContactBreak = null;
    this._activeContactBreak = null;
  }

  /** Botão/atalho "Desfazer" do editor — só mexe no que foi feito AQUI, nunca na grade principal. */
  _undo() {
    this._undoManager.undo();
    this._syncUndoRedoButtons();
  }

  /** Botão/atalho "Refazer" do editor. */
  _redo() {
    this._undoManager.redo();
    this._syncUndoRedoButtons();
  }

  /** Habilita/desabilita os botões "Desfazer"/"Refazer" do editor conforme o que há nas pilhas. */
  _syncUndoRedoButtons() {
    if (this._undoBtn) this._undoBtn.disabled = !this._undoManager.canUndo();
    if (this._redoBtn) this._redoBtn.disabled = !this._undoManager.canRedo();
    this._syncCancelButton();
  }

  /**
   * Habilita/desabilita o botão "Cancelar" — só faz sentido clicável quando
   * há alguma peça adicionada desde que o editor foi aberto (ver
   * _hasPendingAdditions/_openBaseline).
   */
  _syncCancelButton() {
    if (!this._cancelBtn) return;
    this._cancelBtn.disabled = !this._hasPendingAdditions();
  }

  /** Nomes dos componentes já criados que ainda não foram baixados. */
  _pendingComponentNames() {
    const names = [];
    for (const entry of this._registry.values()) {
      if (!entry.downloaded) names.push(entry.name);
    }

    // Peças desenhadas nesta sessão que ainda não viraram um componente ("Pronto")
    // e ainda não foram baixadas também contam como trabalho pendente.
    const hasPieces = this.terminals.length > 0 || this.boxes.length > 0 || this.contacts.length > 0 || this.sources.length > 0 || this.texts.length > 0 || this.timers.length > 0;
    const alreadyRegistered = this._currentComponentId && this._registry.has(this._currentComponentId);
    if (hasPieces && !this._downloaded && !alreadyRegistered) {
      const name = (this.nameInput && this.nameInput.value || 'Componente').trim() || 'Componente';
      names.push(name);
    }

    return names;
  }

  hasUnsavedWork() {
    return this._pendingComponentNames().length > 0;
  }

  _onBeforeUnload(e) {
    const pending = this._pendingComponentNames();
    if (pending.length > 0) {
      const message = `Você tem componentes criados que ainda não foram baixados: ${pending.join(', ')}.`;
      e.preventDefault();
      e.returnValue = message; // navegadores modernos ignoram o texto e mostram uma mensagem genérica
      return message;
    }
  }

  _markDirty() {
    this._downloaded = false;
    if (this._currentComponentId && this._registry.has(this._currentComponentId)) {
      this._registry.get(this._currentComponentId).downloaded = false;
    }
  }

  /**
   * "Criar componente": se já havia um componente NOVO em andamento (aberto
   * antes, fechado sem concluir — _currentComponentId setado e SEM
   * _editTarget, ou seja, não era uma edição), reabre exatamente como
   * estava. Só limpa e começa do zero se: é a 1ª vez, o componente anterior
   * já foi concluído/baixado (ver _finish(), que reseta os dois), ou a
   * sessão anterior era uma EDIÇÃO de um componente existente (contexto
   * diferente — "Criar componente" claramente quer outra coisa).
   */
  open(defaultName) {
    const wasEditingExisting = !!this._editTarget;
    if (wasEditingExisting || !this._currentComponentId) {
      this._editTarget = null;
      this.clear();
      this._currentComponentId = randomId();
      if (defaultName !== undefined) this.nameInput.value = defaultName;
      // Sessão de edição nova de verdade (não é reabrir a mesma coisa de
      // antes) — zera o desfazer/refazer do editor: não faz sentido "Ctrl+Z"
      // aqui trazer de volta peças de um componente ANTERIOR e já concluído.
      this._undoManager.undoStack = [];
      this._undoManager.redoStack = [];
      this._syncUndoRedoButtons();
      this._captureOpenBaseline();
      this._syncCancelButton();
    }
    this.overlay.classList.add('open');
    this._ensureFloatingPanel();
    document.addEventListener('keydown', this._onKeyDown);
    this._render();
  }

  /**
   * Painel flutuante redimensionável (cantos superior direito/inferior
   * esquerdo) e reposicionável pela barra de título — mesmo tratamento
   * estilo Blender já aplicado às janelas de Configurações e
   * Componentes (ver makeFloatingPanel, dialog.js). Chamado daqui (depois de
   * "open"/"openForEdit" já terem adicionado a classe "open" ao overlay),
   * NUNCA de _buildDom: lá o overlay ainda está com "display: none" (só vira
   * "flex" com a classe "open"), então getBoundingClientRect() dentro de
   * makeFloatingPanel pegaria um retângulo zerado. Só roda uma vez (ver
   * this._floatingPanelReady) — chamadas seguintes de open()/openForEdit()
   * não devem "resetar" o tamanho/posição que o usuário já ajustou.
   */
  _ensureFloatingPanel() {
    if (this._floatingPanelReady) return;
    this._floatingPanelReady = true;
    // contentSelector: ".ce-workspace" (canvas + lista de peças) — só essa
    // área rola quando o painel encolhe demais; cabeçalho, barras de
    // ferramentas e rodapé (undo/redo/Cancelar/Pronto) continuam sempre
    // visíveis e fora do fluxo de rolagem, em vez do painel inteiro rolar.
    const panel = this.overlay.querySelector('.ce-panel');
    makeFloatingPanel(panel, { contentSelector: '.ce-workspace', minWidth: 480, minHeight: 360 });
    // Quem move a janela é a barra de título, não o pontilhado do canto.
    const pontilhado = panel.querySelector('.fp-move-handle');
    if (pontilhado) pontilhado.remove();
    attachFloatingPanelMoveHandler(panel, panel.querySelector('.ce-titlebar'));
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(() => this._ajustarCanvas())).observe(this._workspaceEl);
    this._ajustarCanvas();
  }

  /** O desenho ocupa todo o espaço livre da janela (que é redimensionável), mantendo no meio o que estava no meio. */
  _ajustarCanvas() {
    const ws = this._workspaceEl; const lista = this._partsPanelEl;
    if (!ws || !ws.clientWidth) return;
    const w = Math.max(260, Math.floor(ws.clientWidth - lista.offsetWidth - 16)); const h = Math.max(200, Math.floor(ws.clientHeight - 2));
    if (Math.abs(w - this.canvas.width) < 2 && Math.abs(h - this.canvas.height) < 2) return;
    this._editorCamera.x += (w - this.canvas.width) / 2; this._editorCamera.y += (h - this.canvas.height) / 2;
    this.canvas.width = w; this.canvas.height = h; lista.style.height = `${h + 2}px`;
    this._render();
  }

  /** Câmera com a origem do componente no meio do desenho; "caber" escolhe o zoom que o mostra inteiro (até 200%). */
  _centralizarCamera(caber) {
    const { width, height } = this.canvas; const e = caber ? this._extensao() : null; const t = this.tamanho;
    const larg = Math.max(t.w || 0, e ? 2 * Math.max(e.maxX - CE_ORIGEM.x, CE_ORIGEM.x - e.minX) : 0) + 60; const alt = Math.max(t.h || 0, e ? 2 * Math.max(e.maxY - CE_ORIGEM.y, CE_ORIGEM.y - e.minY) : 0) + 60;
    const scale = Math.max(0.25, Math.min(caber ? 2 : 1, width / larg, height / alt));
    this._editorCamera = { x: width / 2 - CE_ORIGEM.x * scale, y: height / 2 - CE_ORIGEM.y * scale, scale };
  }

  /**
   * Reabre o editor pré-carregado com um componente já existente, para
   * alterá-lo. Se já estávamos editando ESSE MESMO componente antes (fechado
   * sem concluir), reabre com o que já tinha sido feito, em vez de recarregar
   * do zero a partir de "definition" (que ficaria desatualizada em relação
   * às edições ainda não salvas). Editar um componente DIFERENTE do que
   * estava em andamento descarta o anterior (não há como editar dois ao
   * mesmo tempo neste editor).
   */
  openForEdit(definition, onSave) {
    const resuming = this._editTarget && this._currentComponentId === definition.id;
    if (!resuming) {
      this.clear();
      this._currentComponentId = definition.id;
      this._loadDefinition(definition);
      this._centralizarCamera(true);
      // Mesmo motivo do open(): editar um componente DIFERENTE do que estava
      // em andamento não deve herdar o desfazer/refazer do anterior.
      this._undoManager.undoStack = [];
      this._undoManager.redoStack = [];
      this._syncUndoRedoButtons();
      this._captureOpenBaseline();
      this._syncCancelButton();
    }
    this._editTarget = { onSave };
    this.overlay.classList.add('open');
    this._ensureFloatingPanel();
    document.addEventListener('keydown', this._onKeyDown);
    this._render();
  }

  _loadDefinition(definition) {
    const offsetX = CE_ORIGEM.x;
    const offsetY = CE_ORIGEM.y;
    // Antes de criar qualquer peça: um id novo (peça salva sem id, nós de uma
    // fonte antiga) não pode repetir um id que ainda vai ser lido.
    this._contarIds(definition);
    // Campos que o editor não conhece vão junto na peça e voltam ao salvar.
    const comExtras = (peca, cru, tipo) => { const r = camposExtras(cru, CAMPOS_PECA[tipo]); if (r) peca.extras = r; return peca; };

    this.nameInput.value = definition.name || 'Componente';
    this.terminals = (definition.terminals || []).map((t) => comExtras(new Terminal(t.id, t.x + offsetX, t.y + offsetY, t.role), t, 'terminal'));
    this.nodes = (definition.nodes || []).map((n) => comExtras(new Node(n.id || this._nextNodeId(), n.x + offsetX, n.y + offsetY), n, 'no'));
    this.timers = (definition.timers || []).map((t) => {
      const timer = new TimerPiece(t.id || this._nextTimerId(), t.x + offsetX, t.y + offsetY, t.nodeAId, t.nodeBId);
      timer.activationMs = typeof t.activationMs === 'number' && t.activationMs > 0 ? t.activationMs : 150;
      timer.rotation = typeof t.rotation === 'number' ? t.rotation : 0;
      return timer;
    });

    // As animações são montadas ANTES dos elementos de desenho, pois
    // _importKeyframes precisa do id da 1ª animação para migrar um
    // eventual formato antigo (uma linha do tempo só, sem "animations").
    this.animations = this._animationsFromRawData(definition);
    this._activeAnimationId = this.animations[0].id;
    const legacyAnimId = this.animations[0].id;

    this.boxes = (definition.boxes || []).map((b) => {
      const box = new ComponentBox(b.id || this._nextBoxId(), b.x + offsetX, b.y + offsetY, b.width, b.height);
      box.color = b.color || null;
      box.strokeWidth = typeof b.strokeWidth === 'number' ? b.strokeWidth : null;
      box.filled = !!b.filled;
      box.fillColor = b.fillColor || null;
      box.dashed = !!b.dashed;
      box.keyframes = this._importKeyframes(b.keyframes, offsetX, offsetY, ['x', 'y', 'width', 'height'], legacyAnimId);
      return comExtras(box, b, 'forma');
    });
    // "curves" (Linha curva, component-toolbar-linha.js) são retas curvadas
    // guardadas em outra lista: aqui viram retas como as outras (emCurves).
    const curvas = definition.curves || [];
    this.lines = [...(definition.lines || []), ...curvas].map((l) => {
      const line = new DrawLine(
        l.id || this._nextLineId(), l.x1 + offsetX, l.y1 + offsetY, l.x2 + offsetX, l.y2 + offsetY,
        typeof l.cx1 === 'number' ? l.cx1 + offsetX : null,
        typeof l.cy1 === 'number' ? l.cy1 + offsetY : null,
        typeof l.cx2 === 'number' ? l.cx2 + offsetX : null,
        typeof l.cy2 === 'number' ? l.cy2 + offsetY : null,
      );
      if (curvas.includes(l)) line.emCurves = true;
      line.color = l.color || null;
      line.strokeWidth = typeof l.strokeWidth === 'number' ? l.strokeWidth : null;
      line.dashed = !!l.dashed;
      line.arrowStyle = l.arrowStyle || null;
      line.arrowSize = typeof l.arrowSize === 'number' ? l.arrowSize : null;
      line.keyframes = this._importKeyframes(l.keyframes, offsetX, offsetY, ['x1', 'y1', 'x2', 'y2'], legacyAnimId);
      return comExtras(line, l, 'reta');
    });
    this.ellipses = (definition.ellipses || []).map((el) => {
      const ellipse = new DrawEllipse(el.id || this._nextEllipseId(), el.x + offsetX, el.y + offsetY, el.width, el.height);
      ellipse.color = el.color || null;
      ellipse.strokeWidth = typeof el.strokeWidth === 'number' ? el.strokeWidth : null;
      ellipse.filled = !!el.filled;
      ellipse.fillColor = el.fillColor || null;
      ellipse.dashed = !!el.dashed;
      ellipse.keyframes = this._importKeyframes(el.keyframes, offsetX, offsetY, ['x', 'y', 'width', 'height'], legacyAnimId);
      return comExtras(ellipse, el, 'forma');
    });
    this.texts = (definition.texts || []).map((t) => {
      const text = new DrawText(t.id || this._nextTextId(), t.x + offsetX, t.y + offsetY, t.text || 'Texto');
      text.fontFamily = t.fontFamily || 'sans-serif';
      text.fontSize = typeof t.fontSize === 'number' && t.fontSize > 0 ? t.fontSize : 14;
      text.bold = !!t.bold;
      text.italic = !!t.italic;
      text.align = t.align || 'center';
      text.color = t.color || null;
      return comExtras(text, t, 'texto');
    });
    this._activeKeyframeIndex = 0;
    this._refreshAnimList();
    this._refreshAnimTimelineInputs();
    this._renderAnimStrip();
    this.contacts = (definition.contacts || []).map((c) => comExtras(new Contact(
      c.id || this._nextContactId(),
      c.from, c.to,
      Array.isArray(c.path) ? c.path.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY })) : [],
      c.name || null,
    ), c, 'contato'));

    // Resistores, capacitores, indutores, cames, diodos e portas: TODA entrada
    // vira uma peça — as dos componentes de fábrica (só { a, b, ohms }, sem
    // peça) eram invisíveis aqui e não havia como editá-las. A ordem é mantida:
    // o ajuste próprio de uma instância na grade (resistorOhmsOverride[i]) é por
    // posição. "a"/"b" podem ser o id ou o PAPEL do terminal ("coilA"): a forma
    // original é devolvida ao salvar (refA/refB).
    const acha = (ref) => (this.terminals.find((t) => t.id === ref) || this.terminals.find((t) => t.role === ref) || { id: ref }).id;
    // Arquivos até a 0.194 traziam as peças à parte (resistorPieces...) E repetidas na lista: daqui saem só o id e o nome.
    const antiga = (lista, bate) => { const i = lista.findIndex(bate); return i >= 0 ? lista.splice(i, 1)[0] : null; };
    const ligar = (p, cru, a, b) => { if (p.fromId !== a) p.refA = a; if (p.toId !== b) p.refB = b; return comExtras(p, cru, 'ligacao'); };
    this.resistorPieces = [];
    const novaLigacao = (tipo, r, a, b, velha) => {
      const p = new ResistorPiece((velha && velha.id) || r.id || this._nextResistorId(), acha(a), acha(b), r[LIGACOES[tipo].campo], (velha && velha.name) || r.name || null, tipo);
      if (tipo === 'came') { p.de = Number(r.from) || 0; p.ate = Number(r.to) || 0; }
      this.resistorPieces.push(ligar(p, r, a, b));
    };
    const rVelhas = (definition.resistorPieces || []).slice();
    (definition.resistors || []).forEach((r) => novaLigacao('resistor', r, r.a, r.b, antiga(rVelhas, (p) => p.from === r.a && p.to === r.b && p.ohms === r.ohms)));
    rVelhas.forEach((p) => novaLigacao('resistor', { ohms: p.ohms }, p.from, p.to, p));
    ['capacitor', 'indutor', 'came'].forEach((tipo) => (definition[LIGACOES[tipo].lista] || []).forEach((r) => novaLigacao(tipo, r, r.a, r.b)));

    const dVelhas = (definition.diodePieces || []).slice();
    const novoDiodo = (d, a, b, velha) => {
      const p = new DiodePiece((velha && velha.id) || d.id || this._nextDiodeId(), acha(a), acha(b), typeof d.dropVoltage === 'number' ? d.dropVoltage : 0.7, (velha && velha.name) || d.name || null);
      p.ohms = d.ohms > 0 ? d.ohms : 0; return ligar(p, d, a, b);
    };
    this.diodePieces = (definition.diodes || []).map((d) => novoDiodo(d, d.a, d.b, antiga(dVelhas, (p) => p.from === d.a && p.to === d.b && p.dropVoltage === d.dropVoltage)));
    dVelhas.forEach((p) => this.diodePieces.push(novoDiodo({ dropVoltage: p.dropVoltage }, p.from, p.to, p)));

    const gVelhas = (definition.gatePieces || []).slice();
    const novaPorta = (g, velha) => comExtras(new GatePiece((velha && velha.id) || g.id || this._nextGateId(), g.type, (g.inputs || []).map(acha), acha(g.output), (velha && velha.name) || g.name || null), g, 'porta');
    this.gatePieces = (definition.gates || []).map((g) => novaPorta(g, antiga(gVelhas, (p) => p.type === g.type && p.output === g.output && JSON.stringify(p.inputs) === JSON.stringify(g.inputs))));
    gVelhas.forEach((p) => this.gatePieces.push(novaPorta({ type: p.type, inputs: p.inputs, output: p.output }, p)));

    this.sources = (definition.sources || []).map((s) => {
      const fonte = new PowerSource(s.id || this._nextSourceId(), s.x + offsetX, s.y + offsetY, s.voltage, s.type, s.nodeAId, s.nodeBId);
      fonte.wave = s.wave || null; fonte.freq = typeof s.freq === 'number' ? s.freq : null; fonte.offset = typeof s.offset === 'number' ? s.offset : null;
      return comExtras(fonte, s, 'fonte');
    });
    this.sources.forEach((s) => this._migrateLegacySourceNodes(s));
    this.namePos = definition.namePosition
      ? { x: definition.namePosition.x + offsetX, y: definition.namePosition.y + offsetY }
      : null;
    // Antes do fluxo de cards (que mostra o tipo e os parâmetros dele).
    this.kind = definition.kind || null;
    this.workingVoltage = typeof definition.workingVoltage === 'number' ? definition.workingVoltage : null;
    this.activationMs = typeof definition.activationMs === 'number' && definition.activationMs > 0 ? definition.activationMs : null;
    this.switchDefaultOn = !!definition.defaultOn;
    this.extras = camposExtras(definition, CAMPOS_DEFINICAO) || {};
    this.logicRules = Array.isArray(definition.logicRules) ? JSON.parse(JSON.stringify(definition.logicRules)) : []; // cópia funda: "when" pode ser uma lista de listas (OU)
    this.logicScript = definition.logicScript || '';
    this.drawScript = definition.drawScript || '';
    // Componente salvo ANTES do ajuste em _autoSyncDrawScript pode ter
    // ficado com um script "gerado automaticamente" (marca d'água — ver
    // AUTO_GENERATED_DRAWSCRIPT_MARKER, em tools.js) travado ali, de quando
    // inserir/apagar uma peça sobrescrevia sozinho o desenho de elementos
    // JÁ animados por quadro-chave — drawComponentShape já ignora isso na
    // grade (ver lá), mas aproveita para limpar aqui também, assim da
    // próxima vez que o componente for salvo o arquivo fica limpo de
    // verdade, sem precisar apagar nada à mão no painel "Script".
    if (this.drawScript.startsWith(AUTO_GENERATED_DRAWSCRIPT_MARKER) && definitionHasAnimatedDrawElements(definition)) {
      this.drawScript = '';
    }
    // Cards: um por peça mais o de Lógica. Os blocos de código ou estão na
    // ordem salva (pieceOrder com entradas "code": código e peças juntos) ou são
    // um texto só em drawScript (só o código desenha — os componentes de fábrica).
    const ordem = (definition.pieceOrder || []).filter(Boolean);
    const codigoNaOrdem = ordem.some((e) => e.kind === 'code');
    this.soCodigo = typeof definition.__soCodigo === 'boolean' ? definition.__soCodigo : (!codigoNaOrdem && !!this.drawScript.trim());
    this._scriptBlocks =this._scriptBlocksFromDrawScript(codigoNaOrdem ? '' : this.drawScript);
    this._applyPieceOrderFromDefinition(ordem);
    this._rebuildDrawScriptFromBlocks();

    this._origemFixa = typeof definition.__origemFixa === 'boolean' ? definition.__origemFixa : true;
    if (definition.__tamanho) this.tamanho = { ...definition.__tamanho };
    else {
      const auto = this._tamanhoDasPecas(CE_ORIGEM); const guarda = (v, a) => (typeof v === 'number' && v > 0 && (v > a + 0.01 || (this.drawScript.trim() && v > a - 0.01)) ? v : null);
      this.tamanho = { w: guarda(definition.width, auto.w), h: guarda(definition.height, auto.h) };
    }
    this._renderScriptFlow();
    this._downloaded = true;
  }

  /** Ajusta os contadores de id para nenhum id novo repetir um dos que estão em "d" (uma definição). */
  _contarIds(d) {
    const maior = (prefixo, ...listas) => listas.reduce((m, lista) => (lista || []).reduce((n, p) => { const r = new RegExp(`^${prefixo}(\\d+)$`).exec((p && p.id) || ''); return r ? Math.max(n, Number(r[1])) : n; }, m), 0);
    this._terminalCounter = maior('t', d.terminals); this._nodeCounter = maior('n', d.nodes); this._contactCounter = maior('c', d.contacts);
    this._resistorCounter = maior('r', d.resistorPieces, d.resistors, d.capacitors, d.inductors, d.cams); this._diodeCounter = maior('d', d.diodePieces, d.diodes); this._gateCounter = maior('g', d.gatePieces, d.gates);
    this._lineCounter = maior('l', d.lines, d.curves); this._textCounter = maior('tx', d.texts); this._timerCounter = maior('tm', d.timers);
    this._boxCounter = maior('b', d.boxes); this._ellipseCounter = maior('el', d.ellipses); this._sourceCounter = maior('src', d.sources);
  }

  /** Ponto (terminal ou nó) com este id, ou undefined. */
  _ponto(id) { return this.terminals.find((t) => t.id === id) || this.nodes.find((n) => n.id === id); }

  /** Até onde vão as peças, nas coordenadas do editor: { minX, maxX, minY, maxY }, ou null se não há nenhuma. */
  _extensao() {
    const xs = []; const ys = []; const por = (x, y) => { if (Number.isFinite(x) && Number.isFinite(y)) { xs.push(x); ys.push(y); } };
    [...this.boxes, ...this.ellipses].forEach((el) => { const b = el.repouso || el; por(b.x, b.y); por(b.x + b.width, b.y + b.height); });
    this.lines.forEach((el) => { const l = el.repouso || el; por(l.x1, l.y1); por(l.x2, l.y2); });
    this.texts.forEach((t) => { const r = this._textBoxSize(t); por(r.left, r.top); por(r.left + r.width, r.top + r.height); });
    [...this.terminals, ...this.nodes, ...this.sources].forEach((p) => por(p.x, p.y));
    this.contacts.forEach((c) => c.path.forEach((p) => por(p.x, p.y)));
    return xs.length ? { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) } : null;
  }

  /** Largura e altura que cobrem todas as peças a partir da origem "o" (a caixa do componente é centrada nela). */
  _tamanhoDasPecas(o) {
    const e = this._extensao(); if (!e) return { w: 0, h: 0 };
    return { w: 2 * Math.max(e.maxX - o.x, o.x - e.minX), h: 2 * Math.max(e.maxY - o.y, o.y - e.minY) };
  }

  /**
   * Fecha o editor SEM apagar o que estava sendo feito — só esconde a janela
   * e reseta o estado de interação passageiro (arrasto, seleção etc.). As
   * peças (terminais, contatos, desenho, animações, tudo) continuam vivas em
   * memória, e _currentComponentId/_editTarget continuam apontando para a
   * mesma sessão (novo componente OU edição de um já existente) — assim,
   * reabrir o editor depois (tanto por "Criar componente" quanto pelo selo de
   * "editar" do MESMO componente) volta exatamente de onde parou, em vez de
   * reiniciar do zero. Só "Limpar" (clear()) ou concluir/trocar de componente
   * (ver open()/openForEdit()/_finish()) descartam o que estava ali.
   */
  close() {
    this.overlay.classList.remove('open');
    document.removeEventListener('keydown', this._onKeyDown);
    this.activePiece = null;
    this._contactStartId = null;
    this._contactPath = [];
    this._branchOrigin = null;
    this._moving = null;
    this._boxDrag = null;
    this._selectedBox = null;
    this._ellipseDrag = null;
    this._selectedEllipse = null;
    this._lineDrag = null;
    this._selectedLine = null;
    this._selectedContact = null;
    this._selectedNodeObj = null;
    this._followingContactBreak = null;
    this._activeContactBreak = null;
    this._syncPieceButtons();
  }

  clear() {
    this.extras = {};
    this.tamanho = { w: null, h: null };
    this.soCodigo = false;
    this._origemFixa = false;
    this.terminals = [];
    this.nodes = [];
    this.contacts = [];
    this.resistorPieces = [];
    this.diodePieces = [];
    this.gatePieces = [];
    this.boxes = [];
    this.lines = [];
    this.ellipses = [];
    this.texts = [];
    this.sources = [];
    this.timers = [];
    this.animations = [this._makeAnimation('Animação 1')];
    this._activeAnimationId = this.animations[0].id;
    this._activeKeyframeIndex = 0;
    this._refreshAnimList();
    this._refreshAnimTimelineInputs();
    this._renderAnimStrip();
    this.namePos = null;
    if (this._nameInlineInput) {
      this._nameInlineInput.remove();
      this._nameInlineInput = null;
    }
    this.drawScript = '';
    this._scriptBlocks = this._scriptBlocksFromDrawScript('');
    this._renderScriptFlow();
    this._setScriptPanelOpen(false);
    this.kind = null;
    this.workingVoltage = null;
    this.activationMs = null;
    this.switchDefaultOn = false;
    this.logicRules = [];
    this.logicScript = '';
    this._contarIds({});
    this._contactStartId = null;
    this._contactPath = [];
    this._branchOrigin = null;
    this._moving = null;
    this._boxDrag = null;
    this._selectedBox = null;
    this._ellipseDrag = null;
    this._selectedEllipse = null;
    this._lineDrag = null;
    this._selectedLine = null;
    this._boxDefaultWidth = BOX_DEFAULT_WIDTH;
    this._boxDefaultHeight = BOX_DEFAULT_HEIGHT;
    this._selectedContact = null;
    this._selectedNodeObj = null;
    this._followingContactBreak = null;
    this._activeContactBreak = null;
    this._downloaded = true;
    this._centralizarCamera();
    this._render();
  }

  _onKeyDown(e) {
    // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y: desfazer/refazer PRÓPRIO deste editor
    // (ver this._undoManager) — histórico completamente separado da grade
    // principal (ver o guard equivalente em main.js, que ignora o atalho de
    // lá enquanto this.overlay estiver "open"). Ignorado com o foco num
    // campo de texto/número/seleção, para não atrapalhar o desfazer nativo
    // do próprio campo (ex.: digitando dentro de um <input> do formulário).
    const tag = document.activeElement && document.activeElement.tagName;
    const inTextField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (!inTextField && (e.ctrlKey || e.metaKey)) {
      const key = e.key.toLowerCase();
      if (key === 'z' && e.shiftKey) {
        e.preventDefault();
        this._undo();
        return;
      }
      if (key === 'z') {
        e.preventDefault();
        this._undo();
        return;
      }
      if (key === 'y') {
        e.preventDefault();
        this._redo();
        return;
      }
      // Copiar/Recortar/Colar: agem sobre a seleção múltipla do "Selecionar"
      // (ver this._editorSelection) — área de transferência PRÓPRIA do
      // editor (window._editorClipboard), separada da grade principal.
      if (key === 'c') {
        e.preventDefault();
        this._copyEditorSelection(false);
        return;
      }
      if (key === 'x') {
        e.preventDefault();
        this._copyEditorSelection(true);
        return;
      }
      if (key === 'v') {
        e.preventDefault();
        const pasted = this._pasteEditorClipboard();
        if (pasted.length) {
          this._editorSelection.clear();
          pasted.forEach((p) => this._editorSelection.add(p));
        }
        return;
      }
    }

    if (!inTextField && e.key === 'Delete' && this._editorSelection.size > 0) {
      e.preventDefault();
      this._deleteEditorSelection();
      return;
    }

    if (e.key !== 'Escape') return;

    if (this._editorSelection.size > 0) {
      this._editorSelection.clear();
      this._render();
      return;
    }
    if (this._moving) {
      this._cancelMoving();
      this._render();
      return;
    }
    if (this._boxDrag || this._ellipseDrag || this._lineDrag || this._editorGroupDrag) {
      this._boxDrag = null; this._ellipseDrag = null; this._lineDrag = null; this._editorGroupDrag = null;
      this._undo(); // o clique que começou o arrasto gravou como estava antes dele
      return;
    }
    if (this._contactStartId || this._branchOrigin) {
      // contato novo (a partir de um terminal, de um nó, ou de uma quebra
      // "candidata" a virar nó — ver _branchOrigin) ainda em desenho: cancela
      // tudo, inclusive as quebras já colocadas. Se era uma quebra candidata,
      // ela NÃO vira nó (a promoção só acontece ao fechar de verdade em
      // outro terminal/nó — ver _handleContactClick).
      this._contactStartId = null;
      this._branchOrigin = null;
      this._contactPath = [];
      this._render();
      return;
    }
    if (this._followingContactBreak) {
      // ainda nem foi fixada: cancela a inserção por completo
      const { contact, index } = this._followingContactBreak;
      contact.path.splice(index, 1);
      this._followingContactBreak = null;
      if (this._activeContactBreak && this._activeContactBreak.contact === contact && this._activeContactBreak.index === index) {
        this._activeContactBreak = null;
      }
      this._markDirty();
      this._render();
      return;
    }
    if (this._activeContactBreak) {
      // quebra selecionada/ativa (recém-inserida ou já existente): Esc a remove
      const { contact, index } = this._activeContactBreak;
      contact.path.splice(index, 1);
      this._activeContactBreak = null;
      this._markDirty();
      this._render();
      return;
    }
    if (this._selectedContact) {
      this._setSelectedContact(null);
      this._render();
      return;
    }
    this.close();
  }

  _buildDom() {
    const overlay = document.createElement('div');
    overlay.id = 'component-editor-overlay';
    overlay.innerHTML = `
      <div class="ce-panel">
        <div class="ce-titlebar" title="Arraste para mover a janela">
          <span class="ce-titlebar-text">Criar componente</span>
          <button type="button" class="ce-close-btn" title="Fechar — o que foi feito fica guardado até você concluir ou limpar">&times;</button>
        </div>
        <div class="ce-main-split">
        <div class="ce-main-left">
        <div class="ce-header">
          <label class="ce-name-label">Nome <input type="text" class="ce-name-input" placeholder="Nome do componente" value="Novo componente" /></label>
          <label class="ce-name-label" title="Comportamento embutido na simulação: Relé move a haste, Chave liga com um clique, Lâmpada e LED acendem, Motor gira... 'Nenhum' usa só as peças e o card de Lógica">Tipo
            <select class="ce-kind-select"><option value="">Nenhum (só as peças e a Lógica)</option></select>
          </label>
        </div>
        <div class="ce-params"></div>
        <div class="ce-piece-toolbar">
          <span class="ce-group-label ce-group-label-circuit" title="Lógica elétrica: define COMO os terminais se ligam entre si — não é, por si só, um desenho na grade (o desenho é o que estiver na aba Desenho, ao lado)">Circuito</span>
          <button type="button" class="ce-vis-toggle-btn" data-vis-toggle="circuit" title="Mostrar/ocultar o grupo Circuito aqui no editor (só um filtro visual — não afeta o que é salvo nem a grade de simulação)">
            <svg viewBox="0 0 24 24" width="14" height="14">
              <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="#8bc34a" stroke-width="1.6"/>
              <circle cx="12" cy="12" r="2.6" fill="#8bc34a"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-circuit" data-piece="terminal" title="[Circuito] Terminal (clique novamente em um existente para mover; duplo-clique para definir o papel dele)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <circle cx="12" cy="12" r="6" fill="none" stroke="#4caf50" stroke-width="2"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-circuit ce-hidden-in-sim" data-piece="contact" title="[Circuito, não aparece na simulação] Contato entre terminais — a ligação elétrica em si (clique em um já existente para selecioná-lo; clique no traçado selecionado para adicionar uma quebra; arraste uma quebra para movê-la; clique — sem arrastar — numa quebra fixa começa um novo contato dali; clique num nó existente também começa um novo contato; um contato novo pode ser fechado num terminal, num nó, numa quebra fixa de outro contato, ou bem em cima do traçado de outro contato (mesmo sem quebra/nó ali) — em qualquer um desses casos, um nó de verdade só é criado se a ligação realmente se completar; duplo-clique nomeia o contato; Esc remove a quebra ativa ou cancela a ramificação pendente)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <line x1="6" y1="18" x2="18" y2="6" stroke="#8bc34a" stroke-width="2"/>
              <circle cx="6" cy="18" r="2.5" fill="#4caf50"/>
              <circle cx="18" cy="6" r="2.5" fill="#4caf50"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-circuit ce-hidden-in-sim" data-piece="resistor" title="[Circuito, não aparece na simulação] Resistor entre terminais/nós — ao contrário do Contato (fio ideal, sem resistência), os dois lados NÃO ficam presos na mesma tensão: vira uma entrada em 'resistors' (resistência configurável por duplo-clique), o mesmo mecanismo já usado pela bobina do relé. Clique num terminal/nó, depois em outro, para ligar; clique de novo no mesmo ponto cancela. Pode colocar vários no mesmo componente.">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M3 12h3l1.5-4 3 8 3-8 3 8 1.5-4H21" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-circuit ce-hidden-in-sim" data-piece="diodo" title="[Circuito, não aparece na simulação] Diodo entre terminais/nós — mesma ideia do Resistor (não funde as duas redes elétricas; vira uma entrada em 'diodes'), só que numa via SÓ: deixa passar tensão do 1º ponto clicado (ânodo) para o 2º (cátodo), nunca o contrário. Clique num terminal/nó (ânodo), depois em outro (cátodo), para ligar; clique de novo no mesmo ponto cancela.">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <line x1="3" y1="12" x2="8" y2="12" stroke="#e8a33d" stroke-width="1.6"/>
              <path d="M8 6v12l10-6z" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round"/>
              <line x1="18" y1="6" x2="18" y2="18" stroke="#e8a33d" stroke-width="1.6"/>
              <line x1="18" y1="12" x2="21" y2="12" stroke="#e8a33d" stroke-width="1.6"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-circuit ce-hidden-in-sim" data-piece="capacitor" title="[Circuito, não aparece na simulação] Capacitor entre dois terminais/nós: clique num, depois no outro; duplo-clique muda a capacitância. Clicar numa área vazia coloca um solto, com dois nós próprios.">${PIECE_CARD_ICONS.capacitor}</button>
          <button type="button" class="ce-piece-btn ce-group-circuit ce-hidden-in-sim" data-piece="indutor" title="[Circuito, não aparece na simulação] Indutor entre dois terminais/nós: clique num, depois no outro; duplo-clique muda a indutância. Clicar numa área vazia coloca um solto, com dois nós próprios.">${PIECE_CARD_ICONS.indutor}</button>
          <button type="button" class="ce-piece-btn ce-group-circuit ce-hidden-in-sim" data-piece="came" title="[Circuito, não aparece na simulação] Came: contato que o eixo do motor fecha num pedaço da volta (use com o tipo &quot;Motor com cames&quot;). Clique num terminal/nó, depois no outro; duplo-clique diz em que pedaço da volta ela fecha.">${PIECE_CARD_ICONS.came}</button>
          <button type="button" class="ce-piece-btn ce-group-circuit ce-hidden-in-sim" data-piece="and" title="[Circuito, não aparece na simulação] Porta lógica E, duas entradas — saída alta só quando AS DUAS entradas estão em nível alto (vira uma entrada em 'gates', avaliada a cada quadro). Clique nas 2 entradas, depois na saída, para ligar (clicar de novo na 1ª entrada cancela). Dá para colocar quantas portas quiser no mesmo componente.">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M6 5v14h4a7 7 0 0 0 0-14z" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round"/>
              <line x1="2" y1="8" x2="6" y2="8" stroke="#e8a33d" stroke-width="1.6"/>
              <line x1="2" y1="16" x2="6" y2="16" stroke="#e8a33d" stroke-width="1.6"/>
              <line x1="17" y1="12" x2="22" y2="12" stroke="#e8a33d" stroke-width="1.6"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-circuit ce-hidden-in-sim" data-piece="or" title="[Circuito, não aparece na simulação] Porta lógica OU, duas entradas — saída alta quando PELO MENOS UMA entrada está em nível alto (vira uma entrada em 'gates', avaliada a cada quadro). Clique nas 2 entradas, depois na saída, para ligar (clicar de novo na 1ª entrada cancela). Dá para colocar quantas portas quiser no mesmo componente.">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M4 5q6 1 6 7t-6 7q7 0 9-7t-9-7z" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round"/>
              <line x1="1.5" y1="8" x2="5" y2="8" stroke="#e8a33d" stroke-width="1.6"/>
              <line x1="1.5" y1="16" x2="5" y2="16" stroke="#e8a33d" stroke-width="1.6"/>
              <line x1="18" y1="12" x2="22" y2="12" stroke="#e8a33d" stroke-width="1.6"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-circuit ce-hidden-in-sim" data-piece="not" title="[Circuito, não aparece na simulação] Porta lógica NÃO (inversor), uma entrada — saída invertida (alta quando a entrada está baixa; vira uma entrada em 'gates'). Clique na entrada, depois na saída, para ligar (clicar de novo na entrada cancela). Dá para colocar quantas portas quiser no mesmo componente.">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M4 5v14l12-7z" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round"/>
              <circle cx="18.5" cy="12" r="2" fill="none" stroke="#e8a33d" stroke-width="1.6"/>
              <line x1="1.5" y1="12" x2="4" y2="12" stroke="#e8a33d" stroke-width="1.6"/>
              <line x1="20.5" y1="12" x2="22.5" y2="12" stroke="#e8a33d" stroke-width="1.6"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-circuit" data-piece="source" title="[Circuito] Fonte de tensão (clique para adicionar — vem com dois nós próprios, polo + e −, para ligar via Contato a terminais de verdade; clique em uma existente para editar tensão/tipo)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <circle cx="12" cy="12" r="7" fill="none" stroke="#4fc3f7" stroke-width="2"/>
              <line x1="7.5" y1="12" x2="10.5" y2="12" stroke="#4fc3f7" stroke-width="1.5"/>
              <line x1="9" y1="10.5" x2="9" y2="13.5" stroke="#4fc3f7" stroke-width="1.5"/>
              <line x1="13.5" y1="12" x2="16.5" y2="12" stroke="#4fc3f7" stroke-width="1.5"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-circuit ce-hidden-in-sim" data-piece="timer" title="[Circuito, não aparece na simulação] Temporizador (clique para inserir na grade — vem com dois nós próprios para ligar a outros terminais; clique num já existente para arrastá-lo; duplo-clique define o tempo de ativação dele; dá para colocar vários no mesmo componente)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <circle cx="12" cy="13" r="8" fill="none" stroke="#4fc3f7" stroke-width="1.5"/>
              <path d="M12 8v5l4 2" stroke="#4fc3f7" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M9.5 2h5" stroke="#4fc3f7" stroke-width="1.5" stroke-linecap="round"/>
              <path d="M12 2v2" stroke="#4fc3f7" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </button>
          <span class="ce-toolbar-divider"></span>
          <button type="button" class="ce-piece-btn" data-piece="select" title="Selecionar (arraste um retângulo vazio pra selecionar várias peças de uma vez — de qualquer grupo; Shift+clique soma/tira uma peça da seleção; arraste uma peça já selecionada pra mover o grupo inteiro junto; Ctrl+C/Ctrl+X/Ctrl+V copiam/recortam/colam a seleção; Delete a apaga)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M5 3l5.5 15.5 2.2-6.3 6.3-2.2z" fill="none" stroke="#e8a33d" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-piece-btn-erase" data-piece="erase" title="Borracha (apagar peça, de qualquer grupo)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <rect x="5" y="10" width="14" height="8" rx="1.5" fill="none" stroke="#e05252" stroke-width="1.5" transform="rotate(-25 12 14)"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-script-btn" title="Script (circuito, desenho customizado via código e a lógica do componente, tudo junto num só fluxo de flash cards + código à mão)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M8 5L3 12l5 7" stroke="#9c9cff" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M16 5l5 7-5 7" stroke="#9c9cff" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
        <div class="ce-piece-toolbar ce-draw-toolbar">
          <span class="ce-group-label ce-group-label-visual" title="Desenho e animação: exatamente o que aparece desenhado na grade de simulação">Desenho</span>
          <button type="button" class="ce-vis-toggle-btn" data-vis-toggle="drawing" title="Mostrar/ocultar o grupo Desenho aqui no editor (só um filtro visual — não afeta o que é salvo nem a grade de simulação)">
            <svg viewBox="0 0 24 24" width="14" height="14">
              <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="#9c9cff" stroke-width="1.6"/>
              <circle cx="12" cy="12" r="2.6" fill="#9c9cff"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-visual" data-piece="name" title="[Desenho] Caixa de nome (posição do rótulo mostrado na grade; duplo-clique para editar o texto)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <rect x="3" y="8" width="18" height="8" rx="1" fill="none" stroke="#e8a33d" stroke-width="1.5"/>
              <text x="12" y="14.2" font-size="7" fill="#e8a33d" text-anchor="middle" font-family="sans-serif">Abc</text>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-visual" data-piece="box" title="[Desenho] Retângulo (elemento de desenho, animável por quadros-chave — arraste para desenhar/redimensionar; clique num já existente + roda do mouse o redimensiona; roda sem nenhum selecionado ajusta o tamanho que será usado ao inserir um novo com clique simples)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <rect x="5" y="4" width="14" height="16" rx="1" fill="none" stroke="#ccc" stroke-width="1.5"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-visual" data-piece="line" title="[Desenho] Reta (elemento de desenho, animável por quadros-chave — arraste para desenhar; as duas pontas são móveis depois)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <line x1="4" y1="20" x2="20" y2="4" stroke="#ccc" stroke-width="2"/>
              <circle cx="4" cy="20" r="2" fill="#ccc"/>
              <circle cx="20" cy="4" r="2" fill="#ccc"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-visual" data-piece="ellipse" title="[Desenho] Elipse (elemento de desenho, animável por quadros-chave — arraste um retângulo para definir o tamanho dela)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <ellipse cx="12" cy="12" rx="9" ry="6" fill="none" stroke="#ccc" stroke-width="1.5"/>
            </svg>
          </button>
          <button type="button" class="ce-piece-btn ce-group-visual" data-piece="text" title="[Desenho] Caixa de texto (clique para inserir; clique num texto já existente para arrastá-lo; duplo-clique para editar conteúdo, fonte, tamanho, negrito, itálico, alinhamento e cor)">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <text x="12" y="17" font-size="15" font-family="sans-serif" font-weight="bold" fill="#ccc" text-anchor="middle">T</text>
            </svg>
          </button>
          <div class="ce-anim-panel">
            <div class="ce-anim-list-bar">
              <select class="ce-anim-select" title="Animação sendo editada — cada uma tem seus próprios quadros-chave"></select>
              <button type="button" class="ce-btn ce-anim-add-btn" title="Nova animação">+</button>
              <button type="button" class="ce-btn ce-anim-rename-btn" title="Renomear esta animação">✎</button>
              <button type="button" class="ce-btn ce-anim-delete-btn" title="Excluir esta animação">🗑</button>
            </div>
            <div class="ce-anim-time-inputs">
              <label>Início <input type="number" class="ce-anim-start" step="any" value="0"></label>
              <label>Fim <input type="number" class="ce-anim-end" step="any" value="1"></label>
              <label>Quadros <input type="number" class="ce-anim-frames" min="2" max="20" step="1" value="16"></label>
              <label class="ce-anim-loop-label"><input type="checkbox" class="ce-anim-loop" checked> Repetir</label>
              <button type="button" class="ce-btn ce-anim-play-btn" title="Reproduzir a animação (interpola entre os quadros-chave definidos)">▶</button>
            </div>
            <div class="ce-anim-when-row">
              <label class="ce-anim-when-label">Quando (condição, em JavaScript — "&&" para combinar; vazio = sempre, serve de padrão)
                <input type="text" class="ce-anim-when" placeholder="ex.: coilA == 0 && coilB == 12">
              </label>
              <button type="button" class="ce-anim-when-help-btn" title="O que dá para escrever aqui?">?</button>
            </div>
            <div class="ce-anim-strip"></div>
          </div>
        </div>
        <div class="ce-workspace">
          <canvas class="ce-canvas" width="400" height="340"></canvas>
          <div class="ce-parts-panel">
            <div class="ce-parts-title">Peças inseridas</div>
            <div class="ce-parts-list"></div>
          </div>
        </div>
        <div class="ce-footer">
          <button type="button" class="ce-btn ce-btn-icon ce-undo-btn" title="Desfazer (Ctrl+Z) — só neste editor" disabled>
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M7 8H16a5 5 0 0 1 0 10h-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M10 4 6 8l4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
          <button type="button" class="ce-btn ce-btn-icon ce-redo-btn" title="Refazer (Ctrl+Shift+Z) — só neste editor" disabled>
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M17 8H8a5 5 0 0 0 0 10h3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M14 4 18 8l-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
          <button type="button" class="ce-btn ce-btn-icon ce-history-btn" title="Histórico de ações — só neste editor">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M12 7v5l3.5 2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M4 12a8 8 0 1 1 2.5 5.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M4 8v4h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
          <button type="button" class="ce-btn ce-cancel-btn" title="Descarta as alterações feitas desde que abriu este componente (sem apagar tudo, como o 'Limpar')" disabled>Cancelar</button>
          <button type="button" class="ce-btn ce-clear-btn" title="Apaga todas as peças e o script deste componente (começa do zero)">Limpar</button>
          <button type="button" class="ce-btn ce-download-btn" title="Baixa este componente como arquivo, para carregar depois pela barra lateral">Baixar componente</button>
          <button type="button" class="ce-btn ce-done-btn" title="Salva o componente na barra lateral e fecha o editor">Pronto</button>
        </div>
        </div>
        <div class="ce-split-handle" title="Arraste para redimensionar"></div>
        <div class="ce-script-panel">
          <div class="ce-script-tabs">
            <span class="ce-script-title">Script</span>
            <span class="ce-script-status"></span>
            <button type="button" class="ce-panel-close-btn" title="Fechar esta coluna (mesmo que apertar o botão Script de novo)">&times;</button>
          </div>
          <!-- "Fluxo" unificado da aba Script (pedido do usuário: nada mais
               dividido em "gerado (só leitura)" em cima / "escrito à mão"
               embaixo, e nada mais de painel "Lógica" separado — tudo num só
               lugar, como cards de "flash card" reposicionáveis intercalados
               com blocos de código escrito à mão livremente). Ver
               _renderScriptFlow/_scriptBlocks. -->
          <div class="ce-script-flow-wrap">
            <div class="ce-script-flow-toolbar">
              <button type="button" class="ce-btn ce-script-add-code-btn" title="Novo bloco de código de desenho escrito à mão. Pode haver vários: cada um ocupa uma posição na ordem de desenho (arraste para antes/depois das peças). Se já houver um bloco vazio, leva até ele.">+ Código à mão</button>
              <button type="button" class="ce-btn ce-script-add-logic-btn" title="Card de Lógica (regras de ligação entre terminais). É um só por componente, porque as regras formam uma lista única avaliada em ordem. Se já existir, leva até ele.">+ Lógica</button>
              <label class="ce-so-codigo" title="Marcado: na grade só aparece o que o código desenha (é assim nos componentes de fábrica, como o Relé2). Desmarcado: código e peças aparecem juntos, na ordem dos cards"><input type="checkbox" class="ce-so-codigo-caixa"> só o código desenha</label>
            </div>
            <!-- Explicação da edição inline de código de peça (pedido do
                 usuário: "vamos colocar a informação... em algum outro
                 lugar, não dentro de cada um flash card... no cabeçalho,
                 junto com a outra informação que já tem ali") — um único
                 lugar fixo aqui, em vez de repetida dentro de CADA card
                 aberto para edição (era assim antes — ver histórico de
                 ".ce-flash-card-footer-hint", removida do template de
                 cada card). -->
            <div class="ce-script-flow-hint">Duplo-clique num flash card de peça (fora do ícone/título) edita o código de desenho dela aqui mesmo. Editar qualquer linha converte o card num bloco de "código escrito à mão", que passa a ser o desenho dela (um terminal ou uma fonte continua existindo, com o seu código por cima); salvar sem mudar nada mantém como está.</div>
            <div class="ce-script-flow"></div>
          </div>
          <div class="ce-script-error"></div>
        </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    this.overlay = overlay;
    this.nameInput = overlay.querySelector('.ce-name-input');
    this.canvas = overlay.querySelector('.ce-canvas');
    this.ctx = this.canvas.getContext('2d');

    this._partsListEl = overlay.querySelector('.ce-parts-list');
    this._partsPanelEl = overlay.querySelector('.ce-parts-panel');
    this._workspaceEl = overlay.querySelector('.ce-workspace');
    this._titleTextEl = overlay.querySelector('.ce-titlebar-text');
    this._paramsEl = overlay.querySelector('.ce-params');
    this.nameInput.addEventListener('input', () => { this._markDirty(); this._render(); });

    this._scriptBtn = overlay.querySelector('.ce-script-btn');
    this._scriptPanel = overlay.querySelector('.ce-script-panel');
    this._scriptErrorEl = overlay.querySelector('.ce-script-error');
    this._scriptStatusEl = overlay.querySelector('.ce-script-status');
    this._scriptFlowEl = overlay.querySelector('.ce-script-flow');
    this._soCodigoInput = overlay.querySelector('.ce-so-codigo-caixa');

    this._scriptBtn.addEventListener('click', () => this._setScriptPanelOpen(!this._scriptPanelOpen));
    this._soCodigoInput.addEventListener('change', () => {
      this._recordEditorUndo('Desenho: código e peças'); this.soCodigo = this._soCodigoInput.checked; this._markDirty(); this._render();
    });
    // v0.191 — pedido do usuário: "verifique a utilidade de '+ Código à mão'
    // gerar vários campos e '+ Lógica' gerar apenas um". Conclusão:
    //   - Código à mão: VÁRIOS blocos fazem sentido — cada bloco ocupa uma
    //     posição na ordem de desenho, intercalado com os cards das peças
    //     (um desenha por baixo de uma peça, outro por cima). O que não fazia
    //     sentido era empilhar blocos VAZIOS a cada clique: agora, havendo um
    //     bloco vazio, o botão leva até ele em vez de criar outro.
    //   - Lógica: UM card só — o componente tem uma única lista de regras
    //     (definition.logicRules), avaliada em ordem; dois cards teriam de ser
    //     fundidos numa lista só de qualquer jeito. O que não fazia sentido era
    //     o clique não fazer nada quando o card já existia: agora leva até ele.
    const irAteBloco = (block) => {
      const el = Array.from(this._scriptFlowEl.children).find((c) => c.dataset.blockId === String(block.id));
      if (!el) return;
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const previousOutline = el.style.outline;
      el.style.outline = '2px solid #e8a33d';
      setTimeout(() => { el.style.outline = previousOutline; }, 900);
      const input = el.querySelector('textarea');
      if (input) input.focus();
    };
    overlay.querySelector('.ce-script-add-code-btn').addEventListener('click', () => {
      const emptyBlock = this._scriptBlocks.find((b) => b.kind === 'code' && !(b.text || '').trim());
      if (emptyBlock) { irAteBloco(emptyBlock); return; }
      this._recordEditorUndo('Bloco de código adicionado');
      const block = { id: this._nextScriptBlockId(), kind: 'code', text: '' };
      this._scriptBlocks.splice(this._lugarDoCard(true), 0, block);
      this._rebuildDrawScriptFromBlocks();
      this._renderScriptFlow();
      irAteBloco(block);
    });
    overlay.querySelector('.ce-script-add-logic-btn').addEventListener('click', () => {
      const existing = this._scriptBlocks.find((b) => b.kind === 'logic');
      if (existing) { irAteBloco(existing); return; } // só um card de Lógica: leva até ele
      const block = { id: this._nextScriptBlockId(), kind: 'logic' };
      this._scriptBlocks.push(block);
      this._renderScriptFlow();
      irAteBloco(block);
    });

    // "Tipo" do componente e os parâmetros dele (ver _syncKindControls).
    this._kindSelect = overlay.querySelector('.ce-kind-select');
    const grupos = new Map();
    TIPOS_DE_COMPONENTE.forEach((t) => {
      if (!grupos.has(t.grupo)) { const g = document.createElement('optgroup'); g.label = t.grupo; this._kindSelect.appendChild(g); grupos.set(t.grupo, g); }
      const o = document.createElement('option'); o.value = t.kind; o.textContent = t.nome; grupos.get(t.grupo).appendChild(o);
    });
    // v0.192 — pedido do usuário: "o campo 'Tipo:', ao ser trocado de opção,
    // deveria carregar o novo componente". Escolher um tipo oferece carregar no
    // editor um dos componentes do catálogo que o usam (desenho, terminais,
    // script e lógica), mantendo o id — e o nome, se a pessoa já tiver dado um —
    // do componente em edição.
    this._kindSelect.addEventListener('change', async () => {
      const kind = this._kindSelect.value || null;
      const pool = (typeof componentCatalog !== 'undefined' && Array.isArray(componentCatalog) && componentCatalog.length)
        ? componentCatalog : (window.BUNDLED_COMPONENTS || []);
      const modelos = kind ? pool.filter((c) => c && c.kind === kind && c.id !== this._currentComponentId).slice(0, 6) : [];
      let escolha = 'tipo';
      if (modelos.length) {
        escolha = await showChoiceDialog({
          title: 'Mudar o tipo',
          message: 'Carregar no editor um componente pronto deste tipo, para partir dele? Ele substitui o que está aí agora (Desfazer traz de volta). Ou mude só o tipo e mantenha as suas peças.',
          choices: [...modelos.map((m) => ({ label: `Carregar "${m.name}"`, value: m })), { label: 'Só mudar o tipo', value: 'tipo', primary: true }, { label: 'Cancelar', value: null }],
        });
      }
      if (!escolha) { this._syncKindControls(); return; }
      this._recordEditorUndo('Tipo alterado');
      if (escolha === 'tipo') this.kind = kind;
      else {
        const nome = (this.nameInput.value || '').trim(); const proprio = nome && !/^(novo )?componente/i.test(nome); const painelAberto = this._scriptPanelOpen;
        this._clearStalePieceState(); this._editorSelection.clear();
        this._loadDefinition(JSON.parse(JSON.stringify(escolha)));
        if (proprio) this.nameInput.value = nome;
        this._centralizarCamera(true); this._setScriptPanelOpen(painelAberto);
      }
      this._markDirty();
      this._renderScriptFlow();
      this._render();
    });

    // Destaques de hover nos flash cards (pedido do usuário: "não se sabe se,
    // ao clicar em cima do nome, abre a janela para alterar o nome ou se, ao
    // clicar mais embaixo, abre o código"): cada área acende de uma cor e
    // mostra, ali mesmo, o que o duplo-clique nela faz.
    if (!document.getElementById('ce-card-hover-css')) {
      const hoverCss = document.createElement('style');
      hoverCss.id = 'ce-card-hover-css';
      hoverCss.textContent = `
        .ce-flash-card [data-acao] { border-radius: 4px; transition: background 0.15s, box-shadow 0.15s; }
        .ce-flash-card [data-acao="props"] { cursor: pointer; }
        .ce-flash-card [data-acao="props"]:hover { background: rgba(127,211,249,0.16); box-shadow: 0 0 0 1px rgba(127,211,249,0.5); }
        .ce-flash-card [data-acao="codigo"] { cursor: text; }
        .ce-flash-card [data-acao="codigo"]:hover { background: rgba(232,163,61,0.16); box-shadow: 0 0 0 1px rgba(232,163,61,0.5); }
        .ce-flash-card [data-acao="logica"] { cursor: pointer; }
        .ce-flash-card [data-acao="logica"]:hover { background: rgba(156,156,255,0.16); box-shadow: 0 0 0 1px rgba(156,156,255,0.5); }
        .ce-flash-card [data-dica]:hover::after { content: "  ·  " attr(data-dica); font-weight: 400; font-size: 10px; opacity: 0.8; white-space: nowrap; }
      `;
      document.head.appendChild(hoverCss);
    }

    // Painel "Script" ocupa a MESMA altura da coluna da esquerda o tempo
    // todo (ver .ce-main-split, style.css — align-items: stretch), então
    // não precisa de alça própria de altura. A largura é a divisória estilo
    // Blender entre as duas "janelas" do editor (ver
    // _makeSplitHandleResizable, ce-split-handle no HTML).
    this._splitHandle = overlay.querySelector('.ce-split-handle');
    this._makeSplitHandleResizable(this._splitHandle);

    // "x" do painel: fecha a coluna (mesmo efeito de apertar de novo o
    // botão Script) — sem fechar o editor inteiro (isso continua sendo só o
    // .ce-close-btn lá em cima, ancorado no canto do editor todo — ver
    // style.css).
    const scriptCloseBtn = this._scriptPanel.querySelector('.ce-panel-close-btn');
    if (scriptCloseBtn) scriptCloseBtn.addEventListener('click', () => this._setScriptPanelOpen(false));

    // Estrutura de animação (quadros-chave) — comum aos 3 elementos de
    // desenho (retângulo/reta/elipse; ver ce-draw-toolbar). Um componente
    // pode ter várias animações (ver this.animations no construtor) — a
    // lista/seletor abaixo escolhe qual delas está sendo editada agora
    // (this._activeAnimationId); os campos de tempo/quadros/repetir/quando
    // sempre refletem e alteram a animação SELECIONADA, nunca todas de uma vez.
    this._animSelectEl = overlay.querySelector('.ce-anim-select');
    this._animAddBtn = overlay.querySelector('.ce-anim-add-btn');
    this._animRenameBtn = overlay.querySelector('.ce-anim-rename-btn');
    this._animDeleteBtn = overlay.querySelector('.ce-anim-delete-btn');
    this._animWhenInput = overlay.querySelector('.ce-anim-when');
    this._animStartInput = overlay.querySelector('.ce-anim-start');
    this._animEndInput = overlay.querySelector('.ce-anim-end');
    this._animFramesInput = overlay.querySelector('.ce-anim-frames');
    this._animStripEl = overlay.querySelector('.ce-anim-strip');
    this._animPlayBtn = overlay.querySelector('.ce-anim-play-btn');
    this._animLoopInput = overlay.querySelector('.ce-anim-loop');
    overlay.querySelector('.ce-anim-when-help-btn').addEventListener('click', () => showAnimWhenHelpDialog());

    this._animSelectEl.addEventListener('change', () => {
      this._activeAnimationId = this._animSelectEl.value;
      this._activeKeyframeIndex = 0;
      this._refreshAnimTimelineInputs();
      this._renderAnimStrip();
      this._applyKeyframeDisplay(this._activeKeyframeIndex);
      this._render();
    });
    this._animAddBtn.addEventListener('click', () => this._addAnimation());
    this._animRenameBtn.addEventListener('click', () => this._renameActiveAnimation());
    this._animDeleteBtn.addEventListener('click', () => this._deleteActiveAnimation());

    this._animWhenInput.addEventListener('change', () => {
      const anim = this._activeAnimation();
      const raw = this._animWhenInput.value;
      // O campo aceita uma expressão JS (ver js-expr-parser.js), não JSON
      // cru — o JSON continua existindo por baixo (anim.when, é o que o
      // motor de simulação/tools.js realmente lê), mas agora é gerado a
      // partir do texto digitado aqui. anim.whenExpr guarda o texto em si,
      // para reabrir mostrando exatamente o que foi escrito (não uma
      // reconstrução).
      try {
        anim.when = compileConditionExpression(raw);
        anim.whenExpr = raw;
        this._animWhenInput.classList.remove('ce-input-error');
      } catch (err) {
        this._animWhenInput.classList.add('ce-input-error'); // expressão inválida: mantém o "when" anterior, só marca o campo
      }
    });

    this._animLoopInput.addEventListener('change', () => { this._activeAnimation().loop = this._animLoopInput.checked; });

    this._animStartInput.addEventListener('input', () => {
      const v = parseFloat(this._animStartInput.value);
      this._activeAnimation().startTime = Number.isNaN(v) ? 0 : v;
    });
    this._animEndInput.addEventListener('input', () => {
      const v = parseFloat(this._animEndInput.value);
      this._activeAnimation().endTime = Number.isNaN(v) ? 1 : v;
    });
    this._animFramesInput.addEventListener('input', () => {
      const anim = this._activeAnimation();
      const v = Math.round(parseFloat(this._animFramesInput.value));
      anim.frameCount = Math.min(20, Math.max(2, Number.isNaN(v) ? 16 : v));
      this._animFramesInput.value = anim.frameCount;
      // Sempre um quadro selecionado: se o selecionado ficou fora do novo
      // limite (menos quadros do que antes), cai para o último válido em
      // vez de ficar sem nenhum selecionado.
      if (this._activeKeyframeIndex >= anim.frameCount) {
        this._activeKeyframeIndex = anim.frameCount - 1;
      }
      this._renderAnimStrip();
    });
    this._animPlayBtn.addEventListener('click', () => this._playAnimationPreview());

    this._refreshAnimList();
    this._refreshAnimTimelineInputs();
    this._renderAnimStrip();

    this._pieceButtons = new Map();
    overlay.querySelectorAll('.ce-piece-btn[data-piece]').forEach((btn) => {
      const piece = btn.dataset.piece;
      this._pieceButtons.set(piece, btn);
      btn.addEventListener('click', () => this._setActivePiece(piece));
    });

    // Botõezinhos de olho: ligam/desligam a exibição de cada grupo (só aqui
    // no editor — ver this._showCircuit/this._showDrawing e _render).
    overlay.querySelectorAll('.ce-vis-toggle-btn[data-vis-toggle]').forEach((btn) => {
      const group = btn.dataset.visToggle; // 'circuit' | 'drawing'
      const key = group === 'circuit' ? '_showCircuit' : '_showDrawing';
      btn.classList.toggle('ce-vis-off', !this[key]);
      btn.addEventListener('click', () => {
        this[key] = !this[key];
        btn.classList.toggle('ce-vis-off', !this[key]);
        this._render();
      });
    });

    overlay.querySelector('.ce-close-btn').addEventListener('click', () => this.close());
    this._undoBtn = overlay.querySelector('.ce-undo-btn');
    this._redoBtn = overlay.querySelector('.ce-redo-btn');
    this._undoBtn.addEventListener('click', () => this._undo());
    this._redoBtn.addEventListener('click', () => this._redo());
    overlay.querySelector('.ce-history-btn').addEventListener('click', () => {
      showHistoryDialog(this._undoManager);
    });
    overlay.querySelector('.ce-clear-btn').addEventListener('click', () => {
      this._recordEditorUndo('Editor limpo');
      this.clear();
    });
    this._cancelBtn = overlay.querySelector('.ce-cancel-btn');
    this._cancelBtn.addEventListener('click', () => this._cancel());
    overlay.querySelector('.ce-download-btn').addEventListener('click', () => this._download());
    overlay.querySelector('.ce-done-btn').addEventListener('click', () => this._finish());

    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) this.close(); // clique fora do painel fecha
    });

    this.canvas.addEventListener('mousemove', (e) => this._onCanvasMouseMove(e));
    this.canvas.addEventListener('mousedown', (e) => this._onCanvasMouseDown(e));
    this.canvas.addEventListener('click', (e) => this._onCanvasClick(e));
    this.canvas.addEventListener('dblclick', (e) => this._onCanvasDoubleClick(e));
    this.canvas.addEventListener('wheel', (e) => this._onCanvasWheel(e), { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this._onCanvasContextMenu(e);
    });
    window.addEventListener('mouseup', (e) => this._onCanvasMouseUp(e));
  }

  /**
   * Divisória arrastável (estilo Blender, ver ce-split-handle no HTML) entre
   * as duas "janelas" do editor: à esquerda, tudo que não é o painel Script
   * (canvas + peças inseridas); à direita, o painel Script/JSON. Arrastar
   * para a esquerda alarga o painel da direita (ele cresce "puxando" a
   * borda); para a direita, encolhe.
   *
   * MIN_LEFT_WIDTH: arrastar demais pra esquerda alargava o painel da
   * direita sem limite (só o max-width de 900px do CSS, bem maior que a
   * coluna 1 chega a ficar) — encolhendo ".ce-main-left" (cabeçalho, barras
   * de ferramentas, canvas/peças, rodapé) até ficar mais estreito que as
   * próprias barras de ferramentas, que então vazavam por cima da divisória
   * e do painel da direita (nada ali tem "flex-wrap" nem "overflow: hidden"
   * — ver .ce-piece-toolbar, style.css). Calculado a cada arrasto (não uma
   * constante fixa) a partir da largura de verdade de ".ce-main-split" no
   * momento em que o arrasto começa, então continua correto em qualquer
   * tamanho de janela/painel.
   */
  _makeSplitHandleResizable(handle) {
    if (!handle) return;
    const MIN_LEFT_WIDTH = 260;
    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = this._scriptPanel.getBoundingClientRect().width;
      const mainSplit = this._scriptPanel.closest('.ce-main-split');
      const totalWidth = mainSplit ? mainSplit.getBoundingClientRect().width : Infinity;
      const maxWidth = Math.max(220, totalWidth - MIN_LEFT_WIDTH);
      const onMove = (moveEvent) => {
        const rawWidth = startWidth - (moveEvent.clientX - startX);
        const width = `${Math.min(maxWidth, Math.max(220, rawWidth))}px`;
        this._scriptPanel.style.width = width;
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  /** Cria uma nova animação (id único + valores padrão) — NÃO a adiciona a this.animations, quem chamar decide. */
  _makeAnimation(name) {
    this._animCounter = (this._animCounter || 0) + 1;
    return {
      id: `anim${this._animCounter}`,
      name: name || `Animação ${this._animCounter}`,
      startTime: 0,
      endTime: 1,
      frameCount: 16,
      loop: true,
      when: [], // condição (mesmo formato de logicRules.when) — [] = sempre ativa/padrão; ver pickActiveAnimation em tools.js
      whenExpr: '', // texto JS digitado no campo "Quando" (ver js-expr-parser.js) que gerou o "when" acima
    };
  }

  /** A animação sendo editada agora (this._activeAnimationId) — cai na primeira da lista se o id não bater com nenhuma (ex.: acabou de ser excluída). */
  _activeAnimation() {
    return this.animations.find((a) => a.id === this._activeAnimationId) || this.animations[0];
  }

  /**
   * Constrói a lista this.animations a partir de dados brutos (uma definição
   * carregada ou o JSON colado na aba "JSON") — aceita tanto o formato novo
   * (data.animations, uma lista) quanto o antigo (uma linha do tempo só,
   * campos animStartTime/animEndTime/animFrameCount/animLoop soltos na
   * raiz) — migrando este último para UMA animação "Animação 1" sem
   * condição, assim componentes salvos antes desta funcionalidade
   * continuam funcionando sem alteração visível.
   */
  _animationsFromRawData(data) {
    // "when" pode vir em dois formatos (ver matchesConditions/tools.js e
    // compileConditionExpression/js-expr-parser.js): uma lista PLANA de
    // condições (E implícito entre elas) OU uma lista de listas — cada uma
    // um "grupo E", com OU entre os grupos (ex.: bobina do Relé
    // reconstruído, que aceita as duas polaridades). Um `.map((c) => ({
    // ...c }))` simples (como havia antes) quebrava o segundo formato: dar
    // spread num ARRAY (`{...[condA, condB]}`) produz um objeto com chaves
    // "0"/"1" em vez de preservar a lista aninhada — o campo "Quando"
    // passava a mostrar "voltage('undefined') == undefined" (relatado pelo
    // usuário), porque stringifyWhenArray parava de reconhecer aquilo como
    // grupos OU. Precisa clonar cada CONDIÇÃO individualmente, respeitando
    // o nível extra de aninhamento quando ele existir.
    const cloneWhen = (when) => {
      if (!Array.isArray(when)) return [];
      if (Array.isArray(when[0])) return when.map((group) => group.map((c) => ({ ...c })));
      return when.map((c) => ({ ...c }));
    };
    if (Array.isArray(data.animations) && data.animations.length) {
      const animations = data.animations.map((a) => ({
        id: a.id || `anim${(this._animCounter = (this._animCounter || 0) + 1)}`,
        name: a.name || 'Animação',
        startTime: typeof a.startTime === 'number' ? a.startTime : 0,
        endTime: typeof a.endTime === 'number' ? a.endTime : 1,
        frameCount: typeof a.frameCount === 'number' ? a.frameCount : 16,
        loop: a.loop !== false,
        when: cloneWhen(a.when),
        whenExpr: typeof a.whenExpr === 'string' ? a.whenExpr : '',
      }));
      this._animCounter = Math.max(this._animCounter || 0, animations.length);
      return animations;
    }
    const legacyAnim = this._makeAnimation('Animação 1');
    legacyAnim.startTime = typeof data.animStartTime === 'number' ? data.animStartTime : 0;
    legacyAnim.endTime = typeof data.animEndTime === 'number' ? data.animEndTime : 1;
    legacyAnim.frameCount = typeof data.animFrameCount === 'number' ? data.animFrameCount : 16;
    legacyAnim.loop = data.animLoop !== false;
    return [legacyAnim];
  }

  /** Recria as <option> do seletor de animações a partir de this.animations, mantendo a seleção atual. */
  _refreshAnimList() {
    if (!this._animSelectEl) return;
    this._animSelectEl.innerHTML = '';
    this.animations.forEach((anim) => {
      const opt = document.createElement('option');
      opt.value = anim.id;
      opt.textContent = anim.name;
      this._animSelectEl.appendChild(opt);
    });
    this._animSelectEl.value = this._activeAnimationId;
    // Não faz sentido excluir a única animação restante (ver _deleteActiveAnimation).
    if (this._animDeleteBtn) this._animDeleteBtn.disabled = this.animations.length <= 1;
  }

  /** Recarrega os campos Início/Fim/Quadros/Repetir/Quando com os valores da animação ativa (chamado ao trocar de animação ou carregar um componente). */
  _refreshAnimTimelineInputs() {
    const anim = this._activeAnimation();
    if (!anim) return;
    if (this._animStartInput) this._animStartInput.value = String(anim.startTime);
    if (this._animEndInput) this._animEndInput.value = String(anim.endTime);
    if (this._animFramesInput) this._animFramesInput.value = String(anim.frameCount);
    if (this._animLoopInput) this._animLoopInput.checked = anim.loop !== false;
    if (this._animWhenInput) {
      // anim.whenExpr é o texto JS que o usuário digitou — se ainda não
      // existir (ex.: componente salvo antes desta mudança, só com "when"
      // em JSON), deriva um texto equivalente a partir dele (ver
      // stringifyWhenArray, js-expr-parser.js) só para preencher o campo.
      if (!anim.whenExpr && anim.when && anim.when.length) {
        anim.whenExpr = stringifyWhenArray(anim.when);
      }
      this._animWhenInput.value = anim.whenExpr || '';
      this._animWhenInput.classList.remove('ce-input-error');
    }
  }

  /** Botão "+": cria e seleciona uma nova animação, pedindo o nome. */
  async _addAnimation() {
    const r = await showFormDialog({ title: 'Nova animação', fields: [{ key: 'nome', label: 'Nome', type: 'text', value: `Animação ${this.animations.length + 1}` }], confirmLabel: 'Criar' });
    if (!r) return; // cancelou
    this._recordEditorUndo('Animação criada');
    const anim = this._makeAnimation(r.nome.trim() || undefined);
    this.animations.push(anim);
    this._activeAnimationId = anim.id;
    this._activeKeyframeIndex = 0;
    this._refreshAnimList();
    this._refreshAnimTimelineInputs();
    this._renderAnimStrip();
    this._applyKeyframeDisplay(this._activeKeyframeIndex);
    this._render();
  }

  /** Botão "✎": renomeia a animação selecionada. */
  async _renameActiveAnimation() {
    const anim = this._activeAnimation();
    if (!anim) return;
    const r = await showFormDialog({ title: 'Renomear animação', fields: [{ key: 'nome', label: 'Nome', type: 'text', value: anim.name }], confirmLabel: 'Salvar' });
    if (!r) return;
    anim.name = r.nome.trim() || anim.name;
    this._refreshAnimList();
  }

  /** Botão "🗑": exclui a animação selecionada (com confirmação, já que apaga os quadros-chave dela em todos os elementos) — nunca deixa a lista vazia. */
  _deleteActiveAnimation() {
    const anim = this._activeAnimation();
    if (!anim || this.animations.length <= 1) return; // o botão já fica desativado com uma só
    this._recordEditorUndo('Animação excluída'); // por isso não pergunta: Desfazer traz de volta, com os quadros-chave

    [...this.boxes, ...this.lines, ...this.ellipses].forEach((el) => {
      if (el.keyframes) delete el.keyframes[anim.id];
    });
    this.animations = this.animations.filter((a) => a.id !== anim.id);
    this._activeAnimationId = this.animations[0].id;
    this._activeKeyframeIndex = 0;
    this._refreshAnimList();
    this._refreshAnimTimelineInputs();
    this._renderAnimStrip();
    this._applyKeyframeDisplay(this._activeKeyframeIndex);
    this._render();
  }

  /**
   * Redesenha a faixa de quadros-chave da animação ATIVA (anim.frameCount
   * retângulos, cada um representando um quadro da linha do tempo dela —
   * cada animação tem sua própria contagem/posições). Clicar num quadro o
   * seleciona (_activeKeyframeIndex).
   */
  _renderAnimStrip() {
    if (!this._animStripEl) return;
    const anim = this._activeAnimation();
    if (!anim) return;
    this._animStripEl.innerHTML = '';
    const allDrawElements = [...this.boxes, ...this.lines, ...this.ellipses];
    for (let i = 0; i < anim.frameCount; i++) {
      const frame = document.createElement('div');
      frame.className = 'ce-anim-frame';
      if (i === this._activeKeyframeIndex) frame.classList.add('active');
      if (allDrawElements.some((el) => el.keyframes && el.keyframes[anim.id] && el.keyframes[anim.id][i])) frame.classList.add('has-keyframe');
      frame.title = `Quadro-chave ${i + 1} de ${anim.frameCount} — ${anim.name}`;
      frame.addEventListener('click', () => this._selectKeyframe(i));
      this._animStripEl.appendChild(frame);
    }
  }

  /** Os campos de geometria de um elemento de desenho: reta usa x1/y1/x2/y2; retângulo/elipse usam x/y/width/height. */
  _elementGeometryFields(el) {
    return Object.prototype.hasOwnProperty.call(el, 'x1') ? ['x1', 'y1', 'x2', 'y2'] : ['x', 'y', 'width', 'height'];
  }

  /**
   * Grava a posição/tamanho ATUAL de um elemento de desenho no quadro-chave
   * selecionado (this._activeKeyframeIndex — sempre um, nunca fica sem
   * nenhum selecionado) — chamado depois de criar, mover ou redimensionar
   * um retângulo, reta ou elipse.
   */
  _captureKeyframeIfActive(el) {
    if (!el) return;
    const snapshot = this._geometria(el);
    // "repouso": a forma dela parada (sem animação, ou numa animação em que ela
    // não tem quadros). Só muda quando é mexida no quadro 1 — antes ia para o
    // arquivo a forma do quadro que por acaso estivesse selecionado ao salvar.
    if (this._activeKeyframeIndex === 0) el.repouso = { ...snapshot };
    else if (!el.repouso) el.repouso = this._geometriaAntes && this._geometriaAntes.el === el ? { ...this._geometriaAntes.geo } : { ...snapshot };
    const animId = this._activeAnimationId;
    if (!el.keyframes) el.keyframes = {};
    if (!el.keyframes[animId]) el.keyframes[animId] = {};
    const quadros = el.keyframes[animId]; const antes = this._geometriaAntes;
    // Primeiro quadro-chave dela nesta animação, e não é o quadro 1: a forma de
    // antes do arrasto vira o quadro 1 — com um quadro só não haveria movimento.
    if (this._activeKeyframeIndex > 0 && !Object.keys(quadros).length && antes && antes.el === el) quadros[0] = antes.geo;
    quadros[this._activeKeyframeIndex] = snapshot;
    this._renderAnimStrip();
  }

  /** Guarda a forma de um elemento antes de um arrasto (ver _captureKeyframeIfActive). */
  _lembrarGeometria(el) { this._geometriaAntes = el ? { el, geo: this._geometria(el) } : null; }

  /**
   * Aplica, nas peças ao vivo, a forma INTERPOLADA que um quadro (índice
   * 0..frameCount-1 DA ANIMAÇÃO ATIVA) deveria mostrar — não só quando um
   * elemento tem um instantâneo gravado exatamente ali, mas também "por
   * tabela" entre os quadros vizinhos que ele tiver NESSA animação (mesma
   * sampleDrawElements do play, ver tools.js). Usado tanto ao clicar um
   * quadro (_selectKeyframe) quanto ao parar o play (_playAnimationPreview)
   * — assim os dois sempre mostram exatamente os mesmos valores para o
   * mesmo quadro.
   */
  _applyKeyframeDisplay(index) {
    const anim = this._activeAnimation();
    const liveDefinition = { boxes: this.boxes, lines: this.lines, ellipses: this.ellipses };
    const duration = Math.max(0.0001, anim.endTime - anim.startTime);
    const timeSeconds = anim.startTime + (index / Math.max(1, anim.frameCount - 1)) * duration;
    const sampled = sampleDrawElements(liveDefinition, timeSeconds, anim.startTime, anim.endTime, anim.frameCount, anim.id);
    this._applySampledGeometry(sampled);
  }

  /** Seleciona um quadro-chave na faixa — sempre um fica selecionado (clicar no já selecionado não desseleciona mais). */
  _selectKeyframe(index) {
    this._activeKeyframeIndex = index;
    this._renderAnimStrip();
    this._applyKeyframeDisplay(this._activeKeyframeIndex);
    this._render();
  }

  /**
   * Reproduz a animação ATIVA (this._activeAnimation()): interpola cada
   * elemento de desenho entre os quadros-chave que ele tiver definidos
   * NESSA animação, do tempo de início ao de fim dela (em segundos), usando
   * sampleDrawElements
   * (função compartilhada com tools.js — ver lá — para a MESMA animação
   * também rodar na grade principal). Começa do quadro ATUALMENTE
   * selecionado (this._activeKeyframeIndex — sempre um, nunca nenhum) até o
   * fim, em vez de voltar para o começo da animação toda vez — assim dá
   * para ver só o trecho que falta a partir de onde você já estava. Ao
   * parar (de propósito, ou por chegar ao fim sem repetição), NÃO volta
   * para o estado de antes do play — em vez disso, fica exatamente na
   * forma do quadro mais próximo de onde parou (ver _applyKeyframeDisplay),
   * igual a clicar naquele quadro direto.
   */
  _playAnimationPreview() {
    if (this._animPlaybackRaf) {
      cancelAnimationFrame(this._animPlaybackRaf);
      this._animPlaybackRaf = null;
      this._animPlayBtn.textContent = '▶';
      this._snapToNearestFrameAndStop();
      return;
    }

    // IMPORTANTE: usa as peças "ao vivo" (coordenadas do canvas do editor),
    // não a definição centrada em (0,0) exportada por _buildCenteredDefinition
    // — essa é só para o arquivo final. Amostrar com ela e aplicar de volta
    // aqui fazia o desenho "pular" pro canto superior esquerdo (a diferença
    // entre o centro do componente e o centro do canvas).
    const liveDefinition = { boxes: this.boxes, lines: this.lines, ellipses: this.ellipses };
    const animId = this._activeAnimationId; // fixado no início do play — trocar de animação no meio do play não é suportado

    // Se o quadro selecionado já é o ÚLTIMO da animação, dar play de novo
    // não tem "resto" pra tocar (começaria e terminaria na mesma hora, sem
    // mexer nada visivelmente) — nesse caso específico, volta pro quadro 0
    // antes de começar, como se tivesse clicado nele primeiro. Nos outros
    // casos continua tocando a partir de onde o quadro selecionado estiver
    // (comportamento de sempre).
    const anim0For0Check = this._activeAnimation();
    if (this._activeKeyframeIndex >= Math.max(1, anim0For0Check.frameCount - 1)) {
      this._activeKeyframeIndex = 0;
    }

    // Começa do quadro selecionado, não do início da animação: calcula o
    // "elapsed" inicial equivalente a esse quadro e desloca startedAt pra
    // trás nessa quantidade — assim, na primeira chamada de step(), "elapsed"
    // já nasce nesse ponto, e dali em diante o tempo passa normalmente.
    const anim0 = this._activeAnimation();
    const duration0 = Math.max(0.001, anim0.endTime - anim0.startTime);
    const initialElapsed = (this._activeKeyframeIndex / Math.max(1, anim0.frameCount - 1)) * duration0;
    this._animLastProgress = initialElapsed / duration0;

    let startedAt = performance.now() - initialElapsed * 1000;
    this._animPlayBtn.textContent = '■';

    const step = (now) => {
      // Lê startTime/endTime/frameCount da animação ativa AO VIVO a cada
      // quadro (não uma cópia feita só no início do play) — assim, mudar
      // "Início"/"Fim"/"Quadros" enquanto a animação já está rodando se
      // reflete na hora, sem precisar apertar o play de novo.
      const anim = this._activeAnimation();
      const duration = Math.max(0.001, anim.endTime - anim.startTime);
      const elapsed = (now - startedAt) / 1000;
      const t = Math.min(elapsed, duration);
      const timeSeconds = anim.startTime + t;
      const sampled = sampleDrawElements(liveDefinition, timeSeconds, anim.startTime, anim.endTime, anim.frameCount, animId);
      this._applySampledGeometry(sampled);
      this._animLastProgress = t / duration;
      this._setPlayheadFrame(this._animLastProgress);
      this._render();

      if (elapsed < duration) {
        this._animPlaybackRaf = requestAnimationFrame(step);
      } else if (anim.loop) {
        // Caixinha "Repetir" marcada: em vez de parar, recomeça do início
        // (mesmo efeito do que ver a animação rodando em loop na grade
        // principal, enquanto a simulação estiver ativa).
        startedAt = now;
        this._animPlaybackRaf = requestAnimationFrame(step);
      } else {
        this._animPlaybackRaf = null;
        this._animPlayBtn.textContent = '▶';
        this._snapToNearestFrameAndStop();
      }
    };
    this._animPlaybackRaf = requestAnimationFrame(step);
  }

  /**
   * Move o destaque AMARELO (mesma cor/classe "active" do quadro
   * selecionado) para o quadro correspondente ao instante atual da
   * reprodução (progress 0..1) — assim o "cabeçote" do play acende um
   * quadro de cada vez, na mesma cor da seleção (não numa cor à parte).
   * Com progress null (parou/terminou), volta a mostrar o quadro
   * REALMENTE selecionado (this._activeKeyframeIndex), se houver algum. A
   * marca verde de "tem quadro-chave aqui" (ver has-keyframe) não é afetada
   * por isto — continua fixa, independente do play.
   */
  _setPlayheadFrame(progress) {
    if (!this._animStripEl) return;
    const frames = this._animStripEl.children;
    const activeIndex = progress === null
      ? this._activeKeyframeIndex
      : Math.round(progress * Math.max(1, this._activeAnimation().frameCount - 1));
    for (let i = 0; i < frames.length; i++) {
      frames[i].classList.toggle('active', i === activeIndex);
    }
  }

  /**
   * Ao parar o play (botão "■" ou fim natural sem repetição), acha o quadro
   * mais próximo de onde a reprodução parou (this._animLastProgress, 0..1)
   * e usa _applyKeyframeDisplay nele — assim o resultado é IDÊNTICO ao de
   * clicar diretamente nesse número de quadro (mesmo destaque amarelo,
   * mesma geometria interpolada), em vez de voltar para o estado de antes
   * de apertar o play.
   */
  _snapToNearestFrameAndStop() {
    const progress = this._animLastProgress || 0;
    const nearestIndex = Math.round(progress * Math.max(1, this._activeAnimation().frameCount - 1));
    this._activeKeyframeIndex = nearestIndex;
    this._applyKeyframeDisplay(nearestIndex);
    this._renderAnimStrip();
    this._render();
  }

  /** Aplica geometria amostrada (ver sampleDrawElements, em tools.js) de volta nos elementos this.boxes/lines/ellipses, por índice. */
  _applySampledGeometry(sampled) {
    ['boxes', 'lines', 'ellipses'].forEach((lista) => sampled[lista].forEach((geo, i) => {
      const el = this[lista][i]; if (!el) return;
      if (!el.repouso) el.repouso = this._geometria(el);
      this._elementGeometryFields(el).forEach((f) => { if (typeof geo[f] === 'number') el[f] = geo[f]; }); // só a geometria: cor, curva etc. não são animadas
    }));
  }

  _geometria(el) { const g = {}; this._elementGeometryFields(el).forEach((f) => { g[f] = el[f]; }); return g; }

  _setActivePiece(piece) {
    this._cancelMoving();
    this._boxDrag = null;
    this._selectedBox = null;
    this._ellipseDrag = null;
    this._selectedEllipse = null;
    this._lineDrag = null;
    this._selectedLine = null;
    this._setSelectedContact(null);
    if (this._nameInlineInput) this._nameInlineInput.blur(); // confirma e fecha a edição em andamento
    this.activePiece = this.activePiece === piece ? null : piece;
    this._contactStartId = null;
    this._contactPath = [];
    this._branchOrigin = null;
    // Trocar de ferramenta cancela qualquer ligação pendente das outras
    // ferramentas de "clique-a-clique" (Resistor/Diodo/Porta lógica) — sem
    // isso, um clique só dado no meio de uma sequência ficaria "esquecido"
    // até o usuário voltar para aquela ferramenta especificamente.
    this._resistorStartId = null;
    this._diodeStartId = null;
    this._gatePendingIds = [];
    // Trocar de ferramenta descarta a seleção múltipla do "Selecionar" (ver
    // this._editorSelection) — evita destaques "presos" de uma peça que já
    // não faz mais sentido continuar realçada com outra ferramenta ativa.
    this._editorSelection.clear();
    this._editorMarquee = null;
    this._editorGroupDrag = null;
    this._syncPieceButtons();
    this._render();
  }

  _syncPieceButtons() {
    for (const [key, btn] of this._pieceButtons) {
      btn.classList.toggle('active', this.activePiece === key);
    }
  }

  /**
   * Abre/fecha o painel "Script" (cards das peças, código à mão e lógica — ver
   * _renderScriptFlow), ao lado do canvas. Se couber na tela, a janela alarga
   * para o painel não espremer o desenho, e volta ao que era ao fechar.
   */
  _setScriptPanelOpen(open) {
    const mudou = this._scriptPanelOpen !== open;
    this._scriptPanelOpen = open;
    this._scriptPanel.classList.toggle('open', open);
    this._scriptBtn.classList.toggle('active', open);
    this._syncSplitHandle();
    if (mudou && this._floatingPanelReady) {
      const { style } = this.overlay.querySelector('.ce-panel'); const larg = parseFloat(style.width); const esq = parseFloat(style.left); // do estilo, não medidos: com o editor fechado, a medida é 0
      const extra = open ? Math.min(360, window.innerWidth - 16 - larg) : -(this._alargada || 0);
      this._alargada = open && extra > 40 ? extra : 0;
      if (Math.abs(extra) > 40) { const w = larg + extra; style.width = `${w}px`; style.left = `${Math.max(8, Math.min(esq, window.innerWidth - 8 - w))}px`; }
    }
    if (open) this._renderScriptFlow();
  }

  /**
   * Mostra a divisória (ce-split-handle) só quando o painel "Script" está
   * aberto — fechado, não há nada para redimensionar.
   */
  _syncSplitHandle() {
    if (!this._splitHandle) return;
    this._splitHandle.classList.toggle('open', this._scriptPanelOpen);
  }

  /** Ponto de partida do card de Lógica, quando ainda não há nenhum script equivalente salvo. */
  _generateStarterLogicScript() {
    return [
      "// voltage(idOuRole) lê a tensão atual de um terminal (por id ou 'role') —",
      '// mesma função usada no campo "Quando" das animações (api.voltage(...) é',
      '// um sinônimo, continua funcionando).',
      "// connect(a, b) liga dois terminais (por id ou 'role') nesta condição.",
      '// Exemplo (relé): comum ligado a NA quando a bobina está energizada, senão a NF.',
      "if (voltage('coilA') === 0 && voltage('coilB') === 12) {",
      "  connect('common', 'na');",
      '} else {',
      "  connect('common', 'nf');",
      '}',
    ].join('\n');
  }

  /**
   * Abre um mini-diálogo (Regras/Script, mesma dupla de antes) para editar
   * this.logicRules/this.logicScript — chamado ao dar duplo-clique no card
   * "Lógica" do fluxo unificado (ver _renderScriptFlow). Construído do zero
   * a cada abertura (nada fica preso na página quando fechado).
   */
  _openLogicCardEditor() {
    const overlay = document.createElement('div');
    overlay.className = 'choice-dialog-overlay ce-logic-modal-overlay';
    const panel = document.createElement('div');
    panel.className = 'choice-dialog-panel ce-logic-modal-panel';
    panel.innerHTML = `
      <div class="choice-dialog-title">Lógica do componente</div>
      <div class="ce-script-tabs">
        <button type="button" class="ce-script-tab ce-logic-modal-tab" data-logic-tab="rules" title="Quando uma condição valer, que terminais ficam ligados">Regras</button>
        <button type="button" class="ce-script-tab ce-logic-modal-tab" data-logic-tab="script" title="Lógica escrita em JavaScript (usada quando não há regras)">Script</button>
      </div>
      <div class="ce-logic-modal-rules"><div class="ce-regras"></div><button type="button" class="ce-btn ce-regra-nova">+ Regra</button></div>
      <textarea class="ce-script-code ce-logic-modal-script" spellcheck="false"></textarea>
      <div class="ce-script-error ce-logic-modal-error"></div>
      <div class="ce-logic-help"></div>
      <div class="choice-dialog-buttons">
        <button type="button" class="choice-dialog-btn ce-logic-modal-cancel" title="Fecha sem alterar a lógica">Cancelar</button>
        <button type="button" class="choice-dialog-btn primary ce-logic-modal-save" title="Grava a lógica no componente">Salvar</button>
      </div>
    `;
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    const tabButtons = new Map();
    panel.querySelectorAll('.ce-logic-modal-tab').forEach((btn) => tabButtons.set(btn.dataset.logicTab, btn));
    const rulesBox = panel.querySelector('.ce-logic-modal-rules');
    const scriptInput = panel.querySelector('.ce-logic-modal-script');
    const errorEl = panel.querySelector('.ce-logic-modal-error');
    const modelo = this._generateStarterLogicScript();
    scriptInput.value = this.logicScript || modelo;
    let tab = (this.logicScript && this.logicScript.trim()) && !(this.logicRules && this.logicRules.length) ? 'script' : 'rules';

    // Uma linha por regra: a condição (mesma linguagem do campo "Quando" das
    // animações) e os pares que ela liga. Antes era o JSON cru.
    const lista = rulesBox.querySelector('.ce-regras'); const nomes = new Set([...this.terminals.flatMap((t) => [t.id, t.role]), ...this.nodes.map((n) => n.id)].filter(Boolean));
    const legivel = this.terminals.map((t) => t.role || t.id);
    const linhaDeRegra = (r) => {
      const l = document.createElement('div'); l.className = 'ce-regra';
      l.innerHTML = '<span>Quando</span><input type="text" class="ce-regra-quando" spellcheck="false" placeholder="vazio = em todos os outros casos"><span>liga</span><input type="text" class="ce-regra-liga" spellcheck="false" placeholder="nada"><button type="button" class="ce-regra-sobe" title="Sobe uma posição: as regras valem de cima para baixo">↑</button><button type="button" class="ce-regra-tira" title="Remove esta regra">×</button>';
      l.querySelector('.ce-regra-quando').value = r.when && r.when.length ? stringifyWhenArray(r.when) : '';
      l.querySelector('.ce-regra-liga').value = (r.connect || []).map((p) => p.join('–')).join(', ');
      l.querySelector('.ce-regra-sobe').addEventListener('click', () => { if (l.previousElementSibling) lista.insertBefore(l, l.previousElementSibling); });
      l.querySelector('.ce-regra-tira').addEventListener('click', () => l.remove());
      lista.appendChild(l);
    };
    (this.logicRules || []).forEach(linhaDeRegra);
    panel.querySelector('.ce-regra-nova').addEventListener('click', () => { linhaDeRegra({}); lista.lastElementChild.querySelector('input').focus(); });
    const lerPar = (s) => { // o traço também pode fazer parte de um nome: vale a divisão em que os dois lados existem
      for (let i = 1; i < s.length - 1; i++) { if (!'-–—'.includes(s[i])) continue; const a = s.slice(0, i).trim(); const b = s.slice(i + 1).trim(); if (nomes.has(a) && nomes.has(b)) return [a, b]; }
      throw new Error(`não reconheci o par "${s}" (escreva dois terminais com um traço, ex.: ${legivel.slice(0, 2).join('–') || 't1–t2'})`);
    };
    const lerRegras = () => [...lista.children].map((l, i) => {
      const quando = l.querySelector('.ce-regra-quando').value.trim(); const liga = l.querySelector('.ce-regra-liga').value;
      try { return { when: quando ? compileConditionExpression(quando) : [], connect: liga.split(',').map((s) => s.trim()).filter(Boolean).map(lerPar) }; } catch (err) { throw new Error(`Regra ${i + 1}: ${err.message}`); }
    });

    const estado = { switch: "state('on') == true", seletor: "state('valor') == 3" }[this.kind];
    const applyTab = () => {
      tabButtons.forEach((btn, key) => btn.classList.toggle('active', key === tab));
      rulesBox.style.display = tab === 'rules' ? '' : 'none';
      scriptInput.style.display = tab === 'script' ? '' : 'none';
      panel.querySelector('.ce-logic-help').textContent = tab === 'rules'
        ? `Vale a primeira regra cuja condição bater, de cima para baixo. Condição: tensão de um terminal (coilA == 0 && coilB > 9)${estado ? ` ou o estado deste tipo (${estado})` : " ou um estado (state('on') == true)"}; combine com && e ||. Liga: pares separados por vírgula (common–na, t1–t2). Terminais: ${legivel.join(', ') || 'nenhum ainda'}.`
        : `Usado só quando não há regras. voltage(terminal) lê a tensão, state('on') o estado e connect(a, b) liga dois terminais. Terminais: ${legivel.join(', ') || 'nenhum ainda'}.`;
    };
    tabButtons.forEach((btn, key) => btn.addEventListener('click', () => { tab = key; applyTab(); }));
    applyTab();

    function close() { overlay.remove(); }
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
    panel.querySelector('.ce-logic-modal-cancel').addEventListener('click', close);
    panel.querySelector('.ce-logic-modal-save').addEventListener('click', () => {
      // Salva as DUAS abas de uma vez (não só a que está visível no
      // momento) — mesmo comportamento de sempre: um componente pode ter
      // Regras E Script escritos (computeComponentConnections, tools.js, dá
      // prioridade às Regras se as duas existirem).
      let rulesData;
      try { rulesData = lerRegras(); } catch (err) { errorEl.textContent = err.message; return; }
      const scriptCode = scriptInput.value === modelo ? this.logicScript : scriptInput.value; // o exemplo, sem mexer, não vira a lógica do componente
      if (scriptCode.trim()) {
        try {
          // eslint-disable-next-line no-new-func
          new Function('api', 'voltage', 'state', 'connect', 'definition', scriptCode); // só valida sintaxe
        } catch (err) {
          errorEl.textContent = `Erro de sintaxe no Script: ${err.message}`;
          return;
        }
      }
      this._recordEditorUndo('Lógica alterada');
      this.logicRules = rulesData;
      this.logicScript = scriptCode;
      this._markDirty();
      this._renderScriptFlow();
      this._render();
      close();
    });
  }

  /**
   * Clique com a ferramenta "Resistor" (ao lado do "Contato", mas sem fundir
   * os dois lados na mesma rede elétrica — ver class ResistorPiece). Dois
   * jeitos de usar:
   *   1) Ligação direta: 1º clique num terminal/nó já existente marca o
   *      início; 2º clique em OUTRO terminal/nó fecha o resistor ali (clicar
   *      de novo no mesmo ponto inicial cancela; clicar numa área vazia
   *      enquanto isso está pendente também cancela).
   *   2) Colocar um novo, solto: clicar numa área vazia SEM ligação
   *      pendente coloca um resistor pronto, com dois nós PRÓPRIOS (um de
   *      cada lado do clique — mesma ideia de Temporizador/Fonte de
   *      tensão), para ligar depois via "Contato" a terminais de verdade.
   * Em ambos os casos, a resistência (padrão 100 ohms) é editável depois por
   * duplo-clique — ver _openResistorDialog. As ferramentas Capacitor, Indutor e
   * Came são a mesma coisa, com outro "tipo" (ver LIGACOES).
   */
  _handleResistorClick(x, y) {
    const tipo = this.activePiece;
    const hitEndpoint = this._hitTestEndpoint(x, y);

    if (this._resistorStartId) {
      if (hitEndpoint) {
        if (hitEndpoint.piece.id === this._resistorStartId) {
          this._resistorStartId = null; // clicou de novo no início: cancela
          return;
        }
        this.resistorPieces.push(new ResistorPiece(this._nextResistorId(), this._resistorStartId, hitEndpoint.piece.id, undefined, null, tipo));
        this._resistorStartId = null;
        this._markDirty();
        return;
      }
      // clicou fora de qualquer terminal/nó enquanto desenhava: cancela
      this._resistorStartId = null;
      return;
    }

    if (hitEndpoint) {
      this._resistorStartId = hitEndpoint.piece.id;
      return;
    }

    // Clique numa área vazia (nem terminal, nem nó): em vez de não fazer
    // nada, coloca um resistor NOVO, já pronto, com dois nós PRÓPRIOS (um de
    // cada lado do clique) — mesma ideia de Temporizador/Fonte de tensão
    // (ver _handleTimerClick/_createSourceNodes). Isso permite "colocar
    // vários resistores na grade" livremente, como qualquer outra peça —
    // depois é só ligar cada nó a um terminal de verdade via "Contato". A
    // ligação direta terminal-a-terminal (ver acima) continua funcionando
    // também, para quando os dois terminais já existem e não precisa de nós
    // extras no meio.
    const sx = this._snap(x);
    const sy = this._snap(y);
    const nodeA = new Node(this._nextNodeId(), sx - 15, sy);
    const nodeB = new Node(this._nextNodeId(), sx + 15, sy);
    this.nodes.push(nodeA, nodeB);
    this.resistorPieces.push(new ResistorPiece(this._nextResistorId(), nodeA.id, nodeB.id, undefined, null, tipo));
    this._markDirty();
  }

  /** Diálogo (duplo-clique) do resistor, capacitor, indutor ou came: o valor e um nome opcional. */
  async _openResistorDialog(peca) {
    const info = LIGACOES[peca.tipo]; const came = peca.tipo === 'came'; const pct = (v) => String(+(v * 100).toFixed(3)).replace('.', ',');
    const result = await showFormDialog({
      title: `${info.nome}: ${peca.name || `${this._endpointLabel(peca.fromId)} — ${this._endpointLabel(peca.toId)}`}`,
      preview: this._buildPreviewWithIcon({ kind: 'resistor', piece: peca }),
      message: came ? 'O contato fica fechado enquanto o eixo está neste pedaço da volta (0 = posição de repouso, 100 = uma volta inteira).' : '',
      fields: [
        ...(came
          ? [{ key: 'de', label: 'Fecha em (% da volta)', type: 'text', value: pct(peca.de) }, { key: 'ate', label: 'Abre em (% da volta)', type: 'text', value: pct(peca.ate) }]
          : [{ key: 'valor', label: info.rotulo, type: 'text', value: escreverMedida(peca.valor) }]),
        { key: 'name', label: 'Nome (opcional)', type: 'text', value: peca.name || '' },
      ],
      confirmLabel: 'Salvar',
    });
    if (!result) return;
    if (came) {
      const de = lerMedida(result.de) / 100; const ate = lerMedida(result.ate) / 100;
      if (!(de >= 0 && ate > de && ate <= 1)) { notificationCenter.notify('A came precisa de um começo e um fim entre 0 e 100, com o fim depois do começo.'); return; }
      peca.de = de; peca.ate = ate;
    } else {
      const v = lerMedida(result.valor); if (!(v > 0 || (v === 0 && peca.tipo === 'resistor'))) { notificationCenter.notify(`Valor não entendido: "${result.valor}". Exemplos: 470, 4k7, 100u, 0,5.`); return; }
      peca.valor = v;
    }
    peca.name = (result.name || '').trim() || null;
    this._markDirty();
    this._render();
  }

  /**
   * Clique com a ferramenta "Diodo" (ao lado do "Resistor" — ver class
   * DiodePiece). Mesmos dois jeitos de usar do Resistor, com uma diferença
   * importante: a ORDEM dos cliques importa — o 1º é sempre o ÂNODO, o 2º é
   * sempre o CÁTODO (a tensão só passa nesse sentido).
   *   1) Ligação direta: 1º clique num terminal/nó já existente marca o
   *      ânodo; 2º clique em OUTRO terminal/nó fecha o diodo ali, como
   *      cátodo (clicar de novo no ânodo cancela; clicar numa área vazia
   *      enquanto isso está pendente também cancela).
   *   2) Colocar um novo, solto: clicar numa área vazia SEM ligação
   *      pendente coloca um diodo pronto, com dois nós PRÓPRIOS (o da
   *      esquerda é o ânodo, o da direita o cátodo — mesma orientação do
   *      símbolo, que sempre aponta da esquerda para a direita).
   */
  _handleDiodoClick(x, y) {
    const hitEndpoint = this._hitTestEndpoint(x, y);

    if (this._diodeStartId) {
      if (hitEndpoint) {
        if (hitEndpoint.piece.id === this._diodeStartId) {
          this._diodeStartId = null; // clicou de novo no ânodo: cancela
          return;
        }
        this.diodePieces.push(new DiodePiece(this._nextDiodeId(), this._diodeStartId, hitEndpoint.piece.id));
        this._diodeStartId = null;
        this._markDirty();
        return;
      }
      // clicou fora de qualquer terminal/nó enquanto desenhava: cancela
      this._diodeStartId = null;
      return;
    }

    if (hitEndpoint) {
      this._diodeStartId = hitEndpoint.piece.id; // este é o ÂNODO
      return;
    }

    // Clique numa área vazia: coloca um diodo NOVO, já pronto, com dois nós
    // PRÓPRIOS (nodeA = ânodo, à esquerda; nodeB = cátodo, à direita) — mesma
    // ideia do Resistor solto.
    const sx = this._snap(x);
    const sy = this._snap(y);
    const nodeA = new Node(this._nextNodeId(), sx - 15, sy);
    const nodeB = new Node(this._nextNodeId(), sx + 15, sy);
    this.nodes.push(nodeA, nodeB);
    this.diodePieces.push(new DiodePiece(this._nextDiodeId(), nodeA.id, nodeB.id));
    this._markDirty();
  }

  /** Diálogo do diodo (duplo-clique): queda de tensão em condução (V, 0,7 de fábrica) e nome opcional — valor de FÁBRICA deste componente (cada instância já colocada na grade pode ter o seu próprio, editável na caixa de informações dela — ver openComponentInstanceDialog, tools.js). */
  async _openDiodoDialog(diodo) {
    const fromLabel = this._endpointLabel(diodo.fromId);
    const toLabel = this._endpointLabel(diodo.toId);
    const titleLabel = diodo.name || `${fromLabel} (ânodo) — ${toLabel} (cátodo)`;

    const result = await showFormDialog({
      title: `Diodo: ${titleLabel}`,
      preview: this._buildPreviewWithIcon({ kind: 'diodo', piece: diodo }),
      fields: [
        { key: 'dropVoltage', label: 'Queda de tensão em condução (V)', type: 'number', step: 'any', value: diodo.dropVoltage },
        { key: 'ohms', label: 'Resistor embutido em série (vazio = sem; ex.: 470, 1k)', type: 'text', value: diodo.ohms ? escreverMedida(diodo.ohms) : '' },
        { key: 'name', label: 'Nome (opcional)', type: 'text', value: diodo.name || '' },
      ],
      confirmLabel: 'Salvar',
    });
    if (!result || Number.isNaN(result.dropVoltage)) return;

    diodo.dropVoltage = result.dropVoltage;
    diodo.ohms = Math.max(0, lerMedida(result.ohms) || 0);
    diodo.name = (result.name || '').trim() || null;
    this._markDirty();
    this._render();
  }

  /**
   * Clique com a ferramenta "Porta E"/"Porta OU"/"Porta NÃO" (this.activePiece
   * é 'and'/'or'/'not' — ver GatePiece/GATE_INPUT_COUNTS). Sequência de
   * cliques: primeiro as ENTRADAS (2 para E/OU, 1 para NÃO), por último a
   * SAÍDA — ao completar a sequência, a porta é criada. Clicar de novo no
   * 1º ponto (antes de mais nenhum outro) cancela; clicar numa área vazia
   * enquanto uma sequência está em andamento também cancela. Clicar numa
   * área vazia SEM nada pendente coloca uma porta pronta, com nós PRÓPRIOS
   * (entradas à esquerda, saída à direita) — mesma ideia do Resistor/Diodo
   * soltos, prontos para ligar via "Contato" a terminais de verdade depois.
   */
  _handleGateClick(x, y) {
    const type = this.activePiece;
    const inputCount = GATE_INPUT_COUNTS[type] || 2;
    const hitEndpoint = this._hitTestEndpoint(x, y);

    if (this._gatePendingIds.length > 0) {
      if (hitEndpoint) {
        if (this._gatePendingIds.length === 1 && hitEndpoint.piece.id === this._gatePendingIds[0]) {
          this._gatePendingIds = []; // clicou de novo no 1º ponto: cancela
          return;
        }
        this._gatePendingIds.push(hitEndpoint.piece.id);
        if (this._gatePendingIds.length === inputCount + 1) {
          const outputId = this._gatePendingIds.pop();
          this.gatePieces.push(new GatePiece(this._nextGateId(), type, this._gatePendingIds, outputId));
          this._gatePendingIds = [];
          this._markDirty();
        }
        return;
      }
      // clicou fora de qualquer terminal/nó enquanto desenhava: cancela
      this._gatePendingIds = [];
      return;
    }

    if (hitEndpoint) {
      this._gatePendingIds = [hitEndpoint.piece.id];
      return;
    }

    // Clique numa área vazia: coloca uma porta NOVA, já pronta, com nós
    // PRÓPRIOS (entradas empilhadas à esquerda, saída à direita).
    const sx = this._snap(x);
    const sy = this._snap(y);
    const spacing = 16;
    const inputIds = [];
    for (let i = 0; i < inputCount; i++) {
      const ny = sy + (i - (inputCount - 1) / 2) * spacing;
      const node = new Node(this._nextNodeId(), sx - 20, ny);
      this.nodes.push(node);
      inputIds.push(node.id);
    }
    const outNode = new Node(this._nextNodeId(), sx + 20, sy);
    this.nodes.push(outNode);
    this.gatePieces.push(new GatePiece(this._nextGateId(), type, inputIds, outNode.id));
    this._markDirty();
  }

  /** Diálogo da porta lógica (duplo-clique): só nome opcional (o tipo/entradas/saída não mudam depois de criada). */
  async _openGateDialog(gate) {
    const inputLabels = gate.inputIds.map((id) => this._endpointLabel(id)).join(', ');
    const outputLabel = this._endpointLabel(gate.outputId);
    const titleLabel = gate.name || `${GATE_LABELS[gate.type] || gate.type}: ${inputLabels} → ${outputLabel}`;

    const result = await showFormDialog({
      title: `Porta ${GATE_LABELS[gate.type] || gate.type}: ${titleLabel}`,
      preview: this._buildPreviewWithIcon({ kind: 'gate', piece: gate }),
      fields: [
        { key: 'name', label: 'Nome (opcional)', type: 'text', value: gate.name || '' },
      ],
      confirmLabel: 'Salvar',
    });
    if (!result) return;

    gate.name = (result.name || '').trim() || null;
    this._markDirty();
    this._render();
  }

  /**
   * Clique com a ferramenta "Temporizador": em cima de um já existente, não
   * faz nada (mover é por arrasto — ver mousedown/mousemove/mouseup); num
   * ponto vazio, cria um novo — com seus DOIS nós próprios (ver class Node),
   * um de cada lado, prontos para ligar via "Contato" a terminais de
   * verdade. Vários temporizadores no mesmo componente têm cada um seu par
   * de nós, então não se confundem entre si.
   */
  _handleTimerClick(x, y) {
    const hit = this._hitTestTimer(x, y);
    if (hit) return;

    const sx = this._snap(x);
    const sy = this._snap(y);
    const nodeA = new Node(this._nextNodeId(), sx - 15, sy);
    const nodeB = new Node(this._nextNodeId(), sx + 15, sy);
    this.nodes.push(nodeA, nodeB);
    const timer = new TimerPiece(this._nextTimerId(), sx, sy, nodeA.id, nodeB.id);
    this.timers.push(timer);
    this._markDirty();
    this._render();
  }

  _hitTestTimer(x, y) {
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i];
      if (Math.hypot(t.x - x, t.y - y) <= TIMER_HIT_RADIUS) return t;
    }
    return null;
  }

  /** Reposiciona os dois nós de um temporizador para acompanhar o corpo dele (chamado ao arrastar). */
  _syncTimerNodes(timer) {
    const nodeA = this.nodes.find((n) => n.id === timer.nodeAId);
    const nodeB = this.nodes.find((n) => n.id === timer.nodeBId);
    if (nodeA) { nodeA.x = timer.x - 15; nodeA.y = timer.y; }
    if (nodeB) { nodeB.x = timer.x + 15; nodeB.y = timer.y; }
  }

  /** Cria os dois nós próprios (polo +/-) de uma fonte NOVA, um de cada lado dela. */
  _createSourceNodes(source) {
    const nodeA = new Node(this._nextNodeId(), source.x - SOURCE_NODE_OFFSET, source.y);
    const nodeB = new Node(this._nextNodeId(), source.x + SOURCE_NODE_OFFSET, source.y);
    this.nodes.push(nodeA, nodeB);
    source.nodeAId = nodeA.id;
    source.nodeBId = nodeB.id;
  }

  /**
   * Fonte carregada de uma definição salva ANTES de a fonte ganhar nós
   * próprios (sem nodeAId/nodeBId): cria os dois nós agora e, para preservar
   * o comportamento elétrico de antes (polo "+" = 1º terminal do componente,
   * polo "−" = 2º), liga cada um por um Contato automático — assim a fonte
   * migrada continua funcionando exatamente como antes, só que agora com a
   * ligação explícita (visível e editável) em vez de implícita pela ordem
   * dos terminais. Não faz nada se a fonte já tiver seus próprios nós.
   */
  _migrateLegacySourceNodes(source) {
    if (source.nodeAId && this._ponto(source.nodeAId)) return; // o polo pode ser um nó próprio ou direto um terminal (Gerador, Fonte CA)

    this._createSourceNodes(source);
    const positive = this.terminals[0];
    const negative = this.terminals[1];
    if (positive) this.contacts.push(new Contact(this._nextContactId(), source.nodeAId, positive.id));
    if (negative) this.contacts.push(new Contact(this._nextContactId(), source.nodeBId, negative.id));
  }

  /** Diálogo do temporizador (duplo-clique): tempo de ativação, só desta instância. */
  async _openTimerPieceDialog(timer) {
    const result = await showFormDialog({
      title: 'Temporizador',
      confirmLabel: 'Salvar',
      preview: this._buildPreviewWithIcon({ kind: 'timer', piece: timer }),
      fields: [
        { key: 'activationMs', label: 'Tempo de ativação (ms)', type: 'number', step: 'any', value: timer.activationMs },
      ],
    });
    if (!result) return;

    timer.activationMs = Number.isFinite(result.activationMs) && result.activationMs > 0 ? result.activationMs : 150;
    this._markDirty();
    this._render();
  }

  /** Novo id de bloco do fluxo unificado da aba Script (ver this._scriptBlocks). */
  _nextScriptBlockId() {
    this._scriptBlockCounter = (this._scriptBlockCounter || 0) + 1;
    return `sb${this._scriptBlockCounter}`;
  }

  /**
   * Monta this._scriptBlocks a partir de um drawScript já existente (ex.:
   * componente recém-carregado): um bloco de código no início, um card por
   * peça e, no fim, o de Lógica, que representa this.logicRules/logicScript
   * (editado por duplo-clique — ver _openLogicCardEditor).
   */
  _scriptBlocksFromDrawScript(script) {
    const blocks = [];
    // Um script AUTO-GERADO por uma versão antiga (marca d'água
    // AUTO_GENERATED_DRAWSCRIPT_MARKER, tools.js) é
    // descartado aqui: agora cada peça já tem seu PRÓPRIO flash card (ver
    // abaixo) e o desenho de um componente sem drawScript já é 100% guiado
    // por elas + a ordem dos cards (definition.pieceOrder — ver
    // drawComponentShape, tools.js), então aquele código gerado ficaria só
    // duplicando, sem função, o que os cards de peça já fazem sozinhos. Um
    // script ESCRITO À MÃO (sem a marca d'água) continua preservado, igual
    // a sempre.
    if (script && script.trim() && !script.startsWith(AUTO_GENERATED_DRAWSCRIPT_MARKER)) {
      blocks.push({ id: this._nextScriptBlockId(), kind: 'code', text: script });
    }
    // Um card por peça já existente (task #339-343) — reaproveita a mesma
    // varredura de _syncPieceCards, chamada a cada quadro depois (ver
    // _render()), mas aqui só na carga inicial (abrir um componente salvo,
    // ou "Limpar"). Na ordem de PIECE_KIND_ARRAYS, que é a de desenho.
    for (const [pieceKind, arrayName] of Object.entries(PIECE_KIND_ARRAYS)) {
      for (const piece of this[arrayName]) blocks.push({ id: this._nextScriptBlockId(), kind: 'piece', pieceKind, pieceId: piece.id });
    }
    blocks.push({ id: this._nextScriptBlockId(), kind: 'logic' });
    return blocks;
  }

  /**
   * Mantém this._scriptBlocks em dia com as peças de verdade do componente:
   * acrescenta um novo flash card (sempre no fim, logo antes do card de
   * Lógica) para qualquer peça inserida que ainda não tenha um — task #340
   * ("novo card ao inserir elemento") — e remove o card de qualquer peça
   * apagada. Chamado a cada quadro enquanto a aba Script estiver aberta (ver
   * _render()): mais simples e mais confiável do que caçar cada um dos ~14
   * pontos de inserção de peça espalhados pelo arquivo (clique direto,
   * colar, desfazer/refazer, etc. — todos cobertos automaticamente, sem
   * precisar de nenhum gancho extra em cada um). Retorna true só quando a
   * ESTRUTURA (cards adicionados/removidos) mudou de verdade — o chamador só
   * precisa recriar o DOM da aba Script nesse caso (ver _renderScriptFlow);
   * uma peça só MUDANDO de posição/valor usa _updatePieceCardValues em vez
   * disso, sem recriar nada (preserva o foco/arrasto em andamento no card).
   */
  _syncPieceCards() {
    const present = new Set();
    for (const [pieceKind, arrayName] of Object.entries(PIECE_KIND_ARRAYS)) for (const piece of this[arrayName]) present.add(`${pieceKind}:${piece.id}`);

    const known = new Set(
      this._scriptBlocks.filter((b) => b.kind === 'piece').map((b) => `${b.pieceKind}:${b.pieceId}`)
    );

    let changed = false;
    const beforeLength = this._scriptBlocks.length;
    this._scriptBlocks = this._scriptBlocks.filter((b) => b.kind !== 'piece' || present.has(`${b.pieceKind}:${b.pieceId}`));
    if (this._scriptBlocks.length !== beforeLength) changed = true;

    const appendNew = (pieceKind, id) => {
      const key = `${pieceKind}:${id}`;
      if (known.has(key)) return;
      const bloco = { id: this._nextScriptBlockId(), kind: 'piece', pieceKind, pieceId: id };
      this._scriptBlocks.splice(this._lugarDoCard(ComponentEditor._ehDesenho(bloco)), 0, bloco);
      changed = true;
    };
    for (const [pieceKind, arrayName] of Object.entries(PIECE_KIND_ARRAYS)) for (const piece of this[arrayName]) appendNew(pieceKind, piece.id);

    if (changed) this._cardsMudaram = true; // os cards na tela estão atrasados (ver _render)
    return changed;
  }

  /**
   * Restaura a ordem dos flash cards de peça a partir de definition.pieceOrder
   * (chamado só uma vez, ao carregar um componente salvo — ver _loadDefinition)
   * — sem isto, this._scriptBlocks ficaria sempre na ordem "de fábrica" dos
   * arrays (this.boxes/this.terminals/...), perdendo qualquer reordenação
   * feita antes de salvar (task #342). Peças fora do pieceOrder salvo (ex.:
   * arquivo de uma sessão anterior a este recurso, ou tipos que não entram
   * nele — contato/resistor/diodo/porta/temporizador) mantêm a ordem
   * relativa de sempre, logo depois das que estavam no pieceOrder.
   */
  _applyPieceOrderFromDefinition(pieceOrder) {
    if (!Array.isArray(pieceOrder) || !pieceOrder.length) return;
    const porChave = new Map(this._scriptBlocks.filter((b) => b.kind === 'piece').map((b) => [`${b.pieceKind}:${b.pieceId}`, b]));
    const ordenados = [];
    for (const e of pieceOrder) {
      if (e.kind === 'code') { ordenados.push({ id: this._nextScriptBlockId(), kind: 'code', text: e.text || '' }); continue; } // código à mão intercalado (v0.195)
      const chave = `${e.kind}:${e.id}`; const b = porChave.get(chave);
      if (b) { ordenados.push(b); porChave.delete(chave); }
    }
    const resto = this._scriptBlocks.filter((b) => !ordenados.includes(b)); const doTipo = (k) => resto.filter((b) => b.kind === k);
    this._scriptBlocks = [...doTipo('code'), ...ordenados, ...doTipo('piece'), ...doTipo('logic')];
  }

  /** O bloco aparece desenhado na grade (forma, texto ou código à mão)? */
  static _ehDesenho(b) { return b.kind === 'code' || (b.kind === 'piece' && ['box', 'line', 'ellipse', 'text'].includes(b.pieceKind)); }

  /** Onde entra um card novo: um desenho, logo por cima dos outros desenhos (e por baixo dos terminais); o resto, no fim, antes da Lógica. */
  _lugarDoCard(ehDesenho) {
    const v = this._scriptBlocks;
    if (ehDesenho) { let i = 0; v.forEach((b, k) => { if (ComponentEditor._ehDesenho(b)) i = k + 1; }); return i; }
    const l = v.findIndex((b) => b.kind === 'logic'); return l === -1 ? v.length : l;
  }

  /** Acha a peça de verdade (terminal/contato/resistor/.../texto) a partir do {pieceKind, pieceId} salvo num flash card — ver PIECE_KIND_ARRAYS. */
  _findPiece(pieceKind, pieceId) {
    const arrayName = PIECE_KIND_ARRAYS[pieceKind];
    if (!arrayName) return null;
    return (this[arrayName] || []).find((p) => p.id === pieceId) || null;
  }

  /** Ícone do flash card (task #341) — and/or/not usam o próprio piece.type; os outros usam o pieceKind direto. */
  _pieceCardIconHtml(pieceKind, piece) {
    const key = pieceKind === 'gate' ? (piece && piece.type) || 'and' : (pieceKind === 'resistor' && piece ? piece.tipo : pieceKind);
    return PIECE_CARD_ICONS[key] || '';
  }

  /** Título mostrado no flash card de peça. */
  _pieceCardTitle(pieceKind, piece) {
    if (!piece) return pieceKind;
    switch (pieceKind) {
      case 'terminal': return `Terminal (${piece.role || piece.id})`;
      case 'contact': return piece.name ? `Contato "${piece.name}"` : 'Contato';
      case 'resistor': return piece.name ? `${LIGACOES[piece.tipo].nome} "${piece.name}"` : LIGACOES[piece.tipo].nome;
      case 'diodo': return piece.name ? `Diodo "${piece.name}"` : 'Diodo';
      case 'gate': return `Porta ${GATE_LABELS[piece.type] || piece.type}`;
      case 'source': return `Fonte (${ondaDaFonte(piece)})`;
      case 'timer': return 'Temporizador';
      case 'box': return 'Retângulo';
      case 'line': return 'Reta';
      case 'ellipse': return 'Elipse';
      case 'text': return piece.text ? `Texto "${piece.text}"` : 'Texto';
      default: return pieceKind;
    }
  }

  /**
   * Valor absoluto ao vivo (task #343) mostrado abaixo do título — atualizado
   * a cada quadro enquanto o card existir (ver _updatePieceCardValues), sem
   * precisar reabrir/recriar o card nenhuma vez.
   */
  _pieceCardValueText(pieceKind, piece) {
    if (!piece) return '';
    // Em volta da origem (0,0 = centro), as mesmas coordenadas que o código à mão usa.
    const p = (x, y) => `(${Math.round(x - CE_ORIGEM.x)}, ${Math.round(y - CE_ORIGEM.y)})`; const liga = () => `${this._endpointLabel(piece.fromId)} — ${this._endpointLabel(piece.toId)}`;
    switch (pieceKind) {
      case 'terminal':
      case 'text':
        return p(piece.x, piece.y);
      case 'timer':
        return `${piece.activationMs} ms`;
      case 'source':
        return `${medidaComUnidade(piece.voltage, 'V')}${piece.freq || piece.wave || piece.sourceType === 'ac' ? ` · ${medidaComUnidade(piece.freq || 1, 'Hz')}` : ''}`;
      case 'box':
      case 'ellipse':
        return `${p(piece.x, piece.y)} · ${Math.round(piece.width)}×${Math.round(piece.height)}`;
      case 'line':
        return `${p(piece.x1, piece.y1)} → ${p(piece.x2, piece.y2)}`;
      case 'resistor':
        return `${piece.tipo === 'came' ? `${Math.round(piece.de * 100)}–${Math.round(piece.ate * 100)}% da volta` : medidaComUnidade(piece.valor, LIGACOES[piece.tipo].unidade)} · ${liga()}`;
      case 'diodo':
        return `${medidaComUnidade(piece.dropVoltage, 'V')}${piece.ohms ? ` + ${medidaComUnidade(piece.ohms, 'Ω')}` : ''} · ${this._endpointLabel(piece.fromId)} → ${this._endpointLabel(piece.toId)}`;
      case 'gate':
        return `${piece.inputIds.map((id) => this._endpointLabel(id)).join(', ')} → ${this._endpointLabel(piece.outputId)}`;
      case 'contact':
        return liga();
      default:
        return '';
    }
  }

  /** Duplo-clique num flash card de peça: abre o mesmo diálogo de sempre (mesmo caminho de _onCanvasDoubleClick), a partir do próprio card. */
  _openPieceCardDialog(pieceKind, piece) {
    if (!piece) return;
    this._recordEditorUndo('Peça editada');
    switch (pieceKind) {
      case 'source': this._openSourceDialog(piece); return;
      case 'terminal': this._openTerminalRoleDialog(piece); return;
      case 'contact': this._openContactDialog(piece); return;
      case 'resistor': this._openResistorDialog(piece); return;
      case 'diodo': this._openDiodoDialog(piece); return;
      case 'gate': this._openGateDialog(piece); return;
      case 'timer': this._openTimerPieceDialog(piece); return;
      case 'text': this._openTextDialog(piece); return;
      case 'box': this._openDrawElementColorDialog(piece, 'Retângulo'); return;
      case 'line': this._openDrawElementColorDialog(piece, 'Reta'); return;
      case 'ellipse': this._openDrawElementColorDialog(piece, 'Elipse'); return;
      default:
    }
  }

  /**
   * Gera o texto do código de desenho "de fábrica" de uma peça DESENHÁVEL
   * (ver PIECE_DRAWABLE_KINDS) — mesmas chamadas de ctx usadas pelos
   * "drawOne*" internos de drawComponentShape (tools.js), só que em
   * coordenadas LOCAIS diretas (sem escala/câmera: mesmo espaço que um
   * bloco de código à mão já recebe — ver drawComponentCustomScript,
   * tools.js — "0,0 é o centro, unidades = as mesmas usadas por
   * boxes/terminals/sources"). Serve de ponto de partida ao abrir
   * "_openPieceCodeEditor" — se o usuário salvar SEM mudar nada aqui, o
   * card continua uma peça de verdade (sem conversão); qualquer edição vira
   * um bloco "código escrito à mão" (ver _openPieceCodeEditor).
   */
  _pieceDrawCodeSnippet(pieceKind, piece) {
    // O código desenha a partir do centro (0,0); a peça guarda coordenadas do
    // editor — sem o desconto, a peça convertida em código pulava para longe.
    const X = (v) => +(v - CE_ORIGEM.x).toFixed(3); const Y = (v) => +(v - CE_ORIGEM.y).toFixed(3); const s = (v) => JSON.stringify(v);
    const traco = () => [`ctx.strokeStyle = ${s(piece.color || '#fff5e0')};`, `ctx.lineWidth = ${piece.strokeWidth || 1.5};`, ...(piece.dashed ? ['ctx.setLineDash([6, 4]);'] : [])];
    const fundo = `ctx.fillStyle = ${s(piece.fillColor || 'rgba(255, 245, 224, 0.25)')};`;
    const bolinha = (raio, cor) => ['ctx.beginPath();', `ctx.arc(${X(piece.x)}, ${Y(piece.y)}, ${raio}, 0, Math.PI * 2);`, "ctx.fillStyle = '#1e1e1e';", 'ctx.fill();', `ctx.strokeStyle = ${s(cor)};`, 'ctx.lineWidth = 2;', 'ctx.stroke();'];
    const linhas = {
      box: () => {
        const r = `${X(piece.x)}, ${Y(piece.y)}, ${piece.width}, ${piece.height}`;
        return ['ctx.save();', ...(piece.filled ? [fundo, `ctx.fillRect(${r});`] : []), ...traco(), `ctx.strokeRect(${r});`, 'ctx.restore();'];
      },
      line: () => ['ctx.save();', ...traco(), 'ctx.beginPath();', `ctx.moveTo(${X(piece.x1)}, ${Y(piece.y1)});`,
        piece.curva ? `ctx.bezierCurveTo(${X(piece.cx1)}, ${Y(piece.cy1)}, ${X(piece.cx2)}, ${Y(piece.cy2)}, ${X(piece.x2)}, ${Y(piece.y2)});` : `ctx.lineTo(${X(piece.x2)}, ${Y(piece.y2)});`,
        'ctx.stroke();', 'ctx.restore();'],
      ellipse: () => ['ctx.save();', 'ctx.beginPath();', `ctx.ellipse(${X(piece.x + piece.width / 2)}, ${Y(piece.y + piece.height / 2)}, ${piece.width / 2}, ${piece.height / 2}, 0, 0, Math.PI * 2);`,
        ...(piece.filled ? [fundo, 'ctx.fill();'] : []), ...traco(), 'ctx.stroke();', 'ctx.restore();'],
      text: () => ['ctx.save();', `ctx.font = ${s(this._textFontString(piece))};`, `ctx.textAlign = ${s(piece.align || 'center')};`, "ctx.textBaseline = 'middle';",
        `ctx.fillStyle = ${s(piece.color || '#fff5e0')};`, `ctx.fillText(${s(piece.text || '')}, ${X(piece.x)}, ${Y(piece.y)});`, 'ctx.restore();'],
      terminal: () => bolinha(5, '#4caf50'),
      source: () => bolinha(7, '#4fc3f7'),
    }[pieceKind];
    return linhas ? linhas().join('\n') : '';
  }

  /**
   * Duplo-clique no CORPO do flash card de uma peça (não no ícone/título —
   * ver _renderScriptFlow) — habilita a edição INLINE do código com o
   * desenho "de fábrica" desta peça (ver _pieceDrawCodeSnippet), diretamente
   * dentro do próprio card (ver "block._editingCode" em _renderScriptFlow —
   * task #369, substituindo a janela separada que existia antes aqui).
   * Salvar SEM alterar nada mantém o card como peça de verdade (nenhuma
   * conversão); qualquer edição no texto remove a peça de verdade (do array
   * correspondente — ver PIECE_KIND_ARRAYS) e transforma este MESMO bloco
   * num card de "código escrito à mão" (kind 'code') com o texto editado.
   */
  /** Atualiza só o texto do valor ao vivo de cada card de peça já no DOM (task #343) — sem recriar nada, preserva foco/arrasto em andamento. */
  _updatePieceCardValues() {
    if (!this._scriptFlowEl) return;
    this._scriptFlowEl.querySelectorAll('[data-block-id]').forEach((el) => {
      const block = this._scriptBlocks.find((b) => b.id === el.dataset.blockId);
      if (!block || block.kind !== 'piece') return;
      const piece = this._findPiece(block.pieceKind, block.pieceId);
      const valueEl = el.querySelector('.ce-flash-card-value');
      if (valueEl && piece) valueEl.textContent = this._pieceCardValueText(block.pieceKind, piece);
    });
  }

  /** Concatena só os blocos 'code' (na ordem atual) em this.drawScript — 'piece' e 'logic' não entram aqui: cada peça já vira desenho sozinha via definition.pieceOrder (ver drawComponentShape, tools.js), e a Lógica mora só em this.logicRules/this.logicScript. */
  _rebuildDrawScriptFromBlocks() {
    this.drawScript = this._scriptBlocks
      .filter((b) => b.kind === 'code')
      .map((b) => b.text || '')
      .filter((t) => t.trim())
      .join('\n\n');
    this._updateScriptStatus();
  }

  _updateScriptStatus() {
    if (!this._scriptStatusEl) return;
    this._scriptStatusEl.textContent = 'Um card por peça e por bloco de código — arraste para reordenar: o do topo é desenhado primeiro, o de baixo fica por cima.';
  }

  /** Chamado logo após inserir/apagar uma peça — mantém o fluxo da aba Script em dia (task #340: novo card ao inserir elemento). */
  _autoSyncDrawScript() {
    this._syncPieceCards();
    this._rebuildDrawScriptFromBlocks();
    if (this._scriptPanelOpen) this._renderScriptFlow();
  }

  /**
   * Renderiza o fluxo de "flash cards" + blocos de código à mão (aba
   * "Script" — ver this._scriptBlocks). Cada card de peça e o de Lógica é uma
   * caixa não editável diretamente (duplo-clique abre o editor certo); cada
   * bloco 'code' é um <textarea> editável direto, com uma alcinha de
   * arrastar própria (⠿) para não brigar com a seleção de texto. Drag/drop
   * nativo (dragstart/dragover/drop) reordena this._scriptBlocks; um "flip"
   * simples (técnica FLIP: guarda a posição de cada card ANTES de
   * reordenar, e anima a diferença até a posição nova) dá a sensação de
   * "encaixar" pedida pelo usuário.
   */
  /**
   * v0.191 — "Tipo" do componente (definition.kind) editável pela própria
   * interface. Antes só dava para mudar pela aba JSON, que saiu da tela: um
   * Relé, Chave, Lâmpada, LED, Vcc, GND, Texto, Seta, Linha, Retângulo ou
   * Elipse não podia ser gerado do zero só com as ferramentas do editor.
   * v0.195: embaixo do Tipo, os papéis que os terminais precisam ter (o que
   * falta aparece em vermelho; clicar dá o papel a um terminal livre) e os
   * parâmetros do tipo (ver TIPOS_DE_COMPONENTE e PARAMETROS), mais o tamanho e
   * o que não escrever na grade.
   */
  _syncKindControls() {
    if (!this._kindSelect) return;
    const kind = this.kind || '';
    if (!Array.from(this._kindSelect.options).some((o) => o.value === kind)) {
      const custom = document.createElement('option');
      custom.value = kind;
      custom.textContent = `${kind} (próprio)`;
      this._kindSelect.appendChild(custom);
    }
    this._kindSelect.value = kind;
    if (this._soCodigoInput) this._soCodigoInput.checked = this.soCodigo;

    const info = TIPOS_DE_COMPONENTE.find((t) => t.kind === kind) || {}; const auto = this._tamanhoDasPecas(CE_ORIGEM);
    const papeis = (info.papeis || []).map((p) => [p, this.terminals.some((t) => t.role === p || t.id === p)]);
    const assinatura = JSON.stringify([kind, papeis, (info.campos || []).map((c) => this._lerParametro(c)), this.tamanho, this._origemFixa ? auto : 0, !!this.extras.hideRoles, !!this.extras.hideVoltages]);
    if (assinatura === this._paramsAssinatura) return; // nada mudou: não recria os campos (tiraria o foco de quem está digitando)
    this._paramsAssinatura = assinatura;
    const caixa = this._paramsEl; caixa.textContent = '';
    const el = (tag, classe, texto, dica) => { const e = document.createElement(tag); e.className = classe; if (texto) e.textContent = texto; if (dica) e.title = dica; return e; };
    const mudar = (rotulo, fn) => { this._recordEditorUndo(rotulo); fn(); this._markDirty(); this._render(); };
    const numero = (v, vazio, min, aoMudar) => {
      const i = document.createElement('input'); i.type = 'number'; i.step = 'any'; i.className = 'ce-param-num'; i.value = typeof v === 'number' ? v : ''; i.placeholder = vazio || ''; if (min !== undefined) i.min = min;
      i.addEventListener('change', () => { const x = i.value.trim() === '' ? null : Number(i.value); if (x === null || (Number.isFinite(x) && !(min !== undefined && x < min))) aoMudar(x); else i.value = typeof v === 'number' ? v : ''; });
      return i;
    };
    const marca = (rotulo, dica, v, aoMudar) => { const l = el('label', 'ce-param', '', dica); const i = document.createElement('input'); i.type = 'checkbox'; i.checked = v; i.addEventListener('change', () => aoMudar(i.checked)); l.append(i, ` ${rotulo}`); return l; };

    if (papeis.length) {
      const linha = el('div', 'ce-param-linha'); linha.append(el('span', 'ce-param-rotulo', 'Papéis dos terminais:', 'Cada terminal precisa do papel certo para a simulação saber quem é quem (duplo-clique no terminal também muda)'));
      papeis.forEach(([p, tem]) => {
        const b = el('button', `ce-papel ${tem ? 'tem' : 'falta'}`, p, tem ? `Já há um terminal com o papel "${p}"` : `Falta: clique para dar o papel "${p}" ao próximo terminal livre`); b.type = 'button'; b.disabled = tem;
        b.addEventListener('click', () => this._darPapel(p, papeis.map((x) => x[0]))); linha.append(b);
      });
      caixa.append(linha);
    }
    const linha = el('div', 'ce-param-linha');
    (info.campos || []).forEach((c) => {
      const p = PARAMETROS[c]; const v = this._lerParametro(c);
      if (p.caixa) { linha.append(marca(p.rotulo, p.dica, !!v, (x) => mudar(`${p.rotulo}`, () => this._porParametro(c, x)))); return; }
      const l = el('label', 'ce-param', `${p.rotulo} `, p.dica); l.append(numero(v, '', p.min, (x) => mudar(`${p.rotulo} alterada`, () => this._porParametro(c, x))), ` ${p.un || ''}`); linha.append(l);
    });
    const tam = el('label', 'ce-param', 'Tamanho ', 'Largura × altura da área do componente na grade (clicar, selecionar, desviar os fios). Vazio = automático: cobre as peças e o desenho');
    const lado = (k, v) => numero(this.tamanho[k], this._origemFixa && v ? String(Math.round(v)) : 'auto', 0, (x) => mudar('Tamanho alterado', () => { this.tamanho[k] = x || null; }));
    tam.append(lado('w', auto.w), ' × ', lado('h', auto.h)); linha.append(tam);
    if (this.terminals.length) {
      linha.append(marca('sem papéis', 'Não escrever na grade o papel ao lado de cada terminal (use quando o desenho já os identifica)', !!this.extras.hideRoles, (x) => mudar('Papéis na grade', () => { if (x) this.extras.hideRoles = true; else delete this.extras.hideRoles; })));
      linha.append(marca('sem tensões', 'Não escrever na grade a tensão ao lado de cada terminal (use quando eles são muito juntos)', !!this.extras.hideVoltages, (x) => mudar('Tensões na grade', () => { if (x) this.extras.hideVoltages = true; else delete this.extras.hideVoltages; })));
    }
    caixa.append(linha);
    if (info.dica) caixa.append(el('div', 'ce-param-dica', info.dica));
  }

  _lerParametro(c) { const { campo } = PARAMETROS[c]; const v = campo ? this[campo] : this.extras[c]; return v === undefined ? null : v; }

  _porParametro(c, v) { const { campo } = PARAMETROS[c]; if (campo) this[campo] = v; else if (v === null || v === false) delete this.extras[c]; else this.extras[c] = v; }

  /** Dá um papel ao primeiro terminal que ainda não tem nenhum dos papéis do tipo. */
  _darPapel(papel, papeis) {
    const livre = this.terminals.find((t) => !papeis.includes(t.role));
    if (!livre) { notificationCenter.notify(`Não há terminal livre para o papel "${papel}": coloque mais um terminal.`); return; }
    this._recordEditorUndo('Papel do terminal'); livre.role = papel; this._markDirty(); this._render();
  }

  _renderScriptFlow() {
    if (!this._scriptFlowEl) return;
    const flow = this._scriptFlowEl;
    this._cardsMudaram = false;
    this._syncKindControls();

    // Tarefa #418 (usuário: "ao excluir um flash card, o scroll deve ser
    // preservado — atualmente o scroll volta para o topo"): "flow.innerHTML
    // = ''" mais abaixo troca todo o conteúdo do painel por um DOM novo, o
    // que reseta "scrollTop" pra 0 sozinho (comportamento padrão do
    // navegador ao esvaziar um elemento com rolagem) — guarda o valor de
    // antes e reaplica no final desta função, depois do DOM novo já estar
    // montado (senão não haveria nada pra rolar ainda).
    const scrollTopBefore = flow.scrollTop;

    // FLIP: posições de tela ANTES de recriar o DOM (por id de bloco).
    const before = new Map();
    flow.querySelectorAll('[data-block-id]').forEach((el) => {
      before.set(el.dataset.blockId, el.getBoundingClientRect());
    });

    flow.innerHTML = '';

    // Reordenar arrastando (task #369): TODOS os tipos de bloco (peça/lógica/
    // código à mão) agora usam a MESMA técnica "makeGhostReorderable"
    // (toolbar.js — fantasma seguindo o cursor + placeholder + flip EM TEMPO
    // REAL dos vizinhos, célula por "o cursor está dentro do retângulo") —
    // pedido do usuário: "faça com que, quando se está arrastando o flash
    // card, a animação do flip entre os flash cards vizinhos ocorra (não só
    // quando solta ele na nova posição)... é o mesmo mecanismo da barra
    // lateral". Antes, cards 'piece'/'logic' ainda usavam drag-and-drop
    // NATIVO do navegador (dragstart/dragover/drop, mais abaixo) — o flip só
    // acontecia depois de soltar (reconstruindo tudo), e o cursor nativo do
    // navegador piscava entre a seta normal e o símbolo de "negado" durante
    // o arrasto (bug relatado pelo usuário) — makeGhostReorderable não usa a
    // API nativa de drag-and-drop, então esse problema também some.
    const handleReorderEnd = () => {
      const byId = new Map(this._scriptBlocks.map((b) => [b.id, b]));
      const newOrder = Array.from(flow.children)
        .map((c) => byId.get(c.dataset.blockId))
        .filter(Boolean);
      if (newOrder.length === this._scriptBlocks.length && newOrder.some((b, i) => b !== this._scriptBlocks[i])) { this._recordEditorUndo('Cards reordenados'); this._scriptBlocks = newOrder; }
      this._rebuildDrawScriptFromBlocks();
      this._markDirty();
      this._render();
    };

    this._scriptBlocks.forEach((block) => {
      const el = document.createElement('div');
      el.dataset.blockId = block.id;

      if (block.kind === 'code') {
        el.className = 'ce-script-code-block';
        const handle = document.createElement('div');
        handle.className = 'ce-script-code-handle';
        handle.textContent = '⠿ código à mão';
        el.appendChild(handle);
        // Arrasto pela alcinha: MESMA técnica da barra lateral de ferramentas
        // (ver makeGhostReorderable, toolbar.js — fantasma seguindo o cursor
        // + placeholder + troca por "dentro do retângulo"), em vez do
        // drag-and-drop nativo usado antes — pedido do usuário: "faça o
        // flip ser como na barra lateral... nos flash cards do segundo
        // editor na parte do código" (1 coluna, igual já era). "onDragEnd"
        // recalcula "this._scriptBlocks" a partir da ordem final do DOM
        // (id a id — a troca em si já aconteceu ao vivo, célula a célula,
        // dentro de makeGhostReorderable).
        makeGhostReorderable(handle, el, flow, {
          ghostClass: 'ce-script-block-ghost',
          placeholderClass: 'ce-script-block-placeholder',
          onDragEnd: handleReorderEnd,
        });
        const textarea = document.createElement('textarea');
        textarea.className = 'ce-script-code-block-input';
        textarea.spellcheck = false;
        textarea.value = block.text || '';
        textarea.placeholder = "// Desenha com ctx (canvas 2D); 0,0 = centro do componente.\n// opts.state traz o estado (on, angle, armProgress...).\n// Ex.: ctx.strokeRect(-15, -25, 30, 50);";
        let gravado = false; // um passo de Desfazer por vez que se entra no campo e muda algo
        textarea.addEventListener('blur', () => { gravado = false; });
        textarea.addEventListener('input', () => {
          if (!gravado) { this._recordEditorUndo('Código alterado'); gravado = true; }
          block.text = textarea.value;
          this._rebuildDrawScriptFromBlocks();
          this._markDirty();
          this._render();
        });
        el.appendChild(textarea);
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'ce-script-block-remove';
        removeBtn.title = 'Remover este bloco de código';
        removeBtn.textContent = '×';
        removeBtn.addEventListener('click', () => {
          this._recordEditorUndo('Bloco de código removido');
          this._scriptBlocks = this._scriptBlocks.filter((b) => b !== block);
          this._rebuildDrawScriptFromBlocks();
          this._renderScriptFlow();
          this._markDirty();
          this._render();
        });
        el.appendChild(removeBtn);
      } else if (block.kind === 'piece') {
        // Um card por PEÇA de verdade (task #339-343): ícone próprio (task
        // #341 — ver PIECE_CARD_ICONS/_pieceCardIconHtml), título + valor
        // absoluto ao vivo (task #343 — o valor é só criado aqui; quem
        // mantém ele em dia quadro a quadro é _updatePieceCardValues, sem
        // recriar o card inteiro). A ORDEM destes cards entre si (mais os
        // outros 'piece' de tipos desenháveis) é exatamente
        // definition.pieceOrder na hora de exportar — ver
        // _buildCenteredDefinition — então arrastar um card aqui muda a
        // ordem de desenho na grade principal (task #342).
        const piece = this._findPiece(block.pieceKind, block.pieceId);
        el.className = 'ce-flash-card ce-flash-card-piece';
        if (!piece) {
          // Peça referenciada já não existe mais (não deveria acontecer —
          // _syncPieceCards remove o card junto — mas fica uma rede de
          // segurança silenciosa em vez de quebrar o fluxo inteiro).
          el.innerHTML = '<div class="ce-flash-card-title">(peça removida)</div>';
        } else if (block._editingCode) {
          // Edição INLINE do código de desenho da peça (task #369) — o
          // próprio flash card se amplia e mostra o código editável ali
          // dentro, em vez de abrir uma janela separada por cima de tudo
          // (era assim antes — ver histórico de _openPieceCodeEditor).
          // Rodapé com a mesma explicação que antes vivia só na janela
          // (pedido do usuário: "essas informações... coloque elas no
          // rodapé dos flash cards") e uma "flag" no topo avisando que,
          // salvando com alguma mudança, isto vira código escrito à mão
          // (pedido do usuário: "quando habilitar para a edição de código,
          // coloque uma flag no flash card, indicando que se trata do seu
          // código").
          el.classList.add('ce-flash-card-editing-code');
          // Pedido do usuário: "a largura do flash card deve ser preservada
          // de modo que se apresente do mesmo jeito que quando não está em
          // edição... a largura deve sempre ser definida tal qual o tamanho
          // do painel de script... não por px". Uma versão anterior travava
          // a largura capturando "el.getBoundingClientRect().width" em px no
          // instante do duplo-clique — funcionava só "por enquanto" (não
          // acompanhava se o painel "Script" fosse redimensionado durante a
          // edição, e podia divergir de um card normal por arredondamento).
          // Removido: ".ce-flash-card-editing-code { width: 100% }" (CSS) já
          // é o MESMO mecanismo (esticar 100% do container flex-column
          // ".ce-script-flow") que deixa um card normal (fora de edição) com
          // a largura do painel — então já nascem idênticos, sem nenhuma
          // largura fixa em JS.
          const original = this._pieceDrawCodeSnippet(block.pieceKind, piece);
          const draft = typeof block._codeDraft === 'string' ? block._codeDraft : original;
          el.innerHTML = `
            <div class="ce-flash-card-editing-header">
              <div class="ce-flash-card-editing-title">${this._pieceCardTitle(block.pieceKind, piece)}</div>
              <span class="ce-flash-card-editing-flag">✎ código à mão (se salvar alterado)</span>
            </div>
            <textarea class="ce-script-code ce-flash-card-code-input" spellcheck="false"></textarea>
            <div class="ce-script-error ce-flash-card-code-error"></div>
            <div class="ce-flash-card-editing-buttons">
              <button type="button" class="ce-btn ce-flash-card-code-cancel" title="Cancelar">
                <svg viewBox="0 0 24 24" width="13" height="13"><line x1="5" y1="5" x2="19" y2="19" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><line x1="19" y1="5" x2="5" y2="19" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
              </button>
              <button type="button" class="ce-btn primary ce-flash-card-code-save" title="Salvar">
                <svg viewBox="0 0 24 24" width="13" height="13"><path d="M4 12.5l5 5L20 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
            </div>
          `;
          const textarea = el.querySelector('.ce-flash-card-code-input');
          textarea.value = draft;
          // Selecionar texto/clicar dentro do textarea não deve iniciar um
          // arrasto de reordenação do card (ver makeGhostReorderable, logo
          // abaixo — agora HABILITADO durante a edição, pela alça do
          // cabeçalho — o stopPropagation aqui evita qualquer ambiguidade de
          // qual mousedown "ganha" o gesto).
          textarea.addEventListener('mousedown', (e) => e.stopPropagation());
          // Pedido do usuário: "quando entra na edição de código do flash
          // card, não está dando para reposicioná-lo (clicar arrastar e
          // soltar pelo seu cabeçalho)" — antes, TODO arrasto ficava
          // desligado enquanto "_editingCode" era true (evitava brigar com a
          // seleção de texto do textarea/cliques nos botões Salvar/
          // Cancelar). Agora usa a MESMA técnica de sempre
          // (makeGhostReorderable, toolbar.js), só que com o CABEÇALHO como
          // alça (em vez do card inteiro) — não conflita com nada de
          // dentro do textarea/botões, que ficam fora da área da alça.
          const editingHeader = el.querySelector('.ce-flash-card-editing-header');
          // Altura "só o suficiente para editar" (pedido do usuário) — NÃO
          // amarrada ao tamanho do painel "Script" (bug relatado: "quanto
          // maior o espaço do script, maior fica o campo" — vinha do
          // "min-height:90px" fixo do CSS, que nem olhava pra quantidade de
          // linhas de verdade). Calcula a partir do número de linhas do
          // rascunho atual (~16px por linha, mesma fonte/line-height de
          // ".ce-script-code" no CSS), com um mínimo (2 linhas) e um teto
          // (12 linhas — dá pra crescer mais arrastando a alcinha
          // "resize: vertical" do CSS na mão, se precisar). Anima de 0 até
          // esse valor (pedido do usuário: "é uma transição de altura: de 0
          // até 'o suficiente'", em vez de tudo mudando de tamanho de
          // supetão) via uma transição CSS em ".ce-flash-card-code-input"
          // — desligada de novo (".style.transition = 'none'") assim que
          // termina, pra não atrapalhar um redimensionamento manual normal
          // depois (ver "resize: vertical" continuando disponível).
          const lineCount = Math.max(1, draft.split('\n').length);
          const targetHeight = Math.min(240, Math.max(40, lineCount * 16 + 16));
          // Pedido do usuário: "o retângulo tracejado que fica no lugar do
          // flash card que acabou de ser tirado dali deve ser do mesmo
          // tamanho desse flash card... para que os outros não se mexam".
          // makeGhostReorderable (abaixo) já mede o card certinho ao começar
          // o arrasto — MAS, se o arrasto começar bem rápido depois de abrir
          // esta edição (textarea ainda "crescendo" de 0px até targetHeight
          // pela transição CSS, ~160ms), a medida capturada seria a altura
          // INTERMEDIÁRIA da animação, não a final — o retângulo tracejado
          // nasceria pequeno demais e os cards abaixo pareceriam "pular" de
          // posição assim que o arrasto começasse, mesmo sem nenhuma troca
          // de verdade ainda ter ocorrido. Este listener roda ANTES do
          // mousedown do próprio makeGhostReorderable (registrado antes
          // dele, na mesma alça) e trava a altura no valor final na hora,
          // cancelando a transição — garante que qualquer medida feita
          // depois já pega o tamanho definitivo do card.
          editingHeader.addEventListener('mousedown', () => {
            textarea.style.transition = 'none';
            textarea.style.height = `${targetHeight}px`;
            textarea.style.overflow = '';
          });
          makeGhostReorderable(editingHeader, el, flow, {
            ghostClass: 'ce-script-block-ghost',
            placeholderClass: 'ce-script-block-placeholder',
            onDragEnd: handleReorderEnd,
          });
          textarea.addEventListener('input', () => { block._codeDraft = textarea.value; });
          textarea.style.height = '0px';
          textarea.style.overflow = 'hidden';
          textarea.addEventListener('transitionend', function onExpandDone(ev) {
            if (ev.propertyName !== 'height') return;
            textarea.style.transition = 'none';
            textarea.style.overflow = '';
            textarea.removeEventListener('transitionend', onExpandDone);
          });
          requestAnimationFrame(() => { textarea.style.height = `${targetHeight}px`; });
          el.querySelector('.ce-flash-card-code-cancel').addEventListener('click', (e) => {
            e.stopPropagation();
            delete block._editingCode;
            delete block._codeDraft;
            delete block._lockedWidth;
            this._renderScriptFlow();
          });
          el.querySelector('.ce-flash-card-code-save').addEventListener('click', (e) => {
            e.stopPropagation();
            const text = textarea.value;
            if (text === original) {
              // Nada mudou: continua peça de verdade, sem conversão.
              delete block._editingCode;
              delete block._codeDraft;
              delete block._lockedWidth;
              this._renderScriptFlow();
              return;
            }
            try {
              // eslint-disable-next-line no-new-func
              new Function('ctx', 'definition', 'opts', text); // só valida sintaxe
            } catch (err) {
              el.querySelector('.ce-flash-card-code-error').textContent = `Erro de sintaxe: ${err.message}`;
              return;
            }
            this._recordEditorUndo('Peça convertida em código');
            delete block._editingCode;
            delete block._codeDraft;
            delete block._lockedWidth;
            if (block.pieceKind === 'terminal' || block.pieceKind === 'source') {
              // O terminal/a fonte é a parte ELÉTRICA: continua existindo, e o
              // código fica logo por cima. (Antes a peça era apagada, e o
              // componente perdia o terminal sem aviso.)
              this._scriptBlocks.splice(this._scriptBlocks.indexOf(block) + 1, 0, { id: this._nextScriptBlockId(), kind: 'code', text });
            } else {
              const arrayName = PIECE_KIND_ARRAYS[block.pieceKind];
              this[arrayName] = this[arrayName].filter((p) => p !== piece);
              block.kind = 'code';
              block.text = text;
              delete block.pieceKind;
              delete block.pieceId;
            }
            this._rebuildDrawScriptFromBlocks();
            this._markDirty();
            this._renderScriptFlow();
            this._render();
          });
        } else {
          el.innerHTML = `<div class="ce-flash-card-icon">${this._pieceCardIconHtml(block.pieceKind, piece)}</div>`
            + `<div class="ce-flash-card-body"><div class="ce-flash-card-title">${this._pieceCardTitle(block.pieceKind, piece)}</div>`
            + `<div class="ce-flash-card-value">${this._pieceCardValueText(block.pieceKind, piece)}</div></div>`;
          // v0.192 — destaque de hover por área (ver "ce-card-hover-css"):
          // ícone/nome = propriedades da peça; valor = código de desenho.
          const iconZone = el.querySelector('.ce-flash-card-icon');
          const titleZone = el.querySelector('.ce-flash-card-title');
          const valueZone = el.querySelector('.ce-flash-card-value');
          if (iconZone) { iconZone.dataset.acao = 'props'; iconZone.title = 'Duplo-clique: abre as propriedades desta peça'; }
          if (titleZone) { titleZone.dataset.acao = 'props'; titleZone.dataset.dica = 'duplo-clique: propriedades'; titleZone.title = 'Duplo-clique: abre as propriedades desta peça (nome, valores)'; }
          if (valueZone && PIECE_DRAWABLE_KINDS.has(block.pieceKind)) {
            valueZone.dataset.acao = 'codigo';
            valueZone.dataset.dica = 'duplo-clique: editar código';
            valueZone.title = 'Duplo-clique: edita o código de desenho desta peça aqui mesmo';
          } else if (valueZone) {
            valueZone.title = 'Esta peça não tem código de desenho próprio — use o ícone ou o nome para abrir as propriedades';
          }
          // Duplo-clique no ÍCONE ou TÍTULO: abre o diálogo de sempre da peça
          // (comportamento já existente, confirmado pelo usuário). Duplo-
          // clique em QUALQUER OUTRO lugar do card (o valor/fundo — nem
          // ícone, nem título): abre o editor de código INLINE deste flash
          // card (só para as peças DESENHÁVEIS — ver PIECE_DRAWABLE_KINDS);
          // fora dessas, não faz nada (não há "código de desenho" próprio
          // para editar num contato/resistor/diodo/porta/temporizador).
          el.addEventListener('dblclick', (e) => {
            const onIconOrTitle = e.target.closest('.ce-flash-card-icon, .ce-flash-card-title');
            if (onIconOrTitle) {
              this._openPieceCardDialog(block.pieceKind, piece);
            } else if (PIECE_DRAWABLE_KINDS.has(block.pieceKind)) {
              // Não captura mais nenhuma largura em px aqui (ver comentário
              // grande no ramo "block._editingCode", acima) — a largura do
              // card em edição já nasce igual à de fora da edição sozinha,
              // via CSS (".ce-flash-card-editing-code { width: 100% }",
              // o MESMO esticar 100% que qualquer flash card normal já usa).
              block._editingCode = true;
              this._renderScriptFlow();
            }
          });
        }
        // Botão "×" (pedido do usuário: "assim como você colocou no flash
        // card da lógica") — diferente do card de Lógica, aqui remover só o
        // CARD não bastaria: a peça de verdade continuaria na grade do
        // editor e _syncPieceCards (chamado a cada quadro) faria o card
        // "ressuscitar" sozinho no quadro seguinte. Por isso o "×" aqui
        // apaga a PEÇA DE VERDADE (reaproveitando _erasePiece — mesmo
        // caminho da ferramenta Borracha e da exclusão em lote da seleção
        // múltipla, ver _deleteEditorSelection — inclusive gravando desfazer
        // e limpando qualquer coisa dependente, como nós/contatos ligados a
        // um terminal apagado). O card em si volta a desaparecer no próximo
        // quadro, já pela via de sempre (_syncPieceCards), sem precisar
        // removê-lo manualmente aqui.
        if (piece) {
          const removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.className = 'ce-script-block-remove';
          removeBtn.title = 'Excluir esta peça (também some da grade do editor)';
          removeBtn.textContent = '×';
          removeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this._recordEditorUndo('Peça excluída');
            if (this._editorSelection && this._editorSelection.has(piece)) this._editorSelection.delete(piece);
            this._erasePiece({ kind: block.pieceKind, piece });
            this._renderScriptFlow();
            this._render();
          });
          el.appendChild(removeBtn);
        }
        // Arrasto pelo card INTEIRO (mesma técnica dos blocos de código,
        // acima) — desligado enquanto o editor inline de código estiver
        // aberto (evita brigar com seleção de texto/clique nos botões
        // Salvar/Cancelar dentro do card).
        if (!block._editingCode) {
          makeGhostReorderable(el, el, flow, {
            ghostClass: 'ce-script-block-ghost',
            placeholderClass: 'ce-script-block-placeholder',
            onDragEnd: handleReorderEnd,
          });
        }
      } else if (block.kind === 'logic') {
        el.className = 'ce-flash-card ce-flash-card-logic';
        const hasContent = (this.logicRules && this.logicRules.length) || (this.logicScript && this.logicScript.trim());
        el.innerHTML = `<div class="ce-flash-card-title">⚡ Lógica${hasContent ? '' : ' (vazia)'}</div>`
          + '<div class="ce-flash-card-hint">Duplo-clique para editar (Regras/Script)</div>';
        el.querySelectorAll('.ce-flash-card-title, .ce-flash-card-hint').forEach((zone) => {
          zone.dataset.acao = 'logica';
          zone.title = 'Duplo-clique: abre o editor de Lógica (Regras/Script)';
        });
        el.addEventListener('dblclick', () => this._openLogicCardEditor());
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'ce-script-block-remove';
        removeBtn.title = 'Remover este card (use "+ Lógica" para trazer de volta)';
        removeBtn.textContent = '×';
        removeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this._scriptBlocks = this._scriptBlocks.filter((b) => b !== block);
          this._renderScriptFlow();
        });
        el.appendChild(removeBtn);
        makeGhostReorderable(el, el, flow, {
          ghostClass: 'ce-script-block-ghost',
          placeholderClass: 'ce-script-block-placeholder',
          onDragEnd: handleReorderEnd,
        });
      }

      flow.appendChild(el);
    });

    if (!this._scriptBlocks.length) {
      const empty = document.createElement('div');
      empty.className = 'ce-script-flow-empty';
      empty.textContent = 'Nada aqui ainda — insira uma peça (terminal, caixa, reta...) para ver o flash card dela aparecer aqui, ou use os botões acima.';
      flow.appendChild(empty);
    }

    // FLIP: aplica a diferença de posição (ANTES → AGORA) como uma
    // transform instantânea, depois anima até (0,0) — dá a sensação de
    // "flip" pedida pelo usuário ao arrastar um card para cima/baixo de
    // outro (ou de um bloco de código).
    flow.querySelectorAll('[data-block-id]').forEach((el) => {
      const prev = before.get(el.dataset.blockId);
      if (!prev) return;
      const now = el.getBoundingClientRect();
      const dy = prev.top - now.top;
      if (!dy) return;
      el.style.transform = `translateY(${dy}px)`;
      el.style.transition = 'none';
      requestAnimationFrame(() => {
        el.style.transition = 'transform 180ms ease';
        el.style.transform = '';
      });
    });

    this._updateScriptStatus();

    // Tarefa #418 (ver comentário no início da função): restaura a rolagem
    // de antes de recriar o DOM. "flow.scrollHeight" pode ter encolhido
    // (ex.: excluiu o último card da lista) — clampar evita um scrollTop
    // "impossível" que o navegador ignoraria de qualquer jeito, mas fica
    // explícito aqui em vez de depender desse comportamento implícito.
    flow.scrollTop = Math.min(scrollTopBefore, flow.scrollHeight);
  }

  /** Erro do código à mão (sintaxe ou ao rodar), embaixo dos cards; '' limpa. Não trava a digitação. */
  _renderScriptError(message) {
    if (this._scriptErrorEl.textContent !== message) this._scriptErrorEl.textContent = message;
  }

  _snap(v) {
    return Math.round(v / SNAP_STEP) * SNAP_STEP;
  }

  /** Novo id de contato. */
  _nextContactId() {
    return `c${++this._contactCounter}`;
  }

  /** Novo id de diodo (ver DiodePiece). */
  _nextDiodeId() {
    return `d${++this._diodeCounter}`;
  }

  /** Novo id de resistor (ver ResistorPiece). */
  _nextResistorId() {
    return `r${++this._resistorCounter}`;
  }

  /** Novo id de porta lógica (ver GatePiece). */
  _nextGateId() {
    return `g${++this._gateCounter}`;
  }

  /** Novo id de nó. */
  _nextNodeId() {
    return `n${++this._nodeCounter}`;
  }

  /** Novo id de reta (elemento de desenho). */
  _nextLineId() {
    return `l${++this._lineCounter}`;
  }

  /** Novo id de caixa de texto (elemento de desenho). */
  _nextTextId() {
    return `tx${++this._textCounter}`;
  }

  /** Novo id de temporizador. */
  _nextTimerId() {
    return `tm${++this._timerCounter}`;
  }

  /** Novo id de caixa (ComponentBox). */
  _nextBoxId() {
    return `b${++this._boxCounter}`;
  }

  /** Novo id de elipse (DrawEllipse). */
  _nextEllipseId() {
    return `el${++this._ellipseCounter}`;
  }

  /** Novo id de fonte de tensão (PowerSource). */
  _nextSourceId() {
    return `src${++this._sourceCounter}`;
  }

  _hitTestTerminal(x, y) {
    for (const t of this.terminals) {
      if (Math.hypot(t.x - x, t.y - y) <= TERMINAL_HIT_RADIUS) return t;
    }
    return null;
  }

  _hitTestNode(x, y) {
    for (const n of this.nodes) {
      if (Math.hypot(n.x - x, n.y - y) <= NODE_HIT_RADIUS) return n;
    }
    return null;
  }

  /**
   * Ponto de partida/chegada de um novo contato: um terminal OU um nó (ambos
   * são válidos como extremo — ver Node em cima da classe Contact). Testa
   * terminal primeiro (mesma prioridade de sempre).
   */
  _hitTestEndpoint(x, y) {
    const t = this._hitTestTerminal(x, y);
    if (t) return { kind: 'terminal', piece: t };
    const n = this._hitTestNode(x, y);
    if (n) return { kind: 'node', piece: n };
    return null;
  }

  _hitTestContact(x, y) {
    for (const c of this.contacts) {
      const points = c.points(this.terminals, this.nodes);
      if (!points) continue;
      for (let i = 0; i < points.length - 1; i++) {
        if (distanceToSegment(x, y, points[i].x, points[i].y, points[i + 1].x, points[i + 1].y) <= CONTACT_HIT_DISTANCE) {
          return c;
        }
      }
    }
    return null;
  }

  /** Mesma ideia de _hitTestContact, mas para os resistores (ver ResistorPiece) — só um traçado reto, sem quebras. */
  _hitTestResistor(x, y) {
    for (const r of this.resistorPieces) {
      const points = r.points(this.terminals, this.nodes);
      if (!points) continue;
      if (distanceToSegment(x, y, points[0].x, points[0].y, points[1].x, points[1].y) <= CONTACT_HIT_DISTANCE) {
        return r;
      }
    }
    return null;
  }

  /** Mesma ideia de _hitTestResistor, mas para os diodos (ver DiodePiece). */
  _hitTestDiode(x, y) {
    for (const d of this.diodePieces) {
      const points = d.points(this.terminals, this.nodes);
      if (!points) continue;
      if (distanceToSegment(x, y, points[0].x, points[0].y, points[1].x, points[1].y) <= CONTACT_HIT_DISTANCE) {
        return d;
      }
    }
    return null;
  }

  /**
   * Mesma ideia de _hitTestResistor/_hitTestDiode, mas para as portas
   * lógicas (ver GatePiece) — cada entrada tem seu próprio traçado reto até
   * a saída (um "leque"), então testa a distância até CADA um desses
   * traçados, não só um.
   */
  _hitTestGate(x, y) {
    for (const g of this.gatePieces) {
      const points = g.points(this.terminals, this.nodes);
      if (!points) continue;
      const output = points[points.length - 1];
      for (let i = 0; i < points.length - 1; i++) {
        if (distanceToSegment(x, y, points[i].x, points[i].y, output.x, output.y) <= CONTACT_HIT_DISTANCE) {
          return g;
        }
      }
    }
    return null;
  }

  /**
   * Ponto (encaixado na grade) onde uma nova quebra entraria no traçado do
   * contato, se o cursor estiver perto o bastante de algum trecho — e o
   * índice em contact.path onde ela entraria. null se estiver perto demais
   * de uma quebra já existente (aí a intenção é arrastá-la, não criar outra).
   */
  _findContactInsertionPoint(contact, x, y) {
    const nearExistingBreak = contact.path.some((p) => Math.hypot(p.x - x, p.y - y) <= CONTACT_BREAK_HIT_RADIUS);
    if (nearExistingBreak) return null;

    const points = contact.points(this.terminals, this.nodes);
    if (!points) return null;

    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < points.length - 1; i++) {
      const proj = closestPointOnSegment(x, y, points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
      if (proj.dist <= CONTACT_HIT_DISTANCE && proj.dist < bestDist) {
        bestDist = proj.dist;
        best = { index: i, point: { x: this._snap(proj.x), y: this._snap(proj.y) } };
      }
    }
    return best;
  }

  /**
   * Quebra sob (x,y), em QUALQUER contato — não só no selecionado (mera
   * conveniência para arrastar/inserir quebras; um NÓ de verdade tem seu
   * próprio hit-test, _hitTestNode, sempre testado antes deste).
   */
  _hitTestAnyBreakpoint(x, y) {
    for (const contact of this.contacts) {
      for (let i = 0; i < contact.path.length; i++) {
        const p = contact.path[i];
        if (Math.hypot(p.x - x, p.y - y) <= CONTACT_BREAK_HIT_RADIUS) return { contact, index: i };
      }
    }
    return null;
  }

  _hitTestSource(x, y) {
    for (const s of this.sources) {
      if (Math.hypot(s.x - x, s.y - y) <= SOURCE_HIT_RADIUS) return s;
    }
    return null;
  }

  /** Tamanho da caixa de nome (baseado no texto atual) e o próprio texto, para hit-test/desenho. */
  _nameBoxSize() {
    const ctx = this.ctx;
    const text = (this.nameInput.value || 'Componente').trim() || 'Componente';
    ctx.save();
    ctx.font = '12px sans-serif';
    const metrics = ctx.measureText(text);
    ctx.restore();
    return { width: Math.max(40, metrics.width + 12), height: 20, text };
  }

  _hitTestNameBox(x, y) {
    if (!this.namePos) return null;
    const { width, height } = this._nameBoxSize();
    const left = this.namePos.x - width / 2;
    const top = this.namePos.y - height / 2;
    if (x >= left && x <= left + width && y >= top && y <= top + height) return this.namePos;
    return null;
  }

  _hitTestBox(x, y) {
    // percorre de trás pra frente: pega a caixa desenhada por último (mais "por cima")
    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const b = this.boxes[i];
      if (x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height) return b;
    }
    return null;
  }

  /** Igual a _hitTestBox, mas testando a ELIPSE de verdade (não o retângulo delimitador). */
  _hitTestEllipse(x, y) {
    for (let i = this.ellipses.length - 1; i >= 0; i--) {
      const e = this.ellipses[i];
      const rx = e.width / 2;
      const ry = e.height / 2;
      if (rx <= 0 || ry <= 0) continue;
      const cx = e.x + rx;
      const cy = e.y + ry;
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny <= 1) return e;
    }
    return null;
  }

  /** Reta mais próxima de (x, y), dentro de CONTACT_HIT_DISTANCE (mesmo limiar usado pelos contatos). */
  _hitTestLine(x, y) {
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i];
      if (distanceToSegment(x, y, l.x1, l.y1, l.x2, l.y2) <= CONTACT_HIT_DISTANCE) return l;
    }
    return null;
  }

  /** Fonte CSS completa de uma caixa de texto (negrito/itálico/tamanho/família), usada para medir e desenhar. */
  _textFontString(t) {
    const style = t.italic ? 'italic ' : '';
    const weight = t.bold ? 'bold ' : '';
    return `${style}${weight}${t.fontSize || 14}px ${t.fontFamily || 'sans-serif'}`;
  }

  /** Retângulo delimitador (aproximado, a partir da medida real do texto) de uma caixa de texto — usado para hit-test e realce. */
  _textBoxSize(t) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = this._textFontString(t);
    const metrics = ctx.measureText(t.text || '');
    ctx.restore();
    const width = Math.max(16, metrics.width + 6);
    const height = Math.max(14, (t.fontSize || 14) + 6);
    let left;
    if (t.align === 'left') left = t.x;
    else if (t.align === 'right') left = t.x - width;
    else left = t.x - width / 2;
    const top = t.y - height / 2;
    return { left, top, width, height };
  }

  /** Caixa de texto mais "por cima" (última inserida) cujo retângulo aproximado contém (x, y). */
  _hitTestText(x, y) {
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      const { left, top, width, height } = this._textBoxSize(t);
      if (x >= left && x <= left + width && y >= top && y <= top + height) return t;
    }
    return null;
  }

  /** Qual ponta (1 ou 2) de uma reta está perto de (x, y), se alguma. */
  _hitTestLineEndpoint(line, x, y) {
    if (Math.hypot(line.x1 - x, line.y1 - y) <= BOX_HANDLE_RADIUS) return 1;
    if (Math.hypot(line.x2 - x, line.y2 - y) <= BOX_HANDLE_RADIUS) return 2;
    return null;
  }

  /**
   * Desenha o realce (hover ou borracha) de uma reta no ctx atual (já com
   * strokeStyle/lineWidth definidos por quem chamou). Uma reta muito curta
   * (ver TINY_LINE_LENGTH) fica praticamente invisível se só reforçarmos o
   * próprio traço — nesse caso, desenha um círculo bem visível no ponto
   * médio dela em vez disso, para dar algo de verdade para mirar/apagar.
   */
  _renderLineHighlight(ctx, l) {
    const length = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
    if (length < TINY_LINE_LENGTH) {
      const midX = (l.x1 + l.x2) / 2;
      const midY = (l.y1 + l.y2) / 2;
      ctx.beginPath();
      ctx.arc(midX, midY, 7, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(l.x1, l.y1);
    ctx.bezierCurveTo(l.cx1, l.cy1, l.cx2, l.cy2, l.x2, l.y2);
    ctx.stroke();
  }

  _hitTestBoxHandle(box, x, y) {
    const corners = {
      nw: { x: box.x, y: box.y },
      ne: { x: box.x + box.width, y: box.y },
      sw: { x: box.x, y: box.y + box.height },
      se: { x: box.x + box.width, y: box.y + box.height },
    };
    for (const name of Object.keys(corners)) {
      const c = corners[name];
      if (Math.hypot(c.x - x, c.y - y) <= BOX_HANDLE_RADIUS) return name;
    }
    return null;
  }

  _oppositeCorner(box, handle) {
    switch (handle) {
      case 'nw': return { x: box.x + box.width, y: box.y + box.height };
      case 'ne': return { x: box.x, y: box.y + box.height };
      case 'sw': return { x: box.x + box.width, y: box.y };
      case 'se': return { x: box.x, y: box.y };
      default: return { x: box.x, y: box.y };
    }
  }

  _normalizeRect(x0, y0, x1, y1) {
    const sx0 = this._snap(x0);
    const sy0 = this._snap(y0);
    const sx1 = this._snap(x1);
    const sy1 = this._snap(y1);
    return {
      x: Math.min(sx0, sx1),
      y: Math.min(sy0, sy1),
      width: Math.abs(sx1 - sx0),
      height: Math.abs(sy1 - sy0),
    };
  }

  /** Encontra a peça sob (x, y) seguindo a prioridade terminal > nó > contato > fonte > nome > caixa. */
  _findPieceAt(x, y) {
    const terminal = this._hitTestTerminal(x, y);
    if (terminal) return { kind: 'terminal', piece: terminal };
    const node = this._hitTestNode(x, y);
    if (node) return { kind: 'node', piece: node };
    const contact = this._hitTestContact(x, y);
    if (contact) return { kind: 'contact', piece: contact };
    const resistor = this._hitTestResistor(x, y);
    if (resistor) return { kind: 'resistor', piece: resistor };
    const diodo = this._hitTestDiode(x, y);
    if (diodo) return { kind: 'diodo', piece: diodo };
    const gate = this._hitTestGate(x, y);
    if (gate) return { kind: 'gate', piece: gate };
    const source = this._hitTestSource(x, y);
    if (source) return { kind: 'source', piece: source };
    const nameBox = this._hitTestNameBox(x, y);
    if (nameBox) return { kind: 'namebox', piece: nameBox };
    const text = this._hitTestText(x, y);
    if (text) return { kind: 'text', piece: text };
    const timer = this._hitTestTimer(x, y);
    if (timer) return { kind: 'timer', piece: timer };
    const line = this._hitTestLine(x, y);
    if (line) return { kind: 'line', piece: line };
    const ellipse = this._hitTestEllipse(x, y);
    if (ellipse) return { kind: 'ellipse', piece: ellipse };
    const box = this._hitTestBox(x, y);
    if (box) return { kind: 'box', piece: box };
    return null;
  }

  /** Igual a _findPieceAt, mas só devolve a peça (sem "kind") e ignora a caixa de nome — usado pela ferramenta "Selecionar" (ver _editorSelection). */
  _hitTestAnySelectablePiece(x, y) {
    const found = this._findPieceAt(x, y);
    if (!found || found.kind === 'namebox') return null;
    return found.piece;
  }

  /** Peça relevante para a ferramenta ativa sob o ponteiro (para o realce de hover). */
  _hoveredPiece() {
    if (this._moving || this._boxDrag || this._ellipseDrag || this._lineDrag) return null;
    const { x, y } = this._pointer;

    if (this.activePiece === 'terminal') {
      const t = this._hitTestTerminal(x, y);
      return t ? { kind: 'terminal', piece: t } : null;
    }
    if (this.activePiece === 'contact') {
      const t = this._hitTestTerminal(x, y);
      if (t) return { kind: 'terminal', piece: t };
      // nó (peça de amarração) tem prioridade sobre quebra/linha — mesma regra do clique/arrasto
      const n = this._hitTestNode(x, y);
      if (n) return { kind: 'node', piece: n };
      const b = this._hitTestAnyBreakpoint(x, y);
      if (b) return { kind: 'break', piece: b };
      const c = this._hitTestContact(x, y);
      return c ? { kind: 'contact', piece: c } : null;
    }
    if (LIGACOES[this.activePiece]) {
      const t = this._hitTestTerminal(x, y);
      if (t) return { kind: 'terminal', piece: t };
      const n = this._hitTestNode(x, y);
      if (n) return { kind: 'node', piece: n };
      const r = this._hitTestResistor(x, y);
      return r ? { kind: 'resistor', piece: r } : null;
    }
    if (this.activePiece === 'diodo') {
      const t = this._hitTestTerminal(x, y);
      if (t) return { kind: 'terminal', piece: t };
      const n = this._hitTestNode(x, y);
      if (n) return { kind: 'node', piece: n };
      const d = this._hitTestDiode(x, y);
      return d ? { kind: 'diodo', piece: d } : null;
    }
    if (this.activePiece === 'and' || this.activePiece === 'or' || this.activePiece === 'not') {
      const t = this._hitTestTerminal(x, y);
      if (t) return { kind: 'terminal', piece: t };
      const n = this._hitTestNode(x, y);
      if (n) return { kind: 'node', piece: n };
      const g = this._hitTestGate(x, y);
      return g ? { kind: 'gate', piece: g } : null;
    }
    if (this.activePiece === 'box') {
      const box = this._hitTestBox(x, y);
      return box ? { kind: 'box', piece: box } : null;
    }
    if (this.activePiece === 'ellipse') {
      const el = this._hitTestEllipse(x, y);
      return el ? { kind: 'ellipse', piece: el } : null;
    }
    if (this.activePiece === 'line') {
      const l = this._hitTestLine(x, y);
      return l ? { kind: 'line', piece: l } : null;
    }
    if (this.activePiece === 'source') {
      const s = this._hitTestSource(x, y);
      return s ? { kind: 'source', piece: s } : null;
    }
    if (this.activePiece === 'name') {
      const n = this._hitTestNameBox(x, y);
      return n ? { kind: 'namebox', piece: n } : null;
    }
    if (this.activePiece === 'text') {
      const t = this._hitTestText(x, y);
      return t ? { kind: 'text', piece: t } : null;
    }
    if (this.activePiece === 'timer') {
      const t = this._hitTestTimer(x, y);
      return t ? { kind: 'timer', piece: t } : null;
    }
    return null;
  }

  /**
   * Converte a posição do mouse (tela) em coordenada do MUNDO do editor —
   * ou seja, já desfazendo o pan/zoom da câmera própria dele (ver
   * this._editorCamera, e a transformação equivalente aplicada em
   * _render()). Todo o resto do editor (hit-test, arrastar, snap, etc.)
   * trabalha só com coordenada de mundo, nunca de tela — por isso esta é a
   * ÚNICA função que lê getBoundingClientRect/clientX/clientY.
   */
  _canvasPoint(e) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const cam = this._editorCamera;
    return { x: (sx - cam.x) / cam.scale, y: (sy - cam.y) / cam.scale };
  }

  // --- movimentação de terminal/contato (clique para pegar, clique para soltar) ---

  _updateMoving() {
    const moving = this._moving;
    if (!moving) return;
    let { x, y } = this._pointer;
    if (this._shift) { // SHIFT: só na horizontal ou só na vertical
      const gx = moving.grabOffsetX || 0; const gy = moving.grabOffsetY || 0; const d = this._soUmEixo(x - gx - moving.x0, y - gy - moving.y0);
      x = moving.x0 + d.x + gx; y = moving.y0 + d.y + gy;
    }

    if (moving.kind === 'terminal') {
      moving.terminal.x = this._snap(x);
      moving.terminal.y = this._snap(y);
    } else if (moving.kind === 'node') {
      const nx = this._snap(x);
      const ny = this._snap(y);
      if (nx !== moving.x0 || ny !== moving.y0) moving.moved = true;
      moving.node.x = nx;
      moving.node.y = ny;
    } else if (moving.kind === 'contactBreak') {
      const nx = this._snap(x);
      const ny = this._snap(y);
      if (nx !== moving.x0 || ny !== moving.y0) moving.moved = true;
      const point = moving.contact.path[moving.index];
      point.x = nx;
      point.y = ny;
    } else if (moving.kind === 'namebox') {
      this.namePos.x = this._snap(x);
      this.namePos.y = this._snap(y);
    } else if (moving.kind === 'text') {
      moving.textEl.x = this._snap(x - moving.grabOffsetX);
      moving.textEl.y = this._snap(y - moving.grabOffsetY);
    } else if (moving.kind === 'timer') {
      moving.timerPiece.x = this._snap(x);
      moving.timerPiece.y = this._snap(y);
      this._syncTimerNodes(moving.timerPiece);
    }
  }

  _cancelMoving() {
    const moving = this._moving;
    if (!moving) return;

    if (moving.kind === 'terminal') {
      moving.terminal.x = moving.x0;
      moving.terminal.y = moving.y0;
    } else if (moving.kind === 'node') {
      moving.node.x = moving.x0;
      moving.node.y = moving.y0;
    } else if (moving.kind === 'contactBreak') {
      const point = moving.contact.path[moving.index];
      point.x = moving.x0;
      point.y = moving.y0;
    } else if (moving.kind === 'namebox') {
      this.namePos.x = moving.x0;
      this.namePos.y = moving.y0;
    } else if (moving.kind === 'text') {
      moving.textEl.x = moving.x0;
      moving.textEl.y = moving.y0;
    } else if (moving.kind === 'timer') {
      moving.timerPiece.x = moving.x0;
      moving.timerPiece.y = moving.y0;
      this._syncTimerNodes(moving.timerPiece);
    }
    this._moving = null;
  }

  /**
   * Clique com a ferramenta "Terminal": cria um terminal novo num ponto vazio
   * da grade. Mover um terminal já existente é feito por arrasto (clicar e
   * arrastar), tratado em _onCanvasMouseDown/_updateMoving/_onCanvasMouseUp —
   * se o clique caiu em cima de um terminal (início ou fim de um arrasto),
   * não faz nada aqui.
   */
  async _handleTerminalClick(x, y) {
    const hit = this._hitTestTerminal(x, y);
    if (hit) return;

    // Clicou bem em cima de um NÓ já existente: oferece substituí-lo por um
    // terminal de verdade (um nó é só um ponto de amarração interno; virar
    // terminal — ponto de entrada/saída do componente para fora — muda a
    // natureza da peça, por isso pede confirmação em vez de fazer direto).
    const hitNode = this._hitTestNode(x, y);
    if (hitNode) {
      const confirmed = await showChoiceDialog({
        title: 'Substituir nó por terminal',
        message: 'Este ponto já é um nó (amarração entre contatos). Substituí-lo por um terminal?',
        choices: [
          { label: 'Cancelar', value: false },
          { label: 'Substituir', value: true, primary: true },
        ],
      });
      if (!confirmed) return;

      const id = `t${++this._terminalCounter}`;
      const terminal = new Terminal(id, hitNode.x, hitNode.y, id);
      this.terminals.push(terminal);
      this.nodes = this.nodes.filter((n) => n !== hitNode);
      // Tudo que se liga ao nó passa para o terminal — não só os contatos: um
      // resistor ou uma porta ficava preso a um nó que não existia mais.
      const troca = (o, ...campos) => campos.forEach((k) => { if (o[k] === hitNode.id) o[k] = terminal.id; });
      [...this.contacts, ...this.resistorPieces, ...this.diodePieces].forEach((o) => troca(o, 'fromId', 'toId'));
      [...this.sources, ...this.timers].forEach((o) => troca(o, 'nodeAId', 'nodeBId'));
      this.gatePieces.forEach((g) => { troca(g, 'outputId'); g.inputIds = g.inputIds.map((q) => (q === hitNode.id ? terminal.id : q)); });
      if (this._selectedNodeObj === hitNode) this._selectedNodeObj = null;
      this._markDirty();
      this._autoSyncDrawScript();
      this._render();
      return;
    }

    const sx = this._snap(x);
    const sy = this._snap(y);
    const occupied = this.terminals.some((t) => t.x === sx && t.y === sy);
    if (occupied) return; // já existe um terminal exatamente nesse ponto da grade

    // rótulo padrão = o próprio id (ex.: "t3") — evita terminal sem nenhum
    // rótulo visível na grade; o usuário pode trocar por um papel próprio
    // a qualquer momento com duplo-clique no terminal.
    const id = `t${++this._terminalCounter}`;
    this.terminals.push(new Terminal(id, sx, sy, id));
    this._markDirty();
    this._autoSyncDrawScript();
  }

  /**
   * Clique com a ferramenta "Contato": clicar num terminal OU num nó já
   * existente começa um contato novo a partir dali (ver _hitTestEndpoint);
   * enquanto está "em desenho" (aguardando o extremo final), cada clique num
   * ponto vazio da grade vai QUEBRANDO o traçado ali (acumulado em
   * this._contactPath) e continuando dali — igual ao WireTool.onClick da
   * barra lateral; clicar no terminal/nó final finaliza o contato com esse
   * traçado. Fora do modo de desenho, é o sistema de quebra de um contato JÁ
   * existente: clicar nele o seleciona; clicar de novo, sobre o traçado
   * selecionado, insere uma quebra ali (segue o cursor até o próximo clique
   * fixar); quebras existentes se arrastam com o mouse, e clicar — sem
   * arrastar — numa quebra já fixada começa um desenho PENDENTE a partir
   * dela (ver _startPendingBranch): só se transforma de fato num nó (ver
   * _promoteBreakpointToNode) se esse desenho for FECHADO noutro
   * terminal/nó/quebra — cancelar (Esc, ou clicar de novo na mesma quebra)
   * não cria nó nenhum, a quebra continua uma quebra comum. Também dá pra
   * FECHAR um contato novo em cima de uma quebra fixa de outro contato (não
   * só começar dela): ela vira um nó de verdade nesse momento, do mesmo
   * jeito que a de origem. E dá pra fechar bem em cima do TRAÇADO de outro
   * contato, mesmo sem quebra/nó ali (ver _insertNodeOnContactLine): um nó
   * novo nasce naquele ponto, encaixado na grade, dividindo o outro contato.
   */
  _handleContactClick(x, y) {
    // uma quebra recém-inserida (num contato já existente) está seguindo o cursor: este clique a fixa aqui
    if (this._followingContactBreak) {
      this._followingContactBreak = null;
      return;
    }

    const hitEndpoint = this._hitTestEndpoint(x, y);

    // em desenho: aguardando o terminal/nó final para fechar o contato novo
    // (a partir de um terminal/nó já existente — _contactStartId — ou de uma
    // quebra ainda pendente, não promovida — _branchOrigin)
    if (this._contactStartId || this._branchOrigin) {
      if (hitEndpoint) {
        if (this._contactStartId && hitEndpoint.piece.id === this._contactStartId) {
          this._contactStartId = null; // clicou de novo no extremo inicial: cancela
          this._contactPath = [];
          return;
        }

        let fromId;
        if (this._branchOrigin) {
          // só agora — fechando de verdade noutro terminal/nó — a quebra é
          // promovida a um nó e o contato original é dividido em dois
          const { contact, index } = this._branchOrigin;
          const node = this._promoteBreakpointToNode(contact, index);
          if (!node) { this._branchOrigin = null; this._contactPath = []; return; }
          fromId = node.id;
          this._selectNodeObj(node);
        } else {
          fromId = this._contactStartId;
        }

        this.contacts.push(new Contact(this._nextContactId(), fromId, hitEndpoint.piece.id, this._contactPath.slice()));
        this._contactStartId = null;
        this._branchOrigin = null;
        this._contactPath = [];
        this._markDirty();
        this._autoSyncDrawScript();
        return;
      }

      // Fechando em cima de uma quebra fixa (não promovida ainda) de OUTRO
      // contato: mesma lógica de _branchOrigin, só que do lado de "chegada"
      // — a quebra clicada vira um nó de verdade (só agora que sabemos que
      // ela realmente vai ligar a mais alguma coisa) e o contato dela também
      // é dividido em duas metades, igual ao lado de origem.
      const hitBreak = this._hitTestAnyBreakpoint(x, y);
      const closingOnOwnOrigin = this._branchOrigin
        && hitBreak && hitBreak.contact === this._branchOrigin.contact && hitBreak.index === this._branchOrigin.index;

      if (hitBreak && !closingOnOwnOrigin) {
        // se a quebra de chegada pertencer ao MESMO contato (ainda não
        // dividido) da quebra de origem, promover as duas em sequência
        // corromperia o traçado (a origem some do this.contacts antes da
        // chegada ser resolvida) — nesse caso raro, ignora o fechamento e
        // deixa cair no comportamento padrão (quebra o desenho ali).
        const sameUnpromotedContact = this._branchOrigin && hitBreak.contact === this._branchOrigin.contact;
        if (!sameUnpromotedContact) {
          let fromId;
          if (this._branchOrigin) {
            const { contact, index } = this._branchOrigin;
            const originNode = this._promoteBreakpointToNode(contact, index);
            if (!originNode) { this._branchOrigin = null; this._contactPath = []; return; }
            fromId = originNode.id;
          } else {
            fromId = this._contactStartId;
          }

          const closeNode = this._promoteBreakpointToNode(hitBreak.contact, hitBreak.index);
          if (closeNode) {
            this.contacts.push(new Contact(this._nextContactId(), fromId, closeNode.id, this._contactPath.slice()));
            this._selectNodeObj(closeNode);
            this._contactStartId = null;
            this._branchOrigin = null;
            this._contactPath = [];
            this._markDirty();
            this._autoSyncDrawScript();
            return;
          }
        }
      }

      // Fechando bem em cima do TRAÇADO de outro contato — sem quebra nem nó
      // ali ainda: cria um nó novo naquele ponto (encaixado na grade),
      // dividindo esse outro contato em dois, e liga o contato novo a ele.
      const hitLine = !closingOnOwnOrigin ? this._hitTestContact(x, y) : null;
      const sameUnpromotedLine = this._branchOrigin && hitLine === this._branchOrigin.contact;

      if (hitLine && !sameUnpromotedLine) {
        let fromId;
        if (this._branchOrigin) {
          const { contact, index } = this._branchOrigin;
          const originNode = this._promoteBreakpointToNode(contact, index);
          if (!originNode) { this._branchOrigin = null; this._contactPath = []; return; }
          fromId = originNode.id;
        } else {
          fromId = this._contactStartId;
        }

        const lineNode = this._insertNodeOnContactLine(hitLine, x, y);
        if (lineNode) {
          this.contacts.push(new Contact(this._nextContactId(), fromId, lineNode.id, this._contactPath.slice()));
          this._selectNodeObj(lineNode);
          this._contactStartId = null;
          this._branchOrigin = null;
          this._contactPath = [];
          this._markDirty();
          this._autoSyncDrawScript();
          return;
        }
      }

      // clicou de novo na MESMA quebra pendente (sem ter ligado a nada ainda): desiste da ramificação, nenhum nó é criado
      if (closingOnOwnOrigin) {
        this._branchOrigin = null;
        this._contactPath = [];
        return;
      }

      // clique em área livre: quebra o desenho ali e continua a partir dessa posição
      this._contactPath.push(this._proximaDobra(x, y));
      return;
    }

    if (hitEndpoint) {
      this._contactStartId = hitEndpoint.piece.id;
      this._contactPath = [];
      this._setSelectedContact(null);
      return;
    }

    const hitBreak = this._hitTestAnyBreakpoint(x, y);
    if (hitBreak) {
      this._activeContactBreak = { contact: hitBreak.contact, index: hitBreak.index };
      this._setSelectedContact(hitBreak.contact);
      return;
    }

    const hitContact = this._hitTestContact(x, y);
    if (!hitContact) {
      this._setSelectedContact(null);
      return;
    }

    if (hitContact !== this._selectedContact) {
      this._setSelectedContact(hitContact);
      return;
    }

    // já selecionado: clicar no traçado insere uma quebra ali
    const insertion = this._findContactInsertionPoint(hitContact, x, y);
    if (insertion) {
      hitContact.path.splice(insertion.index, 0, insertion.point);
      this._followingContactBreak = { contact: hitContact, index: insertion.index };
      this._activeContactBreak = { contact: hitContact, index: insertion.index };
      this._markDirty();
    }
  }

  /** Onde cai a próxima dobra do contato em desenho: na grade ou, com SHIFT, em múltiplos de 45° a partir do ponto anterior. */
  _proximaDobra(x, y) {
    const v = this._contactPath; const de = v.length ? v[v.length - 1] : (this._branchOrigin ? this._branchOrigin.contact.path[this._branchOrigin.index] : this._ponto(this._contactStartId));
    return this._encaixe(de, x, y, 45);
  }

  _setSelectedContact(contact) {
    this._selectedContact = contact || null;
    this._selectedNodeObj = null; // selecionar um contato pela LINHA não é a mesma coisa que selecionar um nó (ver _selectNodeObj)
    this._activeContactBreak = null;
    this._followingContactBreak = null;
  }

  /**
   * Seleciona um NÓ (peça própria, ver class Node) — usado quando o
   * clique/arrasto pegou o nó em si (ver _hitTestNode). Diferente de
   * _setSelectedContact: aqui TODOS os contatos ligados a esse nó (qualquer
   * um cujo fromId/toId seja o id do nó) ficam destacados juntos, já que foi
   * o nó — compartilhado por todos eles — que foi clicado por último, não um
   * ramo específico.
   */
  _selectNodeObj(node) {
    this._selectedContact = null;
    this._selectedNodeObj = node;
    this._activeContactBreak = null;
    this._followingContactBreak = null;
  }

  /**
   * Clique parado (sem arrastar) numa quebra já fixada (ver
   * _onCanvasMouseUp): NÃO promove nada ainda — só começa um desenho
   * PENDENTE a partir daquele ponto, igual a clicar num terminal/nó, mas sem
   * criar nenhum Node por enquanto. A quebra só vira um nó de verdade se o
   * usuário realmente fechar esse desenho em outro terminal/nó (ver
   * _promoteBreakpointToNode, chamado só nesse momento, dentro de
   * _handleContactClick). Cancelar (Esc, ou clicar de nada — ver
   * _handleContactClick) não deixa rastro nenhum: a quebra continua uma
   * quebra comum, sem divisão do contato original.
   */
  _startPendingBranch(contact, index) {
    this._branchOrigin = { contact, index };
    this._contactStartId = null;
    this._contactPath = [];
    this._setSelectedContact(contact);
  }

  /**
   * Promove uma quebra (pendente em _branchOrigin) a um NÓ de verdade: cria
   * a peça Node naquele ponto e divide o contato original em dois (cada
   * metade ligando um dos terminais/nós originais ao nó novo). Chamado só
   * na hora de FECHAR um novo contato a partir dessa quebra (ver
   * _handleContactClick) — nunca antes disso, para não criar um nó "à toa"
   * quando o usuário só queria mover a quebra ou desistiu da ramificação.
   * Como o nó é uma peça própria (com x/y real, não uma referência), qualquer
   * contato que o tenha como fromId/toId o segue ao vivo se ele for movido.
   * Devolve o Node criado (ou null se a quebra já não existir mais).
   */
  _promoteBreakpointToNode(contact, index) {
    const p = contact.path[index];
    if (!p) return null;

    const node = new Node(this._nextNodeId(), p.x, p.y);
    this.nodes.push(node);

    const beforePath = contact.path.slice(0, index);
    const afterPath = contact.path.slice(index + 1);
    const firstHalf = new Contact(this._nextContactId(), contact.fromId, node.id, beforePath, contact.name);
    const secondHalf = new Contact(this._nextContactId(), node.id, contact.toId, afterPath, null);

    const idx = this.contacts.indexOf(contact);
    if (idx >= 0) this.contacts.splice(idx, 1, firstHalf, secondHalf);

    return node;
  }

  /**
   * Cria um nó de verdade EM CIMA do traçado de um contato — não numa quebra
   * já existente, mas num ponto qualquer da linha (reto entre dois pontos
   * consecutivos do traçado) — encaixado na grade, e divide esse contato em
   * dois (cada metade ligando um dos extremos originais ao nó novo). Usado
   * ao FECHAR um novo contato bem em cima do fio de outro (sem quebra nem nó
   * ali ainda) — ver _handleContactClick. Devolve o Node criado, ou null se
   * o ponto não estiver perto o bastante de nenhum trecho do traçado.
   */
  _insertNodeOnContactLine(contact, x, y) {
    const points = contact.points(this.terminals, this.nodes);
    if (!points) return null;

    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < points.length - 1; i++) {
      const proj = closestPointOnSegment(x, y, points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
      if (proj.dist <= CONTACT_HIT_DISTANCE && proj.dist < bestDist) {
        bestDist = proj.dist;
        best = { index: i, x: this._snap(proj.x), y: this._snap(proj.y) };
      }
    }
    if (!best) return null;

    const node = new Node(this._nextNodeId(), best.x, best.y);
    this.nodes.push(node);

    // "best.index" é o segmento (no array completo início+quebras+fim) onde
    // o ponto caiu; as quebras ANTES dele (índice < best.index em
    // contact.path) ficam na primeira metade, as de DEPOIS na segunda —
    // mesma matemática de _promoteBreakpointToNode, só que aqui não existe
    // uma quebra própria no índice best.index (o nó nasce solto na linha).
    const beforePath = contact.path.slice(0, best.index);
    const afterPath = contact.path.slice(best.index);
    const firstHalf = new Contact(this._nextContactId(), contact.fromId, node.id, beforePath, contact.name);
    const secondHalf = new Contact(this._nextContactId(), node.id, contact.toId, afterPath, null);

    const idx = this.contacts.indexOf(contact);
    if (idx >= 0) this.contacts.splice(idx, 1, firstHalf, secondHalf);

    return node;
  }

  /**
   * Operação INVERSA de _promoteBreakpointToNode: um nó com só 2 contatos
   * ligados não é mais uma junção de verdade (é como apagar a "emenda" no
   * meio de um único fio) — funde os dois contatos de volta num só, com o
   * nó virando uma quebra comum (ponto {x,y} sem significado elétrico
   * próprio) no meio do traçado unificado, e remove a peça Node.
   */
  _dissolveNode(node, a, b) {
    // Normaliza a direção de cada metade para que o traçado final saia
    // "afastando-se" do nó nos dois sentidos, na ordem certa.
    const aPath = a.toId === node.id ? a.path.slice() : a.path.slice().reverse();
    const aOtherId = a.toId === node.id ? a.fromId : a.toId;

    const bPath = b.fromId === node.id ? b.path.slice() : b.path.slice().reverse();
    const bOtherId = b.fromId === node.id ? b.toId : b.fromId;

    const mergedPath = [...aPath, { x: node.x, y: node.y }, ...bPath];
    const mergedName = a.name || b.name || null;
    const merged = new Contact(this._nextContactId(), aOtherId, bOtherId, mergedPath, mergedName);

    const wasSelected = this._selectedContact === a || this._selectedContact === b;
    this.contacts = this.contacts.filter((c) => c !== a && c !== b);
    this.contacts.push(merged);
    this.nodes = this.nodes.filter((n) => n !== node);

    if (this._selectedNodeObj === node) this._selectedNodeObj = null;
    if (wasSelected) this._setSelectedContact(merged);
  }

  /** Clique com a ferramenta "Nome": pega/solta (clique-clique, como o terminal) ou cria a caixa num ponto vazio. */
  _handleNameClick(x, y) {
    if (this._moving && this._moving.kind === 'namebox') {
      this._moving = null;
      this._markDirty();
      return;
    }

    const hit = this._hitTestNameBox(x, y);
    if (hit) {
      this._moving = { kind: 'namebox', x0: this.namePos.x, y0: this.namePos.y };
      return;
    }

    this.namePos = { x: this._snap(x), y: this._snap(y) };
    this._markDirty();
  }

  _eraseAt(x, y) {
    const found = this._findPieceAt(x, y);
    if (!found) return;
    this._erasePiece(found);
  }

  /**
   * Apaga UMA peça já identificada como { kind, piece } (ver _findPieceAt) —
   * extraído de _eraseAt para ser reaproveitado também pela exclusão em lote
   * da seleção múltipla (ver _deleteEditorSelection) sem duplicar a lógica
   * de "o que mais precisa ser removido junto" (nós/contatos dependentes).
   */
  _erasePiece(found) {
    if (found.kind === 'terminal') {
      this.terminals = this.terminals.filter((t) => t !== found.piece);
      const stillThere = this.contacts.filter((c) => c.fromId !== found.piece.id && c.toId !== found.piece.id);
      if (this._selectedContact && !stillThere.includes(this._selectedContact)) this._setSelectedContact(null);
      this.contacts = stillThere;
    } else if (found.kind === 'node') {
      const node = found.piece;
      const linked = this._contactsConnectedToNode(node.id);
      if (linked.length === 2) {
        // A borracha apaga em ETAPAS: um nó com só 2 fios ligados não é uma
        // junção de verdade (é o mesmo que apagar a "emenda" no meio de um
        // fio) — em vez de apagar tudo, funde os dois contatos de volta num
        // só, com o nó virando uma quebra comum no traçado unificado (ver
        // _dissolveNode). Só quando há 3+ fios (uma junção de verdade) a
        // borracha apaga o nó E todos os contatos ligados a ele de uma vez.
        this._dissolveNode(node, linked[0], linked[1]);
      } else {
        // apagar um nó (3+ fios, ou órfão) remove qualquer contato que dependa dele (mesmo comportamento de apagar um terminal)
        this.nodes = this.nodes.filter((n) => n !== node);
        const stillThere = this.contacts.filter((c) => c.fromId !== node.id && c.toId !== node.id);
        if (this._selectedContact && !stillThere.includes(this._selectedContact)) this._setSelectedContact(null);
        if (this._selectedNodeObj === node) this._selectedNodeObj = null;
        this.contacts = stillThere;
      }
    } else if (found.kind === 'contact') {
      if (this._selectedContact === found.piece) this._setSelectedContact(null);
      this.contacts = this.contacts.filter((c) => c !== found.piece);
    } else if (found.kind === 'resistor') {
      this.resistorPieces = this.resistorPieces.filter((r) => r !== found.piece);
      this._largarNos([found.piece.fromId, found.piece.toId]);
    } else if (found.kind === 'diodo') {
      this.diodePieces = this.diodePieces.filter((d) => d !== found.piece);
      this._largarNos([found.piece.fromId, found.piece.toId]);
    } else if (found.kind === 'gate') {
      this.gatePieces = this.gatePieces.filter((g) => g !== found.piece);
      this._largarNos([...found.piece.inputIds, found.piece.outputId]);
    } else if (found.kind === 'source') {
      // apaga a fonte e os DOIS nós próprios dela (polo +/-), junto com
      // qualquer contato ligado a esses nós — mesmo efeito do temporizador.
      const source = found.piece;
      const idsToRemove = new Set([source.nodeAId, source.nodeBId].filter((id) => this.nodes.some((n) => n.id === id))); // um polo pode ser direto um terminal: esse fica
      const stillThere = this.contacts.filter((c) => !idsToRemove.has(c.fromId) && !idsToRemove.has(c.toId));
      if (this._selectedContact && !stillThere.includes(this._selectedContact)) this._setSelectedContact(null);
      if (this._selectedNodeObj && idsToRemove.has(this._selectedNodeObj.id)) this._selectedNodeObj = null;
      this.contacts = stillThere;
      this.nodes = this.nodes.filter((n) => !idsToRemove.has(n.id));
      this.sources = this.sources.filter((s) => s !== source);
    } else if (found.kind === 'namebox') {
      this.namePos = null;
    } else if (found.kind === 'box') {
      this.boxes = this.boxes.filter((b) => b !== found.piece);
      if (this._selectedBox === found.piece) this._selectedBox = null;
    } else if (found.kind === 'ellipse') {
      this.ellipses = this.ellipses.filter((el) => el !== found.piece);
      if (this._selectedEllipse === found.piece) this._selectedEllipse = null;
    } else if (found.kind === 'line') {
      this.lines = this.lines.filter((l) => l !== found.piece);
      if (this._selectedLine === found.piece) this._selectedLine = null;
    } else if (found.kind === 'text') {
      this.texts = this.texts.filter((t) => t !== found.piece);
    } else if (found.kind === 'timer') {
      // apaga o temporizador e os DOIS nós dele, junto com qualquer contato
      // que estivesse ligado a esses nós (mesmo efeito de apagar os nós um
      // por um, mas de uma vez só).
      const timer = found.piece;
      const idsToRemove = new Set([timer.nodeAId, timer.nodeBId]);
      const stillThere = this.contacts.filter((c) => !idsToRemove.has(c.fromId) && !idsToRemove.has(c.toId));
      if (this._selectedContact && !stillThere.includes(this._selectedContact)) this._setSelectedContact(null);
      if (this._selectedNodeObj && idsToRemove.has(this._selectedNodeObj.id)) this._selectedNodeObj = null;
      this.contacts = stillThere;
      this.nodes = this.nodes.filter((n) => !idsToRemove.has(n.id));
      this.timers = this.timers.filter((t) => t !== timer);
    }
    // Resistor, diodo, porta... que perderam uma das pontas: iam para o arquivo
    // apontando para um terminal que não existe, invisíveis no editor.
    const existe = (id) => !!this._ponto(id);
    this.resistorPieces = this.resistorPieces.filter((r) => existe(r.fromId) && existe(r.toId));
    this.diodePieces = this.diodePieces.filter((d) => existe(d.fromId) && existe(d.toId));
    this.gatePieces = this.gatePieces.filter((g) => existe(g.outputId) && g.inputIds.every(existe));
    this.sources = this.sources.filter((s) => existe(s.nodeAId) && existe(s.nodeBId));

    this._markDirty();
    this._renderAnimStrip();
    // Terminal/nó/contato/caixa/reta/elipse apagados: o código do desenho
    // automático (aba "Script") também deve refletir isso na hora — mas
    // "fonte" e "caixa de nome" não entram no desenho gerado por
    // generateDefaultDrawScript do mesmo jeito, então não precisam disparar isso.
    if (found.kind === 'terminal' || found.kind === 'node' || found.kind === 'contact'
      || found.kind === 'box' || found.kind === 'ellipse' || found.kind === 'line' || found.kind === 'text') {
      this._autoSyncDrawScript();
    }
  }

  /* ----------------------------------------------------------------------
   * Seleção múltipla do editor (ferramenta "Selecionar", data-piece
   * "select"): marquee/Shift+clique, mover o grupo junto, copiar/recortar/
   * colar e excluir em lote. Contatos e a caixa de nome ficam de fora (não
   * têm uma posição própria simples pra mover/copiar como as demais peças).
   * ---------------------------------------------------------------------- */

  /** "kind" (mesmo vocabulário de _findPieceAt/_erasePiece) de uma peça qualquer, por instanceof. */
  _kindOfPiece(piece) {
    if (piece instanceof Terminal) return 'terminal';
    if (piece instanceof Node) return 'node';
    if (piece instanceof PowerSource) return 'source';
    if (piece instanceof ComponentBox) return 'box';
    if (piece instanceof DrawEllipse) return 'ellipse';
    if (piece instanceof DrawLine) return 'line';
    if (piece instanceof DrawText) return 'text';
    if (piece instanceof TimerPiece) return 'timer';
    if (piece instanceof Contact) return 'contact';
    if (piece instanceof ResistorPiece) return 'resistor';
    if (piece instanceof DiodePiece) return 'diodo';
    if (piece instanceof GatePiece) return 'gate';
    return null;
  }

  /**
   * Todas as peças elegíveis para seleção múltipla, numa lista só (para
   * varrer o marquee) — TODOS os tipos que existem no editor, para que
   * "Selecionar" funcione com qualquer peça já colocada na grade, mesmo sem
   * trocar para a ferramenta específica dela (ex.: mover um terminal sem
   * precisar ativar "Terminal"). Contato/Resistor entram aqui também: ver
   * _editorPieceBBox/_shiftEditorPiece para o que significa "mover" cada um
   * (só o que for "livre" se move — pontas presas a um terminal de verdade
   * ficam paradas).
   */
  _allSelectablePieces() {
    return [
      ...this.terminals, ...this.nodes, ...this.sources, ...this.timers,
      ...this.boxes, ...this.lines, ...this.ellipses, ...this.texts,
      ...this.contacts, ...this.resistorPieces, ...this.diodePieces, ...this.gatePieces,
    ];
  }

  /** Caixa delimitadora (mundo) de uma peça qualquer, para testar contra o retângulo do marquee. */
  _editorPieceBBox(piece) {
    if (piece instanceof DrawLine) {
      return {
        minX: Math.min(piece.x1, piece.x2), maxX: Math.max(piece.x1, piece.x2),
        minY: Math.min(piece.y1, piece.y2), maxY: Math.max(piece.y1, piece.y2),
      };
    }
    if (piece instanceof ComponentBox || piece instanceof DrawEllipse) {
      return { minX: piece.x, maxX: piece.x + piece.width, minY: piece.y, maxY: piece.y + piece.height };
    }
    if (piece instanceof Contact) {
      // Um contato não tem x/y próprio — a caixa é dos pontos do traçado
      // inteiro (terminais/nós das pontas + quebras no meio).
      const points = piece.points(this.terminals, this.nodes) || [];
      if (!points.length) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      return { minX: Math.min(...xs) - 8, maxX: Math.max(...xs) + 8, minY: Math.min(...ys) - 8, maxY: Math.max(...ys) + 8 };
    }
    if (piece instanceof ResistorPiece || piece instanceof DiodePiece) {
      const points = piece.points(this.terminals, this.nodes);
      if (!points) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
      const [p1, p2] = points;
      return { minX: Math.min(p1.x, p2.x) - 8, maxX: Math.max(p1.x, p2.x) + 8, minY: Math.min(p1.y, p2.y) - 8, maxY: Math.max(p1.y, p2.y) + 8 };
    }
    if (piece instanceof GatePiece) {
      // N entradas + 1 saída — a caixa envolve TODOS os pontos, não só dois.
      const points = piece.points(this.terminals, this.nodes);
      if (!points || !points.length) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      return { minX: Math.min(...xs) - 8, maxX: Math.max(...xs) + 8, minY: Math.min(...ys) - 8, maxY: Math.max(...ys) + 8 };
    }
    // Terminal/Node/PowerSource/TimerPiece/DrawText: só um ponto — usa uma
    // pequena folga (8) pra ser fácil de pegar mesmo sem encostar exatamente.
    return { minX: piece.x - 8, maxX: piece.x + 8, minY: piece.y - 8, maxY: piece.y + 8 };
  }

  /** true se a caixa da peça intersecta o retângulo do marquee (ambos em coordenadas do editor/mundo). */
  _editorPieceIntersectsRect(piece, rect) {
    const b = this._editorPieceBBox(piece);
    return b.minX <= rect.x + rect.width && b.maxX >= rect.x && b.minY <= rect.y + rect.height && b.maxY >= rect.y;
  }

  /**
   * Move uma peça qualquer por (dx, dy), incluindo os efeitos colaterais de
   * sempre (nós de temporizador/fonte seguem junto). Contato/Resistor não
   * têm um x/y próprio — "mover" um deles desloca só as pontas que forem NÓ
   * (livre, sem estar presa a nada), deixando pontas presas a um TERMINAL de
   * verdade paradas (mesma ideia de arrastar um fio pela quebra: a ponta
   * fixa nunca se move sozinha). Contato também desloca as quebras do meio
   * do traçado (this.path), já que essas são sempre livres.
   *
   * `movedNodes` (opcional, um Set) evita o efeito "paralaxe" no arrasto em
   * grupo: quando um Nó está DENTRO da seleção ao mesmo tempo que a peça
   * dona dele (Temporizador/Fonte/Contato/Resistor) também está, sem esse
   * controle o nó levaria o deslocamento (dx, dy) DUAS vezes no mesmo
   * passo — uma vez direto (como peça própria) e outra de carona pela peça
   * dona — fazendo-o "correr na frente" do resto do grupo a cada passo do
   * arrasto. Cada nó só é deslocado uma vez por passo, não importa quantas
   * peças da seleção o referenciem.
   */
  _shiftEditorPiece(piece, dx, dy, movedNodes) {
    // Os quadros-chave vão junto: guardam a posição, e a peça voltava para onde
    // foi desenhada assim que a simulação começava.
    if (piece.keyframes) ComponentEditor._deslocarQuadros(piece, dx, dy);
    if (piece instanceof DrawLine) { piece.deslocar(dx, dy); return; }
    if (piece instanceof Contact) {
      const fromNode = this.nodes.find((n) => n.id === piece.fromId);
      if (fromNode && (!movedNodes || !movedNodes.has(fromNode))) {
        fromNode.x += dx; fromNode.y += dy;
        if (movedNodes) movedNodes.add(fromNode);
      }
      const toNode = this.nodes.find((n) => n.id === piece.toId);
      if (toNode && (!movedNodes || !movedNodes.has(toNode))) {
        toNode.x += dx; toNode.y += dy;
        if (movedNodes) movedNodes.add(toNode);
      }
      piece.path.forEach((p) => { p.x += dx; p.y += dy; });
      return;
    }
    if (piece instanceof ResistorPiece || piece instanceof DiodePiece) {
      const fromNode = this.nodes.find((n) => n.id === piece.fromId);
      if (fromNode && (!movedNodes || !movedNodes.has(fromNode))) {
        fromNode.x += dx; fromNode.y += dy;
        if (movedNodes) movedNodes.add(fromNode);
      }
      const toNode = this.nodes.find((n) => n.id === piece.toId);
      if (toNode && (!movedNodes || !movedNodes.has(toNode))) {
        toNode.x += dx; toNode.y += dy;
        if (movedNodes) movedNodes.add(toNode);
      }
      return;
    }
    if (piece instanceof GatePiece) {
      // N entradas + 1 saída — desloca todos os que forem NÓ livre (mesma
      // regra do Resistor/Diodo acima: uma ponta presa a um TERMINAL de
      // verdade fica parada).
      for (const id of [...piece.inputIds, piece.outputId]) {
        const node = this.nodes.find((n) => n.id === id);
        if (node && (!movedNodes || !movedNodes.has(node))) {
          node.x += dx; node.y += dy;
          if (movedNodes) movedNodes.add(node);
        }
      }
      return;
    }
    if ((piece instanceof Node || piece instanceof Terminal) && movedNodes) {
      // Já deslocado neste mesmo passo de carona por outra peça da seleção
      // (dono temporizador/fonte/contato/resistor) — não desloca de novo.
      if (movedNodes.has(piece)) return;
      movedNodes.add(piece);
    }
    piece.x += dx;
    piece.y += dy;
    if (piece instanceof TimerPiece) {
      const nodeA = this.nodes.find((n) => n.id === piece.nodeAId);
      const nodeB = this.nodes.find((n) => n.id === piece.nodeBId);
      if (nodeA && (!movedNodes || !movedNodes.has(nodeA))) {
        nodeA.x = piece.x - 15; nodeA.y = piece.y;
        if (movedNodes) movedNodes.add(nodeA);
      }
      if (nodeB && (!movedNodes || !movedNodes.has(nodeB))) {
        nodeB.x = piece.x + 15; nodeB.y = piece.y;
        if (movedNodes) movedNodes.add(nodeB);
      }
    } else if (piece instanceof PowerSource) {
      const nodeA = this.nodes.find((n) => n.id === piece.nodeAId);
      const nodeB = this.nodes.find((n) => n.id === piece.nodeBId);
      if (nodeA && (!movedNodes || !movedNodes.has(nodeA))) {
        nodeA.x += dx; nodeA.y += dy;
        if (movedNodes) movedNodes.add(nodeA);
      }
      if (nodeB && (!movedNodes || !movedNodes.has(nodeB))) {
        nodeB.x += dx; nodeB.y += dy;
        if (movedNodes) movedNodes.add(nodeB);
      }
    }
  }

  static _deslocarQuadros(piece, dx, dy) {
    [...Object.values(piece.keyframes), { repouso: piece.repouso || {} }].forEach((quadros) => Object.values(quadros || {}).forEach((q) => {
      ['x', 'x1', 'x2'].forEach((f) => { if (typeof q[f] === 'number') q[f] += dx; }); ['y', 'y1', 'y2'].forEach((f) => { if (typeof q[f] === 'number') q[f] += dy; });
    }));
  }

  /** Apaga, dos nós com estes ids, os que não ligam mais nada (os próprios de um resistor/diodo/porta que acabou de ser apagado). */
  _largarNos(ids) {
    const usados = new Set([...this.contacts, ...this.resistorPieces, ...this.diodePieces].flatMap((c) => [c.fromId, c.toId]).concat(this.gatePieces.flatMap((g) => [...g.inputIds, g.outputId]), [...this.sources, ...this.timers].flatMap((s) => [s.nodeAId, s.nodeBId])));
    this.nodes = this.nodes.filter((n) => !ids.includes(n.id) || usados.has(n.id));
  }

  /** Exclui todas as peças atualmente em this._editorSelection, reaproveitando _erasePiece (efeitos colaterais de sempre). */
  _deleteEditorSelection() {
    if (this._editorSelection.size === 0) return false;
    this._recordEditorUndo(this._editorSelection.size > 1 ? 'Seleção múltipla excluída' : 'Peça excluída');
    for (const piece of Array.from(this._editorSelection)) {
      const kind = this._kindOfPiece(piece);
      if (kind) this._erasePiece({ kind, piece });
    }
    this._editorSelection.clear();
    this._render();
    return true;
  }

  /**
   * Copia (ou recorta, se cut=true) a seleção atual para uma área de
   * transferência PRÓPRIA do editor (window._editorClipboard) — separada da
   * área de transferência da grade principal (window._gridClipboard, ver
   * tools.js), já que as peças de cada lugar são coisas completamente
   * diferentes. Guarda uma cópia "crua" (JSON) de cada peça, junto com o seu
   * "kind" — colar reconstrói instâncias novas (com ids novos) a partir daí.
   */
  _copyEditorSelection(cut) {
    if (this._editorSelection.size === 0) return false;
    if (cut) this._recordEditorUndo(this._editorSelection.size > 1 ? 'Seleção múltipla recortada' : 'Peça recortada');

    // Os nós próprios de um contato, resistor, diodo ou porta vão junto, mesmo não selecionados: sem eles não haveria onde ligar a cópia.
    const pecas = new Set(this._editorSelection);
    this._editorSelection.forEach((p) => [p.fromId, p.toId, p.outputId, ...(p.inputIds || [])].forEach((id) => { const n = id && this.nodes.find((q) => q.id === id); if (n) pecas.add(n); }));
    window._editorClipboard = Array.from(pecas).map((piece) => {
      const kind = this._kindOfPiece(piece);
      return { kind, data: JSON.parse(JSON.stringify(piece)) };
    });
    window._editorPasteCount = 0;

    if (cut) this._deleteEditorSelectionSkippingUndo();
    return true;
  }

  /** Igual a _deleteEditorSelection, mas sem gravar outro instantâneo de desfazer (usado por "Recortar", que já gravou o dela). */
  _deleteEditorSelectionSkippingUndo() {
    for (const piece of Array.from(this._editorSelection)) {
      const kind = this._kindOfPiece(piece);
      if (kind) this._erasePiece({ kind, piece });
    }
    this._editorSelection.clear();
    this._render();
  }

  /** Cola o conteúdo de window._editorClipboard, deslocado a cada colagem sucessiva (ou num ponto específico, se worldPos for dado). */
  _pasteEditorClipboard(worldPos) {
    const clip = window._editorClipboard;
    if (!clip || clip.length === 0) return [];

    this._recordEditorUndo(clip.length > 1 ? 'Seleção múltipla colada' : 'Peça colada');

    let dx; let dy;
    const centros = clip.map(({ data: d }) => (typeof d.x === 'number' ? [d.x + (d.width || 0) / 2, d.y + (d.height || 0) / 2] : (typeof d.x1 === 'number' ? [(d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2] : null))).filter(Boolean); // contato, resistor... não têm posição própria
    if (worldPos && centros.length) {
      dx = this._snap(worldPos.x - centros.reduce((s, c) => s + c[0], 0) / centros.length);
      dy = this._snap(worldPos.y - centros.reduce((s, c) => s + c[1], 0) / centros.length);
      window._editorPasteCount = 0;
    } else {
      window._editorPasteCount = (window._editorPasteCount || 0) + 1;
      dx = 30 * window._editorPasteCount;
      dy = 30 * window._editorPasteCount;
    }

    const pasted = []; const novoId = new Map(); // id na cópia -> id da peça colada
    const colar = (lista, piece, data, campos) => { campos.forEach((c) => { if (data[c] !== undefined) piece[c] = JSON.parse(JSON.stringify(data[c])); }); if (data.id) novoId.set(data.id, piece.id); lista.push(piece); pasted.push(piece); return piece; };
    const FORMA = ['color', 'strokeWidth', 'filled', 'fillColor', 'dashed', 'keyframes', 'repouso', 'extras'];
    const comDono = new Set(clip.filter(({ kind }) => kind === 'source' || kind === 'timer').flatMap(({ data }) => [data.nodeAId, data.nodeBId])); // nós que já vêm com a fonte/o temporizador
    clip.forEach(({ kind, data }) => {
      const x = data.x + dx; const y = data.y + dy;
      if (kind === 'terminal') {
        const id = `t${++this._terminalCounter}`; colar(this.terminals, new Terminal(id, x, y, !data.role || data.role === data.id ? id : data.role), data, ['extras']); // papel igual ao id é só o rótulo de fábrica: acompanha o id novo
      } else if (kind === 'node') {
        if (!comDono.has(data.id)) colar(this.nodes, new Node(this._nextNodeId(), x, y), data, ['extras']);
      } else if (kind === 'box') colar(this.boxes, new ComponentBox(this._nextBoxId(), x, y, data.width, data.height), data, FORMA);
      else if (kind === 'ellipse') colar(this.ellipses, new DrawEllipse(this._nextEllipseId(), x, y, data.width, data.height), data, FORMA);
      else if (kind === 'line') colar(this.lines, new DrawLine(this._nextLineId(), data.x1, data.y1, data.x2, data.y2), data, [...FORMA, 'arrowStyle', 'arrowSize', '_curva']).deslocar(dx, dy);
      else if (kind === 'text') colar(this.texts, new DrawText(this._nextTextId(), x, y, data.text || 'Texto'), data, ['fontFamily', 'fontSize', 'bold', 'italic', 'align', 'color', 'extras']);
      else if (kind === 'source') {
        const f = colar(this.sources, new PowerSource(this._nextSourceId(), x, y, data.voltage, data.sourceType), data, ['wave', 'freq', 'offset', 'extras']); this._createSourceNodes(f); novoId.set(data.nodeAId, f.nodeAId); novoId.set(data.nodeBId, f.nodeBId);
      } else if (kind === 'timer') {
        // Um temporizador colado precisa dos SEUS PRÓPRIOS dois nós novos
        // (não reaproveita os do original) — mesma criação de _handleTimerClick.
        const nodeA = new Node(this._nextNodeId(), x - 15, y); const nodeB = new Node(this._nextNodeId(), x + 15, y); this.nodes.push(nodeA, nodeB);
        colar(this.timers, new TimerPiece(this._nextTimerId(), x, y, nodeA.id, nodeB.id), data, ['activationMs', 'rotation']); novoId.set(data.nodeAId, nodeA.id); novoId.set(data.nodeBId, nodeB.id);
      }
    });
    pasted.forEach((p) => { if (p.keyframes) ComponentEditor._deslocarQuadros(p, dx, dy); });
    // As ligações vêm junto quando as duas pontas também foram copiadas (antes
    // sumiam sem aviso: copiar um LED inteiro colava só os terminais).
    clip.forEach(({ kind, data }) => {
      const a = novoId.get(data.fromId); const b = novoId.get(data.toId);
      if (kind === 'contact' && a && b) colar(this.contacts, new Contact(this._nextContactId(), a, b, (data.path || []).map((p) => ({ x: p.x + dx, y: p.y + dy })), data.name), data, ['extras']);
      else if (kind === 'resistor' && a && b) colar(this.resistorPieces, new ResistorPiece(this._nextResistorId(), a, b, data.valor, data.name, data.tipo), data, ['de', 'ate', 'extras']);
      else if (kind === 'diodo' && a && b) colar(this.diodePieces, new DiodePiece(this._nextDiodeId(), a, b, data.dropVoltage, data.name), data, ['ohms', 'extras']);
      else if (kind === 'gate') {
        const e = data.inputIds.map((id) => novoId.get(id)); const s = novoId.get(data.outputId); if (s && e.every(Boolean)) colar(this.gatePieces, new GatePiece(this._nextGateId(), data.type, e, s, data.name), data, ['extras']);
      }
    });

    this._markDirty();
    this._autoSyncDrawScript();
    this._render();
    return pasted;
  }

  /**
   * Clique com a ferramenta "Fonte": em cima de uma fonte já existente, abre
   * o formulário para editar sua tensão/tipo; em um ponto vazio, pergunta os
   * valores e cria uma nova fonte ali (encaixada na grade) — já com seus
   * DOIS nós próprios (polo "+"/"−", ver _createSourceNodes), um de cada
   * lado, prontos para ligar via "Contato" ao(s) terminal(is) de verdade.
   */
  async _handleSourceClick(x, y) {
    const hit = this._hitTestSource(x, y);
    if (hit) { await this._openSourceDialog(hit); return; }

    const sx = this._snap(x);
    const sy = this._snap(y);
    const occupied = this.sources.some((s) => s.x === sx && s.y === sy);
    if (occupied) return; // já existe uma fonte exatamente nesse ponto da grade

    const source = new PowerSource(null, sx, sy, 12, 'dc');
    if (!await this._openSourceDialog(source, 'Nova fonte de tensão', 'Adicionar')) return;
    source.id = this._nextSourceId();
    this._createSourceNodes(source);
    this.sources.push(source);
    this._markDirty();
    this._render();
  }

  /** Diálogo de uma fonte: tensão, forma de onda, frequência e desvio (as mesmas que o motor de simulação entende). Devolve true se salvou. */
  async _openSourceDialog(fonte, titulo, salvar) {
    const onda = fonte.wave || (fonte.sourceType === 'ac' ? 'seno' : 'dc');
    const r = await showFormDialog({
      title: titulo || 'Fonte de tensão',
      preview: this._buildPreviewWithIcon({ kind: 'source', piece: fonte }),
      fields: [
        { key: 'voltage', label: 'Tensão (V; nas ondas, o pico)', type: 'number', step: 'any', value: fonte.voltage },
        {
          key: 'onda', label: 'Forma de onda', type: 'select', value: onda,
          options: [{ value: 'dc', label: 'Contínua' }, { value: 'seno', label: 'Senoide (CA)' }, { value: 'quadrada', label: 'Quadrada (0 V / tensão)' }, { value: 'triangular', label: 'Triangular' }],
        },
        { key: 'freq', label: 'Frequência (Hz)', type: 'number', step: 'any', value: fonte.freq || 1, disabledWhen: { key: 'onda', equals: 'dc' } },
        { key: 'offset', label: 'Desvio somado à onda (V)', type: 'number', step: 'any', value: fonte.offset || 0, disabledWhen: { key: 'onda', equals: 'dc' } },
      ],
      confirmLabel: salvar || 'Salvar',
    });
    if (!r || Number.isNaN(r.voltage)) return false;
    fonte.voltage = r.voltage; fonte.sourceType = r.onda === 'seno' || r.onda === 'triangular' ? 'ac' : 'dc'; fonte.wave = r.onda === 'dc' ? null : r.onda;
    fonte.freq = r.onda === 'dc' ? null : (r.freq > 0 ? r.freq : 1); fonte.offset = r.onda === 'dc' || !r.offset ? null : r.offset;
    this._markDirty();
    this._render();
    return true;
  }

  /**
   * Clique com a ferramenta "Texto": em cima de um texto já existente, não
   * faz nada (mover é por arrasto — ver mousedown/mousemove/mouseup); num
   * ponto vazio, abre o formulário completo (conteúdo, fonte, tamanho,
   * negrito, itálico, alinhamento, cor) e cria a caixa de texto ali.
   */
  async _handleTextClick(x, y) {
    const hit = this._hitTestText(x, y);
    if (hit) return;
    await this._openTextDialog(null, x, y);
  }

  /**
   * Formulário com TODAS as características editáveis de uma caixa de texto
   * — usado tanto para criar (existing=null, num ponto novo) quanto para
   * editar (duplo-clique numa já existente, ver _onCanvasDoubleClick).
   */
  async _openTextDialog(existing, createX, createY) {
    const isNew = !existing;
    const currentHex = existing && /^#[0-9a-fA-F]{6}$/.test(existing.color || '') ? existing.color : '#cccccc';

    const result = await showFormDialog({
      title: isNew ? 'Novo texto' : 'Editar texto',
      confirmLabel: isNew ? 'Adicionar' : 'Salvar',
      fields: [
        // Rótulo/id ESTÁVEL desta caixa de texto (ex.: "t2" — ver
        // _nextTextId), só para referenciá-la depois (ex.: numa conversa
        // sobre o componente) — somente leitura, não é editável aqui. Uma
        // caixa nova ainda não tem id (só ganha um ao ser criada, ao
        // confirmar este formulário), por isso só aparece ao EDITAR uma já
        // existente.
        ...(existing ? [{ key: '_id', label: 'Id', type: 'static', value: existing.id }] : []),
        { key: 'text', label: 'Conteúdo', type: 'text', value: existing ? existing.text : 'Texto' },
        {
          key: 'fontFamily', label: 'Fonte', type: 'select',
          value: existing ? existing.fontFamily : 'sans-serif',
          options: [
            { value: 'sans-serif', label: 'Sans-serif' },
            { value: 'serif', label: 'Serif' },
            { value: 'monospace', label: 'Monospace' },
            { value: 'cursive', label: 'Cursiva' },
          ],
        },
        { key: 'fontSize', label: 'Tamanho (px)', type: 'number', step: 'any', value: existing ? existing.fontSize : 14 },
        {
          key: 'bold', label: 'Negrito', type: 'select',
          value: existing && existing.bold ? 'yes' : 'no',
          options: [{ value: 'no', label: 'Não' }, { value: 'yes', label: 'Sim' }],
        },
        {
          key: 'italic', label: 'Itálico', type: 'select',
          value: existing && existing.italic ? 'yes' : 'no',
          options: [{ value: 'no', label: 'Não' }, { value: 'yes', label: 'Sim' }],
        },
        {
          key: 'align', label: 'Alinhamento', type: 'select',
          value: existing ? existing.align : 'center',
          options: [
            { value: 'left', label: 'Esquerda' },
            { value: 'center', label: 'Centro' },
            { value: 'right', label: 'Direita' },
          ],
        },
        { key: 'color', label: 'Cor', type: 'color', value: currentHex },
        {
          key: 'useDefault', label: 'Usar cor padrão do componente (ignora a cor acima)', type: 'select',
          value: existing && existing.color ? 'no' : 'yes',
          options: [
            { value: 'no', label: 'Não — usar a cor escolhida' },
            { value: 'yes', label: 'Sim — voltar à cor padrão' },
          ],
        },
      ],
    });
    if (!result) return; // cancelou/Escape: não muda (nem cria) nada

    const target = existing || new DrawText(this._nextTextId(), this._snap(createX), this._snap(createY), '');
    target.text = (result.text || '').trim() || 'Texto';
    target.fontFamily = result.fontFamily || 'sans-serif';
    target.fontSize = Number.isFinite(result.fontSize) && result.fontSize > 0 ? result.fontSize : 14;
    target.bold = result.bold === 'yes';
    target.italic = result.italic === 'yes';
    target.align = result.align || 'center';
    target.color = result.useDefault === 'yes' ? null : (result.color || null);

    if (isNew) this.texts.push(target);
    this._markDirty();
    this._render();
  }

  /**
   * Peça atualmente selecionada no editor (this._editorSelection), de
   * QUALQUER tipo — ou null se não houver exatamente UMA selecionada. Usado
   * pelo clique do meio do mouse (ver _onCanvasMouseDown/_rotatePieceInPlace,
   * logo abaixo): toda peça responde ao gesto (nunca cai no pan da câmera
   * enquanto há uma única peça selecionada), mas o EFEITO varia com o tipo —
   * caixa/reta/elipse giram de verdade (têm largura/altura ou duas pontas
   * próprias); Contato gira as quebras do traçado (se tiver alguma) em volta
   * do próprio meio; terminal/nó/temporizador/fonte/texto são só um PONTO
   * (x,y) — girar um ponto em volta de si mesmo não move nada, então o
   * "efeito" ali é só não fazer barulho nenhum (sem erro, sem cair no pan).
   */
  _selectedRotatablePiece() {
    if (this._editorSelection.size !== 1) return null;
    return Array.from(this._editorSelection)[0];
  }

  /**
   * Gira uma peça 90° no sentido horário em torno do PRÓPRIO centro (não da
   * origem do componente) — reaproveita rotateRect90/rotatePoint90 (tools.js),
   * traduzindo a peça pra origem antes de girar e devolvendo pro lugar
   * depois, pra ela girar "no lugar" em vez de orbitar em volta de (0,0).
   *   - Caixa/elipse: trocam width/height (a rotação de 90°/270° sempre troca
   *     as dimensões).
   *   - Reta: gira as duas pontas em volta do próprio ponto médio.
   *   - Contato: gira as quebras do traçado (path — pontos soltos, sem id,
   *     que só dobram a linha) em volta do ponto médio ENTRE as duas pontas
   *     de verdade (terminal ou nó, resolvidas por id) — essas pontas nunca
   *     se movem (são a posição de outra peça, referenciada por id, não
   *     "dele"); sem quebra nenhuma no traçado, não há o que girar.
   *   - Resistor/Diodo/Porta lógica: também só têm as duas (ou mais) pontas
   *     por REFERÊNCIA (fromId/toId, ou inputIds/outputId) — sem nenhuma
   *     geometria própria (nem quebra de traçado), então não há o que girar.
   *   - Temporizador: gira os ponteiros do ícone (símbolo de relógio) 90° por
   *     clique (piece.rotation) — não tem outra geometria própria além do
   *     ponto x/y, mas os ponteiros têm orientação visual.
   *   - Terminal/Nó/Fonte/Texto: só um PONTO (x,y) — girar em volta de si
   *     mesmo não muda nada, de propósito (sem orientação visual própria pra
   *     girar).
   */
  _rotatePieceInPlace(piece) {
    if (this.boxes.includes(piece) || this.ellipses.includes(piece)) {
      const cx = piece.x + piece.width / 2;
      const cy = piece.y + piece.height / 2;
      const rotated = rotateRect90(piece.x - cx, piece.y - cy, piece.width, piece.height, 1);
      piece.x = rotated.x + cx;
      piece.y = rotated.y + cy;
      piece.width = rotated.width;
      piece.height = rotated.height;
      return;
    }
    if (this.lines.includes(piece)) {
      const cx = (piece.x1 + piece.x2) / 2;
      const cy = (piece.y1 + piece.y2) / 2;
      const p1 = rotatePoint90(piece.x1 - cx, piece.y1 - cy, 1);
      const p2 = rotatePoint90(piece.x2 - cx, piece.y2 - cy, 1);
      // Pontos de controle da curva (ver defaultLineControlPoints) giram em
      // volta do MESMO centro — senão, uma reta já curvada ficaria "torta"
      // (a curva apontando pro lado errado) toda vez que fosse girada.
      const curva = piece.curva ? [rotatePoint90(piece.cx1 - cx, piece.cy1 - cy, 1), rotatePoint90(piece.cx2 - cx, piece.cy2 - cy, 1)] : null;
      piece.x1 = p1.x + cx;
      piece.y1 = p1.y + cy;
      piece.x2 = p2.x + cx;
      piece.y2 = p2.y + cy;
      if (curva) { [piece.cx1, piece.cy1, piece.cx2, piece.cy2] = [curva[0].x + cx, curva[0].y + cy, curva[1].x + cx, curva[1].y + cy]; }
      return;
    }
    if (this.contacts.includes(piece) && Array.isArray(piece.path) && piece.path.length > 0) {
      const from = this.terminals.find((t) => t.id === piece.fromId) || this.nodes.find((n) => n.id === piece.fromId);
      const to = this.terminals.find((t) => t.id === piece.toId) || this.nodes.find((n) => n.id === piece.toId);
      if (!from || !to) return;
      const cx = (from.x + to.x) / 2;
      const cy = (from.y + to.y) / 2;
      piece.path = piece.path.map((p) => {
        const rotated = rotatePoint90(p.x - cx, p.y - cy, 1);
        return { x: rotated.x + cx, y: rotated.y + cy };
      });
      return;
    }
    if (this.timers.includes(piece)) {
      // Temporizador: só os ponteiros do ícone (símbolo de relógio) giram —
      // não tem geometria própria além do ponto x/y, mas os ponteiros têm uma
      // orientação visual (ver piece.rotation, usado no _render).
      piece.rotation = ((piece.rotation || 0) + 90) % 360;
      return;
    }
    // Resistor/Diodo/Porta lógica (sem quebra de traçado própria) e
    // terminal/nó/fonte/texto/Contato-sem-quebra: nada pra girar de
    // propósito (ver comentário da função) — devolve sem mudar nada, de
    // qualquer forma "tratado" (não cai no pan da câmera).
  }

  // --- criação/redimensionamento/movimentação da caixa (arrasto com o mouse) ---

  _onCanvasMouseDown(e) {
    // Botão do meio do mouse (roda): gira a peça selecionada 90° em volta do
    // próprio centro (ver _selectedRotatablePiece/_rotatePieceInPlace, logo
    // abaixo) quando a ferramenta "Selecionar" está ativa e existe EXATAMENTE
    // uma peça selecionada — de QUALQUER tipo (caixa, reta, elipse, contato,
    // resistor, diodo, porta lógica, terminal, nó, temporizador, fonte,
    // texto). O efeito varia: peças com geometria própria (caixa/reta/elipse,
    // e o traçado de um contato) giram de verdade; peças de ponto único não
    // têm nada pra girar visualmente, mas o gesto ainda é "tratado" (não cai
    // no pan). Só com outra ferramenta ativa, ou nenhuma peça selecionada, é
    // que cai no comportamento de sempre: move só a câmera do editor (pan),
    // mesma ideia do botão do meio na grade principal (ver engine.js).
    if (e.button === 1) {
      e.preventDefault();
      const rotatable = this.activePiece === 'select' ? this._selectedRotatablePiece() : null;
      if (rotatable) {
        this._recordEditorUndo('Peça girada');
        this._lembrarGeometria(['box', 'line', 'ellipse'].includes(this._kindOfPiece(rotatable)) ? rotatable : null);
        this._rotatePieceInPlace(rotatable);
        if (this._geometriaAntes) this._captureKeyframeIfActive(rotatable);
        this._markDirty();
        this._render();
        return;
      }
      this._editorPanning = { lastScreenX: e.clientX, lastScreenY: e.clientY };
      return;
    }
    if (e.button !== 0) return; // o botão direito só abre o menu (com a Caixa ativa, criava uma caixa junto)
    this._shift = !!e.shiftKey;

    // Grava o instantâneo ANTES de qualquer arrasto (mover/criar/redimensionar
    // peça) começar — cobre box/ellipse/line/terminal/text/timer/node/quebra,
    // já que todos eles mudam a cena só por mousemove depois deste ponto, sem
    // um "commit" separado no mouseup para pendurar o registro nele.
    if (this.activePiece) this._recordEditorUndo(this._activePieceLabel());

    if (this.activePiece === 'select') {
      const { x, y } = this._canvasPoint(e);
      const hit = this._hitTestAnySelectablePiece(x, y);

      if (hit) {
        // Shift+clique OU Ctrl+clique: (des)marca esta peça na seleção
        // múltipla, sem iniciar arrasto — permite repetir o gesto várias
        // vezes, agrupando cada seleção nova às anteriores.
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          if (this._editorSelection.has(hit)) this._editorSelection.delete(hit);
          else this._editorSelection.add(hit);
          return;
        }
        // Clicar (sem Shift) numa peça já dentro da seleção múltipla atual
        // (2+ peças) arrasta o GRUPO inteiro; senão, vira a única selecionada.
        if (!(this._editorSelection.size > 1 && this._editorSelection.has(hit))) {
          this._editorSelection.clear();
          this._editorSelection.add(hit);
        }
        this._editorGroupDrag = { pieces: Array.from(this._editorSelection), inicio: { x, y }, feito: { x: 0, y: 0 } };
        return;
      }

      // Nada sob o cursor: começa o retângulo de seleção (marquee).
      this._editorMarquee = {
        start: { x, y },
        startScreen: { x: e.clientX, y: e.clientY },
        current: { x, y },
        additive: e.shiftKey || e.ctrlKey || e.metaKey,
      };
      return;
    }

    if (this.activePiece === 'terminal') {
      const { x, y } = this._canvasPoint(e);
      const hit = this._hitTestTerminal(x, y);
      if (hit) {
        this._moving = { kind: 'terminal', terminal: hit, x0: hit.x, y0: hit.y };
      }
      return;
    }

    if (this.activePiece === 'text') {
      const { x, y } = this._canvasPoint(e);
      const hit = this._hitTestText(x, y);
      if (hit) {
        // grabOffsetX/Y: distância entre o ponto clicado e a ÂNCORA do texto
        // (hit.x/y) — mantida durante o arrasto (ver _updateMoving), em vez
        // de pular a âncora para debaixo do cursor a cada movimento. Sem
        // isso, um texto (cuja caixa de clique é bem mais larga que um
        // simples terminal/nó) parecia "pular" para outra posição sempre
        // que o clique não caía bem no centro dele (bug relatado pelo
        // usuário).
        this._moving = {
          kind: 'text', textEl: hit, x0: hit.x, y0: hit.y,
          grabOffsetX: x - hit.x, grabOffsetY: y - hit.y,
        };
      }
      return;
    }

    if (this.activePiece === 'timer') {
      const { x, y } = this._canvasPoint(e);
      const hit = this._hitTestTimer(x, y);
      if (hit) {
        this._moving = { kind: 'timer', timerPiece: hit, x0: hit.x, y0: hit.y };
      }
      return;
    }

    if (this.activePiece === 'contact') {
      const { x, y } = this._canvasPoint(e);

      // Enquanto um contato novo está "em desenho" (a partir de um terminal,
      // de um nó, ou de uma quebra pendente — ver _contactStartId/
      // _branchOrigin), um clique sobre um nó ou quebra já existente deve
      // FECHAR o desenho ali (ver _handleContactClick), não ser sequestrado
      // aqui como "pegar para arrastar"/"começar uma nova ramificação" — por
      // isso, nesse caso, não faz nada no mousedown e deixa o clique normal
      // (mouseup + click) seguir seu fluxo de fechamento.
      if (this._contactStartId || this._branchOrigin) return;

      // nó (peça própria) tem prioridade sobre quebra e sobre o traçado/linha
      // — para sempre ser possível pegá-lo e arrastá-lo, mesmo que um contato
      // esteja selecionado no momento (ver _hitTestNode).
      const hitNode = this._hitTestNode(x, y);
      if (hitNode) {
        this._selectNodeObj(hitNode);
        // "moved" começa false: só vira arrasto de verdade se o ponteiro se
        // afastar o bastante antes do mouseup — um clique parado (sem
        // arrastar) sobre um nó já existente é tratado como início de um
        // NOVO contato a partir dele (ver _onCanvasMouseUp/_suppressNextClick).
        this._moving = { kind: 'node', node: hitNode, x0: hitNode.x, y0: hitNode.y, moved: false };
        return;
      }

      // quebra (bend point simples, não compartilhável) do contato: arrasta com o mouse
      const hitBreak = this._hitTestAnyBreakpoint(x, y);
      if (hitBreak) {
        const p = hitBreak.contact.path[hitBreak.index];
        this._setSelectedContact(hitBreak.contact);
        this._moving = { kind: 'contactBreak', contact: hitBreak.contact, index: hitBreak.index, x0: p.x, y0: p.y, moved: false };
        this._activeContactBreak = { contact: hitBreak.contact, index: hitBreak.index };
      }
      return;
    }

    if (this.activePiece === 'box') {
      const { x, y } = this._canvasPoint(e);

      for (let i = this.boxes.length - 1; i >= 0; i--) {
        const box = this.boxes[i];
        const handle = this._hitTestBoxHandle(box, x, y);
        if (handle) {
          this._selectedBox = box;
          this._boxDrag = { mode: 'resize', box, handle, fixedCorner: this._oppositeCorner(box, handle) };
          return;
        }
      }

      const hitBox = this._hitTestBox(x, y);
      if (hitBox) {
        this._selectedBox = hitBox;
        this._boxDrag = {
          mode: 'move',
          box: hitBox,
          origin: { x, y },
          initial: { x: hitBox.x, y: hitBox.y },
        };
        return;
      }

      this._selectedBox = null;
      this._boxDrag = { mode: 'create', start: { x, y }, previewRect: null };
      return;
    }

    // Elipse: mesma mecânica da caixa (arrastar um retângulo delimitador
    // para criar/redimensionar; _hitTestBoxHandle/_oppositeCorner são
    // genéricos e funcionam igual para qualquer objeto com x/y/width/height).
    if (this.activePiece === 'ellipse') {
      const { x, y } = this._canvasPoint(e);

      for (let i = this.ellipses.length - 1; i >= 0; i--) {
        const ellipse = this.ellipses[i];
        const handle = this._hitTestBoxHandle(ellipse, x, y);
        if (handle) {
          this._selectedEllipse = ellipse;
          this._ellipseDrag = { mode: 'resize', box: ellipse, handle, fixedCorner: this._oppositeCorner(ellipse, handle) };
          return;
        }
      }

      const hitEllipse = this._hitTestEllipse(x, y);
      if (hitEllipse) {
        this._selectedEllipse = hitEllipse;
        this._ellipseDrag = {
          mode: 'move',
          box: hitEllipse,
          origin: { x, y },
          initial: { x: hitEllipse.x, y: hitEllipse.y },
        };
        return;
      }

      this._selectedEllipse = null;
      this._ellipseDrag = { mode: 'create', start: { x, y }, previewRect: null };
      return;
    }

    // Reta: clicar perto de uma ponta já existente a arrasta sozinha; clicar
    // no meio do traçado move a reta inteira; clicar vazio começa a criar
    // uma reta nova (a ponta inicial fica presa no clique, a outra segue o
    // arrasto até soltar).
    if (this.activePiece === 'line') {
      const { x, y } = this._canvasPoint(e);

      // Alças de CURVA da reta selecionada (só ela as mostra — ver
      // _renderLineCurveHandles) têm prioridade sobre o resto: senão,
      // clicar perto de uma alça que por acaso caísse perto da ponta de
      // OUTRA reta ficaria ambíguo.
      if (this._selectedLine) {
        const handle = this._hitTestLineControlHandle(this._selectedLine, x, y);
        if (handle) {
          this._lineDrag = { mode: 'curve', line: this._selectedLine, handle };
          return;
        }
      }

      for (let i = this.lines.length - 1; i >= 0; i--) {
        const line = this.lines[i];
        const endpoint = this._hitTestLineEndpoint(line, x, y);
        if (endpoint) {
          this._selectedLine = line;
          this._lineDrag = { mode: 'endpoint', line, endpoint };
          return;
        }
      }

      const hitLine = this._hitTestLine(x, y);
      if (hitLine) {
        this._selectedLine = hitLine;
        this._lineDrag = {
          mode: 'move',
          line: hitLine,
          origin: { x, y },
          initial: {
            x1: hitLine.x1, y1: hitLine.y1, x2: hitLine.x2, y2: hitLine.y2,
            cx1: hitLine.cx1, cy1: hitLine.cy1, cx2: hitLine.cx2, cy2: hitLine.cy2,
          },
        };
        return;
      }

      this._selectedLine = null;
      this._lineDrag = { mode: 'create', start: { x, y }, previewLine: null };
      return;
    }
  }

  /**
   * Calcula o novo tamanho (largura/altura) depois de um "degrau" da roda do
   * mouse, a partir de um tamanho atual — usado tanto para redimensionar uma
   * caixa já colocada (_resizeSelectedBoxByWheel) quanto para ajustar o
   * tamanho PADRÃO usado ao inserir uma caixa nova (_resizeDefaultBoxByWheel).
   * Mantém a proporção atual e fica preso entre BOX_MIN_SIZE e BOX_MAX_SIZE.
   */
  _wheelResizedSize(width, height, deltaY) {
    const growing = deltaY < 0;
    const minStep = Math.ceil(BOX_MIN_SIZE / BOX_WHEEL_SIZE_STEP) * BOX_WHEEL_SIZE_STEP;
    const maxStep = Math.floor(BOX_MAX_SIZE / BOX_WHEEL_SIZE_STEP) * BOX_WHEEL_SIZE_STEP;

    // Passo ADITIVO fixo (não um fator percentual): um fator como 8% de um
    // tamanho pequeno é menor que BOX_WHEEL_SIZE_STEP, e arredondar de volta
    // para o múltiplo de 20 mais próximo podia devolver o MESMO valor de
    // sempre — travando o redimensionamento numa direção, por mais que se
    // girasse a roda. Somando/subtraindo sempre exatamente um passo, cada
    // volta da roda garante um movimento de verdade. Normaliza para o
    // múltiplo de BOX_WHEEL_SIZE_STEP mais próximo primeiro (caso o tamanho
    // atual não seja um, ex.: o padrão inicial 30×50) antes de aplicar o passo.
    const normalize = (v) => Math.round(v / BOX_WHEEL_SIZE_STEP) * BOX_WHEEL_SIZE_STEP;
    const delta = growing ? BOX_WHEEL_SIZE_STEP : -BOX_WHEEL_SIZE_STEP;

    const newWidth = Math.min(maxStep, Math.max(minStep, normalize(width) + delta));
    const newHeight = Math.min(maxStep, Math.max(minStep, normalize(height) + delta));
    return { width: newWidth, height: newHeight };
  }

  /** Roda do mouse sobre a caixa selecionada: redimensiona entre um tamanho mínimo e máximo. */
  _resizeSelectedBoxByWheel(deltaY) {
    const box = this._selectedBox;
    if (!box) return;

    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const { width: newWidth, height: newHeight } = this._wheelResizedSize(box.width, box.height, deltaY);
    if (newWidth === box.width && newHeight === box.height) return;

    box.width = newWidth;
    box.height = newHeight;
    box.x = this._snap(cx - newWidth / 2);
    box.y = this._snap(cy - newHeight / 2);
    this._captureKeyframeIfActive(box);

    this._markDirty();
    this._render();
  }

  /**
   * Roda do mouse com a ferramenta "Caixa" ativa, mas SEM nenhuma caixa
   * selecionada: em vez de redimensionar uma caixa já colocada, ajusta o
   * tamanho que será usado na PRÓXIMA inserção (clique simples, sem
   * arrastar) — ver this._boxDefaultWidth/Height e o modo "create" de
   * _onCanvasMouseUp.
   */
  _resizeDefaultBoxByWheel(deltaY) {
    const { width, height } = this._wheelResizedSize(this._boxDefaultWidth, this._boxDefaultHeight, deltaY);
    if (width === this._boxDefaultWidth && height === this._boxDefaultHeight) return;
    this._boxDefaultWidth = width;
    this._boxDefaultHeight = height;
    this._render();
  }

  /** Igual a _resizeSelectedBoxByWheel, para a elipse selecionada (mesmo retângulo delimitador). */
  _resizeSelectedEllipseByWheel(deltaY) {
    const el = this._selectedEllipse;
    if (!el) return;

    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const { width: newWidth, height: newHeight } = this._wheelResizedSize(el.width, el.height, deltaY);
    if (newWidth === el.width && newHeight === el.height) return;

    el.width = newWidth;
    el.height = newHeight;
    el.x = this._snap(cx - newWidth / 2);
    el.y = this._snap(cy - newHeight / 2);
    this._captureKeyframeIfActive(el);

    this._markDirty();
    this._render();
  }

  _updateBoxDrag() { this._arrastarForma(this._boxDrag); }

  /** Igual ao retângulo: a elipse é definida pelo retângulo em volta dela. */
  _updateEllipseDrag() { this._arrastarForma(this._ellipseDrag); }

  /** Criar, mover ou redimensionar um retângulo/elipse. Com SHIFT: lados iguais (quadrado, círculo); ao mover, só na horizontal ou só na vertical. */
  _arrastarForma(drag) {
    if (!drag) return;
    const { x, y } = this._pointer;
    if (!drag.lembrado) { drag.lembrado = true; this._lembrarGeometria(drag.box); }
    const canto = (o) => {
      if (!this._shift) return this._normalizeRect(o.x, o.y, x, y);
      const l = Math.max(Math.abs(x - o.x), Math.abs(y - o.y)); return this._normalizeRect(o.x, o.y, o.x + (x < o.x ? -l : l), o.y + (y < o.y ? -l : l));
    };
    if (drag.mode === 'create') drag.previewRect = canto({ x: this._snap(drag.start.x), y: this._snap(drag.start.y) });
    else if (drag.mode === 'move') {
      const d = this._soUmEixo(x - drag.origin.x, y - drag.origin.y);
      drag.box.x = this._snap(drag.initial.x + d.x);
      drag.box.y = this._snap(drag.initial.y + d.y);
    } else if (drag.mode === 'resize') {
      const rect = canto(drag.fixedCorner);
      drag.box.x = rect.x;
      drag.box.y = rect.y;
      drag.box.width = Math.max(BOX_MIN_SIZE, rect.width);
      drag.box.height = Math.max(BOX_MIN_SIZE, rect.height);
    }
  }

  /** Com SHIFT, um arrasto anda só na direção que mais andou. */
  _soUmEixo(dx, dy) { return !this._shift ? { x: dx, y: dy } : (Math.abs(dx) >= Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: dy }); }

  /** Ponto na grade do editor ou, com SHIFT, na direção múltipla de "passo" graus a partir de "de". */
  _encaixe(de, x, y, passo) { return this._shift && de ? encaixarAngulo(de, { x, y }, passo, true) : { x: this._snap(x), y: this._snap(y) }; }

  /** Arrasto da reta: criar (ponta inicial fixa, final segue o cursor), mover (as duas pontas juntas) ou arrastar só uma ponta. */
  _updateLineDrag() {
    const drag = this._lineDrag;
    if (!drag) return;
    const { x, y } = this._pointer;
    if (!drag.lembrado) { drag.lembrado = true; this._lembrarGeometria(drag.line); }

    if (drag.mode === 'create') {
      const de = { x: this._snap(drag.start.x), y: this._snap(drag.start.y) }; const ate = this._encaixe(de, x, y, 15);
      drag.previewLine = { x1: de.x, y1: de.y, x2: ate.x, y2: ate.y };
    } else if (drag.mode === 'move') {
      // O mesmo passo (na grade) para as duas pontas e para a curva, se tiver.
      const d = this._soUmEixo(x - drag.origin.x, y - drag.origin.y);
      const alvoX = this._snap(drag.initial.x1 + d.x); const alvoY = this._snap(drag.initial.y1 + d.y);
      drag.line.deslocar(alvoX - drag.line.x1, alvoY - drag.line.y1);
    } else if (drag.mode === 'endpoint') {
      const l = drag.line; const outra = drag.endpoint === 1 ? { x: l.x2, y: l.y2 } : { x: l.x1, y: l.y1 }; const p = this._encaixe(outra, x, y, 15);
      if (drag.endpoint === 1) { l.x1 = p.x; l.y1 = p.y; } else { l.x2 = p.x; l.y2 = p.y; }
    } else if (drag.mode === 'curve') {
      // Alças de curvatura NÃO encaixam na grade (SNAP_STEP): um ajuste fino
      // de curva costuma precisar de posições "quebradas", não múltiplos de
      // 10px — forçar o encaixe deixaria a curva sempre com a mesma cara
      // grosseira. Mesma escolha da "Linha (curva)" da barra lateral
      // (LineDrawTool/MoveComponentTool, tools.js).
      if (drag.handle === 'c1') {
        drag.line.cx1 = x;
        drag.line.cy1 = y;
      } else {
        drag.line.cx2 = x;
        drag.line.cy2 = y;
      }
    }
  }

  _onCanvasMouseUp(e) {
    if (this._editorPanning) {
      if (e.button === 1) this._editorPanning = null;
      return;
    }

    if (this._editorGroupDrag) {
      this._editorGroupDrag = null;
      this._markDirty();
      this._autoSyncDrawScript();
      this._render();
      return;
    }

    if (this._editorMarquee) {
      const m = this._editorMarquee;
      this._editorMarquee = null;
      const distPx = e ? Math.hypot(e.clientX - m.startScreen.x, e.clientY - m.startScreen.y) : 999;
      if (distPx <= SELECT_DRAG_THRESHOLD_EDITOR) {
        if (!m.additive) this._editorSelection.clear();
        this._render();
        return;
      }
      const rect = {
        x: Math.min(m.start.x, m.current.x),
        y: Math.min(m.start.y, m.current.y),
        width: Math.abs(m.start.x - m.current.x),
        height: Math.abs(m.start.y - m.current.y),
      };
      const found = this._allSelectablePieces().filter((p) => this._editorPieceIntersectsRect(p, rect));
      if (!m.additive) this._editorSelection.clear();
      found.forEach((p) => this._editorSelection.add(p));
      this._render();
      return;
    }

    // Depois de qualquer arrasto (mover/criar/redimensionar peça), o
    // navegador ainda dispara um "click" nativo em cima do mesmo ponto — ver
    // _onCanvasClick, que usa esta marca para NÃO gravar um 2º instantâneo
    // de desfazer ali (o de antes do arrasto, gravado no mousedown, já
    // basta; gravar de novo empilharia o estado JÁ ARRASTADO como se fosse
    // "antes de uma ação", obrigando a apertar Ctrl+Z duas vezes para ver
    // alguma mudança de verdade).
    this._dragJustEnded = !!(this._moving || this._boxDrag || this._ellipseDrag || this._lineDrag);

    if (this._moving && this._moving.kind === 'terminal') {
      this._moving = null;
      this._markDirty();
      this._render();
      return;
    }

    if (this._moving && this._moving.kind === 'text') {
      this._moving = null;
      this._markDirty();
      this._render();
      return;
    }

    if (this._moving && this._moving.kind === 'timer') {
      this._moving = null;
      this._markDirty();
      this._render();
      return;
    }

    if (this._moving && this._moving.kind === 'node') {
      const { moved } = this._moving;
      this._moving = null;
      if (moved) {
        // arrasto de verdade (moveu o nó): o navegador ainda vai disparar um
        // "click" nativo (mousedown+mouseup no mesmo elemento sempre gera
        // um), bem em cima do nó recém-solto — sem suprimi-lo, esse clique
        // fantasma cairia no fluxo normal de clique e iniciaria um novo
        // contato a partir dele, quando a intenção era só reposicioná-lo.
        this._markDirty();
        this._suppressNextClick = true;
      }
      // sem arrasto (clique parado sobre o nó): não suprime nada — o "click"
      // que vem a seguir é tratado normalmente por _handleContactClick, que
      // começa um novo contato a partir deste nó (mesmo comportamento de
      // clicar num terminal).
      this._render();
      return;
    }

    if (this._moving && this._moving.kind === 'contactBreak') {
      const { contact, index, moved } = this._moving;
      this._moving = null;
      if (!moved) {
        // clique parado (sem arrastar) numa quebra já fixada: começa um
        // desenho PENDENTE a partir dela (ainda NÃO é um nó — só vira um nó
        // de verdade se o usuário realmente fechar noutro terminal/nó, ver
        // _handleContactClick).
        this._startPendingBranch(contact, index);
        // ver explicação do suppress acima: evita que o "click" fantasma
        // subsequente empilhe uma quebra redundante bem em cima da origem.
        this._suppressNextClick = true;
      } else {
        this._markDirty();
      }
      this._render();
      return;
    }

    const drag = this._boxDrag;
    if (drag) {
      if (drag.mode === 'create') {
        const rect = drag.previewRect || this._normalizeRect(drag.start.x, drag.start.y, this._pointer.x, this._pointer.y);
        let newBox;
        if (rect.width < BOX_MIN_SIZE && rect.height < BOX_MIN_SIZE) {
          // arrasto insignificante (clique simples): cria caixa do tamanho
          // padrão atual (this._boxDefaultWidth/Height — ajustável pela roda
          // do mouse antes de inserir, ver _resizeDefaultBoxByWheel) centrada no clique
          const sx = this._snap(drag.start.x);
          const sy = this._snap(drag.start.y);
          newBox = new ComponentBox(
            this._nextBoxId(),
            sx - this._boxDefaultWidth / 2,
            sy - this._boxDefaultHeight / 2,
            this._boxDefaultWidth,
            this._boxDefaultHeight,
          );
        } else {
          newBox = new ComponentBox(this._nextBoxId(), rect.x, rect.y, Math.max(BOX_MIN_SIZE, rect.width), Math.max(BOX_MIN_SIZE, rect.height));
        }
        this.boxes.push(newBox);
        this._selectedBox = newBox;
        this._autoSyncDrawScript();
      }
      // "resize" e "move" já foram aplicados ao vivo durante o arrasto
      this._captureKeyframeIfActive(this._selectedBox);

      this._boxDrag = null;
      this._markDirty();
      this._render();
      return;
    }

    const ellipseDrag = this._ellipseDrag;
    if (ellipseDrag) {
      if (ellipseDrag.mode === 'create') {
        const rect = ellipseDrag.previewRect || this._normalizeRect(ellipseDrag.start.x, ellipseDrag.start.y, this._pointer.x, this._pointer.y);
        let newEllipse;
        if (rect.width < BOX_MIN_SIZE && rect.height < BOX_MIN_SIZE) {
          const sx = this._snap(ellipseDrag.start.x);
          const sy = this._snap(ellipseDrag.start.y);
          newEllipse = new DrawEllipse(
            this._nextEllipseId(),
            sx - this._boxDefaultWidth / 2,
            sy - this._boxDefaultHeight / 2,
            this._boxDefaultWidth,
            this._boxDefaultHeight,
          );
        } else {
          newEllipse = new DrawEllipse(this._nextEllipseId(), rect.x, rect.y, Math.max(BOX_MIN_SIZE, rect.width), Math.max(BOX_MIN_SIZE, rect.height));
        }
        this.ellipses.push(newEllipse);
        this._selectedEllipse = newEllipse;
        this._autoSyncDrawScript();
      }
      this._captureKeyframeIfActive(this._selectedEllipse);

      this._ellipseDrag = null;
      this._markDirty();
      this._render();
      return;
    }

    const lineDrag = this._lineDrag;
    if (lineDrag) {
      if (lineDrag.mode === 'create') {
        const line = lineDrag.previewLine
          || { x1: this._snap(lineDrag.start.x), y1: this._snap(lineDrag.start.y), x2: this._snap(this._pointer.x), y2: this._snap(this._pointer.y) };
        // Ao contrário de caixa/elipse (que, com um clique simples, criam uma
        // forma de tamanho padrão), uma reta com as duas pontas praticamente
        // "em cima" uma da outra não faz sentido nenhum: não dá pra saber a
        // direção nem o comprimento. Por isso, diferente delas, um clique
        // sem arrastar (ou um arrasto insignificante) simplesmente NÃO cria
        // reta nenhuma — precisa ser clicar, arrastar e soltar de verdade.
        const dist = Math.hypot(line.x2 - line.x1, line.y2 - line.y1);
        if (dist >= BOX_MIN_SIZE) {
          const newLine = new DrawLine(this._nextLineId(), line.x1, line.y1, line.x2, line.y2);
          this.lines.push(newLine);
          this._selectedLine = newLine;
          this._autoSyncDrawScript();
          this._captureKeyframeIfActive(this._selectedLine);
        }
      } else {
        this._captureKeyframeIfActive(this._selectedLine);
      }

      this._lineDrag = null;
      this._markDirty();
      this._render();
      return;
    }
  }

  // --- eventos do canvas ---

  _onCanvasMouseMove(e) {
    if (this._editorPanning) {
      const dx = e.clientX - this._editorPanning.lastScreenX;
      const dy = e.clientY - this._editorPanning.lastScreenY;
      this._editorCamera.x += dx;
      this._editorCamera.y += dy;
      this._editorPanning.lastScreenX = e.clientX;
      this._editorPanning.lastScreenY = e.clientY;
      this._render();
      return;
    }

    this._pointer = this._canvasPoint(e);
    this._shift = !!e.shiftKey; // encaixe de ângulo / um eixo só (ver _encaixe, _soUmEixo)

    if (this._editorMarquee) {
      this._editorMarquee.current = this._pointer;
      this._render();
      return;
    }
    if (this._editorGroupDrag) {
      // Anda de casa em casa da grade, como as outras ferramentas: arrastando
      // solto, os terminais paravam em qualquer lugar e o componente nunca mais
      // alinhava com a grade principal. Com SHIFT, só na horizontal ou vertical.
      const g = this._editorGroupDrag; const d = this._soUmEixo(this._pointer.x - g.inicio.x, this._pointer.y - g.inicio.y);
      const dx = this._snap(d.x) - g.feito.x; const dy = this._snap(d.y) - g.feito.y;
      if (dx || dy) {
        // Set novo a cada passo do arrasto (não entre passos): garante que
        // cada nó só leve o deslocamento uma vez POR PASSO, mesmo estando
        // referenciado por mais de uma peça selecionada (ver _shiftEditorPiece).
        const movedNodes = new Set();
        g.pieces.forEach((p) => this._shiftEditorPiece(p, dx, dy, movedNodes));
        g.feito.x += dx; g.feito.y += dy;
      }
      this._render();
      return;
    }

    if (this._moving) this._updateMoving();
    if (this._boxDrag) this._updateBoxDrag();
    if (this._ellipseDrag) this._updateEllipseDrag();
    if (this._lineDrag) this._updateLineDrag();
    if (this._followingContactBreak) {
      const { contact, index } = this._followingContactBreak;
      const point = contact.path[index];
      point.x = this._snap(this._pointer.x);
      point.y = this._snap(this._pointer.y);
    }

    this._render();
  }

  _onCanvasClick(e) {
    if (this._suppressNextClick) {
      this._suppressNextClick = false;
      return;
    }

    const { x, y } = this._canvasPoint(e);

    // Mesmo motivo do _onCanvasMouseDown: grava ANTES do clique poder
    // inserir/apagar uma peça (terminal, contato, fonte, texto, temporizador
    // ou borracha) — "box"/"line"/"ellipse"/"node"/"contactBreak" já foram
    // cobertos no mousedown (arrasto), então não precisam de novo aqui. Se
    // este "click" é só o fantasma de um arrasto que acabou de terminar
    // (ver _dragJustEnded, em _onCanvasMouseUp), NÃO grava de novo.
    const dragJustEnded = this._dragJustEnded;
    this._dragJustEnded = false;
    if (this.activePiece && !dragJustEnded) this._recordEditorUndo(this._activePieceLabel());

    if (this.activePiece === 'terminal') {
      this._handleTerminalClick(x, y);
    } else if (this.activePiece === 'contact') {
      this._handleContactClick(x, y);
    } else if (LIGACOES[this.activePiece]) {
      this._handleResistorClick(x, y);
    } else if (this.activePiece === 'diodo') {
      this._handleDiodoClick(x, y);
    } else if (this.activePiece === 'and' || this.activePiece === 'or' || this.activePiece === 'not') {
      this._handleGateClick(x, y);
    } else if (this.activePiece === 'source') {
      this._handleSourceClick(x, y);
    } else if (this.activePiece === 'name') {
      this._handleNameClick(x, y);
    } else if (this.activePiece === 'text') {
      this._handleTextClick(x, y);
    } else if (this.activePiece === 'timer') {
      this._handleTimerClick(x, y);
    } else if (this.activePiece === 'erase') {
      this._eraseAt(x, y);
    }
    // "box" é tratado inteiramente via mousedown/mousemove/mouseup (arrasto)

    this._render();
  }

  /**
   * Duplo-clique (com qualquer ferramenta ativa): na caixa de nome, abre a
   * edição do texto ali mesmo; num terminal, abre o menu para escolher o
   * "papel" dele (ex.: "common"/"na"/"nf"/"coilA"/"coilB" de um relé) — usado
   * pela lógica de simulação (ver kind/role em tools.js).
   */
  _onCanvasDoubleClick(e) {
    const { x, y } = this._canvasPoint(e);

    // Duplo-clique abre um diálogo (papel do terminal, editar contato, fonte,
    // temporizador...) cujo "Salvar" muda a peça de forma assíncrona (depois
    // do usuário preencher o formulário) — grava o instantâneo ANTES daqui,
    // já que não dá pra saber de antemão em qual desses diálogos vai cair.
    this._recordEditorUndo('Peça editada (duplo-clique)');

    if (this._hitTestNameBox(x, y)) {
      this._openNameInlineEdit();
      return;
    }

    const terminal = this._hitTestTerminal(x, y);
    if (terminal) {
      this._openTerminalRoleDialog(terminal);
      return;
    }

    const contact = this._hitTestContact(x, y);
    if (contact) {
      this._openContactDialog(contact);
      return;
    }

    const resistor = this._hitTestResistor(x, y);
    if (resistor) {
      this._openResistorDialog(resistor);
      return;
    }

    const diodo = this._hitTestDiode(x, y);
    if (diodo) {
      this._openDiodoDialog(diodo);
      return;
    }

    const gate = this._hitTestGate(x, y);
    if (gate) {
      this._openGateDialog(gate);
      return;
    }

    const fonte = this._hitTestSource(x, y);
    if (fonte) {
      if (this.activePiece !== 'source') this._openSourceDialog(fonte); // com a ferramenta Fonte, o próprio clique já abriu
      return;
    }

    // Caixa de texto: duplo-clique abre o formulário completo (conteúdo,
    // fonte, tamanho, negrito, itálico, alinhamento, cor — ver _openTextDialog).
    const text = this._hitTestText(x, y);
    if (text) {
      this._openTextDialog(text);
      return;
    }

    // Temporizador: duplo-clique define o tempo de ativação desta instância.
    const timer = this._hitTestTimer(x, y);
    if (timer) {
      this._openTimerPieceDialog(timer);
      return;
    }

    // Elementos de desenho (retângulo/reta/elipse): duplo-clique abre o
    // diálogo de cor do traço (ver _openDrawElementColorDialog) — só assim
    // dá para diferenciar visualmente, por exemplo, a haste "ligada" (verde)
    // da "desligada" (vermelha) de uma chave, sem precisar de drawScript.
    const line = this._hitTestLine(x, y);
    if (line) { this._openDrawElementColorDialog(line, 'Reta'); return; }
    const ellipse = this._hitTestEllipse(x, y);
    if (ellipse) { this._openDrawElementColorDialog(ellipse, 'Elipse'); return; }
    const box = this._hitTestBox(x, y);
    if (box) { this._openDrawElementColorDialog(box, 'Retângulo'); }
  }

  /**
   * Diálogo com TODAS as características de traço editáveis de um elemento
   * de desenho (retângulo/reta/elipse) — duplo-clique nele: cor e largura do
   * traço, tracejado (as três) e, quando o elemento suporta (retângulo e
   * elipse — uma reta não tem "dentro" para preencher), preenchimento e cor
   * de preenchimento.
   */
  async _openDrawElementColorDialog(el, label) {
    const supportsFill = label !== 'Reta';

    // <input type="color"> exige um hex de 6 dígitos; se a cor atual for
    // outra coisa (nome CSS, ou nenhuma ainda), começa num cinza neutro
    // (aproximadamente a cor padrão de sempre do componente).
    const currentHex = /^#[0-9a-fA-F]{6}$/.test(el.color || '') ? el.color : '#cccccc';
    const currentFillHex = /^#[0-9a-fA-F]{6}$/.test(el.fillColor || '') ? el.fillColor : '#cccccc';

    const fields = [
      { key: 'color', label: 'Cor do traço', type: 'color', value: currentHex },
      { key: 'useDefault', label: 'Usar cor padrão do componente (ignora a cor acima)', type: 'select', value: el.color ? 'no' : 'yes',
        options: [{ value: 'no', label: 'Não — usar a cor escolhida' }, { value: 'yes', label: 'Sim — voltar à cor padrão' }] },
      { key: 'strokeWidth', label: 'Largura do traço (px, vazio = padrão 1.5)', type: 'number', step: 'any', value: typeof el.strokeWidth === 'number' ? el.strokeWidth : '' },
      { key: 'dashed', label: 'Traço tracejado', type: 'select', value: el.dashed ? 'yes' : 'no',
        options: [{ value: 'no', label: 'Não — traço contínuo' }, { value: 'yes', label: 'Sim — tracejado' }] },
    ];
    if (supportsFill) {
      fields.push(
        { key: 'filled', label: 'Preencher', type: 'select', value: el.filled ? 'yes' : 'no',
          options: [{ value: 'no', label: 'Não — só o contorno' }, { value: 'yes', label: 'Sim — preencher' }] },
        { key: 'fillColor', label: 'Cor de preenchimento', type: 'color', value: currentFillHex },
      );
    } else {
      fields.push(
        { key: 'seta', label: 'Ponta de seta', type: 'select', value: el.arrowStyle === 'arrow' ? 'yes' : 'no', options: [{ value: 'no', label: 'Não' }, { value: 'yes', label: 'Sim — na segunda ponta' }] },
        { key: 'arrowSize', label: 'Tamanho da ponta', type: 'number', step: 'any', value: el.arrowSize || 12, disabledWhen: { key: 'seta', equals: 'no' } },
      );
      if (el.curva) fields.push({ key: 'curva', label: 'Curvatura', type: 'select', value: 'curva', options: [{ value: 'curva', label: 'Manter a curva' }, { value: 'reta', label: 'Endireitar' }] });
    }

    const result = await showFormDialog({
      title: `Características do traço (${label})`,
      fields,
      confirmLabel: 'Salvar',
    });
    if (!result) return; // cancelou/Escape: não muda nada

    el.color = result.useDefault === 'yes' ? null : (result.color || null);
    el.strokeWidth = Number.isFinite(result.strokeWidth) && result.strokeWidth > 0 ? result.strokeWidth : null;
    el.dashed = result.dashed === 'yes';
    if (supportsFill) {
      el.filled = result.filled === 'yes';
      el.fillColor = result.fillColor || null;
    } else {
      el.arrowStyle = result.seta === 'yes' ? 'arrow' : null;
      el.arrowSize = result.seta === 'yes' && result.arrowSize > 0 ? result.arrowSize : null;
      if (result.curva === 'reta') el.endireitar();
    }
    this._markDirty();
    this._render();
  }

  /** Diálogo para nomear um contato e ver quais terminais ele liga (duplo-clique num contato). */
  async _openContactDialog(contact) {
    const fromLabel = this._endpointLabel(contact.fromId);
    const toLabel = this._endpointLabel(contact.toId);
    const titleLabel = contact.name || `${fromLabel} — ${toLabel}`;

    const result = await showFormDialog({
      title: `Contato "${titleLabel}"`,
      preview: this._buildPreviewWithIcon({ kind: 'contact', piece: contact }),
      fields: [
        {
          key: 'name',
          label: 'Nome (opcional)',
          type: 'text',
          value: contact.name || '',
        },
        {
          type: 'static',
          label: 'Liga',
          value: `${fromLabel} — ${toLabel}`,
        },
      ],
      confirmLabel: 'Salvar',
    });
    if (!result) return;

    contact.name = (result.name || '').trim() || null;
    this._markDirty();
    this._render();
  }

  /** Diálogo para definir o "papel" de um terminal (usado pela lógica de componentes especiais). */
  async _openTerminalRoleDialog(terminal) {
    // Mostra o rótulo (role) já definido, se houver, em vez do id interno
    // (ex.: "t2") — o id sozinho não diz muito para quem está montando o
    // circuito; o rótulo é o que aparece em todo o resto (grade, fios etc.).
    const titleLabel = terminal.role || terminal.id;

    // Terminais aos quais este está ligado por um "contato" (peça interna do
    // componente, não um fio da grade principal) — informação só para
    // consulta, não editável aqui (ver campo "static" em dialog.js).
    const connectedLabels = this.contacts
      .filter((c) => c.fromId === terminal.id || c.toId === terminal.id)
      .map((c) => this._endpointLabel(c.fromId === terminal.id ? c.toId : c.fromId));

    // Campo livre — o papel é só um rótulo/chave (usado pelas regras de
    // lógica e pela exibição na grade/fios), não algo restrito a presets de
    // um componente específico como o relé. Cada componente novo define os
    // seus próprios papéis do zero.
    const result = await showFormDialog({
      title: `Papel do terminal "${titleLabel}"`,
      preview: this._buildPreviewWithIcon({ kind: 'terminal', piece: terminal }),
      fields: [
        {
          key: 'role',
          label: 'Papel (rótulo do terminal)',
          type: 'text',
          value: terminal.role || '',
          sugestoes: (TIPOS_DE_COMPONENTE.find((t) => t.kind === this.kind) || {}).papeis,
        },
        {
          type: 'static',
          label: 'Ligado a',
          value: connectedLabels.length ? connectedLabels.join(', ') : '(nenhum contato)',
        },
      ],
      confirmLabel: 'Salvar',
    });
    if (!result) return;

    const role = (result.role || '').trim();
    terminal.role = role || null;
    this._markDirty();
    this._render();
  }

  /** Abre um <input> flutuante sobre a caixa de nome, para editar o texto direto no canvas. */
  _openNameInlineEdit() {
    if (this._nameInlineInput || !this.namePos) return;

    const { width, height } = this._nameBoxSize();
    const rect = this.canvas.getBoundingClientRect();

    const input = document.createElement('input');
    input.type = 'text';
    input.value = this.nameInput.value;
    Object.assign(input.style, {
      position: 'fixed',
      left: `${rect.left + this.namePos.x * this._editorCamera.scale + this._editorCamera.x - width / 2}px`,
      top: `${rect.top + this.namePos.y * this._editorCamera.scale + this._editorCamera.y - height / 2}px`,
      width: `${width}px`,
      height: `${height}px`,
      font: '12px sans-serif',
      textAlign: 'center',
      background: '#1e1e1e',
      color: '#fff',
      border: '1.5px solid #e8a33d',
      borderRadius: '3px',
      padding: '0',
      boxSizing: 'border-box',
      zIndex: '10000',
    });

    const finish = (commit) => {
      if (!this._nameInlineInput) return;
      if (commit) {
        const value = (input.value || '').trim();
        this.nameInput.value = value || 'Componente';
        this._markDirty();
      }
      input.remove();
      this._nameInlineInput = null;
      this._render();
    };

    input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // não deixa o Esc do editor fechar o modal enquanto se edita o texto
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));

    document.body.appendChild(input);
    this._nameInlineInput = input;
    input.focus();
    input.select();
  }

  _onCanvasWheel(e) {
    if (this.activePiece === 'box') {
      e.preventDefault();
      if (this._selectedBox) {
        this._resizeSelectedBoxByWheel(e.deltaY);
      } else {
        this._resizeDefaultBoxByWheel(e.deltaY);
      }
      return;
    }
    if (this.activePiece === 'ellipse' && this._selectedEllipse) {
      e.preventDefault();
      this._resizeSelectedEllipseByWheel(e.deltaY);
      return;
    }

    // Zoom na grade do editor (roda do mouse) — só quando a roda não está
    // ocupada redimensionando uma caixa/elipse (ver acima). Mantém o ponto
    // do MUNDO sob o cursor fixo na tela (mesma técnica de zoom-no-cursor da
    // grade principal — ver Camera.zoomAt em engine.js), ajustando x/y da
    // câmera junto com "scale" em vez de só escalar em torno do canto.
    e.preventDefault();
    const cam = this._editorCamera;
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const worldXBefore = (sx - cam.x) / cam.scale;
    const worldYBefore = (sy - cam.y) / cam.scale;
    const zoomFactor = e.deltaY > 0 ? 1 / 1.1 : 1.1;
    const newScale = Math.min(4, Math.max(0.25, cam.scale * zoomFactor));
    cam.scale = newScale;
    cam.x = sx - worldXBefore * newScale;
    cam.y = sy - worldYBefore * newScale;
    this._render();
  }

  /**
   * Botão direito no canvas do editor: menu próprio (Copiar/Recortar/Colar/
   * Excluir), agindo sobre a peça sob o cursor (que vira a seleção, se ainda
   * não fizer parte da seleção múltipla atual) ou sobre a seleção múltipla
   * já existente. Mesma ideia do menu equivalente da grade principal (ver
   * engine.onContextMenu, main.js) — área de transferência PRÓPRIA do
   * editor (window._editorClipboard), separada da grade.
   */
  _onCanvasContextMenu(e) {
    const { x, y } = this._canvasPoint(e);
    const hit = this._hitTestAnySelectablePiece(x, y);

    if (hit && !this._editorSelection.has(hit)) {
      this._editorSelection.clear();
      this._editorSelection.add(hit);
      this._render();
    } else if (!hit && this._editorSelection.size === 0) {
      this._render();
    }

    const count = this._editorSelection.size;
    const hasClipboard = !!(window._editorClipboard && window._editorClipboard.length);

    showContextMenu(e.clientX, e.clientY, [
      {
        label: count > 1 ? `Copiar (${count})` : 'Copiar',
        disabled: count === 0,
        onClick: () => this._copyEditorSelection(false),
      },
      {
        label: count > 1 ? `Recortar (${count})` : 'Recortar',
        disabled: count === 0,
        onClick: () => this._copyEditorSelection(true),
      },
      {
        label: 'Colar',
        disabled: !hasClipboard,
        onClick: () => {
          const pasted = this._pasteEditorClipboard({ x, y });
          if (pasted.length) {
            this._editorSelection.clear();
            pasted.forEach((p) => this._editorSelection.add(p));
            this._render();
          }
        },
      },
      { separator: true },
      {
        label: count > 1 ? `Excluir (${count})` : 'Excluir',
        disabled: count === 0,
        onClick: () => this._deleteEditorSelection(),
      },
    ]);
  }

  // --- desenho ---

  /** Uma forma (retângulo, reta, elipse) ou texto do componente. Sem cor própria, usa a de sempre. */
  _desenharPeca(ctx, kind, p) {
    if (!p) return;
    ctx.save();
    if (kind === 'text') {
      ctx.font = this._textFontString(p); ctx.textAlign = p.align || 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = p.color || '#ccc'; ctx.fillText(p.text || '', p.x, p.y);
    } else {
      if (p.dashed) ctx.setLineDash([6, 4]);
      ctx.strokeStyle = p.color || '#ccc'; ctx.lineWidth = p.strokeWidth || 1.5; ctx.fillStyle = p.fillColor || 'rgba(204, 204, 204, 0.3)';
      ctx.beginPath();
      if (kind === 'box') ctx.rect(p.x, p.y, p.width, p.height);
      else if (kind === 'ellipse') ctx.ellipse(p.x + p.width / 2, p.y + p.height / 2, Math.max(0, p.width / 2), Math.max(0, p.height / 2), 0, 0, Math.PI * 2);
      else { ctx.moveTo(p.x1, p.y1); if (p.curva) ctx.bezierCurveTo(p.cx1, p.cy1, p.cx2, p.cy2, p.x2, p.y2); else ctx.lineTo(p.x2, p.y2); }
      if (p.filled && kind !== 'line') ctx.fill();
      ctx.stroke();
      if (kind === 'line' && p.arrowStyle === 'arrow') { // mesma ponta de seta da grade (drawComponentShape)
        const a = Math.atan2(p.y2 - p.y1, p.x2 - p.x1); const t = p.arrowSize || 12; ctx.setLineDash([]); ctx.translate(p.x2, p.y2); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-t, t * 0.55); ctx.lineTo(-t, -t * 0.55); ctx.closePath(); ctx.fillStyle = p.color || '#ccc'; ctx.fill();
      }
    }
    ctx.restore();
  }

  _render() {
    const ctx = this.ctx;
    const { width, height } = this.canvas;
    const cam = this._editorCamera;

    // Limpa em espaço de TELA (sem transformação) e só depois aplica o
    // pan/zoom da câmera — todo o resto deste método (e de _renderGhost/
    // _renderEditorSelection/etc., chamados por ele) desenha em coordenada
    // de MUNDO, igual ao _canvasPoint acima.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(cam.scale, 0, 0, cam.scale, cam.x, cam.y);

    // grade de pontos de referência — cobre toda a área do MUNDO visível
    // (não só 0..width/0..height de tela), alinhada num múltiplo fixo de
    // SNAP_STEP*2 para não "andar" ao arrastar a câmera com o botão do meio.
    ctx.fillStyle = '#3a3a3a';
    const dotStep = SNAP_STEP * 2;
    const worldLeft = -cam.x / cam.scale;
    const worldTop = -cam.y / cam.scale;
    const worldRight = (width - cam.x) / cam.scale;
    const worldBottom = (height - cam.y) / cam.scale;
    const startX = Math.floor(worldLeft / dotStep) * dotStep + SNAP_STEP;
    const startY = Math.floor(worldTop / dotStep) * dotStep + SNAP_STEP;
    for (let x = startX; x < worldRight; x += dotStep) {
      for (let y = startY; y < worldBottom; y += dotStep) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Os dois botõezinhos de olho (ce-vis-toggle-btn, na barra de peças)
    // ligam/desligam a exibição de cada grupo aqui no editor — só um filtro
    // visual (this._showCircuit/this._showDrawing, ver _buildDom), pensado
    // para reduzir a poluição visual quando o componente tem muitas
    // ligações e/ou desenhos/animações; não afeta o que é salvo nem o que
    // aparece na grade de simulação (essa sempre mostra tudo que deve).
    this._syncPieceCards();
    if (this._showDrawing) {
    // Formas, textos e código à mão na ordem dos cards — a mesma da grade. O
    // código roda pela MESMA função usada lá, com uma câmera identidade: aqui o
    // ctx já está transformado pela câmera do editor, e aplicá-la de novo fazia
    // o desenho andar num ritmo diferente dos terminais. Sem simulação
    // (state: {}), uma Lâmpada aparece apagada.
    const comCodigo = this._scriptBlocks.some((b) => b.kind === 'code' && (b.text || '').trim());
    const def = comCodigo ? this._instantaneo() : null; let erro = '';
    for (const b of this._scriptBlocks) {
      if (b.kind === 'code') {
        if (!(b.text || '').trim()) continue;
        b._alvo = Object.assign(b._alvo || {}, def, { drawScript: b.text }); // o mesmo objeto a cada quadro: guarda o código já compilado
        if (!drawComponentCustomScript(ctx, { x: 0, y: 0, scale: 1 }, b._alvo, CE_ORIGEM.x, CE_ORIGEM.y, { alpha: 1, ghost: false, state: {} })) erro = b._alvo._erroDoDesenho;
      } else if (b.kind === 'piece' && ComponentEditor._ehDesenho(b)) this._desenharPeca(ctx, b.pieceKind, this._findPiece(b.pieceKind, b.pieceId));
    }
    if (this._scriptPanelOpen) this._renderScriptError(erro ? `Erro no código de desenho: ${erro}` : '');
    if (this.activePiece === 'box') {
      this._renderBoxHandles();
      if (this._selectedBox) this._renderSelectedBoxOutline(this._selectedBox);
    }
    if (this._boxDrag && this._boxDrag.mode === 'create' && this._boxDrag.previewRect) {
      this._renderBoxCreatePreview(this._boxDrag.previewRect);
    }

    if (this.activePiece === 'ellipse') {
      this._renderEllipseHandles();
      if (this._selectedEllipse) this._renderSelectedBoxOutline(this._selectedEllipse);
    }
    if (this._ellipseDrag && this._ellipseDrag.mode === 'create' && this._ellipseDrag.previewRect) {
      this._renderBoxCreatePreview(this._ellipseDrag.previewRect);
    }

    if (this.activePiece === 'line') {
      this._renderLineHandles();
      if (this._selectedLine) {
        this._renderSelectedLineOutline(this._selectedLine);
        this._renderLineCurveHandles(this._selectedLine);
      }
    }
    if (this._lineDrag && this._lineDrag.mode === 'create' && this._lineDrag.previewLine) {
      const p = this._lineDrag.previewLine;
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#ccc';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(p.x1, p.y1);
      ctx.lineTo(p.x2, p.y2);
      ctx.stroke();
      ctx.restore();
    }
    } // fim if (this._showDrawing)

    if (this._showCircuit) {
    // contatos (traçado com quebras, se houver)
    for (const c of this.contacts) {
      const points = c.points(this.terminals, this.nodes);
      if (!points) continue;
      // se o que está selecionado é um NÓ (não só uma linha), todo contato
      // ligado a ele (qualquer um cujo fromId/toId seja o id do nó) é
      // destacado junto — foi o nó, compartilhado por todos eles, que foi
      // clicado/arrastado por último, não um ramo específico.
      const selected = this._selectedNodeObj
        ? (c.fromId === this._selectedNodeObj.id || c.toId === this._selectedNodeObj.id)
        : c === this._selectedContact;
      ctx.save();
      ctx.strokeStyle = selected ? '#ffffff' : '#8bc34a';
      ctx.lineWidth = selected ? 2.5 : 2;
      ctx.beginPath();
      points.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.stroke();
      ctx.restore();

      // As quebras NÃO ganham uma bolinha permanente — só o traçado (a linha
      // com as dobras) é desenhado. O ponto continua clicável/arrastável
      // (ver _hitTestAnyBreakpoint), só não tem marcador fixo; o cursor em
      // cima dele mostra um realce passageiro (ver _renderHoverHighlight,
      // kind 'break').
    }

    // Resistores (ver class ResistorPiece): traçado reto em zigue-zague,
    // cor âmbar — visualmente diferente do fio ideal (verde, reto) do
    // Contato, já que representam coisas eletricamente distintas.
    for (const r of this.resistorPieces) {
      const pts = r.points(this.terminals, this.nodes);
      if (!pts) continue;
      const selected = this._editorSelection && this._editorSelection.has(r);
      ctx.save();
      ctx.strokeStyle = selected ? '#ffffff' : '#e8a33d';
      ctx.lineWidth = selected ? 2.5 : 2;
      desenharLigacao(ctx, r.tipo, pts[0], pts[1], 26, 5);
      ctx.restore();
    }

    // Diodos (ver class DiodePiece): triângulo (do ânodo, p1, até a ponta)
    // + barra (perto do cátodo, p2) — mesma cor âmbar do Resistor, mesma
    // ideia de traçado (corpo curto no meio, "chumbo" reto nas pontas).
    for (const d of this.diodePieces) {
      const pts = d.points(this.terminals, this.nodes);
      if (!pts) continue;
      const selected = this._editorSelection && this._editorSelection.has(d);
      ctx.save();
      ctx.strokeStyle = selected ? '#ffffff' : '#e8a33d';
      ctx.lineWidth = selected ? 2.5 : 2;
      desenharLigacao(ctx, 'diodo', pts[0], pts[1], 16, 6);
      ctx.restore();
    }

    // Portas lógicas (ver class GatePiece): um traçado reto de cada entrada
    // até a saída (mesma cor âmbar do Resistor/Diodo) + uma caixinha com o
    // rótulo ("E"/"OU"/"NÃO") perto da saída, só para identificar o tipo
    // visualmente dentro do editor (o desenho de verdade do símbolo clássico
    // da porta é feito à parte, com Reta/Caixa/Elipse, como o zigue-zague do
    // Resistor/triângulo do Diodo nos componentes de fábrica).
    for (const g of this.gatePieces) {
      const pts = g.points(this.terminals, this.nodes);
      if (!pts) continue;
      const selected = this._editorSelection && this._editorSelection.has(g);
      const output = pts[pts.length - 1];
      ctx.save();
      ctx.strokeStyle = selected ? '#ffffff' : '#e8a33d';
      ctx.lineWidth = selected ? 2.5 : 2;
      for (let i = 0; i < pts.length - 1; i++) {
        ctx.beginPath();
        ctx.moveTo(pts[i].x, pts[i].y);
        ctx.lineTo(output.x, output.y);
        ctx.stroke();
      }
      const label = GATE_LABELS[g.type] || g.type;
      const midX = (pts[0].x + output.x) / 2;
      const midY = (pts[0].y + output.y) / 2;
      ctx.fillStyle = 'rgba(30, 30, 30, 0.9)';
      ctx.fillRect(midX - 12, midY - 9, 24, 18);
      ctx.strokeStyle = selected ? '#ffffff' : '#e8a33d';
      ctx.strokeRect(midX - 12, midY - 9, 24, 18);
      ctx.fillStyle = '#e8a33d';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, midX, midY + 1);
      ctx.restore();
    }

    // Nós (peças de amarração entre contatos): sempre uma bolinha VERDE
    // cheia e sempre visível — um nó é uma peça de verdade (foi criado
    // deliberadamente, fechando um novo contato nele — ver
    // _promoteBreakpointToNode), então continua com essa aparência mesmo que
    // depois fique com só 2 contatos ligados (ex.: depois de apagar um dos
    // fios com a borracha). Só a quebra comum (bend point dentro do path de
    // um único contato, nunca promovida) usa o visual discreto/cinza — ver
    // CONTACT_BREAK_COLOR, mais acima.
    const hoveredNode = (this.activePiece === 'contact' && !this._moving && !this._boxDrag)
      ? this._hitTestNode(this._pointer.x, this._pointer.y)
      : null;
    for (const n of this.nodes) {
      const isMoving = !!this._moving && this._moving.kind === 'node' && this._moving.node === n;
      // Também destaca o 1º clique de um Resistor em desenho, se caiu num nó
      // (em vez de um terminal) — ver _resistorStartId. Mesma ideia para
      // qualquer clique já dado de uma Porta lógica em desenho (this.
      // _gatePendingIds pode ter mais de um id pendente, ao contrário do
      // Resistor/Diodo).
      const highlighted = isMoving || n === this._selectedNodeObj || n === hoveredNode
        || n.id === this._resistorStartId || this._gatePendingIds.includes(n.id);
      ctx.save();
      ctx.beginPath();
      ctx.arc(n.x, n.y, NODE_RADIUS, 0, Math.PI * 2);
      // a própria bolinha fica branca quando em foco (selecionada, sendo
      // arrastada ou só com o cursor em cima) — não só o anel ao redor.
      ctx.fillStyle = highlighted ? '#ffffff' : '#8bc34a';
      ctx.fill();
      if (highlighted) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, NODE_RADIUS + 3, 0, Math.PI * 2);
        ctx.strokeStyle = isMoving ? '#e8a33d' : '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Temporizadores (só no editor — ver class TimerPiece; NÃO são desenhados
    // na grade de simulação, ver drawComponentShape em tools.js). Uma linha
    // pontilhada liga o ícone aos seus dois nós, só para deixar claro qual
    // par de nós pertence a qual temporizador (útil com vários no mesmo
    // componente).
    for (const timer of this.timers) {
      const nodeA = this.nodes.find((n) => n.id === timer.nodeAId);
      const nodeB = this.nodes.find((n) => n.id === timer.nodeBId);
      ctx.save();
      ctx.strokeStyle = '#4fc3f7';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      if (nodeA) { ctx.beginPath(); ctx.moveTo(timer.x, timer.y); ctx.lineTo(nodeA.x, nodeA.y); ctx.stroke(); }
      if (nodeB) { ctx.beginPath(); ctx.moveTo(timer.x, timer.y); ctx.lineTo(nodeB.x, nodeB.y); ctx.stroke(); }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(timer.x, timer.y, TIMER_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1e1e';
      ctx.fill();
      ctx.strokeStyle = '#4fc3f7';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // ponteiros (símbolo de relógio) — giram com timer.rotation (0/90/180/270°)
      ctx.beginPath();
      const handA = rotatePoint90(0, -(TIMER_RADIUS - 3), (timer.rotation || 0) / 90);
      const handB = rotatePoint90(TIMER_RADIUS - 4, 2, (timer.rotation || 0) / 90);
      ctx.moveTo(timer.x, timer.y);
      ctx.lineTo(timer.x + handA.x, timer.y + handA.y);
      ctx.moveTo(timer.x, timer.y);
      ctx.lineTo(timer.x + handB.x, timer.y + handB.y);
      ctx.stroke();
      ctx.restore();

      // tempo de ativação, como rótulo (mesmo estilo do papel do terminal)
      ctx.save();
      ctx.fillStyle = '#9c9cff';
      ctx.font = '9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${timer.activationMs}ms`, timer.x, timer.y - TIMER_RADIUS - 2);
      ctx.restore();
    }

    // terminais
    for (const t of this.terminals) {
      // Destaca também o 1º clique de um Resistor em desenho (ver
      // _resistorStartId/_handleResistorClick) — mesma cor branca do
      // Contato, senão o usuário não tem nenhuma pista de que o clique "pegou".
      const selected = t.id === this._contactStartId || t.id === this._resistorStartId || this._gatePendingIds.includes(t.id);
      const isMoving = !!this._moving && this._moving.kind === 'terminal' && this._moving.terminal === t;
      ctx.beginPath();
      ctx.arc(t.x, t.y, TERMINAL_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1e1e';
      ctx.fill();
      ctx.strokeStyle = isMoving ? '#e8a33d' : (selected ? '#ffffff' : '#4caf50');
      ctx.lineWidth = 2;
      ctx.stroke();

      // papel do terminal (ex.: "common", "coilA"), se definido — duplo-clique no terminal para editar
      if (t.role) {
        ctx.save();
        ctx.fillStyle = '#9c9cff';
        ctx.font = '9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(t.role, t.x, t.y - TERMINAL_RADIUS - 3);
        ctx.restore();
      }
    }

    // fontes de tensão — a linha pontilhada até os dois nós próprios (polo
    // +/-) segue o mesmo estilo do temporizador, para deixar claro qual par
    // de nós pertence a qual fonte (útil com mais de uma fonte).
    for (const s of this.sources) {
      const nodeA = this._ponto(s.nodeAId);
      const nodeB = this._ponto(s.nodeBId);
      ctx.save();
      ctx.strokeStyle = '#4fc3f7';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      if (nodeA) { ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(nodeA.x, nodeA.y); ctx.stroke(); }
      if (nodeB) { ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(nodeB.x, nodeB.y); ctx.stroke(); }
      ctx.restore();

      this._drawSourceGlyph(s.x, s.y, s.sourceType);

      // rótulos "+"/"−" sobre cada nó, para não depender de decorar qual é qual
      if (nodeA) {
        ctx.save();
        ctx.fillStyle = '#9c9cff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('+', nodeA.x, nodeA.y - NODE_RADIUS - 2);
        ctx.restore();
      }
      if (nodeB) {
        ctx.save();
        ctx.fillStyle = '#9c9cff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('−', nodeB.x, nodeB.y - NODE_RADIUS - 2);
        ctx.restore();
      }
    }
    } // fim if (this._showCircuit)

    // caixa de nome (posição/conteúdo do rótulo mostrado quando o componente é colocado na grade)
    if (this._showDrawing && this.namePos && this._nameInlineInput === null) {
      this._renderNameBox();
    }

    // realce (clareado) da peça existente sob o cursor
    if (this.activePiece !== 'erase') {
      const hovered = this._hoveredPiece();
      if (hovered) this._renderHoverHighlight(hovered);
    }

    this._renderEditorSelection();
    this._renderGhost();
    this._renderPartsList();
    // Mantém o botão "Cancelar" sempre fiel ao estado de verdade: os pontos
    // que chamam _recordEditorUndo (mousedown "guarda-chuva") gravam o
    // instantâneo ANTES de mover/inserir algo, então _syncCancelButton()
    // chamado só dali ficava um passo atrasado — um arrasto que termina
    // sem nenhuma ação nova depois não reativava a checagem, e o botão
    // ficava preso desativado mesmo com uma alteração de verdade pendente.
    // _render() roda a cada mudança visual (inclusive durante o próprio
    // arrasto), então chamar aqui garante que o botão reflita o estado
    // atual sempre, sem precisar caçar cada ponto de mouseup/drag-fim.
    this._syncCancelButton();

    // Mantém os flash cards de peça em dia (tasks #340/#343) enquanto a aba
    // Script estiver aberta: _render() já roda a cada mudança visual
    // (inclusive durante o próprio arrasto — ver comentário acima), então é
    // o lugar mais simples e confiável para isso, sem precisar caçar cada
    // um dos ~14 pontos de inserção/edição de peça espalhados pelo arquivo.
    // _syncPieceCards só mexe no ARRAY (nunca no DOM) e só retorna true
    // quando um card foi de fato adicionado/removido — só nesse caso vale a
    // pena recriar o DOM inteiro da aba (_renderScriptFlow); uma peça só
    // MUDANDO de posição/valor usa _updatePieceCardValues, que só troca o
    // texto do valor em cada card já existente, sem recriar nada (preserva
    // foco de texto e o arrasto em andamento, se houver um rolando).
    if (this._scriptPanelOpen) {
      this._syncPieceCards();
      if (this._cardsMudaram) {
        this._rebuildDrawScriptFromBlocks();
        this._renderScriptFlow();
      } else {
        this._updatePieceCardValues();
      }
    }
    this._syncKindControls();
    if (this._titleTextEl) {
      const titulo = `${this._editTarget ? 'Editar componente' : 'Criar componente'} — ${(this.nameInput.value || '').trim() || 'sem nome'}`;
      if (this._titleTextEl.textContent !== titulo) this._titleTextEl.textContent = titulo;
    }
  }

  /**
   * Realce da seleção múltipla (ferramenta "Selecionar" — ver
   * this._editorSelection) e do retângulo de seleção em desenho (ver
   * this._editorMarquee). Canvas do editor não tem câmera/zoom — x/y aqui
   * já são pixels de tela, sem precisar de nenhuma conversão.
   */
  _renderEditorSelection() {
    if (this._editorSelection.size > 0) {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      for (const piece of this._editorSelection) {
        const b = this._editorPieceBBox(piece);
        const pad = 3;
        ctx.strokeRect(b.minX - pad, b.minY - pad, (b.maxX - b.minX) + pad * 2, (b.maxY - b.minY) + pad * 2);
      }
      ctx.restore();
    }

    if (this._editorMarquee) {
      const m = this._editorMarquee;
      const x = Math.min(m.start.x, m.current.x);
      const y = Math.min(m.start.y, m.current.y);
      const w = Math.abs(m.start.x - m.current.x);
      const h = Math.abs(m.start.y - m.current.y);
      const ctx = this.ctx;
      ctx.save();
      ctx.fillStyle = 'rgba(232, 163, 61, 0.15)';
      ctx.strokeStyle = '#e8a33d';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
  }

  /**
   * Lista lateral com o que já foi inserido no componente (agrupado por tipo,
   * com a quantidade de cada um) — para o usuário sempre saber se uma peça
   * nova foi de fato adicionada, sem depender só de olhar o desenho (onde uma
   * peça sobreposta a outra pode passar despercebida).
   */
  _renderPartsList() {
    if (!this._partsListEl) return;

    const groups = [];

    // Resumo de quadros-chave de um elemento de desenho, somando as
    // animações que tiverem algum quadro nele (ex.: "[3 quadro(s) em 2
    // animação(ões)]") — el.keyframes agora é {animId: {quadro: snap}}.
    const keyframeSummary = (el) => {
      const perAnim = Object.values(el.keyframes || {});
      const animsWithFrames = perAnim.filter((frames) => Object.keys(frames).length > 0);
      if (animsWithFrames.length === 0) return '';
      const totalFrames = animsWithFrames.reduce((sum, frames) => sum + Object.keys(frames).length, 0);
      return ` [${totalFrames} quadro(s) em ${animsWithFrames.length} animação(ões)]`;
    };

    groups.push({
      title: 'Retângulos',
      count: this.boxes.length,
      items: this.boxes.map((b, i) => `Retângulo ${i + 1} (${b.width}×${b.height})${keyframeSummary(b)}`),
    });

    groups.push({
      title: 'Retas',
      count: this.lines.length,
      items: this.lines.map((l, i) => `Reta ${i + 1}${keyframeSummary(l)}`),
    });

    groups.push({
      title: 'Elipses',
      count: this.ellipses.length,
      items: this.ellipses.map((el, i) => `Elipse ${i + 1} (${el.width}×${el.height})${keyframeSummary(el)}`),
    });

    groups.push({
      title: 'Textos',
      count: this.texts.length,
      items: this.texts.map((t) => `"${t.text}"${t.bold ? ' negrito' : ''}${t.italic ? ' itálico' : ''}`),
    });

    groups.push({
      title: 'Temporizadores',
      count: this.timers.length,
      items: this.timers.map((t) => `${t.id} (${t.activationMs}ms)`),
    });

    groups.push({
      title: 'Terminais',
      count: this.terminals.length,
      items: this.terminals.map((t) => `${t.id}${t.role && t.role !== t.id ? ` — ${t.role}` : ''}`),
    });

    groups.push({
      title: 'Contatos',
      count: this.contacts.length,
      items: this.contacts.map((c) => {
        const fromLabel = this._endpointLabel(c.fromId);
        const toLabel = this._endpointLabel(c.toId);
        const breaks = c.path.length ? ` [${c.path.length} quebra${c.path.length > 1 ? 's' : ''}]` : '';
        const namePrefix = c.name ? `${c.name}: ` : '';
        return `${namePrefix}${fromLabel} — ${toLabel}${breaks}`;
      }),
    });

    groups.push({
      title: 'Nós',
      count: this.nodes.length,
      items: this.nodes.map((n) => {
        const linked = this._contactsConnectedToNode(n.id).map((c) => {
          const otherId = c.fromId === n.id ? c.toId : c.fromId;
          return this._endpointLabel(otherId);
        });
        return `${n.id}${linked.length ? ` (${linked.join(', ')})` : ''}`;
      }),
    });

    groups.push({
      title: 'Fontes',
      count: this.sources.length,
      items: this.sources.map((s, i) => `Fonte ${i + 1} (${s.voltage}V, ${ondaDaFonte(s)})`),
    });

    // Ligações com valor (resistor, capacitor, indutor, came), diodos e portas — não apareciam nesta lista.
    [['Resistores', 'resistor'], ['Capacitores', 'capacitor'], ['Indutores', 'indutor'], ['Cames', 'came']].forEach(([title, tipo]) => {
      const pecas = this.resistorPieces.filter((r) => r.tipo === tipo);
      if (pecas.length || tipo === 'resistor') groups.push({ title, count: pecas.length, items: pecas.map((r) => `${r.name ? `${r.name}: ` : ''}${this._pieceCardValueText('resistor', r)}`) });
    });
    groups.push({ title: 'Diodos', count: this.diodePieces.length, items: this.diodePieces.map((d) => `${d.name ? `${d.name}: ` : ''}${this._pieceCardValueText('diodo', d)}`) });
    if (this.gatePieces.length) groups.push({ title: 'Portas', count: this.gatePieces.length, items: this.gatePieces.map((g) => `${GATE_LABELS[g.type] || g.type}: ${this._pieceCardValueText('gate', g)}`) });

    groups.push({
      title: 'Nome',
      count: this.namePos ? 1 : 0,
      items: this.namePos ? [this.nameInput.value || 'Novo componente'] : [],
    });

    this._partsListEl.innerHTML = groups.map((g) => {
      const itemsHtml = g.items.length
        ? g.items.map((label) => `<div class="ce-parts-item">${this._escapeHtml(label)}</div>`).join('')
        : '<div class="ce-parts-item ce-parts-empty">nenhum</div>';
      return `
        <div class="ce-parts-group">
          <div class="ce-parts-group-title">${g.title} <span class="ce-parts-count">(${g.count})</span></div>
          ${itemsHtml}
        </div>
      `;
    }).join('');
  }

  /** Rótulo legível de um extremo de contato (id): papel do terminal, ou o próprio id (terminal sem papel, ou nó). */
  _endpointLabel(id) {
    const terminal = this.terminals.find((t) => t.id === id);
    if (terminal) return terminal.role || terminal.id;
    return id;
  }

  _escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
  }

  /**
   * Prévia mostrada nos diálogos abertos por duplo-clique (terminal, contato,
   * fonte, temporizador...): SÓ o símbolo da peça clicada ({ kind, piece }) —
   * nunca o componente inteiro, que mudaria de tamanho a cada peça nova (pedido
   * do usuário).
   */
  _buildPreviewWithIcon(highlight) {
    const wrap = document.createElement('div');
    wrap.className = 'ce-preview-wrap';
    const iconCanvas = this._buildPieceIconCanvas(highlight);
    if (iconCanvas) wrap.appendChild(iconCanvas);
    return wrap;
  }

  /**
   * Ícone de uma peça, num canvas fixo de 72×72: só ela e, quando fizer
   * sentido, os terminais/nós que liga entram no enquadramento.
   */
  _buildPieceIconCanvas(highlight) {
    const { kind, piece } = highlight || {};
    if (!piece) return null;

    const SIZE = 72;
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    canvas.className = 'ce-preview-icon-canvas';
    const ctx = canvas.getContext('2d');

    const findEndpoint = (id) => this.terminals.find((t) => t.id === id) || this.nodes.find((n) => n.id === id);

    // "Peças de ponto único" (terminal/fonte/porta): o símbolo é sempre o
    // MESMO desenho fixo, centrado no meio do canvas — não depende de onde
    // a peça está posicionada dentro do componente, nem de nenhum outro
    // ponto ao redor dela.
    if (kind === 'terminal') {
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE / 2, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1e1e';
      ctx.fill();
      ctx.strokeStyle = '#4caf50';
      ctx.lineWidth = 3;
      ctx.stroke();
      return canvas;
    }

    if (kind === 'source') {
      const x = SIZE / 2;
      const y = SIZE / 2;
      const r = 16;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1e1e';
      ctx.fill();
      ctx.strokeStyle = '#4fc3f7';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.strokeStyle = '#4fc3f7';
      ctx.lineWidth = 2;
      if (piece.sourceType === 'ac') {
        ctx.beginPath();
        ctx.moveTo(x - r * 0.6, y);
        ctx.quadraticCurveTo(x - r * 0.3, y - r * 0.7, x, y);
        ctx.quadraticCurveTo(x + r * 0.3, y + r * 0.7, x + r * 0.6, y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(x - r * 0.5, y); ctx.lineTo(x - r * 0.1, y);
        ctx.moveTo(x - r * 0.3, y - r * 0.2); ctx.lineTo(x - r * 0.3, y + r * 0.2);
        ctx.moveTo(x + r * 0.1, y); ctx.lineTo(x + r * 0.5, y);
        ctx.stroke();
      }
      return canvas;
    }

    if (kind === 'gate') {
      const x = SIZE / 2;
      const y = SIZE / 2;
      ctx.strokeStyle = '#ccc';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      if (piece.type === 'and') {
        ctx.beginPath();
        ctx.moveTo(x - 12, y - 14); ctx.lineTo(x - 3, y - 14);
        ctx.arc(x - 3, y, 14, -Math.PI / 2, Math.PI / 2);
        ctx.lineTo(x - 12, y + 14); ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - 20, y - 7); ctx.lineTo(x - 12, y - 7);
        ctx.moveTo(x - 20, y + 7); ctx.lineTo(x - 12, y + 7);
        ctx.moveTo(x + 11, y); ctx.lineTo(x + 20, y);
        ctx.stroke();
      } else if (piece.type === 'or') {
        ctx.beginPath();
        ctx.moveTo(x - 16, y - 14);
        ctx.quadraticCurveTo(x - 4, y - 14, x + 8, y);
        ctx.quadraticCurveTo(x - 4, y + 14, x - 16, y + 14);
        ctx.quadraticCurveTo(x - 7, y, x - 16, y - 14);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - 21, y - 7); ctx.lineTo(x - 13, y - 7);
        ctx.moveTo(x - 21, y + 7); ctx.lineTo(x - 13, y + 7);
        ctx.moveTo(x + 8, y); ctx.lineTo(x + 20, y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(x - 14, y - 14); ctx.lineTo(x - 14, y + 14); ctx.lineTo(x + 8, y); ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + 12.5, y, 4.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - 22, y); ctx.lineTo(x - 14, y);
        ctx.moveTo(x + 16.7, y); ctx.lineTo(x + 22, y);
        ctx.stroke();
      }
      return canvas;
    }

    // "Peças de dois pontos" (contato/resistor/diodo — ligam dois
    // terminais/nós) e o "Temporizador" (a peça em si + os dois nós que ela
    // liga, ver timer.nodeAId/nodeBId): junta só os pontos RELEVANTES A ESTA
    // peça, ignorando qualquer outra coisa no editor, e ajusta um zoom/
    // centralização que caiba exatamente esses pontos no canvas pequeno.
    let points = [];
    if (kind === 'timer') {
      points.push({ x: piece.x, y: piece.y });
      const a = this.nodes.find((n) => n.id === piece.nodeAId);
      const b = this.nodes.find((n) => n.id === piece.nodeBId);
      if (a) points.push({ x: a.x, y: a.y });
      if (b) points.push({ x: b.x, y: b.y });
    } else {
      // Contato/Resistor/Diodo (class Contact/ResistorPiece/DiodePiece) usam
      // "fromId"/"toId" (não "from"/"to" — esse é o nome só na versão
      // EXPORTADA/serializada, ver buildSessionData acima, diferente do
      // objeto "ao vivo" da peça usado aqui) — era exatamente esse o motivo
      // do resistor/diodo não aparecerem: procurava por um campo que não
      // existe nesta peça, achava "from"/"to" undefined, e caía direto no
      // "canvas vazio, sem erro" mais abaixo.
      const from = findEndpoint(piece.fromId);
      const to = findEndpoint(piece.toId);
      if (from) points.push({ x: from.x, y: from.y });
      if (to) points.push({ x: to.x, y: to.y });
    }
    if (points.length === 0) points = [{ x: 0, y: 0 }];

    const minX = Math.min(...points.map((p) => p.x));
    const maxX = Math.max(...points.map((p) => p.x));
    const minY = Math.min(...points.map((p) => p.y));
    const maxY = Math.max(...points.map((p) => p.y));
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const pad = 20; // folga pro símbolo (zigue-zague, relojinho, etc.) não ficar colado na borda
    const scale = Math.min((SIZE - pad * 2) / spanX, (SIZE - pad * 2) / spanY, 2.2);
    const ox = SIZE / 2 - ((minX + maxX) / 2) * scale;
    const oy = SIZE / 2 - ((minY + maxY) / 2) * scale;
    const toScreen = (wx, wy) => ({ x: wx * scale + ox, y: wy * scale + oy });

    if (kind === 'timer') {
      const p = toScreen(piece.x, piece.y);
      const a = this.nodes.find((n) => n.id === piece.nodeAId);
      const b = this.nodes.find((n) => n.id === piece.nodeBId);
      ctx.strokeStyle = '#4fc3f7';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      if (a) { const pa = toScreen(a.x, a.y); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(pa.x, pa.y); ctx.stroke(); }
      if (b) { const pb = toScreen(b.x, b.y); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(pb.x, pb.y); ctx.stroke(); }
      ctx.setLineDash([]);

      // Os dois nós — "círculos verdes" cheios, mesma cor de sempre (ver
      // NODE_RADIUS/renderização de nós em _render).
      [a, b].forEach((n) => {
        if (!n) return;
        const pn = toScreen(n.x, n.y);
        ctx.beginPath();
        ctx.arc(pn.x, pn.y, Math.max(4, NODE_RADIUS * scale * 0.6), 0, Math.PI * 2);
        ctx.fillStyle = '#8bc34a';
        ctx.fill();
      });

      // O relojinho — mesmo símbolo de sempre (círculo + 2 ponteiros).
      const r = Math.max(10, TIMER_RADIUS * scale * 0.7);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1e1e';
      ctx.fill();
      ctx.strokeStyle = '#4fc3f7';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      const handA = rotatePoint90(0, -(r - 3), (piece.rotation || 0) / 90);
      const handB = rotatePoint90(r - 4, 2, (piece.rotation || 0) / 90);
      ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + handA.x, p.y + handA.y);
      ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + handB.x, p.y + handB.y);
      ctx.stroke();
      return canvas;
    }

    const from = findEndpoint(piece.fromId);
    const to = findEndpoint(piece.toId);
    if (!from || !to) return canvas; // peça com ligação incompleta: canvas vazio, sem erro

    const p1 = toScreen(from.x, from.y);
    const p2 = toScreen(to.x, to.y);
    ctx.strokeStyle = kind === 'contact' ? '#8bc34a' : '#e8a33d';
    ctx.lineWidth = 2.2;
    if (kind === 'contact') {
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    } else if (kind === 'resistor') desenharLigacao(ctx, piece.tipo, p1, p2, 34, 6);
    else if (kind === 'diodo') desenharLigacao(ctx, 'diodo', p1, p2, 20, 8);

    return canvas;
  }

  /** Desenha o símbolo da fonte: círculo com "+ −" (DC) ou uma onda (AC). */
  _drawSourceGlyph(x, y, type) {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, SOURCE_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = '#1e1e1e';
    ctx.fill();
    ctx.strokeStyle = '#4fc3f7';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = '#4fc3f7';
    ctx.lineWidth = 1.5;
    if (type === 'ac') {
      ctx.beginPath();
      ctx.moveTo(x - SOURCE_RADIUS * 0.6, y);
      ctx.quadraticCurveTo(x - SOURCE_RADIUS * 0.3, y - SOURCE_RADIUS * 0.7, x, y);
      ctx.quadraticCurveTo(x + SOURCE_RADIUS * 0.3, y + SOURCE_RADIUS * 0.7, x + SOURCE_RADIUS * 0.6, y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(x - SOURCE_RADIUS * 0.5, y);
      ctx.lineTo(x - SOURCE_RADIUS * 0.1, y);
      ctx.moveTo(x - SOURCE_RADIUS * 0.3, y - SOURCE_RADIUS * 0.2);
      ctx.lineTo(x - SOURCE_RADIUS * 0.3, y + SOURCE_RADIUS * 0.2);
      ctx.moveTo(x + SOURCE_RADIUS * 0.1, y);
      ctx.lineTo(x + SOURCE_RADIUS * 0.5, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Desenha a caixa de nome: contorno tracejado + o texto atual centrado nela. */
  _renderNameBox() {
    const ctx = this.ctx;
    const { width, height, text } = this._nameBoxSize();
    const left = this.namePos.x - width / 2;
    const top = this.namePos.y - height / 2;

    ctx.save();
    ctx.strokeStyle = '#e8a33d';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(left, top, width, height);
    ctx.setLineDash([]);
    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#ccc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, this.namePos.x, this.namePos.y);
    ctx.restore();
  }

  _renderBoxHandles() {
    const ctx = this.ctx;
    const size = 6;
    ctx.fillStyle = '#e8a33d';
    for (const b of this.boxes) {
      const corners = [
        { x: b.x, y: b.y },
        { x: b.x + b.width, y: b.y },
        { x: b.x, y: b.y + b.height },
        { x: b.x + b.width, y: b.y + b.height },
      ];
      for (const c of corners) {
        ctx.fillRect(c.x - size / 2, c.y - size / 2, size, size);
      }
    }
  }

  _renderSelectedBoxOutline(box) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = '#e8a33d';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 3]);
    ctx.strokeRect(box.x - 2, box.y - 2, box.width + 4, box.height + 4);
    ctx.restore();
  }

  _renderBoxCreatePreview(rect) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = '#ccc';
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
  }

  /** Igual a _renderBoxHandles, para as elipses (mesmos cantos do retângulo delimitador). */
  _renderEllipseHandles() {
    const ctx = this.ctx;
    const size = 6;
    ctx.fillStyle = '#e8a33d';
    for (const el of this.ellipses) {
      const corners = [
        { x: el.x, y: el.y },
        { x: el.x + el.width, y: el.y },
        { x: el.x, y: el.y + el.height },
        { x: el.x + el.width, y: el.y + el.height },
      ];
      for (const c of corners) {
        ctx.fillRect(c.x - size / 2, c.y - size / 2, size, size);
      }
    }
  }

  /** Marcadores nas duas pontas de cada reta (para saber onde clicar/arrastar cada uma). */
  _renderLineHandles() {
    const ctx = this.ctx;
    const size = 6;
    ctx.fillStyle = '#e8a33d';
    for (const l of this.lines) {
      ctx.fillRect(l.x1 - size / 2, l.y1 - size / 2, size, size);
      ctx.fillRect(l.x2 - size / 2, l.y2 - size / 2, size, size);
    }
  }

  _renderSelectedLineOutline(line) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = '#e8a33d';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([6, 3]);
    ctx.beginPath();
    ctx.moveTo(line.x1, line.y1);
    ctx.bezierCurveTo(line.cx1, line.cy1, line.cx2, line.cy2, line.x2, line.y2);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Alças de controle da curva de Bézier (cx1/cy1, cx2/cy2 — ver class
   * DrawLine) da reta atualmente SELECIONADA — só dela: as demais mostram
   * apenas os quadradinhos de ponta de sempre (ver _renderLineHandles), sem
   * poluir a tela com alças de curva de TODAS as retas ao mesmo tempo. Uma
   * linha pontilhada de cada extremidade até a alça que a "puxa" (mesma
   * referência visual de renderBezierHandles, tools.js — a mesma técnica da
   * "Linha (curva)" da barra lateral da grade de simulação) ajuda a
   * entender qual alça controla qual lado da curva; a cor da bolinha
   * (âmbar) é diferente das pontas (também âmbar, mas quadradas) só para
   * dar uma pista visual a mais de "isto é outra coisa".
   */
  _renderLineCurveHandles(line) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(line.x1, line.y1); ctx.lineTo(line.cx1, line.cy1);
    ctx.moveTo(line.x2, line.y2); ctx.lineTo(line.cx2, line.cy2);
    ctx.stroke();
    ctx.setLineDash([]);

    const drawHandle = (x, y) => {
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#ffb74d';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };
    drawHandle(line.cx1, line.cy1);
    drawHandle(line.cx2, line.cy2);
    ctx.restore();
  }

  /**
   * 'c1' ou 'c2' se (x, y) estiver perto o bastante de uma das duas alças de
   * controle da curva desta reta, senão null — só chamado para a reta
   * atualmente SELECIONADA (as alças só existem/reagem nela, ver
   * _renderLineCurveHandles), mesmo raio de tolerância dos outros
   * marcadores de arrasto do editor (BOX_HANDLE_RADIUS).
   */
  _hitTestLineControlHandle(line, x, y) {
    if (Math.hypot(line.cx1 - x, line.cy1 - y) <= BOX_HANDLE_RADIUS) return 'c1';
    if (Math.hypot(line.cx2 - x, line.cy2 - y) <= BOX_HANDLE_RADIUS) return 'c2';
    return null;
  }

  _renderHoverHighlight(found) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;

    if (found.kind === 'terminal') {
      ctx.beginPath();
      ctx.arc(found.piece.x, found.piece.y, TERMINAL_RADIUS + 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (found.kind === 'contact') {
      const points = found.piece.points(this.terminals, this.nodes);
      if (points) {
        ctx.beginPath();
        points.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
        ctx.stroke();
      }
    } else if (found.kind === 'resistor') {
      const points = found.piece.points(this.terminals, this.nodes);
      if (points) {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        ctx.lineTo(points[1].x, points[1].y);
        ctx.stroke();
      }
    } else if (found.kind === 'diodo') {
      const points = found.piece.points(this.terminals, this.nodes);
      if (points) {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        ctx.lineTo(points[1].x, points[1].y);
        ctx.stroke();
      }
    } else if (found.kind === 'gate') {
      const points = found.piece.points(this.terminals, this.nodes);
      if (points) {
        const output = points[points.length - 1];
        for (let i = 0; i < points.length - 1; i++) {
          ctx.beginPath();
          ctx.moveTo(points[i].x, points[i].y);
          ctx.lineTo(output.x, output.y);
          ctx.stroke();
        }
      }
    } else if (found.kind === 'node') {
      // realça o nó em si (sem preencher de branco, só o anel) e TODOS os
      // contatos ligados a ele (qualquer um cujo fromId/toId seja este nó).
      const node = found.piece;
      ctx.beginPath();
      ctx.arc(node.x, node.y, NODE_RADIUS + 3, 0, Math.PI * 2);
      ctx.stroke();

      for (const c of this._contactsConnectedToNode(node.id)) {
        const pts = c.points(this.terminals, this.nodes);
        if (!pts) continue;
        ctx.beginPath();
        pts.forEach((pt, i) => { if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
        ctx.stroke();
      }
    } else if (found.kind === 'break') {
      // quebra simples (bend point não compartilhado): só realça o próprio ponto
      const { contact, index } = found.piece;
      const p = contact.path[index];
      if (p) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, CONTACT_BREAK_RADIUS + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (found.kind === 'source') {
      ctx.beginPath();
      ctx.arc(found.piece.x, found.piece.y, SOURCE_RADIUS + 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (found.kind === 'namebox') {
      const { width, height } = this._nameBoxSize();
      ctx.strokeRect(this.namePos.x - width / 2 - 2, this.namePos.y - height / 2 - 2, width + 4, height + 4);
    } else if (found.kind === 'box') {
      const b = found.piece;
      ctx.strokeRect(b.x - 2, b.y - 2, b.width + 4, b.height + 4);
    } else if (found.kind === 'ellipse') {
      const el = found.piece;
      ctx.beginPath();
      ctx.ellipse(el.x + el.width / 2, el.y + el.height / 2, el.width / 2 + 2, el.height / 2 + 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (found.kind === 'line') {
      this._renderLineHighlight(ctx, found.piece);
    } else if (found.kind === 'text') {
      const { left, top, width, height } = this._textBoxSize(found.piece);
      ctx.strokeRect(left - 2, top - 2, width + 4, height + 4);
    } else if (found.kind === 'timer') {
      ctx.beginPath();
      ctx.arc(found.piece.x, found.piece.y, TIMER_RADIUS + 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /** Todos os contatos ligados a um nó (qualquer um cujo fromId ou toId seja o id do nó). */
  _contactsConnectedToNode(nodeId) {
    return this.contacts.filter((c) => c.fromId === nodeId || c.toId === nodeId);
  }

  _renderGhost() {
    const ctx = this.ctx;
    const { x: px, y: py } = this._pointer;

    if (this.activePiece === 'terminal' && !this._moving) {
      const sx = this._snap(px);
      const sy = this._snap(py);
      const existing = this._hitTestTerminal(px, py) || this.terminals.find((t) => t.x === sx && t.y === sy);
      if (!existing) {
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(sx, sy, TERMINAL_RADIUS, 0, Math.PI * 2);
        ctx.strokeStyle = '#4caf50';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
        this._renderPointerLabel('Inserir', px, py);
      } else {
        this._renderPointerLabel('Mover', existing.x, existing.y);
      }
    } else if (this.activePiece === 'box' && !this._boxDrag) {
      const sx = this._snap(px);
      const sy = this._snap(py);
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = '#ccc';
      ctx.setLineDash([4, 3]);
      // Mostra o tamanho PADRÃO atual (this._boxDefaultWidth/Height), que é
      // o que vai ser inserido num clique simples — e que a roda do mouse
      // ajusta quando não há nenhuma caixa selecionada (ver _onCanvasWheel).
      ctx.strokeRect(sx - this._boxDefaultWidth / 2, sy - this._boxDefaultHeight / 2, this._boxDefaultWidth, this._boxDefaultHeight);
      ctx.restore();
    } else if (this.activePiece === 'contact' && (this._contactStartId || this._branchOrigin) && !this._moving) {
      const from = this._branchOrigin
        ? this._branchOrigin.contact.path[this._branchOrigin.index]
        : (this.terminals.find((t) => t.id === this._contactStartId) || this.nodes.find((n) => n.id === this._contactStartId));
      if (from) {
        const points = [from, ...this._contactPath, this._shift ? this._proximaDobra(px, py) : { x: px, y: py }];
        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = '#8bc34a';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        points.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
        ctx.stroke();
        ctx.restore();
        // Sem essa promoção ainda não ter sido "confirmada" (só acontece se
        // fechar num terminal/nó — ver _handleContactClick), o ponto de
        // origem (quebra pendente) continua um ponto comum, sem bolinha.
      }
    } else if (LIGACOES[this.activePiece] && this._resistorStartId) {
      // Mesma ideia do "elástico" do Contato acima, mas mais simples (sem
      // path de quebras) — sem isso, o 1º clique de um Resistor não dava
      // NENHUMA pista visual de que "pegou", parecendo que a ferramenta não
      // funcionava.
      const from = this.terminals.find((t) => t.id === this._resistorStartId)
        || this.nodes.find((n) => n.id === this._resistorStartId);
      if (from) {
        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = '#e8a33d';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.restore();
      }
    } else if (LIGACOES[this.activePiece] && !this._resistorStartId && !this._hitTestEndpoint(px, py)) {
      // Sem ligação pendente: um clique aqui coloca um resistor NOVO e
      // solto, com dois nós próprios (ver _handleResistorClick) — mostra
      // onde os dois nós e o corpo em zigue-zague vão cair, mesma ideia do
      // ghost de Temporizador/Fonte/Terminal logo abaixo/acima.
      const sx = this._snap(px);
      const sy = this._snap(py);
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#e8a33d';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(sx - 15, sy);
      ctx.lineTo(sx + 15, sy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(sx - 15, sy, NODE_RADIUS, 0, Math.PI * 2);
      ctx.arc(sx + 15, sy, NODE_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (this.activePiece === 'diodo' && this._diodeStartId) {
      // Mesma ideia do "elástico" do Resistor logo acima, sem path de quebras.
      const from = this.terminals.find((t) => t.id === this._diodeStartId)
        || this.nodes.find((n) => n.id === this._diodeStartId);
      if (from) {
        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = '#e8a33d';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.restore();
      }
    } else if (this.activePiece === 'diodo' && !this._diodeStartId && !this._hitTestEndpoint(px, py)) {
      // Sem ligação pendente: um clique aqui coloca um diodo NOVO e solto,
      // com dois nós próprios (ver _handleDiodoClick) — mostra onde os dois
      // nós e o símbolo (triângulo + barra) vão cair.
      const sx = this._snap(px);
      const sy = this._snap(py);
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#e8a33d';
      ctx.setLineDash([]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx - 15, sy);
      ctx.lineTo(sx - 6, sy);
      ctx.moveTo(sx - 6, sy - 6);
      ctx.lineTo(sx - 6, sy + 6);
      ctx.lineTo(sx + 6, sy);
      ctx.lineTo(sx - 6, sy - 6);
      ctx.moveTo(sx + 6, sy - 6);
      ctx.lineTo(sx + 6, sy + 6);
      ctx.moveTo(sx + 6, sy);
      ctx.lineTo(sx + 15, sy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(sx - 15, sy, NODE_RADIUS, 0, Math.PI * 2);
      ctx.arc(sx + 15, sy, NODE_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if ((this.activePiece === 'and' || this.activePiece === 'or' || this.activePiece === 'not') && this._gatePendingIds.length > 0) {
      // Mesma ideia do "elástico" do Resistor/Diodo: um traçado de CADA ponto
      // já clicado até o cursor, já que uma porta tem várias pontas
      // pendentes antes de fechar (entradas, depois a saída).
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = '#e8a33d';
      ctx.setLineDash([4, 3]);
      for (const id of this._gatePendingIds) {
        const from = this.terminals.find((t) => t.id === id) || this.nodes.find((n) => n.id === id);
        if (!from) continue;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(px, py);
        ctx.stroke();
      }
      ctx.restore();
    } else if ((this.activePiece === 'and' || this.activePiece === 'or' || this.activePiece === 'not') && this._gatePendingIds.length === 0 && !this._hitTestEndpoint(px, py)) {
      // Sem ligação pendente: um clique aqui coloca uma porta NOVA e solta,
      // com entradas empilhadas à esquerda e saída à direita (ver
      // _handleGateClick) — mostra onde os nós vão cair.
      const type = this.activePiece;
      const inputCount = GATE_INPUT_COUNTS[type] || 2;
      const sx = this._snap(px);
      const sy = this._snap(py);
      const spacing = 16;
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#e8a33d';
      ctx.setLineDash([4, 3]);
      for (let i = 0; i < inputCount; i++) {
        const ny = sy + (i - (inputCount - 1) / 2) * spacing;
        ctx.beginPath();
        ctx.moveTo(sx - 20, ny);
        ctx.lineTo(sx + 20, sy);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.beginPath();
      for (let i = 0; i < inputCount; i++) {
        const ny = sy + (i - (inputCount - 1) / 2) * spacing;
        ctx.arc(sx - 20, ny, NODE_RADIUS, 0, Math.PI * 2);
      }
      ctx.arc(sx + 20, sy, NODE_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (this.activePiece === 'timer' && !this._hitTestTimer(px, py)) {
      // Prévia de onde o temporizador (ícone + os dois nós próprios) vai
      // cair ao clicar aqui — ver _handleTimerClick. Antes não existia
      // NENHUMA pista visual, igual ao problema que o Resistor tinha.
      const sx = this._snap(px);
      const sy = this._snap(py);
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#4fc3f7';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - 15, sy);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 15, sy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(sx - 15, sy, NODE_RADIUS, 0, Math.PI * 2);
      ctx.arc(sx + 15, sy, NODE_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, TIMER_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      // ponteiros (símbolo de relógio), igual ao desenho definitivo
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx, sy - TIMER_RADIUS + 3);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + TIMER_RADIUS - 4, sy + 2);
      ctx.stroke();
      ctx.restore();
    } else if (this.activePiece === 'contact' && this._followingContactBreak) {
      // realça a quebra que ainda está seguindo o cursor, não fixada
      const { contact, index } = this._followingContactBreak;
      const p = contact.path[index];
      if (p) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, CONTACT_BREAK_RADIUS + 3, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    } else if (this.activePiece === 'contact' && this._selectedContact && !this._moving) {
      // contato selecionado, fora do modo de desenho: realça onde uma nova quebra entraria
      const insertion = this._findContactInsertionPoint(this._selectedContact, px, py);
      if (insertion) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(insertion.point.x, insertion.point.y, CONTACT_BREAK_RADIUS + 2, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    } else if (this.activePiece === 'source' && !this._hitTestSource(px, py)) {
      const sx = this._snap(px);
      const sy = this._snap(py);
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(sx, sy, SOURCE_RADIUS, 0, Math.PI * 2);
      ctx.strokeStyle = '#4fc3f7';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    } else if (this.activePiece === 'name' && !this._moving && !this._hitTestNameBox(px, py)) {
      const sx = this._snap(px);
      const sy = this._snap(py);
      const { width, height, text } = this._nameBoxSize();
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#e8a33d';
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(sx - width / 2, sy - height / 2, width, height);
      ctx.font = '12px sans-serif';
      ctx.fillStyle = '#ccc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, sx, sy);
      ctx.restore();
    } else if (this.activePiece === 'erase') {
      const found = this._findPieceAt(px, py);
      if (found) this._renderEraseHighlight(found);
    }
  }

  /** Rótulo curto ("Inserir"/"Mover") ao lado do cursor, com fundo para legibilidade. */
  _renderPointerLabel(text, x, y) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '11px sans-serif';
    const paddingX = 6;
    const paddingY = 3;
    const metrics = ctx.measureText(text);
    const boxWidth = metrics.width + paddingX * 2;
    const boxHeight = 16;
    const left = x + TERMINAL_RADIUS + 6;
    const top = y - boxHeight / 2 - TERMINAL_RADIUS - 4;
    ctx.fillStyle = 'rgba(30, 30, 30, 0.9)';
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 1;
    ctx.fillRect(left, top, boxWidth, boxHeight);
    ctx.strokeRect(left, top, boxWidth, boxHeight);
    ctx.fillStyle = '#eee';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, left + paddingX, top + boxHeight / 2);
    ctx.restore();
  }

  _renderEraseHighlight(found) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = '#e05252';
    ctx.lineWidth = 2.5;

    if (found.kind === 'terminal') {
      ctx.beginPath();
      ctx.arc(found.piece.x, found.piece.y, TERMINAL_RADIUS + 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (found.kind === 'node') {
      ctx.beginPath();
      ctx.arc(found.piece.x, found.piece.y, NODE_RADIUS + 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (found.kind === 'contact') {
      const points = found.piece.points(this.terminals, this.nodes);
      if (points) {
        ctx.beginPath();
        points.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
        ctx.stroke();
      }
    } else if (found.kind === 'resistor') {
      const points = found.piece.points(this.terminals, this.nodes);
      if (points) {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        ctx.lineTo(points[1].x, points[1].y);
        ctx.stroke();
      }
    } else if (found.kind === 'diodo') {
      const points = found.piece.points(this.terminals, this.nodes);
      if (points) {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        ctx.lineTo(points[1].x, points[1].y);
        ctx.stroke();
      }
    } else if (found.kind === 'gate') {
      const points = found.piece.points(this.terminals, this.nodes);
      if (points) {
        const output = points[points.length - 1];
        for (let i = 0; i < points.length - 1; i++) {
          ctx.beginPath();
          ctx.moveTo(points[i].x, points[i].y);
          ctx.lineTo(output.x, output.y);
          ctx.stroke();
        }
      }
    } else if (found.kind === 'source') {
      ctx.beginPath();
      ctx.arc(found.piece.x, found.piece.y, SOURCE_RADIUS + 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (found.kind === 'namebox') {
      const { width, height } = this._nameBoxSize();
      ctx.strokeRect(this.namePos.x - width / 2 - 2, this.namePos.y - height / 2 - 2, width + 4, height + 4);
    } else if (found.kind === 'box') {
      const b = found.piece;
      ctx.strokeRect(b.x - 2, b.y - 2, b.width + 4, b.height + 4);
    } else if (found.kind === 'ellipse') {
      const el = found.piece;
      ctx.beginPath();
      ctx.ellipse(el.x + el.width / 2, el.y + el.height / 2, el.width / 2 + 2, el.height / 2 + 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (found.kind === 'line') {
      this._renderLineHighlight(ctx, found.piece);
    } else if (found.kind === 'text') {
      const { left, top, width, height } = this._textBoxSize(found.piece);
      ctx.strokeRect(left - 2, top - 2, width + 4, height + 4);
    } else if (found.kind === 'timer') {
      ctx.beginPath();
      ctx.arc(found.piece.x, found.piece.y, TIMER_RADIUS + 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Inverso de _exportKeyframes: reconstrói o mapa de quadros-chave (agora
   * aninhado por animação: { animationId: { quadro: instantâneo } }) a
   * partir de uma definição carregada, deslocando por (+offsetX, +offsetY).
   * Também aceita o formato ANTIGO (uma linha do tempo só — raw era
   * { quadro: instantâneo } direto, sem o nível de animação): detecta isso
   * vendo se o primeiro valor já tem os campos de geometria (x/width/etc.)
   * direto, e migra para dentro de legacyAnimId (a 1ª animação).
   */
  _importKeyframes(raw, offsetX, offsetY, fields, legacyAnimId) {
    if (!raw) return {};
    const shiftSnap = (snap) => {
      const shifted = {};
      fields.forEach((f) => {
        const v = snap[f];
        if (typeof v !== 'number') return; // quadro que só mexe em parte dos campos: os outros ficam na forma de repouso
        if (f === 'x' || f === 'x1' || f === 'x2') shifted[f] = v + offsetX;
        else if (f === 'y' || f === 'y1' || f === 'y2') shifted[f] = v + offsetY;
        else shifted[f] = v;
      });
      return shifted;
    };

    const keys = Object.keys(raw);
    if (keys.length === 0) return {};
    const firstValue = raw[keys[0]];
    const isLegacyFlat = firstValue && typeof firstValue === 'object' && fields.some((f) => typeof firstValue[f] === 'number');

    if (isLegacyFlat) {
      const frames = {};
      keys.forEach((frameIdx) => { frames[frameIdx] = shiftSnap(raw[frameIdx]); });
      return { [legacyAnimId]: frames };
    }

    const out = {};
    keys.forEach((animId) => {
      const frames = {};
      Object.keys(raw[animId] || {}).forEach((frameIdx) => { frames[frameIdx] = shiftSnap(raw[animId][frameIdx]); });
      out[animId] = frames;
    });
    return out;
  }

  /**
   * Copia os quadros-chave de um elemento de desenho (formato aninhado por
   * animação — ver _importKeyframes), deslocando as coordenadas espaciais
   * por (-cx, -cy) (mesmo referencial dos demais campos exportados).
   */
  _exportKeyframes(el, cx, cy) {
    const fields = this._elementGeometryFields(el);
    const shiftSnap = (snap) => {
      const shifted = {};
      fields.forEach((f) => {
        const raw = snap[f];
        if (typeof raw !== 'number') return;
        if (f === 'x' || f === 'x1' || f === 'x2') shifted[f] = raw - cx;
        else if (f === 'y' || f === 'y1' || f === 'y2') shifted[f] = raw - cy;
        else shifted[f] = raw;
      });
      return shifted;
    };

    const out = {};
    Object.keys(el.keyframes || {}).forEach((animId) => {
      const frames = {};
      Object.keys(el.keyframes[animId] || {}).forEach((frameIdx) => { frames[frameIdx] = shiftSnap(el.keyframes[animId][frameIdx]); });
      out[animId] = frames;
    });
    return out;
  }

  /**
   * Monta a definição do componente. A origem (0,0) é a do editor (CE_ORIGEM) —
   * só um componente novo, feito só de peças, é centrado no meio delas: num já
   * existente, ou com código à mão (que desenha a partir do 0,0), mudar a origem
   * deslocava os terminais em relação ao desenho e aos fios da grade.
   * "instantaneo": para o Desfazer/Cancelar, tudo como está na tela.
   * Devolve null se não há nenhuma peça nem desenho.
   */
  _buildCenteredDefinition({ instantaneo = false } = {}) {
    this._syncPieceCards(); // a ordem dos cards é a de desenho: garante que toda peça já tem o seu
    const e = this._extensao(); const temCodigo = this._scriptBlocks.some((b) => b.kind === 'code' && (b.text || '').trim());
    if (!e && !temCodigo && !instantaneo) return null;
    const fixa = instantaneo || this._origemFixa || temCodigo || !e;
    // Arredonda o centro para a grade (SNAP_STEP): sem isso, quando a soma
    // min+max é um múltiplo ímpar de 10, o centro cai em ...5 e "desalinha"
    // todas as peças do componente em relação à grade principal ao inserir.
    const cx = fixa ? CE_ORIGEM.x : this._snap((e.minX + e.maxX) / 2);
    const cy = fixa ? CE_ORIGEM.y : this._snap((e.minY + e.maxY) / 2);
    const auto = this._tamanhoDasPecas({ x: cx, y: cy });
    const mais = (p) => (p.extras ? JSON.parse(JSON.stringify(p.extras)) : null); // o que o editor não conhece volta como veio
    // Quadro-chave gravado sem ninguém animar (toda peça desenhada ganha o do
    // quadro atual) não vai para o arquivo final: a peça contava como animada.
    const parada = (el) => el.repouso || el; // não a forma do quadro-chave que estiver selecionado
    const animado = (el) => {
      const campos = this._elementGeometryFields(el); const quadros = Object.values(el.keyframes || {}).flatMap((q) => Object.values(q || {})); const g = parada(el);
      return quadros.length > 0 && (instantaneo || quadros.some((q) => campos.some((f) => typeof q[f] === 'number' && Math.abs(q[f] - g[f]) > 0.001)));
    };
    const forma = (b) => ({
      ...mais(b),
      id: b.id, x: parada(b).x - cx, y: parada(b).y - cy, width: parada(b).width, height: parada(b).height,
      color: b.color || undefined,
      strokeWidth: typeof b.strokeWidth === 'number' ? b.strokeWidth : undefined,
      filled: b.filled ? true : undefined,
      fillColor: b.fillColor || undefined,
      dashed: b.dashed ? true : undefined,
      keyframes: animado(b) ? this._exportKeyframes(b, cx, cy) : undefined,
    });
    const reta = (l) => ({
      ...mais(l),
      id: l.id, x1: parada(l).x1 - cx, y1: parada(l).y1 - cy, x2: parada(l).x2 - cx, y2: parada(l).y2 - cy,
      // Pontos de controle só quando ela foi mesmo curvada: numa reta animada
      // eles ficavam parados enquanto as pontas andavam.
      ...(l.curva || l.emCurves || this.kind === 'bezier-line' ? { cx1: l.cx1 - cx, cy1: l.cy1 - cy, cx2: l.cx2 - cx, cy2: l.cy2 - cy } : null),
      color: l.color || undefined,
      strokeWidth: typeof l.strokeWidth === 'number' ? l.strokeWidth : undefined,
      dashed: l.dashed ? true : undefined,
      arrowStyle: l.arrowStyle || undefined,
      arrowSize: typeof l.arrowSize === 'number' ? l.arrowSize : undefined,
      keyframes: animado(l) ? this._exportKeyframes(l, cx, cy) : undefined,
    });
    // A "Linha (curva)" guarda as retas dela em "curves" (ver component-toolbar-linha.js).
    const emCurves = (l) => l.emCurves || this.kind === 'bezier-line';
    const ligacoes = (tipo) => {
      const { campo } = LIGACOES[tipo];
      return this.resistorPieces.filter((r) => r.tipo === tipo).map((r) => ({
        ...mais(r), id: r.id, a: r.refA || r.fromId, b: r.refB || r.toId, ...(tipo === 'came' ? { from: r.de, to: r.ate } : { [campo]: r.valor }), name: r.name || undefined,
      }));
    };
    const ouNada = (lista) => (lista.length ? lista : undefined);

    const def = {
      ...JSON.parse(JSON.stringify(this.extras || {})),
      id: this._currentComponentId || (instantaneo ? undefined : randomId()),
      name: (this.nameInput.value || 'Componente').trim() || 'Componente',
      width: Math.max(auto.w, this.tamanho.w || 0),
      height: Math.max(auto.h, this.tamanho.h || 0),
      boxes: this.boxes.map(forma),
      lines: this.lines.filter((l) => !emCurves(l)).map(reta),
      ellipses: this.ellipses.map(forma),
      curves: ouNada(this.lines.filter(emCurves).map(reta)),
      texts: this.texts.map((t) => ({
        ...mais(t),
        id: t.id, x: t.x - cx, y: t.y - cy, text: t.text || '',
        fontFamily: t.fontFamily && t.fontFamily !== 'sans-serif' ? t.fontFamily : undefined,
        fontSize: typeof t.fontSize === 'number' ? t.fontSize : undefined,
        bold: t.bold ? true : undefined,
        italic: t.italic ? true : undefined,
        align: t.align && t.align !== 'center' ? t.align : undefined,
        color: t.color || undefined,
      })),
      timers: this.timers.map((t) => ({
        id: t.id, x: t.x - cx, y: t.y - cy,
        activationMs: t.activationMs, nodeAId: t.nodeAId, nodeBId: t.nodeBId,
        rotation: t.rotation || 0,
      })),
      // Cada animação com sua própria linha do tempo/condição (ver
      // pickActiveAnimation em tools.js) — os quadros-chave de cada
      // elemento (acima) já vêm aninhados por id de animação.
      animations: this.animations.map((a) => ({
        id: a.id, name: a.name, startTime: a.startTime, endTime: a.endTime,
        frameCount: a.frameCount, loop: a.loop, when: a.when && a.when.length ? a.when : undefined,
        whenExpr: a.whenExpr || undefined,
      })),
      terminals: this.terminals.map((t) => ({ ...mais(t), id: t.id, x: t.x - cx, y: t.y - cy, role: t.role || undefined })),
      nodes: this.nodes.map((n) => ({ ...mais(n), id: n.id, x: n.x - cx, y: n.y - cy })),
      contacts: this.contacts.map((c) => ({
        ...mais(c),
        id: c.id,
        from: c.fromId,
        to: c.toId,
        path: c.path.length ? c.path.map((p) => ({ x: p.x - cx, y: p.y - cy })) : undefined,
        name: c.name || undefined,
      })),
      sources: this.sources.map((s) => ({
        ...mais(s), id: s.id, x: s.x - cx, y: s.y - cy, voltage: s.voltage, type: s.sourceType, nodeAId: s.nodeAId, nodeBId: s.nodeBId,
        wave: s.wave || undefined, freq: typeof s.freq === 'number' ? s.freq : undefined, offset: s.offset ? s.offset : undefined,
      })),
      namePosition: this.namePos ? { x: this.namePos.x - cx, y: this.namePos.y - cy } : undefined,
      kind: this.kind || undefined,
      workingVoltage: typeof this.workingVoltage === 'number' ? this.workingVoltage : undefined,
      activationMs: typeof this.activationMs === 'number' && this.activationMs > 0 ? this.activationMs : undefined,
      defaultOn: this.switchDefaultOn ? true : undefined,
      // As ligações internas são lidas daqui pelo motor de simulação. O id e o
      // nome vão junto (o motor os ignora) para o editor reabrir a mesma peça.
      resistors: ouNada(ligacoes('resistor')),
      capacitors: ouNada(ligacoes('capacitor')),
      inductors: ouNada(ligacoes('indutor')),
      cams: ouNada(ligacoes('came')),
      diodes: ouNada(this.diodePieces.map((d) => ({ // a: ânodo, b: cátodo
        ...mais(d), id: d.id, a: d.refA || d.fromId, b: d.refB || d.toId, dropVoltage: d.dropVoltage, ohms: d.ohms > 0 ? d.ohms : undefined, name: d.name || undefined,
      }))),
      gates: ouNada(this.gatePieces.map((g) => ({ ...mais(g), id: g.id, type: g.type, inputs: [...g.inputIds], output: g.outputId, name: g.name || undefined }))),
      logicRules: this.logicRules && this.logicRules.length ? JSON.parse(JSON.stringify(this.logicRules)) : undefined,
      logicScript: this.logicScript && this.logicScript.trim() ? this.logicScript : undefined,
    };

    // Ordem de desenho (task #342: "a ordem dos flash cards influencia na ordem
    // de desenho") — só o que tem desenho na grade entra; contato, resistor,
    // diodo, porta e temporizador são ligação interna. Com código e peças
    // juntos, cada bloco de código vai na posição dele. Se a ordem é a de sempre
    // (formas, textos, terminais, fontes) não precisa ser guardada.
    const juntos = temCodigo && !this.soCodigo;
    const desenhados = this._scriptBlocks.filter((b) => (b.kind === 'code' ? (instantaneo || juntos) && (instantaneo || (b.text || '').trim()) : b.kind === 'piece' && PIECE_DRAWABLE_KINDS.has(b.pieceKind)));
    const posicao = (b) => (b.kind === 'code' ? -1 : ['box', 'line', 'ellipse', 'text', 'terminal', 'source'].indexOf(b.pieceKind) * 1e4 + this[PIECE_KIND_ARRAYS[b.pieceKind]].findIndex((p) => p.id === b.pieceId));
    const padrao = !juntos && desenhados.every((b, i) => i === 0 || posicao(desenhados[i - 1]) <= posicao(b));
    if (instantaneo || !padrao) def.pieceOrder = desenhados.map((b) => (b.kind === 'code' ? { kind: 'code', text: b.text || '' } : { kind: b.pieceKind, id: b.pieceId }));
    if (temCodigo && this.soCodigo && !instantaneo) def.drawScript = this.drawScript;

    if (instantaneo) { def.__origemFixa = this._origemFixa; def.__soCodigo = this.soCodigo; def.__tamanho = { ...this.tamanho }; return def; }

    // Sem tamanho dado à mão: cobre também o que o código desenha, e nunca fica
    // com menos de 20 de lado (uma fileira de terminais dava altura 0, e o
    // componente não podia ser clicado na grade).
    const m = temCodigo && !(this.tamanho.w && this.tamanho.h) ? this._medirDesenho(def) : { w: 0, h: 0 };
    if (!this.tamanho.w) def.width = Math.max(20, def.width, m.w);
    if (!this.tamanho.h) def.height = Math.max(20, def.height, m.h);
    return def;
  }

  /** Largura e altura (múltiplos de 10, em volta da origem) do que o componente pinta na grade — só pintando dá para saber até onde vai um desenho feito por código. */
  _medirDesenho(def) {
    const L = 900; const cv = document.createElement('canvas'); cv.width = L; cv.height = L; const g = cv.getContext('2d', { willReadFrequently: true });
    drawComponentShape(g, { x: L / 2, y: L / 2, scale: 1 }, { ...def, _compiledDraw: null, _compiledDrawSource: null }, 0, 0, { alpha: 1, ghost: false, state: {}, hideTerminalLabels: true });
    const px = new Uint32Array(g.getImageData(0, 0, L, L).data.buffer); let mx = 0; let my = 0;
    for (let y = 0, i = 0; y < L; y++) for (let x = 0; x < L; x++, i++) if ((px[i] >>> 24) > 40) { const dx = Math.abs(x + 0.5 - L / 2); const dy = Math.abs(y + 0.5 - L / 2); if (dx > mx) mx = dx; if (dy > my) my = dy; }
    const arredonda = (v) => Math.ceil((2 * v - 1) / 10) * 10; return { w: Math.max(0, arredonda(mx)), h: Math.max(0, arredonda(my)) };
  }

  /**
   * Monta o arquivo de composição do componente e dispara o download (sem
   * servidor). O arquivo é um .js com o prefixo "component-toolbar-" no nome
   * (ex.: component-toolbar-rele.js), que se autorregistra em
   * window.BUNDLED_COMPONENTS ao ser incluído via <script> no index.html —
   * sem precisar de fetch nem de localStorage.
   */
  _download() {
    const definition = this._buildCenteredDefinition();
    if (!definition) {
      notificationCenter.notify('Adicione ao menos um terminal ou um desenho antes de baixar o componente.');
      return;
    }

    const filename = componentFilename(definition.name);
    const contents = buildComponentScriptFile(filename, definition);

    const blob = new Blob([contents], { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    this._downloaded = true;
    this._registry.set(definition.id, { name: definition.name, downloaded: true });
  }

  /** Botão "Pronto": envia a definição do componente para quem estiver escutando. */
  _finish() {
    const definition = this._buildCenteredDefinition();
    if (!definition) {
      notificationCenter.notify('Adicione ao menos um terminal ou um desenho antes de concluir o componente.');
      return;
    }

    const downloadedThisSession = this._downloaded;

    if (this._editTarget) {
      this._editTarget.onSave(definition);
    } else if (typeof this.onFinish === 'function') {
      this.onFinish(definition);
    }

    this._registry.set(definition.id, { name: definition.name, downloaded: downloadedThisSession });

    // Componente concluído: a sessão acabou de verdade — reseta para que o
    // próximo "Criar componente" comece do zero (com um id novo), em vez de
    // "resumir" um componente que já foi finalizado (ver open()/openForEdit()).
    this._editTarget = null;
    this._currentComponentId = null;
    this.clear();
    // Mesmo motivo do open()/openForEdit(): componente concluído não deixa
    // resquício de desfazer/refazer para o próximo, seja ele novo ou outra edição.
    this._undoManager.undoStack = [];
    this._undoManager.redoStack = [];
    this._syncUndoRedoButtons();
    this.close();
  }
}

/** Ação de menu (não é uma "ferramenta" de grade): abre o editor de componentes. */
function createComponentEditorAction(editor, getDefaultName) {
  return {
    id: 'create-component',
    label: 'Criar componente',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <rect x="6" y="6" width="12" height="12" rx="1" fill="none" stroke="#e8a33d" stroke-width="1.5"/>
        <line x1="12" y1="2" x2="12" y2="6" stroke="#e8a33d" stroke-width="1.5"/>
        <line x1="12" y1="18" x2="12" y2="22" stroke="#e8a33d" stroke-width="1.5"/>
        <line x1="9" y1="12" x2="15" y2="12" stroke="#e8a33d" stroke-width="1.5"/>
        <line x1="12" y1="9" x2="12" y2="15" stroke="#e8a33d" stroke-width="1.5"/>
      </svg>`,
    onInvoke: () => editor.open(typeof getDefaultName === 'function' ? getDefaultName() : undefined),
  };
}

/** Transforma um nome em algo seguro para usar em nome de arquivo/identificador (sem acentos, minúsculo, com hifens). */
function slugify(name) {
  const DIACRITICS_REGEX = new RegExp('[̀-ͯ]', 'g');
  const base = (name || 'componente')
    .normalize('NFD')
    .replace(DIACRITICS_REGEX, '') // remove acentos
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'componente';
}

/** Nome do arquivo .js de um componente, com o prefixo que o identifica como "arquivo de componente". */
function componentFilename(name) {
  return `component-toolbar-${slugify(name)}.js`;
}

/**
 * Gera o conteúdo do arquivo .js baixado: ao ser incluído via <script> no
 * index.html, ele mesmo se registra em window.BUNDLED_COMPONENTS.
 */
function buildComponentScriptFile(filename, definition) {
  return `/**
 * ${filename}
 * Componente "${definition.name}" — gerado pelo botão "Baixar componente".
 *
 * Para usar: salve este arquivo na pasta js/componentes/ e adicione, em
 * index.html (junto dos outros component-toolbar-*.js, antes de main.js), a
 * linha:
 *   <script src="js/componentes/${filename}"></script>
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push(${JSON.stringify({ ...definition, __sourceFile: filename }, null, 2)});
`;
}

/** Reconstrói uma definição de componente a partir de um objeto já carregado (arquivo .js ou .json antigo). */
/**
 * Diálogo de ajuda do campo "Quando" (condição de uma animação) — explica o
 * que o parser de expressões JS (js-expr-parser.js) aceita ali, com exemplos.
 * Só leitura (um botão "Fechar"), reaproveitando as mesmas classes CSS de
 * showChoiceDialog (dialog.js).
 */
function showAnimWhenHelpDialog() {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'choice-dialog-overlay';

    const panel = document.createElement('div');
    panel.className = 'choice-dialog-panel ce-when-help-panel';

    const titleEl = document.createElement('div');
    titleEl.className = 'choice-dialog-title';
    titleEl.textContent = 'Condição "Quando" — o que dá para escrever';
    panel.appendChild(titleEl);

    const body = document.createElement('div');
    body.className = 'ce-when-help-body';
    body.innerHTML = `
      <p>Escreva uma condição em JavaScript — um parser (js-expr-parser.js) traduz o que você escrever para o formato que o motor de simulação entende. Deixe vazio para "sempre" (serve de padrão/"senão").</p>

      <p><strong>Duas formas de referir um terminal ou estado — as duas funcionam igual:</strong></p>
      <ul>
        <li><code>coilA == 0</code> — o nome do terminal (ou "role") direto, sem aspas.</li>
        <li><code>voltage('coilA') == 0</code> — mesma coisa, por função (mesma função usada na aba Script do painel Lógica — ver lá). Útil se o nome tiver espaço ou outro caractere que não dá para escrever como identificador.</li>
      </ul>

      <p><strong>Funções disponíveis:</strong></p>
      <ul>
        <li><code>voltage('id_ou_role')</code> — lê a tensão atual desse terminal (número, em Volts). <code>terminal('id_ou_role')</code> é um sinônimo antigo, continua funcionando.</li>
        <li><code>state('chave')</code> — lê um valor de estado do próprio componente (ex.: "on" de uma chave clicável), em vez de uma tensão.</li>
      </ul>

      <p><strong>Comparações aceitas:</strong> <code>== === != !== &lt; &gt; &lt;= &gt;=</code></p>

      <p><strong>Combinando várias condições:</strong> use <code>&&</code> (E) entre elas — todas precisam bater — e <code>||</code> (OU) para aceitar qualquer uma de várias combinações (ex.: duas polaridades diferentes que significam a mesma coisa). <code>!</code> (negação) ainda não tem como virar uma condição aqui (dá erro se usado).</p>

      <p><strong>Exemplos:</strong></p>
      <ul>
        <li><code>coilA == 0 && coilB == 12</code></li>
        <li><code>voltage('coilA') == 0 && voltage('coilB') == 12</code> (mesma condição, por função)</li>
        <li><code>(coilA == 0 && coilB == 12) || (coilA == 12 && coilB == 0)</code> — bate com qualquer uma das duas polaridades</li>
        <li><code>state('on') == true</code></li>
      </ul>
    `;
    panel.appendChild(body);

    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'choice-dialog-buttons';

    function finish() {
      overlay.remove();
      document.removeEventListener('keydown', onKeyDown);
      resolve();
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') finish();
    }
    document.addEventListener('keydown', onKeyDown);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'choice-dialog-btn primary';
    closeBtn.textContent = 'Fechar';
    closeBtn.addEventListener('click', finish);
    buttonsEl.appendChild(closeBtn);

    panel.appendChild(buttonsEl);
    overlay.appendChild(panel);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) finish(); });
    document.body.appendChild(overlay);
  });
}

function buildDefinitionFromExportedData(data) {
  if (!data || typeof data !== 'object') return null;

  const boxes = Array.isArray(data.boxes) ? data.boxes : [];
  const lines = Array.isArray(data.lines) ? data.lines : [];
  const ellipses = Array.isArray(data.ellipses) ? data.ellipses : [];
  const texts = Array.isArray(data.texts) ? data.texts : [];
  const terminals = Array.isArray(data.terminals) ? data.terminals : [];
  const nodes = Array.isArray(data.nodes) ? data.nodes : [];
  const contacts = Array.isArray(data.contacts) ? data.contacts : [];
  const sources = Array.isArray(data.sources) ? data.sources : [];
  const timers = Array.isArray(data.timers) ? data.timers : [];
  // "curves" (usado pela "Linha (curva)", kind "bezier-line" — ver
  // component-toolbar-linha.js/effectiveBezierCurve, tools.js): precisa
  // entrar tanto na checagem abaixo (senão essa peça, que não tem NENHUMA
  // das outras — sem boxes/lines/terminais/etc., só uma curva — é tratada
  // como "vazia" e descartada, nunca chegando a se registrar) quanto na
  // reconstrução mais abaixo (senão os pontos de controle da curva de
  // FÁBRICA seriam perdidos, caindo sempre no valor padrão embutido no
  // código, em vez do salvo no arquivo).
  const curves = Array.isArray(data.curves) ? data.curves : [];
  // Ordem de desenho escolhida nos cards do editor, com os blocos de código à
  // mão no meio (v0.195: era perdida aqui, junto com os ids das formas).
  const ordem = Array.isArray(data.pieceOrder) ? data.pieceOrder.filter((e) => e && e.kind) : [];
  const temCodigo = (typeof data.drawScript === 'string' && !!data.drawScript.trim()) || ordem.some((e) => e.kind === 'code');
  if (boxes.length === 0 && lines.length === 0 && ellipses.length === 0 && texts.length === 0 && terminals.length === 0 && sources.length === 0 && timers.length === 0 && curves.length === 0 && !temCodigo) return null;
  const mais = (o, tipo) => camposExtras(o, CAMPOS_PECA[tipo]); // campos que não conhecemos passam como vieram

  // "animations" (formato novo, várias linhas do tempo independentes) tem
  // prioridade; sem isso, migra o formato antigo (uma linha do tempo só,
  // animStartTime/animEndTime/animFrameCount/animLoop soltos na raiz) para
  // UMA animação "Animação 1" sem condição — usado tanto pelo motor de
  // verdade (tools.js lê definition.animations) quanto, mais tarde, se o
  // componente for reaberto no editor (ver _animationsFromRawData, que
  // reconhece os dois formatos igual).
  const animations = Array.isArray(data.animations) && data.animations.length
    ? data.animations.map((a, i) => ({
        id: a.id || `anim${i + 1}`,
        name: a.name || `Animação ${i + 1}`,
        startTime: typeof a.startTime === 'number' ? a.startTime : 0,
        endTime: typeof a.endTime === 'number' ? a.endTime : 1,
        frameCount: typeof a.frameCount === 'number' ? a.frameCount : 16,
        loop: a.loop !== false,
        when: Array.isArray(a.when) ? a.when : undefined,
        whenExpr: typeof a.whenExpr === 'string' ? a.whenExpr : undefined,
      }))
    : [{
        id: 'anim1',
        name: 'Animação 1',
        startTime: typeof data.animStartTime === 'number' ? data.animStartTime : 0,
        endTime: typeof data.animEndTime === 'number' ? data.animEndTime : 1,
        frameCount: typeof data.animFrameCount === 'number' ? data.animFrameCount : 16,
        loop: data.animLoop !== false,
        when: undefined,
      }];
  const legacyAnimId = animations[0].id;

  // Migra keyframes no formato antigo ({quadro: instantâneo}, sem nível de
  // animação) para o novo ({animationId: {quadro: instantâneo}}) — detecta
  // pelo primeiro valor já ter os campos de geometria direto.
  const migrateKeyframes = (raw, fields) => {
    if (!raw) return undefined;
    const keys = Object.keys(raw);
    if (keys.length === 0) return undefined;
    const isLegacyFlat = fields.some((f) => typeof raw[keys[0]][f] === 'number');
    return isLegacyFlat ? { [legacyAnimId]: raw } : raw;
  };

  return {
    // Parâmetros do tipo (momentaryMs, turnsPerSecond, inertiaSeconds,
    // positions, hideRoles...) e qualquer outro campo — ver PARAMETROS.
    ...camposExtras(data, CAMPOS_DEFINICAO),
    // preserva o id do arquivo, se ele tiver um (ex.: já baixado por este app antes) —
    // assim dá para reconhecer o mesmo componente caso ele já esteja incluído
    // via <script>, evitando duplicar o botão.
    id: typeof data.id === 'string' && data.id ? data.id : randomId(),
    name: (data.name || 'Componente').toString(),
    width: typeof data.width === 'number' ? data.width : 0,
    height: typeof data.height === 'number' ? data.height : 0,
    pieceOrder: ordem.length ? ordem : undefined,
    boxes: boxes.map((b) => ({ ...mais(b, 'forma'), id: b.id, x: b.x, y: b.y, width: b.width, height: b.height, color: b.color || undefined, strokeWidth: typeof b.strokeWidth === 'number' ? b.strokeWidth : undefined, filled: b.filled ? true : undefined, fillColor: b.fillColor || undefined, dashed: b.dashed ? true : undefined, keyframes: migrateKeyframes(b.keyframes, ['x', 'y', 'width', 'height']) })),
    // "arrowStyle"/"arrowSize" preservados aqui (além dos campos "de reta"
    // de sempre): sem isso, a "Seta" (kind "arrow-shape" — ver
    // component-toolbar-seta.js) perdia esses dois campos toda vez que
    // window.BUNDLED_COMPONENTS passava por esta função (INCLUSIVE no
    // carregamento normal da página, via loadBundledComponents em main.js —
    // não só ao importar um arquivo externo), fazendo a peça de fábrica
    // (antes de qualquer arrasto/edição) desenhar sempre como reta simples,
    // nunca com a ponta de seta.
    // "cx1/cy1/cx2/cy2" (pontos de controle da curva de Bézier desta reta —
    // ver class DrawLine/defaultLineControlPoints, component-editor.js)
    // preservados aqui, mesmo esquema de arrowStyle/arrowSize logo abaixo:
    // sem isso, uma reta curvada perderia a curva toda vez que
    // window.BUNDLED_COMPONENTS passasse por esta função (inclusive no
    // carregamento normal da página), voltando a ser reta simples.
    lines: lines.map((l) => ({ ...mais(l, 'reta'), id: l.id, x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, cx1: typeof l.cx1 === 'number' ? l.cx1 : undefined, cy1: typeof l.cy1 === 'number' ? l.cy1 : undefined, cx2: typeof l.cx2 === 'number' ? l.cx2 : undefined, cy2: typeof l.cy2 === 'number' ? l.cy2 : undefined, color: l.color || undefined, strokeWidth: typeof l.strokeWidth === 'number' ? l.strokeWidth : undefined, dashed: l.dashed ? true : undefined, arrowStyle: l.arrowStyle || undefined, arrowSize: typeof l.arrowSize === 'number' ? l.arrowSize : undefined, keyframes: migrateKeyframes(l.keyframes, ['x1', 'y1', 'x2', 'y2']) })),
    ellipses: ellipses.map((el) => ({ ...mais(el, 'forma'), id: el.id, x: el.x, y: el.y, width: el.width, height: el.height, color: el.color || undefined, strokeWidth: typeof el.strokeWidth === 'number' ? el.strokeWidth : undefined, filled: el.filled ? true : undefined, fillColor: el.fillColor || undefined, dashed: el.dashed ? true : undefined, keyframes: migrateKeyframes(el.keyframes, ['x', 'y', 'width', 'height']) })),
    // "curves" (usado pela "Linha (curva)", kind "bezier-line" — ver
    // component-toolbar-linha.js): os 4 pontos de controle da curva de
    // FÁBRICA (2 extremidades + 2 alças), preservados do mesmo jeito que
    // "lines"/"ellipses" acima — sem isso, a peça recém-colocada (antes de
    // qualquer arrasto) sempre cairia no valor padrão embutido no código
    // (ver effectiveBezierCurve, tools.js), em vez do salvo aqui.
    curves: curves.map((c) => ({ id: c.id, x1: c.x1, y1: c.y1, cx1: c.cx1, cy1: c.cy1, cx2: c.cx2, cy2: c.cy2, x2: c.x2, y2: c.y2, color: c.color || undefined, strokeWidth: typeof c.strokeWidth === 'number' ? c.strokeWidth : undefined })),
    texts: texts.map((t) => ({ ...mais(t, 'texto'), id: t.id, x: t.x, y: t.y, text: typeof t.text === 'string' ? t.text : '', fontFamily: t.fontFamily || undefined, fontSize: typeof t.fontSize === 'number' ? t.fontSize : undefined, bold: t.bold ? true : undefined, italic: t.italic ? true : undefined, align: t.align || undefined, color: t.color || undefined })),
    timers: timers.map((t) => ({ id: t.id, x: t.x, y: t.y, activationMs: typeof t.activationMs === 'number' && t.activationMs > 0 ? t.activationMs : 150, nodeAId: t.nodeAId, nodeBId: t.nodeBId, rotation: typeof t.rotation === 'number' ? t.rotation : 0 })),
    animations,
    terminals: terminals.map((t) => ({ ...mais(t, 'terminal'), id: t.id, x: t.x, y: t.y, role: t.role || undefined })),
    nodes: nodes.map((n) => ({ ...mais(n, 'no'), id: n.id, x: n.x, y: n.y })),
    contacts: contacts.map((c) => ({
      ...mais(c, 'contato'),
      id: typeof c.id === 'string' && c.id ? c.id : undefined,
      from: c.from,
      to: c.to,
      path: Array.isArray(c.path) ? c.path.map((p) => ({ x: p.x, y: p.y })) : undefined,
      name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : undefined,
    })),
    // wave/freq/offset (v0.195): fonte com forma de onda (ver MotorCircuito._tensaoAgora, motor-simulacao.js).
    sources: sources.map((s) => ({ ...mais(s, 'fonte'), id: s.id, x: s.x, y: s.y, voltage: s.voltage, type: s.type, nodeAId: s.nodeAId, nodeBId: s.nodeBId, wave: s.wave || undefined, freq: typeof s.freq === 'number' ? s.freq : undefined, offset: typeof s.offset === 'number' ? s.offset : undefined })),
    namePosition: data.namePosition && typeof data.namePosition.x === 'number' && typeof data.namePosition.y === 'number'
      ? { x: data.namePosition.x, y: data.namePosition.y }
      : undefined,
    drawScript: typeof data.drawScript === 'string' && data.drawScript.trim() ? data.drawScript : undefined,
    kind: typeof data.kind === 'string' && data.kind.trim() ? data.kind.trim() : undefined,
    workingVoltage: typeof data.workingVoltage === 'number' ? data.workingVoltage : undefined,
    activationMs: typeof data.activationMs === 'number' && data.activationMs > 0 ? data.activationMs : undefined,
    defaultOn: data.defaultOn ? true : undefined,
    // Contatos de came ({ a, b, from, to }), capacitores ({ a, b, farads }) e
    // indutores ({ a, b, henrys }) — ver motor-simulacao.js.
    cams: Array.isArray(data.cams) && data.cams.length ? data.cams : undefined,
    capacitors: Array.isArray(data.capacitors) && data.capacitors.length ? data.capacitors : undefined,
    inductors: Array.isArray(data.inductors) && data.inductors.length ? data.inductors : undefined,
    resistorPieces: Array.isArray(data.resistorPieces) && data.resistorPieces.length ? data.resistorPieces : undefined,
    resistors: Array.isArray(data.resistors) && data.resistors.length ? data.resistors : undefined,
    diodePieces: Array.isArray(data.diodePieces) && data.diodePieces.length ? data.diodePieces : undefined,
    diodes: Array.isArray(data.diodes) && data.diodes.length ? data.diodes : undefined,
    gatePieces: Array.isArray(data.gatePieces) && data.gatePieces.length ? data.gatePieces : undefined,
    gates: Array.isArray(data.gates) && data.gates.length ? data.gates : undefined,
    logicRules: Array.isArray(data.logicRules) && data.logicRules.length ? data.logicRules : undefined,
    logicScript: typeof data.logicScript === 'string' && data.logicScript.trim() ? data.logicScript : undefined,
  };
}

/**
 * Ação de menu: abre o seletor de arquivos e carrega um componente (.js de
 * "Baixar componente", ou a definição dele em .json — ver lerArquivoDoApp,
 * soltar-arquivo.js, a mesma leitura de arrastar e soltar).
 */
function createLoadComponentAction(onLoaded) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.js,.json,text/javascript,application/javascript,application/json';
  input.style.display = 'none';
  document.body.appendChild(input);

  input.addEventListener('change', () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { tipo, data } = lerArquivoDoApp(reader.result, file.name);
        if (tipo !== 'componentes') throw new Error(`"${file.name}" não é um componente. Para abrir um projeto, use "Abrir sessão".`);
        data.forEach((definition) => onLoaded(definition, file.name));
      } catch (err) {
        notificationCenter.notify((err && err.message) || String(err));
      }
    };
    reader.readAsText(file);
  });

  return {
    id: 'load-component',
    label: 'Carregar componente',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <path d="M12 15V4" stroke="#e8a33d" stroke-width="1.5" fill="none" stroke-linecap="round"/>
        <path d="M7 9l5-5 5 5" stroke="#e8a33d" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" stroke="#e8a33d" stroke-width="1.5" fill="none" stroke-linecap="round"/>
      </svg>`,
    onInvoke: () => input.click(),
  };
}
