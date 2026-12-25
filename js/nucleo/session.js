/**
 * session.js
 * Salvar/abrir a sessão atual: os componentes carregados na barra lateral,
 * tudo que foi colocado na grade (com posição) e a posição/zoom da câmera.
 * Vira um arquivo .json baixado — sem servidor, sem localStorage: o próprio
 * arquivo é a "gravação" do progresso, para reabrir depois e continuar de
 * onde parou.
 */

const SESSION_FORMAT_VERSION = 2;

/**
 * Monta o objeto com todo o estado atual da sessão. Os fios são gravados
 * referenciando o índice do objeto colocado (dentro de "placed") em vez do
 * objeto em si, já que o próprio objeto não sobrevive a um save/load — ao
 * reabrir, os índices são usados para reconstruir as mesmas ligações.
 */
/**
 * Remove, de uma cópia da definição, qualquer campo interno/cache (chave
 * começando com "_" — ex.: "_compiledDraw"/"_compiledDrawSource", usados por
 * drawComponentCustomScript em tools.js para não recompilar o script de
 * desenho a cada quadro) antes de salvar. "_compiledDraw" é uma FUNÇÃO — o
 * JSON.stringify já a descarta sozinho, então nunca sobrevive ao arquivo —
 * mas "_compiledDrawSource" é uma STRING (o texto do script no momento em
 * que foi compilado) e essa sim sobrevive ao save/load normalmente. Sem
 * removê-la aqui, um arquivo salvo podia ficar com "_compiledDrawSource"
 * igual ao "drawScript" atual mas SEM a função compilada (que não veio
 * junto) — ao reabrir, isso enganava a checagem de cache (que só comparava
 * as duas strings) e tentava chamar uma função inexistente, fazendo o
 * desenho à mão inteiro (ex.: a haste do "Relé2 (ícone)", ou a Lâmpada)
 * sumir da grade sem nenhum aviso. Mesmo com o reforço já feito nessa
 * checagem (ver drawComponentCustomScript), evitar gravar esse cache no
 * arquivo em primeiro lugar deixa o .json mais limpo e futuro-à-prova de
 * qualquer outro código que venha a comparar os dois campos do mesmo jeito.
 */
function stripInternalDefinitionFields(definition) {
  const clean = {};
  for (const key of Object.keys(definition)) {
    if (key.startsWith('_')) continue;
    clean[key] = definition[key];
  }
  return clean;
}

function buildSessionData(engine, toolbar) {
  // Caixas de "Montar componente" (ver composite-component.js) são gravadas
  // À PARTE (ver "composites", mais abaixo) — sua "definition" é montada na
  // hora (width/height/boxes/terminais dependem do agrupamento específico) e
  // não tem um "id" de catálogo como um componente de verdade, então não
  // pode entrar na lista normal de "components"/"placed" (que dependem de
  // "definition.id" para casar cada instância com seu modelo ao reabrir).
  // Os MEMBROS internos (peças/nós/fios) continuam no caminho normal — eles
  // são componentes de verdade, com "id" de catálogo — só a caixa em si é
  // especial.
  const compositeInstances = engine.objects.filter(
    (o) => o instanceof CustomComponentObject && o.definition && o.definition.kind === 'composite',
  );
  const placedObjects = engine.objects.filter(
    (o) => o instanceof CustomComponentObject && !(o.definition && o.definition.kind === 'composite'),
  );

  // Definição de cada componente usado nesta sessão — tanto os que têm botão
  // na barra lateral AGORA quanto os que estão apenas COLOCADOS na grade
  // (podem ser diferentes: um componente desabilitado na janela
  // "Componentes" — ver componentSidebarEnabled, showComponentCatalogDialog
  // — perde o botão da barra, mas instâncias já colocadas continuam na
  // grade normalmente; sem incluir a definição delas aqui, reabrir a sessão
  // não achava mais o modelo de nenhuma instância desse tipo e as descartava
  // em silêncio — eram as "chaves que desapareceram" do relato do usuário).
  // "o.definition" de uma instância já vem PRÉ-rotacionada (ver
  // rotateComponentDefinition/CustomComponentObject, tools.js) — usar ela
  // direto aqui salvaria a versão girada como se fosse o MODELO base,
  // dobrando a rotação ao reabrir; por isso busca a versão base (sem giro)
  // em componentCatalogById (sempre atualizada por registerComponent, main.js
  // — não é afetada por desabilitar/habilitar a barra), com o próprio
  // "o.definition" como reserva só se por algum motivo não estiver mais lá.
  const componentsById = new Map();
  toolbar.tools
    .filter((t) => t instanceof CustomComponentTool)
    .forEach((t) => { if (!componentsById.has(t.definition.id)) componentsById.set(t.definition.id, t.definition); });
  placedObjects.forEach((o) => {
    if (componentsById.has(o.definition.id)) return;
    const base = (typeof componentCatalogById !== 'undefined' && componentCatalogById.get(o.definition.id)) || o.definition;
    componentsById.set(o.definition.id, base);
  });
  const components = Array.from(componentsById.values()).map(stripInternalDefinitionFields);
  // Nome, textos, formas e valores elétricos próprios de cada instância: ver
  // CAMPOS_DA_INSTANCIA (tools.js). Só entra no arquivo o que foi mudado.
  const placed = placedObjects.map((o) => copiarCamposDaInstancia(o, {
    componentId: o.definition.id,
    x: o.x,
    y: o.y,
    // Giro (em passos de 90°, ver rotateComponentDefinition/tools.js) desta
    // instância — sem gravar isto, reabrir a sessão (ou um Ctrl+Z, que usa
    // este mesmo formato — ver restoreSceneSnapshot, main.js) devolveria o
    // componente à orientação original, desfazendo o giro em silêncio.
    rotationSteps: o.rotationSteps || 0,
    // Número do nome automático (ex.: o "3" de "LED 3"), FIXADO na criação
    // desta instância (ver nextAutoLabelNumber/CustomComponentObject,
    // tools.js) — sem gravar isto, reabrir a sessão (ou um Ctrl+Z, que usa
    // este mesmo formato) recalcularia os números pela posição na lista de
    // novo, podendo reembaralhar os nomes já vistos pelo usuário.
    autoNumber: typeof o._autoNumber === 'number' ? o._autoNumber : null,
    // Estado "vivo" da simulação desta instância (ver CircuitSimulator,
    // tools.js) — ex.: chave liga/desliga (logicState.on), relé
    // (energized/armProgress), relé biestável (latched/coilWasEnergized/
    // armProgress). Sem gravar isto, reabrir a sessão (ou um Ctrl+Z/
    // Ctrl+Shift+Z, que usa este mesmo formato — ver restoreSceneSnapshot,
    // main.js) SEMPRE recriava a instância do zero, sem nenhum
    // "logicState" ainda — o que reinicia toda chave para "desligada" (e
    // qualquer relé para desenergizado) mesmo que estivesse ligada bem
    // antes da ação desfeita, um bug real (Ctrl+Z "desligando" uma chave
    // que não tinha nada a ver com a ação desfeita).
    logicState: o.logicState ? { ...o.logicState } : null,
  }));

  // Nós (GridNode — peça de amarração da grade principal onde vários fios se
  // encontram sem ser terminal de nenhum componente; ver WireTool em
  // tools.js) são gravados à parte, referenciados pelo ÍNDICE dentro desta
  // lista (mesma ideia do índice usado para "placed") — um fio pode
  // referenciar um nó em vez de um componente+terminal de cada lado.
  const gridNodes = engine.objects.filter((o) => o instanceof GridNode);
  const nodes = gridNodes.map((n) => ({ x: n.x, y: n.y }));
  // Posição de cada objeto na sua lista (procurar com indexOf, fio por fio,
  // fazia cada edição custar centenas de ms num projeto com milhares de fios:
  // este instantâneo é tirado também a cada passo de desfazer).
  const nodeIndexOf = new Map(gridNodes.map((n, i) => [n, i]));
  const placedIndexOf = new Map(placedObjects.map((o, i) => [o, i]));

  const wireEndpoint = (object, terminalId, node) => {
    if (node) {
      const nodeIndex = nodeIndexOf.get(node);
      return nodeIndex === undefined ? null : { nodeIndex };
    }
    // Fio ligado DIRETO ao terminal da própria caixa "Montar componente" (ver
    // composite-component.js) — comum para os terminais "de conexão ao mundo
    // externo" expostos manualmente (ferramenta "Terminal" no segundo editor,
    // sem nenhum fio de fronteira automático) — o jeito natural de ligar algo
    // a eles, na grade principal, é desenhar um fio até o próprio anel verde
    // da caixa. "object" aqui é a instância da caixa (CustomComponentObject
    // com definition.kind === 'composite'), que NÃO está em "placedObjects"
    // (excluída de propósito, ver comentário no topo desta função) — sem
    // este caso, "index" abaixo dava sempre -1 e o fio inteiro era descartado
    // em silêncio (bug relatado pelo usuário: fios ligados aos terminais
    // expostos "não voltavam a aparecer" depois de desfazer/refazer entre
    // "montar"/"desmontar", já que undo/redo reusa este mesmo formato — ver
    // history.js).
    if (object && object.definition && object.definition.kind === 'composite') {
      const compositeIndex = compositeInstances.indexOf(object);
      return compositeIndex === -1 ? null : { compositeIndex, terminalId };
    }
    const index = placedIndexOf.get(object);
    return index === undefined ? null : { index, terminalId };
  };

  // "wireObjects" guarda a MESMA lista de instâncias de WireObject, na MESMA
  // ordem final de "wires" (depois do filter(Boolean) abaixo) — usado só
  // pela serialização de "composites" (mais abaixo), pra achar o ÍNDICE de
  // um fio interno/de fronteira específico dentro do array que será
  // recriado, na mesma ordem, por restoreSceneSnapshot (main.js).
  const wireObjects = [];
  const wires = engine.objects
    .filter((o) => o instanceof WireObject)
    .map((w) => {
      const from = wireEndpoint(w.fromObject, w.fromTerminalId, w.fromNode);
      const to = wireEndpoint(w.toObject, w.toTerminalId, w.toNode);
      if (!from || !to) return null;
      wireObjects.push(w);
      return {
        from,
        to,
        path: w.path.map((p) => ({ x: p.x, y: p.y })),
        // Identificador estável + nome opcional (ver wire.id/wire.label,
        // tools.js) — pedido do usuário: precisam sobreviver a um salvar/
        // carregar, senão um fio "renomeado"/reconhecido por esse
        // identificador perderia essa identidade toda vez que a sessão
        // fosse reaberta.
        id: w.id,
        label: w.label || null,
        // Tarefa #414 (usuário, sessão seguinte a implementar o barramento
        // "de verdade" com Terminais/Fios no editor): sem gravar isto, a
        // ligação real (terminal de componente -> nó de emenda do
        // barramento — ver markBusTapWire/_busTapClosingWire, tools.js/
        // bus-component.js) perdia essa marca ao salvar/reabrir a sessão —
        // ela continuava funcionando (ainda ficava escondida do desenho
        // normal via "_busGroup", reconstruído por índice em
        // restoreSceneSnapshot, main.js), só deixava de ser
        // selecionável/deletável sozinha na grade principal (tarefa #399/
        // #407) depois de um save/load, voltando a exigir apagar o
        // barramento inteiro. Ver reconstrução em restoreSceneSnapshot.
        busTapClosingWire: !!w._busTapClosingWire,
        // Trecho de emenda/extensão de um barramento (ver _busCreateLanesAlong,
        // bus-component.js): não conta como fio principal na quantidade.
        busExtensionLane: !!w._busExtensionLane,
        // NÚMERO DA VIA (task #470): é por ele que as vias são agrupadas —
        // a via 3 é a via 3 em todos os pedaços e em todas as metades
        // partidas por emendas. Sem salvar isto, ao reabrir o projeto a
        // largura da capa e a posição dos fios de um trecho novo voltavam a
        // se perder, exatamente como acontecia antes da correção.
        busLaneIndex: Number.isFinite(w._busLaneIndex) ? w._busLaneIndex : null,
        // Ramo a que este fio de emenda pertence + a qual fio do tronco ele
        // se liga (task #440) — o segundo por ÍNDICE dentro de "wires".
        busBranchId: w._busBranchId || null,
        busJoinedToIndex: w._busJoinedTo ? wireObjects.indexOf(w._busJoinedTo) : -1,
        // Task #497 (continuação) — usuário: "quando há dois barramentos
        // separados e tenta-se uni-los pelos seus vértices de quebra, os
        // fios internos não acompanham, apenas alguns". Causa raiz: estes
        // três campos (ver _busCollectBranchVertexTargets, bus-component.js)
        // são o que permite reconhecer, por IDENTIDADE (não por proximidade),
        // a quais vértices do barramento uma via pertence — mas nunca eram
        // gravados aqui, então toda via perdia essa identidade a cada salvar/
        // reabrir a sessão, caindo de volta no teste geométrico de
        // proximidade (raio a partir do eixo) como única opção — impreciso o
        // bastante para "esquecer" uma via cujo nó já tivesse se afastado o
        // suficiente do centro nominal daquele vértice (o que acontece depois
        // de vários arrastos/uniões acumulados). Gravando os "vid"s aqui, a
        // identidade sobrevive ao save/load, e o próximo arrasto volta a
        // reconhecer TODAS as vias certas, sem depender de sorte geométrica.
        busVertexOwners: Array.isArray(w._busVertexOwners) ? [...w._busVertexOwners] : null,
        busFromVid: Number.isFinite(w._busFromVid) ? w._busFromVid : null,
        busToVid: Number.isFinite(w._busToVid) ? w._busToVid : null,
      };
    })
    .filter(Boolean);

  // Caixas de "Montar componente" (ver comentário no topo desta função) —
  // cada uma referencia seus membros/nós/fios internos e terminais expostos
  // pelo ÍNDICE dentro de "placed"/"nodes"/"wires" (mesma ideia de sempre),
  // já que os objetos de verdade não sobrevivem a um save/load.
  const composites = compositeInstances.map((inst) => ({
    name: inst.definition.name,
    // Número automático (ex.: "Componente agrupado 2") — ver
    // nextAutoLabelNumber/CustomComponentObject, tools.js. Precisa
    // sobreviver a salvar/reabrir a sessão, senão toda vez que a sessão
    // fosse reaberta o "nome padrão incremental" (pedido do usuário) mudaria
    // de número (recontagem do zero) mesmo sem nenhuma caixa nova criada.
    autoNumber: typeof inst._autoNumber === 'number' ? inst._autoNumber : null,
    x: inst.x,
    y: inst.y,
    scale: inst._compositeScale,
    // "Retângulo com maior liberdade de forma" (pedido do usuário) —
    // escalas independentes por eixo (ver applyCompositeScale/
    // CompositeBoxResizeTool, composite-component.js); sem estes dois
    // campos, reabrir uma sessão salva depois de redimensionar só uma
    // borda (não um canto) perderia essa forma não-uniforme, voltando a
    // um quadrado/retângulo proporcional só de "scale".
    scaleX: inst._compositeScaleX !== undefined ? inst._compositeScaleX : inst._compositeScale,
    scaleY: inst._compositeScaleY !== undefined ? inst._compositeScaleY : inst._compositeScale,
    showContent: !!inst._compositeShowContent,
    terminalLayout: inst._compositeTerminalLayout === 'real' ? 'real' : 'edge',
    showTerminalMarkers: !!inst._compositeShowTerminalMarkers,
    terminalSnapToGrid: inst._compositeTerminalSnapToGrid !== false,
    // Título configurável (ver buildCompositeComponent/_renderComposite,
    // composite-component.js/tools.js, e o menu "Título da caixa..." em
    // main.js).
    title: inst._compositeTitle || '',
    titleFontSize: inst._compositeTitleFontSize || 14,
    realRect: { ...inst._compositeRealRect },
    memberIndices: (inst._compositeMembers || []).map((m) => placedObjects.indexOf(m)),
    memberNodeIndices: (inst._compositeMemberNodes || []).map((n) => gridNodes.indexOf(n)),
    internalWireIndices: (inst._compositeInternalWires || []).map((w) => wireObjects.indexOf(w)),
    exposedTerminals: (inst._compositeExposedTerminals || []).map((bw) => ({
      wireIndex: bw.wire ? wireObjects.indexOf(bw.wire) : -1,
      side: bw.side || null,
      internalKind: bw.internalKind,
      internalObjectIndex: bw.internalKind === 'object' ? placedObjects.indexOf(bw.internalObject) : -1,
      internalTerminalId: bw.internalTerminalId || null,
      internalNodeIndex: bw.internalKind === 'node' ? gridNodes.indexOf(bw.internalNode) : -1,
      dirX: bw.dirX,
      dirY: bw.dirY,
      // Direção usada só na projeção da borda (modo "edge"), quando o
      // terminal foi arrastado à mão pelo contorno da caixa (ver
      // CompositeMoveTerminalTool, composite-component.js) — diferente de
      // "dirX/dirY" (posição REAL, usada pelo modo "real" e como direção
      // inicial). undefined se nunca foi movido à mão (usa dirX/dirY normal).
      edgeDirX: bw.edgeDirX,
      edgeDirY: bw.edgeDirY,
    })),
  }));

  // Barramentos (BusBundleObject — ver bus-component.js): até agora NUNCA
  // eram gravados aqui, nem em "Salvar sessão" nem no instantâneo de
  // desfazer/refazer (que usa este MESMO formato — ver history.js/
  // restoreSceneSnapshot, main.js). Como restoreSceneSnapshot recria TODOS os
  // fios/nós como instâncias NOVAS a cada Ctrl+Z/Ctrl+Shift+Z, um bundle
  // antigo (nunca removido, nunca recriado) ficava "pendurado" apontando
  // para fios que não existiam mais — um dos bugs relatados pelo usuário
  // ("Ctrl+Z com o barramento desmontado"). Agora cada bundle é gravado com:
  // seu traçado ("path") e aparência (nome/cor/espessura); os fios MEMBROS
  // de verdade (agrupados na criação — ver buildBusBundle), por ÍNDICE
  // dentro de "wireObjects" (mesma lista/ideia usada pelos "composites"
  // acima); e, para um barramento "solto" (ver buildFreeBusBundle) com fios
  // ligados diretamente nele (ver connectWireToBusBundle): o nó-âncora
  // (primeira ligação), os demais nós de ligação ("tap nodes") e os fios
  // ocultos que os encadeiam eletricamente ("tap wires") — todos, de novo,
  // por ÍNDICE dentro de "nodes"/"wireObjects".
  // "vid" (task #497 — migração para vértices globais por id, inspirada num
  // arquivo de referência enviado pelo usuário): cada ponto do traçado
  // (tronco ou ramo) ganha um identificador ESTÁVEL, e agora, pela primeira
  // vez, esse id é gravado junto (antes só existia em memória — "_vid",
  // nunca sobrevivia a um salvar/reabrir nem a um Ctrl+Z, obrigando o
  // sistema a "adivinhar" de novo, por PROXIMIDADE, qual vértice era qual
  // solda toda vez que a sessão era restaurada — a causa raiz de vários bugs
  // de solda relatados depois de reabrir um projeto ou desfazer). Ver
  // _busVertexId (bus-component.js) e a reconstrução em restoreSceneSnapshot
  // (main.js), que agora usa "vid" para popular o registro global de
  // vértices ANTES de resolver "weldParentVertexId" de cada ramo.
  const busBundles = engine.objects
    .filter((o) => typeof BusBundleObject !== 'undefined' && o instanceof BusBundleObject)
    .map((bundle) => ({
      path: bundle.path.map((p) => ({ x: p.x, y: p.y, vid: _busVertexId(p) })),
      // Ramos (derivações) com id/nome próprios — ver task #440.
      branches: (bundle.branches || []).map((b) => ({
        path: (b.path || []).map((p) => ({ x: p.x, y: p.y, vid: _busVertexId(p) })),
        id: b.id || null,
        name: b.name || null,
        // Ponto fixo de ancoragem no pedaço-pai (task #482), agora gravado
        // pelo ID GLOBAL do vértice, não mais só em memória — ver comentário
        // acima. null quando o ramo nunca teve essa referência anexada
        // (dados bem antigos, ou fusão de barramento sem passar por ela) —
        // nesse caso a resolução cai no fallback geométrico de sempre
        // (_busResolveWeldTarget).
        weldParentVertexId: b && b._weldParentPoint ? _busVertexId(b._weldParentPoint) : null,
      })),
      name: bundle.name,
      color: bundle.color,
      thickness: bundle.thickness,
      // "opened"/"laneCount" (task #420/#423): estado da CAPA amarela — se
      // ela está tirada no momento (fios à mostra) e para quantos fios ela
      // foi dimensionada (usado quando o barramento não tem fios membros).
      opened: !!bundle.opened,
      laneCount: bundle.laneCount || (bundle.memberWires || []).length || 1,
      // Aparência da capa, editável no cabeçalho (task #427/#428/#429).
      growSide: bundle.growSide || 'abaixo',
      laneSpacing: Number.isFinite(bundle.laneSpacing) && bundle.laneSpacing > 0 ? bundle.laneSpacing : null,
      capStart: bundle.capStart || 'plano',
      capEnd: bundle.capEnd || 'plano',
      bodyStyle: bundle.bodyStyle || 'solido',
      fillMode: bundle.fillMode || 'solida',
      // Como o arrasto move o barramento (task #450): 'peca' | 'fio'.
      moveMode: bundle.moveMode || 'peca',
      // Como um fio de fora se liga a uma via (task #474): 'quebra' | 'direto'.
      tapMode: bundle.tapMode || 'quebra',
      memberWireIndices: (bundle.memberWires || []).map((w) => wireObjects.indexOf(w)).filter((i) => i !== -1),
      busAnchorNodeIndex: bundle._busAnchorNode ? gridNodes.indexOf(bundle._busAnchorNode) : -1,
      busTapNodeIndices: (bundle._busTapNodes || []).map((n) => gridNodes.indexOf(n)).filter((i) => i !== -1),
      busTapWireIndices: (bundle._busTapWires || []).map((w) => wireObjects.indexOf(w)).filter((i) => i !== -1),
    }));

  // Seleção múltipla atual (ver getMultiSelection/engine._multiSelected em
  // tools.js), como ÍNDICES dentro de "placed" (mesma ideia do índice usado
  // pelos fios acima) — incluída aqui para que o desfazer/refazer (ver
  // history.js/UndoManager) também cubra "Seleção feita" como uma ação
  // própria: sem isto, marcar/desmarcar algo não mudaria nada no instantâneo
  // e ficaria invisível para Ctrl+Z. Sessões salvas em arquivo (ver
  // session.js/createSaveSessionAction) ganham de graça a seleção de quando
  // foram salvas — inofensivo, e sessões antigas sem este campo só
  // restauram sem nada selecionado.
  const multi = engine._multiSelected || new Set();
  const selection = [];
  placedObjects.forEach((o, i) => { if (multi.has(o)) selection.push(i); });

  return {
    version: SESSION_FORMAT_VERSION,
    savedAt: new Date().toISOString(),
    camera: { x: engine.camera.x, y: engine.camera.y, scale: engine.camera.scale },
    // Sincronização global da tensão de saída das portas lógicas (E/OU/NÃO
    // — ver engine.gateVoltageSync, engine.js; checkbox "Aplicar a todas as
    // portas lógicas da grade", openComponentInstanceDialog em tools.js): é
    // do PROJETO inteiro, não de uma instância — precisa ficar aqui em cima,
    // do mesmo jeito que "camera", para sobreviver a salvar/reabrir a sessão.
    gateVoltageSync: engine.gateVoltageSync ? { ...engine.gateVoltageSync } : null,
    // Configurações do app (ver createAppSettings/settings.js: "Salvar sessão
    // automaticamente", "Destacar fios energizados", "Mostrar sentido da
    // corrente") — também do PROJETO inteiro, não de uma instância, mesmo
    // raciocínio de "gateVoltageSync" logo acima: precisa ficar aqui para
    // sobreviver a salvar/reabrir a sessão (e a um Ctrl+Z/Ctrl+Shift+Z, que
    // usa este mesmo formato — ver restoreSceneSnapshot, main.js).
    // "appSettings" é declarado em main.js (carregado depois deste arquivo,
    // mas só referenciado aqui em tempo de execução, quando a função já
    // roda) — typeof cai em "undefined" sem quebrar nada caso este arquivo
    // seja usado sozinho, fora do app completo.
    appSettings: typeof appSettings !== 'undefined' ? { ...appSettings } : null,
    components,
    placed,
    nodes,
    wires,
    // Caixas de "Montar componente" (ver composite-component.js) — gravadas
    // à parte da lista normal de "placed" (ver comentário no topo desta
    // função); reconstruídas por restoreCompositesFromSession
    // (composite-component.js), chamado no fim de restoreSceneSnapshot
    // (main.js), depois de "placed"/"nodes"/"wires" já existirem de novo.
    composites,
    busBundles,
    selection,
  };
}

/** Nome de arquivo sugerido para a sessão baixada manualmente. */
function sessionFilename() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}h${pad(now.getMinutes())}`;
  return `sessao-grade-${stamp}.json`;
}

/** Nome de arquivo da sessão baixada automaticamente ao fechar a página (ver setupAutoSaveOnClose). */
function autoSessionFilename() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}h${pad(now.getMinutes())}`;
  return `sessao-grade-auto-${stamp}.json`;
}

/** Dispara o download de um objeto como arquivo .json (sem servidor). */
function triggerJsonDownload(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Salva os dados como .json, abrindo a janela nativa "Salvar como" do
 * sistema operacional quando o navegador suporta (File System Access API:
 * window.showSaveFilePicker) — assim dá pra escolher nome, pasta, ou
 * sobrescrever um arquivo já existente. Em navegadores sem suporte a essa
 * API (ex.: Firefox, Safari) ou ao abrir via file://, cai de volta no
 * comportamento antigo: baixa direto para a pasta de downloads padrão.
 *
 * Retorna { filename, cancelled }. cancelled = true quando o usuário fecha
 * a janela "Salvar como" sem escolher nada (nesse caso nada é salvo).
 */
// Handle do ÚLTIMO arquivo salvo com sucesso (File System Access API),
// lembrado só durante esta aba/sessão do navegador — nada é gravado em
// disco/IndexedDB (mesma filosofia "sem servidor, sem localStorage" do
// resto do app). Passado como "startIn" na próxima chamada a
// showSaveFilePicker: o próprio navegador entende isso como "abra na MESMA
// pasta de antes", em vez de sempre voltar para a pasta padrão (Downloads).
// Recarregar ou fechar a aba perde essa lembrança — a próxima sessão volta a
// abrir na pasta padrão do navegador.
let _lastSaveHandle = null;

async function saveJsonWithPicker(data, suggestedName) {
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const options = {
        suggestedName,
        types: [
          {
            description: 'Sessão da grade elétrica (.json)',
            accept: { 'application/json': ['.json'] },
          },
        ],
      };
      if (_lastSaveHandle) options.startIn = _lastSaveHandle;

      const handle = await window.showSaveFilePicker(options);
      const writable = await handle.createWritable();
      await writable.write(JSON.stringify(data, null, 2));
      await writable.close();
      _lastSaveHandle = handle;
      return { filename: handle.name, cancelled: false };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { filename: null, cancelled: true }; // usuário cancelou a janela "Salvar como"
      }
      // Qualquer outro erro (ex.: navegador anuncia suporte mas falha em file://):
      // cai no fallback de download direto abaixo.
    }
  }

  triggerJsonDownload(data, suggestedName);
  return { filename: suggestedName, cancelled: false };
}

/** Ação de menu: abre a janela "Salvar como" com o estado atual da sessão. */
function createSaveSessionAction(engine, toolbar, onSaved) {
  return {
    id: 'save-session',
    label: 'Salvar sessão',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <path d="M5 4h11l3 3v13H5z" fill="none" stroke="#e8a33d" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M8 4v6h8V4" fill="none" stroke="#e8a33d" stroke-width="1.5" stroke-linejoin="round"/>
        <rect x="8" y="14" width="8" height="6" fill="none" stroke="#e8a33d" stroke-width="1.5"/>
      </svg>`,
    onInvoke: async () => {
      const data = buildSessionData(engine, toolbar);
      const result = await saveJsonWithPicker(data, sessionFilename());
      if (result.cancelled) return;
      if (typeof onSaved === 'function') onSaved(result.filename);
    },
  };
}

/**
 * Coordena várias abas deste app abertas ao mesmo tempo (mesma origem), para
 * que só uma delas baixe o arquivo automático ao fechar — sem isso, fechar a
 * janela com várias abas geraria um arquivo duplicado por aba. Usa
 * BroadcastChannel (mensagens entre abas, nada gravado em disco) em vez de
 * localStorage: cada aba anuncia sua presença periodicamente, e a de menor
 * id entre as que responderam recentemente é a "responsável" pelo download.
 *
 * Se o navegador não tiver BroadcastChannel, cada aba age por conta própria
 * (mesmo comportamento de antes, sem coordenação).
 */
function createTabCoordinator(channelName = 'grade-eletrica-abas') {
  const PEER_TIMEOUT_MS = 5000;
  const HEARTBEAT_MS = 2000;

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const peers = new Map(); // id de outra aba -> quando ela avisou por último

  let channel = null;
  try {
    channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(channelName) : null;
  } catch (err) {
    channel = null;
  }

  function announce() {
    if (channel) channel.postMessage({ type: 'hello', id });
  }

  if (channel) {
    channel.onmessage = (e) => {
      const msg = e.data;
      if (!msg || typeof msg !== 'object' || msg.id === id) return;
      if (msg.type === 'hello') peers.set(msg.id, Date.now());
      else if (msg.type === 'bye') peers.delete(msg.id);
    };

    announce();
    setInterval(announce, HEARTBEAT_MS);

    window.addEventListener('beforeunload', () => {
      channel.postMessage({ type: 'bye', id });
    });
  }

  /** true se esta aba é a "responsável" entre as abas vivas conhecidas agora (a de menor id). */
  function isLeader() {
    if (!channel) return true; // sem BroadcastChannel: não há como coordenar, age sozinha
    const now = Date.now();
    const aliveIds = [id];
    for (const [peerId, lastSeen] of peers) {
      if (now - lastSeen <= PEER_TIMEOUT_MS) aliveIds.push(peerId);
    }
    return aliveIds.sort()[0] === id;
  }

  return { id, isLeader };
}

/**
 * Registra o download automático de um arquivo de sessão ao fechar a aba/
 * navegador, mesmo que o usuário nunca tenha clicado em "Salvar sessão" —
 * assim, componentes recém-criados e o que estiver na grade não se perdem.
 * Não substitui o "Salvar sessão" manual (mais previsível): serve como uma
 * rede de segurança para o caso de fechar sem salvar.
 *
 * Com várias abas deste app abertas na mesma janela, só a aba "responsável"
 * (ver createTabCoordinator) baixa o arquivo — assim fechar a janela toda
 * não gera um arquivo duplicado por aba.
 *
 * Aviso: alguns navegadores restringem downloads automáticos disparados
 * durante o fechamento da página (sem um gesto do usuário no momento). Na
 * maioria dos navegadores de desktop isso funciona, mas não é 100%
 * garantido — o botão "Salvar sessão" continua sendo a forma confiável.
 *
 * `settings` é o objeto de createAppSettings (settings.js) — se
 * settings.autoSaveSession estiver "não" (padrão), este recurso fica
 * totalmente desligado: nada é baixado ao fechar a página.
 */
function setupAutoSaveOnClose(engine, toolbar, settings) {
  const coordinator = createTabCoordinator();

  window.addEventListener('beforeunload', () => {
    if (settings && !settings.autoSaveSession) return; // desligado na janela de configurações
    if (!coordinator.isLeader()) return; // outra aba já cuida do download automático

    const data = buildSessionData(engine, toolbar);
    if (data.components.length === 0 && data.placed.length === 0) return; // nada para preservar
    triggerJsonDownload(data, autoSessionFilename());
  });
}

/** Lê um arquivo de sessão (salva ou exemplo gerado — ver lerArquivoDoApp, soltar-arquivo.js) e entrega o conteúdo, ou avisa o que há de errado com ele. */
function lerSessaoDoArquivo(file, aoLer) {
  file.text().then((texto) => {
    const { tipo, data } = lerArquivoDoApp(texto, file.name);
    if (tipo !== 'sessao') throw new Error(`"${file.name}" não é uma sessão salva.`);
    aoLer(data, file.name);
  }).catch((err) => notificationCenter.notify((err && err.message) || `Não foi possível ler "${file.name}".`));
}

/**
 * Ação de menu: abre o seletor de arquivos e restaura uma sessão salva
 * anteriormente (componentes, objetos na grade e câmera).
 */
function createLoadSessionAction(onLoad) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.style.display = 'none';
  document.body.appendChild(input);

  input.addEventListener('change', () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;

    lerSessaoDoArquivo(file, onLoad);
  });

  return {
    id: 'load-session',
    label: 'Abrir sessão',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="none" stroke="#e8a33d" stroke-width="1.5" stroke-linejoin="round"/>
      </svg>`,
    onInvoke: () => input.click(),
  };
}

/**
 * Ação de menu: "Adicionar ao projeto existente" (pedido do usuário) — igual
 * a "Abrir sessão" (mesmo seletor de arquivo, mesma validação básica do
 * .json), mas SEM substituir nada: o conteúdo do arquivo escolhido entra
 * numa região livre da grade atual, e fica selecionado (ver
 * addSessionToScene, main.js). Mesmo esqueleto de createLoadSessionAction,
 * acima, só chamando "onAdd" em vez de "onLoad".
 */
function createAddToProjectAction(onAdd) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.style.display = 'none';
  document.body.appendChild(input);

  input.addEventListener('change', () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;

    lerSessaoDoArquivo(file, onAdd);
  });

  return {
    id: 'add-to-project',
    label: 'Adicionar ao projeto existente',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="none" stroke="#8bc34a" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M12 11v4M10 13h4" stroke="#8bc34a" stroke-width="1.5" stroke-linecap="round"/>
      </svg>`,
    onInvoke: () => input.click(),
  };
}
