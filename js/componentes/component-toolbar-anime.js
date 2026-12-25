/**
 * component-toolbar-anime.js
 *
 * Componente "anime" — semelhante ao relé (bobina de duas pernas que, ao
 * energizar, liga o terminal "common" a "na" em vez de "nf"), mas montado
 * SÓ com o que já existe no editor "Criar componente" — sem nenhum
 * drawScript customizado (o relé original precisa de um, para desenhar a
 * bobina em zig-zag e a haste). Passo a passo equivalente ao que seria feito
 * clicando na interface:
 *
 *   1. Ferramenta "Retângulo" (elemento de DESENHO, não animado): a caixa
 *      externa, 100x140, centrada em (0,0) — só o contorno, como no relé.
 *   2. Ferramenta "Retângulo" de novo: um segundo quadrado, pequeno (20x20),
 *      este SIM animado — é o "indicador" que desliza de baixo do terminal
 *      "nf" para baixo do terminal "na" quando a bobina energiza (no relé
 *      isso é a haste, desenhada à mão; aqui é só um retângulo do editor).
 *   3. Ferramenta "Terminal": 5 terminais, com "papel" (role) pelo diálogo
 *      de duplo-clique — mesmas posições do relé: common/nf/na (linha de
 *      cima) e coilA/coilB (embaixo, a "bobina").
 *   4. Painel "Script" → aba "JSON": resistors (350 ohms entre coilA/coilB,
 *      igual à bobina do relé, para o circuito abrir/fechar de verdade).
 *      SEM "kind"/"workingVoltage"/"activationMs" — esses campos só valem
 *      para "kind": "relay" (o mecanismo especial embutido da haste do
 *      relé); "anime" não usa isso, só os mecanismos genéricos abaixo.
 *   5. Painel "Lógica" → aba "Regras": as mesmas 3 regras do relé (liga
 *      "common" a "na" com qualquer polaridade da bobina energizada, senão
 *      a "nf").
 *   6. Elementos de desenho → estrutura de animação: DUAS animações amarradas
 *      a condições (igual a uma "regra"), igual às da Lógica:
 *        - "Energizada" (quando coilA=0V e coilB=12V) e "Energizada
 *          (invertida)" (quando coilA=12V e coilB=0V) — cada uma desliza o
 *          quadrado pequeno de baixo do "nf" (quadro 0) para baixo do "na"
 *          (último quadro).
 *        - "Repouso" (sem condição — "when" vazio, serve de padrão/senão,
 *          por isso vem por ÚLTIMO na lista) — sem quadros-chave próprios;
 *          o quadrado fica parado na forma "de repouso" dele mesmo (que já
 *          é a posição de baixo do "nf" — a mesma do quadro 0 das outras
 *          duas, pra não "pular" ao trocar de animação).
 *   7. "Baixar componente": gera este arquivo .js, no mesmo formato que o
 *      botão realmente produz (window.BUNDLED_COMPONENTS.push(...)).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785199999999-anime",
  "name": "anime",
  "width": 100,
  "height": 140,
  "resistors": [
    { "a": "coilA", "b": "coilB", "ohms": 350 }
  ],
  "logicRules": [
    { "when": [{ "terminal": "coilA", "op": "==", "value": 0 }, { "terminal": "coilB", "op": "==", "value": 12 }], "connect": [["common", "na"]] },
    { "when": [{ "terminal": "coilA", "op": "==", "value": 12 }, { "terminal": "coilB", "op": "==", "value": 0 }], "connect": [["common", "na"]] },
    { "when": [], "connect": [["common", "nf"]] }
  ],
  "boxes": [
    { "x": -50, "y": -70, "width": 100, "height": 140 },
    {
      "x": -10, "y": -50, "width": 20, "height": 20,
      "keyframes": {
        "energized": { "0": { "x": -10, "y": -50, "width": 20, "height": 20 }, "7": { "x": 30, "y": -50, "width": 20, "height": 20 } },
        "energizedInv": { "0": { "x": -10, "y": -50, "width": 20, "height": 20 }, "7": { "x": 30, "y": -50, "width": 20, "height": 20 } }
      }
    }
  ],
  "animations": [
    { "id": "energized", "name": "Energizada", "startTime": 0, "endTime": 0.3, "frameCount": 8, "loop": false,
      "when": [{ "terminal": "coilA", "op": "==", "value": 0 }, { "terminal": "coilB", "op": "==", "value": 12 }] },
    { "id": "energizedInv", "name": "Energizada (invertida)", "startTime": 0, "endTime": 0.3, "frameCount": 8, "loop": false,
      "when": [{ "terminal": "coilA", "op": "==", "value": 12 }, { "terminal": "coilB", "op": "==", "value": 0 }] },
    { "id": "rest", "name": "Repouso", "startTime": 0, "endTime": 0.3, "frameCount": 8, "loop": false, "when": [] }
  ],
  "terminals": [
    { "id": "t1", "x": -40, "y": -70, "role": "common" },
    { "id": "t2", "x": 0, "y": -70, "role": "nf" },
    { "id": "t3", "x": 40, "y": -70, "role": "na" },
    { "id": "t4", "x": -25, "y": 70, "role": "coilA" },
    { "id": "t5", "x": 25, "y": 70, "role": "coilB" }
  ],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "__sourceFile": "component-toolbar-anime.js"
});
