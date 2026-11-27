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

The fonts you make are yours, free for any use, personal or commercial.

## How it works

Everything runs in the browser. No server, no libraries.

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
| `workbench.html` | Every glyph at once, for checking the engine |

## Develop

```
python -m http.server 5180      # then open http://localhost:5180
npm run check                   # builds 10 extreme fonts and validates them with fontTools
node scripts/stage-shoot.mjs    # drives the opening end to end in headless Chrome
```

`npm run check` needs Python with `fonttools`; the browser scripts need Chrome and `puppeteer-core`.

## Licence

The code is MIT. The fonts people make with it belong to them.

Made by [Bright Kumedzro](https://www.brightkumedzro.com) in Accra.
