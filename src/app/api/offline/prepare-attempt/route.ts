import { NextRequest, NextResponse } from "next/server";
import { normalizeIntegrityConfig } from "@/lib/exam-integrity";
import {
  generateServerAttemptSecret,
  signServerEnvelope,
} from "@/lib/server-crypto";
import {
  loadExamAuthoritativeOnServer,
  registerServerLocalPaper,
} from "@/lib/server-paper-store";
import { Paper } from "@/types/schema";

interface PrepareOfflinePayload {
  paperId?: string;
  localPaper?: Paper;
}

export interface OfflinePackEnvelopeClaims {
  paperId: string;
  packSecret: string;
  durationMinutes: number;
  issuedAtIso: string;
}

export async function POST(request: NextRequest) {
  let body: PrepareOfflinePayload;
  try {
    body = (await request.json()) as PrepareOfflinePayload;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid offline download request." },
      { status: 400 }
    );
  }

  const paperId = (body.paperId || "").trim();
  if (!paperId) {
    return NextResponse.json(
      { error: "MISSING_PAPER_ID", message: "paperId is required." },
      { status: 400 }
    );
  }

  if (body.localPaper && body.localPaper.id === paperId) {
    registerServerLocalPaper(body.localPaper);
  }

  const exam = await loadExamAuthoritativeOnServer(paperId);
  if (!exam) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "Exam paper not found." },
      { status: 404 }
    );
  }

  if (exam.isPublished === false) {
    return NextResponse.json(
      { error: "ARCHIVED", message: "Archived exams cannot be downloaded." },
      { status: 403 }
    );
  }

  const packSecret = generateServerAttemptSecret();
  const claims: OfflinePackEnvelopeClaims = {
    paperId: exam.paperId,
    packSecret,
    durationMinutes: exam.durationMinutes || 15,
    issuedAtIso: new Date().toISOString(),
  };
  const packEnvelope = signServerEnvelope(claims);

  // Strictly strip all answer keys, solutions, and secrets before returning
  return NextResponse.json({
    ok: true,
    vaultSecret: packSecret,
    packEnvelope,
    payload: {
      paperId: exam.paperId,
      instituteId: exam.instituteId,
      title: exam.title,
      examTitle: exam.examTitle,
      durationMinutes: exam.durationMinutes || 15,
      maxMarks: exam.maxMarks,
      language: exam.language,
      pattern: exam.pattern,
      courseId: exam.courseId,
      courseName: exam.courseName,
      deliveryMode: exam.deliveryMode || "OMR_PRINT",
      timerMode: exam.timerMode || "GLOBAL",
      sections: exam.sections,
      passages: exam.passages,
      virtualCalculator: Boolean(exam.virtualCalculator),
      conditionalBonusUnlock: exam.conditionalBonusUnlock,
      positiveMark: exam.positiveMark,
      negativeMark: exam.negativeMark,
      integrityConfig: normalizeIntegrityConfig(exam.integrityConfig),
      branding: exam.branding,
      publicQuestions: exam.publicQuestions,
    },
  });
}
