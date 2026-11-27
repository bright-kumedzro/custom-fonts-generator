/* Signed distance fields for the morphs. A glyph's outline is rasterised into a fixed cell, and an exact
   Euclidean distance transform (Felzenszwalb & Huttenlocher) gives every pixel its distance to the edge:
   negative inside, positive outside. Blending two fields and filling where the blend is below zero turns one
   shape into another through soft, liquid in-betweens: a blob into a letter, one font's letter into another's.

   Cells are the same size for every glyph (CELL × CELL_H px), with the glyph's advance centred, so any two
   fields line up pixel for pixel. Units: EM px per 1000 font units. */
export const EM = 200;
export const CELL = 280, CELL_H = 280;
export const BASE = 196;                 // the baseline's row in the cell (ascender room above, descender below)
const INF = 1e20;

function edt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
}

// squared distance to the nearest "feature" pixel (grid value 0), in place
function edt2d(g, w, h) {
  const n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) g[y * w + x] = d[x];
  }
}

let scratch = null;
/* the field for a glyph (from engine.buildGlyph), or for a space (all "outside") */
export function glyphField(g) {
  const w = CELL, h = CELL_H, s = EM / 1000;
  scratch ??= new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  const c = scratch;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, w, h);
  const out = new Float32Array(w * h);
  if (!g || !g.contours.length) { out.fill(EM); return out; }
  const x0 = w / 2 - (g.advance * s) / 2;
  c.beginPath();
  for (const ct of g.contours) {
    ct.forEach(([px, py], i) => (i ? c.lineTo : c.moveTo).call(c, x0 + px * s, BASE - py * s));
    c.closePath();
  }
  c.fillStyle = '#000';
  c.fill('nonzero');
  const a = c.getImageData(0, 0, w, h).data;
  const ins = new Float64Array(w * h), outs = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) { const inside = a[i * 4 + 3] > 127; ins[i] = inside ? 0 : INF; outs[i] = inside ? INF : 0; }
  edt2d(ins, w, h); edt2d(outs, w, h);
  // positive outside (distance to the ink), negative inside (distance to the paper), shifted half a pixel
  for (let i = 0; i < w * h; i++) out[i] = Math.sqrt(ins[i]) - Math.sqrt(outs[i]) + (ins[i] === 0 ? 0.5 : -0.5);
  return out;
}

/* a wobbling blob, as a field: centre (cx, cy) and radius r in cell px, t in seconds */
export function blobField(out, cx, cy, r, t, seed) {
  const w = CELL, h = CELL_H;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx, dy = y - cy, a = Math.atan2(dy, dx);
      const wob = Math.sin(a * 3 + t * 4 + seed) * 0.09 + Math.sin(a * 5 - t * 3.1 + seed * 2) * 0.05;
      out[y * w + x] = Math.hypot(dx, dy) - r * (1 + wob);
    }
  }
  return out;
}

/* fill an ImageData from a blend of two fields: d = a + (b - a) t, plus a liquid ripple while it moves */
// the ripple is separable (a wave along x times a wave along y), so it costs one table per axis, not a sine per pixel
const colW = new Float32Array(CELL), rowW = new Float32Array(CELL_H);
export function paint(img, a, b, t, ripple, time, rgb) {
  const d = img.data, w = CELL, h = CELL_H, [R, G, B] = rgb;
  if (ripple) {
    for (let x = 0; x < w; x++) colW[x] = ripple * Math.sin(x * 0.045 + time * 3.3);
    for (let y = 0; y < h; y++) rowW[y] = Math.sin(y * 0.05 - time * 2.7);
  }
  let i = 0;
  for (let y = 0; y < h; y++) {
    const ry = rowW[y];
    for (let x = 0; x < w; x++, i++) {
      let v = a[i] + (b[i] - a[i]) * t;
      if (ripple) v += colW[x] * ry;
      const j = i << 2;
      d[j] = R; d[j + 1] = G; d[j + 2] = B;
      d[j + 3] = v < -0.5 ? 255 : v > 0.5 ? 0 : (0.5 - v) * 255;
    }
  }
  return img;
}
