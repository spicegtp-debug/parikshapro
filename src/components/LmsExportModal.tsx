"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import {
  buildExportPreview,
  DEFAULT_CSV_EXPORT_PROFILE,
  LmsExportFormat,
  LmsExportLanguage,
  normalizeQuestionsForExport,
  validateForExport,
} from "@/lib/lms-exporters";
import { getActiveStaffMember } from "@/lib/course-scope";
import { DEFAULT_INSTITUTE } from "@/lib/sample-data";
import { getActiveInstitute } from "@/lib/storage";
import { Institute, LmsExportProfile, Paper } from "@/types/schema";

interface LmsExportModalProps {
  open: boolean;
  paper: Paper | null;
  institute?: Institute;
  onClose: () => void;
}

const FORMAT_OPTIONS: Array<{
  id: LmsExportFormat;
  label: string;
  hint: string;
}> = [
  { id: "csv", label: "UTF-8 CSV (.csv)", hint: "Excel BOM + Custom Column Mapper" },
  { id: "xlsx", label: "Excel Workbook (.xlsx)", hint: "Formatted OOXML spreadsheet" },
  { id: "classplus_table", label: "Classplus Word (.docx)", hint: "3-col bordered table" },
  { id: "appx_table", label: "AppX Word (.docx)", hint: "2-col field-per-row table" },
  { id: "edugorilla_txt", label: "EduGorilla Plain (.txt)", hint: "[Q], (a)-(d), [ANS], [SOL]" },
  { id: "teachmania_txt", label: "Teachmania Plain (.txt)", hint: "Question:, (a)-(d), Answer:, Solution:" },
  { id: "moodle_aiken", label: "Moodle Aiken (.txt)", hint: "Single-line MCQ + ANSWER: X" },
  { id: "moodle_gift", label: "Moodle GIFT (.txt)", hint: "Escaped MCQ, MSQ % & Numerical" },
  { id: "moodle_xml", label: "Moodle XML (.xml)", hint: "UTF-8 CDATA multichoice & numerical" },
];

export default function LmsExportModal({
  open,
  paper,
  institute: propInst,
  onClose,
}: LmsExportModalProps) {
  const [format, setFormat] = useState<LmsExportFormat>("csv");
  const [langMode, setLangMode] = useState<LmsExportLanguage>("en");
  const [prependPassage, setPrependPassage] = useState(true);
  const [autoNormalizeSmartChars, setAutoNormalizeSmartChars] = useState(true);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    DEFAULT_CSV_EXPORT_PROFILE.id
  );
  const [skipIncompatible, setSkipIncompatible] = useState(false);
  const [overrideCriticalBlocked, setOverrideCriticalBlocked] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const activeInst = useMemo(
    () => propInst || getActiveInstitute() || DEFAULT_INSTITUTE,
    [propInst]
  );

  const profiles: LmsExportProfile[] = useMemo(
    () => [DEFAULT_CSV_EXPORT_PROFILE, ...(activeInst.lmsExportProfiles || [])],
    [activeInst.lmsExportProfiles]
  );

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) || profiles[0],
    [profiles, selectedProfileId]
  );

  const normalizedQuestions = useMemo(() => {
    if (!paper) return [];
    return normalizeQuestionsForExport(paper.questions || [], {
      passages: paper.passages,
      defaultMarks: paper.markingScheme?.positiveMark ?? paper.positiveMark ?? 1,
      defaultPenalty: paper.markingScheme?.negativeMark ?? paper.negativeMark ?? 0,
      prependPassage,
      autoNormalizeSmartChars,
    });
  }, [paper, prependPassage, autoNormalizeSmartChars]);

  const policy = activeInst.bilingualParityPolicy || "WARN_ONLY";
  const effectivePolicy = overrideCriticalBlocked ? "WARN_ONLY" : policy;

  const validation = useMemo(
    () => validateForExport(normalizedQuestions, format, effectivePolicy),
    [normalizedQuestions, format, effectivePolicy]
  );

  const previewText = useMemo(() => {
    const blockedSet = new Set(validation.blockedQIds);
    const list = skipIncompatible
      ? normalizedQuestions.filter((q) => !blockedSet.has(q.id))
      : normalizedQuestions;
    return buildExportPreview(list, format, langMode, activeProfile);
  }, [
    normalizedQuestions,
    validation.blockedQIds,
    skipIncompatible,
    format,
    langMode,
    activeProfile,
  ]);

  if (!open || !paper) return null;

  const activeStaff = getActiveStaffMember(activeInst);
  const isOwner = activeStaff?.role !== "faculty";

  const handleDownload = async (forceSkip = skipIncompatible) => {
    setErrorMsg("");
    setSuccessMsg("");
    setDownloading(true);
    try {
      const res = await fetch("/api/export/lms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: isOwner ? "owner" : "faculty",
          paperId: paper.id,
          localPaper: paper,
          institute: activeInst,
          activeStaffId: activeInst.activeStaffId,
          format,
          language: langMode,
          profile: activeProfile,
          prependPassage,
          autoNormalizeSmartChars,
          skipIncompatible: forceSkip,
          overrideCriticalBlocked,
        }),
      });

      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { message?: string };
        setErrorMsg(
          json.message || `Export failed with status HTTP ${res.status}.`
        );
        return;
      }

      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") || "";
      const match = cd.match(/filename="([^"]+)"/);
      const filename = match?.[1] || `parikshapro-export.${format}`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setSuccessMsg(`Downloaded ${filename}`);
    } catch {
      setErrorMsg("Network error while building LMS export.");
    } finally {
      setDownloading(false);
    }
  };

  const blockedByCriticalOnly =
    validation.blockerCount > 0 &&
    validation.issues
      .filter((i) => i.severity === "BLOCKER")
      .every((i) => i.code === "UNRESOLVED_CRITICAL_BILINGUAL_PARITY");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/75 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Universal LMS Export Bridge"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-[#E2E8F0] bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl sm:pb-0 dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#0F172A] px-5 py-3.5 text-white dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-4 w-4 text-[#F59E0B]" />
            <div>
              <h3 className="text-sm font-bold">Universal LMS Export Bridge</h3>
              <p className="text-[11px] text-slate-300 truncate max-w-md">
                {paper.title} ({paper.questions.length} Qs)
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

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Format Grid */}
          <div>
            <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-300">
              1. Target LMS / App Format
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {FORMAT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setFormat(opt.id);
                    setErrorMsg("");
                    setSuccessMsg("");
                  }}
                  className={`rounded-lg border p-2.5 text-left transition ${
                    format === opt.id
                      ? "border-[#2563EB] bg-blue-50/70 ring-1 ring-[#2563EB] dark:bg-blue-950/50"
                      : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
                  }`}
                >
                  <p className="font-bold text-[#0F172A] dark:text-white">
                    {opt.label}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-300">
                    {opt.hint}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Language, Column Mapper & Options */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-200">
                Export Language Layout
              </label>
              <select
                value={langMode}
                onChange={(e) => setLangMode(e.target.value as LmsExportLanguage)}
                className="min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="en">English Only</option>
                <option value="ml">Malayalam Only</option>
                <option value="bilingual_stacked">
                  Bilingual Stacked (ML + EN)
                </option>
                <option value="bilingual_columns">
                  Bilingual Separate Columns (CSV/XLSX)
                </option>
              </select>
            </div>

            {(format === "csv" || format === "xlsx") && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-200">
                    Column Mapper Profile
                  </label>
                  <Link
                    href="/settings?tab=lms"
                    onClick={onClose}
                    className="text-[10px] font-semibold text-[#2563EB] hover:underline"
                  >
                    Manage Profiles →
                  </Link>
                </div>
                <select
                  value={selectedProfileId}
                  onChange={(e) => setSelectedProfileId(e.target.value)}
                  className="min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-4 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/70">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={prependPassage}
                onChange={(e) => setPrependPassage(e.target.checked)}
              />
              Prepend linked Passage text to exported stems
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={autoNormalizeSmartChars}
                onChange={(e) => setAutoNormalizeSmartChars(e.target.checked)}
              />
              Auto-normalize smart quotes &amp; ellipsis (…)
            </label>
          </div>

          {/* Pre-Flight Validator Panel */}
          <div
            className={`rounded-lg border p-3.5 ${
              validation.blockerCount > 0
                ? "border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-950/30"
                : validation.warningCount > 0
                ? "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30"
                : "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                {validation.blockerCount > 0 ? (
                  <ShieldAlert className="h-4 w-4 text-red-600" />
                ) : validation.warningCount > 0 ? (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                )}
                <span>
                  Pre-Flight Check: {validation.readyCount} Ready •{" "}
                  {validation.warningCount} Warnings • {validation.blockerCount}{" "}
                  Blockers
                </span>
              </div>

              {validation.blockerCount > 0 && (
                <div className="flex flex-wrap gap-2">
                  {validation.readyCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSkipIncompatible(true);
                        void handleDownload(true);
                      }}
                      className="rounded bg-[#0F172A] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                    >
                      Skip Incompatible &amp; Export {validation.readyCount} Valid
                    </button>
                  )}
                  {blockedByCriticalOnly && isOwner && (
                    <button
                      type="button"
                      onClick={() => setOverrideCriticalBlocked(true)}
                      className="rounded border border-red-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                    >
                      Admin Override Critical Block
                    </button>
                  )}
                </div>
              )}
            </div>

            {validation.issues.length > 0 && (
              <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto text-[11px]">
                {validation.issues.slice(0, 12).map((iss, idx) => (
                  <li key={`${iss.qId}-${idx}`} className="flex items-start gap-1.5">
                    <span
                      className={`mt-0.5 shrink-0 rounded px-1 py-0.2 text-[9px] font-bold ${
                        iss.severity === "BLOCKER"
                          ? "bg-red-200 text-red-900"
                          : "bg-amber-200 text-amber-900"
                      }`}
                    >
                      {iss.severity}
                    </span>
                    <span>{iss.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Export Preview (First 2 Questions) */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-300">
                <Sparkles className="h-3 w-3 text-[#2563EB]" />
                Output Preview (First 2 Questions)
              </span>
              <span className="text-[10px] text-slate-400">
                Formula injection guard + strict UTF-8 active
              </span>
            </div>
            <pre className="max-h-44 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
              {previewText}
            </pre>
          </div>

          {errorMsg && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {successMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] px-5 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            Close
          </button>
          <button
            type="button"
            disabled={downloading || (validation.blockerCount > 0 && !skipIncompatible)}
            onClick={() => void handleDownload(skipIncompatible)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download Export
          </button>
        </div>
      </div>
    </div>
  );
}
