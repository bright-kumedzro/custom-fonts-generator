// Renders every test font in out/ as real web fonts (data URLs) on one page and screenshots it with Chrome.
// node scripts/specimen.mjs  → out/specimen.png
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.env.PUPPETEER_FROM || new URL('../../holeshot/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');

const dir = new URL('../out/', import.meta.url);
const fonts = readdirSync(dir).filter((f) => f.endsWith('.ttf')).sort();
const css = fonts.map((f, i) => `@font-face{font-family:F${i};src:url(data:font/ttf;base64,${readFileSync(new URL(f, dir)).toString('base64')}) format('truetype')}`).join('\n');
const TEXT = process.argv[2] || "ŊLƆ ŊlɔABCDEFGHIJKLM<br>NOPQRSTUVWXYZ", SIZE = process.argv[3] || 58, ONLY = process.argv[4];
const rows = fonts.map((f, i) => (ONLY && !f.includes(ONLY)) ? "" : `<div class="row"><span>${f.replace(/^test-|.ttf$/g, "")}</span><p style="font-family:F${i};font-size:${SIZE}px">${TEXT}</p></div>`).join("");
const html = `<!doctype html><meta charset="utf-8"><style>${css}
body{margin:0;background:#fff;color:#111;font-family:system-ui;padding:30px}
.row{display:flex;align-items:center;gap:24px;border-bottom:1px solid #eee;padding:8px 0}
.row span{width:90px;font-size:13px;color:#888}.row p{margin:0;line-height:1.05}</style>${rows}`;
writeFileSync(new URL('specimen.html', dir), html);

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const page = await browser.newPage();
await page.setViewport({ width: 1300, height: 900 });
await page.goto(new URL('specimen.html', dir).href);
await page.evaluate(() => document.fonts.ready);
const loaded = await page.evaluate(() => [...document.fonts].map((f) => f.status));
console.log('fonts:', loaded.join(' '));
await page.screenshot({ path: new URL('specimen.png', dir).pathname.slice(1), fullPage: true });
await browser.close();
