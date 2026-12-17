import { ExamLanguage, QuestionType } from "@/types/pariksha";

export type ExamCategoryId =
  | "kerala-psc"
  | "school-tuition"
  | "cbse-icse"
  | "entrance"
  | "national-exams"
  | "tamil-nadu";

export interface ExamCoursePreset {
  id: string;
  categoryId: ExamCategoryId;
  categoryLabel: string;
  name: string;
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
  id: ExamCategoryId;
  label: string;
  subtitle: string;
  courses: ExamCoursePreset[];
}

export const EXAM_CATEGORIES: ExamCategoryGroup[] = [
  {
    id: "kerala-psc",
    label: "Kerala PSC",
    subtitle: "LDC, LGS, VEO & Degree",
    courses: [
      {
        id: "psc-ldc",
        categoryId: "kerala-psc",
        categoryLabel: "Kerala PSC",
        name: "LDC (Lower Division Clerk)",
        shortBadge: "+1 / -0.33",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 1,
        negativeMark: 0.33,
        markingLabel: "+1 / -0.33",
        defaultLanguage: "Malayalam",
        difficultySummary:
          "10th-level Kerala PSC LDC standard with SCERT facts, Kerala Renaissance & 25% statement MCQs.",
        aiPromptGuide: `Target Exam: Kerala PSC LDC (Lower Division Clerk - 10th/SSLC Level).
- Difficulty: Moderate-to-tricky Kerala PSC 10th-level standard.
- Subject Focus: Kerala Renaissance, Kerala & Indian Geography, Indian Constitution, SCERT Class 5-10 Science & Social Science, Simple Arithmetic/Mental Ability, and General Malayalam/English.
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
        defaultFormats: ["mcq"],
        positiveMark: 1,
        negativeMark: 0.33,
        markingLabel: "+1 / -0.33",
        defaultLanguage: "Malayalam",
        difficultySummary:
          "7th-10th basic Kerala PSC LGS standard with direct factual GK & everyday science.",
        aiPromptGuide: `Target Exam: Kerala PSC LGS (Last Grade Servants - 7th/Basic Level).
- Difficulty: Clear, direct foundational level (easier than LDC/Degree).
- Subject Focus: Basic Kerala History & Geography, National Symbols, Everyday Science, Public Health, Current Affairs, and Simple Arithmetic.
- Marking Rule: +1 mark for correct, -0.33 negative marking.`,
      },
      {
        id: "psc-veo",
        categoryId: "kerala-psc",
        categoryLabel: "Kerala PSC",
        name: "VEO & Technical Asst.",
        shortBadge: "+1 / -0.33",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 1,
        negativeMark: 0.33,
        markingLabel: "+1 / -0.33",
        defaultLanguage: "Malayalam",
        difficultySummary:
          "Panchayati Raj, Rural Development, Applied Science & Quantitative Aptitude.",
        aiPromptGuide: `Target Exam: Kerala PSC VEO (Village Extension Officer) & Technical Assistant.
- Difficulty: Moderate-high PSC standard.
- Subject Focus: Panchayati Raj & Local Self Government (Kerala), Rural Development Schemes, Applied Science, Quantitative Aptitude, and Kerala Economy/GK (or Technical concepts if present in input).
- Marking Rule: +1 mark for correct, -0.33 negative marking.`,
      },
      {
        id: "psc-degree",
        categoryId: "kerala-psc",
        categoryLabel: "Kerala PSC",
        name: "Degree Level Prelims",
        shortBadge: "+1 / -0.33",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 1,
        negativeMark: 0.33,
        markingLabel: "+1 / -0.33",
        defaultLanguage: "Malayalam",
        difficultySummary:
          "High-difficulty analytical PSC Prelims with 45%+ multi-statement & assertion MCQs.",
        aiPromptGuide: `Target Exam: Kerala PSC Degree Level Preliminary Exam (KAS / Secretariat Assistant / SI Level).
- Difficulty: High analytical rigor matching recent Kerala PSC Degree Prelims.
- Subject Focus: Deep Indian Polity & Constitutional Amendments, Modern Indian & Kerala History chronology, Indian Economy, Environment, Science & Technology, and Logical Reasoning.
- At least 45% of MCQs MUST be multi-statement (i), (ii), (iii) or assertion-reason questions testing conceptual traps.
- Marking Rule: +1 mark for correct, -0.33 negative marking.`,
      },
    ],
  },
  {
    id: "school-tuition",
    label: "School Tuition",
    subtitle: "SCERT SSLC, +1 & +2",
    courses: [
      {
        id: "scert-sslc",
        categoryId: "school-tuition",
        categoryLabel: "School Tuition",
        name: "SCERT SSLC (Class 10)",
        shortBadge: "Mixed • Board",
        questionMode: "mixed",
        defaultFormats: ["mcq", "fill_blank", "short", "essay"],
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "No Negative",
        defaultLanguage: "Malayalam",
        difficultySummary:
          "Kerala SCERT Class 10 Board & Tuition pattern: Objective, Fill Blanks, Short (2m) & Essay (5m).",
        aiPromptGuide: `Target Exam: Kerala SCERT SSLC (Class 10 Board / Tuition Exam).
- Difficulty: Class 10 SCERT textbook & A+ tuition standard.
- Subject Focus: Core Class 10 Kerala SCERT syllabus concepts, textbook activities, definitions, equations, and diagrams/examples.
- Marking Rule: No negative marking.`,
      },
      {
        id: "scert-plusone",
        categoryId: "school-tuition",
        categoryLabel: "School Tuition",
        name: "SCERT Plus One (+1)",
        shortBadge: "Mixed • +1",
        questionMode: "mixed",
        defaultFormats: ["mcq", "fill_blank", "short", "essay"],
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "No Negative",
        defaultLanguage: "English",
        difficultySummary:
          "Kerala DHSE Class 11 (+1) foundational conceptual, numerical & descriptive tuition tests.",
        aiPromptGuide: `Target Exam: Kerala DHSE / SCERT Plus One (Class 11 Higher Secondary) Tuition & Exam.
- Difficulty: Class 11 Higher Secondary Board standard.
- Subject Focus: Foundational laws, derivations, numerical problems, definitions, and structured analytical questions from the material.
- Marking Rule: No negative marking.`,
      },
      {
        id: "scert-plustwo",
        categoryId: "school-tuition",
        categoryLabel: "School Tuition",
        name: "SCERT Plus Two (+2)",
        shortBadge: "Mixed • +2",
        questionMode: "mixed",
        defaultFormats: ["mcq", "fill_blank", "short", "essay"],
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "No Negative",
        defaultLanguage: "English",
        difficultySummary:
          "Kerala Higher Secondary (+2) board exam prep with conceptual, numerical & essay questions.",
        aiPromptGuide: `Target Exam: Kerala DHSE / SCERT Plus Two (Class 12 Higher Secondary) Board Exam.
- Difficulty: Class 12 Higher Secondary Board standard.
- Subject Focus: Core derivations, numerical problems, chemical equations, biological processes, and structured board-style descriptive answers.
- Marking Rule: No negative marking.`,
      },
    ],
  },
  {
    id: "cbse-icse",
    label: "CBSE / ICSE",
    subtitle: "Class 6–12 Boards",
    courses: [
      {
        id: "cbse-middle",
        categoryId: "cbse-icse",
        categoryLabel: "CBSE / ICSE",
        name: "CBSE / ICSE (Class 6–8)",
        shortBadge: "NCERT / ICSE",
        questionMode: "mixed",
        defaultFormats: ["mcq", "fill_blank", "short", "essay"],
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "No Negative",
        defaultLanguage: "English",
        difficultySummary:
          "Class 6–8 NCERT & ICSE tuition worksheets: MCQs, Fill in the Blanks, Short & Long answers.",
        aiPromptGuide: `Target Exam: CBSE / ICSE Middle School (Class 6 to 8) Tuition & Unit Test.
- Difficulty: Clear, conceptual NCERT / ICSE Class 6–8 level.
- Subject Focus: Foundational Science, Mathematics, Social Studies, and English concepts with real-life examples and textbook definitions.
- Marking Rule: No negative marking.`,
      },
      {
        id: "cbse-secondary",
        categoryId: "cbse-icse",
        categoryLabel: "CBSE / ICSE",
        name: "CBSE / ICSE (Class 9–10)",
        shortBadge: "Competency + Board",
        questionMode: "mixed",
        defaultFormats: ["mcq", "fill_blank", "short", "essay"],
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "No Negative",
        defaultLanguage: "English",
        difficultySummary:
          "Class 9–10 NCERT competency-based MCQs, Assertion-Reason, Short (2m) & Case/Long (5m).",
        aiPromptGuide: `Target Exam: CBSE / ICSE Secondary School (Class 9 & 10 Board Pattern).
- Difficulty: CBSE/ICSE Class 10 competency & board standard.
- Subject Focus: NCERT conceptual application, assertion-reasoning, formulas/numericals, balanced equations, and structured step-marked answers.
- Marking Rule: No negative marking.`,
      },
      {
        id: "cbse-senior",
        categoryId: "cbse-icse",
        categoryLabel: "CBSE / ICSE",
        name: "CBSE / ISC (Class 11–12)",
        shortBadge: "Senior Secondary",
        questionMode: "mixed",
        defaultFormats: ["mcq", "short", "essay"],
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "No Negative",
        defaultLanguage: "English",
        difficultySummary:
          "Class 11–12 CBSE/ISC Senior Secondary analytical, case-study & derivation questions.",
        aiPromptGuide: `Target Exam: CBSE / ISC Senior Secondary (Class 11 & 12 Board Exam).
- Difficulty: Senior Secondary Board analytical rigor.
- Subject Focus: Multi-step numericals, proofs/derivations, case-based questions, and high-weightage conceptual explanations.
- Marking Rule: No negative marking.`,
      },
    ],
  },
  {
    id: "entrance",
    label: "Entrance",
    subtitle: "NEET, JEE & KEAM",
    courses: [
      {
        id: "ent-neet",
        categoryId: "entrance",
        categoryLabel: "Entrance",
        name: "NEET (Medical UG)",
        shortBadge: "+4 / -1",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 4,
        negativeMark: 1,
        markingLabel: "+4 / -1",
        defaultLanguage: "English",
        difficultySummary:
          "NTA NEET UG NCERT line-by-line MCQs (+4 / -1) in Biology, Chemistry & Physics.",
        aiPromptGuide: `Target Exam: NEET (National Eligibility cum Entrance Test - UG).
- Difficulty: NTA NEET competitive medical entrance standard.
- Subject Focus: NCERT Biology (line-by-line diagrams & physiology), Chemistry (Organic/Inorganic/Physical numericals), and Physics problem solving including Statement I & II / Assertion-Reason MCQs.
- Marking Rule: +4 marks for correct, -1 negative marking.`,
      },
      {
        id: "ent-jee",
        categoryId: "entrance",
        categoryLabel: "Entrance",
        name: "JEE Main (Engineering)",
        shortBadge: "+4 / -1",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 4,
        negativeMark: 1,
        markingLabel: "+4 / -1",
        defaultLanguage: "English",
        difficultySummary:
          "NTA JEE Main analytical PCM problems (+4 / -1) testing multi-concept speed & accuracy.",
        aiPromptGuide: `Target Exam: JEE Main (Joint Entrance Examination - Engineering).
- Difficulty: High analytical NTA JEE Main Physics, Chemistry & Mathematics standard.
- Subject Focus: Multi-concept numerical derivations, graphs, calculus/algebra applications, reaction mechanisms, and close numerical distractors.
- Marking Rule: +4 marks for correct, -1 negative marking.`,
      },
      {
        id: "scert-keam",
        categoryId: "entrance",
        categoryLabel: "Entrance",
        name: "KEAM (Kerala Engg/Pharm)",
        shortBadge: "+4 / -1",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 4,
        negativeMark: 1,
        markingLabel: "+4 / -1",
        defaultLanguage: "English",
        difficultySummary:
          "Kerala Engineering & Pharmacy Entrance MCQs (+4 / -1) with speed numericals & concept traps.",
        aiPromptGuide: `Target Exam: KEAM (Kerala Engineering, Architecture & Medical / Pharmacy Entrance Exam).
- Difficulty: Competitive Class 11-12 entrance level (speed & accuracy).
- Subject Focus: Physics, Chemistry, and Mathematics numericals, formula applications, reaction mechanisms, and multi-concept MCQs.
- Marking Rule: +4 marks for correct, -1 negative marking.`,
      },
    ],
  },
  {
    id: "national-exams",
    label: "National Exams",
    subtitle: "SSC, RRB & Banking",
    courses: [
      {
        id: "cg-ssc",
        categoryId: "national-exams",
        categoryLabel: "National Exams",
        name: "SSC (CGL, CHSL, MTS)",
        shortBadge: "+2 / -0.5",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 2,
        negativeMark: 0.5,
        markingLabel: "+2 / -0.5",
        defaultLanguage: "English",
        difficultySummary:
          "TCS-pattern SSC Tier-I MCQs on Quant, Reasoning, Static GK, Polity & English.",
        aiPromptGuide: `Target Exam: SSC (CGL, CHSL, MTS) National Exam.
- Difficulty: Modern TCS-pattern SSC Tier-I standard.
- Subject Focus: Quantitative Aptitude, General Intelligence & Reasoning, General Awareness (Polity, History, Geography, NCERT Science, Static GK, Current Affairs), and English Grammar/Vocabulary.
- Marking Rule: +2 marks for correct, -0.5 negative marking.`,
      },
      {
        id: "cg-rrb",
        categoryId: "national-exams",
        categoryLabel: "National Exams",
        name: "Railways (RRB NTPC / Group D)",
        shortBadge: "+1 / -0.33",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 1,
        negativeMark: 0.33,
        markingLabel: "+1 / -0.33",
        defaultLanguage: "English",
        difficultySummary:
          "RRB NTPC / Group D / ALP MCQs emphasizing NCERT Science, Arithmetic & Railway GK.",
        aiPromptGuide: `Target Exam: Indian Railways (RRB NTPC, Group D, ALP/Technician).
- Difficulty: Speed-oriented RRB CBT standard.
- Subject Focus: NCERT Class 9-10 General Science (Physics, Chemistry, Biology), Indian Railways History & Current Affairs, Arithmetic, and General Intelligence.
- Marking Rule: +1 mark for correct, -0.33 negative marking.`,
      },
      {
        id: "cg-bank",
        categoryId: "national-exams",
        categoryLabel: "National Exams",
        name: "Banking (IBPS / SBI PO & Clerk)",
        shortBadge: "+1 / -0.25",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 1,
        negativeMark: 0.25,
        markingLabel: "+1 / -0.25",
        defaultLanguage: "English",
        difficultySummary:
          "IBPS / SBI PO & Clerk standard covering Banking Awareness, DI, Reasoning & English.",
        aiPromptGuide: `Target Exam: Bank Exams (IBPS PO/Clerk, SBI PO/Clerk, RRB Scale-I).
- Difficulty: Moderate-to-high IBPS/SBI standard.
- Subject Focus: Banking & Financial Awareness, RBI Monetary Policy, Quantitative Aptitude/Data Interpretation, Logical Reasoning, and Reading/Grammar Accuracy.
- Marking Rule: +1 mark for correct, -0.25 negative marking.`,
      },
    ],
  },
  {
    id: "tamil-nadu",
    label: "Tamil Nadu",
    subtitle: "TNPSC, TNUSRB & TNTET",
    courses: [
      {
        id: "tn-tnpsc",
        categoryId: "tamil-nadu",
        categoryLabel: "Tamil Nadu",
        name: "TNPSC (Group 2, 2A, 4)",
        shortBadge: "+1.5 / No Neg",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 1.5,
        negativeMark: 0,
        markingLabel: "+1.5 / 0",
        defaultLanguage: "Tamil",
        difficultySummary:
          "Samacheer Kalvi standard covering Unit 8/9, Thirukkural, Polity & Match/Statement MCQs.",
        aiPromptGuide: `Target Exam: TNPSC Group 2, 2A & Group 4 (Tamil Nadu Public Service Commission).
- Difficulty: Authentic Samacheer Kalvi (Class 6-12) TNPSC standard.
- Subject Focus: History & Culture of Tamil Nadu (Unit 8), Development Administration in Tamil Nadu (Unit 9), Thirukkural & Tamil Literature, Indian Polity, Economy, Geography, and Aptitude.
- Marking Rule: +1.5 marks per question, NO negative marking.`,
      },
      {
        id: "tn-tnusrb",
        categoryId: "tamil-nadu",
        categoryLabel: "Tamil Nadu",
        name: "TNUSRB SI",
        shortBadge: "+1 / No Neg",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "+1 / 0",
        defaultLanguage: "Tamil",
        difficultySummary:
          "TNUSRB Sub-Inspector GK (Samacheer Kalvi) + Psychology & Logical Reasoning MCQs.",
        aiPromptGuide: `Target Exam: TNUSRB SI (Tamil Nadu Uniformed Services Recruitment Board - Sub-Inspector).
- Difficulty: Moderate-high police recruitment standard.
- Subject Focus: General Knowledge (Samacheer Kalvi Physics, Chemistry, Biology, History, Polity, Current Affairs) and Psychology / Logical Reasoning & Communication Skills.
- Marking Rule: No negative marking.`,
      },
      {
        id: "tn-tntet",
        categoryId: "tamil-nadu",
        categoryLabel: "Tamil Nadu",
        name: "TNTET",
        shortBadge: "+1 / No Neg",
        questionMode: "mcq",
        defaultFormats: ["mcq"],
        positiveMark: 1,
        negativeMark: 0,
        markingLabel: "+1 / 0",
        defaultLanguage: "Tamil",
        difficultySummary:
          "Tamil Nadu Teacher Eligibility Test on Child Pedagogy, Educational Psychology & Core Subjects.",
        aiPromptGuide: `Target Exam: TNTET (Tamil Nadu Teacher Eligibility Test - Paper I & II).
- Difficulty: Teaching aptitude & Samacheer Kalvi conceptual standard.
- Subject Focus: Child Development & Pedagogy (Piaget, Vygotsky, Bloom's Taxonomy, Inclusive Education), Language Pedagogy, Mathematics/Science/Social Science teaching concepts.
- Marking Rule: +1 mark per question, NO negative marking.`,
      },
    ],
  },
];

export const ALL_EXAM_PRESETS: ExamCoursePreset[] = EXAM_CATEGORIES.flatMap(
  (c) => c.courses
);

const CATEGORY_ALIASES: Record<string, ExamCategoryId> = {
  "scert-school": "school-tuition",
  "central-govt": "national-exams",
};

export function getExamPresetById(id?: string | null): ExamCoursePreset {
  if (!id) return ALL_EXAM_PRESETS[0];
  return ALL_EXAM_PRESETS.find((p) => p.id === id) || ALL_EXAM_PRESETS[0];
}

export function getCategoryById(id?: string | null): ExamCategoryGroup {
  if (!id) return EXAM_CATEGORIES[0];
  const resolved = CATEGORY_ALIASES[id] || id;
  return EXAM_CATEGORIES.find((c) => c.id === resolved) || EXAM_CATEGORIES[0];
}
