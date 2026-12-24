import {
  DEFAULT_BRANDING,
  DEFAULT_INSTITUTE,
  DEFAULT_INSTITUTES_SEED,
  DEFAULT_INSTITUTE_ID,
  DEFAULT_SAMPLE_PAPER,
  SAMPLE_LEADERBOARD,
} from "@/lib/sample-data";
import { fixInstituteSpelling } from "@/lib/format";
import {
  Institute,
  InstituteBranding,
  Paper,
  Submission,
} from "@/types/schema";

const BRANDING_KEY = "parikshapro_branding_v1";
const INSTITUTE_ID_KEY = "parikshapro_institute_id_v1";
const INSTITUTES_KEY = "parikshapro_institutes_v1";
const PAPER_KEY = "parikshapro_active_paper_v1";
const SAVED_PAPERS_KEY = "parikshapro_saved_papers_v1";
const LEADERBOARD_KEY = "parikshapro_leaderboard_v1";
const WORKSPACE_ACTIVATED_KEY = "parikshapro_workspace_activated_v1";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export function normalizeRegisterNumber(reg: string): string {
  return reg
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
}

export function getAllInstitutesLocal(): Institute[] {
  if (!isBrowser()) return DEFAULT_INSTITUTES_SEED;
  try {
    const raw = window.localStorage.getItem(INSTITUTES_KEY);
    if (!raw) {
      window.localStorage.setItem(
        INSTITUTES_KEY,
        JSON.stringify(DEFAULT_INSTITUTES_SEED)
      );
      return DEFAULT_INSTITUTES_SEED;
    }
    const parsed = JSON.parse(raw) as Institute[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_INSTITUTES_SEED;
    }
    return parsed.map((inst) => ({
      ...inst,
      instituteName: fixInstituteSpelling(inst.instituteName || ""),
    }));
  } catch {
    return DEFAULT_INSTITUTES_SEED;
  }
}

export function saveAllInstitutesLocal(institutes: Institute[]): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(INSTITUTES_KEY, JSON.stringify(institutes));
    window.dispatchEvent(new CustomEvent("parikshapro-institutes-updated"));
  } catch {
    // Ignore storage quota errors
  }
}

export function getOrCreateInstituteId(): string {
  if (!isBrowser()) return DEFAULT_INSTITUTE_ID;
  try {
    const existing = window.localStorage.getItem(INSTITUTE_ID_KEY);
    if (existing && existing.trim()) return existing;
    window.localStorage.setItem(INSTITUTE_ID_KEY, DEFAULT_INSTITUTE_ID);
    return DEFAULT_INSTITUTE_ID;
  } catch {
    return DEFAULT_INSTITUTE_ID;
  }
}

export function setActiveInstituteId(instituteId: string): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(INSTITUTE_ID_KEY, instituteId);
    const list = getAllInstitutesLocal();
    const match = list.find((inst) => inst.id === instituteId);
    if (match) {
      const branding: InstituteBranding = {
        instituteName: match.instituteName,
        subtitle: match.subtitle,
        phone: match.phone,
        examTitle: match.examTitle,
        durationMinutes: match.durationMinutes,
        maxMarks: match.maxMarks,
        logoBase64: match.logoBase64,
        brandColor: match.brandColor || DEFAULT_BRANDING.brandColor,
        whiteLabelMode: match.whiteLabelMode,
      };
      window.localStorage.setItem(BRANDING_KEY, JSON.stringify(branding));
    }
    window.dispatchEvent(new CustomEvent("parikshapro-branding-updated"));
    window.dispatchEvent(new CustomEvent("parikshapro-institutes-updated"));
  } catch {
    // Ignore
  }
}

export function getActiveInstitute(): Institute {
  if (!isBrowser()) return DEFAULT_INSTITUTE;
  const activeId = getOrCreateInstituteId();
  const list = getAllInstitutesLocal();
  const found = list.find((inst) => inst.id === activeId) || list[0];
  if (found) return found;
  return DEFAULT_INSTITUTE;
}

export function upsertInstituteLocal(institute: Institute): Institute[] {
  const list = getAllInstitutesLocal();
  const idx = list.findIndex((item) => item.id === institute.id);
  const updated =
    idx >= 0
      ? list.map((item, i) => (i === idx ? institute : item))
      : [institute, ...list];
  saveAllInstitutesLocal(updated);

  if (institute.id === getOrCreateInstituteId()) {
    const branding: InstituteBranding = {
      instituteName: institute.instituteName,
      subtitle: institute.subtitle,
      phone: institute.phone,
      examTitle: institute.examTitle,
      durationMinutes: institute.durationMinutes,
      maxMarks: institute.maxMarks,
      logoBase64: institute.logoBase64,
      brandColor: institute.brandColor || DEFAULT_BRANDING.brandColor,
      whiteLabelMode: institute.whiteLabelMode,
    };
    if (isBrowser()) {
      try {
        window.localStorage.setItem(BRANDING_KEY, JSON.stringify(branding));
        window.dispatchEvent(new CustomEvent("parikshapro-branding-updated"));
      } catch {
        // Ignore
      }
    }
  }
  return updated;
}

export function getBranding(): InstituteBranding {
  if (!isBrowser()) return DEFAULT_BRANDING;
  try {
    const activeInst = getActiveInstitute();
    const raw = window.localStorage.getItem(BRANDING_KEY);
    if (!raw) {
      return {
        instituteName: activeInst.instituteName,
        subtitle: activeInst.subtitle,
        phone: activeInst.phone,
        examTitle: activeInst.examTitle,
        durationMinutes: activeInst.durationMinutes,
        maxMarks: activeInst.maxMarks,
        logoBase64: activeInst.logoBase64,
        brandColor: activeInst.brandColor || DEFAULT_BRANDING.brandColor,
        whiteLabelMode: activeInst.whiteLabelMode,
      };
    }
    const parsed = JSON.parse(raw) as Partial<InstituteBranding>;
    const merged = { ...DEFAULT_BRANDING, ...parsed };
    return {
      ...merged,
      instituteName: fixInstituteSpelling(merged.instituteName || ""),
    };
  } catch {
    return DEFAULT_BRANDING;
  }
}

export function saveBranding(branding: InstituteBranding): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(BRANDING_KEY, JSON.stringify(branding));
    const currentInst = getActiveInstitute();
    upsertInstituteLocal({
      ...currentInst,
      ...branding,
      updatedAt: new Date().toISOString(),
    });
    window.dispatchEvent(new CustomEvent("parikshapro-branding-updated"));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function hydratePaper(raw: Partial<Paper>): Paper {
  const pos = raw.markingScheme?.positiveMark ?? raw.positiveMark ?? 1;
  const neg =
    raw.markingScheme?.negativeMark ??
    raw.negativeMark ??
    (raw.pattern === "Kerala PSC" ? 0.33 : 0);
  return {
    id: raw.id || `paper-${Date.now()}`,
    instituteId: raw.instituteId || DEFAULT_INSTITUTE_ID,
    title: raw.title || "Untitled Exam Paper",
    language: raw.language || "Malayalam",
    pattern: raw.pattern || "Kerala PSC",
    createdAt: raw.createdAt || new Date().toISOString(),
    ...raw,
    isPublished: raw.isPublished ?? true,
    markingScheme: {
      positiveMark: pos,
      negativeMark: neg,
      ...(typeof raw.markingScheme?.penaltyNum === "number"
        ? { penaltyNum: raw.markingScheme.penaltyNum }
        : {}),
      ...(typeof raw.markingScheme?.penaltyDen === "number"
        ? { penaltyDen: raw.markingScheme.penaltyDen }
        : {}),
      ...(raw.markingScheme?.msqScoring
        ? { msqScoring: raw.markingScheme.msqScoring }
        : {}),
    },
    positiveMark: pos,
    negativeMark: neg,
    questions: Array.isArray(raw.questions) ? raw.questions : [],
  };
}

export function getActivePaperStrict(): Paper | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(PAPER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Paper>;
    if (!parsed?.questions || parsed.questions.length === 0) {
      return null;
    }
    return hydratePaper(parsed);
  } catch {
    return null;
  }
}

export function getActivePaper(): Paper {
  return getActivePaperStrict() ?? DEFAULT_SAMPLE_PAPER;
}

export function getSavedPapers(): Paper[] {
  if (!isBrowser()) return [DEFAULT_SAMPLE_PAPER];
  try {
    const raw = window.localStorage.getItem(SAVED_PAPERS_KEY);
    if (raw === null) return [DEFAULT_SAMPLE_PAPER];
    const parsed = JSON.parse(raw) as Partial<Paper>[];
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.map(hydratePaper).filter((p) => p.questions.length > 0);
  } catch {
    return [];
  }
}

export function findSavedPaperById(paperId: string): Paper | null {
  const list = getSavedPapers();
  return list.find((p) => p.id === paperId) || null;
}

function writeSavedPapers(papers: Paper[]): void {
  if (!isBrowser()) return;
  let candidate = papers.slice(0, 40);
  while (candidate.length >= 0) {
    try {
      window.localStorage.setItem(SAVED_PAPERS_KEY, JSON.stringify(candidate));
      window.dispatchEvent(new CustomEvent("parikshapro-papers-updated"));
      return;
    } catch {
      if (candidate.length <= 1) {
        if (candidate.length === 1) {
          candidate = [];
          continue;
        }
        return;
      }
      // Free localStorage quota by trimming oldest saved papers while keeping the newest ones
      candidate = candidate.slice(0, Math.max(1, candidate.length - 3));
    }
  }
}

export function savePaperToHistory(paper: Paper): Paper[] {
  const normalized = hydratePaper(paper);
  const existing = getSavedPapers();
  const filtered = existing.filter((p) => p.id !== normalized.id);
  const updated = [normalized, ...filtered].slice(0, 40);
  writeSavedPapers(updated);
  return updated;
}

export function duplicateSavedPaper(id: string): Paper | null {
  const existing = getSavedPapers();
  const source = existing.find((p) => p.id === id);
  if (!source) return null;
  const copy: Paper = {
    ...source,
    id: `paper-${Date.now()}`,
    instituteId: getOrCreateInstituteId(),
    title: `${source.title} (Copy)`,
    createdAt: new Date().toISOString(),
    questions: source.questions.map((q, idx) => ({
      ...q,
      id: `q-${Date.now()}-${idx + 1}`,
      options: { ...q.options },
    })),
  };
  savePaperToHistory(copy);
  saveActivePaper(copy);
  return copy;
}

export function deleteSavedPaper(id: string): Paper[] {
  const existing = getSavedPapers();
  const nextList = existing.filter((p) => p.id !== id);
  writeSavedPapers(nextList);

  const active = getActivePaperStrict();
  if (active?.id === id) {
    if (nextList.length > 0) {
      saveActivePaper(nextList[0], false);
    } else if (isBrowser()) {
      try {
        window.localStorage.removeItem(PAPER_KEY);
        window.dispatchEvent(new CustomEvent("parikshapro-paper-updated"));
      } catch {
        // Ignore
      }
    }
  }
  return nextList;
}

export function updateSavedPaper(
  id: string,
  patch: Partial<Pick<Paper, "title" | "pattern" | "courseId" | "courseName" | "language" | "isPublished" | "positiveMark" | "negativeMark" | "markingScheme">>
): Paper | null {
  const existing = getSavedPapers();
  const target = existing.find((p) => p.id === id);
  if (!target) return null;

  const updated = hydratePaper({
    ...target,
    ...patch,
  });
  const nextList = existing.map((p) => (p.id === id ? updated : p));
  writeSavedPapers(nextList);

  const active = getActivePaperStrict();
  if (active?.id === id) {
    saveActivePaper(updated, false);
  }
  return updated;
}

export function saveActivePaper(paper: Paper, syncHistory = true): boolean {
  if (!isBrowser()) return false;
  const normalized = hydratePaper(paper);
  if (syncHistory) {
    savePaperToHistory(normalized);
  }
  try {
    window.localStorage.setItem(PAPER_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent("parikshapro-paper-updated"));
    return true;
  } catch {
    // Reclaim quota from older history entries and retry saving the active paper
    try {
      const current = getSavedPapers();
      writeSavedPapers(current.slice(0, 3));
      window.localStorage.setItem(PAPER_KEY, JSON.stringify(normalized));
      window.dispatchEvent(new CustomEvent("parikshapro-paper-updated"));
      return true;
    } catch {
      return false;
    }
  }
}

function getLeaderboardStorageKey(paperId?: string): string {
  if (!paperId || paperId === DEFAULT_SAMPLE_PAPER.id) {
    return LEADERBOARD_KEY;
  }
  return `${LEADERBOARD_KEY}_${paperId}`;
}

function normalizeSubmission(
  raw: Record<string, unknown>,
  paperId?: string
): Submission {
  const name = String(raw.name || raw.studentName || "Candidate");
  const reg = String(raw.registerNumber || raw.id || "REG-001");
  return {
    id: String(raw.id || `sub-${Date.now()}`),
    paperId: String(raw.paperId || paperId || DEFAULT_SAMPLE_PAPER.id),
    instituteId:
      typeof raw.instituteId === "string" ? raw.instituteId : undefined,
    registerNumber: reg,
    name,
    phone: String(raw.phone || ""),
    maskedPhone:
      typeof raw.maskedPhone === "string" ? raw.maskedPhone : undefined,
    score: Number(raw.score ?? 0),
    maxScore: Number(raw.maxScore ?? 0),
    correctCount: Number(raw.correctCount ?? 0),
    wrongCount: Number(raw.wrongCount ?? 0),
    skippedCount: Number(raw.skippedCount ?? 0),
    timeTakenSeconds: Number(raw.timeTakenSeconds ?? 0),
    submittedAt: String(raw.submittedAt || new Date().toISOString()),
    pattern: typeof raw.pattern === "string" ? raw.pattern : undefined,
  };
}

export function getLeaderboard(paperId?: string): Submission[] {
  const defaultList =
    !paperId || paperId === DEFAULT_SAMPLE_PAPER.id ? SAMPLE_LEADERBOARD : [];
  if (!isBrowser()) return defaultList;
  try {
    const key = getLeaderboardStorageKey(paperId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return defaultList;
    const parsed = JSON.parse(raw) as Record<string, unknown>[];
    if (!Array.isArray(parsed)) return defaultList;
    return parsed.map((item) => normalizeSubmission(item, paperId));
  } catch {
    return defaultList;
  }
}

export function hasDuplicateRegisterNumberLocal(
  paperId: string,
  registerNumber: string
): boolean {
  const norm = normalizeRegisterNumber(registerNumber);
  if (!norm) return false;
  const list = getLeaderboard(paperId);
  return list.some((s) => normalizeRegisterNumber(s.registerNumber) === norm);
}

export function addLeaderboardEntry(
  entry: Submission,
  paperId?: string
): Submission[] {
  const targetPaperId = paperId || entry.paperId;
  const current = getLeaderboard(targetPaperId);
  const updated = [entry, ...current]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.timeTakenSeconds - b.timeTakenSeconds;
    })
    .slice(0, 500);
  if (isBrowser()) {
    try {
      const key = getLeaderboardStorageKey(targetPaperId);
      window.localStorage.setItem(key, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent("parikshapro-leaderboard-updated"));
    } catch {
      // Ignore storage quota errors
    }
  }
  return updated;
}

export function upsertLeaderboardEntry(
  entry: Submission,
  paperId?: string
): { list: Submission[]; updatedExisting: boolean } {
  const targetPaperId = paperId || entry.paperId;
  const current = getLeaderboard(targetPaperId);
  const norm = normalizeRegisterNumber(entry.registerNumber);
  const existingIdx = current.findIndex(
    (s) => norm && normalizeRegisterNumber(s.registerNumber) === norm
  );
  const filtered =
    existingIdx >= 0
      ? current.filter((_, idx) => idx !== existingIdx)
      : current;
  const updated = [entry, ...filtered]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.timeTakenSeconds - b.timeTakenSeconds;
    })
    .slice(0, 500);

  if (isBrowser()) {
    try {
      const key = getLeaderboardStorageKey(targetPaperId);
      window.localStorage.setItem(key, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent("parikshapro-leaderboard-updated"));
    } catch {
      // Ignore storage quota errors
    }
  }
  return { list: updated, updatedExisting: existingIdx >= 0 };
}

export function resetLeaderboard(paperId?: string): Submission[] {
  const defaultList =
    !paperId || paperId === DEFAULT_SAMPLE_PAPER.id ? SAMPLE_LEADERBOARD : [];
  if (isBrowser()) {
    try {
      const key = getLeaderboardStorageKey(paperId);
      window.localStorage.setItem(key, JSON.stringify(defaultList));
      window.dispatchEvent(new CustomEvent("parikshapro-leaderboard-updated"));
    } catch {
      // Ignore
    }
  }
  return defaultList;
}

export function markWorkspaceActivated(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(WORKSPACE_ACTIVATED_KEY, "true");
    window.dispatchEvent(new CustomEvent("parikshapro-workspace-updated"));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearWorkspaceActivation(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(WORKSPACE_ACTIVATED_KEY, "signed_out");
    window.dispatchEvent(new CustomEvent("parikshapro-workspace-updated"));
  } catch {
    // Ignore storage quota errors
  }
}

export function hasActivatedWorkspace(): boolean {
  if (!isBrowser()) return true;
  try {
    const flag = window.localStorage.getItem(WORKSPACE_ACTIVATED_KEY);
    if (flag === "true") return true;
    if (flag === "signed_out") return false;

    // Backwards-compatible check without seeding default institutes for new visitors
    const activeId = window.localStorage.getItem(INSTITUTE_ID_KEY);
    const rawInsts = window.localStorage.getItem(INSTITUTES_KEY);
    if (!activeId || !rawInsts) {
      return false;
    }

    const list = JSON.parse(rawInsts) as Institute[];
    if (!Array.isArray(list)) return false;
    const active = list.find((inst) => inst.id === activeId);
    if (!active) return false;

    if (
      active.subscription?.licenseKey ||
      active.subscription?.plan === "monthly" ||
      active.subscription?.plan === "annual" ||
      active.id !== DEFAULT_INSTITUTE_ID
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
