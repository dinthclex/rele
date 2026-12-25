/**
 * component-toolbar-seta.js
 *
 * Componente "Seta" — uma reta simples ou uma seta (reta + ponta triangular),
 * sem terminais nem função elétrica nenhuma (não entra na simulação, não liga
 * a nada): serve para anotar a grade (indicar um trecho, um sentido, etc.),
 * igual em espírito ao componente "Texto" (component-toolbar-texto.js), só
 * que desenhando uma linha em vez de um texto.
 *
 *   1. SEM retângulo/elipse, SEM terminal nenhum: a área de seleção/arrasto
 *      ainda existe (width/height abaixo, centrada em 0,0), só não tem
 *      contorno nem ponto de ligação — só a reta/seta desenhada por cima.
 *   2. "lines[0]" guarda a reta de FÁBRICA (horizontal, 80px, ponta de seta,
 *      espessura 2) — os campos extras "arrowStyle"/"arrowSize" (além dos
 *      x1/y1/x2/y2/strokeWidth já usados por qualquer "reta" de componente)
 *      só são lidos pelo drawScript abaixo, não pelo desenho padrão.
 *   3. kind = "arrow-shape": diz ao motor (tools.js) que um duplo-clique
 *      nesta instância já colocada abre um diálogo PRÓPRIO (tipo/espessura/
 *      tamanho da ponta/comprimento — ver openArrowComponentDialog) em vez
 *      do diálogo genérico de "editar nome", e que ela não ganha o rótulo
 *      automático desenhado por cima (só a linha em si).
 *   4. "drawScript": escrito à mão (mesma técnica já usada nas portas
 *      lógicas/relés) — lê definition.lines[0] (já mesclado com o override
 *      desta instância, ver CustomComponentObject.effectiveDefinition) e
 *      desenha a reta e, se for "seta", a ponta triangular na extremidade
 *      final (x2,y2), apontando na mesma direção da reta. Sem "pins.forEach"
 *      no final porque não há terminal nenhum aqui (terminals: []).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785600000000-seta",
  "name": "Seta",
  "width": 100,
  "height": 40,
  "kind": "arrow-shape",
  "boxes": [],
  "ellipses": [],
  "texts": [],
  "lines": [
    { "id": "l1", "x1": -40, "y1": 0, "x2": 40, "y2": 0, "strokeWidth": 2, "arrowStyle": "arrow", "arrowSize": 12, "color": "#ffffff" }
  ],
  "terminals": [],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "timers": [],
  "resistors": [],
  "diodes": [],
  "gates": [],
  "drawScript": "const line = (definition.lines && definition.lines[0]) || { x1: -40, y1: 0, x2: 40, y2: 0, strokeWidth: 2, arrowStyle: 'arrow', arrowSize: 12, color: '#ffffff' };\nconst x1 = line.x1, y1 = line.y1, x2 = line.x2, y2 = line.y2;\nconst strokeWidth = line.strokeWidth || 2;\nconst color = line.color || '#ffffff';\nconst isArrow = line.arrowStyle === 'arrow';\nconst headSize = Math.max(4, line.arrowSize || 12);\n\nconst dx = x2 - x1;\nconst dy = y2 - y1;\nconst len = Math.hypot(dx, dy) || 1;\nconst ux = dx / len;\nconst uy = dy / len;\nconst angle = Math.atan2(dy, dx);\n\nctx.strokeStyle = color;\nctx.fillStyle = color;\nctx.lineWidth = strokeWidth;\nctx.lineCap = 'round';\n\nif (isArrow) {\n  // Encurta a reta até a base do triangulo da ponta, para nao \"vazar\" por dentro dela.\n  const baseX = x2 - ux * headSize;\n  const baseY = y2 - uy * headSize;\n  ctx.beginPath();\n  ctx.moveTo(x1, y1);\n  ctx.lineTo(baseX, baseY);\n  ctx.stroke();\n\n  const halfWidth = headSize * 0.55;\n  ctx.save();\n  ctx.translate(x2, y2);\n  ctx.rotate(angle);\n  ctx.beginPath();\n  ctx.moveTo(0, 0);\n  ctx.lineTo(-headSize, halfWidth);\n  ctx.lineTo(-headSize, -halfWidth);\n  ctx.closePath();\n  ctx.fill();\n  ctx.restore();\n} else {\n  ctx.beginPath();\n  ctx.moveTo(x1, y1);\n  ctx.lineTo(x2, y2);\n  ctx.stroke();\n}\n",
  "__sourceFile": "component-toolbar-seta.js"
});
