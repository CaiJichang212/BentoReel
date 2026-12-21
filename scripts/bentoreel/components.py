"""Vector badges/arrows, Bento cards, collision-proof header, dynamic pills, mixed CJK/ASCII wrap, and metric bars."""

import math
import re
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from .theme import PALETTE, assert_safe_glyphs, assert_inside, font_supports_text, normalize_accent

_CJK_TRAIL_PUNCT = set("，。！？；：、）》”】』〉,.;:!?)%]")
_CJK_LEAD_PUNCT = set("（《“【『〈([")
_ASCII_TOKEN_RE = re.compile(r"^[A-Za-z0-9_./+\-$%@:#&*=~^]+$")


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
              active: bool = True, highlight: bool = False, parent_box: list = None,
              pad_in_parent: int = 12, border=None):
    """Draws a rounded Bento card. Render full content on all sibling cards from frame 0:
    pass active=True on the focused card (4px accent border + glow) and active=False on siblings."""
    if border_color is None and border is not None:
        border_color = border
    if border_color is not None:
        if isinstance(border_color, str) or (
            isinstance(border_color, (tuple, list))
            and len(border_color) == 3
            and isinstance(border_color[0], (tuple, list))
        ):
            border_color = normalize_accent(border_color)[1]
        elif isinstance(border_color, list):
            border_color = tuple(border_color)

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
    assert_safe_glyphs(txt, label=f"pill({txt})", font=font)
    bb = draw.textbbox((0, 0), txt, font=font)
    return (bb[2] - bb[0]) + pad_x * 2, (bb[3] - bb[1]) + pad_y * 2, bb


def draw_pill(draw: ImageDraw.ImageDraw, x: int, cy: int, txt: str, font, bg: tuple, fg: tuple,
              pad_x: int = 18, pad_y: int = 9, border=None, parent_box: list = None,
              pad_in_parent: int = 8, border_color=None) -> int:
    """Draws a rounded pill and returns its exact rendered pixel width `pw` (always compute next_x = x + pw + gap)."""
    if border is None and border_color is not None:
        border = border_color
    if isinstance(border, list):
        border = tuple(border)
    pw, ph, bb = measure_pill(draw, txt, font, pad_x=pad_x, pad_y=pad_y)
    y0 = int(round(cy - ph / 2))
    pbox = [x, y0, x + pw, y0 + ph]
    if parent_box is not None:
        assert_inside(pbox, parent_box, pad=pad_in_parent, label=f"pill({txt})")
    draw.rounded_rectangle(pbox, radius=ph // 2, fill=bg, outline=border, width=2 if border else 0)
    draw.text((x + pad_x - bb[0], y0 + pad_y - bb[1]), txt, font=font, fill=fg)
    return pw


def draw_pill_right(draw: ImageDraw.ImageDraw, right_x: int, cy: int, txt: str, font, bg: tuple, fg: tuple,
                    pad_x: int = 18, pad_y: int = 9, border=None, parent_box: list = None,
                    pad_in_parent: int = 8, border_color=None) -> int:
    """Right-anchored pill so top-right badges never overflow card borders."""
    if border is None and border_color is not None:
        border = border_color
    if isinstance(border, list):
        border = tuple(border)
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
                x0: int = 72, x1: int = 1848, cy: int = 86, min_gap: int = 36,
                accent=None) -> dict:
    """Draws collision-checked 1080p top header without redundant progress dots.
    Dynamically flows title X after chapter_tag pill width and verifies >= min_gap clearance before right_badge."""
    assert_safe_glyphs(title, label="header_title", font=fonts["xl"])
    draw = ImageDraw.Draw(img)
    fill_light, accent_bd, ink_acc = normalize_accent(accent_tuple if accent_tuple is not None else accent)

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
            bg=fill_light, fg=ink_acc, border=accent_bd, pad_x=20, pad_y=9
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
    assert_safe_glyphs(txt, label="wrapped_text", font=font)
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
    l_font = fonts.get("smb", fonts["sm"])
    cand_mono = fonts.get("mono")
    v_font = cand_mono if font_supports_text(cand_mono, value_txt) else fonts.get("smb", l_font)
    assert_safe_glyphs(label_txt, label="metric_label", font=l_font)
    assert_safe_glyphs(value_txt, label="metric_value", font=v_font)
    px0, _, px1, _ = parent_box
    lx = px0 + pad_x
    rx = px1 - pad_x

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
