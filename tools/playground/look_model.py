"""Rendered colour of a look tint on the Playground (Part 2): ACES (three r180) of
1.667 x tint_lin x 0.8 x E / pi, E from the key (5.0 at 50 deg, 0xfff1e0) and the overcast fill
(per unit opts.fill: up 1.535, wall 0.746, down 0.276) times fill [1.15, 1.3, 1.6]. Diffuse only.
python look_model.py '#ffec99' ...  -> rendered sunlit top / shaded top / sunlit wall / shaded wall, HSV s, dE to reserved."""
import colorsys
import math
import sys

from colour import lab, de, RES

KEY_I, KEY_EL, KEY_COL = 5.0, 50.0, '#fff1e0'
FILL = (1.15, 1.3, 1.6)
UP, WALL, DOWN = 1.535, 0.746, 0.276


def lin1(v):
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def srgb1(v):
    v = max(0.0, min(1.0, v))
    return 12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055


def hx(h):
    return tuple(lin1(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5))


def aces(c):
    c = [v / 0.6 for v in c]
    I = ((0.59719, 0.35458, 0.04823), (0.07600, 0.90834, 0.01566), (0.02840, 0.13383, 0.83777))
    O = ((1.60475, -0.53108, -0.07367), (-0.10208, 1.10813, -0.00605), (-0.00327, -0.07276, 1.07602))
    c = [sum(I[r][k] * c[k] for k in range(3)) for r in range(3)]
    c = [(v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081) for v in c]
    c = [sum(O[r][k] * c[k] for k in range(3)) for r in range(3)]
    return [max(0.0, min(1.0, v)) for v in c]


def render(tint, key_cos, fill_k, albedo=0.8):
    t, k = hx(tint), hx(KEY_COL)
    E = [KEY_I * key_cos * k[i] + fill_k * FILL[i] for i in range(3)]
    c = aces([t[i] * albedo * E[i] / math.pi for i in range(3)])
    return '#' + ''.join(f'{round(srgb1(v) * 255):02x}' for v in c)


def cases(tint):
    sin, cos = math.sin(math.radians(KEY_EL)), math.cos(math.radians(KEY_EL))
    return {'sun top': render(tint, sin, UP), 'shade top': render(tint, 0, UP),
            'sun wall': render(tint, cos, WALL), 'shade wall': render(tint, 0, WALL)}


def sat(h):
    return colorsys.rgb_to_hsv(*(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)))[1]


if __name__ == '__main__':
    for t in sys.argv[1:]:
        c = cases(t)
        near = min(RES.items(), key=lambda kv: de(c['sun top'], kv[1]))
        print(t, ' '.join(f"{k} {v} s{sat(v) * 100:.0f}" for k, v in c.items()),
              f"| nearest reserved to sun top: {near[0]} dE {de(c['sun top'], near[1]):.0f}",
              f"| intent dE {min(de(t, v) for v in RES.values()):.0f}")
