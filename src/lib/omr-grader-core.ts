import { OmrBubbleNode, OmrLayout, OmrSetCode } from "@/lib/omr-layout";

export type OmrRowStatus =
  | "ANSWERED"
  | "BLANK"
  | "MULTIPLE_MARK"
  | "LOW_CONFIDENCE";

export interface GradedBubbleMetric {
  label: string;
  meanDarkness: number; // 0..1
  darkPixelRatio: number; // 0..1
  score: number;
  contrastDelta: number;
  isMarked: boolean;
}

export interface GradedQuestionScan {
  qIndex: number;
  questionNumber: number;
  chosen: string[] | null;
  status: OmrRowStatus;
  confidence: number; // 0..1
  bubbles: GradedBubbleMetric[];
}

export interface OmrGrayGradeResult {
  rollNo: string;
  rollConfident: boolean;
  rollColumnValues: string[];
  setCode: OmrSetCode | null;
  setConfidence: number;
  responses: GradedQuestionScan[];
  answeredCount: number;
  blankCount: number;
  multiMarkCount: number;
  lowConfidenceCount: number;
}

interface RawBubbleStats {
  label: string;
  meanDarkness: number;
  darkPixelRatio: number;
  combinedScore: number;
}

function sampleBubbleCore(
  gray: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  bubble: OmrBubbleNode
): RawBubbleStats {
  // Sample ONLY inner core (r * 0.68) to avoid reading the printed ring border
  const innerR = Math.max(2, bubble.rPx * 0.68);
  const outerMinR = bubble.rPx * 1.35;
  const outerMaxR = bubble.rPx * 1.85;

  const x0 = Math.max(0, Math.floor(bubble.cxPx - outerMaxR));
  const x1 = Math.min(width - 1, Math.ceil(bubble.cxPx + outerMaxR));
  const y0 = Math.max(0, Math.floor(bubble.cyPx - outerMaxR));
  const y1 = Math.min(height - 1, Math.ceil(bubble.cyPx + outerMaxR));

  let coreSum = 0;
  let coreCount = 0;
  let bgSum = 0;
  let bgCount = 0;
  const coreLumas: number[] = [];

  const innerR2 = innerR * innerR;
  const outerMinR2 = outerMinR * outerMinR;
  const outerMaxR2 = outerMaxR * outerMaxR;

  for (let y = y0; y <= y1; y++) {
    const dy = y - bubble.cyPx;
    const dy2 = dy * dy;
    const rowOffset = y * width;
    for (let x = x0; x <= x1; x++) {
      const dx = x - bubble.cxPx;
      const d2 = dx * dx + dy2;
      const lum = gray[rowOffset + x];
      if (d2 <= innerR2) {
        coreSum += lum;
        coreCount++;
        coreLumas.push(lum);
      } else if (d2 >= outerMinR2 && d2 <= outerMaxR2) {
        bgSum += lum;
        bgCount++;
      }
    }
  }

  if (coreCount === 0) {
    return {
      label: bubble.label,
      meanDarkness: 0,
      darkPixelRatio: 0,
      combinedScore: 0,
    };
  }

  const localBg = bgCount > 0 ? bgSum / bgCount : 240;
  const avgCore = coreSum / coreCount;
  // Adaptive dark threshold relative to local surrounding paper luma
  const darkCutoff = Math.min(185, localBg * 0.72);
  let darkPixels = 0;
  for (let i = 0; i < coreLumas.length; i++) {
    if (coreLumas[i] < darkCutoff) darkPixels++;
  }

  // Normalized ink darkness compensated for lighting/shadows around the bubble
  const relativeDrop = Math.max(0, (localBg - avgCore) / Math.max(80, localBg));
  const absDarkness = Math.max(0, 1 - avgCore / 255);
  const meanDarkness = Math.min(1, relativeDrop * 0.65 + absDarkness * 0.35);
  const darkPixelRatio = darkPixels / coreCount;
  const combinedScore = meanDarkness * 0.55 + darkPixelRatio * 0.45;

  return {
    label: bubble.label,
    meanDarkness: Number(meanDarkness.toFixed(4)),
    darkPixelRatio: Number(darkPixelRatio.toFixed(4)),
    combinedScore: Number(combinedScore.toFixed(4)),
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function classifyBubbleGroup(
  rawStats: RawBubbleStats[],
  allowMsq: boolean
): {
  markedLabels: string[];
  status: OmrRowStatus;
  confidence: number;
  metrics: GradedBubbleMetric[];
} {
  if (rawStats.length === 0) {
    return { markedLabels: [], status: "BLANK", confidence: 1, metrics: [] };
  }

  const scores = rawStats.map((s) => s.combinedScore);
  // Row baseline using median of lighter bubbles (handles uneven lighting/shadows)
  const sortedAsc = [...scores].sort((a, b) => a - b);
  const baselinePool =
    sortedAsc.length >= 4 ? sortedAsc.slice(0, sortedAsc.length - 1) : sortedAsc;
  const rowBaseline = median(baselinePool);

  // Absolute & contrast thresholds calibrated for ballpoint/gel/pencil fills
  const CONTRAST_MARK_THRESH = 0.22;
  const ABS_MARK_THRESH = 0.28;
  const BORDERLINE_CONTRAST = 0.14;

  const metrics: GradedBubbleMetric[] = rawStats.map((s) => {
    const contrastDelta = Number((s.combinedScore - rowBaseline).toFixed(4));
    const isMarked =
      contrastDelta >= CONTRAST_MARK_THRESH && s.combinedScore >= ABS_MARK_THRESH;
    return {
      label: s.label,
      meanDarkness: s.meanDarkness,
      darkPixelRatio: s.darkPixelRatio,
      score: s.combinedScore,
      contrastDelta,
      isMarked,
    };
  });

  const ranked = [...metrics].sort((a, b) => b.contrastDelta - a.contrastDelta);
  const top1 = ranked[0];
  const top2 = ranked[1];
  const marked = ranked.filter((m) => m.isMarked);

  if (marked.length === 0) {
    // Check borderline faint mark
    if (top1 && top1.contrastDelta >= BORDERLINE_CONTRAST && top1.score >= 0.20) {
      return {
        markedLabels: [top1.label],
        status: "LOW_CONFIDENCE",
        confidence: Number(
          Math.min(0.65, Math.max(0.25, top1.contrastDelta * 2.5)).toFixed(2)
        ),
        metrics,
      };
    }
    return {
      markedLabels: [],
      status: "BLANK",
      confidence: Number(
        Math.min(1, Math.max(0.6, 1 - (top1?.contrastDelta || 0) * 2)).toFixed(2)
      ),
      metrics,
    };
  }

  if (marked.length >= 2 && !allowMsq) {
    return {
      markedLabels: marked.map((m) => m.label),
      status: "MULTIPLE_MARK",
      confidence: 0.35,
      metrics,
    };
  }

  // Single mark (or MSQ multi-mark)
  const margin = top2 ? top1.contrastDelta - top2.contrastDelta : top1.contrastDelta;
  if (marked.length === 1 && top2 && !top2.isMarked && margin < 0.08 && top2.contrastDelta > 0.14) {
    return {
      markedLabels: [top1.label],
      status: "LOW_CONFIDENCE",
      confidence: Number(Math.max(0.35, margin * 4).toFixed(2)),
      metrics,
    };
  }

  const conf = Math.min(0.99, Math.max(0.65, 0.55 + top1.contrastDelta * 0.9));
  return {
    markedLabels: marked.map((m) => m.label),
    status: "ANSWERED",
    confidence: Number(conf.toFixed(2)),
    metrics,
  };
}

/**
 * Pure grayscale pixel bubble grader (zero OpenCV/DOM dependencies).
 * Accepts canonical warped grayscale pixels (WARP_WIDTH x WARP_HEIGHT).
 */
export function gradeOmrGrayBuffer(
  gray: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  layout: OmrLayout
): OmrGrayGradeResult {
  // 1. Decode Roll Number columns (digits 0..9 per column)
  const rollColumnValues: string[] = [];
  let rollConfident = true;

  for (const col of layout.rollColumns) {
    const raw = col.bubbles.map((b) => sampleBubbleCore(gray, width, height, b));
    const cls = classifyBubbleGroup(raw, false);
    if (cls.status === "ANSWERED" && cls.markedLabels.length === 1) {
      rollColumnValues.push(cls.markedLabels[0]);
    } else if (cls.status === "LOW_CONFIDENCE" && cls.markedLabels.length === 1) {
      rollColumnValues.push(cls.markedLabels[0]);
      rollConfident = false;
    } else {
      rollColumnValues.push("?");
      rollConfident = false;
    }
  }
  const rollNo = rollColumnValues.join("");

  // 2. Decode Set Code fallback bubbles (A/B/C/D)
  const setRaw = layout.setBubbles.map((b) =>
    sampleBubbleCore(gray, width, height, b)
  );
  const setCls = classifyBubbleGroup(setRaw, false);
  let setCode: OmrSetCode | null = null;
  if (
    (setCls.status === "ANSWERED" || setCls.status === "LOW_CONFIDENCE") &&
    setCls.markedLabels.length === 1
  ) {
    const lbl = setCls.markedLabels[0];
    if (lbl === "A" || lbl === "B" || lbl === "C" || lbl === "D") {
      setCode = lbl;
    }
  }

  // 3. Grade Answer Rows
  let answeredCount = 0;
  let blankCount = 0;
  let multiMarkCount = 0;
  let lowConfidenceCount = 0;

  const responses: GradedQuestionScan[] = layout.questions.map((qRow, idx) => {
    const raw = qRow.options.map((b) => sampleBubbleCore(gray, width, height, b));
    const cls = classifyBubbleGroup(raw, layout.allowMsq);

    if (cls.status === "ANSWERED") answeredCount++;
    else if (cls.status === "BLANK") blankCount++;
    else if (cls.status === "MULTIPLE_MARK") multiMarkCount++;
    else if (cls.status === "LOW_CONFIDENCE") lowConfidenceCount++;

    return {
      qIndex: idx,
      questionNumber: qRow.questionNumber,
      chosen: cls.markedLabels.length > 0 ? cls.markedLabels : null,
      status: cls.status,
      confidence: cls.confidence,
      bubbles: cls.metrics,
    };
  });

  return {
    rollNo,
    rollConfident,
    rollColumnValues,
    setCode,
    setConfidence: setCls.confidence,
    responses,
    answeredCount,
    blankCount,
    multiMarkCount,
    lowConfidenceCount,
  };
}
