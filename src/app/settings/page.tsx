"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  Landmark,
  Languages,
  LifeBuoy,
  Receipt,
  ShieldCheck,
  Users,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import BranchesBatchesPanel from "@/components/BranchesBatchesPanel";
import BrandingForm from "@/components/BrandingForm";
import CourseSelectorPanel from "@/components/CourseSelectorPanel";
import LmsExportProfilesPanel from "@/components/LmsExportProfilesPanel";
import OfflineInvoiceModal from "@/components/OfflineInvoiceModal";
import SupportModal from "@/components/SupportModal";
import { upsertInstitute } from "@/lib/firestore-service";
import { DEFAULT_INSTITUTE } from "@/lib/sample-data";
import {
  getActiveInstitute,
  getSavedPapers,
  markWorkspaceActivated,
} from "@/lib/storage";
import { getSubscriptionDisplayState } from "@/lib/subscription";
import { getTrialStatus, TRIAL_MAX_PAPERS } from "@/lib/trial";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import { Institute, SubscriptionPlan } from "@/types/schema";

export default function SettingsPage() {
  const [locale, setLocale] = useUiLocale();
  const t = UI_STRINGS[locale].settings;

  const [activeTab, setActiveTab] = useState<
    "profile" | "courses" | "lms" | "billing"
  >("profile");
  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [papersGeneratedCount, setPapersGeneratedCount] = useState<number>(1);
  const [nowDate, setNowDate] = useState<Date | null>(null);
  const [planNotice, setPlanNotice] = useState<string>("");

  // Offline Payment / Invoice & Support modals
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);

  useEffect(() => {
    const sync = () => {
      setInstitute(getActiveInstitute());
      setPapersGeneratedCount(getSavedPapers().length);
      setNowDate(new Date());
    };
    const raf = requestAnimationFrame(() => {
      sync();
      try {
        const params = new URLSearchParams(window.location.search);
        const tabParam = params.get("tab");
        if (tabParam === "billing") {
          setActiveTab("billing");
        } else if (tabParam === "courses") {
          setActiveTab("courses");
        } else if (tabParam === "lms") {
          setActiveTab("lms");
        }
      } catch {
        // Ignore
      }
    });
    window.addEventListener("parikshapro-institutes-updated", sync);
    window.addEventListener("parikshapro-branding-updated", sync);
    window.addEventListener("parikshapro-papers-updated", sync);
    window.addEventListener("parikshapro-trial-updated", sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-institutes-updated", sync);
      window.removeEventListener("parikshapro-branding-updated", sync);
      window.removeEventListener("parikshapro-papers-updated", sync);
      window.removeEventListener("parikshapro-trial-updated", sync);
    };
  }, []);

  const switchTab = (tab: "profile" | "courses" | "lms" | "billing") => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const nextUrl =
        tab === "billing"
          ? "/settings?tab=billing"
          : tab === "courses"
          ? "/settings?tab=courses"
          : tab === "lms"
          ? "/settings?tab=lms"
          : "/settings";
      window.history.replaceState(null, "", nextUrl);
    }
  };

  const handleSelectPlan = async (plan: SubscriptionPlan) => {
    const days = plan === "annual" ? 365 : 30;
    const maxStudents = plan === "annual" ? 500 : 250;
    const nextValidUntil = new Date(
      Date.now() + days * 24 * 60 * 60 * 1000
    ).toISOString();

    const updated: Institute = {
      ...institute,
      subscription: {
        ...institute.subscription,
        plan,
        status: "active",
        validUntil: nextValidUntil,
        maxStudentsPerExam: maxStudents,
      },
      updatedAt: new Date().toISOString(),
    };

    setInstitute(updated);
    await upsertInstitute(updated);
    markWorkspaceActivated();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("parikshapro-trial-updated"));
    }
    setPlanNotice(
      plan === "annual"
        ? "Annual Pro Plan (₹12,000/yr) activated! Capacity upgraded to 500 students per quiz."
        : "Monthly Pro Plan (₹1,500/mo) activated! Capacity set to 250 students per quiz."
    );
    setTimeout(() => setPlanNotice(""), 4500);
  };

  const subState = getSubscriptionDisplayState(institute.subscription, nowDate);
  const trialStatus = getTrialStatus(institute, nowDate);
  const currentPlanLabel =
    institute.subscription.plan === "annual"
      ? "Annual Pro Plan"
      : institute.subscription.plan === "monthly"
      ? "Monthly Pro Plan"
      : "Free Trial Plan (3 Days / 5 Papers)";
  const trialPaperLimit = TRIAL_MAX_PAPERS;
  const isTrial = institute.subscription.plan === "trial";
  const isAnnualActive =
    institute.subscription.plan === "annual" && subState.category === "active";
  const displayedPaperCount = isTrial
    ? trialStatus.papersUsed
    : papersGeneratedCount;
  const progressPercent = isTrial
    ? Math.min(100, Math.round((displayedPaperCount / trialPaperLimit) * 100))
    : 100;

  const isBillingTab = activeTab === "billing";
  const isCoursesTab = activeTab === "courses";
  const isLmsTab = activeTab === "lms";
  const pageHeading = isBillingTab
    ? t.billingTitle
    : isCoursesTab
    ? t.tabMyCourses
    : isLmsTab
    ? t.tabAppExports
    : t.title;
  const pageSubtitle = isBillingTab
    ? t.billingSubtitle
    : isCoursesTab
    ? locale === "ml"
      ? "നിങ്ങളുടെ സെന്ററിൽ പഠിപ്പിക്കുന്ന പരീക്ഷകൾ മാത്രം തിരഞ്ഞെടുക്കുക."
      : "Pick only the exams your center teaches."
    : isLmsTab
    ? locale === "ml"
      ? "മറ്റ് ആപ്പുകളിലേക്കും Excel-ലേക്കും എളുപ്പത്തിൽ എക്സ്പോർട്ട് ചെയ്യുക."
      : "Set up easy exports for Excel, Word, or your institute app."
    : t.subtitle;

  return (
    <AppShell pageTitle={pageHeading}>
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Page Header (Clean & Focused — only Need Help? in top right) */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#1E2240] dark:text-white">
              {pageHeading}
            </h1>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-200">
              {pageSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSupportModalOpen(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E5E7F5] bg-white px-4 py-2 text-xs font-semibold text-indigo-700 shadow-xs transition hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#171B36] dark:text-indigo-300 dark:hover:bg-white/10"
            >
              <LifeBuoy className="h-4 w-4" />
              {t.needHelp}
            </button>
          </div>
        </div>

        {/* Clean Top Tabs (Horizontally Scrollable on Mobile) */}
        <div className="-mx-4 overflow-x-auto border-b border-[#E5E7F5] px-4 sm:mx-0 sm:px-0 dark:border-[#2A305C]">
          <nav className="-mb-px flex flex-nowrap gap-5 sm:gap-6" aria-label="Settings sections">
            <button
              type="button"
              onClick={() => switchTab("profile")}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 pb-3 text-xs font-semibold transition ${
                activeTab === "profile"
                  ? "border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-white"
                  : "border-transparent text-slate-600 hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
              }`}
            >
              <Building2 className="h-4 w-4" />
              {t.tabCenterInfo}
            </button>
            <button
              type="button"
              onClick={() => switchTab("courses")}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 pb-3 text-xs font-semibold transition ${
                activeTab === "courses"
                  ? "border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-white"
                  : "border-transparent text-slate-600 hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
              }`}
            >
              <BookOpen className="h-4 w-4" />
              {t.tabMyCourses}
              {Array.isArray(institute.enabledExamIds) &&
                institute.enabledExamIds.length > 0 && (
                  <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200">
                    {institute.enabledExamIds.length}
                  </span>
                )}
            </button>
            <button
              type="button"
              onClick={() => switchTab("lms")}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 pb-3 text-xs font-semibold transition ${
                activeTab === "lms"
                  ? "border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-white"
                  : "border-transparent text-slate-600 hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              {t.tabAppExports}
            </button>
            <button
              type="button"
              onClick={() => switchTab("billing")}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 pb-3 text-xs font-semibold transition ${
                activeTab === "billing"
                  ? "border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-white"
                  : "border-transparent text-slate-600 hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
              }`}
            >
              <CreditCard className="h-4 w-4" />
              {t.tabMyPlan}
              {trialStatus.state === "trial" && !trialStatus.isLocked && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  {locale === "ml" ? "ട്രയൽ" : "Trial"}
                </span>
              )}
              {trialStatus.isLocked && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                  {locale === "ml" ? "പുതുക്കണം" : "Action Needed"}
                </span>
              )}
            </button>
            <Link
              href="/settings/security"
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 border-transparent pb-3 text-xs font-semibold text-slate-600 transition hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              {t.tabPaperSafety}
            </Link>
          </nav>
        </div>

        {activeTab === "lms" ? (
          <LmsExportProfilesPanel
            institute={institute}
            onUpdated={(next) => setInstitute(next)}
          />
        ) : activeTab === "courses" ? (
          <div className="space-y-6">
            <CourseSelectorPanel
              institute={institute}
              onUpdated={(next) => setInstitute(next)}
            />
            <BranchesBatchesPanel
              institute={institute}
              onUpdated={(next) => setInstitute(next)}
            />
          </div>
        ) : activeTab === "profile" ? (
          <>
            {/* UI Language Switcher Card */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7F5] bg-white p-5 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36] sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <div className="rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] p-2.5 text-indigo-700 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-indigo-300">
                  <Languages className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#1E2240] dark:text-white">
                    {t.uiLangTitle}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-200">
                    {t.uiLangDesc}
                  </p>
                </div>
              </div>
              <div className="inline-flex shrink-0 rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] p-1 dark:border-[#2A305C] dark:bg-[#131730]">
                <button
                  type="button"
                  onClick={() => setLocale("en")}
                  className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    locale === "en"
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-indigo-950 dark:text-slate-200 dark:hover:text-white"
                  }`}
                >
                  {t.langEnglish}
                </button>
                <button
                  type="button"
                  onClick={() => setLocale("ml")}
                  className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    locale === "ml"
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-indigo-950 dark:text-slate-200 dark:hover:text-white"
                  }`}
                >
                  {t.langMalayalam}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5E7F5] bg-white p-6 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
              <BrandingForm />
            </div>
          </>
        ) : (
          <div className="space-y-6">
            {planNotice && (
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{planNotice}</span>
              </div>
            )}

            {/* Current Status Card */}
            <div className="rounded-2xl border border-[#E5E7F5] bg-white p-6 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
              <div className="flex flex-col justify-between gap-4 border-b border-[#E5E7F5] pb-4 dark:border-[#2A305C] sm:flex-row sm:items-center">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-200">
                    {t.currentPlan}
                  </span>
                  <div className="mt-1 flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-bold text-[#1E2240] dark:text-white">
                      {currentPlanLabel}
                    </h2>
                    {trialStatus.state === "active" && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {t.activeStatus}
                      </span>
                    )}
                    {trialStatus.state === "trial" && (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                        {locale === "ml"
                          ? `സൗജന്യ ട്രയൽ • ${trialStatus.hoursLeft} മണിക്കൂർ ബാക്കി`
                          : `Free Trial • ${trialStatus.hoursLeft} hrs Left`}
                      </span>
                    )}
                    {trialStatus.state === "expired" && (
                      <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                        {institute.subscription.status === "suspended"
                          ? locale === "ml"
                            ? "താൽക്കാലികമായി നിർത്തി"
                            : "Suspended"
                          : locale === "ml"
                          ? "ട്രയൽ അവസാനിച്ചു"
                          : "Trial Ended"}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-200">
                    {t.validUntil}
                  </span>
                  <span className="font-mono text-sm font-semibold text-[#1E2240] dark:text-white">
                    {subState.validUntilLabel}
                  </span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-100">
                      {isTrial
                        ? locale === "ml"
                          ? "സൗജന്യ ട്രയലിൽ ഉപയോഗിച്ച പേപ്പറുകൾ"
                          : "Free Trial Papers Used"
                        : t.papersGeneratedMonth}
                    </span>
                    <span className="font-semibold text-[#1E2240] dark:text-white">
                      {displayedPaperCount} /{" "}
                      {isTrial ? (
                        trialPaperLimit
                      ) : (
                        <span
                          title={
                            locale === "ml"
                              ? "മിതമായ ഉപയോഗ നയം ബാധകം"
                              : "Fair usage policy applies"
                          }
                          className="cursor-help underline decoration-dotted underline-offset-2"
                        >
                          {t.unlimited}
                        </span>
                      )}
                    </span>
                  </div>
                  <div
                    className={`h-2 w-full overflow-hidden rounded-full border ${
                      isTrial
                        ? "border-[#E5E7F5] bg-slate-100 dark:border-[#2A305C] dark:bg-[#1E2346]"
                        : "border-emerald-200 bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/50"
                    }`}
                  >
                    <div
                      className={`h-full transition-all ${
                        isTrial && trialStatus.isLocked
                          ? "bg-rose-600"
                          : isTrial
                          ? "bg-gradient-to-r from-indigo-600 to-violet-600"
                          : "bg-emerald-500/40 dark:bg-emerald-400/40"
                      }`}
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  {!isTrial && (
                    <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-200">
                      {locale === "ml"
                        ? "മിതമായ ഉപയോഗ നയം ബാധകം"
                        : "Fair usage policy applies"}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] px-4 py-3 dark:border-[#2A305C] dark:bg-[#1E2346]">
                  <div className="flex items-center gap-2.5">
                    <Users className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
                    <span className="text-xs font-medium text-slate-700 dark:text-white">
                      {t.maxStudentsQuiz}
                    </span>
                  </div>
                  <span className="text-sm font-semibold text-[#1E2240] dark:text-white">
                    {institute.subscription.maxStudentsPerExam}{" "}
                    {locale === "ml" ? "വിദ്യാർത്ഥികൾ" : "Students"}
                  </span>
                </div>
              </div>
            </div>

            {/* Plan Selection Grid (2 Cards) */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* Monthly Plan */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#E5E7F5] bg-white p-6 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-[#1E2240] dark:text-white">
                      {t.monthlyPlan}
                    </h3>
                    {institute.subscription.plan === "monthly" &&
                      subState.category === "active" && (
                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                          {t.currentPlanBtn}
                        </span>
                      )}
                  </div>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-3xl font-bold tracking-tight text-[#1E2240] dark:text-white">
                      ₹1,500
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-200">
                      {locale === "ml" ? "/ മാസം" : "/ month"}
                    </span>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs text-slate-600 dark:text-slate-100">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
                      {locale === "ml"
                        ? "പരിധിയില്ലാതെ ചോദ്യപേപ്പറുകൾ"
                        : "Unlimited question papers & exports"}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
                      {locale === "ml"
                        ? "തത്സമയ റാങ്ക് ലിസ്റ്റും CSV ഡൗൺലോഡും"
                        : "Live student rank lists & CSV downloads"}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
                      {locale === "ml"
                        ? "A4 പ്രിന്റ് പേപ്പറും OMR ഷീറ്റുകളും"
                        : "A4 PDF & printable OMR sheets"}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
                      {locale === "ml"
                        ? "ഒരു ടെസ്റ്റിൽ 250 വിദ്യാർത്ഥികൾ വരെ + സ്വന്തം ലോഗോ"
                        : "Up to 250 students per test + your center logo"}
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSelectPlan("monthly")}
                  className="mt-6 min-h-[44px] w-full rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:from-indigo-700 hover:to-purple-700"
                >
                  {t.subscribeMonthly}
                </button>
              </div>

              {/* Annual Plan */}
              <div className="flex flex-col justify-between rounded-2xl border-2 border-indigo-600 bg-white p-6 shadow-xs dark:border-amber-400 dark:bg-[#171B36]">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-[#1E2240] dark:text-white">
                      {t.annualPlan}
                    </h3>
                    <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                      {t.bestValue}
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-3xl font-bold tracking-tight text-[#1E2240] dark:text-white">
                      ₹12,000
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-200">
                      {locale === "ml" ? "/ വർഷം" : "/ year"}
                    </span>
                    <span className="ml-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {locale === "ml" ? "33% ലാഭം" : "Save 33%"}
                    </span>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs text-slate-600 dark:text-slate-100">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-amber-400" />
                      {locale === "ml"
                        ? "പ്രതിമാസ പ്ലാനിലെ എല്ലാ സൗകര്യങ്ങളും"
                        : "Everything in Monthly Plan included"}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-amber-400" />
                      {locale === "ml"
                        ? "ഒരു ടെസ്റ്റിൽ 500 വിദ്യാർത്ഥികൾ വരെ"
                        : "Up to 500 students per test with live ranks"}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-amber-400" />
                      {locale === "ml"
                        ? "മുൻഗണനാ സഹായവും ഗൈഡൻസും"
                        : "Priority onboarding & center support"}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-amber-400" />
                      {locale === "ml"
                        ? "നിങ്ങളുടെ സ്ഥാപനത്തിന്റെ ലോഗോയും പേരും എല്ലാ പേപ്പറിലും"
                        : "Your center logo & name across papers & OMR"}
                    </li>
                  </ul>
                </div>

                {isAnnualActive ? (
                  <button
                    type="button"
                    disabled
                    className="mt-6 min-h-[44px] w-full cursor-default rounded-xl border border-[#E5E7F5] bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-500 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-slate-300"
                  >
                    {t.currentPlanBtn}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSelectPlan("annual")}
                    className="mt-6 min-h-[44px] w-full rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                  >
                    {t.upgradeAnnual}
                  </button>
                )}
              </div>
            </div>

            {/* Offline Payment Section */}
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E5E7F5] bg-white px-5 py-4 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36] sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <div className="rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] p-2.5 text-indigo-700 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-indigo-300">
                  <Landmark className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#1E2240] dark:text-white">
                    {t.offlinePayTitle}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-200">
                    {t.offlinePayDesc}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7F5] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E2240] hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white dark:hover:bg-white/10"
              >
                <Receipt className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
                {t.requestInvoice}
              </button>
            </div>
          </div>
        )}
      </div>

      <OfflineInvoiceModal
        open={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        instituteName={institute.instituteName}
      />
      <SupportModal
        open={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
      />
    </AppShell>
  );
}
