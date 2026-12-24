import { NextRequest, NextResponse } from "next/server";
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
import { runZeroCostOcr, type SarvamContentType } from "@/lib/free-ocr";
import {
  repairEscapedLatexControlChars,
  sanitizeQuestionLatex,
} from "@/lib/latex-sanitizer";
import { assessOcrTextQuality } from "@/lib/ocr-quality";
import { checkAndConsumeDemoQuota } from "@/lib/rate-limit";
import { evaluateTrialSubscription } from "@/lib/trial";
import {
  assertCanMutateContent,
  checkAndConsumeQuota,
} from "@/lib/usage-quota-store";
import {
  CbtQuestionType,
  ExamLanguage,
  ExamPattern,
  InstituteSubscription,
  OptionKey,
  QuestionItem,
  QuestionType,
  QuizDifficultyMix,
  SelectiveQuizFormat,
  SubjectMode,
} from "@/types/schema";

export const maxDuration = 60;

interface AttachedFileInput {
  data: string;
  mimeType: string;
  fileName?: string;
}

interface GeneratePayload {
  mode?: "generate" | "ocr";
  contentType?: SarvamContentType;
  batchIndex?: number;
  batchGroupId?: string;
  text?: string;
  language?: ExamLanguage;
  pattern?: ExamPattern;
  courseId?: string;
  subjectMode?: SubjectMode;
  difficultyMix?: QuizDifficultyMix;
  quizQuestionStyles?: SelectiveQuizFormat[];
  cbtQuestionTypes?: CbtQuestionType[];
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

    const rawCbtType = String(item.cbtType || "")
      .trim()
      .toUpperCase();
    const cbtType: CbtQuestionType | undefined =
      rawCbtType === "NUMERICAL_VALUE"
        ? "NUMERICAL_VALUE"
        : rawCbtType === "MSQ"
        ? "MSQ"
        : questionType === "mcq"
        ? "MCQ"
        : undefined;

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
    let verifiedCorrectOptions: OptionKey[] | undefined;
    let parsedNumericalAnswer:
      | { value: number; tolerance?: number; isIntegerOnly?: boolean }
      | undefined;

    if (cbtType === "NUMERICAL_VALUE") {
      options = { A: "", B: "", C: "", D: "" };
      const rawNumObj =
        item.numericalAnswer && typeof item.numericalAnswer === "object"
          ? (item.numericalAnswer as Record<string, unknown>)
          : null;
      const candidateVal =
        typeof rawNumObj?.value === "number" && Number.isFinite(rawNumObj.value)
          ? rawNumObj.value
          : Number(
              String(
                correctOptionText ||
                  item.answer ||
                  item.correctAnswer ||
                  ""
              ).replace(/[^0-9.+-]/g, "")
            );
      if (!Number.isFinite(candidateVal)) {
        console.warn(
          `[/api/generate] Rejected NUMERICAL_VALUE Q${i + 1}: invalid numeric answer.`
        );
        continue;
      }
      const tolerance =
        typeof rawNumObj?.tolerance === "number" &&
        Number.isFinite(rawNumObj.tolerance) &&
        rawNumObj.tolerance >= 0
          ? rawNumObj.tolerance
          : 0;
      const isIntegerOnly =
        typeof rawNumObj?.isIntegerOnly === "boolean"
          ? rawNumObj.isIntegerOnly
          : Number.isInteger(candidateVal);
      parsedNumericalAnswer = {
        value: candidateVal,
        tolerance,
        isIntegerOnly,
      };
      correctAnswer = String(candidateVal);
      verifiedOptionText = correctAnswer;
    } else if (cbtType === "MSQ") {
      if (hasPairedOpts) {
        options = {
          A: formatPairedText(optsMl[0], optsEn[0]),
          B: formatPairedText(optsMl[1], optsEn[1]),
          C: formatPairedText(optsMl[2], optsEn[2]),
          D: formatPairedText(optsMl[3], optsEn[3]),
        };
      } else if (singleOpts.every(Boolean)) {
        options = {
          A: singleOpts[0],
          B: singleOpts[1],
          C: singleOpts[2],
          D: singleOpts[3],
        };
      } else {
        console.warn(
          `[/api/generate] Rejected MSQ Q${i + 1}: incomplete options[0..3].`
        );
        continue;
      }
      const rawKeys = Array.isArray(item.correctOptions)
        ? item.correctOptions
        : String(item.answer_letter || item.correctAnswer || correctOptionText)
            .toUpperCase()
            .split(/[\s,;/]+/);
      const cleanKeys = Array.from(
        new Set(
          rawKeys
            .map((k) => String(k).trim().toUpperCase())
            .filter((k): k is OptionKey =>
              OPTION_LETTERS.includes(k as OptionKey)
            )
        )
      ).sort();
      if (cleanKeys.length === 0) {
        console.warn(
          `[/api/generate] Rejected MSQ Q${i + 1}: no valid correctOptions.`
        );
        continue;
      }
      verifiedCorrectOptions = cleanKeys;
      verifiedLetter = cleanKeys[0];
      correctAnswer = cleanKeys[0];
      verifiedOptionText = cleanKeys.join(", ");
    } else if (questionType === "mcq") {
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

    const solutionSteps = Array.isArray(item.solution_steps)
      ? item.solution_steps
          .map((step) =>
            typeof step === "string"
              ? repairEscapedLatexControlChars(step.trim())
              : ""
          )
          .filter(Boolean)
      : [];

    const normalizedQuestion = sanitizeQuestionLatex({
      id: `${prefix}-${sanitized.length + 1}`,
      question: combinedQuestion,
      options,
      correctAnswer,
      explanation,
      questionType,
      ...(cbtType ? { cbtType } : {}),
      ...(verifiedCorrectOptions ? { correctOptions: verifiedCorrectOptions } : {}),
      ...(parsedNumericalAnswer ? { numericalAnswer: parsedNumericalAnswer } : {}),
      marks,
      ...(sourceFact ? { source_fact: sourceFact } : {}),
      ...(verifiedOptionText ? { correct_option_text: verifiedOptionText } : {}),
      ...(verifiedLetter ? { answer_letter: verifiedLetter } : {}),
      ...(solutionSteps.length > 0 ? { solution_steps: solutionSteps } : {}),
      ...(qMl && qEn ? { question_ml: qMl, question_en: qEn } : {}),
      ...(questionType === "mcq" && cbtType !== "NUMERICAL_VALUE" && hasPairedOpts
        ? { options_ml: optsMl, options_en: optsEn }
        : {}),
      ...(qMl && qEn ? { answer: correctAnswer } : {}),
      ...(expMl && expEn
        ? { explanation_ml: expMl, explanation_en: expEn }
        : {}),
    });

    sanitized.push(normalizedQuestion);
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

function escapeInvalidJsonBackslashes(jsonStr: string): string {
  // Preserve valid JSON escapes (\", \\, \/, \b, \f, \n, \r, \t, \uXXXX);
  // double-escape raw LaTeX escapes like \ce, \sqrt, \frac, \alpha that break JSON.parse.
  return jsonStr.replace(/\\([^"\\/bfnrtu])/g, "\\\\$1");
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
    const candidates: string[] = [escapeInvalidJsonBackslashes(cleaned)];
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    const firstBracket = cleaned.indexOf("[");
    const lastBracket = cleaned.lastIndexOf("]");

    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const slice = cleaned.slice(firstBrace, lastBrace + 1);
      candidates.push(slice);
      candidates.push(escapeInvalidJsonBackslashes(slice));
    }
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      const slice = cleaned.slice(firstBracket, lastBracket + 1);
      candidates.push(slice);
      candidates.push(escapeInvalidJsonBackslashes(slice));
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

interface GeminiRestCandidatePart {
  text?: string;
  thought?: boolean;
}

interface GeminiRestResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiRestCandidatePart[];
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

async function callGeminiV1BetaJson({
  geminiApiKey,
  modelName,
  prompt,
  temperature,
  maxOutputTokens,
  timeoutMs = 40000,
}: {
  geminiApiKey: string;
  modelName: string;
  prompt: string;
  temperature: number;
  maxOutputTokens: number;
  timeoutMs?: number;
}): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName
  )}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
  const thinkingLevel =
    modelName === "gemini-3.5-flash-lite" ? "minimal" : "low";

  const makeBody = (includeThinkingConfig: boolean) => ({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature,
      maxOutputTokens,
      ...(includeThinkingConfig ? { thinkingConfig: { thinkingLevel } } : {}),
    },
  });

  const runFetch = async (includeThinkingConfig: boolean) => {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(makeBody(includeThinkingConfig)),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const rawBody = await res.text();
    let parsedBody: GeminiRestResponse | null = null;
    try {
      parsedBody = rawBody ? (JSON.parse(rawBody) as GeminiRestResponse) : null;
    } catch {
      parsedBody = null;
    }
    return { res, rawBody, parsedBody };
  };

  let attemptRes = await runFetch(true);
  if (
    attemptRes.res.status === 400 &&
    /thinking/i.test(attemptRes.parsedBody?.error?.message || attemptRes.rawBody)
  ) {
    attemptRes = await runFetch(false);
  }

  if (!attemptRes.res.ok) {
    const msg =
      attemptRes.parsedBody?.error?.message ||
      attemptRes.rawBody.slice(0, 240) ||
      `HTTP ${attemptRes.res.status}`;
    const err = new Error(
      `[Gemini ${modelName}] HTTP ${attemptRes.res.status}: ${msg}`
    ) as Error & { status?: number };
    err.status = attemptRes.res.status;
    throw err;
  }

  const parts = attemptRes.parsedBody?.candidates?.[0]?.content?.parts || [];
  const textOut = parts
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();

  if (!textOut) {
    throw new Error(`[Gemini ${modelName}] Empty JSON candidate response.`);
  }
  return textOut;
}

const MALAYALAM_STRICT_RULE =
  "Use ONLY pure Malayalam script (മലയാളം) and English technical terms where needed. Never mix Hindi, Gujarati, or other Indian scripts.";

async function enforceMalayalamPurity({
  questions,
  language,
  geminiApiKey,
  modelUsed,
  preset,
  allowedFormats,
  marksPerType,
  batchIndex,
}: {
  questions: QuestionItem[];
  language: ExamLanguage;
  geminiApiKey: string;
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

  const rewritePrompt = `You are a Malayalam language proofreader. ${MALAYALAM_STRICT_RULE} Return ONLY raw JSON {"questions":[...]} with NO markdown.
Rewrite Malayalam text fields strictly in pure Malayalam script (മലയാളം, Unicode U+0D00-U+0D7F) and English technical terms only. Remove ALL Hindi/Devanagari, Tamil, Gujarati, Bengali, Gurmukhi, Oriya, Telugu, and Kannada characters. Keep English fields in English, keep any $...$ LaTeX / \\ce{...} chemistry formulas, "solution_steps", "source_fact", "questionType", "marks", and "answer_letter" intact, and ensure "correct_option_text" still matches the exact text of the winning option.
${JSON.stringify({ questions })}`;

  let candidate = questions;
  try {
    const rawRewrite = await callGeminiV1BetaJson({
      geminiApiKey,
      modelName: GEMINI_MODEL_CHAIN[0],
      prompt: rewritePrompt,
      temperature: 0.2,
      maxOutputTokens: 3400,
    });
    const parsed = extractJsonArray(rawRewrite);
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
  } catch (rewriteErr) {
    console.error("[/api/generate] Malayalam purity rewrite failed:", rewriteErr);
  }

  return hasStrayIndicChars(candidate, isBilingualCheck)
    ? sanitizeStrayIndicFromQuestions(candidate, isBilingualCheck)
    : candidate;
}

async function generateBatch({
  geminiApiKey,
  text,
  language,
  preset,
  subjectMode,
  difficultyMix,
  quizQuestionStyles,
  cbtQuestionTypes,
  allowedFormats,
  marksPerType,
  totalMarks,
  batchCount,
  batchIndex,
  totalBatches,
}: {
  geminiApiKey: string;
  text: string;
  language: ExamLanguage;
  preset: ExamCoursePreset;
  subjectMode: SubjectMode;
  difficultyMix?: QuizDifficultyMix;
  quizQuestionStyles?: SelectiveQuizFormat[];
  cbtQuestionTypes?: CbtQuestionType[];
  allowedFormats: QuestionType[];
  marksPerType: Partial<Record<QuestionType, number>>;
  totalMarks?: number;
  batchCount: number;
  batchIndex: number;
  totalBatches: number;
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

  const latexRules =
    "LATEX & CHEMISTRY: Write all equations, fractions, powers, roots, Greek symbols, and scientific units using KaTeX $...$ (inline) or $$...$$ (display), e.g., $x = \\\\frac{-b \\\\pm \\\\sqrt{b^2-4ac}}{2a}$, $10^{-3}\\\\text{ mol L}^{-1}$. Write all chemical formulas, ions, and reactions using mhchem inside $...$, e.g., $\\\\ce{2H2 + O2 -> 2H2O}$, $\\\\ce{SO4^{2-}}$. Double-escape all backslashes in JSON strings.";

  const pcmStepRules =
    subjectMode === "pcm_numerical"
      ? `PCM NUMERICAL MODE ACTIVE: For every physics/chemistry/math numerical, equation, or reaction problem, populate "solution_steps" as an array of 4-5 clear step strings following ["Given: ...", "Formula: $...$", "Substitution: $...$", "Calculation: $...$", "Final Answer: ..."] using KaTeX $...$ and \\\\ce{...}.`
      : `If a question involves a multi-step calculation or chemical equation, you may optionally include concise "solution_steps": ["Given: ...", "Formula: $...$", "Final Answer: ..."].`;

  const formatRulesGuide = isBilingualPaired
    ? `Formats: ${formatLabels}.${
        typeof totalMarks === "number" && totalMarks > 0 && totalBatches === 1
          ? ` Total marks:${totalMarks}.`
          : ""
      } STRICT RULES: (1) Generate questions STRICTLY from the provided Source text ONLY — do NOT invent outside GK facts when Source text is provided. (2) For mcq fill 4 distinct options in options_ml[0..3] and options_en[0..3], include exact "source_fact" copied from Source, set "correct_option_text" to the EXACT verbatim winning string from options_en or options_ml, and set "answer_letter" strictly to "A"|"B"|"C"|"D" matching its 0-based index (0=A,1=B,2=C,3=D). (3) For non-mcq leave options_ml/options_en [] & put model answer in "correct_option_text". ${latexRules} ${pcmStepRules}`
    : `Formats: ${formatLabels}.${
        typeof totalMarks === "number" && totalMarks > 0 && totalBatches === 1
          ? ` Total marks:${totalMarks}.`
          : ""
      } STRICT RULES: (1) Generate questions STRICTLY from the provided Source text ONLY — do NOT invent outside GK facts when Source text is provided. (2) For mcq fill 4 distinct strings in options[0..3], include exact "source_fact" copied from Source, set "correct_option_text" to the EXACT verbatim winning string from options[0..3], and set "answer_letter" strictly to "A"|"B"|"C"|"D" matching its 0-based index (0=A,1=B,2=C,3=D). (3) For non-mcq leave options [] & put model answer in "correct_option_text". ${latexRules} ${pcmStepRules}`;

  const styleGuideParts: string[] = [];
  if (difficultyMix) {
    styleGuideParts.push(`DIFFICULTY: ${difficultyMix.toUpperCase()} level mix.`);
  }
  if (Array.isArray(quizQuestionStyles) && quizQuestionStyles.length > 0) {
    const labels: Record<SelectiveQuizFormat, string> = {
      direct_mcq: "Direct Concept MCQ",
      statement_i_ii: "Statement I & Statement II MCQs",
      assertion_reason: "Assertion (A) & Reason (R) MCQs",
      match_following: "Match the Following (List I & II) MCQs",
      numerical: "Numerical Calculation / Formula-based MCQs",
    };
    styleGuideParts.push(
      `QUESTION STYLES: Distribute questions across [${quizQuestionStyles
        .map((s) => labels[s] || s)
        .join(", ")}] keeping questionType="mcq".`
    );
  }
  if (Array.isArray(cbtQuestionTypes) && cbtQuestionTypes.length > 0) {
    const wantsMsq = cbtQuestionTypes.includes("MSQ");
    const wantsNum = cbtQuestionTypes.includes("NUMERICAL_VALUE");
    if (wantsMsq || wantsNum) {
      const parts: string[] = [];
      if (cbtQuestionTypes.includes("MCQ")) parts.push(`"MCQ" (single answer)`);
      if (wantsMsq) {
        parts.push(
          `"MSQ" (multiple correct options: set "cbtType":"MSQ", "correctOptions":["A","C"] with 2-3 correct letters, and "correct_option_text":"A, C")`
        );
      }
      if (wantsNum) {
        parts.push(
          `"NUMERICAL_VALUE" (NAT/NVT/TITA numeric answer: set "cbtType":"NUMERICAL_VALUE", "options":[], "numericalAnswer":{"value":12.5,"tolerance":0.1,"isIntegerOnly":false}, and "correct_option_text":"12.5")`
        );
      }
      styleGuideParts.push(`CBT QUESTION TYPES: Mix across ${parts.join("; ")}.`);
    }
  }
  const selectiveStyleNote =
    styleGuideParts.length > 0 ? ` ${styleGuideParts.join(" ")}` : "";

  const compactGuide = preset.aiPromptGuide.slice(0, 220);
  const compactText = text.slice(0, 6000);
  const defaultFirstMark = getDefaultMarkForType(
    allowedFormats[0],
    preset,
    marksPerType
  );
  const solutionStepsSchemaBit =
    subjectMode === "pcm_numerical"
      ? `,"solution_steps":["Given: ...","Formula: $...$","Substitution: $...$","Calculation: $...$","Final Answer: ..."]`
      : "";

  const jsonSchemaTemplate = isBilingualPaired
    ? `{"questions":[{"question_ml":"...","question_en":"...","options_ml":["...","...","...","..."],"options_en":["...","...","...","..."],"source_fact":"exact quote from Source","correct_option_text":"verbatim winning option text","answer_letter":"A|B|C|D","explanation_ml":"...","explanation_en":"..."${solutionStepsSchemaBit},"questionType":"${allowedFormats[0]}","marks":${defaultFirstMark}}]}`
    : `{"questions":[{"question":"...","options":["...","...","...","..."],"source_fact":"exact quote from Source","correct_option_text":"verbatim winning option text","answer_letter":"A|B|C|D","explanation":"..."${solutionStepsSchemaBit},"questionType":"${allowedFormats[0]}","marks":${defaultFirstMark}}]}`;

  const prompt = `${systemInstruction}
${batchNote} ${languageGuide}
Preset (${preset.name}): ${compactGuide}
${formatRulesGuide}${selectiveStyleNote}
Keep explanations concise (1 short sentence). Raw JSON only:
${jsonSchemaTemplate}
Source: ${compactText}`;

  const tokensPerQuestion =
    subjectMode === "pcm_numerical"
      ? language === "Bilingual"
        ? 460
        : 340
      : language === "Bilingual"
      ? 380
      : allowedFormats.includes("essay") || allowedFormats.includes("short")
      ? 260
      : 220;
  const maxOutputTokens = Math.min(
    subjectMode === "pcm_numerical" || isBilingualPaired ? 5200 : 3600,
    Math.max(
      subjectMode === "pcm_numerical" || isBilingualPaired ? 1800 : 1200,
      batchCount * tokensPerQuestion + 450
    )
  );

  let lastError: unknown = new Error("Gemini generation failed.");

  // Stage 2: Text-only generation using Gemini v1beta REST (gemini-3.8-flash thinkingLevel:"low" -> gemini-3.5-flash-lite thinkingLevel:"minimal")
  for (const modelName of GEMINI_MODEL_CHAIN) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const responseText = await callGeminiV1BetaJson({
          geminiApiKey,
          modelName,
          prompt,
          temperature: 0.25,
          maxOutputTokens,
        });
        const rawItems = extractJsonArray(responseText);
        const questions = sanitizeQuestions(
          rawItems,
          preset,
          allowedFormats,
          marksPerType,
          `ai-${Date.now()}-b${batchIndex + 1}`,
          true
        );
        if (questions.length === 0) {
          throw new Error(
            `${modelName} returned 0 verified questions (answer key or source_fact check failed).`
          );
        }
        const purified = await enforceMalayalamPurity({
          questions,
          language,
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
          `[/api/generate] Stage 2 ${modelName} attempt ${attempt + 1} failed:`,
          err
        );
        const errMsg = (
          err instanceof Error ? err.message : String(err || "")
        ).toLowerCase();
        const is429RateLimit =
          (err &&
            typeof err === "object" &&
            Number((err as { status?: unknown }).status) === 429) ||
          errMsg.includes("429") ||
          errMsg.includes("quota") ||
          errMsg.includes("rate limit") ||
          errMsg.includes("resource exhausted");
        // Fast-fail over from gemini-3.8-flash to gemini-3.5-flash-lite immediately on HTTP 429
        if (is429RateLimit && modelName === "gemini-3.8-flash") {
          break;
        }
        if (attempt === 0 && isTransientOverloadError(err)) {
          await sleep(TRANSIENT_RETRY_DELAY_MS);
          continue;
        }
        break;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All Gemini Stage 2 models failed.");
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
        contentType:
          json.contentType === "printed" ||
          json.contentType === "handwritten" ||
          json.contentType === "mixed"
            ? json.contentType
            : "mixed",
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
        quizQuestionStyles: Array.isArray(json.quizQuestionStyles)
          ? json.quizQuestionStyles
          : undefined,
        cbtQuestionTypes: Array.isArray(json.cbtQuestionTypes)
          ? json.cbtQuestionTypes
          : undefined,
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

  // Trial, Read-Only Grace & Monthly AI Paper Quota Gates
  let subscriptionToCheck = payload.subscription;
  let resolvedEmail = payload.email;
  let cloudInstForQuota = null;
  if (payload.instituteId) {
    cloudInstForQuota = await fetchInstituteFromFirestore(payload.instituteId);
    if (cloudInstForQuota?.subscription) {
      subscriptionToCheck = cloudInstForQuota.subscription;
      resolvedEmail = cloudInstForQuota.email || resolvedEmail;
    }
  }
  const writeGate = await assertCanMutateContent(
    payload.instituteId,
    cloudInstForQuota ||
      (subscriptionToCheck ? { subscription: subscriptionToCheck as InstituteSubscription } : null)
  );
  if (!writeGate.ok) {
    return NextResponse.json(
      {
        error: writeGate.error,
        message: writeGate.message,
        subscriptionBlocked: true,
      },
      { status: writeGate.status }
    );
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
  if (payload.mode !== "ocr" && payload.instituteId) {
    const quotaGate = await checkAndConsumeQuota(
      payload.instituteId,
      "aiPapersGenerated",
      1,
      cloudInstForQuota
    );
    if (!quotaGate.allowed) {
      return NextResponse.json(
        {
          error: quotaGate.error,
          metric: quotaGate.metric,
          used: quotaGate.used,
          limit: quotaGate.limit,
          message: quotaGate.message,
        },
        { status: quotaGate.status }
      );
    }
  }

  const language = payload.language || "Malayalam";
  const preset = getExamPresetById(payload.courseId);
  const difficultyMix = payload.difficultyMix;
  const quizQuestionStyles = Array.isArray(payload.quizQuestionStyles)
    ? payload.quizQuestionStyles
    : undefined;
  const cbtQuestionTypes = Array.isArray(payload.cbtQuestionTypes)
    ? payload.cbtQuestionTypes.filter(
        (t): t is CbtQuestionType =>
          t === "MCQ" || t === "MSQ" || t === "NUMERICAL_VALUE"
      )
    : undefined;
  const subjectMode: SubjectMode =
    payload.subjectMode === "pcm_numerical" ||
    Boolean(quizQuestionStyles?.includes("numerical"))
      ? "pcm_numerical"
      : "general";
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

  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();

  if (payload.mode === "ocr") {
    if (attachedFiles.length === 0) {
      return NextResponse.json(
        {
          error: "MISSING_IMAGE",
          message: "Please attach a cropped page image to read.",
        },
        { status: 400 }
      );
    }
    try {
      const ocrResult = await runZeroCostOcr({
        attachedFiles,
        language,
        categoryId: preset.categoryId,
        contentType: payload.contentType || "mixed",
      });
      const quality = assessOcrTextQuality(ocrResult.extractedText);
      return NextResponse.json({
        extractedText: ocrResult.extractedText,
        model: ocrResult.modelUsed,
        ocrEngine: ocrResult.ocrEngine,
        engineLabel: ocrResult.ocrEngine,
        quality,
      });
    } catch (err) {
      console.error("[/api/generate] Zero-Cost OCR failed:", err);
      const errWithStatus = err as Error & { status?: number };
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      const status = isTimeout
        ? 504
        : typeof errWithStatus?.status === "number" &&
          errWithStatus.status >= 400
        ? errWithStatus.status
        : 502;
      const reason = isTimeout
        ? "OCR timed out after 15s."
        : err instanceof Error && err.message
        ? err.message
        : "OCR failed.";
      return NextResponse.json(
        {
          error:
            status === 422
              ? "NO_READABLE_TEXT"
              : status === 503
              ? "MISSING_OCR_API_KEY"
              : "OCR_FAILED",
          message: reason,
        },
        { status }
      );
    }
  }

  if (!text) {
    return NextResponse.json(
      {
        error: "MISSING_SOURCE_TEXT",
        message:
          "Stage 2 requires verified text from Stage 1 OCR or manual syllabus notes.",
      },
      { status: 400 }
    );
  }

  if (!geminiApiKey) {
    return NextResponse.json(
      {
        error: "MISSING_API_KEY",
        message:
          "Question generation failed (HTTP 503): GEMINI_API_KEY is not configured on the server.",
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
        geminiApiKey,
        text,
        language,
        preset,
        subjectMode,
        difficultyMix,
        quizQuestionStyles,
        cbtQuestionTypes,
        allowedFormats,
        marksPerType,
        totalMarks,
        batchCount: batchSizes[idx],
        batchIndex: idx,
        totalBatches: batchSizes.length,
      });
      batchResults.push(batchResult);
    }

    const combined = batchResults
      .flatMap((batch) => batch.questions)
      .slice(0, count);
    const usedModel = batchResults[0]?.modelUsed || GEMINI_MODEL_CHAIN[0];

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
