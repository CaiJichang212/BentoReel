# BentoReel（格映）— Brand & Logo Guidelines

> 面向开发者、设计师与内容创作者的一页式品牌使用规范。所有主文件均位于 `assets/brand/`。

---

## 1. 标志理念与版本（The Logo）

- **核心理念**：三块非对称 `1|2` 异形 Bento 卡片构成建筑感大写字母 **B**；右下朱红半圆弧卡内嵌精确 30° 等边圆角播放镂空，一眼传达「**格（Bento 网格）→ 映（Reel 视频播放）**」。
- **零字体依赖**：横版、竖版与纯文字标均采用**手工构建的几何矢量路径（无 `<text>` 标签）**，跨平台渲染完全一致，无商用字体授权隐患。
- **标准版本**：
  - **横版标准组合（Primary Horizontal）**：`bentoreel-horizontal-color.svg` / `bentoreel-horizontal-dark.svg` — 优先用于 GitHub README 顶栏、官网导航、文档页眉与视频片尾。
  - **竖版居中组合（Stacked）**：`bentoreel-stacked-color.svg` / `bentoreel-stacked-dark.svg` — 适用于发布封面、方形海报、幻灯片扉页。
  - **图形标志（Symbol Only）**：`bentoreel-symbol-color.svg` / `bentoreel-symbol-dark.svg` — 适用于 App Icon、仓库头像、视频水印与贴纸。
  - **小尺寸专属切图（Small-Size Cut）**：`bentoreel-symbol-small.svg` — 加宽切缝（20u）并适度放大播放镂空，专供 16–24 px Favicon 与小角标。
  - **纯文字标（Wordmark Only）**：`bentoreel-wordmark-color.svg` / `bentoreel-wordmark-dark.svg` — 适用于极窄横向空间或与图形标分开排布的版式。

---

## 2. 安全留白（Clear Space）

在标志四周始终保留至少 **`1 × u`** 的安全留白区，不得侵入其他文字、边框或图形：

- 单位 **`u`** 定义为图形标左侧竖卡的宽度（在 256×256 画布中为 `60` 单位，约等于图形总高度的 `28%`）。
- 安全区随标志等比缩放，不要使用写死的像素值。

---

## 3. 最小使用尺寸（Minimum Size）

| 版本 | 屏幕最小尺寸 | 印刷最小尺寸 | 说明 |
| :--- | :--- | :--- | :--- |
| 横版组合（Horizontal） | 宽 ≥ 120 px | 宽 ≥ 30 mm | 保证 `BentoReel` 字母内白清晰 |
| 竖版组合（Stacked） | 宽 ≥ 96 px | 宽 ≥ 25 mm | — |
| 图形标（Symbol） | 24 px（标准版） / **16 px**（使用 `symbol/favicon.svg`） | 宽 ≥ 7 mm | ≤ 24 px 务必使用小尺寸切图 |

---

## 4. 品牌色彩（Color Palette）

| 角色 | 名称 | HEX | RGB | CMYK（近似） | Pantone（参考） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **主色（结构）** | **Bento Ink**（深墨蓝灰） | `#1C2331` | `28, 35, 49` | `43, 29, 0, 81` | PMS 433 C |
| **强调色（聚焦/播放）** | **Reel Vermilion**（格映朱红） | `#E05A3A` | `224, 90, 58` | `0, 60, 74, 12` | PMS 172 C |
| **品牌底色** | **Bento Cream**（暖白纸底） | `#F7F6F2` | `247, 246, 242` | `0, 0, 2, 3` | Warm Gray 1 C |
| **暗色底色** | **Deep Canvas**（深色画布） | `#0E1526` | `14, 21, 38` | `63, 45, 0, 85` | PMS 2767 C |

**推荐配色组合（Approved Pairs）**：
- **浅色 / 暖白背景（`#FFFFFF` / `#F7F6F2`）**：使用 `*-color.svg`（深墨 + 朱红）。
- **深色背景（`#1C2331` / `#0E1526` / GitHub Dark Mode）**：使用 `*-dark.svg`（暖白 + 朱红）。
- **单色印刷 / 激光雕刻 / 视频半透明水印**：使用 `*-black.svg`、`*-white.svg` 或 `*-mono-1c2331.svg`。

---

## 5. 字体搭配建议（Typography）

- **标志文字**：已定制为纯矢量几何路径，**切勿**用系统字体重新键入替代标志。
- **中文标题与正文**：思源黑体（Noto Sans CJK SC，SIL OFL）/ 苹方（PingFang SC）。
- **英文与代码 UI**：Inter / SF Pro Display（正文与标题），JetBrains Mono / Menlo（CLI 与代码片段）。

---

## 6. 使用规范（Do's & Don'ts）

- **推荐**：保持等比缩放；在 GitHub README 中通过 `<picture>` 自动切换明暗版本；≤ 24 px 场景调用 `symbol/favicon.svg` 或 `symbol/favicon.ico`。
- **禁止**：不要拉伸变形；不要擅自更换色板外的配色；不要旋转图形；不要给标志叠加投影、描边、发光或渐变特效；不要拆散或改动锁排中图形与文字的相对比例；不要在杂乱照片上无衬底直接放置彩色版。

---

## 7. 快速接入示例（GitHub README 明暗自适应）

```html
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/bentoreel-horizontal-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/brand/bentoreel-horizontal-color.svg" />
    <img alt="BentoReel" src="./assets/brand/bentoreel-horizontal-color.svg" width="320" />
  </picture>
</p>
```

---

## 8. 交付核验与说明（Handover Notes）

- **SVG 质检**：主图形标与小尺寸切图均通过 `svg_audit.py` **100/100** 检测（0 `<text>`、0 滤镜、0 栅格嵌入、精确 0°/30°/90° 几何、`evenodd` 真实镂空）。
- **文件结构**：
  - `assets/brand/*.svg` — 全套彩色与深色主矢量文件（Symbol / Small / Horizontal / Stacked / Wordmark）
  - `assets/brand/png/` — 1200 px 透明背景主 PNG 文件
  - `assets/brand/symbol/` — 黑/白/单色 SVG + PNG、App Icon、Favicon、PWA 图标集、`site.webmanifest` 与 `head-snippet.html`
  - `assets/brand/horizontal/`、`stacked/`、`wordmark/` — 黑/白/单色 SVG + 高清 PNG 变体
  - `assets/brand/presentation/` — 交互式品牌提案板（`presentation.html`，含 GitHub README、App Icon、官网、终端、贴纸、社媒 6 大场景 Mockup）与多尺寸检验页（`preview.html`）
- **商标提示**：本工具无法保证商标查重，如计划注册商业商标，请在使用前通过官方商标数据库及以图搜图完成专业检索。
