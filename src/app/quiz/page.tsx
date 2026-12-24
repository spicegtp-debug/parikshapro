"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Filter,
  GraduationCap,
  Hash,
  Loader2,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import QuizRunner from "@/components/QuizRunner";
import {
  isOfflineVaultSupported,
  listCachedOfflineExams,
  saveCachedOfflineExam,
} from "@/lib/offline-vault";
import {
  getVisiblePresetsForInstitute,
  paperMatchesCourseFilter,
} from "@/lib/course-scope";
import { getExamPresetById } from "@/lib/exam-presets";
import { DEFAULT_INSTITUTE } from "@/lib/sample-data";
import { getActiveInstitute, getSavedPapers } from "@/lib/storage";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import { ExamPaper, Institute } from "@/types/schema";

function StudentQuizPortalContent() {
  const [locale] = useUiLocale();
  const tNav = UI_STRINGS[locale].nav;
  const searchParams = useSearchParams();
  const initialCourse = searchParams.get("course")?.trim() || "";
  const initialBatch = searchParams.get("batch")?.trim() || "";
  const initialPortal = searchParams.get("portal")?.trim() === "1";

  const [savedPapers, setSavedPapers] = useState<ExamPaper[]>([]);
  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const [portalOpen, setPortalOpen] = useState<boolean>(
    Boolean(initialCourse || initialBatch || initialPortal)
  );
  const [courseFilter, setCourseFilter] = useState<string>(
    initialCourse || "all"
  );
  const [batchCodeInput, setBatchCodeInput] = useState<string>(initialBatch);
  const [ready, setReady] = useState(false);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [offlineSupported, setOfflineSupported] = useState(false);

  useEffect(() => {
    const sync = () => {
      setSavedPapers(getSavedPapers().filter((p) => p.isPublished !== false));
      setInstitute(getActiveInstitute());
      setOfflineSupported(isOfflineVaultSupported());
      void listCachedOfflineExams().then((items) =>
        setCachedIds(new Set(items.map((i) => i.paperId)))
      );
      setReady(true);
    };
    const raf = requestAnimationFrame(sync);
    window.addEventListener("parikshapro-papers-updated", sync);
    window.addEventListener("parikshapro-institutes-updated", sync);
    window.addEventListener("parikshapro-offline-vault-updated", sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-papers-updated", sync);
      window.removeEventListener("parikshapro-institutes-updated", sync);
      window.removeEventListener("parikshapro-offline-vault-updated", sync);
    };
  }, []);

  const handleDownloadOfflineCard = async (paper: ExamPaper) => {
    if (!offlineSupported || downloadingId) return;
    setDownloadingId(paper.id);
    try {
      const res = await fetch("/api/offline/prepare-attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paperId: paper.id, localPaper: paper }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        vaultSecret: string;
        packEnvelope: string;
        payload: Parameters<typeof saveCachedOfflineExam>[0];
      };
      await saveCachedOfflineExam(
        data.payload,
        data.vaultSecret,
        data.packEnvelope
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const enabledPresets = useMemo(
    () => getVisiblePresetsForInstitute(institute, false),
    [institute]
  );

  const matchingPapers = useMemo(() => {
    return savedPapers.filter((paper) => {
      if (
        courseFilter &&
        courseFilter !== "all" &&
        !paperMatchesCourseFilter(paper, courseFilter)
      ) {
        return false;
      }
      if (batchCodeInput.trim()) {
        const q = batchCodeInput.trim().toLowerCase();
        const code = (paper.batchCode || "").toLowerCase();
        if (!code.includes(q)) return false;
      }
      return true;
    });
  }, [savedPapers, courseFilter, batchCodeInput]);

  if (!ready) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-xs text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading Student Test Portal...
      </div>
    );
  }

  if (selectedPaperId) {
    return (
      <div className="space-y-3">
        <div className="mx-auto max-w-4xl px-4 pt-4 sm:px-6">
          <button
            type="button"
            onClick={() => {
              setSelectedPaperId(null);
              setPortalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            ← Back to Course / Batch Tests
          </button>
        </div>
        <QuizRunner paperId={selectedPaperId} />
      </div>
    );
  }

  if (!portalOpen) {
    return (
      <div>
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6">
          <div className="inline-flex rounded-xl border border-[#E5E7F5] bg-white p-1 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
            <Link
              href="/paper"
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold text-slate-600 transition hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
            >
              <FileText className="h-3.5 w-3.5" />
              {tNav.printablePapers}
            </Link>
            <button
              type="button"
              onClick={() => setPortalOpen(true)}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1 text-xs font-semibold text-white shadow-xs"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              {tNav.onlineTests}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setPortalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7F5] bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#171B36] dark:text-indigo-300"
          >
            <Filter className="h-3.5 w-3.5" />
            {locale === "ml" ? "കോഴ്സ് / ബാച്ച് തിരഞ്ഞെടുക്കുക" : "Browse All Tests"}
          </button>
        </div>
        <QuizRunner />
      </div>
    );
  }

  const activePresetTitle =
    courseFilter !== "all"
      ? getExamPresetById(courseFilter).name
      : locale === "ml"
      ? "എല്ലാ കോഴ്സുകളും"
      : "All Enabled Courses";

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
      {!initialCourse && !initialBatch && (
        <div className="inline-flex rounded-xl border border-[#E5E7F5] bg-white p-1 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
          <Link
            href="/paper"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold text-slate-600 transition hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
          >
            <FileText className="h-3.5 w-3.5" />
            {tNav.printablePapers}
          </Link>
          <span className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1 text-xs font-semibold text-white shadow-xs">
            <GraduationCap className="h-3.5 w-3.5" />
            {tNav.onlineTests}
          </span>
        </div>
      )}
      <div className="rounded-2xl border border-[#E5E7F5] bg-white p-5 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              {institute.instituteName}
            </p>
            <h1 className="mt-0.5 text-lg font-bold text-[#1E2240] dark:text-white">
              {tNav.onlineTests} — {activePresetTitle}
            </h1>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-200">
              {locale === "ml"
                ? "ഓൺലൈൻ പരീക്ഷ തുടങ്ങാൻ നിങ്ങളുടെ കോഴ്സ് തിരഞ്ഞെടുക്കുക."
                : "Select your course or enter a batch code to start an online test."}
            </p>
          </div>
          {!initialCourse && !initialBatch && (
            <button
              type="button"
              onClick={() => setPortalOpen(false)}
              className="rounded-xl border border-[#E5E7F5] px-3 py-1.5 text-xs font-semibold text-[#1E2240] hover:bg-indigo-50 dark:border-[#2A305C] dark:text-white"
            >
              {locale === "ml" ? "നിലവിലെ ടെസ്റ്റ് തുടങ്ങുക →" : "Launch Default Test →"}
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-200">
              <BookOpen className="h-3.5 w-3.5 text-[#2563EB]" />
              Course Filter
            </label>
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="all">All Published Exams ({savedPapers.length})</option>
              {enabledPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-200">
              <Hash className="h-3.5 w-3.5 text-[#2563EB]" />
              Batch Code (Optional)
            </label>
            <input
              type="text"
              value={batchCodeInput}
              onChange={(e) => setBatchCodeInput(e.target.value)}
              placeholder="e.g., MORNING-A"
              className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>
      </div>

      {matchingPapers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
          <GraduationCap className="mx-auto mb-2 h-8 w-8 text-slate-400" />
          <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
            No matching mock tests found
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">
            Clear the batch code or switch to &quot;All Published Exams&quot;.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {matchingPapers.map((paper) => (
            <div
              key={paper.id}
              className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex flex-wrap items-center gap-1.5 mb-2">
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#2563EB] dark:bg-blue-950/60 dark:text-sky-300">
                    {paper.courseName || paper.pattern}
                  </span>
                  {paper.deliveryMode === "CBT_NTA_PALETTE" && (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      NTA CBT
                    </span>
                  )}
                  {paper.batchCode && (
                    <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                      Batch: {paper.batchCode}
                    </span>
                  )}
                </div>
                <h2 className="font-malayalam text-sm font-bold text-[#0F172A] dark:text-white">
                  {paper.title}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-300">
                  <span>{paper.questions.length} Questions</span>
                  <span>{paper.maxMarks || paper.questions.length} Marks</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {institute.durationMinutes || 30}m
                  </span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPaperId(paper.id)}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                >
                  <span>Start Mock Test</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!offlineSupported || downloadingId === paper.id}
                  onClick={() => void handleDownloadOfflineCard(paper)}
                  title={
                    offlineSupported
                      ? "Download encrypted questions for offline exam"
                      : "IndexedDB unavailable in this browser"
                  }
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-slate-50 px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {downloadingId === paper.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : cachedIds.has(paper.id) ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-[#2563EB]" />
                  )}
                  {cachedIds.has(paper.id) ? "Offline Ready" : "Offline"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function QuizPage() {
  const [locale] = useUiLocale();
  return (
    <AppShell pageTitle={UI_STRINGS[locale].nav.onlineTests}>
      <Suspense
        fallback={
          <div className="flex min-h-[50vh] items-center justify-center text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            {UI_STRINGS[locale].common.loadingWorkspace}
          </div>
        }
      >
        <StudentQuizPortalContent />
      </Suspense>
    </AppShell>
  );
}
