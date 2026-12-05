"""Palette checks for notes.md section 7: WCAG contrast and CIELAB distance to the reserved HUD/gate colours."""
import math
import layout as L

def lin(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def rgb(h):
    h = h.lstrip('#'); return [int(h[i:i + 2], 16) for i in (0, 2, 4)]

def lum(h):
    r, g, b = (lin(v) for v in rgb(h)); return 0.2126 * r + 0.7152 * g + 0.0722 * b

def cr(a, b):
    la, lb = lum(a), lum(b); return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)

def lab(h):
    r, g, b = (lin(v) for v in rgb(h))
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    y = (0.2126 * r + 0.7152 * g + 0.0722 * b)
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    f = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    fx, fy, fz = f(x), f(y), f(z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)

def de(a, b):
    return math.dist(lab(a), lab(b))

def hue(h):
    _, a, b = lab(h); return math.degrees(math.atan2(b, a)) % 360

def dh(a, b):
    d = abs(hue(a) - hue(b)) % 360; return min(d, 360 - d)

RES = {'gate orange': '#FF4D1A', 'gate green': '#3DDC97', 'trick magenta': '#FF2BD6', 'trick cyan': '#00F0FF',
       'next gate white': '#FFFFFF', 'beacon': '#AAFFFF', 'edge lines': '#F2F0EA', 'ghost slot 1': '#FF3DF2',
       'ghost slot 2': '#9DFF3D', 'ghost slot 3': '#FFD23D', 'ghost slot 4': '#8A7DFF', 'own ghost': '#00E5FF',
       'secret-gap toast': '#FFD400', 'LAND NOW': '#FF3B2F'}
SKY = {'sky zenith': '#3F7FD8', 'sky mid': '#7DB3EE', 'sky horizon': '#DCEBF8'}
GROUND = {k: L.PAL[k] for k in ('cobalt', 'skyblue', 'lilac', 'stripe')}
out = []
w = out.append
w('| Colour | Hex | L* | Nearest reserved colour (dE) | dE to gate orange | dE to gate green |')
w('|---|---|---|---|---|---|')
for k, v in L.PAL.items():
    ds = {n: de(v, h) for n, h in RES.items()}
    nn = min(ds, key=ds.get)
    w(f"| {k} | `{v}` | {lab(v)[0]:.0f} | {nn} ({ds[nn]:.0f}) | {de(v, RES['gate orange']):.0f} | {de(v, RES['gate green']):.0f} |")
w('')
w('Gates over the ground and sky (WCAG contrast ratio / CIELAB dE):')
w('')
w('| Behind the gate | Orange ring | Green ring | White next gate |')
w('|---|---|---|---|')
for k, v in {**GROUND, **SKY, 'tree line (canopy)': L.PAL['canopy'], 'hedge': L.PAL['hedge']}.items():
    w(f"| {k} `{v}` | {cr(RES['gate orange'], v):.1f} / {de(RES['gate orange'], v):.0f} | {cr(RES['gate green'], v):.1f} / {de(RES['gate green'], v):.0f} | {cr('#FFFFFF', v):.1f} / {de('#FFFFFF', v):.0f} |")
w('')
w('Structure colours against backgrounds (contrast ratio):')
w('')
BACK = {**SKY, **GROUND, 'tree line': L.PAL['canopy']}
w('| Part | ' + ' | '.join(BACK) + ' |')
w('|---|' + '---|' * len(BACK))
for k in ('navy', 'butter', 'violet', 'ruby', 'steel', 'lime', 'sage', 'pink'):
    v = L.PAL[k]
    w(f'| {k} | ' + ' | '.join(f'{cr(v, b):.1f}' for b in BACK.values()) + ' |')
w('')
w('Colours actually on thin flyable boxes (two sides <= 0.25 m, long side >= 0.5 m), from layout.py, against backgrounds:')
w('')
thin = {}
for b in L.BOXES:
    if b['kind'] != 'box':
        continue
    d = sorted(b['max'][i] - b['min'][i] for i in range(3))
    if d[1] <= 0.25 and d[2] >= 0.5:
        hi = b['min'][1] >= 2.0 or (b['max'][1] - b['min'][1] < 0.5 and b['min'][1] >= 1.9)
        thin.setdefault(b['col'], [0, 0])[0 if hi else 1] += 1
w('| Colour | Thin boxes high (>= 2 m) / low | ' + ' | '.join(BACK) + ' |')
w('|---|---|' + '---|' * len(BACK))
for k, (h, lo) in sorted(thin.items(), key=lambda kv: -sum(kv[1])):
    v = L.PAL[k]
    w(f'| {k} | {h} / {lo} | ' + ' | '.join(f'{cr(v, b):.1f}' for b in BACK.values()) + ' |')
w('')
w('HUD text and beacon over the sky (no text-shadow counted):')
w('')
for k, h in (('trick magenta', RES['trick magenta']), ('trick cyan', RES['trick cyan']), ('toast orange', '#FF4D1A'),
             ('beacon', RES['beacon'])):
    w(f"- {k} `{h}`: " + ', '.join(f"{s} {cr(h, v):.1f}" for s, v in SKY.items()) + f", water {cr(h, L.PAL['water']):.1f}")
open('colour.md', 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print('\n'.join(out))
