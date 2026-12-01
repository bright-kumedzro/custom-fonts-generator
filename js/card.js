/* The share card: 1200×630, the name in its own new font, a line of its letters, and where it came from.
   Drawn from the glyph outlines (not a web font), so it is exact and needs nothing loaded. */
import { buildGlyph } from './engine.js';
import { profile, kernPair, stemGap } from './kern.js';

// glyphOf: where the letters come from (Ŋlɔ's engine by default; a remix passes its own outlines)
export function setter(p, glyphOf = (ch) => buildGlyph(ch, p)) {
  const cache = new Map();
  const g = (ch) => { if (!cache.has(ch)) cache.set(ch, glyphOf(ch)); return cache.get(ch); };
  const prof = new Map();
  const pr = (ch) => { if (!prof.has(ch)) prof.set(ch, profile(g(ch), p.slant)); return prof.get(ch); };
  const H = g('H'), target = H ? stemGap([{ ...H, ch: 'H' }], p.slant) : 120;
  const kern = (a, b) => (a && b && g(a)?.contours.length && g(b)?.contours.length ? kernPair(pr(a), pr(b), target) : 0);
  /* the advance of each character in text, kerned: [{ ch, glyph, x }] and the total width, in font units */
  function layout(text) {
    const out = [];
    let x = 0, prev = null;
    for (const ch of text) {
      const gl = g(ch);
      if (!gl) continue;
      x += kern(prev, ch);
      out.push({ ch, glyph: gl, x });
      x += gl.advance; prev = ch;
    }
    return { items: out, width: x };
  }
  return { glyph: g, kern, layout };
}

export function drawText(ctx, set, text, cx, baseline, size, align = 'center') {
  const { items, width } = set.layout(text);
  const s = size / 1000;
  let x0 = align === 'center' ? cx - (width * s) / 2 : cx;
  ctx.beginPath();
  for (const it of items) {
    for (const c of it.glyph.contours) {
      c.forEach(([x, y], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, x0 + (it.x + x) * s, baseline - y * s));
      ctx.closePath();
    }
  }
  ctx.fill('nonzero');
  return width * s;
}

export async function card(p, { name, family, glyph }) {
  const W = 1200, H = 630, c = new OffscreenCanvas(W, H), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(W / 2, H * 0.5, 40, W / 2, H * 0.5, W * 0.7);
  g.addColorStop(0, '#18181b'); g.addColorStop(1, '#0c0c0c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const set = setter(p, glyph);
  ctx.fillStyle = '#f4f4f5';
  const nameW = set.layout(name).width || 1;
  const size = Math.min(300, (W * 0.84 * 1000) / nameW);
  drawText(ctx, set, name, W / 2, H * 0.54, size);
  ctx.fillStyle = '#a1a1aa';
  drawText(ctx, set, 'Aa Bb Ɛɛ Ɔɔ Ŋŋ 123', W / 2, H * 0.78, 54);
  ctx.fillStyle = '#6b6b74';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.fillText(family, 48, 64);
  ctx.textAlign = 'right'; ctx.fillText('Made with Ŋlɔ · fonts.brightkumedzro.com', W - 48, 64);
  return c.convertToBlob({ type: 'image/png' });
}
