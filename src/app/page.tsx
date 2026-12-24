"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  Check,
  ClipboardCheck,
  Download,
  Eye,
  FileText,
  Layers,
  Link2,
  ListChecks,
  Plus,
  RotateCcw,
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
  const [locale] = useUiLocale();
  const t = UI_STRINGS[locale].home;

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
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F8FAFC] px-4 text-center dark:bg-slate-950">
        <div className="h-12 w-12 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-sm dark:border-slate-700">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/parikshapro-logo.jpg"
            alt="ParikshaPro"
            className="h-full w-full object-contain"
          />
        </div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-100">
          Loading ParikshaPro workspace...
        </p>
      </div>
    );
  }

  return (
    <AppShell pageTitle={t.title}>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {hasUnconfiguredCourseScope(activeInstitute) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs text-slate-800 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-slate-100">
            <span>
              <strong>Configure Institute Courses:</strong> Enable only the
              exams your academy teaches (PSC, NEET, JEE, KEAM, UPSC, SSC, Tuition)
              to simplify paper creation and student portals.
            </span>
            <div className="flex items-center gap-2">
              <Link
                href="/settings?tab=courses"
                className="rounded-md bg-[#2563EB] px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
              >
                Choose Active Courses →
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
                className="rounded px-2.5 py-1.5 text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Compact Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
              {t.title}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-100">
              {t.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBrandModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
            >
              <Building2 className="h-4 w-4 text-slate-500 dark:text-slate-100" />
              {t.customizeBrand}
            </button>
            <Link
              href="/create"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              <Plus className="h-4 w-4" />
              {t.newPaperBtn}
            </Link>
          </div>
        </div>

        {/* 3 Flat KPI Stat Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-100">
                {t.kpiSavedPapers}
              </span>
              <Layers className="h-4 w-4 text-slate-400 dark:text-slate-200" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
              {savedPapers.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-100">
              {t.kpiSavedPapersSub}
            </p>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-100">
                {t.kpiTotalQuestions}
              </span>
              <ListChecks className="h-4 w-4 text-slate-400 dark:text-slate-200" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
              {totalQuestions}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-100">
              {t.kpiTotalQuestionsSub}
            </p>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-100">
                {t.kpiMockTests}
              </span>
              <ClipboardCheck className="h-4 w-4 text-slate-400 dark:text-slate-200" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
              {submissions.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-100">
              {syncSource === "firestore"
                ? "Live Firestore submissions"
                : t.kpiMockTestsSub}
            </p>
          </div>
        </div>

        {/* Quick Navigation Tile Grid */}
        <NavigationTiles lang={locale} />

        {/* Border-lined Table of Recent / Sample Papers */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4 dark:border-slate-800">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                  {t.recentPapersTitle}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-100">
                  {t.recentPapersSub}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {courseFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => void handleCopyCourseQuizLink(courseFilter)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-[#2563EB] hover:bg-blue-100 dark:border-sky-500/30 dark:bg-blue-950/50 dark:text-sky-300"
                  >
                    {copiedCourseLink ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Course Link Copied!
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" />
                        Copy Course Quiz Link
                      </>
                    )}
                  </button>
                )}
                {archivedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowArchived((prev) => !prev)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-medium transition ${
                      showArchived
                        ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                        : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 hover:text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:text-white"
                    }`}
                  >
                    {showArchived
                      ? `Showing All (${savedPapers.length})`
                      : `Show Archived (${archivedCount})`}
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
                      ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  }`}
                >
                  All Courses ({basePapers.length})
                </button>
                {visiblePresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setCourseFilter(preset.id)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      courseFilter === preset.id
                        ? "border-[#2563EB] bg-blue-50 text-[#2563EB] dark:border-sky-400 dark:bg-blue-950/60 dark:text-sky-200"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {preset.shortName}
                  </button>
                ))}
              </div>
            )}
          </div>

          {visiblePapers.length === 0 ? (
            <div className="px-5 py-10 text-center space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-100">
                {savedPapers.length === 0
                  ? "No saved question papers yet. Create a new paper or load the Kerala PSC sample."
                  : "All saved papers are currently archived."}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Link
                  href="/create"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Paper
                </Link>
                {savedPapers.length === 0 && (
                  <button
                    type="button"
                    onClick={handleLoadSamplePaper}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
                    Load Sample Paper
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800 dark:text-white">
                    <th className="px-5 py-3">{t.colTitle}</th>
                    <th className="px-3 py-3">{t.colPreset}</th>
                    <th className="px-3 py-3">{t.colLanguage}</th>
                    <th className="px-3 py-3">{t.colQuestions}</th>
                    <th className="px-5 py-3 text-right">{t.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                  {visiblePapers.map((paper) => {
                    const isActive = paper.id === activePaperId;
                    const isArchived = paper.isPublished === false;
                    return (
                      <tr
                        key={paper.id}
                        className={`transition-colors hover:bg-[#F8FAFC] dark:hover:bg-slate-800/60 ${
                          isArchived ? "opacity-75" : ""
                        }`}
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <FileText className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-200" />
                            <span className="font-medium text-[#0F172A] dark:text-white">
                              {paper.title}
                            </span>
                            {isActive && !isArchived && (
                              <span className="text-[11px] font-semibold text-[#2563EB] dark:text-sky-300">
                                • Active
                              </span>
                            )}
                            {isArchived && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/25 dark:text-amber-200">
                                Archived
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-slate-600 dark:text-slate-100">
                          {paper.courseName || paper.pattern}
                        </td>
                        <td className="px-3 py-3.5 text-slate-600 dark:text-slate-100">
                          {paper.language}
                        </td>
                        <td className="px-3 py-3.5 font-medium text-[#0F172A] dark:text-white">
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
                              showToast("Answer key downloaded");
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
          )}
        </div>

        {/* Live Combined Student Leaderboard + CSV Export */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4 dark:border-slate-800 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                    Live Combined Rank List
                  </h2>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-100">
                    ({submissions.length} submissions •{" "}
                    {syncSource === "firestore"
                      ? "Firestore Live"
                      : "Local Mode"}
                    )
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-100">
                  Real-time student scores submitted via{" "}
                  <Link
                    href={`/quiz/${encodeURIComponent(selectedPaper.id)}`}
                    className="font-mono text-[#2563EB] dark:text-sky-300 hover:underline"
                  >
                    /quiz/{selectedPaper.id}
                  </Link>{" "}
                  •{" "}
                  <Link
                    href={`/results/${encodeURIComponent(selectedPaper.id)}`}
                    className="font-medium text-[#0F172A] dark:text-white hover:underline"
                  >
                    Full Results Page →
                  </Link>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedLeaderboardPaperId}
                onChange={(e) => setSelectedLeaderboardPaperId(e.target.value)}
                aria-label="Select paper for rank list"
                className="max-w-[240px] rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#2563EB] dark:hover:bg-blue-600"
              >
                <Download className="h-3.5 w-3.5" />
                Download Rank List (CSV)
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {submissions.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-100">
                No student submissions yet for{" "}
                <strong className="text-[#0F172A] dark:text-white">
                  {selectedPaper.title}
                </strong>
                . Share{" "}
                <Link
                  href={`/quiz/${encodeURIComponent(selectedPaper.id)}`}
                  className="font-mono text-[#2563EB] dark:text-sky-300 hover:underline"
                >
                  /quiz/{selectedPaper.id}
                </Link>{" "}
                with your students to collect live ranks.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800 dark:text-white">
                    <th className="px-5 py-3">Rank</th>
                    <th className="px-4 py-3">Register No</th>
                    <th className="px-4 py-3">Student Name</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Correct / Wrong</th>
                    <th className="px-5 py-3 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                  {submissions.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      className="transition-colors hover:bg-[#F8FAFC] dark:hover:bg-slate-800/60"
                    >
                      <td className="px-5 py-3 font-semibold text-[#0F172A] dark:text-white">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-[#0F172A] dark:text-white">
                        {entry.registerNumber}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#0F172A] dark:text-white">
                        {entry.name}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-100">
                        {entry.phone || "—"}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#2563EB] dark:text-sky-300">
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

        {/* Sample Paper Preview (5 Pre-loaded Kerala PSC Malayalam Questions) */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              {t.sampleSectionTitle}
            </h2>
            <button
              type="button"
              onClick={() => setShowSampleAnswers((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <Eye className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
              {showSampleAnswers ? t.hideAnswers : t.showAnswers}
            </button>
          </div>

          <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
            {SAMPLE_PSC_MALAYALAM_QUESTIONS.map((q, idx) => (
              <div key={q.id} className="px-5 py-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 text-xs font-semibold text-slate-400 dark:text-slate-100">
                    {idx + 1}.
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-malayalam text-sm font-medium text-[#0F172A] dark:text-white">
                      <MathText text={q.question} />
                    </div>
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {(["A", "B", "C", "D"] as const).map((optKey) => {
                        const isCorrect =
                          showSampleAnswers && q.correctAnswer === optKey;
                        return (
                          <div
                            key={optKey}
                            className={`font-malayalam rounded border px-3 py-1.5 text-xs ${
                              isCorrect
                                ? "border-emerald-300 bg-emerald-50/70 font-semibold text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-white"
                                : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            }`}
                          >
                            <span className="font-semibold mr-1.5">
                              ({optKey})
                            </span>
                            <MathText text={q.options[optKey]} inline />
                          </div>
                        );
                      })}
                    </div>
                    {showSampleAnswers && (
                      <div className="font-malayalam mt-2 text-xs text-slate-600 dark:text-slate-100">
                        <strong className="text-[#0F172A] dark:text-white">
                          Answer ({q.correctAnswer}):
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
