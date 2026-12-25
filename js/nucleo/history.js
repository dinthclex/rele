/**
 * history.js
 * Desfazer/Refazer (Ctrl+Z / Ctrl+Shift+Z ou Ctrl+Y) — usado em DOIS lugares
 * INDEPENDENTES, cada um com sua PRÓPRIA instância de UndoManager e sua
 * PRÓPRIA pilha:
 *   1) a grade principal (ver undoManager em main.js) — colocar/mover/apagar
 *      componente, criar/apagar fio, arrastar nó, etc.
 *   2) o editor de componentes (ver this._undoManager em ComponentEditor,
 *      component-editor.js) — inserir/apagar/arrastar qualquer peça
 *      (terminal, contato, nó, temporizador, fonte, caixa/reta/elipse/texto).
 * As duas pilhas nunca se misturam: Ctrl+Z dentro do editor aberto desfaz só
 * o que foi feito ALI, sem tocar na grade principal por trás; Ctrl+Z fora do
 * editor desfaz só a grade. Cada UndoManager não sabe da existência do
 * outro — são só duas instâncias separadas desta mesma classe genérica.
 *
 * Estratégia: em vez de reverter cada ação individualmente (o que exigiria
 * escrever um "comando" próprio, com desfazer/refazer, para cada uma das
 * várias ferramentas), guarda uma pilha de INSTANTÂNEOS inteiros da cena
 * (ou do componente sendo editado). Desfazer = restaurar o instantâneo
 * anterior; refazer = restaurar o que foi desfeito. Mais simples e muito
 * menos propenso a esquecer um caso, ao custo de guardar mais alguns
 * objetos JSON em memória (tranquilo para o tamanho de grade/componente
 * deste projeto) — nada é gravado em disco/localStorage, só em memória,
 * então desfazer/refazer não sobrevive a recarregar a página.
 *
 * A classe é genérica: recebe duas funções no construtor, snapshotFn()
 * (monta o instantâneo atual) e restoreFn(data) (aplica um instantâneo de
 * volta) — quem instancia decide DE ONDE vem e PARA ONDE vai esse
 * instantâneo (grade principal: buildSessionData/restoreSceneSnapshot;
 * editor: _buildCenteredDefinition/_loadDefinition, ver component-editor.js).
 *
 * Quem chama record(label): ANTES de qualquer ação que mude a cena/
 * componente — cada chamada empilha o estado de COMO ESTAVA IMEDIATAMENTE
 * ANTES daquela ação específica, junto com um RÓTULO descrevendo a ação que
 * está prestes a acontecer (ex.: "Componente movido", "Fio criado"...) — o
 * rótulo é só para a janela de "Histórico" (ver showHistoryDialog, mais
 * abaixo); o desfazer/refazer em si funciona igual, com ou sem rótulo.
 *
 * --- Janela de "Histórico" (lista de ações, com "pular direto") ---
 * Cada entrada de undoStack/redoStack agora é { label, data } em vez de só
 * "data". Isso permite reconstruir a lista CRONOLÓGICA completa de ações já
 * registradas nesta sessão (ver getHistoryList): undoStack guarda, em ordem,
 * as ações ainda "aplicadas" (dos mais antigas às mais recentes que não
 * foram desfeitas); redoStack guarda as que já foram desfeitas, só que
 * empilhadas na ordem inversa (a última desfeita fica no topo) — por isso
 * getHistoryList devolve "undoStack + redoStack invertido", que é
 * exatamente a ordem em que as ações foram originalmente feitas.
 * jumpTo(index) aproveita o undo()/redo() já existentes, chamando um ou
 * outro em sequência até o "undoStack.length" bater com o índice pedido —
 * não precisa de nenhuma lógica nova de restauração.
 */
class UndoManager {
  constructor(snapshotFn, restoreFn, maxSize = 50) {
    this.snapshotFn = snapshotFn; // () => data — monta o instantâneo atual
    this.restoreFn = restoreFn;   // (data) => void — aplica um instantâneo de volta
    this.maxSize = maxSize;
    this.undoStack = []; // [{ label, data }] — ações já aplicadas, mais antiga primeiro
    this.redoStack = []; // [{ label, data }] — ações desfeitas, mais recente-desfeita no topo (fim do array)
    // Evita empilhar um novo instantâneo achando que é uma ação nova
    // enquanto o PRÓPRIO undo()/redo() está restaurando a cena.
    this._restoring = false;
    // Notifica quem quiser saber que a pilha mudou (ex.: a janela de
    // Histórico aberta, para se atualizar sozinha) — só uma lista simples de
    // callbacks, nada de framework de eventos.
    this._listeners = [];
  }

  onChange(fn) {
    this._listeners.push(fn);
    return () => { this._listeners = this._listeners.filter((f) => f !== fn); };
  }

  _notify() {
    this._listeners.forEach((fn) => fn());
  }

  snapshot() {
    return this.snapshotFn();
  }

  /**
   * Chamado ANTES de qualquer ação que mude a cena. Limpa a pilha de
   * "refazer" (nova ação = novo futuro).
   *
   * Alguns pontos de chamada gravam "por garantia" mesmo sem ter certeza de
   * que algo vai realmente mudar (ex.: um clique que pode ou não acertar uma
   * peça) — para essas chamadas não empilharem um instantâneo idêntico ao
   * do topo (o que faria o usuário precisar apertar Ctrl+Z duas vezes para
   * ver alguma mudança de verdade), compara com o topo atual e ignora se for
   * exatamente igual.
   *
   * "label": texto curto descrevendo a ação prestes a acontecer (ex.:
   * "Componente movido") — só usado pela janela de Histórico; se omitido,
   * cai num rótulo genérico.
   */
  record(label) {
    if (this._restoring) return;
    const data = this.snapshot();
    const top = this.undoStack[this.undoStack.length - 1];
    if (top !== undefined && JSON.stringify(top.data) === JSON.stringify(data)) return;
    this.undoStack.push({ label: label || 'Ação', data });
    if (this.undoStack.length > this.maxSize) this.undoStack.shift();
    this.redoStack = [];
    this._notify();
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  undo() {
    if (!this.canUndo()) return false;
    const entry = this.undoStack.pop();
    this.redoStack.push({ label: entry.label, data: this.snapshot() });
    this._restoring = true;
    this.restoreFn(entry.data);
    this._restoring = false;
    this._notify();
    return true;
  }

  redo() {
    if (!this.canRedo()) return false;
    const entry = this.redoStack.pop();
    this.undoStack.push({ label: entry.label, data: this.snapshot() });
    this._restoring = true;
    this.restoreFn(entry.data);
    this._restoring = false;
    this._notify();
    return true;
  }

  /**
   * Lista cronológica de TODAS as ações já registradas nesta sessão (as
   * ainda aplicadas + as já desfeitas), cada uma com { label, applied } —
   * "applied" indica se está aplicada agora (índice < undoStack.length) ou
   * "escurecida"/desfeita (índice >= undoStack.length, ainda no redoStack).
   * O índice de cada item nesta lista é o que se passa para jumpTo().
   */
  getHistoryList() {
    const future = this.redoStack.slice().reverse();
    const all = this.undoStack.concat(future);
    return all.map((entry, i) => ({ label: entry.label, index: i, applied: i < this.undoStack.length }));
  }

  /** Índice (na lista de getHistoryList) da última ação aplicada agora; -1 se nenhuma. */
  currentIndex() {
    return this.undoStack.length - 1;
  }

  /**
   * Pula direto para o estado logo APÓS a ação de índice "index" (ver
   * getHistoryList) — index === -1 significa "estado inicial" (desfaz tudo).
   * Só chama undo()/redo() o número de vezes necessário; cada um já cuida de
   * mover a entrada certa entre as duas pilhas.
   */
  jumpTo(index) {
    const target = index + 1; // tamanho desejado de undoStack
    let moved = false;
    while (this.undoStack.length > target && this.canUndo()) { this.undo(); moved = true; }
    while (this.undoStack.length < target && this.canRedo()) { this.redo(); moved = true; }
    return moved;
  }
}

/** Ação de menu: desfazer a última ação registrada na grade. */
function createUndoAction(undoManager, notificationCenter) {
  return {
    id: 'undo-action',
    label: 'Desfazer (Ctrl+Z)',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <path d="M7 8H16a5 5 0 0 1 0 10h-3" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M10 4 6 8l4 4" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`,
    onInvoke: () => {
      if (undoManager.undo()) notificationCenter.notify('Ação desfeita.');
      else notificationCenter.notify('Nada para desfazer.');
    },
  };
}

/** Ação de menu: refazer a última ação desfeita. */
function createRedoAction(undoManager, notificationCenter) {
  return {
    id: 'redo-action',
    label: 'Refazer (Ctrl+Shift+Z)',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <path d="M17 8H8a5 5 0 0 0 0 10h3" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M14 4 18 8l-4 4" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`,
    onInvoke: () => {
      if (undoManager.redo()) notificationCenter.notify('Ação refeita.');
      else notificationCenter.notify('Nada para refazer.');
    },
  };
}

/**
 * Ação de menu: abre a janela de "Histórico" (lista de ações do
 * undoManager dado, com "pular direto" — ver showHistoryDialog).
 */
function createHistoryAction(undoManager) {
  return {
    id: 'history-action',
    label: 'Histórico',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <path d="M12 7v5l3.5 2" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M4 12a8 8 0 1 1 2.5 5.8" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M4 8v4h4" fill="none" stroke="#ccc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`,
    onInvoke: () => showHistoryDialog(undoManager),
  };
}

/**
 * Janela de "Histórico": lista TODAS as ações já feitas (ver
 * UndoManager.getHistoryList), da mais antiga para a mais nova, com um item
 * extra fixo no topo ("Estado inicial", índice -1). Clicar num item pula
 * direto para logo depois daquela ação (jumpTo) — pode ser vários
 * desfazer/refazer de uma vez só. Itens depois do ponto atual (já
 * desfeitos) aparecem "escurecidos" (opacidade reduzida); clicar num deles
 * os traz de volta (e a ele mesmo) para "aplicado". A lista se atualiza
 * sozinha (ver undoManager.onChange) sempre que alguma ação nova é
 * registrada, desfeita ou refeita — inclusive por Ctrl+Z/Ctrl+Shift+Z feito
 * fora desta janela, enquanto ela está aberta.
 */
function showHistoryDialog(undoManager) {
  const overlay = document.createElement('div');
  overlay.className = 'choice-dialog-overlay';

  const panel = document.createElement('div');
  panel.className = 'choice-dialog-panel ce-history-panel';

  const titleEl = document.createElement('div');
  titleEl.className = 'choice-dialog-title';
  titleEl.textContent = 'Histórico';
  panel.appendChild(titleEl);

  const list = document.createElement('div');
  list.className = 'ce-history-list';
  panel.appendChild(list);

  function renderList() {
    list.innerHTML = '';
    const current = undoManager.currentIndex();

    const makeRow = (index, label, applied) => {
      const row = document.createElement('div');
      row.className = 'ce-history-item' + (applied ? '' : ' ce-history-item-future') + (index === current ? ' ce-history-item-current' : '');
      row.textContent = label;
      row.addEventListener('click', () => {
        undoManager.jumpTo(index);
      });
      list.appendChild(row);
    };

    makeRow(-1, 'Estado inicial', current === -1);
    undoManager.getHistoryList().forEach((entry) => makeRow(entry.index, entry.label, entry.applied));

    // Mantém o item atual visível (a lista pode crescer bastante numa sessão longa).
    const currentEl = list.querySelector('.ce-history-item-current');
    if (currentEl) currentEl.scrollIntoView({ block: 'nearest' });
  }

  renderList();
  const unsubscribe = undoManager.onChange(renderList);

  const buttonsEl = document.createElement('div');
  buttonsEl.className = 'choice-dialog-buttons';

  function finish() {
    unsubscribe();
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown);
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') finish();
  }
  document.addEventListener('keydown', onKeyDown);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'choice-dialog-btn primary';
  closeBtn.textContent = 'Fechar';
  closeBtn.addEventListener('click', finish);
  buttonsEl.appendChild(closeBtn);

  panel.appendChild(buttonsEl);
  overlay.appendChild(panel);

  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) finish();
  });

  document.body.appendChild(overlay);
}
