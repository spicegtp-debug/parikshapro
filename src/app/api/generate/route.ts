import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { ExamCoursePreset, getExamPresetById } from "@/lib/exam-presets";
import { fetchInstituteFromFirestore } from "@/lib/firestore-service";
import { buildFallbackQuestions } from "@/lib/sample-data";
import { evaluateTrialSubscription } from "@/lib/trial";
import {
  ExamLanguage,
  ExamPattern,
  InstituteSubscription,
  QuestionItem,
  QuestionType,
} from "@/types/schema";

export const maxDuration = 60;

const GEMINI_MODEL_CHAIN = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
] as const;

const TRANSIENT_RETRY_DELAY_MS = 1500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientOverloadError(err: unknown): boolean {
  if (err && typeof err === "object") {
    const record = err as { status?: unknown; code?: unknown; message?: unknown };
    const status = Number(record.status ?? record.code);
    if (status === 503 || status === 429) return true;
  }
  const msg = (
    err instanceof Error ? err.message : String(err || "")
  ).toLowerCase();
  return (
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("high demand") ||
    msg.includes("service unavailable") ||
    msg.includes("overloaded") ||
    msg.includes("rate limit") ||
    msg.includes("resource exhausted")
  );
}

interface AttachedFileInput {
  data: string;
  mimeType: string;
  fileName?: string;
}

interface GeneratePayload {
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

function sanitizeQuestions(
  rawList: unknown[],
  preset: ExamCoursePreset,
  allowedFormats: QuestionType[],
  marksPerType: Partial<Record<QuestionType, number>>,
  prefix: string
): QuestionItem[] {
  const sanitized: QuestionItem[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i] as Record<string, unknown> | null;
    if (!item || typeof item.question !== "string" || !item.question.trim()) {
      continue;
    }

    const rawType = String(item.questionType || "mcq")
      .trim()
      .toLowerCase() as QuestionType;
    const questionType: QuestionType = allowedFormats.includes(rawType)
      ? rawType
      : allowedFormats[i % allowedFormats.length] || "mcq";

    const rawOptions = (item.options ?? {}) as Record<string, unknown>;
    const options =
      questionType === "mcq"
        ? {
            A: typeof rawOptions.A === "string" ? rawOptions.A : "",
            B: typeof rawOptions.B === "string" ? rawOptions.B : "",
            C: typeof rawOptions.C === "string" ? rawOptions.C : "",
            D: typeof rawOptions.D === "string" ? rawOptions.D : "",
          }
        : { A: "", B: "", C: "", D: "" };

    let correctAnswer =
      typeof item.correctAnswer === "string"
        ? item.correctAnswer.trim()
        : questionType === "mcq"
        ? "A"
        : "";

    if (questionType === "mcq") {
      const upper = correctAnswer.toUpperCase().replace(/[^A-D]/g, "");
      correctAnswer = upper.length > 0 ? upper[0] : "A";
    }

    const marks =
      typeof item.marks === "number" && item.marks > 0
        ? item.marks
        : getDefaultMarkForType(questionType, preset, marksPerType);

    const explanation =
      typeof item.explanation === "string" && item.explanation.trim()
        ? item.explanation.trim()
        : `Concept extracted for ${preset.name}.`;

    sanitized.push({
      id: `${prefix}-${i + 1}`,
      question: item.question.trim(),
      options,
      correctAnswer,
      explanation,
      questionType,
      marks,
    });
  }

  return sanitized;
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
    const firstBracket = cleaned.indexOf("[");
    const lastBracket = cleaned.lastIndexOf("]");
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");

    if (
      firstBracket !== -1 &&
      lastBracket > firstBracket &&
      (firstBrace === -1 || firstBracket < firstBrace)
    ) {
      parsed = JSON.parse(cleaned.slice(firstBracket, lastBracket + 1));
    } else if (firstBrace !== -1 && lastBrace > firstBrace) {
      parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    } else {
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

async function generateBatch({
  apiKey,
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
  apiKey: string;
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
  const genAI = new GoogleGenerativeAI(apiKey);

  const bilingualPair =
    preset.categoryId === "tamil-nadu"
      ? "Tamil / English side-by-side"
      : "Malayalam / English side-by-side";

  const languageGuide =
    language === "Malayalam"
      ? "Write all questions, options, correct answers, and explanations in crisp, grammatically accurate Malayalam Unicode."
      : language === "Tamil"
      ? "Write all questions, options, correct answers, and explanations in crisp, grammatically accurate Tamil Unicode (சமச்சீர் கல்வி / தேர்வுத் தமிழ்)."
      : language === "Bilingual"
      ? `Write questions and options in Bilingual format (${bilingualPair}) and provide clear explanations. Return strictly valid JSON with properly escaped quotes.`
      : "Write all questions, options, and explanations in clear academic English.";

  const batchNote =
    totalBatches > 1
      ? `This is batch ${batchIndex + 1} of ${totalBatches}. Generate ${batchCount} distinct, non-overlapping questions covering different sub-concepts from the material.`
      : `Generate exactly ${batchCount} high-yield questions.`;

  const formatLabels = allowedFormats
    .map((f) => {
      const m = getDefaultMarkForType(f, preset, marksPerType);
      if (f === "mcq") return `MCQ Objective ("questionType": "mcq", "marks": ${m})`;
      if (f === "fill_blank")
        return `Fill in the Blanks ("questionType": "fill_blank", "marks": ${m}, include a visible ________ blank in "question")`;
      if (f === "short")
        return `Short Answer ("questionType": "short", "marks": ${m})`;
      return `Long Answer / Essay ("questionType": "essay", "marks": ${m})`;
    })
    .join("; ");

  const formatRulesGuide = `Requested Question Formats & Marking Scheme:
- Allowed formats ONLY: ${allowedFormats.join(", ")}.
- Format & Mark assignments: ${formatLabels}.
${
  allowedFormats.length > 1
    ? "- Distribute the questions balanced across these selected formats."
    : `- ALL questions MUST have "questionType": "${allowedFormats[0]}".`
}
${
  typeof totalMarks === "number" && totalMarks > 0 && totalBatches === 1
    ? `- Target Total Marks across these ${batchCount} questions: ${totalMarks} marks.`
    : ""
}
- For "mcq": include 4 distinct options in "options": {"A": "...", "B": "...", "C": "...", "D": "..."} and set "correctAnswer" to "A", "B", "C", or "D".
- For "fill_blank", "short", and "essay": set "options": {"A": "", "B": "", "C": "", "D": ""}, put the exact expected answer / model answer points in "correctAnswer", and put the marking rubric / explanation in "explanation".`;

  const prompt = `You are ParikshaPro RankMaker AI, an expert exam paper setter for Indian tuition centers and coaching academies.

${batchNote}

${languageGuide}

Exam Preset & Rules (${preset.categoryLabel} — ${preset.name}):
${preset.aiPromptGuide}

${formatRulesGuide}

Extract concepts accurately from the provided study material (image/PDF/syllabus notes). If the material is brief, expand thoughtfully using authentic curriculum knowledge matching ${preset.name}.

Return STRICT JSON ONLY as an array of objects with this exact structure:
[
  {
    "question": "...",
    "options": { "A": "...", "B": "...", "C": "...", "D": "..." },
    "correctAnswer": "...",
    "explanation": "...",
    "questionType": "${allowedFormats.join(" | ")}",
    "marks": ${getDefaultMarkForType(allowedFormats[0], preset, marksPerType)}
  }
]

Study Material / Syllabus Input:
${
  text
    ? text
    : attachedFiles.length > 1
    ? `(See all ${attachedFiles.length} attached study material pages — extract and combine concepts across every page into one cohesive question paper)`
    : "(See attached study notes image/PDF)"
}`;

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

  let lastError: unknown = new Error("All Gemini models failed.");

  for (const modelName of GEMINI_MODEL_CHAIN) {
    const model = genAI.getGenerativeModel({
      model: modelName,
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.4,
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
          `ai-${Date.now()}-b${batchIndex + 1}`
        );
        if (questions.length === 0) {
          throw new Error(`${modelName} returned 0 valid questions.`);
        }
        return { questions, modelUsed: modelName };
      } catch (err) {
        lastError = err;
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
    : new Error("All Gemini models in fallback chain failed.");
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
  const pattern = preset.categoryLabel;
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
        const cleanData = rawData.includes(",")
          ? rawData.split(",").pop() || ""
          : rawData;
        if (cleanData) {
          attachedFiles.push({
            data: cleanData,
            mimeType: item?.mimeType || "image/jpeg",
            fileName: item?.fileName,
          });
        }
      }
    }
  }
  if (attachedFiles.length === 0 && payload.fileBase64) {
    const cleanSingle = payload.fileBase64.includes(",")
      ? payload.fileBase64.split(",").pop() || ""
      : payload.fileBase64;
    if (cleanSingle) {
      attachedFiles.push({
        data: cleanSingle,
        mimeType: payload.fileMimeType || "image/jpeg",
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

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    const fallbackQuestions = buildFallbackQuestions({
      language,
      pattern,
      courseId: preset.id,
      count,
      topicText:
        text ||
        attachedFiles
          .map((f) => f.fileName)
          .filter(Boolean)
          .join(", "),
      formats: allowedFormats,
      marksPerType,
      totalMarks,
    });
    return NextResponse.json({
      questions: fallbackQuestions,
      preset: {
        id: preset.id,
        name: preset.name,
        categoryLabel: preset.categoryLabel,
        positiveMark: preset.positiveMark,
        negativeMark: preset.negativeMark,
      },
      usedFallback: true,
      fallbackReason:
        "GEMINI_API_KEY is not configured yet. Showing authentic sample questions in Demo Mode.",
      model: "demo-fallback",
    });
  }

  try {
    const maxBatchSize = language === "Bilingual" ? 10 : 25;
    const batchSizes: number[] = [];
    let remaining = count;
    while (remaining > 0) {
      const size = Math.min(maxBatchSize, remaining);
      batchSizes.push(size);
      remaining -= size;
    }

    const batchResults = await Promise.all(
      batchSizes.map((batchCount, idx) =>
        generateBatch({
          apiKey,
          text,
          language,
          preset,
          allowedFormats,
          marksPerType,
          totalMarks,
          batchCount,
          batchIndex: idx,
          totalBatches: batchSizes.length,
          attachedFiles,
        })
      )
    );

    const combined = batchResults
      .flatMap((batch) => batch.questions)
      .slice(0, count);
    const usedModel = batchResults[0]?.modelUsed || GEMINI_MODEL_CHAIN[0];

    if (combined.length === 0) {
      throw new Error("Gemini returned 0 valid questions.");
    }

    return NextResponse.json({
      questions: combined,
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
    const message =
      err instanceof Error ? err.message : "Gemini generation error";
    const fallbackQuestions = buildFallbackQuestions({
      language,
      pattern,
      courseId: preset.id,
      count,
      topicText: text || payload.fileName,
      formats: allowedFormats,
      marksPerType,
      totalMarks,
    });

    return NextResponse.json({
      questions: fallbackQuestions,
      preset: {
        id: preset.id,
        name: preset.name,
        categoryLabel: preset.categoryLabel,
        positiveMark: preset.positiveMark,
        negativeMark: preset.negativeMark,
      },
      usedFallback: true,
      fallbackReason: `Live Gemini call fell back to Demo Mode (${message}).`,
      model: "demo-fallback",
    });
  }
}
