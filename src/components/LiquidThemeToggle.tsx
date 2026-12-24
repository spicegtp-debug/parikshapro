"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";
import { useThemeMode } from "@/lib/theme";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";

export default function LiquidThemeToggle() {
  const [theme, setTheme, mounted] = useThemeMode();
  const [locale] = useUiLocale();
  const t = UI_STRINGS[locale].common;
  const isDark = mounted && theme === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? t.light : t.dark}
      title={isDark ? t.dark : t.light}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={`group relative inline-flex h-9 w-9 md:w-[118px] shrink-0 cursor-pointer items-center justify-center md:justify-start rounded-xl p-1 backdrop-blur-md transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60 ${
        isDark
          ? "border border-[#2A305C] bg-[#131730] shadow-[inset_0_1px_4px_rgba(0,0,0,0.5)]"
          : "border border-[#E5E7F5] bg-[#F5F7FF] shadow-[inset_0_1px_2px_rgba(79,70,229,0.06)]"
      }`}
    >
      {/* Mobile (< md): clean single icon button */}
      <span className="flex items-center justify-center md:hidden">
        {isDark ? (
          <Moon className="h-4 w-4 text-amber-300" />
        ) : (
          <Sun className="h-4 w-4 text-amber-500" />
        )}
      </span>

      {/* Tablet & Desktop (md+): sliding Light / Dark frosted pill */}
      <span
        aria-hidden="true"
        className="pointer-events-none hidden w-full items-center justify-between px-2 md:flex"
      >
        <Sun
          className={`h-3.5 w-3.5 transition-opacity duration-200 ${
            isDark ? "text-slate-300/80 opacity-80" : "opacity-0"
          }`}
        />
        <Moon
          className={`h-3.5 w-3.5 transition-opacity duration-200 ${
            isDark ? "opacity-0" : "text-indigo-500/80 opacity-85"
          }`}
        />
      </span>

      <span
        className={`absolute left-1 top-1 hidden h-7 w-[76px] items-center justify-center gap-1 rounded-lg backdrop-blur-md transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] md:flex ${
          isDark
            ? "translate-x-[34px] border border-indigo-400/35 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
            : "translate-x-0 border border-[#E5E7F5] bg-white text-[#1E2240] shadow-xs"
        }`}
      >
        {isDark ? (
          <>
            <Moon className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="font-malayalam truncate text-[11px] font-semibold text-white">
              {t.dark}
            </span>
          </>
        ) : (
          <>
            <Sun className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span className="font-malayalam truncate text-[11px] font-semibold text-[#1E2240]">
              {t.light}
            </span>
          </>
        )}
      </span>
    </button>
  );
}
