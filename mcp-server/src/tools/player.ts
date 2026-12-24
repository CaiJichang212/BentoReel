import fs from "node:fs/promises";
import path from "node:path";
import {
  EpisodeConfigSchema,
  StoryboardSchema,
  TimelineSchema,
  type CoverProps,
  type EpisodeConfig,
  type Storyboard,
  type TimelineData,
} from "@bentoreel/engine";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { FrameAnnotation, RecentEpisodeEntry } from "../state.js";
import { jsonToolResult, type ToolContext } from "./context.js";

const PLAYER_RESOURCE_URI = "ui://bentoreel/player.html";
const INLINE_CHUNK_SIZE = 256 * 1024;

const FrameAnnotationSchema = z.object({
  id: z.string().min(1),
  frame: z.number().int().nonnegative(),
  mmss: z.string(),
  chapterId: z.string().optional(),
  activeSceneFile: z.string().optional(),
  note: z.string(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
});

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function readEpisodeMetadata(episodeDir: string): Promise<{
  storyboard: Storyboard;
  timeline?: TimelineData;
  coverConfig?: CoverProps;
  episodeConfig?: EpisodeConfig;
}> {
  const resolved = path.resolve(episodeDir);
  const storyboard = StoryboardSchema.parse(
    JSON.parse(await fs.readFile(path.join(resolved, "storyboard.json"), "utf-8")),
  );

  let timeline: TimelineData | undefined;
  const timelinePath = path.join(resolved, "audio", "timeline.json");
  if (await fileExists(timelinePath)) {
    timeline = TimelineSchema.parse(
      JSON.parse(await fs.readFile(timelinePath, "utf-8")),
    );
  }

  let coverConfig: CoverProps | undefined;
  const coverPath = path.join(resolved, "covers", "cover.config.json");
  if (await fileExists(coverPath)) {
    coverConfig = JSON.parse(
      await fs.readFile(coverPath, "utf-8"),
    ) as CoverProps;
  }

  let episodeConfig: EpisodeConfig | undefined;
  const configPath = path.join(resolved, "episode.config.json");
  if (await fileExists(configPath)) {
    episodeConfig = EpisodeConfigSchema.parse(
      JSON.parse(await fs.readFile(configPath, "utf-8")),
    );
  }

  return { storyboard, timeline, coverConfig, episodeConfig };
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

async function scanWorkspaceEpisodes(
  workspaceDir: string,
): Promise<RecentEpisodeEntry[]> {
  const episodesRoot = path.join(path.resolve(workspaceDir), "episodes");
  const found: RecentEpisodeEntry[] = [];
  try {
    const entries = await fs.readdir(episodesRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const epDir = path.join(episodesRoot, entry.name);
      const sbPath = path.join(epDir, "storyboard.json");
      if (!(await fileExists(sbPath))) continue;
      try {
        const sb = StoryboardSchema.parse(
          JSON.parse(await fs.readFile(sbPath, "utf-8")),
        );
        const stat = await fs.stat(sbPath);
        found.push({
          episodeDir: epDir,
          episodeId: sb.episodeId,
          title: sb.title,
          updatedAt: stat.mtime.toISOString(),
        });
      } catch {
        // skip invalid storyboard
      }
    }
  } catch {
    // workspace has no episodes dir yet
  }
  return found;
}

export function registerPlayerAndAppTools(
  server: McpServer,
  ctx: ToolContext,
): void {
  registerAppTool(
    server,
    "bentoreel_open_player",
    {
      title: "Open BentoReel Sidebar Player",
      description:
        "Opens or refreshes the interactive BentoReel Player MCP App in the sidebar aux_pane/global view. All arguments are optional for empty-state or recent-episode launches.",
      inputSchema: {
        episodeDir: z.string().optional(),
        initialFrame: z.number().int().nonnegative().optional(),
        initialTab: z.enum(["video", "cover16x9", "cover4x3"]).optional(),
      },
      _meta: {
        ui: {
          resourceUri: PLAYER_RESOURCE_URI,
          visibility: ["model", "app"],
        },
        "com.google.antigravity/ui": {
          entrypoints: [
            {
              type: "aux_pane",
              title: "BentoReel Player",
              hideFloatingComposer: true,
            },
            {
              type: "global",
              title: "BentoReel Player",
              hideFloatingComposer: true,
            },
          ],
        },
      },
    },
    async (args) => {
      const recentState = await ctx.stateStore.listRecentEpisodes();
      const targetDir = args.episodeDir
        ? path.resolve(args.episodeDir)
        : recentState.lastEpisodeDir;

      if (!targetDir || !(await fileExists(path.join(targetDir, "storyboard.json")))) {
        return jsonToolResult({
          emptyState: true,
          episodeDir: null,
          episodeId: null,
          title: "No Episode Loaded",
          fps: 60,
          totalFrames: 1,
          chapters: [],
          hasAudio: false,
          coverConfig: null,
          annotations: [],
          bundleRevision: null,
          recentEpisodes: recentState.recentEpisodes,
          initialFrame: args.initialFrame ?? 0,
          initialTab: args.initialTab ?? "video",
        });
      }

      const { storyboard, timeline, coverConfig } =
        await readEpisodeMetadata(targetDir);
      const effectiveTimeline = timeline ?? buildFallbackTimeline(storyboard);
      const annotations = await ctx.stateStore.getAnnotations(targetDir);
      const bundleInfo = await ctx.bundleServer.registerEpisode(targetDir);

      await ctx.stateStore.recordEpisode({
        episodeDir: targetDir,
        episodeId: storyboard.episodeId,
        title: storyboard.title,
      });
      const updatedRecent = await ctx.stateStore.listRecentEpisodes();

      return jsonToolResult({
        emptyState: false,
        episodeDir: targetDir,
        episodeId: storyboard.episodeId,
        title: storyboard.title,
        fps: effectiveTimeline.fps,
        totalFrames: effectiveTimeline.totalFrames,
        chapters: effectiveTimeline.chapters,
        hasAudio: Boolean(timeline?.audioFile),
        coverConfig: coverConfig ?? null,
        annotations,
        bundleRevision: bundleInfo.revision,
        recentEpisodes: updatedRecent.recentEpisodes,
        initialFrame: args.initialFrame ?? 0,
        initialTab: args.initialTab ?? "video",
      });
    },
  );

  registerAppTool(
    server,
    "bentoreel_app_get_bundle",
    {
      title: "Get Episode Player Bundle",
      description:
        "App-only tool invoked by the Sidebar Player UI to fetch loopback ESM bundleUrl, assetBaseUrl, storyboard, timeline, coverConfig, and persisted annotations.",
      inputSchema: {
        episodeDir: z.string().min(1),
        chunkIndex: z.number().int().nonnegative().optional(),
        includeInlineAssets: z.boolean().optional(),
      },
      _meta: {
        ui: {
          visibility: ["app"],
        },
      },
    },
    async (args) => {
      const episodeDir = path.resolve(args.episodeDir);
      const { storyboard, timeline, coverConfig, episodeConfig } =
        await readEpisodeMetadata(episodeDir);
      const effectiveTimeline = timeline ?? buildFallbackTimeline(storyboard);
      const annotations = await ctx.stateStore.getAnnotations(episodeDir);
      const bundleInfo = await ctx.bundleServer.registerEpisode(episodeDir);

      const chunkIndex = args.chunkIndex ?? 0;
      const totalChunks = Math.max(
        1,
        Math.ceil(bundleInfo.bundleCode.length / INLINE_CHUNK_SIZE),
      );
      const inlineBundleCode = args.includeInlineAssets
        ? bundleInfo.bundleCode.slice(
            chunkIndex * INLINE_CHUNK_SIZE,
            (chunkIndex + 1) * INLINE_CHUNK_SIZE,
          )
        : undefined;

      return jsonToolResult({
        episodeDir,
        episodeId: storyboard.episodeId,
        bundleRevision: bundleInfo.revision,
        bundleUrl: bundleInfo.bundleUrl,
        assetBaseUrl: bundleInfo.assetBaseUrl,
        storyboard,
        timeline: effectiveTimeline,
        coverConfig: coverConfig ?? null,
        episodeConfig: episodeConfig ?? null,
        annotations,
        chunkIndex,
        totalChunks,
        ...(inlineBundleCode !== undefined ? { inlineBundleCode } : {}),
      });
    },
  );

  registerAppTool(
    server,
    "bentoreel_app_list_episodes",
    {
      title: "List BentoReel Episodes",
      description:
        "App-only tool returning lastEpisodeDir and recentEpisodes (plus workspace episodes when workspaceDir is supplied) for episode switching inside the Sidebar Player.",
      inputSchema: {
        workspaceDir: z.string().optional(),
      },
      _meta: {
        ui: {
          visibility: ["app"],
        },
      },
    },
    async (args) => {
      const stateList = await ctx.stateStore.listRecentEpisodes();
      const merged = new Map<string, RecentEpisodeEntry>();
      for (const entry of stateList.recentEpisodes) {
        merged.set(path.resolve(entry.episodeDir), entry);
      }
      if (args.workspaceDir) {
        const scanned = await scanWorkspaceEpisodes(args.workspaceDir);
        for (const entry of scanned) {
          const resolved = path.resolve(entry.episodeDir);
          if (!merged.has(resolved)) {
            merged.set(resolved, entry);
          }
        }
      }
      const recentEpisodes = Array.from(merged.values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
      return jsonToolResult({
        lastEpisodeDir: stateList.lastEpisodeDir ?? null,
        recentEpisodes,
      });
    },
  );

  registerAppTool(
    server,
    "bentoreel_app_save_annotations",
    {
      title: "Save Episode Frame Annotations",
      description:
        "App-only tool that eagerly persists accumulated director FrameAnnotation[] entries to <dataDir>/state.json.",
      inputSchema: {
        episodeDir: z.string().min(1),
        annotations: z.array(FrameAnnotationSchema),
      },
      _meta: {
        ui: {
          visibility: ["app"],
        },
      },
    },
    async (args) => {
      const saved: FrameAnnotation[] = await ctx.stateStore.saveAnnotations(
        args.episodeDir,
        args.annotations,
      );
      return jsonToolResult({
        ok: true,
        count: saved.length,
      });
    },
  );
}
