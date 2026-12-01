// Builds tiny hostile fonts for scripts/remix-test.mjs (from the security review's adversarial tests).
// minimal sfnt builder for adversarial tests
export function sfnt(tables, flavor = 0x00010000) {
  const tags = Object.keys(tables).sort();
  const n = tags.length;
  let off = 12 + n * 16;
  const parts = tags.map((t) => { const d = tables[t]; const o = off; off += (d.length + 3) & ~3; return [t, d, o]; });
  const out = new Uint8Array(off), dv = new DataView(out.buffer);
  dv.setUint32(0, flavor); dv.setUint16(4, n);
  parts.forEach(([t, d, o], i) => {
    const r = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[r + k] = t.charCodeAt(k);
    dv.setUint32(r + 8, o); dv.setUint32(r + 12, d.length); out.set(d, o);
  });
  return out.buffer;
}
const B = (n, f) => { const u = new Uint8Array(n); f(new DataView(u.buffer), u); return u; };
export const head = (long = 0) => B(54, (d) => { d.setUint32(12, 0x5f0f3cf5); d.setUint16(18, 1000); d.setInt16(50, long); });
export const hhea = (nhm) => B(36, (d) => { d.setInt16(4, 800); d.setInt16(6, -200); d.setUint16(34, nhm); });
export const maxp = (ng) => B(6, (d) => { d.setUint32(0, 0x5000); d.setUint16(4, ng); });
export const hmtx = (ng) => B(ng * 4, (d) => { for (let i = 0; i < ng; i++) d.setUint16(i * 4, 500); });
// cmap format 4: map a list of [cp, gid]
export function cmap(pairs) {
  const segs = [...pairs.map(([c, g]) => [c, c, (g - c) & 0xffff]), [0xffff, 0xffff, 1]];
  const sc = segs.length, len = 16 + sc * 8;
  return B(4 + 8 + len, (d) => {
    d.setUint16(2, 1); d.setUint16(4, 3); d.setUint16(6, 1); d.setUint32(8, 12);
    const b = 12; d.setUint16(b, 4); d.setUint16(b + 2, len); d.setUint16(b + 6, sc * 2);
    segs.forEach(([s, e, dl], i) => { d.setUint16(b + 14 + i * 2, e); d.setUint16(b + 16 + sc * 2 + i * 2, s); d.setUint16(b + 16 + sc * 4 + i * 2, dl); });
  });
}
export function name(recs) { // recs: [id, string] as pid3 eid1 lang 0x409
  const strs = recs.map(([, s]) => { const u = new Uint8Array(s.length * 2); const d = new DataView(u.buffer); for (let i = 0; i < s.length; i++) d.setUint16(i * 2, s.charCodeAt(i)); return u; });
  const so = 6 + recs.length * 12; let tot = strs.reduce((a, s) => a + s.length, 0);
  return B(so + tot, (d, u) => {
    d.setUint16(2, recs.length); d.setUint16(4, so); let o = 0;
    recs.forEach(([id], i) => { const r = 6 + i * 12; d.setUint16(r, 3); d.setUint16(r + 2, 1); d.setUint16(r + 4, 0x409); d.setUint16(r + 6, id); d.setUint16(r + 8, strs[i].length); d.setUint16(r + 10, o); u.set(strs[i], so + o); o += strs[i].length; });
  });
}
export function os2(fsType = 0) { return B(78, (d) => { d.setUint16(0, 1); d.setUint16(4, 400); d.setUint16(6, 5); d.setUint16(8, fsType); }); }
// glyf + loca (long) from list of glyph byte arrays
export function glyfLoca(glyphs) {
  let off = 0; const offs = [0];
  for (const g of glyphs) { off += (g.length + 3) & ~3; offs.push(off); }
  const glyf = new Uint8Array(off); let p = 0;
  glyphs.forEach((g, i) => { glyf.set(g, offs[i]); });
  const loca = B(offs.length * 4, (d) => offs.forEach((o, i) => d.setUint32(i * 4, o)));
  return { glyf, loca };
}
export const composite = (refs) => B(10 + refs.length * 6, (d) => {
  d.setInt16(0, -1);
  refs.forEach((g, i) => { const r = 10 + i * 6; d.setUint16(r, (i < refs.length - 1 ? 0x20 : 0) | 2); d.setUint16(r + 2, g); d.setInt8(r + 4, 0); d.setInt8(r + 5, 0); });
});
