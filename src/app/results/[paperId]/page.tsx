"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  MessageCircle,
  Microscope,
  Play,
  ScanLine,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import ExamForensicsPanel from "@/components/ExamForensicsPanel";
import IntegrityAuditDrawer, {
  getTrustBadgeColors,
} from "@/components/IntegrityAuditDrawer";
import RankCardModal from "@/components/RankCardModal";
import { downloadRankListCsv } from "@/lib/csv";
import { toInstituteTitleCase } from "@/lib/format";
import {
  fetchPaperFromFirestore,
  subscribeToPaperSubmissions,
} from "@/lib/firestore-service";
import { buildShareableQuizUrl } from "@/lib/share";
import { DEFAULT_INSTITUTE, DEFAULT_SAMPLE_PAPER } from "@/lib/sample-data";
import { useUiLocale } from "@/lib/ui-i18n";
import { Institute, Paper, Submission } from "@/types/schema";

function formatMmSs(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function ResultsContent() {
  const [locale] = useUiLocale();
  const params = useParams<{ paperId: string }>();
  const rawId = params?.paperId;
  const paperId = rawId ? decodeURIComponent(rawId) : "";

  const [paper, setPaper] = useState<Paper>(DEFAULT_SAMPLE_PAPER);
  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [syncSource, setSyncSource] = useState<"firestore" | "local">("local");
  const [resultsTab, setResultsTab] = useState<"leaderboard" | "forensics">(
    "leaderboard"
  );
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [rankCardTarget, setRankCardTarget] = useState<{
    entry: Submission;
    rank: number;
  } | null>(null);
  const [auditTarget, setAuditTarget] = useState<Submission | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!paperId) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setLoading(true);
      const res = await fetchPaperFromFirestore(paperId);
      if (!active) return;
      if (!res) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setPaper(res.paper);
      setInstitute(res.institute);
      setNotFound(false);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [paperId]);

  useEffect(() => {
    if (!paperId || notFound) return;
    const unsubscribe = subscribeToPaperSubmissions(
      paperId,
      (entries, source) => {
        setSubmissions(entries);
        setSyncSource(source);
      }
    );
    return () => unsubscribe();
  }, [paperId, notFound]);

  if (loading) {
    return (
      <div className="mx-auto flex max-w-6xl items-center justify-center px-4 py-16 text-sm text-slate-500 dark:text-slate-100">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading results...
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="text-base font-semibold text-[#0F172A] dark:text-white">
            Results Not Found
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-100">
            Could not locate a paper with ID &ldquo;{paperId}&rdquo;.
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Overview
          </Link>
        </div>
      </div>
    );
  }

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

  const handleCopyQuizUrl = async () => {
    const url = buildShareableQuizUrl(paper);
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-100 mb-1">
            <Link href="/" className="hover:text-[#0F172A] dark:hover:text-white inline-flex items-center gap-1">
              <ArrowLeft className="h-3.5 w-3.5" />
              Overview
            </Link>
            <span>/</span>
            <span>{toInstituteTitleCase(institute.instituteName)}</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
            {paper.title} — Live Results
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-100">
            {paper.courseName || paper.pattern} • Marking: +
            {paper.markingScheme?.positiveMark ?? 1} / -
            {paper.markingScheme?.negativeMark ?? 0} •{" "}
            {syncSource === "firestore" ? "Firestore Live" : "Local Mode"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyQuizUrl()}
            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#2563EB] hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
          >
            {copiedUrl ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Quiz Link Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy /quiz/{paper.id}
              </>
            )}
          </button>

          <Link
            href={`/quiz/${encodeURIComponent(paper.id)}`}
            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
          >
            <Play className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
            Open Mock Test
          </Link>

          <Link
            href={`/omr-scan?paperId=${encodeURIComponent(paper.id)}`}
            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-500/30"
          >
            <ScanLine className="h-3.5 w-3.5" />
            Camera OMR (₹0)
          </Link>

          <Link
            href={`/results/${encodeURIComponent(paper.id)}/scan`}
            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-md border border-[#2563EB]/30 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#2563EB] hover:bg-blue-100/70 dark:border-sky-400/30 dark:bg-blue-500/20 dark:text-sky-200 dark:hover:bg-blue-500/30"
          >
            <ScanLine className="h-3.5 w-3.5" />
            AI OMR Scan
          </Link>

          <button
            type="button"
            disabled={submissions.length === 0}
            onClick={() => downloadRankListCsv(submissions, paper.title)}
            className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#2563EB] dark:hover:bg-blue-600"
          >
            <Download className="h-3.5 w-3.5" />
            Download Rank List (CSV)
          </button>
        </div>
      </div>

      {/* KPIs */}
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

      {/* Teacher Tabs: Rank List vs Item Forensics */}
      <div className="border-b border-[#E2E8F0] dark:border-slate-800">
        <nav className="-mb-px flex gap-6" aria-label="Results view tabs">
          <button
            type="button"
            onClick={() => setResultsTab("leaderboard")}
            className={`inline-flex items-center gap-2 border-b-2 pb-3 text-xs font-semibold transition ${
              resultsTab === "leaderboard"
                ? "border-[#0F172A] text-[#0F172A] dark:border-[#2563EB] dark:text-white"
                : "border-transparent text-slate-500 hover:text-[#0F172A] dark:text-slate-200 dark:hover:text-white"
            }`}
          >
            <Trophy className="h-4 w-4 text-[#F59E0B]" />
            Rank List ({submissions.length})
          </button>
          <button
            type="button"
            onClick={() => setResultsTab("forensics")}
            className={`inline-flex items-center gap-2 border-b-2 pb-3 text-xs font-semibold transition ${
              resultsTab === "forensics"
                ? "border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-white"
                : "border-transparent text-slate-500 hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
            }`}
          >
            <Microscope className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
            {locale === "ml" ? "ചോദ്യങ്ങളുടെ നിലവാരം" : "Question Quality Check"}
          </button>
        </nav>
      </div>

      {resultsTab === "forensics" ? (
        <ExamForensicsPanel
          paper={paper}
          institute={institute}
          submissions={submissions}
        />
      ) : (
      /* Combined Leaderboard Table */
      <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#F59E0B]" />
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              Combined Rank List
            </h2>
          </div>
          <Link
            href="/paper"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] dark:text-sky-300 hover:underline"
          >
            <FileText className="h-3.5 w-3.5" />
            Open A4 Paper
          </Link>
        </div>

        {submissions.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-100">
            No student submissions recorded yet for this paper.
          </div>
        ) : (
          <>
            {/* Mobile Compact Stacked Cards (< 768px) */}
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

                  <div className="flex flex-wrap items-center gap-2">
                    {entry.integrityAudit && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${getTrustBadgeColors(
                          entry.integrityAudit.trustBand
                        )}`}
                      >
                        <ShieldCheck className="h-3 w-3" />
                        {entry.integrityAudit.trustScore} (
                        {entry.integrityAudit.trustBand})
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setAuditTarget(entry)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                      Audit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRankCardTarget({ entry, rank: idx + 1 })
                      }
                      className="flex flex-1 min-h-[40px] items-center justify-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Share Rank Card
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Tablet & Desktop Overflow Table */}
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
                    <th className="px-4 py-3">Trust Score</th>
                    <th className="px-4 py-3">Submitted Time</th>
                    <th className="px-5 py-3 text-right">Actions</th>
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
                      <td className="px-4 py-3">
                        {entry.integrityAudit ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${getTrustBadgeColors(
                              entry.integrityAudit.trustBand
                            )}`}
                          >
                            {entry.integrityAudit.trustScore} •{" "}
                            {entry.integrityAudit.trustBand}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-100">
                        {new Date(entry.submittedAt).toLocaleString()}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAuditTarget(entry)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          >
                            <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                            Audit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRankCardTarget({ entry, rank: idx + 1 })
                            }
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Rank Card
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      )}

      <RankCardModal
        open={rankCardTarget !== null}
        onClose={() => setRankCardTarget(null)}
        institute={institute}
        paper={paper}
        submission={rankCardTarget?.entry || null}
        rank={rankCardTarget?.rank || 1}
        totalCandidates={submissions.length}
      />

      <IntegrityAuditDrawer
        submission={auditTarget}
        onClose={() => setAuditTarget(null)}
      />
    </div>
  );
}

export default function ResultsPage() {
  return (
    <AppShell pageTitle="Live Results">
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-slate-500">
            Loading live results...
          </div>
        }
      >
        <ResultsContent />
      </Suspense>
    </AppShell>
  );
}
