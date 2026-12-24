"use client";

import React, { useState } from "react";
import { Delete, Keyboard, RotateCcw } from "lucide-react";

interface NumericalKeypadInputProps {
  value: string;
  onChange: (nextVal: string) => void;
  disabled?: boolean;
  isIntegerOnly?: boolean;
}

export default function NumericalKeypadInput({
  value,
  onChange,
  disabled = false,
  isIntegerOnly = false,
}: NumericalKeypadInputProps) {
  const [showKeypad, setShowKeypad] = useState(true);

  const sanitizeInput = (raw: string): string => {
    let cleaned = raw.replace(/[^0-9.-]/g, "");
    if (isIntegerOnly) {
      cleaned = cleaned.replace(/\./g, "");
    }
    // Keep only leading minus
    const hasLeadingMinus = cleaned.startsWith("-");
    cleaned = cleaned.replace(/-/g, "");
    if (hasLeadingMinus) cleaned = `-${cleaned}`;
    // Keep only first decimal point
    const firstDot = cleaned.indexOf(".");
    if (firstDot !== -1) {
      cleaned =
        cleaned.slice(0, firstDot + 1) +
        cleaned.slice(firstDot + 1).replace(/\./g, "");
    }
    return cleaned;
  };

  const appendToken = (tok: string) => {
    if (disabled) return;
    if (tok === "-") {
      if (value.startsWith("-")) onChange(value.slice(1));
      else onChange(`-${value}`);
      return;
    }
    if (tok === "." && (isIntegerOnly || value.includes("."))) {
      return;
    }
    onChange(sanitizeInput(`${value}${tok}`));
  };

  const handleBackspace = () => {
    if (disabled || !value) return;
    onChange(value.slice(0, -1));
  };

  return (
    <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-slate-700 dark:bg-slate-800/70">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
          Enter Numerical Answer {isIntegerOnly ? "(Integer Only)" : "(Decimal / Integer)"}
        </label>
        <button
          type="button"
          onClick={() => setShowKeypad((s) => !s)}
          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
        >
          <Keyboard className="h-3.5 w-3.5" />
          {showKeypad ? "Hide Keypad" : "Virtual Keypad"}
        </button>
      </div>

      <input
        type="text"
        inputMode="decimal"
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(sanitizeInput(e.target.value))}
        placeholder={isIntegerOnly ? "e.g., 42" : "e.g., 12.50"}
        className="min-h-[48px] w-full rounded-lg border-2 border-slate-300 bg-white px-4 py-2.5 font-mono text-lg font-bold text-[#0F172A] focus:border-[#2563EB] focus:outline-none disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
      />

      {showKeypad && (
        <div className="mx-auto max-w-xs space-y-1.5 pt-1">
          <div className="grid grid-cols-3 gap-1.5">
            {["7", "8", "9", "4", "5", "6", "1", "2", "3"].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={disabled}
                onClick={() => appendToken(digit)}
                className="min-h-[42px] rounded-lg border border-slate-200 bg-white font-mono text-sm font-bold text-[#0F172A] shadow-2xs transition active:scale-95 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-700"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              disabled={disabled}
              onClick={() => appendToken("-")}
              className="min-h-[42px] rounded-lg border border-slate-200 bg-white font-mono text-sm font-bold text-[#0F172A] hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
            >
              +/-
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => appendToken("0")}
              className="min-h-[42px] rounded-lg border border-slate-200 bg-white font-mono text-sm font-bold text-[#0F172A] hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
            >
              0
            </button>
            <button
              type="button"
              disabled={disabled || isIntegerOnly}
              onClick={() => appendToken(".")}
              className="min-h-[42px] rounded-lg border border-slate-200 bg-white font-mono text-sm font-bold text-[#0F172A] hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
            >
              .
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={disabled || !value}
              onClick={handleBackspace}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
            >
              <Delete className="h-3.5 w-3.5" />
              Backspace
            </button>
            <button
              type="button"
              disabled={disabled || !value}
              onClick={() => onChange("")}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear All
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
