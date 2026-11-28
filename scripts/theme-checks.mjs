// Extra theme checks: persona remixes in light, the zip specimen in light/dark, reload persistence, keyboard focus on the toggle.
// node scripts/with-server.mjs scripts/theme-checks.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { specimen } from '../js/pack.js';
const require = createRequire(process.env.PUPPETEER_FROM || new URL('../../holeshot/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');
const out = new URL('../out/theme/', import.meta.url).pathname.slice(1);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
await page.setRequestInterception(true);
page.on('request', (r) => (r.url().includes('feedback.brightkumedzro.com') ? r.abort() : r.continue()));   // widget is not under test here

// 1. persona remixes in light
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://localhost:5180/', { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.setItem('theme', 'light'));
await page.reload({ waitUntil: 'networkidle0' });
await page.focus('#type'); await page.keyboard.sendCharacter('Kofi Ŋɔ'); await wait(1800);
for (let i = 1; i <= 5; i++) { await page.click('#stage'); await wait(2000); await page.screenshot({ path: `${out}light-persona-${i}.png` }); }
await page.click('#tune'); await wait(400);
await page.evaluate(() => { const c = document.querySelector('#soft'); c.click(); });
await wait(600); await page.screenshot({ path: `${out}light-persona-soft-tune.png` });

// 2. specimen from the zip, both schemes
const html = specimen('Ama Sans', 'Ama', 'ama-sans');
writeFileSync(`${out}specimen.html`, html);
for (const scheme of ['light', 'dark']) {
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
  await page.goto('http://localhost:5180/out/theme/specimen.html', { waitUntil: 'load' });
  await page.screenshot({ path: `${out}specimen-${scheme}.png` });
}
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);

// 3. reload persistence and keyboard focus, phone + workbench + desktop index
const probe = () => page.evaluate(() => ({ attr: document.documentElement.dataset.theme ?? null, stored: localStorage.getItem('theme'), label: document.querySelector('.theme-toggle').getAttribute('aria-label') }));
for (const [w, h, url, tag] of [[390, 844, '/', 'phone-index'], [390, 844, '/workbench.html', 'phone-workbench'], [1440, 900, '/workbench.html', 'desk-workbench']]) {
  await page.setViewport({ width: w, height: h, isMobile: w < 500, hasTouch: w < 500 });
  await page.goto('http://localhost:5180' + url, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.removeItem('theme'));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.focus('.theme-toggle');
  const focused = await page.evaluate(() => { const b = document.querySelector('.theme-toggle'); const cs = getComputedStyle(b); return { active: document.activeElement === b, outline: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor }; });
  await page.keyboard.press('Enter'); await wait(200);   // keyboard toggle
  const afterKey = await probe();
  await page.screenshot({ path: `${out}toggle-focus-${tag}.png`, clip: { x: Math.max(0, w - 120), y: 0, width: Math.min(120, w), height: 80 } });
  await page.reload({ waitUntil: 'networkidle0' });
  const afterReload = await probe();
  console.log(tag, 'focus', JSON.stringify(focused), '| after Enter', JSON.stringify(afterKey), '| after reload', JSON.stringify(afterReload));
}
await browser.close();
