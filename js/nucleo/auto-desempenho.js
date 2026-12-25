/**
 * auto-desempenho.js — v0.193
 *
 * OTIMIZADOR DE FPS (window.OtimizadorFPS), portado do "Ver em 3D" do
 * catalogacao-itens (js/otimizador-fps.js) e adaptado ao Relé. Pedido do
 * usuário: "Em vez de aplicar a otimização diretamente, deve ser como na
 * janela que aparece no 'Ver em 3D' [...] Copie toda a janela e o gráfico de
 * fps que tem nela e adeque à janela de fps do projeto 'relé'."
 *
 * MEDIÇÃO: um requestAnimationFrame próprio conta os quadros que o navegador
 * conseguiu entregar (se a tela pesa, o rAF cai junto). Só mede com a aba
 * visível. Contexto: "3d" quando o 3D/Placa está na tela, senão "2d".
 * CARTÃO: FPS abaixo do limite (Configurações › "Limite de FPS…", padrão 30)
 * pelo tempo configurado (padrão 6 s) → cartão com o FPS medido, o gráfico ao
 * vivo, o que será mudado (só o que ainda não está no modo leve) e os botões
 * "⚡ Aplicar otimização" / "Agora não" (não volta a perguntar por 10 min).
 * PROGRESSIVO: aplica UM ajuste por vez e mede ~2,5 s; se o FPS ficar acima do
 * limite de recuperação (padrão 45) por 3 s, para e mantém; senão vai para o
 * próximo. "↩ Desfazer" volta todos os valores anteriores. "Sugerir otimização
 * quando o FPS ficar baixo" = appSettings.autoOptimizeOnLowFps (a mesma opção
 * das Configurações).
 *
 * As antigas otimizações aplicadas sozinhas (projeto grande, FPS baixo) não
 * existem mais: tudo passa por este cartão.
 */
(function () {
  const MEDIR_MS = 2500;
  const ESTAVEL_MS = 3000;
  const ADIAR_MS = 10 * 60 * 1000;

  const cfg2d = () => (typeof appSettings !== 'undefined' && appSettings) || {};
  const cfg3d = () => (typeof V3D_CFG !== 'undefined' && V3D_CFG) || {};
  const limite = () => { const v = Number(cfg2d().autoOptimizeFpsThreshold); return v > 0 ? v : 30; };
  const alvo = () => { const v = Number(cfg2d().autoOptimizeDeactivateFpsThreshold); return v > limite() ? v : limite() * 1.5; };
  const janelaMs = () => { const v = Number(cfg2d().autoOptimizeSustainSeconds); return (v > 0 ? v : 6) * 1000; };
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const PASSOS = {
    '2d': [
      { rotulo: 'Desenho rápido da grade 2D', patch: { enableFastRender: true } },
      { rotulo: 'Simulação só quando algo muda', patch: { simulationOnDemand: true } },
      { rotulo: 'Redesenho só quando algo muda', patch: { enableRenderOnDemand: true } },
      { rotulo: 'Desenho simplificado com zoom afastado', patch: { lodByZoom: true } },
      { rotulo: 'Resolução do desenho 0,75×', patch: { renderResolutionScale: 0.75 }, se: (c) => !(c.renderResolutionScale <= 0.75) },
      { rotulo: 'Desenho sempre simplificado', patch: { simplifiedRendering: true } },
      { rotulo: 'Esconder os textos dos componentes', patch: { hideComponentTexts: true } },
    ],
    '3d': [
      { rotulo: 'Desenho só quando algo muda', patch: { sobDemanda: true } },
      { rotulo: 'Blocos com corte pela câmera', patch: { blocos: true } },
      { rotulo: 'Resolução automática (menor só com a câmera andando)', patch: { resolucaoModo: 'auto' }, se: (c) => c.resolucaoModo !== 'auto' && c.resolucaoModo !== 'custom' },
      { rotulo: 'Nível de detalhe baixo', patch: { detalhe: 'baixo' } },
      { rotulo: 'Resolução 800 × 500, ajustada à tela', patch: { resolucaoModo: 'custom', resolucaoCustom: { w: 800, h: 500, fit: 'caber' } }, se: (c) => c.resolucaoModo !== 'custom' },
      { rotulo: 'Níveis 0/1 desligados', patch: { niveis: false } },
      { rotulo: 'Componentes como caixas simples', patch: { modo: 'caixa' } },
      { rotulo: 'Resolução 600 × 375, ajustada à tela', patch: { resolucaoCustom: { w: 600, h: 375, fit: 'caber' } } },
    ],
  };

  if (!document.getElementById('otf-css')) {
    const st = document.createElement('style');
    st.id = 'otf-css';
    st.textContent = `
      .otf-card { position: fixed; right: 16px; bottom: 76px; width: 330px; max-width: calc(100vw - 32px); z-index: 3100; background: #1b1d22; color: #e7ecf5;
        border: 2px solid #ffb300; border-radius: 8px; padding: 10px 12px; box-shadow: 0 10px 30px rgba(0,0,0,.45); font: 13px sans-serif; }
      .otf-topo { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; cursor: move; }
      .otf-msg { font-size: 12px; line-height: 1.4; opacity: .92; margin-bottom: 6px; }
      .otf-medidor { position: relative; height: 16px; border-radius: 8px; background: rgba(255,255,255,.08); overflow: hidden; margin: 4px 0; }
      .otf-medidor > div { height: 100%; transition: width .3s; }
      .otf-medidor > span { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; }
      .otf-grafico { width: 100%; height: 56px; display: block; background: rgba(0,0,0,.18); border-radius: 6px; margin: 4px 0; }
      .otf-prog { height: 6px; border-radius: 3px; background: rgba(255,255,255,.08); overflow: hidden; margin: 6px 0 4px; }
      .otf-prog > div { height: 100%; background: #ffb300; transition: width .3s; }
      .otf-passos { margin: 4px 0 6px 0; padding-left: 4px; list-style: none; font-size: 12px; max-height: 150px; overflow: auto; }
      .otf-passos li { padding: 1px 0; opacity: .7; }
      .otf-passos li.feito { opacity: 1; color: #7fe3a3; }
      .otf-passos li.agora { opacity: 1; color: #ffd54a; font-weight: 600; }
      .otf-botoes { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
      .otf-btn { height: 26px; padding: 0 10px; border-radius: 4px; border: 1px solid #ffb300; background: #ffb300; color: #1e1e1e; font-weight: 600; cursor: pointer; font-size: 12px; }
      .otf-btn.sec { background: #2a2a2a; color: #ddd; border-color: rgba(255,255,255,.25); font-weight: 400; }
      .otf-x { background: none; border: none; color: #bbb; cursor: pointer; font-size: 14px; }
      .otf-sugerir { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; opacity: .85; cursor: pointer; user-select: none; }
      .otf-sugerir input { margin: 0; }
      .otf-freq { background: #1a1a1a; color: #ddd; border: 1px solid rgba(255,255,255,.18); border-radius: 3px; font-size: 12px; }
    `;
    document.head.appendChild(st);
  }

  const O = {
    _quadros: [], _hist: [], _abaixoDesde: 0, _adiadoAte: 0, _card: null, _rodando: false, _fase: null,
    _vivo: { on: true, freq: 0.5 }, // em memória, como o resto das preferências do app
    PASSOS,
    iniciar() {
      if (this._rodando) return; this._rodando = true;
      const laco = (t) => { this._quadros.push(t); while (this._quadros.length && t - this._quadros[0] > 1000) this._quadros.shift(); requestAnimationFrame(laco); };
      requestAnimationFrame(laco);
      this._tick = setInterval(() => { try { this._verificar(); } catch (e) { console.warn('[OtimizadorFPS]', e); } }, 500);
    },
    /** FPS dos últimos ~1 s. */
    fps() { const q = this._quadros; return q.length < 2 ? 60 : Math.round((q.length - 1) * 1000 / Math.max(1, q[q.length - 1] - q[0])); },
    contexto() { return window._v3dCobrindo ? '3d' : '2d'; },
    _cfg(ctx) { return (ctx || this._ctx) === '3d' ? cfg3d() : cfg2d(); },
    _verificar() {
      const agora = performance.now(); const ctx = this.contexto(); const f = this.fps();
      this._hist.push(f); if (this._hist.length > 80) this._hist.shift();
      if (this._fase) { this._passoFase(agora, f); this._desenharGrafico(); return; }
      if (document.visibilityState === 'hidden' || cfg2d().autoOptimizeOnLowFps === false || agora < this._adiadoAte || this._card) { this._abaixoDesde = 0; return; }
      if (f < limite()) {
        if (!this._abaixoDesde) this._abaixoDesde = agora;
        else if (agora - this._abaixoDesde >= janelaMs()) { this._abaixoDesde = 0; if (this.pendentes(ctx).length) this.mostrarCartao(ctx); }
      } else this._abaixoDesde = 0;
    },
    /** Ajustes que ainda mudam algo (o que já está no modo leve fica de fora). */
    pendentes(ctx) {
      const c = this._cfg(ctx);
      return (PASSOS[ctx] || []).filter((p) => (!p.se || p.se(c)) && Object.keys(p.patch).some((k) => !igual(c[k], p.patch[k])));
    },
    mostrarCartao(ctx) {
      ctx = ctx || this.contexto();
      if (this._card) this._card.remove();
      this._fase = null;
      const el = document.createElement('div'); el.className = 'otf-card'; this._card = el; this._ctx = ctx; this._lista = this.pendentes(ctx);
      ['pointerdown', 'click', 'keydown', 'wheel', 'mousedown', 'mouseup', 'dblclick'].forEach((ev) => el.addEventListener(ev, (e) => e.stopPropagation()));
      document.body.appendChild(el);
      this._desenharCartao();
      return el;
    },
    _desenharCartao(msg) {
      const el = this._card; if (!el) return;
      const ps = this._lista || []; const fase = this._fase; const feitos = fase ? fase.i : 0; const total = ps.length;
      const LIM = Math.round(limite()); const ALV = Math.round(alvo());
      const media = this._hist.length ? Math.round(this._hist.slice(-16).reduce((a, b) => a + b, 0) / Math.min(16, this._hist.length)) : this.fps();
      const onde = this._ctx === '3d' ? 'no 3D' : 'na grade 2D';
      const st = (i) => (!fase ? '•' : i < fase.i ? '✔' : i === fase.i && !fase.fim ? '⏳' : '•');
      const cor = (v) => (v < LIM ? '#ff5252' : v < ALV ? '#ffb300' : '#43d17a');
      el.innerHTML = `
        <div class="otf-topo" title="Arraste pelo título para mover"><b>${fase && fase.fim ? (fase.ok ? '✅ Otimização aplicada' : '⚠️ Otimização no máximo') : '⚡ FPS ' + onde}</b><button type="button" class="otf-x" data-a="fechar" title="Fechar">✕</button></div>
        <div class="otf-msg">${esc(msg || (fase ? fase.msg : (media < LIM ? `O FPS ficou abaixo de ${LIM} por mais de ${Math.round(janelaMs() / 1000)} s (agora ~${media}). ` : `Agora ~${media} fps. `) + `A otimização aplica um ajuste por vez e para assim que o FPS se mantiver acima de ${ALV} por alguns segundos.`))}</div>
        <div class="otf-medidor" title="FPS medido agora"><div class="otf-barra-fps" style="width:${Math.min(100, media / 60 * 100)}%;background:${cor(media)}"></div><span>${media} fps</span></div>
        <canvas class="otf-grafico" width="300" height="56" title="FPS ao longo do tempo (linhas: ${LIM} e ${ALV} fps)"></canvas>
        ${total ? `<div class="otf-prog" title="Ajustes aplicados"><div style="width:${Math.round((fase && fase.fim && fase.ok ? fase.i : feitos) / total * 100)}%"></div></div>
        <ol class="otf-passos">${ps.map((p, i) => `<li class="${fase && i < fase.i ? 'feito' : fase && i === fase.i && !fase.fim ? 'agora' : ''}">${st(i)} ${esc(p.rotulo)}</li>`).join('')}</ol>` : '<div class="otf-msg">Tudo o que dá para aliviar já está no modo leve.</div>'}
        <div class="otf-botoes">
          ${!fase && total ? '<button type="button" class="otf-btn" data-a="aplicar" title="Começa a otimização progressiva">⚡ Aplicar otimização</button><button type="button" class="otf-btn sec" data-a="adiar" title="Não pergunta de novo pelos próximos 10 minutos">Agora não</button>' : ''}
          ${fase && !fase.fim ? '<button type="button" class="otf-btn sec" data-a="parar" title="Para aqui e mantém o que já foi aplicado">⏹ Parar aqui</button>' : ''}
          ${fase && fase.antes && Object.keys(fase.antes).length ? '<button type="button" class="otf-btn sec" data-a="desfazer" title="Volta todos os valores de antes da otimização">↩ Desfazer</button>' : ''}
          ${fase && fase.fim ? '<button type="button" class="otf-btn" data-a="fechar">OK</button>' : ''}
        </div>
        <label class="otf-sugerir" title="Mesma opção de Configurações › &quot;Sugerir otimização quando o FPS ficar baixo&quot;: desmarcado, este cartão não aparece mais sozinho (continua abrindo pelo botão 📈 FPS)."><input type="checkbox" data-a="sugerir" ${cfg2d().autoOptimizeOnLowFps !== false ? 'checked' : ''}> Sugerir otimização quando o FPS ficar baixo</label>
        <div style="display:flex;gap:6px;align-items:center;margin-top:4px;flex-wrap:wrap" title="O gráfico e o medidor vão se atualizando sozinhos na frequência escolhida — desmarcado, ficam parados no momento em que o cartão foi aberto."><label style="display:flex;gap:6px;align-items:center;cursor:pointer;font-size:12px"><input type="checkbox" data-a="vivo" ${this._vivo.on ? 'checked' : ''}> Atualizar o gráfico a cada</label>
          <select data-a="freq" class="otf-freq">${[0.25, 0.5, 1, 2].map((v) => `<option value="${v}" ${this._vivo.freq === v ? 'selected' : ''}>${String(v).replace('.', ',')} s</option>`).join('')}</select></div>`;
      el.querySelectorAll('[data-a="fechar"]').forEach((b) => { b.onclick = () => this.fechar(); });
      const on = (a, fn) => { const b = el.querySelector(`[data-a="${a}"]`); if (b) b.onclick = fn; };
      on('aplicar', () => this.aplicar());
      on('adiar', () => { this._adiadoAte = performance.now() + ADIAR_MS; this.fechar(); });
      on('parar', () => this._terminar(true, 'Parado a pedido — mantive os ajustes já aplicados.'));
      on('desfazer', () => this.desfazer());
      const cbSug = el.querySelector('[data-a="sugerir"]');
      if (cbSug) cbSug.onchange = () => {
        if (typeof appSettings !== 'undefined' && appSettings) appSettings.autoOptimizeOnLowFps = !!cbSug.checked;
        if (typeof notificationCenter !== 'undefined' && notificationCenter) {
          notificationCenter.notify(cbSug.checked ? 'A sugestão de otimização volta a aparecer quando o FPS ficar baixo.' : 'A sugestão de otimização não vai mais aparecer sozinha (dá para religar em Configurações ou pelo botão 📈 FPS).');
        }
      };
      const cbV = el.querySelector('[data-a="vivo"]'); const selF = el.querySelector('[data-a="freq"]');
      if (cbV) cbV.onchange = () => { this._vivo.on = !!cbV.checked; this._ligarVivo(); };
      if (selF) selF.onchange = () => { this._vivo.freq = +selF.value; this._ligarVivo(); };
      this._ligarArrasto(el); this._ligarVivo();
      this._desenharGrafico();
    },
    _ligarVivo() {
      clearInterval(this._vivoT); this._vivoT = null;
      if (!this._card || !this._vivo.on) return;
      if (!this._histVivo) this._histVivo = this._hist.slice(-60);
      this._vivoT = setInterval(() => {
        if (!this._card || !this._card.isConnected) { clearInterval(this._vivoT); this._vivoT = null; return; }
        const f = this.fps(); this._histVivo.push(f); if (this._histVivo.length > 120) this._histVivo.shift();
        const med = this._card.querySelector('.otf-medidor');
        if (med) {
          const b = med.querySelector('.otf-barra-fps'); const sp = med.querySelector('span');
          if (b) { b.style.width = `${Math.min(100, f / 60 * 100)}%`; b.style.background = f < limite() ? '#ff5252' : f < alvo() ? '#ffb300' : '#43d17a'; }
          if (sp) sp.textContent = `${f} fps`;
        }
        this._desenharGrafico();
      }, this._vivo.freq * 1000);
    },
    /** Arrasta pelo título; a posição é limitada para o título nunca sair da tela. */
    _ligarArrasto(el) {
      const topo = el.querySelector('.otf-topo'); if (!topo) return;
      if (this._pos) { el.style.left = `${this._pos.x}px`; el.style.top = `${this._pos.y}px`; el.style.right = 'auto'; el.style.bottom = 'auto'; }
      topo.onpointerdown = (e) => {
        if (e.target.closest('button')) return; e.preventDefault();
        const r = el.getBoundingClientRect(); const dx = e.clientX - r.left; const dy = e.clientY - r.top;
        const mv = (ev) => {
          const th = topo.offsetHeight || 28;
          const x = Math.max(0, Math.min(innerWidth - Math.min(r.width, 120), ev.clientX - dx));
          const y = Math.max(0, Math.min(innerHeight - th, ev.clientY - dy));
          this._pos = { x, y }; el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.right = 'auto'; el.style.bottom = 'auto';
        };
        const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
        addEventListener('pointermove', mv); addEventListener('pointerup', up);
      };
    },
    _desenharGrafico() {
      const cv = this._card && this._card.querySelector('.otf-grafico'); if (!cv) return;
      const fonte = this._vivoT && this._histVivo ? this._histVivo : this._hist;
      const LIM = limite(); const ALV = alvo();
      const g = cv.getContext('2d'); const W = cv.width; const H = cv.height; const h = fonte.slice(-60);
      const max = Math.max(60, ALV + 10); const y = (v) => H - 2 - Math.min(max, v) / max * (H - 4);
      g.clearRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,82,82,.10)'; g.fillRect(0, y(LIM), W, H - y(LIM));
      [[LIM, '#ff5252'], [ALV, '#43d17a']].forEach(([v, c]) => { g.strokeStyle = c; g.lineWidth = 1; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(0, y(v)); g.lineTo(W, y(v)); g.stroke(); });
      g.setLineDash([]); g.strokeStyle = '#00e5ff'; g.lineWidth = 2; g.beginPath();
      h.forEach((v, i) => { const x = W - (h.length - 1 - i) * (W / 59); if (i) g.lineTo(x, y(v)); else g.moveTo(x, y(v)); }); g.stroke();
      ((this._fase && this._fase.marcas) || []).forEach((k) => { const x = W - (this._hist.length - k) * (W / 59); if (x > 0) { g.fillStyle = '#ffb300'; g.fillRect(x - 1, 0, 2, H); } });
    },
    aplicar() {
      const ps = this._lista || []; if (!ps.length) return;
      this._fase = { i: 0, antes: {}, desde: 0, okDesde: 0, msg: '', marcas: [], fim: false };
      this._aplicarPasso(0);
    },
    _gravar(patch) {
      const alvoCfg = this._cfg();
      Object.keys(patch).forEach((k) => { alvoCfg[k] = patch[k]; });
      this._depoisDeAplicar(patch);
    },
    _depoisDeAplicar(patch) {
      if (this._ctx === '3d') { window.dispatchEvent(new Event('resize')); return; } // o 3D refaz a cena/resolução sozinho
      if (typeof engine !== 'undefined' && engine) {
        if (('renderResolutionScale' in patch || 'disableAntialiasing' in patch) && typeof engine._resizeCanvas === 'function') engine._resizeCanvas();
        engine._simDirty = true;
        if (typeof engine.requestRender === 'function') engine.requestRender();
      }
    },
    _aplicarPasso(i) {
      const f = this._fase; const p = this._lista[i]; if (!f || !p) return;
      const c = this._cfg(); Object.keys(p.patch).forEach((k) => { if (!(k in f.antes)) f.antes[k] = c[k] === undefined ? null : JSON.parse(JSON.stringify(c[k])); });
      f.i = i; f.desde = performance.now(); f.okDesde = 0; f.msg = `Aplicando: ${p.rotulo} — medindo o FPS…`; f.marcas.push(this._hist.length);
      this._gravar(Object.assign({}, p.patch));
      this._desenharCartao();
    },
    _passoFase(agora, fps) {
      const f = this._fase; if (!f || f.fim) return;
      const ALV = alvo();
      if (fps >= ALV) { if (!f.okDesde) f.okDesde = agora; } else f.okDesde = 0;
      if (f.okDesde && agora - f.okDesde >= ESTAVEL_MS) { f.i++; this._terminar(true, `FPS estável em ${fps} (≥ ${Math.round(ALV)}) por ${ESTAVEL_MS / 1000} s — ajustes aplicados definitivamente.`); return; }
      if (agora - f.desde >= MEDIR_MS && !f.okDesde) {
        if (f.i + 1 < this._lista.length) this._aplicarPasso(f.i + 1);
        else { f.i = this._lista.length; this._terminar(false, `Todos os ${this._lista.length} ajustes aplicados; o FPS ficou em ~${fps}. Mantive as mudanças (dá para desfazer).`); }
        return;
      }
      const restam = Math.max(0, Math.ceil((f.okDesde ? ESTAVEL_MS - (agora - f.okDesde) : MEDIR_MS - (agora - f.desde)) / 1000));
      f.msg = f.okDesde ? `${fps} fps — confirmando estabilidade (${restam} s)…` : `Aplicando: ${this._lista[f.i].rotulo} — ${fps} fps (próximo ajuste em ${restam} s se não chegar a ${Math.round(ALV)})`;
      this._desenharCartao();
    },
    _terminar(ok, msg) {
      const f = this._fase; if (!f) return;
      f.fim = true; f.ok = ok; f.msg = msg;
      if (f.i > this._lista.length) f.i = this._lista.length;
      this._desenharCartao();
      if (typeof notificationCenter !== 'undefined' && notificationCenter) notificationCenter.notify(ok ? '⚡ Otimização de FPS aplicada.' : '⚡ Otimização de FPS no máximo.');
    },
    desfazer() {
      const f = this._fase; if (!f) return;
      this._gravar(Object.assign({}, f.antes));
      f.fim = true; f.ok = false; f.msg = 'Valores anteriores restaurados.'; f.antes = {}; f.i = 0;
      this._desenharCartao();
    },
    fechar() { clearInterval(this._vivoT); this._vivoT = null; this._histVivo = null; if (this._card) this._card.remove(); this._card = null; this._fase = null; this._abaixoDesde = 0; },
  };
  window.OtimizadorFPS = O;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => O.iniciar()); else O.iniciar();
})();

/** Mantida só para quem ainda chama (Engine._tick): as otimizações não são mais aplicadas sozinhas — ver o cartão acima. */
function autoHeavyProjectCheck() {}
