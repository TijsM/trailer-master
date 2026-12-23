// Longest frame while each kind of level opens (shader compiles show up here). node test/stall.mjs [ids]
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-shader-disk-cache'] });
const p = await (await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage();
p.on('pageerror', (e) => console.log('PAGEERROR', e.message)); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.text()));
const t0 = Date.now(); await p.goto('http://localhost:5180/?debug'); await p.waitForSelector('[data-screen=home]'); await p.waitForTimeout(1500); console.log('home after', Date.now() - t0 - 1500, 'ms');
for (const id of (process.argv[2] || 'straight,mirrors,parallel,drivepov,barnpov,latearrival,seminight,wetdock,slip2,mirrors').split(',')) {
  const r = await p.evaluate(async (id) => { const t = performance.now(); let last = t, worst = 0, after = 0, on = true; const f = () => { const n = performance.now(); worst = Math.max(worst, n - last); if (!document.querySelector('#fade').classList.contains('on')) after = Math.max(after, n - last); last = n; on && requestAnimationFrame(f); }; requestAnimationFrame(f); await __tm.play(__tm.LEVELS.find((l) => l.id === id)); const ready = performance.now() - t; await new Promise((k) => setTimeout(k, 2500)); on = false; return { ready: Math.round(ready), worst: Math.round(worst), visibleWorst: Math.round(after), programs: __tm.view.r.info.programs.length }; }, id);
  console.log(id.padEnd(12), JSON.stringify(r));
}
await b.close();
