/**
 * ui-buttons.js
 *
 * REGISTRO CENTRAL DE BOTÕES FLUTUANTES (task #466).
 *
 * Pedido do usuário, depois de o botão "Fechar barramento" nascer atrás dos
 * ícones HUD/DBG/MAPA/DBGC que já estavam no cabeçalho:
 *
 *   "para resolver isso de vez, para todo o nosso projeto defina um z-index
 *    padrão para todos os botões; assim, quando um novo botão for colocado em
 *    uma região da tela (mesmo nível de z-index) faz-se um teste de colisão
 *    das caixas dos botões. Se não houver colisão dá para colocar o botão ali.
 *    Se houver colisão, então não dá, e deve-se buscar outro lugar visível.
 *    Os botões têm que ficar visíveis na tela."
 *
 * É exatamente isso o que este arquivo faz, e nada além:
 *
 *   1. UM z-index padrão para TODOS os botões flutuantes (UI_BUTTON_Z_INDEX).
 *      Ficar todos no mesmo nível é justamente o que torna a colisão
 *      detectável: dois botões no mesmo nível que se sobrepõem estão
 *      brigando, e um deles precisa sair dali.
 *   2. Registro de quem já ocupa qual retângulo da tela.
 *   3. Teste de colisão ao colocar um botão novo; havendo choque, ele é
 *      empurrado para o primeiro lugar livre — e sempre dentro da área
 *      visível, nunca para fora da tela.
 *
 * Só cuida de POSIÇÃO e EMPILHAMENTO. Não mexe em aparência, texto, ícone nem
 * no que o botão faz — cada tela continua dona disso.
 */

/**
 * O nível padrão. Alto o bastante para ficar acima da grade e dos painéis
 * comuns, e abaixo das janelas modais (que usam valores bem maiores — ver o
 * mapa de z-index no topo de style.css). Quem precisar de um botão
 * deliberadamente acima ou abaixo passa "layer" em registerUiButton.
 */
const UI_BUTTON_Z_INDEX = 2100;

/** Folga entre botões vizinhos, em pixels — evita que fiquem colados. */
const UI_BUTTON_GAP = 6;

/** Margem mínima até a borda da tela: nenhum botão encosta no limite. */
const UI_BUTTON_SCREEN_MARGIN = 4;

/**
 * Quem já está na tela. Cada item: { el, layer, rect }. Elementos que saíram
 * do documento são descartados na primeira varredura seguinte (ver
 * _uiButtonsAlive), então não é preciso "desregistrar" na mão — embora
 * unregisterUiButton exista para quem quiser ser explícito.
 */
const _uiButtonRegistry = [];

function _uiButtonsAlive() {
  for (let i = _uiButtonRegistry.length - 1; i >= 0; i--) {
    const item = _uiButtonRegistry[i];
    if (!item.el || !item.el.isConnected) _uiButtonRegistry.splice(i, 1);
  }
  return _uiButtonRegistry;
}

/** Dois retângulos se tocam? Com a folga padrão já embutida. */
function uiRectsCollide(a, b, gap) {
  const g = (gap === undefined) ? UI_BUTTON_GAP : gap;
  return !(a.x + a.w + g <= b.x
    || b.x + b.w + g <= a.x
    || a.y + a.h + g <= b.y
    || b.y + b.h + g <= a.y);
}

/** Retângulo cabe inteiro dentro da área visível? */
function uiRectOnScreen(r) {
  const w = (typeof window !== 'undefined' && window.innerWidth) || 1024;
  const h = (typeof window !== 'undefined' && window.innerHeight) || 768;
  return r.x >= UI_BUTTON_SCREEN_MARGIN
    && r.y >= UI_BUTTON_SCREEN_MARGIN
    && r.x + r.w <= w - UI_BUTTON_SCREEN_MARGIN
    && r.y + r.h <= h - UI_BUTTON_SCREEN_MARGIN;
}

/**
 * Procura um lugar livre para "rect" no nível "layer", começando pela posição
 * pedida. A busca é deliberadamente simples e previsível: primeiro tenta
 * deslizar para a ESQUERDA/DIREITA na mesma faixa horizontal (é onde a pessoa
 * espera achar o botão que acabou de aparecer), depois desce uma faixa e
 * recomeça. Devolve null se não houver lugar nenhum visível — aí quem chamou
 * decide o que fazer (o padrão é manter onde estava, ver placeUiButton).
 */
function findFreeUiSpot(rect, layer, ignoreEl) {
  const ocupados = _uiButtonsAlive()
    .filter((it) => it.layer === layer && it.el !== ignoreEl)
    .map((it) => it.rect);
  const livre = (r) => uiRectOnScreen(r) && !ocupados.some((o) => uiRectsCollide(r, o));

  if (livre(rect)) return { x: rect.x, y: rect.y };

  const passoX = rect.w + UI_BUTTON_GAP;
  const passoY = rect.h + UI_BUTTON_GAP;
  const larguraTela = (typeof window !== 'undefined' && window.innerWidth) || 1024;
  const alturaTela = (typeof window !== 'undefined' && window.innerHeight) || 768;
  const maxCols = Math.max(1, Math.ceil(larguraTela / passoX));
  const maxLinhas = Math.max(1, Math.ceil(alturaTela / passoY));

  for (let linha = 0; linha < maxLinhas; linha++) {
    for (let col = 0; col < maxCols; col++) {
      // Alterna esquerda/direita a partir da posição pedida, para o botão
      // acabar o mais perto possível de onde deveria estar.
      for (const sinal of (col === 0 ? [1] : [-1, 1])) {
        const tentativa = {
          x: rect.x + sinal * col * passoX,
          y: rect.y + linha * passoY,
          w: rect.w,
          h: rect.h,
        };
        if (livre(tentativa)) return { x: tentativa.x, y: tentativa.y };
      }
    }
  }
  return null;
}

/**
 * Coloca (ou recoloca) um botão na tela respeitando o registro.
 *
 * "el" precisa estar no documento e ter tamanho — a medida vem de
 * getBoundingClientRect, então chame isto DEPOIS de anexar o elemento.
 * "preferred" ({x, y} em pixels de tela) é onde ele deveria ficar; se ali
 * colidir com outro botão do mesmo nível, ele é reposicionado para o lugar
 * livre mais próximo. Devolve a posição final aplicada.
 */
function placeUiButton(el, preferred, layer) {
  if (!el || !el.getBoundingClientRect) return null;
  const nivel = (layer === undefined) ? UI_BUTTON_Z_INDEX : layer;
  const caixa = el.getBoundingClientRect();
  const alvo = {
    x: (preferred && Number.isFinite(preferred.x)) ? preferred.x : caixa.left,
    y: (preferred && Number.isFinite(preferred.y)) ? preferred.y : caixa.top,
    w: caixa.width,
    h: caixa.height,
  };
  const lugar = findFreeUiSpot(alvo, nivel, el) || { x: alvo.x, y: alvo.y };
  el.style.position = 'fixed';
  el.style.left = `${Math.round(lugar.x)}px`;
  el.style.top = `${Math.round(lugar.y)}px`;
  el.style.zIndex = String(nivel);
  registerUiButton(el, nivel);
  return lugar;
}

/** Anota (ou reanota) onde este botão está agora. */
function registerUiButton(el, layer) {
  if (!el || !el.getBoundingClientRect) return;
  const nivel = (layer === undefined) ? UI_BUTTON_Z_INDEX : layer;
  const c = el.getBoundingClientRect();
  const rect = { x: c.left, y: c.top, w: c.width, h: c.height };
  const vivos = _uiButtonsAlive();
  const ja = vivos.find((it) => it.el === el);
  if (ja) {
    ja.layer = nivel;
    ja.rect = rect;
    return;
  }
  vivos.push({ el, layer: nivel, rect });
}

function unregisterUiButton(el) {
  const vivos = _uiButtonsAlive();
  const i = vivos.findIndex((it) => it.el === el);
  if (i >= 0) vivos.splice(i, 1);
}

/**
 * Confere TODOS os botões registrados e reposiciona os que estiverem
 * colidindo ou fora da tela. Chamado ao redimensionar a janela e sempre que
 * um botão novo entra numa região já ocupada (ver ensureAppHeader,
 * bus-editor.js). Devolve quantos precisaram sair do lugar — útil em teste.
 */
function reflowUiButtons() {
  let movidos = 0;
  const vivos = _uiButtonsAlive();
  // Reanota antes de decidir: layout/rolagem podem ter mexido em tudo.
  vivos.forEach((it) => {
    const c = it.el.getBoundingClientRect();
    it.rect = { x: c.left, y: c.top, w: c.width, h: c.height };
  });
  vivos.forEach((it) => {
    const outros = vivos.filter((o) => o !== it && o.layer === it.layer);
    const bate = outros.some((o) => uiRectsCollide(it.rect, o.rect));
    if (!bate && uiRectOnScreen(it.rect)) return;
    const lugar = findFreeUiSpot(it.rect, it.layer, it.el);
    if (!lugar) return;
    it.el.style.position = 'fixed';
    it.el.style.left = `${Math.round(lugar.x)}px`;
    it.el.style.top = `${Math.round(lugar.y)}px`;
    it.rect = { ...it.rect, x: lugar.x, y: lugar.y };
    movidos += 1;
  });
  return movidos;
}

if (typeof window !== 'undefined') {
  window.addEventListener('resize', () => reflowUiButtons());
}
