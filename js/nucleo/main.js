/**
 * main.js
 * Define a grade de pontos como um "objeto de cena" e inicializa o motor.
 */

class DotGrid {
  constructor({ spacing = 10, dotRadius = 1.5, color = '#555', minPixelSpacing = 12 } = {}) {
    this.spacing = spacing;
    this.dotRadius = dotRadius;
    this.color = color;
    // Espaçamento mínimo em pixels de tela entre pontos. Evita que, com
    // zoom muito reduzido, a grade renderize dezenas de milhares de pontos
    // e derrube o FPS.
    this.minPixelSpacing = minPixelSpacing;
  }

  update(dt, engine) {
    // A grade em si é estática: nada para atualizar por enquanto.
    // (ponto de extensão para animações futuras)
  }

  /**
   * Nível de detalhe adaptativo: quando o zoom reduz o espaçamento na tela
   * abaixo do mínimo legível/performático, aumenta o espaçamento no espaço
   * do mundo (múltiplos de 5, como réguas de editores gráficos) até voltar
   * a ficar acima do limiar. Mantém o número de pontos desenhados limitado
   * independente do nível de zoom.
   */
  _effectiveSpacing(camera) {
    let worldSpacing = this.spacing;
    let pixelSpacing = worldSpacing * camera.scale;

    while (pixelSpacing < this.minPixelSpacing) {
      worldSpacing *= 5;
      pixelSpacing = worldSpacing * camera.scale;
    }

    return pixelSpacing;
  }

  /**
   * v0.195: desenha UMA linha de pontos numa tira à parte e a repete para
   * baixo. Antes eram milhares de círculos por quadro: até 22 ms numa grade
   * VAZIA (medido sem placa de vídeo), mais caro que todo o resto.
   */
  render(ctx, camera, canvas) {
    const spacing = this._effectiveSpacing(camera);
    const radius = Math.max(0.5, this.dotRadius * Math.sqrt(camera.scale));

    const startX = ((camera.x % spacing) + spacing) % spacing;
    const startY = ((camera.y % spacing) + spacing) % spacing;

    const height = Math.ceil(radius * 2) + 2;
    const key = `${spacing}|${startX}|${canvas.width}`;
    if (this._stripKey !== key) {
      this._stripKey = key;
      if (!this._strip) this._strip = document.createElement('canvas');
      this._strip.width = canvas.width;
      this._strip.height = height;
      const g = this._strip.getContext('2d');
      g.fillStyle = this.color;
      g.beginPath();
      for (let x = startX; x < canvas.width; x += spacing) {
        g.moveTo(x + radius, height / 2);
        g.arc(x, height / 2, radius, 0, Math.PI * 2);
      }
      g.fill();
    }
    for (let y = startY; y < canvas.height; y += spacing) ctx.drawImage(this._strip, 0, Math.round(y - height / 2));
  }
}

const notificationCenter = new NotificationCenter();
notificationCenter.notify('Página carregada.');

// Configurações do app (settings.js) — objeto em memória, sempre volta ao
// padrão ("Salvar sessão" = não) a cada carregamento da página, já que este
// projeto não usa localStorage. PRECISA vir ANTES de "new Engine(canvas)"
// logo abaixo: o construtor do Engine já chama _setupCanvasResize/resize()
// na hora (para acertar o tamanho do canvas antes do primeiro quadro), e
// essa função lê "appSettings.disableAntialiasing" (ver engine.js) — como
// "appSettings" é declarado com const, referenciar essa variável (mesmo só
// com "typeof") ANTES desta linha rodar lançaria um ReferenceError (zona
// morta temporal), não simplesmente "undefined".
const appSettings = createAppSettings();

const canvas = document.getElementById('grid');
const engine = new Engine(canvas);

engine.add(new DotGrid());
// Referência guardada (não só engine.add) porque setupAutoPerformanceOptimizer
// (mais abaixo) precisa chamar hud.setAutoOptimizeProgress diretamente a cada
// verificação de FPS, para encher a barrinha "FPS baixo — otimizando em
// breve..." no HUD.
const hud = engine.add(new Hud(document.body));
engine.add(new CircuitSimulator());
// Destaque de "hover" (ver comentário grande em HoverHighlighter, tools.js,
// e no campo "hoverHighlighter" do construtor do Engine, engine.js) — NÃO
// via engine.add (não é um objeto de cena normal, precisa desenhar sempre
// por cima de tudo, mesmo do que for colocado depois dele).
engine.hoverHighlighter = new HoverHighlighter();

// Enquanto a simulação está ativa, um clique numa "chave" liga/desliga
// (kind: "switch") alterna seu estado — antes de qualquer ferramenta ativa
// tratar o clique (ver engine.js). Outros componentes não reagem ao clique.
engine.onSimulationClick = (worldPos) => {
  const obj = hitTestPlacedComponent(engine, worldPos.x, worldPos.y);
  return !!obj && acionarComponente(obj, engine, worldPos.y - obj.y);
};

/** Ação de alternância (botão "Ativar animação"): liga/desliga engine.simulationActive. */
function createSimulationToggleAction(targetEngine) {
  return {
    id: 'toggle-simulation',
    label: 'Ativar animação (simular chaves e relés)',
    isToggle: true,
    active: false,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <polygon points="6,3 6,21 20,12" fill="none" stroke="#8bc34a" stroke-width="1.5" stroke-linejoin="round"/>
      </svg>`,
    onToggle: (engineRef, active) => {
      targetEngine.simulationActive = active;
      notificationCenter.notify(active ? 'Animação ativada.' : 'Animação desativada.');
    },
  };
}

// "appSettings" já foi declarado mais acima (antes de "new Engine(canvas)")
// — ver o comentário grande lá em cima para o motivo.

const componentEditor = new ComponentEditor();

/**
 * Catálogo de TODOS os componentes conhecidos (de fábrica, via
 * component-toolbar-*.js, e qualquer um criado/carregado depois) — ao
 * contrário da barra lateral (só os HABILITADOS — ver
 * componentSidebarEnabled/DEFAULT_SIDEBAR_COMPONENT_NAMES abaixo), este
 * array tem TODOS, habilitados ou não. Usado pela janela "Componentes" (ver
 * openComponentCatalogDialog) para listar e permitir habilitar/desabilitar
 * cada um, sem precisar ficar com "componentes demais na barra lateral" o
 * tempo todo. Mantido em sincronia com registerComponent (mais abaixo): todo
 * componente registrado entra aqui (se ainda não estivesse).
 */
const componentCatalog = [];

/** id -> definition, atalho para achar um componente do catálogo pelo id (usado pela janela "Componentes"). */
const componentCatalogById = new Map();

/**
 * Nomes (definition.name), NESTA ORDEM EXATA, dos componentes que já nascem
 * HABILITADOS na barra lateral, ao abrir a página — pedido explícito do
 * usuário, pra não começar com "componentes demais" na barra. Todos os
 * demais componentes de fábrica continuam no catálogo (ver acima), só que
 * DESABILITADOS até o usuário marcá-los, um por um, na janela "Componentes".
 */
const DEFAULT_SIDEBAR_COMPONENT_NAMES = [
  'Seta', 'Linha (curva)', 'Retângulo', 'Elipse', 'Texto', 'Fonte', 'Chave liga/desliga', 'Vcc', 'GND', 'Lâmpada', 'LED',
  'Relé2 (ícone)', 'Terminal', 'Diodo', 'Resistor', 'Porta E', 'Porta OU', 'Porta NÃO',
];

/**
 * id -> true/false: este componente aparece na barra lateral AGORA? Em
 * memória (reinicia no padrão a cada carregamento da página — mesma
 * filosofia de appSettings, este projeto não usa localStorage). Carregar uma
 * sessão salva que use um componente hoje desabilitado o reabilita de volta
 * (ver registerComponent — se o projeto usa a peça, faz sentido ela
 * reaparecer na barra, em vez de ficar "escondida" sem explicação).
 */
const componentSidebarEnabled = new Map();

/** Sugere o próximo nome padrão: "Novo componente", "Novo componente (2)", ... */
function nextDefaultComponentName() {
  const base = 'Novo componente';
  const existing = new Set(
    toolbar.tools.filter((t) => t instanceof CustomComponentTool).map((t) => t.label),
  );
  if (!existing.has(base)) return base;
  let n = 2;
  while (existing.has(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}

/** Cria uma ferramenta de componente personalizado com suporte a edição posterior. */
function makeEditableComponentTool(definition) {
  // "Seta" (kind "arrow-shape" — ver component-toolbar-seta.js) usa uma
  // ferramenta PRÓPRIA (ArrowDrawTool, tools.js): em vez do clique único de
  // CustomComponentTool (só posiciona a peça de fábrica), ela se comporta
  // como uma ferramenta de desenho de verdade — aperta o botão esquerdo,
  // arrasta (define a direção/comprimento em qualquer ângulo) e solta.
  // "Linha (curva)" (kind "bezier-line" — ver component-toolbar-linha.js)
  // usa a mesma ideia da "Seta" acima: uma ferramenta de DESENHO de verdade
  // (LineDrawTool, tools.js) em vez do clique único de CustomComponentTool —
  // aperta, arrasta (define as duas EXTREMIDADES) e solta; a curvatura em si
  // (as duas alças do meio) é ajustada DEPOIS, arrastando os 4 pontos de
  // controle na própria grade (ver MoveComponentTool/SelectComponentTool —
  // hitTestBezierHandle).
  // "Retângulo"/"Elipse" (kind "rect-shape"/"ellipse-shape" — ver
  // component-toolbar-retangulo.js/component-toolbar-elipse.js) usam a
  // mesma ideia de ferramenta de DESENHO de verdade (BoxDrawTool, tools.js):
  // aperta, arrasta (define o TAMANHO exato, canto a canto) e solta.
  const tool = definition.kind === 'arrow-shape' ? new ArrowDrawTool(definition)
    : definition.kind === 'bezier-line' ? new LineDrawTool(definition)
    : (definition.kind === 'rect-shape' || definition.kind === 'ellipse-shape') ? new BoxDrawTool(definition)
    : new CustomComponentTool(definition);
  tool.editable = true;
  tool.onEdit = () => {
    componentEditor.openForEdit(tool.definition, (updatedDefinition) => {
      updatedDefinition.editado = true; // ver resolveLoadedDefinition: senão, desfazer ou reabrir o projeto traria de volta o de fábrica
      registerComponent(updatedDefinition);
      notificationCenter.notify(`Componente "${updatedDefinition.name}" atualizado.`);
    });
  };
  return tool;
}

/**
 * Registra um componente na barra lateral: se já existe um botão com o
 * mesmo id, atualiza esse botão no lugar (evita duplicar); senão, cria um
 * novo. Também garante que ele esteja no CATÁLOGO (ver componentCatalog
 * acima) e marcado como HABILITADO na barra (componentSidebarEnabled) — quem
 * quiser tirá-lo da barra sem apagar o modelo usa a janela "Componentes"
 * (ver openComponentCatalogDialog), que chama toolbar.removeTool diretamente
 * em vez de passar por aqui.
 */
function registerComponent(definition) {
  if (!definition) return;

  // Barramento (kind "busbar", ver js/barramento/barramento.js — v0.191): cada
  // barramento colocado na grade tem a sua PRÓPRIA definição (traçado, vias,
  // derivações). Ela só precisa ser achada pelo id na hora de salvar/reabrir
  // (componentCatalogById) — não vira botão da barra lateral nem item da
  // janela "Componentes", senão cada barramento desenhado criaria um botão.
  if (definition.kind === 'busbar') {
    definition.hideVoltages = true; // vias juntas demais para um número em cada: as energizadas aparecem acesas
    componentCatalogById.set(definition.id, definition);
    return;
  }

  const existingTool = toolbar.tools.find((t) => t.id === definition.id);
  if (existingTool instanceof CustomComponentTool) {
    existingTool.definition = definition;
    // Cache de definições rotacionadas (ver rotateComponentDefinition,
    // tools.js) invalidado: foi calculado em cima da definição ANTIGA, e
    // precisa ser refeito a partir da nova (o ângulo escolhido — 0..3 — não
    // muda, só a base sobre a qual ele é aplicado).
    existingTool._rotatedCache = [definition, null, null, null];
    existingTool.icon = buildComponentIconSvg(definition);
    existingTool.label = definition.name;
    toolbar.refreshButton(existingTool);

    // Atualiza também os componentes desse tipo já colocados na grade — sem
    // isso, eles continuariam usando a definição antiga (de antes da edição),
    // o que fica bem visível quando o desenho vem de um script customizado
    // (ex.: editar o Relé e o que já está na grade não acompanhar a mudança).
    // Reaplica a MESMA rotação que cada instância já tinha (o.rotationSteps
    // — ver CustomComponentObject) em cima da definição nova, senão editar
    // o modelo desfaria o giro de qualquer instância já colocada girada.
    const byRotation = []; // uma definição por giro, compartilhada pelas instâncias
    engine.objects.forEach((o) => {
      if (o instanceof CustomComponentObject && o.definition.id === definition.id) {
        const r = o.rotationSteps || 0;
        if (!byRotation[r]) byRotation[r] = rotateComponentDefinition(definition, r);
        o.definition = byRotation[r];
      }
    });
    // A topologia elétrica cacheada (ver getCircuitTopology, tools.js) foi
    // montada em cima da definição ANTIGA de cada instância já colocada —
    // como o array "engine.objects" continua o MESMO (só o conteúdo de cada
    // ".definition" mudou, não quantos objetos existem), o cache não notaria
    // sozinho; este contador força a reconstrução na próxima vez que a rede
    // for calculada.
    window._topologyEditVersion = (window._topologyEditVersion || 0) + 1;
  } else {
    toolbar.addTool(makeEditableComponentTool(definition));
  }

  componentSidebarEnabled.set(definition.id, true);
  if (componentCatalogById.has(definition.id)) {
    // Já estava no catálogo (ex.: reabilitando pela janela "Componentes", ou
    // editando um já existente) — atualiza a entrada no lugar, sem duplicar.
    const idx = componentCatalog.findIndex((d) => d.id === definition.id);
    if (idx !== -1) componentCatalog[idx] = definition;
  } else {
    componentCatalog.push(definition);
  }
  componentCatalogById.set(definition.id, definition);
}

/**
 * Encontra um componente já carregado na barra que pareça ser "o mesmo" que
 * está sendo carregado agora: primeiro pelo id (mesmo arquivo/composição já
 * visto antes), e, se não achar, pelo nome (pode ter sido editado fora do
 * app e baixado de novo com um id diferente).
 */
function findExistingComponentTool(definition) {
  const byId = toolbar.tools.find((t) => t instanceof CustomComponentTool && t.id === definition.id);
  if (byId) return byId;

  const nameLower = definition.name.trim().toLowerCase();
  return toolbar.tools.find(
    (t) => t instanceof CustomComponentTool && t.label.trim().toLowerCase() === nameLower,
  ) || null;
}

/**
 * Ação de menu: abre a janela "Componentes" (ver showComponentCatalogDialog
 * abaixo) — lista TODOS os componentes do catálogo, com prévia e um
 * checkbox por item para escolher se ele aparece na barra lateral ou não.
 */
function createComponentCatalogAction() {
  return {
    id: 'component-catalog-action',
    label: 'Componentes',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <rect x="3.5" y="3.5" width="7" height="7" rx="1" fill="none" stroke="#ccc" stroke-width="1.6"/>
        <rect x="13.5" y="3.5" width="7" height="7" rx="1" fill="none" stroke="#ccc" stroke-width="1.6"/>
        <rect x="3.5" y="13.5" width="7" height="7" rx="1" fill="none" stroke="#ccc" stroke-width="1.6"/>
        <rect x="13.5" y="13.5" width="7" height="7" rx="1" fill="none" stroke="#ccc" stroke-width="1.6"/>
      </svg>`,
    onInvoke: () => showComponentCatalogDialog(),
  };
}

/**
 * Janela "Componentes": lista TODOS os componentes já conhecidos (de
 * fábrica ou criados/carregados depois — ver componentCatalog acima), cada
 * um com uma prévia DE VERDADE (renderComponentPreviewCanvas, tools.js — o
 * MESMO desenho que aparece na grade, inclusive os feitos só de script, ex.:
 * Lâmpada/LED/Relé2/portas lógicas) e um checkbox "aparece na barra
 * lateral". Marcar/desmarcar tem efeito NA HORA (sem precisar de um botão
 * "Aplicar"): adiciona/remove o botão correspondente na barra, chamando
 * registerComponent/toolbar.removeTool direto no listener "change".
 */
function showComponentCatalogDialog() {
  const overlay = document.createElement('div');
  overlay.className = 'choice-dialog-overlay';

  const panel = document.createElement('div');
  panel.className = 'choice-dialog-panel cc-panel';

  const titleEl = document.createElement('div');
  titleEl.className = 'choice-dialog-title';
  titleEl.textContent = 'Componentes';
  panel.appendChild(titleEl);

  const hint = document.createElement('div');
  hint.className = 'choice-dialog-message';
  hint.textContent = 'Marque os componentes que devem aparecer na barra lateral. "Editar valores padrão" muda o modelo: vale para todas as peças desse tipo no projeto. Para mudar uma peça só, dê dois cliques nela na grade.';
  panel.appendChild(hint);

  const list = document.createElement('div');
  list.className = 'cc-list';

  componentCatalog.forEach((definition) => {
    const row = document.createElement('label');
    row.className = 'cc-row';

    const preview = renderComponentPreviewCanvas(definition, 48);
    preview.className = 'cc-row-preview';
    row.appendChild(preview);

    const name = document.createElement('span');
    name.className = 'cc-row-name';
    name.textContent = definition.name;
    row.appendChild(name);

    // A linha inteira é o <label> do checkbox: o clique no botão não pode
    // marcá-lo também (preventDefault/stopPropagation).
    if (valoresEletricos(definition).some((v) => v.gravarModelo)) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'cc-row-edit-defaults-btn';
      editBtn.textContent = 'Editar valores padrão';
      editBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openEditComponentDefaultsDialog(definition);
      });
      row.appendChild(editBtn);
    }

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'cc-row-checkbox';
    checkbox.checked = !!componentSidebarEnabled.get(definition.id);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        registerComponent(definition);
      } else {
        const tool = toolbar.tools.find((t) => t.id === definition.id);
        componentSidebarEnabled.set(definition.id, false);
        if (tool) toolbar.removeTool(tool);
      }
    });
    row.appendChild(checkbox);

    list.appendChild(row);
  });

  panel.appendChild(list);

  const buttonsEl = document.createElement('div');
  buttonsEl.className = 'choice-dialog-buttons';

  function finish() {
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown);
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

  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) finish();
  });

  document.body.appendChild(overlay);

  // Painel flutuante redimensionável (cantos superior direito/inferior
  // esquerdo) e reposicionável (pixel no canto superior esquerdo) — mesmo
  // tratamento estilo Blender aplicado à janela de Configurações (ver
  // makeFloatingPanel, dialog.js, e openSettingsDialog, settings.js). A
  // área que rola por dentro continua sendo só a lista de componentes
  // (".cc-list") — o título e o botão "Fechar" ficam sempre visíveis.
  makeFloatingPanel(panel, { contentSelector: '.cc-list' });
}

/**
 * "Editar valores padrão" (botão da janela "Componentes"): muda os valores
 * elétricos do MODELO (ver valoresEletricos, interacao.js). Vale para as peças já
 * colocadas e para as próximas; as que têm valor próprio (dois cliques na grade)
 * só mudam se a pessoa marcar a caixa.
 */
async function openEditComponentDefaultsDialog(definition) {
  const itens = valoresEletricos(definition).filter((item) => item.gravarModelo);
  const c = camposDosValores(itens, (item) => item.lerModelo(definition));
  const proprias = engine.objects.filter((o) => o instanceof CustomComponentObject && o.definition.id === definition.id && itens.some((item) => item.ler(o) !== item.lerModelo(o.definition)));
  if (proprias.length) c.fields.push({ key: 'todas', type: 'checkbox', label: `Mudar também ${proprias.length === 1 ? 'a peça que tem' : `as ${proprias.length} peças que têm`} valor próprio`, value: false });

  const r = await showFormDialog({
    title: `Valores padrão — "${definition.name}"`, message: 'Muda o modelo: todas as peças deste tipo no projeto, e as que forem colocadas depois.',
    preview: renderComponentPreviewCanvas(definition, 64), fields: c.fields, confirmLabel: 'Salvar',
  });
  const mudou = r ? c.mudou(r) : []; if (!r || (!mudou.length && !r.todas)) return;
  recordUndoSnapshot(`Valores padrão de "${definition.name}"`);
  mudarModelo(engine, (d) => d.id === definition.id, (d) => mudou.forEach(([item, v]) => item.gravarModelo(d, v)));
  if (r.todas) proprias.forEach((o) => itens.forEach((item) => item.gravar(o, null)));
  if (typeof engine.requestRender === 'function') engine.requestRender();
  notificationCenter.notify(`Valores padrão de "${definition.name}" atualizados.`);
}

/**
 * Ferramenta "Mão": representa "nenhuma ferramenta ativa" (apenas mover a
 * câmera / clicar nos botões). Fica sempre selecionada quando nenhuma outra
 * ferramenta está — clicar em outro botão a desativa; clicar nele de novo,
 * ou apertar Esc, volta para a Mão (ver toolbar.js).
 */
const handTool = new HandTool('hand', 'Mão (padrão)', `
  <svg viewBox="0 0 24 24" width="20" height="20">
    <path d="M9 11V4.5a1.5 1.5 0 0 1 3 0V11" stroke="#ccc" stroke-width="1.5" fill="none" stroke-linecap="round"/>
    <path d="M12 11V3.5a1.5 1.5 0 0 1 3 0V11" stroke="#ccc" stroke-width="1.5" fill="none" stroke-linecap="round"/>
    <path d="M15 11.5V6a1.5 1.5 0 0 1 3 0v8c0 3.5-2 6.5-6 6.5s-6.5-2-7.5-4.5L3 13a1.4 1.4 0 0 1 2-2l1.5 1.5" stroke="#ccc" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`);

const moveComponentTool = new MoveComponentTool();
const selectComponentTool = new SelectComponentTool('select-component', 'Selecionar', SELECT_TOOL_ICON_SVG);

// Extraído numa variável própria (em vez de ficar só dentro do array do
// Toolbar, logo abaixo) para poder ser reaproveitado por outro "atalho" até
// esta mesma janela — ver hud.onPixelatedIndicatorClick, mais abaixo (clicar
// no ícone "pixelizado" do HUD abre a mesma janela, sem precisar procurar o
// botão da barra lateral).
const settingsAction = createSettingsAction(appSettings, (settings) => {
  notificationCenter.notify(
    settings.autoSaveSession
      ? 'Configurações: salvar sessão automaticamente ao fechar ativado.'
      : 'Configurações: salvar sessão automaticamente ao fechar desativado.',
  );
  // "Desabilitar antialiasing" só troca de verdade o tamanho do backing
  // store do canvas (ver Engine._setupCanvasResize/_render, engine.js) no
  // PRÓXIMO redimensionamento da janela — chamando de novo aqui, o efeito
  // pixelizado aparece na hora, assim que a janela de Configurações fecha,
  // sem precisar redimensionar a janela de verdade.
  if (typeof engine._resizeCanvas === 'function') engine._resizeCanvas();
});

const toolbar = new Toolbar(document.body, engine, [
  handTool,
  createComponentEditorAction(componentEditor, nextDefaultComponentName),
  selectComponentTool,
  moveComponentTool,
  new WireTool(),
  // "Barramento": agrupa vários fios já colocados num traço só, mais grosso
  // (ver bus-component.js) — clique em cada fio pra marcar, Enter confirma.
  // MODULAR (pedido do usuário: "se tirar todas as funções, referências e
  // arquivos do barramento, então não irá quebrar o projeto") — "BusTool" só
  // existe se bus-component.js foi carregado; com o arquivo removido, este
  // item simplesmente não entra na barra (filtrado abaixo, ver
  // ".filter(Boolean)"), em vez de estourar "BusTool is not defined" na hora
  // de montar a barra de ferramentas.
  (typeof BusTool === 'function' ? new BusTool() : null),
  createRouterAction(engine), // refaz o traçado dos fios (roteador.js)
  // "Lupa": espia o conteúdo de uma caixa "Montar componente" colapsada
  // enquanto o cursor passa por cima, sem precisar abrir o diálogo nem
  // ligar "mostrar conteúdo" permanentemente (ver composite-component.js).
  new MagnifierTool(),
  createSimulationToggleAction(engine),
  createComponentCatalogAction(),
  createLoadComponentAction(async (definition, filename) => {
    const existing = findExistingComponentTool(definition);

    if (existing) {
      const choice = await showChoiceDialog({
        title: 'Componente já carregado',
        message: `Já existe um componente "${existing.label}" na barra lateral. O que deseja fazer com "${definition.name}" (${filename})?`,
        choices: [
          { label: 'Atualizar existente', value: 'update', primary: true },
          { label: 'Carregar como novo', value: 'new' },
          { label: 'Cancelar', value: 'cancel' },
        ],
      });

      if (!choice || choice === 'cancel') return;
      if (choice === 'update') {
        definition.id = existing.id; // faz o registro mesclar com o botão existente
      } else if (choice === 'new') {
        definition.id = randomId(); // garante um botão separado, mesmo com id/nome repetido
      }
    }

    registerComponent(definition);
    notificationCenter.notify(`${filename} carregado.`);
  }),
  createNotificationHistoryAction(notificationCenter),
  settingsAction,
].filter(Boolean)); // remove o item do BusTool (ver comentário acima) quando bus-component.js não estiver presente

engine.setActiveTool(handTool);
toolbar._syncButtons();

// Ícone "pixelizado" do HUD (ver Hud._createPixelatedIndicator, hud.js —
// só aparece enquanto appSettings.disableAntialiasing estiver ligado):
// clicar nele abre a mesma janela de Configurações do botão da barra
// lateral (settingsAction, acima), pra ir direto ajustar/desligar sem
// precisar procurar o botão — mesmo padrão de "atalho" de outros ícones
// do app (ex.: o selo de editar em cima de um componente na barra).
// "disableAntialiasing" (ver customSelectsByKey, settings.js) faz a janela
// já abrir com a linha "Desabilitar antialiasing" destacada e rolada até a
// vista — sem isso a pessoa teria que procurar entre várias outras opções
// qual é a certa.
// "highlightKey" opcional (ver Hud._createPerfIndicators, hud.js): os
// indicadores de "Desempenho avançado" passam sua própria chave (quando
// existir uma linha sim/não correspondente em customSelectsByKey,
// settings.js) — sem argumento (clique no ícone "pixelizado" de sempre),
// cai no padrão de sempre.
hud.onPixelatedIndicatorClick = (highlightKey) => settingsAction.onInvoke(highlightKey || 'disableAntialiasing');

// Botão de atalho embutido na própria barra "FPS baixo/recuperado —
// otimizando..." (ver Hud._createAutoOptimizeBar, hud.js) — pedido do
// usuário: "enquanto a mensagem em vermelho ou a mensagem em verde
// aparecerem... o botão deve ser colocado junto, ali mesmo", não só na
// notificação (que já tinha este mesmo atalho — ver task #299/#230, mais
// abaixo em setupAutoPerformanceOptimizer). Mesmo destino de sempre: abre
// Configurações já rolada/destacada no campo "autoOptimizeOnLowFps".
hud.onAutoOptimizeShortcutClick = () => settingsAction.onInvoke('autoOptimizeOnLowFps');

// Clique do meio do mouse (ver engine.js, mousedown): sem uma ferramenta
// ativa que saiba girar sua própria prévia (só CustomComponentTool sabe —
// ver onMiddleClick, tools.js), gira o componente já colocado na grade que
// estiver SELECIONADO agora ("Selecionar" ou "Mover componente" — as duas
// sempre mantêm o mesmo _selectedObject em sincronia, ver os vários
// call-sites de _setSelectedObject espalhados por este arquivo). Sem nenhum
// selecionado, devolve false e o gesto cai no pan puro de sempre.
engine.onMiddleClickRotateSelected = () => {
  const obj = selectComponentTool._selectedObject || moveComponentTool._selectedObject;
  if (!(obj instanceof CustomComponentObject)) return false;
  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Componente girado');
  // "obj.definition" já vem PRÉ-rotacionada (ver rotateComponentDefinition/
  // CustomComponentObject) — reaplicar a rotação em cima dela de novo
  // dobraria o giro; por isso busca a versão BASE (sem giro) em
  // componentCatalogById (sempre atualizada por registerComponent, mesma
  // fonte usada ao salvar a sessão — ver buildSessionData, session.js), com
  // o próprio "obj.definition" como reserva só se não estiver mais lá.
  const base = (typeof componentCatalogById !== 'undefined' && componentCatalogById.get(obj.definition.id)) || obj.definition;
  obj.rotationSteps = ((obj.rotationSteps || 0) + 1) % 4;
  obj.definition = rotateComponentDefinition(base, obj.rotationSteps);
  return true;
};

selectComponentTool.attach(toolbar, moveComponentTool);
// Mesma ligação, no sentido contrário: permite que "Mover componente" volte
// sozinha para "Selecionar" ao concluir um arrasto emprestado dela (ver
// MoveComponentTool._returnToSelectAfterDrag em tools.js).
moveComponentTool.attach(toolbar, selectComponentTool);

/**
 * Menu de botão direito da grade principal (ver engine.onContextMenu,
 * engine.js — o "contextmenu" nativo do navegador já vem suprimido ali).
 * Botão direito em cima de um componente que NÃO fizesse parte da seleção
 * múltipla atual troca a seleção para só ele (comportamento comum de
 * qualquer editor); em cima de um que já fizesse parte do grupo, mantém o
 * grupo inteiro como alvo de "Copiar"/"Recortar"/"Excluir". "Colar" sempre
 * aparece (desabilitado se a área de transferência estiver vazia) e cola no
 * ponto clicado, não no meio de sempre (ver pasteClipboardAt em tools.js).
 */
engine.onContextMenu = (worldPos, e) => {
  // Sincroniza (em segundo plano, sem bloquear a abertura do menu AGORA —
  // ver syncClipboardFromSystemClipboard, tools.js) com o que estiver na
  // área de transferência do sistema, ex.: um Ctrl+C feito em OUTRA aba com
  // a página do projeto carregada. Como é assíncrono, o item "Colar" deste
  // menu (calculado abaixo, na hora) pode não refletir ainda um conteúdo
  // colado de outra aba bem agorinha — mas o PRÓXIMO menu (ou o Ctrl+V, que
  // sincroniza e só then colam) já vai enxergar.
  syncClipboardFromSystemClipboard();

  // Nó (GridNode) tem prioridade sobre componente, mesma prioridade usada
  // em "Selecionar"/"Mover componente" (ver findNearestPlacedNode). Um nó
  // tem seu PRÓPRIO menu (remover), diferente do menu de
  // Copiar/Recortar/Colar/Excluir de componente — ver bloco abaixo.
  const hitNode = findNearestPlacedNode(engine, worldPos.x, worldPos.y);
  if (hitNode) {
    selectNode(engine, hitNode);
    clearMultiSelection(engine);
    selectComponentTool._setSelectedObject(null);
    moveComponentTool._setSelectedObject(null);

    // Com exatamente 2 ramos, dá para fundir os dois fios num só, removendo
    // só o nó (ver mergeNodeWires); com 1 ou 3+ ramos não há como fundir de
    // forma não-ambígua, então a única opção é apagar o nó E os fios (ver
    // deleteNodeAndConnectedWires).
    const branchCount = nodeBranchCount(engine, hitNode);
    const nodeItems = [];
    if (branchCount === 2) {
      nodeItems.push({
        label: 'Remover apenas o nó',
        onClick: () => mergeNodeWires(engine, hitNode),
      });
    } else {
      nodeItems.push({
        label: 'Remover nó',
        onClick: () => deleteNodeAndConnectedWires(engine, hitNode),
      });
    }
    nodeItems.push({ separator: true });
    nodeItems.push({
      label: 'Colar',
      disabled: !(window._gridClipboard && window._gridClipboard.length),
      onClick: async () => {
        await syncClipboardFromSystemClipboard(); // pega o que tiver de mais novo (ex.: copiado em outra aba) antes de colar de fato
        const pasted = pasteClipboardAt(engine, worldPos);
        if (pasted && pasted.length) {
          // Inclui os NÓS novos na seleção também (pasted.pastedNodes — ver
          // pasteClipboardAt, tools.js), senão arrastar o grupo recém-colado
          // moveria só os componentes, deixando os nós parados no lugar.
          setMultiSelection(engine, [...pasted, ...(pasted.pastedNodes || [])]);
          selectComponentTool._setSelectedObject(pasted.length === 1 ? pasted[0] : null);
          moveComponentTool._setSelectedObject(pasted.length === 1 ? pasted[0] : null);
        }
      },
    });
    showContextMenu(e.clientX, e.clientY, nodeItems);
    return;
  }

  const hitObj = hitTestPlacedComponent(engine, worldPos.x, worldPos.y);
  const currentMulti = multiSelectionArray(engine);
  const alreadyInGroup = hitObj && currentMulti.length > 1 && currentMulti.includes(hitObj);

  if (hitObj && !alreadyInGroup) {
    setMultiSelection(engine, [hitObj]);
    selectComponentTool._setSelectedObject(hitObj);
    moveComponentTool._setSelectedObject(hitObj);
  } else if (!hitObj && currentMulti.length === 0) {
    selectComponentTool._setSelectedObject(null);
    moveComponentTool._setSelectedObject(null);
  }

  const activeTool = engine.activeTool === moveComponentTool ? moveComponentTool : selectComponentTool;
  const targets = selectionTargets(activeTool, engine);
  // v0.193: um recorte feito em OUTRA aba também habilita o "Colar" (ver syncClipboardFromAppStorage, tools.js).
  if (typeof syncClipboardFromAppStorage === 'function') syncClipboardFromAppStorage();
  const hasClipboard = !!(window._gridClipboard && window._gridClipboard.length);

  const items = [];
  items.push({
    label: targets.length > 1 ? `Copiar (${targets.length})` : 'Copiar',
    disabled: targets.length === 0,
    onClick: () => copySelectionToClipboard(activeTool, engine),
  });
  items.push({
    label: targets.length > 1 ? `Recortar (${targets.length})` : 'Recortar',
    disabled: targets.length === 0,
    onClick: () => cutSelectionToClipboard(activeTool, engine),
  });
  items.push({
    label: 'Colar',
    disabled: !hasClipboard,
    onClick: async () => {
      await syncClipboardFromSystemClipboard(); // pega o que tiver de mais novo (ex.: copiado em outra aba) antes de colar de fato
      const pasted = pasteClipboardAt(engine, worldPos);
      if (pasted && pasted.length) {
        setMultiSelection(engine, pasted);
        selectComponentTool._setSelectedObject(pasted.length === 1 ? pasted[0] : null);
        moveComponentTool._setSelectedObject(pasted.length === 1 ? pasted[0] : null);
      }
    },
  });
  items.push({ separator: true });
  // "Montar componente" (ver composite-component.js): agrupa a seleção
  // atual (precisa de pelo menos 1 componente de verdade — nós sozinhos não
  // bastam, não faz sentido uma caixa vazia) numa única caixa com terminais,
  // escondendo os componentes/fios internos da grade principal. Abre direto
  // o "segundo editor" (grade aninhada) logo em seguida, para já poder
  // marcar quais terminais ficam expostos ao mundo externo.
  const hasComponentTarget = targets.some((o) => o instanceof CustomComponentObject);
  items.push({
    label: 'Montar componente',
    disabled: !hasComponentTarget,
    onClick: () => {
      const instance = buildCompositeComponent(engine, targets);
      if (instance) {
        selectComponentTool._setSelectedObject(instance);
        moveComponentTool._setSelectedObject(instance);
        if (typeof openCompositeSubEditor === 'function') openCompositeSubEditor(instance, engine);
      }
    },
  });
  // Desmontar: só faz sentido se o clique caiu bem em cima de UMA caixa já
  // montada (não numa seleção múltipla qualquer) — devolve os membros ao
  // normal, visíveis de novo.
  if (hitObj && hitObj.definition && hitObj.definition.kind === 'composite') {
    items.push({
      label: 'Desmontar componente',
      onClick: () => {
        dismantleCompositeComponent(engine, hitObj);
        selectComponentTool._setSelectedObject(null);
        moveComponentTool._setSelectedObject(null);
      },
    });
    // Título configurável (ver buildCompositeComponent/_renderComposite,
    // composite-component.js/tools.js): pedido do usuário — "algum jeito
    // para colocar um título para o componente montado (bem no centro do
    // desenho da caixa... com tamanho de texto configurável)".
    items.push({
      label: 'Título da caixa...',
      onClick: async () => {
        const result = await showFormDialog({
          title: 'Título da caixa montada',
          message: 'Texto mostrado bem no centro do desenho da caixa (deixe vazio para não mostrar nada).',
          fields: [
            { key: 'title', label: 'Título', type: 'text', value: hitObj._compositeTitle || '' },
            { key: 'fontSize', label: 'Tamanho do texto', type: 'number', step: 1, value: hitObj._compositeTitleFontSize || 14 },
          ],
          confirmLabel: 'Salvar',
          cancelLabel: 'Cancelar',
        });
        if (!result) return;
        recordUndoSnapshot('Título da caixa alterado');
        hitObj._compositeTitle = (result.title || '').trim();
        hitObj._compositeTitleFontSize = Number.isFinite(result.fontSize) && result.fontSize > 0
          ? result.fontSize : (hitObj._compositeTitleFontSize || 14);
      },
    });
  }
  // Roteador (roteador.js): a ligação do fio clicado, ou as da seleção.
  const fioClicado = !hitObj ? findWireAt(engine, worldPos.x, worldPos.y) : null; const paraRotear = fioClicado ? [...new Roteador(engine).redeDoFio(fioClicado)] : fiosDaSelecao(engine);
  items.push({
    label: fioClicado ? 'Rotear esta ligação' : `Rotear fios da seleção${paraRotear.length ? ` (${paraRotear.length})` : ''}`,
    disabled: !paraRotear.length,
    onClick: () => rotearEAvisar(engine, paraRotear, { cruzar: appSettings.wireCrossing }),
  });
  if (fioClicado) { selectWire(engine, fioClicado); items.push({ label: 'Nome e tensão do fio…', onClick: () => openWireDialog(fioClicado, engine) }); }
  items.push({ separator: true });
  items.push({
    label: fioClicado ? 'Excluir este fio' : (targets.length > 1 ? `Excluir (${targets.length})` : 'Excluir'),
    disabled: targets.length === 0 && !fioClicado,
    onClick: () => {
      if (fioClicado) { deleteWireAndOrphanNodes(engine, fioClicado); return; }
      if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot(targets.length > 1 ? 'Seleção múltipla excluída' : 'Componente excluído');
      // "targets" pode incluir nós (GridNode) e barramentos (BusBundleObject)
      // além de componentes, quando vem de uma seleção múltipla (ver
      // getMultiSelection em tools.js) — cada tipo tem sua própria rotina de
      // remoção. Um barramento usa dismantleBusBundle (bus-component.js),
      // NÃO deletePlacedComponent — este último presume ".definition"/
      // terminais (que um BusBundleObject não tem) e, mesmo sem travar,
      // deixaria os fios membros escondidos para sempre (._busGroup
      // apontando pra um bundle que não existe mais) — dismantleBusBundle já
      // devolve os fios ao normal (visíveis/clicáveis de novo) ANTES de
      // remover o traço grosso, exatamente o comportamento esperado de
      // "excluir o barramento" sem perder os fios de verdade que ele agrupava.
      targets.forEach((o) => {
        if (o instanceof GridNode) deleteNodeAndConnectedWires(engine, o, false);
        else if (typeof BusBundleObject !== 'undefined' && o instanceof BusBundleObject) dismantleBusBundle(engine, o);
        else deletePlacedComponent(engine, o, false);
      });
      clearMultiSelection(engine);
      selectComponentTool._setSelectedObject(null);
      moveComponentTool._setSelectedObject(null);
    },
  });

  showContextMenu(e.clientX, e.clientY, items);
};

componentEditor.onFinish = (definition) => {
  registerComponent(definition);
  notificationCenter.notify(`Componente "${definition.name}" criado.`);
};

/**
 * Carrega os componentes empacotados via arquivos component-toolbar-*.js
 * (array window.BUNDLED_COMPONENTS, preenchido por cada um desses arquivos
 * ao ser incluído via <script> no index.html). São variáveis de script
 * comuns, e não algo lido via fetch — por isso funciona mesmo abrindo o
 * index.html direto do disco (file://), sem servidor e sem localStorage.
 */
function loadBundledComponents() {
  const list = window.BUNDLED_COMPONENTS;
  if (!Array.isArray(list)) return;

  const definitions = [];
  for (const raw of list) {
    const definition = buildDefinitionFromExportedData(JSON.parse(JSON.stringify(raw))); // cópia: mudar um valor padrão não pode mexer no de fábrica
    if (!definition) continue;
    definitions.push(definition);
  }
  // Um aviso só (antes era um por arquivo: mais de 30 empilhados na tela a cada abertura).
  notificationCenter.notify(`${definitions.length} componentes carregados.`);

  // Ordem em que os componentes HABILITADOS por padrão entram na barra
  // lateral: a ordem pedida (DEFAULT_SIDEBAR_COMPONENT_NAMES), não a ordem
  // em que os arquivos component-toolbar-*.js foram carregados — os dois
  // podem (e aqui divergem de propósito) ser diferentes.
  const byName = new Map(definitions.map((d) => [d.name, d]));
  const defaultEnabled = DEFAULT_SIDEBAR_COMPONENT_NAMES.map((n) => byName.get(n)).filter(Boolean);
  const rest = definitions.filter((d) => !DEFAULT_SIDEBAR_COMPONENT_NAMES.includes(d.name));

  // Todos entram no CATÁLOGO (ver componentCatalog acima) — só os do grupo
  // "defaultEnabled" (nessa ordem exata) ganham botão na barra lateral
  // agora; os demais (grupo "rest") ficam só no catálogo, disponíveis para
  // habilitar depois pela janela "Componentes", sem poluir a barra de cara.
  for (const definition of defaultEnabled) registerComponent(definition);
  for (const definition of rest) {
    componentCatalog.push(definition);
    componentCatalogById.set(definition.id, definition);
    componentSidebarEnabled.set(definition.id, false);
  }
}

loadBundledComponents();

/**
 * Aplica um instantâneo da cena (mesmo formato de buildSessionData) de volta
 * na grade — registra os componentes usados nele e recoloca cada objeto na
 * mesma posição, além de voltar a câmera para onde estava. Extraído de
 * loadSession (abaixo) para ser reaproveitado "silenciosamente" (sem os
 * diálogos/avisos de "Abrir sessão") pelo desfazer/refazer (ver history.js).
 */
// Valores elétricos que a pessoa muda no MODELO (tensão do Vcc, "Editar valores
// padrão" da janela Componentes) e que o projeto precisa guardar.
const CAMPOS_DO_MODELO = ['workingVoltage', 'activationMs', 'relayCoilOhms', 'turnsPerSecond'];
const VALORES_DAS_PECAS = { resistors: ['ohms'], diodes: ['dropVoltage'], capacitors: ['farads'], inductors: ['henrys'], sources: ['voltage', 'type', 'wave', 'freq'] };

/**
 * Modelo a usar ao abrir um projeto (ou desfazer). Componente de fábrica: vale o
 * de fábrica ATUAL (assim uma correção no desenho dele chega aos projetos
 * antigos), com os valores elétricos do projeto. Componente feito no editor, ou
 * de fábrica mas alterado lá ("editado"): vale o que está no projeto.
 */
function resolveLoadedDefinition(saved, bundledById) {
  const fabrica = bundledById.get(saved.id);
  if (!fabrica || saved.editado) return saved;
  const def = JSON.parse(JSON.stringify(fabrica));
  for (const k of CAMPOS_DO_MODELO) if (saved[k] !== undefined) def[k] = saved[k];
  for (const lista of Object.keys(VALORES_DAS_PECAS)) {
    const a = def[lista]; const b = saved[lista];
    if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) a.forEach((p, i) => { for (const k of VALORES_DAS_PECAS[lista]) if (b[i] && b[i][k] !== undefined && b[i][k] !== null) p[k] = b[i][k]; });
  }
  return def;
}

/**
 * "options.merge" (pedido do usuário: botão "Adicionar ao projeto
 * existente", ver createAddToProjectAction/session.js e addSessionToScene,
 * abaixo): em vez de LIMPAR a grade antes de recriar o instantâneo (o
 * comportamento de sempre — "Abrir sessão"/desfazer/refazer), soma o
 * conteúdo do instantâneo ao que já está na grade, sem apagar nada. Quem
 * chama com merge=true é responsável por já ter deslocado as posições do
 * próprio "data" para uma região livre ANTES de chamar aqui (ver
 * _offsetSessionData, abaixo) — esta função só decide se limpa ou não, e,
 * no fim, quais objetos ficam selecionados.
 */
function restoreSceneSnapshot(data, options) {
  const merge = !!(options && options.merge);
  const bundledById = new Map((window.BUNDLED_COMPONENTS || []).map((c) => [c.id, c]));

  data.components.forEach((definition) => registerComponent(resolveLoadedDefinition(definition, bundledById)));

  // remove o que estava colocado na grade (componentes, nós, fios e
  // barramentos) e recoloca o que veio do instantâneo. "BusBundleObject"
  // (barramentos — ver bus-component.js) entrou nesse filtro só agora: antes
  // ficava de fora por engano, e um bundle antigo sobrevivia a qualquer
  // Ctrl+Z/Ctrl+Shift+Z apontando para fios/nós que acabavam de ser
  // destruídos e recriados como instâncias novas logo abaixo — um dos bugs
  // relatados ("Ctrl+Z com o barramento desmontado"). Ver "busBundles",
  // mais abaixo, para a reconstrução de verdade a partir do instantâneo.
  // Com merge=true (Adicionar ao projeto existente), este passo é PULADO de
  // propósito — é exatamente o que preserva o que já estava na grade.
  if (!merge) {
    engine.objects = engine.objects.filter(
      (o) => !(o instanceof CustomComponentObject) && !(o instanceof WireObject) && !(o instanceof GridNode)
        && !(typeof BusBundleObject !== 'undefined' && o instanceof BusBundleObject),
    );
  }

  // Uma definição por modelo × giro, COMPARTILHADA pelas instâncias (como ao
  // colocar pela barra lateral). Antes era criada uma cópia por instância:
  // milhares de modelos iguais na memória, e nada podia ser reaproveitado no
  // desenho. "definition" é sempre a versão BASE (sem rotação) — o giro de
  // cada instância é reaplicado a partir de "p.rotationSteps".
  const savedById = new Map(data.components.map((c) => [c.id, c]));
  const definitionCache = new Map(); // "id|giro" -> definição
  const definitionFor = (id, rotationSteps) => {
    const key = `${id}|${rotationSteps}`;
    if (!definitionCache.has(key)) {
      const saved = savedById.get(id);
      definitionCache.set(key, saved ? rotateComponentDefinition(resolveLoadedDefinition(saved, bundledById), rotationSteps) : null);
    }
    return definitionCache.get(key);
  };
  // "autoNumber" (o "3" de "LED 3") vem gravado na sessão; sem ele (sessão
  // antiga, exemplo gerado), continua do maior número já em uso.
  const lastNumber = new Map();
  const autoNumberFor = (name, saved) => {
    if (typeof saved === 'number') { if (lastNumber.has(name)) lastNumber.set(name, Math.max(lastNumber.get(name), saved)); return saved; }
    const n = lastNumber.has(name) ? lastNumber.get(name) + 1 : nextAutoLabelNumber(engine, name);
    lastNumber.set(name, n);
    return n;
  };

  const placedObjects = data.placed.map((p) => {
    const rotationSteps = p.rotationSteps || 0;
    const definition = definitionFor(p.componentId, rotationSteps);
    if (!definition) return null;
    const obj = new CustomComponentObject(definition, p.x, p.y, rotationSteps, autoNumberFor(definition.name, p.autoNumber));
    copiarCamposDaInstancia(p, obj); // nome, textos, formas e valores elétricos desta instância (ver CAMPOS_DA_INSTANCIA, tools.js)
    // Estado "vivo" da simulação (chave ligada/desligada, relé energizado,
    // relé biestável travado, etc. — ver CircuitSimulator, tools.js),
    // gravado à parte em buildSessionData (session.js): sem isto, a
    // instância recém-recriada nasceria sempre "do zero" (ex.: toda chave
    // "desligada"), mesmo que estivesse ligada um instante antes do
    // Ctrl+Z/Ctrl+Shift+Z ou do "Abrir sessão" que causou esta reconstrução.
    if (p.logicState) obj.logicState = { ...p.logicState };
    engine.add(obj);
    return obj;
  });

  // Nós da grade principal (GridNode — ver WireTool em tools.js), recriados
  // ANTES dos fios, já que um fio pode referenciar um pelo índice (ver
  // buildSessionData em session.js).
  const gridNodes = (data.nodes || []).map((n) => {
    const node = new GridNode(nextGridNodeId(), n.x, n.y);
    engine.add(node);
    return node;
  });

  // "wireObjects" guarda as instâncias de WireObject recriadas, na MESMA
  // ordem de "data.wires" — usado por restoreCompositesFromSession
  // (composite-component.js, chamado mais abaixo) para achar, pelo índice
  // gravado em buildSessionData (session.js), qual fio de verdade é o
  // interno/de fronteira de cada caixa "Montar componente".
  //
  // Fios cuja ponta é o terminal da PRÓPRIA caixa "Montar componente" (ver
  // "compositeIndex" em session.js/wireEndpoint — comum para terminais
  // expostos manualmente, sem nenhum fio de fronteira automático) não podem
  // ser recriados AGORA: a caixa referenciada ainda nem existe (só é
  // reconstruída mais abaixo). Em vez disso, ficam "null" aqui (índice
  // preservado, pra não embaralhar as referências de restoreCompositesFromSession)
  // e são recriados numa 2ª passada, DEPOIS que as caixas já existirem de
  // novo (ver "wires com terminal de caixa", mais abaixo) — sem essa 2ª
  // passada, esses fios eram descartados em silêncio a cada Ctrl+Z/
  // Ctrl+Shift+Z (undo/redo reusa este mesmo formato) entre "montar"/
  // "desmontar componente" (bug relatado pelo usuário).
  const resolveWireEndpoint = (ref, compositeInstancesList) => {
    if (!ref) return null;
    if (typeof ref.nodeIndex === 'number') {
      const node = gridNodes[ref.nodeIndex];
      return node ? { object: null, terminalId: null, node } : null;
    }
    if (typeof ref.compositeIndex === 'number') {
      const obj = compositeInstancesList[ref.compositeIndex];
      return obj ? { object: obj, terminalId: ref.terminalId, node: null } : null;
    }
    const object = placedObjects[ref.index];
    return object ? { object, terminalId: ref.terminalId, node: null } : null;
  };

  const deferredCompositeWires = []; // [{ index, w }] — ver comentário acima
  const wireObjects = (data.wires || []).map((w, idx) => {
    if ((w.from && typeof w.from.compositeIndex === 'number') || (w.to && typeof w.to.compositeIndex === 'number')) {
      deferredCompositeWires.push({ index: idx, w });
      return null;
    }

    const from = resolveWireEndpoint(w.from, []);
    const to = resolveWireEndpoint(w.to, []);
    if (!from || !to) return null;

    const wire = new WireObject(from.object, from.terminalId, to.object, to.terminalId, w.path || []);
    wire.fromNode = from.node;
    wire.toNode = to.node;
    // Identificador/nome salvos (ver buildSessionData, session.js) — sessão
    // salva ANTES desta funcionalidade não tem "w.id" ainda; nesse caso
    // mantém o id novo já gerado pelo próprio construtor (ver nextWireId,
    // tools.js), só sem nenhum nome (w.label também ausente).
    if (w.id) wire.id = w.id;
    wire.label = w.label || null;
    // Tarefa #414: reata a marca de "ligação real ao barramento" (ver
    // busTapClosingWire, session.js/buildSessionData) — sem isto, essa
    // ligação (terminal -> nó de emenda) voltava a se comportar como um
    // fio interno qualquer depois de salvar/reabrir a sessão, perdendo a
    // seleção/exclusão individual na grade principal (tarefas #399/#407).
    if (w.busTapClosingWire) wire._busTapClosingWire = true;
    if (w.busExtensionLane) wire._busExtensionLane = true;
    if (Number.isFinite(w.busLaneIndex)) wire._busLaneIndex = w.busLaneIndex;
    // Ramo a que este fio de emenda pertence (task #440) — a religação com o
    // fio do tronco ("busJoinedToIndex") só pode ser refeita DEPOIS que todos
    // os fios existirem, ver mais abaixo.
    if (w.busBranchId) wire._busBranchId = w.busBranchId;
    // Task #497 (continuação) — pertencimento por identidade a um vértice do
    // barramento (ver comentário em buildSessionData, session.js, e
    // _busCollectBranchVertexTargets, bus-component.js): sem isto, TODA via
    // caía no teste geométrico de proximidade a cada sessão reaberta, causa
    // raiz de "só algumas vias acompanham" ao arrastar uma quebra depois de
    // unir dois barramentos.
    if (Array.isArray(w.busVertexOwners)) wire._busVertexOwners = [...w.busVertexOwners];
    if (Number.isFinite(w.busFromVid)) wire._busFromVid = w.busFromVid;
    if (Number.isFinite(w.busToVid)) wire._busToVid = w.busToVid;
    engine.add(wire);
    return wire;
  });

  // Religa cada fio de emenda ao fio do tronco correspondente (task #440),
  // agora que "wireObjects" já está completo — os índices gravados por
  // session.js apontam para posições DENTRO dessa mesma lista.
  (data.wires || []).forEach((w, i) => {
    if (!w || typeof w.busJoinedToIndex !== 'number' || w.busJoinedToIndex < 0) return;
    const lane = wireObjects[i];
    const target = wireObjects[w.busJoinedToIndex];
    if (lane && target) lane._busJoinedTo = target;
  });

  // Caixas de "Montar componente" (ver composite-component.js) — reconstruídas
  // por ÚLTIMO, já que dependem de placedObjects/gridNodes/wireObjects (acima)
  // já existirem de novo. Sessão salva ANTES dessa funcionalidade não tem
  // "data.composites" ainda — nesse caso não há nada para reconstruir.
  let compositeInstancesList = [];
  if (Array.isArray(data.composites) && typeof restoreCompositesFromSession === 'function') {
    compositeInstancesList = restoreCompositesFromSession(engine, data.composites, placedObjects, gridNodes, wireObjects) || [];
  }

  // 2ª passada — wires com terminal de caixa (ver comentário acima): só dá
  // pra resolver "compositeIndex" agora que "compositeInstancesList" já
  // existe.
  deferredCompositeWires.forEach(({ index, w }) => {
    const from = resolveWireEndpoint(w.from, compositeInstancesList);
    const to = resolveWireEndpoint(w.to, compositeInstancesList);
    if (!from || !to) return;

    const wire = new WireObject(from.object, from.terminalId, to.object, to.terminalId, w.path || []);
    wire.fromNode = from.node;
    wire.toNode = to.node;
    if (w.id) wire.id = w.id;
    wire.label = w.label || null;
    // Tarefa #414 (ver comentário equivalente na 1ª passada, acima).
    if (w.busTapClosingWire) wire._busTapClosingWire = true;
    // Task #497 (continuação — ver comentário equivalente na 1ª passada, acima).
    if (Array.isArray(w.busVertexOwners)) wire._busVertexOwners = [...w.busVertexOwners];
    if (Number.isFinite(w.busFromVid)) wire._busFromVid = w.busFromVid;
    if (Number.isFinite(w.busToVid)) wire._busToVid = w.busToVid;
    engine.add(wire);
    wireObjects[index] = wire;
  });

  // Barramentos (BusBundleObject — ver bus-component.js), reconstruídos por
  // ÚLTIMO entre os objetos da grade, já que dependem de "wireObjects"/
  // "gridNodes" já existirem de novo (mesma ideia de "composites", acima).
  // Sessão salva ANTES dessa funcionalidade (ou o instantâneo de um
  // Ctrl+Z/Ctrl+Shift+Z de antes dela) não tem "data.busBundles" ainda —
  // nesse caso simplesmente não há nenhum bundle para recriar.
  const restoredBusBundles = [];
  // Task #497 — migração para vértices globais por id: cada ponto
  // restaurado recebe de volta o MESMO "vid" que tinha ao ser salvo (em vez
  // de ganhar um id novo, como sempre foi até aqui) e é matriculado de novo
  // no registro global (_busVertexId também registra, não só atribui — ver
  // bus-component.js). Sem isto, todo save/load ou Ctrl+Z fazia CADA ponto
  // perder sua identidade estável, obrigando o sistema a resolver toda
  // solda de novo por PROXIMIDADE (ver _busResolveWeldTarget) — a causa
  // raiz de vários bugs relatados ("Ctrl+Z" bagunçando soldas, "reabri o
  // projeto e..."). "_busBumpVertexIdCounter" garante que o próximo vértice
  // CRIADO depois deste load nunca reuse, por coincidência, um id que já
  // pertence a um ponto restaurado.
  //
  // "_busVertexRestoreCache" (POR FORA do forEach de bundles, de propósito):
  // o MESMO vértice de solda é salvo DUAS vezes (uma dentro de "path" do
  // pedaço-pai, outra dentro de "path" do ramo — ver comentário no
  // construtor de BusBundleObject: são o MESMO objeto em memória) — sem um
  // cache por "vid", cada aparição salva viraria um objeto NOVO e
  // diferente, e a solda nasceria já quebrada (o registro global ficaria
  // com só uma das duas cópias, nunca as duas ao mesmo tempo) mesmo tendo
  // ambas o "vid" certo gravado. Compartilhado entre TODOS os bundles desta
  // sessão (não só um por vez) porque uma fusão de barramentos (ver
  // _busMergeBundles) pode, em tese, deixar um vértice referenciado por mais
  // de um "BusBundleObject" salvo.
  const _busVertexRestoreCache = new Map();
  function restorePoint(p) {
    if (Number.isFinite(p.vid) && _busVertexRestoreCache.has(p.vid)) {
      return _busVertexRestoreCache.get(p.vid);
    }
    const pt = { x: p.x, y: p.y };
    if (Number.isFinite(p.vid)) {
      pt._vid = p.vid;
      _busVertexRestoreCache.set(p.vid, pt);
      if (typeof _busBumpVertexIdCounter === 'function') _busBumpVertexIdCounter(p.vid);
    }
    if (typeof _busVertexId === 'function') _busVertexId(pt);
    return pt;
  }
  if (Array.isArray(data.busBundles) && typeof BusBundleObject !== 'undefined') {
    data.busBundles.forEach((b) => {
      const memberWires = (b.memberWireIndices || []).map((i) => wireObjects[i]).filter(Boolean);
      const bundle = new BusBundleObject((b.path || []).map(restorePoint), memberWires);
      restoredBusBundles.push(bundle);
      bundle.name = b.name || bundle.name;
      bundle.color = b.color || bundle.color;
      bundle.thickness = Number.isFinite(b.thickness) && b.thickness > 0 ? b.thickness : bundle.thickness;
      // Estado da CAPA amarela (task #420/#423) — ver session.js. Sessões
      // antigas (sem estes campos) caem no padrão: capa fechada, e nº de
      // fios deduzido da quantidade de membros.
      bundle.opened = !!b.opened;
      if (Number.isFinite(b.laneCount) && b.laneCount > 0) bundle.laneCount = b.laneCount;
      // Aparência da capa (ver session.js) — sessões antigas sem estes campos
      // caem nos padrões já definidos no construtor de BusBundleObject.
      if (b.growSide) bundle.growSide = b.growSide;
      if (Number.isFinite(b.laneSpacing) && b.laneSpacing > 0) bundle.laneSpacing = b.laneSpacing;
      if (b.capStart) bundle.capStart = b.capStart;
      if (b.capEnd) bundle.capEnd = b.capEnd;
      if (b.bodyStyle) bundle.bodyStyle = b.bodyStyle;
      if (b.fillMode) bundle.fillMode = b.fillMode;
      if (b.moveMode) bundle.moveMode = b.moveMode;
      if (b.tapMode) bundle.tapMode = b.tapMode;
      // Fios membros ficam VISÍVEIS (a capa opaca é que os esconde quando
      // fechada) — sem isto, um projeto reaberto mostrava a capa mas, ao
      // abri-la, não aparecia fio nenhum (o loop de desenho continuava
      // pulando todos eles). Ver Engine._render/"_busGroupVisible".
      memberWires.forEach((w) => { w._busGroup = bundle; w._busGroupVisible = true; });

      // Barramento "solto" com fios ligados diretamente (ver
      // connectWireToBusBundle, bus-component.js): reata o nó-âncora, os
      // demais nós de ligação e os fios ocultos que os encadeiam
      // eletricamente, marcando todos com "_busGroup" de novo (sem isso,
      // eles voltariam a aparecer como fio/nó normais, "soltos" do
      // barramento, em vez de ficarem escondidos dentro do traço grosso).
      if (typeof b.busAnchorNodeIndex === 'number' && b.busAnchorNodeIndex !== -1) {
        const anchor = gridNodes[b.busAnchorNodeIndex];
        if (anchor) { bundle._busAnchorNode = anchor; anchor._busGroup = bundle; }
      }
      // Ramos (derivações) com id/nome próprios — task #440. Sessões antigas
      // guardavam só o "path"; nesse caso o ramo continua funcionando, só sem
      // id (os controles de ALT o tratam como um ramo sem fios próprios).
      if (Array.isArray(b.branches)) {
        bundle.branches = b.branches.map((br) => ({
          path: (br.path || []).map(restorePoint),
          id: br.id || null,
          name: br.name || null,
          // Task #497: ponto fixo de ancoragem no pedaço-pai, agora por ID
          // GLOBAL (não mais uma referência de objeto, que nunca sobrevivia
          // a esta reconstrução) — resolvido de forma PREGUIÇOSA na primeira
          // vez que algo precisar dele (ver _busResolveWeldTarget,
          // bus-component.js), já que o vértice-alvo pode viver em OUTRO
          // bundle ainda nem reconstruído neste ponto do carregamento.
          weldParentVertexId: Number.isFinite(br.weldParentVertexId) ? br.weldParentVertexId : null,
        }));
      }
      bundle._busTapNodes = (b.busTapNodeIndices || []).map((i) => gridNodes[i]).filter(Boolean);
      bundle._busTapNodes.forEach((n) => { n._busGroup = bundle; });
      bundle._busTapWires = (b.busTapWireIndices || []).map((i) => wireObjects[i]).filter(Boolean);
      bundle._busTapWires.forEach((w) => { w._busGroup = bundle; });

      engine.objects.push(bundle);
    });
  }

  // Com merge=true (Adicionar ao projeto existente — pedido do usuário): "o
  // zoom não precisa ser alterado" — a câmera do ARQUIVO sendo adicionado
  // não faz sentido nenhum aqui (é só a câmera de quando aquele outro
  // arquivo foi salvo, sozinho); a câmera atual (zoom/posição que o usuário
  // já estava usando na grade) deve continuar exatamente como estava.
  if (data.camera && !merge) {
    engine.camera.x = data.camera.x;
    engine.camera.y = data.camera.y;
    engine.camera.scale = data.camera.scale;
  }

  // Sincronização global da tensão de saída das portas lógicas (ver
  // engine.gateVoltageSync, engine.js) — sessão salva ANTES dessa
  // funcionalidade não tem esse campo ainda; nesse caso mantém o padrão
  // (desligada) já criado no construtor do Engine, em vez de apagar.
  if (data.gateVoltageSync) {
    engine.gateVoltageSync = { ...data.gateVoltageSync };
  }

  // Configurações do app (ver createAppSettings/settings.js), gravadas à
  // parte em buildSessionData (session.js) — sessão salva ANTES dessa
  // funcionalidade não tem esse campo ainda; nesse caso mantém o que já
  // estiver em "appSettings" (os padrões do construtor), em vez de apagar.
  // Muda os campos NO MESMO objeto (Object.assign, não substitui a
  // referência) — WireObject.render (tools.js) e outros lugares já guardam
  // essa mesma referência de quando o app carregou, então precisam VER a
  // mudança, não ficar apontando para um objeto velho.
  if (data.appSettings && typeof appSettings !== 'undefined') {
    Object.assign(appSettings, data.appSettings);
    // "PerfProfiler.enabled" (engine.js) não é um campo dentro de
    // "appSettings" — é lido a cada begin()/end() do próprio profiler,
    // então precisa ser sincronizado manualmente sempre que
    // "enablePerfProfiler" mudar de fora do fluxo normal de Configurações
    // (ver settings.js/selectPerfProfiler para o caminho normal) — aqui,
    // carregar uma sessão salva com essa opção já ligada.
    if (typeof PerfProfiler !== 'undefined') PerfProfiler.enabled = !!appSettings.enablePerfProfiler;
  }

  // Seleção múltipla (ver buildSessionData, session.js) — restaurada por
  // último, já que depende de "placedObjects" já estarem todos recriados.
  // Também sincroniza o "_selectedObject" das duas ferramentas que mostram
  // uma seleção "única" (Selecionar/Mover componente), para o contorno de
  // destaque bater com o que a barra lateral mostra depois de um Ctrl+Z/
  // Ctrl+Shift+Z que passe por uma ação de "Seleção feita".
  //
  // Com merge=true (Adicionar ao projeto existente — pedido do usuário):
  // "data.selection" é da SESSÃO SENDO ADICIONADA, não faz sentido restaurar
  // — em vez disso, tudo que acabou de ser adicionado fica selecionado (só
  // os itens de "topo": membros escondidos dentro de uma caixa "Montar
  // componente" ficam de fora — ".filter((o) => !o._compositeGroup)" —, já
  // que a própria caixa já representa o grupo inteiro), pronto para
  // reposicionar com "Mover" (ver createAddToProjectAction, session.js).
  if (merge) {
    // "restoredBusBundles" (barramentos recém-adicionados) precisa entrar
    // aqui também — sem isso, o BusBundleObject nascia com ".selected" no
    // padrão do construtor (false) e nunca ficava selecionado junto com o
    // resto do que acabou de ser adicionado (bug relatado pelo usuário).
    const newTopLevel = [
      ...placedObjects.filter((o) => !o._compositeGroup),
      ...gridNodes.filter((n) => !n._compositeGroup),
      ...compositeInstancesList,
      ...restoredBusBundles,
    ];
    setMultiSelection(engine, newTopLevel);
    const single = newTopLevel.length === 1 ? newTopLevel[0] : null;
    selectComponentTool._setSelectedObject(single);
    moveComponentTool._setSelectedObject(single);
  } else {
    const restoredSelection = (data.selection || []).map((i) => placedObjects[i]).filter(Boolean);
    setMultiSelection(engine, restoredSelection);
    const single = restoredSelection.length === 1 ? restoredSelection[0] : null;
    selectComponentTool._setSelectedObject(single);
    moveComponentTool._setSelectedObject(single);
  }

  // Ver invalidateStaticLayer/comentário no construtor, engine.js: chamado
  // tanto por Ctrl+Z/Ctrl+Shift+Z (UndoManager.undo()/redo(), history.js)
  // quanto por abrir uma sessão salva — em ambos os casos "engine.objects"
  // vira um array com instâncias NOVAS (mesmo quando a quantidade de
  // objetos não muda), o que a checagem automática de contagem em
  // Engine._render não detectaria sozinha.
  if (typeof engine.invalidateStaticLayer === 'function') engine.invalidateStaticLayer();
  // Ver comentário em recordUndoSnapshot (mesmo arquivo): reconstruir a cena
  // inteira (Ctrl+Z/Ctrl+Shift+Z ou abrir uma sessão salva) também conta
  // como "algo pode ter mudado" para a simulação sob demanda.
  engine._simDirty = true;
}

/**
 * Restaura uma sessão salva: aplica o instantâneo (restoreSceneSnapshot) e
 * avisa o usuário. Usado pela ação de menu "Abrir sessão" — diferente do
 * desfazer/refazer (history.js), que aplica o instantâneo direto, sem aviso.
 */
// Título original da aba (ver index.html, <title>) — guardado uma vez só,
// no carregamento, pra poder remontar "título original — arquivo.json" toda
// vez que o projeto carregado mudar (ver setLoadedProjectName, logo abaixo),
// sem ir empilhando o nome do arquivo várias vezes a cada Abrir/Salvar sessão.
const ORIGINAL_DOCUMENT_TITLE = document.title;

/**
 * Atualiza window._loadedProjectName (nome mostrado no HUD, ver hud.js) E o
 * título da aba no navegador — pedido do usuário: além do HUD, o nome do
 * arquivo carregado deve aparecer também no título da aba, junto do que já
 * tinha ali antes (não substituindo). Sem nenhum projeto carregado ainda,
 * o título fica só o original de sempre.
 */
function setLoadedProjectName(filename) {
  window._loadedProjectName = filename;
  document.title = filename ? `${ORIGINAL_DOCUMENT_TITLE} — ${filename}` : ORIGINAL_DOCUMENT_TITLE;
}

function loadSession(data, filename) {
  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Sessão aberta'); // dá para desfazer o "Abrir sessão" também
  restoreSceneSnapshot(data);
  // Nome do projeto carregado, mostrado no HUD (ver hud.js) e no título da
  // aba (ver setLoadedProjectName, acima) — sem nada carregado ainda (recém
  // aberto o index.html, sem "Abrir sessão"/"Salvar sessão" nenhum), fica
  // sem nome em ambos.
  setLoadedProjectName(filename);
  if (data.simular) { // exemplo que já abre funcionando (ver exemplos-gerados.js)
    const simular = toolbar.tools.find((t) => t.id === 'toggle-simulation');
    if (simular && !simular.active) toolbar._onToolButtonClick(simular);
  }
  notificationCenter.notify(`${filename} carregado — sessão restaurada.`);
  // "Gatilho: ao carregar um projeto" (appSettings.renderOnDemandTriggers.
  // projectLoad, settings.js) — com "Redesenhar sob demanda" ligado, a
  // cena recém-restaurada precisa aparecer na tela mesmo sem nenhum outro
  // gatilho (clique/mouse/tecla) ter acontecido ainda.
  if (typeof engine !== 'undefined' && engine && typeof engine.requestRender === 'function') {
    engine.requestRender('projectLoad');
  }
}

/**
 * Desloca TODAS as posições de um instantâneo de sessão por (dx, dy) — usado
 * só por "Adicionar ao projeto existente" (ver addSessionToScene, abaixo),
 * para o conteúdo do arquivo sendo adicionado cair numa "região livre" da
 * grade em vez de se sobrepor ao que já está lá (pedido do usuário). Só
 * clona (com spread) as partes que precisam mudar — o resto do objeto
 * (definições de componentes, ligações por índice, etc.) é reaproveitado
 * como está, sem custo de clonar tudo.
 */
function _offsetSessionData(data, dx, dy) {
  if (!dx && !dy) return data;
  return {
    ...data,
    placed: (data.placed || []).map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
    nodes: (data.nodes || []).map((n) => ({ ...n, x: n.x + dx, y: n.y + dy })),
    // "busVertexOwners"/"busFromVid"/"busToVid" (task #497, continuação) são
    // "vid"s crus, do MESMO jeito que "vid"/"weldParentVertexId" em
    // "busBundles" logo abaixo — mesmo risco de colisão com um id já em uso
    // na sessão atual, mesma solução: removidos aqui, cada via importada cai
    // no fallback geométrico só na primeira solda depois de importada.
    wires: (data.wires || []).map((w) => {
      const { busVertexOwners, busFromVid, busToVid, ...restWire } = w;
      return {
        ...restWire,
        path: (w.path || []).map((pt) => ({ ...pt, x: pt.x + dx, y: pt.y + dy })),
      };
    }),
    composites: (data.composites || []).map((c) => ({ ...c, x: c.x + dx, y: c.y + dy })),
    // Task #497: "vid"/"weldParentVertexId" são identificadores GLOBAIS de
    // vértice — únicos só DENTRO do arquivo de onde vieram. "Adicionar ao
    // projeto existente" traz o conteúdo de um ARQUIVO SEPARADO (com seu
    // próprio histórico de ids, começando do zero) para dentro da sessão
    // atual (que já tem os seus) — sem remover esses ids aqui, um vértice
    // importado poderia colidir por acaso com um id já em uso na sessão
    // atual, e a resolução de solda por id (_busResolveWeldTarget) uniria
    // dois vértices sem nenhuma relação real entre si. Removendo-os, cada
    // ponto importado ganha um id NOVO (garantidamente livre) ao ser
    // reconstruído — a única perda é que qualquer solda deste bundle
    // importado resolve pelo fallback geométrico UMA vez (como qualquer
    // dado antigo sem id) e, a partir daí, passa a ter identidade estável
    // de novo.
    busBundles: (data.busBundles || []).map((b) => ({
      ...b,
      path: (b.path || []).map((pt) => {
        const { vid, ...rest } = pt;
        return { ...rest, x: pt.x + dx, y: pt.y + dy };
      }),
      branches: (b.branches || []).map((br) => ({
        ...br,
        weldParentVertexId: null,
        path: (br.path || []).map((pt) => {
          const { vid, ...rest } = pt;
          return { ...rest };
        }),
      })),
    })),
  };
}

/**
 * Caixa delimitadora (mundo) de tudo que já está na grade agora (componentes
 * + nós) — usada para achar uma "região livre" à direita de tudo, onde o
 * conteúdo de "Adicionar ao projeto existente" vai cair (ver
 * addSessionToScene, abaixo). "null" se a grade já estiver vazia (nesse
 * caso, nenhum deslocamento é necessário — o arquivo adicionado cai
 * exatamente onde estava no arquivo original).
 */
function _currentSceneBounds() {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  let any = false;
  engine.objects.forEach((o) => {
    const isComponent = o instanceof CustomComponentObject;
    const isNode = typeof GridNode !== 'undefined' && o instanceof GridNode;
    if (!isComponent && !isNode) return;
    any = true;
    minX = Math.min(minX, o.x); maxX = Math.max(maxX, o.x);
    minY = Math.min(minY, o.y); maxY = Math.max(maxY, o.y);
  });
  return any ? { minX, minY, maxX, maxY } : null;
}

/**
 * "Adicionar ao projeto existente" (pedido do usuário): em vez de
 * substituir a grade (como "Abrir sessão"), soma o conteúdo do arquivo
 * escolhido numa REGIÃO LIVRE da grade (à direita de tudo que já existe,
 * com uma margem) e já deixa tudo que acabou de entrar SELECIONADO, pronto
 * para reposicionar com a ferramenta "Mover" — troca para ela sozinho,
 * então basta arrastar assim que o arquivo terminar de carregar.
 */
function addSessionToScene(data, filename) {
  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Adicionado ao projeto existente');

  const FREE_REGION_MARGIN = 240; // espaço "de sobra" entre o que já existe e o que está sendo adicionado
  const existingBounds = _currentSceneBounds();

  let incomingMinX = Infinity;
  let incomingMinY = Infinity;
  (data.placed || []).forEach((p) => { incomingMinX = Math.min(incomingMinX, p.x); incomingMinY = Math.min(incomingMinY, p.y); });
  (data.nodes || []).forEach((n) => { incomingMinX = Math.min(incomingMinX, n.x); incomingMinY = Math.min(incomingMinY, n.y); });
  if (!Number.isFinite(incomingMinX)) incomingMinX = 0;
  if (!Number.isFinite(incomingMinY)) incomingMinY = 0;

  const dx = existingBounds ? (existingBounds.maxX + FREE_REGION_MARGIN) - incomingMinX : 0;
  const dy = existingBounds ? existingBounds.minY - incomingMinY : 0;

  const offsetData = _offsetSessionData(data, dx, dy);
  restoreSceneSnapshot(offsetData, { merge: true });

  // Troca para a ferramenta "Mover" — pedido do usuário: "ficam todos os
  // itens selecionados... para que possam ser reposicionados pelo 'Mover'".
  // "toolbar._syncButtons()" logo depois é ESSENCIAL aqui: sem ele, o botão
  // "Selecionar" (ou qualquer que estivesse ativo antes) continuava
  // aparecendo destacado na barra lateral, mesmo com "engine.activeTool" já
  // apontando para "Mover componente" de verdade por baixo — o cursor batia
  // com o "Mover" de verdade (o ícone de mão, "grab" — ver MoveComponentTool.
  // cursorFor, tools.js) enquanto a barra continuava "mentindo" que era
  // "Selecionar" quem estava ativo (bug relatado pelo usuário: "o cursor
  // fica com o ícone da mão, mesmo o botão 'Selecionar' estando ativo").
  if (typeof engine.setActiveTool === 'function' && typeof moveComponentTool !== 'undefined') {
    engine.setActiveTool(moveComponentTool);
    if (typeof toolbar !== 'undefined' && toolbar && typeof toolbar._syncButtons === 'function') {
      toolbar._syncButtons();
    }
  }

  notificationCenter.notify(`"${filename}" adicionado ao projeto — os itens novos estão selecionados, prontos para mover.`);
  if (typeof engine !== 'undefined' && engine && typeof engine.requestRender === 'function') {
    engine.requestRender('projectLoad');
  }
}

toolbar.addTool(createSaveSessionAction(engine, toolbar, (filename) => {
  // O arquivo recém-salvo passa a ser "o projeto atual" também, pro nome no
  // HUD e no título da aba (ver setLoadedProjectName, acima) já refletirem
  // isso sem precisar reabrir o mesmo arquivo.
  setLoadedProjectName(filename);
  notificationCenter.notify(`Sessão salva em "${filename}".`);
}));

toolbar.addTool(createLoadSessionAction(async (data, filename) => {
  const hasExistingObjects = engine.objects.some((o) => o instanceof CustomComponentObject);

  if (hasExistingObjects) {
    const choice = await showChoiceDialog({
      title: 'Abrir sessão',
      message: `Isso vai substituir o que está na grade agora pelo conteúdo de "${filename}". Continuar?`,
      choices: [
        { label: 'Substituir', value: 'replace', primary: true },
        { label: 'Cancelar', value: 'cancel' },
      ],
    });
    if (choice !== 'replace') return;
  }

  loadSession(data, filename);
}));

// "Adicionar ao projeto existente" (pedido do usuário) — ver
// createAddToProjectAction (session.js) e addSessionToScene (acima).
toolbar.addTool(createAddToProjectAction((data, filename) => {
  addSessionToScene(data, filename);
}));

/**
 * Desfazer/Refazer (ver history.js): guarda instantâneos inteiros da cena
 * (mesmo formato de buildSessionData) — "recordUndoSnapshot()" é a função
 * global que as ferramentas de tools.js chamam ANTES de qualquer ação que
 * mude a grade (colocar/mover/apagar componente, criar/apagar fio, arrastar
 * nó...). Só em memória: recarregar a página zera o histórico.
 */
const undoManager = new UndoManager(() => buildSessionData(engine, toolbar), restoreSceneSnapshot);

/**
 * Chamado pelas ferramentas em tools.js — ver os pontos que chamam isto lá.
 * "label" é o texto curto que aparece na janela de Histórico (ver
 * history.js/createHistoryAction) descrevendo a ação prestes a acontecer;
 * cai num rótulo genérico ("Ação") se quem chamou não passar nada.
 */
function recordUndoSnapshot(label) {
  undoManager.record(label);
  // Ver invalidateStaticLayer/comentário no construtor, engine.js: toda
  // operação que edita/move/adiciona/remove algo já passa por aqui antes de
  // mexer na cena, então este é o único lugar central que precisa avisar o
  // cache da camada estática de que precisa reconstruir no próximo quadro
  // (a checagem por câmera/quantidade de objetos em Engine._render já cobre
  // sozinha a maioria dos casos, mas mover um objeto estático já SELECIONADO
  // sem mudar quantidade nem câmera é um caso que só este aviso cobre).
  if (typeof engine !== 'undefined' && engine && typeof engine.invalidateStaticLayer === 'function') {
    engine.invalidateStaticLayer();
  }
  // "Simulação: atualização sob demanda" (appSettings.simulationOnDemand,
  // settings.js) — mesmo raciocínio do invalidateStaticLayer acima: este é o
  // ÚNICO lugar central por onde passa qualquer ação que possa mudar o
  // estado elétrico do circuito (clicar numa chave, editar um relé/porta/
  // resistor/diodo pelo diálogo, colocar/mover/apagar fio ou componente,
  // etc.) — ver CircuitSimulator.update, tools.js.
  if (typeof engine !== 'undefined' && engine) engine._simDirty = true;
}

toolbar.addTool(createUndoAction(undoManager, notificationCenter));
toolbar.addTool(createRedoAction(undoManager, notificationCenter));
toolbar.addTool(createHistoryAction(undoManager));

// Atalhos de teclado Ctrl+Z (desfazer) / Ctrl+Shift+Z ou Ctrl+Y (refazer) —
// ignorados com o foco num campo de texto/número/seleção (ex.: dentro do
// editor de componentes ou de um diálogo), para não atrapalhar o "desfazer"
// nativo do próprio campo. Também ignorados enquanto o editor de componentes
// está aberto: ali quem responde a Ctrl+Z é o histórico PRÓPRIO do editor
// (ver this._undoManager em ComponentEditor, component-editor.js) — os dois
// históricos são completamente separados, cada Ctrl+Z só mexe no de "onde
// você está" no momento.
document.addEventListener('keydown', (e) => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (componentEditor.overlay.classList.contains('open')) return;
  if (!(e.ctrlKey || e.metaKey)) return;

  const key = e.key.toLowerCase();
  if (key === 'z' && e.shiftKey) {
    e.preventDefault();
    toolbar.tools.find((t) => t.id === 'redo-action').onInvoke();
  } else if (key === 'z') {
    e.preventDefault();
    toolbar.tools.find((t) => t.id === 'undo-action').onInvoke();
  } else if (key === 'y') {
    e.preventDefault();
    toolbar.tools.find((t) => t.id === 'redo-action').onInvoke();
  }
});

/**
 * "Ativar otimizações automaticamente com FPS baixo" (ver
 * appSettings.autoOptimizeOnLowFps/autoOptimizeFpsThreshold/
 * autoOptimizeDeactivateFpsThreshold/autoOptimizeKeepAfterTriggered/
 * autoOptimizeSustainSeconds, settings.js): confere o FPS já medido
 * (engine.fps, suavizado — ver Engine._tick, engine.js) a cada
 * CHECK_INTERVAL_MS; enquanto ficar ABAIXO de autoOptimizeFpsThreshold,
 * acumula o tempo decorrido desde que caiu (em vez de contar um número fixo
 * de checagens) — assim que esse tempo acumulado alcança
 * autoOptimizeSustainSeconds (configurável, editável nas Configurações;
 * evita disparar por causa de UM soluço passageiro — uma aba trocada, um
 * carregamento qualquer), liga sozinho o resto das opções de desempenho
 * (corte por visibilidade, zoom simplificado, desenho sempre simplificado,
 * só preto e branco, sem antialiasing, otimização de projeto simples),
 * guarda como estavam ANTES (preOptimizeSnapshot, abaixo) e avisa por
 * notificação.
 *
 * Depois de disparar, se autoOptimizeKeepAfterTriggered estiver "não"
 * (padrão), continua de olho no FPS: se ele se recuperar e ficar SUSTENTADO
 * acima de autoOptimizeDeactivateFpsThreshold (um limite de RECUPERAÇÃO
 * separado do de disparo — ver "histerese", abaixo) pelo mesmo tempo
 * configurado, desliga sozinho e devolve exatamente os valores de antes (o
 * que a pessoa tinha escolhido, preset incluído) — como se nunca tivesse
 * mexido em nada. Com autoOptimizeKeepAfterTriggered em "sim", nada disso é
 * checado — uma vez ligado, fica ligado até desligar à mão.
 *
 * Histerese (por que o limite de recuperação, configurável, deve ficar
 * ACIMA do limite de disparo — ver validação em openSettingsDialog,
 * settings.js): se os dois fossem iguais/próximos, um FPS oscilando bem em
 * cima de um único valor (ex.: 29/31/29/31 muito rápido) faria ligar e
 * desligar as otimizações repetidamente, cada vez piscando a tela e a
 * notificação — bem mais perceptível/irritante do que só ficar otimizado
 * por mais um tempo. Com uma folga de verdade entre os dois limites, o FPS
 * precisa melhorar bastante (não só cruzar o mesmo fio) para reverter.
 *
 * A MESMA histerese vale também ANTES de disparar, na contagem de "quanto
 * tempo o FPS está baixo": sem ela, um FPS oscilando bem em cima do limite
 * de disparo (ex.: 29/31/29/31 em torno de um limite de 30) reiniciava a
 * contagem toda vez que cruzava de volta pra cima do limite — "começando e
 * parando" sem nunca acumular o tempo sustentado necessário, mesmo com o
 * FPS claramente ruim na média. Por isso a contagem começa quando o FPS cai
 * abaixo do limite de disparo, mas só é CANCELADA quando ele sobe até o
 * limite de RECUPERAÇÃO (o mesmo, mais alto, usado para reverter depois) —
 * não basta cruzar de volta o limite de disparo por um instante.
 *
 * Enquanto conta (tanto pra ligar quanto pra desligar), atualiza a barra de
 * progresso do HUD (ver Hud.setAutoOptimizeProgress, hud.js, e "reverting"
 * nela) — some de novo se o FPS mudar de ideia antes do tempo passar.
 */
function setupAutoPerformanceOptimizer(engine, settings, notifications, hud) {
  // Checagem relativamente frequente (não só a cada poucos segundos) para a
  // barra de progresso do HUD encher de forma suave, em vez de "pular" em
  // poucos degraus grandes.
  const CHECK_INTERVAL_MS = 250;

  let lowFpsSince = null; // performance.now() de quando o FPS caiu abaixo do limite de disparo, ou null
  let highFpsSince = null; // idem, para quando o FPS sobe acima do limite de RECUPERAÇÃO (só contado depois de disparado)
  let triggered = false;
  let preOptimizeSnapshot = null; // valores de antes de disparar (pra devolver exatamente iguais ao reverter)
  // "Só reverter na troca de zoom" (settings.autoOptimizeRevertOnZoomChangeOnly,
  // ver bloco "já disparou" mais abaixo): revertPending fica true assim que a
  // condição de recuperação já foi satisfeita, mas a reversão em si só é
  // aplicada quando o zoom mudar em relação a "zoomAtRecovery" (registrado
  // no instante em que ficou pendente).
  let revertPending = false;
  let zoomAtRecovery = null;

  // Devolve o estado inteiro deste otimizador ao "nunca disparou", sem
  // esperar o FPS se recuperar sozinho — chamada pela janela de
  // Configurações (ver settings.js, botão Salvar) quando a pessoa escolhe
  // "Personalizado" manualmente ENQUANTO a otimização automática ainda está
  // ativa: nesse momento a pessoa retomou o controle manual das seis opções,
  // então o "gatilho" automático (e o retrato de "antes de disparar" que ele
  // guarda, ver preOptimizeSnapshot) deixam de fazer sentido — sem isto, se
  // o FPS caísse nunca de novo (ou nunca se recuperasse), a barra de
  // progresso do HUD ficaria presa mostrando "pronto para reverter" para um
  // estado que a pessoa já mudou à mão.
  settings._clearAutoOptimizeState = () => {
    triggered = false;
    preOptimizeSnapshot = null;
    lowFpsSince = null;
    highFpsSince = null;
    revertPending = false;
    zoomAtRecovery = null;
    settings._autoOptimizePrevValues = null;
    if (hud) hud.setAutoOptimizeProgress(0, false);
  };

  /**
   * Aplica de fato as otimizações de desempenho (extraído para função à
   * parte — pedido do usuário: "Apenas apresentar a notificação" precisa
   * poder chamar isto manualmente, pelo botão da notificação, em vez de só
   * no disparo automático). Assume que "preOptimizeSnapshot"/
   * "settings._autoOptimizePrevValues" já foram preenchidos por quem chamou
   * (ver mais abaixo).
   */
  function applyAutoOptimizations() {
    triggered = true;
    settings.enableViewportCulling = true;
    settings.lodByZoom = true;
    settings.simplifiedRendering = true;
    settings.monochromeRendering = true;
    settings.disableAntialiasing = true;
    // Reflete no seletor "Desempenho/Detalhamento/Personalizado" da janela
    // de Configurações (ver settings.js) que o preset ativo agora é
    // "melhor desempenho", já que foi isso que acabou de ser aplicado.
    settings.performancePreset = 'melhor-desempenho';
    // Aplica a mudança de "Desabilitar antialiasing" no canvas de verdade
    // agora mesmo (ver comentário em createSettingsAction, acima) — sem
    // isso, o efeito pixelizado só valeria no próximo redimensionamento
    // real da janela.
    if (typeof engine._resizeCanvas === 'function') engine._resizeCanvas();
    if (hud) hud.setAutoOptimizeProgress(0, false);
  }

  setInterval(() => {
    // v0.193: com o cartão do FPS (window.OtimizadorFPS, js/nucleo/auto-desempenho.js)
    // presente, é ELE quem cuida do FPS baixo — sugere, e só aplica se a pessoa
    // pedir. Este otimizador antigo (que aplicava sozinho) fica inativo.
    if (typeof window !== 'undefined' && window.OtimizadorFPS) {
      if (hud) hud.setAutoOptimizeProgress(0, false);
      return;
    }
    if (!settings.autoOptimizeOnLowFps) {
      lowFpsSince = null;
      highFpsSince = null;
      revertPending = false;
      zoomAtRecovery = null;
      if (hud) hud.setAutoOptimizeProgress(0, false);
      return;
    }

    const threshold = typeof settings.autoOptimizeFpsThreshold === 'number' && settings.autoOptimizeFpsThreshold > 0
      ? settings.autoOptimizeFpsThreshold
      : 30;
    const sustainMs = (typeof settings.autoOptimizeSustainSeconds === 'number' && settings.autoOptimizeSustainSeconds > 0
      ? settings.autoOptimizeSustainSeconds
      : 6) * 1000;
    // Limite de RECUPERAÇÃO (configurável, "Limite de FPS para desativar
    // automaticamente" nas Configurações — sempre maior que "threshold",
    // acima) — usado nos DOIS lados agora (ver histerese na contagem de
    // ativar, logo abaixo, e na reversão depois de disparado, mais adiante).
    const recoveryThreshold = typeof settings.autoOptimizeDeactivateFpsThreshold === 'number'
      && settings.autoOptimizeDeactivateFpsThreshold > threshold
      ? settings.autoOptimizeDeactivateFpsThreshold
      : threshold * 1.5;
    const now = performance.now();

    if (!triggered) {
      // Ainda não otimizou: só fica de olho em quanto tempo o FPS está
      // sustentado ABAIXO do limite de disparo.
      highFpsSince = null;

      // Histerese também AQUI, na contagem de ativar (pedido do usuário):
      // com FPS oscilando bem em cima do limite de disparo (ex.: 29/31/29/31
      // em torno de um limite de 30), reiniciar a contagem TODA VEZ que o
      // FPS cruza de volta pra cima do limite fazia ela nunca acumular o
      // tempo sustentado necessário — ficava "começando e parando" sem
      // nunca dar tempo de disparar. Por isso a contagem só CANCELA de
      // verdade quando o FPS sobe até o limite de RECUPERAÇÃO (o mesmo já
      // configurável usado para reverter depois de disparado — bem mais
      // alto que o de disparo, ver comentário grande da função) — não basta
      // cruzar de volta o limite de disparo por um instante. O INÍCIO da
      // contagem continua sendo o limite de disparo mesmo (engine.fps > 0 &&
      // < threshold): só o CANCELAMENTO usa o limite mais alto.
      // engine.fps começa em 0 (nenhum quadro medido ainda) — ignorado dos
      // dois lados (nem inicia, nem cancela a contagem) pra não reagir a
      // esse valor de "aquecimento" antes da 1ª medição de verdade.
      const fpsMeasured = engine.fps > 0;
      if (lowFpsSince === null) {
        if (fpsMeasured && engine.fps < threshold) lowFpsSince = now;
      } else if (fpsMeasured && engine.fps >= recoveryThreshold) {
        lowFpsSince = null;
      }

      const elapsed = lowFpsSince === null ? 0 : now - lowFpsSince;
      if (hud) hud.setAutoOptimizeProgress(elapsed / sustainMs, lowFpsSince !== null, false);

      if (lowFpsSince !== null && elapsed >= sustainMs) {
        // Guarda como estava ANTES de mexer em qualquer coisa, pra poder
        // devolver exatamente igual quando o FPS se recuperar (ver
        // autoOptimizeKeepAfterTriggered, abaixo — se estiver "sim", este
        // snapshot fica guardado sem uso nenhum, inofensivo).
        preOptimizeSnapshot = {
          enableViewportCulling: settings.enableViewportCulling,
          lodByZoom: settings.lodByZoom,
          simplifiedRendering: settings.simplifiedRendering,
          monochromeRendering: settings.monochromeRendering,
          disableAntialiasing: settings.disableAntialiasing,
          performancePreset: settings.performancePreset,
        };
        // MESMA referência, também exposta diretamente em "settings" (não só
        // na variável local acima) — permite que a janela de Configurações
        // (settings.js, updatePresetUi) restaure estes valores na hora, caso
        // a pessoa volte para "Personalizado" manualmente ENQUANTO a
        // otimização automática ainda está ativa, em vez de continuar
        // mostrando os valores FORÇADOS (bug relatado pelo usuário: "as
        // marcações que antes estavam ali não são preservadas").
        settings._autoOptimizePrevValues = preOptimizeSnapshot;
        lowFpsSince = null;

        // "Apenas apresentar a notificação" (settings.autoOptimizeNotifyOnly,
        // padrão "não", pedido do usuário): com ela ligada, NÃO aplica as
        // mudanças sozinho — só avisa, com um botão (usando o mesmo ícone da
        // opção) para a pessoa decidir se quer ativar. Sem ela (padrão,
        // comportamento de sempre), aplica direto.
        if (settings.autoOptimizeNotifyOnly) {
          if (hud) hud.setAutoOptimizeProgress(0, false);
          if (notifications && typeof notifications.notify === 'function') {
            notifications.notify(
              `FPS abaixo de ${threshold} por ${Math.round(sustainMs / 1000)}s — otimizações de desempenho poderiam ser ativadas. Caminho: [[Configurações → "Otimização automática por FPS baixo"]]`,
              {
                label: 'Ativar agora',
                iconSvg: typeof AUTO_OPT_ICON_SVG !== 'undefined' ? AUTO_OPT_ICON_SVG : '',
                onClick: () => applyAutoOptimizations(),
              },
            );
          }
          // Sem "triggered = true" aqui: a barra de progresso reinicia e o
          // aviso pode aparecer de novo se o FPS continuar baixo depois —
          // "apenas notificar" não deve travar como se já tivesse agido.
          return;
        }

        applyAutoOptimizations();
        if (notifications && typeof notifications.notify === 'function') {
          // Botão de atalho pra a configuração específica — pedido do
          // usuário: "quando aparecerem as mensagens 'FPS baixo'... faça
          // aparecer o botão que leva direto para essa configuração
          // específica assim como você fez para os outros". Mesmo padrão já
          // usado em "Ativar agora" (ramo "apenas notificar", logo acima) e
          // em hud.onPixelatedIndicatorClick: abre a janela de
          // Configurações já rolada/destacada no campo certo.
          notifications.notify(
            `FPS abaixo de ${threshold} por ${Math.round(sustainMs / 1000)}s — otimizações de desempenho ativadas automaticamente.`,
            {
              label: 'Abrir configuração',
              iconSvg: typeof AUTO_OPT_ICON_SVG !== 'undefined' ? AUTO_OPT_ICON_SVG : '',
              onClick: () => settingsAction.onInvoke('autoOptimizeOnLowFps'),
            },
          );
        }
      }
      return;
    }

    // Já disparou. "Manter estado otimizado após ter sido ativado
    // automaticamente" (settings.autoOptimizeKeepAfterTriggered) trava aqui:
    // fica ligado para sempre, sem checar mais nada, até desligar à mão nas
    // Configurações — igual ao comportamento original desta função, antes da
    // reversão automática existir.
    lowFpsSince = null;
    if (settings.autoOptimizeKeepAfterTriggered) {
      highFpsSince = null;
      revertPending = false;
      if (hud) hud.setAutoOptimizeProgress(0, false);
      return;
    }

    const applyRevert = () => {
      if (preOptimizeSnapshot) Object.assign(settings, preOptimizeSnapshot);
      preOptimizeSnapshot = null;
      // Reversão de verdade concluída — o retrato "de antes" exposto para a
      // janela de Configurações (ver settings._autoOptimizePrevValues, mais
      // acima) não faz mais sentido, já que os campos de "settings" já
      // voltaram sozinhos ao valor de antes.
      settings._autoOptimizePrevValues = null;
      triggered = false;
      highFpsSince = null;
      revertPending = false;
      zoomAtRecovery = null;
      if (typeof engine._resizeCanvas === 'function') engine._resizeCanvas();
      if (hud) hud.setAutoOptimizeProgress(0, false);
      if (notifications && typeof notifications.notify === 'function') {
        // Mesmo botão de atalho da notificação "FPS abaixo de..." (acima) —
        // pedido do usuário: também vale para a mensagem de recuperação
        // ("FPS normal" de volta).
        notifications.notify(
          `FPS recuperado (acima de ${Math.round(recoveryThreshold)}) por ${Math.round(sustainMs / 1000)}s — otimizações de desempenho desligadas automaticamente, voltando ao que estava antes.`,
          {
            label: 'Abrir configuração',
            iconSvg: typeof AUTO_OPT_ICON_SVG !== 'undefined' ? AUTO_OPT_ICON_SVG : '',
            onClick: () => settingsAction.onInvoke('autoOptimizeOnLowFps'),
          },
        );
      }
    };

    // Exposto para a janela de Configurações (ver settings.js, botão
    // "Reverter otimizações" logo abaixo de "Ativar otimizações
    // automaticamente com FPS baixo") — pedido do usuário: um botão que só
    // aparece quando o FPS já disparou a otimização automática (ver
    // "settings._autoOptimizePrevValues", preenchido/limpo junto com
    // "preOptimizeSnapshot", acima/em applyRevert) e "autoOptimizeOnLowFps"
    // estiver ligado, e que retrocede manualmente as mudanças (mesma lógica
    // de sempre, "applyRevert" — não precisa esperar o FPS se recuperar
    // sozinho).
    settings._manualRevertAutoOptimize = applyRevert;

    // "Só reverter na troca de zoom" (settings.autoOptimizeRevertOnZoomChangeOnly)
    // — pedido do usuário: sem isso, perto do limite de recuperação a
    // otimização fica "pisca-pisca" (ativa, 6s depois desativa, 6s depois
    // ativa nde novo...) mesmo com a histerese de FPS de sempre, porque o
    // FPS realmente circula em torno dos dois limites por um tempo. Com a
    // opção ligada, assim que a condição de recuperação (FPS alto sustentado)
    // é satisfeita, a reversão fica "pendente" em vez de aplicada na hora —
    // só é aplicada de fato quando o ZOOM da câmera mudar (troca de nível,
    // não precisa ser um valor específico), um sinal bem mais raro/
    // intencional do que o FPS oscilar sozinho, então não fica trocando toda
    // hora. Enquanto pendente, a barra do HUD fica cheia (ver
    // Hud.setAutoOptimizeProgress) indicando "pronto para reverter, mexa no
    // zoom para aplicar".
    if (revertPending) {
      if (hud) hud.setAutoOptimizeProgress(1, true, true);
      const currentZoom = engine.camera ? engine.camera.scale : null;
      if (currentZoom !== null && zoomAtRecovery !== null && currentZoom !== zoomAtRecovery) {
        applyRevert();
      }
      return;
    }

    // Fica de olho em quanto tempo o FPS está sustentado acima do limite de
    // RECUPERAÇÃO (recoveryThreshold, calculado no topo desta função — ver
    // histerese no comentário grande acima), pra reverter.
    const isHigh = engine.fps >= recoveryThreshold;
    if (isHigh) {
      if (highFpsSince === null) highFpsSince = now;
    } else {
      highFpsSince = null;
    }

    const elapsed = highFpsSince === null ? 0 : now - highFpsSince;
    if (hud) hud.setAutoOptimizeProgress(elapsed / sustainMs, highFpsSince !== null, true);

    if (highFpsSince !== null && elapsed >= sustainMs) {
      if (settings.autoOptimizeRevertOnZoomChangeOnly) {
        revertPending = true;
        zoomAtRecovery = engine.camera ? engine.camera.scale : null;
        highFpsSince = null;
      } else {
        applyRevert();
      }
    }
  }, CHECK_INTERVAL_MS);
}

setupAutoSaveOnClose(engine, toolbar, appSettings);
setupAutoPerformanceOptimizer(engine, appSettings, notificationCenter, hud);

// Módulos "grandes" isolados (ver index.html) — cada init() é envolvido
// num try/catch próprio: um erro inesperado num módulo NUNCA deve impedir
// os outros de iniciar nem travar o carregamento do app inteiro (pedido
// explícito do usuário).
if (typeof initMinimap === 'function') {
  try {
    initMinimap(engine);
  } catch (err) {
    console.error('Minimapa não pôde iniciar:', err);
  }
}
// Ícone do Depurador de circuito na barra superior (ver
// initCircuitDebuggerIconButton, circuit-debugger.js) — chamado DEPOIS de
// initMinimap/da criação do Hud (ambos acima, já registraram seus próprios
// ícones em "#panel-icon-bar" — ver _rebuildPanelIconBar, hud.js, que
// reconstrói a barra inteira a cada registro), pra este botão não ser
// apagado por um rebuild posterior da barra.
if (typeof initCircuitDebuggerIconButton === 'function') {
  try {
    initCircuitDebuggerIconButton(engine);
  } catch (err) {
    console.error('Ícone do Depurador de circuito não pôde ser criado:', err);
  }
}
if (typeof initViewModes === 'function') {
  try {
    initViewModes(engine);
  } catch (err) {
    console.error('Barra de modos de visualização (placa/3D/blocos) não pôde iniciar:', err);
  }
}

engine.start();
