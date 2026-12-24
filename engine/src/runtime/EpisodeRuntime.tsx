import React from "react";
import { Audio } from "@remotion/media";
import {
  Composition,
  Still,
  registerRoot,
  type CalculateMetadataFunction,
} from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import {
  AssetProvider,
  ChapterTimingProvider,
  TimelineProvider,
  useAssetUrl,
} from "../audio/index.js";
import { AutoDuckedBgm } from "../audio/components.js";
import { BilibiliCover16x9, BilibiliCover4x3 } from "../covers/index.js";
import {
  ChapterProgressRail,
  EditorialSubtitleBar,
  KineticTypography,
  StageCanvas,
} from "../primitives/index.js";
import type {
  ChapterTransition,
  CoverProps,
  EpisodeConfig,
  SceneProps,
  Storyboard,
  StoryboardChapter,
  TimelineChapter,
  TimelineData,
} from "../schema/index.js";

export type ChapterSequencePlan = {
  chapterId: string;
  timelineChapter: TimelineChapter;
  storyboardChapter: StoryboardChapter;
  sequenceStartGlobalFrame: number;
  sequenceDurationFrames: number;
  incomingTransition: ChapterTransition;
  incomingOverlapFrames: number;
};

export type EpisodeTransitionLayout = {
  totalFrames: number;
  chapters: ChapterSequencePlan[];
};

export function computeChapterTransitionLayout(
  storyboard: Storyboard,
  timeline: TimelineData,
  defaultTransitionFrames?: number,
): EpisodeTransitionLayout {
  const totalFrames = Math.max(1, timeline.totalFrames);
  const fps = timeline.fps || storyboard.fps || 60;
  const nominalOverlap =
    defaultTransitionFrames ?? (fps >= 45 ? 18 : 10);

  const count = timeline.chapters.length;
  if (count === 0) {
    return { totalFrames, chapters: [] };
  }

  const sbMap = new Map<string, StoryboardChapter>();
  for (const sc of storyboard.chapters) {
    sbMap.set(sc.id, sc);
  }

  const chapterStarts: number[] = [];
  const chapterEnds: number[] = [];
  for (let i = 0; i < count; i++) {
    const start =
      i === 0
        ? 0
        : Math.max(
            chapterStarts[i - 1] + 1,
            Math.min(totalFrames - (count - i), timeline.chapters[i].startFrame),
          );
    chapterStarts.push(start);
  }
  for (let i = 0; i < count; i++) {
    const end = i < count - 1 ? chapterStarts[i + 1] : totalFrames;
    chapterEnds.push(Math.max(chapterStarts[i] + 1, end));
  }

  const baseDurs = chapterStarts.map((s, i) => Math.max(1, chapterEnds[i] - s));

  // Compute overlap t_k between chapter k and k+1
  const overlaps: number[] = [];
  for (let k = 0; k < count - 1; k++) {
    const prevTimelineCh = timeline.chapters[k];
    const prevSb = sbMap.get(prevTimelineCh.id) ?? storyboard.chapters[k];
    const nextSb =
      sbMap.get(timeline.chapters[k + 1].id) ?? storyboard.chapters[k + 1];
    const kind: ChapterTransition =
      prevSb?.transition ?? nextSb?.transition ?? "fade";

    if (kind === "optical-cut" || nominalOverlap <= 0) {
      overlaps.push(0);
    } else {
      const maxSafe = Math.max(
        0,
        Math.min(
          nominalOverlap,
          Math.floor(baseDurs[k] / 3),
          Math.floor(baseDurs[k + 1] / 3),
          chapterStarts[k + 1],
        ),
      );
      overlaps.push(maxSafe);
    }
  }

  const plans: ChapterSequencePlan[] = [];
  for (let i = 0; i < count; i++) {
    const tlCh = timeline.chapters[i];
    const sbCh = sbMap.get(tlCh.id) ?? storyboard.chapters[i] ?? {
      id: tlCh.id,
      title: tlCh.title,
      tone: tlCh.tone,
      visualMetaphor: tlCh.title,
      durationHintSec: Math.max(1, (tlCh.endMs - tlCh.startMs) / 1000),
      beats: [],
    };
    const tPrev = i > 0 ? overlaps[i - 1] : 0;
    const prevSb = i > 0 ? (sbMap.get(timeline.chapters[i - 1].id) ?? storyboard.chapters[i - 1]) : undefined;
    const incomingTransition: ChapterTransition =
      i > 0
        ? (prevSb?.transition ?? sbCh.transition ?? "fade")
        : "optical-cut";

    const sequenceStartGlobalFrame = i === 0 ? 0 : chapterStarts[i] - tPrev;
    const sequenceDurationFrames = baseDurs[i] + tPrev;

    plans.push({
      chapterId: tlCh.id,
      timelineChapter: tlCh,
      storyboardChapter: sbCh,
      sequenceStartGlobalFrame,
      sequenceDurationFrames,
      incomingTransition,
      incomingOverlapFrames: tPrev,
    });
  }

  return { totalFrames, chapters: plans };
}

const DefaultFallbackScene: React.FC<SceneProps> = ({
  chapter,
  storyboardChapter,
  tone,
}) => {
  return (
    <StageCanvas tone={tone}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 120,
          gap: 24,
        }}
      >
        <KineticTypography
          lines={[{ text: chapter.title, weight: 800 }]}
          align="center"
          tone={tone}
          fontSize={64}
        />
        <div style={{ fontSize: 26, opacity: 0.72, textAlign: "center" }}>
          {storyboardChapter.visualMetaphor}
        </div>
      </div>
    </StageCanvas>
  );
};

const VoiceoverAudioTrack: React.FC<{ audioFile: string }> = ({
  audioFile,
}) => {
  const src = useAssetUrl(audioFile);
  if (!src) return null;
  return <Audio src={src} volume={1} />;
};

export type EpisodePlayerCompositionProps = {
  storyboard: Storyboard;
  timeline: TimelineData;
  scenes?: Record<string, React.ComponentType<SceneProps>>;
  episodeConfig?: EpisodeConfig;
  assetBaseUrl?: string;
  assetMap?: Record<string, string>;
};

function renderTransitionNode(
  kind: ChapterTransition,
  durationInFrames: number,
  key: string,
): React.ReactNode {
  if (durationInFrames <= 0 || kind === "optical-cut") {
    return null;
  }
  const timing = linearTiming({ durationInFrames });
  if (kind === "slide") {
    return (
      <TransitionSeries.Transition
        key={key}
        presentation={slide({ direction: "from-right" })}
        timing={timing}
      />
    );
  }
  if (kind === "wipe") {
    return (
      <TransitionSeries.Transition
        key={key}
        presentation={wipe({ direction: "from-right" })}
        timing={timing}
      />
    );
  }
  return (
    <TransitionSeries.Transition
      key={key}
      presentation={fade()}
      timing={timing}
    />
  );
}

export const EpisodePlayerComposition: React.FC<
  EpisodePlayerCompositionProps
> = ({
  storyboard,
  timeline,
  scenes = {},
  episodeConfig,
  assetBaseUrl,
  assetMap,
}) => {
  const layout = computeChapterTransitionLayout(
    storyboard,
    timeline,
    episodeConfig?.transitions?.defaultDurationFrames,
  );

  const bgmEnabled = episodeConfig?.bgm?.enabled !== false;
  const showSubtitle = episodeConfig?.showSubtitleBar !== false;
  const showRail = episodeConfig?.showProgressRail !== false;

  const content = (
    <TimelineProvider timeline={timeline}>
      <div
        style={{
          position: "relative",
          width: 1920,
          height: 1080,
          overflow: "hidden",
        }}
      >
        <TransitionSeries>
          {layout.chapters.map((plan, idx) => {
            const SceneComponent =
              scenes[plan.chapterId] ??
              (plan.storyboardChapter.sceneComponent
                ? scenes[plan.storyboardChapter.sceneComponent]
                : undefined) ??
              DefaultFallbackScene;

            const transitionEl =
              idx > 0
                ? renderTransitionNode(
                    plan.incomingTransition,
                    plan.incomingOverlapFrames,
                    `tr-${plan.chapterId}`,
                  )
                : null;

            return (
              <React.Fragment key={plan.chapterId}>
                {transitionEl}
                <TransitionSeries.Sequence
                  name={plan.timelineChapter.title}
                  durationInFrames={plan.sequenceDurationFrames}
                >
                  <ChapterTimingProvider
                    value={{
                      chapterId: plan.chapterId,
                      sequenceStartGlobalFrame: plan.sequenceStartGlobalFrame,
                      sequenceDurationFrames: plan.sequenceDurationFrames,
                    }}
                  >
                    <SceneComponent
                      chapter={plan.timelineChapter}
                      storyboardChapter={plan.storyboardChapter}
                      timeline={timeline}
                      tone={plan.timelineChapter.tone}
                    />
                  </ChapterTimingProvider>
                </TransitionSeries.Sequence>
              </React.Fragment>
            );
          })}
        </TransitionSeries>

        {timeline.audioFile && (
          <VoiceoverAudioTrack audioFile={timeline.audioFile} />
        )}

        {bgmEnabled && (
          <AutoDuckedBgm
            src={episodeConfig?.bgm?.src}
            activeDb={episodeConfig?.bgm?.activeDb}
            idleDb={episodeConfig?.bgm?.idleDb}
            attackFrames={episodeConfig?.bgm?.attackFrames}
            releaseFrames={episodeConfig?.bgm?.releaseFrames}
          />
        )}

        {showSubtitle && <EditorialSubtitleBar timeline={timeline} />}
        {showRail && <ChapterProgressRail timeline={timeline} />}
      </div>
    </TimelineProvider>
  );

  if (assetBaseUrl !== undefined || assetMap !== undefined) {
    return (
      <AssetProvider assetBaseUrl={assetBaseUrl} assetMap={assetMap}>
        {content}
      </AssetProvider>
    );
  }

  return content;
};

export type EpisodeBundleInput = {
  storyboard: Storyboard;
  timeline: TimelineData;
  scenes: Record<string, React.ComponentType<SceneProps>>;
  coverConfig?: CoverProps;
  episodeConfig?: EpisodeConfig;
  assetBaseUrl?: string;
  assetMap?: Record<string, string>;
};

export type EpisodeRegistry = {
  mainVideoProps: EpisodePlayerCompositionProps;
  coverProps: CoverProps;
  layout: EpisodeTransitionLayout;
  compositions: Array<{
    id: "MainVideo" | "Cover16x9" | "Cover4x3";
    width: number;
    height: number;
    fps?: number;
    durationInFrames?: number;
  }>;
  EpisodeRoot: React.FC;
};

function normalizeCoverProps(
  storyboard: Storyboard,
  coverConfig?: CoverProps,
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

export function createEpisodeRegistry(
  input: EpisodeBundleInput,
): EpisodeRegistry {
  const layout = computeChapterTransitionLayout(
    input.storyboard,
    input.timeline,
    input.episodeConfig?.transitions?.defaultDurationFrames,
  );
  const fps = input.storyboard.fps ?? input.timeline.fps ?? 60;
  const durationInFrames = Math.max(1, input.timeline.totalFrames);

  const mainVideoProps: EpisodePlayerCompositionProps = {
    storyboard: input.storyboard,
    timeline: input.timeline,
    scenes: input.scenes,
    episodeConfig: input.episodeConfig,
    assetBaseUrl: input.assetBaseUrl,
    assetMap: input.assetMap,
  };

  // Remotion serializes <Composition defaultProps> as JSON across render workers,
  // which strips component functions. Keep scenes bound in a closure component
  // while leaving defaultProps strictly JSON-serializable.
  const serializableMainVideoProps: EpisodePlayerCompositionProps = {
    storyboard: input.storyboard,
    timeline: input.timeline,
    episodeConfig: input.episodeConfig,
    assetBaseUrl: input.assetBaseUrl,
    assetMap: input.assetMap,
  };

  const BoundMainVideo: React.FC<EpisodePlayerCompositionProps> = (props) => {
    const mergedScenes =
      props.scenes && Object.keys(props.scenes).length > 0
        ? props.scenes
        : input.scenes;
    return <EpisodePlayerComposition {...props} scenes={mergedScenes} />;
  };

  const coverProps = normalizeCoverProps(input.storyboard, input.coverConfig);

  const calculateMainMetadata: CalculateMetadataFunction<
    EpisodePlayerCompositionProps
  > = async ({ props }) => {
    const nextTimeline = props.timeline ?? input.timeline;
    const nextStoryboard = props.storyboard ?? input.storyboard;
    return {
      fps: nextStoryboard.fps ?? nextTimeline.fps ?? fps,
      durationInFrames: Math.max(1, nextTimeline.totalFrames),
      width: 1920,
      height: 1080,
    };
  };

  const EpisodeRoot: React.FC = () => {
    return (
      <>
        <Composition
          id="MainVideo"
          component={BoundMainVideo}
          width={1920}
          height={1080}
          fps={fps}
          durationInFrames={durationInFrames}
          defaultProps={serializableMainVideoProps}
          calculateMetadata={calculateMainMetadata}
        />
        <Still
          id="Cover16x9"
          component={BilibiliCover16x9}
          width={2560}
          height={1440}
          defaultProps={coverProps}
        />
        <Still
          id="Cover4x3"
          component={BilibiliCover4x3}
          width={1920}
          height={1440}
          defaultProps={coverProps}
        />
      </>
    );
  };

  return {
    mainVideoProps,
    coverProps,
    layout,
    compositions: [
      {
        id: "MainVideo",
        width: 1920,
        height: 1080,
        fps,
        durationInFrames,
      },
      { id: "Cover16x9", width: 2560, height: 1440 },
      { id: "Cover4x3", width: 1920, height: 1440 },
    ],
    EpisodeRoot,
  };
}

export const buildEpisodeTimelineAndCompositions = createEpisodeRegistry;

export function registerEpisodeCompositions(
  input: EpisodeBundleInput,
): EpisodeRegistry {
  const registry = createEpisodeRegistry(input);
  registerRoot(registry.EpisodeRoot);
  return registry;
}
