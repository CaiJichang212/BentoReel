<div align="center">
  <p>
    <img alt="BentoReel" src="./assets/brand/bentoreel-horizontal-adaptive.svg" width="320" />
  </p>
  <p>
    <strong>Turn technical docs into Apple-style warm-white Bento posters, spotlight GIFs, and 1080p narrated reels</strong>
  </p>
  <p>
    <em>An AI Agent skill &amp; Python engine for 2K adaptive Bento posters, 2D XY-Cut spotlight GIFs, 1080p DP-aligned narrated videos, and dual-ratio Bilibili covers in a 4-turn concurrent DAG workflow.</em>
  </p>

  <p>
    <a href="./README.md">简体中文</a> | <strong>English</strong>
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
    <a href="#features">Features</a> •
    <a href="#architecture">Architecture</a> •
    <a href="#benchmarks">Benchmarks</a> •
    <a href="#quick-start">Quick Start</a> •
    <a href="#cli-reference">CLI &amp; Layout</a> •
    <a href="#releases">Releases</a> •
    <a href="#license">License</a>
  </p>
</div>

---

> **In one sentence**: Feed in technical notes, official docs, or research topics → run a 4-turn concurrent DAG with deterministic code gates → deliver on-demand or full-suite **3:4 2K adaptive Bento posters, 576×768 card-spotlight GIFs, 1920×1080 24fps narrated videos, 16:9 + 4:3 covers, and timestamped publishing copy**.

<a id="features"></a>
## ✨ Key Features

- **On-Demand Routing + 4-Turn Concurrent DAG**: Supports single-deliverable shortcuts (poster-only, poster+GIF, video-only) or full-suite delivery with parallel generative calls, `MUST` quality invariants, and `IF-1`–`IF-6` conditional gates.
- **Dual-Cue + 2D XY-Cut Adaptive GIF Spotlight Engine**: Automatically detects `3–6+` symmetric or asymmetric cards (`1+2`, `2×2`, `1|2` row-span, `2+3`, `3×2`) plus optional bottom banners; streams directly through an in-memory FFmpeg `rawvideo` pipe (zero temp PNGs) and appends a `[BOX-AUDIT]` contact-sheet verification tile.
- **7-Module Acyclic DAG Video Engine (`bentoreel`)**:
  - **Algebraic Zero-Overflow Layout & Anti-Tofu Glyph Gate**: `layout_vstack`, `layout_hstack`, `layout_grid`, `layout_bento`, `draw_pill_flow`, and `assert_inside` compute exact coordinates; `NotoSansCJK` mono priority + `font_supports_text()` cross-platform fallback + `U+FFFF` `.notdef` mask `assert_safe_glyphs()` deterministically block missing-glyph tofu boxes at build time.
  - **Acoustic Alignment & Pre-TTS Gate**: `check-beats` statically blocks untranscribed symbols and banned glyphs; `validate_tts_wav` + symmetric Viterbi DP silence alignment + `1.2s` tail padding eliminate linear duration drift; `splice-wav` patches single lines across silence with `20ms` crossfade.
  - **Two-Tier Caching + Zero-Copy Encoding + 24fps ROI Animation**: Static segments encode via zero-copy frame reuse, while dynamic diagrams attach `roi_animator` / `CairoViewport` with automatic bitrate guardrails (`-crf 20 -maxrate 2M -bufsize 4M`).
- **Automated End-to-End Verification (`scripts/verify_suite.py`)**: Single-command validation covering 7-module DAG lint, PIL-blocked zero-dependency CLI startup, 5 GIF topologies (`mean_iou = 1.0`), and full 1080p audio/video encoding self-test.

---

<a id="architecture"></a>
## 📐 Architecture & Workflow

```mermaid
flowchart LR
    T1["Turn 1 Research & Dual Script\ncheck-beats Static Gate"] --> T2["Turn 2 Parallel Assets\n2K Poster / Covers / Single TTS"]
    T2 --> T3["Turn 3 Audit & Synthesis\nXY-Cut GIF + build_video"]
    T3 -.->|Partial Box Override / Splice| T3
    T3 --> T4["Turn 4 Contact Sheet & Ship\nBOX-AUDIT + Timestamps"]
```

---

<a id="benchmarks"></a>
## ⚡ Before vs. After

| Area | Traditional Scripts / Manual Workflow | BentoReel v2.3 |
| :--- | :--- | :--- |
| **Poster-to-GIF Box Detection** | Hardcoded 2×2 coordinates break on asymmetric or 5-card layouts | Dual-Cue + 2D XY-Cut adapts to `3–6+` cards (`mean_iou = 1.0` across 5 topologies) |
| **GIF Frame Encoding** | Writes hundreds of temporary PNGs to disk before FFmpeg | 100% in-memory `rawvideo` single-pass pipe + `[BOX-AUDIT]` final tile |
| **1080p Layout & Typography** | Magic Y-offsets overflow; Latin-only mono fonts render CJK as `□` tofu | Algebraic solvers + `NotoMonoCJK` / `font_supports_text` fallback + `.notdef` `assert_safe_glyphs` + vector badges |
| **Narration & Subtitle Sync** | Character-ratio slicing causes drift; minor fixes need full TTS reruns | Symmetric Viterbi DP silence alignment + `splice-wav` 20ms crossfade patching |
| **Modularity & Startup** | Monolithic 1,500-line script forces Pillow even for text checks | 7-module acyclic DAG package + lazy `__init__.py` + JSON CLI + `verify_suite.py` |

---

<a id="quick-start"></a>
## 🚀 Quick Start

### 1. Prerequisites
- **Python 3.10+** (audio/text CLI subcommands such as `check-beats`, `validate-wav`, and `splice-wav` run with zero third-party packages)
- **Rendering stack**: `Pillow`, `numpy`, `ffmpeg` (optional `pycairo` for vector viewport animations)

### 2. Clone the Repository
```bash
git clone https://github.com/CaiJichang212/BentoReel.git
cd BentoReel
```

### 3. Run the Verification Suite
```bash
python3 scripts/verify_suite.py
```

### 4. Minimal Usage Examples
```bash
# 1) Statically validate dual-track beats.json and emit clean TTS script
PYTHONPATH=scripts python3 -m bentoreel check-beats beats.json --emit-tts-text tts.txt

# 2) Convert any 3:4 Bento poster into a looping spotlight GIF + BOX-AUDIT sheet
python3 scripts/animate_bento_poster_gif.py --poster poster.jpg --out poster_focus.gif --workdir work/

# 3) Run the 1080p video template self-test (two-tier cache + DP sync + MP4 encode)
python3 scripts/episode_template.py --self-test
```

---

<a id="cli-reference"></a>
## 🔧 CLI Reference & Project Structure

<details>
<summary><strong>Expand: CLI subcommands and repository tree</strong></summary>

### `python3 -m bentoreel <subcommand>`

| Subcommand | Key Arguments | Purpose (emits single-line JSON summary) |
| :--- | :--- | :--- |
| `check-beats` | `<beats_json> [--emit-tts-text <txt>]` | Pre-TTS static check for untranscribed symbols & banned glyphs; optionally emits TTS text |
| `validate-wav` | `<wav> --beats <json> [--max-drift 0.14]` | Validates TTS WAV duration drift, clipping, and trailing silence |
| `splice-wav` | `<wav_a> <t_a> <wav_b> <t_b> <out_wav>` | Splices two WAVs across silence with 20ms crossfade and RMS matching |
| `catalog` | `<out_png> <label=path ...>` | Generates a checkerboard contact sheet for official visual assets |

### Repository Tree

```text
BentoReel/
├── SKILL.md                               # 4-turn DAG workflow & rule-enforcement matrix
├── README.md                              # Simplified Chinese documentation
├── README_EN.md                           # English documentation
├── LICENSE                                # MIT License
├── references/                            # 1-hop L3 reference documents
│   ├── prompts-and-packaging.md           # 3:4 adaptive poster, 16:9+4:3 covers & copy templates
│   └── troubleshooting-and-io.md          # Anti-hotlink fallback, local/VM archive I/O & box overrides
└── scripts/
    ├── animate_bento_poster_gif.py        # Dual-Cue + 2D XY-Cut adaptive spotlight GIF engine
    ├── episode_template.py                # Executable 1080p video template with self-test mode
    ├── verify_suite.py                    # Architecture lint, 5 GIF topologies & video/audio suite
    └── bentoreel/                         # 7-module acyclic DAG video engine package
        ├── __init__.py                    # 1-hop public API signatures & lazy Pillow/Cairo loader
        ├── __main__.py                    # Unified JSON CLI entry point
        ├── theme.py                       # Warm-white palette, dual-OS fonts, glyph & box assertions
        ├── layout.py                      # Algebraic solvers (vstack/hstack/grid/bento)
        ├── audio.py                       # Beat gate, WAV validation, splicing & Viterbi DP sync
        ├── components.py                  # Bento cards, pill flows, headers, CJK wrap & metric bars
        ├── assets.py                      # White-strip RGBA cleaner, edge-sampled frames & catalog
        ├── roi.py                         # 24fps NumPy ROI effects & PyCairo dirty-rect viewport
        └── pipeline.py                    # Two-tier baking, zero-copy FFmpeg pipe & build_video()
```

</details>

---

<a id="releases"></a>
## 📈 Releases

| Version | Highlights |
| :--- | :--- |
| **[`v2.3`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.3)** | Hardened anti-tofu typography & engineering gates: `NotoSansCJK` mono priority + `font_supports_text()` automatic fallback + `U+FFFF` `.notdef` mask static check; unified `video_chapters_contact_sheet.png` output & adaptive 0/1-based chapter indexing; added `__init__.py` signature parity lint, anti-tofu regression checks, and cover-image filtering to `verify_suite.py`; tightened `SKILL.md` with context-hygiene evidence gate |
| **[`v2.2.1`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.2.1)** | Added official **BentoReel** brand identity kit (`assets/brand/`): Bento-B Play vector symbol, zero-dependency custom-outlined wordmark, Bento Ink `#1C2331` + Reel Vermilion `#E05A3A` palette, full SVG/PNG/Favicon/App Icon exports, interactive presentation board, and brand guidelines; embedded dark/light adaptive logo headers in bilingual READMEs |
| **[`v2.2`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.2)** | Rebranded to **BentoReel**; renamed the core Python video engine package & CLI from `bento_video_kit` to `bentoreel` (`python3 -m bentoreel`); updated bilingual docs, templates, and architecture lint guards |
| **[`v2.1`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.1)** | Modularized the video engine into a 7-module acyclic DAG package (now `bentoreel`) with unified CLI & `episode_template.py`; upgraded GIF engine to Dual-Cue + 2D XY-Cut adaptive `3–6+` card detection; added `verify_suite.py` |
| **[`v2.0`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.0)** | Upgraded to 4-turn concurrent DAG + L3 references; added algebraic layout, global DP beat alignment, two-tier caching, 24fps ROI animation, and in-memory GIF streaming |
| **[`v1.0`](https://github.com/CaiJichang212/BentoReel/releases/tag/v1.0)** | Initial release with warm-white Bento poster spec, spotlight GIF script, and 1080p video kit |

---

## 🤝 Contributing & Support

Issues and Pull Requests are welcome! Please run the verification suite before submitting changes:

```bash
python3 scripts/verify_suite.py
```

If this project helps your creative or AI Agent workflow, please consider giving it a **Star ⭐**!

[![Star History Chart](https://api.star-history.com/svg?repos=CaiJichang212/BentoReel&type=Date)](https://star-history.com/#CaiJichang212/BentoReel&Date)

---

<a id="license"></a>
## 📄 License

Released under the [MIT License](./LICENSE).
