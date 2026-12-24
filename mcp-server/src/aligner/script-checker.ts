import fs from "node:fs/promises";
import path from "node:path";
import { StoryboardSchema, type Storyboard } from "@bentoreel/engine";
import { countSpokenUnits, estimateDurationSeconds } from "./spoken-units.js";

export interface CheckScriptOptions {
  episodeDir: string;
  maxSubUnits?: number;
}

export interface ScriptCheckIssue {
  chapterId: string;
  beatId?: string;
  code: string;
  message: string;
}

export interface MissingAnchorInfo {
  chapterId: string;
  beatId: string;
  anchorWord: string;
}

export interface CheckScriptResult {
  ok: boolean;
  errors: ScriptCheckIssue[];
  warnings: ScriptCheckIssue[];
  stats: {
    chapterCount: number;
    beatCount: number;
    totalUnits: number;
    estimatedDurationSec: number;
    missingAnchors: MissingAnchorInfo[];
  };
}

const FORBIDDEN_SPOKEN_PATTERNS: Array<{
  code: string;
  regex: RegExp;
  label: string;
}> = [
  { code: "FORBIDDEN_PERCENT", regex: /%/, label: "'%'" },
  { code: "FORBIDDEN_DOLLAR", regex: /\$/, label: "'$'" },
  { code: "FORBIDDEN_ASCII_ARROW", regex: /->/, label: "'->'" },
  { code: "FORBIDDEN_UNICODE_ARROW", regex: /→/, label: "'→'" },
  { code: "FORBIDDEN_GTE", regex: />=/, label: "'>='" },
  { code: "FORBIDDEN_LTE", regex: /<=/, label: "'<='" },
  { code: "FORBIDDEN_NEQ", regex: /!=/, label: "'!='" },
  { code: "FORBIDDEN_EQ", regex: /==/, label: "'=='" },
  { code: "FORBIDDEN_AND", regex: /&&/, label: "'&&'" },
  { code: "FORBIDDEN_OR", regex: /\|\|/, label: "'||'" },
  { code: "FORBIDDEN_MD_BOLD", regex: /\*\*/, label: "markdown '**'" },
  { code: "FORBIDDEN_MD_CODE", regex: /`/, label: "markdown '`'" },
];

export function lintStoryboard(
  storyboard: Storyboard,
  maxSubUnits = 56,
): CheckScriptResult {
  const errors: ScriptCheckIssue[] = [];
  const warnings: ScriptCheckIssue[] = [];
  const missingAnchors: MissingAnchorInfo[] = [];

  const seenBeatIds = new Set<string>();
  const seenChapterIds = new Set<string>();

  let beatCount = 0;
  let totalUnits = 0;

  for (const chapter of storyboard.chapters) {
    if (seenChapterIds.has(chapter.id)) {
      errors.push({
        chapterId: chapter.id,
        code: "DUPLICATE_CHAPTER_ID",
        message: `Duplicate chapter id "${chapter.id}"`,
      });
    }
    seenChapterIds.add(chapter.id);

    for (const beat of chapter.beats) {
      beatCount += 1;
      if (seenBeatIds.has(beat.id)) {
        errors.push({
          chapterId: chapter.id,
          beatId: beat.id,
          code: "DUPLICATE_BEAT_ID",
          message: `Duplicate beat id "${beat.id}"`,
        });
      }
      seenBeatIds.add(beat.id);

      for (const rule of FORBIDDEN_SPOKEN_PATTERNS) {
        if (rule.regex.test(beat.spokenText)) {
          errors.push({
            chapterId: chapter.id,
            beatId: beat.id,
            code: rule.code,
            message: `Beat "${beat.id}" spokenText contains forbidden token ${rule.label}; rewrite as speakable prose.`,
          });
        }
      }

      if (/^\s*#{1,6}\s+/.test(beat.spokenText)) {
        errors.push({
          chapterId: chapter.id,
          beatId: beat.id,
          code: "FORBIDDEN_MD_HEADING",
          message: `Beat "${beat.id}" spokenText contains markdown heading syntax '#'.`,
        });
      }

      for (const anchor of beat.anchorWords) {
        if (!anchor || !beat.spokenText.includes(anchor)) {
          missingAnchors.push({
            chapterId: chapter.id,
            beatId: beat.id,
            anchorWord: anchor,
          });
          errors.push({
            chapterId: chapter.id,
            beatId: beat.id,
            code: "MISSING_ANCHOR_WORD",
            message: `Beat "${beat.id}" anchorWord "${anchor}" is not a substring of spokenText.`,
          });
        }
      }

      const spokenUnits = countSpokenUnits(beat.spokenText);
      totalUnits += spokenUnits;

      const screenUnits = countSpokenUnits(beat.screenText);
      if (screenUnits > maxSubUnits) {
        warnings.push({
          chapterId: chapter.id,
          beatId: beat.id,
          code: "SCREEN_TEXT_TOO_LONG",
          message: `Beat "${beat.id}" screenText has ${screenUnits} spoken units (limit ${maxSubUnits}).`,
        });
      }
    }
  }

  const estimatedDurationSec = estimateDurationSeconds({
    totalUnits,
    beatCount,
    chapterCount: storyboard.chapters.length,
  });

  if (estimatedDurationSec < 180 || estimatedDurationSec > 480) {
    warnings.push({
      chapterId: storyboard.chapters[0]?.id ?? "episode",
      code: "DURATION_OUTSIDE_TARGET",
      message: `Estimated duration is ${estimatedDurationSec}s (${(estimatedDurationSec / 60).toFixed(1)} min), outside flagship 180–480s (3–8 min) target.`,
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      chapterCount: storyboard.chapters.length,
      beatCount,
      totalUnits,
      estimatedDurationSec,
      missingAnchors,
    },
  };
}

export async function checkScript(
  options: CheckScriptOptions,
): Promise<CheckScriptResult> {
  const episodeDir = path.resolve(options.episodeDir);
  const storyboardPath = path.join(episodeDir, "storyboard.json");
  const raw = await fs.readFile(storyboardPath, "utf-8");
  const parsed = StoryboardSchema.parse(JSON.parse(raw));
  return lintStoryboard(parsed, options.maxSubUnits ?? 56);
}
