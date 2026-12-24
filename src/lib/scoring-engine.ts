import {
  CbtQuestionType,
  ExamPresetSection,
  MsqScoringMode,
  NumericalAnswerKey,
  SectionScoreBreakdown,
} from "@/types/schema";

export interface Rational {
  num: number;
  den: number;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function reduceRational(num: number, den: number): Rational {
  if (den === 0) return { num: 0, den: 1 };
  if (num === 0) return { num: 0, den: 1 };
  const sign = den < 0 ? -1 : 1;
  const n = num * sign;
  const d = Math.abs(den);
  const g = gcd(n, d);
  return { num: n / g, den: d / g };
}

/** Converts decimals (e.g. 2.5, 0.5, 0.333...) into an exact reduced fraction. */
export function numberToRational(val: number): Rational {
  if (!Number.isFinite(val) || val === 0) return { num: 0, den: 1 };
  if (Number.isInteger(val)) return { num: val, den: 1 };
  // Detect exact thirds/sixths/quarters common in Indian exams
  const abs = Math.abs(val);
  const sign = val < 0 ? -1 : 1;
  if (Math.abs(abs - 1 / 3) < 0.004) return { num: sign * 1, den: 3 };
  if (Math.abs(abs - 2 / 3) < 0.004) return { num: sign * 2, den: 3 };
  if (Math.abs(abs - 5 / 6) < 0.004) return { num: sign * 5, den: 6 };
  if (Math.abs(abs - 4 / 3) < 0.004) return { num: sign * 4, den: 3 };

  const str = abs.toFixed(6).replace(/0+$/, "");
  const parts = str.split(".");
  const decimals = parts[1]?.length || 0;
  const factor = Math.pow(10, decimals);
  return reduceRational(Math.round(val * factor), factor);
}

export function addRationals(a: Rational, b: Rational): Rational {
  return reduceRational(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function subRationals(a: Rational, b: Rational): Rational {
  return reduceRational(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function rationalToScore(r: Rational): number {
  if (r.den === 0) return 0;
  const raw = r.num / r.den;
  return Number((Math.round((raw + Number.EPSILON) * 100) / 100).toFixed(2));
}

export interface ScorableQuestionInput {
  id: string;
  cbtType?: CbtQuestionType;
  sectionId?: string;
  marksPerCorrect: number;
  penaltyNum: number;
  penaltyDen: number;
  msqScoring?: MsqScoringMode;
  correctOption?: string;
  correctOptions?: string[];
  numericalAnswer?: NumericalAnswerKey;
}

export type StudentAnswerValue =
  | string
  | string[]
  | number
  | null
  | undefined;

export interface QuestionScoreOutcome {
  questionId: string;
  status: "correct" | "wrong" | "partial" | "skipped";
  earnedRational: Rational;
  earnedScore: number;
  maxRational: Rational;
  maxScore: number;
}

export function gradeSingleQuestionExact(
  q: ScorableQuestionInput,
  studentAnswer: StudentAnswerValue
): QuestionScoreOutcome {
  const cbtType: CbtQuestionType = q.cbtType || "MCQ";
  const maxRational = numberToRational(q.marksPerCorrect || 1);
  const penaltyDen = q.penaltyDen > 0 ? q.penaltyDen : 1;
  const penaltyRational = reduceRational(q.penaltyNum || 0, penaltyDen);

  if (cbtType === "NUMERICAL_VALUE") {
    const rawStr =
      typeof studentAnswer === "number"
        ? String(studentAnswer)
        : typeof studentAnswer === "string"
        ? studentAnswer.trim()
        : "";
    if (!rawStr) {
      return {
        questionId: q.id,
        status: "skipped",
        earnedRational: { num: 0, den: 1 },
        earnedScore: 0,
        maxRational,
        maxScore: rationalToScore(maxRational),
      };
    }

    const parsed = Number(rawStr);
    const target = q.numericalAnswer?.value;
    if (Number.isNaN(parsed) || typeof target !== "number") {
      return {
        questionId: q.id,
        status: "wrong",
        earnedRational: reduceRational(-penaltyRational.num, penaltyRational.den),
        earnedScore: rationalToScore(
          reduceRational(-penaltyRational.num, penaltyRational.den)
        ),
        maxRational,
        maxScore: rationalToScore(maxRational),
      };
    }

    const integerCheck = q.numericalAnswer?.isIntegerOnly
      ? Math.abs(parsed - Math.round(parsed)) <= 1e-9
      : true;
    const tol = q.numericalAnswer?.tolerance ?? 0.001;
    const matched = integerCheck && Math.abs(parsed - target) <= tol;

    if (matched) {
      return {
        questionId: q.id,
        status: "correct",
        earnedRational: maxRational,
        earnedScore: rationalToScore(maxRational),
        maxRational,
        maxScore: rationalToScore(maxRational),
      };
    }

    const neg = reduceRational(-penaltyRational.num, penaltyRational.den);
    return {
      questionId: q.id,
      status: "wrong",
      earnedRational: neg,
      earnedScore: rationalToScore(neg),
      maxRational,
      maxScore: rationalToScore(maxRational),
    };
  }

  if (cbtType === "MSQ") {
    const selectedRaw = Array.isArray(studentAnswer)
      ? studentAnswer
      : typeof studentAnswer === "string" && studentAnswer.trim()
      ? studentAnswer.split(",").map((s) => s.trim())
      : [];
    const selectedSet = new Set(
      selectedRaw
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s === "A" || s === "B" || s === "C" || s === "D")
    );

    if (selectedSet.size === 0) {
      return {
        questionId: q.id,
        status: "skipped",
        earnedRational: { num: 0, den: 1 },
        earnedScore: 0,
        maxRational,
        maxScore: rationalToScore(maxRational),
      };
    }

    const correctList = (
      q.correctOptions && q.correctOptions.length > 0
        ? q.correctOptions
        : q.correctOption
        ? [q.correctOption]
        : []
    ).map((s) => s.trim().toUpperCase());
    const correctSet = new Set(correctList);

    const hasWrongSelected = Array.from(selectedSet).some(
      (opt) => !correctSet.has(opt)
    );
    const exactMatch =
      !hasWrongSelected &&
      selectedSet.size === correctSet.size &&
      correctSet.size > 0;

    if (exactMatch) {
      return {
        questionId: q.id,
        status: "correct",
        earnedRational: maxRational,
        earnedScore: rationalToScore(maxRational),
        maxRational,
        maxScore: rationalToScore(maxRational),
      };
    }

    const mode: MsqScoringMode = q.msqScoring || "ALL_OR_NOTHING";
    if (mode === "PARTIAL_WITH_NEGATIVE") {
      if (hasWrongSelected) {
        const neg = reduceRational(-penaltyRational.num, penaltyRational.den);
        return {
          questionId: q.id,
          status: "wrong",
          earnedRational: neg,
          earnedScore: rationalToScore(neg),
          maxRational,
          maxScore: rationalToScore(maxRational),
        };
      }
      // Non-empty proper subset of correct choices -> +1 per right choice
      const partialMarks = Math.min(
        Math.max(0, q.marksPerCorrect - 0.01),
        selectedSet.size
      );
      const partialRat = numberToRational(partialMarks);
      return {
        questionId: q.id,
        status: "partial",
        earnedRational: partialRat,
        earnedScore: rationalToScore(partialRat),
        maxRational,
        maxScore: rationalToScore(maxRational),
      };
    }

    // ALL_OR_NOTHING (e.g. GATE MSQ: 0 negative)
    const zeroOrPenalty =
      penaltyRational.num > 0
        ? reduceRational(-penaltyRational.num, penaltyRational.den)
        : { num: 0, den: 1 };
    return {
      questionId: q.id,
      status: "wrong",
      earnedRational: zeroOrPenalty,
      earnedScore: rationalToScore(zeroOrPenalty),
      maxRational,
      maxScore: rationalToScore(maxRational),
    };
  }

  // Standard single-choice MCQ
  const chosen =
    typeof studentAnswer === "string"
      ? studentAnswer.trim().toUpperCase()
      : Array.isArray(studentAnswer) && studentAnswer[0]
      ? String(studentAnswer[0]).trim().toUpperCase()
      : "";

  if (!chosen || !["A", "B", "C", "D"].includes(chosen)) {
    return {
      questionId: q.id,
      status: "skipped",
      earnedRational: { num: 0, den: 1 },
      earnedScore: 0,
      maxRational,
      maxScore: rationalToScore(maxRational),
    };
  }

  const target = (q.correctOption || "").trim().toUpperCase();
  if (chosen === target) {
    return {
      questionId: q.id,
      status: "correct",
      earnedRational: maxRational,
      earnedScore: rationalToScore(maxRational),
      maxRational,
      maxScore: rationalToScore(maxRational),
    };
  }

  const neg = reduceRational(-penaltyRational.num, penaltyRational.den);
  return {
    questionId: q.id,
    status: "wrong",
    earnedRational: neg,
    earnedScore: rationalToScore(neg),
    maxRational,
    maxScore: rationalToScore(maxRational),
  };
}

export interface ExactExamScoreResult {
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  partialCount: number;
  skippedCount: number;
  passedQualifying?: boolean;
  outcomesByQuestion: Record<string, QuestionScoreOutcome>;
  sectionBreakdown: SectionScoreBreakdown[];
}

export function scoreExamExact({
  questions,
  answers,
  sections,
  qualifyingPercent,
  expiredSectionIds = [],
}: {
  questions: ScorableQuestionInput[];
  answers: Record<string, StudentAnswerValue>;
  sections?: ExamPresetSection[];
  qualifyingPercent?: number;
  expiredSectionIds?: string[];
}): ExactExamScoreResult {
  const expiredSet = new Set(expiredSectionIds);
  let totalEarned: Rational = { num: 0, den: 1 };
  let totalMax: Rational = { num: 0, den: 1 };
  let correctCount = 0;
  let wrongCount = 0;
  let partialCount = 0;
  let skippedCount = 0;

  const outcomesByQuestion: Record<string, QuestionScoreOutcome> = {};

  const secStats = new Map<
    string,
    {
      name: string;
      earned: Rational;
      max: Rational;
      correct: number;
      wrong: number;
      skipped: number;
      qualifyingPercent?: number;
    }
  >();

  for (const sec of sections || []) {
    secStats.set(sec.id, {
      name: sec.name,
      earned: { num: 0, den: 1 },
      max: { num: 0, den: 1 },
      correct: 0,
      wrong: 0,
      skipped: 0,
      qualifyingPercent: sec.qualifyingPercent,
    });
  }

  for (const q of questions) {
    const isExpiredSection = Boolean(q.sectionId && expiredSet.has(q.sectionId));
    const effectiveAnswer = isExpiredSection ? undefined : answers[q.id];
    const outcome = gradeSingleQuestionExact(q, effectiveAnswer);
    outcomesByQuestion[q.id] = outcome;

    totalEarned = addRationals(totalEarned, outcome.earnedRational);
    totalMax = addRationals(totalMax, outcome.maxRational);

    if (outcome.status === "correct") correctCount++;
    else if (outcome.status === "partial") partialCount++;
    else if (outcome.status === "wrong") wrongCount++;
    else skippedCount++;

    if (q.sectionId) {
      const existing = secStats.get(q.sectionId) || {
        name: q.sectionId,
        earned: { num: 0, den: 1 },
        max: { num: 0, den: 1 },
        correct: 0,
        wrong: 0,
        skipped: 0,
      };
      existing.earned = addRationals(existing.earned, outcome.earnedRational);
      existing.max = addRationals(existing.max, outcome.maxRational);
      if (outcome.status === "correct") existing.correct++;
      else if (outcome.status === "wrong") existing.wrong++;
      else if (outcome.status === "skipped") existing.skipped++;
      secStats.set(q.sectionId, existing);
    }
  }

  const finalScore = rationalToScore(totalEarned);
  const finalMax = rationalToScore(totalMax);

  const sectionBreakdown: SectionScoreBreakdown[] = Array.from(
    secStats.entries()
  ).map(([sectionId, st]) => {
    const sScore = rationalToScore(st.earned);
    const sMax = rationalToScore(st.max);
    const sPct = sMax > 0 ? (sScore / sMax) * 100 : 0;
    return {
      sectionId,
      sectionName: st.name,
      score: sScore,
      maxScore: sMax,
      correct: st.correct,
      wrong: st.wrong,
      skipped: st.skipped,
      ...(typeof st.qualifyingPercent === "number"
        ? { passedQualifying: sPct >= st.qualifyingPercent }
        : {}),
    };
  });

  const overallPct = finalMax > 0 ? (finalScore / finalMax) * 100 : 0;
  const passedQualifying =
    typeof qualifyingPercent === "number"
      ? overallPct >= qualifyingPercent
      : undefined;

  return {
    score: finalScore,
    maxScore: finalMax,
    correctCount,
    wrongCount,
    partialCount,
    skippedCount,
    passedQualifying,
    outcomesByQuestion,
    sectionBreakdown,
  };
}

/**
 * Checks whether a student submission timestamp for a section in SECTIONAL_LOCKED mode
 * occurred after the server-recorded section deadline (+ graceMs).
 */
export function isSectionSubmissionExpired(
  submittedAtIso: string | undefined,
  deadlineIso: string | undefined,
  graceMs = 15_000
): boolean {
  if (!submittedAtIso || !deadlineIso) return false;
  const subMs = Date.parse(submittedAtIso);
  const deadMs = Date.parse(deadlineIso);
  if (Number.isNaN(subMs) || Number.isNaN(deadMs)) return false;
  return subMs > deadMs + graceMs;
}
