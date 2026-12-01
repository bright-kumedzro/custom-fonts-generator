# Ŋlɔ

**Write your name and watch it become a font.** Remix it, tune it, and download a real font file for Figma, Canva, Word or your website. Free, in the browser, no sign-up.

**Try it: [fonts.brightkumedzro.com](https://fonts.brightkumedzro.com)**

*Ŋlɔ* (say *nglaw*) is Ewe for "write". The page opens with *Ŋlɔ wò ŋkɔ*: write your name.

![Ŋlɔ](og.png)

## What you get

- **Your name, alive.** Each letter rises as a blob of ink and settles into type. Tap the word and it melts into a new font: sans, grotesk, condensed, high-contrast, bubble, hand-drawn, light or italic.
- **Dials** for weight, width, roundness, contrast, slant, x-height and wobble, plus soft round ends.
- **A complete font**, 172 characters: A–Z, a–z, 0–9, punctuation and curly quotes, the Ghanaian letters Ɛ ɛ Ɔ ɔ Ŋ ŋ Ɖ ɖ Ʋ ʋ Ɣ ɣ Ƒ ƒ, accented vowels and tone marks (ò ó ǒ, and ɛ̀ ɔ̃ through combining marks), with automatic kerning.
- **A download that works everywhere**: a zip with the `.ttf` (install it), a `.woff` web font, a ready `@font-face` CSS file, a specimen page and a short how-to. Or just the `.ttf`.
- **A share card** of your name in your font.
- **Start from a font you like.** Pick a .ttf or .otf from your device (it's read in the browser and never uploaded):
  - **Match the feel** measures its weight, width, roundness, contrast, slant, x-height and ends, and sets the dials so Ŋlɔ draws all-new letters with that character. No shapes are copied.
  - **Remix an open font**, only when the font's own file says it's under the SIL Open Font License, Apache 2.0 or the Ubuntu Font Licence: its real letters, with sliders for weight, width, slant, x-height and round corners. Letters it lacks (often Ɛ Ɔ Ŋ Ɖ Ʋ Ɣ Ƒ) are drawn by Ŋlɔ to fit. The remix needs a new name (the original name and Reserved Font Names are blocked), keeps the original copyright notice and ships with the full licence text.

The fonts you make are yours, free for any use, personal or commercial. A remix of an open font stays under that font's licence.

## How it works

Everything runs in the browser. No server, and one library: [Clipper](http://www.angusj.com) 6.4.2 for polygon offsets in remixes.

| File | What it does |
| --- | --- |
| `js/glyphs.js` | Every letter as a skeleton: the centre lines of its strokes (lines, curves and superellipse arcs), drawn from the metrics |
| `js/engine.js` | Turns skeletons into outlines: offsets each stroke by its width (thinner when horizontal, for contrast), mitres corners, cuts terminals, removes inner loops, spaces and slants the letter, and composes accents |
| `js/kern.js` | Automatic kerning from each letter's ink profile, measured along the slant |
| `js/ttf.js` | A small TrueType writer (head, hhea, maxp, OS/2, hmtx, cmap, loca, glyf, name, post, kern) |
| `js/pack.js` | WOFF (deflated with the browser's CompressionStream), a zip, the CSS, the specimen and the read-me |
| `js/sdf.js` | Signed distance fields for the morphs: blobs into letters, one font into another |
| `js/stage.js` | The opening: typing, remixing, the dials, the downloads |
| `js/card.js` | The share card |
| `js/sfnt.js` | A small font reader: TrueType, CFF, WOFF 1.0 and collections; names, cmap, metrics and one glyph's outline at a time, bounds-checked and capped |
| `js/feel.js` | Measures a font's traits from n o H l e c s x I O and fits Ŋlɔ's dials to them, calibrated against the engine's own glyphs |
| `js/licence.js` | Detects open licences (name IDs 13/14, OS/2 fsType), Reserved Font Names, and names a remix may not use |
| `js/remix.js` | A remix: the font's outlines for Ŋlɔ's characters, then x-height, width with stem compensation, weight offset, round corners and slant |
| `js/study.js`, `js/font-worker.js` | Opening a picked font off the main thread, and building the remixed .ttf |
| `js/upload.js` | The picker, the result card, Match the feel and the remix sliders |
| `js/licence-texts.js` | The full OFL 1.1, Apache 2.0 and UFL 1.0 texts that ship in remix downloads |
| `js/vendor/clipper.js` | Clipper 6.4.2 by Angus Johnson (Boost Software License, `clipper.LICENSE.txt`), unmodified |
| `workbench.html` | Every glyph at once, for checking the engine |

## Develop

```
python -m http.server 5180      # then open http://localhost:5180
npm run check                   # builds 10 extreme fonts and validates them with fontTools
node scripts/stage-shoot.mjs    # drives the opening end to end in headless Chrome
python -P scripts/testfonts.py  # downloads Noto Sans JP (OFL) and makes the test fonts in scripts/testfonts/
npm run test:remix              # reader, measuring, licences, names; writes remixes and validates them
node scripts/with-server.mjs scripts/remix-shoot.mjs   # Match and Remix end to end, light/dark, 1440/390
```

`npm run check` needs Python with `fonttools`; the browser scripts need Chrome and `puppeteer-core`.

## Licence

The code is MIT. The fonts people make with it belong to them.

Made by [Bright Kumedzro](https://www.brightkumedzro.com) in Accra.
