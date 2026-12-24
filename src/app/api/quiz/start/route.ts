import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  buildStudentExamVariant,
  normalizeIntegrityConfig,
} from "@/lib/exam-integrity";
import {
  checkServerDuplicateRegister,
  loadExamAuthoritativeOnServer,
  saveServerAttemptSession,
} from "@/lib/server-paper-store";
import { normalizeRegisterNumber } from "@/lib/storage";

export async function GET(request: NextRequest) {
  const paperId = request.nextUrl.searchParams.get("paperId")?.trim() || "";
  if (!paperId) {
    return NextResponse.json(
      { error: "MISSING_PAPER_ID", message: "paperId is required." },
      { status: 400 }
    );
  }

  const exam = await loadExamAuthoritativeOnServer(paperId);
  if (!exam) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "Exam paper not found." },
      { status: 404 }
    );
  }

  const mcqCount = exam.publicQuestions.filter((q) => {
    return (
      (q.questionType || "mcq") === "mcq" ||
      q.cbtType === "MSQ" ||
      q.cbtType === "NUMERICAL_VALUE"
    );
  }).length;
  const effectivePoolCount =
    typeof exam.integrityConfig.questionPoolSize === "number" &&
    exam.integrityConfig.questionPoolSize > 0
      ? Math.min(mcqCount, exam.integrityConfig.questionPoolSize)
      : mcqCount;

  // NEVER expose answer keys, explanations, or solution_steps in GET metadata
  return NextResponse.json({
    paperId: exam.paperId,
    instituteId: exam.instituteId,
    title: exam.title,
    examTitle: exam.examTitle,
    durationMinutes: exam.durationMinutes,
    maxMarks: exam.maxMarks,
    language: exam.language,
    pattern: exam.pattern,
    courseId: exam.courseId,
    courseName: exam.courseName,
    batchCode: exam.batchCode,
    isPublished: exam.isPublished,
    positiveMark: exam.positiveMark,
    negativeMark: exam.negativeMark,
    deliveryMode: exam.deliveryMode || "OMR_PRINT",
    timerMode: exam.timerMode || "GLOBAL",
    sections: exam.sections,
    virtualCalculator: Boolean(exam.virtualCalculator),
    conditionalBonusUnlock: exam.conditionalBonusUnlock,
    qualifyingPercent: exam.qualifyingPercent,
    questionCount: effectivePoolCount,
    integrityConfig: exam.integrityConfig,
    branding: exam.branding,
  });
}

interface StartQuizPayload {
  paperId?: string;
  studentName?: string;
  registerNumber?: string;
}

export async function POST(request: NextRequest) {
  let payload: StartQuizPayload;
  try {
    payload = (await request.json()) as StartQuizPayload;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid start payload." },
      { status: 400 }
    );
  }

  const paperId = (payload.paperId || "").trim();
  const studentName = (payload.studentName || "").trim();
  const rawReg = (payload.registerNumber || "").trim();
  const normReg = normalizeRegisterNumber(rawReg);

  if (!paperId || !studentName || !normReg) {
    return NextResponse.json(
      {
        error: "MISSING_FIELDS",
        message: "Paper ID, Student Name, and Register Number are required.",
      },
      { status: 400 }
    );
  }

  const exam = await loadExamAuthoritativeOnServer(paperId);
  if (!exam) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "Mock test paper not found." },
      { status: 404 }
    );
  }

  if (exam.isPublished === false) {
    return NextResponse.json(
      {
        error: "ARCHIVED",
        message: "This mock test has been archived by the institute.",
      },
      { status: 403 }
    );
  }

  const duplicate = await checkServerDuplicateRegister(paperId, normReg);
  if (duplicate) {
    return NextResponse.json(
      {
        error: "DUPLICATE_REGISTER",
        message: `Register Number "${rawReg.toUpperCase()}" has already submitted this exam.`,
      },
      { status: 409 }
    );
  }

  const config = normalizeIntegrityConfig(exam.integrityConfig);
  const seedKey = `${paperId}::${normReg}`;
  const { publicQuestions } = buildStudentExamVariant(
    exam.publicQuestions,
    seedKey,
    config
  );

  if (publicQuestions.length === 0) {
    return NextResponse.json(
      {
        error: "NO_MCQS",
        message: "This paper has no MCQ questions available for online quiz.",
      },
      { status: 400 }
    );
  }

  const durationSeconds = Math.max(60, (exam.durationMinutes || 15) * 60);
  const nowMs = Date.now();
  const startedAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + durationSeconds * 1000).toISOString();
  const sessionToken = crypto.randomUUID();
  const attemptId = `reg_${normReg}`;

  // Compute sequential section deadlines if SECTIONAL_LOCKED timer mode is enabled
  let sectionDeadlines: Record<string, string> | undefined;
  if (
    exam.timerMode === "SECTIONAL_LOCKED" &&
    Array.isArray(exam.sections) &&
    exam.sections.length > 0
  ) {
    sectionDeadlines = {};
    let cursorMs = nowMs;
    const defaultPerSectionSecs = Math.max(
      60,
      Math.floor(durationSeconds / exam.sections.length)
    );
    for (const sec of exam.sections) {
      const secSecs = sec.durationMinutes
        ? sec.durationMinutes * 60
        : defaultPerSectionSecs;
      cursorMs += secSecs * 1000;
      sectionDeadlines[sec.id] = new Date(cursorMs).toISOString();
    }
  }

  await saveServerAttemptSession({
    paperId,
    registerNumberNormalized: normReg,
    sessionToken,
    startedAt,
    expiresAt,
    durationSeconds,
    mode: config.mode,
    questionIds: publicQuestions.map((q) => q.id),
    ...(sectionDeadlines ? { sectionDeadlines } : {}),
  });

  // Return publicQuestions ONLY — zero correctAnswer / correctOptions / numericalAnswer / explanation!
  return NextResponse.json({
    attemptId,
    sessionToken,
    startedAt,
    expiresAt,
    durationSeconds,
    graceSeconds: 30,
    deliveryMode: exam.deliveryMode || "OMR_PRINT",
    timerMode: exam.timerMode || "GLOBAL",
    sections: exam.sections,
    passages: exam.passages,
    sectionDeadlines,
    virtualCalculator: Boolean(exam.virtualCalculator),
    conditionalBonusUnlock: exam.conditionalBonusUnlock,
    qualifyingPercent: exam.qualifyingPercent,
    integrityConfig: config,
    publicQuestions,
    positiveMark: exam.positiveMark,
    negativeMark: exam.negativeMark,
  });
}
