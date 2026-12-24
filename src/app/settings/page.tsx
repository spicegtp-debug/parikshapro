"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Landmark,
  Languages,
  LifeBuoy,
  Receipt,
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
    ? locale === "ml"
      ? "ബില്ലിംഗും സബ്‌സ്‌ക്രിപ്ഷനും"
      : "Billing & Subscription"
    : isCoursesTab
    ? locale === "ml"
      ? "സജീവ കോഴ്സുകളും പരീക്ഷകളും"
      : "Active Courses & Exams"
    : isLmsTab
    ? "LMS Export Profiles & Parity Guard"
    : t.title;
  const pageSubtitle = isBillingTab
    ? locale === "ml"
      ? "നിങ്ങളുടെ ഇൻസ്റ്റിറ്റ്യൂട്ട് പ്ലാനും പേയ്‌മെന്റും പരീക്ഷാ പരിധികളും കൈകാര്യം ചെയ്യുക."
      : "Manage your institute subscription plan, paper limits, and payment options."
    : isCoursesTab
    ? "Choose only the exams your coaching center teaches, create custom patterns, and scope staff access."
    : isLmsTab
    ? "Configure custom LMS CSV/Excel column mappers and bilingual ML/EN parity publish rules."
    : t.subtitle;

  return (
    <AppShell pageTitle={pageHeading}>
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Page Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A] dark:text-slate-100">
              {pageHeading}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-100">
              {pageSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSupportModalOpen(true)}
              className="inline-flex min-h-[40px] sm:min-h-0 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#2563EB] hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
            >
              <LifeBuoy className="h-4 w-4" />
              Help / Support
            </button>
            <Link
              href="/paper"
              className="inline-flex min-h-[40px] sm:min-h-0 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
            >
              <FileText className="h-4 w-4 text-slate-500 dark:text-slate-100" />
              {t.previewPaper}
            </Link>
            <Link
              href="/quiz"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              <GraduationCap className="h-4 w-4" />
              {t.previewQuiz}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Clean Top Tabs */}
        <div className="border-b border-[#E2E8F0] dark:border-slate-800">
          <nav className="-mb-px flex gap-6" aria-label="Settings sections">
            <button
              type="button"
              onClick={() => switchTab("profile")}
              className={`inline-flex items-center gap-2 border-b-2 pb-3 text-xs font-semibold transition ${
                activeTab === "profile"
                  ? "border-[#0F172A] text-[#0F172A] dark:border-[#2563EB] dark:text-slate-100"
                  : "border-transparent text-slate-500 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
              }`}
            >
              <Building2 className="h-4 w-4" />
              Institute Profile
            </button>
            <button
              type="button"
              onClick={() => switchTab("courses")}
              className={`inline-flex items-center gap-2 border-b-2 pb-3 text-xs font-semibold transition ${
                activeTab === "courses"
                  ? "border-[#0F172A] text-[#0F172A] dark:border-[#2563EB] dark:text-slate-100"
                  : "border-transparent text-slate-500 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
              }`}
            >
              <BookOpen className="h-4 w-4" />
              Active Courses
              {Array.isArray(institute.enabledExamIds) &&
                institute.enabledExamIds.length > 0 && (
                  <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-[#2563EB] dark:bg-blue-950/60 dark:text-sky-300">
                    {institute.enabledExamIds.length}
                  </span>
                )}
            </button>
            <button
              type="button"
              onClick={() => switchTab("lms")}
              className={`inline-flex items-center gap-2 border-b-2 pb-3 text-xs font-semibold transition ${
                activeTab === "lms"
                  ? "border-[#0F172A] text-[#0F172A] dark:border-[#2563EB] dark:text-slate-100"
                  : "border-transparent text-slate-500 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              LMS Export Profiles
            </button>
            <button
              type="button"
              onClick={() => switchTab("billing")}
              className={`inline-flex items-center gap-2 border-b-2 pb-3 text-xs font-semibold transition ${
                activeTab === "billing"
                  ? "border-[#0F172A] text-[#0F172A] dark:border-[#2563EB] dark:text-slate-100"
                  : "border-transparent text-slate-500 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
              }`}
            >
              <CreditCard className="h-4 w-4" />
              Subscription &amp; Billing
              {trialStatus.state === "trial" && !trialStatus.isLocked && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                  Trial
                </span>
              )}
              {trialStatus.isLocked && (
                <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                  Action Needed
                </span>
              )}
            </button>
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
            <div className="flex flex-col justify-between gap-4 rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <Languages className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                    {t.uiLangTitle}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-100">
                    {t.uiLangDesc}
                  </p>
                </div>
              </div>
              <div className="inline-flex shrink-0 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setLocale("en")}
                  className={`rounded px-3.5 py-1.5 text-xs font-medium transition ${
                    locale === "en"
                      ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                      : "text-slate-600 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
                  }`}
                >
                  English (EN)
                </button>
                <button
                  type="button"
                  onClick={() => setLocale("ml")}
                  className={`rounded px-3.5 py-1.5 text-xs font-medium transition ${
                    locale === "ml"
                      ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                      : "text-slate-600 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
                  }`}
                >
                  മലയാളം (ML)
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <BrandingForm />
            </div>
          </>
        ) : (
          <div className="space-y-6">
            {planNotice && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{planNotice}</span>
              </div>
            )}

            {/* Current Status Card */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-4 dark:border-slate-800 sm:flex-row sm:items-center">
                <div>
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-100">
                    Current Subscription
                  </span>
                  <div className="mt-1 flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-semibold text-[#0F172A] dark:text-slate-100">
                      {currentPlanLabel}
                    </h2>
                    {trialStatus.state === "active" && (
                      <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        Active
                      </span>
                    )}
                    {trialStatus.state === "trial" && (
                      <span className="inline-flex items-center rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                        Free Trial • {trialStatus.hoursLeft} hrs Left
                      </span>
                    )}
                    {trialStatus.state === "expired" && (
                      <span className="inline-flex items-center rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 uppercase dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
                        {institute.subscription.status === "suspended"
                          ? "Suspended"
                          : "Trial Ended"}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-100">
                    Valid Until
                  </span>
                  <span className="font-mono text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                    {subState.validUntilLabel}
                  </span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-slate-700 dark:text-slate-100">
                      {isTrial ? "Free Trial Papers Used" : "Papers Generated This Month"}
                    </span>
                    <span className="font-semibold text-[#0F172A] dark:text-slate-100">
                      {displayedPaperCount} /{" "}
                      {isTrial ? (
                        trialPaperLimit
                      ) : (
                        <span
                          title="Fair usage policy applies"
                          className="cursor-help underline decoration-dotted underline-offset-2"
                        >
                          Unlimited
                        </span>
                      )}
                    </span>
                  </div>
                  <div
                    className={`h-2 w-full overflow-hidden rounded-full border ${
                      isTrial
                        ? "border-[#E2E8F0] bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
                        : "border-emerald-200 bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/50"
                    }`}
                  >
                    <div
                      className={`h-full transition-all ${
                        isTrial && trialStatus.isLocked
                          ? "bg-red-600"
                          : isTrial
                          ? "bg-[#0F172A] dark:bg-[#2563EB]"
                          : "bg-emerald-500/35 dark:bg-emerald-400/35"
                      }`}
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  {!isTrial && (
                    <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-200">
                      Fair usage policy applies
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
                  <div className="flex items-center gap-2.5">
                    <Users className="h-4 w-4 text-slate-500 dark:text-slate-100" />
                    <span className="text-xs font-medium text-slate-700 dark:text-white">
                      Max Students per Quiz
                    </span>
                  </div>
                  <span className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                    {institute.subscription.maxStudentsPerExam} Students
                  </span>
                </div>
              </div>
            </div>

            {/* Plan Selection Grid (2 Cards) */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* Monthly Plan */}
              <div className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold text-[#0F172A] dark:text-slate-100">
                      Monthly Plan
                    </h3>
                    {institute.subscription.plan === "monthly" &&
                      subState.category === "active" && (
                        <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#2563EB] border border-blue-200 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300">
                          Current Plan
                        </span>
                      )}
                  </div>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-3xl font-bold tracking-tight text-[#0F172A] dark:text-slate-100">
                      ₹1,500
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-100">/ month</span>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs text-slate-600 dark:text-slate-100">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-sky-300" />
                      Unlimited question papers &amp; bilingual exports
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-sky-300" />
                      Live student rank lists &amp; CSV downloads
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-sky-300" />
                      A4 PDF &amp; 1-page printable OMR sheets
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-sky-300" />
                      Up to 250 students per quiz + white-labeling
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSelectPlan("monthly")}
                  className="mt-6 w-full rounded-md bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700"
                >
                  Subscribe Monthly
                </button>
              </div>

              {/* Annual Plan */}
              <div className="flex flex-col justify-between rounded-lg border-2 border-[#0F172A] bg-white p-6 dark:border-[#F59E0B] dark:bg-slate-900">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-[#0F172A] dark:text-slate-100">
                      Annual Plan
                    </h3>
                    <span className="rounded bg-[#F59E0B] px-2.5 py-0.5 text-[11px] font-bold text-[#0F172A]">
                      Best Value
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-3xl font-bold tracking-tight text-[#0F172A] dark:text-slate-100">
                      ₹12,000
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-100">/ year</span>
                    <span className="ml-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Save 33%
                    </span>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs text-slate-600 dark:text-slate-100">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-[#0F172A] dark:text-[#F59E0B]" />
                      Everything in Monthly Plan included
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-[#0F172A] dark:text-[#F59E0B]" />
                      Up to 500 students per quiz with live rank sync
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-[#0F172A] dark:text-[#F59E0B]" />
                      Priority onboarding &amp; custom academy support
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-[#0F172A] dark:text-[#F59E0B]" />
                      Full white-label institute header &amp; OMR branding
                    </li>
                  </ul>
                </div>

                {isAnnualActive ? (
                  <button
                    type="button"
                    disabled
                    className="mt-6 w-full cursor-default rounded-md border border-[#E2E8F0] bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    Current Plan
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSelectPlan("annual")}
                    className="mt-6 w-full rounded-md bg-[#F59E0B] px-4 py-2.5 text-xs font-bold text-[#0F172A] transition hover:bg-amber-400"
                  >
                    Upgrade &amp; Save (Annual)
                  </button>
                )}
              </div>
            </div>

            {/* Offline Payment Section */}
            <div className="flex flex-col justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <Landmark className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    Offline Payment: Direct UPI / Bank Transfer
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-100">
                    Pay via academy bank account or UPI and get payment receipt /
                    invoice activation.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <Receipt className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
                Request Invoice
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
