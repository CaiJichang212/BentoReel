import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

export const TARGET_SAMPLE_RATE = 24000;

export interface DecodedWav {
  sampleRate: number;
  channels: number;
  samples: Float32Array;
}

export interface SilenceWindow {
  startSample: number;
  endSample: number;
  midSample: number;
  startMs: number;
  endMs: number;
  midMs: number;
  durationMs: number;
  avgRms: number;
}

export function decodeWavPcm16(buffer: Buffer): DecodedWav {
  if (buffer.length < 44) {
    throw new Error("Invalid WAV buffer: shorter than 44 bytes");
  }
  const riff = buffer.toString("ascii", 0, 4);
  const wave = buffer.toString("ascii", 8, 12);
  if (riff !== "RIFF" || wave !== "WAVE") {
    throw new Error(`Invalid WAV header: ${riff}/${wave}`);
  }

  let offset = 12;
  let audioFormat = 1;
  let channels = 1;
  let sampleRate = TARGET_SAMPLE_RATE;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const chunkBody = offset + 8;

    if (chunkId === "fmt ") {
      if (chunkBody + 16 > buffer.length) {
        throw new Error("Truncated WAV fmt chunk");
      }
      audioFormat = buffer.readUInt16LE(chunkBody);
      channels = buffer.readUInt16LE(chunkBody + 2);
      sampleRate = buffer.readUInt32LE(chunkBody + 4);
      bitsPerSample = buffer.readUInt16LE(chunkBody + 14);
    } else if (chunkId === "data") {
      dataOffset = chunkBody;
      dataSize = Math.min(chunkSize, buffer.length - chunkBody);
      break;
    }

    offset = chunkBody + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0) {
    throw new Error("WAV file missing data chunk");
  }
  if (audioFormat !== 1 || bitsPerSample !== 16) {
    throw new Error(
      `Unsupported WAV format: audioFormat=${audioFormat}, bitsPerSample=${bitsPerSample} (expected PCM 16-bit)`,
    );
  }

  const frameBytes = channels * 2;
  const frameCount = Math.floor(dataSize / frameBytes);
  const samples = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      const s = buffer.readInt16LE(dataOffset + i * frameBytes + ch * 2);
      sum += s / 32768;
    }
    samples[i] = Math.max(-1, Math.min(1, sum / channels));
  }

  return { sampleRate, channels: 1, samples };
}

export function encodeWavPcm16Mono(
  samples: Float32Array,
  sampleRate: number = TARGET_SAMPLE_RATE,
): Buffer {
  const dataLength = samples.length * 2;
  const buffer = Buffer.allocUnsafe(44 + dataLength);

  buffer.write("RIFF", 0, 4, "ascii");
  buffer.writeUInt32LE(36 + dataLength, 4);
  buffer.write("WAVE", 8, 4, "ascii");
  buffer.write("fmt ", 12, 4, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, 4, "ascii");
  buffer.writeUInt32LE(dataLength, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const intVal = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    buffer.writeInt16LE(intVal, 44 + i * 2);
  }

  return buffer;
}

export async function readWavSamples(filePath: string): Promise<DecodedWav> {
  const buf = await fs.readFile(filePath);
  return decodeWavPcm16(buf);
}

export async function writeWavSamples(
  filePath: string,
  samples: Float32Array,
  sampleRate: number = TARGET_SAMPLE_RATE,
): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const wav = encodeWavPcm16Mono(samples, sampleRate);
  await fs.writeFile(filePath, wav);
}

export async function normalizeAudioToWav24kMono(
  inputPath: string,
  outputPath: string,
): Promise<DecodedWav> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await runFfmpeg([
    "-y",
    "-i",
    inputPath,
    "-ar",
    String(TARGET_SAMPLE_RATE),
    "-ac",
    "1",
    "-sample_fmt",
    "s16",
    "-c:a",
    "pcm_s16le",
    outputPath,
  ]);
  return readWavSamples(outputPath);
}

export function runFfmpeg(args: string[]): Promise<void> {
  const ffmpegBin = process.env.BENTOREEL_FFMPEG_BIN?.trim() || "ffmpeg";
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegBin, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    proc.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on("error", (err) => {
      reject(new Error(`Failed to spawn ffmpeg (${ffmpegBin}): ${err.message}`));
    });
    proc.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `ffmpeg exited with code ${code}: ${stderr.slice(-800).trim()}`,
          ),
        );
      }
    });
  });
}

export function measureActiveRms(
  samples: Float32Array,
  sampleRate: number = TARGET_SAMPLE_RATE,
): number {
  const winSize = Math.max(1, Math.round(sampleRate * 0.02));
  const noiseFloor = 0.006; // ~ -44 dBFS
  let activeSumSq = 0;
  let activeCount = 0;
  let totalSumSq = 0;

  for (let i = 0; i < samples.length; i += winSize) {
    const end = Math.min(samples.length, i + winSize);
    let winSumSq = 0;
    for (let j = i; j < end; j++) {
      const s = samples[j];
      winSumSq += s * s;
    }
    const count = end - i;
    totalSumSq += winSumSq;
    const winRms = Math.sqrt(winSumSq / count);
    if (winRms >= noiseFloor) {
      activeSumSq += winSumSq;
      activeCount += count;
    }
  }

  if (activeCount > 0) {
    return Math.sqrt(activeSumSq / activeCount);
  }
  return samples.length > 0 ? Math.sqrt(totalSumSq / samples.length) : 0;
}

export function scaleSamplesClamped(
  samples: Float32Array,
  gain: number,
): Float32Array {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] * gain;
    // Soft limit near +/-0.98 to avoid harsh clipping
    if (v > 0.98) {
      out[i] = 0.98 + 0.02 * Math.tanh((v - 0.98) / 0.02);
    } else if (v < -0.98) {
      out[i] = -0.98 - 0.02 * Math.tanh((-v - 0.98) / 0.02);
    } else {
      out[i] = v;
    }
  }
  return out;
}

export function findSilenceWindows(
  samples: Float32Array,
  sampleRate: number = TARGET_SAMPLE_RATE,
  minSilenceMs = 90,
  thresholdLinear = 0.012,
): SilenceWindow[] {
  const winMs = 10;
  const winSamples = Math.max(1, Math.round((sampleRate * winMs) / 1000));
  const numFrames = Math.floor(samples.length / winSamples);
  const windows: SilenceWindow[] = [];

  let inSilence = false;
  let startFrame = 0;
  let rmsSum = 0;
  let frameCount = 0;

  for (let f = 0; f < numFrames; f++) {
    const offset = f * winSamples;
    let sumSq = 0;
    for (let i = 0; i < winSamples; i++) {
      const s = samples[offset + i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / winSamples);
    const isSilent = rms <= thresholdLinear;

    if (isSilent) {
      if (!inSilence) {
        inSilence = true;
        startFrame = f;
        rmsSum = rms;
        frameCount = 1;
      } else {
        rmsSum += rms;
        frameCount += 1;
      }
    } else if (inSilence) {
      const durationMs = frameCount * winMs;
      if (durationMs >= minSilenceMs) {
        const startSample = startFrame * winSamples;
        const endSample = f * winSamples;
        const midSample = Math.floor((startSample + endSample) / 2);
        windows.push({
          startSample,
          endSample,
          midSample,
          startMs: (startSample / sampleRate) * 1000,
          endMs: (endSample / sampleRate) * 1000,
          midMs: (midSample / sampleRate) * 1000,
          durationMs,
          avgRms: rmsSum / frameCount,
        });
      }
      inSilence = false;
    }
  }

  if (inSilence) {
    const durationMs = frameCount * winMs;
    if (durationMs >= minSilenceMs) {
      const startSample = startFrame * winSamples;
      const endSample = numFrames * winSamples;
      const midSample = Math.floor((startSample + endSample) / 2);
      windows.push({
        startSample,
        endSample,
        midSample,
        startMs: (startSample / sampleRate) * 1000,
        endMs: (endSample / sampleRate) * 1000,
        midMs: (midSample / sampleRate) * 1000,
        durationMs,
        avgRms: rmsSum / frameCount,
      });
    }
  }

  return windows;
}

/**
 * Finds the best natural silence boundary near the start/end of a segment so splicing doesn't chop breath tails.
 */
export function trimOuterSilenceWithMargin(
  samples: Float32Array,
  sampleRate: number = TARGET_SAMPLE_RATE,
  keepMarginMs = 45,
  thresholdLinear = 0.009,
): { samples: Float32Array; trimmedStartMs: number; trimmedEndMs: number } {
  if (samples.length === 0) {
    return { samples, trimmedStartMs: 0, trimmedEndMs: 0 };
  }
  const winSamples = Math.max(1, Math.round(sampleRate * 0.01));
  const marginSamples = Math.round((sampleRate * keepMarginMs) / 1000);

  let firstActive = -1;
  let lastActive = -1;

  for (let i = 0; i < samples.length; i += winSamples) {
    const end = Math.min(samples.length, i + winSamples);
    let sumSq = 0;
    for (let j = i; j < end; j++) {
      sumSq += samples[j] * samples[j];
    }
    const rms = Math.sqrt(sumSq / (end - i));
    if (rms > thresholdLinear) {
      if (firstActive < 0) firstActive = i;
      lastActive = end;
    }
  }

  if (firstActive < 0) {
    return { samples, trimmedStartMs: 0, trimmedEndMs: 0 };
  }

  const startIdx = Math.max(0, firstActive - marginSamples);
  const endIdx = Math.min(samples.length, lastActive + marginSamples);
  return {
    samples: samples.subarray(startIdx, endIdx),
    trimmedStartMs: (startIdx / sampleRate) * 1000,
    trimmedEndMs: ((samples.length - endIdx) / sampleRate) * 1000,
  };
}

export interface SpliceItem {
  samples: Float32Array;
  pauseAfterMs: number;
}

export interface SplicedAudioResult {
  samples: Float32Array;
  segmentStartMs: number[];
  segmentEndMs: number[];
}

/**
 * Splices normalized segments with 20ms linear crossfade when gap is 0, or inserts explicit silence pauses
 * with 20ms fade-in/fade-out edges.
 */
export function spliceSegmentsWithCrossfade(
  items: SpliceItem[],
  sampleRate: number = TARGET_SAMPLE_RATE,
  crossfadeMs = 20,
): SplicedAudioResult {
  if (items.length === 0) {
    return {
      samples: new Float32Array(0),
      segmentStartMs: [],
      segmentEndMs: [],
    };
  }

  const fadeSamples = Math.max(1, Math.round((sampleRate * crossfadeMs) / 1000));
  const chunks: Float32Array[] = [];
  const segmentStartMs: number[] = [];
  const segmentEndMs: number[] = [];

  let cursorSamples = 0;

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const seg = new Float32Array(item.samples);

    // Apply micro fade-in/out on edges when joining across explicit pauses
    const edgeFade = Math.min(fadeSamples, Math.floor(seg.length / 4));
    if (idx > 0 && items[idx - 1].pauseAfterMs > 0 && edgeFade > 0) {
      for (let i = 0; i < edgeFade; i++) {
        seg[i] *= i / edgeFade;
      }
    }
    if (item.pauseAfterMs > 0 && edgeFade > 0) {
      for (let i = 0; i < edgeFade; i++) {
        seg[seg.length - 1 - i] *= i / edgeFade;
      }
    }

    if (idx === 0 || items[idx - 1].pauseAfterMs > 0) {
      segmentStartMs.push((cursorSamples / sampleRate) * 1000);
      chunks.push(seg);
      cursorSamples += seg.length;
      segmentEndMs.push((cursorSamples / sampleRate) * 1000);
    } else {
      // Zero-gap splice: 20ms linear crossfade into previous chunk
      const prevChunk = chunks[chunks.length - 1];
      const overlap = Math.min(
        fadeSamples,
        Math.floor(prevChunk.length / 2),
        Math.floor(seg.length / 2),
      );
      if (overlap > 0) {
        const startOffset = cursorSamples - overlap;
        segmentStartMs.push((startOffset / sampleRate) * 1000);
        const prevTailStart = prevChunk.length - overlap;
        for (let i = 0; i < overlap; i++) {
          const alpha = i / overlap;
          prevChunk[prevTailStart + i] =
            prevChunk[prevTailStart + i] * (1 - alpha) + seg[i] * alpha;
        }
        const remainder = seg.subarray(overlap);
        chunks.push(remainder);
        cursorSamples += remainder.length;
        segmentEndMs.push((cursorSamples / sampleRate) * 1000);
      } else {
        segmentStartMs.push((cursorSamples / sampleRate) * 1000);
        chunks.push(seg);
        cursorSamples += seg.length;
        segmentEndMs.push((cursorSamples / sampleRate) * 1000);
      }
    }

    if (item.pauseAfterMs > 0) {
      const pauseSamples = Math.round((sampleRate * item.pauseAfterMs) / 1000);
      if (pauseSamples > 0) {
        chunks.push(new Float32Array(pauseSamples));
        cursorSamples += pauseSamples;
      }
    }
  }

  const out = new Float32Array(cursorSamples);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }

  return { samples: out, segmentStartMs, segmentEndMs };
}

export function computeRmsEnvelope(
  samples: Float32Array,
  sampleRate: number = TARGET_SAMPLE_RATE,
  hopMs = 50,
): { hopMs: number; values: number[] } {
  const hopSamples = Math.max(1, Math.round((sampleRate * hopMs) / 1000));
  const rawValues: number[] = [];
  let maxRms = 1e-6;

  for (let i = 0; i < samples.length; i += hopSamples) {
    const end = Math.min(samples.length, i + hopSamples);
    let sumSq = 0;
    for (let j = i; j < end; j++) {
      sumSq += samples[j] * samples[j];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - i));
    rawValues.push(rms);
    if (rms > maxRms) maxRms = rms;
  }

  const values = rawValues.map((v) =>
    Number(Math.max(0, Math.min(1, v / maxRms)).toFixed(4)),
  );
  return { hopMs, values };
}
