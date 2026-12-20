#!/usr/bin/env python3
"""1080p Full-HD rendering, containment-checked Bento UI layout, audio pause alignment, and zero-copy FFmpeg encoder."""

import os
import subprocess
import wave
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

DEFAULT_W, DEFAULT_H = 1920, 1080

FONT_REG_PATH = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
FONT_BOLD_PATH = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
FONT_MONO_PATH = "/usr/share/fonts/truetype/liberation2/LiberationMono-Bold.ttf"

# Recommended TTS persona preset for consistent single-speaker passionate tech-geek voiceover
GEEK_TTS_STYLE = (
    "Passionate, articulate Chinese tech geek sharing hands-on discoveries with peers, "
    "fluent natural conversational flow, brisk clear articulation, consistent warm timbre throughout"
)

PALETTE = {
    "bg_cream": (247, 246, 242),
    "ink_dark": (28, 35, 49),
    "ink_body": (62, 72, 88),
    "ink_muted": (118, 128, 143),
    "white": (255, 255, 255),
    "dark_ide": (30, 36, 48),
    "gray_bg": (237, 238, 240),
    "gray_bd": (203, 210, 219),
    "blue": ((233, 243, 252), (59, 130, 246), (29, 78, 216)),
    "amber": ((253, 243, 224), (245, 158, 11), (180, 83, 9)),
    "green": ((232, 247, 238), (16, 185, 129), (4, 120, 87)),
    "purple": ((242, 237, 252), (139, 92, 246), (109, 40, 217)),
    "red": ((254, 236, 236), (239, 68, 68), (185, 28, 28)),
}


def get_sc_font(size: int, bold: bool = True, mono: bool = False) -> ImageFont.FreeTypeFont:
    """Loads Noto Sans CJK SC (Simplified Chinese index=2) or LiberationMono-Bold."""
    if mono:
        return ImageFont.truetype(FONT_MONO_PATH, size)
    path = FONT_BOLD_PATH if bold else FONT_REG_PATH
    return ImageFont.truetype(path, size, index=2)


def load_1080p_fonts() -> dict:
    """Crisp typography scale calibrated for 1920x1080 Full-HD video readability."""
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


def assert_inside(child_box: list, parent_box: list, pad: int = 8, label: str = "element"):
    """Raises ValueError immediately if child_box overflows parent_box (prevents inner-box overflow defects)."""
    cx0, cy0, cx1, cy1 = child_box
    px0, py0, px1, py1 = parent_box
    if cx0 < px0 + pad or cy0 < py0 + pad or cx1 > px1 - pad or cy1 > py1 - pad:
        raise ValueError(
            f"Layout overflow on {label}: child {child_box} exceeds parent {parent_box} (required inner pad={pad}px)"
        )


def analyze_wav_pauses(wav_path: str, rms_thresh: float = 0.015, min_pause_sec: float = 0.18):
    """Returns (duration_sec, list of (pause_start, pause_end, pause_mid)) in seconds."""
    with wave.open(wav_path, "rb") as wf:
        sr = wf.getframerate()
        nf = wf.getnframes()
        samples = np.frombuffer(wf.readframes(nf), dtype=np.int16).astype(np.float32) / 32768.0
    dur = nf / sr
    win = int(sr * 0.05)
    n_win = len(samples) // win
    rms = np.sqrt(np.mean(samples[:n_win * win].reshape(n_win, win) ** 2, axis=1))
    silent = rms < rms_thresh
    pauses = []
    i = 0
    while i < n_win:
        if silent[i]:
            j = i
            while j < n_win and silent[j]:
                j += 1
            t0, t1 = i * 0.05, j * 0.05
            if (t1 - t0) >= min_pause_sec and t0 > 0.3 and t1 < dur - 0.2:
                pauses.append((round(t0, 2), round(t1, 2), round((t0 + t1) / 2, 2)))
            i = j
        else:
            i += 1
    return round(dur, 2), pauses


def split_unified_wav_chapters(wav_path: str, n_chapters: int, approx_ratios: list = None, tail_pad: float = 1.2) -> tuple:
    """Anchors chapter boundaries inside a single-pass unified WAV using longest pauses (or approx_ratios guidance)
    and appends tail_pad silence so speaker timbre stays 100% identical across all chapters."""
    dur, pauses = analyze_wav_pauses(wav_path, min_pause_sec=0.20)
    if n_chapters <= 1:
        bounds = [0.0, dur + tail_pad]
    elif approx_ratios and len(approx_ratios) == n_chapters:
        cum = np.cumsum(approx_ratios) / np.sum(approx_ratios)
        targets = [dur * r for r in cum[:-1]]
        mids = [0.0]
        for tgt in targets:
            best = min(pauses, key=lambda p: abs(p[2] - tgt) - 0.4 * (p[1] - p[0])) if pauses else (tgt, tgt, tgt)
            mids.append(best[2])
        mids.append(dur + tail_pad)
        bounds = mids
    else:
        ranked = sorted(pauses, key=lambda p: (p[1] - p[0]), reverse=True)[: n_chapters - 1]
        mids = sorted(p[2] for p in ranked)
        bounds = [0.0] + mids + [dur + tail_pad]

    # Pad trailing silence onto unified WAV copy
    padded_path = wav_path.replace(".wav", "_padded.wav")
    with wave.open(wav_path, "rb") as wf:
        sr = wf.getframerate()
        samples = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
    padded = np.concatenate([samples, np.zeros(int(round(tail_pad * sr)), dtype=np.int16)])
    with wave.open(padded_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(padded.tobytes())
    return padded_path, bounds[-1], [(bounds[i], bounds[i + 1]) for i in range(len(bounds) - 1)]


def concat_chapter_wavs(chapters: list, out_wav_path: str, expected_sr: int = 24000) -> float:
    """Fallback combiner when scripts exceed single-call duration (>4.5 min); keeps identical voice/style."""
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


def draw_card(img: Image.Image, box: list, fill: tuple, border_color=None,
              border_width: int = 2, radius: int = 24, shadow: bool = False,
              active: bool = True, highlight: bool = False, parent_box: list = None, pad_in_parent: int = 12):
    """Draws a rounded card. Never hide inactive sibling cards as empty placeholders: render full content
    on all sibling cards and pass active=True on the currently explained card (thick accent border + glow)
    and active=False on unselected cards (thin subtle border, no glow)."""
    if parent_box is not None:
        assert_inside(box, parent_box, pad=pad_in_parent, label="card")
    x0, y0, x1, y1 = box
    is_glow = highlight or (active and border_color is not None and border_width >= 3)
    if shadow or is_glow:
        pad = 28
        sh = Image.new("RGBA", (x1 - x0 + pad * 2, y1 - y0 + pad * 2), (0, 0, 0, 0))
        alpha = 48 if is_glow else 18
        scol = (*border_color[:3], alpha) if (is_glow and border_color) else (20, 28, 40, alpha)
        ImageDraw.Draw(sh).rounded_rectangle([pad, pad + 6, pad + (x1 - x0), pad + (y1 - y0) + 6], radius=radius, fill=scol)
        sh = sh.filter(ImageFilter.GaussianBlur(radius=12 if is_glow else 8))
        img.alpha_composite(sh, (x0 - pad, y0 - pad))

    eff_bd = border_color if active else PALETTE["gray_bd"]
    eff_bw = (max(4, border_width) if highlight else border_width) if active else 2
    ImageDraw.Draw(img).rounded_rectangle(box, radius=radius, fill=fill,
                                          outline=eff_bd, width=eff_bw if eff_bd else 0)


def apply_inactive_veil(img: Image.Image, box: list, radius: int = 24, alpha: int = 62):
    """Applies a light warm-cream softening veil over an unselected card AFTER its full content is drawn,
    keeping all text clearly readable while making the active highlighted card stand out."""
    x0, y0, x1, y1 = box
    veil = Image.new("RGBA", (x1 - x0, y1 - y0), (0, 0, 0, 0))
    ImageDraw.Draw(veil).rounded_rectangle([0, 0, x1 - x0 - 1, y1 - y0 - 1],
                                           radius=radius, fill=(*PALETTE["bg_cream"], alpha))
    img.alpha_composite(veil, (x0, y0))


def measure_pill(draw: ImageDraw.ImageDraw, txt: str, font, pad_x: int = 18, pad_y: int = 9) -> tuple:
    bb = draw.textbbox((0, 0), txt, font=font)
    return (bb[2] - bb[0]) + pad_x * 2, (bb[3] - bb[1]) + pad_y * 2, bb


def draw_pill(draw: ImageDraw.ImageDraw, x: int, cy: int, txt: str, font, bg: tuple, fg: tuple,
              pad_x: int = 18, pad_y: int = 9, border=None, parent_box: list = None, pad_in_parent: int = 10) -> int:
    pw, ph, bb = measure_pill(draw, txt, font, pad_x=pad_x, pad_y=pad_y)
    y0 = int(round(cy - ph / 2))
    pbox = [x, y0, x + pw, y0 + ph]
    if parent_box is not None:
        assert_inside(pbox, parent_box, pad=pad_in_parent, label=f"pill({txt})")
    draw.rounded_rectangle(pbox, radius=ph // 2, fill=bg, outline=border, width=2 if border else 0)
    draw.text((x + pad_x - bb[0], y0 + pad_y - bb[1]), txt, font=font, fill=fg)
    return pw


def draw_pill_right(draw: ImageDraw.ImageDraw, right_x: int, cy: int, txt: str, font, bg: tuple, fg: tuple,
                    pad_x: int = 18, pad_y: int = 9, border=None, parent_box: list = None, pad_in_parent: int = 10) -> int:
    """Right-anchored pill so badges on the right side of a card never overflow card borders."""
    pw, _, _ = measure_pill(draw, txt, font, pad_x=pad_x, pad_y=pad_y)
    return draw_pill(draw, right_x - pw, cy, txt, font, bg, fg,
                     pad_x=pad_x, pad_y=pad_y, border=border, parent_box=parent_box, pad_in_parent=pad_in_parent)


def draw_pill_flow(draw: ImageDraw.ImageDraw, parent_box: list, pills: list, font, start_y: int,
                   pad_x_inner: int = 24, pill_pad_x: int = 16, pill_pad_y: int = 8,
                   gap_x: int = 12, gap_y: int = 12) -> int:
    """Flex-wrap horizontal pill layout inside parent_box. Automatically wraps pills onto the next line
    before reaching parent_box's right border and asserts strict containment.
    Each item in `pills` is (text, bg_color, fg_color, border_color_or_None). Returns bottom Y after last row."""
    px0, _, px1, _ = parent_box
    max_right = px1 - pad_x_inner
    cx = px0 + pad_x_inner
    top_y = start_y
    row_h = 0

    for txt, bg, fg, bd in pills:
        pw, ph, _ = measure_pill(draw, txt, font, pad_x=pill_pad_x, pad_y=pill_pad_y)
        if cx > px0 + pad_x_inner and (cx + pw) > max_right:
            cx = px0 + pad_x_inner
            top_y += row_h + gap_y
            row_h = 0
        cy = top_y + ph // 2
        draw_pill(draw, cx, cy, txt, font, bg, fg, pad_x=pill_pad_x, pad_y=pill_pad_y,
                  border=bd, parent_box=parent_box, pad_in_parent=8)
        cx += pw + gap_x
        row_h = max(row_h, ph)

    return top_y + row_h


def draw_wrapped(draw: ImageDraw.ImageDraw, x: int, y: int, txt: str, font, fill: tuple,
                 max_w: int, line_gap: int = 10, parent_box: list = None, pad_bottom: int = 10) -> int:
    lines, cur = [], ""
    for ch in txt:
        bb = draw.textbbox((0, 0), cur + ch, font=font)
        if (bb[2] - bb[0]) > max_w and cur:
            lines.append(cur)
            cur = ch
        else:
            cur += ch
    if cur:
        lines.append(cur)
    cy = y
    for ln in lines:
        bb = draw.textbbox((0, 0), ln, font=font)
        lh = bb[3] - bb[1]
        if parent_box is not None and (cy + lh) > (parent_box[3] - pad_bottom):
            raise ValueError(f"Wrapped text '{ln}' overflows bottom of parent_box {parent_box}")
        draw.text((x - bb[0], cy - bb[1]), ln, font=font, fill=fill)
        cy += lh + line_gap
    return cy


def bake_subtitle_bar(base_rgb_arr: np.ndarray, sub_txt: str, sub_font=None, sub_y: int = None) -> np.ndarray:
    h, w, _ = base_rgb_arr.shape
    if not sub_txt:
        return base_rgb_arr.copy()
    if sub_font is None:
        sub_font = get_sc_font(32 if h >= 1080 else 22, bold=True)
    if sub_y is None:
        sub_y = int(round(h * 0.89))
    img = Image.fromarray(base_rgb_arr).convert("RGBA")
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    bb = od.textbbox((0, 0), sub_txt, font=sub_font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    pad_x = 38 if h >= 1080 else 26
    pad_y = 16 if h >= 1080 else 11
    pw, ph = min(w - 120, tw + pad_x * 2), th + pad_y * 2
    sx0 = (w - pw) // 2
    od.rounded_rectangle([sx0, sub_y + 4, sx0 + pw, sub_y + ph + 4], radius=ph // 2, fill=(15, 20, 30, 48))
    od.rounded_rectangle([sx0, sub_y, sx0 + pw, sub_y + ph], radius=ph // 2, fill=(24, 30, 42, 236))
    od.text(((w - tw) // 2 - bb[0], sub_y + pad_y - bb[1]), sub_txt, font=sub_font, fill=(255, 255, 255, 255))
    return np.array(Image.alpha_composite(img, overlay).convert("RGB"))


def save_video_contact_sheet(segments: list, chapters: list, total_dur: float, out_png_path: str, sample_count: int = 6):
    idxs = np.linspace(0, len(segments) - 1, sample_count, dtype=int)
    h, w, _ = segments[0]["baked"].shape
    bar_h = 10 if h >= 1080 else 7
    kw, kh = 640, 360
    cols = 3
    rows = (sample_count + cols - 1) // cols
    sheet = Image.new("RGB", (kw * cols, kh * rows), (255, 255, 255))
    for i, sidx in enumerate(idxs):
        arr = segments[sidx]["baked"].copy()
        prog_x = int(w * ((segments[sidx]["g0"] + 0.5) / total_dur))
        arr[h - bar_h:h, :] = (226, 224, 218)
        arr[h - bar_h:h, :prog_x] = chapters[segments[sidx]["ch_idx"]]["accent"]
        sheet.paste(Image.fromarray(arr).resize((kw, kh), Image.Resampling.LANCZOS), ((i % cols) * kw, (i // cols) * kh))
    os.makedirs(os.path.dirname(os.path.abspath(out_png_path)), exist_ok=True)
    sheet.save(out_png_path)
    return os.path.abspath(out_png_path)


def encode_segments_to_mp4(segments: list, chapters: list, full_wav_path: str, out_mp4_path: str,
                           total_dur: float, fps: int = 24, trans_dur: float = 0.35, crf: int = 18):
    """Zero-copy 1080p FFmpeg rawvideo pipe encoder: streams top (h - bar_h) rows directly from pre-baked
    C-contiguous memoryviews without copying 6MB frames on steady holds, updating only the bottom progress strip."""
    h, w, _ = segments[0]["baked"].shape
    bar_h = 10 if h >= 1080 else 7
    total_frames = int(round(total_dur * fps))
    os.makedirs(os.path.dirname(os.path.abspath(out_mp4_path)), exist_ok=True)

    cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{w}x{h}", "-r", str(fps), "-i", "-",
        "-i", full_wav_path,
        "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", str(crf), "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest",
        out_mp4_path,
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    seg_ptr = 0
    tick_xs = [int(round(w * (ch["start"] / total_dur))) for ch in chapters[1:]]
    bar_buf = np.empty((bar_h, w, 3), dtype=np.uint8)

    for seg in segments:
        if not seg["baked"].flags["C_CONTIGUOUS"]:
            seg["baked"] = np.ascontiguousarray(seg["baked"])
        seg["_top_mv"] = memoryview(seg["baked"][:h - bar_h])

    for f in range(total_frames):
        t = f / fps
        while seg_ptr < len(segments) - 1 and t >= segments[seg_ptr]["g1"]:
            seg_ptr += 1
        seg = segments[seg_ptr]
        dt = t - seg["g0"]

        prog_x = min(w, max(1, int(round(w * (t / total_dur)))))
        bar_buf[:] = (224, 222, 216)
        bar_buf[:, :prog_x] = chapters[seg["ch_idx"]]["accent"]
        for tx in tick_xs:
            bar_buf[:, max(0, tx - 2):min(w, tx + 2)] = (255, 255, 255)

        is_trans = (
            seg_ptr > 0
            and dt < trans_dur
            and (segments[seg_ptr - 1]["ch_idx"], segments[seg_ptr - 1]["vstep"]) != (seg["ch_idx"], seg["vstep"])
        )
        if is_trans:
            prev_top = segments[seg_ptr - 1]["baked"][:h - bar_h]
            curr_top = seg["baked"][:h - bar_h]
            eased = 1.0 - (1.0 - (dt / trans_dur)) ** 3
            top_blend = (prev_top.astype(np.float32) * (1.0 - eased) + curr_top.astype(np.float32) * eased).astype(np.uint8)
            proc.stdin.write(memoryview(top_blend))
        else:
            proc.stdin.write(seg["_top_mv"])

        proc.stdin.write(memoryview(bar_buf))

    proc.stdin.close()
    err = proc.stderr.read()
    if proc.wait() != 0:
        raise RuntimeError(err.decode("utf-8", errors="replace"))
    return os.path.abspath(out_mp4_path)
