/**
 * dialog.js
 * Pequena caixa de diálogo modal para perguntas com múltiplas escolhas
 * (ex.: "atualizar componente existente" ou "carregar como novo").
 */

/**
 * Mostra um diálogo com botões de escolha e devolve uma Promise com o
 * "value" do botão clicado (ou null se o usuário cancelar/fechar).
 */
function showChoiceDialog({ title = '', message = '', choices = [] }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'choice-dialog-overlay';

    const panel = document.createElement('div');
    panel.className = 'choice-dialog-panel';

    if (title) {
      const titleEl = document.createElement('div');
      titleEl.className = 'choice-dialog-title';
      titleEl.textContent = title;
      panel.appendChild(titleEl);
    }

    if (message) {
      const messageEl = document.createElement('div');
      messageEl.className = 'choice-dialog-message';
      messageEl.textContent = message;
      panel.appendChild(messageEl);
    }

    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'choice-dialog-buttons';

    function finish(value) {
      overlay.remove();
      document.removeEventListener('keydown', onKeyDown);
      resolve(value);
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') finish(null);
    }
    document.addEventListener('keydown', onKeyDown);

    choices.forEach((choice) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-dialog-btn' + (choice.primary ? ' primary' : '');
      btn.textContent = choice.label;
      btn.addEventListener('click', () => finish(choice.value));
      buttonsEl.appendChild(btn);
    });

    panel.appendChild(buttonsEl);
    overlay.appendChild(panel);

    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) finish(null);
    });

    document.body.appendChild(overlay);
  });
}

/**
 * Menu de botão direito (contextmenu) PRÓPRIO do projeto — usado tanto na
 * grade principal quanto no editor de componentes (ver engine.onContextMenu
 * em main.js, e o listener "contextmenu" equivalente do editor, em
 * component-editor.js) para substituir o menu nativo do navegador.
 *
 * items: lista de { label, onClick, disabled, separator, icon } — um item com
 * "separator: true" só desenha uma linha divisória (demais campos são
 * ignorados nesse caso). "icon" (opcional) é uma string de HTML/SVG pequena,
 * desenhada à esquerda do texto (ver ".ctx-menu-item-icon", style.css) —
 * usado, por exemplo, pelo seletor de "Desenho" do barramento
 * (makeIconPicker, bus-editor.js), onde cada opção mostra como o barramento
 * ficaria visualmente, não só o nome. Posicionado em (screenX, screenY) —
 * pixels de tela — e fechado sozinho ao clicar fora, apertar Esc, rolar a
 * roda do mouse, ou escolher qualquer item.
 */
function showContextMenu(screenX, screenY, items) {
  // Só pode haver um menu de contexto aberto por vez — fecha o anterior
  // (se houver) antes de abrir este, mesma ideia de qualquer menu nativo.
  const existing = document.querySelector('.ctx-menu-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.className = 'ctx-menu-overlay';

  const menu = document.createElement('div');
  menu.className = 'ctx-menu';

  items.forEach((item) => {
    if (item.separator) {
      const sep = document.createElement('div');
      sep.className = 'ctx-menu-separator';
      menu.appendChild(sep);
      return;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ctx-menu-item';
    if (item.icon) {
      const iconEl = document.createElement('span');
      iconEl.className = 'ctx-menu-item-icon';
      iconEl.innerHTML = item.icon;
      btn.appendChild(iconEl);
    }
    const labelEl = document.createElement('span');
    labelEl.textContent = item.label;
    btn.appendChild(labelEl);
    if (item.disabled) btn.disabled = true;
    btn.addEventListener('click', () => {
      close();
      if (!item.disabled && typeof item.onClick === 'function') item.onClick();
    });
    menu.appendChild(btn);
  });

  overlay.appendChild(menu);
  document.body.appendChild(overlay);

  // Posiciona depois de já estar no DOM (precisa do tamanho real do menu
  // para não deixar passar da borda da tela).
  const rect = menu.getBoundingClientRect();
  const left = Math.min(screenX, window.innerWidth - rect.width - 4);
  const top = Math.min(screenY, window.innerHeight - rect.height - 4);
  menu.style.left = `${Math.max(4, left)}px`;
  menu.style.top = `${Math.max(4, top)}px`;

  function close() {
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown);
  }
  function onKeyDown(e) {
    if (e.key === 'Escape') close();
  }
  document.addEventListener('keydown', onKeyDown);
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) close();
  });
  overlay.addEventListener('contextmenu', (e) => e.preventDefault());
  overlay.addEventListener('wheel', () => close());
}

/**
 * Mostra um diálogo com campos de formulário simples (texto, número ou
 * seleção) e devolve uma Promise com um objeto { chave: valor } dos campos
 * (ou null se o usuário cancelar/fechar). Usado, por exemplo, para
 * configurar a tensão e o tipo (contínua/alternada) de uma fonte.
 */
function showFormDialog({ title = '', fields = [], confirmLabel = 'OK', cancelLabel = 'Cancelar', preview = null, message = '' }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'choice-dialog-overlay';

    const panel = document.createElement('div');
    panel.className = 'choice-dialog-panel form-dialog-panel';

    if (title) {
      const titleEl = document.createElement('div');
      titleEl.className = 'choice-dialog-title';
      titleEl.textContent = title;
      panel.appendChild(titleEl);
    }

    // "message": aviso opcional em texto simples, logo abaixo do título —
    // usado, por exemplo, em openEditComponentDefaultsDialog (main.js) para
    // deixar claro que aqueles campos mudam o valor de FÁBRICA do
    // componente (afeta TODAS as instâncias já colocadas na grade que não
    // tenham um ajuste próprio, e as futuras também), bem diferente de
    // editar uma única instância isolada pela caixa de informações.
    if (message) {
      const messageEl = document.createElement('div');
      messageEl.className = 'form-dialog-message';
      messageEl.textContent = message;
      panel.appendChild(messageEl);
    }

    // "preview": um elemento (ex.: <canvas>) opcional, mostrado logo abaixo
    // do título — usado para dar contexto visual (ex.: o símbolo da peça, ver
    // _buildPreviewWithIcon em component-editor.js) antes dos campos do
    // formulário em si.
    if (preview) {
      const previewWrap = document.createElement('div');
      previewWrap.className = 'form-dialog-preview';
      previewWrap.appendChild(preview);
      panel.appendChild(previewWrap);
    }

    const form = document.createElement('div');
    form.className = 'form-dialog-fields';

    const inputs = {};
    fields.forEach((field) => {
      const row = document.createElement('label');
      row.className = 'form-dialog-row';

      const labelEl = document.createElement('span');
      labelEl.className = 'form-dialog-label';
      labelEl.textContent = field.label;
      row.appendChild(labelEl);

      if (field.type === 'static') {
        // campo somente leitura (ex.: os terminais que um fio liga): não entra no resultado
        const staticEl = document.createElement('div');
        staticEl.className = 'form-dialog-static';
        staticEl.textContent = field.value;
        row.appendChild(staticEl);
        form.appendChild(row);
        return;
      }

      let input;
      if (field.type === 'select') {
        input = document.createElement('select');
        (field.options || []).forEach((opt) => {
          const optEl = document.createElement('option');
          optEl.value = opt.value;
          optEl.textContent = opt.label;
          if (opt.value === field.value) optEl.selected = true;
          input.appendChild(optEl);
        });
      } else if (field.type === 'checkbox') {
        // Linha em ROW (rótulo ao lado da caixinha, não empilhado em cima —
        // faz mais sentido pra uma pergunta curta tipo "aplicar a todos").
        row.classList.add('form-dialog-row-checkbox');
        input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!field.value;
      } else {
        input = document.createElement('input');
        input.type = field.type || 'text';
        if (field.step !== undefined) input.step = field.step;
        if (field.value !== undefined) input.value = field.value;
        if (field.sugestoes && field.sugestoes.length) { // lista que aparece ao digitar, sem impedir outro valor
          const lista = document.createElement('datalist'); lista.id = `sugestoes-${field.key}`; field.sugestoes.forEach((s) => { const o = document.createElement('option'); o.value = s; lista.appendChild(o); });
          row.appendChild(lista); input.setAttribute('list', lista.id);
        }
      }
      input.className = 'form-dialog-input';
      row.appendChild(input);
      input.addEventListener('input', () => { delete row.dataset.erro; });
      inputs[field.key] = { el: input, row, type: field.type, disabledWhen: field.disabledWhen || null, valida: field.valida || null };
      form.appendChild(row);
    });

    // "disabledWhen": { key, equals } opcional em qualquer campo (ver, ex.,
    // o campo "Valor próprio (V)" da porta lógica em tools.js) — desabilita
    // este campo (visualmente e de verdade, sem deixar editar) sempre que o
    // campo referenciado por "key" estiver com o valor "equals". Reage a
    // mudanças no campo controlador em tempo real (evento "change"), e já
    // aplica o estado inicial certo assim que o formulário abre.
    for (const key of Object.keys(inputs)) {
      const entry = inputs[key];
      if (!entry.disabledWhen) continue;
      const controller = inputs[entry.disabledWhen.key];
      if (!controller) continue;
      const applyDisabled = () => {
        entry.el.disabled = controller.el.value === entry.disabledWhen.equals;
      };
      controller.el.addEventListener('change', applyDisabled);
      applyDisabled();
    }

    panel.appendChild(form);

    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'choice-dialog-buttons';

    function finish(value) {
      overlay.remove();
      document.removeEventListener('keydown', onKeyDown);
      resolve(value);
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        finish(null);
        return;
      }
      // Enter confirma o formulário (como clicar no botão de confirmar), a
      // menos que esteja dentro de um <select> aberto ou de um botão focado
      // (nesses casos, Enter já tem um comportamento próprio do navegador).
      if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
        e.preventDefault();
        confirmBtn.click();
      }
    }
    document.addEventListener('keydown', onKeyDown);

    // cancelLabel: null/'' omite o botão de cancelar (ex.: diálogo somente-leitura, com um único "Fechar")
    if (cancelLabel) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'choice-dialog-btn';
      cancelBtn.textContent = cancelLabel;
      cancelBtn.addEventListener('click', () => finish(null));
      buttonsEl.appendChild(cancelBtn);
    }

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'choice-dialog-btn primary';
    confirmBtn.textContent = confirmLabel;
    confirmBtn.addEventListener('click', () => {
      const result = {}; let errado = null;
      for (const key of Object.keys(inputs)) {
        const { el, row, type, valida } = inputs[key];
        result[key] = type === 'checkbox' ? el.checked : (type === 'number' ? parseFloat(el.value) : el.value);
        // "valida" (opcional no campo): devolve a frase do erro, mostrada embaixo dele, e a janela não fecha.
        const erro = valida && !el.disabled ? valida(result[key]) : null;
        if (erro) { row.dataset.erro = erro; errado = errado || el; } else delete row.dataset.erro;
      }
      if (errado) { errado.focus(); return; }
      finish(result);
    });

    buttonsEl.appendChild(confirmBtn);
    panel.appendChild(buttonsEl);
    overlay.appendChild(panel);

    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) finish(null);
    });

    document.body.appendChild(overlay);

    const firstInput = form.querySelector('input, select');
    if (firstInput) firstInput.focus();
  });
}

/**
 * Deixa um painel de diálogo já criado (ex.: ".choice-dialog-panel", ".cc-panel",
 * ".ce-panel") REDIMENSIONÁVEL e REPOSICIONÁVEL, do mesmo jeito que os
 * submenus/painéis flutuantes do Blender (referência enviada pelo usuário):
 *
 * - Contorno preto simples (".fp-outline") ao redor do painel inteiro, pra
 *   destacar de onde ele começa/termina — igual ao contorno visto na
 *   referência 1.
 * - Duas alças de redimensionar, nos cantos SUPERIOR DIREITO e INFERIOR
 *   ESQUERDO (mesmos dois cantos usados na referência 1 — os outros dois
 *   não recebem alça nenhuma) — arrastar uma delas muda largura/altura,
 *   mantendo o canto OPOSTO fixo no lugar.
 * - Um "pixel" colorido no canto superior esquerdo (mesma ideia dos dois
 *   pixels avermelhados da referência 2 — aqui só um, já que não há vários
 *   submenus empilhados pra reordenar entre si, só a posição do painel na
 *   tela) — arrastar a partir dele MOVE o painel inteiro; enquanto arrasta,
 *   um contorno tracejado cinza-escuro (".fp-drag-preview") acompanha o
 *   cursor mostrando onde o painel vai cair, igual ao "contorno cinza
 *   escuro" da referência 2 — o painel de verdade só pula pra lá ao soltar
 *   o botão.
 *
 * "contentSelector" (opcional): o elemento DENTRO do painel que deve rolar
 * (overflow-y: auto) conforme o painel é redimensionado — sem isso, o
 * conteúdo simplesmente transbordaria por baixo dos botões ao encolher o
 * painel. Se omitido, o próprio "panel" rola inteiro.
 *
 * Precisa ser chamado DEPOIS do painel já estar no DOM de verdade (dentro
 * do overlay, já anexado a document.body) — usa getBoundingClientRect()
 * para descobrir o tamanho/posição atuais (o painel normalmente chega aqui
 * centralizado pelo flex do overlay — ver ".choice-dialog-overlay",
 * style.css) e travar esses mesmos valores em "position: fixed" com
 * left/top/width/height explícitos, saindo do layout flex do overlay (um
 * elemento "position: fixed" é posicionado relativo à JANELA, não ao pai,
 * então continua funcionando normalmente mesmo com o overlay pai ainda
 * usando "display: flex; align-items: center; justify-content: center").
 */
/**
 * Cobre a tela inteira com um overlay TRANSPARENTE (sem nenhum efeito visual
 * próprio) mostrando o cursor CSS indicado, enquanto uma alça de
 * mover/redimensionar estiver sendo arrastada (mousedown até mouseup) — usado
 * por makeFloatingPanel (abaixo) e pelas alças de mover do HUD/painel de
 * depuração de desempenho (ver hud.js). Sem isto, o cursor "correto" da alça
 * só aparecia enquanto o ponteiro estivesse EXATAMENTE em cima dela (um
 * quadradinho de 12x12 pixels) — um arrasto de verdade tira o cursor dali a
 * cada instante (ninguém arrasta o mouse perfeitamente parado dentro de
 * 12px), e o que aparecia por baixo (ex.: o cursor da FERRAMENTA ativa da
 * grade, quando a alça flutua bem em cima do canvas, como o HUD) tomava o
 * lugar por uma fração de segundo — visualmente "piscando" entre os dois
 * (bug relatado pelo usuário, ex.: "cruz" do canvas x "mão" da alça).
 * Devolve uma função que remove o overlay (chamar no mouseup).
 */
function beginDragCursorOverride(cursor) {
  const el = document.createElement('div');
  el.style.position = 'fixed';
  el.style.inset = '0';
  el.style.zIndex = '999999';
  el.style.cursor = cursor;
  document.body.appendChild(el);
  return () => el.remove();
}

function makeFloatingPanel(panel, { contentSelector = null, minWidth = 220, minHeight = 140 } = {}) {
  if (!panel || !panel.getBoundingClientRect) return;

  const rect = panel.getBoundingClientRect();
  panel.classList.add('fp-container', 'fp-outline');
  panel.style.position = 'fixed';
  panel.style.margin = '0';
  panel.style.left = `${Math.round(rect.left)}px`;
  panel.style.top = `${Math.round(rect.top)}px`;
  panel.style.width = `${Math.round(rect.width)}px`;
  panel.style.height = `${Math.round(rect.height)}px`;
  // "max-width"/"max-height" de fábrica (ex.: ".choice-dialog-panel" tem
  // max-width:340px) atrapalhariam crescer além desse limite ao arrastar a
  // alça de redimensionar — agora que o tamanho é controlado à mão (width/
  // height explícitos acima), não faz mais sentido continuar limitando.
  panel.style.maxWidth = 'none';
  panel.style.maxHeight = 'none';

  // "auto" (não "scroll"): a barra só deve aparecer quando o conteúdo de
  // verdade não couber no tamanho atual — encolher/aumentar o painel via
  // alça de redimensionar decide isso a cada quadro, sem precisar de nada
  // manual aqui. A classe "fp-scroll" só existe pra estilizar a aparência
  // da barra (ver .fp-scroll::-webkit-scrollbar, style.css) — não afeta
  // quando ela aparece.
  const contentEl = contentSelector ? panel.querySelector(contentSelector) : null;
  if (contentEl) {
    contentEl.style.flex = '1 1 auto';
    contentEl.style.minHeight = '0';
    contentEl.style.overflowY = 'auto';
    contentEl.style.overflowX = 'auto';
    contentEl.classList.add('fp-scroll');
  } else {
    panel.style.overflowY = 'auto';
    panel.style.overflowX = 'auto';
    panel.classList.add('fp-scroll');
  }

  const makeHandle = (className) => {
    const handle = document.createElement('div');
    handle.className = `fp-resize-handle ${className}`;
    panel.appendChild(handle);
    return handle;
  };

  // Canto superior direito: arrastar muda LARGURA (dx) e ALTURA/TOPO (dy
  // invertido — subir aumenta a altura empurrando o topo pra cima, mantendo
  // o canto inferior esquerdo fixo).
  const handleTR = makeHandle('fp-resize-tr');
  handleTR.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = panel.getBoundingClientRect();
    const endDragCursor = beginDragCursorOverride('nesw-resize');

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const newWidth = Math.max(minWidth, startRect.width + dx);
      const newHeight = Math.max(minHeight, startRect.height - dy);
      const newTop = startRect.bottom - newHeight;
      panel.style.width = `${newWidth}px`;
      panel.style.height = `${newHeight}px`;
      panel.style.top = `${newTop}px`;
    };
    const onUp = () => {
      endDragCursor();
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });

  // Canto inferior esquerdo: arrastar muda LARGURA/ESQUERDA (dx invertido —
  // ir pra esquerda aumenta a largura empurrando a borda esquerda, mantendo
  // o canto superior direito fixo) e ALTURA (dy).
  const handleBL = makeHandle('fp-resize-bl');
  handleBL.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = panel.getBoundingClientRect();
    const endDragCursor = beginDragCursorOverride('nesw-resize');

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const newWidth = Math.max(minWidth, startRect.width - dx);
      const newHeight = Math.max(minHeight, startRect.height + dy);
      const newLeft = startRect.right - newWidth;
      panel.style.width = `${newWidth}px`;
      panel.style.height = `${newHeight}px`;
      panel.style.left = `${newLeft}px`;
    };
    const onUp = () => {
      endDragCursor();
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });

  // "Pixel" de reposicionar (canto superior esquerdo) — ver comentário
  // grande da função, acima.
  const moveHandle = document.createElement('div');
  moveHandle.className = 'fp-move-handle';
  moveHandle.title = 'Arrastar para reposicionar';
  panel.appendChild(moveHandle);
  attachFloatingPanelMoveHandler(panel, moveHandle);
}

/**
 * Liga o gesto de "arrastar para mover" (usado pelo pixel ".fp-move-handle",
 * acima) a QUALQUER elemento — extraído à parte para que outras janelas
 * possam reaproveitar o mesmo gesto num elemento PRÓPRIO, em vez do pixel
 * genérico do canto. Pedido do usuário (Configurações): "transforme a parte
 * onde diz 'Configurações' na parte em que se pode clicar e arrastar para
 * mover a janela, retire a grade de pontos" — ver openSettingsDialog,
 * settings.js, que remove seu próprio ".fp-move-handle" e chama esta função
 * passando o título como "handleEl" no lugar dele.
 */
function attachFloatingPanelMoveHandler(panel, handleEl) {
  // "Magnetizador" (pedido do usuário: "deve funcionar com todas as
  // janelas da nossa interface") — registra este painel (Configurações/
  // Editor de componentes/catálogo de componentes, via makeFloatingPanel)
  // no MESMO grupo do HUD/painel de depuração/minimapa/Menu 3D
  // ("window._floatingPanelsForMagnet", ver hud.js, que carrega ANTES
  // deste arquivo — ver index.html), para que arrastar qualquer um perto
  // de outro (ou perto da borda da tela) magnetize dos dois lados. Também
  // ganha "clicar traz pra frente" de graça, pelo mesmo motivo.
  if (typeof window !== 'undefined' && Array.isArray(window._floatingPanelsForMagnet)
    && !window._floatingPanelsForMagnet.includes(panel)) {
    window._floatingPanelsForMagnet.push(panel);
  }
  panel.addEventListener('mousedown', () => {
    if (typeof _bringFloatingPanelToFront === 'function') _bringFloatingPanelToFront(panel);
  });

  handleEl.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = panel.getBoundingClientRect();
    const endDragCursor = beginDragCursorOverride('move');
    // Zera o estado de magnetização (ver "_magnetizeFloatingRect", hud.js) —
    // cada arrasto novo começa sem nenhum lock herdado do arrasto anterior.
    panel._magnetState = { left: null, top: null };

    const preview = document.createElement('div');
    preview.className = 'fp-drag-preview';
    preview.style.left = `${startRect.left}px`;
    preview.style.top = `${startRect.top}px`;
    preview.style.width = `${startRect.width}px`;
    preview.style.height = `${startRect.height}px`;
    document.body.appendChild(preview);

    const computePos = (ev) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const p = typeof _magnetizeFloatingRect === 'function'
        ? _magnetizeFloatingRect(startRect.left + dx, startRect.top + dy, startRect.width, startRect.height, panel)
        : { left: startRect.left + dx, top: startRect.top + dy };
      // A alça tem de continuar alcançável: solta para fora da tela, a janela
      // não tinha mais como ser trazida de volta.
      return { left: Math.max(80 - startRect.width, Math.min(p.left, window.innerWidth - 80)), top: Math.max(0, Math.min(p.top, window.innerHeight - 30)) };
    };
    const onMove = (ev) => {
      const { left, top } = computePos(ev);
      preview.style.left = `${left}px`;
      preview.style.top = `${top}px`;
    };
    const onUp = (ev) => {
      const { left, top } = computePos(ev);
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
      preview.remove();
      endDragCursor();
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });
}
