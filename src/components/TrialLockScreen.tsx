"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  KeyRound,
  LifeBuoy,
  Lock,
  MessageCircle,
  Receipt,
} from "lucide-react";
import OfflineInvoiceModal from "@/components/OfflineInvoiceModal";
import SupportModal from "@/components/SupportModal";
import { toInstituteTitleCase } from "@/lib/format";
import { activateLicenseKey } from "@/lib/licenses";
import { buildSupportWhatsAppUrl } from "@/lib/share";
import { TrialStatusResult } from "@/lib/trial";
import { useUiLocale } from "@/lib/ui-i18n";
import { Institute } from "@/types/schema";

interface TrialLockScreenProps {
  institute: Institute;
  trialStatus: TrialStatusResult;
}

export default function TrialLockScreen({
  institute,
  trialStatus,
}: TrialLockScreenProps) {
  const [locale] = useUiLocale();
  const [mounted, setMounted] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [licenseKey, setLicenseKey] = useState("");
  const [activateEmail, setActivateEmail] = useState(
    institute.email || trialStatus.email || ""
  );
  const [activating, setActivating] = useState(false);
  const [keyError, setKeyError] = useState("");

  useEffect(() => {
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!mounted) return null;

  const instituteName = toInstituteTitleCase(institute.instituteName);
  const email = trialStatus.email || institute.email || "director@kannurpsc.in";

  const handleActivateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError("");
    setActivating(true);
    try {
      const res = await activateLicenseKey({
        licenseKey,
        email: activateEmail || email,
        instituteName: institute.instituteName,
        phone: institute.phone,
      });
      if (!res.ok) {
        setKeyError(res.message);
      }
    } finally {
      setActivating(false);
    }
  };

  return (
    <>
      <div className="no-print fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#F8FAFC]/95 p-4 backdrop-blur-xs dark:bg-slate-950/95">
        <div className="my-auto w-full max-w-lg rounded-lg border border-[#E2E8F0] bg-white p-6 sm:p-8 dark:border-slate-700 dark:bg-slate-900">
          {/* Centered Brand Logo */}
          <div className="flex flex-col items-center text-center">
            <div className="h-14 w-14 overflow-hidden rounded-lg bg-white mb-3 p-0.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/parikshapro-logo.jpg"
                alt="ParikshaPro"
                className="h-full w-full object-cover scale-[1.85] translate-y-[10%] mix-blend-multiply"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 mb-3 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
              <Lock className="h-3 w-3" />
              TRIAL LIMIT REACHED • {trialStatus.papersUsed}/
              {trialStatus.papersLimit} PAPERS
            </div>

            <h2 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-white">
              Your 3-Day Free Trial Has Ended
            </h2>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-100">
              {instituteName} • <span className="font-mono">{email}</span>
            </p>
            {trialStatus.reason && (
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-100">{trialStatus.reason}</p>
            )}
          </div>

          {/* Crisp Summary of Locked Features */}
          <div className="mt-5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-slate-700 dark:bg-slate-800">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2.5 dark:text-slate-100">
              Unlock Full Academy Access
            </p>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-100">
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-sky-300" />
                Unlimited question paper generation (PSC, SCERT, Central, TNPSC)
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-sky-300" />
                White-label A4 PDF &amp; 1-page printable OMR sheets
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-sky-300" />
                Live student mock tests (250–500 students/exam) &amp; CSV ranks
              </li>
            </ul>
          </div>

          {/* Primary Actions */}
          <div className="mt-6 space-y-2.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Link
                href="/settings?tab=billing"
                className="inline-flex items-center justify-center rounded-md bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                Subscribe Monthly (₹1,500/mo)
              </Link>
              <Link
                href="/settings?tab=billing"
                className="inline-flex items-center justify-center rounded-md bg-[#F59E0B] px-4 py-2.5 text-xs font-bold text-[#0F172A] transition hover:bg-amber-400"
              >
                Upgrade Annual (₹12,000/yr)
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setInvoiceOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-[#E2E8F0] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <Receipt className="h-4 w-4 text-slate-500 dark:text-slate-100" />
              Pay via UPI / Request Activation
            </button>
          </div>

          {/* Inline License Key Activation */}
          <form
            onSubmit={(e) => void handleActivateKey(e)}
            className="mt-5 space-y-2.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-slate-700 dark:bg-slate-800"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] dark:text-white">
                <KeyRound className="h-3.5 w-3.5 text-[#2563EB] dark:text-sky-300" />
                Have a License Key? Activate Now
              </span>
              <Link
                href="/register"
                className="text-[11px] font-medium text-[#2563EB] hover:underline dark:text-sky-300"
              >
                New Institute →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                placeholder="PP-2026-84K9"
                className="min-h-[42px] w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-base sm:text-xs uppercase text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
              />
              <input
                type="email"
                required
                value={activateEmail}
                onChange={(e) => setActivateEmail(e.target.value)}
                placeholder="Registered Email"
                className="min-h-[42px] w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
              />
            </div>
            {keyError && (
              <div className="flex items-start gap-1.5 text-[11px] text-red-700 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{keyError}</span>
              </div>
            )}
            <button
              type="submit"
              disabled={activating}
              className="min-h-[42px] w-full rounded-md bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-blue-700"
            >
              {activating ? "Activating Key..." : "Activate License Key"}
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3 text-[11px] text-slate-400 dark:border-slate-700 dark:text-slate-100">
            <span>Device ID: {trialStatus.deviceFingerprint}</span>
            <div className="flex items-center gap-3">
              <a
                href={buildSupportWhatsAppUrl(locale)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-300"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp Support
              </a>
              <button
                type="button"
                onClick={() => setSupportOpen(true)}
                className="inline-flex items-center gap-1 font-medium text-[#2563EB] hover:underline"
              >
                <LifeBuoy className="h-3.5 w-3.5" />
                Help / Support
              </button>
            </div>
          </div>
        </div>
      </div>

      <OfflineInvoiceModal
        open={invoiceOpen}
        onClose={() => setInvoiceOpen(false)}
        instituteName={institute.instituteName}
      />
      <SupportModal
        open={supportOpen}
        onClose={() => setSupportOpen(false)}
      />
    </>
  );
}
