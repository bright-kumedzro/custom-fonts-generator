/* Packing a font for people to use: a WOFF web font (each table deflated with the browser's own
   CompressionStream), a @font-face snippet, a specimen page, a short read-me, and a zip that holds them all.
   No libraries. (WOFF2 needs Brotli, which browsers can't produce without a large WASM encoder; WOFF works in
   every browser.) */

const enc = new TextEncoder();

async function deflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/* sfnt (our .ttf) → WOFF 1.0 */
export async function toWOFF(ttf) {
  const src = new Uint8Array(ttf), dv = new DataView(ttf);
  const n = dv.getUint16(4);
  const tables = [];
  for (let i = 0; i < n; i++) {
    const r = 12 + i * 16;
    const tag = dv.getUint32(r), sum = dv.getUint32(r + 4), off = dv.getUint32(r + 8), len = dv.getUint32(r + 12);
    const raw = src.subarray(off, off + len);
    const z = await deflate(raw);
    tables.push({ tag, sum, len, data: z.length < len ? z : raw });
  }
  let size = 44 + n * 20;
  for (const t of tables) size += Math.ceil(t.data.length / 4) * 4;
  const out = new Uint8Array(size), o = new DataView(out.buffer);
  let sfntSize = 12 + n * 16;
  for (const t of tables) sfntSize += Math.ceil(t.len / 4) * 4;
  o.setUint32(0, 0x774f4646); o.setUint32(4, dv.getUint32(0)); o.setUint32(8, size); o.setUint16(12, n);
  o.setUint32(16, sfntSize); o.setUint16(20, 1); o.setUint16(22, 0);
  let at = 44 + n * 20;
  tables.forEach((t, i) => {
    const r = 44 + i * 20;
    o.setUint32(r, t.tag); o.setUint32(r + 4, at); o.setUint32(r + 8, t.data.length); o.setUint32(r + 12, t.len); o.setUint32(r + 16, t.sum);
    out.set(t.data, at);
    at += Math.ceil(t.data.length / 4) * 4;
  });
  return out;
}

/* a store-only zip (fonts are already compressed), with UTF-8 names so "Ama-Ŋɔ.ttf" survives */
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function zip(files) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
    c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0; for (const b of all) { out.set(b, p); p += b.length; }
  return out;
}

/* ASCII file names (some unzip tools still mangle UTF-8 names): Ghanaian letters spelled out, accents dropped.
   The font's own name keeps every letter. */
const TRANS = { Ŋ: 'Ng', ŋ: 'ng', Ɔ: 'O', ɔ: 'o', Ɛ: 'E', ɛ: 'e', Ɖ: 'D', ɖ: 'd', Ʋ: 'V', ʋ: 'v', Ɣ: 'G', ɣ: 'g', Ƒ: 'F', ƒ: 'f' };
export const ascii = (s) => [...s].map((c) => TRANS[c] ?? c).join('').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const fileBase = (family) => ascii(family).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'font';
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/* a family name inside a CSS string: backslashes and quotes escaped, line breaks gone, and "<" escaped too so
   the CSS can sit inside a <style> element (CSS reads the escape 3c as "<"); cssComment keeps a comment closed */
export const cssStr = (s) => s.replace(/[\r\n\f]+/g, ' ').replace(/[\\"]/g, '\\$&').replace(/</g, '\\3c ');
const cssComment = (s) => s.replace(/[\r\n\f]+/g, ' ').replace(/\*\//g, '* /').replace(/</g, '‹');

export function css(family, base, weight = 400, italic = false) {
  const q = cssStr(family);
  return `/* ${cssComment(family)}, made with Ŋlɔ (https://fonts.brightkumedzro.com). Put ${base}.woff next to this file. */
@font-face {
  font-family: "${q}";
  src: url("${base}.woff") format("woff"), url("${base}.ttf") format("truetype");
  font-weight: ${weight};
  font-style: ${italic ? 'italic' : 'normal'};
  font-display: swap;
}

/* use it: */
h1, .brand { font-family: "${q}", system-ui, sans-serif; }
`;
}

export function specimen(family, designer, base) {
  const f = esc(family), d = esc(designer || '');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${f}</title>
<style>
:root { color-scheme: light dark; --bg: #fff; --ink: #161616; --soft: #5c5c5c; --faint: #6f6f6f; --line: #ececea; --accent: #0071bd; }
@media (prefers-color-scheme: dark) { :root { --bg: #0c0c0c; --ink: #f4f4f5; --soft: #a1a1aa; --faint: #6b6b74; --line: #26262a; --accent: #33adff; } }
@font-face { font-family: "${cssStr(family)}"; src: url("${base}.woff") format("woff"), url("${base}.ttf") format("truetype"); }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, sans-serif; }
main { max-width: 1000px; margin: 0 auto; padding: 56px 24px 80px; }
.f { font-family: "${cssStr(family)}", system-ui; }
h1 { font-size: clamp(56px, 12vw, 140px); line-height: 1; margin: 0 0 8px; font-weight: 400; }
.by { color: var(--soft); margin: 0 0 48px; }
.row { border-top: 1px solid var(--line); padding: 22px 0; }
.lab { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--faint); margin: 0 0 8px; }
.big { font-size: clamp(32px, 6vw, 64px); line-height: 1.1; margin: 0; }
.mid { font-size: 28px; line-height: 1.3; margin: 0; }
.txt { font-size: 18px; line-height: 1.6; margin: 0; max-width: 60ch; }
footer { margin-top: 40px; color: var(--faint); font-size: 13px; }
a { color: var(--accent); }
</style></head><body><main>
<h1 class="f">${f}</h1>
<p class="by">${d ? `Designed by ${d}. ` : ''}Made with <a href="https://fonts.brightkumedzro.com">Ŋlɔ</a>.</p>
<div class="row"><p class="lab">Capitals</p><p class="big f">ABCDEFGHIJKLM NOPQRSTUVWXYZ</p></div>
<div class="row"><p class="lab">Lowercase</p><p class="big f">abcdefghijklm nopqrstuvwxyz</p></div>
<div class="row"><p class="lab">Ghanaian letters</p><p class="big f">Ɛɛ Ɔɔ Ŋŋ Ɖɖ Ʋʋ Ɣɣ Ƒƒ</p></div>
<div class="row"><p class="lab">Figures and punctuation</p><p class="mid f">0123456789 . , : ; ! ? ‘ ’ “ ” ( ) – — / + =</p></div>
<div class="row"><p class="lab">Accents and tones</p><p class="mid f">à á â ã ä ǎ è é ê ë ě ì í î ï ò ó ô õ ö ǒ ù ú û ü ñ</p></div>
<div class="row"><p class="lab">Ewe, Twi, Ga</p><p class="mid f">Ŋlɔ wò ŋkɔ. Akwaaba! Ɛyɛ dɛ. Ojekoo.</p></div>
<div class="row"><p class="lab">Text</p><p class="txt f">The quick brown fox jumps over the lazy dog. A good font is a voice: it says something before anyone reads a word. This one was made in a browser, in a minute, from a name.</p></div>
<footer>Install ${base}.ttf to use ${f} in Figma, Word, Canva and design apps. For websites, see ${base}.css.</footer>
</main></body></html>
`;
}

export function readme(family, designer, base) {
  return `${family}${designer ? `, designed by ${designer}` : ''}
Made with Ŋlɔ, https://fonts.brightkumedzro.com

WHAT'S IN HERE
  ${base}.ttf      the font: install it to use it in your apps
  ${base}.woff     the web font, for websites
  ${base}.css      a ready @font-face rule for websites
  specimen.html    open it to see every character

INSTALL IT
  Windows: right-click ${base}.ttf, then Install.
  Mac: double-click ${base}.ttf, then Install Font.
  Then it appears in Figma (desktop app, or with the Figma font installer), Word, Google Docs (as an upload in some tools),
  Photoshop, Illustrator, Affinity, Keynote and more. You may need to restart the app.
  Canva: Brand Kit > Fonts > Upload a font (Canva Pro).
  Phones: use an app like iFont (iPhone) or upload the font to the design app you use.

ON A WEBSITE
  Copy ${base}.woff, ${base}.ttf and ${base}.css to your site, link the CSS, and use font-family: "${family}".

LICENCE
  This font is yours. Use it, share it and sell work made with it, for anything, personal or commercial.
  It comes as is, without any guarantee. You're responsible for how you use and name it.
  Terms: https://fonts.brightkumedzro.com/terms

WHAT IT INCLUDES
  A-Z, a-z, 0-9, punctuation, the Ghanaian letters Ɛ ɛ Ɔ ɔ Ŋ ŋ Ɖ ɖ Ʋ ʋ Ɣ ɣ Ƒ ƒ, accented vowels and tone marks,
  and automatic kerning.
`;
}

/* the read-me for a remix of an open font: what's in it, and the licence it stays under */
export function remixReadme({ family, designer, base, original, licence, copyright, drawn, accents, scripts, blocked, chars }) {
  const letters = drawn.filter((c) => !/[̀-ͯ]/.test(c));
  const marks = drawn.length - letters.length + accents.length;
  const keepNames = [...new Set([...(blocked?.families || []), ...(blocked?.rfn || [])])].map((n) => `"${n}"`).join(', ');
  const terms = {
    ofl: `  You can use it for anything, personal or commercial, share it, change it, and bundle it with software or
  other work, including work you sell. You can't sell the font file on its own. Any changed version must keep
  this licence and get a new name${keepNames ? ` that doesn't use ${keepNames}` : ''}.`,
    apache: `  You can use it for anything, share it and change it. Keep ${licence.file} with it, and say what you changed
  if you change it again.`,
    ufl: `  You can use it for anything, share it and change it. Any changed version must keep this licence and get a
  new name${keepNames ? ` that doesn't use ${keepNames}` : ''}. Read ${licence.file} for the details.`,
  }[licence.kind];
  return `${family}${designer ? `, remixed by ${designer}` : ''}
A remix of ${original}, made with Ŋlɔ, https://fonts.brightkumedzro.com

WHAT'S IN HERE
  ${base}.ttf      the font: install it to use it in your apps
  ${base}.woff     the web font, for websites
  ${base}.css      a ready @font-face rule for websites
  specimen.html    open it to see every character
  ${licence.file.padEnd(16)} the licence this font is under

INSTALL IT
  Windows: right-click ${base}.ttf, then Install.
  Mac: double-click ${base}.ttf, then Install Font.
  Then it appears in Figma, Word, Photoshop, Illustrator, Affinity, Keynote and more. You may need to restart the app.
  Canva: Brand Kit > Fonts > Upload a font (Canva Pro).

ON A WEBSITE
  Copy ${base}.woff, ${base}.ttf and ${base}.css to your site, link the CSS, and use font-family: "${family}".

LICENCE
  This font is a modified version of ${original}, which is under the ${licence.name}.
  It stays under that licence: see ${licence.file}.
${terms}
  The original copyright notice is kept, in the font and in ${licence.file}:
    ${copyright}
  It comes as is, without any guarantee. Ŋlɔ's own terms (https://fonts.brightkumedzro.com/terms) cover
  using Ŋlɔ; they don't change this font's licence.

WHAT IT INCLUDES
  Ŋlɔ's ${chars} characters: A-Z, a-z, 0-9, punctuation, the Ghanaian letters Ɛ ɛ Ɔ ɔ Ŋ ŋ Ɖ ɖ Ʋ ʋ Ɣ ɣ Ƒ ƒ,
  accented vowels and tone marks, with automatic kerning.
${letters.length ? `  ${original} doesn't have ${letters.join(' ')}, so Ŋlɔ drew them to fit.\n` : ''}${marks ? `  Ŋlɔ also drew ${marks} accent${marks > 1 ? 's' : ''} the original doesn't have.\n` : ''}${scripts.length ? `  Not included yet: the original's ${scripts.join(', ')} characters.\n` : ''}`;
}
