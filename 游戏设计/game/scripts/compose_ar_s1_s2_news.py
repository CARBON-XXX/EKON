"""
Prototype front-page compositor (v2 — Authentic 1991 Monochrome Press Edition)
for EKON Argentina S1 -> S2 interlude newspaper.

Historical basis:
  - Clarín (Buenos Aires), Año XLVI Nº 16.205, Thursday 21 March 1991 ("DOLARIZAN LA ECONOMIA")
  - Authentic Olivos photo from Clarín 4 Feb 1991 (Agencia DyN)
  - Real contemporaneous prices, rates, and economic dispatches from Clarín Feb–Mar 1991

Design principles (strict monochrome rotary-press newspaper):
  - Strictly monochrome charcoal black ink + coarse halftone grey tint screens ONLY (zero colored ink)
  - Authentic period masthead, ears, folio bar, datelines, section continuations, and Piedras 1743 footer
  - Retains concise executive summary box beside the main photograph (classic B&W bulleted sidebar)
  - Remaining space written as authentic March 1991 journalistic reportage with traditional oversized
    drop caps (首字下沉大字开头) weaving key economic facts organically into reporting.
"""
from __future__ import annotations

import json
import os
import sys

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


def font(path: str, size: int, index: int = 0) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size, index=index)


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
) -> None:
    check_font_glyphs(fnt, text, label or text[:16])
    draw.text(pos, text, font=fnt, fill=fill)


def draw_mixed_centered(
    draw: ImageDraw.ImageDraw,
    cx: float,
    y: float,
    runs: list[tuple[str, ImageFont.FreeTypeFont, tuple[int, int, int, int], float]],
    label: str = 'mixed',
) -> float:
    """Render mixed-font horizontal runs centered around cx. Each run = (text, font, fill, y_offset)."""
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


def fill_halftone_box(canvas: Image.Image, box: tuple[int, int, int, int], density: float = 0.11, pitch: float = 5.5) -> None:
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
    """Tokenize CJK by character while keeping Latin/Spanish accented words & numbers intact."""
    tokens: list[str] = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        is_latin_word = (ord(ch) < 0x0250) and (ch.isalnum() or ch in ".%,+-/'’")
        if is_latin_word:
            j = i + 1
            while j < n and (ord(text[j]) < 0x0250) and (text[j].isalnum() or text[j] in ".%,+-/'’"):
                j += 1
            # Keep trailing ASCII/smart closing punctuation attached to the word
            while j < n and text[j] in ',.;:!?)"”’':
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
    for tok in tokens:
        line_idx = len(lines)
        max_w = widths_per_line[line_idx] if line_idx < len(widths_per_line) else default_w
        cand = cur + tok
        if cur and draw.textlength(cand, font=fnt) > max_w:
            if tok in '，。；：、！？）》」”’·%':
                cur = cand
                continue
            lines.append(cur.rstrip())
            cur = tok.lstrip()
        else:
            cur = cand
    if cur:
        lines.append(cur.rstrip())
    return lines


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

    cy = y
    for idx, ln in enumerate(lines):
        lx = x + indent_px if idx < drop_lines else x
        draw.text((lx, cy), ln, font=body_font, fill=INK_BODY)
        cy += line_step

    cy = max(cy, y + drop_lines * line_step)
    for para in paragraphs[1:]:
        cy += para_gap
        cy = draw_wrapped(draw, x, cy, para, body_font, col_w, INK_BODY, line_step, indent_first='　　', para_gap=para_gap)
    return cy


def extract_clarin_masthead(src_path: str, target_w: int) -> Image.Image:
    """Extract authentic 1991 Clarín masthead (logotype + bugler + ribbon) as pure black rotary ink."""
    im = Image.open(src_path).convert('L')
    crop = im.crop((543, 44, 926, 232))
    arr = np.asarray(crop, dtype=np.float32) / 255.0
    arr[:, :6] = 1.0
    arr[:, -5:] = 1.0
    arr[:3, :] = 1.0

    ink_alpha = np.clip((0.86 - arr) / 0.56, 0.0, 1.0)
    ink_alpha = np.where(ink_alpha < 0.14, 0.0, ink_alpha)

    rgba = np.zeros((*arr.shape, 4), dtype=np.uint8)
    rgba[..., 0] = INK_BLACK[0]
    rgba[..., 1] = INK_BLACK[1]
    rgba[..., 2] = INK_BLACK[2]
    rgba[..., 3] = np.clip(ink_alpha * 255.0 + 0.5, 0, 255).astype(np.uint8)

    out = Image.fromarray(rgba, 'RGBA')
    aspect = out.height / out.width
    return out.resize((target_w, int(round(target_w * aspect))), Image.LANCZOS)


def prepare_olivos_photo(src_path: str, box_w: int, box_h: int) -> Image.Image:
    """Extract authentic Clarín 1991.02.04 Olivos photo with genuine B&W rotary halftone texture."""
    im = Image.open(src_path).convert('L')
    crop = im.crop((244, 694, 1280, 1236))
    src_ar = crop.width / crop.height
    dst_ar = box_w / box_h
    if src_ar > dst_ar:
        new_w = int(round(crop.height * dst_ar))
        dx = (crop.width - new_w) // 2
        crop = crop.crop((dx, 0, dx + new_w, crop.height))
    else:
        new_h = int(round(crop.width / dst_ar))
        dy = (crop.height - new_h) // 2
        crop = crop.crop((0, dy, crop.width, dy + new_h))

    crop = crop.filter(ImageFilter.MedianFilter(size=3))
    crop = crop.resize((box_w, box_h), Image.LANCZOS)
    crop = ImageOps.autocontrast(crop, cutoff=(1.5, 1.0))
    crop = ImageEnhance.Contrast(crop).enhance(1.14)
    crop = ImageEnhance.Sharpness(crop).enhance(1.25)

    lum = np.asarray(crop, dtype=np.float32) / 255.0
    yy, xx = np.mgrid[0:box_h, 0:box_w].astype(np.float32)
    u = (xx * 0.7071 + yy * 0.7071) / 3.4
    v = (-xx * 0.7071 + yy * 0.7071) / 3.4
    screen = 0.5 + 0.5 * np.sin(2 * np.pi * u) * np.sin(2 * np.pi * v)
    lum = np.clip(lum * 0.93 + (screen - 0.5) * 0.07, 0.0, 1.0)

    ink_density = np.clip((0.97 - lum) / 0.91, 0.0, 1.0) ** 0.95 * 0.94
    rgba = np.zeros((box_h, box_w, 4), dtype=np.uint8)
    rgba[..., 0] = INK_BLACK[0]
    rgba[..., 1] = INK_BLACK[1]
    rgba[..., 2] = INK_BLACK[2]
    rgba[..., 3] = np.clip(ink_density * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, 'RGBA')


def compose_ink_layer(ref_dir: str) -> Image.Image:
    """
    Compose the 2400x3200 authentic monochrome 1991.03.21 Clarín front page.
    Strictly black rotary ink only; zero red/colored accents; zero modern/meta UI cues.
    """
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    ML, MR = 112, W - 112
    INNER_W = MR - ML  # 2176

    # =========================================================================
    # A. AUTHENTIC CLARÍN MASTHEAD, PERIOD EARS & FOLIO BAR (y = 54 .. 474)
    # =========================================================================
    mast = extract_clarin_masthead(os.path.join(ref_dir, '19910321.jpg'), target_w=630)
    mx = (W - mast.width) // 2
    my = 52
    canvas.alpha_composite(mast, (mx, my))

    sub_f = song_bold(26)
    sub_txt = '布宜诺斯艾利斯晨报 · 阿根廷发行量第一大报'
    draw_text_checked(
        draw,
        ((W - draw.textlength(sub_txt, font=sub_f)) / 2, my + mast.height + 6),
        sub_txt,
        sub_f,
        INK_MID,
        'masthead_sub',
    )

    # Left ear: purely authentic 1991.03.21 cover pricing & daily weather
    ear_top, ear_bot = 74, 378
    left_ear = (ML, ear_top, mx - 56, ear_bot)
    draw.rectangle(left_ear, outline=INK_BLACK, width=3)
    draw.line((left_ear[0] + 22, ear_top + 154, left_ear[2] - 22, ear_top + 154), fill=INK_MID, width=2)
    le_cx = (left_ear[0] + left_ear[2]) / 2

    draw_mixed_centered(
        draw,
        le_cx,
        ear_top + 20,
        [
            ('Precio de tapa', font(FONT_TIMES_BOLD, 24), INK_MID, 1),
            (' · 头版售价', song_bold(23), INK_MID, 0),
        ],
        'left_ear_lbl',
    )
    pf = font(FONT_TIMES_BOLD, 66)
    price_txt = '₳ 6.500'
    draw_text_checked(draw, (le_cx - draw.textlength(price_txt, font=pf) / 2, ear_top + 60), price_txt, pf, INK_BLACK, 'price')

    le_lines = [
        ('寄往外省加收 500 奥斯特拉尔', song_reg(24), INK_BODY, ear_top + 174),
        ('首都与大布宜诺斯艾利斯早版', song_reg(23), INK_MID, ear_top + 214),
        ('今日晴间多云 · 气温 16°至25°', song_reg(22), INK_GREY, ear_top + 254),
    ]
    for txt, fnt, col, ly in le_lines:
        draw_text_checked(draw, (le_cx - draw.textlength(txt, font=fnt) / 2, ly), txt, fnt, col, 'left_ear')

    # Right ear: authentic Volume, Issue, Date & Daily Section Index
    right_ear = (mx + mast.width + 56, ear_top, MR, ear_bot)
    draw.rectangle(right_ear, outline=INK_BLACK, width=3)
    draw.line((right_ear[0] + 22, ear_top + 166, right_ear[2] - 22, ear_top + 166), fill=INK_MID, width=2)
    re_cx = (right_ear[0] + right_ear[2]) / 2

    vol_f = font(FONT_TIMES_BOLD, 29)
    vol_txt = 'Año XLVI · Nº 16.205'
    draw_text_checked(draw, (re_cx - draw.textlength(vol_txt, font=vol_f) / 2, ear_top + 20), vol_txt, vol_f, INK_BLACK, 'vol')

    date_f = song_black(40)
    date_txt = '1991 年 3 月 21 日'
    draw_text_checked(draw, (re_cx - draw.textlength(date_txt, font=date_f) / 2, ear_top + 64), date_txt, date_f, INK_BLACK, 'date')

    draw_mixed_centered(
        draw,
        re_cx,
        ear_top + 122,
        [
            ('星期四 · ', song_bold(23), INK_MID, 0),
            ('Jueves 21 de marzo', font(FONT_TIMES_BOLD, 24), INK_MID, 1),
        ],
        'right_ear_day',
    )

    re_lines = [
        ('本日全刊 48 版 · 经济增刊 8 版', song_bold(23), INK_BODY, ear_top + 184),
        ('要闻 2-5 版 · 经济 6-9 版', song_reg(22), INK_MID, ear_top + 222),
        ('金融 10 版 · 国际 24 版 · 体育 36 版', song_reg(22), INK_GREY, ear_top + 258),
    ]
    for txt, fnt, col, ly in re_lines:
        draw_text_checked(draw, (re_cx - draw.textlength(txt, font=fnt) / 2, ly), txt, fnt, col, 'right_ear')

    # Authentic Broadsheet Folio Strip directly under masthead
    fy_top = 414
    draw.rectangle((ML, fy_top, MR, fy_top + 8), fill=INK_BLACK)
    folio_f = song_bold(22)
    f_l = '创刊于 1945 年 · 布宜诺斯艾利斯发行'
    f_c = 'ARGENTINA · BUENOS AIRES · JUEVES 21 DE MARZO DE 1991'
    f_r = '第 1 版 · 头版要闻'
    f_c_font = font(FONT_TIMES_BOLD, 22)
    draw_text_checked(draw, (ML + 8, fy_top + 17), f_l, folio_f, INK_BODY, 'folio_l')
    draw_text_checked(draw, ((W - draw.textlength(f_c, font=f_c_font)) / 2, fy_top + 18), f_c, f_c_font, INK_BLACK, 'folio_c')
    draw_text_checked(draw, (MR - draw.textlength(f_r, font=folio_f) - 8, fy_top + 17), f_r, folio_f, INK_BODY, 'folio_r')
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
            ('PROPONEN UNA PROFUNDA REFORMA MONETARIA A PARTIR DEL 1º DE ABRIL', font(FONT_TIMES_BOLD, 28), INK_BLACK, 2),
            ('　·　拟自四月一日起施行深度货币改革', song_bold(28), INK_BLACK, 0),
        ],
        'kicker',
    )
    draw.line(((W - kw) / 2, y + 40, (W + kw) / 2, y + 40), fill=INK_BLACK, width=3)

    # Monumental Chinese headline
    y = 546
    h1_txt = '经济全面美元化'
    h1_f = song_black(192)
    check_font_glyphs(h1_f, h1_txt, 'h1')
    chars = list(h1_txt)
    tracking = 24
    total_w = sum(draw.textlength(c, font=h1_f) for c in chars) + tracking * (len(chars) - 1)
    cx = (W - total_w) / 2
    for c in chars:
        draw.text((cx, y), c, font=h1_f, fill=INK_BLACK)
        cx += draw.textlength(c, font=h1_f) + tracking

    # Verbatim Clarín Spanish banner underneath
    y = 776
    es_txt = 'DOLARIZAN LA ECONOMIA'
    es_f = font(FONT_DIN_COND, 72)
    check_font_glyphs(es_f, es_txt, 'es_h1')
    es_w = draw.textlength(es_txt, font=es_f)
    es_x = (W - es_w) / 2
    draw.text((es_x, y), es_txt, font=es_f, fill=INK_BLACK)
    draw.rectangle((ML + 20, y + 31, es_x - 32, y + 38), fill=INK_BLACK)
    draw.rectangle((es_x + es_w + 32, y + 31, MR - 20, y + 38), fill=INK_BLACK)

    # Classic two-line subhead deck
    y = 872
    deck_lines = [
        '政府昨夜向国会呈交《可兑换法》草案：一美元锁死一万奥斯特拉尔，央行不得无储备发钞',
        '工资、房租与合同全面废除指数化；财政一旦再度超支，固定平价即告破裂、通胀必将重燃',
    ]
    df = song_bold(36)
    for dl in deck_lines:
        draw_text_checked(draw, ((W - draw.textlength(dl, font=df)) / 2, y), dl, df, INK_BODY, 'deck')
        y += 48

    y += 10
    draw.line((ML, y, MR, y), fill=INK_BLACK, width=5)
    draw.line((ML, y + 8, MR, y + 8), fill=INK_BLACK, width=2)

    # =========================================================================
    # C. MIDDLE SECTION (y = 1018 .. 2236)
    #    Left 61%: Authentic Olivos Photo + Lead Reportage (w/ boxed Drop Cap)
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
    photo_rgba = prepare_olivos_photo(os.path.join(ref_dir, '19910204_ok.png'), pw - 10, ph - 10)
    canvas.alpha_composite(photo_rgba, (px0 + 5, py0 + 5))

    # Authentic wire-service credit flush-right under photo
    cred_txt = 'Foto: Agencia DyN'
    cf = font(FONT_TIMES_BOLD, 21)
    cw = draw.textlength(cred_txt, font=cf)
    draw_text_checked(draw, (px0 + pw - cw, py0 + ph + 11), cred_txt, cf, INK_MID, 'credit')

    # Authentic March 1991 journalistic caption
    cap_txt = '经济部长多明戈·卡瓦略（左）与总统卡洛斯·梅内姆（右）在奥利沃斯官邸闭门拍板方案最终条文。'
    cap_end = draw_wrapped(draw, left_x0, py0 + ph + 9, cap_txt, song_bold(25), left_w - int(cw) - 24, INK_BODY, 34)
    draw.line((left_x0, cap_end + 8, left_x1, cap_end + 8), fill=INK_MID, width=2)

    # --- Left Bottom: LEAD CHRONICLE REPORTAGE (2 sub-columns, boxed Drop Cap!) ---
    lead_y0 = cap_end + 20
    draw_text_checked(
        draw,
        (left_x0, lead_y0),
        '奥利沃斯深夜定案：卡瓦略携法案急赴国会，拟借美元硬锚刹停通胀',
        song_black(37),
        INK_BLACK,
        'lead_h',
    )
    byline_y = lead_y0 + 48
    byline_txt = '本报布宜诺斯艾利斯二十日电　·　政治经济采访组'
    draw_text_checked(draw, (left_x0, byline_y), byline_txt, song_bold(23), INK_MID, 'lead_byline')
    draw.line((left_x0, byline_y + 32, left_x0 + 520, byline_y + 32), fill=INK_MID, width=1)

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
        [
            '昨夜十时许，奥利沃斯总统官邸仍灯火通明。经济部长多明戈·卡瓦略同梅内姆总统敲定最后条文后，连夜将《奥斯特拉尔可兑换法》草案呈送国会审议。草案规定自今年四月一日起，中央银行须随时按一美元兑一万奥斯特拉尔的法定上限供应美元，并停止一切无外汇或黄金背书的发钞。',
            '就在上月，全国物价单月仍猛涨百分之二十七，本报头版售价亦在短短七周内由四千奥币攀至六千五百奥币，街头商铺价签几乎隔日一换，居民采买前皆先问当日美元报价。',
        ],
        body_f,
        body_step,
        drop_lines=3,
        boxed_drop=True,
        para_gap=10,
    )

    s2_end = draw_wrapped(
        draw,
        s2_x,
        lead_body_y,
        '经历一九八九年物价年涨逾百分之三千（3,079%）的浩劫，以及去年初“博内克斯”计划将定期存款强制置换为十年期美元国债的风波后，储户与商界早已谈奥币色变。昨日隔夜拆借年息仍高悬百分之七十六，定存月息达百分之二十。\n'
        '卡瓦略在说明会上直言，单靠行政冻价已无济于事，唯有同步废除工资、房租与合同的指数化条款，方能打断涨价惯性。政府官员私下亦坦承此役绝无退路：整套方案全系于政府支出不得超出税收；一旦再现赤字超支，固定平价即告破裂，通胀必将重燃。',
        body_f,
        sub_w,
        INK_BODY,
        body_step,
        indent_first='　　',
        para_gap=10,
    )
    cont_lead = '（详讯续见第二至第五版）'
    draw_text_checked(
        draw,
        (s2_x + sub_w - draw.textlength(cont_lead, font=song_bold(22)), sec_bot - 26),
        cont_lead,
        song_bold(22),
        INK_GREY,
        'cont_lead',
    )

    # Vertical rule separating left reportage & right summary box
    draw.line((div_x, sec_top, div_x, sec_bot), fill=INK_BLACK, width=3)

    # --- Right Column: RETAINED SUMMARY BOX BESIDE PHOTO (Pure Monochrome Press Style) ---
    fill_halftone_box(canvas, (right_x0, sec_top, right_x1, sec_bot), density=0.070, pitch=5.2)
    draw.rectangle((right_x0, sec_top, right_x1, sec_bot), outline=INK_BLACK, width=4)
    draw.rectangle((right_x0 + 8, sec_top + 8, right_x1 - 8, sec_bot - 8), outline=INK_BLACK, width=1)

    draw.rectangle((right_x0 + 8, sec_top + 8, right_x1 - 8, sec_top + 76), fill=INK_BLACK)
    sum_head = '《可兑换法》草案要点摘要'
    sh_f = song_black(35)
    draw_text_checked(
        draw,
        (right_x0 + (right_w - draw.textlength(sum_head, font=sh_f)) / 2, sec_top + 22),
        sum_head,
        sh_f,
        INK_REV,
        'sum_head',
    )
    sum_sub = 'Las claves del proyecto · 经济部昨夜送交国会审议文本'
    draw_mixed_centered(
        draw,
        (right_x0 + right_x1) / 2,
        sec_top + 88,
        [
            ('Las claves del proyecto', font(FONT_TIMES_BOLD, 22), INK_MID, 1),
            (' · 送交国会审议文本', song_bold(22), INK_MID, 0),
        ],
        'sum_sub',
    )
    draw.line((right_x0 + 28, sec_top + 122, right_x1 - 28, sec_top + 122), fill=INK_BLACK, width=2)

    sy = sec_top + 154
    s_pad = 28
    sw_in = right_w - 2 * s_pad

    summary_items = [
        ('汇率锁死一比一万', '自四月一日起法定自由兑换，官汇锁定 1 美元 = 10,000 奥斯特拉尔，并授权行政当局择期删零更换新币。'),
        ('百分百储备背书', '中央银行（BCRA）依法严禁发行任何缺乏黄金与外汇储备全额对应的货币，彻底叫停靠印钞填补国库赤字。'),
        ('全面废除指数化', '禁止工资、租金与贷款按过往通胀自动加价；公用事业费率理顺后冻结，既有调价房租与债务一律折减三成。'),
        ('允许外币计价结算', '境内一切契约、商业交易与银行存款皆可合法以美元等外币订立与履行，恢复民间交易与长期合约的计价信心。'),
        ('财政平衡硬红线', '方案成败全系于政府支出不得超出税收；一旦再现赤字超支，与美元的固定平价即告破裂，通胀必将重燃。'),
    ]

    for idx, (stitle, sbody) in enumerate(summary_items):
        draw.ellipse((right_x0 + s_pad, sy + 12, right_x0 + s_pad + 14, sy + 26), fill=INK_BLACK)
        draw_text_checked(draw, (right_x0 + s_pad + 24, sy), stitle, song_black(34), INK_BLACK, f'sum_t_{idx}')
        sy += 48
        sy = draw_wrapped(draw, right_x0 + s_pad + 24, sy, sbody, song_reg(29), sw_in - 24, INK_BODY, 41)
        if idx < len(summary_items) - 1:
            sy += 24
            for dx in range(right_x0 + s_pad, right_x1 - s_pad, 10):
                draw.line((dx, sy, dx + 4, sy), fill=INK_MID, width=2)
            sy += 28

    quote_y = sec_bot - 134
    draw.line((right_x0 + s_pad, quote_y, right_x1 - s_pad, quote_y), fill=INK_BLACK, width=2)
    es_quote = '“Todo el esquema depende de que el Gobierno no gaste más de lo que recauda; si lo hace se romperá la paridad con el dólar y volverá la inflación.”'
    q_end = draw_wrapped(draw, right_x0 + s_pad, quote_y + 12, es_quote, font(FONT_GEORGIA_ITALIC, 21), sw_in, INK_MID, 28)
    ref_txt = '（草案全文及国会审议追踪见第二至第八版）'
    draw_text_checked(
        draw,
        (right_x0 + (right_w - draw.textlength(ref_txt, font=song_bold(22))) / 2, sec_bot - 36),
        ref_txt,
        song_bold(22),
        INK_BLACK,
        'sum_ref',
    )

    # =========================================================================
    # D. AUTHENTIC MONOCHROME MARKET QUOTES BAND (y = 2256 .. 2324)
    #    100% contemporaneous March 20 closing market quotations
    # =========================================================================
    tk_y = 2258
    draw.rectangle((ML, tk_y, MR, tk_y + 6), fill=INK_BLACK)
    draw.line((ML, tk_y + 64, MR, tk_y + 64), fill=INK_BLACK, width=4)
    fill_halftone_box(canvas, (ML, tk_y + 6, MR, tk_y + 64), density=0.058, pitch=5.0)

    ticker_items = [
        '昨日金融街收盘行市（3月20日）',
        '自由美元 9,980 奥币',
        '法定上限 10,000 奥币',
        '隔夜拆借 76%',
        '定存月息 20%',
        '二月物价 +27.0%',
    ]
    tf_lbl = song_black(26)
    tf_val = song_bold(26)
    for t in ticker_items:
        check_font_glyphs(tf_val, t, 'ticker')
    widths = [draw.textlength(t, font=(tf_lbl if i == 0 else tf_val)) for i, t in enumerate(ticker_items)]
    sep = '　·　'
    sep_w = draw.textlength(sep, font=tf_val)
    total_tk = sum(widths) + sep_w * (len(ticker_items) - 1)
    tx = ML + (INNER_W - total_tk) / 2
    for i, item in enumerate(ticker_items):
        f_use = tf_lbl if i == 0 else tf_val
        draw.text((tx, tk_y + 20), item, font=f_use, fill=INK_BLACK)
        tx += widths[i]
        if i < len(ticker_items) - 1:
            draw.text((tx, tk_y + 20), sep, font=tf_val, fill=INK_MID)
            tx += sep_w

    # =========================================================================
    # E. LOWER THREE-COLUMN JOURNALISTIC DISPATCHES (y = 2344 .. 3048)
    #    Each dispatch opens with a classic oversized Drop Cap (大字开头)
    # =========================================================================
    low_y0 = 2346
    low_y1 = 3048
    col_gap = 44
    col_w = (INNER_W - 2 * col_gap) // 3  # 696
    c1_x = ML
    c2_x = c1_x + col_w + col_gap
    c3_x = c2_x + col_w + col_gap

    draw.line((c1_x + col_w + col_gap // 2, low_y0, c1_x + col_w + col_gap // 2, low_y1), fill=INK_BLACK, width=2)
    draw.line((c2_x + col_w + col_gap // 2, low_y0, c2_x + col_w + col_gap // 2, low_y1), fill=INK_BLACK, width=2)

    col_body_f = song_reg(28)
    col_step = 40

    dispatches = [
        (
            c1_x,
            '佛罗里达街换汇长龙渐缓',
            '证交所闻讯沸腾，场内料蓝筹股开盘急涨',
            '金融街直击 · 本报记者布市报道',
            [
                '消息自经济部大楼传开后，市中心佛罗里达街与科连特斯街的换汇柜台旋即涌满探询行情的市民。连日抢购美元现钞的焦灼长队在午后明显收短，自由汇市美元报价迅速向一万奥币的法定上限靠拢，牌价波动较前两日大幅收窄。',
                '萨米恩托街证券交易所内更是一片喧腾。多家券商坦言，政府一旦以法律封死印钞闸门，长期承压的本币资产将迎剧烈重估，场内普遍预计今日开盘领涨蓝筹股涨幅或冲向三成，单日成交有望放量至数千万美元。',
                '街头杂货与家电铺主则暂缓贴出新一轮涨价签，有店主称“先看国会下周表决”，静候四月一日新制落地。',
            ],
            '（金融与股市详讯见第十版）',
        ),
        (
            c2_x,
            '国企裁员令备妥　学杂拟降',
            '首轮削减逾万岗位，公用费率理顺后冻结',
            '内阁与民生 · 本报国会采访组',
            [
                '为兑现“绝不向央行透支”的财政平衡承诺，内阁同步拟妥国有企业减员方案。本报获悉，涉及铁路、国家海运及造船厂等部门首批一万六千余名雇员的裁撤法令业已备妥，配合世界银行重组协议，两年内拟累计精简八万八千人。',
                '公用事业收费方面，电、水、铁路与邮政经最后一次微调理顺后即自四月起全面冻结；工业用电与燃气另予一成半至两成让利，以稳住厂商出厂成本并平抑下游报价。',
                '随废除指数化临近，多所私立学校与私营医疗机构已商定下月下调收费一成左右，中产家庭月度账单初现松动迹象。',
            ],
            '（国企改革与物价见第十四版）',
        ),
        (
            c3_x,
            '圣马丁街银行界连夜核账',
            '央行交出发钞与贴现退路，挤兑考题悬而未决',
            '银行业观察 · 财经评论员专栏',
            [
                '法案文本甫一流出，圣马丁街多家商业银行主管便连夜核算头寸账本。多位城中金融人士向本报坦言，以百分百外汇储备锁死货币发行，固然有望在数月内扑灭延续四十余年的赤字通胀，但中央银行自此亦等于自缚双手。',
                '按草案条文，今后央行不仅无权为国库印钞垫款，连商业银行遭遇集中提现时赖以救急的“贴现窗口”亦将依法锁闭，财政缺口须改靠外债或缩支应对。',
                '一位大行董事直言：“倘若日后外部资本骤停或邻国币值动荡，汇率不能贬、央行又印不出美元，银行体系的准备金防线将直面严酷大考。”',
            ],
            '（本报金融专评见第六版）',
        ),
    ]

    col_ends: list[int] = []
    for idx, (cx0, head, sub, tag, paras, ref_s) in enumerate(dispatches):
        draw_text_checked(draw, (cx0, low_y0), head, song_black(38), INK_BLACK, f'col_h_{idx}')
        draw_text_checked(draw, (cx0, low_y0 + 47), sub, song_bold(24), INK_MID, f'col_s_{idx}')
        draw.line((cx0, low_y0 + 81, cx0 + col_w, low_y0 + 81), fill=INK_BLACK, width=2)
        draw_text_checked(draw, (cx0, low_y0 + 89), tag, song_bold(21), INK_GREY, f'col_tag_{idx}')
        end_y = draw_drop_cap_article(
            draw,
            cx0,
            low_y0 + 122,
            col_w,
            paras,
            col_body_f,
            col_step,
            drop_lines=3,
            boxed_drop=False,
            para_gap=9,
        )
        col_ends.append(end_y)
        draw_text_checked(
            draw,
            (cx0 + col_w - draw.textlength(ref_s, font=song_bold(21)), low_y1 - 24),
            ref_s,
            song_bold(21),
            INK_GREY,
            f'col_ref_{idx}',
        )

    # =========================================================================
    # F. AUTHENTIC NEWSPAPER FOLIO FOOTER (y = 3064 .. 3124)
    # =========================================================================
    fy = 3068
    draw.line((ML, fy, MR, fy), fill=INK_BLACK, width=3)
    draw.line((ML, fy + 6, MR, fy + 6), fill=INK_BLACK, width=1)
    foot_left = 'CLARÍN · Diario de la mañana · Piedras 1743, Buenos Aires'
    foot_mid = 'Propiedad Intelectual Nº 208.114'
    foot_right = '1991 年 3 月 21 日 · 星期四 · 第 1 版'
    ff_en = font(FONT_TIMES_REG, 23)
    ff_zh = song_reg(23)
    draw_text_checked(draw, (ML + 4, fy + 16), foot_left, ff_en, INK_GREY, 'foot_l')
    draw_text_checked(draw, ((W - draw.textlength(foot_mid, font=ff_en)) / 2 + 12, fy + 16), foot_mid, ff_en, INK_GREY, 'foot_m')
    draw_text_checked(draw, (MR - draw.textlength(foot_right, font=ff_zh) - 4, fy + 16), foot_right, ff_zh, INK_GREY, 'foot_r')

    # Layout diagnostics to guarantee zero vertical overflow or collisions
    print(
        f'[LAYOUT] s1_end={s1_end} (max {sec_bot - 30}), s2_end={s2_end} (max {sec_bot - 30}), '
        f'sum_end={sy} (max {quote_y - 12}), quote_end={q_end} (max {sec_bot - 40}), '
        f'cols={col_ends} (max {low_y1 - 28})',
        flush=True,
    )
    assert s1_end <= sec_bot - 10, f'Lead subcol 1 overflow: {s1_end} > {sec_bot - 10}'
    assert s2_end <= sec_bot - 28, f'Lead subcol 2 overflow: {s2_end} > {sec_bot - 28}'
    assert sy <= quote_y - 8, f'Summary box overflow into quote: {sy} > {quote_y - 8}'
    assert q_end <= sec_bot - 36, f'Spanish quote overflow into ref line: {q_end} > {sec_bot - 36}'
    for i, cy in enumerate(col_ends):
        assert cy <= low_y1 - 26, f'Lower column {i + 1} overflow: {cy} > {low_y1 - 26}'

    return canvas


def build_paper_textures(out_dir: str, ref_dir: str, reuse_paper: bool = False) -> None:
    os.makedirs(out_dir, exist_ok=True)
    ink_rgba = compose_ink_layer(ref_dir)
    ink_rgba.save(os.path.join(out_dir, 'print_ink.png'))

    blank_path = os.path.join(out_dir, 'paper_blank.png')
    height_path = os.path.join(out_dir, 'paper_height.png')

    if reuse_paper and os.path.exists(blank_path) and os.path.exists(height_path):
        b_srgb = np.asarray(Image.open(blank_path).convert('RGB'), dtype=F) / 255.0
        paper_lin = np.where(b_srgb <= 0.04045, b_srgb / 12.92, ((b_srgb + 0.055) / 1.055) ** 2.4)
        ink_arr = np.asarray(ink_rgba, dtype=F) / 255.0
        ink_rgb_lin = np.where(ink_arr[..., :3] <= 0.04045, ink_arr[..., :3] / 12.92, ((ink_arr[..., :3] + 0.055) / 1.055) ** 2.4)
        ink_a = ink_arr[..., 3]
        press_grain = sk.noise(H, W, 933, 1.3, 8.5, 0.35)
        take = np.clip(0.94 + 0.055 * press_grain, 0.76, 1.0)
        eff_a = np.clip(ink_a * take, 0.0, 1.0)
        mixed_lin = paper_lin * (1.0 - eff_a[..., None] * 0.97) + ink_rgb_lin * (eff_a[..., None] * 0.97)
        sk.save_color(os.path.join(out_dir, 'paper_albedo.png'), mixed_lin)
        flat_img = Image.fromarray((np.clip(sk.to_srgb(mixed_lin), 0, 1) * 255 + 0.5).astype(np.uint8))
        flat_img.save(os.path.join(out_dir, 'flat_preview.jpg'), quality=93)
        print('Updated monochrome press ink & paper_albedo (fast reuse) in', out_dir)
        return

    size_mm = (285.0, 380.0)
    ppm = W / size_mm[0]
    ghost_cols = sk.lines_of_type(size_mm, ppm, 911, (14, 34, 271, 366), 4.2, 1.65, 5, 4.5, mirrored=True)
    ghost_head = sk.lines_of_type(size_mm, ppm, 912, (14, 14, 271, 28), 16.0, 11.0, 1, 4.0, mirrored=True)
    ghost = np.maximum(ghost_cols, 0.7 * ghost_head)

    paper_lin, paper_h = sk.paper(
        size_mm,
        ppm,
        seed=921,
        tone=(0.615, 0.548, 0.415),
        coarse=0.90,
        age=0.78,
        fox=0.22,
        hands=0.58,
        across=(190.0,),
        down=(142.5,),
        crush=0.0085,
        cell=72.0,
        ghost=ghost,
    )
    if paper_lin.shape[:2] != (H, W):
        paper_lin = np.stack([sk.resized(paper_lin[..., c], H, W) for c in range(3)], -1)
        paper_h = sk.resized(paper_h, H, W)

    sk.save_color(blank_path, paper_lin)

    ink_arr = np.asarray(ink_rgba, dtype=F) / 255.0
    ink_rgb_lin = np.where(ink_arr[..., :3] <= 0.04045, ink_arr[..., :3] / 12.92, ((ink_arr[..., :3] + 0.055) / 1.055) ** 2.4)
    ink_a = ink_arr[..., 3]
    press_grain = sk.noise(H, W, 933, 1.3, 8.5, 0.35)
    take = np.clip(0.94 + 0.055 * press_grain, 0.76, 1.0)
    eff_a = np.clip(ink_a * take, 0.0, 1.0)
    mixed_lin = paper_lin * (1.0 - eff_a[..., None] * 0.97) + ink_rgb_lin * (eff_a[..., None] * 0.97)
    combined_h = paper_h - 0.006 * eff_a

    sk.save_color(os.path.join(out_dir, 'paper_albedo.png'), mixed_lin)
    span = sk.save_height(height_path, combined_h)
    with open(os.path.join(out_dir, 'paper_albedo.json'), 'w') as f:
        json.dump({'span': span}, f)

    flat_img = Image.fromarray((np.clip(sk.to_srgb(mixed_lin), 0, 1) * 255 + 0.5).astype(np.uint8))
    flat_img.save(os.path.join(out_dir, 'flat_preview.jpg'), quality=93)

    under_ppm = 5.5
    u_lin, u_h = sk.paper(size_mm, under_ppm, seed=941, tone=(0.565, 0.498, 0.370), coarse=0.92, age=0.92, fox=0.22, hands=0.35)
    u_type = sk.lines_of_type(size_mm, under_ppm, 942, (12, 14, 273, 366), 4.0, 1.65, 5, 4.0, mirrored=False)
    u_lin = sk.tint(u_lin, 0.60 * u_type, (0.045, 0.040, 0.036))
    sk.save_color(os.path.join(out_dir, 'paper_under.png'), u_lin)
    u_span = sk.save_height(os.path.join(out_dir, 'paper_under_height.png'), u_h)
    with open(os.path.join(out_dir, 'paper_under.json'), 'w') as f:
        json.dump({'span': u_span}, f)

    felt_lin, felt_h = sk.felt((160, 160), 12, 41)
    sk.save_color(os.path.join(out_dir, 'felt.png'), felt_lin)
    f_span = sk.save_height(os.path.join(out_dir, 'felt_height.png'), felt_h)
    with open(os.path.join(out_dir, 'felt.json'), 'w') as f:
        json.dump({'span': f_span}, f)

    slip_lin, slip_h = sk.paper((180, 240), 7, 955, tone=(0.690, 0.612, 0.450), coarse=0.20, age=0.65, fox=0.45, hands=0.75)
    slip_type = sk.lines_of_type((180, 240), 7, 956, (16, 20, 164, 220), 5.0, 2.0, 2, 6.0, mirrored=False)
    slip_lin = sk.tint(slip_lin, 0.55 * slip_type, (0.06, 0.055, 0.05))
    sk.save_color(os.path.join(out_dir, 'dossier_slip.png'), slip_lin)
    s_span = sk.save_height(os.path.join(out_dir, 'dossier_slip_height.png'), slip_h)
    with open(os.path.join(out_dir, 'dossier_slip.json'), 'w') as f:
        json.dump({'span': s_span}, f)

    print('Built all monochrome press textures in', out_dir)


if __name__ == '__main__':
    reuse = '--reuse-paper' in sys.argv
    pos_args = [a for a in sys.argv[1:] if not a.startswith('--')]
    out = pos_args[0] if len(pos_args) > 0 else '/tmp/interlude_ar_s1_s2'
    ref = pos_args[1] if len(pos_args) > 1 else '/Users/zzn/.gemini/antigravity/brain/1fdf3577-213d-448f-9865-ae6f073e4525/scratch/ref_clarin'
    build_paper_textures(out, ref, reuse_paper=reuse)
