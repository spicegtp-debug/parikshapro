"use client";

import React from "react";
import { X, Building2 } from "lucide-react";
import BrandingForm from "@/components/BrandingForm";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";

interface BrandingModalProps {
  open: boolean;
  onClose: () => void;
}

export default function BrandingModal({ open, onClose }: BrandingModalProps) {
  const [locale] = useUiLocale();
  const t = UI_STRINGS[locale].settings;

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F1226]/50 p-4">
      <div className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E5E7F5] bg-white dark:border-[#2A305C] dark:bg-[#171B36]">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E5E7F5] bg-white px-6 py-4 dark:border-[#2A305C] dark:bg-[#171B36]">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] p-2 text-indigo-700 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-indigo-300">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1E2240] dark:text-white">
                {t.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-200">
                {t.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-900 dark:text-slate-100 dark:hover:bg-white/10 dark:hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          <BrandingForm compact onSaved={onClose} />
        </div>
      </div>
    </div>
  );
}
