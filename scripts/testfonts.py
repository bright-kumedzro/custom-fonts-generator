"""Makes the test fonts for "Match the feel" and "Remix an open font" in scripts/testfonts/ (git-ignored).

Noto Sans JP (SIL OFL 1.1) comes from the official google/fonts repo, which only ships the variable font, so
static Regular and Bold are cut from it with fontTools' instancer. Then a few synthetic fonts for the refusal
and error paths:
  Closed-Test.ttf     Latin subset, renamed, licence text "All rights reserved", fsType = restricted (must be refused)
  NoLicence-Test.ttf  Latin subset, renamed, no licence in the name table at all (must be refused: not clearly open)
  OpenCFF-Test.otf    Latin subset as CFF outlines, OFL, Reserved Font Name "Kente" (tests the CFF reader)
  OpenWOFF-Test.woff  the same Latin subset as a WOFF 1.0 file
  Broken.ttf          a TrueType header whose tables point past the end of the file
  Fake.woff2          a WOFF2 signature (Ŋlɔ asks for the .ttf/.otf instead)

python -P scripts/testfonts.py        (run from the repo root; -P keeps the data folder off the import path)"""
import pathlib, sys, urllib.request
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.fontBuilder import FontBuilder

root = pathlib.Path(__file__).resolve().parent / 'testfonts'
root.mkdir(exist_ok=True)
SRC = 'https://github.com/google/fonts/raw/main/ofl/notosansjp/'
vf = root / 'NotoSansJP-VF.ttf'
if not vf.exists():
    urllib.request.urlretrieve(SRC + 'NotoSansJP%5Bwght%5D.ttf', vf)
if not (root / 'OFL.txt').exists():
    urllib.request.urlretrieve(SRC + 'OFL.txt', root / 'OFL.txt')

for wght, style in [(400, 'Regular'), (700, 'Bold')]:
    out = root / f'NotoSansJP-{style}.ttf'
    if out.exists(): continue
    f = TTFont(vf)
    inst = instancer.instantiateVariableFont(f, {'wght': wght}, updateFontNames=False)
    inst['OS/2'].usWeightClass = wght
    # the variable font's default (and so its names) is Thin: name the static cut after its real weight
    names = {1: 'Noto Sans JP', 2: style, 4: f'Noto Sans JP {style}', 6: f'NotoSansJP-{style}', 16: 'Noto Sans JP', 17: style}
    if style == 'Regular': names[4] = 'Noto Sans JP'
    for rec in inst['name'].names:
        if rec.nameID in names: rec.string = names[rec.nameID]
    inst.save(out)
    print('wrote', out.name, out.stat().st_size)


def latin_subset(path):
    f = TTFont(path)
    opts = subset.Options(); opts.name_IDs = ['*']; opts.layout_features = []; opts.notdef_outline = True
    s = subset.Subsetter(opts)
    s.populate(unicodes=list(range(0x20, 0x7F)) + [0xE9, 0xF3, 0x2019])
    s.subset(f)
    return f

def rename(f, family, copyright, licence, url):
    name = f['name']
    for rec in list(name.names):
        if rec.nameID in (13, 14, 16, 17, 7, 8, 9, 11, 12): name.removeNames(nameID=rec.nameID)
    for pid, eid, lid in [(3, 1, 0x409), (1, 0, 0)]:
        name.setName(copyright, 0, pid, eid, lid)
        name.setName(family, 1, pid, eid, lid)
        name.setName('Regular', 2, pid, eid, lid)
        name.setName(family, 4, pid, eid, lid)
        name.setName(family.replace(' ', '') + '-Regular', 6, pid, eid, lid)
        if licence: name.setName(licence, 13, pid, eid, lid)
        if url: name.setName(url, 14, pid, eid, lid)

reg = root / 'NotoSansJP-Regular.ttf'

f = latin_subset(reg)
rename(f, 'Closed Test', 'Copyright 2026 Example Foundry. All rights reserved.', 'All rights reserved. You may not modify this font.', 'https://example.com/eula')
f['OS/2'].fsType = 0x0002
f.save(root / 'Closed-Test.ttf')

f = latin_subset(reg)
rename(f, 'NoLicence Test', 'Copyright 2026 Example Foundry.', None, None)
f['OS/2'].fsType = 0
f.save(root / 'NoLicence-Test.ttf')

f = latin_subset(reg)
rename(f, 'Kente Open', "Copyright 2026 Example Foundry, with Reserved Font Name 'Kente'.",
       'This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org',
       'https://openfontlicense.org')
f.flavor = 'woff'
f.save(root / 'OpenWOFF-Test.woff')

# the same subset with CFF outlines, built from the TrueType glyphs (quadratics become cubics)
f = latin_subset(reg)
rename(f, 'Kente Open', "Copyright 2026 Example Foundry, with Reserved Font Name 'Kente'.",
       'This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org',
       'https://openfontlicense.org')
order = f.getGlyphOrder(); gs = f.getGlyphSet(); cmap = f.getBestCmap()
fb = FontBuilder(f['head'].unitsPerEm, isTTF=False)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(cmap)
charstrings = {}
for g in order:
    pen = T2CharStringPen(f['hmtx'][g][0], gs)
    gs[g].draw(pen)
    charstrings[g] = pen.getCharString()
fb.setupCFF('KenteOpen-Regular', {'FullName': 'Kente Open'}, charstrings, {})
fb.setupHorizontalMetrics({g: f['hmtx'][g] for g in order})
fb.setupHorizontalHeader(ascent=f['hhea'].ascent, descent=f['hhea'].descent)
fb.setupNameTable({'copyright': "Copyright 2026 Example Foundry, with Reserved Font Name 'Kente'.", 'familyName': 'Kente Open', 'styleName': 'Regular',
                   'licenseDescription': 'This Font Software is licensed under the SIL Open Font License, Version 1.1.', 'licenseInfoURL': 'https://openfontlicense.org'})
fb.setupOS2(sTypoAscender=880, sTypoDescender=-120, usWinAscent=1160, usWinDescent=288, sxHeight=f['OS/2'].sxHeight, sCapHeight=f['OS/2'].sCapHeight, fsType=0)
fb.setupPost()
fb.save(root / 'OpenCFF-Test.otf')

# broken: a real header and directory, but every table offset points past the end
b = bytearray(reg.read_bytes()[:4096])
n = int.from_bytes(b[4:6], 'big')
for i in range(n):
    r = 12 + i * 16 + 8
    b[r:r + 4] = (0x7FFFFF00).to_bytes(4, 'big')
(root / 'Broken.ttf').write_bytes(bytes(b))
(root / 'Fake.woff2').write_bytes(b'wOF2' + bytes(200))
for p in sorted(root.iterdir()): print(f'{p.name:28} {p.stat().st_size:>10}')
