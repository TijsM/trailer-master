// Re-creates src/assets/*.webp from CC0 originals (polyhaven.com). Usage: node assets.mjs <folder with originals>
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
const raw = process.argv[2], b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage(); let total = 0;
const url = (f) => `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,` + readFileSync(`${raw}/${f}`).toString('base64');
await p.evaluate(() => { window.img = (u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; }); window.cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }; });
const save = (name, u) => { const d = Buffer.from(u.split(',')[1], 'base64'); total += d.length; writeFileSync(`src/assets/${name}.webp`, d); console.log(name, (d.length / 1024).toFixed(0) + ' kB'); };
const tex = async (name, file, size, q, filter = 'none') => save(name, await p.evaluate(async ([u, s, q, f]) => { const i = await img(u), c = cv(s, s), x = c.getContext('2d'); x.filter = f; x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, s, s); return c.toDataURL('image/webp', q); }, [url(file), size, q, filter]));
await tex('asphalt', 'asphalt_02_diff.jpg', 1024, 0.62); await tex('asphalt_n', 'asphalt_02_nor.jpg', 1024, 0.55);
await tex('grass', 'leafy_grass_diff.jpg', 1024, 0.5, 'hue-rotate(28deg) saturate(1.15) brightness(.86)');
await tex('gravel', 'gravel_floor_02_diff.jpg', 1024, 0.42); await tex('gravel_n', 'gravel_floor_02_nor.jpg', 512, 0.5);
await tex('dirt', 'dirt_aerial_02_diff.jpg', 1024, 0.55); await tex('dirt_n', 'dirt_aerial_02_nor.jpg', 512, 0.5);
await tex('paver', 'concrete_pavement_diff.jpg', 512, 0.6); await tex('paver_n', 'concrete_pavement_nor.jpg', 512, 0.5);
await tex('concrete', 'concrete_wall_008_diff.jpg', 512, 0.6);
await tex('brick', 'red_brick_03_diff.jpg', 512, 0.68); await tex('brick_n', 'red_brick_03_nor.jpg', 512, 0.55);
await tex('plaster', 'white_plaster_02_diff.jpg', 512, 0.6, 'brightness(1.3) saturate(.6)');
await tex('corr_n', 'corrugated_iron_02_nor.jpg', 512, 0.6); await tex('corr', 'corrugated_iron_02_diff.jpg', 512, 0.6, 'grayscale(1) brightness(2.1)');
await tex('planks', 'weathered_brown_planks_diff.jpg', 512, 0.65); await tex('bark', 'bark_brown_02_diff.jpg', 512, 0.5);
await tex('roof', 'clay_roof_tiles_02_diff.jpg', 512, 0.6); await tex('roof_n', 'clay_roof_tiles_02_nor.jpg', 512, 0.55);
for (const [n, f] of [['sky_day', 'kloofendal_48d_partly_cloudy_puresky'], ['sky_morning', 'qwantani_late_afternoon_puresky'], ['sky_golden', 'belfast_sunset_puresky'], ['sky_overcast', 'kloofendal_overcast_puresky'], ['sky_dusk', 'qwantani_dusk_2_puresky']]) {
  // only the upper hemisphere is ever visible
  save(n, await p.evaluate(async (u) => { const i = await img(u), c = cv(2048, 512); c.getContext('2d').drawImage(i, 0, 0, i.width, i.height / 2, 0, 0, 2048, 512); return c.toDataURL('image/webp', 0.8); }, url(`s_${f}.jpg`)));
}
// foliage cards, composed from scanned leaves
save('leaves', await p.evaluate(async ([d, a]) => {
  const D = await img(d), A = await img(a), S = D.width, m = cv(S, S), x = m.getContext('2d', { willReadFrequently: true });
  x.drawImage(A, 0, 0, S, S); const al = x.getImageData(0, 0, S, S); x.drawImage(D, 0, 0, S, S); const di = x.getImageData(0, 0, S, S);
  for (let i = 0; i < di.data.length; i += 4) di.data[i + 3] = al.data[i]; x.putImageData(di, 0, 0);
  const k = S / 300, leaf = [[5, 5, 40, 113], [49, 4, 52, 114], [106, 8, 40, 112], [154, 5, 40, 104], [209, 4, 38, 120], [4, 187, 52, 110], [62, 172, 48, 126], [126, 180, 42, 116]];
  const c = cv(512, 512), o = c.getContext('2d'); let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 95; i++) {
    const an = r() * 6.283, rad = Math.sqrt(r()) * 205, L = leaf[r() * 8 | 0], h = 62 + r() * 34, w = h * L[2] / L[3];
    o.save(); o.translate(256 + Math.cos(an) * rad, 256 + Math.sin(an) * rad); o.rotate(an + Math.PI / 2 + (r() - 0.5) * 2);
    o.filter = `brightness(${(0.45 + layer * 0.32 + r() * 0.25).toFixed(2)}) saturate(1.05) hue-rotate(${(8 + r() * 18).toFixed(0)}deg)`;
    o.drawImage(m, L[0] * k, L[1] * k, L[2] * k, L[3] * k, -w / 2, -h / 2, w, h); o.restore();
  }
  return c.toDataURL('image/webp', 0.7);
}, [url('island_tree_02_diff.png'), url('island_tree_02_alpha.png')]));
save('fir', await p.evaluate(async ([d, a]) => {
  const D = await img(d), A = await img(a), S = D.width, m = cv(S, S), x = m.getContext('2d', { willReadFrequently: true });
  x.drawImage(A, 0, 0, S, S); const al = x.getImageData(0, 0, S, S); x.drawImage(D, 0, 0, S, S); const di = x.getImageData(0, 0, S, S);
  for (let i = 0; i < di.data.length; i += 4) di.data[i + 3] = al.data[i]; x.putImageData(di, 0, 0);
  const k = S / 300, c = cv(512, 512), o = c.getContext('2d'); let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // one bough: twigs feathering out along a stem that runs up the card
  for (let i = 0; i < 30; i++) { const t = i / 30, y = 480 - t * 400, sd = i % 2 ? 1 : -1, z = 210 * (1 - t * 0.55); o.save(); o.translate(256, y); o.rotate(sd * (1.15 - t * 0.6) + (r() - 0.5) * 0.3); o.filter = `brightness(${(0.8 + r() * 0.5).toFixed(2)}) saturate(1.1)`; o.drawImage(m, 90 * k, 122 * k, 104 * k, 112 * k, -z / 2, -z, z, z); o.restore(); }
  return c.toDataURL('image/webp', 0.7);
}, [url('fir_tree_01_diff.png'), url('fir_tree_01_alpha.png')]));
save('tuft', await p.evaluate(() => {
  const c = cv(256, 128), o = c.getContext('2d'); let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 120; i++) { const x = 20 + r() * 216, h = 40 + r() * 80, b = (r() - 0.5) * 50; o.strokeStyle = `hsl(${74 + r() * 26},${32 + r() * 22}%,${17 + r() * 22}%)`; o.lineWidth = 1.5 + r() * 2; o.beginPath(); o.moveTo(x, 128); o.quadraticCurveTo(x + b * 0.2, 128 - h * 0.6, x + b, 128 - h); o.stroke(); }
  return c.toDataURL('image/webp', 0.7);
}));
console.log('total', (total / 1048576).toFixed(2), 'MB'); await b.close();
