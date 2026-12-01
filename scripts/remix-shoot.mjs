// Drives "Start from a font you like" in headless Chrome, light and dark, at 1440 and 390 wide:
// pick Noto Sans JP → Match the feel → tune → download; Remix → sliders → a blocked name → download the zip;
// then a font whose licence isn't open (refused), one with no licence, a CFF .otf, a WOFF2 and a broken file.
// Asserts that no request carries the font, that the page keeps painting while the font is read, and that the
// remix zip holds OFL.txt and the new name. Screenshots go to out/remix-shots/.
// node scripts/with-server.mjs scripts/remix-shoot.mjs
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
const require = createRequire(process.env.PUPPETEER_FROM || new URL('../../holeshot/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');
const root = new URL('..', import.meta.url).pathname.slice(1);
const out = `${root}out/remix-shots/`;
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const fontsDir = `${root}scripts/testfonts/`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const base = 'http://localhost:5180';
const fails = [], notes = [];
const check = (ok, what) => { (ok ? notes : fails).push(what); console.log(ok ? '  ok  ' : '  FAIL', what); };

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const errors = [];
const noto = readFileSync(`${fontsDir}NotoSansJP-Regular.ttf`);
const probe = noto.subarray(20000, 20032).toString('base64');   // a slice of the font's bytes, to look for in requests

for (const theme of ['light', 'dark']) {
  for (const [w, hgt, tag] of [[1440, 900, 'desk'], [390, 844, 'phone']]) {
    console.log(`${theme} ${tag}`);
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const dl = `${out}dl-${theme}-${tag}/`; mkdirSync(dl, { recursive: true });
    const cdp = await browser.target().createCDPSession();   // downloads are set per browser context
    await cdp.send('Browser.setDownloadBehavior', { browserContextId: ctx.id, behavior: 'allow', downloadPath: dl.replace(/\//g, '\\') });
    await page.setRequestInterception(true);
    let picked = false;
    const after = [];
    page.on('request', (r) => {
      if (r.url().startsWith('https://feedback.brightkumedzro.com')) return r.respond({ status: 200, contentType: 'text/javascript', body: '' });
      if (picked) after.push({ url: r.url(), method: r.method(), body: r.postData() || '' });
      r.continue();
    });
    page.on('pageerror', (e) => errors.push(`${theme}/${tag}: ${e}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(`${theme}/${tag}: ${m.text()}`); });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
    await page.setViewport({ width: w, height: hgt, isMobile: tag === 'phone', hasTouch: tag === 'phone' });
    await page.goto(`${base}/`, { waitUntil: 'networkidle0' });
    await page.evaluate((t) => localStorage.setItem('theme', t), theme);
    await page.goto(`${base}/`, { waitUntil: 'networkidle0' });
    const f = (n) => `${out}${theme}-${tag}-${n}.png`;
    const shot = async (n) => { await wait(250); await page.screenshot({ path: f(n) }); };
    const pick = async (name) => { const el = await page.$('#fontfile'); await el.uploadFile(`${fontsDir}${name}`); };
    const visible = (sel) => page.$eval(sel, (el) => !el.hidden && el.offsetParent !== null).catch(() => false);
    const waitFor = (sel) => page.waitForFunction((s) => { const el = document.querySelector(s); return el && !el.hidden && el.offsetParent !== null; }, { timeout: 30000 }, sel);

    await page.focus('#type'); await page.keyboard.sendCharacter('Ama Ŋɔ'); await wait(1600);
    await shot('01-opening-name');
    await page.click('#fromfont'); await wait(400);
    await shot('02-picker');
    check(await page.$eval('#rights', (el) => el.textContent.includes('Only upload fonts you have the right to use.')), 'rights line beside the picker');

    // read Noto Sans JP while timing frames: the page must keep painting
    picked = true;
    const frames = page.evaluate(() => new Promise((res) => {
      const gaps = []; let last = performance.now(), t0 = last;
      const tick = (n) => { gaps.push(n - last); last = n; if (document.querySelector('#fres').hidden && n - t0 < 20000) requestAnimationFrame(tick); else res(gaps); };
      requestAnimationFrame(tick);
    }));
    const tPick = Date.now();
    await pick('NotoSansJP-Regular.ttf');
    await wait(120); await page.screenshot({ path: f('03-reading') });
    await waitFor('#fres');
    const gaps = (await frames).slice(2);
    const worst = Math.max(...gaps);
    console.log(`  read in ${Date.now() - tPick} ms, ${gaps.length} frames, worst gap ${worst.toFixed(0)} ms`);
    check(worst < 250, `page kept painting while reading (worst frame gap ${worst.toFixed(0)} ms)`);
    await shot('04-result-open-licence');
    const sum = await page.$eval('#fsum', (el) => el.textContent);
    check(/strokes/.test(sum) && /slant/.test(sum), `plain-words summary: "${sum}"`);
    check(await visible('#fremix'), 'Remix offered for an OFL font');
    check(/SIL Open Font License/.test(await page.$eval('#flic', (el) => el.textContent)), 'licence shown in plain words');

    // Match the feel → tune → keep → download
    await page.click('#fmatch'); await wait(1600);
    await shot('05-match-summary');
    check(/Matched to Noto Sans JP/.test(await page.$eval('#matched', (el) => el.textContent)), 'match summary in the tune panel');
    await page.$eval('#dials input[data-key="weight"]', (el) => { el.value = 120; el.dispatchEvent(new Event('input')); });
    await wait(300);
    if (tag === 'phone') { await page.click('#close'); await wait(300); }
    await page.click('#keep'); await wait(400);
    check((await page.$eval('#family', (el) => el.value)) === 'Ama Match', 'matched font named "Ama Match"');
    check(!(await visible('#nameerr')), 'no name check for a matched font');
    if (theme === 'light' && tag === 'desk') {
      await page.click('#download'); await wait(3000);
      const z = readdirSync(dl).find((n) => n.endsWith('.zip'));
      check(!!z, `matched font downloaded (${z})`);
      if (z) {
        const list = execSync(`unzip -l "${dl}${z}"`).toString();
        check(!/OFL\.txt/.test(list), 'matched font zip has no OFL.txt (it is an original Ŋlɔ font)');
        const rd = execSync(`unzip -p "${dl}${z}" "*/README.txt"`).toString();
        check(/This font is yours/.test(rd), 'matched font keeps Ŋlɔ’s own licence wording');
        execSync(`unzip -o -q "${dl}${z}" -d "${dl}match"`);
      }
    }

    // Remix
    await page.click('#close').catch(() => {}); await wait(250);
    await page.click('#tune'); await wait(300);
    await page.click('#fromfont2'); await wait(300);
    await page.click('#fremix');
    await page.waitForFunction(() => document.querySelector('#panel').dataset.mode === 'remix' && document.querySelector('#panel').dataset.view === 'tune', { timeout: 30000 });
    await wait(1500);
    await shot('06-remix-sliders');
    const rnotes = await page.$eval('#rnotes', (el) => el.textContent);
    check(/Japanese characters aren’t included yet/.test(rnotes), 'says Japanese characters aren’t included yet');
    check(/Ɛ/.test(rnotes) && /Ŋ/.test(rnotes), `says which letters Ŋlɔ drew: "${rnotes.slice(0, 120)}…"`);
    const before = await page.evaluate(() => document.querySelector('#rprev').toDataURL());
    for (const [k, v] of [['weight', 0.7], ['width', 1.15], ['corners', 0.6], ['slant', 6]]) {
      await page.$eval(`#rdials input[data-key="${k}"]`, (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, v);
      await wait(150);
    }
    await wait(1500);
    const afterPrev = await page.evaluate(() => document.querySelector('#rprev').toDataURL());
    check(before !== afterPrev, 'live preview changes with the sliders');
    await shot('07-remix-moved');
    if (tag === 'phone') { await page.click('#close'); await wait(300); }
    await page.click('#keep'); await wait(400);
    check((await page.$eval('#family', (el) => el.value)) === 'Ama Remix', 'remix defaults to "Ama Remix"');
    for (const bad of ['Noto Sans JP', 'Noto Remix', 'NotoRemix', 'Open Source Remix']) {
      await page.$eval('#family', (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, bad);
      const blocked = await visible('#nameerr') && await page.$eval('#download', (el) => el.disabled);
      check(blocked, `name "${bad}" blocked`);
    }
    await shot('08-name-blocked');
    await page.$eval('#family', (el) => { el.value = 'Ama Kente'; el.dispatchEvent(new Event('input')); });
    check(!(await visible('#nameerr')) && !(await page.$eval('#download', (el) => el.disabled)), 'name "Ama Kente" allowed');
    await shot('09-download-panel');
    if (theme === 'light' && tag === 'desk') {
      const n0 = readdirSync(dl).length;
      await page.click('#download');
      await page.waitForFunction(() => !document.querySelector('#download').disabled, { timeout: 60000 }); await wait(1500);
      const z = readdirSync(dl).find((n) => n === 'Ama-Kente.zip');
      check(!!z && readdirSync(dl).length > n0, 'remix zip downloaded');
      if (z) {
        const list = execSync(`unzip -l "${dl}${z}"`).toString();
        check(/Ama-Kente\/OFL\.txt/.test(list), 'remix zip contains OFL.txt');
        const ofl = execSync(`unzip -p "${dl}${z}" "*/OFL.txt"`).toString();
        check(/Reserved Font Name 'Source'/.test(ofl) && /Modified with Ŋlɔ/.test(ofl) && /SIL OPEN FONT LICENSE Version 1\.1/.test(ofl), 'OFL.txt keeps the copyright, the change note and the full licence');
        const rd = execSync(`unzip -p "${dl}${z}" "*/README.txt"`).toString();
        check(/stays under that licence/.test(rd) && /can't sell the font file on its own/.test(rd), 'README explains the font stays under the OFL');
        execSync(`unzip -o -q "${dl}${z}" -d "${dl}remix"`);
      }
    }

    // a font whose licence isn't open: refused, with Match the feel offered
    await page.click('#close').catch(() => {}); await wait(200);
    await page.click('#tune'); await wait(200); await page.click('#fromfont2'); await wait(200);
    await pick('Closed-Test.ttf'); await waitFor('#fres');
    check(!(await visible('#fremix')) && await visible('#fmatch'), 'restricted font: Remix refused, Match offered');
    await shot('10-refusal');
    await pick('NoLicence-Test.ttf'); await page.waitForFunction(() => /doesn’t say what licence/.test(document.querySelector('#flic').textContent), { timeout: 20000 });
    check(!(await visible('#fremix')), 'font with no licence: Remix refused');
    await pick('OpenCFF-Test.otf'); await page.waitForFunction(() => /Kente Open/.test(document.querySelector('#fname').textContent), { timeout: 20000 });
    check(await visible('#fremix'), 'CFF .otf with OFL: Remix offered');
    await pick('Broken.ttf'); await waitFor('#ferr');
    check(/damaged/.test(await page.$eval('#ferr', (el) => el.textContent)), 'broken file: a plain message');
    await shot('11-malformed');
    await pick('Fake.woff2'); await page.waitForFunction(() => /WOFF2/.test(document.querySelector('#ferr').textContent), { timeout: 20000 });
    check(true, 'WOFF2: asks for the .ttf or .otf');

    // nothing sent anywhere with the font in it
    const leaks = after.filter((r) => r.method !== 'GET' || r.body.length || r.body.includes(probe) || /\/api\//.test(r.url));
    check(!leaks.length, `no request carries the font (${after.length} requests after picking, all GET: ${[...new Set(after.map((r) => r.url.replace(base, '')))].join(', ')})`);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    check(scroll, 'no sideways scroll');
    await ctx.close();
  }
}
await browser.close();
console.log('page errors:', errors.length ? errors : 'none');
console.log(`${notes.length} passed, ${fails.length} failed`);
if (fails.length || errors.length) process.exitCode = 1;
