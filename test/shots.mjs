import { chromium } from 'playwright-core';
const out = process.argv[2], w = +(process.argv[3] || 844), h = +(process.argv[4] || 390), only = process.argv[5];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const p = await c.newPage(); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text())); p.on('pageerror', (e) => console.log('PAGEERROR', e.message, e.stack));
await p.goto('http://localhost:5180/?debug'); await p.waitForSelector('[data-screen=home]'); await p.waitForTimeout(500);
const shot = (n) => p.screenshot({ path: `${out}/${n}.png` });
if (!only || only === 'menus') {
  await shot('home'); await p.click('#h-levels'); await p.waitForTimeout(300); await shot('levels'); await p.click('#s-levels [data-home]'); await p.click('#h-yard'); await p.waitForTimeout(300); await shot('yard');
}
const ids = await p.evaluate(() => ['tutorial', ...__tm.LEVELS.map((l) => l.id)]);
for (const id of ids) { if (only === 'menus' || only && !only.split(',').includes(id)) continue; await p.evaluate((id) => __tm.play(id === 'tutorial' ? __tm.TUTORIAL : __tm.LEVELS.find((l) => l.id === id)), id); await p.waitForTimeout(1200); await shot('l-' + id); }
console.log(await p.evaluate(() => JSON.stringify({ calls: __tm.view.r.info.render.calls, tris: __tm.view.r.info.render.triangles, avg: __tm.view.avg, dpr: __tm.view.dpr })));
await b.close();
