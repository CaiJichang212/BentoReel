import React from "react";
import { useCurrentFrame } from "remotion";
import { useChapterTiming } from "../audio/contexts.js";
import type { TimelineData, ToneMode } from "../schema/index.js";
import { FONT_STACKS, getTheme } from "../theme/index.js";

export type EditorialSubtitleBarProps = {
  timeline: TimelineData;
  tone?: ToneMode;
};

export const EditorialSubtitleBar: React.FC<EditorialSubtitleBarProps> = ({
  timeline,
  tone = "dark",
}) => {
  const localFrame = useCurrentFrame();
  const chapterTiming = useChapterTiming();
  const globalFrame =
    localFrame + (chapterTiming ? chapterTiming.sequenceStartGlobalFrame : 0);

  const activeBeat = timeline.beats.find(
    (b) => globalFrame >= b.startFrame && globalFrame <= b.endFrame,
  );

  if (!activeBeat || !activeBeat.screenText) {
    return null;
  }

  const activeChapter = timeline.chapters.find(
    (c) => c.id === activeBeat.chapterId,
  );
  const resolvedTone = activeChapter?.tone ?? tone;
  const theme = getTheme(resolvedTone);
  const accentColor =
    resolvedTone === "light" ? theme.accents.vermilion : theme.accents.cyan;

  const activeWord = timeline.words.find(
    (w) =>
      w.beatId === activeBeat.id &&
      globalFrame >= w.startFrame &&
      globalFrame <= w.endFrame,
  );

  const text = activeBeat.screenText;
  const charCount = text.length;
  const fontSize =
    charCount > 52
      ? Math.max(18, Math.floor(1360 / charCount))
      : charCount > 44
        ? 22
        : charCount > 32
          ? 25
          : 28;

  const wordText = activeWord?.text.trim();
  const matchIdx =
    wordText && wordText.length > 0 ? text.indexOf(wordText) : -1;

  return (
    <div
      data-bentoreel-hud="subtitle"
      style={{
        position: "absolute",
        left: "50%",
        bottom: 44,
        transform: "translateX(-50%)",
        maxWidth: 1460,
        padding: "10px 26px",
        boxSizing: "border-box",
        borderRadius: 999,
        backgroundColor: theme.subtitle.backdrop,
        border: `1px solid ${theme.subtitle.border}`,
        boxShadow: theme.surface.shadow,
        backdropFilter: "blur(14px)",
        fontFamily: FONT_STACKS.body,
        fontSize,
        fontWeight: 600,
        lineHeight: 1.32,
        color: theme.ink.primary,
        whiteSpace: "nowrap",
        zIndex: 40,
      }}
    >
      {matchIdx >= 0 && wordText ? (
        <>
          <span>{text.slice(0, matchIdx)}</span>
          <span
            style={{
              color: accentColor,
              backgroundColor: theme.subtitle.highlightBg,
              borderRadius: 6,
              padding: "0 4px",
            }}
          >
            {text.slice(matchIdx, matchIdx + wordText.length)}
          </span>
          <span>{text.slice(matchIdx + wordText.length)}</span>
        </>
      ) : (
        <span>{text}</span>
      )}
    </div>
  );
};
