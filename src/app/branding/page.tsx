"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, FileText, GraduationCap } from "lucide-react";
import AppShell from "@/components/AppShell";
import BrandingForm from "@/components/BrandingForm";

export default function BrandingPage() {
  return (
    <AppShell pageTitle="Branding">
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A] dark:text-slate-100">
              Institute Branding &amp; Theme Color
            </h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-100">
              Upload your logo to auto-extract its primary brand color or choose
              a custom color for A4 PDF headers, borders, and question badges.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/paper"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
            >
              <FileText className="h-4 w-4 text-slate-500 dark:text-slate-100" />
              Open A4 Paper
            </Link>
            <Link
              href="/quiz"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              <GraduationCap className="h-4 w-4" />
              Open Mock Test
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <BrandingForm />
        </div>
      </div>
    </AppShell>
  );
}
