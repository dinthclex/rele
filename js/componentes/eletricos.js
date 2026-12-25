/**
 * eletricos.js — v0.195
 *
 * Mais componentes elétricos para o catálogo (botão "Componentes"):
 *   - Motor, Motor com came (oscilador), Motor com tambor (8 passos e 12 cames);
 *   - LED de painel (12 V, com resistor embutido) e Display de 7 segmentos;
 *   - Chave hexadecimal (digita 4 bits de uma vez) e Visor hexadecimal;
 *   - Jumper (20, 40, 80 e 160): liga dois pontos passando por cima do resto;
 *   - Capacitor, Indutor, Gerador de onda quadrada, Fonte CA (senoide);
 *   - Botão de toque.
 *
 * O comportamento elétrico está em motor-simulacao.js; aqui só há dados e
 * desenho. Campos novos que o motor entende:
 *   kind "motor" / "cam-motor": terminais de papel motorA (+) e motorB (−). A
 *     velocidade é turnsPerSecond na tensão de trabalho, proporcional à tensão;
 *     a polaridade dá o sentido; inertiaSeconds é o tempo que leva para ganhar ou
 *     perder velocidade. "cams": [{ a, b, from, to }] — o contato a–b fica
 *     fechado enquanto o eixo está entre from e to (frações de volta).
 *   diodes[i].ohms: resistor em série já dentro do componente.
 *   capacitors: [{ a, b, farads }], inductors: [{ a, b, henrys }].
 *   sources[i].wave: 'quadrada' | 'seno' | 'triangular', com freq (Hz).
 *   momentaryMs (kind "switch"): solta sozinha depois desse tempo.
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];

(function () {
  const novo = (d) => window.BUNDLED_COMPONENTS.push({
    boxes: [], lines: [], ellipses: [], texts: [], nodes: [], contacts: [], sources: [], timers: [], hideRoles: true, ...d, __sourceFile: 'eletricos.js',
  });

  // Bolinha de cada terminal, igual à dos outros componentes.
  const PINOS = `
    (definition.terminals || []).forEach(function (t) {
      ctx.beginPath(); ctx.arc(t.x, t.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#1e1e1e'; ctx.fill();
      ctx.strokeStyle = '#4caf50'; ctx.lineWidth = 2; ctx.stroke();
    });
  `;
  // Corpo de motor em (mx, my): carcaça, rotor que gira com o ângulo e a letra M.
  const MOTOR = (mx, my, r) => `
    var ang = ((opts.state && opts.state.angle) || 0) * Math.PI * 2;
    var girando = !!(opts.state && opts.state.speed);
    ctx.lineWidth = 2; ctx.strokeStyle = girando ? '#ffca28' : '#90a4ae'; ctx.fillStyle = '#263238';
    ctx.beginPath(); ctx.arc(${mx}, ${my}, ${r}, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.translate(${mx}, ${my}); ctx.rotate(ang);
    ctx.strokeStyle = '#78909c'; ctx.lineWidth = 3;
    for (var k = 0; k < 3; k++) { ctx.rotate(Math.PI * 2 / 3); ctx.beginPath(); ctx.moveTo(0, -${Math.round(r * 0.45)}); ctx.lineTo(0, -${Math.round(r * 0.82)}); ctx.stroke(); }
    ctx.restore();
    ctx.fillStyle = '#eceff1'; ctx.font = 'bold ${Math.round(r * 0.7)}px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('M', ${mx}, ${my} + 1);
  `;

  // ---- Motores ----
  novo({
    id: 'component-1795000000001-motor', name: 'Motor', width: 80, height: 60, kind: 'motor', workingVoltage: 12, turnsPerSecond: 1,
    terminals: [{ id: 't1', x: -40, y: 0, role: 'motorA' }, { id: 't2', x: 40, y: 0, role: 'motorB' }],
    resistors: [{ a: 't1', b: 't2', ohms: 60 }],
    drawScript: `
      ctx.strokeStyle = '#e8a33d'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-40, 0); ctx.lineTo(-24, 0); ctx.moveTo(24, 0); ctx.lineTo(40, 0); ctx.stroke();
      ${MOTOR(0, 0, 24)}
      ctx.fillStyle = '#ef5350'; ctx.font = 'bold 11px sans-serif'; ctx.fillText('+', -34, -10);
      ${PINOS}`,
  });

  novo({
    id: 'component-1795000000002-motor-came', name: 'Motor com came (oscilador)', width: 140, height: 100, kind: 'cam-motor', workingVoltage: 12, turnsPerSecond: 1,
    terminals: [ // como no relé: contatos em cima; alimentação e comum embaixo
      { id: 't1', x: -52, y: 50, role: 'motorA' }, { id: 't2', x: -20, y: 50, role: 'motorB' },
      { id: 't3', x: 45, y: 50, role: 'common' }, { id: 't4', x: 63, y: -50, role: 'na' }, { id: 't5', x: 27, y: -50, role: 'nf' },
    ],
    resistors: [{ a: 't1', b: 't2', ohms: 60 }],
    cams: [{ a: 't3', b: 't4', from: 0, to: 0.49 }, { a: 't3', b: 't5', from: 0.5, to: 0.99 }],
    drawScript: `
      ctx.strokeStyle = '#e8a33d'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-52, 50); ctx.lineTo(-45, 20); ctx.moveTo(-20, 50); ctx.lineTo(-27, 20); ctx.moveTo(45, 50); ctx.lineTo(45, 34); ctx.moveTo(63, -50); ctx.lineTo(63, -26); ctx.moveTo(27, -50); ctx.lineTo(27, -26); ctx.stroke();
      ${MOTOR(-36, 0, 24)}
      // came: um disco com meia volta mais alta, no mesmo eixo do motor
      ctx.save(); ctx.translate(12, 6); ctx.rotate(ang);
      ctx.fillStyle = '#546e7a'; ctx.strokeStyle = '#cfd8dc'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 17, Math.PI, Math.PI * 2); ctx.arc(0, 0, 10, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      // contato: encosta no NA na primeira meia volta e no NF na segunda
      var a = (opts.state && opts.state.angle) || 0; var alvo = a < 0.49 ? 61 : (a >= 0.5 && a < 0.99 ? 29 : 45);
      ctx.strokeStyle = '#e53935'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(45, 34); ctx.lineTo(alvo, -24); ctx.stroke();
      ctx.fillStyle = '#b0bec5'; ctx.font = '9px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('NF', 14, -38); ctx.fillText('NA', 50, -38);
      ctx.fillStyle = '#ef5350'; ctx.font = 'bold 11px sans-serif'; ctx.fillText('+', -62, 40);
      ${PINOS}`,
  });

  /**
   * Tambor: um motorredutor (para quase na hora: inertiaSeconds pequeno) girando
   * um cilindro com uma trilha (came) por saída. "cames": [de, ate] de cada
   * saída. A trilha extra "P" (posição de parada) só abre no repouso: ligada ao
   * próprio motor, faz ele sempre terminar a volta que começou, como nos
   * programadores de máquina de lavar.
   */
  const tambor = (id, nome, cames, rotulos, voltas, parada) => {
    const todas = [...cames, parada]; const rot = [...rotulos, 'P'];
    const L = 100 + todas.length * 20; const mx = -L / 2 + 40; const xs = -L / 2 + 90; const xc = xs + (todas.length - 1) * 10;
    novo({
      id, name: nome, width: L, height: 120, kind: 'cam-motor', workingVoltage: 12, turnsPerSecond: voltas, inertiaSeconds: 0.02, hideVoltages: true,
      terminals: [
        { id: 'm1', x: mx - 20, y: 60, role: 'motorA' }, { id: 'm2', x: mx + 20, y: 60, role: 'motorB' }, { id: 'c', x: xc, y: 60, role: 'common' },
        ...cames.map((_, i) => ({ id: `s${i + 1}`, x: xs + i * 20, y: -60 })), { id: 'p', x: xs + cames.length * 20, y: -60 },
      ],
      resistors: [{ a: 'm1', b: 'm2', ohms: 60 }],
      cams: todas.map(([de, ate], i) => ({ a: 'c', b: i < cames.length ? `s${i + 1}` : 'p', from: de, to: ate })),
      drawScript: `
        var L = definition.width; ctx.fillStyle = '#1b2126'; ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 2;
        ctx.fillRect(-L / 2, -60, L, 120); ctx.strokeRect(-L / 2, -60, L, 120);
        ${MOTOR(mx, 0, 24)}
        ctx.strokeStyle = '#e8a33d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(${mx - 20}, 60); ctx.lineTo(${mx - 14}, 20); ctx.moveTo(${mx + 20}, 60); ctx.lineTo(${mx + 14}, 20); ctx.moveTo(${xc}, 60); ctx.lineTo(${xc}, 52); ctx.stroke();
        var a = (opts.state && opts.state.angle) || 0; var rot = ${JSON.stringify(rot)};
        // O cilindro visto de frente: aparece 0,7 volta; a linha vermelha é onde as escovas encostam.
        definition.cams.forEach(function (c, i) {
          var x = ${xs} + i * 20;
          ctx.fillStyle = '#37474f'; ctx.fillRect(x - 8, -22, 16, 72);
          ctx.fillStyle = '#ffb74d';
          for (var k = -1; k <= 1; k++) {
            var y0 = Math.max(-22, (c.from + k - a) * 100 - 14), y1 = Math.min(50, (c.to + k - a) * 100 - 14);
            if (y1 > y0) ctx.fillRect(x - 8, y0, 16, y1 - y0);
          }
          var ligado = a >= c.from && a < c.to;
          ctx.strokeStyle = ligado ? '#ff5252' : '#78909c'; ctx.lineWidth = ligado ? 3 : 1.5;
          ctx.beginPath(); ctx.moveTo(x, -60); ctx.lineTo(x, -16); ctx.stroke();
          ctx.fillStyle = ligado ? '#ff8a80' : '#90a4ae'; ctx.font = '8px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(rot[i], x + 6, -34);
        });
        ctx.strokeStyle = '#ff5252'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(${xs - 12}, -14); ctx.lineTo(${xs + (todas.length - 1) * 20 + 12}, -14); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#ef5350'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('+', ${mx - 28}, 50);
        ${PINOS}`,
    });
  };
  tambor('component-1795000000003-motor-tambor8', 'Motor com tambor (8 passos)', Array.from({ length: 8 }, (_, i) => [(i + 0.2) / 8, (i + 0.98) / 8]), ['1', '2', '3', '4', '5', '6', '7', '8'], 0.25, [0.02, 0.9985]);
  // Relógio do computador a relés: 6 tempos por volta, cada um com a janela "a" (limpar) e a "b" (transferir), sobrepostas.
  const t12 = []; const r12 = [];
  for (let t = 0; t < 6; t++) { t12.push([(t + 0.25) / 6, (t + 0.75) / 6], [(t + 0.5) / 6, (t + 0.995) / 6]); r12.push(`${t + 1}a`, `${t + 1}b`); }
  tambor('component-1795000000004-motor-tambor12', 'Motor com tambor (relógio de 6 tempos)', t12, r12, 0.75, [0.03, 0.9995]);

  // ---- LEDs ----
  const ledPainel = (id, nome, aceso, apagado, brilho) => novo({
    id, name: nome, width: 40, height: 60, kind: 'led', workingVoltage: 2,
    terminals: [{ id: 't1', x: -10, y: 25, role: 'anode' }, { id: 't2', x: 10, y: 25, role: 'cathode' }],
    diodes: [{ a: 't1', b: 't2', dropVoltage: 2, ohms: 1000 }],
    drawScript: `
      var on = !!(opts.state && opts.state.on);
      ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-10, 25); ctx.lineTo(-7, 2); ctx.moveTo(10, 25); ctx.lineTo(7, 2); ctx.stroke();
      if (on) {
        var g = ctx.createRadialGradient(0, -8, 4, 0, -8, 26); g.addColorStop(0, '${brilho}'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -8, 26, 0, Math.PI * 2); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(0, -8, 12, 0, Math.PI * 2); ctx.fillStyle = on ? '${aceso}' : '${apagado}'; ctx.fill();
      ctx.strokeStyle = '#cfd8dc'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(-4, -12, 3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill();
      ${PINOS}`,
  });
  ledPainel('component-1795000000005-led-vermelho', 'LED de painel vermelho (12 V)', '#ff5252', '#4a1b1b', 'rgba(255,82,82,0.7)');
  ledPainel('component-1795000000006-led-verde', 'LED de painel verde (12 V)', '#69f0ae', '#123d27', 'rgba(105,240,174,0.65)');
  ledPainel('component-1795000000007-led-ambar', 'LED de painel âmbar (12 V)', '#ffca28', '#4a3a0c', 'rgba(255,202,40,0.65)');

  const SEG = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];
  novo({
    id: 'component-1795000000008-display7', name: 'Display de 7 segmentos (12 V)', width: 190, height: 220, kind: 'led-display', workingVoltage: 2, hideVoltages: true,
    terminals: [...SEG, 'com'].map((s, i) => ({ id: s, x: -80 + i * 20, y: 105 })),
    diodes: SEG.map((s) => ({ a: s, b: 'com', dropVoltage: 2, ohms: 470 })),
    drawScript: `
      var m = (opts.state && opts.state.mask) || 0;
      ctx.fillStyle = '#140808'; ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 2; ctx.fillRect(-95, -110, 190, 190); ctx.strokeRect(-95, -110, 190, 190);
      var seg = [[-34, -90, 34, -90], [40, -84, 40, -22], [40, -8, 40, 54], [-34, 60, 34, 60], [-40, -8, -40, 54], [-40, -84, -40, -22], [-34, -15, 34, -15]];
      ctx.lineCap = 'round'; ctx.lineWidth = 11;
      seg.forEach(function (s, i) {
        var on = (m >> i) & 1; ctx.strokeStyle = on ? '#ff3d3d' : '#331414';
        if (on) { ctx.shadowColor = '#ff3d3d'; ctx.shadowBlur = 10; } else ctx.shadowBlur = 0;
        ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.stroke();
      });
      ctx.shadowBlur = 0; ctx.beginPath(); ctx.arc(66, 62, 7, 0, Math.PI * 2); ctx.fillStyle = (m >> 7) & 1 ? '#ff3d3d' : '#331414'; ctx.fill();
      ctx.lineCap = 'butt'; ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 1.5; ctx.fillStyle = '#b0bec5'; ctx.font = '9px sans-serif'; ctx.textAlign = 'center';
      definition.terminals.forEach(function (t) { ctx.beginPath(); ctx.moveTo(t.x, 80); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.fillText(t.id === 'com' ? '−' : t.id, t.x + 7, 94); });
      ${PINOS}`,
  });

  // ---- Entrada e leitura de números de 4 bits ----
  const BITS = [['b3', -30], ['b2', -10], ['b1', 10], ['b0', 30]];
  novo({ // chave rotativa de painel (thumbwheel): liga o comum aos bits do dígito escolhido
    id: 'component-1795000000014-chave-hex', name: 'Chave hexadecimal (0–F)', width: 80, height: 100, kind: 'seletor', positions: 16,
    terminals: [...BITS.map(([id, x]) => ({ id, x, y: -50 })), { id: 'c', x: 0, y: 50 }],
    logicRules: Array.from({ length: 15 }, (_, i) => i + 1).map((v) => ({ when: [{ state: 'valor', op: '==', value: v }], connect: BITS.filter((b, i) => (v >> (3 - i)) & 1).map(([id]) => ['c', id]) })),
    drawScript: `
      var v = (opts.state && opts.state.valor) || 0;
      ctx.fillStyle = '#20262b'; ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 2; ctx.fillRect(-36, -34, 72, 70); ctx.strokeRect(-36, -34, 72, 70);
      ctx.fillStyle = '#eceff1'; ctx.fillRect(-15, -15, 30, 34); ctx.fillStyle = '#111'; ctx.font = 'bold 28px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(v.toString(16).toUpperCase(), 0, 3);
      ctx.fillStyle = '#e8a33d'; ctx.beginPath(); ctx.moveTo(-7, -20); ctx.lineTo(7, -20); ctx.lineTo(0, -29); ctx.moveTo(-7, 23); ctx.lineTo(7, 23); ctx.lineTo(0, 32); ctx.fill();
      definition.terminals.forEach(function (t, i) {
        var liga = t.id === 'c' ? v > 0 : (v >> (3 - i)) & 1; ctx.strokeStyle = liga ? '#ffca28' : '#607d8b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x, t.y < 0 ? -34 : 36); ctx.stroke();
        if (t.id !== 'c') { ctx.fillStyle = '#90a4ae'; ctx.font = '8px sans-serif'; ctx.fillText(String(8 >> i), t.x + 7, -41); }
      });
      ${PINOS}`,
  });
  novo({ // visor com decodificador próprio: lê os quatro níveis e mostra o dígito
    id: 'component-1795000000015-visor-hex', name: 'Visor hexadecimal (4 bits)', width: 90, height: 120, kind: 'hex-display',
    terminals: BITS.map(([id, x]) => ({ id, x, y: 60 })),
    drawScript: `
      var v = (opts.state && opts.state.valor) || 0; var S = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111, 119, 124, 57, 94, 121, 113][v];
      ctx.fillStyle = '#140808'; ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 2; ctx.fillRect(-40, -60, 80, 104); ctx.strokeRect(-40, -60, 80, 104);
      ctx.lineCap = 'round'; ctx.lineWidth = 7;
      [[-17, -49, 17, -49], [21, -45, 21, -12], [21, -4, 21, 29], [-17, 33, 17, 33], [-21, -4, -21, 29], [-21, -45, -21, -12], [-17, -8, 17, -8]].forEach(function (s, i) {
        ctx.strokeStyle = (S >> i) & 1 ? '#ff3d3d' : '#331414'; ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.stroke();
      });
      ctx.lineCap = 'butt'; ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 1.5; ctx.fillStyle = '#90a4ae'; ctx.font = '8px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      definition.terminals.forEach(function (t, i) { ctx.beginPath(); ctx.moveTo(t.x, 44); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.fillText(String(8 >> i), t.x + 7, 53); });
      ${PINOS}`,
  });

  // ---- Jumper: fio rígido que salta por cima de outras trilhas ----
  [20, 40, 80, 160].forEach((L, i) => novo({
    id: `component-179500000001${6 + i}-jumper${L}`, name: `Jumper de ${L}`, width: L, height: 20, kind: 'jumper', hideVoltages: true,
    terminals: [{ id: 't1', x: -L / 2, y: 0 }, { id: 't2', x: L / 2, y: 0 }], contacts: [{ from: 't1', to: 't2' }],
    drawScript: `
      var m = definition.width / 2; var alto = Math.min(14, 5 + m * 0.12); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-m, 0); ctx.bezierCurveTo(-m, -alto, -m * 0.6, -alto, 0, -alto); ctx.bezierCurveTo(m * 0.6, -alto, m, -alto, m, 0);
      ctx.strokeStyle = '#1e1e1e'; ctx.lineWidth = 7; ctx.stroke(); ctx.strokeStyle = '#ff8a65'; ctx.lineWidth = 3.5; ctx.stroke(); ctx.lineCap = 'butt';
      ${PINOS}`,
  }));

  // ---- Capacitor, indutor, geradores ----
  const DOIS = [{ id: 't1', x: -30, y: 0 }, { id: 't2', x: 30, y: 0 }];
  novo({
    id: 'component-1795000000009-capacitor', name: 'Capacitor', width: 60, height: 36, kind: 'capacitor', terminals: DOIS,
    capacitors: [{ a: 't1', b: 't2', farads: 0.0001 }],
    drawScript: `
      ctx.strokeStyle = '#4fc3f7'; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(-30, 0); ctx.lineTo(-5, 0); ctx.moveTo(5, 0); ctx.lineTo(30, 0); ctx.stroke();
      ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-5, -14); ctx.lineTo(-5, 14); ctx.moveTo(5, -14); ctx.lineTo(5, 14); ctx.stroke();
      ${PINOS}`,
  });
  novo({
    id: 'component-1795000000010-indutor', name: 'Indutor', width: 60, height: 30, kind: 'indutor', terminals: DOIS,
    inductors: [{ a: 't1', b: 't2', henrys: 1 }],
    drawScript: `
      ctx.strokeStyle = '#c99a52'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(-20, 0);
      for (var i = 0; i < 4; i++) ctx.arc(-15 + i * 10, 0, 5, Math.PI, 0);
      ctx.lineTo(30, 0); ctx.stroke();
      ${PINOS}`,
  });
  const gerador = (id, nome, wave, voltage, traco) => novo({
    id, name: nome, width: 60, height: 50, kind: 'gerador',
    terminals: [{ id: 't1', x: -30, y: 0, role: '+' }, { id: 't2', x: 30, y: 0, role: '−' }],
    sources: [{ x: 0, y: 0, voltage, type: wave === 'seno' ? 'ac' : 'dc', nodeAId: 't1', nodeBId: 't2', wave, freq: 1 }],
    drawScript: `
      ctx.strokeStyle = '#4fc3f7'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(-20, 0); ctx.moveTo(20, 0); ctx.lineTo(30, 0); ctx.stroke();
      ctx.fillStyle = '#16212a'; ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#ffca28'; ctx.beginPath(); ${traco} ctx.stroke();
      ctx.fillStyle = '#ef5350'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('+', -25, -9);
      ${PINOS}`,
  });
  gerador('component-1795000000011-gerador-quadrada', 'Gerador de onda quadrada', 'quadrada', 5, 'ctx.moveTo(-12, 7); ctx.lineTo(-12, -7); ctx.lineTo(0, -7); ctx.lineTo(0, 7); ctx.lineTo(12, 7); ctx.lineTo(12, -7);');
  gerador('component-1795000000012-fonte-ca', 'Fonte CA (senoide)', 'seno', 12, 'for (var i = 0; i <= 24; i++) { var x = i - 12; var y = -8 * Math.sin(i / 24 * Math.PI * 2); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }');

  // ---- Botão de toque ----
  novo({
    id: 'component-1795000000013-botao', name: 'Botão de toque', width: 70, height: 40, kind: 'switch', momentaryMs: 300,
    terminals: [{ id: 't1', x: -35, y: 0, role: 'a' }, { id: 't2', x: 35, y: 0, role: 'b' }],
    logicRules: [{ when: [{ state: 'on', op: '==', value: true }], connect: [['t1', 't2']] }, { when: [], connect: [] }],
    drawScript: `
      var on = !!(opts.state && opts.state.on); var y = on ? -1 : -9;
      ctx.strokeStyle = '#8bc34a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-35, 0); ctx.lineTo(-16, 0); ctx.moveTo(16, 0); ctx.lineTo(35, 0); ctx.stroke();
      ctx.strokeStyle = on ? '#ffca28' : '#e8a33d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-18, y); ctx.lineTo(18, y); ctx.moveTo(0, y); ctx.lineTo(0, y - 8); ctx.stroke();
      ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-9, y - 8); ctx.lineTo(9, y - 8); ctx.stroke();
      ctx.fillStyle = '#8bc34a'; ctx.beginPath(); ctx.arc(-16, 0, 3, 0, Math.PI * 2); ctx.arc(16, 0, 3, 0, Math.PI * 2); ctx.fill();
      ${PINOS}`,
  });
})();
