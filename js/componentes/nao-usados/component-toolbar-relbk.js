/**
 * BACKUP temporário do relé original, feito antes de tentar reconstruir o
 * componente inteiramente pelo editor ("Criar componente"). Cópia fiel de
 * component-toolbar-rele.js no momento do backup — se a reconstrução falhar
 * ou sair diferente, é só voltar a usar este arquivo no lugar do outro.
 *
 * Renomeado de component-toolbar-rele.backup.js pra caber no limite de
 * tamanho de nome de arquivo deste projeto (nada maior que
 * "component-toolbar-releR.js", 26 caracteres — nomes maiores estavam dando
 * problema de carregamento na máquina do usuário).
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785008756534-kbwcl",
  "name": "Relé",
  "width": 100,
  "height": 140,
  "kind": "relay",
  "workingVoltage": 12,
  "resistors": [
    { "a": "coilA", "b": "coilB", "ohms": 350 }
  ],
  "logicRules": [
    { "when": [{ "terminal": "coilA", "op": "==", "value": 0 }, { "terminal": "coilB", "op": "==", "value": 12 }], "connect": [["common", "na"]] },
    { "when": [{ "terminal": "coilA", "op": "==", "value": 12 }, { "terminal": "coilB", "op": "==", "value": 0 }], "connect": [["common", "na"]] },
    { "when": [], "connect": [["common", "nf"]] }
  ],
  "boxes": [
    { "x": -50, "y": -70, "width": 100, "height": 140 }
  ],
  "terminals": [
    { "id": "t1", "x": -40, "y": -70, "role": "common" },
    { "id": "t2", "x": 0, "y": -70, "role": "nf" },
    { "id": "t3", "x": 40, "y": -70, "role": "na" },
    { "id": "t4", "x": -25, "y": 70, "role": "coilA" },
    { "id": "t5", "x": 25, "y": 70, "role": "coilB" }
  ],
  "contacts": [],
  "sources": [],
  "drawScript": "ctx.strokeStyle = '#fff5e0';\nctx.lineWidth = 1.5;\nctx.strokeRect(-50, -70, 100, 140);\n\nvar common = { x: -40, y: -70 };\nvar nf = { x: 0, y: -70 };\nvar na = { x: 40, y: -70 };\nvar coilA = { x: -25, y: 70 };\nvar coilB = { x: 25, y: 70 };\n\n// símbolo da bobina\nctx.strokeStyle = '#4fc3f7';\nctx.lineWidth = 1.5;\nctx.beginPath();\nctx.moveTo(coilA.x, coilA.y);\nctx.lineTo(coilA.x, 32);\nfor (var i = 0; i < 5; i++) {\n  ctx.lineTo(coilA.x + (i + 1) * 10, i % 2 === 0 ? 24 : 40);\n}\nctx.lineTo(coilB.x, coilB.y);\nctx.stroke();\n\nvar energized = !!(opts.state && opts.state.energized);\nvar progress = (opts.state && opts.state.armProgress) || 0; // 0 = encostado no NF, 1 = encostado no NA\n\n// haste: sai do comum, desce um pouco e varre de NF até NA conforme o progresso\nvar armY = -30;\nvar armX = nf.x + (na.x - nf.x) * progress;\nctx.strokeStyle = energized ? '#8bc34a' : '#ccc';\nctx.lineWidth = 2;\nctx.beginPath();\nctx.moveTo(common.x, common.y);\nctx.lineTo(common.x, armY);\nctx.lineTo(armX, armY);\nctx.lineTo(armX, nf.y + 4);\nctx.stroke();\n\n// terminais\nvar pins = [\n  { p: common, color: '#4caf50' },\n  { p: nf, color: '#4caf50' },\n  { p: na, color: '#4caf50' },\n  { p: coilA, color: '#4fc3f7' },\n  { p: coilB, color: '#4fc3f7' }\n];\npins.forEach(function (item) {\n  ctx.beginPath();\n  ctx.arc(item.p.x, item.p.y, 5, 0, Math.PI * 2);\n  ctx.fillStyle = '#1e1e1e';\n  ctx.fill();\n  ctx.strokeStyle = item.color;\n  ctx.lineWidth = 2;\n  ctx.stroke();\n});\n\n// rotulos pequenos NF/NA/C, só pra ajudar a identificar\nctx.fillStyle = '#888';\nctx.font = '9px sans-serif';\nctx.textAlign = 'center';\nctx.textBaseline = 'bottom';\nctx.fillText('C', common.x, common.y - 8);\nctx.fillText('NF', nf.x, nf.y - 8);\nctx.fillText('NA', na.x, na.y - 8);\n",
  "__sourceFile": "component-toolbar-rele.js"
});
