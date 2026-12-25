/**
 * component-toolbar-rele-reconstruido.js
 * Componente "Relé (reconstruído)" — montado inteiramente com peças do
 * editor de componentes (sem "kind" hardcoded, sem drawScript custom): a
 * ligação comum-NA/comum-NF vem de "logicRules" (condição na tensão da
 * bobina), e a haste animada vem de quadros-chave: só DUAS animações,
 * "energized" ("Energizado") e "nf" ("Repouso"), escolhidas pela mesma
 * condição. "energized" bate com QUALQUER uma das duas polaridades da
 * bobina (coilA=0/coilB=12 OU coilA=12/coilB=0 — a haste se move igual nos
 * dois casos, só a polaridade muda) — usa um "when" em formato OU-de-E (ver
 * matchesConditions, tools.js), então não precisa de uma animação por
 * polaridade como antes (eram 3 animações: "na1"/"na2"/"nf").
 *
 * Tem DOIS Temporizadores (ver "timers"/"nodes"/"contacts" — TimerPiece em
 * component-editor.js), cada um ligando (por Contato) o terminal "common" a
 * um dos outros dois:
 *   - tm1 (nós n1/n2): common <-> na — tempo que o contato comum-NA demora
 *     para ligar depois que a bobina energiza.
 *   - tm2 (nós n3/n4): common <-> nf — tempo que o contato comum-NF demora
 *     para ligar depois que a bobina desenergiza.
 * Cada par só liga de verdade "activationMs" (do temporizador DELE) depois de
 * ser desejado pelas logicRules — com uma quebra momentânea da ligação
 * anterior no meio do caminho (break-before-make), igual a um relé de
 * verdade: nunca toca comum-NA e comum-NF ao mesmo tempo (ver
 * applyTimedConnections em tools.js — mecanismo genérico, não específico
 * deste componente, então funciona para qualquer par de terminais com um
 * Temporizador entre eles). Uma vez feita, a ligação é uma rede elétrica
 * comum de verdade (union-find) — ou seja, sempre BIDIRECIONAL: tensão
 * aplicada em common aparece em na (ou nf), e vice-versa, sem nenhuma
 * distinção de sentido.
 *
 * Para usar: salve este arquivo na mesma pasta do index.html e adicione,
 * em index.html (antes de main.js), a linha:
 *   <script src="component-toolbar-rele-reconstruido.js"></script>
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785299999998-rele-reconstruido",
  "name": "Relé (reconstruído)",
  "width": 100,
  "height": 140,
  "boxes": [
    {
      "x": -50,
      "y": -70,
      "width": 100,
      "height": 140,
      "keyframes": {
        "energized": {
          "0": {
            "x": -50,
            "y": -70,
            "width": 100,
            "height": 140
          }
        }
      }
    }
  ],
  "lines": [
    {
      "id": "coil1",
      "x1": -25,
      "y1": 70,
      "x2": -25,
      "y2": 32,
      "color": "#4fc3f7"
    },
    {
      "id": "coil2",
      "x1": -25,
      "y1": 32,
      "x2": -15,
      "y2": 24,
      "color": "#4fc3f7"
    },
    {
      "id": "coil3",
      "x1": -15,
      "y1": 24,
      "x2": -5,
      "y2": 40,
      "color": "#4fc3f7"
    },
    {
      "id": "coil4",
      "x1": -5,
      "y1": 40,
      "x2": 5,
      "y2": 24,
      "color": "#4fc3f7"
    },
    {
      "id": "coil5",
      "x1": 5,
      "y1": 24,
      "x2": 15,
      "y2": 40,
      "color": "#4fc3f7"
    },
    {
      "id": "coil6",
      "x1": 15,
      "y1": 40,
      "x2": 25,
      "y2": 24,
      "color": "#4fc3f7"
    },
    {
      "id": "coil7",
      "x1": 25,
      "y1": 24,
      "x2": 25,
      "y2": 70,
      "color": "#4fc3f7"
    },
    {
      "id": "l2",
      "x1": -40,
      "y1": -70,
      "x2": -40,
      "y2": -40,
      "keyframes": {
        "energized": {
          "0": {
            "x1": -40,
            "y1": -70,
            "x2": -40,
            "y2": -40
          }
        }
      }
    },
    {
      "id": "l3",
      "x1": 0,
      "y1": -70,
      "x2": 0,
      "y2": -40,
      "keyframes": {
        "energized": {
          "0": {
            "x1": 0,
            "y1": -70,
            "x2": 0,
            "y2": -40
          },
          "5": {
            "x1": 40,
            "y1": -70,
            "x2": 40,
            "y2": -40
          }
        },
        "nf": {
          "0": {
            "x1": 40,
            "y1": -70,
            "x2": 40,
            "y2": -40
          },
          "5": {
            "x1": 0,
            "y1": -70,
            "x2": 0,
            "y2": -40
          }
        }
      }
    },
    {
      "id": "l4",
      "x1": -40,
      "y1": -40,
      "x2": 0,
      "y2": -40,
      "keyframes": {
        "energized": {
          "0": {
            "x1": -40,
            "y1": -40,
            "x2": 0,
            "y2": -40
          },
          "5": {
            "x1": -40,
            "y1": -40,
            "x2": 40,
            "y2": -40
          }
        },
        "nf": {
          "0": {
            "x1": -40,
            "y1": -40,
            "x2": 40,
            "y2": -40
          },
          "5": {
            "x1": -40,
            "y1": -40,
            "x2": 0,
            "y2": -40
          }
        }
      }
    }
  ],
  "ellipses": [],
  "animations": [
    {
      "id": "energized",
      "name": "Energizado",
      "startTime": 0,
      "endTime": 0.2,
      "frameCount": 6,
      "loop": false,
      "when": [
        [
          {
            "terminal": "coilA",
            "op": "==",
            "value": 0
          },
          {
            "terminal": "coilB",
            "op": "==",
            "value": 12
          }
        ],
        [
          {
            "terminal": "coilA",
            "op": "==",
            "value": 12
          },
          {
            "terminal": "coilB",
            "op": "==",
            "value": 0
          }
        ]
      ]
    },
    {
      "id": "nf",
      "name": "Repouso",
      "startTime": 0,
      "endTime": 0.2,
      "frameCount": 6,
      "loop": false
    }
  ],
  "terminals": [
    {
      "id": "t1",
      "x": -40,
      "y": -70,
      "role": "common"
    },
    {
      "id": "t2",
      "x": 0,
      "y": -70,
      "role": "nf"
    },
    {
      "id": "t3",
      "x": 40,
      "y": -70,
      "role": "na"
    },
    {
      "id": "t4",
      "x": -25,
      "y": 70,
      "role": "coilA"
    },
    {
      "id": "t5",
      "x": 25,
      "y": 70,
      "role": "coilB"
    }
  ],
  "nodes": [
    { "id": "n1", "x": 6, "y": -50 },
    { "id": "n2", "x": 34, "y": -50 },
    { "id": "n3", "x": -34, "y": -50 },
    { "id": "n4", "x": -6, "y": -50 }
  ],
  "timers": [
    { "id": "tm1", "x": 20, "y": -50, "activationMs": 150, "nodeAId": "n1", "nodeBId": "n2" },
    { "id": "tm2", "x": -20, "y": -50, "activationMs": 150, "nodeAId": "n3", "nodeBId": "n4" }
  ],
  "contacts": [
    { "id": "c1", "from": "n1", "to": "t1" },
    { "id": "c2", "from": "n2", "to": "t3" },
    { "id": "c3", "from": "n3", "to": "t1" },
    { "id": "c4", "from": "n4", "to": "t2" }
  ],
  "sources": [],
  "workingVoltage": 12,
  "resistors": [
    {
      "a": "coilA",
      "b": "coilB",
      "ohms": 350
    }
  ],
  "logicRules": [
    {
      "when": [
        {
          "terminal": "coilA",
          "op": "==",
          "value": 0
        },
        {
          "terminal": "coilB",
          "op": "==",
          "value": 12
        }
      ],
      "connect": [
        [
          "common",
          "na"
        ]
      ]
    },
    {
      "when": [
        {
          "terminal": "coilA",
          "op": "==",
          "value": 12
        },
        {
          "terminal": "coilB",
          "op": "==",
          "value": 0
        }
      ],
      "connect": [
        [
          "common",
          "na"
        ]
      ]
    },
    {
      "when": [],
      "connect": [
        [
          "common",
          "nf"
        ]
      ]
    }
  ],
  "__sourceFile": "component-toolbar-rele-reconstruido.js"
});
