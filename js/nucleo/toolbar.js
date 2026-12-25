/**
 * toolbar.js
 * Menu lateral (esquerda) com botões de ferramentas, estilo Blender.
 * Clicar em um botão ativa a ferramenta correspondente no engine;
 * clicar novamente desativa (voltando para a ferramenta padrão "Mão", que
 * fica sempre ativa quando nenhuma outra está). A tecla Esc também desativa
 * a ferramenta atual e volta para a "Mão" — mas só quando a própria
 * ferramenta não tinha nada próprio para tratar naquele Esc (ex.: o Fio
 * cancela seu desenho/quebra/seleção primeiro; só cai na "Mão" quando não
 * há mais nada para desfazer).
 */

/**
 * Técnica genérica de "arrastar para reordenar" — extraída de
 * Toolbar._makeButtonDraggable (mais abaixo, que continua com sua própria
 * implementação intacta, por segurança) para ser reaproveitada por outras
 * grades fora da barra lateral: fantasma (position:fixed, segue o cursor
 * DIRETO — nenhum "ghost" nativo semi-transparente do navegador, diferente
 * do drag-and-drop HTML5) + placeholder (contorno tracejado, mesmo tamanho,
 * fica no lugar do item enquanto ele "voa" preso ao cursor) + troca de
 * célula por "o cursor está DENTRO do retângulo" (não por distância — evita
 * o "tremer" perto de uma fronteira) + animação FLIP dos vizinhos afetados.
 *
 * Pedido do usuário: "faça o flip ser como na barra lateral. Só que em vez
 * de ser uma grade 2 x vários é uma grade 1 x vários" — usada por
 * Configurações (seções, ver _makeSectionsCollapsible, settings.js) e pelo
 * segundo editor de componentes (flash cards de código, ver
 * _renderScriptFlow, component-editor.js): ambos já eram pilhas verticais (1
 * coluna) por natureza, então a MESMA função serve para as duas — só o
 * container (o "group" cujos filhos diretos são as células) muda.
 *
 * @param {HTMLElement} handleEl - elemento que inicia o arrasto (mousedown) — pode ser o próprio itemEl, ou só uma "alcinha" dentro dele.
 * @param {HTMLElement} itemEl - célula de verdade que é reordenada (1 elemento = 1 célula da grade/pilha).
 * @param {HTMLElement} group - container pai (os filhos diretos são as células, na ordem atual).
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
    let lastEnteredCellKey = null; // ver comentário grande em Toolbar._makeButtonDraggable (mesma ideia, comparar por POSIÇÃO, não por elemento)
    let reorderLocked = false; // trava o teste de célula enquanto os vizinhos ainda estão em trânsito (mesmo motivo de lá)
    let reorderLockTimer = null;
    // Último vizinho com quem JÁ trocamos de lugar — pedido do usuário:
    // arrastando bem devagar rumo a um vizinho (célula adjacente, acima ou
    // abaixo), esse vizinho ficava "pulando" entre a posição antiga e a
    // nova várias vezes seguidas antes de se fixar. Causa: quando os itens
    // do grupo têm ALTURAS DIFERENTES (comum aqui — flash cards de peça são
    // baixos, blocos de código são altos), o vizinho recém-trocado pode
    // ainda estar sob o cursor (ou voltar a ficar, num arrasto bem lento)
    // assim que a trava de tempo (reorderLocked, acima) libera de novo,
    // disparando uma troca DE VOLTA com o MESMO vizinho, e assim
    // sucessivamente. Bloquear uma segunda troca consecutiva com o mesmo
    // vizinho (até o cursor passar por CIMA de outro alvo qualquer, o que
    // zera este valor mais abaixo) resolve sem precisar mexer no motivo de
    // fundo (alturas diferentes) nem no tempo da trava.
    let lastSwapTarget = null;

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

      // Tarefa #417 (usuário: "às vezes é preciso arrastar o flash card
      // quase que no final da altura do vizinho para, então, este vizinho
      // flipar"): a versão anterior testava se o CURSOR CRU estava dentro
      // do retângulo inteiro do vizinho — como o cursor segue com um
      // deslocamento fixo em relação ao ponto onde a alça foi agarrada
      // (grabOffsetY, acima), agarrar perto do TOPO de um card alto fazia
      // precisar arrastar quase a altura inteira dele (e só depois entrar
      // no vizinho) antes do cursor cru sequer alcançar o vizinho — bem
      // mais tarde do que parece necessário olhando o card sendo arrastado.
      // Testa agora o CENTRO do próprio "fantasma" (itemEl, já com
      // left/top atualizados acima, refletindo a POSIÇÃO VISUAL do card
      // sendo arrastado) contra o retângulo do vizinho — dispara assim que
      // o card arrastado "cobre" metade do vizinho, independente de onde
      // dentro do card a alça foi agarrada (mesmo limiar usado por
      // bibliotecas de arrastar-e-soltar em lista).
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
      // Mesmíssimo vizinho da troca anterior: ignora — evita o "pulando"
      // ida-e-volta em arrasto lento (ver comentário grande de
      // "lastSwapTarget", acima). Qualquer outro alvo passa normalmente.
      if (target === lastSwapTarget) return;
      lastEnteredCellKey = targetKey;

      const children = Array.from(group.children);
      const placeholderIndex = children.indexOf(placeholder);
      const targetIndex = children.indexOf(target);
      if (targetIndex === placeholderIndex) return;

      // Pedido do usuário: "no flip, às vezes, dois vizinhos mudam de
      // posição juntos, deveria ser apenas um por vez". Causa: quando o
      // cursor pula direto para uma célula a DUAS ou mais posições de
      // distância do placeholder (arrasto rápido, ou vizinhos largos),
      // saltar direto pro alvo faz TODOS os vizinhos entre as duas posições
      // se deslocarem juntos nesta mesma jogada. Corrigido limitando cada
      // jogada ao vizinho IMEDIATO na direção do alvo — só ELE troca de
      // posição com o placeholder por vez; se o cursor ainda estiver sobre
      // uma célula mais distante, os próximos eventos de mousemove completam
      // o caminho, um vizinho de cada vez.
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

class Toolbar {
  // "rootId" opcional (padrão 'toolbar', igual sempre foi): usado pelo
  // segundo editor de "Montar componente" (grade aninhada — ver
  // composite-component.js), que precisa de uma barra lateral PRÓPRIA,
  // dentro do painel do editor (não fixa na tela inteira como a de sempre)
  // — dar um id diferente evita dois elementos "#toolbar" ao mesmo tempo na
  // página (posição/CSS colidindo). As classes internas (.toolbar-group,
  // .tool-btn, ...) continuam as mesmas, então a aparência dos botões sai
  // igual sem precisar duplicar nenhum CSS — só a REGRA DE POSIÇÃO do
  // elemento raiz (#toolbar, style.css) não se aplica com um id diferente;
  // quem cria com outro id cuida de posicionar o próprio container.
  constructor(container, engine, tools, rootId = 'toolbar') {
    this.engine = engine;
    this.tools = tools;
    this.buttons = new Map();

    this.root = document.createElement('div');
    this.root.id = rootId;
    container.appendChild(this.root);

    // Duas colunas dentro da barra: ferramentas normais em cima (mão,
    // fio, criar/carregar componente, ativar animação, notificações...) e
    // componentes personalizados (relé, chave, fonte, os que o usuário
    // criar...) embaixo — separados por um espaço (ver .toolbar-group-components
    // em style.css, empurrado para o fim com margin-top: auto). Cada botão
    // decide sozinho o grupo, em _createButton, vendo se é um
    // CustomComponentTool (ver tools.js).
    this.topGroup = document.createElement('div');
    this.topGroup.className = 'toolbar-group toolbar-group-top';
    this.componentGroup = document.createElement('div');
    this.componentGroup.className = 'toolbar-group toolbar-group-components';
    this.root.appendChild(this.topGroup);
    this.root.appendChild(this.componentGroup);

    for (const tool of tools) {
      this._createButton(tool);
    }

    engine.onUnhandledEscape = () => {
      const activeTag = document.activeElement && document.activeElement.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

      const tool = this.engine.activeTool;
      if (!tool || tool.isDefaultTool) return;

      const fallback = this.tools.find((t) => t.isDefaultTool) || null;
      this.engine.setActiveTool(fallback);
      this._syncButtons();
    };
  }

  /** Adiciona uma nova ferramenta (ou ação) ao menu depois de já montado. */
  addTool(tool) {
    this.tools.push(tool);
    this._createButton(tool);
  }

  /**
   * Remove uma ferramenta já no menu (botão + tudo) — usado pela janela
   * "Componentes" (ver openComponentCatalogDialog, main.js) ao desmarcar um
   * componente para ele parar de aparecer na barra lateral (continua
   * existindo/editável, só sai do menu). Se a ferramenta removida era a
   * ATIVA no momento, volta para a "Mão" (padrão) em vez de deixar o engine
   * com uma ferramenta ativa que não tem mais botão nenhum na tela.
   */
  removeTool(tool) {
    const btn = this.buttons.get(tool.id);
    if (btn) btn.remove();
    this.buttons.delete(tool.id);
    this.tools = this.tools.filter((t) => t.id !== tool.id);

    if (this.engine.activeTool === tool) {
      const fallback = this.tools.find((t) => t.isDefaultTool) || null;
      this.engine.setActiveTool(fallback);
      this._syncButtons();
    }
  }

  _createButton(tool) {
    const btn = document.createElement('button');
    btn.className = 'tool-btn';
    btn.title = tool.label;
    btn.innerHTML = tool.icon;
    btn.addEventListener('click', () => {
      // Um clique que termina um arrasto (ver _makeButtonDraggable, abaixo)
      // não deve ATIVAR a ferramenta — soltar o botão em cima de outro pra
      // reordenar não é a mesma coisa que clicar nele de propósito.
      if (btn._justDragged) {
        btn._justDragged = false;
        return;
      }
      this._onToolButtonClick(tool);
    });

    // Ferramentas editáveis (componentes personalizados) ganham um pequeno
    // selo de "editar" no canto, para reabrir o editor pré-carregado.
    if (tool.editable) {
      const badge = document.createElement('span');
      badge.className = 'tool-edit-badge';
      badge.title = `Editar componente "${tool.label}" (abre o editor com o desenho, o script e a lógica dele)`;
      badge.innerHTML = `
        <svg viewBox="0 0 24 24" width="9" height="9">
          <path d="M3 21l1.5-5L17 3.5 20.5 7 8 19.5 3 21z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
        </svg>`;
      badge.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof tool.onEdit === 'function') tool.onEdit();
      });
      btn.appendChild(badge);
    }

    // Componentes personalizados (relé, chave, fonte, os que o usuário
    // criar/carregar) vão para o grupo de baixo; qualquer outra ferramenta
    // ou ação (mão, fio, criar componente, ativar animação, notificações...)
    // fica no grupo de cima.
    const group = tool instanceof CustomComponentTool ? this.componentGroup : this.topGroup;
    group.appendChild(btn);
    this.buttons.set(tool.id, btn);
    this._makeButtonDraggable(btn, group);
    return btn;
  }

  /**
   * Clicar e arrastar um botão da barra lateral (dentro do MESMO grupo —
   * ferramentas normais ou componentes personalizados, nunca de um grupo
   * pro outro, já que trocar de grupo mudaria o que o botão FAZ, não só
   * onde ele aparece) reordena os botões dali, estilo "reorganizar ícones".
   *
   * Baseado num "fantasma" + "placeholder" (mesma ideia de reorganizar
   * ícones de app no Android, pedida pelo usuário), em vez de mexer
   * diretamente no botão de verdade dentro da grade:
   * - Ao passar do limiar de arrasto (DRAG_THRESHOLD_PX), o botão sai da
   *   grade e vira ".tool-btn-ghost" — "position: fixed", seguindo o cursor
   *   DIRETO, sem atraso nenhum (é o que está "debaixo do dedo"). No lugar
   *   dele, na grade, fica um ".tool-btn-placeholder" (mesmo tamanho,
   *   contorno tracejado) — mantém a grade com o número certo de células, e
   *   é ele quem representa "onde o botão vai cair se soltar agora".
   * - O placeholder só muda de lugar quando o cursor ENTRA de verdade na
   *   célula de outro botão (teste de "está dentro do retângulo", não mais
   *   "está mais perto por distância") — enquanto o cursor ficar dentro da
   *   MESMA célula (do próprio placeholder ou de qualquer botão já
   *   "visitado"), nada se mexe; só ao cruzar pra dentro de uma célula
   *   DIFERENTE da última é que ele pula pra lá. Isso é o que resolve o
   *   "tremer"/piscar de perto de uma fronteira entre duas células: por
   *   distância, um ponto bem no meio de duas células podia virar "mais
   *   perto" de uma OU de outra a cada pixel de tremor do mouse — por
   *   "dentro do retângulo", cada ponto pertence no máximo a UMA célula de
   *   cada vez, sem ambiguidade nenhuma na fronteira.
   * - Quando o placeholder muda de lugar, os outros botões afetados
   *   deslizam suavemente até a nova posição (técnica FLIP: mede a posição
   *   de cada um ANTES de mexer no DOM, aplica um "transform" que os deixa
   *   VISUALMENTE onde estavam, e solta uma transição de "transform" pra
   *   nenhum no quadro seguinte — o navegador anima do "onde estava" pro
   *   "onde está de verdade" sozinho) — em vez de simplesmente pular pra
   *   posição nova, que é o que parecia "piscar".
   * - Ao soltar, o botão de verdade volta da "posição fixa" pro lugar do
   *   placeholder (que é removido) — exatamente a célula tracejada mostrada
   *   até então, preenchida pelo botão arrastado.
   *
   * Um "clique" comum (sem mover o suficiente pra contar como arrasto)
   * continua funcionando normalmente — ver DRAG_THRESHOLD_PX e
   * "_justDragged" no listener de "click" registrado em _createButton,
   * acima (precisa ficar de fora do "click" porque o gesto inteiro começa
   * e termina com eventos de mouse em baixo nível, não haveria como saber
   * ali dentro se rolou arrasto ou não).
   */
  _makeButtonDraggable(btn, group) {
    const DRAG_THRESHOLD_PX = 6;
    const FLIP_DURATION_MS = 150;

    btn.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return; // só o botão esquerdo do mouse inicia o arrasto
      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let placeholder = null;
      let grabOffsetX = 0;
      let grabOffsetY = 0;
      // Última célula "de verdade" (posição física na grade) que o cursor
      // entrou — guardada como uma CHAVE DE POSIÇÃO (x,y arredondados do
      // retângulo), não como referência ao elemento-botão em si. Isso
      // importa porque depois de uma troca o BOTÃO que estava na coluna 2
      // passa a ocupar a coluna 1 (ou vice-versa): se guardássemos "o
      // elemento A foi o último em que entrei", ao voltar o cursor pra
      // coluna 2 — que agora É o próprio A, deslizado pra lá — o teste
      // "é o mesmo de antes?" dava verdadeiro (mesmo elemento) e o swap de
      // volta era ignorado, mesmo sendo uma célula fisicamente diferente de
      // onde o cursor esteve da última vez. Comparando pela POSIÇÃO em vez
      // do elemento, entrar de novo na coluna 2 (com A lá agora) conta como
      // uma célula nova de verdade.
      let lastEnteredCellKey = null;

      // Enquanto os vizinhos estão deslizando pra nova posição (FLIP em
      // andamento), getBoundingClientRect() deles ainda reflete a posição
      // ANIMADA (em trânsito), não a posição final do layout — testar
      // "o cursor está dentro de qual retângulo" com esses valores em
      // trânsito é o que causava a alternância rápida ao arrastar de volta:
      // um vizinho podia "ganhar" o teste com um retângulo que nem é mais o
      // dele de verdade. Trava o teste de célula até a transição acabar;
      // o fantasma continua seguindo o cursor normalmente nesse meio-tempo.
      let reorderLocked = false;
      let reorderLockTimer = null;

      const startDragging = () => {
        dragging = true;
        const rect = btn.getBoundingClientRect();
        grabOffsetX = startX - rect.left;
        grabOffsetY = startY - rect.top;

        placeholder = document.createElement('div');
        placeholder.className = 'tool-btn-placeholder';
        group.insertBefore(placeholder, btn);
        group.removeChild(btn);

        btn.classList.add('tool-btn-ghost');
        btn.style.position = 'fixed';
        btn.style.left = `${rect.left}px`;
        btn.style.top = `${rect.top}px`;
        btn.style.width = `${rect.width}px`;
        btn.style.height = `${rect.height}px`;
        btn.style.margin = '0';
        document.body.appendChild(btn);
      };

      const onMove = (moveEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (!dragging) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
          startDragging();
        }

        // O fantasma segue o cursor DIRETO — sem transição, sem atraso.
        btn.style.left = `${moveEvent.clientX - grabOffsetX}px`;
        btn.style.top = `${moveEvent.clientY - grabOffsetY}px`;

        // Enquanto os vizinhos ainda estão deslizando da rodada anterior,
        // não testa célula nenhuma — evita pegar um retângulo em trânsito e
        // ficar alternando de volta e pra frente (ver comentário grande lá
        // em cima, onde "reorderLocked" é declarado).
        if (reorderLocked) return;

        // Botão de verdade cuja célula CONTÉM o cursor agora (não "o mais
        // perto" — o cursor precisa estar mesmo DENTRO do retângulo dele).
        // Sem nenhum (cursor num vão entre células, sobre o próprio
        // placeholder, ou fora da grade) ou na mesma célula da última vez:
        // o placeholder fica exatamente onde está, sem alternar nada.
        const siblings = Array.from(group.children).filter((el) => el !== placeholder);
        let target = null;
        let targetKey = null;
        for (const sib of siblings) {
          const r = sib.getBoundingClientRect();
          if (moveEvent.clientX >= r.left && moveEvent.clientX <= r.right
            && moveEvent.clientY >= r.top && moveEvent.clientY <= r.bottom) {
            target = sib;
            // Arredonda pra não deixar micro-diferenças de sub-pixel
            // fazerem a mesma célula parecer "nova" à toa.
            targetKey = `${Math.round(r.left)},${Math.round(r.top)}`;
            break;
          }
        }
        if (!target || targetKey === lastEnteredCellKey) return;
        lastEnteredCellKey = targetKey;

        // FLIP: guarda a posição de cada irmão ANTES de reordenar...
        const firstRects = new Map();
        for (const sib of siblings) firstRects.set(sib, sib.getBoundingClientRect());

        const children = Array.from(group.children);
        const placeholderIndex = children.indexOf(placeholder);
        const targetIndex = children.indexOf(target);
        if (placeholderIndex < targetIndex) group.insertBefore(placeholder, target.nextSibling);
        else group.insertBefore(placeholder, target);

        // ...e anima cada um da posição antiga pra nova (desliza, não pula).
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

        // Trava o teste de célula até os vizinhos terminarem de deslizar
        // (ver "reorderLocked", acima) — só destrava se algum de fato
        // animou; se não animou nada (raro, mas possível) não há trânsito
        // pra esperar.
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
        if (reorderLockTimer) clearTimeout(reorderLockTimer);
        if (!dragging) return;

        group.insertBefore(btn, placeholder);
        group.removeChild(placeholder);
        btn.classList.remove('tool-btn-ghost');
        btn.style.position = '';
        btn.style.left = '';
        btn.style.top = '';
        btn.style.width = '';
        btn.style.height = '';
        btn.style.margin = '';

        btn._justDragged = true;
        this._syncToolOrderFromDom();
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  /**
   * Depois de um arrasto (ver _makeButtonDraggable, acima), reconstrói
   * this.tools na mesma ordem visual atual dos botões (grupo de cima
   * primeiro, depois o de componentes) — mantém a lista consistente com a
   * tela para qualquer código que dependa da ordem dela (ex.: a sessão
   * salva os componentes numa ordem baseada em toolbar.tools, ver
   * session.js) em vez de deixá-la "presa" na ordem de criação original.
   */
  _syncToolOrderFromDom() {
    const idsInOrder = [
      ...Array.from(this.topGroup.children),
      ...Array.from(this.componentGroup.children),
    ]
      .filter((el) => el.classList.contains('tool-btn'))
      .map((el) => {
        for (const [id, b] of this.buttons) if (b === el) return id;
        return null;
      })
      .filter((id) => id !== null);

    const byId = new Map(this.tools.map((t) => [t.id, t]));
    this.tools = idsInOrder.map((id) => byId.get(id)).filter(Boolean);
  }

  /** Atualiza o ícone/título de um botão já existente (ex.: após editar um componente). */
  refreshButton(tool) {
    const btn = this.buttons.get(tool.id);
    if (!btn) return;
    const badge = btn.querySelector('.tool-edit-badge');
    btn.innerHTML = tool.icon;
    btn.title = tool.label;
    if (badge) btn.appendChild(badge);
  }

  _onToolButtonClick(tool) {
    // Botões de alternância (ex.: "Ativar animação") ligam/desligam um modo
    // global, independente de qual ferramenta de grade está ativa — não
    // mexem em engine.activeTool.
    if (tool.isToggle) {
      tool.active = !tool.active;
      if (typeof tool.onToggle === 'function') tool.onToggle(this.engine, tool.active);
      this._syncButtons();
      return;
    }

    // Botões de ação (ex.: "Criar componente") apenas disparam uma ação,
    // sem virar a ferramenta ativa da grade.
    if (tool.isAction) {
      tool.onInvoke(this.engine);
      return;
    }

    // A "Mão" é a ferramenta padrão: clicar nela sempre a ativa (não alterna para "nenhuma").
    if (tool.isDefaultTool) {
      this.engine.setActiveTool(tool);
      this._syncButtons();
      return;
    }

    const isCurrentlyActive = this.engine.activeTool === tool;
    const fallback = this.tools.find((t) => t.isDefaultTool) || null;
    this.engine.setActiveTool(isCurrentlyActive ? fallback : tool);
    this._syncButtons();
  }

  _syncButtons() {
    for (const [id, btn] of this.buttons) {
      const tool = this.tools.find((t) => t.id === id);
      const isActive = tool && tool.isToggle
        ? !!tool.active
        : !!this.engine.activeTool && this.engine.activeTool.id === id;
      btn.classList.toggle('active', isActive);
    }
  }
}
