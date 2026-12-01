"""Checks every .ttf in a folder with fontTools: it must parse, round-trip, map every character, and each
glyph's bounds and metrics must agree with its outline.
Usage: python scripts/validate.py out            (fonts drawn by Ŋlɔ's engine)
       python scripts/validate.py out/remix --remix   (remixes of real fonts, see below)

With --remix, the engine's "no ink past the advance" rule is skipped (real fonts overhang on purpose: f, î), and
instead every glyph must be free of self-intersecting or crossing contours (remixes are written as clean,
non-overlapping outlines, so a crossing means a broken offset), the Ghanaian letters must be mapped, and no
contour may wind the wrong way round (outer contours clockwise)."""
import io, sys, pathlib, math
sys.stdout.reconfigure(encoding="utf-8")
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen

REMIX = '--remix' in sys.argv
GHANA = 'ƐɛƆɔŊŋƉɖƲʋƔɣƑƒ'

def contours_of(glyph, glyf):
    coords, ends, flags = glyph.getCoordinates(glyf)
    out, s = [], 0
    for e in ends:
        out.append([tuple(coords[i]) for i in range(s, e + 1)]); s = e + 1
    return out

def crossings(cs):
    """count proper crossings between any two edges of a glyph (shared endpoints don't count)"""
    segs = []
    for c in cs:
        for i in range(len(c)):
            a, b = c[i], c[(i + 1) % len(c)]
            if a != b: segs.append((min(a[0], b[0]), max(a[0], b[0]), min(a[1], b[1]), max(a[1], b[1]), a, b))
    segs.sort(key=lambda s: s[0])
    n, hits = 0, 0
    for i, s in enumerate(segs):
        for t in segs[i + 1:]:
            if t[0] > s[1]: break
            if t[3] < s[2] or t[2] > s[3]: continue
            a, b, c, d = s[4], s[5], t[4], t[5]
            if a in (c, d) or b in (c, d): continue
            def orient(p, q, r): return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
            o1, o2, o3, o4 = orient(a, b, c), orient(a, b, d), orient(c, d, a), orient(c, d, b)
            if o1 * o2 < 0 and o3 * o4 < 0: hits += 1
    return hits

def area(c): return sum(c[i][0] * c[(i + 1) % len(c)][1] - c[(i + 1) % len(c)][0] * c[i][1] for i in range(len(c))) / 2

bad = 0
for path in sorted(pathlib.Path([a for a in sys.argv[1:] if not a.startswith('--')][0]).glob('*.ttf')):
    problems = []
    f = TTFont(str(path))
    for tag in ['head', 'hhea', 'maxp', 'OS/2', 'hmtx', 'cmap', 'loca', 'glyf', 'name', 'post']:
        if tag not in f: problems.append(f'missing {tag}')
    buf = io.BytesIO(); f.save(buf); buf.seek(0); TTFont(buf)  # full decompile + recompile round trip
    gs = f.getGlyphSet(); cmap = f.getBestCmap(); glyf = f['glyf']
    crossed = []
    for code, gname in cmap.items():
        g = glyf[gname]
        if g.numberOfContours == 0: continue
        bp = BoundsPen(gs); gs[gname].draw(bp)
        bb = tuple(round(v) for v in bp.bounds)
        if bb != (g.xMin, g.yMin, g.xMax, g.yMax): problems.append(f'{chr(code)} bbox {bb} vs header {(g.xMin, g.yMin, g.xMax, g.yMax)}')
        adv, lsb = f['hmtx'][gname]
        if lsb != g.xMin: problems.append(f'{chr(code)} lsb {lsb} != xMin {g.xMin}')
        if REMIX:
            cs = contours_of(g, glyf)
            if crossings(cs): crossed.append(chr(code))
            # the biggest contour is an outer one: TrueType winds those clockwise (negative area, y up)
            if cs and area(max(cs, key=lambda c: abs(area(c)))) > 0: problems.append(f'{chr(code)} outer contour winds anticlockwise')
        else:
            # italics lean past their advance by design: allow the slant's overhang at the cap height
            lean = abs(math.tan(math.radians(f['post'].italicAngle))) * 760
            if adv > 0 and g.xMax > adv + lean: problems.append(f'{chr(code)} ink past advance ({g.xMax} > {adv})')
    if crossed: problems.append(f'contours cross in: {"".join(crossed)}')
    if REMIX:
        missing = [c for c in GHANA if ord(c) not in cmap]
        if missing: problems.append(f'missing Ghanaian letters: {"".join(missing)}')
    if 'kern' in f:
        kt = f['kern'].kernTables[0].kernTable
        if any(abs(v) > 400 for v in kt.values()): problems.append('a kern value is over 400 units')
    name = f['name'].getDebugName(4)
    print(f"{path.name}: {name}, {len(cmap)} chars, {f['maxp'].numGlyphs} glyphs, {len(f['kern'].kernTables[0].kernTable) if 'kern' in f else 0} kerns" + (' OK' if not problems else ''))
    for p in problems: print('   ', p)
    bad += bool(problems)
sys.exit(1 if bad else 0)
