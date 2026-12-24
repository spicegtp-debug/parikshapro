"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  Building2,
  ClipboardCheck,
  CreditCard,
  FilePlus2,
  FileText,
  FolderOpen,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  ScanLine,
  Trophy,
  X,
} from "lucide-react";
import BrandingModal from "@/components/BrandingModal";
import Footer from "@/components/Footer";
import LiquidThemeToggle from "@/components/LiquidThemeToggle";
import TrialLockScreen from "@/components/TrialLockScreen";
import { toInstituteTitleCase } from "@/lib/format";
import { DEFAULT_BRANDING, DEFAULT_INSTITUTE } from "@/lib/sample-data";
import {
  clearWorkspaceActivation,
  getActiveInstitute,
  getBranding,
} from "@/lib/storage";
import { getSubscriptionDisplayState } from "@/lib/subscription";
import { getTrialStatus } from "@/lib/trial";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import { Institute, InstituteBranding } from "@/types/schema";

interface AppShellProps {
  children: React.ReactNode;
  pageTitle?: string;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

function SidebarNavLinks({
  navItems,
  onNavigate,
}: {
  navItems: NavItem[];
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  return (
    <>
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
              active
                ? "bg-[#0F172A] text-white dark:bg-[#2563EB] dark:text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </>
  );
}

function SidebarSubscriptionCard({
  institute,
  nowDate,
  onNavigate,
}: {
  institute: Institute;
  nowDate: Date | null;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);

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
        className="mx-3 mb-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3"
        aria-hidden="true"
      >
        <div className="space-y-2 animate-pulse">
          <div className="h-4 w-28 rounded bg-slate-200" />
          <div className="h-1.5 w-full rounded-full bg-slate-200" />
          <div className="h-7 w-full rounded bg-slate-200" />
        </div>
      </div>
    );
  }

  const trial = getTrialStatus(institute, nowDate);
  const subState = getSubscriptionDisplayState(institute.subscription, nowDate);

  return (
    <div className="mx-3 mb-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800/70">
      {trial.state === "trial" && (
        <div className="space-y-2">
          <div className="inline-flex items-center rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-amber-800 uppercase dark:bg-amber-500/25 dark:text-amber-200">
            FREE TRIAL • {trial.hoursLeft} HRS LEFT
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-100">
              <span>
                {trial.papersUsed} / {trial.papersLimit} PAPERS USED
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div
                className="h-full bg-[#0F172A] dark:bg-[#2563EB] transition-all"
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
            className="block w-full rounded bg-[#0F172A] px-2.5 py-1.5 text-center text-[11px] font-semibold text-white transition hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
          >
            Upgrade to Pro
          </Link>
        </div>
      )}

      {trial.state === "active" && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wide text-emerald-700 uppercase dark:text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>PRO PLAN • ACTIVE</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-100">
            Valid until {subState.validUntilLabel}
          </p>
          <Link
            href="/settings?tab=billing"
            onClick={onNavigate}
            className="inline-block text-[11px] font-semibold text-[#2563EB] dark:text-sky-300 hover:underline"
          >
            Manage Plan
          </Link>
        </div>
      )}

      {trial.state === "expired" && (
        <div className="space-y-2">
          <div className="inline-flex items-center rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-red-700 uppercase dark:bg-red-500/25 dark:text-red-200">
            {institute.subscription.status === "suspended"
              ? "SUSPENDED"
              : "EXPIRED"}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-100 font-medium">
            {trial.papersUsed} / {trial.papersLimit} PAPERS USED
          </p>
          <Link
            href="/settings?tab=billing"
            onClick={onNavigate}
            className="block w-full rounded bg-red-600 px-2.5 py-1.5 text-center text-[11px] font-semibold text-white transition hover:bg-red-700"
          >
            Renew Plan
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
  labels: { home: string; create: string; papers: string; more: string };
  moreOpen: boolean;
  onOpenMore: () => void;
}) {
  const pathname = usePathname();
  if (pathname?.startsWith("/quiz")) {
    return null;
  }

  const tabs = [
    { href: "/", label: labels.home, icon: LayoutGrid, active: pathname === "/" },
    {
      href: "/create",
      label: labels.create,
      icon: FilePlus2,
      active: pathname?.startsWith("/create"),
    },
    {
      href: "/paper",
      label: labels.papers,
      icon: FileText,
      active: pathname?.startsWith("/paper"),
    },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-[#E2E8F0] bg-white/95 backdrop-blur md:hidden pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-900/95"
    >
      <div className="grid grid-cols-4">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold transition-colors ${
                tab.active
                  ? "text-[#0F172A] dark:text-white"
                  : "text-slate-500 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
              }`}
            >
              <span
                className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
                  tab.active ? "bg-[#0F172A] text-white dark:bg-[#2563EB]" : ""
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="leading-none">{tab.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMore}
          className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold transition-colors ${
            moreOpen
              ? "text-[#0F172A] dark:text-white"
              : "text-slate-500 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
          }`}
        >
          <span
            className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
              moreOpen ? "bg-[#0F172A] text-white dark:bg-[#2563EB]" : ""
            }`}
          >
            <Menu className="h-4 w-4" />
          </span>
          <span className="leading-none">{labels.more}</span>
        </button>
      </div>
    </nav>
  );
}

export default function AppShell({ children, pageTitle }: AppShellProps) {
  const router = useRouter();
  const [branding, setBranding] = useState<InstituteBranding>(DEFAULT_BRANDING);
  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [nowDate, setNowDate] = useState<Date | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false);
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [locale, setLocale] = useUiLocale();
  const t = UI_STRINGS[locale].nav;

  const handleSignOutWorkspace = () => {
    clearWorkspaceActivation();
    setMobileOpen(false);
    setMoreDrawerOpen(false);
    router.push("/register");
  };

  useEffect(() => {
    const sync = () => {
      setBranding(getBranding());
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
    { href: "/", label: t.overview, icon: LayoutGrid },
    { href: "/create", label: t.createPaper, icon: FilePlus2 },
    { href: "/notes", label: t.knowledgeVault, icon: FolderOpen },
    { href: "/paper", label: t.questionPapers, icon: FileText },
    { href: "/omr-scan", label: t.omrScan, icon: ScanLine },
    { href: "/quiz", label: t.mockTests, icon: ClipboardCheck },
    { href: "/control-tower", label: t.controlTower, icon: Activity },
    { href: "/settings", label: t.branding, icon: Building2 },
  ];

  const resolvedTitle = pageTitle || t.overview;
  const formattedInstitute = toInstituteTitleCase(branding.instituteName);

  const sidebarBody = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900">
      {/* Top Brand Logo (blends cleanly onto #FFFFFF surface) */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#E2E8F0] px-4 dark:border-slate-800">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5"
        >
          <div className="h-8 w-8 shrink-0 overflow-hidden rounded-md bg-white p-0.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/parikshapro-logo.jpg"
              alt="ParikshaPro"
              className="h-full w-full object-contain"
            />
          </div>
          <span className="text-[15px] font-bold tracking-tight text-[#0F172A] dark:text-white">
            ParikshaPro
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-[#0F172A] dark:text-white dark:hover:bg-slate-800 dark:hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <Suspense
          fallback={
            <div className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] font-medium text-slate-600 dark:text-slate-100"
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          }
        >
          <SidebarNavLinks
            navItems={navItems}
            onNavigate={() => setMobileOpen(false)}
          />
        </Suspense>
      </nav>

      {/* Bottom Subscription Status Card (hidden on /quiz) */}
      <Suspense fallback={null}>
        <SidebarSubscriptionCard
          institute={institute}
          nowDate={nowDate}
          onNavigate={() => setMobileOpen(false)}
        />
      </Suspense>

      {/* Bottom Active Institute White-Label Profile */}
      <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#E2E8F0] bg-white dark:border-slate-700">
            {branding.logoBase64 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={branding.logoBase64}
                alt={formattedInstitute}
                className="h-full w-full object-contain p-0.5"
              />
            ) : (
              <Building2 className="h-4 w-4 text-slate-600" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold leading-snug text-[#0F172A] dark:text-white break-words">
              {formattedInstitute}
            </p>
            {branding.subtitle && (
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-100 break-words">
                {branding.subtitle}
              </p>
            )}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2.5 text-[11px] dark:border-slate-800">
          <span className="font-medium text-slate-500 dark:text-slate-100 truncate">
            {branding.whiteLabelMode ? t.whiteLabelActive : t.standardMode}
          </span>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setBrandModalOpen(true);
              }}
              className="font-semibold text-[#2563EB] dark:text-sky-300 hover:underline"
            >
              {t.editBrand}
            </button>
            <button
              type="button"
              onClick={handleSignOutWorkspace}
              title={locale === "ml" ? "സൈൻ ഔട്ട്" : "Sign out"}
              className="inline-flex items-center gap-1 font-medium text-slate-500 dark:text-slate-100 hover:text-red-600 dark:hover:text-red-300"
            >
              <LogOut className="h-3 w-3" />
              <span>{locale === "ml" ? "സൈൻ ഔട്ട്" : "Sign out"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] dark:bg-slate-950 dark:text-slate-100 print:bg-white print:text-slate-900">
      {/* Desktop Fixed 240px Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
        {sidebarBody}
      </aside>

      {/* Tablet Collapsible Sidebar Drawer (768px - 1023px) */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 hidden md:flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F172A]/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-60 border-r border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-slate-900">
            {sidebarBody}
          </aside>
        </div>
      )}

      {/* Mobile "More" Slide-Over Drawer (< 768px) */}
      {moreDrawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex justify-end md:hidden">
          <div
            className="fixed inset-0 bg-[#0F172A]/45 transition-opacity"
            onClick={() => setMoreDrawerOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-l border-[#E2E8F0] bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#E2E8F0] px-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 overflow-hidden rounded bg-white p-0.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/parikshapro-logo.jpg"
                    alt="ParikshaPro"
                    className="h-full w-full object-contain"
                  />
                </div>
                <span className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                  ParikshaPro
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMoreDrawerOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
              {[
                { href: "/notes", label: t.knowledgeVault, icon: FolderOpen },
                { href: "/omr-scan", label: t.omrScan, icon: ScanLine },
                { href: "/quiz", label: t.mockTests, icon: ClipboardCheck },
                { href: "/results", label: t.results, icon: Trophy },
                { href: "/control-tower", label: t.controlTower, icon: Activity },
                { href: "/settings", label: t.branding, icon: Building2 },
                {
                  href: "/settings?tab=billing",
                  label: locale === "ml" ? "സബ്സ്ക്രിപ്ഷൻ" : "Subscription & Billing",
                  icon: CreditCard,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreDrawerOpen(false)}
                    className="flex min-h-[44px] items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-[#0F172A] dark:text-white dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-100" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <Suspense fallback={null}>
              <SidebarSubscriptionCard
                institute={institute}
                nowDate={nowDate}
                onNavigate={() => setMoreDrawerOpen(false)}
              />
            </Suspense>

            <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#E2E8F0] bg-white dark:border-slate-700">
                  {branding.logoBase64 ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={branding.logoBase64}
                      alt={formattedInstitute}
                      className="h-full w-full object-contain p-0.5"
                    />
                  ) : (
                    <Building2 className="h-4 w-4 text-slate-600" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold leading-snug text-[#0F172A] dark:text-white break-words">
                    {formattedInstitute}
                  </p>
                  {branding.subtitle && (
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-100 break-words">
                      {branding.subtitle}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2.5 text-xs dark:border-slate-800">
                <span className="font-medium text-slate-500 dark:text-slate-100 truncate">
                  {branding.whiteLabelMode ? t.whiteLabelActive : t.standardMode}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreDrawerOpen(false);
                      setBrandModalOpen(true);
                    }}
                    className="min-h-[36px] px-2 font-semibold text-[#2563EB] dark:text-sky-300 hover:underline"
                  >
                    {t.editBrand}
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOutWorkspace}
                    className="inline-flex min-h-[36px] items-center gap-1 px-1.5 font-medium text-slate-500 dark:text-slate-100 hover:text-red-600 dark:hover:text-red-300"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{locale === "ml" ? "സൈൻ ഔട്ട്" : "Sign out"}</span>
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-h-screen flex-col lg:pl-60 print:pl-0">
        {/* Minimal 56px Top Header Bar */}
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#E2E8F0] bg-white/95 backdrop-blur px-3 sm:px-6 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Tablet Hamburger (768px - 1023px) */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="hidden h-10 w-10 items-center justify-center rounded-md border border-[#E2E8F0] text-slate-600 hover:bg-slate-50 hover:text-[#0F172A] dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white md:inline-flex lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Compact Mobile Logo (< 768px) */}
            <Link
              href="/"
              className="flex items-center gap-2 md:hidden shrink-0"
            >
              <div className="h-7 w-7 overflow-hidden rounded bg-white p-0.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/parikshapro-logo.jpg"
                  alt="ParikshaPro"
                  className="h-full w-full object-contain"
                />
              </div>
            </Link>

            <span className="truncate text-sm font-semibold text-[#0F172A] dark:text-white">
              {resolvedTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* EN / ML UI Switcher */}
            <div
              className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800"
              role="group"
              aria-label="Interface Language"
            >
              <button
                type="button"
                onClick={() => setLocale("en")}
                className={`min-h-[32px] rounded px-2 py-1 transition ${
                  locale === "en"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale("ml")}
                className={`min-h-[32px] rounded px-2 py-1 transition ${
                  locale === "ml"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
                }`}
              >
                മലയാളം
              </button>
            </div>

            {/* Liquid Glass Dark / Light Mode Toggle */}
            <LiquidThemeToggle />

            <Link
              href="/create"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-md bg-[#0F172A] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="sm:hidden">New</span>
              <span className="hidden sm:inline">{t.newPaper}</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 pb-24 md:pb-6 print:p-0">{children}</main>

        <div className="pb-16 md:pb-0 print:p-0">
          <Footer showSupport />
        </div>
      </div>

      <Suspense fallback={null}>
        <MobileBottomTabBar
          labels={{
            home: locale === "ml" ? "ഹോം" : "Home",
            create: locale === "ml" ? "ക്രിയേറ്റ്" : "Create",
            papers: locale === "ml" ? "പേപ്പറുകൾ" : "Papers",
            more: locale === "ml" ? "കൂടുതൽ" : "More",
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
