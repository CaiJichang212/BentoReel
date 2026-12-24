import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Internals } from "remotion";
import type {
  CoverProps,
  EpisodeConfig,
  Storyboard,
  TimelineData,
} from "../src/index.js";

export function createValidStoryboard(
  overrides: Partial<Storyboard> = {},
): Storyboard {
  return {
    schemaVersion: "3.0",
    episodeId: "2026-12-21-test-episode",
    title: "为什么 Agent Harness 决定系统上限",
    subtitle: "从第一性原理拆解约束与边界",
    thesis: "模型能力决定单步上限，Harness 决定系统可靠收敛的边界。",
    cognitiveQuestions: {
      surfaceMyth: "人们以为模型越强就越不需要外围脚手架。",
      underlyingConstraint: "长程任务的误差会随步骤指数级累积。",
      secondOrderBoundary: "过度约束的 Harness 会在强模型时代退化为延迟税。",
    },
    arc: "A",
    fps: 60,
    targetDurationSec: 240,
    chapters: [
      {
        id: "ch01-surface-myth",
        title: "表象误区",
        tone: "dark",
        visualMetaphor: "单步高精度与多步误差雪崩的对照",
        durationHintSec: 4,
        transition: "fade",
        beats: [
          {
            id: "ch01-b01",
            spokenText: "很多人觉得模型变强后外围框架就多余了",
            screenText: "模型变强后，外围框架真的多余了吗？",
            anchorWords: ["模型", "多余"],
            emphasis: "kinetic",
            sfxKind: "whoosh",
            cameraCue: { mode: "focus", target: "hero", zoom: 1.25 },
          },
        ],
      },
      {
        id: "ch02-constraint",
        title: "底层约束",
        tone: "light",
        visualMetaphor: "因果回路与状态机收敛",
        durationHintSec: 4,
        transition: "optical-cut",
        beats: [
          {
            id: "ch02-b01",
            spokenText: "真实瓶颈在于状态验证与反馈回路",
            screenText: "真实瓶颈：状态验证与反馈回路",
            anchorWords: ["状态验证", "反馈回路"],
            emphasis: "callout",
            sfxKind: "tactile",
          },
        ],
      },
      {
        id: "ch03-boundary",
        title: "二阶边界",
        tone: "dark",
        visualMetaphor: "收益与退化拐点曲线",
        durationHintSec: 4,
        transition: "slide",
        beats: [
          {
            id: "ch03-b01",
            spokenText: "好的框架提供验证而不是替模型做决定",
            screenText: "好的框架提供验证，而非替模型做决定",
            anchorWords: ["验证"],
            sfxKind: "chapter",
          },
        ],
      },
    ],
    ...overrides,
  };
}

export function createValidTimeline(
  overrides: Partial<TimelineData> = {},
): TimelineData {
  const rmsValues = new Array<number>(240).fill(0).map((_, idx) => {
    const ms = idx * 50;
    if (
      ms < 500 ||
      (ms >= 3800 && ms < 4300) ||
      (ms >= 7800 && ms < 8400) ||
      ms >= 11000
    ) {
      return 0.005;
    }
    return 0.19;
  });

  return {
    schemaVersion: "3.0",
    episodeId: "2026-12-21-test-episode",
    fps: 60,
    sampleRate: 24000,
    durationMs: 12000,
    totalFrames: 720,
    audioFile: "audio/voiceover.wav",
    driver: "external-wav",
    words: [
      {
        text: "模型",
        startMs: 500,
        endMs: 900,
        startFrame: 30,
        endFrame: 54,
        chapterId: "ch01-surface-myth",
        beatId: "ch01-b01",
      },
      {
        text: "多余",
        startMs: 1500,
        endMs: 2000,
        startFrame: 90,
        endFrame: 120,
        chapterId: "ch01-surface-myth",
        beatId: "ch01-b01",
      },
      {
        text: "状态验证",
        startMs: 4500,
        endMs: 5200,
        startFrame: 270,
        endFrame: 312,
        chapterId: "ch02-constraint",
        beatId: "ch02-b01",
      },
      {
        text: "反馈回路",
        startMs: 5500,
        endMs: 6300,
        startFrame: 330,
        endFrame: 378,
        chapterId: "ch02-constraint",
        beatId: "ch02-b01",
      },
      {
        text: "验证",
        startMs: 9000,
        endMs: 9600,
        startFrame: 540,
        endFrame: 576,
        chapterId: "ch03-boundary",
        beatId: "ch03-b01",
      },
    ],
    beats: [
      {
        id: "ch01-b01",
        chapterId: "ch01-surface-myth",
        spokenText: "很多人觉得模型变强后外围框架就多余了",
        screenText: "模型变强后，外围框架真的多余了吗？",
        startMs: 0,
        endMs: 3999,
        startFrame: 0,
        endFrame: 239,
      },
      {
        id: "ch02-b01",
        chapterId: "ch02-constraint",
        spokenText: "真实瓶颈在于状态验证与反馈回路",
        screenText: "真实瓶颈：状态验证与反馈回路",
        startMs: 4000,
        endMs: 7999,
        startFrame: 240,
        endFrame: 479,
      },
      {
        id: "ch03-b01",
        chapterId: "ch03-boundary",
        spokenText: "好的框架提供验证而不是替模型做决定",
        screenText: "好的框架提供验证，而非替模型做决定",
        startMs: 8000,
        endMs: 12000,
        startFrame: 480,
        endFrame: 720,
      },
    ],
    chapters: [
      {
        id: "ch01-surface-myth",
        title: "表象误区",
        tone: "dark",
        startMs: 0,
        endMs: 4000,
        startFrame: 0,
        endFrame: 240,
        mmss: "00:00",
      },
      {
        id: "ch02-constraint",
        title: "底层约束",
        tone: "light",
        startMs: 4000,
        endMs: 8000,
        startFrame: 240,
        endFrame: 480,
        mmss: "00:04",
      },
      {
        id: "ch03-boundary",
        title: "二阶边界",
        tone: "dark",
        startMs: 8000,
        endMs: 12000,
        startFrame: 480,
        endFrame: 720,
        mmss: "00:08",
      },
    ],
    anchors: {
      "ch01-surface-myth:模型": {
        key: "ch01-surface-myth:模型",
        word: "模型",
        chapterId: "ch01-surface-myth",
        beatId: "ch01-b01",
        startMs: 500,
        endMs: 900,
        startFrame: 30,
        endFrame: 54,
      },
      "ch01-surface-myth:多余": {
        key: "ch01-surface-myth:多余",
        word: "多余",
        chapterId: "ch01-surface-myth",
        beatId: "ch01-b01",
        startMs: 1500,
        endMs: 2000,
        startFrame: 90,
        endFrame: 120,
      },
      "ch02-constraint:状态验证": {
        key: "ch02-constraint:状态验证",
        word: "状态验证",
        chapterId: "ch02-constraint",
        beatId: "ch02-b01",
        startMs: 4500,
        endMs: 5200,
        startFrame: 270,
        endFrame: 312,
      },
      "ch02-constraint:反馈回路": {
        key: "ch02-constraint:反馈回路",
        word: "反馈回路",
        chapterId: "ch02-constraint",
        beatId: "ch02-b01",
        startMs: 5500,
        endMs: 6300,
        startFrame: 330,
        endFrame: 378,
      },
      "ch03-boundary:验证": {
        key: "ch03-boundary:验证",
        word: "验证",
        chapterId: "ch03-boundary",
        beatId: "ch03-b01",
        startMs: 9000,
        endMs: 9600,
        startFrame: 540,
        endFrame: 576,
      },
      "exact-global-hero": {
        key: "exact-global-hero",
        word: "验证",
        chapterId: "ch03-boundary",
        beatId: "ch03-b01",
        startMs: 9000,
        endMs: 9600,
        startFrame: 540,
        endFrame: 576,
      },
    },
    rmsEnvelope: {
      hopMs: 50,
      values: rmsValues,
    },
    bilibiliTimestamps: [
      "00:00 表象误区",
      "00:04 底层约束",
      "00:08 二阶边界",
    ],
    ...overrides,
  };
}

export function createValidCoverProps(
  overrides: Partial<CoverProps> = {},
): CoverProps {
  return {
    categoryPill: "FIRST PRINCIPLES · AI SYSTEMS",
    headlineLine1: "模型越来越强",
    headlineLine2: "Harness 是进步还是退化？",
    highlightToken: "Harness",
    focalCard: {
      title: "长程任务收敛率",
      metric: "3.4×",
      subtitle: "验证回路取代硬编码脚本",
    },
    tone: "dark",
    showSafeAreaOverlay: false,
    ...overrides,
  };
}

export function createValidEpisodeConfig(
  overrides: Partial<EpisodeConfig> = {},
): EpisodeConfig {
  return {
    bgm: {
      enabled: true,
      activeDb: -24,
      idleDb: -13,
      attackFrames: 8,
      releaseFrames: 18,
    },
    transitions: {
      defaultDurationFrames: 18,
    },
    showProgressRail: true,
    showSubtitleBar: true,
    ...overrides,
  };
}

export type RemotionSsrOptions = {
  id?: string;
  frame?: number;
  fps?: number;
  width?: number;
  height?: number;
  durationInFrames?: number;
};

export function renderInRemotionSsr(
  element: React.ReactElement,
  options: RemotionSsrOptions = {},
): string {
  const {
    id = "SsrTestComposition",
    frame = 0,
    fps = 60,
    width = 1920,
    height = 1080,
    durationInFrames = 720,
  } = options;

  const {
    CompositionManagerProvider,
    RemotionRootContexts,
    CanUseRemotionHooksProvider,
  } = Internals;

  const Host: React.FC = () => element;
  const composition = {
    id,
    width,
    height,
    fps,
    durationInFrames,
    component: Host,
    defaultProps: {},
    props: {},
    nonce: 0,
    calculateMetadata: undefined,
    defaultCodec: undefined,
    defaultOutName: undefined,
    defaultVideoImageFormat: undefined,
    defaultPixelFormat: undefined,
    defaultProResProfile: undefined,
    defaultSampleRate: undefined,
  };

  return renderToStaticMarkup(
    <CompositionManagerProvider
      initialCompositions={[composition as never]}
      initialCanvasContent={{ type: "composition", compositionId: id }}
      onlyRenderComposition={id}
      currentCompositionMetadata={null}
    >
      <RemotionRootContexts
        numberOfAudioTags={0}
        logLevel="error"
        audioLatencyHint="interactive"
        previewSampleRate={48000}
        videoEnabled={true}
        audioEnabled={true}
        frameState={{ [id]: frame }}
        audioContextMode="suspend-when-idle"
      >
        <CanUseRemotionHooksProvider>{element}</CanUseRemotionHooksProvider>
      </RemotionRootContexts>
    </CompositionManagerProvider>,
  );
}
