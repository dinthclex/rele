/**
 * component-toolbar-retan.js
 *
 * Componente "Retângulo" — uma caixa desenhável na grade de simulação, sem
 * terminais nem função elétrica nenhuma (não entra na simulação, não liga a
 * nada): serve para anotar/agrupar visualmente uma área da grade, mesmo
 * espírito do "Texto"/"Seta"/"Linha (curva)".
 *
 * Renomeado de "component-toolbar-retangulo.js" para este nome mais curto:
 * na máquina do usuário, um nome de arquivo (ou caminho completo) longo
 * demais falha em carregar silenciosamente (mesmo limite que já tinha
 * forçado renomear o Resistor para "component-toolbar-rstor.js" antes) — o
 * maior nome confirmado funcionando é do tamanho de
 * "component-toolbar-chave.js"/"component-toolbar-linha.js" (26
 * caracteres); este arquivo tem o mesmo tamanho.
 *
 *   1. Insere-se por ARRASTO (ver BoxDrawTool, tools.js): aperta o botão
 *      esquerdo (1º canto), arrasta, solta (canto oposto) — nasce do
 *      TAMANHO exato do arrasto, ancorado no CENTRO do retângulo.
 *   2. "boxes[0]" guarda o retângulo de FÁBRICA (80x50, sem preenchimento) —
 *      não precisa de "drawScript" nenhum: o retângulo já é desenhado pelo
 *      caminho PADRÃO de drawComponentShape (tools.js), que sabe desenhar
 *      boxes/lines/ellipses com cor/espessura/preenchimento próprios sem
 *      nenhum script à mão.
 *   3. kind = "rect-shape": diz ao motor (tools.js) que um duplo-clique
 *      nesta instância já colocada abre um diálogo PRÓPRIO (cor do
 *      contorno/espessura/preenchimento/tamanho — ver
 *      openRectComponentDialog) em vez do diálogo genérico de "editar
 *      nome", e que ela não ganha o rótulo automático desenhado por cima.
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785900000011-retangulo",
  "name": "Retângulo",
  "width": 80,
  "height": 50,
  "kind": "rect-shape",
  "boxes": [
    { "x": -40, "y": -25, "width": 80, "height": 50, "color": "#ffffff", "strokeWidth": 2, "filled": false, "fillColor": "rgba(255,255,255,0.12)" }
  ],
  "lines": [],
  "ellipses": [],
  "texts": [],
  "terminals": [],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "timers": [],
  "resistors": [],
  "diodes": [],
  "gates": [],
  "__sourceFile": "component-toolbar-retan.js"
});
