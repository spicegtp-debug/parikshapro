import { toInstituteTitleCase } from "@/lib/format";
import { Institute, Paper, Submission } from "@/types/schema";

export interface TopicAccuracySummary {
  strongest: string;
  needsPractice: string;
}

export interface RankCardData {
  institute: Institute;
  paper: Paper;
  submission: Submission;
  rank: number;
  totalCandidates: number;
}

function extractTopicPhrases(paper: Paper): [string, string] {
  const raw = (paper.sourceSummary || "").trim();
  const parts = raw
    ? raw
        .split(/[,;|•]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 3)
    : [];

  if (parts.length >= 2) {
    return [parts[0].slice(0, 42), parts[1].slice(0, 42)];
  }
  if (parts.length === 1) {
    return [
      parts[0].slice(0, 42),
      `${paper.courseName || paper.pattern} Application`,
    ];
  }

  // Fallback to scanning question explanations/stems if sourceSummary is empty
  const derivedTopics: string[] = [];
  for (const q of paper.questions.slice(0, 6)) {
    const exp = (q.explanation || "").split(":")[0]?.trim();
    if (exp && exp.length >= 4 && exp.length <= 36 && !derivedTopics.includes(exp)) {
      derivedTopics.push(exp);
    }
    if (derivedTopics.length >= 2) break;
  }
  if (derivedTopics.length >= 2) {
    return [derivedTopics[0], derivedTopics[1]];
  }

  const label = paper.courseName || paper.pattern || "Core Syllabus";
  return [`${label} Core Concepts`, `${label} Statement & Numericals`];
}

export function buildTopicAccuracySummary(
  paper: Paper,
  submission: Submission
): TopicAccuracySummary {
  const [topicOne, topicTwo] = extractTopicPhrases(paper);
  const attempted = submission.correctCount + submission.wrongCount;
  const accuracyPct =
    attempted > 0 ? Math.round((submission.correctCount / attempted) * 100) : 0;
  const scorePct =
    submission.maxScore > 0
      ? Math.max(0, Math.round((submission.score / submission.maxScore) * 100))
      : 0;

  const strongest =
    submission.correctCount > 0
      ? `Strongest: ${topicOne} (${accuracyPct}% attempt accuracy • ${submission.correctCount} right)`
      : `Strongest: Exam completion & baseline check (${scorePct}% overall score)`;

  let needsPractice: string;
  if (submission.wrongCount > 0 && submission.wrongCount >= submission.skippedCount) {
    needsPractice = `Needs Practice: ${topicTwo} (${submission.wrongCount} wrong answers — review key concepts carefully)`;
  } else if (submission.skippedCount > 0) {
    needsPractice = `Needs Practice: Time pacing on ${topicTwo} (${submission.skippedCount} unanswered questions left)`;
  } else {
    needsPractice = `Needs Practice: High-difficulty traps in ${topicTwo} to defend top rank`;
  }

  return { strongest, needsPractice };
}

export function buildRankCardWhatsAppUrl({
  institute,
  paper,
  submission,
  rank,
  totalCandidates,
}: RankCardData): string {
  const instName = toInstituteTitleCase(
    institute.instituteName || "ParikshaPro Academy"
  );
  const examTitle = institute.examTitle || paper.title;
  const summary = buildTopicAccuracySummary(paper, submission);

  const lines = [
    `*${instName}* — Official Rank Card`,
    `Exam: *${examTitle}*`,
    "",
    `Student: *${submission.name}*`,
    `Reg No: *${submission.registerNumber}*`,
    `Rank: *#${rank} of ${totalCandidates}*`,
    `Score: *${submission.score} / ${submission.maxScore}* (${submission.correctCount} Correct | ${submission.wrongCount} Wrong | ${submission.skippedCount} Unanswered)`,
    "",
    summary.strongest,
    summary.needsPractice,
    "",
    `_Powered by ParikshaPro_`,
  ];

  const digits = (submission.phone || "").replace(/\D/g, "");
  const waPhone =
    digits.length === 10
      ? `91${digits}`
      : digits.length >= 11
      ? digits
      : "";

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(lines.join("\n"))}`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src || typeof window === "undefined") {
      resolve(null);
      return;
    }
    const img = new Image();
    if (!src.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2
): number {
  const words = text.split(/\s+/);
  let line = "";
  let lineCount = 0;
  let curY = y;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      lineCount++;
      if (lineCount >= maxLines) return curY + lineHeight;
      line = words[i];
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line && lineCount < maxLines) {
    ctx.fillText(line, x, curY);
  }
  return curY + lineHeight;
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

export async function renderRankCardPng({
  institute,
  paper,
  submission,
  rank,
  totalCandidates,
}: RankCardData): Promise<string> {
  const width = 960;
  const height = 600;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");

  const instName = toInstituteTitleCase(
    institute.instituteName || "Kannur PSC Academy"
  );
  const examTitle = institute.examTitle || paper.title;
  const summary = buildTopicAccuracySummary(paper, submission);
  const attempted = submission.correctCount + submission.wrongCount;
  const accuracyPct =
    attempted > 0 ? Math.round((submission.correctCount / attempted) * 100) : 0;

  // Outer card surface
  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(0, 0, width, height);
  fillRoundRect(ctx, 20, 20, width - 40, height - 40, 14, "#FFFFFF", "#E2E8F0");

  // Header Navy Block
  fillRoundRect(ctx, 20, 20, width - 40, 118, 14, "#0F172A");
  ctx.fillRect(20, 110, width - 40, 28);
  // Gold accent bar
  ctx.fillStyle = "#F59E0B";
  ctx.fillRect(20, 134, width - 40, 4);

  // White-label Logo Box
  fillRoundRect(ctx, 48, 42, 72, 72, 10, "#FFFFFF", "#CBD5E1");
  const logoSrc =
    institute.whiteLabelMode && institute.logoBase64
      ? institute.logoBase64
      : "/parikshapro-logo.jpg";
  const logoImg = await loadImage(logoSrc);
  if (logoImg) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(52, 46, 64, 64, 8);
    ctx.clip();
    ctx.drawImage(logoImg, 52, 46, 64, 64);
    ctx.restore();
  } else {
    ctx.fillStyle = "#0F172A";
    ctx.font = "700 28px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(instName.slice(0, 2).toUpperCase(), 84, 88);
    ctx.textAlign = "left";
  }

  // Institute Name, Address & Exam Title
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 24px Inter, 'Noto Sans Malayalam', sans-serif";
  ctx.fillText(instName.slice(0, 40), 140, 62);

  if (institute.subtitle) {
    ctx.fillStyle = "#94A3B8";
    ctx.font = "500 13px Inter, 'Noto Sans Malayalam', sans-serif";
    ctx.fillText(institute.subtitle.slice(0, 58), 140, 84);
  }

  ctx.fillStyle = "#F59E0B";
  ctx.font = "600 14px Inter, 'Noto Sans Malayalam', sans-serif";
  ctx.fillText(examTitle.slice(0, 52), 140, institute.subtitle ? 108 : 96);

  // Official Rank Pill in Top Right
  fillRoundRect(ctx, width - 210, 46, 162, 64, 10, "#1E293B", "#F59E0B");
  ctx.fillStyle = "#F59E0B";
  ctx.font = "700 11px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("OFFICIAL RANK", width - 129, 68);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 26px Inter, sans-serif";
  ctx.fillText(`#${rank} / ${totalCandidates}`, width - 129, 98);
  ctx.textAlign = "left";

  // Student Row
  ctx.fillStyle = "#64748B";
  ctx.font = "600 12px Inter, sans-serif";
  ctx.fillText("CANDIDATE RESULT", 48, 174);

  ctx.fillStyle = "#0F172A";
  ctx.font = "700 28px Inter, 'Noto Sans Malayalam', sans-serif";
  ctx.fillText(submission.name.slice(0, 34), 48, 208);

  ctx.fillStyle = "#2563EB";
  ctx.font = "600 15px monospace";
  ctx.fillText(`Reg No: ${submission.registerNumber}`, 48, 234);

  ctx.fillStyle = "#64748B";
  ctx.font = "500 14px Inter, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(
    `Attempt Accuracy: ${accuracyPct}%`,
    width - 48,
    208
  );
  ctx.fillText(
    `Pattern: ${paper.courseName || paper.pattern}`,
    width - 48,
    234
  );
  ctx.textAlign = "left";

  // 4 Metric Stat Cards
  const cardTop = 262;
  const cardW = 200;
  const gap = 21;
  const stats = [
    {
      label: "TOTAL SCORE",
      value: `${submission.score} / ${submission.maxScore}`,
      bg: "#EFF6FF",
      border: "#BFDBFE",
      valColor: "#1D4ED8",
    },
    {
      label: "CORRECT",
      value: String(submission.correctCount),
      bg: "#ECFDF5",
      border: "#A7F3D0",
      valColor: "#047857",
    },
    {
      label: "WRONG",
      value: String(submission.wrongCount),
      bg: "#FEF2F2",
      border: "#FECACA",
      valColor: "#B91C1C",
    },
    {
      label: "UNANSWERED",
      value: String(submission.skippedCount),
      bg: "#F8FAFC",
      border: "#E2E8F0",
      valColor: "#334155",
    },
  ];

  stats.forEach((st, idx) => {
    const x = 48 + idx * (cardW + gap);
    fillRoundRect(ctx, x, cardTop, cardW, 92, 10, st.bg, st.border);
    ctx.fillStyle = "#475569";
    ctx.font = "700 11px Inter, sans-serif";
    ctx.fillText(st.label, x + 16, cardTop + 28);
    ctx.fillStyle = st.valColor;
    ctx.font = "800 28px Inter, sans-serif";
    ctx.fillText(st.value, x + 16, cardTop + 68);
  });

  // 2-Line Topic Accuracy Summary Box
  fillRoundRect(ctx, 48, 378, width - 96, 134, 10, "#F8FAFC", "#E2E8F0");
  ctx.fillStyle = "#0F172A";
  ctx.font = "700 12px Inter, sans-serif";
  ctx.fillText("TOPIC ACCURACY SUMMARY", 68, 404);

  ctx.fillStyle = "#047857";
  ctx.font = "600 14px Inter, 'Noto Sans Malayalam', sans-serif";
  drawWrappedText(ctx, summary.strongest, 68, 432, width - 136, 20, 2);

  ctx.fillStyle = "#B45309";
  ctx.font = "600 14px Inter, 'Noto Sans Malayalam', sans-serif";
  drawWrappedText(ctx, summary.needsPractice, 68, 476, width - 136, 20, 2);

  // Subtle Footer Watermark
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(48, 534);
  ctx.lineTo(width - 48, 534);
  ctx.stroke();

  ctx.fillStyle = "#94A3B8";
  ctx.font = "500 12px Inter, sans-serif";
  ctx.fillText("Powered by ParikshaPro", 48, 560);
  ctx.textAlign = "right";
  ctx.fillText(
    institute.phone ? `Contact: ${institute.phone}` : instName,
    width - 48,
    560
  );
  ctx.textAlign = "left";

  return canvas.toDataURL("image/png");
}
