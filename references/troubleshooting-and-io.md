# 边缘排障与跨端 I/O 协议（按需触发 1 层参考）

仅在命中 `SKILL.md` 第 3 节对应 `IF-APPLICABLE` 条件或捕获明确异常时查阅本文件，平时严禁预跑。

## 1. `[IF-1]` 外部一手图源三级防盗链下载与过滤规范

当直连第三方百科、博物馆或博客外链遇到 `HTTP 403/404` 或 `IncompleteRead` 时：

1. **合规请求头**：所有沙盒 `curl` / Python `urllib` / `requests` 必须显式携带沙盒规定 `User-Agent`：
   `'Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)'`。
2. **三级回退与高清替换**：
   - 优先级 1：官方博客/Newsroom CDN 原图直链（如 `storage.googleapis.com/gweb-uniblog-publish-prod/...`）；
   - 优先级 2：调用 Wikimedia Commons API `action=query&prop=imageinfo&iiprop=url|size&iiurlwidth=1280` 获取无防盗链高清缩略直链；
   - 优先级 3：`image_agent:fetch_images` 高可用原图源。
3. **格式与视角硬过滤**：
   - 过滤剔除 `.djvu`、`.tif`、`.tiff`、`.pdf`、`.svg`、`.gif` 后缀，校验像素下限 `>= 600×450`（Logo 除外）；
   - 硬件检索词显式带上 `front view` 或 `three-quarters view` 防命中机身背面照，下载后必看 `official_assets_catalog.png` 剔除误命中项。

## 2. `[IF-4]` `generate_image` 参考图 `artifacts/` 路径拒绝绕行

- **报错特征**：`refers to an internal framework file and cannot be attached`。
- **原因与确定性解法**：
  1. 会话内已生成图或用户上传图：直接传裸 Reference ID（如 `"watermarked_img_xxx.jpg"`），不要拼 `file://`；
  2. 沙盒自绘参考展板或下载图：先拷贝至会话根目录（避开 `artifacts/` 前缀），例如：
     `cp artifacts/file_generation/ttl=63d/intermediate/ref.png /working_dir/<cid>/ref_input.png`
     再向 `image_references` 传入 `"file:///working_dir/<cid>/ref_input.png"`。

## 3. `[IF-5]` 本地连接目录归档与 `> 8 MB` MP4 分块原子合并

客户端单次 `client:write_to_file` 超时阈值为 `25s`：

- **`<= 5 MB` 文件（海报、双封面、GIF、参考图集）**：在 VM 批量 `stage_for_device` 后，同一回合并发调用 `client:write_to_file(ContribUri=...)`。
- **`8 ~ 14 MB` MP4 视频**：单独放在独立一轮调用 `stage_for_device` + `client:write_to_file(ContribUri=...)`（不与 5 张图片争抢同一轮桥接带宽）。
- **`> 14 MB` 大体积 MP4（或单次写入曾报 `CLIENT_TIMEOUT`）**：执行 `7 MB` 分块暂存 + 本地原子 `cat` 拼接：
  1. **VM 端切块**：
     ```bash
     split -b 7000000 -d video.mp4 /tmp/vid_part_
     ```
  2. **分块暂存传输**：对每个 `/tmp/vid_part_00`, `/tmp/vid_part_01`, ... 调用 `stage_for_device`，再经 `client:write_to_file` 写入本地 `$GEMINI_WORKSPACE_DIR/vid_part_00` 等临时路径（`IsArtifact=true`）。
  3. **本地原子拼接与清理**（调用 `client:run_command`）：
     ```bash
     cat "$GEMINI_WORKSPACE_DIR"/vid_part_* > "/Users/lzc/Pictures/Gemini创造/YYYY-MM-DD/<文件名>.mp4" && rm -f "$GEMINI_WORKSPACE_DIR"/vid_part_*
     ```

## 4. GIF 非标海报手动框兜底覆盖（`--boxes-json`）

`scripts/animate_bento_poster_gif.py` 默认通过五道水平留白波谷 + 中轴垂直留白波谷自动实现像素级测界。仅当遇到极端异形排版海报（在 `F140 [BOX-AUDIT]` 拼图中观察到框线偏移）时，传入 `--boxes-json` 局部覆盖原图像素坐标 `[x0, y0, x1, y1]`：

```bash
python3 scripts/animate_bento_poster_gif.py \
  --poster poster.jpg --out out.gif --workdir work \
  --boxes-json '{"header":[40,30,1712,180],"hero":[200,210,1552,540],"title":[100,580,1652,810],"card1":[56,850,858,1470],"card2":[894,850,1696,1470],"card3":[56,1510,858,2070],"card4":[894,1510,1696,2070],"banner":[56,2115,1696,2290]}'
```
