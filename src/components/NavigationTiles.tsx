"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  Building2,
  FilePlus,
  FileText,
  Grid,
  Timer,
} from "lucide-react";
import { UI_STRINGS, UiLocale } from "@/lib/ui-i18n";

export default function NavigationTiles({
  lang = "en",
}: {
  lang?: UiLocale;
}) {
  const t = UI_STRINGS[lang].nav;

  const tiles = [
    {
      label: t.createPaper,
      href: "/create",
      icon: FilePlus,
      bg: "bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-700 hover:from-violet-700 hover:to-indigo-800 dark:from-violet-600 dark:to-indigo-800",
    },
    {
      label: t.printablePapers,
      href: "/paper",
      icon: FileText,
      bg: "bg-gradient-to-br from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 dark:from-emerald-600 dark:to-teal-800",
    },
    {
      label: t.onlineTests,
      href: "/quiz?portal=1",
      icon: Timer,
      bg: "bg-gradient-to-br from-orange-600 via-amber-600 to-orange-700 hover:from-orange-700 hover:to-orange-800 dark:from-orange-600 dark:to-amber-700",
    },
    {
      label: t.omrSheets,
      href: "/omr-scan",
      icon: Grid,
      bg: "bg-gradient-to-br from-sky-600 to-blue-700 hover:from-sky-700 hover:to-blue-800 dark:from-sky-600 dark:to-blue-800",
    },
    {
      label: t.reports,
      href: "/control-tower",
      icon: Activity,
      bg: "bg-gradient-to-br from-rose-600 to-red-700 hover:from-rose-700 hover:to-red-800 dark:from-rose-600 dark:to-red-800",
    },
    {
      label: t.myCenter,
      href: "/settings",
      icon: Building2,
      bg: "bg-gradient-to-br from-indigo-800 via-slate-800 to-indigo-950 hover:from-indigo-900 hover:to-slate-950 dark:from-indigo-800 dark:to-slate-900",
    },
  ];

  return (
    <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {tiles.map((tile, idx) => {
        const Icon = tile.icon;
        return (
          <Link
            key={idx}
            href={tile.href}
            className={`group flex min-h-[84px] sm:min-h-[92px] flex-col items-center justify-center rounded-2xl px-3 py-3 text-center text-white shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md ${tile.bg}`}
          >
            <Icon className="mb-1.5 h-6 w-6 stroke-[1.85] text-white transition-transform group-hover:scale-110" />
            <span
              className={`text-xs font-semibold leading-tight text-white ${
                lang === "ml" ? "font-malayalam" : "tracking-tight"
              }`}
            >
              {tile.label}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
