#!/usr/bin/env python3
"""Compact 1080p single-episode reference template for bento_video_kit."""

import argparse
import json
import shutil
import sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bento_video_kit as kit  # noqa: E402
from bento_video_kit.audio import _count_spoken_units, _write_wav_mono  # noqa: E402

CANVAS_BOX = [0, 0, kit.DEFAULT_W, kit.DEFAULT_H]
STAGE_ROIS: dict = {}
_FONTS: dict | None = None

BEATS = [
    {"ch_idx": 0, "ch_title": "三层架构拆解", "vstep": 0, "accent": "blue",
     "spoken": "先看整体结构，输入层把杂乱信号清洗成标准结构，避免下游反复解析。", "sub": "输入层统一清洗与规范化，消除下游重复解析"},
    {"ch_idx": 0, "ch_title": "三层架构拆解", "vstep": 1, "accent": "blue",
     "spoken": "中间调度层按预算拆分任务，把耗时步骤并行发出，延迟立刻下降。", "sub": "调度层按预算拆分任务并并发执行，显著压低延迟"},
    {"ch_idx": 0, "ch_title": "三层架构拆解", "vstep": 2, "accent": "blue",
     "spoken": "最后输出层做确定性校验，只有全部门禁通过，成品才会落盘交付。", "sub": "输出层执行确定性门禁校验，通过后原子落盘"},
    {"ch_idx": 1, "ch_title": "串行与流水线对比", "vstep": 0, "accent": "green",
     "spoken": "传统串行流程每次都要全量重绘，耗时高且偶发越界，返工成本极高。", "sub": "传统串行：全量重绘耗时长，手算坐标易越界"},
    {"ch_idx": 1, "ch_title": "串行与流水线对比", "vstep": 1, "accent": "green",
     "spoken": "切到模块化流水线后，两级缓存叠加局部动画，吞吐提升超过三倍。", "sub": "模块化流水线：两级缓存 + ROI 动效，吞吐提升 3x+"},
]
CH0_CARDS = [
    ("01 输入规范层", "SCHEMA", "统一文本、音频与素材契约，静态拦截非法字符与缺失字段。", ["静态门禁", "零脏数据", "可复现"]),
    ("02 并发调度层", "ROUTER", "按依赖图拆分重任务并发执行，消除空闲等待。", ["DAG 并发", "低延迟"]),
    ("03 确定性交付层", "VERIFY", "自动输出校验拼图与时间轴元数据，确保产物可核验。", ["拼图终检", "原子输出"]),
]
CH1_COLS = [
    ("传统串行管线", "red", False, "手算像素坐标并逐帧全量重绘，微调一处就要重跑整片。",
     [("单集渲染速度", "1.0x", 0.30), ("首轮交付通过率", "58%", 0.58)], ["全量重绘", "易越界"]),
    ("模块化 Bento 流水线", "green", True, "代数网格防越界 + 两级缓存零拷贝 + 局部 ROI 动效。",
     [("单集渲染速度", "3.4x", 0.92), ("首轮交付通过率", "96%", 0.96)], ["零拷贝流", "代数排版", "ROI 动效"]),
]


def render_stage(ch_idx: int, vstep: int):
    global _FONTS
    from PIL import Image, ImageDraw
    if _FONTS is None:
        _FONTS = kit.load_1080p_fonts()
    fonts, acc = _FONTS, ("blue" if ch_idx == 0 else "green")
    fill_acc, bd_acc, ink_acc = kit.normalize_accent(acc)
    img = Image.new("RGBA", (kit.DEFAULT_W, kit.DEFAULT_H), (*kit.PALETTE["bg_cream"], 255))
    hdr = kit.draw_header(img, fonts, "三层架构拆解" if ch_idx == 0 else "串行与流水线对比",
                          chapter_tag=f"0{ch_idx + 1} / {'架构' if ch_idx == 0 else '对比'}",
                          right_badge="1080p Bento", accent=acc)
    if ch_idx == 0:
        boxes = kit.layout_bento(CANVAS_BOX, "1+2", top_y=hdr["bottom_y"] + 16, bottom_y=936, pad_x=72, gap_x=24, gap_y=20)
        STAGE_ROIS[(0, vstep)] = {"sheen": boxes[vstep], "bars": []}
        for i, (box, (title, badge, body, tags)) in enumerate(zip(boxes, CH0_CARDS)):
            act = (i == vstep)
            kit.draw_card(img, box, kit.PALETTE["white"], border_color=bd_acc, border_width=4 if act else 2, active=act, highlight=act, parent_box=CANVAS_BOX)
            draw = ImageDraw.Draw(img)
            rw = kit.draw_pill_right(draw, box[2] - 24, box[1] + 44, badge, fonts["xsb"], fill_acc, ink_acc, border=bd_acc, parent_box=box)
            kit.draw_wrapped(draw, box[0] + 28, box[1] + 28, title, fonts["lg"], kit.PALETTE["ink_dark"], max_w=(box[2] - box[0]) - rw - 68, parent_box=box)
            kit.draw_wrapped(draw, box[0] + 28, box[1] + 92, body, fonts["md"], kit.PALETTE["ink_body"], max_w=(box[2] - box[0]) - 56, parent_box=box, pad_bottom=82)
            kit.draw_pill_flow(draw, box, [(t, fill_acc, ink_acc, bd_acc) for t in tags], fonts["xsb"], bottom_y=box[3] - 22)
            if not act:
                kit.apply_inactive_veil(img, box)
        return img
    cols = kit.layout_hstack(CANVAS_BOX, 2, top_y=hdr["bottom_y"] + 16, bottom_y=936, pad_x=72, gap=28)
    STAGE_ROIS[(1, vstep)] = {"sheen": cols[vstep], "bars": []}
    for i, (col, (title, ckey, ok_icon, desc, metrics, tags)) in enumerate(zip(cols, CH1_COLS)):
        act, (cfill, cbd, cink) = (i == vstep), kit.normalize_accent(ckey)
        kit.draw_card(img, col, kit.PALETTE["white"], border_color=cbd, border_width=4 if act else 2, active=act, highlight=act, parent_box=CANVAS_BOX)
        rows = kit.layout_vstack(col, 2, top_y=col[1] + 96, bottom_y=col[3] - 92, pad_x=24, gap=20, weights=[0.42, 0.58])
        kit.draw_card(img, rows[0], cfill, border_color=cbd, border_width=2, radius=16, active=True, parent_box=col)
        draw = ImageDraw.Draw(img)
        (kit.draw_check_badge if ok_icon else kit.draw_cross_badge)(draw, col[0] + 44, col[1] + 46, radius=16)
        kit.draw_wrapped(draw, col[0] + 74, col[1] + 29, title, fonts["lg"], kit.PALETTE["ink_dark"], max_w=(col[2] - col[0]) - 102, parent_box=col)
        kit.draw_wrapped(draw, rows[0][0] + 24, rows[0][1] + 26, desc, fonts["md"], kit.PALETTE["ink_dark"], max_w=(rows[0][2] - rows[0][0]) - 48, parent_box=rows[0], pad_bottom=16)
        my = rows[1][1] + 18
        for lbl, val, ratio in metrics:
            my, bar_box = kit.draw_metric_bar_row(draw, rows[1], my, lbl, val, ratio, fonts, cbd)
            if act:
                STAGE_ROIS[(1, vstep)]["bars"].append((bar_box, ratio, cbd))
            my += 28
        kit.draw_pill_flow(draw, col, [(t, cfill, cink, cbd) for t in tags], fonts["xsb"], bottom_y=col[3] - 24)
        if not act:
            kit.apply_inactive_veil(img, col)
    return img


def roi_animator(work_top, seg, t, dt):
    spec = None if dt > 1.15 else STAGE_ROIS.get((seg["ch_idx"], seg["vstep"]))
    if not spec:
        return False
    mutated = False
    if dt < 0.75 and spec.get("sheen"):
        kit.roi_apply_diagonal_sheen(work_top, spec["sheen"], dt / 0.75)
        mutated = True
    if dt <= 1.10 and spec.get("bars"):
        for bar_box, ratio, color in spec["bars"]:
            kit.roi_animate_h_bar(work_top, bar_box, ratio, dt / 1.10, color)
        mutated = True
    return mutated


def _synth_self_test_wav(out_wav: Path, sr: int = 24000) -> Path:
    rng, pause, chunks = np.random.default_rng(42), np.zeros(int(round(0.55 * sr)), dtype=np.int16), []
    for idx, b in enumerate(BEATS):
        n = max(1, int(round((_count_spoken_units(b["spoken"]) / 4.15) * sr)))
        tt = np.arange(n, dtype=np.float32) / sr
        sig = 0.7 * np.sin(2.0 * np.pi * 220.0 * tt) + 0.3 * rng.standard_normal(n).astype(np.float32)
        sig *= 0.12 / max(1e-6, float(np.sqrt(np.mean(sig ** 2))))
        chunks.append(np.clip(np.round(sig * 32767.0), -32767, 32767).astype(np.int16))
        if idx < len(BEATS) - 1:
            chunks.append(pause)
    chunks.append(np.zeros(int(round(0.20 * sr)), dtype=np.int16))
    _write_wav_mono(str(out_wav), sr, np.concatenate(chunks))
    return out_wav


def main(raw_wav: str, work_dir: str, out_mp4: str, allow_tts_warnings: bool = False) -> dict:
    STAGE_ROIS.clear()
    res = kit.build_video(beats=BEATS, render_stage_fn=render_stage, wav_path=raw_wav, work_dir=work_dir,
                          out_mp4=out_mp4, roi_animator=roi_animator, anim_max_dt=1.15, allow_tts_warnings=allow_tts_warnings)
    cs_src, cs_dst = Path(res["contact_sheet_path"]), Path(work_dir) / "video_chapters_contact_sheet.png"
    if cs_src.exists() and cs_src.resolve() != cs_dst.resolve():
        shutil.copy2(cs_src, cs_dst)
        res["contact_sheet_path"] = str(cs_dst.resolve())
    print(json.dumps(res, ensure_ascii=False))
    return res


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="1080p Bento explainer episode template")
    for flag in ("--wav", "--workdir", "--out"):
        ap.add_argument(flag)
    ap.add_argument("--allow-tts-warnings", action="store_true")
    ap.add_argument("--self-test", metavar="WORKDIR", help="Synthesize WAV & run full pipeline self-test")
    args = ap.parse_args()
    if args.self_test:
        wd = Path(args.self_test).resolve()
        wd.mkdir(parents=True, exist_ok=True)
        main(str(_synth_self_test_wav(wd / "self_test_voiceover.wav")), str(wd), str(wd / "episode_self_test.mp4"), allow_tts_warnings=args.allow_tts_warnings)
    else:
        if not (args.wav and args.workdir and args.out):
            ap.error("--wav, --workdir, and --out are required")
        main(args.wav, args.workdir, args.out, allow_tts_warnings=args.allow_tts_warnings)
