import React from "react";
import { useCurrentFrame } from "remotion";
import { useChapterTiming } from "../audio/contexts.js";
import type { TimelineData, ToneMode } from "../schema/index.js";
import { FONT_STACKS, getTheme } from "../theme/index.js";

export type ChapterProgressRailProps = {
  timeline: TimelineData;
  tone?: ToneMode;
};

function formatMmSs(frame: number, fps: number): string {
  const totalSec = Math.max(0, Math.floor(frame / Math.max(1, fps)));
  const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const ss = String(totalSec % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export const ChapterProgressRail: React.FC<ChapterProgressRailProps> = ({
  timeline,
  tone = "dark",
}) => {
  const localFrame = useCurrentFrame();
  const chapterTiming = useChapterTiming();
  const globalFrame =
    localFrame + (chapterTiming ? chapterTiming.sequenceStartGlobalFrame : 0);

  const chapters = timeline.chapters;
  if (chapters.length === 0) {
    return null;
  }

  let activeIdx = chapters.findIndex(
    (c) => globalFrame >= c.startFrame && globalFrame <= c.endFrame,
  );
  if (activeIdx === -1) {
    activeIdx =
      globalFrame >= chapters[chapters.length - 1].endFrame
        ? chapters.length - 1
        : 0;
  }

  const activeChapter = chapters[activeIdx];
  const resolvedTone = activeChapter?.tone ?? tone;
  const theme = getTheme(resolvedTone);
  const accentColor =
    resolvedTone === "light" ? theme.accents.vermilion : theme.accents.cyan;
  const totalFrames = Math.max(1, timeline.totalFrames);

  return (
    <>
      <div
        data-bentoreel-hud="chapter-label"
        style={{
          position: "absolute",
          left: 48,
          right: 48,
          bottom: 22,
          height: 16,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontFamily: FONT_STACKS.mono,
          fontSize: 13,
          lineHeight: "16px",
          fontWeight: 600,
          color: theme.ink.muted,
          zIndex: 40,
          pointerEvents: "none",
        }}
      >
        <span style={{ color: theme.ink.secondary }}>
          {activeChapter.mmss} · {activeChapter.title}
        </span>
        <span style={{ fontVariantNumeric: "tabular-nums" }}>
          {formatMmSs(globalFrame, timeline.fps)} · {activeIdx + 1}/
          {chapters.length}
        </span>
      </div>

      <div
        data-bentoreel-hud="progress-rail"
        style={{
          position: "absolute",
          left: 48,
          right: 48,
          bottom: 14,
          height: 4,
          display: "flex",
          gap: 6,
          zIndex: 40,
          pointerEvents: "none",
        }}
      >
        {chapters.map((ch, idx) => {
          const chSpan = Math.max(1, ch.endFrame - ch.startFrame);
          const flexWeight = Math.max(0.05, chSpan / totalFrames);
          let fill = 0;
          if (idx < activeIdx || globalFrame >= ch.endFrame) {
            fill = 1;
          } else if (idx === activeIdx) {
            fill = Math.max(
              0,
              Math.min(1, (globalFrame - ch.startFrame) / chSpan),
            );
          }

          return (
            <div
              key={ch.id}
              style={{
                flex: flexWeight,
                height: 4,
                borderRadius: 999,
                backgroundColor:
                  resolvedTone === "dark"
                    ? "rgba(255, 255, 255, 0.14)"
                    : "rgba(28, 35, 49, 0.12)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${(fill * 100).toFixed(2)}%`,
                  height: "100%",
                  borderRadius: 999,
                  backgroundColor:
                    idx === activeIdx ? accentColor : theme.ink.secondary,
                }}
              />
            </div>
          );
        })}
      </div>
    </>
  );
};
