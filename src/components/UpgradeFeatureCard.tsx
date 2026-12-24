"use client";

import React from "react";
import Link from "next/link";
import { Lock, MessageCircle, Sparkles } from "lucide-react";
import { FEATURE_FLAG_META } from "@/lib/plan-entitlements";
import { FeatureFlagKey, Institute } from "@/types/schema";

interface UpgradeFeatureCardProps {
  feature: FeatureFlagKey;
  institute: Institute;
  customReason?: string;
}

export default function UpgradeFeatureCard({
  feature,
  institute,
  customReason,
}: UpgradeFeatureCardProps) {
  const meta = FEATURE_FLAG_META[feature];
  const waText = `Hi, I would like to unlock "${meta.label}" for ${institute.instituteName} on ParikshaPro.`;
  const waUrl = `https://wa.me/919744311855?text=${encodeURIComponent(waText)}`;

  return (
    <div className="mx-auto max-w-xl rounded-xl border border-amber-300 bg-white p-6 text-center shadow-xs dark:border-amber-500/40 dark:bg-slate-900">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300">
        <Lock className="h-6 w-6" />
      </div>
      <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
        Upgrade to Unlock {meta.label}
      </h2>
      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
        {customReason || meta.upgradeHint}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          <MessageCircle className="h-4 w-4" />
          Request Upgrade on WhatsApp
        </a>
        <Link
          href="/settings?tab=billing"
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-slate-50 px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
          View Plan &amp; Billing
        </Link>
      </div>
    </div>
  );
}
