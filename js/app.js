/* The workbench: dials on the left, a live preview drawn straight from the engine's outlines, and a download
   that writes a real TrueType file. Later phases put the "Ŋlɔ wò ŋkɔ" opening in front of this. */
import { DIALS, DEFAULTS, UPM, buildFont, buildGlyph } from './engine.js';
import { GLYPHS } from './glyphs.js';
import { writeTTF } from './ttf.js';
import { kerning } from './kern.js';
import { ascii, fileBase } from './pack.js';

const $ = (s) => document.querySelector(s);
const params = { ...DEFAULTS };
let cache = new Map();

/* ---------- dials ---------- */
const panel = $('#dials');
for (const [key, d] of Object.entries(DIALS)) {
  const id = `dial-${key}`;
  const row = document.createElement('label');
  row.className = 'dial';
  row.htmlFor = id;
  row.innerHTML = `<span>${d.label}</span><output></output><input id="${id}" type="range" min="${d.min}" max="${d.max}" step="${d.step}" value="${d.value}">`;
  const input = row.querySelector('input'), out = row.querySelector('output');
  const show = () => { out.textContent = key === 'slant' ? `${params[key]}°` : (+params[key]).toFixed(d.step < 1 ? 2 : 0); };
  input.addEventListener('input', () => { params[key] = +input.value; show(); changed(); });
  show();
  panel.append(row);
}
const soft = $('#soft');
soft.addEventListener('change', () => { params.soft = soft.checked; changed(); });
$('#shuffle').addEventListener('click', () => {
  for (const [key, d] of Object.entries(DIALS)) {
    const steps = Math.round((d.max - d.min) / d.step);
    let v = d.min + Math.round(Math.random() * steps) * d.step;
    if (key === 'wobble') v = Math.random() < 0.6 ? 0 : v * 0.6;
    if (key === 'slant') v = Math.random() < 0.7 ? 0 : v;
    params[key] = +v.toFixed(2);
    const input = $(`#dial-${key}`); input.value = params[key]; input.dispatchEvent(new Event('input'));
  }
  params.soft = soft.checked = Math.random() < 0.3;
  params.seed = Math.floor(Math.random() * 1000);
  changed();
});

/* ---------- preview ---------- */
const text = $('#text'), canvas = $('#preview'), grid = $('#grid');
text.addEventListener('input', draw);

function glyph(ch) {
  if (!cache.has(ch)) cache.set(ch, GLYPHS[ch] ? buildGlyph(ch, params) : null);
  return cache.get(ch);
}

function draw() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  c.fillStyle = getComputedStyle(canvas).color;
  const lines = text.value.split('\n');
  // fit the longest line to the width, and all lines to the height
  const widths = lines.map((l) => [...l].reduce((a, ch) => a + (glyph(ch)?.advance ?? 300), 0));
  const lh = 1.15 * UPM;
  const scale = Math.min((w - 48) / Math.max(...widths, 1), (h - 32) / (lines.length * lh), 0.22);
  const top = (h - lines.length * lh * scale) / 2;
  lines.forEach((line, li) => {
    let x = (w - widths[li] * scale) / 2;
    const base = top + (li + 0.78) * lh * scale;
    for (const ch of line) {
      const g = glyph(ch);
      if (g) {
        c.beginPath();
        for (const ct of g.contours) {
          ct.forEach(([px, py], i) => (i ? c.lineTo : c.moveTo).call(c, x + px * scale, base - py * scale));
          c.closePath();
        }
        c.fill('nonzero');
      }
      x += (g?.advance ?? 300) * scale;
    }
  });
}

function drawGrid() {
  grid.textContent = '';
  for (const ch of Object.keys(GLYPHS)) {
    if (ch === ' ') continue;
    const g = glyph(ch);
    const s = 56 / UPM, cell = document.createElement('canvas');
    cell.width = 72 * 2; cell.height = 80 * 2;
    cell.title = ch;
    const c = cell.getContext('2d');
    c.scale(2, 2);
    c.fillStyle = getComputedStyle(grid).color;
    const x = (72 - g.advance * s) / 2, base = 58;
    c.beginPath();
    for (const ct of g.contours) { ct.forEach(([px, py], i) => (i ? c.lineTo : c.moveTo).call(c, x + px * s, base - py * s)); c.closePath(); }
    c.fill('nonzero');
    grid.append(cell);
  }
}

let raf = 0;
function changed() {
  cache = new Map();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => { draw(); drawGrid(); });
}
addEventListener('resize', draw);
addEventListener('themechange', () => { draw(); drawGrid(); });

/* ---------- download ---------- */
$('#download').addEventListener('click', () => {
  const family = ($('#family').value || 'My Ŋlɔ Font').trim();
  const glyphs = buildFont(params);
  const weightClass = Math.round(Math.min(900, Math.max(100, ((params.weight - 40) / 110) * 800 + 100)) / 100) * 100;
  const ttf = writeTTF({ family, psName: ascii(family), kerning: kerning(glyphs, params.slant), designer: $('#designer').value.trim(), glyphs, slant: params.slant, xHeight: params.xh, capHeight: 700, weightClass });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ttf], { type: 'font/ttf' }));
  a.download = `${fileBase(family)}.ttf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});

changed();
