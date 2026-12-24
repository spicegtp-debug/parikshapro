import {
  addRationals,
  numberToRational,
  Rational,
  rationalToScore,
} from "@/lib/scoring-engine";
import {
  ExamPresetSection,
  Institute,
  OptionKey,
  Paper,
  QuestionAnswerKeyEntry,
  Submission,
  SubmissionQuestionAttempt,
} from "@/types/schema";

export const MIN_ITEM_SAMPLE = 5;
export const RELIABLE_ITEM_SAMPLE = 15;

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function safeDiv(num: number, den: number, fallback = 0): number {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) {
    return fallback;
  }
  const out = num / den;
  return Number.isFinite(out) ? out : fallback;
}

export type StudentRiskProfile =
  | "BLIND_GUESSER"
  | "OVER_CAUTIOUS"
  | "OPTIMAL_RISK"
  | "NEEDS_FOUNDATION"
  | "NO_NEG_EXAM";

export interface GuessExpectedValueSummary {
  marksPerCorrect: number;
  penaltyPerWrong: number;
  breakEvenAccuracyPercent: number;
  random4OptionEV: number;
  actualAttemptEdgePercent: number;
  isPositiveEV: boolean;
}

export interface NoWrongGuessImpact {
  hypotheticalScore: number;
  scoreDelta: number;
  currentRank: number;
  hypotheticalRank: number;
  rankJump: number;
  totalCandidates: number;
}

export interface SectionMasteryItem {
  sectionId: string;
  sectionName: string;
  attemptedCount: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  accuracyPercent: number;
  avgSecPerQuestion: number | null;
  grossMarks: number;
  negativeMarksLost: number;
  netMarks: number;
  maxMarks: number;
}

export interface PacingPoint {
  stepLabel: string;
  xValue: number;
  studentScore: number;
  topperScore: number;
  batchAvgScore: number;
}

export interface ScoreHistogramBin {
  label: string;
  minInclusive: number;
  maxInclusive: number;
  count: number;
  isStudentBin: boolean;
}

export interface StudentScorecardAnalytics {
  paperId: string;
  registerNumber: string;
  grossPositiveMarks: number;
  negativePenaltyMarks: number;
  unattemptedPotentialMarks: number;
  netScore: number;
  maxMarks: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  totalQuestions: number;
  attemptRatePercent: number;
  accuracyPercent: number;
  netGuessEV: GuessExpectedValueSummary;
  riskProfile: StudentRiskProfile;
  noWrongGuessRankImpact: NoWrongGuessImpact;
  sectionMastery: SectionMasteryItem[];
  hasTimingData: boolean;
  avgSecPerCorrect: number | null;
  avgSecPerWrong: number | null;
  rushedWrongCount: number;
  timeSeries: PacingPoint[];
  orderSeries: PacingPoint[];
  percentile: number;
  cohortSize: number;
  batchAvgScore: number;
  topperScore: number;
  histogram: ScoreHistogramBin[];
}

function getNormalizedAttempts(sub: Submission): SubmissionQuestionAttempt[] {
  if (Array.isArray(sub.questionAttempts) && sub.questionAttempts.length > 0) {
    return sub.questionAttempts;
  }
  return [];
}

function getCumulativeTrajectory(
  attempts: SubmissionQuestionAttempt[],
  fallbackFinalScore: number,
  totalQuestions: number,
  totalSec: number
): { byOrder: Array<{ order: number; score: number }>; byMinute: Array<{ minute: number; score: number }> } {
  if (attempts.length === 0) {
    const steps = Math.max(1, Math.min(10, totalQuestions || 5));
    const durMins = Math.max(1, Math.ceil((totalSec || 60) / 60));
    return {
      byOrder: Array.from({ length: steps }, (_, idx) => ({
        order: idx + 1,
        score: round2((fallbackFinalScore * (idx + 1)) / steps),
      })),
      byMinute: Array.from({ length: durMins }, (_, idx) => ({
        minute: idx + 1,
        score: round2((fallbackFinalScore * (idx + 1)) / durMins),
      })),
    };
  }

  const ordered = [...attempts].sort(
    (a, b) => (a.questionOrder ?? 0) - (b.questionOrder ?? 0)
  );
  let cum: Rational = { num: 0, den: 1 };
  let cumMs = 0;

  const byOrder: Array<{ order: number; score: number }> = [];
  const rawTimeEvents: Array<{ minute: number; score: number }> = [];

  ordered.forEach((item, idx) => {
    cum = addRationals(cum, numberToRational(item.earned || 0));
    const score = rationalToScore(cum);
    byOrder.push({ order: item.questionOrder || idx + 1, score });
    cumMs += Math.max(0, item.timeSpentMs || 0);
    const minBucket = Math.max(1, Math.ceil(cumMs / 60_000));
    rawTimeEvents.push({ minute: minBucket, score });
  });

  const maxMinute =
    rawTimeEvents.length > 0
      ? Math.max(
          1,
          rawTimeEvents[rawTimeEvents.length - 1].minute,
          Math.ceil((totalSec || 60) / 60)
        )
      : Math.max(1, Math.ceil((totalSec || 60) / 60));
  const cappedMinutes = Math.min(maxMinute, 180);

  const byMinute: Array<{ minute: number; score: number }> = [];
  let lastScore = 0;
  let eventPtr = 0;
  for (let m = 1; m <= cappedMinutes; m++) {
    while (
      eventPtr < rawTimeEvents.length &&
      rawTimeEvents[eventPtr].minute <= m
    ) {
      lastScore = rawTimeEvents[eventPtr].score;
      eventPtr++;
    }
    byMinute.push({ minute: m, score: lastScore });
  }

  return { byOrder, byMinute };
}

export function computeCohortPercentile(
  targetScore: number,
  cohortScores: number[]
): number {
  if (cohortScores.length === 0) return 0;
  let strictlyBelow = 0;
  let equalCount = 0;
  for (const s of cohortScores) {
    if (s < targetScore) strictlyBelow++;
    else if (Math.abs(s - targetScore) < 1e-6) equalCount++;
  }
  return round2(
    safeDiv(strictlyBelow + 0.5 * equalCount, cohortScores.length, 0) * 100
  );
}

export function buildScoreHistogram(
  cohortScores: number[],
  studentScore: number,
  maxMarks: number
): ScoreHistogramBin[] {
  const binCount = 10;
  const minCohort =
    cohortScores.length > 0 ? Math.min(0, ...cohortScores) : 0;
  const maxCohort =
    cohortScores.length > 0 ? Math.max(maxMarks, ...cohortScores) : maxMarks;
  const low = Math.min(0, minCohort);
  const high = Math.max(low + 1, maxCohort, maxMarks);
  const width = (high - low) / binCount;

  const bins: ScoreHistogramBin[] = Array.from({ length: binCount }, (_, idx) => {
    const start = round2(low + idx * width);
    const end = round2(low + (idx + 1) * width);
    return {
      label: `${Math.round(start)}–${Math.round(end)}`,
      minInclusive: start,
      maxInclusive: end,
      count: 0,
      isStudentBin: false,
    };
  });

  for (const s of cohortScores) {
    let idx = Math.floor(safeDiv(s - low, width, 0));
    idx = Math.max(0, Math.min(binCount - 1, idx));
    bins[idx].count++;
  }

  let studentBinIdx = Math.floor(safeDiv(studentScore - low, width, 0));
  studentBinIdx = Math.max(0, Math.min(binCount - 1, studentBinIdx));
  if (bins[studentBinIdx]) {
    bins[studentBinIdx].isStudentBin = true;
  }

  return bins;
}

export function computeStudentScorecardAnalytics({
  studentSubmission,
  cohortSubmissions,
  marksPerCorrect = 1,
  penaltyPerWrong = 0,
  sections,
  totalQuestionCount,
}: {
  studentSubmission: Submission;
  cohortSubmissions: Submission[];
  marksPerCorrect?: number;
  penaltyPerWrong?: number;
  sections?: ExamPresetSection[];
  totalQuestionCount?: number;
}): StudentScorecardAnalytics {
  const attempts = getNormalizedAttempts(studentSubmission);
  const posMark = marksPerCorrect > 0 ? marksPerCorrect : 1;
  const negMark = penaltyPerWrong > 0 ? penaltyPerWrong : 0;

  let grossRat: Rational = { num: 0, den: 1 };
  let penaltyRat: Rational = { num: 0, den: 1 };
  let unattemptedRat: Rational = { num: 0, den: 1 };

  const correctSecs: number[] = [];
  const wrongSecs: number[] = [];
  let rushedWrongCount = 0;

  const sectionMap = new Map<string, SectionMasteryItem>();
  for (const s of sections || []) {
    sectionMap.set(s.id, {
      sectionId: s.id,
      sectionName: s.name,
      attemptedCount: 0,
      correctCount: 0,
      wrongCount: 0,
      skippedCount: 0,
      accuracyPercent: 0,
      avgSecPerQuestion: null,
      grossMarks: 0,
      negativeMarksLost: 0,
      netMarks: 0,
      maxMarks: round2(s.questionCount * s.marksPerCorrect),
    });
  }

  const sectionTimes = new Map<string, number[]>();

  if (attempts.length > 0) {
    for (const item of attempts) {
      const itemMax = item.maxMarks && item.maxMarks > 0 ? item.maxMarks : posMark;
      const secId = item.sectionId || "general";
      if (!sectionMap.has(secId) && (sections?.length || 0) === 0 && secId !== "general") {
        sectionMap.set(secId, {
          sectionId: secId,
          sectionName: secId,
          attemptedCount: 0,
          correctCount: 0,
          wrongCount: 0,
          skippedCount: 0,
          accuracyPercent: 0,
          avgSecPerQuestion: null,
          grossMarks: 0,
          negativeMarksLost: 0,
          netMarks: 0,
          maxMarks: 0,
        });
      }
      const secEntry = sectionMap.get(secId);

      if (item.skipped) {
        unattemptedRat = addRationals(unattemptedRat, numberToRational(itemMax));
        if (secEntry) {
          secEntry.skippedCount++;
          if ((sections?.length || 0) === 0) {
            secEntry.maxMarks = round2(secEntry.maxMarks + itemMax);
          }
        }
        continue;
      }

      if (item.earned > 0) {
        grossRat = addRationals(grossRat, numberToRational(item.earned));
      } else if (item.earned < 0) {
        penaltyRat = addRationals(penaltyRat, numberToRational(Math.abs(item.earned)));
      }

      const secSpent = item.timeSpentMs > 0 ? item.timeSpentMs / 1000 : 0;
      if (item.correct) {
        if (item.timeSpentMs > 0) correctSecs.push(secSpent);
      } else {
        if (item.timeSpentMs > 0) {
          wrongSecs.push(secSpent);
          if (item.timeSpentMs < 10_000) rushedWrongCount++;
        }
      }

      if (secEntry) {
        secEntry.attemptedCount++;
        if (item.correct) secEntry.correctCount++;
        else secEntry.wrongCount++;
        if (item.earned > 0) {
          secEntry.grossMarks = round2(secEntry.grossMarks + item.earned);
        } else if (item.earned < 0) {
          secEntry.negativeMarksLost = round2(
            secEntry.negativeMarksLost + Math.abs(item.earned)
          );
        }
        secEntry.netMarks = round2(secEntry.netMarks + item.earned);
        if (item.timeSpentMs > 0) {
          const arr = sectionTimes.get(secId) || [];
          arr.push(secSpent);
          sectionTimes.set(secId, arr);
        }
      }
    }
  } else {
    // Graceful legacy fallback when questionAttempts array is absent
    grossRat = numberToRational(
      round2(studentSubmission.correctCount * posMark)
    );
    penaltyRat = numberToRational(
      round2(studentSubmission.wrongCount * negMark)
    );
    unattemptedRat = numberToRational(
      round2(studentSubmission.skippedCount * posMark)
    );
    if (Array.isArray(studentSubmission.sectionBreakdown)) {
      for (const sb of studentSubmission.sectionBreakdown) {
        sectionMap.set(sb.sectionId, {
          sectionId: sb.sectionId,
          sectionName: sb.sectionName,
          attemptedCount: sb.correct + sb.wrong,
          correctCount: sb.correct,
          wrongCount: sb.wrong,
          skippedCount: sb.skipped,
          accuracyPercent: round2(
            safeDiv(sb.correct, sb.correct + sb.wrong, 0) * 100
          ),
          avgSecPerQuestion: null,
          grossMarks: round2(sb.correct * posMark),
          negativeMarksLost: round2(sb.wrong * negMark),
          netMarks: round2(sb.score),
          maxMarks: round2(sb.maxScore),
        });
      }
    }
  }

  for (const [secId, entry] of sectionMap.entries()) {
    entry.accuracyPercent = round2(
      safeDiv(entry.correctCount, entry.attemptedCount, 0) * 100
    );
    const times = sectionTimes.get(secId) || [];
    if (times.length > 0) {
      entry.avgSecPerQuestion = round2(
        times.reduce((a, b) => a + b, 0) / times.length
      );
    }
  }

  const grossPositiveMarks = rationalToScore(grossRat);
  const negativePenaltyMarks = rationalToScore(penaltyRat);
  const unattemptedPotentialMarks = rationalToScore(unattemptedRat);
  const netScore = round2(studentSubmission.score);

  const totalQs =
    totalQuestionCount && totalQuestionCount > 0
      ? totalQuestionCount
      : studentSubmission.correctCount +
        studentSubmission.wrongCount +
        studentSubmission.skippedCount;
  const maxMarks =
    studentSubmission.maxScore > 0
      ? round2(studentSubmission.maxScore)
      : round2(totalQs * posMark);

  const attemptedCount =
    studentSubmission.correctCount + studentSubmission.wrongCount;
  const attemptRatePercent = round2(safeDiv(attemptedCount, totalQs, 0) * 100);
  const accuracyPercent = round2(
    safeDiv(studentSubmission.correctCount, attemptedCount, 0) * 100
  );

  // Guess EV math
  const breakEvenAccuracyPercent =
    negMark > 0
      ? round2(safeDiv(negMark, posMark + negMark, 0) * 100)
      : 0;
  const random4OptionEV = round2(0.25 * posMark - 0.75 * negMark);
  const actualAttemptEdgePercent = round2(
    accuracyPercent - breakEvenAccuracyPercent
  );

  let riskProfile: StudentRiskProfile;
  if (negMark <= 0) {
    riskProfile = "NO_NEG_EXAM";
  } else if (
    attemptRatePercent >= 85 &&
    accuracyPercent < 55 &&
    negativePenaltyMarks > 0.15 * Math.max(0.01, grossPositiveMarks)
  ) {
    riskProfile = "BLIND_GUESSER";
  } else if (attemptRatePercent < 50 && accuracyPercent >= 75) {
    riskProfile = "OVER_CAUTIOUS";
  } else if (attemptRatePercent < 55 && accuracyPercent < 55) {
    riskProfile = "NEEDS_FOUNDATION";
  } else {
    riskProfile = "OPTIMAL_RISK";
  }

  // Cohort + What-if rank impact
  const effectiveCohort =
    cohortSubmissions.length > 0 ? cohortSubmissions : [studentSubmission];
  const cohortScores = effectiveCohort.map((s) => s.score);
  const sortedScoresDesc = [...cohortScores].sort((a, b) => b - a);
  const currentRank =
    sortedScoresDesc.filter((s) => s > netScore).length + 1;

  const hypotheticalScore = round2(
    Math.min(maxMarks || Infinity, netScore + negativePenaltyMarks)
  );
  const hypotheticalRank =
    sortedScoresDesc.filter((s) => s > hypotheticalScore).length + 1;

  const noWrongGuessRankImpact: NoWrongGuessImpact = {
    hypotheticalScore,
    scoreDelta: round2(hypotheticalScore - netScore),
    currentRank,
    hypotheticalRank,
    rankJump: Math.max(0, currentRank - hypotheticalRank),
    totalCandidates: effectiveCohort.length,
  };

  // Topper & Batch curves
  const sortedCohortSubs = [...effectiveCohort].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.timeTakenSeconds - b.timeTakenSeconds;
  });
  const topperSub = sortedCohortSubs[0] || studentSubmission;

  const studentTraj = getCumulativeTrajectory(
    attempts,
    netScore,
    totalQs,
    studentSubmission.timeTakenSeconds
  );
  const topperTraj = getCumulativeTrajectory(
    getNormalizedAttempts(topperSub),
    topperSub.score,
    totalQs,
    topperSub.timeTakenSeconds
  );
  const cohortTrajs = effectiveCohort.map((s) =>
    getCumulativeTrajectory(
      getNormalizedAttempts(s),
      s.score,
      totalQs,
      s.timeTakenSeconds
    )
  );

  // Order-bucketed curve (up to 15 clean checkpoints)
  const rawOrderCount = Math.max(
    studentTraj.byOrder.length,
    topperTraj.byOrder.length,
    1
  );
  const stride = Math.max(1, Math.ceil(rawOrderCount / 15));
  const orderIndices: number[] = [];
  for (let i = stride - 1; i < rawOrderCount; i += stride) {
    orderIndices.push(i);
  }
  if (orderIndices[orderIndices.length - 1] !== rawOrderCount - 1) {
    orderIndices.push(rawOrderCount - 1);
  }

  const orderSeries: PacingPoint[] = orderIndices.map((idx) => {
    const studPt =
      studentTraj.byOrder[Math.min(idx, studentTraj.byOrder.length - 1)]?.score ??
      netScore;
    const topPt =
      topperTraj.byOrder[Math.min(idx, topperTraj.byOrder.length - 1)]?.score ??
      topperSub.score;
    const batchPts = cohortTrajs.map(
      (t) => t.byOrder[Math.min(idx, t.byOrder.length - 1)]?.score ?? 0
    );
    const avgPt = round2(
      safeDiv(
        batchPts.reduce((a, b) => a + b, 0),
        batchPts.length,
        0
      )
    );
    return {
      stepLabel: `Q${idx + 1}`,
      xValue: idx + 1,
      studentScore: round2(studPt),
      topperScore: round2(topPt),
      batchAvgScore: avgPt,
    };
  });

  // Time-bucketed curve
  const maxMin = Math.max(
    studentTraj.byMinute.length,
    topperTraj.byMinute.length,
    1
  );
  const minStride = Math.max(1, Math.ceil(maxMin / 15));
  const minIndices: number[] = [];
  for (let i = minStride - 1; i < maxMin; i += minStride) {
    minIndices.push(i);
  }
  if (minIndices[minIndices.length - 1] !== maxMin - 1) {
    minIndices.push(maxMin - 1);
  }

  const timeSeries: PacingPoint[] = minIndices.map((idx) => {
    const studPt =
      studentTraj.byMinute[Math.min(idx, studentTraj.byMinute.length - 1)]
        ?.score ?? netScore;
    const topPt =
      topperTraj.byMinute[Math.min(idx, topperTraj.byMinute.length - 1)]
        ?.score ?? topperSub.score;
    const batchPts = cohortTrajs.map(
      (t) => t.byMinute[Math.min(idx, t.byMinute.length - 1)]?.score ?? 0
    );
    const avgPt = round2(
      safeDiv(
        batchPts.reduce((a, b) => a + b, 0),
        batchPts.length,
        0
      )
    );
    return {
      stepLabel: `${idx + 1}m`,
      xValue: idx + 1,
      studentScore: round2(studPt),
      topperScore: round2(topPt),
      batchAvgScore: avgPt,
    };
  });

  const hasTimingData = correctSecs.length + wrongSecs.length > 0;
  const avgSecPerCorrect =
    correctSecs.length > 0
      ? round2(correctSecs.reduce((a, b) => a + b, 0) / correctSecs.length)
      : null;
  const avgSecPerWrong =
    wrongSecs.length > 0
      ? round2(wrongSecs.reduce((a, b) => a + b, 0) / wrongSecs.length)
      : null;

  const batchAvgScore = round2(
    safeDiv(
      cohortScores.reduce((a, b) => a + b, 0),
      cohortScores.length,
      0
    )
  );
  const topperScore =
    sortedScoresDesc.length > 0 ? round2(sortedScoresDesc[0]) : netScore;
  const percentile = computeCohortPercentile(netScore, cohortScores);
  const histogram = buildScoreHistogram(cohortScores, netScore, maxMarks);

  return {
    paperId: studentSubmission.paperId,
    registerNumber: studentSubmission.registerNumber,
    grossPositiveMarks,
    negativePenaltyMarks,
    unattemptedPotentialMarks,
    netScore,
    maxMarks,
    correctCount: studentSubmission.correctCount,
    wrongCount: studentSubmission.wrongCount,
    skippedCount: studentSubmission.skippedCount,
    totalQuestions: totalQs,
    attemptRatePercent,
    accuracyPercent,
    netGuessEV: {
      marksPerCorrect: posMark,
      penaltyPerWrong: negMark,
      breakEvenAccuracyPercent,
      random4OptionEV,
      actualAttemptEdgePercent,
      isPositiveEV: actualAttemptEdgePercent >= 0,
    },
    riskProfile,
    noWrongGuessRankImpact,
    sectionMastery: Array.from(sectionMap.values()),
    hasTimingData,
    avgSecPerCorrect,
    avgSecPerWrong,
    rushedWrongCount,
    timeSeries,
    orderSeries,
    percentile,
    cohortSize: effectiveCohort.length,
    batchAvgScore,
    topperScore,
    histogram,
  };
}

// ---------------------------------------------------------------------------
// ITEM-LEVEL PSYCHOMETRIC FORENSICS (TEACHER VIEW)
// ---------------------------------------------------------------------------

export type ItemConfidenceBadge = "RELIABLE" | "LOW_SAMPLE";
export type DifficultyBand = "EASY" | "OPTIMAL" | "HARD";
export type ItemQualityFlag =
  | "KEY_SUSPECT_OR_AMBIGUOUS"
  | "POOR_DISCRIMINATOR"
  | "STRONG_ITEM"
  | "ACCEPTABLE";
export type DistractorTag = "DEAD_DISTRACTOR" | "HIGH_TRAP_DISTRACTOR" | "NORMAL" | "CORRECT";

export interface OptionDistractorStat {
  option: OptionKey;
  count: number;
  totalPercent: number;
  upperPercent: number;
  lowerPercent: number;
  isCorrectOption: boolean;
  tag: DistractorTag;
}

export interface ItemPsychometricReport {
  questionId: string;
  questionNumber: number;
  questionPreview: string;
  cbtType: string;
  sectionId?: string;
  sampleSize: number;
  attemptedCount: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  confidenceBadge: ItemConfidenceBadge;
  difficultyIndex: number; // p-value 0..1
  difficultyBand: DifficultyBand;
  discriminationIndex: number; // D = p_upper - p_lower
  usedFiftyFiftyFallback: boolean;
  qualityFlag: ItemQualityFlag;
  distractors: OptionDistractorStat[];
  mostPickedWrongOption?: OptionKey;
  mostPickedWrongPercent?: number;
  errorRatePercent: number;
  avgTimeSeconds: number | null;
}

export interface ClassConfusionAlertItem {
  questionId: string;
  questionNumber: number;
  questionPreview: string;
  errorRatePercent: number;
  attemptedCount: number;
  mostPickedWrongOption?: OptionKey;
  mostPickedWrongPercent?: number;
}

export interface ExamPsychometricsReport {
  paperId: string;
  submissionCount: number;
  itemDataCount: number;
  hasItemLevelData: boolean;
  confidenceBadge: ItemConfidenceBadge;
  minSampleThreshold: number;
  items: ItemPsychometricReport[];
  classConfusionAlerts: ClassConfusionAlertItem[];
}

export function computeExamPsychometrics({
  paperId,
  questions,
  answerKeys,
  submissions,
}: {
  paperId: string;
  questions: Array<{
    id: string;
    question: string;
    cbtType?: string;
    sectionId?: string;
  }>;
  answerKeys: Record<string, QuestionAnswerKeyEntry>;
  submissions: Submission[];
}): ExamPsychometricsReport {
  const N = submissions.length;
  const sortedSubs = [...submissions].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.timeTakenSeconds - b.timeTakenSeconds;
  });

  // Only submissions with questionAttempts contribute to item-level counts
  const subsWithItems = sortedSubs.filter(
    (s) => Array.isArray(s.questionAttempts) && s.questionAttempts.length > 0
  );
  const itemN = subsWithItems.length;

  const usedFiftyFiftyFallback = itemN >= MIN_ITEM_SAMPLE && itemN < RELIABLE_ITEM_SAMPLE;
  const groupCount =
    itemN >= RELIABLE_ITEM_SAMPLE
      ? Math.max(1, Math.round(itemN * 0.27))
      : itemN >= MIN_ITEM_SAMPLE
      ? Math.max(1, Math.floor(itemN * 0.5))
      : 0;

  const upperIds = new Set(subsWithItems.slice(0, groupCount).map((s) => s.id));
  const lowerIds = new Set(
    groupCount > 0 ? subsWithItems.slice(itemN - groupCount).map((s) => s.id) : []
  );

  const attemptBySubAndQ = new Map<string, SubmissionQuestionAttempt>();
  for (const s of subsWithItems) {
    for (const att of s.questionAttempts || []) {
      attemptBySubAndQ.set(`${s.id}::${att.qId}`, att);
    }
  }

  const items: ItemPsychometricReport[] = questions.map((q, idx) => {
    const keyInfo = answerKeys[q.id];
    const cbtType = keyInfo?.cbtType || q.cbtType || "MCQ";

    let totalResponses = 0;
    let attemptedCount = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let skippedCount = 0;
    let upperCorrect = 0;
    let upperTotal = 0;
    let lowerCorrect = 0;
    let lowerTotal = 0;
    const optTotalCounts: Record<OptionKey, number> = { A: 0, B: 0, C: 0, D: 0 };
    const optUpperCounts: Record<OptionKey, number> = { A: 0, B: 0, C: 0, D: 0 };
    const optLowerCounts: Record<OptionKey, number> = { A: 0, B: 0, C: 0, D: 0 };
    const times: number[] = [];

    for (const sub of subsWithItems) {
      const att = attemptBySubAndQ.get(`${sub.id}::${q.id}`);
      if (!att) continue;
      totalResponses++;
      if (att.skipped) {
        skippedCount++;
      } else {
        attemptedCount++;
        if (att.correct) correctCount++;
        else wrongCount++;

        const chosenList = Array.isArray(att.chosen)
          ? att.chosen
          : typeof att.chosen === "string" && att.chosen.trim()
          ? [att.chosen.trim().toUpperCase()]
          : [];
        for (const ch of chosenList) {
          const opt = ch.trim().toUpperCase() as OptionKey;
          if (opt === "A" || opt === "B" || opt === "C" || opt === "D") {
            optTotalCounts[opt]++;
            if (upperIds.has(sub.id)) optUpperCounts[opt]++;
            if (lowerIds.has(sub.id)) optLowerCounts[opt]++;
          }
        }
      }

      if (att.timeSpentMs > 0) times.push(att.timeSpentMs / 1000);

      if (upperIds.has(sub.id)) {
        upperTotal++;
        if (att.correct) upperCorrect++;
      }
      if (lowerIds.has(sub.id)) {
        lowerTotal++;
        if (att.correct) lowerCorrect++;
      }
    }

    const pVal = round2(safeDiv(correctCount, totalResponses, 0));
    const difficultyBand: DifficultyBand =
      pVal > 0.8 ? "EASY" : pVal < 0.3 ? "HARD" : "OPTIMAL";

    const pUpper = safeDiv(upperCorrect, upperTotal, 0);
    const pLower = safeDiv(lowerCorrect, lowerTotal, 0);
    const dVal =
      groupCount > 0 && totalResponses >= MIN_ITEM_SAMPLE
        ? round2(pUpper - pLower)
        : 0;

    const confidenceBadge: ItemConfidenceBadge =
      totalResponses >= RELIABLE_ITEM_SAMPLE ? "RELIABLE" : "LOW_SAMPLE";

    let qualityFlag: ItemQualityFlag = "ACCEPTABLE";
    if (totalResponses >= MIN_ITEM_SAMPLE) {
      if (dVal < 0) qualityFlag = "KEY_SUSPECT_OR_AMBIGUOUS";
      else if (totalResponses >= RELIABLE_ITEM_SAMPLE && dVal < 0.15)
        qualityFlag = "POOR_DISCRIMINATOR";
      else if (dVal >= 0.3) qualityFlag = "STRONG_ITEM";
    }

    const correctOptSet = new Set<string>(
      cbtType === "MSQ" && Array.isArray(keyInfo?.correctOptions)
        ? keyInfo.correctOptions.map((o) => o.trim().toUpperCase())
        : keyInfo?.correctAnswer
        ? [keyInfo.correctAnswer.trim().toUpperCase()]
        : []
    );

    const distractors: OptionDistractorStat[] =
      cbtType === "NUMERICAL_VALUE"
        ? []
        : (["A", "B", "C", "D"] as OptionKey[]).map((opt) => {
            const count = optTotalCounts[opt];
            const totalPercent = round2(
              safeDiv(count, Math.max(1, totalResponses), 0) * 100
            );
            const upperPercent = round2(
              safeDiv(optUpperCounts[opt], Math.max(1, upperTotal), 0) * 100
            );
            const lowerPercent = round2(
              safeDiv(optLowerCounts[opt], Math.max(1, lowerTotal), 0) * 100
            );
            const isCorrectOpt = correctOptSet.has(opt);
            let tag: DistractorTag = "NORMAL";
            if (isCorrectOpt) {
              tag = "CORRECT";
            } else if (totalResponses >= MIN_ITEM_SAMPLE) {
              if (totalPercent < 5) tag = "DEAD_DISTRACTOR";
              else if (totalPercent >= 25 || upperPercent >= 30)
                tag = "HIGH_TRAP_DISTRACTOR";
            }
            return {
              option: opt,
              count,
              totalPercent,
              upperPercent,
              lowerPercent,
              isCorrectOption: isCorrectOpt,
              tag,
            };
          });

    const wrongOptionsSorted = distractors
      .filter((d) => !d.isCorrectOption && d.count > 0)
      .sort((a, b) => b.count - a.count);
    const topTrap = wrongOptionsSorted[0];
    const errorRatePercent = round2(
      safeDiv(wrongCount, Math.max(1, attemptedCount), 0) * 100
    );

    return {
      questionId: q.id,
      questionNumber: idx + 1,
      questionPreview: q.question.slice(0, 140),
      cbtType,
      sectionId: q.sectionId,
      sampleSize: totalResponses,
      attemptedCount,
      correctCount,
      wrongCount,
      skippedCount,
      confidenceBadge,
      difficultyIndex: pVal,
      difficultyBand,
      discriminationIndex: dVal,
      usedFiftyFiftyFallback,
      qualityFlag,
      distractors,
      mostPickedWrongOption: topTrap?.option,
      mostPickedWrongPercent: topTrap?.totalPercent,
      errorRatePercent,
      avgTimeSeconds:
        times.length > 0
          ? round2(times.reduce((a, b) => a + b, 0) / times.length)
          : null,
    };
  });

  // Sort items by lowest Discrimination Index D first so problematic items surface immediately
  const sortedItems = [...items].sort((a, b) => {
    if (a.sampleSize < MIN_ITEM_SAMPLE && b.sampleSize >= MIN_ITEM_SAMPLE) return 1;
    if (b.sampleSize < MIN_ITEM_SAMPLE && a.sampleSize >= MIN_ITEM_SAMPLE) return -1;
    return a.discriminationIndex - b.discriminationIndex;
  });

  const classConfusionAlerts: ClassConfusionAlertItem[] = items
    .filter(
      (it) =>
        it.attemptedCount >= MIN_ITEM_SAMPLE && it.errorRatePercent >= 60
    )
    .sort((a, b) => b.errorRatePercent - a.errorRatePercent)
    .slice(0, 5)
    .map((it) => ({
      questionId: it.questionId,
      questionNumber: it.questionNumber,
      questionPreview: it.questionPreview,
      errorRatePercent: it.errorRatePercent,
      attemptedCount: it.attemptedCount,
      mostPickedWrongOption: it.mostPickedWrongOption,
      mostPickedWrongPercent: it.mostPickedWrongPercent,
    }));

  return {
    paperId,
    submissionCount: N,
    itemDataCount: itemN,
    hasItemLevelData: itemN >= MIN_ITEM_SAMPLE,
    confidenceBadge: itemN >= RELIABLE_ITEM_SAMPLE ? "RELIABLE" : "LOW_SAMPLE",
    minSampleThreshold: MIN_ITEM_SAMPLE,
    items: sortedItems,
    classConfusionAlerts,
  };
}

// ---------------------------------------------------------------------------
// OWNER CONTROL TOWER ALGORITHMS
// ---------------------------------------------------------------------------

export type ControlTowerWindow = "14d" | "30d" | "90d" | "all";
export type CohortGroupDimension = "branch" | "batch" | "faculty";

export interface VelocityCohortRow {
  groupId: string;
  groupName: string;
  dimension: CohortGroupDimension;
  courseIds: string[];
  examCount: number;
  studentCount: number;
  submissionCount: number;
  baselineAvgPct: number;
  latestAvgPct: number;
  velocityDeltaPct: number;
  weeklySlopePct: number | null;
  avgTrustScore: number | null;
  participationRatePct: number;
  sparkline: Array<{ label: string; avgPct: number }>;
}

export type DropoutRiskBand = "HIGH_RISK" | "WATCH" | "HEALTHY";

export interface DropoutRiskStudent {
  registerNumber: string;
  studentName: string;
  phone: string;
  maskedPhone: string;
  batchId: string;
  batchName: string;
  branchName: string;
  courseId: string;
  riskScore: number;
  riskBand: DropoutRiskBand;
  reasons: string[];
  trendPcts: number[];
  latestScorePct: number | null;
  missedConsecutiveTests: number;
  daysSinceLastAttempt: number | null;
  lastActiveIso: string;
}

export interface ControlTowerMetrics {
  window: ControlTowerWindow;
  courseFilter: string;
  activeStudentsCount: number;
  totalSubmissionsCount: number;
  avgVelocityDeltaPct: number;
  highRiskCount: number;
  watchCount: number;
  avgParticipationRatePct: number;
  avgTrustScore: number | null;
  branchVelocity: VelocityCohortRow[];
  batchVelocity: VelocityCohortRow[];
  facultyVelocity: VelocityCohortRow[];
  dropoutRisks: DropoutRiskStudent[];
}

function getWindowCutoffMs(window: ControlTowerWindow, nowMs: number): number | null {
  if (window === "14d") return nowMs - 14 * 86_400_000;
  if (window === "30d") return nowMs - 30 * 86_400_000;
  if (window === "90d") return nowMs - 90 * 86_400_000;
  return null;
}

function computeVelocityRows({
  dimension,
  exams,
  submissions,
  nameResolver,
}: {
  dimension: CohortGroupDimension;
  exams: Paper[];
  submissions: Submission[];
  nameResolver: (id: string, sub?: Submission) => string;
}): VelocityCohortRow[] {
  const examById = new Map(exams.map((e) => [e.id, e]));

  const getGroupId = (item: {
    branchId?: string;
    batchId?: string;
    batchCode?: string;
    facultyId?: string;
    facultyName?: string;
  }): string => {
    if (dimension === "branch") return item.branchId?.trim() || "Unassigned";
    if (dimension === "batch")
      return item.batchId?.trim() || item.batchCode?.trim() || "Unassigned";
    return item.facultyId?.trim() || item.facultyName?.trim() || "Unassigned";
  };

  type Bucket = {
    subs: Submission[];
    exams: Map<string, Paper>;
  };
  const buckets = new Map<string, Bucket>();

  for (const ex of exams) {
    const gId = getGroupId(ex);
    if (!buckets.has(gId)) {
      buckets.set(gId, { subs: [], exams: new Map() });
    }
    buckets.get(gId)!.exams.set(ex.id, ex);
  }

  for (const sub of submissions) {
    const ex = examById.get(sub.paperId);
    const gId =
      dimension === "branch"
        ? sub.branchId?.trim() || ex?.branchId?.trim() || "Unassigned"
        : dimension === "batch"
        ? sub.batchId?.trim() ||
          ex?.batchId?.trim() ||
          ex?.batchCode?.trim() ||
          "Unassigned"
        : sub.facultyId?.trim() ||
          sub.facultyName?.trim() ||
          ex?.facultyId?.trim() ||
          ex?.facultyName?.trim() ||
          "Unassigned";

    if (!buckets.has(gId)) {
      buckets.set(gId, { subs: [], exams: new Map() });
    }
    buckets.get(gId)!.subs.push(sub);
    if (ex) buckets.get(gId)!.exams.set(ex.id, ex);
  }

  const rows: VelocityCohortRow[] = [];

  for (const [groupId, bucket] of buckets.entries()) {
    if (bucket.subs.length === 0) continue;

    // Group submissions by exam chronologically to compute baseline vs latest
    const byExam = new Map<
      string,
      { paperId: string; title: string; dateMs: number; pcts: number[]; regs: Set<string> }
    >();

    const allRegs = new Set<string>();
    const trustScores: number[] = [];
    const courseIds = new Set<string>();

    for (const sub of bucket.subs) {
      allRegs.add(sub.registerNumber.toUpperCase());
      if (sub.courseId) courseIds.add(sub.courseId);
      const ex = examById.get(sub.paperId);
      if (ex?.courseId) courseIds.add(ex.courseId);
      if (typeof sub.integrityAudit?.trustScore === "number") {
        trustScores.push(sub.integrityAudit.trustScore);
      }

      const pct = safeDiv(sub.score, Math.max(1, sub.maxScore), 0) * 100;
      const dateMs = Date.parse(ex?.createdAt || sub.submittedAt) || Date.now();
      const entry = byExam.get(sub.paperId) || {
        paperId: sub.paperId,
        title: ex?.title || sub.paperId,
        dateMs,
        pcts: [],
        regs: new Set<string>(),
      };
      entry.pcts.push(pct);
      entry.regs.add(sub.registerNumber.toUpperCase());
      byExam.set(sub.paperId, entry);
    }

    const sortedExams = Array.from(byExam.values()).sort(
      (a, b) => a.dateMs - b.dateMs
    );
    const sparkline = sortedExams.map((e, i) => ({
      label: e.title.slice(0, 18) || `Exam ${i + 1}`,
      avgPct: round2(
        safeDiv(
          e.pcts.reduce((a, b) => a + b, 0),
          e.pcts.length,
          0
        )
      ),
    }));

    const baselineAvgPct = sparkline[0]?.avgPct ?? 0;
    const latestAvgPct = sparkline[sparkline.length - 1]?.avgPct ?? 0;
    const velocityDeltaPct = round2(latestAvgPct - baselineAvgPct);

    let weeklySlopePct: number | null = null;
    if (sortedExams.length >= 2) {
      const spanDays =
        (sortedExams[sortedExams.length - 1].dateMs - sortedExams[0].dateMs) /
        86_400_000;
      if (spanDays >= 7) {
        weeklySlopePct = round2((velocityDeltaPct / spanDays) * 7);
      }
    }

    const expectedTotalSlots = Math.max(
      1,
      allRegs.size * Math.max(sortedExams.length, bucket.exams.size)
    );
    const participationRatePct = round2(
      Math.min(100, safeDiv(bucket.subs.length, expectedTotalSlots, 0) * 100)
    );

    rows.push({
      groupId,
      groupName: nameResolver(groupId, bucket.subs[0]),
      dimension,
      courseIds: Array.from(courseIds),
      examCount: Math.max(sortedExams.length, bucket.exams.size),
      studentCount: allRegs.size,
      submissionCount: bucket.subs.length,
      baselineAvgPct,
      latestAvgPct,
      velocityDeltaPct,
      weeklySlopePct,
      avgTrustScore:
        trustScores.length > 0
          ? round2(
              trustScores.reduce((a, b) => a + b, 0) / trustScores.length
            )
          : null,
      participationRatePct,
      sparkline,
    });
  }

  return rows.sort((a, b) => b.velocityDeltaPct - a.velocityDeltaPct);
}

export function computeControlTowerMetrics({
  exams,
  submissions,
  institute,
  window = "30d",
  courseFilter = "all",
  allowedCourseIds,
  nowMs = Date.now(),
}: {
  exams: Paper[];
  submissions: Submission[];
  institute?: Institute | null;
  window?: ControlTowerWindow;
  courseFilter?: string;
  allowedCourseIds?: string[];
  nowMs?: number;
}): ControlTowerMetrics {
  const cutoffMs = getWindowCutoffMs(window, nowMs);
  const allowedSet =
    Array.isArray(allowedCourseIds) && allowedCourseIds.length > 0
      ? new Set(allowedCourseIds)
      : null;

  const scopedExams = exams.filter((ex) => {
    if (allowedSet && (!ex.courseId || !allowedSet.has(ex.courseId))) {
      return false;
    }
    if (courseFilter !== "all" && ex.courseId !== courseFilter) {
      return false;
    }
    if (cutoffMs !== null) {
      const t = Date.parse(ex.createdAt);
      if (!Number.isNaN(t) && t < cutoffMs) return false;
    }
    return true;
  });

  const scopedExamIds = new Set(scopedExams.map((e) => e.id));
  const examById = new Map(scopedExams.map((e) => [e.id, e]));

  const scopedSubs = submissions.filter((sub) => {
    if (scopedExamIds.size > 0 && !scopedExamIds.has(sub.paperId)) {
      if (allowedSet && (!sub.courseId || !allowedSet.has(sub.courseId))) {
        return false;
      }
      if (courseFilter !== "all" && sub.courseId !== courseFilter) {
        return false;
      }
    }
    if (cutoffMs !== null) {
      const t = Date.parse(sub.submittedAt);
      if (!Number.isNaN(t) && t < cutoffMs) return false;
    }
    return true;
  });

  const branchNameMap = new Map(
    (institute?.branches || []).map((b) => [b.id, b.name])
  );
  const batchMap = new Map(
    (institute?.batches || []).map((b) => [b.id, b])
  );
  const staffMap = new Map(
    (institute?.staffMembers || []).map((s) => [s.id, s.name])
  );

  const branchVelocity = computeVelocityRows({
    dimension: "branch",
    exams: scopedExams,
    submissions: scopedSubs,
    nameResolver: (id) =>
      id === "Unassigned" ? "Unassigned Branch" : branchNameMap.get(id) || id,
  });

  const batchVelocity = computeVelocityRows({
    dimension: "batch",
    exams: scopedExams,
    submissions: scopedSubs,
    nameResolver: (id) =>
      id === "Unassigned" ? "Unassigned Batch" : batchMap.get(id)?.name || id,
  });

  const facultyVelocity = computeVelocityRows({
    dimension: "faculty",
    exams: scopedExams,
    submissions: scopedSubs,
    nameResolver: (id, sub) => {
      if (id === "Unassigned") return "Unassigned Faculty";
      return staffMap.get(id) || sub?.facultyName || id;
    },
  });

  // Early Dropout Risk Scoring per Student
  const examsByCohortKey = new Map<string, Paper[]>();
  for (const ex of scopedExams) {
    const cKey =
      ex.batchId?.trim() ||
      ex.batchCode?.trim() ||
      ex.courseId?.trim() ||
      "default";
    const arr = examsByCohortKey.get(cKey) || [];
    arr.push(ex);
    examsByCohortKey.set(cKey, arr);
  }
  for (const arr of examsByCohortKey.values()) {
    arr.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  }

  const subsByStudent = new Map<string, Submission[]>();
  for (const sub of scopedSubs) {
    const regKey = sub.registerNumber.trim().toUpperCase();
    if (!regKey) continue;
    const arr = subsByStudent.get(regKey) || [];
    arr.push(sub);
    subsByStudent.set(regKey, arr);
  }

  const dropoutRisks: DropoutRiskStudent[] = [];

  for (const [reg, stuSubs] of subsByStudent.entries()) {
    const sorted = [...stuSubs].sort(
      (a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt)
    );
    const latest = sorted[sorted.length - 1];
    const latestExam = examById.get(latest.paperId);
    const batchId =
      latest.batchId?.trim() ||
      latestExam?.batchId?.trim() ||
      latestExam?.batchCode?.trim() ||
      "Unassigned";
    const branchId =
      latest.branchId?.trim() || latestExam?.branchId?.trim() || "Unassigned";
    const courseId =
      latest.courseId?.trim() || latestExam?.courseId?.trim() || "";

    const cohortKey =
      batchId !== "Unassigned" ? batchId : courseId || "default";
    const cohortExams = examsByCohortKey.get(cohortKey) || [];
    const attemptedPaperIds = new Set(sorted.map((s) => s.paperId));

    // Signal 1: Consecutive missed tail tests in cohort after student's first appearance
    let firstAppearedIdx = -1;
    cohortExams.forEach((ex, i) => {
      if (firstAppearedIdx === -1 && attemptedPaperIds.has(ex.id)) {
        firstAppearedIdx = i;
      }
    });

    let missedConsecutiveTests = 0;
    if (firstAppearedIdx !== -1) {
      for (let i = cohortExams.length - 1; i > firstAppearedIdx; i--) {
        if (!attemptedPaperIds.has(cohortExams[i].id)) {
          missedConsecutiveTests++;
        } else {
          break;
        }
      }
    }

    let riskScore = 0;
    const reasons: string[] = [];

    if (missedConsecutiveTests >= 3) {
      riskScore += 50;
      reasons.push(`Missed last ${missedConsecutiveTests} batch tests`);
    } else if (missedConsecutiveTests === 2) {
      riskScore += 35;
      reasons.push("Missed last 2 batch tests");
    }

    // Signal 2: Score decline across last 3 attempted tests
    const trendPcts = sorted.map((s) =>
      round2(safeDiv(s.score, Math.max(1, s.maxScore), 0) * 100)
    );
    if (trendPcts.length >= 2) {
      const recentWindow = trendPcts.slice(-3);
      const peakRecent = recentWindow[0];
      const endRecent = recentWindow[recentWindow.length - 1];
      const drop = round2(peakRecent - endRecent);
      const isMonotonicDrop =
        recentWindow.length === 3 &&
        recentWindow[0] > recentWindow[1] &&
        recentWindow[1] > recentWindow[2];

      if (drop >= 15 || isMonotonicDrop) {
        riskScore += 25;
        reasons.push(
          `Score fell ${Math.round(peakRecent)}% → ${Math.round(endRecent)}%`
        );
      }
    }

    // Signal 3: Rushed disengagement (< 5s on >=40% of Qs) or Trust Score drop >= 15
    const latestAttempts = getNormalizedAttempts(latest);
    const timed = latestAttempts.filter((a) => a.timeSpentMs > 0);
    const rushedCount = timed.filter((a) => a.timeSpentMs < 5000).length;
    const rushedRatio = safeDiv(rushedCount, timed.length, 0);

    const trustHistory = sorted
      .map((s) => s.integrityAudit?.trustScore)
      .filter((t): t is number => typeof t === "number");
    const trustDropped =
      trustHistory.length >= 2 &&
      trustHistory[trustHistory.length - 2] -
        trustHistory[trustHistory.length - 1] >=
        15;

    if ((timed.length >= 3 && rushedRatio >= 0.4) || trustDropped) {
      riskScore += 20;
      reasons.push(
        trustDropped
          ? "Sudden Trust Score drop on latest exam"
          : `${Math.round(rushedRatio * 100)}% of questions rushed (<5s)`
      );
    }

    // Signal 4: Inactivity > 14 days while cohort active recently (latest exam within 21d)
    const lastActiveMs = Date.parse(latest.submittedAt);
    const daysSinceLastAttempt = !Number.isNaN(lastActiveMs)
      ? Math.max(0, Math.floor((nowMs - lastActiveMs) / 86_400_000))
      : null;
    const latestCohortExamMs =
      cohortExams.length > 0
        ? Date.parse(cohortExams[cohortExams.length - 1].createdAt)
        : lastActiveMs;
    const cohortRecentlyActive =
      !Number.isNaN(latestCohortExamMs) &&
      nowMs - latestCohortExamMs <= 21 * 86_400_000;

    if (
      daysSinceLastAttempt !== null &&
      daysSinceLastAttempt > 14 &&
      cohortRecentlyActive
    ) {
      riskScore += 15;
      reasons.push(`Inactive for ${daysSinceLastAttempt} days`);
    }

    const cappedScore = Math.min(100, riskScore);
    const riskBand: DropoutRiskBand =
      cappedScore >= 60 ? "HIGH_RISK" : cappedScore >= 35 ? "WATCH" : "HEALTHY";

    dropoutRisks.push({
      registerNumber: reg,
      studentName: latest.name,
      phone: latest.phone || "",
      maskedPhone: latest.maskedPhone || "—",
      batchId,
      batchName:
        batchId === "Unassigned"
          ? "Unassigned Batch"
          : batchMap.get(batchId)?.name || batchId,
      branchName:
        branchId === "Unassigned"
          ? "Unassigned Branch"
          : branchNameMap.get(branchId) || branchId,
      courseId,
      riskScore: cappedScore,
      riskBand,
      reasons,
      trendPcts,
      latestScorePct: trendPcts[trendPcts.length - 1] ?? null,
      missedConsecutiveTests,
      daysSinceLastAttempt,
      lastActiveIso: latest.submittedAt,
    });
  }

  dropoutRisks.sort((a, b) => b.riskScore - a.riskScore);

  const highRiskCount = dropoutRisks.filter(
    (d) => d.riskBand === "HIGH_RISK"
  ).length;
  const watchCount = dropoutRisks.filter((d) => d.riskBand === "WATCH").length;

  const avgVelocityDeltaPct =
    batchVelocity.length > 0
      ? round2(
          batchVelocity.reduce((acc, r) => acc + r.velocityDeltaPct, 0) /
            batchVelocity.length
        )
      : 0;

  const avgParticipationRatePct =
    batchVelocity.length > 0
      ? round2(
          batchVelocity.reduce((acc, r) => acc + r.participationRatePct, 0) /
            batchVelocity.length
        )
      : 0;

  const allTrust = scopedSubs
    .map((s) => s.integrityAudit?.trustScore)
    .filter((t): t is number => typeof t === "number");
  const avgTrustScore =
    allTrust.length > 0
      ? round2(allTrust.reduce((a, b) => a + b, 0) / allTrust.length)
      : null;

  return {
    window,
    courseFilter,
    activeStudentsCount: subsByStudent.size,
    totalSubmissionsCount: scopedSubs.length,
    avgVelocityDeltaPct,
    highRiskCount,
    watchCount,
    avgParticipationRatePct,
    avgTrustScore,
    branchVelocity,
    batchVelocity,
    facultyVelocity,
    dropoutRisks,
  };
}
