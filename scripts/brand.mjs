// Draws the site's own favicon (Ŋ) and share image (og.png) with the Ŋlɔ engine itself.
// node scripts/brand.mjs → favicon.svg, og.png
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DEFAULTS, buildGlyph } from '../js/engine.js';

const path = (g, x0, base, s) => g.contours.map((c) => 'M' + c.map(([x, y]) => `${(x0 + x * s).toFixed(1)} ${(base - y * s).toFixed(1)}`).join('L') + 'Z').join('');

// favicon: a bold Ŋ, white on near-black, rounded square
const eng = buildGlyph('Ŋ', { ...DEFAULTS, weight: 140, width: 1.05 });
const s = 44 / 1000;
const ink = eng.xMax - eng.xMin, x0 = 32 - ((eng.xMin + ink / 2) * s);
writeFileSync(new URL('../favicon.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0c0c0c"/><path fill="#f4f4f5" fill-rule="nonzero" d="${path(eng, x0, 49, s)}"/></svg>\n`);

// og.png: "Ŋlɔ wò ŋkɔ" in a few of the engine's own fonts, with the line underneath
const fonts = [
  { ...DEFAULTS, weight: 70 },
  { ...DEFAULTS, weight: 135, width: 1.15, soft: true },
  { ...DEFAULTS, weight: 120, width: 0.8, round: 0.4, contrast: 0.25 },
];
const word = (text, p, size, cx, base, fill) => {
  const gs = [...text].map((ch) => buildGlyph(ch, p));
  const w = gs.reduce((a, g) => a + g.advance, 0) * (size / 1000);
  let x = cx - w / 2, d = '';
  for (const g of gs) { d += path(g, x, base, size / 1000); x += g.advance * (size / 1000); }
  return `<path fill="${fill}" d="${d}"/>`;
};
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs><radialGradient id="g" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#18181b"/><stop offset="1" stop-color="#0c0c0c"/></radialGradient></defs>
<rect width="1200" height="630" fill="url(#g)"/>
${word('Ŋlɔ wò ŋkɔ', fonts[0], 150, 600, 250, '#f4f4f5')}
${word('Ŋlɔ', fonts[1], 96, 330, 430, '#a1a1aa')}${word('Ŋlɔ', fonts[2], 96, 600, 430, '#a1a1aa')}${word('Ŋlɔ', { ...DEFAULTS, slant: 11, weight: 90 }, 96, 870, 430, '#a1a1aa')}
<text x="600" y="530" fill="#a1a1aa" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="30" font-weight="500" text-anchor="middle">Write your name. Watch it become a font.</text>
<text x="600" y="578" fill="#6b6b74" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="22" text-anchor="middle">fonts.brightkumedzro.com</text>
</svg>`;
const require = createRequire(process.env.PUPPETEER_FROM || new URL('../../holeshot/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const page = await b.newPage();
await page.setViewport({ width: 1200, height: 630 });
await page.setContent(`<!doctype html><link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500&display=swap" rel="stylesheet"><style>body{margin:0}</style>${svg}`, { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: new URL('../og.png', import.meta.url).pathname.slice(1) });
await b.close();
console.log('favicon.svg, og.png');
