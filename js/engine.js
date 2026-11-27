/* Ŋlɔ engine: every letter is a skeleton (the centre lines of its strokes), and the dials turn skeletons into
   outlines. Pure functions, no DOM, so the same code runs in the page and in Node (for tests and font checks).

   Units: 1000 per em. Baseline 0, cap height 700, ascender 740, descender -200, x-height from the dial.

   A stroke is a list of segments (lines, cubic curves, superellipse arcs) sampled into a polyline, then offset to
   both sides by half its width. The width depends on the stroke's direction (contrast): vertical strokes are the
   full weight, horizontal strokes are thinner. Corners are mitred, very sharp outer corners are bevelled, and
   open ends are cut square to the stroke, horizontally or vertically (or rounded when "soft" is on). Strokes
   overlap freely: outer contours run clockwise and counters anticlockwise, so the non-zero fill rule unions them,
   and the font marks its glyphs as overlapping. */
import { GLYPHS, MARKS } from './glyphs.js';

export const UPM = 1000;
export const LINE = { asc: 950, desc: 250, typoAsc: 800, typoDesc: -200, typoGap: 200 };

export const DIALS = {
  weight:   { min: 40,  max: 150, step: 1,    value: 90,   label: 'Weight' },
  width:    { min: 0.75, max: 1.3, step: 0.01, value: 1,    label: 'Width' },
  round:    { min: 0,   max: 1,   step: 0.01, value: 1,    label: 'Roundness' },
  contrast: { min: 0,   max: 0.7, step: 0.01, value: 0.15, label: 'Contrast' },
  slant:    { min: 0,   max: 14,  step: 0.5,  value: 0,    label: 'Slant' },
  xh:       { min: 440, max: 580, step: 1,    value: 520,  label: 'x-height' },
  wobble:   { min: 0,   max: 1,   step: 0.01, value: 0,    label: 'Wobble' },
};
export const DEFAULTS = { ...Object.fromEntries(Object.entries(DIALS).map(([k, d]) => [k, d.value])), soft: false, seed: 1 };

export function metrics(p) {
  const W = p.weight;
  return {
    C: 700, A: 740, D: -200, X: p.xh,
    u: 600 * p.width,            // the width unit every glyph is drawn in
    W, s: W / 2,                 // full stem, half stem (vertical strokes)
    t: (W * (1 - p.contrast)) / 2, // half the thin (horizontal) stroke
    c: p.contrast,
    o: 10,                       // overshoot of round shapes past the lines
    n: 2 + (1 - p.round) * 4,    // superellipse exponent: 2 is a circle, 6 is nearly square
  };
}

/* ---------- skeleton segments ---------- */
export const L = (a, b) => ({ k: 'L', a, b });
export const B = (p0, p1, p2, p3) => ({ k: 'B', p: [p0, p1, p2, p3] });
// superellipse arc around (cx, cy) from angle t0 to t1 in degrees (anticlockwise if t1 > t0)
export const E = (cx, cy, rx, ry, t0, t1) => ({ k: 'E', cx, cy, rx, ry, t0, t1 });
// one stroke: its segments run end to end; cap = how each open end is cut: 'n' square to the stroke, 'h', 'v'
export const S = (segs, cap = ['n', 'n']) => ({ segs, cap, closed: false });
export const O = (segs) => ({ segs, closed: true });
// a filled dot (i, j, punctuation), sized from the stem: k = 1 makes it as wide as a stem, a touch more is usual
export const DOT = (x, y, k = 1.12) => ({ dot: [x, y], k });

const STEP = 9;
const spow = (v, e) => Math.sign(v) * Math.abs(v) ** e;

function sampleSeg(sg, n) {
  const out = [];
  if (sg.k === 'L') {
    const k = Math.max(1, Math.ceil(Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]) / STEP));
    for (let i = 0; i <= k; i++) out.push([sg.a[0] + ((sg.b[0] - sg.a[0]) * i) / k, sg.a[1] + ((sg.b[1] - sg.a[1]) * i) / k]);
  } else if (sg.k === 'B') {
    const [p0, p1, p2, p3] = sg.p, k = 48;
    for (let i = 0; i <= k; i++) {
      const t = i / k, u = 1 - t;
      out.push([0, 1].map((j) => u * u * u * p0[j] + 3 * u * u * t * p1[j] + 3 * u * t * t * p2[j] + t * t * t * p3[j]));
    }
  } else {
    const span = sg.t1 - sg.t0, k = Math.max(6, Math.ceil(Math.abs(span) / 1.5)), e = 2 / n;
    for (let i = 0; i <= k; i++) {
      const a = ((sg.t0 + (span * i) / k) * Math.PI) / 180;
      out.push([sg.cx + sg.rx * spow(Math.cos(a), e), sg.cy + sg.ry * spow(Math.sin(a), e)]);
    }
  }
  return out;
}

function samplePath(st, n) {
  const pts = [];
  for (const sg of st.segs) {
    const sp = sampleSeg(sg, n);
    if (pts.length) {
      const l = pts[pts.length - 1];
      if (Math.hypot(sp[0][0] - l[0], sp[0][1] - l[1]) < 0.5) sp.shift();
    }
    pts.push(...sp);
  }
  // drop points closer than a unit to the previous one (superellipse ends bunch up)
  const clean = [pts[0]];
  for (const q of pts.slice(1)) { const l = clean[clean.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 1) clean.push(q); }
  if (st.closed && clean.length > 2) {
    const f = clean[0], l = clean[clean.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1.5) clean.pop();
  }
  return clean;
}

/* a smooth, seeded wobble: a few sines of x and y, so neighbouring letters wobble differently */
function wobble(pts, amt, seed, k) {
  if (!amt) return pts;
  const A = amt * 14, f = 0.011, ph = seed * 1.7 + k * 3.1;
  return pts.map(([x, y]) => [
    x + A * (Math.sin(y * f + ph) * 0.6 + Math.sin((x + y) * f * 2.3 + ph * 1.3) * 0.4),
    y + A * (Math.sin(x * f * 1.4 + ph * 0.7) * 0.6 + Math.sin((x - y) * f * 1.9 + ph * 2.1) * 0.4),
  ]);
}

/* ---------- offsetting a polyline into an outline ---------- */
const MITER = 2.2;

function expand(pts, st, m, soft) {
  const N = pts.length, closed = st.closed, nseg = closed ? N : N - 1;
  if (nseg < 1) return [];
  const d = [], nr = [], h = [];
  for (let j = 0; j < nseg; j++) {
    const a = pts[j], b = pts[(j + 1) % N], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    d.push([ux, uy]); nr.push([-uy, ux]); h.push(m.s * (1 - m.c * ux * ux));
  }
  const side = (sgn) => {
    const out = [];
    for (let i = 0; i < N; i++) {
      if (!closed && (i === 0 || i === N - 1)) {
        const j = i === 0 ? 0 : nseg - 1;
        out.push(cut([pts[i][0] + sgn * nr[j][0] * h[j], pts[i][1] + sgn * nr[j][1] * h[j]], d[j], pts[i], i === 0 ? st.cap[0] : st.cap[1], soft, h[j]));
        continue;
      }
      const jp = (i - 1 + nseg) % nseg, jn = i % nseg;
      const P1 = [pts[i][0] + sgn * nr[jp][0] * h[jp], pts[i][1] + sgn * nr[jp][1] * h[jp]];
      const P2 = [pts[i][0] + sgn * nr[jn][0] * h[jn], pts[i][1] + sgn * nr[jn][1] * h[jn]];
      const cr = d[jp][0] * d[jn][1] - d[jp][1] * d[jn][0];
      const mid = [(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2];
      // a smooth bend (under ~8°): the two offset edges are nearly parallel and, with contrast, at slightly
      // different widths, so they meet far away; take the midpoint instead of that runaway intersection
      if (Math.abs(cr) < 0.14) { out.push(mid); continue; }
      const a = ((P2[0] - P1[0]) * d[jn][1] - (P2[1] - P1[1]) * d[jn][0]) / cr;
      const X = [P1[0] + a * d[jp][0], P1[1] + a * d[jp][1]];
      const inner = sgn * cr > 0;   // this side is on the inside of the turn
      const dist = Math.hypot(X[0] - pts[i][0], X[1] - pts[i][1]), hm = Math.max(h[jp], h[jn]);
      if (dist > MITER * hm && !inner) out.push(P1, P2);        // a sharp outer corner: bevel
      else if (dist > 4 * hm) out.push(mid);                    // a runaway inner point: never spike
      else out.push(X);
    }
    return out;
  };
  const left = unloop(side(1)), right = unloop(side(-1));
  if (closed) return [left, right];
  const contour = [...left];
  if (soft) contour.push(...capArc(pts[N - 1], nr[nseg - 1], d[nseg - 1], h[nseg - 1], false));
  contour.push(...right.reverse());
  if (soft) contour.push(...capArc(pts[0], nr[0], d[0], h[0], true));
  return [contour];
}

/* Offsetting a curve tighter than half the stroke makes the inner edge loop back on itself (a "swallowtail").
   The loop winds the other way and would cut a sliver out of the fill, so cut it out: where an edge crosses
   itself within a short stretch, keep the crossing point and drop the loop. */
function segX(a, b, c, d) {
  const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1], den = r0 * s1 - r1 * s0;
  if (Math.abs(den) < 1e-9) return null;
  const u = ((c[0] - a[0]) * s1 - (c[1] - a[1]) * s0) / den, v = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den;
  return u > 1e-6 && u < 1 - 1e-6 && v > 1e-6 && v < 1 - 1e-6 ? [a[0] + u * r0, a[1] + u * r1] : null;
}
function unloop(p, win = 70) {
  if (p.length < 4) return p;
  const out = [];
  let i = 0;
  while (i < p.length - 1) {
    out.push(p[i]);
    let cut = -1, X = null;
    const a = p[i], b = p[i + 1];
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    for (let j = Math.min(p.length - 2, i + win); j >= i + 2; j--) {
      const c = p[j], d = p[j + 1];
      if (Math.max(c[0], d[0]) < x0 || Math.min(c[0], d[0]) > x1 || Math.max(c[1], d[1]) < y0 || Math.min(c[1], d[1]) > y1) continue;
      const q = segX(a, b, c, d);
      if (q) { cut = j; X = q; break; }
    }
    if (cut >= 0) { out.push(X); i = cut + 1; } else i++;
  }
  out.push(p[p.length - 1]);
  return out;
}

/* where an open end's edge point lands for each kind of cut: 'n' square to the stroke, 'h' horizontal, 'v' vertical,
   'a' along whichever axis is closer to square to the stroke (for curve terminals). A cut that would run far along
   the stroke (a cut nearly parallel to it) falls back to square, so terminals never grow needles. */
function cut(P, dir, end, kind, soft, h) {
  if (soft || kind === 'n') return P;
  if (kind === 'a') {
    // snap to an axis only when the stroke is within ~14° of square to it; otherwise cut square to the stroke
    if (Math.abs(dir[1]) > 0.97) kind = 'h'; else if (Math.abs(dir[0]) > 0.97) kind = 'v'; else return P;
  }
  let Q = P;
  if (kind === 'h' && Math.abs(dir[1]) > 1e-3) { const a = (end[1] - P[1]) / dir[1]; Q = [P[0] + a * dir[0], end[1]]; }
  if (kind === 'v' && Math.abs(dir[0]) > 1e-3) { const a = (end[0] - P[0]) / dir[0]; Q = [end[0], P[1] + a * dir[1]]; }
  return Math.hypot(Q[0] - P[0], Q[1] - P[1]) > 1.2 * h ? P : Q;
}

// a round cap: half a circle from one edge to the other, round the end of the stroke
function capArc(c, n, d, h, start) {
  const out = [];
  for (let i = 1; i < 12; i++) {
    const f = (i / 12) * Math.PI, cs = Math.cos(f), sn = Math.sin(f);
    out.push(start
      ? [c[0] + h * (-n[0] * cs - d[0] * sn), c[1] + h * (-n[1] * cs - d[1] * sn)]
      : [c[0] + h * (n[0] * cs + d[0] * sn), c[1] + h * (n[1] * cs + d[1] * sn)]);
  }
  return out;
}

const area = (c) => { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

/* Douglas–Peucker on a closed contour, so straight runs keep two points and curves keep what they need */
function simplify(c, tol) {
  if (c.length < 8) return c;
  let i0 = 0, best = -1;
  for (let i = 1; i < c.length; i++) { const dd = (c[i][0] - c[0][0]) ** 2 + (c[i][1] - c[0][1]) ** 2; if (dd > best) { best = dd; i0 = i; } }
  const keep = new Uint8Array(c.length); keep[0] = keep[i0] = 1;
  const rec = (a, b) => {
    const A = c[a], Bp = c[b % c.length];
    let mx = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const P = c[i], dx = Bp[0] - A[0], dy = Bp[1] - A[1], L2 = dx * dx + dy * dy || 1;
      const tt = Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L2));
      const ds = Math.hypot(P[0] - (A[0] + tt * dx), P[1] - (A[1] + tt * dy));
      if (ds > mx) { mx = ds; mi = i; }
    }
    if (mx > tol) { keep[mi] = 1; rec(a, mi); rec(mi, b); }
  };
  rec(0, i0); rec(i0, c.length);
  return c.filter((_, i) => keep[i]);
}

/* ---------- one glyph ---------- */
const inkX = (cs) => { let a = Infinity, b = -Infinity; for (const c of cs) for (const [x] of c) { a = Math.min(a, x); b = Math.max(b, x); } return [a, b]; };
const isUpper = (ch) => ch !== ch.toLowerCase();

export function buildGlyph(ch, p) {
  const def = GLYPHS[ch];
  if (!def) return null;
  const m = metrics(p);
  let g = def(m);
  if (g.space) return { contours: [], advance: Math.round(g.space * m.u), xMin: 0, xMax: 0, yMin: 0, yMax: 0 };
  const seed = p.seed + ch.codePointAt(0);
  let contours;
  if (g.compose) {
    // an accented letter: the base letter, with the mark centred over its ink
    const [base, mark] = g.compose;
    g = GLYPHS[base](m);
    contours = strokesToContours(g.strokes, m, p, seed);
    const [a, b] = inkX(contours);
    const mc = strokesToContours(MARKS[mark](m, isUpper(base) ? m.C : m.X, isUpper(base)), m, p, seed + 7);
    contours.push(...mc.map((c) => c.map(([x, y]) => [x + (a + b) / 2, y])));
  } else if (g.mark) {
    // a combining mark: no width of its own, drawn over the middle of a typical lowercase letter before it
    const sbw = 22 + m.s * 0.75;
    contours = strokesToContours(MARKS[g.mark](m, m.X, false), m, p, seed)
      .map((c) => c.map(([x, y]) => [Math.round(x - 0.28 * m.u - sbw * 0.9), Math.round(y)]));
    const k0 = Math.tan((p.slant * Math.PI) / 180);
    contours = contours.map((c) => simplify(c.map(([x, y]) => [Math.round(x + y * k0), y]), 0.6)).filter((c) => c.length >= 3);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of contours) for (const [x, y] of c) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { contours, advance: 0, xMin: x0, xMax: x1, yMin: y0, yMax: y1 };
  } else {
    contours = strokesToContours(g.strokes, m, p, seed);
  }
  return place(contours, g, m, p);
}

function strokesToContours(strokes, m, p, seed) {
  const contours = [];
  strokes.forEach((st, k) => {
    if (st.dot) {
      // a superellipse of the stem's width (it follows Roundness), wound clockwise like any outer contour
      const r = m.s * st.k, ry = r, e = 2 / m.n, c = [];
      for (let i = 0; i < 64; i++) {
        const a = (-i / 64) * Math.PI * 2;
        c.push([st.dot[0] + r * spow(Math.cos(a), e), st.dot[1] + ry * spow(Math.sin(a), e)]);
      }
      contours.push(c);
      return;
    }
    const pts = wobble(samplePath(st, m.n), p.wobble, seed, k);
    const cs = expand(pts, st, m, p.soft);
    if (st.closed) {
      const [a, b] = cs, outer = Math.abs(area(a)) >= Math.abs(area(b)) ? a : b, inner = outer === a ? b : a;
      if (area(outer) > 0) outer.reverse();
      if (area(inner) < 0) inner.reverse();
      contours.push(outer, inner);
    } else {
      for (const c of cs) { if (area(c) > 0) c.reverse(); contours.push(c); }
    }
  });
  return contours;
}

/* slant, side bearings, rounding and clean-up: outlines in skeleton space → a placed glyph */
function place(contours, g, m, p) {
  // space the upright letter, then slant it about the middle of the x-height, so italics keep upright spacing
  // and lean evenly over their advance instead of drifting right
  let xMin = Infinity, xMax = -Infinity;
  for (const c of contours) for (const [x] of c) { xMin = Math.min(xMin, x); xMax = Math.max(xMax, x); }
  const sb = 22 + m.s * 0.75, [fl, fr] = g.sb || [1, 1];
  // a glyph can name its spacing edge (j, ƒ: the stem, so the hook tucks under the letter before)
  const dx = sb * fl - (g.left ?? xMin);
  const advance = Math.round(xMax + dx + sb * fr);
  const k = Math.tan((p.slant * Math.PI) / 180), y0 = m.X / 2;
  contours = contours
    .map((c) => simplify(c.map(([x, y]) => [Math.round(x + dx + (y - y0) * k), Math.round(y)]), 0.6))
    .map((c) => c.filter((q, i) => { const r = c[(i + 1) % c.length]; return q[0] !== r[0] || q[1] !== r[1]; }))
    .filter((c) => c.length >= 3);
  let yMin = Infinity, yMax = -Infinity; xMin = Infinity; xMax = -Infinity;
  for (const c of contours) for (const [x, y] of c) { xMin = Math.min(xMin, x); xMax = Math.max(xMax, x); yMin = Math.min(yMin, y); yMax = Math.max(yMax, y); }
  return { contours, advance, xMin, xMax, yMin, yMax };
}

export function buildFont(p, chars = Object.keys(GLYPHS)) {
  const glyphs = [];
  for (const ch of chars) { const g = buildGlyph(ch, p); if (g) glyphs.push({ ch, ...g }); }
  return glyphs;
}
