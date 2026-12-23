// Drives the real game (physics, collisions, scoring, unlocks, UI) headlessly along the solver's paths,
// then plays the whole lesson with keyboard + touch input, then checks offline.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import assert from 'node:assert';
import { Rig } from '../src/physics.js';
import { LEVELS, startOf } from '../src/levels.js';
const paths = JSON.parse(readFileSync(new URL('./paths.json', import.meta.url))), out = process.argv[2];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const ctx = () => b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const errs = []; const open = async (c) => { const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && errs.push(m.text())); await p.goto('http://localhost:5180/?debug'); await p.waitForSelector('[data-screen=home]'); return p; };

// The solver's path as poses every 0.2 m. Reversing is unstable, so the replay watches the trailer and corrects, as a driver would.
function poses(id) {
  const L = LEVELS.find((l) => l.id === id), rig = new Rig(L.trailer, ...startOf(L)); let q = { x: rig.x, z: rig.z, th: rig.th, ph: rig.ph }; const out = [q];
  for (const [d, s] of paths[id]) for (let i = 0; i < 3; i++) { q = Rig.roll(q, d * 0.2, rig.curvature(s), rig.v.hitch, rig.t.len); out.push(q); }
  return out.map((p) => [p.x, p.z, p.th, p.ph]);
}

async function levels([k, n] = [0, 1]) {
  const bad = [];
  const p = await open(await ctx()); await p.evaluate(() => { __tm.store.set.spring = false; });   // the replay sets the wheel itself
  for (const id of await p.evaluate(() => __tm.LEVELS.map((l) => l.id)).then((a) => a.filter((_, i) => i % n === k))) {
    // First with corrections. Where full lock leaves nothing to correct with, repeat the solver's inputs exactly.
    let r; for (const watch of [2.5, 1, 0.4, 0]) { r = await p.evaluate(async ([id, path, ref, watch]) => {
      const T = __tm, L = T.LEVELS.find((l) => l.id === id); await T.play(L);
      const { g, input } = T, dt = 1 / 60, tick = () => T.simulate(dt); let guard = 0;
      const legs = []; for (const [d, s] of path) { const e = legs.at(-1); if (e && e[0] === d && e[1] === s) e[2] += 0.6; else legs.push([d, s, 0.6]); }
      const wr = (a) => Math.atan2(Math.sin(a), Math.cos(a)), cl = (v, m) => Math.max(-m, Math.min(m, v)), len = g.rig.t.len, hk = g.rig.v.hitch, base = g.rig.travelled;
      const axle = (x, z, th, ph) => [x - hk * Math.cos(th) - len * Math.cos(ph), z - hk * Math.sin(th) - len * Math.sin(ph)];
      const steerFor = (d, s) => { if (d > 0 || !watch) return s; const f = Math.min(ref.length - 1.001, (g.rig.travelled - base) / 0.2), i = Math.floor(f), t = f - i, p = ref[i].map((v, k) => v + (k < 2 ? ref[i + 1][k] - v : wr(ref[i + 1][k] - v)) * t), a = axle(...p), b = axle(g.rig.x, g.rig.z, g.rig.th, g.rig.ph);
        const y = -(b[0] - a[0]) * Math.sin(p[3]) + (b[1] - a[1]) * Math.cos(p[3]), e = wr(g.rig.ph - p[3]), want = wr(p[2] - p[3]) + len * 0.5 * (e - cl(0.4 * y, 0.2)); return cl(s + watch * (wr(g.rig.th - g.rig.ph) - want), 1); };
      let carry = 0, dirWas = 0; for (const [d, s, l0] of legs) { const run = l0 - carry * d * dirWas;
        input.gear = d; input.steer = s; while (Math.abs(g.rig.steer - s) > 1e-4 && guard++ < 9e4) { input.steer = s; input.touchGo = 0; tick(); }
        const t0 = g.rig.travelled; for (;;) { const left = run - (g.rig.travelled - t0); if (left <= 0.004 || guard++ > 9e4 || g.done || g.hits) break; input.steer = steerFor(d, s); input.touchGo = Math.abs(g.rig.speed) ** 2 / 2.6 < left - 0.03 ? 0.22 : 0.045; tick(); }
        input.touchGo = 0; while (Math.abs(g.rig.speed) > 0.001) tick(); carry = g.rig.travelled - t0 - run; dirWas = d;
      }
      for (let i = 0; i < 100 && !g.done; i++) tick();
      // The path is replayed blind, so a long one can stop a little short: creep on, dead straight, for at most 0.8 m.
      const from = g.rig.travelled; let crept = 0; while (!g.done && crept < 0.8) { input.steer = g.rig.gamma * 1.5; input.gear = -1; input.touchGo = 0.07; tick(); crept = g.rig.travelled - from; if (++guard > 1e5) break; }
      input.touchGo = 0; for (let i = 0; i < 160 && !g.done; i++) tick();
      return { id, crept: +crept.toFixed(2), done: g.done, hits: g.hits, jacks: g.jacks, time: Math.round(g.time), par: L.par, ...g.result };
    }, [id, paths[id], poses(id), watch]); if (r.done && !r.hits && !r.jacks) break; }
    console.log(JSON.stringify(r)); if (!(r.done && r.hits === 0 && r.jacks === 0)) { bad.push(id); continue; }
    const t0 = Date.now(); await p.waitForSelector('[data-screen=result]', { timeout: 15000 }); const w = Date.now() - t0; if (w > 2500) console.log('slow result screen', id, w + 'ms');
    if (id === 'corner' && out) { await p.waitForTimeout(900); await p.screenshot({ path: out + '/result.png' }); }
  }
  assert.equal(bad.join(), '', 'not completed cleanly');
  const mine = await p.evaluate(([k, n]) => __tm.LEVELS.filter((_, i) => i % n === k).length, [k, n]);
  if (k === n - 1) { await p.click('#r-next'); await p.waitForSelector('[data-screen=yard]'); }
  assert.equal(Object.keys(await p.evaluate(() => JSON.parse(localStorage['trailer-master']).best)).length, mine);
}

async function lesson() {
  const p = await open(await ctx()); await p.click('#h-play'); await p.waitForSelector('[data-screen=play]'); await p.waitForTimeout(350);
  const G = () => p.evaluate(() => ({ i: __tm.g.lesson?.i, wait: __tm.g.lesson?.wait, gam: __tm.g.rig.gamma * 57.3, steer: __tm.input.steer, coach: document.querySelector('#coach-t').textContent }));
  const until = async (f, ms = 25000) => { const t = Date.now(); for (;;) { const s = await G(); if (f(s)) return s; if (Date.now() - t > ms) throw new Error('timeout ' + JSON.stringify(s)); await p.waitForTimeout(40); } };
  const next = async (n) => { const s = await until((s) => s.wait); console.log('step', s.i, '->', s.coach); if (out) await p.screenshot({ path: `${out}/lesson${s.i}.png` }); await p.tap('#coach-ok'); if (n !== undefined) await until((s) => s.i === n && !s.wait); };
  const cdp = await p.context().newCDPSession(p), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const c = async (sel, fy = 0.5) => { const r = await p.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height * fy, w: r.width }; };
  const go = { ...await c('#lever', 0.12), id: 2 }, back = { ...await c('#lever', 0.88), id: 2 }, mid = { ...await c('#lever', 0.5), id: 2 }, w = await c('#steer');
  // 1: hold the pedal by touch
  const sp = async (ok, what) => { let v; for (const t = Date.now(); Date.now() - t < 8000;) { v = await p.evaluate(() => __tm.g.rig.speed); if (ok(v)) return; await p.waitForTimeout(40); } throw new Error(what + ', speed ' + v); };
  await touch('touchStart', [go]); await sp((v) => v > 0.3, 'lever up drives forward');
  await touch('touchMove', [mid]); await sp((v) => v === 0, 'lever centred stands still');
  await touch('touchMove', [back]); await sp((v) => v < -0.3, 'lever down reverses');
  await touch('touchEnd', []); await sp((v) => v === 0, 'letting go stops'); console.log('lever ok');
  await touch('touchStart', [go]); await until((s) => s.wait); await touch('touchEnd', []); await next(1);
  // 2: real multi-touch. Thumb at the BOTTOM of the wheel moves left -> wheel turns right -> trailer goes left
  const th = (a) => ({ x: w.x + Math.cos(a) * w.w * 0.4, y: w.y + Math.sin(a) * w.w * 0.4, id: 1 });
  await touch('touchStart', [th(Math.PI / 2)]); for (let a = 90; a <= 170; a += 5) { await touch('touchMove', [th(a * Math.PI / 180)]); }
  assert((await G()).steer > 0.3, 'bottom-hand-left turns the wheel right');
  await touch('touchStart', [th(170 * Math.PI / 180), back]); const s2 = await until((s) => s.wait); assert(s2.gam < 0); await touch('touchEnd', []); await next(2);
  // 3 onwards on the keyboard
  await p.keyboard.down('ArrowLeft'); await p.keyboard.down('ArrowDown'); await until((s) => s.wait); await p.keyboard.up('ArrowDown'); await p.keyboard.up('ArrowLeft'); const t1 = Date.now(); await until((s) => s.steer === 0, 2000); console.log('wheel back at centre after', Date.now() - t1, 'ms'); await next(3);
  await p.keyboard.down('ArrowRight'); await p.waitForTimeout(500); await p.keyboard.down('ArrowDown'); await until((s) => s.wait); await p.keyboard.up('ArrowDown'); await p.keyboard.up('ArrowRight'); await next(4);
  await p.keyboard.down('ArrowRight'); await p.keyboard.down('ArrowDown'); await until((s) => s.wait, 40000); await p.keyboard.up('ArrowDown'); await p.keyboard.up('ArrowRight'); await next(5);
  await p.keyboard.down('ArrowUp'); await until((s) => s.wait); await p.keyboard.up('ArrowUp'); await next(6);
  // 7: a simple driver that aims the trailer at the bay: chase angle, corrected live
  await p.evaluate(() => { const { g, input } = __tm; __tm.store.set.spring = false; window.__drv = setInterval(() => {
    const t = g.rig.shapes().trailer, b = g.bay; if (g.lesson.wait) { input.touchGo = 0; return clearInterval(window.__drv); }
    const e = t.x - b.x, ph = g.rig.ph + Math.PI / 2, want = Math.max(-0.35, Math.min(0.35, e * 0.28)) ; const gam = Math.max(-0.4, Math.min(0.4, -(want - ph) * 1.6));
    input.steer = Math.max(-1, Math.min(1, (g.rig.gamma - gam) * 3 + gam * 0.9)); input.touchGo = b.z - t.z > 0.15 ? 0.6 : 0; }, 16); });
  await until((s) => s.wait, 40000); const ok = await p.evaluate(() => __tm.g.done); assert(ok, 'lesson parked'); await next(); await p.waitForFunction(() => __tm.g.level.id === 'straight');
  assert(await p.evaluate(() => __tm.store.tut));
}

async function offline() {
  const c = await ctx(), p = await open(c); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500);
  await c.setOffline(true); await p.goto('http://localhost:5180/'); await p.waitForSelector('[data-screen=home]', { timeout: 5000 });
  const cdp = await c.newCDPSession(p); const m = await cdp.send('Page.getAppManifest'); assert.equal(m.errors.length, 0); const ins = await cdp.send('Page.getInstallabilityErrors'); console.log('offline ok, installability errors:', JSON.stringify(ins.installabilityErrors.filter((e) => e.errorId !== 'in-incognito')));
  await p.setViewportSize({ width: 390, height: 844 }); assert(await p.isVisible('#rotate')); 
}
async function crash() {
  const p = await open(await ctx());
  const r = await p.evaluate(async () => {
    const T = __tm, { g, input } = T; T.store.set.spring = false; const run = (s, gear, go, n) => { for (let i = 0; i < n; i++) { input.steer = s; input.gear = gear; input.touchGo = go; T.simulate(1 / 60); } };
    await T.play(T.LEVELS.find((l) => l.id === 'twitchy')); g.rig.x += 1.2; run(0, -1, 0.62, 420); const cone = { hits: g.hits, down: g.cones.filter((c) => c.down).length };
    await T.play(T.LEVELS[0]); run(0, -1, 1, 60); run(0, 1, 1, 900); const wall = { hits: g.hits, v: g.rig.speed }; const z = g.rig.z; run(0, -1, 1, 120); wall.freed = g.rig.z - z;
    await T.play(T.LEVELS[0]); run(1, -1, 1, 900); const jack = { jacks: g.jacks, msg: document.querySelector('#coach-t').textContent }; run(0, 1, 1, 260); jack.cleared = !g.rig.jack;
    return { cone, wall, jack };
  });
  console.log(JSON.stringify(r)); assert(r.cone.hits > 0 && r.cone.hits === r.cone.down); assert(r.wall.hits === 1 && r.wall.v === 0 && r.wall.freed > 0.5); assert(r.jack.jacks === 1 && r.jack.cleared);
  const q = await (await ctx()).newPage(); await q.goto(new URL('../dist/index.html', import.meta.url).href); await q.waitForSelector('[data-screen=home]', { timeout: 5000 }); console.log('opens from file:// ok');
}
const [only, shard] = (process.argv[3] || '').split(':'), part = shard?.split('/').map(Number), jobs = { levels, lesson, offline, crash };
const res = await Promise.allSettled(Object.entries(jobs).filter(([k]) => !only || only === k).map(([k, f]) => f(k === 'levels' ? part : undefined).catch((e) => { throw new Error(k + ': ' + e.message); })));
for (const r of res) if (r.status === 'rejected') console.log('FAIL', r.reason.message); console.log('console errors:', errs); await b.close();
process.exit(res.some((r) => r.status === 'rejected') || errs.length ? 1 : 0);
