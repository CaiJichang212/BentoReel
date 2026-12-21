<div align="center">
  <p>
    <img alt="BentoReel（格映）" src="./assets/brand/bentoreel-horizontal-adaptive.svg" width="320" />
  </p>
  <p>
    <strong>格映 · 把硬核文档，一键变成 Apple 级暖白 Bento 科普海报、聚焦 GIF、1080p 配音短片与 B 站双封面发布包</strong>
  </p>
  <p>
    <em>Turn technical notes and official docs into Apple-style warm-white Bento posters, 2D XY-Cut spotlight GIFs, 1080p DP-aligned narrated reels, and dual-ratio Bilibili covers.</em>
  </p>

  <p>
    <strong>简体中文</strong> | <a href="./README_EN.md">English</a>
  </p>

  <p>
    <a href="https://github.com/CaiJichang212/BentoReel/releases/tag/v2.3"><img src="https://img.shields.io/badge/Version-v2.3-blue?style=flat-square" alt="Version" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-green?style=flat-square" alt="License" /></a>
    <a href="https://github.com/CaiJichang212/BentoReel/stargazers"><img src="https://img.shields.io/github/stars/CaiJichang212/BentoReel?style=flat-square&logo=github" alt="GitHub Stars" /></a>
    <a href="https://github.com/CaiJichang212/BentoReel/network/members"><img src="https://img.shields.io/github/forks/CaiJichang212/BentoReel?style=flat-square&logo=git" alt="GitHub Forks" /></a>
    <img src="https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python" />
    <img src="https://img.shields.io/badge/FFmpeg-Zero--Copy_Pipe-007808?style=flat-square&logo=ffmpeg&logoColor=white" alt="FFmpeg" />
  </p>

  <p>
    <a href="#features">核心特性</a> •
    <a href="#architecture">架构流程</a> •
    <a href="#benchmarks">效能对比</a> •
    <a href="#quick-start">快速开始</a> •
    <a href="#cli-reference">CLI 与目录</a> •
    <a href="#releases">版本演进</a> •
    <a href="#license">开源协议</a>
  </p>
</div>

---

> **一句话定位**：输入技术笔记 / 官方文档 / 考据主题 → 经 4 回合高并发 DAG 与确定性代码门禁 → 按需直出或全套交付 **3:4 2K 自适应 Bento 海报、576×768 逐卡聚焦 GIF、1920×1080 24fps 极客配音短视频、B 站 16:9 + 4:3 双封面与精准空降时间戳文案**。

<a id="features"></a>
## ✨ 核心特性

- **按需裁剪路由 + 4 回合高并发 DAG**：支持「仅海报」「仅海报+GIF」「仅视频」「全套交付」按需裁剪；无依赖重资产同轮并发生成，配套 `MUST` 质量红线与 `IF-1` ~ `IF-6` 条件触发门禁。
- **Dual-Cue + 2D XY-Cut 自适应 GIF 聚焦引擎**：彻底摆脱固定 2×2 四宫格限制，原生检测 `3~6+` 张对称与异形卡片（`1+2`、`2×2`、`1|2` Row-Span、`2+3`、`3×2`）及可选底栏；全内存单通道 FFmpeg 管道压制（零临时 PNG 刷盘），并在末格输出 `[BOX-AUDIT]` 框线核验拼图。
- **7 模块无环 DAG 视频引擎（`bentoreel`）**：
  - **代数零越界排版与防缺字门禁**：`layout_vstack` / `layout_hstack` / `layout_grid` / `layout_bento` + `draw_pill_flow` + `assert_inside` 代数求解坐标；`NotoSansCJK` 等宽首选 + `font_supports_text()` 跨平台自动回退 + `U+FFFF` `.notdef` 掩码构建期静态拦截，彻底杜绝中英指标缺字豆腐块与断词碎裂。
  - **声学定轴与前置门禁**：`check-beats` 静态拦截未转写符号与违禁字形；`validate_tts_wav` + 对称 Viterbi DP 真实静音定轴 + 尾部 `1.2s` 垫片，拒绝按字数占比线性硬切；支持 `splice-wav` 静音窗交叉淡化局部补录。
  - **两级缓存 + 真零拷贝压制 + 24fps ROI 动效**：静态片段走零拷贝流直出，动态路由/进度条/粒子片段按需挂载 `roi_animator` / `CairoViewport` 并自动启用码率护栏（`-crf 20 -maxrate 2M -bufsize 4M`）。
- **开箱即用的自动化验证套件**：内置 `scripts/verify_suite.py`，一条命令验证 7 模块无环依赖、PIL 阻断零依赖 CLI 启动、5 种 GIF 拓扑（实测 `mean_iou = 1.0`）以及 1080p 音视频端到端压制。

---

<a id="architecture"></a>
## 📐 架构与工作流

```mermaid
flowchart LR
    T1["Turn 1 考据与双轨讲稿\ncheck-beats 静态门禁"] --> T2["Turn 2 重资产并发\n2K 海报 / 双封面 / 单次 TTS"]
    T2 --> T3["Turn 3 视听实证与合成\nXY-Cut GIF + build_video"]
    T3 -.->|局部框覆盖 / 静音补录| T3
    T3 --> T4["Turn 4 拼图终检与归档\nBOX-AUDIT + B 站时间戳"]
```

---

<a id="benchmarks"></a>
## ⚡ 实战效能对比

| 维度 | 传统人工 / 脚本拼接痛点 | BentoReel（格映）v2.3 |
| :--- | :--- | :--- |
| **海报转聚焦 GIF 测界** | 写死四宫格比例，遇到异形/5 卡/无底栏海报必跨区吞字 | Dual-Cue + 2D XY-Cut 自适应检测 `3~6+` 卡，5 类拓扑回归 `mean_iou = 1.0` |
| **GIF 帧合成与 I/O** | 落地数百张临时 PNG 再调 FFmpeg，磁盘 I/O 高且易残留 | 全内存 `rawvideo` 单通道管道压制，零临时帧 + 末格 `[BOX-AUDIT]` 核验 |
| **1080p 排版与字体** | 手算魔术坐标易越界、西文等宽字体缺汉字变 `□` 豆腐块、英文跨行切碎 | 代数布局求解 + `NotoMonoCJK` 首选 / `font_supports_text` 自动回退 + `.notdef` 掩码 `assert_safe_glyphs` + 矢量徽标 |
| **口播字幕与画面同步** | 按字数线性切分导致气口漂移、改一字需整篇重录 TTS | 对称 Viterbi DP 真实静音定轴 + `splice-wav` 20ms 交叉淡化局部补录 |
| **依赖与可维护性** | 1500+ 行单文件脚本耦合重，纯文本检查也要拉起 Pillow | 7 模块无环 DAG 包 + 懒加载 `__init__.py` + 统一 JSON CLI + `verify_suite.py` |

---

<a id="quick-start"></a>
## 🚀 快速开始

### 1. 环境准备
- **Python 3.10+**（纯文本/音频 CLI 如 `check-beats`、`validate-wav`、`splice-wav` 零第三方依赖）
- **图像与视频渲染依赖**：`Pillow`、`numpy`、`ffmpeg`（可选 `pycairo` 用于高级矢量视口动效）

### 2. 获取仓库（或作为 Agent Skill 挂载）
```bash
git clone https://github.com/CaiJichang212/BentoReel.git
cd BentoReel
```

### 3. 一键运行端到端验证套件
```bash
python3 scripts/verify_suite.py
```

### 4. 常用单步命令示例
```bash
# 1) 静态校验双轨讲稿 beats.json 并导出 TTS 口播纯文本
PYTHONPATH=scripts python3 -m bentoreel check-beats beats.json --emit-tts-text tts.txt

# 2) 将 3:4 Bento 海报转为自适应逐卡聚焦 GIF（并生成 BOX-AUDIT 拼图）
python3 scripts/animate_bento_poster_gif.py --poster poster.jpg --out poster_focus.gif --workdir work/

# 3) 运行 1080p 短视频模板自测（两级缓存 + DP 定轴 + MP4 压制 + 抽帧拼图）
python3 scripts/episode_template.py --self-test
```

---

<a id="cli-reference"></a>
## 🔧 CLI 工具链与目录结构

<details>
<summary><strong>点击展开：bentoreel CLI 子命令速查、核心 API 与项目目录树</strong></summary>

### `python3 -m bentoreel <subcommand>`

| 子命令 | 关键参数 | 核心作用（统一输出单行 JSON 摘要） |
| :--- | :--- | :--- |
| `check-beats` | `<beats_json> [--emit-tts-text <txt>]` | TTS 前置静态拦截未转写符号与违禁字形，可选导出纯口播稿 |
| `validate-wav` | `<wav> --beats <json> [--max-drift 0.14]` | 校验 TTS 音频时长漂移、削波与尾音完整性 |
| `splice-wav` | `<wav_a> <t_a> <wav_b> <t_b> <out_wav>` | 在自然静音窗执行 20ms 交叉淡化 + RMS 对齐局部拼接 |
| `catalog` | `<out_png> <label=path ...>` | 生成棋盘格一手官方素材核验拼图（`official_assets_catalog.png`） |

### 项目目录结构

```text
BentoReel/
├── SKILL.md                               # 4 回合高并发 DAG 规范与规则-强制矩阵
├── README.md                              # 简体中文文档
├── README_EN.md                           # English documentation
├── LICENSE                                # MIT 开源协议
├── references/                            # 按需单跳 L3 参考文档
│   ├── prompts-and-packaging.md           # 3:4 自适应海报与 B 站双封面提示词及发布文案模板
│   └── troubleshooting-and-io.md          # 防盗链图源回退、本地/沙盒归档协议与 GIF 局部框覆盖
└── scripts/
    ├── animate_bento_poster_gif.py        # Dual-Cue + 2D XY-Cut 自适应聚焦 GIF 引擎
    ├── episode_template.py                # 1080p 短视频可执行标准模板（含自测模式）
    ├── verify_suite.py                    # 架构 Lint + 5 拓扑 GIF + 音视频端到端验证套件
    └── bentoreel/                         # 7 模块无环 DAG 视频引擎包
        ├── __init__.py                    # 单跳全量 API 签名与 Pillow/Cairo 懒加载入口
        ├── __main__.py                    # 统一 JSON CLI 入口
        ├── theme.py                       # 暖白调色板、双 OS 字体探测、安全字形与边界断言
        ├── layout.py                      # 代数布局求解器（vstack/hstack/grid/bento）
        ├── audio.py                       # beats 门禁、WAV 质检、静音拼接与 Viterbi DP 定轴
        ├── components.py                  # Bento 卡片、胶囊流、顶栏、中英混排、矢量徽标与指标条
        ├── assets.py                      # RGBA 去白底、边缘采样 contain 画框与素材拼图
        ├── roi.py                         # 24fps NumPy ROI 动效与 PyCairo 脏矩形视口
        └── pipeline.py                    # 两级缓存、字幕条烘焙、真零拷贝 MP4 压制与 build_video()
```

</details>

---

<a id="releases"></a>
## 📈 版本演进

| 版本 | 核心里程碑 |
| :--- | :--- |
| **[`v2.3`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.3)** | 强化防缺字与工程门禁：`NotoSansCJK` 等宽首选 + `font_supports_text()` 自动回退 + `U+FFFF` `.notdef` 掩码构建期拦截；统一 `video_chapters_contact_sheet.png` 输出与 0/1 起始章节编号自适应；`verify_suite.py` 新增 `__init__.py` 签名一致性静态校验、防豆腐块回归测试与封面图自动过滤；精简 `SKILL.md` 并新增上下文卫生门禁 |
| **[`v2.2.1`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.2.1)** | 发布 **BentoReel（格映）** 官方品牌视觉套件（`assets/brand/`）：全新 Bento-B Play 矢量标志、零字体依赖定制轮廓文字标、深墨蓝灰 `#1C2331` + 朱红 `#E05A3A` 配色、全套 SVG/PNG/Favicon/App Icon、交互式提案板与一页式品牌规范；双语 README 顶部接入明暗自适应 Logo |
| **[`v2.2`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.2)** | 品牌全面升级为 **BentoReel（格映）**；核心 Python 视频引擎包与 CLI 重命名为 `bentoreel`（`python3 -m bentoreel`）；同步升级双语文档、模板与防回归校验 |
| **[`v2.1`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.1)** | 将核心视频引擎拆分为 7 模块无环 DAG 包（现 `bentoreel`）并新增统一 CLI 与 `episode_template.py`；GIF 升级 Dual-Cue + 2D XY-Cut 自适应 `3~6+` 卡寻界；新增 `verify_suite.py` 自动化验证套件 |
| **[`v2.0`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.0)** | 重构为 4 回合高并发 DAG + L3 按需参考文档；引入代数零越界排版、全局 DP 声学定轴、两级缓存与 24fps ROI 动效管道、内存流 GIF 编码 |
| **[`v1.0`](https://github.com/CaiJichang212/BentoReel/releases/tag/v1.0)** | 首个完整版本发布，建立暖白 Bento 海报、聚焦 GIF 与 1080p 配音科普短视频基础工作流 |

---

## 🤝 参与贡献与支持

欢迎提交 Issue 或 Pull Request！提交改动前请确保全量验证套件通过：

```bash
python3 scripts/verify_suite.py
```

如果这个项目对你的内容创作或 Agent 工作流有帮助，欢迎点一颗 **Star ⭐** 支持持续迭代！

[![Star History Chart](https://api.star-history.com/svg?repos=CaiJichang212/BentoReel&type=Date)](https://star-history.com/#CaiJichang212/BentoReel&Date)

---

<a id="license"></a>
## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 协议开源。
