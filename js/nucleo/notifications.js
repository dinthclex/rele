/**
 * notifications.js
 * Feed de eventos: cada mensagem aparece como uma caixinha (toast) que some
 * sozinha depois de alguns segundos, e todas ficam guardadas num histórico
 * acessível por um botão na barra lateral.
 */

const NOTIFICATION_DURATION_MS = 5000;

/**
 * Mensagens de notify() podem marcar um trecho — normalmente o "caminho"
 * pra achar/mudar a configuração relacionada (ex.: `Configurações →
 * "Otimização automática por FPS baixo"`, ver setupAutoPerformanceOptimizer,
 * main.js) — envolvendo-o em [[assim]]. _renderMessageHtml troca isso por um
 * <span class="toast-path"> com um destaque suave, diferente do resto do
 * texto (ver .toast-path/.nh-message .toast-path, style.css), tanto no toast
 * quanto na linha correspondente do histórico. Escapa o resto da mensagem
 * antes (mesmo sendo sempre texto escrito à mão neste app, não input de
 * usuário nenhum) — só por precaução, já que passamos a usar innerHTML em
 * vez de textContent.
 */
function _escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function _renderNotificationMessageHtml(message) {
  return _escapeHtml(message).replace(/\[\[(.+?)\]\]/g, '<span class="toast-path">$1</span>');
}

class NotificationCenter {
  constructor() {
    this.history = []; // { message, time }

    this.toastContainer = document.createElement('div');
    this.toastContainer.id = 'toast-container';
    document.body.appendChild(this.toastContainer);

    this._buildHistoryPanel();
  }

  /**
   * Registra um evento: mostra o toast e guarda no histórico.
   *
   * `action` é opcional — `{ label, iconSvg, onClick }` — usado pela suboção
   * "apenas apresentar a notificação" da otimização automática por FPS baixo
   * (ver setupAutoPerformanceOptimizer/applyAutoOptimizations, main.js):
   * em vez de só avisar, o toast (e a linha do histórico) ganham um botão
   * com o mesmo ícone da opção, como se fizesse parte do caminho mostrado
   * na mensagem (ex.: "...→ [[Configurações → "Otimização..."]] [ícone Ativar agora]").
   */
  notify(message, action) {
    const entry = { message, time: new Date(), action: action || null };
    this.history.push(entry);
    this._showToast(entry);
    this._appendHistoryRow(entry);
  }

  /**
   * Constrói o botão de ação (rótulo + ícone opcional) usado tanto no toast
   * quanto na linha de histórico. Clicar chama `action.onClick()` uma única
   * vez e desabilita o próprio botão em seguida (evita ativar duas vezes se
   * o toast e a linha do histórico ficarem visíveis ao mesmo tempo).
   */
  _buildActionButton(action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action-btn';
    if (action.iconSvg) {
      const iconWrap = document.createElement('span');
      iconWrap.className = 'toast-action-btn-icon';
      iconWrap.innerHTML = action.iconSvg;
      btn.appendChild(iconWrap);
    }
    const labelSpan = document.createElement('span');
    labelSpan.textContent = action.label || 'Ativar';
    btn.appendChild(labelSpan);
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (btn.disabled) return;
      btn.disabled = true;
      btn.classList.add('done');
      if (typeof action.onClick === 'function') action.onClick();
    });
    return btn;
  }

  /**
   * Toast individual — some sozinho depois de NOTIFICATION_DURATION_MS, MAS
   * passar o cursor por cima pausa a contagem inteira enquanto o mouse
   * estiver ali (inclusive interrompendo a animação de sumir, se já tiver
   * começado) — só volta a contar depois que o cursor sair de cima, e a
   * contagem reinicia DO ZERO nesse momento (não continua de onde tinha
   * parado antes de passar o mouse), pedido explícito do usuário.
   */
  _showToast(entry) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = _renderNotificationMessageHtml(entry.message);
    if (entry.action) {
      toast.classList.add('has-action');
      toast.appendChild(this._buildActionButton(entry.action));
    }
    this.toastContainer.appendChild(toast);

    // próximo quadro, para a transição de entrada realmente animar
    requestAnimationFrame(() => toast.classList.add('show'));

    let hideTimer = null;

    const onFadeEnd = () => toast.remove();

    const startFadeOut = () => {
      hideTimer = null;
      toast.classList.remove('show');
      toast.classList.add('hide');
      toast.addEventListener('transitionend', onFadeEnd, { once: true });
    };

    const scheduleHide = () => {
      hideTimer = setTimeout(startFadeOut, NOTIFICATION_DURATION_MS);
    };

    toast.addEventListener('mouseenter', () => {
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      // Já tinha começado a sumir quando o cursor chegou: cancela a
      // animação de saída e volta a mostrar normalmente (sem o listener de
      // "transitionend" antigo, senão ele removeria o toast na próxima
      // transição que terminar, mesmo sendo a de VOLTA pra visível).
      if (toast.classList.contains('hide')) {
        toast.removeEventListener('transitionend', onFadeEnd);
        toast.classList.remove('hide');
        toast.classList.add('show');
      }
    });

    toast.addEventListener('mouseleave', scheduleHide);

    scheduleHide();
  }

  _buildHistoryPanel() {
    const panel = document.createElement('div');
    panel.id = 'notification-history';
    panel.innerHTML = `
      <div class="nh-header">
        <span>Eventos</span>
        <button type="button" class="nh-close-btn" title="Fechar">&times;</button>
      </div>
      <div class="nh-list"></div>
    `;
    document.body.appendChild(panel);

    this.historyPanel = panel;
    this.historyList = panel.querySelector('.nh-list');
    panel.querySelector('.nh-close-btn').addEventListener('click', () => this.hideHistory());
  }

  _appendHistoryRow(entry) {
    const row = document.createElement('div');
    row.className = 'nh-row';

    const timeEl = document.createElement('span');
    timeEl.className = 'nh-time';
    timeEl.textContent = entry.time.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    const messageEl = document.createElement('span');
    messageEl.className = 'nh-message';
    messageEl.innerHTML = _renderNotificationMessageHtml(entry.message);

    row.appendChild(timeEl);
    row.appendChild(messageEl);
    if (entry.action) {
      row.classList.add('has-action');
      row.appendChild(this._buildActionButton(entry.action));
    }
    this.historyList.appendChild(row);
    this.historyList.scrollTop = this.historyList.scrollHeight;
  }

  showHistory() {
    this.historyPanel.classList.add('open');
  }

  hideHistory() {
    this.historyPanel.classList.remove('open');
  }

  toggleHistory() {
    this.historyPanel.classList.toggle('open');
  }
}

/** Ação de menu (não é uma ferramenta de grade): mostra/esconde o histórico de eventos. */
function createNotificationHistoryAction(center) {
  return {
    id: 'notification-history',
    label: 'Histórico de eventos',
    isAction: true,
    icon: `
      <svg viewBox="0 0 24 24" width="20" height="20">
        <circle cx="12" cy="12" r="8" stroke="#e8a33d" stroke-width="1.5" fill="none"/>
        <path d="M12 8v5l3 2" stroke="#e8a33d" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`,
    onInvoke: () => center.toggleHistory(),
  };
}
