"use client";

import React, { useState } from "react";
import { LifeBuoy } from "lucide-react";
import SupportModal from "@/components/SupportModal";

export default function Footer({
  showSupport = false,
}: {
  showSupport?: boolean;
}) {
  const [supportOpen, setSupportOpen] = useState(false);

  return (
    <>
      <footer className="no-print mt-auto border-t border-[#E2E8F0] bg-white py-3.5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/parikshapro-logo.jpg"
              alt="ParikshaPro"
              className="h-5 w-5 object-cover scale-[1.7] mix-blend-multiply opacity-85"
            />
            <span>
              Powered by{" "}
              <strong className="font-semibold text-[#0F172A]">
                ParikshaPro
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span>Kerala PSC &amp; Tuition</span>
            <span>•</span>
            <span>A4 Print &amp; OMR</span>
            {showSupport && (
              <>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => setSupportOpen(true)}
                  className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:underline"
                >
                  <LifeBuoy className="h-3.5 w-3.5" />
                  Help / Support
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
