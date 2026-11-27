// Builds test fonts across the dials and writes them to out/, for fontTools and the browser to check.
// node scripts/check.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { DEFAULTS, buildFont } from '../js/engine.js';
import { writeTTF } from '../js/ttf.js';
import { kerning } from '../js/kern.js';

const out = new URL('../out/', import.meta.url);
mkdirSync(out, { recursive: true });

const variants = {
  default: {},
  light: { weight: 40 },
  heavy: { weight: 150, contrast: 0 },
  square: { round: 0, width: 1.2 },
  contrast: { contrast: 0.7, weight: 140 },
  slanted: { slant: 12 },
  soft: { soft: true, weight: 120 },
  wobbly: { wobble: 1, seed: 7 },
  narrow: { width: 0.75, weight: 110 },
  condensed: { width: 0.78, weight: 135, round: 0.45, contrast: 0.2 },
};

for (const [name, v] of Object.entries(variants)) {
  const p = { ...DEFAULTS, ...v };
  const glyphs = buildFont(p);
  const t0 = performance.now();
  const kern = kerning(glyphs, p.slant);
  const ttf = writeTTF({ kerning: kern, family: `Nglo Test ${name}`, designer: 'Ŋlɔ check', glyphs, slant: p.slant, xHeight: p.xh, capHeight: 700, weightClass: 400 });
  writeFileSync(new URL(`test-${name}.ttf`, out), new Uint8Array(ttf));
  const pts = glyphs.reduce((a, g) => a + g.contours.reduce((b, c) => b + c.length, 0), 0);
  console.log(`${name.padEnd(9)} ${glyphs.length} glyphs, ${pts} points, ${(ttf.byteLength / 1024).toFixed(1)} kB, ${(performance.now() - t0).toFixed(0)} ms, ${kern.length} kern pairs`);
}
