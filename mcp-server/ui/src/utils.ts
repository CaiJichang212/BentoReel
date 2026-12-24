import type {
  CoverProps,
  Storyboard,
  TimelineAnchor,
  TimelineChapter,
  TimelineData,
} from "@bentoreel/engine";
import type { FrameAnnotation, LoadedEpisodeState } from "./types";

export function formatMmssFromFrame(frame: number, fps: number): string {
  const safeFps = Math.max(1, fps);
  const totalSec = Math.max(0, Math.floor(frame / safeFps));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function scaleTimelineForPreviewFps(
  timeline: TimelineData,
  previewFps: 30 | 60,
): TimelineData {
  const nativeFps = Math.max(1, timeline.fps || 60);
  if (previewFps === nativeFps) {
    return timeline;
  }

  const ratio = previewFps / nativeFps;
  const totalFrames = Math.max(1, Math.round(timeline.totalFrames * ratio));
  const scaleFrame = (f: number): number =>
    Math.max(0, Math.min(totalFrames, Math.round(f * ratio)));

  const scaledAnchors: Record<string, TimelineAnchor> = {};
  for (const [key, anchor] of Object.entries(timeline.anchors)) {
    scaledAnchors[key] = {
      ...anchor,
      startFrame: scaleFrame(anchor.startFrame),
      endFrame: scaleFrame(anchor.endFrame),
    };
  }

  return {
    ...timeline,
    fps: previewFps,
    totalFrames,
    chapters: timeline.chapters.map((ch) => ({
      ...ch,
      startFrame: scaleFrame(ch.startFrame),
      endFrame: Math.max(scaleFrame(ch.startFrame) + 1, scaleFrame(ch.endFrame)),
    })),
    beats: timeline.beats.map((b) => ({
      ...b,
      startFrame: scaleFrame(b.startFrame),
      endFrame: Math.max(scaleFrame(b.startFrame) + 1, scaleFrame(b.endFrame)),
    })),
    words: timeline.words.map((w) => ({
      ...w,
      startFrame: scaleFrame(w.startFrame),
      endFrame: Math.max(scaleFrame(w.startFrame), scaleFrame(w.endFrame)),
    })),
    anchors: scaledAnchors,
  };
}

export function findActiveChapter(
  timeline: TimelineData | null | undefined,
  nativeFrame: number,
): TimelineChapter | null {
  if (!timeline || timeline.chapters.length === 0) return null;
  for (let i = timeline.chapters.length - 1; i >= 0; i--) {
    const ch = timeline.chapters[i];
    if (nativeFrame >= ch.startFrame) {
      return ch;
    }
  }
  return timeline.chapters[0];
}

export function resolveActiveSceneFile(
  chapter: TimelineChapter | null,
  storyboard: Storyboard | null | undefined,
): string | undefined {
  if (!chapter) return undefined;
  const sbMatch = storyboard?.chapters.find((c) => c.id === chapter.id);
  const id = sbMatch?.id ?? chapter.id;
  return `scenes/${id}.tsx`;
}

export function resolveEffectiveCoverProps(
  storyboard: Storyboard,
  coverConfig: CoverProps | null,
): CoverProps {
  if (coverConfig) {
    return coverConfig;
  }
  return {
    categoryPill: `ARC ${storyboard.arc}`,
    headlineLine1: storyboard.title,
    headlineLine2: storyboard.subtitle,
    tone: storyboard.chapters[0]?.tone ?? "dark",
  };
}

export function formatAnnotationsContextText(params: {
  episodeId: string;
  episodeDir: string;
  annotations: FrameAnnotation[];
}): string {
  const { episodeId, episodeDir, annotations } = params;
  if (annotations.length === 0) {
    return `BentoReel Episode: ${episodeId} (${episodeDir})\nNo director frame annotations recorded yet.`;
  }

  const lines = [
    `# BentoReel Director Frame Annotations (${episodeId})`,
    `Episode Dir: ${episodeDir}`,
    `Total Notes: ${annotations.length}`,
    "",
    ...annotations.map((ann, idx) => {
      const scene = ann.activeSceneFile ?? "scenes/unknown.tsx";
      const ch = ann.chapterId ? ` · chapter=${ann.chapterId}` : "";
      return `${idx + 1}. [${ann.mmss} | frame ${ann.frame} | ${scene}${ch}] ${ann.note}`;
    }),
  ];
  return lines.join("\n");
}

export function formatRevisionPromptText(params: {
  episodeId: string;
  episodeDir: string;
  currentFrame: number;
  mmss: string;
  activeSceneFile?: string;
  annotations: FrameAnnotation[];
}): string {
  const {
    episodeId,
    episodeDir,
    currentFrame,
    mmss,
    activeSceneFile,
    annotations,
  } = params;

  const header = [
    `Please revise BentoReel episode "${episodeId}" (${episodeDir}).`,
    `Current inspection cursor: frame ${currentFrame} (${mmss})${activeSceneFile ? `, active scene: ${activeSceneFile}` : ""}.`,
  ];

  if (annotations.length === 0) {
    return `${header.join("\n")}\n\nPlease inspect and refine the scene at ${activeSceneFile ?? "this frame"} (${mmss}, frame ${currentFrame}).`;
  }

  const noteLines = annotations.map((ann, idx) => {
    const scene = ann.activeSceneFile ?? activeSceneFile ?? "scenes/unknown.tsx";
    const ch = ann.chapterId ? ` (${ann.chapterId})` : "";
    return `${idx + 1}. [${ann.mmss} | frame ${ann.frame} | ${scene}${ch}]: ${ann.note}`;
  });

  return [
    ...header,
    "",
    "Accumulated frame director notes to address:",
    ...noteLines,
    "",
    "After updating the affected scene TSX / storyboard files, re-run bentoreel_inspect_frames and refresh the player.",
  ].join("\n");
}

export function createMockEpisodeState(): LoadedEpisodeState {
  const fps = 60;
  const totalFrames = 600;
  const storyboard: Storyboard = {
    schemaVersion: "3.0",
    episodeId: "2026-12-21-preview-demo",
    title: "BentoReel v3.0 Studio Preview",
    subtitle: "Interactive Remotion Sidebar Player",
    thesis: "Deterministic scene composition paired with frame-accurate director annotations.",
    cognitiveQuestions: {
      surfaceMyth: "Standalone preview without MCP host cannot inspect scenes.",
      underlyingConstraint: "Player runs inside isolated iframe CSP and still renders cleanly offline.",
      secondOrderBoundary: "Mock preview uses synthetic timeline without host RPC.",
    },
    arc: "A",
    fps: 60,
    targetDurationSec: 10,
    chapters: [
      {
        id: "ch01-surface-myth",
        title: "01 · 表象迷思",
        tone: "dark",
        visualMetaphor: "Architectural grid stage",
        durationHintSec: 5,
        transition: "fade",
        beats: [
          {
            id: "ch01-b01",
            spokenText: "这是本地预览模式的演示分镜。",
            screenText: "BentoReel v3.0 · 确定性分镜舞台",
            anchorWords: ["演示分镜"],
            emphasis: "kinetic",
          },
        ],
      },
      {
        id: "ch02-constraint",
        title: "02 · 底层约束",
        tone: "light",
        visualMetaphor: "Warm cream editorial paper grid",
        durationHintSec: 5,
        transition: "slide",
        beats: [
          {
            id: "ch02-b01",
            spokenText: "暗亮交替章节与字词时间轴对齐。",
            screenText: "双态视觉节奏 · 帧级导演批注",
            anchorWords: ["时间轴"],
            emphasis: "callout",
          },
        ],
      },
    ],
  };

  const timeline: TimelineData = {
    schemaVersion: "3.0",
    episodeId: storyboard.episodeId,
    fps,
    sampleRate: 24000,
    durationMs: 10000,
    totalFrames,
    audioFile: "",
    driver: "external-wav",
    words: [
      {
        text: "BentoReel",
        startMs: 0,
        endMs: 1500,
        startFrame: 0,
        endFrame: 90,
        chapterId: "ch01-surface-myth",
        beatId: "ch01-b01",
      },
      {
        text: "演示分镜",
        startMs: 1500,
        endMs: 4500,
        startFrame: 90,
        endFrame: 270,
        chapterId: "ch01-surface-myth",
        beatId: "ch01-b01",
      },
      {
        text: "时间轴",
        startMs: 5200,
        endMs: 9000,
        startFrame: 312,
        endFrame: 540,
        chapterId: "ch02-constraint",
        beatId: "ch02-b01",
      },
    ],
    beats: [
      {
        id: "ch01-b01",
        chapterId: "ch01-surface-myth",
        spokenText: "这是本地预览模式的演示分镜。",
        screenText: "BentoReel v3.0 · 确定性分镜舞台",
        startMs: 0,
        endMs: 5000,
        startFrame: 0,
        endFrame: 300,
      },
      {
        id: "ch02-b01",
        chapterId: "ch02-constraint",
        spokenText: "暗亮交替章节与字词时间轴对齐。",
        screenText: "双态视觉节奏 · 帧级导演批注",
        startMs: 5000,
        endMs: 10000,
        startFrame: 300,
        endFrame: 600,
      },
    ],
    chapters: [
      {
        id: "ch01-surface-myth",
        title: "01 · 表象迷思",
        tone: "dark",
        startMs: 0,
        endMs: 5000,
        startFrame: 0,
        endFrame: 300,
        mmss: "00:00",
      },
      {
        id: "ch02-constraint",
        title: "02 · 底层约束",
        tone: "light",
        startMs: 5000,
        endMs: 10000,
        startFrame: 300,
        endFrame: 600,
        mmss: "00:05",
      },
    ],
    anchors: {},
    rmsEnvelope: { hopMs: 50, values: [] },
    bilibiliTimestamps: ["00:00 01 · 表象迷思", "00:05 02 · 底层约束"],
  };

  return {
    episodeDir: "/mock/episodes/2026-12-21-preview-demo",
    episodeId: storyboard.episodeId,
    bundleRevision: "mock-rev",
    bundleUrl: "",
    assetBaseUrl: "",
    storyboard,
    timeline,
    coverConfig: {
      categoryPill: "ARC A · PREVIEW",
      headlineLine1: "BentoReel v3.0",
      headlineLine2: "Sidebar Player Preview",
      highlightToken: "BentoReel",
      focalCard: {
        metric: "60fps",
        title: "Deterministic Stage",
        subtitle: "Zero eval · Loopback ESM",
      },
      tone: "dark",
    },
    episodeConfig: null,
    scenes: {},
  };
}
