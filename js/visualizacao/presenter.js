/**
 * presenter.js
 *
 * "Apresentador do projeto": um modo de demonstração guiada, pedido pelo
 * usuário como "um filme (com ou sem interação)" que "dá exemplos fazendo
 * desenhos na grade e clicando em botões". Roda numa grade TOTALMENTE
 * ISOLADA (motor/câmera/lista de objetos próprios) — mesmo padrão de
 * isolamento já usado por openCompositeSubEditor (composite-component.js):
 * suspende o motor principal (outerEngine.suspend()), abre um overlay em
 * tela cheia com seu próprio <canvas> e seu próprio "new Engine(canvas)", e
 * ao encerrar simplesmente descarta esse motor e retoma o principal
 * (outerEngine.resume()) — o projeto de verdade do usuário nunca é tocado.
 *
 * Roteiro (ver _buildPresenterSteps): uma sequência de "passos", cada um com
 * uma legenda (texto explicativo) e uma ação opcional que mexe de verdade na
 * grade isolada (coloca um componente de fábrica, liga um fio, liga a
 * simulação, alterna uma chave, etc.) — usando as MESMAS classes/API do
 * projeto principal (CustomComponentObject, WireObject, CircuitSimulator),
 * então o que aparece na tela é uma simulação real, não uma animação
 * decorativa separada.
 *
 * Dois modos (ver openProjectPresentation(outerEngine, mode)):
 *   - "movie"       : avança sozinho a cada poucos segundos (com botão
 *                     Pausar/Continuar para interromper a qualquer momento).
 *   - "interactive" : começa pausado — só avança quando a pessoa clica em
 *                     "Próximo" (ou volta com "Anterior").
 * Em qualquer um dos dois, os botões Anterior/Próximo/Pausar-Continuar e
 * "Encerrar apresentação" continuam disponíveis o tempo todo.
 */

/**
 * Acha, pelo NOME (definition.name — o mesmo texto do botão na barra
 * lateral), a definição de fábrica pronta para uso, procurando no catálogo
 * global de componentes (ver componentCatalog, main.js — populado por
 * loadBundledComponents() a partir de window.BUNDLED_COMPONENTS). Resolvida
 * em tempo de CHAMADA (não no carregamento deste arquivo, carregado antes de
 * main.js), então o catálogo já está cheio quando isto de fato roda.
 */
function _presenterFindDefinition(name) {
  if (typeof componentCatalog === 'undefined' || !Array.isArray(componentCatalog)) return null;
  const lower = name.trim().toLowerCase();
  return componentCatalog.find((d) => d.name && d.name.trim().toLowerCase() === lower) || null;
}

/**
 * Acha o BOTÃO DE VERDADE da barra lateral correspondente a "key" (ver
 * openProjectPresentation/flashButton, mais abaixo) — "toolbarRef" é a
 * instância real de Toolbar (main.js), repassada pelo botão "Iniciar
 * apresentação" (settings.js). Duas formas de casar:
 *   1. "key" é o próprio id da ferramenta (ex.: 'wire', 'bus',
 *      'toggle-simulation' — ver toolbar.buttons, um Map id->botão) — casa
 *      direto, sem procurar nada.
 *   2. "key" é o NOME de um componente de fábrica (ex.: 'Fonte', 'Chave
 *      liga/desliga') — CustomComponentTool usa definition.id como id (não o
 *      nome), mas o rótulo do botão (".title", ver Toolbar._createButton)
 *      é sempre definition.name — procura por esse texto.
 * Devolve null se não achar (ex.: "Montar componente", que não é um botão da
 * barra, é um item do menu de botão direito — ver comentário grande mais
 * abaixo).
 */
function _findRealToolbarButton(toolbarRef, key) {
  if (!toolbarRef || !toolbarRef.buttons) return null;
  if (toolbarRef.buttons.has(key)) return toolbarRef.buttons.get(key);
  for (const btn of toolbarRef.buttons.values()) {
    if (btn.title === key) return btn;
  }
  return null;
}

/**
 * Executa "fn" com "recordUndoSnapshot" (main.js) temporariamente virado um
 * no-op — permite chamar funções de VERDADE do projeto (ex.:
 * buildCompositeComponent, composite-component.js) dentro da grade ISOLADA
 * da apresentação sem gravar nada no HISTÓRICO DE DESFAZER DO PROJETO REAL
 * do usuário (recordUndoSnapshot usa a variável global "undoManager", sem
 * saber/se importar com qual engine chamou — ver comentário grande em
 * _buildPresenterSteps, abaixo). Como o JavaScript do navegador é de uma
 * thread só e "fn" roda de forma síncrona, restaurar a função original no
 * "finally" garante que NENHUM outro código (fora desta chamada) jamais vê
 * o no-op — só o instante desta ação específica do roteiro.
 */
function _runWithUndoSuspended(fn) {
  if (typeof window === 'undefined' || typeof window.recordUndoSnapshot !== 'function') {
    fn();
    return;
  }
  const original = window.recordUndoSnapshot;
  window.recordUndoSnapshot = function presenterNoUndo() {};
  try {
    fn();
  } finally {
    window.recordUndoSnapshot = original;
  }
}

/**
 * Monta o roteiro da apresentação: um array de passos, na ordem em que são
 * exibidos. Cada passo é { caption, action?, isFinal?, simple? } — "action",
 * quando presente, é uma função sem argumentos que mexe em
 * "subEngine.objects" (fechada sobre "subEngine" e sobre "refs", este
 * último usado para as instâncias colocadas por passos anteriores serem
 * encontradas pelos seguintes). "simple: true" marca os passos que também
 * entram na abrangência "Simples" (ver appSettings.presentationScope,
 * settings.js) — os demais só aparecem na "Completa".
 *
 * "flashButton(key, cursorType?)", passado pela função que chama esta (ver
 * openProjectPresentation, abaixo), acende por um instante o BOTÃO DE
 * VERDADE correspondente na barra lateral de VERDADE (ver
 * _findRealToolbarButton, acima) e desliza o "cursor" fictício até ele (ver
 * moveCursorScreen/PP_CURSOR_ICONS, openProjectPresentation) — pedido do
 * usuário: antes, era uma réplica visual à parte; agora ilumina o próprio
 * botão que a pessoa clicaria fora da apresentação. A barra de verdade fica
 * TOTALMENTE CLICÁVEL durante a apresentação (pedido do usuário: "deixar
 * todos os botões ativos") — a janela de Configurações (settings.js) recomenda
 * começar sem nenhum projeto em andamento, para eliminar qualquer risco de
 * mexer nele sem querer enquanto a apresentação está aberta.
 *
 * As AÇÕES em si (colocar peça, ligar fio) continuam sendo feitas por código
 * direto (new CustomComponentObject/WireObject) em vez de chamar de verdade
 * CustomComponentTool.onClick/WireTool.onClick, já que essas ferramentas
 * reais chamam recordUndoSnapshot (main.js), que grava no HISTÓRICO DE
 * DESFAZER DO PROJETO REAL do usuário (variável global "undoManager", não
 * parametrizada por engine) — inaceitável numa grade isolada que não deveria
 * deixar nenhum rastro no projeto de verdade. Quando um passo PRECISA
 * chamar uma função real que grava undo por conta própria (ex.:
 * buildCompositeComponent, para o módulo "Montar Componente ao vivo" — ver
 * mais abaixo), usa _runWithUndoSuspended (acima) para neutralizar
 * temporariamente só aquela chamada, em vez de reescrever a função inteira
 * à mão aqui.
 */
function _buildPresenterSteps(subEngine, flashButton, moveCursorToWorld) {
  const refs = {};

  function place(name, x, y, buttonKey) {
    if (buttonKey) flashButton(buttonKey, 'click');
    const def = _presenterFindDefinition(name);
    if (!def) return null;
    if (typeof moveCursorToWorld === 'function') moveCursorToWorld(x, y, 'click');
    const obj = new CustomComponentObject(def, x, y);
    subEngine.objects.push(obj);
    return obj;
  }

  function wire(fromObj, fromRole, toObj, toRole) {
    if (!fromObj || !toObj) return null;
    flashButton('wire', 'drag');
    const fromT = fromObj.definition.terminals.find((t) => t.role === fromRole);
    const toT = toObj.definition.terminals.find((t) => t.role === toRole);
    if (!fromT || !toT) return null;
    if (typeof moveCursorToWorld === 'function') {
      moveCursorToWorld(fromObj.x + fromT.x, fromObj.y + fromT.y, 'drag');
    }
    // O mesmo roteador da grade principal (roteador.js): ângulos retos, sem passar por cima de componentes nem de outros fios.
    const w = new WireObject(fromObj, fromT.id, toObj, toT.id, []);
    subEngine.objects.push(w); new Roteador(subEngine).refazerFio(w);
    return w;
  }

  return [
    {
      simple: true,
      caption: 'Bem-vindo! Este é um tour pelos recursos do simulador. Vamos montar, ao vivo, alguns circuitos '
        + 'de exemplo — esta grade é só para demonstração, nada aqui afeta o seu projeto real.',
    },
    {
      simple: true,
      caption: 'Primeiro, uma fonte de energia: o botão "Fonte" da barra lateral.',
      action: () => { refs.fonte = place('Fonte', -220, 0, 'Fonte'); },
    },
    {
      simple: true,
      caption: 'Agora o botão "Chave liga/desliga".',
      action: () => { refs.chave = place('Chave liga/desliga', -60, 0, 'Chave liga/desliga'); },
    },
    {
      simple: true,
      caption: 'E o botão "Lâmpada", para receber a energia.',
      action: () => { refs.lampada = place('Lâmpada', 110, -10, 'Lâmpada'); },
    },
    {
      simple: true,
      caption: 'Ligando tudo com o botão "Fio" — do mesmo jeito que você faria clicando nos terminais azuis da grade.',
      action: () => {
        wire(refs.fonte, '+', refs.chave, 'a');
        wire(refs.chave, 'b', refs.lampada, 'a');
        wire(refs.lampada, 'b', refs.fonte, '−');
      },
    },
    {
      simple: true,
      caption: 'Ativando a simulação — o mesmo que o botão "Ativar animação" faz na barra de ferramentas.',
      // "toggle-simulation" é o ID de verdade desta ação (ver
      // createSimulationToggleAction, main.js) — usado aqui (em vez do
      // rótulo, mais longo) porque _findRealToolbarButton casa por ID
      // primeiro, sem precisar bater o texto inteiro do botão.
      action: () => { flashButton('toggle-simulation'); subEngine.simulationActive = true; },
    },
    {
      simple: true,
      caption: 'Ligando a chave: repare a lâmpada acendendo.',
      action: () => { if (refs.chave) refs.chave.logicState = { on: true }; },
    },
    {
      simple: true,
      caption: 'Desligando de novo — a lâmpada apaga.',
      action: () => { if (refs.chave) refs.chave.logicState = { on: false }; },
    },
    {
      caption: 'Agora um segundo circuito: o botão "Relé2 (ícone)" — um interruptor controlado por uma bobina, '
        + 'em vez de acionado à mão.',
      action: () => { refs.rele = place('Relé2 (ícone)', -60, 220, 'Relé2 (ícone)'); },
    },
    {
      caption: 'Mais uma "Fonte" e uma "Chave" para energizar a bobina do relé, e outra "Lâmpada" na saída dele.',
      action: () => {
        refs.fonte2 = place('Fonte', -220, 220, 'Fonte');
        refs.chave2 = place('Chave liga/desliga', -60, 320, 'Chave liga/desliga');
        refs.lampada2 = place('Lâmpada', 110, 210, 'Lâmpada');
      },
    },
    {
      caption: 'Ligando a bobina do relé (terminais "a"/"b") à chave, e a lâmpada ao contato "normalmente aberto" (na).',
      action: () => {
        wire(refs.fonte2, '+', refs.chave2, 'a');
        wire(refs.chave2, 'b', refs.rele, 'coilA');
        wire(refs.rele, 'coilB', refs.fonte2, '−');
        wire(refs.rele, 'common', refs.fonte2, '+');
        wire(refs.rele, 'na', refs.lampada2, 'a');
        wire(refs.lampada2, 'b', refs.fonte2, '−');
      },
    },
    {
      caption: 'Ligando a chave da bobina: o relé energiza, a haste muda de posição e a lâmpada do contato "na" acende.',
      action: () => { if (refs.chave2) refs.chave2.logicState = { on: true }; },
    },
    {
      caption: 'Além dos componentes elétricos, dá para anotar o projeto com os botões "Texto", "Seta", "Retângulo" e "Elipse".',
      action: () => {
        const textDef = _presenterFindDefinition('Texto');
        flashButton('Texto');
        if (textDef) {
          const obj = new CustomComponentObject(textDef, -40, 130);
          obj.textOverride = { text: 'Circuito 1: chave direta', fontSize: 14, color: '#ffeb3b', bold: true, italic: false, align: 'center' };
          subEngine.objects.push(obj);
        }
        const arrowDef = _presenterFindDefinition('Seta');
        flashButton('Seta');
        if (arrowDef) {
          const obj = new CustomComponentObject(arrowDef, -60, 170);
          obj.lineOverride = { arrowStyle: 'arrow', strokeWidth: 2, arrowSize: 8, length: 40 };
          subEngine.objects.push(obj);
        }
        const rectDef = _presenterFindDefinition('Retângulo');
        flashButton('Retângulo');
        if (rectDef) {
          const obj = new CustomComponentObject(rectDef, -140, 150);
          obj.rectOverride = { width: 220, height: 90, color: '#4fc3f7', strokeWidth: 2, filled: false };
          subEngine.objects.push(obj);
        }
        const ellipseDef = _presenterFindDefinition('Elipse');
        flashButton('Elipse');
        if (ellipseDef) {
          const obj = new CustomComponentObject(ellipseDef, 250, -10);
          obj.ellipseOverride = { width: 60, height: 40, color: '#e0a33d', strokeWidth: 2, filled: false };
          subEngine.objects.push(obj);
        }
      },
    },
    // ---- Módulo: "Montar Componente" (segundo editor) ao vivo — pedido do
    // usuário: mostrar de verdade a montagem de uma caixa, não só mencionar
    // o recurso. Não existe um BOTÃO de barra lateral para isto (é um item
    // do menu de botão direito, ver buildCompositeComponent/main.js), então
    // não há botão real pra destacar aqui — a legenda explica onde achar.
    // "buildCompositeComponent" grava undo por conta própria
    // (recordUndoSnapshot) — chamado dentro de _runWithUndoSuspended (acima)
    // pra não deixar rastro no histórico de desfazer do projeto REAL do
    // usuário, mesmo operando só na grade isolada da apresentação.
    {
      caption: 'O segundo circuito inteiro (relé + fonte + chave + lâmpada) pode virar uma CAIXA reutilizável, com '
        + 'seus próprios terminais — clique com o botão direito numa seleção múltipla e escolha "Montar componente".',
      action: () => {
        _runWithUndoSuspended(() => {
          const selection = [refs.rele, refs.fonte2, refs.chave2, refs.lampada2].filter(Boolean);
          if (selection.length > 0 && typeof buildCompositeComponent === 'function') {
            refs.composite = buildCompositeComponent(subEngine, selection);
          }
        });
      },
    },
    {
      caption: 'Um duplo-clique nessa caixa (ou "Editar componente montado") abre o SEGUNDO EDITOR — uma grade à '
        + 'parte, só com essas peças, pra reorganizar terminais expostos, redimensionar a caixa, e mais. Abrindo agora, '
        + 'ao vivo (fecha sozinho em alguns segundos):',
      action: () => {
        if (refs.composite && typeof openCompositeSubEditor === 'function') {
          openCompositeSubEditor(refs.composite, subEngine);
          // Fecha sozinho depois de um tempo — dá pra ver o segundo editor
          // de verdade abrindo/funcionando sem depender de alguém clicar
          // "Concluir" a tempo de a apresentação (modo "Filme automático")
          // continuar sozinha para o próximo passo.
          setTimeout(() => {
            const btn = document.querySelector('.cse-close-btn');
            if (btn) btn.click();
          }, 3500);
        }
      },
    },
    {
      caption: '"Barramento" (botão na barra lateral) faz o oposto pelos FIOS: agrupa vários já ligados num traço '
        + 'grosso só, mais organizado que várias linhas soltas lado a lado.',
      action: () => { flashButton('bus', 'drag'); },
    },
    // ---- Módulo: ferramentas de seleção/edição/catálogo — pedido do
    // usuário: cobrir "cada botão" da barra, não só os de colocar peça/fio.
    // Só destaca o botão real (ver flashButton) — não há necessidade de uma
    // ação de verdade na grade isolada para estas (Selecionar/Mover/Lupa só
    // fazem sentido com o usuário interagindo, não sozinhas num roteiro).
    {
      caption: 'A ferramenta "Selecionar" marca um ou mais componentes de uma vez (útil antes de "Montar componente" '
        + 'ou apagar em lote); "Mover componente" arrasta qualquer peça já colocada sem trocar de ferramenta toda hora.',
      action: () => { flashButton('select-component'); flashButton('move-component'); },
    },
    {
      caption: 'A "Lupa" espia o conteúdo de uma caixa "Montar componente" colapsada, passando o cursor por cima, sem '
        + 'precisar abrir o segundo editor.',
      action: () => { flashButton('magnifier'); },
    },
    {
      caption: 'O botão "Componentes" abre o catálogo completo — dá para desabilitar temporariamente os que você não '
        + 'usa (some da barra lateral, sem apagar nada) e reabilitar depois.',
      action: () => { flashButton('component-catalog-action'); },
    },
    {
      caption: 'E "Criar componente" abre o EDITOR DE COMPONENTES — onde você desenha, do zero, qualquer peça nova '
        + '(retângulos/retas/elipses, terminais, lógica própria, script de desenho), como as que acabamos de usar aqui.',
      action: () => { flashButton('create-component'); },
    },
    {
      simple: true,
      caption: 'Isso foi só uma amostra! Explore a barra lateral e as Configurações — inclusive várias opções de '
        + 'desempenho para cenas com muitos componentes. Fim da apresentação.',
      isFinal: true,
    },
  ];
}

/**
 * Abre a apresentação do projeto em tela cheia. "opts": { mode, scope,
 * slideSeconds, toolbar, showCursor, allowInteraction } (ver settings.js,
 * botão "Iniciar apresentação"):
 *   - mode: 'movie' (avança sozinho, com Pausar) ou 'interactive' (começa
 *     pausado, só avança por clique).
 *   - scope: 'completa' (todos os passos) ou 'simples' (só os marcados
 *     "simple: true" em _buildPresenterSteps — um roteiro mais curto).
 *   - slideSeconds: quantos segundos cada passo fica na tela antes de
 *     avançar sozinho no modo "movie" (dá tempo de ler a legenda).
 *   - toolbar: a instância REAL de Toolbar (main.js) — usada por
 *     flashButton (ver _findRealToolbarButton, acima) para destacar o botão
 *     de verdade da barra lateral, em vez de uma réplica cosmética à parte
 *     (pedido do usuário). Opcional: sem ela, flashButton simplesmente não
 *     encontra nenhum botão e não faz nada (a legenda de texto continua
 *     funcionando normalmente).
 *   - showCursor (padrão true): pedido do usuário — opcional. Desligado,
 *     nenhum "cursor" fictício é criado nem movido (flashButton continua
 *     destacando o botão real normalmente, só sem o ícone deslizante).
 *   - allowInteraction (padrão false): pedido do usuário — "interagir com a
 *     apresentação (mexer no circuito e fazer um novo ali mesmo)". Ligado,
 *     a barra lateral de verdade passa a controlar a grade ISOLADA da
 *     apresentação (toolbarRef.engine trocado por subEngine, ver mais
 *     abaixo) em vez do projeto real (que continua suspenso e intocado) —
 *     dá pra usar QUALQUER ferramenta normalmente (Fio, componentes,
 *     Selecionar, Barramento, Montar componente...) dentro da grade de
 *     demonstração. O histórico de desfazer do projeto REAL fica suspenso
 *     (mesmo mecanismo de _runWithUndoSuspended, acima, só que durante toda
 *     a apresentação, não uma chamada só) — nenhuma ação real de ferramenta
 *     (que sempre chama recordUndoSnapshot) deixa rastro no projeto de
 *     verdade, mesmo mexendo só na grade isolada.
 * Aceita também só uma string (mode) por compatibilidade, com scope
 * 'completa' e slideSeconds 4.5 como padrão.
 */
function openProjectPresentation(outerEngine, opts) {
  const options = typeof opts === 'string' ? { mode: opts } : (opts || {});
  const mode = options.mode || 'movie';
  const scope = options.scope === 'simples' ? 'simples' : 'completa';
  const showCursor = options.showCursor !== false;
  const allowInteraction = !!options.allowInteraction;
  const slideMs = Math.max(1000, (typeof options.slideSeconds === 'number' && options.slideSeconds > 0
    ? options.slideSeconds : 4.5) * 1000);
  const toolbarRef = options.toolbar || null;

  outerEngine.suspend();

  // Enquanto a apresentação está aberta, a barra lateral de VERDADE fica
  // visível POR CIMA do overlay (z-index maior — ver style.css, ".pp-overlay"
  // normalmente cobriria tudo, inclusive a barra) — dá pra VER qual botão se
  // destaca (flashButton, abaixo) e também clicar nela normalmente: pedido
  // do usuário para deixar TODOS os botões reais ativos durante (ou pelo
  // menos depois d)a apresentação, em vez de travados com "pointer-events:
  // none" como antes. O motor REAL (outerEngine) continua suspenso
  // (outerEngine.suspend(), acima) enquanto isso — clicar num botão que
  // muda algo nele (ex.: "Ativar animação") só troca um estado que passa a
  // valer quando a apresentação fechar e o motor for retomado (resume());
  // nada é desenhado/perdido na hora. Ainda assim, para eliminar qualquer
  // risco de mexer sem querer num projeto em andamento, a janela de
  // Configurações (settings.js) agora recomenda começar a apresentação sem
  // nenhum projeto sendo editado.
  let toolbarPrevZIndex = null;
  if (toolbarRef && toolbarRef.root) {
    toolbarPrevZIndex = toolbarRef.root.style.zIndex;
    toolbarRef.root.style.zIndex = '2001';
  }

  // "allowInteraction" (pedido do usuário: "interagir com a apresentação,
  // mexer no circuito e fazer um novo ali mesmo"): a barra lateral
  // (toolbarRef) despacha toda ação de ferramenta através de
  // "this.engine" (ver toolbar.js — lido de novo a cada clique/colocação,
  // nunca guardado numa cópia), então trocar essa referência para a grade
  // ISOLADA (subEngine, criado mais abaixo) redireciona QUALQUER ferramenta
  // real (Fio, componentes, Selecionar, Barramento, Montar componente...)
  // para lá, sem tocar no projeto de verdade (outerEngine, já suspenso
  // acima). A troca de verdade só acontece mais abaixo, logo após
  // "subEngine" existir; aqui só guardamos a referência original para
  // restaurar em finish(). Da mesma forma, o histórico de desfazer real
  // (window.recordUndoSnapshot, main.js) fica neutralizado durante TODA a
  // apresentação — não só dentro de uma chamada só, como _runWithUndoSuspended
  // (acima) faz — porque cliques reais podem acontecer a qualquer momento,
  // de forma imprevisível, enquanto a apresentação estiver aberta.
  let toolbarPrevEngine = null;
  let prevRecordUndoSnapshot = null;
  let undoSuspended = false;
  if (allowInteraction && typeof window !== 'undefined' && typeof window.recordUndoSnapshot === 'function') {
    prevRecordUndoSnapshot = window.recordUndoSnapshot;
    window.recordUndoSnapshot = function presenterInteractiveNoUndo() {};
    undoSuspended = true;
  }

  const overlay = document.createElement('div');
  overlay.className = 'pp-overlay';

  const canvas = document.createElement('canvas');
  canvas.className = 'pp-canvas';
  overlay.appendChild(canvas);
  document.body.appendChild(overlay);

  // "header"/"captionBox" (abaixo) são anexados DIRETO no <body>, não dentro
  // de "overlay" — bug relatado pelo usuário: o início do texto do
  // cabeçalho ficava atrás da barra lateral. Causa: "overlay" tem z-index
  // próprio (2000, ver style.css) que cria um novo CONTEXTO DE EMPILHAMENTO
  // — o z-index alto do cabeçalho (2002) só valia DENTRO desse contexto,
  // comparado a outros filhos do mesmo overlay, nunca contra a barra
  // lateral (elemento irmão, fora da árvore do overlay, com z-index 2001
  // aplicado ACIMA, ver comentário grande logo acima) — então, de fora
  // desse contexto, quem valia era o z-index do PRÓPRIO "overlay" (2000),
  // menor que o da barra (2001): a barra sempre desenhava por cima do
  // cabeçalho inteiro, não importa o z-index interno dele. Como filhos
  // diretos do <body>, o z-index de "header"/"captionBox" (2010, ver
  // style.css) agora compete de verdade com o da barra (2001) e sempre
  // vence — nunca mais fica escondido atrás dela.
  const header = document.createElement('div');
  header.className = 'pp-header';
  header.innerHTML = `
    <span class="pp-title">Apresentação do projeto</span>
    <span class="pp-step-counter"></span>
    <button type="button" class="pp-btn pp-prev-btn">◀ Anterior</button>
    <button type="button" class="pp-btn pp-playpause-btn"></button>
    <button type="button" class="pp-btn pp-next-btn">Próximo ▶</button>
    <button type="button" class="pp-btn pp-close-btn">Encerrar apresentação</button>
  `;
  document.body.appendChild(header);

  // "window._ppHeaderBottom" — pedido do usuário: o texto de aviso amarelo
  // do Barramento (ver BusTool.renderGhost, bus-component.js — desenhado em
  // posição de TELA fixa, "ctx.fillText(label, 110, 40)", pensado só para o
  // uso normal do app, onde nada mais ocupa aquela faixa) ficava escondido
  // atrás do cabeçalho da apresentação, que agora começa em x:104 (ver
  // ".pp-header", style.css) — bem dentro da faixa horizontal onde aquele
  // aviso é desenhado. Em vez de a ferramenta precisar saber se está dentro
  // de uma apresentação ou não, ela só soma esta variável global (0 fora da
  // apresentação) à posição vertical de qualquer aviso fixo desse tipo — a
  // apresentação é quem publica a borda de baixo real do próprio cabeçalho
  // (medida de verdade, via getBoundingClientRect — o cabeçalho tem
  // "flex-wrap: wrap", então a altura pode crescer em telas estreitas).
  window._ppHeaderBottom = header.getBoundingClientRect().bottom + 12;
  const updatePpHeaderBottom = () => { window._ppHeaderBottom = header.getBoundingClientRect().bottom + 12; };
  window.addEventListener('resize', updatePpHeaderBottom);

  const captionBox = document.createElement('div');
  captionBox.className = 'pp-caption-box';
  document.body.appendChild(captionBox);

  // "Cursor" fictício (pedido do usuário: "fazer um cursor ir se movendo até
  // as ferramentas") — um ícone que desliza (transição CSS suave, ver
  // ".pp-cursor", style.css) até o botão de verdade destacado por
  // flashButton, ou até o ponto na grade de demonstração onde uma peça está
  // sendo colocada/ligada (ver moveCursorToWorld, abaixo). O ícone muda
  // conforme a ação (ver PP_CURSOR_ICONS): uma seta simples para um CLIQUE
  // (botão da barra, colocar peça) e uma mãozinha para um ARRASTE (desenhar
  // fio/barramento). Puramente decorativo — "pointer-events: none" (ver
  // style.css), nunca intercepta cliques de verdade.
  // "showCursor" (padrão true, pedido do usuário: opcional): desligado,
  // nenhum elemento de cursor é criado nem movido — "moveCursorScreen"
  // abaixo vira um no-op nesse caso, mas "flashButton" continua destacando
  // o botão real normalmente (só sem o ícone deslizante).
  const cursorEl = showCursor ? document.createElement('div') : null;
  if (cursorEl) {
    cursorEl.className = 'pp-cursor';
    document.body.appendChild(cursorEl);
  }
  const PP_CURSOR_ICONS = {
    click: '<svg viewBox="0 0 24 24" width="26" height="26" class="pp-cursor-icon">'
      + '<path d="M4 2 L4 20 L8.2 16.2 L11 22.2 L14.4 20.6 L11.6 14.6 L17.5 14.4 Z" '
      + 'fill="#fff" stroke="#222" stroke-width="1.3" stroke-linejoin="round"/></svg>',
    drag: '<svg viewBox="0 0 24 24" width="28" height="28" class="pp-cursor-icon">'
      + '<path d="M8 12.5V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11.2V6a1.5 1.5 0 0 1 3 0v7.5'
      + 'M17 13V9a1.5 1.5 0 0 1 3 0v6.5c0 3.6-2.4 6.5-6 6.5h-1c-2.2 0-3.4-.7-4.6-2.1L5 15.8c-.7-.8-.6-1.9.2-2.5'
      + 'a1.6 1.6 0 0 1 2.1.2L8 14" fill="#fff" stroke="#222" stroke-width="1.1" stroke-linejoin="round" '
      + 'stroke-linecap="round"/></svg>',
  };
  let cursorIconType = null;
  function moveCursorScreen(screenX, screenY, type) {
    if (!cursorEl) return;
    if (type && type !== cursorIconType && PP_CURSOR_ICONS[type]) {
      cursorEl.innerHTML = PP_CURSOR_ICONS[type];
      cursorIconType = type;
    } else if (!cursorIconType) {
      cursorEl.innerHTML = PP_CURSOR_ICONS.click;
      cursorIconType = 'click';
    }
    cursorEl.style.opacity = '1';
    cursorEl.style.transform = `translate(${screenX}px, ${screenY}px)`;
    cursorEl.classList.remove('pp-cursor-pulse');
    // Força reflow para o "pulso" de clique reiniciar mesmo se a classe já
    // tivesse sido removida/adicionada rápido demais entre dois passos.
    // eslint-disable-next-line no-unused-expressions
    cursorEl.offsetWidth;
    cursorEl.classList.add('pp-cursor-pulse');
  }
  // Converte um ponto no MUNDO da grade isolada (subEngine, definido mais
  // abaixo) para coordenadas de TELA — o <canvas> da apresentação é
  // position:fixed em (0,0) (ver ".pp-canvas", style.css), então a mesma
  // conta usada para desenhar (world * escala + câmera) já dá a posição na
  // tela, sem nenhum deslocamento extra a considerar.
  function moveCursorToWorld(worldX, worldY, type) {
    const scale = subEngine.camera.scale || 1;
    moveCursorScreen(worldX * scale + subEngine.camera.x, worldY * scale + subEngine.camera.y, type);
  }

  // "pp-real-btn-active" (ver style.css) é a mesma classe aplicada a
  // QUALQUER botão real da barra lateral encontrado — nunca mais de um por
  // vez precisa ficar guardado (usa o próprio elemento como chave do mapa
  // de timers, não mais uma string fixa), já que agora os botões são
  // elementos de verdade da página, não os da réplica antiga. "cursorType"
  // (opcional, ver PP_CURSOR_ICONS): qual ícone de cursor usar ao deslizar
  // até este botão — 'click' (padrão) para um clique simples, 'drag' para
  // uma ação de arrastar (fio/barramento).
  const flashTimers = new Map();
  function flashButton(key, cursorType) {
    const btn = _findRealToolbarButton(toolbarRef, key);
    if (!btn) return;
    btn.classList.add('pp-real-btn-active');
    if (flashTimers.has(btn)) clearTimeout(flashTimers.get(btn));
    flashTimers.set(btn, setTimeout(() => btn.classList.remove('pp-real-btn-active'), 900));
    const rect = btn.getBoundingClientRect();
    moveCursorScreen(rect.left + rect.width / 2, rect.top + rect.height / 2, cursorType || 'click');
  }

  const subEngine = new Engine(canvas);
  // A grade de fundo E o simulador de circuito (ver CircuitSimulator,
  // tools.js) — sem este último, os componentes colocados pelo roteiro
  // (chave/lâmpada/etc.) nunca calculariam tensão/estado nenhum: ligar a
  // chave não faria a lâmpada realmente acender, já que quem lê a tensão
  // nos terminais e decide "ligado"/"desligado" a cada quadro é o
  // CircuitSimulator.update(dt, engine), não o simples "logicState.on" em
  // si (esse só representa a posição física da chave).
  subEngine.objects = [new DotGrid({ spacing: 20 }), new CircuitSimulator()];
  subEngine.hoverHighlighter = (typeof HoverHighlighter === 'function') ? new HoverHighlighter() : null;

  // Só agora "subEngine" existe de verdade — troca a referência da barra
  // lateral real (ver comentário grande onde "toolbarPrevEngine" é
  // declarado, acima) para redirecionar toda ferramenta pra grade isolada.
  // Restaurado em finish(), abaixo.
  if (allowInteraction && toolbarRef) {
    toolbarPrevEngine = toolbarRef.engine;
    toolbarRef.engine = subEngine;
  }

  // Câmera fixa, centralizada entre os dois circuitos de exemplo (ver
  // _buildPresenterSteps: 1º circuito perto de y=0, 2º perto de y=250) — não
  // usa a lógica de "encaixar retângulo" do segundo editor
  // (composite-component.js) porque aqui o layout do roteiro é conhecido e
  // fixo, então um valor calculado à mão já serve bem.
  subEngine.camera.scale = scope === 'simples' ? 1.3 : 0.95;
  const centerY = scope === 'simples' ? 0 : 110;
  subEngine.camera.x = canvas.width / 2 + 60 * subEngine.camera.scale;
  subEngine.camera.y = canvas.height / 2 - centerY * subEngine.camera.scale;

  // Ferramenta "Mão" só para permitir arrastar/zoom durante a apresentação
  // (a pessoa pode querer se aproximar de um detalhe) — nenhuma outra
  // ferramenta é necessária, já que os passos do roteiro colocam/ligam tudo
  // sozinhos; reaproveita o mesmo ícone/central de notificação globais da
  // barra principal (resolvidos em tempo de CHAMADA desta função, bem depois
  // de main.js já ter rodado, então já existem).
  if (typeof HandTool === 'function') {
    const subHand = new HandTool(
      'pp-hand',
      'Mão (padrão)',
      (typeof handTool !== 'undefined' && handTool.icon) ? handTool.icon : '',
      (typeof notificationCenter !== 'undefined') ? notificationCenter : null,
    );
    subEngine.setActiveTool(subHand);
  }

  // "Abrangência" (ver appSettings.presentationScope, settings.js): a lista
  // completa de passos é sempre construída (o roteiro inteiro precisa
  // existir para as referências entre passos — "refs" — fazerem sentido),
  // só filtrada DEPOIS para o modo "Simples".
  const allSteps = _buildPresenterSteps(subEngine, flashButton, moveCursorToWorld);
  const steps = scope === 'simples' ? allSteps.filter((s) => s.simple) : allSteps;
  // "Simples" pula passos no meio — para as ações ainda dependentes de
  // passos pulados funcionarem (ex.: nenhuma no roteiro atual depende disso
  // hoje, mas é uma garantia barata), goTo sempre reexecuta TODAS as ações
  // de "allSteps" até o ponto correspondente, não só as do array filtrado.
  const allStepsIndexOf = (filteredIndex) => allSteps.indexOf(steps[filteredIndex]);

  const prevBtn = header.querySelector('.pp-prev-btn');
  const nextBtn = header.querySelector('.pp-next-btn');
  const playPauseBtn = header.querySelector('.pp-playpause-btn');
  const closeBtn = header.querySelector('.pp-close-btn');
  const counterEl = header.querySelector('.pp-step-counter');

  let index = -1;
  let playing = mode !== 'interactive';
  let autoTimer = null;

  function updatePlayPauseBtn() {
    playPauseBtn.textContent = playing ? '⏸ Pausar' : '▶ Continuar';
  }

  function clearAutoTimer() {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
  }

  function scheduleAuto() {
    clearAutoTimer();
    if (!playing || index >= steps.length - 1) return;
    autoTimer = setTimeout(() => goTo(index + 1), slideMs);
  }

  /**
   * Vai para o passo "newIndex" (índice dentro do array FILTRADO "steps"):
   * ao AVANÇAR, só executa as ações dos passos de "allSteps" ainda não
   * executados até o alvo, em ordem (cada ação depende do estado deixado
   * pelas anteriores). Ao VOLTAR, é mais simples e confiável reconstruir a
   * grade isolada do zero e reexecutar as ações do início até o passo alvo,
   * em vez de tentar "desfazer" cada uma.
   */
  function goTo(newIndex) {
    const clamped = Math.max(0, Math.min(steps.length - 1, newIndex));
    const targetAllIndex = allStepsIndexOf(clamped);
    const previousAllIndex = index === -1 ? -1 : allStepsIndexOf(index);
    if (index === -1 || targetAllIndex < previousAllIndex) {
      subEngine.objects = [new DotGrid({ spacing: 20 }), new CircuitSimulator()];
      subEngine.simulationActive = false;
      for (let i = 0; i <= targetAllIndex; i++) {
        if (typeof allSteps[i].action === 'function') allSteps[i].action();
      }
    } else {
      for (let i = previousAllIndex + 1; i <= targetAllIndex; i++) {
        if (typeof allSteps[i].action === 'function') allSteps[i].action();
      }
    }
    index = clamped;
    captionBox.textContent = steps[index].caption;
    counterEl.textContent = `Passo ${index + 1} de ${steps.length}`;
    prevBtn.disabled = index === 0;
    nextBtn.disabled = index === steps.length - 1;
    if (index === steps.length - 1) {
      playing = false;
      clearAutoTimer();
      updatePlayPauseBtn();
    } else {
      scheduleAuto();
    }
  }

  prevBtn.addEventListener('click', () => { clearAutoTimer(); goTo(index - 1); });
  nextBtn.addEventListener('click', () => { clearAutoTimer(); goTo(index + 1); });
  playPauseBtn.addEventListener('click', () => {
    playing = !playing;
    updatePlayPauseBtn();
    if (playing) scheduleAuto(); else clearAutoTimer();
  });

  function finish() {
    clearAutoTimer();
    // "flashTimers" mapeia botão -> timer pendente (ver flashButton, acima):
    // limpar só o TIMER (clearTimeout) não desfazia o destaque já aplicado
    // (btn.classList.add('pp-real-btn-active')) se o botão ainda estivesse
    // "aceso" bem no instante em que a apresentação foi encerrada — bug
    // relatado pelo usuário ("acabou por ficar ativo os destaques"). Preciso
    // remover a classe de cada botão aqui também, não só cancelar o timer
    // que a removeria mais tarde.
    flashTimers.forEach((t, btn) => {
      clearTimeout(t);
      if (btn && btn.classList) btn.classList.remove('pp-real-btn-active');
    });
    // Devolve a barra lateral de verdade ao z-index normal — ver comentário
    // grande no início desta função sobre por que ela foi trazida pra
    // frente durante a apresentação (continua sempre clicável, antes e
    // depois deste ponto).
    if (toolbarRef && toolbarRef.root) {
      toolbarRef.root.style.zIndex = toolbarPrevZIndex || '';
    }
    // Se uma ferramenta com desenho em andamento (Barramento, Fio, ...) foi
    // selecionada e usada DENTRO da apresentação (grade isolada, câmera
    // própria), sua instância é a MESMA compartilhada com a barra real —
    // "onDeactivate" só é chamado ao trocar de ferramenta, nunca ao trocar
    // de CONTEXTO/motor. Sem isto, pontos como "_drawPath"/"_pendingWires"/
    // "_dragStart" ficam presos com coordenadas da grade da apresentação e,
    // ao reabrir essa ferramenta no projeto de verdade, o próximo traçado
    // parece "puxado" para um ponto distante (bug relatado pelo usuário).
    // Zerar aqui, antes de devolver o motor, resolve para qualquer
    // ferramenta que tenha esse tipo de estado (não só o Barramento).
    [subEngine, allowInteraction ? toolbarPrevEngine : null].forEach((eng) => {
      const tool = eng && eng.activeTool;
      if (tool && typeof tool.onDeactivate === 'function') {
        tool.onDeactivate(eng);
      }
    });
    // Restaura a barra lateral pro motor REAL (só foi trocada se
    // "allowInteraction" estava ligado — ver comentário grande acima) e
    // devolve "recordUndoSnapshot" ao original, se foi neutralizado.
    if (allowInteraction && toolbarRef) {
      toolbarRef.engine = toolbarPrevEngine;
    }
    if (undoSuspended) {
      window.recordUndoSnapshot = prevRecordUndoSnapshot;
    }
    subEngine.stop();
    overlay.remove();
    // "header"/"captionBox"/"cursorEl" são filhos diretos do <body> (ver
    // comentário grande onde são criados, acima) — não somem junto com
    // "overlay.remove()", precisam ser removidos à parte. "cursorEl" pode
    // ser null se "showCursor" estava desligado.
    header.remove();
    captionBox.remove();
    if (cursorEl) cursorEl.remove();
    // Desfaz o "empurrão" aplicado a avisos fixos de ferramentas (ver
    // "window._ppHeaderBottom", onde é criado, acima) — sem isto, o aviso
    // amarelo do Barramento ficaria deslocado pra baixo pra sempre, mesmo
    // fora de qualquer apresentação.
    window._ppHeaderBottom = 0;
    window.removeEventListener('resize', updatePpHeaderBottom);
    outerEngine.resume();
  }
  closeBtn.addEventListener('click', finish);

  updatePlayPauseBtn();
  subEngine.start();
  goTo(0);
}
