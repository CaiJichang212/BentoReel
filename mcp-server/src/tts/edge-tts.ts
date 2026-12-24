import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import type { DriverWordCue } from "../aligner/viterbi-aligner.js";
import { normalizeAudioToWav24kMono } from "../aligner/wav-utils.js";
import {
  TtsDriverError,
  type TtsSegmentRequest,
  type TtsSegmentResult,
} from "./types.js";

export interface EdgeTtsCommand {
  command: string;
  baseArgs: string[];
}

function checkExecutableOnPath(binName: string): Promise<string | null> {
  return new Promise((resolve) => {
    const proc = spawn("which", [binName], {
      stdio: ["ignore", "pipe", "ignore"],
    });
    let stdout = "";
    proc.stdout?.on("data", (c: Buffer) => {
      stdout += c.toString();
    });
    proc.on("error", () => resolve(null));
    proc.on("close", (code) => {
      const resolved = stdout.trim();
      resolve(code === 0 && resolved ? resolved : null);
    });
  });
}

export async function resolveEdgeTtsCommand(): Promise<EdgeTtsCommand> {
  const override = process.env.BENTOREEL_EDGE_TTS_BIN?.trim();
  if (override) {
    return { command: override, baseArgs: [] };
  }

  const edgePath = await checkExecutableOnPath("edge-tts");
  if (edgePath) {
    return { command: edgePath, baseArgs: [] };
  }

  const uvxPath = await checkExecutableOnPath("uvx");
  if (uvxPath) {
    return { command: uvxPath, baseArgs: ["--from", "edge-tts", "edge-tts"] };
  }

  throw new TtsDriverError({
    code: "EDGE_TTS_NOT_FOUND",
    driver: "edge-tts",
    message:
      "Could not locate edge-tts binary (checked BENTOREEL_EDGE_TTS_BIN, edge-tts on PATH, and uvx).",
    hint: "Install edge-tts or uv (uvx --from edge-tts edge-tts), or set BENTOREEL_EDGE_TTS_BIN, or use 'external-wav'.",
  });
}

function parseVttTimestampMs(raw: string): number {
  const cleaned = raw.trim().replace(",", ".");
  const parts = cleaned.split(":");
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    return Math.round((h * 3600 + m * 60 + s) * 1000);
  }
  if (parts.length === 2) {
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    return Math.round((m * 60 + s) * 1000);
  }
  return 0;
}

/**
 * Parses WebVTT output from edge-tts, supporting both fine-grained word cues and
 * edge-tts >= 7.x sentence-level cues (flagged with isSentenceCue).
 */
export function parseVttCues(vttText: string): DriverWordCue[] {
  const lines = vttText.replace(/\r\n/g, "\n").split("\n");
  const cues: DriverWordCue[] = [];
  const timeRegex =
    /(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})/;

  let i = 0;
  while (i < lines.length) {
    const match = timeRegex.exec(lines[i]);
    if (match) {
      const startMs = parseVttTimestampMs(match[1]);
      const endMs = Math.max(startMs + 20, parseVttTimestampMs(match[2]));
      const textLines: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== "") {
        textLines.push(lines[i].trim());
        i++;
      }
      const text = textLines.join(" ").replace(/<[^>]+>/g, "").trim();
      if (text) {
        cues.push({ text, startMs, endMs, isSentenceCue: false });
      }
    }
    i++;
  }

  // Detect edge-tts >= 7.x sentence-level cues (avg token length > 4 chars or multi-word CJK sentence cues)
  if (cues.length > 0) {
    const avgLen =
      cues.reduce((sum, c) => sum + c.text.length, 0) / cues.length;
    const isSentenceLevel = avgLen > 4.5;
    if (isSentenceLevel) {
      for (const cue of cues) {
        cue.isSentenceCue = true;
      }
    }
  }

  return cues;
}

function formatEdgeRate(speakingRate?: number): string {
  const rate = Math.max(0.5, Math.min(2.0, speakingRate ?? 1.0));
  const pct = Math.round((rate - 1) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

export async function synthesizeEdgeTtsSegment(
  req: TtsSegmentRequest,
): Promise<TtsSegmentResult> {
  const cmd = await resolveEdgeTtsCommand();
  const voice = req.voice?.trim() || "zh-CN-YunxiNeural";
  const rateFlag = formatEdgeRate(req.speakingRate);

  const mediaPath = path.join(req.workDir, `${req.segmentId}.mp3`);
  const vttPath = path.join(req.workDir, `${req.segmentId}.vtt`);
  const wavPath = path.join(req.workDir, `${req.segmentId}.wav`);

  const args = [
    ...cmd.baseArgs,
    "--voice",
    voice,
    "--rate",
    rateFlag,
    "--text",
    req.text,
    "--write-media",
    mediaPath,
    "--write-subtitles",
    vttPath,
  ];

  await new Promise<void>((resolve, reject) => {
    const proc = spawn(cmd.command, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    proc.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on("error", (err) => {
      reject(
        new TtsDriverError({
          code: "SPAWN_ERROR",
          driver: "edge-tts",
          message: `Failed to execute edge-tts: ${err.message}`,
          hint: "Ensure edge-tts or uvx is executable.",
        }),
      );
    });
    proc.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new TtsDriverError({
            code: "SYNTHESIS_FAILED",
            driver: "edge-tts",
            message: `edge-tts exited with code ${code}: ${stderr.slice(-600).trim()}`,
            hint: "Check network access to Edge TTS service and voice name.",
          }),
        );
      }
    });
  });

  const decoded = await normalizeAudioToWav24kMono(mediaPath, wavPath);
  let wordCues: DriverWordCue[] = [];
  const warnings: string[] = [];

  try {
    const vttText = await fs.readFile(vttPath, "utf-8");
    wordCues = parseVttCues(vttText);
    if (wordCues.some((c) => c.isSentenceCue)) {
      warnings.push(
        `edge-tts emitted sentence-level VTT cues for ${req.segmentId}; applied sub-cue spoken-unit interpolation + RMS breath snapping.`,
      );
    }
  } catch {
    warnings.push(
      `No VTT subtitle file emitted by edge-tts for ${req.segmentId}; falling back to Viterbi pause-to-beat alignment.`,
    );
  }

  return {
    samples: decoded.samples,
    sampleRate: decoded.sampleRate,
    wordCues,
    warnings,
  };
}
