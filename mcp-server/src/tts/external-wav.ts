import fs from "node:fs/promises";
import path from "node:path";
import { normalizeAudioToWav24kMono } from "../aligner/wav-utils.js";
import { TtsDriverError, type TtsSegmentResult } from "./types.js";

export async function loadExternalWav(
  externalWavPath: string,
  normalizedOutPath: string,
): Promise<TtsSegmentResult> {
  const resolved = path.resolve(externalWavPath);
  try {
    await fs.access(resolved);
  } catch {
    throw new TtsDriverError({
      code: "FILE_NOT_FOUND",
      driver: "external-wav",
      message: `External audio file not found: ${resolved}`,
      hint: "Provide a valid absolute or workspace-relative path to externalWavPath.",
    });
  }

  const decoded = await normalizeAudioToWav24kMono(resolved, normalizedOutPath);
  return {
    samples: decoded.samples,
    sampleRate: decoded.sampleRate,
  };
}
