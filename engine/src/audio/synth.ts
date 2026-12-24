import type { SfxKind } from "../schema/index.js";

export const BUNDLED_AUDIO_SAMPLE_RATE = 24000;

export const SFX_DURATION_SEC: Record<SfxKind, number> = {
  whoosh: 0.24,
  tactile: 0.08,
  glass: 0.36,
  chapter: 0.5,
};

export const AMBIENT_BGM_DURATION_SEC = 16;

function encodePcm16MonoWav(
  samples: Float32Array,
  sampleRate: number = BUNDLED_AUDIO_SAMPLE_RATE,
): Uint8Array {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 =
      clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(44 + i * 2, int16, true);
  }

  return new Uint8Array(buffer);
}

// Deterministic xorshift32 PRNG for subtle noise shaping (zero Math.random)
function createDeterministicNoise(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 0xffffffff) * 2 - 1;
  };
}

function synthesizeWhooshSamples(sampleRate: number): Float32Array {
  const duration = SFX_DURATION_SEC.whoosh;
  const total = Math.round(duration * sampleRate);
  const out = new Float32Array(total);
  const nextRand = createDeterministicNoise(0x5a17c301);

  let lp1 = 0;
  let lp2 = 0;
  let phase = 0;

  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const u = i / (total - 1);
    // Smooth asymmetric bell envelope
    const env = Math.sin(Math.PI * Math.pow(u, 0.72));
    // Airy swept bandpass noise + subtle pitch glide
    const cutoffNorm = 0.03 + 0.22 * Math.sin(Math.PI * u);
    const white = nextRand();
    lp1 += cutoffNorm * (white - lp1);
    lp2 += cutoffNorm * (lp1 - lp2);
    const band = lp1 - lp2;

    const freq = 180 + 460 * Math.sin(Math.PI * u);
    phase += (2 * Math.PI * freq) / sampleRate;
    const airTone = Math.sin(phase) * 0.14;

    out[i] = env * (band * 0.95 + airTone) * 0.65;
  }
  return out;
}

function synthesizeTactileSamples(sampleRate: number): Float32Array {
  const duration = SFX_DURATION_SEC.tactile;
  const total = Math.round(duration * sampleRate);
  const out = new Float32Array(total);
  const nextRand = createDeterministicNoise(0x91e2b713);

  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const attack = Math.min(1, i / (0.002 * sampleRate));
    const body =
      Math.sin(2 * Math.PI * 520 * t) * Math.exp(-t * 85) * 0.5 +
      Math.sin(2 * Math.PI * 1480 * t) * Math.exp(-t * 140) * 0.35;
    const transient = nextRand() * Math.exp(-t * 320) * 0.25;
    out[i] = attack * (body + transient) * 0.72;
  }
  return out;
}

function synthesizeGlassSamples(sampleRate: number): Float32Array {
  const duration = SFX_DURATION_SEC.glass;
  const total = Math.round(duration * sampleRate);
  const out = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const attack = Math.min(1, i / (0.005 * sampleRate));
    const p1 = Math.sin(2 * Math.PI * 987.77 * t) * Math.exp(-t * 9.5) * 0.45;
    const p2 = Math.sin(2 * Math.PI * 1480.0 * t) * Math.exp(-t * 12.5) * 0.28;
    const p3 = Math.sin(2 * Math.PI * 2469.4 * t) * Math.exp(-t * 18.0) * 0.16;
    const tailFade = 1 - Math.pow(i / (total - 1), 6);
    out[i] = attack * tailFade * (p1 + p2 + p3) * 0.65;
  }
  return out;
}

function synthesizeChapterSamples(sampleRate: number): Float32Array {
  const duration = SFX_DURATION_SEC.chapter;
  const total = Math.round(duration * sampleRate);
  const out = new Float32Array(total);

  // Warm fifth + octave editorial swell (A3 + E4 + A4 + C#5)
  const freqs = [220, 329.63, 440, 554.37];
  const weights = [0.38, 0.26, 0.22, 0.14];

  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const u = i / (total - 1);
    const attack = Math.min(1, i / (0.025 * sampleRate));
    const decay = Math.exp(-t * 5.2) * (1 - Math.pow(u, 4));
    let sum = 0;
    for (let k = 0; k < freqs.length; k++) {
      sum += Math.sin(2 * Math.PI * freqs[k] * t) * weights[k];
    }
    out[i] = attack * decay * sum * 0.72;
  }
  return out;
}

function synthesizeAmbientBgmSamples(sampleRate: number): Float32Array {
  // Exact 16-second loop where every partial completes an integer number of cycles
  const duration = AMBIENT_BGM_DURATION_SEC;
  const total = duration * sampleRate;
  const out = new Float32Array(total);

  // Frequencies chosen as exact multiples of 1/16 Hz for seamless zero-click loop
  const partials = [
    { freq: 110.0, amp: 0.26, lfoCycles: 1 }, // A2 (1760 cycles)
    { freq: 165.0, amp: 0.18, lfoCycles: 2 }, // E3 (2640 cycles)
    { freq: 220.0, amp: 0.14, lfoCycles: 3 }, // A3 (3520 cycles)
    { freq: 277.0, amp: 0.08, lfoCycles: 2 }, // ~C#4 (4432 cycles)
    { freq: 330.0, amp: 0.09, lfoCycles: 1 }, // E4 (5280 cycles)
    { freq: 440.0, amp: 0.05, lfoCycles: 4 }, // A4 (7040 cycles)
  ];

  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const phaseLoop = (2 * Math.PI * i) / total;
    let sample = 0;
    for (let k = 0; k < partials.length; k++) {
      const p = partials[k];
      const mod = 0.72 + 0.28 * Math.sin(p.lfoCycles * phaseLoop + k * 0.9);
      sample += Math.sin(2 * Math.PI * p.freq * t) * p.amp * mod;
    }
    out[i] = sample * 0.45;
  }

  return out;
}

export function synthesizeSfxWavBytes(kind: SfxKind): Uint8Array {
  switch (kind) {
    case "whoosh":
      return encodePcm16MonoWav(
        synthesizeWhooshSamples(BUNDLED_AUDIO_SAMPLE_RATE),
      );
    case "tactile":
      return encodePcm16MonoWav(
        synthesizeTactileSamples(BUNDLED_AUDIO_SAMPLE_RATE),
      );
    case "glass":
      return encodePcm16MonoWav(
        synthesizeGlassSamples(BUNDLED_AUDIO_SAMPLE_RATE),
      );
    case "chapter":
      return encodePcm16MonoWav(
        synthesizeChapterSamples(BUNDLED_AUDIO_SAMPLE_RATE),
      );
  }
}

export function synthesizeAmbientBgmWavBytes(): Uint8Array {
  return encodePcm16MonoWav(
    synthesizeAmbientBgmSamples(BUNDLED_AUDIO_SAMPLE_RATE),
  );
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString(
      "base64",
    );
  }
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(""));
}

export function wavBytesToDataUri(bytes: Uint8Array): string {
  return `data:audio/wav;base64,${uint8ToBase64(bytes)}`;
}

const sfxUriCache = new Map<SfxKind, string>();
let ambientBgmUriCache: string | null = null;

export function bundledSfxDataUri(kind: SfxKind): string {
  const cached = sfxUriCache.get(kind);
  if (cached) return cached;
  const uri = wavBytesToDataUri(synthesizeSfxWavBytes(kind));
  sfxUriCache.set(kind, uri);
  return uri;
}

export function bundledAmbientBgmDataUri(): string {
  if (ambientBgmUriCache) return ambientBgmUriCache;
  ambientBgmUriCache = wavBytesToDataUri(synthesizeAmbientBgmWavBytes());
  return ambientBgmUriCache;
}
