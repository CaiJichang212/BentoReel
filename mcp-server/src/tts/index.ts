import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  StoryboardSchema,
  type StoryboardChapter,
  type TimelineData,
  type TtsDriver,
} from "@bentoreel/engine";
import {
  alignEpisodeAudio,
  type ChapterTimingHint,
  type DriverWordCue,
} from "../aligner/viterbi-aligner.js";
import {
  measureActiveRms,
  scaleSamplesClamped,
  spliceSegmentsWithCrossfade,
  TARGET_SAMPLE_RATE,
  trimOuterSilenceWithMargin,
  writeWavSamples,
  type SpliceItem,
} from "../aligner/wav-utils.js";
import { synthesizeEdgeTtsSegment } from "./edge-tts.js";
import { loadExternalWav } from "./external-wav.js";
import { synthesizeGeminiSegment } from "./google-gemini.js";
import { TtsDriverError, type TtsSegmentResult } from "./types.js";
import { synthesizeVolcengineSegment } from "./volcengine-doubao.js";

export { TtsDriverError } from "./types.js";

export interface SynthesizeEpisodeAudioOptions {
  episodeDir: string;
  driver: TtsDriver;
  voice?: string;
  externalWavPath?: string;
  speakingRate?: number;
}

export interface SynthesizeEpisodeAudioResult {
  ok: boolean;
  wavPath: string;
  timelinePath: string;
  durationMs: number;
  totalFrames: number;
  driver: TtsDriver;
  chapterTimestamps: string[];
  warnings: string[];
  timeline: TimelineData;
}

interface ChapterSegmentChunk {
  chapterId: string;
  segmentId: string;
  text: string;
}

/**
 * Splits a chapter's beats into ~350–500 character synthesis segments at beat boundaries
 * so TTS engines remain stable and intra-chapter crossfading stays seamless.
 */
function buildChapterSegments(
  chapter: StoryboardChapter,
  maxChars = 420,
): ChapterSegmentChunk[] {
  const chunks: ChapterSegmentChunk[] = [];
  let buffer: string[] = [];
  let bufferLen = 0;
  let idx = 0;

  for (const beat of chapter.beats) {
    const line = beat.spokenText.trim();
    if (!line) continue;
    if (buffer.length > 0 && bufferLen + line.length + 1 > maxChars) {
      chunks.push({
        chapterId: chapter.id,
        segmentId: `${chapter.id}_seg_${idx++}`,
        text: buffer.join(" "),
      });
      buffer = [];
      bufferLen = 0;
    }
    buffer.push(line);
    bufferLen += line.length + 1;
  }

  if (buffer.length > 0) {
    chunks.push({
      chapterId: chapter.id,
      segmentId: `${chapter.id}_seg_${idx++}`,
      text: buffer.join(" "),
    });
  }

  return chunks;
}

async function runDriverSegment(params: {
  driver: TtsDriver;
  segmentId: string;
  chapterId: string;
  text: string;
  voice?: string;
  speakingRate?: number;
  workDir: string;
}): Promise<TtsSegmentResult> {
  const req = {
    segmentId: params.segmentId,
    chapterId: params.chapterId,
    text: params.text,
    voice: params.voice,
    speakingRate: params.speakingRate,
    workDir: params.workDir,
  };
  switch (params.driver) {
    case "volcengine-doubao":
      return synthesizeVolcengineSegment(req);
    case "google-gemini":
      return synthesizeGeminiSegment(req);
    case "edge-tts":
      return synthesizeEdgeTtsSegment(req);
    case "external-wav":
      throw new TtsDriverError({
        code: "INVALID_CALL",
        driver: "external-wav",
        message: "external-wav must be loaded as a single episode WAV.",
        hint: "Provide externalWavPath.",
      });
  }
}

export async function synthesizeEpisodeAudio(
  options: SynthesizeEpisodeAudioOptions,
): Promise<SynthesizeEpisodeAudioResult> {
  const episodeDir = path.resolve(options.episodeDir);
  const storyboardPath = path.join(episodeDir, "storyboard.json");
  const storyboard = StoryboardSchema.parse(
    JSON.parse(await fs.readFile(storyboardPath, "utf-8")),
  );

  const audioDir = path.join(episodeDir, "audio");
  await fs.mkdir(audioDir, { recursive: true });
  const wavPath = path.join(audioDir, "voiceover.wav");
  const timelinePath = path.join(audioDir, "timeline.json");

  const warnings: string[] = [];
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "bentoreel-tts-"));

  try {
    let finalSamples: Float32Array;
    let chapterHints: ChapterTimingHint[] | undefined;

    if (options.driver === "external-wav") {
      if (!options.externalWavPath) {
        throw new TtsDriverError({
          code: "MISSING_EXTERNAL_WAV",
          driver: "external-wav",
          message: "externalWavPath is required when driver is 'external-wav'.",
          hint: "Pass externalWavPath pointing to a WAV/MP3/M4A voiceover file.",
        });
      }
      const normTmp = path.join(workDir, "external.norm.wav");
      const loaded = await loadExternalWav(options.externalWavPath, normTmp);

      // Normalize active loudness toward -16 LUFS-ish target (RMS ~ 0.14) and append 1.2s trailing silence pad
      const activeRms = measureActiveRms(loaded.samples, TARGET_SAMPLE_RATE);
      const targetRms = 0.14;
      const gain =
        activeRms > 1e-4
          ? Math.max(0.75, Math.min(1.35, targetRms / activeRms))
          : 1.0;
      const scaled = scaleSamplesClamped(loaded.samples, gain);
      const padSamples = Math.round(TARGET_SAMPLE_RATE * 1.2);
      finalSamples = new Float32Array(scaled.length + padSamples);
      finalSamples.set(scaled, 0);
    } else {
      const chapterSegmentGroups: Array<{
        chapterId: string;
        chunks: ChapterSegmentChunk[];
      }> = storyboard.chapters.map((ch) => ({
        chapterId: ch.id,
        chunks: buildChapterSegments(ch),
      }));

      const rawSegments: Array<{
        chapterId: string;
        segmentId: string;
        samples: Float32Array;
        rms: number;
        cues: DriverWordCue[];
        trimmedStartMs: number;
      }> = [];

      for (const group of chapterSegmentGroups) {
        for (const chunk of group.chunks) {
          const segRes = await runDriverSegment({
            driver: options.driver,
            segmentId: chunk.segmentId,
            chapterId: group.chapterId,
            text: chunk.text,
            voice: options.voice,
            speakingRate: options.speakingRate,
            workDir,
          });
          if (segRes.warnings?.length) {
            warnings.push(...segRes.warnings);
          }
          const trimmed = trimOuterSilenceWithMargin(
            segRes.samples,
            TARGET_SAMPLE_RATE,
            45,
          );
          const rms = measureActiveRms(trimmed.samples, TARGET_SAMPLE_RATE);
          rawSegments.push({
            chapterId: group.chapterId,
            segmentId: chunk.segmentId,
            samples: trimmed.samples,
            rms,
            cues: segRes.wordCues ?? [],
            trimmedStartMs: trimmed.trimmedStartMs,
          });
        }
      }

      // Compute median/mean active RMS across segments and clamp gain to [0.75, 1.35]
      const validRms = rawSegments.map((s) => s.rms).filter((r) => r > 1e-4);
      const rmsTarget =
        validRms.length > 0
          ? validRms.reduce((a, b) => a + b, 0) / validRms.length
          : 0.14;

      const spliceItems: SpliceItem[] = rawSegments.map((seg, i) => {
        const gain =
          seg.rms > 1e-4
            ? Math.max(0.75, Math.min(1.35, rmsTarget / seg.rms))
            : 1.0;
        const normalizedSamples = scaleSamplesClamped(seg.samples, gain);
        const nextSeg = rawSegments[i + 1];
        const isLastOverall = i === rawSegments.length - 1;
        const isChapterEnd = nextSeg && nextSeg.chapterId !== seg.chapterId;

        const pauseAfterMs = isLastOverall
          ? 1200 // 1.2s trailing silence pad
          : isChapterEnd
            ? 500 // 500ms inter-chapter pause
            : 0; // 20ms crossfade splice within chapter

        return {
          samples: normalizedSamples,
          pauseAfterMs,
        };
      });

      const spliced = spliceSegmentsWithCrossfade(
        spliceItems,
        TARGET_SAMPLE_RATE,
        20,
      );
      finalSamples = spliced.samples;

      // Build chapterHints + offset cues by spliced segmentStartMs
      const chapterBounds = new Map<
        string,
        { startMs: number; endMs: number; cues: DriverWordCue[] }
      >();

      for (let i = 0; i < rawSegments.length; i++) {
        const seg = rawSegments[i];
        const segStart = spliced.segmentStartMs[i] ?? 0;
        const segEnd = spliced.segmentEndMs[i] ?? segStart;
        const entry = chapterBounds.get(seg.chapterId) ?? {
          startMs: segStart,
          endMs: segEnd,
          cues: [],
        };
        entry.startMs = Math.min(entry.startMs, segStart);
        entry.endMs = Math.max(entry.endMs, segEnd);

        for (const cue of seg.cues) {
          const shiftedStart = segStart + Math.max(0, cue.startMs - seg.trimmedStartMs);
          const shiftedEnd = segStart + Math.max(20, cue.endMs - seg.trimmedStartMs);
          entry.cues.push({
            text: cue.text,
            startMs: Math.min(segEnd, shiftedStart),
            endMs: Math.min(segEnd, shiftedEnd),
            isSentenceCue: cue.isSentenceCue,
          });
        }
        chapterBounds.set(seg.chapterId, entry);
      }

      chapterHints = storyboard.chapters.map((ch) => {
        const b = chapterBounds.get(ch.id);
        return {
          chapterId: ch.id,
          startMs: b?.startMs ?? 0,
          endMs: b?.endMs ?? 100,
          cues: b?.cues,
        };
      });
    }

    await writeWavSamples(wavPath, finalSamples, TARGET_SAMPLE_RATE);

    const timeline = alignEpisodeAudio({
      storyboard,
      samples: finalSamples,
      sampleRate: TARGET_SAMPLE_RATE,
      driver: options.driver,
      audioFile: "audio/voiceover.wav",
      chapterHints,
      trailingPadMs: 1200,
    });

    await fs.writeFile(timelinePath, JSON.stringify(timeline, null, 2), "utf-8");

    return {
      ok: true,
      wavPath,
      timelinePath,
      durationMs: timeline.durationMs,
      totalFrames: timeline.totalFrames,
      driver: options.driver,
      chapterTimestamps: timeline.bilibiliTimestamps,
      warnings,
      timeline,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
