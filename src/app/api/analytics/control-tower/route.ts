import { NextRequest, NextResponse } from "next/server";
import {
  getActiveStaffMember,
  getEffectiveEnabledExamIds,
} from "@/lib/course-scope";
import {
  computeControlTowerMetrics,
  ControlTowerWindow,
} from "@/lib/psychometrics";
import { loadInstituteDatasetOnServer } from "@/lib/server-paper-store";
import { Institute, Paper, Submission } from "@/types/schema";

interface ControlTowerRequestBody {
  role?: "owner" | "admin" | "faculty" | "student";
  instituteId?: string;
  activeStaffId?: string;
  window?: ControlTowerWindow;
  courseFilter?: string;
  institute?: Institute;
  localPapers?: Paper[];
  localSubmissions?: Submission[];
}

function normalizeWindow(raw?: unknown): ControlTowerWindow {
  if (raw === "14d" || raw === "30d" || raw === "90d" || raw === "all") {
    return raw;
  }
  return "30d";
}

async function handleControlTower(body: ControlTowerRequestBody) {
  if (body.role === "student") {
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Students cannot access institute Control Tower analytics.",
      },
      { status: 403 }
    );
  }

  const instituteId = (
    body.instituteId ||
    body.institute?.id ||
    ""
  ).trim();

  const serverDataset = instituteId
    ? await loadInstituteDatasetOnServer(instituteId)
    : { institute: null, papers: [], submissionsByPaper: {} };

  const mergedInstitute: Institute | null = serverDataset.institute
    ? {
        ...serverDataset.institute,
        ...(body.institute?.branches && !serverDataset.institute.branches
          ? { branches: body.institute.branches }
          : {}),
        ...(body.institute?.batches && !serverDataset.institute.batches
          ? { batches: body.institute.batches }
          : {}),
        ...(body.institute?.staffMembers &&
        !serverDataset.institute.staffMembers
          ? { staffMembers: body.institute.staffMembers }
          : {}),
        ...(body.activeStaffId
          ? { activeStaffId: body.activeStaffId }
          : body.institute?.activeStaffId
          ? { activeStaffId: body.institute.activeStaffId }
          : {}),
      }
    : body.institute
    ? {
        ...body.institute,
        ...(body.activeStaffId ? { activeStaffId: body.activeStaffId } : {}),
      }
    : null;

  // Merge papers cleanly by id
  const paperMap = new Map<string, Paper>();
  for (const p of serverDataset.papers) paperMap.set(p.id, p);
  for (const lp of body.localPapers || []) {
    if (!paperMap.has(lp.id)) paperMap.set(lp.id, lp);
  }
  const allPapers = Array.from(paperMap.values());

  // Merge submissions cleanly by paperId + normalized id/reg
  const subMap = new Map<string, Submission>();
  for (const subs of Object.values(serverDataset.submissionsByPaper)) {
    for (const s of subs) {
      subMap.set(`${s.paperId}::${s.id}`, s);
    }
  }
  for (const ls of body.localSubmissions || []) {
    const key = `${ls.paperId}::${ls.id}`;
    if (!subMap.has(key)) subMap.set(key, ls);
  }
  const allSubmissions = Array.from(subMap.values());

  // Enforce institute enabledExamIds + optional faculty assignedCourseIds
  const activeStaff = getActiveStaffMember(mergedInstitute);
  const isScopedFaculty = activeStaff?.role === "faculty";
  const allowedCourseIds =
    mergedInstitute &&
    ((Array.isArray(mergedInstitute.enabledExamIds) &&
      mergedInstitute.enabledExamIds.length > 0) ||
      isScopedFaculty)
      ? getEffectiveEnabledExamIds(mergedInstitute, false)
      : undefined;

  const metrics = computeControlTowerMetrics({
    exams: allPapers,
    submissions: allSubmissions,
    institute: mergedInstitute,
    window: normalizeWindow(body.window),
    courseFilter: (body.courseFilter || "all").trim() || "all",
    allowedCourseIds,
  });

  // Redact unmasked phone numbers when viewing as restricted faculty
  const safeDropoutRisks = isScopedFaculty
    ? metrics.dropoutRisks.map((d) => ({ ...d, phone: "" }))
    : metrics.dropoutRisks;

  return NextResponse.json({
    metrics: {
      ...metrics,
      dropoutRisks: safeDropoutRisks,
    },
    isScopedFaculty,
    scopedStaffName: activeStaff?.name || null,
    allowedCourseIds: allowedCourseIds || null,
  });
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const rawRole = sp.get("role");
  const role: ControlTowerRequestBody["role"] =
    rawRole === "student" ||
    rawRole === "faculty" ||
    rawRole === "admin" ||
    rawRole === "owner"
      ? rawRole
      : "owner";

  return handleControlTower({
    role,
    instituteId: sp.get("instituteId") || undefined,
    activeStaffId: sp.get("activeStaffId") || undefined,
    window: normalizeWindow(sp.get("window")),
    courseFilter: sp.get("courseFilter") || "all",
  });
}

export async function POST(request: NextRequest) {
  let body: ControlTowerRequestBody = {};
  try {
    body = (await request.json()) as ControlTowerRequestBody;
  } catch {
    body = {};
  }
  return handleControlTower(body);
}
