import { ExamLanguage, QuestionType } from "@/types/pariksha";
import {
  ExamPresetFeatures,
  ExamPresetSection,
  PresetCategory,
  PresetDeliveryMode,
  PresetLanguageCode,
  PresetTimerMode,
  UniversalExamPreset,
  UniversalQuestionType,
} from "@/types/schema";

export type ExamCategoryId =
  | PresetCategory
  | "kerala-psc"
  | "school-tuition"
  | "cbse-icse"
  | "entrance"
  | "national-exams"
  | "tamil-nadu";

export interface ExamCoursePreset extends UniversalExamPreset {
  categoryId: ExamCategoryId;
  categoryLabel: string;
  shortBadge: string;
  questionMode: "mcq" | "mixed";
  defaultFormats: QuestionType[];
  positiveMark: number;
  negativeMark: number;
  markingLabel: string;
  defaultLanguage: ExamLanguage;
  difficultySummary: string;
  aiPromptGuide: string;
}

export interface ExamCategoryGroup {
  id: PresetCategory;
  label: string;
  subtitle: string;
  courses: ExamCoursePreset[];
}

function toDisplayLang(code: PresetLanguageCode): ExamLanguage {
  if (code === "ml") return "Malayalam";
  if (code === "bilingual") return "Bilingual";
  return "English";
}

function formatPenaltyBadge(pos: number, num: number, den: number): string {
  if (!num || num === 0) return `+${pos} / 0`;
  const ratio = num / (den || 1);
  if (den === 3 || den === 6) {
    return `+${pos} / -${num}/${den}`;
  }
  return `+${pos} / -${Number(ratio.toFixed(2))}`;
}

function makePreset({
  id,
  name,
  shortName,
  category,
  deliveryMode,
  languages,
  defaultLanguageCode,
  totalQuestions,
  totalMarks,
  durationMinutes,
  timerMode = "GLOBAL",
  questionTypes,
  features = {},
  sections,
  difficultySummary,
  aiPromptGuide,
  questionMode = "mcq",
  defaultFormats = ["mcq"],
}: {
  id: string;
  name: string;
  shortName: string;
  category: PresetCategory;
  deliveryMode: PresetDeliveryMode;
  languages: PresetLanguageCode[];
  defaultLanguageCode: PresetLanguageCode;
  totalQuestions: number | null;
  totalMarks: number | null;
  durationMinutes: number;
  timerMode?: PresetTimerMode;
  questionTypes: UniversalQuestionType[];
  features?: ExamPresetFeatures;
  sections: ExamPresetSection[];
  difficultySummary: string;
  aiPromptGuide: string;
  questionMode?: "mcq" | "mixed";
  defaultFormats?: QuestionType[];
}): ExamCoursePreset {
  const firstSec = sections[0];
  const pos = firstSec?.marksPerCorrect ?? 1;
  const pNum = firstSec?.penaltyNum ?? 0;
  const pDen = firstSec?.penaltyDen ?? 1;
  const neg = pNum > 0 ? Number((pNum / (pDen || 1)).toFixed(2)) : 0;
  const markingLabel = formatPenaltyBadge(pos, pNum, pDen);

  const catLabels: Record<PresetCategory, string> = {
    kerala_state: "Kerala State",
    medical_engg: "Medical & Engg",
    central_govt: "Central Govt & UPSC",
    teaching_law_mgmt: "Teaching, Law & Mgmt",
    custom: "Custom & School",
  };

  return {
    id,
    name,
    shortName,
    category,
    categoryId: category,
    categoryLabel: catLabels[category],
    shortBadge: `${markingLabel} • ${deliveryMode === "CBT_NTA_PALETTE" ? "CBT" : "OMR"}`,
    deliveryMode,
    languages,
    defaultLanguageCode,
    defaultLanguage: toDisplayLang(defaultLanguageCode),
    totalQuestions,
    totalMarks,
    durationMinutes,
    timerMode,
    questionTypes,
    features,
    sections,
    questionMode,
    defaultFormats,
    positiveMark: pos,
    negativeMark: neg,
    markingLabel,
    difficultySummary,
    aiPromptGuide,
  };
}

export const UNIVERSAL_EXAM_PRESETS: ExamCoursePreset[] = [
  // 1. Kerala State
  makePreset({
    id: "kerala-psc-omr",
    name: "Kerala PSC (OMR)",
    shortName: "Kerala PSC",
    category: "kerala_state",
    deliveryMode: "OMR_PRINT",
    languages: ["ml", "bilingual", "en"],
    defaultLanguageCode: "ml",
    totalQuestions: 100,
    totalMarks: 100,
    durationMinutes: 90,
    questionTypes: ["MCQ"],
    sections: [
      {
        id: "psc-main",
        name: "General Knowledge, Renaissance & Aptitude",
        questionCount: 100,
        questionType: "MCQ",
        marksPerCorrect: 1,
        penaltyNum: 1,
        penaltyDen: 3,
      },
    ],
    difficultySummary:
      "100 MCQ • 100 Marks • 90 min • +1 / -1/3 • SCERT & Statement MCQs.",
    aiPromptGuide:
      "Target Exam: Kerala PSC OMR (LDC/LGS/Degree). +1 / -1/3 marking. Include SCERT facts, Kerala Renaissance, Indian Constitution, Arithmetic & 30%+ statement-type MCQs.",
  }),
  makePreset({
    id: "ktet-cat1",
    name: "KTET (Cat I / II / III / IV)",
    shortName: "KTET",
    category: "kerala_state",
    deliveryMode: "OMR_PRINT",
    languages: ["ml", "en", "bilingual"],
    defaultLanguageCode: "ml",
    totalQuestions: 150,
    totalMarks: 150,
    durationMinutes: 150,
    questionTypes: ["MCQ"],
    features: { allowCustomOverride: true },
    sections: [
      { id: "ktet-cdp", name: "Child Development & Pedagogy", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
      { id: "ktet-maths", name: "Mathematics", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
      { id: "ktet-evs", name: "Environmental Studies", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
      { id: "ktet-lang1", name: "Language I (Malayalam/Tamil/Kannada)", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
      { id: "ktet-lang2", name: "Language II (English/Arabic)", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
    ],
    difficultySummary:
      "150 MCQ (5×30) • 150 Marks • 150 min • +1 / 0 • Cat II/III/IV editable.",
    aiPromptGuide:
      "Target Exam: Kerala TET (KTET). +1 / 0 no negative marking. Child pedagogy, Piaget/Vygotsky, SCERT subject pedagogy.",
  }),
  makePreset({
    id: "keam-engg",
    name: "KEAM Engineering",
    shortName: "KEAM Engg",
    category: "kerala_state",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 150,
    totalMarks: 600,
    durationMinutes: 180,
    questionTypes: ["MCQ"],
    sections: [
      { id: "keam-maths", name: "Mathematics", questionCount: 75, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "keam-phy", name: "Physics", questionCount: 45, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "keam-chem", name: "Chemistry", questionCount: 30, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
    ],
    difficultySummary:
      "150 MCQ (Maths 75, Phy 45, Chem 30) • 600 Marks • 180 min • +4 / -1.",
    aiPromptGuide:
      "Target Exam: KEAM Engineering CBT. +4 / -1 marking. Fast Class 11-12 PCM numericals & formula traps.",
  }),
  makePreset({
    id: "keam-bpharm",
    name: "KEAM B.Pharm",
    shortName: "KEAM Pharm",
    category: "kerala_state",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 75,
    totalMarks: 300,
    durationMinutes: 90,
    questionTypes: ["MCQ"],
    features: { allowCustomOverride: true },
    sections: [
      { id: "keam-bp-phy", name: "Physics", questionCount: 45, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "keam-bp-chem", name: "Chemistry", questionCount: 30, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
    ],
    difficultySummary:
      "75 MCQ (Phy & Chem editable split) • 300 Marks • 90 min • +4 / -1.",
    aiPromptGuide:
      "Target Exam: KEAM B.Pharm. +4 / -1 marking. Class 11-12 Physics & Chemistry MCQs.",
  }),
  makePreset({
    id: "cusat-cat-101",
    name: "CUSAT CAT (Test 101)",
    shortName: "CUSAT CAT",
    category: "kerala_state",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 225,
    totalMarks: 900,
    durationMinutes: 180,
    questionTypes: ["MCQ"],
    sections: [
      { id: "cusat-maths", name: "Mathematics", questionCount: 90, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "cusat-phy", name: "Physics", questionCount: 75, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "cusat-chem", name: "Chemistry", questionCount: 60, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
    ],
    difficultySummary:
      "225 MCQ (Maths 90, Phy 75, Chem 60) • 900 Marks • 180 min • +4 / -1.",
    aiPromptGuide:
      "Target Exam: CUSAT CAT B.Tech (Test 101). +4 / -1 marking. High-speed PCM JEE/KEAM level problems.",
  }),
  makePreset({
    id: "klee-llb",
    name: "KLEE (3-Yr / 5-Yr LLB)",
    shortName: "KLEE LLB",
    category: "kerala_state",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 120,
    totalMarks: 360,
    durationMinutes: 120,
    questionTypes: ["MCQ"],
    sections: [
      { id: "klee-eng", name: "General English", questionCount: 36, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
      { id: "klee-gk", name: "General Knowledge", questionCount: 27, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
      { id: "klee-arith", name: "Arithmetic & Mental Ability", questionCount: 15, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
      { id: "klee-legal", name: "Aptitude for Legal Studies", questionCount: 42, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
    ],
    difficultySummary:
      "120 MCQ (Eng 36, GK 27, Arith 15, Legal 42) • 360 Marks • 120 min • +3 / -1.",
    aiPromptGuide:
      "Target Exam: KLEE Kerala Law Entrance. +3 / -1 marking. Constitutional principles, legal reasoning, English & GK.",
  }),
  makePreset({
    id: "cseb-coop-bank",
    name: "Kerala CSEB Co-op Bank",
    shortName: "CSEB Bank",
    category: "kerala_state",
    deliveryMode: "OMR_PRINT",
    languages: ["ml", "bilingual"],
    defaultLanguageCode: "ml",
    totalQuestions: 160,
    totalMarks: 80,
    durationMinutes: 120,
    questionTypes: ["MCQ"],
    features: { allowCustomOverride: true, notes: "Editable duration & negative marking template" },
    sections: [
      { id: "cseb-main", name: "Co-operation, Banking, GK & IT", questionCount: 160, questionType: "MCQ", marksPerCorrect: 0.5, penaltyNum: 0, penaltyDen: 1 },
    ],
    difficultySummary:
      "160 Q • 80 Marks • +0.5 / 0 (duration & negative editable).",
    aiPromptGuide:
      "Target Exam: Kerala CSEB Co-operative Bank Exam. +0.5 per question. Kerala Co-operative Societies Act, Banking, GK & Computer basics.",
  }),

  // 2. Medical & Engineering Entrance
  makePreset({
    id: "neet-ug",
    name: "NEET (UG)",
    shortName: "NEET UG",
    category: "medical_engg",
    deliveryMode: "OMR_PRINT",
    languages: ["en", "ml", "bilingual"],
    defaultLanguageCode: "en",
    totalQuestions: 180,
    totalMarks: 720,
    durationMinutes: 180,
    questionTypes: ["MCQ"],
    sections: [
      { id: "neet-phy", name: "Physics", questionCount: 45, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "neet-chem", name: "Chemistry", questionCount: 45, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "neet-bot", name: "Biology — Botany", questionCount: 45, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "neet-zoo", name: "Biology — Zoology", questionCount: 45, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
    ],
    difficultySummary:
      "180 Compulsory MCQ (Phy 45, Chem 45, Bot 45, Zoo 45) • 720 Marks • +4 / -1.",
    aiPromptGuide:
      "Target Exam: NEET (UG) 2026 pattern. 180 compulsory MCQs, +4 / -1. NCERT line-by-line Biology, Physical/Organic Chemistry, Physics numericals, Assertion-Reason.",
  }),
  makePreset({
    id: "jee-main-p1",
    name: "JEE Main (Paper 1 B.E./B.Tech)",
    shortName: "JEE Main",
    category: "medical_engg",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en", "ml", "bilingual"],
    defaultLanguageCode: "en",
    totalQuestions: 75,
    totalMarks: 300,
    durationMinutes: 180,
    questionTypes: ["MCQ", "NUMERICAL_VALUE"],
    sections: [
      { id: "jeem-phy-a", name: "Physics — Sec A (MCQ)", questionCount: 20, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "jeem-phy-b", name: "Physics — Sec B (Numerical)", questionCount: 5, questionType: "NUMERICAL_VALUE", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "jeem-chem-a", name: "Chemistry — Sec A (MCQ)", questionCount: 20, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "jeem-chem-b", name: "Chemistry — Sec B (Numerical)", questionCount: 5, questionType: "NUMERICAL_VALUE", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "jeem-math-a", name: "Maths — Sec A (MCQ)", questionCount: 20, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "jeem-math-b", name: "Maths — Sec B (Numerical)", questionCount: 5, questionType: "NUMERICAL_VALUE", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
    ],
    difficultySummary:
      "75 Compulsory Q (20 MCQ + 5 Numerical per subject) • 300 Marks • +4 / -1 in Sec A & B.",
    aiPromptGuide:
      "Target Exam: JEE Main 2026 Paper 1. +4 / -1 in BOTH Section A (MCQ) and Section B (compulsory NUMERICAL_VALUE). High analytical PCM.",
  }),
  makePreset({
    id: "jee-advanced",
    name: "JEE Advanced (Editable Template)",
    shortName: "JEE Adv",
    category: "medical_engg",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 54,
    totalMarks: 180,
    durationMinutes: 180,
    questionTypes: ["MCQ", "MSQ", "NUMERICAL_VALUE", "PASSAGE_GROUP"],
    features: { allowCustomOverride: true },
    sections: [
      { id: "jeea-mcq", name: "Single Correct (MCQ)", questionCount: 18, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
      { id: "jeea-msq", name: "Multiple Correct (MSQ Partial)", questionCount: 18, questionType: "MSQ", marksPerCorrect: 4, penaltyNum: 2, penaltyDen: 1, msqScoring: "PARTIAL_WITH_NEGATIVE" },
      { id: "jeea-nvt", name: "Numerical Value (No Neg)", questionCount: 18, questionType: "NUMERICAL_VALUE", marksPerCorrect: 3, penaltyNum: 0, penaltyDen: 1 },
    ],
    difficultySummary:
      "Editable Paper 1/2 template: MCQ, MSQ (Partial + Neg), Numerical (0 neg) & Passages.",
    aiPromptGuide:
      "Target Exam: JEE Advanced. Multi-concept Physics, Chemistry & Mathematics combining single-choice, multiple-select (MSQ), numerical & paragraph questions.",
  }),
  makePreset({
    id: "iiser-iat",
    name: "IISER Aptitude Test (IAT)",
    shortName: "IISER IAT",
    category: "medical_engg",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 60,
    totalMarks: 240,
    durationMinutes: 180,
    questionTypes: ["MCQ"],
    sections: [
      { id: "iat-bio", name: "Biology", questionCount: 15, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "iat-chem", name: "Chemistry", questionCount: 15, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "iat-math", name: "Mathematics", questionCount: 15, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
      { id: "iat-phy", name: "Physics", questionCount: 15, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 1, penaltyDen: 1 },
    ],
    difficultySummary:
      "60 MCQ (Bio 15, Chem 15, Maths 15, Phy 15) • 240 Marks • 180 min • +4 / -1.",
    aiPromptGuide:
      "Target Exam: IISER Aptitude Test (IAT). +4 / -1 marking. Conceptual PCMB research-oriented questions.",
  }),
  makePreset({
    id: "bitsat",
    name: "BITSAT (+ Conditional Bonus)",
    shortName: "BITSAT",
    category: "medical_engg",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 130,
    totalMarks: 390,
    durationMinutes: 180,
    questionTypes: ["MCQ"],
    features: {
      conditionalBonusUnlock: { baseCount: 150, bonusCount: 12 },
      notes: "150 base Q (450m) + 12 bonus Q (486m total) unlocked when all base Qs answered",
    },
    sections: [
      { id: "bit-phy", name: "Physics", questionCount: 40, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
      { id: "bit-chem", name: "Chemistry", questionCount: 40, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
      { id: "bit-math", name: "Mathematics / Biology", questionCount: 45, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
      { id: "bit-eng", name: "English Proficiency", questionCount: 15, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
      { id: "bit-lr", name: "Logical Reasoning", questionCount: 10, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
    ],
    difficultySummary:
      "150 MCQ (450m; 486m w/ 12 bonus) • 180 min • +3 / -1 • Conditional Bonus Unlock.",
    aiPromptGuide:
      "Target Exam: BITSAT. +3 / -1 marking. Speed-accuracy PCM, English Proficiency & Logical Reasoning.",
  }),
  makePreset({
    id: "gate",
    name: "GATE (MCQ + MSQ + NAT)",
    shortName: "GATE",
    category: "medical_engg",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 65,
    totalMarks: 100,
    durationMinutes: 180,
    questionTypes: ["MCQ", "MSQ", "NUMERICAL_VALUE"],
    features: { virtualCalculator: true, allowCustomOverride: true },
    sections: [
      { id: "gate-ga", name: "General Aptitude (15m)", questionCount: 10, questionType: "MCQ", marksPerCorrect: 1.5, penaltyNum: 1, penaltyDen: 3 },
      { id: "gate-sub-mcq", name: "Subject MCQ (1m/2m)", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 3 },
      { id: "gate-sub-msq", name: "Subject MSQ (All-or-Nothing)", questionCount: 10, questionType: "MSQ", marksPerCorrect: 2, penaltyNum: 0, penaltyDen: 1, msqScoring: "ALL_OR_NOTHING" },
      { id: "gate-sub-nat", name: "Subject NAT (Numerical)", questionCount: 15, questionType: "NUMERICAL_VALUE", marksPerCorrect: 2, penaltyNum: 0, penaltyDen: 1 },
    ],
    difficultySummary:
      "65 Q • 100 Marks • 180 min • Virtual Calculator • MCQ (-1/3 / -2/3), MSQ & NAT (0 neg).",
    aiPromptGuide:
      "Target Exam: GATE. General Aptitude + Core Engineering/Science MCQ, MSQ (all-or-nothing), and NAT numerical questions.",
  }),

  // 3. Central Govt & UPSC
  makePreset({
    id: "upsc-cse-gs1",
    name: "UPSC CSE Prelims GS Paper I",
    shortName: "UPSC GS-I",
    category: "central_govt",
    deliveryMode: "OMR_PRINT",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 100,
    totalMarks: 200,
    durationMinutes: 120,
    questionTypes: ["MCQ", "PASSAGE_GROUP"],
    sections: [
      { id: "upsc-gs1", name: "General Studies Paper I", questionCount: 100, questionType: "MCQ", marksPerCorrect: 2, penaltyNum: 2, penaltyDen: 3 },
    ],
    difficultySummary:
      "100 MCQ • 200 Marks • 120 min • +2 / -(2/3) exact 1/3rd negative.",
    aiPromptGuide:
      "Target Exam: UPSC CSE Prelims GS Paper I. +2 / -(2/3) marking. Deep conceptual Polity, Economy, Environment, Modern History, Geography & Pair-elimination MCQs.",
  }),
  makePreset({
    id: "upsc-cse-csat",
    name: "UPSC CSE Prelims CSAT Paper II",
    shortName: "UPSC CSAT",
    category: "central_govt",
    deliveryMode: "OMR_PRINT",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 80,
    totalMarks: 200,
    durationMinutes: 120,
    questionTypes: ["MCQ", "PASSAGE_GROUP"],
    features: { qualifyingPercent: 33 },
    sections: [
      { id: "upsc-csat", name: "CSAT (Comprehension, Quant & Reasoning)", questionCount: 80, questionType: "MCQ", marksPerCorrect: 2.5, penaltyNum: 5, penaltyDen: 6, qualifyingPercent: 33 },
    ],
    difficultySummary:
      "80 MCQ • 200 Marks • 120 min • +2.5 / -(5/6) • 33% Qualifying.",
    aiPromptGuide:
      "Target Exam: UPSC CSE Prelims CSAT Paper II. +2.5 / -(5/6), 33% qualifying. Reading comprehension passages, logical inference & quantitative numeracy.",
  }),
  makePreset({
    id: "ssc-cgl-tier1",
    name: "SSC CGL Tier 1",
    shortName: "SSC CGL",
    category: "central_govt",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 100,
    totalMarks: 200,
    durationMinutes: 60,
    timerMode: "SECTIONAL_LOCKED",
    questionTypes: ["MCQ"],
    sections: [
      { id: "ssc-gi", name: "General Intelligence & Reasoning", questionCount: 25, durationMinutes: 15, questionType: "MCQ", marksPerCorrect: 2, penaltyNum: 1, penaltyDen: 2 },
      { id: "ssc-ga", name: "General Awareness", questionCount: 25, durationMinutes: 15, questionType: "MCQ", marksPerCorrect: 2, penaltyNum: 1, penaltyDen: 2 },
      { id: "ssc-qa", name: "Quantitative Aptitude", questionCount: 25, durationMinutes: 15, questionType: "MCQ", marksPerCorrect: 2, penaltyNum: 1, penaltyDen: 2 },
      { id: "ssc-eng", name: "English Comprehension", questionCount: 25, durationMinutes: 15, questionType: "MCQ", marksPerCorrect: 2, penaltyNum: 1, penaltyDen: 2 },
    ],
    difficultySummary:
      "100 MCQ (4×25) • 200 Marks • 60 min Sectional Locked (15m/sec) • +2 / -0.50.",
    aiPromptGuide:
      "Target Exam: SSC CGL Tier 1 CBT. +2 / -0.50. TCS pattern Reasoning, Static GK/NCERT Science, Quant & English.",
  }),
  makePreset({
    id: "ibps-po-prelims",
    name: "IBPS PO Prelims",
    shortName: "IBPS PO",
    category: "central_govt",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 100,
    totalMarks: 100,
    durationMinutes: 60,
    timerMode: "SECTIONAL_LOCKED",
    questionTypes: ["MCQ"],
    features: { allowCustomOverride: true },
    sections: [
      { id: "ibps-eng", name: "English Language", questionCount: 30, durationMinutes: 20, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 4 },
      { id: "ibps-qa", name: "Quantitative Aptitude", questionCount: 30, durationMinutes: 20, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 4 },
      { id: "ibps-rea", name: "Reasoning Ability", questionCount: 40, durationMinutes: 20, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 4 },
    ],
    difficultySummary:
      "100 Marks (Eng 30, Quant 30, Reas 40) • 60 min Sectional Locked (20m/sec) • +1 / -0.25.",
    aiPromptGuide:
      "Target Exam: IBPS PO Prelims CBT. +1 / -0.25, 20m sectional lock. Banking RC, Data Interpretation, Seating/Puzzles & Quant.",
  }),
  makePreset({
    id: "rrb-ntpc-cbt1",
    name: "RRB NTPC CBT 1",
    shortName: "RRB CBT-1",
    category: "central_govt",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en", "ml", "bilingual"],
    defaultLanguageCode: "en",
    totalQuestions: 100,
    totalMarks: 100,
    durationMinutes: 90,
    questionTypes: ["MCQ"],
    sections: [
      { id: "rrb1-ga", name: "General Awareness", questionCount: 40, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 3 },
      { id: "rrb1-math", name: "Mathematics", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 3 },
      { id: "rrb1-gi", name: "General Intelligence & Reasoning", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 3 },
    ],
    difficultySummary:
      "100 MCQ (GA 40, Maths 30, GI 30) • 100 Marks • 90 min • +1 / -1/3.",
    aiPromptGuide:
      "Target Exam: RRB NTPC CBT 1. +1 / -1/3 marking. NCERT Science, Railway GK, Arithmetic & Reasoning.",
  }),
  makePreset({
    id: "rrb-ntpc-cbt2",
    name: "RRB NTPC CBT 2",
    shortName: "RRB CBT-2",
    category: "central_govt",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en", "ml", "bilingual"],
    defaultLanguageCode: "en",
    totalQuestions: 120,
    totalMarks: 120,
    durationMinutes: 90,
    questionTypes: ["MCQ"],
    sections: [
      { id: "rrb2-ga", name: "General Awareness", questionCount: 50, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 3 },
      { id: "rrb2-math", name: "Mathematics", questionCount: 35, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 3 },
      { id: "rrb2-gi", name: "General Intelligence & Reasoning", questionCount: 35, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 3 },
    ],
    difficultySummary:
      "120 MCQ (GA 50, Maths 35, GI 35) • 120 Marks • 90 min • +1 / -1/3.",
    aiPromptGuide:
      "Target Exam: RRB NTPC CBT 2. +1 / -1/3 marking. Higher difficulty GA, Arithmetic & Analytical Reasoning.",
  }),
  makePreset({
    id: "nda-written",
    name: "NDA Written (Maths + GAT)",
    shortName: "NDA",
    category: "central_govt",
    deliveryMode: "OMR_PRINT",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 270,
    totalMarks: 900,
    durationMinutes: 300,
    questionTypes: ["MCQ"],
    features: { qualifyingPercent: 25 },
    sections: [
      { id: "nda-math", name: "Paper I — Mathematics", questionCount: 120, durationMinutes: 150, questionType: "MCQ", marksPerCorrect: 2.5, penaltyNum: 5, penaltyDen: 6, qualifyingPercent: 25 },
      { id: "nda-gat", name: "Paper II — GAT", questionCount: 150, durationMinutes: 150, questionType: "MCQ", marksPerCorrect: 4, penaltyNum: 4, penaltyDen: 3, qualifyingPercent: 25 },
    ],
    difficultySummary:
      "Maths 120Q (300m, +2.5/-5/6) + GAT 150Q (600m, +4/-4/3) • 25% Qualifying.",
    aiPromptGuide:
      "Target Exam: UPSC NDA Written Exam. Paper I Maths (+2.5 / -5/6) & Paper II GAT (+4 / -4/3). 25% minimum qualifying.",
  }),

  // 4. Teaching, Law & Management
  makePreset({
    id: "cuet-ug",
    name: "CUET (UG) Domain / General",
    shortName: "CUET UG",
    category: "teaching_law_mgmt",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en", "ml", "bilingual"],
    defaultLanguageCode: "en",
    totalQuestions: 50,
    totalMarks: 250,
    durationMinutes: 60,
    questionTypes: ["MCQ"],
    sections: [
      { id: "cuet-main", name: "Domain / Language / General Test", questionCount: 50, questionType: "MCQ", marksPerCorrect: 5, penaltyNum: 1, penaltyDen: 1 },
    ],
    difficultySummary:
      "50 MCQ per subject • 250 Marks • 60 min • +5 / -1.",
    aiPromptGuide:
      "Target Exam: NTA CUET (UG). +5 / -1 marking. NCERT Class 12 domain concepts & passage-based MCQs.",
  }),
  makePreset({
    id: "ugc-net",
    name: "UGC NET (Paper 1 + 2)",
    shortName: "UGC NET",
    category: "teaching_law_mgmt",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 150,
    totalMarks: 300,
    durationMinutes: 180,
    timerMode: "GLOBAL",
    questionTypes: ["MCQ"],
    sections: [
      { id: "net-p1", name: "Paper 1 — Teaching & Research Aptitude", questionCount: 50, questionType: "MCQ", marksPerCorrect: 2, penaltyNum: 0, penaltyDen: 1 },
      { id: "net-p2", name: "Paper 2 — Subject Domain", questionCount: 100, questionType: "MCQ", marksPerCorrect: 2, penaltyNum: 0, penaltyDen: 1 },
    ],
    difficultySummary:
      "150 MCQ (P1: 50Q/100m + P2: 100Q/200m) • 300 Marks • 180 min Global • +2 / 0.",
    aiPromptGuide:
      "Target Exam: NTA UGC NET. +2 / 0 no negative marking. Research methodology, Teaching aptitude, Higher Education & postgraduate subject depth.",
  }),
  makePreset({
    id: "ctet",
    name: "CTET (Paper 1 / 2)",
    shortName: "CTET",
    category: "teaching_law_mgmt",
    deliveryMode: "OMR_PRINT",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 150,
    totalMarks: 150,
    durationMinutes: 150,
    questionTypes: ["MCQ"],
    features: { allowCustomOverride: true },
    sections: [
      { id: "ctet-cdp", name: "Child Development & Pedagogy", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
      { id: "ctet-math", name: "Mathematics", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
      { id: "ctet-evs", name: "Environmental Studies", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
      { id: "ctet-l1", name: "Language I", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
      { id: "ctet-l2", name: "Language II", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
    ],
    difficultySummary:
      "150 MCQ (5×30 editable) • 150 Marks • 150 min • +1 / 0.",
    aiPromptGuide:
      "Target Exam: CBSE CTET Paper 1 / 2. +1 / 0 marking. Inclusive education, NCF/NEP 2020 & pedagogical reasoning.",
  }),
  makePreset({
    id: "cat-mba",
    name: "CAT (IIM / MBA)",
    shortName: "CAT MBA",
    category: "teaching_law_mgmt",
    deliveryMode: "CBT_NTA_PALETTE",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 68,
    totalMarks: 204,
    durationMinutes: 120,
    timerMode: "SECTIONAL_LOCKED",
    questionTypes: ["MCQ", "NUMERICAL_VALUE", "PASSAGE_GROUP"],
    features: { virtualCalculator: true, allowCustomOverride: true },
    sections: [
      { id: "cat-varc", name: "VARC", questionCount: 24, durationMinutes: 40, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
      { id: "cat-dilr", name: "DILR", questionCount: 22, durationMinutes: 40, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
      { id: "cat-qa", name: "QA (MCQ + TITA)", questionCount: 22, durationMinutes: 40, questionType: "MCQ", marksPerCorrect: 3, penaltyNum: 1, penaltyDen: 1 },
    ],
    difficultySummary:
      "68 Q (VARC 24, DILR 22, QA 22) • 204 Marks • 40m Sectional Locked • Calc + TITA.",
    aiPromptGuide:
      "Target Exam: IIM CAT. 40m sectional lock, virtual calculator, RC/DILR caselets, MCQ (+3/-1) & TITA Numerical (+3/0).",
  }),
  makePreset({
    id: "clat-ug",
    name: "CLAT (UG)",
    shortName: "CLAT UG",
    category: "teaching_law_mgmt",
    deliveryMode: "OMR_PRINT",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: 120,
    totalMarks: 120,
    durationMinutes: 120,
    questionTypes: ["MCQ", "PASSAGE_GROUP"],
    sections: [
      { id: "clat-eng", name: "English Language", questionCount: 24, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 4 },
      { id: "clat-gk", name: "Current Affairs & GK", questionCount: 28, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 4 },
      { id: "clat-legal", name: "Legal Reasoning", questionCount: 32, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 4 },
      { id: "clat-logic", name: "Logical Reasoning", questionCount: 24, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 4 },
      { id: "clat-quant", name: "Quantitative Techniques", questionCount: 12, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 1, penaltyDen: 4 },
    ],
    difficultySummary:
      "120 Passage-based MCQ (5 sections) • 120 Marks • 120 min • +1 / -0.25.",
    aiPromptGuide:
      "Target Exam: CLAT (UG). +1 / -0.25 marking. Comprehension passage caselets across English, Legal, Logical, Current Affairs & Quant.",
  }),

  // 5. Custom & School Tuition
  makePreset({
    id: "custom",
    name: "Custom Institute Exam",
    shortName: "Custom Exam",
    category: "custom",
    deliveryMode: "HYBRID",
    languages: ["en", "ml", "bilingual"],
    defaultLanguageCode: "bilingual",
    totalQuestions: null,
    totalMarks: null,
    durationMinutes: 60,
    timerMode: "GLOBAL",
    questionTypes: ["MCQ", "MSQ", "NUMERICAL_VALUE", "PASSAGE_GROUP"],
    features: { virtualCalculator: false, allowCustomOverride: true },
    sections: [
      { id: "custom-sec-1", name: "Section 1", questionCount: 25, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 },
    ],
    difficultySummary:
      "Fully configurable sections, marks, negative fraction, timer mode, question types & delivery.",
    aiPromptGuide:
      "Target Exam: Custom Academy Assessment. Follow the exact section marks and question formats configured by the faculty.",
    questionMode: "mixed",
    defaultFormats: ["mcq", "fill_blank", "short", "essay"],
  }),
];

// Backward-compatible legacy presets (School Tuition, CBSE/ICSE, Tamil Nadu, old PSC/Ent IDs)
const LEGACY_PRESETS: ExamCoursePreset[] = [
  makePreset({
    id: "scert-sslc",
    name: "SCERT SSLC (Class 10)",
    shortName: "SCERT SSLC",
    category: "custom",
    deliveryMode: "OMR_PRINT",
    languages: ["ml", "en", "bilingual"],
    defaultLanguageCode: "ml",
    totalQuestions: null,
    totalMarks: null,
    durationMinutes: 90,
    questionTypes: ["MCQ"],
    features: { allowCustomOverride: true },
    sections: [{ id: "sslc-1", name: "SSLC Core", questionCount: 20, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 }],
    difficultySummary: "Kerala SCERT Class 10 Board & Tuition pattern (Mixed formats).",
    aiPromptGuide: "Target Exam: Kerala SCERT SSLC (Class 10). No negative marking.",
    questionMode: "mixed",
    defaultFormats: ["mcq", "fill_blank", "short", "essay"],
  }),
  makePreset({
    id: "scert-plusone",
    name: "SCERT Plus One (+1)",
    shortName: "Plus One",
    category: "custom",
    deliveryMode: "OMR_PRINT",
    languages: ["en", "ml"],
    defaultLanguageCode: "en",
    totalQuestions: null,
    totalMarks: null,
    durationMinutes: 90,
    questionTypes: ["MCQ", "NUMERICAL_VALUE"],
    features: { allowCustomOverride: true },
    sections: [{ id: "p1-1", name: "Plus One Core", questionCount: 25, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 }],
    difficultySummary: "Kerala DHSE Class 11 (+1) tuition & model tests.",
    aiPromptGuide: "Target Exam: Kerala SCERT Plus One (+1). No negative marking.",
    questionMode: "mixed",
    defaultFormats: ["mcq", "fill_blank", "short", "essay"],
  }),
  makePreset({
    id: "scert-plustwo",
    name: "SCERT Plus Two (+2)",
    shortName: "Plus Two",
    category: "custom",
    deliveryMode: "OMR_PRINT",
    languages: ["en", "ml"],
    defaultLanguageCode: "en",
    totalQuestions: null,
    totalMarks: null,
    durationMinutes: 120,
    questionTypes: ["MCQ", "NUMERICAL_VALUE"],
    features: { allowCustomOverride: true },
    sections: [{ id: "p2-1", name: "Plus Two Core", questionCount: 30, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 }],
    difficultySummary: "Kerala Higher Secondary (+2) board exam prep.",
    aiPromptGuide: "Target Exam: Kerala SCERT Plus Two (+2). No negative marking.",
    questionMode: "mixed",
    defaultFormats: ["mcq", "fill_blank", "short", "essay"],
  }),
  makePreset({
    id: "cbse-secondary",
    name: "CBSE / ICSE (Class 9–10)",
    shortName: "CBSE 9–10",
    category: "custom",
    deliveryMode: "OMR_PRINT",
    languages: ["en"],
    defaultLanguageCode: "en",
    totalQuestions: null,
    totalMarks: null,
    durationMinutes: 90,
    questionTypes: ["MCQ"],
    features: { allowCustomOverride: true },
    sections: [{ id: "cbse-1", name: "CBSE Board", questionCount: 25, questionType: "MCQ", marksPerCorrect: 1, penaltyNum: 0, penaltyDen: 1 }],
    difficultySummary: "Class 9–10 NCERT competency & board tests.",
    aiPromptGuide: "Target Exam: CBSE / ICSE Class 9–10. No negative marking.",
    questionMode: "mixed",
    defaultFormats: ["mcq", "fill_blank", "short", "essay"],
  }),
];

export const ALL_EXAM_PRESETS: ExamCoursePreset[] = [
  ...UNIVERSAL_EXAM_PRESETS,
  ...LEGACY_PRESETS,
];

export const EXAM_CATEGORIES: ExamCategoryGroup[] = [
  {
    id: "kerala_state",
    label: "Kerala State",
    subtitle: "PSC, KTET, KEAM, CUSAT, KLEE, CSEB",
    courses: UNIVERSAL_EXAM_PRESETS.filter((p) => p.category === "kerala_state"),
  },
  {
    id: "medical_engg",
    label: "Medical & Engg",
    subtitle: "NEET, JEE, GATE, IISER, BITSAT",
    courses: UNIVERSAL_EXAM_PRESETS.filter((p) => p.category === "medical_engg"),
  },
  {
    id: "central_govt",
    label: "Central Govt & UPSC",
    subtitle: "UPSC, SSC CGL, IBPS PO, RRB, NDA",
    courses: UNIVERSAL_EXAM_PRESETS.filter((p) => p.category === "central_govt"),
  },
  {
    id: "teaching_law_mgmt",
    label: "Teaching, Law & Mgmt",
    subtitle: "CUET, UGC NET, CTET, CAT, CLAT",
    courses: UNIVERSAL_EXAM_PRESETS.filter(
      (p) => p.category === "teaching_law_mgmt"
    ),
  },
  {
    id: "custom",
    label: "Custom & Tuition",
    subtitle: "Custom Exam & SCERT/CBSE",
    courses: [
      ...UNIVERSAL_EXAM_PRESETS.filter((p) => p.category === "custom"),
      ...LEGACY_PRESETS,
    ],
  },
];

export const COURSE_QUICK_PACKS: Array<{
  id: string;
  label: string;
  description: string;
  examIds: string[];
}> = [
  {
    id: "psc-govt",
    label: "PSC & Govt Jobs Pack",
    description: "Kerala PSC, CSEB, UPSC, SSC, RRB, IBPS PO, NDA",
    examIds: [
      "kerala-psc-omr",
      "cseb-coop-bank",
      "upsc-cse-gs1",
      "upsc-cse-csat",
      "ssc-cgl-tier1",
      "rrb-ntpc-cbt1",
      "rrb-ntpc-cbt2",
      "ibps-po-prelims",
      "nda-written",
    ],
  },
  {
    id: "neet-jee-keam",
    label: "NEET / JEE / KEAM Science Pack",
    description: "NEET UG, JEE Main, JEE Adv, KEAM Engg/Pharm, CUSAT, IAT, BITSAT, GATE",
    examIds: [
      "neet-ug",
      "jee-main-p1",
      "jee-advanced",
      "keam-engg",
      "keam-bpharm",
      "cusat-cat-101",
      "iiser-iat",
      "bitsat",
      "gate",
    ],
  },
  {
    id: "bank-ssc",
    label: "Bank & SSC Pack",
    description: "IBPS PO Prelims, SSC CGL Tier 1, RRB NTPC, CSEB Bank",
    examIds: [
      "ibps-po-prelims",
      "ssc-cgl-tier1",
      "rrb-ntpc-cbt1",
      "rrb-ntpc-cbt2",
      "cseb-coop-bank",
    ],
  },
  {
    id: "teaching-law-mgmt",
    label: "Teaching, Law & Mgmt Pack",
    description: "KTET, CTET, UGC NET, CUET UG, KLEE LLB, CLAT UG, CAT MBA",
    examIds: [
      "ktet-cat1",
      "ctet",
      "ugc-net",
      "cuet-ug",
      "klee-llb",
      "clat-ug",
      "cat-mba",
    ],
  },
];

export const DEFAULT_KERALA_CORE_IDS: string[] = [
  "kerala-psc-omr",
  "ktet-cat1",
  "neet-ug",
  "jee-main-p1",
  "keam-engg",
  "cseb-coop-bank",
  "scert-sslc",
  "custom",
];

const LEGACY_PRESET_ALIASES: Record<string, string> = {
  "psc-ldc": "kerala-psc-omr",
  "psc-lgs": "kerala-psc-omr",
  "psc-veo": "kerala-psc-omr",
  "psc-degree": "kerala-psc-omr",
  "ent-neet": "neet-ug",
  "ent-jee": "jee-main-p1",
  "scert-keam": "keam-engg",
  "cg-ssc": "ssc-cgl-tier1",
  "cg-rrb": "rrb-ntpc-cbt1",
  "cg-bank": "ibps-po-prelims",
  "cbse-middle": "cbse-secondary",
  "cbse-senior": "cbse-secondary",
  "tn-tnpsc": "kerala-psc-omr",
  "tn-tnusrb": "kerala-psc-omr",
  "tn-tntet": "ktet-cat1",
};

const CATEGORY_ALIASES: Record<string, PresetCategory> = {
  "kerala-psc": "kerala_state",
  "school-tuition": "custom",
  "cbse-icse": "custom",
  entrance: "medical_engg",
  "national-exams": "central_govt",
  "tamil-nadu": "kerala_state",
  "scert-school": "custom",
  "central-govt": "central_govt",
};

export function resolvePresetIdAlias(id?: string | null): string {
  if (!id) return UNIVERSAL_EXAM_PRESETS[0].id;
  return LEGACY_PRESET_ALIASES[id] || id;
}

export function getExamPresetById(
  id?: string | null,
  customPresets?: UniversalExamPreset[]
): ExamCoursePreset {
  if (!id) return ALL_EXAM_PRESETS[0];
  const direct = ALL_EXAM_PRESETS.find((p) => p.id === id);
  if (direct) return direct;

  if (Array.isArray(customPresets)) {
    const customMatch = customPresets.find((c) => c.id === id);
    if (customMatch) {
      return makePreset({
        ...customMatch,
        difficultySummary: customMatch.difficultySummary || "Custom Institute Preset",
        aiPromptGuide:
          customMatch.aiPromptGuide ||
          `Target Exam: ${customMatch.name}. Follow institute sections and marking scheme.`,
      });
    }
  }

  const aliased = LEGACY_PRESET_ALIASES[id];
  if (aliased) {
    return (
      ALL_EXAM_PRESETS.find((p) => p.id === aliased) || ALL_EXAM_PRESETS[0]
    );
  }
  return ALL_EXAM_PRESETS[0];
}

export function getCategoryById(id?: string | null): ExamCategoryGroup {
  if (!id) return EXAM_CATEGORIES[0];
  const resolved = CATEGORY_ALIASES[id] || id;
  return EXAM_CATEGORIES.find((c) => c.id === resolved) || EXAM_CATEGORIES[0];
}
