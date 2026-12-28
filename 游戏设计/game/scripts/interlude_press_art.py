"""
Titles and pictures for the eight interlude newspapers.

The papers are fictional and say so on the page: El Correo de EKON (Argentina), EKON-Zeitung
(Germany) and The EKON Courier (Zimbabwe). Titles are set in system type. The pictures are the
game's own card illustrations from `public/assets/art`, printed through a coarse newspaper screen.
No scan, photograph or logotype of a real newspaper, agency or archive is used.
"""
from __future__ import annotations

import os
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ART_DIR = os.path.join(SCRIPT_DIR, '..', 'public', 'assets', 'art')
WORK_DIR = os.environ.get('EKON_INTERLUDE_WORK', os.path.join(tempfile.gettempdir(), 'ekon_interludes'))

SYSTEM_FONTS = '/System/Library/Fonts/Supplemental/'
TITLE_FACES = {
    'correo': (SYSTEM_FONTS + 'Bodoni 72.ttc', 2, 0),
    'zeitung': (SYSTEM_FONTS + 'Luminari.ttf', 0, 3),
    'courier': (SYSTEM_FONTS + 'Baskerville.ttc', 1, 0),
}
TITLES = {
    'correo': 'El Correo de EKON',
    'zeitung': 'EKON-Zeitung',
    'courier': 'The EKON Courier',
}

INK = (14, 14, 14)
INK_BLACK = (*INK, 255)
INK_BODY = (22, 22, 22, 255)
INK_MID = (52, 52, 52, 255)


def title_image(paper: str, target_w: int, max_h: int) -> Image.Image:
    """The paper's title as black ink on a clear ground, as wide as target_w or as high as max_h."""
    path, index, stroke = TITLE_FACES[paper]
    face = ImageFont.truetype(path, 400, index=index)
    x0, y0, x1, y1 = face.getbbox(TITLES[paper], stroke_width=stroke)
    im = Image.new('L', (x1 - x0 + 8, y1 - y0 + 8), 0)
    ImageDraw.Draw(im).text((4 - x0, 4 - y0), TITLES[paper], font=face, fill=255, stroke_width=stroke)
    scale = min(target_w / im.width, max_h / im.height)
    im = im.resize((int(round(im.width * scale)), int(round(im.height * scale))), Image.LANCZOS)
    out = Image.new('RGBA', im.size, (*INK, 0))
    out.putalpha(im)
    return out


def draw_game_masthead(
    canvas: Image.Image,
    draw: ImageDraw.ImageDraw,
    paper: str,
    motto: str,
    sub_zh: str,
    well_w: int = 960,
) -> tuple[int, int]:
    """Set the title between two pairs of rules, with a motto and the Chinese name; returns (x0, x1)."""
    page_w = canvas.width
    x0, x1 = (page_w - well_w) // 2, (page_w + well_w) // 2
    top, foot = 74, 262
    draw.rectangle((x0 + 14, top, x1 - 14, top + 6), fill=INK_BLACK)
    draw.line((x0 + 14, top + 12, x1 - 14, top + 12), fill=INK_BLACK, width=2)

    title = title_image(paper, well_w - 40, 128)
    canvas.alpha_composite(title, ((page_w - title.width) // 2, (top + 14 + foot - title.height) // 2))

    draw.line((x0 + 14, foot, x1 - 14, foot), fill=INK_BLACK, width=2)
    draw.rectangle((x0 + 14, foot + 6, x1 - 14, foot + 11), fill=INK_BLACK)
    motto_f = ImageFont.truetype(SYSTEM_FONTS + 'Times New Roman Bold.ttf', 23)
    draw.text(((page_w - draw.textlength(motto, font=motto_f)) / 2, foot + 28), motto, font=motto_f, fill=INK_MID)
    sub_f = ImageFont.truetype(SYSTEM_FONTS + 'Songti.ttc', 26, index=1)
    draw.text(((page_w - draw.textlength(sub_zh, font=sub_f)) / 2, foot + 66), sub_zh, font=sub_f, fill=INK_BODY)
    return x0, x1


def newsprint(gray: Image.Image, pitch: float = 6.4) -> Image.Image:
    """Print a grey picture as black dots of growing size on a 45 degree screen, over a faint tone."""
    g = ImageOps.autocontrast(gray.convert('L'), cutoff=(1.0, 1.0))
    g = ImageEnhance.Sharpness(ImageEnhance.Contrast(g).enhance(1.10)).enhance(1.5)
    tone = 1.0 - (np.asarray(g, dtype=np.float32) / 255.0) ** 0.80
    yy, xx = np.mgrid[0:g.height, 0:g.width].astype(np.float32)
    k = 2 * np.pi * 0.70711 / pitch
    screen = 0.5 + 0.25 * (np.cos((xx + yy) * k) + np.cos((xx - yy) * k))
    dots = np.clip((tone * 1.06 - screen) * 3.4 + 0.5, 0.0, 1.0)
    ink = np.clip(0.58 * dots + 0.40 * tone, 0.0, 0.95)
    out = np.zeros((g.height, g.width, 4), dtype=np.uint8)
    out[..., :3] = INK
    out[..., 3] = (ink * 255.0 + 0.5).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def illustration(card: str, box_w: int, box_h: int, focus_x: float = 0.5, focus_y: float = 0.5) -> Image.Image:
    """A card illustration cropped to the box around (focus_x, focus_y) and printed as newsprint."""
    im = Image.open(os.path.join(ART_DIR, f'art_{card}.webp')).convert('L')
    want = box_w / box_h
    if im.width / im.height > want:
        w = int(round(im.height * want))
        x = int(round((im.width - w) * focus_x))
        im = im.crop((x, 0, x + w, im.height))
    else:
        h = int(round(im.width / want))
        y = int(round((im.height - h) * focus_y))
        im = im.crop((0, y, im.width, y + h))
    im = im.resize((box_w, box_h), Image.BICUBIC).filter(ImageFilter.UnsharpMask(radius=3, percent=110, threshold=0))
    return newsprint(im)
