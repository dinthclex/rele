/**
 * view-modes.js
 *
 * "Modos de visualização: placa, 3D e diagrama de blocos" — pedido do
 * usuário: uma barra inferior (estilo alternador de "modo de visualização" do
 * Blender — ver as duas capturas de tela de referência enviadas) para trocar
 * entre 4 modos: "2D" (o normal, sem nenhuma mudança), "Placa" (visual estilo
 * placa de circuito impresso/PCB), "3D" (extrusão simples dos componentes em
 * caixas 3D, com câmera orbital) e "Diagrama de blocos" (cada componente vira
 * uma caixa retangular ligada por linhas, ignorando o desenho esquemático de
 * verdade — só a topologia).
 *
 * Módulo ISOLADO de propósito (mesma exigência do usuário para todo este
 * lote de módulos grandes: "se falhar um módulo, não prejudica o resto") —
 * só é ativado ao clicar num botão da barra inferior; se este arquivo não
 * carregar, ou algo aqui falhar, a barra simplesmente não aparece (ver
 * initViewModes, chamado com try/catch em main.js) e o resto do app (grade
 * 2D normal, todas as ferramentas) continua funcionando exatamente como
 * antes. Cada modo (placa/3D/blocos), por sua vez, roda dentro do PRÓPRIO
 * try/catch (ver openViewModeOverlay) — um erro dentro de um modo específico
 * fecha só aquele overlay e avisa, sem derrubar a barra nem os outros modos.
 *
 * IMPORTANTE: todos os modos aqui são SÓ VISUALIZAÇÃO — leem "engine.objects"
 * (a grade de verdade) para desenhar, mas NUNCA escrevem nada nela. Fechar
 * qualquer um destes overlays devolve o usuário à grade normal exatamente
 * como estava, sem qualquer chance de ter mexido no projeto sem querer.
 *
 * O modo "3D" foi pedido explicitamente com matemática pura, sem nenhuma
 * biblioteca 3D nem link com a internet — a técnica (girar em torno de um
 * eixo, converter para o espaço da câmera, projetar em 2D com uma distância
 * focal, recortar arestas que cruzam o plano próximo) é a MESMA usada nos
 * três arquivos de referência enviados pelo usuário (script.js/index.html/
 * model-data.js — um visualizador .obj do Blender feito à mão, só com
 * matemática, sem WebGL/Three.js): rotateY / toCameraSpace / project /
 * clipToNear aqui são a mesma ideia, adaptada para desenhar CAIXAS (a
 * extrusão de cada componente do circuito) em vez de um modelo .obj
 * carregado de arquivo — e, a mais em relação à referência (que só desenhava
 * arestas), um modo "sólido" que preenche as FACES de cada caixa, ordenadas
 * de trás para frente (algoritmo do pintor) com uma sombra simples
 * (produto escalar entre a normal da face e uma direção de luz fixa) — tudo
 * ainda só com matemática pura, sem nenhuma biblioteca.
 *
 * Navegação do modo 3D (pesquisada e replicada do Blender de verdade, ver
 * openViewModeOverlay abaixo): arrastar sozinho gira a câmera em torno do
 * alvo (órbita); Shift+arrastar move o alvo (pan); Ctrl+arrastar aproxima/
 * afasta (dolly); a roda do mouse também aproxima/afasta; o botão do meio
 * (MMB) funciona como no Blender de verdade (e o botão esquerdo continua
 * valendo também, como alternativa, já que nem todo mouse/trackpad tem MMB
 * confortável); Numpad 1/3/7 (+ Ctrl para o lado oposto) pulam para as
 * vistas de frente/trás, direita/esquerda e topo/baixo; Numpad 4/6/8/2 giram
 * em passos de 15°; Numpad 5 alterna perspectiva/"ortográfico"; Numpad .
 * enquadra tudo que existe na grade.
 */

// -----------------------------------------------------------------------
// 0. Coleta de dados da cena (comum aos 3 modos) — só LEITURA de
//    engine.objects, nunca escreve nada.
// -----------------------------------------------------------------------

/**
 * Estado de câmera PERSISTENTE, um por modo (board/3d/blocks) — pedido do
 * usuário: "preservar a posição da câmera e do zoom em cada um dos modos de
 * visualização (...) se posiciono a câmera e dou zoom, por exemplo, no modo
 * 'Placa', vou para o modo '2D (padrão)' e depois volta para o modo 'Placa',
 * não está mais como eu deixei". Antes, "flat"/"orbit" (ver
 * openViewModeOverlay, abaixo) nasciam de novo, com os mesmos valores
 * fixos, TODA vez que o overlay de um modo era aberto — mesmo trocando de
 * volta para um modo já visitado antes na mesma sessão da página. Guardado
 * num objeto de nível de MÓDULO (fora de qualquer função), sobrevive a
 * fechar/reabrir o overlay quantas vezes for — só reinicia ao recarregar a
 * página inteira (mesma filosofia de appSettings: nada de localStorage
 * aqui). "board" e "blocks" têm cada um o SEU PRÓPRIO estado (antes
 * compartilhavam a mesma variável "flat" só porque usam o mesmo FORMATO de
 * câmera 2D — o usuário deixou claro que quer cada modo memorizado à
 * parte).
 */
const _vmCameraStates = {
  board: { x: 0, y: 0, scale: 1 },
  blocks: { x: 0, y: 0, scale: 1 },
  '3d': { rotationY: 0.6, rotationX: 0.25, distance: 520, targetX: 0, targetY: 0, ortho: false },
};

/** Altura (eixo "para cima", só usada no modo 3D) representativa por tipo de componente — puramente estética. */
function _vmComponentHeight(definition) {
  const kind = (definition && definition.kind) || '';
  if (kind === 'relay' || kind === 'impulse-relay') return 46;
  if (kind === 'lamp' || kind === 'led') return 32;
  if (kind === 'resistor' || kind === 'diode') return 16;
  if (kind === 'and' || kind === 'or' || kind === 'not') return 26;
  if (kind === 'source' || kind === 'ground') return 20;
  return 22;
}

/** Cor representativa por tipo de componente — usada nos 3 modos (placa/3D/blocos). */
function _vmComponentColor(definition) {
  const kind = (definition && definition.kind) || '';
  const map = {
    relay: '#7fd3f9', 'impulse-relay': '#7fd3f9', lamp: '#ffd54f', led: '#ff8a65',
    resistor: '#c8a165', diodo: '#b39ddb', and: '#81c784', or: '#81c784', not: '#81c784',
    vcc: '#e57373', gerador: '#e57373', gnd: '#90a4ae', switch: '#ffb74d', seletor: '#ffb74d',
    motor: '#80cbc4', 'cam-motor': '#80cbc4', capacitor: '#90caf9', indutor: '#ffab91', jumper: '#ffab91',
    'led-display': '#ff8a65', 'hex-display': '#ff8a65', voltmeter: '#a5d6a7', ammeter: '#a5d6a7', oscilloscope: '#a5d6a7',
  };
  return map[kind] || '#bdbdbd';
}

/**
 * Componentes "de verdade" visíveis na grade principal (exclui membros
 * escondidos dentro de uma caixa "Montar componente" colapsada — mesmo
 * critério usado no resto do app, ver composite-component.js: um membro
 * escondido tem "._compositeGroup" apontando para a caixa que o esconde).
 * Anotações (texto, setas, retângulos…) não são componentes: ficam de fora.
 */
function _vmVisibleComponents(engine) {
  if (!engine || !Array.isArray(engine.objects)) return [];
  return engine.objects.filter((o) => typeof CustomComponentObject !== 'undefined'
    && o instanceof CustomComponentObject && !o._compositeGroup && !_c3dEhAnotacao(o.definition));
}

/**
 * Título a mostrar no CENTRO da caixa de um componente, em qualquer modo de
 * visualização (2D já resolve isso sozinho em tools.js/_renderComposite;
 * esta função cobre Placa, 3D e Diagrama de blocos, pedido do usuário: "é
 * ele que deve aparecer no centro da caixa (tanto no modo 2D, quanto no modo
 * placa, no modo 3D e no modo 'diagrama de blocos')"). Prioridade: título
 * configurável da caixa "Montar componente" (_compositeTitle, ver menu
 * "Título da caixa..." em main.js) > nome padrão incremental (displayLabel,
 * mesma numeração de "LED 2"/"Relé 3" de qualquer componente, ver
 * nextAutoLabelNumber/CustomComponentObject.displayLabel, tools.js) > nome
 * genérico da definição, como último recurso se nada mais existir.
 */
function _vmComponentDisplayTitle(obj, engine) {
  if (obj && obj._compositeTitle) return obj._compositeTitle;
  if (obj && typeof obj.displayLabel === 'function') return obj.displayLabel(engine);
  return (obj && obj.definition && obj.definition.name) || '?';
}

/**
 * Colisão do "personagem" do modo Inspecionar (task #355, opção "Inspecionar:
 * colisão com objetos" — ver Menu 3D..., openViewModeOverlay) contra a
 * pegada (footprint) de cada componente visível, no plano XZ — mesma
 * conversão 2D->3D usada para montar as caixas em _vmRender3D
 * ("_vm3dBuildBox(obj.x, -obj.y, w, d, h, 0)": centro em x=obj.x, z=-obj.y).
 * Um AABB simples (não gira com a rotação do componente — nenhum componente
 * deste app gira em Z no modo 3D) inflado por "radius" (o raio do próprio
 * personagem) já é suficiente para não atravessar as caixas de perto.
 */
function _vmInspectCollides(engine, x, z, radius, footY, testMode, perchObj) {
  const components = _vmVisibleComponents(engine);
  for (const obj of components) {
    const w = (obj.definition && obj.definition.width) || 40;
    const d = (obj.definition && obj.definition.height) || 40;
    const halfW = w / 2;
    const halfD = d / 2;
    const cz = -obj.y;
    // Tarefa #416 (usuário: "quando pula nos cantos das caixas, ainda fica
    // preso", mesmo já corrigido o caso de descer sem pular — task #406):
    // a versão anterior inflava a caixa por "radius" em X e Z
    // INDEPENDENTEMENTE (um retângulo maior, com cantos ainda quadrados) —
    // perto de uma QUINA, isso superestima a área de colisão: um ponto na
    // "quina" do retângulo inflado (distância na diagonal até o canto real
    // da caixa é maior que "radius", mas ainda cai dentro do quadrado
    // expandido) contava como colisão mesmo sem o círculo do personagem
    // (raio "radius") realmente tocar a caixa. Resultado: perto de um
    // canto, tanto o movimento diagonal quanto às vezes os DOIS movimentos
    // de eixo único (o esquema de "deslizar" em frame()) reportavam
    // colisão ao mesmo tempo, travando o personagem ali. Teste certo:
    // ponto mais próximo da caixa (SEM inflar) até (x,z), comparado à
    // distância "radius" — equivale a um retângulo com cantos arredondados
    // (raio "radius"), que é a forma de verdade da soma de Minkowski
    // círculo+retângulo.
    const nearestX = Math.max(obj.x - halfW, Math.min(x, obj.x + halfW));
    const nearestZ = Math.max(cz - halfD, Math.min(z, cz + halfD));
    const distSq = (x - nearestX) * (x - nearestX) + (z - nearestZ) * (z - nearestZ);
    if (distSq < radius * radius) {
      // "Teste 3D" (pedido do usuário, orbit.collideTestMode — ver Menu 3D):
      // se o "pé" do personagem já está na altura do topo desta caixa (ou
      // acima), ela vira uma PLATAFORMA em vez de parede — não bloqueia
      // andar por cima dela (a aterrissagem/apoio de verdade em cima é
      // resolvido pela física de queda, ver _vmInspectGroundHeightAt, usado
      // em frame()). No "teste 2D" (padrão), a caixa sempre bloqueia, como
      // se tivesse altura infinita — nunca dá para ficar em cima.
      if (testMode === '3d' && typeof footY === 'number' && footY >= _vmComponentHeight(obj.definition) - 0.5) continue;
      // "perchObj" (task #406): a caixa em cima da qual o personagem estava
      // parado ANTES deste quadro nunca vira parede enquanto ele estiver
      // saindo/descendo dela — sem isso, ao andar para fora da borda sem
      // pular, o "pé" cai abaixo da altura do topo (footY < height-0.5)
      // ENQUANTO ainda está dentro da margem de raio inflada (halfW/halfD
      // acima, que soma "radius"), fazendo essa mesma caixa virar parede de
      // repente e travar o personagem "no canto" — mesmo problema geométrico
      // que o de cima, só que via a MARGEM DE RAIO em vez da altura. Ver
      // "inspectPerchBox"/_vmInspectGroundBoxAt, abaixo, e o uso em frame().
      if (testMode === '3d' && perchObj && obj === perchObj) continue;
      return true;
    }
  }
  return false;
}

/**
 * Altura do "chão" no ponto (x,z) — SÓ relevante no "teste 3D" da colisão
 * (ver orbit.collideTestMode, Menu 3D...): se o personagem estiver sobre a
 * pegada (footprint) de uma ou mais caixas, o chão ali passa a ser o topo da
 * mais alta delas, em vez de y=0 — é isso que permite "ficar em cima" de um
 * componente depois de pular nele (pedido do usuário). Usada a cada quadro
 * pela física de gravidade/pulo em frame().
 */
function _vmInspectGroundHeightAt(engine, x, z) {
  const components = _vmVisibleComponents(engine);
  let ground = 0;
  for (const obj of components) {
    const w = (obj.definition && obj.definition.width) || 40;
    const d = (obj.definition && obj.definition.height) || 40;
    const halfW = w / 2;
    const halfD = d / 2;
    const cz = -obj.y;
    if (x > obj.x - halfW && x < obj.x + halfW && z > cz - halfD && z < cz + halfD) {
      const h = _vmComponentHeight(obj.definition);
      if (h > ground) ground = h;
    }
  }
  return ground;
}

/**
 * Igual a _vmInspectGroundHeightAt, mas devolve a própria caixa (objeto)
 * que fornece a maior altura em (x,z), em vez de só o número — usada para
 * lembrar em cima de QUAL caixa o personagem estava (ver "inspectPerchBox"
 * em frame(), task #406) e assim isentá-la de virar parede lateral enquanto
 * ele estiver saindo/descendo dela sem pular.
 */
function _vmInspectGroundBoxAt(engine, x, z) {
  const components = _vmVisibleComponents(engine);
  let best = null; let bestH = 0;
  for (const obj of components) {
    const w = (obj.definition && obj.definition.width) || 40;
    const d = (obj.definition && obj.definition.height) || 40;
    const halfW = w / 2;
    const halfD = d / 2;
    const cz = -obj.y;
    if (x > obj.x - halfW && x < obj.x + halfW && z > cz - halfD && z < cz + halfD) {
      const h = _vmComponentHeight(obj.definition);
      if (h > bestH) { bestH = h; best = obj; }
    }
  }
  return best;
}

/** Fios "de verdade" visíveis (mesmo critério de exclusão de membros escondidos). */
function _vmVisibleWires(engine) {
  if (!engine || !Array.isArray(engine.objects)) return [];
  return engine.objects.filter((o) => typeof WireObject !== 'undefined'
    && o instanceof WireObject && !o._compositeGroup);
}

/**
 * Grafo de adjacência COMPONENTE-A-COMPONENTE (ver diagrama de blocos,
 * abaixo): dois componentes são "vizinhos" se existir um fio ligando-os,
 * direto ou através de uma cadeia de nós (GridNode — que são só emendas,
 * não decidem nada eletricamente, então são "atravessados" na busca em vez
 * de virarem uma caixa própria no diagrama).
 */
let _vmAdjacencia = null; // última resposta (só é refeita quando a grade muda)
function _vmBuildComponentAdjacency(engine) {
  const components = _vmVisibleComponents(engine);
  const chave = `${engine.objects.length}|${window._topologyEditVersion || 0}|${components.length}`;
  if (_vmAdjacencia && _vmAdjacencia.objetos === engine.objects && _vmAdjacencia.chave === chave) return _vmAdjacencia;

  // Cada REDE (fios emendados por nós) com os componentes que ela toca. Os nós são só emendas: não viram caixa.
  const indice = new Map(components.map((o, i) => [o, i])); const pai = new Map();
  const raiz = (x) => { let r = x; while (pai.get(r) !== r) r = pai.get(r); for (let y = x; y !== r;) { const p = pai.get(y); pai.set(y, r); y = p; } return r; };
  const redes = new Map(); const pontas = [];
  for (const w of _vmVisibleWires(engine)) {
    pai.set(w, w);
    for (const [no, obj] of [[w.fromNode, w.fromObject], [w.toNode, w.toObject]]) {
      if (no) { if (!pai.has(no)) pai.set(no, no); pai.set(raiz(w), raiz(no)); } else if (obj && indice.has(obj)) pontas.push([w, indice.get(obj)]);
    }
  }
  for (const [w, i] of pontas) { const r = raiz(w); if (!redes.has(r)) redes.set(r, { fio: w, comps: new Set() }); redes.get(r).comps.add(i); }

  // Poucos componentes na rede: uma ligação para cada par. Muitos (alimentação, barramento): só o suficiente para ligar todos pelo caminho mais curto — senão vira um emaranhado.
  const porPar = new Map(); const edges = []; const edgeWires = [];
  const liga = (a, b, fio) => { const k = a < b ? `${a}-${b}` : `${b}-${a}`; if (porPar.has(k)) { edgeWires[porPar.get(k)].push(fio); return; } porPar.set(k, edges.length); edges.push([a, b]); edgeWires.push([fio]); };
  for (const { fio, comps } of redes.values()) {
    const l = [...comps]; if (l.length < 2) continue;
    if (l.length <= 4) { for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) liga(l[i], l[j], fio); continue; }
    const melhor = l.map(() => ({ d: Infinity, de: -1 })); const fora = new Set(l.map((_, i) => i)); let atual = 0; fora.delete(0);
    while (fora.size) {
      const a = components[l[atual]]; let prox = -1;
      for (const i of fora) { const b = components[l[i]]; const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y); if (d < melhor[i].d) { melhor[i].d = d; melhor[i].de = atual; } if (prox < 0 || melhor[i].d < melhor[prox].d) prox = i; }
      liga(l[melhor[prox].de], l[prox], fio); fora.delete(prox); atual = prox;
    }
  }
  _vmAdjacencia = { objetos: engine.objects, chave, components, edges, edgeWires }; return _vmAdjacencia;
}

// -----------------------------------------------------------------------
// 1. Barra inferior (mode bar) — estilo alternador de modo do Blender.
// -----------------------------------------------------------------------

const VIEW_MODE_LIST = [
  { id: '2d', label: '2D (padrão)', icon: '▦' },
  { id: 'board', label: 'Placa', icon: '⌗' },
  { id: '3d', label: '3D', icon: '◈' },
  { id: 'blocks', label: 'Diagrama de blocos', icon: '▭' },
];

let _vmActiveMode = '2d';
let _vmActiveOverlay = null; // { close() } do overlay atualmente aberto, se houver

/**
 * Cria a barra inferior de modos e a acopla no <body>. Chamado uma única vez
 * (ver main.js, com try/catch) — cliques nos botões abrem/fecham os overlays
 * de cada modo (ver openViewModeOverlay, abaixo); o botão "2D" só fecha
 * qualquer overlay aberto, devolvendo à grade normal.
 */
function initViewModes(engine) {
  if (document.querySelector('.vm-mode-bar')) return; // já iniciado (ex.: chamada duplicada)

  const bar = document.createElement('div');
  bar.className = 'vm-mode-bar';

  const buttons = new Map();
  VIEW_MODE_LIST.forEach((mode) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vm-mode-btn';
    btn.innerHTML = `<span class="vm-mode-icon">${mode.icon}</span><span class="vm-mode-label">${mode.label}</span>`;
    btn.title = mode.label;
    btn.addEventListener('click', () => _vmSelectMode(engine, mode.id, buttons));
    bar.appendChild(btn);
    buttons.set(mode.id, btn);
  });
  buttons.get('2d').classList.add('vm-mode-btn-active');

  // v0.194: o rodapé voltou a ter SÓ os 4 modos de visualização (pedido do
  // usuário). Simular/Pausar, "Trilhas…" e "📈 FPS" foram para o cabeçalho
  // de cada modo (ver vmControlesExtras, logo abaixo); "Testes" e o cartão do
  // FPS também ficam em Configurações › Apresentação e ajuda. No 2D, a
  // simulação continua na barra lateral e a pausa, no HUD.
  document.body.appendChild(bar);
}

/**
 * Controles que valem para todas as visualizações, colocados no cabeçalho de
 * um modo (Placa/3D/Blocos): Simular, Pausar/Continuar e, se pedido,
 * "Trilhas…" (só faz sentido na Placa e no 3D) e "📈 FPS". Pausada, a
 * simulação fica congelada e os estados podem ser observados em qualquer
 * modo. Devolve { destruir() } para quem fechar o modo.
 */
function vmControlesExtras(container, engine, opcoes) {
  const op = opcoes || {};
  if (!document.getElementById('vmx-css')) {
    const st = document.createElement('style');
    st.id = 'vmx-css';
    st.textContent = '.vmx-btn{height:24px;padding:0 10px;border-radius:4px;border:1px solid rgba(255,255,255,0.2);background:#2a2a2a;color:#ddd;font-size:12px;cursor:pointer}'
      + '.vmx-btn:hover{background:#383838}.vmx-btn.ativo{background:#e8a33d;color:#1e1e1e;border-color:#e8a33d;font-weight:600}';
    document.head.appendChild(st);
  }
  const classe = op.classe || 'vmx-btn';
  const ativa = op.classeAtiva || 'ativo';
  const criados = [];
  const extra = (texto, title, onClick) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = classe;
    btn.textContent = texto;
    btn.title = title;
    btn.addEventListener('click', onClick);
    container.appendChild(btn);
    criados.push(btn);
    return btn;
  };
  const bar = container; // (os blocos abaixo vieram do rodapé)
  void bar;

  const simBtn = extra('', '', () => {
    // Passa pelo mesmo botão da barra lateral, para os dois ficarem sempre de acordo.
    const tool = typeof toolbar !== 'undefined' && toolbar.tools.find((t) => t.id === 'toggle-simulation');
    if (tool && typeof toolbar._onToolButtonClick === 'function') toolbar._onToolButtonClick(tool);
    else engine.simulationActive = !engine.simulationActive;
    engine._simDirty = true;
    syncSim();
  });
  const pauseBtn = extra('', '', () => {
    window._simulationPaused = !window._simulationPaused;
    window.dispatchEvent(new Event('rele-pausa'));
    syncSim();
  });
  function syncSim() {
    const on = !!engine.simulationActive;
    const paused = !!window._simulationPaused;
    simBtn.textContent = on ? '■ Parar simulação' : '▶ Simular';
    simBtn.title = on ? 'Desliga a simulação (vale para todas as visualizações)' : 'Liga a simulação (vale para todas as visualizações)';
    simBtn.classList.toggle(ativa, on);
    pauseBtn.textContent = paused ? '▶ Continuar' : '❚❚ Pausar';
    pauseBtn.title = paused ? 'Continua a simulação de onde parou' : 'Congela a simulação: os estados (ligado/desligado, relés, trilhas energizadas) ficam parados na tela, em qualquer visualização';
    pauseBtn.classList.toggle(ativa, paused);
    pauseBtn.disabled = !on;
    pauseBtn.style.opacity = on ? '' : '0.45';
  }
  syncSim();
  window.addEventListener('rele-pausa', syncSim);
  const timer = setInterval(syncSim, 500); // a simulação também é ligada/desligada pela barra lateral

  // "Trilhas…" (só na Placa e no 3D): espessura e cantos das trilhas, mais o
  // destaque das trilhas energizadas e os níveis lógicos 0/1.
  let trilhasPanel = null;
  let trilhasBtn = null;
  if (op.trilhas) trilhasBtn = extra('∿ Trilhas…', 'Trilhas da Placa e do 3D: espessura, cantos, destaque das energizadas e níveis lógicos 0/1', () => {
    if (trilhasPanel) { trilhasPanel.remove(); trilhasPanel = null; trilhasBtn.classList.remove(ativa); return; }
    const settings = typeof appSettings !== 'undefined' ? appSettings : null;
    if (!settings) return;
    trilhasBtn.classList.add(ativa);
    trilhasPanel = document.createElement('div');
    const topoPainel = (container.getBoundingClientRect().bottom || 80) + 6;
    trilhasPanel.style.cssText = `position:fixed;left:50%;top:${topoPainel}px;transform:translateX(-50%);z-index:2650;display:flex;gap:14px;align-items:center;`
      + 'padding:8px 12px;background:rgba(24,24,24,0.97);border:1px solid rgba(232,163,61,0.6);border-radius:6px;color:#ddd;font:12px sans-serif';
    const field = (label, title, el) => {
      const lb = document.createElement('label');
      lb.title = title;
      lb.style.cssText = 'display:flex;align-items:center;gap:6px';
      lb.appendChild(document.createTextNode(label));
      lb.appendChild(el);
      trilhasPanel.appendChild(lb);
    };
    const css = 'height:22px;background:#1a1a1a;color:#ddd;border:1px solid rgba(255,255,255,0.18);border-radius:3px;font-size:12px';
    const width = document.createElement('input');
    width.type = 'number'; width.min = '0.5'; width.max = '20'; width.step = '0.5';
    width.value = Number(settings.boardTrackWidth) || 2.5;
    width.style.cssText = `${css};width:60px`;
    width.addEventListener('change', () => {
      settings.boardTrackWidth = Math.max(0.5, Math.min(20, Number(width.value) || 2.5));
      width.value = settings.boardTrackWidth;
    });
    field('Espessura', 'Espessura da trilha na Placa e no 3D, em unidades da grade (padrão 2,5)', width);
    const join = document.createElement('select');
    join.style.cssText = css;
    [['round', 'Arredondados'], ['bevel', 'Chanfrados'], ['miter', 'Retos (quina viva)']].forEach(([v, t]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = t; join.appendChild(o);
    });
    join.value = settings.boardTrackJoin || 'round';
    join.addEventListener('change', () => { settings.boardTrackJoin = join.value; });
    field('Cantos', 'Formato das quinas da trilha na Placa e no 3D', join);
    const cfg3d = typeof V3D_CFG !== 'undefined' ? V3D_CFG : null;
    if (cfg3d) {
      const energy = document.createElement('input');
      energy.type = 'checkbox';
      energy.checked = !!cfg3d.energia;
      energy.addEventListener('change', () => { cfg3d.energia = energy.checked; });
      field('Destacar energizadas', 'Na Placa e no 3D, trilha com tensão fica acesa, e o relé com a bobina energizada ganha uma moldura acesa', energy);
      const levels = document.createElement('input');
      levels.type = 'checkbox';
      levels.checked = !!cfg3d.niveis;
      levels.addEventListener('change', () => { cfg3d.niveis = levels.checked; });
      field('Níveis 0/1', 'Na Placa e no 3D, um "1" ou "0" flutua sobre cada trilha e cada relé', levels);
    }
    trilhasPanel.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(trilhasPanel);
  });

  // "📈 FPS": o cartão do FPS (gráfico ao vivo + "Aplicar otimização") — ver js/nucleo/auto-desempenho.js.
  if (op.fps && typeof OtimizadorFPS !== 'undefined') {
    extra('📈 FPS', 'Cartão do FPS: gráfico ao vivo, o que pode ser aliviado e o botão "Aplicar otimização" (vale para a visualização aberta agora)',
      () => OtimizadorFPS.mostrarCartao());
  }

  return {
    destruir() {
      clearInterval(timer);
      window.removeEventListener('rele-pausa', syncSim);
      if (trilhasPanel) trilhasPanel.remove();
      criados.forEach((b) => b.remove());
    },
  };
}

/** Com um modo aberto, as janelas flutuantes (HUD, depuração, minimapa) descem para não cobrir os botões do cabeçalho dele. */
let _vmTimerPaineis = 0;
function _vmAfastarPaineis(ligar) {
  clearInterval(_vmTimerPaineis);
  const ajustar = () => {
    const h = ligar && document.querySelector('.vm-overlay-header'); const limite = h ? h.getBoundingClientRect().bottom + 6 : 0;
    for (const p of window._floatingPanelsForMagnet || []) {
      if (!p.isConnected || p.offsetParent === null && getComputedStyle(p).display === 'none') continue;
      const atual = p._vmMargem || 0; const falta = Math.max(0, Math.round(limite - (p.getBoundingClientRect().top - atual)));
      if (falta !== atual) { p._vmMargem = falta; p.style.marginTop = falta ? `${falta}px` : ''; }
    }
  };
  ajustar(); if (ligar) _vmTimerPaineis = setInterval(ajustar, 400); // o cabeçalho pode quebrar em duas linhas, e a pessoa pode arrastar as janelas
}

function _vmSelectMode(engine, modeId, buttons) {
  if (modeId === _vmActiveMode) return;
  setTimeout(() => _vmAfastarPaineis(_vmActiveMode !== '2d'), 0);
  buttons.forEach((btn, id) => btn.classList.toggle('vm-mode-btn-active', id === modeId));
  if (_vmActiveOverlay) {
    _vmActiveOverlay.close();
    _vmActiveOverlay = null;
  }
  _vmActiveMode = modeId;
  if (modeId === '2d') return; // só fechar o overlay já basta

  // v0.191: "3D" e "Placa" em WebGL (three.js — ver js/visualizacao/
  // view3d-three.js). A Placa é a mesma cena vista de cima, sem perspectiva.
  // Se o three.js ou o WebGL não estiverem disponíveis, cai nos modos de
  // sempre (canvas 2D, logo abaixo) — o app nunca fica sem esses modos.
  if ((modeId === '3d' || modeId === 'board') && typeof openThreeView === 'function'
    && !(typeof appSettings !== 'undefined' && appSettings.view3dLegacy)) {
    try {
      _vmActiveOverlay = openThreeView(engine, {
        topo: modeId === 'board',
        onFail: (err) => {
          if (_vmActiveMode !== modeId) return; // já trocou de modo enquanto carregava
          if (typeof notificationCenter !== 'undefined' && notificationCenter) {
            notificationCenter.notify(`3D em WebGL indisponível (${(err && err.message) || err}) — usando o modo antigo.`);
          }
          try {
            _vmActiveOverlay = openViewModeOverlay(engine, modeId);
          } catch (err2) {
            _vmActiveOverlay = null;
            _vmActiveMode = '2d';
            buttons.forEach((btn, id) => btn.classList.toggle('vm-mode-btn-active', id === '2d'));
          }
        },
      });
      return;
    } catch (err) { /* segue para o modo antigo, abaixo */ }
  }

  try {
    _vmActiveOverlay = openViewModeOverlay(engine, modeId);
  } catch (err) {
    if (typeof notificationCenter !== 'undefined' && notificationCenter) {
      notificationCenter.notify(`Modo de visualização "${modeId}" falhou ao abrir: ${(err && err.message) || err} — voltando ao 2D.`);
    }
    _vmActiveMode = '2d';
    buttons.forEach((btn, id) => btn.classList.toggle('vm-mode-btn-active', id === '2d'));
  }
}

/**
 * Monta o overlay (canvas cheio + cabeçalho) do modo pedido e devolve
 * { close() }. Cada modo (board/3d/blocks) é totalmente independente — um
 * erro dentro do loop de um deles é pego e reportado sem afetar os outros
 * nem a barra em si (ver o try/catch dentro de cada _vmRenderXxx chamado a
 * partir do loop comum "startLoop", abaixo).
 */
function openViewModeOverlay(engine, modeId) {
  const overlay = document.createElement('div');
  overlay.className = 'vm-overlay';
  const canvas = document.createElement('canvas');
  canvas.className = 'vm-canvas';
  overlay.appendChild(canvas);
  document.body.appendChild(overlay);
  const ctx = canvas.getContext('2d');

  // Altura do cabeçalho MEDIDA de verdade (getBoundingClientRect), em vez de
  // um número fixo (44px) chutado — correção do bug relatado pelo usuário
  // ("o botão 'Alternar sólido/malha' acabou por ficar em baixo da barra
  // superior"): o cabeçalho tem 3 pedaços de texto/botão numa linha só
  // (".vm-overlay-header", style.css, agora com "flex-wrap: wrap") — em
  // janelas mais estreitas ele quebra para uma 2ª linha e fica MAIS ALTO
  // que os 44px fixos que o canvas assumia como topo, fazendo o canvas
  // (que começava exatamente em 44px) cobrir a parte de baixo do próprio
  // cabeçalho, escondendo o botão atrás dele. Agora o canvas sempre começa
  // exatamente onde o cabeçalho termina, não importa quantas linhas ele
  // ocupe.
  function resize() {
    // v0.191: "bottom" (e não "height") — o cabeçalho agora começa ABAIXO da
    // faixa fixa do topo (#app-header), então o canvas precisa começar onde
    // o cabeçalho TERMINA na tela, não só na altura dele.
    const headerRect = header.getBoundingClientRect();
    const headerHeight = headerRect.bottom || headerRect.height || 44;
    canvas.style.top = `${headerHeight}px`;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight - headerHeight - 54; // 54 ≈ altura da barra inferior (.vm-mode-bar) + folga
  }
  window.addEventListener('resize', resize);

  // Estados de câmera PRÓPRIOS de cada modo (nunca mexem em engine.camera —
  // isolamento total do editor de verdade) — agora vêm de "_vmCameraStates"
  // (ver acima), um objeto PERSISTENTE por modo, em vez de nascerem do zero
  // a cada abertura (task #308/#278: preservar câmera/zoom por modo). Todo
  // o resto deste arquivo já só MUTA propriedades destes objetos (nunca os
  // reatribui), então apontar para o objeto guardado, em vez de um literal
  // novo, é suficiente — nenhuma outra mudança necessária.
  const flat = _vmCameraStates[modeId] || (_vmCameraStates[modeId] = { x: 0, y: 0, scale: 1 }); // usado por "board"/"blocks" (pan/zoom 2D comuns)
  // usado por "3d" — navegação estilo Blender (ver mousedown/mousemove/wheel/
  // keydownHandler abaixo): "ortho" alterna a projeção entre perspectiva
  // (padrão) e uma aproximação ortográfica (Numpad 5, ver project() em
  // _vmRender3D).
  const orbit = _vmCameraStates['3d'];
  // Alterna wireframe/sólido — agora também vale para o "Diagrama de blocos"
  // (pedido do usuário: "faça o mesmo" — mesmo botão lá também), onde
  // "sólido" é o desenho de sempre (caixa preenchida) e "malha" desenha só o
  // contorno; por isso o Diagrama de blocos já começa como "sólido" (mantém
  // a aparência de sempre até a pessoa alternar), diferente do 3D que já
  // começava em modo malha por padrão.
  let solidMode = modeId === 'blocks';
  // Seleção de caixas no "Diagrama de blocos" (pedido do usuário: "do mesmo
  // jeito que tem o 'montar componente'") — um Set com os componentes DE
  // VERDADE (as mesmas referências de engine.objects, não cópias) escolhidos
  // por clique/Shift+clique (ver "click" do canvas, abaixo, e
  // _vmBlocksHitTest); o botão "Montar componente" no cabeçalho (ver mais
  // abaixo) chama buildCompositeComponent (composite-component.js) direto
  // com essa seleção, exatamente como o menu de botão direito da grade 2D
  // normal faz.
  const blocksSelection = new Set();
  let updateAssembleButton = () => {}; // substituída depois de criar o botão (ver header, abaixo)

  // "Ferramentas habilitadas no Diagrama de blocos" (pedido do usuário: só
  // Mãozinha/Selecionar/Mover/Desfazer/Refazer/Histórico/Configurações/
  // "Ativar simulação" — ver o toolbar próprio montado no cabeçalho, mais
  // abaixo, só para modeId === 'blocks') — 'hand' (padrão, arrastar
  // pan/zoom) | 'select' (clique escolhe caixa(s), igual a sempre) | 'move'
  // (arrastar uma caixa selecionada move o componente DE VERDADE na grade
  // — ver mousedown/mousemove abaixo). Os outros dois modos (board/3d) não
  // têm este conceito de "ferramenta": continuam só com pan/zoom/órbita,
  // do jeito que já eram.
  let blockToolMode = 'hand';
  let updateBlockToolButtons = () => {}; // substituída ao criar os botões (ver header, abaixo)
  // Estado do arrasto de caixa(s) em andamento (ferramenta "Mover", só no
  // Diagrama de blocos) — grava a posição ORIGINAL (mundo) de cada
  // componente selecionado no instante do mousedown, pra recalcular o
  // delta a cada quadro a partir do ponto de agarre (mesma técnica usada
  // pelo arrasto de grupo da grade 2D normal, MoveComponentTool.
  // _groupDragging, tools.js) — evita acúmulo de erro de arredondamento.
  let movingBlocks = null; // { grabWorldX, grabWorldY, originals: [{obj, x, y}, ...] }

  // Modo "Inspecionar" (task #355): 1ª pessoa dentro do modo 3D — WASD anda,
  // o mouse olha em volta continuamente (pointer lock, sem precisar segurar
  // nenhum botão — diferente do arrasto de órbita normal), Espaço pula, Esc
  // sai e devolve EXATAMENTE a câmera orbital de antes (alvo/rotação/
  // distância/ortográfico, salvos em "inspect.savedOrbit" ao entrar). Só
  // existe quando modeId === '3d'; "orbit.collideEnabled" (menu "Menu 3D...",
  // ver header abaixo) liga/desliga a colisão do "personagem" com as caixas
  // dos componentes — desligada por padrão (atravessa tudo, como um
  // "fantasma", jeito mais simples de simplesmente passear pela cena).
  const INSPECT_EYE_HEIGHT = 45; // altura da câmera acima do chão (y=0), unidade de mundo — referência: uma caixa típica de componente tem ~40-60 de altura
  const INSPECT_MOVE_SPEED = 220; // unidades de mundo por segundo
  const INSPECT_JUMP_VELOCITY = 260;
  const INSPECT_GRAVITY = 700;
  const INSPECT_MOUSE_SENSITIVITY = 0.0022;
  const INSPECT_PLAYER_RADIUS = 14; // só usado quando orbit.collideEnabled está ligado
  const inspect = {
    active: false,
    x: 0, y: 0, z: 0, // y = altura do PÉ do personagem acima do chão (0 = no chão)
    yaw: 0, pitch: 0,
    velY: 0,
    savedOrbit: null,
    // Caixa em cima da qual o personagem estava parado ANTES do quadro atual
    // (task #406) — usada só no "teste 3D" da colisão para isentar essa
    // caixa específica de virar parede lateral enquanto ele sai/desce dela
    // sem pular (ver _vmInspectGroundBoxAt/_vmInspectCollides, acima, e o
    // uso em frame(), mais abaixo). Zerada ao entrar/sair do Inspecionar.
    perchBox: null,
  };
  const inspectKeys = new Set();
  // "Correr" segurando Shift (pedido do usuário: "quando se segura o shift,
  // se move mais rápido") — booleano simples (não precisa ir no "inspectKeys"
  // genérico, já que nada mais consulta esse conjunto por fora do loop de
  // WASD) atualizado pelos MESMOS keydown/keyup abaixo; multiplica o passo do
  // andar em "frame()" (ver INSPECT_RUN_MULTIPLIER, uso mais abaixo).
  let inspectShiftHeld = false;
  const INSPECT_RUN_MULTIPLIER = 2.2;
  // "Pular sem parar" segurando Espaço (pedido do usuário): antes o pulo era
  // disparado direto no "keydown" do Espaço, que depende do auto-repeat do
  // SO/navegador para continuar dando pulos enquanto a tecla fica segurada —
  // isso NÃO é confiável (a maioria dos SOs só faz auto-repeat de UMA tecla
  // por vez; apertar e soltar W/A/S/D no meio interrompe silenciosamente o
  // auto-repeat do Espaço, exigindo soltar e segurar de novo — não é
  // limitação de hardware, é só um jeito frágil de checar "tecla segurada").
  // Agora o Espaço vira um estado persistente (igual "inspectShiftHeld",
  // acima) e quem decide pular é o loop de física a cada quadro (ver
  // "frame()", mais abaixo) — assim continua pulando sem parar enquanto o
  // Espaço estiver fisicamente pressionado, não importa o que aconteça com
  // as outras teclas.
  let inspectSpaceHeld = false;
  let inspectMessageEl = null;
  // Painel do "Menu 3D..." (montado mais abaixo, só quando modeId==='3d') —
  // guardado aqui, em escopo de fora, pra "close()" (também mais abaixo)
  // conseguir removê-lo do <body> ao encerrar o overlay (ver por quê ele
  // vive fora de ".vm-overlay" no comentário junto de "vm3dMenuPanel.style.
  // zIndex", logo abaixo).
  let vm3dMenuPanel = null;

  function _vmInspectShowMessage(text) {
    if (!inspectMessageEl) {
      inspectMessageEl = document.createElement('div');
      inspectMessageEl.style.position = 'fixed';
      inspectMessageEl.style.left = '50%';
      inspectMessageEl.style.top = '70px';
      inspectMessageEl.style.transform = 'translateX(-50%)';
      inspectMessageEl.style.background = 'rgba(20,20,24,0.9)';
      inspectMessageEl.style.border = '1px solid rgba(255,255,255,0.18)';
      inspectMessageEl.style.borderRadius = '6px';
      inspectMessageEl.style.padding = '8px 16px';
      inspectMessageEl.style.color = '#eee';
      inspectMessageEl.style.fontFamily = 'sans-serif';
      inspectMessageEl.style.fontSize = '13px';
      // z-index MAIOR que o do HUD (2600) e anexado direto no <body> — mesmo
      // motivo do "Menu 3D..." (ver comentário lá): dentro de ".vm-overlay"
      // (que tem seu próprio z-index/stacking context, style.css) nenhum
      // z-index de filho competeria contra o HUD de fora.
      inspectMessageEl.style.zIndex = '2650';
      inspectMessageEl.style.pointerEvents = 'none';
      document.body.appendChild(inspectMessageEl);
    }
    inspectMessageEl.textContent = text;
    inspectMessageEl.style.display = 'block';
    clearTimeout(_vmInspectShowMessage._t);
    _vmInspectShowMessage._t = setTimeout(() => { if (inspectMessageEl) inspectMessageEl.style.display = 'none'; }, 3200);
  }

  // "Apresente os botões que se podem apertar" (pedido do usuário) — ao
  // contrário do aviso acima (some sozinho depois de alguns segundos), esta
  // legenda fica FIXA na tela o tempo TODO enquanto o Inspecionar estiver
  // ativo (canto inferior esquerdo, fora do caminho da mira/HUD/Menu 3D),
  // listando cada tecla e o que ela faz — some junto com o modo ao sair
  // (_vmExitInspect, abaixo).
  let inspectHintsEl = null;
  function _vmShowInspectHints() {
    if (!inspectHintsEl) {
      inspectHintsEl = document.createElement('div');
      inspectHintsEl.style.position = 'fixed';
      inspectHintsEl.style.left = '14px';
      inspectHintsEl.style.bottom = '14px';
      inspectHintsEl.style.background = 'rgba(20,20,24,0.85)';
      inspectHintsEl.style.border = '1px solid rgba(255,255,255,0.16)';
      inspectHintsEl.style.borderRadius = '6px';
      inspectHintsEl.style.padding = '8px 12px';
      inspectHintsEl.style.color = '#ccc';
      inspectHintsEl.style.fontFamily = 'sans-serif';
      inspectHintsEl.style.fontSize = '12px';
      inspectHintsEl.style.lineHeight = '1.6';
      // Mesmo z-index do restante do "kit" do Inspecionar/Menu 3D (ver
      // comentário grande em "vm3dMenuPanel.style.zIndex", mais abaixo) —
      // anexado direto no <body> pelo mesmo motivo (".vm-overlay" tem seu
      // próprio stacking context).
      inspectHintsEl.style.zIndex = '2650';
      inspectHintsEl.style.pointerEvents = 'none';
      inspectHintsEl.innerHTML = [
        '<b>W A S D</b> — Andar',
        '<b>Mouse</b> — Olhar em volta',
        '<b>Espaço</b> — Pular',
        '<b>Shift</b> — Correr',
        '<b>Esc</b> — Sair do Inspecionar',
      ].map((line) => `<div>${line}</div>`).join('');
      document.body.appendChild(inspectHintsEl);
    }
    inspectHintsEl.style.display = 'block';
  }
  function _vmHideInspectHints() {
    if (inspectHintsEl) inspectHintsEl.style.display = 'none';
  }

  /** Compara dois "retratos" da câmera orbital campo a campo — usado para saber se ela mudou desde a última vez que saiu do Inspecionar. */
  function _vmOrbitSnapshotEquals(a, b) {
    if (!a || !b) return false;
    return a.targetX === b.targetX && a.targetY === b.targetY
      && a.rotationX === b.rotationX && a.rotationY === b.rotationY
      && a.distance === b.distance;
  }

  function _vmEnterInspect() {
    if (modeId !== '3d' || inspect.active) return;
    inspect.savedOrbit = {
      targetX: orbit.targetX, targetY: orbit.targetY,
      rotationX: orbit.rotationX, rotationY: orbit.rotationY,
      distance: orbit.distance, ortho: orbit.ortho,
    };

    // "Iniciar inspeção com a perspectiva da câmera" (menu 3D, checkbox
    // "inspectCameraStartCheckbox" acima) — pedido do usuário: por padrão,
    // entrar no Inspecionar começa exatamente de onde a câmera orbital
    // estava (caindo até o chão se ela estivesse mais alta — ver o "else"
    // abaixo, que deixa "inspect.y" positivo pra gravidade cuidar sozinha,
    // no loop de física em "frame()"), preservando a perspectiva do
    // Inspecionar em si entre entradas/saídas ENQUANTO a câmera não mudar.
    const currentCameraSnapshot = {
      targetX: orbit.targetX, targetY: orbit.targetY,
      rotationX: orbit.rotationX, rotationY: orbit.rotationY,
      distance: orbit.distance,
    };
    const useCameraPerspective = orbit.startInspectWithCameraPerspective !== false;
    const cameraUnchangedSinceLastSave = useCameraPerspective
      && orbit.inspectSavedPose
      && _vmOrbitSnapshotEquals(currentCameraSnapshot, orbit.inspectCameraSnapshotAtSave);

    if (cameraUnchangedSinceLastSave || (!useCameraPerspective && orbit.inspectSavedPose)) {
      // Câmera não mudou (ou a opção está desligada, e já existe uma
      // posição de antes): retoma exatamente onde o "personagem" tinha
      // ficado, sem resetar nada.
      inspect.x = orbit.inspectSavedPose.x;
      inspect.y = orbit.inspectSavedPose.y;
      inspect.z = orbit.inspectSavedPose.z;
      inspect.yaw = orbit.inspectSavedPose.yaw;
      inspect.pitch = orbit.inspectSavedPose.pitch;
    } else if (useCameraPerspective) {
      // Câmera mudou (ou é a primeira vez): a perspectiva do Inspecionar
      // nasce da posição de VERDADE da câmera orbital agora (mesma conta de
      // "camPos" em _vmRender3D — eye = rotação de (0,0,-distance) pelos
      // dois eixos da órbita), não só do alvo — reflete rotação/distância
      // também, não só o "pivô". A altura (y) fica como a diferença entre
      // essa posição e a altura do "olho" do Inspecionar (INSPECT_EYE_HEIGHT)
      // — se der positivo (câmera mais alta que o chão), a gravidade no
      // loop de física ("frame()", mais abaixo) já cuida de fazer cair até
      // zero sozinha, sem nenhum código extra aqui.
      const eye = _vm3dRotateX(_vm3dRotateY({ x: 0, y: 0, z: -orbit.distance }, orbit.rotationY), orbit.rotationX);
      const orbitEyeY = 140; // mesmo valor fixo usado em _vmRender3D (eyeY quando "fps" é null)
      inspect.x = orbit.targetX + eye.x;
      inspect.z = orbit.targetY + eye.z;
      inspect.y = Math.max(0, (orbitEyeY + eye.y) - INSPECT_EYE_HEIGHT);
      inspect.yaw = orbit.rotationY;
      inspect.pitch = Math.max(-1.4, Math.min(1.4, orbit.rotationX));
    } else {
      // Opção desligada e ainda não existe nenhuma posição salva: origem,
      // olhando para frente, no chão.
      inspect.x = 0;
      inspect.z = 0;
      inspect.y = 0;
      inspect.yaw = 0;
      inspect.pitch = 0;
    }
    inspect.velY = 0;
    inspect.perchBox = null; // task #406: zera ao (re)entrar no Inspecionar
    inspect.active = true;
    inspectKeys.clear();
    inspectShiftHeld = false; // trava zerada — sem depender de um "keyup" perdido de uma vez anterior
    inspectSpaceHeld = false; // idem, para o Espaço (ver "pular sem parar", acima)
    // "Cursor infinito" no Inspecionar (pedido do usuário: "ative o cursor
    // infinito também") — MESMA técnica já usada no arrasto de órbita normal
    // (Pointer Lock API, ver "usingPointerLock" no mousemove do canvas, mais
    // abaixo, e o comentário grande de "cursor sem fim" junto do mousedown):
    // trava o ponteiro do sistema operacional assim que entra no Inspecionar
    // (chamado direto dentro do clique em "Inspecionar", então conta como
    // gesto do usuário para o navegador aceitar) — o cursor visível some e
    // "e.movementX/Y" (usado no mousemove com "inspect.active", abaixo) passa
    // a trazer só o DELTA do movimento, sem nunca esbarrar/travar na borda da
    // tela, então olhar em volta pode continuar por qualquer distância.
    if (canvas.requestPointerLock) {
      try { canvas.requestPointerLock(); } catch (err) { /* segue sem pointer lock */ }
    }
    _vmInspectShowMessage('Modo Inspecionar: WASD anda, mouse olha em volta, Espaço pula, Esc sai');
    _vmShowInspectHints();
    vmRequestRender('inspectEnter');
  }

  function _vmExitInspect() {
    if (!inspect.active) return;
    inspect.active = false;
    inspectKeys.clear();
    inspectShiftHeld = false;
    inspectSpaceHeld = false;
    // Salva a perspectiva do Inspecionar (posição andada + olhar) e o
    // "retrato" da câmera orbital de agora — usados na PRÓXIMA entrada (ver
    // _vmEnterInspect, acima) para decidir se a câmera mudou nesse meio
    // tempo ou se deve preservar exatamente esta perspectiva.
    orbit.inspectSavedPose = {
      x: inspect.x, y: inspect.y, z: inspect.z, yaw: inspect.yaw, pitch: inspect.pitch,
    };
    if (inspect.savedOrbit) {
      orbit.targetX = inspect.savedOrbit.targetX;
      orbit.targetY = inspect.savedOrbit.targetY;
      orbit.rotationX = inspect.savedOrbit.rotationX;
      orbit.rotationY = inspect.savedOrbit.rotationY;
      orbit.distance = inspect.savedOrbit.distance;
      orbit.ortho = inspect.savedOrbit.ortho;
    }
    orbit.inspectCameraSnapshotAtSave = {
      targetX: orbit.targetX, targetY: orbit.targetY,
      rotationX: orbit.rotationX, rotationY: orbit.rotationY,
      distance: orbit.distance,
    };
    if (document.exitPointerLock && document.pointerLockElement === canvas) document.exitPointerLock();
    _vmInspectShowMessage('Saiu do modo Inspecionar — câmera anterior restaurada.');
    _vmHideInspectHints();
    vmRequestRender('inspectExit');
  }

  // O navegador costuma liberar o pointer lock sozinho ao apertar Esc (às
  // vezes ANTES do nosso próprio "keydown" de Esc chegar a disparar) — sem
  // este ouvinte, soltar o mouse desse jeito deixaria "inspect.active" preso
  // em true (WASD continuaria andando, câmera orbital nunca restaurada).
  document.addEventListener('pointerlockchange', () => {
    if (inspect.active && document.pointerLockElement !== canvas) _vmExitInspect();
  });

  let dragging = false;
  let lastPointer = { x: 0, y: 0 };
  // Botão do meio (MMB) não deve abrir o menu de contexto nem disparar o
  // "auto-scroll" nativo do navegador — pedido implícito de replicar a
  // navegação do Blender de verdade (lá, MMB é o botão de navegação
  // principal: arrastar sozinho gira, Shift+arrastar move, Ctrl+arrastar
  // aproxima/afasta). Mantém o botão esquerdo como alternativa (nem todo
  // mouse/trackpad tem botão do meio confortável de usar).
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => {
    // No modo Inspecionar o mouse só olha em volta (ver mousemove, abaixo) —
    // nenhum botão inicia arrasto de órbita/pan/dolly.
    if (inspect.active) return;
    if (e.button === 1) e.preventDefault(); // evita o ícone de auto-scroll do navegador no botão do meio
    lastPointer = { x: e.clientX, y: e.clientY };

    // Ferramenta "Mover" (só Diagrama de blocos — ver blockToolMode acima):
    // mousedown EM CIMA de uma caixa começa a arrastar o(s) componente(s)
    // DE VERDADE selecionado(s) (ou só a caixa clicada, se nada estava
    // selecionado ainda) — não vira "pan" da câmera neste caso. Clicar fora
    // de qualquer caixa continua fazendo pan normalmente (senão a pessoa
    // ficaria sem jeito de navegar com "Mover" ativa).
    if (modeId === 'blocks' && blockToolMode === 'move') {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const hit = _vmBlocksHitTest(engine, flat, canvas, mx, my);
      if (hit) {
        if (!blocksSelection.has(hit)) {
          blocksSelection.clear();
          blocksSelection.add(hit);
          updateAssembleButton();
        }
        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Bloco movido (diagrama de blocos)');
        const originals = Array.from(blocksSelection).map((obj) => ({ obj, x: obj.x, y: obj.y }));
        const worldX = (mx - canvas.width / 2 - flat.x) / flat.scale;
        const worldY = (my - canvas.height / 2 - flat.y) / flat.scale;
        movingBlocks = { grabWorldX: worldX, grabWorldY: worldY, originals };
        return; // não entra no "dragging" de pan abaixo
      }
    }

    dragging = true;
    // "Cursor sem fim" (pedido do usuário): no modo 3D, trava o ponteiro do
    // sistema operacional (Pointer Lock API) enquanto arrasta — o cursor
    // visível some e para de ficar preso nas bordas da tela; os eventos de
    // "mousemove" passam a trazer só o DELTA do movimento (e.movementX/Y),
    // então o gesto pode continuar por qualquer distância, "infinitamente",
    // do mesmo jeito que Blender de verdade (e a maioria dos softwares 3D)
    // faz ao girar/mover a câmera. Sem suporte a Pointer Lock (raríssimo em
    // navegadores modernos), cai de volta no comportamento de sempre
    // (limitado pela borda da tela) — ver "usingPointerLock", abaixo.
    if (modeId === '3d' && canvas.requestPointerLock) {
      try { canvas.requestPointerLock(); } catch (err) { /* segue sem pointer lock */ }
    }
  });
  window.addEventListener('mouseup', () => {
    dragging = false;
    movingBlocks = null;
    if (document.exitPointerLock && document.pointerLockElement === canvas) document.exitPointerLock();
  });
  canvas.addEventListener('mousemove', (e) => {
    // Modo Inspecionar: olhar em volta é CONTÍNUO (pointer lock ligado desde
    // que entrou — ver _vmEnterInspect), não precisa segurar nenhum botão do
    // mouse, diferente do arrasto de órbita normal (que exige "dragging").
    if (inspect.active) {
      const mdx = e.movementX || 0;
      const mdy = e.movementY || 0;
      // Sinais invertidos em relação à 1ª versão (bug relatado pelo usuário:
      // "esquerda e direita e cima e baixo estão invertidos") — conferido
      // contra a convenção já usada por fwdX/fwdZ (movimento WASD, "frame()"
      // abaixo) e rightX/rightZ (pan da órbita, acima): com essa convenção,
      // AUMENTAR "yaw" gira a câmera para a ESQUERDA (não para a direita), e
      // AUMENTAR "pitch" olha para BAIXO (não para cima) — por isso o mouse
      // precisa mover o yaw/pitch no sentido CONTRÁRIO ao que parecia óbvio.
      inspect.yaw -= mdx * INSPECT_MOUSE_SENSITIVITY;
      inspect.pitch = Math.max(-1.5, Math.min(1.5, inspect.pitch + mdy * INSPECT_MOUSE_SENSITIVITY));
      vmRequestRender('inspectLook');
      return;
    }
    if (movingBlocks) {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const worldX = (mx - canvas.width / 2 - flat.x) / flat.scale;
      const worldY = (my - canvas.height / 2 - flat.y) / flat.scale;
      const dxWorld = worldX - movingBlocks.grabWorldX;
      const dyWorld = worldY - movingBlocks.grabWorldY;
      // "Alinhar à grade" (pedido do usuário — ver appSettings.
      // blockDiagramSnapToGrid, settings.js): desligado por padrão (move
      // livre, exatamente como já era); ligado, encaixa cada caixa na mesma
      // grade da simulação principal (reaproveita snapToWorldGrid, tools.js
      // — já respeita appSettings.gridSnapSpacing/gridSnapEnabled sozinha).
      const snapBlocks = typeof appSettings !== 'undefined' && appSettings.blockDiagramSnapToGrid === true
        && typeof snapToWorldGrid === 'function';
      movingBlocks.originals.forEach(({ obj, x, y }) => {
        const rawX = x + dxWorld;
        const rawY = y + dyWorld;
        if (snapBlocks) {
          const snapped = snapToWorldGrid({ x: rawX, y: rawY });
          obj.x = snapped.x;
          obj.y = snapped.y;
        } else {
          obj.x = rawX;
          obj.y = rawY;
        }
      });
      vmRequestRender('dragging');
      return;
    }
    if (!dragging) return;
    const usingPointerLock = document.pointerLockElement === canvas;
    const dx = usingPointerLock ? e.movementX : e.clientX - lastPointer.x;
    const dy = usingPointerLock ? e.movementY : e.clientY - lastPointer.y;
    lastPointer = { x: e.clientX, y: e.clientY };
    if (modeId === '3d') {
      // Checado A CADA "mousemove" (não fixado no instante do "mousedown")
      // — pedido do usuário: "quando segurar o shift", ou seja, soltar/
      // apertar Shift ou Ctrl NO MEIO do próprio arrasto (com o botão do
      // mouse ainda pressionado) troca de ação na hora, igual ao Blender
      // de verdade — sem precisar soltar e clicar de novo.
      if (e.ctrlKey) {
        // Blender: Ctrl+MMB arrastando para cima/baixo aproxima/afasta —
        // mesma sensação de "zoom pela roda", só que pelo arrasto.
        orbit.distance = Math.max(80, Math.min(3000, orbit.distance * (1 + dy * 0.004)));
      } else if (e.shiftKey) {
        // Move o ALVO da câmera orbital no plano XZ (chão) — o "ponto fixo
        // imaginário" ao redor do qual tudo gira (ver comentário na
        // declaração de "orbit", acima) é sempre recalculado a partir de
        // targetX/targetY + distance/rotação, então ele continua "à frente
        // e no meio da câmera" o tempo todo — o pan aqui move ESSE ponto
        // junto com o resto do mundo (pedido do usuário: "quando segurar
        // o shift o mundo todo se desloca, mas o ponto fixo... permanece
        // fixo (a frente e no meio da câmera)" — ou seja, fixo RELATIVO À
        // CÂMERA, não preso a uma coordenada do mundo que nunca muda).
        const panSpeed = orbit.distance * 0.0016;
        const cy = Math.cos(orbit.rotationY);
        const sy = Math.sin(orbit.rotationY);
        const rightX = cy; const rightZ = sy; // direção "direita" na tela, girada por rotationY
        const fwdX = -sy; const fwdZ = cy; // direção "para dentro da tela", girada por rotationY
        orbit.targetX -= (rightX * dx - fwdX * dy) * panSpeed;
        orbit.targetY -= (rightZ * dx - fwdZ * dy) * panSpeed;
      } else {
        // Girar em torno do "ponto fixo imaginário" — SEMPRE o ponto que
        // está agora mesmo à frente/centro da câmera (targetX/targetY),
        // nunca um ponto do mundo "esquecido" de um pan anterior — como
        // rotationX/rotationY/distance são os únicos parâmetros que mudam
        // aqui (targetX/targetY ficam parados), a câmera descreve uma
        // órbita perfeita ao redor desse ponto, que continua projetando
        // exatamente no centro da tela em qualquer ângulo (ver project(),
        // _vmRender3D).
        // v0.191: sinais invertidos (pedido do usuário: "as movimentações
        // horizontal e vertical com o arrastar do mouse estão invertidas").
        orbit.rotationY -= dx * 0.008;
        orbit.rotationX = Math.max(-1.55, Math.min(1.55, orbit.rotationX + dy * 0.008));
      }
    } else {
      flat.x += dx;
      flat.y += dy;
    }
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (modeId === '3d') {
      orbit.distance = Math.max(80, Math.min(3000, orbit.distance * (e.deltaY > 0 ? 1.1 : 0.9)));
    } else {
      // Zoom CENTRADO NO CURSOR (correção do bug relatado pelo usuário: "o
      // zoom do mouse não está centrado no cursor quando é selecionado o
      // modo de visualização 'Placa' e 'Diagrama de blocos'"). Antes, a roda
      // só mudava "flat.scale" sem tocar em "flat.x"/"flat.y" — como
      // toScreen() é "world*scale + canvas.width/2 + flat.x", trocar só a
      // escala faz tudo "crescer/encolher" a partir do CENTRO da tela, não
      // de onde o cursor está. A correção: acha o ponto do MUNDO que está
      // hoje debaixo do cursor (com a escala ANTIGA), troca a escala, e
      // então ajusta flat.x/flat.y para que ESSE MESMO ponto do mundo
      // continue projetando exatamente debaixo do cursor com a escala NOVA
      // — o mesmo truque usado no zoom da grade principal (engine.js).
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const worldX = (mx - canvas.width / 2 - flat.x) / flat.scale;
      const worldY = (my - canvas.height / 2 - flat.y) / flat.scale;
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      flat.scale = Math.max(0.05, Math.min(8, flat.scale * factor));
      flat.x = mx - canvas.width / 2 - worldX * flat.scale;
      flat.y = my - canvas.height / 2 - worldY * flat.scale;
    }
  }, { passive: false });

  // Clique para selecionar caixas no "Diagrama de blocos" (pedido do
  // usuário — ver comentário na declaração de "blocksSelection", acima):
  // clique simples troca a seleção para só aquela caixa; Shift+clique
  // acrescenta/retira da seleção atual, permitindo escolher várias caixas
  // antes de "Montar componente". Um "click" (não "mousedown"/"mousemove")
  // já resolve sozinho a distinção de "foi um clique, não um arrasto" na
  // prática — o navegador só dispara "click" quando mousedown/mouseup caem
  // bem próximos um do outro.
  canvas.addEventListener('click', (e) => {
    if (modeId !== 'blocks') return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hit = _vmBlocksHitTest(engine, flat, canvas, mx, my);
    // Ctrl (ou Cmd) para seleção múltipla — pedido do usuário: "a múltipla
    // seleção deve ser com o ctrl, não com o shift" (mesmo padrão usado na
    // grade principal — ver SelectComponentTool, tools.js — Shift ficava
    // reservado aqui só por acaso, sem nenhum motivo específico).
    const multiKey = e.ctrlKey || e.metaKey;
    if (!hit) {
      if (!multiKey) blocksSelection.clear();
    } else if (multiKey) {
      if (blocksSelection.has(hit)) blocksSelection.delete(hit); else blocksSelection.add(hit);
    } else {
      blocksSelection.clear();
      blocksSelection.add(hit);
    }
    updateAssembleButton();
  });

  // Atalhos do teclado numérico, igual ao Blender (Numpad 1/3/7 + Ctrl =
  // vistas de frente/trás, direita/esquerda, topo/baixo; 4/6/8/2 giram em
  // passos de 15°; 5 alterna entre perspectiva e "ortográfico" — ver
  // project() em _vmRender3D: no modo ortográfico a escala usa só a
  // distância até o alvo, não a profundidade de cada vértice, então nada
  // fica maior/menor por estar mais perto/longe da câmera; "." enquadra
  // tudo que existe na grade). Só ativos com o modo "3D" aberto — ver
  // "keydownHandler", registrado/removido junto do overlay (abaixo).
  function frameAllComponents() {
    const components = _vmVisibleComponents(engine);
    if (!components.length) { orbit.targetX = 0; orbit.targetY = 0; return; }
    let minX = Infinity; let maxX = -Infinity; let minZ = Infinity; let maxZ = -Infinity;
    components.forEach((o) => {
      minX = Math.min(minX, o.x); maxX = Math.max(maxX, o.x);
      minZ = Math.min(minZ, -o.y); maxZ = Math.max(maxZ, -o.y);
    });
    orbit.targetX = (minX + maxX) / 2;
    orbit.targetY = (minZ + maxZ) / 2;
    const span = Math.max(maxX - minX, maxZ - minZ, 200);
    orbit.distance = Math.max(200, Math.min(3000, span * 1.6));
  }
  function keydownHandler(e) {
    if (modeId !== '3d') return;
    // Modo Inspecionar ativo: WASD/Espaço/Esc têm prioridade total — os
    // atalhos de órbita (Numpad, abaixo) não fazem sentido em 1ª pessoa
    // (não há mais "alvo"/"distância" enquanto isto estiver ligado).
    if (inspect.active) {
      if (e.code === 'Escape') { e.preventDefault(); _vmExitInspect(); return; }
      if (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD') {
        inspectKeys.add(e.code);
        e.preventDefault();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        // Só marca o estado "segurado" — quem realmente dispara o pulo (e
        // repete enquanto continuar no chão) é o loop de física em frame(),
        // não depende mais deste evento se repetir (ver comentário junto de
        // "inspectSpaceHeld", acima).
        inspectSpaceHeld = true;
        return;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { inspectShiftHeld = true; return; }
      return;
    }
    const step15 = Math.PI / 12;
    switch (e.code) {
      case 'Numpad1': orbit.rotationY = e.ctrlKey ? Math.PI : 0; orbit.rotationX = 0; break; // frente / trás
      case 'Numpad3': orbit.rotationY = e.ctrlKey ? -Math.PI / 2 : Math.PI / 2; orbit.rotationX = 0; break; // direita / esquerda
      case 'Numpad7': orbit.rotationX = e.ctrlKey ? -1.55 : 1.55; break; // topo / baixo
      case 'Numpad4': orbit.rotationY -= step15; break;
      case 'Numpad6': orbit.rotationY += step15; break;
      case 'Numpad8': orbit.rotationX = Math.max(-1.55, Math.min(1.55, orbit.rotationX + step15)); break;
      case 'Numpad2': orbit.rotationX = Math.max(-1.55, Math.min(1.55, orbit.rotationX - step15)); break;
      case 'Numpad5': orbit.ortho = !orbit.ortho; break; // perspectiva <-> "ortográfico" (ver project(), _vmRender3D)
      case 'NumpadDecimal': frameAllComponents(); break;
      default: return;
    }
    e.preventDefault();
  }
  window.addEventListener('keydown', keydownHandler);
  // "keyup" solta a tecla do conjunto lido a cada quadro pelo loop de
  // movimento do Inspecionar (ver "frame()", abaixo) — sem depender de
  // "keydown" repetido (que o SO atrasa/acelera de forma inconsistente
  // entre navegadores), o andar fica no mesmo ritmo enquanto a tecla
  // estiver fisicamente pressionada.
  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD') inspectKeys.delete(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') inspectShiftHeld = false;
    if (e.code === 'Space') inspectSpaceHeld = false;
  });

  const header = document.createElement('div');
  header.className = 'vm-overlay-header';
  const titleMap = { board: 'Visualização: Placa (PCB)', '3d': 'Visualização: 3D', blocks: 'Visualização: Diagrama de blocos' };
  header.innerHTML = `<span class="vm-overlay-title">${titleMap[modeId] || ''}</span>
    <span class="vm-overlay-hint">${modeId === '3d'
    ? 'Arraste para girar · +Shift move · +Ctrl aproxima/afasta · Roda para zoom · Numpad 1/3/7 = vistas · Numpad . = enquadrar tudo · "Inspecionar" = 1ª pessoa (WASD anda, Espaço pula, Esc sai)'
    : modeId === 'blocks'
      ? 'Mãozinha: arraste move a câmera · Selecionar: clique escolhe caixa(s) (Shift = várias) · Mover: arraste uma caixa selecionada · Roda para zoom (centrado no cursor) · "Montar componente" agrupa a seleção'
      : 'Arraste para mover · Roda para zoom (centrado no cursor)'}</span>`;
  // v0.194: Simular/Pausar (antes no rodapé) no cabeçalho do próprio modo;
  // "Trilhas…" só na Placa e no 3D.
  const vmExtras = typeof vmControlesExtras === 'function'
    ? vmControlesExtras(header, engine, { trilhas: modeId !== 'blocks', fps: true }) : null;
  if (modeId === '3d') {
    const solidBtn = document.createElement('button');
    solidBtn.type = 'button';
    solidBtn.className = 'choice-dialog-btn';
    solidBtn.textContent = 'Alternar sólido/malha';
    solidBtn.addEventListener('click', () => { solidMode = !solidMode; });
    // Pedido do usuário: "no modo 3D, coloque o botão 'Alternar malha/
    // sólido', ainda no cabeçalho, porém do lado esquerdo" — insere como
    // PRIMEIRO filho do cabeçalho (antes do título/dica, que vêm do
    // header.innerHTML acima), em vez de appendChild (que o colocava depois
    // de tudo, à direita/no fim da linha).
    header.insertBefore(solidBtn, header.firstChild);

    // "Inspecionar" (task #355): modo 1ª pessoa — ver _vmEnterInspect/
    // _vmExitInspect, declarados acima, perto do resto do estado do modo 3D.
    const inspectBtn = document.createElement('button');
    inspectBtn.type = 'button';
    inspectBtn.className = 'choice-dialog-btn';
    inspectBtn.textContent = 'Inspecionar';
    inspectBtn.title = 'Modo 1ª pessoa: WASD anda, mouse olha em volta, Espaço pula, Esc sai e volta pra câmera orbital de antes';
    inspectBtn.addEventListener('click', () => _vmEnterInspect());
    header.insertBefore(inspectBtn, solidBtn.nextSibling);

    // "Menu 3D" (pedido do usuário: "vamos fazer um menu, com aspecto visual
    // da janela de desempenho, no 3D... já vamos implementar uma opção de
    // aparecer o pivô ou não") — reaproveita a MESMA classe CSS do painel
    // "Depuração de desempenho" (".hud-perfdebug-panel", ver hud.js/
    // style.css), só com um conteúdo próprio (checkbox "Mostrar pivô" por
    // enquanto — mais opções podem entrar aqui depois). "orbit.showPivot"
    // vive no MESMO objeto persistente por modo (_vmCameraStates['3d']),
    // então sobrevive a fechar/reabrir este overlay, igual à câmera.
    if (orbit.showPivot === undefined) orbit.showPivot = true;
    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'choice-dialog-btn';
    menuBtn.textContent = 'Menu 3D...';
    // Pedido do usuário: "coloque o 'menu 3D...' à esquerda junto com os
    // outros botões" — mesmo tratamento de solidBtn/inspectBtn, acima
    // (insertBefore em vez de appendChild, que colocava no FIM da linha, à
    // direita do título/dica).
    header.insertBefore(menuBtn, inspectBtn.nextSibling);

    const menuPanel = document.createElement('div');
    menuPanel.className = 'hud-perfdebug-panel vm3d-menu-panel';
    menuPanel.style.display = 'none';
    menuPanel.style.position = 'fixed';
    menuPanel.style.right = '10px';
    menuPanel.style.top = '64px';
    // z-index MAIOR que o do HUD (#hud, style.css, 2600) — e, mais
    // importante, anexado direto no <body> (ver overlay.appendChild trocado
    // por document.body.appendChild, mais abaixo) em vez de dentro de
    // ".vm-overlay": ".vm-overlay" tem "position: fixed" + z-index PRÓPRIO
    // (1400, style.css), o que cria um novo "stacking context" — qualquer
    // z-index de um FILHO dela (por maior que seja) só compete contra OUTROS
    // FILHOS dela, nunca contra elementos de fora (como o HUD); por isso o
    // "Menu 3D..." (e os outros painéis fixos do app) ficavam sempre atrás
    // do HUD/painel de depuração/minimapa, não importa o número aqui — bug
    // relatado pelo usuário (tasks #357 e o mesmo de novo depois).
    menuPanel.style.zIndex = '2650';
    vm3dMenuPanel = menuPanel;

    const menuTitleRow = document.createElement('div');
    menuTitleRow.className = 'panel-titlebar';
    const menuTitleLabel = document.createElement('span');
    menuTitleLabel.className = 'panel-titlebar-label';
    menuTitleLabel.textContent = 'Modo 3D';
    menuTitleRow.appendChild(menuTitleLabel);
    const menuCloseBtn = document.createElement('span');
    menuCloseBtn.className = 'panel-titlebar-close';
    menuCloseBtn.textContent = '×';
    menuCloseBtn.title = 'Fechar (reabra pelo botão "Menu 3D..." no cabeçalho)';
    menuCloseBtn.addEventListener('click', () => { menuPanel.style.display = 'none'; });
    menuTitleRow.appendChild(menuCloseBtn);
    menuPanel.appendChild(menuTitleRow);
    // Movimentação livre (pedido do usuário: "a janela do menu 3D deve ter
    // movimentação livre, atualmente aparece fixa no canto direito da
    // tela") — reaproveita a MESMA função compartilhada usada pelo HUD/
    // painel de depuração/minimapa (ver _makePanelTitlebarDraggable, hud.js,
    // carregado ANTES deste arquivo no index.html): arrasta pela barra de
    // título inteira ("menuTitleRow", acima), troca "right/top" fixos por
    // "left/top" explícitos no primeiro arrasto, e ignora cliques no "×".
    if (typeof _makePanelTitlebarDraggable === 'function') {
      _makePanelTitlebarDraggable(menuPanel, menuTitleRow);
    }

    const pivotRow = document.createElement('label');
    pivotRow.className = 'hud-perfdebug-row';
    pivotRow.style.cursor = 'pointer';
    const pivotCheckbox = document.createElement('input');
    pivotCheckbox.type = 'checkbox';
    pivotCheckbox.checked = orbit.showPivot !== false;
    pivotCheckbox.addEventListener('change', () => { orbit.showPivot = pivotCheckbox.checked; });
    const pivotLabel = document.createElement('span');
    pivotLabel.className = 'hud-perfdebug-label';
    pivotLabel.textContent = 'Mostrar pivô';
    pivotRow.appendChild(pivotCheckbox);
    pivotRow.appendChild(pivotLabel);
    menuPanel.appendChild(pivotRow);

    // "Colisão do personagem com os objetos da cena" (task #355, pedido do
    // usuário: "opção de habilitar colisão da 'personagem' com objetos da
    // cena", só faz sentido dentro do modo Inspecionar) — desligada por
    // padrão (atravessa tudo, mais simples pra só passear pela cena); ver
    // _vmInspectCollides mais abaixo, chamado no loop de movimento (frame()).
    if (orbit.collideEnabled === undefined) orbit.collideEnabled = false;
    const collideRow = document.createElement('label');
    collideRow.className = 'hud-perfdebug-row';
    collideRow.style.cursor = 'pointer';
    const collideCheckbox = document.createElement('input');
    collideCheckbox.type = 'checkbox';
    collideCheckbox.checked = orbit.collideEnabled === true;
    collideCheckbox.addEventListener('change', () => { orbit.collideEnabled = collideCheckbox.checked; });
    const collideLabel = document.createElement('span');
    collideLabel.className = 'hud-perfdebug-label';
    collideLabel.textContent = 'Inspecionar: colisão com objetos';
    collideRow.appendChild(collideCheckbox);
    collideRow.appendChild(collideLabel);
    menuPanel.appendChild(collideRow);

    // "Teste 2D" x "Teste 3D" da colisão (pedido do usuário): 2D é o
    // comportamento de sempre — cada componente conta como se tivesse
    // altura infinita, então NUNCA dá para ficar em cima dele, só esbarrar
    // de lado (mais barato, sem checar altura a cada quadro). 3D testa a
    // altura de verdade de cada caixa (ver _vmComponentHeight/
    // _vmInspectGroundHeightAt) — dá para pular em cima de uma caixa e ficar
    // de pé nela, mas é um pouco mais caro com muitos componentes na cena
    // (avisado no título do rótulo). Só faz sentido com a colisão ligada.
    if (orbit.collideTestMode !== '2d' && orbit.collideTestMode !== '3d') orbit.collideTestMode = '2d';
    const collideModeRow = document.createElement('label');
    collideModeRow.className = 'hud-perfdebug-row';
    collideModeRow.style.cursor = 'pointer';
    collideModeRow.style.paddingLeft = '20px'; // sub-opção da linha "colisão com objetos", acima
    collideModeRow.title = 'Teste 3D permite ficar em cima de caixas ao pular, mas é um pouco mais pesado com muitos componentes';
    const collideMode3dCheckbox = document.createElement('input');
    collideMode3dCheckbox.type = 'checkbox';
    collideMode3dCheckbox.checked = orbit.collideTestMode === '3d';
    collideMode3dCheckbox.addEventListener('change', () => {
      orbit.collideTestMode = collideMode3dCheckbox.checked ? '3d' : '2d';
    });
    const collideModeLabel = document.createElement('span');
    collideModeLabel.className = 'hud-perfdebug-label';
    collideModeLabel.textContent = 'Teste 3D (permite ficar em cima de caixas)';
    collideModeRow.appendChild(collideMode3dCheckbox);
    collideModeRow.appendChild(collideModeLabel);
    menuPanel.appendChild(collideModeRow);

    // "Iniciar inspeção com a perspectiva da câmera" (pedido do usuário): com
    // ela ligada (padrão), entrar no Inspecionar começa exatamente de onde a
    // câmera orbital estava (caindo até o chão se ela estivesse mais alta —
    // ver _vmEnterInspect) — e, se a câmera NÃO mudar entre uma saída e a
    // entrada seguinte (mesmo que entre/saia várias vezes), a perspectiva do
    // Inspecionar em si (posição andada + olhar) fica preservada, sem
    // "resetar" para a câmera de novo. Desligada: o Inspecionar ignora a
    // câmera orbital por completo, sempre retomando de onde a pessoa deixou
    // o "personagem" da última vez (ou da origem, na primeira vez) — ver
    // _vmEnterInspect/_vmExitInspect.
    if (orbit.startInspectWithCameraPerspective === undefined) orbit.startInspectWithCameraPerspective = true;
    const inspectCameraStartRow = document.createElement('label');
    inspectCameraStartRow.className = 'hud-perfdebug-row';
    inspectCameraStartRow.style.cursor = 'pointer';
    const inspectCameraStartCheckbox = document.createElement('input');
    inspectCameraStartCheckbox.type = 'checkbox';
    inspectCameraStartCheckbox.checked = orbit.startInspectWithCameraPerspective === true;
    inspectCameraStartCheckbox.addEventListener('change', () => {
      orbit.startInspectWithCameraPerspective = inspectCameraStartCheckbox.checked;
    });
    const inspectCameraStartLabel = document.createElement('span');
    inspectCameraStartLabel.className = 'hud-perfdebug-label';
    inspectCameraStartLabel.textContent = 'Iniciar inspeção com a perspectiva da câmera';
    inspectCameraStartRow.appendChild(inspectCameraStartCheckbox);
    inspectCameraStartRow.appendChild(inspectCameraStartLabel);
    menuPanel.appendChild(inspectCameraStartRow);

    // "Distância de renderização" (pedido do usuário: "quando tiver muitos
    // itens, não sobrecarregar o redesenho na tela, podendo diminuir essa
    // distância") — corta (não desenha) qualquer componente cujo centro
    // esteja mais longe da câmera do que este valor, em unidades de mundo
    // (ver uso em _vmRender3D, mais abaixo no arquivo). "0" = sem limite
    // nenhum (padrão, mesmo comportamento de sempre, nenhuma mudança pra
    // quem nunca mexe nisso).
    if (orbit.renderDistance === undefined) orbit.renderDistance = 0;
    const renderDistRow = document.createElement('label');
    renderDistRow.className = 'hud-perfdebug-row';
    const renderDistLabel = document.createElement('span');
    renderDistLabel.className = 'hud-perfdebug-label';
    renderDistLabel.textContent = 'Distância de renderização (0 = sem limite)';
    const renderDistInput = document.createElement('input');
    renderDistInput.type = 'number';
    renderDistInput.min = '0';
    renderDistInput.step = '50';
    renderDistInput.value = String(orbit.renderDistance);
    renderDistInput.style.width = '70px';
    renderDistInput.style.marginLeft = 'auto';
    renderDistInput.addEventListener('change', () => {
      const v = parseFloat(renderDistInput.value);
      orbit.renderDistance = Number.isFinite(v) && v > 0 ? v : 0;
      renderDistInput.value = String(orbit.renderDistance);
    });
    renderDistRow.appendChild(renderDistLabel);
    renderDistRow.appendChild(renderDistInput);
    menuPanel.appendChild(renderDistRow);

    // "Mostrar nomes dos componentes" (pedido do usuário: "vamos definir
    // que seja opcional os nomes aparecerem no 3D") — liga/desliga
    // completamente o desenho do título de cada caixa (ver "box.label" em
    // _vmRender3D, mais abaixo) — ligado por padrão (comportamento de
    // sempre, sem mudança pra quem nunca mexer nisso).
    if (orbit.showLabels === undefined) orbit.showLabels = true;
    const labelsRow = document.createElement('label');
    labelsRow.className = 'hud-perfdebug-row';
    labelsRow.style.cursor = 'pointer';
    const labelsCheckbox = document.createElement('input');
    labelsCheckbox.type = 'checkbox';
    labelsCheckbox.checked = orbit.showLabels !== false;
    const labelsLabelEl = document.createElement('span');
    labelsLabelEl.className = 'hud-perfdebug-label';
    labelsLabelEl.textContent = 'Mostrar nomes dos componentes';
    labelsRow.appendChild(labelsCheckbox);
    labelsRow.appendChild(labelsLabelEl);
    menuPanel.appendChild(labelsRow);

    // "Imprimir os nomes na superfície de cima da caixa" (pedido do
    // usuário: "que quando estiver ativa exibir os texto, eles poderem ser
    // impressos como se estivessem na superfície de cima da caixa, não na
    // tela 2D") — SUBOPÇÃO de "Mostrar nomes...", acima: só faz sentido (e
    // só fica clicável) com os nomes ligados — mesmo padrão de
    // "updateNotifyOnlyRowState"/"form-dialog-row-indented" em settings.js
    // (recuo visual + disable, não escondido). Ver uso em _vmRender3D, mais
    // abaixo, onde a projeção "colada" na face de cima é montada via uma
    // transformação afim simples a partir dos 3 cantos projetados da face.
    if (orbit.labelsOnSurface === undefined) orbit.labelsOnSurface = false;
    const labelsSurfaceRow = document.createElement('label');
    labelsSurfaceRow.className = 'hud-perfdebug-row form-dialog-row-indented';
    labelsSurfaceRow.style.cursor = 'pointer';
    const labelsSurfaceCheckbox = document.createElement('input');
    labelsSurfaceCheckbox.type = 'checkbox';
    labelsSurfaceCheckbox.checked = orbit.labelsOnSurface === true;
    const labelsSurfaceLabelEl = document.createElement('span');
    labelsSurfaceLabelEl.className = 'hud-perfdebug-label';
    labelsSurfaceLabelEl.textContent = 'Imprimir na superfície de cima da caixa';
    labelsSurfaceRow.appendChild(labelsSurfaceCheckbox);
    labelsSurfaceRow.appendChild(labelsSurfaceLabelEl);
    menuPanel.appendChild(labelsSurfaceRow);

    const updateLabelsSurfaceRowState = () => { labelsSurfaceCheckbox.disabled = !labelsCheckbox.checked; };
    labelsCheckbox.addEventListener('change', () => {
      orbit.showLabels = labelsCheckbox.checked;
      updateLabelsSurfaceRowState();
    });
    labelsSurfaceCheckbox.addEventListener('change', () => { orbit.labelsOnSurface = labelsSurfaceCheckbox.checked; });
    updateLabelsSurfaceRowState();

    // "Ponto de referência no centro da tela" (pedido do usuário: "faça um
    // ponto desenhado bem no meio da tela do 3D... coordenadas x = largura/
    // 2 e y = altura/2... ponto de referência da TELA, também deverá ser
    // opcional") — DIFERENTE do pivô da órbita (que é um ponto do MUNDO,
    // "orbit.showPivot" acima, e só existe fora do Inspecionar): este é
    // desenhado direto em coordenadas de TELA/canvas, sempre no centro
    // exato da viewport, nos dois modos (órbita e Inspecionar) — ver uso em
    // _vmRender3D, mais abaixo. Ligado por padrão (recurso novo — a pessoa
    // vê e decide se quer desligar, em vez de ficar escondido sem ninguém
    // notar que existe).
    if (orbit.showScreenCenterDot === undefined) orbit.showScreenCenterDot = true;
    const screenDotRow = document.createElement('label');
    screenDotRow.className = 'hud-perfdebug-row';
    screenDotRow.style.cursor = 'pointer';
    const screenDotCheckbox = document.createElement('input');
    screenDotCheckbox.type = 'checkbox';
    screenDotCheckbox.checked = orbit.showScreenCenterDot !== false;
    screenDotCheckbox.addEventListener('change', () => { orbit.showScreenCenterDot = screenDotCheckbox.checked; });
    const screenDotLabelEl = document.createElement('span');
    screenDotLabelEl.className = 'hud-perfdebug-label';
    screenDotLabelEl.textContent = 'Mostrar ponto de referência no centro da tela';
    screenDotRow.appendChild(screenDotCheckbox);
    screenDotRow.appendChild(screenDotLabelEl);
    menuPanel.appendChild(screenDotRow);

    document.body.appendChild(menuPanel);
    menuBtn.addEventListener('click', () => {
      menuPanel.style.display = menuPanel.style.display === 'none' ? 'block' : 'none';
    });
  }
  if (modeId === 'blocks') {
    // Ferramentas habilitadas no Diagrama de blocos (pedido do usuário: "só
    // deixar habilitadas mãozinha, selecionar, mover, desfazer, refazer,
    // histórico, configurações e 'ativar simulação'") — este overlay é um
    // canvas cheio, próprio, que cobre a barra lateral de verdade (ver
    // .vm-overlay, style.css), então sem isto a pessoa ficava sem NENHUMA
    // dessas ferramentas aqui dentro. Reaproveita as ações/ícones já
    // existentes da barra lateral de verdade (undoManager/settingsAction/
    // engine, todos definidos em main.js, que carrega DEPOIS deste arquivo
    // — só são lidos aqui dentro de funções chamadas em tempo de clique,
    // então já existem quando a pessoa realmente abre este modo).
    const toolsBar = document.createElement('div');
    toolsBar.className = 'vm-blocks-tools';

    const toolButtons = {};
    function makeToolBtn(key, label, iconSvg, onClick, isToggleTool) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vm-blocks-tool-btn';
      btn.title = label;
      btn.innerHTML = iconSvg || `<span>${label}</span>`;
      btn.addEventListener('click', onClick);
      toolsBar.appendChild(btn);
      if (isToggleTool) toolButtons[key] = btn;
      return btn;
    }

    // Mãozinha / Selecionar / Mover — só uma ativa por vez (ver blockToolMode,
    // acima), destacada com a mesma classe usada para o botão ativo na
    // barra lateral de verdade.
    const HAND_ICON_SVG = `<svg viewBox="0 0 24 24" width="18" height="18">
        <path d="M9 11V4.5a1.5 1.5 0 0 1 3 0V11" stroke="#ccc" stroke-width="1.5" fill="none" stroke-linecap="round"/>
        <path d="M12 11V3.5a1.5 1.5 0 0 1 3 0V11" stroke="#ccc" stroke-width="1.5" fill="none" stroke-linecap="round"/>
        <path d="M15 11.5V6a1.5 1.5 0 0 1 3 0v8c0 3.5-2 6.5-6 6.5s-6.5-2-7.5-4.5L3 13a1.4 1.4 0 0 1 2-2l1.5 1.5" stroke="#ccc" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    updateBlockToolButtons = () => {
      Object.keys(toolButtons).forEach((key) => {
        toolButtons[key].classList.toggle('vm-blocks-tool-btn-active', key === blockToolMode);
      });
    };
    makeToolBtn('hand', 'Mãozinha (arrastar move a câmera)', HAND_ICON_SVG, () => { blockToolMode = 'hand'; updateBlockToolButtons(); }, true);
    makeToolBtn('select', 'Selecionar', typeof SELECT_TOOL_ICON_SVG !== 'undefined' ? SELECT_TOOL_ICON_SVG : '', () => { blockToolMode = 'select'; updateBlockToolButtons(); }, true);
    makeToolBtn('move', 'Mover (arrastar uma caixa selecionada move o componente de verdade)', typeof MOVE_TOOL_ICON_SVG !== 'undefined' ? MOVE_TOOL_ICON_SVG : '', () => { blockToolMode = 'move'; updateBlockToolButtons(); }, true);
    updateBlockToolButtons();

    // Desfazer / Refazer / Histórico — reaproveita o MESMO undoManager da
    // grade de verdade (main.js): desfazer/refazer aqui dentro afeta o
    // projeto real, exatamente como se feito na grade normal.
    makeToolBtn('undo', 'Desfazer (Ctrl+Z)',
      '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 8H16a5 5 0 0 1 0 10h-3" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 4 6 8l4 4" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      () => {
        if (typeof undoManager === 'undefined') return;
        if (undoManager.undo()) { if (typeof notificationCenter !== 'undefined' && notificationCenter) notificationCenter.notify('Ação desfeita.'); } else if (typeof notificationCenter !== 'undefined' && notificationCenter) notificationCenter.notify('Nada para desfazer.');
      });
    makeToolBtn('redo', 'Refazer (Ctrl+Shift+Z)',
      '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M17 8H8a5 5 0 0 0 0 10h3" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 4 18 8l-4 4" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      () => {
        if (typeof undoManager === 'undefined') return;
        if (undoManager.redo()) { if (typeof notificationCenter !== 'undefined' && notificationCenter) notificationCenter.notify('Ação refeita.'); } else if (typeof notificationCenter !== 'undefined' && notificationCenter) notificationCenter.notify('Nada para refazer.');
      });
    makeToolBtn('history', 'Histórico',
      '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 7v5l3.5 2" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 12a8 8 0 1 1 2.5 5.8" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 8v4h4" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      () => { if (typeof undoManager !== 'undefined' && typeof showHistoryDialog === 'function') showHistoryDialog(undoManager); });

    // Configurações — mesma janela de sempre (settingsAction, main.js).
    makeToolBtn('settings', 'Configurações',
      '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="3" stroke="#ccc" stroke-width="1.5" fill="none"/><path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M17.7 6.3l-1.6 1.6M7.9 16.1l-1.6 1.6M17.7 17.7l-1.6-1.6M7.9 7.9 6.3 6.3" stroke="#ccc" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>',
      () => { if (typeof settingsAction !== 'undefined' && settingsAction.onInvoke) settingsAction.onInvoke(); });

    // "Ativar simulação" — alterna engine.simulationActive, MESMO estado
    // usado pela grade normal e (agora) pela "animação" das ligações do
    // próprio diagrama de blocos (ver _vmRenderBlocks/appSettings.
    // blockDiagramWireEnergizeAnimation).
    const simBtn = makeToolBtn('simulate', 'Ativar/desativar simulação', `
      <svg viewBox="0 0 24 24" width="18" height="18">
        <polygon points="6,3 6,21 20,12" fill="none" stroke="#8bc34a" stroke-width="1.5" stroke-linejoin="round"/>
      </svg>`,
    () => {
      engine.simulationActive = !engine.simulationActive;
      simBtn.classList.toggle('vm-blocks-tool-btn-active', engine.simulationActive);
      if (typeof notificationCenter !== 'undefined' && notificationCenter) {
        notificationCenter.notify(engine.simulationActive ? 'Simulação ativada.' : 'Simulação desativada.');
      }
      vmRequestRender('simulationActive');
    });
    simBtn.classList.toggle('vm-blocks-tool-btn-active', !!engine.simulationActive);

    header.appendChild(toolsBar);

    // "Montar componente" direto no diagrama de blocos (pedido do usuário:
    // "do mesmo jeito que tem o 'montar componente'") — reaproveita a MESMA
    // rotina usada pelo menu de botão direito da grade 2D normal
    // (buildCompositeComponent, composite-component.js), passando os
    // componentes DE VERDADE escolhidos por clique (blocksSelection, acima).
    // Como esta rotina só mexe em engine.objects/._compositeGroup (nunca em
    // "flat"/câmera própria deste overlay), o resultado aparece imediatamente
    // no próprio diagrama de blocos no quadro seguinte: os membros agrupados
    // somem da lista (_vmVisibleComponents já os filtra, mesmo critério do
    // resto do app) e a caixa nova aparece em seu lugar.
    const assembleBtn = document.createElement('button');
    assembleBtn.type = 'button';
    assembleBtn.className = 'choice-dialog-btn';
    assembleBtn.textContent = 'Montar componente';
    assembleBtn.disabled = true;
    assembleBtn.addEventListener('click', () => {
      const selected = Array.from(blocksSelection);
      if (!selected.length || typeof buildCompositeComponent !== 'function') return;
      const instance = buildCompositeComponent(engine, selected);
      blocksSelection.clear();
      updateAssembleButton();
      if (instance && typeof notificationCenter !== 'undefined' && notificationCenter) {
        notificationCenter.notify('Componente montado a partir da seleção do diagrama de blocos.');
      }
    });
    updateAssembleButton = () => {
      const n = blocksSelection.size;
      assembleBtn.textContent = n > 0 ? `Montar componente (${n})` : 'Montar componente';
      assembleBtn.disabled = n === 0;
    };
    header.appendChild(assembleBtn);

    // Pedido do usuário: "no modo 'Diagrama de blocos' faça o mesmo [o botão
    // 'Alternar malha/sólido'] — nesse caso ficará do lado do botão que já
    // tem ali, o 'Montar componente'" — aqui "sólido" é o desenho de sempre
    // (caixa preenchida) e "malha" desenha só o contorno (ver
    // _vmRenderBlocks, mais abaixo, que agora recebe solidMode).
    const blocksSolidBtn = document.createElement('button');
    blocksSolidBtn.type = 'button';
    blocksSolidBtn.className = 'choice-dialog-btn';
    blocksSolidBtn.textContent = 'Alternar sólido/malha';
    blocksSolidBtn.addEventListener('click', () => { solidMode = !solidMode; });
    header.appendChild(blocksSolidBtn);
    const enquadrarBtn = document.createElement('button'); enquadrarBtn.type = 'button'; enquadrarBtn.className = 'choice-dialog-btn'; enquadrarBtn.textContent = 'Enquadrar'; enquadrarBtn.title = 'Mostra todos os blocos na tela';
    enquadrarBtn.addEventListener('click', () => { _vmEnquadrarBlocos(engine, flat, canvas); vmRequestRender('wheel'); }); header.appendChild(enquadrarBtn);
  }
  overlay.appendChild(header);
  resize(); // só agora, com "header" já no DOM, dá pra medir a altura de verdade dele
  if (modeId === 'blocks' && flat.de !== engine.objects) { flat.de = engine.objects; _vmEnquadrarBlocos(engine, flat, canvas); } // primeira vez neste projeto: já abre mostrando tudo

  // Ponto-pivô do modo 3D (pedido do usuário): "um ponto posicionado à
  // frente da superfície da câmera, alinhado ao centro dela" — é exatamente
  // o ALVO da câmera orbital (orbit.targetX/targetY, ver _vmRender3D:
  // matematicamente sempre projeta bem no centro da tela, na distância
  // orbit.distance). "A distância desse ponto será, inicialmente, duas
  // vezes a largura da câmera" — só na PRIMEIRA vez que o modo 3D é aberto
  // nesta sessão (._vmPivotDistanceInitialized, guardado no próprio objeto
  // persistente "orbit" — ver _vmCameraStates, acima — nunca sobrescreve de
  // novo depois, já que o usuário pode ter alterado o zoom livremente).
  if (modeId === '3d' && !orbit._vmPivotDistanceInitialized) {
    orbit.distance = canvas.width * 2;
    orbit._vmPivotDistanceInitialized = true;
  }

  // "Redesenhar sob demanda" (mesma opção de desempenho da grade 2D normal —
  // ver appSettings.enableRenderOnDemand/Engine.requestRender em engine.js)
  // agora TAMBÉM se aplica aqui: antes, este loop desenhava incondicionalmente
  // a cada quadro, ignorando por completo a opção — fazia estes 3 modos
  // (Placa/3D/Diagrama de blocos) continuarem consumindo CPU/GPU em cheio
  // mesmo parados, mesmo com a opção ligada. Reaproveita a MESMA técnica
  // (uma "graça" em ms, reabastecida a cada evento real de mouse/roda/
  // teclado — ver vmRequestRender, chamado nos handlers acima e abaixo), só
  // que com seu próprio relógio/estado, isolado do motor principal (nunca
  // mexe em engine._renderGraceMs).
  let _vmRenderGraceMs = 0;
  let _vmLastFrameTime = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  function vmRequestRender(trigger) {
    if (typeof appSettings !== 'undefined' && appSettings.renderOnDemandTriggers
      && appSettings.renderOnDemandTriggers[trigger] === false) return;
    _vmRenderGraceMs = (typeof RENDER_ON_DEMAND_GRACE_MS !== 'undefined') ? RENDER_ON_DEMAND_GRACE_MS : 250;
  }
  // Primeiro quadro sempre desenha, não importa a opção — sem isso o
  // overlay nasceria em branco até o primeiro evento de mouse/teclado.
  vmRequestRender('projectLoad');
  // Cada gesto que já mexe em "flat"/"orbit"/"solidMode"/seleção precisa
  // também pedir redesenho — sem isto, mover a câmera com a opção ligada
  // pararia de desenhar assim que a "graça" do quadro anterior acabasse.
  canvas.addEventListener('mousedown', () => vmRequestRender('mousedown'));
  window.addEventListener('mouseup', () => vmRequestRender('mouseup'));
  canvas.addEventListener('mousemove', () => { if (dragging) vmRequestRender('dragging'); });
  canvas.addEventListener('wheel', () => vmRequestRender('wheel'), { passive: true });
  canvas.addEventListener('click', () => vmRequestRender('mousedown'));
  window.addEventListener('resize', () => vmRequestRender('resize'));
  const _vmKeydownRenderHandler = () => vmRequestRender('keydown');
  window.addEventListener('keydown', _vmKeydownRenderHandler);

  let stopped = false;
  function frame() {
    if (stopped) return;
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const dt = now - _vmLastFrameTime;
    _vmLastFrameTime = now;

    // Modo Inspecionar ativo: anda/pula continuamente enquanto uma tecla
    // estiver pressionada, mesmo sem nenhum gesto novo de mouse/teclado
    // neste quadro — por isso força um pedido de redesenho a cada quadro
    // (mesmo raciocínio de "engine.simulationActive", logo abaixo) e roda a
    // física (movimento/gravidade/colisão) ANTES do desenho, usando o dt de
    // verdade deste quadro (em segundos, arredondado pra baixo pra evitar um
    // "salto" grande depois de a aba ficar em segundo plano).
    if (inspect.active) {
      vmRequestRender('inspectActive');
      const dtSec = Math.min(0.1, Math.max(0, dt) / 1000);
      const sy = Math.sin(inspect.yaw); const cy = Math.cos(inspect.yaw);
      const fwdX = -sy; const fwdZ = cy; // "para dentro da tela" girado pelo yaw — mesma convenção do pan (Shift+arrasto da órbita, acima)
      const rightX = cy; const rightZ = sy;
      let mx = 0; let mz = 0;
      if (inspectKeys.has('KeyW')) { mx += fwdX; mz += fwdZ; }
      if (inspectKeys.has('KeyS')) { mx -= fwdX; mz -= fwdZ; }
      if (inspectKeys.has('KeyD')) { mx += rightX; mz += rightZ; }
      if (inspectKeys.has('KeyA')) { mx -= rightX; mz -= rightZ; }
      const mlen = Math.hypot(mx, mz);
      if (mlen > 0.0001) {
        const nx = mx / mlen; const nz = mz / mlen;
        // Shift segurado = "correr" (pedido do usuário) — multiplica a
        // velocidade normal por INSPECT_RUN_MULTIPLIER (ver declaração,
        // acima, junto de "inspectShiftHeld").
        const step = INSPECT_MOVE_SPEED * (inspectShiftHeld ? INSPECT_RUN_MULTIPLIER : 1) * dtSec;
        const newX = inspect.x + nx * step;
        const newZ = inspect.z + nz * step;
        const collideTestMode = orbit.collideTestMode === '3d' ? '3d' : '2d';
        if (orbit.collideEnabled) {
          // Colisão simples por eixo (permite "deslizar" na parede em vez de
          // travar de vez quando o movimento é diagonal a ela) — testa
          // (novoX, z atual) e (x atual, novoZ) separadamente antes de
          // desistir dos dois eixos. "inspect.y"/"collideTestMode" repassados
          // para _vmInspectCollides: no "teste 3D", uma caixa cujo topo já
          // esteja abaixo do "pé" do personagem vira plataforma (não bloqueia
          // andar por cima dela) — ver _vmInspectCollides, acima. "perchBox"
          // (task #406): a caixa em cima da qual o personagem já estava —
          // calculada no FINAL do quadro anterior, ver mais abaixo — nunca
          // vira parede lateral aqui, mesmo que o "pé" já tenha caído abaixo
          // do topo dela (o que acontece alguns quadros depois de sair da
          // borda, antes de a margem de raio deixar de sobrepor a caixa) —
          // sem isso, sair de cima de uma caixa andando (sem pular) prende o
          // personagem "no canto" dela.
          if (!_vmInspectCollides(engine, newX, newZ, INSPECT_PLAYER_RADIUS, inspect.y, collideTestMode, inspect.perchBox)) { inspect.x = newX; inspect.z = newZ; } else if (!_vmInspectCollides(engine, newX, inspect.z, INSPECT_PLAYER_RADIUS, inspect.y, collideTestMode, inspect.perchBox)) { inspect.x = newX; } else if (!_vmInspectCollides(engine, inspect.x, newZ, INSPECT_PLAYER_RADIUS, inspect.y, collideTestMode, inspect.perchBox)) { inspect.z = newZ; }
        } else {
          inspect.x = newX; inspect.z = newZ;
        }
      }
      // Gravidade/pulo — o "chão" no "teste 2D" (padrão) é sempre y=0, como
      // sempre foi (componentes contam como altura infinita, nunca dá pra
      // ficar em cima). No "teste 3D" (orbit.collideTestMode, ver Menu 3D...
      // e _vmInspectGroundHeightAt, acima), o chão embaixo do personagem
      // passa a ser o topo da caixa mais alta sob seus pés, se houver
      // alguma — é isso que permite pousar em cima de um componente ao
      // pular nele (pedido do usuário). O disparo do pulo em si mora AQUI (a
      // cada quadro, olhando o estado persistente "inspectSpaceHeld" — ver
      // comentário junto da declaração dele, acima), não mais dentro do
      // "keydown" do Espaço: assim continua pulando sem parar enquanto a
      // tecla ficar fisicamente pressionada, mesmo que outras teclas (WASD)
      // sejam apertadas/soltas no meio do caminho.
      const groundY = (orbit.collideEnabled && orbit.collideTestMode === '3d')
        ? _vmInspectGroundHeightAt(engine, inspect.x, inspect.z) : 0;
      if (inspectSpaceHeld && inspect.y <= groundY + 0.01 && inspect.velY <= 0) inspect.velY = INSPECT_JUMP_VELOCITY;
      inspect.velY -= INSPECT_GRAVITY * dtSec;
      inspect.y += inspect.velY * dtSec;
      if (inspect.y <= groundY) { inspect.y = groundY; inspect.velY = 0; }
      // Atualiza "perchBox" (task #406) para o PRÓXIMO quadro, com base na
      // posição/altura JÁ atualizadas neste quadro. Se o personagem está
      // parado em cima de alguma caixa agora, guarda qual caixa é essa. Se
      // ele está no AR (caindo), mantém a caixa guardada do quadro anterior
      // sem mexer — é essa persistência durante toda a queda (não só um
      // quadro) que garante a isenção em _vmInspectCollides (acima) até ele
      // realmente pousar, mesmo que a transição de "em cima" para "longe o
      // bastante para a margem de raio não sobrepor mais" leve vários
      // quadros. Só zera ao pousar de volta no chão de verdade (groundY===0
      // e já encostado nele) — pousar em OUTRA caixa atualiza para a nova.
      if (orbit.collideEnabled && orbit.collideTestMode === '3d') {
        if (groundY > 0 && inspect.y <= groundY + 0.01) {
          inspect.perchBox = _vmInspectGroundBoxAt(engine, inspect.x, inspect.z);
        } else if (groundY === 0 && inspect.y <= 0.01) {
          inspect.perchBox = null;
        }
        // else: no ar, ainda caindo/afastando — preserva o perchBox atual.
      } else {
        inspect.perchBox = null;
      }
    }

    const renderOnDemand = typeof appSettings !== 'undefined' && appSettings.enableRenderOnDemand;
    // Simulação rodando (braço do relé animando, LED piscando, etc.) precisa
    // de quadros contínuos mesmo sem gesto novo de mouse/teclado — mesma
    // lógica de "simulationActive" do motor principal (engine.js).
    if (renderOnDemand && engine.simulationActive) vmRequestRender('simulationActive');
    const shouldRender = !renderOnDemand || _vmRenderGraceMs > 0;

    if (shouldRender) {
      try {
        ctx.fillStyle = '#101014';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (modeId === 'board') _vmRenderBoard(ctx, canvas, engine, flat);
        else if (modeId === '3d') _vmRender3D(ctx, canvas, engine, orbit, solidMode, inspect.active ? inspect : null);
        else if (modeId === 'blocks') _vmRenderBlocks(ctx, canvas, engine, flat, blocksSelection, solidMode);
      } catch (err) {
        // Erro dentro de um modo específico: avisa e encerra só este overlay,
        // sem derrubar a barra de modos nem o resto do app (pedido do usuário).
        stopped = true;
        if (typeof notificationCenter !== 'undefined' && notificationCenter) {
          notificationCenter.notify(`Modo de visualização encerrado por um erro inesperado: ${(err && err.message) || err}`);
        }
        close();
        return;
      }
    }
    if (renderOnDemand) _vmRenderGraceMs -= dt;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  function close() {
    stopped = true;
    if (vmExtras) vmExtras.destruir();
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', keydownHandler);
    window.removeEventListener('keydown', _vmKeydownRenderHandler);
    if (document.exitPointerLock && document.pointerLockElement === canvas) document.exitPointerLock();
    // "Menu 3D..." e o aviso do Inspecionar vivem fora de ".vm-overlay" (ver
    // comentários junto de onde são criados, acima) — "overlay.remove()"
    // sozinho não os levaria junto.
    if (vm3dMenuPanel) vm3dMenuPanel.remove();
    if (inspectMessageEl) inspectMessageEl.remove();
    if (inspectHintsEl) inspectHintsEl.remove();
    overlay.remove();
  }
  return { close };
}

// -----------------------------------------------------------------------
// 2. Modo "Placa" (PCB) — mesma topologia 2D de sempre, com um visual
//    estilo placa de circuito impresso (fundo verde, trilhas cor de cobre,
//    serigrafia branca) em vez do desenho normal dos componentes.
// -----------------------------------------------------------------------

function _vmRenderBoard(ctx, canvas, engine, flat) {
  // Fundo estilo FR4 (placa verde) com uma grade fina de pontos, imitando
  // os furos/vias de uma placa de verdade — puramente decorativo.
  ctx.fillStyle = '#0b3d24';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  const spacing = 24 * flat.scale;
  if (spacing > 4) {
    for (let x = flat.x % spacing; x < canvas.width; x += spacing) {
      for (let y = flat.y % spacing; y < canvas.height; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const toScreen = (wx, wy) => ({ x: wx * flat.scale + canvas.width / 2 + flat.x, y: wy * flat.scale + canvas.height / 2 + flat.y });

  // Trilhas de cobre (fios) por baixo dos componentes.
  ctx.strokeStyle = '#d9a441';
  ctx.lineWidth = Math.max(1.5, 3 * flat.scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  _vmVisibleWires(engine).forEach((w) => {
    const pts = (typeof w.worldPoints === 'function') ? w.worldPoints() : null;
    if (!pts || pts.length < 2) return;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const s = toScreen(p.x, p.y);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.stroke();
    // Pad (via) em cada extremo.
    [pts[0], pts[pts.length - 1]].forEach((p) => {
      const s = toScreen(p.x, p.y);
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(1.5, 3.5 * flat.scale), 0, Math.PI * 2);
      ctx.fillStyle = '#e8c07a';
      ctx.fill();
    });
  });

  // Corpo dos componentes: retângulo com serigrafia branca (contorno) e o
  // nome do tipo abreviado no meio — não o desenho esquemático de verdade
  // (isso é só o modo "2D" normal), aqui é propositalmente estilizado como
  // uma "pegada" (footprint) de placa.
  ctx.font = `${Math.max(8, 10 * flat.scale)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  _vmVisibleComponents(engine).forEach((obj) => {
    const w = (obj.definition.width || 40) * flat.scale;
    const h = (obj.definition.height || 40) * flat.scale;
    const s = toScreen(obj.x, obj.y);
    ctx.fillStyle = 'rgba(20,20,20,0.55)';
    ctx.fillRect(s.x - w / 2, s.y - h / 2, w, h);
    ctx.strokeStyle = '#f0f0f0';
    ctx.lineWidth = 1;
    ctx.strokeRect(s.x - w / 2, s.y - h / 2, w, h);
    if (w > 24) {
      ctx.fillStyle = '#f0f0f0';
      ctx.fillText(_vmComponentDisplayTitle(obj, engine).slice(0, 8), s.x, s.y);
    }
  });
}

// -----------------------------------------------------------------------
// 3. Modo "3D" — extrusão de cada componente numa caixa 3D simples, com
//    câmera orbital e matemática pura (mesma técnica das referências
//    enviadas: rotação em torno de eixos, espaço da câmera, projeção em
//    perspectiva, recorte no plano próximo). Dois sub-modos: malha
//    (arestas) e sólido (faces preenchidas, algoritmo do pintor + sombra
//    simples por produto escalar).
// -----------------------------------------------------------------------

function _vm3dRotateY(p, a) {
  const c = Math.cos(a); const s = Math.sin(a);
  return { x: p.x * c - p.z * s, y: p.y, z: p.x * s + p.z * c };
}
function _vm3dRotateX(p, a) {
  const c = Math.cos(a); const s = Math.sin(a);
  return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c };
}
function _vm3dSub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function _vm3dCross(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
function _vm3dDot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function _vm3dLen(a) { return Math.sqrt(_vm3dDot(a, a)) || 1; }
function _vm3dNormalize(a) { const l = _vm3dLen(a); return { x: a.x / l, y: a.y / l, z: a.z / l }; }

const VM3D_FOV = 480;
const VM3D_NEAR = 5;
const VM3D_LIGHT = _vm3dNormalize({ x: -0.4, y: 0.8, z: -0.5 });
// Constantes do modo "Inspecionar" (task #355) usadas aqui em _vmRender3D —
// duplicadas (em vez de importadas de dentro de openViewModeOverlay, onde
// vivem as constantes "de física"/movimento com os mesmos valores) porque
// esta função é de módulo, fora daquele escopo de fechamento; mudar um valor
// aqui não afeta a velocidade de andar (INSPECT_MOVE_SPEED e companhia,
// dentro de openViewModeOverlay) — só o desenho.
const INSPECT_EYE_HEIGHT_FALLBACK = 45;
const INSPECT_GRID_STEP = 40;
const INSPECT_GRID_HALF_CELLS = 8; // 16x16 células ao todo (8 pra cada lado da origem)

// Fonte "canônica" usada para desenhar cada rótulo UMA vez num canvas
// off-screen (cache por texto, abaixo) — o tamanho de tela real é obtido
// depois só ESCALANDO esse bitmap (drawImage com w/h de destino diferente),
// nunca redesenhando o texto a cada quadro.
const VM3D_LABEL_CANONICAL_FONT_PX = 48;
const _vm3dLabelBitmapCache = new Map();

/**
 * Desenha "text" num canvas off-screen (bitmap cacheado por texto — texto
 * raramente muda quadro a quadro) usando uma fonte de tamanho fixo
 * (VM3D_LABEL_CANONICAL_FONT_PX): usado por "_vm3dDrawSurfaceLabel", abaixo,
 * como "textura" a ser mapeada na face de cima de uma caixa via 2 triângulos
 * com afim EXATA cada um (ver essa função para o porquê).
 */
function _vm3dGetLabelBitmap(text) {
  if (_vm3dLabelBitmapCache.has(text)) return _vm3dLabelBitmapCache.get(text);
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  mctx.font = `bold ${VM3D_LABEL_CANONICAL_FONT_PX}px sans-serif`;
  const textW = Math.max(1, Math.ceil(mctx.measureText(text).width));
  const padX = Math.round(VM3D_LABEL_CANONICAL_FONT_PX * 0.15);
  const w = textW + padX * 2;
  const h = Math.round(VM3D_LABEL_CANONICAL_FONT_PX * 1.35);
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  octx.font = `bold ${VM3D_LABEL_CANONICAL_FONT_PX}px sans-serif`;
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.fillStyle = 'rgba(0,0,0,0.55)';
  octx.fillText(text, w / 2 + 2, h / 2 + 2);
  octx.fillStyle = '#ffffff';
  octx.fillText(text, w / 2, h / 2);
  const bitmap = { canvas: off, w, h };
  _vm3dLabelBitmapCache.set(text, bitmap);
  return bitmap;
}

/**
 * Desenha um rótulo "impresso" na face de cima de uma caixa. Tarefa #395
 * (usuário: "o texto no 3D ainda está estranho. Pesquise e vamos implementar
 * uma solução"): a versão anterior usava só 2 triângulos com afim EXATA nos
 * 4 CANTOS reais da face — melhor que 1 retângulo com afim de só 3 cantos,
 * mas ainda deixava um erro visível perto da diagonal compartilhada, porque
 * uma transformação AFIM (grau 1) nunca reproduz de verdade a divisão de
 * perspectiva (que é racional, não linear) — o erro cresce em ângulos mais
 * rasos (comum perto do chão, como no "Inspecionar"), dando a sensação do
 * texto ainda estar um pouco torto/deslocado da superfície.
 *
 * Sem WebGL (só canvas 2D), a forma padrão de aproximar melhor uma
 * texturização em perspectiva é SUBDIVIDIR a face num grid mais fino de
 * células e resolver uma afim EXATA por célula (2 triângulos cada),
 * projetando CADA vértice do grid com a perspectiva de verdade (interpolado
 * no MUNDO 3D antes de projetar, não interpolado já em coordenadas de tela —
 * isso repetiria o mesmo erro afim de sempre). Quanto mais fina a
 * subdivisão, mais perto da perspectiva real (no limite, infinitas células =
 * exata). "VM3D_LABEL_SUBDIV" escolhe um grid pequeno (bom equilíbrio
 * nitidez/custo).
 *
 * v4..v7 = os 4 cantos REAIS no MUNDO 3D da face (mesma ordem/nomes de
 * _vm3dBuildBox: v4=back-left, v5=back-right, v6=front-right,
 * v7=front-left — face plana em Y constante, só X (v4->v5) e Z (v4->v7)
 * variam). w/d = largura/profundidade da face (mundo). toCameraSpace/project
 * = as MESMAS funções de projeção do resto de _vmRender3D (repassadas como
 * parâmetro por serem funções aninhadas daquele escopo — ver chamada, mais
 * abaixo no arquivo).
 */
const VM3D_LABEL_SUBDIV = 4; // 4x4 células = 16 quads = 32 triângulos por rótulo — ver comentário grande acima da função

function _vm3dDrawSurfaceLabel(ctx, text, v4, v5, v6, v7, w, d, toCameraSpace, project) {
  const bitmap = _vm3dGetLabelBitmap(text);
  // Tamanho do texto no MUNDO (unidades da face) — mesma lógica de
  // dimensionamento usada antes (proporcional ao menor lado da face).
  const fontLocal = Math.max(6, Math.min(w, d) * 0.32);
  const scale = fontLocal / VM3D_LABEL_CANONICAL_FONT_PX;
  const textW = bitmap.w * scale;
  const textH = bitmap.h * scale;
  const cx = w / 2;
  const cy = d / 2;
  const destX = cx - textW / 2;
  const destY = cy - textH / 2;

  // Resolve a matriz afim 2x3 EXATA que leva 3 pontos locais (UV, em
  // unidades da face) nos 3 pontos de TELA correspondentes — usado uma vez
  // por triângulo, abaixo.
  function affineFor(uv0, uv1, uv2, sp0, sp1, sp2) {
    const denom = (uv1.x - uv0.x) * (uv2.y - uv0.y) - (uv2.x - uv0.x) * (uv1.y - uv0.y);
    if (Math.abs(denom) < 1e-6) return null;
    const a = ((sp1.x - sp0.x) * (uv2.y - uv0.y) - (sp2.x - sp0.x) * (uv1.y - uv0.y)) / denom;
    const c = ((sp2.x - sp0.x) * (uv1.x - uv0.x) - (sp1.x - sp0.x) * (uv2.x - uv0.x)) / denom;
    const b = ((sp1.y - sp0.y) * (uv2.y - uv0.y) - (sp2.y - sp0.y) * (uv1.y - uv0.y)) / denom;
    const d2 = ((sp2.y - sp0.y) * (uv1.x - uv0.x) - (sp1.y - sp0.y) * (uv2.x - uv0.x)) / denom;
    const e = sp0.x - a * uv0.x - c * uv0.y;
    const f = sp0.y - b * uv0.x - d2 * uv0.y;
    return [a, b, c, d2, e, f];
  }

  function drawTriangle(uvA, uvB, uvC, spA, spB, spC) {
    const m = affineFor(uvA, uvB, uvC, spA, spB, spC);
    if (!m) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(spA.x, spA.y);
    ctx.lineTo(spB.x, spB.y);
    ctx.lineTo(spC.x, spC.y);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.drawImage(bitmap.canvas, 0, 0, bitmap.w, bitmap.h, destX, destY, textW, textH);
    ctx.restore();
  }

  // Interpola um ponto (u,v em [0,1]) da face no MUNDO 3D (bilinear entre os
  // 4 cantos reais — face plana/axis-aligned, X e Z variam
  // independentemente) e projeta pra tela com a MESMA perspectiva de
  // verdade usada pelo resto da cena — diferente de interpolar já em
  // coordenadas de TELA (o que reproduziria o mesmo erro afim de sempre).
  function screenAt(u, v) {
    const world = {
      x: v4.x + (v5.x - v4.x) * u,
      y: v4.y,
      z: v4.z + (v7.z - v4.z) * v,
    };
    return project(toCameraSpace(world));
  }

  const n = VM3D_LABEL_SUBDIV;
  for (let gi = 0; gi < n; gi++) {
    const u0 = gi / n; const u1 = (gi + 1) / n;
    for (let gj = 0; gj < n; gj++) {
      const v0 = gj / n; const v1 = (gj + 1) / n;
      const sp00 = screenAt(u0, v0);
      const sp10 = screenAt(u1, v0);
      const sp11 = screenAt(u1, v1);
      const sp01 = screenAt(u0, v1);
      const uv00 = { x: u0 * w, y: v0 * d };
      const uv10 = { x: u1 * w, y: v0 * d };
      const uv11 = { x: u1 * w, y: v1 * d };
      const uv01 = { x: u0 * w, y: v1 * d };
      drawTriangle(uv00, uv10, uv01, sp00, sp10, sp01);
      drawTriangle(uv10, uv11, uv01, sp10, sp11, sp01);
    }
  }
}

/**
 * Monta as 8 caixas (vértices+faces) de um componente extrudado: base no
 * plano XZ (x <- posição 2D x, z <- posição 2D y, "invertido" para o layout
 * ficar de frente para a câmera inicial), altura em Y conforme
 * _vmComponentHeight. Cada face é uma lista de 4 índices de vértice, na
 * ordem anti-horária vista de fora (usada para calcular a normal).
 */
function _vm3dBuildBox(cx, cz, w, d, h, baseY) {
  const hw = w / 2; const hd = d / 2;
  const y0 = baseY; const y1 = baseY + h;
  const v = [
    { x: cx - hw, y: y0, z: cz - hd }, { x: cx + hw, y: y0, z: cz - hd },
    { x: cx + hw, y: y0, z: cz + hd }, { x: cx - hw, y: y0, z: cz + hd },
    { x: cx - hw, y: y1, z: cz - hd }, { x: cx + hw, y: y1, z: cz - hd },
    { x: cx + hw, y: y1, z: cz + hd }, { x: cx - hw, y: y1, z: cz + hd },
  ];
  const faces = [
    [0, 1, 2, 3], // base
    [7, 6, 5, 4], // topo
    [4, 5, 1, 0], // frente (z-)
    [6, 7, 3, 2], // trás (z+)
    [5, 6, 2, 1], // direita (x+)
    [7, 4, 0, 3], // esquerda (x-)
  ];
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  return { vertices: v, faces, edges };
}

function _vmRender3D(ctx, canvas, engine, orbit, solidMode, fps) {
  const components = _vmVisibleComponents(engine);

  // Câmera: dois modos bem distintos —
  // - órbita normal (fps null): posição derivada de rotationY/rotationX/
  //   distance ao redor do alvo (targetX/targetY no plano XZ). A "translação
  //   para o espaço da câmera" (toCameraSpace) é a mesma ideia da referência
  //   (script.js): subtrai a posição da câmera e desfaz o giro.
  // - Inspecionar/1ª pessoa (fps preenchido — ver _vmEnterInspect,
  //   openViewModeOverlay): a câmera é literalmente a posição do
  //   "personagem" (fps.x/fps.z no chão + INSPECT_EYE_HEIGHT de altura, mais
  //   fps.y do pulo em andamento) olhando na direção fps.yaw/fps.pitch — sem
  //   nenhum "alvo"/"distância" (não existe mais órbita nenhuma rolando).
  const eyeY = fps ? (INSPECT_EYE_HEIGHT_FALLBACK + fps.y) : 140;
  let camPos; let camRotY; let camRotX;
  if (fps) {
    camPos = { x: fps.x, y: eyeY, z: fps.z };
    camRotY = fps.yaw;
    camRotX = fps.pitch;
  } else {
    const eye = _vm3dRotateX(_vm3dRotateY({ x: 0, y: 0, z: -orbit.distance }, orbit.rotationY), orbit.rotationX);
    camPos = { x: orbit.targetX + eye.x, y: eyeY + eye.y, z: orbit.targetY + eye.z };
    camRotY = orbit.rotationY;
    camRotX = orbit.rotationX;
  }

  // "Distância de renderização" (pedido do usuário — ver "Menu 3D...",
  // openViewModeOverlay acima, onde "orbit.renderDistance" é editado): corta
  // componentes cujo centro (plano XZ, ignora altura Y — mais barato e já
  // basta pra aliviar cena grande) esteja mais longe da câmera do que esse
  // valor. Comparação por distância AO QUADRADO (evita Math.sqrt por
  // componente, sem nenhuma diferença de resultado). "<= 0" = sem limite.
  const visibleComponents = orbit.renderDistance > 0
    ? components.filter((obj) => {
      const dx = obj.x - camPos.x;
      const dz = (-obj.y) - camPos.z;
      return (dx * dx + dz * dz) <= orbit.renderDistance * orbit.renderDistance;
    })
    : components;

  // Tarefa #405 (usuário: "o pivô aparece em uma posição diferente do
  // 'ponto de referência' quando é renderizado" — prova de que NÃO estavam
  // alinhados, ao contrário do que eu tinha confirmado antes por engano).
  // Bug de ORDEM de rotação: "eye" (acima, câmera órbita) é calculado como
  // RotateX(rotX)[ RotateY(rotY)[v0] ] — primeiro gira em Y, depois em X. A
  // inversa matemática de uma composição assim NÃO é só negar os ângulos
  // na MESMA ordem (rotações em eixos diferentes não comutam) — é preciso
  // desfazer na ORDEM REVERSA: primeiro desfazer o giro em X (RotateX(-rotX)),
  // DEPOIS o giro em Y (RotateY(-rotY)). A versão anterior fazia
  // RotateX(RotateY(rel,-rotY),-rotX) — mesma ordem do cálculo direto (Y
  // primeiro, depois X), só com ângulos negados — que só coincide com a
  // inversa de verdade quando rotationX OU rotationY é zero; assim que os
  // dois são diferentes de zero ao mesmo tempo (giro E inclinação
  // simultâneos — bem comum), a projeção sai errada, e é exatamente isso
  // que desalinhava o pivô do ponto de referência (e também contribuía para
  // o texto 3D "estranho", já que TUDO em _vmRender3D passa por esta mesma
  // função).
  //
  // Tarefa #410 (usuário: "a visão do inspetor fica como se estivesse
  // tombada para algum lado, dependendo de como ficou a perspectiva da
  // câmera" — o pulo deveria ficar sempre paralelo ao eixo Y do mundo na
  // tela). O modo Inspecionar ("fps") NÃO usa a mesma convenção do "eye" da
  // órbita — e não pode, porque órbita e Inspecionar resolvem problemas
  // diferentes: a órbita só precisa girar em torno de um ALVO fixo (não
  // existe "visão de 1ª pessoa" livre para "rolar" ali), enquanto o
  // Inspecionar precisa da convenção clássica de câmera de FPS sem
  // "roll" (o personagem nunca inclina a cabeça de lado, só olha pros
  // lados — yaw — e pra cima/baixo — pitch). A convenção sem roll exige que
  // o giro seja composto como Ry(yaw) POR FORA de Rx(pitch) (gira o "corpo"
  // pelo yaw DEPOIS de já ter inclinado a "cabeça" pelo pitch, no espaço
  // local) — na ordem contrária usada para a órbita (lá é Rx(rotX) por fora
  // de Ry(rotY)). Prova rápida: com essa ordem, o vetor "direita" da câmera
  // em coordenadas do mundo é sempre Ry(yaw)[Rx(pitch)[(1,0,0)]] =
  // (cos(yaw), 0, sin(yaw)) — a coordenada Y desse vetor é SEMPRE zero, ou
  // seja, "direita" nunca sai do plano horizontal, não importa o pitch: sem
  // isso (usando a ordem da órbita), "direita" vira (cos(yaw),
  // -sin(yaw)*sin(pitch), sin(yaw)*cos(pitch)) — com uma componente Y que
  // SÓ é zero quando yaw OU pitch é zero — exatamente o "tombamento" visto
  // pelo usuário sempre que os dois eram diferentes de zero ao mesmo tempo.
  // A inversa (mundo → câmera) desta convenção do Inspecionar é, por isso,
  // na ordem OPOSTA à da órbita: desfaz primeiro o yaw (RotateY(-yaw)),
  // DEPOIS o pitch (RotateX(-pitch)) — coincide, por sinal, com a fórmula
  // antiga (anterior à correção da tarefa #405), que era certa pra este caso
  // só por acaso (não tinha essa distinção de modo).
  function toCameraSpace(p) {
    const rel = _vm3dSub(p, camPos);
    return fps
      ? _vm3dRotateX(_vm3dRotateY(rel, -camRotY), -camRotX)
      : _vm3dRotateY(_vm3dRotateX(rel, -camRotX), -camRotY);
  }
  function project(camP) {
    // "Ortográfico" (Numpad 5, ver keydownHandler em openViewModeOverlay,
    // acima): mesma escala para TODA a cena (baseada só na distância até o
    // alvo, não na profundidade de cada vértice) — sem a distorção de
    // perspectiva (coisas mais perto da câmera maiores que coisas mais
    // longe), do mesmo jeito que o Numpad 5 alterna no Blender de verdade.
    // Sempre em perspectiva no modo Inspecionar (não existe "ortho" em 1ª
    // pessoa — ver fps acima).
    const scale = (!fps && orbit.ortho) ? (VM3D_FOV / Math.max(orbit.distance, 0.001)) : (VM3D_FOV / Math.max(camP.z, 0.001));
    return { x: canvas.width / 2 + camP.x * scale, y: canvas.height / 2 - camP.y * scale };
  }
  function clipToNear(pA, pB, dA, dB) {
    const t = (VM3D_NEAR - dA) / (dB - dA);
    return { x: pA.x + t * (pB.x - pA.x), y: pA.y + t * (pB.y - pA.y), z: pA.z + t * (pB.z - pA.z) };
  }

  // "Chão": um quadrado na base (y=0), desenhado como linhas de grade — no
  // modo Inspecionar (task #355: "grade 16x16 no nível do chão"), 16x16
  // células de 40 unidades cada, centradas na origem do mundo (não no
  // personagem — assim a grade fica parada, como um chão de verdade, em vez
  // de "andar junto" com quem se move por cima dela); na órbita normal,
  // mantém a referência bem maior de sempre (só noção de profundidade).
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  const GROUND_HALF = fps ? (INSPECT_GRID_STEP * INSPECT_GRID_HALF_CELLS) : 800;
  const GROUND_STEP = fps ? INSPECT_GRID_STEP : 80;
  for (let g = -GROUND_HALF; g <= GROUND_HALF; g += GROUND_STEP) {
    [{ a: { x: g, y: 0, z: -GROUND_HALF }, b: { x: g, y: 0, z: GROUND_HALF } },
      { a: { x: -GROUND_HALF, y: 0, z: g }, b: { x: GROUND_HALF, y: 0, z: g } }].forEach(({ a, b }) => {
      const ca = toCameraSpace(a); const cb = toCameraSpace(b);
      if (ca.z <= VM3D_NEAR && cb.z <= VM3D_NEAR) return;
      let p1 = ca; let p2 = cb;
      if (p1.z <= VM3D_NEAR) p1 = clipToNear(p1, p2, p1.z, p2.z);
      else if (p2.z <= VM3D_NEAR) p2 = clipToNear(p2, p1, p2.z, p1.z);
      const s1 = project(p1); const s2 = project(p2);
      ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
    });
  }

  // Ponto-pivô da câmera orbital (pedido do usuário — ver openViewModeOverlay,
  // acima, onde a distância inicial dele é definida): sempre na MIRA exata
  // do centro da tela, na altura-base 140 (mesma referência usada por
  // "camPos", acima) — desenhado como uma pequena "mira" (cruz + pontinho),
  // igual ao cursor 3D de referência de outros editores, só para dar uma
  // pista visual de onde a câmera está girando/aproximando ao redor.
  // "esse pivô deve ser fixo em relação a perspectiva da câmera... a frente
  // da superfície da câmera e bem no centro dela" (pedido do usuário) — JÁ é
  // como funciona por construção, sem precisar de nenhum ajuste extra: como
  // "pivotWorld" é literalmente o PRÓPRIO alvo da câmera orbital
  // (orbit.targetX/140/targetY — o mesmo ponto usado para calcular "camPos",
  // acima, e ao redor do qual toda rotação/aproximação giram), a projeção
  // dele ("project(pivotCam)") cai SEMPRE em "canvas.width/2, canvas.height/2"
  // — o centro exato da tela — não importa quanto o mundo gire ao redor.
  // "orbit.showPivot" controla só se este ponto é DESENHADO ou não; a
  // matemática que o mantém fixo não muda.
  // CONFIRMAÇÃO (pedido do usuário, tarefa #396): "ponto de vista da
  // câmera" (camPos, calculado logo acima como "target + eye", onde "eye" é
  // literalmente o vetor "target -> câmera" girado por rotationX/Y),
  // "ponto de referência" (o centro fixo da tela, showScreenCenterDot) e
  // "pivô" (pivotWorld = orbit.target) SÃO os 3 pontos ao longo da MESMA
  // reta, nessa mesma ordem de afastamento — por construção, não por
  // coincidência: a câmera está SEMPRE a "orbit.distance" do pivô ao longo
  // do eixo de mira, e o eixo de mira sempre atravessa o centro da tela
  // (onde "showScreenCenterDot" fica). Girar (rotationX/Y) ou aproximar
  // (orbit.distance) move só a câmera NESSA esfera ao redor do pivô — o
  // pivô (e todo o resto do mundo 3D em relação a ele) é quem efetivamente
  // "gira", já que é ele quem permanece fixo na tela enquanto a câmera dá a
  // volta. Já está implementado assim desde a tarefa #335/#382 — nenhuma
  // mudança de código foi necessária para este pedido, só esta confirmação.
  // "orbit.showPivot" (pedido do usuário: opção de aparecer o pivô ou não,
  // ver "Menu 3D..." no cabeçalho, openViewModeOverlay, acima) — "!== false"
  // pra sessões/estados antigos sem o campo ainda caírem no padrão ligado.
  // Sem pivô nenhum no modo Inspecionar ("fps" preenchido): não há mais
  // "alvo"/órbita — a mira do centro da tela não faria sentido em 1ª pessoa.
  if (!fps && orbit.showPivot !== false) {
    const pivotWorld = { x: orbit.targetX, y: 140, z: orbit.targetY };
    const pivotCam = toCameraSpace(pivotWorld);
    if (pivotCam.z > VM3D_NEAR) {
      const s = project(pivotCam);
      const armPx = 7;
      ctx.save();
      ctx.strokeStyle = '#ffca28';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(s.x - armPx, s.y); ctx.lineTo(s.x + armPx, s.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s.x, s.y - armPx); ctx.lineTo(s.x, s.y + armPx); ctx.stroke();
      ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffca28';
      ctx.fill();
      ctx.restore();
    }
  }

  // "Ponto de referência no centro da tela" (pedido do usuário: "faça um
  // ponto desenhado bem no meio da tela do 3D... x = largura da câmera / 2
  // e y = altura da câmera / 2, bem no meio da câmera mesmo") — DIFERENTE
  // do pivô acima (que é um ponto do MUNDO que SÓ POR ACASO cai no centro
  // da tela, e só existe fora do Inspecionar): este é desenhado direto em
  // coordenadas de TELA (sem nenhuma projeção 3D — não faz sentido "ficar
  // atrás" de nada), então aparece nos dois modos (órbita e Inspecionar) e
  // NUNCA se move, mesmo girando/andando pela cena. "orbit.showScreenCenterDot"
  // controla se aparece (ver "Menu 3D...", openViewModeOverlay).
  if (orbit.showScreenCenterDot !== false) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.arc(cx, cy, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Monta uma caixa por componente (posição 2D -> plano XZ, "z" invertido
  // para que o layout apareça de frente para a câmera inicial). Usa
  // "visibleComponents" (já filtrado pela distância de renderização, acima),
  // não "components" — os cortados nem chegam a virar caixa/desenho.
  const boxes = visibleComponents.map((obj) => {
    const w = obj.definition.width || 40;
    const d = obj.definition.height || 40;
    const h = _vmComponentHeight(obj.definition);
    const box = _vm3dBuildBox(obj.x, -obj.y, w, d, h, 0);
    box.color = _vmComponentColor(obj.definition);
    box.label = _vmComponentDisplayTitle(obj, engine);
    return box;
  });

  if (!solidMode) {
    // ---- Modo malha (wireframe): só as arestas, recortadas no plano NEAR
    // exatamente como na referência enviada (script.js: depthOf/clipToNear).
    ctx.strokeStyle = '#7fd3f9';
    ctx.lineWidth = 1.2;
    boxes.forEach((box) => {
      const cam = box.vertices.map(toCameraSpace);
      ctx.strokeStyle = box.color;
      box.edges.forEach(([a, b]) => {
        let p1 = cam[a]; let p2 = cam[b];
        const d1 = p1.z; const d2 = p2.z;
        if (d1 <= VM3D_NEAR && d2 <= VM3D_NEAR) return;
        if (d1 <= VM3D_NEAR) p1 = clipToNear(p1, p2, d1, d2);
        else if (d2 <= VM3D_NEAR) p2 = clipToNear(p2, p1, d2, d1);
        const s1 = project(p1); const s2 = project(p2);
        ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
      });
    });
  } else {
    // ---- Modo sólido: preenche cada face, ordenando TODAS as faces de
    // TODOS os componentes por profundidade média (algoritmo do pintor —
    // desenha de trás para frente) e sombreando com um produto escalar
    // simples entre a normal da face e uma direção de luz fixa (mesma
    // matemática de "Lambert" mais básica possível — sem nenhuma
    // biblioteca).
    const faceList = [];
    boxes.forEach((box) => {
      const cam = box.vertices.map(toCameraSpace);
      box.faces.forEach((idx) => {
        const pts = idx.map((i) => cam[i]);
        // Face inteira atrás do plano próximo: ignora (recorte por face,
        // mais simples que recortar polígono aqui — suficiente para uma
        // caixa pequena vista de uma distância orbital razoável).
        if (pts.every((p) => p.z <= VM3D_NEAR)) return;
        const avgZ = (pts[0].z + pts[1].z + pts[2].z + pts[3].z) / 4;
        // Normal da face (espaço da câmera) via produto vetorial de duas
        // arestas — usada tanto para a sombra (dot com a luz) quanto para o
        // TESTE DE FACE VOLTADA PARA TRÁS, logo abaixo.
        const normal = _vm3dNormalize(_vm3dCross(_vm3dSub(pts[1], pts[0]), _vm3dSub(pts[2], pts[0])));
        // Descarte de face voltada para trás ("backface culling") — CORREÇÃO
        // do bug relatado pelo usuário ("em determinado ponto de observação,
        // em vez de ver a face sólida, parece que dá para ver as que estão
        // dentro da caixa"): sem isto, as 3 faces do FUNDO de cada caixa
        // (que nunca deveriam aparecer, olhando de fora, numa caixa
        // convexa) entravam na lista junto com as 3 da frente, e o
        // algoritmo do pintor (que só ordena por profundidade MÉDIA da
        // face) podia desenhar uma face de trás DEPOIS de uma da frente em
        // ângulos rasantes — a face de trás "vazando por cima". O espaço
        // da câmera já tem a câmera na origem (ver toCameraSpace, acima),
        // então a direção da face até a câmera é simplesmente "-pts[0]"; a
        // face está de frente para a câmera (visível) só se a normal
        // apontar na mesma direção geral — dot > 0.
        const toCameraDir = { x: -pts[0].x, y: -pts[0].y, z: -pts[0].z };
        if (_vm3dDot(normal, toCameraDir) <= 0) return;
        // Nota (pedido do usuário: "quando se trata de caixas com lados
        // paralelos, sempre vai ficar visível uma, duas ou três faces...
        // desse modo não há dúvida na seleção das faces"): este mesmo
        // descarte por normal, aplicado independentemente a cada uma das 6
        // faces, JÁ garante isso — para uma caixa com lados paralelos aos
        // eixos, no máximo 3 das 6 faces (nunca as duas de um par oposto
        // ao mesmo tempo, já que suas normais são opostas) podem ter
        // "dot > 0" simultaneamente, e pelo menos 1 sempre tem (a câmera
        // sempre está do lado de FORA da caixa, olhando para dentro de pelo
        // menos uma face) — então o resultado final é sempre 1, 2 ou 3
        // faces desenhadas, nunca 0 nem mais que 3. Nenhuma mudança extra
        // precisou ser feita aqui — só documentando o motivo pelo qual o
        // comportamento pedido já é garantido matematicamente.
        // Direção da luz também precisa estar no espaço da câmera —
        // aproximação simples: gira a direção de luz do mundo pelo mesmo
        // giro da câmera (sem a translação, que não faz sentido para uma
        // direção). MESMA distinção de ordem de "toCameraSpace" acima
        // (tarefa #410) — órbita e Inspecionar usam convenções diferentes.
        const lightCam = fps
          ? _vm3dRotateX(_vm3dRotateY(VM3D_LIGHT, -camRotY), -camRotX)
          : _vm3dRotateY(_vm3dRotateX(VM3D_LIGHT, -camRotX), -camRotY);
        const shade = Math.max(0.25, Math.min(1, 0.35 + 0.65 * Math.max(0, _vm3dDot(normal, lightCam))));
        faceList.push({ pts, avgZ, color: box.color, shade });
      });
    });
    // Mais longe primeiro (maior z da câmera = mais longe, já que a câmera
    // olha em +z) — desenha de trás para frente.
    faceList.sort((a, b) => b.avgZ - a.avgZ);
    faceList.forEach((face) => {
      const screenPts = face.pts.map(project);
      ctx.beginPath();
      screenPts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.closePath();
      ctx.fillStyle = _vmShadeColor(face.color, face.shade);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });
  }

  // Título/nome de cada caixa (box.label, montado acima em "boxes",
  // _vmComponentDisplayTitle) — pedido do usuário original: título deve
  // aparecer "bem no centro da caixa" também no modo 3D; pedido novo: (a)
  // opcional por completo ("orbit.showLabels") e (b) opção de desenhar
  // "impresso" na superfície de CIMA da caixa ("orbit.labelsOnSurface"), em
  // vez de sempre como texto 2D plano na tela — ver "Menu 3D...",
  // openViewModeOverlay, mais acima no arquivo.
  if (orbit.showLabels !== false) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    boxes.forEach((box) => {
      if (!box.label) return;
      if (orbit.labelsOnSurface) {
        // "Impresso" na face de CIMA (pedido do usuário) — bug relatado:
        // "o texto... fica se movendo (não fixo na superfície), deve ter a
        // ver com ângulos". Corrigido em duas rodadas: primeiro usando os 4
        // cantos reais da face em 2 triângulos com afim exata (melhor que 1
        // retângulo com afim de só 3 cantos), depois (tarefa #395, "ainda
        // está estranho") subdividindo a face num GRID mais fino (ver
        // "_vm3dDrawSurfaceLabel", acima no arquivo, e "VM3D_LABEL_SUBDIV")
        // — cada vértice do grid é projetado com a perspectiva de verdade,
        // não só os 4 cantos externos, reduzindo bastante o erro residual
        // que uma única afim (ou só 2 triângulos) sempre deixa perto da(s)
        // diagonal(is), principalmente em ângulos rasantes (comum no
        // "Inspecionar", câmera baixa/perto das caixas).
        const v4 = box.vertices[4]; const v5 = box.vertices[5];
        const v6 = box.vertices[6]; const v7 = box.vertices[7];
        const c4 = toCameraSpace(v4); const c5 = toCameraSpace(v5);
        const c6 = toCameraSpace(v6); const c7 = toCameraSpace(v7);
        if (c4.z <= VM3D_NEAR || c5.z <= VM3D_NEAR || c6.z <= VM3D_NEAR || c7.z <= VM3D_NEAR) return;
        // SEM teste de backface aqui de propósito (pedido do usuário: "deve
        // ser como se tivessem sido impressos... aparece só às vezes,
        // dependendo do ângulo... e também quando se está no 'inspecionar'
        // não aparecem"). Uma versão anterior só desenhava com a face de
        // CIMA voltada para a câmera (fisicamente correto — de baixo, você
        // não veria um decalque no topo) — mas isso escondia o texto quase
        // sempre no Inspecionar (câmera baixa, olhando de baixo/de lado
        // para as caixas) e em boa parte dos ângulos da órbita normal. Como
        // este é um app de esquema, não um renderizador fisicamente
        // correto, a prioridade é o texto continuar legível/visível —
        // então desenha sempre que os 4 cantos estiverem na frente do
        // plano próximo, não importa o ângulo.
        const w = v5.x - v4.x;
        const d = v7.z - v4.z;
        if (w <= 0.001 || d <= 0.001) return;
        const p0 = project(c4); const p1 = project(c5);
        // Tarefa #395: repassa os 4 cantos REAIS no mundo (v4..v7) mais as
        // próprias funções de projeção (toCameraSpace/project, aninhadas
        // aqui em _vmRender3D) para _vm3dDrawSurfaceLabel poder projetar
        // também os vértices INTERNOS do grid de subdivisão com a
        // perspectiva de verdade, não só os 4 cantos externos (ver essa
        // função, acima no arquivo, para o porquê).
        _vm3dDrawSurfaceLabel(ctx, box.label, v4, v5, v6, v7, w, d, toCameraSpace, project);
      } else {
        // Texto 2D plano na tela (comportamento de sempre) — projeta o
        // centro geométrico da caixa (média dos 8 vértices); se esse ponto
        // estiver atrás do plano próximo da câmera, simplesmente não
        // desenha (a própria caixa também não apareceria nesse caso).
        const center = box.vertices.reduce((acc, v) => ({ x: acc.x + v.x / 8, y: acc.y + v.y / 8, z: acc.z + v.z / 8 }), { x: 0, y: 0, z: 0 });
        const camP = toCameraSpace(center);
        if (camP.z <= VM3D_NEAR) return;
        const s = project(camP);
        const fontPx = Math.max(8, Math.min(16, (VM3D_FOV / Math.max(camP.z, 0.001)) * 0.28));
        ctx.font = `bold ${fontPx}px sans-serif`;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillText(box.label, s.x + 1, s.y + 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(box.label, s.x, s.y);
      }
    });
    ctx.restore();
  }
}

/** Escurece/clareia uma cor hex "#rrggbb" por um fator (0-1) — usado para a sombra simples do modo sólido. */
function _vmShadeColor(hex, factor) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = Math.round(((n >> 16) & 255) * factor);
  const g = Math.round(((n >> 8) & 255) * factor);
  const b = Math.round((n & 255) * factor);
  return `rgb(${r},${g},${b})`;
}

// -----------------------------------------------------------------------
// 4. Modo "Diagrama de blocos" — cada componente vira uma caixa retangular
//    rotulada, ligada por linhas conforme a topologia real (ver
//    _vmBuildComponentAdjacency) — ignora o desenho esquemático de verdade,
//    só mostra QUEM está ligado a QUEM.
// -----------------------------------------------------------------------

/**
 * Tamanho da caixa de um bloco: a área que o componente ocupa na grade. Assim
 * duas caixas só se cobrem se os componentes de verdade se cobrirem.
 */
function _vmBlocoTamanho(obj) {
  const d = obj.definition || {}; return { w: Math.max(26, (d.width || 40) * 0.98), h: Math.max(20, (d.height || 40) * 0.9) };
}

/** Enquadra todos os blocos na tela (câmera do diagrama). */
function _vmEnquadrarBlocos(engine, flat, canvas) {
  let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
  for (const o of _vmVisibleComponents(engine)) { const t = _vmBlocoTamanho(o); x0 = Math.min(x0, o.x - t.w / 2); x1 = Math.max(x1, o.x + t.w / 2); y0 = Math.min(y0, o.y - t.h / 2); y1 = Math.max(y1, o.y + t.h / 2); }
  if (x1 < x0) return; flat.scale = Math.max(0.02, Math.min(2.2, canvas.width / (x1 - x0 + 80), canvas.height / (y1 - y0 + 80))); flat.x = (-(x0 + x1) / 2) * flat.scale; flat.y = (-(y0 + y1) / 2) * flat.scale;
}

/**
 * Acha o componente (se algum) cuja caixa, no diagrama de blocos, cobre o
 * ponto de tela (mx, my) — usado pelo clique de seleção (ver
 * openViewModeOverlay) para permitir "Montar componente" diretamente no
 * diagrama de blocos, do mesmo jeito que já existe na grade 2D normal.
 */
function _vmBlocksHitTest(engine, flat, canvas, mx, my) {
  const components = _vmVisibleComponents(engine);
  for (let i = components.length - 1; i >= 0; i--) {
    const obj = components[i];
    const t = _vmBlocoTamanho(obj); const w = t.w * flat.scale; const h = t.h * flat.scale;
    const sx = obj.x * flat.scale + canvas.width / 2 + flat.x;
    const sy = obj.y * flat.scale + canvas.height / 2 + flat.y;
    if (mx >= sx - w / 2 && mx <= sx + w / 2 && my >= sy - h / 2 && my <= sy + h / 2) return obj;
  }
  return null;
}

function _vmRenderBlocks(ctx, canvas, engine, flat, selection, solidMode) {
  const { components, edges, edgeWires } = _vmBuildComponentAdjacency(engine);
  const toScreen = (wx, wy) => ({ x: wx * flat.scale + canvas.width / 2 + flat.x, y: wy * flat.scale + canvas.height / 2 + flat.y });

  if (!components.length) {
    ctx.fillStyle = '#aaa';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Nenhum componente na grade para mostrar no diagrama de blocos.', canvas.width / 2, canvas.height / 2);
    return;
  }

  // Layout: a posição 2D real de cada componente (só reescalada pelo pan/zoom
  // próprio deste overlay) — mantém o "sentido" espacial do projeto, mas em
  // caixas simples com o nome, sem os desenhos esquemáticos.

  // Ligações energizadas acesas, conforme a simulação — configurável em
  // Configurações (appSettings.blockDiagramWireEnergizeAnimation).
  const motor = engine.simulationActive && engine._motorCircuito
    && (typeof appSettings === 'undefined' || appSettings.blockDiagramWireEnergizeAnimation !== false) ? engine._motorCircuito : null;
  // Duas pinceladas (apagadas e acesas) em vez de uma por ligação: com milhares delas é o que mais pesa.
  const apagadas = new Path2D(); const acesas = new Path2D();
  edges.forEach(([ai, bi], edgeIdx) => {
    const a = components[ai]; const b = components[bi];
    const sa = toScreen(a.x, a.y); const sb = toScreen(b.x, b.y);
    if (Math.max(sa.x, sb.x) < 0 || Math.min(sa.x, sb.x) > canvas.width || Math.max(sa.y, sb.y) < 0 || Math.min(sa.y, sb.y) > canvas.height) return;
    const p = motor && edgeWires[edgeIdx].some((w) => motor.redeEnergizada(w._rede)) ? acesas : apagadas; p.moveTo(sa.x, sa.y); p.lineTo(sb.x, sb.y);
  });
  ctx.lineWidth = Math.max(1, 2 * flat.scale); ctx.strokeStyle = '#4d7f99'; ctx.stroke(apagadas); ctx.lineWidth = Math.max(1.3, 3 * flat.scale); ctx.strokeStyle = '#8bc34a'; ctx.stroke(acesas);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  components.forEach((obj) => {
    const s = toScreen(obj.x, obj.y);
    const t = _vmBlocoTamanho(obj); const w = t.w * flat.scale; const h = t.h * flat.scale; if (s.x + w / 2 < 0 || s.x - w / 2 > canvas.width || s.y + h / 2 < 0 || s.y - h / 2 > canvas.height) return;
    const isSelected = !!(selection && selection.has(obj));
    // "Alternar sólido/malha" (pedido do usuário, mesmo botão do modo 3D):
    // "sólido" (padrão) preenche a caixa como sempre; "malha" desenha só o
    // contorno, sem preenchimento — solidMode default é "true" neste modo
    // (ver openViewModeOverlay), então o comportamento de sempre só muda
    // quando a pessoa aperta o botão.
    if (solidMode !== false) {
      ctx.fillStyle = _vmComponentColor(obj.definition);
      ctx.fillRect(s.x - w / 2, s.y - h / 2, w, h);
    }
    // Seleção (ver "Montar componente" no diagrama de blocos, openViewModeOverlay):
    // contorno amarelo mais grosso na(s) caixa(s) escolhida(s) por clique
    // (Shift+clique para escolher várias) — mesmo destaque visual conceitual
    // usado na grade 2D normal para objetos selecionados.
    // Em modo "malha" (sem preenchimento) o contorno escuro (#111) ficaria
    // invisível contra o fundo escuro do overlay — usa a cor do componente
    // no contorno neste caso, pra caixa continuar legível.
    ctx.strokeStyle = isSelected ? '#ffd54f' : (solidMode !== false ? '#111' : _vmComponentColor(obj.definition));
    ctx.lineWidth = isSelected ? Math.max(2, 3 * flat.scale) : 1;
    ctx.strokeRect(s.x - w / 2, s.y - h / 2, w, h);
    const titulo = _vmComponentDisplayTitle(obj, engine).slice(0, 24); const fonte = Math.min(13 * flat.scale, h * 0.5, (w * 1.75) / Math.max(4, titulo.length)); if (fonte < 4.5) return; // não caberia legível
    ctx.font = `${fonte.toFixed(1)}px sans-serif`; ctx.fillStyle = solidMode !== false ? '#111' : '#ddd'; ctx.fillText(titulo, s.x, s.y);
  });
}
