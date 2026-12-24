import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

function acabado(n) {
  if (/capota/i.test(n)) return { color: 0xf4f4f4, metalness: 0, roughness: 0.35 };
  if (/motor 3508/i.test(n)) return { color: 0xc9ced4, metalness: 0.85, roughness: 0.28 };
  if (/sony/i.test(n)) return { color: 0x0c0c0c, metalness: 0, roughness: 0.9 };
  return { color: 0x25282c, metalness: 0.25, roughness: 0.42 };
}
// Conjuntos que se separan en el despiece; el resto es el chasis
const CONJUNTOS = [/15x5/i, /motor 3508/i, /hobbywing/i, /capota/i, /beitian|simplertk/i, /cuav/i, /bateria|gensace/i, /sony|cam holder/i];
let carga;
export const cargarDron = () => (carga ||= new GLTFLoader().loadAsync('assets/tecnologia/tarot650.glb?v=44').then((g) => g.scene));

export function luces(renderer, scene) {
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const sol = new THREE.DirectionalLight(0xffe2bd, 2.6); sol.position.set(4, 6, 3); scene.add(sol);
  const contra = new THREE.DirectionalLight(0x9fc0ff, 1.6); contra.position.set(-5, 3, -6); scene.add(contra);
}

// Copia del dron centrada en el origen, con diámetro 1 y las hélices sobre su propio eje
export function armarDron(fuente) {
  const mats = new Map();
  const m = fuente.clone(true);
  m.updateMatrixWorld(true);
  const caja = new THREE.Box3().setFromObject(m);
  const c = caja.getCenter(new THREE.Vector3()), t = caja.getSize(new THREE.Vector3());
  const grupo = new THREE.Group(), esc = 1 / Math.max(t.x, t.z);
  const mallas = [];
  m.traverse((o) => { if (o.isMesh) mallas.push(o); });
  // Une las 185 piezas del CAD por conjunto y material: pocas llamadas de dibujo por cuadro
  const helices = [], piezas = [], lotes = new Map();
  for (const o of mallas) {
    let n = o, nombre = '';
    while (n && n !== m) { nombre = `${n.name} ${nombre}`; n = n.parent; }
    nombre = nombre.replace(/_/g, ' ');
    const a = acabado(nombre), conjunto = CONJUNTOS.find((r) => r.test(nombre));
    const brazo = (/brazo (\d)/i.exec(nombre) || [])[1] || '';
    const zona = !conjunto ? 'fijo' : /15x5|hobbywing/i.test(nombre) ? nombre : `${conjunto}${brazo}`;
    const k = zona + JSON.stringify(a);
    if (!lotes.has(k)) lotes.set(k, { a, zona, nombre: conjunto ? nombre : 'fijo', geos: [] });
    const g = new THREE.BufferGeometry(), pos = o.geometry.attributes.position, q = new Float32Array(pos.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).toArray(q, i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(q, 3));
    g.setIndex(o.geometry.index ? Array.from(o.geometry.index.array) : Array.from({ length: pos.count }, (_, i) => i));
    lotes.get(k).geos.push(g);
  }
  // El centro es el del conjunto entero, no el de cada material
  const centros = new Map();
  for (const l of lotes.values()) {
    l.geo = l.geos.length > 1 ? mergeGeometries(l.geos) : l.geos[0]; l.geo.computeBoundingBox();
    if (!centros.has(l.zona)) centros.set(l.zona, new THREE.Box3()); centros.get(l.zona).union(l.geo.boundingBox);
  }
  for (const l of lotes.values()) {
    const b = centros.get(l.zona).getCenter(new THREE.Vector3()), k = JSON.stringify(l.a);
    if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ ...l.a, side: THREE.DoubleSide, flatShading: true }));
    const pivote = new THREE.Group();
    pivote.add(new THREE.Mesh(l.geo.translate(-b.x, -b.y, -b.z), mats.get(k)));
    pivote.position.copy(b).sub(c).multiplyScalar(esc); pivote.scale.setScalar(esc);
    grupo.add(pivote);
    const p = { nombre: l.nombre, pivote, base: pivote.position.clone() };
    piezas.push(p); if (/15x5/i.test(l.nombre)) helices.push(p);
  }
  helices.forEach((h, i) => {
    h.giro = i % 2 ? 1 : -1;
    const disco = new THREE.Mesh(new THREE.CircleGeometry(0.19 / esc, 40), new THREE.MeshBasicMaterial({ color: 0xcfd6de, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false }));
    disco.rotation.x = -Math.PI / 2; h.pivote.add(disco); h.disco = disco;
  });
  return { grupo, piezas, helices };
}
