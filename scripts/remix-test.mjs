// Node tests for "Match the feel" and "Remix an open font": the reader, trait measurement, licence detection,
// name blocking and the remixed fonts (written to out/remix/ for scripts/validate.py --remix).
// Needs the test fonts: python -P scripts/testfonts.py. Run: npm run test:remix
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
globalThis.self = globalThis;                       // clipper.js registers itself on `self`, as in a Worker
await import('../js/vendor/clipper.js');
const { openFont, FontError, flatten } = await import('../js/sfnt.js');
const { study, remixFont, prepare, transform } = await import('../js/study.js');
const { useClipper, IDENTITY } = await import('../js/remix.js');
const { nameProblem } = await import('../js/licence.js');
const { buildGlyph, DEFAULTS } = await import('../js/engine.js');
const { traits, toDials } = await import('../js/feel.js');
useClipper(globalThis.ClipperLib);

const dir = new URL('testfonts/', import.meta.url), out = new URL('../out/remix/', import.meta.url);
if (!existsSync(new URL('NotoSansJP-Regular.ttf', dir))) { console.error('Test fonts missing: run  python -P scripts/testfonts.py'); process.exit(2); }
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const ok = (cond, what) => { cond ? pass++ : fail++; console.log(cond ? '  ok  ' : '  FAIL', what); };
const bytes = (name) => { const b = readFileSync(new URL(name, dir)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const load = (name) => openFont(bytes(name));
const throwsCode = async (bytes, code) => { try { await openFont(bytes); return false; } catch (e) { return e instanceof FontError && (!code || e.code === code); } };

console.log('reading');
const reg = await load('NotoSansJP-Regular.ttf'), bold = await load('NotoSansJP-Bold.ttf');
ok(reg.numGlyphs === 17936 && reg.format === 'ttf', `Noto Sans JP Regular: ${reg.numGlyphs} glyphs, TrueType`);
const cff = await load('OpenCFF-Test.otf'), woff = await load('OpenWOFF-Test.woff');
ok(cff.format === 'cff' && cff.outline(cff.glyphFor('o')).length === 2, 'CFF .otf: o has two contours');
ok(woff.outline(woff.glyphFor('o')).length === 2, 'WOFF: o has two contours');
ok(await throwsCode(bytes('Broken.ttf'), 'broken'), 'broken file → FontError "broken"');
ok(await throwsCode(bytes('Fake.woff2'), 'woff2'), 'WOFF2 → FontError "woff2" (asks for .ttf/.otf)');
ok(await throwsCode(new Uint8Array(4000).map((_, i) => (i * 7919) & 255).buffer), 'random bytes → FontError');
const cut = readFileSync(new URL('NotoSansJP-Regular.ttf', dir)).subarray(0, 1 << 20);
ok(await throwsCode(cut.buffer.slice(cut.byteOffset, cut.byteOffset + cut.length)), 'a font cut short at 1 MB → FontError, no hang');

console.log('measuring');
const r = study(reg), b = study(bold);
ok(b.dials.weight > r.dials.weight + 30, `Bold measures heavier: weight ${b.dials.weight} vs ${r.dials.weight}`);
ok(/Regular strokes/.test(r.summary) && /Heavy/.test(b.summary), `plain words: "${r.summary}" / "${b.summary}"`);
ok(r.coverage.scripts.includes('Japanese'), `scripts not included: ${r.coverage.scripts.join(', ')}`);
for (const v of [{}, { weight: 140, width: 1.2, round: 0.2, contrast: 0.5 }, { weight: 50, width: 0.8, slant: 10, soft: true }]) {
  const q = { ...DEFAULTS, ...v }, p = toDials(traits((ch) => buildGlyph(ch, q), { xh: q.xh }));
  const close = Math.abs(p.weight - q.weight) <= 3 && Math.abs(p.width - q.width) <= 0.04 && Math.abs(p.round - q.round) <= 0.08 && Math.abs(p.contrast - q.contrast) <= 0.06 && p.slant === q.slant && p.soft === q.soft;
  ok(close, `calibration: Ŋlɔ's own ${JSON.stringify(v)} measures back as weight ${p.weight}, width ${p.width}, round ${p.round}, contrast ${p.contrast}, slant ${p.slant}`);
}

console.log('licences');
ok(r.licence.open && r.licence.kind === 'ofl', 'Noto Sans JP (OFL) → remix allowed');
const closed = study(await load('Closed-Test.ttf')), none = study(await load('NoLicence-Test.ttf'));
ok(!closed.licence.open, `"All rights reserved" + restricted fsType → refused (${closed.licence.why})`);
ok(!none.licence.open, `no licence in the file → refused (${none.licence.why})`);
const fakeOpen = { names: { 13: 'This Font Software is licensed under the SIL Open Font License, Version 1.1.' }, os2: { fsType: 2 } };
ok(!(await import('../js/licence.js')).licenceOf(fakeOpen).open, 'OFL text but restricted fsType → refused (contradiction)');
ok(study(cff).licence.open, 'CFF test font (OFL) → remix allowed');

console.log('names');
for (const n of ['Noto Sans JP', 'Noto', 'Noto Remix', 'NotoRemix', 'my noto font', 'Source Remix', 'Open Source']) ok(!!nameProblem(n, r.blocked), `"${n}" blocked: ${nameProblem(n, r.blocked)}`);
for (const n of ['Ama Remix', 'Kofi Sans', 'Akwaaba Display']) ok(!nameProblem(n, r.blocked), `"${n}" allowed`);
const k = study(cff);
ok(!!nameProblem('Kente Bold', k.blocked) && !nameProblem('Ama Remix', k.blocked), 'CFF font: Reserved Font Name "Kente" blocked');
let threw = false;
try { remixFont(prepare(reg, r.dials, r.metrics), r, IDENTITY, { family: 'Noto Remix', psName: 'NotoRemix' }); } catch { threw = true; }
ok(threw, 'remixFont itself refuses a blocked name');
threw = false;
try { remixFont(prepare(await load('Closed-Test.ttf'), closed.dials, closed.metrics), closed, IDENTITY, { family: 'Ama Remix', psName: 'AmaRemix' }); } catch { threw = true; }
ok(threw, 'remixFont itself refuses a font that isn\'t open');

console.log('remixes');
const sets = {
  'regular-same': [reg, r, IDENTITY],
  'regular-bolder-wide': [reg, r, { ...IDENTITY, weight: 1, width: 1.25 }],
  'regular-light-narrow': [reg, r, { ...IDENTITY, weight: -1, width: 0.8, xh: 0.86 }],
  'regular-round-slant': [reg, r, { ...IDENTITY, corners: 1, slant: 12, xh: 1.14 }],
  'bold-same': [bold, b, IDENTITY],
  'bold-lighter': [bold, b, { ...IDENTITY, weight: -1, corners: 0.5 }],
  'cff-wide': [cff, k, { ...IDENTITY, width: 1.2, weight: 0.4 }],
};
for (const [name, [font, info, set]] of Object.entries(sets)) {
  const t0 = performance.now();
  const src = prepare(font, info.dials, info.metrics);
  const res = remixFont(src, info, set, { family: `Ama ${name}`, designer: 'Ŋlɔ test', psName: `Ama${name}` });
  writeFileSync(new URL(`remix-${name}.ttf`, out), new Uint8Array(res.ttf));
  ok(res.glyphCount === 172, `${name}: 172 glyphs, ${(res.ttf.byteLength / 1024).toFixed(0)} kB, ${(performance.now() - t0).toFixed(0)} ms, drawn by Ŋlɔ: ${src.drawn.join('')}`);
}
// counters survive: o keeps its hole at the heaviest and lightest settings
const src = prepare(reg, r.dials, r.metrics);
for (const w of [-1, 1]) ok(transform(src, 'o', { ...IDENTITY, weight: w }).contours.length === 2, `o keeps its counter at weight ${w}`);
const o0 = transform(src, 'o', IDENTITY), o1 = transform(src, 'o', { ...IDENTITY, weight: 1 });
ok(o1.advance > o0.advance, `heavier o is wider (${o0.advance} → ${o1.advance})`);
ok('ƐɛƆɔŊŋƉɖƲʋƔɣƑ'.split('').every((ch) => src.chars.get(ch)?.from === 'ngl'), 'Ghanaian letters Noto lacks are drawn by Ŋlɔ');
ok(src.chars.get('ƒ').from === 'font', 'ƒ, which Noto has, comes from the font');

console.log('hostile fonts (from the security review)');
{
  const hf = await import('./hostile-fonts.mjs');
  const { licenceOf, reservedNames, blockedNames, fold } = await import('../js/licence.js');
  const { cssStr } = await import('../js/pack.js');
  const zlib = await import('node:zlib');
  const C = (...codes) => String.fromCharCode(...codes);
  const mk = (glyphs, names = [[1, 'Evil'], [13, 'SIL Open Font License']], pairs = [[72, 1]]) => {
    const ng = glyphs.length, { glyf, loca } = hf.glyfLoca(glyphs);
    return hf.sfnt({ head: hf.head(1), hhea: hf.hhea(ng), maxp: hf.maxp(ng), hmtx: hf.hmtx(ng), cmap: hf.cmap(pairs), name: hf.name(names), 'OS/2': hf.os2(), glyf, loca });
  };
  const timed = async (fn) => { const t0 = performance.now(); let e = null; try { await fn(); } catch (x) { e = x; } return [e, performance.now() - t0]; };

  // 8 levels of composites, 256 references each, ending in an empty glyph: 256^8 reads without a budget
  const dag = [new Uint8Array(0)];
  for (let L = 1; L <= 8; L++) dag.push(hf.composite(Array(256).fill(L + 1)));
  dag.push(new Uint8Array(0));
  const dagFont = await openFont(mk(dag));
  let [e, ms] = await timed(() => dagFont.outline(1));
  ok(e instanceof FontError && e.code === 'complex' && ms < 1000, `nested composites (13 KB, 256^8 reads): stopped in ${ms.toFixed(0)} ms with "${e?.message}"`);
  [e, ms] = await timed(() => study(dagFont));
  ok(!e && ms < 5000, `study() on that font finishes (${ms.toFixed(0)} ms): the glyph counts as missing`);
  [e] = await timed(async () => (await openFont(mk([new Uint8Array(0), hf.composite([1])]))).outline(1));
  ok(e instanceof FontError, 'a glyph built from itself → FontError');

  // one glyph of 29,999 off-curve points, mapped to every character Ŋlɔ knows
  const np = 29999, hdr = new Uint8Array(14), hd = new DataView(hdr.buffer);
  hd.setInt16(0, 1); hd.setUint16(10, np - 1);
  const g = new Uint8Array(14 + np * 2); g.set(hdr);
  for (let i = 0; i < np; i++) { g[14 + i] = 0x02 | (i % 2 ? 0 : 0x10) | 0x20; g[14 + np + i] = 255; }
  const { CHARS } = await import('../js/remix.js');
  const pairs = [...new Set(CHARS.map((c) => c.codePointAt(0)))].filter((c) => c < 0xffff).sort((a, b) => a - b).map((c) => [c, 1]);
  const heavy = await openFont(mk([new Uint8Array(0), g], undefined, pairs));
  [e, ms] = await timed(() => flatten(heavy.outline(1), 0.25, 1));
  ok(e instanceof FontError && e.code === 'complex', `29,999-point glyph: flattening refused (${ms.toFixed(0)} ms)`);
  const heap0 = process.memoryUsage().heapUsed;
  let hinfo;
  [e, ms] = await timed(() => { hinfo = study(heavy); prepare(heavy, hinfo.dials, hinfo.metrics); });
  const grew = (process.memoryUsage().heapUsed - heap0) / 1e6;
  ok(e instanceof FontError && e.code === 'complex' && /too complex/.test(e.message) && grew < 200, `…and prepare() says "${e?.message}" in ${ms.toFixed(0)} ms (heap +${grew.toFixed(0)} MB)`);

  // a WOFF table that inflates far past what it claims, and a collection pointing past its end
  const bomb = zlib.deflateSync(Buffer.alloc(200 * 1024 * 1024));
  const w = new Uint8Array(64 + bomb.length), wd = new DataView(w.buffer);
  wd.setUint32(0, 0x774f4646); wd.setUint32(4, 0x00010000); wd.setUint16(12, 1);
  'head'.split('').forEach((c, i) => { w[44 + i] = c.charCodeAt(0); });
  wd.setUint32(48, 64); wd.setUint32(52, bomb.length); wd.setUint32(56, 1000000); w.set(bomb, 64);
  [e, ms] = await timed(() => openFont(w.buffer));
  ok(e instanceof FontError && e.code === 'broken', `WOFF zip bomb (200 MB inside 200 KB): refused in ${ms.toFixed(0)} ms`);
  const ttc = new Uint8Array(16), td = new DataView(ttc.buffer);
  td.setUint32(0, 0x74746366); td.setUint32(8, 1); td.setUint32(12, 0xfffffff0);
  [e] = await timed(() => openFont(ttc.buffer));
  ok(e instanceof FontError && e.code === 'broken', 'collection pointing past the end → FontError "broken"');

  // names with markup, direction overrides and nulls; a long copyright
  const RLO = C(0x202e), NUL = C(0);
  const evil = `Ro${RLO}boto<img src=x onerror=alert(1)>${NUL}"; } body{x:`;
  const longCopy = `Copyright ${RLO} x `.padEnd(900, 'y');
  const nf = study(await openFont(mk([new Uint8Array(0), new Uint8Array(0)], [[1, evil], [0, longCopy], [13, 'SIL Open Font License'], [16, '__proto__']])));
  const invisible = (s) => [...s].some((c) => c.charCodeAt(0) < 32 || (c.charCodeAt(0) >= 0x202a && c.charCodeAt(0) <= 0x202e));
  ok(!invisible(nf.family) && nf.blocked.families.every((f) => !invisible(f) && f.length <= 200), 'family names from the file: no control or direction characters, at most 200 long');
  ok(nf.copyright.length >= 890 && !invisible(nf.copyright), `the whole copyright notice is kept (${nf.copyright.length} characters, invisible ones removed)`);
  ok(r.copyright.includes("Reserved Font Name 'Source'"), 'Noto’s copyright notice kept whole');

  // names in disguise: accents, Greek and Cyrillic look-alikes, full-width letters, soft hyphens
  const rob = blockedNames({ names: { 0: 'Copyright 2011 Google Inc., with Reserved Font Name Roboto.', 1: 'Roboto', 13: 'SIL Open Font License' } });
  const disguises = {
    'Röboto Remix': 'accented o',
    [`R${C(0x3bf)}boto Remix`]: 'Greek omicron',
    [`R${C(0x43e)}boto Remix`]: 'Cyrillic o',
    [[...'Roboto'].map((c) => C(c.charCodeAt(0) + 0xfee0)).join('')]: 'full-width letters',
    [`Rob${C(0xad)}oto`]: 'soft hyphen',
    'R o b o t o': 'spaced out',
    'ROBOTO2': 'capitals',
  };
  for (const [n, how] of Object.entries(disguises)) ok(!!nameProblem(n, rob), `"Roboto" disguised with ${how} is blocked`);
  ok(/plain letter/.test(nameProblem(C(0x65e5, 0x672c), rob)) && /plain letter/.test(nameProblem('!!!', rob)), 'a name with no A–Z or 0–9 asks for one (no silent "font" fallback)');
  ok(fold('Ŋɔ Ámá') === 'ngoama', `fold("Ŋɔ Ámá") = "${fold('Ŋɔ Ámá')}"`);
  ok(JSON.stringify(reservedNames({ names: { 0: 'Copyright (c) X, with Reserved Font Name Kente.' } })) === '["Kente"]', 'unquoted Reserved Font Name found');
  ok(JSON.stringify(reservedNames({ names: { 0: 'Copyright X. Reserved Font Names Alpha and Beta.' } })) === '["Alpha","Beta"]', 'unquoted Reserved Font Names "Alpha and Beta" found');
  const ken = blockedNames({ names: { 0: 'Copyright Foundry. with Reserved Font Name "Kente"', 1: 'Akan Sans', 13: 'SIL Open Font License' } });
  ok(!!nameProblem('Kénte Sans', ken) && !!nameProblem('K-ente', ken), '"Kénte Sans" and "K-ente" blocked by the Reserved Font Name');

  // licences that only look open
  const lic = (n13, n14, fs = 0) => licenceOf({ names: { 13: n13, 14: n14 }, os2: { fsType: fs } }).open;
  ok(!lic('Commercial licence. This is NOT an OFL font; modification prohibited.', undefined, 8), '"This is NOT an OFL font" → refused');
  ok(!lic('Commercial EULA', 'https://example.com/compare-with-OFL'), 'EULA with an OFL-looking web address → refused');
  ok(!lic('Licensed under the SIL Open Font License, Version 1.1. You may not modify this font.'), 'OFL statement taken back ("may not modify") → refused');
  ok(!lic('SIL Open Font License', undefined, 0x0100), 'fsType "no subsetting" → refused');
  ok(!lic('Some font licence', undefined), 'an unknown licence → refused');
  ok(lic('Some text', 'https://openfontlicense.org'), 'the OFL web address in name ID 14 → allowed');
  const texts = await import('../js/licence-texts.js');
  ok(lic(`Copyright X.\n\n${texts.OFL}`), 'the full OFL text in name ID 13 → allowed');
  const { licenceOf: lo } = await import('../js/licence.js');
  // a remix of a remix: what Ŋlɔ writes into name IDs 13/14 must read as open again
  const built = await openFont(remixFont(prepare(reg, r.dials, r.metrics), r, IDENTITY, { family: 'Ama Kente', designer: 'Ama', psName: 'NotoSansJP' }).ttf);
  ok(lo(built).open && lo(built).kind === 'ofl', 'a remix’s own licence fields read as OFL again');
  ok(built.names[6] === 'AmaKente-Regular' && built.names[1] === 'Ama Kente', `the PostScript name is built from the checked name, not taken from the caller (${built.names[6]})`);
  ok(/Reserved Font Name 'Source'/.test(built.names[0]) && /Modified with Ŋlɔ/.test(built.names[0]), 'the remix keeps the original copyright and adds the change note');
  ok(lic('Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License.'), 'Apache’s standard notice ("you may not use this file except…") → allowed');

  // family names in the CSS that ships with a download
  const BS = C(92), Q = C(34);
  ok(cssStr(`a${BS}b${Q}c\n<x`) === `a${BS}${BS}b${BS}${Q}c ${BS}3c x`, 'family names are escaped inside CSS strings');
}

console.log(`${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
