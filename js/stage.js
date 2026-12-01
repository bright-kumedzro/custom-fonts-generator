/* The opening: "Ŋlɔ wò ŋkɔ" (write your name). Each letter you type rises as a blob of ink and settles into a
   letter; tap the word (or press Enter) and it melts into a new font. After a couple of remixes the dials and
   the download appear. Letters at rest are drawn as vectors; only moving letters go through the distance fields. */
import { DIALS, DEFAULTS, buildGlyph, buildFont } from './engine.js';
import { GLYPHS } from './glyphs.js';
import { writeTTF } from './ttf.js';
import { EM, CELL, CELL_H, BASE, glyphField, blobField, paint } from './sdf.js';
import { kerning } from './kern.js';
import { setter, card } from './card.js';
import { toWOFF, zip, css, specimen, readme, fileBase, ascii } from './pack.js';
import { track, fontsMade } from './track.js';
import { setupFonts } from './upload.js';

const $ = (s) => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let INK = [244, 244, 245], ACCENT = '#33adff';
function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  const rgb = cs.getPropertyValue('--ink-rgb').split(',').map((n) => +n);
  if (rgb.length === 3 && rgb.every(Number.isFinite)) INK = rgb;
  ACCENT = cs.getPropertyValue('--accent-text').trim() || ACCENT;
}
readTheme();
addEventListener('themechange', readTheme);   // the frame loop picks the new colours up on its next tick
const MAX = 14;

/* ---------- personalities: every remix lands somewhere deliberate ---------- */
const r = (a, b) => a + Math.random() * (b - a);
const PERSONAS = [
  { name: 'Sans', p: () => ({ weight: r(78, 108), width: r(0.95, 1.08), round: 1, contrast: r(0, 0.18), xh: r(500, 540) }) },
  { name: 'Grotesk', p: () => ({ weight: r(92, 132), width: r(1.02, 1.2), round: r(0.15, 0.5), contrast: r(0.05, 0.22), xh: r(520, 560) }) },
  { name: 'Condensed', p: () => ({ weight: r(108, 145), width: r(0.75, 0.84), round: r(0.4, 1), contrast: r(0.1, 0.3), xh: r(520, 570) }) },
  { name: 'Contrast', p: () => ({ weight: r(112, 140), width: r(0.9, 1.05), round: r(0.8, 1), contrast: r(0.55, 0.7), xh: r(470, 510) }) },
  { name: 'Bubble', p: () => ({ weight: r(125, 150), width: r(1.05, 1.25), round: 1, contrast: 0, soft: true, wobble: r(0, 0.25), xh: r(520, 560) }) },
  { name: 'Hand', p: () => ({ weight: r(62, 95), width: r(0.9, 1.05), round: r(0.7, 1), contrast: r(0, 0.15), wobble: r(0.6, 1), soft: Math.random() < 0.5, xh: r(480, 530) }) },
  { name: 'Light', p: () => ({ weight: r(40, 54), width: r(0.95, 1.12), round: r(0.6, 1), contrast: r(0, 0.1), xh: r(490, 530) }) },
  { name: 'Italic', p: () => ({ weight: r(80, 120), width: r(0.85, 1), round: r(0.6, 1), contrast: r(0.1, 0.35), slant: r(8, 12), xh: r(500, 540) }) },
];
let persona = PERSONAS[0];
let font = { ...DEFAULTS, weight: 92, seed: 3 };
function remixParams() {
  let next;
  do next = PERSONAS[Math.floor(Math.random() * PERSONAS.length)]; while (next === persona);
  persona = next;
  return { ...DEFAULTS, ...persona.p(), seed: Math.floor(Math.random() * 1000) };
}

/* ---------- letters ---------- */
const letters = [];      // { ch, g, path, field, x, anim, cv }
let seedN = 0;
// where letters come from: Ŋlɔ's engine, or (in remix mode) a remixed open font, falling back to the engine
// for a letter whose remix hasn't arrived from the worker yet
let mode = 'make', remixGlyph = () => null;
const glyph = (ch, p = font) => (mode === 'remix' && p === font ? remixGlyph(ch) : null) ?? buildGlyph(ch, p);
function toPath(g) {
  const p = new Path2D();
  for (const ct of g.contours) { ct.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); }
  return p;
}
function make(ch) {
  const g = glyph(ch);
  return { ch, g, path: toPath(g), field: null, x: null, anim: null, cv: null, seed: seedN++ * 1.7 };
}
const fieldOf = (l) => (l.field ??= glyphField(l.g));

/* ---------- canvas and layout ---------- */
const cv = $('#stage'), ctx = cv.getContext('2d');
let W = 0, H = 0, dpr = 1, k = 0.2, kTarget = 0.2, cxNow = 0, byNow = 0;
function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  if (!cxNow) { cxNow = W / 2; byNow = H * 0.58; }
  layout(true);
}
addEventListener('resize', resize);

const panelOpen = () => !document.querySelector('#panel').hidden;
const wide = () => W > 700;
const areaW = () => (panelOpen() && wide() ? W - 344 : W);
const baseY = () => (panelOpen() && !wide() ? H * 0.27 : H * 0.58);
let set = null;   // the current font's kerning and glyph setter
function layout(snap = false) {
  const live = letters.filter((l) => !l.dying);
  set ??= setter(font, (ch) => glyph(ch));
  const kx = live.map((l, i) => (i ? set.kern(live[i - 1].ch, l.ch) : 0));
  const total = live.reduce((a, l, i) => a + l.g.advance + kx[i], 0) || 1;
  kTarget = Math.min((areaW() * 0.84) / total, ((panelOpen() && !wide() ? H * 0.22 : H * 0.36)) / 1000, 0.34);
  let x = -total / 2;
  live.forEach((l, i) => { x += kx[i]; l.tx = x + l.g.advance / 2; x += l.g.advance; if (l.x === null || snap) l.x = l.tx; });
  if (snap || reduce) k = kTarget;
}

/* ---------- typing ---------- */
const input = $('#type');
let text = '';
input.addEventListener('input', () => {
  const clean = [...input.value].filter((c) => GLYPHS[c] && c.length === 1 && !/[̀-ͯ]/.test(c)).slice(0, MAX).join('');
  if (clean !== input.value) input.value = clean;
  const old = [...text], neu = [...clean];
  let p = 0;
  while (p < old.length && p < neu.length && old[p] === neu[p]) p++;
  const live = letters.filter((l) => !l.dying);
  for (const l of live.slice(p)) melt(l);
  const now = performance.now();
  neu.slice(p).forEach((ch, i) => {
    const l = make(ch);
    l.anim = reduce ? null : { kind: 'spawn', t0: now + i * 70, dur: 950 };
    const at = letters.indexOf(live[p + i]);
    letters.splice(at < 0 ? letters.length : at, 0, l);
  });
  if (clean.trim() && !text.trim()) track('type');
  text = clean;
  layout();
  stageChanged();
});
function melt(l) {
  l.dying = true;
  l.anim = reduce ? null : { kind: 'melt', t0: performance.now(), dur: 420 };
  if (reduce) letters.splice(letters.indexOf(l), 1);
}

/* ---------- remix ---------- */
let remixes = 0;
function remix() {
  const live = letters.filter((l) => !l.dying);
  if (!live.length) return;
  mode = 'make'; panel.dataset.mode = 'make'; $('#matched').hidden = true;
  font = remixParams();
  morphAll();
  remixes++;
  track('remix');
  syncDials();
  stageChanged();
  announce(`New font: ${persona.name}`);
}
// every letter melts from what it is into the current font
function morphAll() {
  const live = letters.filter((l) => !l.dying);
  set = null;
  const now = performance.now();
  live.forEach((l, i) => {
    const from = fieldOf(l), g = glyph(l.ch);
    l.g = g; l.path = toPath(g); l.field = null;
    l.anim = reduce ? null : { kind: 'morph', t0: now + i * 55, dur: 720, from };
  });
  layout();
}
cv.addEventListener('click', () => { input.focus(); if (text.trim()) remix(); });
input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); remix(); } });
$('#remix').addEventListener('click', remix);

/* ---------- drawing ---------- */
const img = new ImageData(CELL, CELL_H);
const blob = new Float32Array(CELL * CELL_H);
const ease = (u) => 1 - (1 - u) ** 3;
const clamp = (v) => Math.max(0, Math.min(1, v));

function frame(now) {
  k += (kTarget - k) * 0.12;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  cxNow += (areaW() / 2 - cxNow) * (reduce ? 1 : 0.14); byNow += (baseY() - byNow) * (reduce ? 1 : 0.14);
  const cx = cxNow, by = byNow, t = now / 1000;

  // the prompt, until the first letter arrives
  promptAlpha += ((letters.length ? 0 : 1) - promptAlpha) * 0.08;
  if (promptAlpha > 0.01) drawPrompt(cx, by, promptAlpha);

  ctx.fillStyle = `rgb(${INK})`;
  for (const l of [...letters]) {
    l.x += (l.tx - l.x) * (reduce ? 1 : 0.16);
    const sx = cx + l.x * k;
    const a = l.anim;
    const u = a ? clamp((now - a.t0) / a.dur) : 1;
    if (a && now < a.t0 && a.kind !== 'melt') { if (a.kind === 'morph') drawCell(sx, by, a.from, a.from, 0, 0, t, l); continue; }
    if (!a || (u >= 1 && a.kind !== 'melt')) { l.anim = null; drawVector(l, sx, by); continue; }
    if (a.kind === 'spawn') {
      const xr = (font.xh / 1000) * EM, gy = BASE - xr / 2, r0 = EM * (l.ch === l.ch.toLowerCase() ? 0.2 : 0.27);
      if (u < 0.36) {
        const v = ease(u / 0.36), wobT = t + l.seed;
        blobField(blob, CELL / 2, BASE + 70 - (70 + xr / 2) * v, Math.max(2, r0 * v), wobT, l.seed);
        drawCell(sx, by, blob, blob, 0, 0, t, l);
      } else {
        blobField(blob, CELL / 2, gy, r0, t + l.seed, l.seed);
        const v = ease((u - 0.36) / 0.64);
        drawCell(sx, by, blob, fieldOf(l), v, 3.5 * (1 - v), t, l);
      }
    } else if (a.kind === 'morph') {
      const v = ease(u);
      drawCell(sx, by, a.from, fieldOf(l), v, 4.5 * Math.sin(Math.PI * v), t, l);
    } else if (a.kind === 'melt') {
      if (u >= 1) { letters.splice(letters.indexOf(l), 1); continue; }
      const xr = (font.xh / 1000) * EM;
      blobField(blob, CELL / 2, BASE - xr / 2 + 90 * u * u, EM * 0.2 * (1 - u), t + l.seed, l.seed);
      drawCell(sx, by, fieldOf(l), blob, ease(u), 3 * Math.sin(Math.PI * u), t, l);
    }
  }
  drawCaret(cx, by, now);
  requestAnimationFrame(frame);
}

function drawVector(l, sx, by) {
  if (!l.g.contours.length) return;
  ctx.save();
  ctx.translate(sx - (l.g.advance / 2) * k, by);
  ctx.scale(k, -k);
  ctx.fill(l.path, 'nonzero');
  ctx.restore();
}

function drawCell(sx, by, fa, fb, v, ripple, t, l) {
  l.cv ??= new OffscreenCanvas(CELL, CELL_H);
  l.cv.getContext('2d').putImageData(paint(img, fa, fb, v, ripple, t, INK), 0, 0);
  const s = (k * 1000) / EM;
  ctx.drawImage(l.cv, sx - (CELL / 2) * s, by - BASE * s, CELL * s, CELL_H * s);
}

let promptAlpha = 1, promptPaths = null;
function drawPrompt(cx, by, alpha) {
  if (!promptPaths) {
    const p = { ...DEFAULTS, weight: 70 };
    promptPaths = [...'Ŋlɔ wò ŋkɔ'].map((ch) => { const g = buildGlyph(ch, p); return { g, path: toPath(g) }; });
  }
  const total = promptPaths.reduce((a, q) => a + q.g.advance, 0);
  const s = Math.min((W * 0.8) / total, (H * 0.26) / 1000);
  let x = cx - (total * s) / 2;
  ctx.fillStyle = `rgba(${INK},${0.16 * alpha})`;
  for (const q of promptPaths) {
    ctx.save(); ctx.translate(x, by); ctx.scale(s, -s); ctx.fill(q.path, 'nonzero'); ctx.restore();
    x += q.g.advance * s;
  }
  $('#hint').style.opacity = letters.length ? 0 : alpha;
}

function drawCaret(cx, by, now) {
  if (document.activeElement !== input) return;
  const live = letters.filter((l) => !l.dying);
  const last = live[live.length - 1];
  const x = last ? cx + (last.x + last.g.advance / 2) * k + 6 : cx;
  if (Math.floor(now / 530) % 2) return;
  ctx.fillStyle = ACCENT;
  const h = 700 * (last ? k : Math.min((W * 0.8) / 4000, (H * 0.26) / 1000));
  ctx.fillRect(x, by - h, 3, h);
}

/* ---------- the bar: hints, then the dials and the download ---------- */
function stageChanged() {
  const has = text.trim().length > 0;
  $('#nudge').hidden = !has || remixes >= 2;
  $('#nudge').textContent = remixes === 0 ? 'Tap your name, or press Enter, to give it a new font.' : 'Again! Each tap is a new font.';
  $('#actions').hidden = !has || remixes < 2;
  $('#fromfont').hidden = !$('#actions').hidden;
  cv.setAttribute('aria-label', has ? `Your name, "${text}", in a ${persona.name.toLowerCase()} font` : 'Write your name');
}
const live = $('#live');
function announce(s) { live.textContent = s; }

const panel = $('#panel');
$('#tune').addEventListener('click', () => openView('tune'));
function openView(view) { panel.hidden = false; panel.dataset.view = view; panel.scrollTop = 0; layout(); }
$('#keep').addEventListener('click', () => {
  panel.hidden = false; panel.dataset.view = 'keep'; panel.scrollTop = 0;
  const first = text.trim().split(/\s+/)[0] || 'My';
  const fam = $('#family');
  if (!fam.dataset.touched || fam.dataset.mode !== mode) { fam.value = `${first} ${persona.name}`; delete fam.dataset.touched; fam.dataset.mode = mode; }
  fam.dispatchEvent(new CustomEvent('check'));
  const des = $('#designer');
  if (!des.dataset.touched) des.value = text.trim();
  layout();
});
$('#close').addEventListener('click', () => { panel.hidden = true; layout(); input.focus(); });
// while a sheet is open, the feedback widget's launcher hides (see the --feedback-launcher rule in index.html)
new MutationObserver(() => document.documentElement.classList.toggle('sheet-open', !panel.hidden)).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
for (const id of ['family', 'designer']) $(`#${id}`).addEventListener('input', (e) => { e.target.dataset.touched = '1'; });

const dials = $('#dials');
for (const [key, d] of Object.entries(DIALS)) {
  const row = document.createElement('label');
  row.className = 'dial';
  row.innerHTML = `<span>${d.label}</span><input type="range" min="${d.min}" max="${d.max}" step="${d.step}" data-key="${key}">`;
  row.querySelector('input').addEventListener('input', (e) => { font[key] = +e.target.value; refont(); });
  dials.append(row);
}
const soft = $('#soft');
soft.addEventListener('change', () => { font.soft = soft.checked; refont(); });
function syncDials() {
  for (const el of dials.querySelectorAll('input')) el.value = font[el.dataset.key];
  soft.checked = !!font.soft;
}
// a dial moved: redraw at once (no morph), so dragging feels direct
function refont() {
  set = null;
  for (const l of letters) if (!l.dying) { l.g = glyph(l.ch); l.path = toPath(l.g); l.field = null; l.anim = null; }
  layout();
}

/* ---------- keep: the bundle, the bare .ttf, the share card ---------- */
function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function fontFile() {
  const family = ($('#family').value || 'My Ŋlɔ Font').trim(), designer = $('#designer').value.trim();
  const glyphs = buildFont(font);
  const weightClass = Math.round(Math.min(900, Math.max(100, ((font.weight - 40) / 110) * 800 + 100)) / 100) * 100;
  const ttf = writeTTF({ family, psName: ascii(family), designer, glyphs, kerning: kerning(glyphs, font.slant), slant: font.slant, xHeight: font.xh, capHeight: 700, weightClass });
  return { family, designer, base: fileBase(family), ttf, weightClass };
}
async function busy(btn, label, fn) {
  const was = btn.textContent; btn.disabled = true; btn.textContent = label;
  await new Promise((r) => setTimeout(r, 30));   // let the label paint before the work
  try { await fn(); } finally { btn.disabled = false; btn.textContent = was; }
}
$('#download').addEventListener('click', (e) => busy(e.currentTarget, 'Making your font…', async () => {
  if (mode === 'remix') return fonts.download('zip');
  const { family, designer, base, ttf, weightClass } = fontFile();
  const woff = await toWOFF(ttf);
  const z = zip([
    { name: `${base}/${base}.ttf`, data: new Uint8Array(ttf) },
    { name: `${base}/${base}.woff`, data: woff },
    { name: `${base}/${base}.css`, data: css(family, base, weightClass, font.slant > 0) },
    { name: `${base}/specimen.html`, data: specimen(family, designer, base) },
    { name: `${base}/README.txt`, data: readme(family, designer, base) },
  ]);
  save(new Blob([z], { type: 'application/zip' }), `${base}.zip`);
  track('download');
  announce(`${family} downloaded`);
}));
$('#ttf').addEventListener('click', (e) => busy(e.currentTarget, 'Making…', async () => {
  if (mode === 'remix') return fonts.download('ttf');
  const { family, base, ttf } = fontFile();
  save(new Blob([ttf], { type: 'font/ttf' }), `${base}.ttf`);
  track('ttf');
  announce(`${family}.ttf downloaded`);
}));
$('#share').addEventListener('click', (e) => busy(e.currentTarget, 'Drawing…', async () => {
  const family = ($('#family').value || 'My Ŋlɔ Font').trim(), base = fileBase(family);
  const png = await card(font, { name: text.trim() || 'Ŋlɔ', family, glyph: mode === 'remix' ? (ch) => glyph(ch) : undefined });
  const file = new File([png], `${base}.png`, { type: 'image/png' });
  // ?ref=share lets the counter see how many visits come from people sharing their fonts
  const shareText = `I made a font from my name: ${family}. Make yours at https://fonts.brightkumedzro.com/?ref=share`;
  track('share');
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text: shareText }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  save(png, file.name);
}));

/* ---------- starting from a font someone picks: match its feel, or remix it (js/upload.js) ---------- */
const SAMPLE = 'Akwaaba';
function ensureText() {
  if (text.trim()) return;
  input.value = SAMPLE;
  input.dispatchEvent(new Event('input'));
}
const fonts = setupFonts({
  openView, announce, save, busy,
  text: () => text,
  first: () => text.trim().split(/\s+/)[0] || 'My',
  isRemix: () => mode === 'remix',
  // Match the feel: the measured dials, drawn by Ŋlɔ's own engine
  match(dials) {
    ensureText();
    mode = 'make'; panel.dataset.mode = 'make';
    persona = { name: 'Match' };
    font = { ...DEFAULTS, ...dials, seed: Math.floor(Math.random() * 1000) };
    morphAll();
    remixes = Math.max(remixes, 2);
    syncDials(); stageChanged();
  },
  // Remix: letters come from the worker's transformed outlines
  remix(getGlyph, dials) {
    ensureText();
    mode = 'remix'; panel.dataset.mode = 'remix';
    remixGlyph = getGlyph;
    persona = { name: 'Remix' };
    font = { ...DEFAULTS, ...dials };   // the matched dials draw any letter the remix hasn't delivered yet
    morphAll();
    remixes = Math.max(remixes, 2);
    stageChanged();
  },
  refresh: () => { if (mode === 'remix') refont(); },
  leaveRemix() {
    if (mode !== 'remix') return;
    mode = 'make'; panel.dataset.mode = 'make'; persona = { name: 'Match' };
    morphAll(); syncDials(); stageChanged();
  },
});
$('#fromfont').addEventListener('click', () => openView('font'));
$('#fromfont2').addEventListener('click', () => openView('font'));

syncDials();
resize();
stageChanged();
track('visit');
// the public count, once it's big enough to be worth showing
fontsMade().then((n) => {
  if (n < 100) return;
  const el = $('#made');
  el.textContent = `${n.toLocaleString('en')} fonts made so far`;
  el.hidden = false;
});
input.focus({ preventScroll: true });
requestAnimationFrame(frame);
