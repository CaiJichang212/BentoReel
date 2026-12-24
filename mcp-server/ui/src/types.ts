import type React from "react";
import type {
  CoverProps,
  EpisodeConfig,
  SceneProps,
  Storyboard,
  TimelineChapter,
  TimelineData,
} from "@bentoreel/engine";

export type ViewTab = "video" | "cover16x9" | "cover4x3";

export interface FrameAnnotation {
  id: string;
  frame: number;
  mmss: string;
  chapterId?: string;
  activeSceneFile?: string;
  note: string;
  createdAt: string;
  updatedAt?: string;
}

export interface RecentEpisodeEntry {
  episodeDir: string;
  episodeId: string;
  title: string;
  updatedAt: string;
}

export interface OpenPlayerToolResult {
  emptyState?: boolean;
  episodeDir: string | null;
  episodeId: string | null;
  title: string;
  fps: number;
  totalFrames: number;
  chapters: TimelineChapter[];
  hasAudio: boolean;
  coverConfig: CoverProps | null;
  annotations: FrameAnnotation[];
  bundleRevision: string | null;
  recentEpisodes: RecentEpisodeEntry[];
  initialFrame?: number;
  initialTab?: ViewTab;
}

export interface GetBundleToolResult {
  episodeDir: string;
  episodeId: string;
  bundleRevision: string;
  bundleUrl: string;
  assetBaseUrl: string;
  storyboard: Storyboard;
  timeline: TimelineData;
  coverConfig: CoverProps | null;
  episodeConfig?: EpisodeConfig | null;
  annotations: FrameAnnotation[];
  chunkIndex: number;
  totalChunks: number;
  inlineBundleCode?: string;
}

export interface ListEpisodesToolResult {
  lastEpisodeDir: string | null;
  recentEpisodes: RecentEpisodeEntry[];
}

export interface LoadedEpisodeState {
  episodeDir: string;
  episodeId: string;
  bundleRevision: string;
  bundleUrl: string;
  assetBaseUrl: string;
  storyboard: Storyboard;
  timeline: TimelineData;
  coverConfig: CoverProps | null;
  episodeConfig: EpisodeConfig | null;
  scenes: Record<string, React.ComponentType<SceneProps>>;
}
