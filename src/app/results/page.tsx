"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Download,
  ExternalLink,
  MessageCircle,
  Play,
  ScanLine,
  Trophy,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import RankCardModal from "@/components/RankCardModal";
import { downloadRankListCsv } from "@/lib/csv";
import { subscribeToPaperSubmissions } from "@/lib/firestore-service";
import { DEFAULT_INSTITUTE, DEFAULT_SAMPLE_PAPER } from "@/lib/sample-data";
import {
  getActiveInstitute,
  getActivePaper,
  getSavedPapers,
} from "@/lib/storage";
import { Institute, Paper, Submission } from "@/types/schema";

function formatMmSs(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function ResultsIndexPage() {
  const [savedPapers, setSavedPapers] = useState<Paper[]>([
    DEFAULT_SAMPLE_PAPER,
  ]);
  const [selectedPaperId, setSelectedPaperId] = useState<string>(
    DEFAULT_SAMPLE_PAPER.id
  );
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [syncSource, setSyncSource] = useState<"firestore" | "local">("local");
  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [rankCardTarget, setRankCardTarget] = useState<{
    entry: Submission;
    rank: number;
  } | null>(null);

  useEffect(() => {
    const sync = () => {
      const papers = getSavedPapers();
      const active = getActivePaper();
      setSavedPapers(papers);
      setInstitute(getActiveInstitute());
      setSelectedPaperId((prev) =>
        papers.some((p) => p.id === prev) ? prev : active.id
      );
    };
    const raf = requestAnimationFrame(sync);
    window.addEventListener("parikshapro-paper-updated", sync);
    window.addEventListener("parikshapro-papers-updated", sync);
    window.addEventListener("parikshapro-branding-updated", sync);
    window.addEventListener("parikshapro-institutes-updated", sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-paper-updated", sync);
      window.removeEventListener("parikshapro-papers-updated", sync);
      window.removeEventListener("parikshapro-branding-updated", sync);
      window.removeEventListener("parikshapro-institutes-updated", sync);
    };
  }, []);

  useEffect(() => {
    if (!selectedPaperId) return;
    const unsubscribe = subscribeToPaperSubmissions(
      selectedPaperId,
      (entries, source) => {
        setSubmissions(entries);
        setSyncSource(source);
      }
    );
    return () => unsubscribe();
  }, [selectedPaperId]);

  const selectedPaper =
    savedPapers.find((p) => p.id === selectedPaperId) ||
    savedPapers[0] ||
    DEFAULT_SAMPLE_PAPER;

  const highestScore =
    submissions.length > 0
      ? Math.max(...submissions.map((s) => s.score))
      : 0;
  const averageScore =
    submissions.length > 0
      ? Number(
          (
            submissions.reduce((sum, s) => sum + s.score, 0) /
            submissions.length
          ).toFixed(2)
        )
      : 0;

  return (
    <AppShell pageTitle="Results">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
              Live Exam Results
            </h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-100">
              View real-time student rank lists and export CSV scorecards per
              question paper.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedPaperId}
              onChange={(e) => setSelectedPaperId(e.target.value)}
              aria-label="Select paper"
              className="max-w-[260px] rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {savedPapers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>

            <Link
              href={`/results/${encodeURIComponent(selectedPaper.id)}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
            >
              <ExternalLink className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
              Dedicated View
            </Link>

            <Link
              href={`/results/${encodeURIComponent(selectedPaper.id)}/scan`}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2563EB]/30 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#2563EB] hover:bg-blue-100/70 dark:border-sky-400/30 dark:bg-blue-500/20 dark:text-sky-200 dark:hover:bg-blue-500/30"
            >
              <ScanLine className="h-3.5 w-3.5" />
              Scan OMR Sheet
            </Link>

            <button
              type="button"
              disabled={submissions.length === 0}
              onClick={() =>
                downloadRankListCsv(submissions, selectedPaper.title)
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              <Download className="h-3.5 w-3.5" />
              Download Rank List (CSV)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-100">
              Total Submissions
            </span>
            <p className="mt-1.5 text-2xl font-semibold text-[#0F172A] dark:text-white">
              {submissions.length}
            </p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-100">
              Highest Score
            </span>
            <p className="mt-1.5 text-2xl font-semibold text-[#2563EB] dark:text-sky-300">
              {highestScore}
            </p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-100">
              Average Score
            </span>
            <p className="mt-1.5 text-2xl font-semibold text-[#0F172A] dark:text-white">
              {averageScore}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#F59E0B]" />
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                {selectedPaper.title}
              </h2>
              <span className="text-[11px] text-slate-500 dark:text-slate-100">
                • {syncSource === "firestore" ? "Firestore Live" : "Local Mode"}
              </span>
            </div>
            <Link
              href={`/quiz/${encodeURIComponent(selectedPaper.id)}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] dark:text-sky-300 hover:underline"
            >
              <Play className="h-3.5 w-3.5" />
              Open Mock Test
            </Link>
          </div>

          {submissions.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-100">
              No student submissions yet for this paper.
            </div>
          ) : (
            <>
              <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800 md:hidden">
                {submissions.map((entry, idx) => (
                  <div key={entry.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            idx === 0
                              ? "bg-[#0F172A] text-[#F59E0B] dark:bg-[#2563EB] dark:text-white"
                              : "bg-slate-100 text-[#0F172A] dark:bg-slate-800 dark:text-white"
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#0F172A] dark:text-white">
                            {entry.name}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-100">
                            {entry.registerNumber} •{" "}
                            {formatMmSs(entry.timeTakenSeconds)}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-bold text-[#2563EB] dark:text-sky-300">
                          {entry.score} / {entry.maxScore}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-100">
                          {entry.correctCount}✓ / {entry.wrongCount}✗
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setRankCardTarget({ entry, rank: idx + 1 })}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Share Rank Card
                    </button>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800 dark:text-white">
                      <th className="px-5 py-3">Rank</th>
                      <th className="px-4 py-3">Register No</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3">Score</th>
                      <th className="px-4 py-3">Correct / Wrong</th>
                      <th className="px-4 py-3">Time</th>
                      <th className="px-4 py-3">Submitted Time</th>
                      <th className="px-5 py-3 text-right">Rank Card</th>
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
                        <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-100">
                          {formatMmSs(entry.timeTakenSeconds)}
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-100">
                          {new Date(entry.submittedAt).toLocaleString()}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setRankCardTarget({ entry, rank: idx + 1 })
                            }
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Share Rank Card
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      <RankCardModal
        open={rankCardTarget !== null}
        onClose={() => setRankCardTarget(null)}
        institute={institute}
        paper={selectedPaper}
        submission={rankCardTarget?.entry || null}
        rank={rankCardTarget?.rank || 1}
        totalCandidates={submissions.length}
      />
    </AppShell>
  );
}
