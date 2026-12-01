/* The font someone picks is read here, off the main thread, so the page never freezes while a big font (Noto
   Sans JP is 5.7 MB and 17,936 glyphs) is opened. The file arrives as an ArrayBuffer from the page and never
   leaves this worker: nothing here makes a network request with it.

   Messages in:  { type: 'open', buf }                       → progress…, then 'opened' (or 'error')
                 { type: 'remix', id, set, chars }            → 'glyphs' for those characters (live preview)
                 { type: 'build', id, set, family, designer } → 'built' with the .ttf */
import { openFont, FontError } from './sfnt.js';
import { study, remixFont, prepare, transform } from './study.js';
import { useClipper } from './remix.js';

let font = null, info = null, src = null, clipper = null;
const post = (m, t) => self.postMessage(m, t || []);
const progress = (p, label) => post({ type: 'progress', p, label });

async function needClipper() {
  if (clipper) return;
  await import('./vendor/clipper.js');   // Clipper 6.4.2 (Boost licence) sets self.ClipperLib
  clipper = self.ClipperLib;
  useClipper(clipper);
}

const glyphsFor = (chars, set) => {
  const out = {}, cache = new Map();
  for (const ch of chars) { const g = transform(src, ch, set, cache); if (g) out[ch] = g; }
  return out;
};

self.onmessage = async (e) => {
  const m = e.data || {};
  try {
    if (m.type === 'open') {
      font = info = src = null;
      progress(0.1, 'Reading the file');
      font = await openFont(m.buf);
      progress(0.2, 'Reading its names and licence');
      info = study(font, progress);
      progress(0.55, 'Collecting its letters');
      // the remix needs the font's own outlines; only for open fonts, and only Ŋlɔ's 172 characters
      if (info.licence.open) {
        try {
          src = prepare(font, info.dials, info.metrics, (f) => progress(0.55 + f * 0.4, 'Collecting its letters'));
          info.drawn = src.drawn; info.accents = src.accents;
          await needClipper();
        } catch (e) {
          // too many points to remix safely: matching the feel still works
          if (!(e instanceof FontError && e.code === 'complex')) throw e;
          src = null; info.tooComplex = e.message;
        }
      }
      progress(1, 'Done');
      post({ type: 'opened', id: m.id, info });
    } else if (m.type === 'remix') {
      if (!src) throw new Error('No open font to remix.');
      await needClipper();
      post({ type: 'glyphs', id: m.id, glyphs: glyphsFor(m.chars, m.set) });
    } else if (m.type === 'build') {
      if (!src) throw new Error('No open font to remix.');
      await needClipper();
      const r = remixFont(src, info, m.set, { family: m.family, designer: m.designer });   // the name is checked and the PostScript name built in there
      post({ type: 'built', id: m.id, ttf: r.ttf, copyright: r.copyright, weightClass: r.weightClass, slant: r.slant }, [r.ttf]);
    }
  } catch (err) {
    const known = err instanceof FontError || err?.code;
    post({ type: 'error', id: m.id, op: m.type, message: known ? err.message : (m.type === 'open' ? 'Ŋlɔ couldn’t read this file. It may be damaged, or not a font. Try a .ttf or .otf.' : String(err?.message || err)) });
  }
};
