/**
 * component-toolbar-vcc.js
 *
 * Componente "Vcc" — uma alimentação fictícia de tensão fixa (5V por
 * padrão, editável pelo painel "Script" → JSON → "workingVoltage"): mesma
 * ideia do "GND" (component-toolbar-gnd.js), só que em vez de 0V, todas as
 * instâncias de Vcc na grade compartilham a MESMA tensão fixa, sem nenhum
 * fio desenhado entre elas. Montado inteiramente com o que já existe no
 * editor "Criar componente" (terminal + retas, sem drawScript). Passo a
 * passo equivalente:
 *
 *   1. SEM retângulo: a área de seleção/arrasto ainda existe (40x40,
 *      centrada em (0,0) — ver componentBoxes/hitTestPlacedComponent em
 *      tools.js, que caem de volta em width/height quando "boxes" está
 *      vazio), só não tem contorno desenhado — menos poluição visual.
 *   2. Ferramenta "Terminal": t1 (0,20) — o único terminal, na parte de
 *      baixo (a alimentação "desce" para dentro do circuito).
 *   3. Ferramenta "Reta" (2 retas): uma haste vertical subindo do terminal
 *      até o centro, e uma barra horizontal por cima dela — símbolo de
 *      barramento de alimentação.
 *   4. Painel "Script" → aba "JSON": kind = "vcc", workingVoltage = 5 — o
 *      "kind" diz ao motor de simulação (computeCircuitNets, tools.js) para
 *      unir TODAS as instâncias de Vcc na grade numa mesma rede, sempre
 *      nessa tensão fixa, mesmo sem nenhum fio ligando-as entre si de
 *      verdade (ver comentário "GND e Vcc" em computeCircuitNets).
 *   5. A tensão dá pra mudar sem abrir o editor: duplo-clique num Vcc já
 *      colocado na grade abre a mesma caixa de informações de sempre
 *      (openComponentInstanceDialog, tools.js), agora com um campo "Tensão
 *      (V)" quando o componente é kind:"vcc" — como esse valor mora em
 *      obj.definition (o MODELO, compartilhado por todas as instâncias, não
 *      só esta), mudar num Vcc muda em TODOS os Vcc já na grade.
 *   6. "Baixar componente": gera este arquivo .js, no mesmo formato que o
 *      botão realmente produz (window.BUNDLED_COMPONENTS.push(...)).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785399999999-vcc",
  "name": "Vcc",
  "width": 40,
  "height": 40,
  "kind": "vcc",
  "workingVoltage": 5,
  "boxes": [],
  "lines": [
    { "id": "stem", "x1": 0, "y1": 20, "x2": 0, "y2": 0 },
    { "id": "bar", "x1": -12, "y1": 0, "x2": 12, "y2": 0 }
  ],
  "terminals": [
    { "id": "t1", "x": 0, "y": 20, "role": "vcc" }
  ],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "__sourceFile": "component-toolbar-vcc.js"
});
