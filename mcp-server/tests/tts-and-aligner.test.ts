import fs from "node:fs/promises";
import path from "node:path";
import { TimelineSchema } from "@bentoreel/engine";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkScript, lintStoryboard } from "../src/aligner/script-checker.js";
import { alignEpisodeAudio } from "../src/aligner/viterbi-aligner.js";
import {
  decodeWavPcm16,
  encodeWavPcm16Mono,
} from "../src/aligner/wav-utils.js";
import {
  parseVttCues,
  resolveEdgeTtsCommand,
  synthesizeEdgeTtsSegment,
} from "../src/tts/edge-tts.js";
import {
  getGeminiCredentials,
  synthesizeGeminiSegment,
} from "../src/tts/google-gemini.js";
import { synthesizeEpisodeAudio, TtsDriverError } from "../src/tts/index.js";
import {
  getVolcengineCredentials,
  parseVolcengineFrontendCues,
  synthesizeVolcengineSegment,
} from "../src/tts/volcengine-doubao.js";
import {
  createTempDir,
  generateSpeechBurstsSamples,
  makeTwoChapterStoryboard,
  writeDeterministicWav,
} from "./helpers.js";

const ENV_KEYS = [
  "VOLCENGINE_TTS_APPID",
  "VOLCENGINE_TTS_ACCESS_TOKEN",
  "VOLCENGINE_TTS_CLUSTER",
  "VOLCENGINE_TTS_VOICE",
  "VOLCENGINE_TTS_ENDPOINT",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "BENTOREEL_GEMINI_TTS_MODEL",
  "BENTOREEL_GEMINI_TTS_VOICE",
  "BENTOREEL_EDGE_TTS_BIN",
] as const;

const originalEnv: Record<string, string | undefined> = Object.fromEntries(
  ENV_KEYS.map((k) => [k, process.env[k]]),
);
const originalPath = process.env.PATH;
const originalFetch = globalThis.fetch;
const tempDirs: string[] = [];

afterEach(async () => {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = originalEnv[key];
    }
  }
  process.env.PATH = originalPath;
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe("Script Checker (bentoreel_check_script / lintStoryboard)", () => {
  it("passes a clean dual-track storyboard and reads storyboard.json via checkScript", async () => {
    const dir = await createTempDir("lint-clean");
    tempDirs.push(dir);
    const sb = makeTwoChapterStoryboard();
    await fs.writeFile(
      path.join(dir, "storyboard.json"),
      JSON.stringify(sb, null, 2),
      "utf-8",
    );

    const direct = lintStoryboard(sb);
    expect(direct.ok).toBe(true);
    expect(direct.errors).toEqual([]);
    expect(direct.stats.chapterCount).toBe(2);
    expect(direct.stats.beatCount).toBe(3);
    expect(direct.stats.missingAnchors).toEqual([]);
    expect(direct.stats.totalUnits).toBeGreaterThan(20);
    expect(direct.stats.estimatedDurationSec).toBeGreaterThan(0);

    const viaFile = await checkScript({ episodeDir: dir });
    expect(viaFile).toEqual(direct);
  });

  it("rejects raw %, $, ->, >=, **, markdown backticks, and missing anchorWords", () => {
    const sb = makeTwoChapterStoryboard({
      chapters: [
        {
          id: "ch01-bad",
          title: "问题章",
          tone: "dark",
          visualMetaphor: "error tokens",
          durationHintSec: 10,
          beats: [
            {
              id: "ch01-b01",
              spokenText: "成本下降50%并且售价$100，流程A->B要求>=99与**加粗**`code`。",
              screenText: "超长屏幕字幕".repeat(15), // > 56 units
              anchorWords: ["不存在的锚点词"],
            },
          ],
        },
      ],
    });

    const result = lintStoryboard(sb, 56);
    expect(result.ok).toBe(false);

    const errorCodes = result.errors.map((e) => e.code);
    expect(errorCodes).toContain("FORBIDDEN_PERCENT");
    expect(errorCodes).toContain("FORBIDDEN_DOLLAR");
    expect(errorCodes).toContain("FORBIDDEN_ASCII_ARROW");
    expect(errorCodes).toContain("FORBIDDEN_GTE");
    expect(errorCodes).toContain("FORBIDDEN_MD_BOLD");
    expect(errorCodes).toContain("FORBIDDEN_MD_CODE");
    expect(errorCodes).toContain("MISSING_ANCHOR_WORD");

    expect(result.stats.missingAnchors).toEqual([
      {
        chapterId: "ch01-bad",
        beatId: "ch01-b01",
        anchorWord: "不存在的锚点词",
      },
    ]);

    const warningCodes = result.warnings.map((w) => w.code);
    expect(warningCodes).toContain("SCREEN_TEXT_TOO_LONG");
    expect(warningCodes).toContain("DURATION_OUTSIDE_TARGET");
  });
});

describe("external-wav synthesis & Viterbi DP aligner", () => {
  it("normalizes external WAV to 24kHz mono 16-bit PCM and builds valid TimelineSchema output", async () => {
    const dir = await createTempDir("ext-wav");
    tempDirs.push(dir);

    const sb = makeTwoChapterStoryboard();
    await fs.writeFile(
      path.join(dir, "storyboard.json"),
      JSON.stringify(sb, null, 2),
      "utf-8",
    );

    // Write a 44.1kHz fixture to verify ffmpeg resampling to 24kHz mono 16-bit PCM
    const srcWavPath = path.join(dir, "source-44k.wav");
    await writeDeterministicWav({
      filePath: srcWavPath,
      segmentDurationsMs: [900, 800, 900],
      gapMs: 260,
      sampleRate: 44100,
    });

    const res = await synthesizeEpisodeAudio({
      episodeDir: dir,
      driver: "external-wav",
      externalWavPath: srcWavPath,
    });

    expect(res.ok).toBe(true);
    expect(res.driver).toBe("external-wav");
    expect(res.wavPath).toBe(path.join(dir, "audio", "voiceover.wav"));
    expect(res.timelinePath).toBe(path.join(dir, "audio", "timeline.json"));

    const wavBuf = await fs.readFile(res.wavPath);
    // Verify raw RIFF/WAVE header fields: mono (1), 24000 Hz, 16-bit PCM
    expect(wavBuf.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wavBuf.toString("ascii", 8, 12)).toBe("WAVE");
    expect(wavBuf.readUInt16LE(20)).toBe(1); // PCM
    expect(wavBuf.readUInt16LE(22)).toBe(1); // mono
    expect(wavBuf.readUInt32LE(24)).toBe(24000); // 24kHz
    expect(wavBuf.readUInt16LE(34)).toBe(16); // 16-bit

    const decoded = decodeWavPcm16(wavBuf);
    expect(decoded.sampleRate).toBe(24000);
    expect(decoded.channels).toBe(1);

    const timelineRaw = JSON.parse(await fs.readFile(res.timelinePath, "utf-8"));
    const timeline = TimelineSchema.parse(timelineRaw);

    expect(timeline.sampleRate).toBe(24000);
    expect(timeline.fps).toBe(30);
    expect(timeline.audioFile).toBe("audio/voiceover.wav");
    expect(timeline.words.length).toBeGreaterThan(10);
    expect(timeline.beats).toHaveLength(3);
    expect(timeline.chapters).toHaveLength(2);

    // Check monotonic word timing
    for (let i = 1; i < timeline.words.length; i++) {
      expect(timeline.words[i].startMs).toBeGreaterThanOrEqual(
        timeline.words[i - 1].startMs,
      );
      expect(timeline.words[i].endFrame).toBeGreaterThan(
        timeline.words[i].startFrame,
      );
    }

    // Both scoped `${chapterId}:${word}` and bare `${word}` anchors must exist
    expect(timeline.anchors["ch01-myth:模型"]).toBeDefined();
    expect(timeline.anchors["模型"]).toBeDefined();
    expect(timeline.anchors["ch01-myth:验证机制"]).toBeDefined();
    expect(timeline.anchors["验证机制"]).toBeDefined();
    expect(timeline.anchors["ch01-myth:微小偏差"]).toBeDefined();
    expect(timeline.anchors["ch02-constraint:反馈闭环"]).toBeDefined();
    expect(timeline.anchors["反馈闭环"]).toBeDefined();

    // RMS envelope & Bilibili timestamps
    expect(timeline.rmsEnvelope.hopMs).toBe(50);
    expect(timeline.rmsEnvelope.values.length).toBeGreaterThan(20);
    for (const v of timeline.rmsEnvelope.values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(timeline.bilibiliTimestamps).toHaveLength(2);
    expect(timeline.bilibiliTimestamps[0]).toMatch(/^00:00 /);
    expect(timeline.bilibiliTimestamps[1]).toMatch(/^\d{2}:\d{2} /);
  });

  it("fails fast with TtsDriverError when externalWavPath is missing or nonexistent", async () => {
    const dir = await createTempDir("ext-wav-err");
    tempDirs.push(dir);
    await fs.writeFile(
      path.join(dir, "storyboard.json"),
      JSON.stringify(makeTwoChapterStoryboard(), null, 2),
      "utf-8",
    );

    await expect(
      synthesizeEpisodeAudio({ episodeDir: dir, driver: "external-wav" }),
    ).rejects.toMatchObject({
      name: "TtsDriverError",
      code: "MISSING_EXTERNAL_WAV",
      driver: "external-wav",
    });

    await expect(
      synthesizeEpisodeAudio({
        episodeDir: dir,
        driver: "external-wav",
        externalWavPath: path.join(dir, "does-not-exist.wav"),
      }),
    ).rejects.toMatchObject({
      name: "TtsDriverError",
      code: "FILE_NOT_FOUND",
      driver: "external-wav",
    });
  });
});

describe("edge-tts VTT cue parser, driver resolution, and synthesis contract", () => {
  it("parses both word-level VTT cues and edge-tts >= 7.x sentence-level VTT cues", () => {
    const wordVtt = [
      "WEBVTT",
      "",
      "00:00:00.100 --> 00:00:00.350",
      "模型",
      "",
      "00:00:00.350 --> 00:00:00.650",
      "变强",
      "",
      "00:00:00.650 --> 00:00:00.950",
      "之后",
    ].join("\n");

    const wordCues = parseVttCues(wordVtt);
    expect(wordCues).toHaveLength(3);
    expect(wordCues.every((c) => c.isSentenceCue === false)).toBe(true);
    expect(wordCues[0]).toMatchObject({ text: "模型", startMs: 100, endMs: 350 });

    const sentenceVtt = [
      "WEBVTT",
      "",
      "00:00:00.050 --> 00:00:02.100",
      "很多人误以为模型变强之后验证机制就不再重要。",
      "",
      "00:00:02.300 --> 00:00:04.200",
      "但长程任务中微小偏差会快速放大并导致偏航。",
    ].join("\n");

    const sentenceCues = parseVttCues(sentenceVtt);
    expect(sentenceCues).toHaveLength(2);
    expect(sentenceCues.every((c) => c.isSentenceCue === true)).toBe(true);

    // Sub-unit interpolation fallback on sentence cues produces per-unit TimelineWord entries
    const sb = makeTwoChapterStoryboard();
    const samples = generateSpeechBurstsSamples({
      segmentDurationsMs: [1800, 1800, 1600],
      gapMs: 250,
      trailingSilenceMs: 1200,
    });
    const timeline = alignEpisodeAudio({
      storyboard: sb,
      samples,
      sampleRate: 24000,
      driver: "edge-tts",
      audioFile: "audio/voiceover.wav",
      chapterHints: [
        { chapterId: "ch01-myth", startMs: 0, endMs: 3850, cues: sentenceCues },
        { chapterId: "ch02-constraint", startMs: 4100, endMs: 5700 },
      ],
    });
    expect(timeline.words.length).toBeGreaterThan(25);
    expect(timeline.anchors["ch01-myth:验证机制"]).toBeDefined();
  });

  it("resolves BENTOREEL_EDGE_TTS_BIN and fails cleanly with EDGE_TTS_NOT_FOUND when unavailable", async () => {
    process.env.BENTOREEL_EDGE_TTS_BIN = "/custom/bin/edge-tts";
    const resolved = await resolveEdgeTtsCommand();
    expect(resolved).toEqual({ command: "/custom/bin/edge-tts", baseArgs: [] });

    delete process.env.BENTOREEL_EDGE_TTS_BIN;
    process.env.PATH = "/nonexistent-empty-bin";
    await expect(resolveEdgeTtsCommand()).rejects.toMatchObject({
      name: "TtsDriverError",
      code: "EDGE_TTS_NOT_FOUND",
      driver: "edge-tts",
    });
  });

  it("synthesizes via deterministic edge-tts shim binary emitting sentence-level VTT cues", async () => {
    const dir = await createTempDir("edge-shim");
    tempDirs.push(dir);
    const sb = makeTwoChapterStoryboard();
    await fs.writeFile(
      path.join(dir, "storyboard.json"),
      JSON.stringify(sb, null, 2),
      "utf-8",
    );

    const shimWav = encodeWavPcm16Mono(
      generateSpeechBurstsSamples({
        segmentDurationsMs: [700, 700],
        gapMs: 180,
        sampleRate: 24000,
      }),
      24000,
    );
    const shimWavSrc = path.join(dir, "shim-audio.wav");
    await fs.writeFile(shimWavSrc, shimWav);

    const shimPath = path.join(dir, "mock-edge-tts.mjs");
    const shimScript = `#!/usr/bin/env node
import fs from "node:fs";
const args = process.argv.slice(2);
const mediaIdx = args.indexOf("--write-media");
const vttIdx = args.indexOf("--write-subtitles");
const textIdx = args.indexOf("--text");
const mediaOut = args[mediaIdx + 1];
const vttOut = args[vttIdx + 1];
const text = args[textIdx + 1] || "测试文本";
fs.copyFileSync(${JSON.stringify(shimWavSrc)}, mediaOut);
fs.writeFileSync(vttOut, "WEBVTT\\n\\n00:00:00.050 --> 00:00:01.400\\n" + text + "\\n", "utf-8");
`;
    await fs.writeFile(shimPath, shimScript, "utf-8");
    await fs.chmod(shimPath, 0o755);
    process.env.BENTOREEL_EDGE_TTS_BIN = shimPath;

    const segRes = await synthesizeEdgeTtsSegment({
      segmentId: "seg0",
      chapterId: "ch01-myth",
      text: "很多人误以为模型变强之后验证机制就不再重要。",
      workDir: dir,
    });
    expect(segRes.sampleRate).toBe(24000);
    expect(segRes.wordCues?.some((c) => c.isSentenceCue)).toBe(true);
    expect(segRes.warnings?.[0]).toContain("sentence-level VTT cues");

    const fullRes = await synthesizeEpisodeAudio({
      episodeDir: dir,
      driver: "edge-tts",
    });
    expect(fullRes.ok).toBe(true);
    expect(fullRes.driver).toBe("edge-tts");
    expect(fullRes.warnings.length).toBeGreaterThan(0);
    expect(TimelineSchema.parse(fullRes.timeline).chapters).toHaveLength(2);
  });
});

describe("volcengine-doubao & google-gemini fail-fast credentials + mocked HTTP contracts", () => {
  it("fails fast with structured TtsDriverError when credentials are missing", async () => {
    delete process.env.VOLCENGINE_TTS_APPID;
    delete process.env.VOLCENGINE_TTS_ACCESS_TOKEN;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;

    expect(() => getVolcengineCredentials()).toThrowError(TtsDriverError);
    try {
      getVolcengineCredentials();
    } catch (err) {
      expect(err).toBeInstanceOf(TtsDriverError);
      expect((err as TtsDriverError).toJSON()).toMatchObject({
        code: "MISSING_CREDENTIALS",
        driver: "volcengine-doubao",
      });
    }

    expect(() => getGeminiCredentials()).toThrowError(TtsDriverError);
    try {
      getGeminiCredentials();
    } catch (err) {
      expect(err).toBeInstanceOf(TtsDriverError);
      expect((err as TtsDriverError).toJSON()).toMatchObject({
        code: "MISSING_CREDENTIALS",
        driver: "google-gemini",
      });
    }
  });

  it("volcengine-doubao contract: parses frontend word timestamps and builds aligned timeline", async () => {
    const dir = await createTempDir("doubao-mock");
    tempDirs.push(dir);
    const sb = makeTwoChapterStoryboard();
    await fs.writeFile(
      path.join(dir, "storyboard.json"),
      JSON.stringify(sb, null, 2),
      "utf-8",
    );

    process.env.VOLCENGINE_TTS_APPID = "test-appid";
    process.env.VOLCENGINE_TTS_ACCESS_TOKEN = "test-token";

    const cuesParsed = parseVolcengineFrontendCues(
      JSON.stringify({
        words: [
          { word: "模型", start_time: 0.1, end_time: 0.4 },
          { word: "验证", start_time: 0.45, end_time: 0.85 },
        ],
      }),
    );
    expect(cuesParsed).toEqual([
      { text: "模型", startMs: 100, endMs: 400, isSentenceCue: false },
      { text: "验证", startMs: 450, endMs: 850, isSentenceCue: false },
    ]);

    const wavBuf = encodeWavPcm16Mono(
      generateSpeechBurstsSamples({
        segmentDurationsMs: [700, 700],
        gapMs: 150,
        sampleRate: 24000,
      }),
      24000,
    );

    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        request?: { text?: string };
      };
      const text = body.request?.text ?? "";
      const chars = Array.from(text.replace(/\s+/g, ""));
      const words = chars.map((ch, idx) => ({
        word: ch,
        start_time: Number((0.05 + idx * 0.04).toFixed(3)),
        end_time: Number((0.05 + (idx + 1) * 0.04).toFixed(3)),
      }));
      return new Response(
        JSON.stringify({
          code: 3000,
          message: "Success",
          data: wavBuf.toString("base64"),
          addition: {
            frontend: JSON.stringify({ words }),
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const seg = await synthesizeVolcengineSegment({
      segmentId: "s1",
      chapterId: "ch01-myth",
      text: "模型验证",
      workDir: dir,
    });
    expect(seg.sampleRate).toBe(24000);
    expect(seg.wordCues?.length).toBe(4);

    const res = await synthesizeEpisodeAudio({
      episodeDir: dir,
      driver: "volcengine-doubao",
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(res.ok).toBe(true);
    expect(res.driver).toBe("volcengine-doubao");
    const parsedTimeline = TimelineSchema.parse(
      JSON.parse(await fs.readFile(res.timelinePath, "utf-8")),
    );
    expect(parsedTimeline.anchors["ch01-myth:模型"]).toBeDefined();
    expect(parsedTimeline.anchors["ch02-constraint:反馈闭环"]).toBeDefined();
  });

  it("google-gemini contract: converts inline L16 PCM payload to 24kHz WAV and runs Viterbi DP alignment", async () => {
    const dir = await createTempDir("gemini-mock");
    tempDirs.push(dir);
    const sb = makeTwoChapterStoryboard();
    await fs.writeFile(
      path.join(dir, "storyboard.json"),
      JSON.stringify(sb, null, 2),
      "utf-8",
    );

    process.env.GEMINI_API_KEY = "test-gemini-key";

    const samples = generateSpeechBurstsSamples({
      segmentDurationsMs: [750, 750],
      gapMs: 180,
      sampleRate: 24000,
    });
    // Strip 44-byte WAV header to produce raw signed 16-bit LE PCM matching Gemini inlineData
    const pcmBytes = encodeWavPcm16Mono(samples, 24000).subarray(44);

    const fetchMock = vi.fn(async () => {
      return new Response(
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
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const seg = await synthesizeGeminiSegment({
      segmentId: "g1",
      chapterId: "ch01-myth",
      text: "测试语音合成",
      workDir: dir,
    });
    expect(seg.sampleRate).toBe(24000);
    expect(seg.wordCues).toBeUndefined();

    const res = await synthesizeEpisodeAudio({
      episodeDir: dir,
      driver: "google-gemini",
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(res.ok).toBe(true);
    expect(res.driver).toBe("google-gemini");

    const decoded = decodeWavPcm16(await fs.readFile(res.wavPath));
    expect(decoded.sampleRate).toBe(24000);
    expect(decoded.channels).toBe(1);

    const timeline = TimelineSchema.parse(
      JSON.parse(await fs.readFile(res.timelinePath, "utf-8")),
    );
    expect(timeline.beats).toHaveLength(3);
    expect(timeline.anchors["ch01-myth:验证机制"]).toBeDefined();
    expect(timeline.anchors["ch02-constraint:反馈闭环"]).toBeDefined();
  });
});
