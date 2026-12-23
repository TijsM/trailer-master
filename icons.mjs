// Renders the PNG icons from one SVG using the locally installed Chrome.
import { chromium } from 'playwright-core';
const art = (k) => `<g transform="translate(256 256) scale(${k}) rotate(0)"><g transform="translate(66 -74)"><g transform="rotate(24)"><rect x="-54" y="-118" width="108" height="190" rx="30" fill="#ffb21a"/><path d="M-36-52Q0-70 36-52L30-20H-30Z" fill="#14181c"/><rect x="-32" y="42" width="64" height="16" rx="7" fill="#14181c"/></g></g><g transform="translate(31 4) rotate(62)"><path d="M0 0L-26 46H26Z" fill="none" stroke="#fff" stroke-width="13" stroke-linejoin="round"/><rect x="-62" y="44" width="124" height="196" rx="14" fill="#fff"/><path d="M-30 168L0 200L30 168M-30 124L0 156L30 124" fill="none" stroke="#0b4fa0" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/></g><circle cx="31" cy="4" r="15" fill="#fff" stroke="#0b4fa0" stroke-width="8"/></g>`;
const svg = (kind) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%" style="display:block">${kind === 'any' ? '<rect width="512" height="512" rx="104" fill="#0b4fa0"/><rect x="22" y="22" width="468" height="468" rx="84" fill="none" stroke="#fff" stroke-width="13"/>' : '<rect width="512" height="512" fill="#0b4fa0"/>'}${art(kind === 'mask' ? 0.8 : 0.98)}</svg>`;
const b = await chromium.launch({ channel: 'chrome' });
for (const [f, s, k] of [['icon-192', 192, 'any'], ['icon-512', 512, 'any'], ['maskable-512', 512, 'mask'], ['apple-touch-icon', 180, 'full']]) {
  const p = await b.newPage({ viewport: { width: s, height: s } }); await p.setContent(`<body style="margin:0;background:transparent">${svg(k)}`);
  await p.screenshot({ path: new URL(`./icons/${f}.png`, import.meta.url).pathname, omitBackground: true }); await p.close();
}
await b.close();
