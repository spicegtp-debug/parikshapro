import { NextRequest, NextResponse } from "next/server";
import {
  getEffectiveEnabledExamIds,
} from "@/lib/course-scope";
import { resolvePresetIdAlias } from "@/lib/exam-presets";
import {
  computeExamPsychometrics,
  computeStudentScorecardAnalytics,
} from "@/lib/psychometrics";
import {
  loadExamAuthoritativeOnServer,
  loadInstituteOnServer,
  loadSubmissionsForPaperOnServer,
  registerServerLocalPaper,
} from "@/lib/server-paper-store";
import { normalizeRegisterNumber } from "@/lib/storage";
import { Institute, Paper, Submission } from "@/types/schema";

interface ExamAnalyticsRequestBody {
  role?: "student" | "teacher" | "owner";
  registerNumber?: string;
  batchId?: string;
  activeStaffId?: string;
  institute?: Institute;
  localPaper?: Paper;
  localSubmission?: Submission;
  localSubmissions?: Submission[];
}

function mergeSubmissions(
  serverSubs: Submission[],
  localSubs: Submission[] = [],
  singleSub?: Submission
): Submission[] {
  const map = new Map<string, Submission>();
  for (const s of serverSubs) {
    const key = normalizeRegisterNumber(s.registerNumber) || s.id;
    map.set(key, s);
  }
  for (const s of localSubs) {
    const key = normalizeRegisterNumber(s.registerNumber) || s.id;
    if (!map.has(key)) {
      map.set(key, s);
    }
  }
  if (singleSub) {
    const key = normalizeRegisterNumber(singleSub.registerNumber) || singleSub.id;
    if (!map.has(key)) {
      map.set(key, singleSub);
    }
  }
  return Array.from(map.values());
}

async function handleExamAnalytics(
  request: NextRequest,
  examIdRaw: string,
  body: ExamAnalyticsRequestBody
) {
  const examId = decodeURIComponent(examIdRaw || "").trim();
  if (!examId) {
    return NextResponse.json(
      { error: "MISSING_EXAM_ID", message: "Exam ID is required." },
      { status: 400 }
    );
  }

  if (body.localPaper && body.localPaper.id === examId) {
    registerServerLocalPaper(body.localPaper);
  }

  const exam = await loadExamAuthoritativeOnServer(examId);
  if (!exam) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "Exam paper not found." },
      { status: 404 }
    );
  }

  const role = body.role || "student";
  const serverSubs = await loadSubmissionsForPaperOnServer(examId);
  const allSubs = mergeSubmissions(
    serverSubs,
    body.localSubmissions,
    body.localSubmission
  );

  if (role === "student") {
    const normReg = normalizeRegisterNumber(
      body.registerNumber || body.localSubmission?.registerNumber || ""
    );
    if (!normReg) {
      return NextResponse.json(
        {
          error: "MISSING_REGISTER_NUMBER",
          message: "Register Number is required for student analytics.",
        },
        { status: 400 }
      );
    }

    const studentSub = allSubs.find(
      (s) => normalizeRegisterNumber(s.registerNumber) === normReg
    );
    if (!studentSub) {
      return NextResponse.json(
        {
          error: "SUBMISSION_NOT_FOUND",
          message: "Student submission not found for this exam.",
        },
        { status: 404 }
      );
    }

    const analytics = computeStudentScorecardAnalytics({
      studentSubmission: studentSub,
      cohortSubmissions: allSubs,
      marksPerCorrect: exam.positiveMark || 1,
      penaltyPerWrong: exam.negativeMark || 0,
      sections: exam.sections,
      totalQuestionCount: exam.publicQuestions.length,
    });

    // Strict student-safe DTO: zero other students' PII, names, phones, or answer keys
    return NextResponse.json({
      role: "student",
      analytics,
    });
  }

  // Teacher / Owner Forensics — enforce course/faculty scoping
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
      role !== "owner"
    ) {
      return NextResponse.json(
        {
          error: "COURSE_SCOPE_DENIED",
          message:
            "This exam belongs to a course outside your active faculty/institute scope.",
        },
        { status: 403 }
      );
    }
  }

  const batchFilter = (body.batchId || "").trim();
  const filteredSubs =
    batchFilter && batchFilter !== "all"
      ? allSubs.filter(
          (s) =>
            (s.batchId || exam.batchId || exam.batchCode || "Unassigned") ===
            batchFilter
        )
      : allSubs;

  const forensics = computeExamPsychometrics({
    paperId: exam.paperId,
    questions: exam.publicQuestions.map((q) => ({
      id: q.id,
      question: q.question,
      cbtType: q.cbtType,
      sectionId: q.sectionId,
    })),
    answerKeys: exam.answerKeys,
    submissions: filteredSubs,
  });

  const availableBatches = Array.from(
    new Set(
      allSubs
        .map((s) => s.batchId || exam.batchId || exam.batchCode || "")
        .filter(Boolean)
    )
  );

  return NextResponse.json({
    role,
    forensics,
    availableBatches,
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ examId: string }> }
) {
  const { examId } = await context.params;
  const sp = request.nextUrl.searchParams;
  const rawRole = sp.get("role");
  const role: "student" | "teacher" | "owner" =
    rawRole === "teacher" || rawRole === "owner" ? rawRole : "student";

  return handleExamAnalytics(request, examId, {
    role,
    registerNumber: sp.get("registerNumber") || undefined,
    batchId: sp.get("batchId") || undefined,
    activeStaffId: sp.get("activeStaffId") || undefined,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ examId: string }> }
) {
  const { examId } = await context.params;
  let body: ExamAnalyticsRequestBody = {};
  try {
    body = (await request.json()) as ExamAnalyticsRequestBody;
  } catch {
    body = {};
  }
  return handleExamAnalytics(request, examId, body);
}
