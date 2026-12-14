// Visor VR de los modelos de fotogrametría (Quest 2 y PC con gafas). Se empaqueta con esbuild en assets/vr/visor.js
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const root = $('#vr-vis');
const estadoEl = $('#vr-estado');

// ---------- escena ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
root.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0e0f11);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 3000);
camera.position.set(0, 1.4, 2.5);
// Rig del jugador: al caminar se mueve el rig, y la cámara (la cabeza) va adentro.
// La altura de los ojos la da el seguimiento del casco con el espacio 'local-floor' (piso = 0 m).
const rig = new THREE.Group();
scene.add(rig);
rig.add(camera);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x333340, 1.1));
const sol = new THREE.DirectionalLight(0xffffff, 1.2); sol.position.set(3, 6, 4); scene.add(sol);

function ajustar() {
  const w = root.clientWidth, h = root.clientHeight;
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + 'px';
  renderer.domElement.style.height = h + 'px';
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(ajustar).observe(root); ajustar();

// Grupo del modelo: en VR se coloca sobre una mesa frente al visor
const mundo = new THREE.Group();
scene.add(mundo);
const suelo = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 1, transparent: true, opacity: 0.7 }));
suelo.rotation.x = -Math.PI / 2; suelo.position.y = -0.001; scene.add(suelo);
// Grilla de piso: en VR da la referencia visual para caminar y ver dónde apoya el modelo
const grilla = new THREE.GridHelper(8, 16, 0x6b7c8f, 0x3a4450);
grilla.material.transparent = true; grilla.material.opacity = 0.45; grilla.position.y = 0.003; scene.add(grilla);

// Estado
const est = { escala: 'mesa', giro: 0, modelo: null, tamano: 1, ajusteY: 0 };
const MESA_Y = 0.9; // altura de la mesa en VR
const MESA_DIST = -1.1; // distancia a la mesa frente al visor
const TAM_MESA = 1.0; // ancho máximo del modelo sobre la mesa (metros)
// Las unidades del GLB son metros: vienen georreferenciadas (ortofotos de 126 m y 7,35 ha)
const UNIDAD_A_METROS = 1;

// ---------- datos ----------
let info = null;
async function cargarInfo() {
  try {
    const d = await (await fetch('../models/models.json')).json();
    info = (d.modelos || []).find((m) => m.id === params.get('m')) || null;
  } catch (e) { info = null; }
  return info;
}

const loader = new GLTFLoader();
const draco = new DRACOLoader();
draco.setDecoderPath('../assets/vendor/draco/');
loader.setDRACOLoader(draco);

function nivel() {
  const q = params.get('q');
  if (info && info.variantes) return info.variantes[q] ? info.variantes[q] : (info.variantes.baja || info.archivo);
  return info ? info.archivo : null;
}

function colocarMundo() {
  if (!est.modelo) return;
  // Medir con el grupo sin escalar ni desplazar, solo con el giro
  mundo.position.set(0, 0, 0); mundo.scale.setScalar(1); mundo.rotation.y = est.giro;
  mundo.updateMatrixWorld(true);
  const caja = new THREE.Box3().setFromObject(est.modelo);
  const c = caja.getCenter(new THREE.Vector3());
  const t = caja.getSize(new THREE.Vector3());
  const lado = Math.max(t.x, t.z) || 1;
  // Escala de mesa: el modelo cabe en TAM_MESA. Escala real: 1 unidad = 1 m.
  const f = est.escala === 'mesa' ? TAM_MESA / lado : UNIDAD_A_METROS;
  mundo.scale.setScalar(f);
  // Centrado en X/Z; la base queda sobre la mesa (o sobre el piso en escala real)
  // Piso del terreno: percentil 1 de las alturas de los vértices. El mínimo absoluto
  // suele ser un faldón o ruido que queda muy por debajo del terreno real.
  const alturas = [];
  est.modelo.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const p = o.geometry.attributes.position;
    const paso = Math.max(1, Math.floor(p.count / 4000));
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i += paso) alturas.push(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).y);
  });
  alturas.sort((a, b) => a - b);
  const piso = alturas.length ? alturas[Math.floor(0.01 * (alturas.length - 1))] : caja.min.y;
  const base = (est.escala === 'mesa' ? MESA_Y : 0) + est.ajusteY;
  mundo.position.set(-c.x * f, base - piso * f, -c.z * f + (est.escala === 'mesa' ? MESA_DIST : -2.5));
  est.ladoM = lado * f;
  // Piso y grilla a la escala del sitio en escala real
  const k = est.escala === 'real' ? Math.max(4, lado * f * 0.8) : 4;
  suelo.scale.setScalar(k / 4); grilla.scale.setScalar(k / 4);
  // Vista de escritorio: encuadrar
  const alto = t.y * f;
  controls.target.set(0, MESA_Y + alto / 2, MESA_DIST);
  if (!renderer.xr.isPresenting) controls.update();
  estadoEl.textContent = `Escala ${est.escala === 'mesa' ? 'de mesa' : 'real'} · giro ${Math.round((est.giro * 180) / Math.PI)}°`;
}

function cargarModelo() {
  const archivo = nivel();
  if (!archivo) { estadoEl.textContent = 'Modelo no encontrado.'; return; }
  estadoEl.textContent = 'Cargando modelo…';
  loader.load('../' + archivo, (g) => {
    est.modelo = g.scene;
    // Los modelos de fotogrametría tienen Z como vertical (medido): Z arriba → Y arriba
    g.scene.rotation.x = -Math.PI / 2;
    const wrap = new THREE.Group(); wrap.add(g.scene); mundo.add(wrap);
    est.modelo = wrap;
    colocarMundo();
    $('#vr-titulo').textContent = info ? info.titulo : 'Modelo';
    estadoEl.textContent = `Listo · escala ${est.escala === 'mesa' ? 'de mesa' : 'real'}`;
    dibujarPanel();
  }, (ev) => {
    if (ev.total) estadoEl.textContent = `Cargando modelo… ${Math.round((ev.loaded / ev.total) * 100)} %`;
  }, (err) => {
    estadoEl.textContent = 'No se pudo cargar el modelo. Reintentá.';
    console.error(err);
  });
}

// ---------- panel VR ----------
let panel = null, pctx = null, ptex = null;
function crearPanel() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  pctx = c.getContext('2d');
  ptex = new THREE.CanvasTexture(c); ptex.colorSpace = THREE.SRGBColorSpace;
  panel = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4), new THREE.MeshBasicMaterial({ map: ptex, transparent: true, depthWrite: false }));
  panel.position.set(0.7, 1.25, -0.9); panel.rotation.y = -0.6; panel.visible = false;
  scene.add(panel);
}
function dibujarPanel() {
  if (!pctx) return;
  const g = pctx;
  g.clearRect(0, 0, 1024, 512);
  g.fillStyle = 'rgba(14,15,17,0.92)'; g.beginPath(); g.roundRect(6, 6, 1012, 500, 36); g.fill();
  g.strokeStyle = 'rgba(227,168,92,0.6)'; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#e3a85c'; g.font = '600 28px sans-serif'; g.textBaseline = 'top';
  g.fillText('MODELO 3D · FOTOGRAMETRÍA', 48, 40);
  g.fillStyle = '#f2f4f7'; g.font = '700 50px sans-serif';
  g.fillText(info ? info.titulo : 'Modelo', 48, 88);
  g.fillStyle = '#c7ccd4'; g.font = '30px sans-serif';
  const lineas = [
    `Escala: ${est.escala === 'mesa' ? 'de mesa' : 'real (1:1)'}  ·  Giro: ${Math.round((est.giro * 180) / Math.PI)}°`,
    'Stick izq.: caminar · Der.: girar y subir/bajar modelo',
    'Agarre der. (mantener y soltar): teletransporte',
    'Gatillo der.: girar modelo · Izq.: escala · Menú: salir',
  ];
  lineas.forEach((t, i) => g.fillText(t, 48, 180 + i * 62));
  ptex.needsUpdate = true;
}

// ---------- VR ----------
let vrActivo = false;
renderer.xr.addEventListener('sessionstart', () => {
  vrActivo = true; panel.visible = true;
  // Para caminar, el modelo arranca en escala real sobre el piso y el jugador parado frente a él
  rig.rotation.set(0, 0, 0); rig.position.y = 0; alturaBase = null;
  est.escala = 'real'; est.giro = 0; est.ajusteY = 0; colocarMundo(); dibujarPanel();
  // Arranca cerca del borde del sitio, mirando hacia el modelo
  rig.position.set(0, 0, Math.max(0, (est.ladoM || 0) / 2 - 0.5));
  scene.background = null; // se ve el entorno real
});
renderer.xr.addEventListener('sessionend', () => {
  vrActivo = false; panel.visible = false;
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); alturaBase = null;
  scene.background = new THREE.Color(0x0e0f11);
  est.escala = 'mesa'; est.ajusteY = 0; colocarMundo();
});

// Controles de los mandos
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i);
  c.userData.mano = null;
  c.addEventListener('connected', (e) => { c.userData.mano = e.data.handedness; });
  // Agarre del mando derecho: mantener para apuntar, soltar para teletransportarse
  c.addEventListener('squeezestart', () => {
    if (!vrActivo || c.userData.mano !== 'right') return;
    TP.ctrl = c;
  });
  c.addEventListener('squeezeend', () => {
    if (TP.ctrl !== c) return;
    if (TP.destino) teletransportar(TP.destino);
    TP.ctrl = null; TP.destino = null;
    TP.linea.visible = false; TP.marca.visible = false;
  });
  c.addEventListener('selectstart', () => {
    if (!vrActivo) return;
    if (c.userData.mano === 'left') est.escala = est.escala === 'mesa' ? 'real' : 'mesa';
    else est.giro += Math.PI / 4;
    colocarMundo(); dibujarPanel();
  });
  rig.add(c); // los mandos siguen al jugador al caminar
}
crearPanel();

// ---------- teletransporte ----------
const TP = { ctrl: null, destino: null, linea: null, marca: null };
{
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3));
  geo.setDrawRange(0, 0);
  TP.linea = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xe3a85c }));
  TP.linea.visible = false; TP.linea.frustumCulled = false; scene.add(TP.linea);
  TP.marca = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.4, 40), new THREE.MeshBasicMaterial({ color: 0xe3a85c, side: THREE.DoubleSide }));
  TP.marca.rotation.x = -Math.PI / 2; TP.marca.visible = false; scene.add(TP.marca);
}
const ojoActual = () => { const c = renderer.xr.getCamera(); return c.cameras && c.cameras[0] ? c.cameras[0] : c; };
// Arco balístico desde el mando hasta el piso (y = 0)
function apuntarTeletransporte() {
  if (!TP.ctrl) return;
  const p = TP.ctrl.getWorldPosition(new THREE.Vector3());
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(TP.ctrl.getWorldQuaternion(new THREE.Quaternion()));
  const v = dir.multiplyScalar(7);
  const pts = []; let destino = null;
  for (let i = 0; i < 60; i++) {
    pts.push(p.clone());
    const h = 0.05;
    const pn = p.clone().addScaledVector(v, h);
    v.y -= 9.8 * h;
    if (pn.y <= 0) {
      const t = p.y / (p.y - pn.y);
      destino = p.clone().lerp(pn, t); destino.y = 0;
      pts.push(destino);
      break;
    }
    p.copy(pn);
  }
  const attr = TP.linea.geometry.attributes.position;
  pts.forEach((q, i) => attr.setXYZ(i, q.x, q.y, q.z));
  TP.linea.geometry.setDrawRange(0, pts.length);
  attr.needsUpdate = true;
  TP.linea.visible = true;
  TP.destino = destino;
  TP.marca.visible = !!destino;
  if (destino) TP.marca.position.set(destino.x, 0.01, destino.z);
}
// Lleva los ojos al punto marcado (la cabeza queda encima del destino)
function teletransportar(d) {
  const h = ojoActual().getWorldPosition(new THREE.Vector3()).sub(rig.position);
  rig.position.x = d.x - h.x;
  rig.position.z = d.z - h.z;
}

// ---------- caminar con el joystick ----------
const VEL_CAMINAR = 1.5; // m/s
const VEL_GIRO = 1.6; // rad/s
const muerta = (v) => (Math.abs(v) < 0.15 ? 0 : v);
let ultimaLectura = 0;
const ALTURA_OJOS = 1.75; // metros sobre el piso (la malla de la grilla)
let alturaBase = null; // altura de tus ojos de pie, medida al entrar en VR
function caminar(dt) {
  const sesion = renderer.xr.getSession();
  if (!sesion) return;
  // Altura de los ojos según el casco, sin contar el desplazamiento del rig
  const cam0 = renderer.xr.getCamera();
  const ojo0 = cam0.cameras && cam0.cameras[0] ? cam0.cameras[0] : cam0;
  const hReal = ojo0.getWorldPosition(new THREE.Vector3()).y - rig.position.y;
  if (alturaBase === null) alturaBase = hReal;
  // Los ojos quedan a 1,75 m; agacharte o saltar la modifica igual, como un personaje
  rig.position.y = ALTURA_OJOS - alturaBase;
  apuntarTeletransporte();
  // Lectura en pantalla: altura de la cabeza respecto del origen del espacio de referencia.
  // Si el origen es el piso, la cabeza marca ~1,6-1,8 m; si es la posición inicial, marca ~0 m.
  const ahora = performance.now();
  if (ahora - ultimaLectura > 500) {
    ultimaLectura = ahora;
    const y = renderer.xr.getCamera().getWorldPosition(new THREE.Vector3()).y;
    estadoEl.textContent = `Ojos a ${y.toFixed(2)} m · ajuste modelo ${est.ajusteY.toFixed(2)} m`;
  }
  let ix = 0, iy = 0, gx = 0, gy = 0;
  for (const src of sesion.inputSources) {
    if (!src.gamepad) continue;
    // Joystick: en xr-standard suele ser axes[2..3]; según el navegador puede ser axes[0..1].
    // Tomo el par con más movimiento.
    const a = src.gamepad.axes;
    const pares = a.length >= 4 ? [[a[2], a[3]], [a[0], a[1]]] : [[a[0], a[1]]];
    const p = pares.reduce((m, q) => (Math.hypot(q[0], q[1]) > Math.hypot(m[0], m[1]) ? q : m));
    const x = muerta(p[0]), y = muerta(p[1]);
    if (src.handedness === 'left') { ix = x; iy = y; }
    else if (src.handedness === 'right') { gx = x; gy = y; }
  }
  // Stick derecho arriba/abajo: sube o baja el modelo en escala real (para ajustarlo al piso)
  if (gy && est.escala === 'real') {
    const previo = est.ajusteY;
    est.ajusteY = Math.max(-1, Math.min(1, est.ajusteY - gy * 0.4 * dt));
    mundo.position.y += est.ajusteY - previo;
  }
  // Giro suave con el stick derecho (horizontal)
  if (gx) rig.rotation.y -= gx * VEL_GIRO * dt;
  // Caminar en el plano del piso hacia donde mira el casco; la altura no cambia
  if (ix || iy) {
    const mirada = new THREE.Vector3();
    // Ojo izquierdo de la cámara XR: su orientación siempre está actualizada con el casco
    const cam = renderer.xr.getCamera();
    const ojo = cam.cameras && cam.cameras[0] ? cam.cameras[0] : cam;
    ojo.getWorldDirection(mirada);
    mirada.y = 0;
    if (mirada.lengthSq() < 1e-6) return;
    mirada.normalize();
    const derecha = new THREE.Vector3(-mirada.z, 0, mirada.x);
    rig.position.addScaledVector(mirada, -iy * VEL_CAMINAR * dt);
    rig.position.addScaledVector(derecha, ix * VEL_CAMINAR * dt);
  }
}

async function soporteVR() {
  if (!navigator.xr) return false;
  try { return await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) { return false; }
}
soporteVR().then((ok) => {
  if (!ok) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'vr-btn'; b.textContent = 'Ver en VR';
  b.addEventListener('click', async () => {
    const s = renderer.xr.getSession();
    if (s) return s.end();
    try {
      const sesion = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
      await renderer.xr.setSession(sesion);
      b.textContent = 'Salir de VR';
      sesion.addEventListener('end', () => { b.textContent = 'Ver en VR'; });
    } catch (e) { estadoEl.textContent = 'No se pudo abrir VR en este navegador.'; console.error(e); }
  });
  root.parentElement.appendChild(b);
});

// ---------- bucle ----------
let ultimo = 0;
renderer.setAnimationLoop((t) => {
  const dt = ultimo ? Math.min((t - ultimo) / 1000, 0.1) : 0;
  ultimo = t;
  if (renderer.xr.isPresenting) caminar(dt);
  else controls.update();
  renderer.render(scene, camera);
});

// ---------- arranque ----------
window.__vr = { THREE, mundo, est, rig, colocarMundo }; // para depurar desde la consola
cargarInfo().then(() => {
  if (!info) { estadoEl.textContent = 'Falta el parámetro ?m=… con el id del modelo.'; return; }
  cargarModelo();
});
