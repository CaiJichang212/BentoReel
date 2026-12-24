import React, { useMemo } from "react";
import { Audio } from "@remotion/media";
import { Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import type { RmsEnvelope, SfxKind } from "../schema/index.js";
import {
  useAssetUrl,
  useChapterTiming,
  useTimelineOptional,
} from "./contexts.js";
import {
  SFX_DURATION_SEC,
  bundledAmbientBgmDataUri,
  bundledSfxDataUri,
} from "./synth.js";

export type MotionSfxProps = {
  at: number;
  kind: SfxKind;
  volume?: number;
};

export const MotionSfx: React.FC<MotionSfxProps> = ({
  at,
  kind,
  volume = 0.35,
}) => {
  const { fps } = useVideoConfig();
  const sfxFrames = Math.max(1, Math.ceil(SFX_DURATION_SEC[kind] * fps));
  const from = Math.max(0, Math.round(at));
  const src = useMemo(() => bundledSfxDataUri(kind), [kind]);

  return (
    <Sequence from={from} durationInFrames={sfxFrames} layout="none">
      <Audio src={src} volume={volume} />
    </Sequence>
  );
};

export type DuckedBgmOptions = {
  frame: number;
  fps: number;
  rmsEnvelope: RmsEnvelope;
  activeDb?: number;
  idleDb?: number;
  attackFrames?: number;
  releaseFrames?: number;
};

function sampleRmsAtFrame(
  frame: number,
  fps: number,
  rmsEnvelope: RmsEnvelope,
): number {
  const { hopMs, values } = rmsEnvelope;
  if (!values || values.length === 0 || hopMs <= 0 || fps <= 0) {
    return 0;
  }
  const timeMs = Math.max(0, (frame / fps) * 1000);
  const exactIdx = timeMs / hopMs;
  const lo = Math.floor(exactIdx);
  const hi = Math.min(values.length - 1, lo + 1);
  if (lo >= values.length) {
    return 0;
  }
  const frac = exactIdx - lo;
  return values[lo] * (1 - frac) + values[hi] * frac;
}

function rmsToSpeechActivity(rms: number): number {
  // Speech activity smoothly activates between RMS 0.025 and 0.145
  const raw = (rms - 0.025) / 0.12;
  return Math.max(0, Math.min(1, raw));
}

export function computeDuckedBgmDb({
  frame,
  fps,
  rmsEnvelope,
  activeDb = -24,
  idleDb = -13,
  attackFrames = 8,
  releaseFrames = 18,
}: DuckedBgmOptions): number {
  const safeAttack = Math.max(1, attackFrames);
  const safeRelease = Math.max(1, releaseFrames);
  const lookback = Math.max(60, (safeAttack + safeRelease) * 4);
  const startFrame = Math.max(0, Math.floor(frame) - lookback);
  const endFrame = Math.max(0, Math.floor(frame));
  const lookahead = Math.floor(safeAttack / 2);

  let env = 0;
  for (let f = startFrame; f <= endFrame; f++) {
    const rms = sampleRmsAtFrame(f + lookahead, fps, rmsEnvelope);
    const target = rmsToSpeechActivity(rms);
    if (target > env) {
      env = Math.min(target, env + 1 / safeAttack);
    } else if (target < env) {
      env = Math.max(target, env - 1 / safeRelease);
    }
  }

  return idleDb + env * (activeDb - idleDb);
}

export function computeDuckedBgmGain(options: DuckedBgmOptions): number {
  const db = computeDuckedBgmDb(options);
  return Math.pow(10, db / 20);
}

export type AutoDuckedBgmProps = {
  src?: string;
  activeDb?: number;
  idleDb?: number;
  attackFrames?: number;
  releaseFrames?: number;
};

export const AutoDuckedBgm: React.FC<AutoDuckedBgmProps> = ({
  src,
  activeDb = -24,
  idleDb = -13,
  attackFrames = 8,
  releaseFrames = 18,
}) => {
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timeline = useTimelineOptional();
  const chapterTiming = useChapterTiming();

  const globalFrame =
    localFrame + (chapterTiming ? chapterTiming.sequenceStartGlobalFrame : 0);

  const fallbackSrc = useMemo(() => bundledAmbientBgmDataUri(), []);
  const resolvedCustomSrc = useAssetUrl(src ?? "");
  const audioSrc = src ? resolvedCustomSrc : fallbackSrc;

  const volume = timeline
    ? computeDuckedBgmGain({
        frame: globalFrame,
        fps,
        rmsEnvelope: timeline.rmsEnvelope,
        activeDb,
        idleDb,
        attackFrames,
        releaseFrames,
      })
    : Math.pow(10, idleDb / 20);

  return <Audio src={audioSrc} loop volume={volume} />;
};
