"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Clock,
  Filter,
  GraduationCap,
  Hash,
  Loader2,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import QuizRunner from "@/components/QuizRunner";
import {
  getVisiblePresetsForInstitute,
  paperMatchesCourseFilter,
} from "@/lib/course-scope";
import { getExamPresetById } from "@/lib/exam-presets";
import { DEFAULT_INSTITUTE } from "@/lib/sample-data";
import { getActiveInstitute, getSavedPapers } from "@/lib/storage";
import { ExamPaper, Institute } from "@/types/schema";

function StudentQuizPortalContent() {
  const searchParams = useSearchParams();
  const initialCourse = searchParams.get("course")?.trim() || "";
  const initialBatch = searchParams.get("batch")?.trim() || "";

  const [savedPapers, setSavedPapers] = useState<ExamPaper[]>([]);
  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const [portalOpen, setPortalOpen] = useState<boolean>(
    Boolean(initialCourse || initialBatch)
  );
  const [courseFilter, setCourseFilter] = useState<string>(
    initialCourse || "all"
  );
  const [batchCodeInput, setBatchCodeInput] = useState<string>(initialBatch);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setSavedPapers(getSavedPapers().filter((p) => p.isPublished !== false));
      setInstitute(getActiveInstitute());
      setReady(true);
    };
    const raf = requestAnimationFrame(sync);
    window.addEventListener("parikshapro-papers-updated", sync);
    window.addEventListener("parikshapro-institutes-updated", sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-papers-updated", sync);
      window.removeEventListener("parikshapro-institutes-updated", sync);
    };
  }, []);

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
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 pt-4 sm:px-6">
          <span className="text-xs text-slate-500 dark:text-slate-300">
            Running active mock test
          </span>
          <button
            type="button"
            onClick={() => setPortalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300"
          >
            <Filter className="h-3.5 w-3.5" />
            Filter by Course / Batch Code
          </button>
        </div>
        <QuizRunner />
      </div>
    );
  }

  const activePresetTitle =
    courseFilter !== "all"
      ? getExamPresetById(courseFilter).name
      : "All Enabled Courses";

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
              {institute.instituteName}
            </p>
            <h1 className="mt-0.5 text-lg font-bold text-[#0F172A] dark:text-white">
              Mock Test Portal — {activePresetTitle}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-300">
              Select your course or enter a batch code to start an online exam.
            </p>
          </div>
          {!initialCourse && !initialBatch && (
            <button
              type="button"
              onClick={() => setPortalOpen(false)}
              className="rounded-md border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              Launch Default Quiz →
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

              <button
                type="button"
                onClick={() => setSelectedPaperId(paper.id)}
                className="mt-4 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
              >
                <span>Start Mock Test</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function QuizPage() {
  return (
    <AppShell pageTitle="Mock Tests">
      <Suspense
        fallback={
          <div className="flex min-h-[50vh] items-center justify-center text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading Mock Tests...
          </div>
        }
      >
        <StudentQuizPortalContent />
      </Suspense>
    </AppShell>
  );
}
