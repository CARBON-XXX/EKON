"""
High-detail 3D Blender Cycles builder & renderer for EKON Interlude Historical Broadsheet
(Prototype: Argentina Stage 1 -> Stage 2, Clarín 21 March 1991 "DOLARIZAN LA ECONOMIA").

Run with macOS Blender 5.1+:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 \
    -P 游戏设计/game/scripts/build_interlude_newspaper.py -- \
    --tex <tex_dir> --out <out_dir> [--samples 192] [--hero-only]
"""
from __future__ import annotations

import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name: str, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


TEX_DIR = arg('--tex', '/tmp/interlude_ar_s1_s2')
OUT_DIR = arg('--out', '/tmp/interlude_ar_s1_s2_renders')
SAMPLES = int(arg('--samples', '192'))
BLEND_OUT = arg('--save-blend', '')
HERO_ONLY = '--hero-only' in ARGV

rad = math.radians


# =============================================================================
# Materials
# =============================================================================
class MatBuilder:
    def __init__(self, name: str):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.t.nodes.clear()
        self.out = self.t.nodes.new('ShaderNodeOutputMaterial')
        self.bsdf = self.t.nodes.new('ShaderNodeBsdfPrincipled')
        self.t.links.new(self.bsdf.outputs[0], self.out.inputs[0])

    def node(self, kind: str, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.t.links.new(a, b)

    def image(self, path: str, data: bool = False, scale=(1.0, 1.0)):
        im = bpy.data.images.load(path, check_existing=True)
        im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
        tex = self.node('ShaderNodeTexImage', image=im, interpolation='Cubic')
        uv = self.node('ShaderNodeUVMap', uv_map='UVMap')
        mp = self.node('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (*scale, 1.0)
        self.link(uv.outputs[0], mp.inputs[0])
        self.link(mp.outputs[0], tex.inputs[0])
        return tex.outputs[0]


def textured_surface(
    name: str,
    stem: str,
    rough: float = 0.92,
    spec: float = 0.16,
    bump_scale: float = 1.0,
    scale=(1.0, 1.0),
    through: float = 0.0,
    sheen: float = 0.0,
    gain: float = 1.0,
):
    m = MatBuilder(name)
    base_path = os.path.join(TEX_DIR, f'{stem}.png')
    col = m.image(base_path, data=False, scale=scale)
    if gain != 1.0:
        sc = m.node('ShaderNodeVectorMath', operation='SCALE')
        m.link(col, sc.inputs[0])
        sc.inputs['Scale'].default_value = gain
        col = sc.outputs[0]
    m.link(col, m.bsdf.inputs['Base Color'])
    m.bsdf.inputs['Roughness'].default_value = rough
    m.bsdf.inputs['Specular IOR Level'].default_value = spec
    if sheen > 0.0:
        m.bsdf.inputs['Sheen Weight'].default_value = sheen
        m.bsdf.inputs['Sheen Roughness'].default_value = 0.55

    # Check both <stem>_height.png and paper_height.png
    h_path = os.path.join(TEX_DIR, f'{stem}_height.png')
    if not os.path.exists(h_path) and stem == 'paper_albedo':
        h_path = os.path.join(TEX_DIR, 'paper_height.png')
    j_path = os.path.join(TEX_DIR, f'{stem}.json')
    if os.path.exists(h_path) and bump_scale > 0.0:
        span_cm = 0.06
        if os.path.exists(j_path):
            with open(j_path) as f:
                span_cm = json.load(f).get('span', 0.6) / 10.0
        b = m.node('ShaderNodeBump')
        b.inputs['Strength'].default_value = 1.0
        b.inputs['Distance'].default_value = span_cm * bump_scale
        m.link(m.image(h_path, data=True, scale=scale), b.inputs['Height'])
        m.link(b.outputs[0], m.bsdf.inputs['Normal'])

    if through > 0.0:
        mix = m.node('ShaderNodeMixShader')
        tr = m.node('ShaderNodeBsdfTranslucent')
        m.link(col, tr.inputs['Color'])
        mix.inputs[0].default_value = through
        m.link(m.bsdf.outputs[0], mix.inputs[1])
        m.link(tr.outputs[0], mix.inputs[2])
        m.link(mix.outputs[0], m.out.inputs[0])
    return m.mat


def aged_metal(
    name: str,
    bright: tuple[float, float, float],
    dark: tuple[float, float, float],
    rough_lo: float = 0.24,
    rough_hi: float = 0.52,
    metallic: float = 0.94,
    noise_scale: float = 14.0,
    bump_dist: float = 0.015,
):
    m = MatBuilder(name)
    tc = m.node('ShaderNodeTexCoord')
    n1 = m.node('ShaderNodeTexNoise')
    n1.inputs['Scale'].default_value = noise_scale
    n1.inputs['Detail'].default_value = 8.0
    n1.inputs['Roughness'].default_value = 0.62
    m.link(tc.outputs['Object'], n1.inputs['Vector'])

    n2 = m.node('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = noise_scale * 0.25
    n2.inputs['Detail'].default_value = 5.0
    m.link(tc.outputs['Object'], n2.inputs['Vector'])

    mix_f = m.node('ShaderNodeMath', operation='MULTIPLY')
    m.link(n1.outputs['Fac'], mix_f.inputs[0])
    m.link(n2.outputs['Fac'], mix_f.inputs[1])

    ramp = m.node('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.14
    ramp.color_ramp.elements[0].color = (*dark, 1.0)
    ramp.color_ramp.elements[1].position = 0.56
    ramp.color_ramp.elements[1].color = (*bright, 1.0)
    m.link(mix_f.outputs[0], ramp.inputs['Fac'])
    m.link(ramp.outputs['Color'], m.bsdf.inputs['Base Color'])

    rr = m.node('ShaderNodeMapRange')
    rr.inputs['From Min'].default_value = 0.12
    rr.inputs['From Max'].default_value = 0.58
    rr.inputs['To Min'].default_value = rough_hi
    rr.inputs['To Max'].default_value = rough_lo
    m.link(mix_f.outputs[0], rr.inputs['Value'])
    m.link(rr.outputs['Result'], m.bsdf.inputs['Roughness'])
    m.bsdf.inputs['Metallic'].default_value = metallic

    bump = m.node('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.35
    bump.inputs['Distance'].default_value = bump_dist
    m.link(n1.outputs['Fac'], bump.inputs['Height'])
    m.link(bump.outputs[0], m.bsdf.inputs['Normal'])
    return m.mat


def lacquered_wood(name: str, c_dark, c_light, rough=0.30, coat=0.35, scale=8.0):
    m = MatBuilder(name)
    tc = m.node('ShaderNodeTexCoord')
    mp = m.node('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale * 0.22, scale * 0.22, scale * 2.4)
    m.link(tc.outputs['Object'], mp.inputs['Vector'])
    n = m.node('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 6.0
    n.inputs['Detail'].default_value = 7.0
    n.inputs['Distortion'].default_value = 1.8
    m.link(mp.outputs[0], n.inputs['Vector'])
    ramp = m.node('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.28
    ramp.color_ramp.elements[0].color = (*c_dark, 1.0)
    ramp.color_ramp.elements[1].position = 0.72
    ramp.color_ramp.elements[1].color = (*c_light, 1.0)
    m.link(n.outputs['Fac'], ramp.inputs['Fac'])
    m.link(ramp.outputs['Color'], m.bsdf.inputs['Base Color'])
    m.bsdf.inputs['Roughness'].default_value = rough
    m.bsdf.inputs['Coat Weight'].default_value = coat
    m.bsdf.inputs['Coat Roughness'].default_value = 0.14
    bump = m.node('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.18
    bump.inputs['Distance'].default_value = 0.008
    m.link(n.outputs['Fac'], bump.inputs['Height'])
    m.link(bump.outputs[0], m.bsdf.inputs['Normal'])
    return m.mat


def simple_pbr(name: str, color, rough=0.5, metal=0.0, spec=0.5, coat=0.0, coat_rough=0.1, trans=0.0, ior=1.45):
    m = MatBuilder(name)
    m.bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    m.bsdf.inputs['Roughness'].default_value = rough
    m.bsdf.inputs['Metallic'].default_value = metal
    m.bsdf.inputs['Specular IOR Level'].default_value = spec
    m.bsdf.inputs['Coat Weight'].default_value = coat
    m.bsdf.inputs['Coat Roughness'].default_value = coat_rough
    if trans > 0.0:
        m.bsdf.inputs['Transmission Weight'].default_value = trans
        m.bsdf.inputs['IOR'].default_value = ior
    return m.mat


# =============================================================================
# Mesh helpers
# =============================================================================
def add_mesh(name: str, verts, faces, uvs=None, mat=None, smooth: bool = True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    if uvs is not None:
        layer = me.uv_layers.new(name='UVMap')
        uv_arr = np.asarray(uvs, np.float32)
        f_arr = np.asarray(faces, np.int32).ravel()
        layer.data.foreach_set('uv', uv_arr[f_arr].ravel())
    if smooth and len(me.polygons) > 0:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    o = bpy.data.objects.new(name, me)
    if mat is not None:
        me.materials.append(mat)
    bpy.context.scene.collection.objects.link(o)
    return o


def add_grid(name: str, pos: np.ndarray, mat, uv: np.ndarray | None = None, flip: bool = False):
    nv, nu = pos.shape[:2]
    if uv is None:
        u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(1, 0, nv))
        uv = np.stack([u, v], -1)
    i = (np.arange(nv - 1)[:, None] * nu + np.arange(nu - 1)[None]).ravel()
    f = np.stack([i, i + nu, i + nu + 1, i + 1], -1)
    if flip:
        f = f[:, ::-1]
    return add_mesh(name, pos.reshape(-1, 3), f, uv.reshape(-1, 2), mat, smooth=True)


def add_lathe(name: str, profile: list[tuple[float, float]], mat, seg: int = 72, smooth: bool = True):
    """Revolution mesh around local Z axis; profile = [(radius, z), ...]."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-5:
            v = bm.verts.new((0.0, 0.0, z))
            rings.append([v])
        else:
            ring = []
            for k in range(seg):
                a = 2.0 * math.pi * k / seg
                ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
            rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        elif len(a) == 1:
            for k in range(seg):
                bm.faces.new((a[0], b[k], b[(k + 1) % seg]))
        elif len(b) == 1:
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[0]))
        else:
            for k in range(seg):
                kn = (k + 1) % seg
                bm.faces.new((a[k], a[kn], b[kn], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(o)
    return o


def add_curve_tube(name: str, points, radius: float, mat, seg: int = 12, closed: bool = False):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    sp = cu.splines.new('NURBS')
    sp.points.add(len(points) - 1)
    for pt, co in zip(sp.points, points):
        pt.co = (*co, 1.0)
    sp.use_endpoint_u = not closed
    sp.use_cyclic_u = closed
    sp.order_u = min(4, len(points))
    sp.resolution_u = 18
    cu.bevel_depth = radius
    cu.bevel_resolution = max(2, seg // 4)
    cu.use_fill_caps = True
    o = bpy.data.objects.new(name, cu)
    cu.materials.append(mat)
    bpy.context.scene.collection.objects.link(o)
    return o


def soft_waves(u: np.ndarray, v: np.ndarray, seed: int, amp: float) -> np.ndarray:
    rng = np.random.default_rng(seed)
    h = np.zeros_like(u)
    for k in range(5):
        ang = rng.uniform(0, 2 * math.pi)
        freq = rng.uniform(2.0, 5.8)
        ph = rng.uniform(0, 2 * math.pi)
        h += np.sin((math.cos(ang) * u + math.sin(ang) * v) * freq + ph) / (k + 1.55)
    return amp * h


# =============================================================================
# 1. Green Baize Desk & Subtle Wood Trim
# =============================================================================
def build_desk():
    felt_mat = textured_surface('desk_felt', 'felt', rough=0.95, spec=0.14, bump_scale=1.1, scale=(10.5, 7.2), sheen=0.22)
    w, h = 150.0, 105.0
    nu, nv = 64, 48
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    x = (u - 0.5) * w
    y = (0.5 - v) * h
    z = soft_waves(u, v, 101, 0.015)
    add_grid('desk_felt_top', np.stack([x, y, z], -1), felt_mat)


# =============================================================================
# 2. High-Detail 10-Leaf Tabloid Broadsheet (28.5cm x 38.0cm)
#    - Left folded spine roll across all 10 leaves
#    - Subtle horizontal centre crease & light vertical fold memory
#    - Sawtooth rotary cutter edges at top & bottom
#    - Staggered inner leaves revealing dense Spanish newsprint edges on right/bottom
#    - Gentle dog-eared lower-right page curl casting soft shadow
# =============================================================================
def build_broadsheet(at=(0.0, 0.0), turn_deg=-1.35):
    W_CM, H_CM = 28.5, 38.0
    front_mat = textured_surface(
        'broadsheet_front', 'paper_albedo', rough=0.92, spec=0.14, bump_scale=0.82, through=0.06
    )
    under_mat = textured_surface(
        'broadsheet_under', 'paper_under', rough=0.94, spec=0.12, bump_scale=0.80, through=0.03
    )

    # Analytical strictly-monotonic height stack (100% immune to interpenetration / Z-fighting!)
    # Every leaf i shares a common smooth macro-surface shape scaled strictly monotonically with k = i/(N-1),
    # plus an explicit vertical clearance of 0.045cm per leaf (0.075cm gap right under the hero top sheet).
    def eval_surface_z(u: np.ndarray, v: np.ndarray, k: float, is_top: bool) -> np.ndarray:
        # Shared deterministic low-frequency paper wave (same phase across stack so layers nest naturally)
        sw = (
            0.055 * np.sin(u * 4.2 + v * 3.1 + 0.7)
            + 0.038 * np.cos(u * 6.8 - v * 5.2 + 1.4)
            + 0.022 * np.sin(u * 9.5 + v * 7.8 + 2.3)
        )
        sw_pos = (sw - sw.min()) * (0.35 + 0.65 * k)

        # Horizontal waist fold ridge at v = 0.50 (soft, crisp in grazing light without distorting type)
        fold_h = (0.05 + 0.24 * k) * np.exp(-np.abs(v - 0.50) * H_CM / 1.9)
        # Subtle vertical fold memory along u = 0.50
        fold_v = (0.015 + 0.065 * k) * np.exp(-np.abs(u - 0.50) * W_CM / 2.5)
        # Left folded spine lift near u = 0
        spine_lift = (0.04 + 0.26 * k) * np.exp(-u * W_CM / 1.75)

        # Graceful lower-right dog-ear corner curl (top sheet lifts higher than lower sheets -> crisp gap shadow!)
        d_br = np.hypot((1.0 - u) * W_CM, (1.0 - v) * H_CM)
        curl_br = (0.06 + (0.95 if is_top else 0.42 * k)) * (np.clip(1.0 - d_br / 7.8, 0.0, 1.0) ** 2.05)

        # Subtle upper-right corner breath
        d_tr = np.hypot((1.0 - u) * W_CM, v * H_CM)
        curl_tr = (0.03 + (0.28 if is_top else 0.14 * k)) * (np.clip(1.0 - d_tr / 5.5, 0.0, 1.0) ** 2.1)

        # Bottom-edge slight spring
        edge_bot = (0.02 + 0.07 * k) * np.exp(-(1.0 - v) * H_CM / 2.2)

        return sw_pos + fold_h + fold_v + spine_lift + curl_br + curl_tr + edge_bot

    rng = np.random.default_rng(19910321)
    n_leaves = 10
    made = []

    for i in range(n_leaves):
        top = i == n_leaves - 1
        k = i / (n_leaves - 1)
        # Keep uniform high resolution across upper leaves so triangle facets never pierce across layers
        nu, nv = (240, 320) if top else (140, 185)
        u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))

        # Staggered inner sheets peeking cleanly beyond the right and bottom edges of the top sheet
        dx_right = 0.0 if top else float(0.10 + (1.0 - k) * 0.46 + rng.uniform(-0.04, 0.05))
        dy_bot = 0.0 if top else float(-0.08 - (1.0 - k) * 0.36 + rng.uniform(-0.04, 0.05))
        yaw = 0.0 if top else float(rng.uniform(-0.0055, 0.0055))

        x0 = (u - 0.5) * W_CM + dx_right * u
        y0 = (0.5 - v) * H_CM + dy_bot * v
        x = x0 * math.cos(yaw) - y0 * math.sin(yaw)
        y = x0 * math.sin(yaw) + y0 * math.cos(yaw)

        # Rotary cutter sawtooth deckle edge along top (v=0) and bottom (v=1)
        teeth = ((np.arange(nu) % 2) * 0.048 + 0.012 * np.sin(np.arange(nu) * 0.7 + i))[None, :]
        top_mask = np.clip(1.0 - v * nv / 2.2, 0.0, 1.0)
        bot_mask = np.clip(1.0 - (1.0 - v) * nv / 2.2, 0.0, 1.0)
        y = y - teeth * top_mask + teeth * 0.75 * bot_mask

        # Strict monotonic elevation: base + per-layer step + guaranteed extra safety margin under top leaf
        base_elev = 0.025 + 0.046 * i + (0.040 if top else 0.0)
        z = base_elev + eval_surface_z(u, v, k, top)

        pos = np.stack([x, y, z], -1)
        uv = np.stack([u, 1.0 - v], -1)

        # Folded spine curl wrapping smoothly down along left edge (u = 0)
        na = 10
        rad_s = np.maximum(0.016, z[:, 0:1] * 0.49 - 0.004)
        ang = np.linspace(0.0, math.pi * 0.94, na + 1)[None, 1:]
        spine_x = np.repeat(x[:, 0:1], na, axis=1) - rad_s * np.sin(ang) * 1.15
        spine_y = np.repeat(y[:, 0:1], na, axis=1)
        spine_z = np.repeat(z[:, 0:1], na, axis=1) - rad_s * (1.0 - np.cos(ang))
        spine_pos = np.stack([spine_x, spine_y, spine_z], -1)
        spine_uv = np.stack(
            [
                np.repeat(np.linspace(0.002, 0.035, na)[None, :], nv, axis=0),
                np.repeat(1.0 - v[:, 0:1], na, axis=1),
            ],
            -1,
        )
        full_pos = np.concatenate([spine_pos[:, ::-1, :], pos], axis=1)
        full_uv = np.concatenate([spine_uv[:, ::-1, :], uv], axis=1)

        obj = add_grid(f'broadsheet_leaf_{i:02d}', full_pos, front_mat if top else under_mat, full_uv)
        made.append(obj)

    rot = Euler((0.0, 0.0, rad(turn_deg)), 'XYZ')
    for o in made:
        o.location = (at[0], at[1], 0.0)
        o.rotation_euler = rot
    return made


# =============================================================================
# 3. Under-sheet BCRA Dossier Slip + 3D Brass Paperclip (Upper-Left Edge)
# =============================================================================
def build_dossier_slip_and_clip():
    slip_mat = textured_surface('dossier_slip', 'dossier_slip', rough=0.90, spec=0.16, bump_scale=0.8, through=0.05)
    w, h = 17.5, 23.0
    nu, nv = 60, 80
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    x = (u - 0.5) * w
    y = (0.5 - v) * h
    z = 0.015 + 0.04 * (soft_waves(u, v, 777, 1.0) + 1.0)
    # Slight corner lift on visible top-left corner
    d_tl = np.hypot(u * w, v * h)
    z += 0.22 * np.clip(1.0 - d_tl / 5.5, 0.0, 1.0) ** 2.0
    slip = add_grid('bcra_dossier_slip', np.stack([x, y, z], -1), slip_mat)
    slip.location = (-13.2, 11.4, 0.0)
    slip.rotation_euler = (0.0, 0.0, rad(14.5))

    # Realistic 3D brass paperclip clipped on the peeking top-left corner of the dossier slip
    brass_clip_mat = aged_metal('brass_clip', (0.68, 0.49, 0.20), (0.28, 0.18, 0.07), 0.22, 0.44, 0.96)
    pts = [
        (-0.22, 0.85, 0.0),
        (-0.22, -0.75, 0.0),
        (0.0, -1.05, 0.0),
        (0.24, -0.75, 0.0),
        (0.24, 1.05, 0.0),
        (0.0, 1.38, 0.0),
        (-0.34, 1.05, 0.0),
        (-0.34, -0.95, 0.02),
        (0.0, -1.32, 0.02),
        (0.36, -0.95, 0.02),
        (0.36, 0.55, 0.02),
    ]
    clip = add_curve_tube('brass_paperclip', pts, 0.055, brass_clip_mat, seg=12, closed=False)
    clip.location = (-18.4, 19.6, 0.14)
    clip.rotation_euler = (0.0, 0.0, rad(24.0))


# =============================================================================
# 4. Antique Brass & Ebony Magnifying Glass (Left Desk Area — Hero Prop)
# =============================================================================
def build_magnifying_glass(at=(-20.6, 2.8), yaw_deg=-26.0):
    root = bpy.data.objects.new('MagnifyingGlass_Root', None)
    bpy.context.scene.collection.objects.link(root)
    root.location = (at[0], at[1], 0.0)
    root.rotation_euler = (0.0, 0.0, rad(yaw_deg))

    brass = aged_metal('mag_brass', (0.74, 0.53, 0.20), (0.24, 0.15, 0.05), 0.20, 0.48, 0.95, 16.0)
    brass_dark = aged_metal('mag_brass_dark', (0.48, 0.34, 0.14), (0.14, 0.09, 0.03), 0.32, 0.58, 0.92, 22.0)
    ebony = lacquered_wood('mag_ebony', (0.018, 0.010, 0.007), (0.068, 0.034, 0.018), rough=0.26, coat=0.45, scale=9.0)
    glass = simple_pbr('mag_glass', (0.96, 0.99, 0.97), rough=0.02, metal=0.0, spec=0.55, trans=0.97, ior=1.52)

    # Outer brass rim with stepped chamfer & inner retaining lip (radius 4.35 cm)
    rim_profile = [
        (3.85, 0.12),
        (4.15, 0.04),
        (4.32, 0.10),
        (4.42, 0.30),
        (4.44, 0.65),
        (4.42, 1.00),
        (4.32, 1.18),
        (4.12, 1.24),
        (3.88, 1.16),
        (3.84, 0.92),
        (3.92, 0.72),
        (3.92, 0.56),
        (3.84, 0.36),
        (3.85, 0.12),
    ]
    rim = add_lathe('mag_rim', rim_profile, brass, seg=96, smooth=True)
    rim.parent = root

    # Decorative knurled ring band around mid-rim (subtle milled ribs)
    knurl_n = 72
    bm = bmesh.new()
    for k in range(knurl_n):
        a = 2 * math.pi * k / knurl_n
        v = Vector((4.45 * math.cos(a), 4.45 * math.sin(a), 0.65))
        m_loc = Matrix.Translation(v) @ Matrix.Rotation(a, 4, 'Z')
        bmesh.ops.create_cube(bm, size=1.0, matrix=m_loc @ Matrix.Diagonal((0.055, 0.11, 0.42, 1.0)))
    me_k = bpy.data.meshes.new('mag_knurl')
    bm.to_mesh(me_k)
    bm.free()
    knurl = bpy.data.objects.new('mag_knurl', me_k)
    knurl.data.materials.append(brass_dark)
    bpy.context.scene.collection.objects.link(knurl)
    knurl.parent = root

    # Biconvex optical glass lens (real curvature for subtle desktop refraction!)
    lens_r = 3.94
    lens_prof = []
    n_arc = 18
    # Bottom convex arc
    for k in range(n_arc + 1):
        t = k / n_arc
        r = t * lens_r
        z = 0.24 + 0.34 * (t * t)
        lens_prof.append((r, z))
    # Top convex arc back to center
    for k in range(n_arc, -1, -1):
        t = k / n_arc
        r = t * lens_r
        z = 1.04 - 0.34 * (t * t)
        lens_prof.append((r, z))
    lens = add_lathe('mag_lens', lens_prof, glass, seg=80, smooth=True)
    lens.parent = root

    # Handle assembly extending along -Y (horizontal lying on desk, z center ~ 0.68 cm)
    # Turned brass ferrule + sculpted ebony wood grip + brass pommel cap
    handle_z = 0.68
    ferrule_prof = [
        (0.0, 0.0), (0.62, 0.0), (0.68, 0.18), (0.62, 0.36),
        (0.56, 0.60), (0.64, 0.85), (0.72, 1.15), (0.70, 1.55), (0.62, 1.70), (0.0, 1.70),
    ]
    ferrule = add_lathe('mag_ferrule', ferrule_prof, brass, seg=48, smooth=True)
    ferrule.rotation_euler = (rad(90.0), 0.0, 0.0)
    ferrule.location = (0.0, -4.35, handle_z)
    ferrule.parent = root

    grip_prof = [
        (0.0, 0.0),
        (0.60, 0.0),
        (0.64, 0.8),
        (0.56, 2.2),
        (0.68, 4.4),
        (0.84, 7.2),
        (0.88, 9.2),
        (0.76, 10.6),
        (0.64, 11.2),
        (0.0, 11.2),
    ]
    grip = add_lathe('mag_grip', grip_prof, ebony, seg=56, smooth=True)
    grip.rotation_euler = (rad(90.0), 0.0, 0.0)
    grip.location = (0.0, -6.00, handle_z)
    grip.parent = root

    pommel_prof = [
        (0.0, 0.0),
        (0.66, 0.0),
        (0.70, 0.20),
        (0.62, 0.55),
        (0.42, 0.90),
        (0.18, 1.08),
        (0.0, 1.14),
    ]
    pommel = add_lathe('mag_pommel', pommel_prof, brass, seg=48, smooth=True)
    pommel.rotation_euler = (rad(90.0), 0.0, 0.0)
    pommel.location = (0.0, -17.15, handle_z)
    pommel.parent = root


# =============================================================================
# 5. Red/Blue Hexagonal Editor's Proofing Pencil (Lower-Left Desk)
# =============================================================================
def build_red_blue_pencil(at=(-20.2, -13.5), yaw_deg=18.0):
    root = bpy.data.objects.new('ProofPencil_Root', None)
    bpy.context.scene.collection.objects.link(root)
    root.location = (at[0], at[1], 0.42)
    root.rotation_euler = (0.0, 0.0, rad(yaw_deg))

    red_paint = simple_pbr('pencil_red', (0.34, 0.045, 0.032), rough=0.34, coat=0.35)
    blue_paint = simple_pbr('pencil_blue', (0.035, 0.085, 0.21), rough=0.34, coat=0.35)
    cedar = lacquered_wood('pencil_cedar', (0.36, 0.22, 0.12), (0.56, 0.38, 0.22), rough=0.68, coat=0.0, scale=18.0)
    red_lead = simple_pbr('pencil_red_lead', (0.46, 0.05, 0.04), rough=0.72)
    blue_lead = simple_pbr('pencil_blue_lead', (0.05, 0.12, 0.34), rough=0.72)
    band_metal = aged_metal('pencil_band', (0.76, 0.72, 0.62), (0.35, 0.33, 0.28), 0.24, 0.42, 0.95)

    r_hex = 0.41
    # Red half shaft (hexagonal)
    s_red = add_lathe('pencil_shaft_red', [(0, 0), (r_hex, 0), (r_hex, 7.6), (0, 7.6)], red_paint, seg=6, smooth=False)
    s_red.rotation_euler = (rad(-90), 0, 0)
    s_red.location = (0, 0.18, 0)
    s_red.parent = root

    # Center metal dividing band
    band = add_lathe('pencil_band', [(0, 0), (r_hex * 1.015, 0), (r_hex * 1.015, 0.36), (0, 0.36)], band_metal, seg=36, smooth=True)
    band.rotation_euler = (rad(-90), 0, 0)
    band.location = (0, -0.18, 0)
    band.parent = root

    # Blue half shaft (hexagonal)
    s_blue = add_lathe('pencil_shaft_blue', [(0, 0), (r_hex, 0), (r_hex, 7.6), (0, 7.6)], blue_paint, seg=6, smooth=False)
    s_blue.rotation_euler = (rad(90), 0, 0)
    s_blue.location = (0, -0.18, 0)
    s_blue.parent = root

    # Sharpened cedar cones + colored leads at both ends
    c_red = add_lathe('pencil_cone_red', [(0, 0), (r_hex * 0.96, 0), (0.14, 1.55), (0, 1.55)], cedar, seg=32, smooth=True)
    c_red.rotation_euler = (rad(-90), 0, 0)
    c_red.location = (0, 7.75, 0)
    c_red.parent = root

    l_red = add_lathe('pencil_lead_red', [(0, 0), (0.145, 0), (0.03, 0.58), (0, 0.62)], red_lead, seg=24, smooth=True)
    l_red.rotation_euler = (rad(-90), 0, 0)
    l_red.location = (0, 9.28, 0)
    l_red.parent = root

    c_blue = add_lathe('pencil_cone_blue', [(0, 0), (r_hex * 0.96, 0), (0.14, 1.55), (0, 1.55)], cedar, seg=32, smooth=True)
    c_blue.rotation_euler = (rad(90), 0, 0)
    c_blue.location = (0, -7.75, 0)
    c_blue.parent = root

    l_blue = add_lathe('pencil_lead_blue', [(0, 0), (0.145, 0), (0.03, 0.58), (0, 0.62)], blue_lead, seg=24, smooth=True)
    l_blue.rotation_euler = (rad(90), 0, 0)
    l_blue.location = (0, -9.28, 0)
    l_blue.parent = root


# =============================================================================
# 6. Turned Antique Brass Paperweight (Upper-Right Corner Area)
# =============================================================================
def build_brass_paperweight(at=(18.4, 2.2)):
    brass = aged_metal('pw_brass', (0.68, 0.48, 0.17), (0.19, 0.12, 0.04), 0.24, 0.52, 0.95, 18.0)
    prof = [
        (0.0, 0.0),
        (2.65, 0.0),
        (2.74, 0.12),
        (2.74, 0.42),
        (2.58, 0.54),
        (2.42, 0.58),
        (2.38, 0.88),
        (2.12, 1.04),
        (1.45, 1.14),
        (0.82, 1.24),
        (0.56, 1.48),
        (0.50, 1.82),
        (0.74, 2.12),
        (0.92, 2.48),
        (0.86, 2.86),
        (0.58, 3.16),
        (0.22, 3.30),
        (0.0, 3.34),
    ]
    pw = add_lathe('brass_paperweight', prof, brass, seg=80, smooth=True)
    pw.location = (at[0], at[1], 0.0)


# =============================================================================
# 7. Porcelain Espresso Cup & Saucer (Upper-Right Desk)
# =============================================================================
def build_espresso_cup(at=(22.5, 13.8), yaw_deg=-35.0):
    root = bpy.data.objects.new('Espresso_Root', None)
    bpy.context.scene.collection.objects.link(root)
    root.location = (at[0], at[1], 0.0)
    root.rotation_euler = (0.0, 0.0, rad(yaw_deg))

    porcelain = simple_pbr('porcelain', (0.64, 0.59, 0.50), rough=0.14, spec=0.58, coat=0.55, coat_rough=0.08)
    gold_rim = aged_metal('porcelain_gold', (0.78, 0.58, 0.22), (0.38, 0.25, 0.09), 0.22, 0.36, 0.95)
    coffee = simple_pbr('espresso_liquid', (0.022, 0.008, 0.004), rough=0.06, spec=0.65, coat=0.4)

    # Saucer
    saucer_prof = [
        (0.0, 0.08), (2.75, 0.08), (2.95, 0.0), (3.25, 0.0), (3.40, 0.14),
        (5.10, 0.72), (5.55, 1.05), (5.65, 1.22), (5.52, 1.32), (5.25, 1.22),
        (4.75, 0.90), (2.75, 0.38), (2.55, 0.28), (0.0, 0.28),
    ]
    saucer = add_lathe('espresso_saucer', saucer_prof, porcelain, seg=84, smooth=True)
    saucer.parent = root

    # Cup body
    cup_prof = [
        (0.0, 0.30), (2.15, 0.30), (2.28, 0.34), (2.35, 0.55),
        (3.12, 2.25), (3.58, 4.35), (3.72, 5.85), (3.65, 6.08),
        (3.48, 6.08), (3.36, 5.75), (3.18, 4.25), (2.76, 2.25),
        (2.05, 0.72), (0.0, 0.64),
    ]
    cup = add_lathe('espresso_cup', cup_prof, porcelain, seg=84, smooth=True)
    cup.parent = root

    # Subtle antique gold rim ring
    rim_ring = add_lathe('cup_gold_rim', [(3.66, 5.95), (3.73, 5.98), (3.68, 6.10), (3.50, 6.10), (3.46, 5.98)], gold_rim, seg=84, smooth=True)
    rim_ring.parent = root

    # Espresso surface
    liq = add_lathe('espresso_surface', [(0.0, 4.82), (3.26, 4.82), (3.30, 4.89), (3.26, 4.92), (0.0, 4.86)], coffee, seg=64, smooth=True)
    liq.parent = root

    # Curved handle
    h_pts = [
        (3.48, 0.0, 5.25),
        (4.55, 0.0, 5.38),
        (5.28, 0.0, 4.65),
        (5.15, 0.0, 3.35),
        (4.35, 0.0, 2.35),
        (2.96, 0.0, 2.05),
    ]
    handle = add_curve_tube('espresso_handle', h_pts, 0.28, porcelain, seg=14, closed=False)
    handle.parent = root


# =============================================================================
# 8. Scattered 1991 Coins (Lower-Left)
# =============================================================================
def build_coins(base=(-25.0, -5.8)):
    brass_c = aged_metal('coin_brass', (0.72, 0.52, 0.18), (0.22, 0.15, 0.05), 0.24, 0.48, 0.95, 28.0)
    nickel_c = aged_metal('coin_nickel', (0.62, 0.60, 0.56), (0.22, 0.21, 0.19), 0.22, 0.46, 0.94, 28.0)

    def make_coin(name, radius, thick, mat):
        prof = [
            (0.0, 0.0), (radius * 0.88, 0.0), (radius * 0.96, 0.02), (radius, 0.04),
            (radius, thick - 0.04), (radius * 0.96, thick), (radius * 0.86, thick),
            (radius * 0.82, thick - 0.03), (0.0, thick - 0.03),
        ]
        return add_lathe(name, prof, mat, seg=56, smooth=True)

    specs = [
        ('coin_0', 1.25, 0.22, brass_c, (base[0], base[1], 0.0), (0, 0, 0)),
        ('coin_1', 1.22, 0.21, brass_c, (base[0] + 0.14, base[1] - 0.10, 0.22), (0, 0, 0.4)),
        ('coin_2', 1.08, 0.19, nickel_c, (base[0] - 0.12, base[1] + 0.12, 0.43), (0, 0, 1.1)),
        ('coin_3', 1.28, 0.22, brass_c, (base[0] + 2.85, base[1] - 1.15, 0.0), (0, 0, 0.7)),
        ('coin_4', 1.12, 0.20, nickel_c, (base[0] + 1.55, base[1] + 1.40, 0.0), (0, 0, 2.1)),
    ]
    for nm, r, th, mat, loc, rot in specs:
        c = make_coin(nm, r, th, mat)
        c.location = loc
        c.rotation_euler = rot


# =============================================================================
# 9. Unified Game Industrial Push-Button Switch Box (Lower-Right Desk)
#    Echoes the red physical confirm button across EKON's Held interface
# =============================================================================
def build_push_button_box(at=(21.8, -14.2), yaw_deg=-4.5):
    root = bpy.data.objects.new('PushButtonBox_Root', None)
    bpy.context.scene.collection.objects.link(root)
    root.location = (at[0], at[1], 0.0)
    root.rotation_euler = (0.0, 0.0, rad(yaw_deg))

    olive_case = aged_metal('btn_olive_case', (0.14, 0.145, 0.105), (0.045, 0.048, 0.035), 0.42, 0.68, 0.35, 12.0)
    steel_bezel = aged_metal('btn_steel', (0.42, 0.40, 0.36), (0.14, 0.13, 0.12), 0.28, 0.50, 0.92, 18.0)
    enamel = simple_pbr('btn_enamel', (0.64, 0.58, 0.45), rough=0.32, spec=0.45, coat=0.25)
    red_cap = simple_pbr('btn_red_cap', (0.42, 0.025, 0.018), rough=0.22, spec=0.55, coat=0.65, coat_rough=0.12)
    rubber = simple_pbr('btn_cable', (0.02, 0.02, 0.022), rough=0.68)

    # Box housing (10.8 x 5.2 x 2.3 cm)
    bpy.ops.mesh.primitive_cube_add(size=1.0)
    case = bpy.context.active_object
    case.name = 'btn_case'
    case.scale = (10.8, 5.2, 2.2)
    case.location = (0.0, 0.0, 1.1)
    bpy.ops.object.transform_apply(scale=True)
    bev = case.modifiers.new('Bevel', 'BEVEL')
    bev.width = 0.22
    bev.segments = 4
    bpy.ops.object.shade_smooth()
    case.data.materials.append(olive_case)
    case.parent = root

    # Left recessed enamel nameplate with etched Stage II text
    plate_path = os.path.join(TEX_DIR, 'btn_plate.png')
    if os.path.exists(plate_path):
        plate_mat = textured_surface('btn_plate_printed', 'btn_plate', rough=0.30, spec=0.45, bump_scale=0.0)
    else:
        plate_mat = enamel
    p_u, p_v = np.meshgrid(np.linspace(0, 1, 2), np.linspace(0, 1, 2))
    px = -1.75 + (p_u - 0.5) * 5.8
    py = (0.5 - p_v) * 3.6
    pz = np.full_like(px, 2.24)
    plate = add_grid('btn_plate', np.stack([px, py, pz], -1), plate_mat, np.stack([p_u, 1.0 - p_v], -1))
    plate.parent = root

    # Corner screws
    for sx in (-4.85, 4.85):
        for sy in (-2.05, 2.05):
            sc = add_lathe(f'btn_screw_{sx}_{sy}', [(0, 0), (0.24, 0), (0.24, 0.12), (0.18, 0.18), (0, 0.18)], steel_bezel, seg=18)
            sc.location = (sx, sy, 2.18)
            sc.parent = root

    # Guard collar + glossy red dome cap on right
    collar_prof = [(1.18, 0.0), (1.72, 0.0), (1.76, 0.32), (1.62, 0.65), (1.28, 0.68), (1.22, 0.15)]
    collar = add_lathe('btn_collar', collar_prof, steel_bezel, seg=56, smooth=True)
    collar.location = (2.85, 0.0, 2.18)
    collar.parent = root

    cap_prof = [(0.0, 0.15), (1.16, 0.15), (1.16, 0.92), (1.06, 1.12), (0.78, 1.24), (0.35, 1.28), (0.0, 1.29)]
    cap = add_lathe('btn_cap', cap_prof, red_cap, seg=56, smooth=True)
    cap.location = (2.85, 0.0, 2.22)
    cap.parent = root

    # Braided black cable curving off right edge
    cable = add_curve_tube(
        'btn_cable_wire',
        [(5.3, 0.4, 0.55), (7.8, 1.2, 0.36), (11.2, 2.6, 0.32), (16.0, 1.8, 0.32)],
        0.28,
        rubber,
        seg=12,
    )
    cable.parent = root


# =============================================================================
# Lighting, Cameras & Cycles Metal Setup
# =============================================================================
def add_light(name: str, ltype: str, at, look_at, color, energy, **kwargs):
    d = bpy.data.lights.new(name, ltype)
    d.color = color
    d.energy = energy
    for k, v in kwargs.items():
        setattr(d, k, v)
    o = bpy.data.objects.new(name, d)
    o.location = at
    o.rotation_euler = (Vector(look_at) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def add_camera(name: str, at, look_at, lens_mm: float = 55.0, fstop: float = 8.0, use_dof: bool = True):
    cam = bpy.data.cameras.new(name)
    cam.lens = lens_mm
    cam.sensor_width = 36.0
    cam.clip_start = 0.2
    cam.clip_end = 500.0
    cam.dof.use_dof = use_dof
    cam.dof.focus_distance = (Vector(look_at) - Vector(at)).length
    cam.dof.aperture_fstop = fstop
    o = bpy.data.objects.new(name, cam)
    o.location = at
    o.rotation_euler = (Vector(look_at) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def configure_cycles(scene, samples: int, res_x: int, res_y: int):
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.refresh_devices()
    metal_ok = False
    for d in prefs.devices:
        if d.type == 'METAL':
            prefs.compute_device_type = 'METAL'
            d.use = True
            metal_ok = True
        else:
            d.use = False
    scene.cycles.device = 'GPU' if metal_ok else 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.018
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 4
    scene.cycles.sample_clamp_indirect = 8.0

    # Filmic / AgX balanced editorial presentation
    try:
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        scene.view_settings.view_transform = 'Filmic'
    scene.view_settings.exposure = 0.35

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    # World: dim vault background so banker's desk lamp defines Chiaroscuro mood
    world = bpy.data.worlds.new('VaultWorld')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.45, 0.56, 0.72, 1.0)
    bg.inputs[1].default_value = 0.018

    # Build full hero scene (well-separated props, zero overlap)
    build_desk()
    build_broadsheet(at=(-0.4, 0.0), turn_deg=-1.15)
    build_dossier_slip_and_clip()
    build_magnifying_glass(at=(-23.6, 4.4), yaw_deg=-22.0)
    build_red_blue_pencil(at=(-19.2, -13.2), yaw_deg=14.0)
    build_brass_paperweight(at=(20.6, 2.2))
    build_espresso_cup(at=(24.8, 13.8), yaw_deg=-38.0)
    build_coins(base=(-28.6, -11.4))
    build_push_button_box(at=(23.8, -14.8), yaw_deg=-4.2)

    # Lighting: warm tungsten banker's desk lamp from front-left + crisp raking fill + cool vault rim
    # Primary desk lamp: warm grazing light sculpting folds, leaf stack, brass rim & glass lens
    add_light(
        'BankerKeyLamp',
        'SPOT',
        at=(-42.0, -14.0, 38.0),
        look_at=(0.5, 0.5, 0.2),
        color=(1.0, 0.85, 0.64),
        energy=95000.0,
        spot_size=rad(86),
        spot_blend=0.85,
        shadow_soft_size=3.2,
    )
    # Soft overhead reading fill so entire 28.5x38cm broadsheet stays effortlessly legible top-to-bottom
    add_light(
        'ReadingFill',
        'AREA',
        at=(4.0, 8.0, 56.0),
        look_at=(0.0, 0.0, 0.0),
        color=(1.0, 0.93, 0.82),
        energy=24000.0,
        shape='DISK',
        size=32.0,
    )
    # Cool vault ambient bounce from upper-right for brass specular contrast & espresso gleam
    add_light(
        'VaultRim',
        'AREA',
        at=(38.0, 26.0, 34.0),
        look_at=(-2.0, -2.0, 0.5),
        color=(0.68, 0.82, 1.0),
        energy=11000.0,
        shape='DISK',
        size=22.0,
    )
    # Subtle warm back-graze light to kiss the sawtooth top edge and coffee cup silhouette
    add_light(
        'BackEdgeGraze',
        'AREA',
        at=(6.0, 44.0, 18.0),
        look_at=(0.0, 2.0, 0.3),
        color=(1.0, 0.72, 0.45),
        energy=6500.0,
        shape='DISK',
        size=16.0,
    )

    if BLEND_OUT:
        bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    # -------------------------------------------------------------------------
    # Shot 1: Hero Full-Screen Desk Reading View (2560 x 1440)
    # Full 28.5 x 38.0cm tabloid framed completely top-to-bottom with breathing desk margin
    # -------------------------------------------------------------------------
    cam_hero = add_camera(
        'Cam_Hero',
        at=(0.0, -15.6, 78.8),
        look_at=(0.0, -0.3, 0.35),
        lens_mm=38.5,
        fstop=11.0,
        use_dof=True,
    )
    scene.camera = cam_hero
    configure_cycles(scene, samples=SAMPLES, res_x=2560, res_y=1440)
    scene.render.filepath = os.path.join(OUT_DIR, 'shot_hero.png')
    print('[RENDER] Rendering shot_hero.png (2560x1440)...', flush=True)
    bpy.ops.render.render(write_still=True)
    print('[RENDER] Done shot_hero.png', flush=True)

    if HERO_ONLY:
        print('Hero-only Cycles render completed in', OUT_DIR, flush=True)
        return

    # -------------------------------------------------------------------------
    # Shot 2: Low-Angle Macro Detail View — Lower-Right Curl, 10-Leaf Stack & Button Box
    # -------------------------------------------------------------------------
    cam_macro = add_camera(
        'Cam_MacroEdge',
        at=(27.5, -28.0, 12.2),
        look_at=(12.2, -11.5, 0.7),
        lens_mm=58.0,
        fstop=5.0,
        use_dof=True,
    )
    scene.camera = cam_macro
    configure_cycles(scene, samples=max(64, SAMPLES // 2), res_x=1280, res_y=720)
    scene.render.filepath = os.path.join(OUT_DIR, 'shot_macro_edge.png')
    print('[RENDER] Rendering shot_macro_edge.png (1280x720)...', flush=True)
    bpy.ops.render.render(write_still=True)
    print('[RENDER] Done shot_macro_edge.png', flush=True)

    # -------------------------------------------------------------------------
    # Shot 3: Magnifier Glass Refraction, Folded Spine & Clarín Masthead Close-Up
    # -------------------------------------------------------------------------
    cam_left = add_camera(
        'Cam_MacroLeft',
        at=(-29.5, -13.5, 19.8),
        look_at=(-9.5, 6.2, 0.6),
        lens_mm=48.0,
        fstop=5.6,
        use_dof=True,
    )
    scene.camera = cam_left
    configure_cycles(scene, samples=max(64, SAMPLES // 2), res_x=1280, res_y=720)
    scene.render.filepath = os.path.join(OUT_DIR, 'shot_macro_left.png')
    print('[RENDER] Rendering shot_macro_left.png (1280x720)...', flush=True)
    bpy.ops.render.render(write_still=True)
    print('[RENDER] Done shot_macro_left.png', flush=True)

    print('All Cycles renders completed in', OUT_DIR)


if __name__ == '__main__':
    main()
