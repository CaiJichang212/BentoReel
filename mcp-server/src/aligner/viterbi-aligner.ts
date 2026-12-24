import {
  TimelineSchema,
  type Storyboard,
  type StoryboardBeat,
  type StoryboardChapter,
  type TimelineAnchor,
  type TimelineBeat,
  type TimelineChapter,
  type TimelineData,
  type TimelineWord,
  type TtsDriver,
} from "@bentoreel/engine";
import { tokenizeSpokenUnits } from "./spoken-units.js";
import {
  computeRmsEnvelope,
  findSilenceWindows,
  type SilenceWindow,
} from "./wav-utils.js";

export interface DriverWordCue {
  text: string;
  startMs: number;
  endMs: number;
  isSentenceCue?: boolean;
}

export interface ChapterTimingHint {
  chapterId: string;
  startMs: number;
  endMs: number;
  cues?: DriverWordCue[];
}

export interface AlignEpisodeInput {
  storyboard: Storyboard;
  samples: Float32Array;
  sampleRate: number;
  driver: TtsDriver;
  audioFile: string;
  chapterHints?: ChapterTimingHint[];
  trailingPadMs?: number;
}

interface FlatBeatMeta {
  chapter: StoryboardChapter;
  chapterIndex: number;
  beat: StoryboardBeat;
  beatIndexInChapter: number;
  globalBeatIndex: number;
  units: number;
  tokens: ReturnType<typeof tokenizeSpokenUnits>;
}

function formatMmss(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

function msToFrame(ms: number, fps: number): number {
  return Math.max(0, Math.round((ms / 1000) * fps));
}

function buildBoundaryCandidates(
  silences: SilenceWindow[],
  rangeStartMs: number,
  rangeEndMs: number,
  beatCount: number,
): Array<{ ms: number; pauseBonus: number }> {
  const candidates: Array<{ ms: number; pauseBonus: number }> = [];

  for (const w of silences) {
    if (w.midMs > rangeStartMs + 60 && w.midMs < rangeEndMs - 60) {
      // Deeper & longer pauses receive higher bonus (lower DP cost)
      const bonus = Math.min(3.5, (w.durationMs / 160) * (1 - Math.min(0.8, w.avgRms * 40)));
      candidates.push({ ms: w.midMs, pauseBonus: Math.max(0.2, bonus) });
    }
  }

  // Add uniform grid fallbacks so Viterbi DP always succeeds even in dense speech
  const gridSteps = Math.max(beatCount * 6, 24);
  const span = Math.max(1, rangeEndMs - rangeStartMs);
  for (let i = 1; i < gridSteps; i++) {
    const ms = rangeStartMs + (span * i) / gridSteps;
    const nearExisting = candidates.some((c) => Math.abs(c.ms - ms) < 75);
    if (!nearExisting) {
      candidates.push({ ms, pauseBonus: 0 });
    }
  }

  candidates.sort((a, b) => a.ms - b.ms);
  return candidates;
}

/**
 * Runs Viterbi Dynamic Programming to assign optimal beat boundary timestamps within [rangeStartMs, rangeEndMs]
 * matching expected spoken-unit proportions while snapping to real acoustic silence valleys.
 */
function runViterbiBeatBoundaries(
  beats: FlatBeatMeta[],
  silences: SilenceWindow[],
  rangeStartMs: number,
  rangeEndMs: number,
): Array<{ startMs: number; endMs: number }> {
  const n = beats.length;
  if (n === 0) return [];
  if (n === 1) {
    return [{ startMs: rangeStartMs, endMs: rangeEndMs }];
  }

  const totalWeights = beats.reduce(
    (acc, b) => acc + Math.max(1, b.tokens.reduce((s, t) => s + t.weight, 0)),
    0,
  );
  const spanMs = Math.max(100, rangeEndMs - rangeStartMs);
  const expectedDurs = beats.map((b) => {
    const w = Math.max(1, b.tokens.reduce((s, t) => s + t.weight, 0));
    return (w / totalWeights) * spanMs;
  });

  const candidates = buildBoundaryCandidates(silences, rangeStartMs, rangeEndMs, n);
  // Prepend start anchor at index 0, append end anchor at index M-1
  const points: Array<{ ms: number; pauseBonus: number }> = [
    { ms: rangeStartMs, pauseBonus: 2 },
    ...candidates,
    { ms: rangeEndMs, pauseBonus: 2 },
  ];
  const m = points.length;

  // dp[i][j] = min cost to place boundary after beat i at point j
  const INF = 1e12;
  const dp: Float64Array[] = Array.from({ length: n - 1 }, () =>
    new Float64Array(m).fill(INF),
  );
  const back: Int32Array[] = Array.from({ length: n - 1 }, () =>
    new Int32Array(m).fill(-1),
  );

  // Cumulative expected timestamps for gentle global drift regularization
  const expectedEnds: number[] = [];
  let accMs = rangeStartMs;
  for (let i = 0; i < n; i++) {
    accMs += expectedDurs[i];
    expectedEnds.push(accMs);
  }

  // First boundary (after beat 0)
  for (let j = 1; j < m - 1; j++) {
    const dur = points[j].ms - points[0].ms;
    if (dur < 80) continue;
    const exp = expectedDurs[0];
    const relErr = (dur - exp) / Math.max(300, exp);
    const driftErr = (points[j].ms - expectedEnds[0]) / Math.max(500, spanMs * 0.2);
    const cost = relErr * relErr * 12 + driftErr * driftErr * 4 - points[j].pauseBonus;
    dp[0][j] = cost;
    back[0][j] = 0;
  }

  // Subsequent internal boundaries i = 1 .. n - 2
  for (let i = 1; i < n - 1; i++) {
    const exp = expectedDurs[i];
    const isChapterBoundary =
      beats[i + 1] && beats[i + 1].chapterIndex !== beats[i].chapterIndex;

    for (let j = i + 1; j < m - 1; j++) {
      let bestCost = INF;
      let bestPrev = -1;
      const curMs = points[j].ms;
      const driftErr = (curMs - expectedEnds[i]) / Math.max(500, spanMs * 0.2);
      const driftCost = driftErr * driftErr * 4;
      const pauseReward = points[j].pauseBonus * (isChapterBoundary ? 1.8 : 1.0);

      for (let prev = i; prev < j; prev++) {
        const prevCost = dp[i - 1][prev];
        if (prevCost >= INF / 2) continue;
        const dur = curMs - points[prev].ms;
        if (dur < 80) continue;
        const relErr = (dur - exp) / Math.max(300, exp);
        const total = prevCost + relErr * relErr * 12 + driftCost - pauseReward;
        if (total < bestCost) {
          bestCost = total;
          bestPrev = prev;
        }
      }
      dp[i][j] = bestCost;
      back[i][j] = bestPrev;
    }
  }

  // Final beat n - 1 ends at m - 1
  const lastBoundaryIdx = n - 2;
  const lastExp = expectedDurs[n - 1];
  let bestFinalCost = INF;
  let bestLastPoint = -1;

  for (let prev = lastBoundaryIdx + 1; prev < m - 1; prev++) {
    const prevCost = dp[lastBoundaryIdx][prev];
    if (prevCost >= INF / 2) continue;
    const dur = points[m - 1].ms - points[prev].ms;
    if (dur < 80) continue;
    const relErr = (dur - lastExp) / Math.max(300, lastExp);
    const total = prevCost + relErr * relErr * 12;
    if (total < bestFinalCost) {
      bestFinalCost = total;
      bestLastPoint = prev;
    }
  }

  // Fallback to proportional if DP could not find valid strict intervals
  if (bestLastPoint < 0) {
    const fallback: Array<{ startMs: number; endMs: number }> = [];
    let t = rangeStartMs;
    for (let i = 0; i < n; i++) {
      const nextT = i === n - 1 ? rangeEndMs : t + expectedDurs[i];
      fallback.push({ startMs: t, endMs: nextT });
      t = nextT;
    }
    return fallback;
  }

  const boundaryPointIndices = new Array<number>(n - 1);
  let cur = bestLastPoint;
  for (let i = n - 2; i >= 0; i--) {
    boundaryPointIndices[i] = cur;
    cur = back[i][cur];
  }

  const intervals: Array<{ startMs: number; endMs: number }> = [];
  let prevMs = rangeStartMs;
  for (let i = 0; i < n; i++) {
    const endMs = i === n - 1 ? rangeEndMs : points[boundaryPointIndices[i]].ms;
    intervals.push({ startMs: prevMs, endMs: Math.max(prevMs + 40, endMs) });
    prevMs = endMs;
  }

  return intervals;
}

function interpolateBeatWords(params: {
  beatMeta: FlatBeatMeta;
  startMs: number;
  endMs: number;
  fps: number;
  cues?: DriverWordCue[];
}): TimelineWord[] {
  const { beatMeta, startMs, endMs, fps, cues } = params;
  const tokens = beatMeta.tokens;
  if (tokens.length === 0) return [];

  // If fine-grained word cues (non-sentence) align in count/overlap inside [startMs, endMs], use them directly
  if (cues && cues.length > 0 && !cues.some((c) => c.isSentenceCue)) {
    const localCues = cues.filter(
      (c) => c.endMs > startMs - 40 && c.startMs < endMs + 40,
    );
    if (localCues.length >= Math.max(2, Math.floor(tokens.length * 0.6))) {
      const words: TimelineWord[] = [];
      for (let i = 0; i < tokens.length; i++) {
        const cueIndex = Math.min(
          localCues.length - 1,
          Math.floor((i / tokens.length) * localCues.length),
        );
        const cue = localCues[cueIndex];
        const wStart = Math.max(startMs, Math.min(endMs, cue.startMs));
        const wEnd = Math.max(wStart + 20, Math.min(endMs, cue.endMs));
        words.push({
          text: tokens[i].text,
          startMs: Math.round(wStart),
          endMs: Math.round(wEnd),
          startFrame: msToFrame(wStart, fps),
          endFrame: Math.max(msToFrame(wStart, fps) + 1, msToFrame(wEnd, fps)),
          chapterId: beatMeta.chapter.id,
          beatId: beatMeta.beat.id,
        });
      }
      return words;
    }
  }

  // Proportional spoken-unit interpolation (also used for edge-tts >= 7.x sentence-cue sub-unit split)
  const totalWeight = tokens.reduce((sum, t) => sum + t.weight, 0) || 1;
  const span = Math.max(40, endMs - startMs);
  const words: TimelineWord[] = [];
  let accWeight = 0;

  for (const tok of tokens) {
    const wStart = startMs + (accWeight / totalWeight) * span;
    accWeight += tok.weight;
    const wEnd = startMs + (accWeight / totalWeight) * span;
    const startFrame = msToFrame(wStart, fps);
    const endFrame = Math.max(startFrame + 1, msToFrame(wEnd, fps));
    words.push({
      text: tok.text,
      startMs: Math.round(wStart),
      endMs: Math.round(wEnd),
      startFrame,
      endFrame,
      chapterId: beatMeta.chapter.id,
      beatId: beatMeta.beat.id,
    });
  }

  return words;
}

function resolveAnchorInBeat(params: {
  anchorWord: string;
  beatMeta: FlatBeatMeta;
  beatWords: TimelineWord[];
  beatStartMs: number;
  beatEndMs: number;
  fps: number;
}): { startMs: number; endMs: number; startFrame: number; endFrame: number } {
  const { anchorWord, beatMeta, beatWords, beatStartMs, beatEndMs, fps } = params;
  const spoken = beatMeta.beat.spokenText;
  const charIdx = spoken.indexOf(anchorWord);

  if (charIdx >= 0 && beatWords.length > 0 && beatMeta.tokens.length === beatWords.length) {
    const anchorEndChar = charIdx + anchorWord.length;
    const matchedWords: TimelineWord[] = [];
    for (let i = 0; i < beatMeta.tokens.length; i++) {
      const tok = beatMeta.tokens[i];
      if (tok.endIndex > charIdx && tok.startIndex < anchorEndChar) {
        matchedWords.push(beatWords[i]);
      }
    }
    if (matchedWords.length > 0) {
      const startMs = matchedWords[0].startMs;
      const endMs = matchedWords[matchedWords.length - 1].endMs;
      const startFrame = matchedWords[0].startFrame;
      const endFrame = Math.max(startFrame + 1, matchedWords[matchedWords.length - 1].endFrame);
      return { startMs, endMs, startFrame, endFrame };
    }
  }

  // Character-ratio fallback if tokenization skipped punctuation
  const ratioStart = charIdx >= 0 && spoken.length > 0 ? charIdx / spoken.length : 0;
  const ratioEnd =
    charIdx >= 0 && spoken.length > 0
      ? (charIdx + anchorWord.length) / spoken.length
      : 0.2;
  const startMs = Math.round(beatStartMs + ratioStart * (beatEndMs - beatStartMs));
  const endMs = Math.round(beatStartMs + ratioEnd * (beatEndMs - beatStartMs));
  const startFrame = msToFrame(startMs, fps);
  const endFrame = Math.max(startFrame + 1, msToFrame(endMs, fps));
  return { startMs, endMs, startFrame, endFrame };
}

export function alignEpisodeAudio(input: AlignEpisodeInput): TimelineData {
  const {
    storyboard,
    samples,
    sampleRate,
    driver,
    audioFile,
    chapterHints,
    trailingPadMs = 1200,
  } = input;

  const fps = storyboard.fps || 60;
  const durationMs = Math.max(
    100,
    Math.round((samples.length / sampleRate) * 1000),
  );
  const totalFrames = Math.max(1, Math.ceil((durationMs / 1000) * fps));
  const activeSpeechEndMs = Math.max(100, durationMs - trailingPadMs);

  const silences = findSilenceWindows(samples, sampleRate, 90, 0.012);

  // Flatten chapters & beats
  const allBeats: FlatBeatMeta[] = [];
  let globalIdx = 0;
  for (let cIdx = 0; cIdx < storyboard.chapters.length; cIdx++) {
    const ch = storyboard.chapters[cIdx];
    for (let bIdx = 0; bIdx < ch.beats.length; bIdx++) {
      const beat = ch.beats[bIdx];
      const tokens = tokenizeSpokenUnits(beat.spokenText);
      allBeats.push({
        chapter: ch,
        chapterIndex: cIdx,
        beat,
        beatIndexInChapter: bIdx,
        globalBeatIndex: globalIdx++,
        units: tokens.length,
        tokens,
      });
    }
  }

  // Align per chapter if chapterHints match exact spliced boundaries, else run full-episode Viterbi DP
  const beatIntervals = new Map<string, { startMs: number; endMs: number }>();
  const hintMap = new Map<string, ChapterTimingHint>();
  if (chapterHints) {
    for (const h of chapterHints) {
      hintMap.set(h.chapterId, h);
    }
  }

  if (
    chapterHints &&
    chapterHints.length === storyboard.chapters.length &&
    storyboard.chapters.every((ch) => hintMap.has(ch.id))
  ) {
    for (const ch of storyboard.chapters) {
      const hint = hintMap.get(ch.id)!;
      const chBeats = allBeats.filter((b) => b.chapter.id === ch.id);
      const intervals = runViterbiBeatBoundaries(
        chBeats,
        silences,
        hint.startMs,
        hint.endMs,
      );
      for (let i = 0; i < chBeats.length; i++) {
        beatIntervals.set(chBeats[i].beat.id, intervals[i]);
      }
    }
  } else {
    const intervals = runViterbiBeatBoundaries(
      allBeats,
      silences,
      0,
      activeSpeechEndMs,
    );
    for (let i = 0; i < allBeats.length; i++) {
      beatIntervals.set(allBeats[i].beat.id, intervals[i]);
    }
  }

  const timelineWords: TimelineWord[] = [];
  const timelineBeats: TimelineBeat[] = [];
  const timelineChapters: TimelineChapter[] = [];
  const anchors: Record<string, TimelineAnchor> = {};

  for (let cIdx = 0; cIdx < storyboard.chapters.length; cIdx++) {
    const ch = storyboard.chapters[cIdx];
    const hint = hintMap.get(ch.id);
    const chBeats = allBeats.filter((b) => b.chapter.id === ch.id);

    let chStartMs = Number.POSITIVE_INFINITY;
    let chEndMs = 0;

    for (const bMeta of chBeats) {
      const interval = beatIntervals.get(bMeta.beat.id) ?? {
        startMs: 0,
        endMs: activeSpeechEndMs,
      };
      const startMs = Math.round(interval.startMs);
      const endMs = Math.max(startMs + 40, Math.round(interval.endMs));
      const startFrame = msToFrame(startMs, fps);
      const endFrame = Math.max(startFrame + 1, msToFrame(endMs, fps));

      if (startMs < chStartMs) chStartMs = startMs;
      if (endMs > chEndMs) chEndMs = endMs;

      const words = interpolateBeatWords({
        beatMeta: bMeta,
        startMs,
        endMs,
        fps,
        cues: hint?.cues,
      });
      timelineWords.push(...words);

      timelineBeats.push({
        id: bMeta.beat.id,
        chapterId: ch.id,
        spokenText: bMeta.beat.spokenText,
        screenText: bMeta.beat.screenText,
        startMs,
        endMs,
        startFrame,
        endFrame,
      });

      for (const anchorWord of bMeta.beat.anchorWords) {
        const timing = resolveAnchorInBeat({
          anchorWord,
          beatMeta: bMeta,
          beatWords: words,
          beatStartMs: startMs,
          beatEndMs: endMs,
          fps,
        });
        const scopedKey = `${ch.id}:${anchorWord}`;
        const anchorRecord: TimelineAnchor = {
          key: scopedKey,
          word: anchorWord,
          chapterId: ch.id,
          beatId: bMeta.beat.id,
          startMs: timing.startMs,
          endMs: timing.endMs,
          startFrame: timing.startFrame,
          endFrame: timing.endFrame,
        };
        anchors[scopedKey] = anchorRecord;
        if (!anchors[anchorWord]) {
          anchors[anchorWord] = {
            ...anchorRecord,
            key: anchorWord,
          };
        }
      }
    }

    if (!Number.isFinite(chStartMs)) chStartMs = 0;
    if (cIdx === 0) chStartMs = 0;
    if (cIdx === storyboard.chapters.length - 1) {
      chEndMs = durationMs;
    }

    const startFrame = cIdx === 0 ? 0 : msToFrame(chStartMs, fps);
    const endFrame =
      cIdx === storyboard.chapters.length - 1
        ? totalFrames
        : Math.max(startFrame + 1, msToFrame(chEndMs, fps));

    timelineChapters.push({
      id: ch.id,
      title: ch.title,
      tone: ch.tone,
      startMs: chStartMs,
      endMs: chEndMs,
      startFrame,
      endFrame,
      mmss: formatMmss(chStartMs),
    });
  }

  // Ensure monotonic chapter startFrames without overlap
  for (let i = 1; i < timelineChapters.length; i++) {
    const prev = timelineChapters[i - 1];
    const curr = timelineChapters[i];
    if (curr.startFrame <= prev.startFrame) {
      curr.startFrame = Math.min(totalFrames - 1, prev.startFrame + 1);
      curr.startMs = Math.round((curr.startFrame / fps) * 1000);
      curr.mmss = formatMmss(curr.startMs);
    }
    prev.endFrame = curr.startFrame;
    prev.endMs = curr.startMs;
  }

  const rmsEnvelope = computeRmsEnvelope(samples, sampleRate, 50);
  const bilibiliTimestamps = timelineChapters.map(
    (ch) => `${ch.mmss} ${ch.title}`,
  );

  const timeline: TimelineData = {
    schemaVersion: "3.0",
    episodeId: storyboard.episodeId,
    fps,
    sampleRate,
    durationMs,
    totalFrames,
    audioFile,
    driver,
    words: timelineWords,
    beats: timelineBeats,
    chapters: timelineChapters,
    anchors,
    rmsEnvelope,
    bilibiliTimestamps,
  };

  return TimelineSchema.parse(timeline);
}
