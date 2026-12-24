import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { inspectEpisodeFrames } from "../src/inspector/index.js";
import { synthesizeEpisodeAudio } from "../src/tts/index.js";
import {
  createTempDir,
  parsePngDimensions,
  writeCleanEpisodeScaffold,
  writeDeterministicWav,
} from "./helpers.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe("AST + Playwright DOM + Cover Safe-Area Inspector", () => {
  it("passes a clean episode fixture with zero violations and writes contact sheet + inspection-report.json", async () => {
    const dir = await createTempDir("inspect-clean");
    tempDirs.push(dir);

    await writeCleanEpisodeScaffold({ episodeDir: dir });
    const srcWav = path.join(dir, "src.wav");
    await writeDeterministicWav({
      filePath: srcWav,
      segmentDurationsMs: [700, 600, 700],
      gapMs: 220,
      sampleRate: 24000,
    });
    await synthesizeEpisodeAudio({
      episodeDir: dir,
      driver: "external-wav",
      externalWavPath: srcWav,
    });

    const result = await inspectEpisodeFrames({
      episodeDir: dir,
      includeCovers: true,
    });

    expect(result.ok).toBe(true);
    expect(result.astViolations).toEqual([]);
    expect(result.domViolations).toEqual([]);
    expect(result.coverSafeAreaViolations).toEqual([]);
    expect(result.inspectedFrameCount).toBeGreaterThan(2);

    const pngBuf = await fs.readFile(result.contactSheetPath);
    const dims = parsePngDimensions(pngBuf);
    expect(dims.width).toBeGreaterThan(400);
    expect(dims.height).toBeGreaterThan(200);

    const reportJson = JSON.parse(
      await fs.readFile(result.reportPath, "utf-8"),
    ) as { ok: boolean; inspectedFrameCount: number };
    expect(reportJson.ok).toBe(true);
    expect(reportJson.inspectedFrameCount).toBe(result.inspectedFrameCount);
  });

  it("catches Math.random(), Date.now(), CSS transition, Tailwind animate-pulse, and missing useAnchorFrame in astViolations", async () => {
    const dir = await createTempDir("inspect-ast-neg");
    tempDirs.push(dir);

    await writeCleanEpisodeScaffold({ episodeDir: dir });
    const srcWav = path.join(dir, "src.wav");
    await writeDeterministicWav({
      filePath: srcWav,
      segmentDurationsMs: [700, 600, 700],
      gapMs: 220,
      sampleRate: 24000,
    });
    await synthesizeEpisodeAudio({
      episodeDir: dir,
      driver: "external-wav",
      externalWavPath: srcWav,
    });

    const badScene = `import React from "react";
import { StageCanvas, useAnchorFrame, type SceneProps } from "@bentoreel/engine";

export const Ch01Myth: React.FC<SceneProps> = ({ tone }) => {
  const missing = useAnchorFrame("non-existent-anchor-key", 10);
  const rand = Math.random();
  const now = Date.now();

  return (
    <StageCanvas tone={tone}>
      <div
        className="animate-pulse"
        style={{
          position: "absolute",
          left: 160,
          top: 160,
          color: "#F8FAFC",
          fontSize: 36,
          transition: "opacity 0.3s ease",
        }}
      >
        {String(missing + rand + now).slice(0, 6)}
      </div>
    </StageCanvas>
  );
};
`;
    await fs.writeFile(
      path.join(dir, "scenes", "ch01-myth.tsx"),
      badScene,
      "utf-8",
    );

    const result = await inspectEpisodeFrames({
      episodeDir: dir,
      includeCovers: false,
    });

    expect(result.ok).toBe(false);
    const rulesAndSymbols = result.astViolations.map(
      (v) => `${v.rule}:${v.symbol}`,
    );
    expect(rulesAndSymbols).toContain("non-deterministic-api:Math.random()");
    expect(rulesAndSymbols).toContain("non-deterministic-api:Date.now()");
    expect(rulesAndSymbols).toContain("css-animation:transition");
    expect(rulesAndSymbols).toContain("tailwind-animation:animate-pulse");
    expect(rulesAndSymbols).toContain("missing-anchor:non-existent-anchor-key");
  });

  it("catches text truncation, viewport overflow, foreground overlap, and cover 22%x28% bottom-right safe-area intersection", async () => {
    const dir = await createTempDir("inspect-dom-neg");
    tempDirs.push(dir);

    await writeCleanEpisodeScaffold({ episodeDir: dir });
    const srcWav = path.join(dir, "src.wav");
    await writeDeterministicWav({
      filePath: srcWav,
      segmentDurationsMs: [700, 600, 700],
      gapMs: 220,
      sampleRate: 24000,
    });
    await synthesizeEpisodeAudio({
      episodeDir: dir,
      driver: "external-wav",
      externalWavPath: srcWav,
    });

    const badDomScene = `import React from "react";
import { StageCanvas, type SceneProps } from "@bentoreel/engine";

export const Ch01Myth: React.FC<SceneProps> = ({ tone }) => {
  return (
    <StageCanvas tone={tone}>
      {/* 1. Text truncation */}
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
        }}
      >
        这是一段一定会超出固定宽度容器并发生截断的文本内容
      </div>

      {/* 2. Viewport overflow */}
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
        Right Overflow
      </div>

      {/* 3. Foreground sibling overlap */}
      <div
        id="overlap-container"
        style={{
          position: "absolute",
          left: 100,
          top: 320,
          width: 600,
          height: 360,
        }}
      >
        <div
          id="card-a"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 260,
            height: 160,
            backgroundColor: "#1E293B",
            color: "#F8FAFC",
          }}
        >
          Card A
        </div>
        <div
          id="card-b"
          style={{
            position: "absolute",
            left: 140,
            top: 80,
            width: 260,
            height: 160,
            backgroundColor: "#334155",
            color: "#F8FAFC",
          }}
        >
          Card B
        </div>
      </div>
    </StageCanvas>
  );
};
`;
    await fs.writeFile(
      path.join(dir, "scenes", "ch01-myth.tsx"),
      badDomScene,
      "utf-8",
    );

    const badCoverModule = `import React from "react";
import type { CoverProps } from "@bentoreel/engine";

const BadCover: React.FC<CoverProps & { width: number; height: number }> = ({
  width,
  height,
}) => (
  <div
    data-bentoreel-cover="custom"
    style={{
      position: "relative",
      width,
      height,
      backgroundColor: "#0B0F17",
      color: "#F8FAFC",
    }}
  >
    <div
      id="safe-zone-intruder"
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
      Intruding Badge
    </div>
  </div>
);

export const BilibiliCover16x9: React.FC<CoverProps> = (props) => (
  <BadCover {...props} width={2560} height={1440} />
);

export const BilibiliCover4x3: React.FC<CoverProps> = (props) => (
  <BadCover {...props} width={1920} height={1440} />
);
`;
    await fs.writeFile(
      path.join(dir, "covers", "index.tsx"),
      badCoverModule,
      "utf-8",
    );

    const result = await inspectEpisodeFrames({
      episodeDir: dir,
      includeCovers: true,
    });

    expect(result.ok).toBe(false);
    expect(result.astViolations).toEqual([]);

    const domTypes = new Set(result.domViolations.map((v) => v.type));
    expect(domTypes.has("text-truncation")).toBe(true);
    expect(domTypes.has("viewport-overflow")).toBe(true);
    expect(domTypes.has("sibling-overlap")).toBe(true);

    expect(result.coverSafeAreaViolations.length).toBeGreaterThanOrEqual(2);
    const coverNames = new Set(
      result.coverSafeAreaViolations.map((v) => v.cover),
    );
    expect(coverNames.has("Cover16x9")).toBe(true);
    expect(coverNames.has("Cover4x3")).toBe(true);
  });
});
