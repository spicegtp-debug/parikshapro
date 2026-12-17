import { ExamLanguage } from "@/types/pariksha";

export type ExamCategoryId =
  | "kerala-psc"
  | "scert-school"
  | "central-govt"
  | "tamil-nadu";

export interface ExamCoursePreset {
  id: string;
  categoryId: ExamCategoryId;
  categoryLabel: string;
  name: string;
  shortBadge: string;
  questionMode: "mcq" | "mixed";
  positiveMark: number;
  negativeMark: number;
  markingLabel: string;
  defaultLanguage: ExamLanguage;
  difficultySummary: string;
  aiPromptGuide: string;
}

export interface ExamCategoryGroup {
  id: ExamCategoryId;
  label: string;
  subtitle: string;
  courses: ExamCoursePreset[];
}

export const EXAM_CATEGORIES: ExamCategoryGroup[] = [
  {
    id: "kerala-psc",
    label: "Kerala PSC",
    subtitle: "+1 / -0.33 Negative Marking",
    courses: [
      {
        id: "psc-ldc",
        categoryId: "kerala-psc",
        categoryLabel: "Kerala PSC",
        name: "LDC (Lower Division Clerk)",
        shortBadge: "+1 / -0.33",
        questionMode: "mcq",
        positiveMark: 1,
        negativeMark: 0.33,
        markingLabel: "+1 / -0.33",
        defaultLanguage: "Malayalam",
        difficultySummary:
          "10th-level Kerala PSC LDC standard with SCERT facts, Kerala Renaissance & 25% statement MCQs.",
        aiPromptGuide: `Target Exam: Kerala PSC LDC (Lower Division Clerk - 10th/SSLC Level).
- Difficulty: Moderate-to-tricky Kerala PSC 10th-level standard.
- Subject Focus: Kerala Renaissance, Kerala & Indian Geography, Indian Constitution, SCERT Class 5-10 Science & Social Science, Simple Arithmetic/Mental Ability, and General Malayalam/English.
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 1) with 4 distinct options A, B, C, D.
- Include ~25-30% Kerala PSC Statement-type MCQs ((i), (ii) verification) and tricky close distractors.
- Marking Rule: +1 mark for correct, -0.33 negative marking.`,
      },
      {
        id: "psc-lgs",
        categoryId: "kerala-psc",
        categoryLabel: "Kerala PSC",
        name: "LGS (Last Grade Servants)",
        shortBadge: "+1 / -0.33",
        questionMode: "mcq",
        positiveMark: 1,
        negativeMark: 0.33,
        markingLabel: "+1 / -0.33",
        defaultLanguage: "Malayalam",
        difficultySummary:
          "7th-10th basic Kerala PSC LGS standard with direct factual GK & everyday science.",
        aiPromptGuide: `Target Exam: Kerala PSC LGS (Last Grade Servants - 7th/Basic Level).
- Difficulty: Clear, direct foundational level (easier than LDC/Degree).
- Subject Focus: Basic Kerala History & Geography, National Symbols, Everyday Science, Public Health, Current Affairs, and Simple Arithmetic.
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 1) with crisp, direct stems and 4 options A, B, C, D.
- Marking Rule: +1 mark for correct, -0.33 negative marking.`,
      },
      {
        id: "psc-veo",
        categoryId: "kerala-psc",
        categoryLabel: "Kerala PSC",
        name: "VEO & Technical Asst.",
        shortBadge: "+1 / -0.33",
        questionMode: "mcq",
        positiveMark: 1,
        negativeMark: 0.33,
        markingLabel: "+1 / -0.33",
        defaultLanguage: "Malayalam",
        difficultySummary:
          "Panchayati Raj, Rural Development, Applied Science & Quantitative Aptitude.",
        aiPromptGuide: `Target Exam: Kerala PSC VEO (Village Extension Officer) & Technical Assistant.
- Difficulty: Moderate-high PSC standard.
- Subject Focus: Panchayati Raj & Local Self Government (Kerala), Rural Development Schemes, Applied Science, Quantitative Aptitude, and Kerala Economy/GK (or Technical concepts if present in input).
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 1) with ~30% statement-type MCQs.
- Marking Rule: +1 mark for correct, -0.33 negative marking.`,
      },
      {
        id: "psc-degree",
        categoryId: "kerala-psc",
        categoryLabel: "Kerala PSC",
        name: "Degree Level Prelims",
        shortBadge: "+1 / -0.33",
        questionMode: "mcq",
        positiveMark: 1,
        negativeMark: 0.33,
        markingLabel: "+1 / -0.33",
        defaultLanguage: "Malayalam",
        difficultySummary:
          "High-difficulty analytical PSC Prelims with 45%+ multi-statement & assertion MCQs.",
        aiPromptGuide: `Target Exam: Kerala PSC Degree Level Preliminary Exam (KAS / Secretariat Assistant / SI Level).
- Difficulty: High analytical rigor matching recent Kerala PSC Degree Prelims.
- Subject Focus: Deep Indian Polity & Constitutional Amendments, Modern Indian & Kerala History chronology, Indian Economy, Environment, Science & Technology, and Logical Reasoning.
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 1). At least 45% MUST be multi-statement (i), (ii), (iii) or assertion-reason MCQs testing conceptual traps.
- Marking Rule: +1 mark for correct, -0.33 negative marking.`,
      },
    ],
  },
  {
    id: "scert-school",
    label: "SCERT / School",
    subtitle: "Kerala Board & Entrance",
    courses: [
      {
        id: "scert-sslc",
        categoryId: "scert-school",
        categoryLabel: "SCERT / School",
        name: "SSLC",
        shortBadge: "Obj + Short + Essay",
        questionMode: "mixed",
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "No Negative",
        defaultLanguage: "Malayalam",
        difficultySummary:
          "Kerala SCERT Class 10 Board pattern: Objective (1m), Short Answer (2-3m) & Essay (5m).",
        aiPromptGuide: `Target Exam: Kerala SCERT SSLC (Class 10 Board / Tuition Exam).
- Difficulty: Class 10 SCERT textbook level.
- Subject Focus: Core Class 10 Kerala SCERT syllabus concepts, textbook activities, definitions, and diagrams/examples.
- Format: Mix ~60% Objective MCQs ("questionType": "mcq", "marks": 1), ~25% Short Answer ("questionType": "short", "marks": 2 or 3), and ~15% Essay ("questionType": "essay", "marks": 5).
- For "short" and "essay", set "options": {"A": "", "B": "", "C": "", "D": ""}, put the concise model answer key in "correctAnswer", and put the SCERT evaluation rubric in "explanation".
- Marking Rule: No negative marking.`,
      },
      {
        id: "scert-plustwo",
        categoryId: "scert-school",
        categoryLabel: "SCERT / School",
        name: "Plus Two",
        shortBadge: "Obj + Short + Essay",
        questionMode: "mixed",
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "No Negative",
        defaultLanguage: "English",
        difficultySummary:
          "Kerala Higher Secondary (+1/+2) conceptual, numerical & structured descriptive paper.",
        aiPromptGuide: `Target Exam: Kerala DHSE / SCERT Plus Two (+1 / +2 Higher Secondary) Exam.
- Difficulty: Class 11-12 Higher Secondary Board standard.
- Subject Focus: Conceptual clarity, numerical problems, laws/derivations, and structured analytical answers from the provided material.
- Format: Mix ~60% Objective MCQs ("questionType": "mcq", "marks": 1), ~25% Short Answer ("questionType": "short", "marks": 2 or 3), and ~15% Essay ("questionType": "essay", "marks": 5).
- For "short" and "essay", set "options": {"A": "", "B": "", "C": "", "D": ""}, put the model answer key in "correctAnswer", and put the marking rubric in "explanation".
- Marking Rule: No negative marking.`,
      },
      {
        id: "scert-keam",
        categoryId: "scert-school",
        categoryLabel: "SCERT / School",
        name: "KEAM",
        shortBadge: "+4 / -1",
        questionMode: "mcq",
        positiveMark: 4,
        negativeMark: 1,
        markingLabel: "+4 / -1",
        defaultLanguage: "English",
        difficultySummary:
          "Kerala Engineering/Pharmacy Entrance MCQs (+4 / -1) with numerical & conceptual problem solving.",
        aiPromptGuide: `Target Exam: KEAM (Kerala Engineering, Architecture & Medical / Pharmacy Entrance Exam).
- Difficulty: Competitive Class 11-12 entrance level (JEE-Main / KEAM speed & accuracy).
- Subject Focus: Physics, Chemistry, and Mathematics numericals, formula applications, reaction mechanisms, and multi-concept MCQs.
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 4) with 4 sharp numerical or conceptual options A, B, C, D.
- Marking Rule: +4 marks for correct, -1 negative marking.`,
      },
    ],
  },
  {
    id: "central-govt",
    label: "Central Govt",
    subtitle: "SSC, Banking & Railways",
    courses: [
      {
        id: "cg-ssc",
        categoryId: "central-govt",
        categoryLabel: "Central Govt",
        name: "SSC (CGL, CHSL, MTS)",
        shortBadge: "+2 / -0.5",
        questionMode: "mcq",
        positiveMark: 2,
        negativeMark: 0.5,
        markingLabel: "+2 / -0.5",
        defaultLanguage: "English",
        difficultySummary:
          "TCS-pattern SSC Tier-I MCQs on Quant, Reasoning, Static GK, Polity & English.",
        aiPromptGuide: `Target Exam: SSC (CGL, CHSL, MTS) Central Govt Exam.
- Difficulty: Modern TCS-pattern SSC Tier-I standard.
- Subject Focus: Quantitative Aptitude, General Intelligence & Reasoning, General Awareness (Polity, History, Geography, NCERT Science, Static GK, Current Affairs), and English Grammar/Vocabulary.
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 2) with 4 options A, B, C, D.
- Marking Rule: +2 marks for correct, -0.5 negative marking.`,
      },
      {
        id: "cg-bank",
        categoryId: "central-govt",
        categoryLabel: "Central Govt",
        name: "Bank Exams",
        shortBadge: "+1 / -0.25",
        questionMode: "mcq",
        positiveMark: 1,
        negativeMark: 0.25,
        markingLabel: "+1 / -0.25",
        defaultLanguage: "English",
        difficultySummary:
          "IBPS / SBI PO & Clerk standard covering Banking Awareness, DI, Reasoning & English.",
        aiPromptGuide: `Target Exam: Bank Exams (IBPS PO/Clerk, SBI PO/Clerk, RRB Scale-I).
- Difficulty: Moderate-to-high IBPS/SBI standard.
- Subject Focus: Banking & Financial Awareness, RBI Monetary Policy, Quantitative Aptitude/Data Interpretation, Logical Reasoning, and Reading/Grammar Accuracy.
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 1) with 4 options A, B, C, D.
- Marking Rule: +1 mark for correct, -0.25 negative marking.`,
      },
      {
        id: "cg-rrb",
        categoryId: "central-govt",
        categoryLabel: "Central Govt",
        name: "Railways (RRB)",
        shortBadge: "+1 / -0.33",
        questionMode: "mcq",
        positiveMark: 1,
        negativeMark: 0.33,
        markingLabel: "+1 / -0.33",
        defaultLanguage: "English",
        difficultySummary:
          "RRB NTPC / Group D / ALP MCQs emphasizing NCERT Science, Arithmetic & Railway GK.",
        aiPromptGuide: `Target Exam: Indian Railways (RRB NTPC, Group D, ALP/Technician).
- Difficulty: Speed-oriented RRB CBT standard.
- Subject Focus: NCERT Class 9-10 General Science (Physics, Chemistry, Biology), Indian Railways History & Current Affairs, Arithmetic, and General Intelligence.
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 1) with 4 options A, B, C, D.
- Marking Rule: +1 mark for correct, -0.33 negative marking.`,
      },
    ],
  },
  {
    id: "tamil-nadu",
    label: "Tamil Nadu (Future-Ready)",
    subtitle: "TNPSC, TNUSRB & TNTET",
    courses: [
      {
        id: "tn-tnpsc",
        categoryId: "tamil-nadu",
        categoryLabel: "Tamil Nadu",
        name: "TNPSC (Group 2, 2A, 4)",
        shortBadge: "+1.5 / No Neg",
        questionMode: "mcq",
        positiveMark: 1.5,
        negativeMark: 0,
        markingLabel: "+1.5 / 0",
        defaultLanguage: "Tamil",
        difficultySummary:
          "Samacheer Kalvi standard covering Unit 8/9, Thirukkural, Polity & Match/Statement MCQs.",
        aiPromptGuide: `Target Exam: TNPSC Group 2, 2A & Group 4 (Tamil Nadu Public Service Commission).
- Difficulty: Authentic Samacheer Kalvi (Class 6-12) TNPSC standard.
- Subject Focus: History & Culture of Tamil Nadu (Unit 8), Development Administration in Tamil Nadu (Unit 9), Thirukkural & Tamil Literature, Indian Polity, Economy, Geography, and Aptitude.
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 1.5). Include Statement-type and Match-the-following style MCQs.
- Marking Rule: +1.5 marks per question, NO negative marking.`,
      },
      {
        id: "tn-tnusrb",
        categoryId: "tamil-nadu",
        categoryLabel: "Tamil Nadu",
        name: "TNUSRB SI",
        shortBadge: "+1 / No Neg",
        questionMode: "mcq",
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "+1 / 0",
        defaultLanguage: "Tamil",
        difficultySummary:
          "TNUSRB Sub-Inspector GK (Samacheer Kalvi) + Psychology & Logical Reasoning MCQs.",
        aiPromptGuide: `Target Exam: TNUSRB SI (Tamil Nadu Uniformed Services Recruitment Board - Sub-Inspector).
- Difficulty: Moderate-high police recruitment standard.
- Subject Focus: General Knowledge (Samacheer Kalvi Physics, Chemistry, Biology, History, Polity, Current Affairs) and Psychology / Logical Reasoning & Communication Skills.
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 1) with 4 options A, B, C, D.
- Marking Rule: No negative marking.`,
      },
      {
        id: "tn-tntet",
        categoryId: "tamil-nadu",
        categoryLabel: "Tamil Nadu",
        name: "TNTET",
        shortBadge: "+1 / No Neg",
        questionMode: "mcq",
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "+1 / 0",
        defaultLanguage: "Tamil",
        difficultySummary:
          "Tamil Nadu Teacher Eligibility Test on Child Pedagogy, Educational Psychology & Core Subjects.",
        aiPromptGuide: `Target Exam: TNTET (Tamil Nadu Teacher Eligibility Test - Paper I & II).
- Difficulty: Teaching aptitude & Samacheer Kalvi conceptual standard.
- Subject Focus: Child Development & Pedagogy (Piaget, Vygotsky, Bloom's Taxonomy, Inclusive Education), Language Pedagogy, Mathematics/Science/Social Science teaching concepts.
- Format: Every question MUST be an MCQ ("questionType": "mcq", "marks": 1) with 4 options A, B, C, D.
- Marking Rule: +1 mark per question, NO negative marking.`,
      },
    ],
  },
];

export const ALL_EXAM_PRESETS: ExamCoursePreset[] = EXAM_CATEGORIES.flatMap(
  (c) => c.courses
);

export function getExamPresetById(id?: string | null): ExamCoursePreset {
  if (!id) return ALL_EXAM_PRESETS[0];
  return ALL_EXAM_PRESETS.find((p) => p.id === id) || ALL_EXAM_PRESETS[0];
}

export function getCategoryById(id?: string | null): ExamCategoryGroup {
  if (!id) return EXAM_CATEGORIES[0];
  return EXAM_CATEGORIES.find((c) => c.id === id) || EXAM_CATEGORIES[0];
}
