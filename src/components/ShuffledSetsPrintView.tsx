"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Building2, Grid2x2Check, KeyRound, Printer, ScanLine, X } from "lucide-react";
import MathText from "@/components/MathText";
import OmrSheet from "@/components/OmrSheet";
import { getOptionDisplayLines, getQuestionDisplayLines } from "@/lib/bilingual";
import { buildShuffledClassroomSets } from "@/lib/exam-integrity";
import { toInstituteTitleCase } from "@/lib/format";
import { embedZeroWidthFingerprint } from "@/lib/forensic-watermark";
import { getActiveInstitute } from "@/lib/storage";
import { InstituteBranding, Paper } from "@/types/schema";

interface ShuffledSetsPrintViewProps {
  paper: Paper;
  branding: InstituteBranding;
  onClose: () => void;
}

export default function ShuffledSetsPrintView({
  paper,
  branding,
  onClose,
}: ShuffledSetsPrintViewProps) {
  const [activeTab, setActiveTab] = useState<
    "all" | "A" | "B" | "C" | "D" | "key"
  >("all");
  const [includeOmrPerSet, setIncludeOmrPerSet] = useState(true);
  const [traceToken, setTraceToken] = useState<string>("");

  const handlePrintSets = async () => {
    const inst = getActiveInstitute();
    if (inst.leakTrackingEnabled !== false) {
      try {
        const res = await fetch("/api/security/fingerprints", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            role: "owner",
            paperId: paper.id,
            paperTitle: paper.title,
            setCode: activeTab === "all" ? "A-D" : activeTab,
            instituteId: inst.id,
            recipientLabel: `${branding.instituteName} (Set ${activeTab.toUpperCase()})`,
            exportedBy: branding.instituteName || "Institute Admin",
            channel: "PDF_SET_ABCD",
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { tokenId?: string };
          if (data.tokenId) setTraceToken(data.tokenId);
        }
      } catch {
        // Non-blocking fallback
      }
    }
    setTimeout(() => window.print(), 90);
  };

  const { sets, masterKeyRows } = useMemo(
    () => buildShuffledClassroomSets(paper),
    [paper]
  );

  const visibleSets =
    activeTab === "all"
      ? sets
      : activeTab === "key"
      ? []
      : sets.filter((s) => s.setCode === activeTab);

  const showMasterKey = activeTab === "all" || activeTab === "key";

  return (
    <div className="space-y-4">
      {/* Controls Bar */}
      <div className="no-print mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-[#0F172A] dark:text-white mr-1">
            Offline Classroom Sets:
          </span>
          {(
            [
              { id: "all", label: "All 4 Sets + Master Key" },
              { id: "A", label: "Set A" },
              { id: "B", label: "Set B" },
              { id: "C", label: "Set C" },
              { id: "D", label: "Set D" },
              { id: "key", label: "Master Key" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                activeTab === t.id
                  ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={includeOmrPerSet}
              onChange={(e) => setIncludeOmrPerSet(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#2563EB]"
            />
            <Grid2x2Check className="h-3.5 w-3.5 text-[#2563EB]" />
            OMR per Set
          </label>
          <Link
            href={`/omr-scan?paperId=${encodeURIComponent(paper.id)}`}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#2563EB]/30 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-100"
          >
            <ScanLine className="h-3.5 w-3.5" />
            Scan OMR Sheets
          </Link>
          <button
            type="button"
            onClick={() => void handlePrintSets()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save Sets PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
            Back
          </button>
        </div>
      </div>

      {/* Rendered A4 Paper Sets */}
      {visibleSets.map((setObj) => (
        <React.Fragment key={setObj.setCode}>
          <div className="a4-sheet mx-auto max-w-[210mm] rounded-lg border border-slate-200 bg-white p-6 text-slate-900 shadow-xs sm:p-8 print:break-after-page print:border-0 print:p-0 print:shadow-none">
            {/* Header with Bold SET Badge */}
            <div
              className="mb-4 border-b-2 pb-3"
              style={{ borderColor: "var(--brand-primary)" }}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                  {branding.whiteLabelMode && branding.logoBase64 ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={branding.logoBase64}
                      alt={branding.instituteName}
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <Building2
                      className="h-7 w-7"
                      style={{ color: "var(--brand-primary)" }}
                    />
                  )}
                </div>

                <div className="flex-1 text-center">
                  <h2
                    className="text-lg font-extrabold tracking-tight"
                    style={{ color: "var(--brand-primary)" }}
                  >
                    {toInstituteTitleCase(branding.instituteName)}
                  </h2>
                  {branding.subtitle && (
                    <p className="text-[11px] text-slate-600">
                      {branding.subtitle}
                    </p>
                  )}
                  <p className="mt-1 text-xs font-bold text-slate-900">
                    {branding.examTitle || paper.title}
                  </p>
                </div>

                <div
                  className="flex h-14 w-20 shrink-0 flex-col items-center justify-center rounded-lg border-2 text-center"
                  style={{
                    borderColor: "var(--brand-primary)",
                    backgroundColor: "var(--brand-primary)",
                  }}
                >
                  <span className="text-[9px] font-bold uppercase tracking-widest text-white/85">
                    BOOKLET
                  </span>
                  <span className="text-xl font-black leading-none text-white">
                    SET {setObj.setCode}
                  </span>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-4 border-t border-slate-200 pt-2 text-xs text-slate-700">
                <div className="border-b border-dotted border-slate-400 pb-0.5">
                  Name: ________________________________
                </div>
                <div className="border-b border-dotted border-slate-400 pb-0.5 text-right">
                  Roll No: ___________________ (SET {setObj.setCode})
                </div>
              </div>
            </div>

            {/* Shuffled Questions */}
            <div className="space-y-3.5">
              {setObj.questions.map((q, idx) => {
                const qLines = getQuestionDisplayLines(q);
                const qType = q.questionType || "mcq";
                return (
                  <div key={`${setObj.setCode}-${q.id}`} className="question-block">
                    <div className="flex items-start gap-2.5">
                      <span
                        className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded px-1 text-[11px] font-bold text-white"
                        style={{ backgroundColor: "var(--brand-primary)" }}
                      >
                        {idx + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="font-malayalam text-[13px] font-medium text-slate-900">
                          <MathText text={qLines.primary} inline />
                          {qLines.secondary && (
                            <div className="mt-0.5 font-sans text-[12px] font-normal text-slate-700">
                              <MathText text={qLines.secondary} />
                            </div>
                          )}
                        </div>

                        {q.diagram_data_url && (
                          <div className="diagram-print-box my-2 flex justify-center rounded border border-slate-200 bg-white p-1.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={q.diagram_data_url}
                              alt={`Question ${idx + 1} diagram`}
                              className="max-h-[55mm] w-auto object-contain bg-white"
                            />
                          </div>
                        )}

                        {qType === "mcq" && (
                          <div className="mt-1.5 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
                            {(["A", "B", "C", "D"] as const).map((optKey) => {
                              const optLines = getOptionDisplayLines(q, optKey);
                              return (
                                <div
                                  key={optKey}
                                  className="font-malayalam flex items-start gap-1 text-xs text-slate-800"
                                >
                                  <span className="font-bold shrink-0">
                                    ({optKey})
                                  </span>
                                  <div className="min-w-0">
                                    <MathText text={optLines.primary} inline />
                                    {optLines.secondary && (
                                      <span className="block font-sans text-[11px] text-slate-600">
                                        <MathText
                                          text={optLines.secondary}
                                          inline
                                        />
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-2 text-[10px] text-slate-400">
              <span>
                {traceToken
                  ? embedZeroWidthFingerprint(
                      `Set ${setObj.setCode} • Powered by ParikshaPro`,
                      traceToken
                    )
                  : `Set ${setObj.setCode} • Powered by ParikshaPro`}
              </span>
              {traceToken && (
                <span className="font-mono text-[9px] opacity-60">
                  Ref:{traceToken}
                </span>
              )}
            </div>
          </div>

          {includeOmrPerSet && (
            <div className="mx-auto max-w-[210mm] print:break-after-page">
              <OmrSheet
                paper={paper}
                branding={{
                  ...branding,
                  examTitle: `${branding.examTitle || paper.title}`,
                }}
                setCode={setObj.setCode}
              />
            </div>
          )}
        </React.Fragment>
      ))}

      {/* Master Answer Key Table */}
      {showMasterKey && (
        <div className="a4-sheet mx-auto max-w-[210mm] rounded-lg border border-slate-200 bg-white p-6 text-slate-900 shadow-xs sm:p-8 print:border-0 print:p-0 print:shadow-none">
          <div className="mb-4 flex items-center justify-between border-b-2 border-slate-900 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <KeyRound className="h-4 w-4" />
                Master Answer Key — Sets A, B, C &amp; D
              </h2>
              <p className="text-xs text-slate-600">
                {toInstituteTitleCase(branding.instituteName)} •{" "}
                {branding.examTitle || paper.title}
              </p>
            </div>
            <span className="rounded bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
              TEACHER CONFIDENTIAL
            </span>
          </div>

          <table className="w-full border-collapse text-center text-xs">
            <thead>
              <tr className="bg-slate-100 font-bold text-slate-900">
                <th className="border border-slate-300 px-3 py-2">Q#</th>
                <th className="border border-slate-300 px-3 py-2">Set A</th>
                <th className="border border-slate-300 px-3 py-2">Set B</th>
                <th className="border border-slate-300 px-3 py-2">Set C</th>
                <th className="border border-slate-300 px-3 py-2">Set D</th>
              </tr>
            </thead>
            <tbody>
              {masterKeyRows.map((row) => (
                <tr key={row.qNum} className="odd:bg-white even:bg-slate-50">
                  <td className="border border-slate-300 px-3 py-1.5 font-bold">
                    {row.qNum}
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 font-semibold">
                    {row.setA}
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 font-semibold">
                    {row.setB}
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 font-semibold">
                    {row.setC}
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 font-semibold">
                    {row.setD}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
