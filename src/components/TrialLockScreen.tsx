"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Lock, Receipt } from "lucide-react";
import OfflineInvoiceModal from "@/components/OfflineInvoiceModal";
import { toInstituteTitleCase } from "@/lib/format";
import { TrialStatusResult } from "@/lib/trial";
import { Institute } from "@/types/schema";

interface TrialLockScreenProps {
  institute: Institute;
  trialStatus: TrialStatusResult;
}

export default function TrialLockScreen({
  institute,
  trialStatus,
}: TrialLockScreenProps) {
  const [mounted, setMounted] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!mounted) return null;

  const instituteName = toInstituteTitleCase(institute.instituteName);
  const email = trialStatus.email || institute.email || "director@kannurpsc.in";

  return (
    <>
      <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#F8FAFC]/95 p-4 backdrop-blur-xs">
        <div className="w-full max-w-lg rounded-lg border border-[#E2E8F0] bg-white p-6 sm:p-8">
          {/* Centered Brand Logo */}
          <div className="flex flex-col items-center text-center">
            <div className="h-14 w-14 overflow-hidden bg-white mb-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/parikshapro-logo.jpg"
                alt="ParikshaPro"
                className="h-full w-full object-cover scale-[1.85] translate-y-[10%] mix-blend-multiply"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 mb-3">
              <Lock className="h-3 w-3" />
              TRIAL LIMIT REACHED • {trialStatus.papersUsed}/
              {trialStatus.papersLimit} PAPERS
            </div>

            <h2 className="text-xl font-bold tracking-tight text-[#0F172A]">
              Your 3-Day Free Trial Has Ended
            </h2>
            <p className="mt-1.5 text-xs text-slate-500">
              {instituteName} • <span className="font-mono">{email}</span>
            </p>
            {trialStatus.reason && (
              <p className="mt-2 text-xs text-slate-600">{trialStatus.reason}</p>
            )}
          </div>

          {/* Crisp Summary of Locked Features */}
          <div className="mt-5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
              Unlock Full Academy Access
            </p>
            <ul className="space-y-2 text-xs text-slate-700">
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
                Unlimited question paper generation (PSC, SCERT, Central, TNPSC)
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
                White-label A4 PDF &amp; 1-page printable OMR sheets
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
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
              className="flex w-full items-center justify-center gap-2 rounded-md border border-[#E2E8F0] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-50"
            >
              <Receipt className="h-4 w-4 text-slate-500" />
              Pay via UPI / Request Activation
            </button>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#E2E8F0] pt-3 text-[11px] text-slate-400">
            <span>Device ID: {trialStatus.deviceFingerprint}</span>
            <Link href="/admin" className="text-slate-500 hover:text-[#0F172A]">
              Owner Admin →
            </Link>
          </div>
        </div>
      </div>

      <OfflineInvoiceModal
        open={invoiceOpen}
        onClose={() => setInvoiceOpen(false)}
        instituteName={institute.instituteName}
      />
    </>
  );
}
