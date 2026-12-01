/* What happens to a font someone picks, start to finish, with no DOM (the Worker runs it; so do the Node tests):
   study() reads its names, licence and coverage and measures its feel; remixFont() writes the remixed .ttf. */
import { flatten } from './sfnt.js';
import { traits, toDials, describe, bbox } from './feel.js';
import { licenceOf, blockedNames, nameProblem, clean, psNameOf } from './licence.js';
import { FontError } from './sfnt.js';
import { prepare, transform, remixMetrics, CHARS } from './remix.js';
import { kerning } from './kern.js';
import { writeTTF } from './ttf.js';

// scripts a font may also cover that Ŋlɔ doesn't draw yet: [name, ranges]
const SCRIPTS = [
  ['Japanese', [[0x3040, 0x30ff]]],
  ['Chinese', [[0x4e00, 0x9fff]]],
  ['Korean', [[0xac00, 0xd7af], [0x1100, 0x11ff]]],
  ['Cyrillic', [[0x0400, 0x04ff]]],
  ['Greek', [[0x0370, 0x03ff]]],
  ['Arabic', [[0x0600, 0x06ff]]],
  ['Hebrew', [[0x0590, 0x05ff]]],
  ['Devanagari', [[0x0900, 0x097f]]],
  ['Thai', [[0x0e00, 0x0e7f]]],
  ['Vietnamese', [[0x1ea0, 0x1eff]]],
];

// names come from the file: clean() strips control and direction characters and caps the length (licence.js)
export { clean };

export function study(font, progress = () => {}) {
  const n = font.names;
  const family = clean(n[16] || n[1], 80) || 'This font', style = clean(n[17] || n[2], 40);
  const s = 1000 / font.upm;
  const get = (ch) => {
    const g = font.glyphFor(ch);
    if (!g) return null;
    // a reference letter too complex to read is left out of the measuring, like a missing one
    try { return { contours: flatten(font.outline(g), 0.3, s), advance: font.advance(g) * s }; }
    catch (e) { if (e instanceof FontError && e.code === 'complex') return null; throw e; }
  };
  progress(0.3, 'Measuring its letters');
  const H = get('H'), x = get('x'), l = get('l') || get('d');
  const capH = font.os2?.capHeight > 0 ? font.os2.capHeight * s : H?.contours.length ? bbox(H.contours).y1 : 700;
  const xh = font.os2?.xHeight > 0 ? font.os2.xHeight * s : x?.contours.length ? bbox(x.contours).y1 : capH * 0.72;
  const asc = l?.contours.length ? bbox(l.contours).y1 : capH * 1.05;
  const k = 700 / capH;
  const t = traits((ch) => { const g = get(ch); return g && { contours: g.contours.map((c) => c.map(([a, b]) => [a * k, b * k])), advance: g.advance * k }; },
    { xh: xh * k, italicAngle: font.italicAngle });
  const missingRef = [...'noHlecsx'].filter((ch) => !get(ch)?.contours.length);
  progress(0.45, 'Matching the feel');
  const dials = toDials(t);
  const licence = licenceOf(font);
  const blocked = blockedNames(font);
  const have = CHARS.filter((ch) => {
    const g = font.glyphFor(ch);
    try { return g && (ch === ' ' || font.outline(g).length); } catch { return false; }
  });
  const others = SCRIPTS.map(([name, rs]) => [name, rs.reduce((a, [lo, hi]) => a + font.countIn(lo, hi), 0)]).filter(([, c]) => c > 0);
  // Chinese characters in a Japanese font are kanji: say Japanese once
  const jp = others.find(([nm]) => nm === 'Japanese');
  const scripts = others.filter(([nm]) => !(jp && nm === 'Chinese')).map(([nm]) => nm);
  let variableNote = '';
  if (font.variable) {
    const w = font.variable.axes.find((a) => a.tag === 'wght');
    variableNote = `This is a variable font. Ŋlɔ reads its default style${w ? ` (weight ${Math.round(w.def)})` : ''}.`;
  }
  return {
    family, style, format: font.format, chars: font.chars, numGlyphs: font.numGlyphs,
    // the whole notice: the licence requires it to travel with the font (only invisible characters are removed)
    copyright: clean(n[0], 8192), licence, blocked, variableNote,
    traits: t, dials, summary: describe(dials), missingRef,
    metrics: { capH, xh, asc, stem: t.stem / k, thin: (Number.isFinite(t.thin) ? t.thin : t.stem * 0.85) / k, slant: t.slant || 0 },
    coverage: { have: have.length, of: CHARS.length, scripts },
  };
}

/* the remixed font file; family must already have passed nameProblem (checked again here) */
export function remixFont(src, info, set, { family: typed, designer: typedDesigner }) {
  // everything that ends up in the file is checked and built here, not taken from the page's message
  const family = clean(typed, 40), designer = clean(typedDesigner, 60);
  const problem = nameProblem(family, info.blocked);
  if (problem) throw new Error(problem);
  if (!info.licence.open) throw new Error('This font’s licence doesn’t allow remixing.');
  const psName = psNameOf(family);
  const glyphs = [], cache = new Map();
  for (const ch of CHARS) { const g = transform(src, ch, set, cache); if (g) glyphs.push({ ch, contours: g.contours, advance: g.advance }); }
  const m = remixMetrics(src, set);
  const original = info.copyright || `Copyright the authors of ${info.family}.`;
  const copyright = `${original.replace(/\s*$/, '')}${/[.!]$/.test(original.trim()) ? '' : '.'} Modified with Ŋlɔ (fonts.brightkumedzro.com)${designer ? ` by ${designer}` : ''}.`;
  const ttf = writeTTF({
    family, psName, designer, glyphs, kerning: kerning(glyphs, m.slant),
    slant: m.slant, xHeight: m.xHeight, capHeight: m.capHeight, weightClass: m.weightClass,
    copyright, license: info.licence.nameId13, licenseUrl: info.licence.url,
    description: `A remix of ${info.family}, changed with Ŋlɔ. Licensed under the ${info.licence.name}.`,
  });
  return { ttf, copyright, glyphCount: glyphs.length, weightClass: m.weightClass, slant: m.slant };
}

export { prepare, transform };
