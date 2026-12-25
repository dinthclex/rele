/**
 * computador-reles.js — v0.195
 *
 * UM COMPUTADOR COMPLETO FEITO SÓ DE RELÉS, diodos, LEDs e um motor: memória
 * RAM, registradores, ULA, unidade de controle e display. Nada aqui "finge": o
 * gerador só diz onde fica cada peça e a que rede cada terminal se liga; quem
 * faz a conta é o motor elétrico do app, contato por contato. A posição das
 * peças e os fios saem da planta automática (planta.js).
 *
 * É a arquitetura clássica de um barramento só (tipo SAP-1). Com n bits de
 * endereço (padrão 4): 2^n palavras de W = n + 4 bits — os 4 de cima são a
 * instrução, os n de baixo o operando.
 *
 * BIT DE REGISTRADOR (o mesmo do exemplo reg3.4): dois relés.
 *   acesso   bobina na linha ACC do registrador; liga o bit ao barramento.
 *   memória  bobina e comum no próprio bit, NA na linha HOLD: uma vez armado,
 *            segura a si mesmo. Tirar a tensão da linha HOLD apaga o registrador.
 * Copiar X para Y é: CLR_Y (apaga Y), depois ACC_X e ACC_Y juntos (o bit passa
 * de X para o barramento e dele para Y). Por isso cada tempo do relógio tem duas
 * janelas, "a" (apagar) e "b" (transferir), que se sobrepõem um pouco.
 *
 * RELÓGIO: um motor com tambor de cames (6 tempos por volta; uma volta = uma
 * instrução). A came "P" mantém o motor ligado até completar a volta.
 *   T1  MAR ← PC          PC2 ← PC + 1
 *   T2  IR ← RAM[MAR]     PC ← PC2
 *   T3  MAR ← operando
 *   T4  executa (LDA, LDI, STA, OUT, JMP, JZ, HLT) ou, nas da ULA, B ← RAM[MAR]
 *   T5  R ← ULA(A, B)     (só instruções da ULA)
 *   T6  A ← R             (só instruções da ULA)
 *
 * UNIDADE DE CONTROLE: árvores de relés decodificam a instrução e uma matriz de
 * diodos diz que linhas de controle cada tempo/instrução aciona (CR_MATRIZ).
 */

const CR_INSTRUCOES = ['NOP', 'LDA', 'LDI', 'STA', 'OUT', 'JMP', 'JZ', 'HLT', 'ADD', 'SUB', 'AND', 'OR', 'XOR', 'NOT', 'SHL', 'SHR'];
const CR_SEM_OPERANDO = new Set(['NOP', 'OUT', 'HLT', 'NOT', 'SHL', 'SHR']);

/** Linha da matriz (tempo ou instrução) → linhas de controle que ela aciona. Registradores: M = MAR, P = PC, N = PC2, I = IR (IH instrução, IL operando), O = saída. */
const CR_MATRIZ = {
  T1a: ['CLR_M', 'CLR_N'], T1b: ['ACC_P', 'ACC_M', 'ACC_N'],
  T2a: ['CLR_I', 'CLR_P'], T2b: ['EN_RAM', 'ACC_IH', 'ACC_IL', 'PORTA_P'],
  T3a: ['CLR_M'], T3b: ['ACC_IL', 'ACC_M'],
  LDAa: ['CLR_A'], LDAb: ['EN_RAM', 'ACC_A'],
  LDIa: ['CLR_A'], LDIb: ['ACC_IL', 'ACC_A'],
  STAa: ['CLR_RAM'], STAb: ['ACC_A', 'EN_RAM'],
  OUTa: ['CLR_O'], OUTb: ['ACC_A', 'ACC_O'],
  JMPa: ['CLR_P'], JMPb: ['ACC_IL', 'ACC_P'],
  HLTb: ['HLT'],
  ULA4a: ['CLR_B'], ULA4b: ['EN_RAM', 'ACC_B'],
  ULA5a: ['CLR_R'], ULA5b: ['ACC_R'],
  ULA6a: ['CLR_A'], ULA6b: ['ACC_R', 'ACC_A'],
  RESET: ['CLR_P'],
  ENDa: ['CLR_M'], ENDb: ['ACC_M'], // painel: gravar endereço
  DADOa: ['CLR_RAM'], DADOb: ['EN_RAM'], // painel: gravar dado
  LER: ['EN_RAM'], // painel: ler a memória
};
const CR_CONTROLES = ['CLR_M', 'ACC_M', 'CLR_P', 'ACC_P', 'PORTA_P', 'CLR_N', 'ACC_N', 'CLR_I', 'ACC_IH', 'ACC_IL', 'CLR_RAM', 'EN_RAM', 'CLR_A', 'ACC_A', 'CLR_B', 'ACC_B', 'CLR_R', 'ACC_R', 'CLR_O', 'ACC_O'];

/** Segmentos (a..g) acesos em cada dígito hexadecimal. */
const CR_SEGMENTOS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg', 'abcefg', 'cdefg', 'adef', 'bcdeg', 'adefg', 'aefg'];

/** Fibonacci no display: 1, 1, 2, 3, 5, 8, D, 15... (hexadecimal). */
const CR_FIBONACCI = ['inicio: LDA b', 'OUT', 'STA t', 'ADD a', 'STA b', 'LDA t', 'STA a', 'JMP inicio', 'a: 0', 'b: 1', 't: 0'];

/**
 * Montador: cada linha é "[rótulo:] INSTRUÇÃO [operando]" ou "[rótulo:] número".
 * O operando é um endereço, um número (LDI) ou um rótulo. Devolve { palavras, textos }.
 */
function montarProgramaReles(linhas, n) {
  const tam = 2 ** n; const W = n + 4; const rotulos = new Map();
  const itens = linhas.map((l) => String(l).split(';')[0].trim()).filter(Boolean).map((l, i) => {
    const m = /^(?:([A-Za-z_]\w*)\s*:)?\s*(.*)$/.exec(l); if (m[1]) rotulos.set(m[1].toLowerCase(), i);
    return m[2].trim().split(/\s+/);
  });
  if (itens.length > tam) throw new Error(`o programa tem ${itens.length} palavras e a memória, ${tam}`);
  const valor = (t) => { const v = rotulos.has(String(t).toLowerCase()) ? rotulos.get(t.toLowerCase()) : Number(t); if (!Number.isInteger(v)) throw new Error(`operando desconhecido: "${t}"`); return v; };
  const palavras = new Array(tam).fill(0); const textos = new Array(tam).fill('');
  itens.forEach(([a, b], i) => {
    const op = CR_INSTRUCOES.indexOf(a.toUpperCase());
    if (op < 0) { const v = valor(a); palavras[i] = ((v % 2 ** W) + 2 ** W) % 2 ** W; textos[i] = `${v}`; return; }
    if (b === undefined && !CR_SEM_OPERANDO.has(CR_INSTRUCOES[op])) throw new Error(`falta o operando em "${a}"`);
    const x = b === undefined ? 0 : valor(b); if (x < 0 || x >= tam) throw new Error(`"${a} ${b}": o operando vai de 0 a ${tam - 1}`);
    palavras[i] = op * tam + x; textos[i] = CR_INSTRUCOES[op] + (CR_SEM_OPERANDO.has(CR_INSTRUCOES[op]) ? '' : ` ${x}`);
  });
  return { palavras, textos };
}

/** O que o computador deveria fazer: roda o programa em JavaScript. Referência dos autotestes. */
function interpretarProgramaReles(palavras, n, instrucoes) {
  const W = n + 4; const T = 2 ** W; const tam = 2 ** n; const mem = palavras.slice(); let A = 0; let pc = 0; const saidas = []; let parou = false; let feitas = 0;
  while (feitas < instrucoes && !parou) {
    const p = mem[pc]; const op = CR_INSTRUCOES[Math.floor(p / tam)]; const x = p % tam; pc = (pc + 1) % tam; feitas++;
    if (op === 'LDA') A = mem[x]; else if (op === 'LDI') A = x; else if (op === 'STA') mem[x] = A; else if (op === 'OUT') saidas.push(A);
    else if (op === 'JMP') pc = x; else if (op === 'JZ') { if (A === 0) pc = x; } else if (op === 'HLT') parou = true;
    else if (op === 'ADD') A = (A + mem[x]) % T; else if (op === 'SUB') A = (A - mem[x] + T) % T;
    else if (op === 'AND') A = Number(BigInt(A) & BigInt(mem[x])); else if (op === 'OR') A = Number(BigInt(A) | BigInt(mem[x])); else if (op === 'XOR') A = Number(BigInt(A) ^ BigInt(mem[x]));
    else if (op === 'NOT') A = T - 1 - A; else if (op === 'SHL') A = (A * 2) % T; else if (op === 'SHR') A = Math.floor(A / 2);
  }
  return { A, pc, mem, saidas, parou, feitas };
}

/** Árvore de decodificação na fileira "fil": 2^bits.length − 1 relés em ordem, do bit mais alto (raiz) ao mais baixo. "folha(i)" dá a rede de cada saída (ou null). */
function _crArvore(rele, fil, x, passo, bits, raiz, folha, nome) {
  const nb = bits.length; const usada = (j, i) => { const t = 2 ** (nb - j); for (let k = i * t; k < (i + 1) * t; k++) if (folha(k)) return true; return false; };
  const rede = (j, i) => (j === 0 ? raiz : j === nb ? folha(i) : (usada(j, i) ? `${nome}.${j}.${i}` : null));
  for (let j = 0; j < nb; j++) {
    for (let i = 0; i < 2 ** j; i++) {
      if (!usada(j, i)) continue;
      const pos = (2 * i + 1) * 2 ** (nb - 1 - j) - 1;
      rele(fil, x + pos * passo, { coil: bits[j], com: rede(j, i), nf: rede(j + 1, 2 * i), na: rede(j + 1, 2 * i + 1) }, `${nome} nível ${j + 1}`, `testa ${bits[j]}`);
    }
  }
}

/**
 * Monta a sessão do computador. parametros: enderecos (n, 2 a 8), programa
 * (linhas de montarProgramaReles), rodar (chave "Rodar" já ligada), colunasRam.
 */
function gerarComputadorReles(parametros) {
  const par = parametros || {}; const n = Math.max(2, Math.min(8, par.enderecos || 4)); const W = n + 4; const tam = 2 ** n;
  const { palavras, textos } = montarProgramaReles(par.programa || CR_FIBONACCI, n);
  const colunas = par.colunasRam || (n <= 5 ? 1 : n === 6 ? 2 : 4); const m = n - Math.log2(colunas); const porColuna = 2 ** m; // 2^m palavras em cada coluna da memória
  const P = new Planta(); const CEL = 450; const X = 540; const LARG = X + W * CEL; // calha de controle à esquerda, uma célula por bit
  const xBit = (k) => X + (W - 1 - k) * CEL;
  P.zona(0, LARG);
  const RELE = { relayOverride: { activationMs: 16 } }; const GRAVADO = { relayOverride: { activationMs: 16, startOn: true } };
  const legendas = par.legendas !== false && n <= 5; // com milhares de relés, uma legenda em cada um só pesaria
  // Legenda em cima de cada relé: a que for dada ou o próprio nome, sem o que a fileira e a coluna já dizem.
  const curta = (nome) => nome.replace(/^\[\d+\] bit \d+ |^palavra \d+: |^[A-Z]\d* (?=acesso|memória)|^[A-Z]: /, '').replace(/ → barramento.*/, '');
  const rele = (fil, x, { coil, com, na, nf }, nome, legenda, um) => P.peca(fil, PLANTA_IDS.rele, x, { coilA: coil, coilB: 'GND', common: com, na, nf }, { nome, legenda: legendas ? legenda || curta(nome) : null, campos: um ? GRAVADO : RELE });
  const led = (fil, x, rede, cor, nome) => P.peca(fil, cor || PLANTA_IDS.ledVermelho, x, { anode: rede, cathode: 'GND' }, { nome });
  const ledEmCima = (fil, x, rede, cor, nome) => P.peca(fil, cor || PLANTA_IDS.ledVermelho, x, { anode: rede, cathode: 'GND' }, { nome, giro: 2 });
  const diodo = (fil, x, de, para) => P.peca(fil, PLANTA_IDS.diodo, x, { anodo: de, catodo: para }, { giro: 3, nome: `${de} → ${para}` }); // corrente de baixo para cima
  const titulo = (fil, texto) => P.texto(fil, -140, texto, { tamanho: 34, alinhar: 'right' });

  // Fileiras, de cima para baixo.
  const F = { display: 0, matrizDisplay: 1, decodDisplay: 2, O: 3, R: 4, ula: 5, A: 10, B: 11, I: 12, M: 13, P: 14, N: 15, inc: 16, leds: 17, matriz: 18, relogio: 19, painel: 20 };
  const D = (k) => `D${k}`; const bit = (reg, k) => `${reg}${k}`;
  const op = [0, 1, 2, 3].map((j) => bit('I', n + j)); // bits da instrução, do mais baixo ao mais alto

  // ---- Registradores ----
  const guarda = (fil, reg) => rele(fil, 330, { coil: `CLR_${reg}`, com: 'VCC', nf: `HOLD_${reg}` }, `${reg}: apagar`); // CLR abre a linha HOLD
  const memoria = (fil, x, reg, k) => { rele(fil, x, { coil: bit(reg, k), com: bit(reg, k), na: `HOLD_${reg}` }, `${reg}${k} memória`); };
  const acesso = (fil, x, reg, k, linha, rede) => rele(fil, x, { coil: linha, com: bit(reg, k), na: rede || D(k) }, `${reg}${k} acesso`);
  for (const reg of ['O', 'A', 'B', 'I']) {
    guarda(F[reg], reg);
    for (let k = 0; k < W; k++) {
      acesso(F[reg], xBit(k) + 50, reg, k, reg === 'I' ? (k < n ? 'ACC_IL' : 'ACC_IH') : `ACC_${reg}`); memoria(F[reg], xBit(k) + 180, reg, k);
      led(F[reg], xBit(k) + 280, bit(reg, k), reg === 'O' ? PLANTA_IDS.ledVerde : null);
    }
  }
  titulo(F.O, 'SAÍDA'); titulo(F.A, 'REGISTRADOR A'); titulo(F.B, 'REGISTRADOR B'); titulo(F.I, 'INSTRUÇÃO (IR)');

  // ---- ULA (17 relés por bit) e registrador R, onde o resultado espera ----
  // P = A xor X (X = B, ou B invertido na subtração); soma S = P xor vai-um. As duas polaridades do vai-um andam juntas, então a conta inteira
  // sai em poucos passos, sem esperar bit por bit.
  const [U1, U2, U3, U4, U5] = [F.ula + 4, F.ula + 3, F.ula + 2, F.ula + 1, F.ula]; guarda(F.R, 'R');
  const SUB = op[0]; const C = (k) => (k === 0 ? SUB : `C${k}`); const nC = (k) => `nC${k}`;
  rele(U2, 330, { coil: SUB, com: 'VCC', nf: nC(0) }, 'vem-um invertido', 'vem-um inv.');
  for (let k = 0; k < W; k++) {
    const x = xBit(k); const [a, b] = [bit('A', k), bit('B', k)]; const p = `XOR${k}`;
    rele(F.B, x + 370, { coil: b, com: 'VCC', nf: `nB${k}` }, `não B${k}`);
    rele(U1, x + 50, { coil: SUB, com: `X${k}`, nf: b, na: `nB${k}` }, `B${k} ou não B${k}`);
    rele(U1, x + 180, { coil: SUB, com: `nX${k}`, nf: `nB${k}`, na: b }, `não B${k} ou B${k}`);
    rele(U1, x + 310, { coil: a, com: p, nf: `X${k}`, na: `nX${k}` }, `A${k} xor`);
    rele(U2, x + 50, { coil: a, com: 'VCC', nf: `nA${k}` }, `não A${k}`);
    rele(U2, x + 180, { coil: p, com: C(k + 1), nf: a, na: C(k) }, `vai-um ${k}`);
    if (k < W - 1) rele(U2, x + 310, { coil: p, com: nC(k + 1), nf: `nA${k}`, na: nC(k) }, `vai-um ${k} invertido`, 'vai-um inv.');
    rele(U3, x + 50, { coil: p, com: `S${k}`, nf: C(k), na: nC(k) }, `soma ${k}`);
    rele(U3, x + 180, { coil: a, com: b, na: `E${k}` }, `A${k} e B${k}`);
    rele(U3, x + 310, { coil: a, com: `OU${k}`, nf: b, na: 'VCC' }, `A${k} ou B${k}`);
    rele(U4, x + 50, { coil: 'EN_SOMA', com: D(k), na: `S${k}` }, `soma ${k} → barramento`);
    rele(U4, x + 180, { coil: 'EN_E', com: D(k), na: `E${k}` }, `E ${k} → barramento`);
    rele(U4, x + 310, { coil: 'EN_OU', com: D(k), na: `OU${k}` }, `OU ${k} → barramento`);
    rele(U5, x + 50, { coil: 'EN_XOR', com: D(k), na: p }, `XOR ${k} → barramento`);
    rele(U5, x + 180, { coil: 'EN_NAO', com: D(k), na: `nA${k}` }, `NÃO ${k} → barramento`);
    if (k > 0) rele(U5, x + 310, { coil: 'EN_ESQ', com: D(k), na: bit('A', k - 1) }, `A${k - 1} → barramento ${k}`, '‹‹ esquerda');
    if (k < W - 1) rele(F.R, x + 370, { coil: 'EN_DIR', com: D(k), na: bit('A', k + 1) }, `A${k + 1} → barramento ${k}`, 'direita ››');
    acesso(F.R, x + 50, 'R', k, 'ACC_R'); memoria(F.R, x + 180, 'R', k); led(F.R, x + 280, bit('R', k));
    // A = 0? Uma corrente de contatos NF, um por bit.
    rele(F.A, x + 370, { coil: a, com: k === 0 ? 'VCC' : `zero${k}`, nf: k === W - 1 ? 'ZERO' : `zero${k + 1}` }, `A${k} é zero`);
  }
  titulo(F.R, 'RESULTADO (R)'); titulo(U5, 'ULA: XOR, NÃO, ‹‹, ››'); titulo(U4, 'ULA: escolha da saída'); titulo(U3, 'ULA: soma, E, OU'); titulo(U2, 'ULA: vai-um'); titulo(U1, 'ULA: A ⊕ B, soma/subtrai');

  // ---- MAR, PC, PC2 e o somador de 1 ----
  for (const reg of ['M', 'P', 'N']) guarda(F[reg], reg);
  for (let k = 0; k < n; k++) {
    const x = xBit(k);
    acesso(F.M, x + 50, 'M', k, 'ACC_M'); memoria(F.M, x + 180, 'M', k); led(F.M, x + 280, bit('M', k), PLANTA_IDS.ledAmbar);
    acesso(F.P, x + 50, 'P', k, 'ACC_P'); acesso(F.P, x + 180, 'P', k, 'PORTA_P', bit('N', k)); memoria(F.P, x + 310, 'P', k); led(F.P, x + 400, bit('P', k), PLANTA_IDS.ledAmbar);
    acesso(F.N, x + 50, 'N', k, 'ACC_N', k === 0 ? 'nP0' : `inc${k}`); memoria(F.N, x + 180, 'N', k); led(F.N, x + 280, bit('N', k), PLANTA_IDS.ledAmbar);
    rele(F.inc, x + 180, { coil: bit('P', k), com: 'VCC', nf: `nP${k}` }, `não PC${k}`);
    if (k === 0) continue;
    const vai = k === 1 ? 'P0' : `vai${k}`; // vai-um do PC + 1: todos os bits de baixo ligados
    rele(F.inc, x + 50, { coil: vai, com: `inc${k}`, nf: bit('P', k), na: `nP${k}` }, `PC${k} + 1`);
    if (k < n - 1) rele(F.N, x + 370, { coil: bit('P', k), com: vai, na: `vai${k + 1}` }, `vai-um do PC ${k}`);
  }
  titulo(F.M, 'ENDEREÇO (MAR)'); titulo(F.P, 'CONTADOR (PC)'); titulo(F.N, 'PRÓXIMO (PC2)'); titulo(F.inc, 'PC + 1');

  // ---- Unidade de controle: decodificadores (nas células dos bits de instrução, livres nestas fileiras) ----
  const cx = (i) => X + 50 + i * 130; const tresBits = [op[2], op[1], op[0]];
  const folhas = (s) => (i) => ({ 1: `LDA${s}`, 2: `LDI${s}`, 3: `STA${s}`, 4: `OUT${s}`, 5: `JMP${s}`, 6: `JZ${s}`, 7: s === 'b' ? 'HLTb' : null }[i] || null);
  [['a', F.M], ['b', F.P]].forEach(([s, fil]) => {
    rele(fil, cx(0), { coil: op[3], com: `T4${s}`, nf: `EXEC${s}`, na: `ULA4${s}` }, `T4${s}: comum ou ULA`);
    _crArvore(rele, fil, cx(1), 130, tresBits, `EXEC${s}`, folhas(s), `decodificador ${s}`);
    rele(fil, cx(8), { coil: 'ZERO', com: `JZ${s}`, na: `JMP${s}` }, `JZ${s}: só se A = 0`);
  });
  rele(F.P, cx(10), { coil: 'HLT', com: 'SEGURA', na: 'HLT' }, 'HLT: segura'); rele(F.P, cx(11), { coil: 'HLT', com: 'VCC', nf: 'LIGA' }, 'HLT: corta o motor');
  [['5a', 0], ['5b', 1], ['6a', 2], ['6b', 3]].forEach(([t, i]) => rele(F.N, cx(i), { coil: op[3], com: `T${t}`, na: `ULA${t}` }, `T${t}: só ULA`));
  _crArvore(rele, F.N, cx(4), 130, tresBits, 'ULA5b', (i) => ['EN_SOMA', 'EN_SOMA', 'EN_E', 'EN_OU', 'EN_XOR', 'EN_NAO', 'EN_ESQ', 'EN_DIR'][i], 'operação da ULA');

  // ---- Painel ----
  rele(F.inc, cx(0), { coil: 'RESET', com: 'SEGURA_R', na: 'RESET' }, 'Reset: segura até o fim da volta', 'segura Reset'); rele(F.inc, cx(1), { coil: 'RESET', com: 'VCC', nf: 'SEGURA' }, 'Reset: solta o HLT', 'solta HLT');
  rele(F.inc, cx(2), { coil: 'MOTOR', com: 'VCC', nf: 'PAINEL' }, 'painel só com o motor parado', 'libera painel');
  // Um toque no botão gera os dois pulsos na ordem certa: apaga (a), grava (b). Quatro relés em cascata dão o atraso.
  [['END', 3], ['DADO', 7]].forEach(([s, i]) => {
    rele(F.inc, cx(i), { coil: s, com: 'PAINEL', na: `${s}1` }, `${s}: atraso 1`); rele(F.inc, cx(i + 1), { coil: `${s}1`, com: 'PAINEL', na: `${s}b` }, `${s}: atraso 2`);
    rele(F.inc, cx(i + 2), { coil: `${s}b`, com: 'PAINEL', na: `${s}3` }, `${s}: atraso 3`); rele(F.inc, cx(i + 3), { coil: `${s}3`, com: s, nf: `${s}a` }, `${s}: apagar`);
  });

  // ---- Palavra de controle e matriz de diodos ----
  CR_CONTROLES.forEach((c, i) => { const x = 60 + i * Math.floor((LARG - 160) / CR_CONTROLES.length); P.texto(led(F.leds, x, c, PLANTA_IDS.ledAmbar, c), x + 26, c, { tamanho: 20, cor: '#ffca28', dy: -8 }); });
  titulo(F.leds, 'PALAVRA DE CONTROLE');
  let xd = 470; // à direita do tambor, cujas saídas sobem por ali
  for (const linha of Object.keys(CR_MATRIZ)) { for (const c of CR_MATRIZ[linha]) { diodo(F.matriz, xd, linha, c); xd += 30; } xd += 40; }
  titulo(F.matriz, 'MATRIZ DE DIODOS');

  // ---- Relógio e comando ----
  const tempos = {}; ['1a', '1b', '2a', '2b', '3a', '3b', '4a', '4b', '5a', '5b', '6a', '6b'].forEach((t, i) => { tempos[`s${i + 1}`] = `T${t}`; });
  // VOLTA (came "P") só cai no repouso: leva o motor até o fim da volta e segura o Reset até lá.
  P.peca(F.relogio, PLANTA_IDS.tambor, 230, { m1: 'MOTOR', m2: 'GND', c: 'VCC', p: 'VOLTA', ...tempos }, { nome: 'Relógio', alinhar: 'centro' });
  Object.values(tempos).forEach((t, i) => P.texto(ledEmCima(F.relogio, 480 + i * 75, t, null, t), 480 + i * 75, t, { tamanho: 18, dy: 34, alinhar: 'center' }));
  const yBotao = { tamanho: 24 }; const bt = (x, id, de, para, nome, on) => P.texto(P.peca(F.relogio, id, x, { a: de, b: para }, { giro: 1, nome, estado: on === undefined ? null : { on } }), x + 30, nome, yBotao);
  bt(1480, PLANTA_IDS.chave, 'LIGA', 'MOTOR', 'Rodar', par.rodar !== false); bt(1680, PLANTA_IDS.botao, 'LIGA', 'MOTOR', 'Passo'); bt(1880, PLANTA_IDS.botao, 'VCC', 'RESET', 'Reset');
  diodo(F.relogio, 2050, 'VOLTA', 'MOTOR'); diodo(F.relogio, 2090, 'VOLTA', 'SEGURA_R');
  [['MOTOR', 'rodando', PLANTA_IDS.ledVerde], ['HLT', 'parado (HLT)', null], ['ZERO', 'A = 0', PLANTA_IDS.ledAmbar], [C(W), 'vai-um', PLANTA_IDS.ledAmbar]].forEach(([r, t, cor], i) => P.texto(ledEmCima(F.relogio, 2200 + i * 230, r, cor, t), 2226 + i * 230, t, { ...yBotao, dy: 8 }));
  titulo(F.relogio, 'RELÓGIO E COMANDO');

  [['END', 'Gravar endereço', PLANTA_IDS.botao], ['DADO', 'Gravar dado', PLANTA_IDS.botao], ['LER', 'Ler memória', PLANTA_IDS.chave]].forEach(([rede, nome, id], i) => {
    const p = P.peca(F.painel, id, 50 + i * 175, { a: 'PAINEL', b: rede }, { giro: 1, nome, estado: id === PLANTA_IDS.chave ? { on: false } : null });
    nome.split(' ').forEach((t, j) => P.texto(p, 78 + i * 175, t, { tamanho: 20, dy: -12 + j * 24 }));
  });
  for (let k = 0; k < W; k++) {
    const x = xBit(k); P.peca(F.painel, PLANTA_IDS.chave, x + 60, { a: 'PAINEL', b: `chave${k}` }, { giro: 1, nome: `Dado ${k}`, estado: { on: false } }); diodo(F.painel, x + 120, `chave${k}`, D(k));
    P.texto(ledEmCima(F.painel, x + 200, D(k), PLANTA_IDS.ledVerde, `Barramento ${k}`), x + 230, `D${k}`, { tamanho: 30, cor: '#69f0ae', dy: 8 });
  }
  titulo(F.painel, 'PAINEL E BARRAMENTO');

  // ---- Display: a saída em hexadecimal ----
  const digitos = Math.ceil(W / 4); const vao = [LARG / 2 - digitos * 105 - 12, LARG / 2 + digitos * 105 + 12]; // embaixo dos dígitos não há diodos: os terminais deles descem ali
  let xDec = 40; let xDio = 20;
  for (let d = digitos - 1; d >= 0; d--) {
    const nb = Math.min(4, W - 4 * d); const bits = []; for (let j = nb - 1; j >= 0; j--) bits.push(bit('O', 4 * d + j));
    _crArvore(rele, F.decodDisplay, xDec + 50, 130, bits, 'VCC', (i) => `H${d}.${i}`, `dígito ${d}`); xDec += (2 ** nb - 1) * 130 + 40;
    for (let v = 0; v < 2 ** nb; v++) for (const s of CR_SEGMENTOS[v]) { if (xDio > vao[0] && xDio < vao[1]) xDio = vao[1]; diodo(F.matrizDisplay, xDio, `H${d}.${v}`, `${s}${d}`); xDio += 22; }
    const liga = { com: 'GND' }; for (const s of 'abcdefg') liga[s] = `${s}${d}`;
    P.peca(F.display, PLANTA_IDS.display, LARG / 2 + ((digitos - 1) / 2 - d) * 210, liga, { nome: `Dígito ${d}` });
  }
  titulo(F.decodDisplay, 'DECODIFICADOR'); titulo(F.matrizDisplay, 'DÍGITO → SEGMENTOS');
  P.texto(F.display, 0, `COMPUTADOR A RELÉS · ${tam} palavras de ${W} bits`, { tamanho: 70, dy: -40 });
  P.texto(F.display, 0, 'Uma volta do motor = uma instrução. "Rodar" liga o motor; "Passo" executa uma instrução.', { tamanho: 28, dy: 40, cor: '#cfd8dc' });

  // ---- Memória ----
  const LRAM = (m + 3) * 130 + 20 + W * 320; const topo = porColuna <= 16 ? F.decodDisplay : 0;
  for (let c = 0; c < colunas; c++) {
    const x0 = LARG + 260 + c * (LRAM + 560); P.zona(x0, x0 + LRAM);
    for (let j = 0; j < m; j++) { // árvore de endereços: cada nível em uma coluna, no meio das palavras que escolhe
      const t = 2 ** (m - j); const raiz = colunas > 1 ? `coluna${c}` : 'VCC'; const no = (nivel, i) => (nivel === 0 ? raiz : nivel === m ? `SEL${c * porColuna + i}` : `end${c}.${nivel}.${i}`);
      for (let i = 0; i < 2 ** j; i++) rele(topo + i * t + t / 2 - 1, x0 + 50 + j * 130, { coil: bit('M', m - 1 - j), com: no(j, i), nf: no(j + 1, 2 * i), na: no(j + 1, 2 * i + 1) }, `endereço, nível ${j + 1}`);
    }
    if (c === 0 && colunas > 1) { // escolha da coluna, nas fileiras livres do primeiro nível
      let r = 0; const nc = Math.log2(colunas); const no = (nivel, i) => (nivel === 0 ? 'VCC' : nivel === nc ? `coluna${i}` : `col.${nivel}.${i}`);
      for (let j = 0; j < nc; j++) for (let i = 0; i < 2 ** j; i++) rele(topo + r++, x0 + 50, { coil: bit('M', n - 1 - j), com: no(j, i), nf: no(j + 1, 2 * i), na: no(j + 1, 2 * i + 1) }, 'coluna da memória');
    }
    const xg = x0 + m * 130; const xb = (k) => xg + 3 * 130 + 20 + (W - 1 - k) * 320;
    for (let q = 0; q < porColuna; q++) {
      const w = c * porColuna + q; const fil = topo + q;
      rele(fil, xg + 50, { coil: `SEL${w}`, com: 'CLR_RAM', na: `APAGA${w}` }, `palavra ${w}: apagar`);
      rele(fil, xg + 180, { coil: `SEL${w}`, com: 'EN_RAM', na: `ACC${w}` }, `palavra ${w}: acesso`);
      rele(fil, xg + 310, { coil: `APAGA${w}`, com: 'VCC', nf: `HOLD${w}` }, `palavra ${w}: segura`);
      for (let k = 0; k < W; k++) {
        const r = `m${w}.${k}`; const um = Math.floor(palavras[w] / 2 ** k) % 2 === 1;
        rele(fil, xb(k) + 50, { coil: `ACC${w}`, com: r, na: D(k) }, `[${w}] bit ${k} acesso`); rele(fil, xb(k) + 180, { coil: r, com: r, na: `HOLD${w}` }, `[${w}] bit ${k} memória`, null, um);
        led(fil, xb(k) + 270, r);
      }
      P.texto(fil, x0 - 125, `${w}`, { tamanho: 34, alinhar: 'right' });
      if (textos[w]) P.texto(fil, x0 + LRAM + 20, textos[w], { tamanho: 34, cor: '#80cbc4' });
    }
  }
  P.texto(0, LARG + 260, `MEMÓRIA RAM · ${tam} × ${W} bits (cada LED é um bit guardado)`, { tamanho: 50, dy: porColuna <= 16 ? 60 : -190 });

  // Linhas que andam juntas: controles na calha da esquerda; cada bit do barramento na sua célula.
  CR_CONTROLES.forEach((c, i) => P.preferir(c, 10 + i * 10, 0));
  for (let k = 0; k < W; k++) { P.preferir(D(k), xBit(k) + 440, 0); P.ponte(D(k), F.I); }
  const s = P.montar({ tensao: 12 }); s.avisosDaPlanta = P.avisos; s.simular = true;
  return s;
}

/** Roda o computador fora da grade e compara, instrução por instrução, com o interpretador. Devolve { ok, ... }. */
function testarComputadorReles(parametros, instrucoes) {
  const par = { ...(parametros || {}), rodar: true }; const n = par.enderecos || 4; const W = n + 4; const s = gerarComputadorReles(par);
  const objetos = objetosDaSessao(s); const nome = new Map(); objetos.forEach((o) => { if (o.instanceLabel) nome.set(o.instanceLabel, o); });
  const eng = { objects: objetos, simulationActive: true, _simDirty: true }; const sim = new CircuitSimulator(); const passo = 1 / 60;
  const reg = (r, bits) => { let v = 0; for (let k = 0; k < bits; k++) if (nome.get(`${r}${k} memória`).logicState.armProgress === 1) v += 2 ** k; return v; };
  const mem = (w) => { let v = 0; for (let k = 0; k < W; k++) if (nome.get(`[${w}] bit ${k} memória`).logicState.armProgress === 1) v += 2 ** k; return v; };
  const tambor = nome.get('Relógio'); const { palavras } = montarProgramaReles(par.programa || CR_FIBONACCI, n); const erros = []; const saidas = []; let feitas = 0; let passos = 0; const t0 = performance.now();
  let curto = false; const angulo = () => (tambor.logicState && tambor.logicState.angle) || 0;
  for (; feitas < instrucoes && erros.length < 5; feitas++) {
    const certo = interpretarProgramaReles(palavras, n, feitas + 1); let antes = angulo(); let voltou = false; let q = 0;
    for (; q < 400 && !voltou; q++) { sim._stepOnce(passo, eng); passos++; const a = angulo(); if (a < antes - 0.5) voltou = true; antes = a; if (!curto && q % 10 === 0 && sim.motor.emCurtoCircuito()) curto = true; }
    if (!voltou) { if (!certo.parou) erros.push(`instrução ${feitas + 1}: o motor parou`); break; }
    const obt = { A: reg('A', W), pc: reg('P', n), O: reg('O', W) }; const o = certo.saidas.length ? certo.saidas[certo.saidas.length - 1] : 0;
    if (obt.A !== certo.A || obt.pc !== certo.pc || obt.O !== o) erros.push(`instrução ${feitas + 1}: A=${obt.A} (certo ${certo.A}), PC=${obt.pc} (certo ${certo.pc}), saída=${obt.O} (certo ${o})`);
    if (certo.saidas.length > saidas.length) saidas.push(obt.O);
  }
  const fim = interpretarProgramaReles(palavras, n, feitas); for (let w = 0; w < 2 ** n && erros.length < 5; w++) if (mem(w) !== fim.mem[w]) erros.push(`memória [${w}] = ${mem(w)} (certo ${fim.mem[w]})`);
  if (curto) erros.push('houve curto-circuito');
  return { ok: erros.length === 0, erros, saidas, instrucoes: feitas, passos, msPorPasso: (performance.now() - t0) / Math.max(1, passos), reles: objetos.filter((o) => o.definition && o.definition.kind === 'relay').length, objetos: objetos.length };
}
