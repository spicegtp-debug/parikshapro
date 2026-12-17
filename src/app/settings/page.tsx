"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  FileText,
  GraduationCap,
  Languages,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import BrandingForm from "@/components/BrandingForm";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";

export default function SettingsPage() {
  const [locale, setLocale] = useUiLocale();
  const t = UI_STRINGS[locale].settings;

  return (
    <AppShell pageTitle={t.title}>
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
              {t.title}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">{t.subtitle}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/paper"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
            >
              <FileText className="h-4 w-4 text-slate-500" />
              {t.previewPaper}
            </Link>
            <Link
              href="/quiz"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <GraduationCap className="h-4 w-4" />
              {t.previewQuiz}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* UI Language Switcher Card */}
        <div className="flex flex-col justify-between gap-4 rounded-lg border border-[#E2E8F0] bg-white p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-slate-600">
              <Languages className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {t.uiLangTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">{t.uiLangDesc}</p>
            </div>
          </div>
          <div className="inline-flex shrink-0 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              onClick={() => setLocale("en")}
              className={`rounded px-3.5 py-1.5 text-xs font-medium transition ${
                locale === "en"
                  ? "bg-[#0F172A] text-white"
                  : "text-slate-600 hover:text-[#0F172A]"
              }`}
            >
              English (EN)
            </button>
            <button
              type="button"
              onClick={() => setLocale("ml")}
              className={`rounded px-3.5 py-1.5 text-xs font-medium transition ${
                locale === "ml"
                  ? "bg-[#0F172A] text-white"
                  : "text-slate-600 hover:text-[#0F172A]"
              }`}
            >
              മലയാളം (ML)
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
          <BrandingForm />
        </div>
      </div>
    </AppShell>
  );
}
