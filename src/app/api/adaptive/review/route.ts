import { NextRequest, NextResponse } from "next/server";
import {
  FsrsCardState,
  FsrsRating,
  scheduleFsrs5,
  updateBKT,
} from "@/lib/adaptive-engine";
import {
  getStudentReviewCard,
  loadStudentTopicMastery,
  normalizeStudentKey,
  saveStudentReviewCard,
  saveStudentTopicMastery,
} from "@/lib/adaptive-store";

interface ReviewPostBody {
  studentId?: string;
  itemId?: string;
  paperId?: string;
  topicId?: string;
  topicName?: string;
  questionPreview?: string;
  grade?: FsrsRating;
}

export async function POST(request: NextRequest) {
  let body: ReviewPostBody;
  try {
    body = (await request.json()) as ReviewPostBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid FSRS review payload." },
      { status: 400 }
    );
  }

  const itemId = (body.itemId || "").trim();
  const grade = body.grade;
  if (!itemId || ![1, 2, 3, 4].includes(Number(grade))) {
    return NextResponse.json(
      {
        error: "MISSING_FIELDS",
        message: "itemId and grade (1=Again, 2=Hard, 3=Good, 4=Easy) are required.",
      },
      { status: 400 }
    );
  }

  const studentKey = normalizeStudentKey(body.studentId || "GUEST_STUDENT");
  const existing = await getStudentReviewCard(studentKey, itemId);

  const now = new Date();
  const baseCard: FsrsCardState = existing || {
    itemId,
    paperId: body.paperId,
    topicId: body.topicId || "general",
    topicName: body.topicName || body.topicId || "General",
    questionPreview: body.questionPreview || "Concept Review Card",
    stability: 0,
    difficulty: 5,
    reps: 0,
    lapses: 0,
    lastReviewAt: now.toISOString(),
    dueAt: now.toISOString(),
  };

  const result = scheduleFsrs5(baseCard, grade as FsrsRating, now);
  await saveStudentReviewCard(studentKey, result.nextCard);

  // Sync review success/lapse back to topic BKT mastery
  const topicId = result.nextCard.topicId;
  const masteryMap = await loadStudentTopicMastery(studentKey);
  const prevTopic = masteryMap[topicId];
  const isSuccess = Number(grade) >= 3;
  const bkt = updateBKT(prevTopic?.mastery ?? 0.25, isSuccess);
  const updatedMastery = {
    studentKey,
    topicId,
    topicName: result.nextCard.topicName || topicId,
    mastery: bkt.nextMastery,
    band: bkt.band,
    attempts: (prevTopic?.attempts || 0) + 1,
    correctCount: (prevTopic?.correctCount || 0) + (isSuccess ? 1 : 0),
    updatedAt: now.toISOString(),
  };
  await saveStudentTopicMastery(studentKey, updatedMastery);

  return NextResponse.json({
    ok: true,
    nextCard: result.nextCard,
    intervalDays: result.intervalDays,
    retrievabilityAtReview: result.retrievabilityAtReview,
    masteryUpdate: updatedMastery,
  });
}
