// Portada: el dron releva el predio real y los puntos pasan a ser modelo y medición.
import * as THREE from 'three';
import { META } from './datos.js';
import { cargarDron, armarDron, luces } from './dron.js';

const LADO = 10, FRANJAS = 8, VUELO = 2.15;
const limitar = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const tramo = (x, a, b) => { const t = limitar((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const COMUN = /* glsl */`
  uniform sampler2D altA, altB, fotoA, fotoB;
  uniform float hA, hB, mA, mB, morph, escaneo, todo, surf, tiempo, vol;
  // Momento (0-1) en que el dron pasa por encima de cada lugar, volando en franjas
  float cuando(vec2 u){ float f=min(floor(u.y*${FRANJAS}.),${FRANJAS - 1}.); float x=mod(f,2.)<.5?u.x:1.-u.x; return (f+x)/${FRANJAS}.; }
  float azar(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float frente(vec2 u){ return distance(u,vec2(.47,.42)); }
`;

const PUNTOS_V = /* glsl */`
  ${COMUN}
  uniform float px, celda; varying vec3 vC; varying float vA;
  void main(){
    vec2 u=position.xy; vec4 a=texture2D(altA,u), b=texture2D(altB,u);
    float r=azar(u), t=smoothstep(r*.45,r*.45+.55,morph);
    float llego=clamp((escaneo-cuando(u))*46.,0.,1.); llego=max(llego,clamp((todo*1.12-frente(u))*7.,0.,1.));
    float sube=1.-pow(1.-llego,3.); sube+=sin(llego*3.1416)*.22;
    float ya=(a.r-mA)*hA*sube, yb=(b.r-mB)*hB;
    vec3 p=vec3((u.x-.5)*${LADO}.,mix(ya,yb,t),(u.y-.5)*${LADO}.);
    float arco=sin(t*3.1416); p.y+=arco*(.3+r*1.5);
    p.xz+=arco*vec2(sin(r*40.+p.z),cos(r*31.+p.x))*.55;
    float m=mix(step(.25,a.g),step(.25,b.g),step(.5,t));
    vec3 ca=texture2D(fotoA,u).rgb;
    ca=mix(vec3(.27,.31,.36)+a.r*.15,ca*1.12,llego);
    ca=mix(ca,vec3(1.,.72,.38),sin(llego*3.1416)*.9);
    vC=mix(ca,texture2D(fotoB,u).rgb*1.1,t);
    vC=mix(vC,vec3(.95,.68,.38),arco*.2);
    float tapado=step(frente(u),surf-.02);
    vA=m*(1.-tapado);
    vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
    if(vA<.5||(llego<.02&&r>.42)) gl_Position=vec4(2.,2.,2.,0.);
    gl_PointSize=clamp(celda*mix(.62,.98,llego)*px/-mv.z,1.,9.);
  }`;
const PUNTOS_F = `varying vec3 vC; void main(){ vec2 q=gl_PointCoord-.5; if(dot(q,q)>.25) discard; gl_FragColor=vec4(vC,1.); }`;

const SUP_V = /* glsl */`
  ${COMUN}
  uniform float cual; varying vec2 vU; varying vec3 vP; varying float vH;
  void main(){ vU=position.xy; vec4 a=texture2D(altA,vU), b=texture2D(altB,vU);
    float y=mix((a.r-mA)*hA,(b.r-mB)*hB,cual); vH=mix(a.r,b.r*10.72,cual);
    vP=vec3((vU.x-.5)*${LADO}.,y,(vU.y-.5)*${LADO}.); gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.); }`;
const SUP_F = /* glsl */`
  ${COMUN}
  uniform float cual; varying vec2 vU; varying vec3 vP; varying float vH;
  void main(){
    float d=frente(vU), m=mix(texture2D(altA,vU).g,texture2D(altB,vU).g,cual);
    if(m<.25||d>surf) discard;
    vec3 c=mix(texture2D(fotoA,vU).rgb,texture2D(fotoB,vU).rgb,cual)*1.08;
    vec3 n=normalize(cross(dFdx(vP),dFdy(vP))); if(n.y<0.) n=-n;
    c*=.78+.34*max(dot(n,normalize(vec3(.5,.8,.35))),0.);
    c*=mix(.34,1.,smoothstep(.12,.5,n.y));
    float borde=smoothstep(surf-.13,surf,d);
    vec2 g=abs(fract(vU*96.)-.5)/fwidth(vU*96.); float malla=1.-min(min(g.x,g.y),1.);
    c=mix(c,vec3(.09,.1,.11),borde*.75); c+=vec3(1.,.66,.3)*(malla*borde*.9+smoothstep(surf-.012,surf,d)*.6);
    if(cual>.5&&m>.75){
      float nivel=vH-vol*7.;
      float dentro=smoothstep(.02,-.02,nivel)*step(.001,vol);
      float cota=abs(fract(vH*2.)-.5)/fwidth(vH*2.); cota=1.-min(cota,1.);
      c=mix(c,vec3(.97,.62,.26)*(.45+dot(c,vec3(.4))),dentro*.62); c+=vec3(1.,.8,.5)*cota*dentro*.55;
    }
    gl_FragColor=vec4(c,1.);
  }`;

// Cámara en cada paso: acimut, elevación, distancia, centro y corrimiento de cuadro (fracción de pantalla)
const TOMAS = [
  { az: 0.62, el: 0.47, d: 11.2, x: 0.3, z: 0.1, y: 0.4 },
  { az: 1.0, el: 0.36, d: 13.4, x: 0, z: 0, y: 1.1 },
  { az: 1.5, el: 0.42, d: 8.2, x: 0.1, z: -1.0, y: 0.1 },
  { az: 2.3, el: 0.78, d: 9.6, x: -0.2, z: -0.7, y: 0 },
  { az: 2.75, el: 0.62, d: 8.4, x: -0.4, z: 0.6, y: 0.1 },
];

async function alturas(url) {
  const im = new Image(); im.src = url; await im.decode();
  const c = document.createElement('canvas'), n = im.width; c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, n, n).data, f = new Float32Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { f[i * 4] = ((d[i * 4] << 4) | (d[i * 4 + 1] >> 4)) / 4095; f[i * 4 + 1] = d[i * 4 + 2] / 255; }
  const t = new THREE.DataTexture(f, n, n, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  t.leer = (u, v) => f[(Math.floor(limitar(v, 0, 0.999) * n) * n + Math.floor(limitar(u, 0, 0.999) * n)) * 4];
  t.hay = (u, v) => f[(Math.floor(limitar(v, 0, 0.999) * n) * n + Math.floor(limitar(u, 0, 0.999) * n)) * 4 + 1] > 0.25;
  return t;
}
const foto = async (url) => {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t;
};

export async function iniciarVuelo({ seccion, lienzo, quieto, alPaso }) {
  const movil = matchMedia('(max-width: 820px)').matches || matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: !movil, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !window.__prueba });
  renderer.setClearColor(0x0e0f11, 1);
  const suf = movil ? '-m' : '';
  const [altA, fotoA] = await Promise.all([alturas('assets/portada/alt-a.png'), foto(`assets/portada/foto-a${suf}.webp`)]);
  const u = {
    altA: { value: altA }, fotoA: { value: fotoA }, altB: { value: altA }, fotoB: { value: fotoA },
    hA: { value: META.a.dh / META.a.L * LADO }, hB: { value: META.b.dh / META.b.L * LADO }, mA: { value: META.a.medio }, mB: { value: META.b.medio },
    morph: { value: 0 }, escaneo: { value: 0.3 }, todo: { value: 0 }, surf: { value: 0 }, tiempo: { value: 0 }, vol: { value: 0 }, cual: { value: 0 },
    px: { value: 1 }, celda: { value: 0 },
  };
  const scene = new THREE.Scene(); luces(renderer, scene);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);

  // Nube de puntos
  const n = movil ? 300 : 512; u.celda.value = LADO / n * 1.25;
  const pos = new Float32Array(n * n * 3);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 3) { pos[k] = (i + 0.5) / n; pos[k + 1] = (j + 0.5) / n; }
  const gp = new THREE.BufferGeometry(); gp.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const nube = new THREE.Points(gp, new THREE.ShaderMaterial({ uniforms: u, vertexShader: PUNTOS_V, fragmentShader: PUNTOS_F }));
  nube.frustumCulled = false; scene.add(nube);

  // Superficie
  const s = movil ? 256 : 400, gs = new THREE.BufferGeometry(), sp = new Float32Array((s + 1) * (s + 1) * 3), ix = new Uint32Array(s * s * 6);
  for (let j = 0, k = 0; j <= s; j++) for (let i = 0; i <= s; i++, k += 3) { sp[k] = (i + 0.5) / (s + 1); sp[k + 1] = (j + 0.5) / (s + 1); }
  for (let j = 0, k = 0; j < s; j++) for (let i = 0; i < s; i++) { const a = j * (s + 1) + i, b = a + s + 1; ix[k++] = a; ix[k++] = b; ix[k++] = a + 1; ix[k++] = a + 1; ix[k++] = b; ix[k++] = b + 1; }
  gs.setAttribute('position', new THREE.BufferAttribute(sp, 3)); gs.setIndex(new THREE.BufferAttribute(ix, 1));
  const sup = new THREE.Mesh(gs, new THREE.ShaderMaterial({ uniforms: u, vertexShader: SUP_V, fragmentShader: SUP_F, side: THREE.DoubleSide }));
  sup.frustumCulled = false; scene.add(sup);

  // Fotos en el aire: cada una muestra el pedazo de terreno que tiene debajo
  const F = [], cols = 9;
  for (let f = 0; f < FRANJAS; f++) for (let c = 0; c < cols; c++) {
    const U = ((f % 2 ? cols - 1 - c : c) + 0.5) / cols, V = (f + 0.5) / FRANJAS;
    if (altA.hay(U, V)) F.push([U, V]);
  }
  const uf = { fotoA: { value: fotoA }, avance: { value: 0 }, sale: { value: 0 } };
  const gf = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 0.75));
  gf.instanceCount = F.length;
  gf.setAttribute('dato', new THREE.InstancedBufferAttribute(new Float32Array(F.flatMap(([a, b], i) => [a, b, i / F.length])), 3));
  const fotos = new THREE.Mesh(gf, new THREE.ShaderMaterial({
    uniforms: uf, side: THREE.DoubleSide, transparent: true,
    vertexShader: `attribute vec3 dato; uniform float avance,sale; varying vec2 vU,vQ; varying float vA;
      void main(){ float t=clamp((avance*1.15-dato.z)*8.,0.,1.); t=1.-pow(1.-t,3.); vQ=uv;
        vU=dato.xy+vec2(position.x,-position.y)*vec2(.16,.16); vA=t*(1.-sale);
        float e=.74*t; vec3 p=vec3((dato.x-.5)*${LADO}.+position.x*e, ${VUELO}+(1.-t)*.5-sale*(1.2+dato.z), (dato.y-.5)*${LADO}.-position.y*e);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `uniform sampler2D fotoA; varying vec2 vU,vQ; varying float vA; void main(){ if(vA<.01) discard; vec2 b=min(vQ,1.-vQ)*vec2(1.,.75); float m=1.-step(.022,min(b.x,b.y)); gl_FragColor=vec4(mix(texture2D(fotoA,vU).rgb*1.12,vec3(.95),m),vA); }`,
  }));
  fotos.frustumCulled = false; scene.add(fotos);

  // Rayos: varias fotos ven el mismo punto de control
  const rayos = new THREE.Group(); scene.add(rayos);
  const matRayo = new THREE.LineBasicMaterial({ color: 0xffb765, transparent: true, opacity: 0, depthWrite: false });
  const enA = (U, V, y = 0) => new THREE.Vector3((U - 0.5) * LADO, (altA.leer(U, V) - META.a.medio) * u.hA.value + y, (V - 0.5) * LADO);
  const lineas = [];
  for (const id of ['GCP10', 'GCP2', 'GCP14']) {
    const [, U, V] = META.gcp.find((g) => g[0] === id), p = enA(U, V);
    [...F].sort((a, b) => Math.hypot(a[0] - U, a[1] - V) - Math.hypot(b[0] - U, b[1] - V)).slice(0, 5)
      .forEach(([a, b]) => lineas.push(p, new THREE.Vector3((a - 0.5) * LADO, VUELO, (b - 0.5) * LADO)));
  }
  rayos.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lineas), matRayo));
  // Los 8 puntos de control medidos en el predio
  const matGcp = new THREE.MeshBasicMaterial({ color: 0xffb765, transparent: true, opacity: 0 });
  META.gcp.forEach(([, U, V]) => {
    const p = enA(U, V, 0.03), a = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.1, 28), matGcp);
    a.rotation.x = -Math.PI / 2; a.position.copy(p); a.renderOrder = 2; rayos.add(a);
    const palo = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42), matGcp); palo.position.copy(p).add(new THREE.Vector3(0, 0.21, 0)); rayos.add(palo);
  });

  // Cortina sobre el contorno del volumen
  const uc = { alto: { value: 0 } };
  const cortina = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: uc, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float arriba; uniform float alto; varying float a; void main(){ a=arriba; gl_Position=projectionMatrix*modelViewMatrix*vec4(position+vec3(0.,arriba*alto*.5,0.),1.); }',
    fragmentShader: 'uniform float alto; varying float a; void main(){ gl_FragColor=vec4(vec3(1.,.66,.3)*(pow(1.-a,2.)*.42+step(.985,a)*.45)*alto,1.); }',
  }));
  cortina.frustumCulled = false; scene.add(cortina);

  // Dron y haz de la cámara
  const nave = new THREE.Group(); scene.add(nave);
  let dron = null;
  const haz = new THREE.Mesh(new THREE.ConeGeometry(0.88, VUELO, 4, 1, true).rotateY(Math.PI / 4).translate(0, -VUELO / 2, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { f: { value: 1 } },
    vertexShader: 'varying float h; void main(){ h=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float f; varying float h; void main(){ gl_FragColor=vec4(vec3(1.,.68,.34)*(.05+pow(h,3.)*.3)*f,1.); }',
  }));
  scene.add(haz);
  cargarDron().then((g) => { dron = armarDron(g); dron.grupo.scale.setScalar(movil ? 1.75 : 1.5); nave.add(dron.grupo); pedir(); }).catch(() => {});

  // Segundo terreno, después de lo primero que se ve
  let hayB = false;
  const cargarB = async () => {
    const [a, f] = await Promise.all([alturas('assets/portada/alt-b.png'), foto(`assets/portada/foto-b${suf}.webp`)]);
    const v = [], ar = [], id = [], P = META.pol, y = (p) => (a.leer(p[0], p[1]) - META.b.medio) * u.hB.value;
    const denso = P.flatMap((p, i) => { const q = P[(i + 1) % P.length]; return Array.from({ length: 6 }, (_, k) => [p[0] + (q[0] - p[0]) * k / 6, p[1] + (q[1] - p[1]) * k / 6]); });
    denso.forEach((p, i) => { for (const t of [0, 1]) { v.push((p[0] - 0.5) * LADO, y(p), (p[1] - 0.5) * LADO); ar.push(t); } const k = i * 2, m = ((i + 1) % denso.length) * 2; id.push(k, m, k + 1, k + 1, m, m + 1); });
    cortina.geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); cortina.geometry.setAttribute('arriba', new THREE.Float32BufferAttribute(ar, 1)); cortina.geometry.setIndex(id);
    u.altB.value = a; u.fotoB.value = f; hayB = true; pedir();
  };
  setTimeout(() => cargarB().catch(() => {}), quieto ? 0 : 1200);

  let W = 0, H = 0, calidad = 1, lentos = 0, muestras = 0;
  const medir = () => {
    const w = lienzo.clientWidth, h = lienzo.clientHeight; if (w === W && (h === H || (movil && Math.abs(h - H) < 90))) return; // sin cambios
    if (!w || !h) return;
    W = w; H = h; renderer.setPixelRatio(Math.min(devicePixelRatio, movil ? 1.6 : 1.5, Math.sqrt(2.6e6 / (W * H))) * calidad); renderer.setSize(W, H, false);
    camera.aspect = W / H; u.px.value = H * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  };
  const raton = { x: 0, y: 0, sx: 0, sy: 0 };
  if (!movil && !quieto) addEventListener('pointermove', (e) => { raton.x = e.clientX / innerWidth - 0.5; raton.y = e.clientY / innerHeight - 0.5; }, { passive: true });

  const paso = () => { const r = seccion.getBoundingClientRect(); return limitar(-r.top / Math.max(1, r.height - innerHeight)) * (TOMAS.length - 1); };
  let S = paso(), ruta = quieto ? 0.565 : 0.3, prev = 0, visible = true, cuadro = 0, entrada = quieto ? 1 : 0;
  const aire = new THREE.Vector3(); let rumbo = 0, primera = true;

  function dibujar(dt) {
    const meta = paso(); S = quieto || Math.abs(meta - S) > 2.5 ? meta : S + (meta - S) * (1 - Math.exp(-dt * 6));
    u.tiempo.value += dt; entrada = Math.min(1, entrada + dt / 2.4);
    if (!quieto && S < 1.2) { ruta += dt / 44; if (ruta > 1.12) ruta = 0; }
    u.escaneo.value = ruta * tramo(entrada, 0, 1);
    u.todo.value = limitar((S - 0.15) / 0.75);

    // Superficie A crece, se retira, los puntos viajan y crece la B
    const m = hayB ? tramo(S, 3.22, 3.68) : 0;
    u.morph.value = m; u.cual.value = m > 0.5 ? 1 : 0;
    u.surf.value = m > 0.5 ? tramo(S, 3.62, 3.86) * 0.86 : tramo(S, 2.2, 2.85) * 0.86 * (1 - tramo(S, 3.06, 3.25));
    sup.visible = u.surf.value > 0.001; nube.visible = u.surf.value < 0.85;
    u.vol.value = hayB ? tramo(S, 3.82, 4) : 0; uc.alto.value = u.vol.value; cortina.visible = u.vol.value > 0;

    uf.avance.value = tramo(S, 0.35, 0.95); uf.sale.value = tramo(S, 1.55, 1.95); fotos.visible = uf.avance.value > 0 && uf.sale.value < 1;
    matGcp.opacity = tramo(S, 0.6, 0.95) * (1 - tramo(S, 2.3, 2.6)); matRayo.opacity = tramo(S, 0.95, 1.25) * (1 - tramo(S, 1.7, 2)) * 0.75;
    rayos.visible = matGcp.opacity > 0 || matRayo.opacity > 0;

    // Dron: recorre las franjas; al bajar se va hacia arriba
    const r = limitar(ruta, 0, 0.9999), f = Math.floor(r * FRANJAS), q = r * FRANJAS - f, par = f % 2 === 0;
    const gira = tramo(q, 0.93, 1), xx = par ? q : 1 - q, destino = new THREE.Vector3((xx - 0.5) * LADO, VUELO, ((f + 0.5 + gira) / FRANJAS - 0.5) * LADO);
    const fuera = tramo(S, 1.25, 1.8);
    destino.y += Math.sin(u.tiempo.value * 1.7) * 0.03;
    if (primera) { aire.copy(destino); primera = false; } else aire.lerp(destino, quieto ? 1 : 1 - Math.exp(-dt * 7));
    rumbo += ((par ? 1 : -1) * -Math.PI / 2 - rumbo) * (1 - Math.exp(-dt * 3));
    nave.position.copy(aire); nave.position.y += fuera * 5 + (1 - tramo(entrada, 0, 1)) * 2.2; nave.visible = fuera < 1;
    nave.rotation.set(0, rumbo, 0); nave.rotateX(-0.13 * Math.cos(gira * Math.PI));
    if (dron) dron.helices.forEach((h) => { h.pivote.rotation.y += h.giro * dt * 34; });
    haz.position.copy(nave.position); haz.material.uniforms.f.value = (1 - tramo(S, 0.2, 0.6)) * tramo(entrada, 0.6, 1); haz.visible = haz.material.uniforms.f.value > 0;

    // Cámara
    const i = Math.min(TOMAS.length - 2, Math.floor(S)), k = tramo(S - i, 0.08, 0.92), A = TOMAS[i], B = TOMAS[i + 1], z = (c) => A[c] + (B[c] - A[c]) * k;
    raton.sx += (raton.x - raton.sx) * 0.05; raton.sy += (raton.y - raton.sy) * 0.05;
    const alto = W / H < 0.9, d = z('d') * (alto ? 1.42 + 0.22 * tramo(S, 3.3, 3.9) : Math.max(1, 1.5 / camera.aspect)) * (1 + (1 - tramo(entrada, 0, 1)) * 0.22);
    const az = z('az') + (quieto ? 0 : Math.sin(u.tiempo.value * 0.11) * 0.07) + raton.sx * 0.16, el = z('el') + raton.sy * 0.08;
    const c = new THREE.Vector3(z('x'), z('y'), z('z'));
    camera.position.set(c.x + Math.sin(az) * Math.cos(el) * d, c.y + Math.sin(el) * d, c.z + Math.cos(az) * Math.cos(el) * d); camera.lookAt(c);
    const dx = alto ? 0 : -0.2, dy = alto ? -0.29 * (1 - tramo(S, 0.05, 0.6)) + 0.12 * tramo(S, 0.3, 0.8) + 0.08 * tramo(S, 3.3, 3.9) : 0;
    camera.setViewOffset(W, H, W * dx, H * dy, W, H);
    renderer.render(scene, camera);
    alPaso(S, u.vol.value);
    return Math.abs(meta - S) > 0.001;
  }
  // Un solo pedido de cuadro por vez, y hasta 60 por segundo en monitores rápidos
  function bucle(t) {
    cuadro = 0;
    if (prev && t - prev < 12) { pedir(); return; }
    window.__cuadros = (window.__cuadros || 0) + 1;
    const dt = prev ? Math.min((t - prev) / 1000, 0.06) : 0.016; prev = t; medir();
    // Equipos lentos: si la mitad de los cuadros tarda más de 30 ms, baja la resolución
    if (dt > 0.03) lentos++; if (++muestras === 60) { if (lentos > 30 && calidad > 0.5) { calidad *= 0.75; W = 0; H = 0; } lentos = muestras = 0; }
    dibujar(dt); if (visible && !quieto && !document.hidden && !window.__pausa) pedir(); else prev = 0;
  }
  const pedir = () => { if (!cuadro) cuadro = requestAnimationFrame(bucle); };
  addEventListener('resize', pedir); document.addEventListener('visibilitychange', pedir);
  if (quieto) addEventListener('scroll', () => visible && pedir(), { passive: true });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) pedir(); }).observe(seccion);
  medir(); if (renderer.compileAsync) await renderer.compileAsync(scene, camera).catch(() => {}); pedir();
  window.__vuelo = { ver: (seg = 0) => { medir(); S = paso(); for (let i = 0; i < seg * 20; i++) dibujarSeco(0.05); dibujar(0.016); }, listo: () => !!dron && hayB };
  function dibujarSeco(dt) { const o = renderer.render; renderer.render = () => {}; dibujar(dt); renderer.render = o; }
}
