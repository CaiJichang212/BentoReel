# Covers & Publishing Guide (16:9 & 4:3 `<Still>` + Bilibili Copy)

> L3 Reference for [BentoReel Skill](../SKILL.md). Defines deterministic `<Still>` cover composition, the hard-enforced bottom-right `22% × 28%` safe area, text-free AI backdrop prompts, and timestamped release packaging.

---

## 1. Hybrid Zero-Typo Cover Architecture

BentoReel v3.0 separates **texture/atmosphere** from **typography**:
- **AI Backdrop (`assets/cover-backdrop.png`, optional)**: Pure, text-free 3D optical/material backdrop generated into `<episodeDir>/assets/`.
- **Deterministic React Typography (`BilibiliCover16x9` & `BilibiliCover4x3`)**: Rendered via Remotion `<Still>` at `2560×1440` (`Cover16x9`) and `1920×1440` (`Cover4x3`) driven by `<episodeDir>/covers/cover.config.json`.

### `CoverProps` Contract (`type` Alias Required)
Remember Remotion's rule: always use `type` (never `interface`) for `<Still>` / `<Composition>` props:

```ts
export type CoverProps = {
  backgroundImageSrc?: string;       // e.g. "assets/cover-backdrop.png"
  categoryPill: string;              // e.g. "AI ARCHITECTURE · 深度拆解"
  headlineLine1: string;             // 6–8 CJK chars curiosity hook (1.55x larger)
  headlineLine2?: string;            // 7–10 CJK chars concrete payoff
  highlightToken?: string;           // exact substring highlighted in amber/cyan/vermilion
  focalCard?: {
    title: string;
    metric?: string;
    subtitle?: string;
  };
  tone?: "dark" | "light";           // default "dark" for high contrast on feed
  showSafeAreaOverlay?: boolean;     // false for render; toggleable in Sidebar Player
};
```

### Example `<episodeDir>/covers/cover.config.json`

```json
{
  "backgroundImageSrc": "assets/cover-backdrop.png",
  "categoryPill": "AGENT ARCHITECTURE · 硬核拆解",
  "headlineLine1": "模型越强，Harness 反而越拖后腿？",
  "headlineLine2": "拆透 3 层状态边界看清正负收益拐点",
  "highlightToken": "正负收益拐点",
  "focalCard": {
    "title": "20 步无验证长链成功率",
    "metric": "35.8%",
    "subtitle": "95% 单步精度下的指数塌缩"
  },
  "tone": "dark"
}
```

---

## 2. Hard-Enforced Composition & Safe Area Rules

1. **Bottom-Right `22% × 28%` Safe Area (`data-safe-area="bottom-right"`)**:
   - The rectangle `[x >= 72% width, y >= 78% height]` is strictly reserved for Bilibili's duration badge (`04:32`).
   - `bentoreel_inspect_frames` fails if any foreground element (headline, category pill, `focalCard`, badge, or border) intersects `[0.72 * W, 0.78 * H, W, H]`.
   - Keep foreground layout in the top/left/middle grid (`maxWidth <= 68%` in the lower half, `maxHeight <= 74%` on the right side).
2. **`1.55x` Typographic Scale Hierarchy**:
   - `headlineLine1`: 6–10 CJK characters, ultra-bold curiosity hook / paradox.
   - `headlineLine2`: 7–12 CJK characters, concrete takeaway / quantitative gain (`~0.65x` the height of Line 1).
   - Highlight `highlightToken` with high-contrast amber (`#FBBF24`), cyan (`#38BDF8`), or vermilion (`#E05A3A`) against crisp `#F8FAFC` text.
3. **`0°` Upright Level Focal Card**:
   - Never apply skewed/rotated 3D CSS transforms to text-bearing `focalCard` panels—keep cards strictly horizontal (`0deg`) so mobile dual-column feeds read clearly in under 1 second.
4. **Dual Aspect Ratios (`16:9` + `4:3`)**:
   - `Cover16x9` (`2560×1440`): desktop search, player card, external embeds.
   - `Cover4x3` (`1920×1440`): Bilibili mobile dual-column recommendation feed (requires tighter horizontal packing so Line 1 never clips or wraps awkwardly).

---

## 3. Text-Free AI Cover Backdrop Prompt Templates

When generating `assets/cover-backdrop.png` (recommended `16:9` `2K`, which fits both `16:9` and `4:3` via `EditorialMediaFrame` / `<Still>` background layer):

### Dark Optical Tech / AI Architecture Backdrop
> `Abstract 3D optical dark-navy glass architecture backdrop (#0B0F17 to #111827), subtle brushed anodized titanium planes and translucent refractive glass prisms on the right-center, soft volumetric cyan (#38BDF8) and warm amber (#FBBF24) rim light, clean negative space on the left for typography, completely clean dark bottom-right corner. STRICTLY ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO UI labels.`

### Warm Editorial / Systems & Economics Backdrop
> `Minimalist architectural studio still life on warm cream matte stone (#F7F6F2), subtle frosted acrylic geometric blocks and fine brushed brass accent line, soft natural daylight shadows, generous calm negative space on the left side, clean unobtrusive lower-right corner. STRICTLY ZERO text, ZERO letters, ZERO numbers, ZERO logos.`

**Red Line**: If the generated image contains any accidental text, glyphs, or gibberish letters, regenerate or discard it—never pass text-polluted backdrops into `<Still>`.

---

## 4. Bilibili Release Copy (`<episodeId>-发布文案.md`)

`bentoreel_render_episode` emits `<episodeId>-发布文案.md` populated with `timeline.json -> bilibiliTimestamps`. Polish and deliver using this structure:

```markdown
### 一、高点击标题组（前 14 字亮出核心实体与反差）
- **主推标题（28~34 字）**：[痛点反差/反直觉钩子]！[核心实体词] [机制拆解 + 关键结论]
- **备选 A（第一性原理视角）**：...
- **备选 B（实战避坑/边界视角）**：...

### 二、10 精准标签矩阵（剔除“学习/分享/科普”等泛词）
`核心概念 1` · `核心实体 2` · `机制长尾词 3` · `底层原理 4` · `对比对象 5` · `应用场景 6` · `工程实践 7` · `行业议题 8` · `深度解析` · `硬核技术`

### 三、视频简介（精确对齐 timeline.json -> bilibiliTimestamps）
[前 2 行：直击观众认知误区 + 点明看完掌握的底层框架]

⏱️ 章节空降目录：
00:00 [Chapter 1 Title]
00:42 [Chapter 2 Title]
...

📌 一句话核心结论（Core Thesis）：[来自 thesis.md 的单句核心论点]
欢迎在评论区留下你遇到过的边界案例或反例，点赞收藏支持持续深挖硬核底层原理！

> 投稿提醒：首次上传稿件时请一次性上传定稿 `16:9`（2560×1440）与 `4:3`（1920×1440）双封面，避免上线后二次修改触发平台人工复审。
```
