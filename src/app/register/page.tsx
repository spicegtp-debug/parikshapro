"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  FileText,
  Info,
  KeyRound,
  Languages,
  Mail,
  MessageCircle,
  Phone,
  Printer,
  ShieldCheck,
  Target,
  Trophy,
  X,
} from "lucide-react";
import LiquidThemeToggle from "@/components/LiquidThemeToggle";
import { submitAdminRequest } from "@/lib/admin-requests";
import { COURSE_QUICK_PACKS } from "@/lib/exam-presets";
import { getErrorMessage } from "@/lib/firebase";
import {
  activateLicenseKey,
  registerFreeTrialInstitute,
} from "@/lib/licenses";
import { buildSupportWhatsAppUrl } from "@/lib/share";
import { useUiLocale } from "@/lib/ui-i18n";
import { SubscriptionPlan } from "@/types/schema";

function RegisterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [locale, setLocale] = useUiLocale();
  const isMl = locale === "ml";

  const [tab, setTab] = useState<"trial" | "activate">("trial");

  // Trial / Registration form state
  const [trialName, setTrialName] = useState("");
  const [trialEmail, setTrialEmail] = useState("");
  const [trialPhone, setTrialPhone] = useState("");
  const [planRequested, setPlanRequested] = useState<SubscriptionPlan>("trial");
  const [selectedPackId, setSelectedPackId] = useState<string>("kerala-psc-tuition");
  const [trialLoading, setTrialLoading] = useState(false);

  // License activation state
  const [licenseKey, setLicenseKey] = useState("");
  const [activateEmail, setActivateEmail] = useState("");
  const [activateName, setActivateName] = useState("");
  const [activatePhone, setActivatePhone] = useState("");
  const [activateLoading, setActivateLoading] = useState(false);

  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [aboutOpen, setAboutOpen] = useState(false);

  useEffect(() => {
    if (!aboutOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAboutOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [aboutOpen]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const qTab = searchParams.get("tab");
      const qKey = searchParams.get("key");
      if (qTab === "activate" || qKey) {
        setTab("activate");
      }
      if (qKey) {
        setLicenseKey(qKey.toUpperCase());
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [searchParams]);

  const handleStartTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    setTrialLoading(true);
    try {
      await submitAdminRequest({
        type: "registration",
        status: "pending",
        instituteName: trialName,
        ownerEmail: trialEmail,
        phone: trialPhone,
        planRequested,
        message: `New registration request for ${planRequested.toUpperCase()} plan.`,
      });

      if (planRequested === "trial") {
        const chosenPack = COURSE_QUICK_PACKS.find(
          (p) => p.id === selectedPackId
        );
        const res = await registerFreeTrialInstitute({
          instituteName: trialName,
          email: trialEmail,
          phone: trialPhone,
          enabledExamIds: chosenPack?.examIds,
        });
        if (!res.ok) {
          setErrorMsg(res.message);
          return;
        }
        setSuccessMsg(res.message);
      } else {
        setSuccessMsg(
          `Registration request submitted for ${planRequested.toUpperCase()} plan! We will send your PP-YYYY-XXXX license key to ${trialPhone} via WhatsApp shortly.`
        );
      }
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setTrialLoading(false);
    }
  };

  const handleActivateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    setActivateLoading(true);
    try {
      const chosenPack = COURSE_QUICK_PACKS.find(
        (p) => p.id === selectedPackId
      );
      const res = await activateLicenseKey({
        licenseKey,
        email: activateEmail,
        instituteName: activateName,
        phone: activatePhone,
        enabledExamIds: chosenPack?.examIds,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setSuccessMsg(res.message);
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setActivateLoading(false);
    }
  };

  const highlights = [
    {
      icon: FileText,
      accent: "text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/25",
      title: isMl ? "കേരള PSC & SCERT" : "Kerala PSC & SCERT",
      desc: isMl
        ? "LDC, LGS, ഡിഗ്രി പ്രിലിംസ്, SSLC, പ്ലസ് ടു, NEET/KEAM"
        : "LDC, LGS, Degree Prelims, SSLC, Plus Two & Entrance",
    },
    {
      icon: Languages,
      accent: "text-[#60A5FA] bg-[#2563EB]/15 border-[#2563EB]/30",
      title: isMl ? "മലയാളം & ഇംഗ്ലീഷ്" : "Malayalam & English",
      desc: isMl
        ? "വ്യക്തമായ യൂണികോഡ് ചോദ്യങ്ങളും വോയിസ് ഇൻപുട്ടും"
        : "Sharp Unicode papers, Tamil & bilingual support",
    },
    {
      icon: Trophy,
      accent: "text-emerald-400 bg-emerald-500/10 border-emerald-500/25",
      title: isMl
        ? "ഓൺലൈൻ ക്വിസ് & റാങ്ക് ലിസ്റ്റ്"
        : "Instant Student Quiz & Ranklist",
      desc: isMl
        ? "250+ വിദ്യാർത്ഥികൾക്കായി ലൈവ് റാങ്ക് ലിസ്റ്റും OMR സ്കാനും"
        : "Shareable /quiz link for 250+ students & OMR scan",
    },
    {
      icon: Printer,
      accent: "text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/25",
      title: isMl ? "വൈറ്റ്-ലേബൽ A4 PDF" : "White-Label A4 PDF",
      desc: isMl
        ? "നിങ്ങളുടെ ഇൻസ്റ്റിറ്റ്യൂട്ട് ലോഗോ, ആൻസർ കീ, OMR ഷീറ്റ്"
        : "Your academy logo, answer key & matching OMR sheet",
    },
  ];

  const whatsAppHelpUrl = buildSupportWhatsAppUrl(locale);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-[#0F172A] dark:bg-slate-950 dark:text-slate-100">
      {/* Minimal Distraction-Free Top Bar (Logo + EN/Malayalam + Liquid Theme Toggle) */}
      <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/register" className="flex items-center gap-3">
            <div className="h-11 w-11 sm:h-12 sm:w-12 shrink-0 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-sm dark:border-slate-700">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/parikshapro-logo.jpg"
                alt="ParikshaPro"
                className="h-full w-full object-contain brightness-105 contrast-105"
              />
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight text-[#0F172A] dark:text-slate-100">
                ParikshaPro
              </span>
              <span className="hidden text-[10px] font-medium tracking-wide text-slate-500 uppercase dark:text-slate-100 sm:block">
                RankMaker Engine
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800"
              role="group"
              aria-label="Interface Language"
            >
              <button
                type="button"
                onClick={() => setLocale("en")}
                className={`min-h-[32px] rounded px-2.5 py-1 transition ${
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
                className={`min-h-[32px] rounded px-2.5 py-1 transition ${
                  locale === "ml"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
                }`}
              >
                മലയാളം
              </button>
            </div>
            <LiquidThemeToggle />
          </div>
        </div>
      </header>

      {/* Responsive Split-Screen Onboarding Container */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 min-h-[calc(100vh-4rem)] items-start justify-center px-4 pt-6 pb-8 sm:px-6 lg:items-center lg:py-10">
        <div className="grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-12">
          {/* Left Panel: Dark Branded ParikshaPro Showcase */}
          <section className="relative flex flex-col justify-between bg-[#0F172A] p-6 text-white sm:p-8 lg:col-span-5 lg:p-9">
            <div className="space-y-6">
              {/* Brand Lockup — Big, Bright, Unclipped Logo Card */}
              <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center lg:flex-col lg:items-start">
                <div className="h-24 w-24 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-2xl bg-white p-3 shadow-lg shadow-blue-500/20">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/parikshapro-logo.jpg"
                    alt="ParikshaPro"
                    className="h-full w-full object-contain brightness-105 contrast-105"
                  />
                </div>
                <div>
                  <p className="text-lg font-bold tracking-tight text-white">
                    ParikshaPro
                  </p>
                  <p className="text-[11px] font-semibold tracking-wider text-[#F59E0B] uppercase">
                    RankMaker Exam Engine
                  </p>
                </div>
              </div>

              {/* Concise Headline */}
              <div className="space-y-2">
                <h1 className="text-xl font-bold leading-snug tracking-tight text-white sm:text-2xl">
                  {isMl
                    ? "മിനിറ്റുകൾക്കുള്ളിൽ AI ചോദ്യപേപ്പറുകളും OMR പരീക്ഷകളും തയ്യാറാക്കൂ"
                    : "Create AI Question Papers & OMR Exams in Minutes"}
                </h1>
                <p className="text-xs leading-relaxed text-slate-300">
                  {isMl
                    ? "കേരളത്തിലെ കോച്ചിംഗ് സെന്ററുകൾക്കും ട്യൂഷൻ അക്കാദമികൾക്കും വേണ്ടി നിർമ്മിച്ച സമ്പൂർണ്ണ പരീക്ഷാ പ്ലാറ്റ്‌ഫോം."
                    : "Built for Kerala coaching centers, tuition academies, and entrance institutes."}
                </p>
              </div>

              {/* 4 Compact Feature Highlights */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
                {highlights.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2.5"
                    >
                      <div
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${item.accent}`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-200">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 hidden items-center justify-between border-t border-slate-800 pt-4 text-[11px] text-slate-200 lg:flex">
              <span>
                {isMl
                  ? "3 ദിവസത്തെ സൗജന്യ ട്രയൽ"
                  : "3-Day Free Trial • 5 Papers Included"}
              </span>
              <span className="font-semibold text-[#F59E0B]">
                PP-YYYY-XXXX
              </span>
            </div>
          </section>

          {/* Right Panel: Onboarding & License Activation Form Card */}
          <section className="flex flex-col justify-center p-5 sm:p-8 lg:col-span-7 lg:p-10 dark:bg-slate-900">
            <div className="mx-auto w-full max-w-md space-y-5">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-slate-100 sm:text-xl">
                  {isMl
                    ? "നിങ്ങളുടെ കോച്ചിംഗ് സെന്റർ തുടങ്ങൂ"
                    : "Get Started with Your Academy"}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-100">
                  {isMl
                    ? "3 ദിവസത്തെ സൗജന്യ ട്രയൽ ആരംഭിക്കുക അല്ലെങ്കിൽ ലൈസൻസ് കീ ആക്ടിവേറ്റ് ചെയ്യുക."
                    : "Start a 3-day free trial or activate an existing license key."}
                </p>
              </div>

              {/* Mode Tabs */}
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setTab("trial");
                    setErrorMsg("");
                    setSuccessMsg("");
                  }}
                  className={`min-h-[44px] rounded-md px-3 py-2 text-xs font-semibold transition ${
                    tab === "trial"
                      ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                      : "text-slate-600 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
                  }`}
                >
                  {isMl ? "3-ദിവസ സൗജന്യ ട്രയൽ" : "Start 3-Day Free Trial"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab("activate");
                    setErrorMsg("");
                    setSuccessMsg("");
                  }}
                  className={`min-h-[44px] rounded-md px-3 py-2 text-xs font-semibold transition ${
                    tab === "activate"
                      ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                      : "text-slate-600 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
                  }`}
                >
                  {isMl ? "ലൈസൻസ് കീ ആക്ടിവേറ്റ്" : "Activate License Key"}
                </button>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg ? (
                <div className="space-y-4 rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                  <div>
                    <h3 className="text-sm font-bold text-emerald-950">
                      {successMsg}
                    </h3>
                    <p className="mt-1 text-xs text-emerald-800">
                      {isMl
                        ? "നിങ്ങളുടെ വൈറ്റ്-ലേബൽ ഇൻസ്റ്റിറ്റ്യൂട്ട് വർക്ക്‌സ്‌പെയ്‌സ് സജീവമാണ്."
                        : "Your white-label institute workspace is now unlocked and active."}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                    <button
                      type="button"
                      onClick={() => router.push("/create")}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      {isMl ? "ആദ്യ പേപ്പർ തയ്യാറാക്കുക" : "Create First Paper"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <Link
                      href="/"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                    >
                      {isMl ? "ഡാഷ്‌ബോർഡിലേക്ക് പോകുക" : "Go to Overview"}
                    </Link>
                  </div>
                </div>
              ) : tab === "trial" ? (
                <form
                  onSubmit={(e) => void handleStartTrial(e)}
                  className="space-y-3.5"
                >
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      {isMl ? "സ്ഥാപനത്തിന്റെ പേര് *" : "Institute Name *"}
                    </label>
                    <div className="relative">
                      <Building2 className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={trialName}
                        onChange={(e) => setTrialName(e.target.value)}
                        placeholder="e.g., Malabar PSC & Tuition Academy"
                        className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-[#2563EB]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      {isMl ? "ഉടമയുടെ ഇമെയിൽ *" : "Owner Email *"}
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={trialEmail}
                        onChange={(e) => setTrialEmail(e.target.value)}
                        placeholder="director@academy.in"
                        className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-[#2563EB]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      {isMl
                        ? "WhatsApp / ഫോൺ നമ്പർ *"
                        : "WhatsApp / Phone Number *"}
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="tel"
                        required
                        value={trialPhone}
                        onChange={(e) => setTrialPhone(e.target.value)}
                        placeholder="+91 98470 12345"
                        className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-[#2563EB]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      {isMl ? "പ്ലാൻ തിരഞ്ഞെടുക്കുക" : "Plan Requested"}
                    </label>
                    <select
                      value={planRequested}
                      onChange={(e) =>
                        setPlanRequested(e.target.value as SubscriptionPlan)
                      }
                      className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm font-medium text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-[#2563EB]"
                    >
                      <option value="trial">
                        3-Day Free Trial (Instant Access)
                      </option>
                      <option value="monthly">
                        Monthly Pro Plan (₹1,500 / mo)
                      </option>
                      <option value="annual">
                        Annual Pro Plan (₹12,000 / yr)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      {isMl
                        ? "നിങ്ങളുടെ കോഴ്‌സ് പായ്ക്ക് തിരഞ്ഞെടുക്കുക"
                        : "Institute Courses Taught"}
                    </label>
                    <select
                      value={selectedPackId}
                      onChange={(e) => setSelectedPackId(e.target.value)}
                      className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm font-medium text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-[#2563EB]"
                    >
                      {COURSE_QUICK_PACKS.map((pack) => (
                        <option key={pack.id} value={pack.id}>
                          {pack.label} ({pack.examIds.length} presets)
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={trialLoading}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#0F172A] px-4 py-3 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                  >
                    <ShieldCheck className="h-4 w-4 text-[#F59E0B]" />
                    {trialLoading
                      ? isMl
                        ? "സമർപ്പിക്കുന്നു..."
                        : "Submitting..."
                      : planRequested === "trial"
                      ? isMl
                        ? "3-ദിവസ സൗജന്യ ട്രയൽ തുടങ്ങുക"
                        : "Start 3-Day Free Trial"
                      : isMl
                      ? "രജിസ്ട്രേഷൻ അഭ്യർത്ഥന അയയ്ക്കുക"
                      : "Submit Registration Request"}
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={(e) => void handleActivateKey(e)}
                  className="space-y-3.5"
                >
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      {isMl
                        ? "ലൈസൻസ് കീ നൽകുക *"
                        : "Have a License Key? Enter Serial Number *"}
                    </label>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={licenseKey}
                        onChange={(e) =>
                          setLicenseKey(e.target.value.toUpperCase())
                        }
                        placeholder="PP-2026-84K9"
                        className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 font-mono text-base sm:text-sm uppercase text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      {isMl ? "രജിസ്റ്റർ ചെയ്ത ഇമെയിൽ *" : "Registered Email *"}
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={activateEmail}
                        onChange={(e) => setActivateEmail(e.target.value)}
                        placeholder="owner@academy.in"
                        className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-100">
                        {isMl
                          ? "സ്ഥാപനത്തിന്റെ പേര് (ഐച്ഛികം)"
                          : "Institute Name (Optional)"}
                      </label>
                      <input
                        type="text"
                        value={activateName}
                        onChange={(e) => setActivateName(e.target.value)}
                        placeholder="Override institute name"
                        className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-100">
                        {isMl ? "ഫോൺ (ഐച്ഛികം)" : "Phone (Optional)"}
                      </label>
                      <input
                        type="tel"
                        value={activatePhone}
                        onChange={(e) => setActivatePhone(e.target.value)}
                        placeholder="+91 98470 00000"
                        className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={activateLoading}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#2563EB] px-4 py-3 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    <KeyRound className="h-4 w-4" />
                    {activateLoading
                      ? isMl
                        ? "ആക്ടിവേറ്റ് ചെയ്യുന്നു..."
                        : "Activating..."
                      : isMl
                      ? "ലൈസൻസ് കീ ആക്ടിവേറ്റ് ചെയ്യുക"
                      : "Activate License Key"}
                  </button>
                </form>
              )}

              {/* Subtle WhatsApp Help Link & About ParikshaPro Link below submit button */}
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 pt-1 text-center">
                <a
                  href={whatsAppHelpUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-emerald-700 dark:text-slate-100 dark:hover:text-emerald-400"
                >
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                  <span>
                    {isMl
                      ? "സഹായം ആവശ്യമുണ്ടോ? WhatsApp-ൽ ചാറ്റ് ചെയ്യുക"
                      : "Need help? Chat on WhatsApp"}
                  </span>
                </a>
                <span
                  aria-hidden="true"
                  className="text-xs text-slate-300 dark:text-slate-600"
                >
                  •
                </span>
                <button
                  type="button"
                  onClick={() => setAboutOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-[#2563EB] dark:text-slate-100 dark:hover:text-sky-300"
                >
                  <Info className="h-3.5 w-3.5 text-[#2563EB] dark:text-sky-300" />
                  <span>
                    {isMl ? "ParikshaPro-യെ കുറിച്ച്" : "About ParikshaPro"}
                  </span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Lightweight Bilingual About ParikshaPro Modal */}
      {aboutOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="about-parikshapro-title"
          onClick={() => setAboutOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#0F172A] px-5 py-4 text-white dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white p-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/parikshapro-logo.jpg"
                    alt="ParikshaPro"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div>
                  <h3
                    id="about-parikshapro-title"
                    className="text-sm font-bold tracking-tight text-white"
                  >
                    {isMl ? "ParikshaPro-യെ കുറിച്ച്" : "About ParikshaPro"}
                  </h3>
                  <p className="text-[11px] font-medium text-[#F59E0B]">
                    {isMl
                      ? "കേരളത്തിലെ കോച്ചിംഗ് സെന്ററുകൾക്കായുള്ള RankMaker എഞ്ചിൻ"
                      : "The RankMaker Exam Engine for Coaching Centers"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAboutOpen(false)}
                aria-label={isMl ? "അടയ്ക്കുക" : "Close modal"}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5 text-xs leading-relaxed text-slate-600 dark:text-slate-200">
              {/* About Us */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-slate-800 dark:bg-slate-800/70">
                <div className="mb-1.5 flex items-center gap-2">
                  <Info className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-sky-300" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] dark:text-white">
                    {isMl ? "ഞങ്ങളെ കുറിച്ച്" : "About Us"}
                  </h4>
                </div>
                <p className="font-malayalam">
                  {isMl
                    ? "കേരളത്തിലെ PSC കോച്ചിംഗ് സെന്ററുകൾ, ട്യൂഷൻ അക്കാദമികൾ, എൻട്രൻസ് ഇൻസ്റ്റിറ്റ്യൂട്ടുകൾ എന്നിവയ്ക്കായി പ്രത്യേകം രൂപകൽപ്പന ചെയ്ത സമ്പൂർണ്ണ പരീക്ഷാ നിർമ്മാണ പ്ലാറ്റ്‌ഫോമാണ് ParikshaPro. പാഠപുസ്തക പേജുകൾ, നോട്ട്‌സ്, സിലബസ് വിഷയങ്ങൾ എന്നിവയിൽ നിന്ന് നിമിഷങ്ങൾക്കകം നിങ്ങളുടെ സ്ഥാപനത്തിന്റെ സ്വന്തം പേരും ലോഗോയും ഉൾപ്പെടുന്ന A4 ചോദ്യപേപ്പറുകളും OMR ഷീറ്റുകളും ഓൺലൈൻ മോക്ക് ടെസ്റ്റുകളും തയ്യാറാക്കാം."
                    : "ParikshaPro is an end-to-end exam authoring and assessment platform built specifically for Kerala PSC coaching centers, tuition academies, and entrance institutes. From textbook cutouts, handwritten notes, or syllabus topics, teachers can generate white-label A4 question papers, matching OMR sheets, and mobile mock tests in Malayalam, English, Tamil, and Bilingual formats."}
                </p>
              </div>

              {/* Vision */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-slate-800 dark:bg-slate-800/70">
                <div className="mb-1.5 flex items-center gap-2">
                  <Eye className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] dark:text-white">
                    {isMl ? "ഞങ്ങളുടെ കാഴ്ചപ്പാട് (Vision)" : "Our Vision"}
                  </h4>
                </div>
                <p className="font-malayalam">
                  {isMl
                    ? "എല്ലാ പ്രാദേശിക ട്യൂഷൻ സെന്ററുകളെയും കോച്ചിംഗ് അക്കാദമികളെയും സ്വന്തം ബ്രാൻഡ് ഐഡന്റിറ്റിയിൽ തന്നെ ആധുനികവും കൃത്യവുമായ പരീക്ഷാ സാങ്കേതികവിദ്യ ഉപയോഗിച്ച് ശാക്തീകരിക്കുക എന്നതാണ് ഞങ്ങളുടെ കാഴ്ചപ്പാട്."
                    : "To empower every neighborhood tuition center and regional coaching academy with modern, accessible exam technology—helping educators deliver competitive, rank-oriented training under their own trusted institute brand."}
                </p>
              </div>

              {/* Aim / Mission */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-slate-800 dark:bg-slate-800/70">
                <div className="mb-1.5 flex items-center gap-2">
                  <Target className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] dark:text-white">
                    {isMl
                      ? "ലക്ഷ്യവും ദൗത്യവും (Aim & Mission)"
                      : "Aim & Mission"}
                  </h4>
                </div>
                <p className="font-malayalam">
                  {isMl
                    ? "അധ്യാപകരുടെ മണിക്കൂറുകൾ നീളുന്ന ടൈപ്പിംഗും പേപ്പർ സെറ്റിംഗും ലളിതമാക്കുകയും, വിദ്യാർത്ഥികൾക്ക് വേഗത്തിലുള്ള ഓൺലൈൻ മോക്ക് ടെസ്റ്റുകളും OMR മൂല്യനിർണ്ണയവും സുതാര്യമായ റാങ്ക് ലിസ്റ്റുകളും ഉറപ്പാക്കുകയുമാണ് ഞങ്ങളുടെ ദൗത്യം."
                    : "Our mission is to eliminate hours of manual typing and formatting for teachers while giving students fast mobile mock tests, instant OMR grading, and transparent rank lists that drive measurable exam readiness."}
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end border-t border-[#E2E8F0] bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setAboutOpen(false)}
                className="min-h-[40px] rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
              >
                {isMl ? "അടയ്ക്കുക" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-100">
          Loading onboarding...
        </div>
      }
    >
      <RegisterContent />
    </Suspense>
  );
}
