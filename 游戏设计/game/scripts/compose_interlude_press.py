"""
Reusable monochrome rotary-press historical newspaper compositor for EKON
inter-stage interludes (Argentina S1->S2, S2->S3, S3->S4; Zimbabwe S1->S2, S2->S3).

Follows the user-approved monochrome press standard from `compose_ar_s1_s2_news.py`:
  - 100% pure monochrome black rotary ink + coarse Ben-Day halftone grey tint screens ONLY
    (zero red, blue, or colored ink anywhere on the broadsheet)
  - Authentic period masthead, ears, folio bar, bilingual kicker, monumental Chinese headline,
    original-language headline, 2-line subhead deck, archival B&W rotary halftone photograph,
    2-subcolumn lead reportage with boxed reversed-out Drop Cap, right-column executive summary
    box with 5 solid-black bullets + authentic period quote, full-width contemporaneous market
    quotations band, 3 lower journalistic dispatches each opening with an oversized unboxed Drop Cap,
    and authentic publisher folio footer.
  - Zero game meta-labels, zero anachronisms, zero missing glyphs, zero overflow, zero widow lines.
  - Reuses the tactile newsprint base textures from `interlude_ar_s1_s2/` and generates matching
    pure dark-charcoal/cream enamel `btn_plate.png` switch plates for Blender 3D rendering.

Usage:
  /Users/zzn/.gemini/antigravity/plugin_data/cad/venv/bin/python \
    游戏设计/game/scripts/compose_interlude_press.py [--only ar_s2_s3 ...]
"""
from __future__ import annotations

import argparse
import dataclasses
import os
import shutil
import sys
from typing import Callable

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCRIPT_DIR)
import surface_kit as sk  # noqa: E402

W, H = 2400, 3200
F = np.float32

DEFAULT_SCRATCH_ROOT = '/Users/zzn/.gemini/antigravity/brain/1fdf3577-213d-448f-9865-ae6f073e4525/scratch'
DEFAULT_BASE_DIR = os.path.join(DEFAULT_SCRATCH_ROOT, 'interlude_ar_s1_s2')
DEFAULT_REF_DIR = os.path.join(DEFAULT_SCRATCH_ROOT, 'ref_archives')
DEFAULT_OUT_ROOT = os.path.join(DEFAULT_SCRATCH_ROOT, 'interludes')

FONT_SONGTI = '/System/Library/Fonts/Supplemental/Songti.ttc'
FONT_DIN_COND = '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf'
FONT_TIMES_BOLD = '/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf'
FONT_TIMES_REG = '/System/Library/Fonts/Supplemental/Times New Roman.ttf'
FONT_GEORGIA_ITALIC = '/System/Library/Fonts/Supplemental/Georgia Italic.ttf'
FONT_BODONI_72 = '/System/Library/Fonts/Supplemental/Bodoni 72.ttc'

# Strictly monochrome rotary newsprint ink palette (zero red/blue/colored ink)
INK_BLACK = (14, 14, 14, 255)      # Deep lead-type headlines, rules & drop caps
INK_BODY = (22, 22, 22, 255)       # Main body copy & captions
INK_MID = (52, 52, 52, 255)        # Subheads, datelines, hairline rules
INK_GREY = (76, 76, 76, 255)       # Continuation lines & folio metadata
INK_REV = (232, 224, 206, 255)     # Reversed-out paper knockouts inside black bars

BASE_REUSE_FILES = [
    'paper_blank.png',
    'paper_height.png',
    'paper_albedo.json',
    'paper_under.png',
    'paper_under_height.png',
    'paper_under.json',
    'felt.png',
    'felt_height.png',
    'felt.json',
    'dossier_slip.png',
    'dossier_slip_height.png',
    'dossier_slip.json',
]


# =============================================================================
# Font & Glyph Verification Helpers
# =============================================================================
def font(path: str, size: int, index: int = 0) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size, index=index)


def song_black(size: int) -> ImageFont.FreeTypeFont:
    return font(FONT_SONGTI, size, 0)


def song_bold(size: int) -> ImageFont.FreeTypeFont:
    return font(FONT_SONGTI, size, 1)


def song_reg(size: int) -> ImageFont.FreeTypeFont:
    return font(FONT_SONGTI, size, 6)


def bodoni_bold(size: int) -> ImageFont.FreeTypeFont:
    return font(FONT_BODONI_72, size, 2)


def check_font_glyphs(fnt: ImageFont.FreeTypeFont, text: str, label: str) -> None:
    """Verify every non-whitespace glyph exists in the given font (catches tofu boxes)."""
    notdef = np.asarray(fnt.getmask('\uffff'), dtype=np.uint8)
    missing: list[str] = []
    for ch in set(text):
        if ch.isspace() or ch == '\u3000':
            continue
        m = np.asarray(fnt.getmask(ch), dtype=np.uint8)
        if m.size == 0:
            missing.append(ch)
        elif m.shape == notdef.shape and notdef.size > 0 and np.array_equal(m, notdef):
            missing.append(ch)
    if missing:
        raise ValueError(f'[GLYPH MISSING] in {label} ({fnt.path}): {missing!r}')


def draw_text_checked(
    draw: ImageDraw.ImageDraw,
    pos: tuple[float, float],
    text: str,
    fnt: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int, int],
    label: str = '',
) -> None:
    check_font_glyphs(fnt, text, label or text[:18])
    draw.text(pos, text, font=fnt, fill=fill)


def draw_mixed_centered(
    draw: ImageDraw.ImageDraw,
    cx: float,
    y: float,
    runs: list[tuple[str, ImageFont.FreeTypeFont, tuple[int, int, int, int], float]],
    label: str = 'mixed',
) -> float:
    """Render mixed-font horizontal runs centered around cx."""
    total_w = 0.0
    widths: list[float] = []
    for txt, fnt, _, _ in runs:
        check_font_glyphs(fnt, txt, f'{label}:{txt[:16]}')
        w = draw.textlength(txt, font=fnt)
        widths.append(w)
        total_w += w
    x = cx - total_w / 2.0
    for (txt, fnt, fill, dy), w in zip(runs, widths):
        draw.text((x, y + dy), txt, font=fnt, fill=fill)
        x += w
    return total_w


# =============================================================================
# Rotary Halftone, Tokenization, Line Wrapping & Drop Cap Typesetting
# =============================================================================
def fill_halftone_box(
    canvas: Image.Image,
    box: tuple[int, int, int, int],
    density: float = 0.11,
    pitch: float = 5.5,
) -> None:
    """Coarse newspaper Ben-Day halftone grey tint screen (pure black dots, zero color)."""
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    if bw <= 0 or bh <= 0:
        return
    yy, xx = np.mgrid[0:bh, 0:bw].astype(np.float32)
    u = (xx * 0.7071 + yy * 0.7071) / pitch
    v = (-xx * 0.7071 + yy * 0.7071) / pitch
    dots = 0.5 + 0.5 * np.sin(2 * np.pi * u) * np.sin(2 * np.pi * v)
    alpha = np.clip((dots - (1.0 - density * 3.0)) * 2.2, 0.0, 1.0) * (density * 2.15)
    rgba = np.zeros((bh, bw, 4), dtype=np.uint8)
    rgba[..., 0] = INK_BLACK[0]
    rgba[..., 1] = INK_BLACK[1]
    rgba[..., 2] = INK_BLACK[2]
    rgba[..., 3] = np.clip(alpha * 255.0 + 0.5, 0, 255).astype(np.uint8)
    canvas.alpha_composite(Image.fromarray(rgba, 'RGBA'), (x0, y0))


OPEN_PUNCT = '“‘（《「('
CLOSE_PUNCT = '，。；：、！？）》」”’·%.,;:!?)"'


def tokenize_cjk(text: str) -> list[str]:
    """
    Tokenize CJK by character while keeping Latin/accented words, numbers,
    and opening/closing punctuation glued properly so lines never break mid-word
    or strand opening quotes at line-end.
    """
    raw: list[str] = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        is_latin_word = (ord(ch) < 0x0250) and (ch.isalnum() or ch in ".%,+-/'’$–—")
        if is_latin_word:
            j = i + 1
            while j < n and (ord(text[j]) < 0x0250) and (text[j].isalnum() or text[j] in ".%,+-/'’$–—"):
                j += 1
            while j < n and text[j] in ',.;:!?)"”’%':
                j += 1
            raw.append(text[i:j])
            i = j
        else:
            raw.append(ch)
            i += 1

    # Glue opening quotes/parens to the immediately following token
    merged: list[str] = []
    idx = 0
    while idx < len(raw):
        tok = raw[idx]
        if tok in OPEN_PUNCT and idx + 1 < len(raw):
            merged.append(tok + raw[idx + 1])
            idx += 2
        else:
            merged.append(tok)
            idx += 1
    return merged


def wrap_variable_width(
    draw: ImageDraw.ImageDraw,
    text: str,
    fnt: ImageFont.FreeTypeFont,
    widths_per_line: list[int],
    default_w: int,
) -> list[str]:
    """Wraps a paragraph where initial lines can be narrower (for drop-cap indentation)."""
    tokens = tokenize_cjk(text)
    lines: list[str] = []
    cur = ''
    for tok in tokens:
        line_idx = len(lines)
        max_w = widths_per_line[line_idx] if line_idx < len(widths_per_line) else default_w
        cand = cur + tok
        if cur and draw.textlength(cand, font=fnt) > max_w:
            if len(tok) == 1 and tok in CLOSE_PUNCT:
                cur = cand
                continue
            lines.append(cur.rstrip())
            cur = tok.lstrip()
        else:
            cur = cand
    if cur:
        lines.append(cur.rstrip())
    return lines


def check_no_widow(lines: list[str], label: str) -> None:
    """Ensure multi-line paragraphs do not end with a 1-character widow (ignoring trailing punctuation)."""
    if len(lines) < 2:
        return
    last_clean = ''.join(ch for ch in lines[-1].strip() if ch not in CLOSE_PUNCT and not ch.isspace())
    if len(last_clean) <= 1:
        raise ValueError(f'[WIDOW LINE] in {label}: last line {lines[-1]!r} (full lines={len(lines)})')


def draw_wrapped(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    text: str,
    fnt: ImageFont.FreeTypeFont,
    max_w: int,
    fill: tuple[int, int, int, int],
    line_step: int,
    align: str = 'left',
    indent_first: str = '',
    para_gap: int = 8,
    check_widow: bool = False,
    label: str = 'wrapped',
) -> int:
    check_font_glyphs(fnt, text, f'{label}:{text[:18]}')
    cy = y
    paras = text.split('\n')
    for idx, para in enumerate(paras):
        if not para:
            cy += line_step // 2
            continue
        if idx > 0:
            cy += para_gap
        p_txt = indent_first + para
        lines = wrap_variable_width(draw, p_txt, fnt, [], max_w)
        if check_widow:
            check_no_widow(lines, f'{label}[p{idx}]')
        for ln in lines:
            lw = draw.textlength(ln, font=fnt)
            if align == 'center':
                lx = x + (max_w - lw) / 2
            elif align == 'right':
                lx = x + max_w - lw
            else:
                lx = x
            draw.text((lx, cy), ln, font=fnt, fill=fill)
            cy += line_step
    return cy


def draw_drop_cap_article(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    col_w: int,
    paragraphs: list[str],
    body_font: ImageFont.FreeTypeFont,
    line_step: int,
    drop_lines: int = 3,
    boxed_drop: bool = False,
    para_gap: int = 10,
    label: str = 'article',
) -> int:
    """
    Typesets authentic newspaper reportage opening with an oversized Drop Cap (大字开头).
    First character of paragraph 0 sits flush-left spanning `drop_lines` text rows.
    """
    if not paragraphs:
        return y

    for idx, p in enumerate(paragraphs):
        check_font_glyphs(body_font, p, f'{label}_p{idx}:{p[:16]}')

    first_para = paragraphs[0]
    drop_char = first_para[0]
    rest_first = first_para[1:]

    box_h = drop_lines * line_step - 8
    drop_size = int(box_h * (0.80 if boxed_drop else 0.94))
    drop_f = song_black(drop_size)
    check_font_glyphs(drop_f, drop_char, f'{label}_drop:{drop_char}')
    bbox = draw.textbbox((0, 0), drop_char, font=drop_f)
    cw, ch = bbox[2] - bbox[0], bbox[3] - bbox[1]

    if boxed_drop:
        box_w = box_h
        draw.rectangle((x, y + 3, x + box_w, y + 3 + box_h), fill=INK_BLACK)
        draw.text(
            (x + (box_w - cw) / 2 - bbox[0], y + 3 + (box_h - ch) / 2 - bbox[1]),
            drop_char,
            font=drop_f,
            fill=INK_REV,
        )
        indent_px = box_w + 14
    else:
        box_w = max(cw + 8, int(box_h * 0.96))
        draw.text(
            (x + (box_w - cw) / 2 - bbox[0], y + 2 + (box_h - ch) / 2 - bbox[1]),
            drop_char,
            font=drop_f,
            fill=INK_BLACK,
        )
        indent_px = box_w + 12

    narrow_w = col_w - indent_px
    lines = wrap_variable_width(draw, rest_first, body_font, [narrow_w] * drop_lines, col_w)
    check_no_widow(lines, f'{label}[p0]')

    cy = y
    for idx, ln in enumerate(lines):
        lx = x + indent_px if idx < drop_lines else x
        draw.text((lx, cy), ln, font=body_font, fill=INK_BODY)
        cy += line_step

    cy = max(cy, y + drop_lines * line_step)
    for idx, para in enumerate(paragraphs[1:], start=1):
        cy += para_gap
        cy = draw_wrapped(
            draw,
            x,
            cy,
            para,
            body_font,
            col_w,
            INK_BODY,
            line_step,
            indent_first='　　',
            para_gap=para_gap,
            check_widow=True,
            label=f'{label}[p{idx}]',
        )
    return cy


# =============================================================================
# Masthead & Archival Halftone Photo Processors (100% Pure Black Ink)
# =============================================================================
def extract_red_masthead_as_black(
    src_path: str,
    crop_box: tuple[int, int, int, int],
    target_w: int,
) -> Image.Image:
    """
    Extract red contemporary Clarín logotype on white paper cleanly into pure black rotary ink.
    Uses min(G, B) so deep crimson red becomes 100% opaque black ink with crisp anti-aliased edges.
    """
    im = Image.open(src_path).convert('RGB')
    crop = im.crop(crop_box)
    arr = np.asarray(crop, dtype=np.float32) / 255.0
    gb = np.minimum(arr[..., 1], arr[..., 2])
    # Suppress tiny white border fringes cleanly
    ink_alpha = np.clip((0.88 - gb) / 0.56, 0.0, 1.0)
    ink_alpha = np.where(ink_alpha < 0.14, 0.0, ink_alpha)

    rgba = np.zeros((*gb.shape, 4), dtype=np.uint8)
    rgba[..., 0] = INK_BLACK[0]
    rgba[..., 1] = INK_BLACK[1]
    rgba[..., 2] = INK_BLACK[2]
    rgba[..., 3] = np.clip(ink_alpha * 255.0 + 0.5, 0, 255).astype(np.uint8)

    out = Image.fromarray(rgba, 'RGBA')
    aspect = out.height / out.width
    return out.resize((target_w, int(round(target_w * aspect))), Image.LANCZOS)


def to_rotary_halftone_rgba(
    gray_img: Image.Image,
    contrast: float = 1.16,
    sharpness: float = 1.25,
    cutoff: tuple[float, float] = (1.5, 1.0),
    pitch: float = 3.4,
    screen_amt: float = 0.07,
) -> Image.Image:
    """Convert a grayscale archival photograph into authentic pure-black rotary newsprint halftone RGBA."""
    g = ImageOps.autocontrast(gray_img.convert('L'), cutoff=cutoff)
    g = ImageEnhance.Contrast(g).enhance(contrast)
    g = ImageEnhance.Sharpness(g).enhance(sharpness)

    box_w, box_h = g.size
    lum = np.asarray(g, dtype=np.float32) / 255.0
    yy, xx = np.mgrid[0:box_h, 0:box_w].astype(np.float32)
    u = (xx * 0.7071 + yy * 0.7071) / pitch
    v = (-xx * 0.7071 + yy * 0.7071) / pitch
    screen = 0.5 + 0.5 * np.sin(2 * np.pi * u) * np.sin(2 * np.pi * v)
    lum = np.clip(lum * (1.0 - screen_amt) + (screen - 0.5) * screen_amt, 0.0, 1.0)

    ink_density = np.clip((0.97 - lum) / 0.91, 0.0, 1.0) ** 0.95 * 0.94
    rgba = np.zeros((box_h, box_w, 4), dtype=np.uint8)
    rgba[..., 0] = INK_BLACK[0]
    rgba[..., 1] = INK_BLACK[1]
    rgba[..., 2] = INK_BLACK[2]
    rgba[..., 3] = np.clip(ink_density * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, 'RGBA')


def cover_crop(im: Image.Image, box_w: int, box_h: int, focus_y: float = 0.5, focus_x: float = 0.5) -> Image.Image:
    """Aspect-preserving cover crop centered on (focus_x, focus_y) in [0, 1]."""
    src_ar = im.width / im.height
    dst_ar = box_w / box_h
    if src_ar > dst_ar:
        new_w = int(round(im.height * dst_ar))
        max_dx = im.width - new_w
        dx = int(round(max_dx * focus_x))
        im = im.crop((dx, 0, dx + new_w, im.height))
    else:
        new_h = int(round(im.width / dst_ar))
        max_dy = im.height - new_h
        dy = int(round(max_dy * focus_y))
        im = im.crop((0, dy, im.width, dy + new_h))
    return im.resize((box_w, box_h), Image.LANCZOS)


def photo_ar_2007(ref_dir: str, box_w: int, box_h: int) -> Image.Image:
    """Ministry of Economy Buenos Aires facade, cropped cleanly on lettering + colonnade (zero modern car)."""
    im = Image.open(os.path.join(ref_dir, 'ar_2007_economia.jpg')).convert('L')
    # Crop out the modern sedan at bottom-right and upper AC units while framing 'MINISTERIO DE ECONOMIA'
    crop = im.crop((0, 210, 1280, 792))
    crop = cover_crop(crop, box_w, box_h, focus_x=0.45, focus_y=0.50)
    return to_rotary_halftone_rgba(crop, contrast=1.18, sharpness=1.30, cutoff=(1.0, 1.0))


def photo_ar_2023(ref_dir: str, box_w: int, box_h: int) -> Image.Image:
    """Luis Caputo emergency speech cropped directly from Clarín 2023.12.13 (zero white quote box or borders)."""
    im = Image.open(os.path.join(ref_dir, 'clarin_20231213.jpg')).convert('L')
    # Exact verified bounds of Caputo photo: x=408..1254 (left of white quote box at x=1262), y=868..1552.
    # Crop vertically around Caputo's face, suit, tie, Argentine flag & bookshelf (y=868..1290 -> 846x422).
    crop = im.crop((410, 868, 1254, 1296))
    crop = crop.filter(ImageFilter.MedianFilter(size=3))
    crop = cover_crop(crop, box_w, box_h, focus_x=0.50, focus_y=0.22)
    return to_rotary_halftone_rgba(crop, contrast=1.16, sharpness=1.22, cutoff=(1.5, 1.0))


def photo_zw_2009(ref_dir: str, box_w: int, box_h: int) -> Image.Image:
    """
    Crisp side-by-side B&W rotary halftone press composite:
    Left: Fanned hyperinflation bearer cheques ($10 to $100 Billion).
    Right: Complete uncropped 100-Trillion-Dollar RBZ banknote mounted on dark archival plate.
    """
    div_w = 8
    left_w = int(round((box_w - div_w) * 0.44))
    right_w = box_w - div_w - left_w

    # Left panel: fanned notes (focus left so 'ONE HUNDRED BILLION DOLLARS' is 100% unclipped!)
    im_fan = Image.open(os.path.join(ref_dir, 'zw_2009_notes.jpg')).convert('L')
    left_g = cover_crop(im_fan, left_w, box_h, focus_x=0.02, focus_y=0.38)

    # Right panel: dark studio archival mat holding the COMPLETE 100-trillion banknote (all 14 zeros visible!)
    right_g = Image.new('L', (right_w, box_h), 32)
    im_note = Image.open(os.path.join(ref_dir, 'zw_2009_100t.jpg')).convert('L')
    # Fit note cleanly with generous margins
    pad_x = 26
    nw = right_w - 2 * pad_x
    nh = int(round(nw * (im_note.height / im_note.width)))
    im_note_r = ImageOps.autocontrast(im_note, cutoff=(1.0, 1.0)).resize((nw, nh), Image.LANCZOS)
    ny = (box_h - nh - 58) // 2 + 12
    # Crisp thin paper hairline border around banknote
    rdraw = ImageDraw.Draw(right_g)
    rdraw.rectangle((pad_x - 3, ny - 3, pad_x + nw + 2, ny + nh + 2), fill=226)
    right_g.paste(im_note_r, (pad_x, ny))

    # Archival specimen label underneath inside dark studio mat
    lbl_f = font(FONT_TIMES_BOLD, 22)
    lbl = 'RBZ SPECIMEN · ONE HUNDRED TRILLION DOLLARS (2008)'
    check_font_glyphs(lbl_f, lbl, 'zw09_lbl')
    lw = rdraw.textlength(lbl, font=lbl_f)
    rdraw.text(((right_w - lw) / 2, ny + nh + 22), lbl, font=lbl_f, fill=215)

    comp = Image.new('L', (box_w, box_h), 18)
    comp.paste(left_g, (0, 0))
    comp.paste(right_g, (left_w + div_w, 0))
    # Pure black vertical divider rule
    cdraw = ImageDraw.Draw(comp)
    cdraw.rectangle((left_w, 0, left_w + div_w - 1, box_h), fill=14)
    return to_rotary_halftone_rgba(comp, contrast=1.15, sharpness=1.28, cutoff=(0.5, 0.5))


def photo_zw_2019(ref_dir: str, box_w: int, box_h: int) -> Image.Image:
    """
    Crisp side-by-side B&W rotary halftone press composite:
    Left: Complete uncropped RBZ $2 Bond Note on dark archival specimen plate.
    Right: Reserve Bank of Zimbabwe Tower in Harare (portrait architectural frame, uncropped!).
    """
    div_w = 8
    right_w = int(round(box_h * 0.78))  # 466 px -> matches 655x826 (0.793) portrait RBZ Tower!
    left_w = box_w - div_w - right_w

    # Left panel: dark studio archival mat holding the COMPLETE $2 Bond Note
    left_g = Image.new('L', (left_w, box_h), 32)
    im_bond = Image.open(os.path.join(ref_dir, 'zw_2019_bond2.png')).convert('RGBA')
    white_bg = Image.new('RGBA', im_bond.size, (245, 245, 245, 255))
    bond_l = Image.alpha_composite(white_bg, im_bond).convert('L')
    pad_x = 28
    nw = left_w - 2 * pad_x
    nh = int(round(nw * (bond_l.height / bond_l.width)))
    bond_r = ImageOps.autocontrast(bond_l, cutoff=(1.0, 1.0)).resize((nw, nh), Image.LANCZOS)
    ny = (box_h - nh - 58) // 2 + 12
    ldraw = ImageDraw.Draw(left_g)
    ldraw.rectangle((pad_x - 3, ny - 3, pad_x + nw + 2, ny + nh + 2), fill=226)
    left_g.paste(bond_r, (pad_x, ny))

    lbl_f = font(FONT_TIMES_BOLD, 22)
    lbl = 'RESERVE BANK OF ZIMBABWE · $2 BOND NOTE (ZWL)'
    check_font_glyphs(lbl_f, lbl, 'zw19_lbl')
    lw = ldraw.textlength(lbl, font=lbl_f)
    ldraw.text(((left_w - lw) / 2, ny + nh + 22), lbl, font=lbl_f, fill=215)

    # Right panel: Reserve Bank of Zimbabwe Tower (enhanced local contrast for crisp halftone sky/glass)
    im_tower = Image.open(os.path.join(ref_dir, 'zw_2019_rbz_tower.png')).convert('RGB').convert('L')
    im_tower = ImageOps.autocontrast(im_tower, cutoff=(2.0, 1.0))
    im_tower = ImageEnhance.Contrast(im_tower).enhance(1.18)
    right_g = cover_crop(im_tower, right_w, box_h, focus_x=0.50, focus_y=0.42)

    comp = Image.new('L', (box_w, box_h), 18)
    comp.paste(left_g, (0, 0))
    comp.paste(right_g, (left_w + div_w, 0))
    cdraw = ImageDraw.Draw(comp)
    cdraw.rectangle((left_w, 0, left_w + div_w - 1, box_h), fill=14)
    return to_rotary_halftone_rgba(comp, contrast=1.15, sharpness=1.26, cutoff=(0.8, 0.8))


# =============================================================================
# Masthead Renderers
# =============================================================================
def draw_clarin_masthead(
    canvas: Image.Image,
    draw: ImageDraw.ImageDraw,
    src_path: str,
    crop_box: tuple[int, int, int, int],
    target_w: int,
    sub_zh: str,
) -> tuple[int, int]:
    """Composite extracted pure-black Clarín logotype centered in masthead well; returns (x0, x1) of center block."""
    mast = extract_red_masthead_as_black(src_path, crop_box, target_w=target_w)
    mx = (W - mast.width) // 2
    my = 76
    canvas.alpha_composite(mast, (mx, my))

    # Authentic Clarín motto line in small crisp serif directly under logo
    motto = 'UN TOQUE DE ATENCIÓN PARA LA SOLUCIÓN ARGENTINA DE LOS PROBLEMAS ARGENTINOS'
    mf = font(FONT_TIMES_BOLD, 17)
    mw = draw.textlength(motto, font=mf)
    motto_y = my + mast.height + 22
    draw.line((mx + 8, motto_y - 10, mx + mast.width - 8, motto_y - 10), fill=INK_BLACK, width=2)
    draw_text_checked(draw, ((W - mw) / 2, motto_y), motto, mf, INK_MID, 'clarin_motto')

    sub_f = song_bold(26)
    draw_text_checked(
        draw,
        ((W - draw.textlength(sub_zh, font=sub_f)) / 2, motto_y + 32),
        sub_zh,
        sub_f,
        INK_BODY,
        'masthead_sub',
    )
    return mx, mx + mast.width


def draw_herald_masthead(
    canvas: Image.Image,
    draw: ImageDraw.ImageDraw,
    sub_zh: str,
) -> tuple[int, int]:
    """Draw classic Commonwealth broadsheet masthead THE HERALD in Bodoni 72 Bold with Victorian rules."""
    well_w = 820
    mx = (W - well_w) // 2
    my = 74

    # Top Victorian double rules
    draw.rectangle((mx + 14, my, mx + well_w - 14, my + 6), fill=INK_BLACK)
    draw.line((mx + 14, my + 12, mx + well_w - 14, my + 12), fill=INK_BLACK, width=2)

    # Classic "THE HERALD" in monumental Bodoni 72 Bold
    title_f = bodoni_bold(126)
    title_txt = 'THE HERALD'
    check_font_glyphs(title_f, title_txt, 'herald_title')
    tw = draw.textlength(title_txt, font=title_f)
    draw.text(((W - tw) / 2, my + 32), title_txt, font=title_f, fill=INK_BLACK)

    # Fine Victorian rule below title
    ry = my + 188
    draw.line((mx + 14, ry, mx + well_w - 14, ry), fill=INK_BLACK, width=2)
    draw.rectangle((mx + 14, ry + 6, mx + well_w - 14, ry + 11), fill=INK_BLACK)

    # Authentic motto
    motto_f = font(FONT_TIMES_BOLD, 24)
    motto_txt = "Zimbabwe's Leading Daily Newspaper · Founded 1891"
    check_font_glyphs(motto_f, motto_txt, 'herald_motto')
    draw.text(((W - draw.textlength(motto_txt, font=motto_f)) / 2, ry + 26), motto_txt, font=motto_f, fill=INK_MID)

    # Chinese sub-masthead
    sub_f = song_bold(26)
    draw_text_checked(
        draw,
        ((W - draw.textlength(sub_zh, font=sub_f)) / 2, ry + 66),
        sub_zh,
        sub_f,
        INK_BODY,
        'herald_sub_zh',
    )
    return mx, mx + well_w


# =============================================================================
# Edition Specification Dataclass & Unified Broadsheet Compositor
# =============================================================================
@dataclasses.dataclass
class DispatchSpec:
    head: str
    sub: str
    tag: str
    paragraphs: list[str]
    continuation: str


@dataclasses.dataclass
class EditionSpec:
    slug: str
    # Masthead
    masthead_kind: str  # 'clarin_2007' | 'clarin_2023' | 'herald'
    masthead_sub_zh: str
    # Left ear
    left_ear_label_orig: str
    left_ear_label_zh: str
    price_str: str
    left_ear_lines: list[str]  # 3 lines
    # Right ear
    vol_str: str
    date_zh: str
    weekday_zh: str
    weekday_orig: str
    right_ear_lines: list[str]  # 3 lines
    # Folio bar
    folio_left: str
    folio_center: str
    folio_right: str
    # Banner
    kicker_orig: str
    kicker_zh: str
    h1_zh: str
    h1_orig: str
    deck_lines: list[str]  # 2 lines
    # Photo + Lead
    photo_fn: Callable[[str, int, int], Image.Image]
    photo_credit: str
    photo_caption: str
    lead_head: str
    lead_byline: str
    lead_subcol1_paras: list[str]
    lead_subcol2_text: str
    lead_continuation: str
    # Right Summary Box
    summary_title: str
    summary_sub_orig: str
    summary_sub_zh: str
    summary_items: list[tuple[str, str]]  # 5 items
    summary_quote: str
    summary_ref: str
    # Ticker band
    ticker_items: list[str]
    # Lower 3 dispatches
    dispatches: list[DispatchSpec]
    # Footer
    foot_left: str
    foot_mid: str
    foot_right: str
    # Button plate
    btn_zh: str
    btn_en_stage: str
    btn_en_desc: str


def verify_pure_monochrome_ink(ink_rgba: Image.Image, slug: str) -> None:
    """Strictly verify zero red/blue/colored ink exists on the press ink layer."""
    arr = np.asarray(ink_rgba, dtype=np.float32)
    alpha_mask = arr[..., 3] > 8
    rgb = arr[..., :3][alpha_mask]
    # Pure grayscale pixels have R == G == B
    is_gray = (np.abs(rgb[:, 0] - rgb[:, 1]) <= 2.5) & (np.abs(rgb[:, 1] - rgb[:, 2]) <= 2.5)
    # Reversed-out text anti-aliasing blends linearly between INK_BLACK (14,14,14) and INK_REV (232,224,206)
    p0 = np.array(INK_BLACK[:3], dtype=np.float32)
    p1 = np.array(INK_REV[:3], dtype=np.float32)
    v = p1 - p0
    t = np.clip(((rgb - p0) @ v) / float(v @ v), 0.0, 1.0)
    proj = p0 + t[:, None] * v
    dist = np.max(np.abs(rgb - proj), axis=1)
    is_rev_blend = dist <= 4.0
    bad = ~(is_gray | is_rev_blend)
    bad_count = int(bad.sum())
    if bad_count > 0:
        sample = rgb[bad][:5].tolist()
        raise ValueError(f'[COLOR INK VIOLATION] {slug}: found {bad_count} non-monochrome pixels! sample={sample}')


def compose_edition_ink(spec: EditionSpec, ref_dir: str) -> Image.Image:
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    ML, MR = 112, W - 112
    INNER_W = MR - ML  # 2176

    # =========================================================================
    # A. MASTHEAD, PERIOD EARS & FOLIO BAR (y = 54 .. 474)
    # =========================================================================
    if spec.masthead_kind == 'clarin_2007':
        mx0, mx1 = draw_clarin_masthead(
            canvas,
            draw,
            os.path.join(ref_dir, 'clarin_20070206.jpg'),
            (43, 43, 918, 270),
            target_w=750,
            sub_zh=spec.masthead_sub_zh,
        )
    elif spec.masthead_kind == 'clarin_2023':
        mx0, mx1 = draw_clarin_masthead(
            canvas,
            draw,
            os.path.join(ref_dir, 'clarin_20231213.jpg'),
            (57, 75, 737, 245),
            target_w=750,
            sub_zh=spec.masthead_sub_zh,
        )
    elif spec.masthead_kind == 'herald':
        mx0, mx1 = draw_herald_masthead(canvas, draw, spec.masthead_sub_zh)
    else:
        raise ValueError(f'Unknown masthead kind: {spec.masthead_kind}')

    # Left ear
    ear_top, ear_bot = 74, 378
    ear_gap = 46
    left_ear = (ML, ear_top, mx0 - ear_gap, ear_bot)
    draw.rectangle(left_ear, outline=INK_BLACK, width=3)
    draw.line((left_ear[0] + 22, ear_top + 154, left_ear[2] - 22, ear_top + 154), fill=INK_MID, width=2)
    le_cx = (left_ear[0] + left_ear[2]) / 2

    draw_mixed_centered(
        draw,
        le_cx,
        ear_top + 20,
        [
            (spec.left_ear_label_orig, font(FONT_TIMES_BOLD, 24), INK_MID, 1),
            (f' · {spec.left_ear_label_zh}', song_bold(23), INK_MID, 0),
        ],
        f'{spec.slug}_left_ear_lbl',
    )
    pf = font(FONT_TIMES_BOLD, 66)
    draw_text_checked(
        draw,
        (le_cx - draw.textlength(spec.price_str, font=pf) / 2, ear_top + 60),
        spec.price_str,
        pf,
        INK_BLACK,
        f'{spec.slug}_price',
    )
    le_styles = [(song_reg(24), INK_BODY, 174), (song_reg(23), INK_MID, 214), (song_reg(22), INK_GREY, 254)]
    for txt, (fnt, col, dy) in zip(spec.left_ear_lines, le_styles):
        draw_text_checked(draw, (le_cx - draw.textlength(txt, font=fnt) / 2, ear_top + dy), txt, fnt, col, 'left_ear')

    # Right ear
    right_ear = (mx1 + ear_gap, ear_top, MR, ear_bot)
    draw.rectangle(right_ear, outline=INK_BLACK, width=3)
    draw.line((right_ear[0] + 22, ear_top + 166, right_ear[2] - 22, ear_top + 166), fill=INK_MID, width=2)
    re_cx = (right_ear[0] + right_ear[2]) / 2

    vol_f = font(FONT_TIMES_BOLD, 29)
    draw_text_checked(
        draw,
        (re_cx - draw.textlength(spec.vol_str, font=vol_f) / 2, ear_top + 20),
        spec.vol_str,
        vol_f,
        INK_BLACK,
        f'{spec.slug}_vol',
    )
    date_f = song_black(39)
    draw_text_checked(
        draw,
        (re_cx - draw.textlength(spec.date_zh, font=date_f) / 2, ear_top + 64),
        spec.date_zh,
        date_f,
        INK_BLACK,
        f'{spec.slug}_date',
    )
    draw_mixed_centered(
        draw,
        re_cx,
        ear_top + 122,
        [
            (f'{spec.weekday_zh} · ', song_bold(23), INK_MID, 0),
            (spec.weekday_orig, font(FONT_TIMES_BOLD, 24), INK_MID, 1),
        ],
        f'{spec.slug}_weekday',
    )
    re_styles = [(song_bold(23), INK_BODY, 184), (song_reg(22), INK_MID, 222), (song_reg(22), INK_GREY, 258)]
    for txt, (fnt, col, dy) in zip(spec.right_ear_lines, re_styles):
        draw_text_checked(draw, (re_cx - draw.textlength(txt, font=fnt) / 2, ear_top + dy), txt, fnt, col, 'right_ear')

    # Full-width Broadsheet Folio Strip
    fy_top = 414
    draw.rectangle((ML, fy_top, MR, fy_top + 8), fill=INK_BLACK)
    folio_f = song_bold(22)
    f_c_font = font(FONT_TIMES_BOLD, 22)
    draw_text_checked(draw, (ML + 8, fy_top + 17), spec.folio_left, folio_f, INK_BODY, 'folio_l')
    draw_text_checked(
        draw,
        ((W - draw.textlength(spec.folio_center, font=f_c_font)) / 2, fy_top + 18),
        spec.folio_center,
        f_c_font,
        INK_BLACK,
        'folio_c',
    )
    draw_text_checked(
        draw,
        (MR - draw.textlength(spec.folio_right, font=folio_f) - 8, fy_top + 17),
        spec.folio_right,
        folio_f,
        INK_BODY,
        'folio_r',
    )
    draw.line((ML, fy_top + 50, MR, fy_top + 50), fill=INK_BLACK, width=4)
    draw.line((ML, fy_top + 57, MR, fy_top + 57), fill=INK_BLACK, width=1)

    # =========================================================================
    # B. KICKER & MONUMENTAL BANNER HEADLINE (y = 488 .. 1006)
    # =========================================================================
    y = 490
    kw = draw_mixed_centered(
        draw,
        W / 2,
        y,
        [
            (spec.kicker_orig, font(FONT_TIMES_BOLD, 28), INK_BLACK, 2),
            (f'　·　{spec.kicker_zh}', song_bold(28), INK_BLACK, 0),
        ],
        f'{spec.slug}_kicker',
    )
    assert kw <= INNER_W - 20, f'{spec.slug} kicker too wide: {kw} > {INNER_W - 20}'
    draw.line(((W - kw) / 2, y + 40, (W + kw) / 2, y + 40), fill=INK_BLACK, width=3)

    # Monumental Chinese headline — auto-fit gracefully inside INNER_W
    chars = list(spec.h1_zh)
    if len(chars) <= 8:
        h1_sz, tracking, h1_y = 192, 24, 546
    elif len(chars) <= 11:
        h1_sz, tracking, h1_y = 166, 16, 560
    else:
        h1_sz, tracking, h1_y = 152, 12, 568
    h1_f = song_black(h1_sz)
    check_font_glyphs(h1_f, spec.h1_zh, f'{spec.slug}_h1')
    total_w = sum(draw.textlength(c, font=h1_f) for c in chars) + tracking * (len(chars) - 1)
    while total_w > INNER_W - 24 and h1_sz > 110:
        h1_sz -= 2
        tracking = max(6, tracking - 1)
        h1_f = song_black(h1_sz)
        total_w = sum(draw.textlength(c, font=h1_f) for c in chars) + tracking * (len(chars) - 1)
    h1_y = 546 + int((192 - h1_sz) * 0.48)
    assert total_w <= INNER_W - 12, f'{spec.slug} h1_zh too wide: {total_w}'
    cx = (W - total_w) / 2
    for c in chars:
        draw.text((cx, h1_y), c, font=h1_f, fill=INK_BLACK)
        cx += draw.textlength(c, font=h1_f) + tracking

    # Authentic original-language headline with flanking black rules
    es_y = 776
    es_sz = 70
    es_f = font(FONT_DIN_COND, es_sz)
    check_font_glyphs(es_f, spec.h1_orig, f'{spec.slug}_h1_orig')
    es_w = draw.textlength(spec.h1_orig, font=es_f)
    while es_w > INNER_W - 260 and es_sz > 48:
        es_sz -= 2
        es_f = font(FONT_DIN_COND, es_sz)
        es_w = draw.textlength(spec.h1_orig, font=es_f)
    es_x = (W - es_w) / 2
    draw.text((es_x, es_y + (72 - es_sz) // 2), spec.h1_orig, font=es_f, fill=INK_BLACK)
    bar_y = es_y + 31
    if es_x - 32 > ML + 20:
        draw.rectangle((ML + 20, bar_y, es_x - 32, bar_y + 7), fill=INK_BLACK)
        draw.rectangle((es_x + es_w + 32, bar_y, MR - 20, bar_y + 7), fill=INK_BLACK)

    # Classic two-line subhead deck
    y = 872
    df = song_bold(35)
    for dl in spec.deck_lines:
        dlw = draw.textlength(dl, font=df)
        assert dlw <= INNER_W - 16, f'{spec.slug} deck line too wide ({dlw}): {dl}'
        draw_text_checked(draw, ((W - dlw) / 2, y), dl, df, INK_BODY, f'{spec.slug}_deck')
        y += 48

    y += 10
    draw.line((ML, y, MR, y), fill=INK_BLACK, width=5)
    draw.line((ML, y + 8, MR, y + 8), fill=INK_BLACK, width=2)

    # =========================================================================
    # C. MIDDLE SECTION (y = 1018 .. 2236)
    #    Left 61%: Archival B&W Halftone Photo + Lead Reportage (boxed Drop Cap)
    #    Right 39%: Retained Executive Summary Box beside photo (pure B&W!)
    # =========================================================================
    sec_top = 1018
    left_x0, left_x1 = ML, 1438
    left_w = left_x1 - left_x0  # 1326
    div_x = 1468
    right_x0, right_x1 = 1498, MR
    right_w = right_x1 - right_x0  # 790
    sec_bot = 2236

    # --- Left Top: Archival Photograph ---
    px0, py0 = left_x0, sec_top
    pw, ph = left_w, 608
    draw.rectangle((px0, py0, px0 + pw, py0 + ph), outline=INK_BLACK, width=4)
    photo_rgba = spec.photo_fn(ref_dir, pw - 10, ph - 10)
    canvas.alpha_composite(photo_rgba, (px0 + 5, py0 + 5))

    cf = font(FONT_TIMES_BOLD, 21)
    cw = draw.textlength(spec.photo_credit, font=cf)
    draw_text_checked(draw, (px0 + pw - cw, py0 + ph + 11), spec.photo_credit, cf, INK_MID, 'credit')

    cap_end = draw_wrapped(
        draw,
        left_x0,
        py0 + ph + 9,
        spec.photo_caption,
        song_bold(25),
        left_w - int(cw) - 24,
        INK_BODY,
        34,
        label=f'{spec.slug}_caption',
    )
    draw.line((left_x0, cap_end + 8, left_x1, cap_end + 8), fill=INK_MID, width=2)

    # --- Left Bottom: LEAD REPORTAGE (2 sub-columns, boxed Drop Cap!) ---
    lead_y0 = cap_end + 20
    lh_f = song_black(37)
    assert draw.textlength(spec.lead_head, font=lh_f) <= left_w, f'{spec.slug} lead_head overflows left_w'
    draw_text_checked(draw, (left_x0, lead_y0), spec.lead_head, lh_f, INK_BLACK, 'lead_h')
    byline_y = lead_y0 + 48
    draw_text_checked(draw, (left_x0, byline_y), spec.lead_byline, song_bold(23), INK_MID, 'lead_byline')
    draw.line((left_x0, byline_y + 32, left_x0 + 520, byline_y + 32), fill=INK_MID, width=1)

    lead_body_y = byline_y + 44
    sub_gap = 34
    sub_w = (left_w - sub_gap) // 2  # 646
    s1_x = left_x0
    s2_x = left_x0 + sub_w + sub_gap
    draw.line(
        (s1_x + sub_w + sub_gap // 2, lead_body_y + 2, s1_x + sub_w + sub_gap // 2, sec_bot - 6),
        fill=INK_MID,
        width=1,
    )

    body_f = song_reg(27)
    body_step = 38

    s1_end = draw_drop_cap_article(
        draw,
        s1_x,
        lead_body_y,
        sub_w,
        spec.lead_subcol1_paras,
        body_f,
        body_step,
        drop_lines=3,
        boxed_drop=True,
        para_gap=10,
        label=f'{spec.slug}_lead1',
    )

    s2_end = draw_wrapped(
        draw,
        s2_x,
        lead_body_y,
        spec.lead_subcol2_text,
        body_f,
        sub_w,
        INK_BODY,
        body_step,
        indent_first='　　',
        para_gap=10,
        check_widow=True,
        label=f'{spec.slug}_lead2',
    )
    draw_text_checked(
        draw,
        (s2_x + sub_w - draw.textlength(spec.lead_continuation, font=song_bold(22)), sec_bot - 26),
        spec.lead_continuation,
        song_bold(22),
        INK_GREY,
        'cont_lead',
    )

    # Vertical rule separating left reportage & right summary box
    draw.line((div_x, sec_top, div_x, sec_bot), fill=INK_BLACK, width=3)

    # --- Right Column: RETAINED EXECUTIVE SUMMARY BOX BESIDE PHOTO ---
    fill_halftone_box(canvas, (right_x0, sec_top, right_x1, sec_bot), density=0.070, pitch=5.2)
    draw.rectangle((right_x0, sec_top, right_x1, sec_bot), outline=INK_BLACK, width=4)
    draw.rectangle((right_x0 + 8, sec_top + 8, right_x1 - 8, sec_bot - 8), outline=INK_BLACK, width=1)

    draw.rectangle((right_x0 + 8, sec_top + 8, right_x1 - 8, sec_top + 76), fill=INK_BLACK)
    sh_f = song_black(35)
    draw_text_checked(
        draw,
        (right_x0 + (right_w - draw.textlength(spec.summary_title, font=sh_f)) / 2, sec_top + 22),
        spec.summary_title,
        sh_f,
        INK_REV,
        'sum_head',
    )
    draw_mixed_centered(
        draw,
        (right_x0 + right_x1) / 2,
        sec_top + 88,
        [
            (spec.summary_sub_orig, font(FONT_TIMES_BOLD, 22), INK_MID, 1),
            (f' · {spec.summary_sub_zh}', song_bold(22), INK_MID, 0),
        ],
        'sum_sub',
    )
    draw.line((right_x0 + 28, sec_top + 122, right_x1 - 28, sec_top + 122), fill=INK_BLACK, width=2)

    sy = sec_top + 152
    s_pad = 28
    sw_in = right_w - 2 * s_pad

    for idx, (stitle, sbody) in enumerate(spec.summary_items):
        draw.ellipse((right_x0 + s_pad, sy + 12, right_x0 + s_pad + 14, sy + 26), fill=INK_BLACK)
        draw_text_checked(draw, (right_x0 + s_pad + 24, sy), stitle, song_black(34), INK_BLACK, f'sum_t_{idx}')
        sy += 48
        sy = draw_wrapped(
            draw,
            right_x0 + s_pad + 24,
            sy,
            sbody,
            song_reg(29),
            sw_in - 24,
            INK_BODY,
            41,
            check_widow=True,
            label=f'{spec.slug}_sum_{idx}',
        )
        if idx < len(spec.summary_items) - 1:
            sy += 23
            for dx in range(right_x0 + s_pad, right_x1 - s_pad, 10):
                draw.line((dx, sy, dx + 4, sy), fill=INK_MID, width=2)
            sy += 27

    quote_y = sec_bot - 134
    draw.line((right_x0 + s_pad, quote_y, right_x1 - s_pad, quote_y), fill=INK_BLACK, width=2)
    q_end = draw_wrapped(
        draw,
        right_x0 + s_pad,
        quote_y + 12,
        spec.summary_quote,
        font(FONT_GEORGIA_ITALIC, 21),
        sw_in,
        INK_MID,
        28,
        label=f'{spec.slug}_quote',
    )
    draw_text_checked(
        draw,
        (right_x0 + (right_w - draw.textlength(spec.summary_ref, font=song_bold(22))) / 2, sec_bot - 36),
        spec.summary_ref,
        song_bold(22),
        INK_BLACK,
        'sum_ref',
    )

    # =========================================================================
    # D. AUTHENTIC MONOCHROME MARKET QUOTES BAND (y = 2258 .. 2322)
    # =========================================================================
    tk_y = 2258
    draw.rectangle((ML, tk_y, MR, tk_y + 6), fill=INK_BLACK)
    draw.line((ML, tk_y + 64, MR, tk_y + 64), fill=INK_BLACK, width=4)
    fill_halftone_box(canvas, (ML, tk_y + 6, MR, tk_y + 64), density=0.058, pitch=5.0)

    tk_sz = 26
    sep = '　·　'
    while tk_sz >= 21:
        tf_lbl = song_black(tk_sz)
        tf_val = song_bold(tk_sz)
        widths = [draw.textlength(t, font=(tf_lbl if i == 0 else tf_val)) for i, t in enumerate(spec.ticker_items)]
        sep_w = draw.textlength(sep, font=tf_val)
        total_tk = sum(widths) + sep_w * (len(spec.ticker_items) - 1)
        if total_tk <= INNER_W - 28:
            break
        tk_sz -= 1
    assert total_tk <= INNER_W - 20, f'{spec.slug} ticker too wide: {total_tk}'
    for t in spec.ticker_items:
        check_font_glyphs(tf_val, t, f'{spec.slug}_ticker')
    tx = ML + (INNER_W - total_tk) / 2
    ty = tk_y + 20 + (26 - tk_sz) // 2
    for i, item in enumerate(spec.ticker_items):
        draw.text((tx, ty), item, font=(tf_lbl if i == 0 else tf_val), fill=INK_BLACK)
        tx += widths[i]
        if i < len(spec.ticker_items) - 1:
            draw.text((tx, ty), sep, font=tf_val, fill=INK_MID)
            tx += sep_w

    # =========================================================================
    # E. LOWER THREE-COLUMN JOURNALISTIC DISPATCHES (y = 2346 .. 3048)
    # =========================================================================
    low_y0 = 2346
    low_y1 = 3048
    col_gap = 44
    col_w = (INNER_W - 2 * col_gap) // 3  # 696
    col_xs = [ML, ML + col_w + col_gap, ML + 2 * (col_w + col_gap)]

    draw.line((col_xs[0] + col_w + col_gap // 2, low_y0, col_xs[0] + col_w + col_gap // 2, low_y1), fill=INK_BLACK, width=2)
    draw.line((col_xs[1] + col_w + col_gap // 2, low_y0, col_xs[1] + col_w + col_gap // 2, low_y1), fill=INK_BLACK, width=2)

    col_body_f = song_reg(28)
    col_step = 40

    col_ends: list[int] = []
    for idx, (cx0, disp) in enumerate(zip(col_xs, spec.dispatches)):
        ch_f = song_black(38)
        assert draw.textlength(disp.head, font=ch_f) <= col_w, f'{spec.slug} col {idx+1} head overflow: {disp.head}'
        cs_f = song_bold(24)
        assert draw.textlength(disp.sub, font=cs_f) <= col_w, f'{spec.slug} col {idx+1} sub overflow: {disp.sub}'
        draw_text_checked(draw, (cx0, low_y0), disp.head, ch_f, INK_BLACK, f'col_h_{idx}')
        draw_text_checked(draw, (cx0, low_y0 + 47), disp.sub, cs_f, INK_MID, f'col_s_{idx}')
        draw.line((cx0, low_y0 + 81, cx0 + col_w, low_y0 + 81), fill=INK_BLACK, width=2)
        draw_text_checked(draw, (cx0, low_y0 + 89), disp.tag, song_bold(21), INK_GREY, f'col_tag_{idx}')
        end_y = draw_drop_cap_article(
            draw,
            cx0,
            low_y0 + 122,
            col_w,
            disp.paragraphs,
            col_body_f,
            col_step,
            drop_lines=3,
            boxed_drop=False,
            para_gap=9,
            label=f'{spec.slug}_col{idx + 1}',
        )
        col_ends.append(end_y)
        draw_text_checked(
            draw,
            (cx0 + col_w - draw.textlength(disp.continuation, font=song_bold(21)), low_y1 - 24),
            disp.continuation,
            song_bold(21),
            INK_GREY,
            f'col_ref_{idx}',
        )

    # =========================================================================
    # F. AUTHENTIC NEWSPAPER FOLIO FOOTER (y = 3068 .. 3124)
    # =========================================================================
    fy = 3068
    draw.line((ML, fy, MR, fy), fill=INK_BLACK, width=3)
    draw.line((ML, fy + 6, MR, fy + 6), fill=INK_BLACK, width=1)
    ff_en = font(FONT_TIMES_REG, 22)
    ff_zh = song_reg(23)
    draw_text_checked(draw, (ML + 4, fy + 17), spec.foot_left, ff_en, INK_GREY, 'foot_l')
    # Ensure center credit doesn't collide with long left footer (e.g. The Herald)
    fl_end = ML + 4 + draw.textlength(spec.foot_left, font=ff_en)
    fr_start = MR - 4 - draw.textlength(spec.foot_right, font=ff_zh)
    fm_w = draw.textlength(spec.foot_mid, font=ff_en)
    fm_x = (W - fm_w) / 2 + 12
    if fm_x < fl_end + 36:
        fm_x = (fl_end + fr_start - fm_w) / 2
    assert fm_x >= fl_end + 20 and fm_x + fm_w <= fr_start - 20, f'{spec.slug} footer collision!'
    draw_text_checked(draw, (fm_x, fy + 17), spec.foot_mid, ff_en, INK_GREY, 'foot_m')
    draw_text_checked(draw, (fr_start, fy + 16), spec.foot_right, ff_zh, INK_GREY, 'foot_r')

    # Strict layout & pure-monochrome verification
    print(
        f'[{spec.slug}] s1={s1_end}/{sec_bot - 10}, s2={s2_end}/{sec_bot - 28}, '
        f'sum={sy}/{quote_y - 8}, quote={q_end}/{sec_bot - 36}, cols={col_ends}/{low_y1 - 26}',
        flush=True,
    )
    assert s1_end <= sec_bot - 10, f'{spec.slug} Lead subcol 1 overflow: {s1_end} > {sec_bot - 10}'
    assert s2_end <= sec_bot - 28, f'{spec.slug} Lead subcol 2 overflow: {s2_end} > {sec_bot - 28}'
    assert sy <= quote_y - 8, f'{spec.slug} Summary box overflow into quote: {sy} > {quote_y - 8}'
    assert q_end <= sec_bot - 36, f'{spec.slug} Quote overflow into ref line: {q_end} > {sec_bot - 36}'
    for i, cy in enumerate(col_ends):
        assert cy <= low_y1 - 26, f'{spec.slug} Lower column {i + 1} overflow: {cy} > {low_y1 - 26}'

    verify_pure_monochrome_ink(canvas, spec.slug)
    return canvas


# =============================================================================
# Enamel Switch Plate Generator (Pure Dark-Charcoal / Cream Enamel, Zero Red!)
# =============================================================================
def generate_btn_plate(out_path: str, zh_title: str, en_stage: str, en_desc: str) -> None:
    """
    Generate matching 720x440 enamel nameplate for the desk push-button box.
    Pure cream enamel + deep dark-charcoal double frame, typography, and center rule (zero red!).
    """
    pw, ph = 720, 440
    bg = (206, 194, 166)
    ink_dark = (26, 23, 19)
    ink_frame = (42, 36, 30)
    ink_sub = (66, 58, 48)

    im = Image.new('RGB', (pw, ph), bg)
    draw = ImageDraw.Draw(im)

    # Outer heavy dark-charcoal frame + inner fine hairline frame
    draw.rectangle((18, 18, pw - 19, ph - 19), outline=ink_frame, width=7)
    draw.rectangle((31, 31, pw - 32, ph - 32), outline=ink_frame, width=2)

    # Chinese stage label
    zh_f = song_black(86)
    check_font_glyphs(zh_f, zh_title, f'btn_zh:{zh_title}')
    zw = draw.textlength(zh_title, font=zh_f)
    draw.text(((pw - zw) / 2, 128), zh_title, font=zh_f, fill=ink_dark)

    # Pure dark-charcoal divider bar (zero red!)
    draw.rectangle((96, 246, pw - 96, 251), fill=ink_frame)

    # English subtitle (using a drawn crisp charcoal dot so DIN Condensed never misses '·')
    en_f = font(FONT_DIN_COND, 50)
    check_font_glyphs(en_f, en_stage + en_desc, f'btn_en:{en_stage} {en_desc}')
    w1 = draw.textlength(en_stage, font=en_f)
    w2 = draw.textlength(en_desc, font=en_f)
    dot_gap = 28
    total_ew = w1 + dot_gap + w2
    ex = (pw - total_ew) / 2
    ey = 278
    draw.text((ex, ey), en_stage, font=en_f, fill=ink_sub)
    dot_cx = ex + w1 + dot_gap / 2
    dot_cy = ey + 19
    draw.ellipse((dot_cx - 4, dot_cy - 4, dot_cx + 4, dot_cy + 4), fill=ink_sub)
    draw.text((ex + w1 + dot_gap, ey), en_desc, font=en_f, fill=ink_sub)

    im.save(out_path)


# =============================================================================
# Paper Base Reuse & Ink Compositing
# =============================================================================
def copy_base_newsprint(base_dir: str, out_dir: str) -> None:
    os.makedirs(out_dir, exist_ok=True)
    for fn in BASE_REUSE_FILES:
        src = os.path.join(base_dir, fn)
        dst = os.path.join(out_dir, fn)
        if not os.path.exists(src):
            raise FileNotFoundError(f'Missing base newsprint texture: {src}')
        shutil.copy2(src, dst)


def composite_ink_onto_paper(ink_rgba: Image.Image, out_dir: str, grain_seed: int) -> None:
    ink_rgba.save(os.path.join(out_dir, 'print_ink.png'))

    blank_path = os.path.join(out_dir, 'paper_blank.png')
    b_srgb = np.asarray(Image.open(blank_path).convert('RGB'), dtype=F) / 255.0
    paper_lin = np.where(b_srgb <= 0.04045, b_srgb / 12.92, ((b_srgb + 0.055) / 1.055) ** 2.4)

    ink_arr = np.asarray(ink_rgba, dtype=F) / 255.0
    ink_rgb_lin = np.where(
        ink_arr[..., :3] <= 0.04045,
        ink_arr[..., :3] / 12.92,
        ((ink_arr[..., :3] + 0.055) / 1.055) ** 2.4,
    )
    ink_a = ink_arr[..., 3]

    press_grain = sk.noise(H, W, grain_seed, 1.3, 8.5, 0.35)
    take = np.clip(0.94 + 0.055 * press_grain, 0.76, 1.0)
    eff_a = np.clip(ink_a * take, 0.0, 1.0)
    mixed_lin = paper_lin * (1.0 - eff_a[..., None] * 0.97) + ink_rgb_lin * (eff_a[..., None] * 0.97)

    sk.save_color(os.path.join(out_dir, 'paper_albedo.png'), mixed_lin)
    flat_img = Image.fromarray((np.clip(sk.to_srgb(mixed_lin), 0, 1) * 255 + 0.5).astype(np.uint8))
    flat_img.save(os.path.join(out_dir, 'flat_preview.jpg'), quality=93)


# =============================================================================
# All 4 Newly Composed Historical Newspaper Editions
# =============================================================================
def build_editions() -> dict[str, EditionSpec]:
    ar_s2_s3 = EditionSpec(
        slug='ar_s2_s3',
        masthead_kind='clarin_2007',
        masthead_sub_zh='布宜诺斯艾利斯晨报 · 阿根廷发行量第一大报',
        left_ear_label_orig='Precio de tapa',
        left_ear_label_zh='头版售价',
        price_str='$ 1,60',
        left_ear_lines=[
            '寄往外省加收 0,30 比索',
            '首都与大布宜诺斯艾利斯早版',
            '今日晴间多云 · 气温 19°至29°',
        ],
        vol_str='Año LXII · Nº 21.944',
        date_zh='2007 年 2 月 6 日',
        weekday_zh='星期二',
        weekday_orig='Martes 6 de febrero',
        right_ear_lines=[
            '本日全刊 56 版 · 建筑增刊 12 版',
            '要闻 2-7 版 · 经济 8-13 版',
            '金融 14 版 · 国际 28 版 · 体育 40 版',
        ],
        folio_left='创刊于 1945 年 · 布宜诺斯艾利斯发行',
        folio_center='ARGENTINA · BUENOS AIRES · MARTES 6 DE FEBRERO DE 2007',
        folio_right='第 1 版 · 头版要闻',
        kicker_orig='LA CANASTA DE ALIMENTOS BÁSICOS SUBIÓ 2,6%',
        kicker_zh='基本食品篮子一月涨幅达百分之二点六',
        h1_zh='官方一月通胀仅报一点一',
        h1_orig='EL INDICE OFICIAL DE INFLACION DIO 1,1% EN ENERO',
        deck_lines=[
            '统计局大幅压低旅游与私营医疗分项涨幅，经济部罕见派公证人到场核验一月物价指数',
            '负责物价核算主管贝瓦夸遭调离风波未息，经济学家与债市齐声质疑官方通胀数据失真',
        ],
        photo_fn=photo_ar_2007,
        photo_credit='Foto: Archivo Clarín',
        photo_caption='布宜诺斯艾利斯五月广场南侧的经济部大楼正门。官方昨日在此公布一月物价涨幅，却引发商界与学界强烈质疑。',
        lead_head='统计局换帅后首份通胀公布：旅游仅涨三点七，公证人入场背书引争议',
        lead_byline='本报布宜诺斯艾利斯五日电　·　宏观经济采访组',
        lead_subcol1_paras=[
            '昨日傍晚，国家统计与普查局（INDEC）公布今年一月全国消费者物价指数仅涨百分之一点一，远低于私营机构估算的百分之一点八至百分之二。官报涨幅偏低，同份公报却显示基本食品篮子单月大涨百分之二点六。',
            '经济部此番更罕见派遣公证人亲赴统计局签字核验。就在数日前，主持物价核算多年的女主管格拉谢拉·贝瓦夸突遭调离，新团队接手后将一月旅游项目涨幅定在百分之三点七，远低于去年同月的百分之十六点七。',
        ],
        lead_subcol2_text=(
            '此外，私营医疗医保（Medicina prepaga）一月获准调价逾一成，官方统计却仅计入百分之二涨幅，蔬菜水果与暑期海滨住宿等分项采样亦遭外界频频追问。多位经济学者昨晚直言，官报数字“难以反映真实物价压力”，亦令市场对统计机构公信力骤生戒心。\n'
            '自二〇〇二年告别比索可兑换制并借大宗商品红利走出衰退以来，经济已连续四年高速扩张。然政府一方面靠行政限价协议与出口预扣税压低表观物价，另一方面不断扩大公共支出与能源交通补贴，通货膨胀暗流正日益考验宏观调控。'
        ),
        lead_continuation='（详讯续见第二至第四版）',
        summary_title='统计局改组与物价争议要点',
        summary_sub_orig='Claves del índice',
        summary_sub_zh='昨日官报核心争议梳理',
        summary_items=[
            ('总指数与食品篮子背离', '官报一月整体物价仅涨 1.1%，但基本食品篮子单月大涨 2.6%，肉类、乳品与蔬果柜台涨幅远超总指标。'),
            ('旅游与医疗分项遭压低', '暑期旅游分项官报仅涨 3.7%，与去年同月 16.7% 形成悬殊落差；私营医保调价在指数中亦仅录得 2%。'),
            ('主管调离与公证人入场', '执掌物价核算的贝瓦夸在发榜前夕被调离岗位，经济部改派公证人到场背书数据，引发统计局内部员工抗议。'),
            ('牵动通胀挂钩国债利益', '自二〇〇五年债务重组后，大批比索国债本息随官方稳定参考系数（CER）浮动，通胀每低报即减轻国库支出。'),
            ('限价协议难掩通胀暗流', '商业秘书处对超市与行业加码限价协议，却难消财政扩张与补贴催生的涨价压力，官方与民间估值加速分化。'),
        ],
        summary_quote='“Fue clave el bajo aumento atribuido al costo de Turismo... Los economistas dudan de las cifras del Gobierno.”',
        summary_ref='（统计局风波与市场追踪见第三至第九版）',
        ticker_items=[
            '昨日金融街收盘行市（2月5日）',
            '官汇美元 3.11 比索',
            '一月官报通胀 +1.1%',
            '基本食品篮子 +2.6%',
            '央行储备 332 亿美元',
            '梅瓦尔股指 2,089 点',
        ],
        dispatches=[
            DispatchSpec(
                head='超市价签频变　限价协议承压',
                sub='食品蔬菜单月普涨，商业秘书处约谈连锁卖场',
                tag='民生与物价 · 本报记者布市直击',
                paragraphs=[
                    '步入首都帕勒莫与卡巴利托多家大型连锁超市，不少主妇对照报端“百分之一点一”的官方物价公报连连摇头。卖场生鲜与杂货货架上，牛肉、西红柿、奶酪及食用油标价较元旦前普遍抬升，基本食品篮子涨幅两倍有余。',
                    '国内商业秘书处近月已与主要食品厂商、乳企及肉联厂签署数十份价格约束协议，试图将日常消费品涨幅框在个位数以内。然多位中盘商私下透露，包装、物流与工资成本节节攀升，部分热销规格被迫缩减供货或以“新款包装”变相调价。',
                    '消费者协会呼吁当局公开一月采价样本明细，以免官方统计与家庭实际账单鸿沟继续拉大。',
                ],
                continuation='（民生消费与限价协议见第八版）',
            ),
            DispatchSpec(
                head='债市震荡　通胀挂钩券急跌',
                sub='稳定参考系数收益预期下修，机构重估国债定价',
                tag='债券与金融 · 本报财经记者报道',
                paragraphs=[
                    '随着国家统计局公布低于预期的月度物价数字，布宜诺斯艾利斯证券交易所内与通胀挂钩的比索国债应声下挫，长久期折价券与平价券领跌全场。市场普遍担忧，若往后数月指数核算口径持续偏低，持债人应得的通胀补偿将大幅缩水。',
                    '金融界测算，目前流通在外的政府债券中逾四成与官方稳定参考系数（CER）直接绑定。官方通胀每低报一个百分点，国库当年即可少付数亿比索利息与本金调整额，令财政部债务负担显著减轻，却也令境内外投资机构心存疑虑。',
                    '多位券商分析师指出，主权信用最忌账本失信，一旦债市对统计公信力起疑，企业融资与长期资本成本势必抬高。',
                ],
                continuation='（国债行情与市场分析见第十四版）',
            ),
            DispatchSpec(
                head='高增长背后补贴与汇市暗涌',
                sub='经济连年扩张积聚过热隐忧，央行购汇对冲吃紧',
                tag='宏观纵深 · 财经评论员专栏',
                paragraphs=[
                    '经历二〇〇二年比索大幅贬值与债务违约低谷后，阿根廷借大豆等农产品国际高价实现连续四年逾八个百分点的高速增长，中央银行外汇储备亦已回升至三百三十亿美元之上。然而，高速扩张与财政开支同步提速，令经济过热警讯渐次浮现。',
                    '为维持三比索出头的竞争力汇率，央行连月大举买入出口商美元并投放比索，再靠发行短期票据回笼过剩流动性；与此同时，冻结电价、燃气与首都公交票价所需的国库财政补贴正逐季攀升。',
                    '城中经济学者警告，若不能以财政收敛与稳健货币正视通胀成因，单靠行政管价与改写统计表终究难掩供需失衡，后续汇市与物价考验恐将接踵而至。',
                ],
                continuation='（宏观评论与经济增刊见第十版）',
            ),
        ],
        foot_left='CLARÍN · Diario de la mañana · Piedras 1743, Buenos Aires',
        foot_mid='Propiedad Intelectual Nº 528.419',
        foot_right='2007 年 2 月 6 日 · 星期二 · 第 1 版',
        btn_zh='进入第三阶段',
        btn_en_stage='STAGE III',
        btn_en_desc='FX CONTROLS 2007',
    )

    ar_s3_s4 = EditionSpec(
        slug='ar_s3_s4',
        masthead_kind='clarin_2023',
        masthead_sub_zh='布宜诺斯艾利斯晨报 · 阿根廷发行量第一大报',
        left_ear_label_orig='Precio de tapa',
        left_ear_label_zh='头版售价',
        price_str='$ 800,00',
        left_ear_lines=[
            '寄往外省加收 100,00 比索',
            '首都与大布宜诺斯艾利斯早版',
            '今日多云微风 · 气温 18°至27°',
        ],
        vol_str='Año LXXVIII · Nº 28.031',
        date_zh='2023 年 12 月 13 日',
        weekday_zh='星期三',
        weekday_orig='Miércoles 13 de diciembre',
        right_ear_lines=[
            '本日全刊 56 版 · 经济特辑 8 版',
            '要闻 2-7 版 · 经济 8-15 版',
            '金融 16 版 · 国际 30 版 · 体育 42 版',
        ],
        folio_left='创刊于 1945 年 · 布宜诺斯艾利斯发行',
        folio_center='ARGENTINA · BUENOS AIRES · MIÉRCOLES 13 DE DICIEMBRE DE 2023',
        folio_right='第 1 版 · 头版要闻',
        kicker_orig='EL FMI APOYÓ LAS MEDIDAS DEL MINISTRO LUIS CAPUTO',
        kicker_zh='国际货币基金组织表态支持新政府紧缩方案',
        h1_zh='休克紧缩启幕官汇贬至八百',
        h1_orig='ARRANCA EL AJUSTE: DOLAR OFICIAL A $ 800',
        deck_lines=[
            '经济部长卡普托发表录播讲话宣布十项紧急紧缩措施，官汇一步跳贬逾一倍并削减能源交通补贴',
            '叫停新建公共工程与地方自由裁量拨款，外汇管制暂维现行，央行高息票据与负储备难题仍待化解',
        ],
        photo_fn=photo_ar_2023,
        photo_credit='Foto: Imagen de video',
        photo_caption='经济部长路易斯·卡普托昨日傍晚发表全国录播讲话，宣布十项紧急财政整顿措施，并坦言未来数月阵痛难免。',
        lead_head='卡普托录播讲话定调零赤字：削部委、停工程、贬官汇，直面高通胀遗产',
        lead_byline='本报布宜诺斯艾利斯十二日电　·　政经采访组',
        lead_subcol1_paras=[
            '昨日傍晚，履新仅两日的经济部长路易斯·卡普托发表经多次推迟的全国录播讲话，正式揭晓米莱政府十项紧急整顿措施。当局宣布将官方美元汇率由约三百六十六比索一步调升至八百比索，单次升幅逾百分之一百一十八，以迅速收窄官汇与黑市蓝美元价差。',
            '卡普托在讲话中将长期财政赤字直指为通胀失控的总病根。眼下已公布的全国年度通胀率高达百分之一百四十二点七，今日午后待揭晓的十一月数据更料冲破百分之一百六十，国库已无印钞垫支余地。',
        ],
        lead_subcol2_text=(
            '围绕“硬性零赤字”目标，新内阁宣布将联邦部委由十八个压减至九个、叫停全部未开工公共工程、削减对各省自由裁量财政拨款，并大幅削减能源与公共交通补贴。同时，为缓冲休克紧缩对底层冲击，儿童普遍津贴（AUH）将翻倍，食品卡补助同步上调五成。\n'
            '国际货币基金组织（IMF）昨夜迅速发表声明，称赞这批果断措施有助稳定宏观大局。不过，民众购汇限制“外汇枷锁”（El Cepo）暂未取消，央行巨额短期票据（LELIQ）的化解路线亦尚未在昨晚讲话中明示，市场正静候后续细则。'
        ),
        lead_continuation='（详讯与政策全文续见第二至第六版）',
        summary_title='卡普托十项紧急紧缩要点',
        summary_sub_orig='Las medidas de ajuste',
        summary_sub_zh='经济部昨夜发布摘要',
        summary_items=[
            ('官汇一步贬至八百比索', '官方美元汇率调至 800 比索（跳升 118%），迅速压缩官汇与黑市蓝美元价差，并取消旧有进口审批制（SIRA）。'),
            ('冻结工程与地方拨款', '立即叫停全部尚未开工的公共工程招标，将中央对各省的自由裁量财政转移支付压至最低法定限度。'),
            ('削减能源与交通补贴', '逐步下调电力、天然气及公共交通财政补贴，电费、燃气费与公交票价将明显上调以止住国库失血。'),
            ('精简架构冲击零赤字', '联邦部委由 18 个减至 9 个、国务秘书处减半，不满一年期国家雇员合同不再续签，力保财政迅速扭亏。'),
            ('加码兜底与外援背书', '儿童普遍津贴（AUH）翻倍、食品卡上调五成并获 IMF 背书；但外汇管制（El Cepo）与 LELIQ 存量仍待处置。'),
        ],
        summary_quote='“Por unos meses vamos a estar peor que antes.”\n— Luis Caputo, ministro de Economía',
        summary_ref='（十项措施全文及专家解读见第三至第八版）',
        ticker_items=[
            '昨日汇市与政策基准（12月12日）',
            '新官汇美元 800 比索',
            '黑市蓝美元 1,070 比索',
            '进口 PAIS 税 17.5%',
            '国家风险 1,923 基点',
            '已公布年通胀 142.7%',
        ],
        dispatches=[
            DispatchSpec(
                head='汇市严阵以待　进口税同步调高',
                sub='蓝美元价差料收窄，非大豆出口与进口税齐加码',
                tag='金融街直击 · 本报记者布市报道',
                paragraphs=[
                    '官汇跳贬至八百比索的消息昨夜传出后，布宜诺斯艾利斯金融街多家银行与汇兑机构彻夜重算今日开盘报价。前日黑市蓝美元收盘报一千零七十比索，新官汇落地后官方与平行汇率价差有望由近两倍急缩至三成左右。',
                    '在取消旧有进口许可审批（SIRA）的同时，经济部将一般商品进口的 PAIS 税率由百分之七点五提至百分之十七点五，并对大豆以外的大宗农工出口普征百分之十五预扣税，以在过渡期扩充财税收入。',
                    '市场人士普遍预计，汇率一步重估将立刻推高进口原料、燃油与零售消费品报价，年底前物价恐迎一轮猛烈跳涨。',
                ],
                continuation='（汇市与外贸税制详讯见第四版）',
            ),
            DispatchSpec(
                head='工程急冻　各省财政与水电承压',
                sub='省长连夜商讨拨款缺口，公共事业调价箭在弦上',
                tag='联邦与民生 · 本报政经记者报道',
                paragraphs=[
                    '随着联邦政府宣布暂停一切未动工公共工程并压缩自由裁量转移支付，多位省长昨夜紧急召集财政团队核对年底工资与基建缺口。建筑业商会警告，全境数千项道路与水利合同面临骤停，行业就业短期承压沉重。',
                    '民生账单方面，首都与大布宜诺斯艾利斯地区享受多年的电力、天然气及公交低价补贴即将退坡。政府官员坦言，过去靠国库巨额贴补维持的表面低价，正是吞噬财政、催生印钞通胀的主要黑洞之一。',
                    '此外，内阁正筹备法案提交国会，拟恢复高薪阶层所得税征收并调整养老金指数公式，一场旷日持久的国会博弈即将展开。',
                ],
                continuation='（各省财政与公用事业见第六版）',
            ),
            DispatchSpec(
                head='央行负储备与高息票据悬而未决',
                sub='银行业关注短期流动性拆弹，外汇枷锁暂难松绑',
                tag='银行业观察 · 财经评论员专栏',
                paragraphs=[
                    '卡普托的十项财政清单虽直指赤字核心，但圣马丁街商业银行主管们昨晚最关切的另一枚定时炸弹——中央银行资产负债表上的巨额短期高息票据（LELIQ）与一日回购头寸，在录播讲话中却未获完整拆除方案。',
                    '据央行最新账目，净外汇储备仍深陷逾百亿美元负值，而银行体系停泊在央行的有息比索负债规模庞大，每月仅利息滚存即不断制造新货币。若不先稳妥化解这批短期票据，贸然取消外汇管制势必引爆挤兑与汇市剧烈失控。',
                    '业内分析指出，未来数月能否借财政盈余与负实际利率逐步消化央行负债，将直接决定这场休克疗法能否闯过最险关口。',
                ],
                continuation='（央行资产负债表专评见第九版）',
            ),
        ],
        foot_left='CLARÍN · Diario de la mañana · Piedras 1743, Buenos Aires',
        foot_mid='Propiedad Intelectual Nº 5.349.118',
        foot_right='2023 年 12 月 13 日 · 星期三 · 第 1 版',
        btn_zh='进入第四阶段',
        btn_en_stage='STAGE IV',
        btn_en_desc='ZERO-DEFICIT 2023',
    )

    zw_s1_s2 = EditionSpec(
        slug='zw_s1_s2',
        masthead_kind='herald',
        masthead_sub_zh='哈拉雷晨报 · 津巴布韦全国第一大报',
        left_ear_label_orig='Cover Price',
        left_ear_label_zh='头版售价',
        price_str='US$ 1',
        left_ear_lines=[
            '亦接受南非兰特（R 10）购报',
            '哈拉雷与布拉瓦约晨间全国版',
            '今日雷阵雨 · 气温 17°至26°',
        ],
        vol_str='Est. 1891 · Vol. 118',
        date_zh='2009 年 1 月 30 日',
        weekday_zh='星期五',
        weekday_orig='Friday 30 January',
        right_ear_lines=[
            '本日全刊 24 版 · 预算专刊 6 版',
            '要闻 2-5 版 · 商业 6-11 版',
            '非洲 12 版 · 国际 16 版 · 体育 20 版',
        ],
        folio_left='创刊于 1891 年 · 哈拉雷先驱大厦出版',
        folio_center='ZIMBABWE · HARARE · FRIDAY 30 JANUARY 2009',
        folio_right='第 1 版 · 头版要闻',
        kicker_orig='2009 NATIONAL BUDGET STATEMENT PRESENTED IN PARLIAMENT',
        kicker_zh='国会发表二〇〇九年度国家财政预算案',
        h1_zh='津巴布韦正式合法化多币流通',
        h1_orig='FOREIGN CURRENCY LEGALISED IN BUDGET',
        deck_lines=[
            '代财长奇纳马萨在国会宣布全面放开美元、兰特等外币境内交易，百万亿面额津元实质退出历史舞台',
            '公务员薪资与企业税费同步改以外币核发征收，恶性通胀势头料骤停但央行亦随之丧失印钞调控权',
        ],
        photo_fn=photo_zw_2009,
        photo_credit='Photo: Herald Archive / RBZ',
        photo_caption='从百亿无记名支票（左）到本月新印的百万亿面额津巴布韦元大钞（右）：连年恶性通胀终结后，外币今起获准合法流通。',
        lead_head='国会预算案打破多年禁令：美元与兰特合法上桌，官方承认经济已全面外币化',
        lead_byline='本报哈拉雷二十九日电　·　议会与财经采访组',
        lead_subcol1_paras=[
            '昨日午后，代理财政部长帕特里克·奇纳马萨在哈拉雷议会大厦宣读二〇〇九年度国家财政预算报告，正式宣布全国所有公民与企业获准使用美元、南非兰特、博茨瓦纳普拉及英镑等主要外币开展一切境内商贸交易。这项迟来的法案，等于在法律层面正式认可早已席卷全境的“多币制”现实。',
            '就在两周前，津巴布韦储备银行才刚刚推出面额高达一百万亿（100,000,000,000,000）的津元巨钞，然该钞在街头竟不足以买下一条面包，民众与商户早已拒收本币。',
        ],
        lead_subcol2_text=(
            '按预算案安排，今年国家财政收支全面改以美元编列，关税、增值税及企业所得税一律以外币征缴，全国公务员与教师薪资亦改按外币核发。奇纳马萨同时呼吁削减储备银行准财政垫款，整顿亏损国有机构。\n'
            '自去年七月官方年通胀停报于百分之二点三一亿（231,000,000%）以来，本币计价早已崩解。经济界认为，合法化外币料即刻刹停恶性通胀，但储备银行自此既印不出美元、亦无力充当最后贷款人，一切增长全系于真实外汇流入。'
        ),
        lead_continuation='（预算案全文及议会辩论续见第二至第六版）',
        summary_title='2009 年预算与多币制要点',
        summary_sub_orig='Key Budget Measures',
        summary_sub_zh='昨日预算案核心条款',
        summary_items=[
            ('合法化多种外币境内交易', '代财长奇纳马萨宣布美元、南非兰特、普拉与英镑获准在境内自由流通，彻底取消外币零售特许证门槛。'),
            ('百万亿津元实质退出流通', '去年七月官方年通胀飙至 2.31 亿%、本月发行百万亿大钞后，津元虽名义并存但实际上已退出日常计价。'),
            ('财政与公职薪资外币结算', '二〇〇九年国家预算、税收与公用事业费率一律以美元计价，公务员月薪改按外币定额津贴核发。'),
            ('即刻截断恶性通胀螺旋', '商铺改标美元与兰特价签后，物价单日翻倍的失控循环料迅速止步，南非及邻国货源有望加速重返货架。'),
            ('央行交出印钞与救市权', '停止印钞虽根除超发源头，却令储备银行失去自主货币政策与紧急注资能力，商业银行今后须严守现钞头寸。'),
        ],
        summary_quote='“All Zimbabweans are now permitted to conduct business in foreign currencies alongside the local dollar.”',
        summary_ref='（预算细则与商业分析见第三至第九版）',
        ticker_items=[
            '昨日哈拉雷市场行情（1月29日）',
            '新发最高面额 100万亿津元',
            '末次官报年通胀 2.31亿%',
            '主要结算币 美元 / 兰特',
            '美元兑兰特 1 : 10.05',
            '一升汽油约 1.10 美元',
        ],
        dispatches=[
            DispatchSpec(
                head='第一街商铺连夜换标美元价签',
                sub='货架久违重现基本食品，零钱短缺催生兰特找零',
                tag='街头直击 · 本报记者哈拉雷报道',
                paragraphs=[
                    '预算案消息甫一传出，哈拉雷市中心第一街与萨莫拉·马谢尔大道的杂货铺、药房及大型连锁超市便连夜撤下以亿万计的旧标牌，统一换上美元与南非兰特价签。此前因官方严限外币牌照而半闭门营业的商铺，今晨多已重新拉起卷帘门。',
                    '记者在城北多家卖场看到，食用油、玉米面与白糖等久违数月的必需品正借跨境采购陆续回补货架。由于一美元以下硬币极度稀缺，不少收银台改用南非兰特硬币、糖果或代金券找零。',
                    '一位店主坦言，过去收进津元隔夜即成废纸，如今顾客虽外币紧俏，但至少不再担忧货卖空却补不起新货。',
                ],
                continuation='（零售市场与物价追踪见第六版）',
            ),
            DispatchSpec(
                head='三年两次删零难挽津元崩塌',
                sub='从“日出行动”到半价限令，强行管价反致断货',
                tag='货币纪事 · 本报资料部整理',
                paragraphs=[
                    '回望过去数年，津巴布韦元一步步走向被民众彻底抛弃的结局，堪称本世纪罕见的货币信用解体样本。二〇〇六年八月，储备银行发动“日出行动”一举削去面额三个零并严查街头现钞，然准财政印钞未止，当年通胀仍冲破百分之一千二百。',
                    '翌年六月，当局下令全国商品一律强制降价五成并拘捕违令店主，结果非但未能压住物价，反令超市货架在一周内洗劫一空，黑市溢价成倍暴涨。去年八月二次删去十个零后，百亿、万亿乃至百万亿钞票仍接踵问世。',
                    '昨日国会放开多币流通，实质上宣告持续近十年的本币救亡试验暂告落幕。',
                ],
                continuation='（恶性通胀始末回顾见第七版）',
            ),
            DispatchSpec(
                head='哈拉雷银行业重算现钞金库账',
                sub='无美元印钞机可依，流动性完全系于出口与侨汇',
                tag='银行与金融 · 财经评论员专栏',
                paragraphs=[
                    '多币制合法化在首都银行界引发复杂回响。多家商业银行高管昨日向本报表示，采用美元与兰特计价固然有望终止储蓄瞬间蒸发的噩梦，但全行资产负债表几乎须推倒重来，原本以津元计价的存款与贷款资产已近归零。',
                    '更深远的约束在于货币主权让渡。储备银行今后无权印制一分美元现钞，一旦出现外贸逆差、大宗矿产出口走弱或储户集中提现，央行将无力通过贴现窗口投放流动性救场，商业银行只能依赖真实外币存款与海外侨汇维系金库。',
                    '银行家警告，若未来财政再度透支或出口受阻，经济恐从“钞票泛滥”滑向“现钞干涸”的新困境。',
                ],
                continuation='（银行业转型专论见第九版）',
            ),
        ],
        foot_left='THE HERALD · Herald House, George Silundika Ave, Harare',
        foot_mid='Registered at the GPO as a Newspaper',
        foot_right='2009 年 1 月 30 日 · 星期五 · 第 1 版',
        btn_zh='进入第二阶段',
        btn_en_stage='STAGE II',
        btn_en_desc='MULTICURRENCY 2009',
    )

    zw_s2_s3 = EditionSpec(
        slug='zw_s2_s3',
        masthead_kind='herald',
        masthead_sub_zh='哈拉雷晨报 · 津巴布韦全国第一大报',
        left_ear_label_orig='Cover Price',
        left_ear_label_zh='头版售价',
        price_str='ZWL$ 5',
        left_ear_lines=[
            '今日起境内交易一律以津元结算',
            '哈拉雷与布拉瓦约晨间全国版',
            '今日晴爽干燥 · 气温 8°至22°',
        ],
        vol_str='Est. 1891 · Vol. 128',
        date_zh='2019 年 6 月 25 日',
        weekday_zh='星期二',
        weekday_orig='Tuesday 25 June',
        right_ear_lines=[
            '本日全刊 28 版 · 商业专刊 8 版',
            '要闻 2-5 版 · 商业 6-13 版',
            '非洲 14 版 · 国际 18 版 · 体育 22 版',
        ],
        folio_left='创刊于 1891 年 · 哈拉雷先驱大厦出版',
        folio_center='ZIMBABWE · HARARE · TUESDAY 25 JUNE 2019',
        folio_right='第 1 版 · 头版要闻',
        kicker_orig='STATUTORY INSTRUMENT 142 OF 2019 GAZETTED OVERNIGHT',
        kicker_zh='政府公报连夜颁行第 142 号法定文书',
        h1_zh='十年多币制终结本币唯一法偿',
        h1_orig='MULTI-CURRENCY SYSTEM ENDS: ZIMDOLLAR RETURNS',
        deck_lines=[
            '第 142 号法定文书即时废止美元与兰特境内法偿地位，债券票据与实时清算余额合并定名津巴布韦元',
            '财长恩库贝与储备银行急欲重掌货币政策主权，然财政纪律、外汇供给与黑市溢价成新币生死试金石',
        ],
        photo_fn=photo_zw_2019,
        photo_credit='Photo: Herald Archive / RBZ',
        photo_caption='二〇一六年发行的两元债券纸币（左）今起正式并入津巴布韦元体系；右为哈拉雷市中心的津巴布韦储备银行总部大楼。',
        lead_head='政府公报深夜落槌：美元兰特退出境内零售结算，储备银行重启本币时代',
        lead_byline='本报哈拉雷二十四日电　·　财经与政策采访组',
        lead_subcol1_paras=[
            '昨日深夜，津巴布韦政府通过特别公报正式颁行《二〇一九年第 142 号法定文书》，宣布即日起终止实施逾十年的多币流通体制，美元、南非兰特、英镑及博茨瓦纳普拉不再作为境内商品与服务的法定支付货币。全国零售与契约结算一律回归津巴布韦元（ZWL）。',
            '根据新规，民众手中既有的债券纸币、债券硬币以及银行体系内的实时全额清算电子余额（RTGS），将一并归类为新津巴布韦元，成为境内唯一具有法偿效力的货币。',
        ],
        lead_subcol2_text=(
            '财政部长穆图利·恩库贝在阐释决策时指出，自二〇〇九年全面依赖外币以来，国家失去自主利率与汇率调节工具，近年出口萎缩更酿成全境持续数年的美元现钞荒。唯有重立本币，储备银行方能恢复正常货币政策并支持本土产业。\n'
            '新政同时保留境外汇入及出口企业的外币专用账户（Nostro FCA），并豁免国际机票与奢侈品关税等少数外币缴费项目。为稳住汇市，储备银行宣布同步将银行隔夜贴现利率大幅调升至百分之五十，以遏制投机炒汇与本币抛压。'
        ),
        lead_continuation='（法令全文与财长专访续见第二至第五版）',
        summary_title='第 142 号法定文书核心条款',
        summary_sub_orig='SI 142/2019 Summary',
        summary_sub_zh='昨夜新政核心梳理',
        summary_items=[
            ('废止外币境内法偿地位', '第 142 号法定文书即日起禁止以美元、兰特、英镑及普拉在境内标价和结算日常商品与服务交易。'),
            ('债券票据与电子余额合并', '二〇一六年发行的债券纸币及今年二月单列的 RTGS 电子余额统一合并为唯一法偿货币津巴布韦元（ZWL）。'),
            ('重掌货币主权解现钞荒', '财长恩库贝与储备银行意在结束长达十年的无自主印钞窘境，同步将隔夜政策利率提至 50% 护卫新币。'),
            ('保留外币专户与海关例外', '出口商与个人合法持有的 Nostro 外币账户余额不受强制结汇影响，国际航线机票与特定进口关税仍须缴外币。'),
            ('财政纪律与黑市溢价大考', '五月年通胀已升至 97.9%，官方银行间汇率与街头黑市价差悬殊，新津元能否站稳端视财政控支与外汇供给。'),
        ],
        summary_quote='“With immediate effect, the Zimbabwe dollar shall be the sole legal tender for domestic transactions.”',
        summary_ref='（第 142 号文书全文及市场反应见第四至第十版）',
        ticker_items=[
            '昨日哈拉雷金融基准（6月24日）',
            '银行间汇价 6.32 津元/美元',
            '平行市场约 10–12 津元',
            '央行隔夜息 50.0%',
            '五月年通胀 97.9%',
            '唯一法偿本币 ZWL',
        ],
        dispatches=[
            DispatchSpec(
                head='商铺与加油站今晨紧急换签',
                sub='美元柜台骤停收钞，零售商忧心供货与结算衔接',
                tag='市场一线 · 本报记者哈拉雷报道',
                paragraphs=[
                    '法令昨夜突发落地，今晨哈拉雷各大加油站、连锁超市与药房甫一开门便陷入紧急改价忙乱。过去数月坚持只收美元现钞的汽配行、建材铺及部分私立诊所，依法须即时改为接受津元、债券纸币及移动支付（EcoCash）结算。',
                    '多座加油站上午一度暂停售油以等待能源监管局更新津元限价，城郊加油车道随即排起长龙。零售业联合会负责人表示，商户拥护简化支付秩序，但眼下众多进口食品与药品仍须用美元向海外供应商付款，若银行间窗口供汇不足，补货恐面临卡壳。',
                    '市民普遍关注，本币重新成为唯一法偿后，日常面包、交通与电费能否免于新一轮跳涨。',
                ],
                continuation='（零售与燃油市场直击见第六版）',
            ),
            DispatchSpec(
                head='从债券纸币到本币归来三年路',
                sub='银行挤兑与电子超发瓦解平价，二月脱钩埋伏笔',
                tag='政策沿革 · 本报深度报道',
                paragraphs=[
                    '回溯过去三年，津巴布韦重返本币并非一朝突袭，而是美元荒步步演进的必然结果。二〇一四年大宗商品回落叠加财政借国库券透支，令商业银行电子美元存款远超金库真钞，二〇一六年储户提现排起通宵长队。',
                    '当年十一月，储备银行发行与美元号称“一比一等值”的债券纸币应急，然市场很快对债券钞与电子余额（RTGS）打出折价。今年二月，当局颁布第 33 号法定文书正式放弃虚构的一比一平价，单设 RTGS 元并开设银行间汇市。',
                    '短短四个月后，第 142 号文书更进一步彻底清退外币零售，令十年前被弃的津元名号再度站上舞台中央。',
                ],
                continuation='（货币演变专题回顾见第八版）',
            ),
            DispatchSpec(
                head='学界与交易台警示汇价信誉大考',
                sub='五十厘高息意在锁死投机，惟财政自律定成败',
                tag='金融观察 · 财经评论员专栏',
                paragraphs=[
                    '在哈拉雷多家商业银行资金交易室，交易员们今晨正紧盯银行间外汇平台开盘动向。此前平行市场汇率已一路飙至一美元兑十至十二元，几乎达官汇两倍；昨晚第 142 号文书叠加央行将隔夜利率由一成五猛提至五成，令场外炒汇盘一度急刹车。',
                    '不过，多位经济学者向本报坦言，仅靠行政法令禁绝外币并不能凭空赋予本币购买力。上月全国年度通胀已逼近百分之一百，若国库今后再度借央行透支或准财政补贴印钞，民众避险买汇势必重来。',
                    '业内共识清晰：唯有守住财政平衡底线并扩大银行间真实外汇供给，新津元方能摆脱昔日通胀阴影。',
                ],
                continuation='（汇市与宏观专评见第十版）',
            ),
        ],
        foot_left='THE HERALD · Herald House, George Silundika Ave, Harare',
        foot_mid='Registered at the GPO as a Newspaper',
        foot_right='2019 年 6 月 25 日 · 星期二 · 第 1 版',
        btn_zh='进入第三阶段',
        btn_en_stage='STAGE III',
        btn_en_desc='LOCAL DOLLAR 2019',
    )

    return {
        'ar_s2_s3': ar_s2_s3,
        'ar_s3_s4': ar_s3_s4,
        'zw_s1_s2': zw_s1_s2,
        'zw_s2_s3': zw_s2_s3,
    }


def build_ar_s1_s2(base_dir: str, out_dir: str) -> None:
    """Copy already-approved ar_s1_s2 press textures & generate clean monochrome enamel btn_plate.png."""
    copy_base_newsprint(base_dir, out_dir)
    for fn in ('print_ink.png', 'paper_albedo.png', 'flat_preview.jpg'):
        src = os.path.join(base_dir, fn)
        if not os.path.exists(src):
            raise FileNotFoundError(f'Missing approved ar_s1_s2 file: {src}')
        shutil.copy2(src, os.path.join(out_dir, fn))
    # Verify approved ink is pure monochrome as well
    verify_pure_monochrome_ink(Image.open(os.path.join(out_dir, 'print_ink.png')).convert('RGBA'), 'ar_s1_s2')
    generate_btn_plate(
        os.path.join(out_dir, 'btn_plate.png'),
        '进入第二阶段',
        'STAGE II',
        'CONVERTIBILITY 1991',
    )
    print(f'[ar_s1_s2] Copied approved textures & generated clean monochrome btn_plate.png -> {out_dir}', flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description='Compose EKON monochrome interlude press newspapers (AR & ZW).')
    parser.add_argument('--base-dir', default=DEFAULT_BASE_DIR)
    parser.add_argument('--ref-dir', default=DEFAULT_REF_DIR)
    parser.add_argument('--out-root', default=DEFAULT_OUT_ROOT)
    parser.add_argument('--only', nargs='*', default=None, help='Optional subset of slugs to build')
    args = parser.parse_args()

    editions = build_editions()
    all_slugs = ['ar_s1_s2', 'ar_s2_s3', 'ar_s3_s4', 'zw_s1_s2', 'zw_s2_s3']
    targets = args.only if args.only else all_slugs

    seeds = {
        'ar_s2_s3': 934,
        'ar_s3_s4': 935,
        'zw_s1_s2': 936,
        'zw_s2_s3': 937,
    }

    for slug in targets:
        out_dir = os.path.join(args.out_root, slug)
        if slug == 'ar_s1_s2':
            build_ar_s1_s2(args.base_dir, out_dir)
        elif slug in editions:
            spec = editions[slug]
            copy_base_newsprint(args.base_dir, out_dir)
            ink_rgba = compose_edition_ink(spec, args.ref_dir)
            composite_ink_onto_paper(ink_rgba, out_dir, grain_seed=seeds[slug])
            generate_btn_plate(
                os.path.join(out_dir, 'btn_plate.png'),
                spec.btn_zh,
                spec.btn_en_stage,
                spec.btn_en_desc,
            )
            print(f'[{slug}] Built monochrome press textures & btn_plate.png -> {out_dir}', flush=True)
        else:
            raise ValueError(f'Unknown slug: {slug}')


if __name__ == '__main__':
    main()
