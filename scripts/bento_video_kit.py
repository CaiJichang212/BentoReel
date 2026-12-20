#!/usr/bin/env python3
"""Deterministic 1080p Bento video engine: algebraic zero-overflow layouts, mixed CJK/ASCII word-wrap,
pure vector badges/arrows, first-party photo frames, TTS drift validation & surgical silence splicing,
DP pause-beat alignment, two-tier stage/subtitle cache, 24fps local ROI/Cairo animation, and zero-copy FFmpeg encoding."""

import json
import math
import os
import re
import subprocess
import time
import wave
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

try:
    import cairo  # Optional PyCairo acceleration for 24fps vector viewports
except ImportError:
    cairo = None

DEFAULT_W, DEFAULT_H = 1920, 1080

FONT_REG_PATH = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
FONT_BOLD_PATH = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
FONT_MONO_PATH = "/usr/share/fonts/truetype/liberation2/LiberationMono-Bold.ttf"

# Steady ~240-255 chars/min single-speaker passionate tech-geek voiceover preset
GEEK_TTS_STYLE = (
    "Passionate, articulate Chinese tech geek sharing hands-on insights with peers, "
    "steady moderate pace, natural comfortable pauses between sentences, "
    "neither too fast nor too slow, clear crisp articulation, consistent warm timbre throughout"
)

PALETTE = {
    "bg_cream": (247, 246, 242),
    "ink_dark": (28, 35, 49),
    "ink_body": (62, 72, 88),
    "ink_muted": (118, 128, 143),
    "white": (255, 255, 255),
    "dark_ide": (30, 36, 48),
    "navy_cover": (14, 21, 38),
    "gray_bg": (237, 238, 240),
    "gray_bd": (203, 210, 219),
    "blue": ((233, 243, 252), (59, 130, 246), (29, 78, 216)),
    "amber": ((253, 243, 224), (245, 158, 11), (180, 83, 9)),
    "green": ((232, 247, 238), (16, 185, 129), (4, 120, 87)),
    "purple": ((242, 237, 252), (139, 92, 246), (109, 40, 217)),
    "red": ((254, 236, 236), (239, 68, 68), (185, 28, 28)),
    "pink": ((253, 236, 245), (225, 62, 138), (157, 23, 77)),
    "teal": ((230, 248, 246), (20, 184, 166), (15, 118, 110)),
    "openai_green": ((231, 246, 241), (16, 163, 127), (11, 114, 89)),
    "claude_terracotta": ((252, 240, 235), (217, 119, 87), (154, 74, 48)),
    "gemini_blue": ((235, 242, 254), (66, 133, 244), (26, 86, 196)),
}

# Characters known to render as tofu (☒) or suffer severe baseline shift in NotoSansCJK Pillow text
_BANNED_GLYPHS = set("✕✖✗✘▸▹▾▴↻↺▼▽▲△⚡🔥💡🚀✨🎯📌🛠️⚠️✅❌")
_SAFE_SYMBOLS = set("✓×▶★☆!•·→←↑↓—–…")

_CJK_TRAIL_PUNCT = set("，。！？；：、）》”】』〉,.;:!?)%]")
_CJK_LEAD_PUNCT = set("（《“【『〈([")
_ASCII_TOKEN_RE = re.compile(r"^[A-Za-z0-9_./+\-$%@:#&*=~^]+$")


def ease_out_cubic(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return 1.0 - (1.0 - t) ** 3


def ease_in_out_cubic(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return 4.0 * t * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 3) / 2.0


def format_mmss(sec: float) -> str:
    s = max(0, int(round(sec)))
    return f"{s // 60:02d}:{s % 60:02d}"


def get_sc_font(size: int, bold: bool = True, mono: bool = False) -> ImageFont.FreeTypeFont:
    """Loads Noto Sans CJK SC (Simplified Chinese locked via index=2) or LiberationMono-Bold."""
    if mono:
        return ImageFont.truetype(FONT_MONO_PATH, size)
    path = FONT_BOLD_PATH if bold else FONT_REG_PATH
    return ImageFont.truetype(path, size, index=2)


def load_1080p_fonts() -> dict:
    """Crisp typography scale calibrated for 1920x1080 Full-HD readability."""
    return {
        "xs": get_sc_font(21, bold=False),
        "xsb": get_sc_font(21, bold=True),
        "sm": get_sc_font(24, bold=False),
        "smb": get_sc_font(24, bold=True),
        "md": get_sc_font(28, bold=False),
        "mdb": get_sc_font(28, bold=True),
        "lg": get_sc_font(34, bold=True),
        "xl": get_sc_font(44, bold=True),
        "sub": get_sc_font(32, bold=True),
        "mono": get_sc_font(22, mono=True),
    }


def assert_safe_glyphs(txt: str, label: str = "text"):
    """Deterministic anti-tofu lint: blocks color emojis and missing/unstable glyphs at build time."""
    if not txt:
        return
    for ch in txt:
        cp = ord(ch)
        is_emoji_block = (
            0x1F000 <= cp <= 0x1FAFF
            or cp in (0xFE0F, 0x200D)
            or (0x2600 <= cp <= 0x27BF and ch not in _SAFE_SYMBOLS)
        )
        if ch in _BANNED_GLYPHS or is_emoji_block:
            raise ValueError(
                f"Unsafe glyph {ch!r} (U+{cp:04X}) in {label}: causes tofu (☒) or baseline drift in CJK fonts. "
                f"Replace with draw_vector_arrow(), draw_check_badge(), draw_cross_badge(), or safe symbols ('✓','×','▶','★','•')."
            )


def assert_inside(child_box: list, parent_box: list, pad: int = 8, label: str = "element"):
    """Raises ValueError immediately if child_box overflows parent_box inner padding."""
    cx0, cy0, cx1, cy1 = child_box
    px0, py0, px1, py1 = parent_box
    if cx0 < px0 + pad or cy0 < py0 + pad or cx1 > px1 - pad or cy1 > py1 - pad:
        raise ValueError(
            f"Layout overflow on {label}: child {[int(v) for v in child_box]} exceeds parent "
            f"{[int(v) for v in parent_box]} (required inner pad={pad}px). "
            f"Use layout_vstack(), layout_grid(), or draw_pill_flow(..., bottom_y=...) instead of manual offsets."
        )


# ---------------------------------------------------------------------------
# Algebraic Zero-Overflow Layout Engines (P0 Structural Elimination of Magic Y)
# ---------------------------------------------------------------------------

def layout_vstack(parent_box: list, count: int, top_y: int = None, bottom_y: int = None,
                  pad_x: int = 24, pad_top: int = 24, pad_bottom: int = 24,
                  gap: int = 16, weights: list = None, min_h: int = 36) -> list:
    """Computes `count` vertically stacked boxes strictly inside parent_box with zero manual coordinate math."""
    if count <= 0:
        return []
    px0, py0, px1, py1 = parent_box
    x0, x1 = px0 + pad_x, px1 - pad_x
    y_start = top_y if top_y is not None else (py0 + pad_top)
    y_end = bottom_y if bottom_y is not None else (py1 - pad_bottom)
    avail_h = y_end - y_start - gap * (count - 1)
    if avail_h < count * min_h:
        raise ValueError(
            f"layout_vstack underflow in parent {parent_box}: avail_h={avail_h}px for {count} items "
            f"(needs >= {count * min_h}px). Reduce count, gap ({gap}), or top_y ({y_start})."
        )
    w_arr = np.array(weights if weights is not None else [1.0] * count, dtype=np.float64)
    w_arr = w_arr / w_arr.sum()
    heights = [int(round(avail_h * w)) for w in w_arr]
    heights[-1] = avail_h - sum(heights[:-1])

    boxes = []
    cy = y_start
    for idx, h_i in enumerate(heights):
        box = [x0, cy, x1, cy + h_i]
        assert_inside(box, parent_box, pad=min(pad_x, pad_bottom, 8), label=f"vstack[{idx}]")
        boxes.append(box)
        cy += h_i + gap
    return boxes


def layout_hstack(parent_box: list, count: int, top_y: int = None, bottom_y: int = None,
                  pad_x: int = 24, pad_top: int = 24, pad_bottom: int = 24,
                  gap: int = 20, weights: list = None, min_w: int = 60) -> list:
    """Computes `count` horizontally distributed columns strictly inside parent_box."""
    if count <= 0:
        return []
    px0, py0, px1, py1 = parent_box
    y0 = top_y if top_y is not None else (py0 + pad_top)
    y1 = bottom_y if bottom_y is not None else (py1 - pad_bottom)
    x_start, x_end = px0 + pad_x, px1 - pad_x
    avail_w = x_end - x_start - gap * (count - 1)
    if avail_w < count * min_w:
        raise ValueError(f"layout_hstack underflow in {parent_box}: avail_w={avail_w}px for {count} cols.")
    w_arr = np.array(weights if weights is not None else [1.0] * count, dtype=np.float64)
    w_arr = w_arr / w_arr.sum()
    widths = [int(round(avail_w * w)) for w in w_arr]
    widths[-1] = avail_w - sum(widths[:-1])

    boxes = []
    cx = x_start
    for idx, w_i in enumerate(widths):
        box = [cx, y0, cx + w_i, y1]
        assert_inside(box, parent_box, pad=min(pad_x, pad_bottom, 8), label=f"hstack[{idx}]")
        boxes.append(box)
        cx += w_i + gap
    return boxes


def layout_grid(parent_box: list, rows: int, cols: int, top_y: int = None, bottom_y: int = None,
                pad_x: int = 24, pad_top: int = 24, pad_bottom: int = 24,
                gap_x: int = 20, gap_y: int = 20) -> list:
    """Returns row-major list of `rows * cols` cell boxes strictly contained within parent_box."""
    row_boxes = layout_vstack(parent_box, rows, top_y=top_y, bottom_y=bottom_y,
                              pad_x=pad_x, pad_top=pad_top, pad_bottom=pad_bottom, gap=gap_y, min_h=32)
    cells = []
    for r_box in row_boxes:
        col_boxes = layout_hstack(r_box, cols, top_y=r_box[1], bottom_y=r_box[3],
                                  pad_x=0, pad_top=0, pad_bottom=0, gap=gap_x, min_w=48)
        for c_idx, c_box in enumerate(col_boxes):
            assert_inside(c_box, parent_box, pad=min(pad_x, pad_bottom, 8), label=f"grid_cell[{c_idx}]")
            cells.append(c_box)
    return cells


# ---------------------------------------------------------------------------
# Pure Vector Geometric Symbols (Zero Font Dependency, Zero Tofu)
# ---------------------------------------------------------------------------

def draw_vector_arrow(draw: ImageDraw.ImageDraw, start_xy: tuple, end_xy: tuple,
                      color: tuple, width: int = 4, head_len: int = 14, head_w: int = 10):
    """Draws a crisp vector line + filled arrowhead at any angle (replaces unstable '▼'/'▸' font chars)."""
    x0, y0 = float(start_xy[0]), float(start_xy[1])
    x1, y1 = float(end_xy[0]), float(end_xy[1])
    dx, dy = x1 - x0, y1 - y0
    dist = math.hypot(dx, dy)
    if dist < 1e-3:
        return
    ux, uy = dx / dist, dy / dist
    px, py = -uy, ux
    bx, by = x1 - ux * head_len, y1 - uy * head_len
    lx, ly = bx + px * head_w, by + py * head_w
    rx, ry = bx - px * head_w, by - py * head_w
    shaft_end = (bx + ux * 2, by + uy * 2)
    draw.line([(x0, y0), shaft_end], fill=color, width=width)
    draw.polygon([(x1, y1), (lx, ly), (rx, ry)], fill=color)


def draw_check_badge(draw: ImageDraw.ImageDraw, cx: int, cy: int, radius: int = 14,
                     bg: tuple = (16, 185, 129), fg: tuple = (255, 255, 255), stroke: int = 3):
    """Draws a vector circular checkmark badge."""
    draw.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=bg)
    r = radius * 0.52
    p1 = (cx - r * 0.85, cy + r * 0.05)
    p2 = (cx - r * 0.18, cy + r * 0.72)
    p3 = (cx + r * 0.92, cy - r * 0.58)
    draw.line([p1, p2, p3], fill=fg, width=stroke, joint="curve")


def draw_cross_badge(draw: ImageDraw.ImageDraw, cx: int, cy: int, radius: int = 14,
                     bg: tuple = (239, 68, 68), fg: tuple = (255, 255, 255), stroke: int = 3):
    """Draws a vector circular cross (X) badge."""
    draw.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=bg)
    r = radius * 0.44
    draw.line([(cx - r, cy - r), (cx + r, cy + r)], fill=fg, width=stroke)
    draw.line([(cx - r, cy + r), (cx + r, cy - r)], fill=fg, width=stroke)


# ---------------------------------------------------------------------------
# Cards, Collision-Proof Header, Dynamic Pills, Mixed Word-Wrap & Metric Bars
# ---------------------------------------------------------------------------

def draw_card(img: Image.Image, box: list, fill: tuple, border_color=None,
              border_width: int = 2, radius: int = 24, shadow: bool = False,
              active: bool = True, highlight: bool = False, parent_box: list = None, pad_in_parent: int = 12):
    """Draws a rounded Bento card. Render full content on all sibling cards from frame 0:
    pass active=True on the focused card (4px accent border + glow) and active=False on siblings."""
    if parent_box is not None:
        assert_inside(box, parent_box, pad=pad_in_parent, label="card")
    x0, y0, x1, y1 = box
    is_glow = highlight or (active and border_color is not None and border_width >= 3)
    if shadow or is_glow:
        pad = 28
        sh = Image.new("RGBA", (x1 - x0 + pad * 2, y1 - y0 + pad * 2), (0, 0, 0, 0))
        alpha = 48 if is_glow else 18
        scol = (*border_color[:3], alpha) if (is_glow and border_color) else (20, 28, 40, alpha)
        ImageDraw.Draw(sh).rounded_rectangle(
            [pad, pad + 6, pad + (x1 - x0), pad + (y1 - y0) + 6], radius=radius, fill=scol
        )
        sh = sh.filter(ImageFilter.GaussianBlur(radius=12 if is_glow else 8))
        img.alpha_composite(sh, (x0 - pad, y0 - pad))

    eff_bd = border_color if active else PALETTE["gray_bd"]
    eff_bw = (max(4, border_width) if highlight else border_width) if active else 2
    ImageDraw.Draw(img).rounded_rectangle(
        box, radius=radius, fill=fill, outline=eff_bd, width=eff_bw if eff_bd else 0
    )


def apply_inactive_veil(img: Image.Image, box: list, radius: int = 24, alpha: int = 60):
    """Applies a light warm-cream softening veil over an unselected card AFTER its full content is drawn."""
    x0, y0, x1, y1 = box
    veil = Image.new("RGBA", (x1 - x0, y1 - y0), (0, 0, 0, 0))
    ImageDraw.Draw(veil).rounded_rectangle(
        [0, 0, x1 - x0 - 1, y1 - y0 - 1], radius=radius, fill=(*PALETTE["bg_cream"], alpha)
    )
    img.alpha_composite(veil, (x0, y0))


def measure_pill(draw: ImageDraw.ImageDraw, txt: str, font, pad_x: int = 18, pad_y: int = 9) -> tuple:
    assert_safe_glyphs(txt, label=f"pill({txt})")
    bb = draw.textbbox((0, 0), txt, font=font)
    return (bb[2] - bb[0]) + pad_x * 2, (bb[3] - bb[1]) + pad_y * 2, bb


def draw_pill(draw: ImageDraw.ImageDraw, x: int, cy: int, txt: str, font, bg: tuple, fg: tuple,
              pad_x: int = 18, pad_y: int = 9, border=None, parent_box: list = None, pad_in_parent: int = 8) -> int:
    """Draws a rounded pill and returns its exact rendered pixel width `pw` (always compute next_x = x + pw + gap)."""
    pw, ph, bb = measure_pill(draw, txt, font, pad_x=pad_x, pad_y=pad_y)
    y0 = int(round(cy - ph / 2))
    pbox = [x, y0, x + pw, y0 + ph]
    if parent_box is not None:
        assert_inside(pbox, parent_box, pad=pad_in_parent, label=f"pill({txt})")
    draw.rounded_rectangle(pbox, radius=ph // 2, fill=bg, outline=border, width=2 if border else 0)
    draw.text((x + pad_x - bb[0], y0 + pad_y - bb[1]), txt, font=font, fill=fg)
    return pw


def draw_pill_right(draw: ImageDraw.ImageDraw, right_x: int, cy: int, txt: str, font, bg: tuple, fg: tuple,
                    pad_x: int = 18, pad_y: int = 9, border=None, parent_box: list = None, pad_in_parent: int = 8) -> int:
    """Right-anchored pill so top-right badges never overflow card borders."""
    pw, _, _ = measure_pill(draw, txt, font, pad_x=pad_x, pad_y=pad_y)
    return draw_pill(draw, right_x - pw, cy, txt, font, bg, fg,
                     pad_x=pad_x, pad_y=pad_y, border=border, parent_box=parent_box, pad_in_parent=pad_in_parent)


def measure_pill_flow(draw: ImageDraw.ImageDraw, parent_box: list, pills: list, font,
                      pad_x_inner: int = 24, pill_pad_x: int = 16, pill_pad_y: int = 7,
                      gap_x: int = 12, gap_y: int = 10) -> tuple:
    """Pre-computes (total_height, rows_plan) for a wrapped pill group inside parent_box without drawing."""
    if not pills:
        return 0, []
    px0, _, px1, _ = parent_box
    avail_w = (px1 - pad_x_inner) - (px0 + pad_x_inner)
    rows = []
    cur_row, cur_w, cur_h = [], 0, 0

    for item in pills:
        txt, bg, fg, bd = item
        pw, ph, _ = measure_pill(draw, txt, font, pad_x=pill_pad_x, pad_y=pill_pad_y)
        if pw > avail_w:
            raise ValueError(
                f"Single pill '{txt}' (width={pw}px) exceeds available inner width {avail_w}px of {parent_box}."
            )
        if cur_row and (cur_w + gap_x + pw) > avail_w:
            rows.append((cur_h, cur_row))
            cur_row, cur_w, cur_h = [(txt, bg, fg, bd, pw, ph)], pw, ph
        else:
            cur_w = pw if not cur_row else (cur_w + gap_x + pw)
            cur_h = max(cur_h, ph)
            cur_row.append((txt, bg, fg, bd, pw, ph))
    if cur_row:
        rows.append((cur_h, cur_row))

    total_h = sum(r[0] for r in rows) + gap_y * (len(rows) - 1)
    return total_h, rows


def draw_pill_flow(draw: ImageDraw.ImageDraw, parent_box: list, pills: list, font, start_y: int = None,
                   pad_x_inner: int = 24, pill_pad_x: int = 16, pill_pad_y: int = 7,
                   gap_x: int = 12, gap_y: int = 10, bottom_y: int = None, pad_in_parent: int = 8) -> int:
    """Flex-wrap horizontal pill layout inside parent_box.
    Pass `bottom_y=card_box[3] - 20` to reverse-anchor from the card bottom so 2-line wraps NEVER overflow!
    Returns top_y when bottom_y is used (or bottom_y_after when start_y is used)."""
    total_h, rows = measure_pill_flow(
        draw, parent_box, pills, font, pad_x_inner=pad_x_inner,
        pill_pad_x=pill_pad_x, pill_pad_y=pill_pad_y, gap_x=gap_x, gap_y=gap_y
    )
    if not rows:
        return bottom_y if bottom_y is not None else (start_y or parent_box[1])

    reverse_mode = (bottom_y is not None and start_y is None)
    top_y = (bottom_y - total_h) if reverse_mode else (
        start_y if start_y is not None else (parent_box[3] - pad_x_inner - total_h)
    )

    px0 = parent_box[0]
    cy_top = top_y
    for row_h, row_items in rows:
        cx = px0 + pad_x_inner
        for txt, bg, fg, bd, pw, ph in row_items:
            cy = cy_top + row_h // 2
            draw_pill(draw, cx, cy, txt, font, bg, fg, pad_x=pill_pad_x, pad_y=pill_pad_y,
                      border=bd, parent_box=parent_box, pad_in_parent=pad_in_parent)
            cx += pw + gap_x
        cy_top += row_h + gap_y

    return top_y if reverse_mode else (top_y + total_h)


def draw_header(img: Image.Image, fonts: dict, title: str, chapter_tag: str = None,
                right_badge: str = None, accent_tuple: tuple = None,
                x0: int = 72, x1: int = 1848, cy: int = 86, min_gap: int = 36) -> dict:
    """Draws collision-checked 1080p top header without redundant progress dots.
    Dynamically flows title X after chapter_tag pill width and verifies >= min_gap clearance before right_badge."""
    assert_safe_glyphs(title, label="header_title")
    draw = ImageDraw.Draw(img)
    fill_light, accent, ink_acc = accent_tuple if accent_tuple else PALETTE["blue"]

    right_limit = x1
    if right_badge:
        rw = draw_pill_right(
            draw, x1, cy, right_badge, fonts["xsb"],
            bg=PALETTE["white"], fg=PALETTE["ink_body"], border=PALETTE["gray_bd"], pad_x=18, pad_y=9
        )
        right_limit = x1 - rw

    tx = x0
    if chapter_tag:
        lw = draw_pill(
            draw, x0, cy, chapter_tag, fonts["smb"],
            bg=fill_light, fg=ink_acc, border=accent, pad_x=20, pad_y=9
        )
        tx = x0 + lw + 22

    tbb = draw.textbbox((0, 0), title, font=fonts["xl"])
    tw, th = tbb[2] - tbb[0], tbb[3] - tbb[1]
    max_title_w = right_limit - min_gap - tx
    if tw > max_title_w:
        raise ValueError(
            f"Header title '{title}' (width={tw}px) collides with right boundary (max_title_w={max_title_w}px, "
            f"required gap={min_gap}px). Shorten title to <= 20 CJK chars."
        )
    ty = int(round(cy - th / 2)) - tbb[1]
    draw.text((tx - tbb[0], ty), title, font=fonts["xl"], fill=PALETTE["ink_dark"])
    return {"bottom_y": cy + 46, "title_x": tx, "max_title_w": max_title_w, "right_limit": right_limit}


def tokenize_mixed_cjk(txt: str) -> list:
    """Splits mixed CJK + English/numeric text into atomic wrap tokens:
    keeps English words, numbers, hyphenated terms ('Liquid-Glass', 'Aqua', '$1.50') intact while allowing CJK char wrap
    and binding leading/trailing CJK punctuation so lines never start with '，' or '。'."""
    raw = []
    i, n = 0, len(txt)
    while i < n:
        ch = txt[i]
        if ch == "\n":
            raw.append("\n")
            i += 1
        elif ch in (" ", "\t"):
            raw.append(" ")
            while i < n and txt[i] in (" ", "\t"):
                i += 1
        elif _ASCII_TOKEN_RE.match(ch):
            j = i + 1
            while j < n and _ASCII_TOKEN_RE.match(txt[j]):
                j += 1
            raw.append(txt[i:j])
            i = j
        else:
            raw.append(ch)
            i += 1

    # Bind leading punctuation forward and trailing punctuation backward
    merged = []
    idx = 0
    while idx < len(raw):
        tok = raw[idx]
        if tok in _CJK_LEAD_PUNCT and idx + 1 < len(raw) and raw[idx + 1] not in ("\n", " "):
            merged.append(tok + raw[idx + 1])
            idx += 2
            continue
        if tok in _CJK_TRAIL_PUNCT and merged and merged[-1] not in ("\n", " "):
            merged[-1] = merged[-1] + tok
        else:
            merged.append(tok)
        idx += 1
    return merged


def draw_wrapped(draw: ImageDraw.ImageDraw, x: int, y: int, txt: str, font, fill: tuple,
                 max_w: int, line_gap: int = 10, parent_box: list = None, pad_bottom: int = 10) -> int:
    """Mixed CJK + English word-safe line wrapper with strict parent_box bottom overflow check."""
    assert_safe_glyphs(txt, label="wrapped_text")
    tokens = tokenize_mixed_cjk(txt)
    lines, cur = [], ""

    for tok in tokens:
        if tok == "\n":
            lines.append(cur.rstrip())
            cur = ""
            continue
        if tok == " " and not cur:
            continue
        cand = cur + tok
        bb = draw.textbbox((0, 0), cand, font=font)
        if (bb[2] - bb[0]) > max_w and cur.strip():
            lines.append(cur.rstrip())
            cur = "" if tok == " " else tok
        else:
            # Fallback character split only if a single gigantic ASCII token exceeds max_w on its own
            if not cur and (bb[2] - bb[0]) > max_w and len(tok) > 1:
                sub = ""
                for ch in tok:
                    sbb = draw.textbbox((0, 0), sub + ch, font=font)
                    if (sbb[2] - sbb[0]) > max_w and sub:
                        lines.append(sub)
                        sub = ch
                    else:
                        sub += ch
                cur = sub
            else:
                cur = cand
    if cur.strip():
        lines.append(cur.rstrip())

    cy = y
    for ln in lines:
        if not ln:
            cy += line_gap * 2
            continue
        bb = draw.textbbox((0, 0), ln, font=font)
        lh = bb[3] - bb[1]
        if parent_box is not None:
            if x < parent_box[0] + 6 or (x + (bb[2] - bb[0])) > parent_box[2] - 6:
                raise ValueError(f"Wrapped line '{ln}' overflows horizontal bounds of {parent_box}")
            if (cy + lh) > (parent_box[3] - pad_bottom):
                raise ValueError(
                    f"Wrapped line '{ln}' (bottom={cy + lh}px) overflows bottom of parent_box {parent_box} "
                    f"(limit={parent_box[3] - pad_bottom}px)."
                )
        draw.text((x - bb[0], cy - bb[1]), ln, font=font, fill=fill)
        cy += lh + line_gap
    return cy


def draw_metric_bar_row(draw: ImageDraw.ImageDraw, parent_box: list, y: int,
                        label_txt: str, value_txt: str, ratio: float, fonts: dict,
                        bar_color: tuple, track_color: tuple = (226, 230, 236),
                        pad_x: int = 24, bar_h: int = 14, gap_text_bar: int = 9,
                        draw_fill: bool = True) -> tuple:
    """Draws a key-value metric header (right-anchoring `value_txt` so it never collides with `label_txt`)
    plus a rounded progress bar below it. Returns `(next_y, bar_box)` for optional 24fps ROI bar animation."""
    assert_safe_glyphs(label_txt, label="metric_label")
    assert_safe_glyphs(value_txt, label="metric_value")
    px0, _, px1, _ = parent_box
    lx = px0 + pad_x
    rx = px1 - pad_x

    l_font = fonts.get("smb", fonts["sm"])
    v_font = fonts.get("mono", fonts["smb"])
    lbb = draw.textbbox((0, 0), label_txt, font=l_font)
    vbb = draw.textbbox((0, 0), value_txt, font=v_font)
    lw, lh = lbb[2] - lbb[0], lbb[3] - lbb[1]
    vw, vh = vbb[2] - vbb[0], vbb[3] - vbb[1]

    if lx + lw + 16 > rx - vw:
        raise ValueError(
            f"Metric row text collision in {parent_box}: label '{label_txt}' ({lw}px) + value '{value_txt}' ({vw}px) "
            f"exceed inner width {rx - lx}px."
        )
    row_h = max(lh, vh)
    bar_y0 = y + row_h + gap_text_bar
    bar_box = [lx, bar_y0, rx, bar_y0 + bar_h]
    assert_inside([lx, y, rx, bar_y0 + bar_h], parent_box, pad=8, label=f"metric_bar({label_txt})")

    draw.text((lx - lbb[0], y - lbb[1]), label_txt, font=l_font, fill=PALETTE["ink_dark"])
    draw.text((rx - vw - vbb[0], y + (row_h - vh) // 2 - vbb[1]), value_txt, font=v_font, fill=bar_color)

    rad = bar_h // 2
    draw.rounded_rectangle(bar_box, radius=rad, fill=track_color)
    r_clamped = float(np.clip(ratio, 0.0, 1.0))
    if draw_fill and r_clamped > 0.005:
        fill_w = max(bar_h, int(round((rx - lx) * r_clamped)))
        draw.rounded_rectangle([lx, bar_y0, lx + fill_w, bar_y0 + bar_h], radius=rad, fill=bar_color)

    return bar_y0 + bar_h, bar_box


# ---------------------------------------------------------------------------
# First-Party Visual Assets: White-Bg Stripping, Aspect-Safe Frames & Catalog
# ---------------------------------------------------------------------------

def load_rgba_clean(path_or_img, strip_white: bool = False, lum_thresh: int = 242, sat_thresh: int = 14) -> Image.Image:
    """Loads an image/logo as RGBA and optionally strips near-white rectangular backgrounds cleanly."""
    img = Image.open(path_or_img).convert("RGBA") if isinstance(path_or_img, str) else path_or_img.convert("RGBA")
    if not strip_white:
        return img
    arr = np.array(img, dtype=np.uint8)
    rgb = arr[:, :, :3].astype(np.int16)
    min_c = rgb.min(axis=2)
    max_c = rgb.max(axis=2)
    sat = max_c - min_c
    # Smooth 10-step feather ramp near white threshold to avoid jagged halo edges
    white_mask = (min_c >= lum_thresh) & (sat <= sat_thresh)
    feather_mask = (min_c >= lum_thresh - 12) & (min_c < lum_thresh) & (sat <= sat_thresh + 6)
    alpha = arr[:, :, 3].astype(np.float32)
    alpha[white_mask] = 0.0
    if np.any(feather_mask):
        ramp = (lum_thresh - min_c[feather_mask]).astype(np.float32) / 12.0
        alpha[feather_mask] = alpha[feather_mask] * np.clip(ramp, 0.0, 1.0)
    arr[:, :, 3] = alpha.astype(np.uint8)
    return Image.fromarray(arr, mode="RGBA")


def sample_edge_bg(img: Image.Image) -> tuple:
    """Samples the median RGB along the 4 outer edges of an image for seamless contain-frame letterboxing."""
    rgb = np.array(img.convert("RGB"))
    h, w, _ = rgb.shape
    band = max(1, min(6, h // 20, w // 20))
    edges = np.concatenate([
        rgb[:band, :].reshape(-1, 3),
        rgb[-band:, :].reshape(-1, 3),
        rgb[:, :band].reshape(-1, 3),
        rgb[:, -band:].reshape(-1, 3),
    ], axis=0)
    med = np.median(edges, axis=0)
    return tuple(int(round(v)) for v in med)


def draw_framed_photo(canvas: Image.Image, photo_or_path, box: list, radius: int = 18,
                      bg_fill: tuple = None, border_color: tuple = (214, 219, 228),
                      border_width: int = 2, inner_pad: int = 10, source_tag: str = None,
                      font=None, strip_white: bool = False, parent_box: list = None, pad_in_parent: int = 10):
    """Aspect-ratio-preserving (`contain`) rounded photo/UI screenshot frame with edge-sampled background
    and optional top-right source attribution pill (never stretches or crops UI screenshots!)."""
    if parent_box is not None:
        assert_inside(box, parent_box, pad=pad_in_parent, label="framed_photo")
    src = load_rgba_clean(photo_or_path, strip_white=strip_white)
    x0, y0, x1, y1 = [int(round(v)) for v in box]
    bw, bh = x1 - x0, y1 - y0
    if bw <= inner_pad * 2 + 4 or bh <= inner_pad * 2 + 4:
        raise ValueError(f"draw_framed_photo box {box} too small for inner_pad={inner_pad}.")

    frame_img = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    if bg_fill != "transparent":
        eff_bg = bg_fill if bg_fill is not None else sample_edge_bg(src)
        fill_rgba = eff_bg if len(eff_bg) == 4 else (*eff_bg[:3], 255)
        ImageDraw.Draw(frame_img).rounded_rectangle([0, 0, bw - 1, bh - 1], radius=radius, fill=fill_rgba)

    avail_w, avail_h = bw - inner_pad * 2, bh - inner_pad * 2
    sw, sh = src.size
    scale = min(avail_w / max(1, sw), avail_h / max(1, sh))
    nw, nh = max(1, int(round(sw * scale))), max(1, int(round(sh * scale)))
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
    px, py = (bw - nw) // 2, (bh - nh) // 2
    frame_img.alpha_composite(resized, (px, py))

    # Clip strictly to rounded mask and draw crisp border
    mask = Image.new("L", (bw, bh), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, bw - 1, bh - 1], radius=radius, fill=255)
    clipped = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    clipped.paste(frame_img, (0, 0), mask)
    if border_color and border_width > 0:
        ImageDraw.Draw(clipped).rounded_rectangle(
            [0, 0, bw - 1, bh - 1], radius=radius, outline=border_color, width=border_width
        )

    canvas.alpha_composite(clipped, (x0, y0))

    if source_tag:
        tag_font = font if font is not None else get_sc_font(19, bold=True)
        cdraw = ImageDraw.Draw(canvas)
        pw, ph, _ = measure_pill(cdraw, source_tag, tag_font, pad_x=12, pad_y=5)
        draw_pill_right(
            cdraw, x1 - 10, y0 + 10 + ph // 2, source_tag, tag_font,
            bg=(24, 30, 42, 215), fg=(255, 255, 255), pad_x=12, pad_y=5,
            parent_box=box, pad_in_parent=6
        )


paste_rounded_contain = draw_framed_photo


def draw_dual_framed_photos(canvas: Image.Image, photo_a, photo_b, box: list, gap: int = 14,
                            tag_a: str = None, tag_b: str = None, font=None,
                            parent_box: list = None, **kwargs) -> list:
    """Side-by-side dual comparison photo frames strictly contained inside `box`."""
    if parent_box is not None:
        assert_inside(box, parent_box, pad=10, label="dual_framed_photos")
    cols = layout_hstack(box, 2, top_y=box[1], bottom_y=box[3], pad_x=0, pad_top=0, pad_bottom=0, gap=gap)
    draw_framed_photo(canvas, photo_a, cols[0], source_tag=tag_a, font=font, **kwargs)
    draw_framed_photo(canvas, photo_b, cols[1], source_tag=tag_b, font=font, **kwargs)
    return cols


def paste_rounded_cover(canvas: Image.Image, photo_or_path, box: list, radius: int = 18,
                        border_color: tuple = None, border_width: int = 0,
                        parent_box: list = None, pad_in_parent: int = 10):
    """Center-cropped (`cover`) rounded image helper for decorative key art ONLY
    (never use `cover` on dense UI screenshots or periodic tables — use `draw_framed_photo` instead)."""
    if parent_box is not None:
        assert_inside(box, parent_box, pad=pad_in_parent, label="rounded_cover")
    src = load_rgba_clean(photo_or_path, strip_white=False)
    x0, y0, x1, y1 = [int(round(v)) for v in box]
    bw, bh = x1 - x0, y1 - y0
    sw, sh = src.size
    scale = max(bw / max(1, sw), bh / max(1, sh))
    nw, nh = max(bw, int(round(sw * scale))), max(bh, int(round(sh * scale)))
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
    cx0, cy0 = (nw - bw) // 2, (nh - bh) // 2
    cropped = resized.crop((cx0, cy0, cx0 + bw, cy0 + bh))
    mask = Image.new("L", (bw, bh), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, bw - 1, bh - 1], radius=radius, fill=255)
    out = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    out.paste(cropped, (0, 0), mask)
    if border_color and border_width > 0:
        ImageDraw.Draw(out).rounded_rectangle([0, 0, bw - 1, bh - 1], radius=radius, outline=border_color, width=border_width)
    canvas.alpha_composite(out, (x0, y0))


def save_assets_catalog(asset_items: list, out_png_path: str, cols: int = 4,
                        cell_w: int = 440, cell_h: int = 310) -> dict:
    """Generates a checkerboard-backed visual catalog contact sheet for first-party logos/screenshots
    (`asset_items`: list of file paths or `(label, path)` tuples) and returns compact metadata dict."""
    entries = [(os.path.basename(x), x) if isinstance(x, str) else x for x in asset_items]
    rows = max(1, (len(entries) + cols - 1) // cols)
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (*PALETTE["bg_cream"], 255))
    draw = ImageDraw.Draw(sheet)
    f_lbl = get_sc_font(19, bold=True)
    f_meta = get_sc_font(17, mono=True)

    summary = []
    for idx, (label, path) in enumerate(entries):
        r, c = divmod(idx, cols)
        bx0, by0 = c * cell_w + 14, r * cell_h + 14
        bx1, by1 = (c + 1) * cell_w - 14, (r + 1) * cell_h - 14
        draw.rounded_rectangle([bx0, by0, bx1, by1], radius=16, fill=PALETTE["white"], outline=PALETTE["gray_bd"], width=2)
        im = Image.open(path)
        orig_w, orig_h = im.size
        has_alpha = im.mode in ("RGBA", "LA") or ("transparency" in im.info)
        # Checkerboard preview zone to inspect alpha cleanliness
        iz0, iy0, iz1, iy1 = bx0 + 12, by0 + 12, bx1 - 12, by1 - 68
        step = 16
        for cy_i in range(iy0, iy1, step):
            for cx_i in range(iz0, iz1, step):
                if ((cx_i - iz0) // step + (cy_i - iy0) // step) % 2 == 1:
                    draw.rectangle([cx_i, cy_i, min(iz1, cx_i + step), min(iy1, cy_i + step)], fill=(235, 237, 242, 255))
        draw_framed_photo(sheet, im, [iz0, iy0, iz1, iy1], radius=10,
                          bg_fill="transparent" if has_alpha else None, border_width=1, inner_pad=6)
        short_lbl = label if len(label) <= 22 else (label[:20] + "…")
        assert_safe_glyphs(short_lbl, label="catalog_label")
        draw.text((bx0 + 14, by1 - 56), short_lbl, font=f_lbl, fill=PALETTE["ink_dark"])
        meta_str = f"{orig_w}x{orig_h} {'RGBA' if has_alpha else im.mode}"
        draw.text((bx0 + 14, by1 - 30), meta_str, font=f_meta, fill=PALETTE["ink_muted"])
        summary.append({"label": label, "size": [orig_w, orig_h], "has_alpha": has_alpha})

    os.makedirs(os.path.dirname(os.path.abspath(out_png_path)), exist_ok=True)
    sheet.convert("RGB").save(out_png_path)
    return {"catalog_path": os.path.abspath(out_png_path), "count": len(summary), "assets": summary}


# ---------------------------------------------------------------------------
# Audio Engine: TTS Drift/Hallucination Guard, Silence Splice & DP Beat Aligner
# ---------------------------------------------------------------------------

def _count_spoken_units(text: str) -> int:
    """Counts effective spoken units (1 per CJK char / digit, ~1.5 per English word), stripping `<short pause>` tags."""
    cleaned = re.sub(r"<[^>]+>", " ", text)
    cjk_chars = re.findall(r"[\u4e00-\u9fff\u3400-\u4dbf]", cleaned)
    en_words = re.findall(r"[A-Za-z]+", cleaned)
    digits = re.findall(r"\d", cleaned)
    return max(1, int(round(len(cjk_chars) + len(digits) + 1.6 * len(en_words))))


def analyze_wav_pauses(wav_path: str, rms_thresh: float = 0.015, min_pause_sec: float = 0.18) -> tuple:
    """Returns (duration_sec, list of (pause_start, pause_end, pause_mid)) in seconds."""
    with wave.open(wav_path, "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        nf = wf.getnframes()
        raw = np.frombuffer(wf.readframes(nf), dtype=np.int16).astype(np.float32) / 32768.0
        if nch > 1:
            raw = raw.reshape(-1, nch).mean(axis=1)
    dur = len(raw) / sr
    win = max(1, int(sr * 0.04))
    n_win = len(raw) // win
    if n_win == 0:
        return round(dur, 2), []
    rms = np.sqrt(np.mean(raw[:n_win * win].reshape(n_win, win) ** 2, axis=1))
    silent = rms < rms_thresh
    pauses = []
    i = 0
    while i < n_win:
        if silent[i]:
            j = i
            while j < n_win and silent[j]:
                j += 1
            t0, t1 = i * 0.04, j * 0.04
            if (t1 - t0) >= min_pause_sec and t0 > 0.25 and t1 < dur - 0.15:
                pauses.append((round(t0, 3), round(t1, 3), round((t0 + t1) / 2.0, 3)))
            i = j
        else:
            i += 1
    return round(dur, 3), pauses


def validate_tts_wav(wav_path: str, script_text: str, target_cps: float = 4.15,
                     max_drift: float = 0.14, rms_thresh: float = 0.015) -> dict:
    """Deterministic TTS master health check: catches >±14% hallucinated continuation / skipped paragraphs,
    audio clipping, and premature tail truncation before video rendering begins."""
    with wave.open(wav_path, "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        nf = wf.getnframes()
        pcm = np.frombuffer(wf.readframes(nf), dtype=np.int16)
        if nch > 1:
            pcm = pcm.reshape(-1, nch)[:, 0]

    dur = len(pcm) / float(sr)
    abs_pcm = np.abs(pcm.astype(np.int32))
    peak = int(abs_pcm.max()) if len(abs_pcm) else 0
    clipped = int(np.sum(abs_pcm >= 32760))
    norm = pcm.astype(np.float32) / 32768.0

    # Measure trailing silence to catch cut-off ending syllables
    win = max(1, int(sr * 0.02))
    n_win = len(norm) // win
    rms = np.sqrt(np.mean(norm[:n_win * win].reshape(n_win, win) ** 2, axis=1)) if n_win else np.zeros(1)
    active_idx = np.where(rms >= rms_thresh)[0]
    speech_end = ((active_idx[-1] + 1) * 0.02) if len(active_idx) else dur
    speech_start = (active_idx[0] * 0.02) if len(active_idx) else 0.0
    speech_dur = max(0.01, speech_end - speech_start)
    tail_silence = max(0.0, dur - speech_end)

    units = _count_spoken_units(script_text)
    n_explicit_pauses = len(re.findall(r"<short pause>", script_text, flags=re.IGNORECASE))
    expected_sec = (units / target_cps) + n_explicit_pauses * 0.55
    drift_ratio = (speech_dur - expected_sec) / max(1.0, expected_sec)
    cpm = round(units / (speech_dur / 60.0), 1)

    warnings = []
    if drift_ratio > max_drift:
        warnings.append(
            f"DURATION_HIGH (+{drift_ratio*100:.1f}% vs expected {expected_sec:.1f}s): inspect WAV for TTS off-script hallucination."
        )
    elif drift_ratio < -max_drift:
        warnings.append(
            f"DURATION_LOW ({drift_ratio*100:.1f}% vs expected {expected_sec:.1f}s): inspect WAV for skipped sentences or rushed reading."
        )
    if clipped > 25:
        warnings.append(f"CLIPPING ({clipped} samples >= 32760).")
    if tail_silence < 0.06:
        warnings.append(
            f"TIGHT_TAIL (tail_silence={tail_silence:.3f}s): verify final syllable is intact and pad >=1.0s silence."
        )

    return {
        "ok": len(warnings) == 0,
        "sample_rate": sr,
        "duration_sec": round(float(dur), 3),
        "speech_dur_sec": round(float(speech_dur), 3),
        "expected_sec": round(float(expected_sec), 2),
        "drift_ratio": round(float(drift_ratio), 4),
        "spoken_units": int(units),
        "effective_cpm": round(float(cpm), 1),
        "tail_silence_sec": round(float(tail_silence), 3),
        "peak_int16": peak,
        "clipped_samples": clipped,
        "warnings": warnings,
    }


def splice_wav_on_silence(wav_a_path: str, t_a_end: float, wav_b_path: str, t_b_start: float,
                          out_wav_path: str, crossfade_ms: int = 20, tail_pad: float = 1.2,
                          match_rms: bool = True) -> dict:
    """Surgical PCM sample-level splice across a natural inter-sentence silence window (`wav_a[:t_a_end] + wav_b[t_b_start:]`)
    with RMS loudness matching, linear crossfade, and digital zero tail padding."""
    def _read_mono(p):
        with wave.open(p, "rb") as wf:
            sr = wf.getframerate()
            nch = wf.getnchannels()
            arr = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32)
            if nch > 1:
                arr = arr.reshape(-1, nch).mean(axis=1)
        return sr, arr

    sr_a, pcm_a = _read_mono(wav_a_path)
    sr_b, pcm_b = _read_mono(wav_b_path)
    if sr_a != sr_b:
        raise ValueError(f"Sample rate mismatch in splice_wav_on_silence: {sr_a} != {sr_b}")

    idx_a = min(len(pcm_a), max(0, int(round(t_a_end * sr_a))))
    idx_b = min(len(pcm_b), max(0, int(round(t_b_start * sr_b))))
    seg_a = pcm_a[:idx_a].copy()
    seg_b = pcm_b[idx_b:].copy()

    gain_applied = 1.0
    if match_rms and len(seg_a) > sr_a // 4 and len(seg_b) > sr_b // 4:
        act_a = seg_a[np.abs(seg_a) > 500]
        act_b = seg_b[np.abs(seg_b) > 500]
        if len(act_a) > 100 and len(act_b) > 100:
            rms_a = float(np.sqrt(np.mean(act_a ** 2)))
            rms_b = float(np.sqrt(np.mean(act_b ** 2)))
            gain_applied = float(np.clip(rms_b / max(1.0, rms_a), 0.75, 1.35))
            seg_a = np.clip(seg_a * gain_applied, -32767.0, 32767.0)

    xf_n = min(int(round((crossfade_ms / 1000.0) * sr_a)), len(seg_a) // 2, len(seg_b) // 2)
    if xf_n > 1:
        fade_out = np.linspace(1.0, 0.0, xf_n, dtype=np.float32)
        fade_in = np.linspace(0.0, 1.0, xf_n, dtype=np.float32)
        blended = seg_a[-xf_n:] * fade_out + seg_b[:xf_n] * fade_in
        merged = np.concatenate([seg_a[:-xf_n], blended, seg_b[xf_n:]])
    else:
        merged = np.concatenate([seg_a, seg_b])

    if tail_pad > 0:
        merged = np.concatenate([merged, np.zeros(int(round(tail_pad * sr_a)), dtype=np.float32)])

    out_int16 = np.clip(np.round(merged), -32768, 32767).astype(np.int16)
    os.makedirs(os.path.dirname(os.path.abspath(out_wav_path)), exist_ok=True)
    with wave.open(out_wav_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr_a)
        wf.writeframes(out_int16.tobytes())

    return {
        "out_wav_path": os.path.abspath(out_wav_path),
        "duration_sec": round(len(out_int16) / float(sr_a), 3),
        "splice_point_sec": round(idx_a / float(sr_a), 3),
        "gain_a": round(gain_applied, 4),
        "tail_pad_sec": tail_pad,
    }


def align_beats_with_pauses(wav_path: str, beats: list, tail_pad: float = 1.2,
                            out_padded_wav: str = None, meta_json_path: str = None,
                            min_pause_sec: float = 0.16) -> tuple:
    """Dynamic Programming (Viterbi) global pause-to-beat aligner for 20-30+ beats across 90+ breathing pauses.
    Each item in `beats` is a dict: `{"ch_idx": int, "ch_title": str, "vstep": int, "spoken": str, "sub": str, ...}`.
    Appends `tail_pad` trailing silence and optionally exports `timeline_meta.json` with exact `MM:SS` chapter marks."""
    if not beats:
        raise ValueError("beats list cannot be empty.")

    raw_dur, pauses = analyze_wav_pauses(wav_path, min_pause_sec=min_pause_sec)
    n_beats = len(beats)
    n_splits = n_beats - 1

    weights = np.array([max(1, _count_spoken_units(b.get("spoken") or b.get("sub", "x"))) for b in beats], dtype=np.float64)
    cum_ratios = np.cumsum(weights) / weights.sum()
    expected_splits = [raw_dur * r for r in cum_ratios[:-1]]

    if n_splits == 0:
        split_times = []
    elif len(pauses) >= n_splits:
        # Global DP choosing `n_splits` strictly increasing pauses minimizing time-prior error minus pause-width bonus
        m_p = len(pauses)
        p_mids = np.array([p[2] for p in pauses], dtype=np.float64)
        p_durs = np.array([p[1] - p[0] for p in pauses], dtype=np.float64)
        # Distinguish chapter-transition boundaries (stronger preference for `<short pause>` long silences)
        ch_change = [beats[k]["ch_idx"] != beats[k + 1]["ch_idx"] for k in range(n_splits)]
        avg_beat_dur = max(1.5, raw_dur / n_beats)

        dp = np.full((n_splits, m_p), 1e12, dtype=np.float64)
        back = np.full((n_splits, m_p), -1, dtype=np.int32)

        for k in range(n_splits):
            tgt = expected_splits[k]
            bonus_w = 2.6 if ch_change[k] else 1.4
            unary = ((p_mids - tgt) / avg_beat_dur) ** 2 - bonus_w * np.minimum(p_durs, 1.25)
            if k == 0:
                dp[0, :] = unary
            else:
                exp_seg = expected_splits[k] - expected_splits[k - 1]
                for j in range(k, m_p - (n_splits - 1 - k)):
                    prev_idxs = np.arange(k - 1, j)
                    seg_durs = p_mids[j] - p_mids[prev_idxs]
                    # Penalize compressed/stretched single beat durations relative to expected beat duration
                    trans_cost = 0.85 * ((seg_durs - exp_seg) / max(1.0, exp_seg)) ** 2
                    cand = dp[k - 1, prev_idxs] + trans_cost + unary[j]
                    best_local = int(np.argmin(cand))
                    dp[k, j] = cand[best_local]
                    back[k, j] = prev_idxs[best_local]

        last_row = dp[n_splits - 1, :]
        cur_j = int(np.argmin(last_row))
        chosen = [0] * n_splits
        for k in range(n_splits - 1, -1, -1):
            chosen[k] = cur_j
            cur_j = int(back[k, cur_j])
        split_times = [round(float(p_mids[idx]), 3) for idx in chosen]
    else:
        # Sparse pauses fallback: snap greedily where within 1.8s, otherwise use prior
        split_times = []
        prev_t = 0.0
        for k, tgt in enumerate(expected_splits):
            valid = [p for p in pauses if p[2] > prev_t + 0.4]
            if valid:
                best = min(valid, key=lambda p: abs(p[2] - tgt) - 0.5 * (p[1] - p[0]))
                t_pick = best[2] if abs(best[2] - tgt) < 2.2 else max(prev_t + 0.4, tgt)
            else:
                t_pick = max(prev_t + 0.4, tgt)
            split_times.append(round(float(t_pick), 3))
            prev_t = split_times[-1]

    total_dur = round(raw_dur + tail_pad, 3)
    bounds = [0.0] + split_times + [total_dur]

    # Write padded WAV copy
    padded_path = out_padded_wav if out_padded_wav else wav_path.replace(".wav", "_padded.wav")
    if os.path.abspath(padded_path) == os.path.abspath(wav_path):
        padded_path = wav_path[:-4] + "_padded.wav"
    with wave.open(wav_path, "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        samples = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
        if nch > 1:
            samples = samples.reshape(-1, nch)[:, 0]
    padded = np.concatenate([samples, np.zeros(int(round(tail_pad * sr)), dtype=np.int16)])
    os.makedirs(os.path.dirname(os.path.abspath(padded_path)), exist_ok=True)
    with wave.open(padded_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(padded.tobytes())

    aligned_segments = []
    chapters_map = {}
    for i, b in enumerate(beats):
        seg = dict(b)
        seg["g0"] = bounds[i]
        seg["g1"] = bounds[i + 1]
        aligned_segments.append(seg)
        cidx = seg["ch_idx"]
        if cidx not in chapters_map:
            chapters_map[cidx] = {
                "ch_idx": cidx,
                "title": seg.get("ch_title", f"Chapter {cidx + 1}"),
                "start": seg["g0"],
                "end": seg["g1"],
                "mmss": format_mmss(seg["g0"]),
                "accent": list(seg.get("accent", PALETTE["blue"][1])),
            }
        else:
            chapters_map[cidx]["end"] = seg["g1"]

    chapters_list = [chapters_map[k] for k in sorted(chapters_map.keys())]
    if meta_json_path:
        export_timeline_meta(meta_json_path, total_dur, chapters_list, aligned_segments, padded_path)

    return os.path.abspath(padded_path), total_dur, chapters_list, aligned_segments


def export_timeline_meta(meta_json_path: str, total_dur: float, chapters: list, segments: list, wav_path: str = None) -> str:
    """Writes structured `timeline_meta.json` for idempotent resume and exact `MM:SS` Bilibili chapter copy."""
    os.makedirs(os.path.dirname(os.path.abspath(meta_json_path)), exist_ok=True)
    clean_ch = []
    for i, ch in enumerate(chapters):
        st = float(ch.get("start", 0.0))
        clean_ch.append({
            "ch_idx": ch.get("ch_idx", i),
            "title": ch.get("title", f"Chapter {i + 1}"),
            "start_sec": round(st, 3),
            "end_sec": round(float(ch.get("end", total_dur)), 3),
            "mmss": format_mmss(st),
        })
    clean_segs = [
        {
            "idx": idx,
            "ch_idx": s["ch_idx"],
            "vstep": s["vstep"],
            "g0": round(float(s["g0"]), 3),
            "g1": round(float(s["g1"]), 3),
            "sub": s.get("sub", ""),
        }
        for idx, s in enumerate(segments)
    ]
    payload = {
        "total_duration_sec": round(float(total_dur), 3),
        "total_mmss": format_mmss(total_dur),
        "wav_path": os.path.abspath(wav_path) if wav_path else None,
        "bilibili_timestamps": [f"{c['mmss']} {c['title']}" for c in clean_ch],
        "chapters": clean_ch,
        "segments": clean_segs,
    }
    with open(meta_json_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    return os.path.abspath(meta_json_path)


def split_unified_wav_chapters(wav_path: str, n_chapters: int, approx_ratios: list = None, tail_pad: float = 1.2) -> tuple:
    """Backward-compatible chapter splitter on unified single-pass WAV."""
    dur, pauses = analyze_wav_pauses(wav_path, min_pause_sec=0.20)
    if n_chapters <= 1:
        bounds = [0.0, dur + tail_pad]
    elif approx_ratios and len(approx_ratios) == n_chapters:
        cum = np.cumsum(approx_ratios) / np.sum(approx_ratios)
        targets = [dur * r for r in cum[:-1]]
        mids = [0.0]
        for tgt in targets:
            valid = [p for p in pauses if p[2] > mids[-1] + 0.35]
            best = min(valid, key=lambda p: abs(p[2] - tgt) - 0.45 * (p[1] - p[0])) if valid else (tgt, tgt, max(mids[-1] + 0.35, tgt))
            mids.append(best[2])
        mids.append(dur + tail_pad)
        bounds = mids
    else:
        ranked = sorted(pauses, key=lambda p: (p[1] - p[0]), reverse=True)[: n_chapters - 1]
        mids = sorted(p[2] for p in ranked)
        bounds = [0.0] + mids + [dur + tail_pad]

    padded_path = wav_path.replace(".wav", "_padded.wav")
    with wave.open(wav_path, "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        samples = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
        if nch > 1:
            samples = samples.reshape(-1, nch)[:, 0]
    padded = np.concatenate([samples, np.zeros(int(round(tail_pad * sr)), dtype=np.int16)])
    with wave.open(padded_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(padded.tobytes())
    return padded_path, round(bounds[-1], 3), [(round(bounds[i], 3), round(bounds[i + 1], 3)) for i in range(len(bounds) - 1)]


def concat_chapter_wavs(chapters: list, out_wav_path: str, expected_sr: int = 24000) -> float:
    """Fallback combiner when scripts exceed single-call duration (>5 min); preserves identical voice/style."""
    chunks = []
    t_cursor = 0.0
    for ch in chapters:
        with wave.open(ch["wav_path"], "rb") as wf:
            sr = wf.getframerate()
            assert sr == expected_sr, f"Unexpected sample rate {sr} != {expected_sr}"
            samples = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
        dur = len(samples) / sr
        pad = float(ch.get("pad", 0.45))
        ch["start"] = t_cursor
        ch["speech_dur"] = dur
        ch["end"] = t_cursor + dur + pad
        t_cursor = ch["end"]
        chunks.append(samples)
        chunks.append(np.zeros(int(round(pad * sr)), dtype=np.int16))

    os.makedirs(os.path.dirname(os.path.abspath(out_wav_path)), exist_ok=True)
    with wave.open(out_wav_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(expected_sr)
        wf.writeframes(np.concatenate(chunks).tobytes())
    return t_cursor


# ---------------------------------------------------------------------------
# Two-Tier Stage + Localized Subtitle Cache & 24fps Local ROI / Cairo Engine
# ---------------------------------------------------------------------------

def bake_subtitle_bar(base_rgb_arr: np.ndarray, sub_txt: str, sub_font=None, sub_y: int = None) -> np.ndarray:
    """Localized bottom-strip subtitle compositor: composites ONLY the bottom strip ROI (`~130px` high)
    instead of converting the entire 1920x1080 frame to RGBA, cutting subtitle bake latency by ~8x."""
    out = base_rgb_arr.copy()
    if not sub_txt:
        return out
    assert_safe_glyphs(sub_txt, label="subtitle")
    h, w, _ = out.shape
    if sub_font is None:
        sub_font = get_sc_font(32 if h >= 1080 else 22, bold=True)
    if sub_y is None:
        sub_y = int(round(h * 0.89))

    strip_y0 = max(0, sub_y - 8)
    strip_h = h - strip_y0
    strip_rgba = Image.fromarray(out[strip_y0:h, :]).convert("RGBA")
    overlay = Image.new("RGBA", (w, strip_h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)

    bb = od.textbbox((0, 0), sub_txt, font=sub_font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    pad_x = 38 if h >= 1080 else 26
    pad_y = 16 if h >= 1080 else 11
    pw, ph = min(w - 100, tw + pad_x * 2), th + pad_y * 2
    sx0 = (w - pw) // 2
    rel_y = sub_y - strip_y0

    od.rounded_rectangle([sx0, rel_y + 4, sx0 + pw, rel_y + ph + 4], radius=ph // 2, fill=(15, 20, 30, 48))
    od.rounded_rectangle([sx0, rel_y, sx0 + pw, rel_y + ph], radius=ph // 2, fill=(24, 30, 42, 236))
    od.text(((w - tw) // 2 - bb[0], rel_y + pad_y - bb[1]), sub_txt, font=sub_font, fill=(255, 255, 255, 255))

    out[strip_y0:h, :] = np.array(Image.alpha_composite(strip_rgba, overlay).convert("RGB"))
    return np.ascontiguousarray(out)


def bake_segments_two_tier(segments: list, render_stage_fn, sub_font=None, sub_y: int = None) -> dict:
    """Two-tier deduplicating baker:
    - Tier 1 (`stage_cache`): calls `render_stage_fn(ch_idx, vstep)` ONLY once per unique `(ch_idx, vstep)`.
    - Tier 2 (`sub_cache`): applies localized bottom-strip `bake_subtitle_bar` per unique `(ch_idx, vstep, sub)`.
    Populates `seg["stage_rgb"]` and `seg["baked"]` in-place and returns cache efficiency metrics."""
    t0 = time.perf_counter()
    if sub_font is None:
        sub_font = get_sc_font(32, bold=True)
    stage_cache = {}
    baked_cache = {}

    for seg in segments:
        s_key = (seg["ch_idx"], seg["vstep"])
        if s_key not in stage_cache:
            stage_out = render_stage_fn(seg["ch_idx"], seg["vstep"])
            if isinstance(stage_out, Image.Image):
                stage_arr = np.ascontiguousarray(np.array(stage_out.convert("RGB"), dtype=np.uint8))
            else:
                stage_arr = np.ascontiguousarray(stage_out[:, :, :3].astype(np.uint8))
            stage_cache[s_key] = stage_arr
        seg["stage_rgb"] = stage_cache[s_key]

        b_key = (seg["ch_idx"], seg["vstep"], seg.get("sub", ""))
        if b_key not in baked_cache:
            baked_cache[b_key] = bake_subtitle_bar(stage_cache[s_key], seg.get("sub", ""), sub_font=sub_font, sub_y=sub_y)
        seg["baked"] = baked_cache[b_key]

    return {
        "total_segments": len(segments),
        "unique_stages": len(stage_cache),
        "unique_composited": len(baked_cache),
        "stage_reuse_saved": len(segments) - len(stage_cache),
        "bake_sec": round(time.perf_counter() - t0, 3),
    }


def roi_apply_diagonal_sheen(frame_buf: np.ndarray, box: list, progress: float, max_alpha: float = 42.0):
    """In-place 24fps diagonal specular sheen sweep inside `box` ROI (pure vectorized NumPy, <0.4ms)."""
    p = float(np.clip(progress, 0.0, 1.0))
    if p <= 0.02 or p >= 0.98:
        return
    h, w, _ = frame_buf.shape
    x0, y0 = max(0, int(box[0]) + 4), max(0, int(box[1]) + 4)
    x1, y1 = min(w, int(box[2]) - 4), min(h, int(box[3]) - 4)
    bw, bh = x1 - x0, y1 - y0
    if bw <= 4 or bh <= 4:
        return

    center = -0.35 * bw + 1.70 * bw * p
    band_half = max(36.0, bw * 0.14)
    xs = np.arange(bw, dtype=np.float32)[None, :]
    ys = np.arange(bh, dtype=np.float32)[:, None]
    dist = np.abs((xs + 0.32 * ys) - center)
    envelope = math.sin(math.pi * p)
    weight = np.clip(1.0 - dist / band_half, 0.0, 1.0) ** 2 * (max_alpha / 255.0) * envelope
    roi = frame_buf[y0:y1, x0:x1]
    blended = roi.astype(np.float32) * (1.0 - weight[:, :, None]) + 255.0 * weight[:, :, None]
    frame_buf[y0:y1, x0:x1] = blended.astype(np.uint8)


def roi_animate_h_bar(frame_buf: np.ndarray, bar_box: list, target_ratio: float, progress: float,
                      fill_rgb: tuple, track_rgb: tuple = (226, 230, 236)):
    """In-place 24fps `ease_out_cubic` horizontal metric bar growth inside `bar_box` ROI (<0.1ms)."""
    h, w, _ = frame_buf.shape
    x0, y0 = max(0, int(bar_box[0])), max(0, int(bar_box[1]))
    x1, y1 = min(w, int(bar_box[2])), min(h, int(bar_box[3]))
    bw, bh = x1 - x0, y1 - y0
    if bw <= 2 or bh <= 2:
        return
    eased = ease_out_cubic(progress)
    cur_ratio = float(np.clip(target_ratio, 0.0, 1.0)) * eased
    rad = bh / 2.0
    xs = np.arange(bw, dtype=np.float32)[None, :] + 0.5
    ys = np.arange(bh, dtype=np.float32)[:, None] + 0.5

    # Signed-distance rounded stadium mask for crisp anti-aliased edges
    cx_clamped = np.clip(xs, rad, bw - rad)
    dist_track = np.hypot(xs - cx_clamped, ys - rad)
    in_track = dist_track <= rad

    roi = frame_buf[y0:y1, x0:x1]
    roi[in_track] = track_rgb
    fill_w = bw * cur_ratio
    if fill_w >= 2.0:
        eff_w = max(bh, fill_w)
        fx_clamped = np.clip(xs, rad, eff_w - rad)
        in_fill = (xs <= eff_w) & (np.hypot(xs - fx_clamped, ys - rad) <= rad)
        roi[in_fill] = fill_rgb


def roi_animate_flow_particles(frame_buf: np.ndarray, start_xy: tuple, end_xy: tuple,
                               phase: float, color_rgb: tuple, count: int = 4, radius: int = 5):
    """In-place 24fps glowing data particles flowing along a routing pipe / agent bus (<0.2ms)."""
    h, w, _ = frame_buf.shape
    x0, y0 = float(start_xy[0]), float(start_xy[1])
    x1, y1 = float(end_xy[0]), float(end_xy[1])
    r_glow = radius + 4
    col = np.array(color_rgb, dtype=np.float32)

    for k in range(count):
        u = (phase + k / float(count)) % 1.0
        px = x0 + (x1 - x0) * u
        py = y0 + (y1 - y0) * u
        ix0, iy0 = max(0, int(px - r_glow)), max(0, int(py - r_glow))
        ix1, iy1 = min(w, int(px + r_glow + 2)), min(h, int(py + r_glow + 2))
        if ix1 <= ix0 or iy1 <= iy0:
            continue
        xs = np.arange(ix0, ix1, dtype=np.float32)[None, :] - px
        ys = np.arange(iy0, iy1, dtype=np.float32)[:, None] - py
        d = np.hypot(xs, ys)
        alpha = np.clip(1.0 - d / float(r_glow), 0.0, 1.0) ** 1.6
        core = np.clip(1.0 - d / max(1.5, radius * 0.55), 0.0, 1.0)
        roi = frame_buf[iy0:iy1, ix0:ix1].astype(np.float32)
        blended = roi * (1.0 - alpha[:, :, None]) + col[None, None, :] * alpha[:, :, None]
        blended = blended * (1.0 - 0.55 * core[:, :, None]) + 255.0 * (0.55 * core[:, :, None])
        frame_buf[iy0:iy1, ix0:ix1] = np.clip(blended, 0, 255).astype(np.uint8)


class CairoViewport:
    """Reusable pre-allocated PyCairo dirty-rectangle surface for 400+ fps vector animations (zero per-frame alloc)."""

    def __init__(self, box: list):
        if cairo is None:
            raise RuntimeError("PyCairo ('cairo') is not installed in this Python environment.")
        self.x0, self.y0, self.x1, self.y1 = [int(v) for v in box]
        self.w = self.x1 - self.x0
        self.h = self.y1 - self.y0
        self.surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, self.w, self.h)
        self.ctx = cairo.Context(self.surface)
        self._bg_snapshot = None

    def capture_base(self, base_rgb: np.ndarray):
        """Captures clean static background slice from pre-baked stage array once."""
        self._bg_snapshot = base_rgb[self.y0:self.y1, self.x0:self.x1].copy()

    def clear_to_color(self, rgb: tuple):
        self.ctx.save()
        self.ctx.set_operator(cairo.OPERATOR_SOURCE)
        self.ctx.set_source_rgba(rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0, 1.0)
        self.ctx.paint()
        self.ctx.restore()

    def clear_transparent(self):
        self.ctx.save()
        self.ctx.set_operator(cairo.OPERATOR_CLEAR)
        self.ctx.paint()
        self.ctx.restore()

    def blit_to(self, frame_buf: np.ndarray, alpha_over_snapshot: bool = True):
        """Composites pre-multiplied BGRA Cairo buffer directly onto `frame_buf[y0:y1, x0:x1]`."""
        self.surface.flush()
        buf = np.ndarray(shape=(self.h, self.w, 4), dtype=np.uint8, buffer=self.surface.get_data())
        b, g, r, a = buf[:, :, 0], buf[:, :, 1], buf[:, :, 2], buf[:, :, 3]
        if not alpha_over_snapshot:
            dst = frame_buf[self.y0:self.y1, self.x0:self.x1]
            dst[:, :, 0] = r
            dst[:, :, 1] = g
            dst[:, :, 2] = b
        else:
            base = self._bg_snapshot if self._bg_snapshot is not None else frame_buf[self.y0:self.y1, self.x0:self.x1]
            inv_a = (255 - a.astype(np.uint16))
            dst = frame_buf[self.y0:self.y1, self.x0:self.x1]
            # Cairo ARGB32 stores pre-multiplied RGB
            dst[:, :, 0] = np.clip(r.astype(np.uint16) + (base[:, :, 0].astype(np.uint16) * inv_a) // 255, 0, 255).astype(np.uint8)
            dst[:, :, 1] = np.clip(g.astype(np.uint16) + (base[:, :, 1].astype(np.uint16) * inv_a) // 255, 0, 255).astype(np.uint8)
            dst[:, :, 2] = np.clip(b.astype(np.uint16) + (base[:, :, 2].astype(np.uint16) * inv_a) // 255, 0, 255).astype(np.uint8)


def save_video_contact_sheet(segments: list, chapters: list, total_dur: float,
                             out_png_path: str, sample_count: int = 9, roi_animator=None) -> str:
    """Renders a 3-column chapter/segment audit contact sheet (supports previewing mid-segment `roi_animator` states)."""
    eff_count = min(sample_count, len(segments))
    idxs = np.linspace(0, len(segments) - 1, eff_count, dtype=int)
    h, w, _ = segments[0]["baked"].shape
    bar_h = 10 if h >= 1080 else 7
    kw, kh = 640, 360
    cols = 3
    rows = (eff_count + cols - 1) // cols
    sheet = Image.new("RGB", (kw * cols, kh * rows), (255, 255, 255))
    f_badge = get_sc_font(13, mono=True)

    for i, sidx in enumerate(idxs):
        seg = segments[sidx]
        arr = seg["baked"].copy()
        t_mid = 0.5 * (seg["g0"] + seg["g1"])
        dt_mid = t_mid - seg["g0"]
        cb = seg.get("roi_animator") or roi_animator
        if cb is not None:
            cb(arr[:h - bar_h], seg, t_mid, dt_mid)
        prog_x = min(w, max(1, int(w * (t_mid / max(0.1, total_dur)))))
        arr[h - bar_h:h, :] = (226, 224, 218)
        arr[h - bar_h:h, :prog_x] = chapters[seg["ch_idx"]]["accent"]
        thumb = Image.fromarray(arr).resize((kw, kh), Image.Resampling.LANCZOS)
        tdraw = ImageDraw.Draw(thumb)
        lbl = f"#{sidx:02d} C{seg['ch_idx']+1}.S{seg['vstep']} @{format_mmss(seg['g0'])}"
        tdraw.rounded_rectangle([8, kh - 30, 162, kh - 8], radius=6, fill=(20, 26, 36))
        tdraw.text((14, kh - 27), lbl, font=f_badge, fill=(255, 255, 255))
        sheet.paste(thumb, ((i % cols) * kw, (i // cols) * kh))

    os.makedirs(os.path.dirname(os.path.abspath(out_png_path)), exist_ok=True)
    sheet.save(out_png_path)
    return os.path.abspath(out_png_path)


def encode_segments_to_mp4(segments: list, chapters: list, full_wav_path: str, out_mp4_path: str,
                           total_dur: float, fps: int = 24, trans_dur: float = 0.34, crf: int = None,
                           roi_animator=None, animated: bool = None, meta_json_path: str = None,
                           return_stats: bool = False):
    """High-performance 1080p 24fps FFmpeg rawvideo pipe encoder:
    - Steady frames stream C-contiguous `memoryview` slices with zero 6MB frame copies.
    - Animated frames copy top slice into a single pre-allocated `work_top` buffer and mutate only local ROIs via
      `roi_animator(work_top, seg, t, dt) -> bool`.
    - Adaptive encoding profile: static mode uses `-tune stillimage -crf 18`; animated mode switches to
      `-crf 20 -maxrate 2M -bufsize 4M` (preventing >20MB file bloat and cross-device transfer timeouts)."""
    t0 = time.perf_counter()
    h, w, _ = segments[0]["baked"].shape
    bar_h = 10 if h >= 1080 else 7
    top_h = h - bar_h
    total_frames = max(1, int(round(total_dur * fps)))
    os.makedirs(os.path.dirname(os.path.abspath(out_mp4_path)), exist_ok=True)

    has_anim_cb = (roi_animator is not None) or any(seg.get("roi_animator") is not None for seg in segments)
    is_animated = bool(animated) if animated is not None else has_anim_cb
    eff_crf = crf if crf is not None else (20 if is_animated else 18)

    cmd = [
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "rawvideo", "-vcodec", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{w}x{h}", "-r", str(fps), "-i", "-",
        "-i", full_wav_path,
        "-c:v", "libx264", "-preset", "veryfast",
    ]
    if not is_animated:
        cmd += ["-tune", "stillimage", "-crf", str(eff_crf)]
    else:
        cmd += ["-crf", str(eff_crf), "-maxrate", "2M", "-bufsize", "4M"]
    cmd += [
        "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest",
        out_mp4_path,
    ]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    seg_ptr = 0
    tick_xs = [int(round(w * (ch["start"] / max(0.1, total_dur)))) for ch in chapters[1:]]
    bar_buf = np.empty((bar_h, w, 3), dtype=np.uint8)
    work_top = np.empty((top_h, w, 3), dtype=np.uint8)
    prev_work_top = np.empty((top_h, w, 3), dtype=np.uint8)

    for seg in segments:
        if not seg["baked"].flags["C_CONTIGUOUS"]:
            seg["baked"] = np.ascontiguousarray(seg["baked"])
        seg["_top_mv"] = memoryview(seg["baked"][:top_h])

    zero_copy_frames = 0
    roi_anim_frames = 0
    trans_frames = 0

    try:
        for f in range(total_frames):
            t = f / float(fps)
            while seg_ptr < len(segments) - 1 and t >= segments[seg_ptr]["g1"]:
                seg_ptr += 1
            seg = segments[seg_ptr]
            dt = t - seg["g0"]

            prog_x = min(w, max(1, int(round(w * (t / max(0.1, total_dur))))))
            bar_buf[:] = (224, 222, 216)
            bar_buf[:, :prog_x] = chapters[seg["ch_idx"]]["accent"]
            for tx in tick_xs:
                bar_buf[:, max(0, tx - 2):min(w, tx + 2)] = (255, 255, 255)

            is_trans = (
                seg_ptr > 0
                and trans_dur > 0
                and dt < trans_dur
                and (segments[seg_ptr - 1]["ch_idx"], segments[seg_ptr - 1]["vstep"]) != (seg["ch_idx"], seg["vstep"])
            )
            cb = seg.get("roi_animator") or roi_animator

            if is_trans:
                trans_frames += 1
                p_seg = segments[seg_ptr - 1]
                p_cb = p_seg.get("roi_animator") or roi_animator
                if p_cb is not None:
                    np.copyto(prev_work_top, p_seg["baked"][:top_h])
                    p_cb(prev_work_top, p_seg, t, t - p_seg["g0"])
                    prev_src = prev_work_top
                else:
                    prev_src = p_seg["baked"][:top_h]

                if cb is not None:
                    np.copyto(work_top, seg["baked"][:top_h])
                    cb(work_top, seg, t, dt)
                    curr_src = work_top
                else:
                    curr_src = seg["baked"][:top_h]

                eased = ease_out_cubic(dt / trans_dur)
                blended = (prev_src.astype(np.float32) * (1.0 - eased) + curr_src.astype(np.float32) * eased).astype(np.uint8)
                proc.stdin.write(memoryview(blended))
            elif cb is not None:
                np.copyto(work_top, seg["baked"][:top_h])
                mutated = cb(work_top, seg, t, dt)
                if mutated is False:
                    zero_copy_frames += 1
                    proc.stdin.write(seg["_top_mv"])
                else:
                    roi_anim_frames += 1
                    proc.stdin.write(memoryview(work_top))
            else:
                zero_copy_frames += 1
                proc.stdin.write(seg["_top_mv"])

            proc.stdin.write(memoryview(bar_buf))
    finally:
        if proc.stdin:
            proc.stdin.close()

    err = proc.stderr.read()
    if proc.wait() != 0:
        raise RuntimeError(err.decode("utf-8", errors="replace"))

    abs_mp4 = os.path.abspath(out_mp4_path)
    if meta_json_path:
        export_timeline_meta(meta_json_path, total_dur, chapters, segments, full_wav_path)

    stats = {
        "status": "ok",
        "mp4_path": abs_mp4,
        "size_mb": round(os.path.getsize(abs_mp4) / (1024.0 * 1024.0), 2),
        "duration_sec": round(float(total_dur), 2),
        "fps": fps,
        "frames": total_frames,
        "animated_profile": is_animated,
        "zero_copy_frames": zero_copy_frames,
        "roi_anim_frames": roi_anim_frames,
        "transition_frames": trans_frames,
        "encode_sec": round(time.perf_counter() - t0, 2),
        "chapters_mmss": [f"{format_mmss(ch.get('start', 0.0))} {ch.get('title', '')}".strip() for ch in chapters],
    }
    return stats if return_stats else abs_mp4
