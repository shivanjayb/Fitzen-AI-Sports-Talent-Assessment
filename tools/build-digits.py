"""Builds apps/web/src/x/digits.woff2: the numerals of Doto (SIL OFL 1.1) at one weight, with punctuation
one dot wide so 71.3, 10,181 and 6:42 stay compact.
Run: npm pack @fontsource-variable/doto, unpack it, pip install fonttools brotli, then
python3 tools/build-digits.py <package>/files/doto-latin-wght-normal.woff2"""
import sys

from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

# Column and row of every dot, then the number of columns to advance.
DOTS = {'.': ([(0, 0)], 2.2), ',': ([(0, 0), (0, -1)], 2.2), ':': ([(0, 1), (0, 4)], 2.2),
        '−': ([(0, 3), (1, 3), (2, 3)], 4), '-': ([(0, 3), (1, 3), (2, 3)], 4), '–': ([(0, 3), (1, 3), (2, 3)], 4)}

font = instantiateVariableFont(TTFont(sys.argv[1]), {'wght': 900})
options = subset.Options(flavor='woff2', layout_features=[], name_IDs=[0, 1, 2, 13, 14], notdef_outline=False)
cut = subset.Subsetter(options)
cut.populate(text='0123456789+/—' + ''.join(DOTS))
cut.subset(font)
cmap = font.getBestCmap()
for char, (dots, columns) in DOTS.items():
    pen = TTGlyphPen(None)
    for c, r in dots:
        x, y = c * 100 + 5, r * 100 + 5
        pen.moveTo((x, y)); pen.lineTo((x, y + 90)); pen.lineTo((x + 90, y + 90)); pen.lineTo((x + 90, y)); pen.closePath()
    font['glyf'][cmap[ord(char)]] = pen.glyph()
    font['hmtx'][cmap[ord(char)]] = (int(columns * 100), 5)
font.flavor = 'woff2'
font.save('apps/web/src/x/digits.woff2')
