"""Mix, grade and cut the pictures of build_site_pictures.py: the room of the title and of the main menu.
Everything that is read, the case files too, is photographed by build_held_things.py and cut by cut_held_things.py.

    python scripts/cut_site_pictures.py <folder with the passes> public/assets/site        (needs numpy, Pillow and ffmpeg)
    ... --look <file.jpg>       only a contact sheet of the finished pictures

Writes the pictures, and to src/data/sitePictures.json where the page has to put the cut-outs. The grade is the one of the
opening film and of the table: bone and maroon, only red keeps its colour. Grain is added by the page, over everything it shows.
"""
import json
import os
import shutil
import subprocess
import sys

import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
LOOK = sys.argv[sys.argv.index('--look') + 1] if '--look' in sys.argv else None

# How much of each light is in each picture of the room (two-stage underground-vault lighting)
ROOM = {
    # Before entering: solemn top spotlight illuminates ONLY the high-wall carved gold inscription + dealer red beacon;
    # desktop & room periphery stay steeped in deep underground-vault shadow.
    'dark': {'plaque': 1.00, 'small': 0.90, 'main': 0.030, 'red': 0.04},
    # After entering: plaque light stays on while 3 directional industrial spots illuminate the 3 desktop items & enamel plates.
    'lit': {'plaque': 1.06, 'small': 0.88, 'main': 1.05, 'red': 0.12},
}
SPOT = 1.35
# A thread of tungsten that is only just warm glows red
EMBER = np.array((1.30, 0.62, 0.24), np.float32)


def _find_blender():
    for candidate in (os.environ.get('BLENDER_BIN'), shutil.which('blender'), r'D:\建模软件\Blender\blender.exe'):
        if candidate and os.path.isfile(candidate):
            return candidate
    return None


def size_of(path):
    probe = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True)
    return tuple(map(int, probe.stdout.strip().split(',')[:2]))


def read(path):
    npy_cache = path + '.npy'
    if os.path.exists(npy_cache):
        return np.load(npy_cache)
    if shutil.which('ffmpeg') and shutil.which('ffprobe'):
        w, h = size_of(path)
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', '-'], capture_output=True, check=True).stdout
        g, b, r = np.frombuffer(raw, np.float32).reshape(3, h, w)
        return np.nan_to_num(np.stack([r, g, b], -1))
    blender = _find_blender()
    if not blender:
        raise RuntimeError('Neither ffmpeg/ffprobe nor Blender found to decode EXR: ' + path)
    code = (
        "import bpy, numpy as np, sys; "
        "p = sys.argv[-1]; "
        "img = bpy.data.images.load(p); "
        "img.colorspace_settings.name = 'Non-Color'; "
        "w, h = img.size; "
        "px = np.empty(w * h * 4, dtype=np.float32); "
        "img.pixels.foreach_get(px); "
        "arr = np.nan_to_num(px.reshape(h, w, 4)[::-1, :, :3]); "
        "np.save(p + '.npy', arr)"
    )
    subprocess.run([blender, '-b', '--factory-startup', '--python-expr', code, '--', path], check=True)
    return np.load(npy_cache)


def smear(a, radius):
    """Gaussian blur, one axis after the other"""
    offsets = np.arange(-int(3 * radius), int(3 * radius) + 1)
    weights = np.exp(-0.5 * (offsets / radius) ** 2)
    weights /= weights.sum()
    for axis in (0, 1):
        n = a.shape[axis]
        a = sum(w * np.take(a, np.clip(np.arange(n) + o, 0, n - 1), axis) for o, w in zip(offsets, weights))
    return a.astype(np.float32)


def resized(a, w, h):
    planes = [Image.fromarray(np.ascontiguousarray(a[..., c], np.float32)).resize((w, h), Image.BICUBIC) for c in range(a.shape[2])]
    return np.stack([np.asarray(p, np.float32) for p in planes], -1)


def beacon_glow(hot):
    """Restrained halo strictly for self-emissive point beacons (threshold > 2.2), never hazing surfaces or type."""
    if float(hot.max()) <= 1e-4:
        return np.zeros_like(hot)
    h, w = hot.shape[:2]
    small = resized(hot, w // 4, h // 4)
    unit = h / 4 / 100
    glow = 0.055 * smear(small, 0.6 * unit) + 0.030 * smear(small, 2.2 * unit)
    return resized(glow, w, h)


def grade(lin):
    h, w = lin.shape[:2]
    # Remove full-image haze bloom: keep paper, text, and carved gold razor-sharp; only emissive beacons get tiny halo
    lin = np.clip(lin + beacon_glow(np.clip(lin - 2.2, 0, 12)), 0, None)
    lum = (lin * (0.30, 0.56, 0.14)).sum(-1, keepdims=True)
    top = lin.max(-1, keepdims=True) + 1e-5
    red = np.clip((lin[..., :1] - 1.9 * lin[..., 1:2]) / top, 0, 1)
    # Slightly richer natural saturation for antique gold & crimson linen while keeping moody archival restraint
    lin = lum + (lin - lum) * (0.82 + 0.28 * red)
    t = np.clip(lum / 0.55, 0, 1)
    lin = lin * ((1 - t) * np.array((0.95, 0.98, 1.03), np.float32) + t * np.array((1.03, 0.99, 0.93), np.float32))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    radius = np.sqrt(((xx / w - 0.5) * 1.10) ** 2 + (yy / h - 0.5) ** 2) * 2
    lin = lin * (1 - 0.34 * np.clip(radius - 0.48, 0, 1) ** 1.7)[..., None]
    x = lin * 0.92
    # Film toe: deep underground shadows darken cleanly without muddy red tint
    x = x * x / (x + 0.008)
    x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)
    x = np.clip(x, 0, 1) ** (1 / 2.2)
    return x + (np.array((0.007, 0.009, 0.012), np.float32) * (1 - x))


def save(a, path, quality=92, alpha=None):
    rgb = np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)
    if alpha is not None:
        rgb = np.dstack([rgb, np.clip(alpha * 255 + 0.5, 0, 255).astype(np.uint8)])
    Image.fromarray(rgb).save(path, 'WEBP', quality=quality, method=6, alpha_quality=95)
    print(os.path.basename(path), rgb.shape[1], 'x', rgb.shape[0], round(os.path.getsize(path) / 1024), 'KB')


def room(name='room'):
    lights = {}
    for light in ('plaque', 'sign', 'small', 'main', 'red', 'manual', 'dossiers', 'dealer'):
        path = os.path.join(SRC, f'{name}_{light}.exr')
        if os.path.exists(path):
            lights[light] = read(path)
    made = {}
    for picture, mix in ROOM.items():
        made[picture] = grade(sum(lights[k] * v for k, v in mix.items() if k in lights))
    base = sum(lights[k] * v for k, v in ROOM['lit'].items() if k in lights)
    for thing in ('manual', 'dossiers', 'dealer'):
        if thing in lights:
            made[thing] = grade(base + lights[thing] * SPOT)
    return made


def ramp(v, lo, hi):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


# Soft horizontal isolation ranges (in fraction of full image width) so adjacent hero objects never catch stray spill on hover
ISOLATE_X = {
    'manual':   (None, (0.386, 0.408)),
    'dossiers': ((0.365, 0.388), (0.612, 0.635)),
    'dealer':   ((0.592, 0.614), None),
}


def lit_part(spot, lit, thing=None):
    """What a spotlight changes in the picture, as a sharp cut-out with clean soft edges (half-res mask, full-res RGB)."""
    h, w = lit.shape[:2]
    unit = h / 100
    diff = np.abs(spot - lit).max(-1, keepdims=True)
    half = resized(diff, w // 2, h // 2)
    change = smear(half, 0.55 * unit / 2)
    alpha = resized(ramp(change, 0.012, 0.055), w, h)[..., 0].clip(0, 1)
    if thing in ISOLATE_X:
        left_cut, right_cut = ISOLATE_X[thing]
        xn = (np.arange(w, dtype=np.float32) + 0.5) / w
        if left_cut is not None:
            alpha = alpha * ramp(xn, left_cut[0], left_cut[1])[None, :]
        if right_cut is not None:
            alpha = alpha * (1.0 - ramp(xn, right_cut[0], right_cut[1]))[None, :]
    rows, columns = np.where(alpha.max(1) > 0.01)[0], np.where(alpha.max(0) > 0.01)[0]
    x0, x1, y0, y1 = columns[0], columns[-1] + 1, rows[0], rows[-1] + 1
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    edge = np.minimum(np.where(x0 > 0, xx - x0, 1e9), np.where(x1 < w, x1 - 1 - xx, 1e9))
    edge = np.minimum(edge, np.minimum(np.where(y0 > 0, yy - y0, 1e9), np.where(y1 < h, y1 - 1 - yy, 1e9)))
    return spot[y0:y1, x0:x1], alpha[y0:y1, x0:x1] * ramp(edge, 0, 2.2 * unit), (int(x0), int(y0), int(x1 - x0), int(y1 - y0))


def in_units(window, size):
    """Left, top, width and height in hundredths of the picture's height, from its centre"""
    (x, y, w, h), (full_w, full_h) = window, size
    k = 100 / full_h
    return [round(v, 3) for v in ((x - full_w / 2) * k, (y - full_h / 2) * k, w * k, h * k)]


def contact_sheet(pictures, path):
    for k, p in pictures.items():
        print(k, 'mean %.1f p50 %.1f p95 %.1f' % (p.mean() * 255, np.percentile(p, 50) * 255, np.percentile(p, 95) * 255))
    rows = [Image.fromarray(np.clip(p * 255 + 0.5, 0, 255).astype(np.uint8)) for p in pictures.values()]
    w, h = rows[0].size
    sheet = Image.new('RGB', (w, (h + 6) * len(rows)))
    for i, r in enumerate(rows):
        sheet.paste(r, (0, i * (h + 6)))
    sheet.save(path, quality=92)
    print(path, sheet.size)


def write_places(places):
    """Where the page puts the pictures: src/data/sitePictures.json"""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'data', 'sitePictures.json')
    with open(path, 'w') as f:
        f.write('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(places[k])}' for k in sorted(places)) + '\n}\n')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    pictures = room()
    if LOOK:
        contact_sheet(pictures, LOOK)
    else:
        save(pictures['dark'], os.path.join(OUT, 'room_dark.webp'), 92)
        save(pictures['lit'], os.path.join(OUT, 'room_lit.webp'), 92)
        size, places = pictures['lit'].shape[1::-1], {}
        for thing in ('manual', 'dossiers', 'dealer'):
            rgb, alpha, window = lit_part(pictures[thing], pictures['lit'], thing)
            save(rgb, os.path.join(OUT, f'room_{thing}.webp'), 92, alpha)
            places[f'room_{thing}'] = {'window': in_units(window, size)}
        write_places(places)
