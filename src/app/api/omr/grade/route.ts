import { NextRequest, NextResponse } from "next/server";
import { getEffectiveEnabledExamIds } from "@/lib/course-scope";
import { resolvePresetIdAlias } from "@/lib/exam-presets";
import { maskPhoneNumber } from "@/lib/firestore-service";
import { OmrSetCode } from "@/lib/omr-layout";
import {
  OmrPaperOrderMode,
  resolveOmrSetAnswerKey,
} from "@/lib/omr-set-key";
import {
  addRationals,
  numberToRational,
  rationalToScore,
  reduceRational,
  scoreExamExact,
  StudentAnswerValue,
} from "@/lib/scoring-engine";
import {
  loadExamAuthoritativeOnServer,
  loadInstituteOnServer,
  registerServerLocalPaper,
  upsertServerSubmission,
} from "@/lib/server-paper-store";
import {
  assertFeatureEnabled,
  checkAndConsumeQuota,
} from "@/lib/usage-quota-store";
import { normalizeRegisterNumber } from "@/lib/storage";
import {
  Institute,
  OptionKey,
  Paper,
  Submission,
  SubmissionQuestionAttempt,
} from "@/types/schema";

interface OmrResponseInput {
  qIndex: number;
  chosen: string[] | null;
  status?: "ANSWERED" | "BLANK" | "MULTIPLE_MARK" | "LOW_CONFIDENCE";
}

interface OmrGradeRequestBody {
  role?: "student" | "teacher" | "owner";
  activeStaffId?: string;
  institute?: Institute;
  localPaper?: Paper;
  paperId?: string;
  setCode?: OmrSetCode;
  paperOrderMode?: OmrPaperOrderMode;
  rollNo?: string;
  studentName?: string;
  phone?: string;
  batchId?: string;
  branchId?: string;
  facultyId?: string;
  facultyName?: string;
  responses?: OmrResponseInput[];
  manualOverrides?: Record<string, string[] | null>;
  saveToSubmissions?: boolean;
  overwriteConfirmed?: boolean;
}

const VALID_OPTS: OptionKey[] = ["A", "B", "C", "D"];

function normalizeChosenList(raw: unknown): OptionKey[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<OptionKey>();
  for (const item of raw) {
    const clean = String(item || "").trim().toUpperCase();
    if (VALID_OPTS.includes(clean as OptionKey) && !seen.has(clean as OptionKey)) {
      seen.add(clean as OptionKey);
    }
  }
  return Array.from(seen);
}

export async function POST(request: NextRequest) {
  let body: OmrGradeRequestBody;
  try {
    body = (await request.json()) as OmrGradeRequestBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid OMR grading payload." },
      { status: 400 }
    );
  }

  // Strictly block students from probing authoritative Master Answer Keys via OMR grader
  if (body.role === "student") {
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Only authorized faculty, admin, or owners may grade OMR sheets.",
      },
      { status: 403 }
    );
  }

  const paperId = (body.paperId || "").trim();
  if (!paperId) {
    return NextResponse.json(
      { error: "MISSING_PAPER_ID", message: "Paper ID is required." },
      { status: 400 }
    );
  }

  if (body.localPaper && body.localPaper.id === paperId) {
    registerServerLocalPaper(body.localPaper);
  }

  const exam = await loadExamAuthoritativeOnServer(paperId);
  if (!exam) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "Exam paper not found on server." },
      { status: 404 }
    );
  }

  // Course / Faculty workspace scoping guard
  const cloudInst = await loadInstituteOnServer(exam.instituteId);
  const instituteForScope: Institute | null = cloudInst
    ? {
        ...cloudInst,
        ...(body.activeStaffId ? { activeStaffId: body.activeStaffId } : {}),
      }
    : body.institute
    ? {
        ...body.institute,
        ...(body.activeStaffId ? { activeStaffId: body.activeStaffId } : {}),
      }
    : null;

  const omrGate = await assertFeatureEnabled(
    exam.instituteId,
    "omrScanner",
    instituteForScope,
    Boolean(body.saveToSubmissions)
  );
  if (!omrGate.ok) {
    return NextResponse.json(
      {
        error: omrGate.error,
        feature: "omrScanner",
        upgradeHint: omrGate.upgradeHint,
        message: omrGate.message,
      },
      { status: omrGate.status }
    );
  }

  if (instituteForScope && exam.courseId) {
    const allowedIds = new Set(
      getEffectiveEnabledExamIds(instituteForScope, false).map((id) =>
        resolvePresetIdAlias(id)
      )
    );
    const normExamCourse = resolvePresetIdAlias(exam.courseId);
    if (
      allowedIds.size > 0 &&
      !allowedIds.has(exam.courseId) &&
      !allowedIds.has(normExamCourse) &&
      body.role !== "owner"
    ) {
      return NextResponse.json(
        {
          error: "COURSE_SCOPE_DENIED",
          message:
            "This paper belongs to a course outside your active faculty/institute scope.",
        },
        { status: 403 }
      );
    }
  }

  const setCode: OmrSetCode =
    body.setCode === "B" || body.setCode === "C" || body.setCode === "D"
      ? body.setCode
      : "A";
  const paperOrderMode: OmrPaperOrderMode =
    body.paperOrderMode === "canonical" ? "canonical" : "shuffled_set";

  const resolvedRows = resolveOmrSetAnswerKey({
    paperId: exam.paperId,
    setCode,
    publicQuestions: exam.publicQuestions,
    answerKeys: exam.answerKeys,
    sections: exam.sections,
    defaultPositiveMark: exam.positiveMark || 1,
    defaultNegativeMark: exam.negativeMark || 0,
    paperOrderMode,
  });

  if (resolvedRows.length === 0) {
    return NextResponse.json(
      {
        error: "NO_OBJECTIVE_QUESTIONS",
        message: "This paper has no objective MCQ/MSQ questions to grade via OMR.",
      },
      { status: 400 }
    );
  }

  const responseByIndex = new Map<number, OmrResponseInput>();
  for (const r of Array.isArray(body.responses) ? body.responses : []) {
    if (typeof r?.qIndex === "number") {
      responseByIndex.set(r.qIndex, r);
    }
  }
  const manualOverrides = body.manualOverrides || {};

  const canonicalAnswers: Record<string, StudentAnswerValue> = {};
  const scorableInputs = resolvedRows.map((row) => row.scorableInput);
  const multiMarkedRowIndices = new Set<number>();
  const rowChoicesDisplay = new Map<number, OptionKey[]>();

  for (const row of resolvedRows) {
    const hasOverride = Object.prototype.hasOwnProperty.call(
      manualOverrides,
      String(row.rowIndex)
    );
    const rawResp = responseByIndex.get(row.rowIndex);
    const effectiveDisplayChosen = hasOverride
      ? normalizeChosenList(manualOverrides[String(row.rowIndex)])
      : normalizeChosenList(rawResp?.chosen);

    rowChoicesDisplay.set(row.rowIndex, effectiveDisplayChosen);

    if (effectiveDisplayChosen.length === 0) {
      canonicalAnswers[row.questionId] = undefined;
      continue;
    }

    if (row.cbtType === "MSQ") {
      canonicalAnswers[row.questionId] = effectiveDisplayChosen.map(
        (d) => row.displayToCanonical[d]
      );
    } else if (effectiveDisplayChosen.length > 1) {
      // Double-marked bubble on single-choice MCQ -> invalidated (wrong with penalty)
      multiMarkedRowIndices.add(row.rowIndex);
      canonicalAnswers[row.questionId] = "__MULTI_INVALID__";
    } else {
      canonicalAnswers[row.questionId] =
        row.displayToCanonical[effectiveDisplayChosen[0]];
    }
  }

  const exactResult = scoreExamExact({
    questions: scorableInputs,
    answers: canonicalAnswers,
    sections: exam.sections,
    qualifyingPercent: exam.qualifyingPercent,
  });

  // Override exact score outcomes where MCQ row was double-marked (still wrong, never accidental match)
  let totalScore = exactResult.score;
  let wrongCount = exactResult.wrongCount;
  const correctCount = exactResult.correctCount;
  const partialCount = exactResult.partialCount;
  const skippedCount = exactResult.skippedCount;

  // Ensure score matches outcomes directly via rational sum if any sanity check needed
  if (multiMarkedRowIndices.size > 0) {
    let totalRat = { num: 0, den: 1 };
    for (const row of resolvedRows) {
      if (multiMarkedRowIndices.has(row.rowIndex)) {
        const pen = reduceRational(-row.penaltyNum, row.penaltyDen || 1);
        totalRat = addRationals(totalRat, pen);
      } else {
        const out = exactResult.outcomesByQuestion[row.questionId];
        if (out) totalRat = addRationals(totalRat, out.earnedRational);
      }
    }
    totalScore = rationalToScore(totalRat);
    wrongCount = exactResult.wrongCount; // "__MULTI_INVALID__" already scores as "wrong" in scoreExamExact!
  }

  const rowOverlays = resolvedRows.map((row) => {
    const chosenDisp = rowChoicesDisplay.get(row.rowIndex) || [];
    const outcome = exactResult.outcomesByQuestion[row.questionId];
    const isMulti = multiMarkedRowIndices.has(row.rowIndex);
    const status: "correct" | "wrong" | "partial" | "blank" | "multi" = isMulti
      ? "multi"
      : outcome?.status === "skipped" || chosenDisp.length === 0
      ? "blank"
      : outcome?.status === "correct"
      ? "correct"
      : outcome?.status === "partial"
      ? "partial"
      : "wrong";

    return {
      qIndex: row.rowIndex,
      questionNumber: row.questionNumber,
      questionId: row.questionId,
      cbtType: row.cbtType,
      chosenDisplay: chosenDisp,
      masterKeyDisplay:
        row.cbtType === "MSQ"
          ? row.displayCorrectOptions
          : [row.displayCorrectOption],
      status,
      earnedScore: outcome?.earnedScore ?? 0,
      maxScore: outcome?.maxScore ?? row.marksPerCorrect,
    };
  });

  const questionAttempts: SubmissionQuestionAttempt[] = resolvedRows.map(
    (row, idx) => {
      const outcome = exactResult.outcomesByQuestion[row.questionId];
      const canonicalChosen = canonicalAnswers[row.questionId];
      const chosenVal =
        canonicalChosen === undefined ||
        canonicalChosen === null ||
        canonicalChosen === "__MULTI_INVALID__"
          ? undefined
          : Array.isArray(canonicalChosen)
          ? canonicalChosen
          : String(canonicalChosen);
      return {
        qId: row.questionId,
        questionOrder: idx + 1,
        sectionId: row.sectionId,
        cbtType: row.cbtType,
        ...(chosenVal !== undefined ? { chosen: chosenVal } : {}),
        correct: outcome?.status === "correct",
        ...(outcome?.status === "partial" ? { isPartial: true } : {}),
        ...(outcome?.status === "skipped" ? { skipped: true } : {}),
        earned: outcome?.earnedScore ?? 0,
        maxMarks: outcome?.maxScore ?? row.marksPerCorrect,
        timeSpentMs: 0,
        changes: 0,
      };
    }
  );

  const rawRoll = (body.rollNo || "").trim().toUpperCase();
  const normRoll = normalizeRegisterNumber(rawRoll);
  const studentName = (body.studentName || "").trim() || (rawRoll ? `Roll ${rawRoll}` : "OMR Candidate");
  const cleanPhone = (body.phone || "").trim();

  const totalAttempted = correctCount + partialCount + wrongCount;
  const accuracyPct =
    totalAttempted > 0
      ? Math.round(((correctCount + partialCount * 0.5) / totalAttempted) * 100)
      : 0;
  const instituteLabel =
    instituteForScope?.instituteName ||
    cloudInst?.instituteName ||
    "ParikshaPro Academy";
  const maxScore =
    exactResult.maxScore ||
    rationalToScore(
      resolvedRows.reduce(
        (acc, r) => addRationals(acc, numberToRational(r.marksPerCorrect)),
        { num: 0, den: 1 }
      )
    );

  const whatsAppTextEn = [
    `*${instituteLabel}* — OMR Exam Scorecard`,
    `Exam: ${exam.title} (Set ${setCode})`,
    `Student: ${studentName}${rawRoll ? ` | Roll No: ${rawRoll}` : ""}`,
    `Score: *${totalScore} / ${maxScore}*`,
    `Correct: ${correctCount} | Wrong: ${wrongCount} | Skipped: ${skippedCount} | Accuracy: ${accuracyPct}%`,
  ].join("\n");

  const whatsAppTextMl = [
    `*${instituteLabel}* — OMR പരീക്ഷാ ഫലം`,
    `പരീക്ഷ: ${exam.title} (സെറ്റ് ${setCode})`,
    `വിദ്യാർത്ഥി: ${studentName}${rawRoll ? ` | റോൾ നമ്പർ: ${rawRoll}` : ""}`,
    `മാർക്ക്: *${totalScore} / ${maxScore}*`,
    `ശരി: ${correctCount} | തെറ്റ്: ${wrongCount} | ഒഴിവാക്കിയത്: ${skippedCount} | കൃത്യത: ${accuracyPct}%`,
  ].join("\n");

  const cleanWaPhone = cleanPhone.replace(/\D/g, "");
  const phonePrefix = cleanWaPhone.length >= 10 ? cleanWaPhone : "";
  const whatsAppParentUrlEn = `https://wa.me/${phonePrefix}?text=${encodeURIComponent(
    whatsAppTextEn
  )}`;
  const whatsAppParentUrlMl = `https://wa.me/${phonePrefix}?text=${encodeURIComponent(
    whatsAppTextMl
  )}`;

  let savedToCloud = false;
  let updatedExisting = false;
  let savedSubmission: Submission | undefined;

  if (body.saveToSubmissions) {
    if (!normRoll) {
      return NextResponse.json(
        {
          error: "MISSING_ROLL_NO",
          message: "Roll Number is required before saving to the Rank List.",
        },
        { status: 400 }
      );
    }

    const docId = `reg_${normRoll}`;
    const submission: Submission = {
      id: docId,
      paperId: exam.paperId,
      instituteId: exam.instituteId,
      registerNumber: rawRoll,
      rollNo: rawRoll,
      name: studentName,
      phone: cleanPhone,
      maskedPhone: maskPhoneNumber(cleanPhone),
      score: totalScore,
      maxScore,
      correctCount,
      wrongCount,
      skippedCount,
      timeTakenSeconds: 0,
      submittedAt: new Date().toISOString(),
      source: "OMR_SCAN",
      setCode,
      pattern: exam.pattern,
      courseId: exam.courseId,
      batchId: body.batchId?.trim() || undefined,
      branchId: body.branchId?.trim() || undefined,
      facultyId: body.facultyId?.trim() || body.activeStaffId || undefined,
      facultyName: body.facultyName?.trim() || undefined,
      passedQualifying: exactResult.passedQualifying,
      sectionBreakdown:
        exactResult.sectionBreakdown.length > 0
          ? exactResult.sectionBreakdown
          : undefined,
      questionAttempts,
    };

    const saveRes = await upsertServerSubmission(
      exam.paperId,
      submission,
      Boolean(body.overwriteConfirmed)
    );

    if (saveRes.duplicateError) {
      return NextResponse.json(
        {
          error: "DUPLICATE_ROLL_NO",
          message: saveRes.duplicateError,
          preview: {
            score: totalScore,
            maxScore,
            correctCount,
            wrongCount,
            skippedCount,
            accuracyPct,
            rowOverlays,
          },
        },
        { status: 409 }
      );
    }

    savedToCloud = saveRes.savedToCloud;
    updatedExisting = saveRes.updatedExisting;
    savedSubmission = submission;

    await checkAndConsumeQuota(
      exam.instituteId,
      "omrScansGraded",
      1,
      instituteForScope
    );
  }

  return NextResponse.json({
    ok: true,
    paperId: exam.paperId,
    setCode,
    paperOrderMode,
    score: totalScore,
    maxScore,
    correctCount,
    wrongCount,
    partialCount,
    skippedCount,
    accuracyPct,
    passedQualifying: exactResult.passedQualifying,
    sectionBreakdown: exactResult.sectionBreakdown,
    rowOverlays,
    savedToCloud,
    updatedExisting,
    submission: savedSubmission,
    whatsAppTextEn,
    whatsAppTextMl,
    whatsAppParentUrlEn,
    whatsAppParentUrlMl,
  });
}
