/**
 * view3d-three.js — v0.195
 *
 * Modos "3D" e "Placa" em WebGL (three.js r160, lib/three.iife.js — só é
 * carregado na primeira vez que um desses modos é aberto). Se o three.js ou o
 * WebGL falharem, quem chamou cai de volta nos modos antigos de view-modes.js.
 *
 * Aqui ficam a câmera, o personagem do "Inspecionar", as opções e o laço de
 * desenho. As malhas (com nível de detalhe) estão em cena-3d.js, o gancho em
 * gancho-3d.js e a leitura/ajuste dos componentes em ../nucleo/interacao.js.
 *
 * Desempenho — o que este arquivo cuida:
 *   - RESOLUÇÃO ADAPTATIVA (padrão): enquanto a câmera anda, desenha com menos
 *     pixels se for preciso para manter o FPS alvo; parou, redesenha nítido.
 *   - SÓ QUANDO MUDA: com a câmera parada e nada mudando, não desenha. Se só a
 *     simulação muda, o ritmo respeita o custo do quadro.
 *   - Sem placa de vídeo (WebGL por software): suavização desligada e nível de
 *     detalhe menor por padrão.
 */

/** Preferências do 3D (em memória, como appSettings). */
const V3D_CFG = {
  modo: 'real', // 'real' | 'circuito' | 'caixa'
  detalhe: 'auto', // até que distância as peças aparecem inteiras: 'auto' | 'alto' | 'medio' | 'baixo'
  // Resolução: 'auto' (adaptativa) | 'alta' (dpr até 2) | 'media' (até 1,5) | 'baixa' (até 1) | 'custom' (tamanho fixo, como no catalogacao-itens)
  resolucaoModo: 'auto',
  fpsAlvo: 30, // o que a resolução adaptativa tenta manter
  resolucaoCustom: { w: 800, h: 500, fit: 'caber' }, // fit: 'caber' (mantém a proporção) | 'esticar' | 'original' (pixel a pixel)
  antialias: null, // null = automático (desligado sem placa de vídeo)
  fpsMax: 60, // 0 = sem limite
  distancia: 0, // plano de corte distante (far); 0 = automático (a placa inteira)
  near: 0, // plano de corte próximo; 0 = automático (acompanha a distância da câmera)
  neblina: false,
  blocos: true,
  tamanhoBloco: 0, // 0 = automático
  sobDemanda: true,
  fios: true,
  letreiros: true, // textos da grade impressos na placa
  chao: true, // chão em volta da placa (só visível de cima: por baixo dá para ver a placa)
  energia: true, // trilhas energizadas acesas
  niveis: true, // "0"/"1" flutuando sobre trilhas e relés
  inverterH: false,
  inverterV: false,
  colisao: true,
  gravidade: true, // Espaço duas vezes alterna
  atravessarChao: false, // sem gravidade: flutua sem colidir com nada, nem com o chão (vai abaixo dele)
  inspModo: 'atual', // 'atual' (assume a vista do momento; ao sair, a câmera fica no mesmo ponto de vista) | 'separadas'
  placaAuto: true,
  placaLargura: 1200,
  placaProfundidade: 800,
  placaMargem: 60,
  placaEspessura: 12,
};

/** Conjuntos prontos (os de desempenho seguem os cartões "Desempenho" e "Desempenho Máximo" do catalogacao-itens). */
const V3D_PERFIS = {
  auto: { nome: 'Automático', v: { detalhe: 'auto', resolucaoModo: 'auto', antialias: null, niveis: true, modo: 'real' } },
  qualidade: { nome: 'Qualidade', v: { detalhe: 'alto', resolucaoModo: 'alta', antialias: true, niveis: true, modo: 'real' } },
  desempenho: { nome: 'Desempenho (800 × 500)', v: { detalhe: 'baixo', resolucaoModo: 'custom', resolucaoCustom: { w: 800, h: 500, fit: 'caber' }, antialias: false, niveis: true, modo: 'real' } },
  maximo: { nome: 'Desempenho máximo (600 × 375)', v: { detalhe: 'baixo', resolucaoModo: 'custom', resolucaoCustom: { w: 600, h: 375, fit: 'caber' }, antialias: false, niveis: false, modo: 'caixa' } },
};

/** Câmeras lembradas entre aberturas: órbita, Placa (topo) e personagem. */
const _v3dCam = {
  orbita: { theta: 0.6, phi: 0.7, dist: 700, tx: 0, ty: 0, tz: 0, iniciado: false },
  topo: { tx: 0, tz: 0, zoom: 1, iniciado: false },
  personagem: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, iniciado: false },
};

function _v3dCarregarThree(ok, falha) {
  if (window.THREE && window.THREE.InstancedMesh) { ok(); return; }
  const s = document.createElement('script');
  // lib/three.iife.js = three.global.js do catalogacao-itens envolvido numa
  // função (ele declara "class Camera" no escopo global, e este app já tem a
  // sua em engine.js — sem o envoltório o navegador recusaria o arquivo).
  s.src = 'lib/three.iife.js';
  s.onload = () => { if (window.THREE && window.THREE.InstancedMesh) ok(); else falha(new Error('three.js carregou, mas não expôs THREE')); };
  s.onerror = () => falha(new Error('lib/three.iife.js não encontrado'));
  document.head.appendChild(s);
}

let _v3dSoftware = null;
/** true se o WebGL deste computador é feito pelo processador (sem placa de vídeo). */
function v3dSemPlacaDeVideo() {
  if (_v3dSoftware !== null) return _v3dSoftware;
  _v3dSoftware = false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2'); const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); const nome = e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : '';
    _v3dSoftware = /basic render|swiftshader|llvmpipe|software/i.test(nome); const solta = gl && gl.getExtension('WEBGL_lose_context'); if (solta) solta.loseContext();
  } catch (err) { /* sem essa informação, trata como se houvesse placa */ }
  return _v3dSoftware;
}

/**
 * Abre o 3D (ou a Placa, com opts.topo). Devolve { close() } na hora.
 * opts.onFail(err) é chamado se não der para usar WebGL.
 */
function openThreeView(engine, opts) {
  const topo = !!(opts && opts.topo); let fechado = false; let limpar = () => {};
  const overlay = document.createElement('div'); overlay.className = 'vm-overlay';
  const header = document.createElement('div'); header.className = 'vm-overlay-header';
  const titulo = document.createElement('span'); titulo.className = 'vm-overlay-title'; titulo.textContent = topo ? 'Placa (vista de cima)' : '3D';
  const dica = document.createElement('span'); dica.className = 'vm-overlay-hint'; dica.textContent = 'Carregando…';
  header.append(titulo, dica); overlay.appendChild(header); document.body.appendChild(overlay);
  const fechar = () => { if (fechado) return; fechado = true; try { limpar(); } catch (err) { console.warn('3D: erro ao fechar', err); } overlay.remove(); };
  const falhou = (err) => { if (fechado) return; console.error('3D:', err); fechar(); if (opts && opts.onFail) opts.onFail(err); };
  _v3dCarregarThree(() => { if (fechado) return; try { limpar = _v3dMontar(engine, { topo, cfg: V3D_CFG, overlay, header, dica }); } catch (err) { falhou(err); } }, falhou);
  return { close: fechar };
}

/** Monta a cena, os controles e o laço. Devolve a função que desmonta tudo. */
function _v3dMontar(engine, { topo, cfg, overlay, header, dica }) {
  const T = window.THREE; const software = v3dSemPlacaDeVideo();
  if (!document.getElementById('v3d-css')) {
    const st = document.createElement('style'); st.id = 'v3d-css';
    st.textContent = `
      .v3d-btn { height: 24px; padding: 0 10px; border-radius: 4px; border: 1px solid rgba(255,255,255,0.2); background: #2a2a2a; color: #ddd; font-size: 12px; cursor: pointer; }
      .v3d-btn:hover { background: #383838; }
      .v3d-btn.ativo { background: #e8a33d; color: #1e1e1e; border-color: #e8a33d; font-weight: 600; }
      .v3d-menu { position: fixed; right: 12px; z-index: 2650; width: 320px; max-height: 72vh; overflow-y: auto; padding: 10px 12px;
        background: rgba(24,24,24,0.97); border: 1px solid rgba(232,163,61,0.6); border-radius: 6px; color: #ddd; font: 12px sans-serif;
        display: none; flex-direction: column; gap: 7px; box-shadow: 0 8px 24px rgba(0,0,0,0.6); }
      .v3d-menu.aberto { display: flex; }
      .v3d-menu label { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .v3d-menu select, .v3d-menu input[type=number] { background: #1a1a1a; color: #ddd; border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; height: 22px; font-size: 12px; }
      .v3d-menu input[type=number] { width: 78px; }
      .v3d-menu h4 { margin: 4px 0 0; font-size: 11px; color: #e8a33d; text-transform: uppercase; letter-spacing: 0.04em; }
      .v3d-stats { color: #9a9a9a; font-size: 11px; line-height: 1.5; white-space: pre-line; }
      .v3d-mira { position: fixed; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1.5px rgba(0,0,0,0.75), 0 0 6px rgba(255,255,255,0.6); pointer-events: none; z-index: 2640; display: none; }
      .v3d-mira.alvo { background: #ffca28; box-shadow: 0 0 0 2px rgba(0,0,0,0.8), 0 0 0 5px rgba(255,202,40,0.55); }
      .v3d-leitura { position: fixed; z-index: 2641; max-width: 300px; padding: 7px 10px; background: rgba(18,18,20,0.92); border: 1px solid rgba(232,163,61,0.55); border-radius: 6px; color: #ddd; font: 12px/1.45 sans-serif; pointer-events: none; display: none; }
      .v3d-leitura b { color: #e8a33d; } .v3d-leitura .forte { color: #ffd21f; } .v3d-leitura .acao { color: #8fa3ad; font-size: 11px; margin-top: 3px; }
    `;
    document.head.appendChild(st);
  }

  const canvas = document.createElement('canvas'); canvas.className = 'vm-canvas'; overlay.appendChild(canvas);
  const suave = cfg.antialias === null || cfg.antialias === undefined ? !software : !!cfg.antialias;
  // Contexto criado aqui para sair OPACO (o three.js sempre pede transparência): sem ela o navegador não precisa misturar o 3D com o que está atrás.
  const gl = canvas.getContext('webgl2', { alpha: false, depth: true, stencil: false, antialias: suave, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) throw new Error('este navegador não abriu o WebGL');
  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: suave });
  const scene = new T.Scene(); scene.background = new T.Color('#101014'); scene.matrixWorldAutoUpdate = true;
  const camP = new T.PerspectiveCamera(55, 1, 2, 8000); const camO = new T.OrthographicCamera(-1, 1, 1, -1, 1, 20000); camO.up.set(0, 0, -1);
  const camera = topo ? camO : camP; const orb = _v3dCam.orbita; const top = _v3dCam.topo; const pers = _v3dCam.personagem;
  const cena = new Cena3D(T, scene, cfg); cena.software = software; const gancho = new Gancho3D(T, scene);
  let sujo = true; // algo mudou de aparência
  let mexeu = true; // a CÂMERA mudou

  // Contorno do componente apontado.
  const realce = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1)), new T.LineBasicMaterial({ color: 0xffca28 })); realce.visible = false; realce.frustumCulled = false; realce.renderOrder = 65; realce.raycast = () => {}; scene.add(realce);

  function reconstruir() { cena.montar(engine); sujo = true; mexeu = true; alvo = null; realce.visible = false; }

  // ---- tamanho e resolução -------------------------------------------------
  let fator = software ? 0.6 : 1; // fração da resolução usada com a câmera em movimento (modo 'auto')
  let nitido = true; // desenhando na resolução cheia?
  function redimensionar() {
    const topoPx = header.getBoundingClientRect().bottom || 74; const wPx = window.innerWidth; const hPx = Math.max(50, window.innerHeight - topoPx - 54); const dpr = window.devicePixelRatio || 1;
    if (cfg.resolucaoModo === 'custom') {
      // Tamanho fixo de desenho: o canvas é desenhado em w × h e só a EXIBIÇÃO se ajusta à área.
      const rc = cfg.resolucaoCustom || { w: 800, h: 500, fit: 'caber' }; const rw = Math.max(16, Math.min(3840, Math.round(rc.w) || 800)); const rh = Math.max(16, Math.min(2160, Math.round(rc.h) || 500));
      renderer.setPixelRatio(1); renderer.setSize(rw, rh, false); let cw = wPx; let ch = hPx;
      if (rc.fit === 'original') { cw = rw / dpr; ch = rh / dpr; } else if (rc.fit !== 'esticar') { const k = Math.min(wPx / rw, hPx / rh); cw = rw * k; ch = rh * k; }
      canvas.style.width = `${cw}px`; canvas.style.height = `${ch}px`; canvas.style.left = `${Math.max(0, (wPx - cw) / 2)}px`; canvas.style.top = `${topoPx + Math.max(0, (hPx - ch) / 2)}px`; camP.aspect = rc.fit === 'esticar' ? wPx / hPx : rw / rh;
    } else {
      const teto = { auto: 1.5, baixa: 1, media: 1.5 }[cfg.resolucaoModo] || 2; const k = Math.min(teto, dpr) * (cfg.resolucaoModo === 'auto' && !nitido ? fator : 1);
      renderer.setPixelRatio(1); renderer.setSize(Math.max(16, Math.round(wPx * k)), Math.max(16, Math.round(hPx * k)), false);
      canvas.style.left = '0px'; canvas.style.top = `${topoPx}px`; canvas.style.width = `${wPx}px`; canvas.style.height = `${hPx}px`; camP.aspect = wPx / hPx;
    }
    cena.uniformes.uEscala.value = canvas.height / 2; cena.pendente = true; posicionarMira(); sujo = true; // outra resolução: o que vale a pena desenhar de longe muda
  }
  function usarNitido(v) { if (cfg.resolucaoModo !== 'auto' || v === nitido || (!v && fator >= 1)) return; nitido = v; redimensionar(); }

  // ---- mira e leitura do que está apontado -----------------------------------
  const mira = document.createElement('div'); mira.className = 'v3d-mira'; const leitura = document.createElement('div'); leitura.className = 'v3d-leitura'; overlay.append(mira, leitura);
  let centroMira = { x: 0, y: 0 };
  function posicionarMira() { const r = canvas.getBoundingClientRect(); centroMira = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; mira.style.left = `${centroMira.x}px`; mira.style.top = `${centroMira.y}px`; }

  function enquadrar() {
    const l = cena.limites; const w = l.maxX - l.minX + 160; const d = l.maxZ - l.minZ + 160; const t = Math.tan((camP.fov * Math.PI) / 360);
    orb.tx = (l.minX + l.maxX) / 2; orb.ty = 0; orb.tz = (l.minZ + l.maxZ) / 2; orb.dist = Math.max(300, (d * 0.85) / (2 * t), w / (2 * t * Math.max(0.5, camP.aspect))) * 1.12;
    top.tx = orb.tx; top.tz = orb.tz; top.zoom = Math.min((canvas.clientWidth || 800) / w, (canvas.clientHeight || 500) / d) || 1; mexeu = true;
  }

  const insp = { ativo: false, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, velY: 0, chao: true };
  const OLHO = 45; const RAIO = 14; const DEGRAU = 8; const ANDAR = 220; const CORRER = 2.2; const PULO = 330; const GRAV = 700; const SENS = 0.0022; const FOV = 55;
  const teclas = new Set(); let lento = false; let escalaSimAntes = null; // botão do meio segurado: tudo a 1/10
  let viagem = null; // Ctrl+duplo clique fora do Inspecionar: o centro da órbita desliza até o ponto
  let ultimoEspaco = 0; let fovAgora = FOV;

  function aplicarCamera() {
    if (topo) {
      const hw = (canvas.clientWidth || 1) / 2 / top.zoom; const hh = (canvas.clientHeight || 1) / 2 / top.zoom; camO.left = -hw; camO.right = hw; camO.top = hh; camO.bottom = -hh;
      camO.position.set(top.tx, 5000, top.tz); camO.lookAt(top.tx, 0, top.tz); camO.updateProjectionMatrix(); camO.updateMatrixWorld(); return;
    }
    if (insp.ativo) {
      camP.up.set(0, 1, 0); camP.position.set(insp.x, insp.y + OLHO, insp.z); const cp = Math.cos(insp.pitch); camP.fov = fovAgora;
      camP.lookAt(insp.x + Math.sin(insp.yaw) * cp, insp.y + OLHO + Math.sin(insp.pitch), insp.z - Math.cos(insp.yaw) * cp);
    } else {
      // Giro livre nos dois eixos: passando do polo, a câmera continua "de cabeça para baixo" em vez de travar.
      let cp = Math.cos(orb.phi); if (Math.abs(cp) < 1e-3) { orb.phi += 2e-3; cp = Math.cos(orb.phi); }
      camP.fov = FOV; camP.up.set(0, cp >= 0 ? 1 : -1, 0); const ty = orb.ty || 0;
      camP.position.set(orb.tx + Math.sin(orb.theta) * cp * orb.dist, ty + Math.sin(orb.phi) * orb.dist, orb.tz + Math.cos(orb.theta) * cp * orb.dist); camP.lookAt(orb.tx, ty, orb.tz);
    }
    // Planos de corte. Automáticos: o "far" vai até o canto mais distante da placa e o "near" acompanha a distância (é o que mais segura a precisão — z-fighting).
    const p = camP.position; const pl = cena.placa; let longe = 0; for (const x of [pl.x0, pl.x1]) for (const z of [pl.z0, pl.z1]) longe = Math.max(longe, Math.hypot(p.x - x, p.y, p.z - z));
    camP.far = cfg.distancia > 0 ? cfg.distancia : Math.max(1500, longe * 1.05 + 400); const perto = insp.ativo ? 1.5 : Math.max(1, Math.min(200, orb.dist * 0.02));
    camP.near = cfg.near > 0 ? Math.min(cfg.near, camP.far * 0.5) : perto; camP.updateProjectionMatrix(); camP.updateMatrixWorld();
    cena.uniformes.uNevoa.value.set(cfg.neblina ? camP.far * 0.55 : 1e7, cfg.neblina ? camP.far * 0.98 : 2e7); cena.uniformes.uDist.value = software ? 1100 : 1900;
  }

  // ---- colisão e movimento do personagem -------------------------------------
  const dentro = (c, x, z) => x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1;
  const distCaixa = (c, x, z) => Math.hypot(x - Math.max(c.x0, Math.min(x, c.x1)), z - Math.max(c.z0, Math.min(z, c.z1)));
  /** Parede = topo mais alto que um degrau acima do pé. Afastar-se de uma parede nunca é bloqueado (não prende em quina). */
  function bloqueado(x0, z0, x1, z1, pe) {
    if (!cfg.colisao) return false;
    for (const c of cena.perto(x1, z1, RAIO)) { if (c.h - pe <= DEGRAU) continue; const dn = distCaixa(c, x1, z1); if (dn < RAIO && dn < distCaixa(c, x0, z0) - 1e-6) return true; }
    return false;
  }
  function chaoEm(x, z, pe) {
    if (!cfg.colisao) return dentro(cena.placa, x, z) ? 0 : cena.nivelChao;
    let g = cena.nivelChao;
    for (const c of cena.perto(x, z, RAIO)) { if (c.h <= g) continue; if (dentro(c, x, z)) g = c.h; else if (distCaixa(c, x, z) < RAIO * 0.4 && c.h - pe <= DEGRAU) g = c.h; } // dentro de algo: sobe para o topo, nunca fica preso
    return g;
  }
  function passoInspecionar(dt) {
    const cy = Math.cos(insp.yaw); const sy = Math.sin(insp.yaw); let fx = 0; let fz = 0; const antes = `${insp.x},${insp.y},${insp.z}`;
    if (teclas.has('w')) { fx += sy; fz -= cy; } if (teclas.has('s')) { fx -= sy; fz += cy; } if (teclas.has('d')) { fx += cy; fz += sy; } if (teclas.has('a')) { fx -= cy; fz -= sy; }
    const len = Math.hypot(fx, fz); const vel = ANDAR * (teclas.has('shift') ? CORRER : 1);
    const livre = !cfg.gravidade && cfg.atravessarChao; // "Atravessar tudo": flutua pelo cenário inteiro sem parede nem chão
    if (len > 0) {
      let mx = (fx / len) * vel * dt; let mz = (fz / len) * vel * dt; const n = Math.max(1, Math.ceil(Math.hypot(mx, mz) / (RAIO * 0.5))); mx /= n; mz /= n; // subpassos: não atravessa parede
      for (let i = 0; i < n; i++) { if (livre || !bloqueado(insp.x, insp.z, insp.x + mx, insp.z, insp.y)) insp.x += mx; if (livre || !bloqueado(insp.x, insp.z, insp.x, insp.z + mz, insp.y)) insp.z += mz; }
    }
    const g = chaoEm(insp.x, insp.z, insp.y);
    if (cfg.gravidade) {
      if (insp.y < g - 0.5) { // gravidade religada embaixo do chão (ou dentro de algo): sobe de volta numa animação suave
        insp.velY = 0; insp.chao = false; insp.y += Math.max(60 * dt, (g - insp.y) * Math.min(1, 5 * dt)); if (insp.y >= g) { insp.y = g; insp.chao = true; }
      } else {
        if (teclas.has(' ') && insp.chao) { insp.velY = PULO; insp.chao = false; }
        insp.velY -= GRAV * dt; insp.y += insp.velY * dt; if (insp.y <= g) { insp.y = g; insp.velY = 0; insp.chao = true; } else insp.chao = false;
      }
    } else { // voo: seta para cima / Espaço sobem, seta para baixo / C descem
      insp.velY = 0; insp.chao = false; if (teclas.has(' ') || teclas.has('arrowup')) insp.y += vel * dt; if (teclas.has('c') || teclas.has('arrowdown')) insp.y -= vel * dt; if (!livre && insp.y < g) insp.y = g;
    }
    if (antes !== `${insp.x},${insp.y},${insp.z}`) mexeu = true;
  }

  function entrarInspecionar() {
    if (topo || insp.ativo) return;
    if (cfg.inspModo === 'atual') { // assume exatamente a vista do momento — e cai dali, se estiver no ar e a gravidade ligada
      aplicarCamera(); insp.x = camP.position.x; insp.z = camP.position.z; insp.y = camP.position.y - OLHO; insp.yaw = -orb.theta + (Math.cos(orb.phi) < 0 ? Math.PI : 0); insp.pitch = Math.max(-1.5, Math.min(1.5, -Math.asin(Math.sin(orb.phi)))); insp.chao = false;
    } else if (pers.iniciado) Object.assign(insp, { x: pers.x, y: pers.y, z: pers.z, yaw: pers.yaw, pitch: pers.pitch, chao: false }); // volta para onde (e para onde olhava) da última vez
    else { insp.x = orb.tx; insp.z = orb.tz; insp.y = chaoEm(orb.tx, orb.tz, 1e9); insp.yaw = -orb.theta; insp.pitch = Math.max(-1.4, Math.min(1.4, -orb.phi * 0.5)); insp.chao = true; }
    insp.velY = 0; insp.ativo = true; teclas.clear(); travarPonteiro(); mira.style.display = 'block'; posicionarMira(); esconderLeitura(); atualizarUi(); mexeu = true;
  }
  function travarPonteiro() { if (!canvas.requestPointerLock) return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* segue sem travar o ponteiro */ } }
  function sairInspecionar() {
    if (!insp.ativo) return;
    insp.ativo = false; gancho.cancelar(); soltarRele(); fovAgora = FOV; mira.style.display = 'none'; esconderLeitura(); alvo = null; realce.visible = false;
    Object.assign(pers, { x: insp.x, y: insp.y, z: insp.z, yaw: insp.yaw, pitch: insp.pitch, iniciado: true });
    if (cfg.inspModo === 'atual') { // Esc mantém o ponto de vista: a órbita passa a girar em volta de um ponto à frente do olho do personagem
      const D = Math.max(120, Math.min(orb.dist || 400, 800)); const cp = Math.cos(insp.pitch);
      orb.tx = insp.x + Math.sin(insp.yaw) * cp * D; orb.ty = insp.y + OLHO + Math.sin(insp.pitch) * D; orb.tz = insp.z - Math.cos(insp.yaw) * cp * D; orb.dist = D; orb.theta = -insp.yaw; orb.phi = -insp.pitch;
    }
    if (document.pointerLockElement === canvas && document.exitPointerLock) document.exitPointerLock();
    atualizarUi(); mexeu = true;
  }

  // ---- apontar, acionar, ajustar ---------------------------------------------
  const lancador = new T.Raycaster(); const ndc = new T.Vector2(); let alvo = null; let empurrado = null; let aviso = null;
  function mirar(x, y) { aplicarCamera(); ndc.set(x, y); lancador.setFromCamera(ndc, camera); return cena.raio(lancador.ray.origin, lancador.ray.direction, topo ? 20000 : camP.far * 1.2); }
  const ndcDoMouse = (e) => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1]; };
  const nomeDe = (o) => (typeof o.displayLabel === 'function' ? o.displayLabel(engine) : o.definition.name || '?');
  const trilhaEm = (h) => (h && !h.obj && h.ny > 0.5 && h.y > -1 && dentro(cena.placa, h.x, h.z) && typeof findWireAt === 'function' ? findWireAt(engine, h.x, h.z) : null);

  /** Texto do que está apontado: nome, medidas e o que dá para fazer. */
  function escreverLeitura(h, px, py) {
    const o = h && h.obj; const w = o ? null : trilhaEm(h); if (!o && !w) { esconderLeitura(); return; }
    const linhas = [];
    if (o) {
      linhas.push(`<b>${nomeDe(o).replace(/[<>&]/g, '')}</b>`); for (const l of lerComponente(o, engine)) linhas.push(`<span${l.forte ? ' class="forte"' : ''}>${l.texto}</span>`);
      if (aviso && aviso.o === o && performance.now() < aviso.ate) linhas.push(`<span class="forte">→ ${aviso.texto}</span>`);
      const k = o.definition.kind; const acoes = []; if (k === 'switch') acoes.push('clique liga/desliga'); if (k === 'seletor') acoes.push('clique muda o dígito'); if (insp.ativo) { if (k === 'relay') acoes.push('segure o clique para empurrar a haste'); if (['resistor', 'vcc', 'motor', 'cam-motor', 'oscilloscope', 'seletor', 'gerador', 'capacitor', 'indutor'].includes(k) || (o.definition.sources || []).length) acoes.push('roda do mouse muda o valor'); }
      if (acoes.length) linhas.push(`<div class="acao">${acoes.join(' · ')}</div>`);
    } else {
      const v = engine.simulationActive && engine._motorCircuito ? engine._motorCircuito.tensaoDoFio(w) : null; linhas.push(`<b>${(w.label || 'Trilha').replace(/[<>&]/g, '')}</b>`, v ? (v.floating ? 'sem tensão definida (flutuando)' : `<span class="${Math.abs(v.voltage) > 0.3 ? 'forte' : ''}">${medidaComUnidade(v.voltage, 'V')}</span>`) : 'simulação desligada');
    }
    leitura.innerHTML = linhas.map((l) => (l.startsWith('<div') ? l : `${l}<br>`)).join(''); leitura.style.display = 'block'; const b = leitura.getBoundingClientRect();
    leitura.style.left = `${Math.min(window.innerWidth - b.width - 8, px + 18)}px`; leitura.style.top = `${Math.min(window.innerHeight - b.height - 60, py + 18)}px`;
  }
  function esconderLeitura() { leitura.style.display = 'none'; }

  /** O que está na mira do personagem (refeito algumas vezes por segundo). */
  function atualizarMira() {
    const h = mirar(0, 0); const o = h && h.obj && h.dist < 1400 ? h.obj : null; mira.classList.toggle('alvo', !!o);
    if ((alvo && alvo.obj) !== (o || undefined)) {
      realce.visible = !!o; sujo = true;
      if (o) { const d = o.definition; realce.scale.set((d.width || 40) + 6, cena.altura(o) + 4, (d.height || 40) + 6); realce.position.set(o.x, cena.altura(o) / 2 + 1, o.y); realce.updateMatrix(); }
    }
    alvo = h && h.dist < 1400 ? { obj: o || undefined, h } : null; escreverLeitura(alvo ? h : null, centroMira.x, centroMira.y);
  }
  function acionar(o, h) {
    if (!acionarComponente(o, engine, h.z - o.y)) return false;
    dica.textContent = `${nomeDe(o)}: ${lerComponente(o, engine).map((l) => l.texto).join(' · ')}${engine.simulationActive ? '' : ' (ligue a simulação para o circuito reagir)'}`; sujo = true; return true;
  }
  function soltarRele() { if (empurrado) { empurrarRele(empurrado, engine, false); empurrado = null; } }

  /** Ctrl + dois cliques: gancho (Inspecionar) ou levar a órbita até o ponto. */
  function dispararGancho(e) {
    if (topo) return; const travado = document.pointerLockElement === canvas || insp.ativo; const [x, y] = travado ? [0, 0] : ndcDoMouse(e); const h = mirar(x, y); if (!h) { dica.textContent = 'Gancho: mire na placa, no chão ou num componente.'; return; }
    if (!insp.ativo) { viagem = { de: { x: orb.tx, y: orb.ty || 0, z: orb.tz }, para: { x: h.x, y: h.y, z: h.z }, t: 0, dur: 0.4 + Math.min(0.8, Math.hypot(h.x - orb.tx, h.z - orb.tz) / 900) }; return; }
    let pes = { x: h.x, y: h.y, z: h.z }; // superfície deitada: os pés pousam nela
    if (h.ny <= 0.5) { // parede: 0,6 m antes dela, no piso mais alto — ou na mesma altura, sem gravidade
      pes.x += h.nx * GANCHO_METRO * 0.6; pes.z += h.nz * GANCHO_METRO * 0.6; pes.y = cfg.gravidade ? Math.min(h.y, chaoEm(pes.x, pes.z, h.y)) : h.y - OLHO;
    }
    if (!gancho.disparar(h, insp, OLHO, pes, FOV)) dica.textContent = 'Gancho: o ponto está perto demais.';
  }

  // ---- entrada ----------------------------------------------------------------
  function setLento(v) { // "tudo" a 1/10: personagem, câmera, gancho e o relógio da simulação
    if (v === lento) return; lento = v;
    if (v) { escalaSimAntes = window._simulationTimeScale || 1; window._simulationTimeScale = escalaSimAntes * 0.1; } else if (escalaSimAntes !== null) { window._simulationTimeScale = escalaSimAntes; escalaSimAntes = null; }
    atualizarUi();
  }
  let arrastando = false; let moveu = 0; let ultimo = { x: 0, y: 0 }; let ultimoCtrl = 0; let ganchoEm = 0;
  const aoBaixar = (e) => {
    if (e.button === 1) { e.preventDefault(); setLento(true); }
    if (insp.ativo) {
      if (document.pointerLockElement !== canvas) travarPonteiro();
      if (e.button !== 0) return;
      if (e.ctrlKey) { // com o ponteiro travado o navegador nem sempre gera "dblclick": dois cliques com Ctrl em até 350 ms valem
        const agora = performance.now(); if (agora - ultimoCtrl < 350) { ultimoCtrl = 0; ganchoEm = agora; dispararGancho(e); } else ultimoCtrl = agora; return;
      }
      if (gancho.viagem) return; const h = mirar(0, 0); if (!h || !h.obj || h.dist > 1400) return;
      if (acionar(h.obj, h)) return;
      if (h.obj.definition.kind === 'relay') { empurrado = h.obj; empurrarRele(empurrado, engine, true); dica.textContent = `${nomeDe(empurrado)}: haste empurrada${engine.simulationActive ? '' : ' (ligue a simulação para o circuito reagir)'}`; }
      return;
    }
    arrastando = true; moveu = 0; ultimo = { x: e.clientX, y: e.clientY }; esconderLeitura();
  };
  let espia = 0;
  const aoMover = (e) => {
    const k = lento ? 0.1 : 1;
    if (insp.ativo) {
      if (document.pointerLockElement !== canvas || gancho.viagem) return;
      insp.yaw += (e.movementX || 0) * SENS * k * (cfg.inverterH ? -1 : 1); insp.pitch = Math.max(-1.5, Math.min(1.5, insp.pitch - (e.movementY || 0) * SENS * k * (cfg.inverterV ? -1 : 1))); mexeu = true; return;
    }
    if (!arrastando) { // passando o mouse: mostra as medidas do que está embaixo dele
      if (e.target !== canvas) { esconderLeitura(); return; }
      const agora = performance.now(); if (agora - espia < 60) return; espia = agora; const [x, y] = ndcDoMouse(e); escreverLeitura(mirar(x, y), e.clientX, e.clientY); return;
    }
    const dx = (e.clientX - ultimo.x) * k; const dy = (e.clientY - ultimo.y) * k; ultimo = { x: e.clientX, y: e.clientY }; moveu += Math.abs(dx) + Math.abs(dy);
    if (topo) { top.tx -= dx / top.zoom; top.tz -= dy / top.zoom; } else if (e.ctrlKey) orb.dist = Math.max(40, orb.dist * (1 + dy * 0.004)); else if (e.shiftKey) {
      const kk = orb.dist * 0.0016; const c = Math.cos(orb.theta); const s = Math.sin(orb.theta); orb.tx -= (c * dx + s * dy) * kk; orb.tz -= (-s * dx + c * dy) * kk;
    } else { const lado = Math.cos(orb.phi) >= 0 ? 1 : -1; orb.theta -= dx * 0.008 * lado * (cfg.inverterH ? -1 : 1); orb.phi += dy * 0.008 * (cfg.inverterV ? -1 : 1); } // de cabeça para baixo, o sentido acompanha o que se vê
    mexeu = true;
  };
  const aoSoltar = (e) => {
    if (e.button === 1) setLento(false); if (e.button === 0) soltarRele();
    const eraClique = arrastando && moveu < 8 && e.target === canvas && e.button === 0; arrastando = false; if (!eraClique || e.ctrlKey) return;
    const [x, y] = ndcDoMouse(e); const h = mirar(x, y); if (h && h.obj && !acionar(h.obj, h)) dica.textContent = `${nomeDe(h.obj)}: ${lerComponente(h.obj, engine).map((l) => l.texto).join(' · ') || h.obj.definition.name}`; escreverLeitura(h, e.clientX, e.clientY);
  };
  const aoDuplo = (e) => { if (!e.ctrlKey) return; e.preventDefault(); if (performance.now() - ganchoEm > 500) dispararGancho(e); };
  const aoRolar = (e) => {
    e.preventDefault(); const sentido = e.deltaY > 0 ? -1 : 1;
    if (insp.ativo) { // na mira do personagem, a roda muda o valor do componente
      const o = alvo && alvo.obj; if (!o) return; const t = ajustarComponente(o, engine, sentido); if (t) { aviso = { o, texto: t, ate: performance.now() + 1500 }; sujo = true; atualizarMira(); } return;
    }
    const f = Math.pow(e.deltaY > 0 ? 1.1 : 0.9, lento ? 0.1 : 1);
    if (topo) { const r = canvas.getBoundingClientRect(); const ox = e.clientX - r.left - r.width / 2; const oy = e.clientY - r.top - r.height / 2; const wx = top.tx + ox / top.zoom; const wz = top.tz + oy / top.zoom; top.zoom = Math.max(0.01, Math.min(40, top.zoom / f)); top.tx = wx - ox / top.zoom; top.tz = wz - oy / top.zoom; } else orb.dist = Math.max(40, Math.min(200000, orb.dist * f)); // na Placa, o ponto sob o cursor continua sob o cursor
    mexeu = true;
  };
  const nomeTecla = (e) => (e.code === 'Space' ? ' ' : e.key.toLowerCase());
  const aoTecla = (e) => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; const k = nomeTecla(e);
    if (insp.ativo) {
      if (e.key === 'Escape') { sairInspecionar(); e.stopPropagation(); return; }
      if (k === 'e' && !e.repeat) { const h = mirar(0, 0); if (h && h.obj && h.dist < 1400) acionar(h.obj, h); e.stopPropagation(); return; }
      if (k === ' ' && !e.repeat) { // Espaço duas vezes seguidas: liga/desliga a gravidade
        const agora = performance.now(); if (agora - ultimoEspaco < 320) { cfg.gravidade = !cfg.gravidade; insp.velY = 0; atualizarUi(); dica.textContent = cfg.gravidade ? 'Gravidade ligada' : 'Gravidade desligada — Espaço ou ↑ sobe, C ou ↓ desce'; sincronizarMenu(); ultimoEspaco = 0; } else ultimoEspaco = agora;
      }
      if (['w', 'a', 's', 'd', ' ', 'shift', 'c', 'arrowup', 'arrowdown'].includes(k)) { teclas.add(k); e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'f' || e.code === 'NumpadDecimal') enquadrar(); else if (topo) return;
    else if (e.code === 'Numpad7') { orb.phi = 1.55; orb.theta = 0; } else if (e.code === 'Numpad1') { orb.phi = 0.03; orb.theta = 0; } else if (e.code === 'Numpad3') { orb.phi = 0.03; orb.theta = Math.PI / 2; } else if (e.code === 'Numpad4') orb.theta -= Math.PI / 12; else if (e.code === 'Numpad6') orb.theta += Math.PI / 12; else if (e.code === 'Numpad8') orb.phi += Math.PI / 12; else if (e.code === 'Numpad2') orb.phi -= Math.PI / 12; else return;
    e.stopPropagation(); mexeu = true; // tecla tratada aqui não vira atalho da grade 2D
  };
  const aoSoltarTecla = (e) => { teclas.delete(nomeTecla(e)); };
  const aoTrava = () => { if (insp.ativo && document.pointerLockElement !== canvas) sairInspecionar(); };
  const semMenu = (e) => e.preventDefault();
  canvas.addEventListener('mousedown', aoBaixar); canvas.addEventListener('dblclick', aoDuplo); canvas.addEventListener('contextmenu', semMenu); canvas.addEventListener('wheel', aoRolar, { passive: false });
  window.addEventListener('mousemove', aoMover); window.addEventListener('mouseup', aoSoltar); window.addEventListener('keydown', aoTecla, true); window.addEventListener('keyup', aoSoltarTecla, true); window.addEventListener('resize', redimensionar); document.addEventListener('pointerlockchange', aoTrava);

  // ---- cabeçalho e menu ---------------------------------------------------------
  const botao = (texto, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'v3d-btn'; b.textContent = texto; b.title = title; b.addEventListener('click', fn); header.appendChild(b); return b; };
  const modos = [
    ['real', 'Real', 'Cada componente com o formato da peça de verdade (o relé tem capa transparente: dá para ver o mecanismo trabalhando)'],
    ['circuito', 'Circuito', 'Peças abertas, sem invólucro: no Relé o contato comum encosta no NF/NA; na Chave, a lâmina fecha'],
    ['caixa', 'Caixa', 'Cada componente como uma caixa simples (o mais leve)'],
  ];
  const botoesModo = modos.map(([id, texto, title]) => ({ id, b: botao(texto, title, () => { cfg.modo = id; reconstruir(); atualizarUi(); }) }));
  const btnEnergia = botao('Energizadas', 'Destaque das trilhas energizadas (acesas)', () => { cfg.energia = !cfg.energia; reconstruir(); atualizarUi(); sincronizarMenu(); });
  const btnNiveis = botao('0/1', 'Níveis lógicos: um "1" ou "0" flutuando sobre cada trilha e cada relé (1 = energizado / contato NA fechado)', () => { cfg.niveis = !cfg.niveis; reconstruir(); atualizarUi(); sincronizarMenu(); });
  if (typeof OtimizadorFPS !== 'undefined') botao('📈 FPS', 'Abre o cartão do FPS: gráfico ao vivo, o que pode ser otimizado e o botão "Aplicar otimização"', () => OtimizadorFPS.mostrarCartao('3d'));
  botao('Enquadrar', 'Enquadra todos os componentes na tela (tecla F)', () => enquadrar());
  const btnInsp = topo ? null : botao('Inspecionar', 'Andar pela placa em 1ª pessoa: W A S D anda, mouse olha, Shift corre, Espaço pula, Espaço duas vezes liga/desliga a gravidade, clique ou E aciona o que está na mira, roda muda o valor, Ctrl+dois cliques dispara o gancho, botão do meio segurado = câmera lenta, Esc sai', () => (insp.ativo ? sairInspecionar() : entrarInspecionar()));
  const btnOpcoes = botao('Opções 3D…', 'Placa, energização, Inspecionar, renderização, desempenho e controle', () => {
    menu.classList.toggle('aberto'); btnOpcoes.classList.toggle('ativo', menu.classList.contains('aberto')); menu.style.top = `${header.getBoundingClientRect().bottom + 6}px`; // destacado enquanto a janela estiver aberta
  });
  const extras = typeof vmControlesExtras === 'function' ? vmControlesExtras(header, engine, { classe: 'v3d-btn', classeAtiva: 'ativo', trilhas: true }) : null; // Simular/Pausar e "Trilhas…"

  const menu = document.createElement('div'); menu.className = 'v3d-menu'; const sincronizadores = []; const sincronizarMenu = () => sincronizadores.forEach((f) => f());
  const secao = (t) => { const h4 = document.createElement('h4'); h4.textContent = t; menu.appendChild(h4); };
  const linha = (rotulo, title, el) => { const lb = document.createElement('label'); lb.title = title; lb.appendChild(document.createTextNode(rotulo)); lb.appendChild(el); menu.appendChild(lb); return el; };
  const marca = (chave, rotulo, title, depois) => { const i = document.createElement('input'); i.type = 'checkbox'; sincronizadores.push(() => { i.checked = !!cfg[chave]; }); i.addEventListener('change', () => { cfg[chave] = i.checked; if (depois) depois(); atualizarUi(); mexeu = true; }); return linha(rotulo, title, i); };
  const escolha = (chave, rotulo, title, ops, depois, texto) => { const s = document.createElement('select'); ops.forEach(([v, t]) => { const o = document.createElement('option'); o.value = String(v); o.textContent = t; s.appendChild(o); }); sincronizadores.push(() => { s.value = String(cfg[chave]); }); s.addEventListener('change', () => { cfg[chave] = texto ? s.value : Number(s.value); if (depois) depois(); mexeu = true; }); return linha(rotulo, title, s); };
  const numero = (chave, rotulo, title, min, max, depois) => { const i = document.createElement('input'); i.type = 'number'; i.min = min; i.max = max; sincronizadores.push(() => { i.value = cfg[chave]; }); i.addEventListener('change', () => { cfg[chave] = Math.max(min, Math.min(max, Number(i.value) || min)); i.value = cfg[chave]; if (depois) depois(); mexeu = true; }); return linha(rotulo, title, i); };

  secao('Desempenho');
  const perfil = document.createElement('select'); [['', 'Personalizado'], ...Object.entries(V3D_PERFIS).map(([k, p]) => [k, p.nome])].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; perfil.appendChild(o); });
  linha('Perfil', 'Conjuntos prontos. "Desempenho" usa as medidas do cartão de mesmo nome do catalogacao-itens (800 × 500, ajustado à tela, sem suavização).', perfil);
  sincronizadores.push(() => { perfil.value = Object.keys(V3D_PERFIS).find((k) => Object.entries(V3D_PERFIS[k].v).every(([c, v]) => JSON.stringify(cfg[c]) === JSON.stringify(v))) || ''; });
  perfil.addEventListener('change', () => { const p = V3D_PERFIS[perfil.value]; if (!p) return; Object.assign(cfg, JSON.parse(JSON.stringify(p.v))); nitido = true; redimensionar(); reconstruir(); atualizarUi(); sincronizarMenu(); });
  escolha('detalhe', 'Nível de detalhe', 'Até que distância as peças aparecem inteiras. Mais longe que isso elas ficam simplificadas e, mais longe ainda, viram caixas.', [['auto', 'Automático'], ['alto', 'Alto'], ['medio', 'Médio'], ['baixo', 'Baixo']], null, true);
  const linhaCustom = document.createElement('div');
  escolha('resolucaoModo', 'Resolução', 'Automática: diminui só enquanto a câmera anda, para manter o FPS alvo, e volta a ficar nítida ao parar. Alta: até 2 pixels de tela por pixel. Média: até 1,5. Baixa: até 1. Personalizada: desenha num tamanho fixo e ajusta à tela.',
    [['auto', 'Automática'], ['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa'], ['custom', 'Personalizada…']], () => { linhaCustom.style.display = cfg.resolucaoModo === 'custom' ? 'flex' : 'none'; nitido = true; redimensionar(); sincronizarMenu(); }, true);
  linhaCustom.style.cssText = 'display:none;gap:6px;align-items:center;flex-wrap:wrap';
  const campoRes = (chave, titulo, min, max) => { const i = document.createElement('input'); i.type = 'number'; i.min = min; i.max = max; i.style.width = '64px'; i.title = titulo; sincronizadores.push(() => { i.value = cfg.resolucaoCustom[chave]; }); i.addEventListener('change', () => { cfg.resolucaoCustom[chave] = Math.max(min, Math.min(max, Math.round(Number(i.value) || min))); i.value = cfg.resolucaoCustom[chave]; redimensionar(); }); return i; };
  linhaCustom.append(campoRes('w', 'Largura do desenho, em pixels', 16, 3840), document.createTextNode('×'), campoRes('h', 'Altura do desenho, em pixels', 16, 2160));
  const ajusteRes = document.createElement('select'); [['caber', 'Caber (mantém a proporção)'], ['esticar', 'Esticar'], ['original', 'Original (pixel a pixel)']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; ajusteRes.appendChild(o); });
  ajusteRes.title = 'Como o desenho em tamanho fixo é ajustado à área da tela'; sincronizadores.push(() => { ajusteRes.value = cfg.resolucaoCustom.fit; linhaCustom.style.display = cfg.resolucaoModo === 'custom' ? 'flex' : 'none'; }); ajusteRes.addEventListener('change', () => { cfg.resolucaoCustom.fit = ajusteRes.value; redimensionar(); }); linhaCustom.appendChild(ajusteRes); menu.appendChild(linhaCustom);
  escolha('fpsAlvo', 'FPS alvo', 'O que a resolução automática tenta manter enquanto a câmera anda', [[20, '20'], [30, '30'], [45, '45'], [60, '60']]);
  escolha('fpsMax', 'Limite de FPS', 'Teto de quadros por segundo', [[30, '30'], [60, '60'], [0, 'Sem limite']]);
  marca('sobDemanda', 'Desenhar só quando muda', 'Não redesenha quadros idênticos');
  marca('blocos', 'Blocos (chunks)', 'Blocos fora da visão da câmera nem são enviados para desenho, e cada um tem o seu nível de detalhe', reconstruir);
  escolha('tamanhoBloco', 'Tamanho do bloco', 'Blocos menores cortam melhor de perto; maiores juntam mais peças por chamada', [[0, 'Automático'], [800, 'Pequeno'], [1600, 'Médio'], [4000, 'Grande']], reconstruir);
  const aa = document.createElement('input'); aa.type = 'checkbox'; sincronizadores.push(() => { aa.checked = cfg.antialias === null ? !software : !!cfg.antialias; }); aa.addEventListener('change', () => { cfg.antialias = aa.checked; sincronizarMenu(); }); linha('Suavizar serrilhado', 'Vale a partir da próxima vez que o modo for aberto. Sem placa de vídeo, custa caro.', aa);
  secao('Placa');
  marca('placaAuto', 'Tamanho automático', 'A placa acompanha o circuito (conteúdo + margem). Desligado, vale a largura/profundidade abaixo.', reconstruir);
  numero('placaMargem', 'Margem', 'Folga entre o circuito e a borda da placa (tamanho automático)', 0, 2000, reconstruir); numero('placaLargura', 'Largura', 'Largura da placa (tamanho manual)', 50, 100000, reconstruir); numero('placaProfundidade', 'Profundidade', 'Profundidade da placa (tamanho manual)', 50, 100000, reconstruir);
  numero('placaEspessura', 'Altura', 'Altura da placa acima do chão. Até 8 o personagem sobe andando; acima disso precisa pular.', 1, 400, reconstruir);
  marca('letreiros', 'Textos impressos', 'Os textos da grade aparecem impressos na placa', reconstruir); marca('chao', 'Chão em volta', 'Chão ao redor da placa. Só aparece de cima: por baixo dá para ver a placa (pinos e solda).', reconstruir);
  secao('Energização');
  marca('energia', 'Trilhas energizadas', 'Trilhas energizadas acesas', reconstruir); marca('niveis', 'Níveis lógicos 0/1', 'Um "1"/"0" flutuando sobre cada trilha e cada relé perto da câmera (1 = bobina energizada, contato NA fechado)', reconstruir); marca('fios', 'Mostrar trilhas', 'Desenha os fios como trilhas na placa', reconstruir);
  if (!topo) {
    secao('Inspecionar');
    escolha('inspModo', 'Ao entrar', 'Vistas separadas: personagem e órbita guardam cada um a sua perspectiva. Vista atual: o personagem assume exatamente a vista do momento e cai dali.', [['separadas', 'Vistas separadas'], ['atual', 'Assumir a vista atual']], null, true);
    marca('gravidade', 'Gravidade', 'Também alterna com Espaço duas vezes. Desligada: ↑/Espaço sobem, ↓/C descem.', () => sincronizarMenu());
    const subChao = marca('atravessarChao', '↳ Atravessar o chão e tudo', 'Só sem gravidade: flutua por todo o cenário sem colidir com nada — nem com o chão (dá para ir para baixo dele). Ao religar a gravidade embaixo do chão, o personagem sobe de volta ao nível do chão.');
    sincronizadores.push(() => { subChao.parentNode.style.display = cfg.gravidade ? 'none' : 'flex'; }); marca('colisao', 'Colisão', 'Desligado, atravessa os componentes');
  }
  secao('Câmera');
  numero('near', 'Plano de corte próximo (near)', 'Distância mínima desenhada. 0 = automático (acompanha a distância da câmera — o que mais evita z-fighting). Valores maiores cortam o que está muito perto da câmera.', 0, 5000);
  numero('distancia', 'Plano de corte distante (far)', 'Distância máxima desenhada. 0 = automático (a placa inteira). Menor = mais leve.', 0, 200000);
  marca('neblina', 'Neblina no limite', 'Esconde o corte da distância de renderização'); marca('inverterH', 'Inverter horizontal', 'Inverte o sentido horizontal do arrasto/olhar'); marca('inverterV', 'Inverter vertical', 'Inverte o sentido vertical do arrasto/olhar');
  secao('Agora'); const stats = document.createElement('div'); stats.className = 'v3d-stats'; menu.appendChild(stats); menu.addEventListener('keydown', (e) => e.stopPropagation()); document.body.appendChild(menu); sincronizarMenu();

  function atualizarUi() {
    botoesModo.forEach(({ id, b }) => b.classList.toggle('ativo', id === cfg.modo)); btnEnergia.classList.toggle('ativo', !!cfg.energia); btnNiveis.classList.toggle('ativo', !!cfg.niveis); if (btnInsp) btnInsp.classList.toggle('ativo', insp.ativo);
    dica.textContent = (topo ? 'Arrastar move · roda dá zoom no cursor · F enquadra · clique aciona chaves'
      : insp.ativo ? `W A S D anda · Shift corre · ${cfg.gravidade ? 'Espaço pula' : '↑ sobe, ↓ desce'} · Espaço 2× gravidade · clique aciona · roda muda o valor · Ctrl+2 cliques gancho · botão do meio câmera lenta · Esc sai`
        : 'Arrastar gira · Shift+arrastar move · roda aproxima · clique aciona chaves · Ctrl+2 cliques leva até o ponto · F enquadra') + (lento ? ' · CÂMERA LENTA (1/10)' : '');
  }

  // ---- laço ---------------------------------------------------------------------
  let raf = 0; let antes = performance.now(); let conta = 0; let quadros = 0; let fpsT = antes; let ultimaMira = 0;
  let desenhouEm = 0; let custo = 16; let esperandoCusto = false; let mediaMov = 0; let seguidos = 0; let ajustouEm = 0; let parouEm = 0; let antesDeBaixar = null; let naoAdianta = 0;
  function quadro(agora) {
    raf = requestAnimationFrame(quadro); if (cfg.fpsMax && agora - antes < 1000 / cfg.fpsMax - 1) return;
    const passou = agora - antes; const dt = Math.min(0.05, passou / 1000) * (lento ? 0.1 : 1); antes = agora; conta++;
    if (esperandoCusto) { custo += (Math.min(1500, agora - desenhouEm) - custo) * 0.3; esperandoCusto = false; } // quanto o último desenho segurou o navegador
    if (conta % 15 === 0 && cena.assinar(engine) !== cena.assinatura) reconstruir();

    if (gancho.viagem) { fovAgora = gancho.passo(insp, dt); insp.velY = 0; insp.chao = false; mexeu = true; } else if (viagem) {
      viagem.t = Math.min(1, viagem.t + dt / viagem.dur); const u = viagem.t; const k = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; orb.tx = viagem.de.x + (viagem.para.x - viagem.de.x) * k; orb.ty = viagem.de.y + (viagem.para.y - viagem.de.y) * k; orb.tz = viagem.de.z + (viagem.para.z - viagem.de.z) * k; if (u >= 1) viagem = null; mexeu = true;
    } else if (insp.ativo) { passoInspecionar(dt); if (gancho.balancar(insp, dt)) mexeu = true; }
    if (insp.ativo && !gancho.viagem && agora - ultimaMira > 90) { ultimaMira = agora; atualizarMira(); }

    // Câmera andando: menos pixels, se precisar. Parou há um instante: nítido.
    const andando = mexeu; if (andando) { parouEm = agora; usarNitido(false); } else if (!nitido && agora - parouEm > 220) usarNitido(true);
    if (andando || cena.pendente || !cfg.sobDemanda) { aplicarCamera(); if (cena.escolherDetalhe(camera, topo ? top.zoom : 0)) sujo = true; }
    if (cena.atualizar(agora)) sujo = true;
    if (!sujo && !mexeu && cfg.sobDemanda) { seguidos = 0; return; }
    if (!andando && cfg.sobDemanda && agora - desenhouEm < custo * 1.6 - 4) return; // só a simulação mudou: não toma o computador inteiro para si

    if (andando && seguidos > 0 && passou < 400) {
      mediaMov = mediaMov ? mediaMov + (passou - mediaMov) * 0.2 : passou;
      if (agora - ajustouEm > 450 && cfg.resolucaoModo === 'auto') {
        const alvoMs = 1000 / cfg.fpsAlvo; let f = fator;
        if (antesDeBaixar && mediaMov > antesDeBaixar.media * 0.92) { f = antesDeBaixar.fator; naoAdianta = agora + 15000; } // baixou a resolução e não ganhou nada: quem pesa é outra coisa, devolve a nitidez
        else if (mediaMov > alvoMs * 1.2 && agora > naoAdianta) f = Math.max(0.3, fator * Math.max(0.65, Math.sqrt(alvoMs / mediaMov))); else if (mediaMov < alvoMs * 0.7) f = Math.min(1, fator * 1.15);
        f = Math.round(f * 20) / 20; antesDeBaixar = f < fator ? { fator, media: mediaMov } : null; if (f !== fator) { fator = f; nitido = f >= 1; redimensionar(); mediaMov = 0; } ajustouEm = agora;
      }
    }
    seguidos = andando ? seguidos + 1 : 0; sujo = false; mexeu = false; desenhouEm = performance.now(); esperandoCusto = true;
    renderer.render(scene, camera); quadros++;
    if (agora - fpsT >= 500) {
      const fps = Math.round((quadros * 1000) / (agora - fpsT)); quadros = 0; fpsT = agora; window._v3dFps = fps;
      if (menu.classList.contains('aberto')) { const inf = renderer.info.render; stats.textContent = `${fps} quadros/s desenhados · ${canvas.width} × ${canvas.height} pixels\n${inf.calls} chamadas de desenho · ${inf.triangles.toLocaleString('pt-BR')} triângulos\n${cena.nComponentes.toLocaleString('pt-BR')} componentes (${cena.nMoveis.toLocaleString('pt-BR')} animados) · ${cena.nTrilhas.toLocaleString('pt-BR')} trilhas · ${cena.blocos.length} blocos${software ? '\nEste computador desenha o 3D sem placa de vídeo.' : ''}`; }
    }
  }

  reconstruir(); redimensionar(); const camEstado = topo ? top : orb; if (!camEstado.iniciado || camEstado.de !== engine.objects) { enquadrar(); camEstado.iniciado = true; camEstado.de = engine.objects; }
  atualizarUi(); redimensionar(); // o cabeçalho ganhou botões: mede de novo
  raf = requestAnimationFrame(quadro); window._v3dCobrindo = true; // a grade 2D está coberta: o motor para de desenhá-la (a simulação continua) — ver Engine._tick
  if (engine.canvas) engine.canvas.style.visibility = 'hidden'; // e o navegador, de compô-la

  return () => {
    window._v3dCobrindo = false; if (engine.canvas) engine.canvas.style.visibility = ''; setLento(false); cancelAnimationFrame(raf); if (insp.ativo) sairInspecionar(); soltarRele(); if (engine && typeof engine.requestRender === 'function') engine.requestRender();
    canvas.removeEventListener('mousedown', aoBaixar); canvas.removeEventListener('dblclick', aoDuplo); canvas.removeEventListener('contextmenu', semMenu); canvas.removeEventListener('wheel', aoRolar);
    window.removeEventListener('mousemove', aoMover); window.removeEventListener('mouseup', aoSoltar); window.removeEventListener('keydown', aoTecla, true); window.removeEventListener('keyup', aoSoltarTecla, true); window.removeEventListener('resize', redimensionar); document.removeEventListener('pointerlockchange', aoTrava);
    menu.remove(); if (extras) extras.destruir(); gancho.cancelar(); cena.destruir(); realce.geometry.dispose(); realce.material.dispose(); renderer.dispose(); if (typeof renderer.forceContextLoss === 'function') renderer.forceContextLoss();
  };
}
