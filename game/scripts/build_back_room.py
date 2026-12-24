"""
Back room behind the card table: models it, path-traces its light and bakes the result into textures.

    blender -b --factory-startup -P scripts/build_back_room.py -- --preview /tmp/room      (three light passes, EXR)
    blender -b --factory-startup -P scripts/build_back_room.py -- --bake public/assets/models [--samples 768]

Everything is original and procedural; no outside textures or models are used.

Coordinates below are the game's (x right, y up, z towards the camera). One metre is about 5.5 units: the scale
follows the seated dealer, so doors, lockers and shelves are sized from real ones.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


M = 5.5
HALF_W, BACK, FRONT, FLOOR, CEIL = 9.3, -12.0, 12.0, -4.3, 8.6
SEEN_FRONT = 6.0
ATLAS = 2048
OVERVIEW = (0.0, 3.58, 10.05)
# Every camera the game can use, to drop faces none of them can see
CAMERAS = [
    OVERVIEW, (0, 3.35, 8), (-0.1, 1.66, 1.6), (-0.1, 1.68, 4.24), (-2.3, 3.4, 2.8), (-2.52, 3.1, 4.55),
    (-2.48, 2.78, 6.28), (-0.88, 3.75, 4.45), (0.48, 4.02, 6.2), (1.02, 7.65, 7.75), (0.64, 5.45, 0.21),
]
rng = random.Random(1946)


def P(x, y, z):
    """Game coordinates to Blender's z-up ones."""
    return Vector((x, -z, y))


# ------------------------------------------------------------------------------------------------ materials
class Nodes:
    """Thin wrapper so a procedural material reads like an expression."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.t.nodes.clear()
        self.geo = self.t.nodes.new('ShaderNodeNewGeometry')
        self.pos = self.geo.outputs['Position']

    def link(self, value, socket):
        if hasattr(value, 'is_output') and value.is_output:
            self.t.links.new(value, socket)
        else:
            if isinstance(value, tuple) and len(value) == 3 and len(socket.default_value) == 4:
                value = (*value, 1.0)
            socket.default_value = value

    def math(self, op, a, b=0.0, clamp=False):
        n = self.t.nodes.new('ShaderNodeMath')
        n.operation = op
        n.use_clamp = clamp
        self.link(a, n.inputs[0])
        self.link(b, n.inputs[1])
        return n.outputs[0]

    def mul(self, a, b):
        return self.math('MULTIPLY', a, b)

    def add(self, a, b):
        return self.math('ADD', a, b)

    def top(self, a, b):
        return self.math('MAXIMUM', a, b)

    def scaled(self, sx, sy, sz):
        n = self.t.nodes.new('ShaderNodeVectorMath')
        n.operation = 'MULTIPLY'
        self.link(self.pos, n.inputs[0])
        n.inputs[1].default_value = (sx, sy, sz)
        return n.outputs[0]

    def axis(self, name):
        n = self.t.nodes.new('ShaderNodeSeparateXYZ')
        self.link(self.pos, n.inputs[0])
        return n.outputs[{'x': 0, 'y': 1, 'z': 2}[name]]

    def noise(self, scale, detail=6.0, rough=0.55, vec=None, distort=0.0):
        n = self.t.nodes.new('ShaderNodeTexNoise')
        self.link(vec if vec is not None else self.pos, n.inputs['Vector'])
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        n.inputs['Distortion'].default_value = distort
        return n.outputs[0]

    def cells(self, scale, feature='F1', vec=None):
        n = self.t.nodes.new('ShaderNodeTexVoronoi')
        n.feature = feature
        self.link(vec if vec is not None else self.pos, n.inputs['Vector'])
        n.inputs['Scale'].default_value = scale
        return n.outputs['Distance']

    def warped(self, scale, amount):
        """Position pushed around by noise, so cracks and edges wander."""
        n = self.t.nodes.new('ShaderNodeTexNoise')
        self.link(self.pos, n.inputs['Vector'])
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = 5
        v = self.t.nodes.new('ShaderNodeVectorMath')
        v.operation = 'MULTIPLY_ADD'
        self.link(n.outputs[1], v.inputs[0])
        v.inputs[1].default_value = (amount, amount, amount)
        self.link(self.pos, v.inputs[2])
        return v.outputs[0]

    def step(self, value, lo, hi, a=0.0, b=1.0):
        n = self.t.nodes.new('ShaderNodeMapRange')
        n.interpolation_type = 'SMOOTHSTEP'
        self.link(value, n.inputs[0])
        for i, v in enumerate((lo, hi, a, b), start=1):
            n.inputs[i].default_value = v
        return n.outputs[0]

    def mix(self, fac, a, b):
        n = self.t.nodes.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        self.link(fac, n.inputs[0])
        self.link(a, n.inputs[6])
        self.link(b, n.inputs[7])
        return n.outputs[2]

    def lerp(self, fac, a, b):
        n = self.t.nodes.new('ShaderNodeMix')
        n.data_type = 'FLOAT'
        self.link(fac, n.inputs[0])
        self.link(a, n.inputs[2])
        self.link(b, n.inputs[3])
        return n.outputs[0]

    def crevice(self, dist):
        """0 in the open, 1 deep in a corner."""
        n = self.t.nodes.new('ShaderNodeAmbientOcclusion')
        n.samples = 8
        n.inputs['Distance'].default_value = dist
        return self.math('SUBTRACT', 1.0, n.outputs['AO'])

    def rounded(self, radius):
        n = self.t.nodes.new('ShaderNodeBevel')
        n.samples = 6
        n.inputs['Radius'].default_value = radius
        return n.outputs[0]

    def edges(self, radius):
        """1 along hard edges, where paint wears off first."""
        n = self.t.nodes.new('ShaderNodeVectorMath')
        n.operation = 'DOT_PRODUCT'
        self.link(self.rounded(radius), n.inputs[0])
        self.link(self.geo.outputs['Normal'], n.inputs[1])
        return self.step(n.outputs['Value'], 0.995, 0.90, 0.0, 1.0)

    def bump(self, height, strength, dist, normal=None):
        n = self.t.nodes.new('ShaderNodeBump')
        n.inputs['Strength'].default_value = strength
        n.inputs['Distance'].default_value = dist
        self.link(height, n.inputs['Height'])
        if normal is not None:
            self.link(normal, n.inputs['Normal'])
        return n.outputs[0]

    def surface(self, color, rough, metal=0.0, normal=None, spec=0.4):
        b = self.t.nodes.new('ShaderNodeBsdfPrincipled')
        self.link(color, b.inputs['Base Color'])
        self.link(rough, b.inputs['Roughness'])
        self.link(metal, b.inputs['Metallic'])
        b.inputs['Specular IOR Level'].default_value = spec
        if normal is not None:
            self.link(normal, b.inputs['Normal'])
        o = self.t.nodes.new('ShaderNodeOutputMaterial')
        self.t.links.new(b.outputs[0], o.inputs[0])
        return self.mat

    def glow(self, color, strength):
        e = self.t.nodes.new('ShaderNodeEmission')
        e.name = 'GLOW'
        self.link(color, e.inputs[0])
        self.link(strength, e.inputs[1])
        o = self.t.nodes.new('ShaderNodeOutputMaterial')
        self.t.links.new(e.outputs[0], o.inputs[0])
        return self.mat


RUST_DARK, RUST_MID, RUST_HOT = (0.030, 0.014, 0.008), (0.085, 0.034, 0.014), (0.185, 0.072, 0.022)
SOOT = (0.010, 0.009, 0.007)


def brick_material(name='brick', along='y'):
    """Painted-over brick on the side walls: damp, sooty, mortar crumbling out."""
    n = Nodes(name)
    v = n.t.nodes.new('ShaderNodeCombineXYZ')
    n.link(n.axis(along), v.inputs[0])
    n.link(n.axis('z'), v.inputs[1])
    wob = n.t.nodes.new('ShaderNodeVectorMath')
    wob.operation = 'MULTIPLY_ADD'
    warp = n.t.nodes.new('ShaderNodeTexNoise')
    n.link(n.pos, warp.inputs['Vector'])
    warp.inputs['Scale'].default_value = 2.2
    n.link(warp.outputs[1], wob.inputs[0])
    wob.inputs[1].default_value = (0.10, 0.10, 0)
    n.link(v.outputs[0], wob.inputs[2])
    t = n.t.nodes.new('ShaderNodeTexBrick')
    n.link(wob.outputs[0], t.inputs['Vector'])
    for key, value in {'Scale': 1.0, 'Mortar Size': 0.045, 'Mortar Smooth': 0.25, 'Bias': -0.1, 'Brick Width': 1.22, 'Row Height': 0.44}.items():
        t.inputs[key].default_value = value
    t.inputs['Color1'].default_value = (0.0, 0.0, 0.0, 1)
    t.inputs['Color2'].default_value = (1.0, 1.0, 1.0, 1)
    t.inputs['Mortar'].default_value = (0.4, 0.4, 0.4, 1)
    gap = t.outputs['Fac']
    mid, fine = n.noise(1.7, 8, 0.65), n.noise(15, 6, 0.7)
    col = n.mix(t.outputs['Color'], (0.090, 0.046, 0.043), (0.245, 0.120, 0.104))
    col = n.mix(n.step(fine, 0.40, 0.75, 0.0, 0.6), col, (0.040, 0.028, 0.025))
    # Old whitewash, mostly gone; salts creeping up from the floor
    wash = n.mul(n.step(n.add(n.noise(0.55, 8, 0.7), n.mul(n.math('SUBTRACT', fine, 0.5), 0.25)), 0.52, 0.56), 0.75)
    col = n.mix(wash, col, (0.260, 0.215, 0.200))
    col = n.mix(gap, col, (0.042, 0.036, 0.032))
    runs = n.mul(n.step(n.noise(1.0, 7, 0.62, n.scaled(2.4, 2.4, 0.13)), 0.50, 0.68), 0.8)
    col = n.mix(runs, col, (0.018, 0.012, 0.010))
    dirt = n.math('MINIMUM', n.add(n.mul(n.crevice(1.4), 1.0), n.mul(n.step(mid, 0.45, 0.72), 0.5)), 0.93)
    col = n.mix(dirt, col, SOOT)
    height = n.add(n.mul(gap, -1.0), n.add(n.mul(mid, 0.4), n.mul(fine, 0.35)))
    return n.surface(col, n.lerp(runs, 0.90, 0.45), 0.0, n.bump(height, 1.0, 0.075))


def metal_material(name, paint=None, wear=0.5, gloss=0.42, rust=0.5, grime=0.6, radius=0.035):
    """Old steel; with `paint`, chipped along its edges down to rust."""
    n = Nodes(name)
    mid = n.noise(2.3, 8, 0.65)
    fine = n.noise(21.0, 6, 0.68)
    broad = n.noise(0.7, 5, 0.6)
    steel = n.mix(n.step(mid, 0.3, 0.72), (0.060, 0.058, 0.053), (0.150, 0.145, 0.132))
    rusty = n.mix(n.step(fine, 0.34, 0.68), RUST_DARK, RUST_MID)
    rusty = n.mix(n.mul(n.step(mid, 0.56, 0.72), 0.7), rusty, RUST_HOT)
    drip = n.step(n.noise(1.2, 6, 0.62, n.scaled(5.0, 5.0, 0.22)), 0.56, 0.72)
    rust_at = n.step(n.add(mid, n.mul(fine, 0.22)), 0.80 - 0.34 * rust, 0.88 - 0.34 * rust)
    rust_at = n.top(rust_at, n.mul(drip, 0.75 * rust))
    metallic = n.lerp(rust_at, 0.85, 0.05)
    bare = n.mix(rust_at, steel, rusty)
    bare_rough = n.lerp(rust_at, 0.44, 0.93)
    normal = n.rounded(radius)
    if paint:
        chip = n.mul(n.edges(radius * 1.8), n.step(n.noise(5.0, 6, 0.7), 0.62 - 0.30 * wear, 0.70 - 0.30 * wear))
        chip = n.top(chip, n.step(n.add(n.mul(mid, 0.8), n.mul(fine, 0.3)), 0.86 - 0.26 * wear, 0.872 - 0.26 * wear))
        # Keys, crates and boots: long shallow scratches, most of them low down or at hand height
        cut = n.math('MAXIMUM', n.noise(1.0, 2, 0.5, n.scaled(1.3, 1.3, 34.0)), n.noise(1.0, 2, 0.5, n.scaled(30.0, 30.0, 1.9)))
        cut = n.mul(n.step(cut, 0.715, 0.74), n.step(n.noise(0.8, 4), 0.50, 0.60))
        chip = n.top(chip, n.mul(cut, 0.8 * wear))
        shade = n.mix(n.step(broad, 0.3, 0.72), tuple(c * 0.55 for c in paint), paint)
        color = n.mix(chip, shade, bare)
        color = n.mix(n.mul(drip, 0.55 * rust), color, RUST_MID)
        metallic = n.mul(metallic, chip)
        rough = n.lerp(chip, n.add(gloss, n.mul(n.math('SUBTRACT', mid, 0.5), 0.45)), bare_rough)
        height = n.add(n.mul(chip, -0.8), n.mul(fine, 0.10))
        height = n.add(height, n.mul(n.noise(1.05, 2, 0.4), 5.0 * wear))
    else:
        color, rough = bare, bare_rough
        height = n.add(n.mul(rust_at, 0.5), n.mul(fine, 0.35))
    dirt = n.add(n.mul(n.crevice(0.7), 1.1 * grime), n.mul(n.step(broad, 0.45, 0.75), 0.45 * grime))
    dirt = n.math('MINIMUM', dirt, 0.94)
    color = n.mix(dirt, color, SOOT)
    rough = n.lerp(n.mul(dirt, 0.7), rough, 0.88)
    metallic = n.mul(metallic, n.math('SUBTRACT', 1.0, dirt))
    return n.surface(color, rough, metallic, n.bump(height, 0.7, 0.022, normal), 0.45)


def plain_material(name, dark, light, rough=0.8, scale=3.0, spec=0.35, metal=0.0, grime=0.7, grain=None):
    n = Nodes(name)
    vec = n.scaled(*grain) if grain else None
    tex = n.noise(scale, 8, 0.62, vec)
    fine = n.noise(scale * 9, 5, 0.65, vec)
    color = n.mix(n.step(n.add(n.mul(tex, 0.75), n.mul(fine, 0.25)), 0.3, 0.7), dark, light)
    dirt = n.math('MINIMUM', n.mul(n.crevice(0.8), 1.2 * grime), 0.92)
    dirt = n.top(dirt, n.mul(n.step(n.noise(0.9, 5), 0.5, 0.75), 0.6 * grime))
    color = n.mix(dirt, color, SOOT)
    r = n.add(rough, n.mul(n.math('SUBTRACT', fine, 0.5), 0.3))
    return n.surface(color, r, metal, n.bump(n.add(tex, n.mul(fine, 0.4)), 0.5, 0.02, n.rounded(0.03)), spec)


def paper_material():
    n = Nodes('paper')
    stain = n.noise(1.6, 7, 0.65)
    color = n.mix(n.step(stain, 0.35, 0.68), (0.205, 0.172, 0.108), (0.078, 0.052, 0.026))
    # Unreadable rows of old print
    rows = n.step(n.math('FRACT', n.mul(n.axis('z'), 7.5)), 0.55, 0.60)
    ink = n.mul(rows, n.step(n.noise(1.0, 3, 0.7, n.scaled(9.0, 9.0, 7.5)), 0.44, 0.50))
    color = n.mix(n.mul(ink, 0.65), color, (0.022, 0.018, 0.014))
    color = n.mix(n.mul(n.crevice(0.3), 0.8), color, SOOT)
    return n.surface(color, 0.9, 0.0, n.bump(n.noise(2.6, 6, 0.6), 0.8, 0.05), 0.2)


def glow_material(name, color):
    return Nodes(name).glow(color, 1.0)


def make_materials():
    steel_green = (0.046, 0.072, 0.054)
    return {
        'brick': brick_material(),
        'brick_back': brick_material('brick_back', 'x'),
        'dark': plain_material('dark', (0.004, 0.003, 0.003), (0.010, 0.008, 0.008), 0.95, 1.2, 0.1),
        'floor': plain_material('floor', (0.030, 0.028, 0.024), (0.085, 0.080, 0.068), 0.55, 0.9),
        'steel': metal_material('steel', None, rust=0.62),
        'pipe': metal_material('pipe', (0.105, 0.092, 0.062), wear=0.7, rust=0.8, radius=0.02),
        'pipe_dark': metal_material('pipe_dark', None, rust=0.9, radius=0.02),
        'conduit': metal_material('conduit', None, rust=0.25, grime=0.7, radius=0.015),
        'door': metal_material('door', (0.098, 0.110, 0.088), wear=0.80, rust=0.85, grime=0.6),
        'frame': metal_material('frame', (0.042, 0.040, 0.034), wear=0.8, rust=0.8),
        'locker': metal_material('locker', steel_green, wear=0.85, rust=0.75, gloss=0.33),
        'cabinet': metal_material('cabinet', (0.120, 0.126, 0.108), wear=0.68, rust=0.65, gloss=0.38),
        'red_paint': metal_material('red_paint', (0.160, 0.022, 0.012), wear=0.75, rust=0.6),
        'can': metal_material('can', (0.100, 0.085, 0.052), wear=0.8, rust=0.6),
        'can_blue': metal_material('can_blue', (0.028, 0.046, 0.066), wear=0.7, rust=0.6),
        'board': plain_material('board', (0.066, 0.040, 0.021), (0.155, 0.102, 0.057), 0.86, 1.4, 0.25),
        'wood': plain_material('wood', (0.032, 0.018, 0.009), (0.095, 0.056, 0.028), 0.72, 1.6, 0.3, grain=(0.35, 3.0, 3.0)),
        'rubber': plain_material('rubber', (0.008, 0.008, 0.008), (0.020, 0.019, 0.018), 0.62, 5.0, 0.4, grime=0.3),
        'cloth': plain_material('cloth', (0.030, 0.029, 0.022), (0.082, 0.077, 0.058), 0.96, 4.5, 0.1),
        'bottle': plain_material('bottle', (0.005, 0.012, 0.007), (0.012, 0.028, 0.015), 0.16, 2.0, 0.8, grime=0.35),
        'amber': plain_material('amber', (0.020, 0.008, 0.002), (0.050, 0.020, 0.005), 0.16, 2.0, 0.8, grime=0.35),
        'screen': plain_material('screen', (0.006, 0.008, 0.007), (0.012, 0.016, 0.013), 0.13, 2.0, 0.9, grime=0.4),
        'paper': paper_material(),
        'case': plain_material('case', (0.034, 0.030, 0.029), (0.095, 0.084, 0.079), 0.55, 2.4, 0.4),
        'cone': plain_material('cone', (0.010, 0.009, 0.009), (0.036, 0.031, 0.028), 0.85, 6.0, 0.2),
        'brass': metal_material('brass', None, rust=0.35, grime=0.6, radius=0.012),
        'pilot': glow_material('pilot', (1.0, 0.090, 0.020)),
        'dial': glow_material('dial', (0.45, 1.0, 0.36)),
        'tube': glow_material('tube', (1.0, 0.66, 0.66)),
    }


# ------------------------------------------------------------------------------------------------- geometry
class Builder:
    """Adds primitives to one bmesh. `part` 1 marks the turning reel, `keep` 0 marks light blockers left out of the GLB."""

    def __init__(self, materials):
        self.bm = bmesh.new()
        self.names = list(materials)
        self.part = self.bm.faces.layers.int.new('part')
        self.weight = self.bm.faces.layers.float.new('weight')
        self.tag = 0
        self.texel = 1.0

    def _finish(self, geom_faces, mat, smooth=False):
        idx = self.names.index(mat)
        for f in geom_faces:
            f.material_index = idx
            f.smooth = smooth
            f[self.part] = self.tag
            f[self.weight] = self.texel

    def _new_faces(self, before):
        return [f for f in self.bm.faces if f not in before]

    def box(self, w, h, d, x, y, z, mat, bevel=0.0, turn=0.0, tilt=0.0, lean=0.0):
        before = set(self.bm.faces)
        m = Matrix.Translation(P(x, y, z)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(lean, 4, 'Y') \
            @ Matrix.Rotation(tilt, 4, 'X') @ Matrix.Diagonal((w, d, h, 1))
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        if bevel:
            edges = list({e for v in res['verts'] for e in v.link_edges})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=1, affect='EDGES', profile=0.5)
        self._finish(self._new_faces(before), mat)

    def quad(self, corners, mat):
        before = set(self.bm.faces)
        self.bm.faces.new([self.bm.verts.new(P(*c)) for c in corners])
        self._finish(self._new_faces(before), mat)

    def cyl(self, a, b, r, mat, seg=12, r2=None, caps=True):
        before = set(self.bm.faces)
        va, vb = P(*a), P(*b)
        d = vb - va
        m = Matrix.Translation((va + vb) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        bmesh.ops.create_cone(self.bm, cap_ends=caps, segments=seg, radius1=r, radius2=r if r2 is None else r2,
                              depth=d.length, matrix=m)
        faces = self._new_faces(before)
        self._finish(faces, mat, True)
        for f in faces:
            if len(f.verts) > 4:
                f.smooth = False

    def sweep(self, points, r, mat, seg=6, closed=False):
        """Round tube through game-space points."""
        before = set(self.bm.faces)
        pts = [P(*p) for p in points]
        count = len(pts)
        rings, up = [], None
        for i, p in enumerate(pts):
            nxt = pts[(i + 1) % count] if closed or i < count - 1 else p
            prv = pts[i - 1] if closed or i > 0 else p
            d = (nxt - prv).normalized()
            if up is None:
                up = d.orthogonal().normalized()
            side = d.cross(up).normalized()
            up = side.cross(d).normalized()
            rings.append([self.bm.verts.new(p + (math.cos(a) * up + math.sin(a) * side) * r)
                          for a in (2 * math.pi * k / seg for k in range(seg))])
        for i in range(count if closed else count - 1):
            r0, r1 = rings[i], rings[(i + 1) % count]
            for k in range(seg):
                self.bm.faces.new((r0[k], r0[(k + 1) % seg], r1[(k + 1) % seg], r1[k]))
        self._finish(self._new_faces(before), mat, True)

    def ring(self, x, y, z, radius, r, mat, count=32, seg=6):
        """Torus facing the camera."""
        self.sweep([(x + radius * math.cos(a), y + radius * math.sin(a), z)
                    for a in (2 * math.pi * i / count for i in range(count))], r, mat, seg, True)

    def lathe(self, profile, x, y, z, mat, seg=12):
        """(radius, height) profile spun around the vertical."""
        before = set(self.bm.faces)
        rings = [[self.bm.verts.new(P(x + r * math.cos(a), y + h, z + r * math.sin(a)))
                  for a in (2 * math.pi * k / seg for k in range(seg))] for r, h in profile]
        for r0, r1 in zip(rings, rings[1:]):
            for k in range(seg):
                self.bm.faces.new((r0[k], r1[k], r1[(k + 1) % seg], r0[(k + 1) % seg]))
        self._finish(self._new_faces(before), mat, True)

    def rivets(self, points, r=0.045, mat='steel'):
        for x, y, z in points:
            self.cyl((x, y, z), (x, y, z + r * 0.7), r, mat, 6, r * 0.55)


def build_shell(b):
    """Brick on both sides; straight ahead the room simply ends in the dark."""
    b.texel = 0.62
    for s in (-1, 1):
        x = s * HALF_W
        for lo, hi, texel in ((-1.2, 6.9, 0.62), (FLOOR, -1.2, 0.2), (6.9, CEIL, 0.3)):
            b.texel = texel
            near, far = (-7.4, SEEN_FRONT) if s > 0 else (SEEN_FRONT, -7.4)
            b.quad([(x, lo, near), (x, lo, far), (x, hi, far), (x, hi, near)], 'brick')
        a, c = sorted((s * 6.9, x))
        b.texel = 0.62
        b.quad([(a, FLOOR, -7.4), (c, FLOOR, -7.4), (c, CEIL, -7.4), (a, CEIL, -7.4)], 'brick_back')
    b.texel = 0.10
    b.quad([(-HALF_W, FLOOR, SEEN_FRONT), (HALF_W, FLOOR, SEEN_FRONT), (HALF_W, FLOOR, BACK), (-HALF_W, FLOOR, BACK)], 'dark')
    b.quad([(-HALF_W, FLOOR, BACK), (HALF_W, FLOOR, BACK), (HALF_W, CEIL, BACK), (-HALF_W, CEIL, BACK)], 'dark')
    b.quad([(-HALF_W, CEIL, BACK), (HALF_W, CEIL, BACK), (HALF_W, CEIL, SEEN_FRONT), (-HALF_W, CEIL, SEEN_FRONT)][::-1], 'dark')


def build_frame(b):
    """Posts, a lintel and joists: the mouth of the stage he sits in."""
    b.texel = 0.7
    for s in (-1, 1):
        b.box(0.62, CEIL - FLOOR, 0.62, s * 7.25, (CEIL + FLOOR) / 2, -7.1, 'wood', 0.05)
        b.box(0.26, CEIL - FLOOR, 0.30, s * 6.55, (CEIL + FLOOR) / 2, -7.35, 'frame', 0.02)
        for y in (0.6, 3.4, 5.6):
            b.box(0.72, 0.16, 0.70, s * 7.25, y, -7.1, 'steel', 0.02)
        b.box(0.24, 2.6, 0.24, s * 6.35, 5.75, -7.0, 'wood', 0.03, lean=s * 0.75)
    for y, z, h, mat in ((6.75, -7.1, 0.55, 'wood'), (7.45, -6.9, 0.22, 'frame')):
        b.box(HALF_W * 2, h, 0.5, 0, y, z, mat, 0.04)
    for i in range(6):
        b.box(0.34, 0.62, 13.5, -7.6 + i * 3.04, CEIL - 0.35, -0.6, 'wood', 0.03)
    # Scaffold pole the lamps hang from
    b.cyl((-HALF_W, 6.12, -6.35), (HALF_W, 6.12, -6.35), 0.13, 'pipe_dark', 12, caps=False)


def stage_lamp(b, x, y, z, yaw, pitch):
    """Theatre lantern with barn doors. Dead for years."""
    b.texel = 1.0
    others = set(b.bm.verts)
    b.cyl((0, 0, -0.95), (0, 0, 0.30), 0.44, 'case', 20)
    b.cyl((0, 0, 0.28), (0, 0, 0.42), 0.54, 'frame', 20)
    b.cyl((0, 0, 0.36), (0, 0, 0.44), 0.42, 'screen', 20)
    for k in range(4):
        b.ring(0, 0, -0.10 - k * 0.20, 0.455, 0.028, 'frame', 20, 5)
    for i in range(4):
        a = i * math.pi / 2
        c, n = math.cos(a), math.sin(a)
        wide, long = (0.44, 0.78) if i % 2 else (0.52, 0.66)

        def at(u, v, t=0.0):
            r = 0.50 + 0.62 * v * long + t
            return (c * r - n * u * wide * (1 + 0.55 * v), n * r + c * u * wide * (1 + 0.55 * v), 0.44 + v * long * 0.70)

        for flip in (False, True):
            q = [at(-1, 0), at(1, 0), at(1, 1), at(-1, 1)]
            b.quad(q[::-1] if flip else q, 'case')
        b.sweep([at(-1, 1), at(1, 1)], 0.022, 'frame', 5)
        b.sweep([at(-1, 0), at(-1, 1)], 0.018, 'frame', 5)
        b.sweep([at(1, 0), at(1, 1)], 0.018, 'frame', 5)
    b.sweep([(-0.62, 0, -0.3), (-0.64, 0.42, -0.3), (-0.40, 0.82, -0.3), (0, 0.92, -0.3), (0.40, 0.82, -0.3), (0.64, 0.42, -0.3), (0.62, 0, -0.3)], 0.05, 'steel', 6)
    for sx in (-1, 1):
        b.cyl((sx * 0.44, 0, -0.3), (sx * 0.74, 0, -0.3), 0.09, 'brass', 10)
    m = Matrix.Translation(P(x, y, z)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(-pitch, 4, 'X') @ Matrix.Scale(1.28, 4)
    for v in b.bm.verts:
        if v not in others:
            v.co = m @ v.co
    b.cyl((x, y + 1.05, z - 0.20), (x, 6.2, -6.35), 0.06, 'steel', 8)


def build_lamps(b):
    stage_lamp(b, -3.75, 4.30, -5.9, 0.50, -0.34)
    stage_lamp(b, 4.10, 4.42, -6.0, -0.46, -0.30)


def swag(b, a, c, sag, r=0.045, mat='rubber', wave=0.0):
    b.sweep([(a[0] + (c[0] - a[0]) * u + wave * math.sin(u * 9), a[1] + (c[1] - a[1]) * u - math.sin(math.pi * u) ** 0.9 * sag,
              a[2] + (c[2] - a[2]) * u) for u in (i / 18 for i in range(19))], r, mat, 6)


def build_cables(b):
    b.texel = 0.6
    left, right, top = (-3.6, 5.5, -6.2), (4.0, 5.6, -6.3), 6.5
    swag(b, left, right, 0.95, 0.055)
    swag(b, (-3.4, 5.9, -6.4), (4.2, 6.0, -6.5), 0.42, 0.04)
    swag(b, (-3.8, 5.6, -6.1), (3.7, 5.2, -6.2), 1.35, 0.035)
    for i, (x, y, z) in enumerate(((-9.2, 6.6, -4.6), (-9.2, 5.6, -2.0), (-9.2, 6.9, 0.6), (-7.3, 6.2, -6.8))):
        swag(b, (x, y, z), (left[0] + 0.05 * i, left[1] + 0.1, left[2]), 0.7 + 0.35 * (i % 3), 0.05 - 0.005 * i)
    for i, (x, y, z) in enumerate(((9.2, 6.7, -4.2), (9.2, 5.9, -1.2), (9.2, 6.9, 1.4), (7.3, 6.4, -6.8))):
        swag(b, (x, y, z), (right[0] - 0.05 * i, right[1] + 0.1, right[2]), 0.6 + 0.4 * (i % 3), 0.05 - 0.005 * i)
    # Down the posts and into the stacks
    for x, z, y1 in ((-7.0, -6.6, 2.9), (-6.75, -6.7, 1.2), (6.95, -6.6, 2.2), (6.7, -6.75, 0.8)):
        b.sweep([(x, top, z), (x + 0.10, 4.8, z + 0.1), (x - 0.06, (y1 + 4.8) / 2, z + 0.12), (x + 0.05, y1, z + 0.15), (x + 0.02, y1 - 2.4, z + 0.2)], 0.05, 'rubber', 6)
    for i, (x, reach) in enumerate(((-7.75, 0.35), (-7.30, 0.85))):
        b.sweep([(x, 3.35, -3.95), (x + reach * 0.5, 3.0, -3.55), (x + reach, 1.9 - i * 0.5, -3.35), (x + reach * 0.7, 0.6, -3.3), (x + reach * 1.1, -1.4, -3.2)], 0.05, 'rubber', 6)


def speaker(b, x, y, z, w, h, d, turn, horns=1):
    b.box(w, h, d, x, y + h / 2, z, 'case', 0.05, turn)
    c, s = math.cos(turn), math.sin(turn)

    def at(u, v, out):
        return (x + u * c + (d / 2 + out) * s, y + v, z - u * s + (d / 2 + out) * c)

    b.box(w - 0.18, h - 0.18, 0.03, *at(0, h / 2, 0.01), 'cone', 0.0, turn)
    r = w * 0.36
    for radius, out, mat, thick in ((r, 0.06, 'steel', 0.045), (r * 0.86, 0.05, 'rubber', 0.06), (r * 0.50, -0.02, 'cone', 0.05)):
        b.sweep([at(radius * math.cos(a), h * 0.34 + radius * math.sin(a), out) for a in (2 * math.pi * i / 24 for i in range(24))], thick, mat, 6, True)
    b.cyl(at(0, h * 0.34, 0.01), at(0, h * 0.34, 0.05), r * 0.84, 'cone', 24, r * 0.78)
    b.cyl(at(0, h * 0.34, 0.03), at(0, h * 0.34, 0.13), r * 0.26, 'case', 16, r * 0.14)
    for i in range(horns):
        u = (i - (horns - 1) / 2) * w * 0.42
        b.cyl(at(u, h * 0.78, 0.02), at(u, h * 0.78, 0.07), w * 0.17, 'steel', 18)
        b.cyl(at(u, h * 0.78, 0.05), at(u, h * 0.78, 0.09), w * 0.12, 'cone', 16, w * 0.05)
    for su in (-1, 1):
        for v in (0.14, h - 0.14):
            b.cyl(at(su * (w / 2 - 0.14), v, 0.0), at(su * (w / 2 - 0.14), v, 0.05), 0.045, 'steel', 6)
    return at


def deck(b, x, y, z, w, h, d, turn, meters=2, knobs=6, body='cabinet'):
    """Rack unit: meters, knobs, a row of switches, a lit dial."""
    b.box(w, h, d, x, y + h / 2, z, body, 0.03, turn)
    c, s = math.cos(turn), math.sin(turn)

    def at(u, v, out):
        return (x + u * c + (d / 2 + out) * s, y + v, z - u * s + (d / 2 + out) * c)

    for i in range(meters):
        u = -w * 0.34 + i * 0.52
        b.box(0.44, 0.30, 0.04, *at(u, h * 0.70, 0.02), 'case', 0.0, turn)
        b.box(0.36, 0.22, 0.02, *at(u, h * 0.70, 0.045), 'dial', 0.0, turn)
        b.box(0.012, 0.17, 0.02, *at(u + 0.05, h * 0.68, 0.06), 'case', 0.0, turn, 0, 0.5)
    for i in range(knobs):
        u = -w * 0.40 + i * w * 0.80 / max(1, knobs - 1)
        b.cyl(at(u, h * 0.26, 0.0), at(u, h * 0.26, 0.12), 0.085, 'case' if body != 'case' else 'steel', 12, 0.07)
        b.cyl(at(u, h * 0.26, 0.10), at(u, h * 0.26, 0.13), 0.05, 'brass', 8)
    for i in range(5):
        b.box(0.05, 0.12, 0.05, *at(w * 0.16 + i * 0.13, h * 0.70, 0.03), 'steel', 0.0, turn)
    b.cyl(at(w * 0.43, h * 0.70, 0.0), at(w * 0.43, h * 0.70, 0.05), 0.045, 'pilot', 8)
    return at


def build_left(b):
    b.texel = 0.95
    # A bench along the wall carries the stacks
    b.box(2.5, 0.16, 7.6, -8.15, -0.35, -3.0, 'wood', 0.03)
    for z in (-6.4, 0.5):
        b.box(0.25, 4.0, 0.25, -7.1, -2.4, z, 'wood', 0.02)
    speaker(b, -7.85, -0.27, -4.55, 1.75, 2.75, 1.4, 0.42)
    deck(b, -7.95, 2.48, -4.6, 1.95, 0.82, 1.25, 0.34)
    speaker(b, -8.25, -0.27, -1.95, 1.55, 2.25, 1.3, 0.62)
    deck(b, -8.25, 1.98, -1.95, 1.75, 0.70, 1.2, 0.56, 1, 5, 'case')
    # Tape recorder on top; its reel still turns
    x, y, z = -7.95, 3.30, -4.95
    b.box(1.75, 1.25, 0.45, x, y + 0.63, z, 'cabinet', 0.04)
    f = z + 0.23
    for i in range(5):
        b.box(0.16, 0.10, 0.10, x - 0.40 + i * 0.20, y + 0.16, f + 0.04, 'case')
    b.box(0.34, 0.22, 0.03, x + 0.62, y + 0.22, f + 0.02, 'dial')

    def reel(cx, cy):
        b.cyl((cx, cy, f + 0.05), (cx, cy, f + 0.10), 0.24, 'cone', 20)
        b.ring(cx, cy, f + 0.12, 0.37, 0.020, 'steel', 24, 5)
        b.cyl((cx, cy, f + 0.02), (cx, cy, f + 0.16), 0.07, 'steel', 10)
        for i in range(3):
            b.box(0.72, 0.07, 0.02, cx, cy, f + 0.125, 'steel', lean=i * math.pi / 3)

    reel(x - 0.43, y + 0.80)
    b.tag = 1
    reel(x + 0.43, y + 0.80)
    b.tag = 0
    b.sweep([(x - 0.24, y + 0.72, f + 0.08), (x - 0.12, y + 0.36, f + 0.08), (x + 0.12, y + 0.36, f + 0.08), (x + 0.24, y + 0.72, f + 0.08)], 0.014, 'rubber', 4)
    # Paper: tied bundles of worthless notes, ledgers, a roll of tape
    for i in range(7):
        b.box(1.25, 0.15, 0.78, -8.15 + rng.uniform(-0.09, 0.09), -0.18 + i * 0.16, 0.10 + rng.uniform(-0.06, 0.06), 'paper', 0.02, 0.35 + rng.uniform(-0.15, 0.15))
    for i in range(4):
        b.box(1.05, 0.17, 0.72, -8.35 + rng.uniform(-0.08, 0.08), -0.18 + i * 0.18, 1.55, ('wood', 'case', 'red_paint', 'wood')[i], 0.02, 0.5 + rng.uniform(-0.2, 0.2))
    b.ring(-8.2, 2.92, -1.55, 0.20, 0.10, 'paper', 18, 8)
    # Pin-up board of old forms
    for y0, z0, w, h, r in ((4.6, -2.6, 0.9, 1.2, 0.05), (4.3, -1.3, 0.7, 0.95, -0.08), (3.7, 0.4, 1.0, 1.3, 0.03), (5.0, 1.8, 0.8, 1.0, -0.05)):
        b.box(0.012, h, w, -HALF_W + 0.03, y0, z0, 'paper', tilt=r)
    return x + 0.43, y + 0.80, f + 0.12


def build_right(b):
    b.texel = 0.95
    b.box(2.5, 0.16, 7.6, 8.15, -0.35, -3.0, 'wood', 0.03)
    for z in (-6.4, 0.5):
        b.box(0.25, 4.0, 0.25, 7.1, -2.4, z, 'wood', 0.02)
    # Receiver stack
    deck(b, 7.75, -0.27, -4.75, 2.05, 1.05, 1.35, -0.36, 3, 7)
    deck(b, 7.80, 0.80, -4.80, 1.90, 0.72, 1.25, -0.30, 1, 5, 'case')
    b.box(1.75, 1.15, 1.2, 7.9, 2.10, -4.9, 'board', 0.03, -0.18)
    for i in range(5):
        b.box(1.3, 0.13, 0.8, 7.9 + rng.uniform(-0.1, 0.1), 2.76 + i * 0.14, -4.9, 'paper', 0.02, rng.uniform(-0.3, 0.1))
    # Ticker machine: glass gone, tape spilling over the bench
    x, y, z = 8.05, -0.27, -1.85
    b.lathe([(0.001, 0), (0.78, 0), (0.80, 0.10), (0.70, 0.18), (0.62, 0.20), (0.62, 0.62), (0.70, 0.68), (0.70, 0.76), (0.001, 0.76)], x, y, z, 'wood', 20)
    b.box(0.75, 0.62, 0.55, x, y + 1.10, z, 'brass', 0.04, -0.5)
    for i in range(3):
        b.cyl((x - 0.10 + i * 0.02, y + 1.15, z + 0.26 + i * 0.08), (x - 0.16 + i * 0.02, y + 1.15, z + 0.31 + i * 0.08), 0.24 - i * 0.05, 'steel', 18)
    b.cyl((x + 0.42, y + 0.80, z - 0.1), (x + 0.42, y + 1.75, z - 0.1), 0.045, 'brass', 8)
    b.cyl((x - 0.42, y + 0.80, z - 0.1), (x - 0.42, y + 1.75, z - 0.1), 0.045, 'brass', 8)
    b.box(1.05, 0.07, 0.20, x, y + 1.76, z - 0.1, 'brass', 0.02)
    for k in range(3):
        pts = [(x - 0.35 - 0.12 * i + 0.16 * math.sin(i * 1.3 + k), y + 0.95 - 0.115 * i + 0.22 * abs(math.sin(i * 0.9 + k * 2)) * (1 - i / 14), z + 0.42 + 0.10 * i + 0.17 * math.cos(i * 1.1 + k * 1.7)) for i in range(9)]
        for a, c in zip(pts, pts[1:]):
            q = [(a[0], a[1] - 0.05, a[2]), (c[0], c[1] - 0.05, c[2]), (c[0], c[1] + 0.05, c[2]), (a[0], a[1] + 0.05, a[2])]
            b.quad(q, 'paper')
            b.quad(q[::-1], 'paper')
    speaker(b, 8.35, -0.27, 0.35, 1.5, 2.1, 1.3, -0.70, 2)
    b.box(1.1, 0.75, 0.9, 8.35, 2.22, 0.35, 'red_paint', 0.04, -0.6)
    # Fuse board on the brick, conduit up to the joists
    b.box(0.32, 1.9, 1.45, HALF_W - 0.16, 4.35, -2.9, 'cabinet', 0.03)
    b.box(0.05, 1.6, 1.15, HALF_W - 0.34, 4.35, -2.9, 'cabinet', 0.02)
    b.box(0.10, 0.42, 0.10, HALF_W - 0.40, 4.35, -2.55, 'red_paint', 0.02)
    b.cyl((HALF_W - 0.40, 4.95, -3.2), (HALF_W - 0.36, 4.95, -3.2), 0.06, 'pilot', 8)
    for dz in (-0.4, 0.0, 0.35):
        b.cyl((HALF_W - 0.14, 5.3, -2.9 + dz), (HALF_W - 0.14, CEIL, -2.9 + dz), 0.075, 'conduit', 8, caps=False)
    for y0, z0, w, h, r in ((3.9, 0.9, 0.9, 1.2, 0.06), (4.7, 2.0, 0.75, 0.95, -0.07)):
        b.box(0.012, h, w, HALF_W - 0.03, y0, z0, 'paper', tilt=r)


def build_blockers(b):
    """Seen by light only: the table and what hangs behind the camera."""
    b.tag = 2
    b.box(14.6, 0.35, 8.1, -0.1, -0.18, 0.2, 'dark')
    b.box(9.0, 0.02, 5.2, 0.4, 0.02, 0.6, 'cloth')
    b.quad([(-HALF_W, FLOOR, FRONT), (HALF_W, FLOOR, FRONT), (HALF_W, CEIL, FRONT), (-HALF_W, CEIL, FRONT)], 'dark')
    for s in (-1, 1):
        b.quad([(s * HALF_W, FLOOR, SEEN_FRONT), (s * HALF_W, FLOOR, FRONT), (s * HALF_W, CEIL, FRONT), (s * HALF_W, CEIL, SEEN_FRONT)], 'brick')
    # Failing fluorescent, high on the right
    b.box(0.12, 0.12, 4.4, HALF_W - 0.55, 7.6, -1.6, 'tube')
    b.tag = 0


# --------------------------------------------------------------------------------------------------- scene
def use_gpu(scene):
    cpu = arg('--cpu')
    if cpu:
        scene.cycles.device = 'CPU'
        scene.render.threads_mode, scene.render.threads = 'FIXED', int(cpu)
        return
    if sys.platform == 'darwin':
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == 'METAL'
        scene.cycles.device = 'GPU'
        print('DEVICES', [d.name for d in prefs.devices if d.use], flush=True)


def build_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    materials = make_materials()
    b = Builder(materials)
    build_shell(b)
    build_frame(b)
    build_lamps(b)
    build_cables(b)
    pivot = build_left(b)
    build_right(b)
    build_blockers(b)
    mesh = bpy.data.meshes.new('back_room')
    b.bm.to_mesh(mesh)
    b.bm.free()
    for m in materials.values():
        mesh.materials.append(m)
    obj = bpy.data.objects.new('back_room', mesh)
    scene.collection.objects.link(obj)

    lamp = bpy.data.lights.new('pendant', 'SPOT')
    lamp.spot_size = math.radians(138)
    lamp.spot_blend = 0.55
    lamp.shadow_soft_size = 0.22
    lamp.color = (1.0, 0.70, 0.38)
    lamp_obj = bpy.data.objects.new('pendant', lamp)
    lamp_obj.location = P(-0.1, 7.7, -1.6)
    scene.collection.objects.link(lamp_obj)

    # Red gels somewhere above the player, one on each wall
    for side in (-1, 1):
        gel = bpy.data.lights.new(f'gel{side}', 'AREA')
        gel.shape = 'RECTANGLE'
        gel.size, gel.size_y = 1.0, 2.4
        gel.color = (1.0, 0.25, 0.24)
        gel_obj = bpy.data.objects.new(gel.name, gel)
        gel_obj.location = P(side * 4.6, 7.6, 4.2)
        gel_obj.rotation_euler = (P(side * 9.0, 2.2, -4.2) - P(side * 4.6, 7.6, 4.2)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(gel_obj)

    cam = bpy.data.cameras.new('overview')
    cam.sensor_fit = 'VERTICAL'
    cam.angle = math.radians(46)
    cam_obj = bpy.data.objects.new('overview', cam)
    cam_obj.location = P(*OVERVIEW)
    cam_obj.rotation_euler = (P(-0.51, 1.2, -2.15) - P(*OVERVIEW)).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    world = bpy.data.worlds.new('dark')
    scene.world = world
    world.use_nodes = True

    scene.render.engine = 'CYCLES'
    use_gpu(scene)
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 5
    scene.cycles.glossy_bounces = 3
    scene.cycles.sample_clamp_indirect = 4.0
    scene.view_settings.view_transform = 'Raw'
    return scene, obj, lamp, pivot


# Emission strength of each glowing material, per light pass
PASSES = {
    'main': {'pendant': 4200.0, 'pilot': 2.4, 'dial': 0.55},
    'red': {'gel': 1500.0},
    'tube': {'tube': 26.0},
}


GAIN = 3.0
# How strongly the game mixes each pass
TINTS = {'main': 0.78, 'red': 0.6, 'tube': 0.6}


def set_pass(name, lamp):
    on = PASSES[name]
    lamp.energy = on.get('pendant', 0.0)
    for side in (-1, 1):
        bpy.data.lights[f'gel{side}'].energy = on.get('gel', 0.0)
    for key in ('pilot', 'dial', 'tube'):
        bpy.data.materials[key].node_tree.nodes['GLOW'].inputs[1].default_value = on.get(key, 0.0)


def compose(out):
    """Adds the passes up with the same curve as the game's shader and saves a PNG."""
    import numpy as np

    total = None
    for name, tint in TINTS.items():
        img = bpy.data.images.load(f'{out}_{name}.exr')
        img.colorspace_settings.name = 'Non-Color'
        w, h = img.size
        px = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)[..., :3] * tint
        total = px if total is None else total + px
    c = 1.0 - np.exp(-total * total / (total + 0.018))
    c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-6), 1 / 2.4) - 0.055)
    print('LUMA mean %.1f p50 %.1f p90 %.1f p99 %.1f' % ((c.mean() * 255,) + tuple(np.percentile(c.mean(axis=2), q) * 255 for q in (50, 90, 99))))
    png = bpy.data.images.new('composite', w, h, alpha=False)
    png.colorspace_settings.name = 'Non-Color'
    png.pixels.foreach_set(np.dstack([c, np.ones((h, w), np.float32)]).astype(np.float32).ravel())
    png.filepath_raw = f'{out}.png'
    png.file_format = 'PNG'
    png.save()


def preview(scene, lamp, out):
    scene.render.resolution_x, scene.render.resolution_y = int(arg('--width', 1440)), int(arg('--height', 900))
    scene.cycles.samples = int(arg('--samples', 96))
    scene.cycles.use_denoising = True
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '16'
    for name in PASSES:
        set_pass(name, lamp)
        scene.render.filepath = f'{out}_{name}.exr'
        bpy.ops.render.render(write_still=True)
    compose(out)


# ---------------------------------------------------------------------------------------------------- bake
def unwrap(obj):
    """One atlas; every island is scaled by how closely the cameras look at it."""
    from bpy_extras import mesh_utils

    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mesh = obj.data
    eyes = [P(*c) for c in CAMERAS]
    part = mesh.attributes['part'].data
    unseen = [part[p.index].value == 2 or not any((e - p.center).dot(p.normal) > 1e-3 for e in eyes) for p in mesh.polygons]
    mesh.uv_layers.new(name='bake')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = mesh.uv_layers['bake'].data
    weight = mesh.attributes['weight'].data
    main_eye = P(*OVERVIEW)
    for island in mesh_utils.mesh_linked_uv_islands(mesh):
        scale = 0.0
        for i in island:
            if unseen[i]:
                continue
            p = mesh.polygons[i]
            facing = abs((main_eye - p.center).normalized().dot(p.normal))
            scale = max(scale, weight[i].value * (0.45 + 0.55 * facing))
        scale = max(scale, 0.004)
        loops = [l for i in island for l in mesh.polygons[i].loop_indices]
        c = sum((uv[l].uv for l in loops), Vector((0, 0))) / len(loops)
        for l in loops:
            uv[l].uv = c + (uv[l].uv - c) * scale
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=0.0016,
                            shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    return unseen


def denoise(path_in, path_out, size):
    """Intel's denoiser through the compositor; baking has no denoiser of its own."""
    scene = bpy.data.scenes.new('denoise')
    scene.render.resolution_x, scene.render.resolution_y = size if isinstance(size, tuple) else (size, size)
    scene.view_settings.view_transform = 'Raw'
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '16'
    tree = bpy.data.node_groups.new('denoise', 'CompositorNodeTree')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    scene.compositing_node_group = tree
    src = tree.nodes.new('CompositorNodeImage')
    src.image = bpy.data.images.load(path_in)
    dn = tree.nodes.new('CompositorNodeDenoise')
    out = tree.nodes.new('NodeGroupOutput')
    tree.links.new(src.outputs[0], dn.inputs[0])
    tree.links.new(dn.outputs[0], out.inputs[0])
    scene.render.filepath = path_out
    bpy.ops.render.render(write_still=True, scene=scene.name)


def encode(scene, path_in, path_out):
    """Stores 1 - exp(-GAIN * light) as sRGB, so the deep shadows keep their steps in 8 bits. BackRoom.tsx undoes it."""
    import numpy as np

    img = bpy.data.images.load(path_in)
    img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    c = 1.0 - np.exp(-GAIN * np.maximum(px.reshape(-1, 4)[:, :3], 0.0))
    c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-7), 1 / 2.4) - 0.055)
    out = bpy.data.images.new('encoded', w, h, alpha=False)
    out.colorspace_settings.name = 'Non-Color'
    out.pixels.foreach_set(np.column_stack([c, np.ones(len(c))]).astype(np.float32).ravel())
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.quality = 90
    out.save_render(path_out, scene=scene)


def bake(scene, obj, lamp, pivot, out_dir):
    work = arg('--work', out_dir)
    os.makedirs(work, exist_ok=True)
    os.makedirs(out_dir, exist_ok=True)
    unseen = unwrap(obj)
    obj.data.uv_layers['bake'].active_render = True
    samples = int(arg('--samples', 512))
    scene.cycles.use_denoising = False
    scene.render.bake.view_from = 'ACTIVE_CAMERA'
    scene.render.bake.margin = 6
    for name in PASSES:
        size = ATLAS if name == 'main' else ATLAS // 2
        img = bpy.data.images.new(f'bake_{name}', size, size, float_buffer=True, alpha=False)
        img.colorspace_settings.name = 'Non-Color'
        for m in obj.data.materials:
            node = m.node_tree.nodes.get('BAKE') or m.node_tree.nodes.new('ShaderNodeTexImage')
            node.name = 'BAKE'
            node.image = img
            m.node_tree.nodes.active = node
        set_pass(name, lamp)
        scene.cycles.samples = samples if name == 'main' else max(16, samples // 2)
        bpy.ops.object.bake(type='COMBINED')
        raw = os.path.join(work, f'raw_{name}.exr')
        img.filepath_raw = raw
        img.file_format = 'OPEN_EXR'
        img.save()
        denoise(raw, os.path.join(work, f'bake_{name}.exr'), size)
        encode(scene, os.path.join(work, f'bake_{name}.exr'), os.path.join(out_dir, f'back_room_{name}.webp'))
        print('BAKED', name, flush=True)

    # Ship only what a camera can see, split into the still room and the turning reel
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for i, f in enumerate(bm.faces) if unseen[i]], context='FACES')
    part = bm.faces.layers.int['part']
    plain = bpy.data.materials.new('back_room_baked')
    for name, tag in (('back_room_shell', 0), ('back_room_reel', 1)):
        sub = bm.copy()
        layer = sub.faces.layers.int['part']
        bmesh.ops.delete(sub, geom=[f for f in sub.faces if f[layer] != tag], context='FACES')
        for f in sub.faces:
            f.material_index = 0
        if tag == 1:
            bmesh.ops.translate(sub, vec=-P(*pivot), verts=sub.verts)
        mesh = bpy.data.meshes.new(name)
        sub.to_mesh(mesh)
        sub.free()
        mesh.materials.append(plain)
        for attr in ('part', 'weight'):
            mesh.attributes.remove(mesh.attributes[attr])
        o = bpy.data.objects.new(name, mesh)
        if tag == 1:
            o.location = P(*pivot)
        scene.collection.objects.link(o)
        print('TRIS', name, sum(len(p.vertices) - 2 for p in mesh.polygons), flush=True)
    bpy.context.window.scene = scene
    bpy.ops.object.select_all(action='DESELECT')
    for name in ('back_room_shell', 'back_room_reel'):
        bpy.data.objects[name].select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(out_dir, 'back_room.glb'), export_format='GLB', use_selection=True,
        export_normals=False, export_materials='NONE', export_yup=True,
    )


def main():
    scene, obj, lamp, pivot = build_scene()
    print('SCENE_TRIS', sum(len(p.vertices) - 2 for p in obj.data.polygons), flush=True)
    if '--preview' in ARGV:
        preview(scene, lamp, arg('--preview'))
    if '--bake' in ARGV:
        bake(scene, obj, lamp, pivot, arg('--bake'))


if __name__ == '__main__':
    main()
