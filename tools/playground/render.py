"""Draw the Playground plan, the lines plan and the side-view sections from layout.py's data.

python render.py  ->  plan.png/.svg, lines.png/.svg, sections.png/.svg
"""
import math
import os

import layout as L
from draw import Canvas

OUT = L.OUT
S = 26.0                       # px per metre (plan)
X0, X1, Z0, Z1 = -27.0, 27.0, -19.5, 19.5
LEFT, TOP = 40, 96
PW, PH = (X1 - X0) * S, (Z1 - Z0) * S
PANEL_X = LEFT + PW + 30
W, H = int(PANEL_X + 470), 1640

INK = '#1B1F2A'
COL = dict(L.PAL)


def P(x, z):
    return LEFT + (x - X0) * S, TOP + (z - Z0) * S


def pale(hexc, k):
    h = hexc.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    r, g, b = (round(c + (255 - c) * k) for c in (r, g, b))
    return f'#{r:02x}{g:02x}{b:02x}'


def label(c, x, z, text, ax=None, az=None, size=13, anchor='start', bold=True, col=INK):
    tx, ty = P(x, z)
    if ax is not None:
        a = P(ax, az)
        c.line([(tx, ty - size * 0.35), a], stroke='#4A5060', sw=1.0)
        c.circle(a[0], a[1], 2.2, fill='#4A5060')
    c.text(tx, ty, text, size=size, fill=col, anchor=anchor, bold=bold, halo='#FFFFFF', halo_w=3)


def base(c, title, faint=False):
    c.text(LEFT, 34, title, size=22, bold=True, fill=INK)
    c.text(LEFT, 60, f'The Playground  ·  layout {L.layout_version()} (additions of 2026-12-02)  ·  to scale, 1 m = 26 px  ·  north up  ·  x east, z south (metres)',
           size=13, fill='#4A5060')
    # outside the hedge: lawn
    c.rect(*[(P(X0, Z0)[0] + P(X1, Z1)[0]) / 2, (P(X0, Z0)[1] + P(X1, Z1)[1]) / 2], PW, PH, fill='#E4EEDC')
    # site ground: banded rubber, drawn pale so the plan reads
    sx0, sz0, sx1, sz1 = L.SITE['x0'], L.SITE['z0'], L.SITE['x1'], L.SITE['z1']
    c.poly([P(sx0, sz0), P(sx1, sz0), P(sx1, sz1), P(sx0, sz1)], fill=pale(COL['cobalt'], 0.80))
    for b in L.FLOOR_BANDS:
        key, k = b['col'], 0.78 if b['col'] == 'skyblue' else 0.70
        top, bot = [], []
        n = 120
        for i in range(n + 1):
            x = sx0 + (sx1 - sx0) * i / n
            zc = L.band_centre(b, x)
            top.append(P(x, max(sz0, min(sz1, zc - b['half']))))
            bot.append(P(x, max(sz0, min(sz1, zc + b['half']))))
        c.poly(top + bot[::-1], fill=pale(COL[key], k))
    # grid
    g1, g5 = ('#DCE2EA', '#BCC5D2') if not faint else ('#E6EAF0', '#D0D6DF')
    for xi in range(int(X0), int(X1) + 1):
        c.line([P(xi, Z0), P(xi, Z1)], stroke=g5 if xi % 5 == 0 else g1, sw=1.0 if xi % 5 == 0 else 0.5)
    for zi in range(int(math.ceil(Z0)), int(Z1) + 1):
        c.line([P(X0, zi), P(X1, zi)], stroke=g5 if zi % 5 == 0 else g1, sw=1.0 if zi % 5 == 0 else 0.5)
    for xi in range(-25, 26, 5):
        x, y = P(xi, Z0)
        c.text(x, y - 6, f'{xi}', size=11, fill='#6A7080', anchor='middle')
    for zi in range(-15, 16, 5):
        x, y = P(X0, zi)
        c.text(x - 6, y + 4, f'{zi}', size=11, fill='#6A7080', anchor='end')
    # soft bounds
    b = L.BOUNDS['soft']
    c.poly([P(b['x0'], b['z0']), P(b['x1'], b['z0']), P(b['x1'], b['z1']), P(b['x0'], b['z1'])], stroke='#8A6FB0', sw=1.2,
           dash=(8, 5))
    # pond
    c.poly([P(x, z) for x, z in L.pond_poly(72)], fill='#A9D8F0', stroke=COL['water'], sw=1.6)


def colliders(c, alpha=1.0, outline=True):
    order = sorted(L.BOXES, key=lambda b: b['max'][1])
    for b in order:
        fill = COL.get(b['col'], '#999999')
        if alpha < 1:
            fill = pale(fill, 1 - alpha)
        x0, z0, x1, z1 = b['min'][0], b['min'][2], b['max'][0], b['max'][2]
        c.poly([P(x0, z0), P(x1, z0), P(x1, z1), P(x0, z1)], fill=fill, stroke=INK if outline else None, sw=0.7)
        if b['kind'] == 'ramp' and b['part'].startswith(('bed', 'roof')) and outline:
            # downhill chevrons
            if b['axis'] == 'x':
                cz = (z0 + z1) / 2
                for t in (0.35, 0.7):
                    xx = x0 + (x1 - x0) * t
                    c.line([P(xx - 0.15, cz - 0.25), P(xx + 0.05, cz), P(xx - 0.15, cz + 0.25)], stroke=INK, sw=1.0)
            else:
                cx = (x0 + x1) / 2
                for t in (0.3, 0.7):
                    zz = z0 + (z1 - z0) * t
                    c.line([P(cx - 0.25, zz - 0.15), P(cx, zz + 0.05), P(cx + 0.25, zz - 0.15)], stroke=INK, sw=1.0)


def gaps(c):
    for g in L.GAPS:
        x0, z0, x1, z1 = g['min'][0], g['min'][2], g['max'][0], g['max'][2]
        pts = [P(x0, z0), P(x1, z0), P(x1, z1), P(x0, z1)]
        c.poly(pts, stroke='#D81B60', sw=0.8)


PERCH_COL = '#00897B'


def perch_mark(c, x, y, r=7):
    c.circle(x, y, r, fill='#FFFFFF', stroke=PERCH_COL, sw=2.2)
    c.circle(x, y, r * 0.45, fill=PERCH_COL)


def perches(c):
    for pc in L.PERCHES:
        if pc['f'] == 'TOWER' and 'crown' in pc['name']:
            continue          # one mark for the tower's deck and crown
        x, y = P(pc['x'], pc['z'])
        perch_mark(c, x, y)


def patch(c):
    pa = L.PATCH
    c.poly([P(pa['x0'], pa['z0']), P(pa['x1'], pa['z0']), P(pa['x1'], pa['z1']), P(pa['x0'], pa['z1'])],
           stroke='#2E7D32', sw=2.0, dash=(9, 5))


def spawn(c):
    x, y = P(L.SPAWN['x'], L.SPAWN['z'])
    c.poly([(x, y - 16), (x - 8, y + 6), (x + 8, y + 6)], fill='#111111')


def dives(c):
    for d in L.DIVES:
        x, y = P(d['x'], d['z'])
        c.circle(x, y, 11, fill='#FFFFFF', stroke='#C62828', sw=2)
        c.poly([(x - 5, y - 4), (x + 5, y - 4), (x, y + 6)], fill='#C62828')
        c.text(x + 14, y + 5, d['name'], size=12, bold=True, fill='#C62828', halo='#FFFFFF')


def sections(c):
    for name, pts in (('A', [(-24.5, -9.0), (24.5, -9.0)]), ('B', [(-2.5, -18.0), (-2.5, 18.0)]),
                      ('C', [(-24.5, 9.0), (24.5, 9.0)])):
        c.line([P(*pts[0]), P(*pts[1])], stroke='#5D4037', sw=1.2, dash=(14, 4))
        for p in pts:
            x, y = P(*p)
            c.circle(x, y, 9, fill='#5D4037')
            c.text(x, y + 4.5, name, size=12, bold=True, fill='#FFFFFF', anchor='middle')


def scale_and_north(c):
    x, y = P(-26, 18.6)
    c.text(x, y - 14, '0', size=11, fill=INK, anchor='middle')
    for i in range(0, 11):
        xx = x + i * S
        c.rect(xx + S / 2, y, S, 6, fill=INK if i % 2 == 0 else '#FFFFFF', stroke=INK, sw=0.8) if i < 10 else None
    c.text(x + 5 * S, y - 14, '5', size=11, fill=INK, anchor='middle')
    c.text(x + 10 * S, y - 14, '10 m', size=11, fill=INK, anchor='middle')
    nx, ny = P(25.6, -17.6)
    c.poly([(nx, ny - 18), (nx - 9, ny + 10), (nx, ny + 4), (nx + 9, ny + 10)], fill=INK)
    c.text(nx, ny + 26, 'N', size=13, bold=True, fill=INK, anchor='middle')


def whoop_inset(c, x, y):
    """A 1.0 x 0.6 m stack slot with the Air65 (65 mm) at the same scale: 200 px per metre."""
    k = 200
    c.text(x, y, 'Whoop to scale: a 0.711 m TGS opening', size=13, bold=True, fill=INK)
    ox, oy = x + 10, y + 16
    c.rect(ox + 0.4155 * k, oy + 0.4155 * k, 0.831 * k, 0.831 * k, fill=COL['butter'], stroke=INK, sw=1)
    c.rect(ox + 0.4155 * k, oy + 0.4155 * k, 0.711 * k, 0.711 * k, fill='#FFFFFF', stroke=INK, sw=1)
    cx, cy = ox + 0.4155 * k, oy + 0.4155 * k
    h = 0.065 / 2 / math.sqrt(2)
    for sx in (-1, 1):
        for sy in (-1, 1):
            c.circle(cx + sx * h * k, cy + sy * h * k, 0.0181 * k, fill='#555B66', stroke=INK, sw=0.6)
    c.rect(cx, cy, 0.03 * k, 0.03 * k, fill='#222222')
    c.text(ox, oy + 0.83 * k + 30, 'Air65 footprint 0.10 m; a 0.30 m hole is 3x it, the 0.62 m tube 6x.', size=11.5,
           fill='#4A5060')


def panel(c, lines_mode=False):
    x, y = PANEL_X, TOP + 4
    nb = sum(1 for b in L.BOXES if b['kind'] == 'box')
    nr = sum(1 for b in L.BOXES if b['kind'] == 'ramp')
    c.text(x, y, 'Features', size=16, bold=True, fill=INK)
    y += 22
    for f in L.FEATURES:
        c.rect(x + 7, y - 4, 12, 12, fill=f['colour'], stroke=INK, sw=0.7)
        c.text(x + 20, y + 1, f['name'], size=12.5, bold=True, fill=INK)
        y += 15
        sz = f['size']
        while sz:
            cut = sz if len(sz) <= 64 else sz[:sz.rfind(' ', 0, 64)]
            c.text(x + 20, y, cut, size=11, fill='#4A5060')
            sz = sz[len(cut):].lstrip()
            y += 13
        y += 3
    y += 6
    c.text(x, y, f'Core: {len(L.BOXES)} colliders, {nb} boxes + {nr} ramps (slides).', size=12, bold=True, fill=INK)
    y += 15
    c.text(x, y, f'Sent to sim-core now (slides stepped): {len(L.DET)}. Warehouse: 1,543.', size=11.5, fill='#4A5060')
    y += 15
    c.text(x, y, f'Detectors: {len(L.DET)} boxes ({len(L.PROXIES)} ramp proxy slices). {len(L.GAPS)} gap volumes.', size=11.5, fill='#4A5060')
    y += 14
    c.text(x, y, 'Soft bounds 3 m past the hedge, ceiling 16 m; respawn 3 m further.', size=11.5, fill='#4A5060')
    y += 22
    for sym, txt in (('gap', 'authored gap volume'), ('dive', 'dive spot (D1, D2, D4)'), ('sec', 'section line (side view)'),
                     ('bound', 'soft bounds'), ('spawn', 'start pad, nose north'),
                     ('perch', 'perch: flat top a 75 sets down on (tested)'), ('patch', 'beginner patch: open floor')):
        if sym == 'gap':
            c.rect(x + 8, y - 4, 14, 9, stroke='#D81B60', sw=1.3)
        elif sym == 'dive':
            c.circle(x + 8, y - 4, 7, fill='#FFFFFF', stroke='#C62828', sw=2)
        elif sym == 'sec':
            c.line([(x, y - 4), (x + 18, y - 4)], stroke='#5D4037', sw=1.2, dash=(6, 3))
        elif sym == 'bound':
            c.line([(x, y - 4), (x + 18, y - 4)], stroke='#8A6FB0', sw=1.2, dash=(8, 5))
        elif sym == 'perch':
            perch_mark(c, x + 8, y - 4, r=6)
        elif sym == 'patch':
            c.line([(x, y - 4), (x + 18, y - 4)], stroke='#2E7D32', sw=2.0, dash=(9, 5))
        else:
            c.poly([(x + 8, y - 12), (x + 3, y + 2), (x + 13, y + 2)], fill='#111111')
        c.text(x + 26, y + 1, txt, size=12, fill=INK)
        y += 18
    return y


ID_TAGS = [
    ('H1', -18.0, 9.9), ('H2', -12.0, 9.9), ('H3', -6.0, 9.9), ('A1', 4.6, -4.3), ('A2', 7.8, -3.3), ('A3', 10.8, -2.4),
    ('C1', 20.0, -1.0), ('C2', 20.3, 2.6), ('C3', 9.2, 14.6), ('F1', -18.5, 3.6), ('F2', -15.0, 1.9), ('F3', -11.5, 3.9),
    ('F4', -8.0, 1.9), ('L1', -5.7, 5.6), ('L2', 1.5, -2.9), ('R1', -10.6, -3.2), ('R2', 7.3, 2.3), ('R2-3', 6.5, -0.6),
    ('T1', -20.2, -11.3), ('T2', -20.6, 11.0), ('T3', 20.8, 7.4), ('T4', -21.0, -1.1), ('hedge', 13.0, 15.0),
    ('M', 11.0, 7.0), ('tower', 15.6, 1.4), ('pad', 0.9, 12.7),
]


PLAN_LABELS = [
    # text, label x,z, anchor x,z, align
    ('WALKWAY BRIDGE  deck 1.5 m clear, 15.9 m, 11 m over water', -24.0, -17.2, -15.0, -9.0, 'start'),
    ('LOOKOUT TOWER  all ruby, the landmark  ·  decks 1.6 · 3.1 · 4.6, crown 6.6, mast 8.6', -1.0, -18.4, -2.5, -9.6, 'start'),
    ('OPEN STEEL SLIDE  3.1 m deck, 34-15 deg', 0.6, -16.4, 2.2, -9.0, 'start'),
    ('PARASOLS  undersides P1 3.5 · P2 4.6 · P3 5.7 m, hub pads', 9.0, -17.2, 9.5, -11.0, 'start'),
    ('POND', -10.2, -6.5, None, None, 'middle'),
    ('TUBE SLIDE  open trough, 7.5 m bore, tray', 0.0, -5.6, -2.5, -4.6, 'start'),
    ('REEDS', -4.4, -1.6, -7.6, -4.2, 'start'),
    ('REEDS', 8.0, -1.8, 6.0, -0.2, 'start'),
    ('GIANT FLOWERS  heads are perches', -13.2, -2.0, -11.5, 2.3, 'middle'),
    ('HOP BARS  clear 0.8 · 1.5 · 2.5 m', -8.6, 18.4, -12.0, 9.0, 'middle'),
    ('CULVERT 0.8 m (moved)', 1.4, 0.9, 0.5, 0.0, 'start'),
    ('BEGINNER PATCH  10.5 m open,' + chr(10) + 'wide low arch 2.4 x 1.2 m', 2.9, 8.6, 1.3, 6.5, 'start'),
    ('SINGLE GATE  0.711 m', 11.6, -13.9, 14.6, -11.6, 'start'),
    ('GATE CUBE  0.711 m, 4 sides + top', -14.5, 7.6, -14.5, 5.8, 'middle'),
    ('DIVE GATE  flat, 1.9-2.0 m up', 12.4, 10.3, 14.2, 7.5, 'middle'),
    ('START', 1.4, 18.4, 0.0, 13.1, 'start'),
    ('PEEK PANEL  0.30 · 0.45 · 0.60 (now pink)', 4.6, 16.6, 4.5, 11.0, 'middle'),
    ('MONKEY-BAR STACK  two TGS', 8.8, 3.2, 10.0, 5.0, 'end'),
    ('STACK TOWER' + chr(10) + 'four TGS', 18.0, 4.2, 16.7, 0.4, 'start'),
    ('SWING  beam 2.5 m clear', 16.3, 18.4, 16.3, 12.6, 'middle'),
    ('CACTI', 23.2, -0.6, 21.0, 0.0, 'start'),
    ('PORTAL ARCHES' + chr(10) + '1.6 · 1.2 · 0.8 m', 0.4, -7.4, 4.2, -5.6, 'start'),
    ('P2', 14.2, -4.6, None, None, 'middle'),
    ('P1', 9.5, -8.6, None, None, 'middle'),
    ('P3', 19.4, -8.6, None, None, 'middle'),
    ('lily pads', -16.6, -6.6, -14.6, -6.6, 'end'),
    ('trees', -24.0, 13.0, -20.6, 12.8, 'start'),
]


def plan():
    c = Canvas(W, H)
    base(c, 'The Playground  -  plan')
    patch(c)
    colliders(c)
    gaps(c)
    sections(c)
    dives(c)
    perches(c)
    spawn(c)
    for t, lx, lz, ax, az, al in PLAN_LABELS:
        label(c, lx, lz, t, ax, az, size=13 if t.isupper() or ' ' in t else 12, anchor=al)
    for t, x, z in ID_TAGS:
        px, py = P(x, z)
        c.text(px, py, t, size=10.5, bold=True, fill='#3A3F4C', halo='#FFFFFF', halo_w=2.5)
    scale_and_north(c)
    y = panel(c)
    whoop_inset(c, PANEL_X, y + 14)
    setups_strip(c, LEFT, TOP + PH + 50)
    c.save_png(os.path.join(OUT, 'plan.png'))
    c.save_svg(os.path.join(OUT, 'plan.svg'))


def setups_strip(c, x, y):
    """The standard setups and the beginner arch in true size, side view: 1 m = 110 px."""
    k = 110.0
    c.text(x, y, 'Standard setups, true size (side view, 1 m = 110 px); openings 0.711 m = 28 in', size=16, bold=True, fill=INK)
    gy = y + 330                    # ground line
    x0, x1 = x, x + 1380

    def R(ax, a0, a1, y0, y1, fill, stroke=INK):
        c.poly([(ax + a0 * k, gy - y1 * k), (ax + a1 * k, gy - y1 * k), (ax + a1 * k, gy - y0 * k), (ax + a0 * k, gy - y0 * k)],
               fill=fill, stroke=stroke, sw=0.8)

    # height ticks and the 6-7 ft band
    band0, band1 = 6 * 0.3048, 7 * 0.3048
    c.poly([(x0, gy - band1 * k), (x1, gy - band1 * k), (x1, gy - band0 * k), (x0, gy - band0 * k)], fill='#FDECEA')
    c.text(x1, gy - band1 * k - 4, '6-7 ft (1.83-2.13 m)', size=11, fill='#C62828', anchor='end')
    for m in (0.5, 1.0, 1.5, 2.0, 2.5):
        c.line([(x0, gy - m * k), (x1, gy - m * k)], stroke='#E1E6ED', sw=0.6)
        c.text(x0 - 4, gy - m * k + 4, f'{m:g}', size=10.5, fill='#6A7080', anchor='end')
    c.line([(x0, gy), (x1, gy)], stroke=INK, sw=1.6)
    B_, N_ = COL['butter'], COL['navy']
    t, b, d = L.TGS, L.TGS_BAR, L.TGS_DEPTH
    cx = x + 30
    # TGS (reference)
    R(cx, 0, b, 0, L.SH, B_)
    R(cx, b + t, 2 * b + t, 0, L.SH, B_)
    for j, (y0, y1) in enumerate(L.STACK_BARS):
        R(cx, b, b + t, y0, y1, N_ if j == 3 else B_)
    c.text(cx + (2 * b + t) * k / 2, gy + 20, 'TGS (on the map)', size=12, bold=True, fill=INK, anchor='middle')
    c.text(cx + (2 * b + t) * k / 2, gy + 35, f'{L.SH:.3f} m tall', size=11, fill='#4A5060', anchor='middle')
    # single gate
    cx += 190
    R(cx, 0, b, 0, L.SGH, B_)
    R(cx, b + t, 2 * b + t, 0, L.SGH, B_)
    R(cx, b, b + t, 0, b, B_)
    R(cx, b, b + t, b + t, L.SGH, N_)
    c.text(cx + (2 * b + t) * k / 2, gy + 20, 'Single gate (new)', size=12, bold=True, fill=INK, anchor='middle')
    c.text(cx + (2 * b + t) * k / 2, gy + 35, f'0.711 m opening, {L.SGH:.3f} m tall', size=11, fill='#4A5060', anchor='middle')
    # gate cube, front view; the top opening shown by the top bar's depth
    cx += 220
    w0 = 0.10
    R(cx, 0, w0, 0, L.GCT1, B_)
    R(cx, w0 + t, 2 * w0 + t, 0, L.GCT1, B_)
    R(cx, w0, w0 + t, 0, b, B_)
    R(cx, w0, w0 + t, L.GCT0, L.GCT1, N_)
    c.text(cx + (2 * w0 + t) * k / 2, gy - L.GCT1 * k - 8, 'open top 0.711 m', size=10.5, fill='#4A5060', anchor='middle')
    c.text(cx + (2 * w0 + t) * k / 2, gy + 20, 'Gate cube (new)', size=12, bold=True, fill=INK, anchor='middle')
    c.text(cx + (2 * w0 + t) * k / 2, gy + 35, f'4 sides + top, {L.GCT1:.3f} m tall', size=11, fill='#4A5060', anchor='middle')
    # dive gate, seen from the east (north to the left): the post, the frame edge-on, the opening facing up
    cx += 250
    pw = 0.12
    R(cx, 0, pw, 0, L.DG_Y, N_)
    fr0, fr1 = pw, pw + 2 * b + t
    R(cx, fr0, fr1, L.DGB, L.DG_Y, B_)
    for e in (fr0 + b, fr1 - b):
        c.line([(cx + e * k, gy - L.DG_Y * k), (cx + e * k, gy - L.DGB * k)], stroke=INK, sw=0.8, dash=(2, 2))
    c.text(cx + (fr0 + fr1) * k / 2, gy - L.DG_Y * k - 26, 'flat 0.711 m opening,', size=10.5, fill='#4A5060', anchor='middle')
    c.text(cx + (fr0 + fr1) * k / 2, gy - L.DG_Y * k - 13, 'facing up', size=10.5, fill='#4A5060', anchor='middle')
    for yy in (1.6, 1.2, 0.8):
        c.line([(cx + (fr0 + fr1) * k / 2, gy - (yy + 0.25) * k), (cx + (fr0 + fr1) * k / 2, gy - yy * k)], stroke='#C62828', sw=1.4)
    c.poly([(cx + (fr0 + fr1) * k / 2 - 6, gy - 0.8 * k - 2), (cx + (fr0 + fr1) * k / 2 + 6, gy - 0.8 * k - 2),
            (cx + (fr0 + fr1) * k / 2, gy - 0.8 * k + 9)], fill='#C62828')
    c.text(cx + (fr0 + fr1) * k / 2, gy + 20, 'Dive gate (new)', size=12, bold=True, fill=INK, anchor='middle')
    c.text(cx + (fr0 + fr1) * k / 2, gy + 35, f'frame {L.DGB:.2f}-{L.DG_Y:.2f} m on one post', size=11, fill='#4A5060', anchor='middle')
    # beginner arch
    cx += 260
    w_, h_, bb = L.BA_W, L.BA_H, L.BA_BAR
    R(cx, 0, bb, 0, h_ + bb, B_)
    R(cx, bb + w_, 2 * bb + w_, 0, h_ + bb, B_)
    R(cx, bb, bb + w_, h_, h_ + bb, B_)
    c.text(cx + (2 * bb + w_) * k / 2, gy + 20, 'Beginner arch (new)', size=12, bold=True, fill=INK, anchor='middle')
    c.text(cx + (2 * bb + w_) * k / 2, gy + 35, f'{w_} x {h_} m opening', size=11, fill='#4A5060', anchor='middle')
    # the 75 to scale, hovering at 1 m
    cx += int((2 * bb + w_) * k) + 70
    wq = 0.12
    R(cx, 0, wq, 1.0, 1.04, '#555B66')
    c.text(cx + wq * k / 2, gy - 1.04 * k - 8, '75 (0.12 m)', size=10.5, fill='#4A5060', anchor='middle')


def arrow(c, a, b, col):
    ang = math.atan2(b[1] - a[1], b[0] - a[0])
    L_ = 11
    p1 = (b[0] - L_ * math.cos(ang - 0.45), b[1] - L_ * math.sin(ang - 0.45))
    p2 = (b[0] - L_ * math.cos(ang + 0.45), b[1] - L_ * math.sin(ang + 0.45))
    c.poly([b, p1, p2], fill=col)


LINE_NOTES = {
    '1 Up the tube': ['pad > beginner arch > into the tube mouth, climb it >', 'onto the 4.6 deck > climb the chimney easy, out the',
                      'crown > Cradle the mast > climb along the north', 'hedge > through P3 NE window, pull out south >',
                      'straight on through the stack tower (N face to', 'S face) > swing-bay powerloop'],
    '2 Water run': ['H3 powerloop (2.5) > H2 Barani (1.5) > H1 Maverick', '(0.8) > flower slalom > reed weave > climb east of the',
                    'pond > splash dive along x, pull out west low over', 'water > in under the deck at the west end, 4 pier gates',
                    'east, through the tower base, under the open slide >', 'back west > Matty over the rail, back under the deck'],
    '3 Stack and swing': ['peek 0.60 hole > monkey slot N1 in, climb, S3 out >', 'swing-bay powerloop x2 (2.5) > north up the lane',
                          '> into the stack tower S face, turn in the shaft, out W >', 'Trippy round reed R2-3 > Cradle the single L2'],
}


def lines_plan():
    c = Canvas(W, H)
    base(c, 'The Playground  -  three example lines', faint=True)
    colliders(c, alpha=0.55, outline=True)
    spawn(c)
    for ln in L.LINES:
        pts = [P(x, z) for x, z in ln['pts']]
        c.line(pts, stroke='#FFFFFF', sw=6)
        c.line(pts, stroke=ln['col'], sw=3)
        for i in range(1, len(pts)):
            if i % 3 == 0 or i == len(pts) - 1:
                a, b = pts[i - 1], pts[i]
                m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                arrow(c, a, m, ln['col'])
        c.circle(pts[0][0], pts[0][1], 7, fill=ln['col'], stroke='#FFFFFF', sw=2)
        c.text(pts[0][0] + 10, pts[0][1] - 8, ln['name'][0], size=14, bold=True, fill=ln['col'], halo='#FFFFFF')
        for kind, mx, mz, txt in ln.get('marks', []):
            x, y = P(mx, mz)
            if kind == 'loop':
                c.circle(x, y - 0.55 * S, 0.55 * S, stroke=ln['col'], sw=2.4)
            elif kind == 'orbit':
                c.circle(x, y, 1.1 * S, stroke=ln['col'], sw=2.0, dash=(5, 3))
            elif kind == 'cradle':
                c.circle(x, y, 0.8 * S, stroke=ln['col'], sw=2.0, dash=(2, 3))
            else:
                c.rect(x, y, 9, 9, fill='#FFFFFF', stroke=ln['col'], sw=2, rot=45)
            c.text(x + 12, y + 16, txt, size=11, bold=True, fill=ln['col'], halo='#FFFFFF', halo_w=2.5)
    dives(c)
    for t, lx, lz, ax, az, al in PLAN_LABELS:
        if ax is None or t.startswith(('lily', 'trees', 'P1', 'P2', 'P3')):
            continue
        label(c, lx, lz, t.split('  ')[0], None, None, size=11, anchor=al, bold=True, col='#5A6070')
    scale_and_north(c)
    x, y = PANEL_X, TOP + 4
    c.text(x, y, 'Lines', size=16, bold=True, fill=INK)
    y += 26
    for ln in L.LINES:
        c.line([(x, y - 5), (x + 24, y - 5)], stroke=ln['col'], sw=4)
        c.text(x + 32, y, ln['name'], size=14, bold=True, fill=INK)
        y += 18
        for t in LINE_NOTES[ln['name']]:
            c.text(x + 32, y, t, size=11.5, fill='#4A5060')
            y += 14
        y += 12
    c.text(x, y + 6, 'Paths are plan-view sketches; heights in notes.md section 3.', size=11.5, fill='#4A5060')
    c.save_png(os.path.join(OUT, 'lines.png'))
    c.save_svg(os.path.join(OUT, 'lines.svg'))


# ------------------------------------------------------------------ sections
SS = 30.0


def section_sheet():
    specs = [
        dict(name='A-A  along z = -9 (bridge, tower, open slide, parasols), looking north; x in m, west left', axis='x', cut=-9.0,
             depth=(-13.2, -4.8), h0=-23.0, h1=23.0, top=13.0, viewer=+1),
        dict(name='B-B  along x = -2.5 (tower, tube slide, culvert, start), looking east; z in m, north left', axis='z', cut=-2.5,
             depth=(-5.2, 0.6), h0=-16.0, h1=16.0, top=9.5, viewer=-1),
        dict(name='C-C  along z = 9 (gate cube, hop bars, beginner arch, peek panel, monkey stack, dive gate, swing), looking north', axis='x', cut=9.0,
             depth=(4.4, 13.6), h0=-23.0, h1=23.0, top=5.0, viewer=+1),
    ]
    width = int(60 + 46 * SS + 40)
    heights = [int(s['top'] * SS) + 70 for s in specs]
    Hs = 80 + sum(heights) + 30
    c = Canvas(width, Hs)
    c.text(40, 34, 'The Playground  -  side view (sections), to scale, 1 m = 30 px', size=22, bold=True, fill=INK)
    c.text(40, 58, 'Nearer objects drawn darker over farther ones. Dashed: loop heights 0.8 / 1.5 / 2.5 m and the Dive trigger floor 4 m.',
           size=13, fill='#4A5060')
    y0 = 80
    for s, hh in zip(specs, heights):
        draw_section(c, s, 60, y0 + 30, hh - 70)
        y0 += hh
    c.save_png(os.path.join(OUT, 'sections.png'))
    c.save_svg(os.path.join(OUT, 'sections.svg'))


def draw_section(c, s, ox, oy, ph):
    top = s['top']
    hspan = s['h1'] - s['h0']
    gy = oy + ph   # ground line y

    def Q(h, y):
        return ox + (h - s['h0']) * SS, gy - y * SS

    c.text(ox, oy - 10, s['name'], size=15, bold=True, fill=INK)
    c.rect(ox + hspan * SS / 2, oy + ph / 2, hspan * SS, ph, fill='#F3F7FC')
    for m in range(0, int(top) + 1):
        x, y = Q(s['h0'], m)
        c.line([(x, y), (x + hspan * SS, y)], stroke='#E1E6ED', sw=0.6)
        c.text(x - 6, y + 4, f'{m}', size=10.5, fill='#6A7080', anchor='end')
    for hh in range(int(s['h0']), int(s['h1']) + 1, 5):
        x, y = Q(hh, 0)
        c.text(x, y + 16, f'{hh}', size=10.5, fill='#6A7080', anchor='middle')
    for yy, t in ((0.8, '0.8'), (1.5, '1.5'), (2.5, '2.5'), (4.0, 'Dive trigger floor 4.0 m')):
        if yy <= top:
            a, b = Q(s['h0'], yy), Q(s['h1'], yy)
            c.line([a, b], stroke='#C62828' if yy == 4.0 else '#8A6FB0', sw=1.0, dash=(6, 5))
            if yy == 4.0:
                lx = Q(s['h0'] + 25.5, yy)[0]
                c.text(lx, a[1] - 5, t, size=10.5, fill='#C62828', halo='#F3F7FC')
            else:
                c.text(b[0] + 4, b[1] + 4, t, size=10.5, fill='#8A6FB0')
    # water on the cut line
    if s['axis'] == 'x':
        dz = s['cut'] - L.POND['cz']
        if abs(dz) < L.POND['rz']:
            half = L.POND['rx'] * math.sqrt(1 - (dz / L.POND['rz']) ** 2)
            a, b = Q(L.POND['cx'] - half, 0), Q(L.POND['cx'] + half, 0.06)
            c.poly([(a[0], a[1]), (b[0], a[1]), (b[0], b[1] - 3), (a[0], b[1] - 3)], fill='#7CC3E8', stroke=COL['water'], sw=1)
            c.text((a[0] + b[0]) / 2, a[1] - 8, 'pond (water 0-0.06 m)', size=11, fill='#1E6E99', anchor='middle', halo='#FFFFFF')
    # objects in the depth slab
    d0, d1 = s['depth']
    dk = 2 if s['axis'] == 'x' else 0          # depth axis index
    hk = 0 if s['axis'] == 'x' else 2          # horizontal axis index
    sel = [b for b in L.BOXES if b['max'][dk] > d0 and b['min'][dk] < d1 and b['max'][hk] > s['h0'] and b['min'][hk] < s['h1']]
    # far first: looking north (viewer at +z) far = small z; looking east (viewer at -x) far = large x
    sel.sort(key=lambda b: (b['min'][dk] + b['max'][dk]) / 2 * s['viewer'])
    near_c = s['cut']
    for b in sel:
        mid = (b['min'][dk] + b['max'][dk]) / 2
        dist = abs(mid - near_c)
        k = min(0.75, dist / 6.0) if (mid - near_c) * s['viewer'] < 0 else min(0.35, dist / 10.0)
        fill = pale(COL.get(b['col'], '#999999'), k)
        h0_, h1_ = b['min'][hk], b['max'][hk]
        if b['kind'] == 'ramp' and b['axis'] == ('x' if s['axis'] == 'x' else 'z'):
            t0, t1, th = b['top0'], b['top1'], b['thick']
            pts = [Q(b['a0'], t0), Q(b['a1'], t1), Q(b['a1'], t1 - th), Q(b['a0'], t0 - th)]
        else:
            yb, yt = b['min'][1], b['max'][1]
            pts = [Q(h0_, yt), Q(h1_, yt), Q(h1_, yb), Q(h0_, yb)]
        c.poly(pts, fill=fill, stroke=pale(INK, k * 0.8), sw=0.7)
    # ground
    a, b = Q(s['h0'], 0), Q(s['h1'], 0)
    c.line([a, b], stroke=INK, sw=1.6)
    for t, hx, yy, al in SECTION_TAGS.get(s['name'][0], []):
        x, y = Q(hx, yy)
        c.text(x, y, t, size=12, bold=True, fill=INK, anchor=al, halo='#FFFFFF')


SECTION_TAGS = {
    'A': [('bridge deck 1.5-1.6', -12.0, 2.95, 'middle'), ('stairs', -20.2, 1.9, 'middle'),
          ('tower', -2.5, 9.0, 'middle'), ('mast 8.6', -0.6, 8.3, 'start'), ('crown 6.6', -4.2, 6.85, 'end'),
          ('open slide 34/30/25/21, run-out 15 deg', 2.6, 2.9, 'start'), ('P1 3.5', 9.5, 4.0, 'middle'),
          ('P2 4.6', 14.7, 5.1, 'middle'), ('P3 5.7', 19.4, 6.2, 'middle'), ('D1 roll-in 12-13 (punch)', -6.5, 12.2, 'middle'),
          ('D2 roll-in 12-13 (punch)', 18.4, 12.2, 'middle'), ('dives: model, see notes 3', 6.0, 12.2, 'middle'),
          ('single gate', 14.6, 1.15, 'middle')],
    'B': [('tower', -9.0, 7.2, 'middle'), ('tube: trough 30, bore 28/24/20, tray 15 deg', -1.6, 4.0, 'start'),
          ('culvert', -0.1, 1.35, 'middle'), ('beginner arch', 6.5, 1.6, 'middle'), ('pad', 12.5, 0.5, 'middle'), ('H3 2.5', 9.0, 2.95, 'middle'),
          ('L2 reed', -3.5, 2.5, 'middle')],
    'C': [('H1 0.8', -18.0, 1.2, 'middle'), ('H2 1.5', -12.0, 1.9, 'middle'), ('H3 2.5', -6.0, 2.9, 'middle'),
          ('beginner arch', 0.0, 1.6, 'middle'), ('peek panel', 4.5, 2.3, 'middle'), ('monkey stack 2.37', 9.0, 2.75, 'end'),
          ('gate cube', -14.5, 1.15, 'middle'), ('dive gate 2.0', 14.2, 2.3, 'middle'),
          ('swing beam 2.5', 19.8, 3.0, 'start')],
}


def setups_sheet():
    """The standard setups on their own, true size, for showing the map to other pilots."""
    c = Canvas(1480, 470)
    setups_strip(c, 50, 40)
    c.text(50, 452, f'The Playground  ·  layout {L.layout_version()}  ·  side view to scale; the dive gate seen from the east, '
           'its 0.711 m opening facing up', size=12, fill='#4A5060')
    c.save_png(os.path.join(OUT, 'setups.png'))
    c.save_svg(os.path.join(OUT, 'setups.svg'))


if __name__ == '__main__':
    setups_sheet()
    plan()
    lines_plan()
    section_sheet()
    print('ok', W, H)
