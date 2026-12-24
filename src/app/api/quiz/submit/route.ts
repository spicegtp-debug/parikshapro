import { NextRequest, NextResponse } from "next/server";
import {
  buildStudentExamVariant,
  computeIntegrityAuditSummary,
  normalizeIntegrityConfig,
} from "@/lib/exam-integrity";
import { maskPhoneNumber } from "@/lib/firestore-service";
import {
  isSectionSubmissionExpired,
  numberToRational,
  ScorableQuestionInput,
  scoreExamExact,
  StudentAnswerValue,
} from "@/lib/scoring-engine";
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
  SubmissionQuestionAttempt,
} from "@/types/schema";

interface SubmitQuizPayload {
  paperId?: string;
  attemptId?: string;
  sessionToken?: string;
  studentName?: string;
  registerNumber?: string;
  phone?: string;
  answers?: Record<string, StudentAnswerValue>;
  sectionSubmittedAt?: Record<string, string>;
  markedForReviewIds?: string[];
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

  // Enforce SECTIONAL_LOCKED deadline validation per section
  const expiredSectionIds: string[] = [];
  if (
    exam.timerMode === "SECTIONAL_LOCKED" &&
    attempt?.sectionDeadlines &&
    payload.sectionSubmittedAt
  ) {
    for (const [secId, deadlineIso] of Object.entries(
      attempt.sectionDeadlines
    )) {
      const submittedAtIso = payload.sectionSubmittedAt[secId];
      if (
        submittedAtIso &&
        isSectionSubmissionExpired(submittedAtIso, deadlineIso, 15_000)
      ) {
        expiredSectionIds.push(secId);
      }
    }
  }

  const seedKey = `${paperId}::${normReg}`;
  const { publicQuestions, optionDisplayToCanonical } = buildStudentExamVariant(
    exam.publicQuestions,
    seedKey,
    config
  );

  const submittedAnswers = payload.answers || {};
  const sectionMap = new Map(
    (exam.sections || []).map((s) => [s.id, s])
  );
  const defaultNegRational = numberToRational(exam.negativeMark || 0);

  // Map student displayed options back to canonical option keys before exact rational scoring
  const canonicalAnswers: Record<string, StudentAnswerValue> = {};
  const scorableInputs: ScorableQuestionInput[] = publicQuestions.map((q) => {
    const keyInfo = exam.answerKeys[q.id];
    const secCfg = (q.sectionId || keyInfo?.sectionId)
      ? sectionMap.get(q.sectionId || keyInfo?.sectionId || "")
      : undefined;
    const cbtType =
      keyInfo?.cbtType || q.cbtType || secCfg?.questionType || "MCQ";

    const remap = optionDisplayToCanonical[q.id] || {
      A: "A",
      B: "B",
      C: "C",
      D: "D",
    };

    const rawAns = submittedAnswers[q.id];
    if (cbtType === "NUMERICAL_VALUE") {
      canonicalAnswers[q.id] = rawAns;
    } else if (cbtType === "MSQ") {
      const rawArr = Array.isArray(rawAns)
        ? rawAns
        : typeof rawAns === "string" && rawAns.trim()
        ? rawAns.split(",").map((s) => s.trim())
        : [];
      canonicalAnswers[q.id] = rawArr
        .map((disp) => disp.trim().toUpperCase())
        .filter((d): d is OptionKey => ["A", "B", "C", "D"].includes(d))
        .map((d) => remap[d]);
    } else {
      const disp =
        typeof rawAns === "string" ? rawAns.trim().toUpperCase() : "";
      canonicalAnswers[q.id] = ["A", "B", "C", "D"].includes(disp)
        ? remap[disp as OptionKey]
        : undefined;
    }

    const marksPerCorrect =
      keyInfo?.marks || secCfg?.marksPerCorrect || q.marks || exam.positiveMark || 1;
    const penaltyNum =
      typeof keyInfo?.penaltyNum === "number"
        ? keyInfo.penaltyNum
        : typeof secCfg?.penaltyNum === "number"
        ? secCfg.penaltyNum
        : defaultNegRational.num;
    const penaltyDen =
      typeof keyInfo?.penaltyDen === "number" && keyInfo.penaltyDen > 0
        ? keyInfo.penaltyDen
        : typeof secCfg?.penaltyDen === "number" && secCfg.penaltyDen > 0
        ? secCfg.penaltyDen
        : defaultNegRational.den;

    return {
      id: q.id,
      cbtType,
      sectionId: q.sectionId || keyInfo?.sectionId,
      marksPerCorrect,
      penaltyNum,
      penaltyDen,
      msqScoring: keyInfo?.msqScoring || secCfg?.msqScoring,
      correctOption: keyInfo?.correctAnswer || "A",
      correctOptions: keyInfo?.correctOptions,
      numericalAnswer: keyInfo?.numericalAnswer,
    };
  });

  const exactResult = scoreExamExact({
    questions: scorableInputs,
    answers: canonicalAnswers,
    sections: exam.sections,
    qualifyingPercent: exam.qualifyingPercent,
    expiredSectionIds,
  });

  const correctQuestionIds = new Set<string>(
    Object.values(exactResult.outcomesByQuestion)
      .filter((o) => o.status === "correct")
      .map((o) => o.questionId)
  );

  const detailedSolutions = publicQuestions.map((q) => {
    const keyInfo = exam.answerKeys[q.id];
    const outcome = exactResult.outcomesByQuestion[q.id];
    const cbtType = keyInfo?.cbtType || q.cbtType || "MCQ";
    const remap = optionDisplayToCanonical[q.id] || {
      A: "A",
      B: "B",
      C: "C",
      D: "D",
    };

    const rawAns = submittedAnswers[q.id];
    let correctDisplayOption = (keyInfo?.correctAnswer || "A")
      .trim()
      .toUpperCase();
    let correctDisplayOptions: string[] | undefined;

    if (cbtType === "MCQ") {
      const canonicalCorrect = correctDisplayOption as OptionKey;
      correctDisplayOption =
        (["A", "B", "C", "D"] as OptionKey[]).find(
          (disp) => remap[disp] === canonicalCorrect
        ) || canonicalCorrect;
    } else if (cbtType === "MSQ") {
      const canonList = (keyInfo?.correctOptions || [correctDisplayOption]).map(
        (s) => s.trim().toUpperCase()
      );
      correctDisplayOptions = canonList.map(
        (c) =>
          (["A", "B", "C", "D"] as OptionKey[]).find((d) => remap[d] === c) ||
          c
      );
      correctDisplayOption = correctDisplayOptions.join(", ");
    } else if (cbtType === "NUMERICAL_VALUE") {
      correctDisplayOption =
        typeof keyInfo?.numericalAnswer?.value === "number"
          ? String(keyInfo.numericalAnswer.value)
          : keyInfo?.correctAnswer || "";
    }

    return {
      id: q.id,
      cbtType,
      chosenDisplayOption: Array.isArray(rawAns)
        ? rawAns.join(", ")
        : rawAns !== undefined && rawAns !== null
        ? String(rawAns)
        : undefined,
      correctDisplayOption,
      ...(correctDisplayOptions ? { correctDisplayOptions } : {}),
      ...(keyInfo?.numericalAnswer
        ? { correctNumericAnswer: keyInfo.numericalAnswer }
        : {}),
      isCorrect: outcome?.status === "correct",
      isPartial: outcome?.status === "partial",
      earnedScore: outcome?.earnedScore ?? 0,
      marks: outcome?.maxScore ?? keyInfo?.marks ?? q.marks ?? 1,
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
    };
  });

  const telemetry = Array.isArray(payload.questionTelemetry)
    ? payload.questionTelemetry
    : [];

  const telemetryMap = new Map<string, QuestionTelemetryItem>(
    telemetry.map((t) => [t.questionId, t])
  );

  const questionAttempts: SubmissionQuestionAttempt[] = publicQuestions.map(
    (q, orderIdx) => {
      const outcome = exactResult.outcomesByQuestion[q.id];
      const keyInfo = exam.answerKeys[q.id];
      const cbtType = keyInfo?.cbtType || q.cbtType || "MCQ";
      const canonicalChosen = canonicalAnswers[q.id];
      const t = telemetryMap.get(q.id);
      const chosenVal =
        canonicalChosen === undefined || canonicalChosen === null
          ? undefined
          : Array.isArray(canonicalChosen)
          ? canonicalChosen
          : String(canonicalChosen);

      return {
        qId: q.id,
        questionOrder: orderIdx + 1,
        ...(q.sectionId || keyInfo?.sectionId
          ? { sectionId: q.sectionId || keyInfo?.sectionId }
          : {}),
        cbtType,
        ...(chosenVal !== undefined ? { chosen: chosenVal } : {}),
        correct: outcome?.status === "correct",
        ...(outcome?.status === "partial" ? { isPartial: true } : {}),
        ...(outcome?.status === "skipped" ? { skipped: true } : {}),
        earned: outcome?.earnedScore ?? 0,
        maxMarks: outcome?.maxScore ?? keyInfo?.marks ?? q.marks ?? 1,
        timeSpentMs: Math.max(0, Math.round(t?.timeSpentMs || 0)),
        changes: Math.max(0, Math.round(t?.answerChanges || 0)),
      };
    }
  );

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
    score: exactResult.score,
    maxScore: exactResult.maxScore,
    correctCount: exactResult.correctCount,
    wrongCount: exactResult.wrongCount,
    skippedCount: exactResult.skippedCount,
    timeTakenSeconds: serverTimeTakenSeconds,
    submittedAt: new Date(nowMs).toISOString(),
    pattern: exam.courseName || exam.pattern,
    courseId: exam.courseId,
    ...(exam.batchId || exam.batchCode
      ? { batchId: exam.batchId || exam.batchCode }
      : {}),
    ...(exam.branchId ? { branchId: exam.branchId } : {}),
    ...(exam.facultyId ? { facultyId: exam.facultyId } : {}),
    ...(exam.facultyName ? { facultyName: exam.facultyName } : {}),
    ...(typeof exactResult.passedQualifying === "boolean"
      ? { passedQualifying: exactResult.passedQualifying }
      : {}),
    ...(exactResult.sectionBreakdown.length > 0
      ? { sectionBreakdown: exactResult.sectionBreakdown }
      : {}),
    ...(Array.isArray(payload.markedForReviewIds)
      ? { markedForReviewIds: payload.markedForReviewIds }
      : {}),
    integrityAudit,
    questionTelemetry: telemetry,
    questionAttempts,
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
    expiredSectionIds,
    savedToCloud,
  });
}
