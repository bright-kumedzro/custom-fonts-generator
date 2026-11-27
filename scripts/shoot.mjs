// Screenshots the workbench at desktop and phone width, presses "Surprise me" once, and checks a downloaded
// .ttf. Needs the page served at http://localhost:5180. node scripts/shoot.mjs
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
const require = createRequire(process.env.PUPPETEER_FROM || new URL('../../holeshot/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');
const out = new URL('../out/shots/', import.meta.url).pathname.slice(1);
mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: out.replace(/\//g, '\\') });

for (const [w, h, tag] of [[1440, 900, 'desk'], [390, 844, 'phone']]) {
  await page.setViewport({ width: w, height: h });
  await page.goto('http://localhost:5180/workbench.html', { waitUntil: 'networkidle0' });
  await page.screenshot({ path: `${out}${tag}.png`, fullPage: tag === 'phone' });
  console.log(tag, 'scrollWidth', await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]));
}
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://localhost:5180/workbench.html', { waitUntil: 'networkidle0' });
await page.click('#shuffle');
await new Promise((r) => setTimeout(r, 300));
await page.screenshot({ path: `${out}surprise.png` });
await page.click('#download');
await new Promise((r) => setTimeout(r, 1500));
const ttf = readdirSync(out).filter((f) => f.endsWith('.ttf'));
console.log('downloaded:', ttf.map((f) => `${f} ${statSync(out + f).size} B`).join(', ') || 'nothing');
console.log('errors:', errors);
await browser.close();
