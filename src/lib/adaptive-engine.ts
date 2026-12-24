import { CbtQuestionType } from "@/types/schema";

export type AdaptiveDifficultyTag = "easy" | "medium" | "hard";

export interface AdaptiveItem {
  id: string;
  topicId: string;
  topicName?: string;
  cbtType?: CbtQuestionType;
  difficultyB: number; // -3 .. +3
  discriminationA: number; // 0.4 .. 2.5
  eloRating?: number;
  exposureCount?: number;
}

export interface AdaptiveResponseRecord {
  itemId: string;
  topicId: string;
  difficultyB: number;
  discriminationA: number;
  isCorrect: boolean;
}

export interface ThetaEstimateResult {
  theta: number;
  standardError: number;
  percentile: number;
}

export function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function round3(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 1000) / 1000;
}

/**
 * Seeds IRT 2PL (a, b) from Sprint 2 psychometrics p-value (0..100 or 0..1) and
 * Discrimination D (-1..+1), or falls back cleanly to difficulty tags.
 */
export function seedAdaptiveItemFromPsychometrics(params: {
  id: string;
  topicId: string;
  topicName?: string;
  cbtType?: CbtQuestionType;
  difficultyP?: number;
  discriminationD?: number;
  difficultyTag?: AdaptiveDifficultyTag;
  exposureCount?: number;
}): AdaptiveItem {
  let difficultyB = 0;
  let discriminationA = 1.0;

  if (typeof params.difficultyP === "number" && Number.isFinite(params.difficultyP)) {
    const pRatio =
      params.difficultyP > 1 ? params.difficultyP / 100 : params.difficultyP;
    const clampedP = clampNum(pRatio, 0.05, 0.95);
    // Logit transform: harder items (low p) => positive b; easier items (high p) => negative b
    difficultyB = round3(clampNum(-Math.log(clampedP / (1 - clampedP)), -2.8, 2.8));
  } else if (params.difficultyTag === "easy") {
    difficultyB = -1.0;
  } else if (params.difficultyTag === "hard") {
    difficultyB = 1.2;
  }

  if (
    typeof params.discriminationD === "number" &&
    Number.isFinite(params.discriminationD)
  ) {
    discriminationA = round3(clampNum(0.8 + params.discriminationD * 1.6, 0.4, 2.5));
  }

  return {
    id: params.id,
    topicId: params.topicId,
    topicName: params.topicName,
    cbtType: params.cbtType,
    difficultyB,
    discriminationA,
    eloRating: Math.round(1500 + difficultyB * 150),
    exposureCount: params.exposureCount || 0,
  };
}

/** 2-Parameter Logistic (2PL) probability P(correct | theta, a, b). */
export function probability2PL(theta: number, a: number, b: number): number {
  const safeA = clampNum(a, 0.25, 4.0);
  const safeB = clampNum(b, -4.0, 4.0);
  const safeTheta = clampNum(theta, -4.5, 4.5);
  const exponent = clampNum(-safeA * (safeTheta - safeB), -25, 25);
  return 1 / (1 + Math.exp(exponent));
}

/** Item Fisher Information I(theta) = a^2 * P * (1 - P). */
export function fisherInformation2PL(
  theta: number,
  a: number,
  b: number
): number {
  const safeA = clampNum(a, 0.25, 4.0);
  const p = probability2PL(theta, safeA, b);
  return safeA * safeA * p * (1 - p);
}

/** Standard normal CDF approximation (Abramowitz & Stegun 7.1.26). */
export function normalCdf(z: number): number {
  const x = clampNum(z, -6, 6);
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * absX);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t -
      0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-absX * absX));
  return clampNum(0.5 * (1 + sign * y), 0, 1);
}

const EAP_GRID = Array.from({ length: 29 }, (_, idx) => -3.5 + idx * 0.25);

/**
 * Bayesian Expected A Posteriori (EAP) ability estimate over fixed 29-point
 * quadrature [-3.5 .. +3.5] with N(0, 1) prior — immune to early all-correct/all-wrong divergence.
 */
export function updateThetaEAP(
  history: AdaptiveResponseRecord[],
  priorMean = 0,
  priorSd = 1
): ThetaEstimateResult {
  const safePriorSd = Math.max(0.25, priorSd);
  const logPosts = EAP_GRID.map((theta) => {
    let lp = -0.5 * Math.pow((theta - priorMean) / safePriorSd, 2);
    for (const r of history) {
      const p = clampNum(
        probability2PL(theta, r.discriminationA, r.difficultyB),
        1e-9,
        1 - 1e-9
      );
      lp += r.isCorrect ? Math.log(p) : Math.log(1 - p);
    }
    return lp;
  });

  const maxLog = Math.max(...logPosts);
  const weights = logPosts.map((lp) => Math.exp(lp - maxLog));
  const totalW = weights.reduce((acc, w) => acc + w, 0) || 1;
  const normW = weights.map((w) => w / totalW);

  const theta = EAP_GRID.reduce((acc, t, idx) => acc + t * normW[idx], 0);
  const variance = EAP_GRID.reduce(
    (acc, t, idx) => acc + Math.pow(t - theta, 2) * normW[idx],
    0
  );
  const standardError = Math.sqrt(Math.max(0.01, variance));

  return {
    theta: round3(clampNum(theta, -3.5, 3.5)),
    standardError: round3(standardError),
    percentile: Math.round(normalCdf(theta) * 100),
  };
}

/** Lightweight companion Elo update for gamified ability progress. */
export function updateElo(
  studentElo: number,
  itemElo: number,
  isCorrect: boolean,
  attemptCount: number
): { newStudentElo: number; newItemElo: number } {
  const k = Math.max(16, 40 / (1 + 0.08 * Math.max(0, attemptCount)));
  const expected = 1 / (1 + Math.pow(10, (itemElo - studentElo) / 400));
  const actual = isCorrect ? 1 : 0;
  return {
    newStudentElo: Math.round(studentElo + k * (actual - expected)),
    newItemElo: Math.round(itemElo + k * 0.4 * (expected - actual)),
  };
}

/**
 * Selects the next unasked item maximizing Fisher Information at current `theta`,
 * tempered by topic diversity and exposure control.
 */
export function selectNextAdaptiveItem<T extends AdaptiveItem>({
  theta,
  items,
  askedIds,
  topicCounts = {},
}: {
  theta: number;
  items: T[];
  askedIds: Set<string>;
  topicCounts?: Record<string, number>;
}): T | null {
  let bestItem: T | null = null;
  let bestScore = -1;

  for (const item of items) {
    if (askedIds.has(item.id)) continue;
    const info = fisherInformation2PL(
      theta,
      item.discriminationA,
      item.difficultyB
    );
    const topicPenalty = 1 / (1 + 0.35 * (topicCounts[item.topicId] || 0));
    const exposurePenalty = 1 / (1 + 0.05 * (item.exposureCount || 0));
    const score = info * topicPenalty * exposurePenalty;
    if (score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  return bestItem;
}

export function shouldStopCatSession(params: {
  askedCount: number;
  minQuestions?: number;
  maxQuestions?: number;
  standardError: number;
  targetSE?: number;
}): boolean {
  const minQ = params.minQuestions ?? 5;
  const maxQ = params.maxQuestions ?? 15;
  const targetSE = params.targetSE ?? 0.35;
  if (params.askedCount >= maxQ) return true;
  if (params.askedCount >= minQ && params.standardError <= targetSE) return true;
  return false;
}

// ---------- Bayesian Knowledge Tracing (BKT) ----------

export type MasteryBand = "WEAK" | "DEVELOPING" | "MASTERED";

export interface BktParams {
  pInit?: number;
  pLearn?: number;
  pGuess?: number;
  pSlip?: number;
}

export function defaultBktParamsForType(cbtType?: CbtQuestionType): Required<BktParams> {
  const pGuess =
    cbtType === "NUMERICAL_VALUE" ? 0.05 : cbtType === "MSQ" ? 0.1 : 0.2;
  return {
    pInit: 0.25,
    pLearn: 0.15,
    pGuess,
    pSlip: 0.1,
  };
}

export function getMasteryBand(pMastery: number): MasteryBand {
  if (pMastery >= 0.8) return "MASTERED";
  if (pMastery >= 0.5) return "DEVELOPING";
  return "WEAK";
}

export function updateBKT(
  currentMastery: number,
  isCorrect: boolean,
  params?: BktParams
): {
  posteriorBeforeTransition: number;
  nextMastery: number;
  band: MasteryBand;
} {
  const pL = clampNum(currentMastery, 0.001, 0.999);
  const pLearn = clampNum(params?.pLearn ?? 0.15, 0.01, 0.9);
  const pGuess = clampNum(params?.pGuess ?? 0.2, 0.01, 0.49);
  const pSlip = clampNum(params?.pSlip ?? 0.1, 0.01, 0.49);

  let posterior: number;
  if (isCorrect) {
    const num = pL * (1 - pSlip);
    const den = num + (1 - pL) * pGuess;
    posterior = den > 0 ? num / den : pL;
  } else {
    const num = pL * pSlip;
    const den = num + (1 - pL) * (1 - pGuess);
    posterior = den > 0 ? num / den : pL;
  }

  const nextMastery = round3(
    clampNum(posterior + (1 - posterior) * pLearn, 0, 1)
  );
  return {
    posteriorBeforeTransition: round3(posterior),
    nextMastery,
    band: getMasteryBand(nextMastery),
  };
}

// ---------- FSRS-5 Spaced-Repetition Forgetting Curve ----------

export const FSRS5_WEIGHTS = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575,
  0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655,
  0.6621,
] as const;

export type FsrsRating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy

export interface FsrsCardState {
  itemId: string;
  paperId?: string;
  topicId: string;
  topicName?: string;
  questionPreview?: string;
  stability: number; // days S
  difficulty: number; // D in [1..10]
  reps: number;
  lapses: number;
  lastReviewAt: string; // ISO
  dueAt: string; // ISO
}

const MS_PER_DAY = 86_400_000;
const FSRS_FACTOR = 19 / 81;
const FSRS_DECAY = -0.5;

export function retrievabilityFsrs5(
  elapsedDays: number,
  stability: number
): number {
  const safeS = Math.max(0.05, stability);
  const safeT = Math.max(0, elapsedDays);
  return clampNum(Math.pow(1 + (FSRS_FACTOR * safeT) / safeS, FSRS_DECAY), 0, 1);
}

export function nextIntervalFsrs5(
  stability: number,
  desiredRetention = 0.9,
  maxIntervalDays = 365
): number {
  const r = clampNum(desiredRetention, 0.7, 0.99);
  const safeS = Math.max(0.1, stability);
  const rawDays = (safeS / FSRS_FACTOR) * (Math.pow(r, 1 / FSRS_DECAY) - 1);
  return Math.min(maxIntervalDays, Math.max(1, Math.round(rawDays)));
}

export function initDifficultyFsrs5(grade: FsrsRating): number {
  const w = FSRS5_WEIGHTS;
  return round3(clampNum(w[4] - Math.exp(w[5] * (grade - 1)) + 1, 1, 10));
}

export function scheduleFsrs5(
  card: FsrsCardState,
  grade: FsrsRating,
  now = new Date(),
  desiredRetention = 0.9,
  maxIntervalDays = 365
): {
  nextCard: FsrsCardState;
  intervalDays: number;
  retrievabilityAtReview: number;
} {
  const w = FSRS5_WEIGHTS;
  const nowMs = now.getTime();
  const lastMs = Date.parse(card.lastReviewAt || "");
  const elapsedDays =
    Number.isNaN(lastMs) || card.reps === 0
      ? 0
      : Math.max(0, (nowMs - lastMs) / MS_PER_DAY);

  let nextS: number;
  let nextD: number;
  const nextReps = card.reps + 1;
  let nextLapses = card.lapses;
  let rAtReview = 1;

  if (card.reps === 0 || card.stability <= 0) {
    // First-ever review
    nextS = Math.max(0.1, w[grade - 1]);
    nextD = initDifficultyFsrs5(grade);
    if (grade === 1) nextLapses += 1;
  } else if (elapsedDays < 1) {
    // Same-day review stability adjustment (w17, w18)
    rAtReview = retrievabilityFsrs5(elapsedDays, card.stability);
    nextS = Math.max(
      0.1,
      card.stability * Math.exp(w[17] * (grade - 3 + w[18]))
    );
    const d0Easy = initDifficultyFsrs5(4);
    const deltaD = -w[6] * (grade - 3);
    const dPrime = card.difficulty + deltaD * ((10 - card.difficulty) / 9);
    nextD = clampNum(w[7] * d0Easy + (1 - w[7]) * dPrime, 1, 10);
    if (grade === 1) nextLapses += 1;
  } else {
    rAtReview = retrievabilityFsrs5(elapsedDays, card.stability);
    const d0Easy = initDifficultyFsrs5(4);
    const deltaD = -w[6] * (grade - 3);
    const dPrime = card.difficulty + deltaD * ((10 - card.difficulty) / 9);
    nextD = clampNum(w[7] * d0Easy + (1 - w[7]) * dPrime, 1, 10);

    if (grade === 1) {
      // Lapse / Forget formula
      nextLapses += 1;
      const forgetS =
        w[11] *
        Math.pow(nextD, -w[12]) *
        (Math.pow(card.stability + 1, w[13]) - 1) *
        Math.exp(w[14] * (1 - rAtReview));
      nextS = Math.max(0.1, Math.min(card.stability, forgetS));
    } else {
      // Recall formula
      const hardPenalty = grade === 2 ? w[15] : 1;
      const easyBonus = grade === 4 ? w[16] : 1;
      const recallMultiplier =
        Math.exp(w[8]) *
          (11 - nextD) *
          Math.pow(card.stability, -w[9]) *
          (Math.exp(w[10] * (1 - rAtReview)) - 1) *
          hardPenalty *
          easyBonus +
        1;
      nextS = Math.max(0.1, card.stability * recallMultiplier);
    }
  }

  nextS = round3(nextS);
  nextD = round3(nextD);

  const intervalDays =
    grade === 1 && card.reps > 0
      ? 1
      : nextIntervalFsrs5(nextS, desiredRetention, maxIntervalDays);

  const dueAt = new Date(nowMs + intervalDays * MS_PER_DAY).toISOString();

  return {
    nextCard: {
      ...card,
      stability: nextS,
      difficulty: nextD,
      reps: nextReps,
      lapses: nextLapses,
      lastReviewAt: now.toISOString(),
      dueAt,
    },
    intervalDays,
    retrievabilityAtReview: round3(rAtReview),
  };
}

export interface DueMicroQuizCard {
  card: FsrsCardState;
  retrievability: number;
  overdueDays: number;
}

/**
 * Returns due/overdue cards sorted by lowest current retrievability (most urgent recall) first.
 */
export function getDueMicroQuizQueue(
  cards: FsrsCardState[],
  now = new Date(),
  limit = 10
): DueMicroQuizCard[] {
  const nowMs = now.getTime();
  const dueList: DueMicroQuizCard[] = [];

  for (const card of cards) {
    const dueMs = Date.parse(card.dueAt || "");
    if (!Number.isNaN(dueMs) && dueMs > nowMs) {
      continue;
    }
    const lastMs = Date.parse(card.lastReviewAt || "");
    const elapsedDays = Number.isNaN(lastMs)
      ? 0
      : Math.max(0, (nowMs - lastMs) / MS_PER_DAY);
    const retrievability =
      card.reps === 0 || card.stability <= 0
        ? 0
        : retrievabilityFsrs5(elapsedDays, card.stability);
    const overdueDays = Number.isNaN(dueMs)
      ? 0
      : round3(Math.max(0, (nowMs - dueMs) / MS_PER_DAY));

    dueList.push({ card, retrievability, overdueDays });
  }

  dueList.sort((a, b) => {
    if (a.retrievability !== b.retrievability) {
      return a.retrievability - b.retrievability;
    }
    return b.overdueDays - a.overdueDays;
  });

  return dueList.slice(0, Math.max(1, limit));
}
