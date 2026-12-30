import * as THREE from './vendor/three.module.min.js';

/* ------------------------------------------------------------------ helpers */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const D = Math.PI / 180;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Brand mark polygons (same as the inline SVG symbol), viewBox 40 40 1790 497
const LOGO = [
  [552,45,795,45,795,98,610,98,610,245,552,245],
  [838,45,1082,45,1082,148,1022,148,1022,98,895,98,895,245,838,245],
  [1122,45,1192,45,1192,245,1122,245],
  [45,118,500,118,500,193,95,193],
  [1370,118,1825,118,1780,193,1370,193],
  [130,265,733,265,715,340,178,340],
  [772,265,1768,265,1715,340,755,340],
  [197,408,495,408,495,485,240,485],
  [1408,408,1705,408,1668,485,1408,485],
  [552,360,610,360,610,478,795,478,795,532,552,532],
  [838,425,895,425,895,478,1022,478,1022,360,1082,360,1082,532,838,532],
  [1122,360,1180,360,1180,478,1380,478,1380,532,1122,532],
];
function drawLogo(ctx, x, y, w, color) {
  const s = w / 1790;
  ctx.save(); ctx.translate(x - 40 * s, y - 40 * s); ctx.scale(s, s); ctx.fillStyle = color;
  for (const p of LOGO) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}

/* ------------------------------------------------------------------ loader */
const loaderBar = $('#loaderBar'), loaderPct = $('#loaderPct');
let loadShown = 0, loadTarget = 0.1;
function tickLoader() {
  loadShown = lerp(loadShown, loadTarget, 0.12);
  if (loadTarget >= 1 && loadShown > 0.985) loadShown = 1;
  loaderBar.style.transform = `scaleX(${loadShown})`;
  loaderPct.textContent = Math.round(loadShown * 100) + '%';
  if (loadShown < 1) requestAnimationFrame(tickLoader); else finishLoading();
}
requestAnimationFrame(tickLoader);

/* ------------------------------------------------------------------ renderer */
const canvas = $('#gl');
let W = innerWidth, H = innerHeight;
const isTouch = matchMedia('(pointer: coarse)').matches;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  document.body.classList.add('no-gl');
}
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x43245f, 0.0036);
const camera = new THREE.PerspectiveCamera(40, W / H, 0.5, 4000);
if (renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isTouch ? 1.5 : 2));
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

const SUN = new THREE.Vector3(0.5, 0.05, -0.86).normalize();
const shared = { uTime: { value: 0 }, uSun: { value: SUN }, uSpace: { value: 0 } };

const SKY_GLSL = /* glsl */`
uniform vec3 uSun; uniform float uSpace;
vec3 skyColor(vec3 d){
  d = normalize(d);
  float h = max(d.y, 0.0);
  float saz = dot(normalize(d.xz + 1e-5), normalize(uSun.xz));
  float toward = pow(saz * .5 + .5, 2.5);
  vec3 top = vec3(.030, .014, .075);
  vec3 mid = mix(vec3(.085, .045, .20), vec3(.20, .095, .36), toward);
  vec3 hor = mix(vec3(.17, .095, .33), vec3(.74, .38, .55), toward);
  vec3 c = mix(hor, mid, smoothstep(0., .20, h));
  c = mix(c, top, smoothstep(.10, .72, h));
  float s = max(dot(d, uSun), 0.);
  c += vec3(1., .55, .50) * pow(s, 8.) * .13;
  c += vec3(1., .72, .58) * pow(s, 90.) * .30;
  c += vec3(1., .93, .82) * smoothstep(.9995, .9998, s) * 1.3;
  vec3 space = vec3(.030, .013, .070) + vec3(.11, .045, .22) * pow(max(dot(d, normalize(vec3(.6, .15, -1.))), 0.), 3.);
  return mix(c, space, uSpace);
}`;

/* ------------------------------------------------------------------ sky + stars */
const skyGroup = new THREE.Group(); scene.add(skyGroup);
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(2500, 48, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: shared.uSun, uSpace: shared.uSpace, uTime: shared.uTime },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `${SKY_GLSL} uniform float uTime; varying vec3 vDir;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      float fb(vec2 p){ float a = .5, s = 0.; for(int i=0;i<5;i++){ s += a*n2(p); p = p*2.02+3.1; a *= .5; } return s; }
      void main(){
        vec3 d = normalize(vDir); vec3 c = skyColor(d);
        if(d.y > 0.){
          vec2 uv = d.xz / (d.y + .14);
          float cl = fb(uv * vec2(.5, 1.5) + vec2(uTime * .004, 0.));
          cl = smoothstep(.50, .80, cl) * smoothstep(.005, .07, d.y) * smoothstep(.60, .14, d.y);
          float s = max(dot(d, uSun), 0.);
          vec3 lit = mix(vec3(.085, .055, .17), vec3(.95, .50, .50), pow(s, 4.) * .85 + .04);
          c = mix(c, lit, cl * .6 * (1. - uSpace));
        }
        gl_FragColor = vec4(c, 1.);
      }`,
  })
);
sky.renderOrder = -10; skyGroup.add(sky);
{
  const r = rng(7), n = 2200, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    pos.set([Math.cos(a) * s * 2300, u * 2300, Math.sin(a) * s * 2300], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe6dcff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.75, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  stars.renderOrder = -9; skyGroup.add(stars);
}

/* ------------------------------------------------------------------ ocean */
const WAVES_GLSL = /* glsl */`
vec4 wv(int i){
  if(i==0) return vec4( .30,  .95, .20, 47.);
  if(i==1) return vec4(-.55,  .83, .18, 29.);
  if(i==2) return vec4( .80,  .60, .16, 17.5);
  if(i==3) return vec4(-.20,  .98, .14, 11.3);
  if(i==4) return vec4( .95, -.30, .12, 7.1);
  return vec4(-.75, .66, .10, 4.7);
}
// Gerstner swell: returns the displacement and writes the surface normal
vec3 swell(vec2 p, float t, out vec3 nrm){
  vec3 d = vec3(0.); float nx = 0., nz = 0., ny = 0.;
  for(int i = 0; i < 6; i++){
    vec4 w = wv(i); vec2 dir = normalize(w.xy); float k = 6.2831853 / w.w; float a = .40 * w.z / k;
    float f = k * dot(dir, p) - sqrt(9.8 * k) * .62 * t; float s = sin(f), c = cos(f);
    d.x += dir.x * a * c; d.z += dir.y * a * c; d.y += a * s;
    nx += dir.x * k * a * c; nz += dir.y * k * a * c; ny += k * a * s;
  }
  nrm = normalize(vec3(-nx, 1. - ny, -nz)); return d;
}`;
const oceanMat = new THREE.ShaderMaterial({
  transparent: true, fog: false, side: THREE.DoubleSide,
  uniforms: { uTime: shared.uTime, uSun: shared.uSun, uSpace: shared.uSpace, uOpacity: { value: 1 } },
  vertexShader: /* glsl */`
    uniform float uTime; varying vec3 vW; varying vec2 vP;
    ${WAVES_GLSL}
    void main(){
      vec2 q = sign(position.xy) * pow(abs(position.xy) * 2., vec2(2.0)) * 1700.;
      vP = q + vec2(0., uTime * 6.);
      vec3 n; vec3 d = swell(vP, uTime, n) * smoothstep(1100., 160., length(q));
      vW = vec3(q.x + d.x, d.y, q.y + d.z);
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
    }`,
  fragmentShader: /* glsl */`
    ${SKY_GLSL}
    uniform float uTime, uOpacity; varying vec3 vW; varying vec2 vP;
    ${WAVES_GLSL}
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*noise(p); p = p*2.03+7.1; a *= .5; } return s; }
    float ripple(vec2 p){ return fbm(p * .9 + vec2(uTime * .35, uTime * .5)) + .5 * fbm(p * 2.7 + vec2(-uTime * .6, uTime * .4)); }
    void main(){
      float dist = length(vW.xz - cameraPosition.xz);
      vec3 N; swell(vP, uTime, N);
      float det = smoothstep(460., 15., dist), e = .22, r0 = ripple(vP);
      N = normalize(N + vec3(r0 - ripple(vP + vec2(e, 0.)), 0., r0 - ripple(vP + vec2(0., e))) * 1.9 * det);
      N = normalize(mix(N, vec3(0., 1., 0.), smoothstep(140., 1500., dist) * .88));
      vec3 V = normalize(cameraPosition - vW);
      float ndv = max(dot(N, V), 0.);
      float fr = .02 + .98 * pow(1. - ndv, 5.);
      vec3 R = reflect(-V, N); R.y = abs(R.y) + .02;
      float crest = clamp(vW.y * .6 + .5, 0., 1.);
      // water body: deep navy, with a little teal light scattered through the crests
      vec3 body = mix(vec3(.008, .020, .046), vec3(.026, .088, .118), crest * crest * .75 + pow(1. - ndv, 2.) * .12);
      vec3 col = mix(body, skyColor(R), fr);
      float sd = max(dot(R, uSun), 0.);
      col += vec3(1., .74, .60) * (pow(sd, 700.) * 7. + pow(sd, 70.) * .22) * (1. - uSpace);
      // foam: bow wave, wake arms, propeller wash, hull wash and a few whitecaps
      vec2 q = vW.xz;
      float w2 = 31. - q.y;
      float arms = exp(-pow((abs(q.x) - (.8 + max(w2,0.)*.30)) / (.8 + max(w2,0.)*.05), 2.)) * exp(-max(w2,0.)*.014) * smoothstep(-2., 1.5, w2);
      float w3 = -30. - q.y;
      float trail = smoothstep(5.2 + max(w3,0.)*.06, .5, abs(q.x)) * smoothstep(-4., 2., w3) * exp(-max(w3,0.)*.013);
      float side = smoothstep(6.6, 4.9, abs(q.x)) * smoothstep(31., 24., q.y) * smoothstep(-34., -28., q.y) * .30;
      float fn = fbm(vP * .8) * .75 + fbm(vP * 2.6 + uTime * .3) * .55;
      float foam = smoothstep(.30, .85, clamp((arms * 1.1 + trail * .95 + side) * fn * 1.75, 0., 1.));
      float caps = smoothstep(.70, .96, crest) * smoothstep(.56, .70, fbm(vP * 1.1 + uTime * .12)) * det;
      foam = max(foam, caps * .28);
      vec3 foamCol = mix(vec3(.50, .50, .62), vec3(.93, .90, .92), clamp(sd * 1.5 + .45, 0., 1.));
      col = mix(col, foamCol, foam * .9);
      col = mix(col, skyColor(vec3(-V.x, .008, -V.z)), 1. - exp(-dist * .00125));
      gl_FragColor = vec4(col, uOpacity);
    }`,
});
const ocean = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 320, 320), oceanMat);
ocean.frustumCulled = false; ocean.renderOrder = -5;
scene.add(ocean);

/* ------------------------------------------------------------------ lights */
scene.add(new THREE.HemisphereLight(0xa59ed6, 0x1c1a28, 2.0));
const sunLight = new THREE.DirectionalLight(0xffb48a, 3.4); sunLight.position.copy(SUN).multiplyScalar(140).setY(16); scene.add(sunLight);
sunLight.castShadow = true; sunLight.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
Object.assign(sunLight.shadow.camera, { left: -42, right: 42, top: 30, bottom: -14, near: 20, far: 260 }); sunLight.shadow.bias = -0.0008; sunLight.shadow.normalBias = 0.06;
const fill = new THREE.DirectionalLight(0xb4bcea, 1.9); fill.position.set(-40, 30, 80); scene.add(fill);
const fill2 = new THREE.DirectionalLight(0xcfd4f2, 0.9); fill2.position.set(60, 80, 10); scene.add(fill2);

/* ------------------------------------------------------------------ ship */
const ship = new THREE.Group(); scene.add(ship);
const DECK = 3.6;
const liftG = new THREE.Group();
const LIFT_BASE = new THREE.Vector3(0, DECK + 0.615 + 4 * 1.25, -17.5 + 6 * 3.08);
function corrugated() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 32; i++) { x.fillStyle = i % 2 ? 'rgba(0,0,0,.16)' : 'rgba(0,0,0,0)'; x.fillRect(i * 8, 0, 8, 64); x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(i * 8, 0, 1, 64); }
  x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(0, 0, 256, 3); x.fillRect(0, 61, 256, 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function buildShip() {
  const r = rng(11);
  // hull: lofted from the deck outline down to the keel, dark topsides over red anti-fouling paint
  const hb = 4.8, s = new THREE.Shape();
  s.moveTo(-hb, -30); s.lineTo(hb, -30); s.lineTo(hb, 15); s.quadraticCurveTo(hb, 26, 0, 31.5); s.quadraticCurveTo(-hb, 26, -hb, 15); s.closePath();
  const outline = s.getPoints(26); if (outline[0].distanceTo(outline[outline.length - 1]) < 1e-4) outline.pop();
  const levels = [[DECK + 0.9, 0], [DECK, 0], [2.3, 0], [1.05, 0], [1.05, 1], [-0.8, 1], [-3, 1]];
  const hc = [new THREE.Color(0x11141d), new THREE.Color(0x6b2823)];
  const hpos = [], hcol = [], hidx = [], N = outline.length;
  levels.forEach(([y, ci]) => {
    const t = clamp((DECK - y) / 6.6);
    outline.forEach((pt) => {
      let z = pt.y; const fw = smooth(clamp((z - 12) / 19.5));
      z -= t * 5.2 * fw; if (z < -29) z += t * 2.4;
      const flare = y > DECK ? 1 + 0.03 * fw : 1;
      hpos.push(pt.x * (1 - 0.36 * t * t - 0.25 * t * fw) * flare, y > DECK ? DECK + 0.9 * fw : y, y > DECK ? z + 0.5 * fw : z);
      hcol.push(hc[ci].r, hc[ci].g, hc[ci].b);
    });
  });
  for (let l = 0; l < levels.length - 1; l++) for (let i = 0; i < N; i++) {
    const a = l * N + i, b = l * N + ((i + 1) % N), c = a + N, d = b + N; hidx.push(a, c, b, b, c, d);
  }
  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hpos, 3)); hullGeo.setAttribute('color', new THREE.Float32BufferAttribute(hcol, 3));
  hullGeo.setIndex(hidx); hullGeo.computeVertexNormals();
  ship.add(new THREE.Mesh(hullGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide })));
  const deckGeo = new THREE.ShapeGeometry(s, 26); deckGeo.rotateX(Math.PI / 2); deckGeo.translate(0, DECK, 0);
  ship.add(new THREE.Mesh(deckGeo, new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.9, side: THREE.DoubleSide })));
  // hull lettering
  const lc = document.createElement('canvas'); lc.width = 2048; lc.height = 200; const lx = lc.getContext('2d');
  lx.fillStyle = '#f3ecff'; lx.font = '800 150px Manrope, sans-serif'; lx.textBaseline = 'middle'; lx.textAlign = 'center';
  lx.fillText('EVERLINK', 1024, 108);
  const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace; lt.anisotropy = 8;
  const lm = new THREE.MeshBasicMaterial({ map: lt, transparent: true, opacity: 0.92, depthWrite: false });
  for (const sgn of [1, -1]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(19, 1.86), lm);
    pl.position.set(sgn * 4.83, 2.35, 0); pl.rotation.y = sgn * Math.PI / 2; ship.add(pl);
  }
  // containers
  const palette = [0x7d2b26, 0x7d2b26, 0x1d4f7a, 0x1d4f7a, 0x23706a, 0xb9551f, 0x8f98a3, 0xdedbd4, 0x3a6338, 0x6a3d9a, 0x6a3d9a, 0x8a5cc7, 0x1b2c47, 0xa8842c, 0x5a1f2b, 0x2f5f8f];
  const slots = [];
  for (let b = 0; b < 14; b++) {
    const z = -17.5 + b * 3.08, across = z > 21 ? 3 : z > 17.5 ? 5 : 7;
    for (let a = 0; a < across; a++) {
      const x = (a - (across - 1) / 2) * 1.22;
      let tiers = 4 + Math.floor(r() * 2.5) - (z > 17.5 ? 1 : 0);
      if (b === 6 && a === 3) tiers = 4;
      if (b === 6 && a !== 3) tiers = Math.min(tiers, 4);
      for (let t = 0; t < tiers; t++) slots.push([x, DECK + 0.615 + t * 1.25, z]);
    }
  }
  const tex = corrugated();
  const cGeo = new THREE.BoxGeometry(1.16, 1.21, 2.92);
  const inst = new THREE.InstancedMesh(cGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.18 }), slots.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  slots.forEach((p, i) => { m.makeTranslation(p[0], p[1], p[2]); inst.setMatrixAt(i, m); col.setHex(palette[Math.floor(r() * palette.length)]); inst.setColorAt(i, col); });
  inst.instanceColor.needsUpdate = true; ship.add(inst);
  // superstructure
  const wc = document.createElement('canvas'); wc.width = 256; wc.height = 256; const wx = wc.getContext('2d');
  const ec = document.createElement('canvas'); ec.width = 256; ec.height = 256; const ex = ec.getContext('2d');
  wx.fillStyle = '#e6e3dc'; wx.fillRect(0, 0, 256, 256); ex.fillStyle = '#000'; ex.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 6; row++) {
    wx.fillStyle = 'rgba(0,0,0,.14)'; wx.fillRect(0, 44 + row * 38, 256, 2);
    for (let c = 0; c < 10; c++) {
      const X = 16 + c * 23.5, Y = 24 + row * 38;
      wx.fillStyle = '#1a2230'; wx.fillRect(X, Y, 12, 10);
      if (r() > 0.5) { ex.fillStyle = r() > 0.4 ? '#ffd7a0' : '#cfe3ff'; ex.fillRect(X, Y, 12, 10); }
    }
  }
  const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace;
  const et = new THREE.CanvasTexture(ec); et.colorSpace = THREE.SRGBColorSpace;
  const white = new THREE.MeshStandardMaterial({ map: wt, emissiveMap: et, emissive: 0xffffff, emissiveIntensity: 1.3, roughness: 0.75 });
  const plain = new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: 0.75 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b121c, roughness: 0.15, metalness: 0.6, emissive: 0x9ec3e6, emissiveIntensity: 0.22 });
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); ship.add(o); return o; };
  add(new THREE.BoxGeometry(8.6, 8.4, 4.0), white, 0, DECK + 4.2, -24.5);
  add(new THREE.BoxGeometry(9.4, 0.18, 4.8), plain, 0, DECK + 2.9, -24.5);
  add(new THREE.BoxGeometry(9.4, 0.18, 4.8), plain, 0, DECK + 5.7, -24.5);
  add(new THREE.BoxGeometry(11.8, 1.6, 3.6), plain, 0, DECK + 9.2, -24.3);
  add(new THREE.BoxGeometry(11.9, 0.62, 3.7), glass, 0, DECK + 9.45, -24.3);
  add(new THREE.BoxGeometry(6.4, 0.35, 2.8), plain, 0, DECK + 10.2, -24.4);
  add(new THREE.CylinderGeometry(0.09, 0.15, 4.4, 8), plain, 0, DECK + 12.5, -24.5);
  add(new THREE.BoxGeometry(2.6, 0.12, 0.12), plain, 0, DECK + 13.4, -24.5);
  add(new THREE.BoxGeometry(1.5, 0.16, 0.3), plain, 0, DECK + 11.3, -23.9);
  add(new THREE.CylinderGeometry(0.07, 0.13, 4.2, 8), plain, 0, DECK + 2.1, 27.5);
  add(new THREE.BoxGeometry(2.6, 6.4, 2.6), new THREE.MeshStandardMaterial({ color: 0x5a3386, roughness: 0.6 }), 0, DECK + 3.2 + 5.2, -27.9);
  add(new THREE.BoxGeometry(2.66, 0.9, 2.66), new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: 0.6 }), 0, DECK + 10.2, -27.9);
  add(new THREE.BoxGeometry(2.7, 0.7, 2.7), new THREE.MeshStandardMaterial({ color: 0x0d0e12, roughness: 0.8 }), 0, DECK + 11.9, -27.9);
  add(new THREE.BoxGeometry(8.6, 5.2, 2.4), plain, 0, DECK + 2.6, -27.6);
  const boatM = new THREE.MeshStandardMaterial({ color: 0xd9601c, roughness: 0.6 });
  for (const sx of [-1, 1]) { const b = add(new THREE.CapsuleGeometry(0.42, 1.7, 4, 10), boatM, sx * 4.75, DECK + 3.6, -24.5); b.rotation.x = Math.PI / 2; }
  // hatch gaps between bays and a low bulwark at the bow
  add(new THREE.BoxGeometry(8.2, 1.1, 5.5), new THREE.MeshStandardMaterial({ color: 0x151821, roughness: 0.8 }), 0, DECK + 0.55, 26.2).scale.x = 0.62;
  const lampG = new THREE.SphereGeometry(0.15, 8, 8);
  [[5.95, 0xff4d5a], [-5.95, 0x5dffb0]].forEach(([x, c]) => add(lampG, new THREE.MeshBasicMaterial({ color: c, fog: false }), x, DECK + 10.1, -24.3));
  add(lampG, new THREE.MeshBasicMaterial({ color: 0xfff4d6, fog: false }), 0, DECK + 14.8, -24.5);

  // the hero container that gets lifted off the stack
  const rc = document.createElement('canvas'); rc.width = 512; rc.height = 1280; const rx = rc.getContext('2d');
  rx.fillStyle = '#f4effc'; rx.fillRect(0, 0, 512, 1280);
  for (let i = 0; i < 40; i++) { rx.fillStyle = i % 2 ? 'rgba(74,36,112,.07)' : 'rgba(0,0,0,0)'; rx.fillRect(0, i * 32, 512, 32); }
  rx.save(); rx.translate(256, 640); rx.rotate(Math.PI / 2); drawLogo(rx, -500, -139, 1000, '#6a3d9a'); rx.restore();
  rx.strokeStyle = '#6a3d9a'; rx.lineWidth = 14; rx.strokeRect(7, 7, 498, 1266);
  const rt = new THREE.CanvasTexture(rc); rt.colorSpace = THREE.SRGBColorSpace; rt.anisotropy = 8;
  const sideM = new THREE.MeshStandardMaterial({ map: tex, color: 0xf4effc, roughness: 0.55, metalness: 0.15 });
  const topM = new THREE.MeshStandardMaterial({ map: rt, roughness: 0.55, emissive: 0xffffff, emissiveMap: rt, emissiveIntensity: 0.25 });
  const box = new THREE.Mesh(cGeo, [sideM, sideM, topM, sideM, sideM, sideM]);
  liftG.add(box);
  const steel = new THREE.MeshStandardMaterial({ color: 0xd94f9b, roughness: 0.4, metalness: 0.5, emissive: 0x3a1030 });
  const spreader = new THREE.Group();
  const barL = new THREE.BoxGeometry(0.1, 0.1, 2.92), barS = new THREE.BoxGeometry(1.16, 0.1, 0.1);
  [[-0.53, 0], [0.53, 0]].forEach(([x]) => { const b = new THREE.Mesh(barL, steel); b.position.set(x, 0, 0); spreader.add(b); });
  [[-1.41], [1.41]].forEach(([z]) => { const b = new THREE.Mesh(barS, steel); b.position.set(0, 0, z); spreader.add(b); });
  spreader.position.y = 0.68; liftG.add(spreader);
  const cableM = new THREE.MeshBasicMaterial({ color: 0xe9dcff, transparent: true, opacity: 0.8 });
  const apex = new THREE.Vector3(0, 5.2, 0);
  for (const [x, z] of [[-0.53, -1.41], [0.53, -1.41], [-0.53, 1.41], [0.53, 1.41]]) {
    const a = new THREE.Vector3(x, 0.7, z), d = apex.clone().sub(a), len = d.length();
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 5), cableM);
    c.position.copy(a).addScaledVector(d, 0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); liftG.add(c);
  }
  const main = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 400, 5), cableM); main.position.set(0, 205.2, 0); liftG.add(main);
  const hook = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), steel); hook.position.copy(apex); liftG.add(hook);
  liftG.children.forEach((c) => { if (c !== box) c.visible = true; });
  liftG.position.copy(LIFT_BASE); ship.add(liftG);
  liftG.userData.rig = liftG.children.filter((c) => c !== box);
}

/* ------------------------------------------------------------------ giant word behind the ship */
let word;
function buildWord() {
  const c = document.createElement('canvas'); c.width = 4096; c.height = 720; const x = c.getContext('2d');
  x.font = '800 600px Manrope, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  const g = x.createLinearGradient(0, 120, 0, 700); g.addColorStop(0, 'rgba(255,246,250,.95)'); g.addColorStop(0.75, 'rgba(255,220,235,.5)'); g.addColorStop(1, 'rgba(255,220,235,.12)');
  x.fillStyle = g;
  const wd = x.measureText('EVERLINK').width; x.save(); x.translate(2048, 0); x.scale(3940 / wd, 1); x.fillStyle = '#fff'; x.strokeStyle = '#fff'; x.lineJoin = 'miter'; x.lineWidth = 26; x.strokeText('EVERLINK', 0, 650); x.fillText('EVERLINK', 0, 650); x.restore();
  x.globalCompositeOperation = 'source-in'; x.fillStyle = g; x.fillRect(0, 0, 4096, 720); x.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  word = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
  word.renderOrder = -4; scene.add(word);
}

/* ------------------------------------------------------------------ globe */
const GC = new THREE.Vector3(0, 320, 0), GR = 10;
const globe = new THREE.Group(); globe.position.copy(GC); scene.add(globe);
const tiltG = new THREE.Group(), spinG = new THREE.Group(); globe.add(tiltG); tiltG.add(spinG);
const gU = { uG: { value: 0 }, uTime: shared.uTime };
const ll = (lat, lon, r = GR) => { const ph = (90 - lat) * D, th = (lon + 180) * D; return new THREE.Vector3(-r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)); };
const KHI = ll(24.86, 67.01);
const spinBase = -Math.atan2(KHI.x, KHI.z);
let khiMarker;
function buildGlobe(mask) {
  const core = new THREE.Mesh(new THREE.SphereGeometry(GR * 0.992, 64, 48), new THREE.ShaderMaterial({
    transparent: true, fog: false, uniforms: gU,
    vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `uniform float uG; varying vec3 vN; void main(){ float f = pow(1. - max(vN.z, 0.), 2.6); vec3 c = mix(vec3(.055,.025,.13), vec3(.50,.30,.92), f); gl_FragColor = vec4(c, uG); }`,
  }));
  spinG.add(core);
  const atm = new THREE.Mesh(new THREE.SphereGeometry(GR * 1.2, 64, 48), new THREE.ShaderMaterial({
    transparent: true, fog: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: gU,
    vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `uniform float uG; varying vec3 vN; void main(){ float i = pow(clamp(-vN.z / .55, 0., 1.), 2.2); gl_FragColor = vec4(vec3(.62,.40,1.) * i * uG * .9, 1.); }`,
  }));
  globe.add(atm);
  // land dots
  const pts = [];
  if (mask) {
    const { data, width, height } = mask;
    for (let lat = -58; lat <= 84; lat += 1.25) {
      const n = Math.max(1, Math.round((360 / 1.25) * Math.cos(lat * D)));
      for (let i = 0; i < n; i++) {
        const lon = -180 + (i + (Math.round(lat / 1.25) % 2) * 0.5) * (360 / n);
        const px = Math.min(width - 1, Math.floor(((lon + 180) / 360) * width)), py = Math.min(height - 1, Math.floor(((90 - lat) / 180) * height));
        if (data[(py * width + px) * 4] < 110) { const v = ll(lat, lon, GR * 1.003); pts.push(v.x, v.y, v.z); }
      }
    }
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const dots = new THREE.Points(pg, new THREE.ShaderMaterial({
    transparent: true, fog: false, depthWrite: false, uniforms: { ...gU, uPx: { value: 1 } },
    vertexShader: `uniform float uPx; varying float vA; void main(){ vec3 n = normalize(normalMatrix * position); vA = smoothstep(-.05, .45, n.z); vec4 mv = modelViewMatrix * vec4(position,1.); gl_PointSize = uPx * 5.4 / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uG; varying float vA; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .3, d); gl_FragColor = vec4(mix(vec3(.62,.45,.98), vec3(.90,.83,1.), vA), a * uG * (.25 + .75 * vA)); }`,
  }));
  dots.userData.isDots = true; spinG.add(dots); globe.userData.dots = dots;
  // trade lanes (illustrative)
  const dest = [[25.01, 55.06], [21.49, 39.17], [-4.04, 39.67], [-29.87, 31.03], [41.0, 28.97], [51.95, 4.14], [51.96, 1.35], [40.68, -74.04], [1.26, 103.84], [31.23, 121.47], [35.1, 129.04], [-33.86, 151.2], [33.74, -118.26], [6.95, 79.85], [22.3, 114.17], [53.54, 9.98]];
  const a0 = KHI.clone().normalize();
  const mk = new THREE.SphereGeometry(0.11, 10, 10), mkM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, fog: false });
  globe.userData.fade = [mkM];
  dest.forEach(([la, lo], i) => {
    const b = ll(la, lo).normalize(), ang = a0.angleTo(b), pts2 = [];
    for (let k = 0; k <= 48; k++) {
      const t = k / 48, s = Math.sin(ang);
      const v = a0.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).addScaledVector(b, Math.sin(t * ang) / s);
      pts2.push(v.multiplyScalar(GR * (1.004 + Math.sin(Math.PI * t) * (0.06 + ang * 0.14))));
    }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 80, 0.04, 5, false), new THREE.ShaderMaterial({
      transparent: true, fog: false, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { ...gU, uOff: { value: (i * 0.173) % 1 }, uSp: { value: 0.16 + (i % 4) * 0.03 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: `uniform float uG, uTime, uOff, uSp; varying vec2 vUv; void main(){ float head = fract(uTime * uSp + uOff) * 1.4; float dd = head - vUv.x; float pulse = (dd > 0. && dd < .4) ? pow(1. - dd / .4, 2.) : 0.; float reveal = step(vUv.x, clamp(uG * 1.6 - .3, 0., 1.)); vec3 c = mix(vec3(.60,.42,1.), vec3(1.,.80,.92), pulse); gl_FragColor = vec4(c * (.5 + pulse * 1.6) * uG * reveal, 1.); }`,
    }));
    spinG.add(tube);
    const m = new THREE.Mesh(mk, mkM); m.position.copy(b).multiplyScalar(GR * 1.006); spinG.add(m);
  });
  const kM = new THREE.MeshBasicMaterial({ color: 0xff9cc0, transparent: true, fog: false });
  khiMarker = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 14), kM); khiMarker.position.copy(KHI).multiplyScalar(1.008); spinG.add(khiMarker);
  const ringM = new THREE.MeshBasicMaterial({ color: 0xff9cc0, transparent: true, side: THREE.DoubleSide, fog: false, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40), ringM); ring.position.copy(KHI).multiplyScalar(1.01); ring.lookAt(KHI.clone().multiplyScalar(3)); spinG.add(ring);
  globe.userData.ring = ring; globe.userData.fade.push(kM);
  spinG.rotation.y = spinBase; tiltG.rotation.x = 0.3;
}

/* ------------------------------------------------------------------ scroll choreography */
const state = { p: new THREE.Vector3(-29, 3.4, 75), t: new THREE.Vector3(-20, -2.2, -8), lift: 0, globe: 0, word: 1 };
const goal = { p: new THREE.Vector3(), t: new THREE.Vector3(), lift: 0, globe: 0, word: 1 };
let keys = [];
const TAN = Math.tan(20 * D);
function placeWord() {
  if (!word || !keys.length) return;
  const k = keys[0], p = k.p, aspect = W / H, portrait = aspect < 1, d = 300;
  const f = k.t.clone().sub(p).setY(0).normalize(), r = new THREE.Vector3(-f.z, 0, f.x), halfW = d * TAN * aspect;
  const a = portrait ? -0.88 : -0.9, b = portrait ? 0.88 : -0.02;
  const w = (b - a) * halfW, h = w * 0.176 * (portrait ? 1.5 : 1.4);
  const c = p.clone().addScaledVector(f, d).addScaledVector(r, ((a + b) / 2) * halfW);
  const bottom = portrait ? p.y + d * Math.tan(Math.atan((21 - p.y) / Math.hypot(p.x, p.z)) + 1.5 * D) : -2.5;
  word.scale.set(w, h, 1); word.position.set(c.x, bottom + h / 2, c.z);
}
function buildKeys() {
  const portrait = W / H < 1;
  const s = clamp(1.15 / (W / H), 1, 2.3);
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  // aim the camera so the ship (at the origin) sits at a given horizontal screen position
  const aim = (p, ndc, ty) => { const f = v(-p.x, 0, -p.z), d = f.length(); f.normalize(); return v(0, 0, 0).addScaledVector(v(-f.z, 0, f.x), -ndc * d * TAN * (W / H)).setY(ty); };
  const defs = [
    ['#hero', 0.0, v(-29, 3.4, 75), portrait ? v(0, 10, 0) : aim(v(-29, 3.4, 75), 0.5, -2.2), 0, 0, 1],
    ['#hero', 1.0, v(-40, 8, 46), portrait ? v(0, 7, 2) : aim(v(-40, 8, 46), 0.3, 2), 0, 0, 0.15],
    ['#about', 0.35, v(-58, 11, 10), portrait ? v(0, -6, 0) : v(0, 3, -17), 0, 0, 0],
    ['#about', 1.0, v(-50, 26, -10), portrait ? v(0, -4, 0) : v(0, 3, -14), 0, 0, 0],
    ['#services', 0.0, v(0, 84, -9), v(0, 0, 0), 0.02, 0, 0],
    ['#services', 0.55, v(portrait ? 0 : 2.5, 66, -5), v(portrait ? 0 : 2.5, 0, 2), 0.45, 0, 0],
    ['#services', 1.0, v(portrait ? 0 : 6, 58, -6.5), v(portrait ? 0 : 6, 0, 3), 1, 0, 0],
    ['#network', 0.12, v(0, GC.y, 36), portrait ? v(0, GC.y - 5.5, 0) : v(-9.5, GC.y, 0), 1, 1, 0],
    ['#network', 1.0, v(9, GC.y + 3, 33), portrait ? v(0, GC.y - 5.5, 0) : v(-9.5, GC.y, 0), 1, 1, 0],
  ];
  keys = defs.map(([sel, at, p, t, lift, globe, wd]) => {
    const el = $(sel), top = el.offsetTop, len = Math.max(1, el.offsetHeight - H);
    const scale = sel === '#services' ? Math.min(s, 1.5) : s;
    // pulling the camera back on narrow screens must never sink it below its designed height (and so under the sea)
    const cp = t.clone().add(p.clone().sub(t).multiplyScalar(scale)); cp.y = Math.max(cp.y, p.y);
    return { y: top + at * len, p: cp, t, lift, globe, word: wd };
  }).sort((a, b) => a.y - b.y);
}
function sample(y) {
  let i = 0; while (i < keys.length - 2 && y > keys[i + 1].y) i++;
  const a = keys[i], b = keys[i + 1], u = smooth(clamp((y - a.y) / (b.y - a.y)));
  goal.p.lerpVectors(a.p, b.p, u); goal.t.lerpVectors(a.t, b.t, u);
  goal.lift = lerp(a.lift, b.lift, u); goal.globe = lerp(a.globe, b.globe, u); goal.word = lerp(a.word, b.word, u);
}

/* ------------------------------------------------------------------ DOM bits */
const nav = $('#nav'), progressBar = $('#progress i'), track = $('#track'), trackBar = $('#trackBar b');
const servicesEl = $('#services'), networkEl = $('#network'), stepsEl = $('#steps'), stepsFill = $('#stepsFill'), khiLabel = $('#khiLabel');
let lenis = null, scrollY = 0, lastY = 0, renderLimit = 1e9, docH = 1;
function measure() {
  W = innerWidth; H = innerHeight;
  if (renderer) { renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); }
  buildKeys(); placeWord();
  renderLimit = networkEl.offsetTop + networkEl.offsetHeight + 40;
  docH = document.documentElement.scrollHeight - H;
  if (globe.userData.dots) globe.userData.dots.material.uniforms.uPx.value = H * (renderer ? renderer.getPixelRatio() : 1) / 20;
}
function domFrame(y) {
  progressBar.style.transform = `scaleX(${clamp(y / docH)})`;
  nav.classList.toggle('is-solid', y > 40);
  if (Math.abs(y - lastY) > 4) { nav.classList.toggle('is-hidden', y > lastY && y > 300); lastY = y; }
  const sp = clamp((y - servicesEl.offsetTop) / (servicesEl.offsetHeight - H));
  const over = Math.max(0, track.scrollWidth - W);
  track.style.transform = `translate3d(${-smooth(clamp(sp * 1.12 - 0.04)) * over}px,0,0)`;
  trackBar.style.transform = `scaleX(${sp})`;
  const r = stepsEl.getBoundingClientRect();
  stepsFill.style.transform = `scaleY(${clamp((H * 0.62 - r.top) / r.height)})`;
}

const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.18 });
function startReveals() { $$('[data-reveal], .h2, .display').forEach((el) => io.observe(el)); }

$$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
  const el = $(a.getAttribute('href')); if (!el) return; e.preventDefault();
  if (lenis) lenis.scrollTo(el, { duration: 1.8 }); else el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
}));
$('#quoteForm').addEventListener('submit', (e) => {
  e.preventDefault(); const f = new FormData(e.target);
  const body = `Name: ${f.get('name')}\nCompany: ${f.get('company') || '-'}\nContact: ${f.get('contact')}\nMode: ${f.get('mode')}\nFrom: ${f.get('from')}\nTo: ${f.get('to')}\n\nCargo details:\n${f.get('cargo') || '-'}`;
  location.href = `mailto:hassan@everlinkshipping.com?subject=${encodeURIComponent('Quote request — ' + f.get('from') + ' to ' + f.get('to'))}&body=${encodeURIComponent(body)}`;
});
$('#year').textContent = new Date().getFullYear();

const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
addEventListener('pointermove', (e) => { mouse.x = e.clientX / W - 0.5; mouse.y = e.clientY / H - 0.5; }, { passive: true });
addEventListener('resize', measure);

/* ------------------------------------------------------------------ frame loop */
const clock = new THREE.Clock(); const tmp = new THREE.Vector3(); let first = true;
function frame(now) {
  requestAnimationFrame(frame);
  if (lenis) lenis.raf(now);
  scrollY = lenis ? lenis.scroll : window.scrollY;
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  domFrame(scrollY);
  if (!renderer || scrollY > renderLimit) return;
  sample(scrollY);
  const iu = introStart < 0 ? 0 : clamp((now - introStart) / 3200); introE = params.has('snap') || reduce ? (introStart < 0 ? 0 : 1) : 1 - Math.pow(1 - iu, 3);
  const k = first || params.has('snap') ? 1 : 1 - Math.exp(-dt * 5.5); first = false;
  state.p.lerp(goal.p, k); state.t.lerp(goal.t, k);
  state.lift = lerp(state.lift, goal.lift, k); state.globe = lerp(state.globe, goal.globe, k); state.word = lerp(state.word, goal.word, k);
  mouse.sx = lerp(mouse.sx, mouse.x, 0.05); mouse.sy = lerp(mouse.sy, mouse.y, 0.05);

  shared.uTime.value = reduce ? 0 : t;
  shared.uSpace.value = smooth(clamp(state.globe * 1.4 - 0.2));
  oceanMat.uniforms.uOpacity.value = 1 - smooth(clamp(state.globe * 1.6 - 0.35));
  ocean.visible = oceanMat.uniforms.uOpacity.value > 0.01; ship.visible = ocean.visible;
  scene.fog.density = 0.0036 * (1 - state.globe);

  const tt = reduce ? 0 : t;
  ship.position.y = Math.sin(tt * 0.7) * 0.16 + Math.sin(tt * 0.43) * 0.08; ship.rotation.x = Math.sin(tt * 0.55) * 0.009; ship.rotation.z = Math.sin(tt * 0.41) * 0.012 + Math.sin(tt * 0.9) * 0.004;
  const L = smooth(clamp(state.lift));
  liftG.position.set(LIFT_BASE.x, LIFT_BASE.y + L * 31, LIFT_BASE.z);
  liftG.rotation.y = L * 0.55 + Math.sin(tt * 0.7) * 0.03 * L;
  if (liftG.userData.rig) liftG.userData.rig.forEach((c) => (c.visible = state.lift > 0.004));
  if (word) { word.material.opacity = state.word * 0.8 * introE; word.visible = state.word > 0.01 && H >= 540; }

  gU.uG.value = smooth(clamp(state.globe * 1.5 - 0.5));
  globe.visible = gU.uG.value > 0.002;
  if (globe.visible && khiMarker) {
    spinG.rotation.y = spinBase + Math.sin(tt * 0.16) * 0.28 + mouse.sx * 0.35;
    tiltG.rotation.x = 0.3 + mouse.sy * 0.15;
    const pr = (tt * 0.6) % 1; globe.userData.ring.scale.setScalar(1 + pr * 2.4); globe.userData.ring.material.opacity = (1 - pr) * gU.uG.value;
    globe.userData.fade.forEach((m) => (m.opacity = gU.uG.value));
  }

  camera.position.copy(state.p); camera.position.x += mouse.sx * 1.6; camera.position.y += -mouse.sy * 0.9;
  if (introE < 1) { tmp.copy(state.p).sub(state.t).normalize(); camera.position.addScaledVector(tmp, (1 - introE) * 26); camera.position.y += (1 - introE) * 2.5; }
  if (state.globe < 0.5) camera.position.y = Math.max(camera.position.y, 2.4);
  camera.lookAt(state.t); skyGroup.position.copy(camera.position);
  if (word) word.quaternion.copy(camera.quaternion);
  renderer.render(scene, camera);

  if (globe.visible && khiMarker) {
    khiMarker.getWorldPosition(tmp); const facing = tmp.clone().sub(GC).normalize().dot(camera.position.clone().sub(GC).normalize());
    tmp.project(camera);
    khiLabel.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * W + 12}px, ${(-tmp.y * 0.5 + 0.5) * H - 9}px)`;
    khiLabel.style.opacity = facing > 0.15 && gU.uG.value > 0.85 ? 1 : 0;
  } else khiLabel.style.opacity = 0;
}

/* ------------------------------------------------------------------ boot */
function loadMask() {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => { try { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); res(x.getImageData(0, 0, c.width, c.height)); } catch (e) { res(null); } };
    img.onerror = () => res(null); img.src = 'assets/img/landmask.png';
  });
}
let introStart = -1, introE = 0;
function finishLoading() {
  introStart = performance.now();
  document.body.classList.remove('is-loading');
  $('#loader').classList.add('done');
  if (lenis) lenis.start();
  setTimeout(startReveals, 350);
  window.__ready = true;
}
(async function boot() {
  if (!reduce && window.Lenis) { lenis = new window.Lenis({ lerp: 0.09, smoothWheel: true }); lenis.stop(); window.__lenis = lenis; }
  const fonts = document.fonts ? Promise.race([Promise.all([document.fonts.load('800 expanded 100px Archivo').catch(() => {}), document.fonts.load('500 16px Manrope'), document.fonts.load('800 100px Manrope')]), new Promise((r) => setTimeout(r, 3500))]) : Promise.resolve();
  await fonts; loadTarget = 0.45;
  const mask = await loadMask(); loadTarget = 0.7;
  if (renderer) { buildShip(); ship.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial && !Array.isArray(o.material) || o.isInstancedMesh) { o.castShadow = true; o.receiveShadow = true; } }); buildWord(); buildGlobe(mask); }
  measure();
  const y0 = parseFloat(params.get('y'));
  if (!isNaN(y0)) { if (lenis) lenis.scrollTo(y0, { immediate: true, force: true }); else scrollTo(0, y0); }
  requestAnimationFrame(frame);
  loadTarget = 1;
  setTimeout(measure, 600);
})();
