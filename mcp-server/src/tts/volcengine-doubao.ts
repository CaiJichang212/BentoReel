import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { DriverWordCue } from "../aligner/viterbi-aligner.js";
import { normalizeAudioToWav24kMono } from "../aligner/wav-utils.js";
import {
  TtsDriverError,
  type TtsSegmentRequest,
  type TtsSegmentResult,
} from "./types.js";

interface VolcengineFrontendWord {
  word?: string;
  start_time?: number;
  end_time?: number;
}

interface VolcengineApiResponse {
  code?: number;
  message?: string;
  data?: string;
  addition?: {
    duration?: string;
    frontend?: string;
  };
}

export function getVolcengineCredentials() {
  const appId = process.env.VOLCENGINE_TTS_APPID?.trim();
  const accessToken = process.env.VOLCENGINE_TTS_ACCESS_TOKEN?.trim();
  const cluster =
    process.env.VOLCENGINE_TTS_CLUSTER?.trim() || "volcano_tts";
  const defaultVoice =
    process.env.VOLCENGINE_TTS_VOICE?.trim() ||
    "zh_male_beijingxiaoye_moon_bigtts";
  const endpoint =
    process.env.VOLCENGINE_TTS_ENDPOINT?.trim() ||
    "https://openspeech.bytedance.com/api/v1/tts";

  if (!appId || !accessToken) {
    throw new TtsDriverError({
      code: "MISSING_CREDENTIALS",
      driver: "volcengine-doubao",
      message:
        "Missing Volcengine Doubao TTS credentials (VOLCENGINE_TTS_APPID / VOLCENGINE_TTS_ACCESS_TOKEN).",
      hint: "Set VOLCENGINE_TTS_APPID and VOLCENGINE_TTS_ACCESS_TOKEN (and optionally VOLCENGINE_TTS_CLUSTER, VOLCENGINE_TTS_VOICE), or use 'edge-tts' / 'external-wav'.",
    });
  }

  return { appId, accessToken, cluster, defaultVoice, endpoint };
}

export function parseVolcengineFrontendCues(
  frontendRaw: string | undefined,
): DriverWordCue[] {
  if (!frontendRaw) return [];
  try {
    const parsed = JSON.parse(frontendRaw) as {
      words?: VolcengineFrontendWord[];
    };
    if (!Array.isArray(parsed.words)) return [];
    const cues: DriverWordCue[] = [];
    for (const w of parsed.words) {
      if (
        typeof w.word === "string" &&
        w.word.trim() &&
        typeof w.start_time === "number" &&
        typeof w.end_time === "number"
      ) {
        // Volcengine returns seconds in frontend.words
        const startMs = Math.round(w.start_time * 1000);
        const endMs = Math.max(startMs + 20, Math.round(w.end_time * 1000));
        cues.push({
          text: w.word.trim(),
          startMs,
          endMs,
          isSentenceCue: false,
        });
      }
    }
    return cues;
  } catch {
    return [];
  }
}

export async function synthesizeVolcengineSegment(
  req: TtsSegmentRequest,
): Promise<TtsSegmentResult> {
  const creds = getVolcengineCredentials();
  const voiceType = req.voice?.trim() || creds.defaultVoice;
  const speedRatio = Math.max(0.5, Math.min(2.0, req.speakingRate ?? 1.0));

  const payload = {
    app: {
      appid: creds.appId,
      token: creds.accessToken,
      cluster: creds.cluster,
    },
    user: {
      uid: "bentoreel-mcp",
    },
    audio: {
      voice_type: voiceType,
      encoding: "wav",
      speed_ratio: speedRatio,
      rate: 24000,
    },
    request: {
      reqid: crypto.randomUUID(),
      text: req.text,
      text_type: "plain",
      operation: "query",
      with_frontend: 1,
      frontend_type: "unitTson",
    },
  };

  let res: Response;
  try {
    res = await fetch(creds.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer;${creds.accessToken}`,
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new TtsDriverError({
      code: "NETWORK_ERROR",
      driver: "volcengine-doubao",
      message: `Volcengine TTS HTTP request failed: ${(err as Error).message}`,
      hint: "Verify network connectivity and VOLCENGINE_TTS_ENDPOINT.",
    });
  }

  const json = (await res.json().catch(() => null)) as
    | VolcengineApiResponse
    | null;

  if (!res.ok || !json || (json.code !== undefined && json.code !== 3000)) {
    throw new TtsDriverError({
      code: "API_ERROR",
      driver: "volcengine-doubao",
      message: `Volcengine TTS failed (${res.status}, code=${json?.code ?? "unknown"}): ${json?.message ?? res.statusText}`,
      hint: "Check VOLCENGINE_TTS_APPID, VOLCENGINE_TTS_ACCESS_TOKEN, VOLCENGINE_TTS_CLUSTER, and voice_type.",
    });
  }

  if (!json.data) {
    throw new TtsDriverError({
      code: "EMPTY_AUDIO",
      driver: "volcengine-doubao",
      message: "Volcengine TTS returned no audio payload.",
      hint: "Ensure request text is non-empty and voice_type is authorized.",
    });
  }

  const rawPath = path.join(req.workDir, `${req.segmentId}.raw.wav`);
  const normPath = path.join(req.workDir, `${req.segmentId}.wav`);
  await fs.writeFile(rawPath, Buffer.from(json.data, "base64"));
  const decoded = await normalizeAudioToWav24kMono(rawPath, normPath);
  const wordCues = parseVolcengineFrontendCues(json.addition?.frontend);

  return {
    samples: decoded.samples,
    sampleRate: decoded.sampleRate,
    wordCues,
  };
}
