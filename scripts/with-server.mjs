// Serves the project at http://localhost:5180 for the length of one script run, then exits.
// node scripts/with-server.mjs scripts/theme-shoot.mjs [args]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = normalize(join(root, p));
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  try { const b = await readFile(file); res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }).end(b); }
  catch { res.writeHead(404).end('not found'); }
});
// if something already serves 5180 (e.g. python -m http.server), use that instead
let own = true;
await new Promise((r) => { server.once('error', () => { own = false; r(); }); server.listen(5180, '127.0.0.1', r); });
const target = process.argv[2];
process.argv.splice(1, 2, target);
try { await import(pathToFileURL(join(root, target)).href); } finally { if (own) server.close(); }
