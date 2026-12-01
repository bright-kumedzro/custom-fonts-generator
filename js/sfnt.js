/* A small, careful font reader for "Match the feel" and "Remix an open font". It reads only what Ŋlɔ needs:
   the names, the licence fields, the metrics, the character map, and the outlines of the glyphs it asks for, one
   at a time (a CJK font can hold 17,000+ glyphs; they're never all decoded). No DOM, so it runs in a Worker and
   in Node.

   Reads: TrueType (.ttf, glyf outlines, simple and composite), OpenType with CFF outlines (.otf, including
   CID-keyed fonts), WOFF 1.0 (inflated with the platform's DecompressionStream), and the first font of a
   collection (.ttc). Not read: WOFF2 (needs Brotli and a glyph transform), CFF2 (variable .otf). For a variable
   .ttf the outlines are its default style.

   Every read is bounds-checked (a DataView throws past its end, and offsets are checked against table sizes);
   loops and recursion are capped, so a broken or hostile file fails with a FontError instead of hanging. */

export class FontError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const fail = (code, msg) => { throw new FontError(code, msg); };

const MAX_TABLE = 64 * 1024 * 1024, MAX_TOTAL = 160 * 1024 * 1024;
const MAX_POINTS = 30000, MAX_DEPTH = 8, MAX_OPS = 60000;
// every glyph or component visited while building one glyph counts here, empty ones too, so a few composites
// that each pull in hundreds of others can't multiply into billions of reads
const MAX_VISITS = 5000;
// flattened points: per glyph, and per font in remix.prepare (see MAX_FONT_POINTS)
export const MAX_GLYPH_POINTS = 20000, MAX_FONT_POINTS = 400000;
const COMPLEX = 'This font is too complex for Ŋlɔ to remix. You can still match its feel.';

const tagAt = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));

async function inflate(bytes, size) {
  if (typeof DecompressionStream === 'undefined') fail('woff', 'This browser can’t unpack WOFF files. Use the .ttf or .otf.');
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  const reader = s.getReader(), out = new Uint8Array(size);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) { reader.cancel(); fail('broken', 'A table in this WOFF file unpacks bigger than it says.'); }
    out.set(value, at); at += value.length;
  }
  if (at !== size) fail('broken', 'A table in this WOFF file is cut short.');
  return out;
}

/* the table directory: a Map of tag → Uint8Array (a view into the file, or an inflated WOFF table) */
async function tables(buf) {
  const all = new Uint8Array(buf), dv = new DataView(buf);
  if (buf.byteLength < 12) fail('short', 'This file is too small to be a font.');
  const sig = tagAt(dv, 0);
  if (sig === 'wOF2') fail('woff2', 'This is a WOFF2 web font, which Ŋlɔ can’t open yet. Use the .ttf or .otf version of the font.');
  const map = new Map();
  if (sig === 'wOFF') {
    const flavor = dv.getUint32(4), n = dv.getUint16(12);
    if (flavor !== 0x00010000 && flavor !== 0x4f54544f && flavor !== 0x74727565) fail('format', 'This WOFF file holds something Ŋlɔ can’t read.');
    if (n === 0 || n > 200) fail('broken', 'This file’s table list doesn’t make sense.');
    let total = 0;
    for (let i = 0; i < n; i++) {
      const r = 44 + i * 20;
      const tag = tagAt(dv, r), off = dv.getUint32(r + 4), comp = dv.getUint32(r + 8), orig = dv.getUint32(r + 12);
      if (off + comp > buf.byteLength || comp > orig || orig > MAX_TABLE) fail('broken', 'A table in this WOFF file points outside it.');
      total += orig;
      if (total > MAX_TOTAL) fail('big', 'This font unpacks too big for Ŋlɔ to read.');
      const raw = all.subarray(off, off + comp);
      map.set(tag, comp < orig ? { z: raw, size: orig } : raw);
    }
    return { map, flavor };
  }
  let base = 0;
  if (sig === 'ttcf') {
    if (dv.getUint32(8) < 1) fail('broken', 'This font collection is empty.');
    base = dv.getUint32(12);
    if (base + 12 > buf.byteLength) fail('broken', 'This font collection is damaged: it points past the end of the file.');
  }
  const flavor = dv.getUint32(base);
  if (flavor !== 0x00010000 && flavor !== 0x4f54544f && flavor !== 0x74727565) fail('format', 'This doesn’t look like a font file. Use a .ttf or .otf.');
  const n = dv.getUint16(base + 4);
  if (n === 0 || n > 200) fail('broken', 'This file’s table list doesn’t make sense.');
  for (let i = 0; i < n; i++) {
    const r = base + 12 + i * 16;
    const tag = tagAt(dv, r), off = dv.getUint32(r + 8), len = dv.getUint32(r + 12);
    if (off + len > buf.byteLength) fail('broken', 'This font file is damaged or cut short: its tables point past the end of the file.');
    map.set(tag, all.subarray(off, off + len));
  }
  return { map, flavor };
}

const view = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

/* ---------- names ---------- */
const MAC_ROMAN_HI = 'ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»… ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ';
function readNames(u8) {
  const out = {};
  if (!u8) return out;
  const dv = view(u8), count = dv.getUint16(2), strOff = dv.getUint16(4);
  const rank = {};
  for (let i = 0; i < Math.min(count, 2000); i++) {
    const r = 6 + i * 12;
    const pid = dv.getUint16(r), eid = dv.getUint16(r + 2), lang = dv.getUint16(r + 4), id = dv.getUint16(r + 6), len = dv.getUint16(r + 8), off = dv.getUint16(r + 10);
    if (id > 25) continue;
    let s = null, score = 0;
    const at = strOff + off;
    if (at + len > u8.byteLength) continue;
    if (pid === 3 && (eid === 1 || eid === 10) || pid === 0) {
      let t = '';
      for (let k = 0; k + 1 < len; k += 2) t += String.fromCharCode(dv.getUint16(at + k));
      s = t; score = pid === 3 ? (lang === 0x409 ? 4 : 2) : 3;
    } else if (pid === 1 && eid === 0) {
      let t = '';
      for (let k = 0; k < len; k++) { const c = dv.getUint8(at + k); t += c < 128 ? String.fromCharCode(c) : MAC_ROMAN_HI[c - 128]; }
      s = t; score = lang === 0 ? 1 : 0;
    }
    if (s !== null && (rank[id] ?? -1) < score) { rank[id] = score; out[id] = s; }
  }
  return out;
}

/* ---------- cmap ---------- */
function readCmap(u8) {
  if (!u8) fail('broken', 'This font has no character map.');
  const dv = view(u8), n = dv.getUint16(2);
  let best = null, bestScore = -1;
  for (let i = 0; i < Math.min(n, 100); i++) {
    const pid = dv.getUint16(4 + i * 8), eid = dv.getUint16(6 + i * 8), off = dv.getUint32(8 + i * 8);
    if (off + 4 > u8.byteLength) continue;
    const fmt = dv.getUint16(off);
    const score = fmt === 12 && (pid === 3 && eid === 10 || pid === 0) ? 3 : fmt === 4 && (pid === 3 && (eid === 1 || eid === 0) || pid === 0) ? 2 : 0;
    if (score > bestScore) { best = off; bestScore = score; }
  }
  if (bestScore <= 0) fail('format', 'This font’s character map is in a form Ŋlɔ can’t read.');
  const fmt = dv.getUint16(best);
  const ranges = [];   // [start, end, glyphFor(cp)]
  if (fmt === 4) {
    const segX2 = dv.getUint16(best + 6), seg = segX2 / 2;
    const ends = best + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ros = deltas + segX2;
    for (let s = 0; s < seg; s++) {
      const end = dv.getUint16(ends + s * 2), start = dv.getUint16(starts + s * 2), delta = dv.getInt16(deltas + s * 2), ro = dv.getUint16(ros + s * 2);
      if (start > end || start === 0xffff) continue;
      const roAt = ros + s * 2;
      ranges.push([start, end, (cp) => {
        if (!ro) return (cp + delta) & 0xffff;
        const at = roAt + ro + (cp - start) * 2;
        if (at + 2 > u8.byteLength) return 0;
        const g = dv.getUint16(at);
        return g ? (g + delta) & 0xffff : 0;
      }]);
    }
  } else {
    const groups = dv.getUint32(best + 12);
    if (groups > 200000) fail('broken', 'This font’s character map is too big to be real.');
    for (let i = 0; i < groups; i++) {
      const r = best + 16 + i * 12, start = dv.getUint32(r), end = dv.getUint32(r + 4), g0 = dv.getUint32(r + 8);
      if (start > end || end > 0x10ffff) continue;
      ranges.push([start, end, (cp) => g0 + (cp - start)]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const lookup = (cp) => {
    let lo = 0, hi = ranges.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1, r = ranges[mid];
      if (cp < r[0]) hi = mid - 1; else if (cp > r[1]) lo = mid + 1; else return r[2](cp);
    }
    return 0;
  };
  // how many mapped characters fall in [a, b] (for "this font also has Japanese characters")
  const countIn = (a, b) => ranges.reduce((n, r) => n + Math.max(0, Math.min(b, r[1]) - Math.max(a, r[0]) + 1), 0);
  return { lookup, countIn, total: ranges.reduce((n, r) => n + r[1] - r[0] + 1, 0) };
}

/* ---------- glyf ---------- */
function glyfReader(tbl, numGlyphs) {
  const head = view(tbl.get('head')), long = head.getInt16(50) === 1;
  const loca = tbl.get('loca'), glyf = tbl.get('glyf');
  if (!loca || !glyf) fail('broken', 'This font is missing its outlines.');
  const lv = view(loca), gv = view(glyf);
  const offs = (g) => {
    if (g < 0 || g >= numGlyphs) return null;
    const a = long ? lv.getUint32(g * 4) : lv.getUint16(g * 2) * 2, b = long ? lv.getUint32(g * 4 + 4) : lv.getUint16(g * 2 + 2) * 2;
    if (b <= a) return null;
    if (b > glyf.byteLength) fail('broken', 'A glyph in this font points past the end of its outlines.');
    return [a, b];
  };
  // contours as lists of [x, y, onCurve]
  function read(g, depth = 0, budget = { pts: 0, visits: 0 }) {
    if (depth > MAX_DEPTH) fail('broken', 'A glyph in this font is built from itself.');
    if (++budget.visits > MAX_VISITS) fail('complex', COMPLEX);
    const o = offs(g);
    if (!o) return [];
    const [at] = o, nc = gv.getInt16(at);
    if (nc >= 0) {
      const ends = [];
      for (let i = 0; i < nc; i++) ends.push(gv.getUint16(at + 10 + i * 2));
      const np = nc ? ends[nc - 1] + 1 : 0;
      budget.pts += np;
      if (budget.pts > MAX_POINTS) fail('broken', 'A glyph in this font has too many points.');
      let p = at + 10 + nc * 2;
      p += 2 + gv.getUint16(p);              // skip instructions
      const flags = new Uint8Array(np);
      for (let i = 0; i < np;) {
        const f = gv.getUint8(p++);
        flags[i++] = f;
        if (f & 8) { let r = gv.getUint8(p++); while (r-- > 0 && i < np) flags[i++] = f; }
      }
      const xs = new Int32Array(np), ys = new Int32Array(np);
      let v = 0;
      for (let i = 0; i < np; i++) {
        const f = flags[i];
        if (f & 2) { const d = gv.getUint8(p++); v += f & 16 ? d : -d; } else if (!(f & 16)) { v += gv.getInt16(p); p += 2; }
        xs[i] = v;
      }
      v = 0;
      for (let i = 0; i < np; i++) {
        const f = flags[i];
        if (f & 4) { const d = gv.getUint8(p++); v += f & 32 ? d : -d; } else if (!(f & 32)) { v += gv.getInt16(p); p += 2; }
        ys[i] = v;
      }
      if (p > o[1] + 3) fail('broken', 'A glyph in this font runs past its own end.');
      const cs = [];
      let s = 0;
      for (const e of ends) {
        if (e < s || e >= np) fail('broken', 'A glyph in this font has a broken contour list.');
        const c = [];
        for (let i = s; i <= e; i++) c.push([xs[i], ys[i], (flags[i] & 1) === 1]);
        cs.push(c); s = e + 1;
      }
      return cs;
    }
    // composite: components placed by offsets (or by matching points) and 2×2 transforms
    let p = at + 10, more = true;
    const out = [];
    let guard = 0;
    while (more) {
      if (++guard > 256) fail('broken', 'A glyph in this font has too many parts.');
      const flags = gv.getUint16(p), gi = gv.getUint16(p + 2); p += 4;
      let a1, a2;
      if (flags & 1) { a1 = flags & 2 ? gv.getInt16(p) : gv.getUint16(p); a2 = flags & 2 ? gv.getInt16(p + 2) : gv.getUint16(p + 2); p += 4; }
      else { a1 = flags & 2 ? gv.getInt8(p) : gv.getUint8(p); a2 = flags & 2 ? gv.getInt8(p + 1) : gv.getUint8(p + 1); p += 2; }
      let xx = 1, xy = 0, yx = 0, yy = 1;
      const f2 = (q) => gv.getInt16(q) / 16384;
      if (flags & 8) { xx = yy = f2(p); p += 2; }
      else if (flags & 0x40) { xx = f2(p); yy = f2(p + 2); p += 4; }
      else if (flags & 0x80) { xx = f2(p); xy = f2(p + 2); yx = f2(p + 4); yy = f2(p + 6); p += 8; }
      more = !!(flags & 0x20);
      const part = read(gi, depth + 1, budget);
      let dx = 0, dy = 0;
      if (flags & 2) { dx = a1; dy = a2; }
      else {
        // match a point of what's built so far to a point of this component
        const built = out.flat(), mine = part.flat();
        const P = built[a1], Q = mine[a2];
        if (P && Q) { dx = P[0] - (Q[0] * xx + Q[1] * yx); dy = P[1] - (Q[0] * xy + Q[1] * yy); }
      }
      for (const c of part) out.push(c.map(([x, y, on]) => [x * xx + y * yx + dx, x * xy + y * yy + dy, on]));
    }
    return out;
  }
  // TrueType contours → path commands (quadratic)
  return (g) => read(g).map((c) => {
    const n = c.length;
    if (n < 2) return null;
    let start = c.findIndex((q) => q[2]);
    let pts = c;
    if (start < 0) { // all off-curve: start at the midpoint of the first two
      const m = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2, true];
      pts = [m, ...c.slice(1), c[0]]; start = 0;
    } else pts = [...c.slice(start), ...c.slice(0, start)];
    const cmds = [['M', pts[0][0], pts[0][1]]];
    let ctrl = null;
    for (let i = 1; i <= pts.length; i++) {
      const q = pts[i % pts.length];
      if (q[2]) {
        if (ctrl) { cmds.push(['Q', ctrl[0], ctrl[1], q[0], q[1]]); ctrl = null; } else cmds.push(['L', q[0], q[1]]);
      } else if (ctrl) {
        const mx = (ctrl[0] + q[0]) / 2, my = (ctrl[1] + q[1]) / 2;
        cmds.push(['Q', ctrl[0], ctrl[1], mx, my]); ctrl = q;
      } else ctrl = q;
    }
    return cmds;
  }).filter(Boolean);
}

/* ---------- CFF ---------- */
function cffReader(u8, numGlyphs) {
  const dv = view(u8);
  function index(at) {
    const count = dv.getUint16(at);
    if (!count) return { count: 0, end: at + 2, get: () => null };
    const os = dv.getUint8(at + 2);
    if (os < 1 || os > 4) fail('broken', 'This font’s CFF outlines are damaged.');
    const offAt = at + 3, dataAt = offAt + (count + 1) * os - 1;
    const off = (i) => { let v = 0; for (let k = 0; k < os; k++) v = v * 256 + dv.getUint8(offAt + i * os + k); return v; };
    const end = dataAt + off(count);
    if (end > u8.byteLength) fail('broken', 'This font’s CFF outlines are cut short.');
    return { count, end, get: (i) => (i < 0 || i >= count ? null : u8.subarray(dataAt + off(i), dataAt + off(i + 1))) };
  }
  function dict(bytes) {
    const d = {}, dd = view(bytes);
    let ops = [], i = 0;
    while (i < bytes.length) {
      const b = bytes[i];
      if (b <= 21) {
        let k = b; i++;
        if (b === 12) k = 1200 + bytes[i++];
        d[k] = ops; ops = [];
      } else if (b === 28) { ops.push(dd.getInt16(i + 1)); i += 3; }
      else if (b === 29) { ops.push(dd.getInt32(i + 1)); i += 5; }
      else if (b === 30) { // real number: skip nibbles (the values Ŋlɔ needs are integers)
        i++; let s = '';
        for (;;) { const v = bytes[i++]; const hi = v >> 4, lo = v & 15; if (hi === 15 || lo === 15 || i >= bytes.length) break; s += 'x'; }
        ops.push(0);
      }
      else if (b >= 32 && b <= 246) { ops.push(b - 139); i++; }
      else if (b <= 250) { ops.push((b - 247) * 256 + bytes[i + 1] + 108); i += 2; }
      else if (b <= 254) { ops.push(-(b - 251) * 256 - bytes[i + 1] - 108); i += 2; }
      else i++;
    }
    return d;
  }
  if (u8[0] !== 1) fail('format', 'This .otf uses CFF2 outlines (a variable .otf), which Ŋlɔ can’t read yet. Use a static .otf or a .ttf.');
  const hdr = u8[2];
  const names = index(hdr), top = index(names.end), strings = index(top.end), gsubrs = index(strings.end);
  const td = dict(top.get(0) || new Uint8Array());
  const csAt = td[17]?.[0];
  if (!csAt) fail('broken', 'This font’s CFF outlines are missing.');
  const cs = index(csAt);
  if (cs.count < numGlyphs) fail('broken', 'This font’s CFF outlines don’t match its glyph count.');
  const privOf = (pd) => {
    if (!pd || pd.length < 2) return { subrs: null };
    const [size, off] = pd;
    if (off + size > u8.byteLength) fail('broken', 'This font’s CFF settings are damaged.');
    const p = dict(u8.subarray(off, off + size));
    return { subrs: p[19] ? index(off + p[19][0]) : null };
  };
  let fdFor = () => 0;
  let privs = [privOf(td[18])];
  if (td[1230]) { // CID-keyed: each glyph picks one of several private dicts
    const fda = index(td[1236][0]);
    privs = [];
    for (let i = 0; i < fda.count; i++) privs.push(privOf(dict(fda.get(i))[18]));
    const at = td[1237][0], fmt = dv.getUint8(at);
    if (fmt === 0) fdFor = (g) => dv.getUint8(at + 1 + g);
    else if (fmt === 3) {
      const n = dv.getUint16(at + 1);
      fdFor = (g) => {
        let lo = 0, hi = n - 1;
        while (lo <= hi) {
          const m = (lo + hi) >> 1, first = dv.getUint16(at + 3 + m * 3), next = dv.getUint16(at + 3 + (m + 1) * 3);
          if (g < first) hi = m - 1; else if (g >= next) lo = m + 1; else return dv.getUint8(at + 5 + m * 3);
        }
        return 0;
      };
    } else fail('format', 'This font’s CFF layout is one Ŋlɔ can’t read.');
  }
  const bias = (n) => (n < 1240 ? 107 : n < 33900 ? 1131 : 32768);

  return (g) => {
    if (g < 0 || g >= numGlyphs) return [];
    const local = privs[fdFor(g)]?.subrs;
    const contours = [];
    let cur = null, x = 0, y = 0, nStems = 0, haveWidth = false, ops = 0;
    const stack = [];
    const move = (dx, dy) => { if (cur) contours.push(cur); x += dx; y += dy; cur = [['M', x, y]]; };
    const line = (dx, dy) => { x += dx; y += dy; cur?.push(['L', x, y]); };
    const curve = (a, b, c, d, e, f) => {
      const x1 = x + a, y1 = y + b, x2 = x1 + c, y2 = y1 + d; x = x2 + e; y = y2 + f;
      cur?.push(['C', x1, y1, x2, y2, x, y]);
    };
    const stems = () => { if (stack.length % 2 && !haveWidth) stack.shift(); haveWidth = true; nStems += stack.length >> 1; stack.length = 0; };
    function run(code, depth) {
      if (depth > 10) fail('broken', 'This font’s outlines call themselves too deeply.');
      const cd = view(code);
      let i = 0;
      while (i < code.length) {
        if (++ops > MAX_OPS) fail('broken', 'A glyph in this font takes too long to draw.');
        const b = code[i];
        if (b >= 32 || b === 28) {
          if (b === 28) { stack.push(cd.getInt16(i + 1)); i += 3; }
          else if (b <= 246) { stack.push(b - 139); i++; }
          else if (b <= 250) { stack.push((b - 247) * 256 + code[i + 1] + 108); i += 2; }
          else if (b <= 254) { stack.push(-(b - 251) * 256 - code[i + 1] - 108); i += 2; }
          else { stack.push(cd.getInt32(i + 1) / 65536); i += 5; }
          if (stack.length > 96) fail('broken', 'A glyph in this font is malformed.');
          continue;
        }
        i++;
        switch (b) {
          case 1: case 3: case 18: case 23: stems(); break;
          case 19: case 20: stems(); i += (nStems + 7) >> 3; break;
          case 21: if (stack.length > 2 && !haveWidth) stack.shift(); haveWidth = true; move(stack[0], stack[1]); stack.length = 0; break;
          case 22: if (stack.length > 1 && !haveWidth) stack.shift(); haveWidth = true; move(stack[0], 0); stack.length = 0; break;
          case 4: if (stack.length > 1 && !haveWidth) stack.shift(); haveWidth = true; move(0, stack[0]); stack.length = 0; break;
          case 5: for (let k = 0; k + 1 < stack.length; k += 2) line(stack[k], stack[k + 1]); stack.length = 0; break;
          case 6: case 7: { let h = b === 6; for (const v of stack) { h ? line(v, 0) : line(0, v); h = !h; } stack.length = 0; break; }
          case 8: for (let k = 0; k + 5 < stack.length; k += 6) curve(...stack.slice(k, k + 6)); stack.length = 0; break;
          case 24: { let k = 0; for (; k + 7 < stack.length; k += 6) curve(...stack.slice(k, k + 6)); line(stack[k], stack[k + 1]); stack.length = 0; break; }
          case 25: { let k = 0; for (; k + 7 < stack.length; k += 2) line(stack[k], stack[k + 1]); curve(...stack.slice(k, k + 6)); stack.length = 0; break; }
          case 26: { let k = 0, dx1 = 0; if (stack.length % 2) { dx1 = stack[0]; k = 1; } for (; k + 3 < stack.length; k += 4) { curve(dx1, stack[k], stack[k + 1], stack[k + 2], 0, stack[k + 3]); dx1 = 0; } stack.length = 0; break; }
          case 27: { let k = 0, dy1 = 0; if (stack.length % 2) { dy1 = stack[0]; k = 1; } for (; k + 3 < stack.length; k += 4) { curve(stack[k], dy1, stack[k + 1], stack[k + 2], stack[k + 3], 0); dy1 = 0; } stack.length = 0; break; }
          case 30: case 31: {
            let h = b === 31, k = 0;
            while (k + 3 < stack.length) {
              const last = stack.length - k === 5 ? stack[k + 4] : 0;
              if (h) curve(stack[k], 0, stack[k + 1], stack[k + 2], last, stack[k + 3]);
              else curve(0, stack[k], stack[k + 1], stack[k + 2], stack[k + 3], last);
              k += 4; h = !h;
            }
            stack.length = 0; break;
          }
          case 10: case 29: {
            const set = b === 10 ? local : gsubrs, n = stack.pop();
            const sub = set?.get(n + bias(set.count));
            if (!sub) fail('broken', 'A glyph in this font calls a missing part.');
            run(sub, depth + 1); break;
          }
          case 11: return;
          case 14: if (stack.length % 2 && !haveWidth) stack.shift(); stack.length = 0; if (cur) contours.push(cur); cur = null; return 'end';
          case 12: {
            const e = code[i++], s = stack;
            if (e === 35) { curve(s[0], s[1], s[2], s[3], s[4], s[5]); curve(s[6], s[7], s[8], s[9], s[10], s[11]); }
            else if (e === 34) { const y0 = y; curve(s[0], 0, s[1], s[2], s[3], 0); curve(s[4], 0, s[5], y0 - y, s[6], 0); }
            else if (e === 36) { const y0 = y; curve(s[0], s[1], s[2], s[3], s[4], 0); curve(s[5], 0, s[6], s[7], s[8], y0 - y); }
            else if (e === 37) {
              const x0 = x, y0 = y; let dx = 0, dy = 0;
              for (let k = 0; k < 10; k += 2) { dx += s[k]; dy += s[k + 1]; }
              curve(s[0], s[1], s[2], s[3], s[4], s[5]);
              const ex = Math.abs(dx) > Math.abs(dy);
              curve(s[6], s[7], s[8], s[9], ex ? s[10] : x0 - x, ex ? y0 - y : s[10]);
            }
            stack.length = 0; break;
          }
          default: stack.length = 0;
        }
      }
    }
    const code = cs.get(g);
    if (code) run(code, 0);
    if (cur) contours.push(cur);
    return contours.filter((c) => c.length > 1);
  };
}

/* ---------- the font ---------- */
export async function openFont(buf) {
  const { map: raw, flavor } = await tables(buf);
  const tbl = new Map();
  for (const [tag, v] of raw) tbl.set(tag, v instanceof Uint8Array ? v : null);
  // unpack only what's needed
  const need = ['head', 'hhea', 'maxp', 'hmtx', 'cmap', 'name', 'OS/2', 'post', 'loca', 'glyf', 'CFF ', 'CFF2', 'fvar'];
  for (const t of need) { const v = raw.get(t); if (v && !(v instanceof Uint8Array)) tbl.set(t, await inflate(v.z, v.size)); }
  for (const t of ['head', 'hhea', 'maxp', 'hmtx', 'cmap']) if (!tbl.get(t)) fail('broken', `This font is missing a part every font needs (${t.trim()}).`);
  const head = view(tbl.get('head')), hhea = view(tbl.get('hhea')), maxp = view(tbl.get('maxp')), hmtx = view(tbl.get('hmtx'));
  if (head.getUint32(12) !== 0x5f0f3cf5) fail('broken', 'This font’s header is damaged.');
  const upm = head.getUint16(18);
  if (upm < 16 || upm > 16384) fail('broken', 'This font’s size settings don’t make sense.');
  const numGlyphs = maxp.getUint16(4), nhm = hhea.getUint16(34);
  if (!numGlyphs || !nhm || nhm > numGlyphs || nhm * 4 > hmtx.byteLength) fail('broken', 'This font’s spacing table is damaged.');
  const names = readNames(tbl.get('name'));
  let os2 = null;
  if (tbl.get('OS/2')?.byteLength >= 78) {
    const o = view(tbl.get('OS/2')), ver = o.getUint16(0);
    os2 = { version: ver, weightClass: o.getUint16(4), widthClass: o.getUint16(6), fsType: o.getUint16(8), vendor: tagAt(o, 58) };
    if (ver >= 2 && o.byteLength >= 90) { os2.xHeight = o.getInt16(86); os2.capHeight = o.getInt16(88); }
  }
  const post = tbl.get('post')?.byteLength >= 8 ? view(tbl.get('post')) : null;
  const italicAngle = post ? post.getInt32(4) / 65536 : 0;
  const cmap = readCmap(tbl.get('cmap'));
  let format, outline;
  if (tbl.get('glyf')) { format = 'ttf'; outline = glyfReader(tbl, numGlyphs); }
  else if (tbl.get('CFF ')) { format = 'cff'; outline = cffReader(tbl.get('CFF '), numGlyphs); }
  else if (tbl.get('CFF2')) fail('cff2', 'This .otf uses CFF2 outlines (a variable .otf), which Ŋlɔ can’t read yet. Use a static .otf or a .ttf.');
  else fail('format', 'This font has no outlines Ŋlɔ can read (it may be a bitmap or colour-only font).');
  let variable = null;
  if (tbl.get('fvar')) {
    const f = view(tbl.get('fvar')), axOff = f.getUint16(4), n = f.getUint16(8);
    variable = { axes: [] };
    for (let i = 0; i < Math.min(n, 32); i++) {
      const r = axOff + i * 20;
      variable.axes.push({ tag: tagAt(f, r), min: f.getInt32(r + 4) / 65536, def: f.getInt32(r + 8) / 65536, max: f.getInt32(r + 12) / 65536 });
    }
  }
  return {
    upm, numGlyphs, names, os2, italicAngle, format, variable,
    flavor: flavor === 0x4f54544f ? 'otf' : 'ttf',
    ascender: hhea.getInt16(4), descender: hhea.getInt16(6),
    glyphFor: (ch) => cmap.lookup(ch.codePointAt(0)),
    countIn: cmap.countIn,
    chars: cmap.total,
    advance: (g) => hmtx.getUint16(Math.min(g, nhm - 1) * 4),
    outline: (g) => outline(g),
  };
}

/* ---------- flattening: contours of path commands → polylines, within tol font units, scaled by s ---------- */
export function flatten(contours, tol = 0.3, s = 1) {
  const out = [];
  let c = null, x = 0, y = 0, total = 0;
  const grow = (n) => { total += n; if (total > MAX_GLYPH_POINTS) fail('complex', COMPLEX); };
  for (const k of contours.flat()) {
    if (k[0] === 'M') { grow(1); if (c && c.length > 2) out.push(c); x = k[1]; y = k[2]; c = [[x * s, y * s]]; continue; }
    if (k[0] === 'L') { grow(1); x = k[1]; y = k[2]; c.push([x * s, y * s]); continue; }
    if (k[0] === 'Q') {
      const [, ax, ay, bx, by] = k;
      const M = Math.hypot(x - 2 * ax + bx, y - 2 * ay + by) * s;
      const n = Math.min(64, Math.max(1, Math.ceil(Math.sqrt((0.25 * M) / tol))));
      grow(n);
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        c.push([(u * u * x + 2 * u * t * ax + t * t * bx) * s, (u * u * y + 2 * u * t * ay + t * t * by) * s]);
      }
      x = bx; y = by; continue;
    }
    const [, ax, ay, bx, by, ex, ey] = k;
    const M = Math.max(Math.hypot(x - 2 * ax + bx, y - 2 * ay + by), Math.hypot(ax - 2 * bx + ex, ay - 2 * by + ey)) * s;
    const n = Math.min(64, Math.max(1, Math.ceil(Math.sqrt((0.75 * M) / tol))));
    grow(n);
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      c.push([
        (u * u * u * x + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex) * s,
        (u * u * u * y + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey) * s,
      ]);
    }
    x = ex; y = ey;
  }
  if (c && c.length > 2) out.push(c);
  // drop the closing point when it repeats the first
  return out.map((p) => {
    const f = p[0], l = p[p.length - 1];
    return Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6 ? p.slice(0, -1) : p;
  }).filter((p) => p.length > 2);
}
