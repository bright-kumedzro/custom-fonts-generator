// Makes a share card through the page (Web Share switched off, so it downloads) and checks it arrived.
// Needs http://localhost:5180. node scripts/card-test.mjs
import { createRequire } from 'node:module';
import { readdirSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire(process.env.PUPPETEER_FROM || new URL('../../holeshot/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');
const dir = fileURLToPath(new URL('../out/card/', import.meta.url));
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const p = await b.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.evaluateOnNewDocument(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
const cdp = await p.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
await p.setViewport({ width: 1280, height: 760 });
await p.goto('http://localhost:5180/', { waitUntil: 'networkidle0' });
await p.focus('#type'); await p.keyboard.sendCharacter(process.argv[2] || 'Kofi Ɛdem'); await wait(1600);
for (let i = 0; i < 2; i++) { await p.click('#stage'); await wait(1300); }
await p.click('#keep'); await wait(400);
await p.click('#share'); await wait(2500);
console.log(readdirSync(dir), errs);
await b.close();
