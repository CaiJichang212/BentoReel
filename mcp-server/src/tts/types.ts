import type { TtsDriver } from "@bentoreel/engine";
import type { DriverWordCue } from "../aligner/viterbi-aligner.js";

export class TtsDriverError extends Error {
  readonly code: string;
  readonly driver: TtsDriver;
  readonly hint: string;

  constructor(params: {
    code: string;
    driver: TtsDriver;
    message: string;
    hint: string;
  }) {
    super(params.message);
    this.name = "TtsDriverError";
    this.code = params.code;
    this.driver = params.driver;
    this.hint = params.hint;
  }

  toJSON() {
    return {
      code: this.code,
      driver: this.driver,
      message: this.message,
      hint: this.hint,
    };
  }
}

export interface TtsSegmentRequest {
  segmentId: string;
  chapterId: string;
  text: string;
  voice?: string;
  speakingRate?: number;
  workDir: string;
}

export interface TtsSegmentResult {
  samples: Float32Array;
  sampleRate: number;
  wordCues?: DriverWordCue[];
  warnings?: string[];
}
