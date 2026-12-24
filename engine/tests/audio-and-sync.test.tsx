import React from "react";
import { describe, expect, it } from "vitest";
import {
  AMBIENT_BGM_DURATION_SEC,
  BUNDLED_AUDIO_SAMPLE_RATE,
  ChapterTimingProvider,
  SFX_DURATION_SEC,
  TimelineProvider,
  bundledAmbientBgmDataUri,
  bundledSfxDataUri,
  computeChapterTransitionLayout,
  computeDuckedBgmDb,
  computeDuckedBgmGain,
  resolveAnchorFrameGlobal,
  resolveAnchorFrameLocal,
  resolveAssetUrl,
  synthesizeAmbientBgmWavBytes,
  synthesizeSfxWavBytes,
  useAnchorFrame,
  useAnchorFrameGlobal,
  type RmsEnvelope,
  type SfxKind,
} from "../src/index.js";
import {
  createValidStoryboard,
  createValidTimeline,
  renderInRemotionSsr,
} from "./fixtures.js";

describe("Anchor resolution (resolveAnchorFrameGlobal & resolveAnchorFrameLocal)", () => {
  const timeline = createValidTimeline();

  it("resolves exact anchor keys, chapter-scoped keys, suffix/word matches, and fallback", () => {
    expect(resolveAnchorFrameGlobal(timeline, "exact-global-hero")).toBe(540);
    expect(
      resolveAnchorFrameGlobal(timeline, "状态验证", "ch02-constraint"),
    ).toBe(270);
    expect(resolveAnchorFrameGlobal(timeline, "反馈回路")).toBe(330);
    expect(
      resolveAnchorFrameGlobal(timeline, "反馈", "ch02-constraint"),
    ).toBe(330);
    expect(
      resolveAnchorFrameGlobal(
        timeline,
        "nonexistent-anchor",
        "ch01-surface-myth",
        42,
      ),
    ).toBe(42);
    expect(resolveAnchorFrameGlobal(null, "模型", undefined, 17)).toBe(17);
  });

  it("computes sequence-local frame offset inside ChapterTimingValue and clamps at 0", () => {
    const ch1Timing = {
      chapterId: "ch01-surface-myth",
      sequenceStartGlobalFrame: 0,
      sequenceDurationFrames: 240,
    };
    expect(resolveAnchorFrameLocal(timeline, "模型", ch1Timing)).toBe(30);

    const ch2Timing = {
      chapterId: "ch02-constraint",
      sequenceStartGlobalFrame: 222,
      sequenceDurationFrames: 258,
    };
    expect(resolveAnchorFrameLocal(timeline, "状态验证", ch2Timing)).toBe(48);
    expect(resolveAnchorFrameLocal(timeline, "missing", ch2Timing, 15)).toBe(
      15,
    );
    expect(resolveAnchorFrameLocal(timeline, "状态验证", null)).toBe(270);
  });

  it("hooks useAnchorFrame and useAnchorFrameGlobal align inside ChapterTimingProvider", () => {
    const Probe: React.FC = () => {
      const local = useAnchorFrame("状态验证", 0);
      const global = useAnchorFrameGlobal("状态验证", 0);
      return <div data-local={local} data-global={global} />;
    };

    const html = renderInRemotionSsr(
      <TimelineProvider timeline={timeline}>
        <ChapterTimingProvider
          value={{
            chapterId: "ch02-constraint",
            sequenceStartGlobalFrame: 222,
            sequenceDurationFrames: 258,
          }}
        >
          <Probe />
        </ChapterTimingProvider>
      </TimelineProvider>,
    );
    expect(html).toContain('data-local="48"');
    expect(html).toContain('data-global="270"');
  });
});

describe("Chapter transition layout arithmetic (computeChapterTransitionLayout)", () => {
  it("preserves exact timeline.totalFrames and aligns Chapter 1 & Chapter 2+ anchors", () => {
    const storyboard = createValidStoryboard();
    const timeline = createValidTimeline();
    const layout = computeChapterTransitionLayout(storyboard, timeline);

    expect(layout.totalFrames).toBe(timeline.totalFrames);
    expect(layout.chapters).toHaveLength(3);

    const ch1 = layout.chapters[0];
    expect(ch1.sequenceStartGlobalFrame).toBe(0);
    expect(ch1.incomingOverlapFrames).toBe(0);
    expect(ch1.sequenceDurationFrames).toBe(240);

    const ch2 = layout.chapters[1];
    expect(ch2.incomingTransition).toBe("fade");
    expect(ch2.incomingOverlapFrames).toBe(18);
    expect(ch2.sequenceStartGlobalFrame).toBe(222);
    expect(ch2.sequenceDurationFrames).toBe(258);

    const ch3 = layout.chapters[2];
    expect(ch3.incomingTransition).toBe("optical-cut");
    expect(ch3.incomingOverlapFrames).toBe(0);
    expect(ch3.sequenceStartGlobalFrame).toBe(480);
    expect(ch3.sequenceDurationFrames).toBe(240);

    const sumDurations = layout.chapters.reduce(
      (acc, c) => acc + c.sequenceDurationFrames,
      0,
    );
    const sumOverlaps = layout.chapters.reduce(
      (acc, c) => acc + c.incomingOverlapFrames,
      0,
    );
    expect(sumDurations - sumOverlaps).toBe(timeline.totalFrames);

    const ch1Local = resolveAnchorFrameLocal(timeline, "多余", {
      chapterId: ch1.chapterId,
      sequenceStartGlobalFrame: ch1.sequenceStartGlobalFrame,
      sequenceDurationFrames: ch1.sequenceDurationFrames,
    });
    expect(ch1.sequenceStartGlobalFrame + ch1Local).toBe(90);

    const ch2Local = resolveAnchorFrameLocal(timeline, "反馈回路", {
      chapterId: ch2.chapterId,
      sequenceStartGlobalFrame: ch2.sequenceStartGlobalFrame,
      sequenceDurationFrames: ch2.sequenceDurationFrames,
    });
    expect(ch2.sequenceStartGlobalFrame + ch2Local).toBe(330);

    const ch3Local = resolveAnchorFrameLocal(timeline, "验证", {
      chapterId: ch3.chapterId,
      sequenceStartGlobalFrame: ch3.sequenceStartGlobalFrame,
      sequenceDurationFrames: ch3.sequenceDurationFrames,
    });
    expect(ch3.sequenceStartGlobalFrame + ch3Local).toBe(540);
  });

  it("uses 10-frame default overlap at 30fps and caps overlap for very short chapters", () => {
    const sb = createValidStoryboard({ fps: 30 });
    const tl = createValidTimeline({
      fps: 30,
      totalFrames: 60,
      chapters: [
        {
          id: "ch01-surface-myth",
          title: "C1",
          tone: "dark",
          startMs: 0,
          endMs: 1000,
          startFrame: 0,
          endFrame: 21,
          mmss: "00:00",
        },
        {
          id: "ch02-constraint",
          title: "C2",
          tone: "light",
          startMs: 1000,
          endMs: 1500,
          startFrame: 21,
          endFrame: 42,
          mmss: "00:01",
        },
        {
          id: "ch03-boundary",
          title: "C3",
          tone: "dark",
          startMs: 1500,
          endMs: 2000,
          startFrame: 42,
          endFrame: 60,
          mmss: "00:01",
        },
      ],
    });
    const layout = computeChapterTransitionLayout(sb, tl);
    expect(layout.chapters[1].incomingOverlapFrames).toBe(7);
  });
});

describe("Auto-ducked BGM envelope (computeDuckedBgmDb & computeDuckedBgmGain)", () => {
  it("ducks toward -24dB on active voice RMS and recovers toward -13dB on silence with smooth attack/release", () => {
    const values = new Array<number>(120).fill(0).map((_, idx) => {
      const ms = idx * 50;
      return ms >= 1000 && ms < 3000 ? 0.2 : 0.005;
    });
    const rmsEnvelope: RmsEnvelope = { hopMs: 50, values };

    const dbIdleStart = computeDuckedBgmDb({ frame: 10, fps: 60, rmsEnvelope });
    expect(dbIdleStart).toBeCloseTo(-13, 3);
    expect(
      computeDuckedBgmGain({ frame: 10, fps: 60, rmsEnvelope }),
    ).toBeCloseTo(Math.pow(10, -13 / 20), 5);

    const attackCurve = [55, 58, 60, 63, 66, 72].map((frame) =>
      computeDuckedBgmDb({ frame, fps: 60, rmsEnvelope }),
    );
    for (let i = 1; i < attackCurve.length; i++) {
      expect(attackCurve[i]).toBeLessThanOrEqual(attackCurve[i - 1]);
    }

    const dbActive = computeDuckedBgmDb({ frame: 120, fps: 60, rmsEnvelope });
    expect(dbActive).toBeCloseTo(-24, 3);
    expect(
      computeDuckedBgmGain({ frame: 120, fps: 60, rmsEnvelope }),
    ).toBeCloseTo(Math.pow(10, -24 / 20), 5);

    const releaseCurve = [180, 184, 188, 192, 200, 220].map((frame) =>
      computeDuckedBgmDb({ frame, fps: 60, rmsEnvelope }),
    );
    for (let i = 1; i < releaseCurve.length; i++) {
      expect(releaseCurve[i]).toBeGreaterThanOrEqual(releaseCurve[i - 1]);
    }
    expect(releaseCurve[releaseCurve.length - 1]).toBeCloseTo(-13, 3);
  });

  it("returns idleDb when rmsEnvelope is empty", () => {
    const db = computeDuckedBgmDb({
      frame: 30,
      fps: 60,
      rmsEnvelope: { hopMs: 50, values: [] },
    });
    expect(db).toBeCloseTo(-13, 5);
  });
});

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function assertValidPcm16Mono24kWav(
  bytes: Uint8Array,
  expectedDurationSec: number,
): void {
  expect(bytes.byteLength).toBeGreaterThan(44);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  expect(readAscii(bytes, 0, 4)).toBe("RIFF");
  expect(view.getUint32(4, true)).toBe(bytes.byteLength - 8);
  expect(readAscii(bytes, 8, 4)).toBe("WAVE");
  expect(readAscii(bytes, 12, 4)).toBe("fmt ");
  expect(view.getUint32(16, true)).toBe(16);
  expect(view.getUint16(20, true)).toBe(1);
  expect(view.getUint16(22, true)).toBe(1);
  expect(view.getUint32(24, true)).toBe(BUNDLED_AUDIO_SAMPLE_RATE);
  expect(view.getUint32(28, true)).toBe(BUNDLED_AUDIO_SAMPLE_RATE * 2);
  expect(view.getUint16(32, true)).toBe(2);
  expect(view.getUint16(34, true)).toBe(16);
  expect(readAscii(bytes, 36, 4)).toBe("data");

  const dataBytes = view.getUint32(40, true);
  expect(dataBytes).toBe(bytes.byteLength - 44);
  const expectedSamples = Math.round(
    expectedDurationSec * BUNDLED_AUDIO_SAMPLE_RATE,
  );
  expect(dataBytes).toBe(expectedSamples * 2);

  let peak = 0;
  for (let i = 44; i < bytes.byteLength; i += 2) {
    const sample = view.getInt16(i, true);
    peak = Math.max(peak, Math.abs(sample));
  }
  expect(peak).toBeGreaterThan(100);
}

describe("Offline deterministic WAV synthesis & data URIs", () => {
  it.each(["whoosh", "tactile", "glass", "chapter"] as SfxKind[])(
    "synthesizes valid 24kHz mono 16-bit PCM WAV and data URI for %s",
    (kind) => {
      const bytes1 = synthesizeSfxWavBytes(kind);
      const bytes2 = synthesizeSfxWavBytes(kind);
      expect(bytes1).toEqual(bytes2);
      assertValidPcm16Mono24kWav(bytes1, SFX_DURATION_SEC[kind]);

      const uri = bundledSfxDataUri(kind);
      expect(uri.startsWith("data:audio/wav;base64,")).toBe(true);
      const decoded = Buffer.from(
        uri.slice("data:audio/wav;base64,".length),
        "base64",
      );
      expect(new Uint8Array(decoded)).toEqual(bytes1);
    },
  );

  it("synthesizes valid 16s loopable ambient BGM WAV and data URI", () => {
    const bytes = synthesizeAmbientBgmWavBytes();
    assertValidPcm16Mono24kWav(bytes, AMBIENT_BGM_DURATION_SEC);

    const uri = bundledAmbientBgmDataUri();
    expect(uri.startsWith("data:audio/wav;base64,")).toBe(true);
    const decoded = Buffer.from(
      uri.slice("data:audio/wav;base64,".length),
      "base64",
    );
    expect(new Uint8Array(decoded)).toEqual(bytes);
  });
});

describe("Asset URL resolution", () => {
  it("passes through external/data/blob URIs and resolves mapped or base URLs", () => {
    expect(resolveAssetUrl("data:image/png;base64,AA==", {})).toBe(
      "data:image/png;base64,AA==",
    );
    expect(resolveAssetUrl("http://127.0.0.1:9000/a.wav", {})).toBe(
      "http://127.0.0.1:9000/a.wav",
    );
    expect(
      resolveAssetUrl("./assets/hero.png", {
        assetMap: { "assets/hero.png": "http://127.0.0.1:5000/hero.png" },
      }),
    ).toBe("http://127.0.0.1:5000/hero.png");
    expect(
      resolveAssetUrl("audio/voiceover.wav", {
        assetBaseUrl: "http://127.0.0.1:5000/ep/1/",
      }),
    ).toBe("http://127.0.0.1:5000/ep/1/audio/voiceover.wav");
  });
});
