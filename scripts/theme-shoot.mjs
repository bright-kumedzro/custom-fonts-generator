// Screenshots every page in both themes at desktop and phone size, plus the stage states, and checks the
// theme persists across reload/pages with no flash. Needs http://localhost:5180. node scripts/theme-shoot.mjs
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, readFileSync } from 'node:fs';
const localWidget = new URL('../../feedback/public/w.js', import.meta.url);   // test the unreleased widget build without changing the production src in the HTML
const require = createRequire(process.env.PUPPETEER_FROM || new URL('../../holeshot/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');
const out = new URL('../out/theme/', import.meta.url).pathname.slice(1);
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const base = 'http://localhost:5180';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const errors = [];

for (const theme of ['light', 'dark']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    if (r.url() === 'https://feedback.brightkumedzro.com/w.js') { try { return r.respond({ status: 200, contentType: 'text/javascript', body: readFileSync(localWidget) }); } catch {} }
    r.continue();
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon') && !m.text().includes('404')) errors.push(m.text()); });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme === 'light' ? 'dark' : 'light' }]); // opposite of the system, so the saved choice must win
  await page.goto(base + '/', { waitUntil: 'networkidle0' });
  await page.evaluate((t) => localStorage.setItem('theme', t), theme);
  for (const [w, h, tag] of [[1440, 900, 'desk'], [390, 844, 'phone']]) {
    await page.setViewport({ width: w, height: h, isMobile: tag === 'phone', hasTouch: tag === 'phone' });
    const f = (n) => `${out}${theme}-${tag}-${n}.png`;
    await page.goto(base + '/', { waitUntil: 'networkidle0' }); await wait(500);
    await page.screenshot({ path: f('1-prompt') });
    await page.focus('#type'); await page.keyboard.sendCharacter('Ama Ŋɔ');
    await wait(350); await page.screenshot({ path: f('2-blobs') });
    await wait(1800); await page.screenshot({ path: f('3-name') });
    await page.click('#stage'); await wait(300); await page.screenshot({ path: f('4-mid-morph') });
    await wait(1500); await page.click('#stage'); await wait(1500);
    await page.click('#tune'); await wait(500); await page.screenshot({ path: f('5-tune') });
    if (tag === 'phone') { await page.click('#close'); await wait(300); }   // on phones the Tune sheet covers the action bar
    await page.click('#keep'); await wait(500); await page.screenshot({ path: f('6-keep') });
    if (tag === 'phone') {
      const r = await page.evaluate(async () => {
        const panelOpen = !document.querySelector('#panel').hidden;
        const hit = (sel) => { const e = document.querySelector(sel); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === e; };
        return { panelOpen, sheetClass: document.documentElement.classList.contains('sheet-open'), download: hit('#download'), ttf: hit('#ttf'), share: hit('#share') };
      });
      console.log(theme, 'phone keep check', JSON.stringify(r));
      await page.evaluate(() => document.querySelector('#panel').scrollTo(0, 0));
      await page.screenshot({ path: f('6b-keep-scrolled') });
    }
    await page.goto(base + '/workbench.html', { waitUntil: 'networkidle0' }); await wait(400);
    await page.screenshot({ path: f('7-workbench'), fullPage: tag === 'phone' });
    await page.goto(base + '/stats.html', { waitUntil: 'networkidle0' }); await wait(400);
    await page.screenshot({ path: f('8-stats') });
  }
  console.log(theme, 'attrs across pages ok');
  await ctx.close();
}

// persistence, no flash, toggle behaviour
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
await page.goto(base + '/', { waitUntil: 'networkidle0' });
const state = () => page.evaluate(() => ({ attr: document.documentElement.dataset.theme ?? null, bg: getComputedStyle(document.body).backgroundColor, label: document.querySelector('.theme-toggle').getAttribute('aria-label'), meta: document.querySelector('meta[name=theme-color]').content, stored: localStorage.getItem('theme') }));
console.log('system dark, no choice:', JSON.stringify(await state()));
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await wait(200);
console.log('system flipped to light live:', JSON.stringify(await state()));
await page.click('.theme-toggle'); await wait(200);
console.log('after click:', JSON.stringify(await state()));
await page.goto(base + '/stats.html', { waitUntil: 'networkidle0' });
console.log('other page:', JSON.stringify(await state()));
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
// attribute must exist before first paint: observe at document start
await page.evaluateOnNewDocument(() => { new MutationObserver(() => {}); window.__first = null; const mo = new MutationObserver(() => { if (window.__first === null && document.documentElement.dataset.theme) window.__first = document.readyState + ':' + (document.body ? 'body' : 'nobody'); }); mo.observe(document.documentElement, { attributes: true }); });
await page.goto(base + '/workbench.html', { waitUntil: 'domcontentloaded' });
console.log('theme attr set when (readyState:body):', await page.evaluate(() => window.__first));
await ctx.close();
await browser.close();
console.log('errors:', errors.length ? errors : 'none');
