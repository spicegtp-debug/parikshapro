export type ExamLanguage = "Malayalam" | "English" | "Tamil" | "Bilingual";

export type ExamPattern =
  | "Kerala PSC"
  | "School Tuition"
  | "CBSE / ICSE"
  | "Entrance"
  | "National Exams"
  | "Kerala SCERT"
  | "SCERT / School"
  | "Central Govt"
  | "Tamil Nadu"
  | string;

export type QuestionType = "mcq" | "fill_blank" | "short" | "essay";

export type SubjectMode = "general" | "pcm_numerical";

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
  // Server-verified grounding & answer-key truth fields
  source_fact?: string;
  correct_option_text?: string;
  answer_letter?: OptionKey;
  // PCM numerical step-by-step solutions & attached question diagram
  solution_steps?: string[];
  diagram_data_url?: string;
  has_diagram?: boolean;
  // Optional structured paired fields for Malayalam + English (Bilingual)
  question_ml?: string;
  question_en?: string;
  options_ml?: string[];
  options_en?: string[];
  answer?: string;
  explanation_ml?: string;
  explanation_en?: string;
}

export type SubscriptionPlan = "trial" | "monthly" | "annual";
export type SubscriptionStatus = "active" | "expired" | "suspended";

export interface InstituteSubscription {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  validUntil: string; // ISO timestamp
  maxStudentsPerExam: number;
  trialStartedAt?: string;
  trialPapersUsed?: number;
  deviceFingerprint?: string;
  licenseKey?: string;
}

export interface LicenseRecord {
  licenseKey: string;
  instituteId?: string;
  instituteName: string;
  ownerEmail: string;
  phone: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  createdAt: string;
  validUntil: string;
  boundDeviceId: string;
  activatedAt?: string;
}

export type AdminRequestType = "registration" | "complaint" | "support";
export type AdminRequestStatus = "pending" | "open" | "in_progress" | "resolved";

export interface AdminRequest {
  id: string;
  type: AdminRequestType;
  status: AdminRequestStatus;
  instituteName: string;
  ownerEmail?: string;
  phone: string;
  planRequested?: SubscriptionPlan;
  message?: string;
  licenseKey?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface InstituteBranding {
  instituteName: string;
  subtitle: string;
  phone: string;
  email?: string;
  examTitle: string;
  durationMinutes: number;
  maxMarks: number;
  logoBase64: string;
  brandColor?: string;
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
  questionFormats?: QuestionType[];
  subjectMode?: SubjectMode;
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
