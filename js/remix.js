/* "Remix an open font": the font's real outlines, changed by a few sliders, for every character Ŋlɔ knows.
   Only used for fonts whose licence clearly allows changes (see licence.js).

   1. prepare(): take the font's glyph for each of Ŋlɔ's characters, flattened to fine polylines in 1000 units
      per em. Characters it lacks are filled in: accented letters from the font's own base letter plus a Ŋlɔ
      accent, ı from the font's own i without its dot, and the rest (Ghanaian letters, usually) drawn by Ŋlɔ's
      engine with the dials matched to the font, scaled to its capital height so they sit with it.
   2. transform(): x-height (the zone between the baseline and the x-height, lowercase only, ascenders kept),
      width (a horizontal scale, then a horizontal-only offset that brings vertical stems back to their weight),
      weight (an outline offset), corner roundness (opening then closing with round joins), slant (a shear about
      the middle of the x-height, spaced upright first). Offsets and unions are done by Clipper (vendored), so
      every glyph comes out as clean, non-overlapping contours with its counters intact.
   3. Spacing: side bearings scale with the width, the advance grows with the weight, and js/kern.js kerns. */
import { GLYPHS } from './glyphs.js';
import { buildGlyph, metrics } from './engine.js';
import { flatten, FontError, MAX_FONT_POINTS } from './sfnt.js';
import { bbox } from './feel.js';

export const CHARS = Object.keys(GLYPHS);
const isMark = (ch) => /[̀-ͯ]/.test(ch);
const isLower = (ch) => isMark(ch) || ch === 'ı' || (ch !== ch.toUpperCase() && ch === ch.toLowerCase());

export const SLIDERS = {
  weight:  { min: -1,   max: 1,    step: 0.01, value: 0, label: 'Weight' },
  width:   { min: 0.8,  max: 1.25, step: 0.01, value: 1, label: 'Width' },
  slant:   { min: 0,    max: 14,   step: 0.5,  value: 0, label: 'Slant' },
  xh:      { min: 0.86, max: 1.14, step: 0.01, value: 1, label: 'x-height' },
  corners: { min: 0,    max: 1,    step: 0.01, value: 0, label: 'Round corners' },
};
export const IDENTITY = Object.fromEntries(Object.entries(SLIDERS).map(([k, s]) => [k, s.value]));

/* ---------- 1. the source glyphs ---------- */
export function prepare(font, dials, info, onProgress = () => {}) {
  const s = 1000 / font.upm;
  // one flattening per glyph id (many characters can share a glyph), and a ceiling on points for the whole font
  const seen = new Map();
  let total = 0;
  const raw = (ch) => {
    const g = font.glyphFor(ch);
    if (!g) return null;
    if (!seen.has(g)) {
      const contours = flatten(font.outline(g), 0.25, s);
      total += contours.reduce((a, c) => a + c.length, 0);
      if (total > MAX_FONT_POINTS) throw new FontError('complex', 'This font is too complex for Ŋlɔ to remix. You can still match its feel.');
      seen.set(g, { contours, advance: font.advance(g) * s });
    }
    return seen.get(g);
  };
  const capH = info.capH, xh = info.xh, k = capH / 700;
  const chars = new Map(), drawn = [], accents = [];
  const fromNgl = (ch) => {
    const g = buildGlyph(ch, dials);
    return g && { contours: g.contours.map((c) => c.map(([x, y]) => [x * k, y * k])), advance: g.advance * k };
  };
  CHARS.forEach((ch, i) => {
    if (i % 16 === 0) onProgress(i / CHARS.length);
    const r = raw(ch);
    if (r && (r.contours.length || ch === ' ')) { chars.set(ch, { ...r, from: 'font' }); return; }
    if (ch === 'ı') {
      const i0 = raw('i');
      if (i0 && i0.contours.length >= 2) {
        const body = i0.contours.filter((c) => bbox([c]).y0 < xh * 0.9);
        if (body.length) { chars.set(ch, { contours: body, advance: i0.advance, from: 'font' }); return; }
      }
    }
    // an accented letter the font lacks: its own base letter, with a Ŋlɔ accent centred over it
    const def = GLYPHS[ch](metrics(dials));
    if (def.compose) {
      const [baseCh] = def.compose;
      const base = chars.get(baseCh === 'ı' ? 'ı' : baseCh) || (raw(baseCh)?.contours.length ? { ...raw(baseCh) } : null);
      if (base && base.contours.length) {
        const whole = fromNgl(ch), H = (baseCh === baseCh.toUpperCase() ? 700 : dials.xh) * k;
        const mark = whole.contours.filter((c) => bbox([c]).y0 > H * 0.8);
        const rest = whole.contours.filter((c) => bbox([c]).y0 <= H * 0.8);
        const nb = bbox(rest), sb = bbox(base.contours);
        const dx = (sb.x0 + sb.x1) / 2 - (nb.x0 + nb.x1) / 2;
        // sit the accent the same height above this font's letter as Ŋlɔ sits it above its own
        const dy = sb.y1 - nb.y1;
        chars.set(ch, { contours: [...base.contours, ...mark.map((c) => c.map(([x, y]) => [x + dx, y + dy]))], advance: base.advance, from: 'accent' });
        accents.push(ch);
        return;
      }
    }
    const g = fromNgl(ch);
    if (g) { chars.set(ch, { ...g, from: 'ngl' }); drawn.push(ch); }
  });
  onProgress(1);
  return { chars, drawn, accents, capH, xh, asc: info.asc, stem: info.stem, thin: info.thin, slant: info.slant || 0 };
}

/* ---------- Clipper helpers (integer coordinates, SCALE per unit) ---------- */
const SCALE = 4;
let C = null;
export function useClipper(lib) { C = lib; }
const toPaths = (cs, sy = 1) => cs.map((c) => c.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE * sy) })));
const fromPaths = (ps, sy = 1) => ps.map((p) => p.map((q) => [q.X / SCALE, q.Y / SCALE / sy]));
function union(paths, strict = false) {
  const c = new C.Clipper();
  if (strict) c.StrictlySimple = true;
  c.AddPaths(paths, C.PolyType.ptSubject, true);
  const out = new C.Paths();
  c.Execute(C.ClipType.ctUnion, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return out;
}
function offset(paths, d, round) {
  if (!d) return paths;
  const o = new C.ClipperOffset(2, 0.4 * SCALE);
  o.AddPaths(paths, round ? C.JoinType.jtRound : C.JoinType.jtMiter, C.EndType.etClosedPolygon);
  const out = new C.Paths();
  o.Execute(out, d * SCALE);
  return out;
}

/* Douglas–Peucker on a closed polyline: straight runs keep their ends, curves keep what they need */
function simplify(c, tol) {
  if (c.length < 6) return c;
  let i0 = 0, best = -1;
  for (let i = 1; i < c.length; i++) { const d = (c[i][0] - c[0][0]) ** 2 + (c[i][1] - c[0][1]) ** 2; if (d > best) { best = d; i0 = i; } }
  const keep = new Uint8Array(c.length); keep[0] = keep[i0] = 1;
  const stack = [[0, i0], [i0, c.length]];
  while (stack.length) {
    const [a, b] = stack.pop(), A = c[a], Bp = c[b % c.length];
    let mx = -1, mi = -1;
    const dx = Bp[0] - A[0], dy = Bp[1] - A[1], L2 = dx * dx + dy * dy || 1;
    for (let i = a + 1; i < b; i++) {
      const P = c[i], t = Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L2));
      const ds = Math.hypot(P[0] - (A[0] + t * dx), P[1] - (A[1] + t * dy));
      if (ds > mx) { mx = ds; mi = i; }
    }
    if (mx > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return c.filter((_, i) => keep[i]);
}
const signedArea = (c) => { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

/* the weight slider (-1…1) → how far each side of a stroke moves, in units */
export function weightDelta(src, v) {
  if (v >= 0) return (v * 0.6 * src.stem) / 2;
  return (v * Math.min(0.42 * src.stem, Math.max(0, src.thin - 18))) / 2;
}

/* ---------- 2. one glyph through the sliders ---------- */
// cache: an optional Map shared across one batch, so characters that share an outline are transformed once
export function transform(src, ch, set, cache) {
  const g = src.chars.get(ch);
  if (!g) return null;
  if (cache) {
    const key = `${isLower(ch)}${isMark(ch)}`;
    let per = cache.get(g.contours);
    if (!per) cache.set(g.contours, (per = new Map()));
    if (!per.has(key)) per.set(key, transformOne(src, ch, g, set));
    const r = per.get(key);
    return { ...r, from: g.from };
  }
  return transformOne(src, ch, g, set);
}
function transformOne(src, ch, g, set) {
  const sx = set.width, mark = isMark(ch) || g.advance === 0;
  if (!g.contours.length) return { contours: [], advance: Math.round(g.advance * sx), from: g.from };
  const xh2 = src.xh * set.xh, top = Math.max(src.asc, src.capH, src.xh + 1);
  const zone = isLower(ch) && set.xh !== 1;
  let cs = g.contours.map((c) => {
    let pts = c;
    if (zone) {
      if (bbox([c]).y0 >= src.xh * 0.9) pts = c.map(([x, y]) => [x, y + (xh2 - src.xh)]);   // dots and accents ride up
      else pts = c.map(([x, y]) => [x, y <= 0 ? y : y <= src.xh ? y * set.xh : y < top ? xh2 + ((y - src.xh) * (top - xh2)) / (top - src.xh) : y]);
    }
    return pts.map(([x, y]) => [x * sx, y]);
  });
  const ob = bbox(g.contours);
  let P = union(toPaths(cs));
  // stems scaled with the width: move only the vertical edges back (offset in a space stretched 8× in height)
  const cw = (-src.stem * (sx - 1)) / 2;
  if (Math.abs(cw) > 0.4) {
    const K = 8;
    P = union(toPaths(fromPaths(offset(union(toPaths(fromPaths(P), K)), cw, false), K)));
  }
  const d = weightDelta(src, set.weight);
  if (Math.abs(d) > 0.4) P = offset(P, d, false);
  if (set.corners > 0) {
    const thin = Math.max(8, src.thin + 2 * Math.min(0, d));
    // gentle enough that hairlines and accents (which an opening thinner than 2r would erase) survive
    const r = set.corners * Math.min(22, 0.24 * thin);
    if (r > 0.5) { P = offset(offset(P, -r, true), r, true); P = offset(offset(P, r, true), -r, true); }
  }
  cs = fromPaths(P).map((c) => simplify(c, 0.35));
  const nb = bbox(cs);
  let advance = 0, dx = 0;
  if (!mark && Number.isFinite(nb.x0)) {
    const L = ob.x0, R = g.advance - ob.x1;
    dx = L * sx - nb.x0;
    advance = Math.round(L * sx + nb.w + R * sx);
  } else if (mark) advance = 0;
  const k = Math.tan((set.slant * Math.PI) / 180), y0 = xh2 / 2;
  cs = cs.map((c) => c.map(([x, y]) => [Math.round(x + dx + (y - y0) * k), Math.round(y)]));
  // a last clean-up on the integer grid: no self-intersections, no touching points, outer contours clockwise
  let out = fromPaths(union(C.Clipper.CleanPolygons(toPaths(cs), 0.5 * SCALE), true));
  out = out.map((c) => c.map(([x, y]) => [Math.round(x), Math.round(y)])).filter((c) => c.length >= 3 && Math.abs(signedArea(c)) > 1);
  for (const c of out) c.reverse();   // Clipper winds outer contours anticlockwise; TrueType wants clockwise
  return { contours: out, advance, from: g.from };
}

/* the transformed font's metrics, for the font file */
export function remixMetrics(src, set) {
  const stem = src.stem + 2 * weightDelta(src, set.weight);
  const w = (stem * 700) / src.capH;
  const weightClass = Math.round(Math.min(900, Math.max(100, ((w - 40) / 110) * 800 + 100)) / 100) * 100;
  return { xHeight: Math.round(src.xh * set.xh), capHeight: Math.round(src.capH), slant: (src.slant || 0) + set.slant, weightClass };
}
