"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Building2,
  Download,
  Loader2,
  MessageCircle,
  Settings2,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import BranchesBatchesPanel from "@/components/BranchesBatchesPanel";
import {
  getActiveStaffMember,
  getVisiblePresetsForInstitute,
} from "@/lib/course-scope";
import {
  CohortGroupDimension,
  ControlTowerMetrics,
  ControlTowerWindow,
  DropoutRiskBand,
  DropoutRiskStudent,
} from "@/lib/psychometrics";
import { DEFAULT_INSTITUTE } from "@/lib/sample-data";
import {
  getActiveInstitute,
  getLeaderboard,
  getSavedPapers,
} from "@/lib/storage";
import { useUiLocale } from "@/lib/ui-i18n";
import { Institute, Submission } from "@/types/schema";

const COPY = {
  en: {
    title: "Reports",
    subtitle: "Track batch progress, attendance, and students who need extra help.",
    activeStudents: "Active Students",
    avgVelocity: "Avg Progress",
    highRiskAlerts: "Need Extra Help",
    avgParticipation: "Avg Attendance",
    avgTrust: "Exam Fairness",
    velocityBoard: "Batch Progress Board",
    branches: "Branches",
    batches: "Batches",
    faculty: "Teachers",
    allCourses: "All Courses",
    cohortName: "Group",
    exams: "Tests",
    students: "Students",
    baseline: "First Avg",
    latest: "Recent Avg",
    velocity: "Change",
    participation: "Attendance",
    trend: "Trend",
    dropoutRadar: "Students Needing Support",
    exportCsv: "Download CSV",
    allRisks: "All",
    highRiskOnly: "High Need",
    watchOnly: "Watchlist",
    followUp: "WhatsApp Message",
    manageBranches: "Branches & Batches",
    noVelocityData: "Give 2 or more tests in this period to compare batch progress.",
    noDropoutData: "No student test results found in this filter.",
  },
  ml: {
    title: "റിപ്പോർട്ടുകൾ",
    subtitle: "ബാച്ചുകളുടെ പുരോഗതിയും കൂടുതൽ ശ്രദ്ധ ആവശ്യമുള്ള വിദ്യാർത്ഥികളെയും കാണാം.",
    activeStudents: "സജീവ വിദ്യാർത്ഥികൾ",
    avgVelocity: "ശരാശരി പുരോഗതി",
    highRiskAlerts: "സഹായം വേണ്ടവർ",
    avgParticipation: "ശരാശരി പങ്കാളിത്തം",
    avgTrust: "പരീക്ഷാ വിശ്വാസ്യത",
    velocityBoard: "ബാച്ച് പുരോഗതി",
    branches: "ബ്രാഞ്ചുകൾ",
    batches: "ബാച്ചുകൾ",
    faculty: "അധ്യാപകർ",
    allCourses: "എല്ലാ കോഴ്സുകളും",
    cohortName: "വിഭാഗം",
    exams: "ടെസ്റ്റുകൾ",
    students: "വിദ്യാർത്ഥികൾ",
    baseline: "ആദ്യ ശരാശരി",
    latest: "ഇപ്പോഴത്തെ ശരാശരി",
    velocity: "മാറ്റം",
    participation: "പങ്കാളിത്തം",
    trend: "പുരോഗതി",
    dropoutRadar: "ശ്രദ്ധ ആവശ്യമുള്ള വിദ്യാർത്ഥികൾ",
    exportCsv: "CSV ഡൗൺലോഡ്",
    allRisks: "എല്ലാം",
    highRiskOnly: "കൂടുതൽ ശ്രദ്ധ",
    watchOnly: "നിരീക്ഷണം",
    followUp: "WhatsApp സന്ദേശം",
    manageBranches: "ബ്രാഞ്ചുകളും ബാച്ചുകളും",
    noVelocityData: "പുരോഗതി കാണാൻ ഈ കാലയളവിൽ 2-ലധികം ടെസ്റ്റുകൾ നടത്തുക.",
    noDropoutData: "ഈ ഫിൽട്ടറിൽ വിദ്യാർത്ഥി ഫലങ്ങൾ കണ്ടെത്തിയില്ല.",
  },
} as const;

function buildSparklinePoints(values: number[], w = 96, h = 28): string {
  if (values.length === 0) return "";
  if (values.length === 1) {
    return `4,${h / 2} ${w - 4},${h / 2}`;
  }
  const minV = Math.min(0, ...values);
  const maxV = Math.max(100, ...values);
  const span = Math.max(1, maxV - minV);
  return values
    .map((v, i) => {
      const x = 4 + (i / (values.length - 1)) * (w - 8);
      const y = 4 + (h - 8) - ((v - minV) / span) * (h - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function buildFollowUpWhatsAppUrl(
  student: DropoutRiskStudent,
  instituteName: string,
  locale: "en" | "ml"
): string {
  const digits = student.phone.replace(/\D/g, "");
  const formattedPhone =
    digits.length === 10 ? `91${digits}` : digits;

  const text =
    locale === "ml"
      ? `നമസ്കാരം ${student.studentName}, ${instituteName}-ൽ നിന്നാണ്. സമീപകാല മോക്ക് ടെസ്റ്റുകളിൽ നിങ്ങളുടെ പങ്കാളിത്തം കുറഞ്ഞതായി ശ്രദ്ധിച്ചു. എന്തെങ്കിലും സംശയങ്ങളോ സഹായമോ ആവശ്യമുണ്ടെങ്കിൽ അറിയിക്കുക — ഞങ്ങൾ ഒപ്പമുണ്ട്.`
      : `Hi ${student.studentName}, greetings from ${instituteName}. We noticed you missed recent practice tests in ${student.batchName}. Please let us know if you need any study support or doubt clearing — we're here to help you stay on track!`;

  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(text)}`;
}

function exportDropoutCsv(rows: DropoutRiskStudent[], instituteName: string) {
  const headers = [
    "RegisterNumber",
    "StudentName",
    "Batch",
    "Branch",
    "RiskScore",
    "RiskBand",
    "LatestScore%",
    "MissedTests",
    "Reasons",
    "LastActive",
  ];
  const csvRows = rows.map((r) => [
    r.registerNumber,
    r.studentName,
    r.batchName,
    r.branchName,
    r.riskScore,
    r.riskBand,
    r.latestScorePct ?? "",
    r.missedConsecutiveTests,
    r.reasons.join("; "),
    r.lastActiveIso,
  ]);
  const csv = [headers, ...csvRows]
    .map((line) =>
      line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${instituteName.replace(/[^a-z0-9]+/gi, "_")}_dropout_risks.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ControlTowerPage() {
  const [locale, setLocale] = useUiLocale();
  const t = COPY[locale];

  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [metrics, setMetrics] = useState<ControlTowerMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [isScopedFaculty, setIsScopedFaculty] = useState(false);
  const [scopedStaffName, setScopedStaffName] = useState<string | null>(null);

  const [windowFilter, setWindowFilter] = useState<ControlTowerWindow>("30d");
  const [courseFilter, setCourseFilter] = useState<string>("all");
  const [dimensionTab, setDimensionTab] =
    useState<CohortGroupDimension>("batch");
  const [riskFilter, setRiskFilter] = useState<"ALL" | DropoutRiskBand>("ALL");
  const [manageOpen, setManageOpen] = useState(false);

  useEffect(() => {
    const syncInst = () => setInstitute(getActiveInstitute());
    const raf = requestAnimationFrame(syncInst);
    window.addEventListener("parikshapro-institutes-updated", syncInst);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-institutes-updated", syncInst);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const savedPapers = getSavedPapers();
      const localSubmissions: Submission[] = savedPapers.flatMap((p) =>
        getLeaderboard(p.id).map((s) => ({
          ...s,
          paperId: p.id,
          courseId: s.courseId || p.courseId,
          batchId: s.batchId || p.batchId || p.batchCode,
          branchId: s.branchId || p.branchId,
          facultyId: s.facultyId || p.facultyId,
          facultyName: s.facultyName || p.facultyName,
        }))
      );

      const activeStaff = getActiveStaffMember(institute);
      try {
        const res = await fetch("/api/analytics/control-tower", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            role: activeStaff?.role === "faculty" ? "faculty" : "owner",
            instituteId: institute.id,
            activeStaffId: institute.activeStaffId,
            window: windowFilter,
            courseFilter,
            institute,
            localPapers: savedPapers,
            localSubmissions,
          }),
        });
        const json = (await res.json()) as {
          metrics?: ControlTowerMetrics;
          isScopedFaculty?: boolean;
          scopedStaffName?: string | null;
        };
        if (!cancelled && json.metrics) {
          setMetrics(json.metrics);
          setIsScopedFaculty(Boolean(json.isScopedFaculty));
          setScopedStaffName(json.scopedStaffName || null);
        }
      } catch {
        // Silent graceful fallback
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [institute, windowFilter, courseFilter]);

  const visibleCourses = getVisiblePresetsForInstitute(institute, false);
  const velocityRows = metrics
    ? dimensionTab === "branch"
      ? metrics.branchVelocity
      : dimensionTab === "faculty"
      ? metrics.facultyVelocity
      : metrics.batchVelocity
    : [];

  const filteredDropouts = (metrics?.dropoutRisks || []).filter((d) =>
    riskFilter === "ALL" ? true : d.riskBand === riskFilter
  );

  return (
    <AppShell pageTitle={t.title}>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-[#2563EB]" />
              <h1 className="text-xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
                {t.title}
              </h1>
              {isScopedFaculty && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                  Faculty Scope: {scopedStaffName || "Assigned Courses"}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-200">
              {t.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Language Switcher */}
            <div className="inline-flex rounded-md border border-[#E2E8F0] bg-white p-0.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setLocale("en")}
                className={`rounded px-2.5 py-1 ${
                  locale === "en"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 dark:text-slate-200"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale("ml")}
                className={`rounded px-2.5 py-1 ${
                  locale === "ml"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 dark:text-slate-200"
                }`}
              >
                മലയാളം
              </button>
            </div>

            {/* Window Filter */}
            <select
              value={windowFilter}
              onChange={(e) =>
                setWindowFilter(e.target.value as ControlTowerWindow)
              }
              className="rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="14d">14 Days</option>
              <option value="30d">30 Days</option>
              <option value="90d">90 Days</option>
              <option value="all">All Time</option>
            </select>

            {/* Course Filter */}
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="all">{t.allCourses}</option>
              {visibleCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setManageOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <Settings2 className="h-3.5 w-3.5 text-[#2563EB]" />
              {t.manageBranches}
            </button>
          </div>
        </div>

        {/* Collapsible Branches & Batches Manager */}
        {manageOpen && (
          <BranchesBatchesPanel
            institute={institute}
            onUpdated={(next) => setInstitute(next)}
          />
        )}

        {/* KPI Strip */}
        {loading && !metrics ? (
          <div className="flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white py-16 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Computing institute Control Tower metrics...
          </div>
        ) : (
          metrics && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <span className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-200">
                    {t.activeStudents}
                    <Users className="h-3.5 w-3.5 text-[#2563EB]" />
                  </span>
                  <p className="mt-1.5 text-2xl font-bold text-[#0F172A] dark:text-white">
                    {metrics.activeStudentsCount}
                  </p>
                </div>

                <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <span className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-200">
                    {t.avgVelocity}
                    {metrics.avgVelocityDeltaPct >= 0 ? (
                      <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5 text-red-500" />
                    )}
                  </span>
                  <p
                    className={`mt-1.5 text-2xl font-bold ${
                      metrics.avgVelocityDeltaPct >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {metrics.avgVelocityDeltaPct >= 0 ? "+" : ""}
                    {metrics.avgVelocityDeltaPct}%
                  </p>
                </div>

                <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <span className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-200">
                    {t.highRiskAlerts}
                    <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
                  </span>
                  <p className="mt-1.5 text-2xl font-bold text-red-600 dark:text-red-400">
                    {metrics.highRiskCount}
                    <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-300">
                      (+{metrics.watchCount} watch)
                    </span>
                  </p>
                </div>

                <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <span className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-200">
                    {t.avgParticipation}
                    <Building2 className="h-3.5 w-3.5 text-[#F59E0B]" />
                  </span>
                  <p className="mt-1.5 text-2xl font-bold text-[#0F172A] dark:text-white">
                    {metrics.avgParticipationRatePct}%
                  </p>
                </div>

                <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900 col-span-2 sm:col-span-1">
                  <span className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-200">
                    {t.avgTrust}
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  </span>
                  <p className="mt-1.5 text-2xl font-bold text-[#0F172A] dark:text-white">
                    {metrics.avgTrustScore !== null
                      ? `${metrics.avgTrustScore}/100`
                      : "N/A"}
                  </p>
                </div>
              </div>

              {/* Improvement Velocity Board */}
              <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-3.5 dark:border-slate-800">
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                    {t.velocityBoard}
                  </h2>

                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
                    {(
                      [
                        { id: "batch", label: t.batches },
                        { id: "branch", label: t.branches },
                        { id: "faculty", label: t.faculty },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDimensionTab(tab.id)}
                        className={`rounded px-3 py-1 transition ${
                          dimensionTab === tab.id
                            ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                            : "text-slate-600 dark:text-slate-200"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {velocityRows.length === 0 ? (
                  <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-300">
                    {t.noVelocityData}
                  </div>
                ) : (
                  <>
                    {/* Mobile Stacked Cohort Cards (< md) */}
                    <div className="divide-y divide-[#E2E8F0] md:hidden dark:divide-slate-800">
                      {velocityRows.map((row) => (
                        <div key={row.groupId} className="space-y-2 p-4 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#0F172A] dark:text-white">
                              {row.groupName}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                row.velocityDeltaPct > 0
                                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : row.velocityDeltaPct < 0
                                  ? "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                              }`}
                            >
                              {row.velocityDeltaPct >= 0 ? "+" : ""}
                              {row.velocityDeltaPct}%
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F5F7FF] p-2.5 text-[11px] dark:bg-slate-800/70">
                            <div>
                              <span className="block text-slate-500 dark:text-slate-300">
                                {t.baseline} → {t.latest}
                              </span>
                              <span className="font-mono font-semibold text-[#0F172A] dark:text-white">
                                {row.baselineAvgPct}% → {row.latestAvgPct}%
                              </span>
                            </div>
                            <div>
                              <span className="block text-slate-500 dark:text-slate-300">
                                {t.students}
                              </span>
                              <span className="font-semibold text-[#0F172A] dark:text-white">
                                {row.studentCount} ({row.examCount} {t.exams})
                              </span>
                            </div>
                            <div className="flex items-center justify-end">
                              <svg
                                viewBox="0 0 96 28"
                                className="h-7 w-full max-w-[84px]"
                              >
                                <polyline
                                  fill="none"
                                  stroke={
                                    row.velocityDeltaPct >= 0
                                      ? "#10B981"
                                      : "#EF4444"
                                  }
                                  strokeWidth="2"
                                  points={buildSparklinePoints(
                                    row.sparkline.map((s) => s.avgPct)
                                  )}
                                />
                              </svg>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop/Tablet Table (md+) */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200">
                            <th className="px-5 py-3">{t.cohortName}</th>
                            <th className="px-3 py-3">{t.exams}</th>
                            <th className="px-3 py-3">{t.students}</th>
                            <th className="px-3 py-3">{t.baseline}</th>
                            <th className="px-3 py-3">{t.latest}</th>
                            <th className="px-3 py-3">{t.velocity}</th>
                            <th className="px-3 py-3">{t.participation}</th>
                            <th className="px-5 py-3 text-right">{t.trend}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                          {velocityRows.map((row) => (
                            <tr
                              key={row.groupId}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                            >
                              <td className="px-5 py-3 font-semibold text-[#0F172A] dark:text-white">
                                {row.groupName}
                              </td>
                              <td className="px-3 py-3 text-slate-600 dark:text-slate-200">
                                {row.examCount}
                              </td>
                              <td className="px-3 py-3 text-slate-600 dark:text-slate-200">
                                {row.studentCount}
                              </td>
                              <td className="px-3 py-3 font-mono">
                                {row.baselineAvgPct}%
                              </td>
                              <td className="px-3 py-3 font-mono font-semibold">
                                {row.latestAvgPct}%
                              </td>
                              <td className="px-3 py-3">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    row.velocityDeltaPct > 0
                                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                      : row.velocityDeltaPct < 0
                                      ? "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                  }`}
                                >
                                  {row.velocityDeltaPct >= 0 ? "+" : ""}
                                  {row.velocityDeltaPct}%
                                  {row.weeklySlopePct !== null && (
                                    <span className="text-[9px] font-normal opacity-80">
                                      ({row.weeklySlopePct >= 0 ? "+" : ""}
                                      {row.weeklySlopePct}/wk)
                                    </span>
                                  )}
                                </span>
                              </td>
                              <td className="px-3 py-3 font-mono text-slate-600 dark:text-slate-200">
                                {row.participationRatePct}%
                              </td>
                              <td className="px-5 py-3 text-right">
                                <svg
                                  viewBox="0 0 96 28"
                                  className="inline-block h-7 w-24"
                                >
                                  <polyline
                                    fill="none"
                                    stroke={
                                      row.velocityDeltaPct >= 0
                                        ? "#10B981"
                                        : "#EF4444"
                                    }
                                    strokeWidth="2"
                                    points={buildSparklinePoints(
                                      row.sparkline.map((s) => s.avgPct)
                                    )}
                                  />
                                </svg>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

              {/* Early Dropout Risk Radar */}
              <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-3.5 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-red-500" />
                    <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                      {t.dropoutRadar} ({filteredDropouts.length})
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800">
                      {(
                        [
                          { id: "ALL", label: t.allRisks },
                          { id: "HIGH_RISK", label: t.highRiskOnly },
                          { id: "WATCH", label: t.watchOnly },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setRiskFilter(opt.id)}
                          className={`rounded px-2.5 py-1 transition ${
                            riskFilter === opt.id
                              ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                              : "text-slate-600 dark:text-slate-200"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={filteredDropouts.length === 0}
                      onClick={() =>
                        exportDropoutCsv(filteredDropouts, institute.instituteName)
                      }
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t.exportCsv}
                    </button>
                  </div>
                </div>

                {filteredDropouts.length === 0 ? (
                  <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-300">
                    {t.noDropoutData}
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                    {filteredDropouts.map((stu) => {
                      const bandBadge =
                        stu.riskBand === "HIGH_RISK"
                          ? "border-red-300 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950/60 dark:text-red-200"
                          : stu.riskBand === "WATCH"
                          ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
                          : "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200";
                      const canWhatsApp =
                        !isScopedFaculty &&
                        stu.phone.replace(/\D/g, "").length >= 8;

                      return (
                        <div
                          key={stu.registerNumber}
                          className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${bandBadge}`}
                              >
                                {stu.riskBand.replace("_", " ")} • {stu.riskScore}/100
                              </span>
                              <span className="text-sm font-bold text-[#0F172A] dark:text-white">
                                {stu.studentName}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-300">
                                {stu.registerNumber}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-200">
                                {stu.batchName}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                              {stu.reasons.length > 0 ? (
                                stu.reasons.map((r, i) => (
                                  <span
                                    key={i}
                                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] dark:border-slate-700 dark:bg-slate-800"
                                  >
                                    {r}
                                  </span>
                                ))
                              ) : (
                                <span className="text-[10px] text-emerald-700 dark:text-emerald-300">
                                  Consistent participation
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400">
                                • Last active:{" "}
                                {new Date(stu.lastActiveIso).toLocaleDateString()}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <svg
                              width="76"
                              height="24"
                              viewBox="0 0 76 24"
                              aria-label={`Score trend: ${stu.trendPcts.join("% -> ")}%`}
                            >
                              <title>{`Score trend: ${stu.trendPcts.join("% -> ")}%`}</title>
                              <polyline
                                fill="none"
                                stroke={
                                  stu.riskBand === "HIGH_RISK"
                                    ? "#EF4444"
                                    : "#2563EB"
                                }
                                strokeWidth="2"
                                points={buildSparklinePoints(stu.trendPcts, 76, 24)}
                              />
                            </svg>

                            {canWhatsApp ? (
                              <a
                                href={buildFollowUpWhatsAppUrl(
                                  stu,
                                  institute.instituteName,
                                  locale
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                {t.followUp}
                              </a>
                            ) : (
                              <Link
                                href="/results"
                                className="inline-flex min-h-[36px] items-center rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                              >
                                View Results
                              </Link>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )
        )}
      </div>
    </AppShell>
  );
}
