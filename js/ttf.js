/* A small TrueType writer: glyph outlines in, an installable .ttf out (an ArrayBuffer). No dependencies.
   Tables: head, hhea, maxp, OS/2, hmtx, cmap (format 4), loca (long), glyf, name, post (format 3).
   Glyphs are simple glyphs of straight segments (every point on the curve), marked as overlapping, since
   the engine unions strokes by the non-zero rule rather than by removing overlaps. */
import { UPM, LINE } from './engine.js';

class Buf {
  constructor() { this.b = []; }
  u8(v) { this.b.push(v & 255); return this; }
  u16(v) { return this.u8(v >> 8).u8(v); }
  i16(v) { return this.u16(v < 0 ? v + 65536 : v); }
  u32(v) { return this.u16(Math.floor(v / 65536) & 65535).u16(v & 65535); }
  fixed(v) { const x = Math.round(v * 65536); return this.u32(x < 0 ? x + 4294967296 : x); }
  tag(s) { for (const c of s) this.u8(c.charCodeAt(0)); return this; }
  date(ms) { const s = Math.floor(ms / 1000) + 2082844800; return this.u32(Math.floor(s / 4294967296)).u32(s % 4294967296); }
  pad4() { while (this.b.length % 4) this.u8(0); return this; }
  get length() { return this.b.length; }
}

const checksum = (bytes) => {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) sum = (sum + ((bytes[i] << 24) | ((bytes[i + 1] || 0) << 16) | ((bytes[i + 2] || 0) << 8) | (bytes[i + 3] || 0))) >>> 0;
  return sum;
};
const utf16be = (s) => { const o = []; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); o.push(c >> 8, c & 255); } return o; };

/* font = { family, designer, version, slant, xHeight, capHeight, weightClass, glyphs: [{ ch, advance, contours }] } */
export function writeTTF(font) {
  const now = Date.now();
  // glyph order: .notdef, then the font's glyphs (space first if present)
  const nd = Math.round(UPM * 0.5);
  // a hollow box: the outer contour clockwise (TrueType's outside), the inner one anticlockwise
  const notdef = { ch: null, advance: nd + 100, contours: [
    [[50, 0], [50, 700], [50 + nd, 700], [50 + nd, 0]],
    [[110, 60], [nd - 10, 60], [nd - 10, 640], [110, 640]],
  ] };
  const glyphs = [notdef, ...font.glyphs];

  /* glyf + loca */
  const glyf = new Buf(), loca = [];
  let maxPoints = 0, maxContours = 0, gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
  const metrics = [];
  for (const g of glyphs) {
    loca.push(glyf.length);
    const cs = g.contours.filter((c) => c.length >= 3);
    if (!cs.length) { metrics.push([g.advance, 0]); continue; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, npts = 0;
    for (const c of cs) for (const [x, y] of c) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); npts++; }
    gx0 = Math.min(gx0, x0); gy0 = Math.min(gy0, y0); gx1 = Math.max(gx1, x1); gy1 = Math.max(gy1, y1);
    maxPoints = Math.max(maxPoints, npts); maxContours = Math.max(maxContours, cs.length);
    metrics.push([g.advance, x0]);
    glyf.i16(cs.length).i16(x0).i16(y0).i16(x1).i16(y1);
    let end = -1;
    for (const c of cs) { end += c.length; glyf.u16(end); }
    glyf.u16(0); // no instructions
    for (let i = 0; i < npts; i++) glyf.u8(i === 0 ? 0x41 : 0x01); // on curve; the first flag also says OVERLAP_SIMPLE
    let px = 0;
    for (const c of cs) for (const [x] of c) { glyf.i16(x - px); px = x; }
    let py = 0;
    for (const c of cs) for (const [, y] of c) { glyf.i16(y - py); py = y; }
    glyf.pad4();
  }
  loca.push(glyf.length);

  const numGlyphs = glyphs.length;
  const advMax = Math.max(...metrics.map((m) => m[0]));
  const minLsb = Math.min(...metrics.map((m) => m[1]));
  let minRsb = Infinity, xMaxExt = -Infinity;
  glyphs.forEach((g, i) => {
    if (!g.contours.length) return;
    const xs = g.contours.flat().map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
    minRsb = Math.min(minRsb, g.advance - x1); xMaxExt = Math.max(xMaxExt, metrics[i][1] + (x1 - x0));
  });
  const winAsc = Math.max(LINE.asc, gy1), winDesc = Math.max(LINE.desc, -gy0);

  /* head */
  const head = new Buf().fixed(1).fixed(1).u32(0).u32(0x5f0f3cf5).u16(0x000b).u16(UPM).date(now).date(now)
    .i16(gx0).i16(gy0).i16(gx1).i16(gy1).u16(0).u16(8).i16(2).i16(1).i16(0);
  /* hhea */
  const slant = Math.tan(((font.slant || 0) * Math.PI) / 180);
  const hhea = new Buf().fixed(1).i16(winAsc).i16(-winDesc).i16(0).u16(advMax).i16(minLsb).i16(minRsb).i16(xMaxExt)
    .i16(slant ? 1000 : 1).i16(slant ? Math.round(slant * 1000) : 0).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).u16(numGlyphs);
  /* maxp 1.0 */
  const maxp = new Buf().fixed(1).u16(numGlyphs).u16(maxPoints).u16(maxContours).u16(0).u16(0).u16(2)
    .u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);
  /* hmtx */
  const hmtx = new Buf();
  for (const [adv, lsb] of metrics) hmtx.u16(adv).i16(lsb);
  /* cmap format 4: one segment per code point, plus the closing 0xFFFF segment */
  const map = glyphs.map((g, i) => [g.ch ? g.ch.codePointAt(0) : -1, i]).filter(([c]) => c >= 0 && c <= 0xffff).sort((a, b) => a[0] - b[0]);
  const segs = [...map.map(([c, g]) => [c, c, (g - c + 65536) % 65536]), [0xffff, 0xffff, 1]];
  const segX2 = segs.length * 2, es = Math.floor(Math.log2(segs.length)), sr = 2 * 2 ** es;
  const sub = new Buf().u16(4).u16(16 + segs.length * 8).u16(0).u16(segX2).u16(sr).u16(es).u16(segX2 - sr);
  segs.forEach((s) => sub.u16(s[1])); sub.u16(0);
  segs.forEach((s) => sub.u16(s[0]));
  segs.forEach((s) => sub.u16(s[2]));
  segs.forEach(() => sub.u16(0));
  const cmap = new Buf().u16(0).u16(2).u16(0).u16(3).u32(20).u16(3).u16(1).u32(20);
  for (const v of sub.b) cmap.b.push(v);
  /* OS/2 v4 */
  const codes = map.map((m) => m[0]).filter((c) => c > 0);
  const avg = Math.round(metrics.filter((m) => m[0] > 0).reduce((a, m) => a + m[0], 0) / Math.max(1, metrics.filter((m) => m[0] > 0).length));
  const os2 = new Buf().u16(4).i16(avg).u16(font.weightClass || 400).u16(5).u16(0)
    .i16(650).i16(600).i16(0).i16(75).i16(650).i16(600).i16(0).i16(350).i16(50).i16(300).i16(0);
  for (let i = 0; i < 10; i++) os2.u8(0);
  os2.u32(0b11111).u32(0).u32(0).u32(0).tag('NGLO').u16(0x40 | 0x80)
    .u16(Math.min(...codes)).u16(Math.max(...codes)).i16(LINE.typoAsc).i16(LINE.typoDesc).i16(LINE.typoGap)
    .u16(winAsc).u16(winDesc).u32(1).u32(0).i16(font.xHeight || 500).i16(font.capHeight || 700).u16(0).u16(32).u16(1);
  /* name */
  // the PostScript name must be printable ASCII with no spaces: the caller passes a transliteration (pack.ascii)
  const family = font.family || 'Untitled', ps = ((font.psName || family).replace(/[^A-Za-z0-9]/g, '') || 'Untitled').slice(0, 54) + '-Regular';
  const ver = `Version ${font.version || '1.000'}`;
  const names = [
    [0, font.copyright || `Made with Ŋlɔ (fonts.brightkumedzro.com).`],
    [1, family], [2, 'Regular'], [3, `${ver};NGLO;${ps}`], [4, family], [5, ver], [6, ps],
    [9, font.designer || ''], [10, font.description || ''], [11, 'https://fonts.brightkumedzro.com'],
    [13, font.license || 'This font is yours: free to use, share and sell, for personal and commercial work. Provided as is, without warranty.'],
    [14, font.licenseUrl || 'https://fonts.brightkumedzro.com/terms'],
  ].filter(([, s]) => s);
  const strs = names.map(([, s]) => utf16be(s));
  const name = new Buf().u16(0).u16(names.length).u16(6 + names.length * 12);
  let off = 0;
  names.forEach(([id], i) => { name.u16(3).u16(1).u16(0x409).u16(id).u16(strs[i].length).u16(off); off += strs[i].length; });
  for (const s of strs) for (const v of s) name.b.push(v);
  /* post 3.0 */
  const post = new Buf().fixed(1 * 3).fixed(-(font.slant || 0)).i16(-100).i16(50).u32(0).u32(0).u32(0).u32(0).u32(0);
  /* loca (long) */
  const locaB = new Buf(); loca.forEach((o) => locaB.u32(o));

  const tables = { 'OS/2': os2, cmap, glyf, head, hhea, hmtx, loca: locaB, maxp, name, post };

  /* kern (version 0, one format 0 subtable): pairs by glyph index, sorted, for HarfBuzz (Chrome, Figma), DirectWrite
     (Word) and Core Text alike, since the font has no GPOS */
  if (font.kerning?.length) {
    const gid = new Map(glyphs.map((g, i) => [g.ch, i]));
    const pairs = font.kerning
      .map(([a, b, v]) => [gid.get(a), gid.get(b), v])
      .filter(([a, b]) => a !== undefined && b !== undefined)
      .sort((p, q) => p[0] - q[0] || p[1] - q[1])
      .slice(0, 10920);
    const n = pairs.length, es3 = Math.floor(Math.log2(Math.max(1, n))), sr3 = 6 * 2 ** es3;
    const kern = new Buf().u16(0).u16(1).u16(0).u16(14 + n * 6).u16(0x0001).u16(n).u16(sr3).u16(es3).u16(n * 6 - sr3);
    for (const [a, b, v] of pairs) kern.u16(a).u16(b).i16(v);
    tables.kern = kern;
  }
  const tags = Object.keys(tables).sort();
  const n = tags.length, es2 = Math.floor(Math.log2(n)), sr2 = 16 * 2 ** es2;
  const dirB = new Buf().u32(0x00010000).u16(n).u16(sr2).u16(es2).u16(n * 16 - sr2);
  let offset = 12 + n * 16, headOff = 0;
  const placed = [];
  for (const t of tags) {
    const tb = tables[t].b;
    dirB.tag(t).u32(checksum(tb)).u32(offset).u32(tb.length);
    if (t === 'head') headOff = offset;
    placed.push([tb, offset]);
    offset += Math.ceil(tb.length / 4) * 4;
  }
  const bytes = new Uint8Array(offset);
  bytes.set(dirB.b, 0);
  for (const [tb, o] of placed) bytes.set(tb, o);
  const adj = (0xb1b0afba - checksum(bytes)) >>> 0;
  new DataView(bytes.buffer).setUint32(headOff + 8, adj);
  return bytes.buffer;
}
