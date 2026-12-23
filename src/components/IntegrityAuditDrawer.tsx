"use client";

import React from "react";
import {
  AlertTriangle,
  Camera,
  Clock,
  Download,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { Submission } from "@/types/schema";

interface IntegrityAuditDrawerProps {
  submission: Submission | null;
  onClose: () => void;
}

function formatElapsedMmSs(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.max(0, seconds % 60);
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(
      2,
      "0"
    )}:${String(secs).padStart(2, "0")}`;
  }
  return `00:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function getTrustBadgeColors(
  band: "Trusted" | "Review" | "Flagged"
): string {
  if (band === "Trusted") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200";
  }
  if (band === "Review") {
    return "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200";
  }
  return "border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200";
}

export function exportSubmissionAuditCsv(sub: Submission): void {
  const audit = sub.integrityAudit;
  const rows: string[][] = [
    ["Candidate Name", sub.name],
    ["Register Number", sub.registerNumber],
    ["Score", `${sub.score}/${sub.maxScore}`],
    ["Mode", audit?.mode || "unknown"],
    ["Trust Score", String(audit?.trustScore ?? 100)],
    ["Trust Band", audit?.trustBand || "Trusted"],
    ["Violations Count", String(audit?.violationCount ?? 0)],
    ["Anomaly Flags", (audit?.anomalyFlags || []).join("; ") || "None"],
    [],
    ["Timeline Elapsed", "Timestamp", "Event Type", "Detail"],
    ...(audit?.violations || []).map((v) => [
      formatElapsedMmSs(v.elapsedSeconds),
      v.timestampIso,
      v.type,
      v.detail || "",
    ]),
    [],
    [
      "Question ID",
      "Time Spent (sec)",
      "Answer Changes",
      "Focus Losses",
      "Focus Loss Duration (sec)",
    ],
    ...(sub.questionTelemetry || []).map((t) => [
      t.questionId,
      (t.timeSpentMs / 1000).toFixed(1),
      String(t.answerChanges),
      String(t.focusLossesDuringQuestion ?? 0),
      ((t.answeredDuringFocusLossMs ?? 0) / 1000).toFixed(1),
    ]),
  ];

  const csvContent = rows
    .map((r) =>
      r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${sub.registerNumber || "student"}_integrity_audit.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function IntegrityAuditDrawer({
  submission,
  onClose,
}: IntegrityAuditDrawerProps) {
  if (!submission) return null;

  const audit = submission.integrityAudit;
  const telemetry = submission.questionTelemetry || [];
  const maxQTimeMs = Math.max(
    5000,
    ...telemetry.map((t) => t.timeSpentMs || 0)
  );

  return (
    <div className="no-print fixed inset-0 z-50 flex justify-end bg-[#0F172A]/50 backdrop-blur-xs">
      <div className="h-full w-full max-w-lg overflow-y-auto border-l border-[#E2E8F0] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2E8F0] bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
              Teacher Integrity Audit
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-300">
              {submission.name} • {submission.registerNumber}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportSubmissionAuditCsv(submission)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F172A] dark:hover:bg-slate-800"
              aria-label="Close audit drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-5 p-5 text-xs">
          {!audit ? (
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 text-center text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              No integrity telemetry was recorded for this attempt (e.g., offline
              OMR scan or legacy submission).
            </div>
          ) : (
            <>
              {/* Trust Score Card */}
              <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-slate-700 dark:bg-slate-800/70">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-300">
                    Integrity Trust Score
                  </span>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-[#0F172A] dark:text-white">
                      {audit.trustScore}
                    </span>
                    <span className="text-xs font-semibold text-slate-400">
                      / 100
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-300">
                    Mode: <strong className="uppercase">{audit.mode}</strong> •{" "}
                    {audit.violationCount} alert(s)
                  </p>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold ${getTrustBadgeColors(
                    audit.trustBand
                  )}`}
                >
                  {audit.trustBand === "Trusted" ? (
                    <ShieldCheck className="h-4 w-4" />
                  ) : audit.trustBand === "Review" ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : (
                    <ShieldAlert className="h-4 w-4" />
                  )}
                  {audit.trustBand}
                </span>
              </div>

              {/* Speed & Behavior Metrics */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
                  <span className="block text-[10px] text-slate-500 dark:text-slate-300">
                    Avg Speed / Q
                  </span>
                  <span className="mt-1 block text-sm font-bold text-[#0F172A] dark:text-white">
                    {audit.avgTimePerQuestionSec ?? "—"}s
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
                  <span className="block text-[10px] text-slate-500 dark:text-slate-300">
                    Fastest Q
                  </span>
                  <span className="mt-1 block text-sm font-bold text-[#0F172A] dark:text-white">
                    {audit.fastestQuestionSec ?? "—"}s
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
                  <span className="block text-[10px] text-slate-500 dark:text-slate-300">
                    Option Changes
                  </span>
                  <span className="mt-1 block text-sm font-bold text-[#0F172A] dark:text-white">
                    {audit.totalAnswerChanges ?? 0}
                  </span>
                </div>
              </div>

              {/* Anomaly & Camera Status Pills */}
              <div className="flex flex-wrap gap-1.5">
                {audit.autoSubmittedByViolation && (
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                    Auto-Submitted on Strike Limit
                  </span>
                )}
                {audit.lateSubmission && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                    Late (+{audit.lateBySeconds}s past window)
                  </span>
                )}
                {audit.aiCameraActive && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    <Camera className="h-3 w-3" />
                    Local AI Camera Active
                  </span>
                )}
                {audit.cameraUnavailableReason && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                    Camera: {audit.cameraUnavailableReason}
                  </span>
                )}
                {audit.anomalyFlags.map((flag) => (
                  <span
                    key={flag}
                    className="rounded-full bg-red-50 border border-red-200 px-2.5 py-0.5 text-[11px] font-bold text-red-700"
                  >
                    {flag}
                  </span>
                ))}
              </div>

              {/* Violation Timeline */}
              <div className="space-y-2">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-300">
                  <Clock className="h-3.5 w-3.5" />
                  Timestamped Violation Timeline
                </h4>
                {audit.violations.length === 0 ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                    Clean session — zero tab switches, split-screen, or camera
                    violations logged.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {audit.violations.map((ev, idx) => (
                      <div
                        key={idx}
                        className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                      >
                        <div>
                          <span className="font-mono text-[11px] font-bold text-[#2563EB] dark:text-sky-300">
                            {formatElapsedMmSs(ev.elapsedSeconds)}
                          </span>{" "}
                          <span className="font-bold text-[#0F172A] dark:text-white">
                            — {ev.type}
                          </span>
                          {ev.detail && (
                            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                              {ev.detail}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Speed Chart Summary */}
              {telemetry.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-300">
                    Per-Question Speed Summary
                  </h4>
                  <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/70">
                    {telemetry.map((qt, idx) => {
                      const pct = Math.min(
                        100,
                        Math.max(4, Math.round((qt.timeSpentMs / maxQTimeMs) * 100))
                      );
                      const isTooFast =
                        qt.timeSpentMs > 0 && qt.timeSpentMs < 2500;
                      const isFocusSpike =
                        (qt.focusLossesDuringQuestion ?? 0) > 0;
                      return (
                        <div key={qt.questionId} className="space-y-0.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#0F172A] dark:text-white">
                              Q{idx + 1}
                              {isFocusSpike && " (Focus Lost)"}
                            </span>
                            <span
                              className={`font-mono font-bold ${
                                isTooFast
                                  ? "text-red-600"
                                  : isFocusSpike
                                  ? "text-amber-600"
                                  : "text-slate-600 dark:text-slate-300"
                              }`}
                            >
                              {(qt.timeSpentMs / 1000).toFixed(1)}s •{" "}
                              {qt.answerChanges} chg
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                            <div
                              className={`h-full rounded-full ${
                                isTooFast
                                  ? "bg-red-500"
                                  : isFocusSpike
                                  ? "bg-amber-500"
                                  : "bg-[#2563EB]"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
