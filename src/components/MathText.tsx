"use client";

import React, { useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex, { type Options as RehypeKatexOptions } from "rehype-katex";
// Loaded strictly inside this "use client" module so mhchem macros (\ce, \pu) register cleanly without SSR issues
import "katex/dist/contrib/mhchem";
import { sanitizeLatexText } from "@/lib/latex-sanitizer";

interface MathTextProps {
  text: string;
  className?: string;
  inline?: boolean;
}

const REHYPE_KATEX_OPTIONS = {
  strict: "ignore",
  throwOnError: false,
} as RehypeKatexOptions;

/**
 * Incomplete-delimiter guard for streaming/partial AI output:
 * Escapes any unclosed `$` or `$$` delimiters and repairs stray LaTeX control sequences
 * so mixed Malayalam + English prose and completed equations render cleanly without crashing.
 */
function escapeMarkdownBlanksOutsideMath(text: string): string {
  if (!text.includes("___")) return text;
  let out = "";
  let i = 0;
  let inSingle = false;
  let inDouble = false;

  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\" && text[i + 1] === "$") {
      out += "\\$";
      i += 2;
      continue;
    }
    if (ch === "$" && text[i + 1] === "$" && !inSingle) {
      inDouble = !inDouble;
      out += "$$";
      i += 2;
      continue;
    }
    if (ch === "$" && !inDouble) {
      inSingle = !inSingle;
      out += "$";
      i += 1;
      continue;
    }
    if (!inSingle && !inDouble && ch === "_") {
      let end = i;
      while (end < text.length && text[end] === "_") end++;
      if (end - i >= 3) {
        out += "\\_".repeat(end - i);
        i = end;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

export function prepareSafeMathContent(raw: string): string {
  if (!raw) return "";
  const sanitized = sanitizeLatexText(raw);
  const protectedBlanks = escapeMarkdownBlanksOutsideMath(sanitized);
  // Preserve single newlines cleanly inside Markdown prose while leaving $$ blocks untouched
  return protectedBlanks.replace(/([^\n])\n(?!\n)/g, "$1  \n");
}

export default function MathText({
  text,
  className = "",
  inline = false,
}: MathTextProps) {
  const safeContent = useMemo(() => prepareSafeMathContent(text), [text]);

  if (!safeContent.trim()) {
    return null;
  }

  const Wrapper = inline ? "span" : "div";

  return (
    <Wrapper
      className={`math-text-prose ${
        inline ? "inline" : "block"
      } ${className}`.trim()}
    >
      <ReactMarkdown
        remarkPlugins={[[remarkMath, { singleDollarTextMath: true }]]}
        rehypePlugins={[[rehypeKatex, REHYPE_KATEX_OPTIONS]]}
        components={
          inline
            ? {
                p: ({ children }) => <span className="inline">{children}</span>,
                pre: ({ children }) => <span className="inline">{children}</span>,
                hr: () => <span>---</span>,
              }
            : {
                p: ({ children }) => (
                  <p className="mb-1 last:mb-0 leading-relaxed">{children}</p>
                ),
                hr: () => <span>---</span>,
              }
        }
      >
        {safeContent}
      </ReactMarkdown>
    </Wrapper>
  );
}
