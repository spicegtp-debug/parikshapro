import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { ExamCoursePreset, getExamPresetById } from "@/lib/exam-presets";
import { fetchInstituteFromFirestore } from "@/lib/firestore-service";
import { buildFallbackQuestions } from "@/lib/sample-data";
import { isSubscriptionActive } from "@/lib/subscription";
import {
  ExamLanguage,
  ExamPattern,
  InstituteSubscription,
  QuestionItem,
  QuestionType,
} from "@/types/schema";

interface GeneratePayload {
  text?: string;
  language?: ExamLanguage;
  pattern?: ExamPattern;
  courseId?: string;
  instituteId?: string;
  subscription?: Partial<InstituteSubscription>;
  count?: number;
  fileBase64?: string;
  fileMimeType?: string;
  fileName?: string;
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
  if (pattern === "Kerala SCERT" || pattern === "SCERT / School") {
    return "scert-sslc";
  }
  if (pattern === "Central Govt") return "cg-ssc";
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

function sanitizeQuestions(
  rawList: unknown[],
  preset: ExamCoursePreset,
  prefix: string
): QuestionItem[] {
  const sanitized: QuestionItem[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i] as Record<string, unknown> | null;
    if (!item || typeof item.question !== "string" || !item.question.trim()) {
      continue;
    }

    const rawType = String(item.questionType || "mcq").toLowerCase();
    const questionType: QuestionType =
      preset.questionMode === "mixed" &&
      (rawType === "short" || rawType === "essay" || rawType === "mcq")
        ? (rawType as QuestionType)
        : "mcq";

    const rawOptions = (item.options ?? {}) as Record<string, unknown>;
    const options = {
      A: typeof rawOptions.A === "string" ? rawOptions.A : "",
      B: typeof rawOptions.B === "string" ? rawOptions.B : "",
      C: typeof rawOptions.C === "string" ? rawOptions.C : "",
      D: typeof rawOptions.D === "string" ? rawOptions.D : "",
    };

    let correctAnswer =
      typeof item.correctAnswer === "string"
        ? item.correctAnswer.trim()
        : "A";

    if (questionType === "mcq") {
      const upper = correctAnswer.toUpperCase().replace(/[^A-D]/g, "");
      correctAnswer = upper.length > 0 ? upper[0] : "A";
    }

    const marks =
      typeof item.marks === "number" && item.marks > 0
        ? item.marks
        : questionType === "essay"
        ? 5
        : questionType === "short"
        ? 2
        : preset.positiveMark;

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
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.questions)) return parsed.questions;
  throw new Error("Model output did not contain a questions array.");
}

async function generateBatch({
  apiKey,
  text,
  language,
  preset,
  batchCount,
  batchIndex,
  totalBatches,
  fileBase64,
  fileMimeType,
}: {
  apiKey: string;
  text: string;
  language: ExamLanguage;
  preset: ExamCoursePreset;
  batchCount: number;
  batchIndex: number;
  totalBatches: number;
  fileBase64?: string;
  fileMimeType?: string;
}): Promise<QuestionItem[]> {
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: "gemini-3.5-flash-lite",
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.4,
    },
  });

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
      ? `Write questions and options in Bilingual format (${bilingualPair}) and provide clear explanations.`
      : "Write all questions, options, and explanations in clear academic English.";

  const batchNote =
    totalBatches > 1
      ? `This is batch ${batchIndex + 1} of ${totalBatches}. Generate ${batchCount} distinct, non-overlapping questions covering different sub-concepts from the material.`
      : `Generate exactly ${batchCount} high-yield questions.`;

  const prompt = `You are ParikshaPro RankMaker AI, an expert exam paper setter for Indian coaching academies.

${batchNote}

${languageGuide}

Exam Preset & Rules (${preset.categoryLabel} — ${preset.name}):
${preset.aiPromptGuide}

Extract concepts accurately from the provided study material (image/PDF/syllabus notes). If the material is brief, expand thoughtfully using authentic curriculum knowledge matching ${preset.name}.

Return STRICT JSON ONLY as an array of objects with this exact structure:
[
  {
    "question": "...",
    "options": { "A": "...", "B": "...", "C": "...", "D": "..." },
    "correctAnswer": "...",
    "explanation": "...",
    "questionType": "${preset.questionMode === "mixed" ? "mcq | short | essay" : "mcq"}",
    "marks": ${preset.positiveMark}
  }
]

Study Material / Syllabus Input:
${text ? text : "(See attached study notes image/PDF)"}`;

  const parts: Array<
    string | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (fileBase64 && fileMimeType) {
    parts.push({
      inlineData: {
        data: fileBase64,
        mimeType: fileMimeType,
      },
    });
  }
  parts.push(prompt);

  const result = await model.generateContent(parts);
  const responseText = result.response.text();
  const rawItems = extractJsonArray(responseText);
  return sanitizeQuestions(
    rawItems,
    preset,
    `ai-${Date.now()}-b${batchIndex + 1}`
  );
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
      const rawSub = formData.get("subscription");
      if (typeof rawSub === "string" && rawSub.trim()) {
        try {
          payload.subscription = JSON.parse(rawSub) as Partial<InstituteSubscription>;
        } catch {
          // Ignore malformed subscription JSON
        }
      }
      payload.count = normalizeCount(formData.get("count"));

      const file = formData.get("file");
      if (file instanceof File && file.size > 0) {
        const arrayBuffer = await file.arrayBuffer();
        payload.fileBase64 = Buffer.from(arrayBuffer).toString("base64");
        payload.fileMimeType = file.type || "image/jpeg";
        payload.fileName = file.name;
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
        subscription:
          json.subscription && typeof json.subscription === "object"
            ? json.subscription
            : undefined,
        count: normalizeCount(json.count),
        fileBase64:
          typeof json.fileBase64 === "string" ? json.fileBase64 : undefined,
        fileMimeType:
          typeof json.fileMimeType === "string"
            ? json.fileMimeType
            : undefined,
        fileName: typeof json.fileName === "string" ? json.fileName : undefined,
      };
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  // Subscription Gate Check (authoritative Firestore check if configured, else payload subscription)
  let subscriptionToCheck = payload.subscription;
  if (payload.instituteId) {
    const cloudInst = await fetchInstituteFromFirestore(payload.instituteId);
    if (cloudInst?.subscription) {
      subscriptionToCheck = cloudInst.subscription;
    }
  }
  if (subscriptionToCheck) {
    const gate = isSubscriptionActive(subscriptionToCheck);
    if (!gate.active) {
      return NextResponse.json(
        {
          error:
            gate.reason ||
            "Institute subscription is inactive or expired. Paper generation is blocked.",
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
  const text = (payload.text || "").trim();

  if (!text && !payload.fileBase64) {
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
      topicText: text || payload.fileName,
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
    const maxBatchSize = 25;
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
          batchCount,
          batchIndex: idx,
          totalBatches: batchSizes.length,
          fileBase64: payload.fileBase64,
          fileMimeType: payload.fileMimeType,
        })
      )
    );

    const combined = batchResults.flat().slice(0, count);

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
      model: "gemini-3.5-flash-lite",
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
