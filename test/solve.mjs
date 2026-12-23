// Proves every level is solvable with the real vehicle geometry: weighted hybrid A* over (x, z, car, trailer).
import { writeFileSync, readFileSync } from 'node:fs';
import { Rig, overlap, bayFit, wrap, DEG } from '../src/physics.js';
import { LEVELS, YARD, solids, cones, bayOf, startOf } from '../src/levels.js';
const STEERS = [-1, -0.5, 0, 0.5, 1], DS = 0.6, SUB = 3;
// node test/solve.mjs [k/n] : solve shard k of n. The last step, `node test/solve.mjs merge n`, writes paths and target times.
if (process.argv[2] === 'merge') { const P = {}; for (let i = 0; i < +process.argv[3]; i++) Object.assign(P, JSON.parse(readFileSync(new URL(`./paths-${i}.json`, import.meta.url)))); writeFileSync(new URL('./paths.json', import.meta.url), JSON.stringify(P)); const par = {}; for (const [k, p] of Object.entries(P)) { let c = 0, len = 0; p.forEach((q, i) => { if (i && q[0] !== p[i - 1][0]) c++; len += 0.6; }); const L = LEVELS.find((l) => l.id === k); if (L) par[k] = Math.round((10 + len / 0.62 + c * 5) * (L.cam === 'pov' ? 1.3 : 1) / 5) * 5; } writeFileSync(new URL('../src/pars.json', import.meta.url), JSON.stringify(par)); console.log('merged', Object.keys(P).length); process.exit(); }
const [K, N] = /^\d+\/\d+$/.test(process.argv[2] || '') ? process.argv[2].split('/').map(Number) : [0, 1];
const only = N > 1 || process.argv[2] === 'all' ? null : process.argv[2]; const out = {}; let bad = 0;
for (const [ix, L] of [...LEVELS, YARD].entries()) {
  if (ix % N !== K) continue;
  if (only && L.id !== only) continue;
  const rig = new Rig(L.trailer, ...startOf(L)), bay = bayOf(L.bay);
  const obs = [...solids(L), ...cones(L)].map((o) => ({ ...o, hl: o.hl + 0.04, hw: o.hw + 0.04, r: o.r + 0.06 }));   // keep 4 cm clear
  const free = (q) => { const s = rig.shapes(q.x, q.z, q.th, q.ph); return !obs.some(o => overlap(o, s.car) || overlap(o, s.trailer)); };
  const key = (q) => ((Math.round(q.x / 0.35) + 200) * 512 + Math.round(q.z / 0.35) + 200) * 4096 + ((Math.round(wrap(q.th) / 0.1) + 32) * 64) + Math.round(wrap(q.ph) / 0.1) + 32;
  const h = (q) => { const s = rig.shapes(q.x, q.z, q.th, q.ph).trailer; return Math.hypot(s.x - bay.x, s.z - bay.z) + 4 * Math.abs(wrap(q.ph - bay.a)) + 1 * Math.abs(wrap(q.th - q.ph)); };
  const heap = []; const push = (n) => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].f <= heap[i].f) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const r = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[i].f <= heap[c].f) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
  const s0 = { x: rig.x, z: rig.z, th: rig.th, ph: rig.ph };
  if (!free(s0)) { console.log(L.id, 'START BLOCKED'); bad++; continue; }
  push({ q: s0, g: 0, f: 0, d: 0, s: 0 }); const seen = new Set(); let goal = null, n = 0; const t0 = Date.now();
  while (heap.length && n < 250000) {
    const c = pop(), k = key(c.q); if (seen.has(k)) continue; seen.add(k); n++;
    const fit = bayFit(rig.shapes(c.q.x, c.q.z, c.q.th, c.q.ph).trailer, c.q.ph, bay);
    if (fit.over < -0.12 && Math.abs(fit.ang) < 5 * DEG) { goal = c; break; }
    for (const d of [-1, 1]) for (const s of STEERS) {
      let q = c.q, ok = true;
      for (let i = 0; i < SUB && ok; i++) { q = Rig.roll(q, d * DS / SUB, rig.curvature(s), rig.v.hitch, rig.t.len); ok = Math.abs(wrap(q.th - q.ph)) < rig.maxGamma - 0.03 && free(q); }
      if (!ok || seen.has(key(q))) continue;
      const g = c.g + DS + (c.d && c.d !== d ? 2.5 : 0) + 0.25 * Math.abs(s - c.s); push({ q, g, f: g + 1.6 * h(q), d, s, p: c });
    }
  }
  if (!goal) { console.log(L.id.padEnd(12), 'UNSOLVED', n); bad++; continue; }
  const path = []; for (let c = goal; c.p; c = c.p) path.unshift([c.d, c.s]);
  let pulls = 0; path.forEach((p, i) => { if (i && p[0] !== path[i - 1][0]) pulls++; });
  out[L.id] = path; console.log(L.id.padEnd(12), 'ok', (path.length * DS).toFixed(0) + 'm', 'direction changes', pulls, 'nodes', n, Date.now() - t0 + 'ms');
}
if (!only) writeFileSync(new URL(`./paths-${K}.json`, import.meta.url), JSON.stringify(out));
process.exit(bad ? 1 : 0);
