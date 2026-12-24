<div align="center">
  <p>
    <img alt="BentoReel（格映）" src="./assets/brand/bentoreel-horizontal-adaptive.svg" width="320" />
  </p>
  <p>
    <strong>格映 v3.0 · 命题驱动的 16:9 旗舰级深度解读视频创作工作室（Antigravity Plugin）</strong>
  </p>
  <p>
    <em>A flagship 16:9 thesis-driven explainer video studio powered by Remotion 4.x, dark/light editorial primitives, word-synced multi-driver TTS/SFX/auto-ducked BGM, deterministic AST/DOM QA, and an interactive Sidebar Player MCP App.</em>
  </p>

  <p>
    <strong>简体中文</strong> | <a href="./README_EN.md">English</a>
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
    <a href="#positioning">定位跃迁</a> •
    <a href="#pillars">四大技术支柱</a> •
    <a href="#architecture">零重复仓库架构</a> •
    <a href="#quick-start">安装与快速开始</a> •
    <a href="#benchmark">标杆样片实证</a> •
    <a href="#releases">版本演进</a> •
    <a href="#license">开源协议</a>
  </p>
</div>

---

> **一句话定位**：从 `v2.3` 的 Python Pillow 静态卡片/海报/GIF 管线全面升维为 **16:9 旗舰深度解读视频工作室**——以 **Remotion 4.x + `@bentoreel/engine` 共享引擎 + 专属 MCP Server + 侧边栏交互式 `@remotion/player` MCP App** 为底座，直出 **3–8 分钟 `1080p@60fps` 成片**（支持 `30fps` 预览与 `4K` 母带）、**`<Still>` `16:9`（`2560×1440`）+ `4:3`（`1920×1440`）零错字双封面**，以及与真实音轨逐秒对齐的 **空降时间戳发布文案**。

<a id="positioning"></a>
## 🧭 从 v2.3 到 v3.0：定位跃迁

> 旧版 `v2.3`（Python 7 模块视频引擎 + 3:4 暖白 Bento 海报 + XY-Cut 聚焦 GIF）由 `v2.3` Git Tag 与 `main` 分支完整保留；`v3.0` 全面聚焦 **「既有认知深度、又有电影级社论质感」的 16:9 长视频单一主航道**。

| 维度 | v2.3（已归档） | v3.0 格映（当前主线） |
| :--- | :--- | :--- |
| **核心交付物** | 3:4 2K 海报 + 聚焦 GIF + 卡片式 MP4 + 双封面 | **16:9 深度解读视频 MP4 + Remotion `<Still>` 16:9 / 4:3 双封面 + 精确时间戳发布文案** |
| **画幅与体量** | `1080p@24fps`，`< 5 分钟` | **默认 `1920×1080@60fps`**（可选 `1080p30` / `4k60` / `4k30`），主力 **`3–8 分钟`** |
| **内容方法论** | 按源文档拆 `3–6` 张并列卡片 | **命题驱动（Thesis-Driven）认知穿透**：先过「三问门禁」提炼唯一核心论点，再匹配三大叙事弧线 |
| **视觉与动效引擎** | Python Pillow / NumPy / PyCairo | **Remotion 4.x + `@bentoreel/engine`**：明暗双态光学系统 + 10 个确定性 React 原语 + 单期定制 `scenes/*.tsx` |
| **TTS 与视听同步** | 单次外部 WAV + 句级 Viterbi DP | **4 驱动可插拔 TTS + 静音窗 `20ms` 交叉淡化 + 字词/气口双层定轴**（`useAnchorFrame`、`MotionSfx`、`AutoDuckedBgm`） |
| **质检与审片体验** | 4 回合单向直出 + 静态抽帧拼图 | **双卡点导演工作流**（支持 `--auto` 一键直出）+ **AST / Chromium DOM / 拼图三重门禁** + **侧边栏交互式 Player MCP App** |
| **工程组织** | 单仓 Python 脚本 + `output/` | **Antigravity 原生插件**：共享 `engine/` + `mcp-server/` pnpm Workspace + **零重复 `node_modules`** 轻量剧集目录 |

---

<a id="pillars"></a>
## 🏛️ 四大技术支柱

### 1. 命题驱动的认知穿透与双卡点导演工作流

拒绝“念说明书式”的浅层罗列。主技能 [`skills/bentoreel/SKILL.md`](./skills/bentoreel/SKILL.md) 强制要求在撰写分镜前先完成 [`thesis.md`](./episodes/2026-12-21-agent-harness-paradox/thesis.md) 的 **「认知穿透三问门禁」**，并将唯一核心论点（Core Thesis）路由至三套深度叙事弧线之一（详见 [`narrative-arcs.md`](./skills/bentoreel/references/narrative-arcs.md)）：

- **认知穿透三问**：① **表象共识（Surface Myth）** → ② **底层约束与反直觉真相（Underlying Constraint）** → ③ **二阶推论与失效边界（Second-Order Boundary）**。
- **三大叙事弧线**：
  - **Arc A · 第一性原理拆解型**：适用系统架构、算法、工程与科学议题（反直觉破题 → 旧方案死穴 → 底层机制剥离 → 极值权衡 → 架构升维）。
  - **Arc B · 商业演化与博弈推演型**：适用产业格局、护城河与产品战略（表象赢家 → 成本/生态位不对称 → 拐点博弈 → 脆弱点 → 二阶终局）。
  - **Arc C · 思想模型与认知对照型**：适用方法论、研究论文与跨学科深度解读（直觉陷阱 → 核心心智模型 → 极端思想实验 → 正反对照 → 可迁移准则）。
- **工作流模式**：
  - **默认双卡点导演模式（Double-Checkpoint Director Mode）**：**卡点 1** 确认 `thesis.md` 与双轨 `storyboard.json` → 合成配音、编写定制 `scenes/*.tsx`、通过三重质检 → **卡点 2** 在侧边栏 Player 实时审片并积累按帧批注 → 修订热更新后终版渲染。
  - **全自动单通模式（`--auto` / 「直接导出」）**：端到端自动执行全流程，依然严格执行脚本校验、AST/DOM/安全区门禁与接触表拼图自检。

```mermaid
flowchart LR
    T["1. 认知穿透三问\nthesis.md + storyboard.json"] -->|"卡点 1 确认"| A["2. bentoreel_check_script\n& bentoreel_synthesize_audio"]
    A -->|"voiceover.wav + timeline.json"| S["3. 定制 scenes/*.tsx\n+ covers/cover.config.json"]
    S --> Q["4. bentoreel_inspect_frames\nAST + Chromium DOM + Contact Sheet"]
    Q -->|"卡点 2 侧边栏审片 & 按帧批注"| P["5. bentoreel_open_player\nui://bentoreel/player.html"]
    P -.->|"按帧修订热更新"| S
    P -->|"拍板导出"| R["6. bentoreel_render_episode\n1080p60/4K MP4 + 双封面 + 文案"]
```

---

### 2. 明暗双态电影级社论美学与 `@bentoreel/engine`

基于 [Visual & Tone Guide](./skills/bentoreel/references/visual-and-tone-guide.md) 与 [Remotion Best Practices](./skills/remotion-best-practices/SKILL.md)，所有视觉元素严守纯确定性计算（零 `Math.random()`、零 CSS `transition`/`animation`）：

- **明暗双态光学色板（[`engine/src/theme/index.ts`](./engine/src/theme/index.ts)）**：
  - **深邃光学暗场（`darkTheme`）**：`#0B0F17` → `#111827` 径向微光渐变 + 磨砂玻璃面板（`rgba(255,255,255,0.04)`）+ 冷青 `#38BDF8` / 琥珀 `#FBBF24` / 翡翠 `#34D399` / 朱红 `#E05A3A`，用于破题冲突、黑盒解剖与高反差揭示。
  - **暖白纸感亮场（`lightTheme`）**：`#F7F6F2` 暖白画布 + 光学纸张微噪点 + `48px` 建筑级精密网格 + `#FFFFFF` 纯白超椭圆卡片与主墨色 `#1C2331`，用于全景地图、机制对比与认知收束。
- **10 个确定性 `@bentoreel/engine` 视觉原语（[`engine/src/primitives/`](./engine/src/primitives/)）**：
  1. `StageCanvas`：`1920×1080` 明暗双态舞台容器（内置纸张微噪点与建筑网格）。
  2. `CameraRig`：`3840×2160` 逻辑大画布 2.5D 虚拟摄像机，支持关键帧物理弹簧推拉摇移与确定性帧速微动态模糊。
  3. `KineticTypography`：核心金句与反直觉数字逐词弹簧入场及高亮发光。
  4. `TopologyFlow`：基于 `@remotion/paths` 的动态拓扑路径生长与脉冲粒子流转。
  5. `CausalLoop`：正反馈（Reinforcing）/ 平衡（Balancing）因果飞轮 SVG 弧线与动态箭头。
  6. `DataStage`：支持 `bars`（对比柱状）、`scale`（数量级比例尺）、`line`（演进折线/面积）与等宽 `tabular-nums` 动态计数。
  7. `CodeAndFormulaBlock`：锁死中英等宽安全字体栈，非焦点行自动降暗聚焦。
  8. `EditorialMediaFrame`：一手截图/Logo/概念插画光学画框，强制 `objectFit: "contain"` 严禁裁切。
  9. `EditorialSubtitleBar`：底部高可读单行社论字幕，当前朗读词高亮呼应。
  10. `ChapterProgressRail`：底部 `4px` 极细章节刻度进度条与实时 `MM:SS` 章节标签。
- **双尺寸 `<Still>` 零错字封面合成（[`engine/src/covers/BilibiliCovers.tsx`](./engine/src/covers/BilibiliCovers.tsx)）**：
  - `BilibiliCover16x9`（`2560×1440`）与 `BilibiliCover4x3`（`1920×1440`）采用「无字 AI 光学主视觉底图 + React 确定性矢量排版」分离架构，并在布局与质检两层**硬性锁死右下角 `22% 高 × 28% 宽`（`x >= 72%`, `y >= 78%`）安全区**，彻底避免 B 站时长角标遮挡与 AI 生图错字。

---

### 3. 可插拔多驱动 TTS、静音窗合流与工作室声音工程

- **双轨讲稿静态门禁（`bentoreel_check_script`）**：严格分离 `spokenText`（纯口播散文，禁止 `%`、`$`、`->`、Markdown 符号等）与 `screenText`（`<= 56` 口播单元的高密度字幕摘要），并校验 `anchorWords` 精确子串匹配。
- **4 路可插拔 TTS 驱动（[`mcp-server/src/tts/`](./mcp-server/src/tts/)）**：
  - `volcengine-doubao`（火山引擎豆包语音，支持原生前端字词时间戳）
  - `google-gemini`（Google Gemini 原生音频 TTS，支持语气风格控制）
  - `edge-tts`（零凭证开箱兜底，自动探测本机或 `uvx --from edge-tts edge-tts`）
  - `external-wav`（完全离线导入外部录音/配音 WAV）
- **长稿静音窗交叉淡化合流**：自动按章节/节拍切分长文并做活跃响度归一化（`clamp(rmsTarget / rmsSeg, 0.75, 1.35)`），在自然静音窗执行 **`20ms` 线性交叉淡化**，注入 `500ms` 幕间停顿与 `1.2s` 尾部静音垫片，统一输出 `24kHz` 单声道 16-bit PCM WAV。
- **字词级 + Viterbi 气口双层定轴（[`mcp-server/src/aligner/`](./mcp-server/src/aligner/)）**：
  - 结合驱动字词时间戳（或缺失时的口播单元比例插值）与 RMS 静音窗 **Viterbi DP 对齐**，生成强类型 `timeline.json`（含 `words[]`、`beats[]`、`chapters[]`、`anchors{}`、`rmsEnvelope` 与 `bilibiliTimestamps[]`）。
  - 在场景组件中通过 **`useAnchorFrame("关键词")`**（自动适配 `<TransitionSeries>` 片段局部帧；全局层面使用 `useAnchorFrameGlobal`）精准对齐念出锚点词的瞬间，声明式联动 **`<MotionSfx>`**（内置离线合成 `whoosh` / `tactile` / `glass` / `chapter` 微音效）与 **`<AutoDuckedBgm>`**（按人声 RMS 包络自动在 `-13dB` 与 `-24dB` 间平滑闪避）。

---

### 4. 专属 MCP Server、三重确定性门禁与侧边栏 Player MCP App

[`mcp-server/src/index.ts`](./mcp-server/src/index.ts) 基于 `@modelcontextprotocol/sdk` 与 `@modelcontextprotocol/ext-apps` 构建，提供 **9 个 MCP 工具**（6 个模型/应用可见 + 3 个 App 内部专属）及单文件交互式资源 `ui://bentoreel/player.html`：

| MCP 工具 | 可见性 | 核心职责 |
| :--- | :--- | :--- |
| `bentoreel_init_episode` | `["model"]` | 在工作区脚手架初始化 `episodes/YYYY-MM-DD-<slug>/`，挂载共享 `@bentoreel/engine` |
| `bentoreel_check_script` | `["model"]` | 前置静态门禁：拦截口播违禁符号、校核 `anchorWords`、统计口播单元与预估时长 |
| `bentoreel_synthesize_audio` | `["model"]` | 调用 4 驱动 TTS + `20ms` 静音窗拼接 + Viterbi 双层定轴，输出 `voiceover.wav` 与 `timeline.json` |
| `bentoreel_inspect_frames` | `["model"]` | **三重确定性门禁**：AST 静态扫描 + Playwright 无头 Chromium DOM 几何扫描 + 输出 `video_audit_contact_sheet.png` |
| `bentoreel_open_player` | `["model", "app"]` | 在 Antigravity 侧边栏（`aux_pane`）或全局面板（`global`）唤起/热更新交互式 Player（返回 `< 200 KB` 紧凑元数据） |
| `bentoreel_render_episode` | `["model", "app"]` | 多核无头渲染 `1080p60`/`1080p30`/`4k60`/`4k30` MP4 + `<Still>` 双封面 + 对齐 `timeline.json` 的发布文案（附带进度推送） |
| `bentoreel_app_get_bundle` | `["app"]` | 向侧边栏 Player 提供 `127.0.0.1` 回环 HTTP 编译 Bundle URL、资源基址、`timeline` 与已保存批注 |
| `bentoreel_app_list_episodes` | `["app"]` | 列出最近剧集与 `lastEpisodeDir`，支持在 `global` / 空状态下切换剧集 |
| `bentoreel_app_save_annotations` | `["app"]` | 将用户在时间轴上添加/编辑的按帧导演批注持久化至 `<dataDir>/state.json` |

- **三重确定性门禁（[`mcp-server/src/inspector/`](./mcp-server/src/inspector/)）**：
  1. **AST 确定性扫描**：拦截 `Math.random`、`Date.now`、无参 `new Date()`、`performance.now`、`setTimeout`/`requestAnimationFrame`、CSS `transition`/`animation`/`@keyframes`、Tailwind `animate-*`、未受保护的网络请求，以及引用不存在的 `useAnchorFrame("...")` 键。
  2. **Headless Chromium DOM 几何扫描**：通过 `esbuild` 共享依赖垫片编译当期场景，在每幕 `entry+15f`、`mid`、`exit-15f` 及关键锚点帧实测渲染 DOM，拦截**文字截断**（`scrollWidth > clientWidth + 2`）、**视口越界**（智能区分 HUD 与 `3840×2160` `CameraRig` 世界坐标）、**同层前景重叠**（`> 4 px²`）、图片加载失败及封面右下角 **`22% × 28%` 安全区侵入**。
  3. **抽帧核验拼图**：自动合成高清带标签的 `audit/video_audit_contact_sheet.png` 供 Agent 视觉复核。
- **侧边栏交互式 Player MCP App（`ui://bentoreel/player.html`，[`mcp-server/ui/`](./mcp-server/ui/)）**：
  - 使用 Vite + `vite-plugin-singlefile` 打包为单个自包含 HTML（`< 10 MiB`）；通过仅绑定 `127.0.0.1` 的受控回环 HTTP 服务提供 ESM Bundle（完全兼容 `default-src 'none'` CSP，零 `eval` / `new Function`）。
  - 注册 `aux_pane`（开启 `hideFloatingComposer: true` 避让播放控件）与 `global` 双入口；支持帧级拖拽、30/60fps 预览切换、章节 `MM:SS` 跳转、`Video` / `Cover 16:9` / `Cover 4:3` 视图切换、封面安全区网格开关，以及**累积式按帧导演批注**（支持 `Attach Context` 挂载全量批注上下文或 `Send Revision` 一键发送修订指令）。

---

<a id="architecture"></a>
## 📦 零重复 `node_modules` 仓库与剧集布局

整个插件仅在根目录 Workspace 安装一份依赖；在任何用户工作区新建剧集目录时，**不生成 `package.json` 或 `node_modules/`**，全部动态解析插件共享的 `@bentoreel/engine` 与 Remotion 4.x 运行时。

<details>
<summary><strong>点击展开：插件源码结构与轻量化剧集目录树</strong></summary>

```text
BentoReel/                                     # Antigravity Plugin 源码仓（v3.0）
├── plugin.json                                # 插件清单（name, displayName, version, logo, suggestedPrompts）
├── mcp_config.json                            # 注册 bentoreel MCP Server（${PLUGIN_ROOT} / ${PLUGIN_DATA}）
├── package.json / pnpm-workspace.yaml         # pnpm Workspace（packages: engine, mcp-server）
├── tsconfig.base.json                         # 共享 TypeScript 编译配置
├── README.md / README_EN.md                   # 中英双语文档
├── LICENSE                                    # MIT 开源协议
├── assets/
│   ├── logo.svg                               # 明暗自适应方形插件图标（256×256）
│   └── brand/                                 # 官方品牌视觉套件（SVG/PNG/Favicon/规范）
├── skills/
│   ├── bentoreel/
│   │   ├── SKILL.md                           # 导演主技能：三问立论、三大弧线、双卡点流程与红线
│   │   └── references/                        # narrative-arcs.md / visual-and-tone-guide.md / covers-and-publishing.md
│   └── remotion-best-practices/
│       ├── SKILL.md                           # Remotion 4.x 确定性编码与 BentoReel 工作流路由
│       └── remotion-*/                        # 官方规范子目录（markup / transitions / render / saas 等）
├── engine/                                    # @bentoreel/engine 共享渲染底座
│   ├── assets/                                # 离线合成微音效（sfx/*.wav）与自适应氛围底噪（bgm/editorial-ambient.wav）
│   └── src/
│       ├── schema/                            # Zod 强类型契约（StoryboardSchema, TimelineSchema 等）
│       ├── theme/                             # darkTheme / lightTheme / FONT_STACKS / loadEditorialFonts / SPRING_PRESETS
│       ├── primitives/                        # 10 大确定性视觉原语
│       ├── audio/                             # Timeline/Chapter/Asset Context、useAnchorFrame、MotionSfx、AutoDuckedBgm
│       ├── covers/                            # BilibiliCover16x9 & BilibiliCover4x3（含右下角 22%×28% 安全区）
│       └── runtime/                           # EpisodePlayerComposition & createEpisodeRegistry
├── mcp-server/                                # @bentoreel/mcp-server
│   ├── vite.config.ts                         # 单文件 Player MCP App 构建配置
│   ├── ui/                                    # @modelcontextprotocol/ext-apps + @remotion/player 前端源码
│   └── src/
│       ├── index.ts                           # MCP Server 入口与 ui://bentoreel/player.html 资源注册
│       ├── state.ts                           # <dataDir>/state.json 持久化（最近剧集 & 按帧批注）
│       ├── tools/                             # 9 个 MCP Tools 实现
│       ├── tts/                               # volcengine-doubao / google-gemini / edge-tts / external-wav
│       ├── aligner/                           # 脚本门禁、静音窗 20ms 拼接、Viterbi DP 与词级对齐
│       ├── inspector/                         # AST 扫描 + Playwright DOM 扫描 + Contact Sheet 生成
│       ├── http/                              # 127.0.0.1 回环 ESM Bundle & 资产服务器
│       └── renderer/                          # @remotion/bundler + @remotion/renderer 多核无头渲染
├── scripts/
│   └── verify_suite.ts                        # 6 重自动化门禁验证套件（pnpm verify）
└── episodes/
    └── 2026-12-21-agent-harness-paradox/      # 内置标杆样片工程（零 node_modules）
        ├── thesis.md                          # 认知穿透三问与 Core Thesis
        ├── storyboard.json                    # 5 幕双态分镜与双轨讲稿
        ├── audio/                             # timeline.json（voiceover.wav 本地生成/gitignored）
        ├── scenes/                            # ch01..ch05 定制 React 场景组件
        ├── covers/cover.config.json           # 16:9 / 4:3 <Still> 封面配置
        ├── audit/                             # inspection-report.json & video_audit_contact_sheet.png
        └── deliverables/                      # 封面 PNG、发布文案 MD（MP4 本地生成/gitignored）
```

</details>

---

<a id="quick-start"></a>
## 🚀 安装与快速开始

### 1. 环境要求
- **Node.js `>= 22`** 与 **`pnpm` `>= 10`**
- **`ffmpeg` & `ffprobe`**（用于 WAV 标准化、多段音轨合成与无头压制）
- **Chromium / Google Chrome**（已安装 Playwright Chromium 或本机 `/Applications/Google Chrome.app`，也可通过 `BENTOREEL_BROWSER_EXECUTABLE` 指定）
- **Python `uv` / `edge-tts`（可选）**：若使用免费零凭证 `edge-tts` 驱动，且系统 PATH 无 `edge-tts`，驱动会自动回退调用 `uvx --from edge-tts edge-tts`

### 2. 构建工作区与运行全量门禁测试

```bash
# 克隆仓库并安装共享 Workspace 依赖（仅一份 node_modules）
git clone https://github.com/CaiJichang212/BentoReel.git
cd BentoReel
pnpm install

# 构建 @bentoreel/engine、@bentoreel/mcp-server 服务端及单文件 Player UI
pnpm build

# 类型检查、单元测试与 6 阶段端到端验证套件
pnpm typecheck
pnpm test
pnpm verify
```

### 3. 挂载为 Antigravity Plugin

本仓库根级已提供标准 [`plugin.json`](./plugin.json) 与 [`mcp_config.json`](./mcp_config.json)。将仓库链接或复制到 Antigravity 插件目录即可激活技能与 MCP Server（`${PLUGIN_ROOT}` 与 `${PLUGIN_DATA}` 由宿主自动注入）：

```bash
mkdir -p ~/.gemini/config/plugins
ln -s "$(pwd)" ~/.gemini/config/plugins/bentoreel
```

### 4. TTS 驱动与运行时环境变量

根据你选用的配音驱动或运行环境按需配置环境变量（使用 `external-wav` 或系统已装 `edge-tts`/`uvx` 时无需额外密钥）：

| 变量名 | 适用驱动 / 模块 | 说明 |
| :--- | :--- | :--- |
| `VOLCENGINE_TTS_APPID` / `VOLCENGINE_TTS_ACCESS_TOKEN` | `volcengine-doubao` | 火山引擎豆包语音合成鉴权凭证（支持原生字词时间戳） |
| `VOLCENGINE_TTS_CLUSTER` / `VOLCENGINE_TTS_VOICE` / `VOLCENGINE_TTS_ENDPOINT` | `volcengine-doubao` | 可选，默认集群 `volcano_tts`，可自定义音色与接入点 |
| `GEMINI_API_KEY`（或 `GOOGLE_API_KEY`） | `google-gemini` | Google Gemini 原生音频 TTS API 密钥 |
| `BENTOREEL_GEMINI_TTS_MODEL` / `BENTOREEL_GEMINI_TTS_VOICE` | `google-gemini` | 可选，覆盖默认 Gemini TTS 模型与音色（默认音色 `Kore`） |
| `BENTOREEL_EDGE_TTS_BIN` | `edge-tts` | 可选，显式指定 `edge-tts` 可执行文件路径 |
| `BENTOREEL_DATA_DIR` / `BENTOREEL_FFMPEG_BIN` / `BENTOREEL_BROWSER_EXECUTABLE` / `BENTOREEL_PLAYER_HTML` | MCP Server / 渲染器 | 可选，分别覆盖持久化目录、`ffmpeg` 路径、无头浏览器路径与 Player HTML 热加载路径 |

---

<a id="benchmark"></a>
## 🏆 标杆样片实证（`2026-12-21-agent-harness-paradox`）

为验证 v3.0 全链路工程与叙事表现，仓库内置了一支完整跑通的 **4 分钟旗舰样片**：[`episodes/2026-12-21-agent-harness-paradox/`](./episodes/2026-12-21-agent-harness-paradox/)。

- **选题命题**：*随着大模型越来越强，Agent Harness 对模型来说，是进步（正收益）还是退化（负收益）？*
- **核心论点（[`thesis.md`](./episodes/2026-12-21-agent-harness-paradox/thesis.md)）**：决定收益正负的分水岭在于 Harness 是在**替模型思考**还是**替模型验证**——*补偿性脚手架*（硬编码思维链、写死路由）随模型变强滑向负收益；*契约性基础设施*（物理沙盒、AST/编译/单测门禁、幂等回滚）则因强模型高反馈吸收率成为超线性杠杆放大器。
- **实测工程指标（[`inspection-report.json`](./episodes/2026-12-21-agent-harness-paradox/audit/inspection-report.json) & [`timeline.json`](./episodes/2026-12-21-agent-harness-paradox/audio/timeline.json)）**：
  - **规格与时长**：`1920×1080 @ 60fps`，全片 **`244.3s`（`14,658` 帧）**，5 幕采用 `dark` ↔ `light` 交替视觉节奏，串联 `CameraRig`、`KineticTypography`、`TopologyFlow`、`CausalLoop`、`DataStage`、`CodeAndFormulaBlock`、`useAnchorFrame`、`MotionSfx` 与 `AutoDuckedBgm`。
  - **三重质检结果**：抽检 **`39` 个关键帧**（含幕首/幕中/幕尾、核心锚点帧及 `16:9` / `4:3` 双封面），**AST 违规 `0`、DOM 截断/越界/重叠 `0`、封面右下角 `22% × 28%` 安全区侵入 `0`**。

<details>
<summary><strong>点击查看：标杆样片章节空降时间轴、质检接触表与交付物清单</strong></summary>

- **精确对齐章节空降目录**（源自 [`发布文案.md`](./episodes/2026-12-21-agent-harness-paradox/deliverables/2026-12-21-agent-harness-paradox-发布文案.md)）：
  - `00:00` 反直觉悖论：加了脚手架，强模型反而变蠢了？（`dark` · [`ch01-surface-myth.tsx`](./episodes/2026-12-21-agent-harness-paradox/scenes/ch01-surface-myth.tsx)）
  - `00:37` 正交二分：别把拐杖和刹车混为一谈（`light` · [`ch02-orthogonal-split.tsx`](./episodes/2026-12-21-agent-harness-paradox/scenes/ch02-orthogonal-split.tsx)）
  - `01:21` 退化解剖：过度约束与上下文税如何压垮强模型（`dark` · [`ch03-overconstraint-tax.tsx`](./episodes/2026-12-21-agent-harness-paradox/scenes/ch03-overconstraint-tax.tsx)）
  - `02:12` 正收益真相：契约性底座如何变成超线性放大器（`light` · [`ch04-contractual-leverage.tsx`](./episodes/2026-12-21-agent-harness-paradox/scenes/ch04-contractual-leverage.tsx)）
  - `03:13` 二阶演化法则：收敛到最小必要 Harness（`dark` · [`ch05-minimal-boundary.tsx`](./episodes/2026-12-21-agent-harness-paradox/scenes/ch05-minimal-boundary.tsx)）
- **实证交付资产**：
  - 质检接触表：[`audit/video_audit_contact_sheet.png`](./episodes/2026-12-21-agent-harness-paradox/audit/video_audit_contact_sheet.png)
  - 16:9 封面（`2560×1440`）：[`deliverables/2026-12-21-agent-harness-paradox-封面-16x9.png`](./episodes/2026-12-21-agent-harness-paradox/deliverables/2026-12-21-agent-harness-paradox-封面-16x9.png)
  - 4:3 封面（`1920×1440`）：[`deliverables/2026-12-21-agent-harness-paradox-封面-4x3.png`](./episodes/2026-12-21-agent-harness-paradox/deliverables/2026-12-21-agent-harness-paradox-封面-4x3.png)
  - 标题/标签/时间戳发布文案：[`deliverables/2026-12-21-agent-harness-paradox-发布文案.md`](./episodes/2026-12-21-agent-harness-paradox/deliverables/2026-12-21-agent-harness-paradox-发布文案.md)
  - 1080p60 压制正片（本地构建产物，`.gitignore` 排除大体积媒体文件）：`episodes/2026-12-21-agent-harness-paradox/deliverables/2026-12-21-agent-harness-paradox-深度解读.mp4`

</details>

---

<a id="releases"></a>
## 📈 版本演进

| 版本 | 核心里程碑 |
| :--- | :--- |
| **`v3.0.0`** | 架构代际跃迁至 **16:9 旗舰级深度解读视频 Antigravity Plugin**：全新共享 `@bentoreel/engine`（Remotion 4.x、明暗双态光学主题、10 大视觉原语、`useAnchorFrame` / `MotionSfx` / `AutoDuckedBgm`、`<Still>` 16:9+4:3 零错字封面与 `22% × 28%` 安全区硬约束）；新增 `@bentoreel/mcp-server`（9 大工具、4 驱动 TTS + `20ms` 静音窗拼接 + Viterbi 双层定轴、AST + Chromium DOM + 拼图三重门禁、多核无头渲染）与单文件交互式侧边栏 Player MCP App（`ui://bentoreel/player.html`）；整合 `remotion-best-practices` 技能与认知穿透三问工作流，并完成 244.3s 标杆样片端到端实证 |
| **[`v2.3`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.3)** | 强化防缺字与工程门禁：`NotoSansCJK` 等宽首选 + `font_supports_text()` 自动回退 + `U+FFFF` `.notdef` 掩码拦截；统一 `video_chapters_contact_sheet.png` 与 `verify_suite.py` 回归校验（已归档于 `main` 分支） |
| **[`v2.2.1`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.2.1)** | 发布 **BentoReel（格映）** 官方品牌视觉套件（`assets/brand/`）：Bento-B Play 矢量标志、自定义轮廓文字标与明暗自适应 Logo |
| **[`v2.2`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.2)** | 品牌全面升级为 **BentoReel（格映）**；核心 Python 视频引擎包与 CLI 重命名为 `bentoreel` |
| **[`v2.1`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.1)** | Python 视频引擎拆分为 7 模块无环 DAG 包；GIF 升级 Dual-Cue + 2D XY-Cut 自适应寻界 |
| **[`v2.0`](https://github.com/CaiJichang212/BentoReel/releases/tag/v2.0)** | 重构为 4 回合高并发 DAG；引入代数零越界排版、全局 DP 声学定轴与 24fps ROI 动效 |
| **[`v1.0`](https://github.com/CaiJichang212/BentoReel/releases/tag/v1.0)** | 首个完整版本发布，建立暖白 Bento 海报、聚焦 GIF 与 1080p 科普短视频工作流 |

---

## 🤝 参与贡献与支持

欢迎提交 Issue 或 Pull Request！提交改动前请确保构建、类型检查、单元测试与 6 重端到端门禁全量通过：

```bash
pnpm build && pnpm typecheck && pnpm test && pnpm verify
```

如果这个项目对你的深度内容创作或 AI Agent 视频工作流有帮助，欢迎点一颗 **Star ⭐** 支持持续迭代！

[![Star History Chart](https://api.star-history.com/svg?repos=CaiJichang212/BentoReel&type=Date)](https://star-history.com/#CaiJichang212/BentoReel&Date)

---

<a id="license"></a>
## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 协议开源。
