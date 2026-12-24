import fs from "node:fs/promises";
import path from "node:path";
import {
  encodeWavPcm16Mono,
  normalizeAudioToWav24kMono,
} from "../aligner/wav-utils.js";
import {
  TtsDriverError,
  type TtsSegmentRequest,
  type TtsSegmentResult,
} from "./types.js";

interface GeminiInlinePart {
  inlineData?: {
    mimeType?: string;
    data?: string;
  };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiInlinePart[];
    };
  }>;
  error?: {
    code?: number;
    message?: string;
  };
}

export function getGeminiCredentials() {
  const apiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim();
  const model =
    process.env.BENTOREEL_GEMINI_TTS_MODEL?.trim() ||
    "gemini-2.5-flash-preview-tts";
  const defaultVoice =
    process.env.BENTOREEL_GEMINI_TTS_VOICE?.trim() || "Kore";

  if (!apiKey) {
    throw new TtsDriverError({
      code: "MISSING_CREDENTIALS",
      driver: "google-gemini",
      message:
        "Missing Google Gemini API key (GEMINI_API_KEY or GOOGLE_API_KEY).",
      hint: "Set GEMINI_API_KEY or GOOGLE_API_KEY in the MCP server environment, or use 'edge-tts' / 'external-wav'.",
    });
  }

  return { apiKey, model, defaultVoice };
}

function parsePcmRateFromMime(mimeType: string): number {
  const match = /rate=(\d+)/i.exec(mimeType);
  if (match) {
    const rate = Number(match[1]);
    if (Number.isFinite(rate) && rate >= 8000 && rate <= 96000) {
      return rate;
    }
  }
  return 24000;
}

export function pcm16LeBufferToFloat32(pcm: Buffer): Float32Array {
  const count = Math.floor(pcm.length / 2);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = Math.max(-1, Math.min(1, pcm.readInt16LE(i * 2) / 32768));
  }
  return out;
}

export async function synthesizeGeminiSegment(
  req: TtsSegmentRequest,
): Promise<TtsSegmentResult> {
  const { apiKey, model, defaultVoice } = getGeminiCredentials();
  const voiceName = req.voice?.trim() || defaultVoice;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = {
    contents: [
      {
        parts: [
          {
            text: req.text,
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName,
          },
        },
      },
    },
  };

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new TtsDriverError({
      code: "NETWORK_ERROR",
      driver: "google-gemini",
      message: `Gemini TTS HTTP request failed: ${(err as Error).message}`,
      hint: "Verify network connectivity and GEMINI_API_KEY.",
    });
  }

  const json = (await res.json().catch(() => null)) as GeminiResponse | null;
  if (!res.ok || !json || json.error) {
    throw new TtsDriverError({
      code: "API_ERROR",
      driver: "google-gemini",
      message: `Gemini TTS failed (${res.status}): ${json?.error?.message ?? res.statusText}`,
      hint: "Verify GEMINI_API_KEY, model name, and prebuilt voice availability.",
    });
  }

  const parts = json.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((p) => p.inlineData?.data);
  if (!audioPart?.inlineData?.data) {
    throw new TtsDriverError({
      code: "EMPTY_AUDIO",
      driver: "google-gemini",
      message: "Gemini TTS returned no inlineData audio part.",
      hint: "Check prompt text and responseModalities=['AUDIO'] support on the model.",
    });
  }

  const mimeType = audioPart.inlineData.mimeType || "audio/L16;codec=pcm;rate=24000";
  const rawBuf = Buffer.from(audioPart.inlineData.data, "base64");
  const rawPath = path.join(req.workDir, `${req.segmentId}.raw.wav`);
  const normPath = path.join(req.workDir, `${req.segmentId}.wav`);

  if (mimeType.toLowerCase().includes("l16") || mimeType.toLowerCase().includes("pcm")) {
    const rate = parsePcmRateFromMime(mimeType);
    const floatSamples = pcm16LeBufferToFloat32(rawBuf);
    const wavBuf = encodeWavPcm16Mono(floatSamples, rate);
    await fs.writeFile(rawPath, wavBuf);
  } else {
    await fs.writeFile(rawPath, rawBuf);
  }

  const decoded = await normalizeAudioToWav24kMono(rawPath, normPath);
  return {
    samples: decoded.samples,
    sampleRate: decoded.sampleRate,
  };
}
