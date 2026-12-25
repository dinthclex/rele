/**
 * component-toolbar-diodo.js
 *
 * Componente "Diodo" — dois terminais e o símbolo clássico (triângulo +
 * barra) entre eles. Montado do mesmo jeito que o Resistor
 * (component-toolbar-rstor.js): só retas + terminais no editor "Criar
 * componente", sem drawScript. Passo a passo equivalente:
 *
 *   1. SEM retângulo: só a área de seleção/arrasto (60x20, centrada em
 *      (0,0)), sem contorno — o próprio símbolo já deixa claro o que é.
 *   2. Ferramenta "Terminal": t1 (-30,0) = ÂNODO (entrada, deixa passar
 *      corrente PARA fora dele) e t2 (30,0) = CÁTODO (saída, do lado da
 *      barra) — um em cada ponta.
 *   3. Ferramenta "Reta" (7 retas, cor âmbar): dois fios "de chumbo" (t1 até
 *      o triângulo, e a barra até t2), as duas laterais do triângulo e a
 *      base dele, e a barra vertical do cátodo.
 *   4. Lógica do diodo: definition.diodes ([{ a, b, dropVoltage }] — "a" é
 *      sempre o ânodo, "b" o cátodo, "dropVoltage" a queda de tensão em
 *      condução, 0,7V de fábrica). O motor de simulação
 *      (computeCircuitNets/solveResistiveNetwork, tools.js) trata isso como
 *      um modelo linear por partes de verdade: bloqueado (circuito aberto)
 *      enquanto a tensão do ânodo não passar a do cátodo em pelo menos
 *      "dropVoltage"; conduzindo (queda fixa + uma resistência dinâmica bem
 *      pequena) a partir daí — nunca no sentido contrário. A queda de
 *      tensão é editável POR INSTÂNCIA (duplo-clique no Diodo já colocado
 *      na grade); o valor aqui é só o de FÁBRICA. Editor de componentes:
 *      hoje já existe a ferramenta "Diodo" (ao lado do "Resistor") para
 *      montar isso via clique, sem precisar escrever o JSON à mão.
 *   5. Painel "Script" → aba "JSON": kind = "diodo" (só para identificar o
 *      tipo — não afeta a simulação, que já lê definition.diodes direto).
 *   6. "Baixar componente": gera este arquivo .js, no mesmo formato que o
 *      botão realmente produz (window.BUNDLED_COMPONENTS.push(...)).
 *
 * Colocado ao lado do "Resistor" na barra de componentes (ver index.html:
 * a linha deste arquivo vem logo depois de component-toolbar-rstor.js).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785800000000-diodo",
  "name": "Diodo",
  "width": 60,
  "height": 20,
  "kind": "diodo",
  "boxes": [],
  "lines": [
    { "id": "lead1", "x1": -30, "y1": 0, "x2": -8, "y2": 0, "color": "#e8a33d" },
    { "id": "base", "x1": -8, "y1": -8, "x2": -8, "y2": 8, "color": "#e8a33d" },
    { "id": "lado1", "x1": -8, "y1": -8, "x2": 8, "y2": 0, "color": "#e8a33d" },
    { "id": "lado2", "x1": -8, "y1": 8, "x2": 8, "y2": 0, "color": "#e8a33d" },
    { "id": "barra", "x1": 8, "y1": -8, "x2": 8, "y2": 8, "color": "#e8a33d" },
    { "id": "lead2", "x1": 8, "y1": 0, "x2": 30, "y2": 0, "color": "#e8a33d" }
  ],
  "terminals": [
    { "id": "t1", "x": -30, "y": 0, "role": "anodo" },
    { "id": "t2", "x": 30, "y": 0, "role": "catodo" }
  ],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "resistors": [],
  "diodes": [
    { "a": "t1", "b": "t2", "dropVoltage": 0.7 }
  ],
  "__sourceFile": "component-toolbar-diodo.js"
});
