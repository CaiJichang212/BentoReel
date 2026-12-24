import React from "react";
import type { ToneMode } from "../schema/index.js";
import { FONT_STACKS, getTheme } from "../theme/index.js";

export type StageCanvasProps = {
  tone?: ToneMode;
  showGrid?: boolean;
  children: React.ReactNode;
};

const NOISE_SVG_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E";

export const StageCanvas: React.FC<StageCanvasProps> = ({
  tone = "dark",
  showGrid = true,
  children,
}) => {
  const theme = getTheme(tone);

  return (
    <div
      data-bentoreel-stage={tone}
      style={{
        position: "relative",
        width: 1920,
        height: 1080,
        overflow: "hidden",
        backgroundColor: theme.background.base,
        backgroundImage: theme.background.gradient,
        color: theme.ink.primary,
        fontFamily: FONT_STACKS.body,
      }}
    >
      {showGrid && (
        <div
          data-bentoreel-layer="background"
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            backgroundImage: `linear-gradient(to right, ${theme.background.gridColor} 1px, transparent 1px), linear-gradient(to bottom, ${theme.background.gridColor} 1px, transparent 1px)`,
            backgroundSize: `${theme.background.gridSizePx}px ${theme.background.gridSizePx}px`,
          }}
        />
      )}
      <div
        data-bentoreel-layer="background"
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          opacity: theme.background.grainOpacity,
          backgroundImage: `url("${NOISE_SVG_DATA_URI}")`,
          backgroundRepeat: "repeat",
        }}
      />
      {children}
    </div>
  );
};
