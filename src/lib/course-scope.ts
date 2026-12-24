import {
  ALL_EXAM_PRESETS,
  DEFAULT_KERALA_CORE_IDS,
  EXAM_CATEGORIES,
  ExamCategoryGroup,
  ExamCoursePreset,
  resolvePresetIdAlias,
  UNIVERSAL_EXAM_PRESETS,
} from "@/lib/exam-presets";
import { Institute, Paper, StaffMember } from "@/types/schema";

export function hasUnconfiguredCourseScope(institute?: Institute | null): boolean {
  return !institute?.enabledExamIds || institute.enabledExamIds.length === 0;
}

export function getActiveStaffMember(
  institute?: Institute | null
): StaffMember | null {
  if (!institute?.staffMembers || institute.staffMembers.length === 0) {
    return null;
  }
  if (!institute.activeStaffId) return null;
  return (
    institute.staffMembers.find((m) => m.id === institute.activeStaffId) || null
  );
}

/**
 * Resolves the exact list of exam presets an institute (and optional active faculty member)
 * sees in `/create`, dashboards, and portal filters.
 */
export function getEffectiveEnabledExamIds(
  institute?: Institute | null,
  showAllFallback = false
): string[] {
  const customIds = (institute?.customExamPresets || []).map((c) => c.id);
  const allKnownIds = [...UNIVERSAL_EXAM_PRESETS.map((p) => p.id), ...customIds];

  let baseIds: string[];
  if (showAllFallback) {
    baseIds = allKnownIds;
  } else if (
    Array.isArray(institute?.enabledExamIds) &&
    institute.enabledExamIds.length > 0
  ) {
    baseIds = institute.enabledExamIds;
  } else {
    // Backward compatibility: default to core Kerala presets without hiding saved papers
    baseIds = [...DEFAULT_KERALA_CORE_IDS, ...customIds];
  }

  // Optional faculty course scoping
  const activeStaff = getActiveStaffMember(institute);
  if (
    activeStaff &&
    activeStaff.role === "faculty" &&
    Array.isArray(activeStaff.assignedCourseIds) &&
    activeStaff.assignedCourseIds.length > 0
  ) {
    const allowedSet = new Set(
      activeStaff.assignedCourseIds.map((id) => resolvePresetIdAlias(id))
    );
    const intersected = baseIds.filter((id) =>
      allowedSet.has(resolvePresetIdAlias(id))
    );
    return intersected.length > 0 ? intersected : baseIds;
  }

  return Array.from(new Set(baseIds));
}

export function getVisiblePresetsForInstitute(
  institute?: Institute | null,
  showAllFallback = false
): ExamCoursePreset[] {
  const enabledSet = new Set(
    getEffectiveEnabledExamIds(institute, showAllFallback).map((id) =>
      resolvePresetIdAlias(id)
    )
  );
  const builtIns = ALL_EXAM_PRESETS.filter(
    (p) =>
      enabledSet.has(p.id) ||
      enabledSet.has(resolvePresetIdAlias(p.id))
  );

  const customBuilt: ExamCoursePreset[] = (
    institute?.customExamPresets || []
  ).map((c) => ({
    ...c,
    categoryId: c.category,
    categoryLabel: "Custom & School",
    shortBadge: `${c.sections[0]?.marksPerCorrect ?? 1}m • ${
      c.deliveryMode === "CBT_NTA_PALETTE" ? "CBT" : "OMR"
    }`,
    questionMode: "mixed",
    defaultFormats: ["mcq"],
    positiveMark: c.sections[0]?.marksPerCorrect ?? 1,
    negativeMark:
      c.sections[0]?.penaltyNum > 0
        ? Number(
            (
              c.sections[0].penaltyNum / (c.sections[0].penaltyDen || 1)
            ).toFixed(2)
          )
        : 0,
    markingLabel: `+${c.sections[0]?.marksPerCorrect ?? 1}`,
    defaultLanguage:
      c.defaultLanguageCode === "ml"
        ? "Malayalam"
        : c.defaultLanguageCode === "bilingual"
        ? "Bilingual"
        : "English",
    difficultySummary:
      c.difficultySummary || "Custom institute assessment configuration.",
    aiPromptGuide:
      c.aiPromptGuide || `Target Exam: ${c.name}. Follow institute sections.`,
  }));

  return [...builtIns, ...customBuilt];
}

export function getVisibleCategoriesForInstitute(
  institute?: Institute | null,
  showAllFallback = false
): ExamCategoryGroup[] {
  const visibleIds = new Set(
    getVisiblePresetsForInstitute(institute, showAllFallback).map((p) => p.id)
  );
  return EXAM_CATEGORIES.map((cat) => ({
    ...cat,
    courses: cat.courses.filter((c) => visibleIds.has(c.id)),
  })).filter((cat) => cat.courses.length > 0);
}

export function paperMatchesCourseFilter(
  paper: Paper,
  courseFilterId?: string | null,
  batchFilter?: string | null
): boolean {
  if (batchFilter && batchFilter.trim()) {
    const cleanBatch = batchFilter.trim().toUpperCase();
    const paperBatch = (paper.batchCode || "").trim().toUpperCase();
    if (paperBatch !== cleanBatch) return false;
  }

  if (!courseFilterId || courseFilterId === "all") return true;

  const targetResolved = resolvePresetIdAlias(courseFilterId);
  const paperResolved = resolvePresetIdAlias(paper.courseId);
  return (
    paper.courseId === courseFilterId ||
    paperResolved === targetResolved ||
    (paper.courseName || "")
      .toLowerCase()
      .includes(courseFilterId.toLowerCase())
  );
}
