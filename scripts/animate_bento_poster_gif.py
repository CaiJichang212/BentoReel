#!/usr/bin/env python3
"""Convert a 3:4 warm-cream 2x2 Bento infographic poster into a 9.0s looping card-spotlight GIF.
Upgrades:
1. Horizontal & vertical physical gutter valley scanning (`diff_thresh=13.5` + marginal density pruning) — eliminates
   subtitle drop-shadow bleed and inter-row overlap across arbitrary poster header/title heights.
2. 100% in-memory frame synthesis + single-pass FFmpeg `memoryview` rawvideo -> `split+palettegen+paletteuse` pipe —
   writes ZERO temporary PNG frames or palette files to disk.
3. Contact sheet automatically overlays detected box boundaries on Panel 0 (`[F000+BOX]`) for 1-glance visual verification
   and prints a single compact JSON summary line (zero per-frame log spam)."""

import argparse
import json
import os
import subprocess
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def ease_out_cubic(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return 1.0 - (1.0 - t) ** 3


def ease_in_out_cubic(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return 4.0 * t * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 3) / 2.0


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
    canvas.alpha_composite(p, (int(round(x)), int(round(y))))


def draw_spotlight_card(canvas: Image.Image, patch: Image.Image, box: tuple, accent_rgb: tuple,
                        focus_weight: float, radius: int, frame_progress: float = 0.5, stroke_w: int = 4):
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
        canvas.alpha_composite(sh_img, (nx - pad, ny - pad))

    scaled_patch = patch.resize((nw, nh), Image.Resampling.LANCZOS) if (nw != bw or nh != bh) else patch.copy()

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
        _, _, _, card_a = scaled_patch.split()
        _, _, _, sheen_a = sheen.split()
        sheen.putalpha(Image.fromarray(np.minimum(np.array(card_a), np.array(sheen_a))))
        scaled_patch = Image.alpha_composite(scaled_patch, sheen)

    canvas.alpha_composite(scaled_patch, (nx, ny))

    if focus_weight > 0.02:
        border_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        bdraw = ImageDraw.Draw(border_layer)
        bdraw.rounded_rectangle(
            [nx - 2, ny - 2, nx + nw + 1, ny + nh + 1],
            radius=nrad + 2,
            outline=(*accent_rgb, int(85 * focus_weight)),
            width=stroke_w,
        )
        bdraw.rounded_rectangle(
            [nx, ny, nx + nw - 1, ny + nh - 1],
            radius=nrad,
            outline=(*accent_rgb, int(245 * focus_weight)),
            width=stroke_w,
        )
        canvas.alpha_composite(border_layer)


def _find_valley_center(profile_1d: np.ndarray, idx0: int, idx1: int, tol: float = 0.006) -> int:
    """Finds the median center of the widest/cleanest background gutter valley inside [idx0, idx1)."""
    idx0 = max(0, min(len(profile_1d) - 2, idx0))
    idx1 = max(idx0 + 1, min(len(profile_1d), idx1))
    sub = profile_1d[idx0:idx1]
    min_v = float(sub.min())
    quiet = np.where(sub <= min_v + tol)[0]
    if len(quiet) == 0:
        return idx0 + int(np.argmin(sub))
    # Pick longest contiguous quiet run so stray divider specks never bias the gutter centerline
    splits = np.where(np.diff(quiet) > 3)[0] + 1
    runs = np.split(quiet, splits)
    best_run = max(runs, key=len)
    return idx0 + int(round(float(np.median(best_run))))


def sample_poster_bg(arr: np.ndarray) -> tuple:
    """Samples median background RGB across top and side outer borders."""
    h, w, _ = arr.shape
    top_strip = arr[max(2, int(h * 0.003)):max(8, int(h * 0.014)), int(w * 0.22):int(w * 0.78)].reshape(-1, 3)
    left_strip = arr[int(h * 0.15):int(h * 0.85), max(1, int(w * 0.003)):max(5, int(w * 0.014))].reshape(-1, 3)
    right_strip = arr[int(h * 0.15):int(h * 0.85), min(w - 2, int(w * 0.986)):w - 1].reshape(-1, 3)
    samples = np.concatenate([top_strip, left_strip, right_strip], axis=0)
    return tuple(int(round(x)) for x in np.median(samples, axis=0))


def detect_bento_boxes(arr: np.ndarray, bg_rgb: tuple = None, diff_thresh: float = 13.5) -> tuple:
    """Dynamic Horizontal & Vertical Valley-Scanning Bento Detector:
    1. Rejects subtle drop-shadows (`diff_thresh=13.5`) that previously caused card1/2 to swallow subtitle shadows.
    2. Scans 5 horizontal transition zones + 1 vertical center zone for pure-background valleys (`active_px ~ 0`).
    3. Measures tight bounding boxes inside strictly isolated gutter cells using marginal density pruning."""
    if bg_rgb is None:
        bg_rgb = sample_poster_bg(arr)
    h, w, _ = arr.shape
    diff_map = np.linalg.norm(arr.astype(np.float32) - np.array(bg_rgb, dtype=np.float32), axis=2) > diff_thresh

    x_scan0, x_scan1 = int(w * 0.03), int(w * 0.97)
    row_act = diff_map[:, x_scan0:x_scan1].mean(axis=1)

    gy_head_hero = _find_valley_center(row_act, int(h * 0.055), int(h * 0.145))
    gy_hero_title = _find_valley_center(row_act, max(gy_head_hero + int(h * 0.05), int(h * 0.165)), int(h * 0.285))
    gy_title_row1 = _find_valley_center(row_act, max(gy_hero_title + int(h * 0.05), int(h * 0.29)), int(h * 0.43))
    gy_row1_row2 = _find_valley_center(row_act, int(h * 0.56), int(h * 0.70))
    gy_row2_banner = _find_valley_center(row_act, int(h * 0.825), int(h * 0.935))

    col_act = diff_map[gy_title_row1:gy_row2_banner, :].mean(axis=0)
    gx_mid = _find_valley_center(col_act, int(w * 0.44), int(w * 0.56))

    def find_tight_box(x0: int, y0: int, x1: int, y1: int, min_density: float = 0.018) -> tuple:
        sub = diff_map[y0:y1, x0:x1]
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

    margin_x = int(w * 0.015)
    margin_top = int(h * 0.012)
    margin_bot = int(h * 0.988)

    boxes = {
        "header": find_tight_box(margin_x, margin_top, w - margin_x, gy_head_hero, min_density=0.004),
        "hero":   find_tight_box(int(w * 0.08), gy_head_hero, int(w * 0.92), gy_hero_title, min_density=0.004),
        "title":  find_tight_box(int(w * 0.04), gy_hero_title, int(w * 0.96), gy_title_row1, min_density=0.004),
        "card1":  find_tight_box(margin_x, gy_title_row1, gx_mid, gy_row1_row2, min_density=0.020),
        "card2":  find_tight_box(gx_mid, gy_title_row1, w - margin_x, gy_row1_row2, min_density=0.020),
        "card3":  find_tight_box(margin_x, gy_row1_row2, gx_mid, gy_row2_banner, min_density=0.020),
        "card4":  find_tight_box(gx_mid, gy_row1_row2, w - margin_x, gy_row2_banner, min_density=0.020),
        "banner": find_tight_box(margin_x, gy_row2_banner, w - margin_x, margin_bot, min_density=0.015),
    }
    valleys = {
        "gy_head_hero": gy_head_hero,
        "gy_hero_title": gy_hero_title,
        "gy_title_row1": gy_title_row1,
        "gy_row1_row2": gy_row1_row2,
        "gy_row2_banner": gy_row2_banner,
        "gx_mid": gx_mid,
    }
    return boxes, valleys


def _scale_box(box: tuple, sx: float, sy: float, max_w: int, max_h: int) -> tuple:
    return (
        max(0, int(round(box[0] * sx))),
        max(0, int(round(box[1] * sy))),
        min(max_w, max(1, int(round(box[2] * sx)))),
        min(max_h, max(1, int(round(box[3] * sy)))),
    )


def build_bento_gif(poster_path: str, out_gif_path: str, work_dir: str,
                    out_w: int = 576, out_h: int = 768, fps: int = 16,
                    diff_thresh: float = 13.5, boxes_override: dict = None) -> dict:
    """Synthesizes 144-frame looping Bento spotlight GIF entirely in memory and pipes raw RGB24 frames straight
    into FFmpeg single-graph `split+palettegen+paletteuse` (zero temporary PNGs on disk)."""
    t0 = time.perf_counter()
    os.makedirs(work_dir, exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(out_gif_path)), exist_ok=True)

    orig_poster = Image.open(poster_path).convert("RGBA")
    orig_w, orig_h = orig_poster.size
    orig_arr = np.array(orig_poster.convert("RGB"))
    bg_rgb = sample_poster_bg(orig_arr)

    if boxes_override:
        orig_boxes = {k: tuple(v) for k, v in boxes_override.items()}
        valleys = {"override": True}
    else:
        orig_boxes, valleys = detect_bento_boxes(orig_arr, bg_rgb=bg_rgb, diff_thresh=diff_thresh)

    # Work at 1.5x output supersampling (864x1152) when source is 2K: preserves razor-sharp subpixel 1.026x zoom
    # while cutting per-frame composite area by 75% vs 2K.
    ss_w, ss_h = min(orig_w, int(round(out_w * 1.5))), min(orig_h, int(round(out_h * 1.5)))
    if (ss_w, ss_h) != (orig_w, orig_h):
        poster = orig_poster.resize((ss_w, ss_h), Image.Resampling.LANCZOS)
        sx, sy = ss_w / float(orig_w), ss_h / float(orig_h)
        boxes = {k: _scale_box(v, sx, sy, ss_w, ss_h) for k, v in orig_boxes.items()}
    else:
        poster = orig_poster
        boxes = orig_boxes
    w, h = poster.size

    card_radius = max(12, int(round(w * 0.023)))
    banner_radius = max(10, int(round(w * 0.020)))
    stroke_w = max(3, int(round(w / 220.0)))

    hb, eb, tb = boxes["header"], boxes["hero"], boxes["title"]
    header_patch = poster.crop((0, max(0, hb[1] - 3), w, min(h, hb[3] + 3))).copy()
    hero_patch = poster.crop((max(0, eb[0] - 6), max(0, eb[1] - 4), min(w, eb[2] + 6), min(h, eb[3] + 4))).copy()
    title_patch = poster.crop((max(0, tb[0] - 6), max(0, tb[1] - 4), min(w, tb[2] + 6), min(h, tb[3] + 4))).copy()

    accents = [(59, 130, 246), (245, 158, 11), (16, 185, 129), (139, 92, 246)]
    cards = [
        {
            "box": boxes[f"card{i+1}"],
            "patch": crop_rounded_patch(poster, boxes[f"card{i+1}"], card_radius),
            "color": accents[i],
        }
        for i in range(4)
    ]
    banner_patch = crop_rounded_patch(poster, boxes["banner"], banner_radius)

    grid_top_y = max(0, min(boxes["card1"][1], boxes["card2"][1]) - 6)
    full_veil_overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(full_veil_overlay).rectangle([0, grid_top_y, w, h], fill=(*bg_rgb, 72))
    poster_full_veiled = Image.alpha_composite(poster, full_veil_overlay)

    total_frames = 144
    keyframe_indices = [0, 14, 34, 56, 78, 100, 118, 140]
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
            if f < 24:
                canvas = Image.new("RGBA", (w, h), (*bg_rgb, 255))
                t_head = ease_out_cubic(f / 8.0)
                t_hero = ease_out_cubic((f - 2) / 9.0)
                t_title = ease_out_cubic((f - 4) / 9.0)
                paste_with_alpha_offset(canvas, header_patch, 0, max(0, hb[1] - 3) - int(10 * (1 - t_head)), t_head)
                paste_with_alpha_offset(canvas, hero_patch, max(0, eb[0] - 6), max(0, eb[1] - 4) + int(14 * (1 - t_hero)), t_hero)
                paste_with_alpha_offset(canvas, title_patch, max(0, tb[0] - 6), max(0, tb[1] - 4) + int(14 * (1 - t_title)), t_title)

                for idx, c in enumerate(cards):
                    tc = ease_out_cubic((f - (7 + idx * 2)) / 9.0)
                    paste_with_alpha_offset(canvas, c["patch"], c["box"][0], c["box"][1] + int(16 * (1 - tc)), tc)

                tb_w = ease_out_cubic((f - 15) / 8.0)
                paste_with_alpha_offset(canvas, banner_patch, boxes["banner"][0], boxes["banner"][1] + int(14 * (1 - tb_w)), tb_w)

            elif f < 112:
                rel = f - 24
                active_idx = min(3, rel // 22)
                in_slot = rel - active_idx * 22
                prog = in_slot / 21.0
                if in_slot < 4:
                    wt = ease_in_out_cubic((in_slot + 1) / 4.0)
                elif in_slot > 17:
                    wt = ease_in_out_cubic((22 - in_slot) / 4.0)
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
                    draw_spotlight_card(
                        canvas, cards[active_idx]["patch"], cards[active_idx]["box"],
                        cards[active_idx]["color"], wt, card_radius, prog, stroke_w=stroke_w
                    )
            else:
                canvas = poster.copy()
                if f < 128:
                    bf = f - 112
                    bw_focus = ease_in_out_cubic((bf + 1) / 4.0) if bf < 4 else (
                        ease_in_out_cubic((16 - bf) / 4.0) if bf > 11 else 1.0
                    )
                    draw_spotlight_card(
                        canvas, banner_patch, boxes["banner"], (245, 158, 11),
                        bw_focus * 0.85, banner_radius, bf / 15.0, stroke_w=stroke_w
                    )

            out_frame = canvas.convert("RGB").resize((out_w, out_h), Image.Resampling.LANCZOS)
            rgb_bytes = np.ascontiguousarray(np.array(out_frame, dtype=np.uint8))
            proc.stdin.write(memoryview(rgb_bytes))
            if f in keyframe_indices:
                saved_keyframes[f] = out_frame
    finally:
        if proc.stdin:
            proc.stdin.close()

    err = proc.stderr.read()
    if proc.wait() != 0:
        raise RuntimeError(err.decode("utf-8", errors="replace"))

    # Build 4x2 audit contact sheet; overlay detected bounding-box verification lines onto Panel 7 (clean full frame F140)
    kw, kh = out_w // 2, out_h // 2
    sheet = Image.new("RGB", (kw * 4, kh * 2), (255, 255, 255))
    kx, ky = kw / float(orig_w), kh / float(orig_h)
    audit_colors = {
        "card1": (59, 130, 246),
        "card2": (245, 158, 11),
        "card3": (16, 185, 129),
        "card4": (139, 92, 246),
        "banner": (225, 62, 138),
        "title": (100, 116, 139),
    }

    for i, k in enumerate(keyframe_indices):
        tile = saved_keyframes[k].resize((kw, kh), Image.Resampling.LANCZOS)
        tdraw = ImageDraw.Draw(tile)
        if k == 140:
            for bname, col in audit_colors.items():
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
        "temp_files_written": 0,
        "elapsed_sec": round(time.perf_counter() - t0, 2),
        "bg_rgb": list(bg_rgb),
        "valleys": valleys,
        "boxes": {k: list(v) for k, v in orig_boxes.items()},
    }
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="In-memory valley-scanning Bento poster to spotlight GIF converter.")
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
