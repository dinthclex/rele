/**
 * component-toolbar-gnd.js
 *
 * Componente "GND" — um terra/referência de 0V fictícia: representa o "fio
 * comum" que, na vida real, você ligaria em todo canto do circuito, mas aqui
 * NÃO desenha nenhum fio na grade até ele — evita poluir a grade de fios
 * repetidos só para levar todo mundo ao mesmo 0V. Montado inteiramente com o
 * que já existe no editor "Criar componente" (terminal + retas, sem
 * drawScript). Passo a passo equivalente:
 *
 *   1. SEM retângulo: a área de seleção/arrasto ainda existe (40x40,
 *      centrada em (0,0) — ver componentBoxes/hitTestPlacedComponent em
 *      tools.js, que caem de volta em width/height quando "boxes" está
 *      vazio), só não tem contorno desenhado — menos poluição visual, já
 *      que o símbolo de terra já deixa claro o que é.
 *   2. Ferramenta "Terminal": t1 (0,-20) — o único terminal, sem "role"
 *      específico (o "kind" abaixo já basta para a lógica reconhecer).
 *   3. Ferramenta "Reta" (4 retas): o símbolo clássico de terra — uma haste
 *      vertical descendo do terminal até o centro, e três barras horizontais
 *      cada vez mais curtas por baixo dela.
 *   4. Painel "Script" → aba "JSON": kind = "gnd" — é só isso que diz ao
 *      motor de simulação (computeCircuitNets, tools.js) para unir TODAS as
 *      instâncias de GND na grade numa mesma rede, sempre em 0V, mesmo sem
 *      nenhum fio ligando-as entre si de verdade (ver comentário
 *      "GND e Vcc" em computeCircuitNets).
 *   5. "Baixar componente": gera este arquivo .js, no mesmo formato que o
 *      botão realmente produz (window.BUNDLED_COMPONENTS.push(...)).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785399999999-gnd",
  "name": "GND",
  "width": 40,
  "height": 40,
  "kind": "gnd",
  "boxes": [],
  "lines": [
    { "id": "stem", "x1": 0, "y1": -20, "x2": 0, "y2": 0 },
    { "id": "bar1", "x1": -12, "y1": 0, "x2": 12, "y2": 0 },
    { "id": "bar2", "x1": -7, "y1": 6, "x2": 7, "y2": 6 },
    { "id": "bar3", "x1": -3, "y1": 12, "x2": 3, "y2": 12 }
  ],
  "terminals": [
    { "id": "t1", "x": 0, "y": -20, "role": "gnd" }
  ],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "__sourceFile": "component-toolbar-gnd.js"
});
