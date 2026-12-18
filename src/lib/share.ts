import { toInstituteTitleCase } from "@/lib/format";
import { ExamPaper, InstituteBranding } from "@/types/pariksha";

export function buildShareableQuizUrl(
  paper: ExamPaper,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _branding?: InstituteBranding
): string {
  const path = `/quiz/${encodeURIComponent(paper.id)}`;
  if (typeof window === "undefined") return path;
  return `${window.location.origin}${path}`;
}

export function buildWhatsAppShareUrl(
  paper: ExamPaper,
  branding: InstituteBranding
): string {
  const quizUrl = buildShareableQuizUrl(paper, branding);
  const institute = toInstituteTitleCase(
    branding.instituteName || "ParikshaPro Academy"
  );
  const title = branding.examTitle || paper.title;
  const mcqCount = paper.questions.filter(
    (q) => (q.questionType || "mcq") === "mcq"
  ).length;

  const lines = [
    `*${institute}*`,
    `Exam: *${title}*`,
    `Duration: ${branding.durationMinutes} Minutes | Questions: ${
      mcqCount || paper.questions.length
    } (${paper.courseName || paper.pattern})`,
    "",
    `Attempt the online mock test here:`,
    quizUrl,
    "",
    `_Powered by ParikshaPro_`,
  ];

  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}

export const SUPPORT_WHATSAPP_NUMBER = "919744311855";

export function buildSupportWhatsAppUrl(locale: "en" | "ml" = "en"): string {
  const message =
    locale === "ml"
      ? "നമസ്കാരം, ParikshaPro രജിസ്ട്രേഷൻ / ലൈസൻസ് ആക്ടിവേഷൻ സംബന്ധിച്ച് സഹായം ആവശ്യമാണ്."
      : "Hi, I need help with ParikshaPro registration / license activation.";
  return `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
