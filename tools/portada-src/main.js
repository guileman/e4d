import { iniciarVuelo } from './vuelo.js';
import { iniciarRover } from './rover.js';

const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s) => document.querySelector(s);

// ---------- vuelo ----------
const sec = $('#vuelo'), num = $('#vol-num');
let puesto = '';
const pasos = [...document.querySelectorAll('.paso > .wrap')];
const sin3d = () => document.documentElement.classList.add('sin-3d');
iniciarVuelo({
  seccion: sec, lienzo: $('#vuelo-lienzo'), quieto,
  alPaso: (s, vol) => {
    // cada texto se apaga antes de cruzarse con el encabezado o con el siguiente
    pasos.forEach((el, i) => { const d = Math.abs(s - i), o = i === 0 ? 1 - (d - 0.12) / 0.2 : 1 - (d - 0.2) / 0.2; el.style.opacity = Math.max(0, Math.min(1, o)).toFixed(3); el.style.visibility = o <= 0 ? 'hidden' : ''; });
    sec.style.setProperty('--velo', Math.min(1, 0.2 + s * 1.6).toFixed(2)); const t = String(Math.round(936 * vol)); if (s > 3.5 && t !== puesto) num.textContent = puesto = t; },
}).then(() => sec.classList.add('lista')).catch((e) => { console.warn('Portada sin 3D:', e); sin3d(); });

// ---------- Rover 1: se carga al acercarse ----------
const rov = $('#rover');
const io = new IntersectionObserver(([e]) => {
  if (!e.isIntersecting) return; io.disconnect();
  iniciarRover({ seccion: rov, lienzo: $('#rover-lienzo'), rotulos: $('#rover-rotulos'), quieto }).catch((x) => { console.warn(x); rov.classList.add('sin-3d'); });
}, { rootMargin: '120% 0px' });
io.observe(rov);

// En celular el botón flotante de WhatsApp taparía los textos de las escenas
const escenas = new Set();
const ioE = new IntersectionObserver((l) => { l.forEach((e) => escenas[e.isIntersecting ? 'add' : 'delete'](e.target)); document.body.classList.toggle('en-escena', escenas.size > 0); }, { rootMargin: '0px 0px -60% 0px' });
ioE.observe(sec); ioE.observe(rov);

// ---------- las fotos se descubren como un barrido del relevamiento ----------
if (!quieto) {
  const ver = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('visto'); ver.unobserve(e.target); } }), { threshold: 0.25 });
  const marcar = () => document.querySelectorAll('.portada .thumb, .portada .eq-ph').forEach((el) => {
    if (el.classList.contains('barrido')) return; el.classList.add('barrido'); ver.observe(el);
  });
  marcar(); new MutationObserver(marcar).observe($('main'), { childList: true, subtree: true });
}
