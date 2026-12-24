export interface InspectFramesOptions {
  episodeDir: string;
  includeCovers?: boolean;
  extraFrames?: number[];
}

export type AstViolationRule =
  | "non-deterministic-api"
  | "css-animation"
  | "tailwind-animation"
  | "unguarded-network"
  | "missing-anchor";

export interface AstViolation {
  file: string;
  line: number;
  column: number;
  rule: AstViolationRule;
  symbol: string;
  message: string;
}

export type DomViolationType =
  | "text-truncation"
  | "viewport-overflow"
  | "camera-rig-overflow"
  | "sibling-overlap"
  | "broken-image"
  | "render-error";

export interface DomViolation {
  frame: number;
  target: "video" | "cover16x9" | "cover4x3";
  label: string;
  type: DomViolationType;
  selector: string;
  message: string;
  bounds?: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
  details?: Record<string, unknown>;
}

export interface CoverSafeAreaViolation {
  cover: "Cover16x9" | "Cover4x3";
  width: number;
  height: number;
  selector: string;
  message: string;
  elementBounds: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  };
  safeAreaBounds: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  };
}

export interface SampledFrameSpec {
  frame: number;
  chapterId?: string;
  label: string;
  mmss: string;
  reason: string;
}

export interface CapturedFrameTile {
  label: string;
  sublabel: string;
  width: number;
  height: number;
  pngBuffer: Buffer;
  hasViolation: boolean;
}

export interface InspectFramesResult {
  ok: boolean;
  episodeDir: string;
  episodeId: string;
  astViolations: AstViolation[];
  domViolations: DomViolation[];
  coverSafeAreaViolations: CoverSafeAreaViolation[];
  contactSheetPath: string;
  reportPath: string;
  inspectedFrameCount: number;
  sampledFrames: SampledFrameSpec[];
  warnings: string[];
}
