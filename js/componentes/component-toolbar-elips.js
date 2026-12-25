/**
 * component-toolbar-elips.js
 *
 * Componente "Elipse" — mesma ideia do "Retângulo" (component-toolbar-
 * retan.js), só que uma elipse em vez de uma caixa reta: anotação
 * puramente visual, sem terminais nem função elétrica, inserida por ARRASTO
 * (ver BoxDrawTool, tools.js — reaproveitada para os dois, com o "kind"
 * decidindo se o retângulo do arrasto vira um "boxes[0]" ou um
 * "ellipses[0]"), desenhada pelo caminho PADRÃO de drawComponentShape
 * (tools.js), sem "drawScript" nenhum.
 *
 * Renomeado de "component-toolbar-elipse.js" para este nome mais curto —
 * mesmo motivo do Retângulo acima (limite de tamanho de nome de arquivo na
 * máquina do usuário): 26 caracteres, igual a
 * "component-toolbar-chave.js"/"component-toolbar-linha.js".
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785900000012-elipse",
  "name": "Elipse",
  "width": 80,
  "height": 50,
  "kind": "ellipse-shape",
  "boxes": [],
  "lines": [],
  "ellipses": [
    { "x": -40, "y": -25, "width": 80, "height": 50, "color": "#ffffff", "strokeWidth": 2, "filled": false, "fillColor": "rgba(255,255,255,0.12)" }
  ],
  "texts": [],
  "terminals": [],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "timers": [],
  "resistors": [],
  "diodes": [],
  "gates": [],
  "__sourceFile": "component-toolbar-elips.js"
});
