/**
 * hud.js
 * HUD sobreposto em DOM (estilo Blender): nome do projeto carregado,
 * estatísticas de posição do mouse, zoom, FPS, quantidade de componentes
 * colocados na grade, e um controle de velocidade/pausa da simulação (câmera
 * lenta — ver window._simulationTimeScale/window._simulationPaused/
 * CircuitSimulator.update, tools.js). Implementa a interface update(dt,
 * engine) para se integrar ao loop do Engine, mas não desenha em canvas.
 */

// Velocidade da simulação (1 = tempo real; 0.1 = 10% da velocidade, "câmera
// lenta" — ver CircuitSimulator.update, tools.js, que multiplica o dt de
// verdade por isto ANTES de acumular passos de tempo fixo). Guardada em
// "window" (não como variável de módulo) para ser lida de tools.js sem
// depender da ordem de carregamento dos scripts. Padrão 1 (velocidade normal)
// — nada de localStorage, então volta para 100% a cada carregamento da página.
window._simulationTimeScale = 1;
/** Degraus (%) do controle "Velocidade". */
const HUD_VELOCIDADES = [5, 10, 25, 50, 75, 100, 150, 200, 300, 500, 800, 1200, 2000];

// Pausa da simulação (botão de play/pause do HUD — ver Hud._createSpeedControl):
// com "true", CircuitSimulator.update (tools.js) sai sem gastar NADA do tempo
// decorrido (nem acumula) — o estado inteiro (armProgress de cada relé,
// tensão de cada terminal, etc.) fica congelado exatamente onde estava, como
// pausar um vídeo, até despausar. Diferente de "Ativar animação"
// (engine.simulationActive), que decide se existe energia nenhuma na grade —
// pausar só CONGELA O RELÓGIO da simulação, não desliga nada.
window._simulationPaused = false;

// Ícones do botão de play/pause (ver Hud._createSpeedControl) — mostra o
// ícone da AÇÃO que o clique vai fazer (padrão comum de player de vídeo):
// "▶" (play) enquanto pausado — clicar retoma; "⏸" (pause) enquanto
// rodando — clicar pausa.
const HUD_PLAY_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <polygon points="6,4 20,12 6,20" fill="#8bc34a"/>
  </svg>`;
const HUD_PAUSE_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <rect x="5" y="4" width="5" height="16" fill="#e8a33d"/>
    <rect x="14" y="4" width="5" height="16" fill="#e8a33d"/>
  </svg>`;

/**
 * Registro compartilhado das "janelas" flutuantes que podem ser
 * ligadas/desligadas por um ícone 30x30 numa barra superior (pedido do
 * usuário, task #255: "Todas elas vão ter um ícone, 30x30 (cada uma) em uma
 * barra superior... na parte direita. Quando clica, a janela aparece. E
 * quando clica de novo, a janela desaparece.").
 *
 * Cada janela (HUD, painel de depuração — ver Hud._createPerfDebugOverlay,
 * abaixo — e o minimapa, ver minimap.js) chama registerTogglablePanel() UMA
 * vez, com:
 *   - key: identificador único (só para depuração/log)
 *   - label: texto curto mostrado dentro do ícone 30x30 e como tooltip
 *   - isOn(): devolve se a janela está visível AGORA (lê appSettings)
 *   - setOn(bool): liga/desliga (escreve em appSettings)
 *   - panelEl: o elemento raiz da janela (para feedback imediato no clique,
 *     sem esperar o próximo quadro do loop de animação/temporizador)
 *
 * Definido aqui (hud.js) porque este arquivo carrega ANTES de minimap.js
 * (ver index.html) — os outros módulos só precisam que a função já exista
 * como global quando eles chamarem, não import nenhum.
 */
window._panelToggleRegistry = window._panelToggleRegistry || [];

function registerTogglablePanel(key, opts) {
  // Evita duplicar se, por algum motivo, o módulo registrar de novo (ex.:
  // recarregamento parcial durante desenvolvimento).
  window._panelToggleRegistry = window._panelToggleRegistry.filter((e) => e.key !== key);
  window._panelToggleRegistry.push({ key, ...opts });
  _rebuildPanelIconBar();
}

function _rebuildPanelIconBar() {
  let bar = document.getElementById('panel-icon-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'panel-icon-bar';
    bar.className = 'panel-icon-bar';
    document.body.appendChild(bar);
  }
  bar.innerHTML = '';
  window._panelToggleRegistry.forEach((entry) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'panel-icon-btn';
    btn.title = entry.label;
    btn.textContent = entry.label;
    let on = false;
    try { on = !!entry.isOn(); } catch (err) { on = false; }
    if (on) btn.classList.add('panel-icon-btn-active');
    btn.addEventListener('click', () => {
      let currentlyOn = false;
      try { currentlyOn = !!entry.isOn(); } catch (err) { currentlyOn = false; }
      const nextOn = !currentlyOn;
      try { entry.setOn(nextOn); } catch (err) { /* ignora — não deve travar o resto do app */ }
      if (entry.panelEl) entry.panelEl.style.display = nextOn ? '' : 'none';
      btn.classList.toggle('panel-icon-btn-active', nextOn);
    });
    bar.appendChild(btn);
  });
  // "?" no fim da barra: log de alterações, baixar o app, sobre, exemplos (ver js/ferramentas/menu-ajuda.js).
  const ajuda = document.createElement('button');
  ajuda.type = 'button'; ajuda.id = 'btn-ajuda'; ajuda.className = 'panel-icon-btn panel-icon-btn-ajuda'; ajuda.textContent = '?'; ajuda.title = 'Ajuda: log de alterações, baixar o app, sobre, exemplos';
  ajuda.addEventListener('click', () => MenuAjuda.alternar(ajuda));
  bar.appendChild(ajuda);
}

// Registro de TODOS os painéis flutuantes que já passaram por
// "_makePanelTitlebarDraggable" (HUD, painel de depuração, minimapa, "Menu
// 3D..." — ver view-modes.js) — usado por dois recursos novos (pedido do
// usuário): (1) "magnetizador" (ver _makePanelTitlebarDraggable, abaixo) —
// ao arrastar um painel perto de OUTRO já existente, precisa comparar contra
// os retângulos de todos eles; (2) "clicar numa janela traz ela pra frente"
// — precisa de um contador de z-index compartilhado, crescente, para que
// cada clique supere QUALQUER outro painel deste grupo, não importa a ordem.
window._floatingPanelsForMagnet = window._floatingPanelsForMagnet || [];
let _floatingPanelZCounter = 2700; // acima do range estático de todos eles hoje (2600-2650), abaixo de diálogos de verdade (Configurações, 3000)

/**
 * "Ao clicar numa, ela vem para a frente" (pedido do usuário) — sobe o
 * z-index deste painel para acima de QUALQUER outro do grupo (contador
 * sempre crescente, nunca reaproveitado, então não há empate possível).
 */
function _bringFloatingPanelToFront(panel) {
  _floatingPanelZCounter += 1;
  if (_floatingPanelZCounter > 2900) {
    // Sem um teto, uns 300 cliques bastavam para o HUD passar por cima do
    // editor de componentes (2950) e das Configurações (3000): renumera do
    // começo, mantendo a ordem em que estão.
    _floatingPanelZCounter = 2700;
    window._floatingPanelsForMagnet
      .filter((p) => p !== panel && Number(p.style.zIndex) >= 2700)
      .sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex))
      .forEach((p) => { p.style.zIndex = String(_floatingPanelZCounter += 1); });
    _floatingPanelZCounter += 1;
  }
  panel.style.zIndex = String(_floatingPanelZCounter);
}

/**
 * "Magnetizador" (pedido do usuário: margem de 30px — reduzida de 50px —,
 * "janela"-"janela" ou "janela"-"canto da tela", "deve funcionar com TODAS
 * as janelas da nossa interface") — extraído à parte (função de módulo, não presa dentro de
 * "_makePanelTitlebarDraggable") justamente para poder ser reaproveitado
 * por QUALQUER sistema de arrasto do app, não só o do HUD/painel de
 * depuração/minimapa/Menu 3D: "attachFloatingPanelMoveHandler"
 * (dialog.js — Configurações/Editor de componentes/catálogo de
 * componentes) chama esta MESMA função, já que dialog.js carrega DEPOIS de
 * hud.js (ver index.html).
 *
 * Recebe a posição proposta (left/top, ainda não aplicada) e o tamanho
 * (w/h) do painel sendo arrastado, mais o próprio elemento do painel
 * ("selfPanel", para não tentar se magnetizar contra si mesmo) — devolve
 * {left, top} já ajustados. Snap simples por eixo: se a borda relevante do
 * painel arrastado terminar a menos de MAG pixels de uma borda de
 * referência (tela ou outro painel), gruda EXATAMENTE nela. Cada eixo (x/y)
 * só recebe um snap por vez (o último que "bater" na ordem abaixo vence) —
 * o bastante para o efeito pedido sem virar um sistema de layout de
 * verdade.
 */
function _magnetizeFloatingRect(proposedLeft, proposedTop, w, h, selfPanel) {
  const MAG = 30; // distância para ENGATAR a magnetização
  // Pedido do usuário (correção desta rodada): "uma vez magnetizado, deve
  // deslizar apenas até desmagnetizar" — sem uma folga entre o limiar de
  // ENGATE e o de DESENGATE, a magnetização ligava/desligava a cada quadro
  // sempre que a distância oscilava bem em cima dos 30px, dando a
  // impressão de vários "saltos" seguidos. Com RELEASE bem maior que MAG,
  // uma vez engatada uma borda, o painel continua "grudado" nela (deslizando
  // livremente pelo eixo perpendicular) até se afastar de verdade — só
  // então desmagnetiza (e, se voltar a se aproximar, engata de novo do
  // zero). O estado (qual borda/painel está magnetizado, se algum) fica
  // guardado no próprio elemento arrastado ("selfPanel._magnetState"),
  // zerado a cada novo arrasto (ver "_makePanelTitlebarDraggable"/
  // "attachFloatingPanelMoveHandler").
  const RELEASE = 70;
  // Pedido do usuário: "nas bordas da tela deve ser do mesmo jeito, ou
  // seja, não encosta, mas fica próximo" — bordas da tela agora também
  // mantêm uma pequena folga (em vez de encostar em 0/vw-w/vh-h), igual ao
  // alinhamento entre painéis (que nunca gruda borda-com-borda, só alinha).
  const EDGE_GAP = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const overlapsOrNear = (aStart, aEnd, bStart, bEnd) => aEnd >= bStart - MAG && aStart <= bEnd + MAG;

  if (!selfPanel._magnetState) selfPanel._magnetState = { left: null, top: null };
  const state = selfPanel._magnetState;

  // Resolve um eixo (x ou y) de forma independente: primeiro tenta MANTER
  // um lock já existente (histerese, ver RELEASE acima); se não houver lock
  // (ou ele tiver acabado de soltar), procura um novo candidato dentro do
  // limiar de ENGATE (MAG) — tela primeiro, depois outros painéis (o mais
  // próximo da posição proposta vence, entre os candidatos achados).
  function resolveAxis(axisName, proposed, size, viewportSize, perpendicularNear) {
    function targetOf(lock) {
      if (lock.kind === 'edge-low') return EDGE_GAP;
      if (lock.kind === 'edge-high') return viewportSize - size - EDGE_GAP;
      const r = lock.other.getBoundingClientRect();
      if ((r.width === 0 && r.height === 0) || lock.other.style.display === 'none') return null;
      if (lock.kind === 'panel-low') return axisName === 'left' ? r.left : r.top;
      return axisName === 'left' ? r.right - size : r.bottom - size; // 'panel-high'
    }
    const locked = state[axisName];
    if (locked) {
      const target = targetOf(locked);
      if (target !== null && Math.abs(proposed - target) <= RELEASE) return target;
      state[axisName] = null; // se afastou demais — desmagnetiza, reavalia do zero abaixo
    }
    const candidates = [];
    if (Math.abs(proposed - EDGE_GAP) < MAG) candidates.push({ kind: 'edge-low', other: null, value: EDGE_GAP });
    const edgeHighValue = viewportSize - size - EDGE_GAP;
    if (Math.abs(proposed - edgeHighValue) < MAG) candidates.push({ kind: 'edge-high', other: null, value: edgeHighValue });
    window._floatingPanelsForMagnet.forEach((other) => {
      if (other === selfPanel || !other || other.style.display === 'none') return;
      const r = other.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (!perpendicularNear(r)) return; // exige proximidade/sobreposição no eixo PERPENDICULAR (mesma ideia de sempre)
      const lowValue = axisName === 'left' ? r.left : r.top;
      const highValue = (axisName === 'left' ? r.right : r.bottom) - size;
      if (Math.abs(proposed - lowValue) < MAG) candidates.push({ kind: 'panel-low', other, value: lowValue });
      if (Math.abs(proposed - highValue) < MAG) candidates.push({ kind: 'panel-high', other, value: highValue });
    });
    if (!candidates.length) return proposed;
    candidates.sort((a, b) => Math.abs(proposed - a.value) - Math.abs(proposed - b.value));
    const best = candidates[0];
    state[axisName] = { kind: best.kind, other: best.other };
    return best.value;
  }

  const left = resolveAxis(
    'left', proposedLeft, w, vw,
    (r) => overlapsOrNear(proposedTop, proposedTop + h, r.top, r.bottom),
  );
  const top = resolveAxis(
    'top', proposedTop, h, vh,
    (r) => overlapsOrNear(proposedLeft, proposedLeft + w, r.left, r.right),
  );
  return { left, top };
}

/**
 * Torna "titlebar" (a barra inteira, não um pontinho pequeno — pedido do
 * usuário) arrastável, movendo "panel" (o painel/janela de verdade) por
 * left/top explícitos. Compartilhado entre HUD, painel de depuração e
 * minimapa (task #255), e agora também o "Menu 3D..." (view-modes.js).
 *
 * Dois recursos adicionados nesta rodada (pedido do usuário, "sobre toda a
 * interface agora"):
 * - Clicar EM QUALQUER LUGAR do painel (não só a barra de título) já traz
 *   ele pra frente dos outros — ver "_bringFloatingPanelToFront", acima.
 * - "Magnetizador": arrastando perto de uma borda da TELA ou perto da
 *   borda de OUTRO painel deste grupo (dentro de 50px), o arrasto gruda
 *   alinhado ali, em vez de ficar num pixel qualquer perto.
 */
function _makePanelTitlebarDraggable(panel, titlebar) {
  window._floatingPanelsForMagnet.push(panel);
  panel.addEventListener('mousedown', () => _bringFloatingPanelToFront(panel));

  let dragging = false;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let endDragCursor = null;
  titlebar.addEventListener('mousedown', (e) => {
    // Não inicia arrasto se o clique foi no botão de fechar (ele tem sua
    // própria ação) — checagem simples por classe, sem precisar de
    // e.stopPropagation() no botão (que atrapalharia outros listeners).
    if (e.target && e.target.classList && e.target.classList.contains('panel-titlebar-close')) return;
    dragging = true;
    // Zera o estado de magnetização (ver "_magnetizeFloatingRect", acima) —
    // cada arrasto novo começa sem nenhum lock herdado do arrasto anterior.
    panel._magnetState = { left: null, top: null };
    // Flag genérica (qualquer painel que use esta função compartilhada pode
    // checar "panel._userDragged" depois — ex.: minimap.js usa isto para
    // parar de se reposicionar sozinho abaixo do painel de depuração assim
    // que o usuário arrastar manualmente pela primeira vez, mesmo padrão do
    // "_perfDebugDragged" que o painel de depuração já usava só para si
    // mesmo).
    panel._userDragged = true;
    if (typeof beginDragCursorOverride === 'function') {
      endDragCursor = beginDragCursorOverride('move');
    }
    const rect = panel.getBoundingClientRect();
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.style.left = `${rect.left}px`;
    panel.style.top = `${rect.top}px`;
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const snapped = _magnetizeFloatingRect(e.clientX - dragOffsetX, e.clientY - dragOffsetY, panel.offsetWidth, panel.offsetHeight, panel);
    panel.style.left = `${snapped.left}px`;
    panel.style.top = `${snapped.top}px`;
  });
  window.addEventListener('mouseup', () => {
    dragging = false;
    if (endDragCursor) { endDragCursor(); endDragCursor = null; }
  });
}

class Hud {
  constructor(container) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this._createMoveHandle();

    this.fields = {};
    // Nome do arquivo carregado por "Abrir sessão" (ou o do último "Salvar
    // sessão" — ver main.js: window._loadedProjectName) — sem nenhum dos
    // dois ainda nesta aba, fica em branco, não "--" como os outros campos
    // (que sempre têm um valor numérico de verdade para mostrar).
    this._createField('project', 'Projeto', '');
    this._createField('mouse', 'Mouse');
    this._createField('zoom', 'Zoom');
    this._createField('fps', 'FPS');
    this._createField('components', 'Componentes');
    this._createSpeedControl();
    this._createAutoOptimizeBar();
    this._createPixelatedIndicator();
    this._createPerfIndicators();
    this._createShortCircuitIndicator();
    this._createPerfDebugOverlay();
    this._createBusDebugToggle();

    container.appendChild(this.root);
  }

  /**
   * Barra de título do HUD principal — SUBSTITUI o antigo "pontinho" 12x12
   * (".hud-move-handle", removida): agora a barra INTEIRA é arrastável
   * (pedido do usuário, task #255: "poderão ser movidas por ali (clica,
   * arrasta e solta)"), tem um "x" para fechar (esconde via
   * appSettings.showHud), e o HUD se registra na barra de ícones 30x30
   * superior (ver registerTogglablePanel, topo do arquivo) para poder ser
   * reaberto depois de fechado.
   * O gradeado de pontos antigo fica guardado para uma funcionalidade futura
   * (pedido explícito do usuário) — não é mais usado para arrastar.
   */
  _createMoveHandle() {
    const titlebar = document.createElement('div');
    titlebar.className = 'panel-titlebar';
    titlebar.title = 'Arraste para mover o HUD';

    const label = document.createElement('span');
    label.className = 'panel-titlebar-label';
    label.textContent = 'HUD';
    titlebar.appendChild(label);

    const closeBtn = document.createElement('span');
    closeBtn.className = 'panel-titlebar-close';
    closeBtn.textContent = '×';
    closeBtn.title = 'Fechar (reabra pelo ícone "HUD" na barra superior)';
    closeBtn.addEventListener('click', () => {
      if (typeof appSettings !== 'undefined') appSettings.showHud = false;
      this.root.style.display = 'none';
      _rebuildPanelIconBar();
    });
    titlebar.appendChild(closeBtn);

    this.root.appendChild(titlebar);
    _makePanelTitlebarDraggable(this.root, titlebar);

    registerTogglablePanel('hud', {
      label: 'HUD',
      isOn: () => typeof appSettings === 'undefined' || appSettings.showHud !== false,
      setOn: (on) => { if (typeof appSettings !== 'undefined') appSettings.showHud = on; },
      panelEl: this.root,
    });
  }

  /**
   * Painel "Depuração de desempenho" (appSettings.showPerfDebugOverlay,
   * settings.js) — escondido a maior parte do tempo, só aparece enquanto a
   * opção está ligada: um quadrinho à parte (canto oposto ao HUD normal, pra
   * não brigar por espaço com os campos de sempre) com números crus úteis
   * pra entender ONDE o tempo do quadro está indo e SE as outras opções de
   * desempenho estão realmente ajudando — nenhum deles é bonito, é uma
   * ferramenta de depuração mesmo, não uma vitrine.
   */
  _createPerfDebugOverlay() {
    const panel = document.createElement('div');
    panel.className = 'hud-perfdebug-panel';
    panel.style.display = 'none';
    // Posição default (antes de qualquer arrasto — ver "_perfDebugDragged"
    // mais abaixo): logo ABAIXO do HUD principal, no mesmo lado direito —
    // ver update(), que recalcula "top" a cada quadro medindo a altura de
    // "this.root" (o HUD normal muda de altura sozinho, ex.: barra de
    // auto-otimização aparecendo/sumindo, então não dá pra fixar um valor
    // uma vez só). Antes ficava fixo no canto inferior esquerdo, por baixo
    // da barra de ferramentas lateral (bug relatado pelo usuário).
    panel.style.left = 'auto';
    panel.style.right = '10px';
    panel.style.bottom = 'auto';

    // Barra de título INTEIRA arrastável (reaproveita ".panel-titlebar",
    // style.css) — substitui o antigo pontinho 12x12 (".hud-perfdebug-drag-
    // handle", removida) — pedido do usuário, task #255. Tem também o "x"
    // de fechar e se registra na barra de ícones 30x30 superior.
    const titleRow = document.createElement('div');
    titleRow.className = 'panel-titlebar hud-perfdebug-title';
    titleRow.title = 'Arraste para mover este painel';
    const titleText = document.createElement('span');
    titleText.className = 'panel-titlebar-label';
    titleText.textContent = 'Depuração de desempenho';
    titleRow.appendChild(titleText);
    const closeBtn = document.createElement('span');
    closeBtn.className = 'panel-titlebar-close';
    closeBtn.textContent = '×';
    closeBtn.title = 'Fechar (reabra pelo ícone "DBG" na barra superior)';
    closeBtn.addEventListener('click', () => {
      if (typeof appSettings !== 'undefined') appSettings.showPerfDebugOverlay = false;
      panel.style.display = 'none';
      _rebuildPanelIconBar();
    });
    titleRow.appendChild(closeBtn);
    panel.appendChild(titleRow);

    // Arrasto (pedido do usuário: "a janela do painel de desempenho não está
    // funcionando a 'magnetização'") — este painel tinha sua PRÓPRIA
    // implementação de arrasto, copiada à mão em vez de reaproveitar
    // "_makePanelTitlebarDraggable" (a mesma função usada por HUD/minimapa/
    // "Menu 3D...") — por isso não ganhou o magnetizador de 50px nem o
    // "clicar traz pra frente" quando esses dois recursos foram adicionados
    // ali. Trocado para a função compartilhada: mesmo resultado de sempre
    // (arrasta livre pela barra de título, ignora clique no "×"), mais os
    // dois recursos novos de graça, e "panel._userDragged" (setado por ela)
    // substitui o antigo "this._perfDebugDragged" só deste painel (ver
    // update(), mais abaixo, onde a leitura foi ajustada).
    _makePanelTitlebarDraggable(panel, titleRow);

    const rows = {};
    const addRow = (key, label, iconSvg) => {
      const row = document.createElement('div');
      row.className = 'hud-perfdebug-row';
      const labelEl = document.createElement('span');
      labelEl.className = 'hud-perfdebug-label';
      if (iconSvg) {
        const iconWrap = document.createElement('span');
        iconWrap.className = 'hud-perfdebug-label-icon';
        iconWrap.innerHTML = iconSvg;
        labelEl.appendChild(iconWrap);
      }
      labelEl.appendChild(document.createTextNode(label));
      const valueEl = document.createElement('span');
      valueEl.className = 'hud-perfdebug-value';
      row.appendChild(labelEl);
      row.appendChild(valueEl);
      panel.appendChild(row);
      rows[key] = valueEl;
    };
    addRow('fps', 'FPS');
    // "Itens selecionados" — pedido do usuário: "quantos itens estão
    // selecionados, independente se estão visíveis na câmera ou não".
    // Conta em cima de "engine.objects" (a lista COMPLETA, não só o que foi
    // desenhado no quadro atual — ver "r.visible"/"r.culled", abaixo, que
    // aí sim refletem só o corte por visibilidade) — "._selected" é
    // marcado de forma uniforme em QUALQUER tipo selecionável (componente,
    // nó, fio, barramento — ver getMultiSelection/setMultiSelection,
    // tools.js), então basta somar quem estiver com essa marca ligada, sem
    // precisar tratar cada tipo separadamente.
    addRow('selection', 'Itens selecionados');
    addRow('objects', 'Objetos (total)');
    addRow('visible', 'Desenhados (após corte)');
    addRow('culled', 'Cortados (fora da tela)');
    addRow('staticCache', 'Cache estática');
    addRow('staticRebuilds', 'Reconstruções da cache');
    addRow('path2d', 'Lotes Path2D');
    addRow('codegen', 'Execução da lógica');
    // Contador do gatilho combinado "hover mudou de alvo" (ver
    // appSettings.renderOnDemandTriggers.hover, settings.js, e
    // window._hoverChangeCount, incrementado em Engine._setupInput/
    // mousemove, engine.js) — pedido do usuário: um ícone representando o
    // gatilho e quantas vezes ele disparou.
    addRow('hoverChanges', 'Gatilho: hover mudou de alvo', typeof RENDER_ON_DEMAND_ICON_SVG !== 'undefined' ? RENDER_ON_DEMAND_ICON_SVG : '');
    // Contador de "Simulação: atualização sob demanda" (ver
    // appSettings.simulationOnDemand, settings.js, e
    // window._simOnDemandSkipped, incrementado em CircuitSimulator.update,
    // tools.js) — quantos quadros pularam os passos de lógica inteiramente
    // por o circuito já estar assentado.
    addRow('simSkipped', 'Simulação: quadros pulados (assentado)', typeof SIMULATION_ON_DEMAND_ICON_SVG !== 'undefined' ? SIMULATION_ON_DEMAND_ICON_SVG : '');
    // Contador de "Buffer de canvas por nível de zoom" (ver
    // appSettings.enableZoomTiledBuffer, settings.js, e
    // window._zoomBufferRebuilds, incrementado em Engine._captureZoomBuffer,
    // engine.js) — quantas vezes o retrato precisou ser refeito (zoom mudou,
    // pan saiu da margem, ou algo na cena mudou).
    addRow('zoomBufferRebuilds', 'Buffer de zoom: reconstruções', typeof ZOOM_BUFFER_ICON_SVG !== 'undefined' ? ZOOM_BUFFER_ICON_SVG : '');

    // "Modo de depuração (perfil de funções)" — ver PerfProfiler, engine.js,
    // e appSettings.enablePerfProfiler, settings.js: só aparece enquanto
    // aquela opção (separada de "showPerfDebugOverlay" — este painel inteiro)
    // estiver ligada. Pedido do usuário: "um ranking de maior gasto de
    // recursos", "pode ter até um minigráfico".
    const profilerSection = document.createElement('div');
    profilerSection.className = 'hud-perfdebug-profiler-section';
    profilerSection.style.display = 'none';

    const profilerHeaderRow = document.createElement('div');
    profilerHeaderRow.className = 'hud-perfdebug-profiler-header';
    const profilerTitle = document.createElement('span');
    profilerTitle.textContent = 'Ranking de funções (mais caro primeiro)';
    profilerHeaderRow.appendChild(profilerTitle);
    const profilerResetBtn = document.createElement('button');
    profilerResetBtn.type = 'button';
    profilerResetBtn.className = 'hud-perfdebug-profiler-reset';
    profilerResetBtn.textContent = 'Zerar';
    profilerResetBtn.title = 'Zera o histórico acumulado do ranking (não afeta a simulação)';
    profilerResetBtn.addEventListener('click', () => {
      if (typeof PerfProfiler !== 'undefined') PerfProfiler.reset();
    });
    profilerHeaderRow.appendChild(profilerResetBtn);
    profilerSection.appendChild(profilerHeaderRow);

    const profilerList = document.createElement('div');
    profilerList.className = 'hud-perfdebug-profiler-list';
    profilerSection.appendChild(profilerList);

    panel.appendChild(profilerSection);

    // Anexado direto ao <body> (não como filho de "this.root"/#hud) —
    // precisa continuar existindo/visível mesmo se o HUD principal for
    // fechado pelo seu próprio "x" (ver update(): "display: none" num
    // ancestral esconde TUDO dentro, mesmo elementos "position: fixed"
    // como este painel, então os dois precisam ser irmãos, não pai/filho).
    document.body.appendChild(panel);
    this._perfDebugPanel = panel;
    this._perfDebugRows = rows;
    this._perfProfilerSection = profilerSection;
    this._perfProfilerList = profilerList;
    // Linhas do ranking já criadas (reaproveitadas entre quadros por label,
    // em vez de recriar todo o DOM do zero a cada quadro — o próprio
    // ranking já é uma ferramenta de desempenho, não faria sentido ela
    // mesma pesar demais no quadro).
    this._perfProfilerRowEls = new Map();

    registerTogglablePanel('perfDebug', {
      label: 'DBG',
      isOn: () => typeof appSettings !== 'undefined' && !!appSettings.showPerfDebugOverlay,
      setOn: (on) => { if (typeof appSettings !== 'undefined') appSettings.showPerfDebugOverlay = on; },
      panelEl: panel,
    });
  }

  /**
   * Cria (uma vez, por label) a linha do ranking do profiler: nome, tempo
   * total, média por quadro, uma barra horizontal (proporção do total deste
   * item frente ao maior item do ranking) e um minigráfico (sparkline em
   * SVG) dos últimos quadros — pedido explícito do usuário ("pode ter até
   * um minigráfico para isso").
   */
  _createPerfProfilerRow(label) {
    const row = document.createElement('div');
    row.className = 'hud-perfdebug-profiler-row';

    const labelEl = document.createElement('span');
    labelEl.className = 'hud-perfdebug-profiler-label';
    labelEl.textContent = label;
    labelEl.title = label;
    row.appendChild(labelEl);

    const barTrack = document.createElement('span');
    barTrack.className = 'hud-perfdebug-profiler-bar-track';
    const barFill = document.createElement('span');
    barFill.className = 'hud-perfdebug-profiler-bar-fill';
    barTrack.appendChild(barFill);
    row.appendChild(barTrack);

    // Minigráfico: SVG com uma polilinha só, os pontos são recalculados a
    // cada quadro (ver update() abaixo) a partir do histórico recente
    // (PerfProfiler.HISTORY_LEN quadros) — bem mais barato que redesenhar
    // num <canvas> próprio por linha (nenhum contexto 2D extra, nenhum
    // clearRect por quadro).
    const svgNs = 'http://www.w3.org/2000/svg';
    const spark = document.createElementNS(svgNs, 'svg');
    spark.setAttribute('viewBox', '0 0 60 20');
    spark.setAttribute('preserveAspectRatio', 'none');
    spark.setAttribute('class', 'hud-perfdebug-profiler-spark');
    const sparkLine = document.createElementNS(svgNs, 'polyline');
    sparkLine.setAttribute('fill', 'none');
    sparkLine.setAttribute('stroke', '#4fc3f7');
    sparkLine.setAttribute('stroke-width', '1.5');
    spark.appendChild(sparkLine);
    row.appendChild(spark);

    const valueEl = document.createElement('span');
    valueEl.className = 'hud-perfdebug-profiler-value';
    row.appendChild(valueEl);

    this._perfProfilerList.appendChild(row);
    const entry = {
      row, barFill, sparkLine, valueEl,
    };
    this._perfProfilerRowEls.set(label, entry);
    return entry;
  }

  /**
   * Indicadores das opções de "Desempenho avançado" (settings.js) — mesma
   * ideia de _createPixelatedIndicator (acima): uma linha por opção,
   * escondida a maior parte do tempo, só aparece enquanto a opção
   * correspondente está ativa, com o MESMO ícone mostrado ao lado do campo
   * na janela de Configurações. Clicável (abre Configurações já destacando o
   * campo — ver "highlightKey"). "text" pode ser uma função (recebe
   * appSettings, devolve o texto — usado para mostrar um valor numérico
   * junto, ex.: a escala de renderização ou o modo de geração de código
   * escolhido) ou uma string fixa.
   */
  _createPerfIndicators() {
    this._perfIndicators = [
      {
        // Sempre a PRIMEIRA da lista (ver settings.js — é o modo mais
        // extremo de todos, então faz sentido chamar mais atenção que os
        // demais indicadores individuais).
        key: 'simplifiedPresentationMode',
        highlightKey: 'simplifiedPresentationMode',
        icon: () => (typeof SIMPLIFIED_PRESENTATION_ICON_SVG !== 'undefined' ? SIMPLIFIED_PRESENTATION_ICON_SVG : ''),
        active: (s) => !!s.simplifiedPresentationMode,
        text: () => 'Modo simplificado',
        title: 'Modo de apresentação "drasticamente simplificado" ativo (todas as opções de desempenho + HUD/hover reduzidos) — clique para ir às Configurações',
      },
      // As seis opções "básicas" de desempenho (Perfil de desempenho, mais
      // acima nas Configurações) — mesmo tratamento das opções "avançadas"
      // logo abaixo, agora que também têm ícone próprio (ver
      // VIEWPORT_CULLING_ICON_SVG e vizinhos, settings.js). "Desabilitar
      // antialiasing" já tinha seu PRÓPRIO indicador dedicado desde antes
      // (ver _createPixelatedIndicator/_pixelatedRow, abaixo) — não repetido
      // aqui, pra não mostrar a mesma informação duas vezes.
      {
        key: 'enableViewportCulling',
        highlightKey: 'enableViewportCulling',
        icon: () => (typeof VIEWPORT_CULLING_ICON_SVG !== 'undefined' ? VIEWPORT_CULLING_ICON_SVG : ''),
        active: (s) => !s.enableViewportCulling,
        text: () => 'Sem corte por visibilidade',
        title: '"Não desenhar componentes fora da tela" DESLIGADO (todo componente é desenhado sempre, mesmo fora da '
          + 'tela) — clique para ir às Configurações',
      },
      {
        key: 'lodByZoom',
        highlightKey: 'lodByZoom',
        icon: () => (typeof LOD_ZOOM_ICON_SVG !== 'undefined' ? LOD_ZOOM_ICON_SVG : ''),
        active: (s) => !!s.lodByZoom,
        text: () => 'Simplificado no zoom afastado',
        title: 'Simplificar desenho em zoom bem afastado ativo — clique para ir às Configurações',
      },
      {
        key: 'simplifiedRendering',
        highlightKey: 'simplifiedRendering',
        icon: () => (typeof SIMPLIFIED_RENDERING_ICON_SVG !== 'undefined' ? SIMPLIFIED_RENDERING_ICON_SVG : ''),
        active: (s) => !!s.simplifiedRendering,
        text: () => 'Desenho sempre simplificado',
        title: 'Desenho sempre simplificado (qualquer zoom) ativo — clique para ir às Configurações',
      },
      {
        key: 'monochromeRendering',
        highlightKey: 'monochromeRendering',
        icon: () => (typeof MONOCHROME_ICON_SVG !== 'undefined' ? MONOCHROME_ICON_SVG : ''),
        active: (s) => !!s.monochromeRendering,
        text: () => 'Preto e branco',
        title: 'Desenhar só em preto e branco ativo — clique para ir às Configurações',
      },
      {
        key: 'enableFastRender',
        highlightKey: 'enableFastRender',
        icon: () => (typeof STATIC_CACHE_ICON_SVG !== 'undefined' ? STATIC_CACHE_ICON_SVG : ''),
        active: (s) => s.enableFastRender === false,
        text: () => 'Desenho rápido desligado',
        title: '"Desenho rápido da grade 2D" está desligado: o desenho antigo, peça por peça, está em uso — clique para ir às Configurações',
      },
      {
        key: 'renderResolutionScale',
        highlightKey: 'renderResolutionScale',
        icon: () => (typeof RENDER_SCALE_ICON_SVG !== 'undefined' ? RENDER_SCALE_ICON_SVG : ''),
        active: (s) => typeof s.renderResolutionScale === 'number' && s.renderResolutionScale < 1,
        text: (s) => `Escala ${Math.round(s.renderResolutionScale * 100)}%`,
        title: 'Renderizando numa resolução interna reduzida — clique para ir às Configurações',
      },
      {
        key: 'hideComponentTexts',
        highlightKey: 'hideComponentTexts',
        icon: () => (typeof HIDE_TEXT_ICON_SVG !== 'undefined' ? HIDE_TEXT_ICON_SVG : ''),
        active: (s) => !!s.hideComponentTexts,
        text: (s) => (s.hideComponentTextsCondition === 'always' ? 'Sem textos (sempre)' : 'Sem textos (zoom afastado)'),
        title: 'Rótulos de nome/terminal e caixas de texto não são desenhados (ver condição nas Configurações) — clique para ir às Configurações',
      },
      {
        // "Relaxar o passo fixo sob carga" (maxSubstepsPerFrame, settings.js):
        // mostra sempre que o limite não estiver no padrão (30) — o próprio
        // NÚMERO configurado (o "limite" pedido) aparece no texto do HUD.
        key: 'maxSubstepsPerFrame',
        highlightKey: 'maxSubstepsPerFrame',
        icon: () => (typeof MAX_SUBSTEPS_ICON_SVG !== 'undefined' ? MAX_SUBSTEPS_ICON_SVG : ''),
        active: (s) => typeof s.maxSubstepsPerFrame === 'number' && s.maxSubstepsPerFrame !== 30,
        text: (s) => `Limite de passos/quadro: ${s.maxSubstepsPerFrame}`,
        title: 'Máximo de passos de lógica "atrasados" por quadro (relaxa o passo fixo sob carga) — clique para ir às Configurações',
      },
      {
        // "Modo de depuração (perfil de funções)" (appSettings.enablePerfProfiler,
        // settings.js/PerfProfiler, engine.js) — pedido do usuário: mostrar
        // também aqui, junto dos outros indicadores, quando estiver ativo
        // (além do ranking já mostrado dentro do painel de depuração).
        key: 'enablePerfProfiler',
        highlightKey: 'enablePerfProfiler',
        icon: () => (typeof PERF_PROFILER_ICON_SVG !== 'undefined' ? PERF_PROFILER_ICON_SVG : ''),
        active: (s) => !!s.enablePerfProfiler,
        text: () => 'Modo de depuração (perfil)',
        title: 'Modo de depuração (perfil de funções) ativo — clique para ir às Configurações',
      },
      {
        // "Redesenhar sob demanda" (appSettings.enableRenderOnDemand, ver
        // settings.js e Engine.requestRender()/"_renderGraceMs", engine.js).
        key: 'enableRenderOnDemand',
        highlightKey: 'enableRenderOnDemand',
        icon: () => (typeof RENDER_ON_DEMAND_ICON_SVG !== 'undefined' ? RENDER_ON_DEMAND_ICON_SVG : ''),
        active: (s) => !!s.enableRenderOnDemand,
        text: () => 'Redesenhar sob demanda',
        title: 'Redesenhar sob demanda ativo — só desenha ao mexer o mouse/teclado ou com a simulação rodando — clique para ir às Configurações',
      },
    ];

    this._perfIndicatorRows = this._perfIndicators.map((def) => {
      // Mesma classe do indicador "pixelizado" (.hud-pixelated-row, style.css)
      // — reaproveita clicável/hover/espaçamento prontos, sem precisar
      // duplicar nenhum CSS novo pra esta fileira de indicadores.
      const row = document.createElement('div');
      row.className = 'hud-row hud-pixelated-row hud-perf-row';
      row.style.display = 'none';
      row.title = def.title;

      const iconEl = document.createElement('span');
      iconEl.className = 'hud-pixelated-icon';
      iconEl.innerHTML = def.icon();
      row.appendChild(iconEl);

      const labelEl = document.createElement('span');
      labelEl.className = 'hud-label';
      row.appendChild(labelEl);

      row.addEventListener('click', () => {
        if (typeof this.onPixelatedIndicatorClick === 'function') this.onPixelatedIndicatorClick(def.highlightKey);
      });

      this.root.appendChild(row);
      return { def, row, labelEl };
    });
  }

  /**
   * Indicador "modo pixelizado ativo" (ver appSettings.disableAntialiasing,
   * settings.js): escondido a maior parte do tempo, só aparece enquanto a
   * opção está ligada — usa o MESMO ícone (PIXELATED_MODE_ICON_SVG,
   * settings.js) mostrado ao lado da opção correspondente na janela de
   * Configurações, pra ficar fácil associar os dois. Visibilidade
   * atualizada a cada quadro em update(), abaixo (appSettings pode mudar a
   * qualquer momento, sem precisar recriar o HUD).
   *
   * Clicável (ver ".hud-pixelated-row" reativando "pointer-events", já que
   * o HUD inteiro tem "pointer-events: none" por padrão — mesmo mecanismo
   * já usado por ".hud-speed-row"): dispara this.onPixelatedIndicatorClick,
   * se alguém tiver ligado esse callback (ver main.js, que aponta direto
   * pra mesma ação do botão "Configurações" da barra lateral) — vai direto
   * pra Configurações sem precisar procurar o botão.
   */
  _createPixelatedIndicator() {
    const row = document.createElement('div');
    row.className = 'hud-row hud-pixelated-row';
    row.style.display = 'none';
    row.title = 'Antialiasing desabilitado (visual "pixelizado") — clique para ir às Configurações';

    const iconEl = document.createElement('span');
    iconEl.className = 'hud-pixelated-icon';
    iconEl.innerHTML = typeof PIXELATED_MODE_ICON_SVG !== 'undefined' ? PIXELATED_MODE_ICON_SVG : '';
    row.appendChild(iconEl);

    const labelEl = document.createElement('span');
    labelEl.className = 'hud-label';
    labelEl.textContent = 'Pixelizado';
    row.appendChild(labelEl);

    row.addEventListener('click', () => {
      if (typeof this.onPixelatedIndicatorClick === 'function') this.onPixelatedIndicatorClick();
    });

    this.root.appendChild(row);
    this._pixelatedRow = row;
  }

  /**
   * v0.195: aviso de CURTO-CIRCUITO (Vcc encostando no GND, ou fontes
   * diferentes encostadas uma na outra — ver MotorCircuito.emCurtoCircuito,
   * motor-simulacao.js). Fica escondido até acontecer.
   */
  _createShortCircuitIndicator() {
    const row = document.createElement('div');
    row.className = 'hud-row hud-pixelated-row';
    row.style.display = 'none';
    row.title = 'Há um caminho sem resistência entre tensões diferentes (ex.: Vcc ligado direto no GND). '
      + 'Num circuito de verdade a corrente seria enorme: revise os fios e contatos fechados.';

    const iconEl = document.createElement('span');
    iconEl.className = 'hud-pixelated-icon';
    iconEl.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14"><polygon points="13,2 5,14 11,14 10,22 19,9 13,9" fill="#ff5252"/></svg>';
    row.appendChild(iconEl);

    const labelEl = document.createElement('span');
    labelEl.className = 'hud-label';
    labelEl.style.color = '#ff8a80';
    labelEl.textContent = 'Curto-circuito';
    row.appendChild(labelEl);

    this.root.appendChild(row);
    this._shortCircuitRow = row;
  }

  /**
   * Barra "Ativando otimizações em X.Xs..." (ver appSettings.autoOptimizeOnLowFps
   * /autoOptimizeSustainSeconds, settings.js, e setupAutoPerformanceOptimizer,
   * main.js): fica ESCONDIDA a maior parte do tempo — só aparece quando o FPS
   * medido está de fato abaixo do limite configurado, enchendo da esquerda
   * pra direita conforme o tempo sustentado abaixo do limite se aproxima do
   * limite configurável. Também reaproveitada (ver "reverting" em
   * setAutoOptimizeProgress, abaixo) para o caso contrário: FPS recuperado o
   * bastante por tempo suficiente, com as otimizações automáticas prestes a
   * DESLIGAR sozinhas e voltar tudo ao que estava antes.
   */
  _createAutoOptimizeBar() {
    const row = document.createElement('div');
    row.className = 'hud-row hud-autoopt-row';
    row.style.display = 'none';

    // Linha de cima: texto (vermelho/verde, ver setAutoOptimizeProgress) +
    // botão de atalho — pedido do usuário: "enquanto a mensagem em vermelho
    // ou a mensagem em verde aparecerem... o botão deve ser colocado junto,
    // ali mesmo, não só na notificação" (mesmo botão que a notificação já
    // tinha — task #299/#230 — agora também aqui, ao lado do próprio aviso).
    const labelRow = document.createElement('div');
    labelRow.className = 'hud-autoopt-label-row';

    const labelEl = document.createElement('span');
    labelEl.className = 'hud-autoopt-label';
    labelEl.textContent = 'FPS baixo — otimizando em breve...';
    labelRow.appendChild(labelEl);

    // "pointer-events: auto" próprio (o HUD inteiro tem pointer-events: none
    // — ver comentário em _createSpeedControl, acima — só elementos
    // interativos específicos reativam) — mesmo botão/destino de
    // "Abrir configuração" na notificação: settingsAction.onInvoke
    // (repassado de fora via this.onAutoOptimizeShortcutClick, mesmo padrão
    // de this.onPixelatedIndicatorClick).
    const shortcutBtn = document.createElement('button');
    shortcutBtn.type = 'button';
    shortcutBtn.className = 'hud-autoopt-shortcut-btn';
    shortcutBtn.title = 'Ativar otimizações automaticamente com FPS baixo';
    // Mesmo ícone (estrela) usado nas Configurações ao lado de "Ativar
    // otimizações automaticamente com FPS baixo" (ver AUTO_OPT_ICON_SVG,
    // settings.js) — pedido do usuário: "acrescente a esse botão o ícone do
    // recurso lá nas configurações", pra ficar claro de imediato pra qual
    // opção esse atalho leva, sem precisar ler o texto do botão.
    shortcutBtn.innerHTML = `${typeof AUTO_OPT_ICON_SVG !== 'undefined' ? AUTO_OPT_ICON_SVG : ''}<span>Configurar</span>`;
    shortcutBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof this.onAutoOptimizeShortcutClick === 'function') this.onAutoOptimizeShortcutClick();
    });
    labelRow.appendChild(shortcutBtn);
    row.appendChild(labelRow);

    const track = document.createElement('div');
    track.className = 'hud-autoopt-track';
    const fill = document.createElement('div');
    fill.className = 'hud-autoopt-fill';
    track.appendChild(fill);
    row.appendChild(track);

    this.root.appendChild(row);
    this._autoOptimizeRow = row;
    this._autoOptimizeFill = fill;
    this._autoOptimizeLabel = labelEl;
  }

  /**
   * Atualiza a barra de progresso do auto-otimizador (ver
   * setupAutoPerformanceOptimizer, main.js): "progress" de 0 a 1 (fração do
   * tempo configurado já decorrida), "active" true enquanto contando de
   * verdade agora (esconde a linha inteira quando false — nada de barra
   * "zerada" à mostra o tempo todo). "reverting" (opcional, padrão false)
   * troca o texto/cor da barra: false = "vai LIGAR as otimizações" (FPS
   * baixo demais), true = "vai DESLIGAR as otimizações" (FPS já recuperado
   * por tempo suficiente, com histerese — ver comentário grande em
   * setupAutoPerformanceOptimizer, main.js).
   */
  setAutoOptimizeProgress(progress, active, reverting = false) {
    if (!this._autoOptimizeRow) return;
    this._autoOptimizeRow.style.display = active ? 'flex' : 'none';
    if (active) {
      this._autoOptimizeFill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
      if (this._autoOptimizeLabel) {
        this._autoOptimizeLabel.textContent = reverting
          ? 'FPS recuperado — voltando ao normal em breve...'
          : 'FPS baixo — otimizando em breve...';
      }
      this._autoOptimizeRow.classList.toggle('hud-autoopt-row-reverting', reverting);
    }
  }

  /**
   * Controle de velocidade/pausa da simulação: um botão de play/pause mais
   * um slider (5% a 2000%), dentro do próprio painel do HUD. O HUD inteiro
   * tem "pointer-events: none" (ver style.css — os números não devem
   * atrapalhar cliques na grade por baixo), mas esta linha específica
   * reativa "pointer-events: auto" só nela, pro botão/slider funcionarem
   * normalmente sem precisar de um painel novo/separado.
   */
  _createSpeedControl() {
    const row = document.createElement('div');
    row.className = 'hud-row hud-speed-row';

    const pauseBtn = document.createElement('button');
    pauseBtn.type = 'button';
    pauseBtn.className = 'hud-pause-btn';
    pauseBtn.title = 'Pausar/retomar a simulação';
    row.appendChild(pauseBtn);

    const updatePauseIcon = () => {
      pauseBtn.innerHTML = window._simulationPaused ? HUD_PLAY_ICON_SVG : HUD_PAUSE_ICON_SVG;
      pauseBtn.title = window._simulationPaused ? 'Retomar a simulação' : 'Pausar a simulação';
    };
    updatePauseIcon();
    // v0.192: a pausa também pode ser acionada pelo rodapé (ver view-modes.js) — mantém este ícone em dia.
    window.addEventListener('rele-pausa', updatePauseIcon);

    // Congela/retoma o relógio da simulação (ver window._simulationPaused,
    // acima) — não é a mesma coisa que "Ativar animação" (engine.
    // simulationActive): pausar só para o TEMPO de passar para o
    // CircuitSimulator, sem desligar energia nenhuma; o estado inteiro
    // (armProgress de cada relé, tensão de cada terminal) fica congelado
    // exatamente como estava, pronto para continuar de onde parou.
    pauseBtn.addEventListener('click', () => {
      window._simulationPaused = !window._simulationPaused;
      updatePauseIcon();
      window.dispatchEvent(new Event('rele-pausa'));
    });

    const labelEl = document.createElement('span');
    labelEl.className = 'hud-label';
    labelEl.textContent = 'Velocidade';
    row.appendChild(labelEl);

    // Degraus em vez de uma escala reta: dá para ir da câmera lenta (5%) até 20× o tempo real no mesmo controle.
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'hud-speed-slider';
    slider.min = '0';
    slider.max = String(HUD_VELOCIDADES.length - 1);
    slider.step = '1';
    slider.value = String(HUD_VELOCIDADES.reduce((m, v, i) => (Math.abs(v - window._simulationTimeScale * 100) < Math.abs(HUD_VELOCIDADES[m] - window._simulationTimeScale * 100) ? i : m), 0));
    slider.title = 'Velocidade da simulação: de 5% (câmera lenta) a 2000%. Duplo-clique volta a 100%.';
    row.appendChild(slider);

    const valueEl = document.createElement('span');
    valueEl.className = 'hud-value hud-speed-value';
    row.appendChild(valueEl);
    this._speedValueEl = valueEl; // update() acrescenta a velocidade real quando a máquina não acompanha a pedida

    const mostrar = () => { valueEl._texto = `${Math.round(window._simulationTimeScale * 100)}%`; valueEl.textContent = valueEl._texto; };
    const aplicar = () => { window._simulationTimeScale = HUD_VELOCIDADES[Number(slider.value)] / 100; mostrar(); };
    mostrar();
    slider.addEventListener('input', aplicar);
    slider.addEventListener('dblclick', () => { slider.value = String(HUD_VELOCIDADES.indexOf(100)); aplicar(); });

    this.root.appendChild(row);
  }

  /**
   * O HUD cresce quando ganha um aviso novo e cobria o painel de baixo. Se um
   * painel ficou por baixo de outro, desce só o necessário (nunca sobe de volta:
   * ligar e desligar um painel não reorganiza os outros). Quem a pessoa arrastou
   * fica onde ela pôs.
   */
  _desencostarPaineis() {
    const pilha = [this.root, this._perfDebugPanel, document.getElementById('minimap-panel')].filter((p) => p && p.getClientRects().length);
    for (let i = 1; i < pilha.length; i++) {
      const p = pilha[i]; if (p._userDragged) continue; const r = p.getBoundingClientRect(); let topo = r.top;
      for (const q of pilha.slice(0, i).map((x) => x.getBoundingClientRect())) if (q.left < r.right && q.right > r.left && q.top < topo + r.height && q.bottom > topo) topo = q.bottom + 8;
      if (topo > r.top && topo + r.height < window.innerHeight) p.style.top = `${topo}px`;
    }
  }

  /** Botão "Debug barramento", o mesmo que F9 (ver _renderBusDebugOverlay, barramento.js). O estado aceso/apagado dele é acertado em update(). */
  _createBusDebugToggle() {
    const row = document.createElement('div');
    row.className = 'hud-row hud-busdebug-row';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-busdebug-btn';
    btn.title = 'Mostra, por cima de cada barramento, os vértices, os trechos (comprimento e ângulo), os ramos e as derivações (F9)';
    btn.textContent = 'Debug barramento (F9)';
    btn.addEventListener('click', () => {
      if (typeof toggleBusDebugOverlay !== 'function') return;
      const ligado = toggleBusDebugOverlay();
      btn.classList.toggle('hud-busdebug-btn-active', ligado);
      if (this._engineRef && typeof this._engineRef.requestRender === 'function') {
        this._engineRef.requestRender('bus-debug-toggle');
      }
    });
    row.appendChild(btn);

    this.root.appendChild(row);
    this._busDebugBtn = btn;
  }

  _createField(key, label, initialValue = '--') {
    const row = document.createElement('div');
    row.className = 'hud-row';

    const labelEl = document.createElement('span');
    labelEl.className = 'hud-label';
    labelEl.textContent = label;

    const valueEl = document.createElement('span');
    valueEl.className = 'hud-value';
    valueEl.textContent = initialValue;

    row.appendChild(labelEl);
    row.appendChild(valueEl);
    this.root.appendChild(row);

    this.fields[key] = valueEl;
    // Guardado à parte (não só o valueEl) — usado por update() para
    // esconder campos secundários inteiros (não só o texto) com o "Modo de
    // apresentação 'drasticamente simplificado'" ligado (ver
    // appSettings.simplifiedPresentationMode, settings.js).
    if (!this._fieldRows) this._fieldRows = {};
    this._fieldRows[key] = row;
  }

  update(dt, engine) {
    // Guardado para o clique do botão "Debug barramento" poder pedir um
    // redesenho (ver _createBusDebugToggle, acima) sem precisar receber o
    // "engine" de nenhuma outra forma — este método já roda a cada quadro,
    // então a referência está sempre fresca.
    this._engineRef = engine;

    // v0.195: mouse e zoom acompanham cada quadro (e só escrevem quando mudam);
    // o resto — contagens, indicadores, painel de depuração — é refeito 5 vezes
    // por segundo. Reescrever o HUD inteiro a cada quadro custava ~1,5 ms e
    // obrigava o navegador a repintá-lo por cima da grade.
    const escreve = (el, texto) => { if (el && el._texto !== texto) { el._texto = texto; el.textContent = texto; } };
    if (!(typeof appSettings !== 'undefined' && appSettings.simplifiedPresentationMode)) {
      const p = engine.screenToWorld(engine.mouse.x, engine.mouse.y);
      escreve(this.fields.mouse, `${Math.round(engine.mouse.x)}, ${Math.round(engine.mouse.y)} px  (${p.x.toFixed(1)}, ${p.y.toFixed(1)} un)`);
    }
    escreve(this.fields.zoom, `${Math.round(engine.camera.scale * 100)}%`);
    this._esperaMs = (this._esperaMs || 0) - dt * 1000;
    if (this._esperaMs > 0) return;
    this._esperaMs = 200;

    // Botão "Debug barramento" (ver _createBusDebugToggle, acima): a classe
    // "ativo" é sincronizada aqui, todo quadro, com o estado de verdade
    // (isBusDebugOverlayEnabled) — assim o F9 (Engine._setupInput,
    // engine.js) e este botão nunca desencontram entre si, nenhum dos dois
    // precisa avisar o outro na hora.
    if (this._busDebugBtn) {
      const ligado = typeof isBusDebugOverlayEnabled === 'function' && isBusDebugOverlayEnabled();
      this._busDebugBtn.classList.toggle('hud-busdebug-btn-active', ligado);
    }

    // Visibilidade do HUD inteiro (ver "x" de fechar / ícone "HUD" na barra
    // superior, registerTogglablePanel — task #255). Continua computando os
    // campos normalmente mesmo escondido (custo desprezível e mantém tudo
    // já atualizado assim que reaberto).
    if (typeof appSettings !== 'undefined') {
      this.root.style.display = appSettings.showHud === false ? 'none' : '';
    }

    // "Modo de apresentação 'drasticamente simplificado'" (ver
    // appSettings.simplifiedPresentationMode, settings.js): esconde os
    // campos "Projeto"/"Mouse" inteiros (não só o texto) — atualizados a
    // CADA quadro mesmo sem ninguém olhando pra eles, então poupa também o
    // custo de montar as duas strings a cada quadro, não só o de exibir.
    const simplifiedPresentation = typeof appSettings !== 'undefined' && !!appSettings.simplifiedPresentationMode;
    if (this._fieldRows) {
      if (this._fieldRows.project) this._fieldRows.project.style.display = simplifiedPresentation ? 'none' : '';
      if (this._fieldRows.mouse) this._fieldRows.mouse.style.display = simplifiedPresentation ? 'none' : '';
    }
    if (!simplifiedPresentation) {
      escreve(this.fields.project, window._loadedProjectName || '');
    }

    const { fps } = engine;
    escreve(this.fields.fps, `${Math.round(fps)}`);
    if (this._speedValueEl) {
      const pedida = window._simulationTimeScale; const real = engine._simulador && engine.simulationActive && !window._simulationPaused ? engine._simulador.velocidadeReal : pedida;
      escreve(this._speedValueEl, real < pedida * 0.85 ? `${Math.round(pedida * 100)}% → ${Math.round(real * 100)}%` : `${Math.round(pedida * 100)}%`);
    }

    // Conta só os componentes de verdade colocados na grade (CustomComponentObject
    // — ver tools.js), sem contar fios (WireObject) nem nós (GridNode).
    // Só reconta quando a quantidade de objetos muda.
    if (this._contados !== engine.objects.length || this._contadosDe !== engine.objects) {
      this._contados = engine.objects.length; this._contadosDe = engine.objects;
      escreve(this.fields.components, `${engine.objects.reduce((n, o) => n + (o instanceof CustomComponentObject ? 1 : 0), 0)}`);
    }

    // Indicador "modo pixelizado" (ver _createPixelatedIndicator, acima) —
    // typeof appSettings guard: hud.js carrega ANTES de settings.js/main.js
    // (ver index.html), mas update() só roda depois da página inteira já
    // ter carregado (loop de animação, ver Engine.start), então a variável
    // já existe de verdade a essa altura; o guard é só para nunca quebrar
    // caso este arquivo seja usado sozinho, fora do app completo.
    if (this._pixelatedRow) {
      const pixelated = typeof appSettings !== 'undefined' && !!appSettings.disableAntialiasing;
      this._pixelatedRow.style.display = pixelated ? 'flex' : 'none';
    }

    // Aviso de curto-circuito (ver _createShortCircuitIndicator, acima) —
    // depende do circuito, não de nenhuma opção.
    if (this._shortCircuitRow) {
      const motor = engine._motorCircuito;
      const curto = !!motor && motor.emCurtoCircuito();
      this._shortCircuitRow.style.display = curto ? 'flex' : 'none';
      if (curto && !this._estavaEmCurto && typeof notificationCenter !== 'undefined' && notificationCenter) {
        notificationCenter.notify('Curto-circuito: tensões diferentes estão ligadas sem resistência nenhuma entre elas (ex.: Vcc direto no GND).');
      }
      this._estavaEmCurto = curto;
    }

    // Indicadores de "Desempenho avançado" (ver _createPerfIndicators, acima)
    // — mesmo guard de appSettings (settings.js carrega depois de hud.js).
    if (this._perfIndicatorRows && typeof appSettings !== 'undefined') {
      this._perfIndicatorRows.forEach(({ def, row, labelEl }) => {
        const active = def.active(appSettings);
        row.style.display = active ? 'flex' : 'none';
        if (active) labelEl.textContent = def.text(appSettings);
      });
    }

    this._desencostarPaineis();

    // Painel "Depuração de desempenho" (ver _createPerfDebugOverlay, acima)
    // — só lê números que o próprio Engine/CircuitSimulator já mantêm
    // atualizados de qualquer forma (nenhum cálculo extra escondido aqui só
    // porque o painel está aberto).
    if (this._perfDebugPanel && typeof appSettings !== 'undefined') {
      const on = !!appSettings.showPerfDebugOverlay;
      this._perfDebugPanel.style.display = on ? 'block' : 'none';
      if (on) {
        // Reposiciona logo abaixo do HUD principal — só ATÉ a primeira vez
        // que a posição inicial é calculada (ver "_perfDebugAutoPositioned",
        // abaixo) OU até a pessoa arrastar o painel manualmente (ver
        // "_perfDebugDragged", _createPerfDebugOverlay, acima). Antes, isto
        // recalculava A CADA quadro (pra acompanhar a altura do HUD mudando
        // sozinha) — mas isso também fazia o painel "pular" de posição
        // sempre que o PRÓPRIO HUD fosse desligado/religado pelo ícone da
        // barra superior (".panel-icon-bar"): com o HUD escondido,
        // "getBoundingClientRect()" vira 0,0,0,0, e o painel saltava pro
        // canto — bug do mesmo tipo do relatado pelo usuário sobre o
        // minimapa ("elas não precisam se reorganizar ao ativar e
        // desativar elas", ver minimap.js). Calcular só uma vez (na
        // primeira vez que este painel liga) resolve os dois casos: a
        // altura variável do HUD normal já é capturada nesse primeiro
        // instante, e ligar/desligar QUALQUER painel depois não afeta mais
        // esta posição.
        if (!this._perfDebugPanel._userDragged && !this._perfDebugAutoPositioned) {
          const hudRect = this.root.getBoundingClientRect();
          this._perfDebugPanel.style.top = `${hudRect.bottom + 8}px`;
          this._perfDebugAutoPositioned = true;
        }
        const r = this._perfDebugRows;
        const total = typeof engine._lastFrameObjectCount === 'number' ? engine._lastFrameObjectCount : engine.objects.length;
        const visible = typeof engine._lastFrameVisibleCount === 'number' ? engine._lastFrameVisibleCount : total;
        r.fps.textContent = `${Math.round(fps)}`;
        r.selection.textContent = `${engine.objects.filter((o) => o && o.selected).length}`;
        r.objects.textContent = `${total}`;
        r.visible.textContent = `${visible}`;
        r.culled.textContent = `${Math.max(0, total - visible)}`;
        r.staticCache.textContent = appSettings.enableStaticLayerCache ? 'ligada' : 'desligada';
        r.staticRebuilds.textContent = appSettings.enableStaticLayerCache
          ? `${engine._staticLayerRebuildCount || 0}`
          : '--';
        r.path2d.textContent = (appSettings.enablePath2DBatching && engine._path2DBatch)
          ? `${engine._path2DBatch.size}`
          : '--';
        r.codegen.textContent = appSettings.codegenMode && appSettings.codegenMode !== 'none'
          ? (appSettings.codegenMode === 'generated' ? 'código gerado' : 'agrupado')
          : 'padrão (if/else)';
        r.hoverChanges.textContent = `${window._hoverChangeCount || 0}`;
        r.simSkipped.textContent = `${window._simOnDemandSkipped || 0}`;
        r.zoomBufferRebuilds.textContent = `${window._zoomBufferRebuilds || 0}`;

        // Ranking do profiler (ver PerfProfiler, engine.js) — só populado
        // enquanto "Modo de depuração (perfil de funções)" também estiver
        // ligado (appSettings.enablePerfProfiler, settings.js); mostra o
        // painel de números de sempre mesmo sem ele, então as duas opções
        // são independentes de propósito (o painel "de sempre" é
        // praticamente de graça; o profiler tem um custo próprio — ver
        // tooltip da opção).
        const profilerOn = !!appSettings.enablePerfProfiler && typeof PerfProfiler !== 'undefined';
        this._perfProfilerSection.style.display = profilerOn ? 'block' : 'none';
        if (profilerOn) {
          const ranking = PerfProfiler.ranking().slice(0, 14); // top 14 — o suficiente sem afogar o painel
          const maxTotal = ranking.length ? ranking[0].totalMs : 0;
          const seenLabels = new Set();
          ranking.forEach((item) => {
            seenLabels.add(item.label);
            const entry = this._perfProfilerRowEls.get(item.label) || this._createPerfProfilerRow(item.label);
            entry.row.style.display = 'flex';
            const pct = maxTotal > 0 ? (item.totalMs / maxTotal) * 100 : 0;
            entry.barFill.style.width = `${pct}%`;
            entry.valueEl.textContent = `${item.avgMsPerFrame.toFixed(2)}ms/q`;
            entry.row.title = `${item.label} — total: ${item.totalMs.toFixed(0)}ms em ${item.frames} quadro(s) `
              + `(${item.calls} chamada(s)), média: ${item.avgMsPerFrame.toFixed(3)}ms/quadro`;
            // Minigráfico (sparkline): últimos quadros do histórico, escala
            // vertical relativa ao MAIOR valor da própria série (não do
            // ranking inteiro) — cada linha mostra sua PRÓPRIA variação ao
            // longo do tempo, não uma comparação absoluta com as outras
            // (isso já é o papel da barra horizontal, acima).
            const hist = item.history;
            if (hist.length > 1) {
              const localMax = Math.max(...hist, 0.001);
              const stepX = 60 / (hist.length - 1);
              const points = hist.map((v, i) => `${(i * stepX).toFixed(1)},${(20 - (v / localMax) * 19).toFixed(1)}`).join(' ');
              entry.sparkLine.setAttribute('points', points);
            }
          });
          // Linhas de labels que sumiram do ranking atual (ex.: reset,
          // ou o profiler acabou de ser ligado e ainda não tem histórico
          // suficiente) ficam escondidas, não removidas — evita recriar o
          // DOM à toa se o label voltar a aparecer no quadro seguinte.
          this._perfProfilerRowEls.forEach((entry, label) => {
            if (!seenLabels.has(label)) entry.row.style.display = 'none';
          });
        }
      }
    }
  }
}
