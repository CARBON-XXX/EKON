"""
Tools behind build_props.py: worn materials at tabletop size, a modelling kit with named parts, preview and texture bake.

The room (build_back_room.py) bakes its light. These things stand under the game's live lamps, so only their surface is
baked: colour, occlusion / roughness / metal, and normals.
"""
import math
import os
import random
import sys
from contextlib import contextmanager

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_back_room as room  # noqa: E402
from build_back_room import P, RUST_DARK, RUST_HOT, RUST_MID, SOOT, arg  # noqa: E402

rng = random.Random(77)
CHANNELS = {}


# ------------------------------------------------------------------------------------------------ materials
class Nodes(room.Nodes):
    """The room's nodes, shrunk: the same rust and scratches on something the size of a shoebox."""

    K = 6.0

    def __init__(self, name):
        super().__init__(name)
        n = self.t.nodes.new('ShaderNodeVectorMath')
        n.operation = 'SCALE'
        self.t.links.new(self.pos, n.inputs[0])
        n.inputs['Scale'].default_value = self.K
        self.raw = self.pos
        self.pos = n.outputs[0]

    def crevice(self, dist):
        return super().crevice(dist / self.K)

    def rounded(self, radius):
        return super().rounded(radius / self.K)

    def bump(self, height, strength, dist, normal=None):
        return super().bump(height, strength, dist / self.K, normal)

    def surface(self, color, rough, metal=0.0, normal=None, spec=0.4):
        CHANNELS[self.mat.name] = (color, rough, metal)
        return super().surface(color, rough, metal, normal, spec)


def painted(name, paint, wear=0.28, rust=0.16, gloss=0.38, grime=0.30, radius=0.05, stripes=None):
    """Lightly-used industrial enamel over steel: crisp micro-stipple, restrained edge wear, clean crevices."""
    n = Nodes(name)
    broad, mid, fine = n.noise(0.9, 5, 0.56), n.noise(3.4, 7, 0.60), n.noise(24.0, 6, 0.62)
    stipple = n.noise(56.0, 4, 0.58)
    steel = n.mix(n.step(mid, 0.28, 0.72), (0.140, 0.135, 0.126), (0.310, 0.298, 0.275))
    rusty = n.mix(n.step(fine, 0.34, 0.68), RUST_DARK, RUST_MID)
    rusty = n.mix(n.mul(n.step(mid, 0.58, 0.74), 0.45), rusty, RUST_HOT)
    rust_at = n.step(n.add(mid, n.mul(fine, 0.20)), 0.91 - 0.14 * rust, 0.96 - 0.14 * rust)
    bare = n.mix(rust_at, steel, rusty)
    edge = n.step(n.edges(radius * 2.0), 0.14, 0.46)
    chip = n.mul(edge, n.step(n.noise(6.0, 6, 0.66), 0.72 - 0.22 * wear, 0.78 - 0.22 * wear))
    chip = n.top(chip, n.mul(n.step(n.add(n.mul(mid, 0.75), n.mul(fine, 0.25)), 0.92 - 0.12 * wear, 0.945 - 0.12 * wear), 0.55))
    cut = n.top(n.noise(1.0, 2, 0.5, n.scaled(1.1, 1.1, 34.0)), n.noise(1.0, 2, 0.5, n.scaled(30.0, 30.0, 1.6)))
    cut = n.mul(n.step(cut, 0.735, 0.755), n.step(n.noise(1.1, 4), 0.54, 0.66))
    chip = n.top(chip, n.mul(cut, 0.45 * wear))
    # Thin dark primer halo along crisp edge chips
    near = n.mul(edge, n.step(n.noise(6.0, 6, 0.66), 0.66 - 0.22 * wear, 0.73 - 0.22 * wear))
    light = tuple(min(1.0, c * 1.12) for c in paint)
    dark = tuple(c * 0.74 for c in paint)
    coat = n.mix(n.step(broad, 0.26, 0.74), dark, light)
    if stripes:
        lane = n.math('FRACT', n.mul(n.add(n.axis('x'), n.axis('z')), stripes[1]))
        coat = n.mix(n.step(lane, 0.49, 0.51), coat, stripes[0])
    coat = n.mix(n.mul(n.step(stipple, 0.46, 0.76), 0.06), coat, SOOT)
    color = n.mix(n.mul(near, 0.45), coat, (0.036, 0.028, 0.024))
    color = n.mix(chip, color, bare)
    drip = n.step(n.noise(1.3, 5, 0.58, n.scaled(5.2, 5.2, 0.28)), 0.64, 0.78)
    color = n.mix(n.mul(drip, 0.07 * rust), color, RUST_MID)
    metallic = n.mul(chip, n.lerp(rust_at, 0.88, 0.12))
    rough = n.lerp(chip, n.add(gloss, n.mul(n.math('SUBTRACT', stipple, 0.5), 0.22)), n.lerp(rust_at, 0.34, 0.80))
    dirt = n.add(n.mul(n.crevice(0.45), 0.42 * grime), n.mul(n.step(broad, 0.52, 0.80), 0.08 * grime))
    dirt = n.math('MINIMUM', dirt, 0.32)
    color = n.mix(dirt, color, SOOT)
    rough = n.lerp(n.mul(dirt, 0.45), rough, 0.82)
    metallic = n.mul(metallic, n.math('SUBTRACT', 1.0, n.mul(dirt, 0.6)))
    height = n.add(n.add(n.mul(chip, -0.55), n.mul(stipple, 0.18)), n.mul(fine, 0.10))
    return n.surface(color, rough, metallic, n.bump(height, 0.45, 0.018, n.rounded(radius)), 0.52)


def bare(name, dark, light, rust=0.14, rough=0.36, metal=0.92, grime=0.32, radius=0.03, pits=0.25, grain=None):
    """Brushed or machined bare metal with crisp bevel highlights and restrained patina."""
    n = Nodes(name)
    vec = n.scaled(*grain) if grain else n.scaled(1.2, 11.0, 11.0)
    mid, fine = n.noise(2.8, 7, 0.60), n.noise(22.0, 6, 0.64, vec)
    brush = n.noise(44.0, 4, 0.58, vec)
    base = n.mix(n.step(n.add(n.mul(mid, 0.48), n.mul(fine, 0.52)), 0.28, 0.72), dark, light)
    base = n.mix(n.mul(n.step(brush, 0.44, 0.72), 0.22), base, tuple(min(1.0, c * 1.24) for c in light))
    base = n.mix(n.mul(n.edges(radius * 2.0), 0.62), base, tuple(min(1.0, c * 1.65) for c in light))
    rusty = n.mix(n.step(fine, 0.34, 0.68), RUST_DARK, RUST_MID)
    rusty = n.mix(n.mul(n.step(mid, 0.58, 0.74), 0.50), rusty, RUST_HOT)
    drip = n.mul(n.step(n.noise(1.3, 5, 0.58, n.scaled(5.2, 5.2, 0.28)), 0.62, 0.78), 0.10 * rust)
    at = n.top(n.step(n.add(mid, n.mul(fine, 0.20)), 0.92 - 0.18 * rust, 0.97 - 0.18 * rust), drip)
    color = n.mix(at, base, rusty)
    dirt = n.math('MINIMUM', n.add(n.mul(n.crevice(0.42), 0.48 * grime), n.mul(n.step(n.noise(0.9, 4), 0.52, 0.80), 0.08 * grime)), 0.36)
    color = n.mix(dirt, color, SOOT)
    r = n.lerp(at, n.add(rough, n.mul(n.math('SUBTRACT', brush, 0.5), 0.22)), 0.80)
    r = n.lerp(n.mul(dirt, 0.50), r, 0.78)
    m = n.mul(n.lerp(at, metal, 0.14), n.math('SUBTRACT', 1.0, n.mul(dirt, 0.45)))
    height = n.add(n.add(n.mul(at, 0.28), n.mul(fine, pits * 0.65)), n.mul(brush, 0.22))
    return n.surface(color, r, m, n.bump(height, 0.45, 0.014, n.rounded(radius)), 0.55)


def plain(name, dark, light, rough=0.76, scale=3.0, spec=0.38, grime=0.30, grain=None, relief=0.45, radius=0.04, spots=None):
    """Wood, rubber, cloth, wax, porcelain: clean tactile surface with subtle practical wear."""
    n = Nodes(name)
    vec = n.scaled(*grain) if grain else None
    tex, fine = n.noise(scale, 7, 0.58, vec), n.noise(scale * 9, 5, 0.62, vec)
    color = n.mix(n.step(n.add(n.mul(tex, 0.68), n.mul(fine, 0.32)), 0.28, 0.72), dark, light)
    if spots:
        color = n.mix(n.mul(n.step(n.noise(2.0, 5, 0.58), 0.60, 0.70), 0.18), color, spots)
    dirt = n.top(n.math('MINIMUM', n.mul(n.crevice(0.42), 0.46 * grime), 0.30), n.mul(n.step(n.noise(1.0, 4), 0.54, 0.80), 0.08 * grime))
    color = n.mix(dirt, color, SOOT)
    r = n.add(rough, n.mul(n.math('SUBTRACT', fine, 0.5), 0.20))
    return n.surface(color, r, 0.0, n.bump(n.add(tex, n.mul(fine, 0.55)), relief, 0.020, n.rounded(radius)), spec)


def brick(name='brick'):
    """Crisp miniature industrial brickwork with clean mortar lines and mild soot weathering."""
    n = Nodes(name)
    v = n.t.nodes.new('ShaderNodeCombineXYZ')
    n.link(n.add(n.axis('x'), n.axis('y')), v.inputs[0])
    n.link(n.axis('z'), v.inputs[1])
    t = n.t.nodes.new('ShaderNodeTexBrick')
    n.link(v.outputs[0], t.inputs['Vector'])
    for key, value in {'Scale': 1.0, 'Mortar Size': 0.012, 'Mortar Smooth': 0.3, 'Bias': -0.1, 'Brick Width': 0.29, 'Row Height': 0.115}.items():
        t.inputs[key].default_value = value
    t.inputs['Color1'].default_value = (0, 0, 0, 1)
    t.inputs['Color2'].default_value = (1, 1, 1, 1)
    gap, mid, fine = t.outputs['Fac'], n.noise(1.8, 6, 0.60), n.noise(28, 5, 0.66)
    col = n.mix(t.outputs['Color'], (0.095, 0.038, 0.024), (0.235, 0.092, 0.054))
    col = n.mix(n.step(fine, 0.48, 0.82, 0.0, 0.30), col, (0.052, 0.032, 0.024))
    col = n.mix(gap, col, (0.145, 0.130, 0.112))
    runs = n.mul(n.step(n.noise(1.0, 6, 0.60, n.scaled(3.2, 3.2, 0.28)), 0.58, 0.74), 0.14)
    col = n.mix(runs, col, (0.030, 0.022, 0.018))
    dirt = n.math('MINIMUM', n.add(n.mul(n.crevice(0.42), 0.42), n.mul(n.step(mid, 0.52, 0.78), 0.10)), 0.36)
    col = n.mix(dirt, col, SOOT)
    height = n.add(n.mul(gap, -1.0), n.add(n.mul(mid, 0.24), n.mul(fine, 0.38)))
    return n.surface(col, n.lerp(runs, 0.88, 0.62), 0.0, n.bump(height, 0.72, 0.036))


def paper(name, light, dark, rows=0.0, hanging=False):
    """Clean archival paper stock: tactile pulp fibres, subtle warm ageing, zero muddy mould blots."""
    n = Nodes(name)
    tone = n.noise(1.6, 5, 0.56)
    fibre = n.noise(26.0, 5, 0.64)
    color = n.mix(n.step(tone, 0.34, 0.72, 0.0, 0.28), light, dark)
    color = n.mix(n.step(fibre, 0.42, 0.76, 0.0, 0.16), color, dark)
    if rows:
        # Unreadable lines of typing, running along x; on paper that hangs they follow the drop as well
        along = n.add(n.axis('y'), n.axis('z')) if hanging else n.axis('y')
        line = n.step(n.math('FRACT', n.mul(along, rows)), 0.52, 0.60)
        ink = n.mul(line, n.step(n.noise(1.0, 3, 0.7, n.scaled(9.0, rows, rows if hanging else 9.0)), 0.46, 0.52))
        color = n.mix(n.mul(ink, 0.72), color, (0.022, 0.018, 0.015))
    color = n.mix(n.math('MINIMUM', n.mul(n.crevice(0.30), 0.28), 0.28), color, SOOT)
    return n.surface(color, 0.88, 0.0, n.bump(n.add(n.mul(fibre, 0.65), n.mul(n.noise(3.2, 5, 0.58), 0.35)), 0.42, 0.022), 0.22)


def glow(name, color, strength=1.0):
    return room.Nodes(name).glow(color, strength)


def make_materials():
    return {
        'olive': painted('olive', (0.122, 0.128, 0.082), wear=0.28, rust=0.16, gloss=0.38, grime=0.30),
        'grey': painted('grey', (0.175, 0.176, 0.162), wear=0.26, rust=0.15, gloss=0.40, grime=0.28),
        'black': painted('black', (0.032, 0.031, 0.030), wear=0.24, rust=0.10, gloss=0.42, grime=0.26),
        'red': painted('red', (0.310, 0.038, 0.024), wear=0.26, rust=0.14, gloss=0.34, grime=0.28),
        'cream': painted('cream', (0.490, 0.440, 0.320), wear=0.22, rust=0.12, gloss=0.30, grime=0.24),
        'hazard': painted('hazard', (0.480, 0.300, 0.040), wear=0.30, rust=0.15, gloss=0.38, grime=0.28, stripes=((0.024, 0.022, 0.020), 0.98)),
        'green': painted('green', (0.020, 0.102, 0.052), wear=0.22, rust=0.12, gloss=0.16, grime=0.24, radius=0.03),
        'white': painted('white', (0.640, 0.600, 0.500), wear=0.20, rust=0.10, gloss=0.18, grime=0.22, radius=0.03),
        'steel': bare('steel', (0.185, 0.180, 0.168), (0.420, 0.408, 0.380), rust=0.14, rough=0.34, grime=0.30),
        'bright': bare('bright', (0.360, 0.352, 0.330), (0.640, 0.628, 0.592), rust=0.05, rough=0.24, grime=0.22),
        'iron': bare('iron', (0.056, 0.053, 0.050), (0.138, 0.132, 0.122), rust=0.18, rough=0.52, metal=0.68, grime=0.34, pits=0.55),
        'rust': bare('rust', (0.100, 0.068, 0.048), (0.215, 0.155, 0.112), rust=0.55, rough=0.60, metal=0.55, grime=0.36, pits=0.55),
        'tin': bare('tin', (0.165, 0.160, 0.152), (0.365, 0.355, 0.335), rust=0.18, rough=0.40, metal=0.72, grime=0.28),
        'brass': bare('brass', (0.210, 0.128, 0.042), (0.520, 0.345, 0.125), rust=0.06, rough=0.30, grime=0.34),
        'wood': plain('wood', (0.062, 0.038, 0.022), (0.185, 0.125, 0.074), 0.70, 1.8, 0.35, grime=0.28, grain=(0.35, 3.6, 3.6), relief=0.65),
        'handle': plain('handle', (0.048, 0.022, 0.011), (0.140, 0.066, 0.032), 0.36, 2.0, 0.55, grime=0.24, grain=(3.4, 3.4, 0.4)),
        'rubber': plain('rubber', (0.015, 0.015, 0.016), (0.036, 0.035, 0.034), 0.62, 5.5, 0.40, grime=0.24),
        'mat': plain('mat', (0.028, 0.034, 0.026), (0.052, 0.058, 0.046), 0.78, 0.70, 0.28, grime=0.22, relief=0.28),
        'concrete': plain('concrete', (0.082, 0.080, 0.074), (0.195, 0.188, 0.172), 0.86, 2.8, 0.26, grime=0.28, relief=0.58),
        'brick': brick(),
        'coal': plain('coal', (0.009, 0.009, 0.010), (0.026, 0.025, 0.024), 0.52, 9.0, 0.5, grime=0.25, relief=0.8),
        'wax': plain('wax', (0.365, 0.018, 0.022), (0.680, 0.058, 0.042), 0.36, 1.0, 0.55, grime=0.24, relief=0.10, spots=(0.290, 0.014, 0.018)),
        'ash': plain('ash', (0.110, 0.106, 0.100), (0.320, 0.310, 0.290), 0.94, 8.0, 0.1, grime=0.25, relief=0.75),
        'cigar': plain('cigar', (0.042, 0.020, 0.010), (0.118, 0.062, 0.030), 0.82, 4.2, 0.22, grime=0.24, grain=(0.6, 3.0, 3.0)),
        'coffee': plain('coffee', (0.007, 0.0035, 0.002), (0.014, 0.007, 0.0035), 0.08, 2.0, 0.65, grime=0.0, relief=0.0),
        'string': plain('string', (0.135, 0.098, 0.056), (0.300, 0.230, 0.142), 0.92, 9.5, 0.12, grime=0.25),
        'tape': plain('tape', (0.034, 0.032, 0.028), (0.082, 0.076, 0.066), 0.70, 2.2, 0.32, grime=0.26, relief=0.45),
        'dymo': plain('dymo', (0.155, 0.016, 0.012), (0.255, 0.026, 0.018), 0.32, 2.2, 0.52, grime=0.22, relief=0.08),
        'marking': plain('marking', (0.210, 0.138, 0.022), (0.460, 0.320, 0.064), 0.72, 2.4, 0.28, grime=0.30, relief=0.35, spots=(0.120, 0.082, 0.028)),
        'ink': plain('ink', (0.125, 0.010, 0.008), (0.260, 0.020, 0.015), 0.34, 2.8, 0.50, grime=0.26, relief=0.25),
        'ivory': plain('ivory', (0.500, 0.435, 0.305), (0.680, 0.620, 0.475), 0.36, 2.2, 0.52, grime=0.24, relief=0.08),
        'bakelite': plain('bakelite', (0.018, 0.015, 0.014), (0.044, 0.038, 0.034), 0.30, 2.2, 0.55, grime=0.24, relief=0.08),
        'letters': plain('letters', (0.500, 0.465, 0.390), (0.690, 0.655, 0.560), 0.54, 4.2, 0.34, grime=0.18, relief=0.08),
        'paper': paper('paper', (0.520, 0.455, 0.325), (0.345, 0.280, 0.175)),
        'typed': paper('typed', (0.550, 0.490, 0.360), (0.380, 0.315, 0.205), 6.0),
        'till': paper('till', (0.580, 0.525, 0.395), (0.430, 0.365, 0.245), 3.4, hanging=True),
        'folder': paper('folder', (0.310, 0.220, 0.115), (0.195, 0.130, 0.062)),
        'blueprint': paper('blueprint', (0.050, 0.082, 0.130), (0.028, 0.046, 0.074)),
        'notes': paper('notes', (0.195, 0.232, 0.152), (0.125, 0.152, 0.092)),
        'engraving': plain('engraving', (0.030, 0.050, 0.026), (0.062, 0.090, 0.048), 0.82, 6.0, 0.22, grime=0.18, relief=0.08),
        # Lit or animated by the game, never baked
        'live': glow('live', (0.62, 0.55, 0.38), 0.25),
        'live_red': glow('live_red', (1.0, 0.10, 0.04), 1.6),
        'live_warm': glow('live_warm', (1.0, 0.52, 0.16), 2.2),
        'live_dark': glow('live_dark', (0.02, 0.02, 0.02), 1.0),
    }


# ------------------------------------------------------------------------------------------------- geometry
def curve(points, count=24, closed=False):
    """Catmull-Rom through game-space points."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    out = []
    for i in range(count + (0 if closed else 1)):
        t = i / count * (n if closed else n - 1)
        k = min(int(t), n - 1 if closed else n - 2)
        f = t - k
        a, b, c, d = ((pts[(k + j) % n] if closed else pts[max(0, min(n - 1, k + j))]) for j in (-1, 0, 1, 2))
        out.append(tuple(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)))
    return out


class Kit(room.Builder):
    """The room's builder with named parts, nested frames, profiles, grids and lettering."""

    def __init__(self, materials):
        super().__init__(materials)
        self.parts = {}

    def node(self, name, origin=(0.0, 0.0, 0.0), live=False):
        self.parts[name] = dict(tag=len(self.parts), origin=origin, live=live, shift=(0.0, 0.0, 0.0))
        self.tag = self.parts[name]['tag']

    @contextmanager
    def frame(self, x=0.0, y=0.0, z=0.0, turn=0.0, tilt=0.0, lean=0.0, scale=1.0, matrix=None):
        before = set(self.bm.verts)
        yield self
        m = matrix or (Matrix.Translation(P(x, y, z)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(lean, 4, 'Y')
                       @ Matrix.Rotation(tilt, 4, 'X') @ Matrix.Scale(scale, 4))
        for v in self.bm.verts:
            if v not in before:
                v.co = m @ v.co

    @contextmanager
    def scaled_texel(self, factor):
        keep = self.texel
        self.texel = keep * factor
        yield self
        self.texel = keep

    def bevelled(self, verts, bevel):
        if bevel:
            edges = list({e for v in verts for e in v.link_edges})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=1, affect='EDGES', profile=0.5)

    def extrude(self, profile, x0, x1, mat, bevel=0.0):
        """(z, y) outline, counter-clockwise seen from +x, drawn out along x."""
        before = set(self.bm.faces)
        a = [self.bm.verts.new(P(x0, y, z)) for z, y in profile]
        b = [self.bm.verts.new(P(x1, y, z)) for z, y in profile]
        n = len(profile)
        faces = [self.bm.faces.new(a), self.bm.faces.new(b)]
        faces += [self.bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])) for i in range(n)]
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        self.bevelled(a + b, bevel)
        self._finish(self._new_faces(before), mat)

    def slab(self, outline, y0, y1, mat, bevel=0.0):
        """(x, z) outline drawn up from y0 to y1."""
        before = set(self.bm.faces)
        a = [self.bm.verts.new(P(x, y0, z)) for x, z in outline]
        b = [self.bm.verts.new(P(x, y1, z)) for x, z in outline]
        n = len(outline)
        faces = [self.bm.faces.new(a), self.bm.faces.new(b)]
        faces += [self.bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])) for i in range(n)]
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        self.bevelled(a + b, bevel)
        self._finish(self._new_faces(before), mat)

    def wrap(self, rows, seg, fn, mat, top=False, bottom=False):
        """Closed tube: fn(t, angle) gives a point, t running from bottom to top."""
        before = set(self.bm.faces)
        rings = [[self.bm.verts.new(P(*fn(r / (rows - 1), 2 * math.pi * k / seg))) for k in range(seg)] for r in range(rows)]
        for r0, r1 in zip(rings, rings[1:]):
            for k in range(seg):
                self.bm.faces.new((r0[k], r1[k], r1[(k + 1) % seg], r0[(k + 1) % seg]))
        if top:
            self.bm.faces.new(rings[-1][::-1])
        if bottom:
            self.bm.faces.new(rings[0])
        self._finish(self._new_faces(before), mat, True)

    def sheet(self, nu, nv, fn, mat, smooth=True):
        """Open grid: fn(u, v) with both in 0..1. Seen from the side where u runs right and v runs up."""
        before = set(self.bm.faces)
        g = [[self.bm.verts.new(P(*fn(i / nu, j / nv))) for i in range(nu + 1)] for j in range(nv + 1)]
        for j in range(nv):
            for i in range(nu):
                self.bm.faces.new((g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]))
        self._finish(self._new_faces(before), mat, smooth)

    def wire(self, points, r, mat, seg=6, count=None, closed=False):
        self.sweep(curve(points, count or 6 * len(points), closed), r, mat, seg, closed)

    def bolt(self, x, y, z, r=0.022, axis='y', mat='steel', h=None, washer=True):
        """Hex head, its shaft along `axis` ('-x' and so on face the other way)."""
        d = {'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}[axis[-1]]
        s = -1 if axis[0] == '-' else 1
        h = h or r * 0.7

        def on(k):
            return (x + s * d[0] * k, y + s * d[1] * k, z + s * d[2] * k)
        if washer:
            self.cyl(on(0), on(h * 0.25), r * 1.45, mat, 10)
        self.cyl(on(h * 0.2), on(h), r, mat, 6, r * 0.92)

    def screw(self, x, y, z, r=0.018, axis='z', mat='steel'):
        d = {'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}[axis]
        self.cyl((x, y, z), tuple(p + q * r * 0.42 for p, q in zip((x, y, z), d)), r, mat, 8, r * 0.78)

    def torus(self, x, y, z, radius, r, mat, count=24, seg=6, axis='y'):
        pts = []
        for i in range(count):
            a = 2 * math.pi * i / count
            u, v = radius * math.cos(a), radius * math.sin(a)
            pts.append({'y': (x + u, y, z + v), 'z': (x + u, y + v, z), 'x': (x, y + u, z + v)}[axis])
        self.sweep(pts, r, mat, seg, True)

    def text(self, body, size, x, y, z, mat, depth=0.004, tilt=0.0, turn=0.0, align='CENTER', lean=0.0):
        """Raised lettering facing +z before `tilt` and `turn`."""
        cu = bpy.data.curves.new('text', 'FONT')
        cu.body, cu.size, cu.extrude, cu.align_x, cu.align_y, cu.resolution_u = body, size, depth, align, 'CENTER', 2
        o = bpy.data.objects.new('text', cu)
        bpy.context.scene.collection.objects.link(o)
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        before = set(self.bm.faces)
        old = set(self.bm.verts)
        self.bm.from_mesh(me)
        m = Matrix.Translation(P(x, y, z)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(lean, 4, 'Y') @ Matrix.Rotation(tilt + math.pi / 2, 4, 'X')
        for v in self.bm.verts:
            if v not in old:
                v.co = m @ v.co
        new = self._new_faces(before)
        # Nobody sees the backs of letters
        bm_back = [f for f in new if all(v not in old for v in f.verts)]
        inv = m.to_3x3().inverted()
        self.bm.normal_update()
        gone = [f for f in bm_back if (inv @ f.normal).z < -0.9]
        bmesh.ops.delete(self.bm, geom=gone, context='FACES')
        self._finish(self._new_faces(before), mat)
        bpy.data.objects.remove(o)

    def screen(self, corners, mat='live'):
        """A quad carrying a whole texture, corners from bottom left round to top left."""
        before = set(self.bm.faces)
        layer = self.bm.loops.layers.uv.get('whole') or self.bm.loops.layers.uv.new('whole')
        f = self.bm.faces.new([self.bm.verts.new(P(*c)) for c in corners])
        for loop, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            loop[layer].uv = uv
        self._finish(self._new_faces(before), mat)


# -------------------------------------------------------------------------------------------------- scenes
def new_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    CHANNELS.clear()
    scene.render.engine = 'CYCLES'
    room.use_gpu(scene)
    scene.cycles.max_bounces = 5
    world = bpy.data.worlds.new('dark')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.010, 0.008, 0.007, 1)
    return scene


def assemble(props, only=None):
    """Builds each prop well away from the others, so that they do not shade one another."""
    materials = make_materials()
    kit = Kit(materials)
    spots = {}
    for i, (name, make) in enumerate(props.items()):
        if only and name not in only:
            continue
        shift = ((i % 4) * 14.0, 0.0, (i // 4) * 16.0)
        known = set(kit.parts)
        kit.texel = 1.0
        with kit.frame(*shift):
            make(kit)
        for part in set(kit.parts) - known:
            kit.parts[part]['shift'] = shift
        spots[name] = shift
    mesh = bpy.data.meshes.new('props')
    bmesh.ops.triangulate(kit.bm, faces=[f for f in kit.bm.faces if len(f.verts) > 4])
    kit.bm.to_mesh(mesh)
    kit.bm.free()
    for m in materials.values():
        mesh.materials.append(m)
    obj = bpy.data.objects.new('props', mesh)
    bpy.context.scene.collection.objects.link(obj)
    print('TRIS total', sum(len(p.vertices) - 2 for p in mesh.polygons), flush=True)
    return obj, kit.parts, spots


def preview(scene, obj, spots, views, out):
    """One picture per prop, lit like the table: a warm lamp overhead, red from the left, cold from the right."""
    table = bpy.data.meshes.new('table')
    table.from_pydata([(-60, -90, 0), (90, -90, 0), (90, 40, 0), (-60, 40, 0)], [], [(0, 1, 2, 3)])
    n = room.Nodes('table')
    table.materials.append(n.surface((0.030, 0.031, 0.022), 0.85))
    scene.collection.objects.link(bpy.data.objects.new('table', table))
    lamps = {}
    for name, kind, energy, color, size in (('key', 'SPOT', 1500.0, (1.0, 0.86, 0.66), 0.5), ('left', 'AREA', 60.0, (1.0, 0.22, 0.16), 2.0),
                                            ('right', 'AREA', 60.0, (0.70, 0.86, 1.0), 2.0), ('front', 'AREA', 34.0, (1.0, 0.85, 0.70), 3.0)):
        lamp = bpy.data.lights.new(name, kind)
        lamp.energy, lamp.color = energy, color
        if kind == 'SPOT':
            lamp.spot_size, lamp.spot_blend, lamp.shadow_soft_size = math.radians(70), 0.6, 0.18
        else:
            lamp.size = size
        lamps[name] = bpy.data.objects.new(name, lamp)
        scene.collection.objects.link(lamps[name])
    cam = bpy.data.cameras.new('cam')
    cam_obj = bpy.data.objects.new('cam', cam)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    scene.render.resolution_x, scene.render.resolution_y = int(arg('--width', 760)), int(arg('--height', 620))
    scene.cycles.samples = int(arg('--samples', 24))
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = float(arg('--exposure', 0.0))
    scene.render.image_settings.file_format = 'JPEG'
    for name, shift in spots.items():
        for tag, (eye, at, fov) in views[name].items():
            def on(p):
                return P(*(a + b for a, b in zip(p, shift)))

            def look(o, a, b):
                o.location = on(a)
                o.rotation_euler = (on(b) - on(a)).to_track_quat('-Z', 'Y').to_euler()
            look(cam_obj, eye, at)
            cam.angle = math.radians(fov)
            look(lamps['key'], (at[0] + 2.4, at[1] + 5.4, at[2] + 2.0), at)
            look(lamps['left'], (at[0] - 4.0, at[1] + 2.4, at[2] + 1.0), at)
            look(lamps['right'], (at[0] + 4.4, at[1] + 1.6, at[2] - 1.0), at)
            look(lamps['front'], (at[0] + 0.5, at[1] + 1.6, at[2] + 5.0), at)
            scene.render.filepath = f'{out}_{name}_{tag}.jpg'
            bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------------------------------------------- bake
def split_live(obj, parts):
    """Takes the parts the game lights itself out of the atlas."""
    live = {p['tag'] for p in parts.values() if p['live']}
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    layer = bm.faces.layers.int['part']
    rest = bm.copy()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[layer] in live], context='FACES')
    side = rest.faces.layers.int['part']
    bmesh.ops.delete(rest, geom=[f for f in rest.faces if f[side] not in live], context='FACES')
    bm.to_mesh(obj.data)
    bm.free()
    mesh = bpy.data.meshes.new('live')
    rest.to_mesh(mesh)
    rest.free()
    for m in obj.data.materials:
        mesh.materials.append(m)
    o = bpy.data.objects.new('live', mesh)
    bpy.context.scene.collection.objects.link(o)
    return o


def unwrap(obj, parts, sights):
    """One atlas; every island is scaled by how squarely the game's cameras see it. `sights` maps a part's prefix to
    the directions it is seen from."""
    from bpy_extras import mesh_utils

    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mesh = obj.data
    for layer in list(mesh.uv_layers):
        mesh.uv_layers.remove(layer)
    mesh.uv_layers.new(name='bake')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = mesh.uv_layers['bake'].data
    weight, part = mesh.attributes['weight'].data, mesh.attributes['part'].data
    by_tag = {}
    for name, p in parts.items():
        dirs = next((v for k, v in sights.items() if name.startswith(k)), sights[''])
        by_tag[p['tag']] = [P(*d).normalized() for d in dirs]
    count = 0
    for island in mesh_utils.mesh_linked_uv_islands(mesh):
        scale = 0.0
        for i in island:
            p = mesh.polygons[i]
            seen = max(d.dot(p.normal) for d in by_tag[part[i].value])
            scale = max(scale, weight[i].value * (0.10 if seen <= 0.02 else 0.35 + 0.65 * seen))
        loops = [l for i in island for l in mesh.polygons[i].loop_indices]
        c = sum((uv[l].uv for l in loops), Vector((0, 0))) / len(loops)
        for l in loops:
            uv[l].uv = c + (uv[l].uv - c) * scale
        count += 1
    print('ISLANDS', count, flush=True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=0.0011, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')


def save_webp(scene, name, px, path, quality):
    h, w = px.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(np.dstack([px, np.ones((h, w))]).astype(np.float32).ravel())
    s = scene.render.image_settings
    s.file_format, s.color_mode, s.quality = 'WEBP', 'RGB', quality
    scene.view_settings.view_transform = 'Raw'
    img.save_render(path, scene=scene)


def bake(scene, obj, live, parts, name, out_dir, size=2048):
    os.makedirs(out_dir, exist_ok=True)
    samples = int(arg('--samples', 24))
    used = {obj.data.materials[p.material_index].name for p in obj.data.polygons}
    ends = {}
    for m in obj.data.materials:
        if m.name not in used:
            continue
        t = m.node_tree
        color, rough, metal = CHANNELS[m.name]
        node = t.nodes.new('ShaderNodeTexImage')
        node.name = 'BAKE'
        t.nodes.active = node
        base = t.nodes.new('ShaderNodeEmission')
        if isinstance(color, tuple):
            base.inputs[0].default_value = (*color, 1)
        else:
            t.links.new(color, base.inputs[0])
        ao = t.nodes.new('ShaderNodeAmbientOcclusion')
        ao.samples = 8
        ao.inputs['Distance'].default_value = 0.30
        pack = t.nodes.new('ShaderNodeCombineColor')
        t.links.new(ao.outputs['AO'], pack.inputs[0])
        for i, v in ((1, rough), (2, metal)):
            if hasattr(v, 'is_output'):
                t.links.new(v, pack.inputs[i])
            else:
                pack.inputs[i].default_value = v
        orm = t.nodes.new('ShaderNodeEmission')
        t.links.new(pack.outputs[0], orm.inputs[0])
        out = next(x for x in t.nodes if x.type == 'OUTPUT_MATERIAL')
        ends[m.name] = dict(tree=t, out=out, lit=out.inputs[0].links[0].from_socket, base=base.outputs[0], orm=orm.outputs[0])

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 5
    scene.render.bake.margin_type = 'EXTEND'
    scene.render.bake.use_clear = True

    def shoot(kind, link, res, count):
        img = bpy.data.images.new(f'{kind}_{link}', res, res, float_buffer=True, alpha=False)
        img.colorspace_settings.name = 'Non-Color'
        for e in ends.values():
            e['tree'].links.new(e[link], e['out'].inputs[0])
            e['tree'].nodes['BAKE'].image = img
        scene.cycles.samples = count
        bpy.ops.object.bake(type=kind)
        px = np.empty(res * res * 4, np.float32)
        img.pixels.foreach_get(px)
        return px.reshape(res, res, 4)[..., :3]

    base = np.clip(shoot('EMIT', 'base', size, samples), 0, 1)
    srgb = np.where(base <= 0.0031308, base * 12.92, 1.055 * np.power(np.maximum(base, 1e-7), 1 / 2.4) - 0.055)
    save_webp(scene, 'base', srgb, os.path.join(out_dir, f'{name}_base.webp'), 88)
    print('BAKED base', flush=True)
    orm = np.clip(shoot('EMIT', 'orm', size, samples), 0, 1)
    orm = orm.reshape(size // 2, 2, size // 2, 2, 3).mean((1, 3))
    save_webp(scene, 'orm', orm, os.path.join(out_dir, f'{name}_orm.webp'), 86)
    print('BAKED orm', flush=True)
    normal = shoot('NORMAL', 'lit', size, max(8, samples // 2)) * 2 - 1
    normal = normal / np.maximum(np.linalg.norm(normal, axis=-1, keepdims=True), 1e-6)
    save_webp(scene, 'normal', normal * 0.5 + 0.5, os.path.join(out_dir, f'{name}_normal.webp'), 90)
    print('BAKED normal', flush=True)
    write_model(scene, obj, live, parts, os.path.join(out_dir, f'{name}.glb'))


def write_model(scene, obj, live, parts, path):
    """One node per part, each around its own origin, all sharing the atlas."""
    done = []
    flat = bpy.data.materials.new('atlas')
    for name, p in parts.items():
        source = live if p['live'] else obj
        bm = bmesh.new()
        bm.from_mesh(source.data)
        layer = bm.faces.layers.int['part']
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[layer] != p['tag']], context='FACES')
        shift = Vector(p['shift']) + Vector(p['origin'])
        bmesh.ops.translate(bm, vec=-P(*shift), verts=bm.verts)
        for f in bm.faces:
            f.material_index = 0
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(flat)
        for attr in ('part', 'weight'):
            mesh.attributes.remove(mesh.attributes[attr])
        # Lettering brings a UV layer of its own
        for uv in [u for u in mesh.uv_layers if u.name != ('whole' if p['live'] else 'bake')]:
            mesh.uv_layers.remove(uv)
        o = bpy.data.objects.new(name, mesh)
        o.location = P(*p['origin'])
        scene.collection.objects.link(o)
        done.append(o)
        print('PART', name.ljust(24), sum(len(q.vertices) - 2 for q in mesh.polygons), flush=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in done:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_normals=True, export_materials='NONE', export_yup=True)
