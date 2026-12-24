import { NextRequest, NextResponse } from "next/server";
import { getEffectiveEnabledExamIds } from "@/lib/course-scope";
import { resolvePresetIdAlias } from "@/lib/exam-presets";
import {
  DEFAULT_CSV_EXPORT_PROFILE,
  exportToCsv,
  exportToDocxBuffer,
  exportToMoodleAiken,
  exportToMoodleGift,
  exportToMoodleXml,
  exportToPlainText,
  exportToXlsxBuffer,
  LmsExportFormat,
  LmsExportLanguage,
  normalizeQuestionsForExport,
  validateForExport,
  validateMoodleXmlStructure,
} from "@/lib/lms-exporters";
import {
  loadExamAuthoritativeOnServer,
  loadInstituteOnServer,
  registerServerLocalPaper,
} from "@/lib/server-paper-store";
import { assertFeatureEnabled } from "@/lib/usage-quota-store";
import {
  Institute,
  LmsExportProfile,
  Paper,
  QuestionItem,
} from "@/types/schema";

interface ExportRequestBody {
  role?: "owner" | "admin" | "faculty" | "student";
  paperId?: string;
  localPaper?: Paper;
  institute?: Institute;
  activeStaffId?: string;
  format?: LmsExportFormat;
  language?: LmsExportLanguage;
  profile?: LmsExportProfile;
  prependPassage?: boolean;
  autoNormalizeSmartChars?: boolean;
  skipIncompatible?: boolean;
  overrideCriticalBlocked?: boolean;
}

export async function POST(request: NextRequest) {
  let body: ExportRequestBody;
  try {
    body = (await request.json()) as ExportRequestBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid export request." },
      { status: 400 }
    );
  }

  // Strictly block students from LMS answer-key exports
  if (body.role === "student") {
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Students cannot export answer keys or LMS files.",
      },
      { status: 403 }
    );
  }

  const format = body.format || "csv";
  const lang = body.language || "en";
  const profile = body.profile || DEFAULT_CSV_EXPORT_PROFILE;

  const sourcePaper: Paper | null = body.localPaper || null;
  if (sourcePaper?.id) {
    registerServerLocalPaper(sourcePaper);
  }

  const paperId = (body.paperId || sourcePaper?.id || "").trim();
  const serverExam = paperId
    ? await loadExamAuthoritativeOnServer(paperId)
    : null;

  if (!sourcePaper && !serverExam) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "Exam paper not found for export." },
      { status: 404 }
    );
  }

  const instituteId =
    sourcePaper?.instituteId || serverExam?.instituteId || body.institute?.id || "";
  const cloudInst = instituteId
    ? await loadInstituteOnServer(instituteId)
    : null;
  const scopedInst: Institute | null = cloudInst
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

  const examCourseId = sourcePaper?.courseId || serverExam?.courseId;
  const exportGate = await assertFeatureEnabled(
    instituteId || undefined,
    "lmsExport",
    scopedInst,
    true
  );
  if (!exportGate.ok) {
    return NextResponse.json(
      {
        error: exportGate.error,
        feature: "lmsExport",
        upgradeHint: exportGate.upgradeHint,
        message: exportGate.message,
      },
      { status: exportGate.status }
    );
  }
  if (scopedInst && examCourseId) {
    const allowedIds = new Set(
      getEffectiveEnabledExamIds(scopedInst, false).map((id) =>
        resolvePresetIdAlias(id)
      )
    );
    const normCourse = resolvePresetIdAlias(examCourseId);
    if (
      allowedIds.size > 0 &&
      !allowedIds.has(examCourseId) &&
      !allowedIds.has(normCourse) &&
      body.role !== "owner"
    ) {
      return NextResponse.json(
        {
          error: "COURSE_SCOPE_DENIED",
          message: "Exam course is outside your active faculty/institute scope.",
        },
        { status: 403 }
      );
    }
  }

  // Rehydrate full questions (including answer keys from serverExam when client paper is stripped)
  const rawQuestions: QuestionItem[] =
    sourcePaper?.questions && sourcePaper.questions.length > 0
      ? sourcePaper.questions.map((q) => {
          const key = serverExam?.answerKeys?.[q.id];
          return key
            ? {
                ...q,
                correctAnswer: q.correctAnswer || key.correctAnswer,
                correctOptions: q.correctOptions || key.correctOptions,
                numericalAnswer: q.numericalAnswer || key.numericalAnswer,
                explanation: q.explanation || key.explanation,
                explanation_ml: q.explanation_ml || key.explanation_ml,
                explanation_en: q.explanation_en || key.explanation_en,
              }
            : q;
        })
      : (serverExam?.publicQuestions || []).map((pq) => {
          const key = serverExam?.answerKeys?.[pq.id];
          return {
            ...pq,
            correctAnswer: key?.correctAnswer || "A",
            correctOptions: key?.correctOptions,
            numericalAnswer: key?.numericalAnswer,
            explanation: key?.explanation || "",
            explanation_ml: key?.explanation_ml,
            explanation_en: key?.explanation_en,
          };
        });

  const normalized = normalizeQuestionsForExport(rawQuestions, {
    passages: sourcePaper?.passages || serverExam?.passages,
    defaultMarks:
      sourcePaper?.markingScheme?.positiveMark ?? serverExam?.positiveMark ?? 1,
    defaultPenalty:
      sourcePaper?.markingScheme?.negativeMark ?? serverExam?.negativeMark ?? 0,
    prependPassage: body.prependPassage ?? true,
    autoNormalizeSmartChars:
      body.autoNormalizeSmartChars ?? format === "moodle_aiken",
  });

  const policy = scopedInst?.bilingualParityPolicy || "WARN_ONLY";
  const effectivePolicy =
    body.overrideCriticalBlocked && (body.role === "owner" || body.role === "admin")
      ? "WARN_ONLY"
      : policy;

  const validation = validateForExport(normalized, format, effectivePolicy);

  if (validation.blockerCount > 0 && !body.skipIncompatible) {
    return NextResponse.json(
      {
        error: "EXPORT_VALIDATION_FAILED",
        message: `${validation.blockerCount} blocker issue(s) found before export.`,
        validation,
      },
      { status: 422 }
    );
  }

  const blockedSet = new Set(validation.blockedQIds);
  const questionsToExport = body.skipIncompatible
    ? normalized.filter((q) => !blockedSet.has(q.id))
    : normalized;

  if (questionsToExport.length === 0) {
    return NextResponse.json(
      {
        error: "NO_VALID_QUESTIONS",
        message: "No valid questions remained after filtering blockers.",
      },
      { status: 422 }
    );
  }

  const title = sourcePaper?.title || serverExam?.title || "parikshapro-export";
  const safeSlug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "parikshapro-export";

  if (format === "csv") {
    const csv = exportToCsv(questionsToExport, lang, profile);
    return new NextResponse(Buffer.from(csv, "utf8"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeSlug}.csv"`,
      },
    });
  }

  if (format === "xlsx") {
    const bytes = exportToXlsxBuffer(questionsToExport, lang, profile);
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${safeSlug}.xlsx"`,
      },
    });
  }

  if (format === "classplus_table" || format === "appx_table") {
    const bytes = await exportToDocxBuffer(questionsToExport, format, lang);
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${safeSlug}-${format}.docx"`,
      },
    });
  }

  if (format === "edugorilla_txt" || format === "teachmania_txt") {
    const txt = exportToPlainText(questionsToExport, format, lang);
    return new NextResponse(Buffer.from(txt, "utf8"), {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeSlug}-${format}.txt"`,
      },
    });
  }

  if (format === "moodle_aiken") {
    const aiken = exportToMoodleAiken(questionsToExport, lang);
    return new NextResponse(Buffer.from(aiken, "utf8"), {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeSlug}-aiken.txt"`,
      },
    });
  }

  if (format === "moodle_gift") {
    const gift = exportToMoodleGift(questionsToExport, lang, title);
    return new NextResponse(Buffer.from(gift, "utf8"), {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeSlug}-gift.txt"`,
      },
    });
  }

  const xml = exportToMoodleXml(questionsToExport, lang, title);
  const xmlCheck = validateMoodleXmlStructure(xml);
  if (!xmlCheck.valid) {
    return NextResponse.json(
      { error: "XML_INVALID", message: xmlCheck.reason },
      { status: 500 }
    );
  }
  return new NextResponse(Buffer.from(xml, "utf8"), {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeSlug}-moodle.xml"`,
    },
  });
}
