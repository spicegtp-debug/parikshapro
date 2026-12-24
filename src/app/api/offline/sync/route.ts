import { NextRequest, NextResponse } from "next/server";
import {
  buildStudentExamVariant,
  computeIntegrityAuditSummary,
  normalizeIntegrityConfig,
} from "@/lib/exam-integrity";
import { maskPhoneNumber } from "@/lib/firestore-service";
import {
  IntegrityChainStep,
  verifyIntegrityChain,
} from "@/lib/offline-vault";
import {
  numberToRational,
  ScorableQuestionInput,
  scoreExamExact,
  StudentAnswerValue,
} from "@/lib/scoring-engine";
import { verifyServerEnvelope } from "@/lib/server-crypto";
import {
  checkServerDuplicateRegister,
  loadExamAuthoritativeOnServer,
  loadSubmissionsForPaperOnServer,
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
import type { OfflinePackEnvelopeClaims } from "@/app/api/offline/prepare-attempt/route";

interface OfflineSyncBody {
  paperId?: string;
  attemptId?: string;
  studentName?: string;
  registerNumber?: string;
  phone?: string;
  answers?: Record<string, StudentAnswerValue>;
  questionTelemetry?: QuestionTelemetryItem[];
  violations?: IntegrityViolationEvent[];
  markedForReviewIds?: string[];
  clientTimeTakenSeconds?: number;
  startedAtIso?: string;
  submittedAtIso?: string;
  packEnvelope?: string;
  integrityChain?: IntegrityChainStep[];
}

const OFFLINE_GRACE_MS = 120_000;

export async function POST(request: NextRequest) {
  let body: OfflineSyncBody;
  try {
    body = (await request.json()) as OfflineSyncBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid offline sync payload." },
      { status: 400 }
    );
  }

  const paperId = (body.paperId || "").trim();
  const rawReg = (body.registerNumber || "").trim();
  const normReg = normalizeRegisterNumber(rawReg);
  const studentName = (body.studentName || "").trim() || "Candidate";
  const cleanPhone = (body.phone || "").trim();

  if (!paperId || !normReg || !body.packEnvelope) {
    return NextResponse.json(
      {
        error: "MISSING_FIELDS",
        message: "paperId, registerNumber, and signed packEnvelope are required.",
      },
      { status: 400 }
    );
  }

  // 1. Verify server-signed packEnvelope (rejects client-forged secrets)
  const claims = verifyServerEnvelope<OfflinePackEnvelopeClaims>(
    body.packEnvelope
  );
  if (!claims || claims.paperId !== paperId || !claims.packSecret) {
    return NextResponse.json(
      {
        error: "TAMPER_DETECTED",
        message: "Offline exam signature verification failed.",
      },
      { status: 400 }
    );
  }

  // 2. Verify monotonic HMAC-SHA256 integrity chain
  const chain = Array.isArray(body.integrityChain) ? body.integrityChain : [];
  const chainCheck = await verifyIntegrityChain(chain, claims.packSecret);
  if (!chainCheck.valid) {
    return NextResponse.json(
      {
        error: "TAMPER_DETECTED",
        message: `Offline attempt integrity check failed: ${chainCheck.reason || "Invalid HMAC chain."}`,
      },
      { status: 400 }
    );
  }

  // 3. Idempotent duplicate check (safe retries if offline sync fires twice)
  const duplicate = await checkServerDuplicateRegister(paperId, normReg);
  if (duplicate) {
    const existing = (await loadSubmissionsForPaperOnServer(paperId)).find(
      (s) => normalizeRegisterNumber(s.registerNumber) === normReg
    );
    if (existing) {
      return NextResponse.json({
        ok: true,
        alreadySynced: true,
        submission: existing,
      });
    }
    return NextResponse.json(
      {
        error: "DUPLICATE_REGISTER",
        message: `Register Number "${rawReg.toUpperCase()}" already submitted.`,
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

  // 4. Enforce exam timer bounds against chain timestamps
  const startMs = Date.parse(body.startedAtIso || "");
  const submitMs = Date.parse(body.submittedAtIso || "");
  const maxAllowedMs = (claims.durationMinutes || exam.durationMinutes || 15) * 60_000;
  let lateSubmission = false;
  let lateBySeconds = 0;

  if (!Number.isNaN(startMs) && !Number.isNaN(submitMs)) {
    const elapsedMs = submitMs - startMs;
    if (elapsedMs > maxAllowedMs + OFFLINE_GRACE_MS) {
      lateSubmission = true;
      lateBySeconds = Math.round((elapsedMs - maxAllowedMs) / 1000);
    }
  }
  if (chain.length >= 2) {
    const chainElapsed = chain[chain.length - 1].tsMs - chain[0].tsMs;
    if (chainElapsed > maxAllowedMs + OFFLINE_GRACE_MS) {
      lateSubmission = true;
      lateBySeconds = Math.max(
        lateBySeconds,
        Math.round((chainElapsed - maxAllowedMs) / 1000)
      );
    }
  }

  // 5. Server-authoritative scoring (never trust client score)
  const config = normalizeIntegrityConfig(exam.integrityConfig);
  const seedKey = `${paperId}::${normReg}`;
  const { publicQuestions, optionDisplayToCanonical } = buildStudentExamVariant(
    exam.publicQuestions,
    seedKey,
    config
  );

  const submittedAnswers = body.answers || {};
  const sectionMap = new Map((exam.sections || []).map((s) => [s.id, s]));
  const defaultNegRational = numberToRational(exam.negativeMark || 0);
  const canonicalAnswers: Record<string, StudentAnswerValue> = {};

  const scorableInputs: ScorableQuestionInput[] = publicQuestions.map((q) => {
    const keyInfo = exam.answerKeys[q.id];
    const secCfg =
      q.sectionId || keyInfo?.sectionId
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
  });

  const correctQuestionIds = new Set<string>(
    Object.values(exactResult.outcomesByQuestion)
      .filter((o) => o.status === "correct")
      .map((o) => o.questionId)
  );

  const telemetry = Array.isArray(body.questionTelemetry)
    ? body.questionTelemetry
    : [];
  const telemetryMap = new Map(telemetry.map((t) => [t.questionId, t]));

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
    violations: Array.isArray(body.violations) ? body.violations : [],
    telemetry,
    correctQuestionIds,
    lateSubmission,
    lateBySeconds,
    startedAt: body.startedAtIso,
    expiresAt: !Number.isNaN(startMs)
      ? new Date(startMs + maxAllowedMs).toISOString()
      : undefined,
  });

  const submission: Submission = {
    id: `reg_${normReg}`,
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
    timeTakenSeconds: Math.max(1, Math.round(body.clientTimeTakenSeconds || 1)),
    submittedAt: body.submittedAtIso || new Date().toISOString(),
    source: "ONLINE_QUIZ",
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
    ...(Array.isArray(body.markedForReviewIds)
      ? { markedForReviewIds: body.markedForReviewIds }
      : {}),
    integrityAudit,
    questionTelemetry: telemetry,
    questionAttempts,
  };

  const { savedToCloud } = await saveServerSubmission(paperId, submission);
  return NextResponse.json({
    ok: true,
    synced: true,
    savedToCloud,
    submission,
  });
}
