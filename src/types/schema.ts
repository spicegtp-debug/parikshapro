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

export type ExamDeliveryMode = "OMR_PRINT" | "CBT_NTA_PALETTE" | "HYBRID";
export type PresetDeliveryMode = ExamDeliveryMode;
export type ExamTimerMode = "GLOBAL" | "SECTIONAL_LOCKED";
export type PresetTimerMode = ExamTimerMode;
export type UniversalQuestionType =
  | "MCQ"
  | "MSQ"
  | "NUMERICAL_VALUE"
  | "PASSAGE_GROUP";
export type CbtQuestionType = "MCQ" | "MSQ" | "NUMERICAL_VALUE";
export type MsqScoringMode = "ALL_OR_NOTHING" | "PARTIAL_WITH_NEGATIVE";

export type PresetCategory =
  | "kerala_state"
  | "medical_engg"
  | "central_govt"
  | "teaching_law_mgmt"
  | "custom";

export type PresetLanguageCode = "en" | "ml" | "bilingual";

export interface ExamPresetSection {
  id: string;
  name: string;
  questionCount: number;
  durationMinutes?: number;
  questionType?: CbtQuestionType;
  marksPerCorrect: number;
  penaltyNum: number;
  penaltyDen: number;
  msqScoring?: MsqScoringMode;
  qualifyingPercent?: number;
}

export interface ExamPresetFeatures {
  virtualCalculator?: boolean;
  conditionalBonusUnlock?: { baseCount: number; bonusCount: number };
  qualifyingPercent?: number;
  markedForReviewCountsIfAnswered?: boolean;
  allowCustomOverride?: boolean;
  notes?: string;
}

export interface UniversalExamPreset {
  id: string;
  name: string;
  shortName: string;
  category: PresetCategory;
  deliveryMode: ExamDeliveryMode;
  languages: PresetLanguageCode[];
  defaultLanguageCode: PresetLanguageCode;
  totalQuestions: number | null;
  totalMarks: number | null;
  durationMinutes: number;
  timerMode: ExamTimerMode;
  questionTypes: UniversalQuestionType[];
  features: ExamPresetFeatures;
  sections: ExamPresetSection[];
  difficultySummary?: string;
  aiPromptGuide?: string;
}

export type BilingualAuditStatus = "PASS" | "WARNING" | "CRITICAL";

export type BilingualAuditIssueType =
  | "COMPLETENESS_MISSING"
  | "DUPLICATE_COPY_TEXT"
  | "NEGATION_DROP"
  | "NUMBER_OR_UNIT_DRIFT"
  | "OPTION_COUNT_MISMATCH"
  | "ENTITY_OR_TERM_MISMATCH"
  | "OPTION_SWAP_OR_DRIFT"
  | "ANSWER_KEY_CONFLICT"
  | "AMBIGUOUS_TRANSLATION";

export interface BilingualAuditIssue {
  field: "stem" | "A" | "B" | "C" | "D" | "explanation" | "general";
  type: BilingualAuditIssueType;
  severity: "WARNING" | "CRITICAL";
  summary: string;
  suggestedFixEn?: string;
  suggestedFixMl?: string;
  dismissed?: boolean;
  dismissedNote?: string;
}

export type BilingualParityPolicy = "WARN_ONLY" | "BLOCK_CRITICAL";

export type LmsMappableField =
  | "question"
  | "questionMl"
  | "optionA"
  | "optionB"
  | "optionC"
  | "optionD"
  | "optionAMl"
  | "optionBMl"
  | "optionCMl"
  | "optionDMl"
  | "correctAnswer"
  | "marks"
  | "negativeMarks"
  | "topic"
  | "difficulty"
  | "explanation"
  | "type";

export interface LmsExportProfile {
  id: string;
  name: string;
  headers: Partial<Record<LmsMappableField, string>>;
  fieldOrder?: LmsMappableField[];
  answerFormat: "letter" | "number" | "text";
  negativeSignFormat: "positive_abs" | "signed_negative" | "fraction";
}
export interface NumericalAnswerKey {
  value: number;
  tolerance?: number;
  isIntegerOnly?: boolean;
}

export interface ExamPassage {
  id: string;
  title?: string;
  content: string;
  imageUrl?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: "owner" | "faculty";
  assignedCourseIds?: string[];
}

export interface QuestionItem {
  id: string;
  question: string;
  options: QuestionOptions;
  correctAnswer: string; // "A" | "B" | "C" | "D" for MCQ, or model answer text for short/essay
  explanation: string;
  questionType?: QuestionType;
  marks?: number;
  // Universal CBT / Preset Engine extensions (default cbtType = 'MCQ')
  cbtType?: CbtQuestionType;
  correctOptions?: string[]; // MSQ server-only correct option letters
  numericalAnswer?: NumericalAnswerKey; // NUMERICAL_VALUE server-only key
  sectionId?: string;
  passageId?: string;
  isBonus?: boolean;
  penaltyNum?: number;
  penaltyDen?: number;
  msqScoring?: MsqScoringMode;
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
  // Metadata & Bilingual Semantic Parity Audit cache
  topic?: string;
  difficulty?: string;
  parityAuditStatus?: BilingualAuditStatus;
  parityAuditHash?: string;
  parityAuditIssues?: BilingualAuditIssue[];
  parityAuditedAt?: string;
  parityDismissed?: boolean;
  parityDismissedNote?: string;
}

export type SubscriptionPlan = "trial" | "monthly" | "annual";
export type SubscriptionStatus =
  | "active"
  | "expired"
  | "suspended"
  | "read_only_grace";

export type PlanTier =
  | "trial"
  | "founding"
  | "basic"
  | "pro"
  | "enterprise"
  | "custom";

export type FeatureFlagKey =
  | "omrScanner"
  | "lmsExport"
  | "bilingualDeepAudit"
  | "adaptivePractice"
  | "leakTracer"
  | "webauthnDeviceLock"
  | "whiteLabel";

export type InstituteFeatureFlags = Record<FeatureFlagKey, boolean>;

export interface InstituteQuotas {
  maxStudents: number; // 0 = unlimited
  maxCourses: number; // 0 = unlimited
  maxAiPapersPerMonth: number; // 0 = unlimited
  maxAiAuditsPerMonth: number; // 0 = unlimited
}

export interface InstituteUsageCounters {
  periodKey: string; // e.g. "2026-12" (IST)
  aiPapersGenerated: number;
  aiAuditsRun: number;
  omrScansGraded: number;
  activeStudentsCount?: number;
  updatedAt?: string;
}

export interface OwnerAuditLogEntry {
  id: string;
  action: string;
  instituteId?: string;
  instituteName?: string;
  detail: string;
  actor: "super_admin";
  createdAt: string;
}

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

export interface InstituteBranch {
  id: string;
  name: string;
}

export interface InstituteBatch {
  id: string;
  name: string;
  branchId?: string;
  courseId?: string;
}

export interface Institute extends InstituteBranding {
  id: string;
  subscription: InstituteSubscription;
  enabledExamIds?: string[];
  customExamPresets?: UniversalExamPreset[];
  courseOnboardingDismissed?: boolean;
  staffMembers?: StaffMember[];
  activeStaffId?: string;
  branches?: InstituteBranch[];
  batches?: InstituteBatch[];
  lmsExportProfiles?: LmsExportProfile[];
  bilingualParityPolicy?: BilingualParityPolicy;
  singleDevicePasskeyMode?: "OPTIONAL" | "REQUIRED";
  leakTrackingEnabled?: boolean;
  planTier?: PlanTier;
  featureFlags?: Partial<InstituteFeatureFlags>;
  quotas?: Partial<InstituteQuotas>;
  usage?: Partial<InstituteUsageCounters>;
  trialEndsAt?: string;
  activeStudentsCount?: number;
  lastActivityAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface MarkingScheme {
  positiveMark: number;
  negativeMark: number;
  penaltyNum?: number;
  penaltyDen?: number;
  msqScoring?: MsqScoringMode;
}

export type ExamPaper = Paper;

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
  deliveryMode?: ExamDeliveryMode;
  timerMode?: ExamTimerMode;
  sections?: ExamPresetSection[];
  passages?: Record<string, ExamPassage>;
  virtualCalculator?: boolean;
  conditionalBonusUnlock?: { baseCount: number; bonusCount: number };
  qualifyingPercent?: number;
  batchCode?: string;
  batchId?: string;
  branchId?: string;
  facultyId?: string;
  facultyName?: string;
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
  cbtType?: CbtQuestionType;
  sectionId?: string;
  passageId?: string;
  isBonus?: boolean;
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
  cbtType?: CbtQuestionType;
  correctOptions?: string[];
  numericalAnswer?: NumericalAnswerKey;
  sectionId?: string;
  penaltyNum?: number;
  penaltyDen?: number;
  msqScoring?: MsqScoringMode;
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

export interface SectionScoreBreakdown {
  sectionId: string;
  sectionName: string;
  score: number;
  maxScore: number;
  correct: number;
  wrong: number;
  skipped: number;
  passedQualifying?: boolean;
}

export interface SubmissionQuestionAttempt {
  qId: string;
  questionOrder?: number;
  sectionId?: string;
  cbtType?: CbtQuestionType;
  chosen?: string | string[];
  correct: boolean;
  isPartial?: boolean;
  skipped?: boolean;
  earned: number;
  maxMarks?: number;
  timeSpentMs: number;
  changes: number;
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
  source?: "ONLINE_QUIZ" | "OMR_SCAN" | "MANUAL";
  setCode?: "A" | "B" | "C" | "D";
  rollNo?: string;
  pattern?: ExamPattern;
  courseId?: string;
  batchId?: string;
  branchId?: string;
  facultyId?: string;
  facultyName?: string;
  passedQualifying?: boolean;
  sectionBreakdown?: SectionScoreBreakdown[];
  markedForReviewIds?: string[];
  integrityAudit?: IntegrityAuditSummary;
  questionTelemetry?: QuestionTelemetryItem[];
  questionAttempts?: SubmissionQuestionAttempt[];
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
