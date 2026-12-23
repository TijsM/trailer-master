// Car bodywork as parametric surfaces: a rounded plan ring swept upwards, with wheel arches cut into the
// lower edge and lamps, grilles and windows laid on the very same surface so they wrap round corners.
import { THREE, toCreasedNormals, at } from './kit.js';

const lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

// Ring parameter u in [-1, 1]: 0 = middle of the tail, +-1 = middle of the nose, sign = side (+ is right).
//   |u| 0-.12 tail, .12-.2 rear corner, .2-.8 flank, .8-.88 front corner, .88-1 nose
export function ring(u, { x0, x1, b, rf, rr, bf = 0, br = 0 }) {
  const s = u < 0 ? -1 : 1, a = Math.abs(u); let x, z, nx, nz;
  if (a < 0.12) { x = x0; z = (b - rr) * a / 0.12; nx = -1; nz = 0; } else if (a < 0.2) { const t = (a - 0.12) / 0.08 * Math.PI / 2; x = x0 + rr - Math.cos(t) * rr; z = b - rr + Math.sin(t) * rr; nx = -Math.cos(t); nz = Math.sin(t); } else if (a < 0.8) { x = lerp(x0 + rr, x1 - rf, (a - 0.2) / 0.6); z = b; nx = 0; nz = 1; } else if (a < 0.88) { const t = (a - 0.8) / 0.08 * Math.PI / 2; x = x1 - rf + Math.sin(t) * rf; z = b - rf + Math.cos(t) * rf; nx = Math.sin(t); nz = Math.cos(t); } else { x = x1; z = (b - rf) * (1 - a) / 0.12; nx = 1; nz = 0; }
  const k = (z / b) ** 2; x -= bf * k * sm(x1 - 1.3, x1, x); x += br * k * sm(x0 + 1.1, x0, x);
  return { x, z: z * s, nx, nz: nz * s };
}
export const flankU = (x, c) => 0.2 + 0.6 * (x - c.x0 - c.rr) / (c.x1 - c.rf - c.x0 - c.rr);

// Make sure a surface faces outwards (walls) or upwards (decks).
function orient(g, up) {
  g.computeVertexNormals(); const P = g.attributes.position, N = g.attributes.normal; let d = 0;
  for (let i = 0; i < P.count; i++) d += up ? N.getY(i) : N.getZ(i) * P.getZ(i);
  if (d < 0) { const x = g.index.array; for (let i = 0; i < x.length; i += 3) { const t = x[i]; x[i] = x[i + 1]; x[i + 1] = t; } }
}
function skin(kit, cls, color, us, rows, point, crease = 0.55) {
  const N = us.length, p = [], idx = [];
  for (const u of us) for (let j = 0; j <= rows; j++) p.push(...point(u, j / rows));
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < rows; j++) { const k = i * (rows + 1) + j, l = k + rows + 1; idx.push(k, k + 1, l, l, k + 1, l + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); orient(g, false); g.computeVertexNormals();
  kit.add(cls, toCreasedNormals(g, crease), color);
}
// Roof / bonnet: bridges the left and right top edges, with crown.
function deck(kit, cls, color, us, edge, height, cols) {
  const p = [], idx = [], n = cols.length;
  for (const u of us) { const [x, y, z] = edge(u); for (const c of cols) p.push(x, y + height(x, c), z * c); }
  for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < n - 1; j++) { const k = i * n + j, l = k + n; idx.push(k, k + 1, l, l, k + 1, l + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); orient(g, true); g.computeVertexNormals();
  kit.add(cls, toCreasedNormals(g, 0.55), color);
}

const uniq = (a) => [...new Set(a.map((v) => +v.toFixed(5)))].sort((x, y) => x - y);
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
const COLS = [-1, -0.94, -0.8, -0.6, -0.35, 0, 0.35, 0.6, 0.8, 0.94, 1];

// c: { x0, x1, b, y0, belt(x), arches: [{x, r}], ... }  -> helpers bound to this body
export function carBody(kit, shell, c, color, { q = 1, cladding = true } = {}) {
  const A = c.wheelR + 0.07, flank = (x) => flankU(x, c);
  const us1 = [...span(0, 0.12, 4), ...span(0.12, 0.2, 5), ...span(0.2, 0.8, Math.round(30 * q)), ...span(0.8, 0.88, 6), ...span(0.88, 1, 5)];
  for (const ax of c.arches) for (let i = 0; i <= 14; i++) us1.push(flank(ax - Math.cos(i / 14 * Math.PI) * A * 0.9999));
  const half = uniq(us1.filter((u) => u >= 0 && u <= 1)), us = [...half.slice(1).reverse().map((u) => -u), ...half];
  const floor = (x, nz) => { if (Math.abs(nz) < 0.6) return c.y0; let y = c.y0; for (const ax of c.arches) { const d = Math.abs(x - ax); if (d < A) y = Math.max(y, c.wheelR + Math.sqrt(A * A - d * d)); } return y; };
  const top = (x) => c.belt(x), H = 0.055;
  const inset = (y, x, nx, nz) => {
    const T = top(x), h = (y - c.y0) / (T - c.y0), k = Math.max(0, (y - (T - H)) / H);
    const side = 0.045 * (1 - sm(0, 0.22, h)) + 0.05 * sm(0.5, 1, h) - 0.014 * Math.exp(-(((h - 0.66) / 0.05) ** 2));
    const front = 0.05 * (1 - sm(0, 0.18, h)) + (c.nose || 0.16) * sm(0.45, 1, h) ** 1.4, rear = 0.05 * (1 - sm(0, 0.18, h)) + (c.tail || 0.06) * sm(0.45, 1, h);
    return side * Math.abs(nz) + front * Math.max(0, nx) + rear * Math.max(0, -nx) + 0.05 * (1 - Math.sqrt(1 - Math.min(1, k) ** 2));
  };
  const surf = (u, y) => { const r = ring(u, c), i = inset(y, r.x, r.nx, r.nz); return [r.x - r.nx * i, y, r.z - r.nz * i]; };
  const point = (u, t) => { const r = ring(u, c), lo = floor(r.x, r.nz), hi = top(r.x); const tt = t < 0.86 ? t / 0.86 * (1 - H / (hi - lo)) : 1 - (1 - (t - 0.86) / 0.14) ** 1.6 * H / (hi - lo); return surf(u, lerp(lo, hi, tt)); };
  skin(kit, 'paint', color, us, Math.round(15 * q) + 3, point);
  const bed = c.bed, cols = bed ? [-1, -0.93, -0.925, -0.6, 0, 0.6, 0.925, 0.93, 1] : COLS, crown = c.crown ?? 0.045;
  deck(kit, 'paint', color, bed ? uniq([...half, flank(bed[0]) , flank(bed[0]) + 0.0004, flank(bed[1]), flank(bed[1]) + 0.0004]) : half, (u) => point(u, 1),
    (x, k) => (bed && x > bed[0] && x < bed[1] && Math.abs(k) < 0.927 ? -0.48 : crown * (1 - k * k) + (Math.abs(Math.abs(k) - 0.6) < 0.01 ? 0.006 : 0)), cols);

  const P = (cls, col, u0, u1, y0, y1, o = {}) => kit.patch(cls, col, (a, b) => {       // panel on the body, rounded ends
    const r = o.r ?? 0.25, e = Math.abs(b * 2 - 1), cut = r * (1 - Math.sqrt(1 - e * e)) * 0.5, u = lerp(u0, u1, cut + a * (1 - 2 * cut));
    const lift = o.slope ? o.slope * a : 0; return surf(u, lerp(y0, y1, b) + lift);
  }, o.na || 10, o.nb || 5, o.off ?? 0.006, [(c.x0 + c.x1) / 2, c.y0 + 0.3, 0]);
  for (const s of [-1, 1]) {
    // wheel arches: dark liner and a lip
    for (const ax of c.arches) {
      kit.add('well', new THREE.CylinderGeometry(A, A, 0.42, 18, 1, true, 0, Math.PI), '#000', at(ax, c.wheelR, s * (c.b - 0.26), 0, 0, Math.PI / 2).multiply(at(0, 0, 0, Math.PI / 2)));
      kit.box('well', '#000', A * 2, A * 1.6, 0.02, ax, c.wheelR + 0.05, s * (c.b - 0.47));
    }
    if (cladding) kit.patch('matte', '#191b1d', (a, b) => { const u = s * lerp(0.2, 0.8, a), r = ring(u, c), lo = floor(r.x, r.nz); return surf(u, lo - 0.004 + b * 0.075); }, Math.round(110 * q), 1, 0.012, [null, null, 0]);
  }
  kit.box('well', '#000', c.x1 - c.x0 - 0.5, 0.04, c.b * 2 - 0.25, (c.x0 + c.x1) / 2, c.y0 + 0.02, 0);
  return { surf, P, point, flank, half, us, top };
}

// Cabin: base ring at the beltline leaning in to a smaller roof ring. Windows are openings laid on that surface.
export function cabin(shell, c, color, { q = 1, pillar = '#0c0d0f', roof } = {}) {
  const lo = c.cab, hi = c.roof, us1 = uniq([...span(0, 0.12, 4), ...span(0.12, 0.2, 5), ...span(0.2, 0.8, Math.round(16 * q)), ...span(0.8, 0.88, 6), ...span(0.88, 1, 5)]), us = [...us1.slice(1).reverse().map((u) => -u), ...us1];
  const surf = (u, t) => {
    const a = ring(u, lo), b = ring(u, hi), y0 = c.beltAt(a.x) - 0.035, k = Math.max(0, (t - 0.9) / 0.1), bulge = 0.035 * Math.sin(t * Math.PI), rin = 0.07 * (1 - Math.sqrt(1 - Math.min(1, k) ** 2));
    return [lerp(a.x, b.x, t) + a.nx * (bulge - rin), lerp(y0, hi.y, t < 0.9 ? t : 0.9 + 0.1 * Math.sin(k * Math.PI / 2)), lerp(a.z, b.z, t) + a.nz * (bulge - rin)];
  };
  skin(shell, 'paint', color, us, Math.round(8 * q) + 6, (u, t) => surf(u, t));
  deck(shell, 'paint', roof || color, us1, (u) => surf(u, 1), (x, k) => 0.035 * (1 - k * k), COLS);
  const W = (cls, col, u0, u1, t0, t1, o = {}) => shell.patch(cls, col, (a, b) => { const e = Math.abs(b * 2 - 1), cut = (o.r ?? 0.06) * (1 - Math.sqrt(1 - e * e)), l0 = u0 + (o.lean0 || 0) * b, l1 = u1 + (o.lean1 || 0) * b; return surf(lerp(l0, l1, cut + a * (1 - 2 * cut)), lerp(t0, t1, b)); }, o.na || 12, o.nb || 7, o.off ?? 0.005, [(lo.x0 + lo.x1) / 2, null, 0]);
  return { surf, W, pillar };
}
