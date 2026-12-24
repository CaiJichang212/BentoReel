import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { SPRING_PRESETS, type SpringPresetName } from "../theme/index.js";

export type CameraKeyframe = {
  frame: number;
  x: number;
  y: number;
  zoom: number;
  preset?: SpringPresetName;
};

export type CameraRigProps = {
  keyframes: CameraKeyframe[];
  logicalWidth?: number;
  logicalHeight?: number;
  motionBlur?: boolean;
  children: React.ReactNode;
};

const VIEWPORT_WIDTH = 1920;
const VIEWPORT_HEIGHT = 1080;

function evaluateCameraAtFrame(
  sorted: CameraKeyframe[],
  frame: number,
  fps: number,
  logicalWidth: number,
  logicalHeight: number,
): { x: number; y: number; zoom: number } {
  if (sorted.length === 0) {
    return { x: logicalWidth / 2, y: logicalHeight / 2, zoom: 1 };
  }
  if (sorted.length === 1 || frame <= sorted[0].frame) {
    return { x: sorted[0].x, y: sorted[0].y, zoom: sorted[0].zoom };
  }

  let x = sorted[0].x;
  let y = sorted[0].y;
  let zoom = sorted[0].zoom;

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (frame <= k0.frame) {
      break;
    }
    const span = Math.max(1, k1.frame - k0.frame);
    let t: number;
    if (frame >= k1.frame) {
      t = 1;
    } else if (k1.preset) {
      t = spring({
        frame: frame - k0.frame,
        fps,
        config: SPRING_PRESETS[k1.preset],
        durationInFrames: span,
      });
    } else {
      t = interpolate(frame, [k0.frame, k1.frame], [0, 1], {
        easing: Easing.bezier(0.16, 1, 0.3, 1),
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
    }

    x = x + (k1.x - x) * t;
    y = y + (k1.y - y) * t;
    zoom = zoom + (k1.zoom - zoom) * t;
  }

  return { x, y, zoom };
}

export const CameraRig: React.FC<CameraRigProps> = ({
  keyframes,
  logicalWidth = 3840,
  logicalHeight = 2160,
  motionBlur = false,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  const current = evaluateCameraAtFrame(
    sorted,
    frame,
    fps,
    logicalWidth,
    logicalHeight,
  );

  const baseScale = VIEWPORT_WIDTH / logicalWidth;
  const effectiveScale = baseScale * Math.max(0.1, current.zoom);
  const tx = VIEWPORT_WIDTH / 2 - current.x * effectiveScale;
  const ty = VIEWPORT_HEIGHT / 2 - current.y * effectiveScale;

  let blurPx = 0;
  if (motionBlur && frame > 0) {
    const prev = evaluateCameraAtFrame(
      sorted,
      frame - 1,
      fps,
      logicalWidth,
      logicalHeight,
    );
    const dx = (current.x - prev.x) * effectiveScale;
    const dy = (current.y - prev.y) * effectiveScale;
    const dz = (current.zoom - prev.zoom) * 180;
    const speed = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (speed > 2.5) {
      blurPx = Math.min(3.5, (speed - 2.5) * 0.045);
    }
  }

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
      }}
    >
      <div
        data-bentoreel-camera-rig="true"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: logicalWidth,
          height: logicalHeight,
          transformOrigin: "0 0",
          translate: `${tx.toFixed(3)}px ${ty.toFixed(3)}px`,
          scale: `${effectiveScale.toFixed(5)}`,
          filter: blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
};
