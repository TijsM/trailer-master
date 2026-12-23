import { THREE, Kit, at, MATS } from './kit.js';
import { carBody, cabin } from './body.js';
import { VEHICLES, TRAILERS } from './physics.js';

const GLASS = '#0b1014', TRIM = '#17191b', HP = Math.PI / 2;
export const PAINTS = ['#aeb4b8', '#16293f', '#6d1518', '#e4e4df', '#20382c', '#101214', '#5b646b', '#8a7a62'];

// ---- wheels -----------------------------------------------------------------------------------------
function tyre(r, w, rim, lod) {
  const g = r * 0.02, p = [[rim, -w * 0.44], [rim + (r - rim) * 0.5, -w * 0.5], [r * 0.955, -w * 0.47], [r * 0.99, -w * 0.38], [r, -w * 0.3]];
  if (!lod) for (const z of [-0.18, 0, 0.18]) p.push([r, (z - 0.05) * w], [r - g, (z - 0.035) * w], [r - g, (z + 0.035) * w], [r, (z + 0.05) * w]);
  p.push([r, w * 0.3], [r * 0.99, w * 0.38], [r * 0.955, w * 0.47], [rim + (r - rim) * 0.5, w * 0.5], [rim, w * 0.44]);
  return new THREE.LatheGeometry(p.map((a) => new THREE.Vector2(...a)), lod ? 20 : 32).rotateX(HP);
}
// side: +1 / -1 = which way the visible face points. style: alloy | steel | truck
export function wheelParts(k, r, w, x, y, z, side = 1, style = 'alloy') {
  const rim = r * (style === 'truck' ? 0.56 : 0.66), f = z + side * w * 0.36, face = side > 0 ? 0 : Math.PI;
  k.add('rubber', tyre(r, w, rim, k.lod), '#141516', at(x, y, z));
  k.add('steel', new THREE.CylinderGeometry(rim, rim, w * 0.86, k.lod ? 16 : 26, 1, true), '#5b6166', at(x, y, z, HP));
  k.cyl('matte', '#0e0f10', rim * 0.98, rim * 0.98, 0.01, x, y, z - side * w * 0.05, HP, 0, 0, 26);
  k.add('metal', new THREE.TorusGeometry(rim * 0.985, r * 0.022, k.lod ? 4 : 6, k.lod ? 20 : 32), '#c9ced2', at(x, y, z + side * w * 0.43));
  if (style === 'alloy') {
    k.cyl('steel', '#7e858a', rim * 0.72, rim * 0.72, 0.02, x, y, z + side * w * 0.06, HP, 0, 0, 24);
    for (let i = 0; i < 5; i++) for (const d of [-0.13, 0.13]) { const a = i * Math.PI * 2 / 5 + 0.3, a2 = a + d * 1.5; k.beam('metal', '#b4babf', [x + Math.cos(a + d * 0.6) * rim * 0.16, y + Math.sin(a + d * 0.6) * rim * 0.16, f], [x + Math.cos(a2) * rim * 0.96, y + Math.sin(a2) * rim * 0.96, f + side * w * 0.03], r * 0.05, r * 0.075); }
    k.cyl('metal', '#8c9398', rim * 0.2, rim * 0.24, w * 0.14, x, y, f, HP, 0, face, 18);
  } else {
    k.add('metal', new THREE.LatheGeometry([[0.02, 0.05], [0.3, 0.05], [0.36, 0], [0.62, -0.02], [0.8, 0.045], [0.98, 0.06]].map(([a, b]) => new THREE.Vector2(a * rim, b * w * (style === 'truck' ? 2.2 : 3))), k.lod ? 16 : 26).rotateX(HP), style === 'truck' ? '#a9afb3' : '#c3c7c9', at(x, y, f - side * w * 0.04, 0, side > 0 ? 0 : Math.PI, 0));
    MATS.metal.side = THREE.DoubleSide;
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; k.cyl('matte', '#101112', rim * 0.075, rim * 0.075, 0.012, x + Math.cos(a) * rim * 0.62, y + Math.sin(a) * rim * 0.62, f + side * 0.004, HP, 0, 0, 8); }
    k.cyl('metal', '#7d8489', rim * 0.17, rim * 0.2, w * 0.3, x, y, f + side * w * 0.05, HP, 0, 0, 14);
  }
}

function plate(k, x, y, z, ry, dir) {
  k.within(at(x, y, z, 0, ry, 0), () => {
    k.box('matte', '#0b0c0d', 0.012, 0.13, 0.54, 0, 0, 0); k.box('enamel', '#efeee8', 0.014, 0.11, 0.52, dir * 0.003, 0, 0); k.box('enamel', '#1d4fa8', 0.016, 0.11, 0.045, dir * 0.003, 0, -0.237);
    for (const q of [-0.16, -0.1, -0.04, 0.05, 0.11, 0.17]) k.box('matte', '#141414', 0.017, 0.066, 0.034, dir * 0.003, 0, q);
  });
}

// ---- car styles ---------------------------------------------------------------------------------------
const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
function spec(style, v) {
  const x0 = -v.rear, x1 = v.wb + v.front, b = v.width / 2, base = { x0, x1, b, wheelR: v.wheelR, arches: [0, v.wb] };
  const S = {
    suv: { y0: 0.33, rf: 0.5, rr: 0.32, bf: 0.17, br: 0.07, tail: 0.07, nose: 0.15, belt: [0.98, 1.04, v.wb - 0.38], hood: 0.95, cab: [x0 + 0.07, v.wb - 0.32], roof: [x0 + 0.42, v.wb - 1.18, 1.655], taper: 0.21 },
    hatch: { y0: 0.27, rf: 0.5, rr: 0.34, bf: 0.18, br: 0.08, tail: 0.05, nose: 0.17, belt: [0.94, 0.97, v.wb - 0.32], hood: 0.8, cab: [x0 + 0.1, v.wb - 0.22], roof: [x0 + 0.62, v.wb - 1.2, 1.46], taper: 0.23 },
    sedan: { y0: 0.25, rf: 0.5, rr: 0.36, bf: 0.18, br: 0.1, tail: 0.05, nose: 0.17, belt: [0.95, 0.95, v.wb - 0.42], hood: 0.78, cab: [x0 + 0.62, v.wb - 0.3], roof: [x0 + 1.3, v.wb - 1.28, 1.43], taper: 0.24 },
    van: { y0: 0.34, rf: 0.42, rr: 0.16, bf: 0.16, br: 0.03, tail: 0.02, nose: 0.12, belt: [1.12, 1.12, v.wb + 0.22], hood: 1.02, cab: [x0 + 0.03, v.wb + 0.28], roof: [x0 + 0.08, v.wb - 0.62, 2.05], taper: 0.12 },
    pickup: { y0: 0.46, rf: 0.46, rr: 0.16, bf: 0.13, br: 0.03, tail: 0.02, nose: 0.1, belt: [1.16, 1.18, v.wb - 0.34], hood: 1.07, cab: [1.06, v.wb - 0.28], roof: [1.3, v.wb - 1.12, 1.84], taper: 0.2 },
  }[style];
  const [bA, bB, cowl] = S.belt, c = { ...base, ...S, belt: (x) => (x < cowl ? bA + (bB - bA) * sm(x0, cowl, x) : bB + (S.hood - bB) * ((x - cowl) / (x1 - cowl)) ** 1.35) };
  c.beltAt = (x) => c.belt(Math.min(x, cowl));
  c.cab = { x0: S.cab[0], x1: S.cab[1], b: b - 0.065, rf: 0.34, rr: style === 'sedan' ? 0.3 : 0.2, bf: 0.26, br: 0.08 };
  c.roof = { x0: S.roof[0], x1: S.roof[1], y: S.roof[2], b: b - 0.065 - S.taper, rf: 0.24, rr: 0.18, bf: 0.16, br: 0.05 };
  if (style === 'pickup') c.bed = [x0 + 0.08, 0.98];
  return c;
}

// `kit` = lower body (seen from the driver's seat), `shell` = cabin (hidden from it).
export function carParts(kit, shell, style, v, color, q = 1) {
  const c = spec(style, v), B = carBody(kit, shell, c, color, { q, cladding: style !== 'sedan' }), C = cabin(shell, c, color, { q, roof: style === 'hatch' && q === 1 ? '#0c0d0f' : undefined });
  const { x0, x1, b, y0 } = c, bt = c.belt(0.5), W = C.W, hd = c.hood, pick = style === 'pickup', van = style === 'van';
  // glass
  const g = (u0, u1, t0, t1, o) => W('glass', GLASS, u0, u1, t0, t1, o);
  W('matte', '#0a0b0c', 0.845, 1.155, 0.05, 0.9, { off: 0.003, r: 0.02, na: 20 }); 
  shell.patch('glass', GLASS, (a, t) => { const w = 0.85 + a * 0.3; return C.surf(w > 1 ? w - 2 : w, 0.08 + t * 0.79); }, 22, 8, 0.006, [0, null, 0]);
  if (!van) shell.patch('glass', GLASS, (a, t) => C.surf(-0.13 + a * 0.26, (pick ? 0.2 : 0.14) + t * (pick ? 0.6 : 0.68)), 16, 6, 0.005, [c.cab.x1 - 0.6, null, 0]);
  for (const s of [-1, 1]) {
    const G = (u0, u1, o) => { W('matte', '#090a0b', s * (u0 - 0.006), s * (u1 + 0.006), 0.05, 0.89, { off: 0.003, ...o }); g(s * u0, s * u1, 0.09, 0.86, { off: 0.007, ...o }); };
    const lean = { r: 0.03 };
    if (pick) { G(0.26, 0.47, lean); G(0.5, 0.755, lean); } else if (van) G(0.63, 0.79, lean); else if (style === 'sedan') { G(0.24, 0.47, lean); G(0.495, 0.76, lean); } else { G(0.225, 0.345, lean); G(0.365, 0.55, lean); G(0.572, 0.765, lean); }
    // waistline trim, seams, handles
    if (!van) W('metal', '#8f969b', s * 0.21, s * 0.78, 0.015, 0.045, { off: 0.006, r: 0 });
    const doors = pick ? [1.12, 2.0, 2.92] : van ? [1.75, 2.75] : [0.62, 1.42, v.wb - 0.52];
    for (const x of doors) B.P('matte', '#070808', s * B.flank(x), s * (B.flank(x) + 0.0022), y0 + 0.16, bt - 0.05, { r: 0, off: 0.002, na: 1, nb: 8 });
    B.P('matte', '#070808', s * B.flank(doors[0]), s * B.flank(doors.at(-1)), y0 + 0.155, y0 + 0.162, { r: 0, off: 0.002, na: 12, nb: 1 });
    for (const x of doors.slice(0, -1)) { const p = B.surf(s * B.flank(x + 0.14), bt - 0.15); kit.round('paint', color, 0.2, 0.028, 0.035, 0.012, p[0] + 0.02, p[1], p[2] + s * 0.012); }
    // lamps wrap round the corners
    const hy = hd - (pick ? 0.3 : 0.24), hh = pick ? 0.2 : 0.125;
    B.P('glass', '#1a2126', s * 0.812, s * 0.945, hy, hy + hh, { r: 0.35, off: 0.007, na: 16 });
    B.P('glow', '#eef4ff', s * 0.835, s * 0.925, hy + hh - 0.02, hy + hh - 0.009, { r: 0, off: 0.011, na: 14, nb: 1 });
    for (const u of [0.86, 0.905]) { const p = B.surf(s * u, hy + hh * 0.42); kit.add('metal', new THREE.SphereGeometry(hh * 0.3, kit.lod ? 8 : 14, kit.lod ? 5 : 10), '#dfe6ea', at(p[0] - 0.004, p[1], p[2], 0, 0, 0, [0.5, 1, 1])); }
    if (pick || van) B.P('glass', '#5e0c0c', s * 0.112, s * 0.205, bt - 0.42, bt - 0.08, { r: 0.1, off: 0.007, na: 10 });
    else { B.P('glass', '#5e0c0c', s * 0.062, s * 0.222, bt - 0.235, bt - 0.105, { r: 0.3, off: 0.007, na: 16 }); B.P('glow', '#8c1210', s * 0.066, s * 0.21, bt - 0.142, bt - 0.128, { r: 0, off: 0.011, na: 14, nb: 1 }); }
    B.P('glow', '#6d1010', s * 0.045, s * 0.09, y0 + 0.17, y0 + 0.195, { r: 0, off: 0.01, na: 3, nb: 1 });
    const m = [c.cab.x1 - 0.42, bt + 0.1, s * (b + 0.13)];
    shell.round('paint', color, 0.13, 0.15, 0.22, 0.05, ...m); shell.box('glass', '#28323a', 0.01, 0.11, 0.18, m[0] - 0.064, m[1], m[2]); shell.beam('matte', '#0b0c0d', [m[0], bt + 0.03, s * (b - 0.05)], [m[0], bt + 0.06, s * (b + 0.08)], 0.07, 0.035);
    if (style === 'suv') shell.tube('metal', '#6a7076', [[c.roof.x0 + 0.16, c.roof.y - 0.01, s * (c.roof.b - 0.07)], [c.roof.x0 + 0.26, c.roof.y + 0.045, s * (c.roof.b - 0.07)], [c.roof.x1 - 0.42, c.roof.y + 0.045, s * (c.roof.b - 0.075)], [c.roof.x1 - 0.28, c.roof.y - 0.005, s * (c.roof.b - 0.08)]], 0.016);
  }
  // front: grille, lower intake, skid plate. rear: valance, handle strip
  const nose = (cls, col, w, ya, yb, off = 0.006) => kit.patch(cls, col, (a, t) => { const u = 1 - w + a * 2 * w; return B.surf(u > 1 ? u - 2 : u, ya + (yb - ya) * t); }, 20, 3, off, [1, null, 0]);
  nose('matte', '#08090a', 0.055, hd - (pick ? 0.36 : 0.25), hd - 0.11, 0.004);
  for (let i = 0; i < (pick ? 4 : 5); i++) nose('metal', pick ? '#9aa1a6' : '#33383c', 0.052, hd - (pick ? 0.33 : 0.235) + i * (pick ? 0.055 : 0.027), hd - (pick ? 0.31 : 0.227) + i * (pick ? 0.055 : 0.027), 0.012);
  nose('matte', '#0c0d0e', 0.1, y0 + 0.04, y0 + 0.2, 0.005); nose('steel', '#7c8388', 0.07, y0 - 0.005, y0 + 0.05, 0.014);
  { const p = B.surf(1, hd - 0.18); kit.cyl('metal', '#dfe3e6', 0.05, 0.05, 0.02, p[0] + 0.012, p[1], 0, 0, 0, HP, 20); }
  const tail = (cls, col, w, ya, yb, off = 0.006) => kit.patch(cls, col, (a, t) => B.surf(-w + a * 2 * w, ya + (yb - ya) * t), 20, 3, off, [1, null, 0]);
  tail('matte', TRIM, 0.15, y0, y0 + 0.21, 0.01); tail('steel', '#83898d', 0.06, y0 - 0.005, y0 + 0.05, 0.016);
  if (!pick && !van) tail('matte', '#070808', 0.118, y0 + 0.27, y0 + 0.276, 0.003);
  if (van || pick) tail('matte', '#070808', 0.1, y0 + 0.24, y0 + 0.246, 0.003);
  plate(kit, x1 + 0.012, y0 + 0.24, 0, 0, 1); { const p = B.surf(0, y0 + (pick ? 0.36 : 0.42)); plate(kit, p[0] - 0.012, p[1], 0, 0, -1); }
  if (van) { shell.box('matte', '#070808', 0.012, 1.45, 0.008, x0 - 0.0, 1.28, 0); }
  if (!van && !pick) shell.round('paint', color, 0.2, 0.03, c.roof.b * 1.75, 0.012, c.roof.x0 - 0.02, c.roof.y - 0.012, 0);
  shell.beam('matte', '#0b0c0d', [c.cab.x1 - 0.1, bt + 0.045, -0.05], [c.cab.x1 - 0.32, bt + 0.11, -b * 0.62], 0.018, 0.014);
  shell.beam('matte', '#0b0c0d', [c.cab.x1 - 0.1, bt + 0.045, 0.52], [c.cab.x1 - 0.28, bt + 0.1, -0.02], 0.018, 0.014);
  if (pick) {
    kit.box('rubber', '#1a1c1e', c.bed[1] - c.bed[0], 0.02, b * 1.8, (c.bed[0] + c.bed[1]) / 2, bt - 0.44, 0);
    for (let i = -6; i <= 6; i++) kit.box('rubber', '#26292b', c.bed[1] - c.bed[0], 0.02, 0.05, (c.bed[0] + c.bed[1]) / 2, bt - 0.425, i * 0.13);
    for (const s of [-1, 1]) kit.round('rubber', '#1a1c1e', 0.95, 0.3, 0.26, 0.05, 0, bt - 0.32, s * (b - 0.24));
  }
  return c;
}

export function parkedCar(kit, i, m, type = 'car') {
  const style = type === 'van' ? 'van' : ['suv', 'hatch', 'sedan'][i % 3];
  const v = { suv: { wb: 2.75, front: 0.88, rear: 0.92, width: 1.84, wheelR: 0.36 }, hatch: { wb: 2.62, front: 0.85, rear: 0.75, width: 1.8, wheelR: 0.33 }, sedan: { wb: 2.8, front: 0.88, rear: 0.98, width: 1.82, wheelR: 0.33 }, van: { wb: 3.4, front: 0.92, rear: 1.02, width: 1.98, wheelR: 0.35 } }[style];
  kit.within(m, () => kit.within(at(-(v.wb + v.front - v.rear) / 2, 0, 0), () => {
    carParts(kit, kit, style, v, type === 'van' ? ['#dfe0dc', '#cfd2d2', '#26456b', '#dfe0dc'][i % 4] : PAINTS[(i * 5 + 3) % PAINTS.length], 0.45);
    for (const x of [0, v.wb]) for (const s of [-1, 1]) wheelParts(kit, v.wheelR, 0.22, x, v.wheelR, s * (v.width / 2 - 0.125), s, i % 2 || type === 'van' ? 'steel' : 'alloy');
  }));
  blob(kit, m, v.wb + v.front + v.rear, v.width);
}

// ---- lorry cab ------------------------------------------------------------------------------------------
export function lorryCab(k, shell, v, color) {
  const F = v.wb + v.front, y0 = 0.62, c = { x0: 2.55, x1: F, b: v.width / 2, rf: 0.34, rr: 0.12, bf: 0.16, br: 0, y0, wheelR: v.wheelR, arches: [v.wb], belt: () => 3.0, nose: 0.1, tail: 0.01, crown: 0.06 };
  const B = carBody(shell, shell, c, color, { cladding: false });
  const front = (cls, col, w, ya, yb, off = 0.006, n = 24) => shell.patch(cls, col, (a, t) => { const u = 1 - w + a * 2 * w; return B.surf(u > 1 ? u - 2 : u, ya + (yb - ya) * t); }, n, 4, off, [3, null, 0]);
  front('matte', '#090a0b', 0.165, 1.86, 2.84, 0.004); front('glass', GLASS, 0.155, 1.93, 2.78, 0.008);
  front('matte', '#0c0e0f', 0.1, 0.98, 1.66, 0.005); for (let i = 0; i < 6; i++) front('metal', '#878e93', 0.098, 1.02 + i * 0.105, 1.045 + i * 0.105, 0.016);
  front('matte', TRIM, 0.17, y0, 0.93, 0.012); front('steel', '#8d9398', 0.06, 0.66, 0.8, 0.018);
  for (const s of [-1, 1]) {
    B.P('glass', '#1a2126', s * 0.83, s * 0.93, 0.98, 1.2, { off: 0.01, na: 14 }); B.P('glow', '#f4f8ff', s * 0.84, s * 0.925, 1.165, 1.185, { off: 0.014, r: 0, na: 10, nb: 1 });
    for (const u of [0.862, 0.9]) { const p = B.surf(s * u, 1.07); shell.add('metal', new THREE.SphereGeometry(0.055, 14, 10), '#e4eaee', at(p[0], p[1], p[2], 0, 0, 0, [0.5, 1, 1])); }
    B.P('matte', '#090a0b', s * 0.5, s * 0.79, 1.86, 2.76, { off: 0.004, r: 0.04 }); B.P('glass', GLASS, s * 0.515, s * 0.78, 1.92, 2.7, { off: 0.008, r: 0.04 });
    B.P('matte', '#070808', s * 0.485, s * 0.4875, 0.85, 2.85, { r: 0, off: 0.003, na: 1, nb: 8 }); B.P('matte', '#070808', s * 0.8, s * 0.8025, 1.72, 2.85, { r: 0, off: 0.003, na: 1, nb: 8 });
    { const p = B.surf(s * 0.52, 1.62); shell.round('matte', '#0c0d0e', 0.26, 0.05, 0.05, 0.015, p[0], p[1], p[2] + s * 0.02); }
    for (const [y, h] of [[2.32, 0.5], [1.92, 0.24]]) { shell.round('matte', '#121415', 0.13, h, 0.26, 0.05, v.mirrorX + 0.14, y, s * (c.b + 0.26)); shell.box('glass', '#2a343c', 0.01, h - 0.06, 0.2, v.mirrorX + 0.072, y, s * (c.b + 0.26)); }
    shell.beam('matte', '#121415', [v.mirrorX + 0.16, 2.6, s * (c.b - 0.02)], [v.mirrorX + 0.14, 2.56, s * (c.b + 0.26)], 0.06, 0.05);
    for (const y of [0.55, 0.86]) shell.box('steel', '#4b5156', 0.5, 0.05, 0.2, v.wb + 0.95, y, s * (c.b - 0.12));
    // chassis: rails, tank, mudguards
    k.box('steel', '#22262a', 4.4, 0.24, 0.09, 1.25, 0.86, s * 0.42);
    k.cyl('metal', '#9aa1a6', 0.33, 0.33, 1.15, 1.72, 0.78, s * 0.93, 0, 0, HP, 26); for (const x of [1.4, 2.04]) k.cyl('steel', '#383d41', 0.336, 0.336, 0.05, x, 0.78, s * 0.93, 0, 0, HP, 26);
    k.add('matte', new THREE.CylinderGeometry(v.wheelR + 0.09, v.wheelR + 0.09, 0.62, 16, 1, true, 0, Math.PI), '#111314', at(0, v.wheelR, s * 0.88, 0, 0, HP).multiply(at(0, 0, 0, HP)));
    shell.round('glow', '#ffb648', 0.05, 0.035, 0.12, 0.01, F - 0.28, 3.02, s * 0.75);
  }
  MATS.matte.side = THREE.DoubleSide;
  // sleeper roof fairing
  shell.patch('paint', color, (a, t) => { const z = (a * 2 - 1) * (c.b - 0.1) * (1 - 0.1 * t), x = F - 0.5 - 1.35 * t; return [x - 0.12 * (a * 2 - 1) ** 2, 3.0 + 0.55 * Math.sin(t * HP), z]; }, 14, 8, 0, [2.6, 2, 0]);
  for (const s of [-1, 1]) shell.patch('paint', color, (a, t) => [F - 0.62 - 1.23 * a - 0.0, 2.98 + 0.55 * Math.sin(a * HP) * t, s * (c.b - 0.1) * (1 - 0.1 * a * t)], 8, 3, 0, [null, null, 0]);
  shell.box('paint', color, 0.3, 0.5, 2.1, 2.72, 3.2, 0);
  k.cyl('steel', '#2b3034', 0.52, 0.52, 0.1, -v.hitch, 1.1, 0, 0, 0, 0, 30); k.box('steel', '#2b3034', 0.7, 0.06, 0.8, -v.hitch - 0.3, 1.09, 0, 0, 0, 0.06);
  k.box('steel', '#3a3f43', 1.2, 0.03, 0.8, 1.6, 1.0, 0); k.cyl('metal', '#8d9499', 0.08, 0.08, 1.9, 2.4, 1.95, -0.95);
  for (const y of [1.5, 1.62, 1.74]) k.tube('rubber', ['#a32020', '#1f49a0', '#141414'][Math.round((y - 1.5) / 0.12)], [[2.5, y, 0.25], [2.1, y - 0.35, 0.3], [1.5, y - 0.3, 0.2], [1.1, y - 0.05, 0.1]], 0.016);
  plate(shell, F + 0.03, 0.78, 0, 0, 1);
}

const lamp = (color) => new THREE.MeshBasicMaterial({ color });

export function buildVehicle(type, color = '#8a1a10') {
  const v = VEHICLES[type], truck = type === 'truck', g = new THREE.Group(), body = new Kit(), shell = new Kit(), pick = type.startsWith('pickup');
  let c;
  if (truck) lorryCab(body, shell, v, color); else c = carParts(body, shell, pick ? 'pickup' : 'suv', v, color);
  if (v.hitch > 0) {
    body.box('steel', '#26292c', v.hitch - v.rear + 0.32, 0.07, 0.07, -(v.hitch + v.rear) / 2 + 0.16, 0.44, 0); body.round('steel', '#26292c', 0.1, 0.1, 0.34, 0.02, -v.rear + 0.06, 0.44, 0);
    body.cyl('metal', '#9aa1a6', 0.018, 0.024, 0.09, -v.hitch, 0.5, 0); body.add('metal', new THREE.SphereGeometry(0.032, 14, 10), '#e4e8ea', at(-v.hitch, 0.56, 0));
  } else if (pick) { body.cyl('steel', '#34393d', 0.42, 0.42, 0.07, -v.hitch, 0.98, 0, 0, 0, 0, 26); body.box('steel', '#2a2e31', 0.7, 0.2, 0.7, -v.hitch, 0.86, 0); }
  g.add(body.build(), shell.build({ layer: 1 }));
  const wheels = [];
  for (const x of [0, v.wb]) for (const s of [-1, 1]) {
    const pivot = new THREE.Group(), k = new Kit();
    wheelParts(k, v.wheelR, truck ? 0.3 : 0.25, 0, 0, 0, s, truck ? 'truck' : 'alloy'); if (truck && x === 0) wheelParts(k, v.wheelR, 0.28, 0, 0, -s * 0.33, s, 'truck');
    const spin = k.build({ layer: 1 }); pivot.position.set(x, v.wheelR, s * (v.width / 2 - (truck ? 0.16 : 0.135))); pivot.add(spin); g.add(pivot); wheels.push({ pivot, spin, front: x > 0 });
  }
  const brake = lamp('#ff2a1a'), T = truck ? [0.86, 0.95, 0.12, 0.3] : pick ? [0.98, v.width / 2 - 0.075, 0.2, 0.07] : [0.865, v.width / 2 - 0.36, 0.05, 0.36];
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, T[2], T[3]), brake); m.position.set(-v.rear + (truck ? -0.02 : pick ? 0.015 : 0.02), T[0], s * T[1]); m.layers.set(1); g.add(m); }
  const { group: interior, wheel } = buildInterior(v, c, truck); g.add(interior);
  const b = new Kit(); blob(b, at((v.wb + v.front - v.rear) / 2, 0, 0), v.wb + v.front + v.rear, v.width); g.add(...b.blobs);
  return { group: g, wheels, brake, interior, wheel };
}

// ---- driver's cabin, only drawn for the driver camera (layer 2) --------------------------------------------
function buildInterior(v, c, truck) {
  const k = new Kit(), e = v.eye, D = '#15171a', D2 = '#23262a', L = '#2d2a27';
  const belt = truck ? 1.84 : c.beltAt(v.wb - 0.4), top = truck ? 2.92 : c.roof.y, fx = truck ? v.wb + v.front - 0.16 : c.cab.x1 + 0.02, tx = truck ? fx - 0.2 : c.roof.x1 + 0.02;
  const hb = truck ? v.width / 2 - 0.05 : c.cab.b, ht = truck ? hb - 0.05 : c.roof.b + 0.02, dx = e.x + (truck ? 0.62 : 0.66);
  k.box('matte', '#0c0d0e', fx + 0.8, 0.02, hb * 2, (fx - 0.8) / 2, belt - (truck ? 0.5 : 0) + 0.056, 0);
  // dashboard: curved top roll, stitched face, binnacle, screen, vents
  const dash = [[0, -0.5], [0.0, -0.06], [0.03, 0.0], [0.1, 0.035], [0.25, 0.04], [Math.max(0.3, fx - dx - 0.06), 0.02], [Math.max(0.32, fx - dx), -0.05]];
  k.patch('matte', D, (a, t) => { const i = Math.min(5, Math.floor(t * 6)), f = t * 6 - i, p = dash[i], q = dash[i + 1], z = (a * 2 - 1) * (hb - 0.03), bow = 0.1 * (a * 2 - 1) ** 4; return [dx + p[0] + (q[0] - p[0]) * f - bow * (1 - t), belt + 0.06 + p[1] + (q[1] - p[1]) * f, z]; }, 26, 30, 0, [dx + 0.2, belt - 1, null]);
  k.round('matte', D2, 0.24, 0.15, 0.44, 0.06, dx + 0.1, belt + 0.11, e.z); k.round('glass', '#05080a', 0.02, 0.11, 0.36, 0.008, dx - 0.018, belt + 0.115, e.z);
  for (const s of [-1, 1]) { k.add('glow', new THREE.TorusGeometry(0.038, 0.0022, 6, 28, 4.4), '#8fd4ff', at(dx - 0.03, belt + 0.118, e.z + s * 0.1, 0, -HP, 0).multiply(at(0, 0, 0, 0, 0, -0.65))); k.box('glow', '#ff6a3a', 0.002, 0.03, 0.003, dx - 0.031, belt + 0.128, e.z + s * 0.1, s * 0.5, 0, 0); }
  k.round('matte', '#0a0b0c', 0.035, 0.2, 0.36, 0.012, dx + 0.0, belt + 0.12, 0.06); k.box('glow', '#0d2233', 0.004, 0.165, 0.32, dx - 0.0185, belt + 0.12, 0.06);
  for (let i = 0; i < 4; i++) k.box('glow', ['#2f6fb0', '#2f8f5a', '#b0722f', '#3a4650'][i], 0.003, 0.05, 0.05, dx - 0.021, belt + 0.09, -0.05 + i * 0.075);
  k.box('glow', '#c8dcea', 0.003, 0.008, 0.16, dx - 0.021, belt + 0.17, 0.0);
  for (const z of [0.42, 0.62]) if (z < hb - 0.1) { k.round('matte', '#08090a', 0.02, 0.07, 0.15, 0.008, dx - 0.005, belt + 0.0, z); for (let i = 0; i < 4; i++) k.box('steel', '#4b5055', 0.012, 0.004, 0.14, dx - 0.014, belt - 0.024 + i * 0.016, z); }
  for (const s of [-1, 1]) {
    const A = (a, w, h, col = D2) => k.tube('matte', col, a, w, 10);
    A([[fx - 0.05, belt, s * (hb - 0.03)], [(fx + tx) / 2 + 0.02, (belt + top) / 2, s * ((hb + ht) / 2)], [tx, top - 0.04, s * ht]], 0.045);
    const bx = truck ? 2.75 : v.wb * 0.38; k.beam('matte', D2, [bx, belt, s * hb], [bx - 0.03, top - 0.05, s * ht], 0.05, 0.15);
    A([[tx, top - 0.04, s * ht], [tx - 0.7, top - 0.02, s * ht], [-0.2, top - 0.03, s * ht]], 0.035);
    k.round('matte', D, fx + 0.2, 0.09, 0.08, 0.03, fx / 2 - 0.1, belt + 0.02, s * (hb + 0.0)); k.round('matte', L, 0.6, 0.05, 0.1, 0.02, e.x + 0.15, belt - 0.0, s * (hb - 0.07)); k.round('metal', '#b8bec2', 0.12, 0.02, 0.025, 0.008, e.x + 0.42, belt + 0.03, s * (hb - 0.05));
    if (s < 0) for (let i = 0; i < 4; i++) k.round('matte', '#0b0c0d', 0.03, 0.012, 0.03, 0.004, e.x + 0.1 + (i >> 1) * 0.05, belt + 0.032, s * (hb - 0.075) + (i & 1) * 0.036);
  }
  k.tube('matte', D2, [[tx, top - 0.04, -ht], [tx + 0.06, top - 0.02, 0], [tx, top - 0.04, ht]], 0.035, 16);
  k.box('matte', '#55534f', tx + 0.6, 0.02, ht * 2, (tx - 0.6) / 2, top - 0.02, 0);
  for (const s of [-1, 1]) k.round('matte', '#5d5b57', 0.17, 0.02, 0.42, 0.008, tx - 0.08, top - 0.05, s * 0.42, 0, 0, 0.12);
  if (!truck) { k.round('matte', '#0a0b0c', 0.03, 0.07, 0.25, 0.025, tx + 0.08, top - 0.14, 0.02, 0, 0.25, 0); k.beam('matte', '#0a0b0c', [tx + 0.09, top - 0.11, 0.02], [tx + 0.1, top - 0.03, 0.02], 0.02, 0.02); }
  const group = k.build({ cast: false, receive: true, layer: 2 });

  const w = new Kit(), r = truck ? 0.23 : 0.185;
  w.add('matte', new THREE.TorusGeometry(r, 0.0165, 12, 48), '#0c0d0e');
  for (const a of [0.1, Math.PI - 0.1]) { w.round('matte', '#1b1d20', r * 0.92, 0.04, 0.018, 0.008, Math.cos(a) * r / 2, Math.sin(a) * r / 2, -0.012, 0, 0, a); w.round('steel', '#8b9196', 0.05, 0.026, 0.006, 0.003, Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, 0.0, 0, 0, a); }
  w.round('matte', '#1b1d20', 0.045, r, 0.016, 0.007, 0, -r / 2, -0.012); w.add('matte', new THREE.SphereGeometry(0.066, 24, 14), '#17191b', at(0, 0, -0.018, 0, 0, 0, [1.1, 0.95, 0.42])); w.cyl('metal', '#c9ced2', 0.016, 0.016, 0.006, 0, 0, 0.012, HP);
  w.box('glow', '#ffb21a', 0.014, 0.035, 0.036, 0, r, 0);
  const wheel = w.build({ cast: false, receive: true, layer: 2 }), tilt = new THREE.Group();
  tilt.position.set(e.x + (truck ? 0.52 : 0.55), belt + (truck ? 0.13 : 0.12), e.z); tilt.rotation.order = 'YXZ'; tilt.rotation.y = -HP; tilt.rotation.x = truck ? -0.75 : -0.42; tilt.add(wheel); group.add(tilt);
  return { group, wheel };
}

// ---- trailers -----------------------------------------------------------------------------------------------
export function trailerParts(k, id, v = {}) {
  const t = TRAILERS[id], W = t.width, L = t.box1 - t.box0, mx = -(t.box0 + t.box1) / 2, F = -t.box0, B = -t.box1, hw = W / 2, H = t.height;
  const axles = t.axles === 3 ? [-1.31, 0, 1.31] : t.axles === 2 ? [-t.wheelR * 1.1, t.wheelR * 1.1] : [0];
  const guard = (y = t.wheelR, z = hw - 0.12, w = 0.25) => { for (const s of [-1, 1]) for (const a of axles) k.add('steel', new THREE.CylinderGeometry(t.wheelR + 0.07, t.wheelR + 0.07, w, 18, 1, true, 0, Math.PI), '#6c7378', at(-t.len + a, y, s * z, 0, 0, HP).multiply(at(0, 0, 0, HP))); MATS.steel.side = THREE.DoubleSide; };
  const aframe = (y = 0.5) => {
    for (const s of [-1, 1]) k.beam('steel', '#4c5257', [-0.05, y + 0.02, 0], [F - 0.35, y, s * hw * 0.62], 0.07, 0.1);
    k.round('steel', '#6c7378', 0.3, 0.09, 0.1, 0.03, -0.08, y + 0.05, 0); k.beam('steel', '#a1a7ab', [-0.16, y + 0.09, 0], [-0.44, y + 0.2, 0], 0.03, 0.02);
    k.cyl('metal', '#9ea5aa', 0.026, 0.026, 0.68, F + 0.42, y + 0.1, 0.12); wheelParts(k, 0.1, 0.06, F + 0.42, 0.16, 0.12, 1, 'steel'); k.tube('rubber', '#111', [[0.1, y + 0.08, 0.05], [-0.25, y - 0.1, 0.12], [F + 0.1, y - 0.04, 0.2]], 0.012);
  };
  const rearLights = (y, s0 = hw - 0.18) => { k.box('steel', '#2b2f32', 0.07, 0.14, W * 0.97, B - 0.015, y, 0); plate(k, B - 0.06, y - 0.0, 0, 0, -1); for (const s of [-1, 1]) { k.round('matte', '#0c0d0e', 0.04, 0.13, 0.4, 0.015, B - 0.045, y, s * (s0 - 0.08)); k.box('glow', '#c65a12', 0.05, 0.05, 0.08, B - 0.046, y - 0.03, s * (s0 + 0.06)); } };
  const side = (y, n = 3) => { for (const s of [-1, 1]) for (let i = 0; i < n; i++) k.round('glow', '#d98324', 0.08, 0.03, 0.02, 0.008, F - 0.3 - i * (L - 0.6) / (n - 1), y, s * (hw + 0.004)); };
  if (id === 'box') {
    k.box('steel', '#2b2f32', L - 0.05, 0.12, W - 0.16, mx, 0.55, 0); aframe();
    k.round('enamel', '#e9eae7', L, 1.72, W, 0.05, mx, 1.46, 0);
    for (const s of [-1, 1]) {
      for (let i = 1; i < 6; i++) k.box('enamel', '#d9dad7', 0.012, 1.55, 0.012, F - i * L / 6, 1.46, s * (hw + 0.001));
      for (const y of [0.63, 2.29]) k.box('metal', '#b9bec1', L - 0.02, 0.07, 0.03, mx, y, s * (hw - 0.006)); for (const x of [F - 0.02, B + 0.02]) k.box('metal', '#b9bec1', 0.06, 1.66, 0.04, x, 1.46, s * (hw - 0.012));
      k.box('enamel', '#a3261a', L - 0.1, 0.2, 0.008, mx, 0.98, s * (hw + 0.003)); k.box('enamel', '#22262a', L - 0.1, 0.05, 0.009, mx, 0.84, s * (hw + 0.003));
    }
    k.box('metal', '#8f969a', 0.012, 0.9, W - 0.1, F + 0.006, 1.05, 0); for (let i = -4; i <= 4; i++) k.box('metal', '#a5abaf', 0.018, 0.9, 0.02, F + 0.008, 1.05, i * 0.22);
    k.box('matte', '#1a1c1e', 0.014, 1.62, 0.02, B - 0.004, 1.46, 0);
    for (const s of [-1, 1]) { k.cyl('metal', '#c4c9cc', 0.014, 0.014, 1.6, B - 0.03, 1.46, s * 0.14); k.round('steel', '#33383b', 0.03, 0.05, 0.22, 0.01, B - 0.036, 1.25, s * 0.22); for (const y of [0.85, 1.45, 2.05]) k.round('metal', '#9aa1a5', 0.03, 0.05, 0.16, 0.01, B - 0.014, y, s * (hw - 0.09)); k.round('glow', '#8c1210', 0.02, 0.04, 0.12, 0.008, B - 0.01, 2.24, s * (hw - 0.2)); }
    k.round('matte', '#c3c6c5', 0.45, 0.07, 0.45, 0.025, mx + 0.6, 2.35, 0); for (const s of [-1, 1]) k.box('enamel', '#d4d6d3', L - 0.12, 0.012, 0.03, mx, 2.325, s * W * 0.28);
    side(0.7); guard(); rearLights(0.52);
  } else if (id === 'utility') {
    aframe(); k.box('planks', '#ffffff', L - 0.04, 0.05, W - 0.1, mx, 0.6, 0);
    for (const s of [-1, 1]) { k.box('steel', '#8b9196', L, 0.12, 0.05, mx, 0.58, s * (hw - 0.025)); k.tube('steel', '#9aa0a4', [[F - 0.03, 0.62, s * (hw - 0.03)], [F - 0.03, 0.94, s * (hw - 0.03)], [mx, 0.95, s * (hw - 0.03)], [B + 0.03, 0.94, s * (hw - 0.03)], [B + 0.03, 0.62, s * (hw - 0.03)]].flatMap((p, i, a) => (i % 4 ? [p] : [p])), 0.001, 4); for (const y of [0.78, 0.94]) k.cyl('steel', '#9aa0a4', 0.02, 0.02, L - 0.04, mx, y, s * (hw - 0.03), 0, 0, HP, 8); for (let i = 0; i <= 5; i++) k.box('steel', '#8b9196', 0.04, 0.4, 0.04, F - 0.03 - i * (L - 0.06) / 5, 0.76, s * (hw - 0.03)); }
    for (const y of [0.78, 0.94]) k.cyl('steel', '#9aa0a4', 0.02, 0.02, W - 0.06, F - 0.03, y, 0, HP, 0, 0, 8);
    for (let i = -7; i <= 7; i++) k.box('steel', '#6d7479', 0.02, 0.36, 0.015, B + 0.02, 0.78, i * 0.11); for (const y of [0.62, 0.96]) k.box('steel', '#6d7479', 0.035, 0.035, W - 0.1, B + 0.02, y, 0);
    const crate = (x, y, z, w, h, d) => { k.box('planks', '#d9c3a0', w, h, d, x, y + h / 2, z); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box('planks', '#b59870', 0.05, h + 0.01, 0.05, x + a * (w / 2 - 0.01), y + h / 2, z + b * (d / 2 - 0.01)); };
    crate(F - 0.6, 0.63, -0.3, 0.8, 0.62, 0.72); crate(F - 0.52, 0.63, 0.45, 0.6, 0.42, 0.55); k.round('paint', '#1e4a35', 0.62, 0.24, 0.46, 0.09, B + 0.75, 0.88, 0.1); k.round('matte', '#141618', 0.26, 0.16, 0.24, 0.04, B + 0.72, 1.06, 0.1); for (const x of [0.5, 1.02]) for (const s of [-1, 1]) wheelParts(k, 0.13, 0.07, B + x, 0.76, 0.1 + s * 0.26, s, 'steel');
    k.tube('steel', '#30353a', [[B + 0.52, 0.86, -0.1], [B + 0.3, 1.25, -0.1], [B + 0.26, 1.32, 0.1], [B + 0.3, 1.25, 0.3], [B + 0.52, 0.86, 0.3]], 0.013); guard(); rearLights(0.5);
  } else if (id === 'caravan' || id === 'horse') {
    const horse = id === 'horse', y0 = horse ? 0.5 : 0.46, col = horse ? '#8f9599' : '#ecebe4', c = { x0: B, x1: F, b: hw, rf: horse ? 0.5 : 0.24, rr: horse ? 0.12 : 0.2, bf: horse ? 0.18 : 0.08, br: 0.02 };
    aframe();
    const lift = (x) => (horse ? 0 : 0.34 * Math.max(0, 1 - (F - x) / 1.2) ** 2), top = (x) => H - 0.12 - 0.28 * Math.max(0, 1 - (F - x) / 1.1) ** 2 - 0.1 * Math.max(0, 1 - (x - B) / 0.7) ** 2;
    void lift;
    const S = (u, y) => { const r = ringOf(u, c), T = top(r.x), k2 = Math.max(0, (y - (T - 0.2)) / 0.2), lean = Math.max(0, r.nx) * 0.42 * Math.max(0, (y - 1.1) / (H - 1.1)) ** 2; return [r.x - r.nx * 0.1 * (1 - Math.sqrt(1 - Math.min(1, k2) ** 2)) - lean, y, r.z - r.nz * 0.14 * (1 - Math.sqrt(1 - Math.min(1, k2) ** 2))]; };
    const wallS = (cls, color, u0, u1, a0, a1, o = {}) => k.patch(cls, color, (a, b) => { const e = Math.abs(b * 2 - 1), cut = (o.r ?? 0.08) * (1 - Math.sqrt(1 - e * e)), u = u0 + (u1 - u0) * (cut + a * (1 - 2 * cut)); return S(u > 1 ? u - 2 : u, a0 + (a1 - a0) * b); }, o.na || 10, o.nb || 6, o.off ?? 0.006, [mx, null, 0]);
    for (const s of [-1, 1]) {
      k.patch(horse ? 'steel' : 'enamel', col, (a, b) => { const u = s * a, r = ringOf(u, c), T = top(r.x), t = b < 0.7 ? b / 0.7 * (T - 0.2 - y0) + y0 : T - 0.2 + 0.2 * Math.sin((b - 0.7) / 0.3 * HP); return S(u, t); }, 90, 18, 0, [mx, null, 0]);
      k.patch(horse ? 'steel' : 'enamel', col, (a, b) => { const p = S(s * a, top(ringOf(s * a, c).x)); return [p[0], p[1] + 0.06 * (1 - b * b), p[2] * b]; }, 60, 8, 0, [null, 0, null]);
    }
    k.box('steel', '#26292c', L - 0.3, 0.1, W - 0.3, mx, y0, 0);
    const uf = (x) => 0.2 + 0.6 * (x - B - c.rr) / (F - c.rf - B - c.rr);
    if (!horse) {
      for (const s of [-1, 1]) {
        for (const [a, b, col2] of [[0.8, 0.96, '#5a6468'], [0.99, 1.03, '#a3261a'], [y0, y0 + 0.13, '#3a3f43']]) wallS('enamel', col2, s * 0.13, s * 0.87, a, b, { r: 0, na: 60, nb: 1, off: 0.004 });
        for (const [a, b] of s < 0 ? [[B + 0.6, B + 1.7], [B + 2.4, B + 3.3], [F - 1.75, F - 0.65]] : [[B + 0.6, B + 1.7], [F - 1.75, F - 0.65]]) { wallS('matte', '#0c0d0e', s * uf(a), s * uf(b), 1.36, 1.98, { r: 0.1, off: 0.008 }); wallS('glass', '#10181e', s * uf(a + 0.04), s * uf(b - 0.04), 1.4, 1.94, { r: 0.1, off: 0.014 }); }
      }
      const dr = [mx - 0.45, mx + 0.25]; wallS('matte', '#77797a', uf(dr[0] - 0.02), uf(dr[1] + 0.02), 0.6, 2.24, { r: 0.05, off: 0.004 }); wallS('enamel', '#e3e2da', uf(dr[0]), uf(dr[1]), 0.62, 2.22, { r: 0.05, off: 0.009 }); wallS('glass', '#10181e', uf(dr[0] + 0.15), uf(dr[1] - 0.15), 1.5, 2.02, { r: 0.1, off: 0.014 }); { const p = S(uf(dr[0] + 0.07), 1.28); k.round('metal', '#8d9499', 0.05, 0.12, 0.04, 0.015, p[0], p[1], p[2] + 0.02); }
      wallS('glass', '#10181e', -0.085, 0.085, 1.42, 2.0, { off: 0.012, r: 0.06 });
      k.patch('glass', '#10181e', (a, b) => { const u = 0.9 + a * 0.2; return S(u > 1 ? u - 2 : u, 1.45 + 0.6 * b); }, 14, 6, 0.012, [mx, null, 0]);
      for (const x of [F - 1.5, mx, B + 1.0]) { k.round('enamel', '#d9d8d1', 0.55, 0.08, 0.55, 0.03, x, H - 0.03, 0.25); k.round('glass', '#2a343a', 0.44, 0.03, 0.44, 0.01, x, H + 0.012, 0.25); }
      k.box('glass', '#0a1626', 1.3, 0.03, 0.7, F - 2.6, H - 0.02, -0.55); k.box('metal', '#aab0b4', 1.34, 0.02, 0.74, F - 2.6, H - 0.032, -0.55); k.round('enamel', '#d9d8d1', 0.5, 0.5, 1.1, 0.06, F + 0.32, 0.86, 0); for (const z of [-0.18, 0.18]) k.cyl('enamel', '#4e6f7f', 0.15, 0.15, 0.5, F + 0.36, 1.1, z);
    } else {
      for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) wallS('metal', '#a4aaae', s * 0.21, s * 0.79, 0.72 + i * 0.13, 0.74 + i * 0.13, { r: 0, na: 20, nb: 1 }); wallS('enamel', '#1c3d33', s * 0.205, s * 0.795, 1.32, 1.42, { r: 0, na: 30, nb: 1 }); for (const f of [0.35, 0.55]) wallS('matte', '#0a0b0c', s * f, s * (f + 0.14), 1.6, 1.92, { r: 0.06 }); }
      k.box('matte', '#0a0b0c', 0.02, 0.62, W - 0.4, B - 0.005, 1.82, 0); k.box('enamel', '#1c3d33', 0.04, 0.88, W - 0.24, B - 0.012, 0.98, 0); for (const z of [-0.45, 0.45]) { k.box('steel', '#5b6166', 0.05, 0.86, 0.05, B - 0.03, 0.98, z); }
      // the passenger, looking out
{ const z = 0.32, H = '#5b3a22', X = B - 0.12; k.round('matte', H, 0.4, 0.62, 0.24, 0.11, X + 0.12, 1.66, z, 0, 0, 0.45); k.round('matte', H, 0.5, 0.21, 0.2, 0.09, X - 0.2, 1.92, z, 0, 0, 0.55); k.round('matte', '#3a2415', 0.16, 0.17, 0.16, 0.07, X - 0.4, 1.8, z, 0, 0, 0.55); k.round('matte', '#17100b', 0.1, 0.6, 0.06, 0.03, X + 0.2, 1.88, z, 0, 0, 0.45); k.round('matte', '#e8e2d8', 0.2, 0.02, 0.05, 0.01, X - 0.24, 2.03, z, 0, 0, 0.55); for (const q of [-0.07, 0.07]) { k.cyl('matte', H, 0.004, 0.035, 0.14, X + 0.0, 2.11, z + q, 0, 0, -0.2, 8); k.add('glass', new THREE.SphereGeometry(0.022, 8, 6), '#0a0604', at(X - 0.15, 1.98, z + q * 1.45)); } for (const [x1, y1, x2, y2] of [[-0.02, 2.02, -0.28, 1.84], [-0.3, 1.98, -0.24, 1.76]]) for (const q of [-0.105, 0.105]) k.beam('matte', '#8e2020', [X + x1, y1, z + q], [X + x2, y2, z + q], 0.012, 0.025); }
    }
    side(0.62); guard(); rearLights(0.5);
  } else if (id === 'boat') {
    const bow = F - 0.05, st = B + 0.62, len = bow - st;
    k.beam('steel', '#a4aaae', [-0.05, 0.52, 0], [F - 0.3, 0.52, 0], 0.09, 0.1); k.round('steel', '#6c7378', 0.3, 0.09, 0.1, 0.03, -0.08, 0.56, 0); k.beam('steel', '#a4aaae', [F + 0.12, 0.55, 0], [F + 0.12, 1.2, 0], 0.07, 0.07); k.cyl('steel', '#30353a', 0.07, 0.07, 0.16, F + 0.05, 1.18, 0, HP);
    for (const s of [-1, 1]) { k.beam('steel', '#a4aaae', [F - 0.3, 0.5, 0], [F - 1.9, 0.5, s * hw * 0.72], 0.07, 0.1); k.beam('steel', '#a4aaae', [F - 1.9, 0.5, s * hw * 0.72], [B, 0.5, s * hw * 0.72], 0.07, 0.1); for (const x of [B + 1, B + 2.6, B + 4.2]) k.cyl('rubber', '#1b1d1f', 0.05, 0.05, 0.3, x, 0.66, s * 0.42, HP); }
    for (const x of [B + 0.06, -t.len, B + 4.2]) k.box('steel', '#a4aaae', 0.08, 0.08, W * 0.72, x, 0.5, 0);
    const shp = (a) => { const f = Math.max(0, (a - 0.45) / 0.55); return { w: hw * (1 - f ** 2.2) + 0.02, keel: 0.62 + 0.75 * f ** 2.6, sheer: 1.42 + 0.26 * f ** 1.5 }; };
    for (const s of [-1, 1]) {
      k.patch('paint', '#13304a', (a, b) => { const q = shp(a), x = st + len * a; return b < 0.45 ? [x, q.keel + 0.28 * (b / 0.45), s * q.w * 0.86 * (b / 0.45)] : [x, q.keel + 0.28 + (q.sheer - q.keel - 0.28) * (b - 0.45) / 0.55, s * q.w * (0.86 + 0.14 * Math.sin((b - 0.45) / 0.55 * HP))]; }, 34, 14, 0, [null, 1.3, 0]);
      k.patch('enamel', '#e8e8e2', (a, b) => { const q = shp(a); return [st + len * a, q.sheer - 0.12 + 0.12 * b, s * (q.w + 0.004)]; }, 30, 1, 0.012, [null, null, 0]);
      k.patch('enamel', '#efeee8', (a, b) => { const q = shp(a); return [st + len * a, q.sheer + 0.02, s * q.w * (1 - b * (a > 0.55 ? 1 : 0.2))]; }, 34, 4, 0, [null, 0, null]);
      k.tube('metal', '#d5dadd', span(0.55, 0.97, 6).map((a) => { const q = shp(a); return [st + len * a, q.sheer + 0.34, s * q.w * 0.92]; }), 0.013); for (const a of [0.6, 0.75, 0.9]) { const q = shp(a); k.cyl('metal', '#d5dadd', 0.01, 0.01, 0.33, st + len * a, q.sheer + 0.17, s * q.w * 0.92, 0, 0, 0, 6); }
    }
    k.box('enamel', '#efeee8', 0.05, 0.9, W * 0.94, st, 1.0, 0); k.box('planks', '#e8d6b4', len * 0.54, 0.02, W * 0.8, st + len * 0.28, 1.1, 0);
    k.patch('glass', '#1d2b33', (a, b) => [st + len * (0.6 - 0.09 * b) - 0.25 * (a * 2 - 1) ** 2, 1.5 + 0.42 * b, (a * 2 - 1) * hw * 0.8], 14, 4, 0, [st, null, 0]); k.box('enamel', '#e8e8e2', 0.5, 0.42, 0.7, st + len * 0.47, 1.3, -0.4);
    for (const z of [-0.42, 0.42]) { k.round('matte', '#d8d2c4', 0.5, 0.14, 0.5, 0.05, st + len * 0.3, 1.32, z); k.round('matte', '#d8d2c4', 0.13, 0.5, 0.5, 0.05, st + len * 0.3 - 0.24, 1.55, z); }
    k.round('paint', '#101316', 0.5, 0.42, 0.36, 0.1, st - 0.24, 1.55, 0); k.round('steel', '#1b1e21', 0.24, 0.75, 0.14, 0.04, st - 0.2, 1.05, 0); k.cyl('metal', '#6d7479', 0.15, 0.15, 0.03, st - 0.34, 0.74, 0, 0, 0, HP, 12);
    guard(); rearLights(0.48);
  } else if (id === 'gooseneck') {
    k.box('steel', '#1f2326', L, 0.2, W * 0.5, mx, 0.92, 0); k.round('enamel', '#e6e8e6', L, 1.72, W, 0.05, mx, 1.9, 0);
    for (const s of [-1, 1]) { k.box('enamel', '#1b2f42', L - 0.06, 0.3, 0.01, mx, 1.24, s * (hw + 0.002)); for (const y of [1.05, 2.74]) k.box('metal', '#b9bec1', L - 0.02, 0.08, 0.03, mx, y, s * (hw - 0.006)); for (let i = 0; i <= 12; i++) k.box('enamel', '#cfd2d1', 0.04, 1.6, 0.02, F - 0.03 - i * (L - 0.06) / 12, 1.9, s * (hw - 0.002)); k.box('steel', '#5a6168', 0.1, 0.8, 0.1, F - 0.7, 0.55, s * 0.8); }
    k.round('steel', '#30363b', t.box0 + 0.5, 0.24, 0.7, 0.05, F / 2 + 0.1, 1.72, 0); k.beam('steel', '#30363b', [F + 0.7, 1.68, 0], [F - 0.2, 1.05, 0], 0.6, 0.18); k.cyl('metal', '#8d9499', 0.08, 0.08, 0.68, 0, 1.33, 0);
    k.box('matte', '#141618', 0.014, 1.6, 0.025, B - 0.005, 1.9, 0); for (const s of [-1, 1]) { for (const z of [0.18, 0.62]) k.cyl('metal', '#c4c9cc', 0.016, 0.016, 1.6, B - 0.03, 1.9, s * z); for (const y of [1.3, 1.9, 2.5]) k.round('metal', '#9aa1a5', 0.03, 0.06, 0.2, 0.01, B - 0.014, y, s * (hw - 0.1)); k.round('glow', '#8c1210', 0.02, 0.05, 0.16, 0.008, B - 0.01, 2.66, s * (hw - 0.25)); }
    side(1.02, 5); guard(); rearLights(0.88);
  } else if (id === 'semi') {
    k.box('steel', '#202427', L - 0.2, 0.2, 0.9, mx, 1.12, 0); k.box('enamel', '#dcdedb', L, 0.12, W, mx, 1.27, 0); k.round('enamel', '#e4e6e3', L, 0.1, W, 0.03, mx, H - 0.05, 0); k.box('corr', '#e4e5e3', 0.06, H - 1.35, W - 0.04, F - 0.03, (H + 1.25) / 2, 0);
    const cc = v.color || '#1d3f63';
    for (const s of [-1, 1]) {
      // tensioned curtain with vertical folds and straps
      k.patch('matte', cc, (a, b) => [F - 0.08 - (L - 0.16) * a, 1.34 + (H - 1.46) * b, s * (hw - 0.02 + 0.012 * Math.cos(a * 34 * Math.PI) * Math.sin(b * Math.PI))], 170, 5, 0, [null, null, 0]);
      for (let i = 1; i < 18; i++) k.box('matte', '#101214', 0.045, 0.34, 0.012, F - i * L / 18, 1.42, s * (hw + 0.006)); k.box('enamel', '#e9e9e4', 5.4, 0.09, 0.006, mx + 0.6, 2.25, s * (hw + 0.004)); k.box('enamel', '#e39a1c', 3.6, 0.09, 0.006, mx + 1.5, 2.45, s * (hw + 0.004));
      for (const x of [F - 0.04, B + 0.05]) k.box('metal', '#b7bdc0', 0.1, H - 1.3, 0.05, x, (H + 1.2) / 2, s * (hw - 0.012));
      k.box('steel', '#8b9196', 3.6, 0.09, 0.04, F - 4.6, 0.62, s * (hw - 0.05)); k.box('steel', '#8b9196', 3.6, 0.09, 0.04, F - 4.6, 0.9, s * (hw - 0.05)); k.beam('steel', '#4b5156', [F - 2.9, 1.1, s * 0.75], [F - 2.9, 0.06, s * 0.75], 0.14, 0.14); k.box('steel', '#4b5156', 0.35, 0.03, 0.3, F - 2.9, 0.05, s * 0.75);
    }
    k.box('enamel', '#e4e6e3', 0.05, H - 1.36, W - 0.06, B + 0.01, (H + 1.24) / 2, 0); k.box('matte', '#141618', 0.056, H - 1.4, 0.025, B + 0.006, (H + 1.24) / 2, 0);
    for (const s of [-1, 1]) for (const z of [0.2, 0.75]) { k.cyl('metal', '#c4c9cc', 0.018, 0.018, H - 1.45, B - 0.04, (H + 1.24) / 2, s * z); k.round('steel', '#33383b', 0.03, 0.05, 0.3, 0.01, B - 0.05, 1.75, s * z + 0.12); }
    k.cyl('metal', '#8d9499', 0.05, 0.05, 0.2, 0, 1.12, 0); k.box('steel', '#8b9196', 0.08, 0.1, W * 0.92, B + 0.25, 0.55, 0); for (const s of [-1, 1]) k.beam('steel', '#5b6166', [B + 0.3, 1.1, s * 0.6], [B + 0.25, 0.55, s * 0.6], 0.08, 0.08);
    side(1.27, 7); guard(t.wheelR, hw - 0.2, 0.4); rearLights(1.12);
  }
  return axles;
}
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
import { ring as ringOf } from './body.js';

export function buildTrailer(id) {
  const t = TRAILERS[id], k = new Kit(), g = new THREE.Group(), spins = [], hw = t.width / 2, B = -t.box1, big = id === 'semi', axles = trailerParts(k, id);
  g.add(k.build());
  for (const a of axles) for (const s of [-1, 1]) { const w = new Kit(); wheelParts(w, t.wheelR, big ? 0.36 : 0.2, 0, 0, 0, s, big ? 'truck' : id === 'caravan' ? 'alloy' : 'steel'); const m = w.build(); m.position.set(-t.len + a, t.wheelR, s * (hw - (big ? 0.2 : 0.12))); g.add(m); spins.push(m); }
  const brake = lamp('#ff2a1a'), reverse = lamp('#fff'), ly = { gooseneck: 0.88, semi: 1.12, box: 0.52, caravan: 0.5, horse: 0.5, boat: 0.48, utility: 0.5 }[id];
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, 0.17), brake); m.position.set(B - 0.047, ly + 0.02, s * (hw - 0.2)); const n = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.08), reverse); n.position.set(B - 0.047, ly - 0.03, s * (hw - 0.36)); g.add(m, n);
  }
  const b = new Kit(); blob(b, at(-(t.box0 + t.box1) / 2, 0, 0), t.box1 - t.box0, t.width, big || id === 'gooseneck' ? 0.55 : 0.75); g.add(...b.blobs);
  return { group: g, spins, brake, reverse };
}
export function parkedLorry(kit, i, m) {
  // only the trailer end is parked at the dock: a dropped semi-trailer, shortened
  kit.within(m, () => kit.within(at(3.6, 0, 0, 0, 0, 0, [0.68, 1, 0.98]), () => { const t = TRAILERS.semi; trailerParts(kit, 'semi', { color: ['#6b1a1c', '#23503d', '#2b4a78', '#7a5a1e'][i % 4] }); for (const a of [-1.31, 0, 1.31]) for (const s of [-1, 1]) wheelParts(kit, t.wheelR, 0.36, -t.len + a, t.wheelR, s * (t.width / 2 - 0.2), s, 'truck'); })); blob(kit, m, 9, 2.5, 0.6);
}

// Soft contact shadow: grounds every vehicle even where the sun shadow is thin.
let blobMat;
export function blob(kit, m, l, w, a = 0.75) {
  if (!blobMat) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), im = x.createImageData(128, 128);
    for (let i = 0; i < 128 * 128; i++) { const dx = Math.max(0, Math.abs((i % 128) - 63.5) - 40) / 23, dy = Math.max(0, Math.abs((i >> 7) - 63.5) - 34) / 29, d = Math.min(1, Math.hypot(dx, dy)); im.data[i * 4 + 3] = 235 * (1 - d) ** 1.7; }
    x.putImageData(im, 0, 0); blobMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: '#000', polygonOffset: true, polygonOffsetFactor: -2 });
  }
  const mat = blobMat.clone(); mat.opacity = a; mat.userData.own = true;
  const q = new THREE.Mesh(new THREE.PlaneGeometry(l * 1.22, w * 1.5).rotateX(-HP), mat); q.applyMatrix4(m); q.position.y = 0.016; q.renderOrder = 1; (kit.blobs ||= []).push(q);
}
