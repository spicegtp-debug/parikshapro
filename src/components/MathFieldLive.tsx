"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import "mathlive";
import "mathlive/fonts.css";
import "mathlive/static.css";
import type { MathfieldElement } from "mathlive";

declare module "react" {
  // React 19 JSX intrinsic element augmentation requires `namespace JSX`.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "math-field": React.DetailedHTMLProps<
        React.HTMLAttributes<MathfieldElement>,
        MathfieldElement
      > & {
        "virtual-keyboard-mode"?: string;
      };
    }
  }
}

interface MathFieldLiveProps {
  initialLatex?: string;
  onInsert: (wrappedLatex: string) => void;
  onClose: () => void;
}

const VISUAL_BUILDERS: Array<{ label: string; latex: string }> = [
  { label: "Fraction", latex: "\\frac{#0}{#?}" },
  { label: "Power", latex: "x^{#?}" },
  { label: "Root", latex: "\\sqrt{#0}" },
  { label: "Subscript", latex: "x_{#?}" },
  { label: "Matrix", latex: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}" },
  { label: "Integral", latex: "\\int_{#?}^{#?} #0 \\, dx" },
  { label: "Vector", latex: "\\vec{#0}" },
  { label: "Chem \\ce{}", latex: "\\ce{#0}" },
];

export default function MathFieldLive({
  initialLatex = "",
  onInsert,
  onClose,
}: MathFieldLiveProps) {
  const mfRef = useRef<MathfieldElement | null>(null);
  const [latex, setLatex] = useState(initialLatex);

  useEffect(() => {
    let mounted = true;
    const initField = async () => {
      try {
        const mod = await import("mathlive");
        const Ctor = mod.MathfieldElement;
        if (Ctor) {
          Ctor.soundsDirectory = null;
          Ctor.fontsDirectory = null;
        }
      } catch {
        // Ignore optional global config failure
      }
      if (!mounted || !mfRef.current) return;
      const el = mfRef.current;
      el.value = initialLatex;
      el.focus();
    };
    void initField();
    return () => {
      mounted = false;
    };
  }, [initialLatex]);

  useEffect(() => {
    const el = mfRef.current;
    if (!el) return;
    const handleInput = () => {
      setLatex(el.getValue("latex"));
    };
    el.addEventListener("input", handleInput);
    return () => {
      el.removeEventListener("input", handleInput);
    };
  }, []);

  const insertBuilderSnippet = (snippet: string) => {
    const el = mfRef.current;
    if (!el) return;
    el.focus();
    el.executeCommand(["insert", snippet]);
    setLatex(el.getValue("latex"));
  };

  const handleInsertInline = () => {
    const clean = (mfRef.current?.getValue("latex") || latex).trim();
    if (!clean) return;
    onInsert(`$${clean}$`);
  };

  const handleInsertBlock = () => {
    const clean = (mfRef.current?.getValue("latex") || latex).trim();
    if (!clean) return;
    onInsert(`$$${clean}$$`);
  };

  return (
    <div className="rounded-lg border border-[#2563EB]/40 bg-slate-50 p-3 space-y-2.5 dark:border-sky-500/40 dark:bg-slate-800/90">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[#0F172A] dark:text-white">
          Visual Equation Composer
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:text-slate-200 dark:hover:bg-slate-700"
          aria-label="Close visual equation composer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Quick Visual Structure Chips */}
      <div className="flex flex-wrap gap-1">
        {VISUAL_BUILDERS.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => insertBuilderSnippet(item.latex)}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-sky-400"
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* MathLive Interactive Field */}
      <div className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-base text-[#0F172A] dark:border-slate-600">
        <math-field
          ref={mfRef}
          virtual-keyboard-mode="manual"
          style={{ width: "100%", fontSize: "1.05rem", outline: "none" }}
        />
      </div>

      {/* Generated LaTeX & Insert Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <code className="max-w-full truncate rounded bg-white px-2 py-1 text-[10px] text-slate-600 border border-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
          {latex ? `$${latex}$` : "Type or tap a builder above..."}
        </code>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleInsertBlock}
            disabled={!latex.trim()}
            className="min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-45 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            Insert $$ Block
          </button>
          <button
            type="button"
            onClick={handleInsertInline}
            disabled={!latex.trim()}
            className="inline-flex min-h-[34px] items-center gap-1 rounded bg-[#2563EB] px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-45"
          >
            <Check className="h-3.5 w-3.5" />
            Insert Equation
          </button>
        </div>
      </div>
    </div>
  );
}
