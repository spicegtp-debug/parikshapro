import { NextRequest, NextResponse } from "next/server";
import {
  buildStudentExamVariant,
  computeIntegrityAuditSummary,
  normalizeIntegrityConfig,
} from "@/lib/exam-integrity";
import { maskPhoneNumber } from "@/lib/firestore-service";
import {
  checkServerDuplicateRegister,
  getServerAttemptSession,
  loadExamAuthoritativeOnServer,
  saveServerSubmission,
} from "@/lib/server-paper-store";
import { normalizeRegisterNumber } from "@/lib/storage";
import {
  IntegrityViolationEvent,
  OptionKey,
  QuestionTelemetryItem,
  Submission,
} from "@/types/schema";

interface SubmitQuizPayload {
  paperId?: string;
  attemptId?: string;
  sessionToken?: string;
  studentName?: string;
  registerNumber?: string;
  phone?: string;
  answers?: Record<string, string>;
  questionTelemetry?: QuestionTelemetryItem[];
  violations?: IntegrityViolationEvent[];
  autoSubmittedByViolation?: boolean;
  aiCameraActive?: boolean;
  cameraUnavailableReason?: string;
  clientTimeTakenSeconds?: number;
}

const GRACE_WINDOW_MS = 30_000;
const HARD_REJECT_PAST_EXPIRY_MS = 15 * 60_000;

export async function POST(request: NextRequest) {
  let payload: SubmitQuizPayload;
  try {
    payload = (await request.json()) as SubmitQuizPayload;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid submission payload." },
      { status: 400 }
    );
  }

  const paperId = (payload.paperId || "").trim();
  const rawReg = (payload.registerNumber || "").trim();
  const normReg = normalizeRegisterNumber(rawReg);
  const studentName = (payload.studentName || "").trim() || "Guest Candidate";
  const cleanPhone = (payload.phone || "").trim();

  if (!paperId || !normReg) {
    return NextResponse.json(
      {
        error: "MISSING_FIELDS",
        message: "Paper ID and Register Number are required.",
      },
      { status: 400 }
    );
  }

  const isDuplicate = await checkServerDuplicateRegister(paperId, normReg);
  if (isDuplicate) {
    return NextResponse.json(
      {
        error: "DUPLICATE_REGISTER",
        message: `Register Number "${rawReg.toUpperCase()}" has already submitted this exam.`,
      },
      { status: 409 }
    );
  }

  const exam = await loadExamAuthoritativeOnServer(paperId);
  if (!exam) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "Exam paper not found." },
      { status: 404 }
    );
  }

  const config = normalizeIntegrityConfig(exam.integrityConfig);
  const attempt = await getServerAttemptSession(paperId, normReg);
  const nowMs = Date.now();

  let lateSubmission = false;
  let lateBySeconds = 0;
  let serverTimeTakenSeconds = Math.max(
    1,
    Math.round(payload.clientTimeTakenSeconds || 1)
  );

  const clientViolations: IntegrityViolationEvent[] = Array.isArray(
    payload.violations
  )
    ? payload.violations
    : [];

  if (attempt) {
    const startMs = Date.parse(attempt.startedAt);
    const expiryMs = Date.parse(attempt.expiresAt);
    if (!Number.isNaN(startMs)) {
      serverTimeTakenSeconds = Math.max(
        1,
        Math.round((nowMs - startMs) / 1000)
      );
    }
    if (!Number.isNaN(expiryMs)) {
      const overMs = nowMs - (expiryMs + GRACE_WINDOW_MS);
      if (overMs > HARD_REJECT_PAST_EXPIRY_MS) {
        return NextResponse.json(
          {
            error: "EXPIRED_SUBMISSION",
            message:
              "This exam session expired well past the server deadline and could not be accepted.",
          },
          { status: 403 }
        );
      }
      if (overMs > 0) {
        lateSubmission = true;
        lateBySeconds = Math.max(1, Math.round(overMs / 1000));
      }
    }

    if (
      payload.sessionToken &&
      attempt.sessionToken &&
      payload.sessionToken !== attempt.sessionToken &&
      !clientViolations.some((v) => v.type === "MULTI_SESSION_CONFLICT")
    ) {
      clientViolations.push({
        type: "MULTI_SESSION_CONFLICT",
        timestampIso: new Date(nowMs).toISOString(),
        elapsedSeconds: serverTimeTakenSeconds,
        detail: "Submission token did not match active server attempt session.",
      });
    }
  }

  const seedKey = `${paperId}::${normReg}`;
  const { publicQuestions, optionDisplayToCanonical } = buildStudentExamVariant(
    exam.publicQuestions,
    seedKey,
    config
  );

  const submittedAnswers = payload.answers || {};
  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  let totalMaxScore = 0;
  let earnedScore = 0;
  const correctQuestionIds = new Set<string>();

  const detailedSolutions: Array<{
    id: string;
    chosenDisplayOption?: string;
    correctDisplayOption: string;
    isCorrect: boolean;
    marks: number;
    explanation: string;
    explanation_ml?: string;
    explanation_en?: string;
    solution_steps?: string[];
  }> = [];

  for (const q of publicQuestions) {
    const keyInfo = exam.answerKeys[q.id];
    const marks = keyInfo?.marks || q.marks || exam.positiveMark || 1;
    totalMaxScore += marks;

    const remap = optionDisplayToCanonical[q.id] || {
      A: "A",
      B: "B",
      C: "C",
      D: "D",
    };
    const canonicalCorrect = (keyInfo?.correctAnswer || "A")
      .trim()
      .toUpperCase() as OptionKey;

    // Reverse-map canonical correct letter back to what was displayed to THIS student
    const correctDisplayLetter =
      (["A", "B", "C", "D"] as OptionKey[]).find(
        (disp) => remap[disp] === canonicalCorrect
      ) || canonicalCorrect;

    const rawChosen = (submittedAnswers[q.id] || "").trim().toUpperCase();
    const isChosenValid =
      rawChosen === "A" ||
      rawChosen === "B" ||
      rawChosen === "C" ||
      rawChosen === "D";

    const chosenCanonical = isChosenValid ? remap[rawChosen as OptionKey] : "";
    const isCorrect = Boolean(isChosenValid && chosenCanonical === canonicalCorrect);

    if (!isChosenValid) {
      skippedCount++;
    } else if (isCorrect) {
      correctCount++;
      earnedScore += marks;
      correctQuestionIds.add(q.id);
    } else {
      wrongCount++;
      earnedScore -= exam.negativeMark;
    }

    detailedSolutions.push({
      id: q.id,
      chosenDisplayOption: isChosenValid ? rawChosen : undefined,
      correctDisplayOption: correctDisplayLetter,
      isCorrect,
      marks,
      explanation: keyInfo?.explanation || "",
      ...(keyInfo?.explanation_ml
        ? { explanation_ml: keyInfo.explanation_ml }
        : {}),
      ...(keyInfo?.explanation_en
        ? { explanation_en: keyInfo.explanation_en }
        : {}),
      ...(Array.isArray(keyInfo?.solution_steps)
        ? { solution_steps: keyInfo.solution_steps }
        : {}),
    });
  }

  const telemetry = Array.isArray(payload.questionTelemetry)
    ? payload.questionTelemetry
    : [];

  const integrityAudit = computeIntegrityAuditSummary({
    mode: config.mode,
    violations: clientViolations,
    telemetry,
    correctQuestionIds,
    lateSubmission,
    lateBySeconds,
    autoSubmittedByViolation: Boolean(payload.autoSubmittedByViolation),
    aiCameraActive: Boolean(payload.aiCameraActive),
    cameraUnavailableReason: payload.cameraUnavailableReason,
    startedAt: attempt?.startedAt,
    expiresAt: attempt?.expiresAt,
    sessionToken: attempt?.sessionToken || payload.sessionToken,
  });

  const docId = `reg_${normReg}`;
  const submission: Submission = {
    id: docId,
    paperId,
    instituteId: exam.instituteId,
    registerNumber: rawReg.toUpperCase(),
    name: studentName,
    phone: cleanPhone,
    maskedPhone: cleanPhone ? maskPhoneNumber(cleanPhone) : "—",
    score: Number(earnedScore.toFixed(2)),
    maxScore: Number(totalMaxScore.toFixed(2)),
    correctCount,
    wrongCount,
    skippedCount,
    timeTakenSeconds: serverTimeTakenSeconds,
    submittedAt: new Date(nowMs).toISOString(),
    pattern: exam.courseName || exam.pattern,
    integrityAudit,
    questionTelemetry: telemetry,
  };

  const { duplicateError, savedToCloud } = await saveServerSubmission(
    paperId,
    submission
  );

  if (duplicateError) {
    return NextResponse.json(
      { error: "DUPLICATE_REGISTER", message: duplicateError },
      { status: 409 }
    );
  }

  return NextResponse.json({
    submission,
    detailedSolutions,
    savedToCloud,
  });
}
