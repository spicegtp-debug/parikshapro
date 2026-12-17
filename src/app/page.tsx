"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  FileText,
  Layers,
  ListChecks,
  Play,
  Plus,
  Share2,
  Trophy,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import BrandingModal from "@/components/BrandingModal";
import NavigationTiles from "@/components/NavigationTiles";
import { downloadRankListCsv } from "@/lib/csv";
import {
  subscribeToPaperSubmissions,
  syncPaperToFirestore,
} from "@/lib/firestore-service";
import {
  DEFAULT_SAMPLE_PAPER,
  SAMPLE_LEADERBOARD,
  SAMPLE_PSC_MALAYALAM_QUESTIONS,
} from "@/lib/sample-data";
import { buildShareableQuizUrl } from "@/lib/share";
import {
  duplicateSavedPaper,
  getActivePaper,
  getBranding,
  getSavedPapers,
  saveActivePaper,
} from "@/lib/storage";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import { ExamPaper, LeaderboardEntry } from "@/types/pariksha";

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
  const [locale] = useUiLocale();
  const t = UI_STRINGS[locale].home;

  useEffect(() => {
    const sync = () => {
      const papers = getSavedPapers();
      const active = getActivePaper();
      setSavedPapers(papers);
      setActivePaperId(active.id);
      setSelectedLeaderboardPaperId((prev) =>
        papers.some((p) => p.id === prev) ? prev : active.id
      );
    };
    const raf = requestAnimationFrame(sync);
    window.addEventListener("parikshapro-paper-updated", sync);
    window.addEventListener("parikshapro-papers-updated", sync);
    window.addEventListener("storage", sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-paper-updated", sync);
      window.removeEventListener("parikshapro-papers-updated", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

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
      router.push("/paper");
    }
  };

  const handleCopyQuizUrl = async (paper: ExamPaper) => {
    void syncPaperToFirestore(paper, getBranding());
    const url = buildShareableQuizUrl(paper);
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiedPaperId(paper.id);
    setTimeout(() => setCopiedPaperId(null), 2200);
  };

  const handleDuplicate = (id: string) => {
    const copied = duplicateSavedPaper(id);
    if (copied) {
      setSavedPapers(getSavedPapers());
      setActivePaperId(copied.id);
      setSelectedLeaderboardPaperId(copied.id);
      void syncPaperToFirestore(copied, getBranding());
    }
  };

  return (
    <AppShell pageTitle={t.title}>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Compact Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
              {t.title}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">{t.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBrandModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
            >
              <Building2 className="h-4 w-4 text-slate-500" />
              {t.customizeBrand}
            </button>
            <Link
              href="/create"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              {t.newPaperBtn}
            </Link>
          </div>
        </div>

        {/* 3 Flat KPI Stat Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                {t.kpiSavedPapers}
              </span>
              <Layers className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A]">
              {savedPapers.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">{t.kpiSavedPapersSub}</p>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                {t.kpiTotalQuestions}
              </span>
              <ListChecks className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A]">
              {totalQuestions}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {t.kpiTotalQuestionsSub}
            </p>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                {t.kpiMockTests}
              </span>
              <ClipboardCheck className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A]">
              {submissions.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {syncSource === "firestore"
                ? "Live Firestore submissions"
                : t.kpiMockTestsSub}
            </p>
          </div>
        </div>

        {/* Quick Navigation Tile Grid */}
        <NavigationTiles lang={locale} />

        {/* Border-lined Table of Recent / Sample Papers */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="border-b border-[#E2E8F0] px-5 py-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {t.recentPapersTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">{t.recentPapersSub}</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">{t.colTitle}</th>
                  <th className="px-4 py-3">{t.colPreset}</th>
                  <th className="px-4 py-3">{t.colLanguage}</th>
                  <th className="px-4 py-3">{t.colQuestions}</th>
                  <th className="px-5 py-3 text-right">{t.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {savedPapers.map((paper) => {
                  const isActive = paper.id === activePaperId;
                  return (
                    <tr
                      key={paper.id}
                      className="transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                          <span className="font-medium text-[#0F172A]">
                            {paper.title}
                          </span>
                          {isActive && (
                            <span className="text-[11px] font-medium text-[#2563EB]">
                              • Active
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {paper.courseName || paper.pattern}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {paper.language}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-[#0F172A]">
                        {paper.questions.length}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenPaper(paper, "paper")}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                          >
                            <FileText className="h-3.5 w-3.5 text-slate-500" />
                            {t.openA4Paper}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenPaper(paper, "quiz")}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#2563EB] hover:bg-blue-50/60"
                          >
                            <Play className="h-3.5 w-3.5" />
                            {t.launchQuiz}
                          </button>
                          <Link
                            href={`/results/${encodeURIComponent(paper.id)}`}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                          >
                            <Trophy className="h-3.5 w-3.5 text-[#F59E0B]" />
                            Results
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleCopyQuizUrl(paper)}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                            title={`/quiz/${paper.id}`}
                          >
                            {copiedPaperId === paper.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Share2 className="h-3.5 w-3.5" />
                                Share
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(paper.id)}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                            title={t.duplicate}
                          >
                            <Copy className="h-3.5 w-3.5" />
                            {t.duplicate}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Combined Student Leaderboard + CSV Export */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="flex flex-col justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Live Combined Rank List
                  </h2>
                  <span className="text-[11px] font-medium text-slate-500">
                    ({submissions.length} submissions •{" "}
                    {syncSource === "firestore"
                      ? "Firestore Live"
                      : "Local Mode"}
                    )
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Real-time student scores submitted via{" "}
                  <Link
                    href={`/quiz/${encodeURIComponent(selectedPaper.id)}`}
                    className="font-mono text-[#2563EB] hover:underline"
                  >
                    /quiz/{selectedPaper.id}
                  </Link>{" "}
                  •{" "}
                  <Link
                    href={`/results/${encodeURIComponent(selectedPaper.id)}`}
                    className="font-medium text-[#0F172A] hover:underline"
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
                className="max-w-[240px] rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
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
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" />
                Download Rank List (CSV)
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {submissions.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500">
                No student submissions yet for{" "}
                <strong className="text-[#0F172A]">{selectedPaper.title}</strong>
                . Share{" "}
                <Link
                  href={`/quiz/${encodeURIComponent(selectedPaper.id)}`}
                  className="font-mono text-[#2563EB] hover:underline"
                >
                  /quiz/{selectedPaper.id}
                </Link>{" "}
                with your students to collect live ranks.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3">Rank</th>
                    <th className="px-4 py-3">Register No</th>
                    <th className="px-4 py-3">Student Name</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Correct / Wrong</th>
                    <th className="px-5 py-3 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {submissions.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      className="transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="px-5 py-3 font-semibold text-[#0F172A]">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-[#0F172A]">
                        {entry.registerNumber}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#0F172A]">
                        {entry.name}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {entry.phone || "—"}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#2563EB]">
                        {entry.score} / {entry.maxScore}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {entry.correctCount}✓ / {entry.wrongCount}✗
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-slate-600">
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
        <div className="rounded-lg border border-[#E2E8F0] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {t.sampleSectionTitle}
            </h2>
            <button
              type="button"
              onClick={() => setShowSampleAnswers((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Eye className="h-3.5 w-3.5 text-slate-500" />
              {showSampleAnswers ? t.hideAnswers : t.showAnswers}
            </button>
          </div>

          <div className="divide-y divide-[#E2E8F0]">
            {SAMPLE_PSC_MALAYALAM_QUESTIONS.map((q, idx) => (
              <div key={q.id} className="px-5 py-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 text-xs font-semibold text-slate-400">
                    {idx + 1}.
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="font-malayalam whitespace-pre-line text-sm font-medium text-[#0F172A]">
                      {q.question}
                    </p>
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {(["A", "B", "C", "D"] as const).map((optKey) => {
                        const isCorrect =
                          showSampleAnswers && q.correctAnswer === optKey;
                        return (
                          <div
                            key={optKey}
                            className={`font-malayalam rounded border px-3 py-1.5 text-xs ${
                              isCorrect
                                ? "border-emerald-300 bg-emerald-50/70 font-semibold text-emerald-950"
                                : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-700"
                            }`}
                          >
                            <span className="font-semibold mr-1.5">
                              ({optKey})
                            </span>
                            {q.options[optKey]}
                          </div>
                        );
                      })}
                    </div>
                    {showSampleAnswers && (
                      <p className="font-malayalam mt-2 text-xs text-slate-600">
                        <strong className="text-[#0F172A]">
                          Answer ({q.correctAnswer}):
                        </strong>{" "}
                        {q.explanation}
                      </p>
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
    </AppShell>
  );
}
