/* "Match the feel": measure a font's general character from a few reference letters (n o H l e c s x I O), then
   find the Ŋlɔ dials that give Ŋlɔ's own letters the same character. Nothing of the font's outlines is kept:
   only a handful of numbers come out (stem weight, width, roundness, contrast, slant, x-height, ends).

   Every measurement is taken the same way on the uploaded font and on Ŋlɔ's own glyphs, so the dials are
   calibrated against the engine itself rather than guessed: widths and roundness are fitted by searching the
   dial that makes Ŋlɔ's n, o and H measure like the font's. Units: the font is scaled so its capitals are 700
   tall, like Ŋlɔ's. */
import { DEFAULTS, DIALS, buildGlyph } from './engine.js';

/* where a horizontal line at y crosses the filled shape (non-zero rule): [[x0, x1], …] left to right */
export function spansH(contours, y) {
  const xs = [];
  for (const c of contours) {
    for (let i = 0; i < c.length; i++) {
      const p = c[i], q = c[(i + 1) % c.length];
      if ((p[1] <= y) === (q[1] <= y)) continue;
      xs.push([p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]), q[1] > p[1] ? 1 : -1]);
    }
  }
  return runs(xs);
}
export function spansV(contours, x) {
  const ys = [];
  for (const c of contours) {
    for (let i = 0; i < c.length; i++) {
      const p = c[i], q = c[(i + 1) % c.length];
      if ((p[0] <= x) === (q[0] <= x)) continue;
      ys.push([p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1]), q[0] > p[0] ? 1 : -1]);
    }
  }
  return runs(ys);
}
function runs(cross) {
  cross.sort((a, b) => a[0] - b[0]);
  const out = [];
  let w = 0, start = 0;
  for (const [v, d] of cross) {
    const was = w; w += d;
    if (!was && w) start = v; else if (was && !w && v - start > 0.5) out.push([start, v]);
  }
  return out;
}
export const bbox = (cs) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cs) for (const [x, y] of c) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};
const area = (c) => { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const median = (v) => { const s = v.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const width = (s) => s[1] - s[0];

/* the raw traits of a glyph set: get(ch) → { contours, advance } in units where capitals are 700 tall */
export function traits(get, { capH = 700, xh, italicAngle = 0 } = {}) {
  const G = (ch) => { const g = get(ch); return g && g.contours.length ? g : null; };
  const t = {};
  const x = G('x'), H = G('H');
  t.xh = xh || (x ? bbox(x.contours).y1 : 0.72 * capH);
  // slant: the font's own italic angle, else the lean of a straight stem (l, I, H)
  let lean = -italicAngle;
  if (!lean) {
    const ls = [];
    for (const [ch, top] of [['l', t.xh], ['I', capH], ['H', capH * 0.3]]) {
      const g = G(ch); if (!g) continue;
      const a = spansH(g.contours, top * 0.2)[0], b = spansH(g.contours, top * 0.8)[0];
      if (a && b) ls.push((Math.atan2(((b[0] + b[1]) - (a[0] + a[1])) / 2, top * 0.6) * 180) / Math.PI);
    }
    lean = median(ls) || 0;
  }
  t.slant = Math.abs(lean) < 1.5 ? 0 : lean;
  const cos = Math.cos((t.slant * Math.PI) / 180);
  // stem: the first ink run across l, n, H, I at a height clear of joins and serifs
  const stems = [];
  for (const [ch, y] of [['l', t.xh * 0.5], ['n', t.xh * 0.4], ['H', capH * 0.25], ['I', capH * 0.5]]) {
    const g = G(ch); if (!g) continue;
    const s = spansH(g.contours, y)[0];
    if (s) stems.push(width(s) * cos);
  }
  t.stem = median(stems);
  // thin strokes: the top and bottom of o (cut vertically through its middle), and the bar of H
  const thins = [], o = G('o');
  if (o) {
    const b = bbox(o.contours), v = spansV(o.contours, (b.x0 + b.x1) / 2);   // the box's middle is the leaning o's middle too
    if (v.length >= 2) thins.push(width(v[0]), width(v[v.length - 1]));
    const h = spansH(o.contours, (b.y0 + b.y1) / 2);
    if (h.length >= 2) t.oSide = (width(h[0]) + width(h[h.length - 1])) / 2 * cos;
    // roundness: how much of its box the o fills (an ellipse fills 79%, a square 100%)
    const outer = o.contours.reduce((m, c) => (Math.abs(area(c)) > Math.abs(area(m)) ? c : m));
    const ob = bbox([outer]);
    t.fill = Math.abs(area(outer)) / (ob.w * ob.h);
    t.oW = b.w;
  }
  if (H) {
    const b = bbox(H.contours), v = spansV(H.contours, (b.x0 + b.x1) / 2);
    if (v.length === 1) thins.push(width(v[0]));
    const s = spansH(H.contours, capH * 0.25);
    if (s.length >= 2) t.hGap = s[1][0] - s[0][1];
  }
  // the thinnest of them: a leaning o's top is cut at a slant and reads thick, but a bar stays level
  t.thin = thins.length ? Math.min(...thins) : NaN;
  const n = G('n');
  if (n) {
    const s = spansH(n.contours, t.xh * 0.4);
    if (s.length >= 2) t.nGap = s[1][0] - s[0][1];
  }
  if (o) {
    const b = bbox(o.contours), s = spansH(o.contours, (b.y0 + b.y1) / 2);
    if (s.length >= 2) t.oGap = s[s.length - 1][0] - s[0][1];
  }
  // ends: is the top of l (or I) cut flat, or rounded? measured just under the top, as a share of the stem
  const ends = [];
  for (const ch of ['l', 'I']) {
    const g = G(ch); if (!g || !t.stem) continue;
    const b = bbox(g.contours), s = spansH(g.contours, b.y1 - t.stem * 0.12);
    if (s.length === 1) ends.push((width(s[0]) * cos) / t.stem);
  }
  t.ends = median(ends);
  // aperture: how open c is, as the gap between its terminals over the x-height (measured, not a dial)
  const c = G('c');
  if (c) {
    const b = bbox(c.contours), v = spansV(c.contours, b.x0 + b.w * 0.85);
    t.aperture = v.length >= 2 ? (v[v.length - 1][0] - v[0][1]) / t.xh : 0;
  }
  return t;
}

/* scale a reader font's glyph to capitals-700 units */
export function normaliser(capH) { return 700 / capH; }

const clamp = (v, k) => Math.min(DIALS[k].max, Math.max(DIALS[k].min, v));
const ngl = (p) => (ch) => buildGlyph(ch, p);

/* fit one dial: try values across its range, measure Ŋlɔ's glyphs with them, keep the closest, then refine */
function fit(key, lo, hi, base, score) {
  let best = lo, bestE = Infinity;
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const v = lo + ((hi - lo) * i) / steps, e = score({ ...base, [key]: v });
    if (e < bestE) { bestE = e; best = v; }
  }
  const step = (hi - lo) / steps;
  for (let i = -4; i <= 4; i++) {
    const v = Math.min(hi, Math.max(lo, best + (step * i) / 4)), e = score({ ...base, [key]: v });
    if (e < bestE) { bestE = e; best = v; }
  }
  return best;
}

/* traits (from traits() on the uploaded font, already in capitals-700 units) → Ŋlɔ dials */
export function toDials(t) {
  const p = { ...DEFAULTS, wobble: 0, seed: 1 };
  p.weight = clamp(Number.isFinite(t.stem) ? t.stem : 90, 'weight');
  p.contrast = clamp(Number.isFinite(t.thin) && t.stem ? 1 - t.thin / t.stem : 0.15, 'contrast');
  p.xh = clamp(t.xh || 520, 'xh');
  p.slant = clamp(t.slant > 0 ? t.slant : 0, 'slant');
  p.soft = Number.isFinite(t.ends) && t.ends < 0.8;
  // width: Ŋlɔ's n, o and H counters against the font's
  const gaps = [['n', 'nGap'], ['o', 'oGap'], ['H', 'hGap']].filter(([, k]) => Number.isFinite(t[k]) && t[k] > 0);
  if (gaps.length) {
    p.width = fit('width', DIALS.width.min, DIALS.width.max, p, (q) => {
      const m = traits(ngl(q), { xh: q.xh });
      return gaps.reduce((e, [, k]) => e + (Number.isFinite(m[k]) && m[k] > 0 ? Math.log(m[k] / t[k]) ** 2 : 1), 0);
    });
  }
  // roundness: how full Ŋlɔ's o is against the font's
  if (Number.isFinite(t.fill)) {
    p.round = fit('round', 0, 1, p, (q) => { const m = traits(ngl(q), { xh: q.xh }); return Math.abs((m.fill ?? 0.8) - t.fill); });
  }
  for (const k of ['weight', 'xh']) p[k] = Math.round(p[k]);
  for (const k of ['width', 'round', 'contrast']) p[k] = Math.round(p[k] * 100) / 100;
  p.slant = Math.round(p.slant * 2) / 2;
  return p;
}

/* what was matched, in plain words: "Heavier strokes, wide letters, round curves, no slant" */
export function describe(p) {
  const w = p.weight, words = [];
  words.push(w < 58 ? 'Light strokes' : w < 80 ? 'Fairly light strokes' : w <= 104 ? 'Regular strokes' : w <= 126 ? 'Heavier strokes' : 'Heavy strokes');
  words.push(p.width < 0.86 ? 'narrow letters' : p.width < 0.95 ? 'slightly narrow letters' : p.width <= 1.06 ? 'regular width' : p.width <= 1.16 ? 'wide letters' : 'very wide letters');
  words.push(p.round >= 0.72 ? 'round curves' : p.round >= 0.4 ? 'softly squared curves' : 'squarish curves');
  words.push(p.contrast < 0.12 ? 'even strokes' : p.contrast < 0.35 ? 'a little thick-and-thin' : 'strong thick-and-thin');
  words.push(p.xh >= 545 ? 'tall lowercase' : p.xh <= 480 ? 'short lowercase' : 'medium lowercase');
  words.push(p.soft ? 'round ends' : 'flat ends');
  words.push(p.slant ? `leans ${p.slant}°` : 'no slant');
  return words.join(', ');
}
