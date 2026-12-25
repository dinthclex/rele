# Barra lateral com arrastar-para-reordenar (ghost + placeholder + FLIP)

Este documento descreve, para reaproveitamento por uma IA (ou qualquer
desenvolvedor) em **outros projetos**, a técnica de UI usada na barra lateral
do projeto "Relé" (`toolbar.js`) e demonstrada isoladamente no arquivo
`barra-lateral.html` (mesma pasta). A técnica não depende de nada específico
do projeto Relé — é uma grade de botões (ou cartões) em que arrastar um item
o reordena entre os demais, com uma animação suave, sem nenhuma biblioteca
externa (vanilla JS + CSS puro).

Arquivo de referência funcional: `barra-lateral.html` — abra no navegador
para ver/testar o comportamento antes de portar o código.

## 1. O efeito, em uma frase

Ao arrastar um item, ele vira um "fantasma" que segue o cursor diretamente
(sem atraso, sem o "ghost" nativo semitransparente do drag-and-drop HTML5);
no lugar dele, na grade, fica um retângulo tracejado ("placeholder") do
mesmo tamanho; ao passar por cima de outro item, o placeholder troca de
lugar com ele e os vizinhos afetados **deslizam** suavemente até a nova
posição (em vez de "pular"), usando a técnica FLIP (First-Last-Invert-Play).
Ao soltar, o item real volta a ocupar o lugar do placeholder.

## 2. Os quatro ingredientes (por que funciona)

1. **Fantasma `position: fixed`** — o item arrastado sai do fluxo normal do
   documento e passa a seguir `clientX`/`clientY` do mouse 1:1, sem
   interpolação. É o que dá a sensação de "estar preso ao dedo".
2. **Placeholder** — um `<div>` vazio do mesmo tamanho do item, inserido no
   lugar dele na grade. Mantém a contagem de células e a geometria do layout
   estáveis enquanto o item de verdade está fora do fluxo.
3. **Teste "o cursor está DENTRO do retângulo do vizinho"** (não "está mais
   perto por distância"). Cada ponto do espaço pertence a, no máximo, UMA
   célula por vez — elimina o "tremor"/alternância perto de uma fronteira
   entre duas células, que um teste por distância sempre tem (um ponto no
   meio de duas células pode virar "mais perto" de uma ou de outra a cada
   pixel de tremor do mouse).
4. **Animação FLIP dos vizinhos** — antes de mover o placeholder no DOM,
   mede-se a posição (`getBoundingClientRect`) de cada vizinho ("First");
   move-se o placeholder; mede-se a posição nova de cada vizinho ("Last");
   aplica-se um `transform: translate(...)` que os deixa VISUALMENTE onde
   estavam ("Invert"); no quadro seguinte, remove-se esse transform com uma
   `transition` ligada ("Play") — o navegador anima do "onde estava" para o
   "onde está" sozinho, sem re-executar nenhum layout complexo.

## 3. Função genérica reaproveitável

O próprio projeto já extraiu uma versão genérica desta técnica (usada tanto
na barra lateral quanto em outras grades verticais do app — seções de um
painel de configurações, cartões de um fluxo). Esta é a peça para copiar
para um projeto novo; funciona com qualquer grade cujos filhos diretos sejam
as células a reordenar (1 coluna ou várias, não importa).

```js
/**
 * makeGhostReorderable(handleEl, itemEl, group, opts)
 *
 * @param {HTMLElement} handleEl - elemento que inicia o arrasto (mousedown)
 *   — pode ser o próprio itemEl, ou só uma "alcinha" dentro dele.
 * @param {HTMLElement} itemEl - célula de verdade que é reordenada (1
 *   elemento = 1 célula da grade/pilha).
 * @param {HTMLElement} group - container pai (os filhos diretos são as
 *   células, na ordem atual).
 * @param {object} [opts] - { ghostClass, placeholderClass, onReorder(), onDragEnd() }.
 */
function makeGhostReorderable(handleEl, itemEl, group, opts = {}) {
  const DRAG_THRESHOLD_PX = 6;
  const FLIP_DURATION_MS = 150;

  handleEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return; // só o botão esquerdo do mouse inicia o arrasto
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    let placeholder = null;
    let grabOffsetX = 0;
    let grabOffsetY = 0;
    let lastEnteredCellKey = null; // comparar por POSIÇÃO, não por elemento (ver seção 5)
    let reorderLocked = false;     // trava o teste de célula enquanto os vizinhos ainda estão em trânsito
    let reorderLockTimer = null;
    let lastSwapTarget = null;     // evita troca ida-e-volta com o MESMO vizinho em arrasto lento (ver seção 5)

    const startDragging = () => {
      dragging = true;
      const rect = itemEl.getBoundingClientRect();
      grabOffsetX = startX - rect.left;
      grabOffsetY = startY - rect.top;

      placeholder = document.createElement('div');
      placeholder.className = opts.placeholderClass || 'ghost-reorder-placeholder';
      placeholder.style.width = `${rect.width}px`;
      placeholder.style.height = `${rect.height}px`;
      group.insertBefore(placeholder, itemEl);
      group.removeChild(itemEl);

      if (opts.ghostClass) itemEl.classList.add(opts.ghostClass);
      itemEl.style.position = 'fixed';
      itemEl.style.left = `${rect.left}px`;
      itemEl.style.top = `${rect.top}px`;
      itemEl.style.width = `${rect.width}px`;
      itemEl.style.height = `${rect.height}px`;
      itemEl.style.margin = '0';
      itemEl.style.zIndex = '99999';
      document.body.appendChild(itemEl);
    };

    const onMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        startDragging();
      }

      itemEl.style.left = `${moveEvent.clientX - grabOffsetX}px`;
      itemEl.style.top = `${moveEvent.clientY - grabOffsetY}px`;

      if (reorderLocked) return;

      // Testa o CENTRO do fantasma (não o cursor cru) contra o retângulo do
      // vizinho — dispara assim que o item arrastado "cobre" metade do
      // vizinho, não só quando o cursor cru (que pode estar em qualquer
      // ponto dentro do item, dependendo de onde foi agarrado) o alcança.
      const ghostRect = itemEl.getBoundingClientRect();
      const ghostCenterX = ghostRect.left + ghostRect.width / 2;
      const ghostCenterY = ghostRect.top + ghostRect.height / 2;
      const siblings = Array.from(group.children).filter((el) => el !== placeholder);
      let target = null;
      let targetKey = null;
      for (const sib of siblings) {
        const r = sib.getBoundingClientRect();
        if (ghostCenterX >= r.left && ghostCenterX <= r.right
          && ghostCenterY >= r.top && ghostCenterY <= r.bottom) {
          target = sib;
          targetKey = `${Math.round(r.left)},${Math.round(r.top)}`;
          break;
        }
      }
      if (!target || targetKey === lastEnteredCellKey) return;
      if (target === lastSwapTarget) return;
      lastEnteredCellKey = targetKey;

      const children = Array.from(group.children);
      const placeholderIndex = children.indexOf(placeholder);
      const targetIndex = children.indexOf(target);
      if (targetIndex === placeholderIndex) return;

      // Limita cada jogada ao vizinho IMEDIATO na direção do alvo — evita
      // que vários vizinhos "pulem" juntos quando o cursor salta direto
      // para uma célula distante (arrasto rápido).
      const step = targetIndex > placeholderIndex ? 1 : -1;
      const swapTarget = children[placeholderIndex + step];
      if (!swapTarget || swapTarget === placeholder) return;

      const firstRects = new Map();
      for (const sib of siblings) firstRects.set(sib, sib.getBoundingClientRect());

      if (step > 0) group.insertBefore(placeholder, swapTarget.nextSibling);
      else group.insertBefore(placeholder, swapTarget);
      lastSwapTarget = swapTarget;

      let anyAnimated = false;
      for (const sib of siblings) {
        const first = firstRects.get(sib);
        const last = sib.getBoundingClientRect();
        const deltaX = first.left - last.left;
        const deltaY = first.top - last.top;
        if (!deltaX && !deltaY) continue;
        anyAnimated = true;
        sib.style.transition = 'none';
        sib.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
        requestAnimationFrame(() => {
          sib.style.transition = `transform ${FLIP_DURATION_MS}ms ease`;
          sib.style.transform = '';
        });
      }

      if (typeof opts.onReorder === 'function') opts.onReorder();

      if (anyAnimated) {
        reorderLocked = true;
        if (reorderLockTimer) clearTimeout(reorderLockTimer);
        reorderLockTimer = setTimeout(() => {
          reorderLocked = false;
          reorderLockTimer = null;
        }, FLIP_DURATION_MS);
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (!dragging) return;
      group.insertBefore(itemEl, placeholder);
      group.removeChild(placeholder);
      if (opts.ghostClass) itemEl.classList.remove(opts.ghostClass);
      itemEl.style.position = '';
      itemEl.style.left = '';
      itemEl.style.top = '';
      itemEl.style.width = '';
      itemEl.style.height = '';
      itemEl.style.margin = '';
      itemEl.style.zIndex = '';
      if (typeof opts.onDragEnd === 'function') opts.onDragEnd();
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });
}
```

### Uso mínimo

```js
// group: o container cujos FILHOS DIRETOS são as células (ex.: uma <div>
// com display:flex/grid). itemEl: a própria célula. handleEl: normalmente
// o mesmo elemento que itemEl (arrastar o item inteiro), ou uma "alcinha"
// menor dentro dele.
Array.from(group.children).forEach((cell) => {
  makeGhostReorderable(cell, cell, group, {
    ghostClass: 'item-ghost',
    placeholderClass: 'item-placeholder',
    onDragEnd: () => {
      // ordem final: Array.from(group.children), na ordem visual atual
    },
  });
});
```

`opts.onReorder()` dispara a cada troca (útil pra persistir/emitir a ordem
em tempo real); `opts.onDragEnd()` dispara uma vez, ao soltar.

## 4. CSS necessário

Só três classes, nenhuma delas com layout próprio embutido na função (o
`position: fixed`/tamanho do fantasma e o tamanho do placeholder são
aplicados via JS, `style.*`, na própria função acima) — o resto é
puramente visual/tema, livre para adaptar:

```css
/* aplicada ao ITEM sendo arrastado (opts.ghostClass) */
.item-ghost {
  opacity: 0.95;
  transform: scale(1.08);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.55);
  z-index: 1000;
  pointer-events: none;   /* importante: sem isto, o fantasma "rouba" o
                              próprio mouseup/mousemove do gesto */
  cursor: grabbing;
}

/* aplicada ao PLACEHOLDER (opts.placeholderClass) */
.item-placeholder {
  border: 1px dashed rgba(255, 255, 255, 0.25);
  border-radius: 3px;
  box-sizing: border-box;
}
```

A célula em si (`itemEl`) só precisa ter dimensões previsíveis
(`getBoundingClientRect()` é usado o tempo todo) — funciona com qualquer
`display` (flex, grid, block), inclusive itens de alturas DIFERENTES entre
si (ver seção 5, "lastSwapTarget").

## 5. Decisões de design — POR QUE cada detalhe existe

Estas notas evitam reintroduzir bugs já corrigidos, caso a técnica seja
adaptada:

- **Comparar por posição (`targetKey`), nunca por referência de elemento.**
  Depois de uma troca, o elemento que estava na "coluna 2" passa a ocupar a
  "coluna 1" fisicamente (ou vice-versa). Guardar "o último elemento em que
  entrei" faria o teste "é o mesmo de antes?" dar verdadeiro (mesmo
  elemento) mesmo entrando numa célula fisicamente diferente. A chave usada
  é a posição arredondada do retângulo (`${Math.round(r.left)},${Math.round(r.top)}`).
- **`reorderLocked` durante a transição.** Enquanto os vizinhos ainda estão
  deslizando (FLIP em andamento), `getBoundingClientRect()` deles reflete a
  posição ANIMADA (em trânsito), não a final — testar contra isso causa
  alternância rápida ao arrastar de volta. Trava o teste de célula até a
  `transition` acabar (mesmo tempo de `FLIP_DURATION_MS`); o fantasma
  continua seguindo o cursor normalmente nesse meio-tempo.
- **`lastSwapTarget` — evita "pulando" em arrasto lento.** Quando os itens
  têm alturas diferentes, o vizinho recém-trocado pode continuar sob o
  cursor (ou voltar a ficar) assim que `reorderLocked` libera de novo,
  disparando uma troca DE VOLTA com o mesmo vizinho, repetidamente.
  Bloqueia uma segunda troca consecutiva com o MESMO alvo até o cursor
  passar por cima de outro qualquer.
- **Teste pelo CENTRO do fantasma, não pelo cursor cru.** O cursor segue com
  um deslocamento fixo em relação a onde a alça foi agarrada
  (`grabOffsetX/Y`). Agarrar perto do topo de um item alto faria precisar
  arrastar quase a altura inteira dele antes do cursor cru alcançar o
  vizinho. Testar o centro do item (já reposicionado) dispara a troca assim
  que ele "cobre" metade do vizinho, independente de onde foi agarrado.
- **Um vizinho por vez, mesmo com salto grande do cursor.** Sem o `step`
  (limitar ao vizinho IMEDIATO na direção do alvo), um cursor que pula
  direto duas ou mais posições à frente faria TODOS os vizinhos
  intermediários se deslocarem juntos numa jogada só, em vez de um degrau
  de cada vez.
- **Mutar objetos existentes em vez de recriar, se a ordem alimentar algum
  modelo de dados por trás (fora do escopo desta função, mas relevante ao
  portar).** Se os itens representam objetos com estado próprio (não é o
  caso da barra lateral, que só reordena `this.tools`), prefira reordenar o
  ARRAY por referência (mesmos objetos, nova ordem), nunca recriar objetos —
  qualquer identidade compartilhada (ex.: seleção atual, referências
  cruzadas) sobrevive assim.
- **Limiar de arrasto (`DRAG_THRESHOLD_PX = 6`).** Sem ele, todo clique
  normal (mousedown + pequeníssimo movimento involuntário + mouseup) vira um
  "arrasto" de fato, disparando o fantasma por engano. Um clique real nunca
  passa desse limiar.
- **Suprimir o `click` que segue um arrasto.** Soltar o botão em cima de
  outro para reordenar dispara um evento `click` nativo do navegador (mesmo
  elemento, mouseup sobre ele). Se o clique tiver uma ação própria (abrir
  algo, ativar uma ferramenta), marque uma flag (`el._justDragged = true`)
  em `onDragEnd`/`onUp` e verifique-a no início do listener de `click`,
  resetando-a — evita que "soltar para reordenar" dispare a ação do item
  por engano.

## 6. Visual / tema (para replicar a aparência, não só o comportamento)

O visual da barra lateral do Relé (ver `barra-lateral.html` para a
referência viva):

- **Painel:** fundo `rgba(40, 40, 40, 0.9)`, borda `1px solid rgba(255,255,255,0.08)`,
  `border-radius: 4px`, `padding: 4px`, sobre um fundo de página `#1e1e1e`.
- **Botão/célula:** `36×36px`, `border-radius: 3px`, fundo transparente;
  hover `rgba(255,255,255,0.08)`; estado "ativo" `rgba(232,163,61,0.2)` com
  borda `#e8a33d` (âmbar — cor de destaque do projeto).
- **Ícones:** SVG inline `20×20`, `viewBox` variável, `stroke`/`fill`
  diretamente no SVG (não CSS) — permite cada ícone ter sua própria cor
  temática (azul `#4fc3f7` para fiação/eletricidade, verde `#8bc34a` para
  simulação/terminais, âmbar `#e8a33d` para ferramentas de edição, cinza
  `#ccc` para utilitários).
  `pointer-events: none` no `<svg>` — sem isso, cliques no desenho interno
  do ícone (não no `<button>`) podem escapar do listener.
  attribution: `<button class="tool-btn"><svg>...</svg></button>`, ícone
  puramente decorativo, título via atributo `title` do botão (tooltip
  nativo do navegador, sem tooltip customizado).
- **Grade:** duas colunas fixas de 36px (`grid-template-columns: repeat(2, 36px)`),
  `gap: 4px` entre células — funciona igual de bem como coluna única
  (`display:flex; flex-direction:column`) para pilhas verticais 1×vários
  (ver `makeGhostReorderable`, escrita justamente para servir os dois
  casos).
- **Selo de "editável" (opcional):** círculo pequeno (`14×14px`) no canto
  inferior direito do botão (`position:absolute; bottom:-3px; right:-3px`),
  ícone de lápis, para itens que abrem um editor além de sua ação normal —
  usa `e.stopPropagation()` no próprio clique do selo para não disparar o
  clique do botão por baixo.
- **Rolagem:** barra de rolagem fina customizada, aplicada globalmente:
  `scrollbar-width: thin; scrollbar-color: #5a5a5a rgba(0,0,0,0.15)` (Firefox)
  + `::-webkit-scrollbar` de 10px com trilho quase invisível (Chrome/Edge).

## 7. Checklist para portar para um projeto novo

1. Copiar `makeGhostReorderable` (seção 3) sem alterações — é
   propositalmente independente de qualquer classe `Tool`/`Engine`/estado
   externo, só manipula DOM.
2. Criar o container da grade (`group`) com os itens já dentro, como filhos
   diretos.
3. Chamar `makeGhostReorderable(item, item, group, opts)` para cada item
   (ou para uma alça específica dentro dele, se não quiser que o item
   inteiro inicie o arrasto).
4. Adicionar as duas classes de CSS (seção 4) — ajustar cores/tamanhos ao
   tema do novo projeto livremente; a MECÂNICA não depende de nenhum valor
   específico de cor/tamanho.
5. Se a ordem dos itens alimenta algum estado (lista salva, preferências,
   etc.), ler a ordem final em `opts.onDragEnd` via
   `Array.from(group.children)` e persistir dali.
6. (Opcional) Se os itens tiverem um clique com ação própria, seguir a nota
   "Suprimir o `click` que segue um arrasto" (seção 5).

## 8. Onde ver funcionando

- `barra-lateral.html` (mesma pasta) — demonstração isolada, grade 2 colunas
  (ferramentas) + grade 2 colunas (componentes), tema escuro completo,
  pronta para abrir direto no navegador.
- No projeto de origem (Relé): `toolbar.js` — `Toolbar._makeButtonDraggable`
  (versão "hardcoded" para a barra, com o mesmo comportamento) e
  `makeGhostReorderable` (versão genérica, reaproveitada por
  `settings.js`/`component-editor.js` para outras grades verticais do
  mesmo app).
