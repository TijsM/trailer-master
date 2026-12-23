// Checks a published copy: loads, plays, installs, survives offline. node test/live.mjs <url>
import { chromium } from 'playwright-core';
import assert from 'node:assert';
const url = process.argv[2], errs = [];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const c = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }), p = await c.newPage();
p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('response', (r) => r.status() >= 400 && errs.push(r.status() + ' ' + r.url()));
const t = Date.now(); await p.goto(url); await p.waitForSelector('[data-screen=home]', { timeout: 30000 }); console.log('home after', Date.now() - t, 'ms');
await p.tap('#h-play'); await p.waitForSelector('[data-screen=play]'); console.log('lesson starts');
await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500);
const cdp = await c.newCDPSession(p), m = await cdp.send('Page.getAppManifest'); assert.equal(m.errors.length, 0);
console.log('installability errors', JSON.stringify((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors.filter((e) => e.errorId !== 'in-incognito')));
await c.setOffline(true); await p.goto(url); await p.waitForSelector('[data-screen=home]', { timeout: 15000 }); console.log('offline reload ok');
console.log('errors', errs); await b.close(); process.exit(errs.length ? 1 : 0);
