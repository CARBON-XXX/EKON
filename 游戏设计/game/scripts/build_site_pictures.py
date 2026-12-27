"""
Pictures behind the pages outside a match: the back room with its sign and its owner, and one thing on the table for each way
to play. Path-traced once here, so those pages need no 3D at all.

    blender -b --factory-startup -P scripts/build_site_pictures.py -- --shot room --out DIR [--width 2880 --samples 256]
    python scripts/cut_site_pictures.py DIR public/assets/site

Every light is rendered on its own and mixed afterwards, so that a page can switch the lamp on. For a quick look while somebody
works at the computer: --cpu 4 --width 960 --samples 16 --passes sign,main

Coordinates are the game's (x right, y up, z towards the camera), the tabletop lies at y = 0. He sits as he does in the game:
banker_seated.npz holds his hands and sleeves as posed there.
"""
import math
import os
import random
import subprocess
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_back_room as room  # noqa: E402
import prop_kit as kit  # noqa: E402
import props_dealer  # noqa: E402
import props_desk as desk  # noqa: E402
from build_back_room import P, arg  # noqa: E402

TAU, UP = 2 * math.pi, math.pi / 2
ASSETS = os.path.join(HERE, '..', 'public', 'assets')
rng = random.Random(1914)

# Where the player sits: a little higher than in the game, so that the things on the table show their faces
EYE, AT, FOV = (0.0, 3.70, 9.40), (0.0, 1.62, -2.20), 43.0
PLATE_HIGH = 0.62
PITCH = math.atan2(EYE[1] - AT[1], EYE[2] - AT[2])
SHAPE = 2.4


# ------------------------------------------------------------------------------------------------- materials
def boards():
    """Lightly-used dark walnut tabletop planks: rich wood grain, crisp plank seams, zero muddy black stains."""
    n = kit.Nodes('boards')
    shift = n.t.nodes.new('ShaderNodeCombineXYZ')
    for i, k in enumerate((37.0, 91.0, 13.0)):
        n.link(n.mul(n.geo.outputs['Random Per Island'], k), shift.inputs[i])
    own = n.t.nodes.new('ShaderNodeVectorMath')
    own.operation = 'ADD'
    table = n.pos
    n.t.links.new(n.pos, own.inputs[0])
    n.t.links.new(shift.outputs[0], own.inputs[1])
    n.pos = own.outputs[0]
    grain = n.noise(1.35, 8, 0.60, n.scaled(0.14, 2.8, 2.8), 0.45)
    fine = n.noise(8.5, 6, 0.65, n.scaled(0.08, 3.8, 3.8))
    pore = n.noise(24.0, 4, 0.60, n.scaled(0.10, 6.0, 6.0))
    col = n.mix(n.step(n.add(n.mul(grain, 0.65), n.mul(fine, 0.35)), 0.30, 0.72), (0.024, 0.0135, 0.0085), (0.092, 0.053, 0.031))
    col = n.mix(n.mul(n.geo.outputs['Random Per Island'], 0.24), col, (0.038, 0.022, 0.014))
    col = n.mix(n.mul(n.step(pore, 0.56, 0.82), 0.14), col, (0.018, 0.010, 0.006))
    n.pos = table
    # Restrained patina along well-used zones (no blotchy spills or heavy grime)
    wear = n.step(n.add(n.noise(0.32, 6, 0.58), n.mul(fine, 0.14)), 0.64, 0.74)
    col = n.mix(n.mul(wear, 0.22), col, (0.105, 0.068, 0.044))
    cut = n.top(n.noise(1.0, 2, 0.5, n.scaled(0.5, 16.0, 16.0)), n.noise(1.0, 2, 0.5, n.scaled(12.0, 0.7, 12.0)))
    cut = n.mul(n.step(cut, 0.735, 0.752), n.step(n.noise(0.40, 4), 0.54, 0.68))
    col = n.mix(n.mul(cut, 0.26), col, (0.145, 0.102, 0.068))
    dirt = n.math('MINIMUM', n.add(n.mul(n.crevice(0.9), 0.36), n.mul(n.step(n.noise(0.5, 5), 0.55, 0.82), 0.08)), 0.28)
    col = n.mix(dirt, col, room.SOOT)
    rough = n.lerp(wear, n.add(0.34, n.mul(fine, 0.20)), 0.62)
    rough = n.lerp(n.mul(dirt, 0.45), rough, 0.78)
    height = n.add(n.add(n.mul(grain, 0.55), n.mul(fine, 0.45)), n.add(n.mul(pore, 0.25), n.mul(cut, -0.45)))
    return n.surface(col, rough, 0.0, n.bump(height, 0.42, 0.024, n.rounded(0.04)), 0.48)


def picture(name, file, rough=0.34, grey=0.0, dirt=0.06, spec=0.45):
    """Crisp archival silver-gelatin photograph with subtle fibre & handling."""
    n = kit.Nodes(name)
    img = n.t.nodes.new('ShaderNodeTexImage')
    img.image = bpy.data.images.load(file)
    uv = n.t.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'whole'
    n.t.links.new(uv.outputs[0], img.inputs[0])
    col = img.outputs[0]
    if grey:
        bw = n.t.nodes.new('ShaderNodeHueSaturation')
        bw.inputs['Saturation'].default_value = 1.0 - grey
        n.t.links.new(col, bw.inputs['Color'])
        col = bw.outputs[0]
    fine = n.noise(5.0, 5, 0.60)
    col = n.mix(n.mul(n.step(fine, 0.56, 0.80), dirt), col, (0.140, 0.115, 0.085))
    return n.surface(col, n.add(rough, n.mul(fine, 0.08)), 0.0, n.bump(n.noise(3.0, 4, 0.55), 0.06, 0.010), spec)


def clean_paper(name, light, dark, grain=0.22):
    """Clean archival manila / cotton rag paper with crisp micro-fibres and restrained aging (zero mould blotches)."""
    n = kit.Nodes(name)
    broad = n.noise(0.75, 5, 0.54)
    fibre = n.top(n.noise(1.0, 3, 0.58, n.scaled(22.0, 3.5, 3.5)), n.noise(1.0, 3, 0.58, n.scaled(3.5, 22.0, 22.0)))
    fine = n.noise(18.0, 5, 0.62)
    col = n.mix(n.step(broad, 0.24, 0.78), dark, light)
    col = n.mix(n.mul(n.step(fibre, 0.52, 0.80), grain * 0.45), col, tuple(c * 0.86 for c in light))
    edge = n.mul(n.edges(0.08), 0.16)
    col = n.mix(edge, col, tuple(c * 0.82 for c in dark))
    dirt = n.math('MINIMUM', n.mul(n.crevice(0.45), 0.22), 0.20)
    col = n.mix(dirt, col, (0.045, 0.036, 0.025))
    rough = n.add(0.84, n.mul(fine, 0.10))
    return n.surface(col, rough, 0.0, n.bump(n.add(n.mul(fibre, 0.65), n.mul(fine, 0.35)), 0.16, 0.010), 0.24)


def enamel(name, color, chip=0.08, shine=0.22):
    """Clean vintage vitreous enamel nameplate: warm smooth glaze, crisp rounded rim, restrained micro-wear (zero rust streaks)."""
    n = kit.Nodes(name)
    broad, fine = n.noise(0.65, 4, 0.52), n.noise(12.0, 5, 0.58)
    col = n.mix(n.step(broad, 0.22, 0.78), color, tuple(c * 0.88 for c in color))
    # Subtle glaze warmth variation only
    col = n.mix(n.mul(n.step(fine, 0.52, 0.82), 0.05), col, tuple(c * 0.82 for c in color))
    # Tiny restrained edge nick only at extreme corners when chip > 0
    edge = n.mul(n.edges(0.07), n.step(n.noise(4.0, 5, 0.64), 0.78 - 0.18 * chip, 0.81 - 0.18 * chip))
    col = n.mix(n.mul(edge, 0.75), col, (0.045, 0.036, 0.030))
    dirt = n.math('MINIMUM', n.mul(n.crevice(0.40), 0.18), 0.14)
    col = n.mix(dirt, col, (0.038, 0.030, 0.024))
    rough = n.lerp(edge, n.lerp(dirt, shine, 0.45), 0.68)
    return n.surface(col, rough, 0.0, n.bump(n.add(n.mul(fine, 0.08), n.mul(edge, -0.45)), 0.18, 0.012, n.rounded(0.04)), 0.58)


def cloth_cover():
    """Fine woven crimson bookbinding linen: crisp cross-weave threads, gentle gold-era patina, clean spine crevices."""
    n = kit.Nodes('book')
    weave = n.top(n.noise(1.0, 2, 0.52, n.scaled(52.0, 6.0, 6.0)), n.noise(1.0, 2, 0.52, n.scaled(6.0, 52.0, 52.0)))
    mid = n.noise(1.2, 6, 0.58)
    col = n.mix(n.step(mid, 0.28, 0.74), (0.105, 0.020, 0.015), (0.185, 0.038, 0.026))
    col = n.mix(n.mul(n.step(weave, 0.52, 0.82), 0.12), col, (0.220, 0.052, 0.036))
    worn = n.mul(n.edges(0.14), n.step(n.noise(3.8, 5, 0.65), 0.58, 0.76))
    col = n.mix(n.mul(worn, 0.42), col, (0.235, 0.135, 0.082))
    col = n.mix(n.math('MINIMUM', n.mul(n.crevice(0.45), 0.34), 0.26), col, room.SOOT)
    return n.surface(col, 0.80, 0.0, n.bump(n.add(n.mul(weave, 0.85), n.mul(mid, 0.22)), 0.30, 0.015, n.rounded(0.05)), 0.30)


def glass(name, color=(0.02, 0.014, 0.010)):
    n = kit.Nodes(name)
    return n.surface(color, 0.12, 0.0, None, 0.8)


def filament(name):
    """A bulb: hot in the middle, amber where the glass turns away."""
    n = kit.Nodes(name)
    face = n.t.nodes.new('ShaderNodeVectorMath')
    face.operation = 'DOT_PRODUCT'
    n.t.links.new(n.geo.outputs['Normal'], face.inputs[0])
    n.t.links.new(n.geo.outputs['Incoming'], face.inputs[1])
    core = n.math('POWER', n.math('MAXIMUM', face.outputs['Value'], 0.0), 7.0)
    return n.glow(n.mix(core, (0.110, 0.034, 0.006), (1.0, 0.64, 0.27)), 1.0)


def site_materials():
    m = kit.make_materials()
    m.update({
        'boards': boards(),
        'baize': kit.plain('baize', (0.024, 0.042, 0.026), (0.046, 0.068, 0.042), 0.94, 6.5, 0.06, grime=0.18, relief=0.45, spots=(0.022, 0.034, 0.022)),
        'chalk': kit.plain('chalk', (0.190, 0.184, 0.160), (0.360, 0.348, 0.308), 0.96, 8.0, 0.04, grime=0.14, relief=0.28, spots=(0.095, 0.095, 0.082)),
        'letter': enamel('letter', (0.300, 0.060, 0.034), 0.18),
        'letter_in': enamel('letter_in', (0.400, 0.330, 0.220), 0.12, 0.45),
        'plate': enamel('plate', (0.545, 0.495, 0.398), 0.06, 0.22),
        'book': cloth_cover(),
        'bulb': filament('bulb'),
        'bulb_dead': glass('bulb_dead'),
        'flame': kit.glow('flame', (1.0, 0.44, 0.10), 1.0),
        'beacon': kit.glow('beacon', (1.0, 0.07, 0.03), 1.0),
        'lamp_glow': kit.glow('lamp_glow', (1.0, 0.62, 0.28), 1.0),
        'eyes': kit.glow('eyes', (1.0, 0.66, 0.26), 1.0),
        'photo': picture('photo', os.path.join(ASSETS, 'art', 'art_corralito_2001.webp'), 0.34, 1.0, 0.06, 0.48),
        'photo_b': picture('photo_b', os.path.join(ASSETS, 'art', 'art_currency_board_1991.webp'), 0.34, 1.0, 0.06, 0.48),
        'manila': clean_paper('manila', (0.430, 0.305, 0.155), (0.305, 0.205, 0.098)),
        'manila_b': clean_paper('manila_b', (0.355, 0.240, 0.118), (0.245, 0.158, 0.075)),
        'folder': clean_paper('folder', (0.395, 0.275, 0.138), (0.280, 0.185, 0.088)),
        'print': clean_paper('print', (0.640, 0.595, 0.485), (0.500, 0.452, 0.350), grain=0.14),
    })
    return m


# ---------------------------------------------------------------------------------------------------- the sign
def ellipse(cx, cy, rx, ry, n):
    return [(cx + rx * math.cos(TAU * i / n), cy + ry * math.sin(TAU * i / n)) for i in range(n)]


def along(points, step, closed=False):
    """Places at even steps along a line, its ends included."""
    pts = points + points[:1] if closed else points
    lengths = [math.dist(a, b) for a, b in zip(pts, pts[1:])]
    total = sum(lengths)
    count = max(1, round(total / step))
    out = []
    for i in range(count if closed else count + 1):
        d = total * i / count
        for a, b, length in zip(pts, pts[1:], lengths):
            if d <= length + 1e-9:
                out.append((a[0] + (b[0] - a[0]) * d / length, a[1] + (b[1] - a[1]) * d / length))
                break
            d -= length
    return out


S = 0.22
LETTERS = {
    # width, outlines counter-clockwise (the second one is a hole), lines of bulbs
    'E': (0.74, [[(0, 0), (0.74, 0), (0.74, S), (S, S), (S, 0.39), (0.62, 0.39), (0.62, 0.61), (S, 0.61), (S, 1 - S), (0.74, 1 - S), (0.74, 1), (0, 1)]],
          [([(0.11, 0.11), (0.11, 0.89)], False), ([(0.235, 0.11), (0.645, 0.11)], False), ([(0.235, 0.50), (0.53, 0.50)], False), ([(0.235, 0.89), (0.645, 0.89)], False)]),
    'K': (0.80, [[(0, 0), (S, 0), (S, 0.24), (0.335, 0.393), (0.53, 0), (0.80, 0), (0.495, 0.607), (0.79, 1), (0.52, 1), (S, 0.60), (S, 1), (0, 1)]],
          [([(0.11, 0.11), (0.11, 0.89)], False), ([(0.27, 0.47), (0.605, 0.90)], False), ([(0.455, 0.385), (0.625, 0.09)], False)]),
    'O': (0.90, [ellipse(0.45, 0.5, 0.45, 0.5, 44), ellipse(0.45, 0.5, 0.235, 0.285, 44)], [(ellipse(0.45, 0.5, 0.342, 0.392, 60), True)]),
    'N': (0.82, [[(0, 0), (S, 0), (S, 0.62), (0.60, 0), (0.82, 0), (0.82, 1), (0.60, 1), (0.60, 0.38), (S, 1), (0, 1)]],
          [([(0.11, 0.09), (0.11, 0.90)], False), ([(0.71, 0.10), (0.71, 0.91)], False), ([(0.215, 0.78), (0.605, 0.215)], False)]),
}
SIGN = dict(high=2.16, gap=0.40, low=4.22, back=-6.12, deep=0.34)
# Burnt out: letter and number of the bulb
DEAD = {('E', 9), ('K', 2), ('K', 13), ('O', 7), ('N', 11), ('N', 16)}


def sign(k):
    """Channel letters from a dance hall that went under: sheet iron, enamel, and a bulb wherever one still fits."""
    h, deep, z0 = SIGN['high'], SIGN['deep'], SIGN['back']
    total = sum(LETTERS[c][0] for c in 'EKON') * h + 3 * SIGN['gap']
    left = -total / 2 - 0.05
    sag = {'E': 0.012, 'K': -0.010, 'O': 0.006, 'N': -0.022}
    for c in 'EKON':
        width, outlines, lines = LETTERS[c]
        with k.frame(left + width * h / 2, SIGN['low'] + h / 2, z0, lean=sag[c]):
            def at(p, z=0.0):
                return (p[0] - width / 2) * h, (p[1] - 0.5) * h, z
            k.node('letter_' + c)
            # Back plate: the hole of the O is simply left out
            if len(outlines) == 1:
                with k.frame(0, 0, 0, tilt=UP):
                    k.slab([(at(p)[0], -at(p)[1]) for p in outlines[0]][::-1], -0.02, 0.0, 'letter_in')
            else:
                a, b = outlines
                k.sheet(len(a), 1, lambda u, v: at(tuple(q + (w - q) * v for q, w in zip(b[round(u * len(a)) % len(a)], a[round(u * len(a)) % len(a)])), 0.0), 'letter_in', False)
            for outline in outlines:
                n = len(outline)
                turn = 1 if outline is outlines[0] else -1
                for i in range(n):
                    p, q = at(outline[i]), at(outline[(i + 1) % n])
                    d = math.dist(p, q)
                    nx, ny = (q[1] - p[1]) / d * turn, -(q[0] - p[0]) / d * turn
                    smooth = n > 20
                    for off, mat in ((0.0, 'letter'), (-0.024, 'letter_in')):
                        e = [(p[0] + nx * off, p[1] + ny * off), (q[0] + nx * off, q[1] + ny * off)]
                        face = [(*e[0], -0.02), (*e[1], -0.02), (*e[1], deep), (*e[0], deep)]
                        k.quad(face if (turn > 0) == (off == 0.0) else face[::-1], mat)
                    if not smooth and i % 2 == 0:
                        for t in (0.25, 0.75):
                            k.bolt(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 0.10, 0.017, 'x' if abs(nx) > 0.7 and nx > 0 else '-x' if abs(nx) > 0.7 else 'y' if ny > 0 else '-y')
                k.sweep([(at(p)[0], at(p)[1], deep) for p in outline], 0.026, 'letter', 6, True)
            i = 0
            for line, closed in lines:
                for p in along(line, 0.112, closed):
                    x, y, _ = at(p)
                    k.cyl((x, y, 0.0), (x, y, 0.070), 0.044, 'black', 10)
                    k.cyl((x, y, 0.066), (x, y, 0.106), 0.030, 'brass', 10)
                    dead = (c, i) in DEAD
                    if not dead or c != 'K':
                        # A pear-shaped glass, its axis towards the hall
                        with k.frame(x, y, 0.104, tilt=UP):
                            k.lathe([(0.026, 0.0), (0.036, 0.020), (0.058, 0.054), (0.066, 0.086), (0.058, 0.118), (0.034, 0.140), (0.0004, 0.148)], 0, 0, 0,
                                    'bulb_dead' if dead else 'bulb', 12)
                    i += 1
        left += width * h + SIGN['gap']
    k.node('sign_rails')
    # Two angle irons behind, clamps, and what is left of the wiring
    for y in (SIGN['low'] + 0.40, SIGN['low'] + 1.74):
        k.box(9.4, 0.12, 0.030, -0.05, y, z0 - 0.050, 'rust', 0.004)
        k.box(9.4, 0.030, 0.10, -0.05, y + 0.050, z0 - 0.095, 'rust', 0.004)
        for x in (-4.55, -2.42, -0.17, 2.18, 4.45):
            k.bolt(x, y, z0 - 0.034, 0.034, 'z')
    for x in (-4.60, 4.50):
        chain(k, (x, SIGN['low'] + 1.80, z0 - 0.09), (x + 0.02, 6.60, z0 - 0.50))
        k.box(0.08, 1.60, 0.030, x, SIGN['low'] + 1.07, z0 - 0.075, 'rust', 0.004)
    ends = [(-4.45, 4.70), (-2.20, 4.42), (-0.10, 4.50), (2.10, 4.40), (4.40, 4.86)]
    for a, b in zip(ends, ends[1:]):
        k.wire([(a[0], a[1], z0 - 0.03), (a[0] + 0.4, a[1] - 0.36, z0 + 0.06), ((a[0] + b[0]) / 2, min(a[1], b[1]) - 0.52, z0 + 0.10), (b[0] - 0.4, b[1] - 0.34, z0 + 0.05), (b[0], b[1], z0 - 0.03)],
               0.022, 'rubber', 6, 22)
    k.box(0.52, 0.40, 0.20, 4.92, 5.02, z0 - 0.02, 'grey', 0.02)
    k.cyl((4.92, 5.02, z0 + 0.08), (4.92, 5.02, z0 + 0.12), 0.05, 'red', 12)
    k.wire([(4.92, 4.82, z0), (5.02, 4.40, z0 + 0.02), (5.60, 4.02, z0 - 0.1), (6.40, 4.10, z0 - 0.4), (6.92, 4.60, z0 - 0.7)], 0.034, 'rubber', 7, 26)


def chain(k, a, b, r=0.020, link=0.150):
    n = max(2, round(math.dist(a, b) / (link * 0.72)))
    for i in range(n):
        t = (i + 0.5) / n
        c = [p + (q - p) * t for p, q in zip(a, b)]
        pts = []
        for j in range(12):
            w = TAU * j / 12
            u, v = 0.036 * math.cos(w), (link / 2 - 0.036) * (1 if math.sin(w) > 0 else -1) + 0.036 * math.sin(w)
            pts.append((c[0] + u, c[1] + v, c[2]) if i % 2 else (c[0], c[1] + v, c[2] + u))
        k.sweep(pts, r * 0.72, 'steel', 5, True)


# --------------------------------------------------------------------------------------- the table and what is on it
MAT = (-4.10, 3.90, -2.76, 2.30)


def tabletop(k):
    k.node('tabletop')
    z = -3.86
    while z < 4.6:
        w = 0.98 + rng.uniform(-0.07, 0.07)
        k.box(13.8, 0.20, w - 0.014, -0.05 + rng.uniform(-0.025, 0.025), -0.10 + rng.uniform(-0.004, 0.004), z + w / 2, 'boards', 0.012)
        z += w
    k.box(13.9, 0.34, 0.05, -0.05, -0.16, -3.90, 'iron', 0.008)
    # Baize with the players' chalk lines, as in the game
    x0, x1, z0, z1 = MAT
    k.slab([(x0, z0), (x1, z0), (x1, z1), (x0, z1)][::-1], 0.0, 0.022, 'baize', 0.006)
    for z in (-0.86, 0.94):
        for x in (-2.48, -1.29, -0.10, 1.09, 2.28):
            for s in (-1, 1):
                k.box(1.09, 0.0012, 0.020, x, 0.0228, z + s * 0.80, 'chalk', 0.0, turn=rng.uniform(-0.006, 0.006))
                k.box(0.020, 0.0012, 1.60, x + s * 0.535, 0.0228, z, 'chalk', 0.0, turn=rng.uniform(-0.006, 0.006))
    for x in (x0 + 0.09, x1 - 0.09):
        for z in (z0 + 0.09, z1 - 0.09):
            k.cyl((x, 0.020, z), (x, 0.030, z), 0.070, 'steel', 18)
            k.bolt(x, 0.029, z, 0.036, mat='iron', washer=False, h=0.028)


def manual(k):
    """The book that explains the trade, leaning on a brick of notes so that it can be read from across the table."""
    k.node('manual')
    w, h, d = 1.66, 2.20, 0.250
    with k.frame(0, 0.030, 0, tilt=-1.02):
        # Covers, spine with classic raised binding bands, fine block of 24 layered pages
        k.box(w, h, 0.034, 0, h / 2, d / 2 + 0.017, 'book', 0.010)
        k.box(w, h, 0.034, 0, h / 2, -d / 2 - 0.017, 'book', 0.010)
        k.wrap(2, 16, lambda t, a: (-w / 2 + 0.010 - 0.052 * max(0.0, math.cos(a)), h * t, (d / 2 + 0.030) * math.sin(a)) if math.cos(a) > 0 else (-w / 2 + 0.045, h * t, (d / 2 + 0.030) * math.sin(a)), 'book')
        # Spine hinge groove & 4 raised binding bands with brass fillets
        k.box(0.014, h - 0.04, 0.008, -w / 2 + 0.135, h / 2, d / 2 + 0.033, 'coal', 0.002)
        for by in (0.36, 0.84, 1.36, 1.84):
            k.cyl((-w / 2 - 0.024, by, -d / 2 - 0.012), (-w / 2 - 0.024, by, d / 2 + 0.012), 0.018, 'book', 10)
        for i in range(24):
            z = -d / 2 + d * (i + 0.5) / 24
            k.box(w - 0.088 - 0.008 * math.sin(i * 1.7), h - 0.072, d / 24 * 0.88, 0.020 - 0.010 * ((i / 11.5 - 1) ** 2), h / 2 + 0.003 * math.sin(i * 2.1), z, 'paper' if i % 3 else 'print', 0.0)
        z = d / 2 + 0.0345
        # Blind-tooled brass border frame on front cover
        for y in (0.11, h - 0.11):
            k.box(w - 0.28, 0.010, 0.0025, 0.03, y, z + 0.001, 'brass', 0.0)
        for x in (-w / 2 + 0.18, w / 2 - 0.11):
            k.box(0.010, h - 0.22, 0.0025, x, h / 2, z + 0.001, 'brass', 0.0)
        # Corners of brass with crisp rivets, pasted cream label, sharp typography
        for x, y in ((w / 2, 0.0), (w / 2, h)):
            t = 1 if y else -1
            k.box(0.225, 0.225, 0.011, x - 0.104, y - t * 0.104, z, 'brass', 0.003)
            k.cyl((x - 0.056, y - t * 0.056, z), (x - 0.056, y - t * 0.056, z + 0.012), 0.014, 'bright', 10)
        k.box(1.140, 0.800, 0.006, -0.015, h * 0.665, z, 'print', 0.001)
        for y in (h * 0.665 - 0.365, h * 0.665 + 0.365):
            k.box(1.050, 0.011, 0.002, -0.015, y, z + 0.004, 'coal', 0.0)
        k.text("OPERATOR'S", 0.152, -0.015, h * 0.665 + 0.215, z + 0.0038, 'coal', 0.0011)
        k.text('MANUAL', 0.252, -0.015, h * 0.665 + 0.020, z + 0.0038, 'dymo', 0.0011)
        k.text('ECONOMIC  KINETICS  OF  NATIONS', 0.054, -0.015, h * 0.665 - 0.180, z + 0.0038, 'coal', 0.0009)
        k.text('No 1  ·  1914', 0.068, -0.015, h * 0.665 - 0.275, z + 0.0038, 'coal', 0.0009)
        # The wheel that is on the coins, the cards and the vault door
        cx, cy, r = -0.015, h * 0.235, 0.305
        k.torus(cx, cy, z, r, 0.021, 'brass', 44, 8, 'z')
        k.torus(cx, cy, z, r * 0.40, 0.014, 'brass', 30, 8, 'z')
        for i in range(6):
            a = TAU * i / 6 + UP
            k.box(r * 0.62, 0.040, 0.016, cx + r * 0.70 * math.cos(a), cy + r * 0.70 * math.sin(a), z + 0.002, 'brass', 0.004, lean=-a)
        k.cyl((cx, cy, z), (cx, cy, z + 0.022), 0.052, 'brass', 20)
        # Slips somebody has left between the pages
        for x, y, mat, a in ((0.88, 1.72, 'dymo', 0.05), (0.90, 1.30, 'notes', -0.04), (0.885, 0.86, 'typed', 0.03)):
            k.box(0.300, 0.150, 0.004, x, y, -0.02 + 0.06 * a, mat, 0.0, lean=a)
        k.sweep([(0.10, h - 0.02, 0.02), (0.11, h + 0.05, 0.03), (0.16, h + 0.10, 0.10), (0.20, h + 0.02, 0.19)], 0.012, 'dymo', 5)
    for i in range(4):
        desk.note_brick(k, 0.10 + 0.03 * math.sin(i * 2.0), 0.024 + i * 0.108, -1.52, 0.08 * math.sin(i * 3.1), 0.106)


def folder(k, tag, w, h, thick, tab, mat):
    """One case: crisp cardstock leaves, dense layered papers inside, sharp indexed tab."""
    k.box(w, h, 0.017, 0, h / 2, thick / 2, mat, 0.004)
    k.box(w, h + 0.05, 0.017, 0, (h + 0.05) / 2, -thick / 2, mat, 0.004)
    k.box(0.64, 0.21, 0.017, tab, h + 0.132, -thick / 2, mat, 0.006)
    k.box(0.52, 0.130, 0.004, tab, h + 0.134, -thick / 2 + 0.0100, 'print', 0.0)
    k.text(tag, 0.122, tab, h + 0.132, -thick / 2 + 0.0130, 'dymo', 0.0009)
    for i in range(10):
        z = -thick / 2 + 0.014 + (thick - 0.028) * i / 9
        pmat = 'print' if i % 3 == 0 else ('typed' if i % 2 else 'paper')
        k.box(w - 0.065 - 0.035 * abs(math.sin(i * 1.7)), h - 0.018, 0.0045, 0.014 * math.sin(i * 2.7), h / 2 + 0.016 + 0.032 * abs(math.sin(i * 2.1)), z, pmat, 0.0, lean=0.010 * math.sin(i * 4.1))


def dossiers(k):
    """Three countries in a steel tray, the nearest one half pulled out."""
    k.node('dossiers')
    w, d = 2.44, 1.10
    k.box(w, 0.036, d, 0, 0.046, 0, 'olive', 0.006)
    for s in (-1, 1):
        k.extrude([(d / 2, 0.03), (d / 2, 0.34), (0.10, 0.46), (-d / 2, 0.92), (-d / 2, 0.03)][::-1], s * w / 2 - 0.016, s * w / 2 + 0.016, 'olive', 0.006)
        k.box(0.10, 0.030, 0.26, s * (w / 2 + 0.030), 0.30, 0.10, 'steel', 0.006)
        for z in (0.0, 0.20):
            k.bolt(s * (w / 2 + 0.016), 0.30, z, 0.018, 'x' if s > 0 else '-x')
    k.box(w, 0.90, 0.032, 0, 0.47, -d / 2, 'olive', 0.006)
    k.box(w, 0.31, 0.032, 0, 0.185, d / 2, 'olive', 0.006)
    k.box(0.62, 0.150, 0.010, -0.62, 0.190, d / 2 + 0.020, 'steel', 0.004)
    k.box(0.54, 0.096, 0.004, -0.62, 0.190, d / 2 + 0.0265, 'print', 0.0)
    k.text('CASES', 0.074, -0.62, 0.190, d / 2 + 0.0290, 'coal', 0.0008)
    k.cyl((0.45, 0.150, d / 2 + 0.05), (0.95, 0.150, d / 2 + 0.05), 0.016, 'bright', 8)
    for x in (0.45, 0.95):
        k.cyl((x, 0.150, d / 2), (x, 0.150, d / 2 + 0.055), 0.016, 'bright', 8)
    for z in (-0.44, 0.44):
        for s in (-1, 1):
            k.cyl((s * 1.08, 0.0, z), (s * 1.08, 0.034, z), 0.050, 'rubber', 10)
    with k.frame(0.02, 0.07, -0.40, tilt=-0.13, lean=0.012):
        folder(k, 'ZW', 2.24, 1.62, 0.150, 0.72, 'manila_b')
    with k.frame(-0.02, 0.07, -0.10, tilt=-0.17, lean=-0.016):
        folder(k, 'DE', 2.22, 1.42, 0.140, -0.02, 'folder')
    with k.frame(0.03, 0.07, 0.235, tilt=-0.25, lean=0.020):
        folder(k, 'AR', 2.24, 1.22, 0.170, -0.76, 'manila')
        z = 0.085 + 0.009
        # Printed form, a photograph under its clip, and the only colour on it
        k.box(1.02, 0.62, 0.003, -0.46, 0.78, z, 'print', 0.0, lean=0.015)
        k.text('CENTRAL BANK', 0.092, -0.46, 0.985, z + 0.003, 'coal', 0.0007, lean=0.015)
        for i in range(3):
            k.box(0.86 - 0.12 * (i % 2), 0.008, 0.001, -0.46 - 0.06 * (i % 2), 0.890 - i * 0.062, z + 0.0025, 'coal', 0.0, lean=0.015)
        k.text('SECRET', 0.150, -0.42, 0.605, z + 0.0045, 'ink', 0.0007, lean=0.10)
        for off in (-0.092, 0.092):
            k.box(0.70, 0.013, 0.0012, -0.42 + off * math.sin(0.10), 0.605 + off * math.cos(0.10), z + 0.0045, 'ink', 0.0, lean=0.10)
        with k.frame(0.56, 0.800, z + 0.012, lean=-0.085, tilt=0.02):
            k.box(0.900, 0.700, 0.004, 0, 0, 0, 'letters', 0.0)
            k.screen([(-0.405, -0.305, 0.0030), (0.405, -0.305, 0.0030), (0.405, 0.305, 0.0030), (-0.405, 0.305, 0.0030)], 'photo')
            clip(k, -0.250, 0.330, 0.006)
        with k.frame(0.62, 0.700, z + 0.004, lean=0.13):
            k.box(0.820, 0.640, 0.004, 0, 0, 0, 'letters', 0.0)
            k.screen([(-0.365, -0.275, 0.0026), (0.365, -0.275, 0.0026), (0.365, 0.275, 0.0026), (-0.365, 0.275, 0.0026)], 'photo_b')
        string = 0.0085
        k.sweep([(1.135, 0.36, -0.10), (1.140, 0.36, z), (0.30, 0.350, z + 0.018), (-0.40, 0.362, z + 0.014), (-1.135, 0.352, z), (-1.135, 0.352, -0.10)], string, 'string', 5)


def clip(k, x, y, z, s=1.0):
    pts = [(-0.030, -0.110), (-0.030, 0.060), (0.0, 0.092), (0.030, 0.060), (0.030, -0.140), (0.0, -0.170), (-0.052, -0.140), (-0.052, 0.080)]
    k.sweep(kit.curve([(x + a * s, y + b * s, z) for a, b in pts], 26), 0.0075, 'bright', 6)


def plate(k, x, z, wide, high=PLATE_HIGH):
    """Enamel sign on two pegs; what it says is printed by the page. It leans back so that it squarely faces the player."""
    with k.frame(x, 0.030, z, tilt=-PITCH):
        k.box(wide, high, 0.026, 0, 0.13 + high / 2, 0, 'plate', 0.012)
        k.box(wide - 0.10, 0.012, 0.003, 0, 0.13 + 0.050, 0.0140, 'dymo', 0.0)
        k.box(wide - 0.10, 0.012, 0.003, 0, 0.13 + high - 0.050, 0.0140, 'dymo', 0.0)
        for s in (-1, 1):
            k.box(0.012, high - 0.10, 0.003, s * (wide / 2 - 0.050), 0.13 + high / 2, 0.0140, 'dymo', 0.0)
            k.screw(s * (wide / 2 - 0.095), 0.13 + high / 2, 0.013, 0.022)
            k.box(0.050, 0.30, 0.018, s * wide * 0.30, 0.13, -0.022, 'steel', 0.004)
            k.box(0.150, 0.022, 0.34, s * wide * 0.30, 0.0, -0.02, 'steel', 0.004, tilt=PITCH)


# One thing for each way to play: name, place, turn, scale, and the place of its plate
THINGS = {'manual': ((-3.62, 0.022, 0.86), 0.17, 1.08), 'dossiers': ((-0.02, 0.022, 0.30), 0.0, 1.04), 'dealer': ((3.62, 0.022, 0.30), -0.36, 1.46)}
PLATES = {'manual': (-3.32, 2.62, 2.06), 'dossiers': (0.0, 2.62, 2.06), 'dealer': (3.32, 2.62, 2.06)}


def backs(k):
    """Cards the machine has already thrown."""
    for x, z, turn, y in ((2.30, 1.30, 0.62, 0.030), (2.62, 1.62, 0.20, 0.036), (3.02, 1.52, -0.22, 0.044)):
        with k.frame(x, y, z, turn=turn):
            k.box(0.72, 0.007, 1.08, 0, 0, 0, 'letters', 0.0)
            k.screen([(-0.36, 0.0042, 0.54), (0.36, 0.0042, 0.54), (0.36, 0.0042, -0.54), (-0.36, 0.0042, -0.54)], 'card_back')


def things(k):
    (x, y, z), turn, s = THINGS['manual']
    with k.frame(x, y, z, turn=turn, scale=s):
        manual(k)
    (x, y, z), turn, s = THINGS['dossiers']
    with k.frame(x, y, z, turn=turn, scale=s):
        dossiers(k)
    (x, y, z), turn, s = THINGS['dealer']
    with k.frame(x, y, z, turn=turn, scale=s):
        props_dealer.dealer(k)
    k.node('plates')
    for x, z, wide in PLATES.values():
        plate(k, x, z, wide)
    k.node('backs')
    backs(k)


def clutter(k):
    """The rest of his evening."""
    k.node('clutter')
    with k.frame(5.75, 0, -2.90, turn=-0.78, scale=1.08):
        desk.work_lamp(k)
    k.node('clutter2')
    desk.bundle(k, -6.05, -2.50, 0.10, (0.150, 0.120, 0.090))
    desk.roll(k, -4.50, -3.05, 0.05, 1.180, 0.062, 'blueprint')
    desk.oil_can(k, -6.20, -1.05)
    desk.pencil_tin(k, -5.95, 0.55)
    desk.key_ring(k, -5.80, 2.30)
    desk.mug(k, 5.75, 0.95)
    desk.bill_spike(k, 6.35, -0.55)
    with k.frame(0.0, 0, 0.0):
        desk.money(k)
    for x, z, m in ((-1.86, 1.62, 'brass'), (-1.72, 1.40, 'steel'), (-2.02, 1.44, 'brass'), (1.70, 1.52, 'brass'), (5.15, 2.05, 'brass'), (5.32, 2.22, 'steel')):
        desk.coin(k, x, z, 0.024, mat=m)
    desk.coin(k, -1.80, 1.50, 0.036, tilt=0.12)
    desk.pencil(k, (1.45, 0.046, 1.72), (2.02, 0.046, 1.46), 0.0200, 'red')
    # Ashtray with a cigar in front of him
    with k.frame(1.42, 0.022, -1.62):
        k.lathe([(0.0, 0.0), (0.260, 0.0), (0.276, 0.014), (0.290, 0.086), (0.278, 0.098), (0.262, 0.088), (0.236, 0.030), (0.0, 0.026)], 0, 0, 0, 'brass', 30)
        k.lathe([(0.0, 0.050), (0.120, 0.044), (0.190, 0.034), (0.228, 0.030)][::-1], 0, 0, 0, 'ash', 20)
        k.cyl((0.02, 0.086, 0.02), (0.44, 0.128, 0.10), 0.036, 'cigar', 14, 0.034)
        k.cyl((0.02, 0.086, 0.02), (-0.03, 0.081, 0.011), 0.0345, 'ash', 14, 0.026)


# ------------------------------------------------------------------------------------------------------- the owner
def his_hands(k_names):
    """Gloves and sleeves in the pose they have in the game."""
    import build_arms
    import build_gloves

    data = np.load(os.path.join(HERE, 'banker_seated.npz'))
    glove = bpy.data.materials.new('glove')
    glove.use_nodes = True
    t = glove.node_tree
    b = next(x for x in t.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value, b.inputs['Specular IOR Level'].default_value = 0.44, 0.5
    for file, colour in (('banker_glove.webp', True), ('banker_glove_normal.webp', False)):
        img = t.nodes.new('ShaderNodeTexImage')
        img.image = bpy.data.images.load(os.path.join(ASSETS, 'models', file))
        if colour:
            t.links.new(img.outputs[0], b.inputs['Base Color'])
        else:
            img.image.colorspace_settings.name = 'Non-Color'
            n = t.nodes.new('ShaderNodeNormalMap')
            n.inputs['Strength'].default_value = 1.2
            t.links.new(img.outputs[0], n.inputs['Color'])
            t.links.new(n.outputs[0], b.inputs['Normal'])
    sleeve = glove.copy()
    sleeve.name = 'sleeve'
    for node in sleeve.node_tree.nodes:
        if node.type == 'TEX_IMAGE':
            normal = 'normal' in node.image.name
            node.image = bpy.data.images.load(os.path.join(ASSETS, 'models', 'banker_arm_normal.webp' if normal else 'banker_arm.webp'))
            if normal:
                node.image.colorspace_settings.name = 'Non-Color'
        if node.type == 'BSDF_PRINCIPLED':
            node.inputs['Roughness'].default_value, node.inputs['Specular IOR Level'].default_value = 0.95, 0.15
    for name in ('glove_r', 'glove_l', 'arm_r', 'arm_l'):
        co, uv, tri = data[name + '_co'], data[name + '_uv'], data[name + '_tri'].reshape(-1, 3)
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(P(*map(float, c))) for c in co], [], tri.tolist())
        layer = me.uv_layers.new(name='uv')
        arm = name.startswith('arm')
        flat = uv[tri.reshape(-1)].astype(np.float32)
        if True:
            # glTF counts v from the top
            flat = np.column_stack([flat[:, 0], 1 - flat[:, 1]]).astype(np.float32)
        layer.data.foreach_set('uv', flat.ravel())
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(me)
        bm.free()
        me.shade_smooth()
        me.materials.append(sleeve if arm else glove)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)


def his_body(path):
    """Face, hat and coat from build_banker.py, saved once as `path`: carving them takes a minute."""
    with bpy.data.libraries.load(path) as (source, target):
        target.objects = [n for n in source.objects if n == 'banker']
    o = target.objects[0]
    o.matrix_world = Matrix.Translation(P(-0.1, -1.78, -5.45)) @ Matrix.Scale(4.0, 4)
    bpy.context.scene.collection.objects.link(o)
    return o


def his_eyes(k):
    k.node('eyes')
    with k.frame(-0.1, -1.78 + 4.0 * 1.24, -5.45, scale=4.0 * 1.38):
        for s in (-1, 1):
            k.lathe([(0.0004, -0.0060), (0.0050, -0.0040), (0.0066, 0.0), (0.0050, 0.0040), (0.0004, 0.0060)], s * 0.064, -0.007, 0.101, 'eyes', 12)


def save_banker(path):
    import build_banker

    scene, obj, *_ = build_banker.build()
    for o in list(scene.objects):
        if o != obj:
            bpy.data.objects.remove(o)
    bpy.data.libraries.write(path, {obj}, compress=True)


PLAQUE_HELPER_PY = r'''
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

out_dir = sys.argv[1]
os.makedirs(out_dir, exist_ok=True)
W, H = 3072, 1440
SC = W / 4096.0

FONT_SONGTI = '/System/Library/Fonts/Supplemental/Songti.ttc'
FONT_TNR_B = '/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf'

def load_font(path, size, index=0):
    return ImageFont.truetype(path, max(8, round(size * SC)), index=index)

def draw_tracked_centered(draw, y_center, text, font, tracking, dot_r=None):
    y_center *= SC
    tracking *= SC
    if dot_r is not None:
        dot_r = max(2, round(dot_r * SC))
    parts = text.split('·') if dot_r else [text]
    if len(parts) == 1:
        widths = [draw.textlength(ch, font=font) for ch in text]
        total_w = sum(widths) + tracking * max(0, len(text) - 1)
        x = (W - total_w) / 2.0
        bb = draw.textbbox((0, 0), text, font=font)
        y = y_center - (bb[3] - bb[1]) / 2.0 - bb[1]
        for ch, w in zip(text, widths):
            draw.text((x, y), ch, font=font, fill=255)
            x += w + tracking
        return
    # Crisp geometric middot so small dots never vanish at 1080p
    seg_ws = []
    for seg in parts:
        s = seg.strip()
        ws = [draw.textlength(ch, font=font) for ch in s]
        seg_ws.append((s, ws, sum(ws) + tracking * max(0, len(s) - 1)))
    gap = dot_r * 3.4
    total_w = sum(sw[2] for sw in seg_ws) + (len(seg_ws) - 1) * (2 * gap + 2 * dot_r)
    x = (W - total_w) / 2.0
    sample = parts[0].strip()
    bb = draw.textbbox((0, 0), sample, font=font)
    y = y_center - (bb[3] - bb[1]) / 2.0 - bb[1]
    for idx, (s, ws, sw) in enumerate(seg_ws):
        for ch, w in zip(s, ws):
            draw.text((x, y), ch, font=font, fill=255)
            x += w + tracking
        x -= tracking
        if idx < len(seg_ws) - 1:
            cx = x + gap + dot_r
            draw.ellipse([cx - dot_r, y_center - dot_r, cx + dot_r, y_center + dot_r], fill=255)
            x += 2 * gap + 2 * dot_r

def draw_divider(draw, y_center, half_len=1640, thickness=13, diamond_r=28, gap=28):
    y_center *= SC
    half_len = round(half_len * SC)
    thickness = max(4, round(thickness * SC))
    diamond_r = round(diamond_r * SC)
    gap = round(gap * SC)
    cx = W // 2
    y0 = int(y_center - thickness / 2)
    y1 = int(y_center + thickness / 2)
    draw.rectangle([cx - half_len, y0, cx - diamond_r - gap, y1], fill=255)
    draw.rectangle([cx + diamond_r + gap, y0, cx + half_len, y1], fill=255)
    pts = [(cx, y_center - diamond_r), (cx + diamond_r, y_center), (cx, y_center + diamond_r), (cx - diamond_r, y_center)]
    draw.polygon(pts, fill=255)

def make_layer():
    img = Image.new('L', (W, H), 0)
    return img, ImageDraw.Draw(img)

f_top = load_font(FONT_TNR_B, 82)
f_ekon = load_font(FONT_TNR_B, 505)
f_zh_sub = load_font(FONT_SONGTI, 204, index=1)
f_en_sub = load_font(FONT_TNR_B, 98)
f_zh_desc = load_font(FONT_SONGTI, 130, index=1)
f_en_desc = load_font(FONT_TNR_B, 80)
f_bot = load_font(FONT_TNR_B, 66)

# Three engraving depth tiers so big letters carve deeply while small lines stay razor-sharp and luminous
deep_img, d_deep = make_layer()
med_img, d_med = make_layer()
fine_img, d_fine = make_layer()

draw_tracked_centered(d_fine, 184, 'CENTRAL BANK ARCHIVE · EST. 1914–2019', f_top, 5, dot_r=9)
draw_divider(d_med, 294, half_len=1640, thickness=13, diamond_r=28, gap=28)
draw_tracked_centered(d_deep, 590, 'EKON', f_ekon, 72)
draw_tracked_centered(d_med, 954, '国家经济动力学', f_zh_sub, 36)
draw_tracked_centered(d_med, 1134, 'ECONOMIC KINETICS OF NATIONS', f_en_sub, 7)
draw_divider(d_med, 1266, half_len=1640, thickness=13, diamond_r=28, gap=28)
draw_tracked_centered(d_fine, 1430, '历史宏观经济危机与货币政策推演', f_zh_desc, 13)
draw_tracked_centered(d_fine, 1578, 'MACROECONOMIC CRISIS & POLICY SIMULATION', f_en_desc, 3)
draw_tracked_centered(d_fine, 1744, 'NO. 04 · MONETARY & BANKING SYSTEM', f_bot, 6, dot_r=7)

def tier_carve(img, blur_r, depth, sh_dy):
    m = np.asarray(img, np.float32) / 255.0
    # Smooth V-carve bevel profile from wall surface (1.0) down into recessed letter (1.0 - depth)
    bevel = np.asarray(img.filter(ImageFilter.GaussianBlur(radius=blur_r)), np.float32) / 255.0
    groove = np.maximum(m, bevel * 0.80)
    # Recessed top-wall shadow inside the carved groove & crisp lower rim highlight under overhead spot
    inner_sh = np.clip(m - np.minimum(m, np.roll(m, sh_dy, axis=0)), 0.0, 1.0)
    inner_sh = np.asarray(Image.fromarray(np.uint8(inner_sh * 255)).filter(ImageFilter.GaussianBlur(radius=max(0.8, blur_r * 0.40))), np.float32) / 255.0
    rim_hi = np.clip(np.roll(m, -max(1, sh_dy - 1), axis=0) - m, 0.0, 1.0)
    return m, groove * depth, inner_sh * depth, rim_hi * depth

m_d, g_d, s_d, r_d = tier_carve(deep_img, 3.2, 1.00, 4)
m_m, g_m, s_m, r_m = tier_carve(med_img,  1.8, 0.56, 2)
m_f, g_f, s_f, r_f = tier_carve(fine_img, 1.0, 0.28, 2)

gold_mask = np.clip(np.maximum.reduce([m_d, m_m, m_f]), 0.0, 1.0)
depth_map = np.clip(np.maximum.reduce([g_d, g_m, g_f]), 0.0, 1.0)
height_16 = np.uint16(np.clip((1.0 - depth_map) * 65535.0, 0, 65535))
ao_sh = np.clip(np.maximum.reduce([s_d, s_m, s_f]), 0.0, 1.0)
rim_hi = np.clip(np.maximum.reduce([r_d, r_m, r_f]), 0.0, 1.0)
# Subtle cement chamfer border just outside the gold inlay
lip = np.clip(depth_map - gold_mask, 0.0, 1.0)

Image.fromarray(np.uint8(gold_mask * 255)).save(os.path.join(out_dir, 'plaque_gold.png'))
Image.fromarray(height_16).save(os.path.join(out_dir, 'plaque_height.png'))
ao_rgb = np.stack([ao_sh, rim_hi, lip], axis=-1)
Image.fromarray(np.uint8(np.clip(ao_rgb * 255, 0, 255))).save(os.path.join(out_dir, 'plaque_ao.png'))
print('PLAQUE_TEX_READY', out_dir, flush=True)
'''


def ensure_plaque_textures(work):
    """Render crisp 4K V-carved inscription masks via system Python + Pillow (Songti SC + Times New Roman Bold)."""
    tex_dir = os.path.join(work, 'plaque_tex')
    paths = [os.path.join(tex_dir, f'plaque_{k}.png') for k in ('gold', 'height', 'ao')]
    subprocess.run(['python3', '-c', PLAQUE_HELPER_PY, tex_dir], check=True)
    return tuple(paths)


def _soviet_wall_graph(n, green_line=0.46):
    """Shared world-space Soviet two-tone architectural wall graph:
    - Lower dado (below y = 0.46, continuous from far left through both flanking I-beams to far right, visually flush
      along the tabletop rear horizon): deep weathered Soviet dark hunter-green oil paint.
    - Upper wall: raw textured grey-white plastered/poured concrete with natural trowel furrows & subtle aging
      (zero brick grid lines, zero Voronoi holes, zero muddy black soot blotches).
    """
    y = n.axis('z')  # Game height Y is Blender Z
    broad = n.noise(0.30, 5, 0.56)
    mid = n.noise(1.55, 6, 0.60)
    grit = n.noise(13.0, 6, 0.66)
    micro = n.noise(36.0, 4, 0.62)

    # Natural weathered plaster / concrete furrows & subtle irregular trowel grooves (no regular grid or circular holes)
    furrow_v = n.warped(0.55, 0.45)
    furrow_h = n.noise(2.2, 6, 0.64, furrow_v)
    trowel_x = n.noise(1.0, 5, 0.62, n.scaled(0.32, 3.8, 3.8))
    trowel_z = n.noise(1.0, 5, 0.60, n.scaled(4.2, 0.35, 0.45))
    # Subtle natural hairline plaster crazing
    crack_v = n.warped(1.8, 0.25)
    crack_n = n.noise(3.6, 5, 0.65, crack_v)
    crack = n.mul(n.step(n.math('ABSOLUTE', n.math('SUBTRACT', crack_n, 0.50)), 0.014, 0.002, 0.0, 1.0), n.step(broad, 0.42, 0.72))

    # Upper raw grey-white aged concrete / lime-cement plaster (subdued archival tone, never bright white gallery)
    up_col = n.mix(n.step(broad, 0.20, 0.80), (0.140, 0.142, 0.134), (0.248, 0.246, 0.232))
    up_col = n.mix(n.step(mid, 0.34, 0.76, 0.0, 0.24), up_col, (0.112, 0.114, 0.107))
    up_col = n.mix(n.step(furrow_h, 0.44, 0.78, 0.0, 0.20), up_col, (0.102, 0.105, 0.098))
    up_col = n.mix(n.step(grit, 0.40, 0.80, 0.0, 0.18), up_col, (0.275, 0.272, 0.256))
    up_col = n.mix(n.mul(crack, 0.42), up_col, (0.068, 0.070, 0.066))

    up_height = n.add(
        n.add(n.mul(furrow_h, 0.38), n.mul(trowel_x, 0.22)),
        n.add(n.mul(trowel_z, 0.16), n.add(n.mul(grit, 0.28), n.add(n.mul(micro, 0.16), n.mul(crack, -0.55)))),
    )
    up_rough = n.lerp(n.add(n.mul(broad, 0.5), n.mul(grit, 0.5)), 0.80, 0.94)

    # Lower deep weathered Soviet dark green oil dado paint (continuous full wall width, clearly legible in dim vault light)
    lo_col = n.mix(n.step(broad, 0.22, 0.78), (0.025, 0.062, 0.039), (0.046, 0.100, 0.064))
    lo_col = n.mix(n.step(mid, 0.38, 0.78, 0.0, 0.22), lo_col, (0.016, 0.042, 0.026))
    lo_col = n.mix(n.step(grit, 0.52, 0.84, 0.0, 0.14), lo_col, (0.060, 0.118, 0.078))
    lo_height = n.add(n.mul(furrow_h, 0.16), n.add(n.mul(grit, 0.18), n.mul(micro, 0.10)))
    lo_rough = n.lerp(n.add(n.mul(mid, 0.5), n.mul(grit, 0.5)), 0.50, 0.66)

    # Crisp horizontal paint boundary aligned to tabletop height (y = 0.02) with subtle natural brush/wear micro-edge
    edge_jitter = n.mul(n.math('SUBTRACT', n.noise(7.5, 4, 0.60), 0.5), 0.028)
    y_eff = n.add(y, edge_jitter)
    is_upper = n.step(y_eff, green_line - 0.010, green_line + 0.010, 0.0, 1.0)
    # Very restrained edge wear hairline right along the dado boundary
    seam_band = n.mul(n.step(y_eff, green_line - 0.032, green_line, 0.0, 1.0), n.step(y_eff, green_line, green_line + 0.022, 1.0, 0.0))

    col = n.mix(is_upper, lo_col, up_col)
    col = n.mix(n.mul(seam_band, 0.22), col, (0.072, 0.074, 0.068))
    height = n.lerp(is_upper, lo_height, up_height)
    rough = n.lerp(is_upper, lo_rough, up_rough)
    spec = n.lerp(is_upper, 0.44, 0.34)

    # Clean, restrained architectural crevice grounding only (zero muddy black smears)
    dirt = n.math('MINIMUM', n.mul(n.crevice(1.1), 0.32), 0.34)
    col = n.mix(dirt, col, (0.030, 0.032, 0.030))
    return col, rough, height, spec


def concrete_wall():
    """Soviet two-tone archival bunker wall: deep weathered dark green dado below, raw grey-white concrete above."""
    n = room.Nodes('concrete_wall')
    col, rough, height, spec = _soviet_wall_graph(n, green_line=0.46)
    b = n.t.nodes.new('ShaderNodeBsdfPrincipled')
    n.link(col, b.inputs['Base Color'])
    n.link(rough, b.inputs['Roughness'])
    b.inputs['Metallic'].default_value = 0.0
    n.link(spec, b.inputs['Specular IOR Level'])
    n.link(n.bump(height, 0.54, 0.028), b.inputs['Normal'])
    o = n.t.nodes.new('ShaderNodeOutputMaterial')
    n.t.links.new(b.outputs[0], o.inputs[0])
    return n.mat


def concrete_wall_plaque(gold_path, height_path, ao_path):
    """Exact continuation of the flush raw concrete wall, with V-carved recessed brushed antique gold inscription."""
    n = room.Nodes('concrete_wall_plaque')
    wall_col, wall_rough, wall_height, wall_spec = _soviet_wall_graph(n, green_line=0.46)

    uv = n.t.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'plaque'

    def tex(path, non_color=True):
        t = n.t.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(path)
        t.extension = 'CLIP'
        if non_color:
            t.image.colorspace_settings.name = 'Non-Color'
        n.t.links.new(uv.outputs[0], t.inputs['Vector'])
        return t

    gold_mask = tex(gold_path, True).outputs['Color']
    carve_h = tex(height_path, True).outputs['Color']
    ao_tex = tex(ao_path, True)
    sep = n.t.nodes.new('ShaderNodeSeparateColor')
    n.t.links.new(ao_tex.outputs['Color'], sep.inputs['Color'])
    inner_sh, rim_hi, lip = sep.outputs[0], sep.outputs[1], sep.outputs[2]

    # Subtle concrete chamfer shadow/highlight along the carved groove edge
    w_col = n.mix(n.mul(lip, 0.32), wall_col, (0.072, 0.074, 0.068))
    w_col = n.mix(n.mul(rim_hi, 0.22), w_col, (0.300, 0.295, 0.275))

    # Brushed antique bronze-gold inlay inside the carved grooves (refined satin metallic so small letters stay crisp & legible)
    brush = n.noise(1.0, 5, 0.58, n.scaled(0.8, 36.0, 36.0))
    patina = n.noise(2.8, 5, 0.55)
    gold_col = n.mix(n.step(brush, 0.25, 0.78), (0.520, 0.365, 0.135), (0.795, 0.595, 0.245))
    gold_col = n.mix(n.mul(n.step(patina, 0.42, 0.78), 0.18), gold_col, (0.400, 0.275, 0.105))
    # Restrained recessed top-edge groove shadow inside the engraved gold letters
    gold_col = n.mix(n.mul(inner_sh, 0.38), gold_col, (0.165, 0.112, 0.040))
    gold_rough = n.lerp(brush, 0.34, 0.46)

    col = n.mix(gold_mask, w_col, gold_col)
    rough = n.lerp(gold_mask, wall_rough, gold_rough)
    metal = n.mul(gold_mask, 0.78)
    spec = n.lerp(gold_mask, wall_spec, 0.65)

    # Combine wall surface relief with crisp, controlled V-carved engraving depth (no specular shattering on fine lines)
    wall_bump = n.bump(n.mul(wall_height, n.math('SUBTRACT', 1.0, n.mul(gold_mask, 0.80))), 0.50, 0.026)
    final_norm = n.bump(carve_h, 0.68, 0.016, wall_bump)

    b = n.t.nodes.new('ShaderNodeBsdfPrincipled')
    n.link(col, b.inputs['Base Color'])
    n.link(rough, b.inputs['Roughness'])
    n.link(metal, b.inputs['Metallic'])
    n.link(spec, b.inputs['Specular IOR Level'])
    n.link(final_norm, b.inputs['Normal'])
    o = n.t.nodes.new('ShaderNodeOutputMaterial')
    n.t.links.new(b.outputs[0], o.inputs[0])
    return n.mat


def steel_column_material():
    """Dark weathered riveted industrial I-beam steel (distinct gunmetal-iron silhouette & crisp rivet highlights)."""
    n = room.Nodes('column_steel')
    mid, fine = n.noise(2.2, 6, 0.58), n.noise(16.0, 5, 0.62)
    brush = n.noise(1.0, 4, 0.58, n.scaled(22.0, 22.0, 1.4))
    col = n.mix(n.step(mid, 0.28, 0.74), (0.056, 0.059, 0.064), (0.122, 0.127, 0.134))
    col = n.mix(n.mul(n.edges(0.05), 0.48), col, (0.215, 0.220, 0.228))
    col = n.mix(n.math('MINIMUM', n.mul(n.crevice(0.55), 0.32), 0.34), col, (0.020, 0.022, 0.024))
    rough = n.lerp(n.add(n.mul(mid, 0.5), n.mul(brush, 0.5)), 0.34, 0.52)
    return n.surface(col, rough, 0.82, n.bump(n.add(n.mul(fine, 0.32), n.mul(brush, 0.42)), 0.24, 0.014, n.rounded(0.028)), 0.58)


def hall(scene, work):
    """Start menu enclosure: flush Soviet two-tone concrete wall directly against desk,
    flanking riveted industrial I-beam columns (no overhead beam), and single-line carved perimeter groove
    framing the flush V-carved antique-gold inscription at high centre.
    """
    gold_path, height_path, ao_path = ensure_plaque_textures(work)
    materials = room.make_materials()
    materials['concrete_wall'] = concrete_wall()
    materials['concrete_wall_plaque'] = concrete_wall_plaque(gold_path, height_path, ao_path)
    materials['column_steel'] = steel_column_material()
    b = room.Builder(materials)

    # Flush against desk bumper (tabletop bumper ends at z = -3.925) -> zero gap!
    WALL_Z = -3.920
    SIDE_X = 14.5
    FLOOR = -4.3
    CEIL = 7.4
    FRONT = 13.0

    # High-wall plaque zone (clearly shifted upward away from the 3 desk items; safe across 16:9 / 16:10 / 4:3)
    # Flush inner face: 6.32 x 2.96 (aspect 2.135:1), centered at (0.0, 4.28) -> Y in [2.80, 5.76]
    # Single carved perimeter groove ONLY (no recessed rectangular box!): crisp 0.115 wide, 0.068 deep, 45° bevels
    PW_IN, PH_IN = 6.32, 2.96
    PY_C = 4.28
    G_W, G_D, G_B = 0.115, 0.068, 0.038  # total groove width, depth into wall, 45° bevel run on each lip
    ix0, ix1 = -PW_IN / 2, PW_IN / 2
    iy0, iy1 = PY_C - PH_IN / 2, PY_C + PH_IN / 2
    ox0, ox1 = ix0 - G_W, ix1 + G_W
    oy0, oy1 = iy0 - G_W, iy1 + G_W
    bx0, bx1 = ox0 + G_B, ox1 - G_B
    by0, by1 = oy0 + G_B, oy1 - G_B
    cx0, cx1 = ix0 - G_B, ix1 + G_B
    cy0, cy1 = iy0 - G_B, iy1 + G_B
    Z_DEEP = WALL_Z - G_D

    b.texel = 1.0
    # Outer wall surrounding the perimeter groove outer rectangle (exact coplanar quads)
    b.quad([(-SIDE_X, FLOOR, WALL_Z), (SIDE_X, FLOOR, WALL_Z), (SIDE_X, oy0, WALL_Z), (-SIDE_X, oy0, WALL_Z)], 'concrete_wall')
    b.quad([(-SIDE_X, oy1, WALL_Z), (SIDE_X, oy1, WALL_Z), (SIDE_X, CEIL, WALL_Z), (-SIDE_X, CEIL, WALL_Z)], 'concrete_wall')
    b.quad([(-SIDE_X, oy0, WALL_Z), (ox0, oy0, WALL_Z), (ox0, oy1, WALL_Z), (-SIDE_X, oy1, WALL_Z)], 'concrete_wall')
    b.quad([(ox1, oy0, WALL_Z), (SIDE_X, oy0, WALL_Z), (SIDE_X, oy1, WALL_Z), (ox1, oy1, WALL_Z)], 'concrete_wall')

    # Helper to build 4 mitered trapezoidal strips between two concentric axis-aligned rectangles at z_a -> z_b
    def ring(ax0, ax1, ay0, ay1, za, dx0, dx1, dy0, dy1, zb, mat):
        # Bottom, Top, Left, Right strips (CCW facing +Z)
        b.quad([(ax0, ay0, za), (ax1, ay0, za), (dx1, dy0, zb), (dx0, dy0, zb)], mat)
        b.quad([(dx0, dy1, zb), (dx1, dy1, zb), (ax1, ay1, za), (ax0, ay1, za)], mat)
        b.quad([(ax0, ay0, za), (dx0, dy0, zb), (dx0, dy1, zb), (ax0, ay1, za)], mat)
        b.quad([(dx1, dy0, zb), (ax1, ay0, za), (ax1, ay1, za), (dx1, dy1, zb)], mat)

    # Single-line V/trapezoidal carved perimeter groove: outer 45° bevel -> recessed groove floor -> inner 45° bevel back to flush WALL_Z!
    ring(ox0, ox1, oy0, oy1, WALL_Z, bx0, bx1, by0, by1, Z_DEEP, 'concrete_wall')
    ring(bx0, bx1, by0, by1, Z_DEEP, cx0, cx1, cy0, cy1, Z_DEEP, 'concrete_wall')
    ring(cx0, cx1, cy0, cy1, Z_DEEP, ix0, ix1, iy0, iy1, WALL_Z, 'concrete_wall')

    # Side walls, floor & ceiling for physical light bounce
    b.quad([(-SIDE_X, FLOOR, FRONT), (SIDE_X, FLOOR, FRONT), (SIDE_X, FLOOR, WALL_Z), (-SIDE_X, FLOOR, WALL_Z)], 'floor')
    b.quad([(-SIDE_X, CEIL, WALL_Z), (SIDE_X, CEIL, WALL_Z), (SIDE_X, CEIL, FRONT), (-SIDE_X, CEIL, FRONT)][::-1], 'concrete')
    for s in (-1, 1):
        x = s * SIDE_X
        near, far = (WALL_Z, FRONT) if s > 0 else (FRONT, WALL_Z)
        b.quad([(x, FLOOR, near), (x, FLOOR, far), (x, CEIL, far), (x, CEIL, near)], 'concrete')
    b.quad([(-SIDE_X, FLOOR, FRONT), (SIDE_X, FLOOR, FRONT), (SIDE_X, CEIL, FRONT), (-SIDE_X, CEIL, FRONT)], 'dark')

    # ONLY left & right flanking riveted industrial steel I-beam columns (overhead crossbeam completely removed!)
    for s in (-1, 1):
        cx = s * 7.35
        cz = WALL_Z + 0.30
        # Heavy I-beam: front flange, rear flange flush against concrete wall, deep central web
        b.box(0.58, CEIL - FLOOR, 0.085, cx, (CEIL + FLOOR) / 2, cz + 0.24, 'column_steel', 0.008)
        b.box(0.58, CEIL - FLOOR, 0.085, cx, (CEIL + FLOOR) / 2, cz - 0.26, 'column_steel', 0.008)
        b.box(0.095, CEIL - FLOOR, 0.46, cx, (CEIL + FLOOR) / 2, cz - 0.01, 'column_steel', 0.005)
        # Double vertical rows of industrial dome rivets along the front flange
        ry = -0.30
        while ry < CEIL - 0.2:
            for rx_off in (-0.175, 0.175):
                rx = cx + rx_off
                rz = cz + 0.282
                b.cyl((rx, ry, rz), (rx, ry, rz + 0.032), 0.044, 'column_steel', 12, 0.028)
                b.cyl((rx, ry, rz + 0.026), (rx, ry, rz + 0.042), 0.028, 'column_steel', 12, 0.009)
            ry += 0.36

    mesh = bpy.data.meshes.new('hall')
    b.bm.to_mesh(mesh)
    b.bm.free()
    for m in materials.values():
        m.name = 'room_' + m.name
        mesh.materials.append(m)
    scene.collection.objects.link(bpy.data.objects.new('hall', mesh))

    # Separate coplanar flush inner plaque panel with exact [0, 1] x [0, 1] UV 'plaque' for 4K V-carved gold inscription
    pbm = bmesh.new()
    v0 = pbm.verts.new(P(ix0, iy0, WALL_Z))
    v1 = pbm.verts.new(P(ix1, iy0, WALL_Z))
    v2 = pbm.verts.new(P(ix1, iy1, WALL_Z))
    v3 = pbm.verts.new(P(ix0, iy1, WALL_Z))
    face = pbm.faces.new((v0, v1, v2, v3))
    uv_layer = pbm.loops.layers.uv.new('plaque')
    for loop, uv in zip(face.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
        loop[uv_layer].uv = uv
    pmesh = bpy.data.meshes.new('wall_plaque')
    pbm.to_mesh(pmesh)
    pbm.free()
    pmesh.materials.append(materials['concrete_wall_plaque'])
    scene.collection.objects.link(bpy.data.objects.new('wall_plaque', pmesh))


def lamp(scene, name, kind, at, to, color, **kw):
    data = bpy.data.lights.new(name, kind)
    data.color, data.energy = color, 0.0
    for key, value in kw.items():
        setattr(data, key, value)
    o = bpy.data.objects.new(name, data)
    o.location = P(*at)
    o.rotation_euler = (P(*to) - P(*at)).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(o)


def card_back():
    """The back of the game's own cards, taken out of the card model."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, 'models', 'card_entity_3d.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    image = None
    for o in new:
        for slot in getattr(o.data, 'materials', None) or []:
            if slot and 'back' in slot.name and slot.use_nodes:
                image = next((n.image for n in slot.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image), image)
    for o in new:
        bpy.data.objects.remove(o)
    n = kit.Nodes('card_back')
    if image is None:
        return n.surface((0.09, 0.02, 0.016), 0.5)
    img = n.t.nodes.new('ShaderNodeTexImage')
    img.image = image
    uv = n.t.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'whole'
    n.t.links.new(uv.outputs[0], img.inputs[0])
    return n.surface(img.outputs[0], 0.46, 0.0, None, 0.4)


def build_room(work):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Path-tracing already computes true global illumination; trim redundant per-ray AO/Bevel sub-samples in this script only
    _orig_crevice, _orig_rounded = room.Nodes.crevice, room.Nodes.rounded

    def _fast_crevice(self, dist):
        out = _orig_crevice(self, dist)
        for node in reversed(self.t.nodes):
            if node.type == 'AMBIENT_OCCLUSION':
                node.samples = 2
                break
        return out

    def _fast_rounded(self, radius):
        out = _orig_rounded(self, radius)
        for node in reversed(self.t.nodes):
            if node.type == 'BEVEL':
                node.samples = 2
                break
        return out

    room.Nodes.crevice = _fast_crevice
    room.Nodes.rounded = _fast_rounded
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    hall(scene, work)
    materials = site_materials()
    materials['card_back'] = card_back()
    k = kit.Kit(materials)
    k.texel = 1.0
    tabletop(k)
    things(k)
    clutter(k)
    mesh = bpy.data.meshes.new('props')
    bmesh.ops.triangulate(k.bm, faces=[f for f in k.bm.faces if len(f.verts) > 4])
    names = k.names
    layer = k.bm.faces.layers.int['part']
    tags = {name: p['tag'] for name, p in k.parts.items()}
    # What the game would light itself gets a light of its own here
    for f in k.bm.faces:
        if f[layer] == tags['dealer_lamp']:
            f.material_index = names.index('beacon')
        elif f[layer] == tags['dealer_deck_face']:
            f.material_index = names.index('card_back')
        elif f[layer] == tags['dealer_counter']:
            f.material_index = names.index('coal')
        elif f[layer] in (tags['lamp_lining'], tags['lamp_bulb']):
            f.material_index = names.index('lamp_glow' if f[layer] == tags['lamp_bulb'] else 'white')
    k.bm.to_mesh(mesh)
    k.bm.free()
    for m in materials.values():
        mesh.materials.append(m)
    scene.collection.objects.link(bpy.data.objects.new('props', mesh))
    print('TRIS', sum(len(p.vertices) - 2 for p in mesh.polygons), flush=True)

    # Two-stage chiaroscuro underground-vault lighting:
    # 1) Dedicated high-wall plaque spotlight (ON even before entering in room_dark!)
    # Aimed slightly lower (y=4.00) with wide soft feather so all 7 lines including bottom details glow evenly
    lamp(scene, 'plaque_spot', 'SPOT', (0.0, 7.15, 0.35), (0.0, 4.00, -3.92), (1.0, 0.87, 0.68),
         spot_size=math.radians(76), spot_blend=0.78, shadow_soft_size=0.34)
    # Restrained wide frontal satin-gold glint fill locked tightly to the carved bronze-gold inscription (no center blowout)
    lamp(scene, 'plaque_glint', 'AREA', (0.0, 3.60, 2.80), (0.0, 4.20, -3.92), (1.0, 0.88, 0.70),
         shape='RECTANGLE', size=8.0, size_y=2.8, spread=math.radians(54))

    # 2) Three directional industrial spotlights focused onto the 3 desktop hero objects + their enamel plates (ON in room_lit)
    lamp(scene, 'key_manual', 'SPOT', (-3.25, 6.9, 3.9), (-3.45, 0.45, 1.35), (1.0, 0.83, 0.60),
         spot_size=math.radians(40), spot_blend=0.64, shadow_soft_size=0.34)
    lamp(scene, 'key_dossiers', 'SPOT', (0.0, 6.9, 3.9), (0.0, 0.45, 1.25), (1.0, 0.85, 0.64),
         spot_size=math.radians(38), spot_blend=0.64, shadow_soft_size=0.34)
    lamp(scene, 'key_dealer', 'SPOT', (3.30, 7.2, 4.35), (3.45, 0.50, 1.30), (1.0, 0.83, 0.60),
         spot_size=math.radians(39), spot_blend=0.66, shadow_soft_size=0.38)

    # Restrained atmospheric overhead & banker-lamp fills so corners & outer walls stay deep underground vault shadow
    # while still subtly revealing the flanking riveted I-beams and the continuous Soviet dark-green dado paint
    warm = (1.0, 0.75, 0.46)
    lamp(scene, 'pendant', 'SPOT', (-0.1, 7.6, -0.4), (-0.1, 0, -0.2), warm, spot_size=math.radians(92), spot_blend=0.82, shadow_soft_size=0.40)
    lamp(scene, 'front', 'AREA', (-2.4, 6.4, 7.6), (0.0, 0.5, 0.6), (1.0, 0.84, 0.64), shape='RECTANGLE', size=2.6, size_y=1.2)
    lamp(scene, 'desk', 'SPOT', (5.30, 1.50, -2.35), (3.9, 0.0, -0.7), (1.0, 0.70, 0.38), spot_size=math.radians(118), spot_blend=0.5, shadow_soft_size=0.12)
    lamp(scene, 'wall_soft', 'AREA', (0.0, 5.4, 2.4), (0.0, 1.8, -3.92), (0.80, 0.86, 0.92), shape='RECTANGLE', size=16.0, size_y=2.6)
    for side in (-1, 1):
        lamp(scene, f'gel{side}', 'AREA', (side * 6.5, 6.0, 2.5), (side * 9.0, 2.0, -3.8), (1.0, 0.14, 0.11), shape='RECTANGLE', size=2.0, size_y=4.0)

    # 3) Hover highlight spotlights (wide enough so top of manual "OPERATOR'S" and ZW tab stay 100% crisp & fully lit!)
    hover_cfg = {
        'manual':   ((-3.25, 7.1, 4.3), (-3.48, 0.82, 0.90), 39),
        'dossiers': ((0.0,   7.1, 4.3), (0.0,   0.82, 0.72), 37),
        'dealer':   ((3.25,  7.1, 4.3), (3.48,  0.84, 0.78), 38),
    }
    for name, (at_p, to_p, deg) in hover_cfg.items():
        lamp(scene, 'spot_' + name, 'SPOT', at_p, to_p, (1.0, 0.82, 0.58),
             spot_size=math.radians(deg), spot_blend=0.60, shadow_soft_size=0.26)

    cam = bpy.data.cameras.new('player')
    cam.sensor_fit = 'VERTICAL'
    cam.angle = math.radians(FOV)
    # Tack-sharp from foreground enamel plates & 3 desk items all the way to the carved wall inscription (no DoF blur!)
    cam.dof.use_dof = False
    o = bpy.data.objects.new('player', cam)
    o.location = P(*EYE)
    o.rotation_euler = (P(*AT) - P(*EYE)).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(o)
    scene.camera = o
    return scene


# Each light pass rendered cleanly on its own and mixed in cut_site_pictures.py
ROOM_PASSES = {
    'plaque': {'plaque_spot': 840.0, 'plaque_glint': 15.0},
    'small': {'beacon': 4.2, 'lamp_glow': 2.5},
    'main': {
        'key_manual': 920.0, 'key_dossiers': 880.0, 'key_dealer': 880.0,
        'pendant': 780.0, 'front': 155.0, 'desk': 140.0, 'lamp_glow': 10.0,
        'wall_soft': 115.0,
    },
    'red': {'gel-1': 65.0, 'gel1': 65.0},
    'manual': {'spot_manual': 2100.0},
    'dossiers': {'spot_dossiers': 2100.0},
    'dealer': {'spot_dealer': 2100.0},
}

# Per-pass sample multipliers so high-detail hero passes stay crisp while sparse/single-spot passes render quickly
PASS_SAMPLE_SCALE = {
    'main': 1.00,
    'plaque': 0.90,
    'manual': 0.55,
    'dossiers': 0.55,
    'dealer': 0.55,
    'small': 0.40,
    'red': 0.35,
}

# Generous render-border bounds (xmin, xmax, ymin, ymax in Blender coords where y=0 is bottom) for sparse/localized passes.
# Because use_crop_to_border is False, Blender outputs full-resolution EXRs with exact zero outside the lit zone (3x faster!).
PASS_BORDERS = {
    'small':    (0.56, 0.94, 0.08, 0.76),
    'manual':   (0.05, 0.49, 0.00, 0.74),
    'dossiers': (0.27, 0.73, 0.00, 0.78),
    'dealer':   (0.51, 0.95, 0.00, 0.78),
}


def set_pass(on):
    for light in bpy.data.lights:
        light.energy = on.get(light.name, 0.0)
    for m in bpy.data.materials:
        node = m.node_tree and m.node_tree.nodes.get('GLOW')
        if node:
            node.inputs[1].default_value = on.get(m.name, 0.0)


def shoot(scene, passes, out):
    cpu = arg('--cpu')
    room.use_gpu(scene)
    if cpu:
        scene.cycles.device = 'CPU'
        scene.render.threads_mode, scene.render.threads = 'FIXED', int(cpu)
    scene.world = bpy.data.worlds.new('dark')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0.0
    scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.glossy_bounces = 4, 3, 2
    scene.cycles.sample_clamp_indirect = 4.0
    # Tile rendering keeps memory footprint compact on 8GB machines so OIDN never triggers swap thrashing
    scene.cycles.use_auto_tile = True
    scene.cycles.tile_size = 512
    base_samples = int(arg('--samples', 32))
    scene.cycles.samples = base_samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.render.use_persistent_data = True
    scene.view_settings.view_transform = 'Raw'
    wide = int(arg('--width', 3360))
    scene.render.resolution_x, scene.render.resolution_y = wide, round(wide / SHAPE)
    manual_window = arg('--window')
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '16'
    wanted = arg('--passes')
    for name, on in passes.items():
        if wanted and name not in wanted.split(','):
            continue
        set_pass(on)
        scene.cycles.samples = max(10, round(base_samples * PASS_SAMPLE_SCALE.get(name, 1.0)))
        s = scene.render
        if manual_window:
            s.use_border, s.use_crop_to_border = True, True
            s.border_min_x, s.border_max_x, s.border_min_y, s.border_max_y = map(float, manual_window.split(','))
        elif name in PASS_BORDERS:
            s.use_border, s.use_crop_to_border = True, False
            s.border_min_x, s.border_max_x, s.border_min_y, s.border_max_y = PASS_BORDERS[name]
        else:
            s.use_border, s.use_crop_to_border = False, False
        scene.render.filepath = f'{out}_{name}.exr'
        bpy.ops.render.render(write_still=True)
        print('PASS', name, f'({scene.cycles.samples} spp)', flush=True)


def where(scene):
    """Prints where things ended up in the picture, in shares of its width and height, for the page's stylesheet."""
    from bpy_extras.object_utils import world_to_camera_view

    def on(*p):
        v = world_to_camera_view(scene, scene.camera, P(*p))
        return round(v.x, 4), round(1 - v.y, 4)
    c, s = math.cos(PITCH), math.sin(PITCH)
    for name, (x, z, wide) in PLATES.items():
        lo, hi = 0.13, 0.13 + PLATE_HIGH
        print('PLATE', name, on(x - wide / 2, 0.030 + hi * c, z - hi * s), on(x + wide / 2, 0.030 + lo * c, z - lo * s), flush=True)


if __name__ == '__main__':
    out = arg('--out', '/tmp/site')
    os.makedirs(out, exist_ok=True)
    if '--banker' in room.ARGV:
        save_banker(os.path.join(out, 'banker.blend'))
    if arg('--shot') == 'room':
        scene = build_room(out)
        scene.render.resolution_x, scene.render.resolution_y = 2400, 1000
        bpy.context.view_layer.update()
        where(scene)
        shoot(scene, ROOM_PASSES, os.path.join(out, arg('--name', 'room')))
