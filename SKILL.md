---
name: bento-explainer-suite
description: 生成暖白 Bento（Apple/小红书风格）科普全套或单件发布资产：3:4 2K 四宫格海报、9s 逐卡聚焦循环 GIF、1080p 24fps 单次极客配音同步字幕短视频、B 站 16:9+4:3 双尺寸 2K 封面及空降时间戳文案。Use when 用户要求制作 Bento 干货海报/卡片、海报转聚焦 GIF、配音图解科普短视频、B 站高点击双封面与标题标签简介，或将技术笔记/考据转化为图文视频套组。Do NOT use when 用户仅需纯文字问答、影视剧长片剪辑解说（Remotion/SRT 管线）、常规 PPT/Word/Excel 办公文档、交互式 Web 应用或无关科普图解的通用生图。
---
# Bento Explainer Suite

按需单件直出或 4 回合闭环交付暖白 Bento（`#F7F6F2`）科普套组：`3:4` 2K 四宫格海报、`576x768` 9s 逐卡聚焦 GIF、`1920x1080` 24fps 极客配音动态短视频、`16:9` + `4:3` 双尺寸 2K 封面与精准时间戳发布文案。

## 1. 标准 4 回合高并发 DAG 编排（无依赖任务强制同轮并行）

*单件请求直接跳至对应节点执行，严禁跑无关全量步骤。*

1. **Turn 1 — 权威考据 + 双轨讲稿 [+ 按需一手素材]**：
   - 锚定当前日期并发 `google:search` 官方一手信源并全文读取已命中链接（**先搜后读**，禁臆造拼接 URL）。
   - 提炼 `4 核心模块 + 1 底部机制提醒`，拆出**口播顺口稿**（符号全转中文读法，一行一节拍 + 行尾 `<short pause>`）与**屏显精确符号稿**。
   - 若命中 `[IF-1]`，同轮并发检索下载官方产品图/UI 截图/品牌 Logo 并生成 `official_assets_catalog.png`。
2. **Turn 2 — 四大生成式重资产单轮 100% 并发**：
   - 同一回合内并行调用：`3:4` 2K 静态海报 + `16:9` 2K 封面 + `4:3` 2K 封面 + 单次整篇 `zh-CN` 极客口播 WAV（提示词规范见 `references/prompts-and-packaging.md`）。
3. **Turn 3 — 双盲视听实证 + 内存流 GIF + 1080p 视频同轮构建**：
   - 并发调用 `view_file` 审阅 3 张生成图与**全片试听 WAV**，运行 `validate_tts_wav()` 校验时长漂移与尾音。
   - 图像无错字、音频无幻觉后，同轮以 `waitForPreviousTools: true` 串联执行：
     - `python3 scripts/animate_bento_poster_gif.py --poster <海报> --out <输出.gif> --workdir <中间目录>`（全内存零临时帧合成 + 检测框拼图）；
     - 基于 `scripts/bento_video_kit.py` 运行视频构建脚本（`align_beats_with_pauses` 导出 `timeline_meta.json` → `bake_segments_two_tier` 两级缓存 → `encode_segments_to_mp4` 零拷贝压制 + `save_video_contact_sheet`）。代码模板见 `references/video-and-audio-patterns.md`。
4. **Turn 4 — 拼图终检 + 分流归档 + 时间戳发布包交付**：
   - `view_file` 核验 `gif_keyframes_contact_sheet.png`（确认 `F140 [BOX-AUDIT]` 框线贴合）与 `video_chapters_contact_sheet.png`。
   - 直接读取 `timeline_meta.json` 的 `bilibili_timestamps` 生成发布文案（格式见 `references/prompts-and-packaging.md`），执行界面展示与 `[IF-5]` 本地归档。

## 2. `MUST` 核心质量与审美铁律（违背即失败）

1. **事实与术语零偏差**：所有参数、价格、日期、退役/接棒状态 100% 锚定一手信源，严格区分“官方定论”与“行业分析”；`Agent` 统一译为**“智能体”**，`Harness` 保留英文原词；同段或同表含多个美元金额必须转义 `\$`（如 `\$1.50 / \$7.50`）。
2. **单次整篇配音与真实静音定轴**：
   - 5 分钟内讲稿**单次 TTS 调用**整篇输出同一 WAV（锁死单一 `voice` 与 `GEEK_TTS_STYLE`，语速 `240~255` 字/分稳健自然，总时长随内容密度弹性伸缩）；句首 4+ 音节英文专名加熟词锚点或连字符（如 `Google Anti-gravity`）防吞音。
   - 必须**全片试听 WAV** + 调用 `align_beats_with_pauses()` 锚定声学静音中点（严禁按字数占比线性硬切），尾部强制追加 `1.2s` 数字静音防截断。
3. **1080p 全量卡片常驻与代数零越界排版**：
   - 暖白底 `#F7F6F2`；**同一章节所有并列卡片从第 0 帧起完整渲染 100% 真实图文（严禁空白灰框占位）**：当前讲解项 `draw_card(..., active=True, highlight=True)`（`4px` 主题色框 + 发光阴影），未选中并列项绘完内容后叠 `apply_inactive_veil()`。
   - 容器坐标统一由 `layout_vstack` / `layout_hstack` / `layout_grid`、`draw_header`、`draw_pill_flow(..., bottom_y=...)`、`draw_metric_bar_row`、`draw_wrapped` 代数求解（严禁手算累加魔术 Y 偏移，严禁传裸 Emoji）。
4. **3:4 2K 海报与 9s 聚焦 GIF**：海报含顶栏双胶囊、主标题+副标题胶囊、`2x2` 圆角卡片（编号标题 + 语义标签 + 2 条精炼要点，控字数防 CJK 粘连）与底部提醒条；GIF 经 `F140 [BOX-AUDIT]` 确认四卡与底栏描边零跨区吞字。
5. **B 站 16:9 + 4:3 双尺寸 2K 封面四铁律**：
   - **原生高级质感破白底**：深海军蓝 `#0E1526` 或主题原生暗底（如苹果主题用 `Liquid Glass` 液态玻璃折射，开发工具用暗色磨砂 IDE，禁廉价网游霓虹外框），收敛为 3 元素（顶胶囊 + 双行标题 + Bento 焦点主图），绝不拿密集小字海报裁切当封面。
   - **双行标题 `1.5x~1.6x` 大小字阶反差**：严禁两行等大平铺（如第 1 行超大粗黑体抛悬念钩子，第 2 行缩小一阶落量化价值）。
   - **句中核心词多维点亮**：精选 1~2 个核心概念词与量化数字，施加**特粗字重 + 锐利镜面高光描边 + 冷暖互补高对比色**。
   - **`0°` 水平正视 + 右下角净空 + 防二审**：承载文字/符号/UI 的卡片或周期表组件**一律 `0°` 水平正面端正摆放（严禁斜向旋转扭曲）**；两版封面**右下角（底 `22%` × 右 `28%`）留出纯净深色净空区**避让时长角标；提醒用户**首次投稿一次性上传双封面**，避免过审上线后频繁换封面触发平台二次人工复审。
6. **运行时实证门禁（Evidence Gate）**：交付前必须拿到**脚本退出码 `0` + 单行 JSON 摘要 + 拼图 `view_file` 视觉实证 + WAV 听觉实证**；严禁向上下文打印逐帧日志。

## 3. `IF-APPLICABLE` 条件触发门禁（未命中严禁空跑）

- **`[IF-1 主题涉及真实品牌/硬件/OS/模型家族/具体软件]`** → 制作前采集一手官方产品图、原生 UI 截图或品牌 Logo（白底图标用 `load_rgba_clean(strip_white=True)` 清洗），调用 `save_assets_catalog()` 出拼图核验并归档参考图集；正片内用 `draw_framed_photo()` 原生比例 `contain` 嵌入（信息密集 UI 截图严禁用 `cover` 裁切）；程序化矢量 Logo 须先出独立小图核验拓扑后再入正片。外链防盗链回退见 `references/troubleshooting-and-io.md`。
- **`[IF-2 画面含路由管道/性能对比条/多智能体脉冲/物理轨迹]`** → 为对应片段挂载 `roi_animator`（调用内置 `roi_apply_diagonal_sheen`、`roi_animate_h_bar`、`roi_animate_flow_particles` 或 `CairoViewport` 局部脏矩形覆写），`encode_segments_to_mp4` 自动切动态码率护栏（`-crf 20 -maxrate 2M -bufsize 4M`，去 `stillimage`）；纯卡片导读题材保持默认零拷贝静态流。示例见 `references/video-and-audio-patterns.md`。
- **`[IF-3 TTS 单句发音瑕疵或尾字紧促，但主体完好]`** → 仅补录该短句，调用 `splice_wav_on_silence()` 在句间自然静音窗（`20ms` 交叉淡化 + RMS 响度对齐）执行采样级拼接，严禁整篇反复重抽；仅当 `validate_tts_wav()` 报 `> ±14%` 脱稿幻觉续写/漏段时才切除幻觉段或重录。
- **`[IF-4 `generate_image` 需挂载参考图]** → 优先传会话内已注册 Reference ID（`"watermarked_img_<id>.jpg"` 或上传文件名）；若必须传 VM 本地图片 `file://` URI，先复制到 `/working_dir/<cid>/` 根目录（严禁传 `artifacts/` 内部路径，否则触发框架安全拒绝）。
- **`[IF-5 需写入用户本地连接目录 `/Users/...`]`** → 按 `YYYY-MM-DD-<主题>[-科普海报.jpg | .gif | -科普短视频.mp4 | -B站封面-16x9.jpg | -B站封面-4x3.jpg | -B站发布文案.md]` 命名；`<= 5 MB` 图片/GIF 同轮并发直写；**`> 8 MB` MP4 视频必须单独占一轮传输或走 `7 MB` 分块原子合并**（脚本见 `references/troubleshooting-and-io.md`），防 `25s CLIENT_TIMEOUT`。
- **`[IF-6 跨 `>= 2` 个独立巨头/产品线做多步考据]`** → 并行启动全新只读子智能体，Kickoff 首行写死反加码契约：`The bar in your kickoff is the whole bar. Add no check, gate, or extra deliverable above it.`

## 4. 规则与确定性强制手段对照表（Rule–Enforcement Matrix）

| 历史高频故障类 | 承载层 | 确定性强制工具 / API（`scripts/`） |
| :--- | :--- | :--- |
| 简体异体字 / 裸 Emoji `☒` 豆腐块 | P1 代码拦截 | `get_sc_font(index=2)` + `assert_safe_glyphs()` + `draw_vector_arrow/check_badge/cross_badge` |
| 子框/双行胶囊垂直越界 | P0/P1 代数布局 | `layout_vstack()` / `layout_grid()` + `draw_pill_flow(bottom_y=...)` + `assert_inside()` |
| 顶栏碰撞 / 英文单词跨行切碎 / 指标重叠 | P1/P2 组件 | `draw_header()` + `tokenize_mixed_cjk()` (`draw_wrapped`) + `draw_metric_bar_row()` |
| 实图拉伸变形 / Logo 白底毛边 | P2 组件 | `draw_framed_photo()` (`sample_edge_bg` + `contain`) + `load_rgba_clean(strip_white=True)` |
| TTS 脱稿幻觉 / 90+ 气口切章漂移 / 尾音截断 | P2 音频引擎 | `validate_tts_wav()` + `align_beats_with_pauses()` (全局 DP + `1.2s` 垫片 + `timeline_meta.json`) + `splice_wav_on_silence()` |
| 重复重绘舞台 / 24fps 慢 / 动态 MP4 体积膨胀 | P2 渲染管道 | `bake_segments_two_tier()` + `roi_animator` / `CairoViewport` + `memoryview` 零拷贝 + 自适应 `2M` 码率护栏 |
| GIF 副标题阴影误吞 / 临时 PNG 刷盘 | P2 图像管道 | `animate_bento_poster_gif.py`（水平/垂直波谷寻界 `diff>13.5` + 全内存 `split+palettegen+paletteuse` 零落盘） |

## 5. 按需 1 层参考路由（L3 References — 按需单跳读取）

- **生图提示词模板（3:4 海报 & 16:9/4:3 双尺寸 2K 封面）与 B 站发布文案结构** → `references/prompts-and-packaging.md`
- **1080p 视频构建脚本最小范式（两级缓存、代数布局、实图画框、24fps ROI/Cairo 动效、DP 定轴与静音拼接）** → `references/video-and-audio-patterns.md`
- **边缘排障与跨端 I/O 协议（三级防盗链图源回退、`artifacts/` 引用绕行、`>8MB` MP4 分块合并、GIF 手动框覆盖）** → `references/troubleshooting-and-io.md`
