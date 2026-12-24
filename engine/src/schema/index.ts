import { z } from "zod";

export const NarrativeArcSchema = z.enum(["A", "B", "C"]);
export type NarrativeArc = z.infer<typeof NarrativeArcSchema>;

export const ToneModeSchema = z.enum(["dark", "light"]);
export type ToneMode = z.infer<typeof ToneModeSchema>;

export const SfxKindSchema = z.enum(["whoosh", "tactile", "glass", "chapter"]);
export type SfxKind = z.infer<typeof SfxKindSchema>;

export const CameraCueSchema = z.object({
  mode: z.enum(["wide", "focus", "pan"]),
  target: z.string().optional(),
  zoom: z.number().positive().optional(),
});
export type CameraCue = z.infer<typeof CameraCueSchema>;

export const StoryboardBeatSchema = z.object({
  id: z.string().min(1),
  spokenText: z.string().min(1),
  screenText: z.string().min(1),
  anchorWords: z.array(z.string()),
  emphasis: z.enum(["normal", "kinetic", "callout"]).optional(),
  sfxKind: SfxKindSchema.optional(),
  cameraCue: CameraCueSchema.optional(),
});
export type StoryboardBeat = z.infer<typeof StoryboardBeatSchema>;

export const ChapterTransitionSchema = z.enum([
  "fade",
  "slide",
  "wipe",
  "optical-cut",
]);
export type ChapterTransition = z.infer<typeof ChapterTransitionSchema>;

export const StoryboardChapterSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  tone: ToneModeSchema,
  visualMetaphor: z.string().min(1),
  sceneComponent: z.string().min(1).optional(),
  durationHintSec: z.number().positive(),
  transition: ChapterTransitionSchema.optional(),
  beats: z.array(StoryboardBeatSchema).min(1),
});
export type StoryboardChapter = z.infer<typeof StoryboardChapterSchema>;

export const CognitiveQuestionsSchema = z.object({
  surfaceMyth: z.string().min(1),
  underlyingConstraint: z.string().min(1),
  secondOrderBoundary: z.string().min(1),
});
export type CognitiveQuestions = z.infer<typeof CognitiveQuestionsSchema>;

export const StoryboardSchema = z.object({
  schemaVersion: z.literal("3.0"),
  episodeId: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  thesis: z.string().min(1),
  cognitiveQuestions: CognitiveQuestionsSchema,
  arc: NarrativeArcSchema,
  fps: z.union([z.literal(60), z.literal(30)]).default(60),
  targetDurationSec: z.number().positive(),
  chapters: z.array(StoryboardChapterSchema).min(1),
});
export type Storyboard = z.infer<typeof StoryboardSchema>;

export const TimelineWordSchema = z.object({
  text: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().nonnegative(),
  chapterId: z.string().min(1),
  beatId: z.string().min(1),
});
export type TimelineWord = z.infer<typeof TimelineWordSchema>;

export const TimelineBeatSchema = z.object({
  id: z.string().min(1),
  chapterId: z.string().min(1),
  spokenText: z.string(),
  screenText: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().nonnegative(),
});
export type TimelineBeat = z.infer<typeof TimelineBeatSchema>;

export const TimelineChapterSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  tone: ToneModeSchema,
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().nonnegative(),
  mmss: z.string().regex(/^\d{2,}:\d{2}$/),
});
export type TimelineChapter = z.infer<typeof TimelineChapterSchema>;

export const TimelineAnchorSchema = z.object({
  key: z.string().min(1),
  word: z.string().min(1),
  chapterId: z.string().min(1),
  beatId: z.string().min(1),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().nonnegative(),
});
export type TimelineAnchor = z.infer<typeof TimelineAnchorSchema>;

export const TtsDriverSchema = z.enum([
  "volcengine-doubao",
  "google-gemini",
  "edge-tts",
  "external-wav",
]);
export type TtsDriver = z.infer<typeof TtsDriverSchema>;

export const RmsEnvelopeSchema = z.object({
  hopMs: z.number().positive(),
  values: z.array(z.number().min(0).max(1)),
});
export type RmsEnvelope = z.infer<typeof RmsEnvelopeSchema>;

export const TimelineSchema = z.object({
  schemaVersion: z.literal("3.0"),
  episodeId: z.string().min(1),
  fps: z.number().positive(),
  sampleRate: z.number().int().positive(),
  durationMs: z.number().nonnegative(),
  totalFrames: z.number().int().positive(),
  audioFile: z.string().min(1),
  driver: TtsDriverSchema,
  words: z.array(TimelineWordSchema),
  beats: z.array(TimelineBeatSchema),
  chapters: z.array(TimelineChapterSchema),
  anchors: z.record(z.string(), TimelineAnchorSchema),
  rmsEnvelope: RmsEnvelopeSchema,
  bilibiliTimestamps: z.array(z.string()),
});
export type TimelineData = z.infer<typeof TimelineSchema>;

export type SceneProps = {
  chapter: TimelineChapter;
  storyboardChapter: StoryboardChapter;
  timeline: TimelineData;
  tone: ToneMode;
};

export const CoverFocalCardSchema = z.object({
  title: z.string().min(1),
  metric: z.string().optional(),
  subtitle: z.string().optional(),
});
export type CoverFocalCard = z.infer<typeof CoverFocalCardSchema>;

export const CoverPropsSchema = z.object({
  backgroundImageSrc: z.string().optional(),
  categoryPill: z.string().min(1),
  headlineLine1: z.string().min(1),
  headlineLine2: z.string().optional(),
  highlightToken: z.string().optional(),
  focalCard: CoverFocalCardSchema.optional(),
  tone: ToneModeSchema.optional(),
  showSafeAreaOverlay: z.boolean().optional(),
});

// Explicit `type` alias required for Remotion <Still<CoverProps>> type safety
export type CoverProps = {
  backgroundImageSrc?: string;
  categoryPill: string;
  headlineLine1: string;
  headlineLine2?: string;
  highlightToken?: string;
  focalCard?: {
    title: string;
    metric?: string;
    subtitle?: string;
  };
  tone?: ToneMode;
  showSafeAreaOverlay?: boolean;
};

export const EpisodeConfigSchema = z.object({
  bgm: z
    .object({
      enabled: z.boolean().optional(),
      src: z.string().optional(),
      activeDb: z.number().optional(),
      idleDb: z.number().optional(),
      attackFrames: z.number().int().nonnegative().optional(),
      releaseFrames: z.number().int().nonnegative().optional(),
    })
    .optional(),
  transitions: z
    .object({
      defaultDurationFrames: z.number().int().nonnegative().optional(),
    })
    .optional(),
  fonts: z
    .object({
      sans: z.string().optional(),
      mono: z.string().optional(),
    })
    .optional(),
  showProgressRail: z.boolean().optional(),
  showSubtitleBar: z.boolean().optional(),
});
export type EpisodeConfig = z.infer<typeof EpisodeConfigSchema>;
