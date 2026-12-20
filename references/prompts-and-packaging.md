# 生图提示词与 B 站高点击包装参考（1 层参考）

## 1. `3:4` 2K 暖白 Bento 科普海报提示词骨架

调用 `image_gen:generate_image(aspect_ratio="3:4", image_size="2K")`：

- **版式与色板**：Vertical `3:4` Apple/Xiaohongshu-style Bento Grid infographic poster on warm-cream background `#F7F6F2`, primary charcoal ink `#1C2331`, body slate `#3E4858`.
- **五段结构**：
  1. **Top Bar**：左右双圆角胶囊标签（如左领域分类、右日期/版本锚点）。
  2. **Hero & Title**：居中简洁扁平主题图标（或已考据的一手硬件/品牌核心符号）+ 超粗无衬线中文主标题 + 单行高对比副标题胶囊。
  3. **2×2 Bento Grid**：4 张大圆角卡片，依次使用天空蓝（`#E9F3FC` 底 / `#3B82F6` 强调）、暖琥珀（`#FDF3E0` / `#F59E0B`）、薄荷绿（`#E8F7EE` / `#10B981`）、淡紫（`#F2EDFC` / `#8B5CF6`）。**每卡仅放：编号粗体短标题 + 1 枚语义胶囊 + 1 组干净矢量图示 + 2 条精炼短句要点（每条 ≤ 14 字，严防 CJK 小字粘连）**。
  4. **Bottom Full-Width Reminder Bar**：通栏圆角避坑/核心结论条（图标 + 1 句金句总结）。
- **文字铁律**：所有需渲染的中英文标题、价格、日期必须在提示词中加引号逐字写死，显式声明 `zero decorative gibberish text, razor-sharp Simplified Chinese typography`。

## 2. B 站 `16:9` + `4:3` 双尺寸 `2K` 封面提示词骨架

在同一回合分别调用 `image_gen:generate_image(aspect_ratio="16:9", image_size="2K")` 与 `aspect_ratio="4:3", image_size="2K"`：

- **原生高级暗底（破白底高反差）**：
  - 通用 AI / 编程 / 架构题材：深海军蓝暗黑磨砂玻璃底 `#0E1526`，柔和体积环境背光，严禁廉价网游赛博霓虹边框。
  - 品牌专属题材：匹配品牌原生材质语言（如 Apple 题材用 **Apple Liquid Glass 光学折射玻璃 + 同心超椭圆圆角 + 深海流光暗底**）。
- **三元素极简构图与 `0°` 水平端正铁律**：
  1. **顶部小型发光品牌/主题胶囊**（含清晰官方品牌标志或核心标签）。
  2. **双行显著大小字阶主标题（`1.5x ~ 1.6x` 级差）**：
     - **Line 1（超大好奇心钩子，字高约为次行 `1.55x`）**：6~8 字超粗重黑体（常带反问号，如 `"AI 改用元素周期表？"`、`"一眼认出“果味”？"`）。
     - **Line 2（收敛一阶量化收益/破局落点）**：7~10 字精炼粗体（如 `"选对模型算力立省 40% 成本"`、`"4 招锁死配额立省 95%"`）。
     - **句中关键词多维点亮**：精选行中 1~2 个核心锚点词与数字（如 `"元素周期表"` + `"40%"`），施加 **extra-bold weight + crisp specular rim outline（锐利镜面高光描边）+ 冷暖互补撞色（暖琥珀金 `#FBBF24` / 翡翠绿 `#34D399` / 冰青 `#38BDF8` 对比纯白常规字）**。
  3. **Bento 焦点视觉组件（`0°` 正面水平端正）**：
     - 显式写入：`All Bento cards, UI windows, periodic table grids, and icon trays MUST be strictly upright, horizontally level, and 0-degree front-facing (NO tilted, skewed, or oblique 3D perspective rotation)`，确保手机双列小图 1 秒直读。
- **双尺寸适配与右下角时长安全区**：
  - `16:9` 版：所有文字与核心卡片收拢在中央偏左上的安全区内；
  - `4:3` 版：针对手机 App 双列推荐流放大双行标题与主卡片占比；
  - **两版共同铁律**：`Keep the bottom-right corner (bottom 22% height × right 28% width) completely clean dark background free of any text, icons, or card corners`（避让 B 站时长标签）。

## 3. B 站高点击发布文案模板（对齐 `timeline_meta.json`）

```markdown
### 一、高点击率标题组（前 14 字亮出核心实体词与反差）
- **主推标题（28~34 字）**：[痛点反差/悬念钩子]！[核心实体词] [机制揭秘 + 量化收益/实操招数]
- **备选 A（硬核机制视角）**：...
- **备选 B（实战省钱/提效视角）**：...

### 二、10 精准标签矩阵（剔除“学习/分享”等无效泛词）
`核心工具/品牌词 1` · `核心产品词 2` · `痛点机制长尾词 3` · `技术概念词 4` · `对比型号词 5` · `实操场景词 6` · `垂类圈层词 7` · `行业趋势词 8` · `硬核科普` · `当期平台匹配话题`

### 三、视频简介（含一键空降时间戳）
[黄金前 2 行：直击观众日常踩坑痛点 + 点明看完立省多少成本/掌握什么底层逻辑]

⏱️ 章节空降目录（严格粘贴 timeline_meta.json -> bilibili_timestamps）：
00:00 [第 1 章看点]
00:21 [第 2 章看点]
...

📌 一句话速查结论：[单行核心口诀]
觉得干货有用欢迎点赞收藏，你的支持是持续深挖一手硬核科普的最大动力！

> 投稿提示：请在首次提交稿件时一次性上传定稿 `16:9` 与 `4:3` 双封面，避免视频过审上线后短期内频繁更换封面触发平台人工二次复审。
```
