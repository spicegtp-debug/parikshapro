import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { ExamCoursePreset, getExamPresetById } from "@/lib/exam-presets";
import { fetchInstituteFromFirestore } from "@/lib/firestore-service";
import {
  GEMINI_MODEL_CHAIN,
  isTransientOverloadError,
  sleep,
  stripBase64Prefix,
  TRANSIENT_RETRY_DELAY_MS,
} from "@/lib/gemini";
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
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
] as const;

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
}): Promise<{ questions: QuestionItem[]; modelUsed: string }> {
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
    throw new Error(
      `Groq (${modelName}) HTTP ${response.status}: ${errBody.slice(0, 240)}`
    );
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`Groq (${modelName}) returned empty content.`);
  }

  const rawItems = extractJsonArray(content);
  const questions = sanitizeQuestions(
    rawItems,
    preset,
    allowedFormats,
    marksPerType,
    `ai-${Date.now()}-b${batchIndex + 1}`
  );
  if (questions.length === 0) {
    throw new Error(`Groq (${modelName}) returned 0 valid questions.`);
  }
  return { questions, modelUsed: modelName };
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

  const bilingualPair =
    preset.categoryId === "tamil-nadu"
      ? "Tamil / English side-by-side"
      : "Malayalam / English side-by-side";

  const usesMalayalam =
    language === "Malayalam" ||
    (language === "Bilingual" && preset.categoryId !== "tamil-nadu");

  const malayalamStrictRule =
    "Use ONLY pure Malayalam script (മലയാളം) and English technical terms where needed. Never mix Hindi, Gujarati, or other Indian scripts.";

  const languageGuide =
    language === "Malayalam"
      ? `Write everything in crisp Malayalam Unicode. ${malayalamStrictRule}`
      : language === "Tamil"
      ? "Write everything in crisp Tamil Unicode."
      : language === "Bilingual"
      ? `Write questions and options in Bilingual format (${bilingualPair}); escape JSON quotes properly.${
          usesMalayalam ? ` ${malayalamStrictRule}` : ""
        }`
      : "Write everything in clear academic English.";

  const systemInstruction = `You are ParikshaPro Exam Setter. Output ONLY a single valid raw JSON object {"questions": [...]} with NO markdown fences and NO extra commentary.${
    usesMalayalam ? ` ${malayalamStrictRule}` : ""
  }`;

  const batchNote =
    totalBatches > 1
      ? `Batch ${batchIndex + 1}/${totalBatches}: generate ${batchCount} unique non-overlapping questions.`
      : `Generate exactly ${batchCount} questions.`;

  const formatLabels = allowedFormats
    .map((f) => {
      const m = getDefaultMarkForType(f, preset, marksPerType);
      if (f === "mcq") return `mcq(${m}m)`;
      if (f === "fill_blank") return `fill_blank(${m}m, include ________)`;
      if (f === "short") return `short(${m}m)`;
      return `essay(${m}m)`;
    })
    .join(", ");

  const formatRulesGuide = `Formats: ${formatLabels}. ${
    allowedFormats.length > 1
      ? "Mix across these formats."
      : `All items must have "questionType": "${allowedFormats[0]}".`
  }${
    typeof totalMarks === "number" && totalMarks > 0 && totalBatches === 1
      ? ` Target total marks: ${totalMarks}.`
      : ""
  } For mcq: fill options A-D and set correctAnswer to "A"|"B"|"C"|"D". For non-mcq: set options A-D to "" and put the model answer in correctAnswer.`;

  const prompt = `${systemInstruction}
${batchNote} ${languageGuide}
Preset (${preset.categoryLabel} - ${preset.name}): ${preset.aiPromptGuide}
${formatRulesGuide}
Keep each "explanation" concise (1 sentence). Return ONLY this raw JSON object structure:
{"questions":[{"question":"...","options":{"A":"...","B":"...","C":"...","D":"..."},"correctAnswer":"...","explanation":"...","questionType":"${allowedFormats[0]}","marks":${getDefaultMarkForType(allowedFormats[0], preset, marksPerType)}}]}
Source: ${
    text
      ? text
      : attachedFiles.length > 1
      ? `Combine concepts across all ${attachedFiles.length} attached pages.`
      : "Use the attached page."
  }`;

  const tokensPerQuestion =
    language === "Bilingual"
      ? 360
      : allowedFormats.includes("essay") || allowedFormats.includes("short")
      ? 280
      : 220;
  const maxOutputTokens = Math.min(
    8192,
    Math.max(1200, batchCount * tokensPerQuestion + 300)
  );

  let lastError: unknown = new Error("All AI providers failed.");

  // 1 & 2. Fast Groq fallback chain (llama-3.3-70b-versatile -> llama-3.1-8b-instant)
  // Run Groq first for text-only requests (or if Gemini key is absent and text is present).
  if (groqApiKey && (attachedFiles.length === 0 || (!geminiApiKey && Boolean(text)))) {
    for (const groqModel of GROQ_MODEL_CHAIN) {
      try {
        return await generateWithGroq({
          groqApiKey,
          modelName: groqModel,
          systemInstruction,
          prompt,
          maxOutputTokens,
          preset,
          allowedFormats,
          marksPerType,
          batchIndex,
        });
      } catch (groqErr) {
        lastError = groqErr;
        console.error(
          `[/api/generate] Groq (${groqModel}) failed:`,
          groqErr
        );
      }
    }
  }

  // 3. Gemini Vision / Text fallback (gemini-3.8-flash -> gemini-3.5-flash-lite)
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
            `ai-${Date.now()}-b${batchIndex + 1}`
          );
          if (questions.length === 0) {
            throw new Error(`${modelName} returned 0 valid questions.`);
          }
          return { questions, modelUsed: modelName };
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

  const groqApiKey = process.env.GROQ_API_KEY?.trim();
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();

  if (!groqApiKey && !geminiApiKey) {
    console.warn(
      "[/api/generate] Neither GROQ_API_KEY nor GEMINI_API_KEY is configured; returning Demo Mode sample questions."
    );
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
          groqApiKey,
          geminiApiKey,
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
    const usedModel = batchResults[0]?.modelUsed || GROQ_MODEL_CHAIN[0];

    if (combined.length === 0) {
      throw new Error("AI returned 0 valid questions.");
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
    console.error("[/api/generate] All AI providers failed:", err);
    return NextResponse.json(
      {
        error: "SERVER_BUSY",
        message: "Server busy — tap to regenerate",
      },
      { status: 503 }
    );
  }
}
