#!/usr/bin/env python3
"""Convert a 3:4 warm-cream 2x2 Bento infographic poster into a looping card-spotlight GIF."""

import argparse
import os
import subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def ease_out_cubic(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return 1.0 - (1.0 - t) ** 3


def ease_in_out_cubic(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return 4 * t * t * t if t < 0.5 else 1 - ((-2 * t + 2) ** 3) / 2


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
                        focus_weight: float, radius: int, frame_progress: float = 0.5):
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0

    scale = 1.0 + 0.026 * focus_weight
    nw, nh = int(round(bw * scale)), int(round(bh * scale))
    nx = int(round(cx - nw / 2.0))
    ny = int(round(cy - nh / 2.0 - 3.0 * focus_weight))
    nrad = int(round(radius * scale))

    if focus_weight > 0.02:
        pad = 22
        sh_img = Image.new("RGBA", (nw + pad * 2, nh + pad * 2), (0, 0, 0, 0))
        ImageDraw.Draw(sh_img).rounded_rectangle(
            [pad, pad + 5, pad + nw - 1, pad + nh + 4],
            radius=nrad,
            fill=(accent_rgb[0] // 2, accent_rgb[1] // 2, accent_rgb[2] // 2, int(42 * focus_weight)),
        )
        sh_img = sh_img.filter(ImageFilter.GaussianBlur(radius=9))
        canvas.alpha_composite(sh_img, (nx - pad, ny - pad))

    scaled_patch = patch.resize((nw, nh), Image.Resampling.LANCZOS) if (nw != bw or nh != bh) else patch.copy()

    if focus_weight > 0.35 and 0.1 < frame_progress < 0.9:
        sheen = Image.new("RGBA", (nw, nh), (0, 0, 0, 0))
        sweep_x = int(-nw * 0.4 + (nw * 1.8) * ((frame_progress - 0.1) / 0.8))
        poly = [(sweep_x - 45, 0), (sweep_x + 25, 0), (sweep_x - 55, nh), (sweep_x - 125, nh)]
        ImageDraw.Draw(sheen).polygon(poly, fill=(255, 255, 255, int(42 * focus_weight)))
        sheen = sheen.filter(ImageFilter.GaussianBlur(radius=8))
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
            width=4,
        )
        bdraw.rounded_rectangle(
            [nx, ny, nx + nw - 1, ny + nh - 1],
            radius=nrad,
            outline=(*accent_rgb, int(245 * focus_weight)),
            width=4,
        )
        canvas.alpha_composite(border_layer)


def detect_bento_boxes(arr: np.ndarray, bg_rgb: tuple):
    h, w, _ = arr.shape
    diff_map = np.linalg.norm(arr.astype(float) - np.array(bg_rgb, dtype=float), axis=2) > 9.0

    def find_box(x0, y0, x1, y1):
        sub = diff_map[y0:y1, x0:x1]
        ys, xs = np.where(sub)
        if len(xs) == 0:
            return (x0, y0, x1, y1)
        return (x0 + int(xs.min()), y0 + int(ys.min()), x0 + int(xs.max()) + 1, y0 + int(ys.max()) + 1)

    return {
        "header": find_box(int(w * 0.02), int(h * 0.02), int(w * 0.98), int(h * 0.09)),
        "hero":   find_box(int(w * 0.12), int(h * 0.09), int(w * 0.88), int(h * 0.23)),
        "title":  find_box(int(w * 0.06), int(h * 0.22), int(w * 0.94), int(h * 0.34)),
        "card1":  find_box(int(w * 0.02), int(h * 0.34), w // 2, int(h * 0.63)),
        "card2":  find_box(w // 2, int(h * 0.34), int(w * 0.98), int(h * 0.63)),
        "card3":  find_box(int(w * 0.02), int(h * 0.62), w // 2, int(h * 0.885)),
        "card4":  find_box(w // 2, int(h * 0.62), int(w * 0.98), int(h * 0.885)),
        "banner": find_box(int(w * 0.02), int(h * 0.885), int(w * 0.98), int(h * 0.98)),
    }


def build_bento_gif(poster_path: str, out_gif_path: str, work_dir: str, out_w: int = 576, out_h: int = 768):
    os.makedirs(work_dir, exist_ok=True)
    frames_dir = os.path.join(work_dir, "gif_frames")
    os.makedirs(frames_dir, exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(out_gif_path)), exist_ok=True)

    poster = Image.open(poster_path).convert("RGBA")
    w, h = poster.size
    arr = np.array(poster.convert("RGB"))
    bg_rgb = tuple(int(round(x)) for x in np.median(arr[4:20, int(w * 0.3):int(w * 0.7)], axis=(0, 1)))
    boxes = detect_bento_boxes(arr, bg_rgb)

    card_radius = max(14, int(round(w * 0.023)))
    banner_radius = max(12, int(round(w * 0.02)))

    hb = boxes["header"]
    eb = boxes["hero"]
    tb = boxes["title"]
    header_patch = poster.crop((0, max(0, hb[1] - 4), w, min(h, hb[3] + 4))).copy()
    hero_patch = poster.crop((max(0, eb[0] - 8), max(0, eb[1] - 6), min(w, eb[2] + 8), min(h, eb[3] + 6))).copy()
    title_patch = poster.crop((max(0, tb[0] - 8), max(0, tb[1] - 6), min(w, tb[2] + 8), min(h, tb[3] + 6))).copy()

    accents = [(59, 130, 246), (245, 158, 11), (16, 185, 129), (139, 92, 246)]
    cards = [
        {"box": boxes[f"card{i+1}"], "patch": crop_rounded_patch(poster, boxes[f"card{i+1}"], card_radius), "color": accents[i]}
        for i in range(4)
    ]
    banner_patch = crop_rounded_patch(poster, boxes["banner"], banner_radius)

    total_frames = 144
    keyframe_indices = [0, 14, 34, 56, 78, 100, 118, 140]
    saved_keyframes = {}

    grid_top_y = min(boxes["card1"][1], boxes["card2"][1]) - 8

    for f in range(total_frames):
        canvas = Image.new("RGBA", (w, h), (*bg_rgb, 255))
        if f < 24:
            t_head = ease_out_cubic(f / 8.0)
            t_hero = ease_out_cubic((f - 2) / 9.0)
            t_title = ease_out_cubic((f - 4) / 9.0)
            paste_with_alpha_offset(canvas, header_patch, 0, max(0, hb[1] - 4) - int(12 * (1 - t_head)), t_head)
            paste_with_alpha_offset(canvas, hero_patch, max(0, eb[0] - 8), max(0, eb[1] - 6) + int(16 * (1 - t_hero)), t_hero)
            paste_with_alpha_offset(canvas, title_patch, max(0, tb[0] - 8), max(0, tb[1] - 6) + int(16 * (1 - t_title)), t_title)

            for idx, c in enumerate(cards):
                tc = ease_out_cubic((f - (7 + idx * 2)) / 9.0)
                paste_with_alpha_offset(canvas, c["patch"], c["box"][0], c["box"][1] + int(20 * (1 - tc)), tc)

            tb_w = ease_out_cubic((f - 15) / 8.0)
            paste_with_alpha_offset(canvas, banner_patch, boxes["banner"][0], boxes["banner"][1] + int(16 * (1 - tb_w)), tb_w)

        elif f < 112:
            canvas.alpha_composite(poster)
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

            if wt > 0.01:
                veil = Image.new("RGBA", (w, h), (0, 0, 0, 0))
                ImageDraw.Draw(veil).rectangle([0, grid_top_y, w, h], fill=(*bg_rgb, int(72 * wt)))
                canvas.alpha_composite(veil)
                draw_spotlight_card(canvas, cards[active_idx]["patch"], cards[active_idx]["box"],
                                    cards[active_idx]["color"], wt, card_radius, prog)
        else:
            canvas.alpha_composite(poster)
            if f < 128:
                bf = f - 112
                bw_focus = ease_in_out_cubic((bf + 1) / 4.0) if bf < 4 else (
                    ease_in_out_cubic((16 - bf) / 4.0) if bf > 11 else 1.0
                )
                draw_spotlight_card(canvas, banner_patch, boxes["banner"], (245, 158, 11),
                                    bw_focus * 0.85, banner_radius, bf / 15.0)

        out_frame = canvas.convert("RGB").resize((out_w, out_h), Image.Resampling.LANCZOS)
        out_frame.save(os.path.join(frames_dir, f"frame_{f:03d}.png"))
        if f in keyframe_indices:
            saved_keyframes[f] = out_frame

    palette_path = os.path.join(work_dir, "gif_palette.png")
    subprocess.run([
        "ffmpeg", "-y", "-framerate", "16",
        "-i", os.path.join(frames_dir, "frame_%03d.png"),
        "-vf", "palettegen=stats_mode=full:max_colors=256",
        "-frames:v", "1", "-update", "1",
        palette_path,
    ], check=True)

    subprocess.run([
        "ffmpeg", "-y", "-framerate", "16",
        "-i", os.path.join(frames_dir, "frame_%03d.png"),
        "-i", palette_path,
        "-lavfi", "paletteuse=dither=sierra2_4a:diff_mode=rectangle",
        "-loop", "0",
        out_gif_path,
    ], check=True)

    kw, kh = out_w // 2, out_h // 2
    sheet = Image.new("RGB", (kw * 4, kh * 2), (255, 255, 255))
    for i, k in enumerate(keyframe_indices):
        sheet.paste(saved_keyframes[k].resize((kw, kh), Image.Resampling.LANCZOS), ((i % 4) * kw, (i // 4) * kh))
    sheet_path = os.path.join(work_dir, "gif_keyframes_contact_sheet.png")
    sheet.save(sheet_path)
    print("GIF:", os.path.abspath(out_gif_path))
    print("Contact sheet:", os.path.abspath(sheet_path))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--poster", required=True, help="Input 3:4 Bento poster image path")
    parser.add_argument("--out", required=True, help="Output .gif path")
    parser.add_argument("--workdir", default="artifacts/file_generation/ttl=63d/intermediate", help="Scratch directory")
    args = parser.parse_args()
    build_bento_gif(args.poster, args.out, args.workdir)
