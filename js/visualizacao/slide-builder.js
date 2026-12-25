/**
 * slide-builder.js
 *
 * "Modo de montagem de slides reutilizáveis" — pedido do usuário. A ideia:
 * em vez de um roteiro FIXO escrito à mão (ver presenter.js — o "Apresentador
 * do projeto", com passos e ações programadas neste arquivo), o usuário monta
 * o circuito de verdade na grade principal, do jeito que quiser (com todas as
 * ferramentas normais), e vai "fotografando" cada estado como um SLIDE (com
 * uma legenda escrita por ele) — uma sequência dessas fotos forma uma
 * "sequência de slides" que pode ser salva num arquivo .json PRÓPRIO
 * (separado do arquivo de sessão/projeto — ver session.js), reaberto depois,
 * reordenado, e reproduzido como uma apresentação passo a passo. "Reutilizável"
 * porque o arquivo da sequência não pertence a nenhum projeto específico:
 * pode ser salvo, levado, e reaberto em qualquer sessão do simulador.
 *
 * Cada slide é simplesmente { caption, sceneData }, onde "sceneData" é o
 * MESMO formato usado por sessões/desfazer (ver buildSessionData, session.js,
 * e restoreSceneSnapshot, main.js) — nenhum formato novo de serialização
 * precisou ser inventado, reaproveitando código já testado extensivamente.
 *
 * Reprodução (ver openSlideDeckPlayer): em vez de recriar uma grade ISOLADA
 * à parte (como presenter.js faz, com seu próprio <canvas>/Engine), o player
 * usa a GRADE DE VERDADE (engine principal) e troca de slide chamando
 * restoreSceneSnapshot(slide.sceneData) — a mesma função que o desfazer/
 * refazer já usa. Antes de começar, guarda um instantâneo do estado atual do
 * projeto (buildSessionData) e o restaura ao encerrar a apresentação, então
 * o projeto de verdade do usuário volta exatamente como estava, mesmo tendo
 * sido "sobrescrito" temporariamente por cada slide durante a reprodução.
 *
 * Módulo isolado de propósito (pedido do usuário: "se falhar um módulo, não
 * prejudica o resto"): só é acionado sob demanda (botão nas Configurações);
 * se este arquivo não carregar, ou algo aqui falhar, o resto do app (sessão,
 * desfazer, apresentação com roteiro fixo, etc.) continua funcionando
 * normalmente. Nada aqui é persistido em localStorage — decks são arquivos
 * próprios, como sessões (ver ui-prefs.js, cujo comentário reforça a mesma
 * separação: preferência de interface vs. dado de projeto/conteúdo).
 */

const SLIDE_DECK_FILE_VERSION = 1;

/**
 * Deck (sequência) sendo autorada/reproduzida no momento — só em memória
 * (variável de módulo): recarregar a página zera isso, exatamente como o
 * histórico de desfazer (undoManager, main.js) já faz hoje. Persistência de
 * verdade é sempre via arquivo .json explícito (Salvar/Abrir sequência).
 */
let _currentSlideDeck = { name: 'Nova sequência de slides', slides: [] };

/** Nome de arquivo sugerido para a sequência baixada. */
function _slideDeckFilename(deck) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}h${pad(now.getMinutes())}`;
  const safeName = (deck.name || 'sequencia').trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'sequencia';
  return `slides-${safeName}-${stamp}.json`;
}

/** Monta o objeto salvo em disco a partir do deck em memória. */
function _buildSlideDeckFile(deck) {
  return {
    __slideDeckVersion: SLIDE_DECK_FILE_VERSION,
    name: deck.name || 'Sequência de slides',
    slides: deck.slides.map((s) => ({ caption: s.caption, sceneData: s.sceneData })),
  };
}

/** Confere, de forma simples, se um JSON lido parece mesmo um arquivo de sequência de slides. */
function _looksLikeSlideDeckFile(data) {
  return !!data && typeof data === 'object' && Array.isArray(data.slides)
    && data.slides.every((s) => s && typeof s === 'object' && s.sceneData && typeof s.sceneData === 'object');
}

/** Fotografa o estado atual da grade de verdade como um novo slide. */
function _captureCurrentSlide(engine, toolbar, caption) {
  if (typeof buildSessionData !== 'function') {
    throw new Error('buildSessionData (session.js) indisponível — não é possível fotografar o estado atual.');
  }
  return { caption: caption || `Slide ${_currentSlideDeck.slides.length + 1}`, sceneData: buildSessionData(engine, toolbar) };
}

/**
 * Painel principal de montagem: lista os slides da sequência atual (cartões
 * arrastáveis, mesmo padrão visual/interação de openBusMiniEditorDialog,
 * bus-editor.js), com botões para capturar o estado atual como novo slide,
 * pré-visualizar um slide (aplica de volta na grade de verdade, sem sair do
 * diálogo — útil para conferir antes de seguir editando), renomear a
 * legenda, remover, reordenar, salvar/abrir a sequência como arquivo .json, e
 * abrir o player (ver openSlideDeckPlayer).
 */
function openSlideBuilderDialog(engine, toolbar) {
  const overlay = document.createElement('div');
  overlay.className = 'choice-dialog-overlay';
  const panel = document.createElement('div');
  panel.className = 'choice-dialog-panel slide-builder-panel';

  const titleEl = document.createElement('div');
  titleEl.className = 'choice-dialog-title';
  titleEl.textContent = 'Montagem de slides reutilizáveis';
  panel.appendChild(titleEl);

  const messageEl = document.createElement('div');
  messageEl.className = 'choice-dialog-message';
  messageEl.textContent = 'Monte o circuito na grade normal, do jeito que quiser, e clique em "Capturar slide atual" '
    + 'para fotografar esse estado (com uma legenda) como mais um passo da sequência. Arraste os cartões para '
    + 'reordenar. A sequência pode ser salva num arquivo próprio e reaberta em qualquer projeto.';
  panel.appendChild(messageEl);

  const nameRow = document.createElement('div');
  nameRow.className = 'slide-builder-name-row';
  const nameLabel = document.createElement('label');
  nameLabel.textContent = 'Nome da sequência:';
  nameRow.appendChild(nameLabel);
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'slide-builder-name-input';
  nameInput.value = _currentSlideDeck.name || '';
  nameInput.addEventListener('input', () => { _currentSlideDeck.name = nameInput.value; });
  nameRow.appendChild(nameInput);
  panel.appendChild(nameRow);

  const track = document.createElement('div');
  track.className = 'slide-builder-track';
  panel.appendChild(track);

  function renderTrack() {
    track.innerHTML = '';
    _currentSlideDeck.slides.forEach((slide, index) => {
      const card = document.createElement('div');
      card.className = 'slide-builder-card';
      card.setAttribute('draggable', 'true');
      card.dataset.index = String(index);

      const numEl = document.createElement('div');
      numEl.className = 'slide-builder-card-num';
      numEl.textContent = `#${index + 1}`;
      card.appendChild(numEl);

      const captionInput = document.createElement('input');
      captionInput.type = 'text';
      captionInput.className = 'slide-builder-card-caption';
      captionInput.value = slide.caption || '';
      captionInput.addEventListener('input', () => { slide.caption = captionInput.value; });
      card.appendChild(captionInput);

      const btnRow = document.createElement('div');
      btnRow.className = 'slide-builder-card-buttons';

      const previewBtn = document.createElement('button');
      previewBtn.type = 'button';
      previewBtn.className = 'choice-dialog-btn';
      previewBtn.textContent = 'Ver na grade';
      previewBtn.title = 'Aplica este estado de volta na grade de verdade agora, para conferir (não mexe na sequência).';
      previewBtn.addEventListener('click', () => {
        try {
          if (typeof restoreSceneSnapshot === 'function') restoreSceneSnapshot(slide.sceneData);
        } catch (err) {
          if (typeof notificationCenter !== 'undefined' && notificationCenter) {
            notificationCenter.notify(`Não foi possível pré-visualizar este slide: ${(err && err.message) || err}`);
          }
        }
      });
      btnRow.appendChild(previewBtn);

      const updateBtn = document.createElement('button');
      updateBtn.type = 'button';
      updateBtn.className = 'choice-dialog-btn';
      updateBtn.textContent = 'Atualizar com a grade atual';
      updateBtn.title = 'Substitui o estado fotografado deste slide pelo que está na grade AGORA.';
      updateBtn.addEventListener('click', () => {
        try {
          slide.sceneData = buildSessionData(engine, toolbar);
          if (typeof notificationCenter !== 'undefined' && notificationCenter) {
            notificationCenter.notify(`Slide #${index + 1} atualizado com o estado atual da grade.`);
          }
        } catch (err) {
          if (typeof notificationCenter !== 'undefined' && notificationCenter) {
            notificationCenter.notify(`Não foi possível atualizar este slide: ${(err && err.message) || err}`);
          }
        }
      });
      btnRow.appendChild(updateBtn);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'choice-dialog-btn';
      removeBtn.textContent = 'Remover';
      removeBtn.addEventListener('click', () => {
        _currentSlideDeck.slides.splice(index, 1);
        renderTrack();
      });
      btnRow.appendChild(removeBtn);

      card.appendChild(btnRow);

      card.addEventListener('dragstart', (e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(index));
      });
      card.addEventListener('dragover', (e) => e.preventDefault());
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        const fromIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
        const toIdx = index;
        if (!Number.isFinite(fromIdx) || fromIdx === toIdx) return;
        const [moved] = _currentSlideDeck.slides.splice(fromIdx, 1);
        _currentSlideDeck.slides.splice(toIdx, 0, moved);
        renderTrack();
      });

      track.appendChild(card);
    });

    if (!_currentSlideDeck.slides.length) {
      const empty = document.createElement('div');
      empty.className = 'slide-builder-empty';
      empty.textContent = 'Nenhum slide ainda — monte um circuito na grade e clique em "Capturar slide atual".';
      track.appendChild(empty);
    }
  }

  renderTrack();

  const actionsRow = document.createElement('div');
  actionsRow.className = 'slide-builder-actions-row';

  const captureBtn = document.createElement('button');
  captureBtn.type = 'button';
  captureBtn.className = 'choice-dialog-btn primary';
  captureBtn.textContent = '+ Capturar slide atual';
  captureBtn.addEventListener('click', () => {
    try {
      const slide = _captureCurrentSlide(engine, toolbar, `Slide ${_currentSlideDeck.slides.length + 1}`);
      _currentSlideDeck.slides.push(slide);
      renderTrack();
    } catch (err) {
      if (typeof notificationCenter !== 'undefined' && notificationCenter) {
        notificationCenter.notify(`Não foi possível capturar o slide: ${(err && err.message) || err}`);
      }
    }
  });
  actionsRow.appendChild(captureBtn);

  const newDeckBtn = document.createElement('button');
  newDeckBtn.type = 'button';
  newDeckBtn.className = 'choice-dialog-btn';
  newDeckBtn.textContent = 'Nova sequência (limpar)';
  newDeckBtn.addEventListener('click', async () => {
    if (_currentSlideDeck.slides.length && await showChoiceDialog({ title: 'Nova sequência', message: 'Descartar os slides atuais? O que não foi salvo se perde.', choices: [{ label: 'Descartar', value: 'sim', primary: true }, { label: 'Cancelar', value: 'nao' }] }) !== 'sim') return;
    _currentSlideDeck = { name: 'Nova sequência de slides', slides: [] };
    nameInput.value = _currentSlideDeck.name;
    renderTrack();
  });
  actionsRow.appendChild(newDeckBtn);

  const saveDeckBtn = document.createElement('button');
  saveDeckBtn.type = 'button';
  saveDeckBtn.className = 'choice-dialog-btn';
  saveDeckBtn.textContent = 'Salvar sequência (.json)';
  saveDeckBtn.addEventListener('click', async () => {
    const fileData = _buildSlideDeckFile(_currentSlideDeck);
    try {
      if (typeof saveJsonWithPicker === 'function') {
        await saveJsonWithPicker(fileData, _slideDeckFilename(_currentSlideDeck));
      } else if (typeof triggerJsonDownload === 'function') {
        triggerJsonDownload(fileData, _slideDeckFilename(_currentSlideDeck));
      }
    } catch (err) {
      if (typeof notificationCenter !== 'undefined' && notificationCenter) {
        notificationCenter.notify(`Não foi possível salvar a sequência: ${(err && err.message) || err}`);
      }
    }
  });
  actionsRow.appendChild(saveDeckBtn);

  const loadInput = document.createElement('input');
  loadInput.type = 'file';
  loadInput.accept = '.json,application/json';
  loadInput.style.display = 'none';
  loadInput.addEventListener('change', () => {
    const file = loadInput.files[0];
    loadInput.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!_looksLikeSlideDeckFile(data)) {
          notificationCenter.notify('Esse arquivo não parece ser uma sequência de slides.');
          return;
        }
        _currentSlideDeck = { name: data.name || 'Sequência carregada', slides: data.slides };
        nameInput.value = _currentSlideDeck.name;
        renderTrack();
      } catch (err) {
        notificationCenter.notify('Não foi possível ler o arquivo: ele não é um .json válido.');
      }
    };
    reader.readAsText(file);
  });
  panel.appendChild(loadInput);

  const loadDeckBtn = document.createElement('button');
  loadDeckBtn.type = 'button';
  loadDeckBtn.className = 'choice-dialog-btn';
  loadDeckBtn.textContent = 'Abrir sequência (.json)';
  loadDeckBtn.addEventListener('click', () => loadInput.click());
  actionsRow.appendChild(loadDeckBtn);

  panel.appendChild(actionsRow);

  const buttonsEl = document.createElement('div');
  buttonsEl.className = 'choice-dialog-buttons';
  panel.appendChild(buttonsEl);

  function finish() {
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown);
  }
  function onKeyDown(e) { if (e.key === 'Escape') finish(); }
  document.addEventListener('keydown', onKeyDown);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) finish(); });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'choice-dialog-btn';
  closeBtn.textContent = 'Fechar';
  closeBtn.addEventListener('click', finish);
  buttonsEl.appendChild(closeBtn);

  const presentBtn = document.createElement('button');
  presentBtn.type = 'button';
  presentBtn.className = 'choice-dialog-btn primary';
  presentBtn.textContent = 'Apresentar esta sequência';
  presentBtn.disabled = !_currentSlideDeck.slides.length;
  presentBtn.addEventListener('click', () => {
    if (!_currentSlideDeck.slides.length) return;
    try {
      if (typeof openSlideDeckPlayer === 'function') {
        finish();
        openSlideDeckPlayer(engine, toolbar, _currentSlideDeck);
      }
    } catch (err) {
      if (typeof notificationCenter !== 'undefined' && notificationCenter) {
        notificationCenter.notify(`Não foi possível iniciar a apresentação da sequência: ${(err && err.message) || err}`);
      }
    }
  });
  buttonsEl.appendChild(presentBtn);

  overlay.appendChild(panel);
  document.body.appendChild(overlay);
}

/**
 * Reproduz uma sequência de slides na grade DE VERDADE (não numa grade
 * isolada, ao contrário de presenter.js) — cada "Próximo"/"Anterior" chama
 * restoreSceneSnapshot(slide.sceneData) diretamente sobre o "engine"
 * principal, reaproveitando a mesma função já usada pelo desfazer/refazer e
 * pelo carregamento de sessão. Guarda o estado do projeto de ANTES de abrir
 * (beforeSnapshot) e o restaura ao encerrar ("Encerrar sequência"), então o
 * projeto real do usuário nunca fica "preso" no último slide reproduzido.
 */
function openSlideDeckPlayer(engine, toolbar, deck) {
  if (!deck || !Array.isArray(deck.slides) || !deck.slides.length) {
    if (typeof notificationCenter !== 'undefined' && notificationCenter) {
      notificationCenter.notify('Esta sequência não tem nenhum slide para apresentar.');
    }
    return;
  }

  let beforeSnapshot = null;
  try {
    if (typeof buildSessionData === 'function') beforeSnapshot = buildSessionData(engine, toolbar);
  } catch (err) {
    // Sem instantâneo de "antes" para restaurar depois — ainda assim deixa
    // reproduzir a sequência (só sem poder voltar automaticamente ao estado
    // anterior ao encerrar), avisando o usuário do risco.
    if (typeof notificationCenter !== 'undefined' && notificationCenter) {
      notificationCenter.notify('Aviso: não foi possível guardar o estado atual do projeto antes de apresentar '
        + 'a sequência — o projeto pode ficar com o conteúdo do último slide ao encerrar.');
    }
  }

  const header = document.createElement('div');
  header.className = 'slide-player-header';
  header.innerHTML = `
    <span class="slide-player-title">${(deck.name || 'Sequência de slides').replace(/</g, '&lt;')}</span>
    <span class="slide-player-counter"></span>
    <button type="button" class="choice-dialog-btn slide-player-prev-btn">◀ Anterior</button>
    <button type="button" class="choice-dialog-btn slide-player-next-btn">Próximo ▶</button>
    <button type="button" class="choice-dialog-btn slide-player-close-btn">Encerrar sequência</button>
  `;
  document.body.appendChild(header);

  const captionBox = document.createElement('div');
  captionBox.className = 'slide-player-caption-box';
  document.body.appendChild(captionBox);

  const prevBtn = header.querySelector('.slide-player-prev-btn');
  const nextBtn = header.querySelector('.slide-player-next-btn');
  const closeBtn = header.querySelector('.slide-player-close-btn');
  const counterEl = header.querySelector('.slide-player-counter');

  let index = -1;

  function goTo(newIndex) {
    const clamped = Math.max(0, Math.min(deck.slides.length - 1, newIndex));
    const slide = deck.slides[clamped];
    try {
      if (typeof restoreSceneSnapshot === 'function') restoreSceneSnapshot(slide.sceneData);
    } catch (err) {
      if (typeof notificationCenter !== 'undefined' && notificationCenter) {
        notificationCenter.notify(`Não foi possível aplicar o slide #${clamped + 1}: ${(err && err.message) || err}`);
      }
    }
    index = clamped;
    captionBox.textContent = slide.caption || `Slide ${clamped + 1}`;
    counterEl.textContent = `Slide ${clamped + 1} de ${deck.slides.length}`;
    prevBtn.disabled = index === 0;
    nextBtn.disabled = index === deck.slides.length - 1;
  }

  prevBtn.addEventListener('click', () => goTo(index - 1));
  nextBtn.addEventListener('click', () => goTo(index + 1));

  function finish() {
    if (beforeSnapshot) {
      try {
        if (typeof restoreSceneSnapshot === 'function') restoreSceneSnapshot(beforeSnapshot);
      } catch (err) {
        if (typeof notificationCenter !== 'undefined' && notificationCenter) {
          notificationCenter.notify(`Não foi possível restaurar o projeto ao estado anterior à apresentação: ${(err && err.message) || err}`);
        }
      }
    }
    header.remove();
    captionBox.remove();
    document.removeEventListener('keydown', onKeyDown);
  }
  function onKeyDown(e) {
    if (e.key === 'Escape') finish();
    else if (e.key === 'ArrowRight') goTo(index + 1);
    else if (e.key === 'ArrowLeft') goTo(index - 1);
  }
  document.addEventListener('keydown', onKeyDown);
  closeBtn.addEventListener('click', finish);

  goTo(0);
}
