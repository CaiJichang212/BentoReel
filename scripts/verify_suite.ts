import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  CoverProps,
  SfxKind,
  Storyboard,
} from "../engine/src/index.js";
import {
  FONT_STACKS,
  SPRING_PRESETS,
  TimelineSchema,
  bundledAmbientBgmDataUri,
  bundledSfxDataUri,
  computeDuckedBgmDb,
  darkTheme,
  getTheme,
  lightTheme,
} from "../mcp-server/node_modules/@bentoreel/engine/dist/index.js";
import { Client } from "../mcp-server/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js";
import { StdioClientTransport } from "../mcp-server/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js";
import { checkScript, lintStoryboard } from "../mcp-server/src/aligner/script-checker.js";
import {
  decodeWavPcm16,
  encodeWavPcm16Mono,
} from "../mcp-server/src/aligner/wav-utils.js";
import { inspectEpisodeFrames } from "../mcp-server/src/inspector/index.js";
import {
  parseVttCues,
  resolveEdgeTtsCommand,
} from "../mcp-server/src/tts/edge-tts.js";
import {
  getGeminiCredentials,
  pcm16LeBufferToFloat32,
  synthesizeGeminiSegment,
} from "../mcp-server/src/tts/google-gemini.js";
import {
  synthesizeEpisodeAudio,
  TtsDriverError,
} from "../mcp-server/src/tts/index.js";
import {
  getVolcengineCredentials,
  parseVolcengineFrontendCues,
  synthesizeVolcengineSegment,
} from "../mcp-server/src/tts/volcengine-doubao.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKTREE_ROOT = path.resolve(__dirname, "..");
const MAIN_REPO_ROOT = path.resolve(WORKTREE_ROOT, "../..");
const MCP_SERVER_ROOT = path.join(WORKTREE_ROOT, "mcp-server");
const MCP_DIST_INDEX = path.join(MCP_SERVER_ROOT, "dist", "index.js");
const PLAYER_HTML_PATH = path.join(MCP_SERVER_ROOT, "dist", "ui", "player.html");

interface GateReport {
  gate: number;
  name: string;
  ok: boolean;
  durationMs: number;
  details: Record<string, unknown>;
  error?: string;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertClose(
  actual: number,
  expected: number,
  tolerance: number,
  label: string,
): void {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(
      `Assertion failed (${label}): expected ${expected} +/- ${tolerance}, got ${actual}`,
    );
  }
}

async function execCommand(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {},
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, {
      cwd: options.cwd ?? WORKTREE_ROOT,
      env: options.env ?? process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let timer: NodeJS.Timeout | undefined;
    if (options.timeoutMs) {
      timer = setTimeout(() => {
        proc.kill("SIGKILL");
        reject(new Error(`Command timed out after ${options.timeoutMs}ms: ${command} ${args.join(" ")}`));
      }, options.timeoutMs);
    }
    proc.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    proc.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code ?? 1 });
    });
  });
}

async function runCommandOrThrow(
  command: string,
  args: string[],
  label: string,
  options: { cwd?: string; timeoutMs?: number } = {},
): Promise<string> {
  const res = await execCommand(command, args, options);
  if (res.exitCode !== 0) {
    throw new Error(
      `${label} failed (exit ${res.exitCode}):\n${(res.stderr || res.stdout).slice(-2000)}`,
    );
  }
  return res.stdout;
}

function generateSpeechBurstsSamples(params: {
  segmentDurationsMs: number[];
  gapMs?: number;
  trailingSilenceMs?: number;
  sampleRate?: number;
  amplitude?: number;
}): Float32Array {
  const sampleRate = params.sampleRate ?? 24000;
  const gapMs = params.gapMs ?? 200;
  const trailingSilenceMs = params.trailingSilenceMs ?? 0;
  const amplitude = params.amplitude ?? 0.25;

  const chunks: Float32Array[] = [];
  let totalSamples = 0;

  for (let idx = 0; idx < params.segmentDurationsMs.length; idx++) {
    const durMs = params.segmentDurationsMs[idx];
    const segSamples = Math.max(1, Math.round((sampleRate * durMs) / 1000));
    const buf = new Float32Array(segSamples);
    const freq = 220 + (idx % 4) * 40;
    for (let i = 0; i < segSamples; i++) {
      const t = i / sampleRate;
      const env =
        i < 100
          ? i / 100
          : i > segSamples - 100
            ? (segSamples - i) / 100
            : 1;
      buf[i] =
        amplitude *
        env *
        (0.7 * Math.sin(2 * Math.PI * freq * t) +
          0.3 * Math.sin(2 * Math.PI * freq * 2.01 * t));
    }
    chunks.push(buf);
    totalSamples += segSamples;

    if (idx < params.segmentDurationsMs.length - 1 && gapMs > 0) {
      const gapSamples = Math.round((sampleRate * gapMs) / 1000);
      chunks.push(new Float32Array(gapSamples));
      totalSamples += gapSamples;
    }
  }

  if (trailingSilenceMs > 0) {
    const padSamples = Math.round((sampleRate * trailingSilenceMs) / 1000);
    chunks.push(new Float32Array(padSamples));
    totalSamples += padSamples;
  }

  const out = new Float32Array(totalSamples);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

async function writeDeterministicWav(params: {
  filePath: string;
  segmentDurationsMs: number[];
  gapMs?: number;
  trailingSilenceMs?: number;
  sampleRate?: number;
}): Promise<Buffer> {
  const sampleRate = params.sampleRate ?? 24000;
  const samples = generateSpeechBurstsSamples({
    segmentDurationsMs: params.segmentDurationsMs,
    gapMs: params.gapMs,
    trailingSilenceMs: params.trailingSilenceMs,
    sampleRate,
  });
  const wav = encodeWavPcm16Mono(samples, sampleRate);
  await fs.mkdir(path.dirname(params.filePath), { recursive: true });
  await fs.writeFile(params.filePath, wav);
  return wav;
}

function makeSmokeStoryboard(overrides: Partial<Storyboard> = {}): Storyboard {
  return {
    schemaVersion: "3.0",
    episodeId: "2026-12-21-verify-smoke",
    title: "第一性原理验证烟雾样本",
    subtitle: "自动化质检短片",
    thesis: "确定性工程链路保证每一帧与每一词精确同步。",
    cognitiveQuestions: {
      surfaceMyth: "很多人以为只要画面炫酷就可以忽略帧级对齐。",
      underlyingConstraint: "多步渲染中任何非确定性都会破坏音画同步。",
      secondOrderBoundary: "当帧率切换或局部重绘时漂移会被成倍放大。",
    },
    arc: "A",
    fps: 30,
    targetDurationSec: 200,
    chapters: [
      {
        id: "ch01-myth",
        title: "表象误区",
        tone: "dark",
        visualMetaphor: "单步精度与多步验证对照",
        sceneComponent: "Ch01Myth",
        durationHintSec: 0.8,
        transition: "fade",
        beats: [
          {
            id: "ch01-b01",
            spokenText: "很多人误以为模型变强之后验证机制就不再重要。",
            screenText: "表象误区：验证机制是否多余？",
            anchorWords: ["模型", "验证机制"],
            emphasis: "kinetic",
            sfxKind: "chapter",
            cameraCue: { mode: "wide", zoom: 1.0 },
          },
        ],
      },
      {
        id: "ch02-constraint",
        title: "底层约束",
        tone: "light",
        visualMetaphor: "反馈闭环与确定性收敛",
        sceneComponent: "Ch02Constraint",
        durationHintSec: 0.8,
        transition: "optical-cut",
        beats: [
          {
            id: "ch02-b01",
            spokenText: "真正决定上限的是及时校验与反馈闭环。",
            screenText: "底层约束：及时校验与反馈闭环",
            anchorWords: ["反馈闭环"],
            emphasis: "callout",
            sfxKind: "tactile",
            cameraCue: { mode: "focus", zoom: 1.15 },
          },
        ],
      },
    ],
    ...overrides,
  };
}

function makeDefaultCoverConfig(): CoverProps {
  return {
    categoryPill: "ARC A · FIRST PRINCIPLES",
    headlineLine1: "系统上限的真相",
    headlineLine2: "验证闭环与退化边界",
    highlightToken: "验证闭环",
    focalCard: {
      title: "长程收敛对比",
      metric: "3.2x",
      subtitle: "闭环校验替代盲目重试",
    },
    tone: "dark",
    showSafeAreaOverlay: false,
  };
}

async function writeCleanEpisodeFixture(
  episodeDir: string,
  storyboard: Storyboard = makeSmokeStoryboard(),
): Promise<void> {
  const coverConfig = makeDefaultCoverConfig();
  await fs.mkdir(path.join(episodeDir, "assets"), { recursive: true });
  await fs.mkdir(path.join(episodeDir, "audio"), { recursive: true });
  await fs.mkdir(path.join(episodeDir, "scenes"), { recursive: true });
  await fs.mkdir(path.join(episodeDir, "covers"), { recursive: true });

  await fs.writeFile(
    path.join(episodeDir, "thesis.md"),
    `# ${storyboard.title}\n\n${storyboard.thesis}\n`,
    "utf-8",
  );
  await fs.writeFile(
    path.join(episodeDir, "storyboard.json"),
    JSON.stringify(storyboard, null, 2),
    "utf-8",
  );
  await fs.writeFile(
    path.join(episodeDir, "covers", "cover.config.json"),
    JSON.stringify(coverConfig, null, 2),
    "utf-8",
  );

  const ch1Scene = `import React from "react";
import {
  StageCanvas,
  CameraRig,
  KineticTypography,
  MotionSfx,
  useAnchorFrame,
  type SceneProps,
} from "@bentoreel/engine";

export const Ch01Myth: React.FC<SceneProps> = ({ chapter, storyboardChapter, tone }) => {
  const anchorFrame = useAnchorFrame("验证机制", 6);
  return (
    <StageCanvas tone={tone} showGrid>
      <MotionSfx at={0} kind="chapter" />
      <MotionSfx at={anchorFrame} kind="whoosh" volume={0.25} />
      <CameraRig
        keyframes={[
          { frame: 0, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
          { frame: anchorFrame, x: 1920, y: 1060, zoom: 1.08, preset: "crisp" },
        ]}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "240px 320px",
            gap: 40,
          }}
        >
          <KineticTypography
            tone={tone}
            align="center"
            fontSize={88}
            startFrame={1}
            lines={[
              { text: chapter.title, highlightWords: ["误区"], weight: 800 },
              { text: storyboardChapter.visualMetaphor, weight: 400 },
            ]}
          />
        </div>
      </CameraRig>
    </StageCanvas>
  );
};
`;

  const ch2Scene = `import React from "react";
import {
  StageCanvas,
  KineticTypography,
  MotionSfx,
  useAnchorFrame,
  type SceneProps,
} from "@bentoreel/engine";

export const Ch02Constraint: React.FC<SceneProps> = ({ chapter, tone }) => {
  const anchorFrame = useAnchorFrame("反馈闭环", 4);
  return (
    <StageCanvas tone={tone} showGrid>
      <MotionSfx at={anchorFrame} kind="tactile" volume={0.25} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "140px 180px",
        }}
      >
        <KineticTypography
          tone={tone}
          align="center"
          fontSize={64}
          startFrame={1}
          lines={[{ text: chapter.title, highlightWords: ["约束"], weight: 700 }]}
        />
      </div>
    </StageCanvas>
  );
};
`;

  const scenesIndex = `import type React from "react";
import type { SceneProps } from "@bentoreel/engine";
import { Ch01Myth } from "./ch01-myth.tsx";
import { Ch02Constraint } from "./ch02-constraint.tsx";

export const scenes: Record<string, React.FC<SceneProps>> = {
  "ch01-myth": Ch01Myth,
  "ch02-constraint": Ch02Constraint,
};

export default scenes;
`;

  await fs.writeFile(
    path.join(episodeDir, "scenes", "ch01-myth.tsx"),
    ch1Scene,
    "utf-8",
  );
  await fs.writeFile(
    path.join(episodeDir, "scenes", "ch02-constraint.tsx"),
    ch2Scene,
    "utf-8",
  );
  await fs.writeFile(
    path.join(episodeDir, "scenes", "index.ts"),
    scenesIndex,
    "utf-8",
  );
}

function parsePngDimensions(pngBuffer: Buffer): { width: number; height: number } {
  const sig = pngBuffer.subarray(0, 8);
  const expected = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert(sig.equals(expected), "Buffer is not a valid PNG file");
  return {
    width: pngBuffer.readUInt32BE(16),
    height: pngBuffer.readUInt32BE(20),
  };
}

function parseToolJson<T = Record<string, unknown>>(res: {
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}): T {
  if (res.structuredContent) {
    return res.structuredContent as T;
  }
  const textPart = res.content?.find((c) => c.type === "text");
  if (!textPart?.text) {
    throw new Error("MCP tool returned neither structuredContent nor text content");
  }
  return JSON.parse(textPart.text) as T;
}

function extractRelativeMarkdownLinks(markdown: string): string[] {
  const withoutFences = markdown.replace(/```[\s\S]*?```/g, "");
  const withoutInlineCode = withoutFences.replace(/`[^`\n]+`/g, "");
  const links: string[] = [];
  const regex = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(withoutInlineCode)) !== null) {
    const rawTarget = match[1].trim();
    if (
      !rawTarget ||
      rawTarget.startsWith("#") ||
      rawTarget.startsWith("http://") ||
      rawTarget.startsWith("https://") ||
      rawTarget.startsWith("mailto:")
    ) {
      continue;
    }
    const cleanTarget = rawTarget.split("#")[0].split("?")[0];
    if (cleanTarget) {
      links.push(cleanTarget);
    }
  }
  return links;
}

// ---------------------------------------------------------------------------
// Gate 1: Plugin Manifest, Brand & Antigravity Discovery Gate
// ---------------------------------------------------------------------------
async function runGate1(): Promise<Record<string, unknown>> {
  const pluginJsonPath = path.join(WORKTREE_ROOT, "plugin.json");
  const pluginRaw = JSON.parse(await fs.readFile(pluginJsonPath, "utf-8")) as Record<
    string,
    unknown
  >;

  const allowedKeys = new Set([
    "name",
    "displayName",
    "version",
    "description",
    "logo",
    "suggestedPrompts",
    "author",
    "homepage",
    "repository",
    "disabled",
  ]);
  const requiredKeys = [
    "name",
    "displayName",
    "version",
    "description",
    "logo",
    "suggestedPrompts",
  ];

  for (const key of Object.keys(pluginRaw)) {
    assert(
      allowedKeys.has(key),
      `plugin.json contains disallowed Antigravity top-level key "${key}"`,
    );
  }
  for (const reqKey of requiredKeys) {
    assert(
      reqKey in pluginRaw && pluginRaw[reqKey] !== undefined && pluginRaw[reqKey] !== "",
      `plugin.json missing required key "${reqKey}"`,
    );
  }
  assert(
    Array.isArray(pluginRaw.suggestedPrompts) && pluginRaw.suggestedPrompts.length > 0,
    "plugin.json suggestedPrompts must be a non-empty array",
  );

  const mcpConfigPath = path.join(WORKTREE_ROOT, "mcp_config.json");
  const mcpConfigText = await fs.readFile(mcpConfigPath, "utf-8");
  const mcpConfig = JSON.parse(mcpConfigText) as {
    mcpServers?: { bentoreel?: { command?: string; args?: string[] } };
  };
  const serverCfg = mcpConfig.mcpServers?.bentoreel;
  assert(serverCfg, "mcp_config.json missing mcpServers.bentoreel");
  assert(serverCfg.command === "node", "mcp_config.json command must be 'node'");
  const argsJoined = (serverCfg.args ?? []).join(" ");
  assert(
    argsJoined.includes("${PLUGIN_ROOT}/mcp-server/dist/index.js"),
    "mcp_config.json args must reference ${PLUGIN_ROOT}/mcp-server/dist/index.js",
  );
  assert(
    argsJoined.includes("${PLUGIN_DATA}"),
    "mcp_config.json args must reference ${PLUGIN_DATA}",
  );

  const logoRel = String(pluginRaw.logo);
  const logoPath = path.join(WORKTREE_ROOT, logoRel);
  const logoSvg = await fs.readFile(logoPath, "utf-8");
  const viewBoxMatch = /viewBox\s*=\s*"0\s+0\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)"/.exec(
    logoSvg,
  );
  assert(viewBoxMatch, "assets/logo.svg missing numeric viewBox='0 0 W H'");
  const vbW = Number(viewBoxMatch[1]);
  const vbH = Number(viewBoxMatch[2]);
  assert(vbW === vbH && vbW >= 128, `assets/logo.svg viewBox must be square >= 128, got ${vbW}x${vbH}`);
  assert(
    logoSvg.includes('viewBox="0 0 256 256"'),
    'assets/logo.svg expected viewBox="0 0 256 256"',
  );
  assert(
    /prefers-color-scheme:\s*dark/.test(logoSvg),
    "assets/logo.svg must support prefers-color-scheme: dark",
  );
  assert(!/<text[\s>]/i.test(logoSvg), "assets/logo.svg must contain zero <text> tags");
  assert(
    !/<image[\s>]/i.test(logoSvg) && !/data:image\//i.test(logoSvg),
    "assets/logo.svg must contain zero embedded raster images",
  );

  // Check skills and relative markdown links
  const bentoreelSkillPath = path.join(WORKTREE_ROOT, "skills", "bentoreel", "SKILL.md");
  const remotionSkillPath = path.join(
    WORKTREE_ROOT,
    "skills",
    "remotion-best-practices",
    "SKILL.md",
  );
  await fs.access(bentoreelSkillPath);
  await fs.access(remotionSkillPath);

  const refDir = path.join(WORKTREE_ROOT, "skills", "bentoreel", "references");
  const refEntries = (await fs.readdir(refDir)).filter((f) => f.endsWith(".md"));
  assert(refEntries.length >= 3, "skills/bentoreel/references must contain reference markdown files");

  const mdFilesToAudit = [
    bentoreelSkillPath,
    ...refEntries.map((f) => path.join(refDir, f)),
    remotionSkillPath,
  ];
  let checkedLinks = 0;
  for (const mdPath of mdFilesToAudit) {
    const content = await fs.readFile(mdPath, "utf-8");
    const links = extractRelativeMarkdownLinks(content);
    for (const relLink of links) {
      const targetPath = path.resolve(path.dirname(mdPath), relLink);
      await fs.access(targetPath).catch(() => {
        throw new Error(`Broken relative markdown link in ${path.relative(WORKTREE_ROOT, mdPath)}: ${relLink}`);
      });
      checkedLinks += 1;
    }
  }

  // Main repo branch & status hygiene
  const mainStatus = (
    await runCommandOrThrow(
      "git",
      ["-C", MAIN_REPO_ROOT, "status", "--porcelain", "-uno"],
      "git status main",
    )
  ).trim();
  assert(mainStatus === "", `main repo is dirty:\n${mainStatus}`);

  const mainHead = (
    await runCommandOrThrow(
      "git",
      ["-C", MAIN_REPO_ROOT, "rev-parse", "HEAD"],
      "git rev-parse HEAD on main",
    )
  ).trim();
  assert(
    mainHead.startsWith("f28131f"),
    `main repo HEAD expected f28131f..., got ${mainHead}`,
  );

  // Optional Antigravity Language Server check (best-effort, non-fatal if unreachable/sandboxed)
  let lsCheck = "skipped (ANTIGRAVITY_LS_ADDRESS unset)";
  const lsAddress = process.env.ANTIGRAVITY_LS_ADDRESS?.trim();
  if (lsAddress) {
    try {
      const url = lsAddress.startsWith("http") ? lsAddress : `http://${lsAddress}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(1500) });
      lsCheck = `reachable (${resp.status})`;
    } catch (err) {
      lsCheck = `unreachable (${err instanceof Error ? err.message : String(err)})`;
    }
  }

  return {
    pluginName: pluginRaw.name,
    version: pluginRaw.version,
    logoViewBox: `${vbW}x${vbH}`,
    checkedMarkdownLinks: checkedLinks,
    mainHead: mainHead.slice(0, 12),
    antigravityLs: lsCheck,
  };
}

// ---------------------------------------------------------------------------
// Gate 2: Engine Build & Unit Gate
// ---------------------------------------------------------------------------
async function runGate2(): Promise<Record<string, unknown>> {
  await runCommandOrThrow(
    "pnpm",
    ["--filter", "@bentoreel/engine", "typecheck"],
    "engine typecheck",
    { cwd: WORKTREE_ROOT, timeoutMs: 120_000 },
  );
  await runCommandOrThrow(
    "pnpm",
    ["--filter", "@bentoreel/engine", "build"],
    "engine build",
    { cwd: WORKTREE_ROOT, timeoutMs: 120_000 },
  );
  await runCommandOrThrow(
    "pnpm",
    ["--filter", "@bentoreel/engine", "test"],
    "engine unit tests",
    { cwd: WORKTREE_ROOT, timeoutMs: 120_000 },
  );

  // Direct runtime contract checks on @bentoreel/engine exports
  assert(darkTheme.tone === "dark" && darkTheme.background.base === "#0B0F17", "darkTheme base token mismatch");
  assert(lightTheme.tone === "light" && lightTheme.background.base === "#F7F6F2", "lightTheme base token mismatch");
  assert(lightTheme.ink.primary === "#1C2331", "lightTheme ink.primary mismatch");
  assert(lightTheme.accents.vermilion === "#E05A3A", "lightTheme vermilion accent mismatch");
  assert(getTheme("dark") === darkTheme && getTheme("light") === lightTheme, "getTheme mismatch");
  assert(FONT_STACKS.display.includes("PingFang SC") && FONT_STACKS.mono.includes("Menlo"), "FONT_STACKS fallback mismatch");
  assert(SPRING_PRESETS.crisp.stiffness === 280 && SPRING_PRESETS.cinematic.damping === 32, "SPRING_PRESETS mismatch");

  const rmsValues = new Array<number>(100).fill(0).map((_, i) => {
    const ms = i * 50;
    return ms >= 1000 && ms < 2500 ? 0.2 : 0.005;
  });
  const idleDb = computeDuckedBgmDb({
    frame: 10,
    fps: 60,
    rmsEnvelope: { hopMs: 50, values: rmsValues },
  });
  const activeDb = computeDuckedBgmDb({
    frame: 110,
    fps: 60,
    rmsEnvelope: { hopMs: 50, values: rmsValues },
  });
  assertClose(idleDb, -13, 0.05, "computeDuckedBgmDb idle");
  assertClose(activeDb, -24, 0.05, "computeDuckedBgmDb active");

  for (const kind of ["whoosh", "tactile", "glass", "chapter"] as SfxKind[]) {
    const uri = bundledSfxDataUri(kind);
    assert(uri.startsWith("data:audio/wav;base64,"), `bundledSfxDataUri(${kind}) invalid prefix`);
    const bytes = Buffer.from(uri.slice("data:audio/wav;base64,".length), "base64");
    assert(bytes.toString("ascii", 0, 4) === "RIFF" && bytes.readUInt32LE(24) === 24000, `bundledSfxDataUri(${kind}) invalid WAV`);
  }
  const bgmUri = bundledAmbientBgmDataUri();
  assert(bgmUri.startsWith("data:audio/wav;base64,"), "bundledAmbientBgmDataUri invalid prefix");
  const bgmBytes = Buffer.from(bgmUri.slice("data:audio/wav;base64,".length), "base64");
  assert(bgmBytes.toString("ascii", 0, 4) === "RIFF" && bgmBytes.readUInt32LE(24) === 24000, "bundledAmbientBgmDataUri invalid WAV");

  return {
    idleDb: Number(idleDb.toFixed(2)),
    activeDb: Number(activeDb.toFixed(2)),
    bgmWavBytes: bgmBytes.byteLength,
  };
}

// ---------------------------------------------------------------------------
// Gate 3: TTS & Aligner Gate
// ---------------------------------------------------------------------------
async function runGate3(): Promise<Record<string, unknown>> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "bentoreel-verify-g3-"));
  const savedEnv = {
    VOLCENGINE_TTS_APPID: process.env.VOLCENGINE_TTS_APPID,
    VOLCENGINE_TTS_ACCESS_TOKEN: process.env.VOLCENGINE_TTS_ACCESS_TOKEN,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GOOGLE_API_KEY: process.env.GOOGLE_API_KEY,
    BENTOREEL_EDGE_TTS_BIN: process.env.BENTOREEL_EDGE_TTS_BIN,
    PATH: process.env.PATH,
  };
  const savedFetch = globalThis.fetch;

  try {
    // 1. Pre-TTS linting rejection of %, $, ->, **, and missing anchors
    const badStoryboard = makeSmokeStoryboard({
      chapters: [
        {
          id: "ch01-bad",
          title: "异常文本",
          tone: "dark",
          visualMetaphor: "forbidden tokens",
          durationHintSec: 5,
          beats: [
            {
              id: "ch01-b01",
              spokenText: "效率提升50%并且成本$10，路径A->B需要**强调**。",
              screenText: "异常口播检查",
              anchorWords: ["不存在的锚点词"],
            },
          ],
        },
      ],
    });
    const lintRes = lintStoryboard(badStoryboard);
    assert(lintRes.ok === false, "lintStoryboard must fail on forbidden tokens & missing anchor");
    const errorCodes = new Set(lintRes.errors.map((e) => e.code));
    for (const expectedCode of [
      "FORBIDDEN_PERCENT",
      "FORBIDDEN_DOLLAR",
      "FORBIDDEN_ASCII_ARROW",
      "FORBIDDEN_MD_BOLD",
      "MISSING_ANCHOR_WORD",
    ]) {
      assert(errorCodes.has(expectedCode), `Expected lint error code ${expectedCode}`);
    }

    // Check file-backed checkScript on clean storyboard
    const cleanEpDir = path.join(tempDir, "clean-ep");
    await writeCleanEpisodeFixture(cleanEpDir);
    const cleanCheck = await checkScript({ episodeDir: cleanEpDir });
    assert(cleanCheck.ok === true, "checkScript should pass on clean storyboard");

    // 2. external-wav synthesis + Viterbi alignment
    const srcWav = path.join(tempDir, "src-44k.wav");
    await writeDeterministicWav({
      filePath: srcWav,
      segmentDurationsMs: [550, 550],
      gapMs: 220,
      sampleRate: 44100,
    });
    const extRes = await synthesizeEpisodeAudio({
      episodeDir: cleanEpDir,
      driver: "external-wav",
      externalWavPath: srcWav,
    });
    assert(extRes.ok === true, "external-wav synthesis failed");
    const wavBuf = await fs.readFile(extRes.wavPath);
    const decoded = decodeWavPcm16(wavBuf);
    assert(decoded.sampleRate === 24000 && decoded.channels === 1, "voiceover.wav must be 24kHz mono");
    const timeline = TimelineSchema.parse(
      JSON.parse(await fs.readFile(extRes.timelinePath, "utf-8")),
    );
    assert(Boolean(timeline.anchors["ch01-myth:验证机制"]), "Missing scoped anchor 验证机制");
    assert(Boolean(timeline.anchors["ch02-constraint:反馈闭环"]), "Missing scoped anchor 反馈闭环");
    assert(timeline.bilibiliTimestamps[0].startsWith("00:00 "), "First timestamp must start at 00:00");

    // 3. edge-tts VTT parser + live availability check
    const wordVtt = "WEBVTT\n\n00:00:00.100 --> 00:00:00.400\n模型\n\n00:00:00.400 --> 00:00:00.800\n闭环\n";
    const wordCues = parseVttCues(wordVtt);
    assert(wordCues.length === 2 && wordCues.every((c) => !c.isSentenceCue), "Word VTT parsing failed");

    const sentenceVtt =
      "WEBVTT\n\n00:00:00.050 --> 00:00:02.100\n很多人误以为模型变强之后验证机制就不再重要。\n";
    const sentenceCues = parseVttCues(sentenceVtt);
    assert(sentenceCues.length === 1 && sentenceCues[0].isSentenceCue === true, "Sentence VTT detection failed");

    let edgeAvailability = "unavailable";
    try {
      const cmd = await resolveEdgeTtsCommand();
      edgeAvailability = `${cmd.command} ${cmd.baseArgs.join(" ")}`.trim();
    } catch (err) {
      edgeAvailability = err instanceof TtsDriverError ? err.code : "unavailable";
    }

    // 4. volcengine-doubao & google-gemini fail-fast credentials + mocked contracts
    delete process.env.VOLCENGINE_TTS_APPID;
    delete process.env.VOLCENGINE_TTS_ACCESS_TOKEN;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    let volcMissingCode = "";
    try {
      getVolcengineCredentials();
    } catch (err) {
      if (err instanceof TtsDriverError) volcMissingCode = err.code;
    }
    assert(volcMissingCode === "MISSING_CREDENTIALS", "volcengine-doubao must fail fast when credentials missing");

    let geminiMissingCode = "";
    try {
      getGeminiCredentials();
    } catch (err) {
      if (err instanceof TtsDriverError) geminiMissingCode = err.code;
    }
    assert(geminiMissingCode === "MISSING_CREDENTIALS", "google-gemini must fail fast when credentials missing");

    const parsedFrontend = parseVolcengineFrontendCues(
      JSON.stringify({
        words: [{ word: "模型", start_time: 0.1, end_time: 0.45 }],
      }),
    );
    assert(parsedFrontend.length === 1 && parsedFrontend[0].startMs === 100 && parsedFrontend[0].endMs === 450, "Volcengine cue parse failed");

    const mockWavBuf = encodeWavPcm16Mono(
      generateSpeechBurstsSamples({ segmentDurationsMs: [400], gapMs: 0, sampleRate: 24000 }),
      24000,
    );
    process.env.VOLCENGINE_TTS_APPID = "verify-appid";
    process.env.VOLCENGINE_TTS_ACCESS_TOKEN = "verify-token";
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          code: 3000,
          message: "Success",
          data: mockWavBuf.toString("base64"),
          addition: {
            frontend: JSON.stringify({
              words: [
                { word: "模", start_time: 0.05, end_time: 0.15 },
                { word: "型", start_time: 0.15, end_time: 0.3 },
              ],
            }),
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )) as typeof fetch;

    const volcSeg = await synthesizeVolcengineSegment({
      segmentId: "v1",
      chapterId: "ch01-myth",
      text: "模型",
      workDir: tempDir,
    });
    assert(volcSeg.sampleRate === 24000 && (volcSeg.wordCues?.length ?? 0) === 2, "Volcengine contract failed");

    const pcmBytes = mockWavBuf.subarray(44);
    assert(pcm16LeBufferToFloat32(pcmBytes).length === pcmBytes.length / 2, "pcm16LeBufferToFloat32 length mismatch");
    process.env.GEMINI_API_KEY = "verify-gemini-key";
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: "audio/L16;codec=pcm;rate=24000",
                      data: pcmBytes.toString("base64"),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )) as typeof fetch;

    const geminiSeg = await synthesizeGeminiSegment({
      segmentId: "g1",
      chapterId: "ch01-myth",
      text: "模型",
      workDir: tempDir,
    });
    assert(geminiSeg.sampleRate === 24000 && geminiSeg.samples.length > 0, "Gemini contract failed");

    return {
      lintRejectedCodes: Array.from(errorCodes),
      externalWavDurationMs: extRes.durationMs,
      edgeTtsAvailability: edgeAvailability,
    };
  } finally {
    globalThis.fetch = savedFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// Gate 4: AST + DOM Inspection Negative/Positive Gate
// ---------------------------------------------------------------------------
async function runGate4(): Promise<Record<string, unknown>> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "bentoreel-verify-g4-"));

  try {
    // 1. Negative fixture with AST + DOM + Cover 22%x28% bottom-right violations
    const negDir = path.join(tempDir, "negative-ep");
    await writeCleanEpisodeFixture(negDir);
    const negWav = path.join(tempDir, "neg-src.wav");
    await writeDeterministicWav({
      filePath: negWav,
      segmentDurationsMs: [500, 500],
      gapMs: 200,
      sampleRate: 24000,
    });
    await synthesizeEpisodeAudio({
      episodeDir: negDir,
      driver: "external-wav",
      externalWavPath: negWav,
    });

    const badScene = `import React from "react";
import { StageCanvas, type SceneProps } from "@bentoreel/engine";

export const Ch01Myth: React.FC<SceneProps> = ({ tone }) => {
  const r = Math.random();
  return (
    <StageCanvas tone={tone}>
      <div
        id="truncated-box"
        style={{
          position: "absolute",
          left: 80,
          top: 80,
          width: 110,
          height: 40,
          overflow: "hidden",
          whiteSpace: "nowrap",
          fontSize: 28,
          color: "#F8FAFC",
          transition: "opacity 0.25s ease",
        }}
      >
        这是一段一定会发生截断的文本内容 {String(r).slice(0, 4)}
      </div>
      <div
        id="overflow-box"
        style={{
          position: "absolute",
          left: 1840,
          top: 220,
          width: 240,
          height: 80,
          backgroundColor: "#0284C7",
          color: "#FFFFFF",
        }}
      >
        Viewport Overflow
      </div>
    </StageCanvas>
  );
};
`;
    await fs.writeFile(path.join(negDir, "scenes", "ch01-myth.tsx"), badScene, "utf-8");

    const badCovers = `import React from "react";
import type { CoverProps } from "@bentoreel/engine";

const BadCover: React.FC<CoverProps & { width: number; height: number }> = ({ width, height }) => (
  <div data-bentoreel-cover="bad" style={{ position: "relative", width, height, backgroundColor: "#0B0F17" }}>
    <div
      data-bentoreel-layer="foreground"
      style={{
        position: "absolute",
        left: "76%",
        top: "82%",
        width: "18%",
        height: "12%",
        backgroundColor: "#E05A3A",
        color: "#FFFFFF",
        fontSize: 32,
      }}
    >
      Safe Zone Intruder
    </div>
  </div>
);

export const BilibiliCover16x9: React.FC<CoverProps> = (props) => <BadCover {...props} width={2560} height={1440} />;
export const BilibiliCover4x3: React.FC<CoverProps> = (props) => <BadCover {...props} width={1920} height={1440} />;
`;
    await fs.writeFile(path.join(negDir, "covers", "index.tsx"), badCovers, "utf-8");

    const negResult = await inspectEpisodeFrames({
      episodeDir: negDir,
      includeCovers: true,
    });
    assert(negResult.ok === false, "Negative fixture must fail inspection");
    assert(negResult.astViolations.length > 0, "Negative fixture must populate astViolations");
    assert(negResult.domViolations.length > 0, "Negative fixture must populate domViolations");
    assert(
      negResult.coverSafeAreaViolations.length > 0,
      "Negative fixture must populate coverSafeAreaViolations",
    );

    // 2. Positive clean fixture
    const posDir = path.join(tempDir, "positive-ep");
    await writeCleanEpisodeFixture(posDir);
    await synthesizeEpisodeAudio({
      episodeDir: posDir,
      driver: "external-wav",
      externalWavPath: negWav,
    });

    const posResult = await inspectEpisodeFrames({
      episodeDir: posDir,
      includeCovers: true,
    });
    assert(
      posResult.ok === true,
      `Clean fixture failed inspection: ${JSON.stringify({
        ast: posResult.astViolations,
        dom: posResult.domViolations,
        cover: posResult.coverSafeAreaViolations,
      })}`,
    );
    const sheetStat = await fs.stat(posResult.contactSheetPath);
    assert(
      sheetStat.size > 10 * 1024,
      `Contact sheet too small (${sheetStat.size} bytes, expected > 10 KB)`,
    );

    return {
      negativeBuckets: {
        ast: negResult.astViolations.length,
        dom: negResult.domViolations.length,
        coverSafeArea: negResult.coverSafeAreaViolations.length,
      },
      cleanInspectedFrames: posResult.inspectedFrameCount,
      contactSheetBytes: sheetStat.size,
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// Gate 5: MCP Server & Player App Gate
// ---------------------------------------------------------------------------
async function connectMcpStdio(dataDir: string): Promise<{
  client: Client;
  transport: StdioClientTransport;
}> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [MCP_DIST_INDEX, `--data-dir=${dataDir}`],
    cwd: MCP_SERVER_ROOT,
    stderr: "pipe",
  });
  const client = new Client(
    { name: "bentoreel-verify-client", version: "3.0.0" },
    { capabilities: {} },
  );
  await client.connect(transport);
  return { client, transport };
}

async function runGate5(): Promise<Record<string, unknown>> {
  const playerStat = await fs.stat(PLAYER_HTML_PATH);
  assert(
    playerStat.size > 10_000 && playerStat.size < 10 * 1024 * 1024,
    `player.html size ${playerStat.size} outside (10KB, 10MiB)`,
  );
  const playerHtml = await fs.readFile(PLAYER_HTML_PATH, "utf-8");
  assert(
    !/<script\b[^>]*\bsrc\s*=/i.test(playerHtml),
    "player.html must have zero external <script src=...> tags",
  );
  assert(
    !/<link\b[^>]*\bhref\s*=/i.test(playerHtml),
    "player.html must have zero external <link href=...> tags",
  );
  await fs.access(MCP_DIST_INDEX);

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "bentoreel-verify-g5-"));
  const dataDir = path.join(tempDir, "data");
  const workspaceDir = path.join(tempDir, "workspace");
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(workspaceDir, { recursive: true });

  let conn: { client: Client; transport: StdioClientTransport } | null = null;
  const closeConn = async () => {
    if (!conn) return;
    await conn.client.close().catch(() => undefined);
    await conn.transport.close().catch(() => undefined);
    conn = null;
  };

  try {
    conn = await connectMcpStdio(dataDir);

    // 1. listTools: 9 tools + _meta.ui
    const { tools } = await conn.client.listTools();
    assert(tools.length === 9, `Expected 9 MCP tools, got ${tools.length}`);
    const byName = new Map(tools.map((t) => [t.name, t]));
    const openPlayerMeta = byName.get("bentoreel_open_player")?._meta as
      | { ui?: { resourceUri?: string; visibility?: string[] } }
      | undefined;
    assert(
      openPlayerMeta?.ui?.resourceUri === "ui://bentoreel/player.html",
      "bentoreel_open_player missing _meta.ui.resourceUri",
    );
    for (const appTool of [
      "bentoreel_app_get_bundle",
      "bentoreel_app_list_episodes",
      "bentoreel_app_save_annotations",
    ]) {
      const meta = byName.get(appTool)?._meta as { ui?: { visibility?: string[] } } | undefined;
      assert(
        JSON.stringify(meta?.ui?.visibility) === JSON.stringify(["app"]),
        `${appTool} must have _meta.ui.visibility = ["app"]`,
      );
    }

    // 2. readResource("ui://bentoreel/player.html")
    const resourceRes = await conn.client.readResource({
      uri: "ui://bentoreel/player.html",
    });
    const content = resourceRes.contents[0] as {
      mimeType?: string;
      text?: string;
      _meta?: { ui?: { csp?: { resourceDomains?: string[]; connectDomains?: string[] } } };
    };
    assert(
      content.mimeType === "text/html;profile=mcp-app",
      `Expected mimeType text/html;profile=mcp-app, got ${content.mimeType}`,
    );
    const resourceDomains = content._meta?.ui?.csp?.resourceDomains ?? [];
    assert(
      resourceDomains.length === 1 && /^http:\/\/127\.0\.0\.1:\d+$/.test(resourceDomains[0]),
      `Expected loopback HTTP origin in _meta.ui.csp.resourceDomains, got ${JSON.stringify(resourceDomains)}`,
    );

    // 3. bentoreel_open_player({}) < 1 MiB
    const emptyOpen = await conn.client.callTool({
      name: "bentoreel_open_player",
      arguments: {},
    });
    assert(
      Buffer.byteLength(JSON.stringify(emptyOpen), "utf-8") < 1024 * 1024,
      "bentoreel_open_player({}) exceeded 1 MiB",
    );
    const emptyJson = parseToolJson<{ emptyState: boolean }>(emptyOpen as never);
    assert(emptyJson.emptyState === true, "Fresh open_player({}) must return emptyState: true");

    // 4. Init episode -> open_player -> get_bundle -> loopback HTTP 200
    const initRes = await conn.client.callTool({
      name: "bentoreel_init_episode",
      arguments: {
        workspaceDir,
        slug: "verify-player-smoke",
        title: "Verify Player Smoke",
        date: "2026-12-21",
        arc: "A",
        fps: 30,
      },
    });
    const initJson = parseToolJson<{ episodeDir: string; episodeId: string }>(initRes as never);

    const openRes = await conn.client.callTool({
      name: "bentoreel_open_player",
      arguments: {},
    });
    assert(
      Buffer.byteLength(JSON.stringify(openRes), "utf-8") < 1024 * 1024,
      "bentoreel_open_player payload exceeded 1 MiB",
    );
    const openJson = parseToolJson<{ emptyState: boolean; episodeDir: string }>(openRes as never);
    assert(
      openJson.emptyState === false && openJson.episodeDir === initJson.episodeDir,
      "open_player({}) did not resolve lastEpisodeDir",
    );

    const bundleRes = await conn.client.callTool({
      name: "bentoreel_app_get_bundle",
      arguments: { episodeDir: initJson.episodeDir },
    });
    const bundleJson = parseToolJson<{ bundleUrl: string; assetBaseUrl: string }>(
      bundleRes as never,
    );
    assert(
      bundleJson.bundleUrl.startsWith(resourceDomains[0]),
      "bundleUrl does not match CSP loopback origin",
    );
    const bundleHttp = await fetch(bundleJson.bundleUrl);
    assert(bundleHttp.status === 200, `Loopback bundleUrl returned HTTP ${bundleHttp.status}`);
    const bundleCode = await bundleHttp.text();
    assert(bundleCode.includes("__BENTOREEL_DEPS__"), "Loopback bundle missing __BENTOREEL_DEPS__");

    // 5. Save annotations + list episodes + verify persistence across restart
    const annotations = [
      {
        id: "verify-note-1",
        frame: 12,
        mmss: "00:00",
        chapterId: "ch01-surface-myth",
        activeSceneFile: "scenes/ch01-surface-myth.tsx",
        note: "Verify persistence note",
        createdAt: "2026-12-21T18:00:00.000Z",
      },
    ];
    const saveRes = await conn.client.callTool({
      name: "bentoreel_app_save_annotations",
      arguments: { episodeDir: initJson.episodeDir, annotations },
    });
    const saveJson = parseToolJson<{ ok: boolean; count: number }>(saveRes as never);
    assert(saveJson.ok === true && saveJson.count === 1, "save_annotations failed");

    await closeConn();
    conn = await connectMcpStdio(dataDir);

    const listRes = await conn.client.callTool({
      name: "bentoreel_app_list_episodes",
      arguments: {},
    });
    const listJson = parseToolJson<{
      lastEpisodeDir: string | null;
      recentEpisodes: Array<{ episodeDir: string; episodeId: string }>;
    }>(listRes as never);
    assert(
      listJson.lastEpisodeDir === initJson.episodeDir,
      "lastEpisodeDir did not persist across restart",
    );

    const reopenRes = await conn.client.callTool({
      name: "bentoreel_open_player",
      arguments: {},
    });
    const reopenJson = parseToolJson<{ annotations: typeof annotations }>(reopenRes as never);
    assert(
      reopenJson.annotations.length === 1 && reopenJson.annotations[0].id === "verify-note-1",
      "Annotations did not persist across restart",
    );

    return {
      playerHtmlBytes: playerStat.size,
      toolCount: tools.length,
      loopbackOrigin: resourceDomains[0],
      bundleBytes: Buffer.byteLength(bundleCode, "utf-8"),
    };
  } finally {
    await closeConn();
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// Gate 6: Headless Render Smoke Gate
// ---------------------------------------------------------------------------
async function runGate6(): Promise<Record<string, unknown>> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "bentoreel-verify-g6-"));
  const dataDir = path.join(tempDir, "data");
  const episodeDir = path.join(tempDir, "2026-12-21-render-smoke");
  await fs.mkdir(dataDir, { recursive: true });

  let conn: { client: Client; transport: StdioClientTransport } | null = null;

  try {
    const storyboard = makeSmokeStoryboard({
      episodeId: "2026-12-21-render-smoke",
      fps: 30,
    });
    await writeCleanEpisodeFixture(episodeDir, storyboard);

    // 180ms + 180ms + 120ms gap + 1200ms trailing pad = ~1.68s (~50 frames at 30fps)
    const srcWav = path.join(tempDir, "smoke.wav");
    await writeDeterministicWav({
      filePath: srcWav,
      segmentDurationsMs: [180, 180],
      gapMs: 120,
      sampleRate: 24000,
    });
    const synth = await synthesizeEpisodeAudio({
      episodeDir,
      driver: "external-wav",
      externalWavPath: srcWav,
    });

    conn = await connectMcpStdio(dataDir);
    const progressValues: number[] = [];
    const renderCallRes = await conn.client.callTool(
      {
        name: "bentoreel_render_episode",
        arguments: {
          episodeDir,
          preset: "1080p30",
          concurrency: 2,
        },
      },
      undefined,
      {
        timeout: 240_000,
        resetTimeoutOnProgress: true,
        onprogress: (p) => {
          if (typeof p.progress === "number") {
            progressValues.push(p.progress);
          }
        },
      },
    );

    const renderJson = parseToolJson<{
      ok: boolean;
      error?: string;
      mp4Path: string;
      cover16x9Path?: string;
      cover4x3Path?: string;
      releaseCopyPath: string;
      durationSec: number;
      fileSizeBytes: number;
    }>(renderCallRes as never);

    assert(renderJson.ok === true, `bentoreel_render_episode failed: ${renderJson.error ?? "unknown"}`);
    assert(renderJson.fileSizeBytes > 1000, "Rendered MP4 file size too small");
    assert(Boolean(renderJson.cover16x9Path), "Missing cover16x9Path");
    assert(Boolean(renderJson.cover4x3Path), "Missing cover4x3Path");

    const ffprobeBin = process.env.BENTOREEL_FFPROBE_BIN?.trim() || "ffprobe";
    const ffprobeOut = await runCommandOrThrow(
      ffprobeBin,
      [
        "-v",
        "error",
        "-show_streams",
        "-show_format",
        "-print_format",
        "json",
        renderJson.mp4Path,
      ],
      "ffprobe rendered MP4",
    );
    const probe = JSON.parse(ffprobeOut) as {
      streams: Array<{
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
        pix_fmt?: string;
      }>;
      format: { duration?: string };
    };
    const videoStream = probe.streams.find((s) => s.codec_type === "video");
    const audioStream = probe.streams.find((s) => s.codec_type === "audio");
    assert(videoStream?.codec_name === "h264", `Expected h264 video, got ${videoStream?.codec_name}`);
    assert(
      videoStream?.width === 1920 && videoStream?.height === 1080,
      `Expected 1920x1080 MP4, got ${videoStream?.width}x${videoStream?.height}`,
    );
    assert(Boolean(audioStream), "Rendered MP4 missing audio stream");

    const cover16x9Dims = parsePngDimensions(await fs.readFile(renderJson.cover16x9Path!));
    const cover4x3Dims = parsePngDimensions(await fs.readFile(renderJson.cover4x3Path!));
    assert(
      cover16x9Dims.width === 2560 && cover16x9Dims.height === 1440,
      `Expected Cover16x9 2560x1440, got ${cover16x9Dims.width}x${cover16x9Dims.height}`,
    );
    assert(
      cover4x3Dims.width === 1920 && cover4x3Dims.height === 1440,
      `Expected Cover4x3 1920x1440, got ${cover4x3Dims.width}x${cover4x3Dims.height}`,
    );

    const releaseCopy = await fs.readFile(renderJson.releaseCopyPath, "utf-8");
    assert(releaseCopy.includes("00:00 "), "Release copy missing 00:00 timestamp");
    for (const ts of synth.chapterTimestamps) {
      assert(releaseCopy.includes(ts), `Release copy missing timestamp "${ts}"`);
    }

    return {
      mp4Bytes: renderJson.fileSizeBytes,
      durationSec: Number(probe.format.duration ?? renderJson.durationSec),
      cover16x9: `${cover16x9Dims.width}x${cover16x9Dims.height}`,
      cover4x3: `${cover4x3Dims.width}x${cover4x3Dims.height}`,
      progressEvents: progressValues.length,
    };
  } finally {
    if (conn) {
      await conn.client.close().catch(() => undefined);
      await conn.transport.close().catch(() => undefined);
    }
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  const suiteStart = Date.now();
  const gates: Array<{ gate: number; name: string; fn: () => Promise<Record<string, unknown>> }> = [
    { gate: 1, name: "Plugin Manifest, Brand & Antigravity Discovery Gate", fn: runGate1 },
    { gate: 2, name: "Engine Build & Unit Gate", fn: runGate2 },
    { gate: 3, name: "TTS & Aligner Gate", fn: runGate3 },
    { gate: 4, name: "AST + DOM Inspection Negative/Positive Gate", fn: runGate4 },
    { gate: 5, name: "MCP Server & Player App Gate", fn: runGate5 },
    { gate: 6, name: "Headless Render Smoke Gate", fn: runGate6 },
  ];

  const reports: GateReport[] = [];
  let allOk = true;

  for (const g of gates) {
    const start = Date.now();
    process.stdout.write(`[Gate ${g.gate}/6] ${g.name} ... `);
    try {
      const details = await g.fn();
      const durationMs = Date.now() - start;
      reports.push({ gate: g.gate, name: g.name, ok: true, durationMs, details });
      process.stdout.write(`PASS (${durationMs}ms)\n`);
    } catch (err) {
      const durationMs = Date.now() - start;
      const errorMsg = err instanceof Error ? err.stack || err.message : String(err);
      reports.push({
        gate: g.gate,
        name: g.name,
        ok: false,
        durationMs,
        details: {},
        error: errorMsg,
      });
      allOk = false;
      process.stdout.write(`FAIL (${durationMs}ms)\n  -> ${errorMsg}\n`);
    }
  }

  const totalDurationMs = Date.now() - suiteStart;
  const summary = {
    ok: allOk,
    totalDurationMs,
    passed: reports.filter((r) => r.ok).length,
    failed: reports.filter((r) => !r.ok).length,
    gates: reports,
  };

  console.log("\n=== BentoReel v3.0 Verification Summary ===");
  console.log(JSON.stringify(summary, null, 2));

  process.exit(allOk ? 0 : 1);
}

main().catch((err) => {
  console.error("Fatal verify_suite error:", err);
  process.exit(1);
});
