import fs from "node:fs/promises";
import path from "node:path";
import { StoryboardSchema } from "@bentoreel/engine";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { checkScript } from "../aligner/script-checker.js";
import { synthesizeEpisodeAudio, TtsDriverError } from "../tts/index.js";
import { jsonToolResult, type ToolContext } from "./context.js";

export function registerScriptAndAudioTools(
  server: McpServer,
  ctx: ToolContext,
): void {
  registerAppTool(
    server,
    "bentoreel_check_script",
    {
      title: "Check BentoReel Storyboard Script",
      description:
        "Pre-TTS dual-track script linter: rejects forbidden raw symbols (%, $, ->, >=, markdown) in spokenText, verifies anchorWords substrings, checks screenText <= maxSubUnits, and estimates narration duration.",
      inputSchema: {
        episodeDir: z.string().min(1),
        maxSubUnits: z.number().int().positive().optional(),
      },
      _meta: {
        ui: {
          visibility: ["model"],
        },
      },
    },
    async (args) => {
      const result = await checkScript({
        episodeDir: args.episodeDir,
        maxSubUnits: args.maxSubUnits,
      });
      return jsonToolResult(result as unknown as Record<string, unknown>);
    },
  );

  registerAppTool(
    server,
    "bentoreel_synthesize_audio",
    {
      title: "Synthesize Episode Voiceover & Align Timeline",
      description:
        "Synthesizes 24kHz mono 16-bit PCM WAV voiceover via volcengine-doubao, google-gemini, edge-tts, or external-wav with active RMS loudness matching, 20ms crossfades, 500ms chapter pauses, 1.2s tail pad, and Viterbi DP alignment to audio/timeline.json.",
      inputSchema: {
        episodeDir: z.string().min(1),
        driver: z.enum([
          "volcengine-doubao",
          "google-gemini",
          "edge-tts",
          "external-wav",
        ]),
        voice: z.string().optional(),
        externalWavPath: z.string().optional(),
        speakingRate: z.number().min(0.5).max(2.0).optional(),
      },
      _meta: {
        ui: {
          visibility: ["model"],
        },
      },
    },
    async (args) => {
      try {
        const res = await synthesizeEpisodeAudio({
          episodeDir: args.episodeDir,
          driver: args.driver,
          voice: args.voice,
          externalWavPath: args.externalWavPath,
          speakingRate: args.speakingRate,
        });

        try {
          const sb = StoryboardSchema.parse(
            JSON.parse(
              await fs.readFile(
                path.join(path.resolve(args.episodeDir), "storyboard.json"),
                "utf-8",
              ),
            ),
          );
          await ctx.stateStore.recordEpisode({
            episodeDir: args.episodeDir,
            episodeId: sb.episodeId,
            title: sb.title,
          });
        } catch {
          // ignore state update failure
        }

        return jsonToolResult({
          ok: res.ok,
          wavPath: res.wavPath,
          timelinePath: res.timelinePath,
          durationMs: res.durationMs,
          totalFrames: res.totalFrames,
          driver: res.driver,
          chapterTimestamps: res.chapterTimestamps,
          warnings: res.warnings,
        });
      } catch (err) {
        if (err instanceof TtsDriverError) {
          return jsonToolResult(
            {
              ok: false,
              error: err.toJSON(),
            },
            true,
          );
        }
        return jsonToolResult(
          {
            ok: false,
            error: {
              code: "SYNTHESIS_ERROR",
              driver: args.driver,
              message: err instanceof Error ? err.message : String(err),
            },
          },
          true,
        );
      }
    },
  );
}
