"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Brain,
  ChevronDown,
  ChevronUp,
  Download,
  Filter,
  Loader2,
  Microscope,
  ShieldAlert,
} from "lucide-react";
import MathText from "@/components/MathText";
import {
  ExamPsychometricsReport,
  ItemPsychometricReport,
} from "@/lib/psychometrics";
import { Institute, Paper, Submission } from "@/types/schema";

interface ExamForensicsPanelProps {
  paper: Paper;
  institute: Institute;
  submissions: Submission[];
}

function exportForensicsCsv(report: ExamPsychometricsReport, paperTitle: string) {
  const headers = [
    "Q#",
    "Question",
    "Type",
    "SampleSize",
    "Confidence",
    "Difficulty(p)",
    "DifficultyBand",
    "Discrimination(D)",
    "QualityFlag",
    "ErrorRate%",
    "TopTrapOption",
    "TopTrap%",
    "AvgTimeSec",
  ];

  const rows = report.items.map((it) => [
    it.questionNumber,
    it.questionPreview.replace(/[\r\n,]+/g, " "),
    it.cbtType,
    it.sampleSize,
    it.confidenceBadge,
    it.difficultyIndex,
    it.difficultyBand,
    it.discriminationIndex,
    it.qualityFlag,
    it.errorRatePercent,
    it.mostPickedWrongOption || "",
    it.mostPickedWrongPercent ?? "",
    it.avgTimeSeconds ?? "",
  ]);

  const csv = [headers, ...rows]
    .map((r) =>
      r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${paperTitle.replace(/[^a-z0-9]+/gi, "_")}_item_forensics.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function getFlagBadge(flag: ItemPsychometricReport["qualityFlag"]) {
  switch (flag) {
    case "KEY_SUSPECT_OR_AMBIGUOUS":
      return {
        label: "Verify Key? (D < 0)",
        cls: "border-red-300 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950/60 dark:text-red-200",
      };
    case "POOR_DISCRIMINATOR":
      return {
        label: "Poor Discriminator",
        cls: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200",
      };
    case "STRONG_ITEM":
      return {
        label: "Strong Item",
        cls: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200",
      };
    default:
      return {
        label: "Acceptable",
        cls: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
      };
  }
}

export default function ExamForensicsPanel({
  paper,
  institute,
  submissions,
}: ExamForensicsPanelProps) {
  const [report, setReport] = useState<ExamPsychometricsReport | null>(null);
  const [availableBatches, setAvailableBatches] = useState<string[]>([]);
  const [batchFilter, setBatchFilter] = useState<string>("all");
  const [loading, setLoading] = useState<boolean>(true);
  const [scopeError, setScopeError] = useState<string>("");
  const [expandedQIds, setExpandedQIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    const loadForensics = async () => {
      setLoading(true);
      setScopeError("");
      try {
        const res = await fetch(
          `/api/analytics/exam/${encodeURIComponent(paper.id)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              role: institute.activeStaffId ? "teacher" : "owner",
              batchId: batchFilter,
              activeStaffId: institute.activeStaffId,
              institute,
              localPaper: paper,
              localSubmissions: submissions,
            }),
          }
        );
        const json = (await res.json()) as {
          forensics?: ExamPsychometricsReport;
          availableBatches?: string[];
          message?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setScopeError(json.message || "Unable to load exam forensics.");
          setLoading(false);
          return;
        }
        if (json.forensics) {
          setReport(json.forensics);
          setAvailableBatches(json.availableBatches || []);
        }
      } catch {
        if (!cancelled) {
          setScopeError("Network error while computing item forensics.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadForensics();
    return () => {
      cancelled = true;
    };
  }, [paper, institute, submissions, batchFilter]);

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white py-12 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Running psychometric item forensics...
      </div>
    );
  }

  if (scopeError) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
        <div className="flex items-center gap-2 font-bold">
          <ShieldAlert className="h-4 w-4" />
          Access Restricted
        </div>
        <p className="mt-1">{scopeError}</p>
      </div>
    );
  }

  if (!report) return null;

  return (
    <div className="space-y-5">
      {/* Controls & Sample Confidence Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E7F5] bg-white p-4 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
        <div className="flex items-center gap-2.5">
          <Microscope className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#1E2240] dark:text-white">
                Question Quality Check
              </h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  report.confidenceBadge === "RELIABLE"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                }`}
              >
                {report.confidenceBadge === "RELIABLE"
                  ? `GOOD SAMPLE (${report.itemDataCount})`
                  : `NEEDS MORE TESTS (${report.itemDataCount}/${report.minSampleThreshold}+)`}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-200">
              Highlights confusing questions or wrong answer keys automatically.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableBatches.length > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] px-2.5 py-1 text-xs dark:border-[#2A305C] dark:bg-[#1E2346]">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className="bg-transparent text-xs font-semibold text-[#1E2240] focus:outline-none dark:text-white"
              >
                <option value="all">All Batches</option>
                {availableBatches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => exportForensicsCsv(report, paper.title)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:from-indigo-700 hover:to-purple-700"
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV Report
          </button>
        </div>
      </div>

      {/* Legacy Notice if item-level attempts < 5 */}
      {!report.hasItemLevelData && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>Need more student answers first:</strong> Once at least{" "}
          {report.minSampleThreshold} students complete this test, ParikshaPro will highlight which questions were easiest, hardest, or confusing. ({report.submissionCount} test results recorded so far.)
        </div>
      )}

      {/* Class Confusion Alert (Top 5 >= 60% error questions) */}
      {report.classConfusionAlerts.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50/70 p-4 dark:border-red-800/60 dark:bg-red-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-red-900 dark:text-red-200">
                Class Confusion Alert (≥ 60% Wrong — Revise in Class)
              </h3>
            </div>
            <Link
              href={`/adaptive-practice?course=${encodeURIComponent(paper.courseId || "all")}&tab=memory`}
              className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-50 dark:border-red-700 dark:bg-slate-900 dark:text-red-200"
            >
              <Brain className="h-3.5 w-3.5 text-[#2563EB]" />
              Assign Adaptive Micro-Quiz
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {report.classConfusionAlerts.map((alert) => (
              <div
                key={alert.questionId}
                className="rounded-md border border-red-200 bg-white p-3 text-xs dark:border-red-800/40 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-bold text-[#0F172A] dark:text-white">
                    Q{alert.questionNumber}
                  </span>
                  <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-800 dark:bg-red-950 dark:text-red-200">
                    {alert.errorRatePercent}% wrong
                  </span>
                </div>
                <p className="line-clamp-2 text-[11px] text-slate-600 dark:text-slate-200">
                  <MathText text={alert.questionPreview} inline />
                </p>
                {alert.mostPickedWrongOption && (
                  <p className="mt-1.5 text-[10px] font-semibold text-red-700 dark:text-red-300">
                    Most-picked trap: Option ({alert.mostPickedWrongOption}) •{" "}
                    {alert.mostPickedWrongPercent}%
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Item Quality List (Mobile Cards + Desktop Table) */}
      <div className="rounded-2xl border border-[#E5E7F5] bg-white overflow-hidden dark:border-[#2A305C] dark:bg-[#171B36]">
        {/* Mobile Stacked Question Quality Cards (< md) */}
        <div className="divide-y divide-[#E5E7F5] md:hidden dark:divide-[#2A305C]">
          {report.items.map((item) => {
            const expanded = Boolean(expandedQIds[item.questionId]);
            const flagMeta = getFlagBadge(item.qualityFlag);
            return (
              <div key={`m-${item.questionId}`} className="space-y-2.5 p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#1E2240] dark:text-white">
                      Q{item.questionNumber}
                    </span>
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${flagMeta.cls}`}
                    >
                      {item.sampleSize < report.minSampleThreshold
                        ? "Low Sample"
                        : flagMeta.label}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-300">
                    n={item.sampleSize}
                  </span>
                </div>
                <div className="line-clamp-2 text-xs text-[#1E2240] dark:text-slate-100">
                  <MathText text={item.questionPreview} inline />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F7FF] px-3 py-2 text-[11px] dark:bg-[#1E2346]">
                  <span>
                    p:{" "}
                    <strong>
                      {item.sampleSize >= report.minSampleThreshold
                        ? item.difficultyIndex
                        : "—"}
                    </strong>{" "}
                    ({item.difficultyBand})
                  </span>
                  <span>
                    D:{" "}
                    <strong>
                      {item.sampleSize >= report.minSampleThreshold
                        ? item.discriminationIndex
                        : "—"}
                    </strong>
                  </span>
                  {item.distractors.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedQIds((prev) => ({
                          ...prev,
                          [item.questionId]: !prev[item.questionId],
                        }))
                      }
                      className="inline-flex items-center gap-1 font-semibold text-indigo-700 dark:text-indigo-300"
                    >
                      Details
                      {expanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop/Tablet Table (md+) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200">
                <th className="px-4 py-3">Q#</th>
                <th className="px-3 py-3">Question</th>
                <th className="px-3 py-3">Difficulty (p)</th>
                <th className="px-3 py-3">Discrim. (D)</th>
                <th className="px-3 py-3">Quality Flag</th>
                <th className="px-3 py-3">Avg Time</th>
                <th className="px-4 py-3 text-right">Distractors</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {report.items.map((item) => {
                const expanded = Boolean(expandedQIds[item.questionId]);
                const flagMeta = getFlagBadge(item.qualityFlag);
                return (
                  <React.Fragment key={item.questionId}>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3 font-bold text-[#0F172A] dark:text-white">
                        Q{item.questionNumber}
                        <span className="block text-[9px] font-normal text-slate-400">
                          n={item.sampleSize}
                        </span>
                      </td>
                      <td className="px-3 py-3 max-w-xs">
                        <div className="line-clamp-2 text-[#0F172A] dark:text-slate-100">
                          <MathText text={item.questionPreview} inline />
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span className="font-mono font-bold text-[#0F172A] dark:text-white">
                          {item.sampleSize >= report.minSampleThreshold
                            ? item.difficultyIndex
                            : "—"}
                        </span>
                        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-200">
                          {item.difficultyBand}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono font-bold">
                        <span
                          className={
                            item.discriminationIndex < 0
                              ? "text-red-600 dark:text-red-400"
                              : item.discriminationIndex >= 0.3
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-[#0F172A] dark:text-white"
                          }
                        >
                          {item.sampleSize >= report.minSampleThreshold
                            ? item.discriminationIndex
                            : "—"}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${flagMeta.cls}`}
                        >
                          {item.sampleSize < report.minSampleThreshold
                            ? "Low Sample"
                            : flagMeta.label}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600 dark:text-slate-200">
                        {item.avgTimeSeconds !== null
                          ? `${item.avgTimeSeconds}s`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {item.distractors.length > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedQIds((prev) => ({
                                ...prev,
                                [item.questionId]: !prev[item.questionId],
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#2563EB] hover:bg-blue-50 dark:border-slate-700 dark:text-sky-300"
                          >
                            Details
                            {expanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400">
                            NVT
                          </span>
                        )}
                      </td>
                    </tr>
                    {expanded && item.distractors.length > 0 && (
                      <tr className="bg-slate-50/80 dark:bg-slate-800/40">
                        <td colSpan={7} className="px-5 py-3">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                            {item.distractors.map((dist) => (
                              <div
                                key={dist.option}
                                className={`rounded-md border p-2.5 text-[11px] ${
                                  dist.isCorrectOption
                                    ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-700/60 dark:bg-emerald-950/30"
                                    : dist.tag === "HIGH_TRAP_DISTRACTOR"
                                    ? "border-red-300 bg-red-50/70 dark:border-red-700/60 dark:bg-red-950/30"
                                    : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1 font-bold">
                                  <span>
                                    Option ({dist.option})
                                    {dist.isCorrectOption ? " ✓" : ""}
                                  </span>
                                  <span>{dist.totalPercent}%</span>
                                </div>
                                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                  <div
                                    style={{
                                      width: `${Math.min(100, dist.totalPercent)}%`,
                                    }}
                                    className={`h-full ${
                                      dist.isCorrectOption
                                        ? "bg-emerald-500"
                                        : dist.tag === "HIGH_TRAP_DISTRACTOR"
                                        ? "bg-red-500"
                                        : "bg-[#2563EB]"
                                    }`}
                                  />
                                </div>
                                <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-300">
                                  <span>Up: {dist.upperPercent}%</span>
                                  <span>Low: {dist.lowerPercent}%</span>
                                </div>
                                {dist.tag !== "NORMAL" &&
                                  dist.tag !== "CORRECT" && (
                                    <span
                                      className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                        dist.tag === "HIGH_TRAP_DISTRACTOR"
                                          ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200"
                                          : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                                      }`}
                                    >
                                      {dist.tag === "HIGH_TRAP_DISTRACTOR"
                                        ? "High Trap"
                                        : "Dead Distractor"}
                                    </span>
                                  )}
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
