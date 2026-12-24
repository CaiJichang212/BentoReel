import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { renderEpisode } from "../renderer/index.js";
import { jsonToolResult, type ToolContext } from "./context.js";

export function registerRenderTool(server: McpServer, _ctx: ToolContext): void {
  registerAppTool(
    server,
    "bentoreel_render_episode",
    {
      title: "Render Episode Video & Bilibili Covers",
      description:
        "Renders 1080p60/1080p30/4k60/4k30 H.264 MP4, Cover16x9 (2560x1440), Cover4x3 (1920x1440), and timestamped Bilibili release copy via headless Remotion renderer with MCP progress notifications.",
      inputSchema: {
        episodeDir: z.string().min(1),
        preset: z.enum(["1080p60", "1080p30", "4k60", "4k30"]).optional(),
        concurrency: z.number().int().positive().optional(),
        skipCovers: z.boolean().optional(),
      },
      _meta: {
        ui: {
          visibility: ["model", "app"],
        },
      },
    },
    async (args, extra) => {
      const progressToken = extra._meta?.progressToken;
      let lastSentPct = -1;

      const emitProgress = (pct: number, message: string) => {
        if (progressToken === undefined) return;
        if (pct === lastSentPct && pct < 100) return;
        lastSentPct = pct;
        void extra
          .sendNotification({
            method: "notifications/progress",
            params: {
              progressToken,
              progress: pct,
              total: 100,
              message,
            },
          })
          .catch(() => undefined);
      };

      try {
        const result = await renderEpisode({
          episodeDir: args.episodeDir,
          preset: args.preset,
          concurrency: args.concurrency,
          skipCovers: args.skipCovers,
          onProgress: emitProgress,
          abortSignal: extra.signal,
        });

        return jsonToolResult(result as unknown as Record<string, unknown>);
      } catch (err) {
        return jsonToolResult(
          {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          },
          true,
        );
      }
    },
  );
}
