/**
 * component-toolbar-lamp.js
 *
 * Componente "Lâmpada" — 2 terminais ("a"/"b", sem polaridade — liga dos
 * dois jeitos), desta vez escrito INTEIRAMENTE À MÃO (drawScript
 * customizado), sem passar pelas peças do editor "Criar componente". A
 * versão anterior usava duas elipses animadas por quadro-chave para simular
 * o bulbo acendendo; esta desenha o bulbo, a rosca e o filamento
 * diretamente em código, com um brilho (gradiente radial) que pulsa
 * sozinho com o tempo real (Date.now()), sem precisar de quadros-chave nem
 * de animações declaradas.
 *
 *   - kind: "lamp" — o motor de simulação (CircuitSimulator, em tools.js)
 *     calcula sozinho se ela deve acender, comparando a diferença de tensão
 *     entre "a" e "b" com a tensão de trabalho (definition.workingVoltage) —
 *     mesmo limiar usado pela bobina do relé. O resultado vai para
 *     logicState.on, e o drawScript abaixo lê isso em opts.state.on.
 *   - "resistors" (a-b): evita que os dois terminais fiquem curto-
 *     circuitados entre si — sem isso, o motor forçaria sempre a mesma
 *     tensão nos dois lados, impedindo medir uma diferença de verdade.
 *   - Tensão de trabalho editável por duplo-clique numa lâmpada já colocada
 *     na grade (ver openComponentInstanceDialog, tools.js) — vale para toda
 *     lâmpada desse mesmo modelo, não só a instância clicada (igual ao Vcc).
 *
 * Para usar: salve este arquivo na mesma pasta do index.html e adicione,
 * em index.html (antes de main.js), a linha:
 *   <script src="component-toolbar-lamp.js"></script>
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  id: 'component-1785299999997-lamp',
  name: 'Lâmpada',
  width: 50,
  height: 90,
  kind: 'lamp',
  workingVoltage: 12,
  resistors: [
    { a: 'a', b: 'b', ohms: 60 },
  ],
  boxes: [],
  lines: [],
  ellipses: [],
  texts: [],
  nodes: [],
  contacts: [],
  sources: [],
  timers: [],
  terminals: [
    { id: 't1', x: -6, y: 32, role: 'a' },
    { id: 't2', x: 6, y: 32, role: 'b' },
  ],
  drawScript: `
    // Lâmpada incandescente, desenhada à mão: rosca (base metálica),
    // bulbo de vidro e filamento em zigue-zague — acesa ou apagada conforme
    // opts.state.on (calculado pelo motor de simulação, ver kind "lamp" em
    // tools.js). O brilho (gradiente radial atrás do bulbo) pulsa devagar
    // usando o relógio real (Date.now()), sem precisar de nenhum quadro-
    // chave nem animação declarada.
    var on = !!(opts.state && opts.state.on);

    // rosca (base metálica, entre as pernas e o bulbo)
    ctx.strokeStyle = '#999';
    ctx.fillStyle = '#555';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-9, 14, 18, 16);
    ctx.strokeRect(-9, 14, 18, 16);
    for (var i = 0; i < 4; i++) {
      var yy = 16 + i * 4;
      ctx.beginPath();
      ctx.moveTo(-9, yy);
      ctx.lineTo(9, yy - 2);
      ctx.stroke();
    }

    // brilho (só enquanto acesa) — pulsa sozinho com o tempo real
    if (on) {
      var pulse = 1 + 0.08 * Math.sin(Date.now() / 260);
      var glowR = 30 * pulse;
      var glow = ctx.createRadialGradient(0, -18, 2, 0, -18, glowR);
      glow.addColorStop(0, 'rgba(255, 230, 130, 0.85)');
      glow.addColorStop(1, 'rgba(255, 230, 130, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -18, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    // bulbo de vidro
    ctx.beginPath();
    ctx.arc(0, -18, 20, 0, Math.PI * 2);
    ctx.fillStyle = on ? 'rgba(255, 245, 200, 0.14)' : 'rgba(255, 255, 255, 0.04)';
    ctx.fill();
    ctx.strokeStyle = '#bbb';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // filamento (zigue-zague dentro do bulbo)
    ctx.strokeStyle = on ? '#ffec8b' : '#888';
    ctx.lineWidth = on ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(-7, -6);
    ctx.lineTo(-7, -18);
    ctx.lineTo(-2, -26);
    ctx.lineTo(2, -12);
    ctx.lineTo(7, -26);
    ctx.lineTo(7, -6);
    ctx.stroke();

    // terminais
    var pins = [[-6, 32], [6, 32]];
    pins.forEach(function (p) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], 4, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1e1e';
      ctx.fill();
      ctx.strokeStyle = '#4caf50';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  `,
  __sourceFile: 'component-toolbar-lamp.js',
});
