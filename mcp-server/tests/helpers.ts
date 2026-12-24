import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { CoverProps, Storyboard } from "@bentoreel/engine";
import { encodeWavPcm16Mono } from "../src/aligner/wav-utils.js";

export async function createTempDir(prefix: string): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), `bentoreel-test-${prefix}-`));
}

/**
 * Generates deterministic speech-like burst segments separated by silent gaps
 * so RMS envelope, silence window detection, and Viterbi DP alignment have clear valleys.
 */
export function generateSpeechBurstsSamples(params: {
  segmentDurationsMs: number[];
  gapMs?: number;
  trailingSilenceMs?: number;
  sampleRate?: number;
  amplitude?: number;
}): Float32Array {
  const sampleRate = params.sampleRate ?? 24000;
  const gapMs = params.gapMs ?? 240;
  const trailingSilenceMs = params.trailingSilenceMs ?? 0;
  const amplitude = params.amplitude ?? 0.25;

  const chunks: Float32Array[] = [];
  let totalSamples = 0;

  for (let idx = 0; idx < params.segmentDurationsMs.length; idx++) {
    const durMs = params.segmentDurationsMs[idx];
    const segSamples = Math.max(1, Math.round((sampleRate * durMs) / 1000));
    const buf = new Float32Array(segSamples);
    const freq = 210 + (idx % 4) * 45;
    for (let i = 0; i < segSamples; i++) {
      const t = i / sampleRate;
      // Smooth envelope at edges to avoid clicks
      const env =
        i < 120
          ? i / 120
          : i > segSamples - 120
            ? (segSamples - i) / 120
            : 1;
      buf[i] =
        amplitude *
        env *
        (0.7 * Math.sin(2 * Math.PI * freq * t) +
          0.3 * Math.sin(2 * Math.PI * freq * 2.02 * t));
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

export async function writeDeterministicWav(params: {
  filePath: string;
  segmentDurationsMs: number[];
  gapMs?: number;
  trailingSilenceMs?: number;
  sampleRate?: number;
  amplitude?: number;
}): Promise<Buffer> {
  const sampleRate = params.sampleRate ?? 24000;
  const samples = generateSpeechBurstsSamples({
    segmentDurationsMs: params.segmentDurationsMs,
    gapMs: params.gapMs,
    trailingSilenceMs: params.trailingSilenceMs,
    sampleRate,
    amplitude: params.amplitude,
  });
  const wav = encodeWavPcm16Mono(samples, sampleRate);
  await fs.mkdir(path.dirname(params.filePath), { recursive: true });
  await fs.writeFile(params.filePath, wav);
  return wav;
}

export function makeTwoChapterStoryboard(
  overrides: Partial<Storyboard> = {},
): Storyboard {
  return {
    schemaVersion: "3.0",
    episodeId: "2026-12-21-test-smoke",
    title: "第一性原理与反馈边界",
    subtitle: "测试集短片样本",
    thesis: "系统可靠性取决于验证回路而非单步幻觉。",
    cognitiveQuestions: {
      surfaceMyth: "人们以为只要单步更强就能直接消除外围验证。",
      underlyingConstraint: "长程多步执行中微小误差会呈指数级累积。",
      secondOrderBoundary: "当验证延迟超过任务容忍度时系统将发生退化。",
    },
    arc: "A",
    fps: 30,
    targetDurationSec: 200,
    chapters: [
      {
        id: "ch01-myth",
        title: "表象误区",
        tone: "dark",
        visualMetaphor: "单步精度与多步误差扩散对照",
        sceneComponent: "Ch01Myth",
        durationHintSec: 1.5,
        transition: "fade",
        beats: [
          {
            id: "ch01-b01",
            spokenText: "很多人误以为模型变强之后验证机制就不再重要。",
            screenText: "表象误区：模型变强后验证是否多余？",
            anchorWords: ["模型", "验证机制"],
            emphasis: "kinetic",
            sfxKind: "chapter",
            cameraCue: { mode: "wide", zoom: 1.0 },
          },
          {
            id: "ch01-b02",
            spokenText: "但长程任务中微小偏差会快速放大并导致偏航。",
            screenText: "长程偏差会逐级放大",
            anchorWords: ["微小偏差"],
            emphasis: "normal",
            sfxKind: "whoosh",
          },
        ],
      },
      {
        id: "ch02-constraint",
        title: "底层约束",
        tone: "light",
        visualMetaphor: "闭环验证与状态收敛机制",
        sceneComponent: "Ch02Constraint",
        durationHintSec: 1.5,
        transition: "optical-cut",
        beats: [
          {
            id: "ch02-b01",
            spokenText: "真正决定上限的是及时校验与反馈闭环。",
            screenText: "底层约束：及时校验与反馈闭环",
            anchorWords: ["反馈闭环"],
            emphasis: "callout",
            sfxKind: "tactile",
            cameraCue: { mode: "focus", zoom: 1.2 },
          },
        ],
      },
    ],
    ...overrides,
  };
}

export function makeDefaultCoverConfig(
  overrides: Partial<CoverProps> = {},
): CoverProps {
  return {
    categoryPill: "ARC A · FIRST PRINCIPLES",
    headlineLine1: "系统上限的真相",
    headlineLine2: "验证闭环与二阶退化边界",
    highlightToken: "验证闭环",
    focalCard: {
      title: "长程收敛对比",
      metric: "3.2x",
      subtitle: "闭环校验替代盲目重试",
    },
    tone: "dark",
    showSafeAreaOverlay: false,
    ...overrides,
  };
}

export async function writeCleanEpisodeScaffold(params: {
  episodeDir: string;
  storyboard?: Storyboard;
  coverConfig?: CoverProps;
}): Promise<{ storyboard: Storyboard; coverConfig: CoverProps }> {
  const storyboard = params.storyboard ?? makeTwoChapterStoryboard();
  const coverConfig = params.coverConfig ?? makeDefaultCoverConfig();

  await fs.mkdir(path.join(params.episodeDir, "assets"), { recursive: true });
  await fs.mkdir(path.join(params.episodeDir, "audio"), { recursive: true });
  await fs.mkdir(path.join(params.episodeDir, "scenes"), { recursive: true });
  await fs.mkdir(path.join(params.episodeDir, "covers"), { recursive: true });

  await fs.writeFile(
    path.join(params.episodeDir, "thesis.md"),
    `# ${storyboard.title}\n\n${storyboard.thesis}\n`,
    "utf-8",
  );
  await fs.writeFile(
    path.join(params.episodeDir, "storyboard.json"),
    JSON.stringify(storyboard, null, 2),
    "utf-8",
  );
  await fs.writeFile(
    path.join(params.episodeDir, "covers", "cover.config.json"),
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
  const anchorFrame = useAnchorFrame("验证机制", 10);
  return (
    <StageCanvas tone={tone} showGrid>
      <MotionSfx at={0} kind="chapter" />
      <MotionSfx at={anchorFrame} kind="whoosh" volume={0.25} />
      <CameraRig
        keyframes={[
          { frame: 0, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
          { frame: anchorFrame, x: 1920, y: 1060, zoom: 1.1, preset: "crisp" },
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
            fontSize={96}
            startFrame={2}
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
  const anchorFrame = useAnchorFrame("反馈闭环", 8);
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
          startFrame={2}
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
    path.join(params.episodeDir, "scenes", "ch01-myth.tsx"),
    ch1Scene,
    "utf-8",
  );
  await fs.writeFile(
    path.join(params.episodeDir, "scenes", "ch02-constraint.tsx"),
    ch2Scene,
    "utf-8",
  );
  await fs.writeFile(
    path.join(params.episodeDir, "scenes", "index.ts"),
    scenesIndex,
    "utf-8",
  );

  return { storyboard, coverConfig };
}

export function parsePngDimensions(pngBuffer: Buffer): {
  width: number;
  height: number;
} {
  const sig = pngBuffer.subarray(0, 8);
  const expected = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!sig.equals(expected)) {
    throw new Error("Buffer is not a valid PNG file");
  }
  const width = pngBuffer.readUInt32BE(16);
  const height = pngBuffer.readUInt32BE(20);
  return { width, height };
}
