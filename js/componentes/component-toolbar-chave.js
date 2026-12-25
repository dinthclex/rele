/**
 * component-toolbar-chave.js
 * Componente "Chave liga/desliga" — dois terminais, chave ideal (sem
 * resistência): quando "ligada", os dois terminais ficam eletricamente
 * conectados; quando "desligada", não há ligação nenhuma entre eles.
 *
 * kind: "switch" diz ao motor de simulação (ver CircuitSimulator, em
 * tools.js) que este componente tem um estado próprio (instance.logicState.on)
 * alternado por clique enquanto o botão "Ativar animação" está ligado. A
 * ligação em si (t1-t2) é decidida por "logicRules", com uma condição de
 * ESTADO (não de tensão): "on" == true — a mesma regra pode ser vista/editada
 * pelo painel "Lógica" do editor de componentes.
 *
 * Para usar: salve este arquivo na mesma pasta do index.html e adicione,
 * em index.html (antes de main.js), a linha:
 *   <script src="component-toolbar-chave.js"></script>
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-chave-default",
  "name": "Chave liga/desliga",
  "width": 70,
  "height": 40,
  "kind": "switch",
  "logicRules": [
    { "when": [{ "state": "on", "op": "==", "value": true }], "connect": [["t1", "t2"]] },
    { "when": [], "connect": [] }
  ],
  "boxes": [
    { "x": -35, "y": -20, "width": 70, "height": 40 }
  ],
  "terminals": [
    { "id": "t1", "x": -35, "y": 0, "role": "a" },
    { "id": "t2", "x": 35, "y": 0, "role": "b" }
  ],
  "contacts": [],
  "sources": [],
  "drawScript": "var on = !!(opts.state && opts.state.on);\n\nctx.strokeStyle = '#fff5e0';\nctx.lineWidth = 1.5;\nctx.strokeRect(-35, -20, 70, 40);\n\n// haste da chave: horizontal (fechada/ligando) ou inclinada (aberta/desligada)\nctx.strokeStyle = on ? '#8bc34a' : '#e05252';\nctx.lineWidth = 2.5;\nctx.beginPath();\nctx.moveTo(-25, 0);\nif (on) {\n  ctx.lineTo(25, 0);\n} else {\n  ctx.lineTo(18, -16);\n}\nctx.stroke();\n\n// rotulo do estado\nctx.fillStyle = on ? '#8bc34a' : '#e05252';\nctx.font = '10px sans-serif';\nctx.textAlign = 'center';\nctx.textBaseline = 'top';\nctx.fillText(on ? 'LIGADA' : 'DESLIGADA', 0, 6);\n\n// terminais\n[[-35, 0], [35, 0]].forEach(function (p) {\n  ctx.beginPath();\n  ctx.arc(p[0], p[1], 5, 0, Math.PI * 2);\n  ctx.fillStyle = '#1e1e1e';\n  ctx.fill();\n  ctx.strokeStyle = '#4caf50';\n  ctx.lineWidth = 2;\n  ctx.stroke();\n});\n",
  "__sourceFile": "component-toolbar-chave.js"
});
