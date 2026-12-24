import fs from "node:fs/promises";
import path from "node:path";
import {
  CoverPropsSchema,
  EpisodeConfigSchema,
  StoryboardSchema,
  TimelineSchema,
  type CoverProps,
  type EpisodeConfig,
  type Storyboard,
  type TimelineData,
} from "@bentoreel/engine";
import { scanEpisodeAst } from "./ast-scanner.js";
import { generateContactSheet } from "./contact-sheet.js";
import { scanEpisodeDom } from "./dom-scanner.js";
import type {
  InspectFramesOptions,
  InspectFramesResult,
} from "./types.js";

export type {
  AstViolation,
  AstViolationRule,
  CapturedFrameTile,
  CoverSafeAreaViolation,
  DomViolation,
  DomViolationType,
  InspectFramesOptions,
  InspectFramesResult,
  SampledFrameSpec,
} from "./types.js";

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function buildFallbackTimeline(storyboard: Storyboard): TimelineData {
  const fps = storyboard.fps || 60;
  let cursorMs = 0;
  const chapters = storyboard.chapters.map((ch) => {
    const durMs = Math.max(1000, Math.round(ch.durationHintSec * 1000));
    const startMs = cursorMs;
    const endMs = cursorMs + durMs;
    cursorMs = endMs;
    const totalSec = Math.floor(startMs / 1000);
    const mmss = `${String(Math.floor(totalSec / 60)).padStart(2, "0")}:${String(totalSec % 60).padStart(2, "0")}`;
    return {
      id: ch.id,
      title: ch.title,
      tone: ch.tone,
      startMs,
      endMs,
      startFrame: Math.round((startMs / 1000) * fps),
      endFrame: Math.round((endMs / 1000) * fps),
      mmss,
    };
  });
  const durationMs = Math.max(1000, cursorMs);
  const totalFrames = Math.max(1, Math.ceil((durationMs / 1000) * fps));

  return {
    schemaVersion: "3.0",
    episodeId: storyboard.episodeId,
    fps,
    sampleRate: 24000,
    durationMs,
    totalFrames,
    audioFile: "",
    driver: "external-wav",
    words: [],
    beats: [],
    chapters,
    anchors: {},
    rmsEnvelope: { hopMs: 50, values: [] },
    bilibiliTimestamps: chapters.map((c) => `${c.mmss} ${c.title}`),
  };
}

export async function inspectEpisodeFrames(
  options: InspectFramesOptions,
): Promise<InspectFramesResult> {
  const episodeDir = path.resolve(options.episodeDir);
  const warnings: string[] = [];

  const storyboardPath = path.join(episodeDir, "storyboard.json");
  const storyboard = StoryboardSchema.parse(
    JSON.parse(await fs.readFile(storyboardPath, "utf-8")),
  );

  const timelinePath = path.join(episodeDir, "audio", "timeline.json");
  const hasTimelineFile = await fileExists(timelinePath);
  let timeline: TimelineData;
  if (hasTimelineFile) {
    timeline = TimelineSchema.parse(
      JSON.parse(await fs.readFile(timelinePath, "utf-8")),
    );
  } else {
    warnings.push(
      "audio/timeline.json not found; using storyboard duration hints for frame sampling and skipping timeline.anchors enforcement.",
    );
    timeline = buildFallbackTimeline(storyboard);
  }

  let coverConfig: CoverProps | undefined;
  const coverConfigPath = path.join(episodeDir, "covers", "cover.config.json");
  if (await fileExists(coverConfigPath)) {
    coverConfig = CoverPropsSchema.parse(
      JSON.parse(await fs.readFile(coverConfigPath, "utf-8")),
    );
  }

  let episodeConfig: EpisodeConfig | undefined;
  const episodeConfigPath = path.join(episodeDir, "episode.config.json");
  if (await fileExists(episodeConfigPath)) {
    episodeConfig = EpisodeConfigSchema.parse(
      JSON.parse(await fs.readFile(episodeConfigPath, "utf-8")),
    );
  }

  const auditDir = path.join(episodeDir, "audit");
  await fs.mkdir(auditDir, { recursive: true });
  const contactSheetPath = path.join(
    auditDir,
    "video_audit_contact_sheet.png",
  );
  const reportPath = path.join(auditDir, "inspection-report.json");

  // 1. TypeScript AST Scan
  const astResult = await scanEpisodeAst({
    episodeDir,
    storyboard,
    timeline: hasTimelineFile ? timeline : undefined,
    hasTimelineFile,
  });

  // 2. Headless Chromium DOM Geometry & Safe-Area Scan + Contact Sheet
  const domScan = await scanEpisodeDom({
    episodeDir,
    storyboard,
    timeline,
    episodeConfig,
    coverConfig,
    includeCovers: options.includeCovers,
    extraFrames: options.extraFrames,
  });

  try {
    warnings.push(...domScan.warnings);
    await generateContactSheet({
      tiles: domScan.tiles,
      outputPath: contactSheetPath,
      title: `${storyboard.episodeId} · ${storyboard.title}`,
      browser: domScan.browser,
    });
  } finally {
    await domScan.closeResources();
  }

  const ok =
    astResult.violations.length === 0 &&
    domScan.domViolations.length === 0 &&
    domScan.coverSafeAreaViolations.length === 0;

  const result: InspectFramesResult = {
    ok,
    episodeDir,
    episodeId: storyboard.episodeId,
    astViolations: astResult.violations,
    domViolations: domScan.domViolations,
    coverSafeAreaViolations: domScan.coverSafeAreaViolations,
    contactSheetPath,
    reportPath,
    inspectedFrameCount: domScan.tiles.length,
    sampledFrames: domScan.sampledFrames,
    warnings,
  };

  await fs.writeFile(reportPath, JSON.stringify(result, null, 2), "utf-8");
  return result;
}
