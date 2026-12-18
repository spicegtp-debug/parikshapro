"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { submitAdminRequest } from "@/lib/admin-requests";
import {
  activateLicenseKey,
  registerFreeTrialInstitute,
} from "@/lib/licenses";
import { SubscriptionPlan } from "@/types/schema";

function RegisterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [tab, setTab] = useState<"trial" | "activate">("trial");

  // Trial / Registration form state
  const [trialName, setTrialName] = useState("");
  const [trialEmail, setTrialEmail] = useState("");
  const [trialPhone, setTrialPhone] = useState("");
  const [planRequested, setPlanRequested] = useState<SubscriptionPlan>("trial");
  const [trialLoading, setTrialLoading] = useState(false);

  // License activation state
  const [licenseKey, setLicenseKey] = useState("");
  const [activateEmail, setActivateEmail] = useState("");
  const [activateName, setActivateName] = useState("");
  const [activatePhone, setActivatePhone] = useState("");
  const [activateLoading, setActivateLoading] = useState(false);

  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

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
        const res = await registerFreeTrialInstitute({
          instituteName: trialName,
          email: trialEmail,
          phone: trialPhone,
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
      const res = await activateLicenseKey({
        licenseKey,
        email: activateEmail,
        instituteName: activateName,
        phone: activatePhone,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setSuccessMsg(res.message);
    } finally {
      setActivateLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-8 sm:px-6">
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 sm:p-8 space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 h-12 w-12 overflow-hidden bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/parikshapro-logo.jpg"
              alt="ParikshaPro"
              className="h-full w-full object-cover scale-[1.85] translate-y-[10%] mix-blend-multiply"
            />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">
            Register Your Coaching Center
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Start a 3-Day Free Trial (5 papers included) or activate an existing{" "}
            <code className="font-mono">PP-YYYY-XXXX</code> license key.
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1">
          <button
            type="button"
            onClick={() => {
              setTab("trial");
              setErrorMsg("");
              setSuccessMsg("");
            }}
            className={`min-h-[44px] rounded-md px-3 py-2 text-xs font-semibold transition ${
              tab === "trial"
                ? "bg-[#0F172A] text-white"
                : "text-slate-600 hover:text-[#0F172A]"
            }`}
          >
            Start 3-Day Free Trial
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
                ? "bg-[#0F172A] text-white"
                : "text-slate-600 hover:text-[#0F172A]"
            }`}
          >
            Activate License Key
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
              <h2 className="text-sm font-bold text-emerald-950">
                {successMsg}
              </h2>
              <p className="mt-1 text-xs text-emerald-800">
                Your white-label institute workspace is now unlocked and active.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={() => router.push("/create")}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Create First Paper
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
              >
                Go to Overview
              </Link>
            </div>
          </div>
        ) : tab === "trial" ? (
          <form onSubmit={(e) => void handleStartTrial(e)} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Institute Name *
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  required
                  value={trialName}
                  onChange={(e) => setTrialName(e.target.value)}
                  placeholder="e.g., Malabar PSC & Tuition Academy"
                  className="min-h-[44px] w-full rounded-md border border-slate-300 pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Owner Email *
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={trialEmail}
                  onChange={(e) => setTrialEmail(e.target.value)}
                  placeholder="director@academy.in"
                  className="min-h-[44px] w-full rounded-md border border-slate-300 pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                WhatsApp / Phone Number *
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="tel"
                  required
                  value={trialPhone}
                  onChange={(e) => setTrialPhone(e.target.value)}
                  placeholder="+91 98470 12345"
                  className="min-h-[44px] w-full rounded-md border border-slate-300 pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Plan Requested
              </label>
              <select
                value={planRequested}
                onChange={(e) =>
                  setPlanRequested(e.target.value as SubscriptionPlan)
                }
                className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm font-medium text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
              >
                <option value="trial">3-Day Free Trial (Instant Access)</option>
                <option value="monthly">Monthly Pro Plan (₹1,500 / mo)</option>
                <option value="annual">Annual Pro Plan (₹12,000 / yr)</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={trialLoading}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#0F172A] px-4 py-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4 text-[#F59E0B]" />
              {trialLoading
                ? "Submitting..."
                : planRequested === "trial"
                ? "Start 3-Day Free Trial"
                : "Submit Registration Request"}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleActivateKey(e)} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Have a License Key? Enter Serial Number *
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  required
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                  placeholder="PP-2026-84K9"
                  className="min-h-[44px] w-full rounded-md border border-slate-300 pl-9 pr-3.5 py-2.5 font-mono text-base sm:text-sm uppercase text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Registered Email *
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={activateEmail}
                  onChange={(e) => setActivateEmail(e.target.value)}
                  placeholder="owner@academy.in"
                  className="min-h-[44px] w-full rounded-md border border-slate-300 pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">
                  Institute Name (Optional)
                </label>
                <input
                  type="text"
                  value={activateName}
                  onChange={(e) => setActivateName(e.target.value)}
                  placeholder="Override institute name"
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">
                  Phone (Optional)
                </label>
                <input
                  type="tel"
                  value={activatePhone}
                  onChange={(e) => setActivatePhone(e.target.value)}
                  placeholder="+91 98470 00000"
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={activateLoading}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#2563EB] px-4 py-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {activateLoading ? "Activating..." : "Activate License Key"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <AppShell pageTitle="Register & Activate">
      <Suspense
        fallback={
          <div className="mx-auto max-w-xl px-4 py-16 text-center text-sm text-slate-500">
            Loading registration...
          </div>
        }
      >
        <RegisterContent />
      </Suspense>
    </AppShell>
  );
}
