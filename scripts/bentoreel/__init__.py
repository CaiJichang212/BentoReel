"""bentoreel — Modular 1080p BentoReel video engine (1-hop public API & lazy Pillow/Cairo loader)."""

import importlib

from .theme import (
    DEFAULT_W,                  # 1920
    DEFAULT_H,                  # 1080
    GEEK_TTS_STYLE,             # str: single-speaker passionate tech-geek voiceover preset
    PALETTE,                    # dict: base RGBs & 10 semantic (fill, accent, ink) 3-tuples
    _BANNED_GLYPHS,             # set[str]: tofu/baseline-drift characters
    _SAFE_SYMBOLS,              # set[str]: safe geometric/punctuation symbols
    normalize_accent,           # (accent) -> (fill_rgb, accent_rgb, ink_rgb)
    ease_out_cubic,             # (t: float) -> float
    ease_in_out_cubic,          # (t: float) -> float
    format_mmss,                # (sec: float) -> str
    get_sc_font,                # (size: int, bold=True, mono=False) -> FreeTypeFont
    load_1080p_fonts,           # () -> dict[str, FreeTypeFont] (xs/xsb/sm/smb/md/mdb/lg/xl/sub/mono)
    font_supports_text,         # (font, txt: str) -> bool
    assert_safe_glyphs,         # (txt: str, label="text", font=None) -> None
    assert_inside,              # (child_box, parent_box, pad=8, label="element") -> None
)
from .layout import (
    layout_vstack,              # (parent_box, count, top_y=None, bottom_y=None, pad_x=24, ..., weights=None) -> list[box]
    layout_hstack,              # (parent_box, count, top_y=None, bottom_y=None, pad_x=24, ..., weights=None) -> list[box]
    layout_grid,                # (parent_box, rows, cols, top_y=None, bottom_y=None, ...) -> list[box]
    layout_bento,               # (parent_box, topology: str, top_y=None, bottom_y=None, ..., weights=None) -> list[box]
)
from .audio import (
    validate_beats,             # (beats: list, max_sub_units=56) -> dict(ok, errors, warnings, tts_script)
    analyze_wav_pauses,         # (wav_path, rms_thresh=0.015, min_pause_sec=0.18) -> (dur_sec, pauses)
    validate_tts_wav,           # (wav_path, script_text, target_cps=4.15, max_drift=0.14) -> dict
    splice_wav_on_silence,      # (wav_a_path, t_a_end, wav_b_path, t_b_start, out_wav_path, crossfade_ms=20, tail_pad=1.2) -> dict
    align_beats_with_pauses,    # (wav_path, beats, tail_pad=1.2, out_padded_wav=None, meta_json_path=None) -> tuple
    export_timeline_meta,       # (meta_json_path, total_dur, chapters, segments, wav_path=None) -> str
    concat_chapter_wavs,        # (chapters, out_wav_path, expected_sr=24000) -> float
)

_LAZY_MAP = {
    # .components — pure vector badges/arrows, Bento cards, pills, header, mixed-CJK wrap, metric bars
    "draw_vector_arrow": ".components",         # (draw, start_xy, end_xy, color, width=4, head_len=14, head_w=10)
    "draw_check_badge": ".components",          # (draw, cx, cy, radius=14, bg=..., fg=..., stroke=3)
    "draw_cross_badge": ".components",          # (draw, cx, cy, radius=14, bg=..., fg=..., stroke=3)
    "draw_card": ".components",                 # (img, box, fill, border_color=None, border_width=2, radius=24, ...)
    "apply_inactive_veil": ".components",       # (img, box, radius=24, alpha=60)
    "measure_pill": ".components",              # (draw, txt, font, pad_x=18, pad_y=9) -> (pw, ph, bbox)
    "draw_pill": ".components",                 # (draw, x, cy, txt, font, bg, fg, pad_x=18, pad_y=9, ...) -> pw
    "draw_pill_right": ".components",           # (draw, right_x, cy, txt, font, bg, fg, ...) -> pw
    "measure_pill_flow": ".components",         # (draw, parent_box, pills, font, ...) -> (total_h, rows)
    "draw_pill_flow": ".components",            # (draw, parent_box, pills, font, start_y=None, ..., bottom_y=None) -> y
    "draw_header": ".components",               # (img, fonts, title, chapter_tag=None, right_badge=None, accent_tuple=None) -> dict
    "tokenize_mixed_cjk": ".components",        # (txt: str) -> list[str]
    "draw_wrapped": ".components",              # (draw, x, y, txt, font, fill, max_w, line_gap=10, parent_box=None) -> next_y
    "draw_metric_bar_row": ".components",       # (draw, parent_box, y, label_txt, value_txt, ratio, fonts, bar_color, ...) -> (next_y, bar_box)
    # .assets — RGBA cleaning, edge-sampled contain/cover frames, asset catalog
    "load_rgba_clean": ".assets",               # (path_or_img, strip_white=False, lum_thresh=242, sat_thresh=14) -> Image
    "sample_edge_bg": ".assets",                # (img) -> (r, g, b)
    "draw_framed_photo": ".assets",             # (canvas, photo_or_path, box, radius=18, bg_fill=None, ..., source_tag=None, ...)
    "paste_rounded_contain": ".assets",         # alias of draw_framed_photo
    "draw_dual_framed_photos": ".assets",       # (canvas, photo_a, photo_b, box, gap=14, tag_a=None, tag_b=None, ...) -> cols
    "paste_rounded_cover": ".assets",           # (canvas, photo_or_path, box, radius=18, ...)
    "save_assets_catalog": ".assets",           # (asset_items, out_png_path, cols=4, cell_w=440, cell_h=310) -> dict
    # .roi — 24fps in-place NumPy ROI animations & PyCairo viewport
    "roi_apply_diagonal_sheen": ".roi",         # (frame_buf, box, progress, max_alpha=42.0)
    "roi_animate_h_bar": ".roi",                # (frame_buf, bar_box, target_ratio, progress, fill_rgb, track_rgb=...)
    "roi_animate_flow_particles": ".roi",       # (frame_buf, start_xy, end_xy, phase, color_rgb, count=4, radius=5)
    "CairoViewport": ".roi",                    # class(box) — reusable ARGB32 dirty-rect Cairo surface
    # .pipeline — two-tier baker, contact sheet, FFmpeg pipe encoder, 1-call build_video
    "bake_subtitle_bar": ".pipeline",           # (base_rgb_arr, sub_txt, sub_font=None, sub_y=None) -> ndarray
    "bake_segments_two_tier": ".pipeline",      # (segments, render_stage_fn, sub_font=None, sub_y=None) -> dict
    "save_video_contact_sheet": ".pipeline",    # (segments, chapters, total_dur, out_png_path, sample_count=9, roi_animator=None) -> str
    "encode_segments_to_mp4": ".pipeline",      # (segments, chapters, full_wav_path, out_mp4_path, total_dur, fps=24, ...) -> str|dict
    "build_video": ".pipeline",                 # (beats, render_stage_fn, wav_path, work_dir, out_mp4, roi_animator=None, ...) -> dict
}

__all__ = [
    "DEFAULT_W", "DEFAULT_H", "GEEK_TTS_STYLE", "PALETTE", "_BANNED_GLYPHS", "_SAFE_SYMBOLS",
    "normalize_accent", "ease_out_cubic", "ease_in_out_cubic", "format_mmss",
    "get_sc_font", "load_1080p_fonts", "font_supports_text", "assert_safe_glyphs", "assert_inside",
    "layout_vstack", "layout_hstack", "layout_grid", "layout_bento",
    "validate_beats", "analyze_wav_pauses", "validate_tts_wav", "splice_wav_on_silence",
    "align_beats_with_pauses", "export_timeline_meta", "concat_chapter_wavs",
    *_LAZY_MAP.keys(),
]


def __getattr__(name: str):
    mod_name = _LAZY_MAP.get(name)
    if mod_name is None:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
    mod = importlib.import_module(mod_name, __name__)
    val = getattr(mod, name)
    globals()[name] = val
    return val


def __dir__():
    return sorted(set(globals().keys()) | set(__all__))
