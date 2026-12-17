export type ExamLanguage = "Malayalam" | "English" | "Tamil" | "Bilingual";

export type ExamPattern =
  | "Kerala PSC"
  | "Kerala SCERT"
  | "SCERT / School"
  | "Central Govt"
  | "Tamil Nadu"
  | string;

export type QuestionType = "mcq" | "short" | "essay";

export type OptionKey = "A" | "B" | "C" | "D";

export interface QuestionOptions {
  A: string;
  B: string;
  C: string;
  D: string;
}

export interface QuestionItem {
  id: string;
  question: string;
  options: QuestionOptions;
  correctAnswer: string; // "A" | "B" | "C" | "D" for MCQ, or model answer text for short/essay
  explanation: string;
  questionType?: QuestionType;
  marks?: number;
}

export type SubscriptionPlan = "trial" | "monthly" | "annual";
export type SubscriptionStatus = "active" | "expired" | "suspended";

export interface InstituteSubscription {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  validUntil: string; // ISO timestamp
  maxStudentsPerExam: number;
}

export interface InstituteBranding {
  instituteName: string;
  subtitle: string;
  phone: string;
  examTitle: string;
  durationMinutes: number;
  maxMarks: number;
  logoBase64: string;
  whiteLabelMode: boolean;
}

export interface Institute extends InstituteBranding {
  id: string;
  subscription: InstituteSubscription;
  createdAt: string;
  updatedAt?: string;
}

export interface MarkingScheme {
  positiveMark: number;
  negativeMark: number;
}

export interface Paper {
  id: string;
  instituteId: string;
  title: string;
  examTitle?: string;
  durationMinutes?: number;
  maxMarks?: number;
  language: ExamLanguage;
  pattern: ExamPattern;
  courseId?: string;
  courseName?: string;
  isPublished: boolean;
  markingScheme: MarkingScheme;
  positiveMark?: number;
  negativeMark?: number;
  createdAt: string;
  sourceSummary?: string;
  usedFallback?: boolean;
  questions: QuestionItem[];
}

export interface Submission {
  id: string;
  paperId: string;
  instituteId?: string;
  registerNumber: string;
  name: string;
  phone: string;
  maskedPhone?: string;
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  timeTakenSeconds: number;
  submittedAt: string;
  pattern?: ExamPattern;
}
