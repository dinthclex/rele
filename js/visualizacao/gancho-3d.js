/**
 * gancho-3d.js — v0.195
 *
 * GANCHO do Inspecionar (Ctrl + dois cliques), trazido do "Ver em 3D" do
 * catalogacao-itens (js/gancho.js), com as mesmas fases:
 *   1. DISPARO: o gancho de três garras sai da mão do personagem puxando um cabo
 *      neon (núcleo + halo) até o ponto mirado; no impacto as garras se fecham,
 *      um anel de choque se abre e saltam faíscas.
 *   2. TRAÇÃO: o personagem é puxado pelo cabo (aceleração suave, 0,5 a 1,5 s
 *      conforme a distância), o olhar acompanha o ponto, o campo de visão abre
 *      com a velocidade e, na chegada, há um tranco de frenagem.
 * Superfície deitada: os pés pousam nela. Parede: para a 0,6 m dela, no piso mais
 * alto (ou na mesma altura, com a gravidade desligada).
 * O tempo é o do laço do 3D: com a câmera lenta, o gancho também fica lento.
 */
const GANCHO_METRO = 27; // unidades da grade por metro (o olho do personagem fica a 45 = 1,65 m)

class Gancho3D {
  constructor(T, scene) { this.T = T; this.scene = scene; this.viagem = null; }

  /** alvo: resultado de Cena3D.raio. corpo: { x, y, z, yaw, pitch }. destino: onde os pés pousam. */
  disparar(alvo, corpo, olho, destino, fov) {
    if (this.viagem) return false;
    const T = this.T; const m = GANCHO_METRO; const dist = Math.hypot(destino.x - corpo.x, destino.y - corpo.y, destino.z - corpo.z) / m; if (dist < 0.8) return false;
    const p = new T.Vector3(alvo.x, alvo.y, alvo.z); const n = new T.Vector3(alvo.nx, alvo.ny, alvo.nz);
    this.viagem = { alvo: p, n, de: { ...corpo }, para: destino, dist, olho, fov, fase: 1, t: 0, d1: 0.16 + 0.3 * Math.min(1, alvo.dist / m / 1500), d2: 0.5 + Math.min(1, dist / 600), vis: this._visuais(p, n), ti: 0 };
    return true;
  }

  _visuais(p, n) {
    const T = this.T; const m = GANCHO_METRO; const NEON = 0x39ff14; const g = new T.Group(); g.renderOrder = 70;
    const malha = (geo, mat, pai) => { const x = new T.Mesh(geo, mat); x.frustumCulled = false; x.raycast = () => {}; (pai || g).add(x); return x; };
    const nucleo = malha(new T.CylinderGeometry(0.012 * m, 0.012 * m, 1, 6, 1, true).translate(0, 0.5, 0), new T.MeshBasicMaterial({ color: NEON }));
    const halo = malha(new T.CylinderGeometry(0.034 * m, 0.034 * m, 1, 8, 1, true).translate(0, 0.5, 0), new T.MeshBasicMaterial({ color: NEON, transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthWrite: false }));
    const aco = new T.MeshBasicMaterial({ color: 0x9ca3af }); const ponta = new T.MeshBasicMaterial({ color: 0xb6ff9e }); const gancho = new T.Group(); g.add(gancho);
    malha(new T.CylinderGeometry(0.03 * m, 0.03 * m, 0.34 * m, 8), aco, gancho).position.y = -0.17 * m; malha(new T.SphereGeometry(0.05 * m, 10, 8), ponta, gancho);
    const garras = [0, 1, 2].map((i) => {
      const pivo = new T.Group(); pivo.rotation.y = (i / 3) * Math.PI * 2; gancho.add(pivo);
      const arco = malha(new T.TorusGeometry(0.12 * m, 0.018 * m, 6, 10, Math.PI * 0.75), aco, pivo); arco.position.set(0.12 * m, -0.3 * m, 0); malha(new T.ConeGeometry(0.025 * m, 0.07 * m, 6), ponta, pivo).position.set(0.2 * m, -0.16 * m, 0); return arco;
    });
    const anel = malha(new T.RingGeometry(0.15 * m, 0.24 * m, 32), new T.MeshBasicMaterial({ color: NEON, transparent: true, opacity: 0, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }));
    anel.position.copy(p).addScaledVector(n, 0.05 * m); anel.lookAt(p.clone().addScaledVector(n, 10)); anel.visible = false;
    const N = 40; const vel = Array.from({ length: N }, () => new T.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 4).addScaledVector(n, 1.5));
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3)); const faiscas = new T.Points(fg, new T.PointsMaterial({ color: 0xd9ff8a, size: 0.09 * m, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false })); faiscas.frustumCulled = false; faiscas.visible = false; faiscas.raycast = () => {}; g.add(faiscas);
    this.scene.add(g); return { g, nucleo, halo, gancho, garras, anel, faiscas, vel };
  }

  /** Mão direita do personagem: de onde sai o cabo. */
  _mao(c, olho) { const m = GANCHO_METRO; return new this.T.Vector3(c.x + Math.sin(c.yaw) * 0.9 * m + Math.cos(c.yaw) * 0.3 * m, c.y + olho - 0.38 * m, c.z - Math.cos(c.yaw) * 0.9 * m + Math.sin(c.yaw) * 0.3 * m); }

  _cabo(v, A, B) {
    const T = this.T; const d = new T.Vector3().subVectors(B, A); const L = Math.max(0.01, d.length()); const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.divideScalar(L));
    for (const m of [v.vis.nucleo, v.vis.halo]) { m.position.copy(A); m.quaternion.copy(q); m.scale.set(1, L, 1); }
    return q;
  }

  /** Avança a viagem e escreve em "corpo" a posição e o olhar. Devolve o campo de visão a usar. */
  passo(corpo, dt) {
    const v = this.viagem; const { vis } = v; const m = GANCHO_METRO; v.t += dt;
    if (v.fase === 1) {
      const u = Math.min(1, v.t / v.d1); const A = this._mao(corpo, v.olho); const P = A.clone().lerp(v.alvo, u); const q = this._cabo(v, A, P);
      vis.gancho.position.copy(P); vis.gancho.quaternion.copy(q); vis.gancho.rotateX(Math.PI); vis.garras.forEach((g) => { g.rotation.z = Math.PI * 0.62 + 0.5 * (1 - u); });
      if (u >= 1) { v.fase = 2; v.t = 0; vis.anel.visible = true; vis.faiscas.visible = true; }
      return v.fov;
    }
    const u = Math.min(1, v.t / v.d2); const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    corpo.x = v.de.x + (v.para.x - v.de.x) * e; corpo.y = v.de.y + (v.para.y - v.de.y) * e; corpo.z = v.de.z + (v.para.z - v.de.z) * e;
    const dx = v.alvo.x - corpo.x; const dz = v.alvo.z - corpo.z; const dy = v.para.y - corpo.y; const dh = Math.hypot(dx, dz); const k = Math.min(1, u * 3);
    // Olha para a altura dos olhos de quem já chegou lá.
    if (dh > 0.8 * m) { const yaw = Math.atan2(dx, -dz); const pitch = Math.max(-1.2, Math.min(1.2, Math.atan2(dy, dh))); corpo.yaw = v.de.yaw + ((((yaw - v.de.yaw + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * k; corpo.pitch = v.de.pitch + (pitch - v.de.pitch) * k; v.pitchFim = corpo.pitch; }
    this._cabo(v, this._mao(corpo, v.olho), v.alvo);
    v.ti += dt; const t = v.ti;
    if (t < 0.6) {
      const s = 1 + t * 9; vis.anel.scale.set(s, s, s); vis.anel.material.opacity = 0.9 * (1 - t / 0.6); const pa = vis.faiscas.geometry.attributes.position; vis.vel.forEach((w, i) => pa.setXYZ(i, v.alvo.x + w.x * t * m, v.alvo.y + (w.y * t - 4.9 * t * t) * m, v.alvo.z + w.z * t * m)); pa.needsUpdate = true; vis.faiscas.material.opacity = 1 - t / 0.6;
      const q = Math.min(1, t * 4) - 1; const fecha = 1 + 2.70158 * q * q * q + 1.70158 * q * q; vis.garras.forEach((g) => { g.rotation.z = Math.PI * 0.62 - 0.35 * fecha; });
    } else { vis.anel.visible = false; vis.faiscas.visible = false; }
    if (u >= 1) { this._soltar(); corpo.pitch = Math.max(-0.3, Math.min(0.3, (v.pitchFim || 0) * 0.2)); this.tranco = { t: 0, base: corpo.pitch }; return v.fov; }
    return v.fov + Math.sin(Math.PI * u) * Math.max(0.3, Math.min(1, v.dist / 40)) * 14;
  }

  /** Tranco da chegada: o olhar oscila por um quarto de segundo. Devolve true enquanto dura. */
  balancar(corpo, dt) {
    const b = this.tranco; if (!b) return false; b.t += dt; if (b.t >= 0.25 || this.viagem) { this.tranco = null; return false; }
    corpo.pitch = b.base + Math.sin((b.t / 0.25) * Math.PI * 3) * 0.035 * (1 - b.t / 0.25); return true;
  }

  _soltar() { const v = this.viagem; if (!v) return; this.scene.remove(v.vis.g); v.vis.g.traverse((x) => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); }); this.viagem = null; }

  cancelar() { this._soltar(); this.tranco = null; }
}
