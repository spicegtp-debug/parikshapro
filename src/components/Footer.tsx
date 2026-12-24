"use client";

import React, { useState } from "react";
import { LifeBuoy } from "lucide-react";
import SupportModal from "@/components/SupportModal";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";

export default function Footer({
  showSupport = false,
}: {
  showSupport?: boolean;
}) {
  const [supportOpen, setSupportOpen] = useState(false);
  const [locale] = useUiLocale();
  const tCommon = UI_STRINGS[locale].common;

  return (
    <>
      <footer className="no-print mt-auto border-t border-[#E5E7F5] bg-white/90 py-3.5 dark:border-indigo-950/70 dark:bg-[#171B36]/90">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-slate-600 dark:text-slate-200 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/parikshapro-logo.jpg"
              alt="ParikshaPro"
              className="h-5 w-5 rounded bg-white object-contain p-0.5"
            />
            <span className="font-malayalam">
              {tCommon.poweredBy}{" "}
              <strong className="font-semibold text-indigo-700 dark:text-indigo-300">
                ParikshaPro
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-300">
            <span>PSC · Tuition · NEET · JEE</span>
            <span>•</span>
            <span>A4 Print &amp; OMR</span>
            {showSupport && (
              <>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => setSupportOpen(true)}
                  className="font-malayalam inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                >
                  <LifeBuoy className="h-3.5 w-3.5" />
                  {tCommon.needHelp}
                </button>
              </>
            )}
          </div>
        </div>
      </footer>

      {showSupport && (
        <SupportModal
          open={supportOpen}
          onClose={() => setSupportOpen(false)}
        />
      )}
    </>
  );
}
