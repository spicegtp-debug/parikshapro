import { QuestionItem } from "@/types/schema";

/**
 * Restores common LaTeX commands corrupted by JSON single-backslash escape sequences
 * (e.g., `\f` -> `\frac`, `\b` -> `\beta`, `\t` -> `\times`/`\theta`/`\text`, `\r` -> `\rightarrow`/`\rho`).
 */
export function repairEscapedLatexControlChars(input: string): string {
  if (!input) return "";
  let out = input
    // Form-feed (\f = \u000c) and backspace (\b = \u0008) have no legitimate place in exam prose
    .replace(/\u000c([a-zA-Z])/g, "\\f$1")
    .replace(/\u0008([a-zA-Z])/g, "\\b$1")
    // Tab (\t) immediately before known LaTeX command stems -> restore \t
    .replace(
      /\t(imes|heta|au|an|ext|frac|op|o|riangle|ilde|woheadrightarrow)\b/g,
      "\\t$1"
    )
    // Carriage return (\r) immediately before known LaTeX command stems -> restore \r
    .replace(/\r(ightarrow|ight|ho|angle|angle|ceil|floor)\b/g, "\\r$1");

  // Also fix raw `\c`+`e` or `\f`+`rac` if someone stripped slashes improperly, and normalize `\ce {` -> `\ce{`
  out = out.replace(/\\ce\s+\{/g, "\\ce{");
  return out;
}

/**
 * Wraps bare `\ce{...}` expressions (outside `$...$`) into `$\ce{...}$` so mhchem renders everywhere.
 */
function wrapBareChemMacros(input: string): string {
  if (!input.includes("\\ce{")) return input;

  let result = "";
  let i = 0;
  let inSingle = false;
  let inDouble = false;

  while (i < input.length) {
    const ch = input[i];
    if (ch === "\\" && input[i + 1] === "$") {
      result += "\\$";
      i += 2;
      continue;
    }
    if (ch === "$" && input[i + 1] === "$" && !inSingle) {
      inDouble = !inDouble;
      result += "$$";
      i += 2;
      continue;
    }
    if (ch === "$" && !inDouble) {
      inSingle = !inSingle;
      result += "$";
      i += 1;
      continue;
    }

    if (!inSingle && !inDouble && input.startsWith("\\ce{", i)) {
      let depth = 0;
      let j = i + 3;
      while (j < input.length) {
        if (input[j] === "{" && input[j - 1] !== "\\") depth++;
        else if (input[j] === "}" && input[j - 1] !== "\\") {
          depth--;
          if (depth === 0) {
            j++;
            break;
          }
        }
        j++;
      }
      const chemExpr = input.slice(i, j);
      result += `$${chemExpr}$`;
      i = j;
      continue;
    }

    result += ch;
    i += 1;
  }

  return result;
}

/**
 * Repairs unbalanced `$` or `$$` delimiters so KaTeX never leaks math mode across lines
 * or crashes on malformed AI output.
 */
export function balanceMathDelimiters(input: string): string {
  if (!input || !input.includes("$")) return input;

  const lines = input.split("\n");
  // Check block $$ count across whole string first
  let doubleCount = 0;
  let lastDoubleIdx = -1;
  for (let i = 0; i < input.length; i++) {
    if (input[i] === "\\" && input[i + 1] === "$") {
      i++;
      continue;
    }
    if (input[i] === "$" && input[i + 1] === "$") {
      doubleCount++;
      lastDoubleIdx = i;
      i++;
    }
  }

  let fixed = input;
  if (doubleCount % 2 === 1 && lastDoubleIdx !== -1) {
    // Escape the unmatched trailing `$$` so prior complete blocks still render
    fixed =
      fixed.slice(0, lastDoubleIdx) +
      "\\$\\$" +
      fixed.slice(lastDoubleIdx + 2);
  }

  // Balance single `$` outside `$$...$$` on a per-line basis to prevent runaway math spans
  const repairedLines = fixed.split("\n").map((line) => {
    const singlePositions: number[] = [];
    for (let i = 0; i < line.length; i++) {
      if (line[i] === "\\" && line[i + 1] === "$") {
        i++;
        continue;
      }
      if (line[i] === "$" && line[i + 1] === "$") {
        i++;
        continue;
      }
      if (line[i] === "$") {
        singlePositions.push(i);
      }
    }
    if (singlePositions.length % 2 === 1) {
      const strayIdx = singlePositions[singlePositions.length - 1];
      return line.slice(0, strayIdx) + "\\$" + line.slice(strayIdx + 1);
    }
    return line;
  });

  void lines;
  return repairedLines.join("\n");
}

/**
 * Full server/client LaTeX sanitizer for generated exam strings.
 */
export function sanitizeLatexText(raw: string): string {
  if (!raw) return "";
  const step1 = repairEscapedLatexControlChars(raw);
  const step2 = wrapBareChemMacros(step1);
  return balanceMathDelimiters(step2);
}

export function sanitizeQuestionLatex(q: QuestionItem): QuestionItem {
  return {
    ...q,
    question: sanitizeLatexText(q.question),
    options: {
      A: sanitizeLatexText(q.options.A),
      B: sanitizeLatexText(q.options.B),
      C: sanitizeLatexText(q.options.C),
      D: sanitizeLatexText(q.options.D),
    },
    correctAnswer:
      (q.questionType || "mcq") === "mcq"
        ? q.correctAnswer
        : sanitizeLatexText(q.correctAnswer),
    explanation: sanitizeLatexText(q.explanation),
    ...(q.source_fact ? { source_fact: sanitizeLatexText(q.source_fact) } : {}),
    ...(q.correct_option_text
      ? { correct_option_text: sanitizeLatexText(q.correct_option_text) }
      : {}),
    ...(Array.isArray(q.solution_steps)
      ? {
          solution_steps: q.solution_steps
            .map((s) => sanitizeLatexText(s))
            .filter(Boolean),
        }
      : {}),
    ...(q.question_ml ? { question_ml: sanitizeLatexText(q.question_ml) } : {}),
    ...(q.question_en ? { question_en: sanitizeLatexText(q.question_en) } : {}),
    ...(Array.isArray(q.options_ml)
      ? { options_ml: q.options_ml.map((o) => sanitizeLatexText(o)) }
      : {}),
    ...(Array.isArray(q.options_en)
      ? { options_en: q.options_en.map((o) => sanitizeLatexText(o)) }
      : {}),
    ...(q.explanation_ml
      ? { explanation_ml: sanitizeLatexText(q.explanation_ml) }
      : {}),
    ...(q.explanation_en
      ? { explanation_en: sanitizeLatexText(q.explanation_en) }
      : {}),
  };
}
