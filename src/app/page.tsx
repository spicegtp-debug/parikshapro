"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  ClipboardCheck,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Layers,
  Link2,
  ListChecks,
  Plus,
  RotateCcw,
  ScanLine,
  Share2,
  Trophy,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import BrandingModal from "@/components/BrandingModal";
import LmsExportModal from "@/components/LmsExportModal";
import MathText from "@/components/MathText";
import NavigationTiles from "@/components/NavigationTiles";
import {
  DeletePaperModal,
  downloadPaperAnswerKey,
  PaperPrimaryActionsBar,
  PaperToast,
  RenamePaperModal,
} from "@/components/PaperActionsControl";
import { downloadRankListCsv } from "@/lib/csv";
import {
  getVisiblePresetsForInstitute,
  hasUnconfiguredCourseScope,
  paperMatchesCourseFilter,
} from "@/lib/course-scope";
import { toInstituteTitleCase } from "@/lib/format";
import {
  deletePaperFromFirestoreAndLocal,
  subscribeToPaperSubmissions,
  syncInstituteToFirestore,
  syncPaperToFirestore,
} from "@/lib/firestore-service";
import {
  DEFAULT_INSTITUTE,
  DEFAULT_SAMPLE_PAPER,
  SAMPLE_LEADERBOARD,
  SAMPLE_PSC_MALAYALAM_QUESTIONS,
} from "@/lib/sample-data";
import { buildShareableQuizUrl } from "@/lib/share";
import {
  duplicateSavedPaper,
  getActiveInstitute,
  getActivePaper,
  getBranding,
  getSavedPapers,
  hasActivatedWorkspace,
  saveActivePaper,
  savePaperToHistory,
  updateSavedPaper,
  upsertInstituteLocal,
} from "@/lib/storage";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import { ExamPaper, Institute, LeaderboardEntry } from "@/types/pariksha";

function formatMmSs(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function HomePage() {
  const router = useRouter();
  const [savedPapers, setSavedPapers] = useState<ExamPaper[]>([
    DEFAULT_SAMPLE_PAPER,
  ]);
  const [activePaperId, setActivePaperId] = useState<string>(
    DEFAULT_SAMPLE_PAPER.id
  );
  const [selectedLeaderboardPaperId, setSelectedLeaderboardPaperId] =
    useState<string>(DEFAULT_SAMPLE_PAPER.id);
  const [submissions, setSubmissions] =
    useState<LeaderboardEntry[]>(SAMPLE_LEADERBOARD);
  const [syncSource, setSyncSource] = useState<"firestore" | "local">("local");
  const [copiedPaperId, setCopiedPaperId] = useState<string | null>(null);

  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [showSampleAnswers, setShowSampleAnswers] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ExamPaper | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamPaper | null>(null);
  const [exportTarget, setExportTarget] = useState<ExamPaper | null>(null);
  const [deletingPaper, setDeletingPaper] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [activeInstitute, setActiveInstitute] =
    useState<Institute>(DEFAULT_INSTITUTE);
  const [courseFilter, setCourseFilter] = useState<string>("all");
  const [copiedCourseLink, setCopiedCourseLink] = useState(false);
  const [greetingHour, setGreetingHour] = useState<number | null>(null);
  const [locale] = useUiLocale();
  const t = UI_STRINGS[locale].home;
  const tCommon = UI_STRINGS[locale].common;

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? "" : curr));
    }, 2800);
  };

  useEffect(() => {
    const checkAndSync = () => {
      if (!hasActivatedWorkspace()) {
        setWorkspaceReady(false);
        router.replace("/register");
        return;
      }
      setWorkspaceReady(true);
      setGreetingHour(new Date().getHours());
      setActiveInstitute(getActiveInstitute());
      const papers = getSavedPapers();
      const active = getActivePaper();
      setSavedPapers(papers);
      setActivePaperId(active.id);
      setSelectedLeaderboardPaperId((prev) =>
        papers.some((p) => p.id === prev) ? prev : active.id
      );
    };
    const raf = requestAnimationFrame(checkAndSync);
    window.addEventListener("parikshapro-paper-updated", checkAndSync);
    window.addEventListener("parikshapro-papers-updated", checkAndSync);
    window.addEventListener("parikshapro-institutes-updated", checkAndSync);
    window.addEventListener("parikshapro-workspace-updated", checkAndSync);
    window.addEventListener("storage", checkAndSync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-paper-updated", checkAndSync);
      window.removeEventListener("parikshapro-papers-updated", checkAndSync);
      window.removeEventListener("parikshapro-institutes-updated", checkAndSync);
      window.removeEventListener("parikshapro-workspace-updated", checkAndSync);
      window.removeEventListener("storage", checkAndSync);
    };
  }, [router]);

  useEffect(() => {
    if (!selectedLeaderboardPaperId) return;
    const unsubscribe = subscribeToPaperSubmissions(
      selectedLeaderboardPaperId,
      (entries, source) => {
        setSubmissions(entries);
        setSyncSource(source);
      }
    );
    return () => unsubscribe();
  }, [selectedLeaderboardPaperId]);

  const totalQuestions = savedPapers.reduce(
    (sum, p) => sum + p.questions.length,
    0
  );

  const selectedPaper =
    savedPapers.find((p) => p.id === selectedLeaderboardPaperId) ||
    savedPapers[0] ||
    DEFAULT_SAMPLE_PAPER;

  const handleOpenPaper = (paper: ExamPaper, target: "paper" | "quiz") => {
    saveActivePaper(paper, false);
    if (target === "quiz") {
      void syncPaperToFirestore(paper, getBranding());
      router.push(`/quiz/${encodeURIComponent(paper.id)}`);
    } else {
      router.push(`/paper?paperId=${encodeURIComponent(paper.id)}`);
    }
  };

  const handleCopyQuizUrl = async (paper: ExamPaper) => {
    void syncPaperToFirestore(paper, getBranding());
    const url = buildShareableQuizUrl(paper);
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiedPaperId(paper.id);
    showToast("Quiz link copied");
    setTimeout(() => setCopiedPaperId(null), 2200);
  };

  const handleDuplicate = (paper: ExamPaper) => {
    const copied = duplicateSavedPaper(paper.id);
    if (copied) {
      setSavedPapers(getSavedPapers());
      setActivePaperId(copied.id);
      setSelectedLeaderboardPaperId(copied.id);
      void syncPaperToFirestore(copied, getBranding());
      showToast("Paper duplicated");
    }
  };

  const handleToggleArchive = (paper: ExamPaper) => {
    const nextPublished = paper.isPublished === false;
    const updated = updateSavedPaper(paper.id, { isPublished: nextPublished });
    if (updated) {
      setSavedPapers(getSavedPapers());
      void syncPaperToFirestore(updated, getBranding());
      showToast(nextPublished ? "Paper set active" : "Paper archived");
    }
  };

  const handleSaveRename = (updates: {
    title: string;
    courseId: string;
    courseName: string;
    pattern: string;
    language: ExamPaper["language"];
  }) => {
    if (!renameTarget) return;
    const updated = updateSavedPaper(renameTarget.id, updates);
    if (updated) {
      setSavedPapers(getSavedPapers());
      void syncPaperToFirestore(updated, getBranding());
      showToast("Paper details updated");
    }
    setRenameTarget(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingPaper(true);
    try {
      const { remaining } = await deletePaperFromFirestoreAndLocal(
        deleteTarget.id
      );
      setSavedPapers(remaining);
      const nextActive = getActivePaper();
      setActivePaperId(nextActive.id);
      if (selectedLeaderboardPaperId === deleteTarget.id) {
        setSelectedLeaderboardPaperId(
          remaining[0]?.id || DEFAULT_SAMPLE_PAPER.id
        );
      }
      setDeleteTarget(null);
      showToast("Paper deleted");
    } finally {
      setDeletingPaper(false);
    }
  };

  const handleLoadSamplePaper = () => {
    savePaperToHistory(DEFAULT_SAMPLE_PAPER);
    saveActivePaper(DEFAULT_SAMPLE_PAPER, false);
    setSavedPapers(getSavedPapers());
    setActivePaperId(DEFAULT_SAMPLE_PAPER.id);
    showToast("Sample paper loaded");
  };

  const archivedCount = savedPapers.filter((p) => p.isPublished === false).length;
  const visiblePresets = getVisiblePresetsForInstitute(activeInstitute, false);
  const basePapers = showArchived
    ? savedPapers
    : savedPapers.filter((p) => p.isPublished !== false);
  const visiblePapers =
    courseFilter === "all"
      ? basePapers
      : basePapers.filter((p) => paperMatchesCourseFilter(p, courseFilter));

  const handleCopyCourseQuizLink = async (courseId: string) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/quiz?course=${encodeURIComponent(
      courseId
    )}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCourseLink(true);
      showToast("Course quiz link copied");
      setTimeout(() => setCopiedCourseLink(false), 2000);
    } catch {
      showToast(url);
    }
  };

  if (!workspaceReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F5F7FF] px-4 text-center dark:bg-[#0F1226]">
        <div className="h-12 w-12 overflow-hidden rounded-2xl border border-[#E5E7F5] bg-white p-1.5 shadow-sm dark:border-[#2A305C]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/parikshapro-logo.jpg"
            alt="ParikshaPro"
            className="h-full w-full object-contain"
          />
        </div>
        <p className="text-xs font-medium text-slate-600 dark:text-slate-100">
          {tCommon.loadingWorkspace}
        </p>
      </div>
    );
  }

  const instituteTitle = toInstituteTitleCase(activeInstitute.instituteName);
  const greetingPrefix =
    greetingHour === null || greetingHour < 12
      ? t.greetingMorning
      : greetingHour < 17
      ? t.greetingAfternoon
      : t.greetingEvening;

  return (
    <AppShell pageTitle={t.title}>
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-4 sm:px-6">
        {hasUnconfiguredCourseScope(activeInstitute) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 text-xs text-slate-800 dark:border-indigo-500/30 dark:bg-indigo-950/40 dark:text-slate-100">
            <span>
              {locale === "ml" ? (
                <>
                  <strong>നിങ്ങളുടെ കോഴ്സുകൾ തിരഞ്ഞെടുക്കുക:</strong> നിങ്ങൾ പഠിപ്പിക്കുന്ന പരീക്ഷകൾ മാത്രം സജീവമാക്കുക.
                </>
              ) : (
                <>
                  <strong>Pick Your Courses:</strong> Turn on only the exams your center teaches to keep paper creation clean and fast.
                </>
              )}
            </span>
            <div className="flex items-center gap-2">
              <Link
                href="/settings?tab=courses"
                className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 font-semibold text-white hover:from-indigo-700 hover:to-violet-700"
              >
                {locale === "ml" ? "കോഴ്സുകൾ തിരഞ്ഞെടുക്കുക →" : "Choose Courses →"}
              </Link>
              <button
                type="button"
                onClick={() => {
                  const updated = {
                    ...activeInstitute,
                    courseOnboardingDismissed: true,
                    updatedAt: new Date().toISOString(),
                  };
                  upsertInstituteLocal(updated);
                  setActiveInstitute(updated);
                  void syncInstituteToFirestore(updated);
                }}
                className="rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-indigo-100/70 dark:text-slate-200 dark:hover:bg-white/10"
              >
                {locale === "ml" ? "മറയ്ക്കുക" : "Dismiss"}
              </button>
            </div>
          </div>
        )}

        {/* Friendly Personalized Greeting + Active Course Count & My Center (No Duplicate + New Test) */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E5E7F5] bg-white p-4 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36] sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#1E2240] dark:text-white">
              {greetingPrefix}, {instituteTitle}!
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-200">
              {t.greetingReady}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {visiblePresets.length > 0 && (
              <Link
                href="/settings?tab=courses"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>
                  {visiblePresets.length} {t.activeCoursesCount}
                </span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setBrandModalOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5E7F5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1E2240] hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white dark:hover:bg-white/10"
            >
              <Building2 className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
              {t.customizeBrand}
            </button>
          </div>
        </div>

        {/* 3 Large Colorful Quick-Start Cards (Age 18-70 Easy Mode + Accessible Contrast; spans cleanly on sm) */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <Link
            href="/create"
            className="group flex min-h-[92px] items-center justify-between gap-4 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-600 p-4 text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="min-w-0">
              <div className="mb-1.5 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
                <FilePlus2 className="h-4 w-4 text-white" />
              </div>
              <h2 className="text-base font-bold leading-snug">{t.quickCreateTitle}</h2>
              <p className="mt-0.5 text-xs font-medium text-white/95">
                {t.quickCreateHint}
              </p>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1" />
          </Link>

          <Link
            href="/omr-scan"
            className="group flex min-h-[92px] items-center justify-between gap-4 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 p-4 text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="min-w-0">
              <div className="mb-1.5 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
                <ScanLine className="h-4 w-4 text-white" />
              </div>
              <h2 className="text-base font-bold leading-snug">{t.quickScanTitle}</h2>
              <p className="mt-0.5 text-xs font-medium text-white/95">
                {t.quickScanHint}
              </p>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1" />
          </Link>

          <Link
            href="/control-tower"
            className="group flex min-h-[92px] items-center justify-between gap-4 rounded-2xl bg-gradient-to-br from-orange-600 via-orange-500 to-amber-600 p-4 text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:col-span-2 lg:col-span-1"
          >
            <div className="min-w-0">
              <div className="mb-1.5 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
                <Activity className="h-4 w-4 text-white" />
              </div>
              <h2 className="text-base font-bold leading-snug">{t.quickReportsTitle}</h2>
              <p className="mt-0.5 text-xs font-medium text-white/95">
                {t.quickReportsHint}
              </p>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>

        {/* 3 Warm KPI Stat Cards with Pastel Badges */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#E5E7F5] bg-white p-4 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-200">
                {t.kpiSavedPapers}
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200">
                <Layers className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-[#1E2240] dark:text-white">
              {savedPapers.length}
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-200">
              {t.kpiSavedPapersSub}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E7F5] bg-white p-4 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-200">
                {t.kpiTotalQuestions}
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200">
                <ListChecks className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-[#1E2240] dark:text-white">
              {totalQuestions}
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-200">
              {t.kpiTotalQuestionsSub}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E7F5] bg-white p-4 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-200">
                {t.kpiMockTests}
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                <ClipboardCheck className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-[#1E2240] dark:text-white">
              {submissions.length}
            </p>
            {submissions.length === 0 ? (
              <Link
                href="/paper"
                className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
              >
                <span>{t.shareTestNudge}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-200">
                {syncSource === "firestore"
                  ? locale === "ml"
                    ? "തത്സമയ ഓൺലൈൻ ഫലങ്ങൾ"
                    : "Live online submissions"
                  : t.kpiMockTestsSub}
              </p>
            )}
          </div>
        </div>

        {/* 6 Bold Colorful Menu Tiles (Single-Language, Fits 1366x768 Above the Fold) */}
        <NavigationTiles lang={locale} />

        {/* Clean Recent Papers Strip (Below the 6 Colorful Tiles) */}
        <div className="rounded-2xl border border-[#E5E7F5] bg-white p-5 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#1E2240] dark:text-white">
                {t.recentCardTitle}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-200">
                {t.recentCardSub}
              </p>
            </div>
            <Link
              href="/paper"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
            >
              <span>{t.viewAllBtn}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {visiblePapers.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#E5E7F5] bg-[#F5F7FF] px-4 py-3 text-xs text-slate-600 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-slate-200">
              <span>
                {locale === "ml"
                  ? "സജീവമായ പേപ്പറുകളൊന്നും ഇതുവരെയില്ല."
                  : "No recent papers available yet."}
              </span>
              <Link
                href="/create"
                className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.newPaperBtn}
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {visiblePapers.slice(0, 4).map((paper) => (
                <div
                  key={paper.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5E7F5] bg-[#F5F7FF]/70 p-3.5 dark:border-[#2A305C] dark:bg-[#1E2346] sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[#1E2240] dark:text-white">
                      {paper.title}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-200">
                      {(paper.courseName || paper.pattern) +
                        " • " +
                        paper.questions.length +
                        " " +
                        t.colQuestions}
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenPaper(paper, "paper")}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1E2240] border border-[#E5E7F5] hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#171B36] dark:text-white"
                    >
                      <FileText className="h-3 w-3 shrink-0 text-indigo-600 dark:text-indigo-300" />
                      <span className="truncate">{t.openBtn}</span>
                    </button>
                    <Link
                      href={`/omr-scan?paperId=${encodeURIComponent(paper.id)}`}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200 hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-[#171B36] dark:text-emerald-300"
                    >
                      <ScanLine className="h-3 w-3 shrink-0" />
                      <span className="truncate">{t.scanOmrBtn}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleCopyQuizUrl(paper)}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
                    >
                      {copiedPaperId === paper.id ? (
                        <Check className="h-3 w-3 shrink-0" />
                      ) : (
                        <Share2 className="h-3 w-3 shrink-0" />
                      )}
                      <span className="truncate">
                        {copiedPaperId === paper.id ? t.copiedBtn : t.shareBtn}
                      </span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Border-lined Table of Recent / Sample Papers */}
        <div className="overflow-hidden rounded-2xl border border-[#E5E7F5] bg-white shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
          <div className="flex flex-col justify-between gap-3 border-b border-[#E5E7F5] px-5 py-4 dark:border-[#2A305C]">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-sm font-bold text-[#1E2240] dark:text-white">
                  {t.recentPapersTitle}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-200">
                  {t.recentPapersSub}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {courseFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => void handleCopyCourseQuizLink(courseFilter)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-200"
                  >
                    {copiedCourseLink ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        {locale === "ml" ? "ലിങ്ക് പകർത്തി!" : "Course Link Copied!"}
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" />
                        {locale === "ml" ? "കോഴ്സ് ടെസ്റ്റ് ലിങ്ക്" : "Copy Course Quiz Link"}
                      </>
                    )}
                  </button>
                )}
                {archivedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowArchived((prev) => !prev)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-medium transition ${
                      showArchived
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-[#E5E7F5] bg-[#F5F7FF] text-slate-700 hover:text-indigo-900 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white"
                    }`}
                  >
                    {showArchived
                      ? `${locale === "ml" ? "എല്ലാം കാണിക്കുന്നു" : "Showing All"} (${savedPapers.length})`
                      : `${locale === "ml" ? "മാറ്റിവച്ചവ കാണുക" : "Show Archived"} (${archivedCount})`}
                  </button>
                )}
              </div>
            </div>

            {visiblePresets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCourseFilter("all")}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    courseFilter === "all"
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-[#E5E7F5] bg-[#F5F7FF] text-slate-700 hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-slate-200"
                  }`}
                >
                  {tCommon.all} ({basePapers.length})
                </button>
                {visiblePresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setCourseFilter(preset.id)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      courseFilter === preset.id
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200"
                        : "border-[#E5E7F5] bg-white text-slate-700 hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-slate-200"
                    }`}
                  >
                    {preset.shortName}
                  </button>
                ))}
              </div>
            )}
          </div>

          {visiblePapers.length === 0 ? (
            <div className="space-y-3 px-5 py-10 text-center">
              <p className="text-xs text-slate-600 dark:text-slate-100">
                {savedPapers.length === 0
                  ? locale === "ml"
                    ? "ഇതുവരെ പേപ്പറുകളൊന്നും സേവ് ചെയ്തിട്ടില്ല. പുതിയത് ഉണ്ടാക്കാം അല്ലെങ്കിൽ സാമ്പിൾ പേപ്പർ തുറക്കാം."
                    : "No saved question papers yet. Create a new test or load the sample paper."
                  : locale === "ml"
                  ? "സേവ് ചെയ്ത എല്ലാ പേപ്പറുകളും ഇപ്പോൾ മാറ്റിവച്ചവയിലാണ്."
                  : "All saved papers are currently archived."}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Link
                  href="/create"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:from-indigo-700 hover:to-violet-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.newPaperBtn}
                </Link>
                {savedPapers.length === 0 && (
                  <button
                    type="button"
                    onClick={handleLoadSamplePaper}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7F5] bg-white px-3.5 py-2 text-xs font-medium text-[#1E2240] hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
                    {locale === "ml" ? "സാമ്പിൾ പേപ്പർ തുറക്കുക" : "Load Sample Paper"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Mobile Stacked Paper Cards (< md) */}
              <div className="divide-y divide-[#E5E7F5] md:hidden dark:divide-[#2A305C]">
                {visiblePapers.map((paper) => {
                  const isActive = paper.id === activePaperId;
                  const isArchived = paper.isPublished === false;
                  return (
                    <div
                      key={`m-${paper.id}`}
                      className={`space-y-2.5 p-4 text-xs ${
                        isArchived ? "opacity-75" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#1E2240] dark:text-white break-words">
                            {paper.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-200">
                            {paper.courseName || paper.pattern} • {paper.language} •{" "}
                            {paper.questions.length} {t.colQuestions}
                          </p>
                        </div>
                        {isActive && !isArchived && (
                          <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200">
                            {locale === "ml" ? "സജീവം" : "Active"}
                          </span>
                        )}
                      </div>
                      <PaperPrimaryActionsBar
                        paper={paper}
                        copiedPaperId={copiedPaperId}
                        onOpenA4={(p) => handleOpenPaper(p, "paper")}
                        onLaunchQuiz={(p) => handleOpenPaper(p, "quiz")}
                        onShare={(p) => void handleCopyQuizUrl(p)}
                        onRename={(p) => setRenameTarget(p)}
                        onDuplicate={(p) => handleDuplicate(p)}
                        onToggleArchive={(p) => handleToggleArchive(p)}
                        onDownloadKey={(p) => {
                          downloadPaperAnswerKey(p);
                          showToast(
                            locale === "ml"
                              ? "ഉത്തരസൂചിക ഡൗൺലോഡ് ചെയ്തു"
                              : "Answer key downloaded"
                          );
                        }}
                        onExportLms={(p) => setExportTarget(p)}
                        onRequestDelete={(p) => setDeleteTarget(p)}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Desktop / Tablet Table (md+) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E7F5] bg-[#F5F7FF] text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white">
                      <th className="px-5 py-3">{t.colTitle}</th>
                      <th className="px-3 py-3">{t.colPreset}</th>
                      <th className="px-3 py-3">{t.colLanguage}</th>
                      <th className="px-3 py-3">{t.colQuestions}</th>
                      <th className="px-5 py-3 text-right">{t.colActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7F5] dark:divide-[#2A305C]">
                    {visiblePapers.map((paper) => {
                      const isActive = paper.id === activePaperId;
                      const isArchived = paper.isPublished === false;
                      return (
                        <tr
                          key={paper.id}
                          className={`transition-colors hover:bg-[#F5F7FF]/70 dark:hover:bg-white/5 ${
                            isArchived ? "opacity-75" : ""
                          }`}
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <FileText className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
                              <span className="font-semibold text-[#1E2240] dark:text-white">
                                {paper.title}
                              </span>
                              {isActive && !isArchived && (
                                <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                                  • {locale === "ml" ? "സജീവം" : "Active"}
                                </span>
                              )}
                              {isArchived && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/25 dark:text-amber-200">
                                  {locale === "ml" ? "മാറ്റിവച്ചത്" : "Archived"}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3.5 text-slate-700 dark:text-slate-100">
                            {paper.courseName || paper.pattern}
                          </td>
                          <td className="px-3 py-3.5 text-slate-700 dark:text-slate-100">
                            {paper.language}
                          </td>
                          <td className="px-3 py-3.5 font-semibold text-[#1E2240] dark:text-white">
                            {paper.questions.length}
                          </td>
                          <td className="px-5 py-3.5 text-right md:whitespace-nowrap">
                            <PaperPrimaryActionsBar
                              paper={paper}
                              copiedPaperId={copiedPaperId}
                              onOpenA4={(p) => handleOpenPaper(p, "paper")}
                              onLaunchQuiz={(p) => handleOpenPaper(p, "quiz")}
                              onShare={(p) => void handleCopyQuizUrl(p)}
                              onRename={(p) => setRenameTarget(p)}
                              onDuplicate={(p) => handleDuplicate(p)}
                              onToggleArchive={(p) => handleToggleArchive(p)}
                              onDownloadKey={(p) => {
                                downloadPaperAnswerKey(p);
                                showToast(
                                  locale === "ml"
                                    ? "ഉത്തരസൂചിക ഡൗൺലോഡ് ചെയ്തു"
                                    : "Answer key downloaded"
                                );
                              }}
                              onExportLms={(p) => setExportTarget(p)}
                              onRequestDelete={(p) => setDeleteTarget(p)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Live Combined Student Leaderboard + CSV Export */}
        <div className="overflow-hidden rounded-2xl border border-[#E5E7F5] bg-white shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
          <div className="flex flex-col justify-between gap-3 border-b border-[#E5E7F5] px-5 py-4 dark:border-[#2A305C] sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-[#1E2240] dark:text-white">
                    {t.rankListTitle}
                  </h2>
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-200">
                    ({submissions.length}{" "}
                    {locale === "ml" ? "പരീക്ഷകൾ" : "submissions"} •{" "}
                    {syncSource === "firestore"
                      ? locale === "ml"
                        ? "തത്സമയം"
                        : "Live"
                      : locale === "ml"
                      ? "ലോക്കൽ"
                      : "Local"}
                    )
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-200">
                  {locale === "ml" ? "വിദ്യാർത്ഥികൾക്കുള്ള ലിങ്ക്:" : "Student test link:"}{" "}
                  <Link
                    href={`/quiz/${encodeURIComponent(selectedPaper.id)}`}
                    className="font-mono text-indigo-700 hover:underline dark:text-indigo-300"
                  >
                    /quiz/{selectedPaper.id}
                  </Link>{" "}
                  •{" "}
                  <Link
                    href={`/results/${encodeURIComponent(selectedPaper.id)}`}
                    className="font-semibold text-[#1E2240] hover:underline dark:text-white"
                  >
                    {locale === "ml" ? "മുഴുവൻ ഫലങ്ങൾ →" : "Full Results Page →"}
                  </Link>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedLeaderboardPaperId}
                onChange={(e) => setSelectedLeaderboardPaperId(e.target.value)}
                aria-label="Select paper for rank list"
                className="max-w-[240px] rounded-xl border border-[#E5E7F5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E2240] focus:border-indigo-500 focus:outline-none dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white"
              >
                {savedPapers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={submissions.length === 0}
                onClick={() =>
                  downloadRankListCsv(submissions, selectedPaper.title)
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:from-indigo-700 hover:to-violet-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" />
                {t.downloadCsv}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {submissions.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-600 dark:text-slate-100">
                {t.noSubmissionsYet} (
                <strong className="text-[#1E2240] dark:text-white">
                  {selectedPaper.title}
                </strong>
                ) —{" "}
                <Link
                  href={`/quiz/${encodeURIComponent(selectedPaper.id)}`}
                  className="font-mono text-indigo-700 hover:underline dark:text-indigo-300"
                >
                  /quiz/{selectedPaper.id}
                </Link>
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7F5] bg-[#F5F7FF] text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white">
                    <th className="px-5 py-3">{locale === "ml" ? "റാങ്ക്" : "Rank"}</th>
                    <th className="px-4 py-3">{locale === "ml" ? "രജിസ്റ്റർ നമ്പർ" : "Register No"}</th>
                    <th className="px-4 py-3">{locale === "ml" ? "പേര്" : "Student Name"}</th>
                    <th className="px-4 py-3">{locale === "ml" ? "ഫോൺ" : "Phone"}</th>
                    <th className="px-4 py-3">{locale === "ml" ? "മാർക്ക്" : "Score"}</th>
                    <th className="px-4 py-3">{locale === "ml" ? "ശരി / തെറ്റ്" : "Correct / Wrong"}</th>
                    <th className="px-5 py-3 text-right">{locale === "ml" ? "സമയം" : "Time"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7F5] dark:divide-[#2A305C]">
                  {submissions.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      className="transition-colors hover:bg-[#F5F7FF]/70 dark:hover:bg-white/5"
                    >
                      <td className="px-5 py-3 font-semibold text-[#1E2240] dark:text-white">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-[#1E2240] dark:text-white">
                        {entry.registerNumber}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#1E2240] dark:text-white">
                        {entry.name}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-100">
                        {entry.phone || "—"}
                      </td>
                      <td className="px-4 py-3 font-semibold text-indigo-700 dark:text-indigo-300">
                        {entry.score} / {entry.maxScore}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-100">
                        {entry.correctCount}✓ / {entry.wrongCount}✗
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-slate-600 dark:text-slate-100">
                        {formatMmSs(entry.timeTakenSeconds)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Sample Paper Preview */}
        <div className="rounded-2xl border border-[#E5E7F5] bg-white shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7F5] px-5 py-3.5 dark:border-[#2A305C]">
            <h2 className="text-sm font-bold text-[#1E2240] dark:text-white">
              {t.sampleSectionTitle}
            </h2>
            <button
              type="button"
              onClick={() => setShowSampleAnswers((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7F5] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white dark:hover:bg-white/10"
            >
              <Eye className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
              {showSampleAnswers ? t.hideAnswers : t.showAnswers}
            </button>
          </div>

          <div className="divide-y divide-[#E5E7F5] dark:divide-[#2A305C]">
            {SAMPLE_PSC_MALAYALAM_QUESTIONS.map((q, idx) => (
              <div key={q.id} className="px-5 py-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-200">
                    {idx + 1}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-malayalam text-sm font-medium text-[#1E2240] dark:text-white">
                      <MathText text={q.question} />
                    </div>
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {(["A", "B", "C", "D"] as const).map((optKey) => {
                        const isCorrect =
                          showSampleAnswers && q.correctAnswer === optKey;
                        return (
                          <div
                            key={optKey}
                            className={`font-malayalam rounded-xl border px-3 py-1.5 text-xs ${
                              isCorrect
                                ? "border-emerald-300 bg-emerald-50/70 font-semibold text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-white"
                                : "border-[#E5E7F5] bg-[#F5F7FF] text-slate-700 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-slate-100"
                            }`}
                          >
                            <span className="mr-1.5 font-semibold">
                              ({optKey})
                            </span>
                            <MathText text={q.options[optKey]} inline />
                          </div>
                        );
                      })}
                    </div>
                    {showSampleAnswers && (
                      <div className="font-malayalam mt-2 text-xs text-slate-600 dark:text-slate-100">
                        <strong className="text-[#1E2240] dark:text-white">
                          {locale === "ml" ? "ഉത്തരം" : "Answer"} ({q.correctAnswer}):
                        </strong>{" "}
                        <MathText text={q.explanation} inline />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <BrandingModal
        open={brandModalOpen}
        onClose={() => setBrandModalOpen(false)}
      />

      <RenamePaperModal
        paper={renameTarget}
        onCancel={() => setRenameTarget(null)}
        onSave={handleSaveRename}
      />

      <DeletePaperModal
        paper={deleteTarget}
        deleting={deletingPaper}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />

      <LmsExportModal
        open={Boolean(exportTarget)}
        paper={exportTarget}
        institute={activeInstitute}
        onClose={() => setExportTarget(null)}
      />

      <PaperToast message={toastMsg} />
    </AppShell>
  );
}
