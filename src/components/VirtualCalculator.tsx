"use client";

import React, { useState } from "react";
import { Calculator, X } from "lucide-react";

interface VirtualCalculatorProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Pure TypeScript safe recursive-descent arithmetic evaluator (zero eval/Function).
 * Supports +, -, *, /, %, and parentheses.
 */
function safeEvaluateArithmetic(expr: string): number | null {
  const tokens: string[] = [];
  let i = 0;
  const s = expr.replace(/\s+/g, "");
  while (i < s.length) {
    const ch = s[i];
    if ("+-*/%()".includes(ch)) {
      tokens.push(ch);
      i++;
    } else if ((ch >= "0" && ch <= "9") || ch === ".") {
      let numStr = "";
      while (i < s.length && ((s[i] >= "0" && s[i] <= "9") || s[i] === ".")) {
        numStr += s[i];
        i++;
      }
      tokens.push(numStr);
    } else {
      return null;
    }
  }

  let pos = 0;

  function parseExpression(): number {
    let left = parseTerm();
    while (pos < tokens.length && (tokens[pos] === "+" || tokens[pos] === "-")) {
      const op = tokens[pos++];
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (
      pos < tokens.length &&
      (tokens[pos] === "*" || tokens[pos] === "/" || tokens[pos] === "%")
    ) {
      const op = tokens[pos++];
      const right = parseFactor();
      if (op === "*") left *= right;
      else if (op === "/") {
        if (right === 0) throw new Error("DIV0");
        left /= right;
      } else {
        if (right === 0) throw new Error("DIV0");
        left %= right;
      }
    }
    return left;
  }

  function parseFactor(): number {
    if (pos >= tokens.length) throw new Error("EOF");
    const tok = tokens[pos];
    if (tok === "+" || tok === "-") {
      pos++;
      const inner = parseFactor();
      return tok === "-" ? -inner : inner;
    }
    if (tok === "(") {
      pos++;
      const inner = parseExpression();
      if (tokens[pos] === ")") pos++;
      return inner;
    }
    pos++;
    const num = Number(tok);
    if (Number.isNaN(num)) throw new Error("NAN");
    return num;
  }

  try {
    if (tokens.length === 0) return 0;
    const val = parseExpression();
    if (!Number.isFinite(val)) return null;
    return Number(val.toFixed(8));
  } catch {
    return null;
  }
}

export default function VirtualCalculator({
  open,
  onClose,
}: VirtualCalculatorProps) {
  const [display, setDisplay] = useState("0");
  const [memory, setMemory] = useState<number>(0);

  if (!open) return null;

  const append = (tok: string) => {
    setDisplay((curr) => {
      if (curr === "Error") return tok;
      if (curr === "0" && tok !== "." && !"+-*/%".includes(tok)) {
        return tok;
      }
      return `${curr}${tok}`;
    });
  };

  const evaluateNow = () => {
    const res = safeEvaluateArithmetic(display);
    setDisplay(res === null ? "Error" : String(res));
  };

  const applyUnary = (fn: (x: number) => number) => {
    const val = safeEvaluateArithmetic(display);
    if (val === null) {
      setDisplay("Error");
      return;
    }
    const out = fn(val);
    setDisplay(
      Number.isFinite(out) ? String(Number(out.toFixed(8))) : "Error"
    );
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 w-full rounded-t-3xl border border-[#E5E7F5] bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:inset-x-auto sm:bottom-20 sm:right-4 sm:w-72 sm:rounded-xl sm:pb-0 dark:border-[#2A305C] dark:bg-[#171B36]">
      <div className="flex items-center justify-between border-b border-[#E5E7F5] bg-[#0F172A] px-4 py-3 text-white rounded-t-3xl sm:rounded-t-xl">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Calculator className="h-3.5 w-3.5 text-[#F59E0B]" />
          On-Screen Calculator
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          aria-label="Close calculator"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="p-3 space-y-2.5">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-right font-mono dark:border-slate-700 dark:bg-slate-800">
          <div className="text-[10px] text-slate-400">
            M: {memory}
          </div>
          <div className="overflow-x-auto text-base font-bold text-[#0F172A] dark:text-white whitespace-nowrap">
            {display}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5 text-xs font-bold">
          <button
            type="button"
            onClick={() => setMemory(0)}
            className="h-9 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
          >
            MC
          </button>
          <button
            type="button"
            onClick={() => setDisplay(String(memory))}
            className="h-9 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
          >
            MR
          </button>
          <button
            type="button"
            onClick={() => {
              const v = safeEvaluateArithmetic(display);
              if (v !== null) setMemory((m) => Number((m + v).toFixed(8)));
            }}
            className="h-9 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
          >
            M+
          </button>
          <button
            type="button"
            onClick={() => setDisplay("0")}
            className="h-9 rounded bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/60 dark:text-red-300"
          >
            AC
          </button>

          <button
            type="button"
            onClick={() => applyUnary((x) => Math.sqrt(x))}
            className="h-9 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
          >
            √x
          </button>
          <button
            type="button"
            onClick={() => applyUnary((x) => x * x)}
            className="h-9 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
          >
            x²
          </button>
          <button
            type="button"
            onClick={() => applyUnary((x) => 1 / x)}
            className="h-9 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
          >
            1/x
          </button>
          <button
            type="button"
            onClick={() => append("/")}
            className="h-9 rounded bg-blue-50 text-[#2563EB] hover:bg-blue-100 dark:bg-blue-950/50 dark:text-sky-300"
          >
            ÷
          </button>

          {["7", "8", "9"].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => append(d)}
              className="h-9 rounded border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => append("*")}
            className="h-9 rounded bg-blue-50 text-[#2563EB] hover:bg-blue-100 dark:bg-blue-950/50 dark:text-sky-300"
          >
            ×
          </button>

          {["4", "5", "6"].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => append(d)}
              className="h-9 rounded border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => append("-")}
            className="h-9 rounded bg-blue-50 text-[#2563EB] hover:bg-blue-100 dark:bg-blue-950/50 dark:text-sky-300"
          >
            −
          </button>

          {["1", "2", "3"].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => append(d)}
              className="h-9 rounded border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => append("+")}
            className="h-9 rounded bg-blue-50 text-[#2563EB] hover:bg-blue-100 dark:bg-blue-950/50 dark:text-sky-300"
          >
            +
          </button>

          <button
            type="button"
            onClick={() => append("0")}
            className="h-9 rounded border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => append(".")}
            className="h-9 rounded border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            .
          </button>
          <button
            type="button"
            onClick={() =>
              setDisplay((c) => (c.length > 1 ? c.slice(0, -1) : "0"))
            }
            className="h-9 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
          >
            ⌫
          </button>
          <button
            type="button"
            onClick={evaluateNow}
            className="h-9 rounded bg-[#0F172A] text-white hover:bg-slate-800 dark:bg-[#2563EB]"
          >
            =
          </button>
        </div>
      </div>
    </div>
  );
}
