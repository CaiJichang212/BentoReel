import fs from "node:fs/promises";
import path from "node:path";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { jsonToolResult, type ToolContext } from "./context.js";

function sanitizeSlug(slug: string): string {
  return slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "episode";
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function registerInitEpisodeTool(server: McpServer, ctx: ToolContext): void {
  registerAppTool(
    server,
    "bentoreel_init_episode",
    {
      title: "Initialize BentoReel Episode",
      description:
        "Scaffold a new BentoReel v3.0 episode directory under <workspaceDir>/episodes/YYYY-MM-DD-<slug>/ with thesis.md, storyboard.json, starter scenes/, and covers/cover.config.json.",
      inputSchema: {
        workspaceDir: z.string().min(1),
        slug: z.string().min(1),
        title: z.string().min(1),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        arc: z.enum(["A", "B", "C"]).optional(),
        fps: z.union([z.literal(60), z.literal(30)]).optional(),
      },
      _meta: {
        ui: {
          visibility: ["model"],
        },
      },
    },
    async (args) => {
      const workspaceDir = path.resolve(args.workspaceDir);
      const safeSlug = sanitizeSlug(args.slug);
      const dateStr = args.date ?? todayIsoDate();
      const episodeId = `${dateStr}-${safeSlug}`;
      const episodeDir = path.join(workspaceDir, "episodes", episodeId);
      const arc = args.arc ?? "A";
      const fps = args.fps ?? 60;

      const dirs = [
        "assets",
        "audio",
        "scenes",
        "covers",
        "audit",
        "deliverables",
      ];
      for (const d of dirs) {
        await fs.mkdir(path.join(episodeDir, d), { recursive: true });
      }

      const filesCreated: string[] = [];

      const thesisPath = path.join(episodeDir, "thesis.md");
      const thesisContent = [
        `# ${args.title} (${episodeId})`,
        ``,
        `## Cognitive Penetration 3-Question Gate`,
        ``,
        `1. **Surface Myth / Consensus（表象共识）**: `,
        `   - TODO: Summarize the mainstream consensus or intuition.`,
        `2. **Underlying Constraint & Counter-Intuitive Truth（底层约束与反直觉真相）**: `,
        `   - TODO: Identify the first-principles bottleneck or equilibrium that contradicts the surface myth.`,
        `3. **Second-Order Consequence & Failure Boundary（二阶推论与失效边界）**: `,
        `   - TODO: Specify the feedback loop and exact boundary condition where the conclusion inverts.`,
        ``,
        `## Core Thesis`,
        ``,
        `> TODO: One crisp thesis sentence proven across all chapters.`,
        ``,
      ].join("\n");
      await fs.writeFile(thesisPath, thesisContent, "utf-8");
      filesCreated.push("thesis.md");

      const starterStoryboard = {
        schemaVersion: "3.0" as const,
        episodeId,
        title: args.title,
        subtitle: "第一性原理深度拆解",
        thesis: "TODO: Replace with single Core Thesis from thesis.md",
        cognitiveQuestions: {
          surfaceMyth: "TODO: Surface myth",
          underlyingConstraint: "TODO: Underlying constraint",
          secondOrderBoundary: "TODO: Second-order failure boundary",
        },
        arc,
        fps,
        targetDurationSec: 240,
        chapters: [
          {
            id: "ch01-surface-myth",
            title: "表象误区与核心张力",
            tone: "dark" as const,
            visualMetaphor: "Split contrast between intuition card and physical constraint gauge",
            sceneComponent: "Ch01SurfaceMyth",
            durationHintSec: 45,
            transition: "fade" as const,
            beats: [
              {
                id: "ch01-b01",
                spokenText: `我们先来看一个常见的直觉误区，关于${args.title}，大多数人只看到了表面效率。`,
                screenText: `${args.title}：直觉表象 vs 底层约束`,
                anchorWords: ["直觉误区", "表面效率"],
                emphasis: "kinetic" as const,
                sfxKind: "chapter" as const,
                cameraCue: {
                  mode: "wide" as const,
                  zoom: 1.0,
                },
              },
            ],
          },
        ],
      };
      await fs.writeFile(
        path.join(episodeDir, "storyboard.json"),
        JSON.stringify(starterStoryboard, null, 2),
        "utf-8",
      );
      filesCreated.push("storyboard.json");

      const starterCover = {
        categoryPill: `ARC ${arc} · 深度解析`,
        headlineLine1: args.title,
        headlineLine2: "拆透底层约束与失效边界",
        highlightToken: "底层约束",
        focalCard: {
          title: "核心机制对照",
          metric: "3-Q",
          subtitle: "表象 · 约束 · 边界",
        },
        tone: "dark",
      };
      await fs.writeFile(
        path.join(episodeDir, "covers", "cover.config.json"),
        JSON.stringify(starterCover, null, 2),
        "utf-8",
      );
      filesCreated.push("covers/cover.config.json");

      const starterScene = [
        `import React from "react";`,
        `import {`,
        `  StageCanvas,`,
        `  CameraRig,`,
        `  KineticTypography,`,
        `  MotionSfx,`,
        `  useAnchorFrame,`,
        `  type SceneProps,`,
        `} from "@bentoreel/engine";`,
        ``,
        `export const Ch01SurfaceMyth: React.FC<SceneProps> = ({ chapter, storyboardChapter, tone }) => {`,
        `  const focusFrame = useAnchorFrame("表面效率", 60);`,
        ``,
        `  return (`,
        `    <StageCanvas tone={tone} showGrid>`,
        `      <MotionSfx at={0} kind="chapter" />`,
        `      <MotionSfx at={focusFrame} kind="tactile" volume={0.35} />`,
        `      <CameraRig`,
        `        keyframes={[`,
        `          { frame: 0, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },`,
        `          { frame: focusFrame, x: 1920, y: 1040, zoom: 1.18, preset: "crisp" },`,
        `        ]}`,
        `      >`,
        `        <div`,
        `          style={{`,
        `            position: "absolute",`,
        `            inset: 0,`,
        `            display: "flex",`,
        `            flexDirection: "column",`,
        `            alignItems: "center",`,
        `            justifyContent: "center",`,
        `            padding: "240px 320px",`,
        `            gap: 48,`,
        `          }}`,
        `        >`,
        `          <KineticTypography`,
        `            tone={tone}`,
        `            align="center"`,
        `            fontSize={108}`,
        `            startFrame={8}`,
        `            lines={[`,
        `              { text: chapter.title, weight: 800 },`,
        `              { text: storyboardChapter.visualMetaphor, weight: 400 },`,
        `            ]}`,
        `          />`,
        `        </div>`,
        `      </CameraRig>`,
        `    </StageCanvas>`,
        `  );`,
        `};`,
        ``,
      ].join("\n");
      await fs.writeFile(
        path.join(episodeDir, "scenes", "ch01-surface-myth.tsx"),
        starterScene,
        "utf-8",
      );
      filesCreated.push("scenes/ch01-surface-myth.tsx");

      const scenesIndex = [
        `import type React from "react";`,
        `import type { SceneProps } from "@bentoreel/engine";`,
        `import { Ch01SurfaceMyth } from "./ch01-surface-myth.tsx";`,
        ``,
        `export const scenes: Record<string, React.FC<SceneProps>> = {`,
        `  "ch01-surface-myth": Ch01SurfaceMyth,`,
        `};`,
        ``,
        `export default scenes;`,
        ``,
      ].join("\n");
      await fs.writeFile(
        path.join(episodeDir, "scenes", "index.ts"),
        scenesIndex,
        "utf-8",
      );
      filesCreated.push("scenes/index.ts");

      await ctx.stateStore.recordEpisode({
        episodeDir,
        episodeId,
        title: args.title,
      });

      return jsonToolResult({
        episodeDir,
        episodeId,
        filesCreated,
      });
    },
  );
}
