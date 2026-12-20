# 1080p 视频与配音构建标准代码模式（1 层参考）

所有视频脚本直接复用 `scripts/bento_video_kit.py`，通过单行 JSON 输出诊断结果，严禁打印逐帧日志。

## 1. 标准构建骨架（DP 静音定轴 + 两级缓存 + 按需 24fps ROI 动效）

```python
#!/usr/bin/env python3
import json, os, sys
from PIL import Image, ImageDraw

sys.path.insert(0, "<SKILL_DIR>/scripts")
import bento_video_kit as kit

FONTS = kit.load_1080p_fonts()
CANVAS_BOX = [0, 0, kit.DEFAULT_W, kit.DEFAULT_H]

# 1. 一行一节拍定义：spoken 供 DP 声学对齐（口播稿带 <short pause>），sub 供屏显精确符号字幕
BEATS = [
    {
        "ch_idx": 0, "ch_title": "隐式缓存命中机制", "vstep": 0,
        "accent": kit.PALETTE["blue"][1],
        "spoken": "很多用 Google Anti-gravity 写代码的朋友，常遇到配额掉得飞快的问题。",
        "sub": "为什么你的 Google Antigravity 配额掉得飞快？",
    },
    {
        "ch_idx": 0, "ch_title": "隐式缓存命中机制", "vstep": 1,
        "accent": kit.PALETTE["blue"][1],
        "spoken": "只要前缀命中四千零九十六 Token 门槛，输入成本就能直降百分之九十五。",
        "sub": "前缀命中 4,096 Token 门槛 → 输入成本直降 95%（相差 20 倍）",
    },
]

# 2. 保存每章动态测量出的局部 ROI 坐标（如进度条 bar_box、焦点卡 card_box），供 24fps roi_animator 直接驱动
STAGE_ROIS = {}

def render_stage(ch_idx: int, vstep: int) -> Image.Image:
    img = Image.new("RGBA", (kit.DEFAULT_W, kit.DEFAULT_H), (*kit.PALETTE["bg_cream"], 255))
    hdr = kit.draw_header(
        img, FONTS, title="隐式缓存前缀层级与命中门槛",
        chapter_tag=f"PART 0{ch_idx+1}", right_badge="Gemini 4 Cache",
        accent_tuple=kit.PALETTE["blue"],
    )
    draw = ImageDraw.Draw(img)

    # 代数式水平双栏 + 垂直均分（零手算魔术 Y 坐标）
    cols = kit.layout_hstack(CANVAS_BOX, 2, top_y=hdr["bottom_y"] + 16, bottom_y=936, pad_x=72, gap=28)
    cards = [
        ("误区：中途频繁切模型", kit.PALETTE["red"], "Cache Miss · 20x 计费", ["跨模型前缀失效", "重算全量历史记录"]),
        ("正解：锁死主力模型到底", kit.PALETTE["green"], "Cache Hit · 省 95%", ["保持 System->Tools 前缀稳定", "杂事开独立轻量新会话"]),
    ]
    active_boxes = []
    bar_boxes = []

    for idx, (ctitle, theme, badge, bullets) in enumerate(cards):
        cbox = cols[idx]
        is_act = (vstep == idx)
        fill_c, bd_c, ink_c = theme
        kit.draw_card(img, cbox, fill=kit.PALETTE["white"], border_color=bd_c,
                      border_width=4, active=is_act, highlight=is_act, parent_box=CANVAS_BOX)
        kit.draw_pill_right(draw, cbox[2] - 24, cbox[1] + 40, badge, FONTS["xsb"],
                            bg=fill_c, fg=ink_c, border=bd_c, parent_box=cbox)
        kit.draw_wrapped(draw, cbox[0] + 28, cbox[1] + 84, ctitle, FONTS["lg"],
                         fill=kit.PALETTE["ink_dark"], max_w=(cbox[2] - cbox[0] - 56), parent_box=cbox)

        # 子条目代数均分
        rows = kit.layout_vstack(cbox, len(bullets), top_y=cbox[1] + 150, bottom_y=cbox[3] - 190, pad_x=28, gap=14)
        for rbox, btxt in zip(rows, bullets):
            kit.draw_card(img, rbox, fill=fill_c, border_color=bd_c, border_width=2, radius=16, active=True, parent_box=cbox)
            if idx == 0:
                kit.draw_cross_badge(draw, rbox[0] + 28, (rbox[1] + rbox[3]) // 2, bg=bd_c)
            else:
                kit.draw_check_badge(draw, rbox[0] + 28, (rbox[1] + rbox[3]) // 2, bg=bd_c)
            kit.draw_wrapped(draw, rbox[0] + 54, rbox[1] + 18, btxt, FONTS["md"],
                             fill=kit.PALETTE["ink_body"], max_w=(rbox[2] - rbox[0] - 74), parent_box=rbox)

        # 键值进度条（右侧数值强制右锚定，返回 bar_box 供 24fps 生长动画使用）
        _, bbox = kit.draw_metric_bar_row(
            draw, cbox, y=cbox[3] - 165, label_txt="等效 Token 消耗",
            value_txt="100%" if idx == 0 else "5%", ratio=1.0 if idx == 0 else 0.05,
            fonts=FONTS, bar_color=bd_c,
        )
        bar_boxes.append((bbox, 1.0 if idx == 0 else 0.05, bd_c))

        # 底部多胶囊反向底边锚定（双行自动上推，永不越出底边！）
        kit.draw_pill_flow(
            draw, cbox,
            pills=[("前缀一致", fill_c, ink_c, None), ("4,096 门槛", fill_c, ink_c, None), ("零跨模损耗", fill_c, ink_c, None)],
            font=FONTS["xsb"], bottom_y=cbox[3] - 22,
        )
        if not is_act:
            kit.apply_inactive_veil(img, cbox, alpha=60)
        else:
            active_boxes.append(cbox)

    STAGE_ROIS[(ch_idx, vstep)] = {"active_boxes": active_boxes, "bars": bar_boxes}
    return img

# 3. [IF-2 按需启用] 局部 ROI 24fps 动画回调（静态帧返回 False 即走 memoryview 零拷贝！）
def roi_animator(work_top, seg, t, dt):
    info = STAGE_ROIS.get((seg["ch_idx"], seg["vstep"]))
    if not info or dt > 1.15:
        return False
    if dt < 0.75:
        for abox in info["active_boxes"]:
            kit.roi_apply_diagonal_sheen(work_top, abox, dt / 0.75)
    for bbox, ratio, col in info["bars"]:
        kit.roi_animate_h_bar(work_top, bbox, ratio, min(1.0, dt / 1.10), col)
    return True

def main(raw_wav: str, work_dir: str, out_mp4: str):
    spoken_all = " <short pause> ".join(b["spoken"] for b in BEATS)
    health = kit.validate_tts_wav(raw_wav, spoken_all)
    meta_path = os.path.join(work_dir, "timeline_meta.json")
    padded_wav, total_dur, chapters, segments = kit.align_beats_with_pauses(
        raw_wav, BEATS, tail_pad=1.2, meta_json_path=meta_path
    )
    cache_stats = kit.bake_segments_two_tier(segments, render_stage, sub_font=FONTS["sub"])
    enc_stats = kit.encode_segments_to_mp4(
        segments, chapters, padded_wav, out_mp4, total_dur,
        fps=24, roi_animator=roi_animator, meta_json_path=meta_path, return_stats=True
    )
    sheet_path = kit.save_video_contact_sheet(
        segments, chapters, total_dur, os.path.join(work_dir, "video_chapters_contact_sheet.png"),
        sample_count=9, roi_animator=roi_animator
    )
    print(json.dumps({"tts": health, "cache": cache_stats, "encode": enc_stats, "contact_sheet": sheet_path}, ensure_ascii=False))
```

## 2. 一手实图嵌入与 TTS 局部静音拼接速查（`IF-1` / `IF-3`）

- **一手图片/系统截图无损嵌入（`IF-1`）**：
  ```python
  # 自动采样四边背景色 + contain 等比居中 + 右上角信源胶囊 + 父框越界断言
  kit.draw_framed_photo(img, "official_assets/ui_screenshot.png", photo_box,
                        source_tag="官方实拍", font=FONTS["xsb"], parent_box=card_box)
  # 下载的带白底品牌 Logo 清洗并生成总览核验图集
  clean_logo = kit.load_rgba_clean("official_assets/brand_logo.png", strip_white=True)
  catalog_info = kit.save_assets_catalog([("Logo", "official_assets/brand_logo.png")], "work/official_assets_catalog.png")
  ```
- **PyCairo 400+ fps 矢量动态视口（`IF-2` 复杂轨道/多智能体拓扑）**：
  ```python
  vp = kit.CairoViewport([72, 160, 856, 904])  # 仅初始化 1 次并复用 Surface
  # 在 render_stage 后调 vp.capture_base(seg["stage_rgb"])；在 roi_animator 内：
  vp.clear_transparent()
  vp.ctx.set_source_rgba(0.23, 0.51, 0.96, 0.9)
  vp.ctx.arc(200, 200, 48, 0, 6.283)
  vp.ctx.stroke()
  vp.blit_to(work_top, alpha_over_snapshot=True)
  ```
- **TTS 单句外科静音拼接（`IF-3`）**：
  ```python
  # 用重录句首 v2[0..6.45s] 替换原母带 v1[0..5.25s]，自动 RMS 对齐 + 20ms 交叉淡化 + 1.2s 尾垫片
  res = kit.splice_wav_on_silence("v2_opening_fix.wav", 6.45, "v1_main.wav", 5.25, "unified_clean.wav")
  ```
