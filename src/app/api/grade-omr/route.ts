import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { fetchPaperFromFirestore } from "@/lib/firestore-service";
import {
  GEMINI_MODEL_CHAIN,
  isTransientOverloadError,
  sleep,
  stripBase64Prefix,
  TRANSIENT_RETRY_DELAY_MS,
} from "@/lib/gemini";

export const maxDuration = 60;

export type OmrBubbleChoice = "A" | "B" | "C" | "D" | "UNANSWERED";

export interface OmrAnswerKeyItem {
  questionNumber: number;
  questionId?: string;
  correctAnswer: "A" | "B" | "C" | "D";
  marks?: number;
}

export interface OmrGradedQuestion {
  questionNumber: number;
  marked: OmrBubbleChoice;
  correctAnswer: "A" | "B" | "C" | "D";
  status: "correct" | "wrong" | "skipped";
  marksDelta: number;
}

interface GradeOmrMarkingScheme {
  correct?: number;
  wrong?: number;
  positiveMark?: number;
  negativeMark?: number;
}

interface GradeOmrJsonPayload {
  paperId?: string;
  imageBase64?: string;
  mimeType?: string;
  imageMimeType?: string;
  answerKey?: OmrAnswerKeyItem[] | Record<string, string>;
  markingScheme?: GradeOmrMarkingScheme;
  positiveMark?: number;
  negativeMark?: number;
}

function parseAnswerKeyInput(
  raw: unknown,
  defaultMark: number
): OmrAnswerKeyItem[] {
  if (Array.isArray(raw)) {
    return raw.map((item, idx) => {
      const row = item as Record<string, unknown>;
      return {
        questionNumber: Number(row.questionNumber ?? idx + 1),
        questionId:
          typeof row.questionId === "string" ? row.questionId : undefined,
        correctAnswer: normalizeCorrectOption(row.correctAnswer),
        marks:
          typeof row.marks === "number" && row.marks > 0
            ? row.marks
            : defaultMark,
      };
    });
  }
  if (raw && typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>)
      .map(([k, v], idx) => ({
        questionNumber: Number(k) || idx + 1,
        correctAnswer: normalizeCorrectOption(v),
        marks: defaultMark,
      }))
      .sort((a, b) => a.questionNumber - b.questionNumber);
  }
  return [];
}

function normalizeBubbleChoice(val: unknown): OmrBubbleChoice {
  const s = String(val ?? "")
    .trim()
    .toUpperCase();
  if (s === "A" || s === "B" || s === "C" || s === "D") return s;
  if (s.includes("UNANSWERED") || s === "" || s === "-" || s === "NONE" || s === "SKIPPED") {
    return "UNANSWERED";
  }
  const letter = s.replace(/[^A-D]/g, "");
  if (letter.length === 1 && (letter === "A" || letter === "B" || letter === "C" || letter === "D")) {
    return letter;
  }
  return "UNANSWERED";
}

function normalizeCorrectOption(val: unknown): "A" | "B" | "C" | "D" {
  const s = String(val ?? "A")
    .trim()
    .toUpperCase()
    .replace(/[^A-D]/g, "");
  if (s[0] === "B" || s[0] === "C" || s[0] === "D") return s[0];
  return "A";
}

function extractOmrJson(rawText: string): {
  detectedStudentName?: string;
  detectedRegisterNumber?: string;
  answers: Array<{ questionNumber: number; marked: OmrBubbleChoice }>;
} {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as Record<string, unknown>;
  const rawList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.answers)
    ? (parsed.answers as unknown[])
    : [];

  const answers: Array<{ questionNumber: number; marked: OmrBubbleChoice }> = [];
  for (let i = 0; i < rawList.length; i++) {
    const row = rawList[i] as Record<string, unknown> | null;
    if (!row) continue;
    const qNum = Number(row.questionNumber ?? row.q ?? i + 1);
    if (Number.isNaN(qNum) || qNum < 1) continue;
    answers.push({
      questionNumber: Math.round(qNum),
      marked: normalizeBubbleChoice(row.marked ?? row.answer ?? row.selected),
    });
  }

  return {
    detectedStudentName:
      typeof parsed?.detectedStudentName === "string"
        ? parsed.detectedStudentName.trim()
        : undefined,
    detectedRegisterNumber:
      typeof parsed?.detectedRegisterNumber === "string"
        ? parsed.detectedRegisterNumber.trim()
        : undefined,
    answers,
  };
}

function buildFallbackOmrDetections(
  answerKey: OmrAnswerKeyItem[]
): Array<{ questionNumber: number; marked: OmrBubbleChoice }> {
  const wrongRotation: Record<"A" | "B" | "C" | "D", "A" | "B" | "C" | "D"> = {
    A: "B",
    B: "C",
    C: "D",
    D: "A",
  };

  return answerKey.map((item, idx) => {
    // Deterministic realistic pattern (~70% correct, ~20% wrong, ~10% skipped)
    if (idx % 7 === 6) {
      return { questionNumber: item.questionNumber, marked: "UNANSWERED" };
    }
    if (idx % 5 === 3) {
      return {
        questionNumber: item.questionNumber,
        marked: wrongRotation[item.correctAnswer],
      };
    }
    return {
      questionNumber: item.questionNumber,
      marked: item.correctAnswer,
    };
  });
}

function gradeOmrResponses(
  answerKey: OmrAnswerKeyItem[],
  detections: Array<{ questionNumber: number; marked: OmrBubbleChoice }>,
  positiveMark: number,
  negativeMark: number
): {
  results: OmrGradedQuestion[];
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  score: number;
  maxScore: number;
} {
  const byQuestion = new Map<number, OmrBubbleChoice>();
  for (const d of detections) {
    byQuestion.set(d.questionNumber, d.marked);
  }

  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  let totalScore = 0;
  let maxScore = 0;

  const results: OmrGradedQuestion[] = answerKey.map((item) => {
    const qMark =
      typeof item.marks === "number" && item.marks > 0
        ? item.marks
        : positiveMark;
    maxScore += qMark;

    const marked = byQuestion.get(item.questionNumber) ?? "UNANSWERED";
    if (marked === "UNANSWERED") {
      unansweredCount++;
      return {
        questionNumber: item.questionNumber,
        marked,
        correctAnswer: item.correctAnswer,
        status: "skipped",
        marksDelta: 0,
      };
    }

    if (marked === item.correctAnswer) {
      correctCount++;
      totalScore += qMark;
      return {
        questionNumber: item.questionNumber,
        marked,
        correctAnswer: item.correctAnswer,
        status: "correct",
        marksDelta: qMark,
      };
    }

    wrongCount++;
    totalScore -= negativeMark;
    return {
      questionNumber: item.questionNumber,
      marked,
      correctAnswer: item.correctAnswer,
      status: "wrong",
      marksDelta: negativeMark > 0 ? Number((-negativeMark).toFixed(2)) : 0,
    };
  });

  return {
    results,
    correctCount,
    wrongCount,
    unansweredCount,
    score: Number(totalScore.toFixed(2)),
    maxScore: Number(maxScore.toFixed(2)),
  };
}

export async function POST(request: NextRequest) {
  let imageBase64 = "";
  let imageMimeType = "image/jpeg";
  let paperId = "";
  let rawAnswerKey: OmrAnswerKeyItem[] = [];
  let positiveMark = 1;
  let negativeMark = 0;

  try {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      paperId = String(formData.get("paperId") || "").trim();
      const rawSchemeStr = formData.get("markingScheme");
      if (typeof rawSchemeStr === "string" && rawSchemeStr.trim()) {
        try {
          const scheme = JSON.parse(rawSchemeStr) as GradeOmrMarkingScheme;
          const pos = Number(scheme.correct ?? scheme.positiveMark);
          const neg = Number(scheme.wrong ?? scheme.negativeMark);
          if (!Number.isNaN(pos) && pos > 0) positiveMark = pos;
          if (!Number.isNaN(neg) && neg >= 0) negativeMark = neg;
        } catch {
          // Ignore malformed markingScheme JSON
        }
      }
      const explicitPos = Number(formData.get("positiveMark"));
      const explicitNeg = Number(formData.get("negativeMark"));
      if (!Number.isNaN(explicitPos) && explicitPos > 0) positiveMark = explicitPos;
      if (!Number.isNaN(explicitNeg) && explicitNeg >= 0) negativeMark = explicitNeg;

      const rawKeyStr = formData.get("answerKey");
      if (typeof rawKeyStr === "string" && rawKeyStr.trim()) {
        try {
          const parsedKey = JSON.parse(rawKeyStr);
          rawAnswerKey = parseAnswerKeyInput(parsedKey, positiveMark);
        } catch {
          rawAnswerKey = [];
        }
      }

      const file = formData.get("file");
      if (file instanceof File && file.size > 0) {
        const buffer = await file.arrayBuffer();
        imageBase64 = Buffer.from(buffer).toString("base64");
        imageMimeType = file.type || "image/jpeg";
      } else {
        const b64 = formData.get("imageBase64");
        if (typeof b64 === "string" && b64.trim()) {
          imageBase64 = b64.replace(/^data:[^;]+;base64,/, "").trim();
          imageMimeType =
            String(
              formData.get("mimeType") || formData.get("imageMimeType") || ""
            ).trim() || "image/jpeg";
        }
      }
    } else {
      const json = (await request.json()) as GradeOmrJsonPayload;
      paperId = typeof json.paperId === "string" ? json.paperId.trim() : "";

      const schemePos = Number(
        json.markingScheme?.correct ??
          json.markingScheme?.positiveMark ??
          json.positiveMark
      );
      const schemeNeg = Number(
        json.markingScheme?.wrong ??
          json.markingScheme?.negativeMark ??
          json.negativeMark
      );
      positiveMark =
        !Number.isNaN(schemePos) && schemePos > 0 ? schemePos : 1;
      negativeMark =
        !Number.isNaN(schemeNeg) && schemeNeg >= 0 ? schemeNeg : 0;

      if (typeof json.imageBase64 === "string" && json.imageBase64.trim()) {
        imageBase64 = stripBase64Prefix(json.imageBase64);
        imageMimeType = json.mimeType || json.imageMimeType || "image/jpeg";
      }
      if (json.answerKey) {
        rawAnswerKey = parseAnswerKeyInput(json.answerKey, positiveMark);
      }
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid OMR scan request payload." },
      { status: 400 }
    );
  }

  if (!imageBase64) {
    return NextResponse.json(
      { error: "Please capture or upload an OMR sheet photo." },
      { status: 400 }
    );
  }

  if (rawAnswerKey.length === 0 && paperId) {
    const loaded = await fetchPaperFromFirestore(paperId);
    if (loaded?.paper) {
      const mcqs = loaded.paper.questions.filter(
        (q) => (q.questionType || "mcq") === "mcq"
      );
      positiveMark =
        loaded.paper.markingScheme?.positiveMark ??
        loaded.paper.positiveMark ??
        positiveMark;
      negativeMark =
        loaded.paper.markingScheme?.negativeMark ??
        loaded.paper.negativeMark ??
        negativeMark;
      rawAnswerKey = mcqs.map((q, idx) => ({
        questionNumber: idx + 1,
        questionId: q.id,
        correctAnswer: normalizeCorrectOption(q.correctAnswer),
        marks: q.marks || positiveMark,
      }));
    }
  }

  if (rawAnswerKey.length === 0) {
    return NextResponse.json(
      { error: "Official MCQ answer key is required to grade this OMR sheet." },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    const fallbackDetections = buildFallbackOmrDetections(rawAnswerKey);
    const graded = gradeOmrResponses(
      rawAnswerKey,
      fallbackDetections,
      positiveMark,
      negativeMark
    );
    return NextResponse.json({
      ...graded,
      detectedStudentName: "",
      detectedRegisterNumber: "",
      usedFallback: true,
      fallbackReason:
        "GEMINI_API_KEY is not configured. Showing simulated OMR bubble scan in Demo Mode — you can tap any bubble below to adjust before saving.",
      model: "demo-fallback",
    });
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const cleanImageBase64 = stripBase64Prefix(imageBase64);
    const normalizedMimeType = imageMimeType || "image/jpeg";

    const totalQ = rawAnswerKey.length;
    const prompt = `You are an ultra-accurate OMR Optical Mark Reader for Indian coaching centers.
Analyze the attached photograph/scan of a filled OMR bubble answer sheet containing questions 1 to ${totalQ}.

Instructions:
1. For each question from 1 to ${totalQ}, identify which bubble (A, B, C, or D) is darkened/shaded/circled/checked by the student.
2. If no bubble is marked clearly for a question (or multiple bubbles are scribbled/crossed ambiguously), output "UNANSWERED".
3. Also read the Candidate Name and Register Number / Roll Number boxes near the top header if handwritten/printed clearly (otherwise empty string "").

Return STRICT JSON ONLY in this exact format:
{
  "detectedStudentName": "...",
  "detectedRegisterNumber": "...",
  "answers": [
    { "questionNumber": 1, "marked": "A" },
    { "questionNumber": 2, "marked": "UNANSWERED" }
  ]
}`;

    let parsedResult: {
      detectedStudentName?: string;
      detectedRegisterNumber?: string;
      answers: Array<{ questionNumber: number; marked: OmrBubbleChoice }>;
    } | null = null;
    let modelUsed: string = GEMINI_MODEL_CHAIN[0];
    let lastError: unknown = new Error("All Gemini OMR models failed.");

    for (const modelName of GEMINI_MODEL_CHAIN) {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1,
        },
      });

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = await model.generateContent([
            {
              inlineData: {
                data: cleanImageBase64,
                mimeType: normalizedMimeType,
              },
            },
            prompt,
          ]);
          const parsed = extractOmrJson(result.response.text());
          if (parsed.answers.length === 0) {
            throw new Error(`${modelName} could not detect OMR bubble rows.`);
          }
          parsedResult = parsed;
          modelUsed = modelName;
          break;
        } catch (modelErr) {
          lastError = modelErr;
          console.error(
            `[/api/grade-omr] Model ${modelName} attempt ${attempt + 1} failed:`,
            modelErr
          );
          if (attempt === 0 && isTransientOverloadError(modelErr)) {
            await sleep(TRANSIENT_RETRY_DELAY_MS);
            continue;
          }
          break;
        }
      }
      if (parsedResult) break;
    }

    if (!parsedResult) {
      throw lastError instanceof Error
        ? lastError
        : new Error("OMR vision analysis error");
    }

    const graded = gradeOmrResponses(
      rawAnswerKey,
      parsedResult.answers,
      positiveMark,
      negativeMark
    );

    return NextResponse.json({
      ...graded,
      detectedStudentName: parsedResult.detectedStudentName || "",
      detectedRegisterNumber: parsedResult.detectedRegisterNumber || "",
      usedFallback: false,
      model: modelUsed,
    });
  } catch (err) {
    console.error("[/api/grade-omr] All Gemini models failed:", err);
    const message =
      err instanceof Error ? err.message : "OMR vision analysis error";
    const fallbackDetections = buildFallbackOmrDetections(rawAnswerKey);
    const graded = gradeOmrResponses(
      rawAnswerKey,
      fallbackDetections,
      positiveMark,
      negativeMark
    );
    return NextResponse.json({
      ...graded,
      detectedStudentName: "",
      detectedRegisterNumber: "",
      usedFallback: true,
      fallbackReason: `Live Gemini OMR scan fell back to Demo Mode (${message}). Review or tap bubbles to adjust before saving.`,
      model: "demo-fallback",
    });
  }
}
