const CJK_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/;
const TOKEN_REGEX =
  /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]|[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

export interface SpokenToken {
  text: string;
  weight: number;
  startIndex: number;
  endIndex: number;
}

/**
 * Tokenizes prose into speakable units (each CJK character = 1 unit, each Latin/numeric word = 1 unit,
 * with phonetic duration weight used for proportional word timing).
 */
export function tokenizeSpokenUnits(text: string): SpokenToken[] {
  const tokens: SpokenToken[] = [];
  if (!text) return tokens;
  const re = new RegExp(TOKEN_REGEX.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const tokenText = match[0];
    const isCjk = CJK_REGEX.test(tokenText);
    const weight = isCjk ? 1.0 : Math.max(1.0, Math.min(3.5, tokenText.length * 0.45));
    tokens.push({
      text: tokenText,
      weight,
      startIndex: match.index,
      endIndex: match.index + tokenText.length,
    });
  }
  return tokens;
}

/**
 * Counts spoken units in text (each CJK character = 1 unit, each Latin/numeric token = 1 unit).
 */
export function countSpokenUnits(text: string): number {
  return tokenizeSpokenUnits(text).length;
}

/**
 * Estimates narration duration in seconds from spoken units and structural pauses.
 */
export function estimateDurationSeconds(params: {
  totalUnits: number;
  beatCount: number;
  chapterCount: number;
  speakingRate?: number;
}): number {
  const rate = Math.max(0.5, Math.min(2.0, params.speakingRate ?? 1.0));
  const speechSec = params.totalUnits / (4.15 * rate);
  const beatPauses = Math.max(0, params.beatCount - params.chapterCount) * 0.18;
  const chapterPauses = Math.max(0, params.chapterCount - 1) * 0.5;
  const tailPad = 1.2;
  return Number((speechSec + beatPauses + chapterPauses + tailPad).toFixed(2));
}
