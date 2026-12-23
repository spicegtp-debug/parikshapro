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
  integrityConfig?: ExamIntegrityConfig;
  createdAt: string;
  sourceSummary?: string;
  usedFallback?: boolean;
  questions: QuestionItem[];
}

export type ExamIntegrityMode = "practice" | "strict_mock" | "proctored";

export interface ExamIntegrityConfig {
  mode: ExamIntegrityMode;
  maxViolations: number;
  fullscreenRequired: boolean;
  blockCopyPaste: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  questionPoolSize?: number;
  perQuestionTimerSeconds?: number;
  noBacktrack?: boolean;
  watermarkEnabled: boolean;
  aiCameraProctor?: boolean;
  requireCamera?: boolean;
}

export type IntegrityViolationType =
  | "TAB_SWITCH"
  | "WINDOW_BLUR"
  | "SPLIT_SCREEN_RESIZE"
  | "FULLSCREEN_EXIT"
  | "COPY_SHORTCUT"
  | "MULTI_SESSION_CONFLICT"
  | "NO_FACE_DETECTED"
  | "MULTIPLE_FACES_DETECTED"
  | "CAMERA_OBSCURED"
  | "LATE_SUBMISSION"
  | "FAST_ACCURATE_STREAK"
  | "LOOK_AWAY_SPIKE";

export interface IntegrityViolationEvent {
  type: IntegrityViolationType;
  timestampIso: string;
  elapsedSeconds: number;
  detail?: string;
}

export type TrustBand = "Trusted" | "Review" | "Flagged";

export interface QuestionTelemetryItem {
  questionId: string;
  timeSpentMs: number;
  answerChanges: number;
  focusLossesDuringQuestion?: number;
  answeredDuringFocusLossMs?: number;
}

export interface IntegrityAuditSummary {
  mode: ExamIntegrityMode;
  trustScore: number;
  trustBand: TrustBand;
  violationCount: number;
  violations: IntegrityViolationEvent[];
  anomalyFlags: IntegrityViolationType[];
  avgTimePerQuestionSec?: number;
  fastestQuestionSec?: number;
  totalAnswerChanges?: number;
  lateSubmission?: boolean;
  lateBySeconds?: number;
  autoSubmittedByViolation?: boolean;
  aiCameraActive?: boolean;
  cameraUnavailableReason?: string;
  startedAt?: string;
  expiresAt?: string;
  sessionToken?: string;
}

export interface PublicQuizQuestion {
  id: string;
  question: string;
  options: QuestionOptions;
  questionType?: QuestionType;
  marks?: number;
  diagram_data_url?: string;
  has_diagram?: boolean;
  question_ml?: string;
  question_en?: string;
  options_ml?: string[];
  options_en?: string[];
}

export interface QuestionAnswerKeyEntry {
  correctAnswer: string;
  marks: number;
  questionType: QuestionType;
  explanation: string;
  explanation_ml?: string;
  explanation_en?: string;
  solution_steps?: string[];
  source_fact?: string;
}

export interface ServerAnswerKeyDoc {
  paperId: string;
  instituteId: string;
  keys: Record<string, QuestionAnswerKeyEntry>;
  updatedAt: string;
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
  integrityAudit?: IntegrityAuditSummary;
  questionTelemetry?: QuestionTelemetryItem[];
}

export type NoteExamTag =
  | "Kerala PSC"
  | "SCERT"
  | "NEET"
  | "KEAM"
  | "Plus Two PCM"
  | "General";

export interface NotePoint {
  id?: string;
  text: string;
  pageRef: string;
  highYield: boolean;
}

export interface NoteSubtopic {
  id?: string;
  heading: string;
  points: NotePoint[];
}

export interface NoteTopic {
  id: string;
  heading: string;
  subtopics: NoteSubtopic[];
}

export interface NoteTimelineItem {
  id?: string;
  yearOrDate: string;
  event: string;
  significance: string;
  pageRef: string;
}

export interface NoteGlossaryItem {
  id?: string;
  term: string;
  definition: string;
  pageRef: string;
}

export interface NoteFormulaItem {
  id?: string;
  label: string;
  latex: string;
  variablesNote: string;
  pageRef: string;
}

export interface NoteComparisonTable {
  id?: string;
  title: string;
  headers: string[];
  rows: string[][];
  pageRef: string;
}

export interface NoteMnemonicItem {
  id?: string;
  tip: string;
  linkedTopic: string;
  isAiTip: true;
}

export interface ExtractedNotePage {
  pageIndex: number;
  text: string;
  qualityOk: boolean;
  qualityReason?: string;
  wordCount?: number;
}

export interface SegregatedNoteDocument {
  id: string;
  instituteId: string;
  title: string;
  subject: string;
  examTags: NoteExamTag[];
  language?: ExamLanguage;
  pageCount: number;
  sourcePages?: ExtractedNotePage[];
  topics: NoteTopic[];
  timeline: NoteTimelineItem[];
  glossary: NoteGlossaryItem[];
  formulas: NoteFormulaItem[];
  comparisonTables: NoteComparisonTable[];
  mnemonics: NoteMnemonicItem[];
  createdAt: string;
  updatedAt?: string;
}

export type SelectiveQuizFormat =
  | "direct_mcq"
  | "statement_i_ii"
  | "assertion_reason"
  | "match_following"
  | "numerical";

export type QuizDifficultyMix = "easy" | "medium" | "hard" | "balanced";
