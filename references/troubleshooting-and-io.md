# 边缘排障与跨端 I/O 协议（按需触发 1 层参考）

仅在命中 `SKILL.md` 第 3 节对应 `IF-APPLICABLE` 条件或捕获明确异常时查阅本文件，平时严禁预跑。

## 1. `[IF-1]` 外部一手图源三级防盗链下载与过滤规范

当直连第三方百科、博物馆或博客外链遇到 `HTTP 403/404` 或 `IncompleteRead` 时：

1. **合规请求头**：所有 `curl` / Python `urllib` / `requests` 显式携带标准 `User-Agent`：
   `'Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)'`。
2. **三级回退与高清替换**：
   - 优先级 1：官方博客/Newsroom CDN 原图直链；
   - 优先级 2：调用 Wikimedia Commons API `action=query&prop=imageinfo&iiprop=url|size&iiurlwidth=1280` 获取无防盗链高清缩略直链；
   - 优先级 3：`image_agent:fetch_images` 高可用原图源。
3. **格式与视角硬过滤**：
   - 剔除 `.djvu`、`.tif`、`.tiff`、`.pdf`、`.svg`、`.gif` 后缀，校验像素下限 `>= 600×450`（Logo 除外）；
   - 硬件检索词带上 `front view` 或 `three-quarters view` 防命中背面照，下载后必看 `official_assets_catalog.png` 剔除误命中项。

## 2. `[IF-4]` `generate_image` 参考图挂载（双模式）

- **模式 A：本地宿主机直连模式**
  - 直接传入本地图片的绝对路径或会话内已注册 Reference ID，无需拷贝或路径转换。
- **模式 B：远端隔离 VM 沙盒模式**（命中报错 `refers to an internal framework file and cannot be attached` 时）
  1. 会话内已生成图或用户上传图：直接传裸 Reference ID（如 `"watermarked_img_xxx.jpg"`），不要拼 `file://`；
  2. VM 本地自绘展板或下载图：先拷贝至会话根目录避开 `artifacts/` 前缀，再传 `file://` URI：
     ```bash
     cp artifacts/file_generation/ttl=63d/intermediate/ref.png /working_dir/<cid>/ref_input.png
     ```
     在 `image_references` 中传入 `"file:///working_dir/<cid>/ref_input.png"`。

## 3. `[IF-5]` 目标目录归档协议（双模式）

归档目标统一记作 `<TARGET_ARCHIVE_DIR>/YYYY-MM-DD/<文件名>`：

- **模式 A：本地宿主机直连模式**
  - 直接通过本地文件系统写入或 `cp` / `mv` 落盘至 `<TARGET_ARCHIVE_DIR>/YYYY-MM-DD/<文件名>`；**免跑 `stage_for_device` 与分块拼接**。
- **模式 B：远端隔离 VM 沙盒模式**（`client:write_to_file` 单次超时阈值 `25s`）
  - **`<= 5 MB` 文件（海报、双封面、GIF、参考图集）**：VM 批量 `stage_for_device` 后，同回合并发调用 `client:write_to_file(ContribUri=...)`。
  - **`8 ~ 14 MB` MP4 视频**：单独占一轮执行 `stage_for_device` + `client:write_to_file(ContribUri=...)`，避免与图片争抢桥接带宽。
  - **`> 14 MB` MP4（或单次写入曾报 `CLIENT_TIMEOUT`）**：执行 `7 MB` 分块暂存 + 本地原子合并：
    1. VM 端切块：`split -b 7000000 -d video.mp4 /tmp/vid_part_`
    2. 对每个 `/tmp/vid_part_00`, `/tmp/vid_part_01`, ... 执行 `stage_for_device` → `client:write_to_file` 写入 `$GEMINI_WORKSPACE_DIR/vid_part_00` 等临时文件（`IsArtifact=true`）。
    3. 调用 `client:run_command` 原子拼接并清理：
       ```bash
       cat "$GEMINI_WORKSPACE_DIR"/vid_part_* > "<TARGET_ARCHIVE_DIR>/YYYY-MM-DD/<文件名>.mp4" && rm -f "$GEMINI_WORKSPACE_DIR"/vid_part_*
       ```

## 4. GIF 非标海报局部框覆盖（`--boxes-json`）

`scripts/animate_bento_poster_gif.py` 默认通过 **Dual-Cue + 2D XY-Cut** 自动检测 `3~6` 张异形/对称卡片与可选底栏，并在 `gif_keyframes_contact_sheet.png` **末格 `[BOX-AUDIT]`** 绘制所有检测框线。仅当末格 `[BOX-AUDIT]` 出现局部偏移或误检时，传入 `--boxes-json` 执行**局部键值合并覆盖**（未提及的键自动沿用算法检测结果；将某键设为 `null` 可显式剔除误检区块）：

```bash
# 仅修正单张卡坐标（其余卡片与 header/hero/title/banner 沿用自动检测）
python3 scripts/animate_bento_poster_gif.py \
  --poster poster.jpg --out out.gif --workdir work \
  --boxes-json '{"card3":[56,1510,858,2070]}'

# 显式剔除无底栏海报的误检 banner
python3 scripts/animate_bento_poster_gif.py \
  --poster poster.jpg --out out.gif --workdir work \
  --boxes-json '{"banner":null}'
```
