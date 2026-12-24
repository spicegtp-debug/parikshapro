import {
  ExamIntegrityConfig,
  ExamIntegrityMode,
  IntegrityAuditSummary,
  IntegrityViolationEvent,
  IntegrityViolationType,
  OptionKey,
  Paper,
  PublicQuizQuestion,
  QuestionAnswerKeyEntry,
  QuestionItem,
  QuestionTelemetryItem,
  TrustBand,
} from "@/types/schema";

const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];

export function getDefaultIntegrityConfig(
  mode: ExamIntegrityMode = "strict_mock"
): ExamIntegrityConfig {
  if (mode === "practice") {
    return {
      mode: "practice",
      maxViolations: 99,
      fullscreenRequired: false,
      blockCopyPaste: false,
      shuffleQuestions: false,
      shuffleOptions: false,
      noBacktrack: false,
      watermarkEnabled: false,
      aiCameraProctor: false,
      requireCamera: false,
    };
  }
  if (mode === "proctored") {
    return {
      mode: "proctored",
      maxViolations: 3,
      fullscreenRequired: true,
      blockCopyPaste: true,
      shuffleQuestions: true,
      shuffleOptions: true,
      perQuestionTimerSeconds: 60,
      noBacktrack: true,
      watermarkEnabled: true,
      aiCameraProctor: false,
      requireCamera: false,
    };
  }
  return {
    mode: "strict_mock",
    maxViolations: 3,
    fullscreenRequired: true,
    blockCopyPaste: true,
    shuffleQuestions: true,
    shuffleOptions: true,
    noBacktrack: false,
    watermarkEnabled: true,
    aiCameraProctor: false,
    requireCamera: false,
  };
}

export function normalizeIntegrityConfig(
  raw?: Partial<ExamIntegrityConfig>
): ExamIntegrityConfig {
  const mode: ExamIntegrityMode =
    raw?.mode === "practice" || raw?.mode === "proctored"
      ? raw.mode
      : "strict_mock";
  const base = getDefaultIntegrityConfig(mode);
  return {
    ...base,
    ...raw,
    mode,
    maxViolations:
      typeof raw?.maxViolations === "number" && raw.maxViolations >= 1
        ? Math.min(20, Math.round(raw.maxViolations))
        : base.maxViolations,
    questionPoolSize:
      typeof raw?.questionPoolSize === "number" && raw.questionPoolSize >= 1
        ? Math.round(raw.questionPoolSize)
        : undefined,
    perQuestionTimerSeconds:
      typeof raw?.perQuestionTimerSeconds === "number" &&
      raw.perQuestionTimerSeconds >= 10
        ? Math.round(raw.perQuestionTimerSeconds)
        : mode === "proctored"
        ? base.perQuestionTimerSeconds
        : undefined,
  };
}

/** Deterministic FNV-1a 32-bit hash for PRNG seeding */
export function hashSeedString(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Mulberry32 deterministic pseudo-random generator */
export function createSeededRng(seedStr: string): () => number {
  let state = hashSeedString(seedStr) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic Fisher-Yates shuffle */
export function seededShuffle<T>(items: readonly T[], seedStr: string): T[] {
  const arr = [...items];
  const rng = createSeededRng(seedStr);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function stripQuestionSecrets(q: QuestionItem): PublicQuizQuestion {
  return {
    id: q.id,
    question: q.question,
    options: { ...q.options },
    questionType: q.questionType || "mcq",
    ...(q.cbtType ? { cbtType: q.cbtType } : {}),
    ...(q.sectionId ? { sectionId: q.sectionId } : {}),
    ...(q.passageId ? { passageId: q.passageId } : {}),
    ...(q.isBonus ? { isBonus: q.isBonus } : {}),
    marks: q.marks,
    ...(q.diagram_data_url ? { diagram_data_url: q.diagram_data_url } : {}),
    ...(q.has_diagram ? { has_diagram: q.has_diagram } : {}),
    ...(q.question_ml ? { question_ml: q.question_ml } : {}),
    ...(q.question_en ? { question_en: q.question_en } : {}),
    ...(Array.isArray(q.options_ml) ? { options_ml: [...q.options_ml] } : {}),
    ...(Array.isArray(q.options_en) ? { options_en: [...q.options_en] } : {}),
  };
}

export function extractPaperAnswerKeys(
  paper: Paper
): Record<string, QuestionAnswerKeyEntry> {
  const keys: Record<string, QuestionAnswerKeyEntry> = {};
  for (const q of paper.questions) {
    keys[q.id] = {
      correctAnswer: q.correctAnswer,
      marks: q.marks || paper.markingScheme?.positiveMark || paper.positiveMark || 1,
      questionType: q.questionType || "mcq",
      ...(q.cbtType ? { cbtType: q.cbtType } : {}),
      ...(Array.isArray(q.correctOptions)
        ? { correctOptions: [...q.correctOptions] }
        : {}),
      ...(q.numericalAnswer ? { numericalAnswer: { ...q.numericalAnswer } } : {}),
      ...(q.sectionId ? { sectionId: q.sectionId } : {}),
      ...(typeof q.penaltyNum === "number" ? { penaltyNum: q.penaltyNum } : {}),
      ...(typeof q.penaltyDen === "number" ? { penaltyDen: q.penaltyDen } : {}),
      ...(q.msqScoring ? { msqScoring: q.msqScoring } : {}),
      explanation: q.explanation || "",
      ...(q.explanation_ml ? { explanation_ml: q.explanation_ml } : {}),
      ...(q.explanation_en ? { explanation_en: q.explanation_en } : {}),
      ...(Array.isArray(q.solution_steps)
        ? { solution_steps: [...q.solution_steps] }
        : {}),
      ...(q.source_fact ? { source_fact: q.source_fact } : {}),
    };
  }
  return keys;
}

export interface StudentVariantResult {
  publicQuestions: PublicQuizQuestion[];
  /** For each questionId: displayed option key ("A".."D") -> canonical option key ("A".."D") */
  optionDisplayToCanonical: Record<string, Record<OptionKey, OptionKey>>;
}

/**
 * Deterministically samples (optional question pool) and shuffles questions & MCQ/MSQ options
 * for a specific student attempt without exposing any answer keys.
 */
export function buildStudentExamVariant(
  questions: QuestionItem[] | PublicQuizQuestion[],
  seedKey: string,
  config: ExamIntegrityConfig
): StudentVariantResult {
  const onlineEligible = questions.filter((q) => {
    const cbt = (q as QuestionItem).cbtType;
    return (
      (q.questionType || "mcq") === "mcq" ||
      cbt === "MSQ" ||
      cbt === "NUMERICAL_VALUE"
    );
  });
  let workingList = [...onlineEligible];

  if (
    typeof config.questionPoolSize === "number" &&
    config.questionPoolSize > 0 &&
    config.questionPoolSize < workingList.length
  ) {
    workingList = seededShuffle(workingList, `${seedKey}::pool`).slice(
      0,
      config.questionPoolSize
    );
  } else if (config.shuffleQuestions) {
    workingList = seededShuffle(workingList, `${seedKey}::questions`);
  }

  const optionDisplayToCanonical: Record<
    string,
    Record<OptionKey, OptionKey>
  > = {};

  const publicQuestions: PublicQuizQuestion[] = workingList.map((rawQ) => {
    const baseQ = stripQuestionSecrets(rawQ as QuestionItem);
    if (!config.shuffleOptions || baseQ.cbtType === "NUMERICAL_VALUE") {
      optionDisplayToCanonical[baseQ.id] = {
        A: "A",
        B: "B",
        C: "C",
        D: "D",
      };
      return baseQ;
    }

    const permutedKeys = seededShuffle(
      OPTION_KEYS,
      `${seedKey}::opts::${baseQ.id}`
    );
    const remap: Record<OptionKey, OptionKey> = {
      A: permutedKeys[0],
      B: permutedKeys[1],
      C: permutedKeys[2],
      D: permutedKeys[3],
    };
    optionDisplayToCanonical[baseQ.id] = remap;

    const newOptions = {
      A: baseQ.options[remap.A],
      B: baseQ.options[remap.B],
      C: baseQ.options[remap.C],
      D: baseQ.options[remap.D],
    };

    let newOptionsMl: string[] | undefined;
    if (Array.isArray(baseQ.options_ml) && baseQ.options_ml.length === 4) {
      newOptionsMl = permutedKeys.map(
        (origKey) => baseQ.options_ml![OPTION_KEYS.indexOf(origKey)]
      );
    }
    let newOptionsEn: string[] | undefined;
    if (Array.isArray(baseQ.options_en) && baseQ.options_en.length === 4) {
      newOptionsEn = permutedKeys.map(
        (origKey) => baseQ.options_en![OPTION_KEYS.indexOf(origKey)]
      );
    }

    return {
      ...baseQ,
      options: newOptions,
      ...(newOptionsMl ? { options_ml: newOptionsMl } : {}),
      ...(newOptionsEn ? { options_en: newOptionsEn } : {}),
    };
  });

  return { publicQuestions, optionDisplayToCanonical };
}

export interface ShuffledClassroomSet {
  setCode: "A" | "B" | "C" | "D";
  questions: QuestionItem[];
}

export interface ClassroomSetsResult {
  sets: ShuffledClassroomSet[];
  masterKeyRows: Array<{
    qNum: number;
    setA: string;
    setB: string;
    setC: string;
    setD: string;
  }>;
}

/**
 * Deterministically builds 4 shuffled classroom sets (A / B / C / D) plus
 * a single Master Answer Key table mapping Q# across Set A, B, C, and D.
 */
export function buildShuffledClassroomSets(paper: Paper): ClassroomSetsResult {
  const setCodes: Array<"A" | "B" | "C" | "D"> = ["A", "B", "C", "D"];
  const sets: ShuffledClassroomSet[] = setCodes.map((setCode) => {
    const shuffledQs = seededShuffle(
      paper.questions,
      `${paper.id}::OFFLINE_SET_${setCode}::questions`
    );

    const mappedQs: QuestionItem[] = shuffledQs.map((q) => {
      if ((q.questionType || "mcq") !== "mcq") {
        return { ...q, options: { ...q.options } };
      }

      const permutedKeys = seededShuffle(
        OPTION_KEYS,
        `${paper.id}::OFFLINE_SET_${setCode}::opts::${q.id}`
      );
      const newOptions = {
        A: q.options[permutedKeys[0]],
        B: q.options[permutedKeys[1]],
        C: q.options[permutedKeys[2]],
        D: q.options[permutedKeys[3]],
      };
      const newCorrectIdx = permutedKeys.indexOf(
        (q.correctAnswer as OptionKey) || "A"
      );
      const newCorrectLetter =
        newCorrectIdx >= 0 ? OPTION_KEYS[newCorrectIdx] : q.correctAnswer;

      const newOptionsMl =
        Array.isArray(q.options_ml) && q.options_ml.length === 4
          ? permutedKeys.map((k) => q.options_ml![OPTION_KEYS.indexOf(k)])
          : q.options_ml;
      const newOptionsEn =
        Array.isArray(q.options_en) && q.options_en.length === 4
          ? permutedKeys.map((k) => q.options_en![OPTION_KEYS.indexOf(k)])
          : q.options_en;

      return {
        ...q,
        options: newOptions,
        correctAnswer: newCorrectLetter,
        answer_letter:
          newCorrectLetter === "A" ||
          newCorrectLetter === "B" ||
          newCorrectLetter === "C" ||
          newCorrectLetter === "D"
            ? newCorrectLetter
            : q.answer_letter,
        ...(newOptionsMl ? { options_ml: newOptionsMl } : {}),
        ...(newOptionsEn ? { options_en: newOptionsEn } : {}),
      };
    });

    return { setCode, questions: mappedQs };
  });

  const totalQs = paper.questions.length;
  const masterKeyRows = Array.from({ length: totalQs }, (_, idx) => ({
    qNum: idx + 1,
    setA: sets[0].questions[idx]?.correctAnswer || "—",
    setB: sets[1].questions[idx]?.correctAnswer || "—",
    setC: sets[2].questions[idx]?.correctAnswer || "—",
    setD: sets[3].questions[idx]?.correctAnswer || "—",
  }));

  return { sets, masterKeyRows };
}

const VIOLATION_WEIGHTS: Record<IntegrityViolationType, number> = {
  TAB_SWITCH: 12,
  WINDOW_BLUR: 8,
  SPLIT_SCREEN_RESIZE: 15,
  FULLSCREEN_EXIT: 10,
  COPY_SHORTCUT: 12,
  MULTI_SESSION_CONFLICT: 25,
  NO_FACE_DETECTED: 10,
  MULTIPLE_FACES_DETECTED: 25,
  CAMERA_OBSCURED: 15,
  LATE_SUBMISSION: 15,
  FAST_ACCURATE_STREAK: 15,
  LOOK_AWAY_SPIKE: 12,
};

export function getTrustBand(score: number): TrustBand {
  if (score >= 85) return "Trusted";
  if (score >= 60) return "Review";
  return "Flagged";
}

export function computeIntegrityAuditSummary({
  mode,
  violations,
  telemetry,
  correctQuestionIds,
  lateSubmission = false,
  lateBySeconds = 0,
  autoSubmittedByViolation = false,
  aiCameraActive = false,
  cameraUnavailableReason,
  startedAt,
  expiresAt,
  sessionToken,
}: {
  mode: ExamIntegrityConfig["mode"];
  violations: IntegrityViolationEvent[];
  telemetry: QuestionTelemetryItem[];
  correctQuestionIds: Set<string>;
  lateSubmission?: boolean;
  lateBySeconds?: number;
  autoSubmittedByViolation?: boolean;
  aiCameraActive?: boolean;
  cameraUnavailableReason?: string;
  startedAt?: string;
  expiresAt?: string;
  sessionToken?: string;
}): IntegrityAuditSummary {
  let score = 100;
  const allEvents = [...violations];
  const anomalyFlags: IntegrityViolationType[] = [];

  for (const ev of violations) {
    score -= VIOLATION_WEIGHTS[ev.type] ?? 8;
  }

  if (lateSubmission) {
    score -= VIOLATION_WEIGHTS.LATE_SUBMISSION;
    anomalyFlags.push("LATE_SUBMISSION");
    allEvents.push({
      type: "LATE_SUBMISSION",
      timestampIso: new Date().toISOString(),
      elapsedSeconds: lateBySeconds,
      detail: `Submitted ${lateBySeconds}s past server expiry window.`,
    });
  }

  // Analyze behavioral telemetry
  const fastAccurateCount = telemetry.filter(
    (t) =>
      correctQuestionIds.has(t.questionId) &&
      t.timeSpentMs > 0 &&
      t.timeSpentMs < 2500
  ).length;
  if (fastAccurateCount >= 3) {
    score -= VIOLATION_WEIGHTS.FAST_ACCURATE_STREAK;
    anomalyFlags.push("FAST_ACCURATE_STREAK");
    allEvents.push({
      type: "FAST_ACCURATE_STREAK",
      timestampIso: new Date().toISOString(),
      elapsedSeconds: 0,
      detail: `${fastAccurateCount} accurate answers submitted in under 2.5s each.`,
    });
  }

  const lookAwaySpikes = telemetry.filter(
    (t) =>
      correctQuestionIds.has(t.questionId) &&
      t.timeSpentMs > 25_000 &&
      ((t.focusLossesDuringQuestion ?? 0) > 0 ||
        (t.answeredDuringFocusLossMs ?? 0) > 15_000)
  ).length;
  if (lookAwaySpikes >= 2) {
    score -= VIOLATION_WEIGHTS.LOOK_AWAY_SPIKE;
    anomalyFlags.push("LOOK_AWAY_SPIKE");
    allEvents.push({
      type: "LOOK_AWAY_SPIKE",
      timestampIso: new Date().toISOString(),
      elapsedSeconds: 0,
      detail: `${lookAwaySpikes} questions paused >25s on focus loss followed by accurate answers.`,
    });
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const totalTimeMs = telemetry.reduce((s, t) => s + Math.max(0, t.timeSpentMs), 0);
  const nonZeroTimes = telemetry
    .map((t) => t.timeSpentMs)
    .filter((ms) => ms > 0);
  const totalChanges = telemetry.reduce(
    (s, t) => s + Math.max(0, t.answerChanges),
    0
  );

  return {
    mode,
    trustScore: clampedScore,
    trustBand: getTrustBand(clampedScore),
    violationCount: allEvents.length,
    violations: allEvents,
    anomalyFlags,
    avgTimePerQuestionSec:
      telemetry.length > 0
        ? Number((totalTimeMs / telemetry.length / 1000).toFixed(1))
        : undefined,
    fastestQuestionSec:
      nonZeroTimes.length > 0
        ? Number((Math.min(...nonZeroTimes) / 1000).toFixed(1))
        : undefined,
    totalAnswerChanges: totalChanges,
    lateSubmission,
    lateBySeconds: lateSubmission ? lateBySeconds : undefined,
    autoSubmittedByViolation,
    aiCameraActive,
    ...(cameraUnavailableReason ? { cameraUnavailableReason } : {}),
    ...(startedAt ? { startedAt } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    ...(sessionToken ? { sessionToken } : {}),
  };
}
