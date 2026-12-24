"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  Brain,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  FilePlus2,
  FileText,
  FolderOpen,
  Home,
  LogOut,
  Menu,
  Plus,
  ScanLine,
  ShieldCheck,
  Trophy,
  X,
} from "lucide-react";
import BrandingModal from "@/components/BrandingModal";
import Footer from "@/components/Footer";
import LiquidThemeToggle from "@/components/LiquidThemeToggle";
import TrialLockScreen from "@/components/TrialLockScreen";
import { toInstituteTitleCase } from "@/lib/format";
import {
  isInstituteReadOnlyGrace,
  isWhiteLabelActive,
  resolveInstituteEntitlements,
} from "@/lib/plan-entitlements";
import { DEFAULT_BRANDING, DEFAULT_INSTITUTE } from "@/lib/sample-data";
import {
  clearWorkspaceActivation,
  getActiveInstitute,
  getBranding,
} from "@/lib/storage";
import { getSubscriptionDisplayState } from "@/lib/subscription";
import { getTrialStatus } from "@/lib/trial";
import { UI_STRINGS, UiLocale, useUiLocale } from "@/lib/ui-i18n";
import { Institute, InstituteBranding } from "@/types/schema";

interface AppShellProps {
  children: React.ReactNode;
  pageTitle?: string;
}

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeClass: string;
  matchPrefixes?: string[];
}

function SidebarNavLinks({
  navItems,
  moreItems,
  moreLabel,
  tabletExpanded,
  onNavigate,
}: {
  navItems: NavItem[];
  moreItems: NavItem[];
  moreLabel: string;
  tabletExpanded: boolean;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const isMoreRoute = moreItems.some(
    (item) =>
      pathname === item.href ||
      (item.href !== "/" && pathname?.startsWith(item.href))
  );
  const isStudentFacing =
    pathname?.startsWith("/quiz") || pathname?.startsWith("/adaptive-practice");
  const [moreOpen, setMoreOpen] = useState(isMoreRoute || isStudentFacing);

  const isActiveItem = (item: NavItem) => {
    if (item.href === "/") return pathname === "/";
    if (pathname === item.href || pathname?.startsWith(`${item.href}/`)) {
      return true;
    }
    if (item.matchPrefixes) {
      return item.matchPrefixes.some(
        (prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`)
      );
    }
    return false;
  };

  return (
    <div className="space-y-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = isActiveItem(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            title={item.label}
            onClick={onNavigate}
            className={`group flex min-h-[40px] items-center rounded-xl transition-all ${
              tabletExpanded
                ? "flex-row justify-start gap-2.5 px-2.5 py-1.5 text-[13px]"
                : "md:flex-col md:justify-center md:gap-1 md:px-1 md:py-2 xl:flex-row xl:justify-start xl:gap-2.5 xl:px-2.5 xl:py-1.5 text-[13px]"
            } ${
              active
                ? "border-l-4 border-indigo-600 bg-gradient-to-r from-indigo-50 to-violet-50 font-semibold text-indigo-900 shadow-xs dark:border-indigo-400 dark:from-indigo-500/25 dark:to-violet-500/20 dark:text-white"
                : "font-medium text-slate-700 hover:bg-indigo-50/70 hover:text-indigo-950 dark:text-slate-100 dark:hover:bg-white/5 dark:hover:text-white"
            }`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center transition-transform group-hover:scale-105 ${item.badgeClass}`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <span
              className={
                tabletExpanded
                  ? "truncate"
                  : "hidden xl:inline truncate"
              }
            >
              {item.label}
            </span>
            {!tabletExpanded && (
              <span className="hidden md:block xl:hidden w-full truncate text-center text-[10px] font-semibold leading-tight">
                {item.shortLabel}
              </span>
            )}
          </Link>
        );
      })}

      {/* Collapsible More Tools */}
      <div className="pt-1.5">
        <button
          type="button"
          onClick={() => setMoreOpen((prev) => !prev)}
          aria-expanded={moreOpen}
          title={moreLabel}
          className={`flex min-h-[36px] w-full items-center rounded-xl text-xs font-semibold text-slate-600 transition hover:bg-indigo-50/60 hover:text-indigo-900 dark:text-slate-200 dark:hover:bg-white/5 dark:hover:text-white ${
            tabletExpanded
              ? "justify-between px-2.5 py-1.5"
              : "md:justify-center md:px-1 xl:justify-between xl:px-2.5 py-1.5"
          }`}
        >
          <span className={tabletExpanded ? "inline" : "hidden xl:inline"}>
            {moreLabel}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-200 ${
              moreOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {moreOpen && (
          <div
            className={`mt-1 space-y-1 ${
              tabletExpanded ? "pl-1" : "xl:pl-1"
            }`}
          >
            {moreItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/settings"
                  ? pathname === "/settings"
                  : pathname === item.href ||
                    pathname?.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  onClick={onNavigate}
                  className={`group flex min-h-[38px] items-center rounded-xl transition-all ${
                    tabletExpanded
                      ? "flex-row justify-start gap-2.5 px-2.5 py-1.5 text-[13px]"
                      : "md:flex-col md:justify-center md:gap-1 md:px-1 md:py-1.5 xl:flex-row xl:justify-start xl:gap-2.5 xl:px-2.5 xl:py-1.5 text-[13px]"
                  } ${
                    active
                      ? "border-l-4 border-indigo-600 bg-gradient-to-r from-indigo-50 to-violet-50 font-semibold text-indigo-900 dark:border-indigo-400 dark:from-indigo-500/25 dark:to-violet-500/20 dark:text-white"
                      : "font-medium text-slate-700 hover:bg-indigo-50/70 hover:text-indigo-950 dark:text-slate-100 dark:hover:bg-white/5 dark:hover:text-white"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${item.badgeClass}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span
                    className={
                      tabletExpanded
                        ? "truncate"
                        : "hidden xl:inline truncate"
                    }
                  >
                    {item.label}
                  </span>
                  {!tabletExpanded && (
                    <span className="hidden md:block xl:hidden w-full truncate text-center text-[10px] font-medium leading-tight">
                      {item.shortLabel}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function SidebarSubscriptionCard({
  institute,
  nowDate,
  locale,
  onNavigate,
}: {
  institute: Institute;
  nowDate: Date | null;
  locale: UiLocale;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const t = UI_STRINGS[locale].nav;

  useEffect(() => {
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  if (pathname?.startsWith("/quiz")) {
    return null;
  }

  if (!mounted) {
    return (
      <div
        className="mx-3 mb-2 rounded-2xl border border-[#E5E7F5] bg-[#F5F7FF] p-2.5 dark:border-[#2A305C] dark:bg-[#1E2346]"
        aria-hidden="true"
      >
        <div className="space-y-1.5 animate-pulse">
          <div className="h-3.5 w-28 rounded bg-indigo-100 dark:bg-indigo-950" />
          <div className="h-1.5 w-full rounded-full bg-indigo-100 dark:bg-indigo-950" />
          <div className="h-7 w-full rounded-lg bg-indigo-100 dark:bg-indigo-950" />
        </div>
      </div>
    );
  }

  const trial = getTrialStatus(institute, nowDate);
  const subState = getSubscriptionDisplayState(institute.subscription, nowDate);
  const ent = resolveInstituteEntitlements(institute, nowDate);
  const activeTierLabel =
    ent.planTier === "enterprise"
      ? t.enterprisePlanBadge
      : ent.planTier === "pro"
      ? t.proPlanBadge
      : ent.planTier === "founding"
      ? t.foundingPlanBadge
      : ent.planTier === "basic"
      ? t.basicPlanBadge
      : institute.subscription.plan === "annual"
      ? t.annualPlanBadge
      : institute.subscription.plan === "monthly"
      ? t.monthlyPlanBadge
      : t.proPlanBadge;

  return (
    <div className="mx-3 mb-2 rounded-2xl border border-[#E5E7F5] bg-[#F5F7FF] p-2.5 dark:border-[#2A305C] dark:bg-[#1E2346]">
      {trial.state === "trial" && (
        <div className="space-y-1.5">
          <div className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-amber-900 dark:bg-amber-500/25 dark:text-amber-200">
            {t.freeTrialLabel} • {trial.hoursLeft} {t.hrsLeft}
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-100">
              <span>
                {trial.papersUsed} / {trial.papersLimit} {t.papersUsed}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-indigo-100 dark:bg-slate-700">
              <div
                className="h-full bg-gradient-to-r from-indigo-600 to-violet-600 transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((trial.papersUsed / trial.papersLimit) * 100)
                  )}%`,
                }}
              />
            </div>
          </div>
          <Link
            href="/settings?tab=billing"
            onClick={onNavigate}
            className="block w-full rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 px-2.5 py-1.5 text-center text-[11px] font-semibold text-white shadow-xs transition hover:from-indigo-700 hover:to-purple-700"
          >
            {t.upgradeToPro}
          </Link>
        </div>
      )}

      {trial.state === "active" && (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wide text-emerald-700 dark:text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>
              {activeTierLabel} • {t.active}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-100">
            {t.validUntil} {subState.validUntilLabel}
          </p>
          <Link
            href="/settings?tab=billing"
            onClick={onNavigate}
            className="inline-block text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
          >
            {t.managePlan}
          </Link>
        </div>
      )}

      {trial.state === "expired" && (
        <div className="space-y-1.5">
          <div className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-rose-800 dark:bg-rose-500/25 dark:text-rose-200">
            {institute.subscription.status === "suspended"
              ? t.suspendedLabel
              : t.expiredLabel}
          </div>
          <p className="text-[11px] font-medium text-slate-700 dark:text-slate-100">
            {trial.papersUsed} / {trial.papersLimit} {t.papersUsed}
          </p>
          <Link
            href="/settings?tab=billing"
            onClick={onNavigate}
            className="block w-full rounded-xl bg-rose-600 px-2.5 py-1.5 text-center text-[11px] font-semibold text-white transition hover:bg-rose-700"
          >
            {t.renewPlan}
          </Link>
        </div>
      )}
    </div>
  );
}

function TrialLockGate({
  institute,
  nowDate,
}: {
  institute: Institute;
  nowDate: Date | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  if (!nowDate) return null;
  if (
    pathname?.startsWith("/admin") ||
    pathname?.startsWith("/owner-console") ||
    pathname?.startsWith("/quiz") ||
    pathname?.startsWith("/register") ||
    (pathname === "/settings" && searchParams.get("tab") === "billing")
  ) {
    return null;
  }

  const trial = getTrialStatus(institute, nowDate);
  if (!trial.isLocked) return null;

  return <TrialLockScreen institute={institute} trialStatus={trial} />;
}

function MobileBottomTabBar({
  labels,
  moreOpen,
  onOpenMore,
}: {
  labels: {
    home: string;
    exams: string;
    create: string;
    omr: string;
    practice: string;
    history: string;
    more: string;
  };
  moreOpen: boolean;
  onOpenMore: () => void;
}) {
  const pathname = usePathname();
  if (pathname?.startsWith("/quiz/")) {
    return null;
  }

  const isStudentRoute =
    pathname?.startsWith("/quiz") || pathname?.startsWith("/adaptive-practice");

  return (
    <nav
      aria-label="Mobile Navigation"
      className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-[#E5E7F5] bg-white/95 backdrop-blur-md md:hidden pb-[env(safe-area-inset-bottom)] dark:border-[#2A305C] dark:bg-[#171B36]/95"
    >
      <div className="grid grid-cols-5 items-end">
        {/* 1. Home */}
        <Link
          href="/"
          className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-semibold transition-colors ${
            pathname === "/"
              ? "text-indigo-700 dark:text-white"
              : "text-slate-600 hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
          }`}
        >
          <span
            className={`flex h-7 w-9 items-center justify-center rounded-full transition-colors ${
              pathname === "/"
                ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/30 dark:text-white"
                : ""
            }`}
          >
            <Home className="h-4 w-4" />
          </span>
          <span className="font-malayalam leading-none truncate max-w-full px-0.5">
            {labels.home}
          </span>
        </Link>

        {/* 2. My Exams */}
        <Link
          href="/paper"
          className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-semibold transition-colors ${
            pathname?.startsWith("/paper") || pathname?.startsWith("/quiz")
              ? "text-indigo-700 dark:text-white"
              : "text-slate-600 hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
          }`}
        >
          <span
            className={`flex h-7 w-9 items-center justify-center rounded-full transition-colors ${
              pathname?.startsWith("/paper") || pathname?.startsWith("/quiz")
                ? "bg-sky-100 text-sky-700 dark:bg-sky-500/30 dark:text-white"
                : ""
            }`}
          >
            <FileText className="h-4 w-4" />
          </span>
          <span className="font-malayalam leading-none truncate max-w-full px-0.5">
            {labels.exams}
          </span>
        </Link>

        {/* 3. Center Elevated Gradient Pill (+ Create / Practice for Students) */}
        <Link
          href={isStudentRoute ? "/adaptive-practice" : "/create"}
          className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 pb-1.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-200"
        >
          <span className="-mt-2.5 flex h-10 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-600 text-white shadow-md shadow-indigo-500/30 transition active:scale-95">
            {isStudentRoute ? (
              <Brain className="h-5 w-5" />
            ) : (
              <Plus className="h-5 w-5 stroke-[2.2]" />
            )}
          </span>
          <span className="font-malayalam leading-none truncate max-w-full px-0.5">
            {isStudentRoute ? labels.practice : labels.create}
          </span>
        </Link>

        {/* 4. Scan OMR (or History for Students) */}
        <Link
          href={isStudentRoute ? "/results" : "/omr-scan"}
          className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-semibold transition-colors ${
            pathname?.startsWith("/omr-scan") || pathname?.startsWith("/results")
              ? "text-indigo-700 dark:text-white"
              : "text-slate-600 hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
          }`}
        >
          <span
            className={`flex h-7 w-9 items-center justify-center rounded-full transition-colors ${
              pathname?.startsWith("/omr-scan") || pathname?.startsWith("/results")
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/30 dark:text-white"
                : ""
            }`}
          >
            {isStudentRoute ? (
              <Trophy className="h-4 w-4" />
            ) : (
              <ScanLine className="h-4 w-4" />
            )}
          </span>
          <span className="font-malayalam leading-none truncate max-w-full px-0.5">
            {isStudentRoute ? labels.history : labels.omr}
          </span>
        </Link>

        {/* 5. More Slide-Up Sheet */}
        <button
          type="button"
          onClick={onOpenMore}
          className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-semibold transition-colors ${
            moreOpen
              ? "text-indigo-700 dark:text-white"
              : "text-slate-600 hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
          }`}
        >
          <span
            className={`flex h-7 w-9 items-center justify-center rounded-full transition-colors ${
              moreOpen
                ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
                : ""
            }`}
          >
            <Menu className="h-4 w-4" />
          </span>
          <span className="font-malayalam leading-none truncate max-w-full px-0.5">
            {labels.more}
          </span>
        </button>
      </div>
    </nav>
  );
}

function getInstituteInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "PP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function AppShell({ children, pageTitle }: AppShellProps) {
  const router = useRouter();
  const [branding, setBranding] = useState<InstituteBranding>(DEFAULT_BRANDING);
  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [nowDate, setNowDate] = useState<Date | null>(null);
  const [tabletExpanded, setTabletExpanded] = useState(false);
  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false);
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [locale, setLocale] = useUiLocale();
  const t = UI_STRINGS[locale].nav;
  const sNav = UI_STRINGS[locale].shortNav;

  const handleSignOutWorkspace = () => {
    clearWorkspaceActivation();
    setTabletExpanded(false);
    setMoreDrawerOpen(false);
    router.push("/register");
  };

  useEffect(() => {
    const sync = () => {
      const nextBranding = getBranding();
      setBranding(nextBranding);
      setLogoError(false);
      setInstitute(getActiveInstitute());
      setNowDate(new Date());
    };
    const raf = requestAnimationFrame(sync);
    window.addEventListener("parikshapro-branding-updated", sync);
    window.addEventListener("parikshapro-institutes-updated", sync);
    window.addEventListener("parikshapro-trial-updated", sync);
    window.addEventListener("storage", sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-branding-updated", sync);
      window.removeEventListener("parikshapro-institutes-updated", sync);
      window.removeEventListener("parikshapro-trial-updated", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const navItems: NavItem[] = [
    {
      href: "/",
      label: t.home,
      shortLabel: sNav.home,
      icon: Home,
      badgeClass:
        "rounded-lg p-1.5 bg-indigo-100/90 text-indigo-700 ring-1 ring-indigo-200/80 dark:bg-indigo-500/25 dark:text-indigo-200 dark:ring-indigo-400/25",
    },
    {
      href: "/create",
      label: t.createPaper,
      shortLabel: sNav.create,
      icon: FilePlus2,
      badgeClass:
        "rounded-lg p-1.5 bg-violet-100/90 text-violet-700 ring-1 ring-violet-200/80 dark:bg-violet-500/25 dark:text-violet-200 dark:ring-violet-400/25",
    },
    {
      href: "/paper",
      label: t.myExams,
      shortLabel: sNav.exams,
      icon: FileText,
      badgeClass:
        "rounded-lg p-1.5 bg-sky-100/90 text-sky-700 ring-1 ring-sky-200/80 dark:bg-sky-500/25 dark:text-sky-200 dark:ring-sky-400/25",
      matchPrefixes: ["/quiz", "/results"],
    },
    {
      href: "/notes",
      label: t.studyNotes,
      shortLabel: sNav.notes,
      icon: FolderOpen,
      badgeClass:
        "rounded-lg p-1.5 bg-amber-100/90 text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-500/25 dark:text-amber-200 dark:ring-amber-400/25",
    },
    {
      href: "/omr-scan",
      label: t.omrScan,
      shortLabel: sNav.omr,
      icon: ScanLine,
      badgeClass:
        "rounded-lg p-1.5 bg-emerald-100/90 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-500/25 dark:text-emerald-200 dark:ring-emerald-400/25",
    },
    {
      href: "/control-tower",
      label: t.reports,
      shortLabel: sNav.reports,
      icon: Activity,
      badgeClass:
        "rounded-lg p-1.5 bg-rose-100/90 text-rose-700 ring-1 ring-rose-200/80 dark:bg-rose-500/25 dark:text-rose-200 dark:ring-rose-400/25",
    },
  ];

  const moreItems: NavItem[] = [
    {
      href: "/adaptive-practice",
      label: t.smartPractice,
      shortLabel: sNav.practice,
      icon: Brain,
      badgeClass:
        "bg-purple-100 text-purple-700 dark:bg-purple-500/20 dark:text-purple-200",
    },
    {
      href: "/settings/security",
      label: t.safetyCheck,
      shortLabel: sNav.safety,
      icon: ShieldCheck,
      badgeClass:
        "bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-200",
    },
    {
      href: "/settings",
      label: t.myCenter,
      shortLabel: sNav.center,
      icon: Building2,
      badgeClass:
        "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200",
    },
  ];

  const resolvedTitle = pageTitle || t.home;
  const formattedInstitute = toInstituteTitleCase(branding.instituteName);
  const whiteLabelActive = nowDate
    ? isWhiteLabelActive(institute, branding, nowDate)
    : false;
  const instituteInitials = getInstituteInitials(formattedInstitute);

  useEffect(() => {
    if (!nowDate || typeof document === "undefined") return;
    document.title = whiteLabelActive
      ? `${formattedInstitute} — ${t.smartExamStudio}`
      : `ParikshaPro — ${t.smartExamStudio}`;
  }, [nowDate, whiteLabelActive, formattedInstitute, t.smartExamStudio]);

  const renderBrandMark = (size: "sm" | "lg" = "lg") => {
    const dim = size === "sm" ? "h-8 w-8 rounded-lg p-0.5" : "h-10 w-10 rounded-xl p-1";
    const textDim = size === "sm" ? "text-xs" : "text-sm";
    if (whiteLabelActive) {
      if (branding.logoBase64 && !logoError) {
        return (
          <div className={`${dim} shrink-0 overflow-hidden border border-[#E5E7F5] bg-white shadow-xs ring-1 ring-indigo-500/10 dark:border-[#2A305C]`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={branding.logoBase64}
              alt={formattedInstitute}
              onError={() => setLogoError(true)}
              className="h-full w-full object-contain"
            />
          </div>
        );
      }
      return (
        <div className={`flex ${dim} shrink-0 items-center justify-center bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-600 ${textDim} font-bold text-white shadow-xs`}>
          {instituteInitials}
        </div>
      );
    }

    return (
      <div className={`${dim} shrink-0 overflow-hidden border border-[#E5E7F5] bg-white shadow-xs ring-1 ring-indigo-500/10 dark:border-[#2A305C]`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/parikshapro-logo.jpg"
          alt="ParikshaPro"
          className="h-full w-full object-contain"
        />
      </div>
    );
  };

  const sidebarBody = (
    <div className="flex h-full flex-col bg-white dark:bg-[#171B36]">
      {/* Top Brand Logo (Enlarged 40x40px + Paid White-Label Swap + Tablet Rail Expand Chevron) */}
      <div
        className={`flex min-h-[64px] shrink-0 items-center border-b border-[#E5E7F5] py-2.5 dark:border-[#2A305C] ${
          tabletExpanded
            ? "justify-between gap-2 px-4"
            : "md:flex-col md:justify-center md:gap-1.5 md:px-2 xl:flex-row xl:justify-between xl:gap-2 xl:px-4"
        }`}
      >
        <Link
          href="/"
          onClick={() => setTabletExpanded(false)}
          className={`flex min-w-0 items-center gap-2.5 ${
            tabletExpanded ? "flex-1" : "md:justify-center xl:flex-1 xl:justify-start"
          }`}
        >
          {renderBrandMark("lg")}
          <div className={`min-w-0 flex-1 ${tabletExpanded ? "block" : "hidden xl:block"}`}>
            <span
              className={`block text-[19px] font-bold leading-tight tracking-tight line-clamp-2 ${
                whiteLabelActive
                  ? "text-[#1E2240] dark:text-white"
                  : "text-indigo-700 dark:text-white"
              }`}
            >
              {whiteLabelActive ? formattedInstitute : "ParikshaPro"}
            </span>
            {whiteLabelActive && (
              <span className="mt-0.5 block truncate text-[10px] font-medium text-slate-500 dark:text-slate-300">
                {UI_STRINGS[locale].common.poweredBy} ParikshaPro
              </span>
            )}
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setTabletExpanded((prev) => !prev)}
          title={tabletExpanded ? "Collapse sidebar" : "Expand sidebar"}
          aria-label={tabletExpanded ? "Collapse sidebar" : "Expand sidebar"}
          className="hidden md:inline-flex xl:hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E5E7F5] bg-[#F5F7FF] text-slate-600 hover:bg-indigo-100 hover:text-indigo-900 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-slate-100"
        >
          {tabletExpanded ? (
            <ChevronLeft className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Navigation Links */}
      <nav
        className={`flex-1 overflow-y-auto py-2 ${
          tabletExpanded ? "px-3" : "px-2 xl:px-3"
        }`}
      >
        <Suspense
          fallback={
            <div className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-[13px] font-medium text-slate-700 dark:text-slate-100"
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${item.badgeClass}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="hidden xl:inline truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          }
        >
          <SidebarNavLinks
            navItems={navItems}
            moreItems={moreItems}
            moreLabel={t.moreTools}
            tabletExpanded={tabletExpanded}
            onNavigate={() => setTabletExpanded(false)}
          />
        </Suspense>
      </nav>

      {/* Bottom Subscription & Institute Profile (hidden in compact tablet rail, shown when expanded or xl+) */}
      <div className={tabletExpanded ? "block" : "hidden xl:block"}>
        <Suspense fallback={null}>
          <SidebarSubscriptionCard
            institute={institute}
            nowDate={nowDate}
            locale={locale}
            onNavigate={() => setTabletExpanded(false)}
          />
        </Suspense>

        <div className="border-t border-[#E5E7F5] bg-[#F5F7FF] px-3 py-2.5 dark:border-[#2A305C] dark:bg-[#131730]">
          {!whiteLabelActive ? (
            <div className="flex items-start gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#E5E7F5] bg-white dark:border-[#2A305C]">
                {branding.logoBase64 && !logoError ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={branding.logoBase64}
                    alt={formattedInstitute}
                    onError={() => setLogoError(true)}
                    className="h-full w-full object-contain p-0.5"
                  />
                ) : (
                  <Building2 className="h-3.5 w-3.5 text-indigo-600" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold leading-snug text-[#1E2240] dark:text-white break-words">
                  {formattedInstitute}
                </p>
                {branding.subtitle && (
                  <p className="mt-0.5 text-[10px] leading-snug text-slate-600 dark:text-slate-200 break-words">
                    {branding.subtitle}
                  </p>
                )}
              </div>
            </div>
          ) : (
            branding.subtitle && (
              <p className="text-[11px] font-medium leading-snug text-slate-600 dark:text-slate-200 break-words">
                {branding.subtitle}
              </p>
            )
          )}

          <div className="mt-2 space-y-1.5 border-t border-[#E5E7F5] pt-2 text-[11px] dark:border-[#2A305C]">
            <div>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  whiteLabelActive
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
                    : "bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-200"
                }`}
              >
                {whiteLabelActive ? t.whiteLabelActive : t.standardMode}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setTabletExpanded(false);
                  setBrandModalOpen(true);
                }}
                className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
              >
                {t.editBrand}
              </button>
              <button
                type="button"
                onClick={handleSignOutWorkspace}
                title={t.signOut}
                className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-rose-600 dark:text-slate-200 dark:hover:text-rose-300"
              >
                <LogOut className="h-3 w-3" />
                <span>{t.signOut}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[#F5F7FF] text-[#1E2240] dark:bg-[#0F1226] dark:text-[#F1F3FF] print:bg-white print:text-slate-900">
      {/* Tablet Slim Icon Rail (768px - 1279px) & Desktop w-64 Sidebar (>= 1280px) */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-30 hidden border-r border-[#E5E7F5] bg-white transition-all duration-200 dark:border-[#2A305C] dark:bg-[#171B36] md:flex md:flex-col ${
          tabletExpanded ? "w-64 shadow-xl xl:shadow-none" : "w-20 xl:w-64"
        }`}
      >
        {sidebarBody}
      </aside>

      {/* Mobile "More" Slide-Up Bottom Sheet Drawer (< 768px) */}
      {moreDrawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-end md:hidden">
          <div
            className="fixed inset-0 bg-[#0F1226]/55 backdrop-blur-xs transition-opacity"
            onClick={() => setMoreDrawerOpen(false)}
          />
          <aside className="relative z-10 flex max-h-[88dvh] w-full flex-col rounded-t-3xl border-t border-[#E5E7F5] bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl dark:border-[#2A305C] dark:bg-[#171B36]">
            {/* Drag Handle */}
            <div className="flex justify-center pt-2.5 pb-1">
              <span className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E5E7F5] px-4 py-2.5 dark:border-[#2A305C]">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                {renderBrandMark("sm")}
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-[#1E2240] dark:text-white">
                    {whiteLabelActive ? formattedInstitute : "ParikshaPro"}
                  </span>
                  {whiteLabelActive && (
                    <span className="block truncate text-[10px] font-medium text-slate-500 dark:text-slate-300">
                      {UI_STRINGS[locale].common.poweredBy} ParikshaPro
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreDrawerOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-indigo-50 hover:text-indigo-900 dark:text-slate-100 dark:hover:bg-white/10"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-3">
              {[
                { href: "/notes", label: t.studyNotes, icon: FolderOpen },
                { href: "/omr-scan", label: t.omrScan, icon: ScanLine },
                { href: "/quiz?portal=1", label: t.onlineTests, icon: ClipboardCheck },
                { href: "/adaptive-practice", label: t.smartPractice, icon: Brain },
                { href: "/control-tower", label: t.reports, icon: Activity },
                { href: "/settings/security", label: t.safetyCheck, icon: ShieldCheck },
                { href: "/settings", label: t.myCenter, icon: Building2 },
                {
                  href: "/settings?tab=billing",
                  label: UI_STRINGS[locale].settings.tabMyPlan,
                  icon: CreditCard,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreDrawerOpen(false)}
                    className="flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-950 dark:text-white dark:hover:bg-white/10"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
                    <span className="font-malayalam">{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <Suspense fallback={null}>
              <SidebarSubscriptionCard
                institute={institute}
                nowDate={nowDate}
                locale={locale}
                onNavigate={() => setMoreDrawerOpen(false)}
              />
            </Suspense>

            <div className="border-t border-[#E5E7F5] bg-[#F5F7FF] p-3.5 dark:border-[#2A305C] dark:bg-[#131730]">
              {!whiteLabelActive ? (
                <div className="flex items-start gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E5E7F5] bg-white dark:border-[#2A305C]">
                    {branding.logoBase64 && !logoError ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={branding.logoBase64}
                        alt={formattedInstitute}
                        onError={() => setLogoError(true)}
                        className="h-full w-full object-contain p-0.5"
                      />
                    ) : (
                      <Building2 className="h-4 w-4 text-indigo-600" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold leading-snug text-[#1E2240] dark:text-white break-words">
                      {formattedInstitute}
                    </p>
                    {branding.subtitle && (
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-200 break-words">
                        {branding.subtitle}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                branding.subtitle && (
                  <p className="text-[11px] font-medium leading-snug text-slate-600 dark:text-slate-200 break-words">
                    {branding.subtitle}
                  </p>
                )
              )}
              <div className="mt-2.5 space-y-2 border-t border-[#E5E7F5] pt-2.5 text-xs dark:border-[#2A305C]">
                <div>
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      whiteLabelActive
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
                        : "bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-200"
                    }`}
                  >
                    {whiteLabelActive ? t.whiteLabelActive : t.standardMode}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreDrawerOpen(false);
                      setBrandModalOpen(true);
                    }}
                    className="min-h-[36px] px-1 font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                  >
                    {t.editBrand}
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOutWorkspace}
                    className="inline-flex min-h-[36px] items-center gap-1 px-1.5 font-medium text-slate-600 hover:text-rose-600 dark:text-slate-200 dark:hover:text-rose-300"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t.signOut}</span>
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div
        className={`flex min-h-dvh flex-col transition-all duration-200 print:pl-0 ${
          tabletExpanded ? "md:pl-64" : "md:pl-20 xl:pl-64"
        }`}
      >
        {/* Sticky Top Header Bar */}
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#E5E7F5] bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-md px-3 sm:px-6 dark:border-[#2A305C] dark:bg-[#171B36]/95">
          <div className="flex items-center gap-2 min-w-0">
            {/* Tablet Rail Toggle (768px - 1279px) */}
            <button
              type="button"
              onClick={() => setTabletExpanded((prev) => !prev)}
              className="hidden h-9 w-9 items-center justify-center rounded-xl border border-[#E5E7F5] text-slate-700 hover:bg-indigo-50 hover:text-indigo-900 dark:border-[#2A305C] dark:text-slate-100 dark:hover:bg-white/10 md:inline-flex xl:hidden"
              aria-label="Toggle navigation rail"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Compact Mobile Logo (< 768px) */}
            <Link
              href="/"
              className="flex items-center md:hidden shrink-0"
            >
              {renderBrandMark("sm")}
            </Link>

            <span className="font-malayalam max-w-[140px] sm:max-w-[200px] md:max-w-none truncate text-sm font-bold text-[#1E2240] dark:text-white">
              {resolvedTitle}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Compact EN / ML UI Switcher */}
            <div
              className="inline-flex h-9 items-center rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] p-0.5 text-[11px] font-semibold dark:border-[#2A305C] dark:bg-[#131730]"
              role="group"
              aria-label="Interface Language"
            >
              <button
                type="button"
                onClick={() => setLocale("en")}
                className={`h-7 rounded-lg px-2 sm:px-2.5 transition ${
                  locale === "en"
                    ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
                    : "text-slate-700 hover:text-indigo-950 dark:text-slate-200 dark:hover:text-white"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale("ml")}
                className={`h-7 rounded-lg px-2 sm:px-2.5 transition ${
                  locale === "ml"
                    ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
                    : "text-slate-700 hover:text-indigo-950 dark:text-slate-200 dark:hover:text-white"
                }`}
              >
                <span className="sm:hidden">ML</span>
                <span className="hidden sm:inline">മലയാളം</span>
              </button>
            </div>

            {/* Liquid Glass Dark / Light Mode Toggle (icon-only on < md) */}
            <LiquidThemeToggle />

            {/* Desktop/Tablet + New Test CTA (hidden on mobile < md where bottom pill handles + Create) */}
            <Link
              href="/create"
              className="hidden md:inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:from-indigo-700 hover:to-purple-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.newPaper}</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 pb-24 md:pb-6 print:p-0">
          {nowDate && isInstituteReadOnlyGrace(institute, nowDate) && (
            <div className="no-print border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100">
              <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
                <span>
                  {locale === "ml"
                    ? "നിങ്ങളുടെ പ്ലാൻ കാലാവധി കഴിഞ്ഞു. പഴയ പേപ്പറുകളും ഫലങ്ങളും കാണാം; പുതിയവ ഉണ്ടാക്കാൻ പ്ലാൻ പുതുക്കുക."
                    : "Your plan expired. Existing papers and results remain viewable, while creating or printing new papers needs renewal."}
                </span>
                <Link
                  href="/settings?tab=billing"
                  className="inline-flex items-center rounded-xl bg-amber-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-800"
                >
                  {t.renewPlan}
                </Link>
              </div>
            </div>
          )}
          <div className="mx-auto w-full max-w-[1440px] print:max-w-none">
            {children}
          </div>
        </main>

        <div className="pb-16 md:pb-0 print:p-0">
          <Footer showSupport />
        </div>
      </div>

      <Suspense fallback={null}>
        <MobileBottomTabBar
          labels={{
            home: sNav.home,
            exams: sNav.exams,
            create: sNav.create,
            omr: sNav.omr,
            practice: sNav.practice,
            history: sNav.history,
            more: sNav.more,
          }}
          moreOpen={moreDrawerOpen}
          onOpenMore={() => setMoreDrawerOpen(true)}
        />
      </Suspense>

      <BrandingModal
        open={brandModalOpen}
        onClose={() => setBrandModalOpen(false)}
      />

      <Suspense fallback={null}>
        <TrialLockGate institute={institute} nowDate={nowDate} />
      </Suspense>
    </div>
  );
}
