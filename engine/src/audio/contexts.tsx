import React, { createContext, useContext, useMemo } from "react";
import { staticFile } from "remotion";
import type { TimelineAnchor, TimelineData } from "../schema/index.js";

export type AssetContextValue = {
  assetBaseUrl?: string;
  assetMap?: Record<string, string>;
};

const AssetContext = createContext<AssetContextValue>({});

export type AssetProviderProps = {
  assetBaseUrl?: string;
  assetMap?: Record<string, string>;
  children: React.ReactNode;
};

export const AssetProvider: React.FC<AssetProviderProps> = ({
  assetBaseUrl,
  assetMap,
  children,
}) => {
  const value = useMemo<AssetContextValue>(
    () => ({ assetBaseUrl, assetMap }),
    [assetBaseUrl, assetMap],
  );
  return (
    <AssetContext.Provider value={value}>{children}</AssetContext.Provider>
  );
};

function isPassthroughUri(uri: string): boolean {
  return (
    uri.startsWith("http://") ||
    uri.startsWith("https://") ||
    uri.startsWith("data:") ||
    uri.startsWith("blob:")
  );
}

function normalizeRelPath(relPath: string): string {
  return relPath.replace(/^\.\/+/, "").replace(/^\/+/, "");
}

export function resolveAssetUrl(
  relPath: string,
  context: AssetContextValue,
): string {
  if (!relPath) return "";
  if (isPassthroughUri(relPath)) {
    return relPath;
  }

  const normalized = normalizeRelPath(relPath);
  if (context.assetMap) {
    const mapped =
      context.assetMap[relPath] ?? context.assetMap[normalized];
    if (mapped) {
      return isPassthroughUri(mapped) ? mapped : mapped;
    }
  }

  if (context.assetBaseUrl) {
    const base = context.assetBaseUrl.replace(/\/+$/, "");
    return `${base}/${normalized}`;
  }

  return staticFile(normalized);
}

export function useAssetUrl(relPath: string): string {
  const ctx = useContext(AssetContext);
  return useMemo(() => resolveAssetUrl(relPath, ctx), [relPath, ctx]);
}

const TimelineContext = createContext<TimelineData | null>(null);

export type TimelineProviderProps = {
  timeline: TimelineData;
  children: React.ReactNode;
};

export const TimelineProvider: React.FC<TimelineProviderProps> = ({
  timeline,
  children,
}) => {
  return (
    <TimelineContext.Provider value={timeline}>
      {children}
    </TimelineContext.Provider>
  );
};

export function useTimelineOptional(): TimelineData | null {
  return useContext(TimelineContext);
}

export function useTimeline(): TimelineData {
  const timeline = useContext(TimelineContext);
  if (!timeline) {
    throw new Error("useTimeline must be used inside a <TimelineProvider>");
  }
  return timeline;
}

export type ChapterTimingValue = {
  chapterId: string;
  sequenceStartGlobalFrame: number;
  sequenceDurationFrames: number;
};

const ChapterTimingContext = createContext<ChapterTimingValue | null>(null);

export type ChapterTimingProviderProps = {
  value: ChapterTimingValue;
  children: React.ReactNode;
};

export const ChapterTimingProvider: React.FC<ChapterTimingProviderProps> = ({
  value,
  children,
}) => {
  const memoValue = useMemo<ChapterTimingValue>(
    () => ({
      chapterId: value.chapterId,
      sequenceStartGlobalFrame: value.sequenceStartGlobalFrame,
      sequenceDurationFrames: value.sequenceDurationFrames,
    }),
    [
      value.chapterId,
      value.sequenceStartGlobalFrame,
      value.sequenceDurationFrames,
    ],
  );

  return (
    <ChapterTimingContext.Provider value={memoValue}>
      {children}
    </ChapterTimingContext.Provider>
  );
};

export function useChapterTiming(): ChapterTimingValue | null {
  return useContext(ChapterTimingContext);
}

export function resolveAnchorRecord(
  timeline: TimelineData,
  anchorKey: string,
  chapterId?: string,
): TimelineAnchor | null {
  const anchors = timeline.anchors;
  if (!anchors || !anchorKey) return null;

  if (anchors[anchorKey]) {
    return anchors[anchorKey];
  }

  if (chapterId) {
    const scopedKey = `${chapterId}:${anchorKey}`;
    if (anchors[scopedKey]) {
      return anchors[scopedKey];
    }
  }

  const allAnchors = Object.values(anchors);
  const scopedPool = chapterId
    ? allAnchors.filter((a) => a.chapterId === chapterId)
    : allAnchors;

  const exactWordMatches = scopedPool.filter(
    (a) => a.word === anchorKey || a.key.endsWith(`:${anchorKey}`),
  );
  if (exactWordMatches.length === 1) {
    return exactWordMatches[0];
  }
  if (exactWordMatches.length > 1) {
    return exactWordMatches[0];
  }

  const substringMatches = scopedPool.filter(
    (a) => a.word.includes(anchorKey) || a.key.includes(anchorKey),
  );
  if (substringMatches.length === 1) {
    return substringMatches[0];
  }

  if (chapterId) {
    const globalMatches = allAnchors.filter(
      (a) => a.word === anchorKey || a.key.endsWith(`:${anchorKey}`),
    );
    if (globalMatches.length === 1) {
      return globalMatches[0];
    }
    const globalSubstring = allAnchors.filter(
      (a) => a.word.includes(anchorKey) || a.key.includes(anchorKey),
    );
    if (globalSubstring.length === 1) {
      return globalSubstring[0];
    }
  }

  return null;
}

export function resolveAnchorFrameGlobal(
  timeline: TimelineData | null,
  anchorKey: string,
  chapterId?: string,
  fallbackFrame: number = 0,
): number {
  if (!timeline) return fallbackFrame;
  const found = resolveAnchorRecord(timeline, anchorKey, chapterId);
  return found ? found.startFrame : fallbackFrame;
}

export function resolveAnchorFrameLocal(
  timeline: TimelineData | null,
  anchorKey: string,
  chapterTiming: ChapterTimingValue | null,
  fallbackFrame: number = 0,
): number {
  const globalFrame = resolveAnchorFrameGlobal(
    timeline,
    anchorKey,
    chapterTiming?.chapterId,
    fallbackFrame,
  );
  if (!chapterTiming) {
    return globalFrame;
  }
  // If no anchor matched and fallbackFrame was returned, check if anchor actually existed
  const matched = timeline
    ? resolveAnchorRecord(timeline, anchorKey, chapterTiming.chapterId)
    : null;
  if (!matched) {
    return Math.max(0, fallbackFrame);
  }
  return Math.max(0, matched.startFrame - chapterTiming.sequenceStartGlobalFrame);
}

export function useAnchorFrameGlobal(
  anchorKey: string,
  fallbackFrame: number = 0,
): number {
  const timeline = useTimelineOptional();
  const chapterTiming = useChapterTiming();
  return useMemo(
    () =>
      resolveAnchorFrameGlobal(
        timeline,
        anchorKey,
        chapterTiming?.chapterId,
        fallbackFrame,
      ),
    [timeline, anchorKey, chapterTiming?.chapterId, fallbackFrame],
  );
}

export function useAnchorFrame(
  anchorKey: string,
  fallbackFrame: number = 0,
): number {
  const timeline = useTimelineOptional();
  const chapterTiming = useChapterTiming();
  return useMemo(
    () =>
      resolveAnchorFrameLocal(
        timeline,
        anchorKey,
        chapterTiming,
        fallbackFrame,
      ),
    [timeline, anchorKey, chapterTiming, fallbackFrame],
  );
}
