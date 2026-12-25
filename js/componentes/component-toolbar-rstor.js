/**
 * component-toolbar-rstor.js
 *
 * (Nome encurtado para "rstor" — a máquina usada tem um limite de tamanho
 * de nome de arquivo, e "component-toolbar-resistor.js" passava dele.)
 *
 * Componente "Resistor" — só um resistor mesmo: dois terminais e o símbolo
 * clássico em zigue-zague entre eles. Montado com o que já existe no editor
 * "Criar componente" (retas + terminais, sem drawScript). Passo a passo
 * equivalente:
 *
 *   1. SEM retângulo: a área de seleção/arrasto ainda existe (60x20,
 *      centrada em (0,0) — ver componentBoxes/hitTestPlacedComponent em
 *      tools.js, que cai de volta em width/height quando "boxes" está
 *      vazio), só não tem contorno — o próprio zigue-zague já deixa claro o
 *      que é.
 *   2. Ferramenta "Terminal": t1 (-30,0) e t2 (30,0) — um em cada ponta.
 *   3. Ferramenta "Reta" (8 retas, cor âmbar): dois fios "de chumbo" (t1 até
 *      o início do zigue-zague, e o fim do zigue-zague até t2) e o
 *      zigue-zague clássico em si (6 dentes) entre eles.
 *   4. Ferramenta "Resistor" (ver ResistorPiece no editor de componentes):
 *      liga t1 a t2 SEM fundir os dois na mesma rede elétrica (diferente de
 *      um Contato) — vira uma entrada em definition.resistors ({a, b, ohms}).
 *      O motor de simulação (computeCircuitNets/solveResistiveNetwork,
 *      tools.js) usa esse valor de verdade, numa análise nodal (lei de Ohm):
 *      divisor de tensão de verdade quando há um caminho fechado, corrente
 *      calculada (I = V/R), e também serve de pull-up/pull-down (uma
 *      entrada "flutuando", sem nenhuma fonte alcançando-a, herda a tensão
 *      do outro lado quando não há corrente nenhuma passando). A
 *      resistência em ohms é editável POR INSTÂNCIA (duplo-clique no
 *      Resistor já colocado na grade — cada um pode ter o seu próprio valor,
 *      sem afetar os demais); o valor aqui no arquivo é só o de FÁBRICA.
 *   5. Painel "Script" → aba "JSON": kind = "resistor" (só para o duplo-clique
 *      na grade saber mostrar os campos "Resistência (ohms)"/"Corrente
 *      calculada").
 *   6. "Baixar componente": gera este arquivo .js, no mesmo formato que o
 *      botão realmente produz (window.BUNDLED_COMPONENTS.push(...)).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785600000000-resistor",
  "name": "Resistor",
  "width": 60,
  "height": 20,
  "kind": "resistor",
  "boxes": [],
  "lines": [
    { "id": "lead1", "x1": -30, "y1": 0, "x2": -15, "y2": 0, "color": "#e8a33d" },
    { "id": "zz1", "x1": -15, "y1": 0, "x2": -10, "y2": -6, "color": "#e8a33d" },
    { "id": "zz2", "x1": -10, "y1": -6, "x2": -5, "y2": 6, "color": "#e8a33d" },
    { "id": "zz3", "x1": -5, "y1": 6, "x2": 0, "y2": -6, "color": "#e8a33d" },
    { "id": "zz4", "x1": 0, "y1": -6, "x2": 5, "y2": 6, "color": "#e8a33d" },
    { "id": "zz5", "x1": 5, "y1": 6, "x2": 10, "y2": -6, "color": "#e8a33d" },
    { "id": "zz6", "x1": 10, "y1": -6, "x2": 15, "y2": 0, "color": "#e8a33d" },
    { "id": "lead2", "x1": 15, "y1": 0, "x2": 30, "y2": 0, "color": "#e8a33d" }
  ],
  "terminals": [
    { "id": "t1", "x": -30, "y": 0 },
    { "id": "t2", "x": 30, "y": 0 }
  ],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "resistors": [
    { "a": "t1", "b": "t2", "ohms": 10000 }
  ],
  "__sourceFile": "component-toolbar-rstor.js"
});
