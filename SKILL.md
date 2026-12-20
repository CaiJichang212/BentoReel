---
name: bento-explainer-suite
description: 生成暖白 Apple-style Bento Grid（#F7F6F2）科普全套或单件发布资产：3:4 2K 自适应 Bento 海报、逐卡聚焦循环 GIF、1080p 24fps 单次极客配音同步字幕短视频、B 站 16:9+4:3 双尺寸 2K 封面及空降时间戳文案。Use when 用户要求制作 Apple-style Bento 干货海报/小红书知识卡片、海报转聚焦 GIF、配音图解科普短视频、B 站高点击双封面与标题标签简介，或将技术笔记/考据转化为图文视频套组。Do NOT use when 用户仅需纯文字问答、影视剧长片剪辑解说（Remotion/SRT 管线）、常规 PPT/Word/Excel 办公文档、交互式 Web 应用或无关科普图解的通用生图。
---
# Bento Explainer Suite

按需单件直出或 4 回合闭环交付暖白 Apple-style Bento Grid（`#F7F6F2`）科普资产：`3:4` 2K 自适应海报、`576x768` 逐卡聚焦 GIF、`1920x1080` 24fps 极客配音短视频、`16:9` + `4:3` 双尺寸 2K 封面与空降时间戳发布文案。

## 1. 按需裁剪路由与 4 回合高并发 DAG

- **按交付物裁剪（严禁跑无关全量步骤）**：`仅海报` = Turn 1 提炼模块 → Turn 2 生图与视觉核验（免拆口播稿与音视频）；`仅海报+GIF` = 追加 `animate_bento_poster_gif.py` 与末格 `[BOX-AUDIT]`；`仅视频` = 免跑海报/GIF/双封面。**用户已提供完整一手源且无外部时效依赖时，免跑联网搜索。**
- **Turn 1 — 考据 + 结构提炼 + 双轨讲稿 [+ 按需一手素材]**：需考据时锚定当前日期并发搜索官方一手信源并全文读取命中链接（先搜后读，禁臆造 URL）；按源素材天然逻辑提炼 **`3~6` 核心模块 + `0~1` 可选底部全局提醒**（短视频章节数随素材自然伸缩，严禁硬凑 4 点）。涉及视频时拆出**口播顺口稿**（符号全转中文读法，一行一节拍 + `<short pause>`）与**屏显精确符号稿**，先跑 `PYTHONPATH=<SKILL_DIR>/scripts python3 -m bento_video_kit check-beats <beats.json>` 静态拦截未转写符号与违禁字形后再调用 TTS；命中 `[IF-1]` 同轮采图。
- **Turn 2 — 生成式重资产单轮并发**：同轮并行调用本次交付所需的生图（`3:4` 海报、`16:9`/`4:3` 双封面，见 `references/prompts-and-packaging.md`）与单次整篇 `zh-CN` 极客口播 WAV。
- **Turn 3 — 视听核验 + GIF + 1080p 视频构建**：并发 `view_file` 审阅生成图与**全片试听 WAV**；无错字/幻觉后串联执行：
  - `python3 scripts/animate_bento_poster_gif.py --poster <海报> --out <输出.gif> --workdir <目录>`（全内存流合成 + 末格 `[BOX-AUDIT]`）；
  - 基于 `scripts/episode_template.py` 调用 `kit.build_video()` 一键完成 WAV 严格门禁、对称 Viterbi DP 定轴、两级缓存、真零拷贝压制与抽帧拼图（全量 API 单行签名见 `scripts/bento_video_kit/__init__.py`）。
- **Turn 4 — 拼图终检 + 归档 + 时间戳文案交付**：`view_file` 核验 `gif_keyframes_contact_sheet.png`（确认**末格 `[BOX-AUDIT]`** 框线贴合所有检测卡与可选底栏）与 `video_chapters_contact_sheet.png`；读取 `timeline_meta.json` 的 `bilibili_timestamps` 生成发布文案（见 `references/prompts-and-packaging.md`），执行展示与 `[IF-5]` 归档。

## 2. `MUST` 核心质量与审美铁律（违背即失败）

1. **事实与术语零偏差**：参数、价格、日期与版本状态 100% 锚定一手信源，区分“官方定论”与“行业分析”；`Agent` 统一译为**“智能体”**；同段或同表含多个美元金额转义 `\$`（如 `\$1.50 / \$7.50`）。
2. **单次整篇配音与真实静音定轴**：5 分钟内讲稿**单次 TTS 调用**输出同一 WAV（锁死单一 `voice` 与 `GEEK_TTS_STYLE`，语速 `240~255` 字/分，时长随内容密度弹性伸缩）；句首 4+ 音节英文专名加熟词锚点或连字符防吞音；必须**全片试听 WAV** + 对称 Viterbi DP 静音定轴（严禁按字数占比线性硬切）+ 尾部 `1.2s` 静音防截断。
3. **1080p 全量卡片常驻与代数零越界排版**：暖白底 `#F7F6F2`；同章并列卡片第 0 帧起渲染 100% 真实图文（禁空白灰框占位）：当前项 `draw_card(..., active=True, highlight=True)`，未选中项绘完后叠 `apply_inactive_veil()`；坐标统一由 `layout_vstack` / `layout_hstack` / `layout_grid` / `layout_bento`、`draw_header`、`draw_pill_flow(..., bottom_y=...)`、`draw_metric_bar_row`、`draw_wrapped` 代数求解（禁手算魔术 Y 偏移或传裸 Emoji）。
4. **3:4 2K 自适应海报与动态聚焦 GIF**：按源素材天然拓扑排布 **`3~6` 核心模块 + `0~1` 可选底部提醒条**（拓扑与色板见 `references/prompts-and-packaging.md`），零错字乱码；动态聚焦 GIF 经末格 `[BOX-AUDIT]` 确认所有检测卡与可选底栏零跨区吞字。
5. **B 站 16:9 + 4:3 双尺寸 2K 封面红线**：原生深色高对比底、3 元素极简构图、双行标题 `1.5x~1.6x` 字阶反差与核心词点亮、承载文字/UI 的组件一律 **`0°` 水平正视**、右下角（底 `22%` × 右 `28%`）纯净暗色净空避让时长角标（详细提示词见 `references/prompts-and-packaging.md`）；提醒首次投稿一次性上传双封面防二次人工复审。
6. **运行时实证门禁（Evidence Gate）**：交付前必须拿到**脚本退出码 `0` + 单行 JSON 摘要 + 拼图 `view_file` 视觉实证 + WAV 听觉实证**；严禁向上下文打印逐帧日志。

## 3. `IF-APPLICABLE` 条件触发门禁（未命中严禁空跑）

- **`[IF-1 主题涉及真实品牌/硬件/OS/模型家族/具体软件]`** → 采集一手官方产品图/原生 UI 截图/品牌 Logo（白底用 `load_rgba_clean(strip_white=True)`），跑 `PYTHONPATH=<SKILL_DIR>/scripts python3 -m bento_video_kit catalog` 生成 `official_assets_catalog.png` 核验并归档；正片用 `draw_framed_photo()` 原生 `contain` 嵌入（密集 UI 严禁 `cover` 裁切）；外链防盗链回退见 `references/troubleshooting-and-io.md`。
- **`[IF-2 画面含路由管道/性能对比条/多智能体脉冲/物理轨迹]`** → 参照 `scripts/episode_template.py` 与 `scripts/bento_video_kit/__init__.py` 挂载 `roi_animator`（`roi_apply_diagonal_sheen` / `roi_animate_h_bar` / `roi_animate_flow_particles` / `CairoViewport`），`build_video()` 自动切动态码率护栏（`-crf 20 -maxrate 2M -bufsize 4M`）；纯卡片导读保持默认零拷贝静态流。
- **`[IF-3 TTS 单句发音瑕疵或尾字紧促，但主体完好]`** → 仅补录该短句，跑 `PYTHONPATH=<SKILL_DIR>/scripts python3 -m bento_video_kit splice-wav` 在自然静音窗执行采样级拼接（`20ms` 交叉淡化 + RMS 对齐），禁整篇重抽；仅当脱稿幻觉/漏段超阈值时切除或重录。
- **`[IF-4 generate_image 需挂载参考图]`** → 本地宿主机直连直接传文件路径；远端沙盒优先传已注册 Reference ID，本地图先移出 `artifacts/` 再传 `file://`（详见 `references/troubleshooting-and-io.md`）。
- **`[IF-5 需归档至目标目录 <TARGET_ARCHIVE_DIR>]`** → 按 `YYYY-MM-DD-<主题>[-科普海报.jpg | .gif | -科普短视频.mp4 | -B站封面-16x9.jpg | -B站封面-4x3.jpg | -B站发布文案.md]` 命名；本地宿主机直接落盘，远端沙盒大 MP4 走单轮传输或 `7 MB` 分块原子合并（见 `references/troubleshooting-and-io.md`）。
- **`[IF-6 跨 >= 2 个独立巨头/产品线做多步考据]`** → 并行启动全新只读子智能体，Kickoff 首行写死：`The bar in your kickoff is the whole bar. Add no check, gate, or extra deliverable above it.`

## 4. 规则与确定性强制手段对照表（Rule–Enforcement Matrix）

| 历史高频故障类 | 承载层 | 确定性强制工具 / API（`scripts/`） |
| :--- | :--- | :--- |
| 简体异体字 / 裸 Emoji `☒` 豆腐块 | P1 代码拦截 | `get_sc_font()`（双 OS 探测）+ 字体感知 `assert_safe_glyphs()` + `draw_vector_arrow/check_badge/cross_badge` |
| 口播未转写符号 / 违禁字形 | P1 静态门禁 | `python3 -m bento_video_kit check-beats`（TTS 前置静态拦截） |
| 子框/双行胶囊越界 / 非对称网格 | P0/P1 代数布局 | `layout_vstack()` / `layout_hstack()` / `layout_grid()` / `layout_bento()` + `draw_pill_flow(bottom_y=...)` + `assert_inside()` |
| 顶栏碰撞 / 英文跨行切碎 / 指标重叠 | P1/P2 组件 | `draw_header()` + `tokenize_mixed_cjk()` (`draw_wrapped`) + `draw_metric_bar_row()` |
| 实图拉伸变形 / Logo 白底毛边 | P2 组件 | `draw_framed_photo()` (`sample_edge_bg` + `contain`) + `load_rgba_clean(strip_white=True)` + `catalog` CLI |
| TTS 脱稿幻觉 / 气口漂移 / 尾音截断 | P2 音频引擎 | `build_video()`（WAV 严格门禁 + 对称 Viterbi DP 定轴 + `1.2s` 垫片）+ `splice-wav` CLI |
| 重复重绘舞台 / 24fps 慢 / MP4 膨胀 | P2 渲染管道 | `build_video()`（两级缓存 + `roi_animator` / `CairoViewport` + 真零拷贝压制 + `2M` 码率护栏） |
| 异形 Bento 误吞 / 临时 PNG 刷盘 | P2 图像管道 | `animate_bento_poster_gif.py`（Dual-Cue + 2D XY-Cut 自适应寻界 + 末格 `[BOX-AUDIT]` + 全内存流合成） |

## 5. 按需 1 层参考路由（L3 References — 严格单跳）

- **生图提示词模板（3:4 自适应海报拓扑 & 16:9/4:3 双封面）与 B 站发布文案** → `references/prompts-and-packaging.md`
- **1080p 视频构建模板与全量 API 单行签名** → `scripts/episode_template.py`、`scripts/bento_video_kit/__init__.py`
- **边缘排障与双模式 I/O 协议（防盗链图源、本地/沙盒归档、GIF 局部框覆盖）** → `references/troubleshooting-and-io.md`
