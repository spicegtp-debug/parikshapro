import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { formatPairedText } from "@/lib/bilingual";
import { ExamCoursePreset, getExamPresetById } from "@/lib/exam-presets";
import { fetchInstituteFromFirestore } from "@/lib/firestore-service";
import {
  GEMINI_MODEL_CHAIN,
  isTransientOverloadError,
  sleep,
  stripBase64Prefix,
  TRANSIENT_RETRY_DELAY_MS,
} from "@/lib/gemini";
import { checkAndConsumeDemoQuota } from "@/lib/rate-limit";
import { evaluateTrialSubscription } from "@/lib/trial";
import {
  ExamLanguage,
  ExamPattern,
  InstituteSubscription,
  OptionKey,
  QuestionItem,
  QuestionType,
} from "@/types/schema";

export const maxDuration = 60;

interface AttachedFileInput {
  data: string;
  mimeType: string;
  fileName?: string;
}

interface GeneratePayload {
  mode?: "generate" | "ocr";
  batchIndex?: number;
  batchGroupId?: string;
  text?: string;
  language?: ExamLanguage;
  pattern?: ExamPattern;
  courseId?: string;
  instituteId?: string;
  email?: string;
  subscription?: Partial<InstituteSubscription>;
  count?: number;
  formats?: QuestionType[];
  marksPerType?: Partial<Record<QuestionType, number>>;
  totalMarks?: number;
  fileBase64?: string;
  fileMimeType?: string;
  fileName?: string;
  files?: Array<{
    base64?: string;
    data?: string;
    mimeType?: string;
    fileName?: string;
  }>;
}

const VALID_QUESTION_TYPES: QuestionType[] = [
  "mcq",
  "fill_blank",
  "short",
  "essay",
];

function normalizeFormats(raw: unknown): QuestionType[] | undefined {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
      else list = raw.split(",");
    } catch {
      list = raw.split(",");
    }
  }
  const cleaned = list
    .map((v) =>
      String(v)
        .replace(/[\[\]"'\s]/g, "")
        .toLowerCase()
    )
    .filter((v): v is QuestionType =>
      VALID_QUESTION_TYPES.includes(v as QuestionType)
    );
  const unique = Array.from(new Set(cleaned));
  return unique.length > 0 ? unique : undefined;
}

function normalizeMarksPerType(
  raw: unknown
): Partial<Record<QuestionType, number>> {
  let obj: Record<string, unknown> | null = null;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      obj = null;
    }
  }
  const result: Partial<Record<QuestionType, number>> = {};
  if (!obj) return result;
  for (const t of VALID_QUESTION_TYPES) {
    const val = Number(obj[t]);
    if (!Number.isNaN(val) && val > 0 && val <= 100) {
      result[t] = Number(val.toFixed(2));
    }
  }
  return result;
}

function normalizeLanguage(val: unknown): ExamLanguage {
  if (
    val === "English" ||
    val === "Tamil" ||
    val === "Bilingual" ||
    val === "Malayalam"
  ) {
    return val;
  }
  return "Malayalam";
}

function resolveCourseId(courseId: unknown, pattern: unknown): string {
  if (typeof courseId === "string" && courseId.trim()) {
    return courseId.trim();
  }
  if (
    pattern === "Kerala SCERT" ||
    pattern === "SCERT / School" ||
    pattern === "School Tuition"
  ) {
    return "scert-sslc";
  }
  if (pattern === "CBSE / ICSE") return "cbse-secondary";
  if (pattern === "Entrance") return "ent-neet";
  if (pattern === "Central Govt" || pattern === "National Exams") return "cg-ssc";
  if (pattern === "Tamil Nadu") return "tn-tnpsc";
  return "psc-ldc";
}

function normalizeCount(val: unknown): number {
  const allowed = [5, 10, 25, 50, 100];
  const n = Number(val);
  if (allowed.includes(n)) return n;
  if (!Number.isNaN(n) && n >= 1 && n <= 100) return Math.round(n);
  return 5;
}

function getDefaultMarkForType(
  qType: QuestionType,
  preset: ExamCoursePreset,
  marksPerType: Partial<Record<QuestionType, number>>
): number {
  const custom = marksPerType[qType];
  if (typeof custom === "number" && custom > 0) return custom;
  if (qType === "essay") return 5;
  if (qType === "short") return 2;
  if (qType === "fill_blank") return 1;
  return preset.positiveMark || 1;
}

function toStringArray4(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return [0, 1, 2, 3].map((idx) =>
      typeof raw[idx] === "string" ? raw[idx].trim() : ""
    );
  }
  if (raw && typeof raw === "object") {
    const rec = raw as Record<string, unknown>;
    return ["A", "B", "C", "D"].map((k) =>
      typeof rec[k] === "string" ? (rec[k] as string).trim() : ""
    );
  }
  return ["", "", "", ""];
}

const OPTION_LETTERS: OptionKey[] = ["A", "B", "C", "D"];

function normalizeOptionForMatch(val: string): string {
  return val
    .trim()
    .replace(/^(?:\(?[A-D]\s*[).:-]\s*)/i, "")
    .replace(/\s+/g, " ")
    .replace(/[.,;:'"`]+$/g, "")
    .trim()
    .toLowerCase();
}

function findMatchingOptionIndex(
  candidates: string[],
  correctOptionText: string
): number | null {
  const target = normalizeOptionForMatch(correctOptionText);
  if (!target) return null;

  const exactMatches: number[] = [];
  candidates.forEach((opt, idx) => {
    if (normalizeOptionForMatch(opt) === target) {
      exactMatches.push(idx);
    }
  });
  if (exactMatches.length === 1) return exactMatches[0];
  if (exactMatches.length > 1) return null;

  if (target.length >= 2) {
    const containMatches: number[] = [];
    candidates.forEach((opt, idx) => {
      const normOpt = normalizeOptionForMatch(opt);
      if (!normOpt) return;
      if (
        normOpt.includes(target) ||
        (normOpt.length >= 3 && target.includes(normOpt))
      ) {
        containMatches.push(idx);
      }
    });
    if (containMatches.length === 1) return containMatches[0];
  }

  return null;
}

function findMatchingBilingualOptionIndex(
  optsMl: string[],
  optsEn: string[],
  correctOptionText: string
): number | null {
  const target = normalizeOptionForMatch(correctOptionText);
  if (!target) return null;

  const exactMatches: number[] = [];
  for (let idx = 0; idx < 4; idx++) {
    const mlNorm = normalizeOptionForMatch(optsMl[idx] || "");
    const enNorm = normalizeOptionForMatch(optsEn[idx] || "");
    const combinedNorm = normalizeOptionForMatch(
      `${optsMl[idx] || ""} ${optsEn[idx] || ""}`
    );
    if (
      (mlNorm && mlNorm === target) ||
      (enNorm && enNorm === target) ||
      (combinedNorm && combinedNorm === target)
    ) {
      exactMatches.push(idx);
    }
  }
  if (exactMatches.length === 1) return exactMatches[0];
  if (exactMatches.length > 1) return null;

  if (target.length >= 2) {
    const containMatches: number[] = [];
    for (let idx = 0; idx < 4; idx++) {
      const mlNorm = normalizeOptionForMatch(optsMl[idx] || "");
      const enNorm = normalizeOptionForMatch(optsEn[idx] || "");
      if (
        (mlNorm &&
          (mlNorm.includes(target) ||
            (mlNorm.length >= 3 && target.includes(mlNorm)))) ||
        (enNorm &&
          (enNorm.includes(target) ||
            (enNorm.length >= 3 && target.includes(enNorm))))
      ) {
        containMatches.push(idx);
      }
    }
    if (containMatches.length === 1) return containMatches[0];
  }

  return null;
}

function sanitizeQuestions(
  rawList: unknown[],
  preset: ExamCoursePreset,
  allowedFormats: QuestionType[],
  marksPerType: Partial<Record<QuestionType, number>>,
  prefix: string,
  requireSourceFact = false
): QuestionItem[] {
  const sanitized: QuestionItem[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i] as Record<string, unknown> | null;
    if (!item) continue;

    const qMl =
      typeof item.question_ml === "string" ? item.question_ml.trim() : "";
    const qEn =
      typeof item.question_en === "string" ? item.question_en.trim() : "";
    const rawQuestion =
      typeof item.question === "string" ? item.question.trim() : "";

    const combinedQuestion =
      qMl && qEn ? formatPairedText(qMl, qEn) : rawQuestion || qMl || qEn;

    if (!combinedQuestion) {
      continue;
    }

    const sourceFact =
      typeof item.source_fact === "string" ? item.source_fact.trim() : "";
    if (requireSourceFact && !sourceFact) {
      console.warn(
        `[/api/generate] Rejected Q${i + 1}: missing required source_fact grounding quote.`
      );
      continue;
    }

    const rawType = String(item.questionType || "mcq")
      .trim()
      .toLowerCase() as QuestionType;
    const questionType: QuestionType = allowedFormats.includes(rawType)
      ? rawType
      : allowedFormats[i % allowedFormats.length] || "mcq";

    const optsMl = toStringArray4(item.options_ml);
    const optsEn = toStringArray4(item.options_en);
    const hasPairedOpts =
      optsMl.every(Boolean) && optsEn.every(Boolean);
    const singleOpts = toStringArray4(item.options);

    const correctOptionText =
      typeof item.correct_option_text === "string"
        ? item.correct_option_text.trim()
        : "";

    let options: { A: string; B: string; C: string; D: string };
    let correctAnswer = "";
    let verifiedLetter: OptionKey | undefined;
    let verifiedOptionText = correctOptionText;

    if (questionType === "mcq") {
      if (hasPairedOpts) {
        const distinctCheck = new Set(
          optsEn.map((o) => normalizeOptionForMatch(o))
        );
        if (distinctCheck.size < 2) {
          console.warn(
            `[/api/generate] Rejected bilingual MCQ Q${i + 1}: options are not distinct.`
          );
          continue;
        }
        const matchedIdx = findMatchingBilingualOptionIndex(
          optsMl,
          optsEn,
          correctOptionText
        );
        if (matchedIdx === null) {
          console.warn(
            `[/api/generate] Rejected bilingual MCQ Q${i + 1}: correct_option_text "${correctOptionText}" did not uniquely match options[0..3].`
          );
          continue;
        }
        verifiedLetter = OPTION_LETTERS[matchedIdx];
        const rawLlmLetter = String(
          item.answer_letter || item.answer || item.correctAnswer || ""
        )
          .trim()
          .toUpperCase();
        if (rawLlmLetter && rawLlmLetter !== verifiedLetter) {
          console.warn(
            `[/api/generate] Re-computed bilingual MCQ Q${i + 1} answer_letter: LLM="${rawLlmLetter}" -> verified="${verifiedLetter}" from "${correctOptionText}"`
          );
        }
        correctAnswer = verifiedLetter;
        verifiedOptionText =
          correctOptionText || optsEn[matchedIdx] || optsMl[matchedIdx];
        options = {
          A: formatPairedText(optsMl[0], optsEn[0]),
          B: formatPairedText(optsMl[1], optsEn[1]),
          C: formatPairedText(optsMl[2], optsEn[2]),
          D: formatPairedText(optsMl[3], optsEn[3]),
        };
      } else {
        if (!singleOpts.every(Boolean)) {
          console.warn(
            `[/api/generate] Rejected MCQ Q${i + 1}: incomplete options[0..3].`
          );
          continue;
        }
        const distinctCheck = new Set(
          singleOpts.map((o) => normalizeOptionForMatch(o))
        );
        if (distinctCheck.size < 2) {
          console.warn(
            `[/api/generate] Rejected MCQ Q${i + 1}: options are not distinct.`
          );
          continue;
        }
        const matchedIdx = findMatchingOptionIndex(
          singleOpts,
          correctOptionText
        );
        if (matchedIdx === null) {
          console.warn(
            `[/api/generate] Rejected MCQ Q${i + 1}: correct_option_text "${correctOptionText}" did not uniquely match options[0..3].`
          );
          continue;
        }
        verifiedLetter = OPTION_LETTERS[matchedIdx];
        const rawLlmLetter = String(
          item.answer_letter || item.answer || item.correctAnswer || ""
        )
          .trim()
          .toUpperCase();
        if (rawLlmLetter && rawLlmLetter !== verifiedLetter) {
          console.warn(
            `[/api/generate] Re-computed MCQ Q${i + 1} answer_letter: LLM="${rawLlmLetter}" -> verified="${verifiedLetter}" from "${correctOptionText}"`
          );
        }
        correctAnswer = verifiedLetter;
        verifiedOptionText = singleOpts[matchedIdx];
        options = {
          A: singleOpts[0],
          B: singleOpts[1],
          C: singleOpts[2],
          D: singleOpts[3],
        };
      }
    } else {
      options = { A: "", B: "", C: "", D: "" };
      const rawAns =
        correctOptionText ||
        (typeof item.answer === "string"
          ? item.answer
          : typeof item.correctAnswer === "string"
          ? item.correctAnswer
          : "");
      correctAnswer = rawAns.trim();
      if (!correctAnswer) {
        console.warn(
          `[/api/generate] Rejected non-MCQ Q${i + 1}: missing answer.`
        );
        continue;
      }
      verifiedOptionText = correctAnswer;
    }

    const marks =
      typeof item.marks === "number" && item.marks > 0
        ? item.marks
        : getDefaultMarkForType(questionType, preset, marksPerType);

    const expMl =
      typeof item.explanation_ml === "string" ? item.explanation_ml.trim() : "";
    const expEn =
      typeof item.explanation_en === "string" ? item.explanation_en.trim() : "";
    const rawExp =
      typeof item.explanation === "string" ? item.explanation.trim() : "";
    const explanation =
      expMl && expEn
        ? formatPairedText(expMl, expEn)
        : rawExp || expMl || expEn || (sourceFact ? `Ref: ${sourceFact}` : "");

    sanitized.push({
      id: `${prefix}-${sanitized.length + 1}`,
      question: combinedQuestion,
      options,
      correctAnswer,
      explanation,
      questionType,
      marks,
      ...(sourceFact ? { source_fact: sourceFact } : {}),
      ...(verifiedOptionText ? { correct_option_text: verifiedOptionText } : {}),
      ...(verifiedLetter ? { answer_letter: verifiedLetter } : {}),
      ...(qMl && qEn ? { question_ml: qMl, question_en: qEn } : {}),
      ...(questionType === "mcq" && hasPairedOpts
        ? { options_ml: optsMl, options_en: optsEn }
        : {}),
      ...(qMl && qEn ? { answer: correctAnswer } : {}),
      ...(expMl && expEn
        ? { explanation_ml: expMl, explanation_en: expEn }
        : {}),
    });
  }

  return sanitized;
}

const STRAY_INDIC_REGEX =
  /[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF]/g;

function containsStrayIndic(value: string): boolean {
  if (!value) return false;
  STRAY_INDIC_REGEX.lastIndex = 0;
  return STRAY_INDIC_REGEX.test(value);
}

function stripStrayIndic(value: string): string {
  if (!value) return value;
  return value.replace(STRAY_INDIC_REGEX, "").replace(/\s{2,}/g, " ").trim();
}

function hasStrayIndicChars(
  questions: QuestionItem[],
  bilingualMlOnly = false
): boolean {
  return questions.some((q) => {
    if (bilingualMlOnly) {
      return (
        containsStrayIndic(q.question_ml || "") ||
        (q.options_ml || []).some((opt) => containsStrayIndic(opt)) ||
        containsStrayIndic(q.explanation_ml || "")
      );
    }
    return (
      containsStrayIndic(q.question) ||
      containsStrayIndic(q.options.A) ||
      containsStrayIndic(q.options.B) ||
      containsStrayIndic(q.options.C) ||
      containsStrayIndic(q.options.D) ||
      containsStrayIndic(q.correctAnswer) ||
      containsStrayIndic(q.explanation)
    );
  });
}

function sanitizeStrayIndicFromQuestions(
  questions: QuestionItem[],
  bilingualMlOnly = false
): QuestionItem[] {
  return questions.map((q) => {
    const isMcq = (q.questionType || "mcq") === "mcq";
    if (bilingualMlOnly && q.question_ml && q.question_en) {
      const cleanMlQ = stripStrayIndic(q.question_ml) || q.question_ml;
      const cleanMlOpts = (q.options_ml || []).map((o) => stripStrayIndic(o));
      const cleanMlExp =
        stripStrayIndic(q.explanation_ml || "") || "SCERT / PSC വിശദീകരണം.";
      return {
        ...q,
        question_ml: cleanMlQ,
        question: formatPairedText(cleanMlQ, q.question_en),
        ...(isMcq && cleanMlOpts.length === 4 && q.options_en?.length === 4
          ? {
              options_ml: cleanMlOpts,
              options: {
                A: formatPairedText(cleanMlOpts[0], q.options_en[0]),
                B: formatPairedText(cleanMlOpts[1], q.options_en[1]),
                C: formatPairedText(cleanMlOpts[2], q.options_en[2]),
                D: formatPairedText(cleanMlOpts[3], q.options_en[3]),
              },
            }
          : {}),
        explanation_ml: cleanMlExp,
        explanation: formatPairedText(cleanMlExp, q.explanation_en || ""),
      };
    }

    const cleanedAnswer = isMcq
      ? q.correctAnswer
      : stripStrayIndic(q.correctAnswer);
    const cleanedExplanation = stripStrayIndic(q.explanation);
    return {
      ...q,
      question: stripStrayIndic(q.question) || q.question,
      options: isMcq
        ? {
            A: stripStrayIndic(q.options.A),
            B: stripStrayIndic(q.options.B),
            C: stripStrayIndic(q.options.C),
            D: stripStrayIndic(q.options.D),
          }
        : { A: "", B: "", C: "", D: "" },
      correctAnswer: cleanedAnswer,
      explanation: cleanedExplanation || "SCERT / PSC പരീക്ഷാ വിശദീകരണം.",
    };
  });
}

function roundMarks(val: number): number {
  return Math.round(val * 100) / 100;
}

function reconcileTotalMarks(
  questions: QuestionItem[],
  targetTotalMarks: number | undefined,
  preset: ExamCoursePreset,
  marksPerType: Partial<Record<QuestionType, number>>
): QuestionItem[] {
  if (
    typeof targetTotalMarks !== "number" ||
    Number.isNaN(targetTotalMarks) ||
    targetTotalMarks <= 0 ||
    questions.length === 0
  ) {
    return questions;
  }

  const target = roundMarks(targetTotalMarks);
  const items = questions.map((q) => ({
    ...q,
    marks:
      typeof q.marks === "number" && q.marks > 0
        ? roundMarks(q.marks)
        : getDefaultMarkForType(q.questionType || "mcq", preset, marksPerType),
  }));

  const currentSum = roundMarks(items.reduce((sum, q) => sum + q.marks, 0));
  if (Math.abs(currentSum - target) < 0.01) {
    return items;
  }

  // First preserve each question type's default mark (MCQ=1, Fill=1, Short=2, Essay=5).
  for (const q of items) {
    q.marks = roundMarks(
      getDefaultMarkForType(q.questionType || "mcq", preset, marksPerType)
    );
  }

  const defaultSum = roundMarks(items.reduce((sum, q) => sum + q.marks, 0));
  const delta = roundMarks(target - defaultSum);
  if (Math.abs(delta) < 0.01) {
    return items;
  }

  const essayIdx: number[] = [];
  const shortIdx: number[] = [];
  const otherIdx: number[] = [];
  for (let i = items.length - 1; i >= 0; i--) {
    const t = items[i].questionType || "mcq";
    if (t === "essay") essayIdx.push(i);
    else if (t === "short") shortIdx.push(i);
    else otherIdx.push(i);
  }
  const priorityIndices = [...essayIdx, ...shortIdx, ...otherIdx];
  const minAllowed =
    target >= items.length
      ? 1
      : Math.max(0.25, roundMarks(target / items.length));

  if (delta > 0) {
    const adjustPool =
      essayIdx.length + shortIdx.length > 0
        ? [...essayIdx, ...shortIdx]
        : priorityIndices;
    const wholeAdd = Math.floor(delta);
    const fracAdd = roundMarks(delta - wholeAdd);
    let remainingWhole = wholeAdd;
    let cursor = 0;
    while (remainingWhole > 0 && adjustPool.length > 0) {
      const idx = adjustPool[cursor % adjustPool.length];
      items[idx].marks = roundMarks(items[idx].marks + 1);
      remainingWhole -= 1;
      cursor++;
    }
    if (fracAdd > 0 && adjustPool.length > 0) {
      const idx = adjustPool[0];
      items[idx].marks = roundMarks(items[idx].marks + fracAdd);
    }
  } else {
    let toSubtract = roundMarks(-delta);
    for (const idx of priorityIndices) {
      if (toSubtract <= 0.005) break;
      const reducible = roundMarks(Math.max(0, items[idx].marks - minAllowed));
      if (reducible <= 0) continue;
      const take = Math.min(reducible, toSubtract);
      items[idx].marks = roundMarks(items[idx].marks - take);
      toSubtract = roundMarks(toSubtract - take);
    }
  }

  const finalSum = roundMarks(items.reduce((sum, q) => sum + q.marks, 0));
  const residual = roundMarks(target - finalSum);
  if (Math.abs(residual) >= 0.01) {
    let applied = false;
    for (const idx of priorityIndices) {
      const candidate = roundMarks(items[idx].marks + residual);
      if (candidate > 0) {
        items[idx].marks = candidate;
        applied = true;
        break;
      }
    }
    if (!applied) {
      const even = Math.max(0.25, roundMarks(target / items.length));
      for (let i = 0; i < items.length; i++) {
        items[i].marks = even;
      }
      const partialSum = roundMarks(even * (items.length - 1));
      const lastMark = roundMarks(target - partialSum);
      if (lastMark > 0) {
        items[items.length - 1].marks = lastMark;
      }
    }
  }

  return items;
}

function extractJsonArray(rawText: string): unknown[] {
  let cleaned = rawText.trim();
  const fencedMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    cleaned = fencedMatch[1].trim();
  } else {
    cleaned = cleaned
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const candidates: string[] = [];
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    const firstBracket = cleaned.indexOf("[");
    const lastBracket = cleaned.lastIndexOf("]");

    if (firstBrace !== -1 && lastBrace > firstBrace) {
      candidates.push(cleaned.slice(firstBrace, lastBrace + 1));
    }
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      candidates.push(cleaned.slice(firstBracket, lastBracket + 1));
    }

    let recovered = false;
    for (const slice of candidates) {
      try {
        parsed = JSON.parse(slice);
        recovered = true;
        break;
      } catch {
        // Try next candidate slice
      }
    }
    if (!recovered) {
      throw new Error("Model output did not contain valid JSON.");
    }
  }

  if (Array.isArray(parsed)) return parsed;
  if (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { questions?: unknown[] }).questions)
  ) {
    return (parsed as { questions: unknown[] }).questions;
  }
  throw new Error("Model output did not contain a questions array.");
}

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL_CHAIN = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
] as const;
const GROQ_VISION_MODEL = "qwen/qwen3.8-27b";

const MALAYALAM_STRICT_RULE =
  "Use ONLY pure Malayalam script (മലയാളം) and English technical terms where needed. Never mix Hindi, Gujarati, or other Indian scripts.";

function buildOcrPrompt(language: ExamLanguage, categoryId?: string): string {
  const usesMalayalam =
    language === "Malayalam" ||
    (language === "Bilingual" && categoryId !== "tamil-nadu");
  return `Transcribe ONLY the readable textbook/newspaper/study notes text visible in the attached cropped image(s) cleanly in plain text, preserving headings and facts. Do NOT invent text. If no readable text is visible, respond with exactly: NO_READABLE_TEXT${
    usesMalayalam ? ` ${MALAYALAM_STRICT_RULE}` : ""
  }`;
}

async function runVisionOcr({
  groqApiKey,
  geminiApiKey,
  attachedFiles,
  language,
  categoryId,
}: {
  groqApiKey?: string;
  geminiApiKey?: string;
  attachedFiles: AttachedFileInput[];
  language: ExamLanguage;
  categoryId?: string;
}): Promise<{ extractedText: string; modelUsed: string }> {
  const ocrPrompt = buildOcrPrompt(language, categoryId);
  let lastError: unknown = new Error("Vision OCR unavailable.");

  if (groqApiKey) {
    try {
      const response = await fetch(GROQ_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${groqApiKey}`,
        },
        body: JSON.stringify({
          model: GROQ_VISION_MODEL,
          reasoning_effort: "none",
          reasoning_format: "hidden",
          temperature: 0.1,
          max_tokens: 1800,
          messages: [
            {
              role: "user",
              content: [
                ...attachedFiles.map((f) => ({
                  type: "image_url",
                  image_url: { url: `data:${f.mimeType};base64,${f.data}` },
                })),
                { type: "text", text: ocrPrompt },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        const err = new Error(
          `Groq Vision (${GROQ_VISION_MODEL}) HTTP ${response.status}: ${errBody.slice(0, 240)}`
        ) as Error & { status?: number };
        err.status = response.status;
        throw err;
      }

      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const extractedText = (json.choices?.[0]?.message?.content || "").trim();
      if (!extractedText || extractedText === "NO_READABLE_TEXT") {
        const emptyErr = new Error(
          "No readable text found in selected crop."
        ) as Error & { status?: number };
        emptyErr.status = 422;
        throw emptyErr;
      }
      return { extractedText, modelUsed: GROQ_VISION_MODEL };
    } catch (err) {
      lastError = err;
      console.error(
        `[/api/generate] Groq Vision (${GROQ_VISION_MODEL}) OCR failed:`,
        err
      );
    }
  }

  if (geminiApiKey) {
    const genAI = new GoogleGenerativeAI(geminiApiKey);
    const parts: Array<
      string | { inlineData: { data: string; mimeType: string } }
    > = [];
    for (const fileItem of attachedFiles) {
      if (fileItem.data && fileItem.mimeType) {
        parts.push({
          inlineData: { data: fileItem.data, mimeType: fileItem.mimeType },
        });
      }
    }
    parts.push(ocrPrompt);

    for (const modelName of GEMINI_MODEL_CHAIN) {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: { temperature: 0.1, maxOutputTokens: 2048 },
      });
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = await model.generateContent(parts);
          const extractedText = result.response.text().trim();
          if (!extractedText || extractedText === "NO_READABLE_TEXT") {
            const emptyErr = new Error(
              "No readable text found in selected crop."
            ) as Error & { status?: number };
            emptyErr.status = 422;
            throw emptyErr;
          }
          return { extractedText, modelUsed: modelName };
        } catch (err) {
          lastError = err;
          console.error(
            `[/api/generate] Gemini OCR (${modelName}) attempt ${attempt + 1} failed:`,
            err
          );
          if (attempt === 0 && isTransientOverloadError(err)) {
            await sleep(TRANSIENT_RETRY_DELAY_MS);
            continue;
          }
          break;
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Vision OCR failed.");
}

function getRetryAfterMs(response: Response, defaultMs = 2200): number {
  const raw = response.headers.get("retry-after");
  if (!raw) return defaultMs;
  const sec = Number(raw);
  if (!Number.isNaN(sec) && sec > 0) {
    return Math.min(4500, Math.max(1200, Math.round(sec * 1000)));
  }
  return defaultMs;
}

async function generateWithGroq({
  groqApiKey,
  modelName,
  systemInstruction,
  prompt,
  maxOutputTokens,
  preset,
  allowedFormats,
  marksPerType,
  batchIndex,
  requireSourceFact = false,
}: {
  groqApiKey: string;
  modelName: string;
  systemInstruction: string;
  prompt: string;
  maxOutputTokens: number;
  preset: ExamCoursePreset;
  allowedFormats: QuestionType[];
  marksPerType: Partial<Record<QuestionType, number>>;
  batchIndex: number;
  requireSourceFact?: boolean;
}): Promise<{ questions: QuestionItem[]; modelUsed: string }> {
  let lastError: unknown = new Error(`Groq (${modelName}) failed.`);

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(GROQ_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${groqApiKey}`,
        },
        body: JSON.stringify({
          model: modelName,
          temperature: 0.3,
          max_tokens: maxOutputTokens,
          messages: [
            {
              role: "system",
              content: systemInstruction,
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        const errMsg = `Groq (${modelName}) HTTP ${response.status}: ${errBody.slice(0, 300)}`;
        console.error(
          `[/api/generate] Provider=groq Model=${modelName} Attempt=${attempt + 1} HTTP=${response.status} Body=${errBody.slice(0, 300)}`
        );
        const errObj = new Error(errMsg) as Error & { status?: number };
        errObj.status = response.status;
        if (attempt === 0 && (response.status === 429 || response.status === 503)) {
          await sleep(getRetryAfterMs(response));
          continue;
        }
        throw errObj;
      }

      const json = (await response.json()) as {
        choices?: Array<{
          finish_reason?: string | null;
          message?: { content?: string | null };
        }>;
      };
      const finishReason = json.choices?.[0]?.finish_reason || "unknown";
      const content = json.choices?.[0]?.message?.content;

      if (!content) {
        console.error(
          `[/api/generate] Provider=groq Model=${modelName} Attempt=${attempt + 1} EmptyContent FinishReason=${finishReason}`
        );
        throw new Error(`Groq (${modelName}) returned empty content.`);
      }

      if (finishReason === "length") {
        console.error(
          `[/api/generate] Provider=groq Model=${modelName} Attempt=${attempt + 1} TruncatedJSON finish_reason=length maxTokens=${maxOutputTokens} Preview=${content.slice(-160)}`
        );
      }

      let rawItems: unknown[];
      try {
        rawItems = extractJsonArray(content);
      } catch (parseErr) {
        console.error(
          `[/api/generate] Provider=groq Model=${modelName} Attempt=${attempt + 1} JSONParseError FinishReason=${finishReason} Preview=${content.slice(0, 300)}`,
          parseErr
        );
        throw parseErr;
      }

      const questions = sanitizeQuestions(
        rawItems,
        preset,
        allowedFormats,
        marksPerType,
        `ai-${Date.now()}-b${batchIndex + 1}`,
        requireSourceFact
      );
      if (questions.length === 0) {
        console.error(
          `[/api/generate] Provider=groq Model=${modelName} Attempt=${attempt + 1} ZeroVerifiedQuestions RawCount=${rawItems.length}`
        );
        throw new Error(
          `Groq (${modelName}) returned 0 verified questions (answer key or source_fact check failed).`
        );
      }
      return { questions, modelUsed: modelName };
    } catch (err) {
      lastError = err;
      const isTimeoutOrAbort =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      if (attempt === 0 && (isTimeoutOrAbort || isTransientOverloadError(err))) {
        console.error(
          `[/api/generate] Provider=groq Model=${modelName} Attempt=1 transient error, retrying after backoff:`,
          err
        );
        await sleep(2000);
        continue;
      }
      break;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Groq (${modelName}) failed.`);
}

async function enforceMalayalamPurity({
  questions,
  language,
  groqApiKey,
  geminiApiKey,
  modelUsed,
  preset,
  allowedFormats,
  marksPerType,
  batchIndex,
}: {
  questions: QuestionItem[];
  language: ExamLanguage;
  groqApiKey?: string;
  geminiApiKey?: string;
  modelUsed: string;
  preset: ExamCoursePreset;
  allowedFormats: QuestionType[];
  marksPerType: Partial<Record<QuestionType, number>>;
  batchIndex: number;
}): Promise<QuestionItem[]> {
  const isBilingualCheck =
    language === "Bilingual" && preset.categoryId !== "tamil-nadu";
  if (language !== "Malayalam" && !isBilingualCheck) {
    return questions;
  }
  if (!hasStrayIndicChars(questions, isBilingualCheck)) {
    return questions;
  }

  console.warn(
    `[/api/generate] Stray non-Malayalam Indic script detected in ${modelUsed}; running corrective rewrite.`
  );

  const rewriteSystem = `You are a Malayalam language proofreader. ${MALAYALAM_STRICT_RULE} Return ONLY raw JSON {"questions":[...]} with NO markdown.`;
  const rewritePrompt = `Rewrite Malayalam text fields strictly in pure Malayalam script (മലയാളം, Unicode U+0D00-U+0D7F) and English technical terms only. Remove ALL Hindi/Devanagari, Tamil, Gujarati, Bengali, Gurmukhi, Oriya, Telugu, and Kannada characters. Keep English fields in English, keep "source_fact", "questionType", "marks", and "answer_letter" unchanged, and ensure "correct_option_text" still matches the exact text of the winning option.
${JSON.stringify({ questions })}`;

  let candidate = questions;
  try {
    if (
      groqApiKey &&
      GROQ_MODEL_CHAIN.includes(modelUsed as (typeof GROQ_MODEL_CHAIN)[number])
    ) {
      const retry = await generateWithGroq({
        groqApiKey,
        modelName: modelUsed,
        systemInstruction: rewriteSystem,
        prompt: rewritePrompt,
        maxOutputTokens: 3200,
        preset,
        allowedFormats,
        marksPerType,
        batchIndex,
      });
      if (retry.questions.length > 0) {
        candidate = retry.questions;
      }
    } else if (geminiApiKey) {
      const genAI = new GoogleGenerativeAI(geminiApiKey);
      const model = genAI.getGenerativeModel({
        model: GEMINI_MODEL_CHAIN[0],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
          maxOutputTokens: 3200,
        },
      });
      const res = await model.generateContent([rewritePrompt]);
      const parsed = extractJsonArray(res.response.text());
      const cleaned = sanitizeQuestions(
        parsed,
        preset,
        allowedFormats,
        marksPerType,
        `ai-ml-${Date.now()}-b${batchIndex + 1}`
      );
      if (cleaned.length > 0) {
        candidate = cleaned;
      }
    }
  } catch (rewriteErr) {
    console.error("[/api/generate] Malayalam purity rewrite failed:", rewriteErr);
  }

  return hasStrayIndicChars(candidate, isBilingualCheck)
    ? sanitizeStrayIndicFromQuestions(candidate, isBilingualCheck)
    : candidate;
}

async function generateBatch({
  groqApiKey,
  geminiApiKey,
  text,
  language,
  preset,
  allowedFormats,
  marksPerType,
  totalMarks,
  batchCount,
  batchIndex,
  totalBatches,
  attachedFiles,
}: {
  groqApiKey?: string;
  geminiApiKey?: string;
  text: string;
  language: ExamLanguage;
  preset: ExamCoursePreset;
  allowedFormats: QuestionType[];
  marksPerType: Partial<Record<QuestionType, number>>;
  totalMarks?: number;
  batchCount: number;
  batchIndex: number;
  totalBatches: number;
  attachedFiles: AttachedFileInput[];
}): Promise<{ questions: QuestionItem[]; modelUsed: string }> {
  const usesMalayalam =
    language === "Malayalam" ||
    (language === "Bilingual" && preset.categoryId !== "tamil-nadu");
  const isBilingualPaired = language === "Bilingual";

  const languageGuide =
    language === "Malayalam"
      ? `Write everything in Malayalam Unicode. ${MALAYALAM_STRICT_RULE}`
      : language === "Tamil"
      ? "Write everything in Tamil Unicode."
      : language === "Bilingual"
      ? `Malayalam + English (Bilingual): keep pure Malayalam ONLY in *_ml fields and clean English ONLY in *_en fields. Never mix both languages inside the same field.${
          usesMalayalam ? ` ${MALAYALAM_STRICT_RULE}` : ""
        }`
      : "Write everything in clear academic English.";

  const systemInstruction = `ParikshaPro Exam Setter. Return ONLY a raw JSON object {"questions":[...]} with NO markdown fences and NO extra text.${
    usesMalayalam ? ` ${MALAYALAM_STRICT_RULE}` : ""
  }`;

  const batchNote =
    totalBatches > 1
      ? `Batch ${batchIndex + 1}/${totalBatches}: ${batchCount} unique questions.`
      : `Create ${batchCount} questions.`;

  const formatLabels = allowedFormats
    .map((f) => {
      const m = getDefaultMarkForType(f, preset, marksPerType);
      if (f === "mcq") return `mcq(${m}m)`;
      if (f === "fill_blank") return `fill_blank(${m}m, ________)`;
      if (f === "short") return `short(${m}m)`;
      return `essay(${m}m)`;
    })
    .join(", ");

  const formatRulesGuide = isBilingualPaired
    ? `Formats: ${formatLabels}.${
        typeof totalMarks === "number" && totalMarks > 0 && totalBatches === 1
          ? ` Total marks:${totalMarks}.`
          : ""
      } STRICT RULES: (1) Generate questions STRICTLY from the provided Source text ONLY — do NOT invent outside GK facts when Source text is provided. (2) For mcq fill 4 distinct options in options_ml[0..3] and options_en[0..3], include exact "source_fact" copied from Source, set "correct_option_text" to the EXACT verbatim winning string from options_en or options_ml, and set "answer_letter" strictly to "A"|"B"|"C"|"D" matching its 0-based index (0=A,1=B,2=C,3=D). (3) For non-mcq leave options_ml/options_en [] & put model answer in "correct_option_text".`
    : `Formats: ${formatLabels}.${
        typeof totalMarks === "number" && totalMarks > 0 && totalBatches === 1
          ? ` Total marks:${totalMarks}.`
          : ""
      } STRICT RULES: (1) Generate questions STRICTLY from the provided Source text ONLY — do NOT invent outside GK facts when Source text is provided. (2) For mcq fill 4 distinct strings in options[0..3], include exact "source_fact" copied from Source, set "correct_option_text" to the EXACT verbatim winning string from options[0..3], and set "answer_letter" strictly to "A"|"B"|"C"|"D" matching its 0-based index (0=A,1=B,2=C,3=D). (3) For non-mcq leave options [] & put model answer in "correct_option_text".`;

  const compactGuide = preset.aiPromptGuide.slice(0, 220);
  const compactText = text.slice(0, 4000);
  const defaultFirstMark = getDefaultMarkForType(
    allowedFormats[0],
    preset,
    marksPerType
  );

  const jsonSchemaTemplate = isBilingualPaired
    ? `{"questions":[{"question_ml":"...","question_en":"...","options_ml":["...","...","...","..."],"options_en":["...","...","...","..."],"source_fact":"exact quote from Source","correct_option_text":"verbatim winning option text","answer_letter":"A|B|C|D","explanation_ml":"...","explanation_en":"...","questionType":"${allowedFormats[0]}","marks":${defaultFirstMark}}]}`
    : `{"questions":[{"question":"...","options":["...","...","...","..."],"source_fact":"exact quote from Source","correct_option_text":"verbatim winning option text","answer_letter":"A|B|C|D","explanation":"...","questionType":"${allowedFormats[0]}","marks":${defaultFirstMark}}]}`;

  const prompt = `${batchNote} ${languageGuide}
Preset (${preset.name}): ${compactGuide}
${formatRulesGuide}
Keep explanations concise (1 short sentence). Raw JSON only:
${jsonSchemaTemplate}
Source: ${
    compactText
      ? compactText
      : attachedFiles.length > 1
      ? `Combine all ${attachedFiles.length} attached pages.`
      : "Use the attached page."
  }`;

  const tokensPerQuestion =
    language === "Bilingual"
      ? 380
      : allowedFormats.includes("essay") || allowedFormats.includes("short")
      ? 250
      : 210;
  const maxOutputTokens = Math.min(
    isBilingualPaired ? 4500 : 3400,
    Math.max(isBilingualPaired ? 1600 : 1100, batchCount * tokensPerQuestion + 400)
  );

  let lastError: unknown = new Error("All AI providers failed.");

  // If attached images are present and Groq is configured, run Qwen Vision OCR first
  // so fast Groq text models (openai/gpt-oss-120b -> openai/gpt-oss-20b) can generate cleanly.
  let effectivePrompt = prompt;
  let groqReadyWithText = attachedFiles.length === 0;

  if (groqApiKey && attachedFiles.length > 0 && batchIndex === 0) {
    try {
      const ocrRes = await runVisionOcr({
        groqApiKey,
        geminiApiKey: undefined,
        attachedFiles,
        language,
        categoryId: preset.categoryId,
      });
      const combinedSource = [compactText, ocrRes.extractedText]
        .filter(Boolean)
        .join("\n\n")
        .slice(0, 4500);
      effectivePrompt = `${batchNote} ${languageGuide}
Preset (${preset.name}): ${compactGuide}
${formatRulesGuide}
Keep explanations concise (1 short sentence). Raw JSON only:
${jsonSchemaTemplate}
Source: ${combinedSource}`;
      groqReadyWithText = true;
    } catch (visionErr) {
      lastError = visionErr;
      // Leave groqReadyWithText = false unless text already exists and Gemini is absent.
      groqReadyWithText = !geminiApiKey && Boolean(compactText);
    }
  } else if (groqApiKey && !geminiApiKey && Boolean(compactText)) {
    groqReadyWithText = true;
  }

  const hasStrictSource = Boolean(compactText);

  // 1 & 2. Primary Groq chain (openai/gpt-oss-120b -> openai/gpt-oss-20b)
  if (groqApiKey && groqReadyWithText) {
    for (const groqModel of GROQ_MODEL_CHAIN) {
      try {
        const res = await generateWithGroq({
          groqApiKey,
          modelName: groqModel,
          systemInstruction,
          prompt: effectivePrompt,
          maxOutputTokens,
          preset,
          allowedFormats,
          marksPerType,
          batchIndex,
          requireSourceFact: hasStrictSource,
        });
        const purified = await enforceMalayalamPurity({
          questions: res.questions,
          language,
          groqApiKey,
          geminiApiKey,
          modelUsed: res.modelUsed,
          preset,
          allowedFormats,
          marksPerType,
          batchIndex,
        });
        return { questions: purified, modelUsed: res.modelUsed };
      } catch (groqErr) {
        lastError = groqErr;
        console.error(
          `[/api/generate] Groq (${groqModel}) failed:`,
          groqErr
        );
      }
    }
  }

  // 3. Fallback: Gemini handler (gemini-3.8-flash -> gemini-3.5-flash-lite)
  if (geminiApiKey) {
    const genAI = new GoogleGenerativeAI(geminiApiKey);
    const parts: Array<
      string | { inlineData: { data: string; mimeType: string } }
    > = [];

    for (const fileItem of attachedFiles) {
      if (fileItem.data && fileItem.mimeType) {
        parts.push({
          inlineData: {
            data: fileItem.data,
            mimeType: fileItem.mimeType,
          },
        });
      }
    }
    parts.push(prompt);

    for (const modelName of GEMINI_MODEL_CHAIN) {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.3,
          maxOutputTokens,
        },
      });

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = await model.generateContent(parts);
          const responseText = result.response.text();
          const rawItems = extractJsonArray(responseText);
          const questions = sanitizeQuestions(
            rawItems,
            preset,
            allowedFormats,
            marksPerType,
            `ai-${Date.now()}-b${batchIndex + 1}`,
            hasStrictSource
          );
          if (questions.length === 0) {
            throw new Error(
              `${modelName} returned 0 verified questions (answer key or source_fact check failed).`
            );
          }
          const purified = await enforceMalayalamPurity({
            questions,
            language,
            groqApiKey,
            geminiApiKey,
            modelUsed: modelName,
            preset,
            allowedFormats,
            marksPerType,
            batchIndex,
          });
          return { questions: purified, modelUsed: modelName };
        } catch (err) {
          lastError = err;
          console.error(
            `[/api/generate] Model ${modelName} attempt ${attempt + 1} failed:`,
            err
          );
          if (attempt === 0 && isTransientOverloadError(err)) {
            await sleep(TRANSIENT_RETRY_DELAY_MS);
            continue;
          }
          break;
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All AI providers failed.");
}

export async function POST(request: NextRequest) {
  let payload: GeneratePayload = {};

  try {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      payload.text = String(formData.get("text") || "");
      payload.language = normalizeLanguage(formData.get("language"));
      const rawPattern = formData.get("pattern");
      payload.courseId = resolveCourseId(formData.get("courseId"), rawPattern);
      payload.pattern = String(rawPattern || "");
      payload.instituteId = String(formData.get("instituteId") || "").trim();
      payload.email = String(formData.get("email") || "").trim();
      const rawSub = formData.get("subscription");
      if (typeof rawSub === "string" && rawSub.trim()) {
        try {
          payload.subscription = JSON.parse(rawSub) as Partial<InstituteSubscription>;
        } catch {
          // Ignore malformed subscription JSON
        }
      }
      payload.count = normalizeCount(formData.get("count"));
      const rawFormats = formData.get("formats");
      if (rawFormats) {
        payload.formats = normalizeFormats(rawFormats);
      }
      const rawMarksPerType = formData.get("marksPerType");
      if (rawMarksPerType) {
        payload.marksPerType = normalizeMarksPerType(rawMarksPerType);
      }
      const rawTotalMarks = Number(formData.get("totalMarks"));
      if (!Number.isNaN(rawTotalMarks) && rawTotalMarks > 0) {
        payload.totalMarks = rawTotalMarks;
      }

      const uploadedFiles = [
        ...formData.getAll("file"),
        ...formData.getAll("files"),
      ].filter((item): item is File => item instanceof File && item.size > 0);

      if (uploadedFiles.length > 0) {
        const converted = await Promise.all(
          uploadedFiles.map(async (f) => {
            const arrayBuffer = await f.arrayBuffer();
            return {
              data: Buffer.from(arrayBuffer).toString("base64"),
              mimeType: f.type || "image/jpeg",
              fileName: f.name,
            };
          })
        );
        payload.files = converted;
        payload.fileBase64 = converted[0].data;
        payload.fileMimeType = converted[0].mimeType;
        payload.fileName = converted[0].fileName;
      }
    } else {
      const json = (await request.json()) as GeneratePayload;
      payload = {
        mode: json.mode === "ocr" ? "ocr" : "generate",
        batchIndex:
          typeof json.batchIndex === "number" ? json.batchIndex : undefined,
        batchGroupId:
          typeof json.batchGroupId === "string"
            ? json.batchGroupId.trim()
            : undefined,
        text: typeof json.text === "string" ? json.text : "",
        language: normalizeLanguage(json.language),
        courseId: resolveCourseId(json.courseId, json.pattern),
        pattern: typeof json.pattern === "string" ? json.pattern : "",
        instituteId:
          typeof json.instituteId === "string" ? json.instituteId.trim() : "",
        email: typeof json.email === "string" ? json.email.trim() : "",
        subscription:
          json.subscription && typeof json.subscription === "object"
            ? json.subscription
            : undefined,
        count: normalizeCount(json.count),
        formats: json.formats ? normalizeFormats(json.formats) : undefined,
        marksPerType: json.marksPerType
          ? normalizeMarksPerType(json.marksPerType)
          : undefined,
        totalMarks:
          typeof json.totalMarks === "number" && json.totalMarks > 0
            ? json.totalMarks
            : undefined,
        fileBase64:
          typeof json.fileBase64 === "string" ? json.fileBase64 : undefined,
        fileMimeType:
          typeof json.fileMimeType === "string"
            ? json.fileMimeType
            : undefined,
        fileName: typeof json.fileName === "string" ? json.fileName : undefined,
        files: Array.isArray(json.files) ? json.files : undefined,
      };
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  // Trial & Subscription Gate Check (authoritative Firestore check if configured, else payload subscription)
  let subscriptionToCheck = payload.subscription;
  let resolvedEmail = payload.email;
  if (payload.instituteId) {
    const cloudInst = await fetchInstituteFromFirestore(payload.instituteId);
    if (cloudInst?.subscription) {
      subscriptionToCheck = cloudInst.subscription;
      resolvedEmail = cloudInst.email || resolvedEmail;
    }
  }
  if (subscriptionToCheck) {
    const gate = evaluateTrialSubscription(
      subscriptionToCheck,
      new Date(),
      resolvedEmail
    );
    if (gate.isLocked) {
      return NextResponse.json(
        {
          error: "TRIAL_EXPIRED",
          message:
            gate.reason ||
            "Your 3-day free trial or paper limit has expired. Please upgrade to continue.",
          subscriptionBlocked: true,
        },
        { status: 403 }
      );
    }
  }

  const language = payload.language || "Malayalam";
  const preset = getExamPresetById(payload.courseId);
  const count = payload.count || 5;
  const allowedFormats =
    payload.formats && payload.formats.length > 0
      ? payload.formats
      : preset.defaultFormats;
  const marksPerType = payload.marksPerType || {};
  const totalMarks = payload.totalMarks;
  const text = (payload.text || "").trim();

  const attachedFiles: AttachedFileInput[] = [];
  if (Array.isArray(payload.files)) {
    for (const item of payload.files) {
      const rawData = item?.data || item?.base64;
      if (typeof rawData === "string" && rawData.trim()) {
        const cleanData = stripBase64Prefix(rawData);
        const normalizedMime =
          item?.mimeType === "application/pdf"
            ? "application/pdf"
            : "image/jpeg";
        if (cleanData) {
          attachedFiles.push({
            data: cleanData,
            mimeType: normalizedMime,
            fileName: item?.fileName,
          });
        }
      }
    }
  }
  if (attachedFiles.length === 0 && payload.fileBase64) {
    const cleanSingle = stripBase64Prefix(payload.fileBase64);
    const normalizedSingleMime =
      payload.fileMimeType === "application/pdf"
        ? "application/pdf"
        : "image/jpeg";
    if (cleanSingle) {
      attachedFiles.push({
        data: cleanSingle,
        mimeType: normalizedSingleMime,
        fileName: payload.fileName,
      });
    }
  }

  if (!text && attachedFiles.length === 0) {
    return NextResponse.json(
      {
        error:
          "Please upload an image/PDF page or paste syllabus text/topics.",
      },
      { status: 400 }
    );
  }

  // Lightweight cooldown + daily cap guard for demo / non-owner requests
  const rateLimit = await checkAndConsumeDemoQuota(request, {
    instituteId: payload.instituteId,
    email: resolvedEmail || payload.email,
    subscription: subscriptionToCheck,
    isOcrOnly: payload.mode === "ocr",
    batchIndex: payload.batchIndex,
    batchGroupId: payload.batchGroupId,
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: "DEMO_RATE_LIMIT",
        rateLimited: true,
        reason: rateLimit.reason,
        retryAfterSeconds: rateLimit.retryAfterSeconds,
        message: rateLimit.message,
      },
      {
        status: 429,
        headers: rateLimit.retryAfterSeconds
          ? { "Retry-After": String(rateLimit.retryAfterSeconds) }
          : undefined,
      }
    );
  }

  const groqApiKey = process.env.GROQ_API_KEY?.trim();
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();

  if (payload.mode === "ocr") {
    if (attachedFiles.length === 0) {
      return NextResponse.json(
        { error: "MISSING_IMAGE", message: "Please attach a cropped page image to read." },
        { status: 400 }
      );
    }
    if (!groqApiKey && !geminiApiKey) {
      return NextResponse.json(
        {
          error: "MISSING_API_KEY",
          message: "Vision OCR unavailable: neither GROQ_API_KEY nor GEMINI_API_KEY is configured.",
        },
        { status: 503 }
      );
    }
    try {
      const ocrResult = await runVisionOcr({
        groqApiKey,
        geminiApiKey,
        attachedFiles,
        language,
        categoryId: preset.categoryId,
      });
      return NextResponse.json({
        extractedText: ocrResult.extractedText,
        model: ocrResult.modelUsed,
      });
    } catch (err) {
      console.error("[/api/generate] Vision OCR failed:", err);
      const errWithStatus = err as Error & { status?: number };
      const status =
        typeof errWithStatus?.status === "number" && errWithStatus.status >= 400
          ? errWithStatus.status
          : 502;
      const reason =
        err instanceof Error && err.message
          ? err.message
          : "Could not read text from the selected crop.";
      return NextResponse.json(
        {
          error: status === 422 ? "NO_READABLE_TEXT" : "OCR_FAILED",
          message: reason,
        },
        { status }
      );
    }
  }

  if (!groqApiKey && !geminiApiKey) {
    return NextResponse.json(
      {
        error: "MISSING_API_KEY",
        message:
          "Question generation failed: neither GROQ_API_KEY nor GEMINI_API_KEY is configured on the server.",
      },
      { status: 503 }
    );
  }

  try {
    const maxBatchSize = 10;
    const batchSizes: number[] = [];
    let remaining = count;
    while (remaining > 0) {
      const size = Math.min(maxBatchSize, remaining);
      batchSizes.push(size);
      remaining -= size;
    }

    const batchResults: Array<{ questions: QuestionItem[]; modelUsed: string }> =
      [];
    for (let idx = 0; idx < batchSizes.length; idx++) {
      const batchResult = await generateBatch({
        groqApiKey,
        geminiApiKey,
        text,
        language,
        preset,
        allowedFormats,
        marksPerType,
        totalMarks,
        batchCount: batchSizes[idx],
        batchIndex: idx,
        totalBatches: batchSizes.length,
        attachedFiles,
      });
      batchResults.push(batchResult);
    }

    const combined = batchResults
      .flatMap((batch) => batch.questions)
      .slice(0, count);
    const usedModel = batchResults[0]?.modelUsed || GROQ_MODEL_CHAIN[0];

    if (combined.length === 0) {
      throw new Error("AI returned 0 valid questions.");
    }

    const reconciled = reconcileTotalMarks(
      combined,
      totalMarks,
      preset,
      marksPerType
    );
    const actualTotalMarks = roundMarks(
      reconciled.reduce((sum, q) => sum + (q.marks || 1), 0)
    );

    return NextResponse.json({
      questions: reconciled,
      totalMarks: actualTotalMarks,
      preset: {
        id: preset.id,
        name: preset.name,
        categoryLabel: preset.categoryLabel,
        positiveMark: preset.positiveMark,
        negativeMark: preset.negativeMark,
      },
      usedFallback: false,
      model: usedModel,
    });
  } catch (err) {
    console.error("[/api/generate] All AI providers failed:", err);
    const errWithStatus = err as Error & { status?: number };
    const reason =
      err instanceof Error && err.message
        ? err.message
        : "AI generation failed.";
    if (isTransientOverloadError(err)) {
      return NextResponse.json(
        {
          error: "HIGH_DEMAND",
          transientOverload: true,
          message: `High demand right now (${reason}) — please wait 10 seconds and tap Retry.`,
        },
        { status: 429 }
      );
    }
    const status =
      typeof errWithStatus?.status === "number" && errWithStatus.status >= 400
        ? errWithStatus.status
        : 502;
    return NextResponse.json(
      {
        error: "GENERATION_FAILED",
        message: `Generation failed (HTTP ${status}): ${reason}`,
      },
      { status }
    );
  }
}
