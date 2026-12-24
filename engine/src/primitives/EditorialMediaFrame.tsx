import React from "react";
import { Img, interpolate, useCurrentFrame } from "remotion";
import { useAssetUrl } from "../audio/contexts.js";
import type { ToneMode } from "../schema/index.js";
import { FONT_STACKS, getTheme } from "../theme/index.js";

export type EditorialMediaFrameProps = {
  src: string;
  caption?: string;
  aspectRatio?: string;
  parallaxDepth?: number;
  tone?: ToneMode;
  maxWidth?: number;
  maxHeight?: number;
};

export const EditorialMediaFrame: React.FC<EditorialMediaFrameProps> = ({
  src,
  caption,
  aspectRatio = "16 / 9",
  parallaxDepth = 10,
  tone = "dark",
  maxWidth = 1120,
  maxHeight = 680,
}) => {
  const frame = useCurrentFrame();
  const theme = getTheme(tone);
  const resolvedSrc = useAssetUrl(src);

  const shiftY = interpolate(
    frame,
    [0, 240],
    [-parallaxDepth, parallaxDepth],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 12,
        maxWidth,
      }}
    >
      <div
        style={{
          width: maxWidth,
          maxHeight,
          aspectRatio,
          padding: 16,
          boxSizing: "border-box",
          borderRadius: 24,
          backgroundColor: theme.surface.background,
          border: `1px solid ${theme.surface.border}`,
          boxShadow: theme.surface.shadow,
          backdropFilter: theme.surface.backdropBlur,
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Img
          src={resolvedSrc}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            borderRadius: 14,
            transform: `translateY(${shiftY.toFixed(2)}px)`,
          }}
        />
      </div>
      {caption && (
        <div
          style={{
            fontFamily: FONT_STACKS.body,
            fontSize: 15,
            fontWeight: 500,
            color: theme.ink.muted,
            textAlign: "center",
            lineHeight: 1.4,
          }}
        >
          {caption}
        </div>
      )}
    </div>
  );
};
