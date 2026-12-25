/**
 * component-toolbar-texto.js
 *
 * Componente "Texto" — só texto mesmo, sem terminais nem função elétrica
 * nenhuma (não entra na simulação, não liga a nada): serve para anotar a
 * grade (nomes de trechos do circuito, observações, títulos). Montado com o
 * que já existe no editor "Criar componente" (só a peça "Texto"), igual a
 * qualquer outro componente baixado por ele. Passo a passo equivalente:
 *
 *   1. SEM retângulo, SEM terminal nenhum: a área de seleção/arrasto ainda
 *      existe (80x24, centrada em (0,0) — ver componentBoxes em tools.js,
 *      que cai de volta em width/height quando "boxes" está vazio), só não
 *      tem contorno nem ponto de ligação nenhum — é só o texto mesmo.
 *   2. Ferramenta "Texto": uma caixa de texto ("Texto", tamanho 16, branco,
 *      centralizada) — âncora em (0,0), bem no meio da área de seleção.
 *   3. Painel "Script" → aba "JSON": kind = "text-label" — diz ao motor
 *      (tools.js) que este componente NÃO tem o rótulo automático de nome
 *      desenhado por cima (ex.: "Texto 1") — só o próprio texto aparece — e
 *      que um duplo-clique nele, já colocado na grade, abre um diálogo
 *      PRÓPRIO para editar o texto/tamanho/cor/negrito/itálico/alinhamento
 *      DESTA instância (ver openTextComponentDialog, tools.js), em vez do
 *      diálogo genérico de "editar nome" usado pelos demais componentes.
 *   4. "Baixar componente": gera este arquivo .js, no mesmo formato que o
 *      botão realmente produz (window.BUNDLED_COMPONENTS.push(...)).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785500000000-texto",
  "name": "Texto",
  "width": 80,
  "height": 24,
  "kind": "text-label",
  "boxes": [],
  "lines": [],
  "texts": [
    { "id": "t1", "x": 0, "y": 0, "text": "Texto", "fontSize": 16, "color": "#ffffff", "align": "center" }
  ],
  "terminals": [],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "__sourceFile": "component-toolbar-texto.js"
});
