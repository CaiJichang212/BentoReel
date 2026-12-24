import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { renderEpisode } from "../src/renderer/index.js";
import { synthesizeEpisodeAudio } from "../src/tts/index.js";
import {
  createTempDir,
  makeTwoChapterStoryboard,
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

function runFfprobeJson(filePath: string): Promise<{
  streams: Array<{
    codec_type?: string;
    codec_name?: string;
    width?: number;
    height?: number;
    pix_fmt?: string;
  }>;
  format: {
    duration?: string;
    size?: string;
  };
}> {
  const bin = process.env.BENTOREEL_FFPROBE_BIN?.trim() || "ffprobe";
  return new Promise((resolve, reject) => {
    const proc = spawn(
      bin,
      [
        "-v",
        "error",
        "-show_streams",
        "-show_format",
        "-print_format",
        "json",
        filePath,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    proc.stdout?.on("data", (c: Buffer) => {
      stdout += c.toString();
    });
    proc.stderr?.on("data", (c: Buffer) => {
      stderr += c.toString();
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) {
        resolve(JSON.parse(stdout));
      } else {
        reject(new Error(`ffprobe exited with ${code}: ${stderr}`));
      }
    });
  });
}

describe("Headless Render Smoke (renderEpisode)", () => {
  it("renders a 2-second 30fps episode into H.264 1920x1080 MP4, 2560x1440 & 1920x1440 PNG covers, and aligned release copy", async () => {
    const dir = await createTempDir("render-smoke");
    tempDirs.push(dir);

    const storyboard = makeTwoChapterStoryboard({
      episodeId: "2026-12-21-render-smoke",
      fps: 30,
    });
    await writeCleanEpisodeScaffold({ episodeDir: dir, storyboard });

    // 320 + 280 + 200ms gap = 800ms + 1200ms trailing pad => ~2.0s (60 frames at 30fps)
    const srcWav = path.join(dir, "smoke-src.wav");
    await writeDeterministicWav({
      filePath: srcWav,
      segmentDurationsMs: [320, 280],
      gapMs: 200,
      sampleRate: 24000,
    });

    const synth = await synthesizeEpisodeAudio({
      episodeDir: dir,
      driver: "external-wav",
      externalWavPath: srcWav,
    });
    expect(synth.durationMs).toBeGreaterThanOrEqual(1800);
    expect(synth.durationMs).toBeLessThanOrEqual(2400);

    const progressEvents: number[] = [];
    const result = await renderEpisode({
      episodeDir: dir,
      preset: "1080p30",
      concurrency: 2,
      onProgress: (pct) => {
        progressEvents.push(pct);
      },
    });

    expect(result.ok).toBe(true);
    expect(result.fileSizeBytes).toBeGreaterThan(1000);
    expect(progressEvents.length).toBeGreaterThan(1);
    expect(progressEvents[progressEvents.length - 1]).toBe(100);

    // 1. Validate H.264 1920x1080 MP4 via ffprobe
    const probe = await runFfprobeJson(result.mp4Path);
    const videoStream = probe.streams.find((s) => s.codec_type === "video");
    const audioStream = probe.streams.find((s) => s.codec_type === "audio");
    expect(videoStream).toBeDefined();
    expect(videoStream?.codec_name).toBe("h264");
    expect(videoStream?.width).toBe(1920);
    expect(videoStream?.height).toBe(1080);
    expect(["yuv420p", "yuvj420p"]).toContain(videoStream?.pix_fmt);
    expect(audioStream).toBeDefined();
    expect(Number(probe.format.duration)).toBeGreaterThan(1.5);

    // 2. Validate 2560x1440 Cover16x9 & 1920x1440 Cover4x3 PNGs
    expect(result.cover16x9Path).toBeDefined();
    expect(result.cover4x3Path).toBeDefined();
    const cover16x9Dims = parsePngDimensions(
      await fs.readFile(result.cover16x9Path!),
    );
    const cover4x3Dims = parsePngDimensions(
      await fs.readFile(result.cover4x3Path!),
    );
    expect(cover16x9Dims).toEqual({ width: 2560, height: 1440 });
    expect(cover4x3Dims).toEqual({ width: 1920, height: 1440 });

    // 3. Validate 发布文案.md contains aligned 00:00 timestamps
    expect(path.basename(result.releaseCopyPath)).toContain("发布文案.md");
    const releaseCopy = await fs.readFile(result.releaseCopyPath, "utf-8");
    expect(releaseCopy).toContain("00:00 表象误区");
    for (const ts of synth.chapterTimestamps) {
      expect(releaseCopy).toContain(ts);
    }
  });
});
