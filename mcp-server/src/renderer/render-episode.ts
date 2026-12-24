import fs from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  EpisodeConfigSchema,
  StoryboardSchema,
  TimelineSchema,
  type CoverProps,
  type EpisodeConfig,
  type Storyboard,
  type TimelineData,
} from "@bentoreel/engine";
import { bundle } from "@remotion/bundler";
import {
  makeCancelSignal,
  renderMedia,
  renderStill,
  selectComposition,
} from "@remotion/renderer";
import { resolveBrowserExecutable } from "./browser-finder.js";

export type RenderPreset = "1080p60" | "1080p30" | "4k60" | "4k30";

export interface RenderEpisodeOptions {
  episodeDir: string;
  preset?: RenderPreset;
  concurrency?: number;
  skipCovers?: boolean;
  onProgress?: (progressPct: number, stage: string) => void;
  abortSignal?: AbortSignal;
}

export interface RenderEpisodeResult {
  ok: boolean;
  mp4Path: string;
  cover16x9Path?: string;
  cover4x3Path?: string;
  releaseCopyPath: string;
  durationSec: number;
  fileSizeBytes: number;
}

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MCP_SERVER_ROOT = path.resolve(__dirname, "../..");
const WORKSPACE_ROOT = path.resolve(MCP_SERVER_ROOT, "..");

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function resolvePackageRoot(pkgName: string): string {
  try {
    const pkgJsonPath = require.resolve(`${pkgName}/package.json`, {
      paths: [MCP_SERVER_ROOT, WORKSPACE_ROOT],
    });
    return path.dirname(pkgJsonPath);
  } catch {
    const entry = require.resolve(pkgName, {
      paths: [MCP_SERVER_ROOT, WORKSPACE_ROOT],
    });
    return path.dirname(entry);
  }
}

function buildWebpackAliases(): Record<string, string> {
  const aliases: Record<string, string> = {};
  const pkgs = [
    "react",
    "react-dom",
    "remotion",
    "@remotion/media",
    "@remotion/transitions",
    "@remotion/paths",
    "@remotion/shapes",
    "@remotion/fonts",
    "@remotion/motion-blur",
    "@bentoreel/engine",
  ];
  for (const pkg of pkgs) {
    try {
      if (pkg === "@bentoreel/engine") {
        aliases[pkg] = require.resolve(pkg, {
          paths: [MCP_SERVER_ROOT, WORKSPACE_ROOT],
        });
      } else {
        aliases[pkg] = resolvePackageRoot(pkg);
      }
    } catch {
      // ignore optional subpackages if absent
    }
  }
  return aliases;
}

function retargetTimelineFps(
  timeline: TimelineData,
  targetFps: number,
): TimelineData {
  if (timeline.fps === targetFps) return timeline;
  const toFrame = (ms: number) => Math.max(0, Math.round((ms / 1000) * targetFps));
  const totalFrames = Math.max(
    1,
    Math.ceil((timeline.durationMs / 1000) * targetFps),
  );
  const anchors: TimelineData["anchors"] = {};
  for (const [k, v] of Object.entries(timeline.anchors)) {
    const sf = toFrame(v.startMs);
    anchors[k] = {
      ...v,
      startFrame: sf,
      endFrame: Math.max(sf + 1, toFrame(v.endMs)),
    };
  }
  return {
    ...timeline,
    fps: targetFps,
    totalFrames,
    words: timeline.words.map((w) => {
      const sf = toFrame(w.startMs);
      return { ...w, startFrame: sf, endFrame: Math.max(sf + 1, toFrame(w.endMs)) };
    }),
    beats: timeline.beats.map((b) => {
      const sf = toFrame(b.startMs);
      return { ...b, startFrame: sf, endFrame: Math.max(sf + 1, toFrame(b.endMs)) };
    }),
    chapters: timeline.chapters.map((c, idx) => {
      const sf = idx === 0 ? 0 : toFrame(c.startMs);
      const ef =
        idx === timeline.chapters.length - 1
          ? totalFrames
          : Math.max(sf + 1, toFrame(c.endMs));
      return { ...c, startFrame: sf, endFrame: ef };
    }),
    anchors,
  };
}

function parsePreset(preset: RenderPreset = "1080p60"): {
  scale: number;
  fps: 60 | 30;
} {
  switch (preset) {
    case "1080p30":
      return { scale: 1, fps: 30 };
    case "4k60":
      return { scale: 2, fps: 60 };
    case "4k30":
      return { scale: 2, fps: 30 };
    case "1080p60":
    default:
      return { scale: 1, fps: 60 };
  }
}

function generateReleaseCopyMarkdown(params: {
  storyboard: Storyboard;
  timeline: TimelineData;
  preset: RenderPreset;
}): string {
  const { storyboard, timeline, preset } = params;
  const timestampsBlock = timeline.bilibiliTimestamps.join("\n");
  const firstChapter = storyboard.chapters[0]?.title ?? storyboard.title;

  return [
    `### 一、高点击标题组（前 14 字亮出核心实体与反差）`,
    `- **主推标题**：${storyboard.title}${storyboard.subtitle ? `｜${storyboard.subtitle}` : ""}`,
    `- **备选 A（第一性原理视角）**：为什么${storyboard.cognitiveQuestions.surfaceMyth}？拆透${firstChapter}`,
    `- **备选 B（失效边界视角）**：${storyboard.thesis}`,
    ``,
    `### 二、精准标签矩阵`,
    `\`${storyboard.episodeId}\` · \`深度解析\` · \`第一性原理\` · \`系统架构\` · \`硬核科普\``,
    ``,
    `### 三、视频简介（精确对齐 timeline.json -> bilibiliTimestamps）`,
    `${storyboard.cognitiveQuestions.surfaceMyth}`,
    `${storyboard.cognitiveQuestions.underlyingConstraint}`,
    ``,
    `⏱️ 章节空降目录：`,
    timestampsBlock,
    ``,
    `📌 一句话核心结论（Core Thesis）：${storyboard.thesis}`,
    `⚠️ 二阶边界条件：${storyboard.cognitiveQuestions.secondOrderBoundary}`,
    ``,
    `> 规格说明：${preset} 压制（${Math.round(timeline.durationMs / 1000)}s），首次上传稿件时建议同步提交 \`16:9\`（2560×1440）与 \`4:3\`（1920×1440）双封面。`,
    ``,
  ].join("\n");
}

export async function renderEpisode(
  options: RenderEpisodeOptions,
): Promise<RenderEpisodeResult> {
  const episodeDir = path.resolve(options.episodeDir);
  const preset = options.preset ?? "1080p60";
  const { scale, fps } = parsePreset(preset);
  const defaultConcurrency = Math.max(
    1,
    Math.min(8, os.cpus().length - 2),
  );
  const concurrency = Math.max(1, options.concurrency ?? defaultConcurrency);

  const storyboardPath = path.join(episodeDir, "storyboard.json");
  const timelinePath = path.join(episodeDir, "audio", "timeline.json");
  const coverConfigPath = path.join(episodeDir, "covers", "cover.config.json");
  const episodeConfigPath = path.join(episodeDir, "episode.config.json");

  const rawStoryboard = StoryboardSchema.parse(
    JSON.parse(await fs.readFile(storyboardPath, "utf-8")),
  );
  const rawTimeline = TimelineSchema.parse(
    JSON.parse(await fs.readFile(timelinePath, "utf-8")),
  );

  const storyboard: Storyboard = { ...rawStoryboard, fps };
  const timeline = retargetTimelineFps(rawTimeline, fps);

  let coverConfig: CoverProps | undefined;
  if (await fileExists(coverConfigPath)) {
    coverConfig = JSON.parse(
      await fs.readFile(coverConfigPath, "utf-8"),
    ) as CoverProps;
  }

  let episodeConfig: EpisodeConfig | undefined;
  if (await fileExists(episodeConfigPath)) {
    episodeConfig = EpisodeConfigSchema.parse(
      JSON.parse(await fs.readFile(episodeConfigPath, "utf-8")),
    );
  }

  const scenesIndexCandidates = [
    path.join(episodeDir, "scenes", "index.ts"),
    path.join(episodeDir, "scenes", "index.tsx"),
    path.join(episodeDir, "scenes", "index.js"),
  ];
  let scenesIndexPath: string | null = null;
  for (const c of scenesIndexCandidates) {
    if (await fileExists(c)) {
      scenesIndexPath = c;
      break;
    }
  }

  const tempWorkDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "bentoreel-render-"),
  );
  const entryPoint = path.join(tempWorkDir, "entry.tsx");
  const bundleOutDir = path.join(tempWorkDir, "bundle");

  const { cancelSignal, cancel } = makeCancelSignal();
  const onAbort = () => cancel();
  options.abortSignal?.addEventListener("abort", onAbort, { once: true });

  try {
    const scenesImportLine = scenesIndexPath
      ? `import * as _scenesNs from ${JSON.stringify(scenesIndexPath)};\nconst scenes = (_scenesNs.scenes && typeof _scenesNs.scenes === "object") ? _scenesNs.scenes : (_scenesNs.default && typeof _scenesNs.default === "object") ? _scenesNs.default : Object.fromEntries(Object.entries(_scenesNs).filter(([, v]) => typeof v === "function"));`
      : `const scenes = {};`;

    const entrySource = [
      `import { registerRoot } from "remotion";`,
      `import { createEpisodeRegistry } from "@bentoreel/engine";`,
      scenesImportLine,
      `const storyboard = ${JSON.stringify(storyboard)};`,
      `const timeline = ${JSON.stringify(timeline)};`,
      `const coverConfig = ${JSON.stringify(coverConfig)};`,
      `const episodeConfig = ${JSON.stringify(episodeConfig)};`,
      `const registry = createEpisodeRegistry({`,
      `  storyboard,`,
      `  timeline,`,
      `  scenes,`,
      `  coverConfig,`,
      `  episodeConfig,`,
      `});`,
      `registerRoot(registry.EpisodeRoot);`,
    ].join("\n");

    await fs.writeFile(entryPoint, entrySource, "utf-8");

    options.onProgress?.(2, "Bundling Remotion compositions");
    const aliases = buildWebpackAliases();

    const serveUrl = await bundle({
      entryPoint,
      outDir: bundleOutDir,
      publicDir: episodeDir,
      onProgress: (p) => {
        options.onProgress?.(Math.round(2 + p * 0.13), "Bundling assets");
      },
      webpackOverride: (config) => {
        const existingAlias =
          config.resolve?.alias && !Array.isArray(config.resolve.alias)
            ? config.resolve.alias
            : {};
        const existingModules = Array.isArray(config.resolve?.modules)
          ? config.resolve.modules
          : ["node_modules"];
        return {
          ...config,
          resolve: {
            ...config.resolve,
            alias: {
              ...existingAlias,
              ...aliases,
            },
            modules: [
              ...existingModules,
              path.join(MCP_SERVER_ROOT, "node_modules"),
              path.join(WORKSPACE_ROOT, "node_modules"),
              path.join(WORKSPACE_ROOT, "engine", "node_modules"),
            ],
          },
        };
      },
    });

    if (options.abortSignal?.aborted) {
      throw new Error("Render aborted before browser launch");
    }

    const browserExecutable = await resolveBrowserExecutable();
    const deliverablesDir = path.join(episodeDir, "deliverables");
    await fs.mkdir(deliverablesDir, { recursive: true });

    const mp4Path = path.join(
      deliverablesDir,
      `${storyboard.episodeId}-深度解读.mp4`,
    );
    const cover16x9Path = path.join(
      deliverablesDir,
      `${storyboard.episodeId}-封面-16x9.png`,
    );
    const cover4x3Path = path.join(
      deliverablesDir,
      `${storyboard.episodeId}-封面-4x3.png`,
    );
    const releaseCopyPath = path.join(
      deliverablesDir,
      `${storyboard.episodeId}-发布文案.md`,
    );

    options.onProgress?.(16, "Selecting MainVideo composition");
    const mainComp = await selectComposition({
      serveUrl,
      id: "MainVideo",
      browserExecutable,
      cancelSignal,
    });

    await renderMedia({
      composition: mainComp,
      serveUrl,
      codec: "h264",
      pixelFormat: "yuv420p",
      audioCodec: "aac",
      outputLocation: mp4Path,
      overwrite: true,
      scale,
      concurrency,
      browserExecutable,
      cancelSignal,
      onProgress: ({ progress, stitchStage }) => {
        const pct = Math.min(90, Math.round(18 + progress * 72));
        options.onProgress?.(
          pct,
          stitchStage === "muxing" ? "Muxing MP4 audio/video" : "Rendering MainVideo frames",
        );
      },
    });

    if (!options.skipCovers) {
      options.onProgress?.(92, "Rendering Cover16x9 (2560x1440)");
      const comp16x9 = await selectComposition({
        serveUrl,
        id: "Cover16x9",
        browserExecutable,
        cancelSignal,
      });
      await renderStill({
        composition: comp16x9,
        serveUrl,
        output: cover16x9Path,
        imageFormat: "png",
        overwrite: true,
        browserExecutable,
        cancelSignal,
      });

      options.onProgress?.(96, "Rendering Cover4x3 (1920x1440)");
      const comp4x3 = await selectComposition({
        serveUrl,
        id: "Cover4x3",
        browserExecutable,
        cancelSignal,
      });
      await renderStill({
        composition: comp4x3,
        serveUrl,
        output: cover4x3Path,
        imageFormat: "png",
        overwrite: true,
        browserExecutable,
        cancelSignal,
      });
    }

    const releaseCopy = generateReleaseCopyMarkdown({
      storyboard,
      timeline,
      preset,
    });
    await fs.writeFile(releaseCopyPath, releaseCopy, "utf-8");

    const mp4Stat = await fs.stat(mp4Path);
    options.onProgress?.(100, "Render complete");

    return {
      ok: true,
      mp4Path,
      cover16x9Path: options.skipCovers ? undefined : cover16x9Path,
      cover4x3Path: options.skipCovers ? undefined : cover4x3Path,
      releaseCopyPath,
      durationSec: Number((timeline.durationMs / 1000).toFixed(2)),
      fileSizeBytes: mp4Stat.size,
    };
  } finally {
    options.abortSignal?.removeEventListener("abort", onAbort);
    await fs.rm(tempWorkDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
