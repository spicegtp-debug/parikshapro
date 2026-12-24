import { NextRequest, NextResponse } from "next/server";
import { getDueMicroQuizQueue } from "@/lib/adaptive-engine";
import {
  loadStudentReviewCards,
  loadStudentTopicMastery,
  normalizeStudentKey,
} from "@/lib/adaptive-store";

export async function GET(request: NextRequest) {
  const studentId = request.nextUrl.searchParams.get("studentId")?.trim() || "GUEST_STUDENT";
  const limitRaw = Number(request.nextUrl.searchParams.get("limit") || "10");
  const limit = Math.max(1, Math.min(30, Number.isFinite(limitRaw) ? limitRaw : 10));

  const studentKey = normalizeStudentKey(studentId);
  const [cards, masteryMap] = await Promise.all([
    loadStudentReviewCards(studentKey),
    loadStudentTopicMastery(studentKey),
  ]);

  const dueQueue = getDueMicroQuizQueue(cards, new Date(), limit);

  return NextResponse.json({
    studentKey,
    totalCards: cards.length,
    dueCount: dueQueue.length,
    dueQueue,
    allCards: cards,
    masteryList: Object.values(masteryMap).sort((a, b) => a.mastery - b.mastery),
  });
}
