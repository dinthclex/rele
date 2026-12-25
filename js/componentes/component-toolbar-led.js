/**
 * component-toolbar-led.js
 *
 * Componente "LED" — 2 terminais COM POLARIDADE de verdade: "anode"
 * (positivo) e "cathode" (negativo). Escrito inteiramente à mão
 * (drawScript customizado), sem passar pelo editor de componentes.
 *
 *   - kind: "led" — o motor de simulação (CircuitSimulator, em tools.js)
 *     só acende o LED quando a tensão do anodo é MAIOR que a do catodo em
 *     pelo menos a tensão de trabalho (definition.workingVoltage) — ao
 *     contrário da Lâmpada (kind "lamp", que usa Math.abs e acende nos dois
 *     sentidos), o LED NÃO usa valor absoluto: ligado ao contrário, a
 *     diferença fica negativa e nunca bate o limiar, então ele simplesmente
 *     não acende — é assim que a polaridade é simulada aqui.
 *   - "diodes" (anode-cathode, dropVoltage = a mesma tensão de trabalho):
 *     modela o LED como um Diodo de verdade (mesmo motor do componente
 *     "Diodo" — ver solveResistiveNetwork/tools.js), não como um resistor
 *     linear fixo. Isso é o que faz o LED acender direito mesmo com um
 *     RESISTOR em série (uso comum, pra limitar a corrente): um diodo em
 *     condução mantém a queda de tensão praticamente FIXA (perto do
 *     dropVoltage) não importa o resistor em série — só a CORRENTE muda —
 *     enquanto um resistor simples formaria um divisor de tensão com
 *     qualquer resistor externo, derrubando a diferença anodo-catodo pra
 *     bem abaixo do limiar de aceso. (Tentativa anterior, com um resistor
 *     fixo de 40 ohms em vez de um diodo — só pra evitar curto-circuito
 *     quando ligado direto, sem resistor externo — tinha exatamente esse
 *     problema.) Editar "Tensão de trabalho" na caixa de informações desta
 *     instância atualiza os DOIS valores juntos (ver openComponentInstanceDialog,
 *     tools.js) — o limiar de "aceso" e o dropVoltage deste diodo interno
 *     sempre precisam ser iguais.
 *   - Tensão de trabalho editável por duplo-clique numa instância já
 *     colocada na grade (ver openComponentInstanceDialog, tools.js) — vale
 *     para todo LED desse mesmo modelo, igual ao Vcc/Lâmpada. 2V por
 *     padrão (queda de tensão típica de um LED vermelho).
 *   - Desenho: cúpula em formato de "D" (arco em cima, lado reto embaixo do
 *     catodo — convenção de um LED de verdade), duas pernas (a do catodo é
 *     mais curta, outra convenção real), e um brilho pulsante quando aceso.
 *     Os rótulos "+"/"−" ao lado de cada perna deixam a polaridade clara
 *     mesmo sem testar o circuito.
 *
 * Para usar: salve este arquivo na mesma pasta do index.html e adicione,
 * em index.html (antes de main.js), a linha:
 *   <script src="component-toolbar-led.js"></script>
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  id: 'component-1785500000001-led',
  name: 'LED',
  width: 40,
  height: 70,
  kind: 'led',
  workingVoltage: 2,
  resistors: [],
  diodes: [
    { a: 'anode', b: 'cathode', dropVoltage: 2 },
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
    { id: 't1', x: -9, y: 28, role: 'anode' },
    { id: 't2', x: 9, y: 24, role: 'cathode' },
  ],
  drawScript: `
    // LED (diodo emissor de luz) — tem polaridade de verdade: só acende no
    // sentido correto (anodo mais positivo que catodo, ver kind "led" em
    // tools.js). Cúpula em "D" (lado reto do catodo), perna do catodo mais
    // curta (convenção real de um LED de verdade), e um brilho pulsante
    // (gradiente radial) quando aceso, usando o relógio real (Date.now()).
    var on = !!(opts.state && opts.state.on);
    var bodyColor = on ? '#ff5252' : '#5a2020';

    // pernas (anodo mais longa que catodo, do mesmo jeito que um LED real)
    ctx.strokeStyle = '#aaa';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-9, 28); ctx.lineTo(-9, 6);
    ctx.moveTo(9, 24); ctx.lineTo(9, 10);
    ctx.stroke();

    // brilho (só enquanto aceso) — pulsa sozinho com o tempo real
    if (on) {
      var pulse = 1 + 0.1 * Math.sin(Date.now() / 200);
      var glowR = 24 * pulse;
      var glow = ctx.createRadialGradient(0, -6, 2, 0, -6, glowR);
      glow.addColorStop(0, 'rgba(255, 82, 82, 0.75)');
      glow.addColorStop(1, 'rgba(255, 82, 82, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -6, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    // cúpula em "D": arco por cima, reto embaixo (lado do catodo)
    ctx.beginPath();
    ctx.moveTo(-10, -6);
    ctx.arc(0, -6, 10, Math.PI, Math.PI * 2, false);
    ctx.lineTo(10, 10);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fillStyle = bodyColor;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.stroke();

    // terminais
    var pins = [[-9, 28], [9, 24]];
    pins.forEach(function (p) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], 4, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1e1e';
      ctx.fill();
      ctx.strokeStyle = '#4caf50';
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // rótulos de polaridade, perto de cada perna
    ctx.fillStyle = '#ccc';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('+', -9, 40);
    ctx.fillText('−', 9, 36);
  `,
  __sourceFile: 'component-toolbar-led.js',
});
