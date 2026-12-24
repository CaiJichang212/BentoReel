import { describe, expect, it } from "vitest";
import {
  CoverPropsSchema,
  EpisodeConfigSchema,
  StoryboardSchema,
  TimelineSchema,
} from "../src/index.js";
import {
  createValidCoverProps,
  createValidEpisodeConfig,
  createValidStoryboard,
  createValidTimeline,
} from "./fixtures.js";

describe("StoryboardSchema", () => {
  it("accepts a valid v3.0 storyboard and defaults fps to 60", () => {
    const valid = createValidStoryboard();
    expect(StoryboardSchema.parse(valid)).toEqual(valid);

    const { fps: _omitted, ...withoutFps } = valid;
    const parsed = StoryboardSchema.parse(withoutFps);
    expect(parsed.fps).toBe(60);
  });

  it.each(["A", "B", "C"] as const)("accepts valid narrative arc %s", (arc) => {
    const sb = createValidStoryboard({ arc });
    expect(StoryboardSchema.parse(sb).arc).toBe(arc);
  });

  it("accepts 30 fps", () => {
    const sb = createValidStoryboard({ fps: 30 });
    expect(StoryboardSchema.parse(sb).fps).toBe(30);
  });

  it.each([
    {
      name: "empty chapters array",
      mutate: (sb: Record<string, unknown>) => ({ ...sb, chapters: [] }),
    },
    {
      name: "chapter with empty beats array",
      mutate: (sb: Record<string, unknown>) => {
        const base = createValidStoryboard();
        return {
          ...sb,
          chapters: [{ ...base.chapters[0], beats: [] }],
        };
      },
    },
    {
      name: "missing thesis",
      mutate: (sb: Record<string, unknown>) => {
        const { thesis: _t, ...rest } = sb;
        return rest;
      },
    },
    {
      name: "empty thesis",
      mutate: (sb: Record<string, unknown>) => ({ ...sb, thesis: "" }),
    },
    {
      name: "missing cognitiveQuestions",
      mutate: (sb: Record<string, unknown>) => {
        const { cognitiveQuestions: _cq, ...rest } = sb;
        return rest;
      },
    },
    {
      name: "missing secondOrderBoundary inside cognitiveQuestions",
      mutate: (sb: Record<string, unknown>) => ({
        ...sb,
        cognitiveQuestions: {
          surfaceMyth: "myth",
          underlyingConstraint: "constraint",
        },
      }),
    },
    {
      name: "invalid arc",
      mutate: (sb: Record<string, unknown>) => ({ ...sb, arc: "D" }),
    },
    {
      name: "bad fps (24)",
      mutate: (sb: Record<string, unknown>) => ({ ...sb, fps: 24 }),
    },
    {
      name: "bad fps (120)",
      mutate: (sb: Record<string, unknown>) => ({ ...sb, fps: 120 }),
    },
    {
      name: "wrong schemaVersion",
      mutate: (sb: Record<string, unknown>) => ({ ...sb, schemaVersion: "2.3" }),
    },
    {
      name: "non-positive targetDurationSec",
      mutate: (sb: Record<string, unknown>) => ({ ...sb, targetDurationSec: 0 }),
    },
  ])("rejects $name", ({ mutate }) => {
    const invalid = mutate(createValidStoryboard() as unknown as Record<string, unknown>);
    const res = StoryboardSchema.safeParse(invalid);
    expect(res.success).toBe(false);
  });
});

describe("TimelineSchema", () => {
  it("accepts a valid v3.0 timeline payload", () => {
    const valid = createValidTimeline();
    expect(TimelineSchema.parse(valid)).toEqual(valid);
  });

  it.each([
    {
      name: "wrong schemaVersion",
      mutate: (tl: Record<string, unknown>) => ({ ...tl, schemaVersion: "2.0" }),
    },
    {
      name: "zero totalFrames",
      mutate: (tl: Record<string, unknown>) => ({ ...tl, totalFrames: 0 }),
    },
    {
      name: "non-positive fps",
      mutate: (tl: Record<string, unknown>) => ({ ...tl, fps: -30 }),
    },
    {
      name: "invalid tts driver",
      mutate: (tl: Record<string, unknown>) => ({ ...tl, driver: "azure-raw" }),
    },
    {
      name: "invalid chapter mmss format",
      mutate: (tl: Record<string, unknown>) => {
        const base = createValidTimeline();
        return {
          ...tl,
          chapters: [{ ...base.chapters[0], mmss: "0:0" }],
        };
      },
    },
    {
      name: "rmsEnvelope value > 1",
      mutate: (tl: Record<string, unknown>) => ({
        ...tl,
        rmsEnvelope: { hopMs: 50, values: [0.2, 1.5] },
      }),
    },
  ])("rejects $name", ({ mutate }) => {
    const invalid = mutate(createValidTimeline() as unknown as Record<string, unknown>);
    expect(TimelineSchema.safeParse(invalid).success).toBe(false);
  });
});

describe("CoverPropsSchema", () => {
  it("accepts valid full and minimal cover payloads", () => {
    const full = createValidCoverProps();
    expect(CoverPropsSchema.parse(full)).toEqual(full);

    const minimal = {
      categoryPill: "ARC A",
      headlineLine1: "Core Thesis",
    };
    expect(CoverPropsSchema.parse(minimal)).toEqual(minimal);
  });

  it.each([
    {
      name: "empty categoryPill",
      payload: { ...createValidCoverProps(), categoryPill: "" },
    },
    {
      name: "missing headlineLine1",
      payload: { categoryPill: "ARC A" },
    },
    {
      name: "invalid tone",
      payload: { ...createValidCoverProps(), tone: "sepia" },
    },
    {
      name: "focalCard with empty title",
      payload: { ...createValidCoverProps(), focalCard: { title: "" } },
    },
  ])("rejects $name", ({ payload }) => {
    expect(CoverPropsSchema.safeParse(payload).success).toBe(false);
  });
});

describe("EpisodeConfigSchema", () => {
  it("accepts valid empty, partial, and full episode configs", () => {
    expect(EpisodeConfigSchema.parse({})).toEqual({});
    const full = createValidEpisodeConfig({
      bgm: {
        enabled: true,
        src: "assets/ambient.wav",
        activeDb: -24,
        idleDb: -13,
        attackFrames: 8,
        releaseFrames: 18,
      },
      fonts: {
        sans: "/fonts/sans.woff2",
        mono: "/fonts/mono.woff2",
      },
    });
    expect(EpisodeConfigSchema.parse(full)).toEqual(full);
  });

  it.each([
    {
      name: "negative bgm attackFrames",
      payload: { bgm: { attackFrames: -1 } },
    },
    {
      name: "fractional transition defaultDurationFrames",
      payload: { transitions: { defaultDurationFrames: 12.5 } },
    },
    {
      name: "non-boolean showSubtitleBar",
      payload: { showSubtitleBar: "yes" },
    },
  ])("rejects $name", ({ payload }) => {
    expect(EpisodeConfigSchema.safeParse(payload).success).toBe(false);
  });
});
