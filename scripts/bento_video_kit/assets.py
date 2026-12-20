"""First-party visual assets: white-bg stripping, aspect-safe photo frames, and asset catalog contact sheet."""

import os
import numpy as np
from PIL import Image, ImageDraw

from .theme import PALETTE, get_sc_font, assert_safe_glyphs, assert_inside
from .layout import layout_hstack
from .components import measure_pill, draw_pill_right


def load_rgba_clean(path_or_img, strip_white: bool = False, lum_thresh: int = 242, sat_thresh: int = 14) -> Image.Image:
    """Loads an image/logo as RGBA and optionally strips near-white rectangular backgrounds cleanly."""
    if isinstance(path_or_img, (str, os.PathLike)):
        with Image.open(path_or_img) as opened:
            img = opened.convert("RGBA")
    else:
        img = path_or_img.convert("RGBA")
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
    entries = [(os.path.basename(os.fspath(x)), x) if isinstance(x, (str, os.PathLike)) else x for x in asset_items]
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
        with Image.open(path) as im:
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
            assert_safe_glyphs(short_lbl, label="catalog_label", font=f_lbl)
            draw.text((bx0 + 14, by1 - 56), short_lbl, font=f_lbl, fill=PALETTE["ink_dark"])
            meta_str = f"{orig_w}x{orig_h} {'RGBA' if has_alpha else im.mode}"
            draw.text((bx0 + 14, by1 - 30), meta_str, font=f_meta, fill=PALETTE["ink_muted"])
            summary.append({"label": label, "size": [orig_w, orig_h], "has_alpha": has_alpha})

    os.makedirs(os.path.dirname(os.path.abspath(out_png_path)), exist_ok=True)
    sheet.convert("RGB").save(out_png_path)
    return {"catalog_path": os.path.abspath(out_png_path), "count": len(summary), "assets": summary}
