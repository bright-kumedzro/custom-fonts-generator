/* Automatic kerning. Each glyph gets an ink profile: how far its ink reaches left and right in each of BANDS
   horizontal bands. For a pair, the gap in a band is the right glyph's left reach plus the left glyph's room after
   its ink. Where the pair's closest gaps (the mean of the three tightest shared bands) are much wider than two
   straight stems side by side, the pair is pulled in: A V, T o, L T, Y a, T. Pairs are only ever tightened; the
   side bearings already space round and straight letters optically. */
const BANDS = 28, Y0 = -220, Y1 = 900, BH = (Y1 - Y0) / BANDS;

// slant: measure along the slant, so leaning letters are compared the way they lean
export function profile(g, slant = 0) {
  const sk = Math.tan((slant * Math.PI) / 180);
  const L = new Float32Array(BANDS).fill(Infinity), R = new Float32Array(BANDS).fill(-Infinity);
  for (let b = 0; b < BANDS; b++) {
    for (const f of [0.2, 0.5, 0.8]) {
      const y = Y0 + (b + f) * BH;
      for (const c of g.contours) {
        for (let i = 0; i < c.length; i++) {
          const p = c[i], q = c[(i + 1) % c.length];
          if ((p[1] <= y) === (q[1] <= y)) continue;
          const x = p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]) - y * sk;
          if (x < L[b]) L[b] = x;
          if (x > R[b]) R[b] = x;
        }
      }
    }
  }
  return { L, R, adv: g.advance };
}

/* the kern for one pair, in font units (negative pulls together), or 0 */
export function kernPair(a, b, target) {
  // a band's gap also has to clear the neighbouring bands (a full stop under the curve of an o, a comma under a v)
  const gaps = [];
  for (let i = 0; i < BANDS; i++) {
    if (b.L[i] === Infinity) continue;
    let g = Infinity;
    for (let j = Math.max(0, i - 2); j <= Math.min(BANDS - 1, i + 2); j++) {
      if (a.R[j] !== -Infinity) g = Math.min(g, a.adv - a.R[j] + b.L[i] + Math.abs(i - j) * BH * 0.35);
    }
    if (g < Infinity) gaps.push(g);
  }
  if (gaps.length < 2) return 0;
  gaps.sort((x, y) => x - y);
  const close = (gaps[0] + gaps[1] + (gaps[2] ?? gaps[1])) / Math.min(3, gaps.length);
  const k = Math.round(Math.min(0, (target * 1.18 - close) * 0.8));
  return k <= -Math.max(12, target * 0.15) ? Math.max(k, -target * 1.6) : 0;
}

/* the target gap: two straight stems at this weight, from a real glyph pair (H H, or l l) */
export function stemGap(glyphs, slant = 0) {
  const h = glyphs.find((g) => g.ch === 'H') || glyphs.find((g) => g.ch === 'l');
  if (!h) return 120;
  const p = profile(h, slant);
  const mid = Math.floor(BANDS * 0.5);
  return h.advance - p.R[mid] + p.L[mid];
}

const SKIP = /[\s̀-ͯ]/;
// letters kern with letters and with the punctuation beside them; figures and symbols are left alone
const LETTER = /\p{L}/u, AFTER = /[.,;:'"’”!?)]/, BEFORE = /[‘“'"(]/;
const kernable = (a, b) => (LETTER.test(a) && (LETTER.test(b) || AFTER.test(b))) || (BEFORE.test(a) && LETTER.test(b));

/* every pair worth kerning in a font: [[left char, right char, value], …] */
export function kerning(glyphs, slant = 0) {
  const target = stemGap(glyphs, slant);
  const set = glyphs.filter((g) => !SKIP.test(g.ch) && g.contours.length);
  const prof = new Map(set.map((g) => [g.ch, profile(g, slant)]));
  const out = [];
  for (const a of set) for (const b of set) {
    if (!kernable(a.ch, b.ch)) continue;
    const k = kernPair(prof.get(a.ch), prof.get(b.ch), target);
    if (k) out.push([a.ch, b.ch, k]);
  }
  return out;
}
