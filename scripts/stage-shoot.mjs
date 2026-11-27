// Drives the opening like a visitor: types a name, catches frames mid-animation, remixes, opens the panel and
// downloads. Needs http://localhost:5180. node scripts/stage-shoot.mjs [name]
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, statSync, rmSync } from 'node:fs';
const require = createRequire(process.env.PUPPETEER_FROM || new URL('../../holeshot/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');
const out = new URL('../out/stage/', import.meta.url).pathname.slice(1);
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const name = process.argv[2] || 'Ama Ŋɔ';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(m.text()); });
const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: out.replace(/\//g, '\\') });
await page.setViewport({ width: 1280, height: 760 });
await page.goto('http://localhost:5180/', { waitUntil: 'networkidle0' });
await wait(300);
await page.screenshot({ path: `${out}01-prompt.png` });

const t0 = Date.now();
await page.focus('#type');
await page.keyboard.sendCharacter(name);   // one input event: the letters spawn with a stagger
await wait(350); await page.screenshot({ path: `${out}02-blobs.png` });
await wait(450); await page.screenshot({ path: `${out}03-forming.png` });
await wait(1200); await page.screenshot({ path: `${out}04-name.png` });

// frame time while animating a remix
const ft = await page.evaluate(() => new Promise((res) => {
  const ts = []; let last = performance.now();
  const tick = (n) => { ts.push(n - last); last = n; if (ts.length < 40) requestAnimationFrame(tick); else res(ts); };
  document.querySelector('#stage').click(); requestAnimationFrame(tick);
}));
await page.screenshot({ path: `${out}05-after-remix-1.png` });
await page.click('#stage');
await wait(320); await page.screenshot({ path: `${out}06-mid-morph.png` });
await wait(1200); await page.screenshot({ path: `${out}07-remix-2.png` });
await page.click('#tune'); await wait(500); await page.screenshot({ path: `${out}08-tune.png` });
await page.click('#keep'); await wait(500); await page.screenshot({ path: `${out}09-keep.png` });
await page.click('#download'); await wait(2500); await page.click('#ttf'); await wait(1500); await page.click('#share'); await wait(2500);

await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.goto('http://localhost:5180/', { waitUntil: 'networkidle0' });
await page.focus('#type'); await page.keyboard.sendCharacter('Kofi'); await wait(1800);
 await page.screenshot({ path: `${out}11-phone-zoom.png`, clip: { x: 230, y: 250, width: 160, height: 260 } });
await page.screenshot({ path: `${out}10-phone.png` });
console.log('scrollWidth', await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]));

const sorted = ft.slice(5).sort((a, b) => a - b);
console.log('remix frame ms: median', sorted[sorted.length >> 1].toFixed(1), 'p90', sorted[Math.floor(sorted.length * 0.9)].toFixed(1));
console.log('downloaded:', readdirSync(out).filter((f) => /.(ttf|zip|png)$/.test(f) && !/^[0-9]/.test(f)).map((f) => `${f} ${statSync(out + f).size} B`).join(', ') || 'nothing');
console.log('errors:', errors, 'in', ((Date.now() - t0) / 1000).toFixed(1), 's');
await browser.close();
