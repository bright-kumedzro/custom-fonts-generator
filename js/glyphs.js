/* The skeletons. Each glyph is a function of the metrics (m) that returns its strokes, drawn with x = 0 at the
   left stem's centre line; the engine finds the real side bearings from the outline afterwards.

   Conventions: strokes are centre lines, so a horizontal stroke meant to sit on a line is drawn half its (thin)
   thickness inside it: `top` = C - t, `bot` = t. Round shapes overshoot the lines by m.o. Ends that land on a
   line are cut horizontally ('h'); terminals of open curves snap to the nearest axis ('a'). sb scales each side bearing
   (round letters a little less, diagonals much less, since their feet already reach out). */
import { L, B, E, S, O, DOT } from './engine.js';

const stem = (x, y0, y1) => S([L([x, y0], [x, y1])], ['h', 'h']);

/* the shoulder of n, m, Ŋ, ŋ: from the left stem up over the top and down the right side to y1 */
function shoulder(m, x0, w, top, y1) {
  const r = w / 2, ry = Math.min(r, (top - y1) * 0.9), cy = top + m.o - m.t - ry;
  return [E(x0 + r, cy, r, ry, 180, 0), L([x0 + w, cy], [x0 + w, y1])];
}

/* the lowercase bowl (a b d g o p q): a full ring at x-height, centred at cx */
const br = (m) => 0.27 * m.u;
const bowl = (m, cx, r) => O([E(cx, m.X / 2, r, m.X / 2 + m.o - m.t, 0, 360)]);
/* the dot on i and j: clear of the stem at any weight, below the ascender */
const dotY = (m) => m.X + Math.max(m.s * 1.1 + 50, (m.A - m.X) * 0.55);

/* open e (Ɛ ɛ): two bowls bulging left that meet in the middle, open to the right */
function openE(m, H, w) {
  const cx = w / 2, mid = 0.54 * H;
  const ryU = (H + m.o - m.t - mid) / 2, ryL = (mid - (m.t - m.o)) / 2;
  return { strokes: [
    S([E(cx, mid + ryU, cx * 0.9, ryU, 48, 285)], ['a', 'n']),
    S([E(cx, mid - ryL, cx, ryL, 75, 312)], ['n', 'a']),
  ], sb: [0.75, 0.5] };
}

/* v with hook (Ʋ ʋ): a round-bottomed u whose right arm curls over to the left at the top */
function vHook(m, H, w) {
  const r = w / 2, cy = r + m.t - m.o, rt = 0.17 * m.u, yT = H + m.o - m.t - rt;
  return { strokes: [S([L([0, H], [0, cy]), E(r, cy, r, r, 180, 360), L([w, cy], [w, yT]), E(w - rt, yT, rt, rt, 0, 135)], ['h', 'a'])], sb: [1, 0.6] };
}

/* gamma (Ɣ ɣ): two arms meeting just above the line, over a small loop that hangs below it */
function gamma(m, H, w) {
  const yc = 0.04 * H, lr = 0.13 * m.u;
  return { strokes: [
    S([L([0, H], [w / 2, yc])], ['h', 'n']),
    S([L([w, H], [w / 2, yc])], ['h', 'n']),
    O([E(w / 2, yc - lr, lr * 0.85, lr, 0, 360)]),
  ], sb: [0.15, 0.15] };
}

export const GLYPHS = {
  ' ': () => ({ space: 0.42 }),

  A: (m) => {
    const w = 0.66 * m.u, ap = m.C - m.s * 0.35, yb = 0.3 * m.C, xl = (w / 2) * (yb / ap);
    return { strokes: [S([L([0, 0], [w / 2, ap]), L([w / 2, ap], [w, 0])], ['h', 'h']), S([L([xl, yb], [w - xl, yb])])], sb: [0.15, 0.15] };
  },
  B: (m) => {
    const top = m.C - m.t, bot = m.t, mid = 0.53 * m.C;
    const ryU = (top - mid) / 2, x1 = 0.5 * m.u - ryU, ryL = (mid - bot) / 2, x2 = 0.56 * m.u - ryL;
    return { strokes: [
      stem(0, 0, m.C),
      S([L([0, top], [x1, top]), E(x1, mid + ryU, ryU, ryU, 90, -90), L([x1, mid], [0, mid])]),
      S([L([0, mid], [x2, mid]), E(x2, bot + ryL, ryL, ryL, 90, -90), L([x2, bot], [0, bot])]),
    ], sb: [1, 0.75] };
  },
  C: (m) => {
    const rx = 0.32 * m.u;
    return { strokes: [S([E(rx, m.C / 2, rx, m.C / 2 + m.o - m.t, 42, 318)], ['a', 'a'])], sb: [0.8, 0.55] };
  },
  D: (m) => {
    const top = m.C - m.t, bot = m.t, ry = m.C / 2 - m.t, rx = Math.min(ry, 0.4 * m.u), x1 = 0.68 * m.u - rx;
    return { strokes: [stem(0, 0, m.C), S([L([0, top], [x1, top]), E(x1, m.C / 2, rx, ry, 90, -90), L([x1, bot], [0, bot])])], sb: [1, 0.8] };
  },
  E: (m) => {
    const w = 0.5 * m.u;
    return { strokes: [stem(0, 0, m.C), S([L([0, m.C - m.t], [w, m.C - m.t])]), S([L([0, m.C * 0.5], [w * 0.88, m.C * 0.5])]), S([L([0, m.t], [w, m.t])])], sb: [1, 0.5] };
  },
  F: (m) => {
    const w = 0.5 * m.u;
    return { strokes: [stem(0, 0, m.C), S([L([0, m.C - m.t], [w, m.C - m.t])]), S([L([0, m.C * 0.47], [w * 0.86, m.C * 0.47])])], sb: [1, 0.5] };
  },
  G: (m) => {
    const rx = 0.34 * m.u, cy = m.C / 2, yb = cy - m.t;
    return { strokes: [S([E(rx, cy, rx, m.C / 2 + m.o - m.t, 45, 360)], ['a', 'n']), S([L([rx * 2, yb], [rx * 1.2, yb])])], sb: [0.8, 0.9] };
  },
  H: (m) => {
    const w = 0.62 * m.u;
    return { strokes: [stem(0, 0, m.C), stem(w, 0, m.C), S([L([0, m.C * 0.5], [w, m.C * 0.5])])] };
  },
  I: (m) => ({ strokes: [stem(0, 0, m.C)] }),
  J: (m) => {
    const w = 0.46 * m.u, rx = w / 2, cy = rx + m.t - m.o;
    return { strokes: [S([L([w, m.C], [w, cy]), E(w - rx, cy, rx, rx, 0, -165)], ['h', 'a'])], sb: [0.45, 1] };
  },
  K: (m) => {
    const w = 0.6 * m.u, y0 = 0.36 * m.C, f = 0.42, P = [f * w, y0 + f * (m.C - y0)];
    return { strokes: [stem(0, 0, m.C), S([L([w, m.C], [0, y0])], ['h', 'n']), S([L(P, [w * 1.02, 0])], ['n', 'h'])], sb: [1, 0.2] };
  },
  L: (m) => ({ strokes: [stem(0, 0, m.C), S([L([0, m.t], [0.5 * m.u, m.t])])], sb: [1, 0.4] }),
  M: (m) => {
    const w = 0.8 * m.u, a = m.s * 0.3;
    return { strokes: [stem(0, 0, m.C), stem(w, 0, m.C), S([L([0, m.C], [w / 2, a]), L([w / 2, a], [w, m.C])], ['h', 'h'])] };
  },
  N: (m) => {
    const w = 0.64 * m.u;
    return { strokes: [stem(0, 0, m.C), stem(w, 0, m.C), S([L([0, m.C], [w, 0])], ['h', 'h'])] };
  },
  O: (m) => {
    const rx = 0.37 * m.u;
    return { strokes: [O([E(rx, m.C / 2, rx, m.C / 2 + m.o - m.t, 0, 360)])], sb: [0.8, 0.8] };
  },
  P: (m) => {
    const top = m.C - m.t, mid = 0.44 * m.C, ry = (top - mid) / 2, x1 = 0.56 * m.u - ry;
    return { strokes: [stem(0, 0, m.C), S([L([0, top], [x1, top]), E(x1, mid + ry, ry, ry, 90, -90), L([x1, mid], [0, mid])])], sb: [1, 0.7] };
  },
  Q: (m) => {
    const rx = 0.37 * m.u;
    return { strokes: [O([E(rx, m.C / 2, rx, m.C / 2 + m.o - m.t, 0, 360)]), S([L([rx + 0.08 * m.u, m.C * 0.24], [2 * rx + 0.08 * m.u, -0.05 * m.C])])], sb: [0.8, 0.6] };
  },
  R: (m) => {
    const top = m.C - m.t, mid = 0.46 * m.C, ry = (top - mid) / 2, x1 = 0.56 * m.u - ry;
    return { strokes: [
      stem(0, 0, m.C),
      S([L([0, top], [x1, top]), E(x1, mid + ry, ry, ry, 90, -90), L([x1, mid], [0, mid])]),
      S([L([x1 * 0.75, mid], [0.6 * m.u, 0])], ['n', 'h']),
    ], sb: [1, 0.3] };
  },
  S: (m) => {
    const w = 0.56 * m.u, cx = w / 2, mid = 0.53 * m.C;
    const ryU = (m.C + m.o - m.t - mid) / 2, cyU = mid + ryU, ryL = (mid - (m.t - m.o)) / 2, cyL = mid - ryL;
    return { strokes: [S([E(cx, cyU, cx * 0.92, ryU, 22, 270), E(cx, cyL, cx, ryL, 90, -158)], ['a', 'a'])], sb: [0.7, 0.7] };
  },
  T: (m) => {
    const w = 0.6 * m.u, top = m.C - m.t;
    return { strokes: [S([L([0, top], [w, top])]), S([L([w / 2, 0], [w / 2, top])], ['h', 'n'])], sb: [0.3, 0.3] };
  },
  U: (m) => {
    const rx = 0.32 * m.u, cy = rx + m.t - m.o;
    return { strokes: [S([L([0, m.C], [0, cy]), E(rx, cy, rx, rx, 180, 360), L([2 * rx, cy], [2 * rx, m.C])], ['h', 'h'])] };
  },
  V: (m) => {
    const w = 0.66 * m.u, a = m.s * 0.35;
    return { strokes: [S([L([0, m.C], [w / 2, a]), L([w / 2, a], [w, m.C])], ['h', 'h'])], sb: [0.15, 0.15] };
  },
  W: (m) => {
    const w = 0.98 * m.u, a = m.s * 0.35;
    return { strokes: [S([L([0, m.C], [0.25 * w, a]), L([0.25 * w, a], [0.5 * w, m.C - a]), L([0.5 * w, m.C - a], [0.75 * w, a]), L([0.75 * w, a], [w, m.C])], ['h', 'h'])], sb: [0.1, 0.1] };
  },
  X: (m) => {
    const w = 0.64 * m.u;
    return { strokes: [S([L([0, 0], [w, m.C])], ['h', 'h']), S([L([0, m.C], [w, 0])], ['h', 'h'])], sb: [0.15, 0.15] };
  },
  Y: (m) => {
    const w = 0.66 * m.u, j = 0.44 * m.C;
    return { strokes: [S([L([0, m.C], [w / 2, j])], ['h', 'n']), S([L([w, m.C], [w / 2, j]), L([w / 2, j], [w / 2, 0])], ['h', 'h'])], sb: [0.15, 0.15] };
  },
  Z: (m) => {
    const w = 0.6 * m.u, top = m.C - m.t, bot = m.t;
    return { strokes: [S([L([0, top], [w, top]), L([w, top], [0, bot]), L([0, bot], [w, bot])])], sb: [0.5, 0.5] };
  },

  // Ewe, Ga, Dagbani and more: the capital Eng in its African "large n" form, with a hook below the line
  'Ŋ': (m) => {
    const w = 0.64 * m.u, rh = Math.max(0.17 * m.u, m.s * 1.6), yh = -150 + m.t + rh;
    return { strokes: [stem(0, 0, m.C), S([...shoulder(m, 0, w, m.C, yh), E(w - rh, yh, rh, rh, 0, -150)], ['n', 'a'])] };
  },

  /* ---------- lowercase: geometric, one-storey a and g ---------- */
  a: (m) => { const r = br(m); return { strokes: [bowl(m, r, r), stem(2 * r, 0, m.X)], sb: [0.8, 1] }; },
  b: (m) => { const r = br(m); return { strokes: [stem(0, 0, m.A), bowl(m, r, r)], sb: [1, 0.8] }; },
  c: (m) => {
    const rx = 0.25 * m.u;
    return { strokes: [S([E(rx, m.X / 2, rx, m.X / 2 + m.o - m.t, 42, 318)], ['a', 'a'])], sb: [0.8, 0.5] };
  },
  d: (m) => { const r = br(m); return { strokes: [bowl(m, r, r), stem(2 * r, 0, m.A)], sb: [0.8, 1] }; },
  e: (m) => {
    const r = br(m), cy = m.X / 2;
    return { strokes: [S([L([0, cy], [2 * r, cy]), E(r, cy, r, m.X / 2 + m.o - m.t, 0, 318)], ['n', 'a'])], sb: [0.8, 0.6] };
  },
  f: (m) => {
    const r = 0.16 * m.u, cy = m.A + m.o - m.t - r;
    return { strokes: [S([L([0, 0], [0, cy]), E(r, cy, r, r, 180, 40)], ['h', 'a']), S([L([-0.14 * m.u, m.X - m.t], [0.26 * m.u, m.X - m.t])])], sb: [0.35, 0.15] };
  },
  g: (m) => {
    const r = br(m), rh = r * 0.95, yh = m.D * 0.95 + m.t - m.o + rh;
    return { strokes: [bowl(m, r, r), S([L([2 * r, m.X], [2 * r, yh]), E(2 * r - rh, yh, rh, rh, 0, -160)], ['h', 'a'])], sb: [0.8, 1] };
  },
  h: (m) => ({ strokes: [stem(0, 0, m.A), S(shoulder(m, 0, 0.52 * m.u, m.X, 0), ['n', 'h'])] }),
  i: (m) => ({ strokes: [stem(0, 0, m.X), DOT(0, dotY(m))] }),
  j: (m) => {
    const rh = 0.17 * m.u, yh = m.D * 0.95 + m.t - m.o + rh;
    return { strokes: [S([L([0, m.X], [0, yh]), E(-rh, yh, rh, rh, 0, -150)], ['h', 'a']), DOT(0, dotY(m))], left: -m.s };
  },
  k: (m) => {
    const w = 0.48 * m.u, y0 = 0.3 * m.X, f = 0.45, P = [f * w, y0 + f * (m.X - y0)];
    return { strokes: [stem(0, 0, m.A), S([L([w, m.X], [0, y0])], ['h', 'n']), S([L(P, [w * 1.03, 0])], ['n', 'h'])], sb: [1, 0.2] };
  },
  l: (m) => ({ strokes: [stem(0, 0, m.A)] }),
  m: (m) => {
    const w = 0.42 * m.u;
    return { strokes: [stem(0, 0, m.X), S(shoulder(m, 0, w, m.X, 0), ['n', 'h']), S(shoulder(m, w, w, m.X, 0), ['n', 'h'])] };
  },
  n: (m) => ({ strokes: [stem(0, 0, m.X), S(shoulder(m, 0, 0.52 * m.u, m.X, 0), ['n', 'h'])] }),
  o: (m) => { const r = 0.28 * m.u; return { strokes: [bowl(m, r, r)], sb: [0.8, 0.8] }; },
  p: (m) => { const r = br(m); return { strokes: [stem(0, m.D, m.X), bowl(m, r, r)], sb: [1, 0.8] }; },
  q: (m) => { const r = br(m); return { strokes: [bowl(m, r, r), stem(2 * r, m.D, m.X)], sb: [0.8, 1] }; },
  r: (m) => {
    const r = 0.22 * m.u, cy = m.X + m.o - m.t - r;
    return { strokes: [stem(0, 0, m.X), S([E(r, cy, r, r, 180, 55)], ['n', 'a'])], sb: [1, 0.1] };
  },
  s: (m) => {
    const w = 0.44 * m.u, cx = w / 2, mid = 0.53 * m.X;
    const ryU = (m.X + m.o - m.t - mid) / 2, cyU = mid + ryU, ryL = (mid - (m.t - m.o)) / 2, cyL = mid - ryL;
    return { strokes: [S([E(cx, cyU, cx * 0.92, ryU, 22, 270), E(cx, cyL, cx, ryL, 90, -158)], ['a', 'a'])], sb: [0.7, 0.7] };
  },
  t: (m) => ({ strokes: [stem(0, 0, m.X + 0.42 * (m.A - m.X)), S([L([-0.17 * m.u, m.X - m.t], [0.21 * m.u, m.X - m.t])])], sb: [0.35, 0.35] }),
  u: (m) => {
    const w = 0.52 * m.u, r = w / 2, cy = r + m.t - m.o;
    return { strokes: [S([L([0, m.X], [0, cy]), E(r, cy, r, r, 180, 360)], ['h', 'n']), stem(w, 0, m.X)] };
  },
  v: (m) => {
    const w = 0.5 * m.u, a = m.s * 0.35;
    return { strokes: [S([L([0, m.X], [w / 2, a]), L([w / 2, a], [w, m.X])], ['h', 'h'])], sb: [0.15, 0.15] };
  },
  w: (m) => {
    const w = 0.78 * m.u, a = m.s * 0.35;
    return { strokes: [S([L([0, m.X], [0.25 * w, a]), L([0.25 * w, a], [0.5 * w, m.X - a]), L([0.5 * w, m.X - a], [0.75 * w, a]), L([0.75 * w, a], [w, m.X])], ['h', 'h'])], sb: [0.1, 0.1] };
  },
  x: (m) => {
    const w = 0.5 * m.u;
    return { strokes: [S([L([0, 0], [w, m.X])], ['h', 'h']), S([L([0, m.X], [w, 0])], ['h', 'h'])], sb: [0.15, 0.15] };
  },
  y: (m) => {
    const w = 0.52 * m.u, yd = m.D * 0.95, xd = w / 2 - (w / 2) * (-yd / m.X);
    return { strokes: [S([L([0, m.X], [w / 2, 0])], ['h', 'n']), S([L([w, m.X], [xd, yd])], ['h', 'h'])], sb: [0.15, 0.15] };
  },
  z: (m) => {
    const w = 0.46 * m.u, top = m.X - m.t, bot = m.t;
    return { strokes: [S([L([0, top], [w, top]), L([w, top], [0, bot]), L([0, bot], [w, bot])])], sb: [0.5, 0.5] };
  },

  /* ---------- Ghanaian letters (Twi, Ga, Ewe, Dagbani, Dagaare and more) ---------- */
  'Ɔ': (m) => {
    const rx = 0.32 * m.u;
    return { strokes: [S([E(rx, m.C / 2, rx, m.C / 2 + m.o - m.t, 138, -138)], ['a', 'a'])], sb: [0.55, 0.8] };
  },
  'Ɛ': (m) => openE(m, m.C, 0.5 * m.u),
  'ɛ': (m) => openE(m, m.X, 0.42 * m.u),
  'Ɖ': (m) => {
    const g = GLYPHS.D(m);
    g.strokes.push(S([L([-0.13 * m.u, m.C * 0.5], [0.24 * m.u, m.C * 0.5])]));
    g.sb = [0.45, 0.8];
    return g;
  },
  'ɖ': (m) => {
    const r = br(m), rh = 0.12 * m.u, yh = -0.06 * m.X;
    return { strokes: [bowl(m, r, r), S([L([2 * r, m.A], [2 * r, yh]), E(2 * r + rh, yh, rh, rh, 180, 300)], ['h', 'a'])], sb: [0.8, 0.4] };
  },
  'Ʋ': (m) => vHook(m, m.C, 0.62 * m.u),
  'ʋ': (m) => vHook(m, m.X, 0.5 * m.u),
  'Ɣ': (m) => gamma(m, m.C, 0.66 * m.u),
  'ɣ': (m) => gamma(m, m.X, 0.52 * m.u),
  'Ƒ': (m) => {
    const rh = 0.15 * m.u, yh = -150 + m.t + rh, w = 0.5 * m.u;
    return { strokes: [S([L([0, m.C], [0, yh]), E(-rh, yh, rh, rh, 0, -150)], ['h', 'a']), S([L([0, m.C - m.t], [w, m.C - m.t])]), S([L([0, m.C * 0.47], [w * 0.86, m.C * 0.47])])], left: -m.s, sb: [1, 0.5] };
  },
  'ƒ': (m) => {
    const r = 0.16 * m.u, cy = m.A + m.o - m.t - r, yh = m.D * 0.9 + m.t + r;
    return { strokes: [S([E(2 * r, cy, r, r, 40, 180), L([r, cy], [r, yh]), E(0, yh, r, r, 0, -150)], ['a', 'a']), S([L([-0.1 * m.u, m.X - m.t], [0.36 * m.u, m.X - m.t])])], left: r - m.s - 0.1 * m.u, sb: [0.4, 0.2] };
  },
  'ŋ': (m) => {
    const w = 0.52 * m.u, rh = Math.max(0.15 * m.u, m.s * 1.5), yh = m.D * 0.85 + m.t + rh;
    return { strokes: [stem(0, 0, m.X), S([...shoulder(m, 0, w, m.X, yh), E(w - rh, yh, rh, rh, 0, -150)], ['n', 'a'])] };
  },
  // open o (Twi, Ewe, Ga): a c turned round
  'ɔ': (m) => {
    const rx = 0.27 * m.u;
    return { strokes: [S([E(rx, m.X / 2, rx, m.X / 2 + m.o - m.t, 138, -138)], ['a', 'a'])], sb: [0.55, 0.8] };
  },

  /* ---------- figures (lining, cap height) ---------- */
  0: (m) => { const r = 0.29 * m.u; return { strokes: [O([E(r, m.C / 2, r, m.C / 2 + m.o - m.t, 0, 360)])], sb: [0.8, 0.8] }; },
  1: (m) => ({ strokes: [stem(0, 0, m.C), S([L([-0.2 * m.u, 0.8 * m.C], [0, m.C])], ['a', 'h'])], sb: [1.3, 1.5] }),
  2: (m) => {
    const w = 0.5 * m.u, r = w / 2, cy = m.C + m.o - m.t - r, end = pt(m, r, cy, r, r, -38);
    return { strokes: [S([E(r, cy, r, r, 158, -38), L(end, [0, m.t]), L([0, m.t], [w, m.t])], ['a', 'n'])], sb: [0.7, 0.6] };
  },
  3: (m) => {
    const cx = 0.24 * m.u, mid = 0.55 * m.C, ryU = (m.C + m.o - m.t - mid) / 2, ryL = (mid - m.t + m.o) / 2;
    return { strokes: [S([E(cx, mid + ryU, cx * 0.9, ryU, 152, -90)], ['a', 'n']), S([E(cx, mid - ryL, cx, ryL, 90, -152)], ['n', 'a'])], sb: [0.6, 0.75] };
  },
  4: (m) => {
    const sx = 0.4 * m.u, w = sx + Math.max(0.1 * m.u, m.s * 1.4), yb = 0.28 * m.C;
    return { strokes: [S([L([sx, m.C - m.s * 0.6], [0, yb]), L([0, yb], [w, yb])], ['n', 'n']), stem(sx, 0, m.C)], sb: [0.6, 0.9] };
  },
  5: (m) => {
    const w = 0.5 * m.u, rx = 0.26 * m.u, ry = 0.33 * m.C, cx = w - rx, cy = ry + m.t - m.o, top = m.C - m.t;
    const P = pt(m, cx, cy, rx, ry, 172);
    return { strokes: [S([L([w * 0.95, top], [P[0], top]), L([P[0], top], P)], ['n', 'n']), S([E(cx, cy, rx, ry, 172, -150)], ['n', 'a'])], sb: [0.7, 0.75] };
  },
  6: (m) => {
    const r = 0.27 * m.u, ry = 0.33 * m.C, cy = ry + m.t - m.o;
    return { strokes: [O([E(r, cy, r, ry, 0, 360)]), S([L(pt(m, r, cy, r, ry, 160), [r * 1.75, m.C])], ['n', 'h'])], sb: [0.8, 0.6] };
  },
  7: (m) => {
    const w = 0.5 * m.u, top = m.C - m.t;
    return { strokes: [S([L([0, top], [w, top]), L([w, top], [w * 0.3, 0])], ['n', 'h'])], sb: [0.5, 0.3] };
  },
  8: (m) => {
    const cx = 0.26 * m.u, mid = 0.56 * m.C, ryU = (m.C + m.o - m.t - mid) / 2, ryL = (mid - m.t + m.o) / 2;
    return { strokes: [O([E(cx, mid + ryU, cx * 0.86, ryU, 0, 360)]), O([E(cx, mid - ryL, cx, ryL, 0, 360)])], sb: [0.8, 0.8] };
  },
  9: (m) => {
    const r = 0.27 * m.u, ry = 0.33 * m.C, cy = m.C + m.o - m.t - ry;
    return { strokes: [O([E(r, cy, r, ry, 0, 360)]), S([L(pt(m, r, cy, r, ry, -20), [r * 0.25, 0])], ['n', 'h'])], sb: [0.6, 0.8] };
  },

  /* ---------- punctuation ---------- */
  '.': (m) => ({ strokes: [DOT(0, dr(m))] }),
  ',': (m) => ({ strokes: comma(m, dr(m)) }),
  ':': (m) => ({ strokes: [DOT(0, dr(m)), DOT(0, m.X - dr(m))] }),
  ';': (m) => ({ strokes: [...comma(m, dr(m)), DOT(0, m.X - dr(m))] }),
  '!': (m) => ({ strokes: [S([L([0, m.C], [0, 0.32 * m.C])], ['h', 'n']), DOT(0, dr(m))] }),
  '?': (m) => {
    const r = 0.22 * m.u, cy = m.C + m.o - m.t - r;
    return { strokes: [S([E(r, cy, r, r, 165, -90), L([r, cy - r], [r, 0.3 * m.C])], ['a', 'n']), DOT(r, dr(m))], sb: [0.6, 0.6] };
  },
  "'": (m) => ({ strokes: [S([L([0, m.C], [0, 0.72 * m.C])], ['h', 'n'])] }),
  '"': (m) => { const g = m.W * 1.5 + 40; return { strokes: [S([L([0, m.C], [0, 0.72 * m.C])], ['h', 'n']), S([L([g, m.C], [g, 0.72 * m.C])], ['h', 'n'])] }; },
  '’': (m) => ({ strokes: comma(m, m.C - dr(m)) }),
  '‘': (m) => ({ strokes: comma(m, m.C - 2.6 * dr(m), true) }),
  '”': (m) => { const g = m.W * 1.6 + 40; return { strokes: [...comma(m, m.C - dr(m)), ...comma(m, m.C - dr(m), false, g)] }; },
  '“': (m) => { const g = m.W * 1.6 + 40; return { strokes: [...comma(m, m.C - 2.6 * dr(m), true), ...comma(m, m.C - 2.6 * dr(m), true, g)] }; },
  '-': (m) => ({ strokes: [S([L([0, 0.5 * m.X], [0.28 * m.u, 0.5 * m.X])])], sb: [0.6, 0.6] }),
  '–': (m) => ({ strokes: [S([L([0, 0.5 * m.X], [0.5 * m.u, 0.5 * m.X])])], sb: [0.4, 0.4] }),
  '—': (m) => ({ strokes: [S([L([0, 0.5 * m.X], [0.95 * m.u, 0.5 * m.X])])], sb: [0.3, 0.3] }),
  '(': (m) => { const r = 0.2 * m.u, cy = (m.A + m.D) / 2 + 20, ry = (m.A - m.D) / 2 - m.t; return { strokes: [S([E(r, cy, r, ry, 112, 248)], ['a', 'a'])], sb: [0.9, 0.4] }; },
  ')': (m) => { const r = 0.2 * m.u, cy = (m.A + m.D) / 2 + 20, ry = (m.A - m.D) / 2 - m.t; return { strokes: [S([E(0, cy, r, ry, 68, -68)], ['a', 'a'])], sb: [0.4, 0.9] }; },
  '/': (m) => ({ strokes: [S([L([0, m.D * 0.6], [0.38 * m.u, m.C])], ['h', 'h'])], sb: [0.3, 0.3] }),
  '+': (m) => { const w = 0.36 * m.u + 1.6 * m.W, y = 0.36 * m.C; return { strokes: [S([L([0, y], [w, y])]), S([L([w / 2, y - w / 2], [w / 2, y + w / 2])])], sb: [0.6, 0.6] }; },
  '=': (m) => { const w = 0.36 * m.u + 1.6 * m.W, y = 0.36 * m.C, g = Math.max(0.11 * m.C, m.t * 2.2); return { strokes: [S([L([0, y - g], [w, y - g])]), S([L([0, y + g], [w, y + g])])], sb: [0.6, 0.6] }; },
};

/* a point on a superellipse arc (to join straight strokes onto curves) */
function pt(m, cx, cy, rx, ry, deg) {
  const a = (deg * Math.PI) / 180, e = 2 / m.n, sp = (v) => Math.sign(v) * Math.abs(v) ** e;
  return [cx + rx * sp(Math.cos(a)), cy + ry * sp(Math.sin(a))];
}
/* the dot's half height, so full stops sit on the line */
function dr(m) { return m.s * 1.12; }
/* a comma: a dot with a tail; flipped (‘ “) the tail points up; dx shifts it (for the second of a pair) */
function comma(m, y, flip = false, dx = 0) {
  const d = dr(m), tail = flip
    ? S([L([dx - m.s * 0.4, y - d * 0.6], [dx + m.s * 0.6, y + 0.17 * m.C])])
    : S([L([dx + m.s * 0.4, y - d * 0.6 + d * 1.2 * 0], [dx - m.s * 0.6, y - 0.17 * m.C])]);
  return [DOT(dx, y), tail];
}

/* ---------- accents ----------
   Marks are drawn centred on x = 0 above a line H (x-height, or cap height for capitals, a little flatter there).
   The engine centres them over the base letter's ink. Tone marks matter here: Ewe writes ò ó ǒ and ɛ̀ ɔ̃. */
export const MARKS = {
  grave: (m, H, up) => { const [y, h, a] = mk(m, H, up); return [S([L([-a, y + h], [a, y])], ['n', 'h'])]; },
  acute: (m, H, up) => { const [y, h, a] = mk(m, H, up); return [S([L([-a, y], [a, y + h])], ['h', 'n'])]; },
  circumflex: (m, H, up) => { const [y, h, a] = mk(m, H, up); return [S([L([-a * 1.7, y], [0, y + h]), L([0, y + h], [a * 1.7, y])], ['h', 'h'])]; },
  caron: (m, H, up) => { const [y, h, a] = mk(m, H, up); return [S([L([-a * 1.7, y + h], [0, y]), L([0, y], [a * 1.7, y + h])], ['h', 'h'])]; },
  tilde: (m, H, up) => {
    const [y, h, a] = mk(m, H, up), w = a * 2.2 + m.s * 0.6, d = h * 0.45;
    return [S([B([-w, y], [-w * 0.35, y + d * 2.2], [w * 0.35, y - d * 1.2], [w, y + d])], ['a', 'a'])];
  },
  dieresis: (m, H, up) => { const [y, , a] = mk(m, H, up), g = a * 0.9 + m.s * 0.9; return [DOT(-g, y + m.s), DOT(g, y + m.s)]; },
};
// where a mark sits: its foot clears the letter by a gap that grows with the weight
function mk(m, H, up) { return [H + 50 + m.s * (up ? 0.9 : 1.15), (up ? 0.13 : 0.17) * m.C + m.s * 0.3, 0.08 * m.u + m.s * 0.35]; }

GLYPHS['ı'] = (m) => ({ strokes: [stem(0, 0, m.X)] }); // dotless i, the base for ì í î ï

const COMBINING = { grave: '̀', acute: '́', circumflex: '̂', tilde: '̃', dieresis: '̈', caron: '̌' };
for (const [mark, cm] of Object.entries(COMBINING)) {
  GLYPHS[cm] = () => ({ mark });
  for (const base of 'aeiouAEIOUnN') {
    const pre = (base + cm).normalize('NFC');
    if ([...pre].length === 1 && !GLYPHS[pre]) GLYPHS[pre] = () => ({ compose: [base === 'i' ? 'ı' : base, mark] });
  }
}
