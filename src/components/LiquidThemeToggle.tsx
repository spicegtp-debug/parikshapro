"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";
import { useThemeMode } from "@/lib/theme";

export default function LiquidThemeToggle() {
  const [theme, setTheme, mounted] = useThemeMode();
  const isDark = mounted && theme === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? "Switch to Light mode" : "Switch to Dark mode"}
      title={isDark ? "Dark mode active — click for Light" : "Light mode active — click for Dark"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={`group relative inline-flex h-9 w-[108px] shrink-0 cursor-pointer items-center rounded-full p-1 backdrop-blur-md transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/60 ${
        isDark
          ? "border border-white/15 bg-slate-800/75 shadow-[inset_0_1px_4px_rgba(0,0,0,0.55),0_2px_14px_rgba(56,189,248,0.2)]"
          : "border border-slate-200/90 bg-slate-100/85 shadow-[inset_0_1px_3px_rgba(15,23,42,0.08),0_2px_10px_rgba(15,23,42,0.06)]"
      }`}
    >
      {/* Ambient inactive track hints */}
      <span
        aria-hidden="true"
        className="pointer-events-none flex w-full items-center justify-between px-2"
      >
        <Sun
          className={`h-3.5 w-3.5 transition-opacity duration-300 ${
            isDark ? "text-slate-400/70 opacity-70" : "opacity-0"
          }`}
        />
        <Moon
          className={`h-3.5 w-3.5 transition-opacity duration-300 ${
            isDark ? "opacity-0" : "text-slate-400/75 opacity-75"
          }`}
        />
      </span>

      {/* Translucent Frosted-Glass Sliding Knob */}
      <span
        className={`absolute left-1 top-1 flex h-7 w-[66px] items-center justify-center gap-1 rounded-full backdrop-blur-md transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          isDark
            ? "translate-x-[32px] border border-sky-300/35 bg-slate-900/75 text-sky-200 shadow-[0_2px_12px_rgba(56,189,248,0.3),inset_0_1px_1px_rgba(255,255,255,0.22)]"
            : "translate-x-0 border border-white/95 bg-white/85 text-slate-900 shadow-[0_2px_8px_rgba(15,23,42,0.12),inset_0_1px_1px_rgba(255,255,255,0.95)]"
        }`}
      >
        {isDark ? (
          <>
            <Moon className="h-3.5 w-3.5 text-sky-300 drop-shadow-[0_0_6px_rgba(125,211,252,0.95)]" />
            <span className="text-[11px] font-semibold tracking-tight text-slate-100">
              Dark
            </span>
          </>
        ) : (
          <>
            <Sun className="h-3.5 w-3.5 text-amber-500" />
            <span className="text-[11px] font-semibold tracking-tight text-slate-800">
              Light
            </span>
          </>
        )}
      </span>
    </button>
  );
}
