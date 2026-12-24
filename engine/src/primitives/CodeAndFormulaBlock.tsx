import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { ToneMode } from "../schema/index.js";
import { FONT_STACKS, SPRING_PRESETS, getTheme } from "../theme/index.js";

export type CodeAndFormulaBlockProps = {
  code: string;
  language?: string;
  activeLines?: number[];
  title?: string;
  startFrame?: number;
  tone?: ToneMode;
};

export const CodeAndFormulaBlock: React.FC<CodeAndFormulaBlockProps> = ({
  code,
  language,
  activeLines,
  title,
  startFrame = 0,
  tone = "dark",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = getTheme(tone);
  const accentColor =
    tone === "light" ? theme.accents.vermilion : theme.accents.cyan;

  const enter = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: SPRING_PRESETS.crisp,
  });

  const lines = code.replace(/\r\n/g, "\n").split("\n");
  const hasActiveFilter = Array.isArray(activeLines) && activeLines.length > 0;
  const activeSet = new Set(activeLines ?? []);

  return (
    <div
      style={{
        width: "100%",
        borderRadius: 20,
        backgroundColor: theme.surface.elevatedBackground,
        border: `1px solid ${theme.surface.border}`,
        boxShadow: theme.surface.shadow,
        backdropFilter: theme.surface.backdropBlur,
        overflow: "hidden",
        opacity: Math.min(1, enter),
        transform: `translateY(${interpolate(enter, [0, 1], [12, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }).toFixed(2)}px)`,
      }}
    >
      {(title || language) && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 20px",
            borderBottom: `1px solid ${theme.surface.border}`,
            fontFamily: FONT_STACKS.mono,
            fontSize: 13,
          }}
        >
          <span style={{ fontWeight: 700, color: theme.ink.primary }}>
            {title ?? ""}
          </span>
          {language && (
            <span
              style={{
                padding: "2px 10px",
                borderRadius: 999,
                backgroundColor:
                  tone === "dark"
                    ? "rgba(56, 189, 248, 0.14)"
                    : "rgba(28, 35, 49, 0.08)",
                color: accentColor,
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              {language}
            </span>
          )}
        </div>
      )}

      <div
        style={{
          padding: "16px 0",
          fontFamily: FONT_STACKS.mono,
          fontSize: 18,
          lineHeight: 1.6,
        }}
      >
        {lines.map((lineText, idx) => {
          const lineNumber = idx + 1;
          const isActive = !hasActiveFilter || activeSet.has(lineNumber);
          const rowOpacity = isActive ? 1 : 0.38;

          return (
            <div
              key={lineNumber}
              style={{
                display: "flex",
                alignItems: "baseline",
                padding: "2px 20px 2px 16px",
                borderLeft: `3px solid ${
                  hasActiveFilter && isActive ? accentColor : "transparent"
                }`,
                backgroundColor:
                  hasActiveFilter && isActive
                    ? tone === "dark"
                      ? "rgba(56, 189, 248, 0.08)"
                      : "rgba(224, 90, 58, 0.07)"
                    : "transparent",
                opacity: rowOpacity,
              }}
            >
              <span
                style={{
                  width: 38,
                  flexShrink: 0,
                  textAlign: "right",
                  paddingRight: 16,
                  color: theme.ink.muted,
                  fontSize: 14,
                  fontVariantNumeric: "tabular-nums",
                  userSelect: "none",
                }}
              >
                {lineNumber}
              </span>
              <span
                style={{
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  color: theme.ink.primary,
                }}
              >
                {lineText.length > 0 ? lineText : " "}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
