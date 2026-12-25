/**
 * testes-circuito.js — v0.195
 *
 * Autotestes do simulador (Configurações › Apresentação e ajuda › Autotestes,
 * ou rodarTestesCircuito() no console). Cada teste monta um circuito pequeno
 * FORA da grade (nada do projeto aberto é tocado), roda o motor de verdade
 * (CircuitSimulator, motor-simulacao.js) e compara com a conta feita à mão:
 *   - leis de Ohm e de Kirchhoff, Thévenin, ponte de Wheatstone;
 *   - fontes em série, sem terra e em duas malhas;
 *   - carga de capacitor e de indutor, retificador em ponte, LED;
 *   - relés, chaves, latch com portas, motor com came, curto-circuito;
 *   - "atualização sob demanda": tem de dar o mesmo que calcular sempre;
 *   - barramento: cada via é UM condutor.
 */

function rodarTestesCircuito() {
  const resultados = [];
  const base = (nome) => {
    const d = (window.BUNDLED_COMPONENTS || []).find((c) => c && c.name === nome);
    if (!d) throw new Error(`componente "${nome}" não encontrado`);
    return d;
  };

  /** Um circuito de teste: cria componentes, liga terminais e simula. */
  function circuito(tensaoVcc) {
    const objetos = []; let n = 0;
    const colocar = (d) => { const o = new CustomComponentObject(d, (n++) * 200, 0, 0, n); objetos.push(o); return o; };
    const novo = (nome, extra) => colocar({ ...JSON.parse(JSON.stringify(base(nome))), id: `teste-${n}`, ...(extra || {}) });
    const eng = { objects: objetos, simulationActive: true, _simDirty: true };
    const sim = new CircuitSimulator();
    const api = {
      eng, sim, novo,
      vcc: tensaoVcc === undefined ? null : novo('Vcc', { workingVoltage: tensaoVcc }),
      gnd: tensaoVcc === undefined ? null : novo('GND'),
      r: (ohms) => novo('Resistor', { resistors: [{ a: 't1', b: 't2', ohms }] }),
      fonte: (volts) => { const f = novo('Fonte'); f.definition.sources[0].voltage = volts; return f; },
      /** Barramento de verdade (js/barramento/barramento.js) a partir dos dados dele. */
      bus: (dados) => colocar(barAplicar({ id: `busbar-teste-${n}`, name: 'Barramento' }, { vias: 3, esp: 10, espAuto: true, capa: 'translucido', inicio: 'arredondado', fim: 'arredondado', alinhamento: 'centro', taps: [], nextId: 50, ...dados })),
      /** Liga pares [a, ta, b, tb, a2, ta2, ...]: um fio entre cada dois pinos seguidos da lista. */
      liga: (...p) => { for (let i = 0; i + 3 < p.length; i += 2) objetos.push(new WireObject(p[i], p[i + 1], p[i + 2], p[i + 3], [])); },
      roda: (segundos, dt) => { const k = Math.max(1, Math.round((segundos || 0) * 60)); const passo = dt || 1 / 60; for (let i = 0; i < k * (1 / 60) / passo - 1e-9; i++) sim._stepOnce(passo, eng); },
      v: (o, t) => { const m = o._netVoltages; return m && m.has(t) ? m.get(t) : NaN; },
      i: (o) => Math.abs((o._resistorCurrent || {})[0]),
    };
    return api;
  }

  const perto = (a, b, tol) => Math.abs(a - b) <= (tol !== undefined ? tol : 1e-6 + Math.abs(b) * 1e-3);
  const n3 = (x) => (Number.isFinite(x) ? Number(x.toPrecision(5)) : x);
  /** fn devolve [[o quê, obtido, esperado, tolerância?], ...]. */
  function teste(nome, fn) {
    try {
      const checagens = fn().map((c) => [c[0], Number(c[1]), Number(c[2]), c[3]]);
      resultados.push({
        nome,
        ok: checagens.every((c) => perto(c[1], c[2], c[3])),
        detalhe: checagens.map((c) => `${c[0]}: obtido ${n3(c[1])}, esperado ${n3(c[2])}${perto(c[1], c[2], c[3]) ? '' : '  ✗'}`).join(' · '),
      });
    } catch (err) {
      resultados.push({ nome, ok: false, detalhe: `erro ao rodar: ${(err && err.message) || err}` });
    }
  }

  // ---- Resistores ----
  teste('Lei de Ohm — divisor 1 kΩ / 3 kΩ em 10 V', () => {
    const c = circuito(10); const r1 = c.r(1000); const r2 = c.r(3000);
    c.liga(c.vcc, 't1', r1, 't1'); c.liga(r1, 't2', r2, 't1'); c.liga(r2, 't2', c.gnd, 't1'); c.roda();
    return [['V no meio (V)', c.v(r1, 't2'), 7.5], ['I (A)', c.i(r1), 0.0025]];
  });
  teste('Kirchhoff das correntes — 1 kΩ alimentando 2 kΩ ‖ 2 kΩ', () => {
    const c = circuito(10); const r1 = c.r(1000); const r2 = c.r(2000); const r3 = c.r(2000);
    c.liga(c.vcc, 't1', r1, 't1'); c.liga(r1, 't2', r2, 't1', r3, 't1'); c.liga(r2, 't2', c.gnd, 't1', r3, 't2'); c.roda();
    return [['V no nó (V)', c.v(r1, 't2'), 5], ['I que entra (A)', c.i(r1), 0.005], ['I que sai, soma (A)', c.i(r2) + c.i(r3), 0.005]];
  });
  teste('Kirchhoff das tensões — série 1 kΩ + 2 kΩ + 2 kΩ em 10 V', () => {
    const c = circuito(10); const rs = [c.r(1000), c.r(2000), c.r(2000)];
    c.liga(c.vcc, 't1', rs[0], 't1'); c.liga(rs[0], 't2', rs[1], 't1'); c.liga(rs[1], 't2', rs[2], 't1'); c.liga(rs[2], 't2', c.gnd, 't1'); c.roda();
    const q = rs.map((r) => c.v(r, 't1') - c.v(r, 't2'));
    return [['queda em R1 (V)', q[0], 2], ['queda em R2 (V)', q[1], 4], ['soma das quedas (V)', q[0] + q[1] + q[2], 10]];
  });
  teste('Thévenin — divisor 1 kΩ / 1 kΩ com carga de 500 Ω', () => {
    // Equivalente visto pela carga: Vth = 5 V, Rth = 500 Ω  →  V na carga = 5 · 500 / (500 + 500) = 2,5 V
    const c = circuito(10); const r1 = c.r(1000); const r2 = c.r(1000); const rl = c.r(500);
    c.liga(c.vcc, 't1', r1, 't1'); c.liga(r1, 't2', r2, 't1', rl, 't1'); c.liga(r2, 't2', c.gnd, 't1', rl, 't2'); c.roda();
    return [['V na carga (V)', c.v(rl, 't1'), 2.5], ['I na carga (A)', c.i(rl), 0.005]];
  });
  teste('Circuito aberto — resistor com uma ponta solta', () => {
    const c = circuito(10); const r1 = c.r(1000); c.liga(c.vcc, 't1', r1, 't1'); c.roda();
    return [['V na ponta solta (V)', c.v(r1, 't2'), 10], ['I (A)', c.i(r1), 0, 1e-9]];
  });
  teste('Ponte de Wheatstone — equilibrada e desequilibrada', () => {
    const ponte = (r4) => {
      const c = circuito(10); const [r1, r2, r3, rx, r5] = [1000, 2000, 2000, r4, 1000].map(c.r);
      c.liga(c.vcc, 't1', r1, 't1', r3, 't1'); c.liga(r1, 't2', r2, 't1', r5, 't1'); c.liga(r3, 't2', rx, 't1', r5, 't2'); c.liga(r2, 't2', c.gnd, 't1', rx, 't2'); c.roda();
      return c.i(r5);
    };
    // Desequilibrada (R4 = 1 kΩ): pelo equivalente de Thévenin, Vth = 20/3 − 10/3 V e Rth = 2000/3 + 2000/3 Ω.
    return [['I no meio, equilibrada (A)', ponte(4000), 0, 1e-9], ['I no meio, desequilibrada (A)', ponte(1000), (10 / 3) / (4000 / 3 + 1000)]];
  });
  teste('Escada R-2R de 8 degraus', () => {
    const c = circuito(10); let ponto = [c.vcc, 't1']; const degraus = [];
    for (let k = 0; k < 8; k++) { const s = c.r(1000); const p = c.r(2000); c.liga(...ponto, s, 't1'); c.liga(s, 't2', p, 't1'); c.liga(p, 't2', c.gnd, 't1'); ponto = [s, 't2']; degraus.push(s); }
    const fim = c.r(2000); c.liga(...ponto, fim, 't1'); c.liga(fim, 't2', c.gnd, 't1'); c.roda();
    return [['V no 1º degrau (V)', c.v(degraus[0], 't2'), 5], ['V no 4º (V)', c.v(degraus[3], 't2'), 0.625], ['V no 8º (V)', c.v(degraus[7], 't2'), 10 / 256]];
  });
  teste('Amperímetro em série — 10 V sobre 1 kΩ', () => {
    const c = circuito(10); const a = c.novo('Amperímetro'); const r1 = c.r(1000);
    c.liga(c.vcc, 't1', a, 't1'); c.liga(a, 't2', r1, 't1'); c.liga(r1, 't2', c.gnd, 't1'); c.roda();
    return [['I no amperímetro (A)', c.i(a), 0.01, 1e-5], ['queda no amperímetro (V)', c.v(a, 't1') - c.v(a, 't2'), 0, 1e-4]];
  });

  // ---- Fontes ----
  teste('Duas fontes em série, sem terra — 5 V + 9 V sobre 1 kΩ', () => {
    const c = circuito(); const f1 = c.fonte(5); const f2 = c.fonte(9); const r = c.r(1000);
    c.liga(f1, 't1', f2, 't2'); c.liga(f2, 't1', r, 't1'); c.liga(r, 't2', f1, 't2'); c.roda();
    return [['V no resistor (V)', c.v(r, 't1') - c.v(r, 't2'), 14], ['I (A)', c.i(r), 0.014]];
  });
  teste('Duas malhas — 10 V e 5 V por 1 kΩ cada, com 1 kΩ no ramo do meio', () => {
    const c = circuito(); const f1 = c.fonte(10); const f2 = c.fonte(5); const [r1, r2, r3] = [1000, 1000, 1000].map(c.r);
    c.liga(f1, 't1', r1, 't1'); c.liga(f2, 't1', r2, 't1'); c.liga(r1, 't2', r3, 't1', r2, 't2'); c.liga(f1, 't2', r3, 't2', f2, 't2'); c.roda();
    return [['V no nó (V)', c.v(r3, 't1') - c.v(r3, 't2'), 5], ['I de 10 V (A)', c.i(r1), 0.005], ['I de 5 V (A)', c.i(r2), 0, 1e-9]];
  });
  teste('Fonte ligada só por um lado a outro circuito — não passa corrente', () => {
    const c = circuito(10); const f = c.fonte(5); const r1 = c.r(1000); const r2 = c.r(1000);
    c.liga(c.vcc, 't1', r1, 't1'); c.liga(r1, 't2', f, 't2'); c.liga(f, 't1', r2, 't1'); c.roda();
    return [['I (A)', c.i(r1), 0, 1e-9], ['V no "+" da fonte (V)', c.v(f, 't1'), 15]];
  });
  teste('Curto-circuito é avisado', () => {
    const c = circuito(5); const ch = c.novo('Chave liga/desliga'); c.liga(c.vcc, 't1', ch, 't1'); c.liga(ch, 't2', c.gnd, 't1'); c.roda();
    const antes = c.sim.motor.emCurtoCircuito(); ch.logicState.on = true; c.eng._simDirty = true; c.roda(0.1);
    return [['com a chave aberta', antes, 0], ['com a chave fechada', c.sim.motor.emCurtoCircuito(), 1]];
  });

  // ---- Capacitor, indutor, diodos ----
  teste('Capacitor — carga de 100 µF por 1 kΩ (τ = 0,1 s) em 10 V', () => {
    const c = circuito(10); const r = c.r(1000); const cap = c.novo('Capacitor');
    c.liga(c.vcc, 't1', r, 't1'); c.liga(r, 't2', cap, 't1'); c.liga(cap, 't2', c.gnd, 't1');
    c.roda(0.1, 1 / 960); const umTau = c.v(cap, 't1'); c.roda(0.9, 1 / 960);
    return [['V após 1τ (V)', umTau, 10 * (1 - Math.exp(-1)), 0.05], ['V após 10τ (V)', c.v(cap, 't1'), 10, 0.01], ['I no fim (A)', c.i(r), 0, 1e-5]];
  });
  teste('Capacitor guarda a tensão ao ser desligado e descarrega no resistor', () => {
    const c = circuito(10); const ch = c.novo('Chave liga/desliga'); const cap = c.novo('Capacitor'); const r = c.r(1000); const ch2 = c.novo('Chave liga/desliga');
    c.liga(c.vcc, 't1', ch, 't1'); c.liga(ch, 't2', cap, 't1', ch2, 't1'); c.liga(ch2, 't2', r, 't1'); c.liga(cap, 't2', c.gnd, 't1', r, 't2');
    ch.logicState.on = true; c.roda(0.1); ch.logicState.on = false; c.eng._simDirty = true; c.roda(1); const guardada = c.v(cap, 't1');
    ch2.logicState.on = true; c.eng._simDirty = true; c.roda(0.1, 1 / 960);
    return [['V guardada após 1 s solto (V)', guardada, 10, 0.01], ['V após 1τ de descarga (V)', c.v(cap, 't1'), 10 * Math.exp(-1), 0.1]];
  });
  teste('Indutor — corrente em 1 H com 10 Ω (τ = 0,1 s) em 10 V', () => {
    const c = circuito(10); const r = c.r(10); const l = c.novo('Indutor');
    c.liga(c.vcc, 't1', r, 't1'); c.liga(r, 't2', l, 't1'); c.liga(l, 't2', c.gnd, 't1');
    c.roda(0.1, 1 / 960); const umTau = c.i(r); c.roda(0.9, 1 / 960);
    return [['I após 1τ (A)', umTau, 1 - Math.exp(-1), 0.01], ['I final (A)', c.i(r), 1, 0.001]];
  });
  teste('Retificador em ponte — a carga vê sempre a mesma polaridade', () => {
    const ponte = (volts) => {
      const c = circuito(); const f = c.fonte(volts); const d = [0, 1, 2, 3].map(() => c.novo('Diodo')); const r = c.r(1000);
      c.liga(f, 't1', d[0], 't1', d[1], 't2'); c.liga(f, 't2', d[2], 't1', d[3], 't2'); c.liga(d[0], 't2', d[2], 't2', r, 't1'); c.liga(d[1], 't1', d[3], 't1', r, 't2'); c.roda();
      return c.v(r, 't1') - c.v(r, 't2');
    };
    return [['+12 V (V)', ponte(12), 10.6, 0.05], ['−12 V (V)', ponte(-12), 10.6, 0.05]];
  });
  teste('LED — acende com resistor; com o cátodo solto, não', () => {
    const c = circuito(5); const r = c.r(330); const l = c.novo('LED'); const solto = c.novo('LED'); const contra = c.novo('LED');
    c.liga(c.vcc, 't1', r, 't1', solto, 't1', contra, 't2'); c.liga(r, 't2', l, 't1'); c.liga(l, 't2', c.gnd, 't1', contra, 't1'); c.roda();
    return [['com resistor', l.logicState.on, 1], ['I (A)', c.i(r), 3 / 331], ['cátodo solto', solto.logicState.on, 0], ['invertido', contra.logicState.on, 0]];
  });

  // ---- Relés, portas, motor ----
  const cadeia = (sobDemanda) => { // chave → bobina de R1; contato de R1 → bobina de R2; contato de R2 → lâmpada
    const c = circuito(12); const ch = c.novo('Chave liga/desliga'); const r1 = c.novo('Relé2 (ícone)'); const r2 = c.novo('Relé2 (ícone)'); const l = c.novo('Lâmpada');
    c.liga(c.vcc, 't1', ch, 't1', r1, 't4', r2, 't4'); c.liga(ch, 't2', r1, 't3'); c.liga(r1, 't2', r2, 't3'); c.liga(r2, 't2', l, 't1'); c.liga(c.gnd, 't1', r1, 't5', r2, 't5', l, 't2');
    const antes = appSettings.simulationOnDemand; appSettings.simulationOnDemand = sobDemanda;
    const quadros = (q) => { for (let i = 0; i < q; i++) c.sim.update(1 / 60 + 1e-9, c.eng); };
    const estado = () => r1.logicState.armProgress * 100 + r2.logicState.armProgress * 10 + (l.logicState.on ? 1 : 0);
    const saida = [];
    try { quadros(60); saida.push(estado()); ch.logicState.on = true; quadros(60); saida.push(estado()); c.eng.simulationActive = false; quadros(60); saida.push(estado()); } finally { appSettings.simulationOnDemand = antes; }
    return saida;
  };
  teste('Cadeia de dois relés e lâmpada — com e sem "atualização sob demanda"', () => {
    const a = cadeia(false); const b = cadeia(true);
    return [['chave aberta', a[0], 0], ['chave fechada (111 = tudo ligado)', a[1], 111], ['simulação desligada', a[2], 0], ['sob demanda: aberta', b[0], 0], ['sob demanda: fechada', b[1], 111], ['sob demanda: desligada', b[2], 0]];
  });
  teste('Relé — arma com 80% da tensão e segura até 50%', () => {
    const armado = (volts, jaArmado) => { const c = circuito(volts); const r = c.novo('Relé2 (ícone)'); c.liga(c.vcc, 't1', r, 't3'); c.liga(r, 't5', c.gnd, 't1'); if (jaArmado) r.logicState = { energized: true, armProgress: 1 }; c.roda(0.5); return r.logicState.armProgress; };
    return [['9,7 V arma', armado(9.7), 1], ['9,5 V não arma', armado(9.5), 0], ['6,1 V segura', armado(6.1, true), 1], ['5,9 V solta', armado(5.9, true), 0]];
  });
  teste('Latch com duas portas (OU + NÃO) — guarda o último comando', () => {
    // Q = NÃO(R OU Qn), Qn = NÃO(S OU Q)
    const c = circuito(5); const [s, r] = [c.novo('Chave liga/desliga'), c.novo('Chave liga/desliga')]; const [o1, o2, n1, n2] = [c.novo('Porta OU'), c.novo('Porta OU'), c.novo('Porta NÃO'), c.novo('Porta NÃO')];
    const [e1, e2] = o1.definition.gates[0].inputs; const so = o1.definition.gates[0].output; const en = n1.definition.gates[0].inputs[0]; const sn = n1.definition.gates[0].output;
    c.liga(c.vcc, 't1', s, 't1', r, 't1'); c.liga(r, 't2', o1, e1); c.liga(s, 't2', o2, e1); c.liga(o1, so, n1, en); c.liga(o2, so, n2, en); c.liga(n1, sn, o2, e2); c.liga(n2, sn, o1, e2);
    const pulso = (ch) => { ch.logicState.on = true; c.eng._simDirty = true; c.roda(0.1); ch.logicState.on = false; c.eng._simDirty = true; c.roda(0.1); return c.v(n1, sn); };
    return [['depois de S (V)', pulso(s), 5], ['depois de R (V)', pulso(r), 0], ['de novo S (V)', pulso(s), 5]];
  });
  teste('Motor com came — 12 V dão 1 volta por segundo; 6 V, meia', () => {
    const voltas = (volts) => {
      const c = circuito(volts); const m = c.novo('Motor com came (oscilador)'); c.liga(c.vcc, 't1', m, 't1', m, 't3'); c.liga(m, 't2', c.gnd, 't1');
      c.roda(1); let antes = c.v(m, 't4') > 0; let subidas = 0;
      for (let i = 0; i < 600; i++) { c.sim._stepOnce(1 / 60, c.eng); const agora = c.v(m, 't4') > 0; if (agora && !antes) subidas++; antes = agora; }
      return subidas;
    };
    return [['pulsos em 10 s com 12 V', voltas(12), 10, 1], ['com 6 V', voltas(6), 5, 1]];
  });
  teste('Botão de toque solta sozinho', () => {
    const c = circuito(5); const b = c.novo('Botão de toque'); const r = c.r(1000); c.liga(c.vcc, 't1', b, 't1'); c.liga(b, 't2', r, 't1'); c.liga(r, 't2', c.gnd, 't1');
    c.roda(0.1); b.logicState.on = true; c.eng._simDirty = true; c.roda(0.15); const apertado = c.v(r, 't1'); c.roda(0.5);
    return [['V apertado (V)', apertado, 5], ['V depois (V)', c.v(r, 't1'), 0]];
  });

  // ---- Barramento: as ligações têm de ser reais (cada via é UM condutor) ----
  if (typeof barAplicar === 'function') {
    const reto = [{ id: 1, pts: [{ x: 0, y: 0 }, { x: 200, y: 0 }] }];
    teste('Barramento — via liga ponta a ponta, vias não se misturam', () => {
      const c = circuito(10); const b = c.bus({ polis: reto }); const r0 = c.r(1000); const r1 = c.r(1000);
      c.liga(c.vcc, 't1', b, 'b1s0'); c.liga(b, 'b1e0', r0, 't1'); c.liga(b, 'b1e1', r1, 't1'); c.liga(r0, 't2', c.gnd, 't1', r1, 't2'); c.roda();
      return [['V na outra ponta da via 1 (V)', c.v(r0, 't1'), 10], ['I pela via 1 (A)', c.i(r0), 0.01], ['V na via 2, sem alimentação (V)', c.v(r1, 't1'), 0]];
    });
    teste('Barramento — fio ligado no meio de uma via (derivação)', () => {
      const c = circuito(10); const b = c.bus({ polis: reto, taps: [{ id: 7, poli: 1, seg: 0, t: 0.5, via: 2 }] }); const r = c.r(500);
      c.liga(c.vcc, 't1', b, 'b1s2'); c.liga(b, 't7', r, 't1'); c.liga(r, 't2', c.gnd, 't1'); c.roda();
      return [['V na derivação (V)', c.v(r, 't1'), 10], ['I na carga (A)', c.i(r), 0.02]];
    });
    teste('Barramento — ramo ligado via a via ao tronco', () => {
      const c = circuito(10); const b = c.bus({ polis: [reto[0], { id: 2, pts: [{ x: 100, y: 0 }, { x: 100, y: 150 }], ini: { poli: 1 } }] }); const r0 = c.r(1000); const r1 = c.r(1000);
      c.liga(c.vcc, 't1', b, 'b1s1'); c.liga(b, 'b2e1', r1, 't1'); c.liga(b, 'b2e0', r0, 't1'); c.liga(r0, 't2', c.gnd, 't1', r1, 't2'); c.roda();
      return [['V na ponta do ramo, mesma via (V)', c.v(r1, 't1'), 10], ['V na ponta do ramo, outra via (V)', c.v(r0, 't1'), 0]];
    });
    teste('Barramento — divisor passando por duas vias do mesmo barramento', () => {
      const c = circuito(10); const b = c.bus({ polis: reto }); const r0 = c.r(1000); const r2 = c.r(2000);
      c.liga(c.vcc, 't1', b, 'b1s0'); c.liga(b, 'b1e0', r0, 't1'); c.liga(r0, 't2', b, 'b1s2'); c.liga(b, 'b1e2', r2, 't1'); c.liga(r2, 't2', c.gnd, 't1'); c.roda();
      return [['V na via 3 (V)', c.v(r2, 't1'), 20 / 3], ['I no divisor (A)', c.i(r0), 10 / 3000]];
    });
  }

  if (typeof console !== 'undefined' && console.table) console.table(resultados);
  return resultados;
}

/** Roda os autotestes e mostra o resultado numa janela. */
function mostrarTestesCircuito() {
  const resultados = rodarTestesCircuito().concat(testarExemplosGerados().map((r) => ({ nome: r.nome, ok: r.ok, detalhe: r.erros.join(' · ') || 'sem erros' })));
  const passou = resultados.filter((r) => r.ok).length;
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:3000;background:rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center';
  const painel = document.createElement('div');
  painel.style.cssText = 'width:min(760px,92vw);max-height:84vh;overflow:auto;background:#1c1c1c;border:1px solid rgba(232,163,61,0.6);border-radius:8px;padding:16px 18px;color:#ddd;font:13px sans-serif';
  const titulo = document.createElement('div');
  titulo.style.cssText = 'font-weight:600;font-size:15px;margin-bottom:4px;color:#e8a33d';
  titulo.textContent = `Autotestes do simulador — ${passou} de ${resultados.length} passaram`;
  painel.appendChild(titulo);
  const sub = document.createElement('div');
  sub.style.cssText = 'color:#999;margin-bottom:10px';
  sub.textContent = 'Cada circuito é montado fora da grade e resolvido pelo motor de verdade; o valor obtido é comparado com a conta feita à mão.';
  painel.appendChild(sub);
  resultados.forEach((r) => {
    const linha = document.createElement('div');
    linha.style.cssText = `border-left:3px solid ${r.ok ? '#8bc34a' : '#ef5350'};padding:6px 10px;margin:6px 0;background:#232323;border-radius:0 4px 4px 0`;
    const nome = document.createElement('div');
    nome.style.cssText = 'font-weight:600';
    nome.textContent = `${r.ok ? '✓' : '✗'} ${r.nome}`;
    const det = document.createElement('div');
    det.style.cssText = 'color:#aaa;font:12px monospace;margin-top:3px;white-space:pre-wrap';
    det.textContent = r.detalhe;
    linha.appendChild(nome);
    linha.appendChild(det);
    painel.appendChild(linha);
  });
  const fechar = document.createElement('button');
  fechar.type = 'button';
  fechar.textContent = 'Fechar';
  fechar.title = 'Fecha esta janela';
  fechar.style.cssText = 'margin-top:10px;height:26px;padding:0 14px;border-radius:4px;border:1px solid #e8a33d;background:#e8a33d;color:#1e1e1e;font-weight:600;cursor:pointer';
  fechar.addEventListener('click', () => overlay.remove());
  painel.appendChild(fechar);
  overlay.appendChild(painel);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
}
