import React, { useEffect, useMemo } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  AssetProvider,
  EpisodePlayerComposition,
  type EpisodeConfig,
  type SceneProps,
  type Storyboard,
  type TimelineData,
} from "@bentoreel/engine";

type WrapperProps = {
  assetBaseUrl: string;
  storyboard: Storyboard;
  timeline: TimelineData;
  scenes: Record<string, React.ComponentType<SceneProps>>;
  episodeConfig?: EpisodeConfig;
};

const PlayerCompositionWrapper: React.FC<WrapperProps> = ({
  assetBaseUrl,
  storyboard,
  timeline,
  scenes,
  episodeConfig,
}) => {
  return (
    <AssetProvider assetBaseUrl={assetBaseUrl}>
      <EpisodePlayerComposition
        storyboard={storyboard}
        timeline={timeline}
        scenes={scenes}
        episodeConfig={episodeConfig}
      />
    </AssetProvider>
  );
};

export interface VideoStageProps {
  playerRef: React.RefObject<PlayerRef | null>;
  assetBaseUrl: string;
  storyboard: Storyboard;
  scaledTimeline: TimelineData;
  scenes: Record<string, React.ComponentType<SceneProps>>;
  episodeConfig: EpisodeConfig | null;
  previewFps: 30 | 60;
  initialPlayerFrame?: number;
  bundleKey: string;
  onFrameChange: (playerFrame: number) => void;
  onPlayingChange: (playing: boolean) => void;
}

export const VideoStage: React.FC<VideoStageProps> = ({
  playerRef,
  assetBaseUrl,
  storyboard,
  scaledTimeline,
  scenes,
  episodeConfig,
  previewFps,
  initialPlayerFrame = 0,
  bundleKey,
  onFrameChange,
  onPlayingChange,
}) => {
  const durationInFrames = Math.max(1, scaledTimeline.totalFrames);

  const inputProps = useMemo<WrapperProps>(
    () => ({
      assetBaseUrl,
      storyboard,
      timeline: scaledTimeline,
      scenes,
      episodeConfig: episodeConfig ?? undefined,
    }),
    [assetBaseUrl, storyboard, scaledTimeline, scenes, episodeConfig],
  );

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const handleFrameUpdate = (e: { detail: { frame: number } }) => {
      onFrameChange(e.detail.frame);
    };
    const handleSeeked = (e: { detail: { frame: number } }) => {
      onFrameChange(e.detail.frame);
    };
    const handlePlay = () => onPlayingChange(true);
    const handlePause = () => onPlayingChange(false);
    const handleEnded = () => onPlayingChange(false);

    player.addEventListener("frameupdate", handleFrameUpdate);
    player.addEventListener("seeked", handleSeeked);
    player.addEventListener("play", handlePlay);
    player.addEventListener("pause", handlePause);
    player.addEventListener("ended", handleEnded);

    return () => {
      player.removeEventListener("frameupdate", handleFrameUpdate);
      player.removeEventListener("seeked", handleSeeked);
      player.removeEventListener("play", handlePlay);
      player.removeEventListener("pause", handlePause);
      player.removeEventListener("ended", handleEnded);
    };
  }, [playerRef, bundleKey, previewFps, onFrameChange, onPlayingChange]);

  return (
    <div className="br-video-stage">
      <div className="br-video-frame-box">
        <Player
          key={`${bundleKey}-${previewFps}`}
          ref={playerRef}
          component={PlayerCompositionWrapper}
          inputProps={inputProps}
          compositionWidth={1920}
          compositionHeight={1080}
          fps={previewFps}
          durationInFrames={durationInFrames}
          initialFrame={Math.max(
            0,
            Math.min(durationInFrames - 1, initialPlayerFrame),
          )}
          controls={false}
          clickToPlay
          spaceKeyToPlayOrPause
          showVolumeControls
          acknowledgeRemotionLicense
          style={{
            width: "100%",
            height: "100%",
            borderRadius: "8px",
            overflow: "hidden",
          }}
          errorFallback={({ error }) => (
            <div className="br-player-error">
              <div className="br-player-error-title">Scene Render Error</div>
              <pre className="br-player-error-msg">
                {error?.message ?? "Unknown render failure"}
              </pre>
            </div>
          )}
        />
      </div>
    </div>
  );
};
