import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { ToneMode } from "../schema/index.js";
import { FONT_STACKS, SPRING_PRESETS, getTheme } from "../theme/index.js";

export type KineticLine = {
  text: string;
  highlightWords?: string[];
  weight?: 400 | 600 | 700 | 800;
};

export type KineticTypographyProps = {
  lines: KineticLine[];
  startFrame?: number;
  align?: "left" | "center";
  tone?: ToneMode;
  fontSize?: number;
};

type TokenUnit = {
  text: string;
  highlight: boolean;
  isSpace: boolean;
};

function tokenizeLine(line: KineticLine): TokenUnit[] {
  const { text, highlightWords = [] } = line;
  const sortedHighlights = [...highlightWords]
    .filter((w) => w.length > 0)
    .sort((a, b) => b.length - a.length);

  // Tag character ranges covered by highlightWords
  const isHl = new Array<boolean>(text.length).fill(false);
  for (const hw of sortedHighlights) {
    let idx = text.indexOf(hw);
    while (idx !== -1) {
      for (let i = idx; i < idx + hw.length; i++) {
        isHl[i] = true;
      }
      idx = text.indexOf(hw, idx + hw.length);
    }
  }

  // Group into contiguous tokens: whitespace, ASCII word/number, or single CJK/symbol char
  const units: TokenUnit[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const hl = isHl[i];

    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j++;
      units.push({ text: text.slice(i, j), highlight: false, isSpace: true });
      i = j;
      continue;
    }

    if (/[A-Za-z0-9_.\-+/]/.test(ch)) {
      let j = i + 1;
      while (
        j < text.length &&
        /[A-Za-z0-9_.\-+/]/.test(text[j]) &&
        isHl[j] === hl
      ) {
        j++;
      }
      units.push({ text: text.slice(i, j), highlight: hl, isSpace: false });
      i = j;
      continue;
    }

    // Group adjacent CJK characters in pairs if same highlight state for clean cadence
    if (/[\u4e00-\u9fff]/.test(ch)) {
      let j = i + 1;
      if (
        j < text.length &&
        /[\u4e00-\u9fff]/.test(text[j]) &&
        isHl[j] === hl
      ) {
        j++;
      }
      units.push({ text: text.slice(i, j), highlight: hl, isSpace: false });
      i = j;
      continue;
    }

    units.push({ text: ch, highlight: hl, isSpace: false });
    i++;
  }

  return units;
}

export const KineticTypography: React.FC<KineticTypographyProps> = ({
  lines,
  startFrame = 0,
  align = "left",
  tone = "dark",
  fontSize = 64,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = getTheme(tone);
  const accentColor =
    tone === "light" ? theme.accents.vermilion : theme.accents.cyan;

  let globalUnitIdx = 0;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: Math.round(fontSize * 0.24),
        alignItems: align === "center" ? "center" : "flex-start",
        textAlign: align,
        fontFamily: FONT_STACKS.display,
      }}
    >
      {lines.map((line, lineIdx) => {
        const units = tokenizeLine(line);
        const weight = line.weight ?? 700;

        return (
          <div
            key={lineIdx}
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: align === "center" ? "center" : "flex-start",
              alignItems: "baseline",
              fontSize,
              fontWeight: weight,
              lineHeight: 1.26,
              letterSpacing: "-0.02em",
              color: theme.ink.primary,
            }}
          >
            {units.map((unit, uIdx) => {
              if (unit.isSpace) {
                return (
                  <span key={`${lineIdx}-${uIdx}`} style={{ whiteSpace: "pre" }}>
                    {unit.text}
                  </span>
                );
              }

              const delay = startFrame + globalUnitIdx * 2;
              globalUnitIdx++;

              const progress = spring({
                frame: Math.max(0, frame - delay),
                fps,
                config: SPRING_PRESETS.snappy,
              });

              const opacity = frame < delay ? 0 : Math.min(1, progress);
              const translateY =
                frame < delay
                  ? 16
                  : interpolate(progress, [0, 1], [16, 0], {
                      extrapolateLeft: "clamp",
                      extrapolateRight: "clamp",
                    });

              const underlineScale = unit.highlight
                ? interpolate(frame, [delay + 4, delay + 18], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  })
                : 0;

              return (
                <span
                  key={`${lineIdx}-${uIdx}`}
                  style={{
                    position: "relative",
                    display: "inline-block",
                    opacity,
                    transform: `translateY(${translateY.toFixed(2)}px)`,
                    color: unit.highlight ? accentColor : theme.ink.primary,
                  }}
                >
                  {unit.text}
                  {unit.highlight && (
                    <span
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        bottom: 2,
                        height: Math.max(3, Math.round(fontSize * 0.08)),
                        borderRadius: 999,
                        backgroundColor: accentColor,
                        opacity: 0.45,
                        transformOrigin: "left center",
                        transform: `scaleX(${underlineScale.toFixed(3)})`,
                      }}
                    />
                  )}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
