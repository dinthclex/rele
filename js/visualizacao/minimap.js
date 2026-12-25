/**
 * minimap.js
 * "Minimapa geral" — pedido do usuário: um painel pequeno num canto da tela
 * mostrando dois retângulos: o retângulo CRESCENTE que envolve todos os
 * elementos já colocados na grade (só cresce, nunca encolhe — mesmo que
 * você apague tudo de um canto, o minimapa "lembra" que já existiu algo
 * ali, útil para não se perder numa grade que já foi grande) e, dentro
 * dele, o retângulo da área REAL visível na tela agora (excluindo a margem
 * de corte de ~120px — ver Engine._computeVisibleWorldRect, engine.js).
 *
 * Módulo isolado de propósito (pedido explícito do usuário: "se falhar um
 * módulo, não prejudica o resto"): só é ligado por initMinimap(engine),
 * chamada de dentro de um try/catch em main.js — se este arquivo não
 * carregar, ou algo aqui lançar um erro, o resto do app continua
 * funcionando normalmente (o minimapa simplesmente não aparece). Roda seu
 * PRÓPRIO temporizador (setInterval), sem mexer no loop de animação
 * principal (Engine._tick/_render) — não compete por "quem desenha
 * primeiro" nem depende de nenhum gatilho de redesenho sob demanda.
 */

const MINIMAP_UPDATE_INTERVAL_MS = 250;
const MINIMAP_WIDTH = 200;
const MINIMAP_HEIGHT = 140;
const MINIMAP_PADDING = 8;

/** Caixa delimitadora (mundo) de um CustomComponentObject, incluindo suas peças. */
function _minimapComponentBounds(obj) {
  const boxes = (obj.definition && obj.definition.boxes) || [];
  if (!boxes.length) return { left: obj.x - 5, top: obj.y - 5, right: obj.x + 5, bottom: obj.y + 5 };
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  boxes.forEach((b) => {
    left = Math.min(left, obj.x + b.x);
    top = Math.min(top, obj.y + b.y);
    right = Math.max(right, obj.x + b.x + b.w);
    bottom = Math.max(bottom, obj.y + b.y + b.h);
  });
  return { left, top, right, bottom };
}

/**
 * Une o retângulo "grown" (o que só cresce, guardado entre chamadas) com a
 * cena atual (componentes + pontos de fio) — modifica "grown" no lugar e
 * devolve o mesmo objeto, por conveniência.
 */
function _minimapGrowBounds(grown, engine) {
  const union = (r) => {
    if (!r) return;
    if (grown.left === null) {
      grown.left = r.left; grown.top = r.top; grown.right = r.right; grown.bottom = r.bottom;
      return;
    }
    grown.left = Math.min(grown.left, r.left);
    grown.top = Math.min(grown.top, r.top);
    grown.right = Math.max(grown.right, r.right);
    grown.bottom = Math.max(grown.bottom, r.bottom);
  };

  engine.objects.forEach((obj) => {
    if (typeof CustomComponentObject !== 'undefined' && obj instanceof CustomComponentObject) {
      union(_minimapComponentBounds(obj));
    } else if (typeof WireObject !== 'undefined' && obj instanceof WireObject && typeof obj.worldPoints === 'function') {
      const pts = obj.worldPoints();
      (pts || []).forEach((p) => union({ left: p.x, top: p.y, right: p.x, bottom: p.y }));
    }
  });
  return grown;
}

/**
 * Liga o minimapa nesta instância de "engine" — cria o painel (canvas fixo
 * num canto da tela) e inicia o temporizador próprio que atualiza/desenha.
 * Chamado uma única vez, a partir de main.js, num try/catch.
 */
function initMinimap(engine) {
  const panel = document.createElement('div');
  panel.id = 'minimap-panel';

  // Barra de título arrastável + "x" de fechar (mesmo padrão do HUD/painel
  // de depuração — ver ".panel-titlebar", style.css, e
  // "_makePanelTitlebarDraggable"/"registerTogglablePanel", hud.js, que já
  // carregou antes deste arquivo — ver index.html) — pedido do usuário,
  // task #255. Guardas defensivas (typeof): este módulo é propositalmente
  // isolado (comentário no topo do arquivo) e não deve quebrar se hud.js,
  // por algum motivo, não tiver carregado.
  const titlebar = document.createElement('div');
  titlebar.className = 'panel-titlebar minimap-titlebar';
  titlebar.title = 'Arraste para mover o minimapa. Retângulo maior = tudo que já existiu na grade; retângulo interno = '
    + 'área visível na tela agora.';
  const titleLabel = document.createElement('span');
  titleLabel.className = 'panel-titlebar-label';
  titleLabel.textContent = 'Minimapa';
  titlebar.appendChild(titleLabel);
  const closeBtn = document.createElement('span');
  closeBtn.className = 'panel-titlebar-close';
  closeBtn.textContent = '×';
  closeBtn.title = 'Fechar (reabra pelo ícone "MAPA" na barra superior)';
  closeBtn.addEventListener('click', () => {
    if (typeof appSettings !== 'undefined') appSettings.showMinimap = false;
    panel.style.display = 'none';
    if (typeof _rebuildPanelIconBar === 'function') _rebuildPanelIconBar();
  });
  titlebar.appendChild(closeBtn);
  panel.appendChild(titlebar);
  if (typeof _makePanelTitlebarDraggable === 'function') {
    _makePanelTitlebarDraggable(panel, titlebar);
  }

  const canvas = document.createElement('canvas');
  canvas.width = MINIMAP_WIDTH;
  canvas.height = MINIMAP_HEIGHT;
  panel.appendChild(canvas);
  document.body.appendChild(panel);

  if (typeof registerTogglablePanel === 'function') {
    registerTogglablePanel('minimap', {
      label: 'MAPA',
      isOn: () => typeof appSettings === 'undefined' || appSettings.showMinimap !== false,
      setOn: (on) => { if (typeof appSettings !== 'undefined') appSettings.showMinimap = on; },
      panelEl: panel,
    });
  }

  const ctx = canvas.getContext('2d');

  // Retângulo "crescente" — null nos 4 campos até o primeiro objeto
  // aparecer na grade (nada para mostrar antes disso).
  const grown = { left: null, top: null, right: null, bottom: null };

  function draw() {
    // Visibilidade controlada por appSettings.showMinimap (padrão "sim") —
    // checado a cada atualização (não precisa recriar o painel ao
    // ligar/desligar nas Configurações).
    const enabled = typeof appSettings === 'undefined' || appSettings.showMinimap !== false;
    panel.style.display = enabled ? '' : 'none';
    if (!enabled) return;

    // Posição inicial — pedido do usuário original: "o Minimapa deve iniciar
    // logo abaixo do painel de depuração (à direita da tela)". Calculada
    // SÓ UMA VEZ (ver "panel._autoPositioned", abaixo) — pedido do usuário,
    // mais recente: "essas janelas que é possível fazer aparecer ou não,
    // elas não precisam se reorganizar ao ativar e desativar elas". Antes,
    // isto rodava A CADA quadro (enquanto não arrastado manualmente),
    // reancorando no painel de depuração OU no HUD conforme qual dos dois
    // estivesse visível NAQUELE instante — então ligar/desligar o painel de
    // depuração fazia o minimapa "pular" de posição sozinho. Agora só decide
    // a âncora (painel de depuração, se já estiver visível na primeira vez;
    // senão o HUD) UMA VEZ, do mesmo jeito que um arrasto manual — depois
    // disso a posição fica exatamente onde ficou, mesmo que os outros
    // painéis sejam ligados/desligados depois.
    if (!panel._userDragged && !panel._autoPositioned) {
      let anchorRect = null;
      const perfPanel = document.querySelector('.hud-perfdebug-panel');
      if (perfPanel && perfPanel.style.display !== 'none' && perfPanel.getBoundingClientRect().height > 0) {
        anchorRect = perfPanel.getBoundingClientRect();
      } else {
        const hud = document.getElementById('hud');
        if (hud) anchorRect = hud.getBoundingClientRect();
      }
      if (anchorRect) {
        panel.style.left = 'auto';
        panel.style.bottom = 'auto';
        panel.style.right = '10px';
        panel.style.top = `${anchorRect.bottom + 8}px`;
        panel._autoPositioned = true;
      }
    }

    _minimapGrowBounds(grown, engine);
    ctx.clearRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);
    ctx.fillStyle = 'rgba(20, 20, 20, 0.85)';
    ctx.fillRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);

    if (grown.left === null) {
      ctx.fillStyle = '#777';
      ctx.font = '11px sans-serif';
      ctx.fillText('(grade vazia)', 10, MINIMAP_HEIGHT / 2);
      return;
    }

    // Área real visível AGORA (excluindo a margem de corte de ~120px —
    // marginPx=0 pede o retângulo "cru", sem folga extra nenhuma).
    let visible = null;
    try {
      if (typeof engine._computeVisibleWorldRect === 'function') {
        const r = engine._computeVisibleWorldRect(0);
        visible = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }
    } catch (err) {
      visible = null;
    }

    // O retângulo mostrado precisa cobrir tanto "grown" quanto "visible"
    // (a câmera pode estar olhando para uma área ainda maior que tudo já
    // colocado, ex.: bem afastada/dado zoom out) — sem isso, a área visível
    // apareceria "cortada" pelas bordas do minimapa.
    const left = Math.min(grown.left, visible ? visible.left : grown.left);
    const top = Math.min(grown.top, visible ? visible.top : grown.top);
    const right = Math.max(grown.right, visible ? visible.right : grown.right);
    const bottom = Math.max(grown.bottom, visible ? visible.bottom : grown.bottom);
    const width = Math.max(1, right - left);
    const height = Math.max(1, bottom - top);

    const availW = MINIMAP_WIDTH - MINIMAP_PADDING * 2;
    const availH = MINIMAP_HEIGHT - MINIMAP_PADDING * 2;
    const scale = Math.min(availW / width, availH / height);
    const offX = MINIMAP_PADDING + (availW - width * scale) / 2;
    const offY = MINIMAP_PADDING + (availH - height * scale) / 2;
    const toMini = (wx, wy) => ({ x: offX + (wx - left) * scale, y: offY + (wy - top) * scale });

    // Retângulo crescente (tudo que já existiu) — contorno tracejado suave.
    const g1 = toMini(grown.left, grown.top);
    const g2 = toMini(grown.right, grown.bottom);
    ctx.save();
    ctx.strokeStyle = 'rgba(232, 163, 61, 0.55)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.strokeRect(g1.x, g1.y, g2.x - g1.x, g2.y - g1.y);
    ctx.restore();

    // Retângulo da área visível AGORA — preenchido bem sutil + contorno sólido.
    if (visible) {
      const v1 = toMini(visible.left, visible.top);
      const v2 = toMini(visible.right, visible.bottom);
      ctx.save();
      ctx.fillStyle = 'rgba(79, 195, 247, 0.15)';
      ctx.fillRect(v1.x, v1.y, v2.x - v1.x, v2.y - v1.y);
      ctx.strokeStyle = '#4fc3f7';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(v1.x, v1.y, v2.x - v1.x, v2.y - v1.y);
      ctx.restore();
    }
  }

  // Temporizador PRÓPRIO (não o loop de animação principal) — 250ms é
  // suficiente para um minimapa (não precisa de 60fps) e mantém o custo de
  // varrer TODOS os objetos da grade (para o retângulo crescente) bem longe
  // do caminho quente do _render() de verdade.
  const intervalId = setInterval(() => {
    try {
      draw();
    } catch (err) {
      // Erro inesperado: desliga o próprio temporizador (não tenta de novo
      // a cada 250ms) e some com o painel, sem afetar nada mais no app.
      clearInterval(intervalId);
      panel.remove();
      // eslint-disable-next-line no-console
      console.error('Minimapa desligado após erro inesperado:', err);
    }
  }, MINIMAP_UPDATE_INTERVAL_MS);

  draw();
}
