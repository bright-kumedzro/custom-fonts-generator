/* Licences, for "Remix an open font". A font may be remixed only when its own file clearly says it's under an
   open licence that allows changes (SIL Open Font License, Apache 2.0 or the Ubuntu Font Licence) and its
   embedding bits don't mark it restricted. "Clearly" means a positive statement ("licensed under the SIL Open
   Font License"), the licence's bare name, the full licence text, or the licence's own web address in name ID
   14, with nothing in the text that says otherwise ("not", "proprietary", "EULA", "may not modify"…).
   Anything unclear is refused: "Match the feel" is offered instead.

   The remix then needs a new name: not the original family name, none of its distinctive words, and none of
   the Reserved Font Names the copyright or licence declares. Names are compared after folding away accents,
   look-alike letters (Greek, Cyrillic, full-width) and punctuation, so "Röboto", "Rοboto" (Greek ο) and
   "Ｒｏｂｏｔｏ" all count as "Roboto", which is also what the file names and PostScript name would say. */
import { ascii, fileBase } from './pack.js';

const OPEN = [
  { kind: 'ofl',
    says: /\b(licen[cs]ed|available|released|distributed) under (the )?(terms of (the )?)?(SIL )?Open Font Licen[cs]e\b/i,
    bare: /^\s*(the )?(SIL )?Open Font Licen[cs]e(,? (Version |v\.? ?)?1\.[01])?(\s*\(OFL(-1\.[01])?\))?\.?\s*$|^\s*(SIL )?OFL(-| )?(1\.[01])?\.?\s*$/i,
    full: /SIL OPEN FONT LICEN[CS]E Version 1\.1[\s\S]*PERMISSION & CONDITIONS/i,
    url: /^\s*(https?:\/\/)?(www\.)?(openfontlicense\.org|scripts\.sil\.org\/OFL)(\/.*)?\s*$/i,
    name: 'SIL Open Font License', file: 'OFL.txt',
    plain: 'You can change this font and share the result, as long as it gets a new name and keeps this licence.',
    nameId13: 'This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org',
    licenceUrl: 'https://openfontlicense.org' },
  { kind: 'apache',
    says: /\b(licen[cs]ed|available|released|distributed) under (the )?Apache License,? (Version |v\.? ?)?2\.0\b/i,
    bare: /^\s*(the )?Apache License,? (Version |v\.? ?)?2\.0\.?\s*$|^\s*Apache-2\.0\.?\s*$/i,
    full: /Apache License\s+Version 2\.0, January 2004[\s\S]*TERMS AND CONDITIONS/i,
    url: /^\s*(https?:\/\/)?(www\.)?apache\.org\/licenses\/LICENSE-2\.0(\.txt|\.html)?\s*$/i,
    name: 'Apache License 2.0', file: 'LICENSE.txt',
    plain: 'You can change this font and share the result, as long as it keeps this licence and says it was changed.',
    nameId13: 'Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License at https://www.apache.org/licenses/LICENSE-2.0',
    licenceUrl: 'https://www.apache.org/licenses/LICENSE-2.0' },
  { kind: 'ufl',
    says: /\b(licen[cs]ed|available|released|distributed) under (the )?Ubuntu Font Licen[cs]e\b/i,
    bare: /^\s*(the )?Ubuntu Font Licen[cs]e(,? (Version |v\.? ?)?1\.0)?\.?\s*$/i,
    full: /UBUNTU FONT LICEN[CS]E Version 1\.0[\s\S]*PERMISSION & CONDITIONS/i,
    url: /^\s*(https?:\/\/)?(www\.)?(font\.ubuntu\.com\/(ufl|licen[cs]e)|ubuntu\.com\/legal\/font-licen[cs]e)(\/.*)?\s*$/i,
    name: 'Ubuntu Font Licence', file: 'UFL.txt',
    plain: 'You can change this font and share the result, as long as it gets a new name and keeps this licence.',
    nameId13: 'This Font Software is licensed under the Ubuntu Font Licence, Version 1.0.',
    licenceUrl: 'https://ubuntu.com/legal/font-licence' },
];

/* words that take an open grant back. Apache's standard notice says "you may not use this file except in
   compliance with the License", which is a condition of the grant, not a refusal, so that phrase is set aside. */
const APACHE_BOILERPLATE = /you may not use this file except in compliance with the License\.?/gi;
const AGAINST = /\bnot\b|\bproprietary\b|\bEULA\b|end[- ]user licen[cs]e|\bcommercial licen[cs]e|\bprohibit|\bforbid|\brestricted\b|no (modification|derivative|changes)|without (the )?(prior )?(written )?permission/i;

/* fsType bits that say the font may not be changed or freely embedded: 0x0002 restricted, 0x0004 preview and
   print only, 0x0100 no subsetting (a remix keeps only Ŋlɔ's characters), 0x0200 bitmap embedding only.
   An open font sets none of them (OFL fonts use 0). */
const LOCKED = 0x0002 | 0x0004 | 0x0100 | 0x0200;

/* text from a font file, made safe to show: no control or direction-changing characters, collapsed spaces,
   and at most n characters (with "…" when cut) */
// control characters, and the invisible and direction-changing ones (built from code points so no raw
// line or paragraph separator ever sits in a regex literal)
const INVISIBLE = new RegExp(`[${[[0x00, 0x1f], [0x7f, 0x9f], [0x61c, 0x61c], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x206f], [0xfeff, 0xfeff]]
  .map(([a, b]) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`).join('')}]`, 'g');
export function clean(s, n = 200) {
  const t = String(s || '').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
}

export function licenceOf(font) {
  const n = font.names || {};
  const d13 = clean(n[13], 20000), d14 = clean(n[14], 2000);
  const fsType = font.os2?.fsType ?? 0;
  const quote = clean(n[13], 200);
  if (!d13 && !d14) return { open: false, kind: null, name: null, why: 'Its file doesn’t say what licence it’s under, so Ŋlɔ can’t tell whether changing it is allowed.' };
  // the full licence text is trusted as itself (it says "not" in its own conditions); anything else must be
  // a clear, positive statement with nothing taking it back
  const full = OPEN.find((l) => l.full.test(d13));
  const found = full || OPEN.find((l) => l.says.test(d13) || l.bare.test(d13) || l.url.test(d14));
  const against = !full && AGAINST.test(`${d13} ${d14}`.replace(APACHE_BOILERPLATE, ''));
  if (!found || against) {
    return { open: false, kind: null, name: null, quote,
      why: found ? 'Its licence text mentions an open licence but also says something against it, so Ŋlɔ won’t guess.' : 'Its licence isn’t one Ŋlɔ can clearly tell allows changes.' };
  }
  // a second, different open licence named too: unclear which applies
  if (!full && OPEN.some((l) => l !== found && (l.says.test(d13) || l.url.test(d14)))) {
    return { open: false, kind: null, name: null, quote, why: 'Its file names more than one licence, so Ŋlɔ can’t tell which applies.' };
  }
  if (fsType & LOCKED) {
    return { open: false, kind: found.kind, name: found.name,
      why: 'Its file says it’s restricted (it can’t be changed or freely embedded), which doesn’t fit an open licence. Ŋlɔ won’t guess which is right.' };
  }
  return { open: true, kind: found.kind, name: found.name, plain: found.plain, file: found.file, nameId13: found.nameId13, url: found.licenceUrl };
}

/* Reserved Font Names: "with Reserved Font Name 'Source'", "Reserved Font Names "A" and "B"",
   and unquoted: "with Reserved Font Name Kente.", "Reserved Font Names Alpha and Beta" */
export function reservedNames(font) {
  const n = font.names || {}, out = new Set();
  for (const raw of [n[0], n[13]]) {
    const s = clean(raw, 20000);
    if (!s) continue;
    const re = /Reserved Font Names?\s*:?\s*/gi;
    let m;
    while ((m = re.exec(s))) {
      // the names run to the end of the sentence (a full stop or semicolon outside quotes); a linear scan
      const rest = s.slice(re.lastIndex, re.lastIndex + 300);
      let q = false, end = rest.length;
      for (let k = 0; k < rest.length; k++) {
        const c = rest[k];
        if (q) { if ('"\'”’'.includes(c)) q = false; continue; }
        if ('"\'“‘'.includes(c)) { q = true; continue; }
        if ((c === '.' || c === ';') && (k + 1 === rest.length || /\s/.test(rest[k + 1]))) { end = k; break; }
      }
      const part = rest.slice(0, end);
      const quoted = [...part.matchAll(/["'“‘]([^"'”’]{1,60})["'”’]/g)].map((x) => x[1]);
      const names = quoted.length ? quoted : part.split(/\s*(?:,|\band\b|&)\s*/i);
      for (const name of names) {
        const t = name.replace(/["'“”‘’()]/g, '').trim();
        if (t && t.length <= 40 && t.split(/\s+/).length <= 4) out.add(t);
      }
    }
  }
  return [...out];
}

/* ---------- comparing names ---------- */
// letters that look like Latin ones: Greek, Cyrillic and a few Latin extras
const CONFUSE = {
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
  α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ω: 'w', γ: 'y', η: 'n', μ: 'u',
  А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', І: 'I', Ј: 'J', К: 'K', М: 'M', О: 'O', Р: 'P', Ѕ: 'S', Т: 'T', Х: 'X', У: 'Y',
  а: 'a', в: 'b', с: 'c', е: 'e', і: 'i', ј: 'j', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', ѕ: 's', т: 't', х: 'x', у: 'y',
  ԁ: 'd', һ: 'h', ԛ: 'q', ԝ: 'w', ү: 'y', ӏ: 'l', Ӏ: 'I',
  ı: 'i', ȷ: 'j', ł: 'l', Ł: 'L', ø: 'o', Ø: 'O', đ: 'd', Đ: 'D', ð: 'd', Ð: 'D', ħ: 'h', Ħ: 'H', ß: 'ss', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', þ: 'th', Þ: 'Th',
};
/* a name reduced to lowercase a–z and 0–9, the way it would read once accents, look-alikes and punctuation go */
export function fold(s) {
  const t = String(s || '').normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '');
  return ascii([...t].map((c) => CONFUSE[c] ?? c).join('')).normalize('NFKD').replace(/[\p{M}]/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}
// words of a name: split on spaces, punctuation and camelCase, each folded
const words = (s) => String(s || '').normalize('NFKD').replace(/[\p{Cf}]/gu, '').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').split(/[^\p{L}\p{N}\p{M}]+/u).map(fold).filter(Boolean);

// words that describe a style or script rather than name a family: fine to reuse ("Ama Sans Remix")
const GENERIC = new Set(('sans serif mono slab display text pro std jp kr sc tc hk ui variable vf regular bold italic light medium thin '
  + 'black heavy semibold extrabold extralight book condensed expanded narrow wide round rounded new one the font fonts type').split(' '));

/* the names a remix can't use: the family names themselves, their distinctive words, the reserved names */
export function blockedNames(font) {
  const n = font.names || {}, rfn = reservedNames(font);
  const families = [...new Set([n[16], n[1], n[21], n[4]].map((s) => clean(s, 200)).filter(Boolean))];
  const tokens = new Set();
  for (const f of families) for (const w of words(f)) if (w.length >= 3 && !GENERIC.has(w)) tokens.add(w);
  for (const r of rfn) for (const w of words(r)) if (w.length >= 2 && !GENERIC.has(w)) tokens.add(w);
  return { families, rfn, tokens: [...tokens] };
}

/* the PostScript name a family gets in the font file (ttf.js adds "-Regular") */
export const psNameOf = (family) => ascii(family).replace(/[^A-Za-z0-9]/g, '').slice(0, 54);

/* why a name can't be used for a remix, in plain words, or '' when it's fine. Checks the name as typed and as it
   ends up in the font file and file names. */
export function nameProblem(name, blocked) {
  const s = clean(name, 200);
  if (!s) return 'Give your remix a name.';
  if (!psNameOf(s) || !fold(s)) return 'Use at least one plain letter or number (A–Z, 0–9) in the name, so the font file can be named.';
  const forms = [s, ascii(s), psNameOf(s), fileBase(s)];
  const compacts = forms.map(fold), ws = forms.flatMap(words);
  const has = (x) => compacts.some((c) => c.includes(x));
  for (const f of blocked.families) {
    const fc = fold(f);
    if (fc && has(fc)) return `Pick a name that doesn’t use “${clean(blocked.families[0], 60)}”. The licence asks remixes to have a new name.`;
  }
  for (const r of blocked.rfn) {
    const rc = fold(r);
    if (rc && (ws.includes(rc) || has(rc))) return `Pick a name without “${clean(r, 60)}”. It’s a Reserved Font Name in this font’s licence.`;
  }
  for (const t of blocked.tokens) {
    if (ws.includes(t) || (t.length >= 4 && has(t))) {
      const shown = t.charAt(0).toUpperCase() + t.slice(1);
      return `Pick a name without “${shown}”. It comes from the original font’s name, and the licence asks remixes to have a new one.`;
    }
  }
  return '';
}
