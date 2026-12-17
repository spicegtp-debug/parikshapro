"use client";

import React from "react";
import Link from "next/link";
import {
  FilePlus,
  FileText,
  Timer,
  Grid,
  Trophy,
  ShieldCheck,
} from "lucide-react";

const TILES = [
  {
    title: "CREATE PAPER",
    titleMl: "ക്രിയേറ്റ് പേപ്പർ",
    href: "/create",
    icon: FilePlus,
    bg: "bg-[#2563EB] hover:bg-[#1D4ED8]",
    border: "border-l-4 border-[#F59E0B]",
  },
  {
    title: "QUESTION PAPERS",
    titleMl: "ക്വസ്റ്റ്യൻ പേപ്പറുകൾ",
    href: "/paper",
    icon: FileText,
    bg: "bg-[#059669] hover:bg-[#047857]",
    border: "border-l-4 border-emerald-400",
  },
  {
    title: "MOCK TESTS",
    titleMl: "മോക്ക് ടെസ്റ്റുകൾ",
    href: "/quiz",
    icon: Timer,
    bg: "bg-[#D97706] hover:bg-[#B45309]",
    border: "border-l-4 border-amber-300",
  },
  {
    title: "OMR SHEETS",
    titleMl: "ഒ.എം.ആർ ഷീറ്റുകൾ",
    href: "/paper?view=omr",
    icon: Grid,
    bg: "bg-[#4F46E5] hover:bg-[#4338CA]",
    border: "border-l-4 border-indigo-300",
  },
  {
    title: "RESULTS & RANKS",
    titleMl: "റാങ്ക് ലിസ്റ്റ്",
    href: "/results",
    icon: Trophy,
    bg: "bg-[#0D9488] hover:bg-[#0F766E]",
    border: "border-l-4 border-teal-300",
  },
  {
    title: "INSTITUTE BRANDING",
    titleMl: "ബ്രാൻഡിംഗ്",
    href: "/settings",
    icon: ShieldCheck,
    bg: "bg-[#0F172A] hover:bg-[#1E293B]",
    border: "border-l-4 border-slate-500",
  },
];

export default function NavigationTiles({
  lang = "en",
}: {
  lang?: "en" | "ml";
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 w-full">
      {TILES.map((tile, idx) => {
        const Icon = tile.icon;
        const primary = lang === "ml" ? tile.titleMl : tile.title;
        const secondary = lang === "ml" ? tile.title : tile.titleMl;
        return (
          <Link
            key={idx}
            href={tile.href}
            className={`flex flex-col items-center justify-center text-center p-6 text-white transition-all duration-150 rounded-lg aspect-[4/3] sm:aspect-square lg:aspect-auto lg:h-36 ${tile.bg} ${tile.border} shadow-sm group hover:scale-[1.02]`}
          >
            <Icon className="w-8 h-8 md:w-10 md:h-10 mb-3 stroke-[1.5] group-hover:scale-110 transition-transform" />
            <span
              className={`font-bold text-xs md:text-sm tracking-wide ${
                lang === "ml" ? "font-malayalam" : "uppercase"
              }`}
            >
              {primary}
            </span>
            <span
              className={`text-[10px] md:text-[11px] opacity-90 mt-1 font-light ${
                lang === "ml" ? "uppercase tracking-wide" : "font-malayalam"
              }`}
            >
              {secondary}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
