// WCAG contrast for the theme token pairs in theme.css. node scripts/contrast.mjs
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const L = (h) => { const n = parseInt(h.slice(1), 16); return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
const cr = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const T = {
  light: { bg: '#ffffff', panel: '#f5f5f4', ink: '#161616', soft: '#5c5c5c', faint: '#6f6f6f', accent: '#0099ff', focus: '#0071bd', at: '#0071bd', ls: '#878787', on: '#ffffff', s2: '#f5f5f4', well: '#f5f5f4', input: '#ffffff' },
  dark:  { bg: '#0c0c0c', panel: '#151517', ink: '#f4f4f5', soft: '#a1a1aa', faint: '#6b6b74', accent: '#33adff', focus: '#33adff', at: '#33adff', ls: '#26262a', on: '#0c0c0c', s2: '#1b1b1e', well: '#111113', input: '#0f0f11' },
};
for (const [name, t] of Object.entries(T)) {
  console.log(`\n${name}`);
  const rows = [
    ['ink on bg (body)', t.ink, t.bg, 4.5], ['ink on panel', t.ink, t.panel, 4.5], ['ink on button', t.ink, t.s2, 4.5],
    ['ink on well (canvas letters)', t.ink, t.well, 4.5], ['on-ink on ink (primary button)', t.on, t.ink, 4.5],
    ['soft on bg', t.soft, t.bg, 4.5], ['soft on panel', t.soft, t.panel, 4.5], ['faint on bg (footer)', t.faint, t.bg, 4.5],
    ['accent-text on bg (links)', t.at, t.bg, 4.5], ['accent-text on panel', t.at, t.panel, 4.5],
    ['focus ring on bg (UI)', t.focus, t.bg, 3], ['focus ring on panel (UI)', t.focus, t.panel, 3], ['accent fill on bg (bars, caret)', t.accent, t.bg, 3],
    ['input border on input (UI)', t.ls, t.input, 3], ['input border on panel (UI)', t.ls, t.panel, 3],
  ];
  for (const [l, f, b, min] of rows) { const r = cr(f, b); console.log(`  ${r >= min ? 'PASS' : 'FAIL'} ${r.toFixed(2).padStart(5)}:1 (>=${min})  ${l}`); }
}
