"""Tiny two-backend drawing kit: records ops in pixel space, writes PNG (PIL, supersampled) and SVG.

Used by plan.py to draw the Playground plan and side view to scale.
"""
import math
from PIL import Image, ImageDraw, ImageFont

FONT = 'C:/Windows/Fonts/arial.ttf'
FONT_B = 'C:/Windows/Fonts/arialbd.ttf'


def _hex(c):
    c = c.lstrip('#')
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


class Canvas:
    def __init__(self, w, h, bg='#ffffff'):
        self.w, self.h, self.bg = w, h, bg
        self.ops = []

    # --- primitives (pixel space) ---
    def poly(self, pts, fill=None, stroke=None, sw=1.0, opacity=1.0, dash=None):
        self.ops.append(('poly', [tuple(p) for p in pts], fill, stroke, sw, opacity, dash))

    def rect(self, x, y, w, h, fill=None, stroke=None, sw=1.0, rot=0.0, opacity=1.0, dash=None):
        """x,y = centre; rot in degrees (clockwise on screen)."""
        a = math.radians(rot)
        c, s = math.cos(a), math.sin(a)
        pts = []
        for dx, dy in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)):
            pts.append((x + dx * c - dy * s, y + dx * s + dy * c))
        self.poly(pts, fill, stroke, sw, opacity, dash)

    def ellipse(self, cx, cy, rx, ry, fill=None, stroke=None, sw=1.0, opacity=1.0, dash=None, n=72):
        pts = [(cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n)) for i in range(n)]
        self.poly(pts, fill, stroke, sw, opacity, dash)

    def circle(self, cx, cy, r, **kw):
        self.ellipse(cx, cy, r, r, **kw)

    def line(self, pts, stroke='#000000', sw=1.0, dash=None, opacity=1.0):
        self.ops.append(('line', [tuple(p) for p in pts], stroke, sw, dash, opacity))

    def text(self, x, y, s, size=12, fill='#000000', anchor='start', bold=False, halo=None, halo_w=3):
        self.ops.append(('text', x, y, s, size, fill, anchor, bold, halo, halo_w))

    # --- backends ---
    def save_png(self, path, ss=2):
        W, H = int(self.w * ss), int(self.h * ss)
        base = Image.new('RGB', (W, H), _hex(self.bg))
        fonts = {}

        def font(sz, b):
            k = (round(sz * ss), b)
            if k not in fonts:
                fonts[k] = ImageFont.truetype(FONT_B if b else FONT, k[0])
            return fonts[k]

        def dashed(pts, dash):
            on, off = dash
            segs = []
            for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                L = math.hypot(x1 - x0, y1 - y0)
                t = 0.0
                while t < L:
                    t1 = min(t + on, L)
                    segs.append(((x0 + (x1 - x0) * t / L, y0 + (y1 - y0) * t / L),
                                 (x0 + (x1 - x0) * t1 / L, y0 + (y1 - y0) * t1 / L)))
                    t = t1 + off
            return segs

        img = base
        for op in self.ops:
            kind = op[0]
            if kind == 'poly':
                _, pts, fill, stroke, sw, op_a, dash = op
                P = [(x * ss, y * ss) for x, y in pts]
                if op_a < 1.0:
                    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
                    d = ImageDraw.Draw(layer)
                else:
                    layer = None
                    d = ImageDraw.Draw(img)
                if fill:
                    col = _hex(fill) + ((int(255 * op_a),) if layer else ())
                    d.polygon(P, fill=col)
                if stroke and sw > 0:
                    col = _hex(stroke) + ((int(255 * op_a),) if layer else ())
                    if dash:
                        for a, b in dashed(P + [P[0]], (dash[0] * ss, dash[1] * ss)):
                            d.line([a, b], fill=col, width=max(1, round(sw * ss)))
                    else:
                        d.line(P + [P[0]], fill=col, width=max(1, round(sw * ss)), joint='curve')
                if layer:
                    img = Image.alpha_composite(img.convert('RGBA'), layer).convert('RGB')
            elif kind == 'line':
                _, pts, stroke, sw, dash, op_a = op
                P = [(x * ss, y * ss) for x, y in pts]
                if op_a < 1.0:
                    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
                    d = ImageDraw.Draw(layer)
                    col = _hex(stroke) + (int(255 * op_a),)
                else:
                    layer = None
                    d = ImageDraw.Draw(img)
                    col = _hex(stroke)
                if dash:
                    for a, b in dashed(P, (dash[0] * ss, dash[1] * ss)):
                        d.line([a, b], fill=col, width=max(1, round(sw * ss)))
                else:
                    d.line(P, fill=col, width=max(1, round(sw * ss)), joint='curve')
                if layer:
                    img = Image.alpha_composite(img.convert('RGBA'), layer).convert('RGB')
            elif kind == 'text':
                _, x, y, s, size, fill, anchor, bold, halo, halo_w = op
                d = ImageDraw.Draw(img)
                anc = {'start': 'ls', 'middle': 'ms', 'end': 'rs'}[anchor]
                kw = {}
                if halo:
                    kw = dict(stroke_width=round(halo_w * ss), stroke_fill=_hex(halo))
                lines = s.split('\n')
                for i, ln in enumerate(lines):
                    d.text((x * ss, (y + i * size * 1.18) * ss), ln, font=font(size, bold), fill=_hex(fill), anchor=anc, **kw)
        img = img.resize((self.w, self.h), Image.LANCZOS) if ss != 1 else img
        img.save(path)

    def save_svg(self, path):
        out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" viewBox="0 0 {self.w} {self.h}" font-family="Arial, Helvetica, sans-serif">',
               f'<rect width="100%" height="100%" fill="{self.bg}"/>']
        for op in self.ops:
            kind = op[0]
            if kind == 'poly':
                _, pts, fill, stroke, sw, op_a, dash = op
                d = ' '.join(f'{x:.1f},{y:.1f}' for x, y in pts)
                attrs = f'fill="{fill or "none"}" '
                if stroke and sw > 0:
                    attrs += f'stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" '
                    if dash:
                        attrs += f'stroke-dasharray="{dash[0]} {dash[1]}" '
                if op_a < 1:
                    attrs += f'opacity="{op_a}" '
                out.append(f'<polygon points="{d}" {attrs}/>')
            elif kind == 'line':
                _, pts, stroke, sw, dash, op_a = op
                d = ' '.join(f'{x:.1f},{y:.1f}' for x, y in pts)
                attrs = f'fill="none" stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" '
                if dash:
                    attrs += f'stroke-dasharray="{dash[0]} {dash[1]}" '
                if op_a < 1:
                    attrs += f'opacity="{op_a}" '
                out.append(f'<polyline points="{d}" {attrs}/>')
            elif kind == 'text':
                _, x, y, s, size, fill, anchor, bold, halo, halo_w = op
                wt = ' font-weight="bold"' if bold else ''
                hl = f' stroke="{halo}" stroke-width="{halo_w * 2}" paint-order="stroke" stroke-linejoin="round"' if halo else ''
                lines = s.split('\n')
                for i, ln in enumerate(lines):
                    esc = ln.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
                    out.append(f'<text x="{x:.1f}" y="{y + i * size * 1.18:.1f}" font-size="{size}" fill="{fill}" text-anchor="{anchor}"{wt}{hl}>{esc}</text>')
        out.append('</svg>')
        with open(path, 'w', encoding='utf-8') as f:
            f.write('\n'.join(out))
