/**
 * function-profile.js
 *
 * "Perfil de funções: listar todas as funções + agrupamento/submenu" —
 * complementa o PerfProfiler (ver engine.js) e o painel de depuração
 * (hud.js), que só mostram trechos EXPLICITAMENTE instrumentados (com
 * PerfProfiler.begin/end à mão no código). Este módulo, em vez disso,
 * descobre TODAS as funções do projeto automaticamente (sem precisar listar
 * nada à mão, e sem nunca ficar desatualizado à medida que o projeto
 * cresce): qualquer "function nome() { ... }" declarada solta num <script>
 * do jeito que este projeto inteiro é escrito vira, sozinha, uma propriedade
 * do objeto global "window" — comparando os nomes que já existem em
 * "window" ANTES de qualquer script nosso carregar (ver
 * "window.__appBaselineGlobalKeys", capturado bem no topo do <head> do
 * index.html) com os que existem DEPOIS de tudo carregado, a diferença é
 * exatamente o conjunto de funções deste projeto — nenhuma lista mantida à
 * mão, que ficaria desatualizada a cada função nova.
 *
 * As funções descobertas são AGRUPADAS por uma heurística simples (nome do
 * arquivo/assunto mais provável, por palavras-chave no próprio nome — ver
 * _fnProfileGroupFor) e mostradas num "submenu" por grupo (elemento nativo
 * <details>/<summary> do HTML — recolhível, sem precisar reescrever nenhuma
 * lógica de recolher/expandir). Cada função que também aparece no ranking do
 * PerfProfiler (ver engine.js) ganha uma etiqueta com o tempo médio por
 * quadro medido de verdade; as demais (a grande maioria — só uma pequena
 * parte do código tem medição explícita) aparecem marcadas como "não
 * monitorada".
 *
 * Módulo isolado de propósito (mesma exigência do usuário para todo este
 * lote): só é acionado sob demanda (botão nas Configurações); se este
 * arquivo não carregar, ou algo aqui falhar, o resto do app (incluindo o
 * PerfProfiler/painel de depuração de verdade) continua funcionando
 * normalmente.
 */

/**
 * Heurística de agrupamento por palavra-chave no nome da função — cada
 * função cai no PRIMEIRO grupo cujo padrão bater; a ordem das regras importa
 * (padrões mais específicos primeiro, o "catch-all" de motor/render por
 * último, já que palavras como "render"/"update" aparecem em quase tudo).
 */
const FUNCTION_PROFILE_GROUP_RULES = [
  [/^_vm|viewMode|ViewMode/, 'Modos de visualização (placa/3D/blocos)'],
  [/[Ss]lide[Dd]eck|[Ss]lide[Bb]uilder|_slideBuilder|_captureCurrentSlide/, 'Slides (montagem/reprodução)'],
  [/[Cc]ircuit[Dd]ebugger|diagnoseComponent|scanCircuitForAnomalies|answerCircuitQuestion|_debug[A-Z]/, 'Depurador de circuito'],
  [/[Bb]us(Editor|Bundle|Info|Connection|MiniEditor)|_busEditor/, 'Barramento'],
  [/[Mm]inimap/, 'Minimapa'],
  [/[Bb]enchmark/, 'Benchmark (desenho direto x minibuffer)'],
  [/[Cc]omposite|buildCompositeComponent|dismantleCompositeComponent|openCompositeSubEditor/, 'Montar componente (caixa/segundo editor)'],
  [/[Pp]resenter|^pp[A-Z_]|flashButton|moveCursor|_buildPresenterSteps|_runWithUndoSuspended/, 'Apresentador do projeto (roteiro fixo)'],
  [/[Cc]omponent[Ee]ditor|buildDefinitionFrom|registerComponent|rotateComponentDefinition/, 'Editor de componentes'],
  [/[Ss]ession|[Ll]oadSession|[Ss]aveSession|Json(Download|WithPicker)|autoSessionFilename/, 'Sessão (salvar/abrir/auto-save)'],
  [/[Hh]istory|[Uu]ndo|[Rr]edo/, 'Histórico (desfazer/refazer)'],
  [/[Ss]ettings|appSettings|highlightKey|_makeSectionsCollapsible/, 'Configurações'],
  [/getUiPref|setUiPref|UI_PREFS/, 'Preferências de UI (localStorage)'],
  [/[Hh]ud|PerfProfiler|perfProfiler|_createPerf/, 'HUD / perfil de desempenho'],
  [/[Ww]ire[A-Z]|Roteador|[Nn]ode[A-Z]|GridNode|mergeNodeWires|deleteNodeAndConnectedWires/, 'Fios e nós'],
  [/[Tt]oolbar|[Tt]ool[A-Z]|createUndoAction|createRedoAction|createHistoryAction/, 'Ferramentas / barra lateral'],
  [/[Cc]amera/, 'Câmera'],
  [/notification|Notification/, 'Notificações'],
  [/[Dd]ialog|[Cc]hoice|[Ff]orm[A-Z]|showContextMenu/, 'Diálogos / UI genérica'],
  [/[Ss]imulat|effectiveRelay|effectiveResistor|effectiveDiode|resolveWireVoltage/, 'Simulação do circuito'],
  [/[Ee]ngine|render|update|tick|invalidateStaticLayer/, 'Motor / render'],
];

function _fnProfileGroupFor(name) {
  for (const [re, group] of FUNCTION_PROFILE_GROUP_RULES) {
    if (re.test(name)) return group;
  }
  return 'Outras';
}

/**
 * Descobre, por diferença com "window.__appBaselineGlobalKeys" (capturado
 * no topo do index.html, antes de qualquer script nosso), todas as funções
 * globais deste projeto. Devolve uma lista ordenada de nomes.
 */
function listAllAppFunctions() {
  const baseline = new Set(window.__appBaselineGlobalKeys || []);
  const names = [];
  Object.getOwnPropertyNames(window).forEach((key) => {
    if (baseline.has(key)) return;
    let value;
    try {
      value = window[key];
    } catch (err) {
      return; // alguma propriedade "getter" que lança ao ler — ignora, sem quebrar a varredura inteira
    }
    if (typeof value === 'function') names.push(key);
  });
  names.sort((a, b) => a.localeCompare(b));
  return names;
}

/** Agrupa os nomes (ver listAllAppFunctions) pela heurística de _fnProfileGroupFor, em ordem alfabética de grupo. */
function _fnProfileBuildGroups(names) {
  const byGroup = new Map();
  names.forEach((name) => {
    const group = _fnProfileGroupFor(name);
    if (!byGroup.has(group)) byGroup.set(group, []);
    byGroup.get(group).push(name);
  });
  return Array.from(byGroup.entries()).sort((a, b) => a[0].localeCompare(b[0]));
}

/**
 * Abre o diálogo "Perfil de funções": lista todas as funções descobertas,
 * agrupadas por assunto, cada grupo num <details> (submenu nativo,
 * recolhível). Funções também presentes no ranking do PerfProfiler (ver
 * engine.js) ganham uma etiqueta com o tempo médio medido por quadro; as
 * demais aparecem marcadas como "não monitorada".
 */
function openFunctionProfileDialog(engine) {
  const names = listAllAppFunctions();
  const groups = _fnProfileBuildGroups(names);

  const rankingByLabel = new Map();
  if (typeof PerfProfiler !== 'undefined' && PerfProfiler.enabled) {
    PerfProfiler.ranking().forEach((item) => rankingByLabel.set(item.label, item));
  }

  const overlay = document.createElement('div');
  overlay.className = 'choice-dialog-overlay';
  const panel = document.createElement('div');
  panel.className = 'choice-dialog-panel function-profile-panel';

  const titleEl = document.createElement('div');
  titleEl.className = 'choice-dialog-title';
  titleEl.textContent = `Perfil de funções (${names.length} encontradas)`;
  panel.appendChild(titleEl);

  const messageEl = document.createElement('div');
  messageEl.className = 'choice-dialog-message';
  messageEl.textContent = 'Todas as funções do projeto, descobertas automaticamente (nada mantido à mão — nunca fica '
    + 'desatualizado) e agrupadas por assunto. Clique num grupo para expandir. Uma etiqueta verde indica que a função '
    + 'está sendo medida de verdade pelo "Modo de depuração" (ver Configurações → Desempenho avançado); as demais não '
    + 'têm medição explícita no código.';
  panel.appendChild(messageEl);

  if (!(typeof PerfProfiler !== 'undefined' && PerfProfiler.enabled)) {
    const warn = document.createElement('div');
    warn.className = 'function-profile-warning';
    warn.textContent = 'Aviso: o "Modo de depuração" (PerfProfiler) está desligado agora — nenhuma função vai aparecer '
      + 'com tempo medido até ligá-lo nas Configurações.';
    panel.appendChild(warn);
  }

  const list = document.createElement('div');
  list.className = 'function-profile-groups';
  groups.forEach(([groupName, groupNames]) => {
    const details = document.createElement('details');
    details.className = 'function-profile-group';
    const summary = document.createElement('summary');
    summary.textContent = `${groupName} (${groupNames.length})`;
    details.appendChild(summary);

    const ul = document.createElement('ul');
    ul.className = 'function-profile-fn-list';
    groupNames.forEach((name) => {
      const li = document.createElement('li');
      const nameEl = document.createElement('span');
      nameEl.className = 'function-profile-fn-name';
      nameEl.textContent = name;
      li.appendChild(nameEl);
      const measured = rankingByLabel.get(name);
      const badge = document.createElement('span');
      if (measured) {
        badge.className = 'function-profile-badge function-profile-badge-measured';
        badge.textContent = `${measured.avgMsPerFrame.toFixed(3)} ms/quadro`;
      } else {
        badge.className = 'function-profile-badge function-profile-badge-unmeasured';
        badge.textContent = 'não monitorada';
      }
      li.appendChild(badge);
      ul.appendChild(li);
    });
    details.appendChild(ul);
    list.appendChild(details);
  });
  panel.appendChild(list);

  const buttonsEl = document.createElement('div');
  buttonsEl.className = 'choice-dialog-buttons';
  panel.appendChild(buttonsEl);

  function finish() {
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown);
  }
  function onKeyDown(e) { if (e.key === 'Escape') finish(); }
  document.addEventListener('keydown', onKeyDown);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) finish(); });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'choice-dialog-btn';
  closeBtn.textContent = 'Fechar';
  closeBtn.addEventListener('click', finish);
  buttonsEl.appendChild(closeBtn);

  overlay.appendChild(panel);
  document.body.appendChild(overlay);
}
