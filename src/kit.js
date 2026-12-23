import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as A from './assets.js';

export { THREE, toCreasedNormals };
// Geometry is merged per surface class with vertex colours, so a whole scene is a few dozen draw calls.
// Classes with a `tile` get box-projected texture coordinates: one repeat every `tile` metres.
const S = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
export const MATS = {
  paint: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.15 }),
  enamel: S({ roughness: 0.38, metalness: 0.02 }),
  matte: S({ roughness: 0.82 }), rubber: S({ roughness: 0.93 }),
  glass: S({ roughness: 0.04, metalness: 0.55, envMapIntensity: 1.5 }),
  metal: S({ roughness: 0.32, metalness: 0.9 }), steel: S({ roughness: 0.55, metalness: 0.65 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  well: new THREE.MeshBasicMaterial({ color: '#060708', side: THREE.DoubleSide }),
  brick: S({ roughness: 0.9 }), plaster: S({ roughness: 0.92 }), concrete: S({ roughness: 0.88 }), paver: S({ roughness: 0.86 }),
  corr: S({ roughness: 0.5, metalness: 0.25 }), planks: S({ roughness: 0.85 }), roof: S({ roughness: 0.85 }), straw: S({ roughness: 0.95 }), bark: S({ roughness: 0.95 }),
};
const TILE = { brick: 1.5, plaster: 3.4, concrete: 3, paver: 1.9, corr: 1.5, planks: 1.7, roof: 2.2, bark: 1.1, straw: 0.9 };
for (const m of Object.values(MATS)) m.shadowSide = THREE.DoubleSide;
export const TEX = {};

function strawTex() {
  const c = document.createElement('canvas'), n = 512; c.width = c.height = n; const x = c.getContext('2d'); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  x.fillStyle = '#6d5426'; x.fillRect(0, 0, n, n); x.lineCap = 'round';
  for (let i = 0; i < 5200; i++) { const a = (r() - 0.5) * 1.5, l = 14 + r() * 46, X = r() * n, Y = r() * n, k = 0.35 + 0.65 * i / 5200; x.strokeStyle = `rgb(${(188 + r() * 60) * k | 0},${(150 + r() * 58) * k | 0},${(70 + r() * 46) * k | 0})`; x.lineWidth = 1 + r() * 2.2; for (const ox of [0, X < 60 ? n : -n]) { x.beginPath(); x.moveTo(X + ox, Y); x.lineTo(X + ox + Math.cos(a) * l, Y + Math.sin(a) * l); x.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function loadAssets(aniso, onStep = () => {}) {
  const names = Object.keys(A); let n = 0;
  await Promise.all(names.map(async (k) => {
    const i = new Image(); i.src = A[k]; await i.decode();
    const t = new THREE.Texture(i); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    t.colorSpace = k.endsWith('_n') ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.needsUpdate = true; TEX[k] = t; onStep(++n / names.length);
  }));
  for (const c of ['brick', 'plaster', 'concrete', 'paver', 'corr', 'planks', 'roof', 'bark']) { MATS[c].map = TEX[c]; if (TEX[c + '_n']) { MATS[c].normalMap = TEX[c + '_n']; } MATS[c].needsUpdate = true; }
  MATS.straw.map = strawTex(); MATS.straw.needsUpdate = true;
  MATS.corr.normalScale.set(1.6, 1.6); MATS.brick.normalScale.set(1.3, 1.3);
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _c = new THREE.Color();
export const at = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
  Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));

export class Kit {
  constructor() { this.parts = {}; this.base = new THREE.Matrix4(); }
  within(m, fn) { const keep = this.base.clone(); this.base.multiply(m); fn(); this.base.copy(keep); return this; }
  add(cls, geo, color, m) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (m) g.applyMatrix4(m);
    const P = g.attributes.position, N = g.attributes.normal, n = P.count, tile = TILE[cls];
    if (tile) {
      const uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i));
        uv[i * 2] = (ax > az && ax > ay ? P.getZ(i) : P.getX(i)) / tile; uv[i * 2 + 1] = (ay > ax && ay > az ? P.getZ(i) : P.getY(i)) / tile;
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    _m.copy(this.base); g.applyMatrix4(_m); _c.set(color);
    const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); (this.parts[cls] ||= []).push(g);
    return this;
  }
  box(cls, color, w, h, d, x, y, z, rx, ry, rz) { return this.add(cls, new THREE.BoxGeometry(w, h, d), color, at(x, y, z, rx, ry, rz)); }
  // `lod` kits (scenery) use boxes for small fittings and fewer segments everywhere: it is most of the triangle budget
  round(cls, color, w, h, d, r, x, y, z, rx, ry, rz) { const big = Math.max(w, h, d); return this.add(cls, this.lod && (r < 0.045 || big < 0.3) ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, this.lod || big < 0.22 ? 1 : 3, r), color, at(x, y, z, rx, ry, rz)); }
  cyl(cls, color, r1, r2, h, x, y, z, rx, ry, rz, seg = 16) { return this.add(cls, new THREE.CylinderGeometry(r1, r2, h, this.lod ? Math.min(seg, Math.max(r1, r2) < 0.1 ? 6 : Math.max(r1, r2) < 0.5 ? 10 : 20) : seg), color, at(x, y, z, rx, ry, rz)); }
  beam(cls, color, a, b, w, h) {                                                     // straight member between two points
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length(); _q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
    return this.add(cls, new THREE.BoxGeometry(len, h, w), color, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), _q.clone(), new THREE.Vector3(1, 1, 1)));
  }
  tube(cls, color, pts, r, seg = 24) { return this.add(cls, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), this.lod ? Math.ceil(seg / 2) : seg, r, this.lod ? 5 : 7), color); }
  // parametric patch: f(a, b) -> [x, y, z] over the unit square, facing away from `from` and lifted by `off`
  patch(cls, color, f, na, nb, off = 0, from = [0, 0.8, 0]) {
    const e = 1e-3, u = new THREE.Vector3(), v = new THREE.Vector3(), o = new THREE.Vector3(), c = new THREE.Vector3();
    const normal = (a, b) => { const a2 = a > 0.5 ? a - e : a + e, b2 = b > 0.5 ? b - e : b + e; o.set(...f(a, b)); u.set(...f(a2, b)).sub(o).multiplyScalar(a2 > a ? 1 : -1); v.set(...f(a, b2)).sub(o).multiplyScalar(b2 > b ? 1 : -1); return u.cross(v).normalize(); };
    const n0 = normal(0.5, 0.5), sg = n0.dot(c.copy(o).sub(new THREE.Vector3(from[0] ?? o.x, from[1] ?? o.y, from[2] ?? o.z))) < 0 ? -1 : 1, p = [], idx = [];
    for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) { const n = normal(i / na, j / nb).multiplyScalar(off * sg); p.push(o.x + n.x, o.y + n.y, o.z + n.z); }
    for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) { const k = i * (nb + 1) + j, l = k + nb + 1; sg > 0 ? idx.push(k, l, k + 1, l, l + 1, k + 1) : idx.push(k, k + 1, l, l, k + 1, l + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
    return this.add(cls, g, color);
  }
  build({ cast = true, receive = true, layer = 0 } = {}) {
    const group = new THREE.Group();
    for (const [cls, list] of Object.entries(this.parts)) {
      const flat = cls === 'glow' || cls === 'well', mesh = new THREE.Mesh(mergeGeometries(list), MATS[cls]);
      mesh.castShadow = cast && !flat; mesh.receiveShadow = receive && !flat; mesh.layers.set(layer); group.add(mesh);
    }
    return group;
  }
}
