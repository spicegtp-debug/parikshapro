"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Languages,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import MathText from "@/components/MathText";
import { formatPairedText } from "@/lib/bilingual";
import {
  auditPaperDeterministic,
  computeBilingualHash,
  deriveStatusFromIssues,
  resolveBilingualSides,
  runDeterministicParityCheck,
} from "@/lib/bilingual-audit";
import { getActiveStaffMember } from "@/lib/course-scope";
import {
  BilingualAuditIssue,
  Institute,
  OptionKey,
  Paper,
  QuestionItem,
} from "@/types/schema";

interface BilingualAuditDrawerProps {
  open: boolean;
  paper: Paper | null;
  institute: Institute;
  onUpdateQuestions: (nextQuestions: QuestionItem[]) => void;
  onClose: () => void;
}

const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];

export default function BilingualAuditDrawer({
  open,
  paper,
  institute,
  onUpdateQuestions,
  onClose,
}: BilingualAuditDrawerProps) {
  const [aiRunning, setAiRunning] = useState(false);
  const [aiNotice, setAiNotice] = useState("");
  const [dismissNoteMap, setDismissNoteMap] = useState<Record<string, string>>(
    {}
  );

  const summary = useMemo(
    () => auditPaperDeterministic(paper?.questions || [], false),
    [paper?.questions]
  );

  if (!open || !paper) return null;

  const flaggedQuestions = paper.questions.filter((q) => {
    const res = summary.resultsByQId[q.id];
    return res && res.status !== "PASS" && res.issues.some((i) => !i.dismissed);
  });

  const handleRunAiDeepCheck = async (force = false) => {
    setAiRunning(true);
    setAiNotice("");
    const activeStaff = getActiveStaffMember(institute);
    try {
      const res = await fetch("/api/audit/bilingual-parity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: activeStaff?.role === "faculty" ? "faculty" : "owner",
          courseId: paper.courseId,
          activeStaffId: institute.activeStaffId,
          institute,
          questions: paper.questions,
          force,
        }),
      });
      const json = (await res.json()) as {
        results?: Array<{
          qId: string;
          hash: string;
          status: QuestionItem["parityAuditStatus"];
          issues: BilingualAuditIssue[];
          auditedAt: string;
        }>;
        skippedCachedCount?: number;
        aiProcessedCount?: number;
        warning?: string;
        message?: string;
      };
      if (!res.ok) {
        setAiNotice(json.message || "AI audit request failed.");
        return;
      }

      const byId = new Map((json.results || []).map((r) => [r.qId, r]));
      const nextQuestions = paper.questions.map((q) => {
        const audit = byId.get(q.id);
        if (!audit) return q;
        return {
          ...q,
          parityAuditHash: audit.hash,
          parityAuditStatus: audit.status,
          parityAuditIssues: audit.issues,
          parityAuditedAt: audit.auditedAt,
        };
      });
      onUpdateQuestions(nextQuestions);
      setAiNotice(
        json.warning ||
          `AI Deep Check finished (${json.aiProcessedCount ?? 0} verified, ${
            json.skippedCachedCount ?? 0
          } cached).`
      );
    } catch {
      setAiNotice("Network error during AI Deep Check.");
    } finally {
      setAiRunning(false);
    }
  };

  const handleApplyFix = (
    q: QuestionItem,
    issueIdx: number,
    issue: BilingualAuditIssue
  ) => {
    const nextQ: QuestionItem = { ...q };
    if (issue.field === "stem") {
      if (issue.suggestedFixEn) nextQ.question_en = issue.suggestedFixEn;
      if (issue.suggestedFixMl) nextQ.question_ml = issue.suggestedFixMl;
      if (nextQ.question_ml || nextQ.question_en) {
        nextQ.question = formatPairedText(nextQ.question_ml, nextQ.question_en);
      }
    } else if (
      issue.field === "A" ||
      issue.field === "B" ||
      issue.field === "C" ||
      issue.field === "D"
    ) {
      const optIdx = OPTION_KEYS.indexOf(issue.field);
      const nextMl = [...(nextQ.options_ml || ["", "", "", ""])];
      const nextEn = [...(nextQ.options_en || ["", "", "", ""])];
      if (issue.suggestedFixMl) nextMl[optIdx] = issue.suggestedFixMl;
      if (issue.suggestedFixEn) nextEn[optIdx] = issue.suggestedFixEn;
      nextQ.options_ml = nextMl;
      nextQ.options_en = nextEn;
      nextQ.options = {
        ...nextQ.options,
        [issue.field]: formatPairedText(nextMl[optIdx], nextEn[optIdx]),
      };
    } else if (issue.field === "explanation") {
      if (issue.suggestedFixEn) nextQ.explanation_en = issue.suggestedFixEn;
      if (issue.suggestedFixMl) nextQ.explanation_ml = issue.suggestedFixMl;
      nextQ.explanation = formatPairedText(
        nextQ.explanation_ml,
        nextQ.explanation_en
      );
    }

    // Re-run Stage 1 immediately and refresh hash
    const fresh = runDeterministicParityCheck(nextQ, false);
    const remainingIssues = (nextQ.parityAuditIssues || fresh.issues).filter(
      (_, i) => i !== issueIdx
    );
    const combinedIssues = [...fresh.issues];
    for (const rem of remainingIssues) {
      if (!combinedIssues.some((c) => c.field === rem.field && c.type === rem.type)) {
        combinedIssues.push(rem);
      }
    }

    nextQ.parityAuditHash = computeBilingualHash(nextQ);
    nextQ.parityAuditIssues = combinedIssues;
    nextQ.parityAuditStatus = deriveStatusFromIssues(
      combinedIssues,
      nextQ.parityDismissed
    );
    nextQ.parityAuditedAt = new Date().toISOString();

    onUpdateQuestions(
      paper.questions.map((item) => (item.id === q.id ? nextQ : item))
    );
  };

  const handleDismissQuestion = (q: QuestionItem) => {
    const note = dismissNoteMap[q.id]?.trim() || "Marked false positive by faculty";
    const nextQ: QuestionItem = {
      ...q,
      parityDismissed: true,
      parityDismissedNote: note,
      parityAuditStatus: "PASS",
      parityAuditHash: computeBilingualHash(q),
    };
    onUpdateQuestions(
      paper.questions.map((item) => (item.id === q.id ? nextQ : item))
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-[#0F172A]/70 sm:items-stretch backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Bilingual Semantic Parity Auditor"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:h-full sm:max-h-full sm:rounded-none sm:pb-0 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#0F172A] px-5 py-4 text-white dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Languages className="h-4 w-4 text-[#F59E0B]" />
            <div>
              <h3 className="text-sm font-bold">
                Bilingual Semantic Parity Auditor (ML ↔ EN)
              </h3>
              <p className="text-[11px] text-slate-300">
                Stage 1 Deterministic (₹0) + Stage 2 AI Deep Check (Hash Cached)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary Strip & AI Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3 dark:border-slate-800 dark:bg-slate-800/70">
          <div className="flex items-center gap-2 text-xs font-bold">
            {summary.criticalCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-red-800">
                <ShieldAlert className="h-3.5 w-3.5" />
                {summary.criticalCount} Critical
              </span>
            ) : null}
            {summary.warningCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                {summary.warningCount} Warnings
              </span>
            ) : null}
            {summary.criticalCount === 0 && summary.warningCount === 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Bilingual Parity Verified ({summary.passCount}/{summary.totalQuestions})
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={aiRunning || summary.bilingualQuestions === 0}
            onClick={() => void handleRunAiDeepCheck(false)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {aiRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
            )}
            AI Deep Check
          </button>
        </div>

        {aiNotice && (
          <div className="border-b border-blue-200 bg-blue-50 px-5 py-2 text-xs text-blue-900 dark:border-sky-800 dark:bg-blue-950/40 dark:text-sky-200">
            {aiNotice}
          </div>
        )}

        {/* Flagged Items Diff Cards */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {summary.bilingualQuestions === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-300">
              No bilingual (Malayalam + English) questions detected in this paper.
            </div>
          ) : flaggedQuestions.length === 0 ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-6 text-center text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-600" />
              <p className="font-bold text-sm">Bilingual Parity Verified</p>
              <p className="mt-1">
                All {summary.bilingualQuestions} bilingual questions passed polarity,
                numeric, unit, and option checks.
              </p>
            </div>
          ) : (
            flaggedQuestions.map((q) => {
              const res = summary.resultsByQId[q.id];
              const sides = resolveBilingualSides(q);
              const qIdx = paper.questions.findIndex((item) => item.id === q.id);

              return (
                <div
                  key={q.id}
                  className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-800/70"
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                      Question {qIdx + 1}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        res.status === "CRITICAL"
                          ? "bg-red-100 text-red-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {res.status}
                    </span>
                  </div>

                  {/* Side-by-side EN vs ML Diff Preview */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 mb-3 text-xs">
                    <div className="rounded border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-900">
                      <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        English
                      </span>
                      <MathText text={sides.stemEn || "—"} />
                    </div>
                    <div className="rounded border border-slate-200 bg-slate-50 p-2.5 font-malayalam dark:border-slate-700 dark:bg-slate-900">
                      <span className="block font-sans text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Malayalam
                      </span>
                      <MathText text={sides.stemMl || "—"} />
                    </div>
                  </div>

                  {/* Issues + 1-Click Fix */}
                  <div className="space-y-2">
                    {res.issues
                      .filter((i) => !i.dismissed)
                      .map((iss, idx) => (
                        <div
                          key={idx}
                          className={`rounded border p-2.5 text-xs ${
                            iss.severity === "CRITICAL"
                              ? "border-red-200 bg-red-50/70 dark:border-red-800/50 dark:bg-red-950/30"
                              : "border-amber-200 bg-amber-50/70 dark:border-amber-800/50 dark:bg-amber-950/30"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold">
                              [{iss.field}] {iss.type} — {iss.summary}
                            </span>
                            {(iss.suggestedFixEn || iss.suggestedFixMl) && (
                              <button
                                type="button"
                                onClick={() => handleApplyFix(q, idx, iss)}
                                className="inline-flex items-center gap-1 rounded bg-[#0F172A] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
                              >
                                <Check className="h-3 w-3" />
                                Apply Fix
                              </button>
                            )}
                          </div>
                          {(iss.suggestedFixEn || iss.suggestedFixMl) && (
                            <div className="mt-1.5 space-y-0.5 text-[11px] opacity-90">
                              {iss.suggestedFixEn && (
                                <p>
                                  <strong>Fix EN:</strong> {iss.suggestedFixEn}
                                </p>
                              )}
                              {iss.suggestedFixMl && (
                                <p className="font-malayalam">
                                  <strong>Fix ML:</strong> {iss.suggestedFixMl}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                  </div>

                  {/* Dismiss False Positive */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2.5 dark:border-slate-700">
                    <input
                      type="text"
                      value={dismissNoteMap[q.id] || ""}
                      onChange={(e) =>
                        setDismissNoteMap((prev) => ({
                          ...prev,
                          [q.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional note (false positive reason)..."
                      className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleDismissQuestion(q)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200"
                    >
                      Dismiss False Positive
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
