"use client";

import React, { useState } from "react";
import {
  Building2,
  CheckCircle2,
  Download,
  Loader2,
  MessageCircle,
  Trophy,
  X,
} from "lucide-react";
import { toInstituteTitleCase } from "@/lib/format";
import {
  buildRankCardWhatsAppUrl,
  buildTopicAccuracySummary,
  renderRankCardPng,
} from "@/lib/rank-card";
import { Institute, Paper, Submission } from "@/types/schema";

interface RankCardModalProps {
  open: boolean;
  onClose: () => void;
  institute: Institute;
  paper: Paper;
  submission: Submission | null;
  rank: number;
  totalCandidates: number;
}

export default function RankCardModal({
  open,
  onClose,
  institute,
  paper,
  submission,
  rank,
  totalCandidates,
}: RankCardModalProps) {
  const [downloading, setDownloading] = useState(false);

  if (!open || !submission) return null;

  const instName = toInstituteTitleCase(
    institute.instituteName || "Kannur PSC Academy"
  );
  const examTitle = institute.examTitle || paper.title;
  const summary = buildTopicAccuracySummary(paper, submission);
  const whatsAppUrl = buildRankCardWhatsAppUrl({
    institute,
    paper,
    submission,
    rank,
    totalCandidates,
  });

  const attempted = submission.correctCount + submission.wrongCount;
  const accuracyPct =
    attempted > 0 ? Math.round((submission.correctCount / attempted) * 100) : 0;

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      const dataUrl = await renderRankCardPng({
        institute,
        paper,
        submission,
        rank,
        totalCandidates,
      });
      const link = document.createElement("a");
      const safeReg = submission.registerNumber
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-");
      link.href = dataUrl;
      link.download = `${safeReg || "student"}-rank-card.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 dark:bg-black/75">
      <div className="w-full max-w-xl overflow-hidden rounded-lg border border-[#E2E8F0] bg-white dark:border-slate-700 dark:bg-slate-900">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#F59E0B]" />
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              Branded Student Rank Card
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close rank card preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* White-Label Result Card Preview */}
        <div className="bg-[#F8FAFC] p-4 sm:p-5 dark:bg-slate-950/60">
          <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white">
            {/* Dark Navy Brand Header */}
            <div className="border-b-4 border-[#F59E0B] bg-[#0F172A] px-5 py-4 text-white">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-300 bg-white">
                    {institute.whiteLabelMode && institute.logoBase64 ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={institute.logoBase64}
                        alt={instName}
                        className="h-full w-full object-contain p-0.5"
                      />
                    ) : institute.whiteLabelMode ? (
                      <Building2 className="h-6 w-6 text-[#0F172A]" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src="/parikshapro-logo.jpg"
                        alt="ParikshaPro"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">
                      {instName}
                    </p>
                    {institute.subtitle && (
                      <p className="truncate text-[10px] text-slate-300">
                        {institute.subtitle}
                      </p>
                    )}
                    <p className="truncate text-[11px] font-medium text-[#F59E0B]">
                      {examTitle}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 rounded-lg border border-[#F59E0B] bg-[#1E293B] px-3 py-1.5 text-center">
                  <span className="block text-[9px] font-bold uppercase tracking-wider text-[#F59E0B]">
                    Official Rank
                  </span>
                  <span className="text-base font-extrabold text-white">
                    #{rank} / {totalCandidates}
                  </span>
                </div>
              </div>
            </div>

            {/* Card Body */}
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Candidate Result
                  </span>
                  <h4 className="text-lg font-bold text-[#0F172A]">
                    {submission.name}
                  </h4>
                  <p className="font-mono text-xs font-semibold text-[#2563EB]">
                    Reg No: {submission.registerNumber}
                  </p>
                </div>
                <div className="text-right text-[11px] text-slate-500">
                  <p className="font-semibold text-[#0F172A]">
                    Accuracy: {accuracyPct}%
                  </p>
                  <p>{paper.courseName || paper.pattern}</p>
                </div>
              </div>

              {/* 4 Score Breakdown Pills */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2">
                  <span className="block text-[10px] font-bold text-slate-600">
                    SCORE
                  </span>
                  <span className="text-base font-extrabold text-[#1D4ED8]">
                    {submission.score} / {submission.maxScore}
                  </span>
                </div>
                <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2">
                  <span className="block text-[10px] font-bold text-slate-600">
                    CORRECT
                  </span>
                  <span className="text-base font-extrabold text-emerald-700">
                    {submission.correctCount}
                  </span>
                </div>
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2">
                  <span className="block text-[10px] font-bold text-slate-600">
                    WRONG
                  </span>
                  <span className="text-base font-extrabold text-red-700">
                    {submission.wrongCount}
                  </span>
                </div>
                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                  <span className="block text-[10px] font-bold text-slate-600">
                    UNANSWERED
                  </span>
                  <span className="text-base font-extrabold text-slate-700">
                    {submission.skippedCount}
                  </span>
                </div>
              </div>

              {/* 2-Line AI-Free Topic Accuracy Summary */}
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Topic Accuracy Summary
                </p>
                <p className="flex items-start gap-1.5 font-medium text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{summary.strongest}</span>
                </p>
                <p className="flex items-start gap-1.5 font-medium text-amber-800">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" />
                  <span>{summary.needsPractice}</span>
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-2.5 text-[10px] text-slate-400">
                <span>Powered by ParikshaPro</span>
                <span>
                  {institute.phone ? `Contact: ${institute.phone}` : instName}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-white px-5 py-3.5 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            disabled={downloading}
            className="inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5 text-[#2563EB]" />
            )}
            Download Card (PNG)
          </button>

          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Share on WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
