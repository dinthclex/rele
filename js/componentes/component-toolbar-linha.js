/**
 * component-toolbar-linha.js
 *
 * Componente "Linha (curva)" — uma curva de Bézier CÚBICA desenhável na
 * grade de simulação, sem terminais nem função elétrica nenhuma (não entra
 * na simulação, não liga a nada): serve para anotar a grade com uma linha
 * que pode ser reta OU curva, igual em espírito ao "Texto"
 * (component-toolbar-texto.js) e à "Seta" (component-toolbar-seta.js), só
 * que com uma curvatura ajustável por 4 "alças" arrastáveis, do mesmo jeito
 * que a ferramenta de curva de um editor de desenho comum (ex.: Paint.NET):
 *
 *   1. Insere-se por ARRASTO (ver LineDrawTool, tools.js): aperta o botão
 *      esquerdo (1ª extremidade), arrasta, solta (2ª extremidade) — a linha
 *      nasce RETA (as duas alças de controle do meio começam em cima da
 *      própria reta, a 1/3 e 2/3 do caminho).
 *   2. Depois de colocada e SELECIONADA, aparecem 4 bolinhas arrastáveis
 *      direto na grade (ver renderBezierHandles/hitTestBezierHandle,
 *      tools.js): as duas extremidades (índices 0 e 3) e as duas alças de
 *      curvatura (índices 1 e 2) — arrastar qualquer uma delas ajusta só
 *      aquele ponto, curvando a linha em tempo real. Não há campo numérico
 *      de ângulo/curvatura no diálogo (duplo-clique) por causa disso: a
 *      curva se edita arrastando, não digitando.
 *   3. "curves[0]" guarda a curva de FÁBRICA (reta horizontal, 80px) — os 4
 *      pontos de controle (x1/y1, cx1/cy1, cx2/cy2, x2/y2) são relativos ao
 *      ANCORA do componente (o meio do segmento arrastado ao inserir).
 *   4. kind = "bezier-line": diz ao motor (tools.js) que um duplo-clique
 *      nesta instância já colocada abre um diálogo PRÓPRIO (cor/espessura —
 *      ver openLineComponentDialog) em vez do diálogo genérico de "editar
 *      nome", e que ela não ganha o rótulo automático desenhado por cima
 *      (só a curva em si).
 *   5. "drawScript": escrito à mão — lê definition.curves[0] (já mesclado
 *      com o override desta instância, ver
 *      CustomComponentObject.effectiveDefinition) e desenha a curva com
 *      ctx.bezierCurveTo (uma curva de Bézier cúbica de verdade, suportada
 *      nativamente pelo Canvas 2D).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785900000010-linha",
  "name": "Linha (curva)",
  "width": 100,
  "height": 60,
  "kind": "bezier-line",
  "boxes": [],
  "ellipses": [],
  "texts": [],
  "lines": [],
  "curves": [
    { "id": "c1", "x1": -40, "y1": 0, "cx1": -13, "cy1": 0, "cx2": 13, "cy2": 0, "x2": 40, "y2": 0, "strokeWidth": 2, "color": "#ffffff" }
  ],
  "terminals": [],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "timers": [],
  "resistors": [],
  "diodes": [],
  "gates": [],
  "drawScript": "const curve = (definition.curves && definition.curves[0]) || { x1: -40, y1: 0, cx1: -13, cy1: 0, cx2: 13, cy2: 0, x2: 40, y2: 0, strokeWidth: 2, color: '#ffffff' };\nctx.strokeStyle = curve.color || '#ffffff';\nctx.lineWidth = curve.strokeWidth || 2;\nctx.lineCap = 'round';\nctx.beginPath();\nctx.moveTo(curve.x1, curve.y1);\nctx.bezierCurveTo(curve.cx1, curve.cy1, curve.cx2, curve.cy2, curve.x2, curve.y2);\nctx.stroke();\n",
  "__sourceFile": "component-toolbar-linha.js"
});
