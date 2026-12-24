// Rover 1 desarmándose con el scroll
import * as THREE from 'three';
import { cargarDron, armarDron, luces } from './dron.js';

const GRUPOS = [
  [/15x5/i, (d) => [d.x * 0.55, 0.3, d.z * 0.55], 'helices'],
  [/motor 3508/i, (d) => [d.x * 0.55, 0.13, d.z * 0.55], 'motores'],
  [/hobbywing/i, (d) => [d.x * 0.75, -0.14, d.z * 0.75], null],
  [/capota/i, () => [0, 0.5, 0], null],
  [/beitian|simplertk/i, () => [0, 0.36, 0], 'rtk'],
  [/cuav/i, () => [0, 0.22, 0], 'cuav'],
  [/bateria|gensace/i, () => [0, -0.16, 0.05], 'bateria'],
  [/sony|cam holder/i, () => [0, -0.3, 0], 'camara'],
];
export async function iniciarRover({ seccion, lienzo, rotulos, quieto }) {
  const movil = matchMedia('(max-width: 820px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true, failIfMajorPerformanceCaveat: !window.__prueba });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30); luces(renderer, scene);
  scene.environmentIntensity = 0.9;
  const { grupo, piezas, helices } = armarDron(await cargarDron()); scene.add(grupo);
  const anclas = {};
  piezas.forEach((p) => {
    const g = GRUPOS.find(([r]) => r.test(p.nombre)); if (!g) return;
    p.va = new THREE.Vector3(...g[1](p.base)); if (g[2]) (anclas[g[2]] ||= []).push(p);
  });
  const etq = [...rotulos.querySelectorAll('[data-pieza]')].map((el) => ({ el, p: anclas[el.dataset.pieza]?.reduce((a, b) => (b.base.x + b.base.z > a.base.x + a.base.z ? b : a)), lado: el.dataset.lado })).filter((e) => e.p);
  const svg = rotulos.querySelector('svg');
  etq.forEach((e) => { e.l = svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'polyline')); });
  const suave = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let W, H, S = 0, cuadro = 0, prev = 0, visible = false, T = 0; const v = new THREE.Vector3();
  function dibujar(dt) {
    if (lienzo.clientWidth !== W || lienzo.clientHeight !== H) { W = lienzo.clientWidth; H = lienzo.clientHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(2.6e6 / Math.max(1, W * H)))); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); }
    const r = seccion.getBoundingClientRect(), meta = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
    S = quieto ? meta : S + (meta - S) * (1 - Math.exp(-dt * 7)); T += dt;
    const e = suave(S, 0.12, 0.62), alto = W / H < 0.9;
    piezas.forEach((p) => { if (p.va) p.pivote.position.copy(p.base).addScaledVector(p.va, e); });
    helices.forEach((h) => { h.pivote.rotation.y += h.giro * dt * 30 * (1 - e) ** 2; h.disco.material.opacity = 0.09 * (1 - e); });
    grupo.rotation.y = -0.75 + S * 1.5 + (quieto ? 0 : Math.sin(T * 0.4) * 0.05);
    grupo.position.y = (1 - e) * (quieto ? 0 : Math.sin(T * 1.5) * 0.012) - e * 0.03;
    const d = (alto ? 5.6 : 2.55) + e * (alto ? 2.5 : 1.15), el = 0.42 - e * 0.2;
    camera.position.set(0, Math.sin(el) * d, Math.cos(el) * d); camera.lookAt(0, alto ? -0.22 - e * 0.1 : -0.13 - e * 0.08, 0); renderer.render(scene, camera);
    const o = suave(S, 0.5, 0.68); rotulos.style.opacity = o; grupo.updateMatrixWorld(true);
    etq.forEach((q) => {
      q.p.pivote.getWorldPosition(v).project(camera); const x = (v.x + 1) / 2 * W - rotulos.offsetLeft, y = (1 - v.y) / 2 * H, b = q.el, izq = q.lado === 'izq';
      const bx = izq ? b.offsetLeft + b.offsetWidth + 8 : b.offsetLeft - 8, by = b.offsetTop + 12;
      q.l.setAttribute('points', `${bx},${by} ${bx + (izq ? 18 : -18)},${by} ${x},${y}`);
    });
  }
  const bucle = (t) => { cuadro = 0; if (prev && t - prev < 12) return pedir(); const dt = prev ? Math.min((t - prev) / 1000, 0.06) : 0.016; prev = t; dibujar(dt); if (visible && !quieto && !document.hidden && !window.__pausa) pedir(); else prev = 0; };
  const pedir = () => { if (!cuadro) cuadro = requestAnimationFrame(bucle); };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) pedir(); }).observe(seccion);
  document.addEventListener('visibilitychange', () => visible && pedir());
  if (quieto) { addEventListener('scroll', () => visible && pedir(), { passive: true }); }
  addEventListener('resize', pedir); pedir();
  window.__rover = { ver: () => { quieto = true; dibujar(0.016); } };
}
