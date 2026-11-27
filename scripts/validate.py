"""Checks every .ttf in a folder with fontTools: it must parse, round-trip, map every character, and each
glyph's bounds and metrics must agree with its outline. Usage: python scripts/validate.py out"""
import io, sys, pathlib, math
sys.stdout.reconfigure(encoding="utf-8")
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen

bad = 0
for path in sorted(pathlib.Path(sys.argv[1]).glob('*.ttf')):
    problems = []
    f = TTFont(str(path))
    for tag in ['head', 'hhea', 'maxp', 'OS/2', 'hmtx', 'cmap', 'loca', 'glyf', 'name', 'post']:
        if tag not in f: problems.append(f'missing {tag}')
    buf = io.BytesIO(); f.save(buf); buf.seek(0); TTFont(buf)  # full decompile + recompile round trip
    gs = f.getGlyphSet(); cmap = f.getBestCmap(); glyf = f['glyf']
    for code, gname in cmap.items():
        g = glyf[gname]
        if g.numberOfContours == 0: continue
        bp = BoundsPen(gs); gs[gname].draw(bp)
        bb = tuple(round(v) for v in bp.bounds)
        if bb != (g.xMin, g.yMin, g.xMax, g.yMax): problems.append(f'{chr(code)} bbox {bb} vs header {(g.xMin, g.yMin, g.xMax, g.yMax)}')
        adv, lsb = f['hmtx'][gname]
        if lsb != g.xMin: problems.append(f'{chr(code)} lsb {lsb} != xMin {g.xMin}')
        # italics lean past their advance by design: allow the slant's overhang at the cap height
        lean = abs(math.tan(math.radians(f['post'].italicAngle))) * 760
        if adv > 0 and g.xMax > adv + lean: problems.append(f'{chr(code)} ink past advance ({g.xMax} > {adv})')
    if 'kern' in f:
        kt = f['kern'].kernTables[0].kernTable
        if any(abs(v) > 400 for v in kt.values()): problems.append('a kern value is over 400 units')
    name = f['name'].getDebugName(4)
    print(f"{path.name}: {name}, {len(cmap)} chars, {f['maxp'].numGlyphs} glyphs, {len(f['kern'].kernTables[0].kernTable) if 'kern' in f else 0} kerns" + (' OK' if not problems else ''))
    for p in problems: print('   ', p)
    bad += bool(problems)
sys.exit(1 if bad else 0)
