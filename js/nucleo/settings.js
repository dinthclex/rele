/**
 * Detecta (heuristicamente) um dispositivo móvel/touch — usado para desligar
 * automaticamente opções que não fazem sentido ou pesam mais em celular/
 * tablet (ex.: "Buffer secundário para o hover" — hover não existe de
 * verdade em tela touch). Combina duas pistas: ponteiro "grosso" (sem
 * precisão de mouse — matchMedia) e o quanto de pontos de toque o
 * dispositivo relata (navigator.maxTouchPoints). Nenhuma das duas sozinha é
 * perfeita (ex.: notebooks touchscreen têm maxTouchPoints > 0 mas também
 * mouse de verdade) — exigir as DUAS ao mesmo tempo reduz falso-positivo em
 * notebooks híbridos.
 */
function isMobileDevice() {
  try {
    const coarsePointer = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(pointer: coarse)').matches;
    const touchPoints = typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number'
      ? navigator.maxTouchPoints
      : 0;
    return !!(coarsePointer && touchPoints > 0);
  } catch (err) {
    return false;
  }
}

/**
 * settings.js
 *
 * Janela de configurações do app, acessível pela barra lateral (botão de
 * engrenagem). Guarda preferências simples num objeto em memória — nada de
 * localStorage (não é permitido neste projeto): a cada carregamento da
 * página, as opções voltam ao valor padrão descrito abaixo, A NÃO SER que a
 * sessão aberta já traga suas próprias (ver buildSessionData/
 * restoreSceneSnapshot — todas as opções deste arquivo são salvas no projeto).
 *
 * Opções atuais:
 *   - autoSaveSession ("Salvar sessão"): sim/não, padrão "não". Controla se
 *     setupAutoSaveOnClose (session.js) baixa automaticamente um arquivo de
 *     sessão ao fechar a aba/navegador. Com "não" (padrão), fechar a página
 *     não baixa nada sozinho — o usuário decide quando salvar, pelo botão
 *     "Salvar sessão" de sempre.
 *   - highlightEnergizedWires: sim/não, padrão "não". Destaca (muda de cor)
 *     os fios que estiverem com tensão de verdade (não flutuante, não 0V)
 *     durante a simulação — ver WireObject.render/resolveWireVoltage
 *     (tools.js).
 *   - showCurrentDirection: sim/não, padrão "não". Desenha uma setinha no
 *     meio de cada fio energizado indicando o SENTIDO aproximado do fluxo
 *     (de quem "gera" o valor — Vcc/GND/fonte/saída de porta lógica — para
 *     quem só recebe). É uma CONVENÇÃO VISUAL, não um cálculo elétrico de
 *     corrente de verdade: um fio ideal (resistência zero) não tem um
 *     "sentido de corrente" próprio, já que as duas pontas são o MESMO nó
 *     elétrico (ver computeWireDirectionHints, tools.js).
 *
 * Opções de DESEMPENHO (ver "Desempenho com centenas/milhares de
 * componentes" em simulation-info.js para uma explicação técnica completa
 * de cada uma):
 *   - performancePreset: 'melhor-desempenho' | 'melhor-detalhamento' |
 *     'customizado', padrão 'customizado'. Perfil rápido que aplica um
 *     conjunto inteiro de opções de uma vez (ver PERFORMANCE_PRESETS,
 *     abaixo) — só com 'customizado' cada opção individual (as seis
 *     seguintes) fica editável separadamente; com um dos outros dois, elas
 *     são sobrescritas pelos valores do perfil ao salvar.
 *   - enableViewportCulling: sim/não, padrão "sim". Não desenha componentes
 *     totalmente fora da área visível da câmera (ver Engine._render/
 *     _computeVisibleWorldRect, engine.js). Sem custo de qualidade nenhum
 *     para o que já está na tela — fica ligado por padrão.
 *   - lodByZoom: sim/não, padrão "não". Troca o desenho detalhado por um
 *     retângulo simples só quando a câmera está bem afastada (ver
 *     shouldUseSimplifiedRendering/drawComponentSimplified, tools.js).
 *   - simplifiedRendering: sim/não, padrão "não". Mesma troca de lodByZoom,
 *     só que o tempo todo, em qualquer zoom.
 *   - monochromeRendering: sim/não, padrão "não". Desenha só em tons de
 *     preto/branco/cinza (sem gradiente, sem cor própria de cada peça) —
 *     ver drawComponentShape/drawComponentSimplified, tools.js.
 *   - disableAntialiasing: sim/não, padrão "não". Desliga a suavização de
 *     bordas do canvas (ctx.imageSmoothingEnabled) — fica com aparência
 *     "pixelizada".
 *   - groupOptimizationForSimpleCircuits: sim/não, padrão "não". Caminho
 *     mais direto para calcular a lógica de cada quadro quando TODO
 *     componente da grade é Vcc/GND/chave/relé/fonte (nenhum Resistor/
 *     Diodo/porta lógica) — ver isSimpleCircuitProject/tools.js.
 *   - autoOptimizeOnLowFps: sim/não, padrão "sim". Liga sozinho as opções
 *     acima (equivalente ao perfil "Melhor desempenho") quando o FPS medido
 *     fica abaixo de autoOptimizeFpsThreshold por autoOptimizeSustainSeconds
 *     segundos seguidos — ver setupAutoPerformanceOptimizer, main.js (que
 *     também enche a barra de progresso do HUD enquanto conta, ver hud.js).
 *   - autoOptimizeNotifyOnly: sim/não, padrão "sim" (pedido do usuário —
 *     task #480). Suboção da acima: com "sim", ao detectar FPS baixo por
 *     tempo suficiente o app NÃO aplica as otimizações sozinho — só mostra
 *     uma notificação explicando o caminho pra ativar na mão, com um botão
 *     de atalho (já com o mesmo ícone da opção) pra ativar na hora — ver
 *     applyAutoOptimizations/setupAutoPerformanceOptimizer, main.js, e o
 *     parâmetro "action" de NotificationCenter.notify, notifications.js.
 *   - autoOptimizeFpsThreshold: número, padrão 30. Limite de FPS usado pela
 *     opção acima para ATIVAR sozinho.
 *   - autoOptimizeDeactivateFpsThreshold: número, padrão 45. Limite de FPS
 *     (maior que o de ativar, de propósito — ver histerese no comentário
 *     grande de setupAutoPerformanceOptimizer, main.js) usado para DESATIVAR
 *     sozinho, devolvendo as seis opções ao que estavam antes de disparar —
 *     só conta enquanto autoOptimizeKeepAfterTriggered (abaixo) estiver
 *     "não". Se, na janela de Configurações, esse valor for digitado igual
 *     ou menor que autoOptimizeFpsThreshold, um valor mínimo seguro (o de
 *     ativar + 1) é usado no lugar, para não perder a histerese sem querer.
 *   - autoOptimizeKeepAfterTriggered: sim/não, padrão "não". Quando "sim", a
 *     opção nunca desliga sozinha depois de ativada (mesmo que o FPS se
 *     recupere bem) — precisa desligar à mão; autoOptimizeDeactivateFpsThreshold
 *     fica sem efeito nesse caso. Quando "não" (padrão), desliga sozinha ao
 *     detectar o FPS recuperado (ver acima).
 *   - autoOptimizeSustainSeconds: número, padrão 6. Quantos segundos
 *     SEGUIDOS o FPS precisa ficar abaixo/acima do limite correspondente
 *     antes de ativar/desativar sozinho — editável para quem quiser reagir
 *     mais rápido (menos segundos) ou tolerar soluços passageiros maiores
 *     (mais segundos) antes de mexer em qualquer opção. Usado tanto para
 *     ativar quanto para desativar (não há um campo separado para cada).
 */

/**
 * Ícone "pixelizado" (grade de quadrados, tipo mosaico/xadrez) — representa
 * a opção "Desabilitar antialiasing" (ver PIXELATED_MODE_ICON_SVG usado
 * tanto aqui, ao lado da linha correspondente no formulário, quanto no HUD
 * — ver Hud._createPixelatedIndicator, hud.js — enquanto a opção estiver
 * ligada). Um ícone só, reaproveitado nos dois lugares, ajuda a associar
 * rapidamente "isso no HUD" com "essa opção nas Configurações".
 */
/**
 * Última posição de rolagem da área de campos (".settings-dialog-fields-scroll",
 * mais abaixo) — em memória (não localStorage, mesma filosofia do resto do
 * projeto), guardada FORA de openSettingsDialog (que recria o formulário do
 * zero a cada chamada) para sobreviver a fechar e reabrir a janela na mesma
 * sessão da página. Sem isto, toda vez que a janela era reaberta a rolagem
 * voltava pro topo, obrigando a rolar de novo até a opção que se estava
 * ajustando (bug relatado pelo usuário).
 */
let _settingsLastScrollTop = 0;

const PIXELATED_MODE_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <rect x="2" y="2" width="8" height="8" fill="#e8a33d"/>
    <rect x="14" y="2" width="8" height="8" fill="#e8a33d" opacity="0.55"/>
    <rect x="2" y="14" width="8" height="8" fill="#e8a33d" opacity="0.55"/>
    <rect x="14" y="14" width="8" height="8" fill="#e8a33d"/>
  </svg>`;
const CANVAS_ALPHA_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="#e8a33d" stroke-width="1.6"/>
    <path d="M3 3l18 18" stroke="#e8a33d" stroke-width="1.6"/>
  </svg>`;
const RENDER_ON_DEMAND_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <circle cx="12" cy="12" r="9" fill="none" stroke="#e8a33d" stroke-width="1.6"/>
    <path d="M12 7v5l3.2 3.2" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`;
const SIMULATION_ON_DEMAND_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <path d="M4 12h4l2-7 4 14 2-7h4" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
const AUTO_OPT_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <path d="M12 3l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="none" stroke="#e8a33d" stroke-width="1.4"/>
  </svg>`;
const ZOOM_BUFFER_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="#e8a33d" stroke-width="1.4"/>
    <rect x="7" y="7" width="10" height="10" rx="1" fill="none" stroke="#e8a33d" stroke-width="1.4"/>
  </svg>`;
const HOVER_LAYER_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <rect x="3" y="3" width="13" height="13" rx="2" fill="none" stroke="#e8a33d" stroke-width="1.4"/>
    <rect x="8" y="8" width="13" height="13" rx="2" fill="none" stroke="#e8a33d" stroke-width="1.4" stroke-dasharray="2.5,2"/>
  </svg>`;

/**
 * Ícones das cinco opções "básicas" de desempenho que ainda não tinham um
 * (a sexta, "Desabilitar antialiasing", já usa PIXELATED_MODE_ICON_SVG,
 * acima) — mesma ideia das demais: reaproveitados tanto ao lado do campo
 * aqui no formulário quanto no indicador do HUD enquanto a opção estiver
 * ativa (ver Hud._createPerfIndicators, hud.js).
 */
const VIEWPORT_CULLING_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <rect x="3" y="5" width="14" height="14" stroke="#4fc3f7" stroke-width="1.6" fill="none"/>
    <circle cx="17" cy="12" r="5" stroke="#4fc3f7" stroke-width="1.6" fill="none" stroke-dasharray="2,2" opacity="0.6"/>
  </svg>`;
const LOD_ZOOM_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <circle cx="10" cy="10" r="6" stroke="#81c784" stroke-width="1.6" fill="none"/>
    <line x1="14.2" y1="14.2" x2="20" y2="20" stroke="#81c784" stroke-width="1.6" stroke-linecap="round"/>
    <line x1="7" y1="10" x2="13" y2="10" stroke="#81c784" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`;
const SIMPLIFIED_RENDERING_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <rect x="4" y="7" width="16" height="10" rx="1.5" fill="#64b5f6" opacity="0.85"/>
    <circle cx="4" cy="12" r="1.8" fill="#1e1e1e" stroke="#64b5f6" stroke-width="1"/>
    <circle cx="20" cy="12" r="1.8" fill="#1e1e1e" stroke="#64b5f6" stroke-width="1"/>
  </svg>`;
const MONOCHROME_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <circle cx="12" cy="12" r="9" fill="#fff" stroke="#999" stroke-width="1"/>
    <path d="M12 3a9 9 0 0 1 0 18z" fill="#333"/>
  </svg>`;
const GROUP_OPT_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" fill="#ffd54f"/>
  </svg>`;
// Zigue-zague de resistor — indicador do HUD mostrando que a grade tem pelo
// menos um Resistor/Diodo/porta lógica (ver projectHasResistorDiodeOrGate,
// tools.js, e Hud._createRdgIndicator, hud.js) — pedido do usuário: essa
// informação é importante o bastante (é justamente o que desliga "Otimizar
// projetos simples") para merecer um aviso sempre visível, não só a
// tooltip da opção nas Configurações.
const RDG_PRESENT_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <path d="M2 12h3l1.5-4 3 8 3-8 3 8 1.5-4H22" fill="none" stroke="#e8a33d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;

/**
 * Ícones das opções de "Desempenho avançado" (mesma ideia de
 * PIXELATED_MODE_ICON_SVG, acima): cada um reaproveitado tanto ao lado do
 * campo correspondente aqui no formulário quanto no indicador do HUD
 * enquanto a opção estiver ativa (ver Hud._createPerfIndicators, hud.js) —
 * um ícone só por opção, pra associar rapidamente "isso no HUD" com "essa
 * opção nas Configurações".
 */
const PATH2D_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <rect x="3" y="4" width="6" height="6" fill="#4fc3f7"/>
    <rect x="10" y="4" width="6" height="6" fill="#4fc3f7"/>
    <rect x="17" y="4" width="4" height="6" fill="#4fc3f7"/>
    <rect x="3" y="12" width="6" height="6" fill="#4fc3f7" opacity="0.6"/>
    <rect x="10" y="12" width="6" height="6" fill="#4fc3f7" opacity="0.6"/>
  </svg>`;
const CODEGEN_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <path d="M8 5 3 12l5 7" stroke="#ba68c8" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M16 5l5 7-5 7" stroke="#ba68c8" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
const STATIC_CACHE_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <rect x="3" y="4" width="18" height="16" rx="2" stroke="#8bc34a" stroke-width="1.5" fill="none"/>
    <rect x="6" y="7" width="12" height="3" fill="#8bc34a" opacity="0.7"/>
    <rect x="6" y="12" width="8" height="3" fill="#8bc34a" opacity="0.4"/>
  </svg>`;
const RENDER_SCALE_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <rect x="3" y="3" width="18" height="18" stroke="#ff8a65" stroke-width="1.5" fill="none"/>
    <rect x="8" y="8" width="8" height="8" fill="#ff8a65" opacity="0.6"/>
  </svg>`;
const SPATIAL_INDEX_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <g stroke="#4fc3f7" stroke-width="1.2" stroke-dasharray="2,2">
      <line x1="3" y1="9" x2="21" y2="9"/>
      <line x1="3" y1="15" x2="21" y2="15"/>
      <line x1="9" y1="3" x2="9" y2="21"/>
      <line x1="15" y1="3" x2="15" y2="21"/>
    </g>
  </svg>`;
const REDUCE_ALLOC_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <circle cx="12" cy="12" r="8" stroke="#9ccc65" stroke-width="1.5" fill="none"/>
    <path d="M8 12h8M12 8v8" stroke="#9ccc65" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`;
const MAX_SUBSTEPS_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <path d="M3 17l4-6 4 3 4-8 4 5" stroke="#e57373" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
const PERF_PROFILER_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <path d="M4 20V10M9 20V4M14 20v-7M19 20V8" stroke="#4fc3f7" stroke-width="1.8" fill="none" stroke-linecap="round"/>
  </svg>`;
const HIDE_TEXT_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <path d="M5 6h14M9 6v13M15 6v13M7 19h4m2 0h4" stroke="#ba68c8" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <line x1="3" y1="3" x2="21" y2="21" stroke="#ba68c8" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`;
const SIMPLIFIED_PRESENTATION_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <path d="M4 20L20 4M8 4h12v12" stroke="#ff8a65" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;

// Ícone genérico usado nos botões 30x30 da faixa de opções de cada seção
// (ver _buildSectionIconStrip, abaixo) para as opções que NÃO têm um SVG
// próprio (a maioria passa "null" como iconSvg em _appendYesNoRow) — pedido
// do usuário: "coloque como botões 30x30 TODAS as opções dessa seção", não só
// as que já tinham indicador de HUD com ícone dedicado.
const DEFAULT_OPTION_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="14" height="14">
    <circle cx="12" cy="12" r="7" fill="none" stroke="#9fb4c0" stroke-width="1.6"/>
    <circle cx="12" cy="12" r="2.4" fill="#9fb4c0"/>
  </svg>`;

/**
 * Todos os valores forçados pelo "Modo de apresentação 'drasticamente
 * simplificado'" (ver appSettings.simplifiedPresentationMode, campo no
 * formulário mais abaixo) — a alternativa MAIS extrema de todas, além do
 * preset "Melhor desempenho" (PERFORMANCE_PRESETS, abaixo): liga TODAS as
 * opções de desempenho de uma vez (as seis básicas + as avançadas), incluindo
 * uma escala de renderização reduzida e "Não imprimir os textos" sempre — e,
 * diferente de qualquer preset, também simplifica a PRÓPRIA apresentação do
 * programa (não só o desenho da grade): ver Engine._render (engine.js,
 * pula o destaque de hover) e Hud.update (hud.js, esconde campos
 * secundários do HUD) — pedido explícito do usuário como o caso mais
 * pesado possível (dezenas de milhares de componentes, por exemplo).
 */
const SIMPLIFIED_PRESENTATION_VALUES = {
  enableViewportCulling: true,
  lodByZoom: true,
  simplifiedRendering: true,
  monochromeRendering: true,
  disableAntialiasing: true,
  renderResolutionScale: 0.5,
  hideComponentTexts: true,
  hideComponentTextsCondition: 'always',
};

/**
 * Perfis de desempenho prontos (ver "performancePreset", acima, e o campo
 * "Perfil de desempenho" no formulário, mais abaixo): "values" é null para
 * 'customizado' (nesse caso as seis opções individuais ficam editáveis, sem
 * nenhum valor forçado); para os outros dois, "values" é aplicado por cima
 * do estado ao salvar, ignorando o que os campos individuais (escondidos
 * nesse caso) mostravam.
 */
const PERFORMANCE_PRESETS = {
  'melhor-desempenho': {
    label: 'Melhor desempenho',
    explain: 'Liga tudo que ajuda a taxa de quadros: zoom simplificado, desenho '
      + 'sempre simplificado, só preto e branco e sem antialiasing (visual '
      + 'pixelizado). Melhor escolha para centenas/milhares de componentes na '
      + 'grade — ao custo do visual detalhado de cada peça.',
    values: {
      enableViewportCulling: true,
      lodByZoom: true,
      simplifiedRendering: true,
      monochromeRendering: true,
      disableAntialiasing: true,
    },
  },
  'melhor-detalhamento': {
    label: 'Melhor detalhamento',
    explain: 'Mantém o desenho de cada componente sempre completo '
      + '(gradientes, cores próprias, texto, antialiasing). Só o corte por '
      + 'visibilidade continua ligado (não custa NADA de qualidade — só '
      + 'deixa de desenhar o que já está fora da tela mesmo). Ideal quando o '
      + 'visual importa mais que a taxa de quadros, ou com poucos '
      + 'componentes na grade.',
    values: {
      enableViewportCulling: true,
      lodByZoom: false,
      simplifiedRendering: false,
      monochromeRendering: false,
      disableAntialiasing: false,
    },
  },
  customizado: {
    label: 'Personalizado',
    explain: 'Escolha cada opção de desempenho manualmente, abaixo.',
    values: null,
  },
};

/** Cria o objeto de configurações com os valores padrão (sempre os mesmos ao carregar a página). */
function createAppSettings() {
  return {
    autoSaveSession: false,
    highlightEnergizedWires: false,
    // "Diagrama de blocos" (ver view-modes.js, _vmRenderBlocks): a "animação"
    // pedida pelo usuário pra este modo é a ativação (destaque colorido) das
    // linhas que ligam as caixas — reflete se existe tensão de verdade
    // passando por aquela ligação no circuito real, com a simulação rodando
    // (mesmo critério de "energizado" usado no destaque de fio da grade
    // normal — ver resolveWireVoltage). Ligado por padrão; desligar volta as
    // linhas para a cor neutra de sempre, sem nenhum destaque.
    blockDiagramWireEnergizeAnimation: true,
    // "Alinhar à grade" (Diagrama de blocos, ferramenta "Mover" — ver
    // view-modes.js, blockToolMode==='move') — pedido do usuário. Desligado
    // por padrão (mover livre, exatamente como já era); ligando, cada caixa
    // arrastada encaixa nos mesmos pontos da grade principal (reaproveita
    // snapToWorldGrid, tools.js).
    blockDiagramSnapToGrid: false,
    showCurrentDirection: false,
    // "Minimapa geral" (ver minimap.js) — ligado por padrão, puramente
    // informativo/de navegação, sem custo de desempenho relevante (roda no
    // próprio temporizador de 250ms, longe do _render() de verdade).
    showMinimap: true,
    // Visibilidade do HUD principal (ver hud.js, Hud.update — o "x" na
    // barra de título e o ícone "HUD" na barra superior de 30x30 leem/
    // escrevem esta opção — task #255). Ligado por padrão (nunca escondia
    // antes de existir esta opção).
    showHud: true,
    // Roteador (roteador.js). organizeWireRouting: fios novos, criados sem
    // desenhar nenhuma quebra no meio, têm o caminho escolhido por ele. Desligado
    // por padrão a pedido do usuário ("roteamento automático de fio como opção,
    // padrão desligado"); os comandos "Rotear" funcionam de qualquer jeito.
    organizeWireRouting: false,
    // 'livre' = um fio pode cruzar outro em ângulo reto; 'jumper' = placa de uma
    // face: para passar por cima de uma trilha, salta com um Jumper.
    wireCrossing: 'livre',
    // Refaz o traçado dos fios que saem de um componente quando ele é arrastado.
    rerouteOnMove: false,
    // Encaixe de ângulo com SHIFT, em graus. 0 = o de cada ferramenta (fios e
    // barramento 45, desenhos 15) — ver encaixarAngulo, tools.js.
    shiftAngleStep: 0,
    // "Encaixe na grade" — ver snapToWorldGrid/tools.js. Com "não", pontos de
    // fio/barramento/componente ficam soltos onde o cursor estiver (desenho
    // livre, sem grade nenhuma).
    gridSnapEnabled: true,
    // Distância de encaixe (mundo), pedido do usuário ("configurável, hoje
    // 10px") — ver _effectiveGridSnapSpacing/tools.js.
    gridSnapSpacing: 10,
    // "Lembrar preferências neste navegador" (task #449) — DESLIGADO por
    // padrão, pedido explícito do usuário: "se já tiver uma opção nas
    // configurações para isso, deixe-a desativada". Com ela desligada, nada
    // é lido nem gravado em localStorage; cada sessão começa nos padrões de
    // fábrica, e o único jeito de levar ajustes adiante é salvar/abrir o
    // arquivo do projeto. Hoje só o Barramento usa esse armazenamento
    // (quantidade de fios e distância entre fios de barramentos NOVOS — ver
    // getBusDefaultLaneCount/getBusDefaultLaneSpacing, bus-component.js);
    // era exatamente por isso que a quantidade padrão aparecia com o valor da
    // sessão anterior em vez dos 8 de fábrica.
    persistUiPrefs: false,
    performancePreset: 'customizado',
    // "Desconsiderar margem de corte" (ver Engine._computeVisibleWorldRect,
    // engine.js) — desligada por padrão (mantém a folga de segurança contra
    // "pop" visual na borda).
    ignoreCullingMargin: false,
    enableViewportCulling: true,
    lodByZoom: false,
    simplifiedRendering: false,
    monochromeRendering: false,
    // Cor do TRAÇO (contorno/linhas/terminais/texto) quando
    // "monochromeRendering" (acima) estiver ligado — qualquer cor, não só
    // preto/branco (nome antigo da opção). Ver _monoColor, tools.js.
    monochromeColor: '#000000',
    // Cor do FUNDO/preenchimento — de propósito DIFERENTE da cor de traço
    // acima, senão o contorno de cada peça se perde dentro do preenchimento
    // (ver comentário grande em _monoColor/_monoFillColorBase, tools.js).
    monochromeFillColor: '#555555',
    disableAntialiasing: false,
    // "Desabilitar transparência do canvas" (ver Engine, engine.js —
    // "getContext('2d', { alpha: false })"): avisa o navegador de antemão
    // que NENHUM pixel do canvas jamais ficará parcialmente transparente —
    // ele pode então pular a etapa de "compor" o canvas com o que estiver
    // atrás dele (a página, neste caso — sempre a mesma cor de fundo sólida,
    // ver CSS "canvas { background: #1e1e1e }") a cada quadro, um ganho de
    // desempenho real em cenas grandes, sem NENHUMA mudança visual (a grade
    // já preenche o quadro inteiro, nunca deixa nada "vazando" por trás).
    // IMPORTANTE: só tem efeito na próxima vez que a página for recarregada
    // (F5) — o navegador decide isso uma única vez, no exato momento em que
    // o canvas é criado (getContext), não é algo que dá pra trocar depois
    // em tempo real como a maioria das outras opções desta tela.
    // v0.195: ligado por padrão. Medido sem placa de vídeo, só TOCAR num
    // canvas de tela cheia com transparência já limita a ~36 quadros por
    // segundo; opaco, ~48.
    disableCanvasAlpha: true,
    // v0.195: "Desenho rápido" da grade 2D (ver desenho-2d.js).
    enableFastRender: true,
    // "Redesenhar sob demanda" (ver Engine.requestRender()/"_renderGraceMs",
    // engine.js) — inspirado num exemplo enviado pelo usuário (canvas-wheel.
    // html): só redesenha o canvas quando algo muda de verdade (entrada de
    // mouse/teclado, ou simulação ativa), em vez de todo quadro incondicio-
    // nalmente. Desligado por padrão — é uma otimização agressiva o
    // suficiente para poder atrasar efeitos puramente baseados em tempo que
    // não estejam cobertos pelos gatilhos de entrada.
    // Ligado por padrão a partir de agora (pedido do usuário) — com os
    // gatilhos combinados ("clicar e arrastar", "hover mudou de alvo") e o
    // ajuste fino por gatilho já implementados, o comportamento padrão
    // ficou confiável o bastante pra valer a pena por padrão.
    enableRenderOnDemand: true,
    // "Buffer secundário do hover" (ver Engine._hoverLayerCtx/renderToLayer,
    // engine.js/tools.js) — mutuamente exclusivo com o gatilho combinado
    // "hover mudou de alvo" (renderOnDemandTriggers.hover, abaixo): só um
    // dos dois fica ligado por vez (ver UI em settings.js, mais abaixo).
    // Como "disableCanvasAlpha", só decidido na criação do canvas — precisa
    // recarregar a página para ligar/desligar de verdade. Desligado por
    // padrão.
    enableHoverLayer: false,
    // Ver SIMULATION_ON_DEMAND_ICON_SVG/comentário acima. v0.195: ligado por
    // padrão — o motor novo só para quando o próximo passo com certeza daria
    // o mesmo resultado (ver MotorCircuito.assentado, motor-simulacao.js).
    simulationOnDemand: true,
    // "Buffer de canvas por nível de zoom, com margem" (ver
    // Engine._renderViaZoomBuffer/_captureZoomBuffer, engine.js) — desligado
    // por padrão (só ajuda em cenas MUITO grandes, e só enquanto "Ativar
    // animação" estiver desligado). "zoomBufferMarginPx" é a folga extra (em
    // px do mundo) capturada além da área visível, pra aguentar um pan
    // razoável sem precisar recapturar a cada quadro.
    enableZoomTiledBuffer: false,
    zoomBufferMarginPx: 400,
    // Um interruptor por GATILHO (ver Engine.requestRender(trigger), engine.js)
    // — todos ligados por padrão (mesmo comportamento descrito acima); desligar
    // um aqui faz esse evento específico parar de forçar redesenho (só tem
    // efeito com "enableRenderOnDemand" ligado). Se TODOS forem desligados,
    // requestRender() nunca reabastece a folga — _render() simplesmente para
    // de rodar depois da folga inicial (é esperado, não é um bug).
    renderOnDemandTriggers: {
      mousedown: true,
      // Único desligado por padrão (pedido do usuário) — mover o mouse por
      // cima da grade SEM clicar/arrastar é o evento mais frequente de
      // todos (dispara dezenas de vezes por segundo só de ter a mão perto
      // do mouse) e, sozinho, praticamente devolvia o comportamento de
      // "desenhar todo quadro" — justamente o que esta opção existe pra
      // evitar numa grade parada. Os outros gatilhos (clique, tecla, roda,
      // redimensionar, simulação ativa) são discretos/pontuais, então
      // continuam ligados sem esse problema.
      mousemove: false,
      mouseup: true,
      dblclick: true,
      contextmenu: true,
      keydown: true,
      wheel: true,
      resize: true,
      simulationActive: true,
      // Disparado uma vez logo após carregar uma sessão/projeto salvo (ver
      // main.js — chamado depois de reconstruir toda a cena).
      projectLoad: true,
      // "Combinado" (pedido do usuário): não é um evento do navegador à
      // parte, é "mousemove" ENQUANTO o botão do mouse já está apertado
      // (arrastando a câmera, um ponto, etc. — ver Engine._setupInput/
      // "_pointerButtonDown", engine.js). Fica de fora do "mousemove" puro
      // de propósito — assim dá pra desligar o hover simples (o de maior
      // frequência) sem perder a atualização em tempo real de um arrasto.
      dragging: true,
      // "Combinado" (como "dragging", acima): não é um evento do navegador
      // à parte — é o destaque de "hover" (ver HoverHighlighter, tools.js)
      // mudando de alvo de verdade (de um item da grade para outro, ou de/
      // para nenhum). O simples MOVER o mouse por cima do MESMO item, sem
      // trocar de alvo, não conta — só quando muda é que vale a pena
      // redesenhar, mesmo que "Gatilho: mover o mouse" esteja desligado.
      hover: true,
      // "Combinado" (como os de cima): força redesenho enquanto uma
      // ferramenta com prévia fantasma (colocar componente, desenhar fio/
      // barramento) estiver ativa e o mouse se mover — sem isto, com
      // "Gatilho: mover o mouse" desligado, a prévia parava de acompanhar o
      // cursor (bug relatado pelo usuário: "a prévia de exibição de onde o
      // elemento ficaria não é exibida").
      snap: true,
      // "Cursor sobre a interface" (pedido do usuário: "quando o cursor
      // estiver se movimentando e interagindo nas barras (lateral, inferior
      // e superior) e também nas janelas que aparecem" — ele mesmo comparou
      // ao resto dos gatilhos: "seria como se fosse mais um gatilho"). Sem
      // isto, o "mousemove" do window (ver engine.js) já disparava
      // redesenho da grade mesmo com o mouse só passeando por cima de um
      // botão da barra lateral ou de uma janela flutuante — nada na grade
      // muda nesses casos, então é puro desperdício. Ligado por padrão
      // (mesmo comportamento de sempre); desligar faz esse caso específico
      // parar de contar como gatilho (o "mousemove" comum continua valendo
      // normalmente quando o cursor está de verdade sobre a grade).
      uiPointerMove: true,
    },
    groupOptimizationForSimpleCircuits: false,
    autoOptimizeOnLowFps: true,
    // "Apenas apresentar a notificação" (pedido do usuário — task #480,
    // padrão agora "sim"): com "sim", o disparo por FPS baixo NÃO aplica as
    // otimizações sozinho — só mostra o aviso, com um botão pra ativar na
    // hora (ver setupAutoPerformanceOptimizer/applyAutoOptimizations,
    // main.js). Fica com o usuário a decisão de ativar ou não.
    autoOptimizeNotifyOnly: true,
    autoOptimizeFpsThreshold: 30,
    autoOptimizeDeactivateFpsThreshold: 45,
    autoOptimizeKeepAfterTriggered: false,
    autoOptimizeSustainSeconds: 6,
    // "Só reverter na troca de zoom" (ver setupAutoPerformanceOptimizer,
    // main.js): sem isso, perto do limite de recuperação a otimização pode
    // ficar ativando/desativando repetidamente (efeito "pisca-pisca") mesmo
    // com toda a histerese de FPS já existente, porque o FPS realmente
    // circula ali por um tempo. Com esta opção ligada, uma vez satisfeita a
    // condição de recuperação, a reversão fica pendente e só é aplicada de
    // fato quando o nível de zoom da câmera mudar — um sinal bem mais raro/
    // intencional do que o FPS variar sozinho.
    autoOptimizeRevertOnZoomChangeOnly: true,

    // ---- Opções de desempenho "avançadas" (ver "Desempenho com centenas/
    // milhares de componentes" em simulation-info.js para explicação
    // detalhada de cada uma) — pensadas para cenas MUITO grandes (milhares
    // de componentes), além das seis opções de desenho já existentes acima.
    // Todas desligadas por padrão (mesmo padrão das seis originais): só
    // trocam o comportamento de desenho/execução para quem realmente
    // precisar, sem mudar nada para o uso normal do dia a dia.
    enablePath2DBatching: false,
    codegenMode: 'none', // 'none' | 'bucketing' | 'generated'
    enableStaticLayerCache: false,
    renderResolutionScale: 1,
    enableSpatialIndex: false,
    showSpatialIndexOverlay: false,
    // "Desenhar formas poligonalmente" (ver _drawPolygonalSimplifiedShape,
    // tools.js): ligado por padrão — corrige um bug (não só uma otimização
    // opcional): sem isto, "Seta"/"Linha (curva)" no modo de desenho
    // simplificado viravam uma caixa cinza SEM NENHUM traço (essas duas
    // desenham via script, que não roda no modo simplificado, e não têm
    // nada em boxes/ellipses pro desenho simplificado de sempre aproveitar).
    // Ligado, essas formas (mais Retângulo/Elipse) ganham uma versão
    // reduzida a poucos segmentos de reta, bem mais barata que o desenho
    // detalhado de verdade, mas ainda reconhecível.
    polygonalShapeSimplification: true,
    reduceAllocations: false,
    maxSubstepsPerFrame: 30,
    // Ligado por padrão (pedido do usuário) — o painel de depuração de
    // desempenho (ver Hud._createPerfDebugOverlay, hud.js) já é só um
    // quadrinho discreto num canto, com números crus, então não atrapalha
    // quem não usa; ligado de fábrica ajuda a notar cedo qualquer problema
    // de desempenho sem precisar lembrar de ir ligar a opção primeiro.
    showPerfDebugOverlay: true,
    // "Modo de depuração (perfil de funções)" (ver PerfProfiler, engine.js,
    // e _createPerfProfilerPanel, hud.js) — pedido do usuário depois de
    // relatar 10 FPS com 1500 relés mesmo com cache estático ligado: mede de
    // VERDADE, com performance.now(), quanto tempo cada trecho do código
    // (desenho por tipo de componente, simulação elétrica, etc.) gasta a
    // cada quadro, e mostra um RANKING (mais caro primeiro) com um
    // minigráfico por item. DESLIGADO por padrão — diferente do painel de
    // desempenho de sempre (showPerfDebugOverlay, acima, custo praticamente
    // zero), medir de verdade CADA trecho tem um custo perceptível (uma
    // chamada a performance.now() a mais por begin()/end(), inclusive uma
    // por objeto da grade) — só vale a pena ligar na hora de investigar um
    // problema específico, não o tempo todo.
    enablePerfProfiler: false,
    // "Não imprimir os textos" (ver shouldHideComponentTexts, tools.js):
    // desliga o rótulo de nome de cada instância (ex.: "LED 1"), o papel de
    // cada terminal e o conteúdo de qualquer "Texto" colocado na grade —
    // menos chamadas de fillText por quadro em cenas com muitos componentes/
    // textos. "hideComponentTextsCondition" só importa com o toggle acima
    // ligado: 'always' aplica em qualquer zoom; 'zoomedOut' só quando a
    // câmera estiver bem afastada (abaixo de TEXT_HIDE_ZOOM_SCALE_THRESHOLD,
    // tools.js — 50%), já que de perto o texto continua legível e útil.
    hideComponentTexts: false,
    hideComponentTextsCondition: 'zoomedOut', // 'always' | 'zoomedOut'

    // "Versão drasticamente simplificada" (ver openSimplifiedPresentationDialog,
    // main.js): troca a apresentação inteira do programa (não só o desenho
    // dos componentes) por uma versão visualmente mínima — pedido do
    // usuário como uma alternativa mais extrema que os presets de
    // desempenho de cima, para o caso mais pesado possível.
    simplifiedPresentationMode: false,

    // "Apresentador do projeto" (ver presenter.js/openProjectPresentation):
    // abrangência do roteiro ('completa' = todos os passos; 'simples' = só
    // os marcados como essenciais, ver "simple: true" em
    // _buildPresenterSteps) e quantos segundos cada passo fica na tela antes
    // de avançar sozinho no modo "Filme automático" (dá tempo de ler a
    // legenda — pedido do usuário).
    presentationScope: 'completa', // 'completa' | 'simples'
    presentationSlideSeconds: 4.5,
  };
}

/**
 * Ação de menu (botão de engrenagem): abre um formulário simples para editar
 * as configurações. `state` é o objeto retornado por createAppSettings —
 * alterado no lugar, então quem já tem uma referência a ele (ex.:
 * setupAutoSaveOnClose) enxerga a mudança na próxima vez que checar.
 */
function createSettingsAction(state, onChanged) {
  return {
    id: 'app-settings',
    label: 'Configurações',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <circle cx="12" cy="12" r="3" stroke="#ccc" stroke-width="1.5" fill="none"/>
        <path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M17.7 6.3l-1.6 1.6M7.9 16.1l-1.6 1.6M17.7 17.7l-1.6-1.6M7.9 7.9 6.3 6.3"
          stroke="#ccc" stroke-width="1.5" fill="none" stroke-linecap="round"/>
      </svg>`,
    // "highlightKey" opcional (ver hud.js, onPixelatedIndicatorClick): chave
    // dentro de "customSelectsByKey" (abaixo, em openSettingsDialog) da opção
    // que deve aparecer em destaque ao abrir — pensado pro atalho do ícone de
    // "pixelizado" do HUD, que abre direto nessa mesma janela cheia de outras
    // opções; sem isso a pessoa teria que procurar qual das várias é.
    onInvoke: async (highlightKey) => {
      await openSettingsDialog(state, onChanged, highlightKey);
    },
  };
}

/**
 * Monta uma linha padrão (rótulo + <select> Sim/Não) do formulário de
 * Configurações — extraído para função pois agora há bastante campos desse
 * mesmo formato (ver openSettingsDialog). Devolve o próprio <select> (para
 * ler .value depois, ao salvar) já dentro de uma <label class="form-dialog-row">
 * anexada em "form".
 */
function _appendYesNoRow(form, labelText, currentValue, iconSvg, titleText) {
  const row = document.createElement('label');
  row.className = 'form-dialog-row';
  // Descrição detalhada (o que acontece LIGADO, o que acontece DESLIGADO) —
  // aparece como tooltip nativo do navegador ao passar/parar o mouse em cima
  // da linha inteira (título comum a rótulo + <select>).
  if (titleText) row.title = titleText;
  const labelEl = document.createElement('span');
  labelEl.className = 'form-dialog-label';
  labelEl.textContent = labelText;
  // Ícone opcional (ex.: PIXELATED_MODE_ICON_SVG, para a linha "Desabilitar
  // antialiasing") — ajuda a reconhecer rapidamente do que a opção se
  // trata, associando com o mesmo ícone mostrado no HUD enquanto ligada.
  if (iconSvg) {
    const iconWrap = document.createElement('span');
    iconWrap.className = 'form-dialog-label-icon';
    iconWrap.innerHTML = iconSvg;
    labelEl.appendChild(iconWrap);
  }
  row.appendChild(labelEl);

  const select = document.createElement('select');
  select.className = 'form-dialog-input';
  [
    { value: 'sim', label: 'Sim' },
    { value: 'nao', label: 'Não' },
  ].forEach((opt) => {
    const optEl = document.createElement('option');
    optEl.value = opt.value;
    optEl.textContent = opt.label;
    if (opt.value === (currentValue ? 'sim' : 'nao')) optEl.selected = true;
    select.appendChild(optEl);
  });
  row.appendChild(select);
  form.appendChild(row);
  return select;
}

/** Linha com um campo numérico simples (ex.: limite de FPS) — mesma ideia de _appendYesNoRow. */
function _appendNumberRow(form, labelText, currentValue, titleText) {
  const row = document.createElement('label');
  row.className = 'form-dialog-row';
  if (titleText) row.title = titleText;
  const labelEl = document.createElement('span');
  labelEl.className = 'form-dialog-label';
  labelEl.textContent = labelText;
  row.appendChild(labelEl);

  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'form-dialog-input';
  input.step = '1';
  input.min = '1';
  input.value = String(currentValue);
  row.appendChild(input);
  form.appendChild(row);
  return input;
}

/** Linha com uma lista de opções [[valor, texto], ...] — mesma ideia de _appendYesNoRow. */
function _appendChoiceRow(form, labelText, currentValue, options, titleText) {
  const row = document.createElement('label'); row.className = 'form-dialog-row'; if (titleText) row.title = titleText;
  const labelEl = document.createElement('span'); labelEl.className = 'form-dialog-label'; labelEl.textContent = labelText;
  const select = document.createElement('select'); select.className = 'form-dialog-input'; for (const [v, t] of options) { const o = document.createElement('option'); o.value = v; o.textContent = t; select.appendChild(o); } select.value = String(currentValue);
  row.append(labelEl, select); form.appendChild(row); return select;
}

/**
 * Linha com um seletor de cor (<input type="color">) — usada só pela opção
 * "Cor do desenho monocromático" (ver selectMonochromeColor, mais abaixo).
 * Mesmo esqueleto de _appendNumberRow, acima, só trocando o tipo do input.
 */
function _appendColorRow(form, labelText, currentValue, titleText) {
  const row = document.createElement('label');
  row.className = 'form-dialog-row';
  if (titleText) row.title = titleText;
  const labelEl = document.createElement('span');
  labelEl.className = 'form-dialog-label';
  labelEl.textContent = labelText;
  row.appendChild(labelEl);

  const input = document.createElement('input');
  input.type = 'color';
  input.className = 'form-dialog-input';
  input.value = currentValue || '#000000';
  row.appendChild(input);
  form.appendChild(row);
  return input;
}

/**
 * Um separador simples de seção dentro do formulário (ex.: "Desempenho"), só
 * um texto em destaque. Cor definida aqui À MÃO (não veio de nenhuma classe
 * CSS — ".form-dialog-section-header" nunca teve uma regra de cor própria em
 * style.css) porque, sem ela, o texto caía no preto padrão do navegador,
 * quase invisível sobre o fundo escuro do diálogo (bug relatado pelo
 * usuário: "títulos... atualmente estão em pretos") — usa o mesmo azul de
 * destaque já usado em outros títulos do app (ex.: ".cse-title", style.css),
 * com uma linha fina embaixo para reforçar a separação de seção.
 */
function _appendSectionHeader(form, text, subtitle) {
  const header = document.createElement('div');
  header.className = 'form-dialog-section-header';
  header.textContent = text;
  header.style.marginTop = '10px';
  header.style.marginBottom = subtitle ? '2px' : '4px';
  // Cor já um pouco mais "apagada" que o azul de destaque de sempre
  // (rgb(79,195,247) puro), em vez de "opacity: 0.95" (removido — títulos
  // pareciam rolar numa velocidade ligeiramente diferente do resto da lista
  // ao arrastar rápido a barra de rolagem, bug relatado pelo usuário:
  // "opacity < 1" força o navegador a compor este elemento numa camada
  // GPU separada do resto do conteúdo, e camadas compostas separadamente
  // podem ficar um quadro atrás durante rolagem rápida — um efeito visual
  // conhecido, nada a ver com JS/scroll de verdade). Mesmo visual "meio
  // apagado" alcançado só pela cor, sem nenhum custo de composição extra.
  header.style.color = '#7fd3f9';
  header.style.fontSize = '0.85em';
  header.style.fontWeight = 'bold';
  form.appendChild(header);

  // Subtítulo (pedido do usuário: "coloque subtítulos que tenham a ver com
  // as opções logo abaixo" — ex.: "Gatilhos para ativar o redesenho do
  // canvas") — texto menor e mais apagado, sem negrito, logo abaixo do
  // título da seção.
  if (subtitle) {
    const sub = document.createElement('div');
    sub.className = 'form-dialog-section-subtitle';
    sub.textContent = subtitle;
    sub.style.color = '#8a9aa5';
    sub.style.fontSize = '0.75em';
    sub.style.marginBottom = '4px';
    form.appendChild(sub);
  }

  // Linha fina colorida, separando o título/subtítulo do conteúdo da seção
  // — pedido do usuário: "uma linha, assim como nas notificações (em
  // verde), só que mais fina e de outra cor" (aqui: âmbar, mesma cor já
  // usada no traço do Barramento — bus-component.js — bem distinta do azul
  // do título e do verde das notificações).
  const rule = document.createElement('div');
  rule.className = 'form-dialog-section-rule';
  rule.style.height = '2px';
  rule.style.marginBottom = '6px';
  rule.style.background = 'rgba(232, 163, 61, 0.55)';
  form.appendChild(rule);
}

/**
 * Rola até a linha de uma opção e a destaca por alguns instantes (borda/fundo
 * "form-dialog-row-highlight", style.css) — expande primeiro a seção, se
 * estiver recolhida (ver _makeSectionsCollapsible), senão o scrollIntoView
 * miraria um elemento escondido (display: none), sem efeito nenhum visível.
 * Extraído do bloco que já fazia isto só para o "highlightKey" vindo de
 * atalhos do HUD (ver chamador, abaixo) — reaproveitado também pelos novos
 * botões 30x30 da faixa de ícones de cada seção (_buildSectionIconStrip).
 */
function _scrollAndHighlightRow(targetRow) {
  if (!targetRow) return;
  const collapsedBody = targetRow.closest('.settings-section-body.collapsed');
  if (collapsedBody) {
    collapsedBody.classList.remove('collapsed');
    const header = collapsedBody.previousElementSibling;
    if (header && header.classList.contains('settings-section-header-collapsible')) {
      const chevron = header.querySelector('.settings-section-chevron');
      if (chevron) chevron.classList.remove('collapsed');
      if (typeof getUiPref === 'function' && typeof setUiPref === 'function') {
        const map = getUiPref('settingsCollapsedSections', {}) || {};
        map[header.textContent] = false;
        setUiPref('settingsCollapsedSections', map);
      }
    }
  }
  requestAnimationFrame(() => {
    targetRow.scrollIntoView({ block: 'center' });
    targetRow.classList.add('form-dialog-row-highlight');
    setTimeout(() => targetRow.classList.remove('form-dialog-row-highlight'), 2600);
  });
}

/**
 * "Entre o título da seção e a linha azul horizontal, coloque como botões
 * 30x30 todas as opções dessa seção" — pedido do usuário (#317, parte que
 * faltava). Recebe as linhas (".form-dialog-row"/rótulos soltos) de UMA
 * seção já montada e devolve uma faixa (".settings-section-icon-strip") com
 * um botão 30x30 por opção: reaproveita o SVG já existente em
 * ".form-dialog-label-icon" (ver _appendYesNoRow) quando a linha tiver um, ou
 * um ícone genérico (DEFAULT_OPTION_ICON_SVG) caso contrário — assim TODA
 * opção da seção ganha um botão, não só as poucas que já tinham indicador de
 * HUD com ícone próprio. Clicar num botão rola até a linha correspondente e a
 * destaca (_scrollAndHighlightRow, acima). Devolve null se a seção não tiver
 * nenhuma linha reconhecível (nada a mostrar).
 */
function _buildSectionIconStrip(rows) {
  const entries = [];
  // Percorre em profundidade: a maioria das linhas já é ".form-dialog-row"
  // direto (_appendYesNoRow/_appendNumberRow/_appendColorRow, e as linhas
  // mais elaboradas como "Execução da lógica por componente"), mas a seção
  // "Desempenho" agrupa VÁRIAS opções dentro de uma única <div class=
  // "settings-custom-rows"> (ver "customRows", openSettingsDialog) — sem
  // descer recursivamente, todas as opções lá dentro ficariam sem botão.
  const collect = (el) => {
    if (!el || !el.classList) return;
    if (el.classList.contains('form-dialog-row')) {
      const labelEl = el.querySelector('.form-dialog-label');
      const iconEl = el.querySelector('.form-dialog-label-icon');
      const labelText = (labelEl ? labelEl.textContent : el.title) || 'Opção';
      entries.push({ row: el, svg: iconEl ? iconEl.innerHTML : DEFAULT_OPTION_ICON_SVG, title: el.title || labelText });
      return;
    }
    Array.from(el.children || []).forEach(collect);
  };
  rows.forEach(collect);
  if (!entries.length) return null;

  const strip = document.createElement('div');
  strip.className = 'settings-section-icon-strip';
  entries.forEach(({ row, svg, title }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'settings-section-icon-btn';
    btn.innerHTML = svg;
    btn.title = title;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      _scrollAndHighlightRow(row);
    });
    strip.appendChild(btn);
  });
  return strip;
}

/**
 * "Organizar todas as opções das Configurações de acordo com sua função
 * (grupos e subgrupos)" — pedido do usuário (#317, segunda parte que
 * faltava). Cabeçalho de SUBGRUPO, mais discreto que _appendSectionHeader
 * (sem linha separadora própria, sem entrar no recolher/reordenar de seção
 * inteira — ver _makeSectionsCollapsible, que só reconhece
 * ".form-dialog-section-header"): usado para agrupar visualmente opções
 * relacionadas DENTRO de uma mesma seção grande (ex.: "Desempenho",
 * "Desempenho avançado"), sem mexer na ordem/posição de nenhuma opção já
 * existente nem nos mapas que as referenciam por nome (customSelectsByKey,
 * highlightRowsByKey) — só insere um rótulo antes do primeiro elemento do
 * subgrupo.
 */
function _appendSubgroupHeader(form, text) {
  const el = document.createElement('div');
  el.className = 'form-dialog-subgroup-header';
  el.textContent = text;
  form.appendChild(el);
  return el;
}

/**
 * "Configurações: seções recolhíveis e reordenáveis" — pedido do usuário
 * (estilo Blender: cabeçalhos clicáveis que recolhem/expandem o conteúdo
 * abaixo, e que podem ser arrastados para reordenar). Roda como um passo
 * de PÓS-PROCESSAMENTO puro sobre o DOM já montado de "form" — não muda
 * NENHUM dos vários pontos que chamam _appendYesNoRow/_appendNumberRow/
 * _appendColorRow/_appendSectionHeader (dezenas deles, cada um já testado e
 * funcionando) — só reagrupa os elementos já criados, depois que todos já
 * existem. Isso mantém o resto da função de Configurações inalterado, e
 * significa que uma falha aqui (ver chamador, envolto em try/catch) só
 * perde o recolher/reordenar, sem quebrar nenhuma opção de verdade.
 *
 * Elementos ANTES do primeiro cabeçalho de seção (as opções gerais do topo)
 * não são agrupados — ficam soltos, sempre visíveis, do jeito que já
 * eram. Cada seção (cabeçalho + linhas até o próximo cabeçalho) vira um
 * grupo colapsável; o estado recolhido/expandido e a ordem dos grupos são
 * lembrados entre aberturas via getUiPref/setUiPref (ui-prefs.js —
 * localStorage só de preferência de UI, nunca do projeto). Também é aqui
 * que a faixa de botões 30x30 de cada seção é montada e inserida (ver
 * _buildSectionIconStrip, acima) — entre o subtítulo/linha e as opções de
 * verdade, já que é só neste ponto que as linhas de cada seção já estão
 * separadas em grupos.
 */
function _makeSectionsCollapsible(container) {
  if (typeof getUiPref !== 'function' || typeof setUiPref !== 'function') return;

  const children = Array.from(container.children);
  const groups = [];
  let current = null;
  // Linhas ANTES do primeiro cabeçalho de verdade (as opções gerais do
  // topo — hoje sem título nenhum) ganham um cabeçalho SINTÉTICO ("Geral")
  // criado aqui: o usuário pediu que TODAS as quatro seções (a primeira
  // incluída) recolham/reordenem do mesmo jeito, não só as três de baixo
  // que já tinham título de verdade.
  const leading = [];
  children.forEach((el) => {
    if (el.classList && el.classList.contains('form-dialog-section-header')) {
      current = { header: el, rows: [], key: el.textContent };
      groups.push(current);
    } else if (current) {
      current.rows.push(el);
    } else {
      leading.push(el);
    }
  });
  if (leading.length) {
    const syntheticHeader = document.createElement('div');
    syntheticHeader.className = 'form-dialog-section-header';
    syntheticHeader.textContent = 'Geral';
    syntheticHeader.style.marginTop = '10px';
    syntheticHeader.style.marginBottom = '4px';
    syntheticHeader.style.paddingBottom = '3px';
    syntheticHeader.style.color = '#7fd3f9';
    syntheticHeader.style.fontSize = '0.85em';
    syntheticHeader.style.fontWeight = 'bold';
    syntheticHeader.style.borderBottom = '1px solid rgba(79, 195, 247, 0.25)';
    container.insertBefore(syntheticHeader, container.firstChild);
    groups.unshift({ header: syntheticHeader, rows: leading, key: 'Geral' });
  }
  if (!groups.length) return;

  const savedOrder = getUiPref('settingsSectionOrder', []);
  if (Array.isArray(savedOrder) && savedOrder.length) {
    groups.sort((a, b) => {
      let ia = savedOrder.indexOf(a.key); if (ia === -1) ia = 999;
      let ib = savedOrder.indexOf(b.key); if (ib === -1) ib = 999;
      return ia - ib;
    });
  }

  const collapsedMap = getUiPref('settingsCollapsedSections', {}) || {};

  function persistOrder() {
    setUiPref('settingsSectionOrder', groups.map((g) => g.key));
  }

  groups.forEach((group) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'settings-section-body';

    // O subtítulo e a linha fina (".form-dialog-section-subtitle"/".form-
    // dialog-section-rule", ver _appendSectionHeader) acabam dentro de
    // "group.rows" também (são criados logo depois do cabeçalho, antes de
    // qualquer opção de verdade) — precisam vir ANTES da faixa de botões
    // 30x30 (pedido do usuário: "Entre o título da seção e a linha azul
    // horizontal, coloque... os botões"), não depois dela.
    let idx = 0;
    while (idx < group.rows.length && group.rows[idx].classList
      && (group.rows[idx].classList.contains('form-dialog-section-subtitle')
        || group.rows[idx].classList.contains('form-dialog-section-rule'))) {
      wrapper.appendChild(group.rows[idx]);
      idx += 1;
    }

    const remainingRows = group.rows.slice(idx);
    const iconStrip = _buildSectionIconStrip(remainingRows);
    if (iconStrip) wrapper.appendChild(iconStrip);

    remainingRows.forEach((row) => wrapper.appendChild(row));
    group.wrapper = wrapper;

    // "cell": header + wrapper (conteúdo) viajam juntos como uma célula SÓ —
    // pedido do usuário: "faça o flip ser como na barra lateral" (ver
    // makeGhostReorderable, toolbar.js). A técnica da barra lateral trata
    // "1 elemento = 1 célula da grade"; embrulhando os dois aqui, a MESMA
    // função genérica funciona sem precisar saber nada sobre "duas partes
    // por seção".
    const cell = document.createElement('div');
    cell.className = 'settings-section-cell';
    group.cell = cell;

    group.header.classList.add('settings-section-header-collapsible');
    // "setinha à esquerda" (pedido do usuário, estilo Blender: aponta para
    // baixo expandido, para a direita recolhido — ver ".settings-section-
    // chevron"/".collapsed", style.css) fica no INÍCIO do cabeçalho; o
    // "gradeado de pontos" de arrastar (pedido: "fica à direita e no
    // topo") é um elemento PRÓPRIO no fim do cabeçalho (não o cabeçalho
    // inteiro) — só ELE inicia o arrasto (ver "dragHandle", abaixo), então
    // clicar em qualquer outro ponto do título só recolhe/expande, nunca
    // dispara um arrasto sem querer.
    group.header.title = 'Clique para recolher/expandir esta seção.';

    const chevron = document.createElement('span');
    chevron.className = 'settings-section-chevron';
    chevron.textContent = '▾';
    group.header.insertBefore(chevron, group.header.firstChild);

    const dragHandle = document.createElement('span');
    dragHandle.className = 'settings-section-drag-handle';
    dragHandle.title = 'Arraste para reordenar esta seção (lembrado entre aberturas).';
    group.header.appendChild(dragHandle);

    if (collapsedMap[group.key]) {
      wrapper.classList.add('collapsed');
      chevron.classList.add('collapsed');
    }

    group.header.addEventListener('click', (e) => {
      if (e.target === dragHandle) return; // a alça só arrasta, não recolhe/expande
      const nowCollapsed = !wrapper.classList.contains('collapsed');
      wrapper.classList.toggle('collapsed', nowCollapsed);
      chevron.classList.toggle('collapsed', nowCollapsed);
      const map = getUiPref('settingsCollapsedSections', {}) || {};
      map[group.key] = nowCollapsed;
      setUiPref('settingsCollapsedSections', map);
    });

    // Arrasto para reordenar: MESMA técnica da barra lateral de ferramentas
    // (ver makeGhostReorderable, toolbar.js — fantasma position:fixed
    // seguindo o cursor direto + placeholder tracejado + troca de célula por
    // "dentro do retângulo", em vez do drag-and-drop nativo HTML5 usado
    // antes) — pedido do usuário: "faça o flip ser como na barra lateral. Só
    // que em vez de ser uma grade 2 x vários é uma grade 1 x vários" — aqui é
    // uma pilha vertical (1 coluna), que é exatamente o que "group.cell"
    // (header + wrapper como uma célula só, ver acima) já representa: a
    // função genérica não precisa de nenhuma adaptação além do container.
    cell.appendChild(group.header);
    cell.appendChild(group.wrapper);
    makeGhostReorderable(dragHandle, cell, container, {
      ghostClass: 'settings-section-cell-ghost',
      placeholderClass: 'settings-section-cell-placeholder',
      onDragEnd: () => {
        // Recalcula "groups" a partir da ordem real do DOM (as trocas já
        // aconteceram ao vivo, célula a célula, dentro de
        // makeGhostReorderable) — só falta persistir.
        const snapshot = groups.slice();
        groups.length = 0;
        Array.from(container.children).forEach((cellEl) => {
          const found = snapshot.find((g) => g.cell === cellEl);
          if (found) groups.push(found);
        });
        persistOrder();
      },
    });
  });

  groups.forEach((group) => {
    container.appendChild(group.cell);
  });
}

/**
 * "Modo simplificado" de exibição das opções (pedido do usuário, aba
 * "Opções"): em vez de cada linha ser uma tabela 1x2 com o rótulo em cima e
 * o <select>/campo embaixo, as opções "sim"/"não" viram uma tabela 1x2 com
 * um CHECKBOX de verdade na esquerda e o rótulo na direita — mais rápido de
 * escanear visualmente (ligado/desligado já aparece marcado, sem precisar
 * ler "Sim"/"Não" dentro do <select>). As opções que NÃO são sim/não (ex.:
 * "Perfil de desempenho", com mais de duas alternativas, ou campos
 * numéricos/de cor) não viram checkbox — não fariam sentido como um só
 * booleano — mas ainda ganham o layout compacto (rótulo + campo lado a
 * lado, numa linha só, ver ".settings-simplified-mode .form-dialog-row",
 * style.css), que é o "algum jeito de fazer isso" pedido para elas.
 *
 * Implementado como um passo de PÓS-PROCESSAMENTO (mesma filosofia de
 * _makeSectionsCollapsible, acima): o <select> original de cada opção
 * sim/não continua existindo no DOM (só escondido visualmente), então TODO
 * o resto do código que já lê/escreve ".value"/".disabled" desses <select>
 * (dezenas de pontos, cascatas de "Perfil de desempenho", "Apresentação
 * simplificada", etc.) continua funcionando sem qualquer mudança — o
 * checkbox novo só reflete e comanda o <select> escondido por trás dele
 * (inclusive disparando um evento "change" de verdade nele ao ser clicado,
 * pra qualquer lógica cascata já existente reagir normalmente).
 *
 * Como várias dessas cascatas ajustam ".value"/".disabled" de outros
 * <select> DIRETO (sem disparar "change"), um pequeno temporizador
 * (setInterval, barato — só uns poucos elementos) mantém os checkboxes
 * sincronizados mesmo nesses casos; ver "stop()" no valor devolvido, chamado
 * ao fechar a janela de Configurações.
 */
function _applySimplifiedOptionsMode(form) {
  const rows = Array.from(form.querySelectorAll('.form-dialog-row'));
  const checkboxEntries = [];

  rows.forEach((row) => {
    const select = row.querySelector('select');
    const labelEl = row.querySelector('.form-dialog-label');
    if (!select || !labelEl) return;
    const optionValues = Array.from(select.options).map((o) => o.value).sort().join(',');
    if (optionValues !== 'nao,sim') return; // só sim/não vira checkbox

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'form-dialog-simplified-checkbox';
    checkbox.checked = select.value === 'sim';
    checkbox.disabled = select.disabled;
    checkbox.addEventListener('click', (e) => e.stopPropagation()); // não deixa o clique "vazar" pro <label> (evitaria um segundo toggle)
    checkbox.addEventListener('change', () => {
      select.value = checkbox.checked ? 'sim' : 'nao';
      select.dispatchEvent(new Event('change'));
    });
    row.insertBefore(checkbox, row.firstChild);
    // Classe própria (em vez de depender do seletor CSS ":has()", que nem
    // todo navegador embutido/mais antigo suporta) — ver
    // ".settings-simplified-mode .form-dialog-simplified-checkbox-row
    // select", style.css: esconde o <select> de verdade, mostrando só o
    // checkbox.
    row.classList.add('form-dialog-simplified-checkbox-row');
    checkboxEntries.push({ select, checkbox });
  });

  function sync() {
    checkboxEntries.forEach(({ select, checkbox }) => {
      const shouldCheck = select.value === 'sim';
      if (checkbox.checked !== shouldCheck) checkbox.checked = shouldCheck;
      if (checkbox.disabled !== select.disabled) checkbox.disabled = select.disabled;
    });
  }
  const intervalId = setInterval(sync, 400);
  sync();

  function setEnabled(enabled) {
    form.classList.toggle('settings-simplified-mode', enabled);
  }

  return { setEnabled, stop: () => clearInterval(intervalId) };
}

/**
 * Janela de Configurações, feita à mão (em vez de showFormDialog) porque
 * agora tem, além dos campos de sempre, botões extras ("Ver como a
 * simulação funciona", "Ver log de alterações") que abrem outros diálogos
 * por cima (ver simulation-info.js/changelog.js). Reaproveita as mesmas
 * classes CSS de showChoiceDialog/showFormDialog (dialog.js). O painel
 * inteiro (".settings-dialog-panel") e a área de campos
 * (".settings-dialog-fields-scroll") ganham rolagem própria (ver style.css)
 * — com todas as opções de desempenho novas, o formulário passou a
 * estourar a altura da tela em monitores menores.
 */
function openSettingsDialog(state, onChanged, highlightKey) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    // "settings-dialog-overlay" (além de "choice-dialog-overlay" de sempre)
    // — pedido do usuário: "a janela de configurações deve aparecer mais à
    // frente do que as barras (lateral, inferior e superior)". Como classe
    // PRÓPRIA (não o z-index genérico de ".choice-dialog-overlay", 300,
    // compartilhado por qualquer outro diálogo simples do projeto), dá pra
    // dar à janela de Configurações especificamente um z-index bem mais
    // alto que QUALQUER barra da interface, sem mudar o z-index dos demais
    // diálogos — ver ".settings-dialog-overlay" em style.css.
    overlay.className = 'choice-dialog-overlay settings-dialog-overlay';

    const panel = document.createElement('div');
    panel.className = 'choice-dialog-panel settings-dialog-panel';

    const titleEl = document.createElement('div');
    titleEl.className = 'choice-dialog-title';
    titleEl.textContent = 'Configurações';
    panel.appendChild(titleEl);

    // Duas "abas", como num navegador (pedido do usuário): "Opções" (todos
    // os campos de sempre, ver "form" abaixo) e "Apresentação e ajuda" (os
    // três itens que ficavam soltos no rodapé — Apresentação do projeto,
    // "Ver como a simulação funciona" e "Ver log de alterações" — agora
    // reunidos numa aba própria, em vez de empilhados por baixo da lista de
    // opções). As duas abas moram DENTRO do mesmo ".settings-dialog-fields-scroll"
    // (ver "tabPaneOptions"/"tabPaneExtras", abaixo) — só uma delas fica
    // visível por vez — para continuar sendo a única área que
    // makeFloatingPanel (mais abaixo) trata como "a parte que rola/flexiona"
    // do painel; um <select>/painel a mais fora dali não acompanharia
    // redimensionar o painel do jeito certo.
    const tabsEl = document.createElement('div');
    tabsEl.className = 'settings-tabs';
    tabsEl.innerHTML = `
      <button type="button" class="settings-tab-btn settings-tab-btn-active" data-tab="options">Opções</button>
      <button type="button" class="settings-tab-btn" data-tab="extras">Apresentação e ajuda</button>
      <button type="button" class="settings-tab-btn" data-tab="sobre">Sobre</button>
    `;
    panel.appendChild(tabsEl);
    const tabButtons = Array.from(tabsEl.querySelectorAll('.settings-tab-btn'));

    // v0.193 — campo de pesquisa (pedido do usuário: "deve ser possível
    // pesquisar sobre o que tem ali"). Filtra as opções da aba "Opções" pelo
    // texto da linha E pela explicação dela (o "title" que aparece ao parar
    // o mouse), sem diferenciar maiúsculas nem acentos. Seções recolhidas que
    // tiverem algo encontrado se abrem enquanto a pesquisa estiver ativa; ao
    // apagar a pesquisa, tudo volta exatamente como estava.
    const searchWrap = document.createElement('div');
    searchWrap.style.cssText = 'display:flex;gap:6px;align-items:center;margin:6px 0 4px';
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'form-dialog-input settings-busca-input';
    searchInput.placeholder = 'Pesquisar nas configurações (ex.: fps, grade, relé, antialiasing)…';
    searchInput.title = 'Filtra as opções pelo nome e pela explicação de cada uma';
    searchInput.style.cssText = 'flex:1;min-width:0';
    const searchCount = document.createElement('span');
    searchCount.style.cssText = 'font-size:11px;color:#999;white-space:nowrap';
    searchWrap.appendChild(searchInput);
    searchWrap.appendChild(searchCount);
    panel.appendChild(searchWrap);
    if (!document.getElementById('settings-busca-css')) {
      const st = document.createElement('style');
      st.id = 'settings-busca-css';
      st.textContent = '.settings-busca-oculto{display:none !important}'
        + '.settings-section-body.collapsed.settings-busca-aberto{display:block !important;max-height:none !important}'
        + '.settings-busca-achado{background:rgba(127,211,249,0.10);border-radius:4px}';
      document.head.appendChild(st);
    }
    const normalizeSearch = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    function applySettingsSearch() {
      const q = normalizeSearch(searchInput.value.trim());
      const pane = tabPaneOptions;
      pane.querySelectorAll('.settings-busca-oculto, .settings-busca-aberto, .settings-busca-achado').forEach((el) => {
        el.classList.remove('settings-busca-oculto', 'settings-busca-aberto', 'settings-busca-achado');
      });
      if (!q) { searchCount.textContent = ''; return; }
      setActiveTab('options');
      const words = q.split(/\s+/).filter(Boolean);
      const matches = (el) => {
        const hay = normalizeSearch(`${el.textContent} ${el.title || ''} ${Array.from(el.querySelectorAll('[title]')).map((t) => t.title).join(' ')}`);
        return words.every((w) => hay.includes(w));
      };
      let found = 0;
      // Linhas de opção: mostradas só se baterem com a pesquisa.
      pane.querySelectorAll('.form-dialog-row').forEach((row) => {
        if (matches(row)) { row.classList.add('settings-busca-achado'); found++; } else row.classList.add('settings-busca-oculto');
      });
      // Seções: abertas se tiverem algo encontrado (ou se o próprio título bater); escondidas se não.
      pane.querySelectorAll('.settings-section-cell').forEach((cell) => {
        const header = cell.querySelector('.settings-section-header-collapsible, .form-dialog-section-header');
        const body = cell.querySelector('.settings-section-body');
        const titleHit = header && matches(header);
        if (titleHit && body) {
          body.querySelectorAll('.settings-busca-oculto').forEach((el) => el.classList.remove('settings-busca-oculto'));
        }
        const hasHit = titleHit || (body && body.querySelector('.settings-busca-achado'));
        if (!hasHit) { cell.classList.add('settings-busca-oculto'); return; }
        if (body) {
          body.classList.add('settings-busca-aberto');
          // Blocos soltos (botões, explicações) sem nenhuma linha de opção dentro: pelo próprio texto.
          Array.from(body.children).forEach((child) => {
            if (child.classList.contains('form-dialog-row') || child.querySelector('.form-dialog-row')) {
              if (!child.classList.contains('form-dialog-row') && !child.querySelector('.form-dialog-row:not(.settings-busca-oculto)')) child.classList.add('settings-busca-oculto');
              return;
            }
            if (!titleHit && !matches(child)) child.classList.add('settings-busca-oculto');
          });
        }
      });
      searchCount.textContent = found ? `${found} encontrada${found > 1 ? 's' : ''}` : 'nada encontrado';
    }
    searchInput.addEventListener('input', applySettingsSearch);
    searchInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' && searchInput.value) { e.preventDefault(); searchInput.value = ''; applySettingsSearch(); }
    });

    const scrollArea = document.createElement('div');
    scrollArea.className = 'settings-dialog-fields-scroll';
    // Guarda a posição de rolagem (ver _settingsLastScrollTop, acima) sempre
    // que a pessoa rolar a lista, pra restaurar na próxima abertura.
    scrollArea.addEventListener('scroll', () => {
      _settingsLastScrollTop = scrollArea.scrollTop;
    });

    const tabPaneOptions = document.createElement('div');
    tabPaneOptions.className = 'settings-tab-pane';
    const tabPaneExtras = document.createElement('div');
    tabPaneExtras.className = 'settings-tab-pane';
    tabPaneExtras.style.display = 'none';
    // Terceira aba "Sobre" (task #480, pedido do usuário): explicação breve
    // do que é este simulador/editor/visualizador, mais os créditos de quem
    // participou da elaboração — ver conteúdo populado mais abaixo, perto do
    // resto das abas de "Apresentação e ajuda".
    const tabPaneSobre = document.createElement('div');
    tabPaneSobre.className = 'settings-tab-pane';
    tabPaneSobre.style.display = 'none';
    scrollArea.appendChild(tabPaneOptions);
    scrollArea.appendChild(tabPaneExtras);
    scrollArea.appendChild(tabPaneSobre);

    function setActiveTab(tabName) {
      tabPaneOptions.style.display = tabName === 'options' ? '' : 'none';
      tabPaneExtras.style.display = tabName === 'extras' ? '' : 'none';
      tabPaneSobre.style.display = tabName === 'sobre' ? '' : 'none';
      tabButtons.forEach((btn) => {
        btn.classList.toggle('settings-tab-btn-active', btn.dataset.tab === tabName);
      });
    }
    tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
    });

    const form = document.createElement('div');
    form.className = 'form-dialog-fields';

    const selectAutoSave = _appendYesNoRow(form, 'Salvar sessão automaticamente ao fechar', state.autoSaveSession, null,
      'Ligado: ao fechar a aba/navegador, um arquivo de sessão é baixado sozinho, sem precisar clicar em "Salvar sessão". '
      + 'Desligado (padrão): fechar a página não baixa nada — só o botão "Salvar sessão" salva, quando você decidir.');
    const selectHighlight = _appendYesNoRow(form, 'Destacar fios energizados na simulação', state.highlightEnergizedWires, null,
      'Ligado: fios com tensão de verdade (não flutuante, não 0V) mudam de cor durante a simulação, facilitando ver '
      + 'onde há energia passando. Desligado (padrão): todos os fios mantêm a cor normal, independente da tensão.');
    // "Minimapa geral" (ver minimap.js — módulo isolado à parte, iniciado
    // por initMinimap em main.js): painel no canto inferior esquerdo com o
    // retângulo crescente de tudo que já existiu na grade + a área
    // realmente visível na tela agora.
    const selectMinimap = _appendYesNoRow(form, 'Mostrar minimapa', state.showMinimap, null,
      'Ligado (padrão): painel pequeno no canto inferior esquerdo com dois retângulos — o maior (tracejado) envolve '
      + 'tudo que já existiu na grade (só cresce, nunca encolhe); o menor (preenchido) mostra a área realmente '
      + 'visível na tela agora. Desligado: nenhum painel extra.');
    // HUD principal (ver hud.js) — pode ser fechado direto pelo "x" na sua
    // própria barra de título, ou reaberto pelo ícone "HUD" na barra
    // superior de 30x30 (ver registerTogglablePanel, hud.js); esta linha nas
    // Configurações é só mais um jeito de ligar/desligar a mesma opção.
    const selectShowHud = _appendYesNoRow(form, 'Mostrar HUD', state.showHud !== false, null,
      'Ligado (padrão): painel com projeto/mouse/zoom/FPS/componentes e o controle de velocidade da simulação, no '
      + 'canto superior direito. Desligado: nenhum painel — reabra pelo ícone "HUD" na barra superior ou aqui.');
    const selectDirection = _appendYesNoRow(form, 'Mostrar sentido aproximado da corrente', state.showCurrentDirection, null,
      'Ligado: desenha uma setinha no meio de cada fio energizado, indicando o sentido aproximado do fluxo (de quem '
      + '"gera" o valor para quem só recebe) — é uma convenção visual, não um cálculo elétrico exato. Desligado (padrão): '
      + 'nenhuma seta é desenhada.');
    const selectOrganizeWires = _appendYesNoRow(form, 'Rotear os fios novos (ângulos retos, desviando de componentes e fios)', state.organizeWireRouting, null,
      'Desligado (padrão): um fio criado com dois cliques vai direto, em linha reta. Ligado: o roteador escolhe o caminho — '
      + 'só ângulos retos, contornando componentes e sem deitar em cima de outro fio. A prévia aparece antes do segundo clique, '
      + 'e as dobras viram quebras de verdade, que podem ser arrastadas depois. Para rotear o que já está na grade, use o botão '
      + '"Rotear trilhas" da barra lateral ou o botão direito do mouse.');
    const selectWireCrossing = _appendChoiceRow(form, 'Quando uma trilha precisa cruzar outra', state.wireCrossing, [['livre', 'cruza em ângulo reto'], ['jumper', 'salta com um Jumper']],
      'Vale para o roteador. "Cruza em ângulo reto": como num esquema. "Salta com um Jumper": como numa placa de uma face só, em que '
      + 'duas trilhas não podem se tocar — o componente Jumper é posto no lugar do cruzamento. Quando não há passagem nenhuma, o '
      + 'Jumper é usado de qualquer jeito.');
    const selectRerouteOnMove = _appendYesNoRow(form, 'Refazer o traçado dos fios ao mover componentes', state.rerouteOnMove, null,
      'Ligado: ao soltar um componente arrastado, os fios que saem dele são roteados de novo. Desligado (padrão): as pontas '
      + 'acompanham o componente e as quebras ficam onde estavam.');
    const selectShiftAngle = _appendChoiceRow(form, 'Encaixe de ângulo com SHIFT', String(state.shiftAngleStep || 0), [['0', 'automático (fios 45°, desenhos 15°)'], ['15', '15°'], ['30', '30°'], ['45', '45°'], ['90', '90°']],
      'Segurando SHIFT, o que está sendo desenhado ou arrastado anda só nessas direções: fios, quebras, barramento, setas, linhas, '
      + 'alças e componentes. Em retângulo e elipse, SHIFT faz quadrado e círculo.');

    // Pedido do usuário: tornar o encaixe na grade (fio/barramento/
    // componente) opcional, e a distância de encaixe configurável (ver
    // snapToWorldGrid/_effectiveGridSnapSpacing, tools.js).
    const selectGridSnap = _appendYesNoRow(form, 'Encaixe na grade', state.gridSnapEnabled, null,
      'Ligado (padrão): pontos de fio/barramento e a posição de componentes inseridos encaixam no ponto mais próximo '
      + 'da grade (distância configurável no campo logo abaixo). Desligado: desenho totalmente livre, soltando os '
      + 'pontos exatamente onde o cursor estiver, sem encaixar em nada.');
    const inputGridSnapSpacing = _appendNumberRow(form, 'Distância de encaixe na grade (px do mundo)', state.gridSnapSpacing,
      'Distância entre pontos da grade de encaixe, usada por fios, barramentos e ao inserir componentes — padrão 10. '
      + 'Só tem efeito com "Encaixe na grade" (acima) ligado.');
    // Task #449 — "Lembrar preferências neste navegador". Desligado de
    // fábrica: sem isso, ajustes de interface (e o padrão de fios do
    // Barramento) reapareciam de sessão em sessão vindos do localStorage, sem
    // ninguém ter mandado carregá-los.
    const selectPersistUiPrefs = _appendYesNoRow(form, 'Lembrar preferências neste navegador', state.persistUiPrefs, null,
      'Guarda algumas preferências de interface no armazenamento local do navegador (localStorage) para que voltem do jeito '
      + 'que ficaram na próxima vez que a página abrir — hoje: seções recolhidas das Configurações e os padrões do Barramento '
      + '(quantidade de fios e distância entre fios de barramentos NOVOS). Desligado (padrão), cada sessão começa nos valores '
      + 'de fábrica e nada é gravado no navegador; para levar ajustes adiante, salve o projeto em arquivo.');

    const updateGridSnapSpacingUi = () => {
      inputGridSnapSpacing.disabled = selectGridSnap.value !== 'sim';
    };
    selectGridSnap.addEventListener('change', updateGridSnapSpacingUi);
    updateGridSnapSpacingUi();

    _appendSectionHeader(form, 'Desempenho (ver "Ver como a simulação funciona" para detalhes)',
      'Perfis prontos e opções individuais que reduzem o trabalho de desenho/lógica a cada quadro.');

    // "Modo de apresentação 'drasticamente simplificado'" (ver
    // SIMPLIFIED_PRESENTATION_VALUES, acima) — a alternativa MAIS extrema,
    // além dos dois perfis prontos logo abaixo: liga TODAS as opções de
    // desempenho de uma vez (as seis básicas + as avançadas) E simplifica a
    // própria apresentação do programa (sem destaque de hover, HUD reduzido
    // ao essencial) — pensado para o pior caso possível (dezenas de
    // milhares de componentes na grade), não para o uso do dia a dia.
    const selectSimplifiedPresentation = _appendYesNoRow(form, 'Modo de apresentação "drasticamente simplificado"',
      state.simplifiedPresentationMode, SIMPLIFIED_PRESENTATION_ICON_SVG,
      'Ligado: liga de uma vez TODAS as opções de desempenho desta janela (as seis abaixo + todas as avançadas, no '
      + 'fim) E simplifica a própria apresentação do programa — sem destaque de hover ao passar o cursor, HUD '
      + 'reduzido só ao essencial (FPS/componentes). É mais extremo até que o perfil "Melhor desempenho" logo abaixo; '
      + 'use só no pior caso possível (cenas com dezenas de milhares de componentes), já que o visual fica bem '
      + 'reduzido. Aparece um indicador no HUD enquanto ligado. Desligado (padrão): nenhuma mudança forçada — os '
      + 'campos abaixo continuam do jeito que você deixou.');

    // Perfil de desempenho (ver PERFORMANCE_PRESETS acima): escolher
    // "Melhor desempenho"/"Melhor detalhamento" aplica um conjunto inteiro
    // de opções de uma vez, mostrando os campos individuais (mais abaixo)
    // já marcados de acordo (mas desabilitados); só "Personalizado" deixa
    // cada opção ser escolhida à mão.
    const presetRow = document.createElement('label');
    presetRow.className = 'form-dialog-row';
    const presetLabelEl = document.createElement('span');
    presetLabelEl.className = 'form-dialog-label';
    presetLabelEl.textContent = 'Perfil de desempenho';
    presetRow.appendChild(presetLabelEl);

    const presetSelect = document.createElement('select');
    presetSelect.className = 'form-dialog-input';
    Object.keys(PERFORMANCE_PRESETS).forEach((key) => {
      const optEl = document.createElement('option');
      optEl.value = key;
      optEl.textContent = PERFORMANCE_PRESETS[key].label;
      if (key === (state.performancePreset || 'customizado')) optEl.selected = true;
      presetSelect.appendChild(optEl);
    });
    presetRow.appendChild(presetSelect);
    form.appendChild(presetRow);

    const presetExplainEl = document.createElement('div');
    presetExplainEl.className = 'settings-preset-explain';
    form.appendChild(presetExplainEl);

    // Campos individuais — sempre visíveis (mesmo com um perfil pronto
    // escolhido acima): mostram o que aquele perfil realmente liga/desliga,
    // pra não deixar a pessoa adivinhando o que está marcado por baixo dos
    // panos. Só ficam DESABILITADOS (cinza, sem clique) quando um perfil
    // pronto está escolhido — únicos editáveis de verdade com
    // "Personalizado" (ver updatePresetUi, abaixo).
    const customRows = document.createElement('div');
    customRows.className = 'settings-custom-rows';
    _appendSubgroupHeader(customRows, 'Qualidade de desenho');
    const selectFastRender = _appendYesNoRow(customRows, 'Desenho rápido da grade 2D', state.enableFastRender !== false, null,
      'Ligado (padrão): cada modelo de componente é desenhado uma vez e copiado para todas as instâncias, os fios de '
      + 'mesma cor saem num traçado só, e com o zoom afastado a grade é pintada direto em pixels. No exemplo de 1536 '
      + 'relés o quadro caiu de ~180 ms para ~15 ms. Desligado: volta ao desenho antigo, peça por peça, com as opções '
      + 'próprias dele logo abaixo (elas não têm efeito com o desenho rápido).');
    // v0.195: opções que só existem para o desenho antigo — aparecem quando ele está em uso.
    const antigas = document.createElement('div');
    customRows.appendChild(antigas);
    const atualizarAntigas = () => { antigas.style.display = selectFastRender.value === 'sim' ? 'none' : ''; };
    selectFastRender.addEventListener('change', atualizarAntigas);
    atualizarAntigas();
    // ...e as que o motor de simulação novo tornou sem efeito: não aparecem mais.
    const semEfeito = document.createElement('div');
    const selectCulling = _appendYesNoRow(antigas, 'Não desenhar componentes fora da tela', state.enableViewportCulling, VIEWPORT_CULLING_ICON_SVG,
      'Ligado (padrão): componentes totalmente fora da área visível da câmera não são desenhados (nenhuma perda de '
      + 'qualidade para o que já aparece na tela — só deixa de gastar tempo desenhando o que ninguém está vendo). '
      + 'Desligado: todo componente é desenhado sempre, mesmo fora da tela — mais lento sem nenhum ganho visual. '
      + 'Aparece um indicador no HUD enquanto ligado.');
    // "Desconsiderar margem de corte" — a folga de 120px em volta da tela
    // (ver Engine._computeVisibleWorldRect, engine.js) existe pra evitar um
    // "pop" visual bem na borda (rótulo/brilho/curva que passam um pouco da
    // caixa do componente) — ligar esta opção zera essa folga (corta bem em
    // cima da borda da tela), ganhando um pouco mais de desempenho em troca
    // de um risco pequeno desse "pop" na borda ficar visível.
    const selectIgnoreCullMargin = _appendYesNoRow(antigas, 'Desconsiderar margem de corte (borda da tela)', state.ignoreCullingMargin, null,
      'Ligado: o corte por visibilidade (opção logo abaixo) para de considerar uma folga de ~120px além da borda da '
      + 'tela — corta bem em cima do limite visível, sem essa margem de segurança. Ganha um pouco mais de '
      + 'desempenho (menos componentes "quase fora" continuam sendo desenhados), ao custo de um risco pequeno de '
      + 'ver um "pop" (rótulo/brilho/curva que passa um pouco da caixa do componente) sumir de repente bem na borda '
      + 'da tela. Desligado (padrão): mantém a folga de segurança.');
    // Pedido do usuário: trocadas de posição (esta opção — "sempre
    // simplificado" — primeiro) porque ela é a mais ABRANGENTE das duas
    // (inclusive DESLIGA o efeito da outra — ver updateLodZoomUi, abaixo);
    // faz mais sentido ler a mais forte antes da mais específica.
    const selectSimplified = _appendYesNoRow(customRows, 'Desenho sempre simplificado (qualquer zoom)', state.simplifiedRendering, SIMPLIFIED_RENDERING_ICON_SVG,
      'Ligado: cada componente vira um desenho simples (caixa + poucos traços) o tempo todo, mesmo com a câmera de '
      + 'perto — mais rápido em cenas muito grandes, ao custo do visual detalhado de cada peça. Como isto já cobre '
      + 'QUALQUER zoom (não só o afastado), desliga/desabilita a opção "Simplificar desenho em zoom bem afastado" '
      + 'logo abaixo enquanto estiver ligada (ligar as duas ao mesmo tempo seria incoerente — a de baixo nunca '
      + 'chegaria a fazer diferença, já sempre simplificado). Desligado (padrão): desenho completo sempre. Aparece '
      + 'um indicador no HUD enquanto ligado.');
    const selectLodZoom = _appendYesNoRow(customRows, 'Simplificar desenho em zoom bem afastado', state.lodByZoom, LOD_ZOOM_ICON_SVG,
      'Ligado: com a câmera bem afastada, cada componente vira um desenho simples (caixa + poucos traços) em vez do '
      + 'desenho completo — mais rápido quando dá pra ver pouco detalhe de qualquer jeito. Desligado (padrão): '
      + 'desenho completo em qualquer zoom. Aparece um indicador no HUD enquanto ligado. Desabilitada enquanto '
      + '"Desenho sempre simplificado" (acima) estiver ligada — já cobre este caso e qualquer outro zoom.');
    // Coerência entre as duas (pedido do usuário): "sempre simplificado"
    // torna esta opção redundante — desabilita o campo (sem apagar o valor
    // salvo) enquanto ela estiver em "Sim", reabilitando se voltar a "Não".
    const updateLodZoomUi = () => { selectLodZoom.disabled = selectSimplified.value === 'sim'; };
    selectSimplified.addEventListener('change', updateLodZoomUi);
    updateLodZoomUi();
    const selectMonochrome = _appendYesNoRow(customRows, 'Desenhar com poucas cores (traço + fundo)', state.monochromeRendering, MONOCHROME_ICON_SVG,
      'Ligado: ignora completamente cores/preenchimentos próprios de cada peça — usa só DUAS cores fixas no total '
      + '(logo abaixo): uma para o TRAÇO (contorno, linhas, pontinhos de terminal, texto, haste do relé) e outra '
      + 'para o FUNDO/preenchimento de cada peça — nunca uma cor por elemento. Por que duas, não uma só '
      + '("monocromático" de verdade seria uma cor total): usar a MESMA cor para traço e fundo (a 1ª versão desta '
      + 'opção) deixava cada peça uma caixa lisa, sem contorno nenhum visível — o traço "sumia" dentro do '
      + 'preenchimento idêntico. Cada cor é atribuída uma única vez por componente (ou nem isso, reaproveitando o '
      + 'desenho simplificado — ver drawComponentSimplified/_drawPolygonalSimplifiedShape, tools.js — para peças '
      + 'com script de desenho próprio, como LED/relé/lâmpada/portas lógicas, que nunca trocam de cor sozinhas de '
      + 'qualquer jeito). Ganho de desempenho real: menos trocas de fillStyle/strokeStyle por quadro, sem nenhum '
      + 'filtro de canvas (ctx.filter) envolvido — a versão antiga chegou a usar um filtro assim, que travava tudo '
      + 'com muitos componentes de script; removido. Desligado (padrão): cada componente mantém sua cor normal. '
      + 'Aparece um indicador no HUD enquanto ligado.');
    const selectMonochromeColor = _appendColorRow(customRows, 'Cor do traço (contorno/linhas/terminais/texto)', state.monochromeColor,
      'A cor usada nos TRAÇOS — contorno das peças, linhas internas, pontinhos de terminal, texto e a haste do relé '
      + '— enquanto "Desenhar com poucas cores" (linha acima) estiver ligado. Precisa contrastar com a cor de fundo '
      + '(linha logo abaixo) para o formato de cada componente continuar reconhecível. Só tem efeito com a opção '
      + 'acima ligada.');
    const selectMonochromeFillColor = _appendColorRow(customRows, 'Cor do fundo/preenchimento', state.monochromeFillColor,
      'A cor usada no FUNDO/preenchimento de cada peça (o "miolo" da silhueta, e qualquer área marcada como '
      + '"preenchida" no editor) enquanto "Desenhar com poucas cores" estiver ligado — diferente da cor do traço '
      + '(linha acima) de propósito, senão o contorno se perde dentro do preenchimento. Só tem efeito com a opção '
      + '"Desenhar com poucas cores" ligada.');
    const updateMonochromeColorUi = () => {
      const disabled = selectMonochrome.value !== 'sim';
      selectMonochromeColor.disabled = disabled;
      selectMonochromeFillColor.disabled = disabled;
    };
    selectMonochrome.addEventListener('change', updateMonochromeColorUi);
    updateMonochromeColorUi();
    const selectNoAA = _appendYesNoRow(customRows, 'Desabilitar antialiasing (visual "pixelizado")', state.disableAntialiasing, PIXELATED_MODE_ICON_SVG,
      'Ligado: desliga a suavização de bordas do canvas — visual "pixelizado", um pouco mais rápido para desenhar. '
      + 'Aparece um indicador no HUD enquanto ligado. Desligado (padrão): bordas suavizadas normalmente.');
    const selectNoCanvasAlpha = _appendYesNoRow(customRows, 'Desabilitar transparência do canvas', state.disableCanvasAlpha, CANVAS_ALPHA_ICON_SVG,
      'Ligado: avisa o navegador, já na criação do canvas, que nenhum pixel dele jamais ficará parcialmente '
      + 'transparente — ele pode pular a etapa de COMPOR o canvas com o que estivesse atrás (a página, sempre com a '
      + 'mesma cor de fundo sólida) a cada quadro, um ganho de desempenho real em cenas grandes, sem nenhuma mudança '
      + 'visual (a grade já preenche o quadro inteiro). IMPORTANTE: diferente da maioria das opções desta tela, só '
      + 'tem efeito na PRÓXIMA vez que a página for recarregada (F5) — o navegador decide isso uma única vez, no '
      + 'exato momento em que o canvas é criado, não dá pra trocar em tempo real. Ligado é o padrão; desligado: '
      + 'comportamento original do navegador.');
    _appendSubgroupHeader(customRows, 'Redesenho sob demanda');
    const selectRenderOnDemand = _appendYesNoRow(customRows, 'Redesenhar sob demanda (só quando algo muda)', state.enableRenderOnDemand, RENDER_ON_DEMAND_ICON_SVG,
      'Ligado: o canvas só é desenhado de novo quando algo realmente muda — um clique, mover o mouse, girar a roda, '
      + 'uma tecla, redimensionar a janela, ou enquanto a simulação estiver com "Ativar animação" ligado. Com a grade '
      + 'parada e nada acontecendo, o navegador continua "batendo" a 60 quadros por segundo (isso é quase de graça), '
      + 'mas o desenho de verdade (limpar e redesenhar cada peça) fica parado — o mesmo princípio do exemplo enviado '
      + '(canvas-wheel.html): "quadros por segundo" e "trabalho de desenho" são coisas diferentes. Ganho de '
      + 'desempenho real com muitos componentes parados na tela. ATENÇÃO: é uma otimização mais agressiva que as '
      + 'demais — qualquer efeito visual que dependa só do TEMPO (não de um clique/tecla) e não esteja coberto pelos '
      + 'gatilhos acima pode atrasar para aparecer até o próximo evento de mouse/teclado. Desligado (padrão): desenha '
      + 'todo quadro, sem essa condição (comportamento original).');
    // "Simulação: atualização sob demanda por mudança de estado" — pedido do
    // usuário: equivalente do "Redesenhar sob demanda" acima, só que do lado
    // da LÓGICA (CircuitSimulator.update, tools.js) em vez do desenho. Com
    // um circuito assentado (nenhum relé em trânsito, nada mudou desde o
    // último quadro — ver engine._simDirty), pula os passos de lógica dos 13
    // tipos relevantes (fonte, chave, Vcc, GND, lâmpada, LED, relé, terminal,
    // diodo, resistor, portas E/OU/NÃO) inteiramente, em vez de rodá-los só
    // para "confirmar" que nada mudou.
    _appendSubgroupHeader(customRows, 'Simulação');
    const selectSimulationOnDemand = _appendYesNoRow(customRows, 'Simulação: atualização sob demanda (só quando o estado muda)', state.simulationOnDemand, SIMULATION_ON_DEMAND_ICON_SVG,
      'Ligado (padrão): quando o próximo passo com certeza daria o mesmo resultado (nenhuma haste andando, nenhum '
      + 'contato que acabou de mudar, nenhum temporizador contando, nada editado), a simulação para de calcular até '
      + 'algo mudar. O resultado é idêntico ao de calcular sempre. Desligado: calcula a cada passo, mesmo com o '
      + 'circuito parado (só serve para comparar).');
    // "Buffer de canvas por nível de zoom, com margem" — pedido do usuário:
    // reconstrói um retrato (canvas offscreen) da área visível + margem só
    // quando o ZOOM muda (ou o pan sai da margem coberta, ou algo na cena
    // muda), e usa um simples drawImage deslocado nos quadros de pan
    // seguintes, em vez de redesenhar tudo de novo — ver
    // Engine._renderViaZoomBuffer/_captureZoomBuffer, engine.js.
    const selectZoomBuffer = _appendYesNoRow(antigas, 'Buffer de canvas por nível de zoom (com margem)', state.enableZoomTiledBuffer, ZOOM_BUFFER_ICON_SVG,
      'Ligado: em vez de redesenhar cada componente/fio a cada quadro durante um arrasto de câmera (pan), tira uma '
      + '"foto" (canvas fora da tela) da área visível + uma margem extra, e só copia (drawImage) um recorte dela nos '
      + 'quadros seguintes, com fundo sempre preto — a foto só é refeita quando o ZOOM muda, o pan sai da margem '
      + 'coberta, ou algo na cena muda de verdade. Só entra em ação com "Ativar animação" DESLIGADO (com a simulação '
      + 'rodando, a foto ficaria "congelada" no instante em que foi tirada — relé em trânsito, lâmpada/LED, destaque '
      + 'de fio energizado não apareceriam atualizados). Ganho real só em cenas MUITO grandes (milhares de '
      + 'componentes) sendo arrastadas na tela. Desligado (padrão): desenho normal, sempre.');
    const inputZoomBufferMargin = _appendNumberRow(antigas, 'Margem do buffer de zoom (px do mundo)', state.zoomBufferMarginPx,
      'Folga extra (além da área visível) capturada na "foto" acima — quanto maior, mais pan dá pra fazer sem '
      + 'recapturar, ao custo de um canvas offscreen maior (mais memória/tempo de captura). Padrão 400. Só tem efeito '
      + 'com a opção acima ligada.');
    const updateZoomBufferMarginUi = () => {
      inputZoomBufferMargin.disabled = selectZoomBuffer.value !== 'sim';
    };
    selectZoomBuffer.addEventListener('change', updateZoomBufferMarginUi);
    updateZoomBufferMarginUi();
    // Um interruptor por GATILHO (ver Engine.requestRender(trigger)/
    // appSettings.renderOnDemandTriggers, engine.js) — pedido do usuário:
    // poder ligar/desligar cada evento que força redesenho individualmente,
    // não só o interruptor geral acima. Todos ligados por padrão (mesmo
    // comportamento de quando só o interruptor geral existia); ficam
    // desabilitados (cinza) enquanto o interruptor geral estiver desligado,
    // já que não têm efeito nenhum nesse caso.
    // "Gatilhos para ativar o redesenho do canvas" — pedido do usuário
    // (exemplo dado por ele mesmo): explica de forma direta a palavra-chave
    // de todos os interruptores logo abaixo — MARCADO ("sim") significa que
    // aquele evento FORÇA o redesenho; desmarcado, o app pode continuar
    // "parado" (sem redesenhar) mesmo com aquele evento acontecendo. Ex.:
    // desmarcar "Gatilho: cursor sobre a interface" faz passear o mouse por
    // cima das barras/janelas parar de forçar redesenho.
    const triggersSubtitle = document.createElement('div');
    triggersSubtitle.className = 'form-dialog-section-subtitle';
    triggersSubtitle.style.color = '#8a9aa5';
    triggersSubtitle.style.fontSize = '0.75em';
    triggersSubtitle.style.margin = '6px 0 4px';
    triggersSubtitle.textContent = 'Gatilhos para ativar o redesenho do canvas — marcado ("sim") força o redesenho '
      + 'quando aquele evento acontece; desmarcado, o app pode continuar sem redesenhar mesmo com o evento ocorrendo.';
    customRows.appendChild(triggersSubtitle);
    const RENDER_ON_DEMAND_TRIGGERS = [
      { key: 'mousedown', label: 'Gatilho: pressionar o mouse', desc: 'pressionar qualquer botão do mouse sobre a grade' },
      { key: 'mousemove', label: 'Gatilho: mover o mouse', desc: 'mover o mouse (arrastar a câmera, prévia de ferramenta, etc.)' },
      { key: 'mouseup', label: 'Gatilho: soltar o mouse', desc: 'soltar o botão do mouse (fim de um clique ou arrasto)' },
      { key: 'dblclick', label: 'Gatilho: clique duplo', desc: 'dar um clique duplo sobre a grade' },
      { key: 'contextmenu', label: 'Gatilho: menu do botão direito', desc: 'abrir o menu do botão direito' },
      { key: 'keydown', label: 'Gatilho: tecla pressionada', desc: 'pressionar qualquer tecla' },
      { key: 'wheel', label: 'Gatilho: roda do mouse (zoom)', desc: 'girar a roda do mouse (zoom da câmera)' },
      { key: 'resize', label: 'Gatilho: redimensionar a janela', desc: 'redimensionar a janela do navegador' },
      { key: 'simulationActive', label: 'Gatilho: simulação ativa', desc: 'a simulação estar rodando ("Ativar animação" ligado) — reabastecido sozinho a cada quadro enquanto ativa, sem precisar de mouse/teclado' },
      { key: 'projectLoad', label: 'Gatilho: ao carregar um projeto', desc: 'terminar de carregar uma sessão/projeto salvo' },
    ];
    const renderOnDemandTriggerSelects = {};
    const rtState = state.renderOnDemandTriggers || {};
    RENDER_ON_DEMAND_TRIGGERS.forEach(({ key, label, desc }) => {
      const sel = _appendYesNoRow(customRows, label, rtState[key] !== false, null,
        `Ligado (padrão): ${desc} força um redesenho (com "Redesenhar sob demanda", acima, ligado). Desligado: este `
        + 'gatilho específico deixa de contar — os outros continuam funcionando normalmente. Só tem efeito com '
        + '"Redesenhar sob demanda" ligado; se TODOS os gatilhos forem desligados, o desenho para de vez após a '
        + 'folga inicial (esperado, não é um bug).');
      renderOnDemandTriggerSelects[key] = sel;
    });
    // "Combinado" (pedido do usuário, logo abaixo dos 9 gatilhos simples,
    // acima): não é um evento do navegador à parte — é "mover o mouse"
    // ENQUANTO o botão já está apertado (arrastando a câmera, um ponto de
    // fio, etc.), reconhecido à parte do "Gatilho: mover o mouse" puro (ver
    // Engine._setupInput, engine.js: this._pointerButtonDown). Existe
    // justamente para dar pra desligar o hover simples (o de maior
    // frequência, o que mais atrapalha o ganho da opção geral) sem perder a
    // atualização em tempo real de um arrasto de verdade.
    const selectRenderOnDemandDragging = _appendYesNoRow(customRows, 'Gatilho (combinado): clicar e arrastar', state.renderOnDemandTriggers ? state.renderOnDemandTriggers.dragging !== false : true, null,
      'Ligado (padrão): mover o mouse ENQUANTO um botão dele está apertado (arrastando a câmera, um ponto de fio '
      + 'selecionado, uma prévia de ferramenta, etc.) força um redesenho, mesmo que "Gatilho: mover o mouse" (acima) '
      + 'esteja desligado — sem isto, desligar aquele deixaria a tela "congelada" durante um arrasto, só atualizando '
      + 'ao soltar o botão. Desligado: arrastar não força redesenho sozinho (só entra em jogo se "mover o mouse" '
      + 'também estiver ligado). Só tem efeito com "Redesenhar sob demanda" ligado.');
    // "Combinado" (como o de cima): o TESTE de "o que está sob o cursor"
    // (HoverHighlighter, tools.js) roda a cada mousemove de verdade, mas só
    // pede redesenho quando o alvo muda — passear o mouse por cima do MESMO
    // item, sem trocar de alvo, não força nada sozinho.
    const selectRenderOnDemandHover = _appendYesNoRow(customRows, 'Gatilho (combinado): hover mudou de alvo', state.renderOnDemandTriggers ? state.renderOnDemandTriggers.hover !== false : true, null,
      'Ligado (padrão): o destaque de "hover" (tracejado branco em cima do que estiver sob o cursor) força um '
      + 'redesenho só quando muda de alvo de verdade (de um item para outro, ou de/para nenhum) — passear o mouse '
      + 'por cima do MESMO item, sem trocar de alvo, não força nada sozinho, mesmo com "Gatilho: mover o mouse" '
      + 'ligado. Desligado: o destaque pode demorar a aparecer/sumir até outro gatilho disparar um redesenho. Só tem '
      + 'efeito com "Redesenhar sob demanda" ligado.');
    // "Buffer secundário para o hover" — colocado logo ABAIXO do gatilho
    // acima de propósito (pedido do usuário: as duas opções excludentes
    // ficarem próximas, uma embaixo da outra, pra não confundir). Não é
    // mais um segundo canvas empilhado (tentativa anterior — tinha um bug
    // real e custava memória de vídeo extra); agora é a técnica sugerida
    // pelo usuário: salvar (getImageData) o recorte pequeno do canvas
    // PRINCIPAL antes de desenhar o contorno, e devolvê-lo (putImageData)
    // quando o alvo mudar/sumir — ver HoverHighlighter.applyPatch, tools.js.
    const mobileDetected = typeof isMobileDevice === 'function' && isMobileDevice();
    const selectHoverLayer = _appendYesNoRow(customRows, 'Buffer secundário para o hover (recorte do canvas)', mobileDetected ? false : state.enableHoverLayer, HOVER_LAYER_ICON_SVG,
      (mobileDetected
        ? 'Dispositivo móvel/touch detectado: esta opção fica sempre desligada aqui — hover não existe de verdade em '
          + 'tela touch (nada pairando sem tocar), então o buffer nunca teria uso, só custo. '
        : '')
      + 'Ligado: o destaque de "hover" (tracejado branco) passa a ser desenhado direto no canvas principal, salvando '
      + 'antes um recorte pequeno da região afetada e devolvendo-o quando o alvo mudar/sumir — nunca precisa '
      + 'redesenhar a grade inteira (os 1500 relés, por exemplo) só por causa do hover. Mais rápido que o gatilho '
      + '"hover mudou de alvo" acima nesse sentido, mas com uma leitura de pixels (getImageData/putImageData) a cada '
      + 'mudança — pode ser mais lento que o redesenho normal em GPUs bem fracas ou recortes muito grandes (um fio '
      + 'comprido, por exemplo). IMPORTANTE: mutuamente exclusivo com "Gatilho (combinado): hover mudou de alvo" '
      + '(acima) — ligar um desliga o outro automaticamente, escolha só um. Ao contrário da tentativa anterior, dá '
      + 'pra ligar/desligar em tempo real, sem recarregar a página. Desligado (padrão): usa o gatilho combinado em '
      + 'vez do recorte.');
    if (mobileDetected) selectHoverLayer.disabled = true;
    // Mutuamente exclusivo com o gatilho acima (selectRenderOnDemandHover):
    // ligar um desliga o outro — pedido do usuário, "ou é... ou é...". Não
    // faz sentido os dois ativos ao mesmo tempo (o buffer já cobre tudo que
    // o gatilho combinado faria, só que de outro jeito).
    selectHoverLayer.addEventListener('change', () => {
      if (selectHoverLayer.value === 'sim') selectRenderOnDemandHover.value = 'nao';
    });
    selectRenderOnDemandHover.addEventListener('change', () => {
      if (selectRenderOnDemandHover.value === 'sim' && !mobileDetected) selectHoverLayer.value = 'nao';
    });
    // "Combinado" (como os de cima): força redesenho enquanto uma
    // ferramenta com prévia fantasma (colocar componente, desenhar fio/
    // barramento) estiver ativa e o mouse se mover — por semântica
    // (separado do hover de propósito, embora o mecanismo por baixo seja
    // parecido: um evento que só interessa quando algo muda de verdade).
    const selectRenderOnDemandSnap = _appendYesNoRow(customRows, 'Gatilho (combinado): encaixar na grade', state.renderOnDemandTriggers ? state.renderOnDemandTriggers.snap !== false : true, null,
      'Ligado (padrão): enquanto uma ferramenta com prévia fantasma estiver ativa (colocar componente novo, desenhar '
      + 'fio/barramento), mover o mouse continua forçando redesenho — sem isto, com "Gatilho: mover o mouse" '
      + 'desligado, a prévia parava de acompanhar o cursor. Desligado: a prévia só acompanha o cursor se "Gatilho: '
      + 'mover o mouse" também estiver ligado. Só tem efeito com "Redesenhar sob demanda" ligado.');
    // "Cursor sobre a interface" (pedido do usuário): mover/interagir com o
    // mouse por CIMA das barras (lateral, inferior, superior) ou de
    // qualquer janela flutuante (Configurações, HUD, etc.) também dispara
    // este gatilho hoje — nada na GRADE muda só por isso, então dá pra
    // desligar sem perder nada visualmente (mesmo espírito dos outros
    // gatilhos combinados acima).
    const selectRenderOnDemandUiPointer = _appendYesNoRow(customRows, 'Gatilho: cursor sobre a interface (barras/janelas)', state.renderOnDemandTriggers ? state.renderOnDemandTriggers.uiPointerMove !== false : true, null,
      'Ligado (padrão): mover/interagir com o cursor por cima das barras (lateral, inferior, superior) ou de '
      + 'qualquer janela flutuante do projeto também força redesenho da grade, igual a mover o mouse por cima dela. '
      + 'Desligado: esse caso específico deixa de contar — só o mouse sobre a GRADE de verdade (ou os demais '
      + 'gatilhos, cada um com seu próprio interruptor) continua disparando redesenho. Só tem efeito com '
      + '"Redesenhar sob demanda" ligado.');
    const updateRenderOnDemandTriggersUi = () => {
      const disabled = selectRenderOnDemand.value !== 'sim';
      RENDER_ON_DEMAND_TRIGGERS.forEach(({ key }) => { renderOnDemandTriggerSelects[key].disabled = disabled; });
      selectRenderOnDemandDragging.disabled = disabled;
      selectRenderOnDemandHover.disabled = disabled;
      selectRenderOnDemandSnap.disabled = disabled;
      selectRenderOnDemandUiPointer.disabled = disabled;
    };
    selectRenderOnDemand.addEventListener('change', updateRenderOnDemandTriggersUi);
    updateRenderOnDemandTriggersUi();
    form.appendChild(customRows);
    // "Otimizar projetos simples" foi movida para a seção "Desempenho
    // avançado" (ver abaixo, logo após seu cabeçalho) — pedido do usuário:
    // "'Otimizar projetos simples' não é um gatilho, então deve ficar um
    // pouco mais afastado dos gatilhos". A declaração de "selectGroupOpt"
    // continua aqui perto de "customSelectsByKey" (ela é usada pelos
    // perfis de desempenho prontos, como as outras 5) — só a CHAMADA que
    // efetivamente desenha a linha na tela mudou de lugar.
    let selectGroupOpt;

    // Mapa opção -> <select>, pra poder marcar/desmarcar em bloco conforme o
    // perfil escolhido (ver updatePresetUi, abaixo) sem repetir os 6 nomes.
    const customSelectsByKey = {
      enableViewportCulling: selectCulling,
      lodByZoom: selectLodZoom,
      simplifiedRendering: selectSimplified,
      monochromeRendering: selectMonochrome,
      disableAntialiasing: selectNoAA,
      // "groupOptimizationForSimpleCircuits" é preenchido mais abaixo, perto
      // de "_appendSectionHeader(form, 'Desempenho avançado...')" — a linha
      // em si foi movida pra lá (ver comentário logo acima de "let
      // selectGroupOpt", mais acima), então o <select> de verdade só existe
      // a partir daquele ponto do código; este objeto é só LIDO depois (nos
      // handlers de troca de perfil), nunca durante a própria montagem,
      // então preenchê-lo um pouco mais tarde, ainda dentro da mesma chamada
      // síncrona, não muda nada.
    };

    // Guarda as seis marcações de "Personalizado" de antes de trocar para um
    // perfil pronto, pra devolvê-las certinho se a pessoa voltar para
    // "Personalizado" depois — sem isto, voltar para "Personalizado"
    // continuava mostrando os valores FORÇADOS do último perfil aplicado, em
    // vez das marcações de antes (bug relatado pelo usuário). "previousPreset"
    // começa com o valor JÁ ATUAL de "state" (pode já ser um perfil forçado
    // pela otimização automática — ver setupAutoPerformanceOptimizer,
    // main.js — se a janela foi aberta enquanto ela está ativa).
    let previousPreset = state.performancePreset || 'customizado';
    let lastCustomValues = null;
    // Só usa o retrato "de antes da otimização automática" (ver
    // settings._autoOptimizePrevValues, main.js) UMA VEZ — a primeira vez que
    // a pessoa voltar para "Personalizado" nesta mesma abertura da janela;
    // depois disso, qualquer edição manual feita enquanto em "Personalizado"
    // já deve valer mais que aquele retrato antigo.
    let autoOptimizeSnapshotConsumed = false;

    const captureCurrentAsCustom = () => {
      const snap = {};
      Object.keys(customSelectsByKey).forEach((key) => {
        snap[key] = customSelectsByKey[key].value === 'sim';
      });
      return snap;
    };

    const updatePresetUi = () => {
      const preset = PERFORMANCE_PRESETS[presetSelect.value] ? presetSelect.value : 'customizado';

      // Saindo de "Personalizado" agora (pra um perfil pronto): guarda os
      // valores atuais, ainda visíveis nos selects, antes de sobrescrevê-los
      // logo abaixo.
      if (previousPreset === 'customizado' && preset !== 'customizado') {
        lastCustomValues = captureCurrentAsCustom();
      }

      presetExplainEl.textContent = PERFORMANCE_PRESETS[preset].explain;
      const presetValues = PERFORMANCE_PRESETS[preset].values;
      const isCustom = preset === 'customizado';
      Object.keys(customSelectsByKey).forEach((key) => {
        const select = customSelectsByKey[key];
        select.disabled = !isCustom;
        // Perfil pronto: mostra os valores DELE (não o que a pessoa tinha
        // escolhido antes) — assim que voltar para "Personalizado", os
        // campos continuam refletindo o último perfil aplicado, editável
        // dali em diante.
        if (!isCustom && presetValues) select.value = presetValues[key] ? 'sim' : 'nao';
      });
      // O select de monocromático pode ter sido forçado acima sem disparar
      // 'change' — reavalia manualmente se a cor deve ficar habilitada.
      updateMonochromeColorUi();

      // Voltando para "Personalizado" agora: restaura as marcações de ANTES,
      // com prioridade para o retrato de antes da otimização automática
      // (só na primeira vez — ver "autoOptimizeSnapshotConsumed", acima),
      // senão os últimos valores de "Personalizado" vistos NESTA MESMA
      // sessão do diálogo (ver "lastCustomValues", acima).
      if (isCustom && previousPreset !== 'customizado') {
        const useAutoOptimizeSnapshot = !autoOptimizeSnapshotConsumed && state._autoOptimizePrevValues;
        const restoreFrom = useAutoOptimizeSnapshot ? state._autoOptimizePrevValues : lastCustomValues;
        if (useAutoOptimizeSnapshot) autoOptimizeSnapshotConsumed = true;
        if (restoreFrom) {
          Object.keys(customSelectsByKey).forEach((key) => {
            if (key in restoreFrom) customSelectsByKey[key].value = restoreFrom[key] ? 'sim' : 'nao';
          });
          updateMonochromeColorUi();
        }
      }

      previousPreset = preset;
    };
    presetSelect.addEventListener('change', updatePresetUi);
    updatePresetUi();

    _appendSectionHeader(form, 'Otimização automática por FPS baixo',
      'Liga sozinho o perfil "Melhor desempenho" quando o FPS medido cai — e opcionalmente reverte quando ele se recupera.');
    const selectAutoOpt = _appendYesNoRow(form, 'Sugerir otimização quando o FPS ficar baixo', state.autoOptimizeOnLowFps, AUTO_OPT_ICON_SVG,
      'Ligado (padrão): se o FPS ficar abaixo do limite configurado pelo tempo configurado, aparece o cartão do FPS '
      + '(gráfico ao vivo, o que pode ser aliviado e os botões "Aplicar otimização" e "Agora não"). Nada muda sozinho: '
      + 'a otimização só começa se você aplicar, um ajuste por vez, até o FPS ficar estável acima do limite de recuperação '
      + '(dá para parar ou desfazer). Desligado: o cartão não aparece sozinho (continua abrindo pelo botão "📈 FPS").');

    // Botão "Reverter otimizações" (pedido do usuário): só aparece quando AS
    // DUAS condições valem ao mesmo tempo — "Ativar otimizações
    // automaticamente com FPS baixo" ligado (selectAutoOpt.value === 'sim')
    // E o FPS baixo já tiver de fato alterado as configurações (ver
    // "state._autoOptimizePrevValues", main.js — preenchido quando dispara,
    // limpo quando reverte, sozinho ou por este botão). Clicar retrocede na
    // hora tudo que a otimização automática mudou (mesma função "applyRevert"
    // usada quando o FPS se recupera sozinho — ver "settings.
    // _manualRevertAutoOptimize", main.js) e o botão desaparece; volta a
    // aparecer se as duas condições se repetirem (novo disparo por FPS baixo
    // com a opção ainda ligada).
    const revertRow = document.createElement('div');
    revertRow.className = 'form-dialog-row settings-autoopt-revert-row';
    revertRow.style.display = 'none';
    const revertBtn = document.createElement('button');
    revertBtn.type = 'button';
    revertBtn.className = 'settings-autoopt-revert-btn';
    revertBtn.innerHTML = `${AUTO_OPT_ICON_SVG}<span>Reverter otimizações</span>`;
    revertBtn.title = 'Retrocede as alterações que a otimização automática por FPS baixo aplicou, voltando ao que estava antes.';
    revertBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (typeof state._manualRevertAutoOptimize === 'function') state._manualRevertAutoOptimize();
      updateRevertButtonVisibility();
      if (typeof onChanged === 'function') onChanged(state);
    });
    revertRow.appendChild(revertBtn);
    form.appendChild(revertRow);

    function updateRevertButtonVisibility() {
      const shouldShow = selectAutoOpt.value === 'sim' && !!state._autoOptimizePrevValues;
      revertRow.style.display = shouldShow ? '' : 'none';
    }
    selectAutoOpt.addEventListener('change', updateRevertButtonVisibility);
    updateRevertButtonVisibility();
    // "state._autoOptimizePrevValues" pode passar a existir (disparo por FPS
    // baixo) ou sumir (recuperação automática) enquanto esta janela está
    // ABERTA, sem nenhum evento disparado aqui dentro — por isso um
    // temporizador simples, mesma ideia de "_applySimplifiedOptionsMode"
    // (acima) e seu "sync()"/setInterval, mantém o botão sincronizado.
    const revertVisibilityIntervalId = setInterval(updateRevertButtonVisibility, 400);

    // Suboção pedida pelo usuário: em vez de aplicar as otimizações sozinho,
    // só mostra um aviso (com um botão de atalho, já com o ícone acima, para
    // ativar na hora) — ver setupAutoPerformanceOptimizer/applyAutoOptimizations
    // (main.js) e NotificationCenter.notify com o parâmetro "action" (notifications.js).
    const selectAutoOptNotifyOnly = _appendYesNoRow(form, 'Apenas apresentar a notificação (não ativar sozinho)', state.autoOptimizeNotifyOnly, AUTO_OPT_ICON_SVG,
      'Ligado (padrão): ao detectar FPS baixo por tempo suficiente, o app só mostra um aviso explicando o caminho '
      + 'para ativar manualmente, com um botão de atalho para ativar na hora — nada muda sozinho nas Configurações. '
      + 'Desligado: o app já aplica as otimizações automaticamente, sem esperar confirmação. Só faz sentido (e só '
      + 'fica clicável) com "Ativar otimizações automaticamente com FPS baixo" ligada, acima — é ELA quem decide O '
      + 'QUE acontece quando o FPS cai.');
    // Pequeno recuo (pedido do usuário) pra deixar visualmente claro que
    // esta é uma SUBOPÇÃO de "Ativar otimizações automaticamente com FPS
    // baixo", logo acima — e desabilitada/não-clicável enquanto aquela
    // estiver "Não" (sem o monitoramento de FPS ligado, esta opção não tem
    // efeito nenhum sozinha — ver setupAutoPerformanceOptimizer, main.js,
    // que já retorna cedo quando "settings.autoOptimizeOnLowFps" é falso).
    // Mesmo padrão de "updateDeactivateRowState", logo abaixo, só que para
    // este outro par de campos.
    selectAutoOptNotifyOnly.closest('.form-dialog-row').classList.add('form-dialog-row-indented');
    const updateNotifyOnlyRowState = () => {
      selectAutoOptNotifyOnly.disabled = selectAutoOpt.value !== 'sim';
    };
    selectAutoOpt.addEventListener('change', updateNotifyOnlyRowState);
    updateNotifyOnlyRowState();
    const inputFpsThreshold = _appendNumberRow(form, 'Limite de FPS para ativar automaticamente', state.autoOptimizeFpsThreshold,
      'FPS medido abaixo deste valor, por tempo suficiente (ver "Segundos..." abaixo), dispara a otimização automática.');
    const selectKeepAfterTriggered = _appendYesNoRow(form, 'Manter estado otimizado após ter sido ativado automaticamente', state.autoOptimizeKeepAfterTriggered, null,
      'Ligado: uma vez ativada a otimização automática, ela nunca desliga sozinha (mesmo com o FPS recuperado) — só '
      + 'desligando manualmente. Desligado (padrão): desliga sozinha assim que o FPS se recuperar por tempo '
      + 'suficiente, acima do limite de desativar.');
    // Só faz sentido escolher um limite de DESATIVAR se a opção acima não
    // estiver travando o estado otimizado pra sempre — ver disabledWhen,
    // showFormDialog/dialog.js (mesmo mecanismo já usado no campo "Valor
    // próprio (V)" da porta lógica, tools.js) e updateDeactivateRowState,
    // abaixo (esta janela não usa showFormDialog pra esses campos, então o
    // "desabilitar" é feito à mão aqui mesmo).
    const inputDeactivateThreshold = _appendNumberRow(form, 'Limite de FPS para desativar automaticamente', state.autoOptimizeDeactivateFpsThreshold,
      'FPS medido acima deste valor, por tempo suficiente, reverte a otimização automática (só quando "Manter estado '
      + 'otimizado..." acima estiver desligado). Precisa ser maior que o limite de ativar, para não ficar '
      + 'ativando/desativando sem parar.');
    const inputSustainSeconds = _appendNumberRow(form, 'Segundos de FPS baixo/recuperado seguido até ativar/desativar', state.autoOptimizeSustainSeconds,
      'Quantos segundos SEGUIDOS o FPS precisa ficar abaixo/acima do limite correspondente antes de ativar/desativar '
      + 'de fato — menos segundos reage mais rápido, mais segundos tolera soluços passageiros maiores sem mexer em nada.');
    // Ver setupAutoPerformanceOptimizer (main.js): sem isso, a otimização
    // pode ficar ativando/desativando repetidamente perto do limite de
    // recuperação (efeito "pisca-pisca") — com esta opção, uma vez pronta
    // para reverter, só reverte de fato quando o zoom da câmera mudar.
    const selectRevertOnZoom = _appendYesNoRow(form, 'Só reverter a otimização quando o zoom mudar', state.autoOptimizeRevertOnZoomChangeOnly, null,
      'Ligado (padrão): mesmo com o FPS recuperado por tempo suficiente, a reversão fica pendente e só é aplicada '
      + 'quando o zoom da câmera mudar de verdade — evita o efeito "pisca-pisca" (otimiza, volta ao normal, otimiza de '
      + 'novo) perto do limite de FPS. Desligado: reverte assim que o FPS se recuperar, podendo piscar perto do limite.');

    const updateDeactivateRowState = () => {
      const keep = selectKeepAfterTriggered.value === 'sim';
      inputDeactivateThreshold.disabled = keep;
      selectRevertOnZoom.disabled = keep;
    };
    selectKeepAfterTriggered.addEventListener('change', updateDeactivateRowState);
    updateDeactivateRowState();

    // ---- Desempenho avançado (cenas muito grandes — ver "Desempenho com
    // centenas/milhares de componentes", simulation-info.js) ----
    _appendSectionHeader(form, 'Desempenho avançado (cenas muito grandes)',
      'Otimizações mais técnicas, com ganho real só em projetos com centenas/milhares de componentes.');

    // "Otimizar projetos simples" — pedido do usuário: "não é um gatilho,
    // então deve ficar um pouco mais afastado dos gatilhos" (antes ficava
    // logo depois da lista de gatilhos individuais de "Redesenhar sob
    // demanda", na seção "Desempenho"). Continua contando como uma das
    // seis marcações trocadas em bloco pelos perfis prontos (ver
    // "customSelectsByKey"/"updatePresetUi", acima) — só a POSIÇÃO na tela
    // mudou.
    selectGroupOpt = _appendYesNoRow(semEfeito, 'Otimizar projetos simples (sem resistor/diodo/porta lógica)', state.groupOptimizationForSimpleCircuits, GROUP_OPT_ICON_SVG,
      'Ligado: a cada quadro, a simulação precisa decidir quais terminais estão eletricamente ligados uns aos outros '
      + '(rede de contatos) e, quando há Resistor/Diodo/porta lógica na grade, também resolver a REDE RESISTIVA '
      + '(divisor de tensão, corrente por Ohm, nível lógico das portas — um cálculo iterativo mais pesado, feito por '
      + 'solveResistiveNetwork/evaluateLogicGates). Esta opção verifica (isSimpleCircuitProject, tools.js): se NENHUM '
      + 'componente da grade tiver Resistor, Diodo, porta lógica, ou bobina de relé com resistência configurada, a '
      + 'rede elétrica inteira é só união direta por fio/contato — nunca precisa entrar nesse cálculo resistivo. '
      + 'Nesse caso, um caminho mais direto (fastComponentInternalConnections) decide a lógica de cada componente '
      + 'olhando só suas próprias regras (chave ligada/desligada, bobina de relé energizada, etc.), sem montar a '
      + 'rede resistiva completa — bem mais rápido com milhares de componentes. NÃO precisam ser só Vcc/GND/chave/'
      + 'relé/fonte: qualquer componente (mesmo um criado por você) serve, contanto que nenhum tenha essas três '
      + 'peças. Um único Resistor/Diodo/porta lógica em QUALQUER lugar da grade desliga esta otimização (volta ao '
      + 'caminho genérico) até ser removido. Desligado (padrão): sempre usa o caminho genérico, mesmo sem nenhuma '
      + 'dessas peças. Aparece um indicador no HUD enquanto ligado.');
    customSelectsByKey.groupOptimizationForSimpleCircuits = selectGroupOpt;

    const selectPath2DBatching = _appendYesNoRow(antigas, 'Agrupar formas iguais num único desenho (Path2D batching)', state.enablePath2DBatching, PATH2D_ICON_SVG,
      'Ligado: tem efeito de verdade em QUALQUER modo de desenho, não só no simplificado. No desenho SIMPLIFICADO '
      + '(manual, ou automático por zoom bem afastado), todos os componentes do MESMO tamanho passam a compartilhar '
      + 'um único objeto Path2D (construído uma vez, reaproveitado quadro a quadro). No desenho DETALHADO (o '
      + 'normal), cada peça também ganha um Path2D próprio, combinando de uma vez todos os retângulos/retas/elipses '
      + 'ESTÁTICOS dela (os que não fazem parte de nenhuma animação) por estilo de cor/traço — em vez de reconstruir '
      + 'a geometria de cada um a cada quadro, só troca a posição (zoom/câmera) e o estilo antes de desenhar o Path2D '
      + 'já pronto. Reduz o trabalho do canvas em cenas com centenas/milhares de peças repetidas (ex.: muitos relés). '
      + 'Aparece um indicador no HUD enquanto ligado. Desligado (padrão): cada componente desenha a si mesmo '
      + 'individualmente, do jeito de sempre.');

    const codegenRow = document.createElement('label');
    codegenRow.className = 'form-dialog-row';
    codegenRow.title = 'Como a lógica de cada componente é executada a cada quadro. "Padrão": percorre a lista '
      + 'misturada checando o tipo item a item (mais simples, mais lento em cenas grandes). "Agrupado": separa por '
      + 'tipo antes, sem gerar código novo (mais rápido, sem risco). "Código gerado": monta uma função JS '
      + 'especializada para o circuito atual em tempo real (via new Function) — pode ser ainda mais rápido, mas é '
      + 'mais difícil de depurar e alguns ambientes bloqueiam geração de código. Um indicador aparece no HUD sempre '
      + 'que "Agrupado" ou "Código gerado" estiver ativo.';
    const codegenLabelEl = document.createElement('span');
    codegenLabelEl.className = 'form-dialog-label';
    codegenLabelEl.textContent = 'Execução da lógica por componente';
    const codegenIconWrap = document.createElement('span');
    codegenIconWrap.className = 'form-dialog-label-icon';
    codegenIconWrap.innerHTML = CODEGEN_ICON_SVG;
    codegenLabelEl.appendChild(codegenIconWrap);
    codegenRow.appendChild(codegenLabelEl);

    // Envolve o select numa linha própria (select + "visto" verde lado a
    // lado) — o "visto" fica à ESQUERDA do select (pedido do usuário),
    // então precisa vir ANTES dele no DOM dentro deste wrapper horizontal
    // (".form-dialog-row" é flex-direction: column, então só empilhar os
    // dois direto no "codegenRow" não dava pra ficarem lado a lado).
    const codegenSelectRow = document.createElement('div');
    codegenSelectRow.className = 'form-dialog-select-with-mark';

    // "Visto" verde (ver listener de "change" logo abaixo) — escondido a
    // maior parte do tempo, só aparece por alguns instantes assim que o
    // teste de "new Function" passa sem bloqueio, confirmando pra pessoa
    // que "Código gerado" foi mesmo aceito neste navegador (sem precisar
    // esperar a simulação rodar de verdade pra descobrir).
    const codegenOkMark = document.createElement('span');
    codegenOkMark.className = 'form-dialog-ok-mark';
    codegenOkMark.textContent = '✓';
    codegenOkMark.style.display = 'none';
    codegenSelectRow.appendChild(codegenOkMark);

    const selectCodegenMode = document.createElement('select');
    selectCodegenMode.className = 'form-dialog-input';
    [
      { value: 'none', label: 'Padrão (genérico)' },
      { value: 'bucketing', label: 'Agrupado por tipo (bucketing)' },
      { value: 'generated', label: 'Código gerado (avançado)' },
    ].forEach((opt) => {
      const optEl = document.createElement('option');
      optEl.value = opt.value;
      optEl.textContent = opt.label;
      if (opt.value === state.codegenMode) optEl.selected = true;
      selectCodegenMode.appendChild(optEl);
    });
    codegenSelectRow.appendChild(selectCodegenMode);
    codegenRow.appendChild(codegenSelectRow);
    semEfeito.appendChild(codegenRow);
    let codegenOkMarkTimeout = null;
    const flashCodegenOkMark = () => {
      codegenOkMark.style.display = '';
      if (codegenOkMarkTimeout) clearTimeout(codegenOkMarkTimeout);
      codegenOkMarkTimeout = setTimeout(() => { codegenOkMark.style.display = 'none'; }, 2500);
    };

    // Teste de "new Function" ANTES de aceitar "Código gerado" (ver
    // _ensureGeneratedDispatch, tools.js — que também tem seu PRÓPRIO
    // fallback silencioso, em tempo de simulação, caso isto aqui não pegue
    // algum caso): alguns ambientes com política de segurança de conteúdo
    // (CSP) restrita bloqueiam qualquer geração de código em tempo de
    // execução (new Function/eval) — melhor descobrir JÁ, no instante em
    // que a pessoa troca a opção no diálogo, do que deixar pra descobrir só
    // quando a simulação tentar montar a função de verdade. Lembra sempre a
    // ÚLTIMA opção que funcionou (não necessariamente a salva em "state",
    // já que dar Cancelar depois de um teste falho não deveria reviver o
    // valor rejeitado) — usada para voltar atrás se o teste falhar.
    let lastWorkingCodegenValue = state.codegenMode;
    selectCodegenMode.addEventListener('change', () => {
      if (selectCodegenMode.value !== 'generated') {
        lastWorkingCodegenValue = selectCodegenMode.value;
        return;
      }
      let supported = false;
      try {
        // Função de exemplo bem simples, só para ver se o ambiente PERMITE
        // montar e rodar código gerado em tempo de execução — nada a ver
        // com a lógica de verdade (relé/chave/lâmpada/LED), só um teste de
        // "new Function não é bloqueada aqui".
        const testFn = new Function('a', 'b', 'return a + b;');
        supported = testFn(2, 3) === 5;
      } catch (e) {
        supported = false;
      }
      if (!supported) {
        selectCodegenMode.value = lastWorkingCodegenValue;
        updateCodegenExplain();
        if (typeof notificationCenter !== 'undefined' && notificationCenter) {
          notificationCenter.notify(
            'Não foi possível habilitar "Código gerado": o navegador bloqueou a geração de código em tempo de '
            + 'execução (new Function) — provavelmente por uma política de segurança de conteúdo (CSP). Voltando '
            + 'para a opção anterior.',
          );
        }
        return;
      }
      lastWorkingCodegenValue = 'generated';
      flashCodegenOkMark();
    });

    const codegenExplainEl = document.createElement('div');
    codegenExplainEl.className = 'form-dialog-message';
    const updateCodegenExplain = () => {
      if (selectCodegenMode.value === 'bucketing') {
        codegenExplainEl.textContent = 'Agrupa componentes do mesmo tipo em listas separadas (em vez de percorrer '
          + 'tudo misturado checando o tipo item a item) — mais rápido para desenhar/simular cenas com muitos '
          + 'componentes repetidos, sem risco nenhum (não gera código novo).';
      } else if (selectCodegenMode.value === 'generated') {
        codegenExplainEl.textContent = 'Gera uma função JavaScript especializada para O CIRCUITO ATUAL (via '
          + '"new Function", reconstruída sempre que a topologia mudar) — o ganho de desempenho pode ser maior '
          + 'que o modo "agrupado", mas é uma técnica mais arriscada: código gerado é mais difícil de depurar, e '
          + 'alguns ambientes restritos (política de segurança de conteúdo/CSP) bloqueiam geração de código em '
          + 'tempo de execução. Só ative se notar necessidade real, e volte para "Agrupado" se perceber qualquer '
          + 'comportamento estranho.';
      } else {
        codegenExplainEl.textContent = '';
        codegenExplainEl.style.display = 'none';
        return;
      }
      codegenExplainEl.style.display = '';
    };
    selectCodegenMode.addEventListener('change', updateCodegenExplain);
    updateCodegenExplain();
    semEfeito.appendChild(codegenExplainEl);

    _appendSubgroupHeader(form, 'Resolução');
    const selectStaticCache = _appendYesNoRow(antigas, 'Cache da camada estática (fundo redesenhado só quando necessário)', state.enableStaticLayerCache, STATIC_CACHE_ICON_SVG,
      'Ligado: componentes que não mudam quadro a quadro (nada se move/liga/desliga) ficam desenhados numa imagem '
      + 'de fundo já pronta, redesenhada só quando algo de verdade muda — bem mais rápido em cenas grandes e '
      + 'paradas. Aparece um indicador no HUD enquanto ligado. Desligado (padrão): tudo é redesenhado a cada quadro, '
      + 'do jeito de sempre.');
    const inputRenderScale = _appendNumberRow(form, 'Escala de renderização (1 = resolução normal, menor = mais rápido)', state.renderResolutionScale,
      'Valor menor que 1 desenha numa resolução interna menor (ex.: 0.5 = metade em cada eixo, 1/4 dos pixels no '
      + 'total) e estica de volta para o tamanho da tela — mais rápido, com perda de nitidez. Um indicador aparece '
      + 'no HUD sempre que o valor for menor que 1. Valor 1 (padrão): resolução normal, sem perda de nitidez.');
    // "step" precisa DIVIDIR EXATAMENTE o intervalo (max - min) para as
    // setinhas do campo numérico conseguirem chegar até 1 clicando —
    // 0.25 + 0.1*n nunca cai exatamente em 1.0 (0.95, depois 1.05 já
    // passa do "max" e a seta para de responder), por isso "só ia até
    // 0,95" clicando (bug relatado pelo usuário; digitando 1 direto
    // sempre funcionou, só as setinhas do campo é que travavam antes de
    // chegar lá). 0.75 de intervalo ÷ 0.05 = 15 passos exatos, sempre
    // batendo em 1.00 no final.
    inputRenderScale.step = '0.05';
    inputRenderScale.min = '0.25';
    inputRenderScale.max = '1';
    const selectSpatialIndex = _appendYesNoRow(semEfeito, 'Índice espacial (grade) para localizar itens sob o cursor', state.enableSpatialIndex, SPATIAL_INDEX_ICON_SVG,
      'Ligado: usa uma grade auxiliar (células de tamanho fixo) para descobrir rapidamente o que está perto do '
      + 'cursor, em vez de percorrer TODOS os objetos da grade a cada clique/hover — bem mais rápido com milhares de '
      + 'componentes. Aparece um indicador no HUD enquanto ligado. Desligado (padrão): percorre a lista inteira a '
      + 'cada teste de clique, do jeito de sempre (mais simples, mais lento em cenas muito grandes).');
    const selectSpatialIndexOverlay = _appendYesNoRow(semEfeito, 'Mostrar a grade do índice espacial (linhas tracejadas)', state.showSpatialIndexOverlay, null,
      'Ligado: desenha as linhas tracejadas das células do índice espacial por cima da grade de simulação — útil só '
      + 'para depurar/entender a otimização acima. Desligado (padrão): nenhuma linha extra é desenhada. Só faz '
      + 'sentido com "Índice espacial (grade)" (linha acima) ligado — sem ele não existe nenhuma grade para mostrar.');
    // Sem o índice espacial ligado, não existe nenhuma "grade" para mostrar
    // (a opção logo acima) — desabilita esta linha nesse caso, mesmo padrão
    // já usado em "Quando não imprimir os textos" (ver updateHideTextsConditionUi).
    const updateSpatialIndexOverlayUi = () => {
      selectSpatialIndexOverlay.disabled = selectSpatialIndex.value !== 'sim';
    };
    selectSpatialIndex.addEventListener('change', updateSpatialIndexOverlayUi);
    updateSpatialIndexOverlayUi();
    _appendSubgroupHeader(form, 'Formas e simulação');
    const selectPolygonalShapes = _appendYesNoRow(form, 'Desenhar formas (Seta/Linha (curva)/Retângulo/Elipse) poligonalmente no modo simplificado', state.polygonalShapeSimplification, null,
      'Ligado (padrão): no desenho simplificado (manual ou por zoom afastado — ver as duas opções acima na seção '
      + 'anterior), "Seta"/"Linha (curva)"/"Retângulo"/"Elipse" desenham uma versão reduzida a poucos segmentos de '
      + 'reta da própria forma (uma elipse vira um polígono de 8+ lados, dependendo do tamanho; uma curva vira uma '
      + 'polilinha) em vez de uma caixa cinza genérica. Corrige um bug: sem isto, "Seta" e "Linha (curva)" ficavam '
      + 'SEM NENHUM traço visível no modo simplificado (só a caixa cinza, sem forma alguma). Desligado: volta ao '
      + 'retângulo cinza genérico de sempre para essas quatro formas.');
    const selectReduceAlloc = _appendYesNoRow(semEfeito, 'Reduzir alocações de memória por quadro', state.reduceAllocations, REDUCE_ALLOC_ICON_SVG,
      'Ligado: reaproveita objetos/arrays temporários entre quadros (em vez de criar novos toda vez) nos pontos '
      + 'mais quentes do loop de desenho/simulação — menos trabalho do coletor de lixo do navegador, quadros mais '
      + 'estáveis em cenas grandes. Aparece um indicador no HUD enquanto ligado. Desligado (padrão): comportamento '
      + 'original, sem reaproveitamento.');
    const inputMaxSubsteps = _appendNumberRow(form, 'Máximo de passos de lógica "atrasados" por quadro', state.maxSubstepsPerFrame,
      'A simulação roda em passos de tempo fixo (16ms); se um quadro demorar demais, vários passos "atrasados" '
      + 'precisam rodar juntos para recuperar o tempo perdido. Este número limita quantos passos rodam de uma vez '
      + 'por quadro — evita que, sob carga pesada, a tentativa de "recuperar o atraso" torne tudo ainda mais lento '
      + '(o chamado "espiral da morte"). Valor menor "relaxa" o passo fixo sob carga (a simulação pode ficar mais '
      + 'lenta que o tempo real, mas os quadros continuam responsivos); valor maior tenta manter a simulação em '
      + 'tempo real a qualquer custo de FPS. Um indicador no HUD mostra este limite sempre que diferente do padrão (30).');
    _appendSubgroupHeader(form, 'Depuração e textos');
    const selectPerfOverlay = _appendYesNoRow(form, 'Mostrar painel de desempenho (tempo por etapa do quadro)', state.showPerfDebugOverlay, null,
      'Ligado: mostra um painel flutuante com o tempo gasto em cada etapa do quadro (desenho, simulação, etc.) — '
      + 'útil para identificar onde o tempo está sendo gasto numa cena pesada. Desligado (padrão): nenhum painel extra.');
    const selectPerfProfiler = _appendYesNoRow(form, 'Modo de depuração (perfil de funções)', state.enablePerfProfiler, PERF_PROFILER_ICON_SVG,
      'Ligado: mede de verdade (com performance.now(), não uma estimativa) quanto tempo CADA trecho do código gasta '
      + 'a cada quadro — desenho de cada tipo de componente, reconstrução da camada estática, cálculo da rede '
      + 'elétrica (computeCircuitNets) por etapa, aplicação da lógica de cada peça (relé/lâmpada/LED/chave) — e '
      + 'mostra um RANKING (mais caro primeiro, com um minigráfico) no painel de desempenho (precisa dele também '
      + 'ligado, opção acima). Serve exatamente para responder "por que caiu o FPS mesmo com [cache estático/Path2D/'
      + 'desenho simplificado/etc.] ligados?" sem precisar adivinhar — o cache estático, por exemplo, só evita '
      + 'REDESENHAR; não evita a simulação elétrica rodar de novo a cada passo de lógica, então um projeto com '
      + 'milhares de peças pode continuar lento mesmo 100% cacheado no desenho, e o ranking mostra exatamente qual '
      + 'etapa está consumindo o tempo. DESLIGADO por padrão: medir cada trecho tem um custo próprio (uma chamada a '
      + 'performance.now() a mais por begin()/end(), inclusive uma por componente da grade) — vale a pena ligar só '
      + 'na hora de investigar um problema específico de desempenho, não o tempo todo.');

    const selectHideTexts = _appendYesNoRow(form, 'Não imprimir os textos', state.hideComponentTexts, HIDE_TEXT_ICON_SVG,
      'Ligado: o rótulo de nome de cada instância (ex.: "LED 1"), o papel de cada terminal e o conteúdo de qualquer '
      + '"Texto" colocado na grade deixam de ser desenhados — menos chamadas de desenho de texto por quadro em cenas '
      + 'com muitos componentes/textos (ver a condição logo abaixo, para escolher QUANDO). Aparece um indicador no '
      + 'HUD enquanto ligado. Desligado (padrão): todo texto aparece normalmente, sempre.');

    const hideTextsConditionRow = document.createElement('label');
    hideTextsConditionRow.className = 'form-dialog-row';
    hideTextsConditionRow.title = '"Só quando o zoom estiver bem afastado": os textos somem só com a câmera afastada '
      + `(abaixo de ${Math.round(TEXT_HIDE_ZOOM_SCALE_THRESHOLD * 100)}% do zoom normal) — de perto, continuam `
      + 'aparecendo normalmente, já que ainda são legíveis e úteis. "Sempre": os textos ficam escondidos em '
      + 'qualquer zoom, o tempo todo, enquanto "Não imprimir os textos" estiver ligado.';
    const hideTextsConditionLabelEl = document.createElement('span');
    hideTextsConditionLabelEl.className = 'form-dialog-label';
    hideTextsConditionLabelEl.textContent = 'Quando não imprimir os textos';
    hideTextsConditionRow.appendChild(hideTextsConditionLabelEl);
    const selectHideTextsCondition = document.createElement('select');
    selectHideTextsCondition.className = 'form-dialog-input';
    [
      { value: 'zoomedOut', label: `Só com zoom bem afastado (abaixo de ${Math.round(TEXT_HIDE_ZOOM_SCALE_THRESHOLD * 100)}%)` },
      { value: 'always', label: 'Sempre (qualquer zoom)' },
    ].forEach((opt) => {
      const optEl = document.createElement('option');
      optEl.value = opt.value;
      optEl.textContent = opt.label;
      if (opt.value === (state.hideComponentTextsCondition || 'zoomedOut')) optEl.selected = true;
      selectHideTextsCondition.appendChild(optEl);
    });
    hideTextsConditionRow.appendChild(selectHideTextsCondition);
    form.appendChild(hideTextsConditionRow);

    // "Quando não imprimir os textos" só faz sentido enquanto "Não imprimir
    // os textos" estiver em "Sim" — com "Não", a condição não tem efeito
    // nenhum (nenhum texto está sendo escondido de qualquer jeito), então
    // fica desabilitada (bug relatado pelo usuário: dava pra mexer nela
    // mesmo com a opção principal desligada). Reaplicada também pela
    // cascata do "Modo de apresentação 'drasticamente simplificado'" (ver
    // updateSimplifiedPresentationUi, abaixo), que senão devolveria o
    // controle desta linha incondicionalmente ao sair do modo forçado.
    const updateHideTextsConditionUi = () => {
      selectHideTextsCondition.disabled = selectHideTexts.value !== 'sim';
    };
    selectHideTexts.addEventListener('change', updateHideTextsConditionUi);
    updateHideTextsConditionUi();

    // Cascata do "Modo de apresentação 'drasticamente simplificado'" (ver
    // SIMPLIFIED_PRESENTATION_VALUES/campo no topo da seção "Desempenho",
    // acima) — mesma ideia de updatePresetUi (mais acima), só que cobrindo
    // TODOS os campos de desempenho desta janela (não só os seis do
    // "Perfil"): ligado, força cada um a refletir SIMPLIFIED_PRESENTATION_VALUES
    // e desabilita todos (incluindo o próprio seletor de "Perfil de
    // desempenho", que perde o sentido — este modo já é mais extremo que
    // qualquer perfil dali). Desligado, devolve o controle normal a cada um
    // (preset/campos individuais), sem mexer nos valores que já estavam.
    const allAdvancedSelectsByKey = {
      enablePath2DBatching: selectPath2DBatching,
      codegenMode: selectCodegenMode,
      enableStaticLayerCache: selectStaticCache,
      enableSpatialIndex: selectSpatialIndex,
      reduceAllocations: selectReduceAlloc,
      hideComponentTexts: selectHideTexts,
      hideComponentTextsCondition: selectHideTextsCondition,
    };
    const updateSimplifiedPresentationUi = () => {
      const forced = selectSimplifiedPresentation.value === 'sim';
      presetSelect.disabled = forced;
      if (forced) {
        Object.keys(customSelectsByKey).forEach((key) => {
          const el = customSelectsByKey[key];
          el.disabled = true;
          if (key in SIMPLIFIED_PRESENTATION_VALUES) el.value = SIMPLIFIED_PRESENTATION_VALUES[key] ? 'sim' : 'nao';
        });
        Object.keys(allAdvancedSelectsByKey).forEach((key) => {
          const el = allAdvancedSelectsByKey[key];
          el.disabled = true;
          if (key in SIMPLIFIED_PRESENTATION_VALUES) {
            const v = SIMPLIFIED_PRESENTATION_VALUES[key];
            el.value = typeof v === 'boolean' ? (v ? 'sim' : 'nao') : v;
          }
        });
        inputRenderScale.disabled = true;
        inputRenderScale.value = SIMPLIFIED_PRESENTATION_VALUES.renderResolutionScale;
        updateCodegenExplain();
        // "selectSpatialIndex" acabou de ter seu .value ajustado À MÃO acima
        // (não dispara 'change') — reaplica a regra de
        // updateSpatialIndexOverlayUi por cima, mesma preocupação de
        // updateHideTextsConditionUi logo abaixo.
        updateSpatialIndexOverlayUi();
        // "selectMonochrome" também pode ter sido forçado acima sem disparar
        // 'change' — reaplica a regra de updateMonochromeColorUi por cima.
        updateMonochromeColorUi();
      } else {
        // Devolve o controle normal a cada campo — a cascata do "Perfil de
        // desempenho" decide sozinha se os seis campos básicos ficam
        // habilitados (ela mesma reage a "Personalizado" x um perfil
        // pronto); os avançados sempre voltam a ficar editáveis (não têm
        // conceito de "perfil" próprio).
        updatePresetUi();
        Object.keys(allAdvancedSelectsByKey).forEach((key) => { allAdvancedSelectsByKey[key].disabled = false; });
        inputRenderScale.disabled = false;
        // A linha acima acabou de reabilitar "hideComponentTextsCondition"
        // incondicionalmente — reaplica a regra própria dela (só habilitada
        // com "Não imprimir os textos" = Sim, ver updateHideTextsConditionUi,
        // acima) por cima.
        updateHideTextsConditionUi();
        updateSpatialIndexOverlayUi();
      }
    };
    selectSimplifiedPresentation.addEventListener('change', updateSimplifiedPresentationUi);
    updateSimplifiedPresentationUi();

    // ---- Diagrama de blocos (ver view-modes.js) ----
    _appendSectionHeader(form, 'Diagrama de blocos',
      'Opções específicas do modo de visualização "Diagrama de blocos" (barra inferior da grade).');
    const selectBlockWireAnim = _appendYesNoRow(form, 'Animar ligações ativas (barramento de blocos)', state.blockDiagramWireEnergizeAnimation !== false, null,
      'Ligado (padrão): no modo de visualização "Diagrama de blocos", as linhas que ligam as caixas ficam '
      + 'destacadas (verde) enquanto a simulação estiver ativa e houver tensão de verdade passando por aquela '
      + 'ligação no circuito real — a mesma ideia do destaque de fio energizado da grade normal. Desligado: as '
      + 'linhas ficam sempre na cor neutra de sempre, sem nenhum destaque.');
    const selectBlockSnapToGrid = _appendYesNoRow(form, 'Alinhar à grade (ferramenta "Mover")', state.blockDiagramSnapToGrid === true, null,
      'Desligado (padrão): a ferramenta "Mover" do Diagrama de blocos arrasta as caixas livremente, soltas em '
      + 'qualquer posição. Ligado: cada caixa arrastada encaixa nos pontos da mesma grade usada na grade de '
      + 'simulação principal (mesmo espaçamento de "Encaixe na grade", acima).');

    // Seções recolhíveis/reordenáveis (ver _makeSectionsCollapsible, acima)
    // — envolto em try/catch de propósito: um erro inesperado aqui nunca
    // deve impedir a janela de Configurações de abrir com todas as opções
    // funcionando normalmente (só perderia o recolher/reordenar).
    try {
      _makeSectionsCollapsible(form);
    } catch (err) {
      console.error('Seções recolhíveis das Configurações falharam:', err);
    }

    // "Modo simplificado" de exibição das opções (ver
    // _applySimplifiedOptionsMode, acima) — botão de atalho no topo da aba,
    // já vem MARCADO por padrão (pedido do usuário), lembrado entre
    // aberturas via getUiPref/setUiPref (ui-prefs.js).
    let simplifiedController = null;
    const simplifiedToggleRow = document.createElement('div');
    simplifiedToggleRow.className = 'settings-simplified-toggle-row';
    const simplifiedToggleBtn = document.createElement('button');
    simplifiedToggleBtn.type = 'button';
    simplifiedToggleBtn.className = 'choice-dialog-btn settings-simplified-toggle-btn';
    simplifiedToggleRow.appendChild(simplifiedToggleBtn);
    form.insertBefore(simplifiedToggleRow, form.firstChild);

    function refreshSimplifiedBtnLabel(enabled) {
      simplifiedToggleBtn.textContent = enabled
        ? '☑ Modo simplificado (checkbox + rótulo) — clique para usar o modo detalhado'
        : '☐ Modo detalhado — clique para usar o modo simplificado (checkbox + rótulo)';
      simplifiedToggleBtn.classList.toggle('settings-simplified-toggle-btn-active', enabled);
    }

    try {
      simplifiedController = _applySimplifiedOptionsMode(form);
      const initialSimplified = (typeof getUiPref === 'function' ? getUiPref('settingsSimplifiedOptionsMode', true) : true) !== false;
      simplifiedController.setEnabled(initialSimplified);
      refreshSimplifiedBtnLabel(initialSimplified);
    } catch (err) {
      console.error('Modo simplificado das Configurações falhou:', err);
    }

    simplifiedToggleBtn.addEventListener('click', () => {
      const nowEnabled = !form.classList.contains('settings-simplified-mode');
      if (simplifiedController) simplifiedController.setEnabled(nowEnabled);
      refreshSimplifiedBtnLabel(nowEnabled);
      if (typeof setUiPref === 'function') setUiPref('settingsSimplifiedOptionsMode', nowEnabled);
    });

    tabPaneOptions.appendChild(form);
    panel.appendChild(scrollArea);

    // Aviso no topo da aba "Apresentação e ajuda" (pedido do usuário: a
    // apresentação agora deixa TODOS os botões da barra lateral clicáveis
    // de verdade durante/depois dela — ver presenter.js — em vez de travados;
    // isso elimina o "réplica cosmética" de antes, mas abre uma janelinha
    // real, embora pequena, de mexer sem querer no projeto que já estava
    // sendo editado enquanto ela roda. Recomendar começar sem nada em
    // andamento é mais simples e direto do que tentar blindar tecnicamente
    // cada botão contra esse caso.
    const presenterWarning = document.createElement('div');
    presenterWarning.className = 'settings-presenter-warning';
    presenterWarning.textContent = 'Recomendado: inicie a apresentação sem nenhum projeto sendo editado no '
      + 'momento (comece uma aba nova, ou salve/feche o que estiver em andamento antes). Os botões de verdade da '
      + 'barra lateral ficam destacados e CLICÁVEIS durante a apresentação — para não correr nenhum risco de mexer '
      + 'no seu projeto real por engano, é melhor não ter nada aberto que você não queira alterar.';
    tabPaneExtras.appendChild(presenterWarning);

    // "Apresentador do projeto" (ver presenter.js): demonstração guiada, ao
    // vivo, dos recursos do simulador, numa grade ISOLADA (não mexe no
    // projeto atual) — pedido do usuário como "um filme (com ou sem
    // interação)". Fica fora do formulário de campos da aba "Opções" (não é
    // um "ajuste" salvo em appSettings, é uma AÇÃO que abre a apresentação
    // na hora), no mesmo estilo dos botões "Ver como a simulação funciona"/
    // "Ver log de alterações" logo abaixo — os três moram juntos agora na
    // aba "Apresentação e ajuda".
    const presenterRow = document.createElement('div');
    presenterRow.className = 'settings-presenter-row';
    presenterRow.innerHTML = `
      <label class="settings-presenter-label">Apresentação do projeto
        <select class="settings-presenter-mode-select">
          <option value="movie">Filme automático (avança sozinho)</option>
          <option value="interactive">Interativo (avança por clique)</option>
        </select>
      </label>
      <label class="settings-presenter-label">Abrangência
        <select class="settings-presenter-scope-select">
          <option value="completa">Completa (todos os recursos)</option>
          <option value="simples">Simples (só o essencial)</option>
        </select>
      </label>
      <label class="settings-presenter-label" title="Quanto tempo cada passo fica na tela antes de avançar sozinho — só vale no modo 'Filme automático' (no interativo, o avanço é sempre manual). Dá tempo de ler a legenda antes do próximo passo.">
        Segundos por passo (filme automático)
        <input type="number" class="settings-presenter-seconds-input" min="1.5" max="20" step="0.5" />
      </label>
      <label class="settings-presenter-label" title="Um ícone que desliza até o botão/ponto de cada ação do roteiro, simulando um clique/arraste — puramente visual, decorativo. Desligado: só o botão real é destacado, sem cursor nenhum.">
        Mostrar cursor animado
        <select class="settings-presenter-cursor-select">
          <option value="sim">Sim</option>
          <option value="nao">Não</option>
        </select>
      </label>
      <label class="settings-presenter-label" title="Ligado: os botões da barra lateral e a grade de demonstração continuam totalmente funcionais durante a apresentação — dá pra mexer no circuito isolado (ou montar um novo ali) sem sair do modo apresentação, além de assistir ao roteiro. Desligado (padrão): só assiste ao roteiro, sem tentar controlar nada na grade isolada por cima dele.">
        Permitir interagir com a grade de demonstração
        <select class="settings-presenter-interactive-select">
          <option value="nao">Não (só assistir)</option>
          <option value="sim">Sim (mexer/montar ali)</option>
        </select>
      </label>
      <button type="button" class="choice-dialog-btn ce-changelog-link-btn settings-presenter-start-btn">Iniciar apresentação</button>
    `;
    tabPaneExtras.appendChild(presenterRow);
    const presenterModeSelect = presenterRow.querySelector('.settings-presenter-mode-select');
    const presenterScopeSelect = presenterRow.querySelector('.settings-presenter-scope-select');
    const presenterSecondsInput = presenterRow.querySelector('.settings-presenter-seconds-input');
    const presenterCursorSelect = presenterRow.querySelector('.settings-presenter-cursor-select');
    const presenterInteractiveSelect = presenterRow.querySelector('.settings-presenter-interactive-select');
    const presenterStartBtn = presenterRow.querySelector('.settings-presenter-start-btn');
    presenterScopeSelect.value = state.presentationScope || 'completa';
    presenterSecondsInput.value = typeof state.presentationSlideSeconds === 'number' ? state.presentationSlideSeconds : 4.5;
    presenterCursorSelect.value = state.presentationShowCursor === false ? 'nao' : 'sim';
    presenterInteractiveSelect.value = state.presentationAllowInteraction ? 'sim' : 'nao';
    presenterStartBtn.addEventListener('click', () => {
      // "engine" é declarado em main.js (script carregado bem depois deste
      // arquivo) — só é lido aqui em tempo de CLIQUE (nunca no carregamento
      // do arquivo), quando main.js já rodou havia muito tempo, então já
      // existe. Fecha esta janela de Configurações antes de abrir a
      // apresentação em tela cheia, para não deixar as duas sobrepostas.
      if (typeof openProjectPresentation !== 'function' || typeof engine === 'undefined') return;
      // Persiste as escolhas (abrangência/segundos/cursor/interação) no
      // estado, igual a qualquer outra opção — assim a próxima abertura já
      // vem com o mesmo ajuste, sem precisar reconfigurar.
      state.presentationScope = presenterScopeSelect.value === 'simples' ? 'simples' : 'completa';
      const parsedSeconds = parseFloat(presenterSecondsInput.value);
      state.presentationSlideSeconds = Number.isFinite(parsedSeconds) && parsedSeconds > 0 ? parsedSeconds : 4.5;
      state.presentationShowCursor = presenterCursorSelect.value !== 'nao';
      state.presentationAllowInteraction = presenterInteractiveSelect.value === 'sim';
      finish();
      openProjectPresentation(engine, {
        mode: presenterModeSelect.value,
        scope: state.presentationScope,
        slideSeconds: state.presentationSlideSeconds,
        showCursor: state.presentationShowCursor,
        allowInteraction: state.presentationAllowInteraction,
        // "toolbar" (ver main.js): repassado para o apresentador destacar os
        // BOTÕES DE VERDADE da barra lateral (não mais uma réplica cosmética
        // à parte) enquanto a grade isolada de demonstração é montada —
        // pedido do usuário. "typeof" guarda o mesmo padrão de "engine"
        // acima (variável só existe depois que main.js terminou de rodar).
        toolbar: typeof toolbar !== 'undefined' ? toolbar : null,
      });
    });

    const simInfoBtn = document.createElement('button');
    simInfoBtn.type = 'button';
    simInfoBtn.className = 'choice-dialog-btn ce-changelog-link-btn';
    simInfoBtn.textContent = 'Ver como a simulação funciona';
    simInfoBtn.addEventListener('click', () => showSimulationInfoDialog());
    tabPaneExtras.appendChild(simInfoBtn);

    const changelogBtn = document.createElement('button');
    changelogBtn.type = 'button';
    changelogBtn.className = 'choice-dialog-btn ce-changelog-link-btn';
    changelogBtn.textContent = 'Ver log de alterações';
    changelogBtn.addEventListener('click', () => showChangelogDialog());
    tabPaneExtras.appendChild(changelogBtn);

    // v0.194: "Testes" e "📈 FPS" saíram do rodapé (que voltou a ter só os 4
    // modos de visualização) e moram aqui. No 3D/Placa o "📈 FPS" também fica
    // no cabeçalho do próprio modo.
    if (typeof mostrarTestesCircuito === 'function') {
      const testsBtn = document.createElement('button');
      testsBtn.type = 'button';
      testsBtn.className = 'choice-dialog-btn ce-changelog-link-btn';
      testsBtn.textContent = 'Autotestes do simulador (Ohm, Kirchhoff, Thévenin, barramento)';
      testsBtn.title = 'Monta circuitos conhecidos fora da grade, resolve com o motor de verdade e mostra obtido × esperado';
      testsBtn.addEventListener('click', () => mostrarTestesCircuito());
      tabPaneExtras.appendChild(testsBtn);
    }
    if (typeof OtimizadorFPS !== 'undefined') {
      const fpsBtn = document.createElement('button');
      fpsBtn.type = 'button';
      fpsBtn.className = 'choice-dialog-btn ce-changelog-link-btn';
      fpsBtn.textContent = '📈 Cartão do FPS (gráfico ao vivo e otimização)';
      fpsBtn.title = 'Gráfico do FPS ao vivo, o que pode ser aliviado e o botão "Aplicar otimização"';
      fpsBtn.addEventListener('click', () => OtimizadorFPS.mostrarCartao());
      tabPaneExtras.appendChild(fpsBtn);
    }

    // "Benchmark: desenho direto vs minibuffer" (ver benchmark.js — módulo
    // isolado de propósito, carregado à parte, pedido do usuário: "se
    // falhar um módulo, não prejudica o resto"). "typeof" guarda contra o
    // arquivo não ter carregado por algum motivo — nesse caso o botão
    // simplesmente não aparece, em vez de quebrar o resto das Configurações.
    if (typeof showComponentDrawBenchmarkDialog === 'function') {
      const benchmarkBtn = document.createElement('button');
      benchmarkBtn.type = 'button';
      benchmarkBtn.className = 'choice-dialog-btn ce-changelog-link-btn';
      benchmarkBtn.textContent = 'Rodar benchmark: desenho direto vs minibuffer';
      benchmarkBtn.addEventListener('click', () => {
        try {
          showComponentDrawBenchmarkDialog(
            typeof engine !== 'undefined' ? engine : null,
            typeof toolbar !== 'undefined' ? toolbar : { tools: [] },
          );
        } catch (err) {
          if (typeof notificationCenter !== 'undefined' && notificationCenter) {
            notificationCenter.notify(`Não foi possível rodar o benchmark: ${(err && err.message) || err}`);
          }
        }
      });
      tabPaneExtras.appendChild(benchmarkBtn);
    }

    // "Depurador de circuito + respondedor de perguntas" (ver
    // circuit-debugger.js — módulo isolado à parte). Mesmo raciocínio de
    // guarda por "typeof" que o botão do benchmark, acima.
    if (typeof openCircuitDebuggerDialog === 'function') {
      const debuggerBtn = document.createElement('button');
      debuggerBtn.type = 'button';
      debuggerBtn.className = 'choice-dialog-btn ce-changelog-link-btn';
      debuggerBtn.textContent = 'Abrir depurador de circuito';
      debuggerBtn.addEventListener('click', () => {
        try {
          openCircuitDebuggerDialog(typeof engine !== 'undefined' ? engine : null);
        } catch (err) {
          if (typeof notificationCenter !== 'undefined' && notificationCenter) {
            notificationCenter.notify(`Não foi possível abrir o depurador de circuito: ${(err && err.message) || err}`);
          }
        }
      });
      tabPaneExtras.appendChild(debuggerBtn);
    }

    // "Modo de montagem de slides reutilizáveis" (ver slide-builder.js —
    // módulo isolado à parte). Mesmo raciocínio de guarda por "typeof" que
    // os botões do benchmark/depurador, acima.
    if (typeof openSlideBuilderDialog === 'function') {
      const slideBuilderBtn = document.createElement('button');
      slideBuilderBtn.type = 'button';
      slideBuilderBtn.className = 'choice-dialog-btn ce-changelog-link-btn';
      slideBuilderBtn.textContent = 'Montar sequência de slides';
      slideBuilderBtn.addEventListener('click', () => {
        try {
          openSlideBuilderDialog(
            typeof engine !== 'undefined' ? engine : null,
            typeof toolbar !== 'undefined' ? toolbar : null,
          );
        } catch (err) {
          if (typeof notificationCenter !== 'undefined' && notificationCenter) {
            notificationCenter.notify(`Não foi possível abrir a montagem de slides: ${(err && err.message) || err}`);
          }
        }
      });
      tabPaneExtras.appendChild(slideBuilderBtn);
    }

    // "Perfil de funções: listar todas + agrupamento/submenu" (ver
    // function-profile.js — módulo isolado à parte). Mesmo raciocínio de
    // guarda por "typeof" que os demais botões acima.
    if (typeof openFunctionProfileDialog === 'function') {
      const fnProfileBtn = document.createElement('button');
      fnProfileBtn.type = 'button';
      fnProfileBtn.className = 'choice-dialog-btn ce-changelog-link-btn';
      fnProfileBtn.textContent = 'Ver perfil de funções (todas, agrupadas)';
      fnProfileBtn.addEventListener('click', () => {
        try {
          openFunctionProfileDialog(typeof engine !== 'undefined' ? engine : null);
        } catch (err) {
          if (typeof notificationCenter !== 'undefined' && notificationCenter) {
            notificationCenter.notify(`Não foi possível abrir o perfil de funções: ${(err && err.message) || err}`);
          }
        }
      });
      tabPaneExtras.appendChild(fnProfileBtn);
    }

    // Aba "Sobre" (task #480, pedido do usuário): explicação breve do que é
    // este simulador/editor/visualizador de circuitos, e os créditos de quem
    // participou da elaboração — incluindo o Claude (Anthropic), que vem
    // colaborando no desenvolvimento. Sem nome próprio (pedido do usuário).
    const sobreTitle = document.createElement('h3');
    sobreTitle.className = 'settings-sobre-title';
    sobreTitle.textContent = 'Grade de Pontos';
    tabPaneSobre.appendChild(sobreTitle);

    const sobreVersao = document.createElement('div');
    sobreVersao.className = 'settings-sobre-versao';
    sobreVersao.textContent = (typeof CHANGELOG_ENTRIES !== 'undefined' && CHANGELOG_ENTRIES[0] && CHANGELOG_ENTRIES[0].version)
      ? `Versão ${CHANGELOG_ENTRIES[0].version}`
      : '';
    tabPaneSobre.appendChild(sobreVersao);

    const sobreParas = [
      'Um simulador, editor e visualizador de circuitos elétricos/digitais que roda direto no navegador: '
      + 'desenhe componentes (chaves, relés, fontes, resistores, diodos, portas lógicas, barramentos e outros) numa '
      + 'grade, ligue-os com fios e veja o circuito ser simulado em tempo real, sem precisar instalar nada.',
      'É um projeto pessoal de alguém, um colaborador do conhecimento, construído aos poucos, com o Claude (o '
      + 'assistente de IA da Anthropic) participando como colaborador no desenvolvimento — ajudando a investigar '
      + 'bugs, escrever e revisar código, e implementar boa parte das funcionalidades ao longo do tempo, sempre a '
      + 'partir do que é pedido e decidido por quem mantém o projeto.',
      'O log completo de tudo que já mudou fica na aba "Apresentação e ajuda", em "Ver log de alterações".',
    ];
    sobreParas.forEach((texto) => {
      const p = document.createElement('p');
      p.className = 'settings-sobre-paragrafo';
      p.textContent = texto;
      tabPaneSobre.appendChild(p);
    });

    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'choice-dialog-buttons';

    function finish() {
      if (simplifiedController) simplifiedController.stop();
      clearInterval(revertVisibilityIntervalId);
      overlay.remove();
      document.removeEventListener('keydown', onKeyDown);
      resolve();
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') finish();
      if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
        e.preventDefault();
        saveBtn.click();
      }
    }
    document.addEventListener('keydown', onKeyDown);

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'choice-dialog-btn';
    cancelBtn.textContent = 'Cancelar';
    cancelBtn.addEventListener('click', () => finish());
    buttonsEl.appendChild(cancelBtn);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'choice-dialog-btn primary';
    saveBtn.textContent = 'Salvar';
    saveBtn.addEventListener('click', () => {
      state.autoSaveSession = selectAutoSave.value === 'sim';
      state.blockDiagramWireEnergizeAnimation = selectBlockWireAnim.value === 'sim';
      state.blockDiagramSnapToGrid = selectBlockSnapToGrid.value === 'sim';
      state.highlightEnergizedWires = selectHighlight.value === 'sim';
      state.showCurrentDirection = selectDirection.value === 'sim';
      state.showMinimap = selectMinimap.value === 'sim';
      state.showHud = selectShowHud.value === 'sim';
      state.organizeWireRouting = selectOrganizeWires.value === 'sim';
      state.wireCrossing = selectWireCrossing.value; state.rerouteOnMove = selectRerouteOnMove.value === 'sim'; state.shiftAngleStep = Number(selectShiftAngle.value) || 0;
      state.gridSnapEnabled = selectGridSnap.value === 'sim';
      state.persistUiPrefs = selectPersistUiPrefs.value === 'sim';
      const parsedGridSnapSpacing = parseFloat(inputGridSnapSpacing.value);
      state.gridSnapSpacing = Number.isFinite(parsedGridSnapSpacing) && parsedGridSnapSpacing > 0 ? parsedGridSnapSpacing : 10;

      const chosenPreset = PERFORMANCE_PRESETS[presetSelect.value] ? presetSelect.value : 'customizado';
      state.performancePreset = chosenPreset;
      if (chosenPreset === 'customizado') {
        state.enableViewportCulling = selectCulling.value === 'sim';
        state.lodByZoom = selectLodZoom.value === 'sim';
        state.simplifiedRendering = selectSimplified.value === 'sim';
        state.monochromeRendering = selectMonochrome.value === 'sim';
        state.disableAntialiasing = selectNoAA.value === 'sim';
        state.disableCanvasAlpha = selectNoCanvasAlpha.value === 'sim';
        state.enableFastRender = selectFastRender.value === 'sim';
        state.enableRenderOnDemand = selectRenderOnDemand.value === 'sim';
        state.simulationOnDemand = selectSimulationOnDemand.value === 'sim';
        state.enableZoomTiledBuffer = selectZoomBuffer.value === 'sim';
        const parsedZoomMargin = parseFloat(inputZoomBufferMargin.value);
        state.zoomBufferMarginPx = Number.isFinite(parsedZoomMargin) && parsedZoomMargin > 0 ? parsedZoomMargin : 400;
        state.enableHoverLayer = selectHoverLayer.value === 'sim';
        state.renderOnDemandTriggers = {};
        RENDER_ON_DEMAND_TRIGGERS.forEach(({ key }) => {
          state.renderOnDemandTriggers[key] = renderOnDemandTriggerSelects[key].value === 'sim';
        });
        state.renderOnDemandTriggers.dragging = selectRenderOnDemandDragging.value === 'sim';
        state.renderOnDemandTriggers.hover = selectRenderOnDemandHover.value === 'sim';
        state.renderOnDemandTriggers.snap = selectRenderOnDemandSnap.value === 'sim';
        state.renderOnDemandTriggers.uiPointerMove = selectRenderOnDemandUiPointer.value === 'sim';
        state.groupOptimizationForSimpleCircuits = selectGroupOpt.value === 'sim';
        // A pessoa retomou o controle manual ("Personalizado") enquanto a
        // otimização automática por FPS baixo ainda estava ativa (ver
        // settings._autoOptimizePrevValues/updatePresetUi, acima) — avisa
        // setupAutoPerformanceOptimizer (main.js) para largar o "gatilho"
        // pendente, senão ele poderia mais tarde sobrescrever estas escolhas
        // recém-salvas com o retrato antigo, de antes do FPS ter caído.
        if (state._autoOptimizePrevValues && typeof state._clearAutoOptimizeState === 'function') {
          state._clearAutoOptimizeState();
        }
      } else {
        // Perfil pronto: os valores de PERFORMANCE_PRESETS[chosenPreset]
        // sobrescrevem o estado inteiro, ignorando o que os campos
        // individuais (escondidos nesse caso) mostravam.
        Object.assign(state, PERFORMANCE_PRESETS[chosenPreset].values);
      }

      state.autoOptimizeOnLowFps = selectAutoOpt.value === 'sim';
      state.autoOptimizeNotifyOnly = selectAutoOptNotifyOnly.value === 'sim';
      const parsedThreshold = parseInt(inputFpsThreshold.value, 10);
      state.autoOptimizeFpsThreshold = Number.isFinite(parsedThreshold) && parsedThreshold > 0 ? parsedThreshold : 30;

      state.autoOptimizeKeepAfterTriggered = selectKeepAfterTriggered.value === 'sim';
      const parsedDeactivate = parseInt(inputDeactivateThreshold.value, 10);
      // Precisa ficar ACIMA do limite de ativar (senão a histerese perde o
      // sentido — ver comentário grande em setupAutoPerformanceOptimizer,
      // main.js); se a pessoa digitar um valor igual ou menor, usa o limite
      // de ativar + 1 no lugar, em vez de aceitar um valor que quebraria a
      // lógica de disparar/reverter.
      state.autoOptimizeDeactivateFpsThreshold =
        Number.isFinite(parsedDeactivate) && parsedDeactivate > state.autoOptimizeFpsThreshold
          ? parsedDeactivate
          : state.autoOptimizeFpsThreshold + 1;

      const parsedSustain = parseInt(inputSustainSeconds.value, 10);
      state.autoOptimizeSustainSeconds = Number.isFinite(parsedSustain) && parsedSustain > 0 ? parsedSustain : 6;
      state.autoOptimizeRevertOnZoomChangeOnly = selectRevertOnZoom.value === 'sim';

      state.enablePath2DBatching = selectPath2DBatching.value === 'sim';
      state.codegenMode = ['none', 'bucketing', 'generated'].includes(selectCodegenMode.value) ? selectCodegenMode.value : 'none';
      state.enableStaticLayerCache = selectStaticCache.value === 'sim';
      const parsedRenderScale = parseFloat(inputRenderScale.value);
      state.renderResolutionScale = Number.isFinite(parsedRenderScale) && parsedRenderScale > 0 && parsedRenderScale <= 1 ? parsedRenderScale : 1;
      state.ignoreCullingMargin = selectIgnoreCullMargin.value === 'sim';
      // Cores do monocromático: salvas sempre (mesmo em perfil pronto/modo
      // simplificado, que só forçam "monochromeRendering", não as cores) —
      // não fazem parte de nenhum PERFORMANCE_PRESETS/SIMPLIFIED_PRESENTATION_VALUES.
      state.monochromeColor = selectMonochromeColor.value || '#000000';
      state.monochromeFillColor = selectMonochromeFillColor.value || '#555555';
      state.enableSpatialIndex = selectSpatialIndex.value === 'sim';
      state.showSpatialIndexOverlay = selectSpatialIndexOverlay.value === 'sim';
      state.polygonalShapeSimplification = selectPolygonalShapes.value === 'sim';
      state.reduceAllocations = selectReduceAlloc.value === 'sim';
      const parsedMaxSubsteps = parseInt(inputMaxSubsteps.value, 10);
      state.maxSubstepsPerFrame = Number.isFinite(parsedMaxSubsteps) && parsedMaxSubsteps > 0 ? parsedMaxSubsteps : 30;
      state.showPerfDebugOverlay = selectPerfOverlay.value === 'sim';
      state.enablePerfProfiler = selectPerfProfiler.value === 'sim';
      // "PerfProfiler.enabled" (engine.js) é lido a cada begin()/end(), então
      // precisa refletir a opção NA HORA (não só depois do motor reler
      // appSettings algum dia) — ligar aqui também zera o histórico antigo
      // (ver PerfProfiler.reset()), pra o ranking começar do zero a cada vez
      // que a opção é ligada, sem misturar números de medições antigas.
      if (typeof PerfProfiler !== 'undefined') {
        const wasEnabled = PerfProfiler.enabled;
        PerfProfiler.enabled = state.enablePerfProfiler;
        if (state.enablePerfProfiler && !wasEnabled) PerfProfiler.reset();
      }
      // "Buffer secundário do hover" (ver HoverHighlighter.applyPatch,
      // tools.js) — ao contrário do canvas separado da tentativa anterior,
      // a técnica de recorte (getImageData/putImageData) não precisa de
      // nada decidido só na criação do canvas — dá pra ligar/desligar em
      // tempo real, sem recarregar a página. "isMobileDevice()" (abaixo)
      // sempre força desligado em celular/tablet, mesmo que o valor salvo
      // seja "ligado" — hover não existe de verdade em tela touch.
      if (typeof engine !== 'undefined' && engine) {
        engine._hoverPatchMode = !!state.enableHoverLayer
          && !(typeof isMobileDevice === 'function' && isMobileDevice());
      }
      state.hideComponentTexts = selectHideTexts.value === 'sim';
      state.hideComponentTextsCondition = selectHideTextsCondition.value === 'always' ? 'always' : 'zoomedOut';

      // "Modo de apresentação 'drasticamente simplificado'" — ver
      // SIMPLIFIED_PRESENTATION_VALUES, acima: aplicado por ÚLTIMO,
      // sobrescrevendo TUDO que os campos individuais/perfil de cima já
      // gravaram em "state" (a própria janela já mostrava os campos
      // travados nesses valores enquanto ligado — ver updateSimplifiedPresentationUi
      // — isto só garante que "state" bate com o que a tela mostrou).
      state.simplifiedPresentationMode = selectSimplifiedPresentation.value === 'sim';
      if (state.simplifiedPresentationMode) {
        Object.assign(state, SIMPLIFIED_PRESENTATION_VALUES);
      }

      if (typeof onChanged === 'function') onChanged(state);
      finish();
    });
    buttonsEl.appendChild(saveBtn);

    panel.appendChild(buttonsEl);
    overlay.appendChild(panel);

    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) finish();
    });

    document.body.appendChild(overlay);

    // Painel flutuante redimensionável (cantos superior direito/inferior
    // esquerdo) e reposicionável (pixel no canto superior esquerdo) —
    // mesmo tratamento estilo Blender pedido pelo usuário (ver
    // makeFloatingPanel, dialog.js). A área que rola por dentro continua
    // sendo só a lista de campos (".settings-dialog-fields-scroll") — o
    // título e os botões (Cancelar/Salvar) ficam sempre visíveis.
    makeFloatingPanel(panel, { contentSelector: '.settings-dialog-fields-scroll', minHeight: 260 });

    // "Transforme a parte onde diz 'Configurações' na parte em que se pode
    // clicar e arrastar para mover a janela, retire a grade de pontos" —
    // pedido do usuário. makeFloatingPanel (acima) já criou o pixel padrão
    // (".fp-move-handle", canto superior esquerdo, usado por qualquer outra
    // janela flutuante — catálogo de componentes, editor de componentes);
    // aqui, SÓ para esta janela, ele é removido e o mesmo gesto de arrastar
    // é ligado diretamente ao título "Configurações" (ver
    // attachFloatingPanelMoveHandler, dialog.js, extraído de dentro de
    // makeFloatingPanel para poder ser reaproveitado num elemento à escolha).
    const defaultMoveHandle = panel.querySelector('.fp-move-handle');
    if (defaultMoveHandle) defaultMoveHandle.remove();
    titleEl.classList.add('settings-title-drag-handle');
    titleEl.title = 'Arraste para mover esta janela';
    if (typeof attachFloatingPanelMoveHandler === 'function') attachFloatingPanelMoveHandler(panel, titleEl);

    // Restaura a última posição de rolagem (ver _settingsLastScrollTop,
    // acima) — só quando a janela NÃO foi aberta apontando para um campo
    // específico (highlightKey, abaixo), já que nesse caso o scrollIntoView
    // dali deve mandar, não a posição antiga. Espera um quadro pelo mesmo
    // motivo do scrollIntoView mais abaixo: makeFloatingPanel precisa ter
    // fixado o tamanho do painel primeiro (scrollTop só "pega" depois que a
    // área tem overflow de verdade calculado).
    // IMPORTANTE: "highlightKey" só é uma string de verdade quando esta
    // janela é aberta por um atalho que aponta pra uma linha específica
    // (ex.: hud.js chamando settingsAction.onInvoke('disableAntialiasing')
    // diretamente). A abertura NORMAL (botão "Configurações" da barra
    // lateral) passa pelo dispatcher genérico de ações do Toolbar
    // (toolbar.js: "tool.onInvoke(this.engine)"), que sempre entrega o
    // objeto "engine" nessa mesma posição de parâmetro — um valor
    // "verdadeiro" (truthy) mas que NÃO é uma chave de campo válida. Testar
    // só "!highlightKey" (como antes) tratava esse "engine" como se fosse
    // um highlightKey de verdade e SEMPRE pulava a restauração da rolagem
    // na abertura comum — exatamente o caso mais comum que a pessoa usa,
    // por isso "nunca parecia funcionar" (bug relatado). Precisa checar o
    // TIPO (string), não só a "verdade" do valor.
    if (typeof highlightKey !== 'string') {
      requestAnimationFrame(() => { scrollArea.scrollTop = _settingsLastScrollTop; });
    }

    // Destaque da opção correspondente, quando a janela foi aberta por um
    // atalho que já sabe de qual campo se trata (ver "highlightKey", acima,
    // e hud.js/Hud.onPixelatedIndicatorClick — clicar no ícone de
    // "pixelizado" do HUD abre aqui já apontando pra linha certa, em vez de
    // deixar a pessoa procurar entre as várias opções do formulário).
    // Funciona mesmo com um perfil de desempenho pronto selecionado (linha
    // desabilitada): destaca do mesmo jeito, só não dá pra editar ali (tem
    // que trocar pra "Personalizado" primeiro).
    // Mapa MAIS AMPLO que customSelectsByKey (que só cobre as 6 opções
    // ligadas ao perfil de desempenho): também cobre os indicadores do HUD
    // de "Desempenho avançado" (ver Hud._createPerfIndicators, hud.js) — sem
    // isto, clicar num desses ícones do HUD abria as Configurações certinho,
    // mas sem destacar nenhuma linha (bug relatado: "não estão sendo
    // destacadas em laranja").
    const highlightRowsByKey = {
      ...customSelectsByKey,
      enablePath2DBatching: selectPath2DBatching,
      codegenMode: selectCodegenMode,
      enableStaticLayerCache: selectStaticCache,
      renderResolutionScale: inputRenderScale,
      enableSpatialIndex: selectSpatialIndex,
      showSpatialIndexOverlay: selectSpatialIndexOverlay,
      polygonalShapeSimplification: selectPolygonalShapes,
      ignoreCullingMargin: selectIgnoreCullMargin,
      monochromeColor: selectMonochromeColor,
      monochromeFillColor: selectMonochromeFillColor,
      reduceAllocations: selectReduceAlloc,
      disableCanvasAlpha: selectNoCanvasAlpha,
      enableFastRender: selectFastRender,
      enableRenderOnDemand: selectRenderOnDemand,
      simulationOnDemand: selectSimulationOnDemand,
      enableZoomTiledBuffer: selectZoomBuffer,
      zoomBufferMarginPx: inputZoomBufferMargin,
      showMinimap: selectMinimap,
      showHud: selectShowHud,
      enableHoverLayer: selectHoverLayer,
      autoOptimizeOnLowFps: selectAutoOpt,
      autoOptimizeNotifyOnly: selectAutoOptNotifyOnly,
      organizeWireRouting: selectOrganizeWires,
      wireCrossing: selectWireCrossing,
      rerouteOnMove: selectRerouteOnMove,
      shiftAngleStep: selectShiftAngle,
      gridSnapEnabled: selectGridSnap,
      gridSnapSpacing: inputGridSnapSpacing,
      persistUiPrefs: selectPersistUiPrefs,
      maxSubstepsPerFrame: inputMaxSubsteps,
      showPerfDebugOverlay: selectPerfOverlay,
      enablePerfProfiler: selectPerfProfiler,
      hideComponentTexts: selectHideTexts,
      hideComponentTextsCondition: selectHideTextsCondition,
      simplifiedPresentationMode: selectSimplifiedPresentation,
      blockDiagramSnapToGrid: selectBlockSnapToGrid,
    };

    if (typeof highlightKey === 'string' && highlightRowsByKey[highlightKey]) {
      const targetSelect = highlightRowsByKey[highlightKey];
      const targetRow = targetSelect.closest('.form-dialog-row');
      _scrollAndHighlightRow(targetRow);
    }
  });
}
