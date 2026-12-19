"use client";

import React from "react";
import { X, Building2 } from "lucide-react";
import BrandingForm from "@/components/BrandingForm";

interface BrandingModalProps {
  open: boolean;
  onClose: () => void;
}

export default function BrandingModal({ open, onClose }: BrandingModalProps) {
  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 p-4">
      <div className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2E8F0] bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                Institute Branding
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-100">
                Customize logo, institute details &amp; exam header
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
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
