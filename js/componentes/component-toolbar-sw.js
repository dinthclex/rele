/**
 * component-toolbar-switch.js
 *
 * Componente "switch" — reconstrução da "Chave liga/desliga" original,
 * porém montada inteiramente com o que já existe no editor "Criar
 * componente" (terminal/retângulo/reta + os painéis JSON/Lógica/Animação),
 * SEM nenhum drawScript à mão (a chave original desenhava a haste e o texto
 * "LIGADA"/"DESLIGADA" num script customizado). Passo a passo equivalente:
 *
 *   1. Ferramenta "Retângulo": o contorno, 70x40, centrado em (0,0).
 *   2. Ferramenta "Terminal": t1 (-35,0)="a", t2 (35,0)="b" — mesmos papéis
 *      da chave original.
 *   3. Painel "Script" → aba "JSON": kind = "switch" (liga o clique-duplo
 *      de alternar aberta/fechada — ver HandTool.onDoubleClick, tools.js).
 *   4. Painel "Lógica" → aba "Regras": liga "a" a "b" só quando o estado
 *      "on" do componente é true — mesma regra da chave original.
 *   5. Ferramenta "Reta" (duas retas, a "haste"): uma verde (liga quando
 *      "on") e uma vermelha (mostra quando desligada), cada uma com
 *      quadros-chave em DUAS animações amarradas ao estado "on" (recurso
 *      novo: várias animações por condição, igual a uma regra de lógica).
 *      Cada reta tem uma COR PRÓPRIA (recurso novo, criado especialmente
 *      para isto: duplo-clique numa reta/retângulo/elipse agora abre um
 *      diálogo de cor — antes, só existia uma cor padrão compartilhada por
 *      todo o desenho). Quando uma reta não é a "vez" dela, ela encolhe até
 *      virar um pontinho de tamanho zero (as duas pontas na mesma posição),
 *      o que não desenha nada visível — assim as duas dividem o mesmo
 *      espaço sem precisar de um recurso de "esconder peça".
 *        - Reta verde: ponta fixa em (-25,0); a outra ponta vai de (-25,0)
 *          (encolhida/escondida) até (25,0) (haste "fechada", horizontal)
 *          conforme a animação "Ligada" toca.
 *        - Reta vermelha: ponta fixa em (-25,0); a outra ponta vai de
 *          (-25,0) (escondida) até (18,-16) (haste "aberta", inclinada)
 *          conforme a animação "Desligada" toca.
 *   6. "Baixar componente": gera este arquivo .js, no mesmo formato que o
 *      botão realmente produz (window.BUNDLED_COMPONENTS.push(...)).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785299999999-switch",
  "name": "switch",
  "width": 70,
  "height": 40,
  "kind": "switch",
  "logicRules": [
    { "when": [{ "state": "on", "op": "==", "value": true }], "connect": [["a", "b"]] },
    { "when": [], "connect": [] }
  ],
  "boxes": [
    { "x": -35, "y": -20, "width": 70, "height": 40 }
  ],
  "lines": [
    {
      "id": "l1",
      "x1": -25, "y1": 0, "x2": -25, "y2": 0,
      "color": "#8bc34a",
      "keyframes": {
        "on": { "0": { "x1": -25, "y1": 0, "x2": -25, "y2": 0 }, "5": { "x1": -25, "y1": 0, "x2": 25, "y2": 0 } },
        "off": { "0": { "x1": -25, "y1": 0, "x2": 25, "y2": 0 }, "5": { "x1": -25, "y1": 0, "x2": -25, "y2": 0 } }
      }
    },
    {
      "id": "l2",
      "x1": -25, "y1": 0, "x2": 18, "y2": -16,
      "color": "#e05252",
      "keyframes": {
        "on": { "0": { "x1": -25, "y1": 0, "x2": 18, "y2": -16 }, "5": { "x1": -25, "y1": 0, "x2": -25, "y2": 0 } },
        "off": { "0": { "x1": -25, "y1": 0, "x2": -25, "y2": 0 }, "5": { "x1": -25, "y1": 0, "x2": 18, "y2": -16 } }
      }
    }
  ],
  "animations": [
    { "id": "on", "name": "Ligada", "startTime": 0, "endTime": 0.2, "frameCount": 6, "loop": false,
      "when": [{ "state": "on", "op": "==", "value": true }] },
    { "id": "off", "name": "Desligada", "startTime": 0, "endTime": 0.2, "frameCount": 6, "loop": false, "when": [] }
  ],
  "terminals": [
    { "id": "t1", "x": -35, "y": 0, "role": "a" },
    { "id": "t2", "x": 35, "y": 0, "role": "b" }
  ],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "__sourceFile": "component-toolbar-switch.js"
});
