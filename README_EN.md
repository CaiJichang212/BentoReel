<div align="center">
  <p>
    <img alt="BentoReel" src="./assets/brand/bentoreel-horizontal-adaptive.svg" width="320" />
  </p>
  <p>
    <strong>BentoReel v3.0 · A Thesis-Driven 16:9 Flagship Explainer Video Studio (Antigravity Plugin)</strong>
  </p>
  <p>
    <em>Powered by Remotion 4.x, dark/light editorial primitives, word-synced multi-driver TTS/SFX/auto-ducked BGM, deterministic AST/DOM QA, and an interactive Sidebar Player MCP App.</em>
  </p>

  <p>
    <a href="./README.md">简体中文</a> | <strong>English</strong>
  </p>

  <p>
    <a href="#releases"><img src="https://img.shields.io/badge/Version-v3.0.0-E05A3A?style=flat-square" alt="Version v3.0.0" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-green?style=flat-square" alt="License MIT" /></a>
    <a href="https://github.com/CaiJichang212/BentoReel/stargazers"><img src="https://img.shields.io/github/stars/CaiJichang212/BentoReel?style=flat-square&logo=github" alt="GitHub Stars" /></a>
    <a href="https://github.com/CaiJichang212/BentoReel/network/members"><img src="https://img.shields.io/github/forks/CaiJichang212/BentoReel?style=flat-square&logo=git" alt="GitHub Forks" /></a>
    <img src="https://img.shields.io/badge/Remotion-4.x-0B84F3?style=flat-square" alt="Remotion 4.x" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/pnpm-Workspace-F69220?style=flat-square&logo=pnpm&logoColor=white" alt="pnpm Workspace" />
    <img src="https://img.shields.io/badge/MCP_App-Sidebar_Player-1C2331?style=flat-square" alt="MCP App" />
  </p>

  <p>
    <a href="#positioning">v2.3 → v3.0 Shift</a> •
    <a href="#pillars">Four Technical Pillars</a> •
    <a href="#architecture">Workspace Layout</a> •
    <a href="#quick-start">Quick Start</a> •
    <a href="#benchmark">Benchmark Episode</a> •
    <a href="#releases">Releases</a> •
    <a href="#license">License</a>
  </p>
</div>

---

> **In one sentence**: BentoReel v3.0 transforms from a Python Pillow poster/GIF kit into a **flagship 16:9 deep-explanation video studio**—combining **Remotion 4.x + `@bentoreel/engine` + a dedicated MCP Server + an interactive Sidebar `@remotion/player` MCP App** to deliver **3–8 minute `1080p@60fps` videos** (with `30fps` preview and `4K` mastering), **zero-typo `<Still>` `16:9` (`2560×1440`) & `4:3` (`1920×1440`) covers**, and **timeline-aligned release copy**.

<a id="positioning"></a>
## 🧭 Positioning Shift (v2.3 → v3.0)

> Legacy `v2.3` (Python 7-module engine + 3:4 warm-white Bento posters + 2D XY-Cut spotlight GIFs) remains preserved on `main` and the `v2.3` Git tag. `v3.0` focuses exclusively on **thesis-driven, editorial-grade 16:9 explainer videos**.

| Dimension | v2.3 (Archived on `main`) | v3.0 (Current Flagship) |
| :--- | :--- | :--- |
| **Deliverables** | 3:4 2K poster + spotlight GIF + card-style MP4 + covers | **16:9 flagship MP4 + Remotion `<Still>` 16:9 & 4:3 covers + exact timestamped release copy** |
| **Format & Runtime** | `1080p@24fps`, `< 5 min` | **`1920×1080@60fps` default** (`1080p30`, `4k60`, `4k30` presets), **`3–8 min`** target |
| **Content Methodology** | Split source doc into `3–6` parallel cards | **Thesis-Driven Cognitive Penetration**: mandatory 3-Question Gate + 3 deep narrative arcs |
| **Visual Engine** | Python Pillow / NumPy / PyCairo | **Remotion 4.x + `@bentoreel/engine`**: Dark/Light editorial system + 10 deterministic primitives + custom `scenes/*.tsx` |
| **TTS & Audio Sync** | External single-pass WAV + sentence Viterbi DP | **4 pluggable TTS drivers + `20ms` silence-window crossfading + word/breath dual-layer aligner** (`useAnchorFrame`, `MotionSfx`, `AutoDuckedBgm`) |
| **QA & Review UX** | 4-turn one-way export + static contact sheet | **Double-Checkpoint Director Workflow** (plus `--auto` single-pass) + **AST / Chromium DOM / Contact Sheet Triple Gate** + **Sidebar Player MCP App** |
| **Repository Layout** | Monolithic Python scripts + `output/` | **Antigravity Plugin**: shared `engine/` + `mcp-server/` pnpm workspace with **zero duplicated `node_modules`** per episode |

---

<a id="pillars"></a>
## 🏛️ Four Technical Pillars

### 1. Thesis-Driven Cognitive Penetration & Double-Checkpoint Director Workflow

Instead of reading documentation bullet-by-bullet, [`skills/bentoreel/SKILL.md`](./skills/bentoreel/SKILL.md) enforces a **Cognitive Penetration 3-Question Gate** inside [`thesis.md`](./episodes/2026-12-21-agent-harness-paradox/thesis.md) before any `storyboard.json` is authored, then maps the single Core Thesis to one of three narrative arcs ([`narrative-arcs.md`](./skills/bentoreel/references/narrative-arcs.md)):

- **3-Question Gate**: (1) **Surface Myth / Consensus** → (2) **Underlying Constraint & Counter-Intuitive Truth** → (3) **Second-Order Consequence & Failure Boundary**.
- **Three Narrative Arcs**:
  - **Arc A · First-Principles Dissection**: Systems, algorithms, engineering, and science (counter-intuitive hook → legacy failure mode → layer-by-layer mechanism → extreme tradeoff → architectural philosophy).
  - **Arc B · Business Evolution & Game Theory**: Market dynamics, moats, and strategy (apparent winner → cost/niche asymmetry → inflection-point game theory → fragility → second-order endgame).
  - **Arc C · Mental Model & Contrast**: Methodologies, research papers, and cross-disciplinary synthesis (intuition trap → core formalization → thought experiment → real-world contrast → transferable rule).
- **Workflow Modes**:
  - **Double-Checkpoint Director Mode (Default)**: **Checkpoint 1** user sign-off on `thesis.md` + `storyboard.json` → TTS synthesis, custom `scenes/*.tsx`, and triple inspection gate → **Checkpoint 2** live review & accumulated frame annotations in the Sidebar Player → targeted hot-reload revisions → final render.
  - **Autonomous Single-Pass Mode (`--auto` / direct export)**: Runs end-to-end without pausing at Checkpoints 1–2 while still enforcing every script, AST, DOM, cover safe-area, and contact-sheet gate.

```mermaid
flowchart LR
    T["1. 3-Question Gate\nthesis.md + storyboard.json"] -->|"Checkpoint 1 Sign-off"| A["2. bentoreel_check_script\n& bentoreel_synthesize_audio"]
    A -->|"voiceover.wav + timeline.json"| S["3. Custom scenes/*.tsx\n+ covers/cover.config.json"]
    S --> Q["4. bentoreel_inspect_frames\nAST + Chromium DOM + Contact Sheet"]
    Q -->|"Checkpoint 2 Live Review & Notes"| P["5. bentoreel_open_player\nui://bentoreel/player.html"]
    P -.->|"Hot-Reload Scene Revisions"| S
    P -->|"Approve Export"| R["6. bentoreel_render_episode\n1080p60/4K MP4 + Covers + Copy"]
```

---

### 2. Dual-Tone Editorial Aesthetics & `@bentoreel/engine`

Built around [Visual & Tone Guide](./skills/bentoreel/references/visual-and-tone-guide.md) and [Remotion Best Practices](./skills/remotion-best-practices/SKILL.md), all components are strictly deterministic (zero `Math.random()`, zero CSS `transition`/`animation`):

- **Dual-Tone Optical System ([`engine/src/theme/index.ts`](./engine/src/theme/index.ts))**:
  - **Dark Optical (`darkTheme`)**: `#0B0F17` → `#111827` radial glow + frosted glass surfaces (`rgba(255,255,255,0.04)`) + Cyan `#38BDF8`, Amber `#FBBF24`, Emerald `#34D399`, Vermilion `#E05A3A` for hooks, black-box dissections, and high-contrast reveals.
  - **Warm Editorial (`lightTheme`)**: `#F7F6F2` warm cream + inline optical paper grain + `48px` architectural grid + `#FFFFFF` squircle panels and `#1C2331` ink for macro maps, causal contrasts, and synthesis.
- **10 Deterministic `@bentoreel/engine` Visual Primitives ([`engine/src/primitives/`](./engine/src/primitives/))**:
  1. `StageCanvas`: `1920×1080` dual-tone stage container with paper grain and architectural grid.
  2. `CameraRig`: `3840×2160` logical 2.5D virtual camera with spring-driven zoom/pan keyframes and deterministic velocity blur.
  3. `KineticTypography`: Word-by-word spring entrances and accent highlight glows for thesis statements and metrics.
  4. `TopologyFlow`: `@remotion/paths` SVG edge draw-on and moving pulse particles.
  5. `CausalLoop`: Reinforcing and balancing feedback loop arcs with animated arrowheads.
  6. `DataStage`: Animated `bars`, order-of-magnitude `scale`, and `line` charts with `tabular-nums` counters.
  7. `CodeAndFormulaBlock`: Monospace-safe CJK/Latin code & equation stage with automatic non-active line dimming.
  8. `EditorialMediaFrame`: Parallax media bezel enforcing strict `objectFit: "contain"` (never crops screenshots or diagrams).
  9. `EditorialSubtitleBar`: Clean single-line editorial subtitle bar highlighting the active spoken word.
  10. `ChapterProgressRail`: Minimal `4px` bottom chapter progress rail with live `MM:SS` chapter labels.
- **Zero-Typo `<Still>` Dual Covers ([`engine/src/covers/BilibiliCovers.tsx`](./engine/src/covers/BilibiliCovers.tsx))**:
  - `BilibiliCover16x9` (`2560×1440`) and `BilibiliCover4x3` (`1920×1440`) pair text-free AI optical backdrops with deterministic React vector typography, hard-enforcing a clear **bottom-right `22% × 28%` (`x >= 72%`, `y >= 78%`) safe zone** so Bilibili's duration badge never overlaps foreground content.

---

### 3. Pluggable Multi-Driver TTS, Silence-Window Splicing & Studio Audio

- **Pre-TTS Dual-Track Linter (`bentoreel_check_script`)**: Separates speakable `spokenText` (rejecting raw `%`, `$`, `->`, and markdown) from concise `screenText` (`<= 56` spoken units) and validates exact `anchorWords` substrings.
- **4 Pluggable TTS Drivers ([`mcp-server/src/tts/`](./mcp-server/src/tts/))**:
  - `volcengine-doubao` (Volcengine Doubao TTS with native word-level timestamps)
  - `google-gemini` (Google Gemini native audio TTS)
  - `edge-tts` (zero-credential fallback resolving local `edge-tts` or `uvx --from edge-tts edge-tts`)
  - `external-wav` (100% offline WAV ingestion normalized to `24kHz` mono 16-bit PCM)
- **Silence-Window `20ms` Crossfading**: Splits long 3–8 min scripts along chapter/beat boundaries, normalizes segment RMS loudness (`clamp(rmsTarget / rmsSeg, 0.75, 1.35)`), splices across natural silence windows with **`20ms` linear crossfades**, and adds `500ms` inter-chapter pauses plus a `1.2s` trailing silence pad.
- **Word-Level & Viterbi Aligner ([`mcp-server/src/aligner/`](./mcp-server/src/aligner/))**:
  - Combines native word timestamps (or spoken-unit interpolation) with RMS silence-window **Viterbi DP alignment** to emit strongly typed `timeline.json` (`words[]`, `beats[]`, `chapters[]`, `anchors{}`, `rmsEnvelope`, `bilibiliTimestamps[]`).
  - Scene components call **`useAnchorFrame("keyword")`** (sequence-local inside `<TransitionSeries>`, or `useAnchorFrameGlobal` at composition root) to synchronize reveals, camera pushes, bundled offline **`<MotionSfx>`** (`whoosh`, `tactile`, `glass`, `chapter`), and **`<AutoDuckedBgm>`** (`-13dB` idle / `-24dB` speech-ducked).

---

### 4. Dedicated MCP Server, Triple Deterministic Gate & Sidebar Player MCP App

[`mcp-server/src/index.ts`](./mcp-server/src/index.ts) exposes **9 MCP tools** (6 model/app-callable + 3 app-only) and the single-file interactive resource `ui://bentoreel/player.html`:

| MCP Tool | Visibility | Responsibility |
| :--- | :--- | :--- |
| `bentoreel_init_episode` | `["model"]` | Scaffolds `episodes/YYYY-MM-DD-<slug>/` linked to shared `@bentoreel/engine` |
| `bentoreel_check_script` | `["model"]` | Pre-TTS static check: blocks forbidden symbols, validates `anchorWords`, estimates duration |
| `bentoreel_synthesize_audio` | `["model"]` | Runs multi-driver TTS + `20ms` silence-window splicing + word/Viterbi alignment → `voiceover.wav` + `timeline.json` |
| `bentoreel_inspect_frames` | `["model"]` | **Triple Deterministic Gate**: AST determinism scan + Playwright Chromium DOM geometry scan + `video_audit_contact_sheet.png` |
| `bentoreel_open_player` | `["model", "app"]` | Opens or hot-reloads the Sidebar Player (`aux_pane` / `global`) with compact `< 200 KB` metadata |
| `bentoreel_render_episode` | `["model", "app"]` | Multi-core headless render (`1080p60`/`1080p30`/`4k60`/`4k30` MP4 + `<Still>` covers + release copy) with progress notifications |
| `bentoreel_app_get_bundle` | `["app"]` | Streams `127.0.0.1` loopback ESM bundle URL, asset base URL, `timeline`, and annotations to the Player UI |
| `bentoreel_app_list_episodes` | `["app"]` | Lists recent episodes and `lastEpisodeDir` for `global` / empty-state episode switching |
| `bentoreel_app_save_annotations` | `["app"]` | Persists accumulated frame director annotations to `<dataDir>/state.json` |

- **Triple Deterministic Gate ([`mcp-server/src/inspector/`](./mcp-server/src/inspector/))**:
  1. **AST Scan**: Blocks `Math.random`, `Date.now`, zero-arg `new Date()`, `performance.now`, `setTimeout`/`requestAnimationFrame`, CSS `transition`/`animation`/`@keyframes`, Tailwind `animate-*`, unguarded network calls, and missing `useAnchorFrame("...")` keys.
  2. **Chromium DOM Geometry Scan**: Compiles the episode via `esbuild` shared-deps shim and inspects `entry+15f`, `mid`, `exit-15f`, anchor frames, `Cover16x9` (`2560×1440`), and `Cover4x3` (`1920×1440`), failing on text truncation, viewport overflow (aware of `3840×2160` `CameraRig` world coordinates), sibling overlaps (`> 4 px²`), broken images, and bottom-right `22% × 28%` cover safe-area violations.
  3. **Contact Sheet**: Composites labeled sampled frames into `audit/video_audit_contact_sheet.png` for visual verification.
- **Interactive Sidebar Player MCP App (`ui://bentoreel/player.html`, [`mcp-server/ui/`](./mcp-server/ui/))**:
  - Bundled via Vite + `vite-plugin-singlefile` (`< 10 MiB`) and loaded over a strict `127.0.0.1` loopback HTTP ESM server (`default-src 'none'` CSP compliant, zero `eval` / `new Function`).
  - Registered on both `aux_pane` (`hideFloatingComposer: true`) and `global` entrypoints; features frame scrubbing, 30/60fps toggle, `MM:SS` chapter jump pills, `Video` / `Cover 16:9` / `Cover 4:3` tabs, safe-area grid overlay, and **accumulated frame director annotations** (`Attach Context` via `updateModelContext` and `Send Revision` via `sendMessage`).

---

<a id="architecture"></a>
## 📦 Zero-Duplicate `node_modules` Workspace Layout

Dependencies are installed once in the plugin workspace root; episode folders under `episodes/YYYY-MM-DD-<slug>/` contain **no `package.json` or `node_modules/`** and resolve `@bentoreel/engine` and Remotion 4.x directly from the shared workspace.

<details>
<summary><strong>Expand: Plugin workspace & lightweight episode directory tree</strong></summary>

```text
BentoReel/                                     # Antigravity Plugin source repository (v3.0)
├── plugin.json                                # Plugin manifest (name, displayName, version, logo, suggestedPrompts)
├── mcp_config.json                            # Registers bentoreel MCP server (${PLUGIN_ROOT} / ${PLUGIN_DATA})
├── package.json / pnpm-workspace.yaml         # pnpm workspace (packages: engine, mcp-server)
├── tsconfig.base.json                         # Shared TypeScript configuration
├── README.md / README_EN.md                   # Bilingual documentation
├── LICENSE                                    # MIT License
├── assets/
│   ├── logo.svg                               # Dark/light adaptive square plugin icon (256×256)
│   └── brand/                                 # Official BentoReel brand identity assets
├── skills/
│   ├── bentoreel/
│   │   ├── SKILL.md                           # Director skill: 3-Question Gate, 3 Arcs, checkpoints & red lines
│   │   └── references/                        # narrative-arcs.md / visual-and-tone-guide.md / covers-and-publishing.md
│   └── remotion-best-practices/
│       ├── SKILL.md                           # Remotion 4.x determinism & BentoReel workflow router
│       └── remotion-*/                        # Official rulebooks (markup / transitions / render / saas, etc.)
├── engine/                                    # @bentoreel/engine shared rendering runtime
│   ├── assets/                                # Offline synthesized SFX (sfx/*.wav) & ambient loop (bgm/editorial-ambient.wav)
│   └── src/
│       ├── schema/                            # Zod contracts (StoryboardSchema, TimelineSchema, etc.)
│       ├── theme/                             # darkTheme / lightTheme / FONT_STACKS / loadEditorialFonts / SPRING_PRESETS
│       ├── primitives/                        # 10 deterministic visual primitives
│       ├── audio/                             # Timeline/Chapter/Asset contexts, useAnchorFrame, MotionSfx, AutoDuckedBgm
│       ├── covers/                            # BilibiliCover16x9 & BilibiliCover4x3 (22%×28% safe zone)
│       └── runtime/                           # EpisodePlayerComposition & createEpisodeRegistry
├── mcp-server/                                # @bentoreel/mcp-server
│   ├── vite.config.ts                         # Single-file Player MCP App bundler config
│   ├── ui/                                    # @modelcontextprotocol/ext-apps + @remotion/player frontend
│   └── src/
│       ├── index.ts                           # MCP server entry & ui://bentoreel/player.html resource registration
│       ├── state.ts                           # <dataDir>/state.json persistence (recent episodes & annotations)
│       ├── tools/                             # 9 MCP tool implementations
│       ├── tts/                               # volcengine-doubao / google-gemini / edge-tts / external-wav
│       ├── aligner/                           # Script linter, 20ms silence-window splicer, Viterbi & word aligner
│       ├── inspector/                         # AST scanner + Playwright DOM scanner + Contact Sheet generator
│       ├── http/                              # 127.0.0.1 loopback ESM bundle & asset server
│       └── renderer/                          # @remotion/bundler + @remotion/renderer multi-core render pipeline
├── scripts/
│   └── verify_suite.ts                        # 6-gate automated verification suite (pnpm verify)
└── episodes/
    └── 2026-12-21-agent-harness-paradox/      # Verified flagship benchmark episode (zero node_modules)
        ├── thesis.md                          # Cognitive 3-Question Gate & Core Thesis
        ├── storyboard.json                    # 5-chapter dark/light dual-track storyboard
        ├── audio/                             # timeline.json (voiceover.wav generated locally / gitignored)
        ├── scenes/                            # ch01..ch05 custom React scenes
        ├── covers/cover.config.json           # 16:9 / 4:3 <Still> cover config
        ├── audit/                             # inspection-report.json & video_audit_contact_sheet.png
        └── deliverables/                      # Cover PNGs, release copy MD (MP4 generated locally / gitignored)
```

</details>

---

<a id="quick-start"></a>
## 🚀 Installation & Quick Start

### 1. Prerequisites
- **Node.js `>= 22`** and **`pnpm` `>= 10`**
- **`ffmpeg` & `ffprobe`** (WAV normalization, segment crossfading, and headless media encoding)
- **Chromium / Google Chrome** (Playwright Chromium or `/Applications/Google Chrome.app`, or override via `BENTOREEL_BROWSER_EXECUTABLE`)
- **Python `uv` / `edge-tts` (optional)**: When using the zero-credential `edge-tts` driver without a global `edge-tts` binary on `PATH`, BentoReel falls back to `uvx --from edge-tts edge-tts`

### 2. Install, Build & Verify the Workspace

```bash
# Clone the repository and install shared workspace dependencies (single node_modules)
git clone https://github.com/CaiJichang212/BentoReel.git
cd BentoReel
pnpm install

# Build @bentoreel/engine, @bentoreel/mcp-server, and the single-file Player UI
pnpm build

# Run typechecks, unit tests, and the 6-gate end-to-end verification suite
pnpm typecheck
pnpm test
pnpm verify
```

### 3. Install as an Antigravity Plugin

Root [`plugin.json`](./plugin.json) and [`mcp_config.json`](./mcp_config.json) are ready out of the box (`${PLUGIN_ROOT}` and `${PLUGIN_DATA}` are resolved by Antigravity):

```bash
mkdir -p ~/.gemini/config/plugins
ln -s "$(pwd)" ~/.gemini/config/plugins/bentoreel
```

### 4. TTS & Runtime Environment Variables

Configure credentials only for the TTS drivers you choose (`external-wav` works 100% offline; `edge-tts` needs no API keys):

| Variable | Driver / Component | Purpose |
| :--- | :--- | :--- |
| `VOLCENGINE_TTS_APPID` / `VOLCENGINE_TTS_ACCESS_TOKEN` | `volcengine-doubao` | Volcengine Doubao TTS credentials (supports native word timestamps) |
| `VOLCENGINE_TTS_CLUSTER` / `VOLCENGINE_TTS_VOICE` / `VOLCENGINE_TTS_ENDPOINT` | `volcengine-doubao` | Optional cluster (`volcano_tts` default), voice, and endpoint overrides |
| `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) | `google-gemini` | Google Gemini native audio TTS API key |
| `BENTOREEL_GEMINI_TTS_MODEL` / `BENTOREEL_GEMINI_TTS_VOICE` | `google-gemini` | Optional Gemini TTS model and voice overrides (`Kore` default) |
| `BENTOREEL_EDGE_TTS_BIN` | `edge-tts` | Optional explicit path to the `edge-tts` executable |
| `BENTOREEL_DATA_DIR` / `BENTOREEL_FFMPEG_BIN` / `BENTOREEL_BROWSER_EXECUTABLE` / `BENTOREEL_PLAYER_HTML` | MCP Server / Renderer | Optional overrides for state persistence, `ffmpeg` binary, browser path, and hot Player UI path |

---

<a id="benchmark"></a>
## 🏆 Verified Benchmark Episode (`2026-12-21-agent-harness-paradox`)

To validate the complete v3.0 pipeline end to end, the repository includes a full flagship episode: [`episodes/2026-12-21-agent-harness-paradox/`](./episodes/2026-12-21-agent-harness-paradox/).

- **Topic**: *随着大模型越来越强，Agent Harness对模型来说，是进步（正收益）还是退化（负收益）？* (*As Foundation Models Grow Stronger, Is an Agent Harness Net Positive or Net Negative?*)
- **Core Thesis ([`thesis.md`](./episodes/2026-12-21-agent-harness-paradox/thesis.md))**: Whether an Agent Harness helps or hurts stronger models depends on whether it **thinks for the model** or **verifies for the model**—*Compensatory Scaffolding* (hardcoded CoT/routing) turns net negative via over-constraining and context tax, whereas *Contractual Infrastructure* (sandboxes, deterministic AST/compiler/test gates, idempotent rollbacks) becomes a superlinear capability multiplier.
- **Measured Pipeline Metrics ([`inspection-report.json`](./episodes/2026-12-21-agent-harness-paradox/audit/inspection-report.json) & [`timeline.json`](./episodes/2026-12-21-agent-harness-paradox/audio/timeline.json))**:
  - **Spec & Duration**: `1920×1080 @ 60fps`, **`244.3s` (`14,658` frames)** across 5 alternating `dark` ↔ `light` chapters using `CameraRig`, `KineticTypography`, `TopologyFlow`, `CausalLoop`, `DataStage`, `CodeAndFormulaBlock`, `useAnchorFrame`, `MotionSfx`, and `AutoDuckedBgm`.
  - **Triple Gate Results**: **`39` sampled frames** inspected (chapter entry/mid/exit, anchor keyframes, and both `16:9` / `4:3` covers) with **`0` AST violations, `0` DOM truncation/overflow/overlap violations, and `0` cover safe-area violations**.

<details>
<summary><strong>Expand: Benchmark chapter timestamps, audit sheet & deliverables</strong></summary>

- **Timeline-Aligned Bilibili Chapters** (from [`发布文案.md`](./episodes/2026-12-21-agent-harness-paradox/deliverables/2026-12-21-agent-harness-paradox-发布文案.md)):
  - `00:00` 反直觉悖论：加了脚手架，强模型反而变蠢了？ (`dark` · [`ch01-surface-myth.tsx`](./episodes/2026-12-21-agent-harness-paradox/scenes/ch01-surface-myth.tsx))
  - `00:37` 正交二分：别把拐杖和刹车混为一谈 (`light` · [`ch02-orthogonal-split.tsx`](./episodes/2026-12-21-agent-harness-paradox/scenes/ch02-orthogonal-split.tsx))
  - `01:21` 退化解剖：过度约束与上下文税如何压垮强模型 (`dark` · [`ch03-overconstraint-tax.tsx`](./episodes/2026-12-21-agent-harness-paradox/scenes/ch03-overconstraint-tax.tsx))
  - `02:12` 正收益真相：契约性底座如何变成超线性放大器 (`light` · [`ch04-contractual-leverage.tsx`](./episodes/2026-12-21-agent-harness-paradox/scenes/ch04-contractual-leverage.tsx))
  - `03:13` 二阶演化法则：收敛到最小必要 Harness (`dark` · [`ch05-minimal-boundary.tsx`](./episodes/2026-12-21-agent-harness-paradox/scenes/ch05-minimal-boundary.tsx))
- **Verified Deliverables**:
  - Audit Contact Sheet: [`audit/video_audit_contact_sheet.png`](./episodes/2026-12-21-agent-harness-paradox/audit/video_audit_contact_sheet.png)
  - 16:9 Cover (`2560×1440`): [`deliverables/2026-12-21-agent-harness-paradox-封面-16x9.png`](./episodes/2026-12-21-agent-harness-paradox/deliverables/2026-12-21-agent-harness-paradox-封面-16x9.png)
  - 4:3 Cover (`1920×1440`): [`deliverables/2026-12-21-agent-harness-paradox-封面-4x3.png`](./episodes/2026-12-21-agent-harness-paradox/deliverables/2026-12-21-agent-harness-paradox-封面-4x3.png)
  - Titles, Tags & Timestamped Release Copy: [`deliverables/2026-12-21-agent-harness-paradox-发布文案.md`](./episodes/2026-12-21-agent-harness-paradox/deliverables/2026-12-21-agent-harness-paradox-发布文案.md)
  - 1080p60 Master MP4 (local build artifact, excluded from git via `.gitignore`): `episodes/2026-12-21-agent-harness-paradox/deliverables/2026-12-21-agent-harness-paradox-深度解读.mp4`

</details>

---

<a id="releases"></a>
## 📈 Releases

| Version | Highlights |
| :--- | :--- |
| **`v3.0.0`** | Rebuilt as a **16:9 flagship explainer video Antigravity Plugin**: shared `@bentoreel/engine` (Remotion 4.x, dark/light optical themes, 10 deterministic primitives, `useAnchorFrame` / `MotionSfx` / `AutoDuckedBgm`, `<Still>` `16:9` & `4:3` zero-typo covers with enforced `22% × 28%` bottom-right safe zone); dedicated `@bentoreel/mcp-server` (9 tools, 4 TTS drivers + `20ms` silence-window splicing + Viterbi/word aligner, AST + Chromium DOM + contact-sheet triple gate, multi-core headless renderer) and single-file Sidebar Player MCP App (`ui://bentoreel/player.html`); integrated `remotion-best-practices` + 3-Question Gate workflow and verified on the 244.3s benchmark episode |
| **[`v2.3`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.3)** | Hardened anti-tofu typography & engineering gates (`NotoSansCJK` mono priority + `font_supports_text()` + `U+FFFF` `.notdef` mask), unified `video_chapters_contact_sheet.png`, and `verify_suite.py` regression checks (archived on `main`) |
| **[`v2.2.1`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.2.1)** | Released official **BentoReel** brand kit (`assets/brand/`): Bento-B Play symbol, custom-outlined wordmark, and dark/light adaptive README logo headers |
| **[`v2.2`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.2)** | Rebranded to **BentoReel** and renamed the Python video package & CLI to `bentoreel` |
| **[`v2.1`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.1)** | Modularized the Python video engine into a 7-module acyclic DAG package and upgraded GIF spotlight detection to Dual-Cue + 2D XY-Cut |
| **[`v2.0`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.0)** | Upgraded to 4-turn concurrent DAG with algebraic layout, Viterbi DP alignment, and 24fps ROI animation |
| **[`v1.0`](https://github.com/CaiJichang212/BentoReel/releases/tag/v1.0)** | Initial release with warm-white Bento poster spec, spotlight GIF script, and 1080p video kit |

---

## 🤝 Contributing & Support

Issues and Pull Requests are welcome! Before submitting changes, please ensure the full build, typecheck, unit tests, and 6-gate verification suite pass:

```bash
pnpm build && pnpm typecheck && pnpm test && pnpm verify
```

If BentoReel helps your technical storytelling or AI Agent workflow, please consider giving it a **Star ⭐**!

[![Star History Chart](https://api.star-history.com/svg?repos=CaiJichang212/BentoReel&type=Date)](https://star-history.com/#CaiJichang212/BentoReel&Date)

---

<a id="license"></a>
## 📄 License

Released under the [MIT License](./LICENSE).
