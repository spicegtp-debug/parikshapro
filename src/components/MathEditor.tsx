"use client";

import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Eye, EyeOff, FunctionSquare, Loader2 } from "lucide-react";
import MathText from "@/components/MathText";

// Lazy-load MathLive strictly on the client ONLY when the teacher clicks [fx]
const MathFieldLive = dynamic(() => import("@/components/MathFieldLive"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
      <span>Loading visual equation composer...</span>
    </div>
  ),
});

type SymbolTab = "common" | "algebra" | "greek" | "chemistry";

const SYMBOL_TABS: Array<{
  id: SymbolTab;
  label: string;
  items: Array<{ label: string; insert: string; cursorOffset?: number }>;
}> = [
  {
    id: "common",
    label: "Common",
    items: [
      { label: "±", insert: "±" },
      { label: "×", insert: "×" },
      { label: "÷", insert: "÷" },
      { label: "≠", insert: "≠" },
      { label: "≤", insert: "≤" },
      { label: "≥", insert: "≥" },
      { label: "≈", insert: "≈" },
      { label: "°C", insert: "°C" },
      { label: "Ω", insert: "Ω" },
      { label: "μ", insert: "μ" },
      { label: "∞", insert: "$\\infty$" },
    ],
  },
  {
    id: "algebra",
    label: "Algebra / Calc",
    items: [
      { label: "a/b", insert: "$\\frac{a}{b}$" },
      { label: "x²", insert: "$x^{2}$" },
      { label: "√x", insert: "$\\sqrt{x}$" },
      { label: "∫", insert: "$\\int_{a}^{b} f(x)\\,dx$" },
      { label: "∑", insert: "$\\sum_{i=1}^{n}$" },
      { label: "lim", insert: "$\\lim_{x \\to 0}$" },
      { label: "→v", insert: "$\\vec{v}$" },
      { label: "xₙ", insert: "$x_{n}$" },
    ],
  },
  {
    id: "greek",
    label: "Greek",
    items: [
      { label: "α", insert: "$\\alpha$" },
      { label: "β", insert: "$\\beta$" },
      { label: "γ", insert: "$\\gamma$" },
      { label: "Δ", insert: "Δ" },
      { label: "θ", insert: "$\\theta$" },
      { label: "λ", insert: "$\\lambda$" },
      { label: "μ", insert: "$\\mu$" },
      { label: "π", insert: "$\\pi$" },
      { label: "ρ", insert: "$\\rho$" },
      { label: "ω", insert: "$\\omega$" },
    ],
  },
  {
    id: "chemistry",
    label: "Chemistry",
    items: [
      { label: "\\ce{}", insert: "$\\ce{}$", cursorOffset: -2 },
      { label: "→", insert: "→" },
      { label: "⇌", insert: "⇌" },
      { label: "↑", insert: "↑" },
      { label: "↓", insert: "↓" },
      { label: "Δ", insert: "Δ" },
      { label: "H₂SO₄", insert: "$\\ce{H2SO4}$" },
      { label: "SO₄²⁻", insert: "$\\ce{SO4^{2-}}$" },
      { label: "A+B⇌C", insert: "$\\ce{A + B <=> C}$" },
    ],
  },
];

interface MathEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  label?: string;
  placeholder?: string;
  rows?: number;
  className?: string;
  showPreviewByDefault?: boolean;
}

export default function MathEditor({
  value,
  onChange,
  label,
  placeholder,
  rows = 3,
  className = "",
  showPreviewByDefault = true,
}: MathEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [toolbarOpen, setToolbarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<SymbolTab>("common");
  const [composerOpen, setComposerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(showPreviewByDefault);

  const insertAtCursor = (snippet: string, cursorOffset = 0) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const nextValue = value.slice(0, start) + snippet + value.slice(end);
    onChange(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const targetPos = Math.max(0, start + snippet.length + cursorOffset);
      el.setSelectionRange(targetPos, targetPos);
    });
  };

  const hasMathMarkup = value.includes("$") || value.includes("\\ce{");
  const currentTabDef =
    SYMBOL_TABS.find((t) => t.id === activeTab) || SYMBOL_TABS[0];

  return (
    <div className="space-y-1.5">
      {/* Compact Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        {label ? (
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-200">
            {label}
          </span>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setToolbarOpen((prev) => !prev)}
            className={`rounded border px-2 py-0.5 text-[11px] font-medium transition ${
              toolbarOpen
                ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            }`}
          >
            Symbols
          </button>
          <button
            type="button"
            onClick={() => setComposerOpen((prev) => !prev)}
            title="Open Visual Equation Composer"
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold transition ${
              composerOpen
                ? "border-[#2563EB] bg-[#2563EB] text-white"
                : "border-blue-200 bg-blue-50 text-[#2563EB] hover:bg-blue-100 dark:border-sky-500/40 dark:bg-sky-950/60 dark:text-sky-200"
            }`}
          >
            <FunctionSquare className="h-3 w-3" />
            <span>[fx]</span>
          </button>
          {hasMathMarkup && (
            <button
              type="button"
              onClick={() => setPreviewOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title="Toggle rendered math preview"
            >
              {previewOpen ? (
                <EyeOff className="h-3 w-3" />
              ) : (
                <Eye className="h-3 w-3" />
              )}
              <span>Preview</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabbed Symbol Toolbar */}
      {toolbarOpen && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5 dark:border-slate-700 dark:bg-slate-800/80">
          <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-1.5 dark:border-slate-700">
            {SYMBOL_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                  activeTab === tab.id
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 hover:bg-slate-200 dark:text-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            {currentTabDef.items.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() =>
                  insertAtCursor(item.insert, item.cursorOffset ?? 0)
                }
                className="min-h-[28px] rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-[#0F172A] hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Lazy-Loaded MathLive Visual Equation Composer */}
      {composerOpen && (
        <MathFieldLive
          onInsert={(wrappedLatex) => {
            insertAtCursor(wrappedLatex);
            setComposerOpen(false);
          }}
          onClose={() => setComposerOpen(false)}
        />
      )}

      {/* Plain Textarea-First Editor */}
      <textarea
        ref={textareaRef}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`font-malayalam w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 ${className}`}
      />

      {/* Live <MathText /> Preview */}
      {previewOpen && hasMathMarkup && (
        <div className="rounded-lg border border-slate-200 bg-slate-50/90 px-3 py-2 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Live Rendered Preview
          </p>
          <MathText text={value} className="font-malayalam" />
        </div>
      )}
    </div>
  );
}
