"""The Playground: layout data (metres) plus self-checks against the trick detectors' rules.

Axes as the data-driven maps (sim-maps.js houseBoxes/bandoBoxes): x east, y up, z south.
North is -z. The floor is y = 0. Every record is a box {min:[x,y,z], max:[x,y,z]} or a
'ramp' (axis-aligned footprint, top and bottom planes sloped along one axis, sides vertical):
the primitive this design proposes for smooth slides (notes.md section 4).

Three lists, as the page would need them (notes.md 4 and 8):
  core      = boxes + ramps           -> sim-core (bfWorld)
  detectors = boxes + ramp proxies    -> the trick detector, the js core, page clearance scans
  (no ramp bounding boxes anywhere)
Every detector-facing check below (posts, loops, gaps) runs on the detector list.

Run: python layout.py  ->  writes layout.json and checks.md next to this file.
"""
import json
import math
import os

OUT = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- palette (notes.md 7, colour.md)
PAL = {
    # floor (one floor material, banded in its shader)
    'cobalt': '#2E5AAC', 'skyblue': '#5AA9E6', 'lilac': '#C896E6', 'stripe': '#FBEAA0',
    # structure
    'navy': '#232B4A', 'butter': '#FFE066', 'violet': '#5B2E9E', 'ruby': '#B5174E', 'steel': '#C8CED8',
    'cedar': '#9C6B42',
    # plants
    'lime': '#9CBF2B', 'hedge': '#41651F', 'sage': '#86A23C', 'canopy': '#4A7128', 'pink': '#EC5C9F',
    'water': '#2F8FC0',
}
FLOOR_COLOURS = ('cobalt', 'skyblue', 'lilac', 'stripe')

# ---------------------------------------------------------------- Air65 numbers used by the models
G_ = 9.81
MASS = 0.02579                       # kg, air65.json
RHO = 1.225
K_FRONT = 0.5 * RHO * 0.008691624 / MASS   # 1/m, quadratic drag per unit speed^2 (cdAFront)
K_PLAN = 0.5 * RHO * 0.00965736 / MASS     # (cdAPlan)
BRAKE = 0.55                         # plant.c ground brake, f_xy -= 0.55 m v_xy when clr <= 15 mm
TW_PUNCH = 3.85                      # thrust / weight at punch onset, measured (air65.json tmax note)

# ---------------------------------------------------------------- records
FEATURES = []


def feature(fid, name, colour, size, tricks):
    FEATURES.append(dict(id=fid, name=name, colour=colour, size=size, tricks=tricks))
    return fid


BOXES = []


def r4(v):
    return round(v, 4)


def B(f, part, x0, y0, z0, x1, y1, z1, col):
    assert x1 > x0 and y1 > y0 and z1 > z0, (f, part, x0, y0, z0, x1, y1, z1)
    BOXES.append(dict(f=f, part=part, kind='box', min=[r4(x0), r4(y0), r4(z0)], max=[r4(x1), r4(y1), r4(z1)], col=col))


def R(f, part, axis, a0, a1, c0, c1, top0, top1, tperp, col):
    """Ramp: footprint a0..a1 along `axis` ('x' or 'z'), c0..c1 across; the top plane runs linearly
    from top0 (at a0) to top1 (at a1); thickness `tperp` measured across the slope."""
    assert a1 > a0 and c1 > c0 and tperp > 0
    th = math.atan2(abs(top0 - top1), a1 - a0)
    thick = tperp / math.cos(th)
    lo, hi = min(top0, top1) - thick, max(top0, top1)
    mn, mx = ([a0, lo, c0], [a1, hi, c1]) if axis == 'x' else ([c0, lo, a0], [c1, hi, a1])
    BOXES.append(dict(f=f, part=part, kind='ramp', axis=axis, a0=r4(a0), a1=r4(a1), top0=r4(top0), top1=r4(top1),
                      tperp=tperp, thick=r4(thick), deg=round(math.degrees(th), 2),
                      min=[r4(v) for v in mn], max=[r4(v) for v in mx], col=col))


GAPS = []


def G(name, f, axis, x0, y0, z0, x1, y1, z1):
    GAPS.append(dict(name=name, f=f, axis=axis, min=[r4(x0), r4(y0), r4(z0)], max=[r4(x1), r4(y1), r4(z1)]))


POSTS = []
LOOPS = []
DIVES = []
PERCHES = []          # flat tops a 75 can set down on (Ryan, 2026-12-02): checked by tools/test_sim_playground.mjs

# ---------------------------------------------------------------- the site
SITE = dict(x0=-22.0, x1=22.0, z0=-15.0, z1=15.0)
BOUNDS = dict(soft=dict(x0=-25.0, x1=25.0, z0=-18.0, z1=18.0, ceiling=16.0), respawn_margin=3.0)
SPAWN = dict(x=0.0, y=0.15, z=12.5, facing='north (-z)')

feature('HEDGE', 'Hedge', PAL['hedge'], '44 x 30 m inside, 1.0 m tall, 0.6 m thick',
        'Boundary you can hop; soft bounds 3 m past it, ceiling 16 m')
B('HEDGE', 'N', -22.6, 0, -15.6, 22.6, 1.0, -15.0, 'hedge')
B('HEDGE', 'S', -22.6, 0, 15.0, 22.6, 1.0, 15.6, 'hedge')
B('HEDGE', 'W', -22.6, 0, -15.0, -22.0, 1.0, 15.0, 'hedge')
B('HEDGE', 'E', 22.0, 0, -15.0, 22.6, 1.0, 15.0, 'hedge')

feature('PAD', 'Start pad', PAL['steel'], '1.2 x 1.2 x 0.15 m', 'Spawn, nose north to the culvert and the tube mouth')
B('PAD', 'pad', -0.6, 0, 11.9, 0.6, 0.15, 13.1, 'steel')

# ---------------------------------------------------------------- tower
TX0, TX1, TZ0, TZ1 = -3.7, -1.3, -10.2, -7.8
HX0, HX1, HZ0, HZ1 = -3.1, -1.9, -9.6, -8.4          # 1.2 m chimney hatch, every level
DECKS = [1.6, 3.1, 4.6]
# The landmark (Ryan, 2026-12-02): the whole tower in one strong colour, ruby, and nothing else on the map
# is ruby, so it reads as home from anywhere after a flip. Its decks and crown are perches (0.6 m rings).
LANDMARK = 'ruby'
feature('TOWER', 'Lookout tower (the landmark)', PAL['ruby'],
        '2.4 x 2.4 m, all ruby; decks 1.6 / 3.1 / 4.6 m; crown 6.6 m; mast 8.6 m; 1.2 m chimney through all levels',
        'Mast dive (D1), chimney climb/drop (hatch gaps, not a scoring Dive), Cradle/Trippy round the mast, '
        'slide and tube starts, fly-through base; perch on a deck or the crown')


def ring(f, part, y0, y1, col):
    B(f, part + '-N', TX0, y0, TZ0, TX1, y1, HZ0, col)
    B(f, part + '-S', TX0, y0, HZ1, TX1, y1, TZ1, col)
    B(f, part + '-W', TX0, y0, HZ0, HX0, y1, HZ1, col)
    B(f, part + '-E', HX1, y0, HZ0, TX1, y1, HZ1, col)


P = 0.14
for nm, x0, z0, top in (('post-NW', TX0, TZ0, 6.6), ('post-NE-mast', TX1 - P, TZ0, 8.6),
                        ('post-SW', TX0, TZ1 - P, 6.6), ('post-SE', TX1 - P, TZ1 - P, 6.6)):
    B('TOWER', nm, x0, 0, z0, x0 + P, top, z0 + P, LANDMARK)
POSTS.append('TOWER/post-NE-mast')
for i, t in enumerate(DECKS):
    ring('TOWER', f'deck{i + 1}', t - 0.10, t, LANDMARK)
ring('TOWER', 'crown', 6.4, 6.6, LANDMARK)
# Open sides: the bridge W at 1.6. The slide-disarm entries: the 3.1 level open west to east (fly through
# the tower and set down on the open slide), the 4.6 level open north to south (through, onto the tube's
# open trough).
RAIL_SIDES = {1.6: 'NES', 3.1: 'NS', 4.6: 'EW'}
for t, sides in RAIL_SIDES.items():
    y0, y1 = t + 0.92, t + 1.00
    for s in sides:
        if s == 'N':
            B('TOWER', f'rail{t}-N', TX0 + P, y0, TZ0, TX1 - P, y1, TZ0 + 0.08, LANDMARK)
        if s == 'S':
            B('TOWER', f'rail{t}-S', TX0 + P, y0, TZ1 - 0.08, TX1 - P, y1, TZ1, LANDMARK)
        if s == 'W':
            B('TOWER', f'rail{t}-W', TX0, y0, TZ0 + P, TX0 + 0.08, y1, TZ1 - P, LANDMARK)
        if s == 'E':
            B('TOWER', f'rail{t}-E', TX1 - 0.08, y0, TZ0 + P, TX1, y1, TZ1 - P, LANDMARK)
for i, t in enumerate(DECKS):
    G(f'hatch-{t}', 'TOWER', 'y', HX0, t - 0.10, HZ0, HX1, t, HZ1)
G('crown-hatch', 'TOWER', 'y', HX0, 6.4, HZ0, HX1, 6.6, HZ1)
PERCHES.append(dict(name='Tower top deck (4.6 m)', f='TOWER', part='deck3-S', x=(TX0 + TX1) / 2, z=(HZ1 + TZ1) / 2, top=DECKS[2],
                    size='0.6 m ring round the 1.2 m hatch'))
PERCHES.append(dict(name='Tower crown (6.6 m)', f='TOWER', part='crown-S', x=(TX0 + TX1) / 2, z=(HZ1 + TZ1) / 2, top=6.6,
                    size='0.6 m ring round the 1.2 m hatch'))

# ---------------------------------------------------------------- pond, bridge
POND = dict(cx=-12.0, cz=-9.0, rx=5.5, rz=3.8, surface=0.04, hazard_top=0.06)
feature('POND', 'Pond (water)', PAL['water'], '11 x 7.6 m ellipse; water 0-0.06 m, a hazard volume, no collider; 3 lily pads',
        'Splash = disarm; skim low for spray; land on the lily pads')
for i, (x, z) in enumerate([(-9.2, -11.6), (-14.6, -6.6), (-15.4, -10.9)]):
    B('POND', f'lily{i + 1}', x - 0.3, 0, z - 0.3, x + 0.3, 0.08, z + 0.3, 'hedge')

BZ0, BZ1 = -9.6, -8.4
BX0, BX1 = -19.6, TX0
RT = 0.10                                              # railing thickness (gap volumes need 0.10 deep)
feature('BRIDGE', 'Walkway bridge', PAL['cedar'],
        f'{BX1 - BX0:.1f} m long, 1.2 m wide; deck underside 1.5 m; railings to 2.56 m with 0.42 / 0.38 m slots; top rail within 1 m of the deck so the loop gate counts it as the same object; 4 pier pairs; '
        'about 11 m over the pond',
        'Powerloop / Barani / Maverick round the deck (1.5 m clear), Matty over the rail then back under, '
        'underpass through 4 pier gates into the tower base, 32 railing slots')
SPANS = [(BX0, -16.0), (-16.0, -12.0), (-12.0, -8.0), (-8.0, BX1)]
for i, (x0, x1) in enumerate(SPANS):
    B('BRIDGE', f'deck{i + 1}', x0, 1.5, BZ0, x1, 1.6, BZ1, 'cedar')
for i, c in enumerate([-6.0, -10.0, -14.0, -18.0]):
    B('BRIDGE', f'pier{i + 1}-N', c - 0.1, 0, BZ0, c + 0.1, 1.5, BZ0 + 0.2, 'navy')
    B('BRIDGE', f'pier{i + 1}-S', c - 0.1, 0, BZ1 - 0.2, c + 0.1, 1.5, BZ1, 'navy')
    G(f'bridge-pier-{i + 1}', 'BRIDGE', 'x', c - 0.1, 0.0, BZ0 + 0.2, c + 0.1, 1.5, BZ1 - 0.2)
RPOSTS = [-19.6, -17.6, -15.6, -13.6, -11.6, -9.6, -7.6, -5.6, -3.78]
for i, x in enumerate(RPOSTS):
    B('BRIDGE', f'rpost{i + 1}-N', x, 1.6, BZ0, x + 0.08, 2.56, BZ0 + RT, 'navy')
    B('BRIDGE', f'rpost{i + 1}-S', x, 1.6, BZ1 - RT, x + 0.08, 2.56, BZ1, 'navy')
for side, z0, z1 in (('N', BZ0, BZ0 + RT), ('S', BZ1 - RT, BZ1)):
    B('BRIDGE', f'toprail-{side}', BX0, 2.48, z0, BX1, 2.56, z1, 'navy')
    B('BRIDGE', f'midrail-{side}', BX0, 2.02, z0, BX1, 2.10, z1, 'navy')
    for i in range(len(RPOSTS) - 1):
        for row, (y0, y1) in enumerate(((1.6, 2.02), (2.10, 2.48))):
            G(f'rail-{side}{i + 1}{"lu"[row]}', 'BRIDGE', 'z', RPOSTS[i] + 0.08, y0, z0, RPOSTS[i + 1], y1, z1)
B('BRIDGE', 'landing', -20.8, 0, BZ0, BX0, 1.6, BZ1, 'cedar')
for i in range(9):
    top = 1.6 - 0.16 * (i + 1)
    B('BRIDGE', f'step{i + 1}', -20.8, 0, BZ1 + 0.32 * i, BX0, top, BZ1 + 0.32 * (i + 1), 'cedar')


# ---------------------------------------------------------------- slides
def profile_ramps(f, part, axis, start_a, start_top, profile, c0, c1, tperp, col, extra=None):
    a, top, segs = start_a, start_top, []
    for i, (run, deg) in enumerate(profile):
        drop = run * math.tan(math.radians(deg))
        R(f, f'{part}{i + 1}', axis, a, a + run, c0, c1, top, top - drop, tperp, col)
        th = math.radians(deg)
        if extra:
            extra(i, a, a + run, top, top - drop, th)
        segs.append((a, a + run, top, top - drop, deg))
        a, top = a + run, top - drop
    return segs


def surface_at(segs, a):
    for a0, a1, t0, t1, deg in segs:
        if a0 - 1e-9 <= a <= a1 + 1e-9:
            return t0 + (t1 - t0) * (a - a0) / (a1 - a0), deg
    raise ValueError(a)


# Open slide: east off the 3.1 m deck, shaped for the slide disarm (fly through the tower's 3.1 level, set
# down on the entry, disarm, slide dead, re-arm on the run-out, fly off its end). Bed 0.9 m wide, 0.08 m
# thick; lips 0.25 m over the bed. Angles only ever flatten going down, so a dead quad stays on it.
OPEN_PROFILE = [(1.0, 34), (1.2, 30), (1.2, 25), (1.2, 21), (1.7, 15)]     # (run along x, degrees)
OPEN_RUNOUT = 1                     # the last segment is the run-out
OZ0, OZ1 = -9.45, -8.55
feature('SLIDE', 'Open steel slide', PAL['steel'],
        '0.9 m bed, lips 0.25 m; 3.1 m deck to a 0.26 m end; entry 34, body 30-25-21, run-out 15 deg (1.7 m); 6.3 m of run',
        'Slide disarm: fly through the tower 3.1 level onto the entry, slide dead, re-arm on the run-out, fly off the end; '
        'fly under its high end (gap); skim the bed')


def lips(i, a0, a1, t0, t1, th):
    up = 0.25 / math.cos(th)
    R('SLIDE', f'lipN{i + 1}', 'x', a0, a1, OZ0 - 0.08, OZ0, t0 + up, t1 + up, 0.33, 'steel')
    R('SLIDE', f'lipS{i + 1}', 'x', a0, a1, OZ1, OZ1 + 0.08, t0 + up, t1 + up, 0.33, 'steel')


OPEN_SEGS = profile_ramps('SLIDE', 'bed', 'x', TX1, DECKS[1], OPEN_PROFILE, OZ0, OZ1, 0.08, 'steel', lips)


def bottom_at(segs, a, tperp):
    top, deg = surface_at(segs, a)
    return top - tperp / math.cos(math.radians(deg))


for i, x in enumerate([0.6, 2.6, 4.4]):
    top = max(bottom_at(OPEN_SEGS, x, 0.08), bottom_at(OPEN_SEGS, x + 0.08, 0.08)) + 0.01
    B('SLIDE', f'leg{i + 1}N', x, 0, OZ0 - 0.08, x + 0.08, top, OZ0, 'navy')
    B('SLIDE', f'leg{i + 1}S', x, 0, OZ1, x + 0.08, top, OZ1 + 0.08, 'navy')

# Tube slide: south off the 4.6 m deck, shaped for the slide disarm: an open trough first (fly through the
# tower's 4.6 level and set down in it), then the enclosed bore (0.75 x 0.75 m across the slope, walls
# 0.08), then an open run-out tray to re-arm on and fly off. Angles only flatten going down.
TUBE_PROFILE = [(1.4, 30), (2.6, 28), (2.6, 24), (1.6, 20)]
TUBE_OPEN = 1                    # the first segment is an open trough (low sides, no roof)
TRAY = (1.6, 15)                 # the open run-out tray past the mouth, then off its end
BORE = 0.75                  # across the slope (Ryan, 2026-12-01: 0.75 m, square, small drawn corner radius)
UI0, UI1 = -2.5 - BORE / 2, -2.5 + BORE / 2      # inner
UX0, UX1 = UI0 - 0.08, UI1 + 0.08               # outer
feature('TUBE', 'Tube slide', PAL['butter'],
        '4.6 m deck: open trough 1.4 m (30 deg), enclosed bore 0.75 x 0.75 m across the slope (28-24-20 deg, 7.5 m, '
        'the longest tunnel), open run-out tray 1.6 m (15 deg) to a 0.24 m end',
        'Slide disarm: through the tower 4.6 level into the trough, slide dead down the bore, re-arm on the tray; '
        'fly in at the mouth and climb it; loop its low end')


def tube_parts(i, a0, a1, t0, t1, th):
    if i < TUBE_OPEN:
        up = 0.25 / math.cos(th)
        R('TUBE', f'troughW{i + 1}', 'z', a0, a1, UX0, UI0, t0 + up, t1 + up, 0.33, 'butter')
        R('TUBE', f'troughE{i + 1}', 'z', a0, a1, UI1, UX1, t0 + up, t1 + up, 0.33, 'butter')
        return
    up = (BORE + 0.08) / math.cos(th)
    R('TUBE', f'roof{i + 1}', 'z', a0, a1, UX0, UX1, t0 + up, t1 + up, 0.08, 'butter')
    R('TUBE', f'wallW{i + 1}', 'z', a0, a1, UX0, UI0, t0 + up, t1 + up, BORE + 0.16, 'butter')
    R('TUBE', f'wallE{i + 1}', 'z', a0, a1, UI1, UX1, t0 + up, t1 + up, BORE + 0.16, 'butter')


TUBE_SEGS = profile_ramps('TUBE', 'floor', 'z', TZ1, DECKS[2], TUBE_PROFILE, UX0, UX1, 0.08, 'butter', tube_parts)
TUBE_END_Z, TUBE_END_TOP = TUBE_SEGS[-1][1], TUBE_SEGS[-1][3]
_tr_end = TUBE_END_TOP - TRAY[0] * math.tan(math.radians(TRAY[1]))
_c = math.cos(math.radians(TRAY[1]))
R('TUBE', 'tray', 'z', TUBE_END_Z, TUBE_END_Z + TRAY[0], UX0, UX1, TUBE_END_TOP, _tr_end, 0.08, 'butter')
R('TUBE', 'trayW', 'z', TUBE_END_Z, TUBE_END_Z + TRAY[0], UX0, UI0, TUBE_END_TOP + 0.15 / _c, _tr_end + 0.15 / _c, 0.23, 'butter')
R('TUBE', 'trayE', 'z', TUBE_END_Z, TUBE_END_Z + TRAY[0], UI1, UX1, TUBE_END_TOP + 0.15 / _c, _tr_end + 0.15 / _c, 0.23, 'butter')
for i, z in enumerate([-5.0, -1.6]):
    top = max(bottom_at(TUBE_SEGS, z, 0.08), bottom_at(TUBE_SEGS, z + 0.1, 0.08)) + 0.01
    B('TUBE', f'leg{i + 1}W', UX0, 0, z, UX0 + 0.1, top, z + 0.1, 'navy')
    B('TUBE', f'leg{i + 1}E', UX1 - 0.1, 0, z, UX1, top, z + 0.1, 'navy')

# ---------------------------------------------------------------- parasols
# Perches (Ryan, 2026-12-02): each canopy has a flat 0.6 m landing pad at its hub, flush with the rims'
# tops, so a 75 can set down on top. The windows keep 1.64 x 1.40 m.
HUB = 0.30
feature('PARASOL', 'Parasol columns', PAL['violet'],
        '3 square canopies 3.6 m, open frames (rims + cross spokes) on 0.30 m columns; undersides 3.5 / 4.6 / 5.7 m; '
        'a 0.6 m landing pad at each hub (tops 3.62 / 4.72 / 5.82 m); four 1.64 x 1.40 m windows each',
        'Powerloop round a canopy rim (lane beside the column), Matty over then back under, window dive (D2, P3), '
        'window gap passes, Cradle/Orbit round the columns; perch on the hub pad')
# P1 moved 1 m north (Ryan, 2026-12-02): its column stood 4.35 m dead ahead of the open slide's end, 0.85 m off
# the slide's centre line; now 1.85 m off it, so the fly-out after a slide disarm is open air.
PARASOLS = [('P1', 9.5, -11.0, 3.5), ('P2', 14.7, -7.0, 4.6), ('P3', 19.4, -11.2, 5.7)]
for nm, cx, cz, u in PARASOLS:
    t = u + 0.12
    B('PARASOL', f'{nm}-column', cx - 0.15, 0, cz - 0.15, cx + 0.15, u, cz + 0.15, 'steel')
    POSTS.append(f'PARASOL/{nm}-column')
    B('PARASOL', f'{nm}-rimN', cx - 1.8, u, cz - 1.8, cx + 1.8, t, cz - 1.7, 'violet')
    B('PARASOL', f'{nm}-rimS', cx - 1.8, u, cz + 1.7, cx + 1.8, t, cz + 1.8, 'violet')
    B('PARASOL', f'{nm}-rimW', cx - 1.8, u, cz - 1.7, cx - 1.7, t, cz + 1.7, 'violet')
    B('PARASOL', f'{nm}-rimE', cx + 1.7, u, cz - 1.7, cx + 1.8, t, cz + 1.7, 'violet')
    B('PARASOL', f'{nm}-hub', cx - HUB, u, cz - HUB, cx + HUB, t, cz + HUB, 'violet')
    B('PARASOL', f'{nm}-spokeW', cx - 1.7, u, cz - 0.06, cx - HUB, t, cz + 0.06, 'violet')
    B('PARASOL', f'{nm}-spokeE', cx + HUB, u, cz - 0.06, cx + 1.7, t, cz + 0.06, 'violet')
    B('PARASOL', f'{nm}-spokeN', cx - 0.06, u, cz - 1.7, cx + 0.06, t, cz - HUB, 'violet')
    B('PARASOL', f'{nm}-spokeS', cx - 0.06, u, cz + HUB, cx + 0.06, t, cz + 1.7, 'violet')
    PERCHES.append(dict(name=f'{nm} hub pad', f='PARASOL', part=f'{nm}-hub', x=cx, z=cz, top=t, size='0.60 x 0.60'))
    for q, (sx, sz) in (('NE', (1, -1)), ('NW', (-1, -1)), ('SE', (1, 1)), ('SW', (-1, 1))):
        xa, xb = sorted((cx + sx * 0.06, cx + sx * 1.7))
        za, zb = sorted((cz + sz * HUB, cz + sz * 1.7))
        G(f'{nm}-window-{q}', 'PARASOL', 'y', xa, u, za, xb, t, zb)
    # loop lane: under the south rim, in the SE window's column, clear of the column
    LOOPS.append(dict(name=f'{nm} canopy (south rim)', f='PARASOL', obj=f'{nm}-rimS',
                      room=[cx + 0.45, None, cz + 1.7 - 1.5, cx + 1.6, t + 1.5, cz + 1.8 + 1.5]))

# ---------------------------------------------------------------- cacti, flowers, reeds
feature('CACTUS', 'Cactus garden', PAL['sage'], '3 cacti, 0.40 m trunks, 2.6 / 3.0 / 3.4 m, two arms each',
        'Cradle and Trippy round the trunks (arms make it technical), Orbits')
# Scenery at the edges (Ryan, 2026-12-01): two on the east hedge, one by the south hedge; the climbing cube
# took their old place.
for nm, cx, cz, h, a, b in (('C1', 20.6, -2.2, 3.0, 1.2, 1.7), ('C2', 20.9, 1.4, 2.6, 1.0, 1.5),
                            ('C3', 8.6, 13.7, 3.4, 1.4, 2.0)):
    B('CACTUS', f'{nm}-trunk', cx - 0.2, 0, cz - 0.2, cx + 0.2, h, cz + 0.2, 'sage')
    POSTS.append(f'CACTUS/{nm}-trunk')
    B('CACTUS', f'{nm}-armE', cx + 0.18, a, cz - 0.125, cx + 0.5, a + 0.25, cz + 0.125, 'sage')
    B('CACTUS', f'{nm}-armE-up', cx + 0.5, a, cz - 0.125, cx + 0.75, a + 0.9, cz + 0.125, 'sage')
    B('CACTUS', f'{nm}-armN', cx - 0.125, b, cz - 0.5, cx + 0.125, b + 0.25, cz - 0.18, 'sage')
    B('CACTUS', f'{nm}-armN-up', cx - 0.125, b, cz - 0.75, cx + 0.125, b + 0.8, cz - 0.5, 'sage')

feature('FLOWER', 'Giant flowers', PAL['pink'], '4 flowers, 0.12 m stems, flat heads 1.0 m across (0.42 m arms) at 2.2 / 2.8 / 2.4 / 3.0 m',
        'Trippy / Orbit round the stems (pole bonus), Cradle, full-size powerloops round the heads (apex 2 m over the pass under), slalom; '
        'perch on a head')
FLOWERS = [('F1', -18.5, 2.5, 2.2), ('F2', -15.0, 0.8, 2.8), ('F3', -11.5, 2.8, 2.4), ('F4', -8.0, 0.8, 3.0)]
for nm, cx, cz, h in FLOWERS:
    B('FLOWER', f'{nm}-stem', cx - 0.06, 0, cz - 0.06, cx + 0.06, h, cz + 0.06, 'lime')
    POSTS.append(f'FLOWER/{nm}-stem')
    B('FLOWER', f'{nm}-headX', cx - 0.5, h, cz - 0.21, cx + 0.5, h + 0.10, cz + 0.21, 'pink')
    B('FLOWER', f'{nm}-headZ', cx - 0.21, h, cz - 0.5, cx + 0.21, h + 0.10, cz + 0.5, 'pink')
    PERCHES.append(dict(name=f'{nm} flower head ({h + 0.1:.1f} m)', f='FLOWER', part=f'{nm}-headX', x=cx, z=cz, top=h + 0.10,
                        size='1.0 m cross, 0.42 m arms'))
    if nm in ('F2', 'F4'):
        LOOPS.append(dict(name=f'{nm} head (lane beside the stem)', f='FLOWER', obj=f'{nm}-headX',
                          room=[cx + 0.2, None, cz - 0.21 - 1.5, cx + 0.5, h + 0.1 + 1.5, cz + 0.21 + 1.5]))

feature('REEDS', 'Reed posts (wavy)', PAL['lime'],
        'clusters of 9 (pond bank) and 7 (plaza), 2 singles; 0.16-0.22 m, 1.2-2.5 m; one straight collider each, the wave drawn inside it',
        'Cradle, Trippy, Orbit (pole bonus), weave lines through the clusters')
REEDS_R1 = [(-9.4, -5.7, 0.18, 1.6), (-8.6, -4.8, 0.16, 2.2), (-9.9, -4.3, 0.20, 1.3), (-7.8, -5.5, 0.18, 1.9),
            (-8.3, -3.8, 0.22, 2.4), (-7.1, -4.5, 0.16, 1.5), (-6.6, -5.9, 0.20, 2.0), (-9.1, -3.1, 0.18, 1.8),
            (-7.5, -3.2, 0.20, 1.2)]
REEDS_R2 = [(4.6, -0.4, 0.18, 1.7), (5.4, 0.3, 0.20, 2.3), (6.3, -0.3, 0.16, 1.4), (4.9, 1.2, 0.20, 2.0),
            (6.0, 1.1, 0.18, 2.5), (5.6, 2.0, 0.16, 1.5), (6.9, 0.8, 0.20, 1.9)]
SINGLES = [('L1', -6.0, 5.0, 0.20, 2.0), ('L2', 1.2, -3.5, 0.20, 2.2)]
for grp, pts in (('R1', REEDS_R1), ('R2', REEDS_R2)):
    for i, (x, z, w, h) in enumerate(pts):
        B('REEDS', f'{grp}-{i + 1}', x - w / 2, 0, z - w / 2, x + w / 2, h, z + w / 2, 'lime')
        POSTS.append(f'REEDS/{grp}-{i + 1}')
for nm, x, z, w, h in SINGLES:
    B('REEDS', nm, x - w / 2, 0, z - w / 2, x + w / 2, h, z + w / 2, 'lime')
    POSTS.append(f'REEDS/{nm}')

# ---------------------------------------------------------------- hop bars
feature('HOPBARS', 'Hop bars (loop trio)', PAL['navy'],
        '3 bars 2.4 m wide, 0.08 m thick, clear underneath 0.8 / 1.5 / 2.5 m; 6 m apart',
        'Powerloop, Barani, Maverick at three heights; Matty over then back under')
for nm, cx, c in (('H1', -18.0, 0.8), ('H2', -12.0, 1.5), ('H3', -6.0, 2.5)):
    B('HOPBARS', f'{nm}-bar', cx - 1.2, c, 8.96, cx + 1.2, c + 0.08, 9.04, 'navy' if c >= 2.0 else 'butter')
    B('HOPBARS', f'{nm}-postW', cx - 1.32, 0, 8.94, cx - 1.2, c + 0.08, 9.06, 'butter')
    B('HOPBARS', f'{nm}-postE', cx + 1.2, 0, 8.94, cx + 1.32, c + 0.08, 9.06, 'butter')
    G(f'{nm}-under', 'HOPBARS', 'z', cx - 1.2, 0.0, 8.94, cx + 1.2, c, 9.06)
    LOOPS.append(dict(name=f'{nm} bar ({c} m)', f='HOPBARS', obj=f'{nm}-bar',
                      room=[cx - 1.2, None, 9.0 - 1.5, cx + 1.2, c + 0.08 + 1.5, 9.0 + 1.5]))

# ---------------------------------------------------------------- triple stacks
# The triple gate stack is a fixed standard (Ryan, 2026-12-01): three gates stacked straight up, each opening
# 28 x 28 in (0.711 m square), the same at every level, no stagger. Every stack here is built to it:
# a bar 0.06 m (the sim's thinnest box) under, between and over the openings, the bottom bar on the ground;
# frames 0.10 m deep along the flight (a gap volume needs 0.10). Total height 4 x 0.06 + 3 x 0.711 = 2.373 m.
TGS = 0.711
TGS_BAR = 0.06
TGS_DEPTH = 0.10
STACK_BARS = [(k * (TGS + TGS_BAR), k * (TGS + TGS_BAR) + TGS_BAR) for k in range(4)]
SLOTS = [(b1, b1 + TGS) for (_, b1) in STACK_BARS[:3]]
SH = STACK_BARS[-1][1]                                     # 2.373 m
feature('MONKEY', 'Monkey-bar stack (two TGS)', PAL['butter'],
        f'two end frames 3.6 m apart, each a triple gate stack (openings {TGS} m square at 0.06 / 0.83 / 1.60 m, '
        f'bars 0.06 m, {SH:.3f} m tall); monkey-bar ladder across the tops, rungs 0.40 m apart (0.34 m gaps)',
        'Two TGS in line (in low, out high), 7 rung gaps, loop over the ladder, under-ladder corridor')
MXC = 10.0
MX0, MX1 = MXC - TGS / 2 - TGS_BAR, MXC + TGS / 2 + TGS_BAR      # posts outside the opening
MI0, MI1 = MXC - TGS / 2, MXC + TGS / 2                          # the opening
for fr, z0 in (('N', 5.00), ('S', 8.60)):
    B('MONKEY', f'{fr}-postW', MX0, 0, z0, MI0, SH, z0 + TGS_DEPTH, 'navy')
    B('MONKEY', f'{fr}-postE', MI1, 0, z0, MX1, SH, z0 + TGS_DEPTH, 'navy')
    for j, (y0, y1) in enumerate(STACK_BARS):
        B('MONKEY', f'{fr}-bar{"ABCD"[j]}', MI0, y0, z0, MI1, y1, z0 + TGS_DEPTH, 'navy' if j == 3 else 'butter')
    for j, (y0, y1) in enumerate(SLOTS):
        G(f'monkey-{fr}{j + 1}', 'MONKEY', 'z', MI0, y0, z0, MI1, y1, z0 + TGS_DEPTH)
B('MONKEY', 'railW', MX0, STACK_BARS[3][0], 5.10, MI0, SH, 8.60, 'navy')
B('MONKEY', 'railE', MI1, STACK_BARS[3][0], 5.10, MX1, SH, 8.60, 'navy')
RUNGS = [5.5 + 0.4 * i for i in range(8)]
for i, zc in enumerate(RUNGS):
    B('MONKEY', f'rung{i + 1}', MI0, SH - 0.10, zc - 0.03, MI1, SH, zc + 0.03, 'navy')
for i in range(len(RUNGS) - 1):
    G(f'rung-gap-{i + 1}', 'MONKEY', 'y', MI0, SH - 0.10, RUNGS[i] + 0.03, MI1, SH, RUNGS[i + 1] - 0.03)
LOOPS.append(dict(name='monkey ladder', f='MONKEY', obj='rung4', room=[MX0 - 1.5, None, 5.10, MX1 + 1.5, SH + 1.5, 8.60]))

# The stack tower (was the climbing cube): a TGS on each of its four faces round an open 0.711 m shaft, so
# every face reads as a stack and none can be mistaken for anything else. Corner posts 0.10 m square; the
# face bars are 0.10 deep, so the shaft inside is the same 0.711 m square as the openings. Placed where the
# cacti were, centred on the swing's open middle bay (x 16.3): P3 window -> through the tower -> swing loop.
feature('CUBE', 'Stack tower (four TGS)', PAL['butter'],
        f'0.911 m square, {SH:.3f} m tall: a triple gate stack on every face ({TGS} m openings), round an open '
        f'{TGS} m shaft',
        'In one face and out any other at any level (12 openings), straight through, or climb or drop inside the shaft')
TC_X, TC_Z = 16.3, 0.0
CX0, CX1 = TC_X - TGS / 2 - 0.10, TC_X + TGS / 2 + 0.10
CZ0, CZ1 = TC_Z - TGS / 2 - 0.10, TC_Z + TGS / 2 + 0.10
TI0, TI1 = TC_X - TGS / 2, TC_X + TGS / 2          # opening across x (N and S faces)
TJ0, TJ1 = TC_Z - TGS / 2, TC_Z + TGS / 2          # opening across z (W and E faces)
for i, (x, z) in enumerate([(CX0, CZ0), (TI1, CZ0), (CX0, TJ1), (TI1, TJ1)]):
    B('CUBE', f'post{i + 1}', x, 0, z, x + 0.10, SH, z + 0.10, 'navy')
for j, (y0, y1) in enumerate(STACK_BARS):
    L = 'ABCD'[j]
    bc = 'navy' if j == 3 else 'butter'
    B('CUBE', f'N-bar{L}', TI0, y0, CZ0, TI1, y1, TJ0, bc)
    B('CUBE', f'S-bar{L}', TI0, y0, TJ1, TI1, y1, CZ1, bc)
    B('CUBE', f'W-bar{L}', CX0, y0, TJ0, TI0, y1, TJ1, bc)
    B('CUBE', f'E-bar{L}', TI1, y0, TJ0, CX1, y1, TJ1, bc)
for j, (y0, y1) in enumerate(SLOTS):
    G(f'tower-N{j + 1}', 'CUBE', 'z', TI0, y0, CZ0, TI1, y1, TJ0)
    G(f'tower-S{j + 1}', 'CUBE', 'z', TI0, y0, TJ1, TI1, y1, CZ1)
    G(f'tower-W{j + 1}', 'CUBE', 'x', CX0, y0, TJ0, TI0, y1, TJ1)
    G(f'tower-E{j + 1}', 'CUBE', 'x', TI1, y0, TJ0, CX1, y1, TJ1)

feature('SWING', 'Swing frame', PAL['navy'],
        '6.7 m beam, underside 2.5 m, 3 bays; swings in the outer bays, middle bay open (2.08 m)',
        'Powerloop / Barani / Maverick round the beam through the open bay (2.5 m clear), Matty')
SZ0, SZ1 = 12.54, 12.66
B('SWING', 'beam', 12.94, 2.5, SZ0, 19.66, 2.62, SZ1, 'navy')
for i, x in enumerate([12.94, 15.14, 17.34, 19.54]):
    B('SWING', f'post{i + 1}', x, 0, SZ0, x + 0.12, 2.62, SZ1, 'butter')
for i, c in enumerate([14.1, 18.5]):
    B('SWING', f'chain{i + 1}W', c - 0.23, 0.55, 12.57, c - 0.17, 2.5, 12.63, 'steel')
    B('SWING', f'chain{i + 1}E', c + 0.17, 0.55, 12.57, c + 0.23, 2.5, 12.63, 'steel')
    B('SWING', f'seat{i + 1}', c - 0.25, 0.49, 12.475, c + 0.25, 0.55, 12.725, 'pink')
G('swing-bay', 'SWING', 'z', 15.26, 0.0, SZ0, 17.34, 2.5, SZ1)
LOOPS.append(dict(name='swing beam (2.5 m)', f='SWING', obj='beam', room=[15.26, None, 12.6 - 1.5, 17.34, 2.62 + 1.5, 12.6 + 1.5]))

# ---------------------------------------------------------------- portal arches
feature('ARCHES', 'Portal arches', PAL['butter'],
        '3 square arches on a curve, openings 1.6 / 1.2 / 0.8 m (ground to bar), bars 0.10 m',
        'Gap passes at three sizes in one run; low loops over the tops (apex 2 m over the pass under)')
for nm, cx, cz, wo, ho, col in (('A1', 4.2, -5.2, 1.6, 1.6, 'butter'), ('A2', 7.4, -4.2, 1.2, 1.2, 'butter'),
                                ('A3', 10.4, -3.0, 0.8, 0.8, 'butter')):
    z0, z1 = cz - wo / 2, cz + wo / 2
    B('ARCHES', f'{nm}-postN', cx - 0.05, 0, z0 - 0.10, cx + 0.05, ho + 0.10, z0, col)
    B('ARCHES', f'{nm}-postS', cx - 0.05, 0, z1, cx + 0.05, ho + 0.10, z1 + 0.10, col)
    B('ARCHES', f'{nm}-top', cx - 0.05, ho, z0, cx + 0.05, ho + 0.10, z1, col)
    G(f'arch-{nm}', 'ARCHES', 'x', cx - 0.05, 0.0, z0, cx + 0.05, ho, z1)
LOOPS.append(dict(name='arch A1 top (1.6 m)', f='ARCHES', obj='A1-top', room=[4.2 - 1.5, None, -6.0, 4.2 + 1.5, 1.7 + 1.5, -4.4]))

# ---------------------------------------------------------------- culvert, peek panel, trees
# Moved 2026-12-02 from z 5-8 to the far end of the beginner patch, still on the pad's axis.
CV0, CV1 = -1.6, 1.4
feature('CULVERT', 'Culvert', PAL['steel'], 'box culvert 3.0 m long, bore 0.8 x 0.8 m, top 1.04 m; 10.5 m north of the pad',
        'Short tunnel at the end of the beginner patch; its gap volume runs its whole length (holds Proximity off)')
B('CULVERT', 'floor', -0.40, 0, CV0, 0.40, 0.12, CV1, 'steel')
B('CULVERT', 'roof', -0.52, 0.92, CV0, 0.52, 1.04, CV1, 'steel')
B('CULVERT', 'wallW', -0.52, 0, CV0, -0.40, 0.92, CV1, 'steel')
B('CULVERT', 'wallE', 0.40, 0, CV0, 0.52, 0.92, CV1, 'steel')
G('culvert', 'CULVERT', 'z', -0.40, 0.12, CV0, 0.40, 0.92, CV1)
PERCHES.append(dict(name='Culvert roof (1.04 m)', f='CULVERT', part='roof', x=0.0, z=(CV0 + CV1) / 2, top=1.04,
                    size='1.04 x 3.0 m'))

feature('PEEK', 'Peek-a-boo panel', PAL['pink'], '4.0 x 2.0 m wall, holes 0.30 / 0.45 / 0.60 m square at 1.0 m',
        'Gap passes at three widths (0.30 is 3 whoop footprints)')
QZ0, QZ1 = 10.94, 11.06
for nm, x0, x1 in (('s1', 2.5, 3.15), ('s2', 3.45, 4.275), ('s3', 4.725, 5.5), ('s4', 6.1, 6.5)):
    B('PEEK', nm, x0, 0, QZ0, x1, 2.0, QZ1, 'pink')
for nm, x0, x1, ylo, yhi in (('h30', 3.15, 3.45, 0.85, 1.15), ('h45', 4.275, 4.725, 0.775, 1.225),
                              ('h60', 5.5, 6.1, 0.70, 1.30)):
    B('PEEK', nm + '-below', x0, 0, QZ0, x1, ylo, QZ1, 'pink')
    B('PEEK', nm + '-above', x0, yhi, QZ0, x1, 2.0, QZ1, 'pink')
    G('peek-' + nm[1:], 'PEEK', 'z', x0, ylo, QZ0, x1, yhi, QZ1)

feature('TREES', 'Park trees', PAL['canopy'], '4 trees, 0.35 m trunks to 2.4 m, leafy canopy 3.0 m wide to 4.6 m',
        'Orbit / Cradle round a trunk under the canopy; a dark backdrop for gates')
for nm, cx, cz in (('T1', -20.2, -13.2), ('T2', -20.6, 12.8), ('T3', 20.8, 5.5), ('T4', -21.0, -3.0)):
    B('TREES', f'{nm}-trunk', cx - 0.175, 0, cz - 0.175, cx + 0.175, 2.4, cz + 0.175, 'cedar')
    POSTS.append(f'TREES/{nm}-trunk')
    B('TREES', f'{nm}-leaf', cx - 1.5, 2.4, cz - 1.5, cx + 1.5, 3.6, cz + 1.5, 'canopy')
    B('TREES', f'{nm}-crown', cx - 1.0, 3.6, cz - 1.0, cx + 1.0, 4.6, cz + 1.0, 'canopy')

# ---------------------------------------------------------------- beginner patch (Ryan, 2026-12-02)
# About 10 m of open floor in front of the pad with one easy feature: a wide, low arch on the pad's axis.
# The culvert moved to the patch's far end. PATCH is the floor kept clear (checked below).
# The tube's run-out lane (its tray's footprint carried on south) keeps 1 m of floor between it and the patch
# (Ryan, 2026-12-02), so a sliding quad and a beginner never share floor; the arch moved 0.3 m east with it
# and still spans the pad's axis.
TUBE_LANE = dict(x0=UX0, x1=UX1, z0=TUBE_END_Z + TRAY[0], z1=TUBE_END_Z + TRAY[0] + 8.0)
PATCH = dict(x0=round(UX1 + 1.0, 3), x1=2.4, z0=CV1 + 0.1, z1=11.8)
BA_X, BA_Z, BA_W, BA_H, BA_BAR = 0.3, 6.5, 2.4, 1.2, 0.12
feature('BEGIN', 'Beginner arch', PAL['butter'],
        f'{BA_W} m wide x {BA_H} m tall opening, {BA_BAR} m bars, 5.4 m in front of the pad; '
        f'{PATCH["z1"] - PATCH["z0"] + 0.1:.1f} m of open floor from the pad to the culvert',
        'First gap pass straight off the pad, wide and low; nothing else in the patch')
B('BEGIN', 'postW', BA_X - BA_W / 2 - BA_BAR, 0, BA_Z - BA_BAR / 2, BA_X - BA_W / 2, BA_H + BA_BAR, BA_Z + BA_BAR / 2, 'butter')
B('BEGIN', 'postE', BA_X + BA_W / 2, 0, BA_Z - BA_BAR / 2, BA_X + BA_W / 2 + BA_BAR, BA_H + BA_BAR, BA_Z + BA_BAR / 2, 'butter')
B('BEGIN', 'top', BA_X - BA_W / 2, BA_H, BA_Z - BA_BAR / 2, BA_X + BA_W / 2, BA_H + BA_BAR, BA_Z + BA_BAR / 2, 'butter')
G('arch-begin', 'BEGIN', 'z', BA_X - BA_W / 2, 0.0, BA_Z - BA_BAR / 2, BA_X + BA_W / 2, BA_H, BA_Z + BA_BAR / 2)

# ---------------------------------------------------------------- standard setups, true size (Ryan, 2026-12-02)
# Every Tricktionary setup in one map. Openings are the TGS standard, 28 x 28 in (0.711 m), bars 0.06 m,
# frames 0.10 m deep along the flight (a gap volume needs 0.10). Each stands in open air, away from the
# stacks, so none reads as part of anything else.
# Single gate: one TGS level standing on the ground, frame in the x = const plane (fly east-west through it).
SG_X, SG_Z = 14.6, -11.5
SG0, SG1 = SG_Z - TGS / 2, SG_Z + TGS / 2
SGH = TGS_BAR + TGS + TGS_BAR                                  # 0.831 m
feature('GATE', 'Single gate', PAL['butter'],
        f'{TGS} m square opening (28 in), bars {TGS_BAR} m, {TGS_DEPTH} m deep, on the ground, {SGH:.3f} m tall',
        'The standard single gate: gap pass either way, loops round its top bar, splits')
B('GATE', 'postN', SG_X - TGS_DEPTH / 2, 0, SG0 - TGS_BAR, SG_X + TGS_DEPTH / 2, SGH, SG0, 'butter')
B('GATE', 'postS', SG_X - TGS_DEPTH / 2, 0, SG1, SG_X + TGS_DEPTH / 2, SGH, SG1 + TGS_BAR, 'butter')
B('GATE', 'bar-bottom', SG_X - TGS_DEPTH / 2, 0, SG0, SG_X + TGS_DEPTH / 2, TGS_BAR, SG1, 'butter')
B('GATE', 'bar-top', SG_X - TGS_DEPTH / 2, TGS_BAR + TGS, SG0, SG_X + TGS_DEPTH / 2, SGH, SG1, 'navy')
G('gate-single', 'GATE', 'x', SG_X - TGS_DEPTH / 2, TGS_BAR, SG0, SG_X + TGS_DEPTH / 2, TGS_BAR + TGS, SG1)

# Gate cube: 28 in each way, a gate on all four sides and the top round an open 0.711 m cube of air.
# Corner posts 0.10 m square; side bars 0.10 m deep; the bottom bars 0.06 m on the ground (the TGS bar);
# the top bars 0.10 m tall so the top opening is a 0.10 m deep gap volume.
GC_X, GC_Z = -14.5, 5.3
GCI0, GCI1 = GC_X - TGS / 2, GC_X + TGS / 2
GCJ0, GCJ1 = GC_Z - TGS / 2, GC_Z + TGS / 2
GCO = (GCI0 - 0.10, GCI1 + 0.10, GCJ0 - 0.10, GCJ1 + 0.10)
GCT0, GCT1 = TGS_BAR + TGS, TGS_BAR + TGS + 0.10               # top bars 0.771-0.871 m
feature('GCUBE', 'Gate cube', PAL['butter'],
        f'{TGS} m openings (28 in) on four sides and the top round a {TGS} m cube of air; 0.911 m square, {GCT1:.3f} m tall',
        'In any side, out any other or up through the top; drop in from above; loops round it')
for i, (x, z) in enumerate([(GCO[0], GCO[2]), (GCI1, GCO[2]), (GCO[0], GCJ1), (GCI1, GCJ1)]):
    B('GCUBE', f'post{i + 1}', x, 0, z, x + 0.10, GCT1, z + 0.10, 'butter')
for lvl, (y0, y1), bc in (('bottom', (0.0, TGS_BAR), 'butter'), ('top', (GCT0, GCT1), 'navy')):
    B('GCUBE', f'N-{lvl}', GCI0, y0, GCO[2], GCI1, y1, GCJ0, bc)
    B('GCUBE', f'S-{lvl}', GCI0, y0, GCJ1, GCI1, y1, GCO[3], bc)
    B('GCUBE', f'W-{lvl}', GCO[0], y0, GCJ0, GCI0, y1, GCJ1, bc)
    B('GCUBE', f'E-{lvl}', GCI1, y0, GCJ0, GCO[1], y1, GCJ1, bc)
G('gcube-N', 'GCUBE', 'z', GCI0, TGS_BAR, GCO[2], GCI1, GCT0, GCJ0)
G('gcube-S', 'GCUBE', 'z', GCI0, TGS_BAR, GCJ1, GCI1, GCT0, GCO[3])
G('gcube-W', 'GCUBE', 'x', GCO[0], TGS_BAR, GCJ0, GCI0, GCT0, GCJ1)
G('gcube-E', 'GCUBE', 'x', GCI1, TGS_BAR, GCJ0, GCO[1], GCT0, GCJ1)
G('gcube-top', 'GCUBE', 'y', GCI0, GCT0, GCJ0, GCI1, GCT1, GCJ1)

# Dive gate: a flat gate (opening facing up), 28 in square, its frame 1.90-2.00 m up (6.2-6.6 ft), held out
# on one post on its north side so the air under it is open: fly over, dive down through, pull out under.
DG_X, DG_Z, DG_Y = 14.2, 7.0, 2.0
DGI0, DGI1 = DG_X - TGS / 2, DG_X + TGS / 2
DGJ0, DGJ1 = DG_Z - TGS / 2, DG_Z + TGS / 2
DGB = DG_Y - 0.10
feature('DIVEGATE', 'Dive gate', PAL['butter'],
        f'flat {TGS} m square opening (28 in), frame {DGB:.2f}-{DG_Y:.2f} m up (6.2-6.6 ft), bars {TGS_BAR} m, '
        'on one 0.12 m post',
        'Dive down through it from above and pull out underneath (2 m to the floor); climb up through it')
B('DIVEGATE', 'bar-N', DGI0 - TGS_BAR, DGB, DGJ0 - TGS_BAR, DGI1 + TGS_BAR, DG_Y, DGJ0, 'butter')
B('DIVEGATE', 'bar-S', DGI0 - TGS_BAR, DGB, DGJ1, DGI1 + TGS_BAR, DG_Y, DGJ1 + TGS_BAR, 'butter')
B('DIVEGATE', 'bar-W', DGI0 - TGS_BAR, DGB, DGJ0, DGI0, DG_Y, DGJ1, 'butter')
B('DIVEGATE', 'bar-E', DGI1, DGB, DGJ0, DGI1 + TGS_BAR, DG_Y, DGJ1, 'butter')
B('DIVEGATE', 'post', DG_X - 0.06, 0, DGJ0 - TGS_BAR - 0.12, DG_X + 0.06, DG_Y, DGJ0 - TGS_BAR, 'navy')
G('dive-gate', 'DIVEGATE', 'y', DGI0, DGB, DGJ0, DGI1, DG_Y, DGJ1)

LOOPS.append(dict(name='bridge over water', f='BRIDGE', obj='deck3', room=[-11.9, None, BZ0 - 1.5, -10.1, 2.6 + 1.5, BZ1 + 1.5]))
LOOPS.append(dict(name='bridge over land', f='BRIDGE', obj='deck4', room=[-5.9, None, BZ0 - 1.5, -3.8, 2.6 + 1.5, BZ1 + 1.5]))

# ================================================================= ramp proxies (detector / js-core list)
PROXY_LEN, PROXY_RISE = 0.25, 0.06


def ramp_top(b, a):
    return b['top0'] + (b['top1'] - b['top0']) * (a - b['a0']) / (b['a1'] - b['a0'])


def make_proxies():
    out = []
    for b in BOXES:
        if b['kind'] != 'ramp':
            continue
        L = b['a1'] - b['a0']
        rise = abs(b['top0'] - b['top1'])
        n = max(1, math.ceil(max(L / PROXY_LEN, rise / PROXY_RISE) - 1e-9))
        for i in range(n):
            s0, s1 = b['a0'] + L * i / n, b['a0'] + L * (i + 1) / n
            t0, t1 = ramp_top(b, s0), ramp_top(b, s1)
            y0, y1 = min(t0, t1) - b['thick'], max(t0, t1)
            if b['axis'] == 'x':
                mn, mx = [s0, y0, b['min'][2]], [s1, y1, b['max'][2]]
            else:
                mn, mx = [b['min'][0], y0, s0], [b['max'][0], y1, s1]
            out.append(dict(f=b['f'], part=f"{b['part']}~{i + 1}", kind='proxy', min=[r4(v) for v in mn],
                            max=[r4(v) for v in mx], col=b['col'], of=b['part']))
    return out


PROXIES = make_proxies()
DET = [b for b in BOXES if b['kind'] == 'box'] + PROXIES


def proxy_bounds(part_prefix, a_lo, a_hi, axis_i, side):
    """Highest top (side='top') or lowest bottom (side='bottom') of the proxies of ramps whose part starts
    with part_prefix, over the along-axis window (overlap > 0.3 mm, the repo's gap rule)."""
    vals = []
    for p in PROXIES:
        if not p['of'].startswith(part_prefix):
            continue
        if min(a_hi, p['max'][axis_i]) - max(a_lo, p['min'][axis_i]) > 0.0003:
            vals.append(p['max'][1] if side == 'top' else p['min'][1])
    return max(vals) if side == 'top' else min(vals)


# gaps that sit against ramps: sized against the proxies, which is what the repo's gap test reads
xu = 0.6
G('slide-under', 'SLIDE', 'z', -1.2, 0.0, OZ0 - 0.08, xu, round(proxy_bounds('bed', -1.2, xu, 0, 'bottom') - 0.003, 3),
  OZ1 + 0.08)
z = TZ1 + sum(run for run, _ in TUBE_PROFILE[:TUBE_OPEN])     # the bore starts where the roof does
k = 0
while z < TUBE_END_Z - 1e-6:
    z1 = min(z + 0.5, TUBE_END_Z)
    lo = proxy_bounds('floor', z, z1, 2, 'top') + 0.003
    hi = proxy_bounds('roof', z, z1, 2, 'bottom') - 0.003
    k += 1
    G(f'tube-{k}', 'TUBE', 'z', UI0, round(lo, 3), round(z, 3), UI1, round(hi, 3), round(z1, 3))
    z = z1

# ================================================================= models
K_DRAG = K_FRONT          # a quad resting on its rims lies parallel to the slope: frontal area along the slide


def slide_run(profile, mu, v0=0.0, dt=1e-4):
    """Motors off, upright on the rims, from rest at the top. Along the slope:
    a = g (sin t - mu cos t) - 0.55 v cos^2 t - k v^2. Crease impact = v sin(dtheta) where the slope flattens."""
    v, rows, creases, prev = v0, [], [], None
    for run, deg in profile:
        th = math.radians(deg)
        if prev is not None and v > 0:
            creases.append((prev, deg, round(v * math.sin(math.radians(prev - deg)), 2)))
        L, s = run / math.cos(th), 0.0
        while s < L:
            a = G_ * (math.sin(th) - mu * math.cos(th)) - BRAKE * v * math.cos(th) ** 2 - K_DRAG * v * v
            if v <= 0 and a <= 0:
                rows.append((deg, round(L, 2), 0.0, f'stops {s:.2f} m in'))
                return rows, 0.0, creases
            v = max(0.0, v + a * dt)
            s += v * dt
        rows.append((deg, round(L, 2), round(v, 2), ''))
        prev = deg
    return rows, v, creases


def slide_timing(profile, mu, v0, start_frac=0.5, runout=1, dt=1e-4):
    """The slide disarm: touch down part way down the first segment (start_frac of it) moving v0 m/s along it,
    disarm, slide dead to the end. Returns the time to the run-out, the total to the end (or to a stop),
    the speed into the run-out and off the end. Same model as slide_run."""
    v, t, t_run, v_run = v0, 0.0, None, None
    for k, (run, deg) in enumerate(profile):
        th = math.radians(deg)
        if k == len(profile) - runout:
            t_run, v_run = t, v
        L = run / math.cos(th)
        s = L * start_frac if k == 0 else 0.0
        while s < L:
            a = G_ * (math.sin(th) - mu * math.cos(th)) - BRAKE * v * math.cos(th) ** 2 - K_DRAG * v * v
            if v <= 0 and a <= 0:
                return dict(t_run=t_run, v_run=v_run, t_end=t, v_end=0.0, stops=f'{deg} deg segment, {s:.2f} m in')
            v = max(0.0, v + a * dt)
            s += v * dt
            t += dt
    return dict(t_run=t_run, v_run=v_run, t_end=t, v_end=v, stops=None)


def stop_distance(v, mu, dt=1e-4):
    s = 0.0
    while v > 0:
        v -= (mu * G_ + BRAKE * v + K_DRAG * v * v) * dt
        s += max(v, 0) * dt
    return s


def dive_drops(thrust_frac, vh0=3.0, t_roll=0.25, settle=0.42, dt=1e-3):
    """Point-mass dive with the core's quadratic drag (plan area vertical, front area horizontal).
    Roll in to inverted over t_roll with motors off; then inverted thrust (thrust_frac x 3.85 g, down).
    The Dive detector is held off while the roll-in's rotation segment is open: it settles after
    `settle` s inverted at low rate (sim-tricks.js). Trigger: vz < -6.5, |v| > 8. Score: 3.4 m below.
    Recovery: roll upright 0.25 s motors off, then full thrust up until vz >= 0.
    Returns drops below the roll-in point (trigger, score, bottom) and the speed at the score."""
    h, vh, vz, t = 0.0, vh0, 0.0, 0.0
    trig = score = None
    vscore = None
    while True:
        sp = math.hypot(vh, vz)
        thrust = 0.0 if t < t_roll else -thrust_frac * TW_PUNCH * G_
        az = -G_ + thrust - K_PLAN * sp * vz
        ah = -K_FRONT * sp * vh
        vz += az * dt
        vh += ah * dt
        h += vz * dt
        t += dt
        if trig is None and t >= t_roll + settle and vz < -6.5 and math.hypot(vh, vz) > 8:
            trig = h
        if trig is not None and score is None and h <= trig - 3.4:
            score, vscore = h, math.hypot(vh, vz)
            break
        if t > 6:
            return None
    t2 = 0.0
    while vz < 0:
        sp = math.hypot(vh, vz)
        thrust = 0.0 if t2 < 0.25 else TW_PUNCH * G_
        vz += (-G_ + thrust - K_PLAN * sp * vz) * dt
        vh += (-K_FRONT * sp * vh) * dt
        h += vz * dt
        t2 += dt
    return dict(trigger=-trig, score=-score, bottom=-h, vscore=vscore)


DIVE_MODEL = {f: dive_drops(f) for f in (0.5, 0.75, 1.0)}
UNPOWERED = dive_drops(0.0)


def dive_spot(nm, where, floor, x, z, approach):
    need = {}
    for f, m in DIVE_MODEL.items():
        if m:
            need[f] = round(floor + 0.5 + m['bottom'], 1)
    DIVES.append(dict(name=nm, where=where, floor=floor, x=x, z=z, approach=approach, rollin=need))


dive_spot('D1', 'Mast dive: off the top, down the tower north face, pull out north/east', 0.0, -2.5, -11.6,
          'from over the mast heading north')
dive_spot('D2', 'P3 window dive: through the outer half of the NE window, pull out south (x >= 20.2)', 0.0, 20.4, -12.2,
          'from the north-west, along the hedge')
dive_spot('D4', 'Splash dive over the pond, dive and pull out along x', 0.06, -12.0, -11.2,
          'along x from the east, pull out heading west over water')

# ================================================================= example lines (plan waypoints x, z)
LINES = [
    dict(name='1 Up the tube', col='#E4007C',
         pts=[(0, 12.5), (0, 9.0), (0, 4.2), (-1.4, 3.0), (-2.5, 2.6), (-2.5, 2.0), (-2.5, -7.6), (-2.5, -9.0),
              (-2.5, -10.7), (-0.6, -12.4), (2.0, -13.4), (8.0, -13.6), (14.0, -13.6), (18.6, -13.4), (20.4, -12.2),
              (20.5, -10.0), (20.4, -8.6), (18.8, -6.0), (17.0, -3.0), (16.3, -0.46), (16.3, 0.46), (16.3, 6.0),
              (16.3, 11.2), (16.3, 12.6), (16.3, 14.0)],
         marks=[('cradle', -1.37, -10.13, 'Cradle the mast, 7-8.6 m'), ('gap', 0.0, 6.5, 'beginner arch'),
                ('gap', -2.5, 1.0, 'tube mouth'), ('gap', 16.3, -0.46, 'tower N face'), ('gap', 16.3, 0.46, 'S face'),
                ('loop', 16.3, 12.6, 'swing-bay powerloop')]),
    dict(name='2 Water run', col='#00A6D6',
         pts=[(-6.0, 12.6), (-6.0, 9.0), (-6.0, 7.0), (-7.6, 5.6), (-10.6, 6.2), (-12.0, 7.4), (-12.0, 9.0),
              (-12.0, 10.8), (-14.4, 11.2), (-16.6, 10.2), (-18.0, 9.0), (-18.0, 7.0), (-17.2, 4.4), (-16.2, 3.0),
              (-15.0, 2.0), (-13.4, 1.0), (-12.4, 1.6), (-11.5, 1.5), (-10.4, 2.4), (-9.0, 2.0), (-8.0, 1.8), (-7.0, 1.0),
              (-7.0, -1.6), (-8.3, -2.5), (-8.0, -3.2), (-7.7, -4.1), (-8.2, -5.15), (-8.6, -6.3), (-8.2, -7.6),
              (-8.0, -10.4), (-8.0, -11.2), (-12.0, -11.2), (-15.6, -11.7), (-18.4, -11.2), (-19.0, -10.0),
              (-18.85, -9.0), (-16.0, -9.0), (-12.0, -9.0), (-8.0, -9.0), (-4.6, -9.0), (-2.5, -9.0), (0.0, -9.0),
              (1.6, -9.0), (2.2, -7.2), (0.2, -5.4), (-5.0, -6.4), (-5.0, -9.0), (-5.0, -10.8), (-5.0, -6.2)],
         marks=[('loop', -6.0, 9.0, 'Powerloop H3 (2.5)'), ('loop', -12.0, 9.0, 'Barani H2 (1.5)'),
                ('loop', -18.0, 9.0, 'Maverick H1 (0.8)'), ('gap', -8.0, -3.2, 'reed weave'),
                ('gap', -12.0, -9.0, 'pier gates east'), ('gap', -2.5, -9.0, 'tower base'),
                ('loop', -5.0, -9.0, 'Matty')]),
    dict(name='3 Stack and swing', col='#7A2BE0',
         pts=[(5.8, 13.4), (5.8, 11.0), (5.8, 8.6), (8.0, 4.0), (10.0, 3.6), (10.0, 5.05), (10.0, 6.8), (10.0, 8.65),
              (10.4, 10.2), (12.8, 10.6), (15.2, 11.0), (16.3, 11.4), (16.3, 12.6), (16.3, 13.8), (16.4, 11.0),
              (16.3, 6.0), (16.3, 0.46), (16.3, 0.1), (16.0, 0.0), (15.84, 0.0), (12.0, -0.8), (8.2, -1.0), (7.3, -0.9),
              (6.3, -1.0), (4.0, -2.6), (2.2, -2.7), (1.2, -2.8), (0.2, -3.5), (1.2, -4.3), (2.4, -4.2)],
         marks=[('gap', 5.8, 11.0, 'peek 0.60'), ('gap', 10.0, 5.05, 'N1 low'), ('gap', 10.0, 8.65, 'S3 high'),
                ('loop', 16.3, 12.6, 'Powerloop x2, swing 2.5'), ('gap', 16.3, 0.46, 'tower S in'),
                ('gap', 15.84, 0.0, 'W out'), ('orbit', 6.3, -0.3, 'Trippy round R2-3, r 0.7'),
                ('cradle', 1.2, -3.5, 'Cradle L2')]),
]

# ================================================================= checks
TOL = 1e-6
AX = {'x': 0, 'y': 1, 'z': 2}


def y_interval(b, a_lo, a_hi):
    if b['kind'] != 'ramp':
        return b['min'][1], b['max'][1]
    lo_a, hi_a = max(a_lo, b['a0']), min(a_hi, b['a1'])
    if hi_a < lo_a:
        lo_a = hi_a = min(max(a_lo, b['a0']), b['a1'])
    tops = (ramp_top(b, lo_a), ramp_top(b, hi_a))
    return min(tops) - b['thick'], max(tops)


def ov(a0, a1, b0, b1):
    return min(a1, b1) - max(a0, b0)


def pair_y(p, q):
    def win(b, o):
        if b['kind'] != 'ramp':
            return None
        i = AX[b['axis']]
        return max(b['min'][i], o['min'][i]), min(b['max'][i], o['max'][i])
    w1, w2 = win(p, q), win(q, p)
    return (y_interval(p, *w1) if w1 else (p['min'][1], p['max'][1]),
            y_interval(q, *w2) if w2 else (q['min'][1], q['max'][1]))


def vertical_gap(p, q):
    """The smallest vertical gap between two records over their shared footprint, ramps taken as planes
    (linear along their axis, so the ends of the shared window bound it). Negative when they overlap."""
    ramp = p if p['kind'] == 'ramp' else q
    i = AX[ramp['axis']]
    lo, hi = max(p['min'][i], q['min'][i]), min(p['max'][i], q['max'][i])

    def span(b, a):
        if b['kind'] != 'ramp':
            return b['min'][1], b['max'][1]
        if b['axis'] != ramp['axis']:
            return b['min'][1], b['max'][1]
        t = ramp_top(b, min(max(a, b['a0']), b['a1']))
        return t - b['thick'], t

    gaps = []
    for a in (lo, hi):
        (p0, p1), (q0, q1) = span(p, a), span(q, a)
        gaps.append(max(q0 - p1, p0 - q1))
    if (gaps[0] > 0) != (gaps[1] > 0):
        return min(gaps)
    return min(gaps)


def filled(p, q, axis, recs):
    """True when a third record covers the slot between p and q (stair slices fill their own seams)."""
    k = AX[axis]
    lo = min(p['max'][k], q['max'][k])
    hi = max(p['min'][k], q['min'][k])
    reg_min, reg_max = [0, 0, 0], [0, 0, 0]
    for m in range(3):
        if m == k:
            reg_min[m], reg_max[m] = lo, hi
        else:
            reg_min[m] = max(p['min'][m], q['min'][m])
            reg_max[m] = min(p['max'][m], q['max'][m])
    for r in recs:
        if r is p or r is q:
            continue
        if all(r['min'][m] <= reg_min[m] + 1e-6 and r['max'][m] >= reg_max[m] - 1e-6 for m in (0, 2)) and                 ov(r['min'][1], r['max'][1], reg_min[1], reg_max[1]) > 0:
            return True
    return False


def check_authoring(records=None):
    """Core list (boxes exact, ramps exact). Ramp thickness measured across the slope."""
    BOXES_ = BOXES if records is None else records
    issues = []
    for b in BOXES_:
        dims = [b['max'][i] - b['min'][i] for i in range(3)]
        if b['kind'] == 'ramp':
            dims[1] = b['tperp']
        if min(dims) < 0.06 - TOL:
            issues.append(f"{b['f']}/{b['part']}: thinner than 6 cm ({min(dims):.3f})")
        lo = b['min'][1]
        if TOL < lo < 0.15 - TOL:
            issues.append(f"{b['f']}/{b['part']}: bottom {lo:.3f} m, neither on the ground nor 15 cm up")
    for i in range(len(BOXES_)):
        for j in range(i + 1, len(BOXES_)):
            p, q = BOXES_[i], BOXES_[j]
            if p.get('of') and q.get('of') and p['f'] == q['f']:
                continue   # slices of one slide touch or overlap by construction
            ox = ov(p['min'][0], p['max'][0], q['min'][0], q['max'][0])
            oz = ov(p['min'][2], p['max'][2], q['min'][2], q['max'][2])
            (py0, py1), (qy0, qy1) = pair_y(p, q)
            oy = ov(py0, py1, qy0, qy1)
            gy = -oy
            if 'ramp' in (p['kind'], q['kind']) and ox > 0.005 and oz > 0.005:
                gy = vertical_gap(p, q)     # a slope's gap is a line, not a range: take it point by point
                oy = -gy
            for gap, o1, o2, axis in ((-ox, oy, oz, 'x'), (gy, ox, oz, 'y'), (-oz, ox, oy, 'z')):
                if o1 > 0.005 and o2 > 0.005 and TOL < gap <= 0.10 + TOL and not filled(p, q, axis, BOXES_):
                    issues.append(f"slot {gap * 100:.1f} cm on {axis}: {p['f']}/{p['part']} - {q['f']}/{q['part']}")
    return issues


def group_boxes(boxes):
    n = len(boxes)
    parent = list(range(n))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    ext = lambda b, k: b['max'][k] - b['min'][k]
    for i in range(n):
        for j in range(i + 1, n):
            p, q = boxes[i], boxes[j]
            if ov(p['min'][0], p['max'][0], q['min'][0], q['max'][0]) < -0.05 or \
               ov(p['min'][2], p['max'][2], q['min'][2], q['max'][2]) < -0.05:
                continue
            for k in range(3):
                least = min(min(ext(p, m) for m in range(3)), min(ext(q, m) for m in range(3)))
                tol = max(0.03, 0.12 * least)
                touch = abs(p['max'][k] - q['min'][k]) <= tol or abs(q['max'][k] - p['min'][k]) <= tol
                if not touch or ext(p, k) <= tol or ext(q, k) <= tol:
                    continue
                if all(ov(p['min'][m], p['max'][m], q['min'][m], q['max'][m]) >= 0.8 * max(ext(p, m), ext(q, m))
                       for m in range(3) if m != k):
                    parent[find(i)] = find(j)
    groups = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(boxes[i])
    return list(groups.values())


def is_post(group, all_boxes):
    mn = [min(b['min'][k] for b in group) for k in range(3)]
    mx = [max(b['max'][k] for b in group) for k in range(3)]
    w, d, h = mx[0] - mn[0], mx[2] - mn[2], mx[1] - mn[1]
    if max(w, d) > 0.5 + TOL or min(w, d) < 0.6 * max(w, d) - TOL:
        return False, f'footprint {w:.2f} x {d:.2f}'
    standing = mn[1] <= 0.05
    if not standing:
        for o in all_boxes:
            if o not in group and abs(o['max'][1] - mn[1]) <= 0.03 and ov(o['min'][0], o['max'][0], mn[0], mx[0]) > 0 \
                    and ov(o['min'][2], o['max'][2], mn[2], mx[2]) > 0:
                standing = True
    if h >= 1.0 - TOL and standing:
        return True, f'tall {h:.2f} m'
    if h >= 0.31 and mn[1] <= 0.05 and h >= 3 * max(w, d):
        return True, f'leg {h:.2f} m'
    return False, f'h {h:.2f}, standing {standing}'


def check_posts():
    groups = group_boxes(DET)
    gid = {}
    for gi, g in enumerate(groups):
        for b in g:
            gid[f"{b['f']}/{b['part']}"] = gi
    rows = []
    for name in POSTS:
        g = groups[gid[name]]
        ok, why = is_post(g, DET)
        b = next(b for b in DET if f"{b['f']}/{b['part']}" == name)
        pole = max(b['max'][0] - b['min'][0], b['max'][2] - b['min'][2]) <= 0.5 and b['max'][1] - b['min'][1] >= 1.0
        rows.append((name, ok, why, len(g), pole))
    n_posts = sum(1 for g in groups if is_post(g, DET)[0])
    return rows, n_posts


def same_box(a, b):
    """sim-tricks.js sameBoxAt: within 2.0 m across (read as the larger per-axis footprint gap),
    underside and top each within 1.0 m."""
    gx = max(0.0, max(a['min'][0], b['min'][0]) - min(a['max'][0], b['max'][0]))
    gz = max(0.0, max(a['min'][2], b['min'][2]) - min(a['max'][2], b['max'][2]))
    return max(gx, gz) <= 2.0 and abs(a['min'][1] - b['min'][1]) <= 1.0 and abs(a['max'][1] - b['max'][1]) <= 1.0


def check_loops():
    out = []
    for lp in LOOPS:
        obj = next(b for b in DET if b['f'] == lp['f'] and b['part'] == lp['obj'])
        group = [obj] + [b for b in DET if b is not obj and same_box(obj, b)]   # direct, as sameBoxAt
        foreign = [f"{b['f']}/{b['part']}" for b in group if b['f'] != lp['f']]
        r = list(lp['room'])
        r[1] = max(0.0, obj['min'][1] - 2.5)
        intr = [f"{b['f']}/{b['part']}" for b in DET if b not in group
                and all(ov(r[k], r[k + 3], b['min'][k], b['max'][k]) > 0.005 for k in range(3))]
        out.append(dict(name=lp['name'], under=obj['min'][1], joins=foreign, intruders=intr, size=len(group)))
    return out


def check_gaps():
    """The repo's rule (tools/test_sim_tricks.mjs): no AABB overlap with a collider (> 1e-3 scene units on every
    axis), a wall on a side, unique name; plus depth >= 0.10 (GAP_MIN_DEPTH_M). Run on the detector list."""
    out, names = [], set()
    eps = 1e-3 / 3.5
    for g in GAPS:
        hits = [f"{b['f']}/{b['part']}" for b in DET
                if all(ov(b['min'][k], b['max'][k], g['min'][k], g['max'][k]) > eps for k in range(3))]
        k = AX[g['axis']]
        depth = g['max'][k] - g['min'][k]
        side = False
        for b in DET:
            for m in (0, 1, 2):
                if m == k:
                    continue
                for face, lo in ((g['min'][m], True), (g['max'][m], False)):
                    bf = b['max'][m] if lo else b['min'][m]
                    if abs(bf - face) <= 0.011 and all(ov(g['min'][o], g['max'][o], b['min'][o], b['max'][o]) > 0.005
                                                       for o in (0, 1, 2) if o != m):
                        side = True
            if side:
                break
        cross = [g['max'][o] - g['min'][o] for o in (0, 1, 2) if o != k]
        out.append(dict(name=g['name'], f=g['f'], axis=g['axis'], depth=round(depth, 3),
                        opening=f"{cross[0]:.2f} x {cross[1]:.2f}", hits=hits, wall=side, dup=g['name'] in names))
        names.add(g['name'])
    return out


def seg_dist(p, a, b):
    ax, az = a
    bx, bz = b
    px, pz = p
    dx, dz = bx - ax, bz - az
    L2 = dx * dx + dz * dz
    t = 0 if L2 == 0 else max(0, min(1, ((px - ax) * dx + (pz - az) * dz) / L2))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def rect_seg_dist(b, a, c):
    """Plan distance from segment a-c to the footprint rectangle of b (0 if they cross)."""
    x0, z0, x1, z1 = b['min'][0], b['min'][2], b['max'][0], b['max'][2]
    for i in range(41):
        t = i / 40
        px, pz = a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t
        if x0 <= px <= x1 and z0 <= pz <= z1:
            return 0.0
    corners = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    d = min(seg_dist(q, a, c) for q in corners)
    for p in (a, c):
        dx = max(x0 - p[0], 0, p[0] - x1)
        dz = max(z0 - p[1], 0, p[1] - z1)
        d = min(d, math.hypot(dx, dz))
    return d


def check_lines():
    """Plan clearance of each line segment to standing thin things (posts, stems, legs, trunks, columns),
    the obstacles a low line could hit. Lines carry no height, so this flags plan clearance under 0.25 m."""
    thin = [b for b in DET if b['min'][1] <= 0.05 and b['max'][1] >= 1.0
            and max(b['max'][0] - b['min'][0], b['max'][2] - b['min'][2]) <= 0.6]
    out = []
    for ln in LINES:
        for a, c in zip(ln['pts'], ln['pts'][1:]):
            for b in thin:
                d = rect_seg_dist(b, a, c)
                if d < 0.25:
                    out.append(f"{ln['name']}: {a}->{c} {d:.2f} m from {b['f']}/{b['part']}")
    return out


def pond_poly(n=48):
    return [(POND['cx'] + POND['rx'] * math.cos(2 * math.pi * i / n), POND['cz'] + POND['rz'] * math.sin(2 * math.pi * i / n))
            for i in range(n)]



# ---------------------------------------------------------------- art (Part 2; drawn only, no physics)
# Floor bands: the poured rubber's wave bands over the cobalt base. Each band's centre line is
# z = c + a1 sin(x k1 + p1) + a2 sin(x k2 + p2), half-width `half`, metres (sim-look.js opts.bands).
FLOOR_BASE = 'cobalt'
FLOOR_BANDS = [dict(c=zc, half=1.4, a1=1.6, k1=1 / 5.5, p1=zc, a2=0.8, k2=1 / 2.3, p2=0.0, col=key)
               for zc, key in [(-11.0, 'skyblue'), (-4.0, 'lilac'), (3.0, 'skyblue'), (10.0, 'lilac')]]


def band_centre(b, x):
    return b['c'] + b['a1'] * math.sin(x * b['k1'] + b['p1']) + b['a2'] * math.sin(x * b['k2'] + b['p2'])


# Round to look at: thin uprights (posts, legs, stems, reeds, trunks, chains) as cylinders, and the
# cacti's arms along their length; the collider stays the box. The triple gate stacks (CUBE, MONKEY)
# keep square tube, as gate frames are. Edge lines: the built structures' broad parts only (decks,
# crown, culvert, panels, steps), never a thin part, a round, a plant, the hedge, a parasol's canvas or
# a slide's slices.
SQUARE_FEATURES = {'CUBE', 'MONKEY', 'SLIDE', 'TUBE', 'HEDGE', 'GATE', 'GCUBE', 'DIVEGATE'}
EDGE_FEATURES = {'TOWER', 'BRIDGE', 'MONKEY', 'CUBE', 'SWING', 'ARCHES', 'CULVERT', 'PEEK', 'HOPBARS', 'PAD'}


def art_flags(b):
    """(round, edge) for a record: round '' | 'x' | 'y' | 'z'; edge 0 | 1."""
    w, h, d = (b['max'][i] - b['min'][i] for i in range(3))
    rnd = ''
    if b['f'] not in SQUARE_FEATURES and b['kind'] == 'box':
        if max(w, d) <= 0.45 and h >= 2.5 * max(w, d):
            rnd = 'y'
        elif b['f'] == 'CACTUS':
            rnd = 'x' if w >= d else 'z'
    leg = b['f'] in ('SLIDE', 'TUBE') and b['part'].startswith('leg')
    # A thin part (two sides <= 0.25 m: a rail, a bar, a post) keeps its paint: at a few metres the
    # look's light lines would cover it and turn it white.
    thin = sorted((w, h, d))[1] <= 0.25
    edge = 1 if not rnd and not thin and (b['f'] in EDGE_FEATURES or leg) else 0
    return rnd, edge


# The tree line: two staggered rows of box trees beyond the respawn bounds, all round (notes 7 rule
# 4: the backdrop of a gate or a post at whoop height is foliage, not the pale horizon). Drawn only.
def make_backdrop():
    import random
    rnd = random.Random(7)
    out = []
    sb = BOUNDS['soft']
    m = BOUNDS['respawn_margin']
    for row, inset in ((0, 4.5), (1, 9.0)):
        hx, hz = sb['x1'] + m + inset, sb['z1'] + m + inset
        per = 4 * (hx + hz)
        n = int(per / (6.2 if row == 0 else 7.0))
        for i in range(n):
            t = (i + 0.5 * row + rnd.uniform(-0.25, 0.25)) / n * per
            if t < 2 * hx:
                x, z = -hx + t, -hz
            elif t < 2 * hx + 2 * hz:
                x, z = hx, -hz + (t - 2 * hx)
            elif t < 4 * hx + 2 * hz:
                x, z = hx - (t - 2 * hx - 2 * hz), hz
            else:
                x, z = -hx, hz - (t - 4 * hx - 2 * hz)
            x += rnd.uniform(-1.2, 1.2)
            z += rnd.uniform(-1.2, 1.2)
            s = rnd.uniform(1.15, 1.75) * (1.1 if row else 1.0)
            tr, th = 0.22 * s, rnd.uniform(1.6, 2.2) * s
            lw, lh = rnd.uniform(2.6, 3.2) * s, rnd.uniform(1.0, 1.4) * s
            cw, ch = lw * rnd.uniform(0.6, 0.72), lh * rnd.uniform(0.7, 0.9)
            k = f'B{row}{i:02d}'
            out.append(dict(part=k + '-trunk', col='cedar', min=[x - tr, 0, z - tr], max=[x + tr, th, z + tr]))
            out.append(dict(part=k + '-leaf', col='canopy', min=[x - lw / 2, th, z - lw / 2], max=[x + lw / 2, th + lh, z + lw / 2]))
            out.append(dict(part=k + '-crown', col='canopy', min=[x - cw / 2, th + lh, z - cw / 2], max=[x + cw / 2, th + lh + ch, z + cw / 2]))
    return out


BACKDROP = make_backdrop()


# ---------------------------------------------------------------- layout version (Ryan, 2026-12-01)
# "The layout file is the single source. Any session that builds from it regenerates before testing,
# and says which layout version it used." The version is the first 12 hex of a sha256 over the
# geometry only (site, bounds, spawn, pond, the core records, the detector proxies, the gaps), colour
# keys dropped, so a colour-only edit leaves it unchanged.
def layout_version():
    import hashlib
    strip = lambda recs: [{k: v for k, v in r.items() if k != 'col'} for r in recs]
    geo = dict(site=SITE, bounds=BOUNDS, spawn=SPAWN, pond=POND, core=strip(BOXES), detector_proxies=strip(PROXIES), gaps=GAPS)
    return hashlib.sha256(json.dumps(geo, sort_keys=True, separators=(',', ':')).encode('utf-8')).hexdigest()[:12]

SETUPS = ('GATE', 'GCUBE', 'DIVEGATE', 'BEGIN')


def box_dist(a, b):
    """3D gap between two boxes (0 when they touch or overlap)."""
    return math.sqrt(sum(max(0.0, a['min'][k] - b['max'][k], b['min'][k] - a['max'][k]) ** 2 for k in range(3)))


def check_setups():
    """Open air round each new setup: the nearest collider of any other feature, in 3D and in plan, and
    whether anything stands over its footprint."""
    out = []
    for f in SETUPS:
        own = [b for b in DET if b['f'] == f]
        mn = [min(b['min'][k] for b in own) for k in range(3)]
        mx = [max(b['max'][k] for b in own) for k in range(3)]
        bb = dict(min=mn, max=mx)
        best, plan_best, over = None, None, []
        for b in DET:
            if b['f'] == f or b['f'] == 'HEDGE':
                continue
            d = box_dist(bb, b)
            pd = math.hypot(max(0.0, mn[0] - b['max'][0], b['min'][0] - mx[0]), max(0.0, mn[2] - b['max'][2], b['min'][2] - mx[2]))
            if best is None or d < best[0]:
                best = (d, f"{b['f']}/{b['part']}")
            if plan_best is None or pd < plan_best[0]:
                plan_best = (pd, f"{b['f']}/{b['part']}", b['min'][1], b['max'][1])
            if pd == 0 and b['min'][1] >= mx[1]:
                over.append(f"{b['f']}/{b['part']}")
        stacks = min(box_dist(bb, b) for b in DET if b['f'] in ('MONKEY', 'CUBE'))
        out.append(dict(f=f, size=[round(mx[k] - mn[k], 3) for k in range(3)], nearest=best, plan=plan_best,
                        overhead=over, stacks=round(stacks, 2)))
    return out


EXITS = [
    # name, start x, z, direction (dx, dz), the bed's half width (lips/walls included)
    ('Open slide', OPEN_SEGS[-1][1], (OZ0 + OZ1) / 2, (1, 0), (OZ1 - OZ0) / 2 + 0.08),
    ('Tube slide', (UX0 + UX1) / 2, TUBE_END_Z + TRAY[0], (0, 1), (UX1 - UX0) / 2),
]


def check_exits(length=10.0, hmax=3.0, look=3.0):
    """What a quad flying straight out of each slide's end meets: every collider below hmax whose footprint is
    ahead within `length` and within `look` m of the centre line, nearest to the line first."""
    out = {}
    for name, x0, z0, (dx, dz), half in EXITS:
        rows = []
        for b in DET:
            if b['min'][1] >= hmax or b['f'] in ('SLIDE', 'TUBE'):
                continue
            if dx:
                a0, a1 = sorted(((b['min'][0] - x0) * dx, (b['max'][0] - x0) * dx))
                c0, c1 = b['min'][2] - z0, b['max'][2] - z0
            else:
                a0, a1 = sorted(((b['min'][2] - z0) * dz, (b['max'][2] - z0) * dz))
                c0, c1 = b['min'][0] - x0, b['max'][0] - x0
            if a1 <= 0 or a0 > length:
                continue
            lat = 0.0 if c0 <= 0 <= c1 else min(abs(c0), abs(c1))
            if lat <= look:
                rows.append(dict(part=f"{b['f']}/{b['part']}", ahead=round(max(a0, 0.0), 2), centre=round(lat, 2),
                                 edge=round(lat - half, 2)))
        rows.sort(key=lambda r: (r['centre'], r['ahead']))
        out[name] = rows
    return out


def check_patch():
    """The beginner patch's floor: nothing in it up to 4 m but the beginner arch."""
    hits = [f"{b['f']}/{b['part']}" for b in DET if b['f'] != 'BEGIN' and b['min'][1] < 4.0
            and ov(b['min'][0], b['max'][0], PATCH['x0'], PATCH['x1']) > 0 and ov(b['min'][2], b['max'][2], PATCH['z0'], PATCH['z1']) > 0]
    return hits


def check_landmark_colour():
    return sorted({f"{b['f']}" for b in BOXES if b['col'] == LANDMARK and b['f'] != 'TOWER'})


PERCH_SQ = 0.30     # a 75's rims span 0.12 m at any yaw; 0.30 m leaves about 9 cm of CG slop every way


def check_perches():
    """Each perch: a PERCH_SQ square round its point is covered by tops at exactly its height (one flat plane),
    and nothing else occupies the 0.20 m above it (no lip, rail or step a rim could catch)."""
    out = []
    for pc in PERCHES:
        x0, x1, z0, z1 = pc['x'] - PERCH_SQ / 2, pc['x'] + PERCH_SQ / 2, pc['z'] - PERCH_SQ / 2, pc['z'] + PERCH_SQ / 2
        tops = [b for b in DET if abs(b['max'][1] - pc['top']) < 1e-6 and ov(b['min'][0], b['max'][0], x0, x1) > 0
                and ov(b['min'][2], b['max'][2], z0, z1) > 0]
        # coverage: sample the square on a 1 cm grid
        n, miss = 31, 0
        for i in range(n):
            for j in range(n):
                px, pz = x0 + (x1 - x0) * i / (n - 1), z0 + (z1 - z0) * j / (n - 1)
                if not any(b['min'][0] - 1e-9 <= px <= b['max'][0] + 1e-9 and b['min'][2] - 1e-9 <= pz <= b['max'][2] + 1e-9 for b in tops):
                    miss += 1
        lips = [f"{b['f']}/{b['part']}" for b in DET if ov(b['min'][1], b['max'][1], pc['top'], pc['top'] + 0.20) > 1e-6
                and ov(b['min'][0], b['max'][0], x0, x1) > 0 and ov(b['min'][2], b['max'][2], z0, z1) > 0]
        head = min([b['min'][1] - pc['top'] for b in DET if b['min'][1] >= pc['top'] + 0.20 - 1e-6
                    and ov(b['min'][0], b['max'][0], x0, x1) > 0 and ov(b['min'][2], b['max'][2], z0, z1) > 0] or [99.0])
        out.append(dict(name=pc['name'], top=round(pc['top'], 3), covered=miss == 0, lips=lips, headroom=round(head, 2), size=pc['size']))
    return out


def ray_box(o, d, b, tmax):
    t0, t1 = 0.0, tmax
    for k in range(3):
        if abs(d[k]) < 1e-12:
            if o[k] < b['min'][k] or o[k] > b['max'][k]:
                return False
            continue
        a, c = (b['min'][k] - o[k]) / d[k], (b['max'][k] - o[k]) / d[k]
        if a > c:
            a, c = c, a
        t0, t1 = max(t0, a), min(t1, c)
        if t0 > t1:
            return False
    return True


def check_landmark_sight(heights=(1.0, 2.0), step=1.0):
    """From a grid over the site (every `step` m, at each height, points not inside a collider or the pond),
    the share that sees some part of the tower's top: the crown's four outer edge midpoints at 6.5 m and the
    mast at 8.0 m. Every collider blocks (canopy frames, tree crowns and the hedge included)."""
    cx, cz = (TX0 + TX1) / 2, (TZ0 + TZ1) / 2
    targets = [(cx, 6.5, TZ0), (cx, 6.5, TZ1), (TX0, 6.5, cz), (TX1, 6.5, cz), (TX1 - 0.07, 8.0, TZ0 + 0.07)]
    blockers = [b for b in DET if b['f'] != 'TOWER']
    res = {}
    for h in heights:
        seen = tot = 0
        blind = []
        x = SITE['x0'] + 0.5
        while x < SITE['x1']:
            z = SITE['z0'] + 0.5
            while z < SITE['z1']:
                inside = any(b['min'][0] <= x <= b['max'][0] and b['min'][1] <= h <= b['max'][1] and b['min'][2] <= z <= b['max'][2]
                             for b in DET)
                if not inside and not (TX0 - 0.5 <= x <= TX1 + 0.5 and TZ0 - 0.5 <= z <= TZ1 + 0.5):
                    tot += 1
                    o = (x, h, z)
                    ok = False
                    for t in targets:
                        d = (t[0] - o[0], t[1] - o[1], t[2] - o[2])
                        if not any(ray_box(o, d, b, 0.999) for b in blockers):
                            ok = True
                            break
                    seen += ok
                    if not ok:
                        blind.append((round(x, 1), round(z, 1)))
                z += step
            x += step
        res[h] = dict(seen=seen, total=tot, blind=blind)
    return res


def in_pond(x, z):
    return ((x - POND['cx']) / POND['rx']) ** 2 + ((z - POND['cz']) / POND['rz']) ** 2 <= 1.0


def main():
    auth = check_authoring()
    auth1a = check_authoring(DET)
    post_rows, n_posts = check_posts()
    loops = check_loops()
    gaps = check_gaps()
    lines = check_lines()
    setups = check_setups()
    patch = check_patch()
    exits = check_exits()
    lane_gap = round(PATCH['x0'] - TUBE_LANE['x1'], 3)
    ruby_else = check_landmark_colour()
    perches = check_perches()
    sight = check_landmark_sight()
    nb = sum(1 for b in BOXES if b['kind'] == 'box')
    nr = sum(1 for b in BOXES if b['kind'] == 'ramp')
    L = []
    w = L.append
    w('# The Playground: layout self-checks (generated by layout.py)\n')
    w(f'Core list: **{nb + nr}** ({nb} boxes + {nr} ramps). Detector list: **{len(DET)}** ({nb} boxes + {len(PROXIES)} '
      f'ramp proxy slices, each at most {PROXY_LEN} m long and {PROXY_RISE} m of rise). Gap volumes: {len(GAPS)}. '
      f'Objects that pass the post rule: {n_posts}.\n')
    w('| Feature | Boxes | Ramps | Proxies |\n|---|---|---|---|')
    for f in FEATURES:
        w(f"| {f['name']} | {sum(1 for b in BOXES if b['f'] == f['id'] and b['kind'] == 'box')} | "
          f"{sum(1 for b in BOXES if b['f'] == f['id'] and b['kind'] == 'ramp')} | {sum(1 for p in PROXIES if p['f'] == f['id'])} |")
    cols = sorted({b['col'] for b in BOXES})
    w(f"\nCollider colours (one material each on the look): {len(cols)}: {', '.join(cols)}.\n")
    w('## Authoring rules (core list: >= 6 cm, ramps across the slope; on the ground or >= 15 cm up; no slot of 10 cm or less)\n')
    w('None broken.' if not auth else '\n'.join('- ' + s for s in auth))
    w(f'\nPart 1a (placeholder slides = the {len(PROXIES)} proxy slices sent to the core as boxes): '
      + ('none broken.' if not auth1a else f'{len(auth1a)} issues: ' + '; '.join(auth1a[:12])))
    w('\n## Posts (detector list; groupBoxes + isPost; pole bonus = single box <= 0.5 m and >= 1 m)\n')
    w('| Part | Post | Why | Boxes in its object | Pole bonus |\n|---|---|---|---|---|')
    for name, ok, why, ng, pole in post_rows:
        w(f"| {name} | {'yes' if ok else '**NO**'} | {why} | {ng} | {'yes' if pole else 'no'} |")
    w('\n## Loop objects (detector list)\n')
    w('Group = every box sameBoxAt joins to the declared object (the box the quad passes under). Room = the lane 1.5 m out either side '
      'along the travel and 1.5 m over the top, from 2.5 m under the underside up; intruders are any boxes in it, own '
      'feature included, outside the group.\n')
    w('| Loop object | Underside | Boxes in the object | Joins from other features | Intruders |\n|---|---|---|---|---|')
    for l in loops:
        w(f"| {l['name']} | {l['under']:.2f} | {l['size']} | {', '.join(l['joins']) or 'none'} | {', '.join(l['intruders']) or 'none'} |")
    w('\n## Gap volumes (detector list, the repo rule)\n')
    bad = [g for g in gaps if g['hits'] or not g['wall'] or g['dup'] or g['depth'] < 0.10 - TOL]
    w(f"{len(gaps)} volumes; {len(bad)} fail." + ('' if not bad else ' Failing: ' + '; '.join(
        f"{g['name']} hits {g['hits']} wall {g['wall']} depth {g['depth']}" for g in bad)))
    w('\n| Gap | Axis | Opening (m) | Depth |\n|---|---|---|---|')
    for g in gaps:
        w(f"| {g['name']} | {g['axis']} | {g['opening']} | {g['depth']} |")
    w('\n## Slides, motors off, from rest at the top (model: Coulomb mu, the 0.55 v brake, the core\'s quadratic drag)\n')
    v2 = stop_distance(2.0, 0.2)
    w(f'Model check: a 2 m/s level slide at mu 0.2 stops in {v2:.2f} m (air65.json floorFriction note: 0.66 m).\n')
    for label, prof, end_h in (('Open slide', OPEN_PROFILE, OPEN_SEGS[-1][3]), ('Tube slide + tray', TUBE_PROFILE + [TRAY], _tr_end)):
        for mu in (0.2, 0.32):
            rows, v, cr = slide_run(prof, mu)
            txt = ', '.join(f"{d} deg {Ls} m -> {vv} m/s{(' ' + n) if n else ''}" for d, Ls, vv, n in rows)
            crt = ', '.join(f'{a}->{b} deg {s} m/s' for a, b, s in cr)
            w(f'- {label}, mu {mu}: {txt}. Exit {v:.2f} m/s from {end_h:.2f} m. Crease impacts: {crt or "none"}.')
    w('\nCrease impacts are the speed into the next segment where the slope flattens; v0.9.0 bounces nothing under '
      '1.29 m/s, v0.10.0 nothing under 0.76 m/s.')
    w('\n## Slide disarm timing (model, not measured)\n')
    w("Touch down half way down the entry (the open slide's first segment, the tube's open trough) moving at the "
      "given speed along it, disarm, slide dead. Ryan's ask: at least 1.5 s of sliding, then a run-out to re-arm on.\n")
    w('| Slide | mu | Touchdown | Time to the run-out | Total, to the end | Into the run-out | Off the end |')
    w('|---|---|---|---|---|---|---|')
    for label, prof in (('Open slide', OPEN_PROFILE), ('Tube slide', TUBE_PROFILE + [TRAY])):
        for mu in (0.2, 0.32):
            for v0 in (1.0, 2.0):
                r = slide_timing(prof, mu, v0)
                end = f"{r['v_end']:.1f} m/s" if not r['stops'] else f"stops: {r['stops']}"
                tr = '-' if r['t_run'] is None else f"{r['t_run']:.2f} s"
                vr = '-' if r['v_run'] is None else f"{r['v_run']:.1f} m/s"
                w(f"| {label} | {mu} | {v0} m/s | {tr} | {r['t_end']:.2f} s | {vr} | {end} |")
    w('\n## Dives (model, not measured)\n')
    w('Point mass with the core\'s drag (air65.json cdAPlan / cdAFront). Roll in to inverted in 0.25 s motors off; the '
      'Dive detector waits for the roll-in segment to settle (0.42 s inverted); then inverted thrust at a fraction of the '
      'measured 3.85 g punch. Trigger vz < -6.5 and |v| > 8; score 3.4 m lower; recovery = roll upright 0.25 s, full '
      'thrust up. Start with 3 m/s forward.\n')
    w(f"Unpowered: {'never triggers (terminal fall about 6.5-6.9 m/s)' if UNPOWERED is None else UNPOWERED}.\n")
    w('| Thrust | Trigger below roll-in | Score below | Speed at score | Bottom of pull-out below roll-in |\n|---|---|---|---|---|')
    for f, m in DIVE_MODEL.items():
        if m:
            w(f"| {f:.2f} x 3.85 g | {m['trigger']:.1f} m | {m['score']:.1f} m | {m['vscore']:.1f} m/s | {m['bottom']:.1f} m |")
        else:
            w(f'| {f:.2f} x 3.85 g | no trigger | | | |')
    w('\n| Dive | Where | Floor | Roll-in height for 0.5 m margin (thrust 0.5 / 0.75 / 1.0) |\n|---|---|---|---|')
    for d in DIVES:
        w(f"| {d['name']} | {d['where']} | {d['floor']} | {' / '.join(str(d['rollin'].get(f, '-')) for f in (0.5, 0.75, 1.0))} m |")
    w(f"\nSoft ceiling: {BOUNDS['soft']['ceiling']} m.")
    w('\n## Lines: plan clearance to standing posts, stems, legs, trunks (< 0.25 m flagged)\n')
    w('None.' if not lines else '\n'.join('- ' + s for s in lines))
    w('\n## Hazard and spawn\n')
    w(f"- Spawn in water: {in_pond(SPAWN['x'], SPAWN['z'])}. Lily pads inside the pond: "
      + ', '.join(f"{b['part']} {in_pond((b['min'][0] + b['max'][0]) / 2, (b['min'][2] + b['max'][2]) / 2)}"
                  for b in BOXES if b['part'].startswith('lily'))
      + f". D4 in the pond: {in_pond(-12.0, -11.2)}.")
    ext = max(max(abs(b['min'][0]), abs(b['max'][0]), abs(b['min'][2]), abs(b['max'][2])) for b in BOXES)
    w(f'- Furthest collider from the origin: {ext:.1f} m (room poses clamp at about 36.6 m).')
    w('\n## Standard setups and the beginner arch: open air round each (detector list, hedge left out)\n')
    w('| Setup | Size x, y, z (m) | Nearest other collider (3D) | Nearest in plan (its height) | Anything over it | Nearest stack |')
    w('|---|---|---|---|---|---|')
    for r in setups:
        d, nm = r['nearest']
        pd, pn, py0, py1 = r['plan']
        w(f"| {r['f']} | {' x '.join(str(v) for v in r['size'])} | {d:.2f} m, {nm} | {pd:.2f} m, {pn} ({py0:.2f}-{py1:.2f} m) | "
          f"{', '.join(r['overhead']) or 'nothing'} | {r['stacks']} m |")
    w(f"\nBeginner patch x {PATCH['x0']}..{PATCH['x1']}, z {PATCH['z0']}..{PATCH['z1']} (pad to culvert): "
      + ('clear of everything but the beginner arch, up to 4 m.' if not patch else 'BLOCKED by ' + ', '.join(patch)))
    w('\n## Slide exits: what a quad flying straight out of each end meets (10 m ahead, below 3 m, within 3 m of the line)\n')
    for name, rows in exits.items():
        w(f"- **{name}:** " + ('; '.join(f"{r['part']} {r['ahead']} m ahead, {r['centre']} m off the centre line ({r['edge']} m off the bed edge)"
                                           for r in rows[:4]) or 'nothing'))
    w(f"\nTube run-out lane x {TUBE_LANE['x0']}..{TUBE_LANE['x1']}, z {TUBE_LANE['z0']}..{TUBE_LANE['z1']:.1f}; the beginner patch starts "
      f"{lane_gap} m east of it.")
    w(f"\nLandmark: {LANDMARK} on the tower only: " + ('yes.' if not ruby_else else 'NO, also on ' + ', '.join(ruby_else)))
    w('\n## Perches (a 0.30 m square round the point: one flat plane, nothing in the 0.20 m above it)\n')
    w('| Perch | Top (m) | Flat top covers the square | Lip, rail or step in the 0.20 m above | Headroom over it | Size |')
    w('|---|---|---|---|---|---|')
    for r in perches:
        w(f"| {r['name']} | {r['top']} | {'yes' if r['covered'] else '**NO**'} | {', '.join(r['lips']) or 'none'} | "
          f"{'open sky' if r['headroom'] >= 99 else str(r['headroom']) + ' m'} | {r['size']} |")
    w('\n## Landmark sight lines (grid every 1 m over the site; rays to the crown edges at 6.5 m and the mast at 8 m)\n')
    for h, r in sight.items():
        w(f"- At {h} m: {r['seen']} of {r['total']} points see the tower top ({100 * r['seen'] / r['total']:.0f}%)."
          + (f" Blind: {', '.join(str(b) for b in r['blind'][:30])}{' ...' if len(r['blind']) > 30 else ''}." if r['blind'] else ''))
    with open(os.path.join(OUT, 'checks.md'), 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(L) + '\n')
    data = dict(layout_version=layout_version(), units='metres; x east, y up, z south; floor y=0', site=SITE, bounds=BOUNDS, spawn=SPAWN, pond=POND,
                palette=PAL, features=FEATURES, core=BOXES, detector_proxies=PROXIES, gaps=GAPS, posts=POSTS,
                loops=LOOPS, dives=DIVES, perches=PERCHES, beginner_patch=PATCH, landmark=LANDMARK)
    with open(os.path.join(OUT, 'layout.json'), 'w', encoding='utf-8') as fh:
        json.dump(data, fh, indent=1)
    print(f'layout_version {layout_version()}; core {nb + nr} ({nb} boxes, {nr} ramps); detector {len(DET)} ({len(PROXIES)} proxies); gaps {len(GAPS)}; '
          f'colours {len(cols)}')
    print('authoring:', auth[:10])
    print('part 1a authoring:', len(auth1a), auth1a[:10])
    print('posts failing:', [r[0] for r in post_rows if not r[1]])
    for l in loops:
        if l['joins'] or l['intruders']:
            print('LOOP', l['name'], l['joins'], l['intruders'])
    for g in bad:
        print('GAP', g['name'], g['hits'], g['wall'], g['depth'])
    for s in lines:
        print('LINE', s)
    print('model 2 m/s stop', round(v2, 3))
    for label, prof in (('open', OPEN_PROFILE), ('tube', TUBE_PROFILE + [TRAY])):
        for mu in (0.2, 0.32):
            rows, v, cr = slide_run(prof, mu)
            print(label, mu, rows, round(v, 2), cr)
    print('dives', DIVE_MODEL, 'unpowered', UNPOWERED)
    for d in DIVES:
        print(d['name'], d['rollin'])
    for r in setups:
        print('SETUP', r['f'], r['size'], 'nearest', round(r['nearest'][0], 2), r['nearest'][1], 'plan', round(r['plan'][0], 2), r['plan'][1],
              r['plan'][2], r['plan'][3], 'over', r['overhead'], 'stacks', r['stacks'])
    print('PATCH', patch or 'clear', 'lane gap', lane_gap)
    for name, rows in exits.items():
        print('EXIT', name, rows[:3])
    print('RUBY elsewhere', ruby_else or 'none')
    for r in perches:
        print('PERCH', r)
    for h, r in sight.items():
        print('SIGHT', h, r['seen'], '/', r['total'], r['blind'][:40])


if __name__ == '__main__':
    main()
