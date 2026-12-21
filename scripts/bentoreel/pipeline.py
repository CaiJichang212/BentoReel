"""Two-tier stage/subtitle cache, contact sheet generator, zero-copy FFmpeg encoder, and end-to-end build pipeline."""

import os
import subprocess
import time
import numpy as np
from PIL import Image, ImageDraw

from .theme import (
    PALETTE,
    get_sc_font,
    assert_safe_glyphs,
    ease_out_cubic,
    format_mmss,
    normalize_accent,
)
from .components import tokenize_mixed_cjk
from .audio import (
    validate_beats,
    validate_tts_wav,
    align_beats_with_pauses,
    export_timeline_meta,
)


def bake_subtitle_bar(base_rgb_arr: np.ndarray, sub_txt: str, sub_font=None, sub_y: int = None) -> np.ndarray:
    """Localized bottom-strip subtitle compositor with auto font-stepdown, balanced 2-line CJK/ASCII wrap,
    and strict progress-bar clearance (never touches the bottom `bar_h` pixels)."""
    out = base_rgb_arr.copy()
    if not sub_txt or not sub_txt.strip():
        return out
    h, w, _ = out.shape
    bar_h = 10 if h >= 1080 else 7
    max_pill_w = w - (100 if h >= 1080 else 60)
    pad_x = 38 if h >= 1080 else 26
    pad_y = 16 if h >= 1080 else 11
    max_text_w = max_pill_w - pad_x * 2

    if sub_font is None:
        sub_font = get_sc_font(32 if h >= 1080 else 22, bold=True)
    if sub_y is None:
        sub_y = int(round(h * 0.89))

    assert_safe_glyphs(sub_txt, label="subtitle", font=sub_font)

    measure_draw = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    cur_font = sub_font
    bb = measure_draw.textbbox((0, 0), sub_txt, font=cur_font)
    tw = bb[2] - bb[0]

    # Step font size down if single-line text exceeds max_text_w
    cur_size = getattr(cur_font, "size", 32 if h >= 1080 else 22)
    step_sizes = (28, 24) if h >= 1080 else (20, 18)
    if tw > max_text_w:
        for sz in step_sizes:
            if sz < cur_size:
                cur_font = get_sc_font(sz, bold=True)
                cur_size = sz
                bb = measure_draw.textbbox((0, 0), sub_txt, font=cur_font)
                tw = bb[2] - bb[0]
                if tw <= max_text_w:
                    break

    # If still wider than max_text_w, split tokens into 2 balanced centered lines
    if tw > max_text_w:
        tokens = [tok for tok in tokenize_mixed_cjk(sub_txt) if tok != "\n"]
        best_pair = None
        best_score = None
        if len(tokens) >= 2:
            for k in range(1, len(tokens)):
                l1 = "".join(tokens[:k]).strip()
                l2 = "".join(tokens[k:]).strip()
                if not l1 or not l2:
                    continue
                b1 = measure_draw.textbbox((0, 0), l1, font=cur_font)
                b2 = measure_draw.textbbox((0, 0), l2, font=cur_font)
                w1, w2 = b1[2] - b1[0], b2[2] - b2[0]
                overflow = max(0, max(w1, w2) - max_text_w)
                score = (overflow, abs(w1 - w2), max(w1, w2))
                if best_score is None or score < best_score:
                    best_score = score
                    best_pair = [l1, l2]
        lines = best_pair if best_pair is not None else [sub_txt]
    else:
        lines = [sub_txt]

    line_gap = 8 if h >= 1080 else 6
    bbs = [measure_draw.textbbox((0, 0), ln, font=cur_font) for ln in lines]
    widths = [b[2] - b[0] for b in bbs]
    heights = [b[3] - b[1] for b in bbs]
    tw_max = max(widths)
    th_total = sum(heights) + line_gap * (len(lines) - 1)
    pw = min(max_pill_w, tw_max + pad_x * 2)
    ph = th_total + pad_y * 2

    # Reverse-anchor bottom of pill strictly above progress bar
    max_bottom = h - bar_h - (14 if h >= 1080 else 8)
    pill_y0 = sub_y
    if pill_y0 + ph + 4 > max_bottom:
        pill_y0 = max(0, max_bottom - ph - 4)

    # Dynamically slice local strip strictly above the bottom bar_h pixels
    strip_y0 = max(0, pill_y0 - 6)
    strip_y1 = min(h - bar_h, pill_y0 + ph + 8)
    strip_h = strip_y1 - strip_y0
    if strip_h <= 0:
        return np.ascontiguousarray(out)

    strip_rgba = Image.fromarray(out[strip_y0:strip_y1, :]).convert("RGBA")
    overlay = Image.new("RGBA", (w, strip_h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)

    sx0 = (w - pw) // 2
    rel_y = pill_y0 - strip_y0
    rad = (ph // 2) if len(lines) == 1 else min(ph // 2, 28 if h >= 1080 else 20)

    od.rounded_rectangle([sx0, rel_y + 4, sx0 + pw, rel_y + ph + 4], radius=rad, fill=(15, 20, 30, 48))
    od.rounded_rectangle([sx0, rel_y, sx0 + pw, rel_y + ph], radius=rad, fill=(24, 30, 42, 236))

    cy_txt = rel_y + pad_y
    for idx, ln in enumerate(lines):
        b = bbs[idx]
        lw = b[2] - b[0]
        lh = b[3] - b[1]
        od.text(((w - lw) // 2 - b[0], cy_txt - b[1]), ln, font=cur_font, fill=(255, 255, 255, 255))
        cy_txt += lh + line_gap

    out[strip_y0:strip_y1, :] = np.array(Image.alpha_composite(strip_rgba, overlay).convert("RGB"))
    return np.ascontiguousarray(out)


def bake_segments_two_tier(segments: list, render_stage_fn, sub_font=None, sub_y: int = None) -> dict:
    """Two-tier deduplicating baker:
    - Tier 1 (`stage_cache`): calls `render_stage_fn(ch_idx, vstep)` ONLY once per unique `(ch_idx, vstep)`.
    - Tier 2 (`sub_cache`): applies localized bottom-strip `bake_subtitle_bar` per unique `(ch_idx, vstep, sub)`.
    Populates `seg["stage_rgb"]` and `seg["baked"]` in-place and returns cache efficiency metrics."""
    t0 = time.perf_counter()
    eff_sub_font = sub_font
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

        if eff_sub_font is None:
            eff_sub_font = get_sc_font(32 if seg["stage_rgb"].shape[0] >= 1080 else 22, bold=True)

        b_key = (seg["ch_idx"], seg["vstep"], seg.get("sub", ""))
        if b_key not in baked_cache:
            baked_cache[b_key] = bake_subtitle_bar(stage_cache[s_key], seg.get("sub", ""), sub_font=eff_sub_font, sub_y=sub_y)
        seg["baked"] = baked_cache[b_key]

    return {
        "total_segments": len(segments),
        "unique_stages": len(stage_cache),
        "unique_composited": len(baked_cache),
        "stage_reuse_saved": len(segments) - len(stage_cache),
        "bake_sec": round(time.perf_counter() - t0, 3),
    }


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
    ch_accents = {ch["ch_idx"]: normalize_accent(ch.get("accent", "blue"))[1] for ch in chapters}
    ch_base = 1 if min(s["ch_idx"] for s in segments) == 0 else 0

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
        arr[h - bar_h:h, :prog_x] = ch_accents.get(seg["ch_idx"], PALETTE["blue"][1])
        thumb = Image.fromarray(arr).resize((kw, kh), Image.Resampling.LANCZOS)
        tdraw = ImageDraw.Draw(thumb)
        lbl = f"#{sidx:02d} C{seg['ch_idx'] + ch_base}.S{seg['vstep']} @{format_mmss(seg['g0'])}"
        lbb = tdraw.textbbox((0, 0), lbl, font=f_badge)
        lw = lbb[2] - lbb[0]
        lh = lbb[3] - lbb[1]
        pill_x1 = min(kw - 8, 8 + lw + 16)
        tdraw.rounded_rectangle([8, kh - 30, pill_x1, kh - 8], radius=6, fill=(20, 26, 36))
        tdraw.text((16 - lbb[0], kh - 19 - lh // 2 - lbb[1]), lbl, font=f_badge, fill=(255, 255, 255))
        sheet.paste(thumb, ((i % cols) * kw, (i // cols) * kh))

    os.makedirs(os.path.dirname(os.path.abspath(out_png_path)), exist_ok=True)
    sheet.save(out_png_path)
    return os.path.abspath(out_png_path)


def encode_segments_to_mp4(segments: list, chapters: list, full_wav_path: str, out_mp4_path: str,
                           total_dur: float, fps: int = 24, trans_dur: float = 0.34, crf: int = None,
                           roi_animator=None, animated: bool = None, meta_json_path: str = None,
                           return_stats: bool = False, anim_max_dt: float = None):
    """High-performance 1080p 24fps FFmpeg rawvideo pipe encoder:
    - Steady frames stream C-contiguous `memoryview` slices with zero 6MB frame copies.
    - Animated frames copy top slice into a single pre-allocated `work_top` buffer (skipping redundant copies
      when `work_top` is already clean for the current segment or `dt > anim_max_dt`) and mutate only local ROIs
      via `roi_animator(work_top, seg, t, dt) -> bool`.
    - Stage transitions blend using integer `uint16` fixed-point arithmetic into a pre-allocated `blend_buf`
      (blending only the precomputed dirty bounding box when animators are inactive).
    - Adaptive encoding profile: static mode uses `-tune stillimage -crf 18`; animated mode switches to
      `-crf 20 -maxrate 2M -bufsize 4M`."""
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

    ch_accents = {ch["ch_idx"]: normalize_accent(ch.get("accent", "blue"))[1] for ch in chapters}

    for seg in segments:
        if not seg["baked"].flags["C_CONTIGUOUS"]:
            seg["baked"] = np.ascontiguousarray(seg["baked"])
        seg["_top_mv"] = memoryview(seg["baked"][:top_h])

    # Precompute dirty bounding box (ry0, ry1, rx0, rx1) for each adjacent stage-change pair
    trans_dirty_boxes = {}
    for idx in range(1, len(segments)):
        p_s = segments[idx - 1]
        c_s = segments[idx]
        if (p_s["ch_idx"], p_s["vstep"]) != (c_s["ch_idx"], c_s["vstep"]):
            diff_mask = np.any(p_s["baked"][:top_h] != c_s["baked"][:top_h], axis=2)
            ys = np.where(np.any(diff_mask, axis=1))[0]
            if len(ys) > 0:
                xs = np.where(np.any(diff_mask, axis=0))[0]
                trans_dirty_boxes[idx] = (int(ys[0]), int(ys[-1]) + 1, int(xs[0]), int(xs[-1]) + 1)
            else:
                trans_dirty_boxes[idx] = None

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    seg_ptr = 0
    tick_xs = [int(round(w * (ch["start"] / max(0.1, total_dur)))) for ch in chapters[1:]]
    bar_buf = np.empty((bar_h, w, 3), dtype=np.uint8)
    work_top = np.empty((top_h, w, 3), dtype=np.uint8)
    prev_work_top = np.empty((top_h, w, 3), dtype=np.uint8)
    blend_buf = np.empty((top_h, w, 3), dtype=np.uint8)
    blend_u16 = np.empty((top_h, w, 3), dtype=np.uint16)
    tmp_u16 = np.empty((top_h, w, 3), dtype=np.uint16)
    blend_mv = memoryview(blend_buf)
    work_top_mv = memoryview(work_top)
    bar_mv = memoryview(bar_buf)

    work_top_clean_seg = -1
    blend_buf_seg = -1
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
            bar_buf[:, :prog_x] = ch_accents.get(seg["ch_idx"], PALETTE["blue"][1])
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
                p_dt = t - p_seg["g0"]
                p_eff_max = p_seg.get("anim_max_dt", anim_max_dt)
                p_active = False
                if p_cb is not None and not (p_eff_max is not None and p_dt > p_eff_max):
                    np.copyto(prev_work_top, p_seg["baked"][:top_h])
                    p_mut = p_cb(prev_work_top, p_seg, t, p_dt)
                    if p_mut is not False:
                        p_active = True
                        prev_src = prev_work_top
                    else:
                        prev_src = p_seg["baked"][:top_h]
                else:
                    prev_src = p_seg["baked"][:top_h]

                c_eff_max = seg.get("anim_max_dt", anim_max_dt)
                c_active = False
                if cb is not None and not (c_eff_max is not None and dt > c_eff_max):
                    if work_top_clean_seg != seg_ptr:
                        np.copyto(work_top, seg["baked"][:top_h])
                    c_mut = cb(work_top, seg, t, dt)
                    if c_mut is not False:
                        work_top_clean_seg = -1
                        c_active = True
                        curr_src = work_top
                    else:
                        work_top_clean_seg = seg_ptr
                        curr_src = seg["baked"][:top_h]
                else:
                    curr_src = seg["baked"][:top_h]

                eased = ease_out_cubic(dt / trans_dur)
                w_curr = np.uint16(int(round(eased * 256.0)))
                w_prev = np.uint16(256 - int(w_curr))

                if not p_active and not c_active:
                    dirty = trans_dirty_boxes.get(seg_ptr)
                    if dirty is None:
                        proc.stdin.write(seg["_top_mv"])
                    else:
                        if blend_buf_seg != seg_ptr:
                            np.copyto(blend_buf, p_seg["baked"][:top_h])
                            blend_buf_seg = seg_ptr
                        ry0, ry1, rx0, rx1 = dirty
                        u_prev = blend_u16[ry0:ry1, rx0:rx1]
                        u_curr = tmp_u16[ry0:ry1, rx0:rx1]
                        np.multiply(prev_src[ry0:ry1, rx0:rx1], w_prev, out=u_prev)
                        np.multiply(curr_src[ry0:ry1, rx0:rx1], w_curr, out=u_curr)
                        np.add(u_prev, u_curr, out=u_prev)
                        np.add(u_prev, np.uint16(128), out=u_prev)
                        np.right_shift(u_prev, np.uint16(8), out=u_prev)
                        np.copyto(blend_buf[ry0:ry1, rx0:rx1], u_prev, casting="unsafe")
                        proc.stdin.write(blend_mv)
                else:
                    np.multiply(prev_src, w_prev, out=blend_u16)
                    np.multiply(curr_src, w_curr, out=tmp_u16)
                    np.add(blend_u16, tmp_u16, out=blend_u16)
                    np.add(blend_u16, np.uint16(128), out=blend_u16)
                    np.right_shift(blend_u16, np.uint16(8), out=blend_u16)
                    np.copyto(blend_buf, blend_u16, casting="unsafe")
                    blend_buf_seg = -1
                    proc.stdin.write(blend_mv)
            elif cb is not None:
                eff_max_dt = seg.get("anim_max_dt", anim_max_dt)
                if eff_max_dt is not None and dt > eff_max_dt:
                    zero_copy_frames += 1
                    proc.stdin.write(seg["_top_mv"])
                else:
                    if work_top_clean_seg != seg_ptr:
                        np.copyto(work_top, seg["baked"][:top_h])
                    mutated = cb(work_top, seg, t, dt)
                    if mutated is False:
                        work_top_clean_seg = seg_ptr
                        zero_copy_frames += 1
                        proc.stdin.write(seg["_top_mv"])
                    else:
                        work_top_clean_seg = -1
                        roi_anim_frames += 1
                        proc.stdin.write(work_top_mv)
            else:
                zero_copy_frames += 1
                proc.stdin.write(seg["_top_mv"])

            proc.stdin.write(bar_mv)
    except BrokenPipeError:
        pass
    finally:
        if proc.stdin:
            try:
                proc.stdin.close()
            except OSError:
                pass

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


def build_video(beats: list, render_stage_fn, wav_path: str, work_dir: str, out_mp4: str,
                roi_animator=None, anim_max_dt: float = None, tail_pad: float = 1.2,
                fps: int = 24, trans_dur: float = 0.34, sample_count: int = 9,
                sub_font=None, allow_tts_warnings: bool = False) -> dict:
    """End-to-end deterministic video build orchestrator:
    validate_beats -> validate_tts_wav -> align_beats_with_pauses -> bake_segments_two_tier
    -> encode_segments_to_mp4 -> save_video_contact_sheet."""
    os.makedirs(work_dir, exist_ok=True)

    beat_report = validate_beats(beats)
    if not beat_report.get("ok", False):
        raise ValueError(f"Beat validation failed: {beat_report.get('errors') or beat_report}")

    tts_health = validate_tts_wav(wav_path, beat_report["tts_script"])
    if not tts_health.get("ok", False) and not allow_tts_warnings:
        raise ValueError(f"TTS WAV health check failed: {tts_health.get('warnings')}")

    padded_wav_path = os.path.join(work_dir, "voiceover_padded.wav")
    padded_wav, total_dur, chapters, segments = align_beats_with_pauses(
        wav_path,
        beats,
        tail_pad=tail_pad,
        out_padded_wav=padded_wav_path,
        meta_json_path=None,
    )

    bake_stats = bake_segments_two_tier(segments, render_stage_fn, sub_font=sub_font)

    meta_json_path = os.path.join(work_dir, "timeline_meta.json")
    encode_stats = encode_segments_to_mp4(
        segments,
        chapters,
        padded_wav,
        out_mp4,
        total_dur,
        fps=fps,
        trans_dur=trans_dur,
        roi_animator=roi_animator,
        anim_max_dt=anim_max_dt,
        meta_json_path=meta_json_path,
        return_stats=True,
    )

    contact_sheet_path = save_video_contact_sheet(
        segments,
        chapters,
        total_dur,
        os.path.join(work_dir, "video_chapters_contact_sheet.png"),
        sample_count=sample_count,
        roi_animator=roi_animator,
    )

    return {
        "status": "ok",
        "mp4_path": encode_stats["mp4_path"],
        "contact_sheet_path": contact_sheet_path,
        "timeline_meta_path": os.path.abspath(meta_json_path),
        "padded_wav_path": os.path.abspath(padded_wav),
        "beat_report": beat_report,
        "tts_health": tts_health,
        "bake_stats": bake_stats,
        "encode_stats": encode_stats,
    }
