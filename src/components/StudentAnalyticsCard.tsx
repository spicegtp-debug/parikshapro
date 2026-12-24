"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  Clock,
  Printer,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import {
  StudentRiskProfile,
  StudentScorecardAnalytics,
} from "@/lib/psychometrics";
import { Paper, Submission } from "@/types/schema";

interface StudentAnalyticsCardProps {
  paperId: string;
  submission: Submission;
  cohortSubmissions: Submission[];
  localPaper?: Paper | null;
  locale: "en" | "ml";
  instituteName: string;
  examTitle: string;
}

const LABELS = {
  en: {
    heading: "Your Test Insights",
    whereMarksWent: "Where Your Marks Went",
    positiveEarned: "Earned Marks",
    lostNegative: "Lost to Wrong Answers",
    leftUnattempted: "Skipped Questions",
    accuracy: "Accuracy",
    attemptRate: "Attempted",
    breakEven: "Target Accuracy",
    youVsTopper: "You vs Topper Speed",
    byTime: "Time",
    byOrder: "Question Order",
    you: "You",
    topper: "Topper",
    batchAvg: "Batch Avg",
    avgSecCorrect: "Avg sec / Correct",
    avgSecWrong: "Avg sec / Wrong",
    rushedWrong: "Answered Too Fast (<10s)",
    noTimingNote: "Time per question was not recorded on older tests.",
    batchSpread: "Batch Score Range & Percentile",
    percentile: "Percentile",
    whatIfTitle: "If No Wrong Answers Were Penalized",
    whatIfSub: "Expected score & rank without negative marks",
    currentRank: "Current Rank",
    hypotheticalRank: "Expected Rank",
    printSummary: "Print Summary Card",
    sectionMastery: "Subject-Wise Performance",
  },
  ml: {
    heading: "നിങ്ങളുടെ പ്രകടന വിശകലനം",
    whereMarksWent: "നിങ്ങളുടെ മാർക്ക് എങ്ങനെ വന്നു?",
    positiveEarned: "ലഭിച്ച മാർക്ക്",
    lostNegative: "തെറ്റുത്തരം കാരണം കുറഞ്ഞത്",
    leftUnattempted: "വിട്ടുകളഞ്ഞ ചോദ്യങ്ങൾ",
    accuracy: "കൃത്യത",
    attemptRate: "ശ്രമിച്ചവ",
    breakEven: "ആവശ്യമായ കൃത്യത",
    youVsTopper: "നിങ്ങളും ടോപ്പറും തമ്മിലുള്ള വേഗത",
    byTime: "സമയം",
    byOrder: "ചോദ്യ ക്രമം",
    you: "നിങ്ങൾ",
    topper: "ടോപ്പർ",
    batchAvg: "ബാച്ച് ശരാശരി",
    avgSecCorrect: "ശരിയുത്തരത്തിന് എടുത്ത സമയം",
    avgSecWrong: "തെറ്റുത്തരത്തിന് എടുത്ത സമയം",
    rushedWrong: "വേഗത്തിൽ തെറ്റിയവ (<10 സെ.)",
    noTimingNote: "പഴയ ടെസ്റ്റുകളിൽ ഓരോ ചോദ്യത്തിന്റെയും സമയം രേഖപ്പെടുത്തിയിട്ടില്ല.",
    batchSpread: "ബാച്ച് സ്കോറും പെർസന്റൈലും",
    percentile: "പെർസന്റൈൽ",
    whatIfTitle: "തെറ്റുത്തരങ്ങൾക്ക് മാർക്ക് കുറഞ്ഞില്ലെങ്കിൽ",
    whatIfSub: "നെഗറ്റീവ് മാർക്ക് ഇല്ലാത്തപക്ഷമുള്ള സ്കോറും റാങ്കും",
    currentRank: "ഇപ്പോഴത്തെ റാങ്ക്",
    hypotheticalRank: "സാധ്യമായ റാങ്ക്",
    printSummary: "സംഗ്രഹ കാർഡ് പ്രിന്റ് ചെയ്യുക",
    sectionMastery: "വിഷയം തിരിച്ചുള്ള പ്രകടനം",
  },
} as const;

function getRiskMeta(
  profile: StudentRiskProfile,
  locale: "en" | "ml"
): { label: string; tip: string; badgeClass: string } {
  const isMl = locale === "ml";
  switch (profile) {
    case "BLIND_GUESSER":
      return {
        label: isMl ? "കൂടുതൽ ഊഹിച്ചു എഴുതുന്നു" : "Too Many Guesses",
        tip: isMl
          ? "ഉറപ്പില്ലാത്ത ചോദ്യങ്ങൾ ഒഴിവാക്കുന്നത് നെഗറ്റീവ് മാർക്ക് കുറയ്ക്കും."
          : "Skip unsure questions on negative-marked tests to protect your score.",
        badgeClass:
          "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200",
      };
    case "OVER_CAUTIOUS":
      return {
        label: isMl ? "വളരെ ശ്രദ്ധിച്ച് എഴുതുന്നു" : "Very Careful",
        tip: isMl
          ? "നിങ്ങളുടെ കൃത്യത മികച്ചതാണ്; ഉറപ്പുള്ള 50-50 ചോദ്യങ്ങൾ കൂടി ശ്രമിക്കാം."
          : "Great accuracy! You can safely try more 50-50 questions.",
        badgeClass:
          "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200",
      };
    case "NEEDS_FOUNDATION":
      return {
        label: isMl ? "അടിസ്ഥാന പഠനം ആവശ്യമാണ്" : "Needs Revision",
        tip: isMl
          ? "പ്രധാന പാഠങ്ങൾ വീണ്ടും വായിച്ച് ചെറിയ പ്രാക്ടീസ് ടെസ്റ്റുകൾ ചെയ്യുക."
          : "Revise key lessons first and practice smaller tests.",
        badgeClass:
          "border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-200",
      };
    case "NO_NEG_EXAM":
      return {
        label: isMl ? "നെഗറ്റീവ് മാർക്ക് ഇല്ലാത്ത പരീക്ഷ" : "No Negative Marks",
        tip: isMl
          ? "നെഗറ്റീവ് മാർക്ക് ഇല്ലാത്തതിനാൽ എല്ലാ ചോദ്യങ്ങളും ശ്രമിക്കുക."
          : "No marks are cut for wrong answers — try all questions.",
        badgeClass:
          "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200",
      };
    default:
      return {
        label: isMl ? "മികച്ച സന്തുലിത പ്രകടനം" : "Well Balanced",
        tip: isMl
          ? "വേഗതയും കൃത്യതയും തമ്മിലുള്ള മികച്ച ബാലൻസ് നിലനിർത്തുക."
          : "Great balance between speed and accuracy!",
        badgeClass:
          "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200",
      };
  }
}

export default function StudentAnalyticsCard({
  paperId,
  submission,
  cohortSubmissions,
  localPaper,
  locale,
  instituteName,
  examTitle,
}: StudentAnalyticsCardProps) {
  const t = LABELS[locale];
  const [analytics, setAnalytics] = useState<StudentScorecardAnalytics | null>(
    null
  );
  const [curveMode, setCurveMode] = useState<"order" | "time">("order");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredBinIdx, setHoveredBinIdx] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fetchAnalytics = async () => {
      try {
        const res = await fetch(
          `/api/analytics/exam/${encodeURIComponent(paperId)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              role: "student",
              registerNumber: submission.registerNumber,
              localPaper: localPaper || undefined,
              localSubmission: submission,
              localSubmissions: cohortSubmissions,
            }),
          }
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          analytics?: StudentScorecardAnalytics;
        };
        if (!cancelled && json.analytics) {
          setAnalytics(json.analytics);
        }
      } catch {
        // Silent graceful fallback
      }
    };
    void fetchAnalytics();
    return () => {
      cancelled = true;
    };
  }, [paperId, submission, cohortSubmissions, localPaper]);

  if (!analytics) {
    return null;
  }

  const totalBarDen = Math.max(
    1,
    analytics.grossPositiveMarks +
      analytics.negativePenaltyMarks +
      analytics.unattemptedPotentialMarks
  );
  const posPct = Math.round(
    (analytics.grossPositiveMarks / totalBarDen) * 100
  );
  const negPct = Math.round(
    (analytics.negativePenaltyMarks / totalBarDen) * 100
  );
  const skipPct = Math.max(0, 100 - posPct - negPct);

  const series =
    curveMode === "time" ? analytics.timeSeries : analytics.orderSeries;
  const allCurveVals = series.flatMap((p) => [
    p.studentScore,
    p.topperScore,
    p.batchAvgScore,
  ]);
  const minY = Math.min(0, ...allCurveVals);
  const maxY = Math.max(1, analytics.maxMarks, ...allCurveVals);
  const ySpan = Math.max(1, maxY - minY);

  const svgW = 540;
  const svgH = 190;
  const padL = 36;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const xCoord = (i: number, len: number) =>
    len <= 1 ? padL + plotW / 2 : padL + (i / (len - 1)) * plotW;
  const yCoord = (v: number) =>
    padT + plotH - ((v - minY) / ySpan) * plotH;

  const buildPolyline = (getter: (pt: (typeof series)[number]) => number) =>
    series
      .map((pt, i) => `${xCoord(i, series.length)},${yCoord(getter(pt))}`)
      .join(" ");

  const activePoint =
    hoveredIdx !== null && series[hoveredIdx]
      ? series[hoveredIdx]
      : series[series.length - 1];

  const riskMeta = getRiskMeta(analytics.riskProfile, locale);

  const maxBinCount = Math.max(1, ...analytics.histogram.map((b) => b.count));

  return (
    <div className="space-y-4">
      {/* Header + Print Summary Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
            {t.heading}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        >
          <Printer className="h-3.5 w-3.5 text-[#2563EB]" />
          {t.printSummary}
        </button>
      </div>

      {/* Print-only Compact Header */}
      <div className="hidden print:block rounded border border-slate-300 p-3 text-xs text-slate-900">
        <p className="font-bold text-sm">{instituteName}</p>
        <p>
          {examTitle} • {submission.name} ({submission.registerNumber}) • Net{" "}
          {analytics.netScore}/{analytics.maxMarks} • {analytics.percentile}th Percentile
        </p>
      </div>

      {/* Card 1: Where Your Marks Went + Risk Profile + What-if Rank Jump */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-200">
              {t.whereMarksWent}
            </h4>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${riskMeta.badgeClass}`}
            >
              <ShieldAlert className="h-3 w-3" />
              {riskMeta.label}
            </span>
          </div>

          {/* Stacked Bar */}
          <div className="h-5 w-full overflow-hidden rounded-full bg-slate-100 flex dark:bg-slate-800">
            {posPct > 0 && (
              <div
                style={{ width: `${posPct}%` }}
                className="bg-emerald-500 h-full transition-all"
                title={`${t.positiveEarned}: +${analytics.grossPositiveMarks}`}
              />
            )}
            {negPct > 0 && (
              <div
                style={{ width: `${negPct}%` }}
                className="bg-red-500 h-full transition-all"
                title={`${t.lostNegative}: -${analytics.negativePenaltyMarks}`}
              />
            )}
            {skipPct > 0 && (
              <div
                style={{ width: `${skipPct}%` }}
                className="bg-slate-300 dark:bg-slate-600 h-full transition-all"
                title={`${t.leftUnattempted}: ${analytics.unattemptedPotentialMarks}`}
              />
            )}
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-2.5 dark:border-emerald-800/50 dark:bg-emerald-950/40">
              <span className="block text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                {t.positiveEarned}
              </span>
              <span className="text-sm font-bold text-emerald-900 dark:text-emerald-100">
                +{analytics.grossPositiveMarks}
              </span>
            </div>
            <div className="rounded-md border border-red-200 bg-red-50/70 p-2.5 dark:border-red-800/50 dark:bg-red-950/40">
              <span className="block text-[10px] font-semibold text-red-700 dark:text-red-300">
                {t.lostNegative}
              </span>
              <span className="text-sm font-bold text-red-900 dark:text-red-100">
                -{analytics.negativePenaltyMarks}
              </span>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/70">
              <span className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                {t.leftUnattempted}
              </span>
              <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {analytics.unattemptedPotentialMarks}
              </span>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-[#E2E8F0] pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-200">
            <span>
              {t.accuracy}:{" "}
              <strong className="text-[#0F172A] dark:text-white">
                {analytics.accuracyPercent}%
              </strong>
            </span>
            <span>
              {t.attemptRate}:{" "}
              <strong className="text-[#0F172A] dark:text-white">
                {analytics.attemptRatePercent}%
              </strong>
            </span>
            {analytics.netGuessEV.penaltyPerWrong > 0 && (
              <span>
                {t.breakEven}:{" "}
                <strong className="text-[#2563EB] dark:text-sky-300">
                  {analytics.netGuessEV.breakEvenAccuracyPercent}%
                </strong>
              </span>
            )}
          </div>
          <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-300">
            {riskMeta.tip}
          </p>
        </div>

        {/* What-If Zero Wrong Guesses */}
        <div className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Award className="h-4 w-4 text-[#F59E0B]" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-200">
                {t.whatIfTitle}
              </h4>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-300">
              {t.whatIfSub}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-300">
                  {t.currentRank}
                </span>
                <p className="mt-1 text-xl font-bold text-[#0F172A] dark:text-white">
                  #{analytics.noWrongGuessRankImpact.currentRank}
                  <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-300">
                    /{analytics.noWrongGuessRankImpact.totalCandidates}
                  </span>
                </p>
                <span className="text-[11px] text-slate-500 dark:text-slate-300">
                  Score: {analytics.netScore}
                </span>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-700/50 dark:bg-emerald-950/40">
                <span className="block text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {t.hypotheticalRank}
                </span>
                <p className="mt-1 text-xl font-bold text-emerald-800 dark:text-emerald-200">
                  #{analytics.noWrongGuessRankImpact.hypotheticalRank}
                  {analytics.noWrongGuessRankImpact.rankJump > 0 && (
                    <span className="ml-1.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      +{analytics.noWrongGuessRankImpact.rankJump}
                    </span>
                  )}
                </p>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Score: {analytics.noWrongGuessRankImpact.hypotheticalScore} (+
                  {analytics.noWrongGuessRankImpact.scoreDelta})
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between rounded-md border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs dark:border-sky-800/50 dark:bg-blue-950/40">
            <span className="font-semibold text-slate-700 dark:text-slate-100">
              {t.percentile}
            </span>
            <span className="text-sm font-bold text-[#2563EB] dark:text-sky-300">
              {analytics.percentile}%ile ({analytics.cohortSize} students)
            </span>
          </div>
        </div>
      </div>

      {/* Card 2: You vs Topper Pacing + Batch Score Spread */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#2563EB]" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-200">
                {t.youVsTopper}
              </h4>
            </div>
            <div className="no-print inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setCurveMode("order");
                  setHoveredIdx(null);
                }}
                className={`rounded px-2.5 py-1 transition ${
                  curveMode === "order"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 dark:text-slate-200"
                }`}
              >
                {t.byOrder}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCurveMode("time");
                  setHoveredIdx(null);
                }}
                className={`rounded px-2.5 py-1 transition ${
                  curveMode === "time"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 dark:text-slate-200"
                }`}
              >
                {t.byTime}
              </button>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="h-auto max-h-48 w-full select-none"
              role="img"
              aria-label="You vs Topper Cumulative Score Curve"
            >
              {/* Grid lines */}
              {[0, 0.5, 1].map((frac) => {
                const val = roundGrid(minY + frac * ySpan);
                const y = yCoord(val);
                return (
                  <g key={frac}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padL - 6}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 text-[9px]"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Topper Line */}
              <polyline
                fill="none"
                stroke="#F59E0B"
                strokeWidth="2.2"
                strokeDasharray="4 3"
                points={buildPolyline((p) => p.topperScore)}
              />
              {/* Batch Avg Line */}
              <polyline
                fill="none"
                stroke="#94A3B8"
                strokeWidth="1.8"
                points={buildPolyline((p) => p.batchAvgScore)}
              />
              {/* Student Line */}
              <polyline
                fill="none"
                stroke="#2563EB"
                strokeWidth="2.6"
                points={buildPolyline((p) => p.studentScore)}
              />

              {/* Hover targets */}
              {series.map((pt, i) => {
                const cx = xCoord(i, series.length);
                const cy = yCoord(pt.studentScore);
                const showLabel =
                  series.length <= 8 ||
                  i === 0 ||
                  i === series.length - 1 ||
                  i % 3 === 0;
                return (
                  <g key={pt.stepLabel}>
                    {showLabel && (
                      <text
                        x={cx}
                        y={svgH - 8}
                        textAnchor="middle"
                        className="fill-slate-400 text-[9px]"
                      >
                        {pt.stepLabel}
                      </text>
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={hoveredIdx === i ? 5 : 3}
                      className="cursor-pointer fill-[#2563EB]"
                      onMouseEnter={() => setHoveredIdx(i)}
                      onMouseLeave={() => setHoveredIdx(null)}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-200">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-3 rounded bg-[#2563EB]" />
                {t.you}: <strong>{activePoint?.studentScore ?? analytics.netScore}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-3 rounded bg-[#F59E0B]" />
                {t.topper}: <strong>{activePoint?.topperScore ?? analytics.topperScore}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-3 rounded bg-slate-400" />
                {t.batchAvg}: <strong>{activePoint?.batchAvgScore ?? analytics.batchAvgScore}</strong>
              </span>
            </div>
            {activePoint && (
              <span className="font-mono text-[10px] text-slate-500 dark:text-slate-300">
                @ {activePoint.stepLabel}
              </span>
            )}
          </div>

          {/* 3 Pacing Metrics */}
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#E2E8F0] pt-3 text-xs dark:border-slate-800">
            <div className="rounded bg-[#F8FAFC] p-2 dark:bg-slate-800">
              <span className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-300">
                <Clock className="h-3 w-3" />
                {t.avgSecCorrect}
              </span>
              <strong className="mt-0.5 block text-sm text-[#0F172A] dark:text-white">
                {analytics.avgSecPerCorrect !== null
                  ? `${analytics.avgSecPerCorrect}s`
                  : "N/A"}
              </strong>
            </div>
            <div className="rounded bg-[#F8FAFC] p-2 dark:bg-slate-800">
              <span className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-300">
                <Activity className="h-3 w-3" />
                {t.avgSecWrong}
              </span>
              <strong className="mt-0.5 block text-sm text-[#0F172A] dark:text-white">
                {analytics.avgSecPerWrong !== null
                  ? `${analytics.avgSecPerWrong}s`
                  : "N/A"}
              </strong>
            </div>
            <div className="rounded bg-[#F8FAFC] p-2 dark:bg-slate-800">
              <span className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-300">
                <AlertTriangle className="h-3 w-3 text-amber-500" />
                {t.rushedWrong}
              </span>
              <strong className="mt-0.5 block text-sm text-[#0F172A] dark:text-white">
                {analytics.hasTimingData ? analytics.rushedWrongCount : "N/A"}
              </strong>
            </div>
          </div>
          {!analytics.hasTimingData && (
            <p className="mt-1.5 text-[10px] text-slate-400">
              {t.noTimingNote}
            </p>
          )}
        </div>

        {/* Batch Score Spread Histogram */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-200">
              {t.batchSpread}
            </h4>
            <span className="rounded-full bg-[#2563EB]/10 px-2 py-0.5 text-[10px] font-bold text-[#2563EB] dark:bg-blue-500/20 dark:text-sky-300">
              {analytics.percentile}%ile
            </span>
          </div>

          <div className="flex h-36 items-end gap-1.5 pt-4">
            {analytics.histogram.map((bin, idx) => {
              const barPct = Math.max(
                6,
                Math.round((bin.count / maxBinCount) * 100)
              );
              return (
                <div
                  key={bin.label}
                  className="flex flex-1 flex-col items-center justify-end h-full group relative"
                  onMouseEnter={() => setHoveredBinIdx(idx)}
                  onMouseLeave={() => setHoveredBinIdx(null)}
                >
                  {hoveredBinIdx === idx && (
                    <div className="absolute -top-6 z-10 whitespace-nowrap rounded bg-[#0F172A] px-1.5 py-0.5 text-[9px] font-semibold text-white shadow">
                      {bin.label}: {bin.count}
                    </div>
                  )}
                  <div
                    style={{ height: `${barPct}%` }}
                    className={`w-full rounded-t transition-all ${
                      bin.isStudentBin
                        ? "bg-[#2563EB] ring-2 ring-[#F59E0B]/60"
                        : "bg-slate-200 dark:bg-slate-700"
                    }`}
                  />
                  <span className="mt-1 text-[8px] text-slate-400 truncate max-w-full">
                    {idx === 0 || idx === 9 || bin.isStudentBin
                      ? Math.round(bin.minInclusive)
                      : ""}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#E2E8F0] pt-3 text-xs dark:border-slate-800">
            <div>
              <span className="text-[10px] text-slate-500 dark:text-slate-300 block">
                {t.batchAvg}
              </span>
              <strong className="text-[#0F172A] dark:text-white">
                {analytics.batchAvgScore} / {analytics.maxMarks}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-slate-500 dark:text-slate-300 block">
                {t.topper}
              </span>
              <strong className="text-[#F59E0B]">
                {analytics.topperScore} / {analytics.maxMarks}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Section Mastery Table */}
      {analytics.sectionMastery.length > 0 && (
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-200 mb-3">
            {t.sectionMastery}
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[10px] font-semibold uppercase text-slate-500 dark:border-slate-800 dark:text-slate-300">
                  <th className="py-2 pr-3">Section</th>
                  <th className="py-2 px-2">Attempted</th>
                  <th className="py-2 px-2">Accuracy</th>
                  <th className="py-2 px-2">Avg Time</th>
                  <th className="py-2 pl-2 text-right">Net Marks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                {analytics.sectionMastery.map((sec) => (
                  <tr key={sec.sectionId}>
                    <td className="py-2 pr-3 font-semibold text-[#0F172A] dark:text-white">
                      {sec.sectionName}
                    </td>
                    <td className="py-2 px-2 text-slate-600 dark:text-slate-200">
                      {sec.attemptedCount} ({sec.correctCount}✓ {sec.wrongCount}✗)
                    </td>
                    <td className="py-2 px-2 font-semibold text-[#2563EB] dark:text-sky-300">
                      {sec.accuracyPercent}%
                    </td>
                    <td className="py-2 px-2 text-slate-600 dark:text-slate-200">
                      {sec.avgSecPerQuestion !== null
                        ? `${sec.avgSecPerQuestion}s`
                        : "—"}
                    </td>
                    <td className="py-2 pl-2 text-right font-bold text-[#0F172A] dark:text-white">
                      {sec.netMarks} / {sec.maxMarks}
                      {sec.negativeMarksLost > 0 && (
                        <span className="ml-1 text-[10px] font-normal text-red-500">
                          (-{sec.negativeMarksLost})
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function roundGrid(n: number): number {
  return Math.round(n * 10) / 10;
}
