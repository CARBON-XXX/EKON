"""
The `shredder` set of build_props.py: an irreversible desktop card shredder (V6.1) on the player's right wing
(`ANCHOR_POSITIONS.shredder` in src/scene/spatialAnchors.ts), built to the same museum-grade mechanical fidelity
as the three left-wing gauges (`props_statues.*`), the enemy pressure clock (`props_desk.*`) and the auto card dealer
(`props_dealer.*`), inspected across all 6 orthographic views (Front, Back, Left, Right, Top, Bottom).

Key mechanical assemblies:
  - Ribbed cast-iron base skid on 4 bolted rubber vibration-isolation feet, with matched 4-sided inlaid 45-deg
    yellow/black hazard stripes and bottom clean-out plug
  - Angle-iron lower frame with drawer slide rails, rear rubber bumpers & bolted rear ventilated backing plate
  - Pull-out welded round-wire steel catch basket packed with multi-layered curled archival paper/card ribbons
    and 32 freshly sliced ribbons hanging down from the discharge throat
  - Folded olive-drab sheet-steel upper cutter housing with zero-overlap cutouts, perimeter rivet rows,
    bolted rear service hatch, dual rear cooling louvers, brass BCRA asset specification plate & earth terminal
  - Deck-normal-aligned top-left caged crimson Fresnel warning beacon (zero overlap with center hopper collar)
  - Deck-aligned 4-wall flared brushed-steel feed hopper with rolled top lip, brass/yellow `KEEP HANDS CLEAR`
    riveted collar, rubber throat gasket, and bent U-bar anti-finger guard rail seated in machined bosses
  - Twin counter-rotating interleaved 20-disc hooked serrated steel cutter shafts with bronze journal bushings
    and lower comb stripper plates
  - Recessed right-hand coaxial finned cast-iron drive motor with brass oil cup, bolted shaft coupling, and
    twin meshing spur gears transferring counter-rotation to both cutter shafts; ventilated 16-slot radial
    end-bell on the right cheek with rear-exiting hex brass cable gland, strain-relief boot & P-clamped cord
  - Multi-stepped machined left shaft bearing flange with 6 hex bolts & brass oil plug, pressed louvers, and
    riveted brass `No. 46` serial plate
  - Recessed matte-black front instrument bezel with double-layered `SHREDDER` steel nameplate and 3D curved
    4-drum mechanical `hand / limit` odometer window (`shredder_counter`)

Pivots follow Shredder3D.tsx:
  - `shredder_roller_front` / `shredder_roller_back` rotate around X on their own shaft axes
  - `shredder_lamp` glows and pulses inside the sloped top-left wire cage
  - `shredder_counter` renders the live `XX / 10` mechanical drum readout on curved 3D drum geometry
  - `shredder_scraps` sits inside the wire-mesh basket and rises/jostles as cards are shredded
"""
import math
import random

import bmesh
from build_back_room import P
from prop_kit import curve

TAU = 2 * math.pi
UP = math.pi / 2

# Overall envelope matching spatialAnchors.ts & build_props.py shade()
BODY_HALF_X = 0.606
CHEEK_OUT_X = 0.628
Z_BACK = -0.440
Z_FRONT = 0.440
Z_SLOPE = -0.145
Y_HEAD_BOT = 0.485
Y_ROOF_BACK = 0.880
Y_ROOF_FRONT = 0.742

# Sloped front deck angle (tilts forward toward +Z by ~8.9 deg over [-0.145..+0.440], covering entire hopper collar)
DECK_SPAN_Z = Z_FRONT - Z_SLOPE
DECK_DROP_Y = Y_ROOF_BACK - Y_ROOF_FRONT
DECK_TILT = math.atan2(DECK_DROP_Y, DECK_SPAN_Z)

# Twin counter-rotating interleaved cutter shafts (throat x in [-0.292, +0.252], z in [-0.072, +0.208])
THROAT_X0 = -0.292
THROAT_X1 = 0.252
THROAT_CX = 0.5 * (THROAT_X0 + THROAT_X1)  # -0.020 (leaves clean room on left for sloped beacon & right for motor bay)
THROAT_W = THROAT_X1 - THROAT_X0           # 0.544
THROAT_Z0 = -0.072
THROAT_Z1 = 0.208
THROAT_CZ = 0.5 * (THROAT_Z0 + THROAT_Z1)  # +0.068

ROLLER_Y = 0.793
ROLLER_FRONT_Z = 0.114
ROLLER_BACK_Z = 0.022

# Coaxial inward motor & gear bay on the right (x in [+0.315, +0.602])
MOTOR_Y = 0.688
MOTOR_Z = 0.048

# Top-left caged crimson warning beacon (mounted flush on the sloped front-left deck, clear of hopper collar!)
BEACON_X = -0.486
BEACON_Z = 0.278


def roof_y(z):
    """Height of the upper housing top deck at a given z."""
    if z <= Z_SLOPE:
        return Y_ROOF_BACK
    t = min(1.0, max(0.0, (z - Z_SLOPE) / DECK_SPAN_Z))
    return Y_ROOF_BACK - DECK_DROP_Y * t


BEACON_Y = roof_y(BEACON_Z)


def pressed_louvres(k, axis, normal_sign, x, y, z, count, step, length, mat='olive'):
    """Crisp stamped sheet-metal cooling louvers; `axis` is 'x' (side cheeks) or 'z' (back panel)."""
    slot_h = step * 0.52
    hood_t = 0.0055
    for i in range(count):
        yy = y + i * step
        if axis == 'x':
            k.box(0.005, slot_h, length, x, yy, z, 'coal', 0.0)
            k.box(0.019, hood_t, length + 0.008, x + normal_sign * 0.0085, yy + step * 0.24, z,
                  mat, 0.0015, lean=normal_sign * 0.68)
            for sz in (-1, 1):
                k.cyl((x, yy + step * 0.16, z + sz * length * 0.5),
                      (x + normal_sign * 0.014, yy + step * 0.16, z + sz * length * 0.5),
                      0.006, mat, 8)
        else:
            k.box(length, slot_h, 0.005, x, yy, z, 'coal', 0.0)
            k.box(length + 0.008, hood_t, 0.019, x, yy + step * 0.24, z + normal_sign * 0.0085,
                  mat, 0.0015, tilt=-normal_sign * 0.68)


def spur_gear(k, x, y, z, thickness, radius, teeth, mat='steel', hub_mat='brass', phase=0.0):
    """Machined involute-style spur gear coaxial along X."""
    x0, x1 = x - thickness * 0.5, x + thickness * 0.5
    k.cyl((x0, y, z), (x1, y, z), radius * 0.94, mat, max(24, teeth * 2))
    # Recessed web on both sides
    k.cyl((x0 - 0.002, y, z), (x1 + 0.002, y, z), radius * 0.64, 'iron', 20)
    k.cyl((x0 - 0.005, y, z), (x1 + 0.005, y, z), radius * 0.34, hub_mat, 16)
    tooth_h = radius * 0.18
    tooth_w = TAU * radius / teeth * 0.48
    for i in range(teeth):
        a = TAU * i / teeth + phase
        ty = y + (radius * 0.96) * math.sin(a)
        tz = z + (radius * 0.96) * math.cos(a)
        with k.frame(x, ty, tz, tilt=-a):
            k.box(thickness * 0.94, tooth_w, tooth_h, 0.0, 0.0, 0.0, mat, 0.001)


def _side_profile(z0, z1, inset=0.0):
    """(z, y) counter-clockwise cross-section slice of the upper cutter housing between z0 and z1."""
    yb = Y_HEAD_BOT + inset * 0.5
    pts = [(z0, yb), (z1, yb)]
    # Right edge rising at z1
    if abs(z1 - Z_FRONT) < 1e-4:
        yf = Y_ROOF_FRONT - inset
        pts.append((z1, yf - 0.016))
        pts.append((z1 - 0.018, yf + 0.005))
    else:
        pts.append((z1, roof_y(z1) - inset))
    # Intermediate slope knee if z0 < Z_SLOPE < z1
    if z0 < Z_SLOPE < z1:
        pts.append((Z_SLOPE, Y_ROOF_BACK - inset))
    # Left edge at z0
    if abs(z0 - Z_BACK) < 1e-4:
        yt = Y_ROOF_BACK - inset
        pts.append((z0 + 0.024, yt))
        pts.append((z0, yt - 0.024))
    else:
        pts.append((z0, roof_y(z0) - inset))
    return pts


def _hazard_stripes_band(k, y0, y1):
    """Four-sided geometrically inlaid 45-degree yellow/black hazard stripe skirt with uniform pitch & crisp bevels."""
    yc = 0.5 * (y0 + y1)
    h = y1 - y0
    hx, hz = 0.623, 0.448
    # Base weathered yellow-ochre steel band
    k.box(2 * hx, h, 2 * hz, 0.0, yc, 0.0, 'marking', 0.003)
    pitch = 0.132
    bar_w = 0.064
    shift = h  # 45-degree diagonal run over height h

    # Front (+Z) and Back (-Z) diagonal black enamel bars
    for sz in (-1, 1):
        zf_in = sz * (hz - 0.0005)
        zf_out = sz * (hz + 0.0022)
        for i in range(-7, 8):
            xc = i * pitch
            x_bl = xc - bar_w * 0.5
            x_br = xc + bar_w * 0.5
            x_tr = x_br + sz * shift
            x_tl = x_bl + sz * shift
            if x_br < -hx + 0.004 and x_tr < -hx + 0.004:
                continue
            if x_bl > hx - 0.004 and x_tl > hx - 0.004:
                continue
            # Clip cleanly to [-hx + 0.004, +hx - 0.004] using Sutherland-Hodgman in (x, y)
            poly = [(x_bl, y0 + 0.002), (x_br, y0 + 0.002), (x_tr, y1 - 0.002), (x_tl, y1 - 0.002)]
            poly = _clip_rect_2d(poly, -hx + 0.004, hx - 0.004, y0 + 0.002, y1 - 0.002)
            if len(poly) >= 3:
                _extrude_xy_along_z(k, poly, min(zf_in, zf_out), max(zf_in, zf_out), 'black')

    # Left (-X) and Right (+X) diagonal black enamel bars
    for sx in (-1, 1):
        xf_in = sx * (hx - 0.0005)
        xf_out = sx * (hx + 0.0022)
        for i in range(-5, 6):
            zc = i * pitch
            z_bl = zc - bar_w * 0.5
            z_br = zc + bar_w * 0.5
            z_tr = z_br - sx * shift
            z_tl = z_bl - sx * shift
            poly = [(z_bl, y0 + 0.002), (z_br, y0 + 0.002), (z_tr, y1 - 0.002), (z_tl, y1 - 0.002)]
            poly = _clip_rect_2d(poly, -hz + 0.004, hz - 0.004, y0 + 0.002, y1 - 0.002)
            if len(poly) >= 3:
                k.extrude(poly, min(xf_in, xf_out), max(xf_in, xf_out), 'black')


def _clip_rect_2d(poly, umin, umax, vmin, vmax):
    """Clips a 2D polygon to [umin, umax] x [vmin, vmax]."""
    def clip_edge(pts, inside, intersect):
        if not pts:
            return []
        out = []
        prev = pts[-1]
        prev_in = inside(prev)
        for cur in pts:
            cur_in = inside(cur)
            if cur_in:
                if not prev_in:
                    out.append(intersect(prev, cur))
                out.append(cur)
            elif prev_in:
                out.append(intersect(prev, cur))
            prev, prev_in = cur, cur_in
        return out

    pts = list(poly)
    pts = clip_edge(pts, lambda p: p[0] >= umin,
                    lambda a, b: (umin, a[1] + (b[1] - a[1]) * (umin - a[0]) / (b[0] - a[0] or 1e-9)))
    pts = clip_edge(pts, lambda p: p[0] <= umax,
                    lambda a, b: (umax, a[1] + (b[1] - a[1]) * (umax - a[0]) / (b[0] - a[0] or 1e-9)))
    pts = clip_edge(pts, lambda p: p[1] >= vmin,
                    lambda a, b: (a[0] + (b[0] - a[0]) * (vmin - a[1]) / (b[1] - a[1] or 1e-9), vmin))
    pts = clip_edge(pts, lambda p: p[1] <= vmax,
                    lambda a, b: (a[0] + (b[0] - a[0]) * (vmax - a[1]) / (b[1] - a[1] or 1e-9), vmax))
    return pts


def _extrude_xy_along_z(k, poly_xy, z0, z1, mat):
    """Extrudes an (x, y) polygon from z0 to z1 with clean recalculated normals."""
    before = set(k.bm.faces)
    a = [k.bm.verts.new(P(x, y, z0)) for x, y in poly_xy]
    b = [k.bm.verts.new(P(x, y, z1)) for x, y in poly_xy]
    n = len(poly_xy)
    faces = [k.bm.faces.new(a), k.bm.faces.new(b)]
    faces += [k.bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])) for i in range(n)]
    bmesh.ops.recalc_face_normals(k.bm, faces=faces)
    k._finish(k._new_faces(before), mat)


def body(k):
    """Static frame, ribbed base skid, wire-mesh basket, cutter head, motor/gear bay, back hatch & front panel."""
    k.node('shredder_body')

    # ==================================================================
    # 1. Rubber Vibration Feet, Ribbed Cast-Iron Underside & Hazard Skid (y: 0.000..0.146)
    # ==================================================================
    for sx in (-1, 1):
        for sz in (-1, 1):
            fx, fz = sx * 0.545, sz * 0.370
            # Stepped industrial rubber foot with recessed bottom bolt counterbore
            k.lathe(
                [
                    (0.024, 0.012), (0.028, 0.000), (0.068, 0.000),
                    (0.075, 0.009), (0.073, 0.024), (0.062, 0.035),
                    (0.056, 0.041), (0.0, 0.041),
                ],
                fx, 0.0, fz, 'rubber', 24,
            )
            # Steel washer & recessed hex mounting bolt visible in BOTTOM view
            k.cyl((fx, 0.012, fz), (fx, 0.007, fz), 0.021, 'steel', 16)
            k.bolt(fx, 0.008, fz, 0.013, '-y', 'bright', washer=False)
            # Cast-iron corner mounting boss under the skid plate
            k.cyl((fx, 0.034, fz), (fx, 0.044, fz), 0.082, 'iron', 20)

    # Lower cast-iron skid flange plate (y: 0.040..0.066) with underside structural stiffening ribs!
    # Perimeter frame + cross-ribbing so BOTTOM view reveals authentic cast-iron foundry pockets instead of a blank slab
    k.box(1.304, 0.018, 0.954, 0.0, 0.057, 0.0, 'iron', 0.006)
    # Perimeter downward cast rim (y: 0.038..0.050)
    for sz in (-1, 1):
        k.box(1.288, 0.014, 0.068, 0.0, 0.045, sz * 0.436, 'iron', 0.003)
    for sx in (-1, 1):
        k.box(0.068, 0.014, 0.820, sx * 0.610, 0.045, 0.0, 'iron', 0.003)
    # Longitudinal, transverse & diagonal cast-iron underside ribs (stepped heights avoid coplanar AO artifacts!)
    k.box(1.160, 0.013, 0.052, 0.0, 0.0445, 0.0, 'iron', 0.003)
    for x in (-0.285, 0.0, 0.285):
        k.box(0.050, 0.0115, 0.810, x, 0.0458, 0.0, 'iron', 0.003)
    for sx in (-1, 1):
        k.box(0.540, 0.0095, 0.034, sx * 0.30, 0.0470, 0.0, 'iron', 0.002, turn=0.62 * sx)
        k.box(0.540, 0.0095, 0.034, sx * 0.30, 0.0476, 0.0, 'iron', 0.002, turn=-0.62 * sx)
    # Center underside circular foundry medallion boss & brass clean-out plug (BOTTOM view focal detail)
    k.cyl((0.0, 0.049, 0.0), (0.0, 0.036, 0.0), 0.118, 'iron', 28)
    k.torus(0.0, 0.037, 0.0, 0.098, 0.006, 'steel', 28, 6, 'y')
    k.cyl((0.0, 0.037, 0.0), (0.0, 0.031, 0.0), 0.038, 'brass', 6)
    k.box(0.052, 0.005, 0.010, 0.0, 0.030, 0.0, 'iron', 0.0)
    for i in range(4):
        a = TAU * (i + 0.5) / 4
        k.bolt(0.072 * math.cos(a), 0.037, 0.072 * math.sin(a), 0.009, '-y', 'steel', washer=False)

    # Top corner anchor bolts on lower skid lip
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.bolt(sx * 0.610, 0.066, sz * 0.434, 0.016, 'y', 'steel')

    # Four-sided matched inlaid 45-deg yellow-and-black hazard stripe band (y: 0.066..0.126)
    _hazard_stripes_band(k, 0.066, 0.126)

    # Upper cast-iron collar rim of the skid (y: 0.125..0.149) with perimeter fasteners on all 4 sides
    k.box(1.284, 0.024, 0.932, 0.0, 0.137, 0.0, 'iron', 0.005)
    for x in (-0.45, -0.15, 0.15, 0.45):
        for sz in (-1, 1):
            k.screw(x, 0.137, sz * 0.466 * (1 if sz > 0 else 1), 0.009, 'z' if sz > 0 else 'z')
    for x in (-0.45, -0.15, 0.15, 0.45):
        k.bolt(x, 0.137, -0.466, 0.0085, '-z', 'steel', washer=False)
    for z in (-0.26, 0.0, 0.26):
        for sx in (-1, 1):
            k.bolt(sx * 0.642, 0.137, z, 0.0085, 'x' if sx > 0 else '-x', 'steel', washer=False)

    # ==================================================================
    # 2. Lower Angle-Iron Frame, Slide Rails, Detailed Back Wall & Wire Basket (y: 0.148..0.485)
    # ==================================================================
    # Recessed steel floor pan + left/right L-section basket slide guide rails
    k.box(1.210, 0.016, 0.860, 0.0, 0.156, 0.0, 'iron', 0.003)
    for sx in (-1, 1):
        k.box(0.028, 0.024, 0.810, sx * 0.556, 0.172, 0.010, 'steel', 0.002)
        # Rear rubber basket stop bumper
        k.cyl((sx * 0.510, 0.210, -0.418), (sx * 0.510, 0.210, -0.396), 0.018, 'rubber', 12)

    # Lower rear backing plate (z = -0.430) — richly detailed for BACK view (ribs, recessed panel, bolts & vent slots!)
    k.box(1.196, 0.338, 0.018, 0.0, 0.317, -0.430, 'iron', 0.003)
    k.box(1.060, 0.256, 0.008, 0.0, 0.317, -0.438, 'black', 0.003)
    for y in (0.228, 0.406):
        k.box(1.090, 0.020, 0.014, 0.0, y, -0.441, 'steel', 0.003)
    for sx in (-1, 1):
        k.box(0.022, 0.268, 0.014, sx * 0.536, 0.317, -0.441, 'steel', 0.003)
        for y in (0.205, 0.317, 0.428):
            k.bolt(sx * 0.566, y, -0.439, 0.010, '-z', 'steel', washer=False)
    # Rear lower dust-relief vent louvers & recessed grip pocket
    pressed_louvres(k, 'z', -1, -0.270, 0.270, -0.442, 4, 0.026, 0.320, 'iron')
    pressed_louvres(k, 'z', -1, 0.270, 0.270, -0.442, 4, 0.026, 0.320, 'iron')
    for x in (-0.36, 0.0, 0.36):
        for y in (0.228, 0.406):
            k.bolt(x, y, -0.448, 0.008, '-z', 'steel', washer=False)

    # Four heavy folded olive angle-iron corner posts with top & bottom gusset bolts
    for sx in (-1, 1):
        for sz in (-1, 1):
            px, pz = sx * 0.594, sz * 0.430
            k.box(0.068, 0.340, 0.020, px - sx * 0.023, 0.317, pz, 'olive', 0.003)
            k.box(0.020, 0.340, 0.068, px, 0.317, pz - sz * 0.023, 'olive', 0.003)
            for y in (0.184, 0.317, 0.450):
                if y != 0.317 or sz > 0:
                    k.bolt(px - sx * 0.025, y, pz + sz * 0.010, 0.011, 'z' if sz > 0 else '-z', 'steel', washer=False)
                k.bolt(px + sx * 0.010, y, pz - sz * 0.025, 0.011, 'x' if sx > 0 else '-x', 'steel', washer=False)

    # Removable welded round-wire steel catch basket
    bx, bz, by0, by1 = 0.536, 0.398, 0.170, 0.466
    # Bottom sheet-steel tray lip of the removable basket
    k.box(2 * bx, 0.026, 2 * bz, 0.0, by0 + 0.005, 0.0, 'iron', 0.003)
    for y, h in ((by0 + 0.010, 0.024), (by1, 0.022)):
        k.box(2 * bx + 0.020, h, 0.020, 0.0, y, bz, 'steel', 0.003)
        k.box(2 * bx + 0.020, h, 0.018, 0.0, y, -bz, 'steel', 0.003)
        for sx in (-1, 1):
            k.box(0.020, h, 2 * bz, sx * bx, y, 0.0, 'steel', 0.003)
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.box(0.020, by1 - by0, 0.020, sx * bx, 0.5 * (by0 + by1), sz * bz, 'steel', 0.003)

    # Smooth 8-sided welded steel wire mesh (vertical inner wires tangent to horizontal outer wires — zero self-clipping!)
    wr = 0.0052
    with k.scaled_texel(0.45):
        # Vertical wires (front, left, right)
        for i in range(1, 19):
            x = -bx + 2 * bx * i / 19
            k.cyl((x, by0 + 0.018, bz - wr * 0.8), (x, by1 - 0.008, bz - wr * 0.8), wr, 'steel', 8, caps=False)
        for i in range(1, 13):
            z = -bz + 2 * bz * i / 13
            for sx in (-1, 1):
                k.cyl((sx * (bx - wr * 0.8), by0 + 0.018, z), (sx * (bx - wr * 0.8), by1 - 0.008, z),
                      wr, 'steel', 8, caps=False)
        # Horizontal wires tangent outside verticals
        for i in range(1, 7):
            y = by0 + 0.012 + (by1 - by0 - 0.016) * i / 7
            k.cyl((-bx, y, bz + wr * 0.85), (bx, y, bz + wr * 0.85), wr, 'steel', 8, caps=False)
            for sx in (-1, 1):
                k.cyl((sx * (bx + wr * 0.85), y, -bz), (sx * (bx + wr * 0.85), y, bz), wr, 'steel', 8, caps=False)

    # Machined U-shaped raw-steel pull handle with flanged mounting escutcheons & center knurled grip sleeve
    hy = 0.312
    # Crossbar backing strip welded behind handle mounts
    k.box(0.370, 0.044, 0.010, 0.0, hy, bz - 0.002, 'steel', 0.002)
    for sx in (-1, 1):
        hx = sx * 0.148
        k.box(0.042, 0.056, 0.016, hx, hy, bz + 0.012, 'steel', 0.004)
        with k.frame(hx, hy, bz + 0.020, tilt=UP):
            k.lathe([(0.018, 0.0), (0.018, 0.008), (0.014, 0.012), (0.0, 0.012)], 0, 0, 0, 'brass', 16)
        for dy in (-0.017, 0.017):
            k.bolt(hx, hy + dy, bz + 0.020, 0.0055, 'z', 'bright', washer=False)
    k.sweep(
        curve([
            (-0.148, hy, bz + 0.022),
            (-0.148, hy, bz + 0.082),
            (-0.130, hy, bz + 0.104),
            (0.0, hy, bz + 0.106),
            (0.130, hy, bz + 0.104),
            (0.148, hy, bz + 0.082),
            (0.148, hy, bz + 0.022),
        ], 28),
        0.012, 'bright', 12,
    )
    # Turned grip collar rings on the handle center
    k.cyl((-0.088, hy, bz + 0.1055), (0.088, hy, bz + 0.1055), 0.0148, 'steel', 16)
    for sx in (-1, 1):
        k.torus(sx * 0.088, hy, bz + 0.1055, 0.0152, 0.0025, 'brass', 16, 6, 'x')

    # ==================================================================
    # 3. Upper Chipped Olive Sheet-Steel Cutter Housing (y: 0.485..0.880) — Zero Overlap Cutouts!
    # ==================================================================
    # Cutout zones in top deck:
    #   - Central hopper throat & collar seat: x in [-0.332, +0.292], z in [-0.115, +0.250]
    #   - Right open motor & gear bay:         x in [+0.292, +0.606], z in [-0.115, +0.215]
    Z_BAY_BACK = -0.115
    Z_HOP_FRONT = 0.250
    Z_MOT_FRONT = 0.215
    X_LEFT_WING = -0.332
    X_BULKHEAD = 0.292

    # 3a. Full-width rear housing block (z: -0.440..-0.115)
    k.extrude(_side_profile(Z_BACK, Z_BAY_BACK), -BODY_HALF_X, BODY_HALF_X, 'olive', 0.009)
    # 3b. Full-width front fascia block ahead of hopper collar (z: +0.250..+0.440)
    k.extrude(_side_profile(Z_HOP_FRONT, Z_FRONT), -BODY_HALF_X, BODY_HALF_X, 'olive', 0.009)
    # 3c. Right-front deck bridge between motor bay front (+0.215) and front block (+0.250)
    k.extrude(_side_profile(Z_MOT_FRONT, Z_HOP_FRONT), X_BULKHEAD, BODY_HALF_X, 'olive', 0.005)
    # 3d. Left wing solid block flanking the hopper & carrying the sloped warning beacon (x: -0.606..-0.332)
    k.extrude(_side_profile(Z_BAY_BACK, Z_HOP_FRONT), -BODY_HALF_X, X_LEFT_WING, 'olive', 0.007)
    # 3e. Structural bearing bulkhead separating cutter throat from right motor/gear bay (x: +0.268..+0.308)
    k.extrude(_side_profile(Z_BAY_BACK, Z_HOP_FRONT, inset=0.004), 0.268, 0.308, 'iron', 0.004)

    # Dark cast-iron motor bed floor inside right bay (leaves open inspection well from above!)
    k.box(0.300, 0.088, 0.336, 0.456, Y_HEAD_BOT + 0.044, 0.050, 'iron', 0.003)
    k.box(0.296, 0.240, 0.012, 0.456, 0.620, Z_BAY_BACK + 0.008, 'coal', 0.0)
    k.box(0.296, 0.220, 0.012, 0.456, 0.610, Z_MOT_FRONT - 0.008, 'coal', 0.0)

    # Dark hardened-steel cutter throat chamber & lower comb stripper guides (around THROAT_CX = -0.020)
    k.box(0.014, 0.270, 0.290, X_LEFT_WING + 0.008, 0.635, THROAT_CZ, 'iron', 0.002)
    k.box(THROAT_W + 0.04, 0.250, 0.012, THROAT_CX, 0.640, Z_BAY_BACK + 0.010, 'coal', 0.0)
    k.box(THROAT_W + 0.04, 0.230, 0.012, THROAT_CX, 0.625, Z_HOP_FRONT - 0.010, 'coal', 0.0)
    # Angled discharge chute baffles guiding cut strips down into the basket
    k.box(THROAT_W + 0.02, 0.020, 0.095, THROAT_CX, 0.505, THROAT_CZ - 0.092, 'steel', 0.002, tilt=-0.34)
    k.box(THROAT_W + 0.02, 0.020, 0.095, THROAT_CX, 0.505, THROAT_CZ + 0.092, 'steel', 0.002, tilt=0.34)

    # Bronze shaft journal bushings mounted on left & right throat walls for both cutter rollers!
    for rz in (ROLLER_FRONT_Z, ROLLER_BACK_Z):
        for bx_pos, sign in ((X_LEFT_WING + 0.015, 1), (0.268, -1)):
            k.cyl((bx_pos, ROLLER_Y, rz), (bx_pos + sign * 0.018, ROLLER_Y, rz), 0.036, 'brass', 18)
            k.cyl((bx_pos, ROLLER_Y, rz), (bx_pos + sign * 0.022, ROLLER_Y, rz), 0.026, 'steel', 16)

    # Comb stripper fingers (anti-jam scraper teeth interleaved between the 20 cutter discs!)
    disc_count = 20
    disc_step = 0.0255
    disc_x0 = THROAT_CX - (disc_count - 1) * 0.5 * disc_step
    for i in range(disc_count - 1):
        gx = disc_x0 + (i + 0.5) * disc_step
        k.box(0.008, 0.018, 0.056, gx, ROLLER_Y - 0.032, ROLLER_FRONT_Z + 0.034, 'steel', 0.001, tilt=0.28)
        k.box(0.008, 0.018, 0.056, gx + 0.5 * disc_step, ROLLER_Y - 0.032, ROLLER_BACK_Z - 0.034,
              'steel', 0.001, tilt=-0.28)

    # 3f. Proud folded olive end cheeks (left & right outer skins) + full V6.1 perimeter rivet & bolt array
    cheek_prof = _side_profile(Z_BACK + 0.005, Z_FRONT - 0.005, inset=0.004)
    k.extrude(cheek_prof, -CHEEK_OUT_X, -BODY_HALF_X + 0.004, 'olive', 0.006)
    k.extrude(cheek_prof, BODY_HALF_X - 0.004, CHEEK_OUT_X, 'olive', 0.006)

    # Bottom structural collar belt separating upper cutter head from lower cage (y: 0.485..0.510)
    k.box(1.272, 0.026, 0.908, 0.0, Y_HEAD_BOT + 0.006, 0.0, 'olive', 0.005)
    # 6 evenly spaced rivets along the lower front collar belt + upper front brow rivets (exact V6.1 FRONT!)
    for i in range(6):
        rx = -0.520 + i * (1.040 / 5)
        k.screw(rx, Y_HEAD_BOT + 0.007, 0.454, 0.0095, 'z', 'steel')
        k.bolt(rx, Y_HEAD_BOT + 0.007, -0.454, 0.0085, '-z', 'steel', washer=False)
    for rx in (-0.520, -0.360, -0.180, 0.180, 0.360, 0.520):
        k.screw(rx, 0.742, Z_FRONT + 0.001, 0.0085, 'z', 'steel')
    for sx in (-1, 1):
        for ry in (0.535, 0.625, 0.718):
            k.bolt(sx * 0.584, ry, Z_FRONT + 0.003, 0.0105, 'z', 'steel', washer=False)
        for z, y in ((-0.402, 0.522), (-0.402, 0.685), (-0.402, 0.842),
                     (0.0, 0.522), (0.402, 0.522), (0.402, 0.630), (0.402, 0.722)):
            k.bolt(sx * CHEEK_OUT_X, y, z, 0.0105, 'x' if sx > 0 else '-x', 'steel', washer=False)

    # ==================================================================
    # 4. Upper Rear Housing Details (BACK View: Service Hatch, Louvers, Brass Spec Plate, Ground Lug & Cord Clamp)
    # ==================================================================
    # Recessed bolted inspection hatch in the center of the upper back wall
    k.box(0.560, 0.250, 0.012, -0.030, 0.688, Z_BACK - 0.004, 'olive', 0.004)
    k.box(0.528, 0.218, 0.006, -0.030, 0.688, Z_BACK - 0.009, 'grey', 0.003)
    for dx in (-0.242, 0.0, 0.242):
        for dy in (-0.092, 0.092):
            k.bolt(-0.030 + dx, 0.688 + dy, Z_BACK - 0.011, 0.0095, '-z', 'steel', washer=True)
    # Pressed rear cooling louver banks flanking the inspection hatch
    pressed_louvres(k, 'z', -1, -0.455, 0.615, Z_BACK - 0.001, 5, 0.030, 0.195, 'olive')
    pressed_louvres(k, 'z', -1, 0.435, 0.635, Z_BACK - 0.001, 4, 0.030, 0.195, 'olive')
    # Etched brass central-bank asset & electrical specification plate on the rear hatch (`turn=math.pi` faces -Z!)
    with k.frame(-0.030, 0.688, Z_BACK - 0.013, turn=math.pi):
        k.box(0.360, 0.136, 0.005, 0.0, 0.0, 0.0, 'brass', 0.0015)
        k.box(0.338, 0.114, 0.0025, 0.0, 0.0, 0.003, 'black', 0.0)
        k.text('BCRA  INSTRUMENT  DIV.', 0.021, 0.0, 0.034, 0.005, 'brass', 0.0010)
        k.text('SHREDDER  MODEL  IR-46', 0.024, 0.0, 0.001, 0.005, 'letters', 0.0011)
        k.text('220 V ~ 50 HZ   0.75 HP', 0.019, 0.0, -0.033, 0.005, 'brass', 0.0010)
        for sx in (-1, 1):
            for sy in (-1, 1):
                k.screw(sx * 0.160, sy * 0.049, 0.0035, 0.0055, 'z', 'brass')
    # Brass earth/grounding stud with knurled nut & fuse cap on lower-left rear
    k.cyl((-0.460, 0.548, Z_BACK), (-0.460, 0.548, Z_BACK - 0.034), 0.016, 'brass', 14)
    k.bolt(-0.460, 0.548, Z_BACK - 0.032, 0.013, '-z', 'brass', washer=True)
    with k.frame(-0.375, 0.548, Z_BACK - 0.002, tilt=-UP):
        k.lathe([(0.024, 0.0), (0.024, 0.008), (0.018, 0.012), (0.017, 0.030), (0.0, 0.030)], 0, 0, 0, 'bakelite', 16)
        k.box(0.022, 0.003, 0.005, 0.0, 0.031, 0.0, 'brass', 0.0)

    # ==================================================================
    # 5. Recessed Coaxial Direct-Drive Motor, Meshing Gear Train & Right Cheek End-Bell
    # ==================================================================
    # Brass/steel framed open motor-bay rim on the sloped right deck (matches V6.1 TOP view!)
    for z, w_z in ((Z_BAY_BACK - 0.006, 0.020), (Z_MOT_FRONT + 0.006, 0.020)):
        k.box(0.312, 0.016, w_z, 0.452, roof_y(z) + 0.003, z, 'steel', 0.003)
    k.box(0.020, 0.016, Z_MOT_FRONT - Z_BAY_BACK + 0.032, 0.598,
          0.5 * (roof_y(Z_BAY_BACK) + roof_y(Z_MOT_FRONT)) + 0.004,
          0.5 * (Z_BAY_BACK + Z_MOT_FRONT), 'steel', 0.003, tilt=DECK_TILT * 0.65)

    # Twin cast-iron cradle straps & mounting bolts clamping the motor stator
    for mx in (0.468, 0.562):
        k.box(0.024, 0.056, 0.214, mx, 0.580, MOTOR_Z, 'iron', 0.003)
        for sz in (-1, 1):
            k.bolt(mx, 0.608, MOTOR_Z + sz * 0.088, 0.0085, 'y', 'steel', washer=True)

    # Heavy cylindrical cast-iron motor stator (x: 0.442..0.600) with 18 deep axial cooling fins
    k.cyl((0.442, MOTOR_Y, MOTOR_Z), (0.602, MOTOR_Y, MOTOR_Z), 0.092, 'iron', 32)
    for i in range(18):
        a = TAU * i / 18
        cy = MOTOR_Y + 0.094 * math.sin(a)
        cz = MOTOR_Z + 0.094 * math.cos(a)
        with k.frame(0.522, cy, cz, tilt=-a):
            k.box(0.142, 0.0065, 0.019, 0.0, 0.0, 0.0, 'steel', 0.001)
    # Top brass lubrication cup on motor bearing nose (tucked neatly below front deck sightline)
    k.cyl((0.432, MOTOR_Y + 0.078, MOTOR_Z), (0.432, MOTOR_Y + 0.096, MOTOR_Z), 0.010, 'brass', 12)
    k.cyl((0.432, MOTOR_Y + 0.094, MOTOR_Z), (0.432, MOTOR_Y + 0.101, MOTOR_Z), 0.014, 'brass', 12)

    # Motor inward nose cone, bolted brass flange coupling & counter-rotating spur gear train!
    # Explains mechanically how 1 coaxial motor drives BOTH counter-rotating cutter shafts:
    # Motor shaft (at MOTOR_Y, MOTOR_Z) -> Drive Pinion -> Meshing Back-Roller Gear <-> Front-Roller Gear!
    k.cyl((0.416, MOTOR_Y, MOTOR_Z), (0.444, MOTOR_Y, MOTOR_Z), 0.086, 'steel', 28, 0.064)
    k.cyl((0.320, MOTOR_Y, MOTOR_Z), (0.420, MOTOR_Y, MOTOR_Z), 0.024, 'bright', 18)
    # Bolted shaft coupling flange (x: 0.378..0.404)
    k.cyl((0.378, MOTOR_Y, MOTOR_Z), (0.404, MOTOR_Y, MOTOR_Z), 0.046, 'steel', 22)
    for i in range(6):
        a = TAU * i / 6
        k.bolt(0.378, MOTOR_Y + 0.032 * math.sin(a), MOTOR_Z + 0.032 * math.cos(a),
               0.0055, '-x', 'brass', washer=False)
    # Meshing hardened-steel spur gear train on x = 0.336 inside the open inspection bay (clearly visible from TOP!)
    spur_gear(k, 0.354, MOTOR_Y, MOTOR_Z, 0.024, 0.052, 14, 'steel', 'brass', phase=0.0)
    spur_gear(k, 0.332, ROLLER_Y, ROLLER_BACK_Z, 0.026, 0.046, 13, 'bright', 'brass', phase=0.12)
    spur_gear(k, 0.332, ROLLER_Y, ROLLER_FRONT_Z, 0.026, 0.046, 13, 'bright', 'brass', phase=0.36)
    for rz in (ROLLER_BACK_Z, ROLLER_FRONT_Z):
        k.cyl((0.268, ROLLER_Y, rz), (0.352, ROLLER_Y, rz), 0.018, 'bright', 14)

    # Flush stepped ventilated cast-iron motor end-bell on RIGHT outer cheek (+X)
    with k.frame(CHEEK_OUT_X, MOTOR_Y, MOTOR_Z, lean=UP):
        k.lathe(
            [
                (0.132, 0.000), (0.132, 0.012), (0.122, 0.018),
                (0.106, 0.020), (0.098, 0.035), (0.084, 0.043),
                (0.040, 0.045), (0.035, 0.053), (0.0, 0.053),
            ],
            0.0, 0.0, 0.0, 'iron', 36,
        )
        k.torus(0.0, 0.013, 0.0, 0.120, 0.005, 'steel', 32, 6)
        # 8 perimeter hex bolts on end-bell flange
        for i in range(8):
            a = TAU * (i + 0.5) / 8
            k.bolt(0.116 * math.cos(a), 0.013, 0.116 * math.sin(a), 0.0078, 'y', 'steel', washer=False)
        # 16 crisp radial ventilation slots + brass center shaft cap
        for i in range(16):
            a = TAU * i / 16
            k.box(0.038, 0.005, 0.0068, 0.062 * math.cos(a), 0.042, 0.062 * math.sin(a), 'coal', 0.0, turn=-a)
        k.lathe([(0.024, 0.050), (0.024, 0.058), (0.018, 0.062), (0.0, 0.062)], 0.0, 0.0, 0.0, 'brass', 20)
        k.screw(0.0, 0.062, 0.0, 0.007, 'y', 'steel')

    # Rear-exiting hex brass cable gland, ribbed rubber strain-relief boot & neatly clamped power cord!
    # Stays strictly behind the right cheek & hugs the rear corner down to y = 0.018 (ZERO floating or foot clipping!)
    gx = CHEEK_OUT_X + 0.014
    gy = MOTOR_Y - 0.006
    k.cyl((gx, gy, MOTOR_Z - 0.106), (gx, gy, MOTOR_Z - 0.146), 0.024, 'brass', 6)
    k.cyl((gx, gy, MOTOR_Z - 0.144), (gx, gy, MOTOR_Z - 0.168), 0.021, 'steel', 14, 0.018)
    for b_i in range(4):
        bz0 = MOTOR_Z - 0.168 - b_i * 0.012
        k.torus(gx, gy, bz0, 0.015 - b_i * 0.0012, 0.004, 'rubber', 14, 5, 'z')
    # Cord routes cleanly around the upper-rear right corner through a rear P-clip into a brass-collared base inlet socket
    # (100% self-contained desktop footprint: zero dangling tail in Front/Top/Bottom views, crisp closed-loop routing in Right/Back!)
    cord_pts = [
        (gx, gy, MOTOR_Z - 0.210),
        (gx + 0.003, gy - 0.016, -0.345),
        (0.578, 0.608, -0.466),
        (0.516, 0.455, -0.474),
        (0.502, 0.295, -0.474),
        (0.492, 0.185, -0.472),
        (0.470, 0.138, -0.452),
    ]
    k.wire(cord_pts, 0.0155, 'rubber', 10, 34)
    # Steel P-clip cable clamp bolted to the rear frame holding the cord taut & tidy
    k.torus(0.506, 0.340, -0.473, 0.019, 0.0045, 'steel', 16, 5, 'y')
    k.box(0.036, 0.022, 0.010, 0.532, 0.340, -0.448, 'steel', 0.002)
    k.bolt(0.538, 0.340, -0.453, 0.0065, '-z', 'steel', washer=False)
    # Rear lower power-inlet junction gland seated cleanly into the upper skid collar
    k.cyl((0.470, 0.138, -0.435), (0.470, 0.138, -0.466), 0.026, 'brass', 6)
    k.cyl((0.470, 0.138, -0.462), (0.470, 0.148, -0.476), 0.020, 'bakelite', 14, 0.017)

    # Right cheek forward cooling louvers & framed triangular `!` hazard plate (lower-rear corner, unobstructed!)
    pressed_louvres(k, 'x', 1, CHEEK_OUT_X, 0.562, 0.280, 5, 0.027, 0.185, 'olive')
    tri_plate = [(-0.320, 0.634), (-0.382, 0.526), (-0.258, 0.526)]
    tri_red = [(-0.320, 0.626), (-0.374, 0.532), (-0.266, 0.532)]
    tri_wht = [(-0.320, 0.606), (-0.356, 0.543), (-0.284, 0.543)]
    k.extrude(tri_plate, CHEEK_OUT_X, CHEEK_OUT_X + 0.003, 'steel', 0.001)
    k.extrude(tri_red, CHEEK_OUT_X + 0.0025, CHEEK_OUT_X + 0.0055, 'red')
    k.extrude(tri_wht, CHEEK_OUT_X + 0.005, CHEEK_OUT_X + 0.0075, 'white')
    k.box(0.003, 0.035, 0.010, CHEEK_OUT_X + 0.0085, 0.580, -0.320, 'coal', 0.0)
    k.cyl((CHEEK_OUT_X + 0.007, 0.551, -0.320), (CHEEK_OUT_X + 0.010, 0.551, -0.320), 0.006, 'coal', 10)

    # ==================================================================
    # 6. Machined Left Cheek Bearing Flange, Pressed Louvers & `No. 46` Brass Plate (-X)
    # ==================================================================
    with k.frame(-CHEEK_OUT_X, MOTOR_Y, MOTOR_Z, lean=-UP):
        # Stepped machined cast-iron bearing housing with recessed seal groove & 6 hex bolts
        k.lathe(
            [
                (0.112, 0.000), (0.112, 0.013), (0.098, 0.018),
                (0.068, 0.018), (0.064, 0.032), (0.056, 0.036),
                (0.044, 0.036), (0.044, 0.028), (0.0, 0.028),
            ],
            0.0, 0.0, 0.0, 'iron', 32,
        )
        k.torus(0.0, 0.014, 0.0, 0.102, 0.0045, 'steel', 28, 6)
        for i in range(6):
            a = TAU * i / 6
            k.bolt(0.084 * math.cos(a), 0.014, 0.084 * math.sin(a), 0.008, 'y', 'steel', washer=True)
        # Hex brass center lubrication plug with oil hole
        k.cyl((0.0, 0.026, 0.0), (0.0, 0.044, 0.0), 0.034, 'brass', 20)
        k.cyl((0.0, 0.042, 0.0), (0.0, 0.052, 0.0), 0.022, 'brass', 6)
        k.cyl((0.0, 0.050, 0.0), (0.0, 0.053, 0.0), 0.006, 'coal', 10)

    pressed_louvres(k, 'x', -1, -CHEEK_OUT_X, 0.625, -0.262, 5, 0.029, 0.210, 'olive')
    # Recessed steel frame + riveted brass `No. 46` serial plate on lower-front left cheek
    k.box(0.004, 0.082, 0.204, -CHEEK_OUT_X - 0.002, 0.562, 0.252, 'iron', 0.001)
    k.box(0.006, 0.070, 0.190, -CHEEK_OUT_X - 0.0045, 0.562, 0.252, 'brass', 0.0015)
    k.text('No. 46', 0.040, -CHEEK_OUT_X - 0.008, 0.562, 0.252, 'coal', 0.0014, turn=-UP)
    for dz in (-0.078, 0.078):
        k.screw(-CHEEK_OUT_X - 0.0075, 0.562, 0.252 + dz, 0.006, 'x', 'steel')

    # ==================================================================
    # 7. Sloped Top-Left Caged Crimson Warning Beacon (Deck-Normal Aligned, Zero Collar Overlap!)
    # ==================================================================
    with k.frame(BEACON_X, BEACON_Y, BEACON_Z, tilt=DECK_TILT):
        # Rubber sealing gasket + stepped turned steel flange base + 6 perimeter hex screws
        k.cyl((0.0, -0.008, 0.0), (0.0, 0.005, 0.0), 0.082, 'rubber', 28)
        k.lathe(
            [
                (0.080, 0.004), (0.080, 0.022), (0.072, 0.030),
                (0.066, 0.034), (0.064, 0.044), (0.0, 0.044),
            ],
            0.0, 0.0, 0.0, 'steel', 28,
        )
        for i in range(6):
            a = TAU * (i + 0.5) / 6
            k.screw(0.072 * math.cos(a), 0.023, 0.072 * math.sin(a), 0.0048, 'y', 'iron')
        k.torus(0.0, 0.040, 0.0, 0.067, 0.0065, 'iron', 28, 6)
        # Smoothly curved 4-rib heavy wire guard cage + 2 horizontal rings + top welded boss cap
        for i in range(4):
            a = TAU * (i + 0.5) / 4
            c, s = math.cos(a), math.sin(a)
            rib_pts = curve([
                (0.066 * c, 0.040, 0.066 * s),
                (0.069 * c, 0.095, 0.069 * s),
                (0.063 * c, 0.148, 0.063 * s),
                (0.042 * c, 0.184, 0.042 * s),
                (0.012 * c, 0.200, 0.012 * s),
            ], 20)
            k.sweep(rib_pts, 0.0052, 'steel', 8)
        k.torus(0.0, 0.104, 0.0, 0.068, 0.0046, 'steel', 28, 6)
        k.torus(0.0, 0.160, 0.0, 0.056, 0.0044, 'steel', 26, 6)
        k.lathe([(0.018, 0.196), (0.016, 0.204), (0.0, 0.207)], 0.0, 0.0, 0.0, 'steel', 16)

    # ==================================================================
    # 8. Deck-Aligned Flared Brushed-Steel Feed Hopper, Flush Collar & U-Guard Rail (V6.1 Exact!)
    # ==================================================================
    # Sits flush into the continuous sloped deck (z in [-0.145..+0.440]) with ZERO air gap under the front apron!
    hop_cy = roof_y(THROAT_CZ)
    with k.frame(THROAT_CX, hop_cy, THROAT_CZ, tilt=DECK_TILT):
        # 8a. One-piece riveted yellow-ochre `KEEP HANDS CLEAR` collar frame seated flush into the sloped deck
        col_hw, col_bz, col_fz = 0.334, -0.182, 0.196
        in_hw, in_bz, in_fz = 0.270, -0.128, 0.112
        k.box(2 * col_hw, 0.020, col_fz - in_fz, 0.0, 0.005, 0.5 * (col_fz + in_fz), 'marking', 0.003)
        k.box(2 * col_hw, 0.020, in_bz - col_bz, 0.0, 0.005, 0.5 * (col_bz + in_bz), 'marking', 0.003)
        for sx in (-1, 1):
            k.box(col_hw - in_hw, 0.020, in_fz - in_bz + 0.004,
                  sx * 0.5 * (col_hw + in_hw), 0.005, 0.5 * (in_fz + in_bz), 'marking', 0.003)
            for rz in (col_bz + 0.024, 0.0, col_fz - 0.026):
                k.screw(sx * (col_hw - 0.024), 0.015, rz, 0.0075, 'y', 'steel')
        # Rubber sealing gasket hugging the hopper throat base
        k.box(2 * in_hw + 0.016, 0.012, 0.014, 0.0, 0.012, in_fz + 0.004, 'rubber', 0.002)
        k.box(2 * in_hw + 0.016, 0.012, 0.014, 0.0, 0.012, in_bz - 0.004, 'rubber', 0.002)
        for sx in (-1, 1):
            k.box(0.014, 0.012, in_fz - in_bz + 0.016, sx * (in_hw + 0.004), 0.012, 0.5 * (in_fz + in_bz),
                  'rubber', 0.002)
        # Bold, crisp `KEEP HANDS CLEAR` lettering on the sloped front collar apron
        k.text('KEEP HANDS CLEAR', 0.041, 0.0, 0.0155, 0.5 * (col_fz + in_fz) + 0.004,
               'coal', 0.0018, tilt=-UP)

        # 8b. Flared brushed-steel feed hopper: tall flared rear & side cheeks with rolled steel rim,
        # paired with a low Recessed Front Feed Sill so the gleaming serrated cutter teeth show clearly
        # behind the U-shaped guard rail in FRONT, HERO and Close-Up views (exact V6.1 FRONT + SIDE match!)
        bx0, tz0, tx0 = 0.262, -0.122, 0.106
        bx1, tz1, tx1 = 0.292, -0.154, 0.132
        wt = 0.012
        hy0, hy_top, hy_front = -0.020, 0.146, 0.025

        # Flared rear wall (full height hy0 -> hy_top)
        before = set(k.bm.faces)
        rb_i = [k.bm.verts.new(P(-bx0, hy0, tz0)), k.bm.verts.new(P(bx0, hy0, tz0))]
        rt_i = [k.bm.verts.new(P(-bx1, hy_top, tz1)), k.bm.verts.new(P(bx1, hy_top, tz1))]
        rb_o = [k.bm.verts.new(P(-bx0 - wt, hy0, tz0 - wt)), k.bm.verts.new(P(bx0 + wt, hy0, tz0 - wt))]
        rt_o = [k.bm.verts.new(P(-bx1 - wt, hy_top, tz1 - wt)), k.bm.verts.new(P(bx1 + wt, hy_top, tz1 - wt))]
        hfaces = [
            k.bm.faces.new((rb_i[0], rt_i[0], rt_i[1], rb_i[1])),
            k.bm.faces.new((rb_o[1], rt_o[1], rt_o[0], rb_o[0])),
            k.bm.faces.new((rt_i[0], rt_o[0], rt_o[1], rt_i[1])),
            k.bm.faces.new((rb_o[0], rb_i[0], rb_i[1], rb_o[1])),
        ]
        # Low front feed threshold wall (hy0 -> hy_front, exposing serrated cutter teeth above!)
        fx1 = bx0 + (bx1 - bx0) * ((hy_front - hy0) / (hy_top - hy0))
        fz1 = tx0 + (tx1 - tx0) * ((hy_front - hy0) / (hy_top - hy0))
        fb_i = [k.bm.verts.new(P(-bx0, hy0, tx0)), k.bm.verts.new(P(bx0, hy0, tx0))]
        ft_i = [k.bm.verts.new(P(-fx1, hy_front, fz1)), k.bm.verts.new(P(fx1, hy_front, fz1))]
        fb_o = [k.bm.verts.new(P(-bx0 - wt, hy0, tx0 + wt)), k.bm.verts.new(P(bx0 + wt, hy0, tx0 + wt))]
        ft_o = [k.bm.verts.new(P(-fx1 - wt, hy_front, fz1 + wt)), k.bm.verts.new(P(fx1 + wt, hy_front, fz1 + wt))]
        hfaces += [
            k.bm.faces.new((fb_i[1], ft_i[1], ft_i[0], fb_i[0])),
            k.bm.faces.new((fb_o[0], ft_o[0], ft_o[1], fb_o[1])),
            k.bm.faces.new((ft_i[1], ft_o[1], ft_o[0], ft_i[0])),
            k.bm.faces.new((fb_o[1], fb_i[1], fb_i[0], fb_o[0])),
        ]
        # Left & right flared side cheeks (full deck-parallel top edge from tz1 to tx1, stepping down smoothly at front lip)
        for sx in (-1, 1):
            si = [
                k.bm.verts.new(P(sx * bx0, hy0, tz0)),
                k.bm.verts.new(P(sx * bx1, hy_top, tz1)),
                k.bm.verts.new(P(sx * bx1, hy_top, tx1 - 0.014)),
                k.bm.verts.new(P(sx * fx1, hy_front, fz1)),
                k.bm.verts.new(P(sx * bx0, hy0, tx0)),
            ]
            so = [
                k.bm.verts.new(P(sx * (bx0 + wt), hy0, tz0 - wt)),
                k.bm.verts.new(P(sx * (bx1 + wt), hy_top, tz1 - wt)),
                k.bm.verts.new(P(sx * (bx1 + wt), hy_top, tx1 - 0.014)),
                k.bm.verts.new(P(sx * (fx1 + wt), hy_front, fz1 + wt)),
                k.bm.verts.new(P(sx * (bx0 + wt), hy0, tx0 + wt)),
            ]
            hfaces.append(k.bm.faces.new(si if sx > 0 else si[::-1]))
            hfaces.append(k.bm.faces.new(so[::-1] if sx > 0 else so))
            for idx_e in range(len(si)):
                nxt_e = (idx_e + 1) % len(si)
                quad_e = (si[idx_e], so[idx_e], so[nxt_e], si[nxt_e])
                hfaces.append(k.bm.faces.new(quad_e if sx > 0 else quad_e[::-1]))
        bmesh.ops.recalc_face_normals(k.bm, faces=hfaces)
        k._finish(k._new_faces(before), 'steel')

        # Continuous rolled bright-steel top rim hugging the flared hopper walls tightly (extra anchor points prevent corner bow!)
        rx_f, ry_f, rz_f = fx1 + 0.006, hy_front + 0.002, fz1 + 0.005
        rx_t, ry_t, rz_mf, rz_b = bx1 + 0.006, hy_top + 0.002, tx1 - 0.014, tz1 - 0.006
        k.sweep(
            curve([
                (-rx_f, ry_f, rz_f),
                (-0.5 * (rx_f + rx_t), 0.5 * (ry_f + ry_t), 0.5 * (rz_f + rz_mf)),
                (-rx_t, ry_t, rz_mf),
                (-rx_t, ry_t, 0.5 * (rz_mf + rz_b)),
                (-rx_t, ry_t, rz_b + 0.012),
                (-rx_t + 0.012, ry_t, rz_b),
                (0.0, ry_t, rz_b),
                (rx_t - 0.012, ry_t, rz_b),
                (rx_t, ry_t, rz_b + 0.012),
                (rx_t, ry_t, 0.5 * (rz_mf + rz_b)),
                (rx_t, ry_t, rz_mf),
                (0.5 * (rx_f + rx_t), 0.5 * (ry_f + ry_t), 0.5 * (rz_f + rz_mf)),
                (rx_f, ry_f, rz_f),
            ], 56),
            0.0092, 'bright', 12,
        )
        # Brass anti-wear card-feed sill plate along the low front threshold lip
        k.box(2 * fx1 + 0.010, 0.011, 0.020, 0.0, hy_front + 0.002, fz1 + 0.005, 'brass', 0.002)

        # 8c. Bent U-bar polished anti-finger safety guard rail seated in machined collar bosses (exact V6.1!)
        gx_span = bx1 - 0.004
        gz_rail = tx1 + 0.036
        gy_rail = 0.096
        for sx in (-1, 1):
            k.lathe(
                [(0.020, 0.014), (0.020, 0.028), (0.015, 0.036), (0.0, 0.036)],
                sx * gx_span, 0.0, gz_rail, 'steel', 18,
            )
        k.sweep(
            curve([
                (-gx_span, 0.030, gz_rail),
                (-gx_span, gy_rail - 0.014, gz_rail),
                (-gx_span + 0.018, gy_rail, gz_rail),
                (0.0, gy_rail, gz_rail),
                (gx_span - 0.018, gy_rail, gz_rail),
                (gx_span, gy_rail - 0.014, gz_rail),
                (gx_span, 0.030, gz_rail),
            ], 28),
            0.0095, 'bright', 12,
        )

    # Top-rear deck cooling vents & heavy corner hex bolts (matches V6.1 TOP view!)
    for vx in (-0.125, 0.105):
        pressed_louvres(k, 'z', 1, vx, Y_ROOF_BACK - 0.002, -0.285, 1, 0.01, 0.01, 'olive') if False else None
        for i in range(4):
            vz = -0.372 + i * 0.045
            k.box(0.168, 0.006, 0.018, vx, Y_ROOF_BACK + 0.0005, vz, 'coal', 0.0)
            k.box(0.172, 0.0055, 0.016, vx, Y_ROOF_BACK + 0.0055, vz + 0.007, 'olive', 0.001, tilt=0.52)
    for bx_top in (-0.548, 0.548):
        for bz_top in (-0.392, -0.178):
            k.bolt(bx_top, Y_ROOF_BACK, bz_top, 0.013, 'y', 'steel', washer=True)

    # ==================================================================
    # 9. Front Matte-Black Instrument Panel, `SHREDDER` Nameplate & 3D Odometer Bezel (z = +0.440)
    # ==================================================================
    k.box(1.104, 0.208, 0.016, 0.0, 0.620, Z_FRONT + 0.004, 'black', 0.004)
    for y in (0.517, 0.723):
        k.box(1.122, 0.015, 0.022, 0.0, y, Z_FRONT + 0.008, 'steel', 0.003)
    for sx in (-1, 1):
        k.box(0.015, 0.220, 0.022, sx * 0.554, 0.620, Z_FRONT + 0.008, 'steel', 0.003)
        for y in (0.538, 0.702):
            k.screw(sx * 0.528, y, Z_FRONT + 0.013, 0.0085, 'z', 'steel')
    for mx in (-0.012,):
        for y in (0.536, 0.704):
            k.screw(mx, y, Z_FRONT + 0.013, 0.007, 'z', 'brass')

    # 9a. Left half: Double-beveled brushed-steel `SHREDDER` nameplate with 4 corner rivets
    nx_plate, ny_plate = -0.278, 0.620
    k.box(0.444, 0.142, 0.013, nx_plate, ny_plate, Z_FRONT + 0.015, 'steel', 0.004)
    k.box(0.422, 0.122, 0.006, nx_plate, ny_plate, Z_FRONT + 0.022, 'bright', 0.002)
    for dx in (-0.194, 0.194):
        for dy in (-0.047, 0.047):
            k.screw(nx_plate + dx, ny_plate + dy, Z_FRONT + 0.025, 0.0075, 'z', 'iron')
    k.text('SHREDDER', 0.066, nx_plate, ny_plate, Z_FRONT + 0.0255, 'coal', 0.0025)

    # 9b. Right half: Machined-steel 2-bay odometer bezel with recessed drum housing & 3D center `/` divider bridge!
    cx, cy, cw, ch = 0.274, 0.620, 0.436, 0.148
    k.box(cw, 0.020, 0.024, cx, cy + ch * 0.5 - 0.010, Z_FRONT + 0.018, 'steel', 0.003)
    k.box(cw, 0.020, 0.024, cx, cy - ch * 0.5 + 0.010, Z_FRONT + 0.018, 'steel', 0.003)
    for sx in (-1, 1):
        k.box(0.026, ch, 0.024, cx + sx * (cw * 0.5 - 0.013), cy, Z_FRONT + 0.018, 'steel', 0.003)
        for sy in (-1, 1):
            k.screw(cx + sx * (cw * 0.5 - 0.013), cy + sy * (ch * 0.5 - 0.015), Z_FRONT + 0.030, 0.0065, 'z', 'bright')
    # Deep recessed charcoal drum pocket + thin vertical drum-slot separator fins
    k.box(cw - 0.046, ch - 0.036, 0.010, cx, cy, Z_FRONT + 0.010, 'coal', 0.0)
    # 3D machined center divider pillar carrying a real raised bright-steel `/` slash bar (`lean=0.40` tilts in XY plane!)
    k.box(0.048, ch - 0.032, 0.020, cx, cy, Z_FRONT + 0.018, 'steel', 0.002)
    k.box(0.0095, 0.084, 0.0055, cx, cy, Z_FRONT + 0.029, 'bright', 0.0015, lean=0.40)
    # Thin dark inter-digit drum hairlines inside left & right drum bays
    for sub_x in (cx - 0.104, cx + 0.104):
        k.box(0.006, ch - 0.036, 0.015, sub_x, cy, Z_FRONT + 0.017, 'iron', 0.0)


def roller(k, name, z, interleave_shift=0.0, tooth_dir=1):
    """High-density hardened-steel interleaved rotary cutter shaft (20 hooked-tooth cutter discs + spacer rings)."""
    k.node(name, (0.0, ROLLER_Y, z))
    disc_count = 20
    disc_step = 0.0255
    x_start = THROAT_CX - (disc_count - 1) * 0.5 * disc_step + interleave_shift
    with k.frame(0.0, ROLLER_Y, z):
        # Hex-keyed central alloy drive arbor + precision spacer barrel
        k.cyl((THROAT_X0 - 0.015, 0.0, 0.0), (THROAT_X1 + 0.022, 0.0, 0.0), 0.024, 'iron', 18)
        for i in range(disc_count):
            x = x_start + i * disc_step
            if x < THROAT_X0 + 0.010 or x > THROAT_X1 - 0.010:
                continue
            # Hardened ground-steel cutter disc with chamfered shoulders
            k.cyl((x - 0.0062, 0.0, 0.0), (x - 0.0048, 0.0, 0.0), 0.044, 'steel', 22, 0.050)
            k.cyl((x - 0.0048, 0.0, 0.0), (x + 0.0048, 0.0, 0.0), 0.050, 'bright', 22)
            k.cyl((x + 0.0048, 0.0, 0.0), (x + 0.0062, 0.0, 0.0), 0.050, 'steel', 22, 0.044)
            # 10 helical-staggered hooked gullet teeth per cutter disc (compact texel weight keeps 2048 atlas ultra-sharp)
            teeth = 10
            phase = (i * 0.37) % TAU
            with k.scaled_texel(0.45):
                for t in range(teeth):
                    a = TAU * t / teeth + phase
                    with k.frame(x, 0.0495 * math.sin(a), 0.0495 * math.cos(a), tilt=-a):
                        k.box(0.0088, 0.0085, 0.0135, 0.0, 0.0, 0.002, 'bright', 0.0, tilt=tooth_dir * 0.38)


def scraps(k):
    """Lush, multi-layered bed of 210 curled shredded archival paper/card strips + 30 freshly sliced hanging ribbons."""
    k.node('shredder_scraps', (0.0, 0.170, 0.0))
    r = random.Random(1946)
    # Low shadowed inner core buried deep at the bottom so only crisp individual ribbons show through the wire mesh!
    k.wrap(
        6, 20,
        lambda t, a: (
            (0.385 - 0.03 * t) * (1.0 - 0.86 * t * t) * math.cos(a),
            0.178 + 0.052 * (1.0 - (1.0 - t) ** 2) + 0.008 * math.sin(5 * a + 3 * t),
            (0.255 - 0.02 * t) * (1.0 - 0.86 * t * t) * math.sin(a),
        ),
        'folder', top=True,
    )
    mats = ('paper', 'typed', 'till', 'paper', 'typed', 'red', 'folder', 'till', 'paper', 'typed', 'notes', 'paper')
    with k.scaled_texel(0.55):
        # 210 curled, twisted shredded cardstock ribbons filling the lower & mid catch basket evenly across all views
        for i in range(210):
            band = i % 6
            if band in (0, 1):
                # Behind front mesh
                px = r.uniform(-0.47, 0.47)
                pz = r.uniform(0.14, 0.335)
            elif band == 2:
                # Behind left mesh
                px = -r.uniform(0.30, 0.475)
                pz = r.uniform(-0.33, 0.33)
            elif band == 3:
                # Behind right mesh
                px = r.uniform(0.30, 0.475)
                pz = r.uniform(-0.33, 0.33)
            else:
                # Rich central & upper mound directly beneath the cutter throat
                px = r.uniform(-0.45, 0.45)
                pz = r.uniform(-0.31, 0.32)
            mound = 1.0 - 0.28 * (px / 0.50) ** 2 - 0.22 * (pz / 0.38) ** 2
            py = 0.186 + r.uniform(0.0, 0.168) * max(0.35, mound)
            length = r.uniform(0.115, 0.205)
            width = r.uniform(0.014, 0.023)
            curl = r.uniform(0.018, 0.044)
            wave_z = r.uniform(-0.018, 0.018)
            yaw = r.uniform(0, TAU)
            tilt = r.uniform(-0.42, 0.42)
            lean = r.uniform(-0.36, 0.36)
            mat = mats[i % len(mats)]
            with k.frame(px, py, pz, turn=yaw, tilt=tilt, lean=lean):
                k.sheet(
                    5, 1,
                    lambda u, v, L=length, W=width, C=curl, WZ=wave_z: (
                        (u - 0.5) * L,
                        C * math.sin(u * math.pi * 1.15) + (v - 0.5) * 0.007,
                        (v - 0.5) * W + WZ * math.sin(u * TAU),
                    ),
                    mat,
                )

        # 32 freshly sliced paper & crimson-card ribbons dangling clearly from the discharge slit into the basket
        for i in range(32):
            hx = -0.340 + i * (0.680 / 31) + r.uniform(-0.003, 0.003)
            hz = 0.145 + r.uniform(-0.075, 0.095)
            drop = r.uniform(0.145, 0.255)
            w = r.uniform(0.015, 0.022)
            sway = r.uniform(-0.028, 0.028)
            curl_z = r.uniform(0.015, 0.034) * (1 if i % 2 == 0 else -1)
            mat = ('till', 'typed', 'paper', 'till', 'red', 'typed')[i % 6]
            k.sheet(
                1, 5,
                lambda u, v, hx=hx, hz=hz, drop=drop, w=w, sway=sway, cz=curl_z: (
                    hx + (u - 0.5) * w + sway * (1.0 - v) ** 1.8,
                    0.486 - drop * (1.0 - v),
                    hz + cz * math.sin((1.0 - v) * math.pi * 1.1),
                ),
                mat,
            )


def live_parts(k):
    """Parts lit or dynamically drawn by Shredder3D.tsx (excluded from static texture bake)."""
    # 1. Sloped Fresnel-ribbed crimson glass beacon dome (`shredder_lamp`)
    # Note: origin is at (BEACON_X, BEACON_Y, BEACON_Z) matching Shredder3D.tsx BEACON_ORIGIN
    k.node('shredder_lamp', (BEACON_X, BEACON_Y, BEACON_Z), live=True)
    with k.frame(BEACON_X, BEACON_Y, BEACON_Z, tilt=DECK_TILT):
        dome_prof = [(0.057, 0.040)]
        # Stepped Fresnel lens ribs along the dome wall for authentic optical detail
        for r_i in range(6):
            y_lo = 0.044 + r_i * 0.017
            y_hi = y_lo + 0.015
            rad = 0.057 - r_i * 0.0022
            dome_prof.extend([(rad + 0.0024, y_lo + 0.005), (rad, y_hi)])
        dome_prof.extend([(0.036, 0.165), (0.018, 0.180), (0.0004, 0.184)])
        k.lathe(dome_prof, 0.0, 0.0, 0.0, 'live_red', 28)

    # 2. 3D cylindrically curved odometer drum readout (`shredder_counter`)
    # Maps `whole` UV [0..1] x [0..1] smoothly across a convex curved drum surface sitting inside the machined bezel!
    k.node('shredder_counter', live=True)
    cx, cy = 0.274, 0.620
    x0, x1 = cx - 0.193, cx + 0.193
    y0, y1 = cy - 0.054, cy + 0.054
    z_base = Z_FRONT + 0.0175
    z_bulge = 0.0085
    rows = 10
    before = set(k.bm.faces)
    layer = k.bm.loops.layers.uv.get('whole') or k.bm.loops.layers.uv.new('whole')
    ring_verts = []
    for r_i in range(rows + 1):
        v = r_i / rows
        yy = y0 + (y1 - y0) * v
        zz = z_base + z_bulge * math.sin(v * math.pi)
        ring_verts.append((k.bm.verts.new(P(x0, yy, zz)), k.bm.verts.new(P(x1, yy, zz)), v))
    for r_i in range(rows):
        vl0, vr0, v0 = ring_verts[r_i]
        vl1, vr1, v1 = ring_verts[r_i + 1]
        f = k.bm.faces.new((vl0, vr0, vr1, vl1))
        for loop, uv in zip(f.loops, ((0.0, v0), (1.0, v0), (1.0, v1), (0.0, v1))):
            loop[layer].uv = uv
    k._finish(k._new_faces(before), 'live', smooth=True)


def shredder(k):
    body(k)
    roller(k, 'shredder_roller_front', ROLLER_FRONT_Z, interleave_shift=-0.0064, tooth_dir=-1)
    roller(k, 'shredder_roller_back', ROLLER_BACK_Z, interleave_shift=0.0064, tooth_dir=1)
    scraps(k)
    live_parts(k)


SHREDDER = {'shredder': shredder}
VIEWS = {
    'shredder': {
        'front': ((0.0, 0.56, 3.05), (0.0, 0.50, 0.0), 30),
        'hero': ((-1.55, 1.48, 2.35), (0.0, 0.48, 0.0), 32),
        'left': ((-3.05, 0.62, 0.02), (0.0, 0.50, 0.0), 30),
        'right': ((3.05, 0.62, 0.02), (0.0, 0.50, 0.0), 30),
        'back': ((0.0, 0.56, -3.05), (0.0, 0.50, 0.0), 30),
        'top': ((0.0, 3.25, 0.04), (0.0, 0.50, 0.0), 28),
    },
}
SIGHTS = {
    '': [
        (-0.55, 0.45, 0.72),
        (0.10, 0.35, 0.93),
        (0.0, 0.92, 0.38),
        (0.60, 0.40, 0.68),
        (0.0, 0.35, -0.93),
    ],
}
