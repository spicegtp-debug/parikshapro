"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import {
  COURSE_QUICK_PACKS,
  DEFAULT_KERALA_CORE_IDS,
  EXAM_CATEGORIES,
  UNIVERSAL_EXAM_PRESETS,
} from "@/lib/exam-presets";
import { upsertInstitute } from "@/lib/firestore-service";
import { resolveInstituteEntitlements } from "@/lib/plan-entitlements";
import {
  Institute,
  PresetDeliveryMode,
  PresetTimerMode,
  StaffMember,
  UniversalExamPreset,
} from "@/types/schema";

interface CourseSelectorPanelProps {
  institute: Institute;
  onUpdated: (next: Institute) => void;
  compact?: boolean;
}

export default function CourseSelectorPanel({
  institute,
  onUpdated,
  compact = false,
}: CourseSelectorPanelProps) {
  const [search, setSearch] = useState("");
  const [enabledIds, setEnabledIds] = useState<string[]>(() =>
    institute.enabledExamIds && institute.enabledExamIds.length > 0
      ? institute.enabledExamIds
      : DEFAULT_KERALA_CORE_IDS
  );
  const [customPresets, setCustomPresets] = useState<UniversalExamPreset[]>(
    () => institute.customExamPresets || []
  );
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>(
    () => institute.staffMembers || []
  );
  const [activeStaffId, setActiveStaffId] = useState<string>(
    () => institute.activeStaffId || ""
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [capError, setCapError] = useState("");

  const maxCoursesCap = resolveInstituteEntitlements(institute).quotas.maxCourses;

  // Custom Exam builder state
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [cName, setCName] = useState("");
  const [cShort, setCShort] = useState("");
  const [cDelivery, setCDelivery] =
    useState<PresetDeliveryMode>("CBT_NTA_PALETTE");
  const [cTimer, setCTimer] = useState<PresetTimerMode>("GLOBAL");
  const [cPos, setCPos] = useState("1");
  const [cPenNum, setCPenNum] = useState("1");
  const [cPenDen, setCPenDen] = useState("3");
  const [cDuration, setCDuration] = useState("60");
  const [cVirtualCalc, setCVirtualCalc] = useState(false);

  // Staff member quick form
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffCourses, setStaffCourses] = useState<string[]>([]);

  const toggleCourse = (id: string) => {
    setCapError("");
    setEnabledIds((prev) => {
      if (prev.includes(id)) {
        return prev.length === 1 ? prev : prev.filter((x) => x !== id);
      }
      if (maxCoursesCap > 0 && prev.length >= maxCoursesCap) {
        setCapError(
          `Your current plan allows up to ${maxCoursesCap} active courses. Deselect one or upgrade to add more.`
        );
        return prev;
      }
      return [...prev, id];
    });
  };

  const applyQuickPack = (packIds: string[]) => {
    setCapError("");
    setEnabledIds((prev) => {
      const merged = Array.from(new Set([...prev, ...packIds]));
      if (maxCoursesCap > 0 && merged.length > maxCoursesCap) {
        setCapError(
          `Your plan caps active courses at ${maxCoursesCap}. Added the first ${maxCoursesCap} courses without removing existing selections.`
        );
        return merged.slice(0, Math.max(prev.length, maxCoursesCap));
      }
      return merged;
    });
  };

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return EXAM_CATEGORIES.map((cat) => ({
      ...cat,
      courses: cat.courses.filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.shortName.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q)
      ),
    })).filter((cat) => cat.courses.length > 0);
  }, [search]);

  const persistChanges = async (
    nextEnabled = enabledIds,
    nextCustom = customPresets,
    nextStaff = staffMembers,
    nextActiveStaffId = activeStaffId
  ) => {
    setSaving(true);
    try {
      const updated: Institute = {
        ...institute,
        enabledExamIds: nextEnabled,
        customExamPresets: nextCustom,
        staffMembers: nextStaff,
        activeStaffId: nextActiveStaffId || undefined,
        courseOnboardingDismissed: true,
        updatedAt: new Date().toISOString(),
      };
      await upsertInstitute(updated);
      onUpdated(updated);
      setSavedMsg("Active courses & workspace scoping saved!");
      setTimeout(() => setSavedMsg(""), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleAddCustomPreset = () => {
    if (!cName.trim()) return;
    const id = `custom-${Date.now()}`;
    const created: UniversalExamPreset = {
      id,
      name: cName.trim(),
      shortName: cShort.trim() || cName.trim().slice(0, 14),
      category: "custom",
      deliveryMode: cDelivery,
      languages: ["en", "ml", "bilingual"],
      defaultLanguageCode: "bilingual",
      totalQuestions: null,
      totalMarks: null,
      durationMinutes: Math.max(5, Number(cDuration) || 60),
      timerMode: cTimer,
      questionTypes: ["MCQ", "MSQ", "NUMERICAL_VALUE"],
      features: {
        virtualCalculator: cVirtualCalc,
        allowCustomOverride: true,
      },
      sections: [
        {
          id: `${id}-sec1`,
          name: "Main Section",
          questionCount: 25,
          questionType: "MCQ",
          marksPerCorrect: Math.max(0.25, Number(cPos) || 1),
          penaltyNum: Math.max(0, Number(cPenNum) || 0),
          penaltyDen: Math.max(1, Number(cPenDen) || 1),
        },
      ],
    };
    const nextCustom = [...customPresets, created];
    const nextEnabled = Array.from(new Set([...enabledIds, id]));
    setCustomPresets(nextCustom);
    setEnabledIds(nextEnabled);
    setShowCustomForm(false);
    setCName("");
    setCShort("");
    void persistChanges(nextEnabled, nextCustom, staffMembers, activeStaffId);
  };

  const handleAddFaculty = () => {
    if (!staffName.trim()) return;
    const member: StaffMember = {
      id: `staff-${Date.now()}`,
      name: staffName.trim(),
      email: staffEmail.trim(),
      role: "faculty",
      assignedCourseIds:
        staffCourses.length > 0 ? staffCourses : enabledIds.slice(0, 3),
    };
    const nextStaff = [...staffMembers, member];
    setStaffMembers(nextStaff);
    setStaffName("");
    setStaffEmail("");
    setStaffCourses([]);
    void persistChanges(enabledIds, customPresets, nextStaff, activeStaffId);
  };

  return (
    <div className="space-y-5 text-xs">
      {capError && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200">
          {capError}
        </div>
      )}
      {/* Quick Course Packs */}
      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-slate-700 dark:bg-slate-800/70">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-bold text-[#0F172A] dark:text-white">
            <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
            Quick Course Packs (Add Instantly)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                setEnabledIds(UNIVERSAL_EXAM_PRESETS.map((p) => p.id))
              }
              className="text-[11px] font-semibold text-[#2563EB] hover:underline dark:text-sky-300"
            >
              Enable All ({UNIVERSAL_EXAM_PRESETS.length})
            </button>
            <button
              type="button"
              onClick={() => setEnabledIds(DEFAULT_KERALA_CORE_IDS)}
              className="text-[11px] font-medium text-slate-500 hover:underline dark:text-slate-300"
            >
              Reset Core
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {COURSE_QUICK_PACKS.map((pack) => (
            <button
              key={pack.id}
              type="button"
              onClick={() => applyQuickPack(pack.examIds)}
              className="rounded-lg border border-slate-200 bg-white p-2.5 text-left transition hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900"
            >
              <p className="font-bold text-[#0F172A] dark:text-white">
                + {pack.label}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-300">
                {pack.description}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Search + Selected Counter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter exams (PSC, UPSC, NEET, JEE, GATE, CAT)..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 font-bold text-[#0F172A] dark:bg-slate-800 dark:text-white">
          {enabledIds.length} Enabled Courses
        </span>
      </div>

      {/* Grouped Checkboxes */}
      <div className="space-y-4">
        {filteredCategories.map((cat) => (
          <div
            key={cat.id}
            className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <div>
                <h3 className="text-xs font-bold text-[#0F172A] dark:text-white">
                  {cat.label}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-300">
                  {cat.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const catIds = cat.courses.map((c) => c.id);
                  const allSelected = catIds.every((id) =>
                    enabledIds.includes(id)
                  );
                  if (allSelected) {
                    setEnabledIds((prev) => {
                      const next = prev.filter((id) => !catIds.includes(id));
                      return next.length > 0 ? next : prev;
                    });
                  } else {
                    setEnabledIds((prev) =>
                      Array.from(new Set([...prev, ...catIds]))
                    );
                  }
                }}
                className="text-[11px] font-semibold text-[#2563EB] hover:underline dark:text-sky-300"
              >
                Toggle All
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {cat.courses.map((course) => {
                const checked = enabledIds.includes(course.id);
                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => toggleCourse(course.id)}
                    className={`flex items-start gap-2 rounded-lg border p-2.5 text-left transition ${
                      checked
                        ? "border-[#2563EB] bg-blue-50/70 dark:border-sky-400 dark:bg-blue-500/15"
                        : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? "border-[#2563EB] bg-[#2563EB] text-white"
                          : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3 stroke-[2.5]" />}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-[#0F172A] dark:text-white leading-tight">
                        {course.name}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-300">
                        {course.shortBadge}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Custom Exam Presets + Faculty Course Scoping (Full mode only) */}
      {!compact && (
        <>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#2563EB]" />
                <span className="font-bold text-[#0F172A] dark:text-white">
                  Custom Institute Exam Templates ({customPresets.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomForm((s) => !s)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Custom Preset
              </button>
            </div>

            {showCustomForm && (
              <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800/60 sm:grid-cols-3">
                <input
                  type="text"
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Preset Name (e.g. KAS Prelims)"
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={cShort}
                  onChange={(e) => setCShort(e.target.value)}
                  placeholder="Short Name (e.g. KAS)"
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                />
                <select
                  value={cDelivery}
                  onChange={(e) =>
                    setCDelivery(e.target.value as PresetDeliveryMode)
                  }
                  className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                >
                  <option value="CBT_NTA_PALETTE">CBT (NTA Palette)</option>
                  <option value="OMR_PRINT">OMR / Print</option>
                  <option value="HYBRID">Hybrid</option>
                </select>
                <select
                  value={cTimer}
                  onChange={(e) =>
                    setCTimer(e.target.value as PresetTimerMode)
                  }
                  className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                >
                  <option value="GLOBAL">Global Timer</option>
                  <option value="SECTIONAL_LOCKED">Sectional Locked</option>
                </select>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.25"
                    value={cPos}
                    onChange={(e) => setCPos(e.target.value)}
                    placeholder="+Marks"
                    className="w-16 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                  />
                  <span>/ -</span>
                  <input
                    type="number"
                    value={cPenNum}
                    onChange={(e) => setCPenNum(e.target.value)}
                    placeholder="Num"
                    className="w-12 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                  />
                  <span>/</span>
                  <input
                    type="number"
                    min="1"
                    value={cPenDen}
                    onChange={(e) => setCPenDen(e.target.value)}
                    placeholder="Den"
                    className="w-12 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="number"
                    value={cDuration}
                    onChange={(e) => setCDuration(e.target.value)}
                    placeholder="Min"
                    className="w-16 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                  />
                  <label className="flex items-center gap-1 text-[11px]">
                    <input
                      type="checkbox"
                      checked={cVirtualCalc}
                      onChange={(e) => setCVirtualCalc(e.target.checked)}
                    />
                    Calc
                  </label>
                  <button
                    type="button"
                    onClick={handleAddCustomPreset}
                    className="rounded bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white dark:bg-[#2563EB]"
                  >
                    Create
                  </button>
                </div>
              </div>
            )}

            {customPresets.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {customPresets.map((cp) => (
                  <span
                    key={cp.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {cp.name}
                    <button
                      type="button"
                      onClick={() => {
                        const nextCustom = customPresets.filter(
                          (x) => x.id !== cp.id
                        );
                        setCustomPresets(nextCustom);
                        void persistChanges(enabledIds, nextCustom);
                      }}
                      className="text-red-500 hover:text-red-700"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Optional Faculty / Staff Course Scoping */}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#2563EB]" />
                <div>
                  <h3 className="font-bold text-[#0F172A] dark:text-white">
                    Faculty Course Scoping (Optional)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-300">
                    Restrict a faculty view to specific assigned courses while
                    Owners retain access to all enabled courses.
                  </p>
                </div>
              </div>

              <select
                value={activeStaffId}
                onChange={(e) => {
                  const val = e.target.value;
                  setActiveStaffId(val);
                  void persistChanges(
                    enabledIds,
                    customPresets,
                    staffMembers,
                    val
                  );
                }}
                aria-label="Active workspace role"
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">Owner / Admin (All Enabled Courses)</option>
                {staffMembers.map((st) => (
                  <option key={st.id} value={st.id}>
                    Faculty: {st.name} (
                    {st.assignedCourseIds?.length || 0} courses)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Faculty Name (e.g. Arun Sir - Maths)"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <input
                type="email"
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="Faculty Email (optional)"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="button"
                onClick={handleAddFaculty}
                className="inline-flex items-center justify-center gap-1 rounded bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Faculty Scope
              </button>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {enabledIds.slice(0, 12).map((eid) => {
                const picked = staffCourses.includes(eid);
                return (
                  <button
                    key={eid}
                    type="button"
                    onClick={() =>
                      setStaffCourses((prev) =>
                        prev.includes(eid)
                          ? prev.filter((x) => x !== eid)
                          : [...prev, eid]
                      )
                    }
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      picked
                        ? "border-[#2563EB] bg-blue-50 text-[#2563EB]"
                        : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {eid}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={() => void persistChanges()}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-[#2563EB]"
        >
          {saving ? "Saving..." : "Save Active Courses"}
        </button>
      </div>
    </div>
  );
}
