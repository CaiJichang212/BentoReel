#!/usr/bin/env python3
"""Convert a 3:4 Bento infographic poster (arbitrary 3~6+ card topologies, symmetric or asymmetric,
with optional bottom banner) into a looping card-spotlight GIF.

Upgrades:
1. Dual-Cue Foreground Mask + Pure-NumPy Exterior Background Flood-Fill — cleanly isolates thin-bordered
   and near-cream cards while keeping all inter-card gutters 100% open.
2. Adaptive Band Detection + Recursive 2D XY-Cut — natively handles 2x2, 1+2, 1+3, 2+3, 1+2+2, 3x2,
   and 1|2 / 2|1 Row-Span layouts with optional 0~1 bottom banner.
3. Per-card saturation-quartile accent sampling, dynamic timeline, pre-baked hold/steady-state frames,
   localized ROI spotlight borders, and 100% in-memory single-pass FFmpeg rawvideo pipe (zero temp PNGs)."""

import argparse
from collections import deque
import json
import os
import re
import subprocess
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


FALLBACK_ACCENTS = [
    (59, 130, 246),   # blue
    (245, 158, 11),   # amber
    (16, 185, 129),   # emerald
    (139, 92, 246),   # violet
    (239, 68, 68),    # coral red
    (6, 182, 212),    # cyan
    (236, 72, 153),   # pink
    (99, 102, 241),   # indigo
]


def ease_out_cubic(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return 1.0 - (1.0 - t) ** 3


def ease_in_out_cubic(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return 4.0 * t * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 3) / 2.0


def _safe_alpha_composite(canvas: Image.Image, overlay: Image.Image, x: int, y: int):
    cw, ch = canvas.size
    ow, oh = overlay.size
    src_x0 = max(0, -x)
    src_y0 = max(0, -y)
    dst_x0 = max(0, x)
    dst_y0 = max(0, y)
    src_x1 = min(ow, cw - x)
    src_y1 = min(oh, ch - y)
    if src_x1 <= src_x0 or src_y1 <= src_y0:
        return
    canvas.alpha_composite(overlay, (dst_x0, dst_y0), (src_x0, src_y0, src_x1, src_y1))


def crop_rounded_patch(src_rgba: Image.Image, box: tuple, radius: int) -> Image.Image:
    patch = src_rgba.crop(box).copy()
    pw, ph = patch.size
    mask = Image.new("L", (pw, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, pw - 1, ph - 1], radius=radius, fill=255)
    patch.putalpha(mask)
    return patch


def paste_with_alpha_offset(canvas: Image.Image, patch: Image.Image, x: float, y: float, alpha_mult: float = 1.0):
    if alpha_mult <= 0.005:
        return
    if alpha_mult < 0.999:
        p = patch.copy()
        _, _, _, a = p.split()
        p.putalpha(a.point(lambda v: int(v * alpha_mult)))
    else:
        p = patch
    _safe_alpha_composite(canvas, p, int(round(x)), int(round(y)))


def _make_border_roi(nw: int, nh: int, nrad: int, accent_rgb: tuple, focus_weight: float, stroke_w: int) -> Image.Image:
    roi = Image.new("RGBA", (nw + 12, nh + 12), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(roi)
    bdraw.rounded_rectangle(
        [4, 4, nw + 7, nh + 7],
        radius=nrad + 2,
        outline=(*accent_rgb, int(85 * focus_weight)),
        width=stroke_w,
    )
    bdraw.rounded_rectangle(
        [6, 6, nw + 5, nh + 5],
        radius=nrad,
        outline=(*accent_rgb, int(245 * focus_weight)),
        width=stroke_w,
    )
    return roi


def prebake_spotlight_steady(patch: Image.Image, box: tuple, accent_rgb: tuple,
                             focus_weight: float, radius: int, stroke_w: int = 4) -> dict:
    """Pre-bakes steady-state scaled patch, Gaussian shadow, and ROI border to skip repeated
    LANCZOS resizes and GaussianBlur filters across plateau spotlight frames."""
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0

    scale = 1.0 + 0.026 * focus_weight
    nw, nh = max(2, int(round(bw * scale))), max(2, int(round(bh * scale)))
    nx = int(round(cx - nw / 2.0))
    ny = int(round(cy - nh / 2.0 - 3.0 * focus_weight))
    nrad = max(4, int(round(radius * scale)))

    pad = max(14, int(round(nw * 0.06)))
    blur_r = max(6, int(round(pad * 0.42)))
    y_off = max(3, int(round(pad * 0.22)))
    sh_img = Image.new("RGBA", (nw + pad * 2, nh + pad * 2), (0, 0, 0, 0))
    ImageDraw.Draw(sh_img).rounded_rectangle(
        [pad, pad + y_off, pad + nw - 1, pad + nh + y_off - 1],
        radius=nrad,
        fill=(accent_rgb[0] // 2, accent_rgb[1] // 2, accent_rgb[2] // 2, int(44 * focus_weight)),
    )
    sh_img = sh_img.filter(ImageFilter.GaussianBlur(radius=blur_r))

    scaled_patch = patch.resize((nw, nh), Image.Resampling.LANCZOS) if (nw != bw or nh != bh) else patch.copy()
    card_alpha_np = np.array(scaled_patch.getchannel("A"))
    border_roi = _make_border_roi(nw, nh, nrad, accent_rgb, focus_weight, stroke_w)

    return {
        "focus_weight": focus_weight,
        "nw": nw,
        "nh": nh,
        "nx": nx,
        "ny": ny,
        "nrad": nrad,
        "sh_img": sh_img,
        "sh_pos": (nx - pad, ny - pad),
        "scaled_patch": scaled_patch,
        "card_alpha_np": card_alpha_np,
        "border_roi": border_roi,
    }


def draw_spotlight_card(canvas: Image.Image, patch: Image.Image, box: tuple, accent_rgb: tuple,
                        focus_weight: float, radius: int, frame_progress: float = 0.5,
                        stroke_w: int = 4, steady_cache: dict = None):
    use_cache = steady_cache is not None and abs(focus_weight - steady_cache["focus_weight"]) < 1e-4

    if use_cache:
        nw, nh = steady_cache["nw"], steady_cache["nh"]
        nx, ny = steady_cache["nx"], steady_cache["ny"]
        _safe_alpha_composite(canvas, steady_cache["sh_img"], steady_cache["sh_pos"][0], steady_cache["sh_pos"][1])
        scaled_patch = steady_cache["scaled_patch"]
        card_alpha_np = steady_cache["card_alpha_np"]
    else:
        x0, y0, x1, y1 = box
        bw, bh = x1 - x0, y1 - y0
        cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0

        scale = 1.0 + 0.026 * focus_weight
        nw, nh = max(2, int(round(bw * scale))), max(2, int(round(bh * scale)))
        nx = int(round(cx - nw / 2.0))
        ny = int(round(cy - nh / 2.0 - 3.0 * focus_weight))
        nrad = max(4, int(round(radius * scale)))

        if focus_weight > 0.02:
            pad = max(14, int(round(nw * 0.06)))
            blur_r = max(6, int(round(pad * 0.42)))
            y_off = max(3, int(round(pad * 0.22)))
            sh_img = Image.new("RGBA", (nw + pad * 2, nh + pad * 2), (0, 0, 0, 0))
            ImageDraw.Draw(sh_img).rounded_rectangle(
                [pad, pad + y_off, pad + nw - 1, pad + nh + y_off - 1],
                radius=nrad,
                fill=(accent_rgb[0] // 2, accent_rgb[1] // 2, accent_rgb[2] // 2, int(44 * focus_weight)),
            )
            sh_img = sh_img.filter(ImageFilter.GaussianBlur(radius=blur_r))
            _safe_alpha_composite(canvas, sh_img, nx - pad, ny - pad)

        scaled_patch = patch.resize((nw, nh), Image.Resampling.LANCZOS) if (nw != bw or nh != bh) else patch.copy()
        card_alpha_np = None

    if focus_weight > 0.35 and 0.1 < frame_progress < 0.9:
        sheen = Image.new("RGBA", (nw, nh), (0, 0, 0, 0))
        sweep_x = int(-nw * 0.4 + (nw * 1.8) * ((frame_progress - 0.1) / 0.8))
        band_w = max(28, int(round(nw * 0.16)))
        skew = max(32, int(round(nw * 0.22)))
        poly = [
            (sweep_x - band_w, 0),
            (sweep_x + band_w // 2, 0),
            (sweep_x + band_w // 2 - skew, nh),
            (sweep_x - band_w - skew, nh),
        ]
        ImageDraw.Draw(sheen).polygon(poly, fill=(255, 255, 255, int(44 * focus_weight)))
        sheen = sheen.filter(ImageFilter.GaussianBlur(radius=max(5, band_w // 5)))
        if card_alpha_np is None:
            card_alpha_np = np.array(scaled_patch.getchannel("A"))
        sheen_a = np.array(sheen.getchannel("A"))
        sheen.putalpha(Image.fromarray(np.minimum(card_alpha_np, sheen_a)))
        scaled_patch = Image.alpha_composite(scaled_patch, sheen)

    _safe_alpha_composite(canvas, scaled_patch, nx, ny)

    if focus_weight > 0.02:
        if use_cache:
            border_roi = steady_cache["border_roi"]
        else:
            border_roi = _make_border_roi(nw, nh, nrad, accent_rgb, focus_weight, stroke_w)
        _safe_alpha_composite(canvas, border_roi, nx - 6, ny - 6)


def sample_poster_bg(arr: np.ndarray) -> tuple:
    """Samples median background RGB across top and side outer borders."""
    h, w, _ = arr.shape
    top_strip = arr[max(2, int(h * 0.003)):max(8, int(h * 0.014)), int(w * 0.22):int(w * 0.78)].reshape(-1, 3)
    left_strip = arr[int(h * 0.15):int(h * 0.85), max(1, int(w * 0.003)):max(5, int(w * 0.014))].reshape(-1, 3)
    right_strip = arr[int(h * 0.15):int(h * 0.85), min(w - 2, int(w * 0.986)):w - 1].reshape(-1, 3)
    samples = np.concatenate([top_strip, left_strip, right_strip], axis=0)
    return tuple(int(round(x)) for x in np.median(samples, axis=0))


def sample_card_accent(rgb_crop: np.ndarray, fallback_rgb: tuple) -> tuple:
    """Extracts median RGB of the top-saturation quartile among vivid pixels ((max-min)>=48, 60<=max<=248)."""
    if rgb_crop.size == 0:
        return fallback_rgb
    pix = rgb_crop.reshape(-1, 3)
    cmax = pix.max(axis=1).astype(np.int32)
    cmin = pix.min(axis=1).astype(np.int32)
    chroma = cmax - cmin
    valid = (chroma >= 48) & (cmax >= 60) & (cmax <= 248)
    if int(valid.sum()) < 40:
        return fallback_rgb
    v_pix = pix[valid]
    v_sat = chroma[valid].astype(np.float32) / np.maximum(cmax[valid].astype(np.float32), 1.0)
    q75 = float(np.percentile(v_sat, 75))
    top = v_pix[v_sat >= q75]
    if len(top) == 0:
        return fallback_rgb
    med = np.median(top, axis=0)
    return (int(round(med[0])), int(round(med[1])), int(round(med[2])))


def build_card_mask(arr: np.ndarray, bg_rgb: tuple, diff_thresh: float = 13.5) -> np.ndarray:
    """Dual-Cue Foreground Mask + Fast Pure-NumPy Exterior Background Flood-Fill.
    Closes interior whitespace of thin-bordered or near-cream cards while keeping all inter-card gutters open."""
    h, w, _ = arr.shape
    diff = arr.astype(np.float32) - np.array(bg_rgb, dtype=np.float32)[None, None, :]
    dist = np.linalg.norm(diff, axis=2)
    d_lum = diff.mean(axis=2)
    d_blue = diff[:, :, 2]
    bg_chroma = float(max(bg_rgb) - min(bg_rgb))
    chroma_shift = (arr.max(axis=2).astype(np.float32) - arr.min(axis=2).astype(np.float32)) - bg_chroma
    fg = (dist > diff_thresh) | ((d_lum > 4.5) & (d_blue > 6.0)) | ((chroma_shift > 5.5) & (d_lum > -8.0))

    # 1-px 3x3 morphological dilation via pure NumPy slice ORs to bridge 1px anti-aliased thin card borders
    padded = np.pad(fg, 1, mode="constant", constant_values=False)
    fg_dil = (
        padded[:-2, :-2] | padded[:-2, 1:-1] | padded[:-2, 2:] |
        padded[1:-1, :-2] | padded[1:-1, 1:-1] | padded[1:-1, 2:] |
        padded[2:, :-2] | padded[2:, 1:-1] | padded[2:, 2:]
    )

    step = max(2, min(h, w) // 360)
    gh = (h + step - 1) // step
    gw = (w + step - 1) // step
    pad_h = gh * step - h
    pad_w = gw * step - w
    if pad_h or pad_w:
        fg_pad = np.pad(fg_dil, ((0, pad_h), (0, pad_w)), mode="constant", constant_values=False)
    else:
        fg_pad = fg_dil

    obstacle = fg_pad.reshape(gh, step, gw, step).mean(axis=(1, 3)) > 0.25

    ext_bg = np.zeros((gh, gw), dtype=bool)
    q = deque()
    for c in range(gw):
        if not obstacle[0, c] and not ext_bg[0, c]:
            ext_bg[0, c] = True
            q.append((0, c))
        if not obstacle[gh - 1, c] and not ext_bg[gh - 1, c]:
            ext_bg[gh - 1, c] = True
            q.append((gh - 1, c))
    for r in range(gh):
        if not obstacle[r, 0] and not ext_bg[r, 0]:
            ext_bg[r, 0] = True
            q.append((r, 0))
        if not obstacle[r, gw - 1] and not ext_bg[r, gw - 1]:
            ext_bg[r, gw - 1] = True
            q.append((r, gw - 1))

    while q:
        r, c = q.popleft()
        if r > 0 and not obstacle[r - 1, c] and not ext_bg[r - 1, c]:
            ext_bg[r - 1, c] = True
            q.append((r - 1, c))
        if r + 1 < gh and not obstacle[r + 1, c] and not ext_bg[r + 1, c]:
            ext_bg[r + 1, c] = True
            q.append((r + 1, c))
        if c > 0 and not obstacle[r, c - 1] and not ext_bg[r, c - 1]:
            ext_bg[r, c - 1] = True
            q.append((r, c - 1))
        if c + 1 < gw and not obstacle[r, c + 1] and not ext_bg[r, c + 1]:
            ext_bg[r, c + 1] = True
            q.append((r, c + 1))

    # Only upsample truly enclosed interior background cells so outer card edges stay pixel-exact to fg
    enclosed_coarse = (~ext_bg) & (~obstacle)
    enclosed = np.repeat(np.repeat(enclosed_coarse, step, axis=0), step, axis=1)[:h, :w]
    return fg | enclosed


def _find_quiet_runs(profile_1d: np.ndarray, quiet_thresh: float, min_len: int) -> list:
    """Returns list of (start, end) half-open intervals where profile_1d <= quiet_thresh for >= min_len."""
    quiet = profile_1d <= quiet_thresh
    if not np.any(quiet):
        return []
    padded = np.concatenate(([False], quiet, [False]))
    changes = np.diff(padded.astype(np.int8))
    starts = np.where(changes == 1)[0]
    ends = np.where(changes == -1)[0]
    return [(int(s), int(e)) for s, e in zip(starts, ends) if (e - s) >= min_len]


def _find_internal_cuts(profile_1d: np.ndarray, quiet_thresh: float,
                        min_valley_len: int, min_piece_len: int) -> list:
    """Finds internal cut midpoints separating slices of at least min_piece_len."""
    n = len(profile_1d)
    runs = _find_quiet_runs(profile_1d, quiet_thresh, min_valley_len)
    cuts = []
    prev = 0
    for s, e in runs:
        if s == 0 or e == n:
            continue
        mid = (s + e) // 2
        if (mid - prev) >= min_piece_len and (n - mid) >= min_piece_len:
            cuts.append(mid)
            prev = mid
    return cuts


def _find_tight_box(mask: np.ndarray, x0: int, y0: int, x1: int, y1: int, min_density: float = 0.018) -> tuple:
    sub = mask[y0:y1, x0:x1]
    if sub.size == 0 or not np.any(sub):
        return (x0, y0, x1, y1)
    r_keep = np.where(sub.mean(axis=1) >= min_density)[0]
    c_keep = np.where(sub.mean(axis=0) >= min_density)[0]
    if len(r_keep) == 0 or len(c_keep) == 0:
        ys, xs = np.where(sub)
        return (x0 + int(xs.min()), y0 + int(ys.min()), x0 + int(xs.max()) + 1, y0 + int(ys.max()) + 1)
    return (
        x0 + int(c_keep[0]),
        y0 + int(r_keep[0]),
        x0 + int(c_keep[-1]) + 1,
        y0 + int(r_keep[-1]) + 1,
    )


def _xy_cut_cards(mask: np.ndarray, x0: int, y0: int, x1: int, y1: int,
                  full_w: int, full_h: int, depth: int = 0) -> list:
    """Recursive 2D XY-Cut for arbitrary multi-topology Bento grids (symmetric, asymmetric, Row-Span)."""
    sub = mask[y0:y1, x0:x1]
    if sub.size == 0 or not np.any(sub):
        return []
    tx0, ty0, tx1, ty1 = _find_tight_box(mask, x0, y0, x1, y1, min_density=0.020)
    if (tx1 - tx0) < max(8, int(full_w * 0.08)) or (ty1 - ty0) < max(8, int(full_h * 0.04)):
        return []
    if depth >= 8:
        return [(tx0, ty0, tx1, ty1)]

    # 1. Try Horizontal Cut first
    h_prof = mask[ty0:ty1, tx0:tx1].mean(axis=1)
    h_cuts = _find_internal_cuts(
        h_prof,
        quiet_thresh=0.025,
        min_valley_len=max(5, int(full_h * 0.007)),
        min_piece_len=max(24, int(full_h * 0.045)),
    )
    if h_cuts:
        bounds = [ty0] + [ty0 + c for c in h_cuts] + [ty1]
        out = []
        for a, b in zip(bounds[:-1], bounds[1:]):
            out.extend(_xy_cut_cards(mask, tx0, a, tx1, b, full_w, full_h, depth + 1))
        return out

    # 2. Else try Vertical Cut (natively resolves 1|2 and 2|1 Row-Span layouts)
    v_prof = mask[ty0:ty1, tx0:tx1].mean(axis=0)
    v_cuts = _find_internal_cuts(
        v_prof,
        quiet_thresh=0.025,
        min_valley_len=max(5, int(full_w * 0.008)),
        min_piece_len=max(10, int(full_w * 0.20)),
    )
    if v_cuts:
        bounds = [tx0] + [tx0 + c for c in v_cuts] + [tx1]
        out = []
        for a, b in zip(bounds[:-1], bounds[1:]):
            out.extend(_xy_cut_cards(mask, a, ty0, b, ty1, full_w, full_h, depth + 1))
        return out

    return [(tx0, ty0, tx1, ty1)]


def detect_bento_boxes(arr: np.ndarray, bg_rgb: tuple = None, diff_thresh: float = 13.5) -> tuple:
    """Adaptive Multi-Topology Bento Box Detector:
    1. Builds dual-cue + exterior-flood-filled card mask.
    2. Segments horizontal content bands and classifies top header/hero/title vs Card Zone.
    3. Runs recursive 2D XY-Cut on the Card Zone to detect 3~6+ cards (including Row-Span) + optional banner."""
    if bg_rgb is None:
        bg_rgb = sample_poster_bg(arr)
    h, w, _ = arr.shape
    mask = build_card_mask(arr, bg_rgb, diff_thresh=diff_thresh)

    x_scan0, x_scan1 = int(w * 0.03), int(w * 0.97)
    row_act = mask[:, x_scan0:x_scan1].mean(axis=1)
    min_valley_h = max(5, int(h * 0.007))
    valleys_h = _find_quiet_runs(row_act, quiet_thresh=0.022, min_len=min_valley_h)

    # Extract horizontal content bands between quiet valleys
    bands = []
    cur = 0
    for vs, ve in valleys_h:
        if vs > cur:
            bands.append((cur, vs))
        cur = ve
    if cur < h:
        bands.append((cur, h))

    # Filter out tiny stray noise bands
    min_band_h = max(4, int(h * 0.006))
    bands = [
        (b0, b1) for (b0, b1) in bands
        if (b1 - b0) >= min_band_h and float(row_act[b0:b1].mean()) >= 0.015
    ]

    # Identify first_card_band_idx
    first_card_band_idx = None
    x_sol0, x_sol1 = int(w * 0.04), int(w * 0.96)
    for idx, (y0, y1) in enumerate(bands):
        if y0 >= 0.42 * h:
            first_card_band_idx = idx
            break
        band_sub = mask[y0:y1, :]
        active_cols = np.where(band_sub.mean(axis=0) >= 0.02)[0]
        active_w = int(active_cols[-1] - active_cols[0] + 1) if len(active_cols) > 0 else 0
        solidity = float(mask[y0:y1, x_sol0:x_sol1].mean())
        bh = y1 - y0
        if y1 > 0.18 * h and active_w >= 0.78 * w and bh >= 0.125 * h and solidity >= 0.56:
            first_card_band_idx = idx
            break

    # Safe fallback if no band matched strict card-zone criteria
    if first_card_band_idx is None:
        for idx, (y0, y1) in enumerate(bands):
            band_sub = mask[y0:y1, :]
            active_cols = np.where(band_sub.mean(axis=0) >= 0.02)[0]
            active_w = int(active_cols[-1] - active_cols[0] + 1) if len(active_cols) > 0 else 0
            if y1 > 0.25 * h and active_w >= 0.65 * w and (y1 - y0) >= 0.10 * h:
                first_card_band_idx = idx
                break
    if first_card_band_idx is None:
        for idx, (y0, y1) in enumerate(bands):
            if y1 > 0.35 * h:
                first_card_band_idx = idx
                break
    if first_card_band_idx is None:
        first_card_band_idx = len(bands)

    margin_x = int(w * 0.015)
    margin_top = int(h * 0.012)
    margin_bot = int(h * 0.988)

    boxes = {}
    top_bands = bands[:first_card_band_idx]
    if len(top_bands) == 1:
        boxes["title"] = _find_tight_box(mask, margin_x, top_bands[0][0], w - margin_x, top_bands[0][1], min_density=0.004)
    elif len(top_bands) == 2:
        boxes["header"] = _find_tight_box(mask, margin_x, top_bands[0][0], w - margin_x, top_bands[0][1], min_density=0.004)
        boxes["title"] = _find_tight_box(mask, margin_x, top_bands[1][0], w - margin_x, top_bands[1][1], min_density=0.004)
    elif len(top_bands) >= 3:
        boxes["header"] = _find_tight_box(mask, margin_x, top_bands[0][0], w - margin_x, top_bands[0][1], min_density=0.004)
        boxes["hero"] = _find_tight_box(mask, margin_x, top_bands[1][0], w - margin_x, top_bands[-2][1], min_density=0.004)
        boxes["title"] = _find_tight_box(mask, margin_x, top_bands[-1][0], w - margin_x, top_bands[-1][1], min_density=0.004)

    if first_card_band_idx < len(bands):
        card_zone_y0 = max(margin_top, bands[first_card_band_idx][0])
    elif top_bands:
        card_zone_y0 = min(margin_bot - 10, top_bands[-1][1] + 2)
    else:
        card_zone_y0 = int(h * 0.30)

    card_zone_y1 = min(h, max(margin_bot, bands[-1][1])) if bands else margin_bot
    leaf_boxes = _xy_cut_cards(mask, margin_x, card_zone_y0, w - margin_x, card_zone_y1, w, h)
    if not leaf_boxes:
        leaf_boxes = [_find_tight_box(mask, margin_x, card_zone_y0, w - margin_x, card_zone_y1, min_density=0.015)]

    # Optional bottom reminder banner classification
    if len(leaf_boxes) >= 4:
        last = leaf_boxes[-1]
        min_banner_h = max(24, int(h * 0.045))
        if (last[2] - last[0]) >= 0.75 * w and last[1] >= 0.76 * h and min_banner_h <= (last[3] - last[1]) <= 0.145 * h:
            boxes["banner"] = leaf_boxes.pop()

    for idx, cbox in enumerate(leaf_boxes, start=1):
        boxes[f"card{idx}"] = cbox

    valleys_meta = {
        "bands": [[int(b0), int(b1)] for b0, b1 in bands],
        "first_card_band_idx": int(first_card_band_idx),
        "card_zone_y0": int(card_zone_y0),
        "card_count": len(leaf_boxes),
        "has_banner": "banner" in boxes,
    }
    return boxes, valleys_meta


def _scale_box(box: tuple, sx: float, sy: float, max_w: int, max_h: int) -> tuple:
    x0 = max(0, min(max_w - 2, int(round(box[0] * sx))))
    y0 = max(0, min(max_h - 2, int(round(box[1] * sy))))
    x1 = max(x0 + 2, min(max_w, int(round(box[2] * sx))))
    y1 = max(y0 + 2, min(max_h, int(round(box[3] * sy))))
    return (x0, y0, x1, y1)


def _select_keyframes(entrance_frames: int, slot_frames: int, num_cards: int,
                      cards_end: int, banner_frames: int, total_frames: int) -> list:
    """Selects 8 representative keyframes ending with total_frames - 4 (clean hold frame)."""
    k_final = max(0, total_frames - 4)
    highlights = [entrance_frames + i * slot_frames + slot_frames // 2 for i in range(num_cards)]
    if banner_frames > 0:
        highlights.append(cards_end + banner_frames // 2)
    highlights = [f for f in highlights if 14 < f < k_final]

    chosen = [0, min(14, max(1, k_final - 1))]
    if len(highlights) >= 5:
        idxs = np.linspace(0, len(highlights) - 1, 5)
        for idx in idxs:
            f = highlights[int(round(float(idx)))]
            if f not in chosen:
                chosen.append(f)
    else:
        chosen.extend(f for f in highlights if f not in chosen)

    # Fill any remaining slots before k_final evenly across [entrance_frames, k_final - 1]
    if len(chosen) < 7:
        span_lo = min(entrance_frames, max(1, k_final - 1))
        span_hi = max(span_lo, k_final - 1)
        candidates = [int(round(v)) for v in np.linspace(span_lo, span_hi, 24)]
        for c in candidates:
            if len(chosen) >= 7:
                break
            if c not in chosen and c < k_final:
                chosen.append(c)

    chosen = sorted(set(chosen))[:7]
    while len(chosen) < 7:
        chosen.append(min(k_final, (chosen[-1] + 1) if chosen else 0))
    chosen.append(k_final)
    return chosen


def build_bento_gif(poster_path: str, out_gif_path: str, work_dir: str,
                    out_w: int = 576, out_h: int = 768, fps: int = 16,
                    diff_thresh: float = 13.5, boxes_override: dict = None) -> dict:
    """Synthesizes a dynamic-length looping Bento spotlight GIF entirely in memory and pipes raw RGB24
    frames straight into FFmpeg single-graph `split+palettegen+paletteuse` (zero temporary PNGs on disk)."""
    t0 = time.perf_counter()
    os.makedirs(work_dir, exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(out_gif_path)), exist_ok=True)

    orig_poster = Image.open(poster_path).convert("RGBA")
    orig_w, orig_h = orig_poster.size
    orig_arr = np.array(orig_poster.convert("RGB"))
    bg_rgb = sample_poster_bg(orig_arr)

    orig_boxes, valleys = detect_bento_boxes(orig_arr, bg_rgb=bg_rgb, diff_thresh=diff_thresh)
    if boxes_override:
        for k, v in boxes_override.items():
            if v is None:
                orig_boxes.pop(k, None)
            else:
                orig_boxes[k] = _scale_box(tuple(int(round(x)) for x in v), 1.0, 1.0, orig_w, orig_h)
        valleys["override_keys"] = sorted(boxes_override.keys())

    # Work at 1.5x output supersampling (e.g., 864x1152) when source is 2K: preserves razor-sharp subpixel
    # 1.026x zoom while cutting per-frame composite area by 75% vs 2K.
    ss_w, ss_h = min(orig_w, int(round(out_w * 1.5))), min(orig_h, int(round(out_h * 1.5)))
    if (ss_w, ss_h) != (orig_w, orig_h):
        poster = orig_poster.resize((ss_w, ss_h), Image.Resampling.LANCZOS)
        sx, sy = ss_w / float(orig_w), ss_h / float(orig_h)
        boxes = {k: _scale_box(v, sx, sy, ss_w, ss_h) for k, v in orig_boxes.items()}
    else:
        poster = orig_poster
        boxes = {k: _scale_box(v, 1.0, 1.0, orig_w, orig_h) for k, v in orig_boxes.items()}
    w, h = poster.size
    poster_rgb_arr = np.array(poster.convert("RGB"))

    card_radius = max(12, int(round(w * 0.023)))
    banner_radius = max(10, int(round(w * 0.020)))
    stroke_w = max(3, int(round(w / 220.0)))

    header_item = None
    if "header" in boxes:
        hb = boxes["header"]
        hy0, hy1 = max(0, hb[1] - 3), min(h, hb[3] + 3)
        header_item = (poster.crop((0, hy0, w, hy1)).copy(), 0, hy0)

    hero_item = None
    if "hero" in boxes:
        eb = boxes["hero"]
        ex0, ey0, ex1, ey1 = max(0, eb[0] - 6), max(0, eb[1] - 4), min(w, eb[2] + 6), min(h, eb[3] + 4)
        hero_item = (poster.crop((ex0, ey0, ex1, ey1)).copy(), ex0, ey0)

    title_item = None
    if "title" in boxes:
        tb = boxes["title"]
        tx0, ty0, tx1, ty1 = max(0, tb[0] - 6), max(0, tb[1] - 4), min(w, tb[2] + 6), min(h, tb[3] + 4)
        title_item = (poster.crop((tx0, ty0, tx1, ty1)).copy(), tx0, ty0)

    card_keys = sorted(
        [k for k in boxes if re.fullmatch(r"card\d+", k)],
        key=lambda k: int(k[4:]),
    )
    if not card_keys:
        raise ValueError("No card boxes detected or provided (expected card1..cardN).")

    cards = []
    for idx, k in enumerate(card_keys):
        cbox = boxes[k]
        fallback_col = FALLBACK_ACCENTS[idx % len(FALLBACK_ACCENTS)]
        crop_rgb = poster_rgb_arr[cbox[1]:cbox[3], cbox[0]:cbox[2]]
        accent = sample_card_accent(crop_rgb, fallback_col)
        patch = crop_rounded_patch(poster, cbox, card_radius)
        steady = prebake_spotlight_steady(patch, cbox, accent, 1.0, card_radius, stroke_w=stroke_w)
        cards.append({
            "key": k,
            "box": cbox,
            "patch": patch,
            "color": accent,
            "steady": steady,
        })

    has_banner = "banner" in boxes
    banner_patch = None
    banner_color = (245, 158, 11)
    banner_steady = None
    if has_banner:
        bbox = boxes["banner"]
        banner_rgb = poster_rgb_arr[bbox[1]:bbox[3], bbox[0]:bbox[2]]
        banner_color = sample_card_accent(banner_rgb, (245, 158, 11))
        banner_patch = crop_rounded_patch(poster, bbox, banner_radius)
        banner_steady = prebake_spotlight_steady(banner_patch, bbox, banner_color, 0.85, banner_radius, stroke_w=stroke_w)

    valleys["card_count"] = len(cards)
    valleys["has_banner"] = has_banner

    grid_top_y = max(0, min(c["box"][1] for c in cards) - 6)
    full_veil_overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(full_veil_overlay).rectangle([0, grid_top_y, w, h], fill=(*bg_rgb, 72))
    poster_full_veiled = Image.alpha_composite(poster, full_veil_overlay)

    # Pre-bake static hold frame once so final hold_frames stream zero-copy memoryview
    static_out_frame = poster.convert("RGB").resize((out_w, out_h), Image.Resampling.LANCZOS)
    static_rgb_bytes = np.ascontiguousarray(np.array(static_out_frame, dtype=np.uint8))

    entrance_frames = 24
    slot_frames = 22
    banner_frames = 16 if has_banner else 0
    hold_frames = 16
    cards_end = entrance_frames + len(cards) * slot_frames
    banner_end = cards_end + banner_frames
    total_frames = banner_end + hold_frames

    # Spread card entrance starts evenly across [6.0 .. 14.0] so all N cards finish before f = 24
    if len(cards) == 1:
        card_starts = [8.0]
    else:
        card_starts = [6.0 + (8.0 * i) / (len(cards) - 1) for i in range(len(cards))]

    keyframe_indices = _select_keyframes(
        entrance_frames, slot_frames, len(cards), cards_end, banner_frames, total_frames
    )
    keyframe_set = set(keyframe_indices)
    saved_keyframes = {}

    cmd = [
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "rawvideo", "-vcodec", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{out_w}x{out_h}", "-framerate", str(fps), "-i", "-",
        "-lavfi", (
            "[0:v]split[a][b];"
            "[a]palettegen=stats_mode=full:max_colors=256[p];"
            "[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle"
        ),
        "-loop", "0",
        out_gif_path,
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)

    try:
        for f in range(total_frames):
            if f >= banner_end:
                proc.stdin.write(memoryview(static_rgb_bytes))
                if f in keyframe_set:
                    saved_keyframes[f] = static_out_frame
                continue

            if f < entrance_frames:
                canvas = Image.new("RGBA", (w, h), (*bg_rgb, 255))
                if header_item is not None:
                    t_head = ease_out_cubic(f / 8.0)
                    paste_with_alpha_offset(
                        canvas, header_item[0], header_item[1], header_item[2] - int(10 * (1 - t_head)), t_head
                    )
                if hero_item is not None:
                    t_hero = ease_out_cubic((f - 2.0) / 9.0)
                    paste_with_alpha_offset(
                        canvas, hero_item[0], hero_item[1], hero_item[2] + int(14 * (1 - t_hero)), t_hero
                    )
                if title_item is not None:
                    t_title = ease_out_cubic((f - 4.0) / 9.0)
                    paste_with_alpha_offset(
                        canvas, title_item[0], title_item[1], title_item[2] + int(14 * (1 - t_title)), t_title
                    )

                for idx, c in enumerate(cards):
                    tc = ease_out_cubic((f - card_starts[idx]) / 9.0)
                    paste_with_alpha_offset(canvas, c["patch"], c["box"][0], c["box"][1] + int(16 * (1 - tc)), tc)

                if has_banner:
                    tb_w = ease_out_cubic((f - 15.0) / 8.0)
                    paste_with_alpha_offset(
                        canvas, banner_patch, boxes["banner"][0], boxes["banner"][1] + int(14 * (1 - tb_w)), tb_w
                    )

            elif f < cards_end:
                rel = f - entrance_frames
                active_idx = min(len(cards) - 1, rel // slot_frames)
                in_slot = rel - active_idx * slot_frames
                prog = in_slot / float(slot_frames - 1)
                if in_slot < 4:
                    wt = ease_in_out_cubic((in_slot + 1) / 4.0)
                elif in_slot > slot_frames - 5:
                    wt = ease_in_out_cubic((slot_frames - in_slot) / 4.0)
                else:
                    wt = 1.0

                if wt >= 0.999:
                    canvas = poster_full_veiled.copy()
                elif wt > 0.01:
                    canvas = poster.copy()
                    veil = Image.new("RGBA", (w, h), (0, 0, 0, 0))
                    ImageDraw.Draw(veil).rectangle([0, grid_top_y, w, h], fill=(*bg_rgb, int(72 * wt)))
                    canvas.alpha_composite(veil)
                else:
                    canvas = poster.copy()

                if wt > 0.01:
                    c = cards[active_idx]
                    draw_spotlight_card(
                        canvas, c["patch"], c["box"], c["color"],
                        wt, card_radius, prog, stroke_w=stroke_w, steady_cache=c["steady"]
                    )
            else:
                canvas = poster.copy()
                bf = f - cards_end
                bw_focus = ease_in_out_cubic((bf + 1) / 4.0) if bf < 4 else (
                    ease_in_out_cubic((banner_frames - bf) / 4.0) if bf > banner_frames - 5 else 1.0
                )
                draw_spotlight_card(
                    canvas, banner_patch, boxes["banner"], banner_color,
                    bw_focus * 0.85, banner_radius, bf / float(banner_frames - 1),
                    stroke_w=stroke_w, steady_cache=banner_steady
                )

            out_frame = canvas.convert("RGB").resize((out_w, out_h), Image.Resampling.LANCZOS)
            rgb_bytes = np.ascontiguousarray(np.array(out_frame, dtype=np.uint8))
            proc.stdin.write(memoryview(rgb_bytes))
            if f in keyframe_set:
                saved_keyframes[f] = out_frame
    finally:
        if proc.stdin:
            proc.stdin.close()

    err = proc.stderr.read()
    if proc.wait() != 0:
        raise RuntimeError(err.decode("utf-8", errors="replace"))

    # Build 4x2 audit contact sheet; overlay detected bounding-box verification lines onto final panel
    kw, kh = out_w // 2, out_h // 2
    sheet = Image.new("RGB", (kw * 4, kh * 2), (255, 255, 255))
    kx, ky = kw / float(orig_w), kh / float(orig_h)

    audit_items = [(c["key"], c["color"]) for c in cards]
    if "title" in orig_boxes:
        audit_items.append(("title", (100, 116, 139)))
    if has_banner:
        audit_items.append(("banner", (225, 62, 138)))

    final_panel_idx = len(keyframe_indices) - 1
    for i, k in enumerate(keyframe_indices):
        tile = saved_keyframes[k].resize((kw, kh), Image.Resampling.LANCZOS)
        tdraw = ImageDraw.Draw(tile)
        if i == final_panel_idx:
            for bname, col in audit_items:
                bx = orig_boxes[bname]
                sbx = [int(round(bx[0] * kx)), int(round(bx[1] * ky)), int(round(bx[2] * kx)), int(round(bx[3] * ky))]
                tdraw.rectangle(sbx, outline=col, width=2)
            lbl = f"F{k:03d} [BOX-AUDIT]"
        else:
            lbl = f"F{k:03d}"
        tdraw.rectangle([6, 6, 6 + len(lbl) * 7 + 10, 24], fill=(20, 26, 36))
        tdraw.text((11, 9), lbl, fill=(255, 255, 255))
        sheet.paste(tile, ((i % 4) * kw, (i // 4) * kh))

    sheet_path = os.path.join(work_dir, "gif_keyframes_contact_sheet.png")
    sheet.save(sheet_path)

    abs_gif = os.path.abspath(out_gif_path)
    abs_sheet = os.path.abspath(sheet_path)
    summary = {
        "status": "ok",
        "gif_path": abs_gif,
        "contact_sheet": abs_sheet,
        "size_kb": int(round(os.path.getsize(abs_gif) / 1024.0)),
        "source_size": [orig_w, orig_h],
        "output_size": [out_w, out_h],
        "frames": total_frames,
        "fps": fps,
        "card_count": len(cards),
        "has_banner": has_banner,
        "temp_files_written": 0,
        "elapsed_sec": round(time.perf_counter() - t0, 2),
        "bg_rgb": list(bg_rgb),
        "valleys": valleys,
        "boxes": {k: list(v) for k, v in orig_boxes.items()},
    }
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Adaptive multi-topology Bento poster to spotlight GIF converter.")
    parser.add_argument("--poster", required=True, help="Input 3:4 Bento poster image path")
    parser.add_argument("--out", required=True, help="Output .gif path")
    parser.add_argument("--workdir", default="artifacts/file_generation/ttl=63d/intermediate", help="Scratch directory for contact sheet")
    parser.add_argument("--width", type=int, default=576, help="Output GIF width (default 576)")
    parser.add_argument("--height", type=int, default=768, help="Output GIF height (default 768)")
    parser.add_argument("--diff-thresh", type=float, default=13.5, help="Background Euclidean RGB threshold (default 13.5)")
    parser.add_argument("--boxes-json", default=None, help="Optional JSON string or file path overriding detected boxes")
    args = parser.parse_args()

    override = None
    if args.boxes_json:
        if os.path.isfile(args.boxes_json):
            with open(args.boxes_json, "r", encoding="utf-8") as jf:
                override = json.load(jf)
        else:
            override = json.loads(args.boxes_json)

    res = build_bento_gif(
        args.poster, args.out, args.workdir,
        out_w=args.width, out_h=args.height,
        diff_thresh=args.diff_thresh, boxes_override=override,
    )
    print(json.dumps(res, ensure_ascii=False))
