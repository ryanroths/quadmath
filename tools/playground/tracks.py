"""Part 3: the Playground's race loop and its sprint (Ryan, 2026-12-02; rulings of the same day).

python tracks.py   ->  tracks.md (gate list and checks) + tracks.png / tracks.svg (plan, gate list, dive profile)
                       + line.json (the gates in track-file form and the flown line's points); then
node tools/build_playground_tracks.mjs --write   ->  tracks/playground-{loop,sprint}.json and their pace ghosts

Gate kinds. A ring gate is a torus, yawed only, passed by entering a sphere of 0.8 x its radius, in order;
entering another gate's zone is a miss (+2 s). Ryan's ruling: a 28 in (0.711 m) square frame used as a gate
(single gate, gate-cube faces, stack-tower faces, and the flat dive gate) is passed by going through the
opening without touching the frame: its zone is the whole square opening less the quad's half-width (HW),
tested where the line crosses the frame's plane (sim-tracks.js squareCrossing). The dive gate lies flat (its
plane is horizontal) and is passed only going down through it (dir -1).
A sprint is the loop's first gates from the loop's own pad (BUILTIN_SPRINTS): here gates 0-4, ending at A3.
The built-in board test needs a sprint's gate-to-gate path (gate 0 to the last) under about 31.1 m and a
loop's over about 46.8 m (floors either side of 2.5 s in every class).

Metres; x east, y up, z south. Map geometry comes from layout.py (layout 64d917e730ed): nothing here moves it.
"""
import math
import os

import layout as L

WS = 3.5
GATE_28 = 0.711                       # a standard 28 in opening
TUBE_K = 0.07                         # TorusGeometry(size, size * 0.07)
R_28 = GATE_28 / 2 / (1 - TUBE_K)     # a ring whose inner diameter is 28 in: 0.382 m
FIT = 0.30                            # the ring the page draws inside a 0.711 m frame: its LED (1.075 r) at the
                                      # pulse's 1.06 x is 0.342 m, inside the 0.3555 m half-opening
PASS_K = 0.8                          # pass sphere radius = 0.8 x ring radius (sim-tracks.js)
CLASS_MAX = {65: 48, 75: 58, 85: 72}  # u/s (sim-retention.js CLASS_MAX_SPEED)
FLOOR_MARGIN = 1.10
MIN_MS = 2500                         # DAILY_LINE_MIN_MS
RUN_MAX_S = 180                       # sim-retention.js validateSubmittedRun: timeMs > 180000 is BAD TIME
# A race on a named track is one pass: gate 0 starts the clock, the last gate stops it (sim-tracks.js
# isLineTrackId, afterLinePass). Only the legacy City tracks run 3 laps (sim.html RUN_LAPS).
FLOWN_S = {'sprint': 17.0, 'loop': 60.0}   # Ryan's flights, 2026-12-03 (an experienced pilot; the loop "about a minute")
PACE_FACTOR = 1.7                     # the pace bot is a beginner, well behind him: 1.7 x his time
                                      # (the coach's bronze factor, sim-coach.js MEDAL_FACTORS)
# Quad half-width (m) per class, for the square-frame zones (sim-tracks.js QUAD_HALF_WIDTH_M: a duct's outer
# edge across the diagonal; the 85, a point in the js core, takes the 75's); the check below uses the widest.
HW = {65: 0.0506, 75: 0.0601, 85: 0.0601}
FRAMES = ('tower-W1', 'gate-single', 'gcube-N', 'dive-gate')   # 28 in frames used as gates
PAD = (0.0, 0.35, 12.5)               # sim-tracks.js freestyleStart: (0, 1.225, 43.75) u, nose north

GAPS = {g['name']: g for g in L.GAPS}


def gap_centre(name):
    g = GAPS[name]
    return tuple((a + b) / 2 for a, b in zip(g['min'], g['max']))


# Each gate: name, where it sits (a map opening it doubles, or 'added' for the track only), ring radius (m).
# host = the gap volume whose opening the ring sits in; the ring takes its centre and its axis.
V = 'via'   # a point the flown line bends through: shapes the drawn path and its length, not a gate

SEQ = [
    dict(n='Beginner arch', host='arch-begin', r=0.50, kind='map'),
    dict(n='Reed turn', at=(2.5, 1.0, -3.2), r=R_28, kind='added'),
    dict(n='Portal A1 (1.6 m)', host='arch-A1', r=0.60, kind='map'),
    dict(n='Portal A2 (1.2 m)', host='arch-A2', r=0.50, kind='map'),
    dict(n='Portal A3 (0.8 m)', host='arch-A3', r=0.35, kind='map'),
    (V, 14.3, 0.45, -0.05),                      # lined up on the shaft: in the W face, out the E face
    dict(n='Stack tower, W face low (28 in)', host='tower-W1', r=FIT, kind='map'),
    # out the E face, hard right and climb, over the dive gate heading south, dive down through it (its post
    # is on the north side), pull out south, swing east and north up the east side, back west through the
    # single gate
    (V, 17.3, 0.45, 0.15), (V, 17.6, 1.3, 2.0), (V, 16.3, 2.6, 4.0), (V, 14.6, 3.2, 5.6), (V, 14.25, 3.0, 6.4),
    dict(n='Dive gate, flat (28 in), down through', host='dive-gate', r=FIT, kind='map', dir=-1),
    (V, 14.3, 0.95, 7.9), (V, 15.2, 0.65, 8.9), (V, 17.2, 0.8, 8.7), (V, 18.5, 0.9, 6.0), (V, 18.8, 1.0, 2.0),
    (V, 18.6, 1.0, -3.0), (V, 18.2, 1.0, -7.5), (V, 16.8, 0.6, -11.3),
    dict(n='Single gate (28 in)', host='gate-single', r=FIT, kind='map'),
    dict(n='Under P1 canopy', at=(9.5, 1.3, -12.3), r=R_28, kind='added', ry=math.pi / 2),
    dict(n='Behind the tower', at=(-0.6, 1.4, -12.6), r=R_28, kind='added', ry=math.pi / 2),
    (V, -6.5, 1.0, -10.6),
    dict(n='Under the bridge, pier 2', host='bridge-pier-2', r=0.35, kind='map'),
    dict(n='Under the bridge, pier 3', host='bridge-pier-3', r=0.35, kind='map'),
    (V, -15.0, 0.7, -8.0), (V, -14.0, 0.6, -5.0), (V, -14.0, 0.5, 0.8), (V, -14.5, 0.43, 3.4),
    dict(n='Gate cube, N face (28 in)', host='gcube-N', r=FIT, kind='map'),
    # through the cube and out its S face, then the hop-bar snake: H1 south, H2 north, H3 south
    (V, -14.5, 0.43, 6.3), (V, -15.0, 0.45, 7.2), (V, -16.9, 0.45, 7.0), (V, -18.0, 0.4, 7.7),
    dict(n='Hop bar H1 (0.8 m)', host='H1-under', r=0.35, kind='map'),
    (V, -17.6, 0.6, 10.9), (V, -15.0, 0.8, 11.9), (V, -12.4, 0.8, 11.0),
    dict(n='Hop bar H2 (1.5 m)', host='H2-under', r=0.55, kind='map'),
    (V, -11.6, 1.0, 6.9), (V, -9.0, 1.2, 6.0), (V, -6.4, 1.25, 6.9),
    dict(n='Hop bar H3 (2.5 m)', host='H3-under', r=0.60, kind='map'),
    (V, -5.8, 1.0, 10.8),
]
GATES = [g for g in SEQ if isinstance(g, dict)]
SPRINT_N = 5


def resolve():
    out = []
    for g in GATES:
        g = dict(g)
        if 'host' in g:
            h = GAPS[g['host']]
            g['at'] = gap_centre(g['host'])
            g['axis'] = h['axis']
            g['ry'] = math.pi / 2 if h['axis'] == 'x' else 0.0
            g['flat'] = h['axis'] == 'y'
            if g['host'] in FRAMES:
                g['zone'] = 'square'
                k = L.AX[h['axis']]
                g['half'] = {i: (h['max'][i] - h['min'][i]) / 2 for i in range(3) if i != k}
                g['k'] = k
        out.append(g)
    # added rings: yaw on the bisector of the legs in and out (plan), unless set
    for i, g in enumerate(out):
        if 'ry' in g:
            continue
        a = out[i - 1]['at'] if i else PAD
        b = out[i + 1]['at'] if i + 1 < len(out) else g['at']   # bisector of the gate legs (vias ignored)
        dx, dz = b[0] - a[0], b[2] - a[2]
        g['ry'] = math.atan2(dx, dz)          # ring normal (sin ry, cos ry) along the way through
    return out


def dist(a, b):
    return math.dist(a, b)


def box_dist(p, b):
    d = [max(b['min'][k] - p[k], 0.0, p[k] - b['max'][k]) for k in range(3)]
    return math.sqrt(sum(v * v for v in d))


def fit_in_host(g):
    """The ring (outer edge 1.07 r) inside its host opening: margin to the opening's edges, metres."""
    h = GAPS[g['host']]
    k = L.AX[h['axis']]
    half = [(h['max'][i] - h['min'][i]) / 2 for i in range(3)]
    across = [half[i] for i in range(3) if i != k]
    return round(min(across) - g['r'] * (1 + TUBE_K), 3)


def hw_max():
    return max(HW.values())


def plane_crossings(pts, g):
    """Where the polyline crosses a square gate's plane: [(index, point, offsets {axis: signed m})]."""
    k, c = g['k'], g['at']
    out = []
    for i in range(len(pts) - 1):
        s0, s1 = pts[i][k] - c[k], pts[i + 1][k] - c[k]
        if s0 == s1 or s0 * s1 > 0 or (s1 == 0 and i + 2 < len(pts)):
            continue                              # a crossing exactly on a point counts once, on the segment ending past it
        t = s0 / (s0 - s1)
        q = tuple(pts[i][j] + t * (pts[i + 1][j] - pts[i][j]) for j in range(3))
        out.append((i, q, {j: q[j] - c[j] for j in g['half']}))
    return out


def in_square(g, off, hw):
    return all(abs(off[j]) <= g['half'][j] - hw for j in g['half'])


def zone_reach(g, hw):
    """Furthest off-centre a clean pass counts (m): edge-on, and into a corner."""
    if g.get('zone') == 'square':
        e = min(g['half'].values()) - hw
        return e, math.hypot(*[g['half'][j] - hw for j in g['half']])
    return PASS_K * g['r'], PASS_K * g['r']


def catmull(pts, n=24):
    out = []
    P = [pts[0]] + pts + [pts[-1]]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for s in range(n):
            t = s / n
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
                                    + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3) for k in range(3)))
    out.append(pts[-1])
    return out


def pace_ms(kind):
    """The pace bot's time for a track: PACE_FACTOR x Ryan's flown time (the ghost builder reads it from line.json)."""
    return round(FLOWN_S[kind] * PACE_FACTOR * 1000)


def path_len(pts):
    return sum(dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def heading_change(a, b, c):
    h1 = math.atan2(b[0] - a[0], -(b[2] - a[2]))
    h2 = math.atan2(c[0] - b[0], -(c[2] - b[2]))
    d = math.degrees(h2 - h1)
    return (d + 180) % 360 - 180


def waypoints(gates):
    """The flown line: the pad, then SEQ in order (gates resolved, vias as given); and each gate's index in it."""
    pts, at, gi = [PAD], [], 0
    for item in SEQ:
        if isinstance(item, dict):
            pts.append(gates[gi]['at'])
            at.append(len(pts) - 1)
            gi += 1
        else:
            pts.append(tuple(item[1:]))
    return pts, at


N_SPL = 30


def check(gates):
    """Per gate: the spline leg from the gate before (or the pad) to it, its nearest collider (the host frames
    of the two gates left out within 1.2 m of their gate), and its misses: entering another gate's sphere."""
    way, at = waypoints(gates)
    spl = catmull(way, n=N_SPL)
    legs = []
    for i, end in enumerate(at):
        start = at[i - 1] if i else 0
        pts = spl[start * N_SPL:end * N_SPL + 1]
        near, nm = 99.0, ''
        for p in pts:
            own = [j for j in (i - 1, i) if 0 <= j < len(gates) and 'host' in gates[j] and dist(p, gates[j]['at']) < 1.2]
            for b in L.DET:
                if b['f'] == 'HEDGE':
                    continue
                dpt = box_dist(p, b)
                if dpt >= near or (own and dpt < 0.45 and any(box_dist(gates[j]['at'], b) < 0.5 for j in own)):
                    continue
                near, nm = dpt, f"{b['f']}/{b['part']}"
        miss = []
        for k, g in enumerate(gates):
            if k == i:
                continue
            if g.get('zone') == 'square':
                # a miss is crossing another frame's opening; the gate itself sits at this leg's ends
                cross = [x for x in plane_crossings(pts, g) if in_square(g, x[2], 0.0)
                         and dist(x[1], g['at']) > 1e-6]
                if cross:
                    miss.append(k)
                continue
            rr = PASS_K * g['r']
            inside = dist(pts[0], g['at']) < rr
            for p in pts[1:]:
                now = dist(p, g['at']) < rr
                if now and not inside:
                    miss.append(k)
                    break
                inside = now
        # how the line meets its own gate: angle below horizontal, and for a square gate the offset margin
        a, b = spl[end * N_SPL - 1], spl[min(end * N_SPL + 1, len(spl) - 1)]
        hz = math.hypot(b[0] - a[0], b[2] - a[2])
        pitch = math.degrees(math.atan2(-(b[1] - a[1]), hz))
        legs.append(dict(i=i, len=path_len(pts), near=near, near_part=nm, miss=miss, low=min(p[1] for p in pts),
                         pitch=pitch))
    return spl, legs, at


def floors(gates):
    d = sum(dist(gates[i]['at'], gates[i + 1]['at']) for i in range(len(gates) - 1))
    return d, {c: round(d * WS / v * 1000 * FLOOR_MARGIN) for c, v in CLASS_MAX.items()}


def report():
    gates = resolve()
    spl, legs, at = check(gates)
    sprint = gates[:SPRINT_N]
    s_d, s_fl = floors(sprint)
    l_d, l_fl = floors(gates)
    s_len = sum(l['len'] for l in legs[:SPRINT_N])
    l_len = sum(l['len'] for l in legs)
    s_clk = s_len - legs[0]['len']               # gate 0 starts the clock: the pad leg is off it
    l_clk = l_len - legs[0]['len']
    way, _ = waypoints(gates)
    turns = []
    for idx in at:
        turns.append(heading_change(way[idx - 1], way[idx], way[idx + 1]) if idx + 1 < len(way) else 0.0)
    lines = []
    w = lines.append
    w('# The Playground: race loop and sprint')
    w('')
    w(f'Layout {L.layout_version()}; generated by tools/playground/tracks.py. Ring radius r is the torus centre line; '
      f'a ring with a 28 in (0.711 m) inside is r {R_28:.3f} m; a ring sat inside a 0.711 m frame is r {FIT} m. '
      f'Square zones use the quad half-width HW = {hw_max():.3f} m (widest class).')
    w('')
    w('| # | Gate | Where | Centre x, y, z (m) | Ring r (m) | Zone | Furthest clean pass that counts, edge / corner (m) | Fit in its opening (m) | Leg in (spline m) | Nearest collider on the leg | Turn (deg) | Line at the gate (deg below level) |')
    w('|---|---|---|---|---|---|---|---|---|---|---|---|')
    for i, (g, lg) in enumerate(zip(gates, legs)):
        fit = f"{fit_in_host(g):+.3f}" if 'host' in g else 'open air'
        where = ('map: ' + g['host']) if 'host' in g else 'added for the track'
        tag = ' (sprint end)' if i == SPRINT_N - 1 else ''
        zone = ('square ' + ('flat' if g.get('flat') else 'upright') + f", {2 * min(g['half'].values()):.3f} m"
                if g.get('zone') == 'square' else f"sphere {PASS_K * g['r']:.2f} m")
        e, cn = zone_reach(g, hw_max())
        w(f"| {i} | {g['n']}{tag} | {where} | {g['at'][0]:.2f}, {g['at'][1]:.2f}, {g['at'][2]:.2f} | {g['r']:.3f} | "
          f"{zone} | {e:.3f} / {cn:.3f} | {fit} | {lg['len']:.1f} | {lg['near']:.2f} {lg['near_part']} | {turns[i]:+.0f} | {lg['pitch']:+.0f} |")
    w('')
    misses = [(lg['i'], lg['miss']) for lg in legs if lg['miss']]
    w(f"Misses (the spline entering another gate's zone): {misses or 'none'}. Lowest point of the spline: {min(p[1] for p in spl):.2f} m.")
    w('')
    w('**28 in frames, before and after** (furthest off-centre a clean pass counts; centre of the quad, metres):')
    w('')
    w('| Class | Quad half-width | Before: a ring r 0.32 in the frame, sphere 0.8 r (any direction) | After: square, edge-on | After: square, into a corner | Opening half-width |')
    w('|---|---|---|---|---|---|')
    sq = next(g for g in gates if g.get('zone') == 'square')
    for cls in sorted(HW):
        e, cn = zone_reach(sq, HW[cls])
        w(f"| {cls} | {HW[cls]:.4f} | {PASS_K * 0.32:.3f} | {e:.3f} | {cn:.3f} | {min(sq['half'].values()):.4f} |")
    w('')
    w('| | Gates | Gate 0 to last, straight (m) | On the clock, gate 0 to last (spline m) | Pad leg + spline (m) | Floors 65 / 75 (ms) | Board test needs | Ryan flew (s, m/s) | Pace bot (s, m/s) |')
    w('|---|---|---|---|---|---|---|---|---|')
    for name, kind, n, d, clk, ln, fl, need in (('Sprint', 'sprint', len(sprint), s_d, s_clk, s_len, s_fl, f'all < {MIN_MS}'),
                                                ('Loop', 'loop', len(gates), l_d, l_clk, l_len, l_fl, f'all > {MIN_MS}')):
        fs, ps = FLOWN_S[kind], pace_ms(kind) / 1000
        w(f"| {name} | {n} | {d:.1f} | {clk:.1f} | {ln:.1f} | {fl[65]} / {fl[75]} | {need} | "
          f"{fs:.0f}, {clk / fs:.2f} | {ps:.1f}, {clk / ps:.2f} |")
    w('')
    w('A race on a named track is one pass: gate 0 starts the clock and the last gate stops it '
      '(sim-tracks.js `isLineTrackId`, `afterLinePass`); only the legacy City tracks run 3 laps. '
      f'Floors: the board\'s formula (sim-retention.js `builtinFloorMs`), the straight gate-to-gate path at each class\'s top speed, '
      f'x {FLOOR_MARGIN}; the sprint\'s are under {MIN_MS} ms, so {MIN_MS / 1000:.1f} s is its real minimum. '
      'The 85 has no board here: the Playground flies on the Betaflight core only (sim-retention.js `boardClassesFor`; ruling 2026-12-04). '
      f'A board run must finish inside {RUN_MAX_S} s: the loop needs {l_clk / RUN_MAX_S:.2f} m/s on average. '
      f'Ryan flew both on 2026-12-03 as an experienced pilot (the loop "about a minute"). The pace bot is a beginner: '
      f'{PACE_FACTOR} x his time (the coach\'s bronze factor), flying the line once from gate 0 at a steady speed.')
    w('')
    with open(os.path.join(L.OUT, 'tracks.md'), 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('\n'.join(lines) + '\n')
    print('\n'.join(lines))
    return gates, spl, legs, at, (s_d, s_fl, s_clk), (l_d, l_fl, l_clk)


def render(gates, spl, at, sprint_stats, loop_stats):
    import render as R
    from draw import Canvas
    c = Canvas(R.W, 1130)                        # the plan ends at ~1110 px; the shared 1640 leaves a blank half
    R.base(c, 'The Playground  -  race loop and sprint (dev only; flown by Ryan 2026-12-03)', faint=True)
    R.colliders(c, alpha=0.5, outline=True)
    R.spawn(c)
    SPR, LOOP = '#E4007C', '#1565C0'
    cut = at[SPRINT_N - 1] * N_SPL + 1
    loop_pts = [R.P(p[0], p[2]) for p in spl[cut - 1:]]
    spr_pts = [R.P(p[0], p[2]) for p in spl[:cut]]
    c.line(loop_pts, stroke='#FFFFFF', sw=7)
    c.line(loop_pts, stroke=LOOP, sw=3.2, dash=(10, 5))
    c.line(spr_pts, stroke='#FFFFFF', sw=7)
    c.line(spr_pts, stroke=SPR, sw=3.6)
    for k in range(15, len(spl) - 7, 45):
        a, b = R.P(spl[k][0], spl[k][2]), R.P(spl[k + 6][0], spl[k + 6][2])
        R.arrow(c, a, b, SPR if k < cut else LOOP)
    for i, g in enumerate(gates):
        x, y = R.P(g['at'][0], g['at'][2])
        col = SPR if i < SPRINT_N else LOOP
        if g.get('flat'):
            # a flat square frame seen from above: its opening, true size
            hx, hz = g['half'][0] * R.S, g['half'][2] * R.S
            c.rect(x, y, 2 * hx, 2 * hz, fill=None, stroke=col, sw=3.5)
        else:
            # the gate seen from above: a bar across the way through, its true width (the frame's for a square gate)
            half = (min(g['half'].values()) if g.get('zone') == 'square' else g['r'] * (1 + TUBE_K)) * R.S
            ux, uy = math.cos(g['ry']), -math.sin(g['ry'])      # along the gate's plane, in plan
            c.line([(x - ux * half, y - uy * half), (x + ux * half, y + uy * half)], stroke=col, sw=5)
        fill = '#FFFFFF' if g['kind'] == 'map' else col
        c.circle(x, y, 10, fill=fill, stroke=col, sw=2.4)
        c.text(x, y + 4.5, str(i), size=11.5, bold=True, fill=(col if g['kind'] == 'map' else '#FFFFFF'), anchor='middle')
    R.dives  # not drawn: dives are not race gates
    R.scale_and_north(c)
    # the gate list
    x, y = R.PANEL_X, R.TOP + 4
    c.text(x, y, 'Race loop and sprint', size=16, bold=True, fill=INK())
    y += 22
    c.line([(x, y - 5), (x + 24, y - 5)], stroke=SPR, sw=4)
    s_d, s_fl, s_len = sprint_stats
    c.text(x + 32, y, f'Sprint: gates 0-{SPRINT_N - 1}, {s_len:.0f} m on the clock', size=13, bold=True, fill=INK())
    y += 16
    c.text(x + 32, y, f'Ryan {FLOWN_S["sprint"]:.0f} s; pace bot {pace_ms("sprint") / 1000:.1f} s', size=11.5, fill='#4A5060')
    y += 20
    c.line([(x, y - 5), (x + 24, y - 5)], stroke=LOOP, sw=3, dash=(8, 4))
    l_d, l_fl, l_len = loop_stats
    c.text(x + 32, y, f'Loop: gates 0-{len(gates) - 1}, {l_len:.0f} m on the clock', size=13, bold=True, fill=INK())
    y += 16
    c.text(x + 32, y, f'Ryan about {FLOWN_S["loop"]:.0f} s; pace bot {pace_ms("loop") / 1000:.0f} s', size=11.5, fill='#4A5060')
    y += 15
    c.text(x + 32, y, 'stack tower, dive gate, P1 parasol, bridge, gate cube, hop bars', size=11.5, fill='#4A5060')
    y += 22
    c.circle(x + 8, y - 4, 7, fill='#FFFFFF', stroke=INK(), sw=2)
    c.text(x + 22, y, 'ring in a map opening (doubles as the obstacle)', size=11.5, fill='#4A5060')
    y += 16
    c.circle(x + 8, y - 4, 7, fill=INK(), stroke=INK(), sw=2)
    c.text(x + 22, y, 'ring added for the track (28 in inside)', size=11.5, fill='#4A5060')
    y += 16
    c.text(x + 22, y, '28 in frames: the whole opening counts, less the quad half-width', size=11.5, fill='#4A5060')
    y += 22
    for i, g in enumerate(gates):
        col = SPR if i < SPRINT_N else LOOP
        c.text(x, y, f'{i:>2}', size=12, bold=True, fill=col)
        c.text(x + 22, y, g['n'], size=12, bold=True, fill=INK())
        y += 14
        zone = ('square opening' + (', flat' if g.get('flat') else '')) if g.get('zone') == 'square' else f"r {g['r']:.2f} m"
        where = f"{'in ' + g['host'] if 'host' in g else 'added'} · {zone} · {g['at'][1]:.2f} m up"
        c.text(x + 22, y, where, size=10.5, fill='#4A5060')
        y += 17
        if i == SPRINT_N - 1:
            c.line([(x, y - 9), (x + 420, y - 9)], stroke=SPR, sw=1, dash=(3, 3))
            c.text(x + 22, y + 2, 'sprint finish; the loop goes on', size=10.5, bold=True, fill=SPR)
            y += 16
    profile(c, x, y + 26, gates, spl, at)
    c.save_png(os.path.join(L.OUT, 'tracks.png'))
    c.save_svg(os.path.join(L.OUT, 'tracks.svg'))


def profile(c, x0, y0, gates, spl, at, w=430, h=250, after=7.0):
    """Side profile, stack tower to a few metres past the dive gate: height against distance flown, true scale."""
    i_t = next(i for i, g in enumerate(gates) if g.get('host') == 'tower-W1')
    i_d = next(i for i, g in enumerate(gates) if g.get('host') == 'dive-gate')
    pts = spl[at[i_t] * N_SPL:at[i_d] * N_SPL + 1]
    tail, run = [], 0.0
    for a, b in zip(spl[at[i_d] * N_SPL:], spl[at[i_d] * N_SPL + 1:]):
        run += math.hypot(b[0] - a[0], b[2] - a[2])
        tail.append(b)
        if run >= after:
            break
    pts = pts + tail
    d, acc = [0.0], 0.0
    for a, b in zip(pts, pts[1:]):
        acc += math.hypot(b[0] - a[0], b[2] - a[2])
        d.append(acc)
    top = 3.6
    k = min((w - 20) / acc, (h - 40) / top)
    ox, oy = x0 + 10, y0 + 24 + top * k

    def Q(dd, yy):
        return ox + dd * k, oy - yy * k
    LOOP = '#1565C0'
    c.text(x0, y0, f'Side profile: stack tower, dive gate, {after:.0f} m on (true scale)', size=13, bold=True, fill=INK())
    c.line([Q(0, 0), Q(acc, 0)], stroke='#7A8090', sw=1.5)
    for m in range(0, 4):
        c.line([Q(0, m), Q(acc, m)], stroke='#D5D9E2', sw=0.8)
        c.text(ox - 4, Q(0, m)[1] + 4, f'{m} m', size=9.5, fill='#7A8090', anchor='end')
    c.line([Q(dd, p[1]) for dd, p in zip(d, pts)], stroke='#FFFFFF', sw=6)
    c.line([Q(dd, p[1]) for dd, p in zip(d, pts)], stroke=LOOP, sw=2.6)
    for gi in (i_t, i_d):
        g = gates[gi]
        j = (at[gi] - at[i_t]) * N_SPL
        dd = d[j]
        if g.get('flat'):
            hw_ = g['half'][0]
            c.line([Q(dd - hw_ - 0.06, 1.95), Q(dd - hw_, 1.95)], stroke='#C9A400', sw=4)
            c.line([Q(dd + hw_, 1.95), Q(dd + hw_ + 0.06, 1.95)], stroke='#C9A400', sw=4)
            c.text(Q(dd, 1.95)[0] + 14, Q(dd, 1.95)[1] - 8, 'dive gate, flat, 1.90-2.00 m up', size=10.5, fill=INK())
        else:
            lo, hi = g['at'][1] - min(g['half'].values()), g['at'][1] + min(g['half'].values())
            c.line([Q(dd, 0.0), Q(dd, lo)], stroke='#9AA0AE', sw=3)
            c.line([Q(dd, hi), Q(dd, hi + 0.06)], stroke='#9AA0AE', sw=3)
            c.text(Q(dd, hi)[0], Q(dd, hi)[1] - 10, g['n'].split(' (')[0].split(',')[0], size=10.5, fill=INK(),
                   anchor='start' if gi == i_t else 'end')
        c.circle(*Q(dd, g['at'][1]), 5, fill='#FFFFFF', stroke=LOOP, sw=2)
    j = (at[i_d] - at[i_t]) * N_SPL
    a, b = pts[j - 1], pts[j + 1]
    ang = math.degrees(math.atan2(a[1] - b[1], math.hypot(b[0] - a[0], b[2] - a[2])))
    c.text(Q(d[j], 1.95)[0] + 14, Q(d[j], 1.95)[1] + 22, f'through it {ang:.0f} deg nose-down', size=10.5, fill=LOOP, bold=True)
    c.text(ox, oy + 18, f'{acc:.1f} m flown (plan distance), heights true; then east and north to the single gate', size=10, fill='#7A8090')


def INK():
    return '#1B1F2A'


NL = chr(10)


def gate_json(g):
    """A gate as the track files write it: world units; a 28 in frame as a square zone (sim-tracks.js normalizeGate)."""
    r4 = lambda v: round(v, 4) + 0.0
    out = dict(x=r4(g['at'][0] * WS), y=r4(g['at'][1] * WS), z=r4(g['at'][2] * WS), ry=r4(g['ry']),
               size=r4(g['r'] * WS), solid=False)
    if g.get('zone') == 'square':
        out.update(zone='square', open=r4(2 * min(g['half'].values()) * WS), flat=bool(g.get('flat')),
                   dir=int(g.get('dir', 0)))
    return out


def write_line(gates):
    """line.json: what tools/build_playground_tracks.mjs builds the track files and pace ghosts from."""
    import json
    way, at = waypoints(gates)
    data = dict(
        layout=L.layout_version(),
        loop=dict(id='playground-loop', name='Playground Loop'),
        sprint=dict(id='playground-sprint', name='Playground Sprint', gates=SPRINT_N),
        start=[round(v * WS, 4) + 0.0 for v in PAD],
        gates=[gate_json(g) for g in gates],
        names=[g['n'] for g in gates],
        n_spl=N_SPL,
        way=[[round(v, 4) + 0.0 for v in p] for p in way],
        at=at,
        pace_ms=dict(sprint=pace_ms('sprint'), loop=pace_ms('loop')),
    )
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'line.json'), 'w', encoding='utf-8', newline=NL) as fh:
        json.dump(data, fh, indent=1)
        fh.write(NL)


if __name__ == '__main__':
    g, spl, legs, at, s, l = report()
    render(g, spl, at, s, l)
    write_line(g)
