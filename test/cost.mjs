// Triangles and draw calls per level, for keeping the scenes light enough for phones. node test/cost.mjs [k/n]
import { chromium } from 'playwright-core';
const [k, n] = (process.argv[2] || '0/1').split('/').map(Number);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true })).newPage();
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto('http://localhost:5180/?debug'); await p.waitForSelector('[data-screen=home]');
const ids = await p.evaluate(() => __tm.LEVELS.map((l) => l.id));
for (const id of ids.filter((_, i) => i % n === k)) {
  await p.evaluate((id) => __tm.play(__tm.LEVELS.find((l) => l.id === id)), id); await p.waitForTimeout(250);
  console.log(await p.evaluate((id) => { const i = __tm.view.r.info.render, rows = [], v = __tm.view; v.scene.traverse((m) => { if (!m.isMesh) return; const g = m.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); rows.push([Math.round(t / 1000), m.material.name || Object.entries(m.material).find(([q]) => q === 'type')[1], m.isInstancedMesh ? 'x' + m.count : '', m.castShadow ? 's' : '']); }); rows.sort((a, c) => c[0] - a[0]); return id.padEnd(14) + String(Math.round(i.triangles / 1000)).padStart(5) + 'k ' + i.calls + ' calls | ' + rows.slice(0, 7).map((r) => r.join('')).join(' '); }, id));
}
await b.close();
