"use client";

import React, { useMemo } from "react";
import QRCode from "qrcode";
import { toInstituteTitleCase } from "@/lib/format";
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  computeOmrLayout,
  encodeOmrQr,
  OmrSetCode,
} from "@/lib/omr-layout";
import { ExamPaper, InstituteBranding } from "@/types/schema";

interface OmrSheetProps {
  paper: ExamPaper;
  branding: InstituteBranding;
  setCode?: OmrSetCode;
  prefillRollNo?: string;
  prefillStudentName?: string;
}

function buildQrSvgPath(
  payload: string,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): string {
  try {
    const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
    const size = qr.modules.size;
    const quietMm = 1.6;
    const avail = Math.min(boxW, boxH) - quietMm * 2;
    const modSize = avail / size;
    const startX = boxX + (boxW - avail) / 2;
    const startY = boxY + (boxH - avail) / 2;

    const cmds: string[] = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (qr.modules.get(r, c)) {
          const x = (startX + c * modSize).toFixed(3);
          const y = (startY + r * modSize).toFixed(3);
          const s = (modSize + 0.02).toFixed(3);
          cmds.push(`M${x},${y}h${s}v${s}h-${s}z`);
        }
      }
    }
    return cmds.join("");
  } catch {
    return "";
  }
}

export default function OmrSheet({
  paper,
  branding,
  setCode,
  prefillRollNo = "",
  prefillStudentName = "",
}: OmrSheetProps) {
  const objectiveQuestions = useMemo(
    () =>
      (paper.questions || []).filter(
        (q) =>
          (q.questionType || "mcq") === "mcq" &&
          q.cbtType !== "NUMERICAL_VALUE"
      ),
    [paper.questions]
  );

  const hasNumericalQuestions = useMemo(
    () =>
      (paper.questions || []).some(
        (q) => q.cbtType === "NUMERICAL_VALUE"
      ),
    [paper.questions]
  );

  const allowMsq = useMemo(
    () =>
      (paper.questions || []).some((q) => q.cbtType === "MSQ") ||
      Boolean(paper.markingScheme?.msqScoring),
    [paper.questions, paper.markingScheme]
  );

  const totalQuestions = Math.max(
    1,
    Math.min(200, objectiveQuestions.length || paper.questions.length || 1)
  );
  const effectiveSet: OmrSetCode = setCode || "A";

  const layout = useMemo(
    () =>
      computeOmrLayout({
        questionCount: totalQuestions,
        optionCount: 4,
        layoutVersion: "v1",
        rollDigits: 6,
        allowMsq,
      }),
    [totalQuestions, allowMsq]
  );

  const qrPayload = useMemo(
    () =>
      encodeOmrQr({
        paperId: paper.id,
        setCode: effectiveSet,
        layoutVersion: "v1",
        questionCount: totalQuestions,
      }),
    [paper.id, effectiveSet, totalQuestions]
  );

  const qrPath = useMemo(
    () =>
      buildQrSvgPath(
        qrPayload,
        layout.qrBox.xMm,
        layout.qrBox.yMm,
        layout.qrBox.widthMm,
        layout.qrBox.heightMm
      ),
    [qrPayload, layout.qrBox]
  );

  const instituteName = toInstituteTitleCase(
    branding.instituteName || "ParikshaPro Academy"
  );
  const examLabel = branding.examTitle || paper.title;
  const cleanRoll = prefillRollNo.replace(/\D/g, "").slice(0, layout.rollDigits);

  return (
    <div className="omr-a4-page mx-auto w-full max-w-[210mm] bg-white text-slate-900 print:max-w-none">
      {hasNumericalQuestions && (
        <div className="no-print mb-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <strong>Note:</strong> Numerical Value (NVT/NAT) questions on this exam
          are CBT-only and are excluded from printable OMR bubbles ({totalQuestions}{" "}
          objective items rendered).
        </div>
      )}
      {allowMsq && (
        <div className="no-print mb-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs text-blue-900">
          <strong>MSQ Mode Active:</strong> Multiple shaded bubbles per row are
          scored as Multi-Select answers by the OMR scanner.
        </div>
      )}

      <div className="rounded-lg border border-slate-300 bg-white shadow-xs print:rounded-none print:border-0 print:shadow-none">
        <svg
          viewBox={`0 0 ${A4_WIDTH_MM} ${A4_HEIGHT_MM}`}
          className="block h-auto w-full bg-white select-none print:h-[297mm] print:w-[210mm]"
          role="img"
          aria-label={`Calibrated A4 OMR Sheet for ${examLabel}`}
        >
          {/* Pure White Page Base */}
          <rect x="0" y="0" width={A4_WIDTH_MM} height={A4_HEIGHT_MM} fill="#FFFFFF" />

          {/* 4 Corner Registration Fiducial Squares (pure #000000 with >= 6mm white quiet zone) */}
          {layout.fiducials.map((f) => (
            <rect
              key={f.id}
              x={f.cxMm - f.sizeMm / 2}
              y={f.cyMm - f.sizeMm / 2}
              width={f.sizeMm}
              height={f.sizeMm}
              fill="#000000"
            />
          ))}

          {/* Header Metadata Frame */}
          <rect
            x={layout.headerTitleBox.xMm}
            y={layout.headerTitleBox.yMm}
            width={layout.headerTitleBox.widthMm}
            height={layout.headerTitleBox.heightMm}
            rx="1.5"
            fill="#FFFFFF"
            stroke="#334155"
            strokeWidth="0.35"
          />
          <text
            x={layout.headerTitleBox.xMm + 3.5}
            y={layout.headerTitleBox.yMm + 5.8}
            fontSize="4.6"
            fontWeight="800"
            fill="#0F172A"
          >
            {instituteName.slice(0, 44)}
          </text>
          <text
            x={layout.headerTitleBox.xMm + 3.5}
            y={layout.headerTitleBox.yMm + 10.6}
            fontSize="3.3"
            fontWeight="700"
            fill="#1E293B"
          >
            {examLabel.slice(0, 56)} — OMR SHEET ({totalQuestions} Q)
          </text>
          <text
            x={layout.headerTitleBox.xMm + 3.5}
            y={layout.headerTitleBox.yMm + 16.5}
            fontSize="2.9"
            fontWeight="600"
            fill="#334155"
          >
            Candidate Name: {prefillStudentName ? prefillStudentName : "__________________________________________"}
          </text>
          <text
            x={layout.headerTitleBox.xMm + 3.5}
            y={layout.headerTitleBox.yMm + 21.4}
            fontSize="2.7"
            fill="#475569"
          >
            Date: _______________   Batch: _______________   Sign: _______________
          </text>

          {/* Header QR Box (top-right inside safe fiducials) */}
          <rect
            x={layout.qrBox.xMm}
            y={layout.qrBox.yMm}
            width={layout.qrBox.widthMm}
            height={layout.qrBox.heightMm}
            fill="#FFFFFF"
            stroke="#334155"
            strokeWidth="0.35"
          />
          {qrPath && <path d={qrPath} fill="#000000" />}

          {/* Roll Number Bubble Grid Panel */}
          <rect
            x="24"
            y="36.5"
            width="58"
            height="46.5"
            rx="1.5"
            fill="#FFFFFF"
            stroke="#475569"
            strokeWidth="0.35"
          />
          <text x="27" y="39.8" fontSize="2.7" fontWeight="700" fill="#0F172A">
            ROLL NUMBER
          </text>
          {layout.rollColumns.map((col) => {
            const preDigit = cleanRoll[col.digitIndex];
            return (
              <g key={col.digitIndex}>
                <rect
                  x={col.boxXMm}
                  y={col.boxYMm + 2.2}
                  width={col.boxSizeMm}
                  height={4.4}
                  fill="#FFFFFF"
                  stroke="#334155"
                  strokeWidth="0.3"
                />
                {preDigit && (
                  <text
                    x={col.boxXMm + col.boxSizeMm / 2}
                    y={col.boxYMm + 5.2}
                    textAnchor="middle"
                    fontSize="2.9"
                    fontWeight="800"
                    fill="#000000"
                  >
                    {preDigit}
                  </text>
                )}
                {col.bubbles.map((b) => {
                  const isPreFilled = preDigit === b.label;
                  return (
                    <g key={`${col.digitIndex}-${b.label}`}>
                      <circle
                        cx={b.cxMm}
                        cy={b.cyMm}
                        r={b.rMm}
                        fill={isPreFilled ? "#000000" : "#FFFFFF"}
                        stroke="#333333"
                        strokeWidth="0.32"
                      />
                      {!isPreFilled && (
                        <text
                          x={b.cxMm}
                          y={b.cyMm + 0.85}
                          textAnchor="middle"
                          fontSize="2.0"
                          fontWeight="600"
                          fill="#475569"
                        >
                          {b.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Set Code Fallback Bubbles + Instructions Box */}
          <rect
            x="85"
            y="36.5"
            width="101"
            height="46.5"
            rx="1.5"
            fill="#FFFFFF"
            stroke="#475569"
            strokeWidth="0.35"
          />
          <text x="89" y="40.8" fontSize="2.9" fontWeight="700" fill="#0F172A">
            SET CODE {setCode ? `(BOOKLET SET ${setCode})` : "(SHADE ONE)"}
          </text>
          {layout.setBubbles.map((sb) => {
            const isSetFilled = Boolean(setCode && setCode === sb.label);
            return (
              <g key={sb.label}>
                <circle
                  cx={sb.cxMm}
                  cy={sb.cyMm}
                  r={sb.rMm}
                  fill={isSetFilled ? "#000000" : "#FFFFFF"}
                  stroke="#333333"
                  strokeWidth="0.38"
                />
                <text
                  x={sb.cxMm}
                  y={sb.cyMm + 0.95}
                  textAnchor="middle"
                  fontSize="2.5"
                  fontWeight="800"
                  fill={isSetFilled ? "#FFFFFF" : "#1E293B"}
                >
                  {sb.label}
                </text>
              </g>
            );
          })}

          <line
            x1="88"
            y1="52"
            x2="183"
            y2="52"
            stroke="#CBD5E1"
            strokeWidth="0.3"
          />
          <text x="89" y="56.5" fontSize="2.7" fontWeight="700" fill="#0F172A">
            MARKING INSTRUCTIONS
          </text>
          <text x="89" y="61" fontSize="2.55" fill="#334155">
            1. Use blue or black ballpoint pen only. Do not use pencil or tick marks.
          </text>
          <text x="89" y="65.2" fontSize="2.55" fill="#334155">
            2. Shade the full circle cleanly. Do not stray outside the bubble ring.
          </text>
          <text x="89" y="69.4" fontSize="2.55" fill="#334155">
            3. {allowMsq ? "Multi-Select (MSQ) enabled where specified." : "Shade only ONE circle per question."}
          </text>
          <text x="89" y="73.6" fontSize="2.55" fill="#334155">
            4. Marking: +{paper.markingScheme?.positiveMark ?? paper.positiveMark ?? 1} /{" "}
            {(paper.markingScheme?.negativeMark ?? paper.negativeMark ?? 0) > 0
              ? `-${paper.markingScheme?.negativeMark ?? paper.negativeMark}`
              : "No Negative"}{" "}
            • Duration: {branding.durationMinutes} min
          </text>
          <text x="89" y="78.8" fontSize="2.35" fontWeight="600" fill="#64748B">
            QR ID: {qrPayload}
          </text>

          {/* Answer Grid Outer Frame */}
          <rect
            x={layout.bounds.answerGrid.xMm - 1}
            y={layout.bounds.answerGrid.yMm - 1}
            width={layout.bounds.answerGrid.widthMm + 2}
            height={layout.bounds.answerGrid.heightMm + 2}
            rx="1.5"
            fill="#FFFFFF"
            stroke="#475569"
            strokeWidth="0.35"
          />

          {/* Answer Rows */}
          {layout.questions.map((row) => (
            <g key={row.questionNumber}>
              <text
                x={row.qNumXMm}
                y={row.qNumYMm + 0.95}
                textAnchor="middle"
                fontSize={layout.colCount >= 5 ? "2.4" : "2.75"}
                fontWeight="700"
                fill="#0F172A"
              >
                {row.questionNumber}
              </text>
              {row.options.map((b) => (
                <g key={`${row.questionNumber}-${b.label}`}>
                  <circle
                    cx={b.cxMm}
                    cy={b.cyMm}
                    r={b.rMm}
                    fill="#FFFFFF"
                    stroke="#333333"
                    strokeWidth="0.32"
                  />
                  <text
                    x={b.cxMm}
                    y={b.cyMm + 0.85}
                    textAnchor="middle"
                    fontSize={b.rMm <= 2.05 ? "2.05" : "2.35"}
                    fontWeight="600"
                    fill="#475569"
                  >
                    {b.label}
                  </text>
                </g>
              ))}
            </g>
          ))}

          {/* Helper Footer Note (outside bubble zone & clear of bottom fiducials) */}
          <text
            x={A4_WIDTH_MM / 2}
            y={layout.footerNoteYMm}
            textAnchor="middle"
            fontSize="2.4"
            fontWeight="600"
            fill="#334155"
          >
            Use black/blue ballpoint pen • Shade full circle • Keep all 4 corner squares visible when scanning • Powered by ParikshaPro
          </text>
        </svg>
      </div>
    </div>
  );
}
