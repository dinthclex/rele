/**
 * engine.js
 * Motor genérico 2D em canvas: loop via requestAnimationFrame,
 * câmera (pan/zoom) e lista de objetos com update(dt) / render(ctx, camera).
 */

/**
 * PerfProfiler: "modo de depuração" pedido pelo usuário — pergunta central:
 * "com 1500 relés e cache estático ligado, onde está o gargalo? Se o cache
 * evita redesenhar tudo todo quadro, a função de desenho nem deveria ser
 * chamada — então o tempo tem que estar indo para OUTRA coisa". Em vez de
 * adivinhar, este objeto mede de VERDADE quanto tempo cada trecho do
 * código gasta a cada quadro, e mantém um RANKING (mais caro primeiro) —
 * ver uso em Engine._tick/_update/_render (abaixo) e em
 * CircuitSimulator/computeCircuitNets (tools.js), e a interface em
 * hud.js (_createPerfProfilerPanel) + settings.js (appSettings.enablePerfProfiler).
 *
 * Design pensado para custar QUASE ZERO quando desligado (um único "if
 * (!this.enabled) return" logo no início de begin()/end() — nenhuma
 * alocação, nenhuma chamada a performance.now()) — importante porque este
 * arquivo é carregado bem antes de appSettings existir (main.js só cria
 * appSettings depois), então o profiler não pode depender de mais nada
 * além de si mesmo para decidir se está ligado.
 *
 * Uso típico (em qualquer arquivo, em qualquer ordem de carregamento — só
 * precisa rodar DEPOIS de engine.js, que é sempre o primeiro <script> da
 * página):
 *   PerfProfiler.begin('nome do trecho');
 *   ... código a medir ...
 *   PerfProfiler.end();
 * ("begin"/"end" empilham — pode aninhar um "begin" dentro de outro
 * "begin" ainda aberto; cada um mede só o seu próprio trecho, então o
 * tempo de um "pai" no ranking já inclui o tempo dos "filhos" aninhados
 * dentro dele, exatamente como o autor do código esperaria ao ler o nome).
 */
const PerfProfiler = {
  enabled: false,
  // Pilha de medições abertas (begin sem end correspondente ainda) — cada
  // item: { label, start }. Uma pilha (não um único par label/start) para
  // permitir aninhar begin()/end() sem que o de dentro atropele o de fora.
  _stack: [],
  // Acumulado do quadro ATUAL (zerado a cada _endFrame) — label -> { ms, calls }.
  _current: new Map(),
  // Total acumulado desde o último reset() — label -> { totalMs, frames, calls }.
  _totals: new Map(),
  // Histórico (últimos HISTORY_LEN quadros) de ms gastos por quadro, por
  // label — usado para o minigráfico (sparkline) no painel de depuração.
  _history: new Map(),
  HISTORY_LEN: 90,

  begin(label) {
    if (!this.enabled) return;
    this._stack.push({ label, start: performance.now() });
  },

  end() {
    if (!this.enabled) {
      // Mesmo desligado, esvazia qualquer resíduo da pilha (ex.: profiler
      // desligado NO MEIO de um trecho já iniciado) — evita que um "end()"
      // órfão feche a medição errada quando o profiler for ligado de novo.
      if (this._stack.length) this._stack.pop();
      return;
    }
    const entry = this._stack.pop();
    if (!entry) return;
    const elapsed = performance.now() - entry.start;
    let cur = this._current.get(entry.label);
    if (!cur) { cur = { ms: 0, calls: 0 }; this._current.set(entry.label, cur); }
    cur.ms += elapsed;
    cur.calls += 1;
  },

  /** Mede uma função de uma vez só (conveniência) — devolve o valor de "fn". */
  measure(label, fn) {
    if (!this.enabled) return fn();
    this.begin(label);
    try {
      return fn();
    } finally {
      this.end();
    }
  },

  /**
   * Chamado UMA VEZ por quadro, no fim de Engine._tick (depois de _update +
   * _render): fecha a contabilidade do quadro atual, empilha no histórico
   * (para o minigráfico) e soma no total geral. Labels que existiam antes
   * mas não apareceram NESTE quadro (ex.: uma otimização que pulou aquele
   * trecho de propósito) recebem um "0" no histórico deste quadro, para o
   * minigráfico não distorcer a escala de tempo.
   */
  _endFrame() {
    if (!this.enabled) { this._current.clear(); return; }
    for (const [label, cur] of this._current) {
      let totals = this._totals.get(label);
      if (!totals) { totals = { totalMs: 0, frames: 0, calls: 0 }; this._totals.set(label, totals); }
      totals.totalMs += cur.ms;
      totals.frames += 1;
      totals.calls += cur.calls;
      let hist = this._history.get(label);
      if (!hist) { hist = []; this._history.set(label, hist); }
      hist.push(cur.ms);
      if (hist.length > this.HISTORY_LEN) hist.shift();
    }
    for (const [label, hist] of this._history) {
      if (!this._current.has(label)) {
        hist.push(0);
        if (hist.length > this.HISTORY_LEN) hist.shift();
      }
    }
    this._current.clear();
  },

  /** Zera todo o histórico acumulado (chamado ao ligar o profiler, ou pelo botão "Zerar" do painel). */
  reset() {
    this._totals.clear();
    this._history.clear();
    this._current.clear();
    this._stack.length = 0;
  },

  /**
   * Ranking (mais caro primeiro, por tempo TOTAL acumulado) — cada item:
   * { label, totalMs, frames, calls, avgMsPerFrame, history }. Usado tanto
   * pelas linhas de texto quanto pelo minigráfico do painel de depuração
   * (ver hud.js).
   */
  ranking() {
    return Array.from(this._totals.entries())
      .map(([label, t]) => ({
        label,
        totalMs: t.totalMs,
        frames: t.frames,
        calls: t.calls,
        avgMsPerFrame: t.frames ? t.totalMs / t.frames : 0,
        history: this._history.get(label) || [],
      }))
      .sort((a, b) => b.totalMs - a.totalMs);
  },
};

// Ver Engine.requestRender()/"_renderGraceMs" — quanto tempo (ms) o motor
// continua desenhando de verdade após a última entrada real, com
// "enableRenderOnDemand" ativo (settings.js). Uma folga pequena (não zero)
// dá espaço para efeitos que terminam um instante depois do evento em si
// (ex.: soltar o botão do mouse, fechar um diálogo) sem cortar o desenho no
// meio.
const RENDER_ON_DEMAND_GRACE_MS = 250;

/** Cor de fundo da grade — a mesma do CSS (body, .pp-canvas, .cse-canvas em style.css). */
const CANVAS_BACKGROUND = '#1e1e1e';

class Camera {
  constructor() {
    this.x = 0;       // offset de translação (pan), em pixels de tela
    this.y = 0;
    this.scale = 1;    // fator de zoom
    this.minScale = 0.1;
    this.maxScale = 10;
  }

  pan(dx, dy) {
    this.x += dx;
    this.y += dy;
  }

  /** Aplica zoom mantendo fixo o ponto de tela (screenX, screenY). */
  zoomAt(screenX, screenY, factor) {
    const newScale = Math.min(this.maxScale, Math.max(this.minScale, this.scale * factor));
    this.x = screenX - (screenX - this.x) * (newScale / this.scale);
    this.y = screenY - (screenY - this.y) * (newScale / this.scale);
    this.scale = newScale;
  }
}

class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    // "Desabilitar transparência do canvas" (ver appSettings.disableCanvasAlpha,
    // settings.js) — só pode ser decidido AQUI, na primeira (e única) vez que
    // o canvas é criado: getContext('2d', opts) ignora "opts" em qualquer
    // chamada seguinte para o MESMO canvas, então não dá pra ligar/desligar
    // isso depois em tempo real como a maioria das outras opções de
    // desempenho — só surte efeito no próximo carregamento da página (ver
    // tooltip da opção). "appSettings" já existe neste ponto (main.js cria
    // "appSettings" ANTES de "new Engine(canvas)" de propósito, ver
    // comentário lá) — mas o presenter.js também cria uma grade isolada com
    // "new Engine(canvas)" própria (a apresentação), então este mesmo
    // "typeof" protege os dois casos igualmente.
    const alphaOpts = (typeof appSettings !== 'undefined' && appSettings.disableCanvasAlpha) ? { alpha: false } : undefined;
    this.ctx = canvas.getContext('2d', alphaOpts);
    this._opaco = !!alphaOpts; // sem transparência, o fundo tem de ser pintado (ver _limparTela)

    // "Buffer secundário do hover" (appSettings.enableHoverLayer, settings.js
    // — mutuamente exclusivo com o gatilho combinado "hover mudou de alvo",
    // pedido do usuário): NÃO é mais um segundo canvas empilhado (abordagem
    // anterior — tinha um bug real e custava memória de vídeo extra,
    // principalmente em celular). Agora é a técnica sugerida pelo usuário:
    // "recortar a área do canvas afetada, guardar uma cópia, aplicar o
    // contorno, e ao sair da região sobrescrever com a cópia" — ver
    // HoverHighlighter.applyPatch()/_screenRectFor (tools.js). Desenha
    // direto no canvas PRINCIPAL, sem canvas extra nenhum. Detectado
    // dispositivo móvel (ver isMobileDevice(), settings.js): fica sempre
    // desligado nesse caso, mesmo que o valor salvo seja "ligado" — hover
    // não existe de verdade em tela touch, só custaria memória à toa.
    this._hoverPatchMode = typeof appSettings !== 'undefined' && !!appSettings.enableHoverLayer
      && !(typeof isMobileDevice === 'function' && isMobileDevice());
    this.camera = new Camera();
    this.objects = [];

    // Posição do mouse na tela (pixels), atualizada continuamente.
    this.mouse = { x: 0, y: 0 };

    // true enquanto QUALQUER botão do mouse estiver pressionado (ver
    // _setupInput, mousedown/mouseup) — usado pelo destaque de "hover"
    // (ver HoverHighlighter, tools.js): só deve aparecer com o botão
    // solto, "sem clicar" (pedido do usuário) — arrastando algo (pan,
    // mover componente, desenhar fio, etc.) não deve mostrar o tracejado
    // de hover por cima.
    this._pointerButtonDown = false;

    // true assim que o mouse se move de verdade ao menos uma vez (ver
    // _setupInput/mousemove, abaixo) — evita o destaque de "hover" aparecer
    // em cima de (0, 0) antes do cursor sequer ter entrado na janela.
    this._mouseMoved = false;

    // FPS suavizado, recalculado a cada quadro.
    this.fps = 0;
    this._fpsSmoothing = 0.9;

    // Ferramenta ativa (ex.: "adicionar retângulo"). null = nenhuma.
    this.activeTool = null;

    // Destaque de "hover" (ver HoverHighlighter, tools.js/main.js): NÃO é
    // mais um objeto normal dentro de "this.objects" de propósito — um
    // componente/fio colocado DEPOIS (ex.: sessão restaurada, colar, novo
    // componente) sempre entra no FIM do array (ver "add", abaixo), o que
    // faria o destaque (se estivesse no array desde o início) desenhar por
    // BAIXO de qualquer coisa colocada depois dele. Chamado à parte, sempre
    // por ÚLTIMO em _render (mesmo tratamento dado a activeTool.renderGhost,
    // mais abaixo), garante que o tracejado sempre aparece por CIMA de tudo.
    this.hoverHighlighter = null;

    // Modo "simulação" (botão "Ativar animação" na barra lateral): quando
    // ligado, a CircuitSimulator recalcula as redes elétricas a cada quadro.
    // Enquanto ligado, um clique numa "chave" (ou outro componente
    // interativo) é tratado por onSimulationClick ANTES da ferramenta ativa
    // — ver _setupInput. onSimulationClick(worldPos) deve devolver true se
    // tratou o clique (nesse caso a ferramenta ativa não recebe onClick).
    this.simulationActive = false;
    // "Renderização sob demanda" (appSettings.enableRenderOnDemand, ver
    // settings.js e requestRender(), abaixo) — inspirado num exemplo enviado
    // pelo usuário (canvas-wheel.html): "quadros por segundo" do navegador
    // (o requestAnimationFrame em si, quase de graça) é uma coisa; REDESENHAR
    // o canvas de verdade (o trabalho caro) é outra bem diferente. Com esta
    // opção ativa, _render() só roda de fato enquanto "_renderGraceMs" > 0 —
    // reabastecido por requestRender() a cada entrada de mouse/teclado real
    // e, continuamente, enquanto a simulação estiver ativa (ver _tick,
    // abaixo) — e não a cada quadro incondicionalmente, mesmo com a grade
    // parada e nada acontecendo. Desligada por padrão: exige que toda
    // mudança visual relevante passe por requestRender() em algum ponto, e
    // recursos assíncronos (diálogos, desfazer, etc.) que mudem a grade sem
    // um evento de mouse/teclado direto podem não redesenhar até o próximo
    // evento — por isso fica como opção avançada, não comportamento padrão.
    this._renderGraceMs = 0;
    this.onSimulationClick = null;

    // Botão direito: o menu do navegador é suprimido (ver _setupInput,
    // "contextmenu") e, no lugar, quem estiver escutando (main.js) monta o
    // menu PRÓPRIO do projeto — atribua uma função aqui: (worldPos, e) => void.
    this.onContextMenu = null;

    // Clique do meio do mouse SEM prévia de colocação pra girar (ver
    // _setupInput/mousedown, abaixo): quem estiver escutando (main.js) pode
    // girar 90° o componente já colocado e SELECIONADO no momento, devolvendo
    // true nesse caso (o gesto vira rotação, não pan); devolver false/null
    // (ou deixar esta função como está, null) cai no pan puro de sempre.
    this.onMiddleClickRotateSelected = null;

    // Sincronização global da tensão de saída das portas lógicas (E/OU/NÃO
    // — ver openComponentInstanceDialog/CircuitSimulator em tools.js): não é
    // por instância, e sim do PROJETO inteiro. Quando "enabled" está ligado,
    // toda porta lógica já colocada (e qualquer uma colocada DEPOIS) segue
    // automaticamente "mode"/"voltage" daqui, sem precisar marcar o checkbox
    // de novo em cada uma. Persistido no arquivo de sessão (ver session.js/
    // main.js), para sobreviver a salvar/reabrir e a um Ctrl+Z/Ctrl+Shift+Z.
    this.gateVoltageSync = { enabled: false, mode: 'fixed', voltage: 5 };

    // true enquanto esta instância estiver "suspensa" — ver suspend()/
    // resume(), abaixo (usado pelo segundo editor de "Montar componente",
    // composite-component.js): os eventos de mouse/teclado dos métodos
    // window.addEventListener (mousemove/mouseup/keydown, ver _setupInput)
    // ficam no WINDOW inteiro, não só no canvas desta instância — então,
    // com uma grade ANINHADA aberta por cima (outro Engine, outro canvas),
    // mexer ali dentro chegaria também a esta instância de fora ao mesmo
    // tempo, sem essa trava.
    this._suspended = false;

    this.running = false;
    this._lastTime = 0;
    this._tick = this._tick.bind(this);

    // Cache da camada estática (ver appSettings.enableStaticLayerCache,
    // settings.js, e isStaticLayerCandidate/invalidateStaticLayer, abaixo):
    // um canvas fora da tela (offscreen) onde só os objetos puramente
    // decorativos (kinds "text-label"/"arrow-shape"/"rect-shape"/
    // "ellipse-shape"/"bezier-line" — nunca mudam de aparência por causa da
    // simulação) são desenhados uma vez, reaproveitados quadro a quadro via
    // um simples drawImage em vez de chamar .render() de novo em cada um.
    // "_staticLayerDirty" força reconstruir na próxima vez que _render()
    // rodar; "_staticLayerCamKey"/"_staticLayerObjectCount" detectam sozinhos
    // (sem precisar de um "invalidate" em cada lugar que mexe na câmera ou
    // adiciona/remove objeto) qualquer mudança que invalide o cache.
    this._staticLayerCanvas = document.createElement('canvas');
    // Mesmo "alpha: false" do canvas principal, acima, e pelo mesmo motivo
    // — este canvas OFFSCREEN é só copiado (drawImage) por cima do
    // principal a cada quadro (ver _render), nunca precisa de canal alfa.
    this._staticLayerCtx = this._staticLayerCanvas.getContext('2d', alphaOpts);
    this._staticLayerDirty = true;
    this._staticLayerCamKey = null;
    this._staticLayerObjectCount = -1;

    // "Simulação: atualização sob demanda" (appSettings.simulationOnDemand,
    // settings.js) — ver CircuitSimulator.update, tools.js: começa "sujo"
    // (precisa rodar pelo menos uma vez ao carregar), e é marcado de novo a
    // cada ação que pode mudar o estado elétrico (ver recordUndoSnapshot,
    // main.js — único lugar central por onde passa qualquer uma delas).
    this._simDirty = true;

    this._setupCanvasResize();
    this._setupInput();
  }

  /**
   * Força reconstruir a camada estática (ver comentário no construtor,
   * acima) no próximo quadro — chamar sempre que algo que pode estar
   * DENTRO dela mudar de posição/conteúdo sem mudar a QUANTIDADE de objetos
   * nem a câmera (os dois únicos casos já detectados sozinhos em _render).
   * Hoje chamado a partir de recordUndoSnapshot (main.js) — como toda
   * operação que move/edita algo já passa por ali antes de mexer na cena,
   * é um único lugar central em vez de espalhar chamadas por cada
   * ferramenta/diálogo que edita um objeto.
   */
  invalidateStaticLayer() {
    this._staticLayerDirty = true;
    if (this._desenho2d) this._desenho2d.invalidar(); // algo pode ter mudado de lugar, ou um modelo pode ter sido editado
    // "Buffer de canvas por nível de zoom" (ver _renderViaZoomBuffer/
    // _captureZoomBuffer, mais abaixo) — mesmo raciocínio: qualquer edição/
    // adição/remoção já passa por aqui (recordUndoSnapshot, main.js) antes
    // de mexer na cena, então este é o lugar central certo para avisar que o
    // retrato salvo ficou desatualizado (câmera parada/zoom igual não seria
    // detectado sozinho, diferente de mudar a câmera).
    if (this._zoomBuffer) this._zoomBuffer.valid = false;
  }

  /**
   * Converte um ponto de tela (pixels CSS, ex.: e.clientX/clientY) para
   * coordenadas do mundo. "_resolutionScale" (ver appSettings.renderResolutionScale,
   * settings.js/_setupCanvasResize, abaixo): quando a resolução interna do
   * canvas é menor que o tamanho exibido em CSS (ex.: 0.5 = desenha a metade
   * dos pixels, o navegador estica o resto visualmente), os cliques/eventos
   * do mouse continuam chegando em coordenadas CSS (tamanho de tela
   * "normal") — precisam ser convertidos para o espaço de pixels de
   * VERDADE do canvas (onde camera.x/y/scale já operam) antes de aplicar a
   * conta de sempre. Com escala 1 (padrão), isso não muda nada (multiplica
   * por 1).
   */
  screenToWorld(screenX, screenY) {
    const scale = this._resolutionScale || 1;
    return {
      x: (screenX * scale - this.camera.x) / this.camera.scale,
      y: (screenY * scale - this.camera.y) / this.camera.scale,
    };
  }

  add(object) {
    this.objects.push(object);
    return object;
  }

  /**
   * Suspende/retoma esta instância (ver "_suspended", acima) — chamado ao
   * abrir/fechar uma grade ANINHADA por cima (segundo editor de "Montar
   * componente", ver composite-component.js): enquanto suspensa, esta
   * instância ignora completamente mouse/teclado (continua desenhando
   * quadro a quadro — o "running" do loop de animação não muda — só não
   * reage mais a entrada nenhuma, exatamente como se o usuário tivesse
   * saído da aba).
   */
  suspend() {
    this._suspended = true;
  }

  resume() {
    this._suspended = false;
  }

  /** Ativa uma ferramenta (ou desativa, passando null). */
  setActiveTool(tool) {
    if (this.activeTool && typeof this.activeTool.onDeactivate === 'function') {
      this.activeTool.onDeactivate(this);
    }
    this.activeTool = tool;
    if (this.activeTool && typeof this.activeTool.onActivate === 'function') {
      this.activeTool.onActivate(this);
    }
    // Troca de ferramenta pode mudar o cursor (ex.: "Selecionar" usa a seta
    // padrão) mesmo sem o mouse se mexer — atualiza na hora.
    if (typeof this._updateCursor === 'function') this._updateCursor();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._lastTime = performance.now();
    requestAnimationFrame(this._tick);
  }

  stop() {
    this.running = false;
  }

  /**
   * Pede um redesenho (ver "_renderGraceMs"/"enableRenderOnDemand", acima) —
   * chamado por qualquer entrada real (mouse/teclado/roda/redimensionar) em
   * _setupInput/_setupCanvasResize, cada uma passando seu próprio "trigger"
   * (ex.: 'mousemove', 'wheel', 'simulationActive' — ver
   * appSettings.renderOnDemandTriggers, settings.js). Sem efeito quando a
   * opção geral está desligada (_render() sempre roda todo quadro nesse
   * caso, comportamento de sempre) OU quando esse gatilho específico foi
   * desligado individualmente (pedido do usuário: poder ligar/desligar cada
   * um separadamente, não só o interruptor geral).
   */
  requestRender(trigger) {
    if (trigger && typeof appSettings !== 'undefined' && appSettings.renderOnDemandTriggers
      && appSettings.renderOnDemandTriggers[trigger] === false) {
      return;
    }
    this._renderGraceMs = RENDER_ON_DEMAND_GRACE_MS;
  }

  /**
   * Redesenho OBRIGATÓRIO, sem passar pelos gatilhos configuráveis do
   * "redesenhar sob demanda" (task #461). Existe para as mudanças que o
   * usuário provoca e espera ver na hora, mas que não são um gatilho
   * desligável: apertar/soltar CTRL, ALT ou SHIFT muda o que está destacado
   * na tela, e desligar o gatilho "keydown" nas Configurações não deveria
   * congelar esse retorno visual. Também descarta o recorte guardado pelo
   * "buffer secundário do hover" — senão o destaque antigo seria recolado
   * por cima do novo, que era exatamente o motivo de o ALT só surtir efeito
   * na primeira vez.
   */
  forceRender() {
    if (this.hoverHighlighter) this.hoverHighlighter._patch = null;
    this._renderGraceMs = RENDER_ON_DEMAND_GRACE_MS;
  }

  _tick(now) {
    if (!this.running) return;

    const dt = (now - this._lastTime) / 1000; // segundos
    this._lastTime = now;

    if (dt > 0) {
      const instantFps = 1 / dt;
      this.fps = this.fps === 0
        ? instantFps
        : this.fps * this._fpsSmoothing + instantFps * (1 - this._fpsSmoothing);
    }

    PerfProfiler.begin('Engine._update (total)');
    this._update(dt);
    PerfProfiler.end();
    // v0.192: instrumentos de medida (voltímetro, amperímetro, osciloscópio —
    // ver js/componentes/instrumentos.js) leem o que a simulação acabou de calcular.
    if (typeof instrumentosAtualizar === 'function') instrumentosAtualizar(this, dt);

    const renderOnDemand = typeof appSettings !== 'undefined' && appSettings.enableRenderOnDemand;
    // Com a simulação ativa, o desenho acompanha o que ela muda (haste andando,
    // lâmpada acendendo, fio energizando) sem precisar de mouse/teclado.
    // v0.195: só quando ela mudou MESMO alguma coisa de aparência — antes
    // redesenhava a 60 quadros por segundo com o circuito parado.
    if (renderOnDemand && this._simulacaoMudouATela()) this.requestRender('simulationActive');
    // v0.191: com o 3D/Placa em WebGL cobrindo a tela inteira (ver
    // js/visualizacao/view3d-three.js), a grade 2D não é vista por ninguém —
    // desenhá-la a cada quadro só dobraria o trabalho. A SIMULAÇÃO (_update,
    // acima) continua rodando normalmente; só o desenho 2D é pulado.
    const coveredBy3d = typeof window !== 'undefined' && window._v3dCobrindo === true;
    // Projeto pesado (centenas de componentes): liga sozinho, uma vez, as
    // otimizações que não mudam o visual (ver js/nucleo/auto-desempenho.js).
    if (typeof autoHeavyProjectCheck === 'function') autoHeavyProjectCheck(this);
    const shouldRender = !coveredBy3d && (!renderOnDemand || this._renderGraceMs > 0);
    if (shouldRender) {
      PerfProfiler.begin('Engine._render (total)');
      this._render();
      PerfProfiler.end();
    }
    if (renderOnDemand) this._renderGraceMs -= dt * 1000;

    // Fecha a contabilidade deste quadro (ver PerfProfiler._endFrame,
    // acima) — sempre a ÚLTIMA coisa do quadro, depois de todo begin()/end()
    // que possa ter acontecido dentro de _update/_render.
    PerfProfiler._endFrame();

    requestAnimationFrame(this._tick);
  }

  /** true se a simulação (ou uma animação por quadros-chave) mudou alguma coisa visível desde o último quadro. */
  _simulacaoMudouATela() {
    const visual = this._motorCircuito ? this._motorCircuito.visual : null;
    const mudou = this._animacaoAndou === true || (visual !== null && (visual.tudo || visual.comps.size > 0 || visual.redes.size > 0));
    this._animacaoAndou = false;
    if (mudou && visual) { // guarda O QUE mudou para o desenho repintar só isso (ver Desenho2D._repintar)
      const m = this._mudancas || (this._mudancas = { tudo: true, comps: new Set(), redes: new Set() });
      if (visual.tudo) m.tudo = true;
      for (const o of visual.comps) m.comps.add(o);
      for (const n of visual.redes) m.redes.add(n);
      visual.tudo = false; visual.comps.clear(); visual.redes.clear();
    }
    return mudou;
  }

  _update(dt) {
    // Agrupado por CONSTRUCTOR (não por instância — 1500 relés viram uma
    // única linha "update: RelayGridObject" no ranking, não 1500 linhas)
    // — exatamente o nível de detalhe pedido pelo usuário ("qual função
    // está consumindo mais recursos"), sem afogar o painel com uma linha
    // por peça.
    // v0.195: fio, nó e componente sem animação por quadros-chave não têm nada
    // para atualizar (o estado deles vem do motor de simulação) — chamar um
    // update() vazio em cada um custava ~3 ms por quadro com 18 mil objetos.
    // A lista dos que têm só é refeita quando a grade muda.
    const versao = window._topologyEditVersion || 0; let vivos = this._comUpdate;
    if (!vivos || vivos.ref !== this.objects || vivos.n !== this.objects.length || vivos.versao !== versao) {
      vivos = this._comUpdate = { ref: this.objects, n: this.objects.length, versao, lista: this.objects.filter((o) => typeof o.update === 'function'
        && !(o instanceof WireObject || o instanceof GridNode || (o instanceof CustomComponentObject && !definitionIsAnimated(o.definition)))) };
    }
    for (const obj of vivos.lista) {
      if (typeof obj.update === 'function') {
        PerfProfiler.begin(`update: ${obj.constructor.name}`);
        obj.update(dt, this);
        PerfProfiler.end();
      }
    }
  }

  /**
   * Retângulo (em coordenadas do MUNDO) atualmente visível pela câmera, com
   * uma folga (margin) extra — usada pelo corte por visibilidade (ver
   * appSettings.enableViewportCulling, settings.js): um componente cujo
   * desenho não encosta nesse retângulo é totalmente invisível na tela
   * agora, então não precisa ser desenhado. A folga cobre coisas que
   * "vazam" um pouco além da caixa delimitadora do componente (rótulo de
   * nome, brilho do LED, tensão do terminal), evitando um "pop" visual bem
   * na borda da tela.
   */
  _computeVisibleWorldRect(marginPx = 120) {
    // "Desconsiderar margem de corte" (appSettings.ignoreCullingMargin,
    // settings.js) — zera a folga de segurança (o "marginPx" default de
    // 120px), fazendo o corte acontecer bem em cima do limite visível de
    // verdade. Ganha um pouco de desempenho (menos componentes "quase fora"
    // continuam sendo desenhados) ao custo de arriscar um "pop" visual
    // (rótulo/brilho/curva que passa um pouco da caixa) bem na borda.
    if (typeof appSettings !== 'undefined' && appSettings.ignoreCullingMargin) {
      marginPx = 0;
    }
    // IMPORTANTE: "this.canvas.width/height" já são pixels REAIS do backing
    // store (o valor JÁ reduzido por "renderResolutionScale" < 1 — ver
    // _setupCanvasResize), não pixels CSS de tela. "screenToWorld" espera
    // justamente o contrário: coordenadas CSS (ex.: e.clientX de um evento
    // de mouse de verdade), e por isso multiplica por "_resolutionScale"
    // ANTES de aplicar a câmera, convertendo CSS -> pixel real. Passar
    // "canvas.width" (já em pixel real) por ali aplicava essa conversão
    // DUAS vezes — com escala 0.5, por exemplo, o retângulo visível
    // calculado ficava com metade da largura/altura reais, cortando
    // (culling) componentes que ainda estavam bem dentro da tela (bug
    // relatado pelo usuário). Aqui a conta é feita DIRETO em pixel real
    // (sem multiplicar por "_resolutionScale" de novo).
    const scale = this.camera.scale || 1;
    const topLeft = {
      x: (-marginPx - this.camera.x) / scale,
      y: (-marginPx - this.camera.y) / scale,
    };
    const bottomRight = {
      x: (this.canvas.width + marginPx - this.camera.x) / scale,
      y: (this.canvas.height + marginPx - this.camera.y) / scale,
    };
    // "Reduzir alocações de memória por quadro" (appSettings.reduceAllocations,
    // settings.js): chamado várias vezes por quadro (culling do loop
    // principal + índice espacial) — com a opção ligada, reaproveita SEMPRE
    // o mesmo objeto (só troca os 4 números), em vez de criar um objeto
    // `{ left, top, right, bottom }` novo a cada chamada. Ninguém guarda uma
    // referência a este objeto entre quadros (todo mundo só lê os campos na
    // hora), então reaproveitar é seguro.
    if (typeof appSettings !== 'undefined' && appSettings.reduceAllocations) {
      if (!this._visibleRectScratch) this._visibleRectScratch = { left: 0, top: 0, right: 0, bottom: 0 };
      const r = this._visibleRectScratch;
      r.left = topLeft.x; r.top = topLeft.y; r.right = bottomRight.x; r.bottom = bottomRight.y;
      return r;
    }
    return { left: topLeft.x, top: topLeft.y, right: bottomRight.x, bottom: bottomRight.y };
  }

  /**
   * "Buffer de canvas por nível de zoom, com margem" (appSettings.enableZoomTiledBuffer,
   * settings.js — pedido do usuário): reconstrói um retrato (canvas
   * offscreen) da área visível + uma margem generosa, UMA VEZ por nível de
   * zoom (ou sempre que o pan sair da margem coberta, ou algo na cena
   * mudar — ver invalidateStaticLayer, acima), e nos quadros seguintes só
   * faz um fillRect preto (fundo sempre preto, pedido explícito) + UM
   * drawImage deslocado — em vez de redesenhar cada componente/fio de novo
   * a cada tick de pan. DESLIGADO por padrão, e só entra em ação enquanto
   * "Ativar animação" (engine.simulationActive) estiver desligado — ver
   * comentário abaixo do porquê. Retorna true quando já cuidou do quadro
   * inteiro sozinho (chamador deve pular o resto de _render()).
   */
  _renderViaZoomBuffer() {
    // ATENÇÃO/limitação conhecida: enquanto a simulação está ATIVA (relé em
    // trânsito, lâmpada/LED podendo mudar, destaque de fio energizado), o
    // retrato ficaria "congelado" no exato instante em que foi capturado —
    // por isso esta otimização só se aplica com engine.simulationActive
    // desligado (o caso de uso real: arrastar a câmera por uma grade GRANDE
    // e parada, ex.: 1500+ relés, sem nenhuma animação rodando).
    if (this.simulationActive) return false;
    if (this._capturingZoomBuffer) return false; // ver _captureZoomBuffer, abaixo

    const marginPx = (typeof appSettings !== 'undefined' && typeof appSettings.zoomBufferMarginPx === 'number' && appSettings.zoomBufferMarginPx > 0)
      ? appSettings.zoomBufferMarginPx
      : 400;
    const r = this._computeVisibleWorldRect(marginPx);
    const scale = this.camera.scale;
    const buf = this._zoomBuffer;
    const covers = buf && buf.valid && buf.scale === scale && buf.rect
      && r.left >= buf.rect.left && r.right <= buf.rect.right
      && r.top >= buf.rect.top && r.bottom <= buf.rect.bottom;
    if (!covers) {
      // Copia os 4 números ANTES de recapturar (o objeto de "r" pode ser
      // reaproveitado entre chamadas — ver appSettings.reduceAllocations,
      // _computeVisibleWorldRect acima).
      this._captureZoomBuffer({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }, scale);
    }

    const { ctx, canvas } = this;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const bx = this._zoomBuffer.rect.left * scale + this.camera.x;
    const by = this._zoomBuffer.rect.top * scale + this.camera.y;
    ctx.drawImage(this._zoomBuffer.canvas, bx, by);

    // Destaque de hover em modo "recorte" (ver _hoverPatchMode/comentário no
    // construtor): precisa ser reaplicado depois de QUALQUER redesenho
    // completo, mesmo este caminho rápido (senão sumiria assim que o pan
    // saísse da margem coberta e recapturasse o buffer).
    if (this._hoverPatchMode && this.hoverHighlighter) {
      this.hoverHighlighter.reapplyAfterRender(this);
    }
    return true;
  }

  /**
   * Preenche (ou refaz) o retrato offscreen usado por _renderViaZoomBuffer,
   * acima: troca temporariamente ctx/canvas/camera desta MESMA instância por
   * um canvas offscreen do tamanho exato de "rect" (na escala "scale") e uma
   * câmera "falsa" que desloca "rect.left/top" para a origem, chama
   * _render() normalmente (reaproveitando TODA a lógica de desenho de
   * sempre, sem duplicar nada) — "_capturingZoomBuffer" faz esse _render()
   * recursivo pular a checagem do buffer (senão entraria em loop infinito)
   * — e por fim restaura tudo, guardando o retrato pronto em "_zoomBuffer".
   */
  _captureZoomBuffer(rect, scale) {
    const width = Math.max(1, Math.ceil((rect.right - rect.left) * scale));
    const height = Math.max(1, Math.ceil((rect.bottom - rect.top) * scale));
    if (!this._zoomBuffer) this._zoomBuffer = {};
    const buf = this._zoomBuffer;
    if (!buf.canvas) buf.canvas = document.createElement('canvas');
    buf.canvas.width = width;
    buf.canvas.height = height;
    if (!buf.ctx || buf.ctx.canvas !== buf.canvas) buf.ctx = buf.canvas.getContext('2d', { alpha: false });

    const realCtx = this.ctx;
    const realCanvas = this.canvas;
    const realCamera = this.camera;
    this.ctx = buf.ctx;
    this.canvas = buf.canvas;
    // Câmera "falsa", só para esta captura: desloca "rect.left/top" (mundo)
    // para a origem do canvas offscreen. Sem pan()/zoomAt() de verdade (não
    // deveriam ser chamados durante uma captura síncrona), mas mantidos como
    // no-op por segurança, caso algum código de desenho chame por engano.
    this.camera = { x: -rect.left * scale, y: -rect.top * scale, scale, pan() {}, zoomAt() {} };
    this._capturingZoomBuffer = true;
    try {
      this._render();
    } finally {
      this._capturingZoomBuffer = false;
      this.ctx = realCtx;
      this.canvas = realCanvas;
      this.camera = realCamera;
    }
    buf.rect = rect;
    buf.scale = scale;
    buf.valid = true;
    window._zoomBufferRebuilds = (window._zoomBufferRebuilds || 0) + 1;
  }

  _render() {
    // "Buffer de canvas por nível de zoom" (ver _renderViaZoomBuffer, acima)
    // — tentado ANTES de qualquer outra coisa: se ele cuidar do quadro
    // sozinho, pula o resto desta função inteira. Envolto em try/catch e
    // autodesligável: um erro inesperado aqui NUNCA deve travar o desenho
    // normal (ver isolamento pedido pelo usuário) — desliga a opção sozinho
    // e cai no caminho de sempre a partir do próximo quadro.
    if (typeof appSettings !== 'undefined' && appSettings.enableZoomTiledBuffer) {
      try {
        if (this._renderViaZoomBuffer()) return;
      } catch (err) {
        appSettings.enableZoomTiledBuffer = false;
        if (typeof notificationCenter !== 'undefined' && notificationCenter) {
          notificationCenter.notify('"Buffer de canvas por zoom" desligado automaticamente (erro inesperado) — desenho normal em uso a partir de agora.');
        }
      }
    }

    const { ctx, canvas } = this;
    // Contador de quadros — usado só como "carimbo" de cache por alguns
    // objetos (ex.: WireObject/computeWireDirectionHints em tools.js), para
    // recalcular algo pesado no máximo uma vez por quadro em vez de uma vez
    // por FIO desenhado.
    this._frameCounter = (this._frameCounter || 0) + 1;

    // Antialiasing (ver appSettings.disableAntialiasing, settings.js):
    // redefinido a cada quadro porque redimensionar o canvas (ver
    // _setupCanvasResize) reseta esse estado do contexto sozinho — é um
    // simples booleano, custo desprezível checar de novo todo quadro.
    ctx.imageSmoothingEnabled = !(typeof appSettings !== 'undefined' && appSettings.disableAntialiasing);

    // "Só preto e branco" (appSettings.monochromeRendering, settings.js):
    // NÃO aplica mais um filtro CSS no CANVAS INTEIRO aqui (jeito antigo,
    // "canvas.style.filter = 'grayscale(1)'") — investigado a pedido do
    // usuário depois dele relatar uma queda de uns 30 FPS ao ligar esta
    // opção, MESMO com a grade de simulação vazia (nenhum componente
    // desenhado). Esse sintoma ("mesmo vazio") é exatamente a marca de um
    // filtro CSS num elemento: o navegador reprocessa o filtro a cada
    // quadro (repintura) proporcionalmente ao TAMANHO em pixels do
    // elemento filtrado, não à quantidade de coisa desenhada dentro dele —
    // um <canvas> em tela cheia sob "grayscale(1)" custa caro em toda
    // repintura mesmo com o conteúdo inteiro em branco, e em muitos
    // navegadores/GPUs esse filtro força um caminho de composição adicional
    // (às vezes por software) que não existe sem ele. Era um instrumento
    // "fácil" (cobria até componentes com script customizado sem nenhum
    // tratamento especial), mas o preço era alto demais e constante,
    // independente da cena.
    //
    // A implementação de verdade (o que o usuário descreveu: uma ÚNICA
    // atribuição de cor reaproveitada, em vez de trocar fillStyle/
    // strokeStyle/etc. a cada elemento) já existia parcialmente em
    // drawComponentShape (tools.js) — cada retângulo/reta/elipse/terminal
    // do desenho PADRÃO (sem script) já usa "boxColor"/"contactColor"/
    // "terminalColor", um par de cores monocromáticas fixas por quadro
    // (nenhum ctx.filter, nenhum custo por elemento além da própria
    // atribuição de estilo que já aconteceria de qualquer forma — o canvas
    // não cobra nada extra por reaproveitar o MESMO valor de fillStyle/
    // strokeStyle entre chamadas). O ÚNICO caso que de fato precisa de
    // "ctx.filter" é um componente com SCRIPT de desenho customizado (LED/
    // relé/lâmpada/portas lógicas — ver drawComponentCustomScript, tools.js)
    // porque o script escolhe suas próprias cores em JS arbitrário — ali,
    // "ctx.filter='grayscale(1)'" agora é aplicado só ENQUANTO esse
    // componente específico desenha (dentro do save/restore dele), nunca
    // globalmente: custo proporcional ao número de componentes DE SCRIPT
    // na tela neste quadro, não ao tamanho do canvas — zero componentes de
    // script visíveis (ex.: grade vazia) custa zero, resolvendo o sintoma
    // relatado.
    if (this._monochromeApplied) {
      canvas.style.filter = '';
      this._monochromeApplied = false;
    }

    // v0.195: "Desenho rápido" (ver desenho-2d.js; ele mesmo apaga a tela quando
    // precisa). Se algo ali falhar, avisa uma vez e volta para o caminho antigo,
    // objeto por objeto.
    let pronto = false;
    if (typeof Desenho2D === 'function' && !(typeof appSettings !== 'undefined' && appSettings.enableFastRender === false)) {
      try {
        if (!this._desenho2d) this._desenho2d = new Desenho2D();
        this._lastFrameObjectCount = this.objects.length;
        this._desenho2d.desenhar(this);
        pronto = true;
      } catch (err) {
        console.error('Desenho rápido desligado por causa de um erro:', err);
        if (typeof appSettings !== 'undefined') appSettings.enableFastRender = false;
        if (typeof notificationCenter !== 'undefined' && notificationCenter) notificationCenter.notify(`"Desenho rápido" desligado por causa de um erro (${(err && err.message) || err}). O desenho comum está em uso.`);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    }
    if (!pronto) { this._limparTela(ctx, canvas); this._renderObjetoPorObjeto(ctx, canvas); }
    this._renderPorCima(ctx, canvas);
  }

  /** Apaga o quadro. Num canvas opaco (appSettings.disableCanvasAlpha) "apagar" daria preto: pinta a cor de fundo da página. */
  _limparTela(ctx, canvas) {
    if (!this._opaco) { ctx.clearRect(0, 0, canvas.width, canvas.height); return; }
    ctx.fillStyle = CANVAS_BACKGROUND;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  /** Caminho antigo: chama o .render() de cada objeto, com as otimizações opcionais das Configurações. */
  _renderObjetoPorObjeto(ctx, canvas) {
    // Corte por visibilidade (ver appSettings.enableViewportCulling,
    // settings.js/_computeVisibleWorldRect acima): calcado UMA VEZ por
    // quadro (não por objeto) e testado contra o método isOutsideViewport
    // de cada objeto, se ele tiver um (hoje só CustomComponentObject —
    // ver tools.js). Objetos sem esse método (fio, nó da grade, ferramenta
    // ativa) sempre desenham, sem exceção.
    const cullingEnabled = typeof appSettings === 'undefined' || appSettings.enableViewportCulling !== false;
    const visibleRect = cullingEnabled ? this._computeVisibleWorldRect() : null;

    // "Agrupar formas iguais num único desenho (Path2D batching)" — ver
    // settings.js/drawComponentSimplified, tools.js: criado/esvaziado a cada
    // quadro (nunca acumula lixo de quadros anteriores). Desligado, fica
    // "null" — drawComponentSimplified detecta isso (via "opts.engine" sem
    // "._path2DBatch" utilizável) e cai no desenho direto de sempre.
    if (typeof appSettings !== 'undefined' && appSettings.enablePath2DBatching) {
      if (!this._path2DBatch) this._path2DBatch = new Map();
      else this._path2DBatch.clear();
    } else {
      this._path2DBatch = null;
    }

    // Cache da camada estática (ver invalidateStaticLayer/comentário no
    // construtor, acima, e isStaticLayerCandidate, tools.js): reconstruída
    // só quando necessário (câmera/tamanho do canvas mudou, quantidade de
    // objetos mudou, ou alguém pediu explicitamente via
    // invalidateStaticLayer) — nos outros quadros, é só um drawImage.
    const staticCacheEnabled = typeof appSettings !== 'undefined' && appSettings.enableStaticLayerCache;
    const camKey = `${this.camera.x}|${this.camera.y}|${this.camera.scale}|${canvas.width}|${canvas.height}`;
    // "needsRebuild" é avaliado (e "_staticLayerRebuildCount" incrementado)
    // TODO QUADRO, mesmo com a opção DESLIGADA — pedido do usuário: o
    // contador mostrado no HUD deve refletir "quantas atualizações já fez
    // desde que deu-se início ao projeto", mesmo que a opção só tenha sido
    // ligada bem depois. A checagem em si (comparar duas strings/números) é
    // praticamente de graça — só o trabalho de VERDADE (redesenhar os
    // objetos estáticos no canvas offscreen + o drawImage final) continua
    // só acontecendo com "staticCacheEnabled" ligado, então desligado não
    // paga nenhum custo a mais além dessa comparação trivial.
    //
    // "justEnabled": como a checagem acima roda mesmo desligada, "_staticLayerCamKey"/
    // "_staticLayerObjectCount" podem já estar em dia (câmera/objetos sem
    // mudar) no exato quadro em que a opção é ligada — sem forçar uma
    // reconstrução aqui, o drawImage logo abaixo desenharia o canvas
    // offscreen ainda VAZIO (nunca chegou a ser desenhado de verdade
    // enquanto a opção estava desligada), sumindo com os componentes
    // estáticos até algo mudar de novo.
    const justEnabled = staticCacheEnabled && !this._staticLayerWasEnabled;
    this._staticLayerWasEnabled = staticCacheEnabled;
    const needsRebuild = justEnabled
      || this._staticLayerDirty
      || this._staticLayerCamKey !== camKey
      || this._staticLayerObjectCount !== this.objects.length;
    if (needsRebuild) {
      this._staticLayerDirty = false;
      this._staticLayerCamKey = camKey;
      this._staticLayerObjectCount = this.objects.length;
      // Só para o painel de debug de desempenho (ver Hud._createPerfDebugOverlay,
      // hud.js) — quantas vezes a camada estática precisou (ou precisaria,
      // se a opção estivesse ligada) ser reconstruída desde o início do
      // projeto, pra dar uma ideia de "está realmente evitando redesenhos"
      // ou "está reconstruindo todo quadro" (cache mal aproveitado, ex.:
      // câmera balançando o tempo todo).
      this._staticLayerRebuildCount = (this._staticLayerRebuildCount || 0) + 1;
      if (staticCacheEnabled) {
        // "staticLayer.rebuild" — pedido do usuário: se este trecho aparecer
        // caro no ranking do profiler (PerfProfiler, acima) MESMO com poucas
        // reconstruções (ver _staticLayerRebuildCount, HUD), significa que
        // cada reconstrução isolada já é pesada por si só (ex.: 1500+
        // componentes desenhados de uma vez ali dentro) — diferente de "está
        // reconstruindo todo quadro à toa" (esse segundo caso apareceria como
        // MUITOS quadros com este label, não como poucos quadros bem caros).
        PerfProfiler.begin('staticLayer.rebuild');
        if (this._staticLayerCanvas.width !== canvas.width || this._staticLayerCanvas.height !== canvas.height) {
          this._staticLayerCanvas.width = canvas.width;
          this._staticLayerCanvas.height = canvas.height;
        }
        const sctx = this._staticLayerCtx;
        sctx.clearRect(0, 0, this._staticLayerCanvas.width, this._staticLayerCanvas.height);
        for (const obj of this.objects) {
          if (!isStaticLayerCandidate(obj)) continue;
          if (visibleRect && typeof obj.isOutsideViewport === 'function' && obj.isOutsideViewport(visibleRect)) continue;
          if (typeof obj.render === 'function') obj.render(sctx, this.camera, this._staticLayerCanvas, this);
        }
        PerfProfiler.end();
      }
    }
    if (staticCacheEnabled) {
      ctx.drawImage(this._staticLayerCanvas, 0, 0);
    }

    // Contadores só para o painel de debug de desempenho (ver
    // appSettings.showPerfDebugOverlay, settings.js, e Hud._createPerfDebugOverlay,
    // hud.js) — custo desprezível (dois incrementos de número), mantidos
    // sempre atualizados independente do painel estar aberto ou não, pra
    // não ter nenhum "if" extra por objeto no loop quente abaixo.
    this._lastFrameObjectCount = this.objects.length;
    let visibleCount = 0;

    // Ordem de desenho: os BARRAMENTOS (BusBundleObject — ver
    // bus-component.js) são desenhados SEMPRE POR ÚLTIMO, depois de todo o
    // resto. O barramento é uma CAPA amarela opaca que precisa esconder o
    // que está embaixo dela (task #420) — se ele fosse desenhado na posição
    // em que está em "this.objects", qualquer fio criado DEPOIS dele (por
    // exemplo uma emenda feita a um dos fios cobertos, que entra no fim da
    // lista) seria desenhado por cima da capa e apareceria "atravessando" o
    // amarelo — exatamente o problema relatado pelo usuário ("o retângulo
    // amarelo deve cobrir também os fios que são emendados aos fios que
    // ficam por baixo dele"). Reordenar só na hora de desenhar (sem mexer em
    // "this.objects", que continua na ordem de criação — importante para os
    // índices usados por session.js/undo) resolve para qualquer ordem de
    // criação, agora e no futuro.
    const hasBus = typeof BusBundleObject !== 'undefined'
      && this.objects.some((o) => o instanceof BusBundleObject);
    const renderOrder = hasBus
      ? [...this.objects.filter((o) => !(o instanceof BusBundleObject)),
        ...this.objects.filter((o) => o instanceof BusBundleObject)]
      : this.objects;

    for (const obj of renderOrder) {
      // Membro/nó/fio escondido dentro de uma caixa "Montar componente"
      // colapsada (ver composite-component.js) — continua em this.objects
      // de propósito (a simulação elétrica precisa dele normalmente), só
      // não é desenhado aqui: a própria caixa (CompositeGroupObject —
      // definition.kind 'composite', ver CustomComponentObject._renderComposite,
      // tools.js) é quem decide se/como redesenhá-lo, quando estiver
      // mostrando o conteúdo.
      // "._busGroup" (ver bus-component.js): mesma ideia de "._compositeGroup",
      // para fios agrupados num "Barramento" — o próprio BusBundleObject
      // (também em this.objects) desenha o traço grosso por cima. Só que,
      // diferente de "Montar componente" (onde os membros ficam mesmo
      // escondidos), os fios membros de VERDADE de um barramento AGRUPADO
      // (ver buildBusBundle, bus-component.js — marcados com
      // "._busGroupVisible") pedido do usuário continuam sendo DESENHADOS
      // normalmente (o hit-test individual continua suprimido, ver
      // isHiddenByCompositeGroup, tools.js) — antes eles simplesmente
      // desapareciam ao montar o barramento, sem nenhuma pista visual de
      // que ainda estavam ligados a ele; agora aparecem por baixo/ao lado
      // do traço grosso, exatamente onde já estavam. Vias sintéticas e fios
      // ocultos de encadeamento (._busTapWires) continuam escondidos (nunca
      // ganham "._busGroupVisible" — não têm posição que faça sentido
      // mostrar).
      // "this._isCompositeSubEditor" (ver openCompositeSubEditor,
      // composite-component.js): SÓ o segundo editor do próprio grupo
      // desenha seus membros normalmente, mesmo com "_compositeGroup" ainda
      // marcado (nunca mais precisa ser limpo/restaurado à mão — ver
      // isHiddenByCompositeGroup, tools.js, para o mesmo raciocínio do lado
      // do hit-test).
      // "this._isBusSubEditor" (ver openBusMiniEditorDialog, bus-editor.js,
      // task #312): mesmo raciocínio, agora para a mini-grade EXCLUSIVA do
      // barramento — só ELA desenha vias sintéticas/fios ocultos de
      // encadeamento (que nunca ganham "._busGroupVisible", por não terem
      // posição que faça sentido mostrar na grade principal); a grade
      // principal continua escondendo-os do jeito de sempre.
      // EXCEÇÃO: a ligação de verdade terminal->barramento
      // ("_busTapClosingWire", ver isHiddenByCompositeGroup/tools.js), quando
      // SELECIONADA, desenha seu próprio destaque (contorno tracejado etc.)
      // por cima do traço fino já desenhado por drawBusTaps (bus-component.js)
      // — dá a única pista visual de que está selecionada, já que ela mesma
      // nunca é desenhada pelo loop normal fora disso.
      if ((obj._compositeGroup && !this._isCompositeSubEditor)
        || (obj._busGroup && !obj._busGroupVisible && !this._isBusSubEditor
          && !(obj._busTapClosingWire && obj.selected))) continue;
      // Já desenhado na camada estática cacheada (ver acima) — pula aqui
      // pra não desenhar duas vezes.
      if (staticCacheEnabled && isStaticLayerCandidate(obj)) continue;
      if (visibleRect && typeof obj.isOutsideViewport === 'function' && obj.isOutsideViewport(visibleRect)) continue;
      visibleCount++;
      if (typeof obj.render === 'function') {
        // Agrupado por constructor, mesma ideia de _update (acima) — esta
        // linha SÓ roda para objetos que NÃO entraram na camada estática
        // (isStaticLayerCandidate === false acima, ou cache desligado): com
        // o cache ligado e o projeto todo "estático" (o caso do usuário —
        // 1500 relés), este label deveria aparecer com tempo ~0 no ranking,
        // confirmando ou refutando a hipótese de que o desenho não é o
        // gargalo.
        PerfProfiler.begin(`render: ${obj.constructor.name}`);
        obj.render(ctx, this.camera, canvas, this);
        PerfProfiler.end();
      }
    }
    this._lastFrameVisibleCount = visibleCount;

    // Desenha de uma vez só todos os retângulos simplificados enfileirados
    // neste quadro (ver drawComponentSimplified/flushPath2DBatch, tools.js) —
    // sempre por cima do resto do loop acima (ver comentário na própria
    // função sobre essa troca de ordem).
    if (this._path2DBatch && typeof flushPath2DBatch === 'function') {
      flushPath2DBatch(ctx, this.camera, this);
    }
    // Pontinhos de terminal + haste do relé "adiados" (ver
    // _drawSimplifiedOverlay/_path2DOverlayQueue, tools.js): só depois do
    // flush acima, senão o retângulo batched (desenhado por cima de tudo)
    // apagaria visualmente estes detalhes — consumida uma vez só, sempre
    // esvaziada no fim (mesmo se a lista tiver ficado vazia neste quadro).
    if (this._path2DOverlayQueue && this._path2DOverlayQueue.length) {
      for (const draw of this._path2DOverlayQueue) draw();
      this._path2DOverlayQueue.length = 0;
    }
  }

  /** O que fica por cima da cena: prévia da ferramenta ativa, destaque do cursor, desenhos de depuração. */
  _renderPorCima(ctx, canvas) {
    // A ferramenta ativa desenha por cima de tudo (ex.: pré-visualização fantasma).
    if (this.activeTool && typeof this.activeTool.renderGhost === 'function') {
      this.activeTool.renderGhost(ctx, this.camera, this);
    }

    // Destaque de "hover" (ver comentário no construtor, acima) — sempre por
    // último, por cima de absolutamente tudo (inclusive a prévia fantasma da
    // ferramenta ativa, se houver). Pulado inteiro (nem o hit-test de
    // update() roda) com o "Modo de apresentação 'drasticamente
    // simplificado'" ligado (appSettings.simplifiedPresentationMode,
    // settings.js) — ver comentário grande no próprio campo: esse modo
    // simplifica a apresentação do programa, não só o desenho da grade, e
    // o destaque de hover custa um hit-test inteiro a cada mousemove/quadro
    // só por um "aviso" visual dispensável no caso mais extremo.
    if (this.hoverHighlighter && !this._hoverPatchMode
      && !(typeof appSettings !== 'undefined' && appSettings.simplifiedPresentationMode)) {
      // O hit-test ("o que está sob o cursor") não roda mais aqui — ver
      // _setupInput/mousemove, acima: já rodou lá, a cada mousemove de
      // verdade, e só pediu este redesenho (Engine.requestRender('hover'))
      // quando o alvo realmente mudou. Aqui só falta DESENHAR o alvo atual
      // (this._target, já decidido) — sempre que a grade for redesenhada
      // por qualquer motivo, o destaque precisa aparecer de novo junto,
      // senão sumiria assim que outra coisa (um clique, por exemplo)
      // disparasse um redesenho. Pulado inteiro quando "this._hoverPatchMode"
      // está ativo: nesse caso o hover já é aplicado à parte, direto no
      // canvas principal, via HoverHighlighter.applyPatch() (ver
      // _setupInput/mousemove e o construtor) — desenhá-lo aqui de novo,
      // sem o recorte salvo antes, deixaria "restos" no canvas.
      this.hoverHighlighter.render(ctx, this.camera, this);
    }
    // Em modo "buffer secundário" (patch): um redesenho completo por
    // qualquer OUTRO motivo (clique, redimensionar, arrastar, etc.) apaga o
    // contorno aplicado antes (fez parte do que acabou de ser redesenhado)
    // E invalida o recorte salvo (os pixels por baixo mudaram de verdade —
    // restaurá-lo depois colaria pixels antigos/errados por cima do
    // desenho novo). "reapplyAfterRender" descarta esse recorte velho e
    // aplica um novo, salvando um recorte FRESCO de cima do que acabou de
    // ser desenhado agora mesmo.
    if (this._hoverPatchMode && this.hoverHighlighter) {
      this.hoverHighlighter.reapplyAfterRender(this);
    }

    // Depuração visual do barramento (F9 ou botão do HUD — barramento.js). Por
    // último, depois do "reapply" do realce (acima), que a apagaria.
    if (typeof isBusDebugOverlayEnabled === 'function' && isBusDebugOverlayEnabled()
      && typeof _renderBusDebugOverlay === 'function') {
      _renderBusDebugOverlay(ctx, this.camera, this);
    }
  }

  _setupCanvasResize() {
    const resize = () => {
      // "Escala de renderização" (ver appSettings.renderResolutionScale,
      // settings.js — opção de desempenho avançada): desenha num backing
      // buffer MENOR que o tamanho real da janela (ex.: 0.5 = metade da
      // resolução em cada eixo, 1/4 dos pixels no total) e deixa o CSS
      // esticar o canvas de volta pro tamanho cheio da tela — reduz bastante
      // o custo de preenchimento em cenas pesadas, ao custo de nitidez.
      // "_resolutionScale" fica guardado à parte (não só nas dimensões do
      // canvas) para screenToWorld saber converter cliques/eventos do mouse
      // (que continuam chegando em coordenadas CSS de tamanho normal) de
      // volta para o espaço de pixels de verdade do canvas.
      const scale = (typeof appSettings !== 'undefined'
        && typeof appSettings.renderResolutionScale === 'number'
        && appSettings.renderResolutionScale > 0
        && appSettings.renderResolutionScale <= 1)
        ? appSettings.renderResolutionScale
        : 1;
      this._resolutionScale = scale;
      this.canvas.width = Math.max(1, Math.round(window.innerWidth * scale));
      this.canvas.height = Math.max(1, Math.round(window.innerHeight * scale));
      if (scale !== 1) {
        this.canvas.style.width = `${window.innerWidth}px`;
        this.canvas.style.height = `${window.innerHeight}px`;
      } else {
        // Volta ao comportamento de sempre (sem CSS explícito, tamanho =
        // atributos width/height do próprio canvas) quando a escala é 1 —
        // evita qualquer diferença de comportamento para quem nunca mexeu
        // nesta opção nova.
        this.canvas.style.width = '';
        this.canvas.style.height = '';
      }
      // Buffer do hover (ver construtor/HoverHighlighter.applyPatch,
      // tools.js): redimensionar invalida qualquer recorte salvo (as
      // coordenadas de tela mudaram) — solta a referência sem tentar
      // restaurar (o redesenho completo do "resize", abaixo, já cobre essa
      // área de qualquer forma).
      if (this._hoverPatchMode && this.hoverHighlighter) this.hoverHighlighter._patch = null;
      // Buffer de canvas por zoom (ver _renderViaZoomBuffer, acima):
      // redimensionar a janela muda o que "cabe na tela", então o retrato
      // salvo precisa ser refeito.
      if (this._zoomBuffer) this._zoomBuffer.valid = false;
      this.requestRender('resize');
    };
    window.addEventListener('resize', resize);
    // Exposto para poder ser chamado de fora (ver settings.js/main.js) —
    // hoje não muda nada em relação a só esperar o próximo "resize" de
    // verdade, mas mantém quem já chama engine._resizeCanvas() (onChanged
    // da janela de Configurações, setupAutoPerformanceOptimizer) funcionando
    // sem precisar mexer nesses call-sites.
    this._resizeCanvas = resize;
    resize();
  }

  _setupInput() {
    const canvas = this.canvas;
    const camera = this.camera;

    // Distância máxima (px) entre mousedown e mouseup para considerar um "clique".
    const CLICK_THRESHOLD = 5;

    let isDragging = false;
    // true quando a ferramenta ativa "reivindicou" o arrasto atual (ex.: mover
    // um ponto de quebra de um fio selecionado) — nesse caso a câmera não faz
    // pan e o gesto não conta como "clique" ao soltar o botão.
    let toolDragging = false;
    let lastX = 0;
    let lastY = 0;
    let downX = 0;
    let downY = 0;

    // true enquanto o botão do MEIO (roda) do mouse está pressionado: move a
    // câmera (pan puro) a cada mousemove, não importa qual ferramenta esteja
    // ativa nem o que estiver embaixo do cursor — mesmo com "Selecionar"/
    // "Mover componente" ativas, o botão do meio nunca seleciona/arrasta o
    // que estiver na grade, só a grade inteira (ver pedido do usuário:
    // "clique da roda do mouse move apenas a grade inteira"). A ferramenta
    // ativa nem chega a ver este gesto (onPointerDown não é chamado).
    //
    // O girar (90°) NÃO acontece mais no mousedown — só é decidido no
    // mouseup (ver mais abaixo), comparando a distância percorrida com
    // CLICK_THRESHOLD: se o botão do meio foi solto praticamente no mesmo
    // lugar em que foi pressionado (um "clique", sem arrasto perceptível),
    // gira; se houve arrasto de verdade (o usuário quis mover a grade
    // inteira), NÃO gira — só o pan que já rolou durante o arrasto conta.
    // Isso evita girar por engano toda vez que o usuário só queria arrastar
    // a câmera com o botão do meio (pedido do usuário).
    let middlePanning = false;

    /**
     * Cursor sobre o canvas: "grabbing" enquanto a câmera está sendo
     * arrastada (pan), senão o que a ferramenta ativa pedir (ver
     * Tool.cursorFor) — ou "grab" por padrão, se ela não pedir nada
     * específico. Guardado em this._updateCursor para poder ser chamado de
     * fora deste método também (ex.: ao trocar de ferramenta, em setActiveTool).
     */
    const updateCursor = () => {
      if (isDragging) {
        canvas.style.cursor = 'grabbing';
        return;
      }
      let cursor = null;
      if (this.activeTool && typeof this.activeTool.cursorFor === 'function') {
        cursor = this.activeTool.cursorFor(this);
      }
      canvas.style.cursor = cursor || 'grab';
    };
    this._updateCursor = updateCursor;

    canvas.addEventListener('mousedown', (e) => {
      this.requestRender('mousedown');
      // Botão do meio (roda, e.button === 1): sempre começa como pan puro da
      // câmera, ignorando completamente a ferramenta ativa (nem
      // onPointerDown é chamado) — evita o autoscroll nativo do navegador
      // nesse botão. O girar (90°, ver CustomComponentTool.onMiddleClick e
      // engine.onMiddleClickRotateSelected) só é decidido no mouseup, se o
      // gesto não tiver virado um arrasto de verdade (ver comentário de
      // middlePanning, acima).
      if (e.button === 1) {
        e.preventDefault();
        this._pointerButtonDown = true;
        middlePanning = true;
        toolDragging = false;
        isDragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        downX = e.clientX;
        downY = e.clientY;
        updateCursor();
        return;
      }

      // Botão direito (e.button === 2): não interage com a ferramenta ativa
      // nem inicia pan — quem trata é o listener "contextmenu" abaixo (menu
      // próprio do projeto).
      if (e.button === 2) return;

      this._pointerButtonDown = true;
      const worldPos = this.screenToWorld(e.clientX, e.clientY);
      toolDragging = !!(this.activeTool && typeof this.activeTool.onPointerDown === 'function'
        && this.activeTool.onPointerDown(worldPos, this, e));

      // Pan da câmera com o botão ESQUERDO só é permitido de fato com a "Mão"
      // ativa (ferramenta padrão) — ou sem NENHUMA ferramenta ativa (estado
      // improvável, mas mais seguro cair no pan do que travar o clique).
      // Antes, "isDragging = !toolDragging" sozinho dependia inteiramente de
      // CADA ferramenta devolver "true" em TODO clique que não devesse virar
      // pan — qualquer lacuna nesse contrato (um "return" esquecido num
      // ramo novo, por exemplo) fazia a câmera se mover sozinha mesmo com
      // "Selecionar"/"Mover componente" ativas (bug relatado pelo usuário:
      // "mesmo com o 'Selecionar' ativado... a ação do mover [da grade]
      // acontece... essa ação com o botão 'Selecionar' não deveria mover a
      // grade"). Com a checagem extra abaixo, só a "Mão" pode mesmo fazer
      // pan por arrasto do botão esquerdo — qualquer outra ferramenta que
      // não consuma o clique simplesmente não faz nada, em vez de "vazar"
      // para o pan da câmera.
      isDragging = !toolDragging && (!this.activeTool || this.activeTool.isDefaultTool);
      lastX = e.clientX;
      lastY = e.clientY;
      downX = e.clientX;
      downY = e.clientY;
      updateCursor();
    });

    window.addEventListener('mousemove', (e) => {
      // "Suspenso" (ver suspend()/resume(), abaixo — usado pelo segundo
      // editor de "Montar componente", composite-component.js): mousemove/
      // mouseup/keydown são ouvidos no WINDOW inteiro (não só no canvas
      // desta instância), então, com uma grade aninhada aberta por cima
      // (outro Engine, outro canvas), os eventos do mouse/teclado do
      // usuário mexendo ali dentro chegariam TAMBÉM a esta instância de
      // fora, ao mesmo tempo — nada disso deve valer enquanto esta
      // instância estiver suspensa.
      if (this._suspended) return;
      // "dragging" (combinado, pedido do usuário) é um gatilho À PARTE de
      // "mousemove" puro — este último dispara SEMPRE que o mouse se move
      // (mesmo só passeando por cima da grade, sem clicar em nada); aquele
      // só dispara quando o botão do mouse já está apertado (arrastando a
      // câmera, um ponto, etc. — "this._pointerButtonDown", ligado/desligado
      // em mousedown/mouseup, acima). Assim dá pra desligar o "mover o
      // mouse" simples (o de maior frequência, o que mais atrapalha o
      // ganho desta opção) sem perder a atualização em tempo real de um
      // arrasto de verdade.
      // "Gatilho: cursor sobre a interface" (appSettings.renderOnDemandTriggers.
      // uiPointerMove, settings.js) — pedido do usuário: mover/interagir com
      // o cursor por CIMA das barras (lateral/inferior/superior) ou de
      // qualquer janela flutuante (Configurações, HUD, etc.) não deveria
      // contar como o gatilho "mousemove" comum — nada na GRADE muda só
      // porque o mouse passeia sobre um botão da interface. "e.target" fora
      // do canvas da própria grade (this.canvas) é justamente esse caso;
      // com o canvas em si, cai no gatilho "mousemove"/"dragging" de sempre.
      if (e.target !== this.canvas) {
        this.requestRender('uiPointerMove');
      } else {
        this.requestRender(this._pointerButtonDown ? 'dragging' : 'mousemove');
      }
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      // Marca que o mouse já se moveu de verdade ao menos uma vez desde o
      // carregamento da página — usado por HoverHighlighter (tools.js) para
      // não mostrar um destaque de "hover" em cima de (0, 0) antes do mouse
      // sequer ter entrado na janela.
      this._mouseMoved = true;

      // Destaque de "hover" (ver HoverHighlighter, tools.js): o TESTE de "o
      // que está sob o cursor" agora roda aqui, a cada mousemove de verdade
      // — não mais a cada _render()/quadro (pedido do usuário: "o mousemove
      // é usado só para testar se está dentro da área de hover"). O hit-
      // test em si é barato (as mesmas funções já usadas pra CLICAR) e não
      // precisa de redesenho nenhum sozinho; só quando ele muda de alvo de
      // verdade (kind/objeto diferente, ou de/para nenhum) é que vale pedir
      // um redesenho de verdade — daí o "if (update(...))" abaixo, e não
      // "sempre". Continua rodando mesmo com o gatilho "mousemove" comum
      // desligado (ver appSettings.renderOnDemandTriggers, settings.js): é
      // um gatilho PRÓPRIO ('hover'), pensado pra ficar ligado por padrão
      // mesmo quando o mero passeio do mouse (sem trocar de alvo) não force
      // mais nada.
      // "Buffer secundário do hover" (this._hoverLayerCtx — ver appSettings.
      // enableHoverLayer, settings.js, e o comentário grande no construtor,
      // abaixo): quando ativo, o destaque de hover é desenhado num canvas
      // PRÓPRIO, empilhado por cima do principal — atualizá-lo não passa
      // pelo _render() da grade inteira, só limpa/redesenha esse canvas
      // pequeno. Mutuamente exclusivo com o gatilho combinado "hover mudou
      // de alvo" (ver settings.js: ligar um desliga o outro) — sem o
      // buffer, o jeito de evitar redesenhar tudo a troco de nada é só
      // pedir o redesenho da grade inteira quando o alvo muda; COM o
      // buffer, nem isso é preciso, o hover nunca mais toca o _render()
      // principal.
      // "Ou está exclusivamente em cima da grade, ou está exclusivamente em
      // cima dos botões/janelas da interface" (pedido do usuário) — o
      // hit-test de hover (e qualquer coisa parecida) só deve rodar quando o
      // cursor está de verdade sobre O PRÓPRIO CANVAS desta grade
      // ("e.target === this.canvas"), nunca quando está sobre um botão/
      // painel da interface que só VISUALMENTE fica por cima dela (HUD,
      // barras, janelas flutuantes — elementos DOM à parte, não filhos do
      // canvas). Antes, este teste rodava incondicionalmente a cada
      // mousemove da JANELA INTEIRA (só o gatilho de redesenho, acima,
      // diferenciava "uiPointerMove" de "mousemove"/"dragging" — o hit-test
      // em si continuava testando a posição do mouse contra a grade mesmo
      // com o cursor em cima de um botão) — bug relatado pelo usuário: "os
      // testes de hover continuam acontecendo na grade... quando deveriam
      // parar". Quem estiver "por cima" (a interface) intercepta o toque; o
      // que estiver "embaixo" (a grade) não recebe nada nesse caso.
      if (e.target === this.canvas) {
        if (this.hoverHighlighter && typeof this.hoverHighlighter.update === 'function'
          && !(typeof appSettings !== 'undefined' && appSettings.simplifiedPresentationMode)) {
          const hoverChanged = this.hoverHighlighter.update(this);
          if (hoverChanged) {
            // Contador exposto no painel de depuração de desempenho (ver
            // hud.js, addRow('hoverChanges', ...)) — pedido do usuário.
            window._hoverChangeCount = (window._hoverChangeCount || 0) + 1;
            if (this._hoverPatchMode) {
              this.hoverHighlighter.applyPatch(this);
            } else {
              this.requestRender('hover');
            }
          }
        }
      } else if (this.hoverHighlighter && this.hoverHighlighter._target) {
        // O cursor estava em cima de algo na grade e acabou de "subir" para
        // um elemento da interface — o destaque precisa sumir junto (senão
        // ficaria "grudado" numa peça da grade mesmo com o mouse já em cima
        // de um botão, contradizendo a regra de "só um dos dois recebe o
        // toque por vez").
        this.hoverHighlighter._target = null;
        if (this._hoverPatchMode) this.hoverHighlighter.applyPatch(this);
        else this.requestRender('hover');
      }

      if (middlePanning) {
        // "camera.x/y" operam no espaço de pixels de VERDADE do canvas (ver
        // screenToWorld, acima) — com "Escala de renderização" < 1, esse
        // espaço é MENOR que os pixels CSS em que o mouse se move (ex.:
        // 0.5 = metade), então o delta do arrasto precisa ser convertido
        // pela mesma escala antes de somar à câmera. Sem isso, arrastar (e
        // também o zoom da roda, mais abaixo) ficava "errado" — mais lento
        // que o movimento real do cursor — sempre que essa opção não
        // estivesse em 1 (bug relatado pelo usuário).
        const resScale = this._resolutionScale || 1;
        const dx = (e.clientX - lastX) * resScale;
        const dy = (e.clientY - lastY) * resScale;
        lastX = e.clientX;
        lastY = e.clientY;
        camera.pan(dx, dy);
        // Buffer do hover (ver acima): a câmera se moveu — se havia um alvo
        // destacado, o retângulo precisa acompanhar, senão fica "grudado"
        // na posição de tela antiga enquanto o componente de baixo se move.
        if (this._hoverPatchMode && this.hoverHighlighter) this.hoverHighlighter.applyPatch(this);
        updateCursor();
        return;
      }

      if (this.activeTool && typeof this.activeTool.onPointerMove === 'function') {
        this.activeTool.onPointerMove(this.screenToWorld(e.clientX, e.clientY), this, e);
      }
      // "Gatilho: encaixar na grade" (appSettings.renderOnDemandTriggers.snap,
      // settings.js) — qualquer ferramenta com prévia fantasma (colocar
      // componente novo, desenhar fio/barramento — ver renderGhost, mais
      // abaixo) precisa continuar acompanhando o cursor mesmo com "Gatilho:
      // mover o mouse" desligado, senão a prévia parava de aparecer/
      // atualizar (bug relatado pelo usuário). Não distingue se o PONTO DE
      // ENCAIXE em si mudou (exigiria expor esse detalhe de cada ferramenta
      // — fora do escopo agora); força redesenho a cada movimento enquanto
      // uma dessas ferramentas estiver ativa, o que já resolve o bug
      // relatado.
      if (this.activeTool && typeof this.activeTool.renderGhost === 'function') {
        this.requestRender('snap');
      }

      if (toolDragging) {
        if (this.activeTool && typeof this.activeTool.onPointerDrag === 'function') {
          this.activeTool.onPointerDrag(this.screenToWorld(e.clientX, e.clientY), this, e);
        }
        updateCursor();
        return;
      }

      updateCursor();
      if (!isDragging) return;
      // Mesma conversão de "Escala de renderização" do pan com o botão do
      // meio, acima (ver comentário lá).
      const resScale = this._resolutionScale || 1;
      const dx = (e.clientX - lastX) * resScale;
      const dy = (e.clientY - lastY) * resScale;
      lastX = e.clientX;
      lastY = e.clientY;
      camera.pan(dx, dy);
      // Buffer do hover (ver comentário no pan do botão do meio, acima).
      if (this._hoverPatchMode && this.hoverHighlighter) this.hoverHighlighter.applyPatch(this);
    });

    window.addEventListener('mouseup', (e) => {
      if (this._suspended) return;
      this.requestRender('mouseup');
      if (middlePanning) {
        if (e.button === 1) {
          middlePanning = false;
          isDragging = false;
          this._pointerButtonDown = false;
          updateCursor();

          // Só gira se o botão do meio foi solto praticamente no mesmo
          // lugar em que foi pressionado (sem arrasto perceptível) — ver
          // comentário de middlePanning, acima. Arrastou de verdade: só o
          // pan que já rolou durante o gesto conta, nada gira.
          const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
          if (dist <= CLICK_THRESHOLD) {
            if (this.activeTool && typeof this.activeTool.onMiddleClick === 'function') {
              this.activeTool.onMiddleClick(this.screenToWorld(e.clientX, e.clientY), this, e);
            } else if (typeof this.onMiddleClickRotateSelected === 'function') {
              this.onMiddleClickRotateSelected();
            }
          }
        }
        return;
      }

      const wasToolDragging = toolDragging;
      isDragging = false;
      toolDragging = false;
      this._pointerButtonDown = false;

      if (wasToolDragging) {
        if (this.activeTool && typeof this.activeTool.onPointerUp === 'function') {
          this.activeTool.onPointerUp(this.screenToWorld(e.clientX, e.clientY), this, e);
        }
        updateCursor();
        return; // arrasto tratado pela ferramenta: não conta como clique nem como pan
      }

      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      const clickedOnCanvas = e.target === canvas;
      if (dist <= CLICK_THRESHOLD && clickedOnCanvas) {
        const worldPos = this.screenToWorld(e.clientX, e.clientY);
        const consumedBySimulation = this.simulationActive
          && typeof this.onSimulationClick === 'function'
          && this.onSimulationClick(worldPos, e);
        if (!consumedBySimulation && this.activeTool && typeof this.activeTool.onClick === 'function') {
          this.activeTool.onClick(worldPos, this, e);
        }
      }
      updateCursor();
    });

    canvas.addEventListener('dblclick', (e) => {
      this.requestRender('dblclick');
      const worldPos = this.screenToWorld(e.clientX, e.clientY);
      if (this.activeTool && typeof this.activeTool.onDoubleClick === 'function') {
        this.activeTool.onDoubleClick(worldPos, this, e);
      }
    });

    // Botão direito: suprime o menu nativo do navegador — o projeto mostra o
    // seu PRÓPRIO menu (ver engine.onContextMenu, atribuído em main.js), com
    // as ações de recortar/copiar/colar/excluir relevantes ao que estiver
    // sob o cursor (ou à seleção atual).
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.requestRender('contextmenu');
      if (typeof this.onContextMenu === 'function') {
        this.onContextMenu(this.screenToWorld(e.clientX, e.clientY), e);
      }
    });

    window.addEventListener('keydown', (e) => {
      if (this._suspended) return;

      // Ctrl+A / Cmd+A: pedido do usuário — deve selecionar tudo que
      // estiver na grade/modo de visualização ativo, NUNCA o texto da
      // própria interface (rótulos dos botões da barra lateral/inferior/
      // superior, que é o que o navegador faria por padrão com Ctrl+A em
      // qualquer lugar da página). Só cai neste ramo quando o foco NÃO
      // está num campo de formulário de verdade (input/textarea/select ou
      // um elemento "contentEditable") — nesses casos, o Ctrl+A nativo
      // continua funcionando do jeito de sempre (selecionar o texto
      // digitado ali, comportamento esperado). Sempre chama
      // preventDefault() ANTES de decidir o que fazer, pra garantir que o
      // navegador nunca chegue a selecionar texto da página em nenhum caso
      // (mesmo se não houver nada pra selecionar na grade).
      const activeTag = document.activeElement && document.activeElement.tagName;
      const isFormField = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT'
        || (document.activeElement && document.activeElement.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A') && !isFormField) {
        e.preventDefault();
        if (typeof selectAllSelectableObjects === 'function') selectAllSelectableObjects(this);
        this.requestRender('select-all');
        return;
      }

      // F9: depuração visual do barramento (ver _renderBusDebugOverlay, barramento.js).
      if (e.key === 'F9' && !isFormField) {
        e.preventDefault();
        if (typeof toggleBusDebugOverlay === 'function') {
          const ligado = toggleBusDebugOverlay();
          // O botão correspondente no HUD (ver Hud._createBusDebugToggle,
          // hud.js) lê "isBusDebugOverlayEnabled()" a cada quadro dentro de
          // Hud.update() — sozinho, sem precisar de nenhum aviso especial
          // daqui, fica sincronizado com o F9 automaticamente.
          if (typeof notificationCenter !== 'undefined' && notificationCenter && typeof notificationCenter.notify === 'function') {
            notificationCenter.notify(`Debug visual do barramento: ${ligado ? 'ligado' : 'desligado'}`);
          }
        }
        this.requestRender('bus-debug-toggle');
        return;
      }

      this.requestRender('keydown');
      // onKeyDown pode devolver true para dizer "eu tratei essa tecla" — se
      // devolver false/nada e a tecla for Escape, quem estiver escutando
      // engine.onUnhandledEscape decide o que fazer (ex.: o toolbar troca
      // para a ferramenta padrão "Mão").
      let handled = false;
      if (this.activeTool && typeof this.activeTool.onKeyDown === 'function') {
        handled = !!this.activeTool.onKeyDown(e, this);
      }
      if (!handled && e.key === 'Escape' && typeof this.onUnhandledEscape === 'function') {
        this.onUnhandledEscape(e);
      }
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.requestRender('wheel');
      const zoomIntensity = 0.001;
      const factor = 1 + (-e.deltaY * zoomIntensity);
      // "camera.zoomAt" ancora o zoom num ponto em pixels de VERDADE do
      // canvas (mesmo espaço de camera.x/y — ver screenToWorld, acima), mas
      // e.clientX/clientY chegam em pixels CSS — precisam da mesma conversão
      // pela "Escala de renderização" usada no pan (acima), senão o zoom
      // ancorava no ponto ERRADO da tela sempre que essa opção não estivesse
      // em 1 (bug relatado pelo usuário: "o zoom não funciona direito").
      const resScale = this._resolutionScale || 1;
      camera.zoomAt(e.clientX * resScale, e.clientY * resScale, factor);
      // Buffer do hover (ver comentário no pan do botão do meio, acima): o
      // zoom também move o ponto de tela de qualquer alvo já destacado.
      if (this._hoverPatchMode && this.hoverHighlighter) this.hoverHighlighter.applyPatch(this);
    }, { passive: false });
  }
}
