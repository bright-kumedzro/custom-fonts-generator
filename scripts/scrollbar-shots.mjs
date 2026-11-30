// Before/after scrollbar screenshots: node scripts/scrollbar-shots.mjs -> out/scrollbar/*.png (temporary static server on a random port)
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname } from 'node:path';
const require = createRequire('c:/Users/BrightKumedzro/Downloads/Projects/Development/holeshot/package.json');
const puppeteer = require('puppeteer-core');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, r) => { let u = q.url.split('?')[0]; if (u === '/') u = '/index.html'; else if (!extname(u)) u += '.html'; const f = '.' + u; if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f)); });
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--no-sandbox'] });
try {
  for (const theme of ['light', 'dark']) for (const mode of ['before', 'after']) {
    const p = await browser.newPage();
    await p.setViewport({ width: 1100, height: 420 });
    await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
    await p.goto(base + '/', { waitUntil: 'load' });
    await p.evaluate(() => { const b = document.querySelector('#panel'); if (b) b.hidden = false; });
    if (mode === 'before') await p.addStyleTag({ content: 'html,*{scrollbar-width:auto!important;scrollbar-color:auto!important}' });
    await new Promise((r) => setTimeout(r, 600));
    await p.screenshot({ path: `out/scrollbar/${mode}-${theme}-panel.png` });
    await p.close();
  }
} finally { await browser.close(); srv.close(); process.exit(0); }
