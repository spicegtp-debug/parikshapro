import React from "react";

export default function Footer() {
  return (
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
            <strong className="font-semibold text-[#0F172A]">ParikshaPro</strong>
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span>Kerala PSC &amp; SCERT</span>
          <span>•</span>
          <span>A4 Print &amp; OMR</span>
        </div>
      </div>
    </footer>
  );
}
