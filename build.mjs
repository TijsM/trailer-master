// Bundles everything into dist/: one self-contained index.html plus the few files a PWA must keep separate.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
const js = (await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: ['es2021', 'safari15'], write: false, loader: { '.webp': 'dataurl' }, legalComments: 'none' })).outputFiles[0].text;
const face = (w) => `@font-face{font-family:Overpass;font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${readFileSync(`node_modules/@fontsource/overpass/files/overpass-latin-${w}-normal.woff2`).toString('base64')}) format('woff2')}`;
const css = [400, 700, 900].map(face).join('') + readFileSync('src/style.css', 'utf8');
const html = readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js.replaceAll('</script', '<\\/script'));
rmSync('dist', { recursive: true, force: true }); mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html); cpSync('icons', 'dist/icons', { recursive: true });
const manifest = readFileSync('src/manifest.webmanifest', 'utf8'); writeFileSync('dist/manifest.webmanifest', manifest);
const sw = readFileSync('src/sw.js', 'utf8');
writeFileSync('dist/sw.js', sw.replace('__VERSION__', createHash('sha1').update(html + manifest + sw).digest('hex').slice(0, 10)));
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} kB`);
