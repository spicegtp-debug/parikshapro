import { NextRequest, NextResponse } from "next/server";
import {
  AdaptiveItem,
  AdaptiveResponseRecord,
  defaultBktParamsForType,
  selectNextAdaptiveItem,
  seedAdaptiveItemFromPsychometrics,
  shouldStopCatSession,
  updateBKT,
  updateElo,
  updateThetaEAP,
} from "@/lib/adaptive-engine";
import {
  loadStudentReviewCards,
  loadStudentTopicMastery,
  newAdaptiveSessionId,
  normalizeStudentKey,
  saveStudentReviewCard,
  saveStudentTopicMastery,
} from "@/lib/adaptive-store";
import { computeExamPsychometrics } from "@/lib/psychometrics";
import { DEFAULT_SAMPLE_PAPER, SAMPLE_SCERT_SSLC_ML_PAPER } from "@/lib/sample-data";
import {
  gradeSingleQuestionExact,
  numberToRational,
  StudentAnswerValue,
} from "@/lib/scoring-engine";
import { signServerEnvelope, verifyServerEnvelope } from "@/lib/server-crypto";
import {
  loadExamAuthoritativeOnServer,
  loadSubmissionsForPaperOnServer,
  registerServerLocalPaper,
} from "@/lib/server-paper-store";
import { assertFeatureEnabled } from "@/lib/usage-quota-store";
import { Institute, Paper, PublicQuizQuestion } from "@/types/schema";

interface SessionPoolEntry extends AdaptiveItem {
  paperId: string;
  question: PublicQuizQuestion;
}

interface CatEnvelopeClaims {
  sessionId: string;
  studentKey: string;
  targetCount: number;
  minQuestions: number;
  paperIds: string[];
  theta: number;
  standardError: number;
  percentile: number;
  studentElo: number;
  askedIds: string[];
  topicCounts: Record<string, number>;
  history: AdaptiveResponseRecord[];
}

interface AdaptiveSessionRequest {
  action?: "start" | "answer";
  instituteId?: string;
  institute?: Institute;
  studentId?: string;
  courseId?: string;
  questionCount?: number;
  localPapers?: Paper[];
  sessionId?: string;
  sessionEnvelope?: string;
  paperId?: string;
  questionId?: string;
  answer?: StudentAnswerValue;
}

function deriveTopicForQuestion(
  q: PublicQuizQuestion,
  paper: { courseName?: string; pattern: string; title: string },
  idx: number
): { topicId: string; topicName: string } {
  if (q.sectionId && q.sectionId.trim()) {
    return {
      topicId: q.sectionId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_"),
      topicName: q.sectionId.trim(),
    };
  }
  const baseLabel = paper.courseName || paper.pattern || "General";
  const bucket = (idx % 3) + 1;
  const slug = `${baseLabel}_unit_${bucket}`
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_");
  return {
    topicId: slug,
    topicName: `${baseLabel} • Unit ${bucket}`,
  };
}

async function buildPoolFromPaperIds(
  paperIds: string[]
): Promise<SessionPoolEntry[]> {
  const uniqueIds = Array.from(new Set(paperIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    registerServerLocalPaper(DEFAULT_SAMPLE_PAPER);
    registerServerLocalPaper(SAMPLE_SCERT_SSLC_ML_PAPER);
    uniqueIds.push(DEFAULT_SAMPLE_PAPER.id, SAMPLE_SCERT_SSLC_ML_PAPER.id);
  }

  const pool: SessionPoolEntry[] = [];
  for (const pid of uniqueIds) {
    const exam = await loadExamAuthoritativeOnServer(pid);
    if (!exam || exam.isPublished === false) continue;

    // Seed IRT (a, b) from Sprint 2 Psychometrics when >= 5 submissions exist
    const subs = await loadSubmissionsForPaperOnServer(pid).catch(() => []);
    const itemStatsById = new Map<string, { p: number; d: number }>();
    if (subs.length >= 5) {
      const report = computeExamPsychometrics({
        paperId: pid,
        submissions: subs,
        answerKeys: exam.answerKeys,
        questions: exam.publicQuestions.map((q) => ({
          id: q.id,
          question: q.question,
          cbtType: q.cbtType,
          sectionId: q.sectionId,
        })),
      });
      for (const item of report.items) {
        itemStatsById.set(item.questionId, {
          p: item.difficultyIndex,
          d: item.discriminationIndex,
        });
      }
    }

    const tags: Array<"easy" | "medium" | "hard"> = ["easy", "medium", "hard"];
    exam.publicQuestions.forEach((q, idx) => {
      if ((q.questionType || "mcq") !== "mcq" && q.cbtType !== "NUMERICAL_VALUE" && q.cbtType !== "MSQ") {
        return;
      }
      const { topicId, topicName } = deriveTopicForQuestion(q, exam, idx);
      const stat = itemStatsById.get(q.id);
      const seeded = seedAdaptiveItemFromPsychometrics({
        id: `${pid}::${q.id}`,
        topicId,
        topicName,
        cbtType: q.cbtType,
        difficultyP: stat?.p,
        discriminationD: stat?.d,
        difficultyTag: tags[idx % 3],
      });
      pool.push({
        ...seeded,
        paperId: pid,
        question: q,
      });
    });
  }

  return pool;
}

export async function POST(request: NextRequest) {
  let body: AdaptiveSessionRequest;
  try {
    body = (await request.json()) as AdaptiveSessionRequest;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid adaptive session request." },
      { status: 400 }
    );
  }

  if (Array.isArray(body.localPapers)) {
    for (const p of body.localPapers.slice(0, 20)) {
      if (p?.id && Array.isArray(p.questions) && p.questions.length > 0) {
        registerServerLocalPaper(p);
      }
    }
  }

  const action = body.action || "start";
  const studentKey = normalizeStudentKey(body.studentId || "GUEST_STUDENT");

  const resolvedInstId = body.instituteId || body.institute?.id;
  if (resolvedInstId || body.institute) {
    const gate = await assertFeatureEnabled(
      resolvedInstId,
      "adaptivePractice",
      body.institute
    );
    if (!gate.ok) {
      return NextResponse.json(
        {
          error: gate.error,
          feature: "adaptivePractice",
          upgradeHint: gate.upgradeHint,
          message: gate.message,
        },
        { status: gate.status }
      );
    }
  }

  if (action === "start") {
    const candidatePapers = (body.localPapers || [])
      .filter((p) => {
        if (p.isPublished === false) return false;
        if (!body.courseId || body.courseId === "all") return true;
        return (
          p.courseId === body.courseId ||
          (p.courseName || "").toLowerCase().includes(body.courseId.toLowerCase()) ||
          p.pattern.toLowerCase().includes(body.courseId.toLowerCase())
        );
      })
      .map((p) => p.id);

    const pool = await buildPoolFromPaperIds(candidatePapers);
    if (pool.length === 0) {
      return NextResponse.json(
        {
          error: "NO_ITEMS",
          message: "No objective questions available for Adaptive CAT in this course.",
        },
        { status: 404 }
      );
    }

    const targetCount = Math.max(5, Math.min(15, Number(body.questionCount || 10), pool.length));
    const minQuestions = Math.min(5, targetCount);
    const sessionId = newAdaptiveSessionId();
    const initialTheta = 0;

    const firstItem = selectNextAdaptiveItem({
      theta: initialTheta,
      items: pool,
      askedIds: new Set(),
      topicCounts: {},
    });

    if (!firstItem) {
      return NextResponse.json(
        { error: "NO_ITEMS", message: "Unable to select initial adaptive item." },
        { status: 404 }
      );
    }

    const claims: CatEnvelopeClaims = {
      sessionId,
      studentKey,
      targetCount,
      minQuestions,
      paperIds: Array.from(new Set(pool.map((p) => p.paperId))),
      theta: initialTheta,
      standardError: 1.0,
      percentile: 50,
      studentElo: 1500,
      askedIds: [firstItem.id],
      topicCounts: { [firstItem.topicId]: 1 },
      history: [],
    };

    const masteryMap = await loadStudentTopicMastery(studentKey);

    return NextResponse.json({
      sessionId,
      sessionEnvelope: signServerEnvelope(claims),
      theta: claims.theta,
      standardError: claims.standardError,
      percentile: claims.percentile,
      studentElo: claims.studentElo,
      askedCount: 0,
      targetCount,
      finished: false,
      masteryMap,
      nextQuestion: {
        paperId: firstItem.paperId,
        topicId: firstItem.topicId,
        topicName: firstItem.topicName || firstItem.topicId,
        difficultyB: firstItem.difficultyB,
        discriminationA: firstItem.discriminationA,
        question: firstItem.question,
      },
    });
  }

  // action === "answer"
  const claims = verifyServerEnvelope<CatEnvelopeClaims>(body.sessionEnvelope);
  if (!claims || claims.sessionId !== body.sessionId) {
    return NextResponse.json(
      { error: "INVALID_SESSION", message: "Adaptive CAT session token invalid or expired." },
      { status: 400 }
    );
  }

  const paperId = (body.paperId || "").trim();
  const questionId = (body.questionId || "").trim();
  if (!paperId || !questionId) {
    return NextResponse.json(
      { error: "MISSING_QUESTION", message: "paperId and questionId are required." },
      { status: 400 }
    );
  }

  const exam = await loadExamAuthoritativeOnServer(paperId);
  if (!exam) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "Question paper not found." },
      { status: 404 }
    );
  }

  const qIdx = exam.publicQuestions.findIndex((q) => q.id === questionId);
  const pubQ = qIdx >= 0 ? exam.publicQuestions[qIdx] : undefined;
  const keyInfo = exam.answerKeys[questionId];
  if (!pubQ || !keyInfo) {
    return NextResponse.json(
      { error: "QUESTION_NOT_FOUND", message: "Question answer key not found." },
      { status: 404 }
    );
  }

  const negRat = numberToRational(exam.negativeMark || 0);
  const outcome = gradeSingleQuestionExact(
    {
      id: pubQ.id,
      cbtType: keyInfo.cbtType || pubQ.cbtType || "MCQ",
      sectionId: pubQ.sectionId || keyInfo.sectionId,
      marksPerCorrect: keyInfo.marks || exam.positiveMark || 1,
      penaltyNum: keyInfo.penaltyNum ?? negRat.num,
      penaltyDen: keyInfo.penaltyDen ?? negRat.den,
      msqScoring: keyInfo.msqScoring,
      correctOption: keyInfo.correctAnswer,
      correctOptions: keyInfo.correctOptions,
      numericalAnswer: keyInfo.numericalAnswer,
    },
    body.answer
  );

  const isCorrect = outcome.status === "correct";
  const pool = await buildPoolFromPaperIds(claims.paperIds);
  const itemCompositeId = `${paperId}::${questionId}`;
  const poolEntry = pool.find((p) => p.id === itemCompositeId);
  const { topicId, topicName } = poolEntry
    ? { topicId: poolEntry.topicId, topicName: poolEntry.topicName || poolEntry.topicId }
    : deriveTopicForQuestion(pubQ, exam, Math.max(0, qIdx));

  const difficultyB = poolEntry?.difficultyB ?? 0;
  const discriminationA = poolEntry?.discriminationA ?? 1.0;

  const nextHistory: AdaptiveResponseRecord[] = [
    ...claims.history,
    {
      itemId: itemCompositeId,
      topicId,
      difficultyB,
      discriminationA,
      isCorrect,
    },
  ];

  const thetaEst = updateThetaEAP(nextHistory);
  const eloRes = updateElo(
    claims.studentElo,
    poolEntry?.eloRating ?? 1500,
    isCorrect,
    nextHistory.length
  );

  // Update BKT topic mastery in Firestore
  const masteryMap = await loadStudentTopicMastery(claims.studentKey);
  const prevTopic = masteryMap[topicId];
  const bktParams = defaultBktParamsForType(keyInfo.cbtType || pubQ.cbtType);
  const bktNext = updateBKT(
    prevTopic?.mastery ?? bktParams.pInit,
    isCorrect,
    bktParams
  );
  const updatedTopicRecord = {
    studentKey: claims.studentKey,
    topicId,
    topicName,
    mastery: bktNext.nextMastery,
    band: bktNext.band,
    attempts: (prevTopic?.attempts || 0) + 1,
    correctCount: (prevTopic?.correctCount || 0) + (isCorrect ? 1 : 0),
    updatedAt: new Date().toISOString(),
  };
  masteryMap[topicId] = updatedTopicRecord;
  await saveStudentTopicMastery(claims.studentKey, updatedTopicRecord);

  // Auto-enqueue wrong questions into FSRS-5 forgetting-curve Micro-Quiz vault
  if (!isCorrect) {
    const existingCards = await loadStudentReviewCards(claims.studentKey);
    if (!existingCards.some((c) => c.itemId === itemCompositeId)) {
      const nowIso = new Date().toISOString();
      await saveStudentReviewCard(claims.studentKey, {
        itemId: itemCompositeId,
        paperId,
        topicId,
        topicName,
        questionPreview: pubQ.question.slice(0, 220),
        stability: 0.4,
        difficulty: 6.5,
        reps: 0,
        lapses: 1,
        lastReviewAt: nowIso,
        dueAt: nowIso,
      });
    }
  }

  const askedSet = new Set(claims.askedIds);
  askedSet.add(itemCompositeId);

  const stopNow = shouldStopCatSession({
    askedCount: nextHistory.length,
    minQuestions: claims.minQuestions,
    maxQuestions: claims.targetCount,
    standardError: thetaEst.standardError,
    targetSE: 0.35,
  });

  const nextItem = stopNow
    ? null
    : selectNextAdaptiveItem({
        theta: thetaEst.theta,
        items: pool,
        askedIds: askedSet,
        topicCounts: claims.topicCounts,
      });

  const finished = stopNow || !nextItem;
  const nextTopicCounts = { ...claims.topicCounts };
  if (nextItem) {
    askedSet.add(nextItem.id);
    nextTopicCounts[nextItem.topicId] = (nextTopicCounts[nextItem.topicId] || 0) + 1;
  }

  const nextClaims: CatEnvelopeClaims = {
    ...claims,
    theta: thetaEst.theta,
    standardError: thetaEst.standardError,
    percentile: thetaEst.percentile,
    studentElo: eloRes.newStudentElo,
    askedIds: Array.from(askedSet),
    topicCounts: nextTopicCounts,
    history: nextHistory,
  };

  const correctDisplayOption =
    keyInfo.cbtType === "NUMERICAL_VALUE"
      ? String(keyInfo.numericalAnswer?.value ?? keyInfo.correctAnswer)
      : keyInfo.cbtType === "MSQ" && keyInfo.correctOptions?.length
      ? keyInfo.correctOptions.join(", ")
      : keyInfo.correctAnswer;

  return NextResponse.json({
    sessionId: claims.sessionId,
    sessionEnvelope: signServerEnvelope(nextClaims),
    isCorrect,
    earnedScore: outcome.earnedScore,
    correctDisplayOption,
    explanation: keyInfo.explanation || "",
    newTheta: thetaEst.theta,
    standardError: thetaEst.standardError,
    percentile: thetaEst.percentile,
    studentElo: eloRes.newStudentElo,
    askedCount: nextHistory.length,
    targetCount: claims.targetCount,
    masteryUpdate: updatedTopicRecord,
    masteryMap,
    finished,
    nextQuestion: nextItem
      ? {
          paperId: nextItem.paperId,
          topicId: nextItem.topicId,
          topicName: nextItem.topicName || nextItem.topicId,
          difficultyB: nextItem.difficultyB,
          discriminationA: nextItem.discriminationA,
          question: nextItem.question,
        }
      : null,
    summary: finished
      ? {
          totalAnswered: nextHistory.length,
          correctCount: nextHistory.filter((h) => h.isCorrect).length,
          finalTheta: thetaEst.theta,
          finalStandardError: thetaEst.standardError,
          finalPercentile: thetaEst.percentile,
          finalElo: eloRes.newStudentElo,
        }
      : null,
  });
}
