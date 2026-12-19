"use client";

import React from "react";
import { Building2 } from "lucide-react";
import { normalizeHexColor } from "@/lib/brand-color";
import { toInstituteTitleCase } from "@/lib/format";
import { ExamPaper, InstituteBranding } from "@/types/pariksha";

interface OmrSheetProps {
  paper: ExamPaper;
  branding: InstituteBranding;
}

export default function OmrSheet({ paper, branding }: OmrSheetProps) {
  const totalQuestions = Math.max(1, paper.questions.length);
  const isDense = totalQuestions > 50;
  const isMedium = totalQuestions > 25 && totalQuestions <= 50;

  // Partition questions into balanced vertical columns (4 cols for >50, 2 cols for <=50)
  const colCount = isDense ? 4 : totalQuestions > 10 ? 2 : 1;
  const perCol = Math.ceil(totalQuestions / colCount);
  const columns: number[][] = [];
  for (let c = 0; c < colCount; c++) {
    const start = c * perCol + 1;
    const end = Math.min(totalQuestions, (c + 1) * perCol);
    const nums: number[] = [];
    for (let q = start; q <= end; q++) {
      nums.push(q);
    }
    if (nums.length > 0) columns.push(nums);
  }

  const instituteName = toInstituteTitleCase(
    branding.instituteName || "Kannur PSC Academy"
  );

  return (
    <div
      className="a4-sheet omr-sheet mx-auto w-full max-w-[210mm] rounded-lg border-2 bg-white p-5 text-slate-900 shadow-sm sm:p-[10mm] print:max-w-none print:border-0 print:p-0"
      style={
        {
          "--brand-primary": normalizeHexColor(branding.brandColor),
          borderColor: "var(--brand-primary)",
        } as React.CSSProperties
      }
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-3 border-b-2 pb-2.5"
        style={{ borderColor: "var(--brand-primary)" }}
      >
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white"
          style={{ borderColor: "var(--brand-primary)" }}
        >
          {branding.whiteLabelMode && branding.logoBase64 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={branding.logoBase64}
              alt={instituteName}
              className="h-full w-full object-contain p-0.5"
            />
          ) : branding.whiteLabelMode ? (
            <Building2
              className="h-6 w-6"
              style={{ color: "var(--brand-primary)" }}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/parikshapro-logo.jpg"
              alt="ParikshaPro"
              className="h-full w-full object-cover"
            />
          )}
        </div>

        <div className="flex-1 text-center">
          <h2
            className="text-base font-extrabold tracking-tight sm:text-lg"
            style={{ color: "var(--brand-primary)" }}
          >
            {instituteName}
          </h2>
          <p
            className="text-[11px] font-bold"
            style={{ color: "var(--brand-primary)" }}
          >
            {branding.examTitle || paper.title} — OMR ANSWER SHEET
          </p>
          {branding.subtitle && (
            <p className="text-[10px] text-slate-500">{branding.subtitle}</p>
          )}
        </div>

        <div
          className="rounded-md border px-2.5 py-1 text-center"
          style={{ borderColor: "var(--brand-primary)" }}
        >
          <p className="text-[9px] font-bold uppercase text-slate-500">
            Questions
          </p>
          <p
            className="text-sm font-extrabold"
            style={{ color: "var(--brand-primary)" }}
          >
            {totalQuestions}
          </p>
        </div>
      </div>

      {/* Candidate Metadata & Instructions */}
      <div className="mt-2.5 grid grid-cols-12 gap-2 rounded-lg border border-slate-300 bg-slate-50/70 p-2.5 text-[10px] print:bg-transparent">
        <div className="col-span-12 sm:col-span-5 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-[#0F172A] w-20 shrink-0">
              Candidate Name:
            </span>
            <div className="flex-1 border-b border-slate-400 h-3.5" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-[#0F172A] w-20 shrink-0">
              Mobile / Batch:
            </span>
            <div className="flex-1 border-b border-slate-400 h-3.5" />
          </div>
        </div>

        <div className="col-span-6 sm:col-span-4 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-[#0F172A] shrink-0">Reg No:</span>
            <div className="flex gap-0.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <span
                  key={i}
                  className="inline-block h-4 w-4 border border-slate-400 bg-white"
                />
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-[#0F172A] shrink-0">
              Set Code:
            </span>
            <div className="flex items-center gap-1.5">
              {(["A", "B", "C", "D"] as const).map((code) => (
                <span key={code} className="inline-flex items-center gap-0.5">
                  <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-slate-700 text-[8px] font-bold">
                    {code}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="col-span-6 sm:col-span-3 border-l border-slate-300 pl-2 text-[9px] leading-tight text-slate-600">
          <p className="font-bold text-[#0F172A] mb-0.5">Instructions:</p>
          <p>• Darken one circle completely with Blue/Black pen.</p>
          <p>
            •{" "}
            {(paper.negativeMark ?? (paper.pattern === "Kerala PSC" ? 0.33 : 0)) > 0
              ? `+${paper.positiveMark ?? 1} / -${paper.negativeMark ?? 0.33} Negative`
              : "No Negative Marking"}{" "}
            • {branding.durationMinutes} Mins
          </p>
        </div>
      </div>

      {/* OMR Bubbles Grid */}
      <div
        className={`mt-3 grid gap-3 ${
          colCount === 4
            ? "grid-cols-2 sm:grid-cols-4 print:grid-cols-4"
            : colCount === 2
            ? "grid-cols-1 sm:grid-cols-2 print:grid-cols-2"
            : "grid-cols-1 max-w-md mx-auto"
        }`}
      >
        {columns.map((colNums, colIdx) => (
          <div
            key={colIdx}
            className="rounded-lg border border-slate-400 overflow-hidden"
          >
            {/* Column Header */}
            <div className="grid grid-cols-[28px_1fr] border-b border-slate-400 bg-slate-100 px-1.5 py-1 text-[9px] font-bold text-[#0F172A] print:bg-slate-100">
              <span className="text-center">Q#</span>
              <div className="grid grid-cols-4 text-center">
                <span>A</span>
                <span>B</span>
                <span>C</span>
                <span>D</span>
              </div>
            </div>

            {/* Rows */}
            <div className="divide-y divide-slate-200">
              {colNums.map((qNum) => (
                <div
                  key={qNum}
                  className={`grid grid-cols-[28px_1fr] items-center px-1.5 ${
                    isDense
                      ? "py-[2.5px]"
                      : isMedium
                      ? "py-[4px]"
                      : "py-[6px]"
                  }`}
                >
                  <span
                    className={`text-center font-bold text-[#0F172A] ${
                      isDense ? "text-[9px]" : "text-[11px]"
                    }`}
                  >
                    {qNum}
                  </span>
                  <div className="grid grid-cols-4 place-items-center">
                    {(["A", "B", "C", "D"] as const).map((opt) => (
                      <span
                        key={opt}
                        className={`inline-flex items-center justify-center rounded-full border border-slate-700 font-semibold text-slate-700 ${
                          isDense
                            ? "h-3.5 w-3.5 text-[7.5px]"
                            : isMedium
                            ? "h-4 w-4 text-[8.5px]"
                            : "h-5 w-5 text-[10px]"
                        }`}
                      >
                        {opt}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Signatures & Subtle ParikshaPro Watermark */}
      <div className="mt-4 grid grid-cols-3 items-end gap-4 border-t border-slate-300 pt-3 text-[10px] text-slate-600">
        <div>
          <div className="mb-1 h-5 border-b border-dotted border-slate-400" />
          <p className="text-center font-semibold">Candidate Signature</p>
        </div>
        <div className="flex flex-col items-center justify-center text-[9px] text-slate-400">
          <div className="flex items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/parikshapro-logo.jpg"
              alt="ParikshaPro"
              className="h-3.5 w-3.5 rounded-full object-cover scale-[1.7] opacity-80"
            />
            <span>Powered by ParikshaPro</span>
          </div>
          <span>OMR Sheet • {totalQuestions} Questions</span>
        </div>
        <div>
          <div className="mb-1 h-5 border-b border-dotted border-slate-400" />
          <p className="text-center font-semibold">Invigilator Signature</p>
        </div>
      </div>
    </div>
  );
}
