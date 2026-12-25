/**
 * exemplos-gerados.js — v0.195
 *
 * Exemplos GERADOS: em assets/exemplos ficam arquivos pequenos que só dizem o
 * que montar ({ "formato": "rele-gerador", "gerador": "...", "parametros": {...} });
 * ao abrir um deles, o app monta o circuito na hora (ver expandirSessaoGerada,
 * chamada ao ler o arquivo). Assim um exemplo com milhares de relés cabe em
 * poucas linhas e não tem como ter um fio ligado errado "à mão". As peças e os
 * fios são distribuídos pela planta automática (planta.js), sem amontoar.
 *
 * Geradores:
 *   computador-reles          computador completo (computador-reles.js)
 *   banco-registradores       N registradores iguais ao "reg3.4 - completo"
 *   registradores-barramento  N registradores de 3 relés por bit no mesmo barramento
 *   ula-reles                 ULA de 8 operações com chaves e LEDs
 *   semaforo, motor-oscilador, rele-oscilador, rc, ponte-retificadora
 */

const _EX = {
  ...PLANTA_IDS, resistor: 'component-1785600000000-resistor', capacitor: 'component-1795000000009-capacitor', came: 'component-1795000000002-motor-came', tambor8: 'component-1795000000003-motor-tambor8',
  quadrada: 'component-1795000000011-gerador-quadrada', ca: 'component-1795000000012-fonte-ca', osciloscopio: 'component-1792000000003-osciloscopio', voltimetro: 'component-1792000000001-voltimetro',
};

/** Planta com atalhos para as peças mais comuns. */
function _exPlanta(relePasso) {
  const P = new Planta(); const campos = relePasso ? { relayOverride: { activationMs: 16 } } : null;
  return Object.assign(P, {
    rele: (fil, x, { coil, com, na, nf }, nome, legenda) => P.peca(fil, _EX.rele, x, { coilA: coil, coilB: 'GND', common: com, na, nf }, { nome, campos, legenda }),
    led: (fil, x, rede, cor, nome) => P.peca(fil, cor || _EX.ledVermelho, x, { anode: rede, cathode: 'GND' }, { nome }),
    chaveV: (fil, x, de, para, nome, op) => { const p = P.peca(fil, (op && op.id) || _EX.chave, x, { a: de, b: para }, { giro: 1, nome, estado: op && op.id ? null : { on: !!(op && op.on) } }); if (!op || op.letreiro !== false) P.texto(p, x + 26, nome, { tamanho: (op && op.tamanho) || 22 }); return p; },
    diodoV: (fil, x, de, para, sobe) => P.peca(fil, _EX.diodo, x, { anodo: de, catodo: para }, { giro: sobe ? 3 : 1, nome: `${de} → ${para}` }),
    resistorV: (fil, x, a, b, ohms, nome) => { const p = P.peca(fil, _EX.resistor, x, { t1: a, t2: b }, { giro: 1, nome, campos: { resistorOhmsOverride: [ohms] } }); P.texto(p, x + 16, nome); return p; },
    capacitorV: (fil, x, a, b, farads, nome) => { const p = P.peca(fil, _EX.capacitor, x, { t1: a, t2: b }, { giro: 1, nome, campos: { reactiveOverride: { C0: farads } } }); P.texto(p, x + 24, nome); return p; },
    fonteV: (fil, x, id, mais, menos, volts, hz, nome) => { const p = P.peca(fil, id, x, { t1: mais, t2: menos }, { giro: 1, nome, campos: { sourceOverride: { voltage: volts, freq: hz } } }); P.texto(p, x + 32, nome); return p; },
    osciloscopio: (fil, x, rede, ref, nome) => { const p = P.peca(fil, _EX.osciloscopio, x, { t1: rede, t2: ref }, { nome }); P.texto(p, x + 80, nome, { cor: '#8bc34a' }); return p; },
  });
}

/**
 * Banco de registradores: cada um é o circuito do arquivo "reg3.4 - completo"
 * (dois relés por bit + os seis do controle, com os mesmos nomes), todos no
 * mesmo barramento. Gravar: apaga o registrador e copia o barramento; desligada,
 * ele guarda. "Ler / escrever": o valor guardado vai para o barramento. Reset apaga.
 */
function gerarBancoRegistradores(p) {
  const colunas = Math.max(1, Math.min(6, p.colunas || 1)); const linhas = Math.max(1, Math.min(48, p.linhas || 8)); const bits = Math.max(1, Math.min(16, p.bits || 8));
  const P = _exPlanta(); const CEL = 320; const LARG = 340 + 7 * 130 + bits * CEL;
  for (let c = 0; c < colunas; c++) {
    const x0 = c * (LARG + 340); P.zona(x0, x0 + LARG); const xBit = (k) => x0 + 340 + 7 * 130 + (bits - 1 - k) * CEL;
    for (let r = 0; r < linhas; r++) {
      const n = c * linhas + r; const f = r + 1; const id = (s) => `${s}#${n}`; const leg = colunas * linhas <= 32; // com dezenas de registradores, legenda em cada relé só pesaria
      const rele = (i, liga, nome, legenda) => P.rele(f, x0 + 390 + i * 130, liga, `R${n}: ${nome}`, leg ? legenda : null);
      P.chaveV(f, x0 + 40, 'VCC', id('gravar'), 'Gravar', { tamanho: 16 }); P.chaveV(f, x0 + 140, 'VCC', id('ler'), 'Ler', { tamanho: 16 }); P.chaveV(f, x0 + 230, 'VCC', id('reset'), 'Reset', { id: _EX.botao, tamanho: 16 });
      // Subida de "Gravar": A solta e C ainda está fechada, então T arma e derruba HOLD (apaga); T arma D, que desfaz P, que abre C: T solta e HOLD volta.
      rele(0, { coil: id('gravar'), com: id('sel'), na: 'VCC', nf: id('ler') }, 'OR (acesso)', 'OR');
      rele(1, { coil: id('gravar'), com: id('arma'), nf: 'VCC' }, 'NOT - Ativador (A)', 'ativador');
      rele(2, { coil: id('arma'), com: id('gravar'), na: id('pulso') }, 'Chave (C)', 'chave');
      rele(3, { coil: id('troca'), com: 'VCC', nf: id('hold'), na: id('desarma') }, 'Trocador (T)', 'trocador');
      rele(4, { coil: id('arma'), com: id('arma'), na: id('segura') }, 'Persistência (P)', 'persistência');
      rele(5, { coil: id('desarma'), com: id('segura'), nf: 'VCC' }, 'NOT - Desativador (D)', 'desativador');
      P.diodoV(f, x0 + 390 + 6 * 130 - 10, id('pulso'), id('troca'), true); P.diodoV(f, x0 + 390 + 6 * 130 + 30, id('reset'), id('troca'), true); // o Reset derruba HOLD sem mexer no resto
      for (let k = 0; k < bits; k++) {
        const q = id(`q${k}`);
        P.rele(f, xBit(k) + 50, { coil: id('sel'), com: q, na: `D${k}` }, `R${n} bit ${k}: acesso`, leg ? `acesso ${k}` : null); P.rele(f, xBit(k) + 180, { coil: q, com: q, na: id('hold') }, `R${n} bit ${k}: memória`, leg ? `memória ${k}` : null);
        P.led(f, xBit(k) + 270, q, null, `R${n} bit ${k}`);
      }
      P.texto(f, x0 - 125, `R${n}`, { tamanho: 34, alinhar: 'right' });
    }
    if (c === 0) for (let k = 0; k < bits; k++) { P.chaveV(0, xBit(k) + 60, 'VCC', `D${k}`, `D${k}`, { tamanho: 30 }); P.led(0, xBit(k) + 200, `D${k}`, _EX.ledVerde, `Barramento ${k}`); }
    for (let k = 0; k < bits; k++) P.preferir(`D${k}`, xBit(k) + 310, c);
  }
  for (let k = 0; k < bits; k++) P.ponte(`D${k}`, 1);
  P.texto(0, 0, `BARRAMENTO DE ${bits} VIAS · ${colunas * linhas} registradores`, { tamanho: 44 });
  return P.montar({ tensao: 12 });
}

/**
 * Registradores de 3 relés por bit no mesmo barramento (padrão: 64 × 8 bits = 1536 relés):
 *   M (memória): comum no Vcc; o NA é a saída Q.   O (ler): Q → barramento.
 *   W (gravar): leva à bobina de M o barramento (NA) ou o próprio Q (NF, o selo).
 */
function gerarRegistradoresBarramento(p) {
  const colunas = Math.max(1, Math.min(8, p.colunas || 4)); const linhas = Math.max(1, Math.min(64, p.linhas || 16)); const bits = Math.max(1, Math.min(16, p.bits || 8));
  const P = _exPlanta(); const CEL = 460; const LARG = 230 + bits * CEL;
  for (let c = 0; c < colunas; c++) {
    const x0 = c * (LARG + 340); P.zona(x0, x0 + LARG); const xBit = (k) => x0 + 230 + (bits - 1 - k) * CEL;
    for (let r = 0; r < linhas; r++) {
      const n = c * linhas + r; const f = r + 1;
      P.chaveV(f, x0 + 40, 'VCC', `grava${n}`, 'Gravar', { tamanho: 16 }); P.chaveV(f, x0 + 140, 'VCC', `le${n}`, 'Ler', { tamanho: 16 });
      for (let k = 0; k < bits; k++) {
        const x = xBit(k); const q = `q${n}.${k}`; const m = `m${n}.${k}`;
        P.rele(f, x + 50, { coil: m, com: 'VCC', na: q }, `R${n} bit ${k}: M`); P.rele(f, x + 180, { coil: `grava${n}`, com: m, na: `D${k}`, nf: q }, `R${n} bit ${k}: W`);
        P.rele(f, x + 310, { coil: `le${n}`, com: q, na: `D${k}` }, `R${n} bit ${k}: O`); P.led(f, x + 400, q, null, `R${n} bit ${k}`);
      }
      P.texto(f, x0 - 125, `R${n}`, { tamanho: 34, alinhar: 'right' });
    }
    if (c === 0) for (let k = 0; k < bits; k++) { P.chaveV(0, xBit(k) + 60, 'VCC', `D${k}`, `Dado ${k}`, { letreiro: false }); P.texto(0, xBit(k) + 90, `D${k}`, { tamanho: 30 }); P.led(0, xBit(k) + 200, `D${k}`, _EX.ledVerde, `Barramento ${k}`); }
    for (let k = 0; k < bits; k++) P.preferir(`D${k}`, xBit(k) + 440, c);
  }
  for (let k = 0; k < bits; k++) P.ponte(`D${k}`, 1);
  return P.montar({ tensao: 12 });
}

/**
 * ULA de n bits (até 64), a mesma do computador (computador-reles.js): soma,
 * subtração, E, OU, XOR, NÃO, ‹‹ e ››. Os números entram por chaves
 * hexadecimais (uma por grupo de 4 bits) e o resultado aparece em visores e
 * LEDs. Acima de 16 bits ela é dobrada em faixas de 16; o vai-um passa de uma
 * faixa para a de cima. Como o vai-um corre pelos contatos, somar 64 bits leva
 * o mesmo tempo que somar 4.
 */
function gerarUlaReles(p) {
  const n = Math.max(1, Math.min(64, p.bits || 4)); const porFaixa = Math.min(16, n); const faixas = Math.ceil(n / porFaixa); const FIL = 9;
  const P = _exPlanta(true); const CEL = 450; const X = 1080; const LARG = X + porFaixa * CEL; P.zona(0, LARG); const { rele } = P;
  const xBit = (k) => X + (porFaixa - 1 - (k % porFaixa)) * CEL; const base = (k) => (faixas - 1 - Math.floor(k / porFaixa)) * FIL; // a faixa dos bits mais altos fica em cima
  const op = ['op0', 'op1', 'op2']; const C = (k) => (k === 0 ? op[0] : `C${k}`); const S = ['EN_SOMA', 'EN_SOMA', 'EN_E', 'EN_OU', 'EN_XOR', 'EN_NAO', 'EN_ESQ', 'EN_DIR'];
  const f0 = (faixas - 1) * FIL; // faixa de baixo: é nela que fica o comando

  for (let q = 0; q < faixas; q++) {
    const f = (faixas - 1 - q) * FIL; const de = q * porFaixa; const ate = Math.min(n, de + porFaixa) - 1;
    P.texto(f, 0, q === faixas - 1 ? `ULA DE ${n} BITS SÓ COM RELÉS` : `BITS ${ate} A ${de}`, { tamanho: 60, dy: -30 });
    if (q === faixas - 1 && faixas > 1) P.texto(f, 0, `BITS ${ate} A ${de}`, { tamanho: 40, dy: 34 });
    ['VISOR DO RESULTADO', 'RESULTADO (R) · desloca para a direita', 'SAÍDA: XOR, NÃO, desloca para a esquerda', 'SAÍDA: soma, E, OU', 'CONTAS: soma, E, OU', 'VAI-UM', 'A xor B (B invertido na subtração)', 'NÚMEROS A e B, bit a bit', 'ENTRADA: chaves hexadecimais'].forEach((t, i) => P.texto(f + i, -140, t, { tamanho: 26, alinhar: 'right' }));
  }

  // Comando: três chaves escolhem a operação; sete relés levam o Vcc à linha dela.
  P.texto(f0 + 3, 0, 'DECODIFICADOR DA OPERAÇÃO', { tamanho: 24, dy: -84, cor: '#cfd8dc' });
  _crArvore(rele, f0 + 3, 50, 130, [op[2], op[1], op[0]], 'VCC', (i) => S[i], 'operação');
  rele(f0 + 5, 50, { coil: op[0], com: 'VCC', nf: 'nC0' }, 'vem-um invertido', 'vem-um inv.');
  P.texto(f0 + 6, 0, 'op2 op1 op0', { tamanho: 26, dy: -40, cor: '#cfd8dc' });
  ['soma', 'subtrai (A − B)', 'E', 'OU', 'XOR', 'NÃO A', 'A ‹‹ 1', 'A ›› 1'].forEach((t, i) => P.texto(f0 + 6 + (i >> 2 ? 1 : 0), (i % 4) * 245, `${(i >> 2) & 1}${(i >> 1) & 1}${i & 1}  ${t}`, { tamanho: 26, cor: '#e8a33d', dy: i < 4 ? 20 : -30 }));
  P.texto(f0 + 8, 0, 'OPERAÇÃO', { tamanho: 28, dy: -56 }); [2, 1, 0].forEach((j, i) => P.chaveV(f0 + 8, 60 + i * 200, 'VCC', op[j], `op${j}`, { tamanho: 28 }));
  S.forEach((s, i) => P.preferir(s, 960 + i * 10, 0)); P.preferir(op[0], 1050, 0);

  for (let k = 0; k < n; k++) {
    const x = xBit(k); const f = base(k); const a = `A${k}`; const b = `B${k}`; const q = `P${k}`; const d = `R${k}`;
    P.texto(P.led(f + 1, x + 60, d, _EX.ledVerde, `Resultado ${k}`), x + 90, `R${k}`, { tamanho: 30, cor: '#69f0ae', dy: -8 });
    if (k < n - 1) rele(f + 1, x + 310, { coil: 'EN_DIR', com: d, na: `A${k + 1}` }, `›› ${k}`, '››');
    rele(f + 2, x + 50, { coil: 'EN_XOR', com: d, na: q }, `XOR ${k}`, 'XOR'); rele(f + 2, x + 180, { coil: 'EN_NAO', com: d, na: `nA${k}` }, `NÃO ${k}`, 'NÃO'); if (k > 0) rele(f + 2, x + 310, { coil: 'EN_ESQ', com: d, na: `A${k - 1}` }, `‹‹ ${k}`, '‹‹');
    rele(f + 3, x + 50, { coil: 'EN_SOMA', com: d, na: `S${k}` }, `soma ${k} → R`, 'soma'); rele(f + 3, x + 180, { coil: 'EN_E', com: d, na: `E${k}` }, `E ${k} → R`, 'E'); rele(f + 3, x + 310, { coil: 'EN_OU', com: d, na: `OU${k}` }, `OU ${k} → R`, 'OU');
    rele(f + 4, x + 50, { coil: q, com: `S${k}`, nf: C(k), na: `nC${k}` }, `soma ${k}`, 'soma'); rele(f + 4, x + 180, { coil: a, com: b, na: `E${k}` }, `A${k} e B${k}`, 'A e B'); rele(f + 4, x + 310, { coil: a, com: `OU${k}`, nf: b, na: 'VCC' }, `A${k} ou B${k}`, 'A ou B');
    rele(f + 5, x + 50, { coil: a, com: 'VCC', nf: `nA${k}` }, `não A${k}`, 'não A'); rele(f + 5, x + 180, { coil: q, com: C(k + 1), nf: a, na: C(k) }, `vai-um ${k}`, 'vai-um'); if (k < n - 1) rele(f + 5, x + 310, { coil: q, com: `nC${k + 1}`, nf: `nA${k}`, na: `nC${k}` }, `vai-um ${k} invertido`, 'vai-um inv.');
    rele(f + 6, x + 50, { coil: op[0], com: `X${k}`, nf: b, na: `nB${k}` }, `B${k} ou não B${k}`, 'B ou não'); rele(f + 6, x + 180, { coil: op[0], com: `nX${k}`, nf: `nB${k}`, na: b }, `não B${k} ou B${k}`, 'inverso'); rele(f + 6, x + 310, { coil: a, com: q, nf: `X${k}`, na: `nX${k}` }, `A${k} xor B${k}`, 'A xor B');
    P.texto(P.led(f + 7, x + 50, a, null, `A${k}`), x + 76, a, { tamanho: 24, cor: '#ff8a80', dy: -8 }); P.texto(P.led(f + 7, x + 160, b, _EX.ledAmbar, `B${k}`), x + 186, b, { tamanho: 24, cor: '#ffca28', dy: -8 }); rele(f + 7, x + 310, { coil: b, com: 'VCC', nf: `nB${k}` }, `não B${k}`, 'não B');
    P.preferir(d, x + 440, 0);
  }
  for (let j = 0; j * 4 < n; j++) { // grupos de 4 bits: um dígito de cada número e do resultado
    const bits = [3, 2, 1, 0].map((i) => 4 * j + i).filter((k) => k < n); const f = base(4 * j); const x = xBit(bits[0]) + (bits.length * CEL) / 2; const rede = (r) => Object.fromEntries(bits.map((k) => [`b${k % 4}`, `${r}${k}`]));
    P.texto(P.peca(f, _EX.visorHex, x, rede('R'), { nome: `Visor ${j}` }), x + 60, `dígito ${j}`, { tamanho: 24, cor: '#69f0ae' });
    if (bits.length === 4) { [['A', -400, '#ff8a80'], ['B', 300, '#ffca28']].forEach(([r, dx, cor]) => P.texto(P.peca(f + 8, _EX.chaveHex, x + dx, { ...rede(r), c: 'VCC' }, { nome: `${r} dígito ${j}`, estado: { valor: 0 } }), x + dx + 55, `${r}, dígito ${j}`, { tamanho: 28, cor })); } else for (const k of bits) { P.chaveV(f + 8, xBit(k) + 60, 'VCC', `A${k}`, `A${k}`, { tamanho: 28 }); P.chaveV(f + 8, xBit(k) + 180, 'VCC', `B${k}`, `B${k}`, { tamanho: 28 }); }
  }
  P.texto(P.led(1, X - 330, C(n), _EX.ledAmbar, 'Vai-um'), X - 304, 'vai-um final', { tamanho: 24, dy: -8 });
  return P.montar({ tensao: 12 });
}

/** Dois semáforos num cruzamento: o motor com tambor marca 8 passos por volta e a matriz de diodos diz que luzes cada passo acende. */
function gerarSemaforo() {
  const P = _exPlanta(); P.zona(0, 1100);
  const passos = [['Vd1', 'Vm2'], ['Vd1', 'Vm2'], ['Vd1', 'Vm2'], ['Am1', 'Vm2'], ['Vm1', 'Vd2'], ['Vm1', 'Vd2'], ['Vm1', 'Vd2'], ['Vm1', 'Am2']];
  const cor = { Vm: _EX.ledVermelho, Am: _EX.ledAmbar, Vd: _EX.ledVerde };
  P.texto(0, 0, 'SEMÁFORO: motor com tambor + matriz de diodos', { tamanho: 32, dy: -30 });
  ['1', '2'].forEach((rua, i) => { P.texto(1, 100 + i * 520, `Rua ${rua}`, { tamanho: 28 }); ['Vm', 'Am', 'Vd'].forEach((c, j) => P.led(1, 250 + i * 520 + j * 70, c + rua, cor[c], c + rua)); });
  passos.forEach((ls, i) => ls.forEach((l, j) => P.diodoV(2, 330 + i * 90 + j * 34, `P${i + 1}`, l, true)));
  const saidas = {}; passos.forEach((_, i) => { saidas[`s${i + 1}`] = `P${i + 1}`; });
  P.chaveV(3, 60, 'VCC', 'LIGADO', 'Ligar', { on: true }); P.peca(3, _EX.tambor8, 620, { m1: 'LIGADO', m2: 'GND', c: 'VCC', ...saidas }, { nome: 'Tambor', alinhar: 'centro', campos: { sourceOverride: { freq: 0.1 } } });
  return P.montar({ tensao: 12 });
}

/** O motor com came como oscilador: a cada volta fecha um contato e depois o outro. Um relé multiplica o sinal; o osciloscópio mostra. */
function gerarMotorOscilador() {
  const P = _exPlanta(); P.zona(0, 1150);
  P.texto(0, 0, 'OSCILADOR COM MOTOR: o came fecha NA na primeira meia volta e NF na segunda', { tamanho: 26, dy: -40 });
  P.texto(0, 0, 'A velocidade acompanha a tensão: mude o Vcc para 6 V e ele pulsa na metade do ritmo.', { tamanho: 20, cor: '#cfd8dc' });
  P.chaveV(2, 50, 'VCC', 'LIGADO', 'Ligar', { on: true }); P.peca(2, _EX.came, 300, { motorA: 'LIGADO', motorB: 'GND', common: 'VCC', na: 'A', nf: 'B' }, { nome: 'Motor' });
  P.texto(P.led(1, 450, 'A', _EX.ledVermelho, 'NA'), 478, 'NA', { dy: -8 }); P.texto(P.led(1, 560, 'B', _EX.ledVerde, 'NF'), 588, 'NF', { dy: -8 });
  P.rele(2, 560, { coil: 'A', com: 'VCC', na: 'L1', nf: 'L2' }, 'Relé'); [['L1', 680], ['L2', 780]].forEach(([r, x]) => P.peca(1, _EX.lampada, x, { a: r, b: 'GND' }, { nome: r }));
  P.osciloscopio(2, 800, 'A', 'GND', 'contato NA');
  return P.montar({ tensao: 12 });
}

/** O oscilador mais simples com um relé: ele corta a própria alimentação; o capacitor dá o ritmo. */
function gerarReleOscilador() {
  const P = _exPlanta(); P.zona(0, 900);
  P.texto(0, 0, 'RELÉ OSCILADOR: o contato NF alimenta a própria bobina', { tamanho: 26, dy: -40 });
  P.texto(0, 0, 'Ao armar, o relé se desliga; o capacitor (1000 µF) segura a bobina por um tempo antes de ela soltar.', { tamanho: 18, cor: '#cfd8dc' });
  P.chaveV(1, 50, 'VCC', 'LIGADO', 'Ligar', { on: true }); P.rele(1, 260, { coil: 'BOBINA', com: 'LIGADO', nf: 'CARGA', na: 'LED' }, 'Relé'); P.resistorV(1, 390, 'CARGA', 'BOBINA', 47, '47 Ω');
  P.capacitorV(1, 490, 'BOBINA', 'GND', 0.001, '1000 µF'); P.led(1, 640, 'LED', _EX.ledVermelho, 'LED'); P.osciloscopio(1, 760, 'BOBINA', 'GND', '');
  return P.montar({ tensao: 12 });
}

/** Carga e descarga de um capacitor por um resistor, vistas no osciloscópio. */
function gerarRC() {
  const P = _exPlanta(); P.zona(0, 900);
  P.texto(0, 0, 'CIRCUITO RC: τ = R·C = 1 kΩ × 100 µF = 0,1 s', { tamanho: 28, dy: -40 }); P.texto(0, 0, 'A cada meia onda o capacitor carrega 63% em 0,1 s e quase tudo em 0,5 s.', { tamanho: 20, cor: '#cfd8dc' });
  P.osciloscopio(1, 160, 'ENTRADA', 'GND', 'entrada'); P.osciloscopio(1, 560, 'SAIDA', 'GND', 'capacitor');
  P.fonteV(2, 60, _EX.quadrada, 'ENTRADA', 'GND', 5, 1, '5 V · 1 Hz'); P.resistorV(2, 330, 'ENTRADA', 'SAIDA', 1000, '1 kΩ'); P.capacitorV(2, 560, 'SAIDA', 'GND', 0.0001, '100 µF');
  return P.montar({ tensao: 5 });
}

/** Retificador de onda completa com filtro: quatro diodos, um capacitor e a carga. */
function gerarPonteRetificadora() {
  const P = _exPlanta(); P.zona(0, 1150);
  P.texto(0, 0, 'PONTE RETIFICADORA: CA → CC', { tamanho: 28, dy: -40 }); P.texto(0, 0, 'Ligue o filtro para ver o capacitor segurar a tensão entre um pico e outro.', { tamanho: 20, cor: '#cfd8dc' });
  P.osciloscopio(1, 160, 'CA1', 'CA2', 'entrada (CA)'); P.osciloscopio(1, 640, 'MAIS', 'GND', 'na carga');
  P.fonteV(3, 60, _EX.ca, 'CA1', 'CA2', 12, 1, '12 V · 1 Hz');
  P.diodoV(2, 330, 'CA1', 'MAIS', true); P.diodoV(2, 420, 'CA2', 'MAIS', true); P.diodoV(3, 330, 'GND', 'CA1', true); P.diodoV(3, 420, 'GND', 'CA2', true);
  P.chaveV(2, 560, 'MAIS', 'FILTRO', 'Filtro', { on: false }); P.capacitorV(3, 560, 'FILTRO', 'GND', 0.001, '1000 µF'); P.resistorV(3, 760, 'MAIS', 'GND', 1000, 'carga 1 kΩ');
  P.peca(3, _EX.voltimetro, 980, { t1: 'MAIS', t2: 'GND' }, { nome: 'Voltímetro' });
  return P.montar({ tensao: 12 });
}

const _GERADORES = {
  'computador-reles': gerarComputadorReles, 'banco-registradores': gerarBancoRegistradores, 'registradores-barramento': gerarRegistradoresBarramento, 'ula-reles': gerarUlaReles,
  semaforo: gerarSemaforo, 'motor-oscilador': gerarMotorOscilador, 'rele-oscilador': gerarReleOscilador, rc: gerarRC, 'ponte-retificadora': gerarPonteRetificadora,
};

/** Se "data" for um arquivo de exemplo gerado, devolve a sessão montada; senão, devolve "data" como veio. */
function expandirSessaoGerada(data) {
  if (!data || data.formato !== 'rele-gerador') return data;
  const g = _GERADORES[data.gerador]; if (!g) throw new Error(`gerador de exemplo desconhecido: ${data.gerador}`);
  return { ...g(data.parametros || {}), simular: true }; // já abre funcionando
}

/** Confere os exemplos: fios amontoados e, na ULA e no banco de registradores, o funcionamento. Usado nos autotestes. */
function testarExemplosGerados() {
  const saida = [];
  const anota = (nome, erros) => saida.push({ nome, ok: erros.length === 0, erros });
  for (const [nome, par] of [['semaforo'], ['motor-oscilador'], ['rele-oscilador'], ['rc'], ['ponte-retificadora'], ['ula-reles', { bits: 4 }], ['banco-registradores', { linhas: 3 }], ['registradores-barramento', { colunas: 2, linhas: 3 }], ['computador-reles', {}]]) {
    const s = _GERADORES[nome](par || {}); const c = conferirPlanta(s); anota(`fios de "${nome}"`, c.sobrepostos + c.sobrePecas ? [`${c.sobrepostos} trechos sobrepostos, ${c.sobrePecas} sobre peças`] : []);
  }
  const fora = (s) => {
    const objetos = objetosDaSessao(s); const nome = new Map(objetos.filter((o) => o.instanceLabel).map((o) => [o.instanceLabel, o])); const eng = { objects: objetos, simulationActive: true, _simDirty: true }; const sim = new CircuitSimulator();
    return { liga: (n, on) => { nome.get(n).logicState = { on: !!on }; eng._simDirty = true; }, valor: (n, v) => { nome.get(n).logicState = { valor: v }; eng._simDirty = true; }, le: (n) => (nome.get(n).logicState && nome.get(n).logicState.on ? 1 : 0), passa: (k) => { for (let i = 0; i < k; i++) sim._stepOnce(1 / 60, eng); }, nome };
  };
  for (const [n, casos] of [[4, 0], [8, 24], [16, 16], [32, 10], [64, 6]]) { // ULA: com 4 bits, todas as entradas; nas maiores, casos-limite e sorteados
    const s = gerarUlaReles({ bits: n }); const u = fora(s); const erros = []; const M = 1n << BigInt(n); const lista = [];
    const certo = [(a, b) => (a + b) % M, (a, b) => (a - b + M) % M, (a, b) => a & b, (a, b) => a | b, (a, b) => a ^ b, (a) => M - 1n - a, (a) => (a * 2n) % M, (a) => a >> 1n];
    if (!casos) for (let i = 0; i < 256; i++) lista.push([BigInt(i >> 4), BigInt(i & 15)]); else {
      lista.push([M - 1n, 1n], [0n, 1n], [M - 1n, M - 1n]); let z = 12345; const r = () => { z = (z * 1103515245 + 12345) % 2147483648; return BigInt(z >> 8) & 255n; };
      while (lista.length < casos) lista.push([0, 1].map(() => { let v = 0n; for (let i = 0; i < n; i += 8) v = (v << 8n) | r(); return v % M; }));
    }
    for (let o = 0; o < 8 && erros.length < 4; o++) {
      for (let j = 0; j < 3; j++) u.liga(`op${j}`, (o >> j) & 1);
      for (const [a, b] of lista) {
        for (let j = 0; j * 4 < n; j++) { u.valor(`A dígito ${j}`, Number((a >> BigInt(4 * j)) & 15n)); u.valor(`B dígito ${j}`, Number((b >> BigInt(4 * j)) & 15n)); }
        u.passa(14); let v = 0n; let visor = 0n; for (let k = 0; k < n; k++) v += BigInt(u.le(`Resultado ${k}`)) << BigInt(k); for (let j = 0; j * 4 < n; j++) visor += BigInt(u.nome.get(`Visor ${j}`).logicState.valor) << BigInt(4 * j);
        if (v !== certo[o](a, b) || visor !== v) { erros.push(`operação ${o}: ${a}, ${b} deu ${v} (certo ${certo[o](a, b)}; visor ${visor})`); if (erros.length > 3) break; }
      }
    }
    const c = conferirPlanta(s); if (c.sobrepostos + c.sobrePecas) erros.push(`${c.sobrepostos} trechos sobrepostos, ${c.sobrePecas} sobre peças`);
    anota(`ULA de ${n} bits: 8 operações × ${lista.length} pares de números`, erros);
  }
  { // registradores do reg3.4: gravar, guardar, ler, copiar e apagar
    const s = gerarBancoRegistradores({ linhas: 3 }); s.placed.filter((p) => /^(Gravar|Ler|Reset)$/.test(p.instanceLabel || '')).forEach((p, i) => { p.instanceLabel += Math.floor(i / 3); });
    const u = fora(s); const erros = []; const reg = (r) => { let v = 0; for (let k = 0; k < 8; k++) v += u.le(`R${r} bit ${k}`) << k; return v; }; const bus = () => { let v = 0; for (let k = 0; k < 8; k++) v += u.le(`Barramento ${k}`) << k; return v; };
    const dado = (v) => { for (let k = 0; k < 8; k++) u.liga(`D${k}`, (v >> k) & 1); }; const grava = (r, v) => { dado(v); u.liga(`Gravar${r}`, 1); u.passa(40); u.liga(`Gravar${r}`, 0); u.passa(20); dado(0); u.passa(20); };
    const esp = (o, a, b) => { if (a !== b) erros.push(`${o}: ${a} (certo ${b})`); };
    grava(0, 0xA5); grava(1, 0x3C); esp('R0 guardou', reg(0), 0xA5); esp('R1 guardou', reg(1), 0x3C); esp('barramento solto', bus(), 0);
    u.liga('Ler0', 1); u.passa(20); esp('R0 no barramento', bus(), 0xA5); u.liga('Gravar2', 1); u.passa(40); u.liga('Gravar2', 0); u.passa(20); u.liga('Ler0', 0); u.passa(20); esp('R2 copiou R0', reg(2), 0xA5);
    grava(0, 0x0F); esp('R0 regravado (os bits velhos somem)', reg(0), 0x0F); u.liga('Reset1', 1); u.passa(60); esp('R1 apagado', reg(1), 0); esp('R0 não mudou', reg(0), 0x0F);
    anota('registradores: gravar, guardar, ler, copiar e apagar', erros);
  }
  { // painel do computador: programar à mão, um passo de cada vez, rodar, parar no HLT e recomeçar
    const s = gerarComputadorReles({ rodar: false, programa: ['HLT'] }); const u = fora(s); const erros = []; const esp = (o, a, b) => { if (a !== b) erros.push(`${o}: ${a} (certo ${b})`); };
    const reg = (r, b) => { let v = 0; for (let k = 0; k < b; k++) if (u.nome.get(`${r}${k} memória`).logicState.armProgress === 1) v += 2 ** k; return v; };
    const dado = (v) => { for (let k = 0; k < 8; k++) u.liga(`Dado ${k}`, (v >> k) & 1); }; const poe = (end, v) => { dado(end); u.liga('Gravar endereço', 1); u.passa(40); dado(v); u.liga('Gravar dado', 1); u.passa(40); dado(0); u.passa(5); };
    u.passa(10); const { palavras } = montarProgramaReles(['LDA x', 'ADD y', 'OUT', 'HLT', 'x: 25', 'y: 17'], 4); palavras.slice(0, 6).forEach((p, i) => poe(i, p));
    dado(4); u.liga('Gravar endereço', 1); u.passa(40); dado(0); u.liga('Ler memória', 1); u.passa(20); let bus = 0; for (let k = 0; k < 8; k++) bus += u.le(`Barramento ${k}`) * 2 ** k; esp('palavra 4 lida no barramento', bus, 25); u.liga('Ler memória', 0);
    u.liga('Reset', 1); u.passa(40); u.liga('Passo', 1); u.passa(110); esp('A depois de um passo', reg('A', 8), 25); esp('PC depois de um passo', reg('P', 4), 1);
    u.liga('Rodar', 1); u.passa(500); esp('25 + 17', reg('O', 8), 42); esp('parou no HLT', u.le('parado (HLT)'), 1);
    u.liga('Reset', 1); u.passa(30); esp('o Reset solta o HLT', u.le('parado (HLT)'), 0); u.passa(500); esp('rodou de novo até o HLT', u.le('parado (HLT)'), 1); esp('e com o mesmo resultado', reg('O', 8), 42);
    anota('computador a relés: painel (gravar, ler, Passo, Rodar, HLT, Reset)', erros);
  }
  const c = testarComputadorReles({}, 9); anota('computador a relés: 9 instruções iguais às do interpretador', c.erros);
  const prog = ['LDI 9', 'STA x', 'SHL', 'SUB x', 'AND m', 'OR x', 'XOR m', 'NOT', 'SHR', 'OUT', 'JZ 0', 'HLT', 'x: 0', 'm: 60'];
  const d = testarComputadorReles({ programa: prog }, 13); anota('computador a relés: todas as operações da ULA', d.erros);
  return saida;
}
