export interface OcrQualityAssessment {
  ok: boolean;
  reason?: string;
  repeatedPhrase?: string;
  noiseRatio: number;
  wordCount: number;
  charCount: number;
}

const JUNK_SYMBOL_REGEX = /[@#$%^&*~|<>{}[\]\\_`=+©®™€£¥§¶•\uFFFD]/g;

/**
 * Validates extracted OCR text before allowing "Text ready" or Stage 2 generation.
 * Blocks empty/tiny text, repeated 4+ word phrases (2+ times), and excessive noise symbols.
 */
export function assessOcrTextQuality(text: string): OcrQualityAssessment {
  const trimmed = (text || "").trim();
  const nonWsChars = trimmed.replace(/\s+/g, "");
  const charCount = nonWsChars.length;

  if (charCount < 20) {
    return {
      ok: false,
      reason: "Scan unclear — crop tighter or retake in bright light",
      noiseRatio: 0,
      wordCount: trimmed ? trimmed.split(/\s+/).length : 0,
      charCount,
    };
  }

  const tokens = trimmed
    .split(/\s+/)
    .map((t) =>
      t
        .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
        .toLowerCase()
    )
    .filter(Boolean);

  const wordCount = tokens.length;
  if (wordCount < 4) {
    return {
      ok: false,
      reason: "Scan unclear — crop tighter or retake in bright light",
      noiseRatio: 0,
      wordCount,
      charCount,
    };
  }

  // Detect any repeated 4-word phrase occurring 2+ non-overlapping times
  const phraseLastIndex = new Map<string, number>();
  const phraseHits = new Map<string, number>();
  for (let i = 0; i <= tokens.length - 4; i++) {
    const phrase = `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]} ${tokens[i + 3]}`;
    if (phrase.replace(/\s+/g, "").length < 8) continue;

    const prevIdx = phraseLastIndex.get(phrase);
    if (prevIdx === undefined) {
      phraseLastIndex.set(phrase, i);
      phraseHits.set(phrase, 1);
    } else if (i - prevIdx >= 4) {
      const nextCount = (phraseHits.get(phrase) || 1) + 1;
      phraseLastIndex.set(phrase, i);
      phraseHits.set(phrase, nextCount);
      if (nextCount >= 2) {
        return {
          ok: false,
          reason: "Scan unclear — crop tighter or retake in bright light",
          repeatedPhrase: phrase,
          noiseRatio: 0,
          wordCount,
          charCount,
        };
      }
    }
  }

  // Detect excessive noise symbols or replacement glyphs
  const junkMatches = nonWsChars.match(JUNK_SYMBOL_REGEX) || [];
  const replacementCount = (nonWsChars.match(/\uFFFD/g) || []).length;
  const noiseRatio = charCount > 0 ? junkMatches.length / charCount : 0;

  if (replacementCount >= 2 || (junkMatches.length >= 8 && noiseRatio > 0.12)) {
    return {
      ok: false,
      reason: "Scan unclear — crop tighter or retake in bright light",
      noiseRatio: Number(noiseRatio.toFixed(3)),
      wordCount,
      charCount,
    };
  }

  return {
    ok: true,
    noiseRatio: Number(noiseRatio.toFixed(3)),
    wordCount,
    charCount,
  };
}
