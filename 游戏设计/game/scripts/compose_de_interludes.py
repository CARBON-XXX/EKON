"""
Authentic Monochrome Historical Newspaper Press Compositor for EKON Germany Interludes.

Produces all 3 German inter-stage historical newspapers strictly matching the
approved monochrome rotary-press standard (`compose_ar_s1_s2_news.py`):
  1. de_s1_s2 — Frankfurter Zeitung und Handelsblatt, Freitag, 27. November 1936
                (81. Jahrgang Nr. 607, 20 Rpf., Preisstoppverordnung / RGBl. I S. 955)
  2. de_s2_s3 — Frankfurter Allgemeine — Zeitung für Deutschland, Samstag, 27. Juli 1957
                (Jahrgang 1957 Nr. 171, 30 Pf., Bundesbankgesetz / BGBl. I S. 745)
  3. de_s3_s4 — Frankfurter Allgemeine — Zeitung für Deutschland, Samstag, 2. Januar 1999
                (Jahrgang 1999 Nr. 1, 2,00 DM, Euro launch: 1 EUR = 1,95583 DM)

Design rules (zero deviations):
  - 100% pure monochrome charcoal-black rotary ink + coarse Ben-Day halftone grey screens ONLY.
  - Zero red, blue, or colored ink anywhere on the newspaper.
  - Authentic period German mastheads, ears, cover prices, weather, section indices, folio bar,
    datelines, continuations, contemporaneous financial quotes, and period publisher addresses.
  - Executive summary box beside the main photograph (B&W Ben-Day screen, double black frame,
    reversed black header bar, 5 classic solid black bullets, authentic German period quote).
  - Lead reportage with boxed reversed-out Drop Cap + 3 lower dispatches with unboxed Drop Caps.
  - Automated glyph coverage check, overflow/widow checks, and monochrome-ink verification.
"""
from __future__ import annotations

import os
import shutil
import sys
from dataclasses import dataclass

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCRIPT_DIR)
import surface_kit as sk  # noqa: E402

W, H = 2400, 3200
F = np.float32

FONT_SONGTI = '/System/Library/Fonts/Supplemental/Songti.ttc'
FONT_DIN_COND = '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf'
FONT_TIMES_BOLD = '/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf'
FONT_TIMES_REG = '/System/Library/Fonts/Supplemental/Times New Roman.ttf'
FONT_GEORGIA_ITALIC = '/System/Library/Fonts/Supplemental/Georgia Italic.ttf'

# Strictly monochrome rotary newsprint ink palette (zero red/blue/colored ink)
INK_BLACK = (14, 14, 14, 255)      # Deep lead-type headlines, rules & drop caps
INK_BODY = (22, 22, 22, 255)       # Main body copy & captions
INK_MID = (52, 52, 52, 255)        # Subheads, datelines, hairline rules
INK_GREY = (76, 76, 76, 255)       # Continuation lines & folio metadata
INK_REV = (232, 224, 206, 255)     # Reversed-out paper knockouts inside black bars

BASE_PAPER_DIR = (
    '/Users/zzn/.gemini/antigravity/brain/'
    '1fdf3577-213d-448f-9865-ae6f073e4525/scratch/interlude_ar_s1_s2'
)
REF_DIR = (
    '/Users/zzn/.gemini/antigravity/brain/'
    '1fdf3577-213d-448f-9865-ae6f073e4525/scratch/ref_archives'
)
OUT_ROOT = (
    '/Users/zzn/.gemini/antigravity/brain/'
    '1fdf3577-213d-448f-9865-ae6f073e4525/scratch/interludes'
)

REUSED_BASE_FILES = (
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
)

_FONT_CACHE: dict[tuple[str, int, int], ImageFont.FreeTypeFont] = {}


def font(path: str, size: int, index: int = 0) -> ImageFont.FreeTypeFont:
    key = (path, size, index)
    if key not in _FONT_CACHE:
        _FONT_CACHE[key] = ImageFont.truetype(path, size, index=index)
    return _FONT_CACHE[key]


def song_black(size: int) -> ImageFont.FreeTypeFont:
    return font(FONT_SONGTI, size, 0)


def song_bold(size: int) -> ImageFont.FreeTypeFont:
    return font(FONT_SONGTI, size, 1)


def song_reg(size: int) -> ImageFont.FreeTypeFont:
    return font(FONT_SONGTI, size, 6)


def check_font_glyphs(fnt: ImageFont.FreeTypeFont, text: str, label: str) -> None:
    """Verify every non-whitespace glyph exists in the given font (catches missing tofu boxes)."""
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
    max_w: float | None = None,
) -> float:
    check_font_glyphs(fnt, text, label or text[:16])
    w = draw.textlength(text, font=fnt)
    if max_w is not None and w > max_w + 1.0:
        raise ValueError(f'[HORIZ OVERFLOW] {label}: width={w:.1f} > max_w={max_w:.1f} ({text!r})')
    draw.text(pos, text, font=fnt, fill=fill)
    return w


def draw_mixed_centered(
    draw: ImageDraw.ImageDraw,
    cx: float,
    y: float,
    runs: list[tuple[str, ImageFont.FreeTypeFont, tuple[int, int, int, int], float]],
    label: str = 'mixed',
    max_w: float | None = None,
) -> float:
    """Render mixed-font horizontal runs centered around cx. Each run = (text, font, fill, y_offset)."""
    total_w = 0.0
    widths: list[float] = []
    for txt, fnt, _, _ in runs:
        check_font_glyphs(fnt, txt, f'{label}:{txt[:16]}')
        w = draw.textlength(txt, font=fnt)
        widths.append(w)
        total_w += w
    if max_w is not None and total_w > max_w + 1.0:
        joined = ''.join(r[0] for r in runs)
        raise ValueError(f'[HORIZ OVERFLOW] {label}: width={total_w:.1f} > max_w={max_w:.1f} ({joined!r})')
    x = cx - total_w / 2.0
    for (txt, fnt, fill, dy), w in zip(runs, widths):
        draw.text((x, y + dy), txt, font=fnt, fill=fill)
        x += w
    return total_w


def fill_halftone_box(
    canvas: Image.Image,
    box: tuple[int, int, int, int],
    density: float = 0.11,
    pitch: float = 5.5,
) -> None:
    """Authentic coarse newspaper Ben-Day halftone grey tint screen (pure black dots, zero color)."""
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


def tokenize_cjk(text: str) -> list[str]:
    """
    Tokenize CJK by character while keeping Latin/German words (incl. umlauts, ß, §,
    numbers, German „...“ quotes, hyphenated terms) intact for clean newspaper wrapping.
    """
    tokens: list[str] = []
    i, n = 0, len(text)
    open_q = '„(“'
    close_p = ',.;:!?)"”’“'
    while i < n:
        ch = text[i]
        # Attach German/Latin opening quote or paren to an immediately following Latin/digit/§ word
        if ch in open_q and i + 1 < n and (
            (ord(text[i + 1]) < 0x0250 and (text[i + 1].isalnum() or text[i + 1] == '§'))
        ):
            j = i + 1
            while j < n and (
                (ord(text[j]) < 0x0250 and (text[j].isalnum() or text[j] in ".%,+-/'’–§"))
                or (text[j] == ' ' and j > i + 1 and text[j - 1] == '§')
            ):
                j += 1
            while j < n and text[j] in close_p:
                j += 1
            tokens.append(text[i:j])
            i = j
            continue

        is_latin_word = (ord(ch) < 0x0250) and (ch.isalnum() or ch in ".%,+-/'’§")
        if is_latin_word:
            j = i + 1
            while j < n and (
                (ord(text[j]) < 0x0250 and (text[j].isalnum() or text[j] in ".%,+-/'’–"))
                or (text[j] == ' ' and text[j - 1] == '§')
            ):
                j += 1
            while j < n and text[j] in close_p:
                j += 1
            tokens.append(text[i:j])
            i = j
        else:
            tokens.append(ch)
            i += 1
    return tokens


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
    no_start = '，。；：、！？）》」”’·%,.;:!?'
    for tok in tokens:
        line_idx = len(lines)
        max_w = widths_per_line[line_idx] if line_idx < len(widths_per_line) else default_w
        cand = cur + tok
        if cur and draw.textlength(cand, font=fnt) > max_w:
            if tok in no_start:
                cur = cand
                continue
            lines.append(cur.rstrip())
            cur = tok.lstrip()
        else:
            cur = cand
    if cur:
        lines.append(cur.rstrip())
    return lines


def check_no_widow(lines: list[str], label: str, min_chars: int = 4) -> None:
    """Catch single-word or 1-3 character orphan widow lines on multi-line paragraphs."""
    if len(lines) < 2:
        return
    last = lines[-1].strip()
    effective = ''.join(ch for ch in last if not ch.isspace() and ch not in '，。；：、！？）》」”’·.,;:!?"\'()')
    if len(effective) < min_chars:
        raise ValueError(f'[WIDOW LINE] {label}: last line too short ({last!r})')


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
    widow_label: str | None = None,
) -> int:
    check_font_glyphs(fnt, text, f'wrapped:{text[:18]}')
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
        if widow_label:
            check_no_widow(lines, f'{widow_label}[p{idx}]')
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
    widow_label: str = '',
) -> int:
    """
    Typesets authentic newspaper reportage opening with an oversized Drop Cap (大字开头).
    First character of paragraph 0 sits flush-left spanning `drop_lines` text rows, with text
    wrapping cleanly around it and subsequent paragraphs indented 2 Chinese ems.
    """
    if not paragraphs:
        return y

    for p in paragraphs:
        check_font_glyphs(body_font, p, f'drop_body:{p[:16]}')

    first_para = paragraphs[0]
    drop_char = first_para[0]
    rest_first = first_para[1:]

    box_h = drop_lines * line_step - 8
    drop_size = int(box_h * (0.80 if boxed_drop else 0.94))
    drop_f = song_black(drop_size)
    check_font_glyphs(drop_f, drop_char, f'drop_cap:{drop_char}')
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
    if widow_label:
        check_no_widow(lines, f'{widow_label}[p0]')

    cy = y
    for idx, ln in enumerate(lines):
        lx = x + indent_px if idx < drop_lines else x
        draw.text((lx, cy), ln, font=body_font, fill=INK_BODY)
        cy += line_step

    cy = max(cy, y + drop_lines * line_step)
    for p_i, para in enumerate(paragraphs[1:], start=1):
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
            widow_label=(f'{widow_label}[p{p_i}]' if widow_label else None),
        )
    return cy


# =============================================================================
# AUTHENTIC MASTHEAD EXTRACTORS (PURE BLACK ROTARY INK ONLY)
# =============================================================================

def extract_fz_masthead(src_path: str, target_w: int) -> Image.Image:
    """
    Extract authentic Fraktur 'Frankfurter Zeitung und Handelsblatt.' masthead
    from de_fz_1906.jpg as razor-sharp pure black rotary ink with clean transparent ground.
    Verified pixel coordinates on 1920x2823 source: x=230..1615, y=148..368.
    """
    im = Image.open(src_path).convert('L')
    crop = im.crop((230, 148, 1615, 368))
    arr = np.asarray(crop, dtype=np.float32) / 255.0

    # Clean edge guard strips & remove the two 1906 parenthetical subtitles
    # without touching any descenders of F, f, Z, or g (verified against pixel grid)
    arr[:, :5] = 1.0
    arr[:, -5:] = 1.0
    arr[:3, :] = 1.0
    arr[191:, 100:392] = 1.0     # removes '(Frankfurter Handelszeitung.)'
    arr[184:, 995:1302] = 1.0    # removes '(Neue Frankfurter Zeitung.)'

    # Local-background-normalized threshold to remove aged newsprint grain cleanly
    bg_blur = np.asarray(crop.filter(ImageFilter.GaussianBlur(radius=28)), dtype=np.float32) / 255.0
    bg_est = np.maximum(bg_blur, 0.56)
    rel_dark = (bg_est - arr) / np.maximum(bg_est, 0.25)

    # Combine absolute darkness + relative contrast for crisp Fraktur strokes
    abs_dark = np.clip((0.56 - arr) / 0.36, 0.0, 1.0)
    rel_alpha = np.clip((rel_dark - 0.14) / 0.36, 0.0, 1.0)
    ink_alpha = np.maximum(abs_dark, rel_alpha * 0.92)
    # Crush faint background speckles while preserving strong lead-type body
    ink_alpha = np.where(ink_alpha < 0.20, 0.0, np.clip((ink_alpha - 0.12) / 0.72, 0.0, 1.0))

    # Re-apply mask cleanups after blur-based normalization
    ink_alpha[:, :5] = 0.0
    ink_alpha[:, -5:] = 0.0
    ink_alpha[:3, :] = 0.0
    ink_alpha[191:, 100:392] = 0.0
    ink_alpha[184:, 995:1302] = 0.0

    rgba = np.zeros((*arr.shape, 4), dtype=np.uint8)
    rgba[..., 0] = INK_BLACK[0]
    rgba[..., 1] = INK_BLACK[1]
    rgba[..., 2] = INK_BLACK[2]
    rgba[..., 3] = np.clip(ink_alpha * 255.0 + 0.5, 0, 255).astype(np.uint8)

    out = Image.fromarray(rgba, 'RGBA')
    bbox = out.getbbox()
    if bbox:
        out = out.crop(bbox)
    aspect = out.height / out.width
    return out.resize((target_w, int(round(target_w * aspect))), Image.LANCZOS)


def extract_faz_masthead(src_path: str, target_w: int) -> Image.Image:
    """Extract authentic Fraktur 'Frankfurter Allgemeine — Zeitung für Deutschland' as pure black ink."""
    im = Image.open(src_path).convert('RGBA')
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    arr = np.asarray(im, dtype=np.float32) / 255.0
    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    alpha = arr[..., 3] * np.clip((0.92 - lum) / 0.65, 0.0, 1.0)
    rgba = np.zeros((*lum.shape, 4), dtype=np.uint8)
    rgba[..., 0] = INK_BLACK[0]
    rgba[..., 1] = INK_BLACK[1]
    rgba[..., 2] = INK_BLACK[2]
    rgba[..., 3] = np.clip(alpha * 255.0 + 0.5, 0, 255).astype(np.uint8)

    out = Image.fromarray(rgba, 'RGBA')
    aspect = out.height / out.width
    return out.resize((target_w, int(round(target_w * aspect))), Image.LANCZOS)


# =============================================================================
# AUTHENTIC B&W ROTARY HALFTONE PHOTO PREPARERS
# =============================================================================

def to_rotary_halftone(
    gray_img: Image.Image,
    contrast: float = 1.16,
    sharpness: float = 1.25,
    cutoff: tuple[float, float] = (1.5, 1.0),
    pitch: float = 3.4,
    screen_strength: float = 0.07,
) -> Image.Image:
    """Convert a grayscale image into authentic monochrome black-ink rotary halftone RGBA."""
    g = ImageOps.autocontrast(gray_img, cutoff=cutoff)
    g = ImageEnhance.Contrast(g).enhance(contrast)
    g = ImageEnhance.Sharpness(g).enhance(sharpness)

    box_w, box_h = g.size
    lum = np.asarray(g, dtype=np.float32) / 255.0
    yy, xx = np.mgrid[0:box_h, 0:box_w].astype(np.float32)
    u = (xx * 0.7071 + yy * 0.7071) / pitch
    v = (-xx * 0.7071 + yy * 0.7071) / pitch
    screen = 0.5 + 0.5 * np.sin(2 * np.pi * u) * np.sin(2 * np.pi * v)
    lum = np.clip(lum * (1.0 - screen_strength) + (screen - 0.5) * screen_strength, 0.0, 1.0)

    ink_density = np.clip((0.97 - lum) / 0.91, 0.0, 1.0) ** 0.95 * 0.94
    rgba = np.zeros((box_h, box_w, 4), dtype=np.uint8)
    rgba[..., 0] = INK_BLACK[0]
    rgba[..., 1] = INK_BLACK[1]
    rgba[..., 2] = INK_BLACK[2]
    rgba[..., 3] = np.clip(ink_density * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, 'RGBA')


def prepare_1936_reichsbank_photo(ref_dir: str, box_w: int, box_h: int) -> Image.Image:
    """
    Prepare Bundesarchiv photo of Reichsbank Berlin on Jägerstraße.
    Verified crop (0, 82, 799, 445) matches 2.20 aspect cleanly: full neoclassical facade,
    corner roofline & street vehicles, cleanly above foreground pedestrians' heads.
    """
    im = Image.open(os.path.join(ref_dir, 'de_1936_reichsbank.jpg')).convert('L')
    crop = im.crop((0, 82, 799, 445))
    crop = crop.resize((box_w, box_h), Image.LANCZOS)
    return to_rotary_halftone(crop, contrast=1.18, sharpness=1.30, cutoff=(1.0, 1.0))


def prepare_1957_erhard_dm_composite(ref_dir: str, box_w: int, box_h: int) -> Image.Image:
    """
    Prepare authentic 1957 side-by-side archival press composite:
      - Left panel: 1957 Bundesarchiv portrait of Ludwig Erhard holding 'Wohlstand für Alle'
      - Right panel: Complete 1948-series 100 Deutsche Mark banknote (circulating in 1957)
        framed in classic period newspaper archival plate style, pure B&W halftone.
    """
    comp = Image.new('RGBA', (box_w, box_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(comp)

    # Left: Erhard portrait cropped cleanly (0, 55, 591, 670) -> aspect 0.961 -> width 574
    erhard_w = 572
    im_e = Image.open(os.path.join(ref_dir, 'de_1957_erhard.jpg')).convert('L')
    crop_e = im_e.crop((0, 55, 591, 670)).resize((erhard_w, box_h), Image.LANCZOS)
    e_rgba = to_rotary_halftone(crop_e, contrast=1.15, sharpness=1.22, cutoff=(1.2, 0.8))
    comp.alpha_composite(e_rgba, (0, 0))

    # Vertical newspaper composite gutter between left photo & right banknote plate
    gut_x0 = erhard_w
    gut_w = 10
    draw.rectangle((gut_x0, 0, gut_x0 + gut_w, box_h), fill=INK_BLACK)

    # Right: archival plate panel for 100 DM banknote
    rx0 = gut_x0 + gut_w
    rw = box_w - rx0  # 734
    fill_halftone_box(comp, (rx0, 0, box_w, box_h), density=0.085, pitch=4.8)
    draw.rectangle((rx0 + 10, 10, box_w - 10, box_h - 10), outline=INK_BLACK, width=2)

    # Header bar inside banknote plate
    draw.rectangle((rx0 + 10, 10, box_w - 10, 60), fill=INK_BLACK)
    hdr_txt = 'BANKNOTE · SERIE 1948 · 100 DEUTSCHE MARK'
    hdr_f = font(FONT_TIMES_BOLD, 22)
    draw_text_checked(
        draw,
        (rx0 + (rw - draw.textlength(hdr_txt, font=hdr_f)) / 2, 23),
        hdr_txt,
        hdr_f,
        INK_REV,
        'dm_plate_hdr',
        max_w=rw - 32,
    )

    # Full uncropped 100 DM banknote centered cleanly with crisp frame
    im_dm = Image.open(os.path.join(ref_dir, 'de_1957_100dm.jpg')).convert('L')
    dm_w = rw - 52  # 682
    dm_h = int(round(dm_w * im_dm.height / im_dm.width))  # ~294
    dm_x = rx0 + (rw - dm_w) // 2
    dm_y = 92
    # Subtle press drop-shadow block behind banknote
    draw.rectangle((dm_x + 6, dm_y + 6, dm_x + dm_w + 6, dm_y + dm_h + 6), fill=(14, 14, 14, 72))
    draw.rectangle((dm_x - 3, dm_y - 3, dm_x + dm_w + 3, dm_y + dm_h + 3), fill=INK_REV, outline=INK_BLACK, width=3)
    dm_resized = im_dm.resize((dm_w, dm_h), Image.LANCZOS)
    dm_rgba = to_rotary_halftone(dm_resized, contrast=1.22, sharpness=1.35, cutoff=(1.5, 1.5), pitch=3.2)
    comp.alpha_composite(dm_rgba, (dm_x, dm_y))

    # Period bilingual archival annotation under the banknote
    ann_y = dm_y + dm_h + 30
    draw.line((rx0 + 34, ann_y, box_w - 34, ann_y), fill=INK_BLACK, width=2)
    l1 = '一九四八年币改发行之百元德国马克现钞'
    l2 = '八月一日起唯一法定发钞权移交德意志联邦银行'
    l3 = 'Bank deutscher Länder  →  Deutsche Bundesbank (Frankfurt a. M.)'
    f_zh_b = song_black(25)
    f_zh_r = song_bold(22)
    f_de = font(FONT_TIMES_BOLD, 20)
    draw_text_checked(draw, (rx0 + (rw - draw.textlength(l1, font=f_zh_b)) / 2, ann_y + 18), l1, f_zh_b, INK_BLACK, 'dm_l1', rw - 40)
    draw_text_checked(draw, (rx0 + (rw - draw.textlength(l2, font=f_zh_r)) / 2, ann_y + 56), l2, f_zh_r, INK_BODY, 'dm_l2', rw - 40)
    draw_text_checked(draw, (rx0 + (rw - draw.textlength(l3, font=f_de)) / 2, ann_y + 96), l3, f_de, INK_MID, 'dm_l3', rw - 40)

    return comp


def prepare_1999_eurotower_composite(ref_dir: str, box_w: int, box_h: int) -> Image.Image:
    """
    Prepare 1999.01.02 Eurotower Frankfurt photo + official 11-state irrevocable conversion
    rate table (Council Reg. EC 2866/98, Dec 31, 1998) — pure B&W rotary halftone.
    Cropping (0, 26, 1280, 756) preserves ALL 12 stars + Euro sculpture + Eurotower skyline
    while cleanly excluding the summer pedestrian at y=780..910!
    """
    comp = Image.new('RGBA', (box_w, box_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(comp)

    # Left photo: 1044 x 598 (aspect 1.746 matching 1280 / 730 = 1.753)
    photo_w = 1042
    im = Image.open(os.path.join(ref_dir, 'de_1999_eurotower.jpg'))
    # Custom luminance weighting so blue Euro & yellow stars have crisp journalistic B&W separation
    rgb = np.asarray(im.convert('RGB'), dtype=np.float32)
    gray_arr = np.clip(0.22 * rgb[..., 0] + 0.56 * rgb[..., 1] + 0.22 * rgb[..., 2], 0, 255).astype(np.uint8)
    gray = Image.fromarray(gray_arr, 'L').crop((0, 26, 1280, 756)).resize((photo_w, box_h), Image.LANCZOS)
    p_rgba = to_rotary_halftone(gray, contrast=1.18, sharpness=1.28, cutoff=(1.2, 0.8))
    comp.alpha_composite(p_rgba, (0, 0))

    # Divider
    gut_x0 = photo_w
    gut_w = 8
    draw.rectangle((gut_x0, 0, gut_x0 + gut_w, box_h), fill=INK_BLACK)

    # Right narrow official Euro-11 irrevocable conversion rate table (authentic Jan 2, 1999 graphic!)
    tx0 = gut_x0 + gut_w
    tw = box_w - tx0  # 266
    fill_halftone_box(comp, (tx0, 0, box_w, box_h), density=0.060, pitch=5.0)
    draw.rectangle((tx0 + 6, 6, box_w - 6, box_h - 6), outline=INK_BLACK, width=2)
    draw.rectangle((tx0 + 6, 6, box_w - 6, 74), fill=INK_BLACK)

    th1 = '十一国法定锁汇'
    th2 = '1 EURO ='
    f_th1 = song_black(23)
    f_th2 = font(FONT_TIMES_BOLD, 21)
    draw_text_checked(draw, (tx0 + (tw - draw.textlength(th1, font=f_th1)) / 2, 13), th1, f_th1, INK_REV, 'eur_th1', tw - 16)
    draw_text_checked(draw, (tx0 + (tw - draw.textlength(th2, font=f_th2)) / 2, 44), th2, f_th2, INK_REV, 'eur_th2', tw - 16)

    # Official irrevocable conversion rates fixed 31 Dec 1998 (EU Council Regulation 2866/98)
    rates = [
        ('DEM', '1,95583', True),
        ('FRF', '6,55957', False),
        ('ITL', '1936,27', False),
        ('ESP', '166,386', False),
        ('NLG', '2,20371', False),
        ('BEF', '40,3399', False),
        ('ATS', '13,7603', False),
        ('PTE', '200,482', False),
        ('FIM', '5,94573', False),
        ('IEP', '0,787564', False),
        ('LUF', '40,3399', False),
    ]
    ry = 86
    step = 42
    f_code_b = font(FONT_TIMES_BOLD, 23)
    f_code = font(FONT_TIMES_BOLD, 20)
    f_val_b = font(FONT_TIMES_BOLD, 23)
    f_val = font(FONT_TIMES_REG, 21)

    for idx, (code, val, highlight) in enumerate(rates):
        if highlight:
            draw.rectangle((tx0 + 12, ry - 3, box_w - 12, ry + 32), fill=INK_BLACK)
            draw_text_checked(draw, (tx0 + 22, ry + 1), code, f_code_b, INK_REV, f'eur_c_{idx}')
            vw = draw.textlength(val, font=f_val_b)
            draw_text_checked(draw, (box_w - 22 - vw, ry + 1), val, f_val_b, INK_REV, f'eur_v_{idx}')
        else:
            draw_text_checked(draw, (tx0 + 22, ry + 3), code, f_code, INK_BLACK, f'eur_c_{idx}')
            vw = draw.textlength(val, font=f_val)
            draw_text_checked(draw, (box_w - 22 - vw, ry + 3), val, f_val, INK_BODY, f'eur_v_{idx}')
            if idx < len(rates) - 1:
                draw.line((tx0 + 18, ry + 35, box_w - 18, ry + 35), fill=INK_MID, width=1)
        ry += step

    foot_t = '欧盟理事会 1998.12.31 定盘'
    f_ft = song_bold(17)
    draw_text_checked(draw, (tx0 + (tw - draw.textlength(foot_t, font=f_ft)) / 2, box_h - 32), foot_t, f_ft, INK_MID, 'eur_ft', tw - 14)

    return comp


# =============================================================================
# ENAMEL BUTTON PLATE (DARK-CHARCOAL / CREAM ENAMEL — ZERO RED)
# =============================================================================

def make_btn_plate(out_path: str, zh_label: str, en_label: str) -> None:
    """
    Generate 720x440 RGB recessed enamel nameplate matching `interlude_ar_s1_s2/btn_plate.png`
    geometry, strictly styled in dark-charcoal & warm cream enamel (zero red accent).
    """
    bw, bh = 720, 440
    bg_cream = (206, 194, 166)
    charcoal_dark = (28, 25, 21)
    charcoal_frame = (42, 36, 30)
    charcoal_rule = (54, 48, 40)
    charcoal_sub = (70, 62, 50)

    img = Image.new('RGB', (bw, bh), bg_cream)
    draw = ImageDraw.Draw(img)

    # Outer thick frame (x=18..23) & inner hairline frame (x=30..31)
    draw.rectangle((18, 18, bw - 19, bh - 19), outline=charcoal_frame, width=6)
    draw.rectangle((30, 30, bw - 31, bh - 31), outline=charcoal_frame, width=2)

    # Main Chinese stage text
    f_zh = song_black(92)
    check_font_glyphs(f_zh, zh_label, f'btn_zh:{zh_label}')
    zh_bbox = draw.textbbox((0, 0), zh_label, font=f_zh)
    zw, zh_h = zh_bbox[2] - zh_bbox[0], zh_bbox[3] - zh_bbox[1]
    draw.text(((bw - zw) / 2 - zh_bbox[0], 178 - zh_h / 2 - zh_bbox[1]), zh_label, font=f_zh, fill=charcoal_dark)

    # Dark-charcoal etched divider rule
    draw.rectangle((96, 247, bw - 96, 251), fill=charcoal_rule)

    # English stage & historical subtitle
    f_en = font(FONT_DIN_COND, 44)
    check_font_glyphs(f_en, en_label, f'btn_en:{en_label}')
    en_bbox = draw.textbbox((0, 0), en_label, font=f_en)
    ew = en_bbox[2] - en_bbox[0]
    while ew > bw - 120:
        f_en = font(FONT_DIN_COND, f_en.size - 2)
        en_bbox = draw.textbbox((0, 0), en_label, font=f_en)
        ew = en_bbox[2] - en_bbox[0]
    eh = en_bbox[3] - en_bbox[1]
    draw.text(((bw - ew) / 2 - en_bbox[0], 295 - eh / 2 - en_bbox[1]), en_label, font=f_en, fill=charcoal_sub)

    img.save(out_path)


# =============================================================================
# NEWSPAPER SPECIFICATION MODEL & COMPOSER
# =============================================================================

@dataclass
class DispatchSpec:
    head: str
    sub: str
    tag: str
    paragraphs: list[str]
    ref: str


@dataclass
class NewspaperSpec:
    slug: str
    masthead_kind: str  # 'fz' | 'faz'
    masthead_top_note: str
    masthead_sub: str
    left_ear_label_de: str
    left_ear_label_zh: str
    price_txt: str
    left_ear_lines: list[str]
    vol_txt: str
    date_zh: str
    weekday_zh: str
    date_de_short: str
    right_ear_lines: list[str]
    folio_left: str
    folio_center: str
    folio_right: str
    kicker_de: str
    kicker_zh: str
    h1_zh: str
    h1_size: int
    h1_tracking: int
    h1_de: str
    h1_de_size: int
    deck_lines: list[str]
    photo_kind: str  # '1936' | '1957' | '1999'
    photo_credit: str
    photo_caption: str
    lead_head: str
    lead_byline: str
    lead_subcol1: list[str]
    lead_subcol2: str
    lead_cont: str
    sum_head: str
    sum_sub_de: str
    sum_sub_zh: str
    summary_items: list[tuple[str, str]]
    de_quote: str
    sum_ref: str
    ticker_items: list[str]
    dispatches: list[DispatchSpec]
    foot_left: str
    foot_mid: str
    foot_right: str
    btn_zh: str
    btn_en: str
    grain_seed: int


def verify_pure_monochrome(ink_rgba: Image.Image, slug: str) -> None:
    """Assert ZERO non-monochrome colored pixels exist in print_ink.png."""
    arr = np.asarray(ink_rgba, dtype=np.int16)
    mask = arr[..., 3] > 0
    if not np.any(mask):
        raise ValueError(f'[{slug}] print_ink.png is completely empty!')
    rgb = arr[mask, :3]
    # Check chroma spread max(R,G,B) - min(R,G,B):
    # Pure black/grey ink has spread == 0; INK_REV=(232,224,206) has spread == 26 with R>=G>=B warm paper tint
    spread = rgb.max(axis=1) - rgb.min(axis=1)
    # Allow exact INK_REV pixels (and AA blends between INK_BLACK and INK_REV along warm paper axis)
    is_neutral = spread <= 2
    is_rev_blend = (
        (rgb[:, 0] >= rgb[:, 1])
        & (rgb[:, 1] >= rgb[:, 2])
        & (spread <= 27)
        & ((rgb[:, 0] - rgb[:, 1]) <= 10)
    )
    bad = ~(is_neutral | is_rev_blend)
    if np.any(bad):
        sample = rgb[bad][:5].tolist()
        raise ValueError(f'[{slug}] COLOR INK DETECTED! {int(bad.sum())} pixels, samples={sample}')


def compose_ink_layer(spec: NewspaperSpec, ref_dir: str) -> Image.Image:
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    ML, MR = 112, W - 112
    INNER_W = MR - ML  # 2176

    # =========================================================================
    # A. AUTHENTIC GERMAN MASTHEAD, PERIOD EARS & FOLIO BAR (y = 52 .. 474)
    # =========================================================================
    ear_top, ear_bot = 74, 378
    ear_w = 446
    left_ear = (ML, ear_top, ML + ear_w, ear_bot)
    right_ear = (MR - ear_w, ear_top, MR, ear_bot)
    center_x0 = left_ear[2] + 34
    center_x1 = right_ear[0] - 34
    center_w = center_x1 - center_x0  # 1216

    # Extract authentic Fraktur German masthead cleanly into pure black ink
    mast_target_w = 1172
    if spec.masthead_kind == 'fz':
        mast = extract_fz_masthead(os.path.join(ref_dir, 'de_fz_1906.jpg'), target_w=mast_target_w)
    else:
        mast = extract_faz_masthead(os.path.join(ref_dir, 'de_faz_logo.png'), target_w=mast_target_w)

    mx = (W - mast.width) // 2
    # Place top period ornament line cleanly above masthead
    top_f = font(FONT_TIMES_BOLD, 21)
    top_w = draw.textlength(spec.masthead_top_note, font=top_f)
    top_y = 66
    draw_text_checked(draw, ((W - top_w) / 2, top_y), spec.masthead_top_note, top_f, INK_MID, f'{spec.slug}_top_note', center_w)
    draw.line((center_x0 + 18, top_y + 13, (W - top_w) / 2 - 22, top_y + 13), fill=INK_MID, width=2)
    draw.line(((W + top_w) / 2 + 22, top_y + 13, center_x1 - 18, top_y + 13), fill=INK_MID, width=2)

    # Center masthead vertically between top note and subtitle
    my = 104 + max(0, (226 - mast.height) // 2)
    canvas.alpha_composite(mast, (mx, my))

    # Decorative hairline and Chinese newspaper masthead identity line
    sub_y = 348
    draw.line((center_x0 + 60, sub_y - 12, center_x1 - 60, sub_y - 12), fill=INK_MID, width=1)
    sub_f = song_bold(26)
    draw_text_checked(
        draw,
        ((W - draw.textlength(spec.masthead_sub, font=sub_f)) / 2, sub_y),
        spec.masthead_sub,
        sub_f,
        INK_MID,
        f'{spec.slug}_masthead_sub',
        max_w=center_w,
    )

    # Left ear: purely authentic period cover price & local weather
    draw.rectangle(left_ear, outline=INK_BLACK, width=3)
    draw.line((left_ear[0] + 18, ear_top + 156, left_ear[2] - 18, ear_top + 156), fill=INK_MID, width=2)
    le_cx = (left_ear[0] + left_ear[2]) / 2

    draw_mixed_centered(
        draw,
        le_cx,
        ear_top + 20,
        [
            (spec.left_ear_label_de, font(FONT_TIMES_BOLD, 22), INK_MID, 1),
            (f' · {spec.left_ear_label_zh}', song_bold(21), INK_MID, 0),
        ],
        f'{spec.slug}_le_lbl',
        max_w=ear_w - 24,
    )
    pf = font(FONT_TIMES_BOLD, 64)
    draw_text_checked(
        draw,
        (le_cx - draw.textlength(spec.price_txt, font=pf) / 2, ear_top + 62),
        spec.price_txt,
        pf,
        INK_BLACK,
        f'{spec.slug}_price',
        max_w=ear_w - 24,
    )
    le_ys = [ear_top + 174, ear_top + 214, ear_top + 254]
    le_styles = [(song_reg(22), INK_BODY), (song_reg(21), INK_MID), (song_reg(21), INK_GREY)]
    for txt, ly, (fnt, col) in zip(spec.left_ear_lines, le_ys, le_styles):
        draw_text_checked(
            draw,
            (le_cx - draw.textlength(txt, font=fnt) / 2, ly),
            txt,
            fnt,
            col,
            f'{spec.slug}_le',
            max_w=ear_w - 20,
        )

    # Right ear: authentic Volume, Issue, Date & Section Index
    draw.rectangle(right_ear, outline=INK_BLACK, width=3)
    draw.line((right_ear[0] + 18, ear_top + 166, right_ear[2] - 18, ear_top + 166), fill=INK_MID, width=2)
    re_cx = (right_ear[0] + right_ear[2]) / 2

    vol_f = font(FONT_TIMES_BOLD, 25)
    draw_text_checked(
        draw,
        (re_cx - draw.textlength(spec.vol_txt, font=vol_f) / 2, ear_top + 20),
        spec.vol_txt,
        vol_f,
        INK_BLACK,
        f'{spec.slug}_vol',
        max_w=ear_w - 20,
    )

    date_f = song_black(35)
    draw_text_checked(
        draw,
        (re_cx - draw.textlength(spec.date_zh, font=date_f) / 2, ear_top + 66),
        spec.date_zh,
        date_f,
        INK_BLACK,
        f'{spec.slug}_date',
        max_w=ear_w - 20,
    )

    draw_mixed_centered(
        draw,
        re_cx,
        ear_top + 122,
        [
            (f'{spec.weekday_zh} · ', song_bold(21), INK_MID, 0),
            (spec.date_de_short, font(FONT_TIMES_BOLD, 22), INK_MID, 1),
        ],
        f'{spec.slug}_re_day',
        max_w=ear_w - 20,
    )

    re_ys = [ear_top + 184, ear_top + 222, ear_top + 258]
    re_styles = [(song_bold(21), INK_BODY), (song_reg(20), INK_MID), (song_reg(20), INK_GREY)]
    for txt, ly, (fnt, col) in zip(spec.right_ear_lines, re_ys, re_styles):
        draw_text_checked(
            draw,
            (re_cx - draw.textlength(txt, font=fnt) / 2, ly),
            txt,
            fnt,
            col,
            f'{spec.slug}_re',
            max_w=ear_w - 20,
        )

    # Full-width Broadsheet Folio Strip directly under masthead
    fy_top = 414
    draw.rectangle((ML, fy_top, MR, fy_top + 8), fill=INK_BLACK)
    folio_f = song_bold(22)
    f_c_font = font(FONT_TIMES_BOLD, 22)
    draw_text_checked(draw, (ML + 8, fy_top + 17), spec.folio_left, folio_f, INK_BODY, f'{spec.slug}_folio_l')
    draw_text_checked(
        draw,
        ((W - draw.textlength(spec.folio_center, font=f_c_font)) / 2, fy_top + 18),
        spec.folio_center,
        f_c_font,
        INK_BLACK,
        f'{spec.slug}_folio_c',
    )
    draw_text_checked(
        draw,
        (MR - draw.textlength(spec.folio_right, font=folio_f) - 8, fy_top + 17),
        spec.folio_right,
        folio_f,
        INK_BODY,
        f'{spec.slug}_folio_r',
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
            (spec.kicker_de, font(FONT_TIMES_BOLD, 26), INK_BLACK, 2),
            (f'　·　{spec.kicker_zh}', song_bold(26), INK_BLACK, 0),
        ],
        f'{spec.slug}_kicker',
        max_w=INNER_W - 20,
    )
    draw.line(((W - kw) / 2, y + 40, (W + kw) / 2, y + 40), fill=INK_BLACK, width=3)

    # Monumental Chinese headline
    h1_f = song_black(spec.h1_size)
    check_font_glyphs(h1_f, spec.h1_zh, f'{spec.slug}_h1')
    chars = list(spec.h1_zh)
    total_w = sum(draw.textlength(c, font=h1_f) for c in chars) + spec.h1_tracking * (len(chars) - 1)
    assert total_w <= INNER_W - 40, f'H1 too wide: {total_w}'
    # Vertically center H1 neatly inside y=546..760 band regardless of font size
    h1_y = 546 + max(0, (192 - spec.h1_size) // 2)
    cx = (W - total_w) / 2
    for c in chars:
        draw.text((cx, h1_y), c, font=h1_f, fill=INK_BLACK)
        cx += draw.textlength(c, font=h1_f) + spec.h1_tracking

    # Authentic German banner headline underneath with bold flanking rules
    de_y = 776 + max(0, (72 - spec.h1_de_size) // 2)
    de_f = font(FONT_DIN_COND, spec.h1_de_size)
    check_font_glyphs(de_f, spec.h1_de, f'{spec.slug}_de_h1')
    de_w = draw.textlength(spec.h1_de, font=de_f)
    assert de_w <= INNER_W - 140, f'DE headline too wide: {de_w}'
    de_x = (W - de_w) / 2
    draw.text((de_x, de_y), spec.h1_de, font=de_f, fill=INK_BLACK)
    bar_mid_y = de_y + int(spec.h1_de_size * 0.43)
    draw.rectangle((ML + 20, bar_mid_y, de_x - 30, bar_mid_y + 7), fill=INK_BLACK)
    draw.rectangle((de_x + de_w + 30, bar_mid_y, MR - 20, bar_mid_y + 7), fill=INK_BLACK)

    # Classic two-line subhead deck
    y = 872
    df = song_bold(35)
    for idx, dl in enumerate(spec.deck_lines):
        draw_text_checked(
            draw,
            ((W - draw.textlength(dl, font=df)) / 2, y),
            dl,
            df,
            INK_BODY,
            f'{spec.slug}_deck_{idx}',
            max_w=INNER_W - 16,
        )
        y += 48

    y += 10
    draw.line((ML, y, MR, y), fill=INK_BLACK, width=5)
    draw.line((ML, y + 8, MR, y + 8), fill=INK_BLACK, width=2)

    # =========================================================================
    # C. MIDDLE SECTION (y = 1018 .. 2236)
    #    Left 61%: Authentic Archival Photo + Lead Reportage (boxed Drop Cap)
    #    Right 39%: Retained Executive Summary Box beside photo (pure B&W!)
    # =========================================================================
    sec_top = 1018
    left_x0, left_x1 = ML, 1438
    left_w = left_x1 - left_x0  # 1326
    div_x = 1468
    right_x0, right_x1 = 1498, MR
    right_w = right_x1 - right_x0  # 790
    sec_bot = 2236

    # --- Left Top: Authentic News Photograph ---
    px0, py0 = left_x0, sec_top
    pw, ph = left_w, 608
    draw.rectangle((px0, py0, px0 + pw, py0 + ph), outline=INK_BLACK, width=4)
    if spec.photo_kind == '1936':
        photo_rgba = prepare_1936_reichsbank_photo(ref_dir, pw - 10, ph - 10)
    elif spec.photo_kind == '1957':
        photo_rgba = prepare_1957_erhard_dm_composite(ref_dir, pw - 10, ph - 10)
    else:
        photo_rgba = prepare_1999_eurotower_composite(ref_dir, pw - 10, ph - 10)
    canvas.alpha_composite(photo_rgba, (px0 + 5, py0 + 5))

    # Authentic archive/wire credit flush-right under photo
    cf = font(FONT_TIMES_BOLD, 21)
    cw = draw.textlength(spec.photo_credit, font=cf)
    draw_text_checked(draw, (px0 + pw - cw, py0 + ph + 11), spec.photo_credit, cf, INK_MID, f'{spec.slug}_credit')

    # Authentic period journalistic caption
    cap_end = draw_wrapped(
        draw,
        left_x0,
        py0 + ph + 9,
        spec.photo_caption,
        song_bold(25),
        left_w - int(cw) - 26,
        INK_BODY,
        34,
        widow_label=f'{spec.slug}_caption',
    )
    draw.line((left_x0, cap_end + 8, left_x1, cap_end + 8), fill=INK_MID, width=2)

    # --- Left Bottom: LEAD REPORTAGE (2 sub-columns, boxed reversed Drop Cap) ---
    lead_y0 = cap_end + 20
    draw_text_checked(
        draw,
        (left_x0, lead_y0),
        spec.lead_head,
        song_black(36),
        INK_BLACK,
        f'{spec.slug}_lead_h',
        max_w=left_w,
    )
    byline_y = lead_y0 + 48
    draw_text_checked(draw, (left_x0, byline_y), spec.lead_byline, song_bold(23), INK_MID, f'{spec.slug}_lead_byline')
    draw.line((left_x0, byline_y + 32, left_x0 + 540, byline_y + 32), fill=INK_MID, width=1)

    lead_body_y = byline_y + 44
    sub_gap = 34
    sub_w = (left_w - sub_gap) // 2  # 646
    s1_x = left_x0
    s2_x = left_x0 + sub_w + sub_gap
    draw.line((s1_x + sub_w + sub_gap // 2, lead_body_y + 2, s1_x + sub_w + sub_gap // 2, sec_bot - 6), fill=INK_MID, width=1)

    body_f = song_reg(27)
    body_step = 38

    s1_end = draw_drop_cap_article(
        draw,
        s1_x,
        lead_body_y,
        sub_w,
        spec.lead_subcol1,
        body_f,
        body_step,
        drop_lines=3,
        boxed_drop=True,
        para_gap=10,
        widow_label=f'{spec.slug}_lead1',
    )

    s2_end = draw_wrapped(
        draw,
        s2_x,
        lead_body_y,
        spec.lead_subcol2,
        body_f,
        sub_w,
        INK_BODY,
        body_step,
        indent_first='　　',
        para_gap=10,
        widow_label=f'{spec.slug}_lead2',
    )
    draw_text_checked(
        draw,
        (s2_x + sub_w - draw.textlength(spec.lead_cont, font=song_bold(22)), sec_bot - 26),
        spec.lead_cont,
        song_bold(22),
        INK_GREY,
        f'{spec.slug}_cont_lead',
    )

    # Vertical rule separating left reportage & right summary box
    draw.line((div_x, sec_top, div_x, sec_bot), fill=INK_BLACK, width=3)

    # --- Right Column: RETAINED EXECUTIVE SUMMARY BOX BESIDE PHOTO (Pure Monochrome!) ---
    fill_halftone_box(canvas, (right_x0, sec_top, right_x1, sec_bot), density=0.070, pitch=5.2)
    draw.rectangle((right_x0, sec_top, right_x1, sec_bot), outline=INK_BLACK, width=4)
    draw.rectangle((right_x0 + 8, sec_top + 8, right_x1 - 8, sec_bot - 8), outline=INK_BLACK, width=1)

    draw.rectangle((right_x0 + 8, sec_top + 8, right_x1 - 8, sec_top + 76), fill=INK_BLACK)
    sh_f = song_black(35)
    draw_text_checked(
        draw,
        (right_x0 + (right_w - draw.textlength(spec.sum_head, font=sh_f)) / 2, sec_top + 22),
        spec.sum_head,
        sh_f,
        INK_REV,
        f'{spec.slug}_sum_head',
        max_w=right_w - 32,
    )
    draw_mixed_centered(
        draw,
        (right_x0 + right_x1) / 2,
        sec_top + 88,
        [
            (spec.sum_sub_de, font(FONT_TIMES_BOLD, 22), INK_MID, 1),
            (f' · {spec.sum_sub_zh}', song_bold(22), INK_MID, 0),
        ],
        f'{spec.slug}_sum_sub',
        max_w=right_w - 40,
    )
    draw.line((right_x0 + 28, sec_top + 122, right_x1 - 28, sec_top + 122), fill=INK_BLACK, width=2)

    sy = sec_top + 158
    s_pad = 28
    sw_in = right_w - 2 * s_pad

    for idx, (stitle, sbody) in enumerate(spec.summary_items):
        draw.ellipse((right_x0 + s_pad, sy + 12, right_x0 + s_pad + 14, sy + 26), fill=INK_BLACK)
        draw_text_checked(
            draw,
            (right_x0 + s_pad + 24, sy),
            stitle,
            song_black(34),
            INK_BLACK,
            f'{spec.slug}_sum_t_{idx}',
            max_w=sw_in - 24,
        )
        sy += 48
        sy = draw_wrapped(
            draw,
            right_x0 + s_pad + 24,
            sy,
            sbody,
            song_reg(28),
            sw_in - 24,
            INK_BODY,
            42,
            widow_label=f'{spec.slug}_sum_{idx}',
        )
        if idx < len(spec.summary_items) - 1:
            sy += 26
            for dx in range(right_x0 + s_pad, right_x1 - s_pad, 10):
                draw.line((dx, sy, dx + 4, sy), fill=INK_MID, width=2)
            sy += 30

    quote_y = sec_bot - 134
    draw.line((right_x0 + s_pad, quote_y, right_x1 - s_pad, quote_y), fill=INK_BLACK, width=2)
    q_end = draw_wrapped(
        draw,
        right_x0 + s_pad,
        quote_y + 12,
        spec.de_quote,
        font(FONT_GEORGIA_ITALIC, 21),
        sw_in,
        INK_MID,
        28,
        widow_label=f'{spec.slug}_de_quote',
    )
    draw_text_checked(
        draw,
        (right_x0 + (right_w - draw.textlength(spec.sum_ref, font=song_bold(22))) / 2, sec_bot - 36),
        spec.sum_ref,
        song_bold(22),
        INK_BLACK,
        f'{spec.slug}_sum_ref',
        max_w=right_w - 32,
    )

    # =========================================================================
    # D. AUTHENTIC MONOCHROME MARKET QUOTATIONS BAND (y = 2258 .. 2324)
    # =========================================================================
    tk_y = 2258
    draw.rectangle((ML, tk_y, MR, tk_y + 6), fill=INK_BLACK)
    draw.line((ML, tk_y + 64, MR, tk_y + 64), fill=INK_BLACK, width=4)
    fill_halftone_box(canvas, (ML, tk_y + 6, MR, tk_y + 64), density=0.058, pitch=5.0)

    tf_lbl = song_black(25)
    tf_val = song_bold(25)
    for t in spec.ticker_items:
        check_font_glyphs(tf_val, t, f'{spec.slug}_ticker')
    widths = [draw.textlength(t, font=(tf_lbl if i == 0 else tf_val)) for i, t in enumerate(spec.ticker_items)]
    sep = '　·　'
    sep_w = draw.textlength(sep, font=tf_val)
    total_tk = sum(widths) + sep_w * (len(spec.ticker_items) - 1)
    assert total_tk <= INNER_W - 16, f'[{spec.slug}] Ticker overflow: {total_tk:.1f} > {INNER_W - 16}'
    tx = ML + (INNER_W - total_tk) / 2
    for i, item in enumerate(spec.ticker_items):
        f_use = tf_lbl if i == 0 else tf_val
        draw.text((tx, tk_y + 20), item, font=f_use, fill=INK_BLACK)
        tx += widths[i]
        if i < len(spec.ticker_items) - 1:
            draw.text((tx, tk_y + 20), sep, font=tf_val, fill=INK_MID)
            tx += sep_w

    # =========================================================================
    # E. LOWER THREE-COLUMN JOURNALISTIC DISPATCHES (y = 2346 .. 3048)
    #    Each dispatch opens with an oversized unboxed Drop Cap (无框大字开头)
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
        draw_text_checked(draw, (cx0, low_y0), disp.head, song_black(37), INK_BLACK, f'{spec.slug}_col_h_{idx}', max_w=col_w)
        draw_text_checked(draw, (cx0, low_y0 + 47), disp.sub, song_bold(24), INK_MID, f'{spec.slug}_col_s_{idx}', max_w=col_w)
        draw.line((cx0, low_y0 + 81, cx0 + col_w, low_y0 + 81), fill=INK_BLACK, width=2)
        draw_text_checked(draw, (cx0, low_y0 + 89), disp.tag, song_bold(21), INK_GREY, f'{spec.slug}_col_tag_{idx}', max_w=col_w)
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
            widow_label=f'{spec.slug}_col{idx + 1}',
        )
        col_ends.append(end_y)
        draw_text_checked(
            draw,
            (cx0 + col_w - draw.textlength(disp.ref, font=song_bold(21)), low_y1 - 24),
            disp.ref,
            song_bold(21),
            INK_GREY,
            f'{spec.slug}_col_ref_{idx}',
        )

    # =========================================================================
    # F. AUTHENTIC PERIOD PUBLISHER FOOTER (y = 3068 .. 3124)
    # =========================================================================
    fy = 3068
    draw.line((ML, fy, MR, fy), fill=INK_BLACK, width=3)
    draw.line((ML, fy + 6, MR, fy + 6), fill=INK_BLACK, width=1)
    ff_en = font(FONT_TIMES_REG, 22)
    ff_zh = song_reg(22)
    w_l = draw_text_checked(draw, (ML + 4, fy + 16), spec.foot_left, ff_en, INK_GREY, f'{spec.slug}_foot_l')
    w_m = draw.textlength(spec.foot_mid, font=ff_en)
    w_r = draw.textlength(spec.foot_right, font=ff_zh)
    # Place center metadata nicely in the available space between left publisher & right date
    mid_x = max(ML + 4 + w_l + 36, (W - w_m) / 2 + 40)
    assert mid_x + w_m + 30 < MR - w_r - 4, f'[{spec.slug}] Footer overlap!'
    draw_text_checked(draw, (mid_x, fy + 16), spec.foot_mid, ff_en, INK_GREY, f'{spec.slug}_foot_m')
    draw_text_checked(draw, (MR - w_r - 4, fy + 16), spec.foot_right, ff_zh, INK_GREY, f'{spec.slug}_foot_r')

    # Strict vertical layout diagnostics & assertions
    print(
        f'[{spec.slug}] LAYOUT: s1_end={s1_end} (max {sec_bot - 10}), s2_end={s2_end} (max {sec_bot - 28}), '
        f'sum_end={sy} (max {quote_y - 8}), quote_end={q_end} (max {sec_bot - 36}), '
        f'cols={col_ends} (max {low_y1 - 26})',
        flush=True,
    )
    assert s1_end <= sec_bot - 10, f'[{spec.slug}] Lead subcol 1 overflow: {s1_end} > {sec_bot - 10}'
    assert s2_end <= sec_bot - 28, f'[{spec.slug}] Lead subcol 2 overflow: {s2_end} > {sec_bot - 28}'
    assert sy <= quote_y - 8, f'[{spec.slug}] Summary box overflow into quote: {sy} > {quote_y - 8}'
    assert q_end <= sec_bot - 36, f'[{spec.slug}] German quote overflow into ref line: {q_end} > {sec_bot - 36}'
    for i, cy in enumerate(col_ends):
        assert cy <= low_y1 - 26, f'[{spec.slug}] Lower column {i + 1} overflow: {cy} > {low_y1 - 26}'

    verify_pure_monochrome(canvas, spec.slug)
    return canvas


def build_edition(spec: NewspaperSpec, base_dir: str = BASE_PAPER_DIR, ref_dir: str = REF_DIR, out_root: str = OUT_ROOT) -> str:
    out_dir = os.path.join(out_root, spec.slug)
    os.makedirs(out_dir, exist_ok=True)

    # 1. Reuse base newsprint, under-sheet, felt, and dossier slip textures
    for fname in REUSED_BASE_FILES:
        src = os.path.join(base_dir, fname)
        dst = os.path.join(out_dir, fname)
        if not os.path.exists(src):
            raise FileNotFoundError(f'Missing base texture: {src}')
        shutil.copy2(src, dst)

    # 2. Compose pure monochrome ink layer
    ink_rgba = compose_ink_layer(spec, ref_dir)
    ink_rgba.save(os.path.join(out_dir, 'print_ink.png'))

    # 3. Composite ink onto reused blank newsprint in linear light with rotary press grain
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
    press_grain = sk.noise(H, W, spec.grain_seed, 1.3, 8.5, 0.35)
    take = np.clip(0.94 + 0.055 * press_grain, 0.76, 1.0)
    eff_a = np.clip(ink_a * take, 0.0, 1.0)
    mixed_lin = paper_lin * (1.0 - eff_a[..., None] * 0.97) + ink_rgb_lin * (eff_a[..., None] * 0.97)

    sk.save_color(os.path.join(out_dir, 'paper_albedo.png'), mixed_lin)
    flat_img = Image.fromarray((np.clip(sk.to_srgb(mixed_lin), 0, 1) * 255 + 0.5).astype(np.uint8))
    flat_img.save(os.path.join(out_dir, 'flat_preview.jpg'), quality=93)

    # 4. Generate matching dark-charcoal / cream enamel button plate
    make_btn_plate(os.path.join(out_dir, 'btn_plate.png'), spec.btn_zh, spec.btn_en)

    print(f'[{spec.slug}] Built press textures + flat_preview.jpg + btn_plate.png in {out_dir}', flush=True)
    return out_dir


# =============================================================================
# THE 3 AUTHENTIC GERMAN HISTORICAL NEWSPAPERS
# =============================================================================

SPECS: list[NewspaperSpec] = [
    # -------------------------------------------------------------------------
    # 1. de_s1_s2 — Frankfurter Zeitung und Handelsblatt, 27. November 1936
    # -------------------------------------------------------------------------
    NewspaperSpec(
        slug='de_s1_s2',
        masthead_kind='fz',
        masthead_top_note='ERSTES MORGENBLATT · REICHSAUSGABE · FRANKFURT AM MAIN',
        masthead_sub='法兰克福报暨商报 · 德国全国性权威财经日报',
        left_ear_label_de='Einzelpreis',
        left_ear_label_zh='单份售价',
        price_txt='20 Rpf.',
        left_ear_lines=[
            '月订价 6,00 帝国马克（邮局直投）',
            '法兰克福第一晨报 · 帝国全国版',
            '今日多云微寒 · 气温 1°至 6°',
        ],
        vol_txt='81. Jahrgang · Nr. 607',
        date_zh='1936 年 11 月 27 日',
        weekday_zh='星期五',
        date_de_short='Freitag, 27. Nov.',
        right_ear_lines=[
            '本日全刊 16 版 · 商报增刊 4 版',
            '政经要闻 1-4 版 · 商情 5-8 版',
            '金融股市 9-10 版 · 副刊 12 版',
        ],
        folio_left='创刊于 1856 年 · 法兰克福发行',
        folio_center='FRANKFURT AM MAIN · FREITAG, 27. NOVEMBER 1936',
        folio_right='第 1 版 · 头版要闻',
        kicker_de='REICHSGESETZBLATT I S. 955 · VERORDNUNG VOM 26. NOVEMBER 1936',
        kicker_zh='帝国法律公报昨日颁行全国物价统制新令',
        h1_zh='帝国颁布全面价格冻结令',
        h1_size=168,
        h1_tracking=16,
        h1_de='VERBOT VON PREISERHOEHUNGEN IN KRAFT',
        h1_de_size=64,
        deck_lines=[
            '柏林昨日公布《禁止涨价法令》：一切商品、劳务与房租一律回溯锁死于十月十八日基准水平',
            '物价专员署获授严厉罚则严查暗涨；梅福券表外信贷续增，官价背后隐性通胀暗流涌动',
        ],
        photo_kind='1936',
        photo_credit='Archiv: Bundesarchiv / Berlin',
        photo_caption='柏林猎人街（Jägerstraße）德意志帝国银行总部大楼。该行借票据贴现机制持续支撑国家大规模军工与基建信贷。',
        lead_head='柏林公报颁行铁令：全境涨价回溯封停，物价专员接管定价格局',
        lead_byline='本报柏林二十六日专电　·　政治与经济采编部',
        lead_subcol1=[
            '昨日出版的《帝国法律公报》（RGBl. I S. 955）正式公布《禁止涨价法令》，宣布全帝国境内一切商品、劳务、房租与运输收费一律回溯锁死于今年十月十八日基准水平，即日起严禁任何形式提价。此举系配合“四年计划”并由新任帝国物价形成专员统筹执行，影响直抵全德每一处柜台与工厂。',
            '条文规定，凡未经物价署特批而擅自调高标价，或以偷工减料、削减分量与搭售手段变相涨价者，概处重额罚金乃至吊销营业许可。',
        ],
        lead_subcol2=(
            '自一九三三年推行大规模公共工程与重工业扩产以来，国内钢铁、煤炭与熟练技工已日趋紧绷，工矿订货与账面工资总额持续攀升，而外汇管制又令进口原料愈发吃紧。近数月各地批发与零售商铺频现调价试探，引发柏林当局对物价重蹈脱缰覆辙之深切忧虑。\n'
            '新法令试图以一道全域行政禁令截断涨价链条，但城中实业与银行界人士私下均坦言，只要预算外信贷仍在源源不断注入工业体系，行政冻价能否真正平抑供需缺口，仍待今后数季严峻检验。'
        ),
        lead_cont='（法令全文及实施细则见第二至第三版）',
        sum_head='《禁止涨价法令》核心条款摘要',
        sum_sub_de='Preisstoppverordnung',
        sum_sub_zh='RGBl. I S. 955 昨日颁行',
        summary_items=[
            ('全品价格回溯十月十八日', '全国一切日用商品、工业品、劳务报酬与房屋租金一律回溯冻结于一九三六年十月十八日基准价，严禁逾越分毫。'),
            ('物价专员严惩明涨暗加', '帝国物价形成专员署获授全权稽查，严打变相减量、降低品质与囤货惜售，违令商号将遭重罚、没收乃至查封停业。'),
            ('梅福券表外信贷持续放量', '依托冶金研究公司签发之“梅福券”表外票据融资机制，帝国银行贴现持续扩张，冻结标价背后流动性仍在不断堆积。'),
            ('隐性通胀转向配额与排队', '官方价签虽被行政锁死，多余购买力并未消散，供需失衡正由明面涨价悄然转为原料配额、延期交货与排队。'),
            ('冻价难生实物供给之警示', '学界与商界警示：法令虽可锁住账面价目表，却无法凭空变出钢铁、粮食与外汇，长远仍须直面资源产能硬约束。'),
        ],
        de_quote='„Preiserhöhungen für Güter und Leistungen jeder Art über den Stand vom 18. Oktober 1936 hinaus sind untersagt.“',
        sum_ref='（条文释义与各地商会反响见第四至第六版）',
        ticker_items=[
            '昨日柏林与法兰克福行市（11月26日）',
            '帝国银行贴现率 4.0%',
            '伦巴第利率 5.0%',
            '官汇美元 2,49 RM',
            '官汇英镑 12,18 RM',
            '流通现金约 65 亿 RM',
        ],
        dispatches=[
            DispatchSpec(
                head='批发零售连夜重核十月价目',
                sub='商户急询原料成本豁免，配额审批日趋从严',
                tag='市场一线 · 本报法兰克福商情记者',
                paragraphs=[
                    '法令文本昨日午后电传抵美因河畔后，城中纺织、五金与粮油批发商号便连夜翻检十月十八日发货底单，逐项核对在售商品标价，唯恐误触回溯红线。多家百货经理坦言，近五周已随季节小幅上调的冬装与煤炉报价须于今晨一律回调。',
                    '令中小厂商最为焦虑者，系进口原棉、铜料与皮革受外汇配额约束，到岸成本早已高于初秋，若出厂价死锁于十月旧标，微利作坊将难以为继。',
                    '法兰克福工商业联合会已连夜设席受理豁免申诉，但官署明言，除确属不可抗之进口成本外，原则上一律不予破例。',
                ],
                ref='（商业与物价详讯见第五版）',
            ),
            DispatchSpec(
                head='梅福券表外融资续撑重工订单',
                sub='预算账面维持克制，帝国银行贴现头寸节节走高',
                tag='柏林金融观察 · 本报财经特派员',
                paragraphs=[
                    '与全面冻结物价形成鲜明对照者，系国家工业与国防订货背后持续攀升的信贷洪流。据柏林金融界披露，自一九三四年启用的“冶金研究公司”四厘期票（即业内通称之“梅福券”）已成为绕开常规财政预算、筹措军工资金的主渠道。',
                    '按该机制，承接订单的军工与重工大厂可将梅福券持往帝国银行随时贴现变现，既不在帝国公开债务账册中显露，又源源不断推高银行体系流动资金，业界估算其累计融资额度正向一百二十亿帝国马克高线迈进。',
                    '城中银行家私语，账面钱箱越满、可购民用物资越紧，正是柏林昨日仓促颁行冻价令的深层缘由。',
                ],
                ref='（柏林财政与票据市场见第九版）',
            ),
            DispatchSpec(
                head='冻价之下暗流何往：商报评论',
                sub='重温一九二三旧痛，辨明面飞涨与压抑短缺之异',
                tag='商报专评 · 国民经济评论部',
                paragraphs=[
                    '新令甫一颁行，便在德意志民众心中唤起对一九二三年纸马克恶性通胀的惨痛记忆。当年印钞机昼夜轰鸣、当局放任物价飙升，街头面包一日数价，储户毕生积蓄化作废纸；今日当局反其道而行之，以强力法典将全国价签钉死于十月水位。',
                    '然细察货币机理可知，敞口通胀与压抑型通胀实乃同一枚硬币之两面。若货币与票据信贷扩张长期快于民用商品产出，强行按住价格表并不能消灭多余购买力，只会将其逼入配给凭证、交货长队与品质缩水的暗渠。',
                    '当价格失去反映稀缺之功能，账本纵然表面平静，真实资源的错配代价终究会在货架与车间里显现。',
                ],
                ref='（本报国民经济社论见第四版）',
            ),
        ],
        foot_left='FRANKFURTER ZEITUNG · Verlag der Frankfurter Societäts-Druckerei GmbH, Frankfurt a. M.',
        foot_mid='81. Jahrgang · Nr. 607 · Reichsausgabe',
        foot_right='1936 年 11 月 27 日 · 星期五 · 第 1 版',
        btn_zh='进入第二阶段',
        btn_en='STAGE II · PRICE FREEZE 1936',
        grain_seed=935,
    ),

    # -------------------------------------------------------------------------
    # 2. de_s2_s3 — Frankfurter Allgemeine Zeitung, Samstag, 27. Juli 1957
    # -------------------------------------------------------------------------
    NewspaperSpec(
        slug='de_s2_s3',
        masthead_kind='faz',
        masthead_top_note='HERAUSGEGEBEN IN FRANKFURT AM MAIN · BUNDESAUSGABE',
        masthead_sub='法兰克福汇报 · 联邦德国全国性权威大报',
        left_ear_label_de='Einzelpreis',
        left_ear_label_zh='单份售价',
        price_txt='30 Pf.',
        left_ear_lines=[
            '月订价 5,00 德国马克（全国投递）',
            '法兰克福总版 · 周末增刊随附',
            '今日晴暖微风 · 气温 15°至 26°',
        ],
        vol_txt='Jahrgang 1957 · Nr. 171',
        date_zh='1957 年 7 月 27 日',
        weekday_zh='星期六',
        date_de_short='Samstag, 27. Juli',
        right_ear_lines=[
            '本日全刊 24 版 · 经济金融 6 版',
            '政经要闻 1-5 版 · 经济 7-12 版',
            '金融行市 13 版 · 文化副刊 18 版',
        ],
        folio_left='创刊于 1949 年 · 美因河畔法兰克福发行',
        folio_center='FRANKFURT AM MAIN · SAMSTAG, 27. JULI 1957',
        folio_right='第 1 版 · 头版要闻',
        kicker_de='BUNDESGESETZBLATT I S. 745 · INKRAFTTRETEN AM 1. AUGUST 1957',
        kicker_zh='联邦公报昨日正式颁布央行大法，八月一日起全面施行',
        h1_zh='德意志联邦银行正式立法成立',
        h1_size=154,
        h1_tracking=10,
        h1_de='GESETZ UEBER DIE DEUTSCHE BUNDESBANK VERKUENDET',
        h1_de_size=56,
        deck_lines=[
            '波恩正式颁布《德意志联邦银行法》：合并诸州银行组建统一央行，法定首要使命为“保卫币值”',
            '第十二条明文赋予央行不受联邦政府指令约束之完全独立地位，并为国库向央行透支划下刚性上限',
        ],
        photo_kind='1957',
        photo_credit='Foto: Bundesarchiv / Bankarchiv',
        photo_caption='联邦经济部长路德维希·艾哈德手持新著《大众的繁荣》（左），与一九四八年币改以来流通之百元德国马克纸币（右）。',
        lead_head='波恩立法筑牢独立央行堡垒：八月一日正式运转，铁律守护马克币值',
        lead_byline='本报波恩、法兰克福二十六日电　·　政经联合采编组',
        lead_subcol1=[
            '历经议院数载反复磋商，《德意志联邦银行法》（BGBl. I S. 745）昨日经联邦总统豪斯签署颁行。依法律规定，自今年八月一日起，一九四八年运作至今的德意志诸州银行及各州央行将合并改组为统一的“德意志联邦银行”，总部设于美因河畔法兰克福。',
            '新法最受海内外金融界瞩目者，乃第三条与第十二条所构筑之双道铁闸：前者将“保卫币值”定为压倒一切的首要法定职责，后者则以成文法确立央行独立于内阁之崇高地位。',
        ],
        lead_subcol2=(
            '依第十二条明文，联邦银行在行使利率、最低准备金与公开市场操作职权时，概不受联邦政府任何指令左右；联邦内阁成员虽可列席中央银行理事会会议并提出动议，却无投票权，至多只能要求将决议延后两周再议，绝不得强行干预货币紧缩。\n'
            '与此同时，法案为联邦及各州政府向央行申请之短期现金垫款设下严格金额天花板，从根本上封堵了财政部强令央行印钞弥补赤字之旧路。法兰克福金融界普遍赞誉，此法为年轻的德国马克系上了最稳固的法治安全带。'
        ),
        lead_cont='（法案全文及议会辩论纪要见第二至第四版）',
        sum_head='《德意志联邦银行法》要点摘要',
        sum_sub_de='Bundesbankgesetz',
        sum_sub_zh='1957 年 7 月 26 日颁行',
        summary_items=[
            ('合并诸州银行建统一央行', '自八月一日起合并德意志诸州银行与各州央行，于法兰克福正式组建德意志联邦银行，统掌全国发钞。'),
            ('第三条“保卫币值”至上', '法定首要使命为调节货币流通与经济信贷供给，以维护德国马克币值稳定为最高准绳，高于短期经济刺激诉求。'),
            ('第十二条完全独立于内阁', '联邦银行行使职权时不受联邦政府任何指令约束；内阁代表虽可参与磋商却无表决权，彻底隔绝行政干政风险。'),
            ('严限央行对政府信贷上限', '对联邦与各州政府向央行申请之短期现金垫款设定刚性法律天花板，彻底斩断政府借央行印钞填补预算缺口之路径。'),
            ('汲取两度币崩惨痛教训', '新法深刻总结一九二三年恶性通胀与一九四八年币改前压抑型短缺之历史血泪，以铁律为德国马克构筑长久防波堤。'),
        ],
        de_quote='„Die Deutsche Bundesbank ist bei der Ausübung ihrer Befugnisse von Weisungen der Bundesregierung unabhängig.“ (§ 12)',
        sum_ref='（条文评注与中央银行理事会架构见第五版）',
        ticker_items=[
            '昨日法兰克福金融行市（7月26日）',
            '官汇美元 4,20 DM',
            '央行贴现率 4.5%',
            '黄金外汇储备 208 亿 DM',
            '上半年顺差 19 亿 DM',
            '物价年涨 +2.0%',
        ],
        dispatches=[
            DispatchSpec(
                head='艾哈德与理事会盛赞独立入法',
                sub='九载币改奇迹续写新章，稳币值乃市场经济之基',
                tag='波恩政经直击 · 本报特派记者',
                paragraphs=[
                    '法令颁行消息传出后，联邦经济部长路德维希·艾哈德与法兰克福中央银行理事会随即发表声明致贺。艾哈德直言，自一九四八年六月果断废止旧帝国马克、放开商品物价与配给以来，联邦德国用短短九年缔造了令世人惊叹的重建繁荣。',
                    '这位刚推出新著《大众的繁荣》的经济部长一再重申，唯有货币购买力坚若磐石，自由价格信号与社会市场经济方能长治久安；倘若央行沦为财政部附庸，民众储蓄与薪资势必再度沦为通胀牺牲品。',
                    '法兰克福金融高层亦称，新法将一九四八年以来行之有效的自律升格为联邦永久法制，令储户倍感安心。',
                ],
                ref='（艾哈德谈话全文见第七版）',
            ),
            DispatchSpec(
                head='出口畅旺推升黄金外汇储备',
                sub='四点二零固定平价竞争力强劲，央行金库持续充盈',
                tag='外贸与储备 · 本报经济部综合',
                paragraphs=[
                    '伴随新央行挂牌在即，联邦德国对外经济账本正呈现空前丰盈之势。依托布雷顿森林体系下一美元兑四点二零马克的固定汇价，以及国内克制的物价与劳资成本，西德机床、汽车与化工品在欧美市场订单雪片般飞来。',
                    '据诸州银行最新月报显示，今年上半年联邦德国对外贸易顺差已达十九亿马克，中央银行名下之黄金与可自由兑换美元外汇储备更一举突破二百零八亿马克大关，较三年前几近翻番。',
                    '苏黎世与伦敦外汇交易员普遍认为，如今德国马克的储备覆盖度已居欧洲前列，正迅速跻身最受追捧的硬通货行列。',
                ],
                ref='（外贸收支与黄金储备详表见第九版）',
            ),
            DispatchSpec(
                head='固定汇价与国内稳价之拉锯',
                sub='热钱与顺差持续涌入，输入型通胀隐忧初现端倪',
                tag='法兰克福专评 · 货币市场观察',
                paragraphs=[
                    '然而在欢庆新法落地之余，法兰克福货币市场观察家已敏锐察觉摆在联邦银行案头的首道棘手考题。依据布雷顿森林国际协定，央行负有义务按一美元兑四点二零马克之固定官价无限量吸纳涌入的外汇，并相应投放等额德国马克。',
                    '这意味着，每逢出口顺差扩大或邻国热钱流入，国内银行体系流动性便随之被动膨胀；倘若联邦银行欲效仿往常提高贴现率遏制物价苗头，更高利差反而可能吸引更多国际资金套利涌入，抵消紧缩成效。',
                    '如何在恪守美元平价与捍卫国内稳价之间拿捏分寸，必将成为新任央行理事会日后最严酷的试金石。',
                ],
                ref='（本报金融专评见第十三版）',
            ),
        ],
        foot_left='FRANKFURTER ALLGEMEINE · Zeitung für Deutschland · Börsenstraße 2, Frankfurt am Main',
        foot_mid='Jahrgang 1957 · Nr. 171 · Preis 30 Pf.',
        foot_right='1957 年 7 月 27 日 · 星期六 · 第 1 版',
        btn_zh='进入第三阶段',
        btn_en='STAGE III · BUNDESBANK 1957',
        grain_seed=937,
    ),

    # -------------------------------------------------------------------------
    # 3. de_s3_s4 — Frankfurter Allgemeine Zeitung, Samstag, 2. Januar 1999
    # -------------------------------------------------------------------------
    NewspaperSpec(
        slug='de_s3_s4',
        masthead_kind='faz',
        masthead_top_note='HERAUSGEGEBEN IN FRANKFURT AM MAIN · BUNDESAUSGABE',
        masthead_sub='法兰克福汇报 · 德意志联邦共和国全国性权威日报',
        left_ear_label_de='Einzelpreis',
        left_ear_label_zh='单份售价',
        price_txt='2,00 DM',
        left_ear_lines=[
            '折合新汇 1,02 欧元（记账标价）',
            '法兰克福总版 · 新年首刊发行',
            '今日阴有微雨 · 气温 2°至 7°',
        ],
        vol_txt='Jahrgang 1999 · Nr. 1',
        date_zh='1999 年 1 月 2 日',
        weekday_zh='星期六',
        date_de_short='Samstag, 2. Jan.',
        right_ear_lines=[
            '本日全刊 44 版 · 财经专刊 10 版',
            '政经 1-6 版 · 欧元专版 11-16 版',
            '金融市场 19 版 · 文化副刊 32 版',
        ],
        folio_left='创刊于 1949 年 · 美因河畔法兰克福发行',
        folio_center='FRANKFURT AM MAIN · SAMSTAG, 2. JANUAR 1999',
        folio_right='第 1 版 · 头版要闻',
        kicker_de='BEGINN DER EUROPAEISCHEN WAEHRUNGSUNION IN ELF STAATEN',
        kicker_zh='欧洲十一个成员国货币联盟元旦起正式启用运转',
        h1_zh='告别马克欧元锁汇正式启航',
        h1_size=154,
        h1_tracking=10,
        h1_de='DER EURO STARTET: 1 EURO = 1,95583 DM',
        h1_de_size=62,
        deck_lines=[
            '欧洲十一国昨日零时永久锁定汇率并启用共同货币，欧洲中央银行正式自联邦银行手中接掌利率大权',
            '首阶段先行银行转账与证券记账结算，二零零二年方换发实体钞币；成员国从此告别自主调息工具',
        ],
        photo_kind='1999',
        photo_credit='Foto: dpa / EZB-Archiv',
        photo_caption='美因河畔法兰克福“欧洲塔”（Eurotower）前的欧元雕塑与金融区天际线（左），及欧盟理事会前日敲定之十一国法定锁汇表（右）。',
        lead_head='欧洲塔正式接棒货币主权：杜伊森贝赫执掌单一利率，欧元迈出历史首步',
        lead_byline='本报法兰克福一日电　·　经济与欧洲事务部',
        lead_subcol1=[
            '随新年钟声敲响，欧洲战后史上最宏大的货币主权整合工程正式启幕。依据欧盟财长理事会十二月三十一日在布鲁塞尔敲定的最终折算表，德国马克与欧元汇价永久锁定为一欧元兑一点九五五八三马克，与法、意、西、荷、比、奥、葡、芬、爱、卢等十国货币共同汇入覆盖近二点九亿人口的单一货币区。',
            '坐落于法兰克福威廉·勃兰特广场的欧洲中央银行（EZB）即日起正式取代德意志联邦银行及其他十国央行，统一制定全区货币政策。',
        ],
        lead_subcol2=(
            '首任欧洲央行行长维姆·杜伊森贝赫在新年致辞中重申，欧央行已将全区基准再融资利率统一设定于百分之三点零，并将沿袭联邦银行传统，以“中期消费者物价涨幅低于百分之二”作为稳价铁律，绝不容许共同货币信用出现丝毫松动。\n'
            '依《马斯特里赫特条约》日程，未来三年内欧元将率先作为非现金记账货币运行于银行清算、国债与股票市场；日常超市购物仍沿用德国马克现钞，直至二零零二年元旦欧元纸币硬币正式面世。'
        ),
        lead_cont='（欧元启航特别报道与转换指南见第十一至第十六版）',
        sum_head='欧元区货币联盟启动要点',
        sum_sub_de='Start der Währungsunion',
        sum_sub_zh='1999 年 1 月 1 日生效',
        summary_items=[
            ('十一国汇率不可撤销锁死', '十二月三十一日布鲁塞尔定盘，十一创始国汇价永久锁定，德国马克固定按 1 欧元 = 1,95583 马克换算。'),
            ('欧洲央行接掌单一货币权', '总部设于法兰克福的欧洲中央银行自德意志联邦银行等各国央行手中接过利率大权，统管全欧元区货币政策。'),
            ('先行记账 2002 年换发新钞', '一九九九年元旦起欧元先用于转账、债券与股市计价；马克现钞继续流通三年，二零零二年元月全面更替。'),
            ('稳定与增长公约财政红线', '各成员国须严守财政赤字不逾国内生产总值百分之三、公共债务不逾百分之六十的硬约束，维护共同币值。'),
            ('告别本国利率与汇率调节', '成员国永久让渡自主调息与本币贬值工具；日后若遇各国冷热不均，仅能依靠本国财政与结构改革自行调适。'),
        ],
        de_quote='„Mit dem Beginn des neuen Jahres übernimmt die Europäische Zentralbank die geldpolitische Verantwortung für elf Staaten.“',
        sum_ref='（十一国银行转换细则与市民须知见第十二版）',
        ticker_items=[
            '欧元启盘与金融基准（1月1日）',
            '法定锁汇 1 EUR = 1,95583 DM',
            '美元参考 1,1668 USD',
            '欧央行主利率 3.00%',
            '法兰克福 DAX 5.002 点',
            '德国年通胀 +0.9%',
        ],
        dispatches=[
            DispatchSpec(
                head='法兰克福证交所通宵换轨备战',
                sub='数万金融技师周末不眠，静候周一首日欧元开盘',
                tag='银行与股市 · 本报法兰克福金融记者',
                paragraphs=[
                    '昨晨起，法兰克福证券交易所与德意志银行、德累斯顿银行及商业银行等欧洲主要金融机构同步进入历时八十小时的“转换周末”。全欧数以万计软件工程师与清算专员通宵值守机房，逐批把各国政府公债、蓝筹股报价与跨行支付系统切换至欧元计价。',
                    '据德意志交易所集团通报，首轮国债面额转换与跨国实时全额清算系统（TARGET）压力测试截至昨晚进展顺畅，尚未发现重大清算梗阻。',
                    '全球外汇与证券交易员正紧盯一月四日星期一早盘——届时东京、伦敦与法兰克福将首次迎来以欧元计价的真实大宗成交。',
                ],
                ref='（股市与银行切换进展见第十九版）',
            ),
            DispatchSpec(
                head='挥别五十载德国马克传奇岁月',
                sub='自一九四八币改一路走来，联邦银行稳健衣钵待承',
                tag='历史回眸 · 本报经济史观察',
                paragraphs=[
                    '伴随一点九五五八三的最终定格，诞生于一九四八年六月战后废墟的德国马克正式走完半个世纪的独立征程。五十年间，凭借德意志联邦银行寸步不让的反通胀纪律，马克从昔日新生货币成长为全欧洲公信力最高的价值之锚。',
                    '联邦银行行长汉斯·蒂特迈尔日前在法兰克福交接仪式上表示，马克虽退出独立货币舞台，但联邦银行半世纪来恪守低通胀与央行独立的制度灵魂，业已完整写入欧洲央行章程之中。',
                    '尽管如此，连日民调仍显示，不少德国储户对挥别伴随两代的马克怀有不舍，期待欧元同样坚挺可靠。',
                ],
                ref='（德国马克五十年纪念专刊见第十四版）',
            ),
            DispatchSpec(
                head='单一利率如何适配冷热十一国',
                sub='低通胀德国与高增长南欧同策，学界热议结构考题',
                tag='经济学人争鸣 · 货币政策专评',
                paragraphs=[
                    '欧元启航在彻底消除欧洲内部汇率波动与换汇成本之余，亦令多位德国与欧洲经济学家在开年专评中提出深层追问：当十一个景气周期迥异的经济体共用同一把百分之三的名义利率标尺，政策松紧势必呈现微妙分化。',
                    '眼下德国消费者物价年涨幅尚不足百分之一、经济复苏仍显温和，而爱尔兰、西班牙与葡萄牙等南欧与边缘经济体增速与通胀显著偏高；同一名义利率折算为各国实际利率后，或对前者偏紧而对后者偏松。',
                    '鉴于欧洲目前仅建起统一央行而尚无统一财政部统筹转移支付，各国未来若遇不对称冲击将如何化解，正是欧元时代最核心的长期考题。',
                ],
                ref='（欧洲货币联盟深度评析见第十三版）',
            ),
        ],
        foot_left='FRANKFURTER ALLGEMEINE · Zeitung für Deutschland · Hellerhofstraße 2–4, Frankfurt am Main',
        foot_mid='Jahrgang 1999 · Nr. 1 · Preis 2,00 DM',
        foot_right='1999 年 1 月 2 日 · 星期六 · 第 1 版',
        btn_zh='进入第四阶段',
        btn_en='STAGE IV · EUROZONE 1999',
        grain_seed=939,
    ),
]


def main(argv: list[str]) -> None:
    targets = set(argv[1:]) if len(argv) > 1 else {s.slug for s in SPECS}
    for spec in SPECS:
        if spec.slug in targets:
            build_edition(spec)


if __name__ == '__main__':
    main(sys.argv)
