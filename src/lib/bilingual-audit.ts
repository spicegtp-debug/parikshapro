import {
  BilingualAuditIssue,
  BilingualAuditStatus,
  OptionKey,
  QuestionItem,
} from "@/types/schema";

export interface BilingualQuestionSides {
  stemEn: string;
  stemMl: string;
  optsEn: [string, string, string, string];
  optsMl: [string, string, string, string];
  expEn: string;
  expMl: string;
  isBilingual: boolean;
}

export interface QuestionParityResult {
  qId: string;
  hash: string;
  status: BilingualAuditStatus;
  issues: BilingualAuditIssue[];
  auditedAt: string;
  source: "deterministic" | "ai+deterministic" | "cached";
}

export interface PaperParitySummary {
  totalQuestions: number;
  bilingualQuestions: number;
  passCount: number;
  warningCount: number;
  criticalCount: number;
  resultsByQId: Record<string, QuestionParityResult>;
}

const MALAYALAM_RANGE = /[\u0D00-\u0D7F]/;
const LATIN_WORD_RANGE = /[A-Za-z]{2,}/;
const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];

/** Converts Malayalam digits (൦-൯) to ASCII digits and NFC-normalizes Unicode. */
export function normalizeBilingualText(raw: string | undefined | null): string {
  if (!raw) return "";
  return raw
    .normalize("NFC")
    .replace(/[\u0D66-\u0D6F]/g, (ch) =>
      String(ch.charCodeAt(0) - 0x0d66)
    )
    .replace(/\s+/g, " ")
    .trim();
}

function splitLegacyPairedLines(text: string): { ml: string; en: string } | null {
  const trimmed = text.trim();
  if (!trimmed.includes("\n")) return null;
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;
  const mlLines = lines.filter((l) => MALAYALAM_RANGE.test(l));
  const enLines = lines.filter((l) => !MALAYALAM_RANGE.test(l) && LATIN_WORD_RANGE.test(l));
  if (mlLines.length > 0 && enLines.length > 0) {
    return {
      ml: mlLines.join(" "),
      en: enLines.join(" "),
    };
  }
  return null;
}

export function resolveBilingualSides(q: QuestionItem): BilingualQuestionSides {
  let stemMl = (q.question_ml || "").trim();
  let stemEn = (q.question_en || "").trim();

  if (!stemMl || !stemEn) {
    const split = splitLegacyPairedLines(q.question || "");
    if (split) {
      if (!stemMl) stemMl = split.ml;
      if (!stemEn) stemEn = split.en;
    }
  }

  const optsEn: [string, string, string, string] = ["", "", "", ""];
  const optsMl: [string, string, string, string] = ["", "", "", ""];

  OPTION_KEYS.forEach((key, idx) => {
    let ml = q.options_ml?.[idx]?.trim() || "";
    let en = q.options_en?.[idx]?.trim() || "";
    if (!ml || !en) {
      const splitOpt = splitLegacyPairedLines(q.options?.[key] || "");
      if (splitOpt) {
        if (!ml) ml = splitOpt.ml;
        if (!en) en = splitOpt.en;
      }
    }
    optsEn[idx] = en;
    optsMl[idx] = ml;
  });

  let expMl = (q.explanation_ml || "").trim();
  let expEn = (q.explanation_en || "").trim();
  if (!expMl || !expEn) {
    const splitExp = splitLegacyPairedLines(q.explanation || "");
    if (splitExp) {
      if (!expMl) expMl = splitExp.ml;
      if (!expEn) expEn = splitExp.en;
    }
  }

  const isBilingual = Boolean(
    (stemMl && stemEn) ||
      q.question_ml?.trim() ||
      (q.options_ml && q.options_ml.some((o) => Boolean(o?.trim())))
  );

  // If strictly bilingual flag detected via question_ml only, leave stemEn fallback empty unless paired
  if (!stemMl && !stemEn && q.question) {
    if (MALAYALAM_RANGE.test(q.question)) {
      stemMl = q.question.trim();
    } else {
      stemEn = q.question.trim();
    }
  }

  return {
    stemEn,
    stemMl,
    optsEn,
    optsMl,
    expEn,
    expMl,
    isBilingual,
  };
}

/** Deterministic 64-bit content hash over bilingual fields for audit caching. */
export function computeBilingualHash(q: QuestionItem): string {
  const sides = resolveBilingualSides(q);
  const canonical = JSON.stringify({
    stemEn: normalizeBilingualText(sides.stemEn),
    stemMl: normalizeBilingualText(sides.stemMl),
    optsEn: sides.optsEn.map((o) => normalizeBilingualText(o)),
    optsMl: sides.optsMl.map((o) => normalizeBilingualText(o)),
    correctAnswer: normalizeBilingualText(q.correctAnswer),
    correctOptions: Array.isArray(q.correctOptions) ? q.correctOptions : [],
    numericalAnswer: q.numericalAnswer ?? null,
    expEn: normalizeBilingualText(sides.expEn),
    expMl: normalizeBilingualText(sides.expMl),
  });

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const code = canonical.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `bh-${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0)
    .toString(16)
    .padStart(8, "0")}`;
}

const EN_NEGATION_RE =
  /\b(?:not|incorrect|except|false|never|neither|nor|cannot|can't|none of|excluding|wrong|untrue)\b/i;

// Standalone Malayalam negation words + safe agglutinative negation suffixes
const ML_STANDALONE_NEG_RE =
  /(?:^|[\s.,;:!?()\-'"\u200c])(?:അല്ല|അല്ലാത്ത|അല്ലാത്തത്|അല്ലാതെ|തെറ്റായ|തെറ്റായത്|ഇല്ല|ഇല്ലാത്ത|പാടില്ല|ഒഴികെ|ഒന്നും\s+തന്നെ|കഴിയില്ല)(?=$|[\s.,;:!?()\-'"ംൻൽർൾക്ക\u200c])/;
const ML_SUFFIX_NEG_RE =
  /(?:യല്ല|തല്ല|നില്ല|രില്ല|തില്ല|ന്നില്ല|യില്ല|കയില്ല|പാടില്ല|അല്ലാത്ത|അല്ലാത്തത്|ഇല്ലാത്ത|തെറ്റായ)(?=$|[\s.,;:!?()\-'"ംൻൽർൾ\u200c])/;

export function hasEnglishNegation(text: string): boolean {
  return EN_NEGATION_RE.test(normalizeBilingualText(text));
}

export function hasMalayalamNegation(text: string): boolean {
  const norm = normalizeBilingualText(text);
  if (!norm) return false;
  return ML_STANDALONE_NEG_RE.test(norm) || ML_SUFFIX_NEG_RE.test(norm);
}

const UNIT_CANONICAL_PATTERNS: Array<{ unit: string; re: RegExp }> = [
  { unit: "km/h", re: /\b(?:km\/h|kmph|km\s*hr\^-?1)\b/gi },
  { unit: "m/s^2", re: /\b(?:m\/s\^?2|m\/s²)\b/gi },
  { unit: "m/s", re: /\b(?:m\/s|ms\^-1)\b(?!\^?2|²)/gi },
  { unit: "kg", re: /\b(?:kg|കിലോഗ്രാം)\b/gi },
  { unit: "cm", re: /\b(?:cm|സെ\.?മീ)\b/gi },
  { unit: "mm", re: /\b(?:mm|മി\.?മീ)\b/gi },
  { unit: "mol", re: /\b(?:mol|മോൾ)\b/gi },
  { unit: "°C", re: /(?:°\s*C|\bdeg\s*C\b)/gi },
  { unit: "Hz", re: /\b(?:Hz|ഹെർട്സ്)\b/gi },
];

function extractCanonicalNumbers(text: string): string[] {
  const norm = normalizeBilingualText(text)
    // Remove question numbering/options prefixes if any
    .replace(/\\text\{[^}]*\}/g, " ")
    // Strip units matched separately to keep digits clean
    .replace(/%/g, "%");

  const matches = norm.match(/-?\d+(?:\.\d+)?%?/g) || [];
  return matches
    .map((tok) => {
      const hasPct = tok.endsWith("%");
      const rawNum = Number(hasPct ? tok.slice(0, -1) : tok);
      if (!Number.isFinite(rawNum)) return tok;
      return hasPct ? `${rawNum}%` : String(rawNum);
    })
    .sort();
}

function extractChemicalFormulas(text: string): string[] {
  const out = new Set<string>();
  const ceMatches = text.matchAll(/\\ce\{([^}]+)\}/g);
  for (const m of ceMatches) {
    out.add(m[1].replace(/[\s{}^_]/g, "").trim());
  }
  // Also catch common bare formulas like H2SO4, HCl, CO2, H2O, NaCl, CH4, NH3
  const bareMatches = text.match(/\b(?:[A-Z][a-z]?\d*){2,}\b/g) || [];
  for (const tok of bareMatches) {
    if (/\d/.test(tok) || /^(?:HCl|NaCl|NaOH|KOH|FeO|CuO|MgO)$/.test(tok)) {
      out.add(tok);
    }
  }
  return Array.from(out).sort();
}

function extractPhysicalUnits(text: string): string[] {
  const norm = normalizeBilingualText(text);
  const found = new Set<string>();
  for (const entry of UNIT_CANONICAL_PATTERNS) {
    if (entry.re.test(norm)) {
      found.add(entry.unit);
    }
  }
  return Array.from(found).sort();
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

function compareTextPair(
  field: BilingualAuditIssue["field"],
  enText: string,
  mlText: string
): BilingualAuditIssue[] {
  const issues: BilingualAuditIssue[] = [];
  const normEn = normalizeBilingualText(enText);
  const normMl = normalizeBilingualText(mlText);

  if (!normEn || !normMl) return issues;

  // Duplicate copy-paste check (e.g. English pasted into Malayalam without translation)
  if (normEn.length >= 12 && normEn.toLowerCase() === normMl.toLowerCase()) {
    issues.push({
      field,
      type: "DUPLICATE_COPY_TEXT",
      severity: "WARNING",
      summary: `English and Malayalam text in ${field} appear identical (untranslated copy).`,
    });
  }

  // Negation polarity parity
  const enNeg = hasEnglishNegation(normEn);
  const mlNeg = hasMalayalamNegation(normMl);
  if (enNeg !== mlNeg) {
    issues.push({
      field,
      type: "NEGATION_DROP",
      severity: "CRITICAL",
      summary: enNeg
        ? `Negation present in English ${field} ("NOT/incorrect/except") but missing in Malayalam.`
        : `Negation present in Malayalam ${field} ("അല്ല/അല്ലാത്ത/തെറ്റായ") but missing in English.`,
      suggestedFixEn: normEn,
      suggestedFixMl: normMl,
    });
  }

  // Numeric & percentage parity
  const enNums = extractCanonicalNumbers(normEn);
  const mlNums = extractCanonicalNumbers(normMl);
  if (!arraysEqual(enNums, mlNums)) {
    issues.push({
      field,
      type: "NUMBER_OR_UNIT_DRIFT",
      severity: "CRITICAL",
      summary: `Numeric mismatch in ${field}: English [${enNums.join(", ") || "none"}] vs Malayalam [${mlNums.join(", ") || "none"}].`,
      suggestedFixEn: normEn,
      suggestedFixMl: normMl,
    });
  }

  // Chemical formula parity
  const enChem = extractChemicalFormulas(normEn);
  const mlChem = extractChemicalFormulas(normMl);
  if ((enChem.length > 0 || mlChem.length > 0) && !arraysEqual(enChem, mlChem)) {
    issues.push({
      field,
      type: "NUMBER_OR_UNIT_DRIFT",
      severity: "CRITICAL",
      summary: `Chemical formula mismatch in ${field}: English [${enChem.join(", ") || "none"}] vs Malayalam [${mlChem.join(", ") || "none"}].`,
    });
  }

  // Unit parity
  const enUnits = extractPhysicalUnits(normEn);
  const mlUnits = extractPhysicalUnits(normMl);
  if (
    (enUnits.length > 0 && mlUnits.length > 0 && !arraysEqual(enUnits, mlUnits)) ||
    (enUnits.length > 0 && mlUnits.length === 0 && !MALAYALAM_RANGE.test(normMl))
  ) {
    issues.push({
      field,
      type: "NUMBER_OR_UNIT_DRIFT",
      severity: "CRITICAL",
      summary: `Unit mismatch in ${field}: English [${enUnits.join(", ")}] vs Malayalam [${mlUnits.join(", ") || "missing"}].`,
    });
  } else if (enUnits.length > 0 && mlUnits.length === 0) {
    // Only flag warning if Malayalam text lacks the explicit unit symbol (might be spelled in Malayalam)
    issues.push({
      field,
      type: "NUMBER_OR_UNIT_DRIFT",
      severity: "WARNING",
      summary: `Unit [${enUnits.join(", ")}] appears in English ${field}; verify unit wording matches in Malayalam.`,
    });
  }

  return issues;
}

export function deriveStatusFromIssues(
  issues: BilingualAuditIssue[],
  dismissed?: boolean
): BilingualAuditStatus {
  if (dismissed) return "PASS";
  const active = issues.filter((i) => !i.dismissed);
  if (active.some((i) => i.severity === "CRITICAL")) return "CRITICAL";
  if (active.some((i) => i.severity === "WARNING")) return "WARNING";
  return "PASS";
}

/**
 * Stage 1 — Deterministic Local Bilingual Parity Check (₹0 AI cost).
 */
export function runDeterministicParityCheck(
  q: QuestionItem,
  forceCheck = false
): QuestionParityResult {
  const hash = computeBilingualHash(q);
  const sides = resolveBilingualSides(q);
  const issues: BilingualAuditIssue[] = [];

  if (!sides.isBilingual && !forceCheck) {
    return {
      qId: q.id,
      hash,
      status: "PASS",
      issues: [],
      auditedAt: new Date().toISOString(),
      source: "deterministic",
    };
  }

  // Completeness on stem
  if (!sides.stemEn || !sides.stemMl) {
    issues.push({
      field: "stem",
      type: "COMPLETENESS_MISSING",
      severity: "CRITICAL",
      summary: !sides.stemMl
        ? "Malayalam question stem is missing in bilingual mode."
        : "English question stem is missing in bilingual mode.",
    });
  } else {
    issues.push(...compareTextPair("stem", sides.stemEn, sides.stemMl));
  }

  // Options check on MCQ / MSQ
  const cbtType = q.cbtType || "MCQ";
  const isChoiceItem =
    (q.questionType || "mcq") === "mcq" && cbtType !== "NUMERICAL_VALUE";
  if (isChoiceItem) {
    const enCount = sides.optsEn.filter(Boolean).length;
    const mlCount = sides.optsMl.filter(Boolean).length;
    if (enCount !== mlCount) {
      issues.push({
        field: "general",
        type: "OPTION_COUNT_MISMATCH",
        severity: "CRITICAL",
        summary: `Option count mismatch: ${enCount} English options vs ${mlCount} Malayalam options.`,
      });
    }

    OPTION_KEYS.forEach((optKey, idx) => {
      const enOpt = sides.optsEn[idx];
      const mlOpt = sides.optsMl[idx];
      if ((enOpt && !mlOpt) || (!enOpt && mlOpt)) {
        issues.push({
          field: optKey,
          type: "COMPLETENESS_MISSING",
          severity: "WARNING",
          summary: `Option (${optKey}) is missing its ${!mlOpt ? "Malayalam" : "English"} translation.`,
        });
      } else if (enOpt && mlOpt) {
        issues.push(...compareTextPair(optKey, enOpt, mlOpt));
      }
    });
  }

  if (sides.expEn && sides.expMl) {
    issues.push(...compareTextPair("explanation", sides.expEn, sides.expMl));
  }

  return {
    qId: q.id,
    hash,
    status: deriveStatusFromIssues(issues, q.parityDismissed),
    issues,
    auditedAt: new Date().toISOString(),
    source: "deterministic",
  };
}

export function auditPaperDeterministic(
  questions: QuestionItem[],
  forceCheck = false
): PaperParitySummary {
  const resultsByQId: Record<string, QuestionParityResult> = {};
  let passCount = 0;
  let warningCount = 0;
  let criticalCount = 0;
  let bilingualQuestions = 0;

  for (const q of questions) {
    const sides = resolveBilingualSides(q);
    if (sides.isBilingual) bilingualQuestions++;

    // Reuse cached AI+deterministic issues if content hash matches unchanged question
    const currentHash = computeBilingualHash(q);
    let result: QuestionParityResult;
    if (
      q.parityAuditHash === currentHash &&
      Array.isArray(q.parityAuditIssues) &&
      q.parityAuditStatus
    ) {
      result = {
        qId: q.id,
        hash: currentHash,
        status: deriveStatusFromIssues(q.parityAuditIssues, q.parityDismissed),
        issues: q.parityAuditIssues,
        auditedAt: q.parityAuditedAt || new Date().toISOString(),
        source: "cached",
      };
    } else {
      result = runDeterministicParityCheck(q, forceCheck);
    }

    resultsByQId[q.id] = result;
    if (result.status === "CRITICAL") criticalCount++;
    else if (result.status === "WARNING") warningCount++;
    else passCount++;
  }

  return {
    totalQuestions: questions.length,
    bilingualQuestions,
    passCount,
    warningCount,
    criticalCount,
    resultsByQId,
  };
}
