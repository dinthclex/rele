/**
 * composite-component.js
 *
 * "Montar componente": pega um grupo de componentes (e os fios/nós que os
 * ligam entre si) já colocados na grade e os agrupa numa única "caixa" com
 * terminais — o conteúdo continua existindo e sendo simulado normalmente
 * (nada muda na lógica elétrica), só a APRESENTAÇÃO na grade principal muda:
 * em vez de ver cada peça e fio internos, aparece só a caixa (com os
 * terminais que cruzam a fronteira do grupo) — como um componente comum.
 *
 * DECISÃO DE ARQUITETURA (importante para quem for mexer aqui depois): os
 * componentes/nós/fios internos NÃO são removidos de engine.objects — eles
 * continuam lá, exatamente como qualquer outro objeto da grade, então toda a
 * simulação elétrica (computeCircuitNets, CircuitSimulator, etc. — tools.js)
 * continua funcionando sem precisar saber que um agrupamento existe. Só
 * DUAS coisas mudam por causa do agrupamento:
 *   1) DESENHO: o loop principal (engine.js, Engine._render) pula qualquer
 *      objeto com "._compositeGroup" definido (ver esse mesmo arquivo) —
 *      esses só são desenhados de novo pela PRÓPRIA caixa (CompositeGroupObject
 *      é, na verdade, um CustomComponentObject comum com
 *      definition.kind === 'composite' — ver _renderComposite, tools.js),
 *      quando ela decide mostrar o conteúdo (".mostrar conteúdo" ligado, ou
 *      a ferramenta Lupa espiando por cima no momento).
 *   2) FIOS QUE CRUZAM A FRONTEIRA: continuam ligados ao objeto/nó interno
 *      DE VERDADE (nada na topologia elétrica muda) — só o PONTO onde eles
 *      são DESENHADOS é redirecionado para o terminal correspondente na
 *      caixa, enquanto ela estiver colapsada (ver findCompositeTerminalPosition/
 *      findCompositeNodePosition, usados por WireObject._endpoint*, tools.js).
 *
 * Isso mantém o motor de simulação (a parte mais delicada e testada do app)
 * completamente intocado — o agrupamento é, de ponta a ponta, uma feature de
 * APRESENTAÇÃO + seleção/arrasto, não de simulação.
 *
 * SEGUNDO EDITOR (openCompositeSubEditor, mais abaixo neste arquivo): ao dar
 * duplo-clique numa caixa já montada, abre um editor cheio (grade + barra de
 * ferramentas própria, com Mão/Selecionar/Mover/Fio/Terminal) mostrando os
 * componentes/nós/fios internos DE VERDADE — são as MESMAS referências de
 * objeto de engine.objects (não cópias), então mover/religar ali dentro
 * reflete direto na simulação principal. A ferramenta "Terminal" marca quais
 * terminais/nós internos ficam expostos ao mundo externo (ver
 * toggleCompositeTerminalExposure) — é assim que dá para ajustar manualmente
 * a lista de terminais, além da detecção automática (um por fio que já
 * cruzava a fronteira no momento de montar).
 *
 * LIMITAÇÕES DESTA VERSÃO (documentadas de propósito, para não surpreender
 * quem for usar ou mexer depois):
 *   - Ainda não é salvo/restaurado na sessão (session.js) — um agrupamento
 *     feito nesta aba existe só enquanto ela ficar aberta. Persistência fica
 *     para uma próxima etapa.
 *   - O segundo editor mostra só o conteúdo INTERNO do grupo (componentes,
 *     nós, fios internos) — os fios de fronteira (que saem da caixa para o
 *     resto da grade) não aparecem lá dentro nesta primeira versão do
 *     segundo editor; eles continuam editáveis normalmente na grade
 *     principal, fora da caixa.
 *   - Componentes/nós escondidos dentro de uma caixa colapsada ainda podem,
 *     em teoria, ser clicados diretamente na posição real deles (já que
 *     continuam em engine.objects) — isHiddenByCompositeGroup (tools.js)
 *     cobre os pontos de hit-test conhecidos, mas vale testar mais casos.
 */

/**
 * Retângulo delimitador (mundo) de um grupo de componentes + nós — usado
 * como o tamanho "real" (escala 1) da caixa. Reaproveita componentBoxes
 * (tools.js) para levar em conta a caixa de cada definição (não só um
 * quadrado genérico de 40x40).
 */
function computeCompositeRealRect(componentMembers, nodeMembers) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  componentMembers.forEach((obj) => {
    const boxes = componentBoxes(obj.definition, obj);
    if (boxes && boxes.length) {
      boxes.forEach((b) => {
        minX = Math.min(minX, obj.x + b.x);
        minY = Math.min(minY, obj.y + b.y);
        maxX = Math.max(maxX, obj.x + b.x + b.width);
        maxY = Math.max(maxY, obj.y + b.y + b.height);
      });
    } else {
      const w = obj.definition.width || 40;
      const h = obj.definition.height || 40;
      minX = Math.min(minX, obj.x - w / 2);
      minY = Math.min(minY, obj.y - h / 2);
      maxX = Math.max(maxX, obj.x + w / 2);
      maxY = Math.max(maxY, obj.y + h / 2);
    }
  });

  nodeMembers.forEach((n) => {
    minX = Math.min(minX, n.x - 6);
    minY = Math.min(minY, n.y - 6);
    maxX = Math.max(maxX, n.x + 6);
    maxY = Math.max(maxY, n.y + 6);
  });

  // Folga pequena, para os terminais/fios de fronteira não nascerem bem em
  // cima da quina da caixa.
  const pad = 16;
  return {
    x: minX - pad,
    y: minY - pad,
    width: (maxX - minX) + pad * 2,
    height: (maxY - minY) + pad * 2,
  };
}

/**
 * Classifica cada WireObject da grade em relação ao conjunto de membros do
 * grupo (componentes + nós): totalmente DENTRO (as duas pontas resolvem
 * para o grupo — vira "fio interno", escondido junto dos membros), na
 * FRONTEIRA (uma ponta dentro, outra fora — vira um terminal exposto na
 * caixa) ou totalmente fora (ignorado).
 */
function classifyWiresForComposite(engine, componentSet, nodeSet) {
  const internalWires = [];
  const boundaryWires = [];

  for (const obj of engine.objects) {
    if (!(obj instanceof WireObject)) continue;

    const fromInGroup = obj.fromNode ? nodeSet.has(obj.fromNode) : (obj.fromObject && componentSet.has(obj.fromObject));
    const toInGroup = obj.toNode ? nodeSet.has(obj.toNode) : (obj.toObject && componentSet.has(obj.toObject));

    if (fromInGroup && toInGroup) {
      internalWires.push(obj);
    } else if (fromInGroup || toInGroup) {
      const side = fromInGroup ? 'from' : 'to';
      const internalKind = (side === 'from' ? obj.fromNode : obj.toNode) ? 'node' : 'object';
      boundaryWires.push({
        wire: obj,
        side,
        internalKind,
        internalObject: internalKind === 'object' ? (side === 'from' ? obj.fromObject : obj.toObject) : null,
        internalTerminalId: internalKind === 'object' ? (side === 'from' ? obj.fromTerminalId : obj.toTerminalId) : null,
        internalNode: internalKind === 'node' ? (side === 'from' ? obj.fromNode : obj.toNode) : null,
        terminalId: null, // preenchido em buildCompositeComponent
      });
    }
  }

  return { internalWires, boundaryWires };
}

/** Ponto (relativo ao centro da caixa) onde a direção (dx,dy) cruza a borda de uma caixa halfW x halfH — usado para posicionar cada terminal na borda mais próxima da direção real de onde ele vem. */
function projectDirectionToBoxEdge(dx, dy, halfW, halfH) {
  if (dx === 0 && dy === 0) return { x: halfW, y: 0 };
  const scaleX = dx !== 0 ? halfW / Math.abs(dx) : Infinity;
  const scaleY = dy !== 0 ? halfH / Math.abs(dy) : Infinity;
  const s = Math.min(scaleX, scaleY);
  return { x: dx * s, y: dy * s };
}

/**
 * Recalcula width/height/boxes/terminais da definição a partir da escala
 * atual — chamado ao criar o grupo e sempre que a escala (ou o modo de
 * posicionamento dos terminais, ver logo abaixo) mudar. "bw.dirX/dirY"
 * (guardados na criação, ver buildCompositeComponent) são a direção/
 * deslocamento do CENTRO real do grupo até o terminal de verdade — não
 * mudam com a escala (só o tamanho da caixa muda), então servem de
 * referência estável pra recolocar cada terminal, mantendo a mesma
 * "direção" relativa.
 *
 * "instance._compositeTerminalLayout" (padrão 'edge', ver
 * openCompositeSubEditor) escolhe ONDE cada terminal exposto fica quando a
 * caixa está colapsada, na grade principal:
 *   - 'edge': projetado na borda da caixa, na direção de onde o terminal
 *     real vem (ver projectDirectionToBoxEdge) — comportamento original.
 *     Sempre fica sobre o contorno, mesmo que a caixa tenha sido encolhida.
 *   - 'real': fica exatamente na mesma posição (relativa ao centro do
 *     grupo) que o terminal de verdade — se a caixa for desenhada menor
 *     que o tamanho real, o terminal pode aparecer FORA do contorno dela
 *     (é essa a intenção: a ligação externa sai literalmente de onde o
 *     componente de verdade está, não de um ponto "resumido" na borda).
 */
function applyCompositeScale(instance, scaleX, scaleY) {
  // "O retângulo deve ter maior liberdade de forma" (pedido do usuário) —
  // "scaleY" agora é um parâmetro À PARTE de "scaleX" (antes era um único
  // "scale" aplicado igual em largura E altura, mesmo quando a pessoa
  // arrastava só uma alça de BORDA — ver CompositeBoxResizeTool, mais
  // abaixo, que já calculava "scaleX"/"scaleY" separados, mas os dois
  // acabavam achatados numa média/valor único antes de chegar aqui). Omitir
  // "scaleY" (todos os chamadores antigos — diálogo "Escala da caixa",
  // restauração de sessão, etc.) continua escalando os dois eixos igual,
  // preservando o comportamento de sempre para quem só passa um número.
  if (scaleY === undefined) scaleY = scaleX;
  const real = instance._compositeRealRect;
  const width = Math.max(20, real.width * scaleX);
  const height = Math.max(20, real.height * scaleY);

  // "._compositeScale" continua existindo (compatibilidade: diálogo "Escala
  // da caixa" — só um campo numérico — e qualquer código antigo que leia um
  // valor único) — passa a refletir o eixo X; "._compositeScaleX/Y" são os
  // valores de verdade, independentes, usados por tudo que for nasceu depois
  // desta mudança (CompositeBoxResizeTool, session.js).
  instance._compositeScale = scaleX;
  instance._compositeScaleX = scaleX;
  instance._compositeScaleY = scaleY;
  instance.definition.width = width;
  instance.definition.height = height;
  instance.definition.boxes = [{
    x: -width / 2,
    y: -height / 2,
    width,
    height,
    filled: false,
    strokeWidth: 2,
    color: '#999999',
  }];

  const halfW = width / 2;
  const halfH = height / 2;
  const layout = instance._compositeTerminalLayout || 'edge';
  instance.definition.terminals = instance._compositeExposedTerminals.map((bw, i) => {
    // No modo "edge", se o terminal já foi arrastado à mão pelo contorno da
    // caixa (ver CompositeMoveTerminalTool, mais abaixo), usa a direção
    // GUARDADA do arrasto ("edgeDirX/edgeDirY") em vez da direção original
    // (calculada a partir da posição real do componente interno,
    // "dirX/dirY") — projectDirectionToBoxEdge sempre projeta qualquer
    // direção na borda ATUAL da caixa, então isso continua funcionando
    // mesmo depois de redimensionar.
    const edgeDx = bw.edgeDirX !== undefined ? bw.edgeDirX : bw.dirX;
    const edgeDy = bw.edgeDirY !== undefined ? bw.edgeDirY : bw.dirY;
    const rel = layout === 'real'
      ? { x: bw.dirX, y: bw.dirY }
      : projectDirectionToBoxEdge(edgeDx, edgeDy, halfW, halfH);
    const id = `t${i + 1}`;
    bw.terminalId = id;
    return { id, x: rel.x, y: rel.y, label: `T${i + 1}` };
  });
}

/**
 * Monta um novo componente-caixa a partir da seleção múltipla atual (ver
 * getMultiSelection/multiSelectionArray, tools.js) — chamado pelo item
 * "Montar componente" do menu de botão direito (ver main.js). Devolve a
 * instância criada (já adicionada a engine.objects) ou null se a seleção
 * não tinha nenhum componente de verdade (só nós, por exemplo — não faz
 * sentido "montar" uma caixa vazia).
 */
function buildCompositeComponent(engine, selection) {
  const componentMembers = selection.filter((o) => o instanceof CustomComponentObject);
  const nodeMembers = selection.filter((o) => o instanceof GridNode);
  if (componentMembers.length === 0) return null;

  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Componente montado');

  const componentSet = new Set(componentMembers);
  const nodeSet = new Set(nodeMembers);
  const { internalWires, boundaryWires } = classifyWiresForComposite(engine, componentSet, nodeSet);
  const realRect = computeCompositeRealRect(componentMembers, nodeMembers);
  const centerX = realRect.x + realRect.width / 2;
  const centerY = realRect.y + realRect.height / 2;

  // Direção (do centro do grupo até o terminal/nó real de cada fio de
  // fronteira) — guardada agora, reaproveitada por applyCompositeScale toda
  // vez que a escala da caixa mudar (ver ali).
  boundaryWires.forEach((bw) => {
    let wx;
    let wy;
    if (bw.internalKind === 'node') {
      wx = bw.internalNode.x;
      wy = bw.internalNode.y;
    } else {
      const term = bw.internalObject.definition.terminals.find((t) => t.id === bw.internalTerminalId);
      wx = bw.internalObject.x + (term ? term.x : 0);
      wy = bw.internalObject.y + (term ? term.y : 0);
    }
    bw.dirX = wx - centerX;
    bw.dirY = wy - centerY;
  });

  const definition = {
    kind: 'composite',
    name: `Componente agrupado ${componentMembers.length > 1 ? `(${componentMembers.length} peças)` : ''}`.trim(),
    width: realRect.width,
    height: realRect.height,
    boxes: [{ x: -realRect.width / 2, y: -realRect.height / 2, width: realRect.width, height: realRect.height, filled: false, strokeWidth: 2, color: '#999999' }],
    terminals: [],
  };

  // Número automático (ex.: "Componente agrupado 2") — mesma infraestrutura
  // usada por qualquer outro componente (nextAutoLabelNumber, mais abaixo
  // neste arquivo/tools.js: conta quantas instâncias já existem com este
  // MESMO definition.name e usa o próximo, fixo pra sempre — nunca
  // recalculado, então apagar uma caixa no meio não reembaralha as demais).
  // Antes, este 4º argumento vinha sempre "null", então composites nunca
  // ganhavam nome padrão incremental — pedido do usuário: "se o título ainda
  // não foi definido ou está vazio, fica um nome padrão incremental".
  const instance = new CustomComponentObject(
    definition, centerX, centerY, 0,
    typeof nextAutoLabelNumber === 'function' ? nextAutoLabelNumber(engine, definition.name) : null,
  );
  instance._compositeMembers = componentMembers;
  instance._compositeMemberNodes = nodeMembers;
  instance._compositeInternalWires = internalWires;
  // Lista de terminais expostos ao mundo externo: começa com um por fio de
  // fronteira detectado automaticamente (boundaryWires, acima), mas depois
  // pode ganhar/perder entradas manualmente pelo segundo editor (ferramenta
  // "Terminal" — ver CompositeTerminalTool/toggleCompositeTerminalExposure,
  // mais abaixo). Entradas manuais têm "wire: null" (ainda sem nenhum fio de
  // verdade ligado a elas — só uma posição reservada na borda da caixa).
  instance._compositeExposedTerminals = boundaryWires;
  instance._compositeRealRect = realRect;
  instance._compositeScale = 1;
  instance._compositeScaleX = 1;
  instance._compositeScaleY = 1;
  instance._compositeShowContent = false;
  instance._compositePeeking = false;
  // Onde cada terminal exposto fica quando a caixa está colapsada — ver
  // applyCompositeScale, acima, para os dois modos ('edge'/'real').
  instance._compositeTerminalLayout = 'edge';
  // Estado do checkbox "Sempre destacar terminais expostos" (ver
  // CompositeExposedTerminalMarkers/openCompositeSubEditor, mais abaixo) —
  // guardado na PRÓPRIA instância (não só numa variável local do editor) pra
  // continuar marcado da próxima vez que este grupo for reaberto.
  instance._compositeShowTerminalMarkers = false;
  // Estado do checkbox "Alinhar à grade" do CompositeMoveTerminalTool (ver
  // openCompositeSubEditor, mais abaixo) — ligado por padrão (era o único
  // comportamento antes desta opção existir); guardado na instância pelo
  // mesmo motivo do checkbox acima, pra sobreviver a fechar/reabrir o
  // segundo editor e a salvar/reabrir a sessão.
  instance._compositeTerminalSnapToGrid = true;
  // Título configurável (pedido do usuário: "colocar um título para o
  // componente montado, bem no centro do desenho da caixa... com tamanho de
  // texto configurável") — vazio por padrão (não desenha nada até o usuário
  // definir um, ver menu "Título da caixa..." em main.js e _renderComposite,
  // tools.js). Tamanho de fonte em pixels de MUNDO (multiplicado por
  // camera.scale na hora de desenhar, como o resto do app).
  instance._compositeTitle = '';
  instance._compositeTitleFontSize = 14;

  applyCompositeScale(instance, 1);

  // Marca cada membro/nó/fio interno com a referência ao grupo — é isso que
  // o loop de desenho (engine.js) e a redireção de ponta de fio (tools.js,
  // WireObject._endpoint*) usam para saber que devem ficar escondidos
  // enquanto a caixa estiver colapsada.
  componentMembers.forEach((m) => { m._compositeGroup = instance; m.selected = false; });
  nodeMembers.forEach((n) => { n._compositeGroup = instance; n.selected = false; });
  internalWires.forEach((w) => { w._compositeGroup = instance; w.selected = false; });

  engine.objects.push(instance);

  clearMultiSelection(engine);
  instance.selected = true;

  return instance;
}

/**
 * Reconstrói todas as caixas "Montar componente" salvas numa sessão (ver
 * buildSessionData, session.js, campo "composites") — chamado no fim de
 * restoreSceneSnapshot (main.js), DEPOIS que os componentes/nós/fios normais
 * (placedObjects/gridNodes/wireObjects) já foram todos recriados, já que
 * cada entrada de "composites" referencia esses três arrays pelo ÍNDICE
 * (mesma convenção usada pelos fios normais). Mesmo raciocínio de
 * buildCompositeComponent (mais abaixo... na verdade, mais acima neste
 * arquivo): não recalcula geometria do zero a partir da seleção — usa
 * diretamente o retângulo real/escala/direções já salvos, recompondo
 * width/height/boxes/terminais via applyCompositeScale.
 *
 * Devolve um array com as instâncias criadas, NA MESMA ORDEM/ÍNDICE de
 * "composites" (null nas posições puladas — ver guarda abaixo) — usado por
 * restoreSceneSnapshot (main.js) para uma 2ª passada de fios que se ligam
 * DIRETO ao terminal de uma caixa (ver "compositeIndex" em
 * session.js/wireEndpoint): esses só podem ser recriados DEPOIS que a caixa
 * referenciada já existir, ao contrário dos fios internos/de fronteira de
 * sempre (que esta função já recebe prontos via "wireObjects").
 */
function restoreCompositesFromSession(engine, composites, placedObjects, gridNodes, wireObjects) {
  return composites.map((entry) => {
    const componentMembers = (entry.memberIndices || []).map((i) => placedObjects[i]).filter(Boolean);
    const nodeMembers = (entry.memberNodeIndices || []).map((i) => gridNodes[i]).filter(Boolean);
    const internalWires = (entry.internalWireIndices || []).map((i) => wireObjects[i]).filter(Boolean);
    // Sem nenhum componente de verdade recuperado (ex.: sessão corrompida/
    // editada à mão), não faz sentido recriar uma caixa vazia — melhor
    // perder só este agrupamento do que travar a abertura da sessão inteira.
    if (componentMembers.length === 0 || !entry.realRect) return null;

    const definition = {
      kind: 'composite',
      name: entry.name || 'Componente agrupado',
      width: entry.realRect.width,
      height: entry.realRect.height,
      boxes: [],
      terminals: [],
    };

    // Número automático persistido (ver session.js, campo "autoNumber" da
    // entrada de "composites") — sessão salva ANTES desta opção existir não
    // tem o campo ainda (undefined/null); nesse caso pega um novo número na
    // hora (mesmo raciocínio de "autoNumber !== null ? ... : nextAutoLabelNumber(...)"
    // usado por colar/recortar componentes normais, mais abaixo em tools.js).
    const restoredAutoNumber = typeof entry.autoNumber === 'number'
      ? entry.autoNumber
      : (typeof nextAutoLabelNumber === 'function' ? nextAutoLabelNumber(engine, definition.name) : null);
    const instance = new CustomComponentObject(definition, entry.x, entry.y, 0, restoredAutoNumber);
    instance._compositeMembers = componentMembers;
    instance._compositeMemberNodes = nodeMembers;
    instance._compositeInternalWires = internalWires;
    instance._compositeRealRect = { ...entry.realRect };
    instance._compositeScale = entry.scale || 1;
    // "scaleX"/"scaleY" (ver applyCompositeScale/session.js) — sessão salva
    // ANTES desta opção existir não tem os dois campos ainda; cai no mesmo
    // valor de "entry.scale" nesse caso (comportamento uniforme de sempre).
    instance._compositeScaleX = Number.isFinite(entry.scaleX) ? entry.scaleX : (entry.scale || 1);
    instance._compositeScaleY = Number.isFinite(entry.scaleY) ? entry.scaleY : (entry.scale || 1);
    instance._compositeShowContent = !!entry.showContent;
    instance._compositePeeking = false;
    instance._compositeTerminalLayout = entry.terminalLayout === 'real' ? 'real' : 'edge';
    instance._compositeShowTerminalMarkers = !!entry.showTerminalMarkers;
    // "!== false" (não "!!"): sessão salva ANTES desta opção existir não tem
    // o campo ainda — nesse caso o padrão continua ligado (era o único
    // comportamento possível antes), em vez de virar "false" por omissão.
    instance._compositeTerminalSnapToGrid = entry.terminalSnapToGrid !== false;
    // Título configurável (ver buildCompositeComponent, acima) — sessão
    // salva antes desta opção existir não tem o campo ainda, então cai nos
    // mesmos padrões (sem título, 14px).
    instance._compositeTitle = entry.title || '';
    instance._compositeTitleFontSize = entry.titleFontSize || 14;

    instance._compositeExposedTerminals = (entry.exposedTerminals || []).map((bw) => ({
      wire: bw.wireIndex >= 0 ? wireObjects[bw.wireIndex] : null,
      side: bw.side || null,
      internalKind: bw.internalKind,
      internalObject: (bw.internalKind === 'object' && bw.internalObjectIndex >= 0) ? placedObjects[bw.internalObjectIndex] : null,
      internalTerminalId: bw.internalTerminalId || null,
      internalNode: (bw.internalKind === 'node' && bw.internalNodeIndex >= 0) ? gridNodes[bw.internalNodeIndex] : null,
      terminalId: null, // recalculado agora por applyCompositeScale
      dirX: bw.dirX,
      dirY: bw.dirY,
      edgeDirX: bw.edgeDirX,
      edgeDirY: bw.edgeDirY,
    }));

    // Usa os dois eixos independentes já restaurados acima (scaleX/scaleY) —
    // não só "._compositeScale" (que agora reflete só o eixo X) — senão uma
    // caixa redimensionada de forma não-uniforme (pedido do usuário, ver
    // applyCompositeScale) voltaria a ficar quadrada/proporcional só de
    // reabrir uma sessão salva.
    applyCompositeScale(instance, instance._compositeScaleX, instance._compositeScaleY);

    componentMembers.forEach((m) => { m._compositeGroup = instance; });
    nodeMembers.forEach((n) => { n._compositeGroup = instance; });
    internalWires.forEach((w) => { w._compositeGroup = instance; });

    engine.objects.push(instance);
    return instance;
  });
}

/**
 * Desfaz um agrupamento: remove a caixa e devolve os membros ao normal
 * (visíveis de novo, do jeito que estavam). Não mexe em posições — como o
 * grupo nunca teve uma posição própria independente dos membros (ver
 * MoveComponentTool.onPointerDown, tools.js — arrastar a caixa arrasta os
 * membros junto, pelo MESMO delta), "desmontar" é só parar de esconder e
 * remover a caixa, sem precisar recalcular nada.
 *
 * Fios ligados DIRETO ao terminal da PRÓPRIA caixa (ver "compositeIndex" em
 * session.js/wireEndpoint — comum para terminais expostos manualmente, sem
 * nenhum fio de fronteira automático) precisam ser removidos primeiro: o
 * terminal deles está prestes a deixar de existir (a caixa vai sumir), então
 * não faz sentido deixá-los "soltos" apontando para um objeto removido —
 * ver deleteWireAndOrphanNodes (tools.js), mesma rotina usada por
 * "Selecionar"/"Mover componente" ao apagar um fio.
 */
function dismantleCompositeComponent(engine, instance) {
  if (!instance || instance.definition.kind !== 'composite') return;
  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Componente desmontado');

  if (typeof deleteWireAndOrphanNodes === 'function') {
    const directWires = engine.objects.filter(
      (o) => o instanceof WireObject && (o.fromObject === instance || o.toObject === instance),
    );
    directWires.forEach((w) => deleteWireAndOrphanNodes(engine, w));
  }

  (instance._compositeMembers || []).forEach((m) => { m._compositeGroup = null; });
  (instance._compositeMemberNodes || []).forEach((n) => { n._compositeGroup = null; });
  (instance._compositeInternalWires || []).forEach((w) => { w._compositeGroup = null; });

  const idx = engine.objects.indexOf(instance);
  if (idx >= 0) engine.objects.splice(idx, 1);
}

/**
 * Posição de desenho de um terminal de COMPONENTE (object/terminalId) —
 * null se ele não estiver escondido dentro de uma caixa colapsada no
 * momento (nesse caso quem chamou deve usar a posição real de sempre). Ver
 * WireObject._endpoint, tools.js — é lá que isto é consultado (com guarda
 * "typeof ... === 'function'", então nada quebra se este arquivo não tiver
 * sido carregado por algum motivo).
 */
function findCompositeTerminalPosition(object, terminalId) {
  const group = object._compositeGroup;
  // "._compositeInSubEditor" (ver openCompositeSubEditor, mais abaixo): SEM
  // esta checagem, um fio ligado a um terminal recém-exposto (ver
  // CompositeTerminalTool) tinha sua ponta redirecionada para a posição do
  // terminal NA CAIXA (que pode ficar bem longe da posição real, projetada
  // na borda — ver projectDirectionToBoxEdge) mesmo DENTRO do próprio
  // segundo editor — dando a impressão de que o fio "mudou de lugar"/ligou
  // em outro terminal sozinho (bug relatado pelo usuário). Dentro do
  // segundo editor, tudo deve aparecer na posição REAL, sempre.
  if (!group || group._compositeShowContent || group._compositePeeking || group._compositeInSubEditor) return null;
  const match = (group._compositeExposedTerminals || []).find(
    (bw) => bw.internalKind === 'object' && bw.internalObject === object && bw.internalTerminalId === terminalId,
  );
  if (!match) return null;
  const term = group.definition.terminals.find((t) => t.id === match.terminalId);
  return term ? { x: group.x + term.x, y: group.y + term.y } : null;
}

/** Mesma ideia de findCompositeTerminalPosition, para o lado do fio que termina num NÓ (GridNode) em vez de num terminal de componente. */
function findCompositeNodePosition(node) {
  const group = node._compositeGroup;
  if (!group || group._compositeShowContent || group._compositePeeking || group._compositeInSubEditor) return null;
  const match = (group._compositeExposedTerminals || []).find(
    (bw) => bw.internalKind === 'node' && bw.internalNode === node,
  );
  if (!match) return null;
  const term = group.definition.terminals.find((t) => t.id === match.terminalId);
  return term ? { x: group.x + term.x, y: group.y + term.y } : null;
}

/**
 * Liga/desliga a exposição de um terminal de componente OU nó interno, como
 * terminal no "mundo externo" (ver ferramenta "Terminal", CompositeTerminalTool,
 * usada dentro do segundo editor — openCompositeSubEditor). "endpoint" tem o
 * mesmo formato devolvido por findEndpointAt (tools.js): { kind: 'terminal',
 * object, terminalId, x, y } ou { kind: 'node', node, x, y }.
 *
 * Se já estava exposto, remove (some o terminal da caixa — se havia um fio de
 * fronteira de verdade ligado a ele, ele passa a ficar "solto", sem posição de
 * desenho redirecionada — volta a aparecer na posição real, dentro da caixa
 * colapsada, o que não é ideal mas não quebra nada eletricamente). Se não
 * estava, adiciona uma entrada nova (sem fio associado ainda — "wire: null"),
 * com a direção calculada a partir do centro real do grupo até a posição real
 * do terminal/nó clicado — mesma referência usada por fios de fronteira
 * automáticos (ver buildCompositeComponent), para se comportar igual ao
 * reposicionar a caixa na borda mais próxima dessa direção.
 */
/**
 * Índice de "endpoint" (mesmo formato de findEndpointAt, tools.js) dentro de
 * "instance._compositeExposedTerminals", ou -1 se ainda não está exposto —
 * fatorado à parte de toggleCompositeTerminalExposure (que faz a MESMA
 * busca) para ser reaproveitado pela dica de hover do CompositeTerminalTool
 * ("ligar ao pino externo" / "desligar do pino externo", mais abaixo).
 */
function _compositeExposedTerminalIndex(instance, endpoint) {
  if (!endpoint) return -1;
  const list = instance._compositeExposedTerminals;
  const isNode = endpoint.kind === 'node';
  return list.findIndex((bw) => (isNode
    ? (bw.internalKind === 'node' && bw.internalNode === endpoint.node)
    : (bw.internalKind === 'object' && bw.internalObject === endpoint.object && bw.internalTerminalId === endpoint.terminalId)));
}

function toggleCompositeTerminalExposure(instance, endpoint) {
  if (!endpoint) return;
  const list = instance._compositeExposedTerminals;
  const isNode = endpoint.kind === 'node';
  const idx = _compositeExposedTerminalIndex(instance, endpoint);

  if (idx >= 0) {
    list.splice(idx, 1);
  } else {
    const real = instance._compositeRealRect;
    const centerX = real.x + real.width / 2;
    const centerY = real.y + real.height / 2;
    list.push({
      wire: null,
      side: null,
      internalKind: isNode ? 'node' : 'object',
      internalObject: isNode ? null : endpoint.object,
      internalTerminalId: isNode ? null : endpoint.terminalId,
      internalNode: isNode ? endpoint.node : null,
      terminalId: null, // preenchido de novo em applyCompositeScale
      dirX: endpoint.x - centerX,
      dirY: endpoint.y - centerY,
    });
  }

  // Reaplica os dois eixos independentes atuais (não achata pra
  // "._compositeScale" sozinho — ver applyCompositeScale) — só recalcula
  // "definition.terminals" para refletir o terminal exposto adicionado/
  // removido, sem mudar o tamanho/forma da caixa.
  applyCompositeScale(instance, instance._compositeScaleX, instance._compositeScaleY);
}

/**
 * Ferramenta "Lupa": nenhuma ação de clique própria — só observa, a cada
 * movimento do cursor, se ele está em cima de uma caixa "Montar componente"
 * (definition.kind === 'composite') e liga/desliga
 * "_compositePeeking" nela enquanto o cursor entra/sai — é o que faz
 * _renderComposite (tools.js) mostrar o conteúdo temporariamente, sem
 * precisar abrir o diálogo nem ligar "mostrar conteúdo" permanentemente.
 */
class MagnifierTool extends Tool {
  constructor() {
    super('magnifier', 'Lupa (ver conteúdo)', MAGNIFIER_TOOL_ICON_SVG);
    this._hoveredGroup = null;
    this.pointerWorld = { x: 0, y: 0 };
  }

  onDeactivate() {
    if (this._hoveredGroup) { this._hoveredGroup._compositePeeking = false; this._hoveredGroup = null; }
  }

  onPointerMove(worldPos, engine) {
    this.pointerWorld = worldPos;
    const hit = hitTestPlacedComponent(engine, worldPos.x, worldPos.y);
    // Enquanto a Lupa mostra o conteúdo (".compositePeeking"), os membros
    // ficam visíveis E de novo testáveis por hit-test individualmente (ver
    // isHiddenByCompositeGroup) — então, bem em cima do desenho de verdade
    // de um membro (que tem "tinta" ali), o teste PRECISO (ver
    // hitTestPlacedComponent/componentPreciseHit) passa a escolher o
    // MEMBRO em vez da caixa (que só tem contorno, sem preenchimento no
    // meio) — sem este tratamento, "hit" virava um componente comum (não
    // "kind === 'composite'") bem no meio do grupo, desligando a Lupa
    // naquele exato pixel; no quadro seguinte o membro voltava a ficar
    // escondido (peeking desligado), a caixa reaparecia como "hit", a Lupa
    // ligava nela de novo — e assim por diante, piscando sem parar (bug
    // relatado pelo usuário). Resolvido considerando "._compositeGroup" do
    // que foi acertado (a MESMA referência de grupo, tanto vindo da caixa
    // quanto de qualquer membro dela) como o grupo "sob o cursor agora",
    // em vez de exigir que o hit seja a caixa em si.
    const group = hit
      ? (hit.definition.kind === 'composite' ? hit : (hit._compositeGroup || null))
      : null;
    if (group === this._hoveredGroup) return;
    if (this._hoveredGroup) this._hoveredGroup._compositePeeking = false;
    if (group) group._compositePeeking = true;
    this._hoveredGroup = group;
  }

  cursorFor() { return 'zoom-in'; }
}

const MAGNIFIER_TOOL_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="20" height="20">
    <circle cx="10" cy="10" r="6" stroke="#ccc" stroke-width="1.5" fill="none"/>
    <line x1="14.5" y1="14.5" x2="20" y2="20" stroke="#ccc" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`;

/**
 * Ferramenta "Terminal" (só existe dentro do segundo editor — ver
 * openCompositeSubEditor, mais abaixo): clicar num terminal de componente ou
 * num nó, ali dentro da grade aninhada, liga/desliga a exposição dele como
 * terminal da caixa no mundo externo (ver toggleCompositeTerminalExposure).
 * Desenha um anel verde em cada terminal/nó já exposto, e um anel tracejado
 * azul no que está sob o cursor agora (candidato a expor/remover no próximo
 * clique) — feedback visual simples, sem precisar de nenhum diálogo.
 */
class CompositeTerminalTool extends Tool {
  constructor(instance) {
    // Rótulo do botão (pedido do usuário: "No botão 'Terminal', coloque
    // 'Terminal (liga-se ao pino externo)'") — deixa mais claro, só de olhar
    // a barra de ferramentas do segundo editor, o que esta ferramenta faz
    // (liga/desliga a exposição de um terminal/nó interno ao "pino externo"
    // — o terminal correspondente na caixa colapsada, visível na grade
    // principal).
    super('composite-terminal', 'Terminal (liga-se ao pino externo)', TERMINAL_TOOL_ICON_SVG);
    this._instance = instance;
    this.pointerWorld = { x: 0, y: 0 };
  }

  onPointerMove(worldPos) {
    this.pointerWorld = worldPos;
  }

  onClick(worldPos, engine) {
    const endpoint = findEndpointAt(engine, worldPos.x, worldPos.y);
    if (!endpoint) return;
    toggleCompositeTerminalExposure(this._instance, endpoint);
  }

  cursorFor() { return 'crosshair'; }

  renderGhost(ctx, camera, engine) {
    // Com a ferramenta "Terminal" ativa, mostra os MESMOS três elementos que
    // o checkbox "Sempre destacar terminais expostos" já desenha (ver
    // renderExposedTerminalMarkers, função compartilhada logo abaixo): anel
    // verde (posição real), anel azul (posição na borda da caixa colapsada,
    // só no modo "edge") e a linha tracejada ligando os dois — antes só o
    // anel verde aparecia aqui, faltando o azul e a ligação (pedido do
    // usuário: "mostra não só os anéis verdes, mas também os azuis e a
    // ligação entre eles").
    renderExposedTerminalMarkers(ctx, camera, this._instance);

    const hit = findEndpointAt(engine, this.pointerWorld.x, this.pointerWorld.y);
    if (hit) {
      ctx.save();
      ctx.strokeStyle = '#4fc3f7';
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      const sx = hit.x * camera.scale + camera.x;
      const sy = hit.y * camera.scale + camera.y;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(4, 7 * camera.scale), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Dica de texto ao passar o cursor sobre um terminal/nó (o "anel
      // verde" da grade aninhada, ver renderExposedTerminalMarkers) — pedido
      // do usuário: "quando passar o cursor em cima de um terminal (verde)
      // presente na grade, se ainda não foi definido aparece 'ligar ao pino
      // externo', porém se já foi definido, então, aparece 'desligar do
      // pino externo'". Desenhada direto no canvas (não há um mecanismo de
      // tooltip HTML nesta grade aninhada) — um balão simples de texto com
      // fundo escuro, ancorado um pouco acima/à direita do anel.
      const already = _compositeExposedTerminalIndex(this._instance, hit) >= 0;
      const label = already ? 'desligar do pino externo' : 'ligar ao pino externo';
      ctx.save();
      ctx.font = '12px sans-serif';
      const textWidth = ctx.measureText(label).width;
      const bx = sx + 12;
      const by = sy - 12 - 18;
      ctx.fillStyle = 'rgba(20, 20, 20, 0.92)';
      ctx.fillRect(bx - 6, by - 14, textWidth + 12, 20);
      ctx.strokeStyle = already ? '#ff8a65' : '#8bc34a';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 6, by - 14, textWidth + 12, 20);
      ctx.fillStyle = '#f0f0f0';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx, by - 4);
      ctx.restore();
    }
  }
}

/**
 * Posição REAL (dentro da grade aninhada) de um terminal exposto — mesma
 * regra em qualquer lugar que precise dela (CompositeTerminalTool,
 * CompositeExposedTerminalMarkers): nó, usa a posição do próprio nó;
 * terminal de componente, soma a posição do componente à posição relativa
 * do terminal na definição dele.
 */
function _compositeExposedTerminalWorldPos(bw) {
  if (bw.internalKind === 'node') return { x: bw.internalNode.x, y: bw.internalNode.y };
  const term = bw.internalObject.definition.terminals.find((t) => t.id === bw.internalTerminalId);
  return { x: bw.internalObject.x + (term ? term.x : 0), y: bw.internalObject.y + (term ? term.y : 0) };
}

/**
 * Desenha, para cada terminal exposto de "instance", os TRÊS elementos que
 * deixam claro onde ele está e para onde "sai" no mundo externo: um anel
 * VERDE na posição real (dentro da grade aninhada), um anel AZUL na posição
 * onde ele aparece na caixa colapsada (só no modo "Sobre o contorno da
 * caixa" — ver applyCompositeScale) e uma linha tracejada ligando os dois,
 * deixando claro que são o MESMO terminal, só desenhado em dois lugares.
 * Compartilhada entre CompositeExposedTerminalMarkers (o checkbox "Sempre
 * destacar terminais expostos", sempre visível independente da ferramenta
 * ativa) e CompositeTerminalTool (a ferramenta "Terminal" propriamente dita
 * — antes só desenhava o anel verde sozinho, sem o azul nem a ligação,
 * bug relatado pelo usuário).
 */
function renderExposedTerminalMarkers(ctx, camera, instance) {
  const showEdgeProxy = (instance._compositeTerminalLayout || 'edge') === 'edge';

  ctx.save();
  ctx.strokeStyle = '#8bc34a';
  ctx.lineWidth = 2;
  instance._compositeExposedTerminals.forEach((bw, i) => {
    const w = _compositeExposedTerminalWorldPos(bw);
    const sx = w.x * camera.scale + camera.x;
    const sy = w.y * camera.scale + camera.y;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(5, 9 * camera.scale), 0, Math.PI * 2);
    ctx.stroke();

    if (!showEdgeProxy) return;
    const term = instance.definition.terminals[i];
    if (!term) return;
    const ex = (instance.x + term.x) * camera.scale + camera.x;
    const ey = (instance.y + term.y) * camera.scale + camera.y;

    ctx.save();
    ctx.strokeStyle = 'rgba(79, 195, 247, 0.6)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#4fc3f7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(4, 7 * camera.scale), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });
  ctx.restore();
}

/**
 * Objeto simples (não interativo) que desenha os marcadores de todo
 * terminal atualmente exposto (ver renderExposedTerminalMarkers, acima) —
 * MESMO sem a ferramenta "Terminal" ativa (ver checkbox "Sempre destacar
 * terminais expostos" no cabeçalho do segundo editor). ".enabled" liga/
 * desliga sem precisar recriar o objeto.
 */
class CompositeExposedTerminalMarkers {
  constructor(instance) {
    this.instance = instance;
    this.enabled = false;
  }

  isOutsideViewport() { return false; }

  render(ctx, camera) {
    if (!this.enabled) return;
    renderExposedTerminalMarkers(ctx, camera, this.instance);
  }
}

// Forma igual ao terminal VERDE de sempre (ver TERMINAL_RADIUS/desenho do
// terminal, component-editor.js: círculo com fundo escuro e um anel colorido
// de 2px por cima), só que na cor AZUL já usada neste editor — pedido do
// usuário: "mude o ícone do Terminal para um igual ao verde que você fez,
// só que azul" / "o ícone do terminal (preserve a cor), faça-o semelhante ao
// terminal verde (apenas na forma do desenho do ícone)". Antes, esta
// ferramenta tinha uma forma totalmente diferente (retângulo + tracinhos),
// sem nenhuma relação visual com o terminal de verdade.
const TERMINAL_TOOL_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="20" height="20">
    <circle cx="12" cy="12" r="7" fill="#1e1e1e" stroke="#4fc3f7" stroke-width="2.5"/>
  </svg>`;

/**
 * "Segundo editor" de um componente montado: abre um painel de tela cheia,
 * flutuando por cima da grade principal, com sua PRÓPRIA grade/câmera/barra
 * de ferramentas — mostrando os componentes/nós/fios internos do grupo NAS
 * MESMAS referências de objeto (não cópias: engine.objects deste sub-editor
 * aponta para os mesmos CustomComponentObject/GridNode/WireObject que já
 * existiam) — então mover, religar ou marcar um terminal aqui dentro reflete
 * direto na simulação principal, sem nenhuma sincronização manual.
 *
 * Enquanto este editor está aberto, o engine PRINCIPAL é suspenso
 * (outerEngine.suspend() — ver engine.js) para que os listeners de
 * mousemove/mouseup/keydown (que ficam no "window", não no canvas) não
 * disparem duas vezes; ao fechar, é resumido de novo (outerEngine.resume()).
 *
 * LIMITAÇÃO (ver cabeçalho do arquivo): só o conteúdo INTERNO aparece aqui —
 * os fios de fronteira (que saem da caixa) continuam só na grade principal.
 */
/**
 * Objeto simples (não interativo) que desenha a grade de fundo do segundo
 * editor — pontos ou linhas, ligada/desligada pelo campo "Grade" do
 * cabeçalho. Lê "engine._cseGridStyle" ('none' | 'dots' | 'lines') a cada
 * quadro, então basta mudar esse campo no engine para o desenho reagir, sem
 * precisar recriar nada.
 */
class CompositeGridBackground {
  isOutsideViewport() { return false; } // sempre "visível": cobre a tela toda por conta própria
  render(ctx, camera, canvas, engine) {
    const style = engine._cseGridStyle || 'none';
    if (style === 'none') return;

    const spacing = 40; // só visual — nada a ver com WORLD_GRID_SPACING (encaixe de posição, tools.js)
    const startX = Math.floor((-camera.x / camera.scale) / spacing) * spacing;
    const startY = Math.floor((-camera.y / camera.scale) / spacing) * spacing;
    const endX = (canvas.width - camera.x) / camera.scale;
    const endY = (canvas.height - camera.y) / camera.scale;

    ctx.save();
    if (style === 'lines') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = startX; x <= endX; x += spacing) {
        const sx = x * camera.scale + camera.x;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, canvas.height);
      }
      for (let y = startY; y <= endY; y += spacing) {
        const sy = y * camera.scale + camera.y;
        ctx.moveTo(0, sy);
        ctx.lineTo(canvas.width, sy);
      }
      ctx.stroke();
    } else if (style === 'dots') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      for (let x = startX; x <= endX; x += spacing) {
        for (let y = startY; y <= endY; y += spacing) {
          const sx = x * camera.scale + camera.x;
          const sy = y * camera.scale + camera.y;
          ctx.beginPath();
          ctx.arc(sx, sy, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
}

/**
 * Objeto simples (não interativo) que desenha a caixa "como ela apareceria
 * colapsada na grade principal" — um retângulo pontilhado do tamanho ATUAL
 * de definition.width/height (já reflete a escala escolhida), centrado na
 * mesma posição (instance.x/y) usada pelos membros internos DE VERDADE
 * (mostrados em coordenadas reais aqui dentro) — é assim que dá para ver, em
 * escala, o quanto a caixa vai "encolher" ou não o grupo em relação ao
 * tamanho real dos componentes.
 */
class CompositeBoxPreview {
  constructor(instance) {
    this.instance = instance;
  }

  isOutsideViewport() { return false; }

  render(ctx, camera) {
    const { instance } = this;
    const halfW = instance.definition.width / 2;
    const halfH = instance.definition.height / 2;
    const left = (instance.x - halfW) * camera.scale + camera.x;
    const top = (instance.y - halfH) * camera.scale + camera.y;
    const w = instance.definition.width * camera.scale;
    const h = instance.definition.height * camera.scale;

    ctx.save();
    ctx.strokeStyle = '#4fc3f7';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(left, top, w, h);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = '#4fc3f7';
    ctx.font = '11px sans-serif';
    ctx.fillText('Caixa (como aparece colapsada)', left, top - 6);
    ctx.restore();
  }
}

/**
 * Ferramenta "Redimensionar caixa": alças em TODOS os 4 cantos e nos 4
 * pontos médios das bordas da prévia da caixa (ver CompositeBoxPreview,
 * acima) — antes só existia uma alça no canto inferior-direito (bug
 * relatado pelo usuário: "atualmente, só funciona no canto inferior
 * direito"). Arrastar qualquer uma muda "instance._compositeScale" (aplicado
 * via applyCompositeScale), permitindo posicionar os terminais relativos ao
 * NOVO tamanho da caixa visualmente, sem precisar digitar um número na
 * escala do cabeçalho.
 *
 * LIMITAÇÃO DOCUMENTADA (de propósito, para não surpreender quem for mexer
 * aqui depois): a caixa continua sempre CENTRADA em instance.x/instance.y e
 * a escala continua UNIFORME nos dois eixos (mesma arquitetura de sempre —
 * ver applyCompositeScale) — isto é, mesmo agarrando só uma alça de BORDA
 * (topo/baixo/esquerda/direita, não um canto), a caixa inteira cresce ou
 * encolhe a partir do CENTRO, preservando a proporção largura/altura
 * original. Suportar um redimensionamento de verdade INDEPENDENTE por eixo
 * (só a largura OU só a altura) exigiria reescrever toda a "câmera virtual"
 * usada para desenhar o conteúdo interno quando a caixa está mostrando
 * conteúdo (_renderComposite, tools.js — hoje usa uma única escala igual
 * para X e Y; membros internos ficariam esticados/deformados com uma escala
 * diferente por eixo) — fora do escopo deste ajuste. O que MUDA agora é só
 * que qualquer uma das 8 alças serve para agarrar e redimensionar (mais
 * fácil de "pegar" visualmente), calculando a escala a partir da direção
 * predominante daquela alça (uma alça de borda horizontal usa só a distância
 * em X; uma de borda vertical, só em Y; um canto usa as duas, como sempre).
 *
 * Segurando Shift durante o arraste (pedido do usuário: "Se segurar o
 * shift, a caixa vai aumentando ou diminuindo alinhando-se à grade"), a
 * posição do CURSOR é encaixada na grade do mundo antes de calcular o novo
 * tamanho (mesmo helper "snapToWorldGrid", tools.js, usado em qualquer outro
 * arrasto da grade) — sem Shift, o tamanho continua livre, exatamente como
 * antes desta opção existir.
 */
class CompositeBoxResizeTool extends Tool {
  constructor(instance) {
    super('cse-resize', 'Redimensionar caixa', CSE_RESIZE_TOOL_ICON_SVG);
    this.instance = instance;
    this._draggingHandle = null; // { dx, dy } normalizado (-1/0/1 em cada eixo) da alça agarrada
    this._dragAnchor = null; // { x, y } — lado OPOSTO à alça, fixo no mundo durante o arrasto (ver onPointerDown/onPointerDrag)
    // Arrasto da caixa INTEIRA (mover, não redimensionar) — pedido do
    // usuário: "quando o cursor estiver em cima da caixa, mas não em cima de
    // uma das alças, ao clicar e arrastar... vamos implementar o 'mover' da
    // caixa". { grabOffsetX, grabOffsetY } — deslocamento do clique em
    // relação ao centro (instance.x/y), preservado durante o arrasto (mesma
    // ideia de MoveComponentTool.beginDrag, tools.js — evita o "salto" do
    // centro da caixa para debaixo do cursor).
    this._draggingMove = null;
    this.pointerWorld = { x: 0, y: 0 };
  }

  /** true quando "worldPos" cai dentro do retângulo da caixa (não numa alça) — usado por onPointerDown/cursorFor para decidir entre redimensionar e mover. */
  _insideBox(worldPos) {
    const { instance } = this;
    const halfW = instance.definition.width / 2;
    const halfH = instance.definition.height / 2;
    return worldPos.x >= instance.x - halfW && worldPos.x <= instance.x + halfW
      && worldPos.y >= instance.y - halfH && worldPos.y <= instance.y + halfH;
  }

  /**
   * As 8 alças (canto/borda) em coordenadas relativas ao centro da caixa
   * ATUAL — cada uma tem "dx"/"dy" em {-1, 0, 1} indicando que lado(s) ela
   * representa (usado tanto para achar a posição quanto para decidir, no
   * arrasto, se a distância em X e/ou em Y conta para o novo tamanho).
   */
  _handles() {
    const { instance } = this;
    const halfW = instance.definition.width / 2;
    const halfH = instance.definition.height / 2;
    return [
      { dx: -1, dy: -1, x: instance.x - halfW, y: instance.y - halfH, cursor: 'nwse-resize' }, // canto sup-esq
      { dx: 0, dy: -1, x: instance.x, y: instance.y - halfH, cursor: 'ns-resize' }, // borda topo
      { dx: 1, dy: -1, x: instance.x + halfW, y: instance.y - halfH, cursor: 'nesw-resize' }, // canto sup-dir
      { dx: -1, dy: 0, x: instance.x - halfW, y: instance.y, cursor: 'ew-resize' }, // borda esquerda
      { dx: 1, dy: 0, x: instance.x + halfW, y: instance.y, cursor: 'ew-resize' }, // borda direita
      { dx: -1, dy: 1, x: instance.x - halfW, y: instance.y + halfH, cursor: 'nesw-resize' }, // canto inf-esq
      { dx: 0, dy: 1, x: instance.x, y: instance.y + halfH, cursor: 'ns-resize' }, // borda baixo
      { dx: 1, dy: 1, x: instance.x + halfW, y: instance.y + halfH, cursor: 'nwse-resize' }, // canto inf-dir (o único que existia antes)
    ];
  }

  _nearestHandle(worldPos) {
    let best = null;
    let bestDist = Infinity;
    for (const h of this._handles()) {
      const d = Math.hypot(worldPos.x - h.x, worldPos.y - h.y);
      if (d <= 14 && d < bestDist) { bestDist = d; best = h; }
    }
    return best;
  }

  onPointerMove(worldPos) {
    this.pointerWorld = worldPos;
  }

  onPointerDown(worldPos) {
    const handle = this._nearestHandle(worldPos);
    if (handle) {
      this._draggingHandle = handle;
      // Ponto do lado OPOSTO ao da alça agarrada (ex.: arrastando o canto
      // inferior direito, o ponto guardado aqui é o canto SUPERIOR
      // ESQUERDO) — capturado uma vez, no início do arrasto, e usado como
      // ÂNCORA fixa no mundo enquanto a caixa é redimensionada (ver
      // onPointerDrag, abaixo). Pedido do usuário: "parece que [o
      // redimensionar] sempre fica orientado em relação ao centro, não deve
      // ser assim... se clica e arrasta o canto inferior direito, só o
      // canto inferior direito 'se move' em relação a grade, os outros
      // cantos ficam 'parados'".
      const { instance } = this;
      this._dragAnchor = {
        x: instance.x - handle.dx * (instance.definition.width / 2),
        y: instance.y - handle.dy * (instance.definition.height / 2),
      };
      return true;
    }
    // Nenhuma alça: se o clique caiu dentro do corpo da caixa (não fora
    // dela), começa a MOVER a caixa inteira em vez de não fazer nada — pedido
    // do usuário (ver comentário no construtor, acima). Fora da caixa: nada
    // (mesmo comportamento de antes).
    if (this._insideBox(worldPos)) {
      this._draggingMove = {
        grabOffsetX: worldPos.x - this.instance.x,
        grabOffsetY: worldPos.y - this.instance.y,
      };
      return true;
    }
    return false;
  }

  onPointerDrag(worldPos, engine, e) {
    if (this._draggingMove) {
      const { instance } = this;
      const usePos = e && e.shiftKey && typeof snapToWorldGrid === 'function'
        ? snapToWorldGrid({ x: worldPos.x - this._draggingMove.grabOffsetX, y: worldPos.y - this._draggingMove.grabOffsetY })
        : { x: worldPos.x - this._draggingMove.grabOffsetX, y: worldPos.y - this._draggingMove.grabOffsetY };
      instance.x = usePos.x;
      instance.y = usePos.y;
      return;
    }
    if (!this._draggingHandle) return;
    const { instance } = this;
    const real = instance._compositeRealRect;
    // Shift = alinhar o CURSOR à grade antes de medir a distância (pedido do
    // usuário: "Se segurar o shift, a caixa vai aumentando ou diminuindo
    // alinhando-se à grade") — sem Shift, tamanho livre, como sempre. "e" é
    // o MouseEvent de verdade (ver engine.js, Engine._onMouseMove — chama
    // "activeTool.onPointerDrag(worldPos, this, e)"), então "e.shiftKey"
    // reflete a tecla pressionada NAQUELE instante do arrasto.
    const usePos = e && e.shiftKey && typeof snapToWorldGrid === 'function'
      ? snapToWorldGrid(worldPos) : worldPos;
    const { dx: hdx, dy: hdy } = this._draggingHandle;
    const anchor = this._dragAnchor;
    // Distância da ÂNCORA (lado oposto, fixa desde onPointerDown — ver
    // acima) até o cursor em cada eixo — antes disto era medido a partir do
    // CENTRO da caixa, o que fazia os dois lados se moverem juntos, um para
    // cada direção, ao redimensionar (bug relatado pelo usuário). Só entram
    // no cálculo os eixos que a alça agarrada realmente representa (uma
    // alça de borda pura, dx ou dy === 0, ignora o eixo perpendicular; um
    // canto usa os dois, cada um com sua própria proporção).
    const distX = Math.abs(usePos.x - anchor.x);
    const distY = Math.abs(usePos.y - anchor.y);
    let scaleX = distX / Math.max(1, real.width);
    let scaleY = distY / Math.max(1, real.height);
    const curScaleX = instance._compositeScaleX !== undefined ? instance._compositeScaleX : instance._compositeScale;
    const curScaleY = instance._compositeScaleY !== undefined ? instance._compositeScaleY : instance._compositeScale;
    let nextScaleX = hdx !== 0 ? scaleX : curScaleX;
    let nextScaleY = hdy !== 0 ? scaleY : curScaleY;
    // "Redimensionar proporcionalmente" (task #344) — pedido do usuário: uma
    // opção nova no cabeçalho deste editor. Só faz sentido numa alça de
    // CANTO (hdx e hdy != 0 ao mesmo tempo — uma alça de BORDA pura só mexe
    // num eixo por natureza, "proporcional" não teria o que fazer ali):
    // força os dois eixos a usarem o MESMO fator de escala (o maior dos
    // dois, calculado a partir do cursor — sensação de "puxar" o canto
    // continua natural em vez de travar no menor deles).
    if (instance._compositeResizeProportional && hdx !== 0 && hdy !== 0) {
      const uniform = Math.max(scaleX, scaleY);
      nextScaleX = uniform;
      nextScaleY = uniform;
    }
    applyCompositeScale(
      instance,
      Math.max(0.2, Math.min(5, nextScaleX)),
      Math.max(0.2, Math.min(5, nextScaleY)),
    );
    // "Alinhar ao centro" (task #344) — pedido do usuário: a segunda opção
    // nova, trazendo de volta o comportamento ANTIGO (antes do "ancorado no
    // lado oposto" da sessão passada) como opção, em vez de removido: com
    // esta opção LIGADA, a caixa continua sempre centrada em torno do MESMO
    // "instance.x/y" (nunca reposicionado) — os dois lados opostos se movem
    // juntos, simetricamente. Desligada (padrão): comportamento de sempre,
    // reposiciona o centro da caixa para que o lado OPOSTO ao da alça
    // arrastada continue exatamente na âncora capturada, deixando os demais
    // lados parados em relação à grade.
    if (!instance._compositeResizeAlignCenter) {
      if (hdx !== 0) instance.x = anchor.x + hdx * (instance.definition.width / 2);
      if (hdy !== 0) instance.y = anchor.y + hdy * (instance.definition.height / 2);
    }
  }

  onPointerUp() {
    this._draggingHandle = null;
    this._dragAnchor = null;
    this._draggingMove = null;
  }

  cursorFor() {
    const handle = this._nearestHandle(this.pointerWorld);
    if (handle) return handle.cursor;
    // Corpo da caixa (não alça): cursor de "mover", já indicando o novo
    // comportamento de clicar+arrastar fora das alças (ver onPointerDown).
    if (this._draggingMove || this._insideBox(this.pointerWorld)) return 'move';
    return null;
  }

  renderGhost(ctx, camera) {
    ctx.save();
    ctx.fillStyle = '#4fc3f7';
    for (const h of this._handles()) {
      const sx = h.x * camera.scale + camera.x;
      const sy = h.y * camera.scale + camera.y;
      ctx.fillRect(sx - 5, sy - 5, 10, 10);
    }
    ctx.restore();
  }
}

const CSE_RESIZE_TOOL_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="20" height="20">
    <rect x="4" y="4" width="16" height="16" stroke="#ccc" stroke-width="1.5" fill="none" stroke-dasharray="3,2"/>
    <path d="M14 20h6v-6" stroke="#4fc3f7" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M10 4H4v6" stroke="#4fc3f7" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;

/**
 * Ferramenta "Mover terminal (borda)": só faz sentido no modo "Sobre o
 * contorno da caixa" (ver applyCompositeScale/select "Posição dos terminais
 * expostos", no cabeçalho do segundo editor) — arrasta o marcador azul (a
 * posição de cada terminal exposto NA caixa colapsada, ver
 * CompositeExposedTerminalMarkers) livremente ao redor do contorno,
 * deixando escolher manualmente de que lado/posição da borda cada um vai
 * "sair" na grade principal, em vez de sempre a projeção automática mais
 * próxima da posição real do componente/nó interno.
 *
 * Tecnicamente, arrastar só muda a DIREÇÃO usada por
 * projectDirectionToBoxEdge — guardada à parte, em "bw.edgeDirX/edgeDirY"
 * (diferente de "bw.dirX/dirY", a direção original calculada a partir da
 * posição real, que continua servindo de valor inicial e também é usada
 * pelo modo "Na posição real") — como essa função sempre projeta qualquer
 * direção na borda ATUAL da caixa (não importa o tamanho), mover o cursor
 * ao redor do contorno desliza o terminal por ele de um jeito natural, e
 * continua funcionando certinho mesmo depois de redimensionar a caixa.
 */
class CompositeMoveTerminalTool extends Tool {
  constructor(instance) {
    super('cse-move-terminal', 'Mover terminal (borda)', CSE_MOVE_TERMINAL_ICON_SVG);
    this.instance = instance;
    this._draggingIndex = -1;
    this.pointerWorld = { x: 0, y: 0 };
  }

  onDeactivate() {
    this._draggingIndex = -1;
  }

  /** Posição (no mundo) de cada marcador arrastável — a mesma posição do anel azul desenhado por CompositeExposedTerminalMarkers. */
  _handles() {
    const { instance } = this;
    return instance._compositeExposedTerminals
      .map((bw, i) => {
        const term = instance.definition.terminals[i];
        if (!term) return null;
        return { index: i, x: instance.x + term.x, y: instance.y + term.y };
      })
      .filter(Boolean);
  }

  _nearestHandle(worldPos) {
    let best = null;
    let bestDist = Infinity;
    for (const h of this._handles()) {
      const d = Math.hypot(worldPos.x - h.x, worldPos.y - h.y);
      if (d <= 14 && d < bestDist) { bestDist = d; best = h; }
    }
    return best;
  }

  _isEdgeMode() {
    return (this.instance._compositeTerminalLayout || 'edge') === 'edge';
  }

  onPointerMove(worldPos) {
    this.pointerWorld = worldPos;
  }

  onPointerDown(worldPos) {
    if (!this._isEdgeMode()) return false;
    const handle = this._nearestHandle(worldPos);
    if (!handle) return false;
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Terminal movido na borda');
    this._draggingIndex = handle.index;
    return true;
  }

  onPointerDrag(worldPos) {
    if (this._draggingIndex < 0) return;
    const { instance } = this;
    const bw = instance._compositeExposedTerminals[this._draggingIndex];
    if (!bw) { this._draggingIndex = -1; return; }
    // Encaixa o CURSOR na grade do mundo antes de calcular a direção — mesmo
    // alinhamento usado em qualquer outro arrasto da grade (nós, quebras de
    // fio). Agora OPCIONAL (ver instance._compositeTerminalSnapToGrid/
    // checkbox "Alinhar à grade" em openCompositeSubEditor, abaixo) — com o
    // checkbox desmarcado, volta a ser livre (comportamento de antes desta
    // opção existir). A direção resultante (do centro da caixa até o ponto
    // usado) é só o que projectDirectionToBoxEdge (chamada dentro de
    // applyCompositeScale) precisa pra resolver o ponto exato da borda.
    const snapEnabled = instance._compositeTerminalSnapToGrid !== false;
    const snapped = (snapEnabled && typeof snapToWorldGrid === 'function') ? snapToWorldGrid(worldPos) : worldPos;
    bw.edgeDirX = snapped.x - instance.x;
    bw.edgeDirY = snapped.y - instance.y;
    // Idem — preserva os dois eixos independentes atuais, só recalcula a
    // posição do terminal arrastado.
    applyCompositeScale(instance, instance._compositeScaleX, instance._compositeScaleY);
  }

  onPointerUp() {
    this._draggingIndex = -1;
  }

  cursorFor() {
    if (!this._isEdgeMode()) return null;
    return (this._draggingIndex >= 0 || this._nearestHandle(this.pointerWorld)) ? 'grab' : 'default';
  }

  renderGhost(ctx, camera) {
    if (!this._isEdgeMode()) {
      ctx.save();
      ctx.fillStyle = '#ffb74d';
      ctx.font = '13px sans-serif';
      ctx.fillText(
        'Mover terminal só funciona com "Sobre o contorno da caixa" habilitado (ver cabeçalho)',
        100,
        40,
      );
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.strokeStyle = '#4fc3f7';
    ctx.lineWidth = 2;
    this._handles().forEach((h, i) => {
      const sx = h.x * camera.scale + camera.x;
      const sy = h.y * camera.scale + camera.y;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(6, 11 * camera.scale), 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();

    if (this._draggingIndex < 0) {
      ctx.save();
      ctx.fillStyle = '#4fc3f7';
      ctx.font = '13px sans-serif';
      ctx.fillText('Arraste um dos anéis azuis para deslizá-lo pelo contorno da caixa', 100, 40);
      ctx.restore();
    }
  }
}

const CSE_MOVE_TERMINAL_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="20" height="20">
    <rect x="3" y="3" width="14" height="14" rx="2" stroke="#ccc" stroke-width="1.5" fill="none" stroke-dasharray="3,2"/>
    <circle cx="17" cy="17" r="3" fill="#4fc3f7"/>
    <path d="M17 10v4m0 6v4m-7-14h-4m18 0h-4m0 7h4m-18 0h4" stroke="#4fc3f7" stroke-width="1.3" stroke-linecap="round"/>
  </svg>`;

function openCompositeSubEditor(instance, outerEngine) {
  outerEngine.suspend();
  // Ver comentário em findCompositeTerminalPosition/findCompositeNodePosition
  // (acima): enquanto esta marca estiver ligada, NENHUM fio ligado a um
  // terminal exposto deste grupo tem sua ponta redirecionada para a posição
  // na caixa — sempre mostra a posição REAL, tanto dentro do segundo editor
  // quanto (se por acaso a mesma referência de fio for desenhada) na grade
  // principal enquanto este editor estiver aberto. Desligada de volta em
  // finish(), mais abaixo.
  instance._compositeInSubEditor = true;

  const overlay = document.createElement('div');
  overlay.className = 'cse-overlay';

  const canvas = document.createElement('canvas');
  canvas.className = 'cse-canvas';
  overlay.appendChild(canvas);

  const toolbarHost = document.createElement('div');
  toolbarHost.className = 'cse-toolbar-host';
  overlay.appendChild(toolbarHost);

  const header = document.createElement('div');
  header.className = 'cse-header';
  header.innerHTML = `
    <span class="cse-title">Editando componente montado</span>
    <label class="cse-field">Nome <input type="text" class="cse-name-input" /></label>
    <label class="cse-field">Escala <input type="number" step="0.1" min="0.1" class="cse-scale-input" style="width:60px" /></label>
    <label class="cse-field cse-checkbox"><input type="checkbox" class="cse-showcontent-input" /> Mostrar conteúdo na grade principal</label>
    <label class="cse-field">Grade
      <select class="cse-grid-select">
        <option value="none">Nenhuma</option>
        <option value="dots">Pontos</option>
        <option value="lines">Linhas</option>
      </select>
    </label>
    <label class="cse-field cse-checkbox"><input type="checkbox" class="cse-terminals-input" /> Sempre destacar terminais expostos</label>
    <label class="cse-field">Posição dos terminais expostos
      <select class="cse-terminal-layout-select">
        <option value="edge">Sobre o contorno da caixa</option>
        <option value="real">Na posição real</option>
      </select>
    </label>
    <label class="cse-field cse-checkbox" title="Com a caixa acima em 'Sobre o contorno da caixa': ligado (padrão), arrastar um terminal exposto (ferramenta 'Mover terminal') encaixa na mesma grade usada em qualquer outro arrasto. Desligado, o arrasto fica livre, sem encaixar em nada."><input type="checkbox" class="cse-terminal-snap-input" /> Alinhar terminais à grade</label>
    <label class="cse-field cse-checkbox" title="Ligado: arrastar uma alça de CANTO mantém a proporção largura/altura atual da caixa (os dois eixos escalam juntos). Desligado (padrão): cada eixo muda livre, independente do outro — permite achatar/esticar a caixa."><input type="checkbox" class="cse-resize-proportional-input" /> Redimensionar proporcionalmente</label>
    <label class="cse-field cse-checkbox" title="Ligado: redimensionar estica a caixa simetricamente a partir do CENTRO (comportamento antigo — os dois lados opostos se movem juntos). Desligado (padrão): só o canto/borda arrastado se move, o lado oposto fica parado (ancorado) na grade."><input type="checkbox" class="cse-resize-center-input" /> Alinhar ao centro</label>
    <span class="cse-hint">Use a ferramenta "Terminal" para marcar/desmarcar, e "Redimensionar caixa" para ajustar o tamanho da caixa (arraste a alça azul).</span>
    <button type="button" class="cse-close-btn">Concluir</button>
  `;
  overlay.appendChild(header);

  document.body.appendChild(overlay);

  const nameInput = header.querySelector('.cse-name-input');
  const scaleInput = header.querySelector('.cse-scale-input');
  const showContentInput = header.querySelector('.cse-showcontent-input');
  const gridSelect = header.querySelector('.cse-grid-select');
  const terminalsInput = header.querySelector('.cse-terminals-input');
  const terminalLayoutSelect = header.querySelector('.cse-terminal-layout-select');
  const terminalSnapInput = header.querySelector('.cse-terminal-snap-input');
  const closeBtn = header.querySelector('.cse-close-btn');
  nameInput.value = instance.definition.name;
  scaleInput.value = instance._compositeScale;
  showContentInput.checked = !!instance._compositeShowContent;
  gridSelect.value = 'dots';
  // Restaura o estado salvo NA INSTÂNCIA (ver _compositeShowTerminalMarkers,
  // acima) — antes ficava sempre "false" ao reabrir o editor, mesmo que o
  // usuário tivesse ligado da última vez (bug relatado pelo usuário).
  terminalsInput.checked = !!instance._compositeShowTerminalMarkers;
  terminalLayoutSelect.value = instance._compositeTerminalLayout || 'edge';
  terminalSnapInput.checked = instance._compositeTerminalSnapToGrid !== false;
  terminalSnapInput.addEventListener('change', () => {
    instance._compositeTerminalSnapToGrid = terminalSnapInput.checked;
  });

  // "Redimensionar proporcionalmente" e "Alinhar ao centro" (task #344) —
  // pedido do usuário: duas opções novas no cabeçalho deste editor, ambas
  // guardadas NA PRÓPRIA INSTÂNCIA (mesmo padrão de "_compositeTerminalSnapToGrid"
  // acima), lidas por CompositeBoxResizeTool.onPointerDrag (mais abaixo) —
  // desligadas por padrão, preservando o comportamento de sempre (ancorado
  // no lado oposto, cada eixo livre) até a pessoa ligar alguma.
  const resizeProportionalInput = header.querySelector('.cse-resize-proportional-input');
  const resizeCenterInput = header.querySelector('.cse-resize-center-input');
  resizeProportionalInput.checked = !!instance._compositeResizeProportional;
  resizeCenterInput.checked = !!instance._compositeResizeAlignCenter;
  resizeProportionalInput.addEventListener('change', () => {
    instance._compositeResizeProportional = resizeProportionalInput.checked;
  });
  resizeCenterInput.addEventListener('change', () => {
    instance._compositeResizeAlignCenter = resizeCenterInput.checked;
  });

  // Ao mudar a escala pelo campo numérico (em vez de arrastar a alça — ver
  // CompositeBoxResizeTool), reflete na hora na prévia da caixa.
  scaleInput.addEventListener('change', () => {
    const parsed = parseFloat(scaleInput.value);
    if (Number.isFinite(parsed) && parsed > 0) applyCompositeScale(instance, parsed);
  });

  // "Posição dos terminais expostos" (ver applyCompositeScale, acima, para
  // os dois modos): reaplica na hora, recalculando definition.terminals com
  // o novo modo — preservando os dois eixos independentes atuais (não só
  // "._compositeScale", que reflete só o eixo X — ver applyCompositeScale),
  // senão trocar de modo "achatava" de volta uma caixa redimensionada de
  // forma não-uniforme.
  terminalLayoutSelect.addEventListener('change', () => {
    instance._compositeTerminalLayout = terminalLayoutSelect.value === 'real' ? 'real' : 'edge';
    applyCompositeScale(instance, instance._compositeScaleX, instance._compositeScaleY);
  });

  const allMembers = [
    ...instance._compositeMembers,
    ...instance._compositeMemberNodes,
    ...instance._compositeInternalWires,
  ];

  // Ordem de desenho: grade de fundo (sempre atrás) -> membros de verdade
  // -> prévia da caixa -> terminais em destaque, quando ligado no cabeçalho
  // (sempre por cima de tudo).
  const gridBackground = new CompositeGridBackground();
  const boxPreview = new CompositeBoxPreview(instance);
  const terminalMarkers = new CompositeExposedTerminalMarkers(instance);
  terminalMarkers.enabled = terminalsInput.checked;

  const subEngine = new Engine(canvas);
  // Mesmas referências de objeto de verdade — ver comentário acima da função.
  subEngine.objects = [gridBackground, ...allMembers, boxPreview, terminalMarkers];
  subEngine._cseGridStyle = gridSelect.value;
  subEngine.simulationActive = outerEngine.simulationActive;
  subEngine._motorCircuito = outerEngine._motorCircuito; // quem simula é a grade de fora: daqui só se lê a tensão dos fios
  // Marca este engine como "o segundo editor de um grupo montado" — cada
  // membro/nó/fio interno CONTINUA com "._compositeGroup" apontando para
  // "instance" o tempo todo (nunca é limpo nem precisa ser restaurado ao
  // fechar); é essa marca no ENGINE, não no objeto, que faz Engine._render
  // (engine.js) e isHiddenByCompositeGroup (tools.js) tratarem os membros
  // como normalmente visíveis/testáveis SÓ dentro deste subEngine — a grade
  // PRINCIPAL continua escondendo-os do jeito de sempre, sem nenhuma
  // sincronização manual necessária (elimina a classe de bug "esqueceu de
  // restaurar ao fechar").
  subEngine._isCompositeSubEditor = true;
  subEngine.hoverHighlighter = (typeof HoverHighlighter === 'function') ? new HoverHighlighter() : null;

  // Centraliza a câmera do sub-editor no retângulo REAL do grupo (câmera
  // nova sempre nasce em x=0,y=0,scale=1 — sem isso, o conteúdo apareceria
  // fora da tela na maioria dos casos, já que o grupo pode estar em qualquer
  // canto da grade principal). Escala escolhida para caber com uma folga de
  // ~25% em torno do retângulo, dentro dos limites min/maxScale da câmera.
  const real = instance._compositeRealRect;
  const rectCenterX = real.x + real.width / 2;
  const rectCenterY = real.y + real.height / 2;
  const fitScale = Math.min(
    (canvas.width * 0.75) / Math.max(1, real.width),
    (canvas.height * 0.75) / Math.max(1, real.height),
  );
  subEngine.camera.scale = Math.min(subEngine.camera.maxScale, Math.max(subEngine.camera.minScale, fitScale || 1));
  subEngine.camera.x = canvas.width / 2 - rectCenterX * subEngine.camera.scale;
  subEngine.camera.y = canvas.height / 2 - rectCenterY * subEngine.camera.scale;

  // Reaproveita o mesmo ícone/central de notificação globais da barra
  // principal (main.js) — referência resolvida em tempo de CHAMADA desta
  // função (bem depois de main.js já ter rodado), então já existem.
  const subHand = new HandTool(
    'cse-hand',
    'Mão (padrão)',
    (typeof handTool !== 'undefined' && handTool.icon) ? handTool.icon : '',
    (typeof notificationCenter !== 'undefined') ? notificationCenter : null,
  );
  const subSelect = new SelectComponentTool('cse-select-component', 'Selecionar', SELECT_TOOL_ICON_SVG);
  const subMove = new MoveComponentTool();
  const subWire = new WireTool();
  const subTerminalTool = new CompositeTerminalTool(instance);
  const subResize = new CompositeBoxResizeTool(instance);
  const subMoveTerminal = new CompositeMoveTerminalTool(instance);

  const subToolbar = new Toolbar(
    toolbarHost,
    subEngine,
    [subHand, subSelect, subMove, subWire, subTerminalTool, subResize, subMoveTerminal],
    'cse-toolbar',
  );
  // Mesma dependência mútua usada na barra principal (ver main.js) — sem
  // isto, o "arrasto emprestado" entre "Selecionar" e "Mover componente"
  // (clicar e arrastar direto com "Selecionar" ativa) lançaria um TypeError.
  subSelect.attach(subToolbar, subMove);
  subMove.attach(subToolbar, subSelect);

  subEngine.setActiveTool(subHand);
  subToolbar._syncButtons();
  subEngine.start();

  // O cabeçalho (ver "header", acima) tem cada vez mais campos e usa
  // "flex-wrap" (style.css) — dependendo da largura da janela, ele quebra em
  // 2+ linhas e fica mais alto que os "top: 54px" fixos de
  // ".cse-toolbar-host"/"#cse-toolbar" (style.css), sobrando por cima do
  // topo da barra de ferramentas (bug relatado pelo usuário: "a barra
  // lateral acabou ficando por baixo do cabeçalho"). Em vez de um valor
  // fixo, mede a altura REAL do cabeçalho já renderizado e reposiciona a
  // barra logo abaixo dela — refeito também a cada redimensionamento da
  // janela, já que o número de linhas do cabeçalho pode mudar com a
  // largura disponível.
  const repositionToolbarBelowHeader = () => {
    const headerHeight = header.getBoundingClientRect().height;
    toolbarHost.style.top = `${headerHeight}px`;
    subToolbar.root.style.top = `${headerHeight}px`;
  };
  repositionToolbarBelowHeader();
  window.addEventListener('resize', repositionToolbarBelowHeader);

  // Grade de fundo (ver CompositeGridBackground, acima): só precisa mudar o
  // campo lido a cada quadro, sem recriar nada.
  gridSelect.addEventListener('change', () => {
    subEngine._cseGridStyle = gridSelect.value;
  });
  // "Sempre destacar terminais expostos" (ver CompositeExposedTerminalMarkers,
  // acima): liga/desliga ".enabled" E grava na instância (ver
  // _compositeShowTerminalMarkers, buildCompositeComponent) para continuar
  // marcado da próxima vez que este grupo for reaberto.
  terminalsInput.addEventListener('change', () => {
    terminalMarkers.enabled = terminalsInput.checked;
    instance._compositeShowTerminalMarkers = terminalsInput.checked;
  });

  const finish = () => {
    subEngine.suspend();
    subEngine.running = false;
    overlay.remove();
    document.removeEventListener('keydown', onOverlayKeyDown, true);
    window.removeEventListener('resize', repositionToolbarBelowHeader);
    // "_compositeGroup" NUNCA foi limpo dos membros (ver comentário em
    // "subEngine._isCompositeSubEditor", acima) — nada para restaurar aqui.
    // "_compositeInSubEditor" agora É desligado — a redireção normal dos
    // fios (para a posição do terminal NA caixa, quando colapsada) volta a
    // valer na grade principal.
    instance._compositeInSubEditor = false;
    outerEngine.resume();
  };

  const commitAndClose = () => {
    instance.definition.name = (nameInput.value || '').trim() || instance.definition.name;
    const parsedScale = parseFloat(scaleInput.value);
    const newScale = Number.isFinite(parsedScale) && parsedScale > 0 ? parsedScale : instance._compositeScale;
    if (newScale !== instance._compositeScale) applyCompositeScale(instance, newScale);
    instance._compositeShowContent = !!showContentInput.checked;
    finish();
  };

  closeBtn.addEventListener('click', commitAndClose);

  // Esc fecha o segundo editor (com "capture: true" para agir ANTES de
  // qualquer "onKeyDown" de ferramenta do subEngine que também escute Esc —
  // ex.: WireTool cancelando um desenho em andamento primeiro faria mais
  // sentido, mas evitar essa complexidade aqui: Esc SEMPRE fecha o editor
  // direto, já que "Concluir" está sempre visível e é o caminho principal).
  function onOverlayKeyDown(e) {
    if (e.key === 'Escape') commitAndClose();
  }
  document.addEventListener('keydown', onOverlayKeyDown, true);
}
