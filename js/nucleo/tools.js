/**
 * tools.js
 * Ferramentas do menu lateral e os objetos de cena que elas inserem na grade.
 */

/**
 * Classe-base de uma ferramenta. Uma ferramenta fica ativa quando o botão
 * correspondente no menu lateral é clicado, e recebe eventos de ponteiro
 * enquanto ativa.
 */
class Tool {
  constructor(id, label, icon) {
    this.id = id;
    this.label = label;
    this.icon = icon; // markup SVG usado como ícone do botão
  }

  onActivate(engine) {}
  onDeactivate(engine) {}
  onPointerMove(worldPos, engine, e) {}
  onClick(worldPos, engine, e) {}
  onDoubleClick(worldPos, engine, e) {}
  // Devolver true significa "eu tratei essa tecla" (nada mais acontece).
  // Devolver false/nada (padrão) deixa o engine acionar engine.onUnhandledEscape
  // quando a tecla for Esc — é assim que o toolbar volta para a "Mão".
  onKeyDown(e, engine) { return false; }
  // Arrasto de baixo nível (fora do fluxo normal de clique/pan): usado, por
  // exemplo, para mover o ponto de quebra de um fio selecionado. Retornar
  // true em onPointerDown "reivindica" o gesto (a câmera não faz pan nesse
  // caso, e o gesto não conta como clique ao soltar o botão).
  onPointerDown(worldPos, engine, e) { return false; }
  onPointerDrag(worldPos, engine, e) {}
  onPointerUp(worldPos, engine, e) {}
  // Clique do botão do meio do mouse (ver engine.js, mousedown): NÃO
  // definido aqui de propósito (ao contrário dos outros métodos acima) —
  // engine.js só desvia do "pan puro" de sempre para chamar isto quando a
  // ferramenta ativa de fato IMPLEMENTA o método (checa com "typeof ===
  // 'function'"); deixando-o de fora da classe-base, o clique do meio
  // continua fazendo pan normalmente em qualquer ferramenta que não
  // sobrescreva isto (hoje, só CustomComponentTool sobrescreve, para girar
  // a prévia de colocação 90° a cada clique — sem precisar de Ctrl).
  renderGhost(ctx, camera, engine) {}
  // Cursor do mouse sobre o canvas enquanto esta ferramenta está ativa, fora
  // de um arrasto de câmera (que sempre mostra "grabbing"). Retornar null
  // usa o padrão de sempre: cursor "grab" (mãozinha aberta).
  cursorFor(engine) { return null; }
}

/**
 * Ferramenta "Mão" (padrão): move a câmera. Dois cliques acionam uma chave
 * (mesmo com a simulação parada) ou abrem a caixa de informações do que estiver
 * ali.
 */
class HandTool extends Tool {
  constructor(id, label, icon) {
    super(id, label, icon);
    this.isDefaultTool = true;
  }

  onDoubleClick(worldPos, engine) {
    const obj = hitTestPlacedComponent(engine, worldPos.x, worldPos.y);
    if (!obj || !acionarComponente(obj, engine, worldPos.y - obj.y)) abrirInformacoes(worldPos, engine);
  }
}

/** "Salvar" numa janela de edição: guarda o passo de desfazer e o nome, se ele mudou (vazio = volta ao automático). */
function _comecarEdicao(obj, engine, nome) {
  const atual = obj.displayLabel(engine); if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot(`"${atual}" editado`);
  if (nome !== undefined && nome.trim() !== atual) obj.instanceLabel = nome.trim() || null;
}

/** Dois cliques (Mão, Selecionar, Mover componente): abre a janela da peça ou do fio que está no ponto. */
function abrirInformacoes(worldPos, engine) {
  const obj = hitTestPlacedComponent(engine, worldPos.x, worldPos.y); const wire = obj ? null : findWireAt(engine, worldPos.x, worldPos.y);
  if (wire) openWireDialog(wire, engine);
  if (!obj) return;
  const { kind } = obj.definition;
  if (kind === 'text-label') openTextComponentDialog(obj, engine);
  else if (kind === 'arrow-shape') openArrowComponentDialog(obj, engine);
  else if (kind === 'bezier-line') openLineComponentDialog(obj, engine);
  else if (kind === 'rect-shape' || kind === 'ellipse-shape') openShapeComponentDialog(obj, engine, kind === 'rect-shape');
  else openComponentInstanceDialog(obj, engine);
}

/**
 * Aciona o que se aciona com a mão — chave, botão de toque, chave seletora
 * (clicar na metade de cima avança, na de baixo volta). Usado pelo clique na
 * simulação, pelo duplo-clique da Mão e pelo 3D. Não passa pelo Ctrl+Z.
 * Devolve true se havia o que acionar.
 */
function acionarComponente(obj, engine, dy) {
  const { kind } = obj.definition; const st = obj.logicState || (obj.logicState = {});
  if (kind === 'switch') st.on = !st.on;
  else if (kind === 'seletor') { const n = obj.definition.positions || 16; st.valor = ((st.valor || 0) + (dy > 0 ? n - 1 : 1)) % n; } else return false;
  engine._simDirty = true; // a "atualização sob demanda" precisa saber que algo mudou
  if (typeof engine.requestRender === 'function') engine.requestRender();
  return true;
}

/* ------------------------------------------------------------------------
 * Componentes personalizados, montados no editor de componentes.
 * Uma "definição" tem o formato:
 *   {
 *     id, name, width, height,
 *     boxes:     [{ x, y, width, height }, ...]   (coordenadas centradas em 0,0)
 *     terminals: [{ id, x, y }, ...],
 *     contacts:  [{ from, to }, ...],
 *   }
 * ------------------------------------------------------------------------ */

// Espaçamento da grade principal (deve bater com o spacing padrão do DotGrid
// e com o SNAP_STEP do editor de componentes), usado para alinhar os
// componentes ao serem inseridos.
const WORLD_GRID_SPACING = 10;

// Distância mínima (em unidades do mundo) entre terminais de componentes
// diferentes. Abaixo disso, a inserção é bloqueada.
const TERMINAL_OVERLAP_DISTANCE = 8;

/**
 * Espaçamento de encaixe efetivo — normalmente WORLD_GRID_SPACING (10), mas
 * configurável via appSettings.gridSnapSpacing (Configurações → "Encaixe na
 * grade", pedido do usuário: "distância de encaixe configurável (hoje 10px)").
 * Cai de volta pro padrão se o valor salvo não for um número válido/positivo.
 */
function _effectiveGridSnapSpacing() {
  if (typeof appSettings === 'undefined') return WORLD_GRID_SPACING;
  const v = appSettings.gridSnapSpacing;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : WORLD_GRID_SPACING;
}

/**
 * Encaixa um ponto do mundo no ponto mais próximo da grade principal, com uma
 * fase opcional. Pode ser desligado inteiramente por appSettings.gridSnapEnabled
 * (Configurações → "Encaixe na grade", padrão "sim") — com "não", os pontos
 * ficam soltos, exatamente onde o cursor estiver (desenho livre, sem grade).
 */
function snapToWorldGrid(pos, phaseX = 0, phaseY = 0) {
  if (typeof appSettings !== 'undefined' && appSettings.gridSnapEnabled === false) {
    return { x: pos.x, y: pos.y };
  }
  const spacing = _effectiveGridSnapSpacing();
  return {
    x: Math.round((pos.x - phaseX) / spacing) * spacing + phaseX,
    y: Math.round((pos.y - phaseY) / spacing) * spacing + phaseY,
  };
}

/**
 * Descobre se as peças de um componente têm um deslocamento fixo em relação
 * à grade (ex.: terminam sempre em ...5 em vez de ...0) usando o primeiro
 * terminal (ou canto de caixa, se não houver terminal) como referência.
 * Isso garante que TODOS os terminais do componente caiam certinho nos
 * pontos da grade ao inserir, mesmo que o componente não tenha sido
 * desenhado exatamente na fase 0 da grade.
 */
function componentGridPhase(definition) {
  let ref = definition.terminals[0] || definition.boxes[0];
  if (definition.kind === 'busbar' && definition.bus) ref = rotatePoint90(definition.bus.polis[0].pts[0].x, definition.bus.polis[0].pts[0].y, definition._rotationSteps || 0); // barramento: é o eixo do traçado que anda na grade, não as vias
  if (!ref) return { x: 0, y: 0 };

  const spacing = _effectiveGridSnapSpacing();
  const mod = (v) => ((v % spacing) + spacing) % spacing;
  return { x: mod(ref.x), y: mod(ref.y) };
}

/** Posições (no mundo) dos terminais de uma definição, ancorada em (anchorX, anchorY). */
function worldTerminalPositions(definition, anchorX, anchorY) {
  return definition.terminals.map((t) => ({ x: anchorX + t.x, y: anchorY + t.y }));
}

/**
 * true se algum terminal do componente (nessa posição) ficaria encostado em
 * um terminal de outro componente já colocado na grade. "excludeObject" (o
 * próprio objeto, ao movê-lo) é ignorado na comparação, senão ele sempre
 * colidiria consigo mesmo.
 */
function componentOverlapsAt(engine, definition, anchorX, anchorY, excludeObject = null) {
  const newPositions = worldTerminalPositions(definition, anchorX, anchorY);
  if (newPositions.length === 0) return false;

  for (const obj of engine.objects) {
    if (!(obj instanceof CustomComponentObject) || obj === excludeObject) continue;
    const existingPositions = worldTerminalPositions(obj.definition, obj.x, obj.y);
    for (const existing of existingPositions) {
      for (const next of newPositions) {
        if (Math.hypot(next.x - existing.x, next.y - existing.y) < TERMINAL_OVERLAP_DISTANCE) return true;
      }
    }
  }
  return false;
}

/**
 * Gira um ponto LOCAL (relativo à origem do componente, 0,0) "steps" vezes
 * 90° no sentido HORÁRIO (a tela usa y crescendo para baixo, então essa
 * mesma fórmula de rotação — normalmente "anti-horária" em coordenadas
 * matemáticas de y para cima — já fica visualmente horária aqui). "steps" é
 * normalizado para 0..3 antes de aplicar (qualquer inteiro funciona, até
 * negativo). Bloco de construção de rotateComponentDefinition, logo abaixo.
 */
function rotatePoint90(x, y, steps) {
  let rx = x;
  let ry = y;
  const n = ((steps % 4) + 4) % 4;
  for (let i = 0; i < n; i++) {
    const nx = -ry;
    const ny = rx;
    rx = nx;
    ry = ny;
  }
  return { x: rx, y: ry };
}

/**
 * Gira um retângulo (x,y = canto superior esquerdo, width/height) "steps"
 * vezes 90°: gira os 4 cantos individualmente (ver rotatePoint90) e
 * recalcula a caixa delimitadora — sempre alinhada aos eixos, já que só
 * lida com múltiplos de 90° (sem nenhum cisalhamento possível).
 */
function rotateRect90(x, y, width, height, steps) {
  const corners = [
    rotatePoint90(x, y, steps),
    rotatePoint90(x + width, y, steps),
    rotatePoint90(x, y + height, steps),
    rotatePoint90(x + width, y + height, steps),
  ];
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
}

/**
 * Devolve uma CÓPIA da definição de um componente com todas as peças giradas
 * "steps" vezes 90° no sentido horário em torno da origem (0,0) — usado pela
 * prévia de colocação, ANTES de inserir na grade (ver CustomComponentTool,
 * onMiddleClick/onClick/renderGhost): o componente já entra girado, sem
 * precisar duplicar nenhuma lógica de desenho/colisão/simulação já
 * existente — elas continuam lendo definition.boxes/terminals/etc. do jeito
 * de sempre, só que as coordenadas já vêm rotacionadas.
 *
 * Peças de CIRCUITO que só existem por referência de id (contatos —
 * fromId/toId; resistores — a/b; temporizador — nodeAId/nodeBId) não
 * precisam de nenhum ajuste: os ids não mudam, só a posição de quem eles
 * apontam (também rotacionada aqui). "steps" 0 devolve a MESMA definição
 * (sem cópia), para não desperdiçar memória/recompilar o script à toa
 * quando não há rotação nenhuma.
 */
function rotateComponentDefinition(definition, steps) {
  const n = ((steps % 4) + 4) % 4;
  if (n === 0) return definition;

  const rotateKeyframes = (keyframes, isLine) => {
    if (!keyframes) return keyframes;
    const out = {};
    for (const animId of Object.keys(keyframes)) {
      out[animId] = {};
      for (const frameIdx of Object.keys(keyframes[animId])) {
        const snap = keyframes[animId][frameIdx];
        if (isLine) {
          const p1 = rotatePoint90(snap.x1, snap.y1, n);
          const p2 = rotatePoint90(snap.x2, snap.y2, n);
          out[animId][frameIdx] = { ...snap, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
        } else {
          out[animId][frameIdx] = { ...snap, ...rotateRect90(snap.x, snap.y, snap.width, snap.height, n) };
        }
      }
    }
    return out;
  };

  const swapWH = n === 1 || n === 3;

  return {
    ...definition,
    width: swapWH ? definition.height : definition.width,
    height: swapWH ? definition.width : definition.height,
    boxes: (definition.boxes || []).map((b) => ({
      ...b,
      ...rotateRect90(b.x, b.y, b.width, b.height, n),
      keyframes: rotateKeyframes(b.keyframes, false),
    })),
    lines: (definition.lines || []).map((l) => {
      const p1 = rotatePoint90(l.x1, l.y1, n);
      const p2 = rotatePoint90(l.x2, l.y2, n);
      // Pontos de controle da curva (ver class DrawLine/defaultLineControlPoints,
      // component-editor.js) giram junto com as pontas — senão, uma reta
      // curvada apareceria "torta" (a curva apontando para o lado errado)
      // toda vez que o componente fosse colocado girado (90°/180°/270°).
      const hasControl = typeof l.cx1 === 'number' && typeof l.cy1 === 'number' && typeof l.cx2 === 'number' && typeof l.cy2 === 'number';
      const c1 = hasControl ? rotatePoint90(l.cx1, l.cy1, n) : null;
      const c2 = hasControl ? rotatePoint90(l.cx2, l.cy2, n) : null;
      return {
        ...l, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
        cx1: c1 ? c1.x : l.cx1, cy1: c1 ? c1.y : l.cy1,
        cx2: c2 ? c2.x : l.cx2, cy2: c2 ? c2.y : l.cy2,
        keyframes: rotateKeyframes(l.keyframes, true),
      };
    }),
    ellipses: (definition.ellipses || []).map((e) => ({
      ...e,
      ...rotateRect90(e.x, e.y, e.width, e.height, n),
      keyframes: rotateKeyframes(e.keyframes, false),
    })),
    texts: (definition.texts || []).map((t) => ({ ...t, ...rotatePoint90(t.x, t.y, n) })),
    terminals: (definition.terminals || []).map((t) => ({ ...t, ...rotatePoint90(t.x, t.y, n) })),
    nodes: (definition.nodes || []).map((nd) => ({ ...nd, ...rotatePoint90(nd.x, nd.y, n) })),
    sources: (definition.sources || []).map((s) => ({ ...s, ...rotatePoint90(s.x, s.y, n) })),
    contacts: (definition.contacts || []).map((c) => ({
      ...c,
      path: Array.isArray(c.path) ? c.path.map((p) => rotatePoint90(p.x, p.y, n)) : c.path,
    })),
    // Marca a quantidade de giros aplicados — usada só por
    // drawComponentCustomScript (script de desenho À MÃO, que não lê
    // definition.boxes/lines para desenhar, então precisa de um ctx.rotate()
    // à parte para acompanhar a mesma rotação dos terminais/peças acima).
    _rotationSteps: n,
    _paraScript: undefined,
    _semGiro: { terminals: definition.terminals, nodes: definition.nodes, sources: definition.sources, width: definition.width, height: definition.height },
    // Novo objeto: cache de script compilado não deve ser herdado do
    // original (senão _compiledDrawSource bateria com definition.drawScript
    // e o ctx.rotate() de cima nunca seria aplicado da primeira vez).
    _compiledDraw: undefined,
    _compiledDrawSource: undefined,
  };
}

/**
 * Cor do TRAÇO (contorno, linhas, pontinhos de terminal, texto, haste do
 * relé) do modo "Desenhar monocromático" (appSettings.monochromeColor,
 * settings.js). Correção de rumo (pedido do usuário): por definição,
 * "monocromático" (UMA cor) só faz sentido contando o traço, NÃO o fundo —
 * usar essa mesma cor também para o preenchimento (como era antes) deixava
 * cada componente uma caixa lisa, sem nenhum traço reconhecível (o contorno
 * "sumia" dentro do preenchimento idêntico). Agora são DUAS cores no total
 * — esta (traço) e _monoFillColorBase() (fundo/preenchimento, logo abaixo)
 * — por isso o modo é descrito nas Configurações como "poucas cores", não
 * mais estritamente "uma cor só"; o ganho de desempenho continua o mesmo
 * (cada cor é atribuída uma única vez por peça/lote, nunca por elemento).
 * Função pequena e dedicada porque é chamada de vários lugares diferentes
 * do desenho (drawComponentShape, drawComponentSimplified,
 * _getStaticShapeBatch, _drawSimplifiedOverlay, _drawPolygonalSimplifiedShape).
 */
function _monoColor() {
  return (typeof appSettings !== 'undefined' && appSettings.monochromeColor) || '#000000';
}

/**
 * Cor do FUNDO/PREENCHIMENTO do modo "Desenhar monocromático"
 * (appSettings.monochromeFillColor, settings.js) — a segunda cor (ver
 * _monoColor(), acima) que faz o traço continuar visível em vez de se
 * misturar com o preenchimento. Usada como o preenchimento OPACO da
 * silhueta inteira de um componente no desenho simplificado
 * (_simplifiedFillColorForKind) e como base da versão translúcida usada em
 * caixas/elipses com preenchimento próprio (_monoFillColor, abaixo).
 */
function _monoFillColorBase() {
  return (typeof appSettings !== 'undefined' && appSettings.monochromeFillColor) || '#555555';
}

/**
 * Versão translúcida (mesmo alfa de sempre, 0.15) da cor de FUNDO do
 * monocromático (_monoFillColorBase(), acima) — usada nos poucos lugares
 * que preenchiam um retângulo/elipse com um branco/cinza semi-transparente
 * fixo (bit de "preenchido") mesmo no modo monocromático antigo. Faz o
 * parse manual do "#rrggbb" (formato sempre devolvido pelo <input
 * type="color">, ver _appendColorRow, settings.js) em vez de aceitar
 * qualquer CSS color, propositalmente — é só para este caso de uso
 * interno, não para cor arbitrária do usuário.
 */
function _monoFillColor(alpha) {
  const hex = _monoFillColorBase();
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(255,255,255,${alpha})`;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * Executa o script de desenho customizado de um componente (definition.drawScript,
 * escrito no painel "Script" do editor), se houver um. O código do script
 * desenha em coordenadas LOCAIS do componente (mesmo espaço das peças: 0,0 é
 * o centro, unidades = as mesmas usadas por boxes/terminals/sources) — o ctx
 * já vem transladado e escalado para esse espaço, então o script não precisa
 * se preocupar com a câmera. Recebe (ctx, definition, opts). A função
 * compilada fica em cache em definition._compiledDraw, recompilada só quando
 * o texto do script muda. Devolve true se desenhou algo (script presente e
 * sem erro); false faz o chamador cair no desenho padrão (peça a peça), para
 * nunca deixar o componente "sumir" por causa de um erro de sintaxe.
 */
function drawComponentCustomScript(ctx, camera, definition, anchorX, anchorY, opts) {
  if (!opts.state) opts = { ...opts, state: {} }; // prévia, ícone e "fantasma" não têm estado: um script com opts.state.on quebrava neles
  try {
    // A checagem NÃO pode confiar só em "_compiledDrawSource !== drawScript":
    // uma definição carregada de um arquivo de sessão/projeto (JSON) pode
    // muito bem já vir com "_compiledDrawSource" igual ao "drawScript" atual
    // (esse campo, sendo uma STRING, sobrevive ao save/load em JSON — foi
    // salvo "de brinde" junto com o resto da definição, num arquivo gerado
    // enquanto o componente já tinha sido compilado uma vez em memória), mas
    // "_compiledDraw" é uma FUNÇÃO DE VERDADE, que o JSON.stringify não
    // consegue serializar de jeito nenhum — ela nunca sobrevive a esse save/
    // load, então some (undefined) mesmo com "_compiledDrawSource" intacto.
    // Sem esta 2ª condição, essa combinação (fonte "igual", função ausente)
    // engana a checagem: pula a recompilação e tenta chamar
    // "definition._compiledDraw(...)" com undefined — lança um TypeError
    // (capturado pelo catch mais abaixo), que faz o script inteiro parecer
    // que "não desenhou nada" (cai no desenho padrão, vazio para um
    // componente como a Lâmpada/LED/Relé2, que não têm boxes/lines/ellipses
    // — só o script desenha tudo). Foi exatamente esse o bug relatado: haste
    // do Relé2 (e, às vezes, a parte à mão da Lâmpada) sumindo só depois de
    // carregar um projeto salvo.
    if (definition._compiledDrawSource !== definition.drawScript || typeof definition._compiledDraw !== 'function') {
      // eslint-disable-next-line no-new-func
      definition._compiledDraw = new Function('ctx', 'definition', 'opts', definition.drawScript);
      definition._compiledDrawSource = definition.drawScript;
    }

    const sx = anchorX * camera.scale + camera.x;
    const sy = anchorY * camera.scale + camera.y;

    // O ctx.save() PRECISA de um ctx.restore() correspondente mesmo se o
    // script do usuário lançar um erro no meio do desenho — senão o
    // translate/scale/estilo aplicados aqui "vazam" para os próximos
    // desenhos no mesmo canvas (dava a impressão de desenho "acumulando"
    // por cima do anterior a cada clique em "Aplicar").
    // O script também pode ter dado ctx.save() sem restore: uma marca num
    // atributo que ninguém usa diz até onde desfazer — senão tudo que viesse
    // depois saía deslocado, e a pilha do canvas crescia a cada quadro.
    ctx.lineDashOffset = 0.0123; ctx.save(); ctx.lineDashOffset = 0;
    try {
      ctx.translate(sx, sy);
      ctx.scale(camera.scale, camera.scale);
      // Script escrito à mão (ex.: Lâmpada) desenha com coordenadas fixas no
      // texto do script — não lê definition.boxes/lines/terminals para
      // desenhar, então rotateComponentDefinition (usado pela prévia de
      // colocação girada) não tem como rotacionar o DESENHO dele só
      // mudando números; em vez disso, gira o próprio eixo do canvas aqui,
      // fazendo o script desenhar "de lado" sem precisar saber nada sobre
      // rotação (ver _rotationSteps, marcado por rotateComponentDefinition).
      if (definition._rotationSteps) ctx.rotate((definition._rotationSteps * Math.PI) / 2);
      ctx.globalAlpha = opts.alpha !== undefined ? opts.alpha : 1;
      if (opts.ghost) ctx.setLineDash([5 / camera.scale, 4 / camera.scale]);
      // "Desenhar monocromático" (appSettings.monochromeRendering) NÃO passa
      // mais por aqui: um script de desenho customizado é JS arbitrário que
      // escolhe suas PRÓPRIAS cores (ctx.fillStyle/strokeStyle) — não dá pra
      // reescrever isso sem reescrever o script em si, e tanto o filtro CSS
      // no <canvas> inteiro (jeito antigo) quanto "ctx.filter" por chamada
      // (tentativa seguinte, escopado aqui) mostraram o mesmo problema:
      // travam tudo, porque "ctx.filter" força um caminho de composição por
      // software bem mais lento em muitos navegadores/GPUs, cobrando esse
      // custo em CADA componente de script desenhado (LED, relé, lâmpada,
      // portas lógicas). A solução agora é NÃO rodar o script nem um filtro
      // aqui: drawComponentShape (chamador desta função) detecta o modo
      // monocromático ANTES de chamar drawComponentCustomScript e desenha o
      // componente inteiro por drawComponentSimplified no lugar — a mesma
      // função de silhueta usada no zoom afastado, que já pinta tudo com uma
      // única cor (_monoColor(), atribuída uma vez só) e nunca usa
      // "ctx.filter" nem cores próprias por elemento.
      // O eixo já está girado: um script que lê definition.terminals/width/height
      // precisa recebê-los SEM giro (senão os terminais giravam duas vezes).
      if (definition._semGiro && !definition._paraScript) definition._paraScript = Object.assign(Object.create(definition), definition._semGiro);
      definition._compiledDraw(ctx, definition._paraScript || definition, opts);
    } finally {
      for (let n = 0; n < 50 && Math.abs(ctx.lineDashOffset - 0.0123) > 1e-6; n++) ctx.restore();
      ctx.lineDashOffset = 0;
    }
    definition._erroDoDesenho = '';
    return true;
  } catch (err) {
    avisarErroDeScript(definition, '_erroDoDesenho', 'desenho', err);
    return false;
  }
}

/** Erro num script do usuário: guarda na definição e avisa UMA vez por mensagem (ele roda a cada quadro). */
function avisarErroDeScript(definition, campo, qual, err) {
  const texto = (err && err.message) || String(err); if (definition[campo] === texto) return;
  definition[campo] = texto; console.error(`Erro no script de ${qual} do componente "${definition.name || ''}":`, err);
  try {
    if (componentEditor.overlay.classList.contains('open')) return; // no editor, o erro já aparece embaixo dos cards
    notificationCenter.notify(`Erro no script de ${qual} de "${definition.name || 'componente'}": ${texto}`);
  } catch (e) { /* a interface ainda está carregando */ }
}

/**
 * Bloco de código à mão que aparece na ordem de desenho, entre as peças
 * (definition.pieceOrder com { kind: 'code', text } — v0.195): um objeto que é a
 * própria definição, só que com esse texto como script (guarda o compilado).
 */
const _blocosDeCodigo = new WeakMap();
function blocoDeCodigo(definition, entrada) {
  let m = _blocosDeCodigo.get(definition); if (!m) _blocosDeCodigo.set(definition, m = new Map());
  let b = m.get(entrada); if (!b) { b = Object.create(definition); b.drawScript = entrada.text; b._compiledDraw = null; b._compiledDrawSource = null; m.set(entrada, b); }
  return b;
}

/**
 * Primeira linha que generateDefaultDrawScript (component-editor.js) sempre
 * escreve num script gerado automaticamente (aba "Script", a partir das
 * peças) — usada como "marca d'água" para reconhecer esse tipo de script e
 * distingui-lo de um escrito à mão (ver drawComponentShape logo abaixo).
 * Definida aqui (tools.js carrega antes de component-editor.js) para as
 * duas pontas usarem exatamente o mesmo texto.
 */
const AUTO_GENERATED_DRAWSCRIPT_MARKER = '// Script gerado a partir do desenho padrão (peças) deste componente.';

/**
 * true se o componente tiver algum retângulo/reta/elipse com pelo menos um
 * quadro-chave definido, EM QUALQUER animação (el.keyframes é agora
 * { [animationId]: { [frame]: snapshot } } — ver sampleDrawElements).
 */
function definitionHasAnimatedDrawElements(definition) {
  const elHasAny = (el) => el.keyframes && Object.keys(el.keyframes).some((animId) => Object.keys(el.keyframes[animId] || {}).length > 0);
  const hasAny = (arr) => Array.isArray(arr) && arr.some(elHasAny);
  return hasAny(definition.boxes) || hasAny(definition.lines) || hasAny(definition.ellipses);
}

/** definitionHasAnimatedDrawElements com memória (perguntado para cada componente, a cada quadro). Um modelo editado vira um objeto novo; a versão cobre edições no lugar. */
const _definicoesAnimadas = new WeakMap();
function definitionIsAnimated(definition) {
  const versao = window._topologyEditVersion || 0;
  let r = _definicoesAnimadas.get(definition);
  if (!r || r.versao !== versao) { r = { versao, animada: definitionHasAnimatedDrawElements(definition) }; _definicoesAnimadas.set(definition, r); }
  return r.animada;
}

/**
 * Amostra a geometria de cada elemento de desenho (retângulo/reta/elipse —
 * definition.boxes/lines/ellipses) num instante de tempo (timeSeconds),
 * interpolando entre os quadros-chave que ELE tiver definidos PARA A
 * ANIMAÇÃO "animationId" (ver ComponentBox/DrawLine/DrawEllipse
 * ".keyframes" em component-editor.js — agora um mapa
 * animationId -> { índice do quadro -> instantâneo dos campos de geometria
 * daquele tipo: x1/y1/x2/y2 para reta, x/y/width/height para
 * retângulo/elipse } — cada animação tem seus próprios quadros-chave,
 * independentes das outras). Compartilhada entre o preview do editor
 * (_playAnimationPreview/_applyKeyframeDisplay) e a animação de verdade na
 * grade principal (CustomComponentObject.update + drawComponentShape) —
 * assim rodam exatamente igual. Sem nenhum quadro-chave definido para um
 * elemento NESSA animação, ele fica parado na forma "de repouso" (os
 * próprios x/y/width/height ou x1/y1/x2/y2 do item).
 */
function sampleDrawElements(definition, timeSeconds, startTime, endTime, frameCount, animationId) {
  const duration = Math.max(0.0001, endTime - startTime);
  const clampedTime = Math.min(Math.max(timeSeconds, startTime), endTime);
  const progress = (clampedTime - startTime) / duration; // 0..1
  const framePos = progress * Math.max(1, frameCount - 1); // posição contínua "em quadros"

  const sampleOne = (el, fields) => {
    // "rest" carrega os campos de geometria (fields) MAIS a cor, largura do
    // traço, preenchimento e tracejado fixos do elemento (el.color/
    // el.strokeWidth/el.filled/el.fillColor/el.dashed — ver ComponentBox/
    // DrawLine/DrawEllipse em component-editor.js), que não são animados por
    // quadro-chave, só acompanham o elemento sempre iguais.
    // cx1/cy1/cx2/cy2 (pontos de controle da curva de Bézier de uma reta —
    // ver class DrawLine/defaultLineControlPoints, component-editor.js)
    // entram aqui como "fixos", igual a color/strokeWidth: não são
    // interpolados por quadro-chave junto com x1/y1/x2/y2 (ver comentário
    // na própria DrawLine) — ficam undefined para retângulo/elipse, que nem
    // têm esses campos, sem problema (quem consome checa "typeof === 'number'").
    const fixed = {
      // "id" preservado aqui (task #342: ordem dos flash cards = ordem de
      // desenho) — antes este campo se perdia (sampleOne nunca o copiava),
      // impedindo qualquer código consumidor de saber a qual elemento
      // original (definition.boxes/lines/ellipses) cada item amostrado
      // corresponde por ID (só dava pra correlacionar por ÍNDICE, na mesma
      // ordem do array de origem — ver drawComponentShape, que agora usa
      // "definition.pieceOrder", quando presente, para desenhar retângulo/
      // reta/elipse/texto/terminal/fonte intercalados na ordem escolhida no
      // editor, em vez da sequência fixa de sempre por TIPO).
      id: el.id,
      color: el.color || undefined, strokeWidth: el.strokeWidth || undefined, filled: !!el.filled, fillColor: el.fillColor || undefined, dashed: !!el.dashed,
      cx1: typeof el.cx1 === 'number' ? el.cx1 : undefined,
      cy1: typeof el.cy1 === 'number' ? el.cy1 : undefined,
      cx2: typeof el.cx2 === 'number' ? el.cx2 : undefined,
      cy2: typeof el.cy2 === 'number' ? el.cy2 : undefined,
    };
    const rest = { ...fixed };
    fields.forEach((f) => { rest[f] = el[f]; });
    const keyframes = (el.keyframes && el.keyframes[animationId]) || {};
    const indices = Object.keys(keyframes).map(Number).sort((a, b) => a - b);
    if (indices.length === 0) return rest;

    if (framePos <= indices[0]) return { ...rest, ...keyframes[indices[0]] };
    if (framePos >= indices[indices.length - 1]) return { ...rest, ...keyframes[indices[indices.length - 1]] };

    let lo = indices[0];
    let hi = indices[indices.length - 1];
    for (let i = 0; i < indices.length - 1; i++) {
      if (indices[i] <= framePos && framePos <= indices[i + 1]) {
        lo = indices[i];
        hi = indices[i + 1];
        break;
      }
    }
    const loSnap = keyframes[lo];
    const hiSnap = keyframes[hi];
    const span = hi - lo;
    const localT = span === 0 ? 0 : (framePos - lo) / span;
    const out = { ...fixed };
    fields.forEach((f) => {
      const a = typeof loSnap[f] === 'number' ? loSnap[f] : rest[f];
      const b = typeof hiSnap[f] === 'number' ? hiSnap[f] : rest[f];
      out[f] = a + (b - a) * localT;
    });
    return out;
  };

  return {
    boxes: (definition.boxes || []).map((b) => sampleOne(b, ['x', 'y', 'width', 'height'])),
    lines: (definition.lines || []).map((l) => sampleOne(l, ['x1', 'y1', 'x2', 'y2'])),
    ellipses: (definition.ellipses || []).map((e) => sampleOne(e, ['x', 'y', 'width', 'height'])),
  };
}

/**
 * true se este elemento (retângulo/reta/elipse) NÃO tiver nenhum quadro-chave
 * para a animação "animId" atualmente ativa — ou seja, sua geometria fica
 * parada na forma "de repouso" o tempo todo enquanto essa animação estiver
 * tocando (ver sampleOne, dentro de sampleDrawElements, acima: sem
 * keyframes[animId], sempre devolve os campos fixos do próprio elemento,
 * nunca interpolados). Usado por _getStaticShapeBatch (mais abaixo) para
 * decidir quais elementos podem entrar num Path2D cacheado por definição —
 * só os que NUNCA mudam de posição sozinhos; os que têm quadro-chave de
 * verdade continuam sendo desenhados um a um a cada quadro, do jeito de
 * sempre (não dá pra cachear geometria que muda com o tempo).
 */
function _isStaticDrawElement(el, animId) {
  if (!el.keyframes) return true;
  const frames = el.keyframes[animId];
  return !frames || Object.keys(frames).length === 0;
}

/**
 * "Agrupar formas iguais num único desenho (Path2D batching)" aplicado ao
 * desenho DETALHADO de verdade (appSettings.enablePath2DBatching) — ver uso
 * em drawComponentShape, abaixo. Diferente do lote de retângulos do desenho
 * SIMPLIFICADO (_queuePath2DRect/flushPath2DBatch, mais abaixo, que junta
 * várias INSTÂNCIAS espalhadas pela grade num Path2D só, desenhado no fim do
 * quadro), este lote é por DEFINIÇÃO: junta os vários retângulos/retas/
 * elipses ESTÁTICOS (ver _isStaticDrawElement, acima) de UMA MESMA peça, que
 * hoje são desenhados um a um (cada um com seu próprio moveTo/lineTo/
 * bezierCurveTo/ellipse, ctx.save/restore, e troca de fillStyle/strokeStyle/
 * lineWidth), agrupados por estilo (cor/espessura/tracejado/preenchimento)
 * num Path2D reaproveitado — a instância só faz 1 transformação
 * (translate/scale, ou aqui setTransform, mesmo truque de
 * flushPath2DBatch/_queuePath2DRect) + 1 fill()/stroke() por grupo de
 * estilo, em vez de reconstruir a geometria a cada elemento a cada
 * instância. Cacheado NA PRÓPRIA DEFINIÇÃO (definition._staticShapeBatchCache),
 * já que o mesmo Path2D serve para QUALQUER instância dessa definição
 * (posição/zoom entram só na hora via a transformação, não na geometria do
 * path) — invalidado quando a definição é editada (window._topologyEditVersion)
 * ou quando "monocromático"/a animação ativa mudam (a cor/geometria
 * cacheada dependem disso). Fica desenhado exatamente na MESMA posição do
 * quadro que estava antes (não há a troca de ordem de desenho que o lote de
 * retângulos simplificados tem) — sem risco de aparecer por cima/baixo de
 * fios ou destaques que não deveria.
 */
function _getStaticShapeBatch(definition, monochrome, animId) {
  const version = window._topologyEditVersion || 0;
  // As DUAS cores do monocromático (_monoColor()/_monoFillColorBase())
  // entram na chave do cache — sem isso, mudar qualquer uma delas nas
  // Configurações continuaria mostrando o Path2D já desenhado com as cores
  // ANTIGAS até alguma outra mudança invalidar o cache (ex.: mexer em
  // qualquer peça no editor, que muda "_topologyEditVersion").
  const cacheKey = `${version}|${monochrome ? 1 : 0}|${animId || ''}|${monochrome ? `${_monoColor()}|${_monoFillColorBase()}` : ''}`;
  const cache = definition._staticShapeBatchCache;
  if (cache && cache.key === cacheKey) return cache.groups;

  const groupsMap = new Map();
  const ensureGroup = (kind, color, fillColor, strokeWidth, filled, dashed) => {
    const key = `${kind}|${filled ? 1 : 0}|${color || ''}|${fillColor || ''}|${strokeWidth || ''}|${dashed ? 1 : 0}`;
    let g = groupsMap.get(key);
    if (!g) {
      g = { path: new Path2D(), color, fillColor, strokeWidth: strokeWidth || 1.5, filled, dashed };
      groupsMap.set(key, g);
    }
    return g;
  };
  const boxColor = monochrome ? _monoColor() : '#fff5e0';
  const defaultFill = monochrome ? _monoFillColor(0.15) : 'rgba(255, 245, 224, 0.25)';

  for (const b of definition.boxes || []) {
    if (!_isStaticDrawElement(b, animId)) continue;
    const color = monochrome ? boxColor : (b.color || boxColor);
    const fillColor = b.filled ? (monochrome ? defaultFill : (b.fillColor || defaultFill)) : null;
    const g = ensureGroup('box', color, fillColor, b.strokeWidth, !!b.filled, !!b.dashed);
    g.path.rect(b.x, b.y, b.width, b.height);
  }
  for (const l of definition.lines || []) {
    if (!_isStaticDrawElement(l, animId)) continue;
    const color = monochrome ? boxColor : (l.color || boxColor);
    const g = ensureGroup('line', color, null, l.strokeWidth, false, !!l.dashed);
    g.path.moveTo(l.x1, l.y1);
    if (typeof l.cx1 === 'number' && typeof l.cy1 === 'number' && typeof l.cx2 === 'number' && typeof l.cy2 === 'number') {
      g.path.bezierCurveTo(l.cx1, l.cy1, l.cx2, l.cy2, l.x2, l.y2);
    } else {
      g.path.lineTo(l.x2, l.y2);
    }
  }
  for (const e of definition.ellipses || []) {
    if (!_isStaticDrawElement(e, animId)) continue;
    const color = monochrome ? boxColor : (e.color || boxColor);
    const fillColor = e.filled ? (monochrome ? defaultFill : (e.fillColor || defaultFill)) : null;
    const g = ensureGroup('ellipse', color, fillColor, e.strokeWidth, !!e.filled, !!e.dashed);
    const rx = Math.max(0, e.width / 2);
    const ry = Math.max(0, e.height / 2);
    g.path.ellipse(e.x + e.width / 2, e.y + e.height / 2, rx, ry, 0, 0, Math.PI * 2);
  }

  const groups = Array.from(groupsMap.values());
  definition._staticShapeBatchCache = { key: cacheKey, groups };
  return groups;
}

/** Desenha uma definição de componente centrada em (anchorX, anchorY), no mundo. */
function drawComponentShape(ctx, camera, definition, anchorX, anchorY, opts = {}) {
  // Um script "gerado automaticamente" (marca d'água — ver
  // AUTO_GENERATED_DRAWSCRIPT_MARKER) é só uma FOTO estática das peças no
  // momento em que foi gerado, sem nenhuma amostragem de quadro-chave — se
  // o componente também tiver elementos de desenho animados, usar esse
  // script congelaria a animação na grade (mesmo já não sendo mais gerado
  // nesse caso pelo editor — ver _autoSyncDrawScript — um componente salvo
  // ANTES desse ajuste pode ainda carregar um desses scripts). Por isso,
  // nesse caso específico, ignora o script salvo e cai no desenho padrão
  // (que sabe interpolar a animação) — sem precisar o usuário apagar nada
  // à mão.
  const staleAutoGeneratedScript = typeof definition.drawScript === 'string'
    && definition.drawScript.startsWith(AUTO_GENERATED_DRAWSCRIPT_MARKER)
    && definitionHasAnimatedDrawElements(definition);
  const hasCustomScript = !staleAutoGeneratedScript && definition.drawScript && definition.drawScript.trim();
  const monochrome = typeof appSettings !== 'undefined' && !!appSettings.monochromeRendering;
  // "Desenhar monocromático" + script de desenho customizado (drawScript é
  // JS arbitrário — não dá pra forçar as cores que ele escolhe sem
  // reescrever o script em si): em vez de rodar o script (e tentar algum
  // filtro por cima dele, que foi tentado antes e travava tudo — ver
  // comentário grande em drawComponentCustomScript), pula o script
  // inteiramente e desenha o componente como silhueta de uma cor só, via
  // drawComponentSimplified (mesma função já usada no zoom afastado) —
  // reaproveitando a MESMA rotina de desenho de cor única pedida pelo
  // usuário, sem nenhuma chamada extra de fillStyle/strokeStyle por peça.
  const usedCustomScript = (hasCustomScript && !monochrome)
    ? drawComponentCustomScript(ctx, camera, definition, anchorX, anchorY, opts)
    : false;

  if (usedCustomScript) {
    // O rótulo do terminal é desenhado por cima mesmo quando o script
    // customizado assume o desenho — assim aparece igual em qualquer
    // componente, com ou sem script (ver drawTerminalLabels).
    if (!opts.hideTerminalLabels && !shouldHideComponentTexts(camera)) drawTerminalLabels(ctx, camera, definition, anchorX, anchorY, opts);
    return;
  }

  if (hasCustomScript && monochrome) {
    // Componente de script sob monocromático: desenha como silhueta lisa
    // (ver comentário acima) e sai — não existe um "desenho padrão por
    // peça" pra esses componentes (Lâmpada/LED/Relé2 etc. não têm boxes/
    // lines/ellipses, só o script), então cair no código abaixo desenharia
    // uma peça vazia.
    drawComponentSimplified(ctx, camera, definition, anchorX, anchorY, opts);
    if (!opts.hideTerminalLabels && !shouldHideComponentTexts(camera)) drawTerminalLabels(ctx, camera, definition, anchorX, anchorY, opts);
    return;
  }

  const { alpha = 1, ghost = false, blocked = false } = opts;
  const toScreen = (wx, wy) => ({
    x: (anchorX + wx) * camera.scale + camera.x,
    y: (anchorY + wy) * camera.scale + camera.y,
  });

  // "Desenhar monocromático": ignora as cores de sempre (e qualquer .color/
  // .fillColor próprio de cada elemento, mais abaixo) em favor da cor única
  // configurável (_monoColor(), settings.js) — aqui SIM tem efeito real de
  // desempenho (não só visual): sem cor própria por elemento, é sempre a
  // MESMA cor, evitando trocar fillStyle/strokeStyle para um valor "novo" a
  // cada peça (o canvas reaproveita o último estilo já usado sem custo
  // extra quando o valor não muda).
  const boxColor = blocked ? '#e05252' : (monochrome ? _monoColor() : '#fff5e0');
  const contactColor = blocked ? '#e05252' : (monochrome ? _monoColor() : '#8bc34a');
  const terminalColor = blocked ? '#e05252' : (monochrome ? _monoColor() : '#4caf50');

  ctx.save();
  ctx.globalAlpha = alpha;
  if (ghost) ctx.setLineDash([5, 4]);

  // Elementos de desenho (retângulo/reta/elipse — this.boxes/lines/ellipses
  // no editor) podem ser animados por quadros-chave, um jogo de quadros por
  // ANIMAÇÃO (definition.animations — cada componente pode ter várias, cada
  // uma com sua própria linha do tempo e condição "when"; ver
  // pickActiveAnimation). opts.state.animId/animTime (mantidos por
  // CustomComponentObject.update enquanto a simulação está ativa) dizem qual
  // animação está tocando agora e em que instante; sem isso (ex.: ghost de
  // colocação, antes de existir uma instância de verdade), usa a primeira
  // animação da lista parada no início dela.
  const anims = definition.animations || [];
  const activeAnim = (opts.state && opts.state.animId && anims.find((a) => a.id === opts.state.animId))
    || anims[0]
    || { id: null, startTime: 0, endTime: 1, frameCount: 16 };
  const animTime = (opts.state && typeof opts.state.animTime === 'number')
    ? opts.state.animTime
    : (typeof activeAnim.startTime === 'number' ? activeAnim.startTime : 0);
  const sampled = sampleDrawElements(
    definition,
    animTime,
    typeof activeAnim.startTime === 'number' ? activeAnim.startTime : 0,
    typeof activeAnim.endTime === 'number' ? activeAnim.endTime : 1,
    typeof activeAnim.frameCount === 'number' ? activeAnim.frameCount : 16,
    activeAnim.id,
  );

  // "Agrupar formas iguais num único desenho (Path2D batching)" — ver
  // _getStaticShapeBatch, acima: desenha de uma vez, com Path2D reaproveitado
  // por definição, todos os elementos ESTÁTICOS (sem quadro-chave na
  // animação ativa) desta peça, agrupados por estilo. Só entra em jogo com a
  // opção ligada e fora de ghost/blocked (a prévia de colocação é efêmera
  // demais pra valer cachear, e usa cores/tracejado forçados diferentes).
  // Os elementos restantes (com quadro-chave de verdade, então animados)
  // continuam sendo desenhados um a um logo abaixo, do jeito de sempre.
  // Task #342 (editor de componentes: "a ordem dos flash cards influencia
  // na ordem de desenho"): "definition.pieceOrder" (quando presente, ver
  // ComponentEditor/_renderScriptFlow, component-editor.js), intercala
  // retângulo/reta/elipse/texto/terminal/fonte na ordem escolhida ali, em
  // vez da sequência fixa de sempre (todas as caixas, depois todas as
  // retas, depois todas as elipses...). O lote de Path2D (useShapeBatch,
  // abaixo) desenha TODOS os elementos estáticos agrupados por estilo,
  // sempre ANTES de qualquer coisa — incompatível com uma ordem
  // intercalada de verdade — por isso fica desligado automaticamente só
  // para os poucos componentes que têm um "pieceOrder" de verdade definido
  // (a grande maioria continua se beneficiando do lote, sem nenhuma mudança).
  const hasCustomPieceOrder = Array.isArray(definition.pieceOrder) && definition.pieceOrder.length > 0;
  const useShapeBatch = typeof appSettings !== 'undefined' && appSettings.enablePath2DBatching && !ghost && !blocked && !hasCustomPieceOrder;
  if (useShapeBatch) {
    const groups = _getStaticShapeBatch(definition, monochrome, activeAnim.id);
    if (groups.length) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.setTransform(
        camera.scale, 0, 0, camera.scale,
        anchorX * camera.scale + camera.x,
        anchorY * camera.scale + camera.y,
      );
      for (const g of groups) {
        ctx.setLineDash(g.dashed ? [6, 4] : []);
        if (g.filled) {
          ctx.fillStyle = g.fillColor;
          ctx.fill(g.path);
        }
        ctx.strokeStyle = g.color;
        ctx.lineWidth = g.strokeWidth / (camera.scale || 1);
        ctx.stroke(g.path);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.restore();
    }
  }

  // Cada elemento de desenho pode ter sua própria cor E largura de traço
  // (ver ComponentBox/DrawLine/DrawEllipse.color/.strokeWidth, editável por
  // duplo-clique no editor — ver _openDrawElementColorDialog) — sem valor
  // definido, cai no padrão de sempre (boxColor / 1.5). "blocked" (ghost de
  // colocação inválida) sempre força vermelho em tudo, ignorando cores
  // próprias, pra manter o aviso visual claro (a largura própria continua
  // valendo mesmo bloqueado). A largura NÃO é multiplicada por
  // camera.scale — sempre foi um valor fixo de tela (1.5), então a versão
  // por elemento mantém essa mesma convenção, só trocando o valor fixo por
  // um valor fixo por elemento. Com o lote acima ativo, os elementos
  // ESTÁTICOS já foram desenhados ali — só os ANIMADOS (índice tem
  // keyframes na animação ativa) passam por aqui, pulando os demais.
  // Cada tipo de peça virou uma função "desenhar UM item" reaproveitável —
  // antes este trecho era só 4 loops sequenciais fixos (todas as caixas,
  // depois todas as retas, ...); extrair cada um numa função permite tanto
  // manter esse caminho de sempre (sem "pieceOrder") quanto o caminho novo,
  // intercalado por ordem customizada (ver "hasCustomPieceOrder", acima),
  // sem duplicar nenhuma lógica de desenho.
  const drawOneBox = (b, idx) => {
    if (useShapeBatch && _isStaticDrawElement((definition.boxes || [])[idx] || {}, activeAnim.id)) return;
    ctx.save();
    if (b.dashed) ctx.setLineDash([6 * camera.scale, 4 * camera.scale]);
    const topLeft = toScreen(b.x, b.y);
    const w = b.width * camera.scale;
    const h = b.height * camera.scale;
    if (b.filled && !blocked) {
      ctx.fillStyle = monochrome ? _monoFillColor(0.15) : (b.fillColor || 'rgba(255, 245, 224, 0.25)');
      ctx.fillRect(topLeft.x, topLeft.y, w, h);
    }
    ctx.strokeStyle = (blocked || monochrome) ? boxColor : (b.color || boxColor);
    ctx.lineWidth = b.strokeWidth || 1.5;
    ctx.strokeRect(topLeft.x, topLeft.y, w, h);
    ctx.restore();
  };

  const drawOneLine = (l, idx) => {
    if (useShapeBatch && _isStaticDrawElement((definition.lines || [])[idx] || {}, activeAnim.id)) return;
    ctx.save();
    if (l.dashed) ctx.setLineDash([6 * camera.scale, 4 * camera.scale]);
    ctx.strokeStyle = (blocked || monochrome) ? boxColor : (l.color || boxColor);
    ctx.lineWidth = l.strokeWidth || 1.5;
    const p1 = toScreen(l.x1, l.y1);
    const p2 = toScreen(l.x2, l.y2);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    // Curva de Bézier (ver class DrawLine/defaultLineControlPoints,
    // component-editor.js) quando esta reta tiver pontos de controle — o
    // caso comum agora (toda reta nova nasce com eles, retos até o usuário
    // arrastar uma alça no editor) — cai num traço reto de sempre só para
    // uma reta de um formato bem antigo, sem esses campos.
    if (typeof l.cx1 === 'number' && typeof l.cy1 === 'number' && typeof l.cx2 === 'number' && typeof l.cy2 === 'number') {
      const c1 = toScreen(l.cx1, l.cy1);
      const c2 = toScreen(l.cx2, l.cy2);
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p2.x, p2.y);
    } else {
      ctx.lineTo(p2.x, p2.y);
    }
    ctx.stroke();
    ctx.restore();
  };

  const drawOneEllipse = (e, idx) => {
    if (useShapeBatch && _isStaticDrawElement((definition.ellipses || [])[idx] || {}, activeAnim.id)) return;
    ctx.save();
    if (e.dashed) ctx.setLineDash([6 * camera.scale, 4 * camera.scale]);
    const rx = (e.width / 2) * camera.scale;
    const ry = (e.height / 2) * camera.scale;
    const center = toScreen(e.x + e.width / 2, e.y + e.height / 2);
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
    if (e.filled && !blocked) {
      ctx.fillStyle = monochrome ? _monoFillColor(0.15) : (e.fillColor || 'rgba(255, 245, 224, 0.25)');
      ctx.fill();
    }
    ctx.strokeStyle = (blocked || monochrome) ? boxColor : (e.color || boxColor);
    ctx.lineWidth = e.strokeWidth || 1.5;
    ctx.stroke();
    ctx.restore();
  };

  // Caixas de texto (definition.texts — ver class DrawText em
  // component-editor.js): âncora em x,y, sem retângulo delimitador próprio.
  // Ainda não são animáveis por quadro-chave (ficam sempre na forma "de
  // repouso"), por isso são desenhadas direto da definição, sem passar por
  // sampleDrawElements. "shouldHideComponentTexts" checado aqui DENTRO (em
  // vez de um "if" por fora, como antes) para o caminho de ordem
  // customizada (mais abaixo) poder chamar esta função sem se preocupar com
  // essa condição.
  const drawOneText = (t) => {
    if (shouldHideComponentTexts(camera)) return;
    ctx.save();
    const style = t.italic ? 'italic ' : '';
    const weight = t.bold ? 'bold ' : '';
    ctx.font = `${style}${weight}${Math.max(1, (t.fontSize || 14) * camera.scale)}px ${t.fontFamily || 'sans-serif'}`;
    ctx.textAlign = t.align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = blocked ? boxColor : (t.color || boxColor);
    const p = toScreen(t.x, t.y);
    ctx.fillText(t.text || '', p.x, p.y);
    ctx.restore();
  };

  // Contatos (fios que ligam terminais/nós dentro do componente) e nós
  // (pontos de amarração entre eles) são pura lógica de ligação interna —
  // igual à "Lógica" e ao "Temporizador" (ver ce-hidden-in-sim no editor),
  // eles NÃO aparecem na grade de simulação, só dentro do editor de
  // componentes (ver _render em component-editor.js). Só o terminal em si
  // (o ponto de ligação para fora do componente) e as fontes continuam
  // desenhados aqui embaixo.
  const drawOneTerminal = (t) => {
    const p = toScreen(t.x, t.y);
    const r = Math.max(2, 5 * camera.scale);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#1e1e1e';
    ctx.fill();
    ctx.strokeStyle = terminalColor;
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  const sourceColor = blocked ? '#e05252' : '#4fc3f7';
  const drawOneSource = (s) => {
    const p = toScreen(s.x, s.y);
    const r = Math.max(3, 7 * camera.scale);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#1e1e1e';
    ctx.fill();
    ctx.strokeStyle = sourceColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = sourceColor;
    ctx.lineWidth = 1.5;
    if (s.type === 'ac') {
      ctx.beginPath();
      ctx.moveTo(p.x - r * 0.6, p.y);
      ctx.quadraticCurveTo(p.x - r * 0.3, p.y - r * 0.7, p.x, p.y);
      ctx.quadraticCurveTo(p.x + r * 0.3, p.y + r * 0.7, p.x + r * 0.6, p.y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(p.x - r * 0.5, p.y);
      ctx.lineTo(p.x - r * 0.1, p.y);
      ctx.moveTo(p.x - r * 0.3, p.y - r * 0.2);
      ctx.lineTo(p.x - r * 0.3, p.y + r * 0.2);
      ctx.moveTo(p.x + r * 0.1, p.y);
      ctx.lineTo(p.x + r * 0.5, p.y);
      ctx.stroke();
    }
  };

  if (hasCustomPieceOrder) {
    // Ordem customizada (task #342) — desenha retângulo/reta/elipse/texto/
    // terminal/fonte intercalados na sequência de "definition.pieceOrder"
    // (ver ComponentEditor._pieceOrder/_renderScriptFlow, component-editor.js:
    // cada flash card de peça reflete uma entrada aqui, reordenável por
    // arrasto). Pesquisa por id (preservado agora em "sampled.boxes/lines/
    // ellipses" — ver sampleOne, acima) porque a ordem de inserção no
    // array de origem já não é mais necessariamente a ordem de desenho.
    const boxById = new Map(sampled.boxes.map((b) => [b.id, b]));
    const lineById = new Map(sampled.lines.map((l) => [l.id, l]));
    const ellipseById = new Map(sampled.ellipses.map((e) => [e.id, e]));
    const textById = new Map((definition.texts || []).map((t) => [t.id, t]));
    const terminalById = new Map((definition.terminals || []).map((t) => [t.id, t]));
    const sourceById = new Map((definition.sources || []).map((s) => [s.id, s]));
    const seen = new Set();
    definition.pieceOrder.forEach((entry) => {
      if (entry && entry.kind === 'code') { // código à mão entre as peças; no monocromático não dá para impor a cor a um código qualquer
        if (!monochrome && !blocked && (entry.text || '').trim()) drawComponentCustomScript(ctx, camera, blocoDeCodigo(definition, entry), anchorX, anchorY, opts);
        return;
      }
      if (!entry || !entry.id || !entry.kind) return;
      seen.add(`${entry.kind}:${entry.id}`);
      if (entry.kind === 'box') { const b = boxById.get(entry.id); if (b) drawOneBox(b); } else if (entry.kind === 'line') { const l = lineById.get(entry.id); if (l) drawOneLine(l); } else if (entry.kind === 'ellipse') { const e = ellipseById.get(entry.id); if (e) drawOneEllipse(e); } else if (entry.kind === 'text') { const t = textById.get(entry.id); if (t) drawOneText(t); } else if (entry.kind === 'terminal') { const t = terminalById.get(entry.id); if (t) drawOneTerminal(t); } else if (entry.kind === 'source') { const s = sourceById.get(entry.id); if (s) drawOneSource(s); }
    });
    // Rede de segurança: qualquer peça que exista na definição mas ainda
    // não tenha entrado em "pieceOrder" (ex.: adicionada por edição manual
    // do JSON depois de "pieceOrder" já ter sido salvo) — desenhada por
    // último, na ordem padrão de sempre, pra nunca sumir da grade.
    sampled.boxes.forEach((b) => { if (!seen.has(`box:${b.id}`)) drawOneBox(b); });
    sampled.lines.forEach((l) => { if (!seen.has(`line:${l.id}`)) drawOneLine(l); });
    sampled.ellipses.forEach((e) => { if (!seen.has(`ellipse:${e.id}`)) drawOneEllipse(e); });
    (definition.texts || []).forEach((t) => { if (!seen.has(`text:${t.id}`)) drawOneText(t); });
    (definition.terminals || []).forEach((t) => { if (!seen.has(`terminal:${t.id}`)) drawOneTerminal(t); });
    (definition.sources || []).forEach((s) => { if (!seen.has(`source:${s.id}`)) drawOneSource(s); });
  } else {
    // Caminho padrão de sempre (sem "pieceOrder") — mesma sequência fixa por
    // TIPO de sempre, comportamento idêntico ao de antes desta mudança.
    sampled.boxes.forEach(drawOneBox);
    sampled.lines.forEach(drawOneLine);
    sampled.ellipses.forEach(drawOneEllipse);
    (definition.texts || []).forEach(drawOneText);
    definition.terminals.forEach(drawOneTerminal);
    (definition.sources || []).forEach(drawOneSource);
  }

  ctx.restore();

  if (!opts.hideTerminalLabels && !shouldHideComponentTexts(camera)) drawTerminalLabels(ctx, camera, definition, anchorX, anchorY, opts);
}

// Abaixo de que zoom (camera.scale) o modo "Simplificar em zoom bem
// afastado" (appSettings.lodByZoom) passa a desenhar cada componente de
// forma minimalista (ver drawComponentSimplified) — nesse nível de zoom, o
// desenho detalhado de cada peça (poucos pixels de altura na tela) já não
// faz diferença visual perceptível mesmo, então não vale o custo de
// calculá-lo. Ajustável aqui se 40% do zoom "normal" (escala 1) não for um
// bom limiar para o gosto de quem for mexer nisso depois.
const LOD_ZOOM_SCALE_THRESHOLD = 0.4;

/**
 * true se, com as opções de desempenho atuais (ver settings.js), este
 * componente deve ser desenhado de forma SIMPLIFICADA (ver
 * drawComponentSimplified) em vez do desenho de verdade — ou por causa da
 * opção manual ("Desenho sempre simplificado"), ou pelo zoom atual estar
 * abaixo do limiar (opção "Simplificar em zoom bem afastado").
 */
function shouldUseSimplifiedRendering(camera) {
  if (typeof appSettings === 'undefined') return false;
  if (appSettings.simplifiedRendering) return true;
  if (appSettings.lodByZoom && camera && camera.scale < LOD_ZOOM_SCALE_THRESHOLD) return true;
  return false;
}

// Abaixo de que zoom (camera.scale) a opção "Não imprimir os textos"
// (appSettings.hideComponentTexts), quando configurada para a condição
// "zoomedOut" (appSettings.hideComponentTextsCondition), passa a esconder
// nome de instância / papel de terminal / conteúdo de "Texto" — de perto o
// texto continua legível e útil, então só vale a pena escondê-lo quando a
// câmera já está bem afastada (padrão: 50% do zoom "normal").
const TEXT_HIDE_ZOOM_SCALE_THRESHOLD = 0.5;

/**
 * true se, com as opções de desempenho atuais (ver settings.js), todo texto
 * de componente (rótulo de nome, papel de terminal, caixas de "Texto") deve
 * deixar de ser desenhado neste frame — depende do toggle
 * "Não imprimir os textos" estar ligado e, se a condição for "zoomedOut", do
 * zoom atual estar abaixo de TEXT_HIDE_ZOOM_SCALE_THRESHOLD.
 */
function shouldHideComponentTexts(camera) {
  if (typeof appSettings === 'undefined' || !appSettings.hideComponentTexts) return false;
  if (appSettings.hideComponentTextsCondition === 'always') return true;
  return !!(camera && camera.scale < TEXT_HIDE_ZOOM_SCALE_THRESHOLD);
}

// Kinds puramente decorativos — nunca mudam de aparência por causa da
// simulação (nenhum tem "logicState"/tensão/corrente lida em render()) e
// raramente se movem depois de colocados. São os únicos elegíveis para a
// "Cache de camada estática" (ver Engine._render, engine.js/
// appSettings.enableStaticLayerCache, settings.js): qualquer outro kind
// (LED, relé, chave, fio, etc.) continua sendo desenhado todo quadro
// normalmente, já que sua aparência pode mudar a cada passo da simulação.
const STATIC_LAYER_CANDIDATE_KINDS = new Set([
  'text-label', 'arrow-shape', 'rect-shape', 'ellipse-shape', 'bezier-line',
]);

/**
 * true se este objeto pode entrar na camada estática cacheada agora mesmo —
 * além do kind ser um dos decorativos de STATIC_LAYER_CANDIDATE_KINDS,
 * precisa estar SEM seleção (um objeto selecionado pode estar sendo
 * arrastado/redimensionado neste exato quadro — ver MoveComponentTool/
 * SelectComponentTool, mais abaixo — então continua sendo desenhado ao
 * vivo, fora do cache, até ser desmarcado de novo).
 */
function isStaticLayerCandidate(obj) {
  return !!(obj && obj.definition && STATIC_LAYER_CANDIDATE_KINDS.has(obj.definition.kind) && !obj.selected);
}

/**
 * Cor representativa de um componente no modo de desenho SIMPLIFICADO (ver
 * drawComponentSimplified) — sem rodar nenhum script de desenho de
 * verdade, só uma pista visual rápida do "kind" e do estado (aceso/apagado,
 * ligado/desligado). Um "kind" sem nenhuma cor específica cai num tom
 * neutro. Com "monochrome" ligado, ignora o "kind" e o estado — usa SEMPRE
 * a cor de FUNDO configurável (_monoFillColorBase()), sem nenhuma variação
 * — o CONTORNO desta silhueta (ver drawComponentSimplified, mais abaixo) é
 * desenhado na cor de TRAÇO (_monoColor()), diferente desta, para o formato
 * do componente continuar reconhecível (ver comentário grande de
 * _monoColor() sobre por que virou "duas cores" em vez de uma só).
 */
function _simplifiedFillColorForKind(kind, state, monochrome) {
  if (monochrome) return _monoFillColorBase();
  const on = !!(state && (state.on || state.energized));
  switch (kind) {
    case 'vcc': return '#e05252';
    case 'gnd': return '#4fc3f7';
    case 'switch': return on ? '#8bc34a' : '#e05252';
    case 'relay':
    case 'impulse-relay': return on ? '#8bc34a' : '#616161';
    case 'lamp':
    case 'led': return on ? '#ffca28' : '#5a2020';
    case 'and':
    case 'or':
    case 'not': return '#4fc3f7';
    case 'resistor':
    case 'diodo': return '#e8a33d';
    // "Montar componente" colapsado (ver render()/CustomComponentObject,
    // acima — antes a única exceção que nunca simplificava) — cor própria
    // (roxo) pra continuar reconhecível como um GRUPO, não um componente
    // qualquer, mesmo reduzido a um retângulo liso.
    case 'composite': return '#9575cd';
    default: return '#8d6e63';
  }
}

/**
 * Versão MINIMALISTA do desenho de um componente: um retângulo sólido do
 * tamanho de fábrica (definition.width/height) com uma cor representativa
 * do "kind"/estado (ver _simplifiedFillColorForKind), mais os terminais
 * como pontinhos — sem rodar o script de desenho de verdade (drawScript),
 * sem gradiente, sem texto, sem interpolar quadros-chave nem curvas de
 * Bézier. Usada (ver shouldUseSimplifiedRendering) quando "Desenho sempre
 * simplificado" está ligado, ou (com "Simplificar em zoom bem afastado")
 * quando a câmera está bem afastada — nos dois casos, o desenho detalhado
 * de cada peça não faria diferença visual perceptível mesmo, então não vale
 * o custo de calculá-lo. Bem mais barato que drawComponentShape: nenhuma
 * amostragem de quadro-chave, nenhuma compilação/execução de script, poucas
 * operações de canvas fixas por componente, não importa quão elaborado o
 * desenho de verdade dele seja.
 */
/**
 * Cache de objetos Path2D reaproveitados entre quadros (ver "Agrupar formas
 * iguais num único desenho", settings.js) — um retângulo (em coordenadas do
 * MUNDO, centrado em 0,0) por combinação width/height já vista, nunca
 * invalidado (o retângulo em si não muda; só a posição de cada instância e
 * a matriz de transformação usada para desenhá-lo mudam a cada quadro/
 * instância — ver _queuePath2DRect/flushPath2DBatch). Não é por-engine de
 * propósito: o mesmo tamanho de componente é idêntico em qualquer editor
 * (grade principal, segundo editor de "Montar componente" etc.), então vale
 * a pena compartilhar entre todos.
 */
const _path2DRectShapeCache = new Map();

function _getBatchedRectPath(width, height) {
  const key = `${Math.round(width * 10)}x${Math.round(height * 10)}`;
  let path = _path2DRectShapeCache.get(key);
  if (!path) {
    path = new Path2D();
    path.rect(-width / 2, -height / 2, width, height);
    _path2DRectShapeCache.set(key, path);
  }
  return path;
}

/**
 * Enfileira um retângulo simplificado para ser desenhado em lote no fim do
 * quadro (ver flushPath2DBatch, chamada por Engine._render) — agrupado por
 * tamanho (width/height), já que instâncias do MESMO tamanho compartilham o
 * MESMO objeto Path2D (ver _getBatchedRectPath, acima). "engine._path2DBatch"
 * é criado/limpo a cada quadro por Engine._render, então nunca acumula lixo
 * de quadros anteriores.
 */
function _queuePath2DRect(engine, width, height, x, y, fillColor, strokeColor) {
  if (!engine._path2DBatch) engine._path2DBatch = new Map();
  const key = `${Math.round(width * 10)}x${Math.round(height * 10)}`;
  let group = engine._path2DBatch.get(key);
  if (!group) {
    group = { width, height, instances: [] };
    engine._path2DBatch.set(key, group);
  }
  group.instances.push({ x, y, fillColor, strokeColor });
}

/**
 * Desenha TODOS os retângulos simplificados enfileirados neste quadro (ver
 * _queuePath2DRect, acima) — chamada uma vez, no fim do loop principal de
 * objetos (Engine._render, engine.js), DEPOIS que todo o resto (fios,
 * componentes desenhados em detalhe, etc.) já foi desenhado nesse quadro.
 * Por isso, com o batching ligado, componentes no modo simplificado sempre
 * aparecem por CIMA de tudo o mais desse quadro — pequena mudança de
 * ordem de desenho em troca do ganho de desempenho, aceitável já que o modo
 * simplificado só entra em cena quando a fidelidade visual já foi reduzida
 * de propósito (zoom bem afastado, ou "Desenho sempre simplificado" ligado).
 *
 * Para cada grupo (um por tamanho), reaproveita o MESMO Path2D em todas as
 * instâncias — só troca a matriz de transformação (ctx.setTransform) e as
 * cores a cada uma, em vez de reconstruir a geometria do retângulo (rect())
 * a cada chamada, que é o ganho de desempenho de verdade do "batching".
 * "ctx.lineWidth = 1 / camera.scale" compensa a escala aplicada pela matriz
 * de transformação, pra manter a mesma borda de 1px de tela de sempre
 * (sem essa compensação, o traço ficaria mais grosso em zooms maiores).
 */
function flushPath2DBatch(ctx, camera, engine) {
  const batch = engine._path2DBatch;
  if (!batch || batch.size === 0) return;

  ctx.save();
  ctx.lineWidth = camera.scale > 0 ? 1 / camera.scale : 1;
  for (const group of batch.values()) {
    const path = _getBatchedRectPath(group.width, group.height);
    for (const inst of group.instances) {
      ctx.setTransform(
        camera.scale, 0, 0, camera.scale,
        inst.x * camera.scale + camera.x,
        inst.y * camera.scale + camera.y,
      );
      ctx.fillStyle = inst.fillColor;
      ctx.fill(path);
      ctx.strokeStyle = inst.strokeColor;
      ctx.stroke(path);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.restore();
  batch.clear();
}

/**
 * Desenha o "por cima" do retângulo simplificado — pontinhos de terminal +
 * (só relé/relé biestável) o traço da haste — extraído de
 * drawComponentSimplified (abaixo) porque precisa ser chamado em DOIS
 * momentos diferentes, dependendo se o Path2D batching está ativo:
 *   - SEM batching: na hora, logo depois do retângulo (ordem de desenho
 *     normal, um componente de cada vez).
 *   - COM batching: só depois de flushPath2DBatch (engine.js) ter desenhado
 *     o retângulo de verdade — ver comentário grande em drawComponentSimplified,
 *     abaixo, sobre por que (senão o retângulo, desenhado por CIMA de tudo no
 *     fim do quadro, apagava visualmente estes pontinhos/traço, que tinham
 *     sido desenhados ANTES, junto com o resto do componente — bug relatado
 *     pelo usuário: relé no modo "drasticamente simplificado" virava uma
 *     caixa cinza lisa, indistinguível de qualquer outro componente do mesmo
 *     tamanho).
 */
function _drawSimplifiedOverlay(ctx, camera, definition, anchorX, anchorY, opts, monochrome) {
  const toScreen = (wx, wy) => ({ x: (anchorX + wx) * camera.scale + camera.x, y: (anchorY + wy) * camera.scale + camera.y });

  // Terminais: só pontinhos, sem anel/label — dá pra ver onde os fios
  // encostam sem o custo do desenho completo de cada terminal.
  const terminals = definition.terminals || [];
  if (terminals.length) {
    ctx.save();
    ctx.fillStyle = monochrome ? _monoColor() : '#4caf50';
    const r = Math.max(1.5, 3 * camera.scale);
    ctx.beginPath();
    for (const t of terminals) {
      const p = toScreen(t.x, t.y);
      ctx.moveTo(p.x + r, p.y);
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }

  // Haste do relé (kind "relay"/"impulse-relay"): um traço do terminal
  // "common" até um ponto interpolado entre "nf" (armProgress 0) e "na"
  // (armProgress 1) — mesma leitura de obj.logicState.armProgress usada
  // para decidir a ligação de verdade (ver applySimpleCircuitLogic/
  // CircuitSimulator.update, mais abaixo neste arquivo), só que aqui é
  // puramente visual: dá pra ver a posição da haste (e ela se movendo, já
  // que armProgress muda gradualmente, não pula direto) mesmo no modo
  // simplificado, sem precisar do desenho completo (drawComponentShape) de
  // cada peça.
  if (definition.kind === 'relay' || definition.kind === 'impulse-relay') {
    const common = findTerminalByRole(definition, 'common');
    const nf = findTerminalByRole(definition, 'nf');
    const na = findTerminalByRole(definition, 'na');
    if (common && nf && na) {
      const armProgress = opts.state && typeof opts.state.armProgress === 'number' ? opts.state.armProgress : 0;
      const tipX = nf.x + (na.x - nf.x) * armProgress;
      const tipY = nf.y + (na.y - nf.y) * armProgress;
      const p1 = toScreen(common.x, common.y);
      const p2 = toScreen(tipX, tipY);
      ctx.save();
      ctx.strokeStyle = monochrome ? _monoColor() : '#e05252';
      ctx.lineWidth = Math.max(1, 2 * camera.scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
    }
  }
}

// "kinds" puramente de anotação/forma (ver component-toolbar-seta.js/
// -linha.js/-retan.js/-elips.js) que desenham via "drawScript" lendo
// definition.lines[0]/curves[0] (Seta/Linha (curva)) em vez de definition.
// boxes/ellipses — por isso, no modo simplificado de sempre (uma caixa
// cinza sólida do tamanho do componente), essas duas ficavam com NENHUM
// traço visível: o script de desenho de verdade nunca roda no modo
// simplificado, e elas não têm nada em boxes/ellipses para o desenho padrão
// aproveitar (arrays vazios de propósito — ver os arquivos dos componentes).
// Bug relatado pelo usuário testando "Linha (curva)". Ver
// _drawPolygonalSimplifiedShape, abaixo, e appSettings.polygonalShapeSimplification
// (settings.js).
const SIMPLIFIED_SHAPE_KINDS = new Set(['bezier-line', 'arrow-shape', 'rect-shape', 'ellipse-shape']);

/**
 * Ponto de uma curva de Bézier cúbica no parâmetro t (0..1) — fórmula
 * fechada de De Casteljau, mesma curva que ctx.bezierCurveTo desenharia de
 * verdade, só amostrada em poucos pontos em vez de deixar o canvas
 * rasterizar a curva inteira (ver _drawPolygonalSimplifiedShape).
 */
function _cubicBezierPoint(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

/**
 * "Otimização: desenhar formas poligonalmente" (appSettings.polygonalShapeSimplification,
 * settings.js) — para os "kinds" puramente de anotação/forma (ver
 * SIMPLIFIED_SHAPE_KINDS, acima), desenha uma versão reduzida A LINHAS RETAS
 * da forma de verdade (em vez da caixa cinza genérica, sem NENHUM traço, que
 * "Linha (curva)"/"Seta" ganhavam antes por não terem boxes/ellipses para o
 * desenho simplificado de sempre aproveitar): uma elipse/círculo vira um
 * polígono de poucos lados (8 ou mais, dependendo do tamanho — pedido do
 * usuário), uma curva de Bézier vira uma polilinha de poucos segmentos, e
 * "Seta"/"Retângulo" desenham sua própria geometria de fábrica diretamente
 * (bem mais barato que reconstruir a ponta triangular da seta a cada
 * quadro). Devolve true se desenhou algo (chamador não deve desenhar a
 * caixa cinza genérica por cima); false se este "kind" não é uma forma
 * conhecida (chamador cai no desenho padrão de sempre).
 */
function _drawPolygonalSimplifiedShape(ctx, camera, definition, anchorX, anchorY, monochrome) {
  const toScreen = (wx, wy) => ({ x: (anchorX + wx) * camera.scale + camera.x, y: (anchorY + wy) * camera.scale + camera.y });
  const strokeColor = monochrome ? _monoColor() : 'rgba(255,255,255,0.75)';

  if (definition.kind === 'ellipse-shape') {
    const e = (definition.ellipses && definition.ellipses[0]) || { x: -20, y: -15, width: 40, height: 30 };
    const cx = e.x + e.width / 2;
    const cy = e.y + e.height / 2;
    const rx = Math.abs(e.width) / 2;
    const ry = Math.abs(e.height) / 2;
    // 8 lados no mínimo (pedido do usuário: "um círculo... com 8 linhas"),
    // mais lados conforme o tamanho de fábrica cresce (não o zoom — a
    // simplificação é sobre REDUZIR trabalho de desenho, não sobre nível de
    // detalhe por zoom, que já é outra opção própria).
    const segments = Math.max(8, Math.min(48, Math.round(Math.max(rx, ry) / 6)));
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * Math.PI * 2;
      const p = toScreen(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    if (e.filled) {
      ctx.fillStyle = monochrome ? _monoFillColor(0.15) : (e.fillColor || 'rgba(255,255,255,0.12)');
      ctx.fill();
    }
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(1, (e.strokeWidth || 2) * 0.75);
    ctx.stroke();
    ctx.restore();
    return true;
  }

  if (definition.kind === 'bezier-line') {
    const c = (definition.curves && definition.curves[0]) || { x1: -40, y1: 0, cx1: -13, cy1: 0, cx2: 13, cy2: 0, x2: 40, y2: 0 };
    const p0 = { x: c.x1, y: c.y1 };
    const p1 = { x: c.cx1, y: c.cy1 };
    const p2 = { x: c.cx2, y: c.cy2 };
    const p3 = { x: c.x2, y: c.y2 };
    const approxLen = Math.hypot(p3.x - p0.x, p3.y - p0.y) + Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y) + Math.hypot(p3.x - p2.x, p3.y - p2.y);
    const segments = Math.max(6, Math.min(32, Math.round(approxLen / 20)));
    ctx.save();
    ctx.strokeStyle = monochrome ? _monoColor() : (c.color || strokeColor);
    ctx.lineWidth = Math.max(1, c.strokeWidth || 2);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const world = _cubicBezierPoint(p0, p1, p2, p3, t);
      const p = toScreen(world.x, world.y);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
    return true;
  }

  if (definition.kind === 'arrow-shape') {
    const l = (definition.lines && definition.lines[0]) || { x1: -40, y1: 0, x2: 40, y2: 0 };
    const p1 = toScreen(l.x1, l.y1);
    const p2 = toScreen(l.x2, l.y2);
    ctx.save();
    ctx.strokeStyle = monochrome ? _monoColor() : (l.color || strokeColor);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(1, l.strokeWidth || 2);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    if (l.arrowStyle === 'arrow') {
      const headSize = Math.max(4, (l.arrowSize || 12) * camera.scale);
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      ctx.save();
      ctx.translate(p2.x, p2.y);
      ctx.rotate(angle);
      const halfWidth = headSize * 0.55;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-headSize, halfWidth);
      ctx.lineTo(-headSize, -halfWidth);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    return true;
  }

  if (definition.kind === 'rect-shape') {
    const b = (definition.boxes && definition.boxes[0]) || { x: -40, y: -25, width: 80, height: 50 };
    const topLeft = toScreen(b.x, b.y);
    const w = b.width * camera.scale;
    const h = b.height * camera.scale;
    ctx.save();
    if (b.filled) {
      ctx.fillStyle = monochrome ? _monoFillColor(0.15) : (b.fillColor || 'rgba(255,255,255,0.12)');
      ctx.fillRect(topLeft.x, topLeft.y, w, h);
    }
    ctx.strokeStyle = monochrome ? _monoColor() : (b.color || strokeColor);
    ctx.lineWidth = Math.max(1, (b.strokeWidth || 2) * 0.75);
    ctx.strokeRect(topLeft.x, topLeft.y, w, h);
    ctx.restore();
    return true;
  }

  return false;
}

function drawComponentSimplified(ctx, camera, definition, anchorX, anchorY, opts = {}) {
  const monochrome = typeof appSettings !== 'undefined' && !!appSettings.monochromeRendering;
  // "Desenhar formas poligonalmente" — ver _drawPolygonalSimplifiedShape,
  // acima: substitui a caixa cinza genérica só para os "kinds" de forma/
  // anotação (Seta/Linha (curva)/Retângulo/Elipse), que não participam do
  // Path2D batching de retângulo (geometria varia forma a forma, não dá pra
  // reaproveitar um Path2D só por tamanho como os demais componentes) —
  // aceitável, já que normalmente há poucas dessas formas na grade (bem
  // menos comum que "milhares de relés").
  if (SIMPLIFIED_SHAPE_KINDS.has(definition.kind)
    && typeof appSettings !== 'undefined' && appSettings.polygonalShapeSimplification !== false) {
    if (_drawPolygonalSimplifiedShape(ctx, camera, definition, anchorX, anchorY, monochrome)) return;
  }
  const width = definition.width || 40;
  const height = definition.height || 40;
  const toScreen = (wx, wy) => ({ x: (anchorX + wx) * camera.scale + camera.x, y: (anchorY + wy) * camera.scale + camera.y });
  const fillColor = _simplifiedFillColorForKind(definition.kind, opts.state, monochrome);
  const strokeColor = monochrome ? _monoColor() : 'rgba(0,0,0,0.4)';

  // "Agrupar formas iguais num único desenho (Path2D batching)" — ver
  // settings.js: no modo simplificado (este aqui — ver
  // shouldUseSimplifiedRendering), CADA componente é só um retângulo sólido
  // do tamanho de fábrica, exatamente a situação "muitas formas idênticas,
  // uma por instância" que o Path2D batching mira. Em vez de desenhar o
  // retângulo NA HORA (fillRect/strokeRect, que recalcula a geometria a
  // cada chamada), enfileira este componente em "opts.engine._path2DBatch"
  // (ver _queuePath2DRect/flushPath2DBatch, mais abaixo) — todos os
  // retângulos do MESMO tamanho (ex.: todos os relés) compartilham o MESMO
  // objeto Path2D (construído uma vez, em coordenadas do MUNDO, reaproveitado
  // quadro a quadro), e são desenhados juntos, de uma vez, no fim do quadro
  // (ver Engine._render, engine.js) — só trocando a matriz de transformação
  // (ctx.setTransform) a cada instância, em vez de reconstruir a geometria
  // do retângulo a cada uma. Precisa de "opts.engine" (só passado por
  // CustomComponentObject.render) — sem ele (ex.: prévia fantasma de
  // colocação, chamada sem engine), cai no desenho direto de sempre.
  const batching = typeof appSettings !== 'undefined' && appSettings.enablePath2DBatching && opts.engine;
  if (batching) {
    _queuePath2DRect(opts.engine, width, height, anchorX, anchorY, fillColor, strokeColor);
    // Pontinhos de terminal + haste do relé (ver _drawSimplifiedOverlay,
    // acima) precisam ser desenhados DEPOIS que o retângulo em si já foi
    // (flushPath2DBatch, engine.js, no fim do quadro) — senão o retângulo
    // (desenhado por cima de tudo, de propósito, ver flushPath2DBatch)
    // apagaria visualmente estes pontinhos/traço, desenhados ANTES. Guarda
    // uma função "adiada" (fechada sobre os mesmos parâmetros de agora) na
    // fila própria do motor, consumida uma vez só logo após o flush.
    if (!opts.engine._path2DOverlayQueue) opts.engine._path2DOverlayQueue = [];
    opts.engine._path2DOverlayQueue.push(() => {
      _drawSimplifiedOverlay(ctx, camera, definition, anchorX, anchorY, opts, monochrome);
    });
  } else {
    const topLeft = toScreen(-width / 2, -height / 2);
    const w = width * camera.scale;
    const h = height * camera.scale;
    ctx.save();
    ctx.fillStyle = fillColor;
    ctx.fillRect(topLeft.x, topLeft.y, w, h);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(topLeft.x, topLeft.y, w, h);
    ctx.restore();
    _drawSimplifiedOverlay(ctx, camera, definition, anchorX, anchorY, opts, monochrome);
  }
}

/**
 * Rótulo (papel) de cada terminal que tiver um definido — mesmo texto
 * mostrado no editor de componentes (duplo-clique no terminal para editar).
 * Desenhado por cima do componente, tanto no desenho padrão quanto quando um
 * script customizado é usado (chamado nos dois casos, dentro de
 * drawComponentShape) — assim funciona igual para qualquer componente.
 * opts.hideTerminalLabels desliga isso (usado pelo editor de componentes,
 * que já desenha os rótulos por conta própria em cima das peças).
 */
function drawTerminalLabels(ctx, camera, definition, anchorX, anchorY, opts = {}) {
  const terminals = definition.terminals || [];
  if (definition.hideRoles || !terminals.some((t) => t.role)) return; // hideRoles: o próprio desenho já identifica os terminais

  const { alpha = 1 } = opts;
  const toScreen = (wx, wy) => ({
    x: (anchorX + wx) * camera.scale + camera.x,
    y: (anchorY + wy) * camera.scale + camera.y,
  });

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#9c9cff';
  ctx.font = `${Math.max(8, 9 * camera.scale)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (const t of terminals) {
    if (!t.role) continue;
    const p = toScreen(t.x, t.y);
    const r = Math.max(2, 5 * camera.scale);
    ctx.fillText(t.role, p.x, p.y - r - 2);
  }
  ctx.restore();
}

/**
 * Ícone à mão (símbolo elétrico clássico, reconhecível de longe mesmo em
 * 20x20) para um "kind"/tipo de componente conhecido — ou null, se não
 * houver um pra este (cai de volta no desenho genérico a partir das peças,
 * ver buildComponentIconSvg logo abaixo). Cada símbolo aqui é o mesmo (ou
 * bem próximo) do usado em diagramas de circuito de verdade, para bater com
 * a "lembrança" que alguém já tem dele, em vez de tentar encolher o desenho
 * de verdade do componente (que, em ícone pequeno, vira só um borrão sem
 * pistas do que é — problema que motivou reescrever estes ícones).
 */
function handDrawnComponentIconSvg(definition) {
  const kind = definition.kind;
  const name = definition.name || '';
  const hasSource = Array.isArray(definition.sources) && definition.sources.length > 0;
  // Toda variante de relé (de fábrica: "Relé", "Relé (ícone)", "Relé2
  // (ícone)", "Relé3 (ícone)", "Relé (reconstruído)" — esta última sem
  // "kind" hardcoded nenhum, só peças do editor; "anime" é um teste interno
  // com a mesma função) ganha o MESMO símbolo — são o mesmo componente
  // elétrico por baixo, só o desenho de cada uma na grade é diferente.
  const isRelayFamily = kind === 'relay' || kind === 'impulse-relay' || name.startsWith('Relé') || name === 'anime';

  if (kind === 'text-label') {
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <text x="0" y="1" font-size="19" font-family="sans-serif" font-weight="bold" text-anchor="middle" dominant-baseline="middle" fill="#f5f5f5">T</text>
    </svg>`;
  }
  if (kind === 'arrow-shape') {
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <line x1="-8" y1="8" x2="6" y2="-6" stroke="#f5f5f5" stroke-width="2.4" stroke-linecap="round"/>
      <polygon points="8,-8 1,-6 6,-1" fill="#f5f5f5"/>
    </svg>`;
  }
  if (kind === 'bezier-line') {
    // Curva em "S" — símbolo simples pra diferenciar da "Seta" (reta) acima:
    // uma curva de Bézier de verdade, saindo de um canto e chegando no
    // oposto, mesmo espírito visual do que a peça desenha na grade.
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <path d="M-8 7 C -3 7, -3 -7, 8 -7" fill="none" stroke="#f5f5f5" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`;
  }
  if (kind === 'rect-shape') {
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <rect x="-8" y="-5.5" width="16" height="11" fill="none" stroke="#f5f5f5" stroke-width="2"/>
    </svg>`;
  }
  if (kind === 'ellipse-shape') {
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <ellipse cx="0" cy="0" rx="8.5" ry="6" fill="none" stroke="#f5f5f5" stroke-width="2"/>
    </svg>`;
  }
  if (isRelayFamily) {
    // Baseado no desenho de verdade do "Relé2 (ícone)" (ver
    // component-toolbar-rel2.js): bobina "ondulada" (bronze) embaixo, dois
    // contatos (NF/NA, verdes) em cima, e a haste (vermelha) saindo do comum
    // (embaixo, no meio) na diagonal até um dos contatos — a MESMA
    // composição visual do componente de verdade, só simplificada/reduzida
    // pra caber no ícone pequeno, em vez de um símbolo genérico de livro-
    // texto que não bate com o que aparece na grade.
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <path d="M-6 6.5 l2 -3 l4 6 l4 -6 l2 3" fill="none" stroke="#c99a52" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="0" y1="9.5" x2="-7.6" y2="-7.6" stroke="#e05252" stroke-width="2.1" stroke-linecap="round"/>
      <circle cx="-7.5" cy="-7.5" r="2" fill="#1e1e1e" stroke="#8bc34a" stroke-width="1.7"/>
      <circle cx="7.5" cy="-7.5" r="2" fill="#1e1e1e" stroke="#8bc34a" stroke-width="1.7"/>
      <circle cx="0" cy="9.5" r="2" fill="#1e1e1e" stroke="#8bc34a" stroke-width="1.7"/>
    </svg>`;
  }
  if (kind === 'switch') {
    // O viewBox anterior (-14/14) NÃO estava cortando nada — o problema era
    // o oposto: ele só deixava o desenho pequeno demais, com uma margem
    // vazia enorme ao redor (todo ícone-irmão usa -12/12), o que dava
    // exatamente a impressão de "faltar pedaço"/"cortado" ao lado dos
    // outros ícones, bem preenchidos no mesmo espaço de 20x20. Voltando ao
    // viewBox padrão (-12/12, igual a todos os outros) e reaproximando um
    // pouco as coordenadas (terminais e alavanca cabem com folga mesmo
    // somando a ponta arredondada de cada traço, que se estende um pouco
    // além do ponto onde a linha "termina").
    //
    // Cores trocadas de cinza-claro (quase branco, "#ccc") para as MESMAS
    // cores do desenho de verdade da chave na grade (ver
    // component-toolbar-sw.js): fios/contatos em verde (mesma cor dos
    // terminais de qualquer componente) e a alavanca em âmbar (mesma cor já
    // usada no Resistor/Diodo) — pedido do usuário para não confundir mais
    // com os ícones brancos das novas formas de desenho (Linha/Retângulo/
    // Elipse), que também usam branco de propósito (são anotações puramente
    // visuais, sem "cor de componente elétrico" nenhuma).
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <line x1="-11" y1="4" x2="-7" y2="4" stroke="#8bc34a" stroke-width="2" stroke-linecap="round"/>
      <line x1="7" y1="4" x2="11" y2="4" stroke="#8bc34a" stroke-width="2" stroke-linecap="round"/>
      <circle cx="-7" cy="4" r="2.4" fill="#4caf50"/>
      <circle cx="7" cy="4" r="2.4" fill="#4caf50"/>
      <line x1="-7" y1="4" x2="4" y2="-7" stroke="#e8a33d" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`;
  }
  if (kind === 'lamp') {
    // Círculo com um X por dentro — símbolo clássico de lâmpada/lâmpada incandescente.
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <circle cx="0" cy="0" r="8.5" fill="none" stroke="#ffd54f" stroke-width="1.7"/>
      <line x1="-6" y1="-6" x2="6" y2="6" stroke="#ffd54f" stroke-width="1.5"/>
      <line x1="6" y1="-6" x2="-6" y2="6" stroke="#ffd54f" stroke-width="1.5"/>
    </svg>`;
  }
  if (kind === 'led') {
    // Diodo (triângulo + barra) + duas setinhas saindo — símbolo clássico de LED (diodo que emite luz).
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <line x1="-10" y1="2" x2="-3" y2="2" stroke="#ff6f4d" stroke-width="1.7"/>
      <polygon points="-3,-3 -3,7 5,2" fill="none" stroke="#ff6f4d" stroke-width="1.7" stroke-linejoin="round"/>
      <line x1="5" y1="-3" x2="5" y2="7" stroke="#ff6f4d" stroke-width="1.7"/>
      <line x1="5" y1="2" x2="10" y2="2" stroke="#ff6f4d" stroke-width="1.7"/>
      <line x1="0" y1="-4" x2="3" y2="-9" stroke="#ff6f4d" stroke-width="1.3" stroke-linecap="round"/>
      <polygon points="3,-9 0.3,-7.7 2,-5.8" fill="#ff6f4d"/>
      <line x1="4.5" y1="-4" x2="7.5" y2="-9" stroke="#ff6f4d" stroke-width="1.3" stroke-linecap="round"/>
      <polygon points="7.5,-9 4.8,-7.7 6.5,-5.8" fill="#ff6f4d"/>
    </svg>`;
  }
  if (kind === 'diodo') {
    // Diodo simples (triângulo + barra), sem as setinhas de luz do LED.
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <line x1="-10" y1="0" x2="-3" y2="0" stroke="#ddd" stroke-width="1.7"/>
      <polygon points="-3,-6 -3,6 6,0" fill="none" stroke="#ddd" stroke-width="1.7" stroke-linejoin="round"/>
      <line x1="6" y1="-6" x2="6" y2="6" stroke="#ddd" stroke-width="1.7"/>
      <line x1="6" y1="0" x2="10" y2="0" stroke="#ddd" stroke-width="1.7"/>
    </svg>`;
  }
  if (kind === 'resistor') {
    // Ziguezague clássico de resistor — 3 pontas pra cima e 3 pra baixo
    // (M-9,0 -> meia subida -> 3 descidas/subidas inteiras alternadas ->
    // meia subida de volta à linha de base -> chumbo direito).
    //
    // Cor trocada de cinza-claro/quase branco ("#ddd") para âmbar
    // ("#e8a33d") — a MESMA cor de verdade do ziguezague do Resistor na
    // grade (ver component-toolbar-rstor.js) — mesmo motivo da correção já
    // feita no ícone da Chave: evitar confundir com os ícones brancos das
    // formas de anotação (Texto/Seta/Linha/Retângulo/Elipse), que usam
    // branco DE PROPÓSITO por não terem nenhuma "cor de componente
    // elétrico" própria.
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <path d="M-11 0 h2 l1.5 -4.5 l3 9 l3 -9 l3 9 l3 -9 l3 9 l1.5 -4.5 h2" fill="none" stroke="#e8a33d" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>`;
  }
  if (kind === 'vcc') {
    // Seta pra cima — símbolo clássico de trilho de alimentação (Vcc).
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <line x1="0" y1="9" x2="0" y2="-4" stroke="#4fc3f7" stroke-width="1.8" stroke-linecap="round"/>
      <polygon points="0,-10 -5,-3 5,-3" fill="#4fc3f7"/>
    </svg>`;
  }
  if (kind === 'gnd') {
    // Hastes horizontais decrescentes — símbolo clássico de terra/GND.
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <line x1="0" y1="-9" x2="0" y2="0" stroke="#8bc34a" stroke-width="1.8"/>
      <line x1="-7.5" y1="0" x2="7.5" y2="0" stroke="#8bc34a" stroke-width="1.8" stroke-linecap="round"/>
      <line x1="-4.8" y1="3.3" x2="4.8" y2="3.3" stroke="#8bc34a" stroke-width="1.6" stroke-linecap="round"/>
      <line x1="-2.1" y1="6.6" x2="2.1" y2="6.6" stroke="#8bc34a" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`;
  }
  if (kind === 'and') {
    // Porta E: formato "D" (lado esquerdo reto, direito arredondado), 2 entradas + 1 saída.
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <path d="M-7 -7 h3 a7 7 0 0 1 0 14 h-3 z" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linejoin="round"/>
      <line x1="-11" y1="-3.5" x2="-7" y2="-3.5" stroke="#ccc" stroke-width="1.6"/>
      <line x1="-11" y1="3.5" x2="-7" y2="3.5" stroke="#ccc" stroke-width="1.6"/>
      <line x1="3" y1="0" x2="10" y2="0" stroke="#ccc" stroke-width="1.6"/>
    </svg>`;
  }
  if (kind === 'or') {
    // Porta OU: escudo curvado (costas côncavas, frente em bico), 2 entradas + 1 saída.
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <path d="M-8 -7 Q-2 -7 4 0 Q-2 7 -8 7 Q-3.5 0 -8 -7 Z" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linejoin="round"/>
      <line x1="-11" y1="-3.5" x2="-6.5" y2="-3.5" stroke="#ccc" stroke-width="1.6"/>
      <line x1="-11" y1="3.5" x2="-6.5" y2="3.5" stroke="#ccc" stroke-width="1.6"/>
      <line x1="4" y1="0" x2="10" y2="0" stroke="#ccc" stroke-width="1.6"/>
    </svg>`;
  }
  if (kind === 'not') {
    // Porta NÃO: triângulo + bolinha de inversão, 1 entrada + 1 saída.
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <polygon points="-7,-7 -7,7 4,0" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linejoin="round"/>
      <circle cx="6.3" cy="0" r="2.1" fill="none" stroke="#ccc" stroke-width="1.6"/>
      <line x1="-11" y1="0" x2="-7" y2="0" stroke="#ccc" stroke-width="1.6"/>
      <line x1="8.4" y1="0" x2="11" y2="0" stroke="#ccc" stroke-width="1.6"/>
    </svg>`;
  }
  if (hasSource) {
    // Fonte: par de traços clássico de pilha/bateria (um comprido e fino, outro curto e grosso).
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <line x1="-10" y1="0" x2="-3" y2="0" stroke="#4fc3f7" stroke-width="1.6"/>
      <line x1="-3" y1="-6.5" x2="-3" y2="6.5" stroke="#4fc3f7" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="2" y1="-3.2" x2="2" y2="3.2" stroke="#4fc3f7" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="2" y1="0" x2="10" y2="0" stroke="#4fc3f7" stroke-width="1.6"/>
    </svg>`;
  }
  if (name === 'Terminal') {
    // Terminal: só um ponto de conexão — um pino/nó marcado.
    return `<svg viewBox="-12 -12 24 24" width="20" height="20">
      <circle cx="0" cy="0" r="3.4" fill="#4caf50"/>
      <circle cx="0" cy="0" r="6.5" fill="none" stroke="#4caf50" stroke-width="1.3"/>
    </svg>`;
  }
  return null;
}

/**
 * Ícone SVG do botão de menu — um símbolo elétrico clássico e reconhecível
 * (ver handDrawnComponentIconSvg acima) quando o "kind"/tipo do componente
 * for um dos conhecidos; senão, cai de volta no desenho genérico a partir
 * das próprias peças do componente (boxes/lines/ellipses/etc.).
 */
function buildComponentIconSvg(definition) {
  const handDrawn = handDrawnComponentIconSvg(definition);
  if (handDrawn) return handDrawn;

  // Desenhado por código (motor, display, capacitor, os seus...): o ícone é uma
  // miniatura do próprio desenho — montado só das peças, mostrava apenas as
  // bolinhas dos terminais.
  if ((definition.drawScript || '').trim() || (definition.pieceOrder || []).some((e) => e && e.kind === 'code')) {
    try { const cv = renderComponentPreviewCanvas(definition, 48); return `<img src="${cv.toDataURL()}" width="24" height="24" alt="" draggable="false">`; } catch (err) { /* fica o genérico */ }
  }

  const pad = 6;
  const w = definition.width + pad * 2;
  const h = definition.height + pad * 2;

  // Espessura/raio em unidades do COMPONENTE (não pixels de tela), escaladas
  // pelo maior lado do ícone (maxDim) para o contorno manter uma grossura
  // visual CONSISTENTE (perto de 2-3px de verdade) não importa o tamanho em
  // unidades do componente. Antes, um valor fixo (2, 4) virava praticamente
  // invisível num componente "grande" (ex.: 100 unidades de largura) — a
  // mesma espessura em unidades encolhe para uma fração minúscula de pixel
  // real, uma vez que o viewBox inteiro precisa caber no ícone de 20x20 —
  // por isso os ícones apareciam "apagados" (contornos quase sem grossura).
  const ICON_PX = 20;
  const maxDim = Math.max(w, h);
  const strokeWidth = Math.max(1.6, (2.4 * maxDim) / ICON_PX);
  const terminalRadius = Math.max(2.5, (3.4 * maxDim) / ICON_PX);

  const boxesSvg = definition.boxes
    .map((b) => `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="none" stroke="#fff5e0" stroke-width="${strokeWidth}"/>`)
    .join('');

  const linesSvg = (definition.lines || [])
    .map((l) => `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="#eee" stroke-width="${strokeWidth}"/>`)
    .join('');

  const ellipsesSvg = (definition.ellipses || [])
    .map((el) => `<ellipse cx="${el.x + el.width / 2}" cy="${el.y + el.height / 2}" rx="${el.width / 2}" ry="${el.height / 2}" fill="none" stroke="#eee" stroke-width="${strokeWidth}"/>`)
    .join('');

  const escapeSvgText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const textsSvg = (definition.texts || [])
    .map((t) => `<text x="${t.x}" y="${t.y}" font-size="${t.fontSize || 14}" font-family="${t.fontFamily || 'sans-serif'}" font-weight="${t.bold ? 'bold' : 'normal'}" font-style="${t.italic ? 'italic' : 'normal'}" text-anchor="${t.align === 'left' ? 'start' : t.align === 'right' ? 'end' : 'middle'}" dominant-baseline="middle" fill="${t.color || '#eee'}">${escapeSvgText(t.text || '')}</text>`)
    .join('');

  const findIconEndpoint = (id) => definition.terminals.find((t) => t.id === id) || (definition.nodes || []).find((n) => n.id === id);
  const contactsSvg = definition.contacts
    .map((c) => {
      const from = findIconEndpoint(c.from);
      const to = findIconEndpoint(c.to);
      if (!from || !to) return '';
      return `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="#8bc34a" stroke-width="${strokeWidth}"/>`;
    })
    .join('');

  const terminalsSvg = definition.terminals
    .map((t) => `<circle cx="${t.x}" cy="${t.y}" r="${terminalRadius}" fill="#1e1e1e" stroke="#4caf50" stroke-width="${strokeWidth}"/>`)
    .join('');

  const sourcesSvg = (definition.sources || [])
    .map((s) => {
      const symbol = s.type === 'ac'
        ? `<path d="M ${s.x - 5} ${s.y} Q ${s.x - 2.5} ${s.y - 5} ${s.x} ${s.y} Q ${s.x + 2.5} ${s.y + 5} ${s.x + 5} ${s.y}" fill="none" stroke="#4fc3f7" stroke-width="${strokeWidth}"/>`
        : `<line x1="${s.x - 4}" y1="${s.y}" x2="${s.x - 1}" y2="${s.y}" stroke="#4fc3f7" stroke-width="${strokeWidth}"/>`
          + `<line x1="${s.x - 2.5}" y1="${s.y - 1.5}" x2="${s.x - 2.5}" y2="${s.y + 1.5}" stroke="#4fc3f7" stroke-width="${strokeWidth}"/>`
          + `<line x1="${s.x + 1}" y1="${s.y}" x2="${s.x + 4}" y2="${s.y}" stroke="#4fc3f7" stroke-width="${strokeWidth}"/>`;
      return `<circle cx="${s.x}" cy="${s.y}" r="${terminalRadius * 1.5}" fill="#1e1e1e" stroke="#4fc3f7" stroke-width="${strokeWidth}"/>${symbol}`;
    })
    .join('');

  return `<svg viewBox="${-w / 2} ${-h / 2} ${w} ${h}" width="20" height="20">${boxesSvg}${linesSvg}${ellipsesSvg}${textsSvg}${contactsSvg}${terminalsSvg}${sourcesSvg}</svg>`;
}

/**
 * Pequena prévia de VERDADE de um componente (usada na janela "Componentes"
 * — ver openComponentCatalogDialog, main.js): ao contrário de
 * buildComponentIconSvg acima (que só desenha peças "declarativas" —
 * boxes/lines/ellipses/etc. — e por isso fica praticamente em branco para um
 * componente cujo desenho é TODO feito à mão, ex.: Lâmpada/LED/Relé2/portas
 * lógicas), esta reaproveita o MESMO pipeline usado na grade de verdade
 * (drawComponentShape, que executa o drawScript quando houver um) — sempre
 * fiel ao que o componente realmente parece, mesmo os feitos só de script.
 */
function renderComponentPreviewCanvas(definition, size = 56) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const w = definition.width || 60;
  const h = definition.height || 60;
  const scale = Math.min((size * 0.8) / w, (size * 0.8) / h);
  const camera = { scale, x: size / 2, y: size / 2 };
  try {
    drawComponentShape(ctx, camera, definition, 0, 0, { alpha: 1, ghost: false, hideTerminalLabels: true });
  } catch (err) {
    // Falha ao desenhar (ex.: script customizado com erro de sintaxe) — o
    // canvas fica em branco em vez de travar a janela do catálogo inteira.
    console.error('Erro ao desenhar a prévia do componente:', err);
  }
  return canvas;
}

/**
 * Formata um valor de tensão (ou qualquer grandeza elétrica calculada) para
 * exibição, evitando o ruído de ponto flutuante do JavaScript (ex.:
 * 10.500000000000002 em vez de 10.5). A CAUSA é a aritmética IEEE-754 de
 * dupla precisão usada no solver nodal (computeCircuitNets/
 * solveResistiveNetwork): divisões e eliminação gaussiana acumulam erros
 * minúsculos (~1e-13) que não têm significado elétrico nenhum, mas aparecem
 * se o número for exibido cru. A correção é só no DISPLAY — arredonda para
 * 2 casas decimais (suficiente para qualquer leitura útil aqui) e remove
 * zeros à direita; os valores internos usados pelo solver (comparações de
 * limiar do diodo, etc.) continuam com a precisão total, sem arredondar.
 */
function formatVoltage(v) {
  if (typeof v !== 'number' || !isFinite(v)) return String(v);
  const rounded = Math.round(v * 100) / 100;
  const clean = Object.is(rounded, -0) ? 0 : rounded;
  return clean.toFixed(2).replace(/\.?0+$/, '');
}

/**
 * Mostra a tensão calculada de cada terminal (ver computeCircuitNets), como
 * um pequeno texto amarelo logo abaixo dele — só enquanto a simulação está
 * ativa. Ajuda a diagnosticar fiação (ex.: ver se um terminal está mesmo
 * recebendo 0V ou 12V, sem precisar adivinhar a partir da animação).
 */
function drawTerminalVoltages(ctx, camera, definition, anchorX, anchorY, netVoltages, floatingIds) {
  if (!netVoltages || definition.hideVoltages || camera.scale < D2_ZOOM_TENSOES) return; // hideVoltages: terminais juntos demais para caber um número em cada
  ctx.save();
  ctx.font = `${Math.max(8, 9 * camera.scale)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const t of definition.terminals || []) {
    const v = netVoltages.get(t.id);
    if (v === undefined) continue;
    const sx = (anchorX + t.x) * camera.scale + camera.x;
    const sy = (anchorY + t.y) * camera.scale + camera.y;
    const isFloating = !!(floatingIds && floatingIds.has(t.id));
    if (isFloating) {
      // Terminal sem ligação a nenhuma fonte (nem GND, nem Vcc, nem outro
      // componente alimentando) — mostrar "flutuando" em vez de "0V", que
      // sugeriria (de forma enganosa) uma ligação de verdade à terra.
      ctx.fillStyle = '#bdbdbd';
      ctx.fillText('flutuando', sx, sy + 7 * camera.scale);
    } else {
      ctx.fillStyle = '#ffd54f';
      ctx.fillText(`${formatVoltage(v)}V`, sx, sy + 7 * camera.scale);
    }
  }
  ctx.restore();
}

// Canvas "invisível" (nunca inserido no DOM), reaproveitado só para medir
// texto (ctx.measureText) fora de um quadro de desenho de verdade — usado
// por textComponentBox, abaixo, já que o hit-test/seleção de um componente
// "Texto" (kind "text-label") acontece em resposta a clique do mouse, sem
// nenhum ctx de desenho à mão nesse momento.
let _measureCtx = null;
function measureTextWidth(font, text) {
  if (!_measureCtx) _measureCtx = document.createElement('canvas').getContext('2d');
  _measureCtx.font = font;
  return _measureCtx.measureText(text || '').width;
}

/**
 * Caixa (aproximada, a partir da medida REAL do texto — mesma técnica já
 * usada no editor de componentes, ver _textBoxSize em component-editor.js)
 * de um componente "Texto" (kind "text-label") — usada no lugar do
 * width/height FIXO da definição, para a caixa de seleção/clique/marquee
 * acompanhar o tamanho de verdade do texto (bug relatado: mudar o tamanho
 * da fonte, pelo diálogo de edição, não mudava essa caixa, que ficava presa
 * no tamanho de quando o componente foi colocado).
 */
function textComponentBox(definition, textOverride) {
  const base = (definition.texts && definition.texts[0]) || {};
  const t = { ...base, ...(textOverride || {}) };
  const style = t.italic ? 'italic ' : '';
  const weight = t.bold ? 'bold ' : '';
  const font = `${style}${weight}${t.fontSize || 14}px ${t.fontFamily || 'sans-serif'}`;
  const width = Math.max(16, measureTextWidth(font, t.text || '') + 6);
  const height = Math.max(14, (t.fontSize || 14) + 6);
  let x;
  if (t.align === 'left') x = t.x;
  else if (t.align === 'right') x = t.x - width;
  else x = t.x - width / 2;
  const y = t.y - height / 2;
  return { x, y, width, height };
}

/**
 * Reta/seta "de verdade" (kind "arrow-shape") desta instância: a de fábrica
 * (definition.lines[0]) mesclada com o override desta instância (obj.
 * lineOverride — ver CustomComponentObject/openArrowComponentDialog/
 * ArrowDrawTool), se houver algum. x1/y1/x2/y2 já vêm em coordenadas LOCAIS
 * (relativas ao ANCORA, no meio do segmento) — podem apontar em QUALQUER
 * direção (não só horizontal), já que quem desenha a reta (ArrowDrawTool,
 * arrastando com o botão esquerdo) grava a direção exata do arrasto direto
 * nesses pontos, em vez de depender de rotationSteps (só 4 direções, 90° em
 * 90°, como qualquer outro componente).
 */
function effectiveArrowLine(definition, lineOverride) {
  const baseLine = (definition.lines && definition.lines[0])
    || { x1: -40, y1: 0, x2: 40, y2: 0, strokeWidth: 2, arrowStyle: 'arrow', arrowSize: 12, color: '#ffffff' };
  return lineOverride ? { ...baseLine, ...lineOverride } : baseLine;
}

/**
 * Curva "de verdade" (kind "bezier-line" — ver component-toolbar-linha.js)
 * desta instância: a de fábrica (definition.curves[0]) mesclada com o
 * override desta instância (obj.curveOverride — ver
 * CustomComponentObject/openLineComponentDialog/LineDrawTool), se houver
 * algum. Uma curva de Bézier CÚBICA — x1/y1 (1ª extremidade), cx1/cy1 (1ª
 * alça de controle), cx2/cy2 (2ª alça de controle), x2/y2 (2ª extremidade) —
 * mesma técnica de um editor de desenho comum (ex.: a ferramenta de curva do
 * Paint.NET): arrastando qualquer uma das 4 "bolinhas" na grade (ver
 * hitTestBezierHandle/MoveComponentTool) ajusta só o ponto correspondente,
 * sem afetar os outros três.
 */
function effectiveBezierCurve(definition, curveOverride) {
  const base = (definition.curves && definition.curves[0]) || {
    x1: -40, y1: 0, cx1: -13, cy1: 0, cx2: 13, cy2: 0, x2: 40, y2: 0, strokeWidth: 2, color: '#ffffff',
  };
  return curveOverride ? { ...base, ...curveOverride } : base;
}

/**
 * Os 4 pontos de controle (em coordenadas do MUNDO, já somado o anchor do
 * objeto) de uma "Linha (curva)" (kind "bezier-line") colocada na grade —
 * na ORDEM usada por hitTestBezierHandle/render abaixo: extremidade 1, alça
 * 1, alça 2, extremidade 2.
 */
function bezierWorldHandles(obj) {
  const curve = effectiveBezierCurve(obj.definition, obj.curveOverride);
  return [
    { x: obj.x + curve.x1, y: obj.y + curve.y1 },
    { x: obj.x + curve.cx1, y: obj.y + curve.cy1 },
    { x: obj.x + curve.cx2, y: obj.y + curve.cy2 },
    { x: obj.x + curve.x2, y: obj.y + curve.y2 },
  ];
}

/**
 * Alça de controle (0..3 — ver bezierWorldHandles) de uma "Linha (curva)"
 * sob (worldX, worldY), ou null se nenhuma estiver perto o bastante — mesmo
 * raio de tolerância usado nas quebras de fio (WIRE_HANDLE_HIT_RADIUS),
 * pela mesma razão (não exigir precisão de pixel).
 */
function hitTestBezierHandle(obj, worldX, worldY) {
  if (!obj || obj.definition.kind !== 'bezier-line') return null;
  const handles = bezierWorldHandles(obj);
  for (let i = 0; i < handles.length; i++) {
    if (Math.hypot(handles[i].x - worldX, handles[i].y - worldY) <= WIRE_HANDLE_HIT_RADIUS) return i;
  }
  return null;
}

/**
 * Desenha as 4 alças de controle (ver bezierWorldHandles) de uma "Linha
 * (curva)" atualmente selecionada, direto na grade — mesmo espírito visual
 * das quebras de fio arrastáveis (bolinha preenchida + contorno branco):
 * as duas EXTREMIDADES (índices 0 e 3) em uma cor, as duas alças de
 * CURVATURA (índices 1 e 2) em outra, com uma linha pontilhada fina ligando
 * cada alça à extremidade que ela "puxa" (mesma referência visual do
 * Paint.NET) — ajuda a entender qual alça controla qual lado da curva.
 */
function renderBezierHandles(ctx, camera, obj, hoveredIndex) {
  const handles = bezierWorldHandles(obj);
  const toScreen = (p) => ({ x: p.x * camera.scale + camera.x, y: p.y * camera.scale + camera.y });
  const [p0, c1, c2, p1] = handles.map(toScreen);

  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y); ctx.lineTo(c1.x, c1.y);
  ctx.moveTo(p1.x, p1.y); ctx.lineTo(c2.x, c2.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // "hoveredIndex" (0..3, ver hitTestBezierHandle — calculado no
  // chamador, CustomComponentObject.render, a partir de
  // engine.activeTool.pointerWorld) — pedido do usuário: "quando passar o
  // cursor por cima de qualquer um dos 4 pontos, devem ser destacados
  // indicando que se clicar naquele momento, haverá interação". Alça sob o
  // cursor fica bem maior e com um anel amarelo por fora, bem diferente
  // das outras 3 — mesma linguagem visual de destaque usada em qualquer
  // outro "hover" do app (ex.: HoverHighlighter, engine.js).
  const drawHandle = (p, color, index) => {
    const isHovered = index === hoveredIndex;
    if (isHovered) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffca28';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, isHovered ? 8 : 6, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  };
  drawHandle(p0, '#4fc3f7', 0);
  drawHandle(c1, '#ffb74d', 1);
  drawHandle(c2, '#ffb74d', 2);
  drawHandle(p1, '#4fc3f7', 3);
  ctx.restore();
}

/**
 * Retângulo "de verdade" (kind "rect-shape" — ver
 * component-toolbar-retangulo.js) desta instância: o de fábrica
 * (definition.boxes[0]) mesclado com o override desta instância (obj.
 * rectOverride — ver CustomComponentObject/openRectComponentDialog/
 * BoxDrawTool), se houver algum. Mesma ideia de effectiveArrowLine/
 * effectiveBezierCurve acima, só que para uma caixa (x/y/width/height,
 * relativos ao ANCORA, no CENTRO do retângulo — x/y sempre
 * -width/2/-height/2, já que o arrasto que o insere é sempre ancorado no
 * centro, ver BoxDrawTool).
 */
function effectiveRectBox(definition, rectOverride) {
  const base = (definition.boxes && definition.boxes[0])
    || { width: 80, height: 50, color: '#ffffff', strokeWidth: 2, filled: false, fillColor: 'rgba(255,255,255,0.12)' };
  const merged = rectOverride ? { ...base, ...rectOverride } : base;
  return { ...merged, x: -merged.width / 2, y: -merged.height / 2 };
}

/**
 * Elipse "de verdade" (kind "ellipse-shape" — ver
 * component-toolbar-elipse.js) desta instância — mesma ideia de
 * effectiveRectBox acima, só que para definition.ellipses[0]/obj.
 * ellipseOverride.
 */
function effectiveEllipseShape(definition, ellipseOverride) {
  const base = (definition.ellipses && definition.ellipses[0])
    || { width: 80, height: 50, color: '#ffffff', strokeWidth: 2, filled: false, fillColor: 'rgba(255,255,255,0.12)' };
  const merged = ellipseOverride ? { ...base, ...ellipseOverride } : base;
  return { ...merged, x: -merged.width / 2, y: -merged.height / 2 };
}

/**
 * Caixas de uma definição para fins de hit-test/realce — ou a área total
 * (width/height), se não houver nenhuma. "obj" (opcional, o componente
 * COLOCADO — não só o modelo) é usado por "Texto" (kind "text-label") e
 * "Seta" (kind "arrow-shape"), cuja caixa depende do conteúdo de CADA
 * instância (ver textComponentBox/obj.textOverride e effectiveArrowLine/
 * obj.lineOverride), não do width/height fixo do modelo.
 */
function componentBoxes(definition, obj) {
  if (definition.kind === 'text-label') {
    return [textComponentBox(definition, obj && obj.textOverride)];
  }
  if (definition.kind === 'arrow-shape') {
    // A caixa de seleção/hit-test acompanha a reta/seta DE VERDADE desta
    // instância (comprimento E direção) — senão uma "Seta" mais longa/curta
    // ou desenhada num ângulo qualquer (ver ArrowDrawTool) ficaria com a
    // área clicável errada (sobrando fora da reta, ou faltando pedaço dela).
    const line = effectiveArrowLine(definition, obj && obj.lineOverride);
    const thickness = line.strokeWidth || 2;
    const pad = Math.max(12, thickness * 3); // espaço extra pra ponta da seta e pro clique não precisar ser milimétrico
    const minX = Math.min(line.x1, line.x2) - pad / 2;
    const maxX = Math.max(line.x1, line.x2) + pad / 2;
    const minY = Math.min(line.y1, line.y2) - pad / 2;
    const maxY = Math.max(line.y1, line.y2) + pad / 2;
    return [{ x: minX, y: minY, width: maxX - minX, height: maxY - minY }];
  }
  if (definition.kind === 'bezier-line') {
    // Mesma ideia da "Seta" acima, mas incluindo as duas alças de controle
    // (cx1/cy1, cx2/cy2) no cálculo do envelope — a curva de Bézier nunca
    // sai da CASCA CONVEXA dos 4 pontos de controle, então a caixa dos 4
    // pontos sempre contém o traçado inteiro (com folga, pela "pad").
    const curve = effectiveBezierCurve(definition, obj && obj.curveOverride);
    const thickness = curve.strokeWidth || 2;
    const pad = Math.max(16, thickness * 3); // um pouco mais de folga que a Seta: precisa caber as alças de controle também
    const xs = [curve.x1, curve.cx1, curve.cx2, curve.x2];
    const ys = [curve.y1, curve.cy1, curve.cy2, curve.y2];
    const minX = Math.min(...xs) - pad / 2;
    const maxX = Math.max(...xs) + pad / 2;
    const minY = Math.min(...ys) - pad / 2;
    const maxY = Math.max(...ys) + pad / 2;
    return [{ x: minX, y: minY, width: maxX - minX, height: maxY - minY }];
  }
  if (definition.kind === 'rect-shape') {
    // Igual à "Seta"/"Linha (curva)" acima: a caixa de seleção/hit-test
    // acompanha o TAMANHO de verdade desta instância (ver
    // effectiveRectBox/obj.rectOverride), não o 80x50 fixo de fábrica.
    return [effectiveRectBox(definition, obj && obj.rectOverride)];
  }
  if (definition.kind === 'ellipse-shape') {
    return [effectiveEllipseShape(definition, obj && obj.ellipseOverride)];
  }
  return definition.boxes && definition.boxes.length > 0
    ? definition.boxes
    : [{ x: -definition.width / 2, y: -definition.height / 2, width: definition.width, height: definition.height }];
}

/**
 * Tudo que pertence a UMA instância colocada na grade (e não ao modelo): nome,
 * texto, forma, valores elétricos. Uma lista só, usada ao salvar/abrir sessão,
 * desfazer e copiar/colar — antes cada um desses lugares tinha a sua, e
 * copiar/colar esquecia os valores elétricos (um resistor de 470 Ω colado
 * voltava ao valor de fábrica).
 */
const CAMPOS_DA_INSTANCIA = [
  'instanceLabel', 'hideLabel', 'textOverride', 'lineOverride', 'curveOverride', 'rectOverride', 'ellipseOverride',
  'resistorOhmsOverride', 'diodeDropOverride', 'relayOverride', 'voltageOverride', 'gateVoltageMode', 'gateVoltageOverride', 'sourceOverride', 'reactiveOverride', 'scopeOverride',
  'rotaAuto', // jumper posto pelo roteador (é refeito quando se roteia de novo — ver roteador.js)
];

/** Copia (de verdade, sem compartilhar referências) os campos da instância de "de" para "para". Devolve "para". */
function copiarCamposDaInstancia(de, para) {
  for (const campo of CAMPOS_DA_INSTANCIA) {
    const v = de[campo];
    if (v === null || v === undefined || v === false || v === '') continue;
    para[campo] = typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
  }
  return para;
}

/** Objeto de cena definitivo: um componente personalizado posicionado na grade. */
class CustomComponentObject {
  constructor(definition, x, y, rotationSteps = 0, autoNumber = null) {
    this.definition = definition;
    this.x = x;
    this.y = y;
    // Guardado à parte de "definition" (que já vem PRÉ-rotacionada, ver
    // rotateComponentDefinition/CustomComponentTool) só para o componente
    // conseguir ser re-rotacionado corretamente se o modelo for editado
    // depois (ver registerComponent, main.js: reaplica esta mesma rotação
    // em cima da definição nova, em vez de perder o giro e voltar a 0°).
    this.rotationSteps = ((rotationSteps % 4) + 4) % 4;
    this.selected = false; // realce visual enquanto a ferramenta "Mover componente" o tem selecionado

    // Número do nome automático ("LED 3", por exemplo) — FIXADO na hora de
    // criar a instância (ver nextAutoLabelNumber, chamado por quem constrói
    // isto: CustomComponentTool.onClick, colar, restoreSceneSnapshot) e
    // nunca recalculado depois. Antes, esse número era a POSIÇÃO da
    // instância dentro da lista de mesmo nome (ver _defaultLabel) —
    // calculada de novo a cada desenho, então apagar uma instância do meio
    // "empurrava" o número de todas as seguintes (relatado pelo usuário:
    // apagar "LED 1" fazia "LED 2"/"LED 3" virarem "LED 1"/"LED 2"). Null
    // só para instâncias muito antigas (sessão salva antes desta mudança),
    // que caem de volta no cálculo por posição (ver _defaultLabel).
    this._autoNumber = autoNumber;

    // Dados específicos DESTA instância (diferente de editar o modelo/definição
    // compartilhada por todas as instâncias do mesmo componente): por enquanto
    // só o nome, mas a ideia é dar espaço para mais campos aqui no futuro
    // (ex.: uma tensão de trabalho específica desta instância).
    this.instanceLabel = null; // null = usa o nome automático ("Relé 1", "Relé 2", ...)

    // Override do texto DESTA instância (só usado por componentes kind
    // "text-label" — ver openTextComponentDialog): { text, fontSize, color,
    // bold, italic, align }, ou null para usar o padrão de definition.texts[0]
    // (o "Texto" recém-colocado, antes de qualquer edição). Fica no OBJETO
    // (não em "definition", compartilhada por todas as instâncias do mesmo
    // componente) para cada "Texto" colocado na grade poder ter seu próprio
    // conteúdo/tamanho/cor, sem afetar os demais nem o modelo da barra
    // lateral — mesma ideia de instanceLabel acima, só que para os campos
    // específicos do texto.
    this.textOverride = null;

    // Override DESTA instância de uma "Seta" (kind "arrow-shape" — ver
    // component-toolbar-seta.js/openArrowComponentDialog): { arrowStyle:
    // 'line'|'arrow', strokeWidth, arrowSize, length }, ou null para usar o
    // padrão de definition.lines[0] (reta simples recém-colocada). Mesma
    // ideia de textOverride acima — fica no OBJETO, não em "definition"
    // (compartilhada com o botão da barra lateral e qualquer outra "Seta"
    // já colocada), pra cada uma poder ter seu próprio tipo/espessura/
    // tamanho de ponta/comprimento.
    this.lineOverride = null;

    // Override DESTA instância de uma "Linha (curva)" (kind "bezier-line" —
    // ver component-toolbar-linha.js/openLineComponentDialog/LineDrawTool):
    // { x1, y1, cx1, cy1, cx2, cy2, x2, y2, strokeWidth, color }, ou null
    // para usar o padrão de definition.curves[0] (reta recém-colocada, sem
    // curvatura nenhuma ainda). Mesma ideia de lineOverride acima — fica no
    // OBJETO, não em "definition" — pra cada linha colocada na grade poder
    // ter a sua própria curvatura/comprimento/cor, sem afetar as demais nem
    // o modelo da barra lateral.
    this.curveOverride = null;

    // Override DESTA instância de um "Retângulo"/"Elipse" (kind "rect-shape"
    // /"ellipse-shape" — ver component-toolbar-retangulo.js/
    // component-toolbar-elipse.js/openRectComponentDialog/
    // openEllipseComponentDialog/BoxDrawTool): { width, height, color,
    // strokeWidth, filled, fillColor }, ou null para usar o padrão de
    // definition.boxes[0]/ellipses[0] (peça recém-colocada). Mesma ideia de
    // lineOverride/curveOverride acima.
    this.rectOverride = null;
    this.ellipseOverride = null;

    // Resistência/queda de tensão PRÓPRIA desta instância (ver
    // effectiveResistorOhms/effectiveDiodeDrop, computeCircuitNets) — mesma
    // ideia de instanceLabel/textOverride acima: fica no OBJETO, não em
    // "definition" (compartilhada por todas as instâncias do mesmo
    // componente), pra cada Resistor/Diodo colocado na grade poder ter o
    // seu próprio valor, sem afetar os demais nem o modelo da barra
    // lateral. Array indexado igual a definition.resistors/definition.diodes
    // (posição a posição); null/índice ausente = usa o valor de fábrica.
    this.resistorOhmsOverride = null;
    this.diodeDropOverride = null;

    // Resistência da bobina/tensão de trabalho/tempo de ativação PRÓPRIOS
    // desta instância de Relé (comum ou biestável — ver
    // effectiveRelayCoilOhms/effectiveRelayWorkingVoltage/
    // effectiveRelayActivationMs) — mesma ideia acima, só que um objeto só
    // (não um array: um relé só tem UMA bobina), editável pela caixa de
    // informações (duplo-clique na grade).
    this.relayOverride = null;

    // Tensão de saída (nível lógico alto) PRÓPRIA desta instância de porta
    // lógica (E/OU/NÃO — ver effectiveGateHighVoltage, computeCircuitNets) —
    // mesma ideia de resistorOhmsOverride/diodeDropOverride acima: array
    // indexado igual a definition.gates. "gateVoltageMode[i]" é 'fixed'
    // (valor próprio, gateVoltageOverride[i] ou o de fábrica) ou 'vcc'
    // (segue dinamicamente a tensão do Vcc do circuito onde a porta está
    // colocada, em vez de um valor fixo) — editável pela caixa de
    // informações (duplo-clique na grade — ver openComponentInstanceDialog).
    this.gateVoltageMode = null;
    this.gateVoltageOverride = null;

    // v0.195 — próprios desta instância também: tensão de trabalho de lâmpada,
    // LED e motor; tensão/onda/frequência de uma fonte ({ voltage, wave, freq });
    // capacitância/indutância ({ C0: farads, L0: henrys }) e "não mostrar o
    // nome" na grade. Ver CAMPOS_DA_INSTANCIA, acima.
    this.voltageOverride = null;
    this.sourceOverride = null;
    this.reactiveOverride = null;
    this.scopeOverride = null; // osciloscópio: { window: segundos na tela }
    this.hideLabel = false;

    // Estado da "lógica" desta instância (separado do desenho): só existe
    // para componentes com definition.kind reconhecido. Atualizado pela
    // CircuitSimulator a cada quadro, enquanto engine.simulationActive.
    //   kind "switch": { on: boolean }
    //   kind "relay":  { energized: boolean, armProgress: 0..1 } (0 = NF, 1 = NA)
    // Chave: o estado inicial parte de definition.defaultOn (editável pelo
    // editor de componentes, aba JSON — "defaultOn") em vez de sempre "aberta".
    this.logicState = definition.kind === 'relay' ? { energized: false, armProgress: 0 }
      : definition.kind === 'switch' ? { on: !!definition.defaultOn }
      : null;

    // Elementos de desenho animados (retângulo/reta/elipse com quadros-chave
    // — ver sampleDrawElements) existem independente de "kind": qualquer
    // componente pode ter um retângulo, reta ou elipse animados, em uma ou
    // mais ANIMAÇÕES (definition.animations — cada uma com sua própria
    // linha do tempo e, opcionalmente, uma condição "when" que decide QUAL
    // delas toca agora, igual a logicRules — ver pickActiveAnimation).
    // animId/animTime avançam sozinhos enquanto a simulação está ativa (ver
    // update).
    //
    // O ponto de partida NÃO é sempre a 1ª animação da lista — é a que
    // REALMENTE bateria com as condições "quando" logo ao ser colocado (sem
    // nenhuma tensão ainda, já que o componente acabou de ser inserido e
    // ninguém ligou fio nenhum) — mesma avaliação de pickActiveAnimation
    // usada no update(). Sem isso, um componente cuja 1ª animação da lista
    // NÃO seja a de repouso (ex.: este relé, "Energizado (A)" listada antes
    // de "Repouso") nascia "startado" nessa 1ª animação e, no primeiro
    // quadro do update(), detectava uma "troca" para a de repouso e tocava a
    // TRANSIÇÃO dela do zero — ou seja, um relé/chave recém-colocado, nunca
    // energizado/ligado, aparecia fazendo uma sacudida visual de "estava
    // energizado, relaxando agora", em vez de já nascer parado na pose de
    // repouso, como deveria.
    if (definitionHasAnimatedDrawElements(definition)) {
      if (!this.logicState) this.logicState = {};
      const restCtx = {
        voltage: () => 0, // recém-colocado: nenhum fio, nenhuma tensão ainda
        state: (key) => (this.logicState ? this.logicState[key] : undefined),
      };
      const restAnim = pickActiveAnimation(definition, restCtx) || (definition.animations || [])[0];
      this.logicState.animId = restAnim ? restAnim.id : null;
      this.logicState.animTime = restAnim && typeof restAnim.startTime === 'number' ? restAnim.startTime : 0;
    }
  }

  update(dt, engine) {
    if (this.logicState && definitionHasAnimatedDrawElements(this.definition)) {
      const anims = this.definition.animations || [];
      if (anims.length) {
        // ctx igual ao usado por componentInternalConnections: lê a tensão
        // do QUADRO ANTERIOR (this._netVoltages), pra não criar dependência
        // circular entre "qual animação toca" e "qual tensão cada terminal
        // tem agora". Com a simulação DESLIGADA, _netVoltages não é mais
        // recalculado — sem forçar 0V aqui, ele ficaria "preso" no último
        // valor de quando a simulação estava ligada (ex.: a bobina
        // continuaria "parecendo" energizada mesmo depois de desligar o
        // play), então a animação nunca voltaria para a de "Repouso"
        // sozinha. Por isso, com a simulação desligada, toda tensão conta
        // como 0V para fins de escolher a animação — cai no "when" vazio
        // (ou no primeiro que exigir 0V), que normalmente é o repouso.
        const ctx = {
          voltage: (idOrRole) => {
            if (!engine.simulationActive) return 0;
            const t = resolveTerminal(this.definition, idOrRole);
            if (!t || !this._netVoltages) return 0;
            return this._netVoltages.get(t.id) || 0;
          },
          state: (key) => (this.logicState ? this.logicState[key] : undefined),
        };
        const active = pickActiveAnimation(this.definition, ctx) || anims[0];
        if (active.id !== this.logicState.animId) {
          // Trocou de animação (a condição mudou, ex.: bobina energizou, OU
          // a simulação foi desligada e ela caiu no "when" vazio/repouso):
          // recomeça o tempo dela do início — cada animação tem sua própria
          // linha do tempo independente das demais.
          this.logicState.animId = active.id;
          this.logicState.animTime = typeof active.startTime === 'number' ? active.startTime : 0;
        }

        // O tempo da animação ativa avança SEMPRE, ligado ou não — só QUAL
        // animação está ativa depende da simulação (ver ctx.voltage acima).
        // Sem isso, desligar o play no meio de "Energizada" deixava tudo
        // congelado no último quadro dela (parecendo ainda energizado) até
        // ligar de novo, em vez de tocar a animação de "Repouso" na hora.
        const start = typeof active.startTime === 'number' ? active.startTime : 0;
        const end = typeof active.endTime === 'number' ? active.endTime : 1;
        const duration = Math.max(0.0001, end - start);
        const elapsedFromStart = (this.logicState.animTime - start) + dt;
        // Caixinha "Repetir" desta animação (active.loop) — default true.
        // Marcada: ao passar do tempo final, volta para o início (loop
        // contínuo). Desmarcada: para no último quadro, sem voltar
        // sozinha.
        const loop = active.loop !== false;
        const antes = this.logicState.animTime;
        if (loop) {
          const wrapped = ((elapsedFromStart % duration) + duration) % duration;
          this.logicState.animTime = start + wrapped;
        } else {
          this.logicState.animTime = start + Math.min(duration, Math.max(0, elapsedFromStart));
        }
        if (this.logicState.animTime !== antes) engine._animacaoAndou = true; // pede redesenho (ver Engine._simulacaoMudouATela)
      }
    }
  }

  /**
   * Nome automático (ex.: "Relé 2") — usa o número FIXADO na criação desta
   * instância (this._autoNumber, ver nextAutoLabelNumber) sempre que
   * existir. Só recai no cálculo antigo (posição atual entre os do mesmo
   * nome já colocados) para instâncias muito antigas, restauradas de uma
   * sessão salva antes desse número existir — ali sim apagar uma do meio
   * ainda pode "empurrar" as seguintes, mas só até essa sessão ser salva de
   * novo (o novo formato já grava _autoNumber, ver session.js).
   */
  _defaultLabel(engine) {
    if (typeof this._autoNumber === 'number') return `${this.definition.name} ${this._autoNumber}`;
    const sameType = engine.objects.filter(
      (o) => o instanceof CustomComponentObject && o.definition.name === this.definition.name,
    );
    const index = sameType.indexOf(this) + 1;
    return `${this.definition.name} ${index}`;
  }

  /** Nome exibido: o customizado desta instância, se houver, senão o automático. */
  displayLabel(engine) {
    return this.instanceLabel || this._defaultLabel(engine);
  }

  /**
   * Definição a usar para DESENHAR esta instância: a compartilhada
   * (this.definition) direto, exceto para "Texto" (kind "text-label") com
   * algum campo já editado (this.textOverride) — nesse caso, uma cópia com
   * o primeiro texts[0] mesclado com o override, para esta instância
   * aparecer com o texto/tamanho/cor próprios dela, sem alterar o objeto
   * "definition" (compartilhado com qualquer outro "Texto" já colocado e
   * com o botão da barra lateral). Refeita a cada quadro (não guardada em
   * cache): mais simples e barato o bastante para uma peça de texto.
   */
  effectiveDefinition() {
    if (this.definition.kind === 'text-label' && this.textOverride) {
      const baseText = (this.definition.texts && this.definition.texts[0]) || {};
      return {
        ...this.definition,
        texts: [{ ...baseText, ...this.textOverride }],
      };
    }
    if (this.definition.kind === 'arrow-shape' && this.lineOverride) {
      return {
        ...this.definition,
        lines: [effectiveArrowLine(this.definition, this.lineOverride)],
      };
    }
    if (this.definition.kind === 'bezier-line' && this.curveOverride) {
      return {
        ...this.definition,
        curves: [effectiveBezierCurve(this.definition, this.curveOverride)],
      };
    }
    if (this.definition.kind === 'rect-shape' && this.rectOverride) {
      return {
        ...this.definition,
        boxes: [effectiveRectBox(this.definition, this.rectOverride)],
      };
    }
    if (this.definition.kind === 'ellipse-shape' && this.ellipseOverride) {
      return {
        ...this.definition,
        ellipses: [effectiveEllipseShape(this.definition, this.ellipseOverride)],
      };
    }
    if (this.sourceOverride && this.sourceOverride.wave && (this.definition.sources || []).length) { // símbolo "~" ou "+ −" conforme a onda desta fonte
      return { ...this.definition, sources: this.definition.sources.map((s) => ({ ...s, type: this.sourceOverride.wave === 'dc' ? 'dc' : 'ac' })) };
    }
    return this.definition;
  }

  /**
   * true se esta instância está totalmente fora de "rect" (retângulo visível
   * da câmera, em coordenadas do mundo — ver Engine._computeVisibleWorldRect,
   * engine.js) — usado pelo corte por visibilidade (ver
   * appSettings.enableViewportCulling, settings.js) para pular o desenho de
   * componentes fora da tela. Um retângulo aproximado (o maior entre
   * width/height, como um raio) é suficiente para a maioria dos componentes
   * (tamanho de fábrica fixo) — não precisa ser exato pixel a pixel, só
   * evitar desenhar o que claramente não aparece.
   *
   * Exceção: "Seta"/"Linha (curva)"/"Retângulo"/"Elipse" (ver componentBoxes,
   * acima) são REDIMENSIONÁVEIS por instância (arrasto/diálogo) — o tamanho
   * de verdade pode ser BEM maior que "definition.width/height" (o tamanho
   * de FÁBRICA, nunca muda). Usar só o tamanho de fábrica aqui fazia uma
   * dessas formas, ampliada além do tamanho de fábrica, ser cortada MUITO
   * antes de estar totalmente fora da tela — bug relatado pelo usuário:
   * desenhou uma "Linha (curva)" grande, deu zoom (maior que a tela
   * inteira) e, ao mover a câmera em direção a uma ponta, ela sumia de
   * repente mesmo com parte dela ainda visível. Para essas, calcula a caixa
   * delimitadora de VERDADE desta instância (componentBoxes já sabe ler
   * lineOverride/curveOverride/rectOverride/ellipseOverride) e testa uma
   * sobreposição de retângulos de verdade (AABB), não só um raio aproximado
   * — só corta quando o retângulo do componente estiver TOTALMENTE fora do
   * retângulo visível, mesmo que ele seja muito maior que a tela.
   */
  isOutsideViewport(rect) {
    if (SIMPLIFIED_SHAPE_KINDS.has(this.definition.kind) || this.definition.kind === 'text-label') {
      const boxes = componentBoxes(this.definition, this);
      const pad = 20; // folga: espessura do traço/ponta da seta podem passar um pouco da caixa calculada
      // Só é considerado fora da tela se TODAS as caixas desta instância
      // estiverem fora (normalmente só existe uma, mas mantém genérico) —
      // basta UMA delas encostar no retângulo visível para continuar
      // desenhando.
      return boxes.every((b) => {
        const left = this.x + b.x;
        const top = this.y + b.y;
        const right = left + b.width;
        const bottom = top + b.height;
        return right + pad < rect.left || left - pad > rect.right
          || bottom + pad < rect.top || top - pad > rect.bottom;
      });
    }
    const width = this.definition.width || 40;
    const height = this.definition.height || 40;
    const half = Math.max(width, height) / 2 + 30; // folga: rótulo, brilho, curva podem passar um pouco da caixa
    return this.x + half < rect.left || this.x - half > rect.right
      || this.y + half < rect.top || this.y - half > rect.bottom;
  }

  render(ctx, camera, canvas, engine) {
    // Caixa de "Montar componente" (ver composite-component.js): desenho
    // à parte do resto deste método — ver _renderComposite, logo abaixo (só
    // usado quando NÃO estiver no modo simplificado, ou estiver mostrando o
    // conteúdo — ver comentário logo abaixo).
    if (this.definition.kind === 'composite') {
      // "Desenho esquemático para todos os componentes" (ver
      // shouldUseSimplifiedRendering/drawComponentSimplified, acima): até
      // aqui, uma caixa "Montar componente" era a ÚNICA exceção — sempre
      // desenhada em detalhe (contorno + pontinhos de terminal), não importa
      // o zoom nem "Desenho sempre simplificado" ligado (só um comentário
      // "primeira versão" admitindo a lacuna). Corrigido: colapsada (sem
      // "mostrar conteúdo"/Lupa espiando agora) e com o modo simplificado
      // ativo, vira um retângulo só, exatamente como qualquer outro
      // componente — mesmo ganho de desempenho (Path2D batching incluso,
      // via "engine" repassado). Mostrando conteúdo (o próprio PONTO da
      // Lupa/"Mostrar conteúdo" é ver dentro), continua sempre no desenho de
      // verdade — simplificar ali removeria a própria informação que a
      // pessoa pediu pra ver.
      const showingContent = this._compositeShowContent || this._compositePeeking;
      if (!showingContent && shouldUseSimplifiedRendering(camera)) {
        drawComponentSimplified(ctx, camera, this.definition, this.x, this.y, { state: this.logicState, engine });
        if (this.selected) this._renderSelectionHighlight(ctx, camera);
        if (!shouldHideComponentTexts(camera)) {
          drawComponentLabel(ctx, camera, this.definition, this.x, this.y, this.displayLabel(engine));
        }
        return;
      }
      this._renderComposite(ctx, camera, canvas, engine);
      return;
    }

    const definition = this.effectiveDefinition();
    // Modo simplificado (ver shouldUseSimplifiedRendering): também pula o
    // texto de tensão por terminal e o rótulo de nome, mais abaixo — além
    // de mais um pouco de desempenho (menos fillText por componente), texto
    // minúsculo espremido num retângulo genérico só atrapalharia a leitura
    // nesse modo.
    const simplified = shouldUseSimplifiedRendering(camera);
    if (simplified) {
      // "engine" repassado aqui (ver Path2D batching, drawComponentSimplified,
      // acima) — só neste caminho (desenho de verdade, na grade); a prévia
      // fantasma de colocação (sem engine) continua desenhando na hora.
      drawComponentSimplified(ctx, camera, definition, this.x, this.y, { state: this.logicState, engine });
    } else {
      drawComponentShape(ctx, camera, definition, this.x, this.y, { alpha: 1, ghost: false, state: this.logicState, tensoes: engine && engine.simulationActive ? this._netVoltages : null, flutuando: this._netFloating });
    }

    if (!simplified && engine && engine.simulationActive) {
      drawTerminalVoltages(ctx, camera, definition, this.x, this.y, this._netVoltages, this._netFloating);
    }

    if (this.selected) this._renderSelectionHighlight(ctx, camera);

    // "Linha (curva)" (kind "bezier-line") selecionada: mostra as 4 alças de
    // controle arrastáveis por cima (ver renderBezierHandles/
    // hitTestBezierHandle, MoveComponentTool/SelectComponentTool) — é assim
    // que a curvatura é ajustada, sem nenhum campo numérico de ângulo.
    if (this.selected && this.definition.kind === 'bezier-line') {
      // "hoveredIndex" — pedido do usuário: destacar a alça sob o cursor
      // (ver renderBezierHandles/hitTestBezierHandle, acima). Lê a posição
      // do mouse da ferramenta ATIVA (qualquer uma — Selecionar, Mover
      // componente etc. já guardam "this.pointerWorld" a cada
      // onPointerMove); sem ferramenta ativa com essa propriedade, cai em
      // "null" (nenhuma alça destacada, comportamento de antes).
      let hoveredIndex = null;
      if (engine && engine.activeTool && engine.activeTool.pointerWorld) {
        hoveredIndex = hitTestBezierHandle(this, engine.activeTool.pointerWorld.x, engine.activeTool.pointerWorld.y);
      }
      renderBezierHandles(ctx, camera, this, hoveredIndex);
    }

    // "Texto" (kind "text-label") e "Seta" (kind "arrow-shape") não ganham o
    // rótulo automático de nome (ex.: "Texto 1"/"Seta 1") por cima — são
    // anotações puramente visuais, mostrar um rótulo de instância junto
    // seria só poluição visual sem nenhuma utilidade elétrica.
    const isAnnotationKind = this.definition.kind === 'text-label' || this.definition.kind === 'arrow-shape'
      || this.definition.kind === 'bezier-line' || this.definition.kind === 'rect-shape' || this.definition.kind === 'ellipse-shape';
    if (!simplified && engine && !isAnnotationKind && !this.hideLabel && !shouldHideComponentTexts(camera)) {
      drawComponentLabel(ctx, camera, this.definition, this.x, this.y, this.displayLabel(engine));
    }
  }

  _renderSelectionHighlight(ctx, camera) {
    const pad = 4;
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    for (const b of componentBoxes(this.definition, this)) {
      const left = (this.x + b.x - pad) * camera.scale + camera.x;
      const top = (this.y + b.y - pad) * camera.scale + camera.y;
      const w = (b.width + pad * 2) * camera.scale;
      const h = (b.height + pad * 2) * camera.scale;
      ctx.strokeRect(left, top, w, h);
    }
    ctx.restore();
  }

  /**
   * Desenho de uma caixa "Montar componente" (ver composite-component.js) —
   * chamado no lugar do resto de render() quando definition.kind ===
   * 'composite'. Dois modos:
   *   - COLAPSADA (padrão): desenha só a caixa (definition.boxes já dá o
   *     retângulo, via drawComponentShape normal) + um pontinho em cada
   *     terminal exposto.
   *   - MOSTRANDO CONTEÚDO (this._compositeShowContent ligado, ou a
   *     ferramenta Lupa espiando agora — this._compositePeeking): desenha
   *     cada membro/nó/fio interno NA POSIÇÃO REAL deles, só que através de
   *     uma câmera "virtual" que encaixa o retângulo real original
   *     (this._compositeRealRect) dentro do retângulo ATUAL da caixa —
   *     assim, se a escala da caixa for diferente de 1 ("tamanho real"), o
   *     conteúdo aparece redimensionado igual à caixa. Cada objeto interno
   *     desenha A SI MESMO normalmente (nenhuma mudança no render() de
   *     nenhum deles) — só a câmera passada engana a posição/escala.
   */
  _renderComposite(ctx, camera, canvas, engine) {
    const showingContent = this._compositeShowContent || this._compositePeeking;
    const boxX = this.x - this.definition.width / 2;
    const boxY = this.y - this.definition.height / 2;

    if (!showingContent) {
      drawComponentShape(ctx, camera, this.definition, this.x, this.y, { alpha: 1, ghost: false });
      ctx.save();
      ctx.fillStyle = '#4fc3f7';
      for (const t of this.definition.terminals) {
        const sx = (this.x + t.x) * camera.scale + camera.x;
        const sy = (this.y + t.y) * camera.scale + camera.y;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(2, 3 * camera.scale), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      // Título configurável (ver buildCompositeComponent, composite-component.js,
      // e o menu "Título da caixa..." em main.js): pedido do usuário — texto
      // CENTRADO bem no meio do desenho da caixa (não confundir com o rótulo
      // de instância de sempre, desenhado por drawComponentLabel logo no fim
      // desta função, que fica acima/à esquerda ou na posição de nome da
      // definição). Sem título definido (vazio), cai no NOME PADRÃO
      // incremental (displayLabel — o mesmo "Componente agrupado N" usado
      // em qualquer outro lugar que precise identificar esta caixa, ex.:
      // menu de contexto) em vez de não mostrar nada — pedido do usuário:
      // "se o título ainda não foi definido ou está vazio, fica um nome
      // padrão incremental".
      {
        const titleText = this._compositeTitle
          || (typeof this.displayLabel === 'function' ? this.displayLabel(engine) : this.definition.name);
        ctx.save();
        const fontSize = Math.max(6, (this._compositeTitleFontSize || 14) * camera.scale);
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.fillStyle = '#f0f0f0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(titleText, this.x * camera.scale + camera.x, this.y * camera.scale + camera.y);
        ctx.restore();
      }
    } else {
      const real = this._compositeRealRect;
      const scale = this._compositeScale || 1;
      // Câmera virtual: mapeia o mundo real (onde os membros de verdade
      // estão) para dentro do retângulo atual da caixa, e só então aplica a
      // câmera de VERDADE por cima (mesma fórmula de sempre, screen = world
      // * scale + offset, encadeada duas vezes).
      const virtualCamera = {
        scale: scale * camera.scale,
        x: camera.scale * (boxX - real.x * scale) + camera.x,
        y: camera.scale * (boxY - real.y * scale) + camera.y,
      };
      for (const member of this._compositeMembers) member.render(ctx, virtualCamera, canvas, engine);
      for (const node of this._compositeMemberNodes) node.render(ctx, virtualCamera);
      for (const wire of this._compositeInternalWires) wire.render(ctx, virtualCamera, canvas, engine);

      ctx.save();
      ctx.strokeStyle = '#888';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1;
      ctx.strokeRect(
        boxX * camera.scale + camera.x,
        boxY * camera.scale + camera.y,
        this.definition.width * camera.scale,
        this.definition.height * camera.scale,
      );
      ctx.restore();

      // Ligação entre o contato interno DE VERDADE (dentro da caixa, na
      // câmera virtual) e o terminal exposto correspondente no "mundo
      // externo" (o pontinho azul sobre o contorno/posição real da caixa,
      // na câmera de VERDADE) — pedido do usuário: com a Lupa espiando, dava
      // pra ver o conteúdo interno, mas não ficava claro qual contato
      // interno correspondia a qual terminal exposto por fora. Mesma ideia
      // (e cores) de CompositeExposedTerminalMarkers (usado dentro do
      // segundo editor), só que aqui as duas pontas vêm de câmeras
      // DIFERENTES (interna: virtualCamera; externa: camera de verdade).
      const exposed = this._compositeExposedTerminals || [];
      if (exposed.length > 0) {
        ctx.save();
        for (let i = 0; i < exposed.length; i++) {
          const bw = exposed[i];
          const term = this.definition.terminals[i];
          if (!bw || !term) continue;
          let innerWorld = null;
          if (bw.internalKind === 'node' && bw.internalNode) {
            innerWorld = { x: bw.internalNode.x, y: bw.internalNode.y };
          } else if (bw.internalObject) {
            const t = bw.internalObject.definition.terminals.find((tt) => tt.id === bw.internalTerminalId);
            innerWorld = { x: bw.internalObject.x + (t ? t.x : 0), y: bw.internalObject.y + (t ? t.y : 0) };
          }
          if (!innerWorld) continue;
          const innerScreen = {
            x: innerWorld.x * virtualCamera.scale + virtualCamera.x,
            y: innerWorld.y * virtualCamera.scale + virtualCamera.y,
          };
          const outerScreen = {
            x: (this.x + term.x) * camera.scale + camera.x,
            y: (this.y + term.y) * camera.scale + camera.y,
          };
          ctx.strokeStyle = 'rgba(79, 195, 247, 0.7)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(innerScreen.x, innerScreen.y);
          ctx.lineTo(outerScreen.x, outerScreen.y);
          ctx.stroke();

          ctx.setLineDash([]);
          ctx.fillStyle = '#8bc34a';
          ctx.beginPath();
          ctx.arc(innerScreen.x, innerScreen.y, 4, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#4fc3f7';
          ctx.beginPath();
          ctx.arc(outerScreen.x, outerScreen.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    if (this.selected) this._renderSelectionHighlight(ctx, camera);
    if (!shouldHideComponentTexts(camera)) {
      drawComponentLabel(ctx, camera, this.definition, this.x, this.y, this.displayLabel(engine));
    }
  }
}

/**
 * Próximo número livre para o nome automático de um componente com este
 * "name" (ex.: a 4ª instância de "LED" recebe 4) — chamado só na hora de
 * CRIAR uma instância nova (ver CustomComponentObject._autoNumber, que
 * guarda o resultado para sempre a partir daí) e nunca mais depois. Olha o
 * MAIOR número já em uso entre as instâncias desse nome já na grade (em vez
 * de "quantas existem hoje"), assim apagar uma no meio nunca faz um número
 * já usado "voltar a aparecer" nem embaralha as demais.
 */
function nextAutoLabelNumber(engine, name) {
  let max = 0;
  for (const o of engine.objects) {
    if (o instanceof CustomComponentObject && o.definition.name === name && typeof o._autoNumber === 'number') {
      max = Math.max(max, o._autoNumber);
    }
  }
  return max + 1;
}

/**
 * Nome + número da instância (ex.: "Relé 1") do componente colocado na
 * grade. Se a definição tem uma posição de nome customizada (definida no
 * editor de componentes, peça "Nome"), o texto é centrado ali; senão cai no
 * comportamento padrão de sempre (acima e à esquerda do componente).
 */
function drawComponentLabel(ctx, camera, definition, anchorX, anchorY, text) {
  const fontSize = Math.max(9, Math.min(13, 11 * camera.scale));
  ctx.save();
  ctx.font = `${fontSize}px sans-serif`;
  ctx.fillStyle = '#ccc';

  if (definition.namePosition) {
    const worldX = anchorX + definition.namePosition.x;
    const worldY = anchorY + definition.namePosition.y;
    const sx = worldX * camera.scale + camera.x;
    const sy = worldY * camera.scale + camera.y;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, sx, sy);
  } else {
    const worldLeft = anchorX - definition.width / 2;
    const worldTop = anchorY - definition.height / 2;
    const sx = worldLeft * camera.scale + camera.x;
    const sy = worldTop * camera.scale + camera.y;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(text, sx, sy - 4);
  }

  ctx.restore();
}

/** Ferramenta que insere um componente personalizado na grade, no menu lateral. */
class CustomComponentTool extends Tool {
  constructor(definition) {
    super(definition.id, definition.name, buildComponentIconSvg(definition));
    this.definition = definition;
    this.pointerWorld = { x: 0, y: 0 };
    // Rotação (em passos de 90° no sentido horário, 0..3) aplicada à prévia
    // ANTES de inserir o componente na grade — ver onMiddleClick (clique do
    // meio do mouse gira mais um passo) e rotateComponentDefinition
    // (tools.js), que devolve uma cópia da definição já rotacionada. Cada
    // passo é calculado e guardado em cache em _rotatedCache (índice 0..3),
    // recomputado só na primeira vez que aquele ângulo é usado — evita
    // recompilar um eventual script de desenho à mão a cada frame enquanto
    // o ghost acompanha o mouse.
    this.rotationSteps = 0;
    this._rotatedCache = [definition, null, null, null];
  }

  onPointerMove(worldPos) {
    this.pointerWorld = worldPos;
  }

  /**
   * Clique do meio do mouse enquanto esta ferramenta está ativa (ver
   * engine.js, mousedown): gira a prévia mais 90° no sentido horário. O
   * componente entra na grade já com essa rotação na próxima vez que for
   * clicado normalmente (ver onClick) — repetir o gesto acumula mais 90° a
   * cada vez (volta a 0° depois do 4º).
   */
  onMiddleClick() {
    this.rotationSteps = (this.rotationSteps + 1) % 4;
  }

  /** Definição já rotacionada (ver rotateComponentDefinition) para o ângulo ATUAL — calculada uma vez por ângulo, reaproveitada depois. */
  _rotatedDefinition() {
    if (!this._rotatedCache[this.rotationSteps]) {
      this._rotatedCache[this.rotationSteps] = rotateComponentDefinition(this.definition, this.rotationSteps);
    }
    return this._rotatedCache[this.rotationSteps];
  }

  onClick(worldPos, engine) {
    const definition = this._rotatedDefinition();
    const phase = componentGridPhase(definition);
    const anchor = snapToWorldGrid(worldPos, phase.x, phase.y);
    if (componentOverlapsAt(engine, definition, anchor.x, anchor.y)) return; // terminais se sobrepõem: bloqueia
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Componente inserido');
    const obj = new CustomComponentObject(definition, anchor.x, anchor.y, this.rotationSteps, nextAutoLabelNumber(engine, definition.name));
    engine.add(obj);
    applyGateVoltageSyncIfEnabled(engine, obj);
    // Terminal caindo em cima de um fio já existente: pergunta se é para
    // ligar ali (ver maybeConnectTerminalsToWires) — assíncrono, não trava a
    // inserção do componente.
    maybeConnectTerminalsToWires(engine, obj);
  }

  renderGhost(ctx, camera, engine) {
    const definition = this._rotatedDefinition();
    const phase = componentGridPhase(definition);
    const anchor = snapToWorldGrid(this.pointerWorld, phase.x, phase.y);
    const blocked = componentOverlapsAt(engine, definition, anchor.x, anchor.y);
    drawComponentShape(ctx, camera, definition, anchor.x, anchor.y, {
      alpha: 0.45,
      ghost: true,
      blocked,
    });
  }
}

/**
 * Distância mínima (em unidades do MUNDO, não pixels de tela) de arrasto
 * para contar como "desenhando uma reta" — abaixo disso, ArrowDrawTool cai de
 * volta no comportamento de QUALQUER outro componente (clique único =
 * inserir a peça de fábrica no ponto clicado), pra um clique rápido sem
 * querer arrastar nada não criar uma reta de comprimento ~0.
 */
const ARROW_MIN_DRAG_WORLD = 6;

/**
 * Ferramenta da "Seta" (kind "arrow-shape", ver component-toolbar-seta.js) —
 * em vez do clique único de CustomComponentTool (que só posiciona a peça de
 * fábrica, sempre na mesma orientação — só gira em passos de 90°, como
 * qualquer outro componente), esta se comporta como uma ferramenta de
 * DESENHO DE VERDADE: aperta o botão esquerdo (1ª extremidade), arrasta —
 * uma prévia acompanha o ponteiro — e solta (2ª extremidade). A reta/seta
 * colocada na grade nasce com a direção e o comprimento EXATOS do gesto, em
 * QUALQUER ângulo (não só nos 4 passos de 90°): a direção fica guardada
 * direto nos pontos x1/y1/x2/y2 do lineOverride desta instância — relativos
 * ao ANCORA, no meio do segmento arrastado —, em vez de depender de
 * rotationSteps (ver CustomComponentObject.effectiveDefinition/
 * effectiveArrowLine). Estende CustomComponentTool (não Tool direto) só para
 * continuar se comportando como qualquer outro componente perante o resto do
 * app (editável pelo selo da barra lateral, cache de rotação, etc. — ver
 * makeEditableComponentTool/registerComponent, main.js) — os métodos de
 * ponteiro abaixo é que mudam de verdade o gesto de inserir.
 */
class ArrowDrawTool extends CustomComponentTool {
  constructor(definition) {
    super(definition);
    this._dragStart = null; // { x, y }, em coordenadas do MUNDO, só enquanto o botão está apertado
  }

  /** Clique do botão esquerdo: guarda a 1ª extremidade e reivindica o gesto (sem isso, o clique viraria pan da câmera). */
  onPointerDown(worldPos) {
    this._dragStart = { x: worldPos.x, y: worldPos.y };
    return true;
  }

  /** Arrastando: só precisa atualizar this.pointerWorld (já feito por onPointerMove, herdado) — renderGhost usa os dois pontos. */
  onPointerDrag() {}

  /** Soltou o botão: cria a reta/seta com a direção/comprimento do arrasto (ou a peça de fábrica, se foi só um clique). SHIFT = de 15 em 15 graus. */
  onPointerUp(pos, engine) {
    if (!this._dragStart) return;
    const start = this._dragStart;
    this._dragStart = null;

    const worldPos = modifierKeyDown('shift') ? encaixarAngulo(start, pos, 15) : pos;
    const dx = worldPos.x - start.x;
    const dy = worldPos.y - start.y;
    const dragLength = Math.hypot(dx, dy);

    let anchor;
    let lineOverride = null;
    if (dragLength < ARROW_MIN_DRAG_WORLD) {
      // "Clique simples", sem arrastar de verdade: mesmo comportamento de
      // sempre (peça de fábrica, horizontal, centrada no ponto clicado) —
      // igual a colocar qualquer outro componente pela barra lateral.
      const phase = componentGridPhase(this.definition);
      anchor = snapToWorldGrid(start, phase.x, phase.y);
    } else {
      // Ancora no MEIO do segmento arrastado — x1/y1/x2/y2 (relativos a ela)
      // guardam a direção/comprimento exatos do gesto, sem depender de
      // rotationSteps (só 4 direções possíveis) nem de encaixe na grade
      // (encaixar só o meio distorceria as pontas de verdade do arrasto).
      anchor = { x: (start.x + worldPos.x) / 2, y: (start.y + worldPos.y) / 2 };
      const baseLine = effectiveArrowLine(this.definition, null);
      lineOverride = {
        arrowStyle: baseLine.arrowStyle || 'arrow',
        strokeWidth: baseLine.strokeWidth || 2,
        arrowSize: baseLine.arrowSize || 12,
        x1: -dx / 2,
        y1: -dy / 2,
        x2: dx / 2,
        y2: dy / 2,
      };
    }

    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seta inserida');
    const obj = new CustomComponentObject(this.definition, anchor.x, anchor.y, 0, nextAutoLabelNumber(engine, this.definition.name));
    if (lineOverride) obj.lineOverride = lineOverride;
    engine.add(obj);
  }

  /** Enquanto arrastando, a prévia mostra a reta/seta de verdade (direção/comprimento do gesto); senão cai no ghost padrão (ícone seguindo o ponteiro). */
  renderGhost(ctx, camera, engine) {
    if (!this._dragStart) {
      super.renderGhost(ctx, camera, engine);
      return;
    }
    const start = this._dragStart;
    const end = modifierKeyDown('shift') ? encaixarAngulo(start, this.pointerWorld, 15) : this.pointerWorld;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (Math.hypot(dx, dy) < 1) return;

    const anchor = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const baseLine = effectiveArrowLine(this.definition, null);
    const previewDefinition = {
      ...this.definition,
      lines: [{
        ...baseLine, x1: -dx / 2, y1: -dy / 2, x2: dx / 2, y2: dy / 2,
      }],
    };
    drawComponentShape(ctx, camera, previewDefinition, anchor.x, anchor.y, { alpha: 0.6, ghost: true });
  }
}

/**
 * Ferramenta compartilhada do "Retângulo" (kind "rect-shape" — ver
 * component-toolbar-retangulo.js) e da "Elipse" (kind "ellipse-shape" — ver
 * component-toolbar-elipse.js) — mesma ideia de ArrowDrawTool/LineDrawTool
 * acima: aperta o botão esquerdo (1º canto), arrasta, solta (canto oposto).
 * A caixa nasce do TAMANHO exato do arrasto (largura/altura, sempre
 * positivas — ver Math.abs abaixo), ANCORADA NO CENTRO — diferente de
 * Arrow/Line (que guardam duas pontas), aqui só width/height importam,
 * já que um retângulo/elipse não tem "direção" própria para preservar.
 */
class BoxDrawTool extends CustomComponentTool {
  constructor(definition) {
    super(definition);
    this._dragStart = null; // { x, y }, em coordenadas do MUNDO, só enquanto o botão está apertado
  }

  /** true para "Retângulo" (definition.boxes), false para "Elipse" (definition.ellipses). */
  _isRect() {
    return this.definition.kind === 'rect-shape';
  }

  _effective(override) {
    return this._isRect() ? effectiveRectBox(this.definition, override) : effectiveEllipseShape(this.definition, override);
  }

  onPointerDown(worldPos) {
    this._dragStart = { x: worldPos.x, y: worldPos.y };
    return true;
  }

  onPointerDrag() {}

  /** Canto oposto da caixa. SHIFT = quadrado/círculo. */
  _canto(start, p) {
    if (!modifierKeyDown('shift')) return p; const dx = p.x - start.x; const dy = p.y - start.y; const l = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: start.x + (dx < 0 ? -l : l), y: start.y + (dy < 0 ? -l : l) };
  }

  onPointerUp(pos, engine) {
    if (!this._dragStart) return;
    const start = this._dragStart;
    this._dragStart = null;

    const worldPos = this._canto(start, pos);
    const dx = Math.abs(worldPos.x - start.x);
    const dy = Math.abs(worldPos.y - start.y);
    const dragLength = Math.hypot(dx, dy);

    let anchor;
    let override = null;
    if (dragLength < ARROW_MIN_DRAG_WORLD) {
      // "Clique simples", sem arrastar de verdade: peça de fábrica (80x50),
      // centrada no ponto clicado — igual a qualquer outro componente
      // colocado pela barra lateral.
      const phase = componentGridPhase(this.definition);
      anchor = snapToWorldGrid(start, phase.x, phase.y);
    } else {
      anchor = { x: (start.x + worldPos.x) / 2, y: (start.y + worldPos.y) / 2 };
      const base = this._effective(null);
      override = {
        color: base.color,
        strokeWidth: base.strokeWidth,
        filled: !!base.filled,
        fillColor: base.fillColor,
        width: Math.max(4, dx),
        height: Math.max(4, dy),
      };
    }

    const label = this._isRect() ? 'Retângulo inserido' : 'Elipse inserida';
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot(label);
    const obj = new CustomComponentObject(this.definition, anchor.x, anchor.y, 0, nextAutoLabelNumber(engine, this.definition.name));
    if (override) {
      if (this._isRect()) obj.rectOverride = override; else obj.ellipseOverride = override;
    }
    engine.add(obj);
  }

  /** Enquanto arrastando, a prévia mostra a caixa/elipse de verdade (tamanho do gesto); senão cai no ghost padrão (ícone seguindo o ponteiro). */
  renderGhost(ctx, camera, engine) {
    if (!this._dragStart) {
      super.renderGhost(ctx, camera, engine);
      return;
    }
    const start = this._dragStart;
    const end = this._canto(start, this.pointerWorld);
    const dx = Math.abs(end.x - start.x);
    const dy = Math.abs(end.y - start.y);
    if (Math.hypot(dx, dy) < 1) return;

    const anchor = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const base = this._effective(null);
    const width = Math.max(4, dx);
    const height = Math.max(4, dy);
    const shape = { ...base, x: -width / 2, y: -height / 2, width, height };
    const previewDefinition = this._isRect()
      ? { ...this.definition, boxes: [shape] }
      : { ...this.definition, ellipses: [shape] };
    drawComponentShape(ctx, camera, previewDefinition, anchor.x, anchor.y, { alpha: 0.6, ghost: true });
  }
}

/**
 * Ferramenta da "Linha (curva)" (kind "bezier-line" — ver
 * component-toolbar-linha.js) — mesma ideia de ArrowDrawTool acima: aperta o
 * botão esquerdo, arrasta (define as duas EXTREMIDADES, em qualquer ângulo)
 * e solta. Ao nascer, as duas alças de controle ficam em cima da própria
 * reta (a 1/3 e 2/3 do caminho) — ou seja, a linha nasce RETA, sem curvatura
 * nenhuma — e só é curvada DEPOIS, arrastando uma das alças na própria grade
 * (ver hitTestBezierHandle/MoveComponentTool.onPointerDown), exatamente como
 * a ferramenta de curva do Paint.NET: insere a reta primeiro, molda a curva
 * depois.
 */
class LineDrawTool extends CustomComponentTool {
  constructor(definition) {
    super(definition);
    this._dragStart = null; // { x, y }, em coordenadas do MUNDO, só enquanto o botão está apertado
  }

  onPointerDown(worldPos) {
    this._dragStart = { x: worldPos.x, y: worldPos.y };
    return true;
  }

  onPointerDrag() {}

  onPointerUp(pos, engine) {
    if (!this._dragStart) return;
    const start = this._dragStart;
    this._dragStart = null;

    const worldPos = modifierKeyDown('shift') ? encaixarAngulo(start, pos, 15) : pos; // SHIFT = de 15 em 15 graus
    const dx = worldPos.x - start.x;
    const dy = worldPos.y - start.y;
    const dragLength = Math.hypot(dx, dy);

    let anchor;
    let curveOverride = null;
    if (dragLength < ARROW_MIN_DRAG_WORLD) {
      // "Clique simples", sem arrastar de verdade: peça de fábrica, reta
      // horizontal, centrada no ponto clicado — igual a qualquer outro
      // componente colocado pela barra lateral.
      const phase = componentGridPhase(this.definition);
      anchor = snapToWorldGrid(start, phase.x, phase.y);
    } else {
      // Ancora no MEIO do segmento arrastado — mesma ideia de ArrowDrawTool.
      // As duas alças de controle nascem em cima da própria reta (1/3 e 2/3
      // do caminho): a curva de Bézier resultante É a própria reta, até que
      // uma das alças seja arrastada para fora dela.
      anchor = { x: (start.x + worldPos.x) / 2, y: (start.y + worldPos.y) / 2 };
      const baseCurve = effectiveBezierCurve(this.definition, null);
      curveOverride = {
        strokeWidth: baseCurve.strokeWidth || 2,
        color: baseCurve.color || '#ffffff',
        x1: -dx / 2,
        y1: -dy / 2,
        cx1: -dx / 2 + (dx / 3),
        cy1: -dy / 2 + (dy / 3),
        cx2: -dx / 2 + (dx * 2 / 3),
        cy2: -dy / 2 + (dy * 2 / 3),
        x2: dx / 2,
        y2: dy / 2,
      };
    }

    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Linha inserida');
    const obj = new CustomComponentObject(this.definition, anchor.x, anchor.y, 0, nextAutoLabelNumber(engine, this.definition.name));
    if (curveOverride) obj.curveOverride = curveOverride;
    engine.add(obj);

    // Seleciona a linha recém-desenhada E já troca para a ferramenta
    // "Selecionar" — sem isto, a "Linha (curva)" continuava com a FERRAMENTA
    // DE DESENHO ativa depois de soltar o botão (ela é "fixa", igual a
    // qualquer botão da barra lateral — só troca de ferramenta com outro
    // clique no menu), então um clique seguinte em cima da linha recém-
    // criada era interpretado como o INÍCIO DE UMA LINHA NOVA (mesma
    // ferramenta ainda ativa), nunca como "selecionar esta" — e as 4 alças
    // de controle (só desenhadas quando "obj.selected" — ver
    // CustomComponentObject.render/renderBezierHandles) nunca apareciam.
    // Trocar aqui, na hora, deixa a curva pronta para arrastar as alças
    // IMEDIATAMENTE, sem precisar clicar em "Selecionar" à parte — mesmo
    // espírito de uma ferramenta de curva comum (ex.: Paint.NET): desenha,
    // solta, e já pode moldar a curva na hora.
    if (typeof selectComponentTool !== 'undefined' && typeof engine.setActiveTool === 'function') {
      selectComponentTool._setSelectedObject(obj);
      engine.setActiveTool(selectComponentTool);
      if (typeof toolbar !== 'undefined' && typeof toolbar._syncButtons === 'function') toolbar._syncButtons();
    } else {
      // Reserva (não deveria acontecer no app normal): pelo menos marca
      // "selected" no objeto, para as alças aparecerem no próximo desenho,
      // mesmo que a ferramenta ativa não tenha sido trocada.
      obj.selected = true;
    }
  }

  /** Enquanto arrastando, a prévia mostra a reta de verdade (direção/comprimento do gesto); senão cai no ghost padrão (ícone seguindo o ponteiro). */
  renderGhost(ctx, camera, engine) {
    if (!this._dragStart) {
      super.renderGhost(ctx, camera, engine);
      return;
    }
    const start = this._dragStart;
    const end = modifierKeyDown('shift') ? encaixarAngulo(start, this.pointerWorld, 15) : this.pointerWorld;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (Math.hypot(dx, dy) < 1) return;

    const anchor = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const baseCurve = effectiveBezierCurve(this.definition, null);
    const previewDefinition = {
      ...this.definition,
      curves: [{
        ...baseCurve,
        x1: -dx / 2,
        y1: -dy / 2,
        cx1: -dx / 2 + (dx / 3),
        cy1: -dy / 2 + (dy / 3),
        cx2: -dx / 2 + (dx * 2 / 3),
        cy2: -dy / 2 + (dy * 2 / 3),
        x2: dx / 2,
        y2: dy / 2,
      }],
    };
    drawComponentShape(ctx, camera, previewDefinition, anchor.x, anchor.y, { alpha: 0.6, ghost: true });
  }
}

/* ------------------------------------------------------------------------
 * Mover componente: clique e arraste um componente já colocado na grade
 * para reposicioná-lo. Os fios ligados a ele acompanham automaticamente,
 * já que WireObject calcula a posição das pontas a partir do próprio
 * componente (não guarda coordenadas absolutas).
 * ------------------------------------------------------------------------ */

/**
 * Tamanho (px) e ampliação do canvas "de mentira", fora da tela, usado só
 * para o teste de colisão REFINADO (ver componentPreciseHit logo abaixo) —
 * reaproveitado a cada chamada (criado uma vez, ver _preciseHitCanvas) em
 * vez de um <canvas> novo por clique.
 */
const PRECISE_HIT_CANVAS_SIZE = 48;
const PRECISE_HIT_SCALE = 8; // cada unidade do componente vira 8px no canvas de teste — resolução o bastante pra distinguir linhas finas/terminais
const PRECISE_HIT_ALPHA_THRESHOLD = 40; // ~16% opaco — ignora um resíduo bem fraco de anti-aliasing na borda do desenho
// Tolerância (em pixels do canvas de teste, já ampliado por PRECISE_HIT_SCALE)
// ao redor do ponto clicado. Sem isso, o teste olhava só o pixel exatamente
// no centro — funciona bem para áreas preenchidas (corpo de uma Lâmpada, um
// terminal), mas um CONTORNO fino (ex.: os fios de chumbo do Diodo, o
// ziguezague do Resistor, a haste de um relé) é só 1-2px de espessura depois
// de ampliado; exigir acertar aquele pixel exato pedia uma precisão de
// clique maior do que o normal de qualquer editor gráfico. Com a tolerância,
// basta ter "tinta" em algum ponto de um quadrado (2*tolerância+1)px ao redor
// do clique — ainda pequeno o bastante (a poucos pixels de mundo) pra não
// confundir dois componentes vizinhos.
const PRECISE_HIT_TOLERANCE_PX = 3;
let _preciseHitCanvas = null;

/**
 * Caso especial do teste PRECISO (ver componentPreciseHit logo abaixo) para
 * o Diodo (kind "diodo" — ver component-toolbar-diodo.js): o símbolo dele é
 * montado só com RETAS soltas (duas laterais + a base do triângulo, sem
 * nenhuma peça "preenchida" de verdade) — de propósito, é assim que um
 * diodo é desenhado num esquema elétrico de verdade, e ISSO NÃO MUDA aqui.
 * Só que, por causa disso, o teste de pixel de componentPreciseHit só acha
 * "tinta" bem em cima de uma dessas retas finas — clicar no MEIO do
 * triângulo (uma área bem maior, e visualmente reconhecível como parte do
 * diodo) não acharia nada, mesmo sendo claramente "dentro" do símbolo. Esta
 * função testa se (worldX, worldY) cai DENTRO do triângulo (não só em cima
 * do contorno dele), usando as retas "lado1"/"lado2"/"base" da definição
 * (já na orientação/rotação certa desta instância — obj.definition já vem
 * PRÉ-rotacionada, ver rotateComponentDefinition) só para decidir a
 * SELEÇÃO — o desenho de verdade continua vazado (só contorno), sem
 * preenchimento nenhum.
 */
function diodeTrianglePreciseHit(obj, worldX, worldY) {
  const lines = obj.definition.lines || [];
  const lado1 = lines.find((l) => l.id === 'lado1');
  const lado2 = lines.find((l) => l.id === 'lado2');
  const base = lines.find((l) => l.id === 'base');
  if (!lado1 || !lado2 || !base) return false;

  // Vértices do triângulo: as duas pontas da base (onde as laterais
  // encostam nela) + a ponta oposta (onde as duas laterais se encontram).
  const ax = base.x1; const ay = base.y1;
  const bx = base.x2; const by = base.y2;
  const cx = lado1.x2; const cy = lado1.y2;

  const px = worldX - obj.x;
  const py = worldY - obj.y;

  const sign = (x1, y1, x2, y2, x3, y3) => (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
  const d1 = sign(px, py, ax, ay, bx, by);
  const d2 = sign(px, py, bx, by, cx, cy);
  const d3 = sign(px, py, cx, cy, ax, ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/**
 * Teste de colisão REFINADO de um componente: em vez da caixa inteira
 * (retangular — muitas vezes bem maior que o desenho de verdade, ex.: a
 * caixa de uma "Seta" cobre um retângulo ao redor da reta, não só a reta em
 * si), verifica se existe alguma parte REALMENTE DESENHADA (não vazia, "com
 * tinta") bem embaixo do ponto (worldX, worldY) — renderiza o componente (o
 * MESMO drawComponentShape usado na grade de verdade, então funciona também
 * para os feitos só de script, ex.: Lâmpada/LED/Relé2/portas lógicas) num
 * canvas fora da tela, ampliado ao redor desse ponto, e olha o valor do
 * pixel exatamente no centro (alfa acima de PRECISE_HIT_ALPHA_THRESHOLD =
 * "tem tinta aqui"). Só é chamado quando já se sabe que a CAIXA deste
 * componente contém o ponto (ver hitTestPlacedComponent) — não é um teste
 * de colisão de propósito geral. Diodo (ver diodeTrianglePreciseHit acima)
 * conta também como "acertou" quando o ponto cai dentro do triângulo do
 * símbolo, mesmo sem tinta de verdade ali (só contorno).
 */
function componentPreciseHit(obj, worldX, worldY) {
  if (obj.definition.kind === 'diodo' && diodeTrianglePreciseHit(obj, worldX, worldY)) return true;

  if (!_preciseHitCanvas) {
    _preciseHitCanvas = document.createElement('canvas');
    _preciseHitCanvas.width = PRECISE_HIT_CANVAS_SIZE;
    _preciseHitCanvas.height = PRECISE_HIT_CANVAS_SIZE;
  }
  const canvas = _preciseHitCanvas;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Câmera "de mentira" que centraliza exatamente (worldX, worldY) no meio
  // do canvas de teste, ampliada por PRECISE_HIT_SCALE (mesma fórmula de
  // transformação usada por drawComponentShape/drawComponentCustomScript:
  // tela = mundo * escala + deslocamento da câmera).
  const half = PRECISE_HIT_CANVAS_SIZE / 2;
  const camera = {
    scale: PRECISE_HIT_SCALE,
    x: half - worldX * PRECISE_HIT_SCALE,
    y: half - worldY * PRECISE_HIT_SCALE,
  };

  const definition = typeof obj.effectiveDefinition === 'function' ? obj.effectiveDefinition() : obj.definition;
  try {
    drawComponentShape(ctx, camera, definition, obj.x, obj.y, {
      alpha: 1, ghost: false, hideTerminalLabels: true, state: obj.logicState,
    });
  } catch (err) {
    return false; // erro ao desenhar: não conta como "acertou uma parte desenhada"
  }

  // Em vez de olhar só o pixel exatamente no centro, varre um quadrado
  // pequeno ao redor dele (ver PRECISE_HIT_TOLERANCE_PX) e conta como
  // "acertou" se QUALQUER pixel ali dentro tiver tinta — é o que dá folga
  // suficiente para clicar perto (não só EXATAMENTE em cima) de um contorno
  // fino, sem precisar de coordenação de pixel perfeita.
  const t = PRECISE_HIT_TOLERANCE_PX;
  const size = t * 2 + 1;
  const start = half - t;
  const data = ctx.getImageData(start, start, size, size).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] >= PRECISE_HIT_ALPHA_THRESHOLD) return true;
  }
  return false;
}

/**
 * Componente colocado na grade sob (worldX, worldY): testa as caixas da
 * definição (ou a área total, se não houver nenhuma caixa). Percorre de
 * trás pra frente para listar da mais "por cima" (colocada por último) para
 * a mais "por baixo".
 *
 * Quando a caixa de MAIS DE UM componente contém o ponto ao mesmo tempo
 * (dois ou mais sobrepostos ali), a caixa sozinha não basta pra saber qual
 * dos dois o clique "queria" — sempre ganhava o de cima, mesmo clicando bem
 * em cima do desenho do de baixo, numa parte vazia da caixa do de cima.
 * Nesse caso (e SÓ nesse caso — com um único candidato, a caixa já resolve
 * sem ambiguidade nenhuma, sem o custo do teste refinado), refina o teste:
 * verifica, começando pelo mais em cima, qual deles tem uma parte REALMENTE
 * DESENHADA (não vazia — ver componentPreciseHit) bem embaixo do cursor. Se
 * NENHUM candidato tiver "tinta" ali (o clique caiu só na parte vazia da
 * caixa de todos eles — ou seja, "atingiu a grade"), volta ao resultado de
 * sempre (o mais em cima, pela caixa), pra nunca ficar sem selecionar nada.
 */
/**
 * true se "obj" estiver escondido dentro de uma caixa "Montar componente"
 * (ver composite-component.js) COLAPSADA no momento — nesse caso ele não
 * deve nem ser desenhado (já tratado em engine.js/Engine._render) NEM
 * responder a clique/hover na posição real dele (pedido explícito do
 * usuário: "verdadeiramente é como se fosse outro componente ali naquela
 * caixa representativa" — sem isso, o membro escondido continuava
 * clicável no lugar de sempre, competindo com a própria caixa). Enquanto a
 * caixa estiver mostrando o conteúdo (".mostrar conteúdo" ligado, ou a
 * Lupa espiando agora), o hit-test volta a valer normalmente — faz sentido
 * poder clicar no que está sendo mostrado.
 */
function isHiddenByCompositeGroup(obj, engine) {
  // Fio agrupado num "Barramento" (ver bus-component.js): escondido
  // (desenho E hit-test) enquanto agrupado NA GRADE PRINCIPAL — diferente
  // de "Montar componente", um barramento não tem um modo "mostrar
  // conteúdo"/lupa ali; o único jeito de mexer no fio de novo por fora é
  // desmontar o barramento primeiro (ver openBusInfoDialog). Mas DENTRO da
  // própria mini-grade exclusiva do barramento (ver openBusMiniEditorDialog,
  // bus-editor.js, task #312 — engine._isBusSubEditor marcado ali), o
  // hit-test volta a valer normalmente — senão a mini-grade não conseguiria
  // selecionar/mover/excluir nada dentro dela (mesma ideia de
  // "engine._isCompositeSubEditor", logo abaixo, para "Montar componente").
  // EXCEÇÃO: a ligação de VERDADE entre um terminal real e o barramento
  // ("closing wire", ver markBusTapWire/_busTapClosingWire em tools.js e
  // drawBusTaps em bus-component.js) continua contando como visível/
  // selecionável na grade principal — pedido do usuário: precisa dar para
  // selecionar e apagar só esse fio (azul), sem precisar apagar o terminal
  // nem desmontar o barramento inteiro. As demais vias internas do
  // barramento (fios "connector", só nó-a-nó, sem terminal real) continuam
  // escondidas normalmente.
  // Fio coberto por um "Barramento" (task #420, modelo novo — ver
  // bus-component.js): o barramento é literalmente uma CAPA amarela opaca
  // por cima de fios de VERDADE, que continuam na grade, nas posições reais.
  //   - capa FECHADA: o fio continua sendo DESENHADO (a capa fica por cima
  //     dele), mas não responde a clique/hover — pedido do usuário: "de modo
  //     que não seja possível clicar nos fios que estão em baixo dele". Quem
  //     recebe o clique naquela área é a própria capa.
  //   - capa ABERTA (duplo clique nela — ver _openBusOnDoubleClick): o fio
  //     volta a ser um fio comum em todos os sentidos, clicável no lugar de
  //     sempre. É exatamente esse "voltar ao normal" que é todo o propósito
  //     de abrir; não existe mais nenhuma mini-grade/editor à parte.
  if (obj && obj._busGroup) {
    if (obj._busTapClosingWire) return false;
    return !obj._busGroup.opened;
  }
  const group = obj && obj._compositeGroup;
  if (!group) return false;
  // Dentro do PRÓPRIO segundo editor (ver openCompositeSubEditor,
  // composite-component.js — engine._isCompositeSubEditor marcado ali): os
  // membros SEMPRE contam como visíveis/testáveis, senão a própria grade
  // aninhada não conseguiria selecionar/mover/ligar nada dentro dela (o
  // "_compositeGroup" continua marcado o tempo todo agora — nunca mais é
  // limpo/restaurado à mão, eliminando uma classe inteira de bugs de
  // "esqueceu de restaurar ao fechar").
  if (engine && engine._isCompositeSubEditor) return false;
  return !(group._compositeShowContent || group._compositePeeking);
}

/**
 * Enquanto um membro (componente/nó/fio) de uma caixa "Montar componente"
 * está VISÍVEL por estar mostrando conteúdo (ver isHiddenByCompositeGroup,
 * acima), ele é desenhado através de uma câmera "virtual" (ver
 * CustomComponentObject._renderComposite) que mapeia a posição REAL de cada
 * membro para dentro do retângulo ATUAL da caixa — se a caixa tiver sido
 * arrastada para outro lugar (real.x/real.y != caixa.x/caixa.y) e/ou tiver
 * uma escala diferente de 1 (._compositeScale), a posição desenhada na tela
 * NÃO é mais igual à posição "real" (obj.x/obj.y) usada nos testes de
 * clique/hover — todo esse hit-test (hitTestPlacedComponent,
 * findNearestPlacedTerminal, etc., mais abaixo) sempre comparou o cursor
 * direto contra "obj.x/obj.y", como se a caixa nunca tivesse sido movida nem
 * redimensionada (bug relatado pelo usuário: com escala != 1, a área
 * clicável — inclusive o retângulo tracejado do hover — ficava desalinhada
 * do desenho de verdade). Esta função devolve a mesma câmera "virtual" usada
 * no desenho (mesma fórmula de _renderComposite) — para o HIT-TEST,
 * converte-se o cursor para o espaço REAL antes de comparar (ver
 * _worldPosForMemberHitTest, logo abaixo); para o DESENHO do destaque de
 * hover, usa-se ela diretamente no lugar da câmera de verdade (ver
 * HoverHighlighter.render). Sem grupo visível (caso comum, resto da grade),
 * devolve a própria câmera recebida, sem nenhuma transformação — o mesmo
 * comportamento de sempre.
 */
function _effectiveCameraFor(obj, camera, engine) {
  const group = obj && obj._compositeGroup;
  if (!group || (engine && engine._isCompositeSubEditor)) return camera;
  if (!(group._compositeShowContent || group._compositePeeking)) return camera;
  const real = group._compositeRealRect;
  const scale = group._compositeScale || 1;
  if (!real) return camera;
  const boxX = group.x - group.definition.width / 2;
  const boxY = group.y - group.definition.height / 2;
  return {
    scale: scale * camera.scale,
    x: camera.scale * (boxX - real.x * scale) + camera.x,
    y: camera.scale * (boxY - real.y * scale) + camera.y,
  };
}

/**
 * Posição (worldX, worldY — no espaço da câmera de VERDADE) convertida para
 * o espaço REAL de "obj", pronta para comparar contra "obj.x/obj.y" (e
 * qualquer outra coisa em coordenadas reais, como definition.terminals ou
 * o path de um fio) — inverso da câmera virtual de _effectiveCameraFor,
 * acima. Sem grupo visível, devolve (worldX, worldY) sem nenhuma mudança.
 */
function _worldPosForMemberHitTest(obj, worldX, worldY, engine) {
  const group = obj && obj._compositeGroup;
  if (!group || (engine && engine._isCompositeSubEditor)) return { x: worldX, y: worldY };
  if (!(group._compositeShowContent || group._compositePeeking)) return { x: worldX, y: worldY };
  const real = group._compositeRealRect;
  const scale = group._compositeScale || 1;
  if (!real || !scale) return { x: worldX, y: worldY };
  const boxX = group.x - group.definition.width / 2;
  const boxY = group.y - group.definition.height / 2;
  return {
    x: real.x + (worldX - boxX) / scale,
    y: real.y + (worldY - boxY) / scale,
  };
}

function hitTestPlacedComponent(engine, worldX, worldY) {
  const pool = engine.objects;
  const candidates = []; // ordem: do mais em cima para o mais embaixo
  for (let i = pool.length - 1; i >= 0; i--) {
    const obj = pool[i];
    if (!(obj instanceof CustomComponentObject)) continue;
    if (isHiddenByCompositeGroup(obj, engine)) continue;
    // Peça de tamanho fixo claramente longe do cursor: nem monta as caixas dela.
    if (!obj._compositeGroup && !D2_DIRETOS.has(obj.definition.kind)) {
      const alcance = Math.max(obj.definition.width || 40, obj.definition.height || 40) + 60;
      if (Math.abs(worldX - obj.x) > alcance || Math.abs(worldY - obj.y) > alcance) continue;
    }

    // Ver _worldPosForMemberHitTest, acima: sem grupo visível (a imensa
    // maioria dos casos), devolve (worldX, worldY) sem nenhuma mudança —
    // só entra em jogo de verdade para um membro dentro de uma caixa
    // "Montar componente" mostrando conteúdo (Lupa espiando/"Mostrar
    // conteúdo" ligado) com posição/escala diferente da original.
    const testPos = _worldPosForMemberHitTest(obj, worldX, worldY, engine);
    for (const b of componentBoxes(obj.definition, obj)) {
      const left = obj.x + b.x;
      const top = obj.y + b.y;
      if (testPos.x >= left && testPos.x <= left + b.width && testPos.y >= top && testPos.y <= top + b.height) {
        candidates.push(obj);
        break;
      }
    }
  }

  if (candidates.length <= 1) return candidates[0] || null;

  for (const obj of candidates) {
    const testPos = _worldPosForMemberHitTest(obj, worldX, worldY, engine);
    if (componentPreciseHit(obj, testPos.x, testPos.y)) return obj;
  }
  return candidates[0]; // nenhuma "tinta" ali: cai de volta no de sempre (o mais em cima)
}

/**
 * Destaque de "hover" (passar o cursor por cima, SEM clicar) sobre qualquer
 * item da grade — componente, fio ou nó (GridNode). NÃO é um "objeto de
 * cena" normal (não entra em engine.objects) — ver o comentário grande em
 * Engine (engine.js, campo "hoverHighlighter") para o motivo: precisa
 * sempre desenhar por CIMA de tudo, inclusive de componentes colocados
 * depois dele (que sempre entram no FIM do array de objetos), então
 * Engine._render chama update/render nele diretamente, à parte do loop
 * normal de objetos, sempre por último.
 *
 * update(engine) decide, uma vez por quadro, o que está sob o cursor AGORA
 * MESMO usando exatamente a mesma prioridade e as mesmas funções de teste
 * de acerto (hit test) já usadas para CLICAR nesse item (nó > fio >
 * componente — ver SelectComponentTool.onPointerDown, mais abaixo) — então
 * o tracejado desenhado sempre bate com a área exata que um clique ali
 * selecionaria, nunca uma aproximação separada.
 *
 * Escondido enquanto: (a) qualquer botão do mouse estiver pressionado (ver
 * engine._pointerButtonDown, engine.js — "sem clicar", como pedido: girar,
 * arrastar, desenhar não devem mostrar o tracejado de hover por cima); (b)
 * o mouse ainda não se moveu nem uma vez desde o carregamento da página
 * (engine._mouseMoved, marcado no primeiro mousemove real — ver engine.js);
 * (c) uma ferramenta de "desenho com prévia fantasma" está ativa (ex.:
 * colocar componente novo, desenhar fio/forma) — evita destacar o que está
 * embaixo da prévia ao mesmo tempo que ela já aparece ali, visualmente
 * redundante/poluído.
 */
class HoverHighlighter {
  constructor() {
    this._target = null; // { kind: 'component' | 'wire' | 'node', object } | null
    this._patch = null; // { x, y, w, h, imageData } | null — ver applyPatch(), abaixo
    // Posição do cursor no mundo e estado do ALT (task #440/#441): usados
    // pela etiqueta de hover do barramento (qual ramo está sob o cursor) e
    // pelo modo "editar só este ramo". Atualizados em update()/keydown —
    // ver o listener global logo abaixo da classe.
    this._lastHoverWorld = null;
    this._altDown = false;
  }

  /**
   * Compara o alvo ATUAL (this._target) com um candidato novo — mesmo
   * "kind" e mesmo objeto (ou os dois nulos) conta como "não mudou nada".
   * Usado por update(), abaixo, para saber se vale a pena pedir um
   * redesenho (ver Engine.requestRender('hover'), engine.js) — pedido do
   * usuário: "só atualiza se mudar a caixa de contorno atual".
   */
  _sameTarget(a, b) {
    if (a === b) return true;
    if (!a || !b) return false;
    return a.kind === b.kind && a.object === b.object;
  }

  /**
   * Refaz o teste de "o que está sob o cursor agora" (chamado a cada
   * mousemove de verdade — ver _setupInput/mousemove, engine.js — NÃO mais
   * a cada quadro/render: o hit-test em si é só um TESTE, não precisa nem
   * deve forçar um redesenho da grade inteira sozinho). Devolve true só
   * quando o alvo muda de verdade (de um item para outro, ou de/para
   * nenhum) — é esse retorno que decide se vale pedir um redesenho; se o
   * cursor continuar em cima do MESMO item (ou fora de qualquer item, como
   * antes), nada precisa ser redesenhado, mesmo com o mouse se mexendo o
   * tempo todo por cima dele.
   */
  update(engine) {
    const previous = this._target;
    this._target = null;
    // Só escondido enquanto algum botão estiver pressionado (arrastando/
    // girando/desenhando) ou antes do 1º mousemove de verdade da página —
    // fora isso, aparece sempre, não importa a ferramenta ativa (Mão,
    // Selecionar, qualquer uma) nem se ela estiver mostrando uma prévia
    // fantasma própria por cima (ex.: colocar componente novo) — pedido
    // explícito do usuário: o destaque de "isto é clicável" deve valer em
    // qualquer contexto, o ghost por cima não deve escondê-lo.
    if (engine._pointerButtonDown || !engine._mouseMoved) {
      return !this._sameTarget(previous, this._target);
    }

    const world = engine.screenToWorld(engine.mouse.x, engine.mouse.y);
    // Guardado para a etiqueta de hover do barramento (ver renderHighlight,
    // "kind === 'bundle'") — precisa da posição no MUNDO para descobrir qual
    // ramo está sob o cursor.
    this._lastHoverWorld = world;

    const node = findNearestPlacedNode(engine, world.x, world.y);
    if (node) {
      this._target = { kind: 'node', object: node };
      return !this._sameTarget(previous, this._target);
    }

    const wire = findWireAt(engine, world.x, world.y);
    if (wire) {
      this._target = { kind: 'wire', object: wire };
      return !this._sameTarget(previous, this._target);
    }

    // Barramento (ver bus-component.js): mesma prioridade do fio — os fios
    // membros de verdade já ficam escondidos (findWireAt não os acha), então
    // não há conflito; um clique aqui pega o traço grosso do bundle.
    const bundle = typeof findBusBundleAt === 'function' ? findBusBundleAt(engine, world.x, world.y) : null;
    if (bundle) {
      this._target = { kind: 'bundle', object: bundle };
      return !this._sameTarget(previous, this._target);
    }

    const obj = hitTestPlacedComponent(engine, world.x, world.y);
    if (obj) { this._target = { kind: 'component', object: obj }; }
    return !this._sameTarget(previous, this._target);
  }

  /**
   * Retângulo (em pixels de tela, já com folga pro traço tracejado) que o
   * alvo atual ocupa — usado só pelo "buffer secundário do hover" (ver
   * applyPatch, abaixo) pra saber qual recorte pequeno do canvas salvar
   * antes de desenhar o contorno por cima, sem precisar redesenhar a grade
   * inteira. Mesma geometria usada por render(), só devolvendo a CAIXA em
   * vez de desenhar.
   */
  _screenRectFor(target, camera, engine) {
    const { kind, object } = target;
    const effCamera = kind === 'bundle' ? camera : _effectiveCameraFor(object, camera, engine);
    const margin = 6; // folga extra além da própria linha, pra não deixar restos na borda
    if (kind === 'component') {
      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      const pad = 4;
      for (const b of componentBoxes(object.definition, object)) {
        minX = Math.min(minX, object.x + b.x - pad);
        minY = Math.min(minY, object.y + b.y - pad);
        maxX = Math.max(maxX, object.x + b.x + b.width + pad);
        maxY = Math.max(maxY, object.y + b.y + b.height + pad);
      }
      if (!isFinite(minX)) return null;
      const left = minX * effCamera.scale + effCamera.x - margin;
      const top = minY * effCamera.scale + effCamera.y - margin;
      const w = (maxX - minX) * effCamera.scale + margin * 2;
      const h = (maxY - minY) * effCamera.scale + margin * 2;
      return { x: left, y: top, w, h };
    }
    if (kind === 'node') {
      // Com ALT sobre uma emenda de barramento aberto (task #464), o destaque
      // se espalha por todo o caminho elétrico — o recorte do buffer tem que
      // cobrir isso, senão o realce dos outros trechos sai cortado.
      if (typeof window !== 'undefined' && window._busAltDown
          && object._busGroup && object._busGroup.opened
          && typeof busWireAtNode === 'function' && typeof busConnectedGroup === 'function') {
        const porta = busWireAtNode(object);
        const grupo = porta ? busConnectedGroup(object._busGroup, porta) : null;
        const pts = (grupo ? (grupo.wires || []) : []).flatMap((w) => (
          (typeof w.worldPoints === 'function' && w.worldPoints()) || []
        ));
        if (pts.length >= 2) {
          let nx = Infinity; let ny = Infinity; let xx = -Infinity; let xy = -Infinity;
          pts.forEach((p) => {
            nx = Math.min(nx, p.x); ny = Math.min(ny, p.y);
            xx = Math.max(xx, p.x); xy = Math.max(xy, p.y);
          });
          const pad = Math.max(4, 6 * effCamera.scale) / 2 + margin;
          return {
            x: nx * effCamera.scale + effCamera.x - pad,
            y: ny * effCamera.scale + effCamera.y - pad,
            w: (xx - nx) * effCamera.scale + pad * 2,
            h: (xy - ny) * effCamera.scale + pad * 2,
          };
        }
      }
      const sx = object.x * effCamera.scale + effCamera.x;
      const sy = object.y * effCamera.scale + effCamera.y;
      const r = Math.max(3, 5 * effCamera.scale) + 4 + margin;
      return { x: sx - r, y: sy - r, w: r * 2, h: r * 2 };
    }
    if (kind === 'wire' || kind === 'bundle') {
      // "bundle": inclui também os pontos de cada "branch" (derivação — ver
      // task #349, bus-component.js), não só "object.path" — sem isto, a
      // caixa do recorte do "buffer secundário do hover" (getImageData/
      // putImageData, ver applyPatch abaixo) ficava pequena demais para
      // cobrir uma derivação recém-inserida, cortando o contorno tracejado
      // bem no meio dela (bug relatado pelo usuário: "não está destacando a
      // nova parte do barramento inserida").
      let points = kind === 'wire'
        ? object.worldPoints()
        : [...object.path, ...(object.branches || []).flatMap((b) => (b && b.path) || [])];
      // ALT sobre um fio interno de barramento aberto (task #459): o destaque
      // cobre TODO o caminho ligado a ele, então o recorte do buffer também
      // precisa cobrir — senão o realce dos outros trechos fica cortado.
      if (kind === 'wire' && typeof window !== 'undefined' && window._busAltDown
          && object._busGroup && object._busGroup.opened && typeof busConnectedGroup === 'function') {
        const group = busConnectedGroup(object._busGroup, object);
        const all = (group.wires || []).flatMap((w) => (
          (typeof w.worldPoints === 'function' && w.worldPoints()) || []
        ));
        if (all.length >= 2) points = all;
      }
      if (!points || points.length < 2) return null;
      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      for (const p of points) {
        minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
      }
      // Barramento: a espessura de verdade é a da CAPA (nº de fios x
      // espaçamento da grade + margem — ver coverThickness, bus-component.js),
      // NÃO mais o antigo "thickness" fixo de 6px. Sem isto, o retângulo de
      // hover/destaque nascia bem mais estreito que a faixa amarela desenhada
      // (bug relatado pelo usuário: "o hover do barramento ainda está como se
      // fosse menor que a espessura do barramento").
      const busCover = (typeof object.coverThickness === 'function') ? object.coverThickness() : (object.thickness || 6);
      const lw = kind === 'wire' ? Math.max(4, 6 * effCamera.scale) : Math.max(6, busCover * camera.scale) + 4;
      const pad = lw / 2 + margin;
      const left = minX * effCamera.scale + effCamera.x - pad;
      const top = minY * effCamera.scale + effCamera.y - pad;
      const w = (maxX - minX) * effCamera.scale + pad * 2;
      const h = (maxY - minY) * effCamera.scale + pad * 2;
      return { x: left, y: top, w, h };
    }
    return null;
  }

  /**
   * "Buffer secundário do hover" (appSettings.enableHoverLayer, settings.js)
   * — em vez de um segundo canvas empilhado (abordagem anterior, com bugs e
   * custo de memória de vídeo extra, principalmente em celular), a ideia
   * (sugerida pelo usuário) é bem mais simples: salvar (getImageData) só o
   * recorte pequeno do canvas PRINCIPAL onde o contorno vai aparecer, ANTES
   * de desenhar, e devolver esse recorte (putImageData) quando o alvo mudar
   * ou sumir — nunca redesenha a grade inteira (1500 relés) só por causa do
   * hover. Chamado a cada mudança de alvo, e a cada pan/zoom/redimensionar
   * (a câmera se moveu: o recorte salvo ficaria na posição de tela ERRADA
   * se não for refeito).
   */
  applyPatch(engine) {
    const ctx = engine.ctx;
    // Restaura o recorte anterior primeiro (senão o contorno velho fica
    // "vazando" por baixo do novo, ou sobra se o alvo sumiu).
    if (this._patch) {
      try { ctx.putImageData(this._patch.imageData, this._patch.x, this._patch.y); } catch (err) { /* fora da tela: nada a restaurar */ }
      this._patch = null;
    }
    if (!this._target) return;
    const rect = this._screenRectFor(this._target, engine.camera, engine);
    if (!rect) return;
    const x = Math.max(0, Math.floor(rect.x));
    const y = Math.max(0, Math.floor(rect.y));
    const w = Math.min(engine.canvas.width - x, Math.ceil(rect.w));
    const h = Math.min(engine.canvas.height - y, Math.ceil(rect.h));
    if (w <= 0 || h <= 0) return;
    let imageData;
    try { imageData = ctx.getImageData(x, y, w, h); } catch (err) { return; } // canvas "tainted" (raríssimo aqui, sem imagens externas) — desiste, sem quebrar nada
    this._patch = { x, y, w, h, imageData };
    this.render(ctx, engine.camera, engine);
  }

  /**
   * Chamado por Engine._render() (engine.js) toda vez que a grade é
   * redesenhada por qualquer OUTRO motivo (clique, redimensionar, etc.) com
   * o "buffer secundário" ativo — o redesenho completo por baixo já
   * apagou o contorno aplicado antes e invalidou o recorte salvo (os
   * pixels por baixo mudaram de verdade). Descarta o recorte velho (SEM
   * tentar restaurá-lo — colaria pixels errados por cima do que acabou de
   * ser desenhado) e aplica um recorte fresco, se ainda houver um alvo.
   */
  reapplyAfterRender(engine) {
    this._patch = null;
    if (!this._target) return;
    this.applyPatch(engine);
  }

  /**
   * Destaque do CAMINHO ELÉTRICO de um fio interno do barramento enquanto o
   * ALT está segurado e a capa está aberta (tasks #459/#464). Todos os
   * trechos ligados entre si ficam com o MESMO realce branco, com uma
   * bolinha em cada junção. Vale tanto com o cursor sobre um fio quanto
   * sobre uma EMENDA (nó) — alvo de hover diferente, mesmo destaque.
   */
  _renderBusNetHighlight(ctx, eff, camera, wire) {
    if (!wire) return;
    // AVISO DO ATALHO (task #469 — "coloque um title informando que se
    // apertar o ALT seleciona a via inteira, quando o cursor estiver em cima
    // de um fio interno do barramento"). Sem ALT segurado não há destaque
    // nenhum, e a pessoa não teria como descobrir o atalho: aqui aparece só
    // a etiqueta, dizendo de qual via se trata e o que o ALT faz.
    const busDoFio = wire._busGroup;
    const altSegurado = !!(typeof window !== 'undefined' && window._busAltDown);
    if (!altSegurado && busDoFio && busDoFio.opened && this._lastHoverWorld) {
      const nomeVia = (typeof busLaneLabel === 'function') ? busLaneLabel(busDoFio, wire) : null;
      const dica = `${nomeVia || 'Fio do barramento'} · segure ALT para destacar a via inteira`;
      const lx = this._lastHoverWorld.x * camera.scale + camera.x;
      const ly = this._lastHoverWorld.y * camera.scale + camera.y;
      ctx.save();
      ctx.setLineDash([]);
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      const padX = 6;
      const larg = ctx.measureText(dica).width + padX * 2;
      ctx.fillStyle = 'rgba(20, 20, 20, 0.88)';
      ctx.fillRect(lx + 12, ly - 30, larg, 20);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx + 12, ly - 30, larg, 20);
      ctx.fillStyle = '#ddd';
      ctx.fillText(dica, lx + 12 + padX, ly - 14);
      ctx.restore();
    }
    // ALT sobre um fio INTERNO de um barramento ABERTO (task #459): destaca
    // o fio e tudo que está eletricamente ligado a ele — as duas metades
    // partidas por cada emenda, os fios dos pedaços que emendaram nele, e
    // assim por diante. As junções ganham uma bolinha, e a etiqueta diz
    // quantos trechos e quantas emendas formam esse caminho.
    const wireAlt = !!(typeof window !== 'undefined' && window._busAltDown);
    const wireBus = wire._busGroup;
    if (wireAlt && wireBus && wireBus.opened && typeof busConnectedGroup === 'function') {
      const group = busConnectedGroup(wireBus, wire);
      ctx.save();
      ctx.setLineDash([]);
      // TODOS os fios do caminho com o MESMO destaque (task #460 — pedido
      // do usuário: "todos devem ter o mesmo destaque, embranquecido").
      // Branco translúcido, igual para o fio sob o cursor e para os que
      // estão ligados a ele: nenhum é "o principal", todos formam o mesmo
      // caminho elétrico.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = Math.max(3, 5 * eff.scale);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      (group.wires || []).forEach((w) => {
        const pts = (typeof w.worldPoints === 'function' && w.worldPoints()) || null;
        if (!pts || pts.length < 2) return;
        ctx.beginPath();
        pts.forEach((p, i) => {
          const sx = p.x * eff.scale + eff.x;
          const sy = p.y * eff.scale + eff.y;
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
      });
      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      (group.nodes || []).forEach((n) => {
        const sx = n.x * eff.scale + eff.x;
        const sy = n.y * eff.scale + eff.y;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(3, 4 * eff.scale), 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      if (this._lastHoverWorld) {
        const nTrechos = (group.wires || []).length;
        const nEmendas = (group.nodes || []).length;
        // Identifica pela VIA (task #465), não pelo id do WireObject: todos os
        // pedaços destacados aqui são a mesma via. O aviso do ALT+clique vai
        // junto (task #466).
        const via = (typeof busLaneLabel === 'function') ? busLaneLabel(wireBus, wire) : null;
        // Aviso do atalho (task #469): com o ALT já segurado, o que está
        // destacado é a VIA inteira; clicar agora fixa essa seleção.
        const texto = `${via || 'Fio do barramento'} — ${nTrechos} trecho(s)`
          + `${nEmendas ? `, ${nEmendas} emenda(s)` : ''}`
          + ' · ALT+clique seleciona a via inteira';
        const lx = this._lastHoverWorld.x * camera.scale + camera.x;
        const ly = this._lastHoverWorld.y * camera.scale + camera.y;
        ctx.save();
        ctx.setLineDash([]);
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        const padX = 6;
        const w = ctx.measureText(texto).width + padX * 2;
        ctx.fillStyle = 'rgba(20, 20, 20, 0.88)';
        ctx.fillRect(lx + 12, ly - 30, w, 20);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = 1;
        ctx.strokeRect(lx + 12, ly - 30, w, 20);
        ctx.fillStyle = '#eee';
        ctx.fillText(texto, lx + 12 + padX, ly - 14);
        ctx.restore();
      }
    }
  }

  render(ctx, camera, engine) {
    if (!this._target) return;
    const { kind, object } = this._target;

    // Ver _effectiveCameraFor, acima: um membro (componente/nó/fio) dentro
    // de uma caixa "Montar componente" mostrando conteúdo é desenhado de
    // verdade através de uma câmera "virtual" (posição/escala da caixa
    // atual, não a posição real original) — o destaque de hover precisa
    // usar a MESMA câmera, senão o retângulo tracejado aparece desalinhado
    // do desenho de verdade sempre que a caixa tiver escala != 1 (bug
    // relatado pelo usuário) ou tiver sido movida do lugar original. Sem
    // grupo visível (a imensa maioria dos casos — "bundle" nunca tem grupo),
    // devolve a própria "camera" recebida, sem mudança nenhuma.
    const effCamera = kind === 'bundle' ? camera : _effectiveCameraFor(object, camera, engine);

    ctx.save();
    // Um pouco mais sutil (branco translúcido) que a seleção de verdade
    // (branco sólido — ver _renderSelectionHighlight/GridNode/WireObject
    // "selected"): é só um AVISO de "isto é clicável", não a seleção em si.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.setLineDash([5, 3]);

    if (kind === 'component') {
      const pad = 4;
      ctx.lineWidth = 2;
      for (const b of componentBoxes(object.definition, object)) {
        const left = (object.x + b.x - pad) * effCamera.scale + effCamera.x;
        const top = (object.y + b.y - pad) * effCamera.scale + effCamera.y;
        const w = (b.width + pad * 2) * effCamera.scale;
        const h = (b.height + pad * 2) * effCamera.scale;
        ctx.strokeRect(left, top, w, h);
      }
    } else if (kind === 'node') {
      const sx = object.x * effCamera.scale + effCamera.x;
      const sy = object.y * effCamera.scale + effCamera.y;
      const r = Math.max(3, 5 * effCamera.scale) + 4;
      // ALT sobre uma EMENDA do barramento (task #464): o hover dá
      // prioridade ao nó (findNearestPlacedNode roda antes de findWireAt),
      // então parar em cima de uma emenda trocava o alvo e o destaque do
      // caminho elétrico sumia. Entrando pelo fio que termina naquele nó, o
      // destaque é exatamente o mesmo.
      this._renderBusNetHighlight(ctx, effCamera, camera,
        (typeof busWireAtNode === 'function') ? busWireAtNode(object) : null);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (kind === 'wire') {
      // Contorna o traçado inteiro do fio (todos os pontos: extremo inicial
      // -> quebras -> extremo final), igual ao que aparece desenhado de
      // verdade — sem aproximar por uma caixa retangular (o fio pode ter
      // vários segmentos/dobras).
      const points = object.worldPoints();
      if (points && points.length >= 2) {
        ctx.lineWidth = Math.max(4, 6 * effCamera.scale);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        points.forEach((p, i) => {
          const sx = p.x * effCamera.scale + effCamera.x;
          const sy = p.y * effCamera.scale + effCamera.y;
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
      }

      // ALT sobre um fio interno de barramento ABERTO: destaca todo o caminho
      // elétrico ligado a ele (ver _renderBusNetHighlight, abaixo).
      this._renderBusNetHighlight(ctx, effCamera, camera, object);
    } else if (kind === 'bundle') {
      // Contorna o traçado inteiro do barramento (todos os pontos do
      // caminho), um pouco mais grosso que o traço de verdade — mesma ideia
      // do destaque de fio, acima.
      // Espessura da CAPA de verdade (ver comentário equivalente no cálculo
      // do retângulo de hover, acima).
      // PREENCHIDO, não tracejado (task #472): o hover do barramento é uma
      // faixa da largura da capa, e o tracejado só deixava a leitura confusa
      // sobre um traço já grosso. O tracejado continua valendo para
      // componentes/fios comuns.
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      const bundleCover = (typeof object.coverThickness === 'function') ? object.coverThickness() : (object.thickness || 6);
      // Sem estourar as pontas (task #471): "round" projeta meia espessura
      // além do fim do traçado, e o contorno do hover de um pedaço derivado
      // "saltava para fora" do retângulo amarelo — a capa termina reto
      // ("butt"). A folga também caiu de 4 para 2, para o contorno acompanhar
      // a borda de perto em vez de flutuar em volta dela.
      ctx.lineWidth = Math.max(6, bundleCover * camera.scale) + 2;
      ctx.lineCap = 'round';
      // SEGMENTOS INDEPENDENTES + JUNTAS CRUAS (task #485/#38 — usuário: "o
      // hover deve coincidir com o retângulo amarelo e com o círculo também,
      // atualmente o hover aparece deslocado"). A capa de verdade não é mais
      // UM traço contínuo com bissetriz (_busOffsetPolyline) — cada segmento
      // é independente, deslocado pela normal PRÓPRIA só nas duas pontas de
      // verdade, e cru (sem deslocamento) em cada junta interior (ver
      // _busSegmentAxisPairs/_renderCover, bus-component.js). Este contorno
      // de hover, que ainda desenhava UM traço só por cima do eixo com
      // bissetriz, ficava desalinhado bem nas juntas — exatamente onde a
      // capa de verdade mudou. Repetindo aqui o mesmo desenho por segmentos
      // (com "lineCap: round" preenchendo o canto, já que as pontas dos
      // segmentos vizinhos agora coincidem exatamente no vértice cru), o
      // contorno volta a cair em cima do retângulo amarelo e do círculo.
      const bundleSpan = (typeof object.coverSpan === 'function') ? object.coverSpan() : null;
      // "weldOffset" opcional (task #488 — usuário: "falta alinhar o hover
      // com a capa amarela"): sobrescreve a ponta INICIAL do primeiro
      // segmento, para o caso de um ramo soldado — ver comentário completo
      // no laço de "branches" logo abaixo.
      const strokeSegmentsIndependent = (rawPath, offsetAmt, weldOffset) => {
        if (!rawPath || rawPath.length < 2 || typeof _busSegmentAxisPairs !== 'function') return;
        const segs = _busSegmentAxisPairs(rawPath, offsetAmt || 0);
        if (weldOffset && segs[0]) {
          segs[0] = {
            a: { x: rawPath[0].x + weldOffset.x, y: rawPath[0].y + weldOffset.y },
            b: segs[0].b,
          };
        }
        segs.forEach(({ a, b }) => {
          ctx.beginPath();
          ctx.moveTo(a.x * camera.scale + camera.x, a.y * camera.scale + camera.y);
          ctx.lineTo(b.x * camera.scale + camera.x, b.y * camera.scale + camera.y);
          ctx.stroke();
        });
      };
      strokeSegmentsIndependent(object.path, bundleSpan && bundleSpan.center);
      // "Branches" (derivações — task #349): também precisam do contorno de
      // hover, senão uma parte recém-inserida do barramento (uma derivação a
      // partir do traço principal) ficava sem nenhum destaque ao passar o
      // mouse por cima dela (bug relatado pelo usuário) — mesmo traçado
      // usado por BusBundleObject.render, bus-component.js.
      (object.branches || []).forEach((branch) => {
        if (!branch || !branch.path || branch.path.length < 2) return;
        const branchSpan = (typeof object.coverSpan === 'function') ? object.coverSpan(branch.id) : null;
        // MESMA UNIÃO NUM "T" QUE render() DESENHA (task #488 — usuário:
        // "falta alinhar o hover com a capa amarela"). render() (ver laço de
        // "branches" em BusBundleObject.render, bus-component.js) sobrescreve
        // a ponta inicial de um ramo soldado com o MESMO deslocamento que o
        // pedaço-pai usa naquele vértice — sem isso, aquele ponto nasce com a
        // normal PRÓPRIA do ramo (perpendicular a ELE, não ao pai), e o
        // contorno de hover desalinhava do retângulo/círculo reais bem na
        // solda, mesmo já acompanhando o resto do ramo corretamente. Busca
        // pelo PONTO na topologia atual (_busFindWeldParent — task #486),
        // não por referência de array antiga, pelo mesmo motivo de render().
        let weldOffset = null;
        if (branch._weldParentPoint && typeof _busFindWeldParent === 'function' && typeof _busJointOffsets === 'function') {
          const found = _busFindWeldParent(object, branch._weldParentPoint);
          if (found) {
            const parentSpan = (typeof object.coverSpan === 'function') ? object.coverSpan(found.branchId) : null;
            const parentOffsets = _busJointOffsets(found.path, (parentSpan && parentSpan.center) || 0);
            weldOffset = parentOffsets[found.index];
          }
        }
        strokeSegmentsIndependent(branch.path, branchSpan && branchSpan.center, weldOffset);
      });

      // Etiqueta de hover (task #441 — pedido do usuário: "essa informação
      // deve aparecer no hover"): diz de qual barramento se trata e, quando o
      // cursor está sobre um RAMO, qual ramo é e quantos fios ele tem. Também
      // lembra o atalho: segurar ALT edita só o ramo sob o cursor, em vez do
      // barramento inteiro. É o hover que identifica o ramo — a emenda em si
      // não desenha nenhuma "bolinha" no ponto de junção (pedido explícito).
      // ALT segurado (task #447 — "quando o ALT for pressionado um hover
      // especial acontece, para que haja o destaque daquele ramo"): o trecho
      // sob o cursor (ramo, ou o tronco) ganha um realce próprio, bem mais
      // forte, deixando claro o que será editado.
      const altNow = !!(typeof window !== 'undefined' && window._busAltDown);
      if (altNow && this._lastHoverWorld && typeof busBranchAt === 'function') {
        const hitBranch = busBranchAt(object, this._lastHoverWorld.x, this._lastHoverWorld.y);
        // No EIXO da capa (task #468): o realce seguia o traçado cru e saía
        // deslocado do retângulo amarelo daquele pedaço.
        const spanAlt = (typeof object.coverSpan === 'function') ? object.coverSpan() : null;
        const target = hitBranch
          ? hitBranch.branch.path // pedaço derivado: o traçado já é o eixo
          : ((spanAlt && spanAlt.center && typeof _busOffsetPolyline === 'function')
            ? _busOffsetPolyline(object.path, spanAlt.center) : object.path);
        if (target && target.length >= 2) {
          ctx.save();
          ctx.setLineDash([]);
          // Realce com a MESMA espessura da capa (task #456). Antes era uma
          // linha fina (35% da espessura) e opaca por cima do amarelo, que
          // não se lia como "este pedaço está destacado" — parecia um traço
          // solto no meio do barramento (relato do usuário: "apareceu um
          // destaque com o mesmo traçado do barramento em azul claro e com
          // espessura menor, não sei o que é isso"). Agora cobre o pedaço
          // inteiro, translúcido, como um marca-texto.
          ctx.strokeStyle = 'rgba(79, 195, 247, 0.45)';
          ctx.lineWidth = Math.max(3, object.coverThickness() * camera.scale);
          ctx.lineCap = 'butt';
          ctx.lineJoin = 'miter';
          ctx.beginPath();
          target.forEach((p, i) => {
            const sx = p.x * camera.scale + camera.x;
            const sy = p.y * camera.scale + camera.y;
            if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
          });
          ctx.stroke();
          ctx.restore();
        }
      }

      // Círculo de EXTREMIDADE (task #454): quando o cursor entra na ponta de
      // qualquer pedaço, a região que conta como "ponta" aparece desenhada —
      // um círculo de diâmetro igual à espessura da capa. Clicar ali
      // CONTINUA aquele pedaço (os fios ganham só uma quebra, sem terminais
      // novos); com ALT, emenda ali como em qualquer outro ponto.
      if (this._lastHoverWorld && typeof findBusEndpointAt === 'function') {
        const endHit = findBusEndpointAt(object, this._lastHoverWorld.x, this._lastHoverWorld.y);
        if (endHit) {
          const cx = endHit.point.x * camera.scale + camera.x;
          const cy = endHit.point.y * camera.scale + camera.y;
          const r = Math.max(6, endHit.radius * camera.scale);
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fillStyle = altNow ? 'rgba(255, 138, 101, 0.20)' : 'rgba(129, 212, 250, 0.22)';
          ctx.fill();
          ctx.setLineDash([4, 3]);
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = altNow ? 'rgba(255, 138, 101, 0.95)' : 'rgba(129, 212, 250, 0.95)';
          ctx.stroke();
          ctx.restore();
        }
      }

      // "altNow" (e não "this._altDown"): o estado do ALT é global e muda
      // fora deste objeto, então lê-lo direto na hora de desenhar é o que
      // garante que o texto acompanhe cada pressionar/soltar — task #448
      // (usuário: "ao pressionar e soltar mais de uma vez, o texto não é
      // atualizado de acordo com o estado do ALT"). A cópia local ficava
      // desatualizada sempre que o hover não era recalculado no meio.
      const hoverInfo = (typeof busHoverDescription === 'function')
        ? busHoverDescription(object, this._lastHoverWorld, altNow) : null;
      if (hoverInfo && this._lastHoverWorld) {
        const lx = this._lastHoverWorld.x * camera.scale + camera.x;
        const ly = this._lastHoverWorld.y * camera.scale + camera.y;
        ctx.save();
        ctx.setLineDash([]);
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        const padX = 6;
        const w = ctx.measureText(hoverInfo).width + padX * 2;
        ctx.fillStyle = 'rgba(20, 20, 20, 0.88)';
        ctx.fillRect(lx + 12, ly - 30, w, 20);
        ctx.strokeStyle = 'rgba(255, 183, 77, 0.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(lx + 12, ly - 30, w, 20);
        ctx.fillStyle = '#eee';
        ctx.fillText(hoverInfo, lx + 12 + padX, ly - 14);
        ctx.restore();
      }
    }

    ctx.restore();
  }
}

/**
 * Abre um diálogo para editar dados só desta instância do componente (não o
 * modelo/definição, compartilhado com as outras instâncias do mesmo
 * componente — isso se edita pelo selo de edição na barra lateral). Usado
 * tanto pela ferramenta "Mover componente" quanto pela "Selecionar": um
 * duplo-clique em qualquer uma delas abre o mesmo diálogo. Por enquanto só o
 * nome; a ideia é dar espaço para outros campos aqui depois (ex.: uma tensão
 * de trabalho específica desta instância).
 */
/**
 * Nota "ideal/não-ideal": explica em uma frase curta qual simplificação (ou
 * falta dela) este simulador assume para o "kind" do componente, para que a
 * pessoa saiba o que NÃO está sendo modelado (ex.: um diodo aqui não tem
 * resistência em condução nem corrente de fuga reversa; uma chave troca de
 * estado instantaneamente, sem bouncing; já um relé, ao contrário, tem um
 * tempo real de transição — incluindo o instante sem tocar nenhum dos dois
 * contatos — que é justamente o oposto de "ideal"). Usada como campo
 * "static" (somente leitura) no topo da caixa de diálogo, logo abaixo do
 * nome. Retorna null para "kind"s sem nenhuma nota relevante (ex.: Terminal,
 * Texto, Seta).
 */
function idealNessNoteForKind(kind, hasSource) {
  switch (kind) {
    case 'diodo':
      return 'Modelo simplificado (quase ideal): queda de tensão fixa em condução (não varia com a corrente) e sem corrente de fuga no sentido reverso.';
    case 'switch':
      return 'Modelo ideal: troca de estado instantânea entre aberto/fechado, sem bouncing (trepidação do contato) nem resistência de contato.';
    case 'relay':
      return 'Modelo NÃO ideal: a haste leva um tempo real (ver "Tempo de ativação") para ir de um contato a outro, passando por um instante sem tocar nenhum dos dois (break-before-make) — mais próximo de um relé real do que de um contato ideal.';
    case 'and':
    case 'or':
    case 'not':
      return 'Modelo ideal: a porta não puxa corrente das entradas para funcionar (impedância de entrada infinita) e a saída se comporta como uma fonte de tensão perfeita, sem resistência interna.';
    case 'resistor':
      return 'Modelo ideal: segue a lei de Ohm de forma exata, sem tolerância, sem variação por temperatura e sem indutância/capacitância parasita.';
    case 'lamp':
      return 'Modelo simplificado: acende/apaga conforme a tensão de trabalho configurada, sem curva de resistência realista (resistência a frio x aceso) nem tempo de aquecimento do filamento.';
    case 'led':
      return 'Modelo simplificado (quase ideal): comporta-se como um diodo com queda de tensão fixa (tensão de trabalho), sem curva de corrente real nem limite de corrente máxima simulado.';
    case 'vcc':
      return 'Modelo ideal: fonte de tensão fixa, sem resistência interna e com capacidade de corrente ilimitada.';
    default:
      if (hasSource) {
        return 'Modelo ideal: fonte de tensão sem resistência interna (não cai tensão com o aumento da corrente).';
      }
      return null;
  }
}

/**
 * Caixa de informações de uma peça da grade (duplo clique): nome, medidas do
 * momento e os valores elétricos DELA (ver CAMPOS_DA_INSTANCIA). Só o Vcc é
 * diferente: é um só no projeto inteiro. Os valores aceitam prefixo ("4k7",
 * "100u"), um campo apagado volta a seguir o modelo e só é gravado o que mudou.
 */
async function openComponentInstanceDialog(obj, engine) {
  const def = obj.definition; const { kind } = def;
  if (kind === 'composite') { if (typeof openCompositeSubEditor === 'function') openCompositeSubEditor(obj, engine); return; } // caixa montada: abre o conteúdo
  if (kind === 'busbar' && typeof barAbrirEdicao === 'function' && barAbrirEdicao(engine, obj)) return; // barramento: ferramenta própria, no modo Editar

  const fields = []; const gravar = [];
  const nota = (label, value) => fields.push({ type: 'static', label, value });
  // Um campo do formulário. "ao(valor)" só é chamado se a pessoa mudou o campo. Devolve a chave dele.
  const campo = (f, ao) => {
    f.key = `c${fields.length}`; fields.push(f); const antes = f.type === 'checkbox' ? !!f.value : f.value;
    if (ao) gravar.push((r) => (r[f.key] === antes ? null : () => ao(r[f.key])));
    return f.key;
  };
  // Itens no formato de valoresEletricos (interacao.js).
  const valores = (itens, ler, ao) => { const c = camposDosValores(itens, ler, true); fields.push(...c.fields); gravar.push((r) => { const m = c.mudou(r); return m.length ? () => m.forEach(([item, v]) => ao(item, v)) : null; }); };

  campo({ type: 'text', label: 'Nome', value: obj.displayLabel(engine) }, (t) => { obj.instanceLabel = t.trim() || null; });
  campo({ type: 'checkbox', label: 'Mostrar o nome na grade', value: !obj.hideLabel }, (v) => { obj.hideLabel = !v; });
  const agora = lerComponente(obj, engine).map((x) => x.texto).join(' · ');
  if (agora) nota(engine.simulationActive ? 'Agora' : 'Agora (simulação parada)', agora);
  nota('O que esta janela muda', kind === 'vcc' || kind === 'gnd' ? `Todos os símbolos de ${def.name} do projeto: eles são um ponto só do circuito.` : 'Só esta peça. As outras iguais e o modelo ficam como estão; um campo apagado volta ao valor do modelo.');

  if (kind === 'switch' && !(def.momentaryMs > 0)) {
    campo({ type: 'select', label: 'Estado da chave', value: obj.logicState && obj.logicState.on ? 'fechada' : 'aberta', options: [{ value: 'aberta', label: 'Aberta' }, { value: 'fechada', label: 'Fechada' }] }, (v) => { obj.logicState = obj.logicState || {}; obj.logicState.on = v === 'fechada'; });
  } else if (kind === 'seletor') {
    const n = def.positions || 16;
    campo({ type: 'select', label: 'Valor', value: String((obj.logicState && obj.logicState.valor) || 0), options: Array.from({ length: n }, (_, v) => ({ value: String(v), label: v > 9 && n <= 16 ? `${v.toString(16).toUpperCase()} (${v})` : String(v) })) }, (v) => { obj.logicState = obj.logicState || {}; obj.logicState.valor = Number(v); });
  } else if (kind === 'vcc') {
    valores([{ label: 'Tensão (V)', ok: Number.isFinite }], () => (typeof def.workingVoltage === 'number' ? def.workingVoltage : 5), (_, v) => mudarModelo(engine, (d) => d.kind === 'vcc', (d) => { d.workingVoltage = v === null ? 5 : v; }));
  }
  valores(valoresEletricos(def), (item) => item.ler(obj), (item, v) => item.gravar(obj, v));
  if (kind === 'relay') campo({ type: 'checkbox', label: 'Começa armado ao ligar a simulação', value: !!(obj.relayOverride && obj.relayOverride.startOn) }, (v) => { obj.relayOverride = { ...(obj.relayOverride || {}), startOn: v }; });

  // Porta lógica: a tensão do nível alto, desta ou de todas (engine.gateVoltageSync faz as próximas nascerem iguais).
  const ehPorta = (o) => o instanceof CustomComponentObject && ['and', 'or', 'not'].includes(o.definition.kind) && (o.definition.gates || []).length > 0;
  if (ehPorta(obj)) {
    const sinc = engine.gateVoltageSync || {}; const modo = (obj.gateVoltageMode && obj.gateVoltageMode[0]) || 'fixed'; const volts = escreverMedida(effectiveGateHighVoltage(obj, 0, def.workingVoltage));
    const kModo = campo({ type: 'select', label: 'Tensão de saída (nível alto)', value: modo, options: [{ value: 'fixed', label: 'Valor próprio' }, { value: 'vcc', label: 'Seguir o Vcc do circuito' }] });
    const kVolts = campo({ type: 'text', label: 'Valor próprio (V)', value: volts, disabledWhen: { key: kModo, equals: 'vcc' }, valida: (t) => (!t.trim() || lerMedida(t) > 0 ? null : 'Precisa ser maior que zero.') });
    const kTodas = campo({ type: 'checkbox', label: 'Aplicar a todas as portas lógicas da grade, e às próximas', value: !!sinc.enabled });
    gravar.push((r) => (r[kModo] === modo && r[kVolts] === volts && r[kTodas] === !!sinc.enabled ? null : () => {
      const v = r[kVolts].trim() ? lerMedida(r[kVolts]) : null; sinc.enabled = r[kTodas];
      if (sinc.enabled) { sinc.mode = r[kModo]; if (v !== null) sinc.voltage = v; }
      for (const o of sinc.enabled ? engine.objects.filter(ehPorta) : [obj]) { o.gateVoltageMode = Object.assign([], o.gateVoltageMode, [r[kModo]]); o.gateVoltageOverride = Object.assign([], o.gateVoltageOverride, [v]); }
    }));
  }

  const ideal = idealNessNoteForKind(kind, (def.sources || []).length > 0); if (ideal) nota('Modelo simulado', ideal);

  const r = await showFormDialog({ title: `Editar "${def.name}"`, preview: renderComponentPreviewCanvas(def, 64), fields, confirmLabel: 'Salvar' });
  const mudancas = r && engine.objects.includes(obj) ? gravar.map((f) => f(r)).filter(Boolean) : [];
  if (!mudancas.length) return;
  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot(`"${obj.displayLabel(engine)}" editado`);
  mudancas.forEach((f) => f());
  engine._simDirty = true; if (typeof engine.requestRender === 'function') engine.requestRender();
}

/**
 * Diálogo de edição de um componente "Texto" (kind "text-label") já
 * colocado na grade — aberto por duplo-clique nele, em vez do diálogo
 * genérico de openComponentInstanceDialog (que só edita o "nome" da
 * instância, sem sentido aqui). Edita texto/tamanho/cor/negrito/itálico/
 * alinhamento — tudo salvo em obj.textOverride (ver CustomComponentObject),
 * ou seja, só afeta ESTA instância, nunca o modelo "Texto" da barra lateral
 * nem qualquer outra já colocada.
 */
async function openTextComponentDialog(obj, engine) {
  const base = (obj.definition.texts && obj.definition.texts[0]) || {};
  const current = { ...base, ...(obj.textOverride || {}) };

  const result = await showFormDialog({
    title: 'Editar texto',
    fields: [
      // Rótulo automático desta instância (ex.: "Texto 3" — ver
      // _defaultLabel/displayLabel) — só para referenciá-la depois (ex.:
      // numa conversa sobre o projeto); não aparece mais desenhado por cima
      // dela na grade (ver render, mais acima), então é mostrado aqui.
      { key: '_label', label: 'Instância', type: 'static', value: obj.displayLabel(engine) },
      { key: 'text', label: 'Texto', type: 'text', value: current.text || '' },
      { key: 'fontSize', label: 'Tamanho', type: 'number', step: '1', value: current.fontSize || 16 },
      { key: 'color', label: 'Cor', type: 'color', value: current.color || '#ffffff' },
      {
        key: 'bold',
        label: 'Negrito',
        type: 'select',
        value: current.bold ? 'yes' : 'no',
        options: [
          { value: 'no', label: 'Não' },
          { value: 'yes', label: 'Sim' },
        ],
      },
      {
        key: 'italic',
        label: 'Itálico',
        type: 'select',
        value: current.italic ? 'yes' : 'no',
        options: [
          { value: 'no', label: 'Não' },
          { value: 'yes', label: 'Sim' },
        ],
      },
      {
        key: 'align',
        label: 'Alinhamento',
        type: 'select',
        value: current.align || 'center',
        options: [
          { value: 'left', label: 'Esquerda' },
          { value: 'center', label: 'Centro' },
          { value: 'right', label: 'Direita' },
        ],
      },
    ],
    confirmLabel: 'Salvar',
  });
  if (!result) return;
  _comecarEdicao(obj, engine);

  obj.textOverride = {
    text: result.text || '',
    fontSize: Number.isNaN(result.fontSize) || result.fontSize <= 0 ? (current.fontSize || 16) : result.fontSize,
    color: result.color || '#ffffff',
    bold: result.bold === 'yes',
    italic: result.italic === 'yes',
    align: result.align || 'center',
  };
}

/**
 * Diálogo de edição de uma "Seta" (kind "arrow-shape") já colocada na grade —
 * aberto por duplo-clique nela, igual a openTextComponentDialog acima, só
 * que para reta/seta em vez de texto: nome da instância (igual a qualquer
 * outro componente — ver "name" abaixo; antes esta instância ficava sem essa
 * edição, já que este diálogo substitui inteiramente o genérico
 * openComponentInstanceDialog, que é quem normalmente tem esse campo), tipo
 * (reta simples ou com ponta de seta), cor, espessura da linha, tamanho da
 * ponta (só importa quando o tipo é "Seta" — desabilitado quando é "Reta",
 * ver disabledWhen) e comprimento total. O ÂNGULO da reta/seta (definido ao
 * desenhá-la — ver ArrowDrawTool — ou 0°/horizontal, se colocada com um
 * clique simples) não tem campo próprio aqui, mas é PRESERVADO: mudar só o
 * comprimento aqui recalcula as duas pontas na MESMA direção de antes, nunca
 * "achatando" a reta de volta pra horizontal. Tudo salvo em obj.lineOverride
 * — só afeta ESTA instância.
 */
async function openArrowComponentDialog(obj, engine) {
  const current = effectiveArrowLine(obj.definition, obj.lineOverride);
  const currentLength = Math.hypot(current.x2 - current.x1, current.y2 - current.y1) || 80;
  const currentAngle = Math.atan2(current.y2 - current.y1, current.x2 - current.x1);

  const result = await showFormDialog({
    title: 'Editar seta',
    fields: [
      { key: 'name', label: 'Nome', type: 'text', value: obj.displayLabel(engine) },
      {
        key: 'arrowStyle',
        label: 'Tipo',
        type: 'select',
        value: current.arrowStyle || 'arrow',
        options: [
          { value: 'line', label: 'Reta' },
          { value: 'arrow', label: 'Seta' },
        ],
      },
      { key: 'length', label: 'Comprimento (px)', type: 'number', step: '1', value: Math.round(currentLength) },
      { key: 'color', label: 'Cor', type: 'color', value: current.color || '#ffffff' },
      { key: 'strokeWidth', label: 'Espessura (px)', type: 'number', step: '0.5', value: current.strokeWidth || 2 },
      {
        key: 'arrowSize',
        label: 'Tamanho da ponta (px)',
        type: 'number',
        step: '1',
        value: current.arrowSize || 12,
        disabledWhen: { key: 'arrowStyle', equals: 'line' },
      },
    ],
    confirmLabel: 'Salvar',
  });
  if (!result) return;

  _comecarEdicao(obj, engine, result.name);

  const length = Number.isNaN(result.length) || result.length <= 0 ? currentLength : result.length;
  const half = length / 2;
  obj.lineOverride = {
    arrowStyle: result.arrowStyle === 'line' ? 'line' : 'arrow',
    color: result.color || current.color || '#ffffff',
    strokeWidth: Number.isNaN(result.strokeWidth) || result.strokeWidth <= 0 ? (current.strokeWidth || 2) : result.strokeWidth,
    arrowSize: Number.isNaN(result.arrowSize) || result.arrowSize <= 0 ? (current.arrowSize || 12) : result.arrowSize,
    // Recalculadas na MESMA direção de antes (currentAngle) — só o
    // comprimento muda, o ângulo (do arrasto original, ou 0° de fábrica)
    // nunca é alterado por este diálogo.
    x1: -Math.cos(currentAngle) * half,
    y1: -Math.sin(currentAngle) * half,
    x2: Math.cos(currentAngle) * half,
    y2: Math.sin(currentAngle) * half,
  };
}

/**
 * Diálogo de edição de uma "Linha (curva)" (kind "bezier-line") já colocada
 * na grade — aberto por duplo-clique nela, mesmo espírito de
 * openArrowComponentDialog acima, só que a FORMA da curva (os 4 pontos de
 * controle) NÃO tem campo numérico aqui: ela se edita arrastando as 4
 * alças direto na grade (ver hitTestBezierHandle/renderBezierHandles,
 * MoveComponentTool/SelectComponentTool) — muito mais natural para uma
 * curva do que digitar 8 coordenadas. Este diálogo cuida só do que sobra:
 * nome da instância, cor, espessura, e um checkbox "Redefinir para reta"
 * para desfazer qualquer curvatura já aplicada (junta as duas alças de volta
 * em cima da própria reta entre as extremidades ATUAIS, sem mexer nelas).
 */
async function openLineComponentDialog(obj, engine) {
  const current = effectiveBezierCurve(obj.definition, obj.curveOverride);

  const result = await showFormDialog({
    title: 'Editar linha',
    fields: [
      { key: 'name', label: 'Nome', type: 'text', value: obj.displayLabel(engine) },
      { key: 'color', label: 'Cor', type: 'color', value: current.color || '#ffffff' },
      { key: 'strokeWidth', label: 'Espessura (px)', type: 'number', step: '0.5', value: current.strokeWidth || 2 },
      {
        key: 'straighten',
        label: 'Redefinir para reta (desfazer curvatura)',
        type: 'checkbox',
        value: false,
      },
    ],
    confirmLabel: 'Salvar',
  });
  if (!result) return;

  _comecarEdicao(obj, engine, result.name);

  const next = {
    ...current,
    color: result.color || current.color || '#ffffff',
    strokeWidth: Number.isNaN(result.strokeWidth) || result.strokeWidth <= 0 ? (current.strokeWidth || 2) : result.strokeWidth,
  };
  if (result.straighten) {
    // Alças de controle de volta para cima da própria reta (1/3 e 2/3 do
    // caminho entre as extremidades ATUAIS) — mesmo cálculo usado ao
    // desenhar a linha pela 1ª vez (ver LineDrawTool.onPointerUp).
    const dx = next.x2 - next.x1;
    const dy = next.y2 - next.y1;
    next.cx1 = next.x1 + dx / 3;
    next.cy1 = next.y1 + dy / 3;
    next.cx2 = next.x1 + (dx * 2) / 3;
    next.cy2 = next.y1 + (dy * 2) / 3;
  }
  obj.curveOverride = next;
}

/**
 * Diálogo de edição compartilhado do "Retângulo" (kind "rect-shape") e da
 * "Elipse" (kind "ellipse-shape") já colocados na grade — nome da
 * instância, cor do contorno, espessura, tamanho (largura/altura, sempre
 * redimensionado em torno do CENTRO — diferente da "Linha (curva)", uma
 * caixa/elipse não tem "alças" próprias: não há ambiguidade de forma a
 * ajustar arrastando, só o tamanho, então um campo numérico já basta) e
 * preenchimento (checkbox + cor). Tudo salvo em obj.rectOverride/
 * ellipseOverride — só afeta ESTA instância.
 */
async function openShapeComponentDialog(obj, engine, isRect) {
  const current = isRect
    ? effectiveRectBox(obj.definition, obj.rectOverride)
    : effectiveEllipseShape(obj.definition, obj.ellipseOverride);

  const result = await showFormDialog({
    title: isRect ? 'Editar retângulo' : 'Editar elipse',
    fields: [
      { key: 'name', label: 'Nome', type: 'text', value: obj.displayLabel(engine) },
      { key: 'width', label: 'Largura (px)', type: 'number', step: '1', value: Math.round(current.width) },
      { key: 'height', label: 'Altura (px)', type: 'number', step: '1', value: Math.round(current.height) },
      { key: 'color', label: 'Cor do contorno', type: 'color', value: current.color || '#ffffff' },
      { key: 'strokeWidth', label: 'Espessura do contorno (px)', type: 'number', step: '0.5', value: current.strokeWidth || 2 },
      { key: 'filled', label: 'Preenchido', type: 'checkbox', value: !!current.filled },
      // Sem "disabledWhen" aqui: esse recurso só reage a campos cujo
      // ".value" reflita o estado (select/texto/número) — um checkbox
      // (".checked", não ".value") não é suportado por ele ainda; deixa
      // sempre editável (inofensivo escolher uma cor de preenchimento
      // mesmo com "Preenchido" desmarcado, ela só passa a valer quando
      // marcada).
      { key: 'fillColor', label: 'Cor de preenchimento', type: 'color', value: (current.fillColor && current.fillColor.startsWith('#')) ? current.fillColor : '#ffffff' },
    ],
    confirmLabel: 'Salvar',
  });
  if (!result) return;

  _comecarEdicao(obj, engine, result.name);

  const next = {
    color: result.color || current.color || '#ffffff',
    strokeWidth: Number.isNaN(result.strokeWidth) || result.strokeWidth <= 0 ? (current.strokeWidth || 2) : result.strokeWidth,
    width: Number.isNaN(result.width) || result.width <= 0 ? current.width : result.width,
    height: Number.isNaN(result.height) || result.height <= 0 ? current.height : result.height,
    filled: !!result.filled,
    fillColor: result.filled ? (result.fillColor || 'rgba(255,255,255,0.12)') : (current.fillColor || 'rgba(255,255,255,0.12)'),
  };
  if (isRect) obj.rectOverride = next; else obj.ellipseOverride = next;
}

/**
 * Remove um NÓ (GridNode) da grade se, depois de alguma remoção, ele não
 * tiver mais NENHUM fio ligado — senão ficaria um pontinho solto e "órfão",
 * sem nenhuma ferramenta pra selecioná-lo e apagá-lo à parte (o Fio só
 * seleciona FIOS, não nós soltos). Chamada depois de remover um fio ou um
 * componente, de qualquer uma das ferramentas que apagam fio (Fio, Mover
 * componente, Selecionar) — ver deleteWireAndOrphanNodes/deletePlacedComponent.
 */
function removeNodeIfOrphaned(engine, node) {
  if (!node) return;
  const stillUsed = engine.objects.some((o) => o instanceof WireObject && (o.fromNode === node || o.toNode === node));
  if (!stillUsed) engine.objects = engine.objects.filter((o) => o !== node);
}

/**
 * Remove um fio da grade e limpa qualquer nó (GridNode) que ele tocava e que,
 * sem ele, fica sem nenhum outro fio ligado (ver removeNodeIfOrphaned). Ponto
 * ÚNICO de remoção de fio — usado por todas as ferramentas que apagam um fio
 * selecionado (Fio, Mover componente, Selecionar), pra nenhuma delas esquecer
 * essa limpeza (bug corrigido: apagar um fio por "Selecionar"/"Mover
 * componente" deixava o nó órfão preso na grade, sem jeito de removê-lo).
 */
function deleteWireAndOrphanNodes(engine, wire) {
  // Caso especial: a ligação de VERDADE entre um terminal e um barramento
  // (ver isHiddenByCompositeGroup, _busTapClosingWire) tem sua própria rotina
  // de limpeza (ver removeBusTapConnection, bus-component.js) — precisa
  // remover também o nó do barramento e o fio interno ("connector") que ele
  // ligava, e atualizar a contabilidade do bundle (_busTapWires/_busTapNodes/
  // _busAnchorNode). Deletar apenas o "closing wire" NÃO deve apagar o
  // terminal real do outro lado — pedido do usuário: "deletar o fio, sendo
  // que o terminal permanece".
  if (wire && wire._busTapClosingWire && wire._busGroup && typeof removeBusTapConnection === 'function') {
    removeBusTapConnection(engine, wire._busGroup, wire);
    return;
  }
  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Fio excluído');
  const nodesToCheck = [wire.fromNode, wire.toNode].filter(Boolean);
  engine.objects = engine.objects.filter((o) => o !== wire);
  for (const node of nodesToCheck) removeNodeIfOrphaned(engine, node);
}

/**
 * Remove um NÓ (GridNode) selecionado diretamente (via seleção múltipla —
 * marquee ou Shift/Ctrl+clique, ver getMultiSelection), junto com qualquer
 * fio ligado a ele — igual a deletePlacedComponent, mas para um nó em vez de
 * um componente. Fios do outro lado que ficarem sem nenhuma outra ligação
 * (o outro extremo também era um nó, agora órfão) são limpos em cadeia (ver
 * removeNodeIfOrphaned). "record" segue a mesma convenção de
 * deletePlacedComponent: false quando quem chama já gravou UM ÚNICO
 * instantâneo de desfazer para o grupo inteiro.
 */
function deleteNodeAndConnectedWires(engine, node, record = true) {
  if (record && typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Nó excluído');
  const removedWires = engine.objects.filter(
    (o) => o instanceof WireObject && (o.fromNode === node || o.toNode === node),
  );
  const otherNodes = removedWires.flatMap((w) => [w.fromNode, w.toNode]).filter((n) => n && n !== node);

  engine.objects = engine.objects.filter((o) => {
    if (o === node) return false;
    if (removedWires.includes(o)) return false;
    return true;
  });

  for (const n of otherNodes) removeNodeIfOrphaned(engine, n);
}

/** Quantidade de fios ligados a um nó (GridNode) — os "ramos" dele, usado para decidir qual opção de remoção mostrar no menu de botão direito (ver mergeNodeWires/deleteNodeAndConnectedWires). */
function nodeBranchCount(engine, node) {
  return engine.objects.filter((o) => o instanceof WireObject && (o.fromNode === node || o.toNode === node)).length;
}

/**
 * "Remover apenas o nó" — só faz sentido para um nó com EXATAMENTE 2 ramos
 * (ver nodeBranchCount): funde os dois fios num só, ligando direto os dois
 * extremos originais (o outro lado de cada um), preservando a ligação
 * elétrica e o traçado visual — a posição do nó vira uma quebra comum no
 * meio do fio fundido, em vez de continuar sendo um ponto de ramificação à
 * parte. Com 3+ ramos não há como fundir de forma não-ambígua (qual par
 * juntar?) — nesse caso a única opção é apagar o nó E todos os fios (ver
 * deleteNodeAndConnectedWires).
 */
function mergeNodeWires(engine, node) {
  const wires = engine.objects.filter((o) => o instanceof WireObject && (o.fromNode === node || o.toNode === node));
  if (wires.length !== 2) return; // só faz sentido com exatamente 2 ramos

  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Nó removido (fios unidos)');
  const [wireA, wireB] = wires;

  // Lado que NÃO é o nó, de cada fio (um terminal de componente OU outro nó).
  const otherSide = (wire) => (wire.fromNode === node
    ? { object: wire.toObject, terminalId: wire.toTerminalId, node: wire.toNode }
    : { object: wire.fromObject, terminalId: wire.fromTerminalId, node: wire.fromNode });

  // wire.path vai sempre do lado "de" para o lado "para" — reordena cada
  // um para a direção que interessa na fusão: wireA de "fora" até o nó,
  // wireB do nó até "fora" (juntos formam o traçado do extremo A ao B).
  const pathTowardNode = (wire) => (wire.fromNode === node ? [...wire.path].reverse() : [...wire.path]);
  const pathAwayFromNode = (wire) => (wire.fromNode === node ? [...wire.path] : [...wire.path].reverse());

  const sideA = otherSide(wireA);
  const sideB = otherSide(wireB);
  const mergedPath = [...pathTowardNode(wireA), { x: node.x, y: node.y }, ...pathAwayFromNode(wireB)];

  const mergedWire = new WireObject(
    sideA.object || null, sideA.terminalId || null,
    sideB.object || null, sideB.terminalId || null,
    mergedPath,
  );
  if (sideA.node) mergedWire.fromNode = sideA.node;
  if (sideB.node) mergedWire.toNode = sideB.node;

  engine.objects = engine.objects.filter((o) => o !== wireA && o !== wireB && o !== node);
  engine.objects.push(mergedWire);
}

/**
 * Remove um componente colocado na grade, junto com qualquer fio ligado a
 * ele (senão o fio ficaria "pendurado", referenciando um objeto que não
 * existe mais). WireObject é definido mais abaixo neste mesmo arquivo, mas
 * essa função só é chamada em tempo de uso (tecla Delete), bem depois de
 * todo o arquivo já ter sido avaliado — a ordem de declaração não importa.
 *
 * "record" (padrão true): se false, NÃO grava um instantâneo de desfazer
 * aqui — usado por quem apaga vários componentes de uma vez num "forEach"
 * (Delete numa seleção múltipla, Recortar, "Excluir" do menu de botão
 * direito), que já grava UM ÚNICO instantâneo (rótulo "Seleção múltipla
 * excluída"/"Seleção múltipla recortada") ANTES do laço inteiro. Sem este
 * parâmetro, cada chamada dentro do laço empilhava o SEU PRÓPRIO
 * instantâneo (com um estado intermediário genuinamente diferente a cada
 * item removido, então o dedup do UndoManager não filtrava nada) — o
 * Histórico mostrava a exclusão de um grupo como várias exclusões
 * separadas, "um a um", em vez de uma ação só.
 */
function deletePlacedComponent(engine, obj, record = true) {
  if (record && typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Componente excluído');
  const removedWires = engine.objects.filter(
    (o) => o instanceof WireObject && (o.fromObject === obj || o.toObject === obj),
  );
  const nodesToCheck = removedWires.flatMap((w) => [w.fromNode, w.toNode]).filter(Boolean);

  engine.objects = engine.objects.filter((o) => {
    if (o === obj) return false;
    if (removedWires.includes(o)) return false;
    return true;
  });

  // Nós (GridNode) que só continuavam ligados por causa dos fios que
  // acabaram de sumir junto com o componente: ficariam órfãos (sem nenhum
  // fio ligado) — some junto (ver removeNodeIfOrphaned).
  for (const node of nodesToCheck) removeNodeIfOrphaned(engine, node);
}

const MOVE_TOOL_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="20" height="20">
    <line x1="12" y1="3" x2="12" y2="21" stroke="#e8a33d" stroke-width="1.5"/>
    <line x1="3" y1="12" x2="21" y2="12" stroke="#e8a33d" stroke-width="1.5"/>
    <path d="M12 3l-3 3M12 3l3 3" stroke="#e8a33d" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M12 21l-3-3M12 21l3-3" stroke="#e8a33d" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M3 12l3-3M3 12l3 3" stroke="#e8a33d" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M21 12l-3-3M21 12l-3 3" stroke="#e8a33d" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;

/**
 * Ferramenta "Mover componente": clique e arraste (segurando o botão do
 * mouse) um componente já colocado na grade para reposicioná-lo — a partir
 * da região exata onde o cursor pegou o componente (não do centro dele),
 * encaixado na grade na mesma fase dos seus terminais. O componente
 * clicado fica selecionado (contorno branco tracejado), até clicar em outro,
 * em área vazia, ou apertar Esc. Bloqueia soltar em cima dos terminais de
 * outro componente (mesma regra usada ao colocar um novo, voltando para a
 * posição original nesse caso); Esc durante o arrasto também volta para a
 * posição original.
 */
class MoveComponentTool extends Tool {
  constructor() {
    super('move-component', 'Mover componente', MOVE_TOOL_ICON_SVG);
    this._dragging = null; // { object, originalX, originalY, grabOffsetX, grabOffsetY }
    this._selectedObject = null;
    // Arrasto de uma quebra do fio atualmente selecionado (ver findSelectedWire
    // em tools.js — a seleção de fio é global, compartilhada com "Selecionar"
    // e "Fio"): { wire, index, originalPoint }.
    this._draggingWirePoint = null;
    // Arrasto de uma ARESTA do fio (repassado pela ferramenta "Selecionar" —
    // ver beginWireEdgeDrag): move de uma vez as quebras nas duas pontas do
    // trecho clicado (as que existirem; pontas ligadas direto a um terminal
    // de componente não se movem). { wire, indices, originals, grabWorld }.
    this._draggingWireEdge = null;
    this.pointerWorld = { x: 0, y: 0 };

    // Arrasto de uma ALÇA de controle de uma "Linha (curva)" atualmente
    // selecionada (kind "bezier-line" — ver hitTestBezierHandle/
    // bezierWorldHandles/openLineComponentDialog): { obj, index (0..3),
    // original (o curveOverride de ANTES do arrasto, para o Esc restaurar) }.
    // Mesma prioridade/padrão de _draggingWirePoint acima, só que para as 4
    // alças de uma linha em vez das quebras de um fio.
    this._draggingBezierHandle = null;

    // Arrasto de um GRUPO inteiro (seleção múltipla — ver getMultiSelection):
    // { objects, primary, grabOffsetX, grabOffsetY, originals }. "primary" é
    // o componente que foi realmente clicado/arrastado; os outros seguem
    // pelo MESMO delta que ele, a partir da posição de cada um no início do
    // arrasto (ver "originals" — evita acúmulo de erro entre quadros).
    this._groupDragging = null;

    // Arrasto de um BARRAMENTO inteiro (BusBundleObject — ver
    // bus-component.js) — pedido do usuário: "não está dando para movê-lo".
    // { bus, grabWorld (ponto do mundo onde o botão foi apertado, para
    // calcular o delta a cada quadro), originalPath (cópia dos pontos de
    // ANTES do arrasto, para "Componente movido" no undo funcionar certo),
    // originalTapNodes (idem, para os nós de ligação — ver
    // connectWireToBusBundle/busLaneAttachDescriptor, bus-component.js —
    // que precisam se mover JUNTO com o traço, senão os fios que ligam a
    // eles ficam "esticados" para trás). Sem encaixe na grade
    // (snapToWorldGrid): o traço do barramento não é um componente elétrico
    // com terminais fixos, então mover livre soa mais natural (mesmo
    // espírito da "Linha (curva)").
    this._draggingBus = null;

    // Arrasto de UMA quebra do traço PRINCIPAL do barramento (bus.path[i])
    // — pedido do usuário: "poder mover as 'quebras' do barramento, assim
    // como é no 'Fio' atualmente" — ver beginBusVertexDrag, abaixo. { bus,
    // index, grabWorld, original } — mesma técnica de "_draggingWireEdge",
    // só que aqui é sempre um ÚNICO ponto (o traço do barramento não separa
    // "terminal fixo" de "quebra": é uma polilinha livre inteira, ver
    // BusBundleObject, bus-component.js), não um par de índices.
    this._draggingBusVertex = null;

    // true quando esta ferramenta foi ativada "por empréstimo" da
    // "Selecionar" (o usuário clicou nela e tentou arrastar algo) — nesse
    // caso, ao terminar o arrasto atual, volta sozinha para "Selecionar".
    // Se o usuário clicou direto no botão "Mover componente", essa flag
    // nunca é ligada, e a ferramenta permanece selecionada normalmente.
    this._returnToSelectAfterDrag = false;
    this._toolbar = null;
    this._selectTool = null;
  }

  /** Liga essa ferramenta ao toolbar e à ferramenta "Selecionar" — usado para voltar para lá sozinha ao concluir um arrasto emprestado (ver _returnToSelectAfterDrag). */
  attach(toolbar, selectTool) {
    this._toolbar = toolbar;
    this._selectTool = selectTool;
  }

  /**
   * Sincroniza "this._selectedObject" com o que estiver de fato selecionado
   * na grade (engine.objects, "obj.selected") sempre que esta ferramenta é
   * ativada — mesmo raciocínio de WireTool.onActivate/"_selectedWire": a
   * seleção "de verdade" é a propriedade "selected" de cada objeto
   * (compartilhada entre TODAS as ferramentas), enquanto "_selectedObject"
   * é só uma referência local, própria desta ferramenta. Sem isto, trocar
   * para "Mover componente" pelo BOTÃO da barra (em vez de já vir "por
   * empréstimo" de um arrasto começado em "Selecionar" — ver
   * SelectComponentTool.onPointerDown/_returnToSelectAfterDrag) deixava
   * "_selectedObject" desatualizado (ainda null, ou apontando pro objeto
   * selecionado anteriormente) — bug relatado pelo usuário: alças de
   * controle de uma "Linha (curva)" JÁ selecionada (visíveis, desenhadas
   * com base em "obj.selected") não respondiam ao arrasto ao trocar pra
   * "Mover componente" direto, porque o teste em onPointerDown (mais
   * abaixo) comparava com um "_selectedObject" desta ferramenta que nunca
   * tinha sido atualizado.
   */
  onActivate(engine) {
    this._selectedObject = engine.objects.find((o) => o instanceof CustomComponentObject && o.selected) || null;
  }

  onDeactivate() {
    this._dragging = null;
    this._draggingWirePoint = null;
    this._draggingWireEdge = null;
    this._draggingBezierHandle = null;
    this._groupDragging = null;
    this._draggingBus = null;
    this._returnToSelectAfterDrag = false;
    // Não desmarca o objeto (obj.selected): a seleção é global e deve
    // sobreviver à troca de ferramenta, mesma ideia de WireTool.onDeactivate/
    // SelectComponentTool.onDeactivate — ver onActivate, acima, que
    // resincroniza "_selectedObject" com ela ao reativar esta ferramenta.
    // Chamar "_setSelectedObject(null)" aqui (como antes) desmarcava o
    // objeto de verdade toda vez que esta ferramenta desativava — inclusive
    // quando ela só tinha sido "emprestada" (ver _returnToSelectAfterDrag/
    // _maybeReturnToSelect) para um único arrasto de alça de uma "Linha
    // (curva)": ao voltar sozinha para "Selecionar" no fim de CADA arrasto,
    // a linha ficava desmarcada de novo, exigindo um clique "de aquecimento"
    // a cada vez que soltasse o botão do mouse (bug relatado pelo usuário).
    this._selectedObject = null;
  }

  onPointerMove(worldPos) {
    this.pointerWorld = worldPos;
  }

  _setSelectedObject(obj) {
    if (this._selectedObject && this._selectedObject !== obj) this._selectedObject.selected = false;
    this._selectedObject = obj || null;
    if (this._selectedObject) this._selectedObject.selected = true;
  }

  /**
   * Começa o arrasto de uma ALÇA de controle (0..3 — ver
   * bezierWorldHandles) de "obj" (uma "Linha (curva)" JÁ SELECIONADA) —
   * como se o próprio onPointerDown desta ferramenta tivesse acabado de
   * pegá-la. Além do uso normal (clique direto nela), a ferramenta
   * "Selecionar" chama isso para repassar um arrasto que começou nela (ver
   * SelectComponentTool), mesma ideia de beginDrag/beginWireEdgeDrag.
   */
  beginBezierHandleDrag(obj, index) {
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Linha curva editada');
    this._draggingBezierHandle = {
      obj,
      index,
      original: effectiveBezierCurve(obj.definition, obj.curveOverride),
    };
  }

  /** Se o arrasto atual foi "emprestado" da "Selecionar", volta para lá agora que ele terminou (ou foi cancelado). */
  _maybeReturnToSelect() {
    if (!this._returnToSelectAfterDrag) return;
    this._returnToSelectAfterDrag = false;
    if (this._toolbar && this._selectTool) {
      this._toolbar.engine.setActiveTool(this._selectTool);
      this._toolbar._syncButtons();
    }
  }

  /**
   * Começa o arrasto de "object" a partir de "worldPos", como se o próprio
   * onPointerDown desta ferramenta tivesse acabado de pegá-lo. Além do uso
   * normal (clique direto nela), a ferramenta "Selecionar" chama isso para
   * repassar um arrasto que começou nela (ver SelectComponentTool).
   */
  beginDrag(object, worldPos) {
    // Registrado no INÍCIO do arrasto (não a cada movimento do mouse, nem só
    // ao soltar): um "desfazer" volta para a posição de antes do arrasto
    // inteiro, não passo a passo. Se o arrasto for cancelado (Esc, sem
    // mudança líquida), esse registro fica como um "desfazer" sem efeito
    // visível — inofensivo, só ocupa 1 posição a mais na pilha.
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Componente movido');
    this._setSelectedObject(object);
    this._dragging = {
      object,
      originalX: object.x,
      originalY: object.y,
      // distância entre o ponto clicado e o "anchor" do componente: mantém
      // essa distância durante o arrasto, em vez de pular o centro dele
      // para debaixo do cursor.
      grabOffsetX: worldPos.x - object.x,
      grabOffsetY: worldPos.y - object.y,
    };
  }

  /**
   * Começa o arrasto de um GRUPO inteiro (a seleção múltipla atual —
   * marquee ou Shift+clique, ver getMultiSelection em tools.js): todos se
   * movem juntos, mantendo a disposição relativa entre eles, seguindo o
   * mesmo delta do componente realmente clicado/arrastado ("primary").
   */
  beginGroupDrag(engine, objects, primary, worldPos) {
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção múltipla movida');

    // "objects" agora pode incluir NÓS (GridNode) selecionados diretamente
    // (marquee ou Shift/Ctrl+clique sobre um nó — ver getMultiSelection),
    // além de componentes. Separamos os dois logo de cara: um nó não tem
    // "definition"/terminais, então só os componentes participam do cálculo
    // de fase de grade/grabOffset "de componente"; os nós selecionados
    // diretamente entram direto no nodeSet, com a MESMA prioridade dos nós
    // descobertos por contágio logo abaixo (ver comentário original).
    const componentObjects = objects.filter((o) => o instanceof CustomComponentObject);
    const explicitNodes = objects.filter((o) => o instanceof GridNode);

    // Quebras (breakpoints, dentro de wire.path) e Nós (GridNode) que fiquem
    // "por dentro" do grupo — ou seja, num fio cujas DUAS pontas resolvem
    // para algo do próprio grupo (um componente selecionado, um nó também
    // selecionado, ou um GridNode que só toca fios internos ao grupo) —
    // precisam se mover JUNTO, senão ficam para trás enquanto os componentes
    // andam e o fio esticado parece "quebrado" (bug relatado pelo usuário).
    // Um GridNode com algum fio saindo para FORA do grupo fica de fora
    // (ponto de ancoragem real, não deve se mover sozinho) — só entra por
    // um processo de "contágio" (mesma técnica de propagação em passes, já
    // usada em resistorEdges/computeCircuitNets, mais abaixo neste arquivo):
    // um nó só entra no grupo quando TODOS os fios que o tocam já resolvem
    // para dentro dele.
    const objectSet = new Set(componentObjects);
    const wires = engine.objects.filter((o) => o instanceof WireObject);
    const nodeSet = new Set(explicitNodes);
    const endpointInGroup = (obj, node) => (node ? nodeSet.has(node) : objectSet.has(obj));
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      const allNodes = engine.objects.filter((o) => o instanceof GridNode);
      for (const n of allNodes) {
        if (nodeSet.has(n)) continue;
        const touching = wires.filter((w) => w.fromNode === n || w.toNode === n);
        if (touching.length === 0) continue;
        const allResolved = touching.every((w) => {
          const otherObj = w.fromNode === n ? w.toObject : w.fromObject;
          const otherNode = w.fromNode === n ? w.toNode : w.fromNode;
          return endpointInGroup(otherObj, otherNode);
        });
        if (allResolved) { nodeSet.add(n); changed = true; }
      }
      if (!changed) break;
    }

    const wiresToShift = wires.filter((w) => {
      const fromOk = endpointInGroup(w.fromObject, w.fromNode);
      const toOk = endpointInGroup(w.toObject, w.toNode);
      return fromOk && toOk && w.path && w.path.length;
    });

    // "primary" (o item realmente clicado/arrastado) pode ser um componente
    // OU um nó — um nó não tem fase de grade própria (encaixa "cru", fase
    // 0,0, igual ao arrasto de nó avulso em beginNodeDrag/onPointerDrag).
    const isPrimaryNode = primary instanceof GridNode;

    this._groupDragging = {
      primary,
      isPrimaryNode,
      grabOffsetX: worldPos.x - primary.x,
      grabOffsetY: worldPos.y - primary.y,
      originals: componentObjects.map((o) => ({ obj: o, x: o.x, y: o.y })),
      nodeOriginals: Array.from(nodeSet).map((n) => ({ node: n, x: n.x, y: n.y })),
      wireOriginals: wiresToShift.map((w) => ({ wire: w, path: w.path.map((p) => ({ x: p.x, y: p.y })) })),
    };
  }

  /**
   * Começa o arrasto de um NÓ (GridNode) já existente — como se o próprio
   * onPointerDown desta ferramenta tivesse acabado de pegá-lo. Usado tanto
   * pelo clique direto quanto pelo "empréstimo" vindo de "Selecionar" (ver
   * SelectComponentTool), mesma ideia de beginDrag/beginWireEdgeDrag.
   */
  beginNodeDrag(node, engine) {
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Nó movido');
    this._draggingNode = { node, originalPos: { x: node.x, y: node.y } };
    // Seleciona este nó (fica "ativo"/branco — ver GridNode.render) e
    // desmarca qualquer outra seleção (componente, fio, seleção múltipla),
    // igual ao clique num componente avulso (ver beginDrag) — mesmo se o
    // clique acabar virando um arrasto de verdade, o nó permanece
    // selecionado depois de soltar.
    if (engine) {
      clearMultiSelection(engine);
      this._setSelectedObject(null);
      deselectAllWires(engine);
      selectNode(engine, node);
    }
  }

  /**
   * Começa o arrasto da ARESTA do fio sob "downWorld" (o trecho entre dois
   * pontos consecutivos — terminal ou quebra) — chamado pela ferramenta
   * "Selecionar" ao repassar um arrasto que começou em cima de um fio (ver
   * SelectComponentTool.onPointerDrag). Um trecho deitado só sobe e desce, um
   * em pé só anda para os lados: os vizinhos continuam em ângulo reto. Se uma
   * ponta do trecho é um terminal ou nó (fixo), nasce uma quebra ali e um
   * pedaço de fio liga os dois. Trecho inclinado: as quebras das pontas andam
   * soltas, como antes.
   */
  beginWireEdgeDrag(wire, downWorld) {
    const points = wire.worldPoints();
    if (!points) return;

    let bestIndex = -1;
    let bestDist = Infinity;
    for (let i = 0; i < points.length - 1; i++) {
      const proj = closestPointOnSegment(downWorld.x, downWorld.y, points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
      if (proj.dist < bestDist) {
        bestDist = proj.dist;
        bestIndex = i;
      }
    }
    if (bestIndex === -1) return;

    // No array "points" (ponta inicial, quebras..., ponta final), o ponto k é a
    // quebra wire.path[k - 1]; o primeiro e o último são pontas fixas.
    const a = points[bestIndex]; const b = points[bestIndex + 1]; const eixo = Math.abs(a.y - b.y) < 0.01 ? 'y' : (Math.abs(a.x - b.x) < 0.01 ? 'x' : null); // para onde o trecho pode andar
    const pathAntes = wire.path; const path = pathAntes.map((p) => ({ x: p.x, y: p.y }));
    if (eixo && bestIndex + 1 === points.length - 1) path.push({ x: b.x, y: b.y });
    if (eixo && bestIndex === 0) { path.unshift({ x: a.x, y: a.y }); bestIndex = 1; }
    const indices = [bestIndex - 1, bestIndex].filter((i) => i >= 0 && i < path.length);
    if (indices.length === 0) return; // trecho inclinado entre dois pontos fixos: nada para mover

    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Trecho do fio movido');
    wire.path = path;
    this._draggingWireEdge = {
      wire,
      indices,
      eixo,
      pathAntes,
      originals: indices.map((idx) => ({ ...wire.path[idx] })),
      grabWorld: { x: downWorld.x, y: downWorld.y },
    };
  }

  /**
   * Começa o arrasto de um BARRAMENTO inteiro (BusBundleObject) a partir de
   * "worldPos" — como se o próprio onPointerDown desta ferramenta tivesse
   * pegado ele (repassado por "Selecionar", ver SelectComponentTool.
   * onPointerDrag/"_pendingBus"). Move o traço inteiro (bundle.path) e os
   * nós de ligação (_busTapNodes — ver connectWireToBusBundle/
   * busLaneAttachDescriptor, bus-component.js) JUNTOS, pelo mesmo delta —
   * senão os fios de verdade que se ligam a esses nós ficariam "esticados"
   * pra trás, presos na posição antiga.
   */
  beginBusDrag(bus, worldPos) {
    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Barramento movido');
    // CORRIGIDO (task #478 — usuário: "as [derivações] que se ligam
    // diretamente ao barramento principal não estão interagindo como
    // deveriam [no 'Mover: Como fio']; os fios internos estão funcionando
    // bem, mas a capa fica parada"): busBranchAt() devolve um ENVELOPE
    // "{ branch, index }" (ver bus-component.js), não o ramo em si. Usar esse
    // envelope direto como "moveOnlyBranch" (ou passá-lo pra
    // _busCollectLaneDragTargets) fazia ".id" dar sempre undefined — então
    // TODO clique de corpo num ramo (não numa quebra/ponta — ver
    // beginBusVertexDrag) caía no ramo "achou que clicou no tronco":
    // _busBranchChain nunca reconhecia o ramo pedido (comparava o envelope
    // contra os ramos de verdade) e a capa dele nunca era reatribuída — só os
    // fios do TRONCO eram escopados/movidos, o que passava despercebido
    // quando o ramo tinha poucas vias. Ramos aninhados pareciam funcionar
    // porque, tendo mais quebras, o usuário normalmente os arrasta por um
    // VÉRTICE (outro caminho, beginBusVertexDrag, que já usa o ramo certo).
    // Desembrulhando aqui, uma vez só, e guardando o RAMO em si (não o
    // envelope), tanto o escopo dos fios quanto a cadeia de capas passam a
    // reconhecer corretamente qualquer ramo — direto no tronco ou aninhado.
    // MODULAR: guarda própria (não só "sempre roda depois de findBusBundleAt
    // achar algo") — pedido do usuário para o barramento poder ser removido
    // do projeto sem quebrar nada. Mantém o comportamento de sempre quando
    // bus-component.js está presente.
    const hitBranch = (bus.moveMode === 'fio' && typeof busBranchAt === 'function')
      ? busBranchAt(bus, worldPos.x, worldPos.y) : null;
    const hitBranchObj = hitBranch ? hitBranch.branch : null;
    // SOLDA NO PONTO DE INSERÇÃO (task #480 — usuário: "o tronco também
    // precisa se mover, no ponto em que é inserido um ramo"): o ramo clicado
    // nasce, quase sempre, no MEIO de um segmento reto do pedaço-PAI (tronco
    // ou outro ramo — closestPointOnBusTrace projeta o clique em cima do
    // segmento, não numa quebra já existente ali). Sem uma quebra de
    // verdade nesse ponto, o pai fica reto enquanto o ramo se afasta,
    // abrindo um vão visível. _busEnsureVertexAt garante (insere se
    // preciso) essa quebra ANTES do arrasto começar; o índice dela fica
    // guardado para o onPointerDrag mover esse mesmo ponto pelo mesmo
    // delta do ramo, mantendo os dois soldados.
    //
    // CORRIGIDO (task #482 — usuário: "a emenda do ramo no tronco acaba
    // gerando 2 vértices, em vez de 1"; e "vamos definir pontos fixos de
    // ancoragem"): buscar o ponto de solda por POSIÇÃO a cada arrasto (como
    // era antes) é frágil — a âncora do ramo vive na linha de CENTRO
    // (deslocada) e o vértice do pai vive no traçado CRU; uma divergência de
    // menos de um pixel entre os dois bastava para a busca nunca reencontrar
    // a solda antiga e criar outra do lado. Agora _busResolveWeldTarget
    // devolve uma REFERÊNCIA direta e fixa ao ponto do pai (guardada no
    // próprio ramo desde que ele nasceu — ver BusTool#onKeyDown,
    // bus-component.js) — nada de busca, nada de tolerância, o mesmo ponto
    // para sempre.
    let weldTarget = null;
    if (hitBranchObj && typeof _busResolveWeldTarget === 'function') {
      const resolved = _busResolveWeldTarget(bus, hitBranchObj);
      if (resolved) {
        weldTarget = { point: resolved.point, original: { x: resolved.point.x, y: resolved.point.y } };
      }
    }
    // "branches" (task #349 — derivações continuadas a partir do MEIO do
    // traço, ver bus-component.js): precisam se mover JUNTO com o resto do
    // barramento, senão ficariam "para trás" toda vez que o traço
    // principal fosse arrastado. Calculado ANTES de tudo abaixo — tanto o
    // "arrastados" (cadeia do ramo clicado) quanto o "soldados" (ramos
    // presos no tronco) e o escopo dos fios (originalLanes) dependem dele.
    const originalBranches = (bus.branches || []).map((b) => ({ branch: b, path: b.path.map((p) => ({ x: p.x, y: p.y })) }));
    // CORRIGIDO (task #480 — usuário: "o tronco continua não seguindo o
    // ramo", testado com um esqueleto de fios+nós: mover um NÓ compartilhado
    // leva tudo que nasce nele — é esse o modelo de referência). Antes, um
    // clique no TRONCO em modo "fio" chamava _busCollectLaneDragTargets com
    // "branchOnly" nulo, e nulo TAMBÉM significava "sem escopo" pra aquela
    // função — então os fios de TODOS os ramos eram arrastados junto (o
    // "feixe"), mesmo com a capa de cada ramo ficando parada ("deixando os
    // ramos onde estão") — feixe e capa descolavam um do outro. Agora o
    // escopo é sempre um Set explícito de "_busBranchId", calculado aqui,
    // igual ao conjunto de pedaços cuja CAPA vai se mover — nunca mais os
    // dois ficam incoerentes entre si.
    let arrastados = null;
    let soldados = null;
    let scopeIds;
    if (bus.moveMode === 'fio' && hitBranchObj) {
      arrastados = _busBranchChain(bus, hitBranchObj, originalBranches);
      scopeIds = new Set([...arrastados].map((b) => b.id));
    } else if (bus.moveMode === 'fio') {
      soldados = _busBranchesTouchingSeeds(bus, [bus.path], originalBranches);
      scopeIds = new Set([null, ...[...soldados].map((b) => b.id)]);
    } else {
      scopeIds = undefined; // "peça única": sem escopo, leva o feixe inteiro
    }
    this._draggingBus = {
      bus,
      grabWorld: { x: worldPos.x, y: worldPos.y },
      originalPath: bus.path.map((p) => ({ x: p.x, y: p.y })),
      originalTapNodes: (bus._busTapNodes || []).map((n) => ({ node: n, x: n.x, y: n.y })),
      originalBranches,
      // Cadeias já resolvidas em beginBusDrag (acima) — reaproveitadas tal e
      // qual pelo onPointerDrag, para NUNCA divergir do escopo usado em
      // "originalLanes" logo abaixo.
      arrastados,
      soldados,
      // CORRIGIDO (task #433 — usuário: "quando move o barramento, apenas a
      // capa está sendo movida; os fios e terminais do barramento, que ficam
      // por baixo, devem ir junto"): no modelo novo o barramento É uma capa
      // por cima de fios de VERDADE (ver bus-component.js), então arrastar a
      // capa tem que arrastar o feixe inteiro com ela — os fios membros
      // (pontos de quebra do traçado de cada um), os Terminais das pontas
      // deles e quaisquer nós que sirvam de ponta. Sem isto, a capa
      // "deslizava" sozinha e deixava os fios para trás, descobertos.
      // "Como o barramento é movido" (task #450, opção no cabeçalho):
      //   'peca' (padrão) — o feixe inteiro vai junto, como um recorte de
      //     papel: capa + fios + terminais + ramos.
      //   'fio' — só o RAMO sob o cursor se move (ou só o tronco, se o
      //     clique foi nele — mais qualquer ramo soldado a ele), como um fio
      //     comum. Ver _busCollectLaneDragTargets/scopeIds, acima.
      // MODULAR: guarda própria (ver comentário em "hitBranch", acima).
      originalLanes: (typeof _busCollectLaneDragTargets === 'function')
        ? _busCollectLaneDragTargets(bus, scopeIds) : { wires: [], points: [] },
      // No modo 'fio', só a polilinha tocada (ramo ou tronco) é deslocada —
      // guardado aqui para o onPointerDrag saber o que mexer. Sempre o RAMO
      // em si (nunca o envelope de busBranchAt), para bater com os objetos
      // guardados em "originalBranches"/bus.branches.
      moveOnlyBranch: hitBranchObj,
      // Quebra do pedaço-PAI a arrastar junto (task #480, ver acima) — null
      // quando não se aplica (arrastando o tronco, ou sem pai encontrado).
      weldTarget,
      moveMode: bus.moveMode || 'peca',
    };
  }

  /**
   * Começa o arrasto de UMA quebra do traço PRINCIPAL de um barramento
   * (bus.path[index]) — pedido do usuário: "vamos elaborar algum jeito de
   * poder mover as 'quebras' do barramento, assim como é no 'Fio'
   * atualmente". Diferente de "Fio" (onde as pontas são terminais fixos e só
   * as quebras INTERNAS se movem, ver beginWireEdgeDrag), o traço do
   * barramento é uma polilinha inteiramente livre — qualquer um dos seus
   * pontos, incluindo as duas pontas, pode ser arrastado individualmente.
   */
  beginBusVertexDrag(bus, index, worldPos, branch) {
    if (typeof recordUndoSnapshot === 'function') {
      recordUndoSnapshot(branch ? 'Extremidade do ramo movida' : 'Quebra do barramento movida');
    }
    // Quebra de um RAMO (task #453): além do ponto em si, vão junto os fios
    // de verdade daquele ramo que estão ao redor dele — a capa acompanha
    // sozinha, porque é desenhada ao longo de "branch.path". Cada ramo se
    // move de forma independente dos outros e do tronco — EXCETO no ponto
    // ZERO do próprio ramo (ver "weldTarget" abaixo, task #480).
    const targetPath = branch ? branch.path : bus.path;
    // SOLDA NO PONTO DE INSERÇÃO (task #480 — usuário: "a capa do tronco
    // ainda não 'se quebra' e se move junto com o ramo"). O corpo desta
    // função só cobria o arrasto pelo CORPO do ramo (beginBusDrag, acima) —
    // mas um ramo curto quase sempre tem sua ÂNCORA (índice 0) alcançável
    // por "findBusBundleVertexAt" (o raio de acerto de uma quebra é generoso,
    // task #471), então arrastar perto da base de um ramo cai AQUI, não lá.
    // Sem esta solda, o ponto zero do ramo (branch.path[0] — a ponta que
    // toca o pedaço-pai) e a quebra do pedaço-pai nunca se moviam juntos:
    // exatamente o mesmo raciocínio do esqueleto de fios+nós do usuário —
    // são "o mesmo nó" e precisam se mover como um só.
    // CORRIGIDO (task #482 — ver o mesmo raciocínio em beginBusDrag, acima):
    // busca por posição trocada por uma REFERÊNCIA fixa e direta ao ponto do
    // pai (_busResolveWeldTarget) — nunca mais duas contas divergentes
    // criando vértices duplicados.
    let weldTarget = null;
    if (branch && index === 0 && typeof _busResolveWeldTarget === 'function') {
      const resolved = _busResolveWeldTarget(bus, branch);
      if (resolved) {
        weldTarget = { point: resolved.point, original: { x: resolved.point.x, y: resolved.point.y } };
      }
    }
    this._draggingBusVertex = {
      bus,
      index,
      branch: branch || null,
      grabWorld: { x: worldPos.x, y: worldPos.y },
      original: { ...targetPath[index] },
      weldTarget,
      laneTargets: (branch && typeof _busCollectBranchVertexTargets === 'function')
        ? _busCollectBranchVertexTargets(bus, branch, index)
        : null,
      // Pedaços que NASCEM neste ponto: a ponta inicial de cada um acompanha
      // o arrasto (task #476). IDENTIDADE do objeto, não mais proximidade
      // (task NOVA — usuário, depois de unir dois barramentos pelos vértices
      // centrais: "mexer um vértice mexe um outro vértice do outro T. Os
      // vértices devem ser independentes"). Um raio de alguns pixels bastava
      // enquanto um barramento só podia se soldar em SI MESMO — depois de
      // _busMergeBundles (bus-component.js), dois vértices de estruturas
      // ANTES independentes podem estar bem perto (às vezes até coincidir,
      // no próprio ponto de ligação) sem nenhuma relação de solda real entre
      // eles. "b.path[0] === p0" é exatamente a mesma regra usada em todo o
      // resto do sistema de solda desta versão ("a âncora É o próprio
      // vértice cru do pedaço-pai" — task #494) — nunca mais uma busca por
      // distância.
      presos: (() => {
        const p0 = targetPath[index];
        return (bus.branches || [])
          .filter((b) => b && b !== branch && b.path && b.path.length
            && (b.path[0] === p0 || b._weldParentPoint === p0))
          .map((b) => ({ pedaco: b, ponto: { x: b.path[0].x, y: b.path[0].y } }));
      })(),
      // E os fios/terminais que estiverem em volta do ponto, do pedaço tocado.
      laneTargetsPonto: (!branch && typeof _busCollectBranchVertexTargets === 'function')
        ? _busCollectBranchVertexTargets(bus, { id: null, path: bus.path }, index)
        : null,
    };
  }

  /**
   * Se o fio globalmente selecionado (ver findSelectedWire) tiver uma quebra
   * sob o cursor, reivindica o arrasto para movê-la; senão, se o clique caiu
   * em cima do PRÓPRIO fio selecionado (mas não bem numa quebra), arrasta a
   * aresta clicada (mesma lógica de beginWireEdgeDrag, usada tanto no
   * clique-direto aqui quanto no repasse vindo de "Selecionar") — assim,
   * depois da 1ª vez, arrastar arestas continua funcionando direto nesta
   * ferramenta, sem precisar voltar para "Selecionar" a cada arrasto. Só cai
   * para tentar pegar um componente se nada disso se aplicar.
   */
  onPointerDown(worldPos, engine) {
    // Nó (GridNode — peça própria da grade, ver WireTool/GridNode em
    // tools.js) tem prioridade sobre qualquer outra coisa, igual a como o
    // "Fio" também deixa arrastar um nó: assim "Mover componente" (a
    // ferramenta mais natural pra reposicionar algo já colocado) também
    // sabe arrastar um nó, sem precisar trocar pro "Fio" só pra isso.
    const hitNode = findNearestPlacedNode(engine, worldPos.x, worldPos.y);
    if (hitNode) {
      // Nó que já faz parte da seleção múltipla atual (marquee ou
      // Shift/Ctrl+clique — ver getMultiSelection): arrasta o GRUPO inteiro
      // junto (mesma ideia do bloco de componente logo abaixo), em vez de só
      // este nó sozinho.
      const multiForNode = multiSelectionArray(engine);
      if (multiForNode.length > 1 && multiForNode.includes(hitNode)) {
        this.beginGroupDrag(engine, multiForNode, hitNode, worldPos);
        deselectAllWires(engine);
        return true;
      }
      this.beginNodeDrag(hitNode, engine);
      return true;
    }

    // Alça de controle da "Linha (curva)" ATUALMENTE SELECIONADA (ver
    // hitTestBezierHandle/beginBezierHandleDrag) — mesma prioridade que a
    // quebra do fio selecionado logo abaixo: só faz sentido testar se já há
    // uma linha selecionada (senão qualquer clique perto de qualquer linha
    // já colocada tentaria arrastar uma alça dela sem nunca ter sido
    // selecionada primeiro).
    if (this._selectedObject && this._selectedObject.definition.kind === 'bezier-line') {
      const handleIndex = hitTestBezierHandle(this._selectedObject, worldPos.x, worldPos.y);
      if (handleIndex !== null) {
        this.beginBezierHandleDrag(this._selectedObject, handleIndex);
        return true;
      }
    }

    const selectedWire = findSelectedWire(engine);
    if (selectedWire) {
      const index = hitTestWireBreakpoint(selectedWire, worldPos.x, worldPos.y);
      if (index !== null) {
        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Quebra do fio movida');
        this._draggingWirePoint = { wire: selectedWire, index, originalPoint: { ...selectedWire.path[index] } };
        return true;
      }
      if (findWireAt(engine, worldPos.x, worldPos.y) === selectedWire) {
        this.beginWireEdgeDrag(selectedWire, worldPos);
        if (this._draggingWireEdge) return true;
      }
    }

    const obj = hitTestPlacedComponent(engine, worldPos.x, worldPos.y);
    if (!obj) return false;

    // Caixa de "Montar componente" (ver composite-component.js): arrasta
    // ela junto com TODOS os membros/nós escondidos dentro dela, pelo MESMO
    // delta (reaproveita beginGroupDrag, a mesma máquina usada para a
    // seleção múltipla normal — inclusive já sabe arrastar quebras de fio
    // interno junto, ver ali) — senão a caixa se moveria sozinha, deixando
    // o conteúdo real (agora escondido) para trás, fora do lugar.
    if (obj.definition && obj.definition.kind === 'composite' && obj._compositeMembers) {
      clearMultiSelection(engine);
      this.beginGroupDrag(
        engine,
        [obj, ...obj._compositeMembers, ...(obj._compositeMemberNodes || [])],
        obj,
        worldPos,
      );
      this._setSelectedObject(obj);
      deselectAllWires(engine);
      return true;
    }

    // Clicou num componente que já faz parte da seleção múltipla atual (>1
    // item, ver getMultiSelection): arrasta o GRUPO inteiro junto, mantendo
    // a disposição relativa entre eles — em vez de só "obj" sozinho.
    const multi = multiSelectionArray(engine);
    if (multi.length > 1 && multi.includes(obj)) {
      this.beginGroupDrag(engine, multi, obj, worldPos);
      deselectAllWires(engine);
      return true;
    }

    clearMultiSelection(engine);
    this.beginDrag(obj, worldPos);
    deselectAllWires(engine);
    return true;
  }

  onPointerDrag(worldPos, engine, e) {
    const shift = !!(e && e.shiftKey) || modifierKeyDown('shift');
    if (this._draggingBus) {
      const {
        bus, grabWorld, originalPath, originalTapNodes, originalBranches, originalLanes,
        moveOnlyBranch, moveMode, weldTarget, arrastados, soldados,
      } = this._draggingBus;
      const dx = worldPos.x - grabWorld.x;
      const dy = worldPos.y - grabWorld.y;
      // MUTA cada ponto EXISTENTE (x/y), nunca troca o ARRAY por um array de
      // objetos novos (usuário: "fiz um 'T'... deveria ser 4 vértices, mas no
      // simples clicar e arrastar para mover o barramento... um vértice a
      // mais aparece"). "bus.path = originalPath.map(...)"/"branch.path =
      // path.map(...)" pareciam inofensivos — a CAPA é redesenhada pela
      // POSIÇÃO a cada quadro, nunca notaria a troca —, mas o ponto de solda
      // de um ramo (branch.path[0]) é o MESMO OBJETO que uma quebra dentro de
      // "bus.path" (ver task #494/onKeyDown, bus-component.js) — a mesmíssima
      // técnica de identidade compartilhada já usada para os fios (_vid, ver
      // task #487, logo abaixo, em onPointerDrag/"_draggingBusVertex"), agora
      // também para a topologia entre PEDAÇOS. Recriar os pontos a cada
      // quadro do arrasto (mesmo aplicando o MESMO delta aos dois lados, o
      // que os mantém coincidindo em POSIÇÃO) substitui esse objeto único por
      // DOIS objetos novos e diferentes — um dentro do tronco, outro dentro
      // do ramo —, quebrando a identidade compartilhada: a solda deixa de ser
      // "um vértice com dois donos" e vira "dois vértices que só coincidem
      // por acaso", e a referência "_weldParentPoint" (que aponta para o
      // objeto ANTIGO, agora fora de qualquer array) para de se resolver
      // (_busFindWeldParent nunca mais encontra aquele objeto em lugar
      // nenhum). Mutando x/y dos MESMOS objetos, a identidade — e a contagem
      // de vértices — sobrevive a qualquer arrasto.
      if (moveMode === 'fio' && moveOnlyBranch && moveOnlyBranch.id) {
        // "Como fio", clique num PEDAÇO derivado: ele e tudo que nasce dele.
        //
        // Task #467 — "o mover 'como fio' acaba por não levar as capas dos
        // ramos junto". Levar só a polilinha clicada deixava para trás os
        // pedaços que emendam NELE: eles ficavam ancorados no ar, longe do
        // pedaço de onde saem. Aqui a cadeia inteira vai junto: quem começa
        // em cima do pedaço movido também se move, e assim por diante.
        // "arrastados" já veio pronto de beginBusDrag (task #480) — o MESMO
        // conjunto usado para escopar "originalLanes" (os fios), nunca
        // recalculado aqui de novo (evitava os dois discordarem entre si).
        (originalBranches || []).forEach(({ branch, path }) => {
          if (!arrastados || !arrastados.has(branch)) return;
          branch.path.forEach((p, i) => { p.x = path[i].x + dx; p.y = path[i].y + dy; });
        });
      } else if (moveMode === 'fio') {
        // "Como fio", clique no TRONCO: move o traço principal (e as quebras
        // de emenda que vivem nele). RAMOS SOLDADOS no tronco (task #480 —
        // usuário: "o tronco continua não seguindo o ramo", com o exemplo do
        // esqueleto de fios+nós: mover um NÓ compartilhado leva junto tudo
        // que nasce nele) acompanham — "soldados", já pronto de beginBusDrag,
        // é o MESMO conjunto usado para escopar "originalLanes". Só os ramos
        // que não tocam NENHUM ponto do traçado do tronco continuam soltos,
        // "onde estão".
        (originalBranches || []).forEach(({ branch, path }) => {
          if (!soldados || !soldados.has(branch)) return;
          branch.path.forEach((p, i) => { p.x = path[i].x + dx; p.y = path[i].y + dy; });
        });
        bus.path.forEach((p, i) => { p.x = originalPath[i].x + dx; p.y = originalPath[i].y + dy; });
        originalTapNodes.forEach(({ node, x, y }) => { node.x = x + dx; node.y = y + dy; });
      } else {
        // "Como peça única" (padrão): capa, quebras e todos os ramos juntos.
        bus.path.forEach((p, i) => { p.x = originalPath[i].x + dx; p.y = originalPath[i].y + dy; });
        originalTapNodes.forEach(({ node, x, y }) => { node.x = x + dx; node.y = y + dy; });
        (originalBranches || []).forEach(({ branch, path }) => {
          branch.path.forEach((p, i) => { p.x = path[i].x + dx; p.y = path[i].y + dy; });
        });
      }
      // Feixe de fios coberto pela capa (task #433) — ver
      // _busCollectLaneDragTargets/_busApplyLaneDrag. MODULAR: guarda
      // própria (ver comentário em beginBusDrag/"hitBranch", acima).
      if (typeof _busApplyLaneDrag === 'function') _busApplyLaneDrag(originalLanes, dx, dy);
      // SOLDA NO PONTO DE INSERÇÃO (task #480 — ver beginBusDrag, acima):
      // só existe quando um RAMO (não o tronco) foi o clicado — arrasta a
      // quebra do pedaço-PAI que foi garantida/inserida ali, pelo MESMO
      // delta do ramo, mantendo os dois soldados nesse ponto.
      if (weldTarget) {
        weldTarget.point.x = weldTarget.original.x + dx;
        weldTarget.point.y = weldTarget.original.y + dy;
      }
      return;
    }

    if (this._draggingBusVertex) {
      const {
        bus, index, branch, original, laneTargets, weldTarget,
      } = this._draggingBusVertex;
      const snapped = snapToWorldGrid(worldPos);
      // MUTA o ponto existente (x/y), nunca troca o OBJETO por um novo
      // (task #487 — usuário: "a capa amarela está indo junto sempre, mas
      // os terminais 'em baixo' se desprendem" numa 2ª tentativa de
      // arrastar o mesmo círculo). "branch.path[index] = snapped" parecia
      // inofensivo — a CAPA é redesenhada a cada quadro a partir da
      // POSIÇÃO do ponto, então nunca notava a troca —, mas cada fio
      // interno "pertence" a um vértice por um identificador estável
      // (ponto._vid, ver _busVertexId/task #485/#37), preso ao OBJETO em
      // si, não à posição. Substituir o objeto a cada quadro do arrasto
      // fazia o vértice "nascer de novo" sem "_vid" nenhum; no arrasto
      // SEGUINTE (beginBusVertexDrag chamado outra vez, agora sobre esse
      // objeto novo), _busCollectBranchVertexTargets perguntava por um
      // "_vid" que o objeto não tinha (ganhava um, na hora, mas um
      // DIFERENTE do que os fios já carregavam desde que nasceram) — a
      // lista de pertencimento dava zero fios, e nada mais acompanhava o
      // vértice, mesmo a capa continuando a seguir (ela nunca dependeu de
      // identidade nenhuma). Mutando x/y do MESMO objeto, o "_vid" (e
      // qualquer outra coisa pendurada nele, como "_weldParentPoint" de um
      // ramo-filho soldado bem ali) sobrevive a quantos arrastos forem.
      const alvo = branch ? branch.path[index] : bus.path[index];
      alvo.x = snapped.x;
      alvo.y = snapped.y;
      // SOLDA NO PONTO DE INSERÇÃO (task #480 — ver beginBusVertexDrag,
      // acima): só existe quando o ponto arrastado é a ÂNCORA (índice 0) de
      // um ramo — arrasta a quebra do pedaço-PAI que foi garantida/inserida
      // ali, pelo MESMO deslocamento do ponto, mantendo os dois soldados.
      if (weldTarget) {
        const dxW = snapped.x - original.x;
        const dyW = snapped.y - original.y;
        weldTarget.point.x = weldTarget.original.x + dxW;
        weldTarget.point.y = weldTarget.original.y + dyW;
      }
      if (branch) {
        // Fios internos daquele ramo seguem pelo MESMO deslocamento,
        // recalculado do instantâneo original a cada quadro (nunca
        // acumulado) — mesma técnica do resto dos arrastos.
        if (laneTargets && typeof _busApplyBranchVertexDrag === 'function') {
          _busApplyBranchVertexDrag(laneTargets, snapped.x - original.x, snapped.y - original.y);
        }
      }
      // PONTO DE INSERÇÃO (task #476 — "deveria ser possível mover apenas o
      // ponto de inserção de um pedaço; é claro que os pedaços ligados a esse
      // ponto, por consequência, se moveriam também"). É para isso que a
      // quebra é criada ali: arrastá-la leva junto a ponta de cada pedaço que
      // nasce daquele ponto — e, com ela, tudo que estiver preso adiante.
      const dxV = snapped.x - original.x;
      const dyV = snapped.y - original.y;
      // Mesmo cuidado do "alvo" acima (task #487): muta o ponto 0 de cada
      // pedaço preso, nunca troca o objeto — preserva "_vid" dele (e a
      // referência de qualquer NETO soldado ali).
      (this._draggingBusVertex.presos || []).forEach(({ pedaco, ponto }) => {
        pedaco.path[0].x = ponto.x + dxV;
        pedaco.path[0].y = ponto.y + dyV;
      });
      if (this._draggingBusVertex.laneTargetsPonto && typeof _busApplyBranchVertexDrag === 'function') {
        _busApplyBranchVertexDrag(this._draggingBusVertex.laneTargetsPonto, dxV, dyV);
      }
      return;
    }

    if (this._groupDragging) {
      const { primary, isPrimaryNode, grabOffsetX, grabOffsetY, originals, nodeOriginals, wireOriginals } = this._groupDragging;
      // Um nó não tem "definition" (fase de grade própria) — encaixa "cru",
      // fase 0,0, igual ao arrasto de nó avulso (ver _draggingNode abaixo).
      const phase = isPrimaryNode ? { x: 0, y: 0 } : componentGridPhase(primary.definition);
      const anchor = snapToWorldGrid(
        { x: worldPos.x - grabOffsetX, y: worldPos.y - grabOffsetY },
        phase.x,
        phase.y,
      );
      const primaryOriginal = isPrimaryNode
        ? nodeOriginals.find((o) => o.node === primary)
        : originals.find((o) => o.obj === primary);
      const reto = shift ? encaixarAngulo({ x: 0, y: 0 }, { x: worldPos.x - grabOffsetX - primaryOriginal.x, y: worldPos.y - grabOffsetY - primaryOriginal.y }, 45, true) : null; // SHIFT: só em linha reta
      const dx = reto ? reto.x : anchor.x - primaryOriginal.x;
      const dy = reto ? reto.y : anchor.y - primaryOriginal.y;
      originals.forEach(({ obj, x, y }) => {
        obj.x = x + dx;
        obj.y = y + dy;
      });
      // Nós (GridNode) e quebras (wire.path) inteiramente "por dentro" do
      // grupo (ver beginGroupDrag) seguem pelo MESMO delta, recalculado do
      // instantâneo original a cada quadro — mesma técnica usada para os
      // componentes acima, evita acúmulo de erro.
      if (nodeOriginals) {
        nodeOriginals.forEach(({ node, x, y }) => { node.x = x + dx; node.y = y + dy; });
      }
      if (wireOriginals) {
        wireOriginals.forEach(({ wire, path }) => {
          wire.path = path.map((p) => ({ x: p.x + dx, y: p.y + dy }));
        });
      }
      return;
    }

    if (this._draggingNode) {
      const snapped = shift ? encaixarAngulo(this._draggingNode.originalPos, worldPos, 45, true) : snapToWorldGrid(worldPos);
      this._draggingNode.node.x = snapped.x;
      this._draggingNode.node.y = snapped.y;
      return;
    }

    if (this._draggingWireEdge) {
      const { wire, indices, originals, grabWorld, eixo } = this._draggingWireEdge;
      const dx = worldPos.x - grabWorld.x;
      const dy = worldPos.y - grabWorld.y;
      if (eixo) { // trecho deitado ou em pé: anda só de lado, com as duas pontas juntas
        const casa = snapToWorldGrid({ x: originals[0].x + dx, y: originals[0].y + dy });
        indices.forEach((idx, i) => { wire.path[idx] = { ...originals[i], [eixo]: casa[eixo] }; });
        return;
      }
      indices.forEach((idx, i) => {
        wire.path[idx] = snapToWorldGrid({ x: originals[i].x + dx, y: originals[i].y + dy });
      });
      return;
    }

    if (this._draggingWirePoint) {
      const { wire, index } = this._draggingWirePoint;
      const pontos = shift ? wire.worldPoints() : null; // SHIFT: alinha com os pontos vizinhos
      wire.path[index] = pontos ? encaixarEntre(pontos[index], pontos[index + 2], worldPos, 45, 14) : snapToWorldGrid(worldPos);
      return;
    }

    if (this._draggingBezierHandle) {
      // Move só a alça arrastada (índice 0..3 — ver bezierWorldHandles):
      // x1/y1 (extremidade 1), cx1/cy1 (alça 1), cx2/cy2 (alça 2), x2/y2
      // (extremidade 2) — SEM encaixe na grade (snapToWorldGrid): a curva é
      // uma anotação livre, não um componente elétrico, então soa mais
      // natural moldá-la em qualquer posição, como no Paint.NET.
      const { obj, index } = this._draggingBezierHandle;
      const current = effectiveBezierCurve(obj.definition, obj.curveOverride);
      const fieldsByIndex = [['x1', 'y1'], ['cx1', 'cy1'], ['cx2', 'cy2'], ['x2', 'y2']];
      const [fx, fy] = fieldsByIndex[index];
      // SHIFT: de 15 em 15 graus — a extremidade em relação à outra, a alça em relação à extremidade dela.
      const [rx, ry] = fieldsByIndex[[3, 0, 3, 0][index]];
      const alvo = shift ? encaixarAngulo({ x: obj.x + current[rx], y: obj.y + current[ry] }, worldPos, 15) : worldPos;
      const localX = alvo.x - obj.x;
      const localY = alvo.y - obj.y;
      obj.curveOverride = { ...current, [fx]: localX, [fy]: localY };
      return;
    }

    if (!this._dragging) return;
    const { object, grabOffsetX, grabOffsetY, originalX, originalY } = this._dragging;
    if (shift) { // SHIFT: só em linha reta a partir de onde estava
      const d = encaixarAngulo({ x: 0, y: 0 }, { x: worldPos.x - grabOffsetX - originalX, y: worldPos.y - grabOffsetY - originalY }, 45, true); object.x = originalX + d.x; object.y = originalY + d.y; return;
    }
    const phase = componentGridPhase(object.definition);
    const anchor = snapToWorldGrid(
      { x: worldPos.x - grabOffsetX, y: worldPos.y - grabOffsetY },
      phase.x,
      phase.y,
    );
    object.x = anchor.x;
    object.y = anchor.y;
  }

  /**
   * Rede de segurança do "empréstimo" da ferramenta "Selecionar" (task #451).
   * O corpo de verdade está em _onPointerUpInner; aqui só se garante que
   * _maybeReturnToSelect() aconteça em TODOS os caminhos de saída, inclusive
   * naqueles que devolviam cedo sem chamá-la (arrasto de nó, que termina
   * dentro de maybeConfirmNodeOverlap, e o caso de soltar o botão sem nenhum
   * arrasto ter começado de fato). Era por isso que, depois de mover algo
   * começando pela "Selecionar", a barra ficava presa em "Mover componente"
   * em vez de voltar sozinha — bug relatado pelo usuário.
   */
  onPointerUp(worldPos, engine, e) {
    try {
      this._onPointerUpInner(worldPos, engine, e);
    } finally {
      this._maybeReturnToSelect();
    }
  }

  _onPointerUpInner(worldPos, engine) {
    if (this._draggingBus) {
      this._draggingBus = null;
      this._maybeReturnToSelect();
      return;
    }

    if (this._draggingBusVertex) {
      this._draggingBusVertex = null;
      this._maybeReturnToSelect();
      return;
    }

    if (this._groupDragging) {
      // Sem verificação de colisão para o grupo inteiro (manter simples) —
      // se a posição final colidir com algo, o usuário pode reajustar
      // manualmente depois; desfazer (Ctrl+Z) também resolve isso de uma vez.
      const { originals, nodeOriginals } = this._groupDragging;
      this._groupDragging = null;
      rerotearAoMover(engine, [...originals.map((o) => o.obj), ...(nodeOriginals || []).map((o) => o.node)]);
      this._maybeReturnToSelect();
      return;
    }

    if (this._draggingNode) {
      const { node, originalPos } = this._draggingNode;
      this._draggingNode = null;
      // Soltou o nó bem em cima de outro já existente: pergunta se é para
      // ligá-los (fundir os dois num só) ou não (nesse caso, volta para a
      // posição de antes do arrasto — ver maybeConfirmNodeOverlap).
      maybeConfirmNodeOverlap(engine, node, originalPos);
      return;
    }

    if (this._draggingWireEdge) {
      const { wire } = this._draggingWireEdge; const pontos = wire.worldPoints();
      if (pontos) wire.path = Roteador.limpar(pontos).slice(1, -1); // quebras que ficaram no meio de uma reta (ou em cima da ponta) saem
      this._draggingWireEdge = null;
      this._maybeReturnToSelect();
      return;
    }

    if (this._draggingWirePoint) {
      this._draggingWirePoint = null;
      this._maybeReturnToSelect();
      return;
    }

    if (this._draggingBezierHandle) {
      this._draggingBezierHandle = null;
      this._maybeReturnToSelect();
      return;
    }

    if (!this._dragging) return;
    const { object, originalX, originalY } = this._dragging;

    if (componentOverlapsAt(engine, object.definition, object.x, object.y, object)) {
      // posição final colide com terminais de outro componente: volta para onde estava
      object.x = originalX;
      object.y = originalY;
    }
    this._dragging = null;
    if (object.x !== originalX || object.y !== originalY) rerotearAoMover(engine, [object]);
    this._maybeReturnToSelect();
  }

  onClick(worldPos, engine) {
    // Só chega aqui quando onPointerDown não pegou nenhum componente nem uma
    // quebra de fio (senão o gesto vira arrasto, sem disparar clique):
    // clicar fora desmarca.
    if (!hitTestPlacedComponent(engine, worldPos.x, worldPos.y)) {
      this._setSelectedObject(null);
    }
  }

  onDoubleClick(worldPos, engine) { abrirInformacoes(worldPos, engine); }

  onKeyDown(e, engine) {
    const activeTag = document.activeElement && document.activeElement.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return false;

    if (e.key === 'Delete') {
      const multi = multiSelectionArray(engine);
      // Segunda condição (multi.length === 1 && ... instanceof BusBundleObject):
      // um barramento SOZINHO selecionado (clique direto no traço — ver
      // "clickedBus", onPointerDown, acima) entra na seleção múltipla mesmo
      // sendo só 1 item (this._selectedObject nunca é setado para um
      // barramento, só para CustomComponentObject) — sem isto, apertar
      // Delete com só um barramento selecionado não caía em NENHUM dos
      // ramos abaixo (nem "_selectedObject", nem "nó sozinho") e não fazia
      // nada. Não altera o limiar ">1" para os outros casos (nó/componente
      // sozinhos continuam pelos próprios ramos de sempre, mais abaixo).
      if ((multi.length > 1 || (multi.length === 1 && typeof BusBundleObject !== 'undefined' && multi[0] instanceof BusBundleObject)) && !this._groupDragging) {
        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção múltipla excluída');
        // A seleção múltipla agora pode incluir nós (GridNode) e barramentos
        // (BusBundleObject) além de componentes (ver getMultiSelection) —
        // cada tipo tem sua própria rotina de remoção (um barramento usa
        // dismantleBusBundle, que devolve os fios membros ao normal antes de
        // remover o traço grosso — ver comentário igual em main.js, menu de
        // botão direito "Excluir").
        multi.forEach((o) => {
          if (o instanceof GridNode) deleteNodeAndConnectedWires(engine, o, false);
          else if (typeof BusBundleObject !== 'undefined' && o instanceof BusBundleObject) dismantleBusBundle(engine, o);
          else deletePlacedComponent(engine, o, false);
        });
        clearMultiSelection(engine);
        this._selectedObject = null;
        return true;
      }
      if (this._selectedObject && !this._dragging) {
        deletePlacedComponent(engine, this._selectedObject);
        this._selectedObject = null; // já foi removido do engine: não há mais o que desmarcar
        clearMultiSelection(engine);
        return true;
      }
      // Um único nó selecionado sozinho (ver findSelectedNode/selectNode):
      // com exatamente 2 ramos, funde os dois fios (mesma ação de "Remover
      // apenas o nó" no menu de botão direito); com 1 ou 3+ ramos, apaga o
      // nó e todos os fios ligados a ele.
      const selectedNode = findSelectedNode(engine);
      if (selectedNode && !this._draggingNode) {
        if (nodeBranchCount(engine, selectedNode) === 2) {
          mergeNodeWires(engine, selectedNode);
        } else {
          deleteNodeAndConnectedWires(engine, selectedNode);
        }
        return true;
      }
      const wire = findSelectedWire(engine);
      if (wire && !this._draggingWirePoint && !this._draggingWireEdge) {
        deleteWireAndOrphanNodes(engine, wire);
        return true;
      }
      return false;
    }

    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'c') {
      if (copySelectionToClipboard(this, engine)) return true;
      return false;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'x') {
      if (cutSelectionToClipboard(this, engine)) { this._selectedObject = null; return true; }
      return false;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'v') {
      // Antes de colar, tenta puxar o que estiver na área de transferência
      // DE VERDADE do sistema (ver syncClipboardFromSystemClipboard) — é
      // assim que um Ctrl+C feito numa OUTRA aba (com a página do projeto
      // carregada lá também) aparece aqui. É assíncrono (a Clipboard API só
      // funciona por Promise), então a colagem em si acontece um instante
      // depois, quando a Promise resolver — por isso o "true" aqui embaixo
      // já garante que o navegador não trate o Ctrl+V (ex.: colar texto num
      // campo por baixo), independente do resultado da sincronização.
      syncClipboardFromSystemClipboard().then(() => {
        const pasted = pasteClipboard(engine);
        if (pasted && pasted.length) {
          // A seleção inclui os NÓS novos também (pasted.pastedNodes — ver
          // pasteClipboard), senão arrastar o grupo recém-colado moveria só os
          // componentes, deixando os nós parados (esticando o fio entre eles).
          setMultiSelection(engine, [...pasted, ...(pasted.pastedNodes || [])]);
          this._setSelectedObject(pasted.length === 1 ? pasted[0] : null);
        }
      });
      return true;
    }

    if (e.key !== 'Escape') return false;

    if (this._draggingNode) {
      const { node, originalPos } = this._draggingNode;
      node.x = originalPos.x;
      node.y = originalPos.y;
      this._draggingNode = null;
      return true;
    }
    if (this._draggingWireEdge) {
      this._draggingWireEdge.wire.path = this._draggingWireEdge.pathAntes;
      this._draggingWireEdge = null;
      this._maybeReturnToSelect();
      return true;
    }
    if (this._draggingWirePoint) {
      const { wire, index, originalPoint } = this._draggingWirePoint;
      wire.path[index] = originalPoint;
      this._draggingWirePoint = null;
      this._maybeReturnToSelect();
      return true;
    }
    if (this._draggingBezierHandle) {
      const { obj, original } = this._draggingBezierHandle;
      obj.curveOverride = original;
      this._draggingBezierHandle = null;
      this._maybeReturnToSelect();
      return true;
    }
    if (this._dragging) {
      const { object, originalX, originalY } = this._dragging;
      object.x = originalX;
      object.y = originalY;
      this._dragging = null;
      this._maybeReturnToSelect();
      return true;
    }
    if (this._groupDragging) {
      this._groupDragging.originals.forEach(({ obj, x, y }) => { obj.x = x; obj.y = y; });
      (this._groupDragging.nodeOriginals || []).forEach(({ node, x, y }) => { node.x = x; node.y = y; });
      (this._groupDragging.wireOriginals || []).forEach(({ wire, path }) => { wire.path = path.map((p) => ({ ...p })); });
      this._groupDragging = null;
      this._maybeReturnToSelect();
      return true;
    }
    if (multiSelectionArray(engine).length > 0) {
      clearMultiSelection(engine);
      this._setSelectedObject(null);
      return true;
    }
    if (this._selectedObject) {
      this._setSelectedObject(null);
      return true;
    }
    if (findSelectedWire(engine)) {
      deselectAllWires(engine);
      return true;
    }
    return false;
  }

  /**
   * Cursor sobre o canvas: "cruz" em cima de um componente, ou em cima de
   * qualquer parte arrastável do fio selecionado — tanto uma quebra (vértice)
   * quanto o próprio traço do fio entre dois pontos (aresta); "mão" no resto.
   */
  cursorFor(engine) {
    if (this._dragging || this._draggingWirePoint || this._draggingWireEdge || this._draggingBusVertex) return 'crosshair';

    const selectedWire = findSelectedWire(engine);
    if (selectedWire) {
      const overBreakpoint = hitTestWireBreakpoint(selectedWire, this.pointerWorld.x, this.pointerWorld.y) !== null;
      const overWire = findWireAt(engine, this.pointerWorld.x, this.pointerWorld.y) === selectedWire;
      if (overBreakpoint || overWire) return 'crosshair';
    }

    const hovered = hitTestPlacedComponent(engine, this.pointerWorld.x, this.pointerWorld.y);
    return hovered ? 'crosshair' : 'grab';
  }

  renderGhost(ctx, camera, engine) {
    if (this._dragging) {
      const { object } = this._dragging;
      const blocked = componentOverlapsAt(engine, object.definition, object.x, object.y, object);
      if (blocked) {
        // realça em vermelho por cima, indicando que essa posição não pode ser soltada aqui
        drawComponentShape(ctx, camera, object.definition, object.x, object.y, { alpha: 0.9, ghost: false, blocked: true });
      }
      return;
    }

    // fora do arrasto: clareia levemente o componente sob o cursor, indicando que é possível movê-lo
    const hovered = hitTestPlacedComponent(engine, this.pointerWorld.x, this.pointerWorld.y);
    if (hovered) this._renderHoverHighlight(ctx, camera, hovered);
  }

  _renderHoverHighlight(ctx, camera, obj) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    for (const b of componentBoxes(obj.definition, obj)) {
      const left = (obj.x + b.x) * camera.scale + camera.x;
      const top = (obj.y + b.y) * camera.scale + camera.y;
      ctx.fillRect(left, top, b.width * camera.scale, b.height * camera.scale);
    }
    ctx.restore();
  }
}

const SELECT_TOOL_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="20" height="20">
    <path d="M5 3l5.5 15.5 2.2-6.3 6.3-2.2z" fill="none" stroke="#e8a33d" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
  </svg>`;

// Distância (em pixels de tela) para diferenciar um clique de um arrasto de verdade.
const SELECT_DRAG_THRESHOLD = 5;

/* ------------------------------------------------------------------------
 * Seleção MÚLTIPLA (grade principal): um grupo de componentes
 * (CustomComponentObject) E/OU nós (GridNode) selecionados ao mesmo tempo,
 * via retângulo de seleção ("Selecionar", com o mouse) ou Shift/Ctrl+clique
 * (adiciona/remove um de cada vez). Fios ficam de fora (seleção de fio
 * continua sendo sempre um único fio por vez — ver findSelectedWire).
 * Guardado em engine._multiSelected (um Set) — junto com this._selectedObject
 * de cada ferramenta (que continua sendo só "o único COMPONENTE selecionado",
 * quando só há um, e nunca um nó). Reaproveita o MESMO flag .selected de
 * sempre (CustomComponentObject e GridNode já desenham um destaque quando
 * .selected é true), então marcar vários objetos como selecionados ao mesmo
 * tempo já funciona visualmente sem mudar nada no desenho. Consumidores que
 * só fazem sentido para componentes (copiar/recortar/colar — ver
 * copySelectionToClipboard/cutSelectionToClipboard) filtram os nós fora na
 * hora de usar a seleção; excluir (tecla Delete, menu de botão direito) e
 * arrastar (beginGroupDrag) tratam os dois tipos.
 * ------------------------------------------------------------------------ */
function getMultiSelection(engine) {
  if (!engine._multiSelected) engine._multiSelected = new Set();
  return engine._multiSelected;
}

function multiSelectionArray(engine) {
  return Array.from(getMultiSelection(engine));
}

function clearMultiSelection(engine) {
  const set = getMultiSelection(engine);
  set.forEach((o) => { o.selected = false; });
  set.clear();
}

function setMultiSelection(engine, list) {
  clearMultiSelection(engine);
  const set = getMultiSelection(engine);
  list.forEach((o) => {
    o.selected = true;
    set.add(o);
  });
}

/**
 * Ctrl+A ("selecionar tudo") — pedido do usuário: deve selecionar tudo que
 * estiver na grade/modo de visualização ativo, e NUNCA disparar a seleção
 * de TEXTO nativa do navegador (ex.: rótulos dos botões da barra lateral/
 * inferior/superior) — ver o guarda em engine.js (só chama isto quando o
 * foco não está num campo de formulário, e sempre com e.preventDefault()
 * antes). Reúne todo componente/nó/barramento de nível TOPO (nunca membros
 * escondidos dentro de "Montar componente"/"Barramento" — mesmo critério de
 * isHiddenByCompositeGroup) em uma seleção múltipla só, do jeito que a
 * ferramenta "Selecionar" já entende (ver SelectComponentTool/
 * MoveComponentTool.onKeyDown, Delete).
 */
function selectAllSelectableObjects(engine) {
  const all = [];
  engine.objects.forEach((obj) => {
    if (isHiddenByCompositeGroup(obj, engine)) return;
    if (obj instanceof CustomComponentObject) all.push(obj);
    else if (obj instanceof GridNode) all.push(obj);
    else if (typeof BusBundleObject !== 'undefined' && obj instanceof BusBundleObject) all.push(obj);
  });
  setMultiSelection(engine, all);
  if (typeof deselectAllWires === 'function') deselectAllWires(engine);
  engine.requestRender('select-all');
  return all;
}

/** Retângulo normalizado (x/y = canto superior esquerdo) entre dois pontos do mundo. */
function normalizeWorldRect(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

/** true se a caixa delimitadora do componente (ver componentBoxes) intersecta o retângulo (ambos em coordenadas do mundo). */
function componentIntersectsRect(obj, rect) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of componentBoxes(obj.definition, obj)) {
    minX = Math.min(minX, obj.x + b.x);
    minY = Math.min(minY, obj.y + b.y);
    maxX = Math.max(maxX, obj.x + b.x + b.width);
    maxY = Math.max(maxY, obj.y + b.y + b.height);
  }
  return minX <= rect.x + rect.width && maxX >= rect.x && minY <= rect.y + rect.height && maxY >= rect.y;
}

/** true se o ponto (x, y), em coordenadas do mundo, cai dentro do retângulo (usado para nós/GridNode no marquee — um nó é só um ponto, sem "caixa"). */
function pointInWorldRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

/**
 * true se a caixa delimitadora do TRAÇADO de um barramento (BusBundleObject,
 * bus-component.js — "this.path", uma lista de pontos, não uma caixa
 * width/height como um componente comum) intersecta o retângulo do marquee.
 * Pedido do usuário: "não está sendo possível selecioná-lo com o retângulo
 * de seleção. Ele deve ser selecionável e excluível como qualquer
 * componente" — antes, o marquee só coletava CustomComponentObject/GridNode
 * (ver "found", abaixo), então um barramento nunca entrava na seleção
 * múltipla por retângulo nenhuma, por mais que o traço estivesse bem dentro
 * da área arrastada.
 */
function busBundleIntersectsRect(bundle, rect) {
  const path = bundle && bundle.path;
  if (!path || !path.length) return false;
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const p of path) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  return minX <= rect.x + rect.width && maxX >= rect.x && minY <= rect.y + rect.height && maxY >= rect.y;
}

/**
 * true se a caixa delimitadora do TRAÇADO de um fio (WireObject.worldPoints())
 * intersecta o retângulo do marquee — pedido do usuário: fios pegos pela
 * seleção retangular não ficavam destacados (mesmo entrando de fato na
 * seleção múltipla de tudo mais — componente/nó/barramento). Causa raiz:
 * o marquee (ver "found", onPointerUp mais abaixo) nunca testava fio nenhum
 * pra começo de conversa — nem entrava na seleção múltipla.
 */
function wireIntersectsRect(wire, rect) {
  const pts = (typeof wire.worldPoints === 'function' && wire.worldPoints()) || [];
  if (!pts.length) return false;
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  return minX <= rect.x + rect.width && maxX >= rect.x && minY <= rect.y + rect.height && maxY >= rect.y;
}

/* ------------------------------------------------------------------------
 * Copiar/recortar/colar (grade principal): Ctrl+C/Ctrl+X/Ctrl+V, agindo
 * sobre a seleção atual — múltipla (marquee/Shift+clique) OU o único
 * componente selecionado por "Selecionar"/"Mover componente". A "área de
 * transferência" é window._gridClipboard, em memória — mas Copiar/Recortar
 * TAMBÉM manda uma cópia serializada para a área de transferência DE VERDADE
 * do sistema operacional (navigator.clipboard, ver mais abaixo), e Colar lê
 * de lá primeiro: é assim que colar funciona entre DUAS ABAS diferentes com
 * a página do projeto aberta (cada aba tem seu próprio window._gridClipboard
 * isolado, mas o clipboard do sistema é o mesmo para as duas). Cada item
 * colado é uma instância NOVA (mesma definição/modelo compartilhado do
 * original — igual a inserir de novo pela barra lateral), deslocada um
 * pouco a cada Ctrl+V sucessivo, para não empilhar exatamente em cima.
 * ------------------------------------------------------------------------ */
const GRID_PASTE_STEP = 30; // deslocamento (unidades do mundo) a cada colagem sucessiva

/**
 * Marca (dentro do JSON mandado pra área de transferência do sistema) que
 * este texto é uma cópia de componentes deste projeto — sem isso, colar
 * (Ctrl+V) depois de copiar um texto qualquer de outro programa (ou de outra
 * aba/site) tentaria interpretá-lo como um recorte de componentes, e ia
 * falhar (ou pior, colar lixo). Some/versão só por precaução, caso o formato
 * precise mudar no futuro.
 */
const SYSTEM_CLIPBOARD_MARKER = 'schematics-grid-clipboard';
const SYSTEM_CLIPBOARD_VERSION = 1;

// Desabilitado por enquanto: rodando por "file://" (sem servidor), o
// navegador pede permissão de área de transferência (navigator.clipboard)
// toda vez que syncClipboardFromSystemClipboard() é chamado — inclusive só
// de abrir o menu de botão direito (ver main.js), incomodando mesmo pra
// quem nunca vai colar em outra aba. Com a flag em false,
// writeClipboardToSystemClipboard/syncClipboardFromSystemClipboard não
// tocam mais em navigator.clipboard (retornam na hora) — copiar/recortar/
// colar dentro da MESMA aba continuam funcionando normalmente (não dependem
// disso), só colar em OUTRA aba fica sem efeito. Reative voltando isto pra
// true, se um jeito de evitar o aviso for encontrado (ex.: servindo por
// http:// em vez de file://).
//
// v0.193 — pedido do usuário: copiar/recortar/colar entre ABAS "usando
// recursos do próprio app, para não depender do navegador". Em vez da área
// de transferência do sistema (navigator.clipboard, que pede permissão em
// file://), o recorte vai para o armazenamento local do próprio app
// (localStorage, chave APP_CLIPBOARD_KEY) — compartilhado por todas as abas
// do app abertas no mesmo navegador, sem pedir nada a ninguém. A outra aba é
// avisada na hora pelo evento "storage" (ver ouvinte logo abaixo).
const CROSS_TAB_CLIPBOARD_ENABLED = true;
const APP_CLIPBOARD_KEY = 'rele-area-transferencia';

function _readAppClipboardText() {
  try { return window.localStorage ? window.localStorage.getItem(APP_CLIPBOARD_KEY) : null; } catch (err) { return null; }
}

/** Lê o recorte guardado pelo app (de qualquer aba) e aplica se for novo. Síncrono — usado também para habilitar o "Colar" do menu. */
function syncClipboardFromAppStorage() {
  const text = _readAppClipboardText();
  if (!text || text === _lastSystemClipboardText) return false;
  let payload;
  try { payload = JSON.parse(text); } catch (err) { return false; }
  if (!payload || payload.marker !== SYSTEM_CLIPBOARD_MARKER) return false;
  _lastSystemClipboardText = text;
  applySystemClipboardPayload(payload);
  window._gridPasteCount = 0;
  return true;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== APP_CLIPBOARD_KEY) return;
    if (syncClipboardFromAppStorage() && typeof notificationCenter !== 'undefined' && notificationCenter) {
      notificationCenter.notify('Recorte copiado em outra aba disponível — Ctrl+V (ou botão direito → Colar) cola aqui.');
    }
  });
}

// Último texto que ESTA aba já escreveu ou já leu da área de transferência
// do sistema — usado só para saber se o conteúdo de lá é "novo" (veio de
// outra aba, ou foi copiado de novo nesta mesma) ou é o mesmo de sempre; só
// quando é novo o contador de deslocamento sucessivo (_gridPasteCount) é
// reiniciado, senão colar repetidamente (Ctrl+V, Ctrl+V, Ctrl+V...) sempre
// leria "de novo" o mesmo texto do sistema e nunca avançaria o deslocamento,
// empilhando tudo exatamente em cima.
let _lastSystemClipboardText = null;

/**
 * Serializa o conteúdo atual de window._gridClipboard/_gridClipboardNodes/
 * _gridClipboardWires (tudo já 100% JSON-compatível: números, strings,
 * objetos simples — nenhuma função, nem em "definition", cujo drawScript já
 * é guardado como STRING) num texto único, pra mandar pra área de
 * transferência de verdade do sistema. Guarda o "id" de cada definição (pra
 * tentar reaproveitar a MESMA definição já registrada na aba de destino —
 * assim ela compartilha o modelo, igual a um colar normal dentro da mesma
 * aba) e a definição inteira também, como reserva, caso a aba de destino não
 * tenha esse componente (ex.: um componente customizado carregado só numa
 * sessão específica).
 */
function buildSystemClipboardPayload() {
  return {
    marker: SYSTEM_CLIPBOARD_MARKER,
    version: SYSTEM_CLIPBOARD_VERSION,
    items: (window._gridClipboard || []).map((item) => ({
      ...item,
      definitionId: item.definition ? item.definition.id : null,
      definition: item.definition || null,
    })),
    nodes: window._gridClipboardNodes || [],
    wires: window._gridClipboardWires || [],
  };
}

/**
 * Manda o clipboard atual (ver buildSystemClipboardPayload) pra área de
 * transferência DE VERDADE do sistema — chamado depois de Copiar/Recortar.
 * Best-effort de propósito: a Clipboard API pode não estar disponível (ex.:
 * navegador antigo) ou a permissão pode ser negada silenciosamente (comum em
 * páginas abertas por "file://", sem servidor) — em qualquer um desses
 * casos, copiar/recortar continuam funcionando normalmente DENTRO da mesma
 * aba (que já não depende disso, ver window._gridClipboard), só colar em
 * OUTRA aba que não funcionaria.
 */
async function writeClipboardToSystemClipboard() {
  if (!CROSS_TAB_CLIPBOARD_ENABLED) return;
  // v0.193: armazenamento do próprio app (ver APP_CLIPBOARD_KEY), não o do sistema.
  let text = null;
  try {
    text = JSON.stringify(buildSystemClipboardPayload());
    window.localStorage.setItem(APP_CLIPBOARD_KEY, text);
    _lastSystemClipboardText = text; // já é "conhecido" por esta aba — Ctrl+V logo em seguida não conta como "novidade"
  } catch (err) {
    // Recorte grande demais para o armazenamento, ou armazenamento bloqueado:
    // copiar/colar nesta aba continua funcionando; só a outra aba não recebe.
    if (text && typeof notificationCenter !== 'undefined' && notificationCenter) {
      notificationCenter.notify('Copiado nesta aba. Não deu para deixar disponível para as outras abas (recorte grande demais para o armazenamento do navegador).');
    }
  }
}

/**
 * Reconstrói window._gridClipboard/_gridClipboardNodes/_gridClipboardWires a
 * partir de um payload lido da área de transferência do sistema (ver
 * buildSystemClipboardPayload) — chamado só quando esse conteúdo é
 * considerado "novo" (ver syncClipboardFromSystemClipboard). Cada item tenta
 * reaproveitar a definição JÁ REGISTRADA nesta aba (componentCatalogById,
 * main.js — mesmo "id" de fábrica ou de um componente carregado/editado
 * aqui), pra colar aqui compartilhar o modelo normalmente (rotação futura do
 * editor, etc.); só cai pra definição EMBUTIDA no próprio payload se esta
 * aba não conhecer esse componente (ex.: um componente customizado que só
 * existe na sessão da aba de origem) — nesse caso o colado ainda funciona
 * (desenha, simula), só não fica "ligado" a nenhum botão da barra lateral
 * daqui.
 */
function applySystemClipboardPayload(payload) {
  const catalogById = typeof componentCatalogById !== 'undefined' ? componentCatalogById : null;
  window._gridClipboard = (payload.items || []).map((item) => {
    // O modelo do catálogo está sempre sem giro: o giro da peça copiada é reaplicado aqui.
    const doCatalogo = catalogById && item.definitionId ? catalogById.get(item.definitionId) : null;
    const resolved = doCatalogo ? rotateComponentDefinition(doCatalogo, item.rotationSteps || 0) : item.definition;
    return { ...item, definition: resolved };
  }).filter((item) => !!item.definition);
  window._gridClipboardNodes = Array.isArray(payload.nodes) ? payload.nodes : [];
  window._gridClipboardWires = Array.isArray(payload.wires) ? payload.wires : [];
}

/**
 * Lê a área de transferência do sistema e, se for um recorte deste projeto
 * (ver SYSTEM_CLIPBOARD_MARKER) E for diferente do último texto já
 * conhecido por esta aba (ver _lastSystemClipboardText), aplica esse
 * conteúdo por cima de window._gridClipboard — é assim que colar (Ctrl+V ou
 * o "Colar" do menu de botão direito) enxerga o que foi copiado em OUTRA
 * aba. Chamado antes de toda colagem; sempre resolve (nunca rejeita) — se a
 * leitura falhar (sem permissão, API ausente, texto não é um recorte deste
 * projeto), simplesmente não mexe em nada, e colar segue usando o que já
 * estava em window._gridClipboard (o último copiado/recortado NESTA aba).
 */
async function syncClipboardFromSystemClipboard() {
  if (!CROSS_TAB_CLIPBOARD_ENABLED) return;
  // v0.193: lê do armazenamento do próprio app (ver syncClipboardFromAppStorage) — sem pedir permissão ao navegador.
  syncClipboardFromAppStorage();
}

/**
 * Alvos de copiar/recortar/excluir: a seleção múltipla, se houver (pode
 * incluir componentes E nós — ver getMultiSelection); senão só o
 * "selecionado" único da ferramenta (tool._selectedObject, sempre um
 * componente).
 */
function selectionTargets(tool, engine) {
  const multi = multiSelectionArray(engine);
  if (multi.length > 0) return multi;
  return tool && tool._selectedObject ? [tool._selectedObject] : [];
}

/**
 * Nós (GridNode) que fazem parte da mesma "ilha" de fiação da seleção
 * copiada/recortada — ex.: um ponto de ramificação (Y) entre dois
 * componentes copiados, ou uma cadeia de vários nós em série entre eles.
 * Calculado por PONTO FIXO: começa vazio e vai crescendo enquanto achar um
 * fio que liga um nó ainda de fora a algo já incluído (um componente
 * copiado OU um nó já incluído) — cobre uma cadeia de nós de qualquer
 * tamanho, não só um nó sozinho. Um nó com um fio saindo para um
 * componente que NÃO está sendo copiado continua incluído mesmo assim
 * (só aquele fio específico fica de fora, ver internalWiresForClipboard) —
 * mesma ideia de "um fio com uma ponta fora da seleção fica de fora", só
 * que agora aplicada nó a nó, não só componente a componente.
 */
function nodesForClipboard(engine, targets) {
  const wires = engine.objects.filter((o) => o instanceof WireObject);
  const targetSet = new Set(targets);
  const included = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    for (const w of wires) {
      const fromAnchored = (w.fromObject && targetSet.has(w.fromObject)) || (w.fromNode && included.has(w.fromNode));
      const toAnchored = (w.toObject && targetSet.has(w.toObject)) || (w.toNode && included.has(w.toNode));
      if (fromAnchored && w.toNode && !included.has(w.toNode)) { included.add(w.toNode); changed = true; }
      if (toAnchored && w.fromNode && !included.has(w.fromNode)) { included.add(w.fromNode); changed = true; }
    }
  }
  return Array.from(included);
}

/**
 * Referência de UMA ponta de fio dentro da área de transferência: um
 * componente copiado (kind:'component', índice em "targets") ou um nó
 * copiado (kind:'node', índice em "nodesList") — null se a ponta não está
 * dentro do escopo desta cópia (um componente OU nó de fora, ver
 * nodesForClipboard). "terminalId" só se aplica a "component".
 */
function clipboardEndpointRef(targetIndex, nodeIndex, object, terminalId, node) {
  const index = node ? nodeIndex.get(node) : targetIndex.get(object);
  if (index === undefined) return null;
  return node ? { kind: 'node', index } : { kind: 'component', index, terminalId };
}

/**
 * Fios INTERNOS à seleção copiada/recortada: as DUAS pontas dentro do
 * escopo desta cópia (um componente de "targets" OU um nó de "nodesList",
 * ver nodesForClipboard — inclui, portanto, fios entre dois componentes,
 * entre um componente e um nó, e entre dois nós). Sem isto, colar vários
 * componentes ligados entre si (direto, ou através de um ponto de
 * ramificação) perdia essa ligação — o fio ficava "pendurado" na ponta
 * original, que nem existe mais depois de colar num lugar novo, e na
 * prática só sumia. Guarda cada ponta pela POSIÇÃO dentro de "targets"/
 * "nodesList" (não pela referência do objeto, que não sobrevive ao colar)
 * — reconstruído em pasteClipboard/pasteClipboardAt, ligando as instâncias/
 * nós NOVOS nessa mesma posição. Um fio com uma ponta fora do escopo (ligando
 * a outro componente/nó que não foi copiado) fica de fora de propósito: não
 * tem como "adivinhar" a que ele deveria se ligar no destino.
 */
function internalWiresForClipboard(engine, targets, nodesList) {
  const wires = engine.objects.filter((o) => o instanceof WireObject);
  const targetIndex = new Map(targets.map((o, i) => [o, i]));
  const nodeIndex = new Map(nodesList.map((n, i) => [n, i]));
  const wiresOut = [];
  for (const w of wires) {
    const from = clipboardEndpointRef(targetIndex, nodeIndex, w.fromObject, w.fromTerminalId, w.fromNode);
    const to = clipboardEndpointRef(targetIndex, nodeIndex, w.toObject, w.toTerminalId, w.toNode);
    if (!from || !to) continue; // alguma ponta não está dentro do escopo desta cópia
    wiresOut.push({ from, to, path: w.path.map((p) => ({ x: p.x, y: p.y })), label: w.label || null });
  }
  return wiresOut;
}

/**
 * Um componente na área de transferência: modelo, posição, giro e tudo que é
 * só desta instância (ver CAMPOS_DA_INSTANCIA). O nome vai junto — inclusive o
 * número automático: a cópia de "Relé 2" continua "Relé 2".
 */
function clipboardItem(o) {
  return copiarCamposDaInstancia(o, {
    definition: o.definition,
    x: o.x,
    y: o.y,
    rotationSteps: o.rotationSteps || 0,
    autoNumber: typeof o._autoNumber === 'number' ? o._autoNumber : null,
  });
}

/** Instância nova a partir de um item da área de transferência, deslocada de (dx, dy). */
function pasteClipboardItem(engine, item, dx, dy) {
  const obj = new CustomComponentObject(
    item.definition, item.x + dx, item.y + dy, item.rotationSteps || 0,
    typeof item.autoNumber === 'number' ? item.autoNumber : nextAutoLabelNumber(engine, item.definition.name),
  );
  copiarCamposDaInstancia(item, obj);
  engine.add(obj);
  applyGateVoltageSyncIfEnabled(engine, obj);
  return obj;
}

function copySelectionToClipboard(tool, engine) {
  // Copiar/recortar só faz sentido para componentes (um nó avulso não é uma
  // "peça" com definição própria para colar depois) — nós presentes na
  // seleção múltipla atual (ver getMultiSelection) ficam de fora AQUI, mas
  // qualquer nó que faça parte da fiação entre os componentes copiados
  // entra de qualquer jeito, via nodesForClipboard logo abaixo.
  const targets = selectionTargets(tool, engine).filter((o) => o instanceof CustomComponentObject);
  if (targets.length === 0) return false;
  const nodesList = nodesForClipboard(engine, targets);
  window._gridClipboard = targets.map(clipboardItem);
  // Posição de cada nó incluído (ver nodesForClipboard) — reconstruído como
  // um GridNode novo em pasteClipboardWires, na mesma posição RELATIVA aos
  // componentes colados (mesmo deslocamento dx/dy de todo o grupo).
  window._gridClipboardNodes = nodesList.map((n) => ({ x: n.x, y: n.y }));
  window._gridClipboardWires = internalWiresForClipboard(engine, targets, nodesList);
  window._gridPasteCount = 0;
  writeClipboardToSystemClipboard(); // best-effort — dá pra colar em outra aba (ver função acima)
  return true;
}

function cutSelectionToClipboard(tool, engine) {
  // Mesma restrição de copySelectionToClipboard: só componentes vão para a
  // área de transferência (nós entram à parte, ver nodesForClipboard). Um
  // nó presente na seleção múltipla atual, mas que não seja parte da
  // fiação interna, não é recortado (fica onde está) — só sua seleção é
  // limpa no final.
  const targets = selectionTargets(tool, engine).filter((o) => o instanceof CustomComponentObject);
  if (targets.length === 0) return false;
  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot(targets.length > 1 ? 'Seleção múltipla recortada' : 'Componente recortado');
  const nodesList = nodesForClipboard(engine, targets);
  window._gridClipboard = targets.map(clipboardItem);
  window._gridClipboardNodes = nodesList.map((n) => ({ x: n.x, y: n.y }));
  window._gridClipboardWires = internalWiresForClipboard(engine, targets, nodesList);
  window._gridPasteCount = 0;
  writeClipboardToSystemClipboard(); // best-effort — dá pra colar em outra aba (ver função acima)
  targets.forEach((o) => deletePlacedComponent(engine, o, false));
  // Um nó incluído aqui que tenha ficado sem NENHUM fio depois de remover os
  // componentes (toda a fiação dele era interna à seleção recortada) já foi
  // removido sozinho por deletePlacedComponent (ver removeNodeIfOrphaned) —
  // um nó com algum fio ainda ligado a algo de FORA da seleção continua na
  // grade normalmente (ele ainda está em uso ali), como esperado.
  clearMultiSelection(engine);
  return true;
}

/**
 * Reconstrói, na grade, os NÓS e fios INTERNOS capturados por
 * nodesForClipboard/internalWiresForClipboard (ver ali) — "newObjs" é a
 * lista de instâncias NOVAS de componente, na mesma ordem/posição de
 * "targets" na hora de copiar; dx/dy é o mesmo deslocamento já aplicado aos
 * componentes colados (os nós novos e o traçado de cada fio, incluindo as
 * quebras, acompanham o mesmo deslocamento, senão ficariam "presos" nas
 * coordenadas antigas, fora do lugar). Devolve a lista de nós novos (mesma
 * ordem/posição de window._gridClipboardNodes), para quem chamar poder
 * incluí-los na seleção resultante, se quiser.
 */
function pasteClipboardWires(engine, newObjs, dx, dy) {
  const clipNodes = window._gridClipboardNodes;
  const newNodes = (Array.isArray(clipNodes) ? clipNodes : []).map((n) => engine.add(new GridNode(nextGridNodeId(), n.x + dx, n.y + dy)));

  const resolveEndpoint = (ref) => {
    if (!ref) return null;
    if (ref.kind === 'node') {
      const node = newNodes[ref.index];
      return node ? { object: null, terminalId: null, node } : null;
    }
    const object = newObjs[ref.index];
    return object ? { object, terminalId: ref.terminalId, node: null } : null;
  };

  const wires = window._gridClipboardWires;
  if (Array.isArray(wires)) {
    for (const w of wires) {
      const from = resolveEndpoint(w.from);
      const to = resolveEndpoint(w.to);
      if (!from || !to) continue;
      const path = w.path.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      const wire = new WireObject(from.object, from.terminalId, to.object, to.terminalId, path);
      wire.fromNode = from.node;
      wire.toNode = to.node;
      wire.label = w.label || null;
      engine.add(wire);
    }
  }
  return newNodes;
}

/**
 * Calcula um deslocamento EXTRA (além do "offset" normal de Ctrl+V) para
 * garantir que o grupo colado caia dentro da área visível da câmera ATUAL,
 * sem mover a câmera. A câmera nunca "segue" o que foi colado — ao
 * contrário, se o ponto onde a cópia cairia (posição original + offset)
 * estiver fora do que a câmera está enquadrando agora, o grupo é colado
 * encostado no canto da tela mais perto de onde ele teria caído (ou seja:
 * se a área copiada estava, por exemplo, acima-e-à-esquerda do que está
 * visível agora, o grupo cola encostado no canto superior esquerdo da tela
 * — sem esticar pra fora dela, mas também sem se afastar da direção
 * original mais do que o necessário). Se já estivesse visível, nada muda
 * (devolve deslocamento zero).
 */
function clampPasteShiftToViewport(engine, clip, offset) {
  if (!engine.camera || !engine.canvas) return { shiftX: 0, shiftY: 0 };
  const { camera, canvas } = engine;

  // Caixa (em coordenadas do mundo) de tudo que seria colado, já com o
  // deslocamento normal de Ctrl+V aplicado — a mesma posição que os objetos
  // teriam sem este ajuste extra.
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const item of clip) {
    const ix = item.x + offset; const iy = item.y + offset;
    const boxes = componentBoxes(item.definition, item);
    for (const b of boxes) {
      minX = Math.min(minX, ix + b.x);
      minY = Math.min(minY, iy + b.y);
      maxX = Math.max(maxX, ix + b.x + b.width);
      maxY = Math.max(maxY, iy + b.y + b.height);
    }
  }
  if (!isFinite(minX)) return { shiftX: 0, shiftY: 0 };

  // Área visível da câmera agora, em coordenadas do mundo (screen = world *
  // scale + camera.x/y), com uma margem pequena (~24px de tela, convertida
  // pra unidades do mundo pela escala atual) pra não colar bem grudado na
  // borda da tela.
  const marginWorld = 24 / camera.scale;
  const viewLeft = (0 - camera.x) / camera.scale + marginWorld;
  const viewRight = (canvas.width - camera.x) / camera.scale - marginWorld;
  const viewTop = (0 - camera.y) / camera.scale + marginWorld;
  const viewBottom = (canvas.height - camera.y) / camera.scale - marginWorld;
  if (viewRight <= viewLeft || viewBottom <= viewTop) return { shiftX: 0, shiftY: 0 };

  let shiftX = 0;
  if (maxX - minX <= viewRight - viewLeft) {
    if (minX < viewLeft) shiftX = viewLeft - minX;
    else if (maxX > viewRight) shiftX = viewRight - maxX;
  } else {
    shiftX = (viewLeft + viewRight) / 2 - (minX + maxX) / 2;
  }

  let shiftY = 0;
  if (maxY - minY <= viewBottom - viewTop) {
    if (minY < viewTop) shiftY = viewTop - minY;
    else if (maxY > viewBottom) shiftY = viewBottom - maxY;
  } else {
    shiftY = (viewTop + viewBottom) / 2 - (minY + maxY) / 2;
  }

  return { shiftX, shiftY };
}

/**
 * Cola o conteúdo copiado/recortado, devolvendo a lista de instâncias novas
 * (ou null se não havia nada). O array devolvido ganha uma propriedade extra
 * ".pastedNodes" (os NÓS novos — ver pasteClipboardWires/nodesForClipboard):
 * sem incluir esses nós na seleção resultante (ver os call-sites, que somam
 * ".pastedNodes" ao chamar setMultiSelection), arrastar o grupo recém-colado
 * pela ferramenta "Mover componente"/"Selecionar" só movia os COMPONENTES —
 * os nós ficavam parados (fora da seleção), esticando o fio entre eles, o
 * que parecia (mas não era) a cópia continuar "grudada" no circuito original.
 *
 * A câmera NUNCA se move ao colar (ver clampPasteShiftToViewport, acima): se
 * a posição original (mais o deslocamento normal de Ctrl+V) cair fora do que
 * a câmera está enquadrando agora, o grupo cola encostado no canto da tela
 * mais perto de onde ele teria caído — em vez de colar fora da área visível
 * (e a câmera continuar parada, deixando o usuário sem ver o que colou).
 */
function pasteClipboard(engine) {
  const clip = window._gridClipboard;
  if (!clip || clip.length === 0) return null;

  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot(clip.length > 1 ? 'Seleção múltipla colada' : 'Componente colado');
  window._gridPasteCount = (window._gridPasteCount || 0) + 1;
  const offset = GRID_PASTE_STEP * window._gridPasteCount;
  const { shiftX, shiftY } = clampPasteShiftToViewport(engine, clip, offset);
  const dx = offset + shiftX;
  const dy = offset + shiftY;

  const newObjs = clip.map((item) => pasteClipboardItem(engine, item, dx, dy));
  newObjs.pastedNodes = pasteClipboardWires(engine, newObjs, dx, dy);
  return newObjs;
}

/**
 * Cola no PONTO clicado (menu de botão direito, "Colar") em vez de deslocar
 * a partir da posição original — o grupo colado mantém a disposição
 * relativa entre si, mas recentralizado em worldPos.
 */
function pasteClipboardAt(engine, worldPos) {
  const clip = window._gridClipboard;
  if (!clip || clip.length === 0) return null;

  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot(clip.length > 1 ? 'Seleção múltipla colada' : 'Componente colado');
  window._gridPasteCount = 0; // próximo Ctrl+V (sem ponto específico) volta a deslocar a partir daqui

  const cx = clip.reduce((sum, item) => sum + item.x, 0) / clip.length;
  const cy = clip.reduce((sum, item) => sum + item.y, 0) / clip.length;
  const dx = worldPos.x - cx;
  const dy = worldPos.y - cy;

  const newObjs = clip.map((item) => pasteClipboardItem(engine, item, dx, dy));
  newObjs.pastedNodes = pasteClipboardWires(engine, newObjs, dx, dy);
  return newObjs;
}

/**
 * Ferramenta "Selecionar": clicar num componente já colocado na grade o
 * seleciona (mesmo contorno tracejado branco usado por "Mover componente"),
 * sem mover nada — diferente da "Mão", que só move a câmera. Duplo-clique
 * abre o mesmo diálogo de edição da instância. Se o usuário clicar e
 * arrastar um componente (em vez de só clicar), o gesto é repassado, ao
 * vivo, para a ferramenta "Mover componente": o componente é desselecionado
 * aqui e o botão "Mover componente" passa a ser o ativo, continuando o
 * mesmo arrasto sem precisar soltar o botão do mouse e clicar de novo.
 */
class SelectComponentTool extends Tool {
  constructor(id, label, icon) {
    super(id, label, icon);
    this._selectedObject = null;
    this._pending = null; // { object, downScreenX, downScreenY } enquanto o botão está pressionado sobre um componente
    this._pendingWire = null; // { wire, downScreenX, downScreenY, downWorld } enquanto o botão está pressionado sobre um fio
    this._pendingNode = null; // { node, downScreenX, downScreenY } enquanto o botão está pressionado sobre um nó (GridNode)
    this._pendingBus = null; // { bus, downScreenX, downScreenY } enquanto o botão está pressionado sobre um barramento
    // { bus, index, downScreenX, downScreenY } enquanto o botão está
    // pressionado bem em cima de uma QUEBRA (vértice) do traço principal do
    // barramento — ver findBusBundleVertexAt/beginBusVertexDrag,
    // bus-component.js/tools.js: testado ANTES de "_pendingBus" (mesmo
    // arquivo, onPointerDown) pra permitir mover só aquele ponto em vez do
    // traço inteiro.
    this._pendingBusVertex = null;
    // Retângulo de seleção ("marquee") em desenho: { start (mundo),
    // startScreen (tela, pra medir se foi um clique parado ou um arrasto de
    // verdade), current (mundo), additive (Shift OU Ctrl pressionado = soma
    // à seleção atual, em vez de substituí-la — permite repetir o gesto
    // várias vezes, agrupando cada nova seleção/marquee às anteriores) }.
    this._marquee = null;
    this._toolbar = null;
    this._moveTool = null;
  }

  /** Liga essa ferramenta ao toolbar e à ferramenta "Mover componente" — chamado depois que ambos existem. */
  attach(toolbar, moveTool) {
    this._toolbar = toolbar;
    this._moveTool = moveTool;
  }

  /**
   * Sincroniza "this._selectedObject" com o que estiver de fato selecionado
   * na grade (engine.objects, "obj.selected") sempre que esta ferramenta é
   * reativada — mesmo raciocínio de WireTool.onActivate/"_selectedWire" e
   * MoveComponentTool.onActivate/"_selectedObject": a seleção "de verdade" é
   * a propriedade "selected" de cada objeto, compartilhada entre TODAS as
   * ferramentas, enquanto "_selectedObject" é só uma referência local, própria
   * desta ferramenta. Sem isto (e sem o "onDeactivate" abaixo preservar a
   * seleção), trocar de ferramenta na barra lateral e voltar para
   * "Selecionar" deixava "_selectedObject" nulo mesmo com uma "Linha (curva)"
   * ainda visualmente selecionada — exigindo um primeiro clique "de
   * aquecimento" (só para repopular "_selectedObject") antes que as alças de
   * controle respondessem ao clique+arrasto (bug relatado pelo usuário: "tem
   * que clicar em cima dela uma vez" logo após inserir a linha ou trocar de
   * ferramenta e voltar).
   */
  onActivate(engine) {
    this._selectedObject = engine.objects.find((o) => o instanceof CustomComponentObject && o.selected) || null;
  }

  onDeactivate() {
    // Não desmarca o objeto (obj.selected): a seleção é global e deve
    // sobreviver à troca de ferramenta e volta (mesma ideia de
    // WireTool.onDeactivate, acima) — ver onActivate, acima, que resincroniza
    // "_selectedObject" com ela ao reativar esta ferramenta.
    this._pending = null;
    this._pendingWire = null;
    this._pendingNode = null;
    this._pendingBus = null;
    this._pendingBusVertex = null;
    this._marquee = null;
  }

  _setSelectedObject(obj) {
    if (this._selectedObject && this._selectedObject !== obj) this._selectedObject.selected = false;
    this._selectedObject = obj || null;
    if (this._selectedObject) this._selectedObject.selected = true;
  }

  /**
   * v0.194 — Ctrl (ou Shift) + clique / retângulo SOMA à seleção, como na
   * "Planta baixa" do catalogacao-itens. O que foi selecionado por um clique
   * simples (componente, fio ou nó selecionado sozinho) ainda não estava no
   * conjunto da seleção múltipla — por isso o primeiro Ctrl+clique "perdia" a
   * seleção anterior em vez de juntar as duas. Aqui ela entra no conjunto
   * antes de somar/tirar o item novo.
   */
  _semearSelecaoMultipla(engine) {
    const set = getMultiSelection(engine);
    if (this._selectedObject && engine.objects.includes(this._selectedObject)) {
      set.add(this._selectedObject);
      this._selectedObject.selected = true;
    }
    for (const o of engine.objects) {
      if (o.selected && (o instanceof WireObject || o instanceof GridNode) && !set.has(o)) set.add(o);
    }
    return set;
  }

  onPointerDown(worldPos, engine, e) {
    // TESTADO PRIMEIRO (task #467). Este bloco estava depois do teste de
    // fio/nó, e por isso nunca rodava em cima de um fio do barramento: o
    // clique já tinha virado "_pendingWire", e o onPointerUp chamava
    // selectWire — que começa desmarcando tudo. Era esse o motivo de a
    // seleção feita com ALT+clique não sobreviver.
    // ALT + clique num FIO INTERNO de um barramento ABERTO (task #466 —
    // pedido do usuário: "segura o ALT e clica com o botão esquerdo, tudo que
    // está em destaque fica selecionado, mesmo quando soltar o ALT"). Pega
    // exatamente o mesmo conjunto que o destaque mostra: os trechos da via e
    // os nós de emenda entre eles. A seleção é a seleção múltipla normal da
    // grade, então sobrevive a soltar o ALT e aceita Delete, mover e o resto.
    if (e && e.altKey && typeof busConnectedGroup === 'function') {
      const fioAlvo = findWireAt(engine, worldPos.x, worldPos.y)
        || ((typeof busWireAtNode === 'function')
          ? busWireAtNode(findNearestPlacedNode(engine, worldPos.x, worldPos.y)) : null);
      const feixe = fioAlvo && fioAlvo._busGroup;
      if (feixe && feixe.opened) {
        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
        const grupo = busConnectedGroup(feixe, fioAlvo);
        this._setSelectedObject(null);
        deselectAllWires(engine);
        deselectAllNodes(engine);
        const tudo = [...(grupo.wires || []), ...(grupo.nodes || [])];
        tudo.forEach((o) => { if (o) o.selected = true; });
        setMultiSelection(engine, tudo);
        return true;
      }
    }


    // Alça de controle da "Linha (curva)" ATUALMENTE SELECIONADA (ver
    // hitTestBezierHandle) tem prioridade sobre qualquer outra coisa — sem
    // isso, um clique bem em cima de uma alça só selecionaria a linha de
    // novo (ou repassaria um arrasto do OBJETO inteiro, movendo a linha em
    // vez de curvá-la). Repassa DIRETO para "Mover componente" (sem o
    // "pending"/limiar de arrasto usado abaixo para componente/fio — mesmo
    // tratamento imediato dado à quebra de fio selecionada, ver
    // MoveComponentTool.onPointerDown), já que aqui não existe nenhum
    // "clique simples" com significado próprio — só arrastar.
    if (this._selectedObject && this._selectedObject.definition.kind === 'bezier-line') {
      const handleIndex = hitTestBezierHandle(this._selectedObject, worldPos.x, worldPos.y);
      if (handleIndex !== null) {
        if (this._moveTool && this._toolbar) {
          this._toolbar.engine.setActiveTool(this._moveTool);
          this._moveTool.beginBezierHandleDrag(this._selectedObject, handleIndex);
          this._moveTool._returnToSelectAfterDrag = true;
          this._toolbar._syncButtons();
        }
        return true;
      }
    }

    // Nó (GridNode) tem prioridade sobre componente/fio, mesma prioridade
    // usada em "Fio"/"Mover componente" — assim "Selecionar" também sabe
    // repassar um arrasto de nó pra "Mover componente" (ver onPointerDrag).
    const node = findNearestPlacedNode(engine, worldPos.x, worldPos.y);
    if (node) {
      // Shift+clique OU Ctrl+clique num nó: (des)marca ele na seleção
      // múltipla, mesma ideia usada abaixo para componente — sem isto, um
      // nó nunca conseguia entrar no grupo por clique (só via marquee).
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
        const set = this._semearSelecaoMultipla(engine);
        if (set.has(node)) {
          node.selected = false;
          set.delete(node);
        } else {
          node.selected = true;
          set.add(node);
        }
        const remaining = Array.from(set);
        this._setSelectedObject(remaining.length === 1 && remaining[0] instanceof CustomComponentObject ? remaining[0] : null);
        set.forEach((o) => { o.selected = true; }); // _setSelectedObject(null) desmarcaria quem continua no grupo
        return true;
      }
      this._pendingNode = { node, downScreenX: e.clientX, downScreenY: e.clientY };
      return true;
    }

    // Fio tem prioridade sobre componente: hitTestPlacedComponent testa a
    // CAIXA inteira do componente (uma área bem maior que o traçado real de
    // um fio), então um fio desenhado por CIMA de um componente (ex.: um
    // relé) nunca conseguia ser clicado/selecionado sozinho — o componente
    // sempre "ganhava" primeiro, mesmo o clique caindo bem em cima da linha
    // do fio (bug relatado pelo usuário). findWireAt já usa uma distância
    // bem mais estreita (WIRE_SEGMENT_HIT_DISTANCE), então testá-lo primeiro
    // só rouba o clique do componente quando ele cai mesmo perto do traçado
    // do fio — clicar em qualquer outro ponto do componente continua
    // pegando o componente normalmente.
    const wire = findWireAt(engine, worldPos.x, worldPos.y);
    if (wire) {
      // Shift+clique OU Ctrl+clique num fio: (des)marca ele na seleção
      // múltipla, mesmo padrão já usado para nó/barramento/componente —
      // antes, um fio nunca conseguia entrar no grupo por clique item a
      // item (só pelo retângulo de seleção, ver wireIntersectsRect acima,
      // e mesmo assim sem ficar destacado até a correção deste mesmo lote).
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
        const set = this._semearSelecaoMultipla(engine);
        if (set.has(wire)) {
          wire.selected = false;
          set.delete(wire);
        } else {
          wire.selected = true;
          set.add(wire);
        }
        return true;
      }
      // Mesma ideia, mas para um fio: um arrasto repassa para "Mover
      // componente" arrastar a aresta clicada (ver MoveComponentTool.beginWireEdgeDrag).
      this._pendingWire = { wire, downScreenX: e.clientX, downScreenY: e.clientY, downWorld: worldPos };
      return true;
    }

    // Barramento (BusBundleObject) — clique direto no traço grosso seleciona
    // ele sozinho (ou soma/tira da seleção múltipla com Shift/Ctrl), do
    // mesmo jeito que um componente comum. Pedido do usuário: "Ele deve ser
    // selecionável... como qualquer componente" — antes, um clique aqui não
    // caía em NENHUM dos testes acima (nó/fio/componente) e só sobrava
    // "começar um marquee", então clicar bem em cima do traço não fazia
    // nada por si só (só arrastando um retângulo — ver
    // busBundleIntersectsRect/"found", no onPointerUp, mais abaixo — dava
    // pra selecionar, e olhe lá).
    // Shift/Ctrl+clique: (des)marca na seleção múltipla na hora, sem
    // possibilidade de virar arrasto (mesmo padrão de nó/componente comuns).
    // Clique simples: fica "pendente" (this._pendingBus) até o
    // onPointerDrag decidir se é só um clique parado (seleciona) ou um
    // arrasto de verdade (move o barramento inteiro — pedido do usuário:
    // "não está dando para movê-lo").
    // Testado ANTES do clique no traço "inteiro" (logo abaixo): clicar bem
    // em cima de uma QUEBRA (vértice) do barramento arrasta só ELA, não o
    // traço inteiro — pedido do usuário: "poder mover as 'quebras' do
    // barramento, assim como é no 'Fio' atualmente".
    // CÍRCULO DE EXTREMIDADE tem prioridade sobre o traço (task #468 —
    // "ao posicionar o cursor em cima do círculo da extremidade de um ramo,
    // em vez de mover esse ramo, acaba por mover o barramento tronco").
    // O círculo é bem maior que os 10px de tolerância de "quebra", então um
    // clique dentro dele mas longe do vértice caía no teste do traço inteiro
    // e arrastava o barramento todo. Aqui a ponta é reconhecida primeiro, e
    // arrastar dali move só aquele pedaço.
    let clickedBusVertex = null;
    if (typeof findBusBundleAt === 'function' && typeof findBusEndpointAt === 'function') {
      const feixe = findBusBundleAt(engine, worldPos.x, worldPos.y);
      // Só no modo "como fio" (task #474). Em "como peça única" o barramento
      // anda inteiro, não importa onde se clicou — inclusive na ponta de um
      // pedaço derivado; dar prioridade ao círculo ali fazia o clique mover
      // só aquele pedaço, contrariando o modo escolhido.
      const ponta = (feixe && feixe.moveMode === 'fio')
        ? findBusEndpointAt(feixe, worldPos.x, worldPos.y) : null;
      if (ponta && ponta.kind === 'branch') {
        const ramo = (feixe.branches || [])[ponta.branchIndex];
        if (ramo && ramo.path) {
          clickedBusVertex = {
            bus: feixe,
            index: ponta.isStart ? 0 : ramo.path.length - 1,
            branch: ramo,
          };
        }
      }
    }
    if (!clickedBusVertex && typeof findBusBundleVertexAt === 'function') {
      const achado = findBusBundleVertexAt(engine, worldPos.x, worldPos.y);
      // Mesma regra: em "como peça única", uma quebra não é alça de arrasto —
      // o barramento inteiro é que se move.
      if (achado && (!achado.bus || achado.bus.moveMode !== 'peca')) clickedBusVertex = achado;
    }
    if (clickedBusVertex && !(e.shiftKey || e.ctrlKey || e.metaKey)) {
      this._pendingBusVertex = { ...clickedBusVertex, downScreenX: e.clientX, downScreenY: e.clientY };
      return true;
    }

    const clickedBus = typeof findBusBundleAt === 'function' ? findBusBundleAt(engine, worldPos.x, worldPos.y) : null;
    if (clickedBus) {
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
        const set = this._semearSelecaoMultipla(engine);
        if (set.has(clickedBus)) {
          clickedBus.selected = false;
          set.delete(clickedBus);
        } else {
          clickedBus.selected = true;
          set.add(clickedBus);
        }
        return true;
      }
      // Escopo da seleção (task #451): sem ALT, selecionar o barramento
      // pega o conjunto inteiro (tronco + todos os ramos). Com ALT, pega só
      // o que estiver sob o cursor — um ramo específico, ou o tronco —, a
      // mesma divisão que o ALT já faz na edição pelo cabeçalho. O escopo
      // fica em "bus.selectedBranchId" e é lido pelo desenho do destaque
      // (BusBundleObject._selectedPolylines, bus-component.js).
      if (e.altKey && typeof busBranchAt === 'function') {
        const scoped = busBranchAt(clickedBus, worldPos.x, worldPos.y);
        clickedBus.selectedBranchId = (scoped && scoped.id) ? scoped.id : null;
      } else {
        delete clickedBus.selectedBranchId;
      }
      this._pendingBus = { bus: clickedBus, downScreenX: e.clientX, downScreenY: e.clientY };
      return true;
    }

    const obj = hitTestPlacedComponent(engine, worldPos.x, worldPos.y);
    if (obj) {
      // Shift+clique OU Ctrl+clique: (des)marca este componente na seleção
      // múltipla, sem iniciar arrasto nenhum — um clique de cada vez
      // soma/tira do grupo, permitindo repetir a seleção várias vezes e ir
      // agrupando o resultado.
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
        const set = this._semearSelecaoMultipla(engine);
        if (set.has(obj)) {
          obj.selected = false;
          set.delete(obj);
        } else {
          obj.selected = true;
          set.add(obj);
        }
        const remaining = Array.from(set);
        this._setSelectedObject(remaining.length === 1 && remaining[0] instanceof CustomComponentObject ? remaining[0] : null);
        set.forEach((o) => { o.selected = true; }); // _setSelectedObject(null) desmarcaria quem continua no grupo
        return true;
      }
      // Reivindica o gesto (a câmera não faz pan): decide entre "clique"
      // (seleciona) e "arrasto" (repassa para "Mover componente") assim que
      // souber, em onPointerDrag/onPointerUp.
      this._pending = { object: obj, downScreenX: e.clientX, downScreenY: e.clientY };
      return true;
    }

    // Nada sob o cursor: começa um retângulo de seleção (marquee) em vez de
    // deixar a câmera fazer pan — decide em onPointerUp se foi um clique
    // parado (desmarca tudo) ou um arrasto de verdade (seleciona quem
    // estiver dentro do retângulo final).
    this._marquee = {
      start: worldPos,
      startScreen: { x: e.clientX, y: e.clientY },
      current: worldPos,
      additive: e.shiftKey || e.ctrlKey || e.metaKey,
    };
    return true;
  }

  onPointerDrag(worldPos, engine, e) {
    if (this._marquee) {
      this._marquee.current = worldPos;
      return;
    }

    if (this._pendingNode) {
      const pendingNode = this._pendingNode;
      const dist = Math.hypot(e.clientX - pendingNode.downScreenX, e.clientY - pendingNode.downScreenY);
      if (dist <= SELECT_DRAG_THRESHOLD) return; // ainda dentro da tolerância de "clique"

      this._pendingNode = null;

      // Nó que já faz parte da seleção múltipla atual: arrasta o GRUPO
      // inteiro (mesma ideia usada logo abaixo para componente).
      const multiForNode = multiSelectionArray(engine);
      const isGroupDrag = multiForNode.length > 1 && multiForNode.includes(pendingNode.node);
      if (!isGroupDrag) this._setSelectedObject(null);
      deselectAllWires(engine);

      if (this._moveTool && this._toolbar) {
        this._toolbar.engine.setActiveTool(this._moveTool);
        if (isGroupDrag) {
          this._moveTool.beginGroupDrag(engine, multiForNode, pendingNode.node, worldPos);
        } else {
          this._moveTool.beginNodeDrag(pendingNode.node, engine);
        }
        this._moveTool._returnToSelectAfterDrag = true;
        this._toolbar._syncButtons();
        // PRIMEIRO QUADRO DO ARRASTO (task #486 — ver comentário completo no
        // bloco de "_pendingBusVertex", abaixo): este MESMO evento que troca
        // de ferramenta precisa também ser aplicado por ela, senão um gesto
        // rápido o suficiente para nunca gerar um SEGUNDO onPointerDrag antes
        // do soltar fica sem nenhum movimento nenhum aplicado.
        if (typeof this._moveTool.onPointerDrag === 'function') this._moveTool.onPointerDrag(worldPos, engine, e);
      }
      return;
    }

    if (this._pendingBusVertex) {
      const pendingVertex = this._pendingBusVertex;
      const dist = Math.hypot(e.clientX - pendingVertex.downScreenX, e.clientY - pendingVertex.downScreenY);
      if (dist <= SELECT_DRAG_THRESHOLD) return; // ainda dentro da tolerância de "clique"

      this._pendingBusVertex = null;
      this._setSelectedObject(null);
      deselectAllWires(engine);
      deselectAllNodes(engine);
      setMultiSelection(engine, [pendingVertex.bus]);

      if (this._moveTool && this._toolbar && typeof this._moveTool.beginBusVertexDrag === 'function') {
        this._toolbar.engine.setActiveTool(this._moveTool);
        this._moveTool.beginBusVertexDrag(pendingVertex.bus, pendingVertex.index, worldPos, pendingVertex.branch);
        this._moveTool._returnToSelectAfterDrag = true;
        this._toolbar._syncButtons();
        // PRIMEIRO QUADRO DO ARRASTO NUNCA APLICADO (task #486 — usuário:
        // "se clicar e arrastar e soltar rapidamente por meio de um círculo
        // os fios internos acabam não indo junto, ficam perdidos"). Enquanto
        // o clique fica "pendente" (SelectComponentTool, aqui), NENHUM
        // vértice se move de verdade — só quando o arrasto cruza os 5px de
        // tolerância (SELECT_DRAG_THRESHOLD) é que a ferramenta troca para
        // "Mover" e o vértice passa a acompanhar o cursor (beginBusVertexDrag,
        // acima). O problema: era só a TROCA de ferramenta que acontecia
        // aqui — o MOVIMENTO daquele mesmo evento (o clique já tinha
        // percorrido, digamos, 200px quando cruzou o limiar) ficava para o
        // PRÓXIMO onPointerDrag, que só existe se o gesto for lento o
        // bastante para gerar mais de um evento de mouse antes de soltar. Num
        // gesto rápido (um "puxão" só, comum ao arrastar por um círculo
        // pequeno), esse próximo evento nunca vem — e onPointerUp
        // (_onPointerUpInner, mais abaixo) também não aplica a posição final,
        // só encerra o arrasto. O vértice (e os fios que deveriam segui-lo,
        // task #37) ficava exatamente onde nasceu, mesmo depois do gesto
        // inteiro. Chamando onPointerDrag da nova ferramenta aqui mesmo, com
        // o MESMO evento que já cruzou o limiar, o primeiro (e às vezes
        // único) movimento do gesto deixa de ser descartado.
        if (typeof this._moveTool.onPointerDrag === 'function') this._moveTool.onPointerDrag(worldPos, engine, e);
      }
      return;
    }

    if (this._pendingBus) {
      const pendingBus = this._pendingBus;
      const dist = Math.hypot(e.clientX - pendingBus.downScreenX, e.clientY - pendingBus.downScreenY);
      if (dist <= SELECT_DRAG_THRESHOLD) return; // ainda dentro da tolerância de "clique"

      this._pendingBus = null;
      this._setSelectedObject(null);
      deselectAllWires(engine);
      deselectAllNodes(engine);
      setMultiSelection(engine, [pendingBus.bus]);

      if (this._moveTool && this._toolbar && typeof this._moveTool.beginBusDrag === 'function') {
        this._toolbar.engine.setActiveTool(this._moveTool);
        this._moveTool.beginBusDrag(pendingBus.bus, worldPos);
        this._moveTool._returnToSelectAfterDrag = true;
        this._toolbar._syncButtons();
        // Mesmo motivo do bloco de "_pendingBusVertex", acima (task #486).
        if (typeof this._moveTool.onPointerDrag === 'function') this._moveTool.onPointerDrag(worldPos, engine, e);
      }
      return;
    }

    if (this._pending) {
      const pending = this._pending;
      const dist = Math.hypot(e.clientX - pending.downScreenX, e.clientY - pending.downScreenY);
      if (dist <= SELECT_DRAG_THRESHOLD) return; // ainda dentro da tolerância de "clique"

      this._pending = null;

      const multi = multiSelectionArray(engine);
      const isGroupDrag = multi.length > 1 && multi.includes(pending.object);
      if (!isGroupDrag) this._setSelectedObject(null);

      if (this._moveTool && this._toolbar) {
        this._toolbar.engine.setActiveTool(this._moveTool);
        if (isGroupDrag) {
          this._moveTool.beginGroupDrag(engine, multi, pending.object, worldPos);
        } else {
          this._moveTool.beginDrag(pending.object, worldPos);
        }
        // "empréstimo": ao soltar esse arrasto, "Mover componente" volta sozinha para "Selecionar".
        this._moveTool._returnToSelectAfterDrag = true;
        this._toolbar._syncButtons();
        // Mesmo motivo do bloco de "_pendingBusVertex", acima (task #486).
        if (typeof this._moveTool.onPointerDrag === 'function') this._moveTool.onPointerDrag(worldPos, engine, e);
      }
      return;
    }

    if (this._pendingWire) {
      const pendingWire = this._pendingWire;
      const dist = Math.hypot(e.clientX - pendingWire.downScreenX, e.clientY - pendingWire.downScreenY);
      if (dist <= SELECT_DRAG_THRESHOLD) return; // ainda dentro da tolerância de "clique"

      this._pendingWire = null;
      selectWire(engine, pendingWire.wire);

      if (this._moveTool && this._toolbar) {
        this._toolbar.engine.setActiveTool(this._moveTool);
        this._moveTool.beginWireEdgeDrag(pendingWire.wire, pendingWire.downWorld);
        // mesmo empréstimo, mas só faz sentido se realmente havia algo pra arrastar
        // (ver beginWireEdgeDrag — trecho sem quebra nenhuma não inicia arrasto).
        if (this._moveTool._draggingWireEdge) this._moveTool._returnToSelectAfterDrag = true;
        this._toolbar._syncButtons();
        // Mesmo motivo do bloco de "_pendingBusVertex", acima (task #486).
        if (typeof this._moveTool.onPointerDrag === 'function') this._moveTool.onPointerDrag(worldPos, engine, e);
      }
    }
  }

  onPointerUp(worldPos, engine, e) {
    if (this._marquee) {
      const m = this._marquee;
      this._marquee = null;
      const distPx = Math.hypot(e.clientX - m.startScreen.x, e.clientY - m.startScreen.y);
      if (distPx <= SELECT_DRAG_THRESHOLD) {
        // Clique parado numa área vazia (sem arrastar o retângulo de
        // verdade): mesmo comportamento de sempre, desmarca tudo — a menos
        // que Shift/Ctrl estivesse pressionado (aí não faz sentido "somar nada").
        if (!m.additive) {
          if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
          this._setSelectedObject(null);
          deselectAllWires(engine);
          deselectAllNodes(engine);
          clearMultiSelection(engine);
        }
        return;
      }

      if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
      const rect = normalizeWorldRect(m.start, worldPos);
      const foundComponents = engine.objects.filter((o) => o instanceof CustomComponentObject && componentIntersectsRect(o, rect));
      // Nós (GridNode) dentro do retângulo também entram na seleção múltipla
      // (ver getMultiSelection) — um nó é um ponto, então basta checar se
      // esse ponto cai dentro do retângulo, sem precisar de "caixa" própria.
      const foundNodes = engine.objects.filter((o) => o instanceof GridNode && pointInWorldRect(o.x, o.y, rect));
      // Barramentos (BusBundleObject) dentro do retângulo (ver
      // busBundleIntersectsRect, acima) — pedido do usuário: "selecionável...
      // como qualquer componente".
      const foundBuses = engine.objects.filter((o) => typeof BusBundleObject !== 'undefined'
        && o instanceof BusBundleObject && busBundleIntersectsRect(o, rect));
      // Fios (WireObject) dentro do retângulo TAMBÉM entram na seleção
      // múltipla agora (ver wireIntersectsRect, acima) — antes nunca
      // entravam, então nunca ficavam destacados (WireObject.render só olha
      // "wire.selected", nunca a seleção múltipla) mesmo movendo/excluindo
      // em grupo normalmente (o que "funcionava" só por tabela, via
      // nó/componente nas pontas do fio).
      const foundWires = engine.objects.filter((o) => o instanceof WireObject && wireIntersectsRect(o, rect));
      const found = [...foundComponents, ...foundNodes, ...foundBuses, ...foundWires];

      // Substitui qualquer nó "sozinho" selecionado antes (ver
      // findSelectedNode/selectNode) — o marquee sempre define do zero quem
      // fica selecionado, igual já fazia com componente/fio.
      deselectAllNodes(engine);
      let finalSelection;
      if (m.additive) {
        this._semearSelecaoMultipla(engine); // o que estava selecionado sozinho também fica
        const merged = new Set(multiSelectionArray(engine));
        found.forEach((o) => merged.add(o));
        finalSelection = Array.from(merged);
      } else {
        finalSelection = found;
      }
      setMultiSelection(engine, finalSelection);
      this._setSelectedObject(foundComponents.length === 1 && foundNodes.length === 0 ? foundComponents[0] : null);
      // Em vez de "deselectAllWires" (zerava até os fios que ACABARAM de
      // entrar na seleção múltipla, na linha de cima) — só desmarca fios
      // que NÃO fazem parte da seleção final (ex.: um fio selecionado
      // sozinho antes deste marquee, fora da área arrastada agora).
      const finalWireSet = new Set(finalSelection.filter((o) => o instanceof WireObject));
      engine.objects.forEach((o) => {
        if (o instanceof WireObject && !finalWireSet.has(o)) o.selected = false;
      });
      return;
    }

    const pendingBusVertex = this._pendingBusVertex;
    this._pendingBusVertex = null;
    if (pendingBusVertex) {
      // soltou sem arrastar: foi um clique — mesmo efeito de clicar no
      // barramento em qualquer outro ponto (seleciona o barramento inteiro).
      if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
      this._setSelectedObject(null);
      deselectAllWires(engine);
      deselectAllNodes(engine);
      setMultiSelection(engine, [pendingBusVertex.bus]);
      return;
    }

    const pendingBus = this._pendingBus;
    this._pendingBus = null;
    if (pendingBus) {
      // soltou sem arrastar: foi um clique — seleciona só este barramento
      // (desmarca componente/fio/nó/seleção múltipla anterior).
      if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
      this._setSelectedObject(null);
      deselectAllWires(engine);
      deselectAllNodes(engine);
      setMultiSelection(engine, [pendingBus.bus]);
      return;
    }

    const pendingNode = this._pendingNode;
    this._pendingNode = null;
    if (pendingNode) {
      // soltou sem arrastar: foi um clique — seleciona este nó sozinho
      // (fica "ativo"/branco — ver GridNode.render/selectNode), desmarcando
      // qualquer componente/fio/seleção múltipla anterior.
      if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
      this._setSelectedObject(null);
      deselectAllWires(engine);
      clearMultiSelection(engine);
      selectNode(engine, pendingNode.node);
      return;
    }

    const pending = this._pending;
    this._pending = null;
    if (pending) {
      // soltou sem arrastar: foi um clique — seleciona só este componente
      // (desmarca qualquer seleção múltipla anterior, qualquer fio e
      // qualquer nó).
      if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
      clearMultiSelection(engine);
      this._setSelectedObject(pending.object);
      deselectAllWires(engine);
      deselectAllNodes(engine);
      return;
    }

    const pendingWire = this._pendingWire;
    this._pendingWire = null;
    if (pendingWire) {
      // soltou sem arrastar: foi um clique — seleciona o fio (e desmarca qualquer componente/nó)
      if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
      clearMultiSelection(engine);
      this._setSelectedObject(null);
      deselectAllNodes(engine);
      selectWire(engine, pendingWire.wire);
    }
  }

  onClick(worldPos, engine) {
    // Só chega aqui quando onPointerDown não pegou nem um componente nem um
    // fio (senão o gesto é resolvido em onPointerUp/onPointerDrag): clicar
    // fora de tudo desmarca (componente, fio e nó).
    if (hitTestPlacedComponent(engine, worldPos.x, worldPos.y)) return;
    if (findWireAt(engine, worldPos.x, worldPos.y)) return;

    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção feita');
    this._setSelectedObject(null);
    deselectAllWires(engine);
    deselectAllNodes(engine);
  }

  onDoubleClick(worldPos, engine) { abrirInformacoes(worldPos, engine); }

  onKeyDown(e, engine) {
    const activeTag = document.activeElement && document.activeElement.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return false;

    if (e.key === 'Delete') {
      const multi = multiSelectionArray(engine);
      // Ver comentário igual em SelectComponentTool.onKeyDown: um barramento
      // SOZINHO selecionado entra com multi.length === 1 (nunca vira
      // this._selectedObject), então precisa do OU abaixo pra não ficar sem
      // nenhum ramo que trate o Delete.
      if (multi.length > 1 || (multi.length === 1 && typeof BusBundleObject !== 'undefined' && multi[0] instanceof BusBundleObject)) {
        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Seleção múltipla excluída');
        // Mesma seleção mista de componentes/nós/barramentos usada em
        // "Selecionar" (ver getMultiSelection/deleteNodeAndConnectedWires/
        // dismantleBusBundle).
        multi.forEach((o) => {
          if (o instanceof GridNode) deleteNodeAndConnectedWires(engine, o, false);
          else if (typeof BusBundleObject !== 'undefined' && o instanceof BusBundleObject) dismantleBusBundle(engine, o);
          else deletePlacedComponent(engine, o, false);
        });
        clearMultiSelection(engine);
        this._setSelectedObject(null);
        return true;
      }
      if (this._selectedObject) {
        deletePlacedComponent(engine, this._selectedObject);
        this._selectedObject = null; // já foi removido do engine: não há mais o que desmarcar
        clearMultiSelection(engine);
        return true;
      }
      // Um único nó selecionado sozinho (ver findSelectedNode/selectNode):
      // com exatamente 2 ramos, funde os dois fios (mesma ação de "Remover
      // apenas o nó" no menu de botão direito); com 1 ou 3+ ramos, apaga o
      // nó e todos os fios ligados a ele.
      const selectedNode = findSelectedNode(engine);
      if (selectedNode) {
        if (nodeBranchCount(engine, selectedNode) === 2) {
          mergeNodeWires(engine, selectedNode);
        } else {
          deleteNodeAndConnectedWires(engine, selectedNode);
        }
        return true;
      }
      const wire = findSelectedWire(engine);
      if (wire) {
        deleteWireAndOrphanNodes(engine, wire);
        return true;
      }
      return false;
    }

    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'c') {
      if (copySelectionToClipboard(this, engine)) return true;
      return false;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'x') {
      if (cutSelectionToClipboard(this, engine)) { this._setSelectedObject(null); return true; }
      return false;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'v') {
      // Antes de colar, tenta puxar o que estiver na área de transferência
      // DE VERDADE do sistema (ver syncClipboardFromSystemClipboard) — é
      // assim que um Ctrl+C feito numa OUTRA aba (com a página do projeto
      // carregada lá também) aparece aqui. É assíncrono (a Clipboard API só
      // funciona por Promise), então a colagem em si acontece um instante
      // depois, quando a Promise resolver — por isso o "true" aqui embaixo
      // já garante que o navegador não trate o Ctrl+V (ex.: colar texto num
      // campo por baixo), independente do resultado da sincronização.
      syncClipboardFromSystemClipboard().then(() => {
        const pasted = pasteClipboard(engine);
        if (pasted && pasted.length) {
          // A seleção inclui os NÓS novos também (pasted.pastedNodes — ver
          // pasteClipboard), senão arrastar o grupo recém-colado moveria só os
          // componentes, deixando os nós parados (esticando o fio entre eles).
          setMultiSelection(engine, [...pasted, ...(pasted.pastedNodes || [])]);
          this._setSelectedObject(pasted.length === 1 ? pasted[0] : null);
        }
      });
      return true;
    }

    if (e.key !== 'Escape') return false;

    if (multiSelectionArray(engine).length > 0) {
      clearMultiSelection(engine);
      this._setSelectedObject(null);
      return true;
    }
    if (this._selectedObject) {
      this._setSelectedObject(null);
      return true;
    }
    if (findSelectedWire(engine)) {
      deselectAllWires(engine);
      return true;
    }
    return false;
  }

  /** Cursor sobre o canvas: sempre a seta padrão (essa ferramenta só seleciona, nunca move a câmera "com a mão"). */
  cursorFor() {
    return 'default';
  }

  /** Desenha o retângulo de seleção ("marquee") em andamento, por cima de tudo. */
  renderGhost(ctx, camera) {
    if (!this._marquee) return;
    const rect = normalizeWorldRect(this._marquee.start, this._marquee.current);
    const left = rect.x * camera.scale + camera.x;
    const top = rect.y * camera.scale + camera.y;
    const w = rect.width * camera.scale;
    const h = rect.height * camera.scale;
    ctx.save();
    ctx.fillStyle = 'rgba(232, 163, 61, 0.15)';
    ctx.strokeStyle = '#e8a33d';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.fillRect(left, top, w, h);
    ctx.strokeRect(left, top, w, h);
    ctx.restore();
  }
}

/* ------------------------------------------------------------------------
 * Fio: liga terminais de componentes diferentes já colocados na grade,
 * podendo ter "quebras" no meio do caminho (como uma cobra: clique num
 * terminal, vai desenhando; clique numa área livre da grade, o desenho
 * quebra ali e continua a partir dali; clique em outro terminal, termina).
 * Com Shift pressionado, o próximo trecho fica alinhado (horizontal,
 * vertical ou diagonal de 45°) em vez de livre.
 * É uma ferramenta/objeto de cena à parte (não uma peça montável no editor
 * de componentes) — um fio só existe enquanto liga terminais que já estão
 * na grade. Com a ferramenta ativa: clicar num fio já existente o seleciona
 * (tecla Del remove, e os pontos de quebra ficam arrastáveis para ajustar o
 * caminho); um duplo-clique nele abre sua janela de definição (terminais
 * ligados e a tensão — somente leitura, herdada da fonte do componente ao
 * qual o fio está ligado, se houver).
 * ------------------------------------------------------------------------ */

// Raio (em unidades do mundo) para "grudar" o clique/ghost no terminal mais próximo.
const WIRE_HIT_RADIUS = 10;

// Distância máxima (em unidades do mundo) para considerar um clique "em cima" de um fio.
const WIRE_SEGMENT_HIT_DISTANCE = 6;

// Raio (em unidades do mundo) para agarrar um ponto de quebra e arrastá-lo.
const WIRE_HANDLE_HIT_RADIUS = 8;

// Distância mínima (em unidades do mundo) entre o mousedown e o mouseup
// para contar como um ARRASTO de verdade (em vez de um clique parado) ao
// segurar um nó ou uma quebra — mesma distinção "moved" do editor de
// componentes (_onCanvasMouseDown/_onCanvasMouseUp), usada para decidir
// entre "arrastar esta peça" e "começar um fio novo a partir dela".
const WIRE_DRAG_MOVE_THRESHOLD = 3;

/** Terminal de algum componente colocado na grade mais próximo de (worldX, worldY), dentro do raio dado. */
function findNearestPlacedTerminal(engine, worldX, worldY, hitRadius = WIRE_HIT_RADIUS) {
  let best = null;
  let bestDist = Infinity;

  for (const obj of engine.objects) {
    if (!(obj instanceof CustomComponentObject)) continue;
    // Ver _worldPosForMemberHitTest, acima.
    let x = worldX; let y = worldY;
    if (obj._compositeGroup) {
      if (isHiddenByCompositeGroup(obj, engine)) continue;
      const p = _worldPosForMemberHitTest(obj, worldX, worldY, engine); x = p.x; y = p.y;
    }
    const terminals = obj.definition.terminals;
    for (let i = 0; i < terminals.length; i++) {
      const dx = x - obj.x - terminals[i].x;
      const dy = y - obj.y - terminals[i].y;
      if (dx > hitRadius || dx < -hitRadius || dy > hitRadius || dy < -hitRadius) continue;
      const dist = Math.hypot(dx, dy);
      if (dist <= hitRadius && dist < bestDist) {
        bestDist = dist;
        best = { object: obj, terminalId: terminals[i].id, x: obj.x + terminals[i].x, y: obj.y + terminals[i].y };
      }
    }
  }

  return best;
}

/** Nó (GridNode) já colocado na grade mais próximo de (worldX, worldY), dentro do raio dado. */
function findNearestPlacedNode(engine, worldX, worldY, hitRadius = WIRE_HANDLE_HIT_RADIUS) {
  let best = null;
  let bestDist = Infinity;
  for (const obj of engine.objects) {
    if (!(obj instanceof GridNode)) continue;
    // Ver _worldPosForMemberHitTest, acima.
    let dx = worldX - obj.x; let dy = worldY - obj.y;
    if (obj._compositeGroup || obj._busGroup) {
      if (isHiddenByCompositeGroup(obj, engine)) continue;
      const p = _worldPosForMemberHitTest(obj, worldX, worldY, engine); dx = p.x - obj.x; dy = p.y - obj.y;
    }
    if (dx > hitRadius || dx < -hitRadius || dy > hitRadius || dy < -hitRadius) continue;
    const dist = Math.hypot(dx, dy);
    if (dist <= hitRadius && dist < bestDist) {
      bestDist = dist;
      best = obj;
    }
  }
  return best;
}

/**
 * Outro nó (GridNode), diferente de "node", que esteja bem em cima dele
 * (mesma posição, ou bem perto — a grade já alinha os dois exatamente
 * quando ficam sobrepostos) — usado para detectar a sobreposição ao soltar
 * um nó recém-arrastado (ver maybeConfirmNodeOverlap).
 */
function findOverlappingNode(engine, node, tolerance = 4) {
  for (const o of engine.objects) {
    if (o === node || !(o instanceof GridNode)) continue;
    if (Math.hypot(o.x - node.x, o.y - node.y) <= tolerance) return o;
  }
  return null;
}

/**
 * Funde "node" em "target" (dois nós que ficaram sobrepostos, ver
 * findOverlappingNode/maybeConfirmNodeOverlap): todo fio que apontava para
 * "node" passa a apontar para "target", e "node" é removido da grade —
 * assim os dois viram um nó só, ligando eletricamente tudo que antes estava
 * ligado a qualquer um dos dois.
 */
function mergeOverlappingNodes(engine, node, target) {
  for (const o of engine.objects) {
    if (o instanceof WireObject) {
      if (o.fromNode === node) o.fromNode = target;
      if (o.toNode === node) o.toNode = target;
    }
  }
  engine.objects = engine.objects.filter((o) => o !== node);
}

/**
 * Depois de soltar um nó arrastado ("node", vindo da posição "originalPos"):
 * se ele ficou bem em cima de outro nó já existente, pergunta ao usuário se
 * é para ligá-los (fundir os dois — ver mergeOverlappingNodes) ou não (nesse
 * caso, volta "node" para onde estava antes do arrasto, desfazendo a
 * sobreposição). Sem sobreposição nenhuma, não faz nada. A pergunta é
 * assíncrona (showChoiceDialog, em dialog.js) — o arrasto em si já terminou,
 * então isto só ajusta o resultado um instante depois, sem travar nada.
 */
function maybeConfirmNodeOverlap(engine, node, originalPos) {
  const other = findOverlappingNode(engine, node);
  if (!other) return;

  showChoiceDialog({
    title: 'Nós sobrepostos',
    message: 'Conectar os nós sobrepostos?',
    choices: [
      { label: 'Sim', value: 'yes', primary: true },
      { label: 'Não', value: 'no' },
    ],
  }).then((choice) => {
    if (choice === 'yes') {
      if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Nós conectados');
      mergeOverlappingNodes(engine, node, other);
    } else {
      node.x = originalPos.x;
      node.y = originalPos.y;
    }
  });
}

/**
 * Extremo válido para começar/terminar um fio: um terminal de componente OU
 * um nó (GridNode) já colocado — mesma prioridade de sempre (terminal
 * primeiro). Mesma ideia de _hitTestEndpoint no editor de componentes.
 * Devolve { kind: 'terminal', object, terminalId, x, y } ou
 * { kind: 'node', node, x, y }, ou null.
 */
function findEndpointAt(engine, worldX, worldY, hitRadius = WIRE_HIT_RADIUS) {
  const t = findNearestPlacedTerminal(engine, worldX, worldY, hitRadius);
  if (t) return { kind: 'terminal', object: t.object, terminalId: t.terminalId, x: t.x, y: t.y };
  const n = findNearestPlacedNode(engine, worldX, worldY, hitRadius);
  if (n) return { kind: 'node', node: n, x: n.x, y: n.y };
  return null;
}

/**
 * Quebra sob (worldX, worldY), em QUALQUER fio da grade — não só no
 * selecionado (usado para começar uma ramificação a partir de uma quebra de
 * outro fio — ver WireTool/_handleContactClick equivalente). Devolve
 * { wire, index } ou null.
 */
function findAnyWireBreakpoint(engine, worldX, worldY, hitRadius = WIRE_HANDLE_HIT_RADIUS) {
  for (const obj of engine.objects) {
    if (!(obj instanceof WireObject)) continue;
    if (isHiddenByCompositeGroup(obj, engine)) continue;
    // Ver _worldPosForMemberHitTest, acima.
    const testPos = _worldPosForMemberHitTest(obj, worldX, worldY, engine);
    for (let i = 0; i < obj.path.length; i++) {
      const p = obj.path[i];
      if (Math.hypot(p.x - testPos.x, p.y - testPos.y) <= hitRadius) return { wire: obj, index: i };
    }
  }
  return null;
}

/** Ponto do segmento (x1,y1)-(x2,y2) mais próximo de (px,py), com a distância até ele. */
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

/** Fio (já colocado na grade) mais próximo de (worldX, worldY), dentro da distância dada. */
function findWireAt(engine, worldX, worldY, hitDistance = WIRE_SEGMENT_HIT_DISTANCE) {
  let best = null;
  let bestDist = Infinity;

  for (const obj of engine.objects) {
    if (!(obj instanceof WireObject)) continue;
    const n = fioPontos(obj); // (desenho-2d.js) mesmos pontos de worldPoints(), sem criar objetos
    if (n === 0) continue;
    // Ver _worldPosForMemberHitTest, acima.
    let x = worldX; let y = worldY;
    if (obj._compositeGroup) { const p = _worldPosForMemberHitTest(obj, worldX, worldY, engine); x = p.x; y = p.y; }
    const P = FIO_PTS;
    for (let i = 0; i < (n - 1) * 2; i += 2) {
      const x1 = P[i]; const y1 = P[i + 1]; const x2 = P[i + 2]; const y2 = P[i + 3];
      // Longe do retângulo do trecho: nem precisa medir a distância.
      if ((x < x1 - hitDistance && x < x2 - hitDistance) || (x > x1 + hitDistance && x > x2 + hitDistance)
        || (y < y1 - hitDistance && y < y2 - hitDistance) || (y > y1 + hitDistance && y > y2 + hitDistance)) continue;
      const dist = distanceToSegment(x, y, x1, y1, x2, y2);
      if (dist <= hitDistance && dist < bestDist && !isHiddenByCompositeGroup(obj, engine)) {
        bestDist = dist;
        best = obj;
      }
    }
  }

  return best;
}

/**
 * Nome de referência de um fio para diálogos (ex.: "Fio 3", ou "Fase A" se
 * a pessoa tiver dado um nome — ver "wire.label", openWireDialog): usa o
 * identificador ESTÁVEL do próprio fio (wire.id, atribuído uma vez na
 * criação — ver nextWireId), nunca mais a posição dele na lista de fios da
 * grade (instável — apagar um fio mais antigo mudava o número de TODOS os
 * fios depois dele, e o mesmo fio podia "virar" outro número de uma hora
 * pra outra). "engine" não é mais usado para nada aqui — mantido como
 * parâmetro só para não quebrar quem já chama esta função desse jeito.
 */
function wireDisplayLabel(engine, wire) {
  if (wire.label) return wire.label;
  const num = (wire.id || '').replace(/^fio/, '') || '?';
  return `Fio ${num}`;
}

/**
 * Insere um nó no MEIO do traçado de um fio já existente, num ponto
 * qualquer da linha (não precisa ser numa quebra) — mesma lógica de
 * WireTool._insertNodeOnWireLine, só que autônoma (sem precisar de uma
 * instância de WireTool nem de estado de desenho em andamento). Usada ao
 * colocar um componente cujo terminal cai em cima de um fio (ver
 * maybeConnectTerminalsToWires). Devolve o GridNode criado, ou null se o
 * ponto não cair perto o bastante do traçado.
 */
/**
 * Repassa o agrupamento de "Barramento" (ver bus-component.js) de um fio
 * ORIGINAL para as duas metades criadas ao dividir esse fio em um ponto
 * qualquer do traçado (ver insertNodeOnWireAt/_insertNodeOnWireLine/
 * _promoteBreakpointToNode, que dividem um fio em "firstHalf"/"secondHalf"
 * sempre da mesma forma) — sem isto, dividir um fio que fazia parte de um
 * barramento agrupado faria as duas metades "escaparem" do grupo (ficariam
 * visíveis/clicáveis à parte, sem "._busGroup"), e a lista "memberWires" do
 * próprio bundle ficaria com uma referência solta (o fio antigo, que acabou
 * de sair de "engine.objects") em vez das metades novas.
 */
function _propagateBusGroupOnSplit(oldWire, firstHalf, secondHalf) {
  const bundle = oldWire && oldWire._busGroup;
  if (!bundle) return;
  firstHalf._busGroup = bundle;
  secondHalf._busGroup = bundle;
  // CORRIGIDO (task #425 — usuário: "quando o barramento está aberto e se
  // emenda um fio nele, o fio do barramento desaparece"): faltava repassar
  // também "._busGroupVisible". Sem ele, as duas metades ficavam com
  // "._busGroup" marcado mas SEM a permissão de desenho, e o loop de
  // desenho da grade (ver Engine._render, engine.js) pulava as duas — o fio
  // sumia da tela inteirinho no instante da emenda, mesmo com a capa aberta.
  firstHalf._busGroupVisible = !!oldWire._busGroupVisible;
  secondHalf._busGroupVisible = !!oldWire._busGroupVisible;
  // Id do fio LÓGICO (task #442): as duas metades continuam sendo O MESMO
  // fio do barramento — herdam o id do original. Sem isto, cada emenda
  // passava a contar como "mais um fio" (8 fios com 3 ramos viravam 32) e a
  // quantidade no cabeçalho/menu de ligações ficava sem sentido. Também
  // herdam a marca de ramo/extensão, pelo mesmo motivo.
  firstHalf._busLaneId = oldWire._busLaneId;
  secondHalf._busLaneId = oldWire._busLaneId;
  // NÚMERO DA VIA (task #470) — o que faltava aqui, e a causa de tudo
  // desandar a partir do SEGUNDO pedaço derivado.
  //
  // Cada emenda parte o fio em duas metades novas. As metades herdavam quase
  // tudo, menos "_busLaneIndex". Sem esse número, _busMainLanes (que agrupa
  // as vias por ele) deixava de enxergar os fios do pedaço ORIGINAL e passava
  // a devolver os fios dos pedaços DERIVADOS — que saem perpendiculares e,
  // medidos contra a direção do traçado original, aparecem a centenas de
  // pixels. Daí a capa gigante; e como é a mesma lista que serve de
  // referência para posicionar os fios de um trecho novo, os fios internos
  // também nasciam espalhados.
  //
  // Só aparecia do segundo pedaço em diante porque o PRIMEIRO ainda encontra
  // os fios originais inteiros — é justamente a emenda dele que os parte.
  if (Number.isFinite(oldWire._busLaneIndex)) {
    firstHalf._busLaneIndex = oldWire._busLaneIndex;
    secondHalf._busLaneIndex = oldWire._busLaneIndex;
  }
  firstHalf._busExtensionLane = !!oldWire._busExtensionLane;
  secondHalf._busExtensionLane = !!oldWire._busExtensionLane;
  if (oldWire._busBranchId) {
    firstHalf._busBranchId = oldWire._busBranchId;
    secondHalf._busBranchId = oldWire._busBranchId;
  }
  if (oldWire._busJoinedTo) {
    firstHalf._busJoinedTo = oldWire._busJoinedTo;
    secondHalf._busJoinedTo = oldWire._busJoinedTo;
  }
  if (bundle.memberWires) {
    const idx = bundle.memberWires.indexOf(oldWire);
    if (idx >= 0) bundle.memberWires.splice(idx, 1, firstHalf, secondHalf);
  }
  // A ESPESSURA da capa NÃO muda por causa disto (task #426 — usuário: "ao
  // emendar um fio em um dos fios internos do barramento, o retângulo não
  // deve mudar de espessura"): "memberWires" cresce de 1 a cada emenda (um
  // fio vira duas metades), mas a largura da capa é definida por
  // "bundle.laneCount" — a quantidade de fios PRINCIPAIS —, que só muda pelo
  // controle do cabeçalho. Ver coverThickness(), bus-component.js.
}

/**
 * Todos os pedaços derivados que precisam acompanhar um conjunto de
 * "zonas-semente" (traçados AO VIVO — bus.path ou branch.path, nunca cópias)
 * quando ELAS são movidas no modo "como fio": todo pedaço cujo PONTO DE
 * SOLDA (branch._weldParentPoint) vive dentro de uma zona-semente, mais
 * recursivamente todo pedaço que solde num pedaço já encontrado —
 * exatamente o mesmo raciocínio de um fio comum preso a um NÓ compartilhado
 * (ver esqueleto de teste do usuário, task #480): mover o nó leva junto tudo
 * que nasce nele, direto ou por tabela.
 *
 * IDENTIDADE, não mais PROXIMIDADE (task NOVA — usuário, depois de unir dois
 * barramentos pelos vértices centrais: "testei mexer todos os vértices (com
 * Mover: Como fio) e, em um deles, mexe um outro vértice do outro T. Os
 * vértices devem ser independentes"). A versão antiga decidia "este pedaço
 * está soldado aqui?" por DISTÂNCIA (a ponta inicial dele caía a poucos
 * pixels de algum ponto já em movimento) — bastava enquanto um barramento
 * só podia se soldar em SI MESMO: dentro de um "T" ou "cruz" desenhado à
 * mão, dois vértices SEM nenhuma relação real raramente ficam tão perto um
 * do outro sem serem, de fato, o mesmo ponto. Depois de _busMergeBundles
 * (bus-component.js) — que funde dois barramentos ANTES independentes num
 * único objeto, ligados por um ramo de ligação — isso deixou de valer: a
 * PONTA FINAL do ramo de ligação é, de propósito, o MESMO OBJETO que o
 * vértice de solda do OUTRO lado (é assim que a capa continua unida) — mas
 * isso não faz o ramo PRÓPRIO daquele outro lado (que nasceu solda ali BEM
 * ANTES da fusão, sem nenhuma relação com o barramento que está sendo
 * arrastado agora) passar a fazer parte desta cadeia. A versão antiga
 * confundia as duas coisas: ao incluir o ramo de ligação (correto — ele
 * solda de verdade no que está sendo arrastado), ela também espalhava TODOS
 * os pontos dele como novas "zonas" — inclusive a ponta final, coincidente
 * com o vértice do outro barramento — e qualquer pedaço daquele OUTRO lado
 * que "nascesse" bem ali (por ter sido soldado a ele antes da fusão, sem
 * nenhuma ligação com o ramo novo) era recrutado por engano. Agora usa-se
 * _busFindWeldParent — a mesma busca por identidade/topologia usada em todo
 * o resto do sistema de solda — que resolve corretamente que o "dono" de
 * cada vértice compartilhado é sempre o PRIMEIRO pedaço (tronco ou ramo) que
 * o contém na ordem real da topologia, nunca os dois ao mesmo tempo.
 */
function _busBranchesTouchingSeeds(bus, seedPaths, originalBranches) {
  const dentro = new Set();
  const pathsEmMovimento = new Set((seedPaths || []).filter((p) => p && p.length));
  let mudou = true;
  while (mudou) {
    mudou = false;
    (bus.branches || []).forEach((b) => {
      if (!b || dentro.has(b)) return;
      // Auto-cura (mesma regra de _busResolveWeldTarget): um ramo muito
      // antigo, salvo antes da referência fixa de solda existir, ainda pode
      // não ter "_weldParentPoint" — resolve (e grava, para sempre) por
      // proximidade só desta vez, exatamente como qualquer outro lugar do
      // código já faz.
      if (!b._weldParentPoint && typeof _busResolveWeldTarget === 'function') {
        _busResolveWeldTarget(bus, b);
      }
      if (!b._weldParentPoint || typeof _busFindWeldParent !== 'function') return;
      const found = _busFindWeldParent(bus, b._weldParentPoint);
      if (found && pathsEmMovimento.has(found.path)) {
        dentro.add(b);
        pathsEmMovimento.add(b.path);
        mudou = true;
      }
    });
  }
  return dentro;
}

/**
 * Cadeia de pedaços derivados que precisa acompanhar "raiz" quando ela é
 * movida sozinha no modo "como fio" (task #467): a própria, mais todo pedaço
 * cujo ponto de solda vive dentro da cadeia — recursivamente. Ver
 * _busBranchesTouchingSeeds, acima — "raiz" entra sempre, mesmo sem nada
 * soldado nela (é ela quem foi clicada). Usa "raiz.path" AO VIVO (nunca uma
 * cópia do instantâneo original) — a busca por identidade precisa comparar
 * contra o MESMO array que _busFindWeldParent enxerga na topologia atual.
 */
function _busBranchChain(bus, raiz, originalBranches) {
  const dentro = _busBranchesTouchingSeeds(bus, [raiz && raiz.path], originalBranches);
  dentro.add(raiz);
  return dentro;
}

/**
 * Fio interno de barramento que serve de "porta de entrada" para o destaque
 * do caminho elétrico quando o cursor está sobre um NÓ DE EMENDA (task #464).
 * O hover dá prioridade ao nó (findNearestPlacedNode vem antes de findWireAt),
 * então parar em cima de uma emenda trocava o alvo de "fio" para "nó" e o
 * destaque com ALT simplesmente sumia. Basta achar qualquer fio do feixe que
 * termine naquele nó: a busca em largura (busConnectedGroup) reencontra todo
 * o resto a partir dele.
 */
function busWireAtNode(node) {
  const bundle = node && node._busGroup;
  if (!bundle) return null;
  return (bundle.memberWires || []).find((w) => w
    && (w.fromNode === node || w.toNode === node
      || w.fromObject === node || w.toObject === node)) || null;
}

/**
 * Rastreador central das teclas de controle: acertado a cada tecla E a cada
 * evento do mouse, então uma tecla nunca fica "presa" quando o keyup se perde
 * (troca de janela, menu do navegador, diálogo roubando o foco). Mudou o SHIFT,
 * redesenha — a prévia acompanha a tecla mesmo com o mouse parado.
 */
window._modKeys = { shift: false, ctrl: false, alt: false };
(function () {
  const acerta = (shift, ctrl, alt) => { const m = window._modKeys; if (m.shift === shift && m.ctrl === ctrl && m.alt === alt) return; m.shift = shift; m.ctrl = ctrl; m.alt = alt; if (typeof engine !== 'undefined' && typeof engine.requestRender === 'function') engine.requestRender(); };
  ['keydown', 'keyup', 'mousemove', 'mousedown', 'mouseup', 'wheel'].forEach((t) => window.addEventListener(t, (e) => acerta(!!e.shiftKey, !!(e.ctrlKey || e.metaKey), !!e.altKey), { capture: true, passive: true }));
  window.addEventListener('blur', () => acerta(false, false, false));
})();

/** Estado ATUAL de uma tecla de controle ('alt' | 'ctrl' | 'shift') — a fonte a usar quando não há um evento em mãos. */
function modifierKeyDown(nome) {
  const mods = (typeof window !== 'undefined' && window._modKeys) || null;
  return !!(mods && mods[nome]);
}

function insertNodeOnWireAt(engine, wire, worldX, worldY, options) {
  const points = wire.worldPoints();
  if (!points) return null;

  // "snap: false" (task #460) — usado pelas emendas dos fios INTERNOS do
  // barramento. Um fio do feixe corre deslocado do traçado da capa, então o
  // ponto de emenda quase nunca cai num ponto da grade; encaixá-lo à força
  // empurrava o nó até 5px para o lado, e a bolinha da emenda aparecia
  // desalinhada do fio emendado (relato do usuário: "fiz uma emenda num
  // pedaço que já estava na grade e o círculo não ficou alinhado"). Já foi
  // dito antes que as quebras internas do barramento podem não se alinhar à
  // grade — é este o caso.
  const wantSnap = !(options && options.snap === false);

  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const proj = closestPointOnSegment(worldX, worldY, points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
    if (proj.dist <= WIRE_SEGMENT_HIT_DISTANCE && proj.dist < bestDist) {
      bestDist = proj.dist;
      best = { index: i, point: wantSnap ? snapToWorldGrid(proj) : { x: proj.x, y: proj.y } };
    }
  }
  if (!best) return null;

  const node = new GridNode(nextGridNodeId(), best.point.x, best.point.y);

  const beforePath = wire.path.slice(0, best.index);
  const afterPath = wire.path.slice(best.index);

  const firstHalf = new WireObject(
    wire.fromNode ? null : wire.fromObject,
    wire.fromNode ? null : wire.fromTerminalId,
    null,
    null,
    beforePath,
  );
  if (wire.fromNode) firstHalf.fromNode = wire.fromNode;
  firstHalf.toNode = node;

  const secondHalf = new WireObject(
    null,
    null,
    wire.toNode ? null : wire.toObject,
    wire.toNode ? null : wire.toTerminalId,
    afterPath,
  );
  secondHalf.fromNode = node;
  if (wire.toNode) secondHalf.toNode = wire.toNode;

  const idx = engine.objects.indexOf(wire);
  if (idx >= 0) engine.objects.splice(idx, 1, firstHalf, secondHalf);
  else engine.objects.push(firstHalf, secondHalf);
  engine.objects.push(node);
  _propagateBusGroupOnSplit(wire, firstHalf, secondHalf);

  return node;
}

/**
 * Ao colocar um componente novo na grade (ver CustomComponentTool.onClick):
 * se algum terminal dele caiu bem em cima do traçado de um fio já existente,
 * pergunta ao usuário (um diálogo por terminal, em sequência) se é para
 * ligar ali — "conectar terminal <nome> no fio já existente <nome>?". Sim
 * insere um nó naquele ponto do fio (dividindo-o em dois, ver
 * insertNodeOnWireAt) e liga o terminal a esse nó com um fio novo; Não
 * simplesmente deixa o componente ali, sem ligação nenhuma nesse terminal
 * (pode ser ligado à mão depois, com a ferramenta "Fio"). Assíncrona
 * (showChoiceDialog) — a inserção do componente em si já terminou, isto só
 * ajusta o resultado um instante depois, sem travar nada.
 */
async function maybeConnectTerminalsToWires(engine, obj) {
  for (const t of obj.definition.terminals) {
    const worldX = obj.x + t.x;
    const worldY = obj.y + t.y;
    const wire = findWireAt(engine, worldX, worldY);
    if (!wire) continue;

    const terminalName = t.role || t.id;
    const wireName = wireDisplayLabel(engine, wire);
    // eslint-disable-next-line no-await-in-loop
    const choice = await showChoiceDialog({
      title: 'Ligar ao fio existente',
      message: `Conectar terminal ${terminalName} no fio já existente ${wireName}?`,
      choices: [
        { label: 'Sim', value: 'yes', primary: true },
        { label: 'Não', value: 'no' },
      ],
    });
    if (choice !== 'yes') continue;

    if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Terminal ligado ao fio');
    const node = insertNodeOnWireAt(engine, wire, worldX, worldY);
    if (!node) continue;
    const connectingWire = new WireObject(obj, t.id, null, null, []);
    connectingWire.toNode = node;
    engine.add(connectingWire);
  }
}

/**
 * Seleção de fio: um estado GLOBAL (wire.selected, na própria instância),
 * compartilhado pelas ferramentas "Fio", "Selecionar" e "Mover componente" —
 * assim, selecionar um fio numa delas e trocar de ferramenta não perde a
 * seleção (ex.: selecionar com "Selecionar" e depois arrastar a quebra com
 * "Mover componente"). No máximo um fio selecionado por vez.
 */
function findSelectedWire(engine) {
  return engine.objects.find((o) => o instanceof WireObject && o.selected) || null;
}

/** Desmarca qualquer fio selecionado (visual + quebras arrastáveis somem). */
function deselectAllWires(engine) {
  for (const o of engine.objects) {
    if (o instanceof WireObject) o.selected = false;
  }
}

/** Seleciona exatamente este fio, desmarcando qualquer outro. */
function selectWire(engine, wire) {
  deselectAllWires(engine);
  if (wire) wire.selected = true;
}

/**
 * Seleção de um NÓ (GridNode) sozinho — fora da seleção múltipla (ver
 * getMultiSelection, mais abaixo) — mesmo padrão de findSelectedWire/
 * selectWire/deselectAllWires logo acima: um estado GLOBAL (node.selected na
 * própria instância), no máximo um por vez, compartilhado entre
 * "Selecionar" e "Mover componente". Um nó assim selecionado fica "ativo"
 * (branco — ver GridNode.render), igual a um fio selecionado (contorno
 * branco) ou um componente selecionado.
 */
function findSelectedNode(engine) {
  return engine.objects.find((o) => o instanceof GridNode && o.selected) || null;
}

/** Desmarca qualquer nó selecionado sozinho (não mexe na seleção múltipla — ver clearMultiSelection). */
function deselectAllNodes(engine) {
  for (const o of engine.objects) {
    if (o instanceof GridNode) o.selected = false;
  }
}

/** Seleciona exatamente este nó, desmarcando qualquer outro. */
function selectNode(engine, node) {
  deselectAllNodes(engine);
  if (node) node.selected = true;
}

/** Índice da quebra do fio sob (worldX, worldY), dentro do raio de agarrar — ou null. */
function hitTestWireBreakpoint(wire, worldX, worldY) {
  for (let i = 0; i < wire.path.length; i++) {
    const p = wire.path[i];
    if (Math.hypot(p.x - worldX, p.y - worldY) <= WIRE_HANDLE_HIT_RADIUS) return i;
  }
  return null;
}

/**
 * Texto de um terminal para mostrar ao usuário: o rótulo (role), se o
 * terminal tiver um definido (ex.: "common", "coilA", "a") — senão cai no id
 * interno (ex.: "t2"), que é só um identificador técnico sem muito sentido
 * para quem está montando o circuito.
 */
function terminalDisplayLabel(object, terminalId) {
  const terminal = object && object.definition && (object.definition.terminals || []).find((t) => t.id === terminalId);
  return (terminal && terminal.role) || terminalId;
}

/**
 * Abre o diálogo de informações do fio: quais terminais ele liga e a tensão
 * sobre ele. Se a simulação estiver ativa (ver CircuitSimulator), usa a
 * tensão REAL calculada pela rede elétrica (obj._netVoltages); senão cai no
 * valor "herdado" da fonte de um dos componentes ligados (ver sourceInfo()),
 * só como referência estática.
 */
async function openWireDialog(wire, engine) {
  // Um lado pode terminar num NÓ (GridNode — ver WireTool) em vez de num
  // terminal de componente; nesse caso não há "objeto"/"terminal" para
  // descrever, só o próprio nó.
  const fromLabel = wire.fromObject
    ? `${wire.fromObject.definition.name} (${terminalDisplayLabel(wire.fromObject, wire.fromTerminalId)})`
    : 'Nó';
  const toLabel = wire.toObject
    ? `${wire.toObject.definition.name} (${terminalDisplayLabel(wire.toObject, wire.toTerminalId)})`
    : 'Nó';

  const lida = resolveWireVoltage(engine, wire);
  const voltageText = !lida ? 'A simulação está parada: ligue-a para ver a tensão.' : (lida.floating ? 'Flutuando: não está ligado a nenhuma fonte, Vcc ou GND.' : medidaComUnidade(lida.voltage, 'V'));

  // "Nome" (ver wire.label, WireObject): pedido do usuário — identificador
  // editável do fio, usado no lugar do id cru (ver wireDisplayLabel) sempre
  // que definido — é por ESTE nome/identificador que o fio passa a ser
  // reconhecido em qualquer lugar que precise listá-lo (ex.: o seletor "a
  // qual fio deste barramento ligar", ver openBusConnectionPickerDialog,
  // bus-component.js).
  const result = await showFormDialog({
    title: 'Fio',
    fields: [
      { key: 'id', label: 'Identificador', type: 'static', value: wire.id },
      { key: 'label', label: 'Nome (opcional)', type: 'text', value: wire.label || '' },
      { key: 'terminals', label: 'Terminais ligados', type: 'static', value: `${fromLabel} — ${toLabel}` },
      { key: 'voltage', label: 'Tensão', type: 'static', value: voltageText },
    ],
    confirmLabel: 'Salvar',
    cancelLabel: 'Fechar',
  });
  const nome = result ? (result.label || '').trim() || null : wire.label || null;
  if (nome === (wire.label || null)) return;
  if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Nome do fio alterado');
  wire.label = nome; if (engine && typeof engine.requestRender === 'function') engine.requestRender();
}

/**
 * Tensão de um fio: { voltage, floating }, ou null se a simulação está
 * desligada ou se o fio não chega a componente nenhum. O motor já numerou a
 * rede de cada fio ao compilar o circuito (ver motor-simulacao.js), então é só
 * uma consulta (v0.195: antes percorria todos os fios da grade a cada quadro).
 */
function resolveWireVoltage(engine, wire) {
  const motor = engine && engine.simulationActive ? engine._motorCircuito : null;
  return motor ? motor.tensaoDoFio(wire) : null;
}

/**
 * ENCAIXE DE ÂNGULO (tecla SHIFT) — fios, barramento, setas, linhas, alças e
 * arrasto de componentes. Devolve o ponto que fica sob o cursor na direção
 * múltipla de "passo" graus mais próxima de ref -> alvo. O passo de cada
 * ferramenta (fios 45°, desenhos 15°) pode ser trocado por um só para tudo em
 * Configurações ("Encaixe de ângulo com SHIFT").
 * naGrade: o comprimento anda de casa em casa da grade SEM sair da direção — uma
 * linha deitada continua exatamente deitada mesmo saindo de um terminal que não
 * está na grade.
 */
function encaixarAngulo(ref, alvo, passo, naGrade) {
  const dx = alvo.x - ref.x; const dy = alvo.y - ref.y; if (Math.hypot(dx, dy) < 1e-9) return { x: alvo.x, y: alvo.y };
  const escolhido = typeof appSettings !== 'undefined' ? Number(appSettings.shiftAngleStep) : 0; const p = ((escolhido > 0 ? escolhido : passo) * Math.PI) / 180;
  const a = Math.round(Math.atan2(dy, dx) / p) * p; let ux = Math.cos(a); let uy = Math.sin(a); if (Math.abs(ux) < 1e-9) ux = 0; if (Math.abs(uy) < 1e-9) uy = 0;
  let t = dx * ux + dy * uy;
  if (naGrade && !(typeof appSettings !== 'undefined' && appSettings.gridSnapEnabled === false)) {
    const g = _effectiveGridSnapSpacing(); const deitado = Math.abs(ux) >= Math.abs(uy) - 1e-9; const r = deitado ? ref.x : ref.y; const u = deitado ? ux : uy; t = (Math.round((r + u * t) / g) * g - r) / u;
  }
  return { x: Math.round((ref.x + ux * t) * 1e4) / 1e4, y: Math.round((ref.y + uy * t) * 1e4) / 1e4 };
}

/**
 * SHIFT ao arrastar uma quebra ENTRE dois pontos fixos: além de alinhar com um
 * deles, encaixa no canto que alinha com os DOIS quando o cursor passa perto.
 */
function encaixarEntre(a, b, alvo, passo, perto) {
  const opcoes = [a, b].filter(Boolean).map((q) => encaixarAngulo(q, alvo, passo, true)); const p = (passo * Math.PI) / 180;
  if (a && b) {
    let melhor = null;
    for (let i = 0; i < Math.PI / p - 1e-9; i++) for (let j = 0; j < Math.PI / p - 1e-9; j++) {
      const ux = Math.cos(i * p); const uy = Math.sin(i * p); const vx = Math.cos(j * p); const vy = Math.sin(j * p); const det = ux * vy - uy * vx; if (Math.abs(det) < 1e-9) continue;
      const t = ((b.x - a.x) * vy - (b.y - a.y) * vx) / det; const q = { x: a.x + ux * t, y: a.y + uy * t }; const d = Math.hypot(q.x - alvo.x, q.y - alvo.y); if (d < perto && (!melhor || d < melhor.d)) melhor = { ...q, d };
    }
    if (melhor) return { x: melhor.x, y: melhor.y };
  }
  return opcoes.sort((q, r) => Math.hypot(q.x - alvo.x, q.y - alvo.y) - Math.hypot(r.x - alvo.x, r.y - alvo.y))[0] || { x: alvo.x, y: alvo.y };
}

/**
 * Nó da grade principal — mesma ideia do "Node" do editor de componentes
 * (peça de amarração onde vários fios se encontram, sem ser terminal de
 * nenhum componente), só que aqui é um objeto de PRIMEIRA CLASSE da grade
 * (engine.objects), em coordenadas do mundo — assim participa do
 * render/save/seleção normalmente, junto com componentes e fios. Um
 * WireObject pode terminar num Node (via fromNode/toNode) em vez de num
 * terminal (fromObject/fromTerminalId) — ver WireObject abaixo. Como é uma
 * peça própria (com x/y real), qualquer fio que o referencie por OBJETO
 * (não por id) o segue ao vivo se for arrastado (ver WireTool, arrastar nó).
 */
class GridNode {
  constructor(id, x, y) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.selected = false;
  }

  update() {}

  render(ctx, camera) {
    const sx = this.x * camera.scale + camera.x;
    const sy = this.y * camera.scale + camera.y;
    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(3, 5 * camera.scale), 0, Math.PI * 2);
    ctx.fillStyle = this.selected ? '#ffffff' : '#4fc3f7';
    ctx.fill();
    ctx.restore();
  }
}

let _gridNodeCounter = 0;
/** Gera um id novo e único para um GridNode (ex.: "node1", "node2", ...). */
function nextGridNodeId() {
  _gridNodeCounter += 1;
  return `node${_gridNodeCounter}`;
}

let _wireIdCounter = 0;
/**
 * Gera um identificador novo e único para um fio (ex.: "fio1", "fio2", ...)
 * — pedido do usuário: "os fios têm que ter identificadores, e por esses
 * identificadores é que eles são identificados quando estão ligados ao
 * barramento". Antes, um fio só era referenciado pela posição dele na lista
 * de fios da grade no momento de mostrar algo (ver wireDisplayLabel, "Fio N")
 * — instável (apagar um fio mais antigo muda o número de TODOS os fios
 * depois dele) e nada útil pra reconhecer o MESMO fio de novo depois (ex.:
 * ao reabrir o seletor de conexão de um barramento). Um id sequencial,
 * atribuído uma vez na criação e NUNCA recalculado depois, resolve as duas
 * coisas — ver uso em wireDisplayLabel/openWireDialog/
 * openBusConnectionPickerDialog/openBusInfoDialog.
 */
function nextWireId() {
  _wireIdCounter += 1;
  return `fio${_wireIdCounter}`;
}

class WireObject {
  constructor(fromObject, fromTerminalId, toObject, toTerminalId, path = []) {
    // Identificador ESTÁVEL (ver nextWireId, acima) — nunca muda depois de
    // criado, mesmo que outros fios sejam apagados/reordenados. "label"
    // (opcional, editável em openWireDialog): um nome à mão (ex.: "Fase A"),
    // preferido sobre o id cru sempre que definido — ver wireDisplayLabel.
    this.id = nextWireId();
    this.label = null;
    this.fromObject = fromObject || null;
    this.fromTerminalId = fromTerminalId || null;
    // Lado "de" terminando num NÓ (GridNode) em vez de num terminal de
    // componente — mutuamente exclusivo com fromObject/fromTerminalId
    // (quando fromNode está definido, os outros dois ficam null). Ver
    // GridNode acima e WireTool (_promoteBreakpointToNode/_insertNodeOnWireLine).
    this.fromNode = null;
    this.toObject = toObject || null;
    this.toTerminalId = toTerminalId || null;
    this.toNode = null;
    this.path = path; // pontos intermediários (no mundo), entre os dois extremos
    this.selected = false; // realce visual + pontos de quebra arrastáveis, enquanto selecionado
  }

  _endpoint(object, terminalId) {
    if (!object) return null;
    // Se este terminal estiver escondido dentro de uma caixa "Montar
    // componente" colapsada (ver composite-component.js), o fio deve
    // terminar visualmente no terminal EXPOSTO na caixa, não na posição
    // real (agora escondida) do componente interno — a ligação elétrica em
    // si não muda em nada, só o ponto onde isto é DESENHADO.
    if (typeof findCompositeTerminalPosition === 'function') {
      const redirected = findCompositeTerminalPosition(object, terminalId);
      if (redirected) return redirected;
    }
    const t = object.definition.terminals.find((term) => term.id === terminalId);
    if (!t) return null;
    return { x: object.x + t.x, y: object.y + t.y };
  }

  _endpointFrom() {
    if (this.fromNode) {
      if (typeof findCompositeNodePosition === 'function') {
        const redirected = findCompositeNodePosition(this.fromNode);
        if (redirected) return redirected;
      }
      return { x: this.fromNode.x, y: this.fromNode.y };
    }
    return this._endpoint(this.fromObject, this.fromTerminalId);
  }

  _endpointTo() {
    if (this.toNode) {
      if (typeof findCompositeNodePosition === 'function') {
        const redirected = findCompositeNodePosition(this.toNode);
        if (redirected) return redirected;
      }
      return { x: this.toNode.x, y: this.toNode.y };
    }
    return this._endpoint(this.toObject, this.toTerminalId);
  }

  /** Todos os pontos do fio no mundo: extremo inicial -> quebras -> extremo final (ou null se algum terminal/nó sumiu). */
  worldPoints() {
    const from = this._endpointFrom();
    const to = this._endpointTo();
    if (!from || !to) return null;
    return [from, ...this.path, to];
  }

  update(dt, engine) {}

  render(ctx, camera, canvas, engine) {
    const points = this.worldPoints();
    if (!points) return;

    // Destaque de "fio energizado" + setinha de sentido: só fazem sentido
    // com a simulação ligada, e só quando o toggle correspondente (ver
    // settings.js/openSettingsDialog) está ligado. appSettings é declarado
    // em main.js (script carregado depois) — lido aqui só em tempo de
    // execução (nunca no carregamento do arquivo), então o valor já existe
    // quando esta função de fato roda; typeof cai num padrão "ligado" se por
    // algum motivo appSettings não existir ainda (ex.: chamada isolada de
    // teste), pra nunca esconder o recurso à toa.
    const highlightSetting = typeof appSettings === 'undefined' || appSettings.highlightEnergizedWires !== false;
    const directionSetting = typeof appSettings === 'undefined' || appSettings.showCurrentDirection !== false;
    let energized = false;
    if (engine && engine.simulationActive && (highlightSetting || directionSetting)) {
      const info = resolveWireVoltage(engine, this);
      // "Energizado" = tensão real (não flutuando) e acima de um limiar
      // pequeno (evita destacar por causa de ruído de ponto flutuante perto
      // de 0V) — não usa o "nível alto" de nenhum componente em especial
      // (workingVoltage), já que um fio solto pode não ter nenhum
      // componente com esse conceito nas duas pontas.
      if (info && !info.floating && Math.abs(info.voltage) > 0.3) energized = true;
    }

    ctx.save();
    if (this.selected) {
      ctx.strokeStyle = '#ffffff';
    } else if (energized && highlightSetting) {
      ctx.strokeStyle = '#ffca28'; // âmbar: fio com tensão real, distinto do azul "sem energia" de sempre
    } else {
      ctx.strokeStyle = '#4fc3f7';
    }
    // (v0.193: a espessura/cantos do botão "Trilhas…" valem só para a Placa e o
    // 3D — no 2D e no Diagrama de blocos o fio volta a ser como sempre foi.)
    ctx.lineWidth = this.selected ? Math.max(2, 3.5 * camera.scale) : Math.max(1.5, 2.5 * camera.scale);
    // Cantos arredondados nas quebras (wire.path): sem isso, um ângulo bem
    // fechado numa quebra vira um "bico" pontudo (o padrão do canvas,
    // lineJoin 'miter', estica a ponta proporcionalmente ao ângulo — quanto
    // mais fechado, mais pontudo). 'round' desenha um arco no lugar,
    // independente do ângulo. lineCap 'round' é só para as duas pontas do
    // traçado (terminais) ficarem com a mesma cara arredondada.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    points.forEach((p, i) => {
      const sx = p.x * camera.scale + camera.x;
      const sy = p.y * camera.scale + camera.y;
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    });
    ctx.stroke();
    ctx.restore();

    // pontos de quebra arrastáveis, visíveis enquanto o fio está selecionado
    if (this.selected && this.path.length > 0) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      for (const p of this.path) {
        const sx = p.x * camera.scale + camera.x;
        const sy = p.y * camera.scale + camera.y;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(3, 5 * camera.scale), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Setinha de SENTIDO aproximado da corrente (ver
    // atualizarSentidoDosFios, logo abaixo desta classe): só desenhada
    // quando o fio está energizado, a opção está ligada, e dá pra saber
    // qual ponta está mais perto (em número de fios) de uma origem
    // (Vcc/GND/fonte/saída de porta lógica) — sem isso (ex.: fio isolado,
    // sem nenhuma origem reconhecida alcançável), não desenha nada em vez
    // de arriscar um sentido errado.
    if (energized && directionSetting && engine) {
      atualizarSentidoDosFios(engine);
      if (this._sentido) this._renderDirectionArrow(ctx, camera, points, this._sentido > 0);
    }
  }

  /**
   * Desenha uma setinha simples (triângulo) no meio do traçado do fio
   * (achado por comprimento acumulado, não por índice de ponto — path com
   * segmentos bem desiguais não fica enviesado), apontando no sentido do
   * array "points" (this.worldPoints(), sempre do lado "from" pro lado
   * "to") quando forward=true, ou o sentido oposto quando forward=false.
   */
  _renderDirectionArrow(ctx, camera, points, forward) {
    const segLengths = [];
    let total = 0;
    for (let i = 0; i < points.length - 1; i += 1) {
      const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
      segLengths.push(len);
      total += len;
    }
    if (total <= 0) return;

    let target = total / 2;
    let segIndex = 0;
    while (segIndex < segLengths.length - 1 && target > segLengths[segIndex]) {
      target -= segLengths[segIndex];
      segIndex += 1;
    }
    const a = points[segIndex];
    const b = points[segIndex + 1];
    const segLen = segLengths[segIndex] || 1;
    const t = Math.max(0, Math.min(1, target / segLen));
    const midX = a.x + (b.x - a.x) * t;
    const midY = a.y + (b.y - a.y) * t;
    let angle = Math.atan2(b.y - a.y, b.x - a.x);
    if (!forward) angle += Math.PI;

    const sx = midX * camera.scale + camera.x;
    const sy = midY * camera.scale + camera.y;
    const size = Math.max(5, 7 * camera.scale);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(angle);
    ctx.fillStyle = '#ffca28';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.6, size * 0.6);
    ctx.lineTo(-size * 0.6, -size * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * "Distância" (em NÚMERO DE FIOS, não elétrica de verdade — não é resistência
 * nem tempo) de cada ponto da grade (terminal de componente OU nó) até o
 * DRIVER mais próximo: um terminal que ORIGINA um valor — o barramento
 * Vcc/GND, o polo de uma fonte, ou a saída de uma porta lógica — em vez de
 * só REPASSAR um valor adiante (ex.: um contato de relé/chave fechado). Usada
 * só para decidir o SENTIDO da setinha de "corrente" desenhada em cada fio
 * energizado (ver WireObject.render/_renderDirectionArrow acima) — não é um
 * cálculo elétrico de verdade: um fio ideal (resistência zero — ver o
 * comentário sobre GND/Vcc/fios em computeCircuitNets) não tem "sentido de
 * corrente" próprio, já que as duas pontas são o MESMO nó elétrico (mesma
 * tensão). É só uma convenção visual, pensada pro caso comum (sem malhas/
 * laços): a seta aponta de quem está mais PERTO (em fios) de uma origem para
 * quem está mais LONGE — o sentido intuitivo que o usuário espera ver (a
 * corrente "sai" da fonte/Vcc/GND/porta lógica e "chega" na carga). Num
 * circuito com laços fechados ou mais de uma origem "competindo" pelo mesmo
 * fio, o resultado pode não bater com o sentido real — por isso o recurso
 * pode ser desligado (ver openSettingsDialog).
 *
 * v0.195: o resultado só depende das LIGAÇÕES, então é calculado uma vez por
 * compilação do circuito (motor-simulacao.js) e guardado em cada fio
 * (wire._sentido: 1 = do lado "from" para o "to", −1 = ao contrário, 0 = não
 * se sabe). Antes era refeito a cada quadro, comparando todos os fios com
 * todos os pontos.
 */
function atualizarSentidoDosFios(engine) {
  const motor = engine._motorCircuito;
  if (!motor || !motor.fios || motor._sentidoDe === motor.estat.compilacoes) return;
  motor._sentidoDe = motor.estat.compilacoes;

  const porTerminal = new Map(); const porNo = new Map(); // ponto -> { fios, dist }
  const ponto = (obj, id, no) => {
    if (no) { let p = porNo.get(no); if (!p) { p = { fios: [], dist: -1 }; porNo.set(no, p); } return p; }
    if (!obj) return null;
    let m = porTerminal.get(obj); if (!m) { m = new Map(); porTerminal.set(obj, m); }
    let p = m.get(id); if (!p) { p = { fios: [], dist: -1 }; m.set(id, p); }
    return p;
  };
  const pontas = motor.fios.map((w) => {
    const a = ponto(w.fromObject, w.fromTerminalId, w.fromNode); const b = ponto(w.toObject, w.toTerminalId, w.toNode);
    if (a && b) { a.fios.push(b); b.fios.push(a); }
    return [a, b];
  });

  const fila = [];
  const origem = (obj, id) => { const m = porTerminal.get(obj); const p = m && m.get(id); if (p && p.dist < 0) { p.dist = 0; fila.push(p); } };
  for (const obj of motor.comps) {
    const def = obj.definition;
    // Saída de porta lógica; e qualquer terminal de Vcc/GND/fonte.
    (def.gates || []).forEach((g) => { const t = resolveTerminal(def, g.output); if (t) origem(obj, t.id); });
    if (def.kind === 'vcc' || def.kind === 'gnd' || (def.sources && def.sources.length)) (def.terminals || []).forEach((t) => origem(obj, t.id));
  }
  for (let k = 0; k < fila.length; k++) for (const p of fila[k].fios) if (p.dist < 0) { p.dist = fila[k].dist + 1; fila.push(p); }

  motor.fios.forEach((w, i) => {
    const [a, b] = pontas[i];
    w._sentido = !a || !b || a.dist < 0 || b.dist < 0 || a.dist === b.dist ? 0 : (a.dist < b.dist ? 1 : -1);
  });
}

/* ------------------------------------------------------------------------
 * Simulação elétrica: uma versão bem simplificada, sem resistências nem
 * corrente de verdade — só propagação de tensão através de "redes" (nets):
 * grupos de terminais que estão eletricamente ligados entre si (por fios ou
 * por conexões internas de um componente) e por isso têm todos a mesma
 * tensão. Só existe enquanto engine.simulationActive está ligado (botão
 * "Ativar animação" na barra lateral) — sem isso, é só desenho + ligações,
 * sem nenhuma tensão calculada.
 * ------------------------------------------------------------------------ */

/** Primeiro terminal da definição com o "role" pedido (ex.: "common", "na", "nf", "coilA", "coilB"). */
function findTerminalByRole(definition, role) {
  return (definition.terminals || []).find((t) => t.role === role) || null;
}

/**
 * Acha um terminal pelo id OU pelo role — usado para resolver as referências
 * usadas em logicRules/logicScript (o usuário pode escrever tanto o id
 * interno do terminal quanto seu "papel", ex.: "coilA").
 */
function resolveTerminal(definition, idOrRole) {
  if (!idOrRole) return null;
  const terminals = definition.terminals || [];
  // Peças "Resistor" do editor (ver ResistorPiece, component-editor.js) podem
  // ligar um terminal de verdade a um NÓ interno (definition.nodes) — mesma
  // ideia de findIconEndpoint, mais acima — por isso o nó também entra aqui,
  // não só role/id de terminal.
  return terminals.find((t) => t.id === idOrRole)
    || terminals.find((t) => t.role === idOrRole)
    || (definition.nodes || []).find((n) => n.id === idOrRole)
    || null;
}

/**
 * Motor de regras declarativas (definition.logicRules): uma lista de
 *   { when: [{ terminal, op, value }] ou [{ state, op, value }], connect: [[a, b], ...] }
 * Percorre as regras em ordem e devolve os pares "connect" da PRIMEIRA cuja
 * condição bate ("when" vazio = sempre bate, funciona como um "senão").
 * Cada condição lê OU a tensão de um terminal (campo "terminal", id ou role;
 * ex.: bobina de um relé) OU um valor de estado do próprio componente (campo
 * "state", ex.: "on" de uma chave clicável) — nunca os dois na mesma condição.
 * ctx = { voltage(idOrRole), state(key) } fornece essas leituras.
 * Se nenhuma regra bater, devolve [] (nenhuma conexão dinâmica).
 */
/**
 * Testa uma lista de condições "when" (mesmo formato usado por logicRules E
 * pelas animações — definition.animations[i].when) contra o ctx atual
 * ({ voltage(idOrRole), state(key) }). Lista vazia = sempre bate (funciona
 * como "senão"/padrão). Compartilhada por evaluateLogicRules e
 * pickActiveAnimation para as duas lerem condições exatamente da mesma
 * forma.
 *
 * Dois formatos aceitos (ver compileConditionExpression, js-expr-parser.js):
 *   - lista de cláusulas: [{terminal|state, op, value}, ...] — sempre um E
 *     (&&) implícito entre elas (formato original, sem OU).
 *   - lista de listas: [[...], [...]] — um OU (||) entre grupos, cada grupo
 *     por sua vez um E entre suas cláusulas (ex.: o relé usa isso para
 *     "energizado", que bate com QUALQUER uma das duas polaridades da
 *     bobina). Detectado olhando se o 1º elemento já é um array.
 */
function matchesConditions(conditions, ctx) {
  if (!conditions || conditions.length === 0) return true;
  if (Array.isArray(conditions[0])) {
    return conditions.some((group) => matchesConditions(group, ctx));
  }
  return conditions.every((cond) => {
    const v = cond.state !== undefined ? ctx.state(cond.state) : ctx.voltage(cond.terminal);
    const target = cond.value;
    const op = cond.op || '==';
    switch (op) {
      case '==': return typeof target === 'number' ? Math.abs(v - target) < 0.001 : v === target;
      case '!=': return typeof target === 'number' ? Math.abs(v - target) >= 0.001 : v !== target;
      case '>': return v > target;
      case '<': return v < target;
      case '>=': return v >= target;
      case '<=': return v <= target;
      default: return false;
    }
  });
}

function evaluateLogicRules(rules, ctx) {
  for (const rule of rules || []) {
    if (matchesConditions(rule.when, ctx)) return rule.connect || [];
  }
  return [];
}

/**
 * Escolhe qual animação (definition.animations) deve tocar agora, segundo a
 * condição "when" de cada uma (mesmo formato/motor de logicRules — ver
 * matchesConditions) — percorre em ordem e usa a PRIMEIRA cuja condição
 * bata ("when" vazio = sempre bate, funciona como padrão/"senão", útil como
 * última animação da lista). Devolve null se não houver nenhuma animação.
 */
function pickActiveAnimation(definition, ctx) {
  const animations = definition.animations || [];
  for (const anim of animations) {
    if (matchesConditions(anim.when, ctx)) return anim;
  }
  return animations[0] || null;
}

/**
 * Executa definition.logicScript (código do usuário) com uma API simples:
 *   api.voltage(idOuRole)   -> tensão atual desse terminal
 *   api.state(chave)        -> valor de estado do componente (ex.: "on" da chave)
 *   api.connect(a, b)       -> declara que os terminais a/b devem ficar ligados
 * Além de "api.xxx(...)", voltage/state/connect também existem SOLTOS (sem
 * o prefixo "api."), com o mesmo comportamento — unifica com a sintaxe já
 * usada no campo "Quando" das animações (ver js-expr-parser.js), que só
 * conhece chamadas soltas como voltage('coilA') (sem "api."). Assim o mesmo
 * jeito de escrever funciona nos dois lugares; api.voltage(...) continua
 * funcionando também, para não quebrar nenhum script já salvo.
 * O código roda dentro de uma function(api, voltage, state, connect,
 * definition) — compilada uma vez e cacheada na própria definição (mesmo
 * padrão usado para drawScript). Devolve uma lista de pares
 * [terminalIdA, terminalIdB], ou [] em caso de erro.
 */
function runComponentLogicScript(definition, ctx) {
  if (definition._compiledLogicSource !== definition.logicScript) {
    try {
      definition._compiledLogic = new Function('api', 'voltage', 'state', 'connect', 'definition', definition.logicScript);
      definition._compiledLogicSource = definition.logicScript;
      definition._compiledLogicError = null;
    } catch (err) {
      definition._compiledLogic = null;
      definition._compiledLogicSource = definition.logicScript;
      definition._compiledLogicError = err;
      avisarErroDeScript(definition, '_erroDaLogica', 'Lógica', err);
      return [];
    }
  }
  if (!definition._compiledLogic) return [];

  const rawPairs = [];
  const connect = (a, b) => rawPairs.push([a, b]);
  const api = { voltage: ctx.voltage, state: ctx.state, connect };
  try {
    definition._compiledLogic(api, ctx.voltage, ctx.state, connect, definition);
  } catch (err) {
    avisarErroDeScript(definition, '_erroDaLogica', 'Lógica', err); // antes falhava em silêncio: o componente só "não ligava nada"
    return [];
  }

  const resolved = [];
  for (const [a, b] of rawPairs) {
    const ta = resolveTerminal(definition, a);
    const tb = resolveTerminal(definition, b);
    if (ta && tb) resolved.push([ta.id, tb.id]);
  }
  return resolved;
}

/**
 * Conexões dinâmicas de uma definição segundo sua lógica DECLARATIVA
 * (logicRules tem prioridade sobre logicScript). Devolve null quando a
 * definição não tem nenhuma lógica declarativa configurada — nesse caso quem
 * chamou deve decidir um comportamento padrão (ver componentInternalConnections).
 */
function computeComponentConnections(definition, ctx) {
  if (Array.isArray(definition.logicRules) && definition.logicRules.length) {
    const pairs = evaluateLogicRules(definition.logicRules, ctx);
    const resolved = [];
    for (const [a, b] of pairs) {
      const ta = resolveTerminal(definition, a);
      const tb = resolveTerminal(definition, b);
      if (ta && tb) resolved.push([ta.id, tb.id]);
    }
    return resolved;
  }
  if (definition.logicScript && definition.logicScript.trim()) {
    return runComponentLogicScript(definition, ctx);
  }
  return null;
}

/**
 * Generaliza o "break-before-make" que antes só existia (hardcoded) para o
 * relé (kind:"relay"/armProgress): QUALQUER par de terminais que tenha um
 * Temporizador (TimerPiece, com seus dois nós próprios ligados por Contato a
 * esses dois terminais — ver component-editor.js) passa a ligar só
 * "activationMs" depois de o par ser desejado por computeComponentConnections
 * (logicRules/logicScript), e não na hora. Pares SEM temporizador nenhum
 * ligam/desligam instantaneamente, como sempre.
 *
 * Estado (obj._delayedPairState), guardado no objeto entre um quadro e o
 * próximo — mesma ideia de obj.logicState.armProgress do relé, só
 * generalizada para QUALQUER par de terminais que tenha temporizador, não só
 * "common"/"na"/"nf":
 *   - active: o par (chave "idA|idB", ordenada) que está de fato LIGADO agora.
 *   - pending: o par para o qual está CONTANDO o tempo (ainda não ligado).
 *   - elapsedMs: quanto tempo já passou contando para "pending".
 *
 * Quando o par desejado muda para um diferente do "active" atual, a ligação
 * anterior é desfeita NA HORA (break) e a contagem para o novo par começa do
 * zero (make, só depois do tempo do temporizador DESSE par) — exatamente
 * como a haste de um relé de verdade, que solta um contato antes de tocar o
 * outro, nunca os dois ao mesmo tempo. Pares retornados por
 * computeComponentConnections que NÃO tenham temporizador entre si passam
 * direto, sem esperar nada (comportamento de sempre).
 */
function applyTimedConnections(obj, desiredPairs, dt) {
  const definition = obj.definition;
  const timers = definition.timers || [];
  if (timers.length === 0) return desiredPairs;

  // Acha, para cada temporizador, a que DOIS terminais ele está ligado (pelos
  // Contatos que saem de cada um dos seus dois nós próprios) — um
  // temporizador sem os dois lados ligados a um terminal (solto, ou ligado só
  // a outro nó) não vira um "par com atraso" e é ignorado aqui.
  const terminalIds = new Set((definition.terminals || []).map((t) => t.id));
  const endpointOf = (nodeId) => {
    for (const c of definition.contacts || []) {
      if (c.from === nodeId) return c.to;
      if (c.to === nodeId) return c.from;
    }
    return null;
  };
  const keyOf = (a, b) => [a, b].sort().join('|');

  const timerPairs = new Map(); // "idA|idB" -> { a, b, activationMs }
  for (const timer of timers) {
    const a = endpointOf(timer.nodeAId);
    const b = endpointOf(timer.nodeBId);
    if (a && b && terminalIds.has(a) && terminalIds.has(b)) {
      const activationMs = (typeof timer.activationMs === 'number' && timer.activationMs > 0) ? timer.activationMs : 150;
      timerPairs.set(keyOf(a, b), { a, b, activationMs });
    }
  }
  if (timerPairs.size === 0) return desiredPairs;

  const timedDesired = desiredPairs.filter(([a, b]) => timerPairs.has(keyOf(a, b)));
  const passthrough = desiredPairs.filter(([a, b]) => !timerPairs.has(keyOf(a, b)));

  // Convenção legada do relé sempre pede exatamente 1 par com temporizador
  // (nunca 0, nunca 2 — "when: []" sempre bate com alguma coisa); com mais de
  // 1 desejado ao mesmo tempo (uso fora do relé), só o 1º é considerado.
  const desiredKey = timedDesired.length > 0 ? keyOf(timedDesired[0][0], timedDesired[0][1]) : null;

  if (!obj._delayedPairState) {
    // 1º quadro desta instância: começa já LIGADO no par desejado agora, sem
    // "esquentar" primeiro — um componente recém-colocado na grade começa na
    // posição de repouso de fábrica (ex.: relé descansando no NF), não no
    // meio de uma troca. Só troca DEPOIS ganha o atraso de verdade (abaixo).
    obj._delayedPairState = { active: desiredKey, pending: null, elapsedMs: 0 };
  }
  const state = obj._delayedPairState;

  if (desiredKey === state.active) {
    state.pending = null;
    state.elapsedMs = 0;
  } else if (desiredKey !== state.pending) {
    state.active = null; // break: solta a ligação anterior na hora
    state.pending = desiredKey;
    state.elapsedMs = 0;
  } else if (state.pending !== null) {
    state.elapsedMs += dt * 1000;
    const info = timerPairs.get(state.pending);
    if (info && state.elapsedMs >= info.activationMs) {
      state.active = state.pending; // make: só agora, depois do tempo do temporizador
      state.pending = null;
      state.elapsedMs = 0;
    }
  }

  const result = passthrough.slice();
  if (state.active) {
    const info = timerPairs.get(state.active);
    result.push([info.a, info.b]);
  }
  return result;
}

/**
 * Conexões internas DINÂMICAS de uma instância — diferente de
 * definition.contacts (sempre ligado), essas dependem do estado atual
 * (lógica) do componente:
 *   - "relay": usa obj.logicState.armProgress (a posição da HASTE, 0 = NF,
 *     1 = NA — ver RELAY_ARM_ANIMATION_MS/definition.activationMs em
 *     CircuitSimulator.update), NÃO obj.logicState.energized diretamente —
 *     "energized" é só o ALVO para onde a haste está indo, não onde ela já
 *     chegou. Sem isso, o contato comum-NA fechava na hora em que a bobina
 *     energizava, sem esperar o tempo de ativação de verdade. Enquanto a
 *     haste está em trânsito (0 < armProgress < 1), nenhum dos dois contatos
 *     está fechado — como um relé de verdade (break-before-make): ela solta
 *     o NF antes de chegar no NA, nunca toca os dois ao mesmo tempo. Este
 *     "kind" hardcoded continua do jeito que sempre foi (um único
 *     activationMs para os dois lados) — é o mecanismo ANTIGO, mantido só
 *     para não quebrar componentes que já dependiam dele (ex.:
 *     component-toolbar-rele.js); ver applyTimedConnections, logo acima, para
 *     o mecanismo NOVO e genérico (qualquer par de terminais com um
 *     Temporizador entre eles, não só common/na/nf de um "relay").
 *   - Demais componentes (ex.: "switch", ou o relé RECONSTRUÍDO via editor,
 *     sem "kind" nenhum): usam definition.logicRules/definition.logicScript
 *     diretamente — condições por tensão usam obj._netVoltages (quadro
 *     anterior, evita dependência circular "conexão depende de tensão,
 *     tensão depende de conexão"); condições por estado (ex.: "on" da chave)
 *     leem obj.logicState ao vivo, sem atraso, já que não dependem da rede
 *     elétrica. O resultado passa por applyTimedConnections antes de
 *     devolver — se o componente tiver Temporizadores wired a algum par
 *     dessas conexões, esse par ganha o atraso; os demais continuam
 *     instantâneos.
 *   - Sem logicRules/logicScript: cai no comportamento fixo legado
 *     ("switch": liga só quando "on"; "relay": já coberto acima).
 * Devolve uma lista de pares [terminalIdA, terminalIdB].
 */
let _simpleProjectCache = null;
/**
 * true se NENHUM componente colocado na grade tiver Resistor/Diodo/porta
 * lógica (nem bobina de relé com resistência > 0 configurada — ver abaixo).
 * Nesse caso, a simulação nunca precisa entrar de verdade em
 * solveResistiveNetwork/evaluateLogicGates (união de redes só por
 * fio/contato/barramento, sem nenhuma aresta resistiva de verdade) — vale a
 * pena então usar um caminho mais direto para a lógica dinâmica de cada
 * quadro (ver fastComponentInternalConnections, que já lê
 * definition.logicRules/definition.logicScript genericamente para QUALQUER
 * componente, não só um "kind" hardcoded específico), com uma boa margem de
 * milhares de componentes antes do FPS cair. Antes, esta função só
 * qualificava um conjunto fechado de "kinds" (Vcc/GND/chave/relé/Fonte/
 * anotação) — estendida a pedido do usuário para cobrir QUALQUER projeto que
 * simplesmente não tenha Resistor/Diodo/porta lógica, não só esses kinds.
 *
 * Cacheado do mesmo jeito que getCircuitTopology (mais abaixo): recalculado
 * só quando engine.objects muda de identidade/tamanho, ou uma definição é
 * editada (window._topologyEditVersion) — nunca por quadro à toa.
 */
function isSimpleCircuitProject(engine) {
  const defsVersion = window._topologyEditVersion || 0;
  const cache = _simpleProjectCache;
  if (cache && cache.objectsRef === engine.objects && cache.objectsLength === engine.objects.length && cache.defsVersion === defsVersion) {
    return cache.result;
  }
  let result = true;
  for (const obj of engine.objects) {
    if (!(obj instanceof CustomComponentObject)) continue;
    const def = obj.definition;
    const hasResistor = Array.isArray(def.resistors) && def.resistors.length > 0;
    const hasDiode = Array.isArray(def.diodes) && def.diodes.length > 0;
    const hasGate = Array.isArray(def.gates) && def.gates.length > 0;
    if (hasResistor || hasDiode || hasGate) { result = false; break; }
    // Relé com resistência de bobina > 0 configurada (ver
    // effectiveRelayCoilOhms/obj.relayOverride.coilOhms): vira um resistor
    // de verdade entre coilA/coilB (ver resistorSpecs, computeCircuitNets
    // mais abaixo) — desqualifica o caminho rápido, igual a ter um
    // Resistor/Diodo de verdade na grade (0 ohm ou nenhum valor configurado
    // continuam "simples": só união direta ou nenhuma ligação, sem entrar
    // no solve resistivo).
    if ((def.kind === 'relay' || def.kind === 'impulse-relay') && (effectiveRelayCoilOhms(obj) || 0) > 0) {
      result = false;
      break;
    }
    // Antes, só qualificava um "kind" específico (vcc/gnd/switch/relé) ou uma
    // Fonte/anotação — qualquer outro componente (ex.: Lâmpada, um
    // componente próprio sem "kind", etc.) desqualificava o projeto inteiro
    // do caminho rápido, MESMO sem ter Resistor/Diodo/porta lógica nenhuma
    // (pedido do usuário: "podemos fazer uma extensão para todo projeto que
    // apenas não tenha: resistor, diodo e portas lógicas?"). Removida essa
    // lista branca: fastComponentInternalConnections (acima) já lê
    // definition.logicRules/definition.logicScript genericamente para
    // QUALQUER componente sem "kind" hardcoded, então o único motivo real
    // para desqualificar é ter uma aresta RESISTIVA de verdade na rede
    // (Resistor/Diodo/porta lógica/bobina de relé com ohms > 0 — já
    // checados acima). Sem essas, a rede continua sendo só união direta por
    // fio/contato, que é exatamente o que o caminho rápido resolve.
  }
  _simpleProjectCache = { objectsRef: engine.objects, objectsLength: engine.objects.length, defsVersion, result };
  return result;
}

// definição -> Map(papel do terminal -> terminal) — cache usado só pelo
// caminho rápido (fastFindTerminalByRole/fastComponentInternalConnections),
// nunca pelo caminho genérico (findTerminalByRole/resolveTerminal
// continuam procurando na hora, sem cache, para qualquer componente fora do
// grupo "simples"). Um WeakMap por definição: uma definição EDITADA no
// editor de componentes vira um objeto novo (nunca é alterada no lugar —
// ver registerComponent, main.js), então o cache da versão antiga só fica
// sem uso (coletado pelo garbage collector), nunca fica desatualizado.
const _fastTerminalRoleCache = new WeakMap();
function fastFindTerminalByRole(definition, role) {
  let map = _fastTerminalRoleCache.get(definition);
  if (!map) {
    map = new Map();
    (definition.terminals || []).forEach((t) => { if (t.role && !map.has(t.role)) map.set(t.role, t); });
    _fastTerminalRoleCache.set(definition, map);
  }
  return map.get(role) || null;
}

// definição -> Map(id OU papel -> terminal/nó) — mesma ideia de
// fastFindTerminalByRole, só que para resolveTerminal (aceita tanto id de
// terminal quanto papel, e também nós internos — ver resolveTerminal acima).
const _fastResolveTerminalCache = new WeakMap();
function fastResolveTerminal(definition, idOrRole) {
  if (!idOrRole) return null;
  let map = _fastResolveTerminalCache.get(definition);
  if (!map) {
    map = new Map();
    _fastResolveTerminalCache.set(definition, map);
  }
  if (map.has(idOrRole)) return map.get(idOrRole);
  const found = resolveTerminal(definition, idOrRole);
  map.set(idOrRole, found);
  return found;
}

/**
 * Igual a componentInternalConnections (mesmo comportamento, mesmo
 * resultado) — só troca cada busca de terminal por PAPEL/id (.find() em
 * definition.terminals a cada chamada) por uma versão CACHEADA
 * (fastFindTerminalByRole/fastResolveTerminal). Ainda passa pela engine de
 * regras declarativa de verdade (computeComponentConnections —
 * logicRules/logicScript) para a chave, então um componente "switch"
 * customizado no editor com regras diferentes do padrão continua
 * funcionando certinho, sem nenhum atalho arriscado. Só é chamada quando
 * appSettings.groupOptimizationForSimpleCircuits está ligado E
 * isSimpleCircuitProject confirma que o projeto inteiro qualifica (ver
 * computeCircuitNets, mais abaixo) — com milhares de chaves/relés na grade,
 * evitar repetir uma busca linear em definition.terminals a cada um, a cada
 * quadro, é a diferença que mais pesa.
 */
function fastComponentInternalConnections(obj, dt) {
  const definition = obj.definition;
  const kind = definition.kind;

  if (kind === 'relay' || kind === 'impulse-relay') {
    const common = fastFindTerminalByRole(definition, 'common');
    const armProgress = obj.logicState ? obj.logicState.armProgress : 0;
    let target = null;
    if (armProgress >= 1) target = fastFindTerminalByRole(definition, 'na');
    else if (armProgress <= 0) target = fastFindTerminalByRole(definition, 'nf');
    // Bobina "fio ideal" (mesma regra de componentInternalConnections, ver
    // comentário lá): só une coilA/coilB quando a resistência foi
    // EXPLICITAMENTE configurada como 0. Sem valor nenhum (o padrão —
    // effectiveRelayCoilOhms devolve null), não muda nada, preservando o
    // comportamento de sempre. Um relé com resistência > 0 configurada
    // nunca chega aqui (ver isSimpleCircuitProject: desqualifica o caminho
    // rápido, precisa do solve resistivo de verdade).
    if (effectiveRelayCoilOhms(obj) === 0) {
      const coilA = fastFindTerminalByRole(definition, 'coilA');
      const coilB = fastFindTerminalByRole(definition, 'coilB');
      const target2 = common && target ? [[common.id, target.id]] : [];
      if (coilA && coilB) target2.push([coilA.id, coilB.id]);
      return target2;
    }
    return common && target ? [[common.id, target.id]] : [];
  }

  const ctx = {
    voltage: (idOrRole) => {
      const t = fastResolveTerminal(definition, idOrRole);
      if (!t || !obj._netVoltages) return 0;
      return obj._netVoltages.get(t.id) || 0;
    },
    state: (key) => (obj.logicState ? obj.logicState[key] : undefined),
  };

  const declarative = computeComponentConnections(definition, ctx);
  if (declarative !== null) return applyTimedConnections(obj, declarative, dt || 0);

  if (kind === 'switch') {
    if (!obj.logicState || !obj.logicState.on) return [];
    const [a, b] = definition.terminals;
    return a && b ? [[a.id, b.id]] : [];
  }

  return [];
}

function componentInternalConnections(obj, dt) {
  const definition = obj.definition;
  const kind = definition.kind;

  // "impulse-relay" (relé biestável/de impulso — ver CircuitSimulator.update)
  // usa exatamente a mesma leitura de armProgress que "relay": o contato só
  // é considerado ligado quando a haste já terminou de chegar num dos dois
  // lados (0 = NF, 1 = NA); a diferença entre os dois "kind" está toda em
  // COMO armProgress é decidido (lá em CircuitSimulator.update), não em como
  // ele vira ligação aqui.
  if (kind === 'relay' || kind === 'impulse-relay') {
    const common = findTerminalByRole(definition, 'common');
    const armProgress = obj.logicState ? obj.logicState.armProgress : 0;
    let target = null;
    if (armProgress >= 1) target = findTerminalByRole(definition, 'na');
    else if (armProgress <= 0) target = findTerminalByRole(definition, 'nf');
    const connections = common && target ? [[common.id, target.id]] : [];
    // Bobina com resistência EXPLICITAMENTE configurada como 0 ("fio
    // ideal" — ver effectiveRelayCoilOhms/campo "Resistência da bobina" na
    // caixa de informações): só NESSE caso coilA/coilB entram na mesma rede
    // (união direta, sem resistência). SEM nenhum valor configurado (o
    // padrão — effectiveRelayCoilOhms devolve null), NADA muda aqui: a
    // bobina continua só LENDO a tensão dos dois lados, sem nenhuma ligação
    // elétrica de verdade — exatamente como sempre funcionou, pra não
    // "curto-circuitar" (ex.: Vcc com GND) nenhum projeto salvo antes desta
    // opção existir. Com uma resistência > 0, a bobina vira um resistor de
    // verdade entre coilA/coilB (ver resistorSpecs, computeCircuitNets mais
    // abaixo) — também não unida aqui.
    if (effectiveRelayCoilOhms(obj) === 0) {
      const coilA = findTerminalByRole(definition, 'coilA');
      const coilB = findTerminalByRole(definition, 'coilB');
      if (coilA && coilB) connections.push([coilA.id, coilB.id]);
    }
    return connections;
  }

  const ctx = {
    voltage: (idOrRole) => {
      const t = resolveTerminal(definition, idOrRole);
      if (!t || !obj._netVoltages) return 0;
      return obj._netVoltages.get(t.id) || 0;
    },
    state: (key) => (obj.logicState ? obj.logicState[key] : undefined),
  };

  const declarative = computeComponentConnections(definition, ctx);
  if (declarative !== null) return applyTimedConnections(obj, declarative, dt || 0);

  // Fallback legado: chave sem logicRules/logicScript usa o estado direto antigo.
  if (kind === 'switch') {
    if (!obj.logicState || !obj.logicState.on) return [];
    const [a, b] = definition.terminals;
    return a && b ? [[a.id, b.id]] : [];
  }

  return [];
}

/**
 * Calcula a tensão de cada terminal de cada componente colocado na grade,
 * agrupando terminais eletricamente ligados de verdade (ligação "dura", sem
 * resistência — por fio, por contato estático do modelo, ou por conexão
 * dinâmica — ver componentInternalConnections) numa mesma "rede" via
 * union-find. Cada rede que contiver um polo de fonte fica com uma tensão
 * DEFINIDA; redes sem fonte nenhuma alcançável ficam "indefinidas" até a
 * etapa de propagação por resistores, a seguir.
 *
 * Convenção usada para uma "Fonte" (definition.sources[i]): cada fonte tem
 * seus PRÓPRIOS dois nós de ligação (source.nodeAId = polo "+", source.
 * nodeBId = polo "−" — ver class PowerSource em component-editor.js), unidos
 * a terminais de verdade por um Contato desenhado no editor, exatamente como
 * qualquer outro nó. Os dois polos ficam SEMPRE com tensão definida (o "+"
 * com a tensão da fonte, o "−" com 0V), mesmo sem nenhuma ligação externa —
 * como numa bateria de verdade, que mantém sua diferença de potencial entre
 * os polos independente de estar ou não ligada a um circuito. Uma fonte
 * salva ANTES de ganhar nós próprios (sem nodeAId/nodeBId — arquivo antigo,
 * nunca reaberto no editor para migrar) cai na convenção antiga, só como
 * reserva: o 1º terminal da definição é o polo "+", o 2º é o polo "−".
 *
 * Resistores e diodos (definition.resistors/definition.diodes, ex.: a
 * bobina de um relé, ou o componente "Resistor"/"Diodo") ENTRAM DE VERDADE
 * no cálculo — lei de Ohm de verdade (análise nodal, ver
 * solveResistiveNetwork logo abaixo), não mais uma simples propagação: uma
 * rede flutuante ligada por resistor a uma (ou mais) fonte(s) tem sua
 * tensão calculada considerando TODOS os resistores/diodos alcançáveis a
 * partir dela ao mesmo tempo (divisor de tensão de verdade, corrente
 * limitada pela resistência, etc.), não só "copia" a tensão do primeiro
 * lado que alcançar. A resistência/queda de tensão usada é a DESTA
 * instância, se ela tiver a sua própria (ver effectiveResistorOhms/
 * effectiveDiodeDrop) — cada Resistor/Diodo colocado na grade pode ter um
 * valor diferente dos demais, mesmo sendo o mesmo modelo.
 *
 * Uma rede que continuar indefinida depois disso (nenhuma fonte alcançável,
 * nem direto nem por um resistor) cai em 0V por padrão.
 *
 * "dt" (segundos desde o quadro anterior) só é usado indiretamente, repassado
 * a componentInternalConnections -> applyTimedConnections, para contar o
 * tempo de qualquer Temporizador (TimerPiece) que o componente tenha entre
 * dois terminais — sem isso, cada chamada não saberia quanto tempo passou
 * desde a última vez. Chamadas sem "dt" (ex.: um preview estático, fora do
 * loop da simulação) equivalem a "nenhum tempo passou" (não avança nenhum
 * temporizador em trânsito).
 *
 * Devolve um Map(CustomComponentObject -> Map(terminalId -> tensão)).
 */
/** Resistência de fábrica de um resistor, OU a própria desta instância, se ela tiver a sua (ver obj.resistorOhmsOverride, editável na caixa de informações — openComponentInstanceDialog). */
function effectiveResistorOhms(obj, index, definitionOhms) {
  if (obj.resistorOhmsOverride && typeof obj.resistorOhmsOverride[index] === 'number') return obj.resistorOhmsOverride[index];
  return typeof definitionOhms === 'number' && definitionOhms > 0 ? definitionOhms : 100;
}

/** Queda de tensão (V) de fábrica de um diodo, OU a própria desta instância — mesma ideia de effectiveResistorOhms. */
const DEFAULT_DIODE_DROP_VOLTAGE = 0.7;
function effectiveDiodeDrop(obj, index, definitionDrop) {
  if (obj.diodeDropOverride && typeof obj.diodeDropOverride[index] === 'number') return obj.diodeDropOverride[index];
  return typeof definitionDrop === 'number' ? definitionDrop : DEFAULT_DIODE_DROP_VOLTAGE;
}

/**
 * Ajustes do Relé (kind "relay"/"impulse-relay") POR INSTÂNCIA — mesma
 * ideia de resistorOhmsOverride/diodeDropOverride, só que agrupados num
 * único objeto (obj.relayOverride = { coilOhms, workingVoltage,
 * activationMs}) já que um relé só tem UMA bobina (ao contrário de
 * Resistor/Diodo, que podem ter vários numa mesma peça customizada — daí os
 * outros dois usarem um ARRAY indexado). Editável pela caixa de informações
 * (duplo-clique na grade — ver openComponentInstanceDialog): só esta
 * instância muda, nunca o modelo/definition (diferente de Vcc/GND, que
 * continuam globais de propósito — ver comentário grande em
 * openComponentInstanceDialog).
 *
 * - coilOhms: resistência da bobina (ohms) — 0 é um fio ideal. Sem valor
 *   próprio vale a do modelo: definition.relayCoilOhms ou o resistor
 *   desenhado entre coilA e coilB (350 Ω nos relés de fábrica). Sem nenhum
 *   dos dois (null), a bobina só LÊ a tensão, sem consumir corrente.
 * - workingVoltage: tensão nominal da bobina (V): o relé arma com 80% dela e
 *   só solta abaixo de 50% (RELAY_PICKUP_RATIO/RELAY_HOLD_RATIO). Fábrica:
 *   definition.workingVoltage (12V se nem isso).
 * - activationMs: tempo (ms) que a haste demora pra ir de um contato ao
 *   outro. Fábrica: definition.activationMs (RELAY_ARM_ANIMATION_MS se nem
 *   isso).
 */
function effectiveRelayCoilOhms(obj) {
  const v = obj.relayOverride && obj.relayOverride.coilOhms;
  if (typeof v === 'number' && v >= 0) return v;
  const def = obj.definition;
  if (typeof def.relayCoilOhms === 'number' && def.relayCoilOhms >= 0) return def.relayCoilOhms;
  const k = indiceDaBobina(def);
  return k < 0 ? null : effectiveResistorOhms(obj, k, def.resistors[k].ohms);
}

/** Qual dos resistores do modelo de um relé é a bobina (o que liga coilA a coilB), ou −1. */
const _bobinas = new WeakMap();
function indiceDaBobina(def) {
  let k = _bobinas.get(def);
  if (k === undefined) {
    const a = resolveTerminal(def, 'coilA'); const b = resolveTerminal(def, 'coilB');
    k = !a || !b ? -1 : (def.resistors || []).findIndex((r) => { const x = resolveTerminal(def, r.a); const y = resolveTerminal(def, r.b); return (x === a && y === b) || (x === b && y === a); });
    _bobinas.set(def, k);
  }
  return k;
}

/** Tensão de trabalho (V) de uma lâmpada, LED ou motor: a própria desta peça (obj.voltageOverride) ou a do modelo. */
function tensaoDeTrabalho(obj, padrao) {
  if (typeof obj.voltageOverride === 'number') return obj.voltageOverride;
  const v = obj.definition.workingVoltage;
  return typeof v === 'number' && v > 0 ? v : padrao;
}

/**
 * Muda um valor do MODELO (não de uma peça só) em todo lugar onde ele existe: no
 * catálogo, no botão da barra lateral e nas peças já colocadas — uma peça girada,
 * ou vinda de um arquivo, tem a sua cópia do modelo.
 */
function mudarModelo(engine, qual, mudar) {
  const defs = new Set(componentCatalog);
  for (const t of toolbar.tools) if (t.definition) { defs.add(t.definition); for (const d of t._rotatedCache || []) if (d) defs.add(d); }
  for (const o of engine.objects) if (o instanceof CustomComponentObject) defs.add(o.definition);
  for (const d of defs) if (qual(d)) mudar(d);
  engine._simDirty = true;
}
function effectiveRelayWorkingVoltage(obj, definitionVoltage) {
  const v = obj.relayOverride && obj.relayOverride.workingVoltage;
  if (typeof v === 'number') return v;
  return typeof definitionVoltage === 'number' ? definitionVoltage : 12;
}
function effectiveRelayActivationMs(obj, definitionMs) {
  const v = obj.relayOverride && obj.relayOverride.activationMs;
  if (typeof v === 'number' && v > 0) return v;
  return typeof definitionMs === 'number' && definitionMs > 0 ? definitionMs : RELAY_ARM_ANIMATION_MS;
}

/**
 * Tensão de saída (nível lógico alto) de uma porta lógica, para ESTA
 * instância — mesma ideia de effectiveResistorOhms/effectiveDiodeDrop, mas
 * com uma opção a mais: "vcc" (obj.gateVoltageMode[index] === 'vcc') faz a
 * porta seguir dinamicamente a tensão do Vcc do circuito onde ela está
 * colocada (circuitVccVoltage, calculado em computeCircuitNets a partir do
 * primeiro componente kind:"vcc" alcançável), em vez de um valor fixo — útil
 * pra porta acompanhar automaticamente se o Vcc do projeto mudar (5V, 12V,
 * o que for), sem precisar editar a porta também. Sem nenhum Vcc no
 * circuito, cai no valor próprio (fixo) mesmo com "vcc" selecionado, pra
 * nunca ficar sem tensão nenhuma.
 */
function effectiveGateHighVoltage(obj, index, definitionVoltage, circuitVccVoltage) {
  const mode = obj.gateVoltageMode && obj.gateVoltageMode[index];
  const ownValue = (obj.gateVoltageOverride && typeof obj.gateVoltageOverride[index] === 'number')
    ? obj.gateVoltageOverride[index]
    : (typeof definitionVoltage === 'number' ? definitionVoltage : 5);
  if (mode === 'vcc' && typeof circuitVccVoltage === 'number') return circuitVccVoltage;
  return ownValue;
}

/**
 * Aplica a sincronização global de tensão de saída das portas lógicas (ver
 * engine.gateVoltageSync, engine.js — ligada pelo checkbox "Aplicar a todas
 * as portas lógicas da grade", openComponentInstanceDialog) numa instância
 * RECÉM-CRIADA (colocada pela barra lateral, ou colada — ver onClick de
 * CustomComponentTool/pasteClipboard/pasteClipboardAt). Sem isto, a
 * sincronização só valeria para as portas que já existiam no instante em
 * que o checkbox foi marcado — qualquer uma colocada DEPOIS ficaria de fora,
 * com o padrão de fábrica, até alguém abrir a caixa de informações dela à
 * mão. Não faz nada se a sincronização estiver desligada, ou se "obj" não
 * for uma porta lógica de verdade.
 */
function applyGateVoltageSyncIfEnabled(engine, obj) {
  const sync = engine && engine.gateVoltageSync;
  if (!sync || !sync.enabled) return;
  const kind = obj.definition.kind;
  if (kind !== 'and' && kind !== 'or' && kind !== 'not') return;
  if (!Array.isArray(obj.definition.gates) || !obj.definition.gates.length) return;
  obj.gateVoltageMode = obj.gateVoltageMode || [];
  obj.gateVoltageMode[0] = sync.mode;
  obj.gateVoltageOverride = obj.gateVoltageOverride || [];
  obj.gateVoltageOverride[0] = sync.voltage;
}

// Resistência dinâmica aproximada de um diodo EM CONDUÇÃO (usada só para
// achar a corrente pelo modelo linear por partes abaixo — ver
// solveResistiveNetwork). Não é uma característica configurável do diodo
// (ao contrário da queda de tensão): é só o "quão íngreme" o modelo trata a
// subida de corrente depois do limiar de condução, bem pequena de propósito
// (praticamente um fio, uma vez ligado).
const DIODE_FORWARD_RESISTANCE_OHMS = 1;

/**
 * Resolve, de verdade (lei de Ohm — análise nodal), a rede de resistores e
 * diodos de um circuito, escrevendo o resultado direto em groupVoltage/
 * groupDefined (as mesmas estruturas usadas por fonte/GND/Vcc, ver
 * computeCircuitNets acima) — depois disso, uma raiz do union-find que
 * tenha ficado alcançável por resistor/diodo a partir de alguma fonte passa
 * a contar como "definida", com a tensão calculada.
 *
 * Um resistor é uma aresta com condutância g=1/ohms entre duas raízes.  Um
 * diodo é tratado como um modelo linear por partes (igual a um SPICE
 * simples): "desligado" (circuito aberto, nenhuma corrente) enquanto
 * V(ânodo)-V(cátodo) não passar da queda de tensão configurada; "ligado"
 * (uma resistência pequena, DIODE_FORWARD_RESISTANCE_OHMS, em série com uma
 * fonte ideal igual à queda de tensão) quando passar. Como o estado
 * ligado/desligado de cada diodo pode depender do resultado (e vice-versa),
 * resolve o sistema várias vezes (MAX_ITER), trocando de estado só os
 * diodos que ficaram inconsistentes com a tensão calculada, até estabilizar
 * (ou esgotar as tentativas — fica com o último estado testado).
 *
 * Cada iteração: monta as arestas ATIVAS (todo resistor + só os diodos
 * "ligados" nesta tentativa), acha por alcance (BFS) quais raízes
 * flutuantes conseguem chegar a alguma raiz já definida por essas arestas
 * (uma rede sem NENHUM caminho até uma fonte de verdade continua
 * indefinida — cai em 0V no resultado final, como sempre) e resolve o
 * sistema linear só para essas (Gauss com pivô parcial — ver
 * solveLinearSystem). Ao final, grava a corrente calculada de cada
 * resistor/diodo na própria instância (obj._resistorCurrent[index] /
 * obj._diodeCurrent[index] / obj._diodeOnState[index]), para uma eventual
 * exibição (ex.: caixa de informações) e para servir de "chute inicial" do
 * estado do diodo no próximo quadro (convergência mais rápida/estável).
 */
function solveResistiveNetwork(find, groupVoltage, groupDefined, resistorSpecs, diodeSpecs) {
  // SEMPRE começa assumindo todo diodo "desligado" — NÃO reaproveita mais o
  // estado calculado no quadro anterior (obj._diodeOnState) como "chute
  // inicial" (a ideia original, só para convergir mais rápido). Um diodo
  // cujo único caminho até uma fonte de verdade passa por ELE MESMO (ex.: um
  // LED com um lado ligado só a um resistor "morto" — sem nenhuma outra
  // ligação, como acontece ao abrir a chave que alimentava aquele trecho, ou
  // ao apagar os fios) resolve de forma AUTOSSUFICIENTE se já começar
  // assumido "ligado": o próprio modelo de diodo em condução já EMBUTE uma
  // fonte de tensão ideal (a queda de tensão) — sem mais nada puxando
  // corrente por ali, a corrente líquida calculada dá exatamente zero, o que
  // NUNCA falha a checagem de consistência abaixo (só rejeita corrente
  // NEGATIVA) — o diodo fica PRESO ligado para sempre, mesmo bem depois da
  // fonte de verdade ter sido desconectada. Isso é uma "profecia
  // autorrealizável" causada só pelo chute inicial; começando sempre do
  // zero (desligado), esse mesmo trecho fica isolado de qualquer fonte
  // enquanto o diodo estiver de fora do cálculo, então nunca "inventa"
  // tensão nenhuma para si mesmo — só liga de verdade quando outra ligação
  // (fio, resistor, outra fonte) já mostrar tensão suficiente sem ele. Isso
  // custa, no pior caso, mais uma iteração ou duas para convergir (bem
  // dentro do MAX_ITER abaixo), nunca muda o resultado final de um circuito
  // realmente alimentado.
  const diodeOn = diodeSpecs.map(() => false);

  const MAX_ITER = 8;
  let floatingRoots = [];
  let rootIndex = new Map();
  let solvedX = [];

  const voltageOfRoot = (root) => {
    if (groupDefined.has(root)) return groupVoltage.get(root);
    const i = rootIndex.get(root);
    return i !== undefined ? solvedX[i] : 0;
  };

  for (let iter = 0; iter < MAX_ITER; iter++) {
    const activeEdges = [];
    resistorSpecs.forEach((r) => {
      const ra = find(r.ia);
      const rb = find(r.ib);
      if (ra === rb) return; // já ligados por outra via (fio/contato): esta resistência não faz diferença
      activeEdges.push({ ra, rb, ohms: r.ohms, inject: 0 });
    });
    diodeSpecs.forEach((d, i) => {
      const ra = find(d.ia);
      const rb = find(d.ib);
      if (ra === rb || !diodeOn[i]) return;
      activeEdges.push({ ra, rb, ohms: DIODE_FORWARD_RESISTANCE_OHMS, inject: d.dropVoltage });
    });

    // Alcance (BFS) a partir de toda raiz já definida, só por essas arestas.
    const adjacency = new Map();
    const addAdj = (a, b, edge) => {
      if (!adjacency.has(a)) adjacency.set(a, []);
      adjacency.get(a).push({ other: b, edge });
    };
    activeEdges.forEach((e) => { addAdj(e.ra, e.rb, e); addAdj(e.rb, e.ra, e); });

    const reachable = new Set();
    const queue = [];
    adjacency.forEach((_, root) => {
      if (groupDefined.has(root) && !reachable.has(root)) { reachable.add(root); queue.push(root); }
    });
    while (queue.length) {
      const cur = queue.shift();
      for (const { other } of (adjacency.get(cur) || [])) {
        if (reachable.has(other)) continue;
        reachable.add(other);
        if (!groupDefined.has(other)) queue.push(other);
      }
    }

    floatingRoots = [...reachable].filter((r) => !groupDefined.has(r));
    rootIndex = new Map();
    floatingRoots.forEach((r, i) => rootIndex.set(r, i));
    const n = floatingRoots.length;

    solvedX = new Array(n).fill(0);
    if (n > 0) {
      // v0.194 — resolvido POR PARTES. Antes era UM sistema denso n×n com
      // todas as redes "soltas" do projeto juntas (custo n³): num projeto com
      // centenas de relés, cada bobina desligada (ligada ao GND por 350 Ω) é
      // uma rede solta — 600 delas viravam 600³ ≈ 2×10⁸ operações POR PASSO
      // de simulação, o gargalo de tudo. Redes que não se tocam por nenhum
      // resistor/diodo não influenciam umas às outras (só se ligam a redes de
      // tensão já definida, como o GND), então cada grupo conexo é resolvido
      // sozinho — quase sempre de 1 incógnita só. O resultado é idêntico.
      const pai = new Int32Array(n);
      for (let i = 0; i < n; i++) pai[i] = i;
      const achar = (i) => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
      activeEdges.forEach((e) => {
        const ia = rootIndex.get(e.ra); const ib = rootIndex.get(e.rb);
        if (ia !== undefined && ib !== undefined) { const ra = achar(ia); const rb = achar(ib); if (ra !== rb) pai[ra] = rb; }
      });
      const membros = new Map(); // raiz do grupo -> [índices globais]
      const local = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        const r = achar(i);
        if (!membros.has(r)) membros.set(r, []);
        const lista = membros.get(r);
        local[i] = lista.length;
        lista.push(i);
      }
      const arestas = new Map(); // raiz do grupo -> arestas dele
      activeEdges.forEach((e) => {
        const ia = rootIndex.get(e.ra); const ib = rootIndex.get(e.rb);
        const ref = ia !== undefined ? achar(ia) : (ib !== undefined ? achar(ib) : -1);
        if (ref < 0) return;
        if (!arestas.has(ref)) arestas.set(ref, []);
        arestas.get(ref).push(e);
      });
      membros.forEach((lista, raiz) => {
        const m = lista.length;
        const A = Array.from({ length: m }, () => new Array(m).fill(0));
        const b = new Array(m).fill(0);
        (arestas.get(raiz) || []).forEach((e) => {
          const g = e.ohms > 0 ? 1 / e.ohms : 1e6;
          const giA = rootIndex.get(e.ra); const giB = rootIndex.get(e.rb);
          const ia = giA !== undefined ? local[giA] : undefined;
          const ib = giB !== undefined ? local[giB] : undefined;
          if (ia !== undefined) A[ia][ia] += g;
          if (ib !== undefined) A[ib][ib] += g;
          if (ia !== undefined && ib !== undefined) { A[ia][ib] -= g; A[ib][ia] -= g; }
          if (ia !== undefined && ib === undefined) b[ia] += g * groupVoltage.get(e.rb);
          if (ib !== undefined && ia === undefined) b[ib] += g * groupVoltage.get(e.ra);
          if (e.inject) {
            if (ia !== undefined) b[ia] += g * e.inject;
            if (ib !== undefined) b[ib] -= g * e.inject;
          }
        });
        const x = m === 1 ? [A[0][0] ? b[0] / A[0][0] : 0] : solveLinearSystem(A, b);
        for (let k = 0; k < m; k++) solvedX[lista[k]] = x[k];
      });
    }

    // Consistência de cada diodo com a tensão que acabou de ser calculada.
    let flipped = false;
    diodeSpecs.forEach((d, i) => {
      const ra = find(d.ia);
      const rb = find(d.ib);
      if (ra === rb) return;
      const va = voltageOfRoot(ra);
      const vb = voltageOfRoot(rb);
      if (diodeOn[i]) {
        const g = 1 / DIODE_FORWARD_RESISTANCE_OHMS;
        const current = g * (va - vb) - g * d.dropVoltage;
        if (current < -1e-6) { diodeOn[i] = false; flipped = true; }
      } else if (va - vb > d.dropVoltage + 1e-6) {
        diodeOn[i] = true; flipped = true;
      }
    });

    if (!flipped) break;
  }

  floatingRoots.forEach((root, i) => {
    groupVoltage.set(root, solvedX[i]);
    groupDefined.add(root);
  });

  // Corrente final de cada resistor/diodo, gravada na instância dona dele.
  resistorSpecs.forEach((r) => {
    const ra = find(r.ia);
    const rb = find(r.ib);
    // v0.192: resistor de 0 ohm usa aqui a MESMA condutância do sistema acima
    // (1e6 S, isto é, 1 micro-ohm). Antes dividia por 100 — a corrente
    // informada de um resistor de 0 ohm saía 100 milhões de vezes menor que a
    // que o próprio sistema tinha acabado de resolver.
    const current = ra === rb ? 0 : (voltageOfRoot(ra) - voltageOfRoot(rb)) / (r.ohms > 0 ? r.ohms : 1e-6);
    if (!r.obj._resistorCurrent) r.obj._resistorCurrent = {};
    r.obj._resistorCurrent[r.index] = current;
  });
  diodeSpecs.forEach((d, i) => {
    const ra = find(d.ia);
    const rb = find(d.ib);
    const on = ra !== rb && diodeOn[i];
    const current = on ? (voltageOfRoot(ra) - voltageOfRoot(rb) - d.dropVoltage) / DIODE_FORWARD_RESISTANCE_OHMS : 0;
    if (!d.obj._diodeCurrent) d.obj._diodeCurrent = {};
    if (!d.obj._diodeOnState) d.obj._diodeOnState = {};
    d.obj._diodeCurrent[d.index] = current;
    d.obj._diodeOnState[d.index] = on;
  });
}

// Quantas vezes evaluateLogicGates tenta reavaliar todas as portas antes de
// desistir — o suficiente para um encadeamento razoável (E -> OU -> NÃO ->
// ...) convergir dentro do MESMO quadro. Um ciclo de verdade (ex.: NÃO
// realimentado na própria entrada, um "oscilador") nunca converge; nesse
// caso, o valor fica no que a última iteração calculou, sem travar o app.
const LOGIC_GATE_MAX_ITER = 12;

// Quantas RODADAS completas (avaliar portas + resolver resistores/diodos)
// computeCircuitNets tenta antes de desistir — cobre um encadeamento
// "porta -> divisor de resistores -> porta -> divisor -> ..." de vários
// níveis dentro do mesmo quadro (ver o comentário lá, logo antes do laço).
const LOGIC_GATE_RESISTOR_OUTER_ITER = 6;

/**
 * Avalia todas as portas lógicas (E/OU/NÃO — ver gateSpecs, montado em
 * computeCircuitNets) e escreve a tensão de saída de cada uma (0V ou
 * highVoltage) direto em groupVoltage/groupDefined — exatamente como uma
 * fonte de tensão fixa, só que recalculada a cada quadro a partir da tensão
 * ATUAL das entradas. "Nível alto" é lido como >= metade de highVoltage
 * (limiar de 50%, o suficiente para distinguir 0V de "ligado" mesmo com
 * pequenas quedas pelo caminho). Entradas ainda sem tensão nenhuma definida
 * (nem fonte, nem outra porta alcançável, nem resistor já resolvido) contam
 * como nível BAIXO (0V) — uma porta nunca fica "indefinida".
 *
 * Portas encadeadas (saída de uma alimentando a entrada de outra) são
 * resolvidas por ITERAÇÃO: reavalia todas de novo enquanto alguma saída
 * ainda estiver mudando, até estabilizar ou esgotar LOGIC_GATE_MAX_ITER —
 * mesma ideia da consistência liga/desliga do diodo em solveResistiveNetwork.
 * Devolve true se ALGUMA saída mudou (usado por computeCircuitNets para
 * saber se vale a pena intercalar com mais uma rodada de solveResistiveNetwork
 * — ver o comentário sobre "portas atrás de um divisor de resistores" lá).
 */
function evaluateLogicGates(find, groupVoltage, groupDefined, gateSpecs) {
  if (!gateSpecs.length) return false;

  const readVoltage = (idx) => {
    const root = find(idx);
    return groupDefined.has(root) ? groupVoltage.get(root) : 0;
  };
  const isHigh = (v, highVoltage) => v >= highVoltage / 2;

  let changedAny = false;
  for (let iter = 0; iter < LOGIC_GATE_MAX_ITER; iter++) {
    let changed = false;
    for (const g of gateSpecs) {
      const inputHigh = g.inputIdxs.map((idx) => isHigh(readVoltage(idx), g.highVoltage));
      let result;
      if (g.type === 'and') result = inputHigh.every(Boolean);
      else if (g.type === 'or') result = inputHigh.some(Boolean);
      else if (g.type === 'not') result = !inputHigh[0];
      else result = false;

      const outVoltage = result ? g.highVoltage : 0;
      const root = find(g.outputIdx);
      const prev = groupDefined.has(root) ? groupVoltage.get(root) : undefined;
      if (prev !== outVoltage) {
        groupVoltage.set(root, outVoltage);
        groupDefined.add(root);
        changed = true;
        changedAny = true;
      }
    }
    if (!changed) break;
  }
  return changedAny;
}

/**
 * Resolve um sistema linear denso A*x = b (eliminação de Gauss com pivô
 * parcial) — usado só por solveResistiveNetwork, para redes de resistores/
 * diodos pequenas (poucas dezenas de redes flutuantes, tipicamente). "A" e
 * "b" são modificados in-place. Uma coluna praticamente nula (rede isolada
 * dentro do próprio sistema, sem acoplamento real com as demais — não
 * deveria acontecer, já que só entram aqui redes alcançáveis a partir de
 * uma fonte, mas fica como proteção) deixa a variável correspondente em 0
 * em vez de travar num "NaN"/divisão por (quase) zero.
 */
function solveLinearSystem(A, b) {
  const n = b.length;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let best = Math.abs(A[col][col]);
    for (let row = col + 1; row < n; row++) {
      const v = Math.abs(A[row][col]);
      if (v > best) { best = v; pivotRow = row; }
    }
    if (best < 1e-12) continue;
    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [b[col], b[pivotRow]] = [b[pivotRow], b[col]];
    }
    const pivot = A[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = A[row][col] / pivot;
      if (factor === 0) continue;
      for (let k = col; k < n; k++) A[row][k] -= factor * A[col][k];
      b[row] -= factor * b[col];
    }
  }
  const x = new Array(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = b[row];
    for (let k = row + 1; k < n; k++) sum -= A[row][k] * x[k];
    x[row] = Math.abs(A[row][row]) < 1e-12 ? 0 : sum / A[row][row];
  }
  return x;
}

/**
 * Parte ESTÁTICA da topologia do circuito: tudo que só depende de QUAIS
 * componentes/fios estão na grade e como estão ligados "de fábrica" (fios,
 * definition.contacts, o barramento comum de GND/Vcc) — nada disso muda de
 * um passo de simulação para o outro, só quando o usuário adiciona/remove um
 * componente ou fio, ou edita a definição de um componente já colocado (ver
 * window._topologyEditVersion, bumped em registerComponent, main.js).
 * Reconstruir tudo isso do zero (união por união, mapa por mapa) toda vez
 * que a rede precisa ser recalculada é desperdício — com a grade cheia de
 * componentes, essa reconstrução em si pesa no FPS, e piora ainda mais o
 * problema de "a lógica perde passos com FPS baixo" (ver
 * CircuitSimulator.update): a correção desse problema passa a chamar esta
 * conta MUITAS vezes por segundo (não mais só 1x por quadro renderizado), e
 * sem cache isso teria um custo alto demais. Cacheada em
 * _circuitTopologyCache (ver getCircuitTopology, logo abaixo) — só
 * recalculada quando a topologia muda de verdade.
 */
function buildStaticCircuitTopology(engine) {
  const components = engine.objects.filter((o) => o instanceof CustomComponentObject);
  const wires = engine.objects.filter((o) => o instanceof WireObject);

  const handles = []; // { object, terminalId } — só terminais de verdade (o resultado final de tensão só existe por terminal)
  const indexByObject = new Map(); // object -> Map(terminalId -> índice em "handles")
  for (const obj of components) {
    const map = new Map();
    for (const t of obj.definition.terminals || []) {
      map.set(t.id, handles.length);
      handles.push({ object: obj, terminalId: t.id });
    }
    indexByObject.set(obj, map);
  }

  // Nós (peça de amarração DENTRO de um componente — ver class Node em
  // component-editor.js): entram no MESMO union-find que os terminais (um
  // contato pode ligar um terminal a um nó, e outro contato ligar esse
  // mesmo nó a outro terminal — union-find propaga a ligação entre os dois
  // terminais transitivamente), mas não são um "terminal" de verdade: não
  // entram no resultado final de tensão (ver "result", no fim de computeCircuitNets).
  const nodeIndexByObject = new Map(); // object -> Map(nodeId -> índice em "handles")
  for (const obj of components) {
    const map = new Map();
    for (const n of obj.definition.nodes || []) {
      map.set(n.id, handles.length); // continua a mesma sequência de índices do union-find
      handles.push({ object: obj, terminalId: n.id, isNode: true });
    }
    nodeIndexByObject.set(obj, map);
  }

  // Nós da GRADE PRINCIPAL (GridNode, peça própria em engine.objects — ver
  // classe acima de WireObject — não confundir com definition.nodes, que são
  // "por dentro" de um componente): mesma ideia, entram no MESMO union-find
  // (um fio pode ligar um terminal a um GridNode, e outro fio ligar esse
  // mesmo GridNode a outro terminal), sem entrar no resultado final de tensão.
  const gridNodeIndex = new Map(); // GridNode -> índice em "handles"
  for (const obj of engine.objects) {
    if (!(obj instanceof GridNode)) continue;
    gridNodeIndex.set(obj, handles.length);
    handles.push({ object: null, terminalId: null, isNode: true });
  }

  const parent = handles.map((_, i) => i);
  function find(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  function union(i, j) {
    const ri = find(i);
    const rj = find(j);
    if (ri !== rj) parent[ri] = rj;
  }
  /** Índice, no union-find, de um terminal OU nó (por id) de um componente. */
  function handleIndex(object, id) {
    const map = indexByObject.get(object);
    if (map && map.has(id)) return map.get(id);
    const nmap = nodeIndexByObject.get(object);
    return nmap ? nmap.get(id) : undefined;
  }

  /** Índice, no union-find, de um extremo de fio: um GridNode, OU um terminal/nó de um componente. */
  function wireEndpointIndex(object, terminalId, node) {
    if (node) return gridNodeIndex.get(node);
    return handleIndex(object, terminalId);
  }

  for (const w of wires) {
    const a = wireEndpointIndex(w.fromObject, w.fromTerminalId, w.fromNode);
    const b = wireEndpointIndex(w.toObject, w.toTerminalId, w.toNode);
    if (a !== undefined && b !== undefined) union(a, b);
  }

  for (const obj of components) {
    for (const c of obj.definition.contacts || []) {
      const a = handleIndex(obj, c.from);
      const b = handleIndex(obj, c.to);
      if (a !== undefined && b !== undefined) union(a, b);
    }
  }

  // "GND" e "Vcc" (componentes fictícios, kind:"gnd"/"vcc" — ver
  // component-toolbar-gnd.js/component-toolbar-vcc.js): representam um
  // barramento comum (terra / tensão de alimentação) que qualquer instância
  // alcança de qualquer lugar do circuito, SEM precisar desenhar um fio até
  // ela — évitando poluir a grade com fios repetidos até um mesmo ponto de
  // referência. Na prática: todas as instâncias do MESMO kind são unidas
  // entre si aqui (mesma rede), mesmo sem nenhum fio/nó ligando-as de
  // verdade — exatamente como se houvesse um fio invisível entre todas elas.
  let firstGndIndex;
  let firstVccIndex;
  for (const obj of components) {
    const kind = obj.definition.kind;
    if (kind !== 'gnd' && kind !== 'vcc') continue;
    const terminal = (obj.definition.terminals || [])[0];
    if (!terminal) continue;
    const idx = handleIndex(obj, terminal.id);
    if (idx === undefined) continue;
    if (kind === 'gnd') {
      if (firstGndIndex === undefined) firstGndIndex = idx; else union(idx, firstGndIndex);
    } else {
      if (firstVccIndex === undefined) firstVccIndex = idx; else union(idx, firstVccIndex);
    }
  }

  return {
    components, wires, handles, indexByObject, nodeIndexByObject, gridNodeIndex,
    staticParent: parent, // já com fios + contatos + barramento GND/Vcc aplicados — só falta a parte DINÂMICA (componentInternalConnections), refeita a cada chamada de computeCircuitNets
    firstGndIndex, firstVccIndex,
  };
}

let _circuitTopologyCache = null;

/**
 * Devolve a topologia estática cacheada (ver buildStaticCircuitTopology),
 * recalculando só quando algo realmente mudou: a identidade OU o tamanho de
 * "engine.objects" (adicionar/remover um componente ou fio sempre muda pelo
 * menos um dos dois — ver deletePlacedComponent/deleteWireAndOrphanNodes/
 * mergeNodeWires/engine.add, que ou reatribuem "engine.objects" a um array
 * NOVO via filter, ou mudam o tamanho via push/splice), ou o "carimbo" de
 * edição de definição (window._topologyEditVersion, incrementado em
 * registerComponent sempre que a definição de um componente já colocado na
 * grade é substituída — ex.: editar o modelo no editor de componentes).
 */
function getCircuitTopology(engine) {
  const defsVersion = window._topologyEditVersion || 0;
  const cache = _circuitTopologyCache;
  if (cache && cache.objectsRef === engine.objects && cache.objectsLength === engine.objects.length && cache.defsVersion === defsVersion) {
    return cache;
  }
  const topo = buildStaticCircuitTopology(engine);
  topo.objectsRef = engine.objects;
  topo.objectsLength = engine.objects.length;
  topo.defsVersion = defsVersion;
  _circuitTopologyCache = topo;
  return topo;
}

function computeCircuitNets(engine, dt = 0) {
  const topo = getCircuitTopology(engine);
  const { components, handles, indexByObject, nodeIndexByObject } = topo;

  // Clona só a parte ESTÁTICA (array de números — cópia barata, mesmo com
  // muitos componentes) e aplica por cima as uniões DINÂMICAS desta chamada
  // (relé, chave, lógica — mudam a cada passo de simulação, por isso não
  // podem ficar no cache estático).
  const parent = topo.staticParent.slice();
  function find(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  function union(i, j) {
    const ri = find(i);
    const rj = find(j);
    if (ri !== rj) parent[ri] = rj;
  }
  /** Índice, no union-find, de um terminal OU nó (por id) de um componente. */
  function handleIndex(object, id) {
    const map = indexByObject.get(object);
    if (map && map.has(id)) return map.get(id);
    const nmap = nodeIndexByObject.get(object);
    return nmap ? nmap.get(id) : undefined;
  }

  // "Otimizar projetos simples" (ver appSettings.groupOptimizationForSimpleCircuits,
  // settings.js/isSimpleCircuitProject, mais abaixo): só troca a forma de
  // achar cada terminal por PAPEL (cache em vez de .find() a cada chamada)
  // — usa a versão rápida SÓ quando o projeto inteiro qualifica (nenhum
  // Resistor/Diodo/porta lógica), senão usa sempre o caminho genérico de
  // sempre, sem risco de mudar o comportamento de nenhum componente
  // customizado feito no editor.
  const useFastPath = typeof appSettings !== 'undefined' && appSettings.groupOptimizationForSimpleCircuits
    && isSimpleCircuitProject(engine);
  // "computeCircuitNets: connections" — uma passada em TODOS os componentes
  // (1500 relés = 1500 iterações), a cada substep de simulação (até
  // appSettings.maxSubstepsPerFrame vezes por quadro) — candidato natural a
  // gargalo com muitos componentes, mesmo sendo um trabalho simples por
  // item (uma comparação a mais por causa de "useFastPath": ver
  // isSimpleCircuitProject/fastComponentInternalConnections, mais abaixo).
  PerfProfiler.begin('computeCircuitNets: connections');
  for (const obj of components) {
    const connections = useFastPath ? fastComponentInternalConnections(obj, dt) : componentInternalConnections(obj, dt);
    for (const [fromId, toId] of connections) {
      const a = handleIndex(obj, fromId);
      const b = handleIndex(obj, toId);
      if (a !== undefined && b !== undefined) union(a, b);
    }
  }
  PerfProfiler.end();

  const groupVoltage = new Map(); // raiz do union-find -> tensão
  const groupDefined = new Set(); // raízes cuja tensão já é DEFINIDA (por uma fonte, ou propagada por resistor)

  // A rede do GND é SEMPRE 0V, e a do Vcc é SEMPRE a tensão fixa do
  // componente (definition.workingVoltage, padrão 5V) — definidas incondicio-
  // nalmente, mesmo sem nenhuma fonte de verdade alcançável, igual a uma
  // fonte de verdade (ver "Polo +/-" logo abaixo, mesmo raciocínio).
  if (topo.firstGndIndex !== undefined) {
    groupVoltage.set(find(topo.firstGndIndex), 0);
    groupDefined.add(find(topo.firstGndIndex));
  }
  // circuitVccVoltage: guardada à parte (não só dentro do "if" abaixo) para
  // ser reaproveitada mais adiante por effectiveGateHighVoltage — permite
  // uma porta lógica (E/OU/NÃO) seguir dinamicamente a tensão do Vcc do
  // circuito (obj.gateVoltageMode === 'vcc'), em vez de um valor fixo
  // próprio. undefined quando não há nenhum Vcc na grade.
  let circuitVccVoltage;
  if (topo.firstVccIndex !== undefined) {
    const vccObj = components.find((obj) => obj.definition.kind === 'vcc');
    circuitVccVoltage = (vccObj && typeof vccObj.definition.workingVoltage === 'number') ? vccObj.definition.workingVoltage : 5;
    groupVoltage.set(find(topo.firstVccIndex), circuitVccVoltage);
    groupDefined.add(find(topo.firstVccIndex));
  }

  PerfProfiler.begin('computeCircuitNets: sources');
  // Polo "+": tensão de cada fonte (várias fontes/pólos na mesma rede: usa a
  // maior). Prioriza o nó próprio da fonte (nodeAId); sem ele (fonte salva
  // antes dessa mudança), cai no 1º terminal do componente (convenção antiga).
  for (const obj of components) {
    const sources = obj.definition.sources || [];
    for (const source of sources) {
      const positiveId = source.nodeAId
        || (obj.definition.terminals && obj.definition.terminals[0] && obj.definition.terminals[0].id);
      if (!positiveId) continue;
      const idx = handleIndex(obj, positiveId);
      if (idx === undefined) continue;
      const root = find(idx);
      const voltage = source.voltage || 0;
      const current = groupDefined.has(root) ? groupVoltage.get(root) : -Infinity;
      groupVoltage.set(root, Math.max(current, voltage));
      groupDefined.add(root);
    }
  }

  // Polo "−": 0V, sempre — mas só reivindica a rede se nada mais já a tiver
  // definido (evita um polo negativo "roubar" a tensão de uma rede que por
  // acaso também tem um polo positivo). Mesma prioridade nó próprio > 2º
  // terminal (convenção antiga) do polo "+", acima.
  for (const obj of components) {
    const sources = obj.definition.sources || [];
    for (const source of sources) {
      const negativeId = source.nodeBId
        || (obj.definition.terminals && obj.definition.terminals[1] && obj.definition.terminals[1].id);
      if (!negativeId) continue;
      const idx = handleIndex(obj, negativeId);
      if (idx === undefined) continue;
      const root = find(idx);
      if (!groupDefined.has(root)) {
        groupVoltage.set(root, 0);
        groupDefined.add(root);
      }
    }
  }
  PerfProfiler.end();

  PerfProfiler.begin('computeCircuitNets: gates/resistors/diodes (specs)');
  // Portas lógicas (E/OU/NÃO — ver GatePiece, component-editor.js;
  // definition.gates: [{ type, inputs: [id, ...], output: id }]) — a saída
  // de cada uma conta como uma "fonte" (tensão fixa: 0V ou o nível lógico
  // alto, definition.workingVoltage, 5V de fábrica) para os resistores/
  // diodos logo abaixo, exatamente como GND/Vcc/fonte de verdade.
  const gateSpecs = [];
  for (const obj of components) {
    (obj.definition.gates || []).forEach((g, index) => {
      const inputTerms = (g.inputs || []).map((id) => resolveTerminal(obj.definition, id));
      const outputTerm = resolveTerminal(obj.definition, g.output);
      if (!outputTerm || inputTerms.some((t) => !t)) return;
      const inputIdxs = inputTerms.map((t) => handleIndex(obj, t.id));
      const outputIdx = handleIndex(obj, outputTerm.id);
      if (outputIdx === undefined || inputIdxs.some((i) => i === undefined)) return;
      const highVoltage = effectiveGateHighVoltage(obj, index, obj.definition.workingVoltage, circuitVccVoltage);
      gateSpecs.push({ type: g.type, inputIdxs, outputIdx, highVoltage, obj, index });
    });
  }

  // Resistores e diodos: cálculo de verdade (lei de Ohm), não mais uma
  // simples propagação — ver solveResistiveNetwork logo abaixo. "ohms"/
  // "dropVoltage" são lidos por INSTÂNCIA (obj.resistorOhmsOverride/
  // obj.diodeDropOverride, editáveis pela caixa de informações — ver
  // openComponentInstanceDialog), caindo no valor de fábrica (definition)
  // quando a instância não tiver o seu próprio.
  const resistorSpecs = [];
  for (const obj of components) {
    (obj.definition.resistors || []).forEach((r, index) => {
      const ta = resolveTerminal(obj.definition, r.a);
      const tb = resolveTerminal(obj.definition, r.b);
      if (!ta || !tb) return;
      const ia = handleIndex(obj, ta.id);
      const ib = handleIndex(obj, tb.id);
      if (ia === undefined || ib === undefined) return;
      const daBobina = (obj.definition.kind === 'relay' || obj.definition.kind === 'impulse-relay') && index === indiceDaBobina(obj.definition);
      const ohms = daBobina ? effectiveRelayCoilOhms(obj) || 1e-6 : effectiveResistorOhms(obj, index, r.ohms);
      resistorSpecs.push({ ia, ib, ohms, obj, index });
    });
  }
  // Bobina do Relé com resistência > 0 configurada (ver
  // effectiveRelayCoilOhms/obj.relayOverride.coilOhms, campo "Resistência
  // da bobina" na caixa de informações): entra na MESMA malha resistiva dos
  // Resistores/Diodos de verdade, como mais um "resistorSpec" comum — sem
  // valor configurado (o padrão, effectiveRelayCoilOhms devolve null) ou
  // com 0 explícito (união direta, ver componentInternalConnections/
  // fastComponentInternalConnections acima), a bobina NÃO entra aqui.
  for (const obj of components) {
    if (obj.definition.kind !== 'relay' && obj.definition.kind !== 'impulse-relay') continue;
    const coilOhms = indiceDaBobina(obj.definition) < 0 ? effectiveRelayCoilOhms(obj) : 0; // com resistor no modelo, ela já entrou acima
    if (!coilOhms || coilOhms <= 0) continue;
    const ta = findTerminalByRole(obj.definition, 'coilA');
    const tb = findTerminalByRole(obj.definition, 'coilB');
    if (!ta || !tb) continue;
    const ia = handleIndex(obj, ta.id);
    const ib = handleIndex(obj, tb.id);
    if (ia === undefined || ib === undefined) continue;
    resistorSpecs.push({ ia, ib, ohms: coilOhms, obj, index: 'coil' });
  }
  const diodeSpecs = [];
  for (const obj of components) {
    (obj.definition.diodes || []).forEach((d, index) => {
      const ta = resolveTerminal(obj.definition, d.a);
      const tb = resolveTerminal(obj.definition, d.b);
      if (!ta || !tb) return;
      const ia = handleIndex(obj, ta.id);
      const ib = handleIndex(obj, tb.id);
      if (ia === undefined || ib === undefined) return;
      const dropVoltage = effectiveDiodeDrop(obj, index, d.dropVoltage);
      diodeSpecs.push({ ia, ib, dropVoltage, obj, index });
    });
  }
  PerfProfiler.end();

  PerfProfiler.begin('computeCircuitNets: solve (gates+resistivo)');
  // Portas lógicas e resistores/diodos são resolvidos JUNTOS, em algumas
  // RODADAS: uma porta cuja entrada vem só de um divisor de tensão (dois
  // resistores) precisa que o resistor já tenha sido calculado para saber se
  // está em nível alto ou baixo — mas um resistor "puxado" pela SAÍDA de uma
  // porta precisa que a porta já tenha sido avaliada. Uma única passada em
  // qualquer ordem resolve só um lado dessa cadeia; por isso repete as duas
  // etapas (avaliar portas, depois resolver a rede resistiva) até nenhuma
  // porta mudar de saída mais — cobre encadeamentos "porta -> divisor ->
  // porta -> divisor -> ..." dentro do MESMO quadro, não só o caso direto
  // (porta ligada direto em Vcc/GND/chave/saída de outra porta).
  for (let outer = 0; outer < LOGIC_GATE_RESISTOR_OUTER_ITER; outer++) {
    const gatesChanged = evaluateLogicGates(find, groupVoltage, groupDefined, gateSpecs);
    solveResistiveNetwork(find, groupVoltage, groupDefined, resistorSpecs, diodeSpecs);
    if (!gatesChanged) break;
  }
  PerfProfiler.end();

  const result = new Map();
  // "Flutuando" = a rede desse terminal (root do union-find) nunca foi
  // marcada em groupDefined por NENHUMA fonte de verdade (GND, Vcc, polo de
  // fonte, saída de porta lógica, ou resistor/diodo alimentado por uma
  // dessas) — ou seja, o valor 0 usado abaixo é só um "não sei", não uma
  // ligação real à terra. Guardado à parte (não como número dentro do mapa
  // de tensões) para não mudar o valor que relés/lâmpadas/resistores etc.
  // já leem (continuam recebendo 0V para flutuante, mantendo o comportamento
  // de simulação de sempre) — só a EXIBIÇÃO (terminal na grade, diálogo do
  // fio) precisa saber da diferença.
  const floatingResult = new Map();
  handles.forEach((h, i) => {
    if (h.isNode) return; // nó não é um terminal de verdade: não entra no resultado de tensão
    if (!result.has(h.object)) result.set(h.object, new Map());
    if (!floatingResult.has(h.object)) floatingResult.set(h.object, new Set());
    const root = find(i);
    const defined = groupDefined.has(root);
    const voltage = defined ? groupVoltage.get(root) : 0;
    result.get(h.object).set(h.terminalId, voltage);
    if (!defined) floatingResult.get(h.object).add(h.terminalId);
  });
  result.__floating = floatingResult;
  return result;
}

// Tempo PADRÃO (ms) que a haste do relé leva para ir de um contato ao outro
// — usado quando o relé não tem definition.activationMs próprio definido
// (ver "Tempo de ativação" na janela de informações do relé, e o cálculo de
// ratePerSecond em CircuitSimulator.update).
const RELAY_ARM_ANIMATION_MS = 150;

// Histerese de acionamento/retenção de um relé eletromecânico real: a bobina
// não "liga" e "desliga" no mesmo limiar. Um relé de 12V, por exemplo,
// costuma:
//   - ACIONAR (armar, fechar comum-NA) só quando a tensão alcança uns 75% a
//     80% da nominal (9V a 9,6V, nesse exemplo) — abaixo disso, o campo
//     magnético da bobina é fraco demais pra vencer a mola interna. Usa-se
//     aqui o lado de CIMA dessa faixa (80%) como limiar de acionamento, por
//     segurança (garante que arma).
//   - CONTINUAR atracado (retenção/"holding") com uma tensão bem mais baixa
//     do que precisou pra acionar — até uns 50% a 70% da nominal (6V a
//     8,4V) — mas trabalhar nessa faixa não é recomendado de verdade (causa
//     vibração/chatter, faiscamento, aquecimento); abaixo do limiar de
//     retenção (aqui, o lado de BAIXO da faixa, 50%), desarma de vez.
// Ou seja: uma vez energizado, o relé só desenergiza quando a tensão da
// bobina cai abaixo de RELAY_HOLD_RATIO (não de RELAY_PICKUP_RATIO de novo)
// — comportamento de histerese, não um limiar único.
const RELAY_PICKUP_RATIO = 0.8;
const RELAY_HOLD_RATIO = 0.5;

/**
 * Decide se a bobina do relé está energizada, considerando a histerese
 * acionamento/retenção acima: se já estava energizada no quadro anterior,
 * basta continuar acima do limiar de RETENÇÃO (mais baixo) para continuar
 * energizada; se estava desenergizada, só energiza ao alcançar o limiar de
 * ACIONAMENTO (mais alto). `voltageDiff` é a diferença de tensão (absoluta)
 * nos terminais da bobina; `workingVoltage` é a tensão nominal do relé
 * (definition.workingVoltage).
 */
function relayCoilEnergized(voltageDiff, workingVoltage, wasEnergized) {
  const pickupThreshold = workingVoltage * RELAY_PICKUP_RATIO;
  const holdThreshold = workingVoltage * RELAY_HOLD_RATIO;
  const threshold = wasEnergized ? holdThreshold : pickupThreshold;
  return voltageDiff >= threshold - 0.001;
}

// Passo de tempo FIXO da lógica do circuito (independente da taxa de quadros
// renderizados de verdade — ver CircuitSimulator.update, logo abaixo, para o
// porquê disto existir). 1/60 = a mesma cadência de um quadro a 60fps: com o
// navegador rendendo em 60fps ou mais, isto dá exatamente 1 passo de lógica
// por quadro renderizado (nenhum custo extra); só quando o FPS cai ABAIXO de
// 60 é que mais de um passo roda dentro de uma única chamada, "recuperando"
// o tempo real decorrido em vez de deixar a lógica ficar mais lenta.
const SIMULATION_FIXED_DT = 1 / 60;
// Limite de passos de lógica processados numa ÚNICA chamada (1 quadro
// renderizado de verdade) — sem isto, um "dt" gigante (a aba ficou em
// segundo plano por um tempo, ou o computador travou por um instante)
// tentaria rodar centenas/milhares de passos de uma vez só, travando o
// navegador por completo bem na hora de tentar "recuperar o atraso". Cobre
// tranquilamente quedas de FPS "normais" (até uns 2 quadros por segundo,
// 30 passos por quadro) sem descartar nada; casos mais extremos ficam com
// uma pequena dívida de tempo, paga nos quadros seguintes (ver
// _accumulator, abaixo) em vez de travar tudo tentando pagar de uma vez.
const SIMULATION_MAX_SUBSTEPS_PER_FRAME = 30;
// Teto da "dívida" de tempo acumulada (segundos) — evita que a dívida cresça
// sem limite num travamento realmente grande (ex.: aba escondida por
// minutos): o excedente é descartado, e a simulação passa a rodar um pouco
// "atrás" do relógio de verdade só nesse caso raro e extremo, em vez de
// tentar recuperar tudo de uma vez.
const SIMULATION_MAX_ACCUMULATED_DT = 1;
// Quanto tempo (ms), depois de DESLIGAR "Ativar animação", os passos de
// lógica continuam rodando normalmente antes de parar de vez — pedido do
// usuário: "os passos de lógica só devem ficar ativos quando o botão
// 'Ativar animação' for apertado" (ver CircuitSimulator.update, mais
// abaixo). Generosa o bastante pra cobrir qualquer "Tempo de ativação"
// configurado num relé (ver activationMs — 150ms de fábrica) terminando de
// descer a haste suavemente até o repouso, em vez de travar na metade do
// curso assim que a animação é desligada.
const SIMULATION_SETTLE_GRACE_MS = 1000;

/**
 * Objeto de cena "invisível" (não desenha nada): recalcula a lógica de cada
 * componente especial (chave, relé) — inclusive a animação da haste do
 * relé, que avança suavemente ao longo de RELAY_ARM_ANIMATION_MS em vez de
 * "pular" direto para a posição final.
 *
 * A lógica de VERDADE (quem está ligado/desligado, a posição da haste de
 * cada relé, etc.) NÃO deve depender de quantos quadros por segundo o
 * navegador consegue desenhar — só a SUAVIDADE da animação deveria piorar
 * com o FPS baixo, nunca o resultado final. Sem cuidado, ela dependeria sim:
 * com a grade cheia de componentes (FPS baixo, cada quadro cobrindo um "dt"
 * bem maior), um relé cujo contato alimenta a bobina de OUTRO relé só
 * "enxerga" essa ligação um quadro DEPOIS de ela existir de verdade (ver
 * computeCircuitNets/componentInternalConnections) — uma cadeia de vários
 * relés em série leva, então, "1 quadro renderizado por elo da cadeia" para
 * propagar. A 60fps isso é imperceptível (uns 16ms por elo); com a grade
 * cheia e o FPS despencando, cada elo passa a custar o "dt" inteiro daquele
 * quadro lento (podem ser 200-300ms), e um pulso de desarme com duração
 * real fixa pode nunca terminar de propagar a tempo — o relé final "trava"
 * ligado mesmo devendo desligar.
 *
 * A correção: "update(dt, engine)" (chamado 1x por quadro renderizado, com o
 * dt de verdade — pode ser grande) NÃO faz o trabalho direto; ele acumula
 * esse dt e chama "_stepOnce" (o que antes era todo o corpo desta função)
 * em incrementos de tamanho FIXO (SIMULATION_FIXED_DT), quantas vezes forem
 * necessárias para "gastar" o tempo real decorrido. Ou seja: mesmo que o
 * navegador só consiga desenhar 3 quadros por segundo, a lógica em si roda
 * (dentro de cada uma dessas 3 chamadas) em incrementos de ~16,7ms — os
 * MESMOS incrementos que teria a 60fps — então uma cadeia de relés cascateia
 * inteira, no tempo real correto, sem esperar o navegador desenhar mais
 * quadros para "dar tempo" de cada elo aparecer.
 *
 * O botão "Ativar animação" (engine.simulationActive) NÃO pausa este loop —
 * ele decide se as redes elétricas são calculadas de verdade ou se tudo é
 * tratado como "sem energia nenhuma" (equivalente a desligar a fonte de tudo
 * na grade). Isso é o que faz a bobina do relé desenergizar — e a haste
 * animar de volta do NA para o NF — quando o usuário desliga a animação, em
 * vez de simplesmente "congelar" a haste onde ela estava. Continuar rodando
 * o loop (em vez de sair cedo) é o que permite essa transição ser animada
 * como a outra, e não um "salto" instantâneo.
 */
/**
 * Lógica de estado de um "relay" (relé comum) por quadro — extraída de
 * dentro de CircuitSimulator._stepOnce (ver ali) para poder ser chamada
 * tanto pelo caminho PADRÃO (um loop só, "kind === X" item a item) quanto
 * pelos modos "Agrupado"/"Código gerado" (appSettings.codegenMode,
 * settings.js), que já sabem o tipo de antemão (separaram por balde antes)
 * e chamam a função certa direto, sem nenhuma comparação de string.
 */
function _stepRelayLogic(obj, dt, terminalVoltages) {
  if (!obj.logicState) obj.logicState = { energized: false, armProgress: 0 };

  // "energized" é derivado da conexão dinâmica ATUAL (common-na), usando
  // as tensões FRESCAS deste quadro (não o cache _netVoltages, que é do
  // quadro anterior) — funciona tanto com logicRules/logicScript quanto
  // com o fallback legado, então a animação da haste reage sem atraso extra.
  const ctxFresh = {
    voltage: (idOrRole) => {
      const t = resolveTerminal(obj.definition, idOrRole);
      return t ? (terminalVoltages.get(t.id) || 0) : 0;
    },
    state: (key) => (obj.logicState ? obj.logicState[key] : undefined),
  };

  let connections = computeComponentConnections(obj.definition, ctxFresh);
  if (connections === null) {
    // fallback legado: limiar direto na diferença de tensão da bobina
    const coilA = findTerminalByRole(obj.definition, 'coilA');
    const coilB = findTerminalByRole(obj.definition, 'coilB');
    const workingVoltage = effectiveRelayWorkingVoltage(obj, obj.definition.workingVoltage);
    let legacyEnergized = false;
    if (coilA && coilB) {
      const vA = terminalVoltages.get(coilA.id) || 0;
      const vB = terminalVoltages.get(coilB.id) || 0;
      const wasEnergized = !!(obj.logicState && obj.logicState.energized);
      legacyEnergized = relayCoilEnergized(Math.abs(vA - vB), workingVoltage, wasEnergized);
    }
    const common = findTerminalByRole(obj.definition, 'common');
    const target = findTerminalByRole(obj.definition, legacyEnergized ? 'na' : 'nf');
    connections = common && target ? [[common.id, target.id]] : [];
  }

  const common = findTerminalByRole(obj.definition, 'common');
  const na = findTerminalByRole(obj.definition, 'na');
  const energized = !!(common && na && connections.some(
    ([a, b]) => (a === common.id && b === na.id) || (a === na.id && b === common.id),
  ));
  obj.logicState.energized = energized;

  const target = energized ? 1 : 0;
  // Tempo de ativação: editável POR INSTÂNCIA (obj.relayOverride.activationMs
  // — campo "Tempo de ativação" na janela de informações, duplo-clique
  // no relé); sem valor próprio, cai no de fábrica (definition), e sem
  // nem isso no padrão de sempre (150ms) — ver effectiveRelayActivationMs.
  const activationMs = effectiveRelayActivationMs(obj, obj.definition.activationMs);
  const ratePerSecond = 1000 / activationMs;
  const diff = target - obj.logicState.armProgress;
  const step = Math.sign(diff) * Math.min(Math.abs(diff), ratePerSecond * dt);
  obj.logicState.armProgress = Math.min(1, Math.max(0, obj.logicState.armProgress + step));
}

/** Mesma ideia de _stepRelayLogic, para "impulse-relay" (relé biestável/de impulso) — ver comentário original em CircuitSimulator._stepOnce (histórico) sobre a diferença de comportamento. */
function _stepImpulseRelayLogic(obj, dt, terminalVoltages) {
  if (!obj.logicState) obj.logicState = { latched: false, coilWasEnergized: false, armProgress: 0 };

  const coilA = findTerminalByRole(obj.definition, 'coilA');
  const coilB = findTerminalByRole(obj.definition, 'coilB');
  const workingVoltage = effectiveRelayWorkingVoltage(obj, obj.definition.workingVoltage);
  let coilEnergized = false;
  if (coilA && coilB) {
    const vA = terminalVoltages.get(coilA.id) || 0;
    const vB = terminalVoltages.get(coilB.id) || 0;
    coilEnergized = relayCoilEnergized(Math.abs(vA - vB), workingVoltage, obj.logicState.coilWasEnergized);
  }

  if (coilEnergized && !obj.logicState.coilWasEnergized) {
    obj.logicState.latched = !obj.logicState.latched;
  }
  obj.logicState.coilWasEnergized = coilEnergized;

  const impulseTarget = obj.logicState.latched ? 1 : 0;
  const impulseActivationMs = effectiveRelayActivationMs(obj, obj.definition.activationMs);
  const impulseRate = 1000 / impulseActivationMs;
  const impulseDiff = impulseTarget - obj.logicState.armProgress;
  const impulseStep = Math.sign(impulseDiff) * Math.min(Math.abs(impulseDiff), impulseRate * dt);
  obj.logicState.armProgress = Math.min(1, Math.max(0, obj.logicState.armProgress + impulseStep));
}

/** Mesma ideia de _stepRelayLogic, para "switch" (chave liga/desliga) — só garante o logicState inicial; o resto (alternar) é feito por HandTool/onSimulationClick. */
function _stepSwitchLogic(obj) {
  if (!obj.logicState) obj.logicState = { on: false };
}

/** Mesma ideia de _stepRelayLogic, para "lamp" (lâmpada, 2 terminais "a"/"b", acende nos dois sentidos). */
function _stepLampLogic(obj, terminalVoltages) {
  if (!obj.logicState) obj.logicState = { on: false };
  const a = findTerminalByRole(obj.definition, 'a');
  const b = findTerminalByRole(obj.definition, 'b');
  const workingVoltage = typeof obj.definition.workingVoltage === 'number' ? obj.definition.workingVoltage : 12;
  let lit = false;
  if (a && b) {
    const va = terminalVoltages.get(a.id) || 0;
    const vb = terminalVoltages.get(b.id) || 0;
    lit = Math.abs(va - vb) >= workingVoltage - 0.001;
  }
  obj.logicState.on = lit;
}

/** Mesma ideia de _stepRelayLogic, para "led" (2 terminais "anode"/"cathode", acende só no sentido correto). */
function _stepLedLogic(obj, terminalVoltages) {
  if (!obj.logicState) obj.logicState = { on: false };
  const anode = findTerminalByRole(obj.definition, 'anode');
  const cathode = findTerminalByRole(obj.definition, 'cathode');
  const workingVoltage = typeof obj.definition.workingVoltage === 'number' ? obj.definition.workingVoltage : 2;
  let lit = false;
  if (anode && cathode) {
    const va = terminalVoltages.get(anode.id) || 0;
    const vc = terminalVoltages.get(cathode.id) || 0;
    lit = (va - vc) >= workingVoltage - 0.001;
  }
  obj.logicState.on = lit;
}

// "Reduzir alocações de memória por quadro" (appSettings.reduceAllocations,
// settings.js) — ver uso em CircuitSimulator._stepOnce, abaixo: quando um
// componente não tem NENHUMA tensão de rede calculada agora (nets.get(obj)
// vazio — comum para quem não está ligado a nada, ou enquanto a simulação
// está desligada), o código sempre precisou de um Map/Set vazio para não
// quebrar quem lê obj._netVoltages/obj._netFloating depois. Em vez de criar
// um Map/Set novo (e descartado no mesmo quadro) para CADA componente nessa
// situação, todos compartilham estas DUAS instâncias fixas — seguro porque
// nunca são escritas (só lidas), em nenhum lugar do código.
const EMPTY_TERMINAL_VOLTAGES = new Map();
const EMPTY_FLOATING_SET = new Set();

/**
 * v0.195: o motor de verdade agora é CircuitSimulator/MotorCircuito
 * (motor-simulacao.js). Esta é a versão anterior, que recalcula tudo a cada
 * passo — mantida só como referência: os autotestes rodam os dois lado a lado
 * e comparam.
 */
class SimuladorReferencia {
  constructor() {
    this._accumulator = 0; // "dívida" de tempo real (segundos) ainda não gasta em passos de lógica
    // Cache da função "Código gerado" (ver _ensureGeneratedDispatch, mais
    // abaixo) — montada uma vez só (via new Function) e reaproveitada em
    // todo quadro seguinte, enquanto o modo continuar "generated". "false"
    // marca que o ambiente bloqueou a geração (ex.: CSP) — nesse caso nem
    // tenta de novo, cai direto no modo "Agrupado" sem gerar nada.
    this._generatedDispatchFn = null;
    this._generatedDispatchUnavailable = false;
    // "Reduzir alocações de memória por quadro" (appSettings.reduceAllocations,
    // settings.js) — ver uso em _stepOnce, abaixo: com a opção ligada, o
    // objeto "buckets" (baldes por tipo de componente) é criado só UMA VEZ
    // aqui e reaproveitado (só esvaziando os arrays) em vez de um objeto +
    // 5 arrays novos a cada passo de simulação (até 30x por quadro).
    this._bucketsScratch = { relay: [], impulseRelay: [], switchKind: [], lamp: [], led: [] };
    // "Ativar animação" (engine.simulationActive, botão do HUD) — pedido do
    // usuário: enquanto NUNCA foi ligado (ou já faz tempo que foi
    // desligado), nenhum passo de lógica deveria rodar, nem para "confirmar"
    // que nada mudou — ver update(), abaixo. "_settleGraceMs" é quanto
    // tempo (ms) de graça ainda resta depois de desligar, pra dar tempo de
    // qualquer relé ainda armado terminar de descer a haste suavemente
    // (ver SIMULATION_SETTLE_GRACE_MS) — 0 no início (nunca foi ligado
    // ainda, então nem essa graça se aplica).
    this._settleGraceMs = 0;
  }

  /**
   * Monta (só na primeira vez) uma função especializada, via "new
   * Function", que despacha cada balde (relé/relé de impulso/chave/lâmpada/
   * LED — ver _stepOnce) já sabendo de antemão exatamente quais baldes
   * existem e em que ordem chamá-los — nenhuma comparação de string, nenhum
   * "esse balde existe?" em tempo de execução, diferente do modo "Agrupado"
   * (que ainda itera uma lista de baldes genérica). É a mesma ideia central
   * de um "JIT" simples: gera uma vez, reaproveita sempre. Alguns ambientes
   * bloqueiam geração de código dinâmico (CSP "unsafe-eval" desligado) —
   * "new Function" lança nesse caso, capturado abaixo para cair no modo
   * "Agrupado" sem gerar nada (e sem tentar de novo a cada quadro).
   */
  _ensureGeneratedDispatch() {
    if (this._generatedDispatchFn || this._generatedDispatchUnavailable) return this._generatedDispatchFn;
    const source = `
      for (var i = 0; i < buckets.relay.length; i++) { var e = buckets.relay[i]; fns.relay(e.obj, dt, e.tv); }
      for (var i = 0; i < buckets.impulseRelay.length; i++) { var e = buckets.impulseRelay[i]; fns.impulseRelay(e.obj, dt, e.tv); }
      for (var i = 0; i < buckets.switchKind.length; i++) { fns.switchKind(buckets.switchKind[i].obj); }
      for (var i = 0; i < buckets.lamp.length; i++) { var e = buckets.lamp[i]; fns.lamp(e.obj, e.tv); }
      for (var i = 0; i < buckets.led.length; i++) { var e = buckets.led[i]; fns.led(e.obj, e.tv); }
    `;
    try {
      this._generatedDispatchFn = new Function('buckets', 'dt', 'fns', source);
    } catch (err) {
      this._generatedDispatchUnavailable = true;
      if (typeof notificationCenter !== 'undefined' && notificationCenter) {
        notificationCenter.notify('"Código gerado" não disponível neste ambiente (bloqueado) — usando "Agrupado" em vez disso.');
      }
    }
    return this._generatedDispatchFn;
  }

  update(dt, engine) {
    // Botão de play/pause do HUD (ver hud.js/window._simulationPaused):
    // pausado, sai sem gastar NADA do tempo decorrido — nem acumula (senão
    // despausar mais tarde "recuperaria" de uma vez todo o tempo real que
    // passou pausado, um salto brusco em vez de continuar suavemente de onde
    // parou). O estado inteiro (armProgress de cada relé, tensão de cada
    // terminal) fica exatamente como estava, congelado, até despausar.
    if (window._simulationPaused) return;

    // "Ativar animação" desligado (engine.simulationActive === false) —
    // pedido do usuário: "os passos de lógica (até 30 vezes por quadro) só
    // devem ficar ativos quando o botão 'Ativar animação' for apertado".
    // Antes deste corte, SÓ a resolução da rede elétrica (computeCircuitNets,
    // dentro de _stepOnce) era pulada com a animação desligada — o loop de
    // DESPACHO por componente (avaliar cada relé/lâmpada/LED/chave, mesmo
    // com toda tensão sempre em 0V) continuava rodando normalmente, até
    // "maxSubsteps" vezes por quadro, para TODOS os componentes da grade.
    // Com 1500 relés isso é justamente o oposto de "mover uma imagem
    // estática": é reavaliar a lógica de 1500 peças, dezenas de vezes por
    // segundo, só para confirmar repetidamente que nada mudou. A ÚNICA razão
    // pra ainda rodar alguns passos com a animação JÁ desligada é deixar
    // qualquer relé que estivesse armado terminar de descer a haste
    // suavemente até o repouso (em vez de travar a meio curso) — ver
    // "_settleGraceMs"/SIMULATION_SETTLE_GRACE_MS: reabastecido sempre que
    // ligada, e contado regressivamente só enquanto desligada; ao chegar a
    // zero (ou se nunca foi ligada), nenhum passo roda mais — custo zero.
    const simActive = !!engine.simulationActive;
    if (simActive) this._settleGraceMs = SIMULATION_SETTLE_GRACE_MS;
    if (!simActive && this._settleGraceMs <= 0) {
      this._accumulator = 0;
      return;
    }

    // Velocidade da simulação (controle "Velocidade" no HUD — ver hud.js/
    // window._simulationTimeScale): 1 = tempo real; menor que 1 = câmera
    // lenta, pra dar pra acompanhar a olho um relé ativando/desativando ou
    // um estado lógico mudando. Só escala quanto tempo REAL "conta" pra
    // simulação — os passos continuam de tamanho fixo (SIMULATION_FIXED_DT),
    // só rodam com menos frequência (mais devagar) em relação ao relógio de
    // verdade.
    const timeScale = typeof window._simulationTimeScale === 'number' && window._simulationTimeScale > 0
      ? window._simulationTimeScale
      : 1;

    // Teto de dívida acumulada (ver SIMULATION_MAX_ACCUMULATED_DT) — um dt
    // enorme isolado (aba em segundo plano, travamento momentâneo) não deve
    // virar uma fila enorme de passos represados; só soma até o teto, e
    // "esquece" o excedente.
    this._accumulator = Math.min(this._accumulator + dt * timeScale, SIMULATION_MAX_ACCUMULATED_DT);

    // Teto de sub-passos por quadro configurável (ver appSettings.maxSubstepsPerFrame,
    // settings.js — opção "Máximo de passos de lógica 'atrasados' por quadro"):
    // com muitos componentes, tentar "pagar" até 30 passos de lógica no MESMO
    // quadro que já estava lento pode ser o próprio motivo do engasgo. Um
    // teto mais baixo aceita que a simulação fique um pouco atrasada em
    // relação ao tempo real sob carga pesada, em vez de piorar ainda mais o
    // quadro atual tentando alcançar tudo de uma vez.
    const maxSubsteps = typeof appSettings !== 'undefined' && typeof appSettings.maxSubstepsPerFrame === 'number' && appSettings.maxSubstepsPerFrame > 0
      ? appSettings.maxSubstepsPerFrame
      : SIMULATION_MAX_SUBSTEPS_PER_FRAME;

    // "Simulação: atualização sob demanda por mudança de estado"
    // (appSettings.simulationOnDemand, settings.js — pedido do usuário):
    // com um circuito totalmente ASSENTADO (nada em trânsito — nenhum relé
    // com a haste no meio do curso — e nenhuma ação que possa ter mudado o
    // estado elétrico desde o último quadro — ver engine._simDirty,
    // marcado em recordUndoSnapshot/main.js), rodar qualquer passo de
    // lógica só para "confirmar" que nada mudou é desperdício puro — os 13
    // tipos relevantes (fonte, chave, Vcc, GND, lâmpada, LED, relé,
    // terminal, diodo, resistor, porta E/OU/NÃO) só têm seu estado
    // recalculado quando algo de fato pode ter mudado. Desligada por padrão
    // (é uma otimização agressiva a mais — ver "Redesenhar sob demanda"
    // para o equivalente já existente do lado do DESENHO, não da lógica).
    const onDemand = typeof appSettings !== 'undefined' && !!appSettings.simulationOnDemand;
    if (onDemand) {
      const settled = !engine._simDirty && !this._hasActiveTransitions(engine);
      if (settled) {
        // Nada a fazer este quadro: descarta a dívida acumulada (não há
        // nenhum passo "atrasado" fazendo falta) e conta no painel de
        // depuração de desempenho (ver hud.js) quantos quadros foram
        // pulados por este motivo.
        this._accumulator = 0;
        window._simOnDemandSkipped = (window._simOnDemandSkipped || 0) + 1;
        return;
      }
    }
    engine._simDirty = false;

    let steps = 0;
    while (this._accumulator >= SIMULATION_FIXED_DT && steps < maxSubsteps) {
      this._stepOnce(SIMULATION_FIXED_DT, engine);
      this._accumulator -= SIMULATION_FIXED_DT;
      steps++;
    }
    // Se ainda sobrou dívida (bateu no teto de passos por quadro), ela fica
    // guardada em this._accumulator para ser paga nos PRÓXIMOS quadros — a
    // simulação nunca trava tentando recuperar tudo de uma vez, só demora
    // alguns quadros a mais para "alcançar" o tempo real nesse caso extremo.

    // Só conta a "graça" de assentamento regressivamente enquanto a
    // animação estiver DESLIGADA (ver início desta função) — ligada, ela
    // fica sempre reabastecida no cheio, pronta pra quando for desligada de
    // novo.
    if (!simActive) this._settleGraceMs -= dt * 1000;
  }

  /**
   * true se algum relé (comum ou de impulso) estiver com a haste "no meio
   * do curso" (0 < armProgress < 1) — usado só por "Simulação: atualização
   * sob demanda" (appSettings.simulationOnDemand), acima: mesmo sem nenhuma
   * ação nova do usuário, um relé em transição precisa continuar recebendo
   * passos até assentar de vez (haste em 0 ou 1), senão ficaria "congelado"
   * a meio caminho.
   */
  _hasActiveTransitions(engine) {
    for (const obj of engine.objects) {
      if (!(obj instanceof CustomComponentObject) || !obj.logicState) continue;
      const kind = obj.definition.kind;
      if (kind !== 'relay' && kind !== 'impulse-relay') continue;
      const ap = obj.logicState.armProgress;
      if (typeof ap === 'number' && ap > 0 && ap < 1) return true;
    }
    return false;
  }

  _stepOnce(dt, engine) {
    // Enquanto a animação está desligada, não há nenhuma fonte "ligada":
    // todo terminal fica em 0V, então qualquer relé cai na regra padrão
    // (comum-NF) e desenergiza com a mesma animação suave — como se a
    // energia de tudo na grade tivesse sido cortada.
    PerfProfiler.begin('CircuitSimulator.computeCircuitNets');
    const nets = engine.simulationActive ? computeCircuitNets(engine, dt) : new Map();
    PerfProfiler.end();

    // "Execução da lógica por componente" (appSettings.codegenMode —
    // settings.js): "none" (padrão) é o caminho de sempre — um loop só,
    // comparando "kind === X" item a item (mais simples, mas cada objeto
    // cujo "kind" NÃO é nenhum dos tratados aqui — porta lógica, resistor,
    // Vcc, etc. — ainda paga o custo de várias comparações de string até
    // "não bater em nenhuma"). "bucketing"/"generated" separam por tipo
    // ANTES (um Map.get, não uma cadeia de comparações) e despacham cada
    // balde já sabendo o tipo — "generated" vai além, despachando via uma
    // função montada uma vez (new Function — ver _ensureGeneratedDispatch),
    // sem nenhuma verificação de "esse balde existe?" em tempo de execução.
    const codegenMode = typeof appSettings !== 'undefined' ? (appSettings.codegenMode || 'none') : 'none';
    // Ver EMPTY_TERMINAL_VOLTAGES/EMPTY_FLOATING_SET, comentário acima da
    // classe: só reaproveitados com a opção ligada (appSettings.reduceAllocations)
    // — desligada, mantém o "new Map()/new Set()" de sempre (comportamento
    // idêntico ao de antes desta opção existir).
    const reuseEmpty = typeof appSettings !== 'undefined' && appSettings.reduceAllocations;
    const emptyVoltages = reuseEmpty ? EMPTY_TERMINAL_VOLTAGES : null;
    const emptyFloating = reuseEmpty ? EMPTY_FLOATING_SET : null;

    // "CircuitSimulator.dispatchLogic" — o passo que aplica a tensão já
    // calculada (nets, acima) ao estado de cada peça (arma/desarma relé,
    // acende lâmpada/LED etc.) — separado de "computeCircuitNets" (acima) no
    // ranking porque são gargalos BEM diferentes: um é a solução da rede
    // elétrica inteira, o outro é só percorrer cada componente uma vez.
    PerfProfiler.begin('CircuitSimulator.dispatchLogic');
    if (codegenMode === 'none') {
      for (const obj of engine.objects) {
        if (!(obj instanceof CustomComponentObject)) continue;
        const kind = obj.definition.kind;
        const terminalVoltages = nets.get(obj) || emptyVoltages || new Map();
        obj._netVoltages = terminalVoltages; // guardado à toa, pode ser útil no drawScript (ex.: mostrar a tensão)
        obj._netFloating = (nets.__floating && nets.__floating.get(obj)) || emptyFloating || new Set(); // ids de terminal sem nenhuma fonte alimentando (ver drawTerminalVoltages)

        if (kind === 'relay') _stepRelayLogic(obj, dt, terminalVoltages);
        else if (kind === 'impulse-relay') _stepImpulseRelayLogic(obj, dt, terminalVoltages);
        else if (kind === 'switch') _stepSwitchLogic(obj);
        else if (kind === 'lamp') _stepLampLogic(obj, terminalVoltages);
        else if (kind === 'led') _stepLedLogic(obj, terminalVoltages);
      }
      PerfProfiler.end();
      return;
    }

    // "bucketing"/"generated": passo único (sempre necessário, não importa o
    // modo) — tensões de terminal de TODO CustomComponentObject (mesmo os
    // que não têm nenhuma lógica por quadro aqui, como portas lógicas ou
    // resistores — outros lugares leem "_netVoltages" pra mostrar a tensão)
    // + agrupamento por tipo, uma única checagem "Map.get" por objeto, em
    // vez da cadeia de "kind === X" de cima.
    // "buckets": ver "_bucketsScratch"/comentário no construtor — reaproveitado
    // (arrays só esvaziados, não recriados) com "reduceAllocations" ligado.
    let buckets;
    if (reuseEmpty) {
      buckets = this._bucketsScratch;
      buckets.relay.length = 0;
      buckets.impulseRelay.length = 0;
      buckets.switchKind.length = 0;
      buckets.lamp.length = 0;
      buckets.led.length = 0;
    } else {
      buckets = { relay: [], impulseRelay: [], switchKind: [], lamp: [], led: [] };
    }
    const bucketKeyByKind = {
      relay: 'relay', 'impulse-relay': 'impulseRelay', switch: 'switchKind', lamp: 'lamp', led: 'led',
    };
    for (const obj of engine.objects) {
      if (!(obj instanceof CustomComponentObject)) continue;
      const terminalVoltages = nets.get(obj) || emptyVoltages || new Map();
      obj._netVoltages = terminalVoltages;
      obj._netFloating = (nets.__floating && nets.__floating.get(obj)) || emptyFloating || new Set();

      const bucketKey = bucketKeyByKind[obj.definition.kind];
      if (bucketKey) buckets[bucketKey].push({ obj, tv: terminalVoltages });
    }

    const generatedDispatch = codegenMode === 'generated' ? this._ensureGeneratedDispatch() : null;
    if (generatedDispatch) {
      generatedDispatch(buckets, dt, {
        relay: _stepRelayLogic,
        impulseRelay: _stepImpulseRelayLogic,
        switchKind: _stepSwitchLogic,
        lamp: _stepLampLogic,
        led: _stepLedLogic,
      });
      PerfProfiler.end();
      return;
    }

    // "bucketing" (ou "generated" com geração indisponível neste ambiente —
    // ver _ensureGeneratedDispatch): mesmos baldes, despachados por um loop
    // JS normal em vez de uma função gerada.
    for (const e of buckets.relay) _stepRelayLogic(e.obj, dt, e.tv);
    for (const e of buckets.impulseRelay) _stepImpulseRelayLogic(e.obj, dt, e.tv);
    for (const e of buckets.switchKind) _stepSwitchLogic(e.obj);
    for (const e of buckets.lamp) _stepLampLogic(e.obj, e.tv);
    for (const e of buckets.led) _stepLedLogic(e.obj, e.tv);
    PerfProfiler.end();
  }

  render() {} // não desenha nada — só computa a lógica
}

const WIRE_TOOL_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="20" height="20">
    <circle cx="6" cy="18" r="2.5" fill="none" stroke="#4fc3f7" stroke-width="1.5"/>
    <circle cx="18" cy="6" r="2.5" fill="none" stroke="#4fc3f7" stroke-width="1.5"/>
    <line x1="8" y1="16" x2="16" y2="8" stroke="#4fc3f7" stroke-width="2"/>
  </svg>`;

/**
 * Ferramenta "Fio": clique em um terminal já colocado para começar a desenhar;
 * cliques seguintes em áreas livres da grade vão "quebrando" o desenho (como
 * uma cobra) — segure Shift para alinhar o trecho (horizontal/vertical/45°);
 * clique em outro terminal termina o fio. Fora do modo de desenho, clicar num
 * fio existente o seleciona (Del remove; arraste os pontos de quebra para
 * ajustar o caminho) e um duplo-clique abre sua janela de definição.
 */
class WireTool extends Tool {
  constructor() {
    super('wire', 'Fio', WIRE_TOOL_ICON_SVG);
    this.pointerWorld = { x: 0, y: 0 };
    // Extremo já escolhido, aguardando o próximo clique (desenho de um NOVO
    // fio) — { kind: 'terminal', object, terminalId, x, y } ou
    // { kind: 'node', node, x, y }. Ver findEndpointAt.
    this._pendingStart = null;
    this._path = [];           // pontos de quebra já colocados no desenho em andamento
    this._selectedWire = null;
    this._shiftDown = false;

    this._draggingPoint = null;  // { wire, index, originalPoint, downPos, moved } ao arrastar uma quebra já existente
    this._draggingNode = null;   // { node, originalPos, downPos, moved } ao arrastar um nó já existente

    // Quebra "em foco" dentro do fio selecionado (recém-inserida ou apenas
    // selecionada/agarrada): é sobre ela que o Esc age quando não há um
    // arrasto em andamento — nesse caso, o Esc a remove.
    this._activeBreak = null; // { wire, index }

    // Quebra "candidata" a virar um NÓ de verdade (ver GridNode/
    // _promoteBreakpointToNode): um clique PARADO (sem arrastar) numa quebra
    // já existente de qualquer fio começa um desenho novo a partir dali,
    // mas só promove a quebra a um nó de verdade se esse desenho realmente
    // fechar em outro terminal/nó/quebra/linha — mesma lógica de
    // _branchOrigin no editor de componentes (_handleContactClick).
    this._branchOrigin = null; // { wire, index }
  }

  /**
   * A seleção de fio (wire.selected) é global — compartilhada com
   * "Selecionar" e "Mover componente" (ver findSelectedWire/selectWire em
   * tools.js) — então, ao reativar esta ferramenta, sincroniza a referência
   * local com o que estiver selecionado (pode ter sido selecionado por
   * outra ferramenta enquanto esta estava inativa).
   */
  onActivate(engine) {
    this._selectedWire = findSelectedWire(engine);
  }

  onDeactivate() {
    this._pendingStart = null;
    this._path = [];
    this._draggingPoint = null;
    this._draggingNode = null;
    this._activeBreak = null;
    this._branchOrigin = null;
    window._barHover = null;
    // Não desmarca o fio (wire.selected): a seleção é global e deve
    // sobreviver à troca para "Selecionar"/"Mover componente".
  }

  onPointerMove(worldPos, engine, e) {
    this.pointerWorld = worldPos;
    this._shiftDown = !!(e && e.shiftKey);
    if (typeof barRealcarVia === 'function') barRealcarVia(engine, worldPos); // acende a via de barramento em que o clique ligaria
  }

  _setSelectedWire(wire) {
    if (this._selectedWire && this._selectedWire !== wire) this._selectedWire.selected = false;
    this._selectedWire = wire || null;
    if (this._selectedWire) this._selectedWire.selected = true;
    this._activeBreak = null;
  }

  /**
   * Ponto (encaixado na grade) onde uma nova quebra seria inserida no fio, se
   * o cursor estiver perto o bastante de algum dos seus trechos — e o índice
   * em wire.path onde ela entraria. null se o cursor não estiver perto o
   * bastante de nenhum trecho, ou perto demais de uma quebra já existente
   * (nesse caso a intenção é arrastar essa quebra, não criar uma nova).
   */
  _findInsertionPoint(wire, worldX, worldY) {
    const nearExistingHandle = wire.path.some(
      (p) => Math.hypot(p.x - worldX, p.y - worldY) <= WIRE_HANDLE_HIT_RADIUS,
    );
    if (nearExistingHandle) return null;

    const points = wire.worldPoints();
    if (!points) return null;

    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < points.length - 1; i++) {
      const proj = closestPointOnSegment(worldX, worldY, points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
      if (proj.dist <= WIRE_SEGMENT_HIT_DISTANCE && proj.dist < bestDist) {
        bestDist = proj.dist;
        best = { index: i, point: pontoNoTrecho(points[i], points[i + 1], proj) }; // na grade, mas sem sair de cima do fio (roteador.js)
      }
    }
    return best;
  }

  /**
   * Põe na grade a ligação entre dois extremos. Sem nenhuma quebra desenhada
   * à mão e com "Rotear os fios novos" ligado (appSettings.
   * organizeWireRouting), quem escolhe o caminho é o roteador (roteador.js):
   * contorna componentes e outros fios, emenda no fio que já sai do mesmo
   * terminal e usa Jumper se for preciso. As dobras viram quebras de
   * verdade, editáveis depois.
   */
  _ligar(engine, from, to, path) {
    if (!path.length && typeof appSettings !== 'undefined' && appSettings.organizeWireRouting) {
      const r = new Roteador(engine, { cruzar: appSettings.wireCrossing }); const plano = r.planejar(from, to);
      if (plano) { r.executar(from, to, plano); _rotaMudou(engine); return; }
    }
    engine.add(this._buildWire(from, to, path));
  }

  /** Monta um fio entre dois extremos (terminal ou nó — ver findEndpointAt), com as quebras dadas. */
  _buildWire(fromDescriptor, toDescriptor, finalPath) {
    const wire = new WireObject(
      fromDescriptor.kind === 'terminal' ? fromDescriptor.object : null,
      fromDescriptor.kind === 'terminal' ? fromDescriptor.terminalId : null,
      toDescriptor.kind === 'terminal' ? toDescriptor.object : null,
      toDescriptor.kind === 'terminal' ? toDescriptor.terminalId : null,
      finalPath,
    );
    if (fromDescriptor.kind === 'node') wire.fromNode = fromDescriptor.node;
    if (toDescriptor.kind === 'node') wire.toNode = toDescriptor.node;
    return wire;
  }

  /** Extremo "de partida" para fechar o fio em desenho agora: resolve _branchOrigin (promovendo a quebra a um nó só agora) ou devolve _pendingStart direto. */
  _resolveFromDescriptor(engine) {
    if (this._branchOrigin) {
      const { wire, index } = this._branchOrigin;
      const node = this._promoteBreakpointToNode(engine, wire, index);
      if (!node) return null;
      return { kind: 'node', node };
    }
    return this._pendingStart;
  }

  _cancelDrawing() {
    this._pendingStart = null;
    this._branchOrigin = null;
    this._path = [];
  }

  /**
   * Promove uma quebra (pendente em _branchOrigin, ou de qualquer outro fio
   * ao fechar em cima dela) a um NÓ de verdade: cria o GridNode naquele
   * ponto e divide o fio original em dois (cada metade ligando um dos
   * extremos originais ao nó novo). Devolve o GridNode criado, ou null se a
   * quebra já não existir mais. Mesma ideia de _promoteBreakpointToNode no
   * editor de componentes.
   */
  _promoteBreakpointToNode(engine, wire, index) {
    const p = wire.path[index];
    if (!p) return null;

    const node = new GridNode(nextGridNodeId(), p.x, p.y);

    const beforePath = wire.path.slice(0, index);
    const afterPath = wire.path.slice(index + 1);

    const firstHalf = this._buildWire(
      wire.fromNode ? { kind: 'node', node: wire.fromNode } : { kind: 'terminal', object: wire.fromObject, terminalId: wire.fromTerminalId },
      { kind: 'node', node },
      beforePath,
    );
    const secondHalf = this._buildWire(
      { kind: 'node', node },
      wire.toNode ? { kind: 'node', node: wire.toNode } : { kind: 'terminal', object: wire.toObject, terminalId: wire.toTerminalId },
      afterPath,
    );
    firstHalf.label = wire.label; secondHalf.label = wire.label;

    const idx = engine.objects.indexOf(wire);
    if (idx >= 0) engine.objects.splice(idx, 1, firstHalf, secondHalf);
    else engine.objects.push(firstHalf, secondHalf);
    engine.objects.push(node);
    _propagateBusGroupOnSplit(wire, firstHalf, secondHalf);

    if (this._selectedWire === wire) this._setSelectedWire(null);
    if (this._activeBreak && this._activeBreak.wire === wire) this._activeBreak = null;

    return node;
  }

  /**
   * Cria um nó de verdade EM CIMA do traçado de um fio — não numa quebra já
   * existente, mas num ponto qualquer da linha — encaixado na grade, e
   * divide esse fio em dois. Usado ao fechar um fio novo bem em cima do
   * traçado de outro (sem quebra nem nó ali ainda). Mesma ideia de
   * _insertNodeOnContactLine no editor de componentes.
   */
  _insertNodeOnWireLine(engine, wire, worldX, worldY) {
    const points = wire.worldPoints();
    if (!points) return null;

    let best = null;
    let bestDist = WIRE_SEGMENT_HIT_DISTANCE;
    for (let i = 0; i < points.length - 1; i++) {
      const proj = closestPointOnSegment(worldX, worldY, points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
      if (proj.dist <= bestDist) { bestDist = proj.dist; best = pontoNoTrecho(points[i], points[i + 1], proj); }
    }
    if (!best) return null;
    const { no } = emendarFio(engine, wire, best); // (roteador.js) os dois pedaços continuam em cima do traçado de antes
    if (this._selectedWire === wire) this._setSelectedWire(null);
    if (this._activeBreak && this._activeBreak.wire === wire) this._activeBreak = null;

    return no;
  }

  /**
   * Clique parado (sem arrastar) numa quebra já fixada: NÃO promove nada
   * ainda — só começa um desenho PENDENTE a partir daquele ponto, igual a
   * clicar num terminal/nó, mas sem criar nenhum GridNode por enquanto. A
   * quebra só vira um nó de verdade se o desenho realmente fechar em outro
   * terminal/nó/quebra/linha (ver _resolveFromDescriptor/onClick). Cancelar
   * (Esc, ou clicar de novo nela) não deixa rastro nenhum.
   *
   * "freshlyInserted": true quando a quebra em "index" acabou de ser criada
   * só para começar esta ramificação (ver onClick, clique sobre o traçado do
   * fio já selecionado) — nesse caso ela não existia antes desta ação, então
   * cancelar com Esc deve removê-la de volta (ver onKeyDown), diferente do
   * caso de clicar numa quebra que já fazia parte do fio de antes.
   */
  _startPendingBranch(wire, index, freshlyInserted = false) {
    this._pendingStart = null;
    this._path = [];
    this._setSelectedWire(wire);
    this._branchOrigin = { wire, index, freshlyInserted };
    this._activeBreak = { wire, index };
  }

  /**
   * Início de um arrasto de baixo nível: reivindicado para mover um NÓ já
   * existente ou uma quebra já existente (de QUALQUER fio, não só o
   * selecionado — mesma prioridade nó > quebra do editor, _hitTestNode antes
   * de _hitTestAnyBreakpoint). Enquanto um fio novo já está em desenho
   * (_pendingStart/_branchOrigin), um clique sobre um nó/quebra deve FECHAR
   * o desenho ali — tratado em onClick, não aqui — por isso não reivindica
   * nada nesse caso.
   */
  onPointerDown(worldPos, engine) {
    if (this._pendingStart || this._branchOrigin) return false;

    const hitNode = findNearestPlacedNode(engine, worldPos.x, worldPos.y);
    if (hitNode) {
      if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Nó movido');
      this._draggingNode = {
        node: hitNode,
        originalPos: { x: hitNode.x, y: hitNode.y },
        downPos: { x: worldPos.x, y: worldPos.y },
        moved: false,
      };
      return true;
    }

    const hitBreak = findAnyWireBreakpoint(engine, worldPos.x, worldPos.y);
    if (hitBreak) {
      const p = hitBreak.wire.path[hitBreak.index];
      this._draggingPoint = {
        wire: hitBreak.wire,
        index: hitBreak.index,
        originalPoint: { x: p.x, y: p.y },
        downPos: { x: worldPos.x, y: worldPos.y },
        moved: false,
      };
      this._activeBreak = { wire: hitBreak.wire, index: hitBreak.index };
      if (this._selectedWire && this._selectedWire !== hitBreak.wire) this._selectedWire.selected = false;
      this._selectedWire = hitBreak.wire;
      this._selectedWire.selected = true;
      return true;
    }

    return false;
  }

  onPointerDrag(worldPos, engine, e) {
    const shift = !!(e && e.shiftKey) || modifierKeyDown('shift');
    if (this._draggingNode) {
      const { downPos, originalPos } = this._draggingNode;
      if (Math.hypot(worldPos.x - downPos.x, worldPos.y - downPos.y) > WIRE_DRAG_MOVE_THRESHOLD) {
        this._draggingNode.moved = true;
      }
      const snapped = shift ? encaixarAngulo(originalPos, worldPos, 45, true) : snapToWorldGrid(worldPos);
      this._draggingNode.node.x = snapped.x;
      this._draggingNode.node.y = snapped.y;
      return;
    }
    if (!this._draggingPoint) return;
    const { wire, index, downPos } = this._draggingPoint;
    if (Math.hypot(worldPos.x - downPos.x, worldPos.y - downPos.y) > WIRE_DRAG_MOVE_THRESHOLD) {
      this._draggingPoint.moved = true;
    }
    // Com SHIFT, os trechos dos dois lados da quebra ficam em ângulo certo com os vizinhos dela.
    const vizinhos = shift ? wire.worldPoints() : null;
    wire.path[index] = vizinhos ? encaixarEntre(vizinhos[index], vizinhos[index + 2], worldPos, 45, 14) : snapToWorldGrid(worldPos);
  }

  onPointerUp(worldPos, engine) {
    if (this._draggingNode) {
      const { node, originalPos, moved } = this._draggingNode;
      this._draggingNode = null;
      if (!moved) {
        // clique parado sobre um nó já existente: começa um fio novo a
        // partir dele, igual a clicar num terminal.
        this._pendingStart = { kind: 'node', node, x: node.x, y: node.y };
        this._path = [];
        this._setSelectedWire(null);
      } else if (engine) {
        // arrasto de verdade: se o nó ficou bem em cima de outro já
        // existente, pergunta se é para ligá-los (ver
        // maybeConfirmNodeOverlap, mesma função usada em "Mover componente").
        maybeConfirmNodeOverlap(engine, node, originalPos);
      }
      return;
    }
    if (this._draggingPoint) {
      const { wire, index, moved } = this._draggingPoint;
      this._draggingPoint = null;
      if (!moved) {
        this._startPendingBranch(wire, index);
      }
    }
  }

  onClick(worldPos, engine, e) {
    const shiftPressed = !!(e && e.shiftKey);

    // v0.194: clicar numa via de um barramento (js/barramento/barramento.js)
    // cria ali uma derivação — o fio começa ou termina nela, ligado de
    // verdade àquela via, como num terminal comum.
    // Capa sólida (não dá para ver as vias): pergunta em qual ligar e repete o clique já na derivação.
    if (typeof barPerguntarVia === 'function' && barPerguntarVia(engine, worldPos, (p) => this.onClick(p, engine, e))) return;
    if (typeof barAutoDerivacao === 'function') barAutoDerivacao(engine, worldPos);

    // Em desenho: aguardando o terminal/nó/quebra/linha final para fechar o
    // fio novo (a partir de um extremo já existente — _pendingStart — ou de
    // uma quebra ainda pendente, não promovida — _branchOrigin).
    if (this._pendingStart || this._branchOrigin) {
      const hitEndpoint = findEndpointAt(engine, worldPos.x, worldPos.y);

      if (hitEndpoint) {
        const isSameStart = this._pendingStart
          && hitEndpoint.kind === this._pendingStart.kind
          && ((hitEndpoint.kind === 'terminal'
            && hitEndpoint.object === this._pendingStart.object
            && hitEndpoint.terminalId === this._pendingStart.terminalId)
            || (hitEndpoint.kind === 'node' && hitEndpoint.node === this._pendingStart.node));
        if (isSameStart) {
          // "não está dando para fechar [o fio] nele mesmo... esse
          // 'quadrado' acaba por não ser fechado" (pedido do usuário) — com
          // pelo menos uma quebra já colocada no meio (this._path não
          // vazio), clicar de novo no extremo INICIAL agora FECHA o laço
          // (cria o fio ligando o início a ele mesmo, passando pelas
          // quebras desenhadas no meio — um "quadrado" de fio de verdade),
          // em vez de cancelar. Sem nenhuma quebra ainda (clique duplo no
          // mesmo terminal, sem desenhar nada no meio), continua cancelando
          // como sempre — fechar um fio "vazio" nele mesmo não faria
          // sentido nenhum.
          if (this._path.length > 0) {
            const fromDescriptor = this._resolveFromDescriptor(engine);
            if (fromDescriptor) {
              if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Fio fechado em laço');
              engine.add(this._buildWire(fromDescriptor, hitEndpoint, this._path.slice()));
            }
          }
          this._cancelDrawing();
          return;
        }

        const fromDescriptor = this._resolveFromDescriptor(engine);
        if (!fromDescriptor) { this._cancelDrawing(); return; }

        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Fio criado');
        this._ligar(engine, fromDescriptor, hitEndpoint, this._path.slice());
        this._cancelDrawing();
        return;
      }

      // Fechando em cima de uma quebra fixa (não promovida ainda) de OUTRO
      // fio: a quebra clicada também vira um nó de verdade, e o fio dela
      // também é dividido em duas metades, igual ao lado de origem.
      const hitBreak = findAnyWireBreakpoint(engine, worldPos.x, worldPos.y);
      const closingOnOwnOrigin = this._branchOrigin
        && hitBreak && hitBreak.wire === this._branchOrigin.wire && hitBreak.index === this._branchOrigin.index;

      if (hitBreak && !closingOnOwnOrigin) {
        // se a quebra de chegada pertencer ao MESMO fio (ainda não dividido)
        // da quebra de origem, promover as duas em sequência corromperia o
        // traçado — nesse caso raro, ignora o fechamento (cai no padrão:
        // quebra o desenho ali).
        const sameUnpromotedWire = this._branchOrigin && hitBreak.wire === this._branchOrigin.wire;
        if (!sameUnpromotedWire) {
          const fromDescriptor = this._resolveFromDescriptor(engine);
          if (!fromDescriptor) { this._cancelDrawing(); return; }

          if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Fio criado (ramificação)');
          const closeNode = this._promoteBreakpointToNode(engine, hitBreak.wire, hitBreak.index);
          if (closeNode) {
            this._ligar(engine, fromDescriptor, { kind: 'node', node: closeNode }, this._path.slice());
            this._cancelDrawing();
            return;
          }
        }
      }

      // Ponto de referência (último ponto do traçado em desenho, ou a
      // origem) e posição ALINHADA a partir dele (a mesma da prévia
      // tracejada — ver renderGhost): com Shift segurado, é ALI que o
      // traçado aponta, não onde o cursor realmente está — por isso é essa
      // posição que vale para fechar em cima do traçado de outro fio logo
      // abaixo.
      const ref = this._path.length > 0
        ? this._path[this._path.length - 1]
        : (this._branchOrigin ? this._branchOrigin.wire.path[this._branchOrigin.index] : this._pendingStart);
      const alignedPos = shiftPressed ? encaixarAngulo(ref, worldPos, 45, true) : snapToWorldGrid(worldPos);

      // Fechando bem em cima do TRAÇADO de outro fio — sem quebra nem nó ali
      // ainda: cria um nó novo naquele ponto, dividindo esse outro fio em
      // dois, e liga o fio novo a ele.
      const hitLine = !closingOnOwnOrigin ? findWireAt(engine, alignedPos.x, alignedPos.y) : null;
      const sameUnpromotedLine = this._branchOrigin && hitLine === this._branchOrigin.wire;

      if (hitLine && !sameUnpromotedLine) {
        const fromDescriptor = this._resolveFromDescriptor(engine);
        if (!fromDescriptor) { this._cancelDrawing(); return; }

        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Fio criado (ramificação)');
        const lineNode = this._insertNodeOnWireLine(engine, hitLine, alignedPos.x, alignedPos.y);
        if (lineNode) {
          this._ligar(engine, fromDescriptor, { kind: 'node', node: lineNode }, this._path.slice());
          this._cancelDrawing();
          return;
        }
      }

      // clicou de novo na MESMA quebra pendente (sem ter ligado a nada ainda): desiste da ramificação, nenhum nó é criado
      if (closingOnOwnOrigin) {
        this._branchOrigin = null;
        this._path = [];
        return;
      }

      // clique em área livre: quebra o desenho ali (alinhado, se Shift) e continua a partir dessa posição
      this._path.push(alignedPos);
      return;
    }

    const hitTerminal = findNearestPlacedTerminal(engine, worldPos.x, worldPos.y);
    if (hitTerminal) {
      this._pendingStart = { kind: 'terminal', object: hitTerminal.object, terminalId: hitTerminal.terminalId, x: hitTerminal.x, y: hitTerminal.y };
      this._path = [];
      this._setSelectedWire(null);
      return;
    }

    // Clique em cima do traçado de QUALQUER fio já colocado (selecionado ou
    // não — antes só funcionava se aquele fio já estivesse selecionado de
    // um clique anterior; o usuário pediu para funcionar de primeira,
    // mesmo sem selecionar antes): insere uma ligação (quebra/nó) JÁ ALI,
    // na hora, e começa imediatamente um fio novo a partir dela (mesmo
    // tratamento de clicar numa quebra já existente, ver
    // _startPendingBranch) — nenhum passo de "seguir o cursor" no meio.
    const clickedWire = findWireAt(engine, worldPos.x, worldPos.y);
    if (clickedWire) {
      const insertion = this._findInsertionPoint(clickedWire, worldPos.x, worldPos.y);
      if (insertion) {
        if (typeof recordUndoSnapshot === 'function') recordUndoSnapshot('Ligação inserida no fio');
        clickedWire.path.splice(insertion.index, 0, insertion.point);
        this._startPendingBranch(clickedWire, insertion.index, true);
        return;
      }
    }

    // não está desenhando nem clicou num terminal nem no traçado de um fio: seleciona o fio sob o cursor (ou desmarca)
    this._setSelectedWire(clickedWire);
  }

  onDoubleClick(worldPos, engine) {
    const wire = findWireAt(engine, worldPos.x, worldPos.y);
    if (wire) openWireDialog(wire, engine);
  }

  onKeyDown(e, engine) {
    const activeTag = document.activeElement && document.activeElement.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return false;

    if (e.key === 'Shift') {
      this._shiftDown = true;
      return false;
    }

    if (e.key === 'Escape') {
      if (this._draggingNode) {
        // botão do mouse ainda pressionado, arrastando: cancela e volta pra posição original
        const { node, originalPos } = this._draggingNode;
        node.x = originalPos.x;
        node.y = originalPos.y;
        this._draggingNode = null;
        return true;
      }
      if (this._draggingPoint) {
        // botão do mouse ainda pressionado, arrastando: cancela o arrasto e volta para a posição original
        const { wire, index, originalPoint } = this._draggingPoint;
        wire.path[index] = originalPoint;
        this._draggingPoint = null;
        return true;
      }
      if (this._pendingStart) {
        this._pendingStart = null;
        this._path = [];
        return true;
      }
      if (this._branchOrigin) {
        const { wire, index, freshlyInserted } = this._branchOrigin;
        // Se a quebra em "index" só existe porque este próprio clique a
        // criou (ver onClick, clique sobre o traçado do fio selecionado),
        // Esc desfaz por completo — não deixa rastro nenhum. Se ela já
        // fazia parte do fio de antes (clicou numa quebra existente),
        // cancelar só desiste da ramificação, sem mexer na quebra em si.
        if (freshlyInserted) {
          wire.path.splice(index, 1);
          if (this._activeBreak && this._activeBreak.wire === wire && this._activeBreak.index === index) {
            this._activeBreak = null;
          }
        }
        this._branchOrigin = null;
        this._path = [];
        return true;
      }
      if (this._activeBreak) {
        // quebra selecionada/ativa (recém-inserida ou já existente): Esc a remove
        const { wire, index } = this._activeBreak;
        wire.path.splice(index, 1);
        this._activeBreak = null;
        return true;
      }
      if (this._selectedWire) {
        this._setSelectedWire(null);
        return true;
      }
      return false; // nada para desfazer: deixa o Esc voltar para a "Mão"
    }

    if (e.key === 'Delete' && this._selectedWire) {
      // Apaga o fio e limpa qualquer nó que ele tocava e que fica sem
      // nenhum outro fio ligado (ver deleteWireAndOrphanNodes) — mesma
      // função usada por "Mover componente" e "Selecionar", pra nenhuma das
      // três esquecer essa limpeza.
      deleteWireAndOrphanNodes(engine, this._selectedWire);
      this._selectedWire = null;
      this._activeBreak = null;
      return true;
    }

    return false;
  }

  /** Prévia do caminho que o roteador faria até o extremo sob o cursor (null = fio reto). Guardada enquanto o par de extremos e a grade forem os mesmos. */
  _rotaPrevista(engine, ate) {
    if (typeof appSettings === 'undefined' || !appSettings.organizeWireRouting) return null; const de = this._pendingStart; const alvo = ate.node || ate.object; const p = this._previa; const versao = `${engine.objects.length}|${window._topologyEditVersion || 0}|${typeof D2_EDICAO !== 'undefined' ? D2_EDICAO.n : 0}`;
    if (p && p.versao === versao && p.de === de && p.alvo === alvo && p.t === ate.terminalId) return p.pts;
    const plano = new Roteador(engine, { cruzar: appSettings.wireCrossing }).planejar(de, ate); const pts = plano ? plano.partes.flatMap((q) => (q.salto ? [q.de, q.ate] : q.pts)) : null; this._previa = { versao, de, alvo, t: ate.terminalId, pts }; return pts;
  }

  renderGhost(ctx, camera, engine) {
    const hitTerminal = findNearestPlacedTerminal(engine, this.pointerWorld.x, this.pointerWorld.y);
    const hitNode = !hitTerminal ? findNearestPlacedNode(engine, this.pointerWorld.x, this.pointerWorld.y) : null;
    const hit = hitTerminal || hitNode;

    if (hit) {
      const p = { x: hit.x * camera.scale + camera.x, y: hit.y * camera.scale + camera.y };
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(4, 8 * camera.scale), 0, Math.PI * 2);
      ctx.strokeStyle = '#4fc3f7';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    const startPoint = this._pendingStart
      || (this._branchOrigin ? this._branchOrigin.wire.path[this._branchOrigin.index] : null);

    if (startPoint) {
      const ref = this._path.length > 0 ? this._path[this._path.length - 1] : startPoint;
      const end = hit || (this._shiftDown || modifierKeyDown('shift') ? encaixarAngulo(ref, this.pointerWorld, 45, true) : snapToWorldGrid(this.pointerWorld));
      const rota = hit && !this._path.length && this._pendingStart ? this._rotaPrevista(engine, hitTerminal ? { kind: 'terminal', ...hitTerminal } : { kind: 'node', node: hitNode.node || hitNode }) : null;
      const points = rota || [startPoint, ...this._path, end];

      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = '#4fc3f7';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      points.forEach((p, i) => {
        const sx = p.x * camera.scale + camera.x;
        const sy = p.y * camera.scale + camera.y;
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      ctx.restore();

      for (const p of this._path) {
        const sx = p.x * camera.scale + camera.x;
        const sy = p.y * camera.scale + camera.y;
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(2, 3 * camera.scale), 0, Math.PI * 2);
        ctx.fillStyle = '#4fc3f7';
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    if (!this._draggingPoint) {
      // Fora do modo de desenho: realça onde uma nova ligação entraria — no
      // fio JÁ selecionado (se o cursor estiver sobre ele) ou em QUALQUER
      // outro fio sob o cursor, mesmo que ainda não tenha sido selecionado
      // (antes só aparecia com um fio já selecionado; o usuário pediu pra
      // funcionar no hover mesmo sem seleção prévia).
      const hoveredWire = findWireAt(engine, this.pointerWorld.x, this.pointerWorld.y);
      if (hoveredWire) {
        const insertion = this._findInsertionPoint(hoveredWire, this.pointerWorld.x, this.pointerWorld.y);
        if (insertion) {
          const sx = insertion.point.x * camera.scale + camera.x;
          const sy = insertion.point.y * camera.scale + camera.y;
          ctx.save();
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(3, 5 * camera.scale), 0, Math.PI * 2);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }
}
