import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  inspectEpisodeFrames,
  type InspectFramesOptions,
  type InspectFramesResult,
} from "../inspector/index.js";
import { jsonToolResult, type ToolContext } from "./context.js";

export type { InspectFramesOptions, InspectFramesResult };

export function registerInspectTool(
  server: McpServer,
  _ctx: ToolContext,
): void {
  registerAppTool(
    server,
    "bentoreel_inspect_frames",
    {
      title: "Inspect Episode Frames (AST + DOM + Contact Sheet)",
      description:
        "Runs the triple deterministic gate: TypeScript AST determinism/anchor scan, headless Playwright Chromium DOM overflow/overlap/cover-safe-area inspection, and generates audit/video_audit_contact_sheet.png.",
      inputSchema: {
        episodeDir: z.string().min(1),
        includeCovers: z.boolean().optional(),
        extraFrames: z.array(z.number().int().nonnegative()).optional(),
      },
      _meta: {
        ui: {
          visibility: ["model"],
        },
      },
    },
    async (args) => {
      const result = await inspectEpisodeFrames({
        episodeDir: args.episodeDir,
        includeCovers: args.includeCovers,
        extraFrames: args.extraFrames,
      });
      return jsonToolResult(
        result as unknown as Record<string, unknown>,
        !result.ok,
      );
    },
  );
}
