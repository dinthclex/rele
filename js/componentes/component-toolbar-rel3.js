/**
 * component-toolbar-rel3.js
 *
 * Componente "Relé3 (ícone)" — o mesmo ícone do "Relé2 (ícone)"
 * (component-toolbar-rel2.js: haste diagonal + bobina, mesmas proporções e
 * mesma posição de terminais), só que desta vez montado INTEIRAMENTE com o
 * que já existe no editor "Criar componente" — sem nenhum drawScript à mão:
 *
 *   1. Ferramenta "Terminal": os 5 de sempre (nf, na, coilA, comum, coilB),
 *      nas mesmas posições do Relé2.
 *   2. Ferramenta "Reta", com QUADROS-CHAVE em duas animações ("energizado"
 *      e "repouso") — a mesma técnica já usada no "Relé (reconstruído)"
 *      (l3/l4 lá): uma reta só (a haste), ligando o comum a um ponto que se
 *      desloca entre o lado do NF e o lado do NA conforme a bobina liga ou
 *      desliga. A ponta dessa reta já nasce um pouco além da lateral
 *      interna de NF/NA (mesmo "ultrapassar" do Relé2), calculado à mão.
 *   3. Ferramenta "Elipse" (3 delas, se sobrepondo um pouco): a bobina — o
 *      editor só desenha elipse INTEIRA (sem meio-círculo), então a "onda"
 *      da bobina vira 3 bolinhas emendadas, em vez dos meios-círculos
 *      manuais do Relé2 — é o mais perto que dá pra chegar só com essa
 *      peça, sem recorrer a script.
 *   4. Painel "Lógica"/"Script" → aba "JSON": logicRules (comum-NA quando a
 *      bobina tem 12V em qualquer polaridade, comum-NF por padrão) — mesma
 *      regra usada pelo "Relé (reconstruído)". As animações usam "when" nas
 *      mesmas condições, para saber qual das duas (energizado/repouso)
 *      mostrar.
 *   5. "Baixar componente": gera este arquivo .js, no mesmo formato que o
 *      botão realmente produz (window.BUNDLED_COMPONENTS.push(...)).
 *
 * "Relé (ícone)" e "Relé2 (ícone)" continuam exatamente como estavam, sem
 * nenhuma alteração — este é um componente novo e independente.
 *
 * Para usar: salve este arquivo na mesma pasta do index.html e adicione,
 * em index.html (antes de main.js), a linha:
 *   <script src="component-toolbar-rel3.js"></script>
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  id: 'component-1785700000020-rel3',
  name: 'Relé3 (ícone)',
  width: 100,
  height: 124,
  boxes: [],
  lines: [
    {
      id: 'haste',
      x1: 0, y1: 52, x2: -33, y2: -54.6,
      color: '#2196f3',
      strokeWidth: 3,
      keyframes: {
        energized: { '0': { x2: -33, y2: -54.6 }, '5': { x2: 33, y2: -54.6 } },
        nf: { '0': { x2: 33, y2: -54.6 }, '5': { x2: -33, y2: -54.6 } },
      },
    },
    { id: 'lead-coilA', x1: -18, y1: 45, x2: -18, y2: 38, color: '#333' },
    { id: 'lead-coilB', x1: 18, y1: 45, x2: 18, y2: 38, color: '#333' },
  ],
  ellipses: [
    { id: 'coil1', x: -19, y: 31, width: 14, height: 14, color: '#9c7a3c' },
    { id: 'coil2', x: -7, y: 31, width: 14, height: 14, color: '#9c7a3c' },
    { id: 'coil3', x: 5, y: 31, width: 14, height: 14, color: '#9c7a3c' },
  ],
  texts: [],
  animations: [
    {
      id: 'energized',
      name: 'Energizado',
      startTime: 0,
      endTime: 0.2,
      frameCount: 6,
      loop: false,
      when: [
        [{ terminal: 'coilA', op: '==', value: 0 }, { terminal: 'coilB', op: '==', value: 12 }],
        [{ terminal: 'coilA', op: '==', value: 12 }, { terminal: 'coilB', op: '==', value: 0 }],
      ],
    },
    { id: 'nf', name: 'Repouso', startTime: 0, endTime: 0.2, frameCount: 6, loop: false },
  ],
  terminals: [
    { id: 't1', x: -35, y: -45, role: 'nf' },
    { id: 't2', x: 35, y: -45, role: 'na' },
    { id: 't3', x: -18, y: 45, role: 'coilA' },
    { id: 't4', x: 0, y: 52, role: 'common' },
    { id: 't5', x: 18, y: 45, role: 'coilB' },
  ],
  nodes: [],
  contacts: [],
  sources: [],
  timers: [],
  workingVoltage: 12,
  resistors: [
    { a: 'coilA', b: 'coilB', ohms: 350 },
  ],
  logicRules: [
    { when: [{ terminal: 'coilA', op: '==', value: 0 }, { terminal: 'coilB', op: '==', value: 12 }], connect: [['common', 'na']] },
    { when: [{ terminal: 'coilA', op: '==', value: 12 }, { terminal: 'coilB', op: '==', value: 0 }], connect: [['common', 'na']] },
    { when: [], connect: [['common', 'nf']] },
  ],
  __sourceFile: 'component-toolbar-rel3.js',
});
