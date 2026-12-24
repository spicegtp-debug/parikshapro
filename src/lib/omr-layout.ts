export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

// Canonical warped image resolution (~169 DPI, exact 210:297 A4 aspect ratio)
export const WARP_WIDTH = 1400;
export const WARP_HEIGHT = 1980;

export type OmrSetCode = "A" | "B" | "C" | "D";
export type OmrOptionLabel = "A" | "B" | "C" | "D" | "E";

export interface OmrRectMm {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface OmrFiducialPoint {
  id: "TL" | "TR" | "BR" | "BL";
  cxMm: number;
  cyMm: number;
  sizeMm: number;
  quietZoneMm: number;
  cxPx: number;
  cyPx: number;
}

export interface OmrBubbleNode {
  label: string;
  cxMm: number;
  cyMm: number;
  rMm: number;
  cxPx: number;
  cyPx: number;
  rPx: number;
}

export interface OmrQuestionRowLayout {
  questionNumber: number;
  colIndex: number;
  rowIndexInCol: number;
  qNumXMm: number;
  qNumYMm: number;
  options: OmrBubbleNode[];
}

export interface OmrRollDigitColumn {
  digitIndex: number;
  boxXMm: number;
  boxYMm: number;
  boxSizeMm: number;
  bubbles: OmrBubbleNode[]; // digits 0..9
}

export interface OmrLayoutConfig {
  questionCount: number;
  optionCount?: 4 | 5;
  layoutVersion?: "v1";
  rollDigits?: 4 | 6;
  allowMsq?: boolean;
}

export interface OmrLayout {
  layoutVersion: "v1";
  questionCount: number;
  optionCount: 4 | 5;
  rollDigits: 4 | 6;
  allowMsq: boolean;
  warpWidth: number;
  warpHeight: number;
  colCount: number;
  rowsPerCol: number;
  fiducials: [
    OmrFiducialPoint,
    OmrFiducialPoint,
    OmrFiducialPoint,
    OmrFiducialPoint
  ];
  qrBox: OmrRectMm & { xPx: number; yPx: number; widthPx: number; heightPx: number };
  headerTitleBox: OmrRectMm;
  setBubbles: OmrBubbleNode[];
  rollColumns: OmrRollDigitColumn[];
  questions: OmrQuestionRowLayout[];
  footerNoteYMm: number;
  bounds: {
    safeMarginMm: number;
    answerGrid: OmrRectMm;
  };
}

export class OmrLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OmrLayoutError";
  }
}

export function mmToPx(xMm: number, yMm: number): { xPx: number; yPx: number } {
  return {
    xPx: Number(((xMm / A4_WIDTH_MM) * WARP_WIDTH).toFixed(2)),
    yPx: Number(((yMm / A4_HEIGHT_MM) * WARP_HEIGHT).toFixed(2)),
  };
}

export function pxToMm(xPx: number, yPx: number): { xMm: number; yMm: number } {
  return {
    xMm: Number(((xPx / WARP_WIDTH) * A4_WIDTH_MM).toFixed(3)),
    yMm: Number(((yPx / WARP_HEIGHT) * A4_HEIGHT_MM).toFixed(3)),
  };
}

export function mmRadiusToPx(rMm: number): number {
  const pxPerMm = (WARP_WIDTH / A4_WIDTH_MM + WARP_HEIGHT / A4_HEIGHT_MM) / 2;
  return Number((rMm * pxPerMm).toFixed(2));
}

export interface DecodedOmrQr {
  valid: true;
  paperId: string;
  setCode: OmrSetCode;
  layoutVersion: "v1";
  questionCount: number;
}

export function encodeOmrQr({
  paperId,
  setCode,
  layoutVersion = "v1",
  questionCount,
}: {
  paperId: string;
  setCode: OmrSetCode;
  layoutVersion?: "v1";
  questionCount: number;
}): string {
  const safeId = (paperId || "paper").replace(/\|/g, "_").trim();
  const safeCount = Math.max(1, Math.min(200, Math.round(questionCount)));
  return `PP1|${safeId}|${setCode}|${layoutVersion}|${safeCount}`;
}

export function decodeOmrQr(rawPayload: string | null | undefined): DecodedOmrQr | null {
  if (!rawPayload || typeof rawPayload !== "string") return null;
  const parts = rawPayload.trim().split("|");
  if (parts.length !== 5) return null;
  const [prefix, paperId, setRaw, verRaw, countRaw] = parts;
  if (prefix !== "PP1" || !paperId.trim()) return null;
  if (setRaw !== "A" && setRaw !== "B" && setRaw !== "C" && setRaw !== "D") {
    return null;
  }
  if (verRaw !== "v1") return null;
  const qCount = Number(countRaw);
  if (!Number.isInteger(qCount) || qCount < 1 || qCount > 200) return null;
  return {
    valid: true,
    paperId: paperId.trim(),
    setCode: setRaw,
    layoutVersion: "v1",
    questionCount: qCount,
  };
}

function rectsOverlap(a: OmrRectMm, b: OmrRectMm): boolean {
  return (
    a.xMm < b.xMm + b.widthMm &&
    a.xMm + a.widthMm > b.xMm &&
    a.yMm < b.yMm + b.heightMm &&
    a.yMm + a.heightMm > b.yMm
  );
}

function bubbleToRect(b: OmrBubbleNode): OmrRectMm {
  return {
    xMm: b.cxMm - b.rMm,
    yMm: b.cyMm - b.rMm,
    widthMm: b.rMm * 2,
    heightMm: b.rMm * 2,
  };
}

function makeBubble(
  label: string,
  cxMm: number,
  cyMm: number,
  rMm: number
): OmrBubbleNode {
  const { xPx, yPx } = mmToPx(cxMm, cyMm);
  return {
    label,
    cxMm: Number(cxMm.toFixed(3)),
    cyMm: Number(cyMm.toFixed(3)),
    rMm: Number(rMm.toFixed(3)),
    cxPx: xPx,
    cyPx: yPx,
    rPx: mmRadiusToPx(rMm),
  };
}

export function computeOmrLayout(config: OmrLayoutConfig): OmrLayout {
  const questionCount = Math.round(config.questionCount);
  if (!Number.isFinite(questionCount) || questionCount < 1 || questionCount > 200) {
    throw new OmrLayoutError(
      `OMR layout supports 1 to 200 questions per A4 sheet (received ${config.questionCount}).`
    );
  }

  const optionCount: 4 | 5 = config.optionCount === 5 ? 5 : 4;
  const rollDigits: 4 | 6 = config.rollDigits === 4 ? 4 : 6;
  const allowMsq = Boolean(config.allowMsq);
  const layoutVersion = config.layoutVersion || "v1";

  // 4 Registration Fiducial Squares (8mm x 8mm, inset 14mm center -> edge 10..18mm)
  const fidSize = 8;
  const fidInset = 14;
  const quiet = 6;
  const fidDefs: Array<{ id: "TL" | "TR" | "BR" | "BL"; cx: number; cy: number }> = [
    { id: "TL", cx: fidInset, cy: fidInset },
    { id: "TR", cx: A4_WIDTH_MM - fidInset, cy: fidInset },
    { id: "BR", cx: A4_WIDTH_MM - fidInset, cy: A4_HEIGHT_MM - fidInset },
    { id: "BL", cx: fidInset, cy: A4_HEIGHT_MM - fidInset },
  ];
  const fiducials = fidDefs.map((f) => {
    const px = mmToPx(f.cx, f.cy);
    return {
      id: f.id,
      cxMm: f.cx,
      cyMm: f.cy,
      sizeMm: fidSize,
      quietZoneMm: quiet,
      cxPx: px.xPx,
      cyPx: px.yPx,
    };
  }) as OmrLayout["fiducials"];

  // Header QR box (top-right inside safe fiducial margin)
  const qrRect: OmrRectMm = { xMm: 162, yMm: 11, widthMm: 24, heightMm: 24 };
  const qrTL = mmToPx(qrRect.xMm, qrRect.yMm);
  const qrBR = mmToPx(
    qrRect.xMm + qrRect.widthMm,
    qrRect.yMm + qrRect.heightMm
  );

  const headerTitleBox: OmrRectMm = {
    xMm: 24,
    yMm: 11,
    widthMm: 134,
    heightMm: 24,
  };

  // Candidate Roll Number Grid (left metadata panel, y: 38..81mm)
  const rollColumns: OmrRollDigitColumn[] = [];
  const rollStartX = 28;
  const rollColStep = 8.2;
  const rollBoxY = 38;
  const rollBoxSize = 5.4;
  const rollBubbleStartY = 46.2;
  const rollBubbleStepY = 3.6;
  const rollBubbleR = 1.5;

  for (let d = 0; d < rollDigits; d++) {
    const cxMm = rollStartX + d * rollColStep + rollBoxSize / 2;
    const bubbles: OmrBubbleNode[] = [];
    for (let val = 0; val <= 9; val++) {
      bubbles.push(
        makeBubble(
          String(val),
          cxMm,
          rollBubbleStartY + val * rollBubbleStepY,
          rollBubbleR
        )
      );
    }
    rollColumns.push({
      digitIndex: d,
      boxXMm: rollStartX + d * rollColStep,
      boxYMm: rollBoxY,
      boxSizeMm: rollBoxSize,
      bubbles,
    });
  }

  // Set Code Fallback Bubbles (A, B, C, D) in right metadata panel
  const setLabels: OmrSetCode[] = ["A", "B", "C", "D"];
  const setBubbles: OmrBubbleNode[] = setLabels.map((lbl, idx) =>
    makeBubble(lbl, 94 + idx * 11, 46, 2.3)
  );

  // Answer Bubble Grid (y: 86..270mm, x: 22..188mm)
  const gridRect: OmrRectMm = {
    xMm: 22,
    yMm: 86,
    widthMm: 166,
    heightMm: 184,
  };

  const colCount =
    questionCount <= 30
      ? 2
      : questionCount <= 60
      ? 3
      : questionCount <= 120
      ? 4
      : 5;
  const rowsPerCol = Math.ceil(questionCount / colCount);

  const colGapMm = colCount >= 5 ? 2.6 : 4.0;
  const colWidthMm =
    (gridRect.widthMm - (colCount - 1) * colGapMm) / colCount;
  const qNumReserveMm = colCount >= 5 ? 6.8 : 8.5;
  const bubbleAreaWidthMm = colWidthMm - qNumReserveMm;
  const optStepMm = bubbleAreaWidthMm / optionCount;

  // Row pitch cleanly guarantees bubble radius >= 2.0mm even at 200 Q (40 rows/col -> 4.6mm pitch)
  const maxAllowedRowPitch = gridRect.heightMm / Math.max(1, rowsPerCol);
  const rowPitchMm = Math.min(8.5, maxAllowedRowPitch);
  const bubbleR = Math.min(
    2.55,
    Math.max(2.0, Math.min((rowPitchMm - 0.55) / 2, (optStepMm - 0.55) / 2))
  );

  if (
    bubbleR < 2.0 ||
    bubbleR * 2 + 0.35 > rowPitchMm ||
    bubbleR * 2 + 0.35 > optStepMm
  ) {
    throw new OmrLayoutError(
      `Cannot fit ${questionCount} questions (${optionCount} options) cleanly on single A4 sheet without crowding.`
    );
  }

  const optLabels: OmrOptionLabel[] =
    optionCount === 5 ? ["A", "B", "C", "D", "E"] : ["A", "B", "C", "D"];

  const questions: OmrQuestionRowLayout[] = [];
  for (let i = 0; i < questionCount; i++) {
    const colIndex = Math.floor(i / rowsPerCol);
    const rowIndexInCol = i % rowsPerCol;
    const colX = gridRect.xMm + colIndex * (colWidthMm + colGapMm);
    const cyMm = gridRect.yMm + rowPitchMm * (rowIndexInCol + 0.5);

    const options = optLabels.map((lbl, optIdx) => {
      const cxMm = colX + qNumReserveMm + optStepMm * (optIdx + 0.5);
      return makeBubble(lbl, cxMm, cyMm, bubbleR);
    });

    questions.push({
      questionNumber: i + 1,
      colIndex,
      rowIndexInCol,
      qNumXMm: colX + qNumReserveMm * 0.45,
      qNumYMm: cyMm,
      options,
    });
  }

  const layout: OmrLayout = {
    layoutVersion,
    questionCount,
    optionCount,
    rollDigits,
    allowMsq,
    warpWidth: WARP_WIDTH,
    warpHeight: WARP_HEIGHT,
    colCount,
    rowsPerCol,
    fiducials,
    qrBox: {
      ...qrRect,
      xPx: qrTL.xPx,
      yPx: qrTL.yPx,
      widthPx: Number((qrBR.xPx - qrTL.xPx).toFixed(2)),
      heightPx: Number((qrBR.yPx - qrTL.yPx).toFixed(2)),
    },
    headerTitleBox,
    setBubbles,
    rollColumns,
    questions,
    footerNoteYMm: 274.5,
    bounds: {
      safeMarginMm: 10,
      answerGrid: gridRect,
    },
  };

  assertLayoutGeometrySafe(layout);
  return layout;
}

export function assertLayoutGeometrySafe(layout: OmrLayout): void {
  const safeMinX = 10;
  const safeMaxX = A4_WIDTH_MM - 10;
  const safeMinY = 10;
  const safeMaxY = A4_HEIGHT_MM - 10;

  const fidRects: OmrRectMm[] = layout.fiducials.map((f) => ({
    xMm: f.cxMm - f.sizeMm / 2,
    yMm: f.cyMm - f.sizeMm / 2,
    widthMm: f.sizeMm,
    heightMm: f.sizeMm,
  }));

  const checkInBounds = (rect: OmrRectMm, label: string) => {
    if (
      rect.xMm < safeMinX - 0.1 ||
      rect.yMm < safeMinY - 0.1 ||
      rect.xMm + rect.widthMm > safeMaxX + 0.1 ||
      rect.yMm + rect.heightMm > safeMaxY + 0.1
    ) {
      throw new OmrLayoutError(`${label} exceeds A4 safe print margins.`);
    }
    for (let i = 0; i < fidRects.length; i++) {
      if (rectsOverlap(rect, fidRects[i])) {
        throw new OmrLayoutError(`${label} overlaps fiducial ${layout.fiducials[i].id}.`);
      }
    }
  };

  checkInBounds(layout.qrBox, "QR Box");
  checkInBounds(layout.bounds.answerGrid, "Answer Grid");

  if (rectsOverlap(layout.qrBox, layout.bounds.answerGrid)) {
    throw new OmrLayoutError("QR Box overlaps Answer Grid.");
  }

  for (const sb of layout.setBubbles) {
    const r = bubbleToRect(sb);
    checkInBounds(r, `Set Bubble ${sb.label}`);
    if (rectsOverlap(r, layout.bounds.answerGrid) || rectsOverlap(r, layout.qrBox)) {
      throw new OmrLayoutError(`Set Bubble ${sb.label} overlaps another zone.`);
    }
  }

  for (const col of layout.rollColumns) {
    for (const rb of col.bubbles) {
      const r = bubbleToRect(rb);
      checkInBounds(r, `Roll D${col.digitIndex}:${rb.label}`);
      if (rectsOverlap(r, layout.bounds.answerGrid) || rectsOverlap(r, layout.qrBox)) {
        throw new OmrLayoutError(`Roll bubble overlaps another zone.`);
      }
    }
  }

  // Check pairwise neighbor bubble clearance inside answer grid
  for (let i = 0; i < layout.questions.length; i++) {
    const row = layout.questions[i];
    for (let j = 0; j < row.options.length; j++) {
      const b = row.options[j];
      if (b.rMm < 2.0) {
        throw new OmrLayoutError(`Bubble Q${row.questionNumber}${b.label} radius < 2.0mm.`);
      }
      if (j > 0) {
        const prev = row.options[j - 1];
        const dist = Math.hypot(b.cxMm - prev.cxMm, b.cyMm - prev.cyMm);
        if (dist <= b.rMm + prev.rMm + 0.15) {
          throw new OmrLayoutError(
            `Horizontal overlap on Q${row.questionNumber} (${prev.label}/${b.label}).`
          );
        }
      }
      if (i > 0 && layout.questions[i - 1].colIndex === row.colIndex) {
        const above = layout.questions[i - 1].options[j];
        const distV = Math.hypot(b.cxMm - above.cxMm, b.cyMm - above.cyMm);
        if (distV <= b.rMm + above.rMm + 0.15) {
          throw new OmrLayoutError(
            `Vertical overlap between Q${i} and Q${row.questionNumber}.`
          );
        }
      }
    }
  }
}
