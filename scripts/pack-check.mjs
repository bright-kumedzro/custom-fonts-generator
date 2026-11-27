// Builds one font and its whole download bundle, unpacks it, and screenshots the specimen (which loads the WOFF).
// node scripts/pack-check.mjs
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { DEFAULTS, buildFont } from '../js/engine.js';
import { writeTTF } from '../js/ttf.js';
import { kerning } from '../js/kern.js';
import { toWOFF, zip, css, specimen, readme, fileBase, ascii } from '../js/pack.js';

const dir = new URL('../out/pack/', import.meta.url).pathname.slice(1);
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const family = 'Ama Ŋɔ Sans', designer = 'Ama', base = fileBase(family);
const p = { ...DEFAULTS, weight: 96 };
const glyphs = buildFont(p);
const ttf = writeTTF({ family, psName: ascii(family), designer, glyphs, kerning: kerning(glyphs, p.slant), slant: p.slant, xHeight: p.xh, capHeight: 700, weightClass: 500 });
const woff = await toWOFF(ttf);
const z = zip([
  { name: `${base}/${base}.ttf`, data: new Uint8Array(ttf) },
  { name: `${base}/${base}.woff`, data: woff },
  { name: `${base}/${base}.css`, data: css(family, base, 500) },
  { name: `${base}/specimen.html`, data: specimen(family, designer, base) },
  { name: `${base}/README.txt`, data: readme(family, designer, base) },
]);
writeFileSync(`${dir}${base}.zip`, z);
console.log(`ttf ${(ttf.byteLength / 1024).toFixed(1)} kB, woff ${(woff.length / 1024).toFixed(1)} kB, zip ${(z.length / 1024).toFixed(1)} kB`);
console.log(execSync(`unzip -o -q "${dir}${base}.zip" -d "${dir}" && unzip -l "${dir}${base}.zip"`).toString().trim());

const require = createRequire(process.env.PUPPETEER_FROM || new URL('../../holeshot/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.setViewport({ width: 1100, height: 800 });
await page.goto(`file:///${dir}${base}/specimen.html`);
await page.evaluate(() => document.fonts.ready);
console.log('specimen font:', await page.evaluate(() => [...document.fonts].map((f) => `${f.family} ${f.status}`).join(', ')));
await page.screenshot({ path: `${dir}specimen.png`, fullPage: true });
await browser.close();
