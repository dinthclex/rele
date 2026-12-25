/**
 * cena-3d.js — v0.195
 *
 * A CENA dos modos "3D" e "Placa": transforma os componentes e fios da grade em
 * malhas do three.js e as mantém em dia com a simulação. Câmera, personagem e
 * janelas ficam em view3d-three.js.
 *
 * Por que é assim (medido num computador SEM placa de vídeo, com 658 relés): a
 * versão anterior mandava 3 milhões de triângulos e dava 3 quadros por segundo.
 * Nessa máquina uma chamada de desenho custa o mesmo que 1600 triângulos, então
 * vale mais juntar peças do que economizar triângulos.
 *   - NÍVEL DE DETALHE por bloco: a placa é dividida em blocos; perto da câmera
 *     cada peça aparece inteira, a meia distância só o que se reconhece, e longe
 *     cada componente é uma caixa colorida e as trilhas são linhas. Longe, os
 *     blocos são desenhados de 16 em 16 (grupos).
 *   - ASSAR: todas as peças e trilhas de um bloco viram UMA malha, com a luz já
 *     calculada na cor de cada vértice. Só é assado o que a câmera vê, quando vê.
 *   - MOLDES: cada tipo de componente é montado uma vez por nível e giro; assar um
 *     bloco é copiar moldes, deslocados.
 *   - O QUE ANDA é reescrito no lugar: um relé que arma reenvia só os vértices do
 *     trecho que mudou, e só se o bloco dele estiver à vista.
 *   - DE FRENTE PARA TRÁS: os blocos perto são desenhados primeiro e a placa e o
 *     chão por último, para não pintar o que vai ficar escondido. Por baixo da
 *     placa, nada do lado de cima é enviado.
 *   - Os "0"/"1" são pontos com textura: um vértice cada, sempre virados para a
 *     câmera sem nenhuma conta na CPU.
 *   - A mira e o gancho não testam triângulos: andam pela grade de colisão.
 */

const C3D_CORES = {
  preto: '#24262a', branco: '#eef0f2', cobre: '#c7772e', ferro: '#8d949c', prata: '#cfd4da', ouro: '#d4af37', bege: '#d8c08a', verde: '#1f7a3d', vermelho: '#c62828', azul: '#1565c0',
  placa: '#0b3d24', chao: '#17191e', cinza: '#9e9e9e', latao: '#b8973a', marrom: '#6d4c41', fonte: '#263238', tela: '#0d3b2e',
};
const C3D_TRILHA_OFF = '#b8862f';
const C3D_TRILHA_ON = '#ffd21f';
/** Níveis de detalhe (cada peça diz em quais aparece). */
const C3D_PERTO = 1; const C3D_MEDIO = 2; const C3D_LONGE = 4; const C3D_TODOS = 7;
/** Até que distância da câmera (unidades da grade) um bloco usa os níveis "perto" e "médio", antes do ajuste de qualidade. */
const C3D_DIST_PERTO = 1100; const C3D_DIST_MEDIO = 3600;
/** Lado de cada célula da grade de colisão. */
const C3D_CELULA = 200;

const _c3dEhRele = (def) => def.kind === 'relay' || def.kind === 'impulse-relay';
const _c3dEhAnotacao = (def) => ['text-label', 'arrow-shape', 'bezier-line', 'rect-shape', 'ellipse-shape'].includes(def.kind);

/**
 * Modelo 3D de um componente: { altura, pecas, decalque }. Coordenadas locais
 * (x/z = x/y da grade, y = altura), sem giro. Cada peça: g = forma, c = cor,
 * s = tamanho, p = centro, r = giro fixo, n = níveis de detalhe em que aparece,
 * vidro; "rot" (gira em torno de um pivô conforme o estado) ou "luz" (muda de
 * cor conforme o estado).
 */
function _c3dModelo(def, modo) {
  const base = def._semGiro || def; const w = base.width || 40; const d = base.height || 40; const pecas = []; let altura = 22; let decalque = false;
  const P = (n, g, c, s, p, r) => pecas.push({ n, g, c, s, p, r: r || null });
  const V = (n, g, c, s, p) => pecas.push({ n, g, c, s, p, r: null, vidro: true });
  const G = (n, g, c, s, p, pivo, eixo, f) => pecas.push({ n, g, c, s, p, r: null, rot: { pivo, eixo, f } });
  const L = (n, g, s, p, on, off, f) => pecas.push({ n, g, c: off, s, p, r: null, luz: { on, off, f } });
  const aceso = (st) => !!st.on; const armado = (st) => (st.armProgress || 0) > 0.5; const deitado = [0, 0, Math.PI / 2];
  const { kind } = def; const nome = def.name || '';

  if (_c3dEhAnotacao(def)) return { altura: 0, pecas, decalque };
  if (modo === 'caixa' && kind !== 'busbar') {
    altura = typeof _vmComponentHeight === 'function' ? _vmComponentHeight(def) : 22; const cor = typeof _vmComponentColor === 'function' ? _vmComponentColor(def) : '#bdbdbd'; const liga = _c3dEhRele(def) ? armado : (kind === 'switch' || kind === 'led' || kind === 'lamp' ? aceso : null);
    if (liga) L(C3D_TODOS, 'caixa', [w, altura, d], [0, altura / 2, 0], '#ffd54f', cor, liga); else P(C3D_TODOS, 'caixa', cor, [w, altura, d], [0, altura / 2, 0]);
    return { altura, pecas, decalque };
  }

  if (_c3dEhRele(def)) {
    // Mecanismo completo; no modo "Real" vai dentro de uma capa transparente.
    altura = 68; const zc = d * 0.12; const zp = zc + w * 0.32; const zt = -d * 0.34; const Lb = zp - zt; const la = zp - (zc - w * 0.2);
    const inclina = Math.atan(4 / Lb); const arma = (st) => inclina * (1 - 2 * (st.armProgress || 0));
    P(3, 'caixa', 'preto', [w * 0.92, 6, d * 0.92], [0, 3, 0]);
    P(3, 'cil', 'cobre', [w * 0.5, 36, w * 0.5], [0, 24, zc]); // bobina (o topo fica dentro do carretel: nenhum plano em comum)
    P(1, 'cil', 'branco', [w * 0.56, 3, w * 0.56], [0, 7.5, zc]); P(1, 'cil', 'branco', [w * 0.56, 3, w * 0.56], [0, 42.5, zc]);
    P(1, 'cil', 'ferro', [w * 0.18, 44, w * 0.18], [0, 28, zc]); P(3, 'caixa', 'ferro', [w * 0.56, 46, 4], [0, 29, zp]); // núcleo e culatra
    P(1, 'fino', 'prata', [2, 14, 2], [w * 0.2, 47, zp + 4]); // mola
    G(3, 'caixa', 'ferro', [w * 0.44, 3, la], [0, 0, -la / 2], [0, 54, zp], 'x', arma); // armadura
    G(1, 'caixa', 'cobre', [8, 1.6, Lb], [0, 2.5, -Lb / 2], [0, 54, zp], 'x', arma); G(1, 'cil', 'prata', [7, 4, 7], [0, 2.5, -Lb], [0, 54, zp], 'x', arma); // lâmina e pastilha do comum
    P(1, 'cil', 'prata', [7, 2, 7], [0, 63.5, zt]); P(1, 'caixa', 'cobre', [w * 0.34, 1.6, 8], [w * 0.17, 65.3, zt]); P(1, 'caixa', 'cobre', [4, 59.3, 4], [w * 0.34, 35.65, zt]); // NF (em cima)
    P(1, 'cil', 'prata', [7, 2, 7], [0, 49.5, zt]); P(1, 'caixa', 'cobre', [w * 0.34, 1.6, 8], [-w * 0.17, 47.7, zt]); P(1, 'caixa', 'cobre', [4, 41.7, 4], [-w * 0.34, 26.85, zt]); // NA (embaixo)
    P(1, 'caixa', 'cobre', [4, 50, 4], [w * 0.3, 31, zp + 5]);
    if (modo === 'real') V(1, 'caixa', '#a9d2f5', [w * 0.86, 62, d * 0.86], [0, 37, 0]);
    L(3, 'caixa', [9, 2.8, 9], [w * 0.3, 69.6, d * 0.3], '#ff3b30', '#4a1a16', armado); // indicador da bobina
    L(3, 'caixa', [w * 1.06, 1.8, d * 1.06], [0, 0.7, 0], C3D_TRILHA_ON, '#173524', armado); // moldura do nível lógico 1
    L(C3D_LONGE, 'caixa', [w * 0.9, 62, d * 0.9], [0, 31, 0], '#ffcf33', '#5b656e', armado);
  } else if (kind === 'switch' && def.momentaryMs > 0) {
    altura = 24; P(3, 'caixa', 'preto', [w * 0.62, 12, d * 0.8], [0, 6, 0]); P(1, 'cil', 'prata', [24, 2, 24], [0, 13, 0]);
    L(3, 'cil', [18, 9, 18], [0, 16.5, 0], '#ff8a65', '#c62828', aceso); L(C3D_LONGE, 'caixa', [w * 0.62, 20, d * 0.8], [0, 10, 0], '#ff8a65', '#8c2f2f', aceso);
  } else if (kind === 'switch') {
    altura = 30; const joga = (a, b) => (st) => (st.on ? b : a);
    if (modo === 'real') {
      P(3, 'caixa', 'preto', [w * 0.6, 14, d * 0.7], [0, 7, 0]); P(1, 'cil', 'prata', [14, 2, 14], [0, 15, 0]); P(3, 'cil', 'prata', [10, 6, 10], [0, 18, 0]);
      G(3, 'cil', 'prata', [5, 22, 5], [0, 11, 0], [0, 19, 0], 'z', joga(0.45, -0.45)); G(1, 'esf', 'prata', [7, 7, 7], [0, 22, 0], [0, 19, 0], 'z', joga(0.45, -0.45));
    } else {
      P(3, 'caixa', 'preto', [w * 0.8, 2, d * 0.7], [0, 1, 0]); P(3, 'caixa', 'cobre', [4, 12, 4], [-w * 0.3, 8, 0]); P(3, 'caixa', 'cobre', [4, 12, 4], [w * 0.3, 8, 0]); P(1, 'cil', 'prata', [6, 2, 6], [w * 0.3, 15, 0]);
      G(3, 'caixa', 'cobre', [w * 0.6, 1.6, 6], [w * 0.3, 0, 0], [-w * 0.3, 16.9, 0], 'z', joga(0.5, 0));
    }
    L(3, 'caixa', [6, 2, 6], [w * 0.2, 15.2, d * 0.22], '#69f0ae', '#1b3a28', aceso); L(C3D_LONGE, 'caixa', [w * 0.6, 22, d * 0.7], [0, 11, 0], '#69f0ae', '#4a5058', aceso);
  } else if (kind === 'led') {
    altura = 34; const [on, off] = /verde/i.test(def.id + nome) ? ['#4dff9a', '#123d27'] : (/[aâ]mbar/i.test(def.id + nome) ? ['#ffc928', '#4a3a0c'] : ['#ff4236', '#4a1512']);
    P(1, 'fino', 'prata', [1.6, 12, 1.6], [-5, 6, 0]); P(1, 'fino', 'prata', [1.6, 12, 1.6], [5, 6, 0]);
    L(1, 'cil', [19, 2.5, 19], [0, 13, 0], on, off, aceso); L(1, 'cil', [16, 14, 16], [0, 21, 0], on, off, aceso); L(1, 'esf', [16, 16, 16], [0, 28, 0], on, off, aceso);
    L(C3D_MEDIO, 'fino', [17, 34, 17], [0, 17, 0], on, off, aceso); L(C3D_LONGE, 'caixa', [22, 34, 22], [0, 17, 0], on, off, aceso);
  } else if (kind === 'led-display') {
    altura = 20; P(C3D_TODOS, 'caixa', '#160a0a', [w, 18, d * 0.86], [0, 9, -d * 0.07]);
    const seg = [[0, -90, 68, 11], [40, -53, 11, 62], [40, 23, 11, 62], [0, 60, 68, 11], [-40, 23, 11, 62], [-40, -53, 11, 62], [0, -15, 68, 11], [66, 62, 14, 14]];
    seg.forEach(([x, z, sx, sz], i) => L(C3D_TODOS, 'caixa', [sx, 2, sz], [x, 18.6, z], '#ff4b3e', '#3a1414', (st) => Math.floor((st.mask || 0) / 2 ** i) % 2 === 1));
  } else if (kind === 'lamp') {
    altura = 46; P(3, 'cil', 'latao', [18, 14, 18], [0, 7, 0]); P(1, 'cil', 'preto', [20, 2, 20], [0, 15, 0]);
    L(3, 'esf', [30, 30, 30], [0, 31, 0], '#ffe066', '#6b6b60', aceso); L(C3D_LONGE, 'caixa', [26, 44, 26], [0, 22, 0], '#ffe066', '#6b6b60', aceso);
  } else if (kind === 'resistor' || kind === 'diodo') {
    altura = 14; const res = kind === 'resistor';
    P(3, 'cil', res ? 'bege' : 'preto', [d * 0.5, w * 0.5, d * 0.5], [0, 7, 0], deitado);
    if (res) [['marrom', -0.15], ['preto', -0.05], ['vermelho', 0.05], ['ouro', 0.17]].forEach(([c, x]) => P(1, 'cil', c, [d * 0.53, 2.5, d * 0.53], [w * x, 7, 0], deitado)); else P(3, 'cil', 'prata', [d * 0.54, 3, d * 0.54], [w * 0.17, 7, 0], deitado);
    [-1, 1].forEach((k) => { P(3, 'fino', 'prata', [1.6, w * 0.25, 1.6], [k * w * 0.375, 7, 0], deitado); P(1, 'fino', 'prata', [1.6, 7, 1.6], [k * w * 0.5, 3.5, 0]); });
    P(C3D_LONGE, 'caixa', res ? 'bege' : 'preto', [w * 0.6, 12, d * 0.5], [0, 6, 0]);
  } else if (kind === 'capacitor') {
    altura = 34; P(3, 'cil', 'azul', [22, 30, 22], [0, 17, 0]); P(1, 'cil', 'prata', [18, 1, 18], [0, 32.6, 0]); P(1, 'caixa', '#90caf9', [3, 26, 23], [-6, 17, 0]);
    [-1, 1].forEach((k) => P(1, 'caixa', 'prata', [w * 0.3, 1.2, 1.6], [k * w * 0.34, 1.4, 0])); P(C3D_LONGE, 'caixa', 'azul', [20, 30, 20], [0, 15, 0]);
  } else if (kind === 'indutor') {
    altura = 20; P(3, 'cil', 'ferro', [8, w * 0.7, 8], [0, 10, 0], deitado); for (let i = 0; i < 5; i++) P(i % 2 ? 1 : 3, 'cil', 'cobre', [18, w * 0.09, 18], [(i - 2) * w * 0.12, 10, 0], deitado);
    [-1, 1].forEach((k) => P(1, 'fino', 'cobre', [1.6, 10, 1.6], [k * w * 0.5, 5, 0])); P(C3D_LONGE, 'caixa', 'cobre', [w * 0.6, 18, 16], [0, 9, 0]);
  } else if (kind === 'jumper') { // fio rígido que salta por cima das trilhas
    altura = 14; const c = '#ff8a65'; P(3, 'fino', 'prata', [1.8, 12, 1.8], [-w / 2, 6, 0]); P(3, 'fino', 'prata', [1.8, 12, 1.8], [w / 2, 6, 0]); P(C3D_TODOS, 'fino', c, [4, w, 4], [0, 12, 0], deitado);
  } else if (kind === 'motor' || kind === 'cam-motor') {
    const tambor = (def.cams || []).length > 2; const gira = (st) => -(st.angle || 0) * Math.PI * 2; altura = 44; const mx = kind === 'motor' ? 0 : (tambor ? -w / 2 + 40 : -36);
    P(3, 'cil', '#4b5a66', [48, 36, 48], [mx, 18, 0]); P(1, 'cil', 'ferro', [40, 2, 40], [mx, 37, 0]); G(3, 'caixa', 'ouro', [34, 3, 6], [0, 0, 0], [mx, 40, 0], 'y', gira); G(1, 'caixa', 'ouro', [6, 3, 34], [0, 0, 0], [mx, 40, 0], 'y', gira);
    P(C3D_LONGE, 'cil', '#4b5a66', [48, 38, 48], [mx, 19, 0]);
    if (tambor) {
      const n = def.cams.length; const xs = -w / 2 + 90; P(3, 'caixa', '#1b2126', [w * 0.98, 4, d * 0.96], [0, 2, 0]); P(C3D_TODOS, 'cil', '#546e7a', [44, n * 20, 44], [xs + (n - 1) * 10, 30, 0], deitado); altura = 56;
      def.cams.forEach((c, i) => { // cada came são chapinhas em volta do cilindro, no pedaço da volta em que ela fecha o contato
        const total = ((c.to - c.from) % 1 + 1) % 1 || 1; const q = Math.max(1, Math.round(total * 14));
        for (let k = 0; k < q; k++) { const a = (c.from + (total * (k + 0.5)) / q) * Math.PI * 2; G(q > 6 ? 1 : 3, 'caixa', '#ffb74d', [14, 3, 11], [0, 23 * Math.cos(a), 23 * Math.sin(a)], [xs + i * 20, 30, 0], 'x', (st) => -(st.angle || 0) * Math.PI * 2); pecas[pecas.length - 1].r = [a, 0, 0]; }
        P(1, 'caixa', 'cobre', [3, 1.6, 34], [xs + i * 20, 57, -d * 0.24]);
      });
    } else if (kind === 'cam-motor') {
      P(3, 'caixa', '#1b2126', [w * 0.98, 4, d * 0.96], [0, 2, 0]); G(3, 'cil', '#78909c', [30, 6, 30], [5, 0, 0], [12, 22, 6], 'y', gira);
      const lado = (st) => { const a = st.angle || 0; return a < 0.49 ? -0.28 : (a >= 0.5 && a < 0.99 ? 0.28 : 0); };
      G(3, 'caixa', 'cobre', [4, 5, 58], [0, 0, -29], [45, 24, 34], 'y', lado); P(3, 'caixa', 'cobre', [4, 24, 4], [27, 14, -26]); P(3, 'caixa', 'cobre', [4, 24, 4], [63, 14, -26]); P(1, 'caixa', 'cobre', [4, 24, 4], [45, 14, 36]);
    }
  } else if (kind === 'and' || kind === 'or' || kind === 'not') {
    altura = 14; P(C3D_TODOS, 'caixa', 'preto', [w * 0.7, 9, d * 0.55], [0, 8.5, 0]); P(1, 'cil', 'cinza', [6, 0.6, 6], [-w * 0.28, 13.2, 0]); // CI em encapsulamento DIP
    for (let i = 0; i < 4; i++) { const x = -w * 0.27 + i * w * 0.18; P(1, 'caixa', 'prata', [3, 6, 2], [x, 4, d * 0.3]); P(1, 'caixa', 'prata', [3, 6, 2], [x, 4, -d * 0.3]); }
  } else if (kind === 'vcc' || kind === 'gnd') {
    altura = 24; P(1, 'caixa', 'preto', [10, 6, 10], [0, 3, 0]); P(1, 'caixa', 'ouro', [2.4, 22, 2.4], [0, 11, 0]); P(C3D_TODOS, 'caixa', kind === 'vcc' ? 'vermelho' : 'cinza', [10, 9, 10], [0, 19.5, 0]);
  } else if (kind === 'busbar' && def.bus) {
    altura = 6; const esp = typeof barEspessura === 'function' ? barEspessura(def.bus) : 30;
    def.bus.polis.forEach((p) => {
      for (let i = 0; i < p.pts.length - 1; i++) {
        const a = p.pts[i]; const b = p.pts[i + 1]; const len = Math.hypot(b.x - a.x, b.y - a.y); if (len < 0.01) continue;
        P(C3D_TODOS, 'caixa', def.bus.cor || '#ffd43b', [len + esp * 0.5, 3, esp], [(a.x + b.x) / 2, 4, (a.y + b.y) / 2], [0, -Math.atan2(b.y - a.y, b.x - a.x), 0]);
      }
    });
  } else if (kind === 'voltmeter' || kind === 'ammeter' || kind === 'oscilloscope') {
    altura = 18; decalque = true; P(C3D_TODOS, 'caixa', 'preto', [w * 0.92, 16, d * 0.94], [0, 8, 0]); // o mostrador é o próprio desenho 2D, na tampa
  } else if (/fonte/i.test(nome) || kind === 'gerador') {
    altura = 28; decalque = kind === 'gerador'; P(C3D_TODOS, 'caixa', 'fonte', [w * 0.9, 24, d * 0.8], [0, 12, 0]); if (!decalque) { P(3, 'cil', 'vermelho', [6, 6, 6], [-w * 0.3, 27, 0]); P(3, 'cil', 'preto', [6, 6, 6], [w * 0.3, 27, 0]); }
  } else if (/terminal/i.test(nome)) {
    altura = 16; P(C3D_TODOS, 'caixa', 'verde', [w * 0.9, 14, d * 0.9], [0, 7, 0]); P(3, 'cil', 'prata', [w * 0.45, 2, w * 0.45], [0, 14.5, 0]);
  } else { // componente feito pela pessoa: caixa com o desenho dele na tampa
    decalque = true; P(C3D_TODOS, 'caixa', '#3a3f46', [w * 0.94, 20, d * 0.94], [0, 10, 0]);
  }
  return { altura, pecas, decalque };
}

class Cena3D {
  constructor(T, scene, cfg) {
    this.T = T; this.scene = scene; this.cfg = cfg; this.blocos = []; this.grupos = []; this.aVista = []; this.soltos = []; this.texturas = []; this.assinatura = '';
    this.pendente = false; // ainda há bloco perto da câmera esperando para ser assado em detalhe
    const fundo = new T.Color('#101014'); fundo.convertLinearToSRGB(); // o shader escreve sRGB direto
    this.uniformes = { uNevoa: { value: new T.Vector2(1e6, 2e6) }, uFundo: { value: fundo }, uEscala: { value: 500 }, uDist: { value: 1500 } };
    // Formas básicas, de tamanho 1: cada peça é uma delas esticada. Peças em pé não têm a face de baixo (ninguém a vê); as deitadas usam a forma inteira ("cubo", "tubo", "haste").
    const forma = (g, sem) => { // "sem" = grupo de faces que fica de fora
      const p = g.attributes.position.array; const n = g.attributes.normal.array; const novo = new Map(); const f = { pos: [], nor: [], idx: [] };
      Array.from(g.index.array).forEach((v, i) => { if (sem && i >= sem.start && i < sem.start + sem.count) return; if (!novo.has(v)) { novo.set(v, novo.size); f.pos.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]); f.nor.push(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]); } f.idx.push(novo.get(v)); });
      f.nv = novo.size; g.dispose(); return f;
    };
    const caixa = () => new T.BoxGeometry(1, 1, 1); const cil = (lados) => new T.CylinderGeometry(0.5, 0.5, 1, lados); const semFundo = (g) => forma(g, g.groups.find((q) => q.materialIndex === (g.type === 'BoxGeometry' ? 3 : 2)));
    const chato = (n, giro, raio) => { const f = { pos: [], nor: [], idx: [], nv: n }; for (let i = 0; i < n; i++) { const a = ((i + giro) * Math.PI * 2) / n; f.pos.push(Math.cos(a) * raio, 0, -Math.sin(a) * raio); f.nor.push(0, 1, 0); if (i > 1) f.idx.push(0, i - 1, i); } return f; };
    this.formas = { caixa: semFundo(caixa()), cubo: forma(caixa()), cil: semFundo(cil(10)), tubo: forma(cil(10)), fino: semFundo(cil(6)), haste: forma(cil(6)), esf: forma(new T.SphereGeometry(0.5, 10, 7)), gota: semFundo(new T.ConeGeometry(0.5, 1, 6).rotateX(Math.PI)), disco: chato(8, 0, 0.5), quadro: chato(4, 0.5, Math.SQRT1_2) };
    this.sol = new T.Vector3(0.45, 0.83, 0.32).normalize().toArray();
    const material = (alfa) => new T.ShaderMaterial({ // a cor já vem iluminada; aqui só entra a neblina
      uniforms: this.uniformes, transparent: alfa < 1, depthWrite: alfa === 1,
      vertexShader: 'attribute vec4 cor; varying vec3 vCor; uniform vec2 uNevoa; uniform vec3 uFundo; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; vCor = mix(cor.rgb, uFundo, smoothstep(uNevoa.x, uNevoa.y, -p.z)); }',
      fragmentShader: `varying vec3 vCor; void main() { gl_FragColor = vec4(vCor, ${alfa.toFixed(2)}); }`,
    });
    this.mat = material(1); this.matVidro = material(0.2);
    this._m = [0, 1, 2].map(() => new T.Matrix4()); this._tronco = new T.Frustum();
  }

  static _rgb(cor) { const h = C3D_CORES[cor] || cor; const k = Cena3D._cores || (Cena3D._cores = new Map()); let v = k.get(h); if (!v) { const n = parseInt(h.slice(1), 16); v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; k.set(h, v); } return v; }

  // ------------------------------------------------------------------------
  // Montagem
  // ------------------------------------------------------------------------

  /** Tudo que, mudando, obriga a remontar a cena. */
  assinar(engine) {
    const c = this.cfg; const aj = (k) => (typeof appSettings !== 'undefined' ? appSettings[k] : '');
    return [engine.objects.length, window._topologyEditVersion || 0, c.modo, c.tamanhoBloco, c.fios, c.energia, c.niveis, c.chao, c.letreiros, c.placaAuto, c.placaLargura, c.placaProfundidade, c.placaMargem, c.placaEspessura, aj('boardTrackWidth'), aj('boardTrackJoin')].join('|');
  }

  /** Lado dos blocos. Automático: menores sem placa de vídeo (menos peças inteiras de uma vez). */
  _ladoDoBloco() {
    if (this.cfg.blocos === false) return 1e9; if (this.cfg.tamanhoBloco > 0) return this.cfg.tamanhoBloco;
    return Math.max(this.software ? 700 : 1200, Math.sqrt(this._area || 0) / 40);
  }

  /** Bloco que contém o ponto: só listas do que há nele. As malhas são assadas quando a câmera o vê (malhas[nível]). */
  _bloco(x, z) {
    const lado = this._lado; const k = `${Math.floor(x / lado)},${Math.floor(z / lado)}`; let b = this._porChave.get(k);
    if (!b) { b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, comps: [], segs: [], fios: [], cantos: [], fiosCantos: [], nos: [], r0: 0, r1: 0, malhas: {}, nivel: 0, baixo: false, atrasado: true }; this._porChave.set(k, b); this.blocos.push(b); }
    return b;
  }

  _compor(s, p, r) {
    const T = this.T; const m = new T.Matrix4(); const g = new T.Quaternion(); if (r) g.setFromEuler(new T.Euler(r[0], r[1], r[2]));
    return m.compose(new T.Vector3(p[0], p[1], p[2]), g, new T.Vector3(s[0], s[1], s[2]));
  }

  _modelo(def) {
    let m = this._modelos.get(def); if (m) return m;
    m = _c3dModelo(def, this.cfg.modo);
    for (const p of m.pecas) {
      if (p.r && (p.r[0] || p.r[2])) p.g = { caixa: 'cubo', cil: 'tubo', fino: 'haste' }[p.g] || p.g;
      p.rgb = Cena3D._rgb(p.c); p.local = this._compor(p.s, p.p, p.r); if (p.luz) { p.luz.rgbOn = Cena3D._rgb(p.luz.on); p.luz.rgbOff = Cena3D._rgb(p.luz.off); }
      if (p.rot || p.luz) m.movel = true;
    }
    this._modelos.set(def, m); return m;
  }

  altura(obj) { return this._modelo(obj.definition).altura; }

  montar(engine) {
    this.liberar(); const T = this.T; const { cfg } = this; this.engine = engine; this._porChave = new Map(); this.caixas = new Map(); this._modelos = new Map(); this._moldes = new Map(); this.rotulos = []; this._vertices = 0;
    const lim = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }; const cresce = (o, x0, z0, x1, z1) => { if (x0 < o.x0) o.x0 = x0; if (x1 > o.x1) o.x1 = x1; if (z0 < o.z0) o.z0 = z0; if (z1 > o.z1) o.z1 = z1; };
    const esp = Math.max(1, cfg.placaEspessura); this.nivelChao = -esp; const letreiros = []; const decalques = new Map(); this.telas = []; let total = 0; let moveis = 0; this.alturaMax = 20;
    { let a = Infinity; let b = -Infinity; let c = Infinity; let e = -Infinity; for (const o of engine.objects) if (o instanceof CustomComponentObject) { a = Math.min(a, o.x); b = Math.max(b, o.x); c = Math.min(c, o.y); e = Math.max(e, o.y); } this._area = b > a ? (b - a) * (e - c) : 0; this._lado = this._ladoDoBloco(); }

    for (const obj of engine.objects) {
      if (!(obj instanceof CustomComponentObject) || obj._compositeGroup) continue;
      const def = obj.definition; if (def.kind === 'text-label') { if (cfg.letreiros !== false) { letreiros.push(obj); const c = componentBoxes(def, obj)[0]; cresce(lim, obj.x + c.x, obj.y + c.y, obj.x + c.x + c.width, obj.y + c.y + c.height); } continue; } if (_c3dEhAnotacao(def)) continue;
      const mod = this._modelo(def); const b = this._bloco(obj.x, obj.y); b.comps.push(obj); total++; if (mod.movel) moveis++;
      const hw = (def.width || 40) / 2; const hd = (def.height || 40) / 2; const cx = { x0: obj.x - hw, x1: obj.x + hw, z0: obj.y - hd, z1: obj.y + hd, h: mod.altura, obj };
      cresce(b, cx.x0, cx.z0, cx.x1, cx.z1); cresce(lim, cx.x0, cx.z0, cx.x1, cx.z1); this.alturaMax = Math.max(this.alturaMax, mod.altura);
      if (mod.altura > 0 && def.kind !== 'busbar') {
        for (let gx = Math.floor(cx.x0 / C3D_CELULA); gx <= Math.floor(cx.x1 / C3D_CELULA); gx++) for (let gz = Math.floor(cx.z0 / C3D_CELULA); gz <= Math.floor(cx.z1 / C3D_CELULA); gz++) { const k = gx * 65536 + gz; if (!this.caixas.has(k)) this.caixas.set(k, []); this.caixas.get(k).push(cx); }
      }
      if (cfg.niveis && _c3dEhRele(def)) this.rotulos.push({ x: obj.x, y: mod.altura + 16, z: obj.y, tam: 20, obj });
      if (mod.decalque) { if (['voltmeter', 'ammeter', 'oscilloscope'].includes(def.kind)) this.telas.push({ obj, y: mod.altura - 1.2 }); else { if (!decalques.has(def)) decalques.set(def, []); decalques.get(def).push({ obj, y: mod.altura - 1 }); } }
    }

    // Trilhas. Aqui só os trechos (de onde até onde); a malha deles sai em _assar().
    this.nTrilhas = 0; this.largura = Math.max(1.5, (typeof appSettings !== 'undefined' && appSettings.boardTrackWidth ? appSettings.boardTrackWidth : 2.5) * 1.4); this.canto = typeof appSettings !== 'undefined' ? appSettings.boardTrackJoin || 'round' : 'round';
    if (cfg.fios) {
      const lado = this._lado; const melhorDaRede = new Map();
      for (const w of engine.objects) {
        if (!(w instanceof WireObject) || w._compositeGroup) continue;
        const n = fioPontos(w); if (n < 2) continue; const pts = FIO_PTS.slice(0, n * 2); this.nTrilhas++; let maior = null;
        for (let i = 1; i < n; i++) {
          const ax = pts[i * 2 - 2]; const az = pts[i * 2 - 1]; const bx = pts[i * 2]; const bz = pts[i * 2 + 1]; const len = Math.hypot(bx - ax, bz - az); if (len < 0.01) continue;
          const cortes = Math.max(1, Math.ceil(len / lado)); cresce(lim, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
          for (let k = 0; k < cortes; k++) { // uma trilha comprida é cortada: cada pedaço fica no bloco por onde passa
            const f0 = k / cortes; const f1 = (k + 1) / cortes; const x0 = ax + (bx - ax) * f0; const z0 = az + (bz - az) * f0; const x1 = ax + (bx - ax) * f1; const z1 = az + (bz - az) * f1;
            const b = this._bloco((x0 + x1) / 2, (z0 + z1) / 2); cresce(b, Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)); b.segs.push(x0, z0, x1, z1); b.fios.push(w);
          }
          if (i > 1 && this.canto !== 'miter') { const b = this._bloco(ax, az); cresce(b, ax, az, ax, az); b.cantos.push(ax, az); b.fiosCantos.push(w); }
          if (!maior || len > maior.len) maior = { len, x: (ax + bx) / 2, z: (az + bz) / 2, w };
        }
        if (cfg.niveis && maior) { if (maior.len >= 45) this.rotulos.push({ x: maior.x, y: 14, z: maior.z, tam: 12, w }); const r = w._rede; const m = melhorDaRede.get(r); if (!m || maior.len > m.len) melhorDaRede.set(r, maior); }
      }
      for (const m of melhorDaRede.values()) if (m.len < 45) this.rotulos.push({ x: m.x, y: 14, z: m.z, tam: 12, w: m.w }); // rede só de trechos curtos: um rótulo no maior deles
      for (const o of engine.objects) if (o instanceof GridNode && !o._compositeGroup) { const b = this._bloco(o.x, o.y); cresce(b, o.x, o.y, o.x, o.y); b.nos.push(o.x, o.y); }
    }

    if (!Number.isFinite(lim.x0)) { lim.x0 = -200; lim.x1 = 200; lim.z0 = -200; lim.z1 = 200; }
    this.limites = { minX: lim.x0, maxX: lim.x1, minZ: lim.z0, maxZ: lim.z1 };
    const pcx = (lim.x0 + lim.x1) / 2; const pcz = (lim.z0 + lim.z1) / 2; const pw = cfg.placaAuto ? lim.x1 - lim.x0 + cfg.placaMargem * 2 : Math.max(50, cfg.placaLargura); const pd = cfg.placaAuto ? lim.z1 - lim.z0 + cfg.placaMargem * 2 : Math.max(50, cfg.placaProfundidade);
    this.placa = { x0: pcx - pw / 2, x1: pcx + pw / 2, z0: pcz - pd / 2, z1: pcz + pd / 2, h: 0 };
    this._solta('cubo', this._compor([pw, esp, pd], [pcx, -esp / 2, pcz]), 'placa', 50);
    if (cfg.chao) this._solta('quadro', this._compor([pw + 8000, 1, pd + 8000], [pcx, -esp - 0.05, pcz]), 'chao', 51); // uma face só, virada para cima: por baixo ele some e dá para ver a solda

    // Rótulos 0/1 na ordem dos blocos: assim só os dos blocos perto da câmera vão para desenho.
    const porBloco = new Map(); for (const r of this.rotulos) { const b = this._bloco(r.x, r.z); cresce(b, r.x, r.z, r.x, r.z); if (!porBloco.has(b)) porBloco.set(b, []); porBloco.get(b).push(r); }
    this.rotulos = []; for (const [b, l] of porBloco) { b.r0 = this.rotulos.length; for (const r of l) this.rotulos.push(r); b.r1 = this.rotulos.length; }

    // Grupos de blocos: longe da câmera, 16 blocos (ou mais, em placas enormes) são desenhados como um só.
    const ladoG = Math.max(this._lado * 4, Math.sqrt(this._area || 0) / 6); const grupos = new Map(); const esfera = (b) => { b.esfera = new T.Sphere(new T.Vector3((b.x0 + b.x1) / 2, 20, (b.z0 + b.z1) / 2), Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 120); };
    for (const b of this.blocos) {
      const k = `${Math.floor((b.x0 + b.x1) / 2 / ladoG)},${Math.floor((b.z0 + b.z1) / 2 / ladoG)}`; let g = grupos.get(k); if (!g) { g = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, blocos: [], malhas: {}, nivel: 0, baixo: false, atrasado: true, perto: false }; grupos.set(k, g); }
      g.blocos.push(b); cresce(g, b.x0, b.z0, b.x1, b.z1); esfera(b);
    }
    this.grupos = [...grupos.values()]; this.grupos.forEach(esfera);
    this._malhaRotulos(); if (cfg.letreiros !== false) this._malhaLetreiros(letreiros); for (const [def, lista] of decalques) this._malhaDecalque(def, lista); for (const t of this.telas) this._malhaTela(t);
    this.assinatura = this.assinar(engine); this.nComponentes = total; this.nMoveis = moveis; this._versao = -1; this._ligada = null;
  }

  _solta(forma, matriz, cor, ordem) {
    const f = this.formas[forma]; const a = { pos: new Float32Array(f.nv * 3), cor: new Uint8Array(f.nv * 4), idx: new Uint16Array(f.idx) }; this._escrever(a, 0, f, matriz.elements, Cena3D._rgb(cor));
    const m = this._malha(a, this.mat, this.T.Mesh); m.frustumCulled = false; m.renderOrder = ordem; this.soltos.push(m); return m;
  }

  // ------------------------------------------------------------------------
  // Assar: juntar peças numa malha só
  // ------------------------------------------------------------------------

  /** Malha a partir de { pos, cor, idx }, já na cena. */
  _malha(a, material, Tipo) {
    const T = this.T; const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a.pos, 3)); g.setAttribute('cor', new T.BufferAttribute(a.cor, 4, true).setUsage(T.DynamicDrawUsage)); if (a.idx) g.setIndex(new T.BufferAttribute(a.idx, 1));
    const m = new Tipo(g, material); m.matrixAutoUpdate = false; m.raycast = () => {}; this.scene.add(m); return m;
  }

  /** Escreve uma peça (forma × matriz) a partir do vértice v: posição e cor já iluminada. O alfa guarda a luz da face, para trocar a cor depois sem refazer a conta. */
  _escrever(a, v, f, e, rgb) {
    const { pos, cor } = a; const { pos: p, nor: n } = f; const [sx, sy, sz] = this.sol;
    const kx = 1 / Math.max(1e-9, e[0] * e[0] + e[1] * e[1] + e[2] * e[2]); const ky = 1 / Math.max(1e-9, e[4] * e[4] + e[5] * e[5] + e[6] * e[6]); const kz = 1 / Math.max(1e-9, e[8] * e[8] + e[9] * e[9] + e[10] * e[10]);
    for (let i = 0, j = v * 3, k = v * 4; i < p.length; i += 3, j += 3, k += 4) {
      const x = p[i]; const y = p[i + 1]; const z = p[i + 2]; const nx = n[i] * kx; const ny = n[i + 1] * ky; const nz = n[i + 2] * kz;
      pos[j] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const X = e[0] * nx + e[4] * ny + e[8] * nz; const Y = e[1] * nx + e[5] * ny + e[9] * nz; const Z = e[2] * nx + e[6] * ny + e[10] * nz; const L = 1 / Math.max(1e-9, Math.sqrt(X * X + Y * Y + Z * Z));
      const luz = Math.min(1, 0.45 + 0.5 * Math.max(0, (X * sx + Y * sy + Z * sz) * L) + 0.07 * Y * L);
      cor[k] = rgb[0] * luz; cor[k + 1] = rgb[1] * luz; cor[k + 2] = rgb[2] * luz; cor[k + 3] = luz * 255;
    }
  }

  /** Troca a cor de n vértices a partir de v. "brilho" 1 = a peça brilha por igual; 0 = só a luz de cada face. */
  static _recolorir(cor, v, n, rgb, brilho) {
    for (let k = v * 4; k < (v + n) * 4; k += 4) { const luz = brilho + ((1 - brilho) * cor[k + 3]) / 255; cor[k] = rgb[0] * luz; cor[k + 1] = rgb[1] * luz; cor[k + 2] = rgb[2] * luz; }
  }

  /**
   * Molde de um componente num nível de detalhe e num giro: { solido, vidro }, cada um { nv, pos, cor, idx, moveis }, em relação ao centro dele.
   * Nível 8 = o que aparece por baixo da placa (pinos e solda).
   */
  _molde(obj, nivel) {
    const def = obj.definition; const giro = (obj.rotationSteps || 0) & 3; const chave = nivel * 4 + giro; let lista = this._moldes.get(def); if (!lista) { lista = []; this._moldes.set(def, lista); } if (lista[chave]) return lista[chave];
    const T = this.T; const F = this.formas; const W = new T.Matrix4().makeRotationY((-giro * Math.PI) / 2); const solidas = []; const vidros = []; const ilha = def.kind === 'busbar' ? 5 : 8; const prata = Cena3D._rgb('prata');
    if (nivel !== 8) {
      for (const p of this._modelo(def).pecas) {
        if (!(p.n & nivel)) continue; const A = p.rot ? new T.Matrix4().multiplyMatrices(W, new T.Matrix4().makeTranslation(p.rot.pivo[0], p.rot.pivo[1], p.rot.pivo[2])) : W;
        (p.vidro ? vidros : solidas).push({ f: F[p.g], e: new T.Matrix4().multiplyMatrices(A, p.local).elements, rgb: p.rgb, p, A });
      }
    }
    for (const t of def.terminals || []) {
      if (nivel === 8) solidas.push({ f: F.gota, e: this._compor([ilha * 0.9, 4, ilha * 0.9], [t.x, this.nivelChao - 2, t.y]).elements, rgb: prata });
      else if (nivel !== 4) { solidas.push({ f: nivel === 1 ? F.disco : F.quadro, e: this._compor([ilha, 1, ilha], [t.x, 1.35, t.y]).elements, rgb: Cena3D._rgb('ouro') }); if (nivel === 1) solidas.push({ f: F.fino, e: this._compor([2.6, 4, 2.6], [t.x, 2, t.y]).elements, rgb: prata }); }
    }
    const junta = (l) => {
      if (!l.length) return null; const nv = l.reduce((s, q) => s + q.f.nv, 0); const a = { nv, pos: new Float32Array(nv * 3), cor: new Uint8Array(nv * 4), idx: [], moveis: [] }; let v = 0;
      for (const q of l) { this._escrever(a, v, q.f, q.e, q.rgb); for (const i of q.f.idx) a.idx.push(v + i); if (q.p && (q.p.rot || q.p.luz)) a.moveis.push({ v, f: q.f, A: q.A, p: q.p }); v += q.f.nv; }
      return a;
    };
    return (lista[chave] = { solido: junta(solidas), vidro: junta(vidros) });
  }

  /** Assa um nível de detalhe de um bloco (ou de um grupo de blocos): todas as peças e trilhas numa malha, mais uma para o vidro e outra para as linhas de longe. */
  _assar(dono, nivel) {
    const T = this.T; const blocos = dono.blocos || [dono]; const moldes = []; let nv = 0; let ni = 0; let vv = 0; let vi = 0; let ns = 0; let nc = 0; let nn = 0; const lados = this.canto === 'round' ? 8 : 4;
    for (const b of blocos) { for (const o of b.comps) { const m = this._molde(o, nivel); moldes.push(m); if (m.solido) { nv += m.solido.nv; ni += m.solido.idx.length; } if (m.vidro) { vv += m.vidro.nv; vi += m.vidro.idx.length; } } ns += b.fios.length; nc += b.fiosCantos.length; nn += b.nos.length / 2; }
    if (nivel === 1) { nv += ns * 12 + nc * lados + nn * 8; ni += ns * 18 + nc * (lados - 2) * 3 + nn * 18; } else if (nivel === 2) { nv += ns * 4; ni += ns * 6; }
    const vazio = (v, i) => ({ pos: new Float32Array(v * 3), cor: new Uint8Array(v * 4), idx: new (v > 65535 ? Uint32Array : Uint16Array)(i), v: 0, i: 0 });
    const a = vazio(nv, ni); const vidro = vazio(vv, vi); const r = { a, malhas: [], din: [], trilhas: [], nv: nv + vv };
    const copiar = (de, para, o) => {
      const { pos, cor, idx } = de; const v0 = para.v; for (let k = 0, j = v0 * 3; k < pos.length; k += 3, j += 3) { para.pos[j] = pos[k] + o.x; para.pos[j + 1] = pos[k + 1]; para.pos[j + 2] = pos[k + 2] + o.y; }
      para.cor.set(cor, v0 * 4); for (let k = 0; k < idx.length; k++) para.idx[para.i + k] = idx[k] + v0; para.v += de.nv; para.i += idx.length; return v0;
    };
    let q = 0; for (const b of blocos) for (const o of b.comps) { const m = moldes[q++]; if (m.solido) { const v = copiar(m.solido, a, o); if (m.solido.moveis.length) r.din.push({ obj: o, v, moveis: m.solido.moveis, ult: new Float32Array(m.solido.moveis.length).fill(NaN) }); } if (m.vidro) copiar(m.vidro, vidro, o); }

    // Trilhas: horizontais e verticais em alturas diferentes (ao se cruzarem, uma passa por cima da outra sem disputar o mesmo plano).
    const off = Cena3D._rgb(C3D_TRILHA_OFF); const h = this.largura / 2; const [sx, sy, sz] = this.sol; const luzDe = (x, y, z) => Math.min(1, 0.45 + 0.5 * Math.max(0, x * sx + y * sy + z * sz) + 0.07 * y); const cima = luzDe(0, 1, 0);
    const ponto = (x, y, z, luz, rgb) => { const j = a.v * 3; const k = a.v * 4; a.pos[j] = x; a.pos[j + 1] = y; a.pos[j + 2] = z; a.cor[k] = rgb[0] * luz; a.cor[k + 1] = rgb[1] * luz; a.cor[k + 2] = rgb[2] * luz; a.cor[k + 3] = luz * 255; a.v++; };
    const quatro = (p) => { const { idx } = a; idx[a.i++] = p; idx[a.i++] = p + 1; idx[a.i++] = p + 2; idx[a.i++] = p; idx[a.i++] = p + 2; idx[a.i++] = p + 3; };
    const roda = (x, y, z, raio, n, rgb) => { const p = a.v; for (let k = 0; k < n; k++) { ponto(x + Math.cos((k * 2 * Math.PI) / n) * raio, y, z - Math.sin((k * 2 * Math.PI) / n) * raio, cima, rgb); if (k > 1) { a.idx[a.i++] = p; a.idx[a.i++] = p + k - 1; a.idx[a.i++] = p + k; } } };
    if (ns && nivel < 4) {
      const fios = []; const v = a.v; const estica = nivel === 2 || this.canto === 'miter' ? h : 0;
      for (const b of blocos) {
        for (let k = 0; k < b.fios.length; k++) {
          let x0 = b.segs[k * 4]; let z0 = b.segs[k * 4 + 1]; let x1 = b.segs[k * 4 + 2]; let z1 = b.segs[k * 4 + 3]; const len = Math.hypot(x1 - x0, z1 - z0); const ux = (x1 - x0) / len; const uz = (z1 - z0) / len; const nx = -uz * h; const nz = ux * h;
          const y = (Math.abs(uz) < Math.abs(ux) ? 0.35 : 0.65) + (nivel === 1 ? 0.55 : 0.35); x0 -= ux * estica; z0 -= uz * estica; x1 += ux * estica; z1 += uz * estica; const p = a.v;
          ponto(x0 + nx, y, z0 + nz, cima, off); ponto(x1 + nx, y, z1 + nz, cima, off); ponto(x1 - nx, y, z1 - nz, cima, off); ponto(x0 - nx, y, z0 - nz, cima, off); quatro(p);
          if (nivel === 1) {
            const la = luzDe(-uz, 0, ux); ponto(x0 + nx, y, z0 + nz, la, off); ponto(x0 + nx, 0, z0 + nz, la, off); ponto(x1 + nx, 0, z1 + nz, la, off); ponto(x1 + nx, y, z1 + nz, la, off); quatro(p + 4);
            const lb = luzDe(uz, 0, -ux); ponto(x0 - nx, y, z0 - nz, lb, off); ponto(x1 - nx, y, z1 - nz, lb, off); ponto(x1 - nx, 0, z1 - nz, lb, off); ponto(x0 - nx, 0, z0 - nz, lb, off); quatro(p + 8);
          }
          fios.push(b.fios[k]);
        }
      }
      r.trilhas.push({ cor: a.cor, fios, aceso: new Uint8Array(ns), v, nv: nivel === 1 ? 12 : 4 });
      if (nivel === 1) {
        if (nc) { const v1 = a.v; for (const b of blocos) for (let k = 0; k < b.cantos.length; k += 2) roda(b.cantos[k], 1.22, b.cantos[k + 1], h, lados, off); r.trilhas.push({ cor: a.cor, fios: blocos.flatMap((b) => b.fiosCantos), aceso: new Uint8Array(nc), v: v1, nv: lados }); }
        const ouro = Cena3D._rgb('ouro'); for (const b of blocos) for (let k = 0; k < b.nos.length; k += 2) roda(b.nos[k], 1.4, b.nos[k + 1], h * 1.9, 8, ouro);
      }
    }
    if (nv) { const m = this._malha(a, this.mat, T.Mesh); r.pos = m.geometry.attributes.position; r.cor = m.geometry.attributes.cor; r.trilhas.forEach((t) => { t.attr = r.cor; }); r.malhas.push(m); }
    if (vv) { const m = this._malha(vidro, this.matVidro, T.Mesh); m.userData.vidro = true; r.malhas.push(m); }
    if (ns && nivel === 4) { // linhas, da mais comprida para a mais curta: de muito longe desenha só o começo da lista (ver escolherDetalhe)
      const l = { pos: new Float32Array(ns * 6), cor: new Uint8Array(ns * 8) }; const fios = []; const ordem = []; r.comprimentos = new Float32Array(ns);
      for (const b of blocos) for (let i = 0; i < b.fios.length; i++) ordem.push({ b, i, len: Math.hypot(b.segs[i * 4 + 2] - b.segs[i * 4], b.segs[i * 4 + 3] - b.segs[i * 4 + 1]) });
      ordem.sort((p, q2) => q2.len - p.len).forEach(({ b, i, len }, k) => { l.pos.set([b.segs[i * 4], 1.4, b.segs[i * 4 + 1], b.segs[i * 4 + 2], 1.4, b.segs[i * 4 + 3]], k * 6); for (let j = 0; j < 8; j += 4) l.cor.set([off[0], off[1], off[2], 255], k * 8 + j); fios.push(b.fios[i]); r.comprimentos[k] = len; });
      const m = this._malha(l, this.mat, T.LineSegments); r.nv += ns * 2; r.trilhas.push({ cor: l.cor, attr: m.geometry.attributes.cor, fios, aceso: new Uint8Array(ns), v: 0, nv: 2 }); r.malhas.push(m); r.linhas = m;
    }
    for (const m of r.malhas) { m.geometry.boundingSphere = dono.esfera; m.visible = false; }
    this._vertices += r.nv; dono.malhas[nivel] = r; return r;
  }

  _jogarFora(dono, nivel) { const r = dono.malhas[nivel]; if (!r) return; for (const m of r.malhas) { this.scene.remove(m); m.geometry.dispose(); } this._vertices -= r.nv; delete dono.malhas[nivel]; }

  /** Passou do teto de memória: joga fora o que não está à mostra, do mais longe para o mais perto (é assado de novo se a câmera voltar). */
  _podar() {
    const teto = this.software ? 900000 : 4000000; if (this._vertices < teto) return;
    for (const b of this.blocos.slice().sort((p, q) => (q.dist || 0) - (p.dist || 0))) { for (const k of [1, 2, 8]) if (b.malhas[k] && !(k === 8 ? b.baixo : b.nivel === k)) this._jogarFora(b, k); if (this._vertices < teto * 0.7) return; }
  }

  /** "0"/"1" flutuantes: um ponto com textura por rótulo; some sozinho longe da câmera (uDist). */
  _malhaRotulos() {
    const T = this.T; this.malhaRotulos = null; const n = this.rotulos.length; if (!this.cfg.niveis || !n) return;
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
    [['0', '#9fb3bd', 32], ['1', '#ffd21f', 96]].forEach(([t, cor, x]) => { g.fillStyle = '#0d0e10'; g.beginPath(); g.arc(x, 32, 28, 0, Math.PI * 2); g.fill(); g.lineWidth = 5; g.strokeStyle = cor; g.stroke(); g.fillStyle = cor; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, 35); });
    const tex = new T.CanvasTexture(c); tex.generateMipmaps = false; tex.minFilter = T.LinearFilter; this.texturas.push(tex);
    const pos = new Float32Array(n * 3); const dados = new Float32Array(n * 2); this.rotulos.forEach((r, i) => { pos[i * 3] = r.x; pos[i * 3 + 1] = r.y; pos[i * 3 + 2] = r.z; dados[i * 2] = r.tam; dados[i * 2 + 1] = 2; });
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('dados', new T.BufferAttribute(dados, 2)); geo.setIndex(new T.BufferAttribute(new Uint32Array(n), 1)); geo.setDrawRange(0, 0); this._rotVista = []; this._rotChave = 0; // o índice diz quais rótulos desenhar
    this.matRotulos = new T.ShaderMaterial({
      uniforms: { ...this.uniformes, uTex: { value: tex } }, depthWrite: false,
      vertexShader: 'attribute vec2 dados; varying float vN; uniform float uEscala; uniform float uDist; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; float t = dados.x * projectionMatrix[1][1] * uEscala / (projectionMatrix[2][3] == 0.0 ? 1.0 : -p.z); vN = dados.y; if (dados.y > 1.5 || t < 5.0 || (projectionMatrix[2][3] != 0.0 && -p.z > uDist)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); t = 0.0; } gl_PointSize = t * (dados.y > 0.5 ? 1.0 : 0.8); }',
      fragmentShader: 'uniform sampler2D uTex; varying float vN; void main() { vec4 c = texture2D(uTex, vec2((gl_PointCoord.x + floor(vN + 0.5)) * 0.5, 1.0 - gl_PointCoord.y)); if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb, 1.0); }',
    });
    this.malhaRotulos = new T.Points(geo, this.matRotulos); this.malhaRotulos.frustumCulled = false; this.malhaRotulos.matrixAutoUpdate = false; this.malhaRotulos.renderOrder = 60; this.malhaRotulos.raycast = () => {}; this.soltos.push(this.malhaRotulos); this.scene.add(this.malhaRotulos);
  }

  /** Textos da grade viram letreiros impressos na placa (serigrafia): um quadrado por texto, todos na mesma textura. */
  _malhaLetreiros(lista) {
    if (!lista.length) return; const T = this.T; const LADO = 2048; const c = document.createElement('canvas'); c.width = LADO; c.height = LADO; const g = c.getContext('2d'); let x = 2; let y = 2; let alt = 0; const pos = []; const uv = []; const idx = [];
    const itens = lista.map((o) => { const t = { ...(o.definition.texts[0] || {}), ...(o.textOverride || {}) }; return { o, t, cx: componentBoxes(o.definition, o)[0] }; }).filter((q) => q.t.text).sort((a, b) => b.cx.height - a.cx.height);
    for (const { o, t, cx } of itens) {
      const k = Math.min(1, 40 / (t.fontSize || 14), (LADO - 4) / cx.width); const w = Math.ceil(cx.width * k); const h = Math.ceil(cx.height * k); // resolução do texto na textura
      if (x + w > LADO - 2) { x = 2; y += alt + 2; alt = 0; } if (y + h > LADO - 2) break; alt = Math.max(alt, h);
      g.save(); g.fillStyle = t.color || '#ffffff'; g.font = `${t.bold ? 'bold ' : ''}${(t.fontSize || 14) * k}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.text, x + w / 2, y + h / 2); g.restore();
      const n = pos.length / 3; const x0 = o.x + cx.x; const z0 = o.y + cx.y; const Y = 1.6; pos.push(x0, Y, z0, x0 + cx.width, Y, z0, x0 + cx.width, Y, z0 + cx.height, x0, Y, z0 + cx.height);
      uv.push(x / LADO, 1 - y / LADO, (x + w) / LADO, 1 - y / LADO, (x + w) / LADO, 1 - (y + h) / LADO, x / LADO, 1 - (y + h) / LADO); idx.push(n, n + 2, n + 1, n, n + 3, n + 2); x += w + 2;
    }
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4; this.texturas.push(tex); const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2)); geo.setIndex(idx);
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })); m.renderOrder = 55; m.matrixAutoUpdate = false; m.frustumCulled = false; m.raycast = () => {}; this.soltos.push(m); this.scene.add(m);
  }

  /** Quadrado com o desenho 2D do componente, para a tampa dele. */
  _quadroDe(obj, tex, y) {
    const T = this.T; const base = obj.definition._semGiro || obj.definition; const m = new T.Mesh(new T.PlaneGeometry(base.width || 40, base.height || 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.3 }));
    m.position.set(obj.x, y, obj.y); m.rotation.y = -(obj.rotationSteps || 0) * Math.PI / 2; m.updateMatrix(); m.matrixAutoUpdate = false; m.raycast = () => {}; m.renderOrder = 45; this.soltos.push(m); this.scene.add(m); return m;
  }

  _pintar(obj, c) {
    const def = obj.definition; const base = def._semGiro ? { ...def, ...def._semGiro, _rotationSteps: 0, _semGiro: null, _paraScript: null } : def; const g = c.getContext('2d'); const k = c.width / (base.width || 40);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); drawComponentShape(g, { x: c.width / 2, y: c.height / 2, scale: k }, base, 0, 0, { alpha: 1, ghost: false, state: obj.logicState, hideTerminalLabels: true });
  }

  _tela(obj, k) { const b = obj.definition._semGiro || obj.definition; const c = document.createElement('canvas'); c.width = Math.max(8, Math.round((b.width || 40) * k)); c.height = Math.max(8, Math.round((b.height || 40) * k)); return c; }

  _malhaDecalque(def, lista) {
    const c = this._tela(lista[0].obj, Math.min(3, 512 / Math.max(def.width || 40, def.height || 40))); this._pintar(lista[0].obj, c); const tex = new this.T.CanvasTexture(c); tex.colorSpace = this.T.SRGBColorSpace; this.texturas.push(tex);
    for (const { obj, y } of lista.slice(0, 400)) this._quadroDe(obj, tex, y);
  }

  /** Voltímetro, amperímetro e osciloscópio: o mostrador é redesenhado quando a leitura muda. */
  _malhaTela(t) { t.c = this._tela(t.obj, 3); this._pintar(t.obj, t.c); t.tex = new this.T.CanvasTexture(t.c); t.tex.colorSpace = this.T.SRGBColorSpace; t.tex.generateMipmaps = false; t.tex.minFilter = this.T.LinearFilter; this.texturas.push(t.tex); this._quadroDe(t.obj, t.tex, t.y + 1.4); t.quando = 0; }

  liberar() {
    for (const b of [...this.blocos, ...this.grupos]) for (const k of Object.keys(b.malhas)) this._jogarFora(b, k);
    for (const m of this.soltos) { this.scene.remove(m); m.geometry.dispose(); if (m.material !== this.mat && m.material !== this.matVidro) m.material.dispose(); }
    this.texturas.forEach((t) => t.dispose()); this.blocos = []; this.grupos = []; this.aVista = []; this.soltos = []; this.texturas = [];
  }

  destruir() { this.liberar(); this.mat.dispose(); this.matVidro.dispose(); }

  // ------------------------------------------------------------------------
  // A cada quadro
  // ------------------------------------------------------------------------

  /**
   * Escolhe o nível de detalhe de cada parte da placa pela distância à câmera, assa o que falta do que está à vista e põe o desenho
   * em ordem, de frente para trás. Devolve true se algo mudou.
   */
  escolherDetalhe(camera, topo) {
    const cam = camera.position; const { cfg } = this; const q = { alto: 1.8, medio: 1, baixo: 0.5 }[cfg.detalhe] || (this.software ? 0.6 : 1.2); const ate = performance.now() + 8; let mudou = false; this.pendente = false;
    this._tronco.setFromProjectionMatrix(this._m[0].multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const dist = (b) => (topo ? 900 / topo : Math.hypot(Math.max(b.x0 - cam.x, 0, cam.x - b.x1), Math.max(cam.y - 60, 0, -cam.y), Math.max(b.z0 - cam.z, 0, cam.z - b.z1))); // Placa: vale o zoom, não a altura da câmera
    const embaixo = cam.y < this.nivelChao; const soEmbaixo = embaixo && cfg.placaAuto; // por baixo, a placa esconde tudo o que está em cima
    const mostrar = (b, nivel, baixo) => {
      if (nivel && !b.malhas[nivel]) this._assar(b, nivel); if (baixo && !b.malhas[8]) this._assar(b, 8); if (nivel || baixo) this.aVista.push(b);
      if (b.nivel === nivel && b.baixo === baixo) return; mudou = true;
      for (const k of [1, 2, 4]) if (b.malhas[k]) for (const m of b.malhas[k].malhas) m.visible = k === nivel; if (b.malhas[8]) for (const m of b.malhas[8].malhas) m.visible = baixo;
      if (b.nivel !== nivel) b.atrasado = true; b.nivel = nivel; b.baixo = baixo; // este nível pode ter ficado para trás enquanto estava escondido
    };
    this.aVista = [];
    for (const g of this.grupos) {
      if (!this._tronco.intersectsSphere(g.esfera)) continue; g.dist = dist(g); g.perto = g.dist < C3D_DIST_MEDIO * q * (g.perto ? 1.08 : 1);
      if (!g.perto) { for (const b of g.blocos) if (b.nivel || b.baixo) mostrar(b, 0, false); mostrar(g, soEmbaixo ? 0 : 4, false); continue; }
      if (g.nivel) mostrar(g, 0, false);
      for (const b of g.blocos) {
        if (!this._tronco.intersectsSphere(b.esfera)) continue; b.dist = dist(b);
        let n = b.dist < C3D_DIST_PERTO * q * (b.nivel === 1 ? 1.08 : 1) && cfg.modo !== 'caixa' ? 1 : 2;
        if (n === 1 && !b.malhas[1] && performance.now() > ate) { this.pendente = true; n = 2; } // muita coisa de uma vez: o resto do detalhe sai nos próximos quadros
        mostrar(b, soEmbaixo ? 0 : n, embaixo);
      }
    }
    // Trilhas de longe: as que dariam menos de 3 pixels não são desenhadas.
    const escala = camera.projectionMatrix.elements[5] * this.uniformes.uEscala.value; // pixels por unidade, a 1 de distância
    for (const g of this.aVista) {
      const r = g.nivel === 4 && g.malhas[4]; if (!r || !r.linhas) continue; const min = (3 * (topo ? 1 : g.dist)) / escala; const { comprimentos: c } = r; let a = 0; let b = c.length; while (a < b) { const m = (a + b) >> 1; if (c[m] >= min) a = m + 1; else b = m; }
      if (r.linhas.geometry.drawRange.count !== a * 2) r.linhas.geometry.setDrawRange(0, a * 2);
    }
    // Rótulos 0/1: só os dos blocos perto o bastante para serem lidos.
    if (this.malhaRotulos) {
      const vista = this.aVista.filter((b) => b.r1 > b.r0 && !soEmbaixo && b.dist < (topo ? 1e9 : this.uniformes.uDist.value)); let chave = 7; for (const b of vista) chave = (chave * 31 + b.r0 + 1) | 0;
      if (chave !== this._rotChave) { const { geometry } = this.malhaRotulos; const i = geometry.index; let n = 0; for (const b of vista) for (let k = b.r0; k < b.r1; k++) i.array[n++] = k; i.needsUpdate = true; geometry.setDrawRange(0, n); this._rotChave = chave; this._rotVista = vista; this._rotAtrasado = true; mudou = true; }
    }
    this.aVista.sort((a, b) => a.dist - b.dist); this.aVista.forEach((b, i) => { const r = b.malhas[b.nivel]; if (r) for (const m of r.malhas) m.renderOrder = Math.min(40, i); });
    this._podar(); return mudou;
  }

  /** Leva o estado da simulação para as malhas à vista. Devolve true se algo mudou de aparência. */
  atualizar(agora) {
    const motor = this.engine._motorCircuito; const sim = !!this.engine.simulationActive && !!motor; const versao = motor ? motor.versaoVisual : 0;
    const geral = versao !== this._versao || sim !== this._ligada; let mudou = false;
    if (geral) { for (const b of this.blocos) b.atrasado = true; for (const g of this.grupos) g.atrasado = true; }
    for (const b of this.aVista) { if (!b.atrasado) continue; b.atrasado = false; const r = b.malhas[b.nivel]; if (r && this._emDia(r, motor, sim)) mudou = true; }
    if (this.malhaRotulos && (geral || this._rotAtrasado)) { this._rotAtrasado = false; if (this._niveis(motor, sim)) mudou = true; }
    for (const t of this.telas || []) {
      if (!geral || agora - t.quando < 90) continue; const st = t.obj.logicState || {}; const o = st.onda; const s = `${st.reading}|${st.floating}|${o ? o.col + o.min[o.col] : ''}`; if (s === t.ult) continue;
      t.ult = s; t.quando = agora; this._pintar(t.obj, t.c); t.tex.needsUpdate = true; mudou = true;
    }
    this._versao = versao; this._ligada = sim; return mudou;
  }

  /** Só o trecho [ini, fim) do atributo vai para a placa de vídeo (juntando com o que ainda não foi). */
  static _faixa(attr, ini, fim) {
    const [f] = attr.updateRanges; if (f) { const a = Math.min(f.start, ini); f.count = Math.max(f.start + f.count, fim) - a; f.start = a; } else attr.addUpdateRange(ini, fim - ini);
    attr.needsUpdate = true;
  }

  /** Põe as peças móveis e as cores de uma malha assada de acordo com o estado da simulação. */
  _emDia(r, motor, sim) {
    const [A, R, M] = this._m; let c0 = Infinity; let c1 = 0; let p0 = Infinity; let p1 = 0; let mudou = false;
    for (const d of r.din) {
      const st = d.obj.logicState || {};
      for (let i = 0; i < d.moveis.length; i++) {
        const { p, f, A: base, v: dv } = d.moveis[i]; const v = d.v + dv;
        if (p.luz) { const on = p.luz.f(st, d.obj) ? 1 : 0; if (on === d.ult[i]) continue; d.ult[i] = on; Cena3D._recolorir(r.a.cor, v, f.nv, on ? p.luz.rgbOn : p.luz.rgbOff, on); } else {
          const g = p.rot.f(st, d.obj); if (Math.abs(g - d.ult[i]) < 0.004) continue; d.ult[i] = g; if (p.rot.eixo === 'x') R.makeRotationX(g); else if (p.rot.eixo === 'y') R.makeRotationY(g); else R.makeRotationZ(g);
          const e = M.multiplyMatrices(A.multiplyMatrices(base, R), p.local).elements; e[12] += d.obj.x; e[14] += d.obj.y; this._escrever(r.a, v, f, e, p.rgb); p0 = Math.min(p0, v); p1 = Math.max(p1, v + f.nv);
        }
        c0 = Math.min(c0, v); c1 = Math.max(c1, v + f.nv);
      }
    }
    if (p1) Cena3D._faixa(r.pos, p0 * 3, p1 * 3); if (c1) { Cena3D._faixa(r.cor, c0 * 4, c1 * 4); mudou = true; }
    const on = Cena3D._rgb(C3D_TRILHA_ON); const off = Cena3D._rgb(C3D_TRILHA_OFF); const ver = sim && this.cfg.energia;
    for (const t of r.trilhas) {
      let ini = -1; let fim = 0;
      for (let i = 0; i < t.fios.length; i++) { const v = ver && motor.redeEnergizada(t.fios[i]._rede) ? 1 : 0; if (v === t.aceso[i]) continue; t.aceso[i] = v; Cena3D._recolorir(t.cor, t.v + i * t.nv, t.nv, v ? on : off, v ? 0.6 : 0); if (ini < 0) ini = i; fim = i + 1; }
      if (fim) { Cena3D._faixa(t.attr, (t.v + ini * t.nv) * 4, (t.v + fim * t.nv) * 4); mudou = true; }
    }
    return mudou;
  }

  _niveis(motor, sim) {
    const a = this.malhaRotulos.geometry.attributes.dados; const v = a.array; let ini = -1; let fim = 0;
    for (const b of this._rotVista) {
      for (let i = b.r0; i < b.r1; i++) {
        const r = this.rotulos[i]; const n = !sim ? 2 : ((r.obj ? ((r.obj.logicState || {}).armProgress || 0) > 0.5 : motor.redeEnergizada(r.w._rede)) ? 1 : 0);
        if (v[i * 2 + 1] !== n) { v[i * 2 + 1] = n; ini = ini < 0 ? i : Math.min(ini, i); fim = Math.max(fim, i + 1); }
      }
    }
    if (fim) Cena3D._faixa(a, ini * 2, fim * 2);
    return fim > 0;
  }

  // ------------------------------------------------------------------------
  // Raio (mira, clique e gancho)
  // ------------------------------------------------------------------------

  /** Primeiro volume atingido pelo raio: { x, y, z, nx, ny, nz, dist, obj } — obj = componente, ou null (placa, chão). null = nada. */
  raio(o, d, max) {
    let t = max; let achado = null;
    const caixa = (x0, x1, y0, y1, z0, z1, obj) => {
      let a = 0; let b = t; let eixo = -1; const lo = [x0, y0, z0]; const hi = [x1, y1, z1]; const oo = [o.x, o.y, o.z]; const dd = [d.x, d.y, d.z];
      for (let k = 0; k < 3; k++) {
        if (Math.abs(dd[k]) < 1e-9) { if (oo[k] < lo[k] || oo[k] > hi[k]) return; continue; }
        let p = (lo[k] - oo[k]) / dd[k]; let q = (hi[k] - oo[k]) / dd[k]; if (p > q) [p, q] = [q, p];
        if (p > a) { a = p; eixo = k; } if (q < b) b = q; if (a > b) return;
      }
      if (eixo < 0 || a >= t) return; // começa dentro da caixa: ignora
      t = a; achado = { obj, n: [0, 1, 2].map((k) => (k === eixo ? -Math.sign(dd[k]) : 0)) };
    };
    const p = this.placa; caixa(p.x0, p.x1, this.nivelChao, 0, p.z0, p.z1, null);
    if (this.cfg.chao && d.y < 0 && o.y > this.nivelChao) { const k = (this.nivelChao - o.y) / d.y; if (k < t) { t = k; achado = { obj: null, n: [0, 1, 0] }; } }
    // Componentes: anda de célula em célula pela grade, só no trecho em que o raio está na altura deles.
    let ini = 0; let fim = t; if (Math.abs(d.y) > 1e-9) { const a = (0 - o.y) / d.y; const b = (this.alturaMax - o.y) / d.y; ini = Math.max(0, Math.min(a, b)); fim = Math.min(t, Math.max(a, b)); } else if (o.y < 0 || o.y > this.alturaMax) fim = -1;
    const vistos = new Set(); const passo = C3D_CELULA * 0.5; const h = Math.hypot(d.x, d.z); const dt = h > 1e-6 ? passo / h : Infinity; const cel = new Set();
    for (let k = ini; k <= fim; k += dt) {
      const gx = Math.floor((o.x + d.x * k) / C3D_CELULA); const gz = Math.floor((o.z + d.z * k) / C3D_CELULA);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = (gx + i) * 65536 + gz + j; if (cel.has(c)) continue; cel.add(c); for (const cx of this.caixas.get(c) || []) if (!vistos.has(cx)) { vistos.add(cx); caixa(cx.x0, cx.x1, 0, cx.h, cx.z0, cx.z1, cx.obj); } }
      if (achado && achado.obj && t < k) break;
      if (!Number.isFinite(dt)) break;
    }
    return achado ? { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t, nx: achado.n[0], ny: achado.n[1], nz: achado.n[2], dist: t, obj: achado.obj } : null;
  }

  /** Caixas de colisão perto de um ponto (sempre inclui a placa). */
  perto(x, z, raio) {
    const out = [this.placa];
    for (let gx = Math.floor((x - raio) / C3D_CELULA); gx <= Math.floor((x + raio) / C3D_CELULA); gx++) for (let gz = Math.floor((z - raio) / C3D_CELULA); gz <= Math.floor((z + raio) / C3D_CELULA); gz++) { const l = this.caixas.get(gx * 65536 + gz); if (l) for (const c of l) out.push(c); }
    return out;
  }
}
