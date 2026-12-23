import { THREE, Kit, at, TEX, MATS } from './kit.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { parkedCar, parkedLorry } from './models.js';
import { DEG } from './physics.js';

const HP = Math.PI / 2;
// sky: photographed hemisphere. rot turns it so the visible sun matches the light direction.
export const LIGHTS = {
  day: { sky: 'sky_day', sk: 1.5, sun: '#fff2dd', si: 4.8, dir: [-0.55, 1, 0.5], hemi: ['#cfe0f2', '#8d8a7c', 0.55], env: 0.75, fog: '#c3d3e2', exp: 1.08, gnd: '#77756c' },
  morning: { sky: 'sky_morning', sk: 0.95, sun: '#ffe3bd', si: 3.8, dir: [0.9, 0.62, 0.4], hemi: ['#c8d8ea', '#8f897a', 0.55], env: 0.8, fog: '#ccd3d6', exp: 1.08, gnd: '#77756c' },
  golden: { sky: 'sky_golden', sk: 1.55, sun: '#ffcb9a', si: 4.2, dir: [-0.95, 0.5, 0.3], hemi: ['#c5bfd2', '#8b8478', 0.6], env: 0.85, fog: '#c6b9b2', exp: 1.1, gnd: '#75695c' },
  overcast: { sky: 'sky_overcast', sk: 1.35, sun: '#e6ecf2', si: 1.1, dir: [0.35, 1, 0.3], hemi: ['#ccd6de', '#7e7f7c', 0.95], env: 1.1, fog: '#a4adb3', exp: 0.95, gnd: '#63645f', wet: 1 },
  dusk: { sky: 'sky_dusk', sk: 1.15, sun: '#ffa984', si: 1.7, dir: [-0.9, 0.42, -0.3], hemi: ['#aab0d6', '#6b6470', 0.8], env: 0.9, fog: '#8f8799', exp: 1.05, gnd: '#4f4b52', lamps: 0.6 },
  night: { sky: 'sky_dusk', sk: 0.11, sun: '#a3b8ea', si: 1.05, dir: [0.5, 1, 0.35], hemi: ['#6f83b4', '#3a3e4c', 0.8], env: 0.24, fog: '#10141f', exp: 1.15, gnd: '#1b1e26', lamps: 1 },
};
const GROUND = {
  lot: ['asphalt', '#d6d8da', 7, 'grass'], street: ['asphalt', '#c9cbcd', 7, 'grass'], yard: ['asphalt', '#e6e2da', 8, 'gravel'], depot: ['asphalt', '#d4d5d6', 8, 'asphalt'],
  camp: ['gravel', '#c9b894', 3.2, 'grass'], farm: ['dirt', '#d8c4a4', 7, 'grass'], harbour: ['paver', '#cfcdc6', 5, 'paver'], fuel: ['asphalt', '#cfd1d3', 7, 'grass'],
};
export function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const wind = { value: 0 };
// Canopies between the camera and these two spots (view space xyz + radius) thin out, so a tree never hides the bay.
export const cut = [{ value: new THREE.Vector4() }, { value: new THREE.Vector4() }];

// ---- ground -------------------------------------------------------------------------------------------
// World-space tiling with a second, rotated large-scale sample to hide repetition, and puddles when wet.
function ground(w, l, x, z, y, [name, tint, tile], wet, order = 0) {
  const m = new THREE.MeshStandardMaterial({ color: tint, map: TEX[name], normalMap: TEX[name + '_n'] || null, roughness: name === 'grass' ? 1 : 0.92, envMapIntensity: wet ? 0.42 : 0.6 });
  if (m.normalMap) m.normalScale.setScalar(name === 'asphalt' ? 0.9 : 1.1);
  m.onBeforeCompile = (s) => {
    s.uniforms.uWet = { value: name === 'grass' ? wet * 0.25 : wet };
    s.fragmentShader = 'uniform float uWet; float gMacro; float gPud;\n' + s.fragmentShader
      .replace('#include <map_fragment>', `vec4 t1 = texture2D(map, vMapUv); vec4 t2 = texture2D(map, mat2(.8,-.6,.6,.8) * vMapUv * .173 + .31); vec4 t3 = texture2D(map, mat2(.6,.8,-.8,.6) * vMapUv * .031);
        gMacro = dot(t3.rgb, vec3(.333)); float g2 = dot(t2.rgb, vec3(.333));
        gPud = uWet * smoothstep(.0, .10, ${name === 'asphalt' ? '.10' : '.38'} - g2 * .55 - gMacro * .55 + .02);
        vec3 gc = t1.rgb * mix(.72, 1.28, smoothstep(.12, .62, g2 * .5 + gMacro * .5)); ${name === 'paver' ? 'gc = mix(gc, vec3(dot(gc, vec3(.35, .5, .15))) * vec3(1.03, 1., .95), .6);' : ''} gc *= mix(1., .5, uWet * .9); gc *= mix(1., .55, gPud); diffuseColor.rgb *= gc;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .5, uWet * .85); roughnessFactor = mix(roughnessFactor, .03, gPud);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(mix(normal, nonPerturbedNormal, gPud * .97));');
  };
  m.customProgramCacheKey = () => 'ground-' + name;
  if (!m.normalMap) { const f = m.onBeforeCompile; m.onBeforeCompile = (s) => { f(s); s.fragmentShader = s.fragmentShader.replace('normal = normalize(mix(normal, nonPerturbedNormal, gPud * .97));', ''); }; }
  const g = new THREE.PlaneGeometry(w, l).rotateX(-HP), uv = g.attributes.uv, P = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (P.getX(i) + x) / tile, -(P.getZ(i) + z) / tile);
  const q = new THREE.Mesh(g, m); q.position.set(x, y, z); q.receiveShadow = true; q.renderOrder = order; m.userData.own = true; return q;
}

// ---- sky ----------------------------------------------------------------------------------------------
function skyDome(L) {
  const az = Math.atan2(L.dir[2], L.dir[0]), t = TEX[L.sky], uSun = { sky_day: 0.62, sky_morning: 0.6, sky_golden: 0.635, sky_overcast: 0.58, sky_dusk: 0.62 }[L.sky];
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: t }, k: { value: L.sk }, r: { value: uSun - az / (2 * Math.PI) }, f: { value: new THREE.Color(L.fog) }, n: { value: L.lamps === 1 ? 1 : 0 }, hz: { value: 1 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform sampler2D t; uniform float k, r, n; uniform vec3 f; varying vec3 d;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main(){ vec3 q = normalize(d); float v = clamp(asin(clamp(q.y,-1.,1.)) / 1.5708, .004, .996); vec2 uv = vec2(atan(q.z, q.x) / 6.28318 + r, v);
      vec3 c = textureLod(t, uv, 0.).rgb * k; if (n > .5) { c = c * vec3(.55,.75,1.25); vec2 g = floor(vec2(atan(q.z,q.x) * 420., q.y * 420.)); c += step(.9985, h(g)) * h(g + 3.) * .55 * smoothstep(.08,.4,q.y); }
      c = mix(f * mix(1., 1.25, k * .3), c, smoothstep(-.005, .16, q.y)); gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  t.wrapT = THREE.ClampToEdgeWrapping;
  const s = new THREE.Mesh(new THREE.SphereGeometry(300, 40, 24), m); s.frustumCulled = false; s.userData.sky = true; s.renderOrder = -10; m.userData.own = true; return s;
}
const envCache = {};
export function envFor(renderer, key) {
  if (!envCache[key]) {
    const s = new THREE.Scene(), L = LIGHTS[key]; const d = skyDome({ ...L, sk: L.sk * (key === 'night' ? 6 : 1) }); s.add(d);
    const g = new THREE.Mesh(new THREE.CircleGeometry(280, 32).rotateX(-HP), new THREE.MeshBasicMaterial({ color: new THREE.Color(L.gnd) })); g.position.y = -2; s.add(g);
    const p = new THREE.PMREMGenerator(renderer); envCache[key] = p.fromScene(s, 0, 0.1, 400, { size: 256 }).texture; p.dispose();
  }
  return envCache[key];
}

// ---- foliage --------------------------------------------------------------------------------------------
function leafMat(tex, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.75, vertexColors: true, envMapIntensity: 0.7, ...o });
  m.onBeforeCompile = (s) => {
    s.uniforms.uT = wind;
    s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3][0] * .7 + instanceMatrix[3][2] * .5;
      #else
        float ph = position.x * .7 + position.z * .5;
      #endif
      float sw = max(0., position.y - .1) * .012; transformed.x += sin(uT * 1.3 + ph + position.y) * sw + sin(uT * 4.1 + position.z * 5. + ph) * .008; transformed.z += cos(uT * 1.1 + ph) * sw * .7;`);
    // keep card normals facing the light evenly on both sides: foliage reads as a volume, not as planes
    s.uniforms.cutA = cut[0]; s.uniforms.cutB = cut[1];
    s.fragmentShader = `uniform vec4 cutA, cutB;
      float thin(vec4 c, vec3 p) { if (c.w <= 0.) return 1.; float t = dot(p, c.xyz) / dot(c.xyz, c.xyz); return t > .97 ? 1. : mix(.16, 1., smoothstep(c.w * .75, c.w * 1.1, length(p - c.xyz * t) / max(t, .1))); }\n` + s.fragmentShader
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n if (min(thin(cutA, -vViewPosition), thin(cutB, -vViewPosition)) < fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))))) discard;');
  };
  m.shadowSide = THREE.DoubleSide; return m;
}
let FOL;
function foliage() {
  if (FOL) return FOL;
  const cards = (list) => {                                 // [centre, normal, size, spin, shade]
    const g = []; const q = new THREE.Quaternion(), e = new THREE.Quaternion(), M = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1);
    for (const [c, n, s, spin, sh, vn] of list) {
      const p = new THREE.PlaneGeometry(s, s); q.setFromUnitVectors(Z, new THREE.Vector3(...n).normalize()); e.setFromAxisAngle(Z, spin); q.multiply(e); p.applyMatrix4(M.compose(new THREE.Vector3(...c), q, new THREE.Vector3(1, 1, 1)));
      const N = p.attributes.normal, v = new THREE.Vector3(...(vn || n)).normalize(); for (let i = 0; i < 4; i++) N.setXYZ(i, v.x, v.y, v.z);
      p.setAttribute('color', new THREE.Float32BufferAttribute(Array(4).fill([sh, sh, sh]).flat(), 3)); g.push(p);
    }
    return mergeGeometries(g);
  };
  const decid = (seed, H, R, n) => {
    const r = rng(seed), list = [], lobes = [[0, H * 0.72, 0, R]]; for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(), d = R * 0.62; lobes.push([Math.cos(a) * d, H * (0.52 + r() * 0.3), Math.sin(a) * d, R * (0.55 + r() * 0.2)]); }
    for (let i = 0; i < n; i++) { const L = lobes[i % lobes.length], u = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - u * u), d = [Math.cos(a) * s, u, Math.sin(a) * s], k = L[3] * (0.72 + r() * 0.3), c = [L[0] + d[0] * k, L[1] + d[1] * k * 0.85, L[2] + d[2] * k]; const out = [c[0], c[1] - H * 0.55, c[2]], sh = Math.min(1.15, 0.42 + 0.62 * Math.min(1, Math.hypot(...out) / (R * 1.35)) * (0.75 + 0.35 * Math.max(-0.4, d[1])));
      list.push([c, [d[0] + (r() - 0.5) * 1.3, d[1] * 0.8 + (r() - 0.5) * 1.3, d[2] + (r() - 0.5) * 1.3], 0.95 + r() * 0.55, r() * 6, sh, [out[0], out[1] * 0.9 + 0.35, out[2]]]); }
    return cards(list);
  };
  const trunk = (H, r0, limbs, seed) => { const k = new Kit(), r = rng(seed); k.cyl('bark', '#b9a892', r0 * 0.55, r0, H * 0.62, 0, H * 0.31, 0, 0, 0, 0, 9); k.cyl('bark', '#b9a892', r0 * 0.95, r0 * 1.5, 0.35, 0, 0.17, 0, 0, 0, 0, 9); for (let i = 0; i < limbs; i++) { const a = i * 6.283 / limbs + r(), h = H * (0.36 + r() * 0.16); k.beam('bark', '#a99782', [0, h, 0], [Math.cos(a) * H * 0.2, h + H * 0.24, Math.sin(a) * H * 0.2], r0 * 0.5, r0 * 0.5); } return k.build().children[0].geometry; };
  const fir = (seed, H) => {
    const r = rng(seed), g = [], M = new THREE.Matrix4(); const rows = 15;
    for (let j = 0; j < rows; j++) { const f = j / rows, y0 = 0.9 + f * (H - 1.1), len = (1 - f) * H * 0.27 + 0.45, n = 9 - Math.floor(f * 4); for (let i = 0; i < n; i++) { const a = i * 6.283 / n + j * 0.7 + r() * 0.3, y = y0 + (r() - 0.5) * 0.5 * (1 - f), p = new THREE.PlaneGeometry(len * 1.5, len, 1, 1); p.translate(0, len * 0.5, 0); p.applyMatrix4(M.makeRotationX(HP + 0.42 - f * 0.7 + (r() - 0.5) * 0.5)); p.applyMatrix4(M.makeRotationY(a)); p.translate(0, y, 0); const N = p.attributes.normal, P = p.attributes.position, c = []; for (let q = 0; q < 4; q++) { const x = P.getX(q), z = P.getZ(q), d = Math.hypot(x, z) || 1; N.setXYZ(q, x / d * 0.8, 0.6, z / d * 0.8); const sh = 0.45 + 0.75 * Math.min(1, d / len); c.push(sh, sh, sh); } p.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.push(p); } }
    return mergeGeometries(g);
  };
  const tuft = () => { const g = [], r = rng(4); for (let i = 0; i < 3; i++) { const p = new THREE.PlaneGeometry(0.62, 0.3); p.translate(0, 0.14, 0); p.rotateY(i * 1.05 + r() * 0.3); const N = p.attributes.normal; for (let q = 0; q < 4; q++) N.setXYZ(q, 0, 1, 0); p.setAttribute('color', new THREE.Float32BufferAttribute([1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 0.55, 0.55, 0.55, 0.55, 0.55, 0.55], 3)); g.push(p); } return mergeGeometries(g); };
  const hedgeUnit = () => { const r = rng(12), list = []; for (let i = 0; i < 34; i++) { const top = i % 3 === 0, x = (r() - 0.5) * 1.0, y = top ? 1.12 + r() * 0.1 : 0.12 + r() * 1.0, s = i % 2 ? 1 : -1, z = top ? (r() - 0.5) * 0.8 : s * (0.36 + r() * 0.08); list.push([[x, y, z], [(r() - 0.5) * 0.8, top ? 1 : 0.3 + (r() - 0.5) * 0.6, top ? (r() - 0.5) : s], 0.55 + r() * 0.2, r() * 6, 0.5 + 0.55 * y / 1.2, [0, 0.55 + y * 0.4, top ? 0 : s]]); } return cards(list); };
  FOL = { leaf: leafMat(TEX.leaves), firM: leafMat(TEX.fir, { color: '#c8d6c0' }), grass: leafMat(TEX.tuft, { alphaTest: 0.35 }),
    trees: [{ g: decid(3, 6.4, 1.9, 190), t: trunk(6.4, 0.17, 5, 3), m: 'leaf' }, { g: decid(8, 7.8, 2.2, 220), t: trunk(7.8, 0.21, 6, 8), m: 'leaf' }, { g: fir(5, 9), t: trunk(12, 0.17, 0, 2), m: 'firM' }], tuft: tuft(), hedge: hedgeUnit() };
  for (const T of FOL.trees) T.t.deleteAttribute('color2');
  return FOL;
}
function instances(geo, mat, list, { cast = true, receive = true } = {}) {      // list: [x, y, z, ry, s, tint?, sy?]
  if (!list.length) return new THREE.Group();
  const m = new THREE.InstancedMesh(geo, mat, list.length), c = new THREE.Color();
  list.forEach(([x, y, z, ry, s, t, sy], i) => { m.setMatrixAt(i, at(x, y, z, 0, ry, 0, [s, sy ?? s, s])); m.setColorAt(i, c.set(t || '#fff')); });
  m.castShadow = cast; m.receiveShadow = receive; m.userData.shared = true; m.computeBoundingSphere(); return m;
}

// ---- parts ------------------------------------------------------------------------------------------------
function container(k, x, y, z, a, c) {
  const col = ['#2f6488', '#9c4427', '#5f6d49', '#8b8f91', '#b7832f', '#6b2430'][c % 6], dark = new THREE.Color(col).multiplyScalar(0.75).getStyle();
  k.within(at(x, y, z, 0, -a * DEG, 0), () => {
    k.box('corr', col, 5.94, 2.36, 2.32, 0, 1.31, 0);
    for (const s of [-1, 1]) { for (const yy of [0.08, 2.54]) { k.box('steel', dark, 6.06, 0.15, 0.1, 0, yy, s * 1.17); k.box('steel', dark, 0.1, 0.15, 2.4, s * 2.98, yy, 0); } for (const q of [-1, 1]) k.box('steel', dark, 0.13, 2.6, 0.13, q * 2.97, 1.31, s * 1.155); }
    k.box('steel', col, 0.02, 2.34, 2.24, 3.0, 1.31, 0); for (const zz of [-0.85, -0.3, 0.3, 0.85]) { k.cyl('metal', '#b9bec1', 0.018, 0.018, 2.3, 3.04, 1.31, zz); k.round('steel', '#50565a', 0.03, 0.05, 0.3, 0.01, 3.05, 1.05, zz + 0.1); } k.box('matte', '#0b0c0d', 0.024, 2.3, 0.02, 3.0, 1.31, 0);
    k.box('enamel', '#e6e6e0', 0.012, 0.22, 0.75, 3.012, 2.15, 0.55); for (const s of [-1, 1]) k.box('enamel', '#e6e6e0', 1.3, 0.24, 0.02, -1.9, 2.1, s * 1.165);
  });
}
function numberPlate(n) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#f0b01c'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#121416'; x.font = '900 104px Overpass, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 64, 72);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function buildCone() {
  const k = new Kit(); k.round('rubber', '#1b1c1e', 0.38, 0.04, 0.38, 0.012, 0, 0.02, 0);
  k.add('matte', new THREE.LatheGeometry([[0.14, 0.03], [0.128, 0.09], [0.034, 0.7], [0.02, 0.72], [0, 0.72]].map((p) => new THREE.Vector2(...p)), 24), '#f04e14');
  for (const [y, h] of [[0.44, 0.13], [0.25, 0.08]]) { const r = (q) => 0.129 - (q - 0.09) / 0.61 * 0.094 + 0.002; k.cyl('enamel', '#f5f5f2', r(y + h / 2), r(y - h / 2), h, 0, y, 0, 0, 0, 0, 24); }
  return k.build();
}
function lampPost(k, x, z, s, L, lit) {
  k.cyl('steel', '#6d7479', 0.045, 0.085, 6.2, x, 3.1, z, 0, 0, 0, 10); k.cyl('concrete', '#b5b3ac', 0.2, 0.24, 0.3, x, 0.15, z, 0, 0, 0, 14);
  k.tube('steel', '#6d7479', [[x, 6.1, z], [x + s * 0.4, 6.45, z], [x + s * 1.35, 6.5, z]], 0.035, 12); k.round('steel', '#3b4146', 0.75, 0.08, 0.26, 0.035, x + s * 1.6, 6.5, z);
  k.box('glow', lit ? '#fff3d6' : '#c9ccc8', 0.55, 0.015, 0.18, x + s * 1.6, 6.455, z); if (lit) L.push([x + s * 1.6, 6.4, z]);
}
function windowAt(k, x, y, z, ry, w, h, lit, frame = '#e9e8e2') {
  k.within(at(x, y, z, 0, ry, 0), () => {                                            // faces +z
    k.box('glass', '#131a20', w, h, 0.02, 0, 0, 0.0); if (lit) k.box('glow', lit, w * 0.94, h * 0.94, 0.022, 0, 0, 0.0);
    for (const s of [-1, 1]) { k.box('enamel', frame, 0.07, h + 0.12, 0.12, s * w / 2, 0, 0.03); k.box('enamel', frame, w + 0.12, 0.07, 0.12, 0, s * h / 2, 0.03); }
    k.box('enamel', frame, 0.045, h, 0.07, 0, 0, 0.03); k.box('concrete', '#d5d2c9', w + 0.3, 0.07, 0.24, 0, -h / 2 - 0.07, 0.08);
  });
}
// Town house: textured walls, framed windows, a door per unit, pitched tile roof or parapet.
function house(k, x, z, w, h, l, rnd, { mat, tint, pitched = true, lit = 0, faces = [1, 1, 1, 1], ground: gf = true } = {}) {
  mat ||= rnd() < 0.5 ? 'brick' : 'plaster'; tint ||= mat === 'brick' ? ['#ffffff', '#e8cdb8', '#d6c3b4'][rnd() * 3 | 0] : ['#f1ece0', '#e6d9bf', '#d9dedd', '#efe3d6'][rnd() * 4 | 0];
  k.box(mat, tint, w, h, l, x, h / 2, z); k.box('concrete', '#a9a69e', w + 0.08, 0.5, l + 0.08, x, 0.25, z);
  const glow = () => (rnd() < lit ? ['#ffd48a', '#ffc36b', '#ffe6b8'][rnd() * 3 | 0] : null), floors = Math.max(1, Math.round(h / 2.9)), fh = h / floors;
  for (let f = 0; f < floors; f++) {
    const y = f * fh + fh * 0.54;
    for (const [i, s] of [[0, -1], [1, 1]]) if (faces[i]) { const n = Math.max(1, Math.floor(l / 2.6)); for (let q = 0; q < n; q++) { const zz = z - l / 2 + (q + 0.5) * l / n; if (gf && f === 0 && q % 3 === 1) { k.box('enamel', ['#22384a', '#5a1f1f', '#2e4a3a'][rnd() * 3 | 0], 0.1, 2.15, 1.0, x + s * w / 2, 1.18, zz); k.box('concrete', '#cfccc3', 0.5, 0.14, 1.4, x + s * (w / 2 + 0.2), 0.07, zz); k.box('glass', '#1a232a', 0.12, 0.35, 0.8, x + s * w / 2, 2.05, zz); } else windowAt(k, x + s * w / 2, y, zz, s * HP, 1.15, 1.4, glow()); } }
    for (const [i, s] of [[2, -1], [3, 1]]) if (faces[i]) { const n = Math.max(1, Math.floor(w / 3.2)); for (let q = 0; q < n; q++) windowAt(k, x - w / 2 + (q + 0.5) * w / n, y, z + s * l / 2, s > 0 ? 0 : Math.PI, 1.15, 1.4, glow()); }
  }
  if (pitched) {
    const rh = w * 0.34, sl = Math.hypot(w / 2 + 0.35, rh), an = Math.atan2(rh, w / 2 + 0.35), tone = ['#ffffff', '#b9a79c', '#8f8b89'][rnd() * 3 | 0];
    for (const s of [-1, 1]) k.within(at(x + s * (w / 4 + 0.175), h + rh / 2 + 0.05, z, 0, 0, -s * an), () => k.add('roof', new THREE.BoxGeometry(sl, 0.14, l + 0.6), tone));
    const g = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [0, rh]].map((p) => new THREE.Vector2(...p))); k.add(mat, new THREE.ExtrudeGeometry(g, { depth: l, bevelEnabled: false }), tint, at(x, h, z - l / 2));
    k.box('brick', '#d8c0b0', 0.7, 1.5, 0.7, x + w * 0.18, h + rh * 0.9, z + l * 0.28); for (const s of [-1, 1]) k.box('steel', '#50565a', 0.12, 0.1, l + 0.6, x + s * (w / 2 + 0.38), h - 0.04, z);
  } else { k.box('concrete', '#bdbab2', w + 0.24, 0.45, l + 0.24, x, h + 0.1, z); k.box('steel', '#8d9397', 1.6, 0.9, 1.4, x, h + 0.7, z + l * 0.2); }
}
function warehouse(k, o, cx, group, lit, lamps) {
  const s = o.x < cx ? 1 : -1, fx = o.x + s * o.w / 2, home = o.style === 'home', shop = o.style === 'shop', barn = o.style === 'barn';
  if (home) { house(k, o.x, o.z, o.w, 5.6, 15, rng(o.l * 7 | 0), { lit: lit ? 0.45 : 0, faces: [s < 0, s > 0, 1, 1], ground: false, mat: 'brick' }); k.box('enamel', '#dfe0dc', 0.12, 2.3, 3.1, fx, 1.2, o.doors[Math.min(1, o.doors.length - 1)] ?? o.z); for (let i = 0; i < 5; i++) k.box('enamel', '#b9bbb8', 0.13, 0.02, 3.1, fx, 0.45 + i * 0.44, o.doors[Math.min(1, o.doors.length - 1)] ?? o.z); return; }
  if (barn) {
    k.box('planks', '#ff8a68', o.w, 5.2, o.l, o.x, 2.6, o.z); const rh = 2.6; for (const q of [-1, 1]) k.within(at(o.x + q * (o.w / 4 + 0.2), 5.2 + rh / 2, o.z, 0, 0, -q * Math.atan2(rh, o.w / 2 + 0.4)), () => k.add('corr', new THREE.BoxGeometry(Math.hypot(rh, o.w / 2 + 0.4), 0.1, o.l + 0.8), '#8c9194'));
    const g = new THREE.Shape([[-o.w / 2, 0], [o.w / 2, 0], [0, rh]].map((p) => new THREE.Vector2(...p))); k.add('planks', new THREE.ExtrudeGeometry(g, { depth: o.l, bevelEnabled: false }), '#ff8a68', at(o.x, 5.2, o.z - o.l / 2));
    for (const z of o.doors) { k.box('matte', '#0d0a08', 0.06, 3.5, 3.4, fx, 1.75, z); for (const q of [-1, 1]) { k.box('enamel', '#e6e2d6', 0.14, 3.7, 0.18, fx, 1.85, z + q * 1.8); k.box('planks', '#ff9474', 0.1, 3.4, 1.75, fx + s * 0.1, 1.75, z + q * 2.75); k.beam('enamel', '#e6e2d6', [fx + s * 0.17, 0.15, z + q * 1.95], [fx + s * 0.17, 3.3, z + q * 3.55], 0.14, 0.04); } k.box('enamel', '#e6e2d6', 0.14, 0.2, 3.9, fx, 3.65, z); }
    return;
  }
  k.box('corr', shop ? '#dcdcd6' : '#c7ccd0', o.w, o.h, o.l, o.x, o.h / 2, o.z); k.box('concrete', '#b2b0a9', o.w + 0.08, 1.15, o.l + 0.08, o.x, 0.57, o.z);
  k.box('enamel', shop ? '#1d5b3c' : '#27486a', o.w + 0.24, 0.85, o.l + 0.24, o.x, o.h - 0.25, o.z); k.box('steel', '#40464b', o.w + 0.3, 0.1, o.l + 0.3, o.x, o.h + 0.2, o.z);
  for (let z = o.z - o.l / 2 + 1; z < o.z + o.l / 2; z += 9) k.cyl('steel', '#8d9498', 0.06, 0.06, o.h - 0.8, fx + s * 0.09, o.h / 2, z);
  if (shop) { const z = o.doors[0] ?? o.z; for (const d of [-7.5, 7.5]) { k.box('glass', '#1b252c', 0.06, 2.2, 4.6, fx + s * 0.05, 1.5, o.z + d); if (lit) k.box('glow', '#ffe9bd', 0.062, 2.1, 4.5, fx + s * 0.05, 1.5, o.z + d); for (let i = 0; i <= 3; i++) k.box('enamel', '#e9e9e4', 0.12, 2.3, 0.07, fx + s * 0.07, 1.5, o.z + d - 2.3 + i * 1.533); k.box('enamel', '#1d5b3c', 1.2, 0.12, 5, fx + s * 0.6, 2.85, o.z + d); } void z; return; }
  o.doors.forEach((z, i) => {
    k.box('rubber', '#15171a', 0.34, 4.0, 3.8, fx + s * 0.06, 2.35, z); for (let j = 0; j < 7; j++) k.round('enamel', '#e4e5e1', 0.12, 0.42, 2.75, 0.02, fx + s * 0.2, 1.42 + j * 0.44, z); k.box('glass', '#1a242b', 0.13, 0.2, 0.7, fx + s * 0.205, 2.74, z);
    k.box('concrete', '#8f8d87', 0.5, 1.12, 3.0, fx + s * 0.1, 0.56, z); for (const q of [-1, 1]) { k.box('rubber', '#0f1012', 0.18, 0.62, 0.32, fx + s * 0.42, 0.85, z + q * 1.15); for (let j = 0; j < 4; j++) k.box('enamel', j % 2 ? '#15171a' : '#f0b01c', 0.02, 0.155, 0.3, fx + s * 0.36, 1.3 + j * 0.155, z + q * 1.72); }
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), new THREE.MeshStandardMaterial({ map: numberPlate(i + 1), roughness: 0.6, emissive: '#fff', emissiveMap: null, emissiveIntensity: 0.05 })); p.material.userData.own = true; p.position.set(fx + s * 0.09, 5.05, z); p.rotation.y = s * HP; group.add(p);
    const on = lit && (i === 1 || rng(i + 9)() > 0.4); k.round('steel', '#33383c', 0.35, 0.16, 0.6, 0.03, fx + s * 0.3, 5.75, z); k.box('glow', on ? '#fff2cf' : '#b8bab6', 0.28, 0.02, 0.5, fx + s * 0.32, 5.66, z); if (on) lamps.push([fx + s * 1.0, 5.6, z, i === 1 ? 1.4 : 0.6]);
    k.box('glow', i === 1 ? '#35e07a' : '#ff4030', 0.03, 0.14, 0.14, fx + s * 0.06, 2.6, z + 2.25); k.box('matte', '#101214', 0.05, 0.55, 0.26, fx + s * 0.04, 2.45, z + 2.25);
  });
}
function tent(k, x, z, a, c) {
  k.within(at(x, 0, z, 0, a, 0), () => {
    k.patch('matte', c, (u, v) => { const t = v * Math.PI, w = 1.5 * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.88)) ** 0.6); return [(u - 0.5) * 3.4, Math.sin(t) * w * 0.98, Math.cos(t) * w]; }, 16, 14, 0, [0, 0, 0]); k.patch('matte', '#1a1b1c', (u, v) => { const t = v * Math.PI * 0.6 + Math.PI * 0.2; return [1.2 + u * 0.4, Math.sin(t) * 1.05, Math.cos(t) * 0.5]; }, 4, 8, 0.03, [0, 0, 0]);
  });
}
function hay(k, x, z, a, rnd, y = 0) { k.within(at(x, y, z, 0, -a * DEG, 0), () => { k.round('straw', '#fff3d2', 2.36, 1.02, 1.2, 0.09, 0, 0.51, 0); for (const q of [-0.6, 0, 0.6]) k.box('matte', '#8d7440', 0.025, 1.04, 1.215, q, 0.512, 0); for (let i = 0; i < 26; i++) k.box('matte', ['#d9b968', '#bd9b4c', '#e6cb82'][i % 3], 0.16 + rnd() * 0.2, 0.008, 0.012, (rnd() - 0.5) * 2.5, 0.02 + rnd() * 1.0, (rnd() > 0.5 ? 1 : -1) * 0.61, rnd(), rnd() * 3, rnd() - 0.5); }); }
function crates(k, x, z, a, rnd) { k.within(at(x, 0, z, 0, -a * DEG, 0), () => { for (let j = 0; j < 2; j++) { const s = 1.12 - j * 0.12, y = j * 1.14 + 0.12; k.box('planks', '#e8d2ae', s, 1.0, s, 0, y + 0.5, 0, 0, j * 0.12, 0); for (const p of [-1, 1]) for (const q of [-1, 1]) k.box('planks', '#c0a479', 0.1, 1.02, 0.1, p * (s / 2 - 0.03), y + 0.5, q * (s / 2 - 0.03), 0, 0, 0); for (const yy of [0.06, 0.94]) k.box('planks', '#c0a479', s + 0.04, 0.1, s + 0.04, 0, y + yy, 0, 0, j * 0.12, 0); k.box('planks', '#8f7650', 1.15, 0.1, 1.15, 0, j * 1.14 + 0.05, 0); } void rnd; }); }
function fenceRun(k, x, z, w, l) { const alongX = w > l, n = Math.max(1, Math.round((alongX ? w : l) / 1.7)), L = alongX ? w : l; for (let i = 0; i <= n; i++) { const o = -L / 2 + i * L / n; k.box('planks', '#e0d3c0', 0.13, 1.35, 0.13, x + (alongX ? o : 0), 0.67, z + (alongX ? 0 : o)); } for (const y of [0.4, 0.78, 1.16]) k.box('planks', '#e8dcc9', alongX ? L : 0.05, 0.14, alongX ? 0.05 : L, x, y, z); }
function crane(k, x, z, h = 24) {
  const c = '#c9561d'; for (const sx of [-6, 6]) for (const sz of [-9, 9]) { k.box('steel', c, 0.9, h, 0.9, x + sx, h / 2, z + sz); k.box('steel', '#2b2f33', 1.6, 0.9, 2.6, x + sx, 0.45, z + sz); }
  for (const sx of [-6, 6]) { k.box('steel', c, 0.8, 1.1, 19, x + sx, h * 0.52, z); k.beam('steel', c, [x + sx, h * 0.52, z - 9], [x + sx, h, z + 9], 0.4, 0.4); } for (const sz of [-9, 9]) k.box('steel', c, 13, 0.9, 0.8, x, h * 0.52, z + sz);
  for (const s of [-1, 1]) k.box('steel', c, 46, 1.4, 0.7, x - 8, h + 0.6, z + s * 1.6); for (let i = 0; i < 14; i++) k.box('steel', c, 0.3, 0.3, 3.4, x - 30 + i * 3.4, h + 1.0, z); k.beam('steel', c, [x, h, z], [x, h + 9, z], 0.8, 0.8); k.beam('steel', '#55595c', [x, h + 9, z], [x - 28, h + 1, z], 0.16, 0.16); k.round('glass', '#26323a', 2.4, 2, 2, 0.1, x - 12, h - 1.2, z); for (const s of [-1, 1]) k.cyl('steel', '#333', 0.03, 0.03, 9, x - 16 + s * 2, h - 4.5, z);
  container(k, x - 16, h - 12, z, 90, 1);
}

// ---- the level ------------------------------------------------------------------------------------------------
export function buildWorld(level, renderer, rich = true) {
  const group = new THREE.Group(), south = new THREE.Group(), L = LIGHTS[level.light], theme = level.theme, G = GROUND[theme], rnd = rng(level.id.length * 31 + level.id.charCodeAt(0) * 7 + level.id.charCodeAt(level.id.length - 1)), F = foliage();
  const [x0, x1, z0, z1] = level.bounds, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = x1 - x0, D = z1 - z0, lit = !!L.lamps, wet = L.wet ? 1 : 0, lamps = [], sky = skyDome(L);
  group.add(sky, south);
  const outer = { grass: ['grass', '#e3ecc9', 4.2], gravel: ['gravel', '#c4b79c', 3.4], asphalt: ['asphalt', '#b9bbbd', 9], paver: ['paver', '#c3c0b8', 5] }[G[3]];
  group.add(ground(560, 560, cx, cz, -0.04, outer, wet, -2), ground(W + 0.6, D + 0.6, cx, cz, 0, G, wet, -1));
  // k: always there. ks: tall things south of the action, hidden from the outside cameras that stand over there.
  const k = new Kit(), ks = new Kit(), paint = new Kit(), LINE = '#e3e3dc', trees = [[], [], []], strees = [[], [], []], hedges = [], tufts = [];
  k.lod = ks.lod = true;
  const line = (x, z, w, l, a = 0, c = LINE) => paint.add('enamel', new THREE.PlaneGeometry(w, l).rotateX(-HP), c, at(x, 0, z, 0, a, 0));
  const isSouth = (x, z) => z > z1 + 0.5, K = (x, z) => (isSouth(x, z) ? ks : k);
  const tree = (x, z, s, type = rnd() < 0.5 ? 0 : 1) => (isSouth(x, z) ? strees : trees)[type].push([x, 0, z, rnd() * 6.28, s, ['#ffffff', '#e9f2d0', '#f6eec8', '#dfe9d8'][rnd() * 4 | 0]]);
  const hedge = (x, z, w, l, h = 1.15) => { const ax = w >= l, n = Math.max(1, Math.round((ax ? w : l) / 0.8)), len = ax ? w : l; k.box('matte', '#1d2a14', Math.max(0.3, w - 0.25), h * 0.86, Math.max(0.3, l - 0.25), x, h * 0.43, z); for (let i = 0; i < n; i++) { const o = -len / 2 + (i + 0.5) * len / n; hedges.push([x + (ax ? o : 0), 0, z + (ax ? 0 : o), (ax ? 0 : HP) + (i % 2 ? Math.PI : 0), 0.98, ['#dfe8c8', '#cfdcb8', '#e9efd2'][i % 3], h / 1.15]); } };

  // edge of the driveable area
  const kerbC = '#c4c2ba', e = 0.26, edge = (x, z, w, l) => { k.round('concrete', kerbC, w, 0.2, l, 0.03, x, 0.05, z); };
  if (!level.tutorial) {
    if (theme === 'farm' || theme === 'camp') { /* the rail or grass edge below marks it */ } else if (theme !== 'street') { edge(x0 - e / 2, cz, e, D + e * 2); edge(x1 + e / 2, cz, e, D + e * 2); }
    if (theme !== 'farm' && theme !== 'camp') { edge(cx, z0 - e / 2, W, e); edge(cx, z1 + e / 2, W, e); }
  }
  const b = level.bay;
  if (b && theme === 'lot') { const vert = Math.abs(b.a) === 90; for (const s of [-1, 1]) for (let i = 1; i < 9; i++) { const o = s * (b.w / 2 + i * 2.9), x = vert ? b.x + o : b.x, z = vert ? b.z : b.z + o; if (x < x0 || x > x1 || z < z0 || z > z1) continue; vert ? line(x, z, 0.11, b.l) : line(x, z, b.l, 0.11); } }
  if (level.tutorial) for (let i = -40; i <= 40; i += 5) { line(i, 0, 0.07, 80, 0, '#9ea1a3'); line(0, i, 80, 0.07, 0, '#9ea1a3'); }

  for (const o of level.obs) {
    const m = at(o.x, 0, o.z, 0, -(o.a || 0) * DEG, 0);
    if (o.t === 'car' || o.t === 'van') parkedCar(k, o.c, m, o.t); else if (o.t === 'lorry') parkedLorry(k, o.c, at(o.x, 0, o.z, 0, (o.x < cx ? Math.PI : 0) + Math.PI, 0)); else if (o.t === 'container') container(k, o.x, 0, o.z, o.a || 0, o.c || 0);
    else if (o.t === 'tree') { trees[1].push([o.x, 0, o.z, rnd() * 6, 0.92, '#f0f4dc']); k.cyl('matte', '#3f3325', 0.6, 0.66, 0.05, o.x, 0.025, o.z, 0, 0, 0, 20); }
    else if (o.t === 'hay') hay(k, o.x, o.z, o.a || 0, rnd); else if (o.t === 'crate') crates(k, o.x, o.z, 0, rnd); else if (o.t === 'hedge') hedge(o.x, o.z, o.w, o.l, 1.25); else if (o.t === 'fence') fenceRun(k, o.x, o.z, o.w, o.l); else if (o.t === 'wall') k.box('brick', '#fff', o.w, 1.4, o.l, o.x, 0.7, o.z);
    else if (o.t === 'kerb') k.round('concrete', kerbC, o.w, 0.17, o.l, 0.03, o.x, 0.085, o.z);
    else if (o.t === 'building') { warehouse(k, o, cx, group, lit, lamps); if (o.style === 'depot') for (const z of o.doors) for (const q of [-1, 1]) { const s = o.x < cx ? 1 : -1; line(o.x + s * (o.w / 2 + (b.l + 2.5) / 2), z + q * (b.w / 2), b.l + 2.5, 0.12, 0, '#d9a92e'); } }
  }

  // ---- scenery ----
  const built = (x, z, m = 3) => level.obs.some((o) => o.t === 'building' && Math.abs(x - o.x) < o.w / 2 + m && Math.abs(z - o.z) < o.l / 2 + m), outside = (x, z, m) => x < x0 - m || x > x1 + m || z < z0 - m || z > z1 + m;
  const scatter = (n, r0, r1, gap, types, ok = () => true) => { for (let i = 0, t = 0; i < n && t < n * 6; t++) { const a = rnd() * 6.283, r = r0 + (r1 - r0) * Math.sqrt(rnd()), x = cx + Math.cos(a) * (W / 2 + r), z = cz + Math.sin(a) * (D / 2 + r); if (!outside(x, z, gap) || built(x, z, 4) || !ok(x, z)) continue; i++; tree(x, z, 0.75 + rnd() * 0.55, types[rnd() * types.length | 0]); } };
  const row = (fx, z, dir, n, w, hMin, hMax, o) => { for (let i = 0; i < n; i++) { const l = 9 + rnd() * 5; if (!built(fx, z + dir * l / 2, 1)) house(K(fx, z), fx, z + dir * l / 2, w, hMin + rnd() * (hMax - hMin), l, rnd, { lit: lit ? 0.4 : 0, ...o }); z += dir * (l + 0.02); } };
  if (theme === 'lot') {
    if (!level.tutorial) { hedge(x0 - 1.1, cz, 0.9, D, 1.1); hedge(x1 + 1.1, cz, 0.9, D, 1.1); }
    for (let i = 0; i < 6; i++) house(k, cx - 52 + i * 20.5, z0 - 34 - rnd() * 5, 14 + rnd() * 5, 7 + rnd() * 7, 10, rnd, { lit: lit ? 0.4 : 0, faces: [1, 1, 0, 1], pitched: rnd() > 0.4 }); for (let i = 0; i < 5; i++) house(ks, cx - 44 + i * 22, z1 + 36 + rnd() * 5, 15, 7 + rnd() * 5, 10, rnd, { faces: [0, 0, 1, 0] });
    for (const z of [cz - D * 0.25, cz + D * 0.25]) { lampPost(k, x0 - 0.6, z, 1, lamps, lit); lampPost(k, x1 + 0.6, z, -1, lamps, lit); } scatter(46, 4, 48, 3.2, [0, 1, 1]);
  } else if (theme === 'street') {
    for (const s of [-1, 1]) { const X = s < 0 ? x0 : x1, hw = level.obs.some((o) => o.t === 'building' && Math.sign(o.x - cx) === s), pw = 3; if (!hw) { k.box('paver', '#d5d2ca', pw, 0.16, 190, X + s * pw / 2, 0.06, cz); k.round('concrete', kerbC, 0.18, 0.2, 190, 0.03, X + s * 0.09, 0.07, cz); row(X + s * (pw + 4.6), cz, -1, 5, 9, 5.6, 8.6, { faces: [s > 0, s < 0, 1, 1] }); row(X + s * (pw + 4.6), cz, 1, 5, 9, 5.6, 6.2, { faces: [s > 0, s < 0, 1, 1] }); } else { row(X + s * 7, z0 - 1, -1, 4, 9, 5.6, 8, { faces: [s > 0, s < 0, 1, 1] }); row(X + s * 7, z1 + 1, 1, 4, 9, 5.6, 7, { faces: [s > 0, s < 0, 1, 1] }); }
      for (let i = -2; i < 3; i++) { const z = cz + i * 17 + 4; if (hw && z > z0 && z < z1) continue; lampPost(K(X, z), X + s * 0.5, z, -s, lamps, lit); if (!hw && z + 8 < z1) tree(X + s * 1.6, z + 8, 0.62, 0); } }
    group.add(ground(W, 190, cx, cz, -0.012, G, wet, -1)); const zl = level.bay && Math.abs(level.bay.a) !== 90 ? (x0 < 0 && Math.abs(x0) > x1 ? x1 : x0) : 0, mid = Math.abs(level.bay.a) === 90 ? 0 : level.start.x * 0.35; void zl; for (let z = cz - 90; z < cz + 90; z += 4.5) line(mid, z, 0.13, 2.2);
  } else if (theme === 'yard') {
    for (let i = 0; i < Math.ceil(W / 6.6) + 2; i++) { const x = x0 + 1 + i * 6.5; for (let j = 0; j < 1 + (rnd() * 3 | 0); j++) container(k, x, j * 2.62, z0 - 3, 0, rnd() * 6 | 0); if (rnd() > 0.3) container(ks, x, 0, z1 + 3.5, 0, rnd() * 6 | 0); }
    for (let i = 0; i < Math.ceil(D / 6.8); i++) for (const s of [-1, 1]) { const x = s < 0 ? x0 - 2.2 : x1 + 2.2, z = z0 + 3.4 + i * 6.6; container(k, x, 0, z, 90, rnd() * 6 | 0); if (z < z0 + D * 0.4 && rnd() > 0.35) container(k, x, 2.62, z, 90, rnd() * 6 | 0); }
    crane(k, x1 + 40, z0 - 26, 26); for (const s of [-1, 1]) lampPost(k, s < 0 ? x0 - 0.45 : x1 + 0.45, cz, -s, lamps, lit); scatter(22, 24, 60, 14, [0, 1, 2]);
  } else if (theme === 'camp') {
    for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, x = s > 0 ? x1 + 4.5 + rnd() * 16 : x0 - 4.5 - rnd() * 16, z = z0 + rnd() * (D + 20); if (i < 12 && z < z1 - 2) tent(k, x, z, rnd() * 6, ['#b5532c', '#2f6d76', '#c79a35', '#4d6a37', '#6d4a76'][i % 5]); } 
    for (const [s, X] of [[-1, x0 - 6], [1, x1 + 6]]) { const z = z0 + D * (s > 0 ? 0.3 : 0.62); k.box('planks', '#e8d3b2', 1.9, 0.06, 0.85, X, 0.76, z); for (const q of [-1, 1]) { k.box('planks', '#e8d3b2', 1.9, 0.05, 0.28, X, 0.45, z + q * 0.75); for (const p of [-1, 1]) k.beam('planks', '#cdb48e', [X + p * 0.65, 0, z + q * 0.7], [X + p * 0.65, 0.74, z + q * 0.2], 0.08, 0.05); } parkedCar(k, s + 3, at(X + s * 7, 0, z - 6, 0, rnd() * 3, 0)); }
    house(k, cx, z0 - 26, 16, 4.6, 9, rnd, { mat: 'plaster', lit: lit ? 0.8 : 0 }); scatter(95, 3, 46, 2.6, [0, 1, 2, 2]); for (const s of [-1, 1]) lampPost(k, s < 0 ? x0 - 1 : x1 + 1, cz - 4, -s, lamps, lit);
  } else if (theme === 'farm') {
    const br = level.obs.find((o) => o.t === 'building'); fenceRun(k, cx, z0 - 0.3, W, 0.1); for (const [s, X] of [[-1, x0 - 0.3], [1, x1 + 0.3]]) if (!br || Math.sign(br.x - cx) !== s) fenceRun(k, X, cz, 0.1, D); fenceRun(k, cx, z1 + 0.3, W, 0.1);
    house(k, cx + 24, z0 - 24, 10, 5.8, 15, rnd, { mat: 'brick', lit: lit ? 0.6 : 0 }); warehouse(k, { x: cx - 20, z: z0 - 22, w: 14, h: 6, l: 22, doors: [z0 - 22], style: 'barn' }, cx, group, lit, lamps); for (const [x, h] of [[-8, 11], [-3, 9]]) { k.cyl('corr', '#dfe2e3', 2.1, 2.1, h, cx + x, h / 2, z0 - 24, 0, 0, 0, 28); k.cyl('metal', '#aab0b4', 0.3, 2.15, 1.3, cx + x, h + 0.65, z0 - 24, 0, 0, 0, 28); }
    for (let i = 0; i < 16; i++) { const a = rnd() * 6.28, r = 12 + rnd() * 34, x = cx + Math.cos(a) * (W / 2 + r), z = cz + Math.sin(a) * (D / 2 + r); if (!built(x, z, 2) && z < z1 && z > z0 - 10) k.within(at(x, 0.72, z, 0, rnd() * 6, 0), () => { k.cyl('straw', '#fff3d2', 0.72, 0.72, 1.25, 0, 0, 0, HP, 0, 0, 22); }); } scatter(34, 14, 60, 9, [0, 1]);
  } else if (theme === 'harbour') {
    const wx = level.bay.x < level.start.x - 6 ? 1 : -1, qx = (wx > 0 ? x1 : x0) + wx * 3, wm = new THREE.MeshStandardMaterial({ color: lit && L.lamps === 1 ? '#05090c' : '#17333b', roughness: 0.07, metalness: 0.1, normalMap: TEX.gravel_n.clone(), envMapIntensity: 1.5 }); wm.normalMap.repeat.set(26, 60); wm.normalMap.needsUpdate = true; wm.normalScale.set(0.22, 0.22); wm.userData.own = true; wm.userData.water = true;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(150, 400).rotateX(-HP), wm); water.position.set(qx + wx * 75, -0.02, cz); group.add(water); group.userData.water = wm.normalMap;
    k.box('concrete', '#b3b0a7', 0.9, 0.42, 400, qx, 0.1, cz); for (let i = -6; i < 7; i++) { k.cyl('steel', '#23272a', 0.16, 0.22, 0.5, qx - wx * 0.8, 0.25, cz + i * 7, 0, 0, 0, 14); k.cyl('steel', '#23272a', 0.27, 0.27, 0.1, qx - wx * 0.8, 0.52, cz + i * 7, 0, 0, 0, 14); }
    const sx = qx + wx * 13, sz = cz - 22; k.within(at(sx, 0, sz), () => { k.patch('paint', '#1d2c3c', (a, t) => { const s2 = a < 0.5 ? -1 : 1, q = Math.abs(a * 2 - 1), zz = 45 - 90 * q, w = 8 * Math.min(1, (1 - Math.max(0, (Math.abs(zz + 8) - 24) / 31) ** 2)); return [s2 * w * (0.86 + 0.14 * t), t * 8.5 - 0.5, zz]; }, 60, 5, 0, [0, 0, 0]); k.box('steel', '#7c2a21', 15.4, 0.3, 66, 0, 7.9, 0); for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) for (let q = 0; q < 1 + (rnd() * 3 | 0); q++) container(k, -5.2 + j * 2.6, 8.1 + q * 2.62, -22 + i * 6.8, 90, rnd() * 6 | 0); k.box('enamel', '#e9e9e4', 13, 12, 7, 0, 14, 24); for (let y = 0; y < 4; y++) k.box('glass', '#18222a', 13.1, 0.9, 7.1, 0, 10.5 + y * 2.7, 24); k.cyl('enamel', '#b3341e', 1.4, 1.6, 5, 0, 22, 27); });
    crane(k, qx - wx * 9 * (W > 30 ? 0 : -0.2) - wx * -4, z0 - 26, 25); const ox = wx > 0 ? x0 - 3 : x1 + 3, os = -wx; for (let i = 0; i < Math.ceil(D / 6.8) + 2; i++) { const z = z0 + i * 6.6; for (let j = 0; j < (z < cz ? 1 + (rnd() * 3 | 0) : 1); j++) container(k, ox + os * 1, j * 2.62, z, 90, rnd() * 6 | 0); } for (let i = 0; i < 5; i++) container(ks, x0 + i * 6.8, 0, z1 + 9, 0, rnd() * 6 | 0);
    for (let i = 0; i < 3; i++) house(k, ox + os * 34, z0 - 20 + i * 26, 22, 9, 22, rnd, { mat: 'plaster', pitched: false, lit: lit ? 0.3 : 0 }); for (const d of [-0.25, 0.3]) lampPost(k, wx > 0 ? x1 + 0.6 : x0 - 0.6, cz + D * d, -wx, lamps, lit);
  } else if (theme === 'fuel') {
    const s = level.bay.x < level.start.x ? 1 : -1, X = (s > 0 ? x1 : x0) + s * 8, Z = cz - 3; k.round('enamel', '#e9eae6', 11, 0.75, 17, 0.08, X, 5.4, Z); k.box('enamel', '#1d5b3c', 11.06, 0.32, 17.06, X, 5.36, Z); for (const z of [-5, 5]) { k.box('metal', '#c3c8ca', 0.4, 5.1, 0.4, X, 2.55, Z + z); k.round('concrete', '#c4c2ba', 1.3, 0.2, 5.4, 0.06, X, 0.1, Z + z); for (const q of [-1.4, 1.4]) { k.round('enamel', '#e9eae6', 0.6, 1.75, 0.95, 0.06, X, 1.05, Z + z + q); k.box('enamel', '#1d5b3c', 0.62, 0.35, 0.97, X, 1.72, Z + z + q); for (const p of [-1, 1]) { k.box('glow', '#2b3a40', 0.01, 0.25, 0.5, X + p * 0.306, 1.4, Z + z + q); k.tube('rubber', '#0f1011', [[X + p * 0.3, 1.2, Z + z + q + 0.3], [X + p * 0.5, 0.6, Z + z + q + 0.45], [X + p * 0.34, 0.95, Z + z + q + 0.52]], 0.018); } } } for (const z of [-5, 0, 5]) for (const q of [-2.6, 2.6]) k.box('glow', '#fffdf2', 0.8, 0.02, 0.8, X + q, 5.0, Z + z);
    parkedCar(k, 2, at(X - s * 2.6, 0, Z + 3, 0, HP, 0)); for (let i = 0; i < 5; i++) house(k, cx - 40 + i * 19, z0 - 30, 14, 6 + rnd() * 3, 10, rnd, { faces: [1, 1, 0, 1] }); scatter(44, 6, 50, 5, [0, 1], (x) => Math.sign(x - cx) !== s || Math.abs(x - cx) > W / 2 + 16); lampPost(k, s > 0 ? x0 - 0.6 : x1 + 0.6, cz, s, lamps, lit);
  } else if (theme === 'depot') {
    const bl = level.obs.find((o) => o.t === 'building'), side = bl.x < cx ? 1 : -1, ox = side > 0 ? x1 : x0; for (let i = 0; i < Math.ceil(W / 6.7); i++) { const x = x0 + 3.2 + i * 6.6; for (let j = 0; j < 1 + (rnd() * 2.4 | 0); j++) container(k, x, j * 2.62, z0 - 3.6, 0, rnd() * 6 | 0); }
    fenceRun(k, ox + side * 0.5, cz, 0.1, D); for (let i = 0; i < 3; i++) parkedLorry(k, i, at(ox + side * 7.5, 0, z0 + 7 + i * 5.2, 0, side > 0 ? 0 : Math.PI, 0)); for (const d of [-0.28, 0.2]) lampPost(k, ox + side * 1, cz + D * d, -side, lamps, lit); lampPost(ks, cx, z1 + 1, 1, lamps, lit);
    house(k, cx + side * (W / 2 + 40), cz - 10, 22, 10, 44, rnd, { mat: 'plaster', pitched: false, lit: lit ? 0.2 : 0 }); for (let i = 0; i < 4; i++) house(ks, cx - 40 + i * 26, z1 + 34, 20, 8, 12, rnd, { pitched: false, mat: 'plaster', faces: [0, 0, 1, 0] }); scatter(26, 18, 60, 16, [0, 1]);
  }
  // distant tree line closes the horizon
  for (let i = 0; i < 74; i++) { const a = i / 74 * 6.283 + rnd() * 0.05, r = 92 + rnd() * 24; tree(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 1.25 + rnd() * 0.7, [0, 1, 1, 2][rnd() * 4 | 0]); }
  if (rich && outer[0] === 'grass' && !level.tutorial) for (let i = 0; i < 1500; i++) { const a = rnd() * 6.283, r = 0.2 + rnd() ** 1.7 * 16, vx = rnd() < 0.5, x = vx ? (rnd() < 0.5 ? x0 - r : x1 + r) : x0 - 8 + rnd() * (W + 16), z = vx ? z0 - 8 + rnd() * (D + 16) : (rnd() < 0.5 ? z0 - r : z1 + r); void a; if (outside(x, z, 0.15) && !built(x, z, 0.2)) tufts.push([x, -0.03, z, rnd() * 6, 0.6 + rnd() * 0.8, ['#ffffff', '#f2f5cf', '#dfeec2'][rnd() * 3 | 0]]); }

  F.trees.forEach((T, i) => { for (const [list, to] of [[trees[i], group], [strees[i], south]]) { const near = list; const isNear = (t) => Math.hypot(t[0] - cx, t[2] - cz) < Math.max(W, D) / 2 + 20, c = near.filter(isNear), f = near.filter((t) => !isNear(t)); to.add(instances(T.g, F[T.m], c), instances(T.t, MATS.bark, c), instances(T.g, F[T.m], f, { cast: false, receive: false }), instances(T.t, MATS.bark, f, { cast: false, receive: false })); } });
  group.add(instances(F.hedge, F.leaf, hedges), instances(F.tuft, F.grass, tufts, { cast: false }));
  group.add(k.build()); if (k.blobs) group.add(...k.blobs); south.add(ks.build());
  const pm = paint.build({ cast: false }); pm.position.y = 0.011; pm.traverse((m) => { m.renderOrder = 0; }); group.add(pm);

  // light pools: a handful of real lamps nearest to the bay, the rest only glow
  const spots = [];
  if (lit) { const t = level.bay || { x: 0, z: 0 }; lamps.sort((p, q) => Math.hypot(p[0] - t.x, p[2] - t.z) - Math.hypot(q[0] - t.x, q[2] - t.z)); while (lamps.length < 4) lamps.push([cx, 6, cz, 0]);   // always four: a different number of lights would recompile every shader
    for (const [x, y, z, p = 1] of lamps.slice(0, 4)) { const s = new THREE.SpotLight('#ffdca6', 260 * L.lamps * p, 26, 1.05, 0.9, 2); s.position.set(x, y, z); s.target.position.set(x, 0, z); group.add(s, s.target); spots.push(s); } }
  if (wet) group.add(rain());
  group.userData.south = south; group.userData.sky = sky;
  return { group, light: L };
}
function rain() {
  const n = 900, p = new Float32Array(n * 6), r = rng(1); for (let i = 0; i < n; i++) { const x = (r() - 0.5) * 34, y = r() * 14, z = (r() - 0.5) * 34; p.set([x, y, z, x + 0.03, y + 0.42, z + 0.02], i * 6); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: wind, c: { value: new THREE.Vector3() } }, vertexShader: 'uniform float t; uniform vec3 c; varying float a; void main(){ vec3 p = position; float top = step(.5, fract(float(gl_VertexID) * .5) * 2.); float base = p.y - top * .42; p.y = mod(base - t * 9.5, 14.) + top * .42; p.x = mod(p.x - c.x + 17., 34.) - 17. + c.x; p.z = mod(p.z - c.z + 17., 34.) - 17. + c.z; a = .32; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }', fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(.8,.86,.92,a); }' });
  m.userData.own = true; const l = new THREE.LineSegments(g, m); l.frustumCulled = false; l.userData.rain = m; return l;
}
