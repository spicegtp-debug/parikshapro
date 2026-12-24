import {
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { createExcelFileBuffer, type CellValue } from "excel-bridge";
import {
  resolveBilingualSides,
  runDeterministicParityCheck,
} from "@/lib/bilingual-audit";
import {
  BilingualAuditStatus,
  BilingualParityPolicy,
  ExamPassage,
  LmsExportProfile,
  LmsMappableField,
  OptionKey,
  QuestionItem,
} from "@/types/schema";

export type LmsExportFormat =
  | "csv"
  | "xlsx"
  | "classplus_table"
  | "appx_table"
  | "edugorilla_txt"
  | "teachmania_txt"
  | "moodle_aiken"
  | "moodle_gift"
  | "moodle_xml";

export type LmsExportLanguage =
  | "en"
  | "ml"
  | "bilingual_stacked"
  | "bilingual_columns";

export interface NormalizedExportQuestion {
  id: string;
  questionNumber: number;
  questionType: "MCQ" | "MSQ" | "NUMERICAL_VALUE" | "SHORT" | "ESSAY" | "FILL_BLANK";
  stemEn: string;
  stemMl: string;
  options: Record<OptionKey, string>;
  optionsMl: Record<OptionKey, string>;
  correctAnswer: string;
  correctOptions: OptionKey[];
  numericalAnswer?: {
    value: number;
    tolerance?: number;
    isIntegerOnly?: boolean;
  };
  explanation: string;
  explanationMl: string;
  marksPerCorrect: number;
  penalty: number;
  penaltyLabel: string;
  topic: string;
  difficulty: string;
  passageContent: string;
  diagramUrl: string;
  parityAuditStatus?: BilingualAuditStatus;
  parityDismissed?: boolean;
}

export interface ExportIssue {
  qId: string;
  questionNumber: number;
  severity: "BLOCKER" | "WARNING";
  code: string;
  message: string;
}

export interface ExportValidationResult {
  readyCount: number;
  warningCount: number;
  blockerCount: number;
  issues: ExportIssue[];
  blockedQIds: string[];
}

const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const SMART_PUNCT_RE = /[\u2018\u2019\u201C\u201D\u2026]/;

export const DEFAULT_CSV_EXPORT_PROFILE: LmsExportProfile = {
  id: "standard-flat-csv",
  name: "Standard Flat CSV",
  headers: {
    question: "Question",
    questionMl: "Question (Malayalam)",
    optionA: "Option A",
    optionB: "Option B",
    optionC: "Option C",
    optionD: "Option D",
    optionAMl: "Option A (ML)",
    optionBMl: "Option B (ML)",
    optionCMl: "Option C (ML)",
    optionDMl: "Option D (ML)",
    correctAnswer: "Correct Answer",
    marks: "Positive Marks",
    negativeMarks: "Negative Marks",
    topic: "Topic",
    difficulty: "Difficulty",
    explanation: "Explanation",
    type: "Type",
  },
  fieldOrder: [
    "type",
    "question",
    "optionA",
    "optionB",
    "optionC",
    "optionD",
    "correctAnswer",
    "marks",
    "negativeMarks",
    "topic",
    "difficulty",
    "explanation",
  ],
  answerFormat: "letter",
  negativeSignFormat: "positive_abs",
};

export function normalizeSmartTypography(raw: string): string {
  return raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ");
}

/** Prefixes dangerous spreadsheet formula triggers (=, +, -, @, \t, \r) with `'`. */
export function sanitizeSpreadsheetCell(
  value: string,
  isNumericColumn = false
): string {
  if (!value) return "";
  if (isNumericColumn && /^-?\d+(?:\.\d+)?$/.test(value.trim())) {
    return value.trim();
  }
  return FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
}

function escapeCsvField(raw: string): string {
  const needsQuotes = /[",\r\n]/.test(raw);
  const escaped = raw.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

export function normalizeQuestionsForExport(
  questions: QuestionItem[],
  options?: {
    passages?: Record<string, ExamPassage>;
    defaultMarks?: number;
    defaultPenalty?: number;
    defaultPenaltyLabel?: string;
    prependPassage?: boolean;
    autoNormalizeSmartChars?: boolean;
  }
): NormalizedExportQuestion[] {
  const defaultMarks = options?.defaultMarks ?? 1;
  const defaultPenalty = options?.defaultPenalty ?? 0;
  const defaultPenaltyLabel =
    options?.defaultPenaltyLabel ??
    (defaultPenalty > 0 ? String(defaultPenalty) : "0");
  const prependPassage = options?.prependPassage ?? true;
  const autoNorm = Boolean(options?.autoNormalizeSmartChars);

  return questions.map((q, idx) => {
    const sides = resolveBilingualSides(q);
    const passageObj =
      q.passageId && options?.passages ? options.passages[q.passageId] : undefined;
    const passageContent = passageObj?.content?.trim() || "";

    let stemEn = sides.stemEn || q.question || "";
    let stemMl = sides.stemMl || "";
    if (prependPassage && passageContent) {
      const prefix = passageObj?.title
        ? `[${passageObj.title}] ${passageContent}\n\n`
        : `[Passage] ${passageContent}\n\n`;
      if (stemEn) stemEn = `${prefix}${stemEn}`;
      if (stemMl) stemMl = `${prefix}${stemMl}`;
    }

    const clean = (s: string) => (autoNorm ? normalizeSmartTypography(s) : s);

    const rawType = q.cbtType
      ? q.cbtType
      : q.questionType === "fill_blank"
      ? "FILL_BLANK"
      : q.questionType === "short"
      ? "SHORT"
      : q.questionType === "essay"
      ? "ESSAY"
      : "MCQ";

    const optsEn: Record<OptionKey, string> = {
      A: clean(sides.optsEn[0] || q.options?.A || ""),
      B: clean(sides.optsEn[1] || q.options?.B || ""),
      C: clean(sides.optsEn[2] || q.options?.C || ""),
      D: clean(sides.optsEn[3] || q.options?.D || ""),
    };
    const optsMl: Record<OptionKey, string> = {
      A: clean(sides.optsMl[0] || ""),
      B: clean(sides.optsMl[1] || ""),
      C: clean(sides.optsMl[2] || ""),
      D: clean(sides.optsMl[3] || ""),
    };

    const corrArr: OptionKey[] = Array.isArray(q.correctOptions)
      ? q.correctOptions
          .map((o) => o.trim().toUpperCase())
          .filter((o): o is OptionKey => OPTION_KEYS.includes(o as OptionKey))
      : OPTION_KEYS.includes(q.correctAnswer?.trim().toUpperCase() as OptionKey)
      ? [q.correctAnswer.trim().toUpperCase() as OptionKey]
      : [];

    const qPenalty =
      typeof q.penaltyNum === "number" && q.penaltyDen
        ? Number((q.penaltyNum / q.penaltyDen).toFixed(2))
        : defaultPenalty;
    const qPenaltyLabel =
      typeof q.penaltyNum === "number" && q.penaltyDen && q.penaltyNum > 0
        ? q.penaltyDen === 3 || q.penaltyDen === 6
          ? `${q.penaltyNum}/${q.penaltyDen}`
          : String(qPenalty)
        : defaultPenaltyLabel;

    const detStatus =
      q.parityAuditStatus || runDeterministicParityCheck(q, false).status;

    return {
      id: q.id,
      questionNumber: idx + 1,
      questionType: rawType,
      stemEn: clean(stemEn),
      stemMl: clean(stemMl),
      options: optsEn,
      optionsMl: optsMl,
      correctAnswer: clean(q.correctAnswer || ""),
      correctOptions: corrArr,
      numericalAnswer: q.numericalAnswer,
      explanation: clean(sides.expEn || q.explanation || ""),
      explanationMl: clean(sides.expMl || ""),
      marksPerCorrect: q.marks || defaultMarks,
      penalty: qPenalty,
      penaltyLabel: qPenaltyLabel,
      topic: q.topic || q.sectionId || "",
      difficulty: q.difficulty || "",
      passageContent: clean(passageContent),
      diagramUrl: q.diagram_data_url || "",
      parityAuditStatus: detStatus,
      parityDismissed: Boolean(q.parityDismissed),
    };
  });
}

function getStemByLang(
  q: NormalizedExportQuestion,
  lang: LmsExportLanguage
): string {
  if (lang === "ml") return q.stemMl || q.stemEn;
  if (lang === "bilingual_stacked") {
    if (q.stemMl && q.stemEn && q.stemMl !== q.stemEn) {
      return `${q.stemMl}\n${q.stemEn}`;
    }
    return q.stemMl || q.stemEn;
  }
  return q.stemEn || q.stemMl;
}

function getOptionByLang(
  q: NormalizedExportQuestion,
  key: OptionKey,
  lang: LmsExportLanguage
): string {
  const en = q.options[key] || "";
  const ml = q.optionsMl[key] || "";
  if (lang === "ml") return ml || en;
  if (lang === "bilingual_stacked") {
    if (ml && en && ml !== en) return `${ml} / ${en}`;
    return ml || en;
  }
  return en || ml;
}

function getExplanationByLang(
  q: NormalizedExportQuestion,
  lang: LmsExportLanguage
): string {
  if (lang === "ml") return q.explanationMl || q.explanation;
  if (lang === "bilingual_stacked") {
    if (
      q.explanationMl &&
      q.explanation &&
      q.explanationMl !== q.explanation
    ) {
      return `${q.explanationMl}\n${q.explanation}`;
    }
    return q.explanationMl || q.explanation;
  }
  return q.explanation || q.explanationMl;
}

export function validateForExport(
  questions: NormalizedExportQuestion[],
  targetFormat: LmsExportFormat,
  bilingualPolicy: BilingualParityPolicy = "WARN_ONLY"
): ExportValidationResult {
  const issues: ExportIssue[] = [];
  const blockedQSet = new Set<string>();

  for (const q of questions) {
    let qHasBlocker = false;
    const addIssue = (
      severity: "BLOCKER" | "WARNING",
      code: string,
      message: string
    ) => {
      issues.push({
        qId: q.id,
        questionNumber: q.questionNumber,
        severity,
        code,
        message,
      });
      if (severity === "BLOCKER") qHasBlocker = true;
    };

    if (!q.stemEn.trim() && !q.stemMl.trim()) {
      addIssue("BLOCKER", "EMPTY_STEM", `Q${q.questionNumber}: Question stem is empty.`);
    }

    const isChoice = q.questionType === "MCQ" || q.questionType === "MSQ";
    const nonEmptyOpts = OPTION_KEYS.filter(
      (k) => Boolean(q.options[k].trim() || q.optionsMl[k].trim())
    );

    if (isChoice && nonEmptyOpts.length < 2) {
      addIssue(
        "BLOCKER",
        "FEWER_THAN_2_OPTIONS",
        `Q${q.questionNumber}: Fewer than 2 non-empty options provided.`
      );
    }

    // Answer key validity
    if (q.questionType === "MCQ") {
      const k = q.correctAnswer.trim().toUpperCase() as OptionKey;
      if (
        !OPTION_KEYS.includes(k) ||
        (!q.options[k]?.trim() && !q.optionsMl[k]?.trim())
      ) {
        addIssue(
          "BLOCKER",
          "INVALID_ANSWER_KEY",
          `Q${q.questionNumber}: Correct answer "${q.correctAnswer}" is missing or points to an empty option.`
        );
      }
    } else if (q.questionType === "MSQ") {
      if (q.correctOptions.length === 0) {
        addIssue(
          "BLOCKER",
          "INVALID_ANSWER_KEY",
          `Q${q.questionNumber}: MSQ has no valid correctOptions.`
        );
      }
    } else if (q.questionType === "NUMERICAL_VALUE") {
      const val = q.numericalAnswer?.value ?? Number(q.correctAnswer);
      if (!Number.isFinite(val)) {
        addIssue(
          "BLOCKER",
          "INVALID_ANSWER_KEY",
          `Q${q.questionNumber}: Numerical answer is invalid or missing.`
        );
      }
    } else if (!q.correctAnswer.trim()) {
      addIssue(
        "WARNING",
        "EMPTY_MODEL_ANSWER",
        `Q${q.questionNumber}: Model answer is blank.`
      );
    }

    // Duplicate option text check
    if (isChoice && nonEmptyOpts.length >= 2) {
      const seen = new Set<string>();
      for (const k of nonEmptyOpts) {
        const txt = (q.options[k] || q.optionsMl[k]).trim().toLowerCase();
        if (txt && seen.has(txt)) {
          addIssue(
            "WARNING",
            "DUPLICATE_OPTIONS",
            `Q${q.questionNumber}: Duplicate option text detected ("${txt.slice(0, 30)}").`
          );
          break;
        }
        if (txt) seen.add(txt);
      }
    }

    // Format-specific validation
    if (targetFormat === "moodle_aiken") {
      if (q.questionType !== "MCQ") {
        addIssue(
          "BLOCKER",
          "UNSUPPORTED_TYPE_FOR_FORMAT",
          `Q${q.questionNumber}: Moodle Aiken supports single-choice MCQ only (found ${q.questionType}).`
        );
      }
      if (q.diagramUrl) {
        addIssue(
          "WARNING",
          "DIAGRAM_UNSUPPORTED_IN_AIKEN",
          `Q${q.questionNumber}: Embedded diagrams are omitted in plain-text Aiken exports.`
        );
      }
      if (/[\r\n]/.test(q.stemEn) || nonEmptyOpts.some((k) => /[\r\n]/.test(q.options[k]))) {
        addIssue(
          "WARNING",
          "AIKEN_NEWLINE_COLLAPSED",
          `Q${q.questionNumber}: Line breaks in Aiken stem/options will be collapsed to single lines.`
        );
      }
      const hasSmart =
        SMART_PUNCT_RE.test(q.stemEn) ||
        SMART_PUNCT_RE.test(q.stemMl) ||
        nonEmptyOpts.some(
          (k) => SMART_PUNCT_RE.test(q.options[k]) || SMART_PUNCT_RE.test(q.optionsMl[k])
        );
      if (hasSmart) {
        addIssue(
          "WARNING",
          "SMART_PUNCTUATION_IN_AIKEN",
          `Q${q.questionNumber}: Contains curly smart quotes or ellipsis (…); auto-normalize recommended for Aiken.`
        );
      }
    }

    if (targetFormat === "moodle_gift" || targetFormat === "moodle_xml") {
      if (
        q.questionType !== "MCQ" &&
        q.questionType !== "MSQ" &&
        q.questionType !== "NUMERICAL_VALUE"
      ) {
        addIssue(
          "BLOCKER",
          "UNSUPPORTED_TYPE_FOR_FORMAT",
          `Q${q.questionNumber}: Format ${targetFormat} requires MCQ, MSQ, or Numerical questions.`
        );
      }
    }

    if (q.parityAuditStatus === "CRITICAL" && !q.parityDismissed) {
      addIssue(
        bilingualPolicy === "BLOCK_CRITICAL" ? "BLOCKER" : "WARNING",
        "UNRESOLVED_CRITICAL_BILINGUAL_PARITY",
        `Q${q.questionNumber}: Unresolved CRITICAL bilingual ML/EN semantic mismatch.`
      );
    }

    if (qHasBlocker) {
      blockedQSet.add(q.id);
    }
  }

  const blockerCount = issues.filter((i) => i.severity === "BLOCKER").length;
  const warningCount = issues.filter((i) => i.severity === "WARNING").length;

  return {
    readyCount: Math.max(0, questions.length - blockedQSet.size),
    warningCount,
    blockerCount,
    issues,
    blockedQIds: Array.from(blockedQSet),
  };
}

function resolveMappedFieldValue(
  q: NormalizedExportQuestion,
  field: LmsMappableField,
  lang: LmsExportLanguage,
  profile: LmsExportProfile
): string | number {
  const formatAnswer = (): string => {
    if (q.questionType === "NUMERICAL_VALUE") {
      return String(q.numericalAnswer?.value ?? q.correctAnswer);
    }
    if (q.questionType === "MSQ") {
      if (profile.answerFormat === "number") {
        return q.correctOptions.map((k) => OPTION_KEYS.indexOf(k) + 1).join(",");
      }
      if (profile.answerFormat === "text") {
        return q.correctOptions
          .map((k) => getOptionByLang(q, k, lang))
          .join(" | ");
      }
      return q.correctOptions.join(",");
    }
    const letter = q.correctAnswer.trim().toUpperCase() as OptionKey;
    if (!OPTION_KEYS.includes(letter)) return q.correctAnswer;
    if (profile.answerFormat === "number") {
      return String(OPTION_KEYS.indexOf(letter) + 1);
    }
    if (profile.answerFormat === "text") {
      return getOptionByLang(q, letter, lang);
    }
    return letter;
  };

  switch (field) {
    case "question":
      return lang === "bilingual_columns"
        ? q.stemEn || q.stemMl
        : getStemByLang(q, lang);
    case "questionMl":
      return q.stemMl;
    case "optionA":
      return lang === "bilingual_columns"
        ? q.options.A
        : getOptionByLang(q, "A", lang);
    case "optionB":
      return lang === "bilingual_columns"
        ? q.options.B
        : getOptionByLang(q, "B", lang);
    case "optionC":
      return lang === "bilingual_columns"
        ? q.options.C
        : getOptionByLang(q, "C", lang);
    case "optionD":
      return lang === "bilingual_columns"
        ? q.options.D
        : getOptionByLang(q, "D", lang);
    case "optionAMl":
      return q.optionsMl.A;
    case "optionBMl":
      return q.optionsMl.B;
    case "optionCMl":
      return q.optionsMl.C;
    case "optionDMl":
      return q.optionsMl.D;
    case "correctAnswer":
      return formatAnswer();
    case "marks":
      return q.marksPerCorrect;
    case "negativeMarks":
      if (profile.negativeSignFormat === "signed_negative") {
        return q.penalty > 0 ? -q.penalty : 0;
      }
      if (profile.negativeSignFormat === "fraction") {
        return q.penalty > 0 ? q.penaltyLabel : "0";
      }
      return q.penalty;
    case "topic":
      return q.topic;
    case "difficulty":
      return q.difficulty;
    case "explanation":
      return getExplanationByLang(q, lang);
    case "type":
      return q.questionType;
  }
}

function getEffectiveFields(
  lang: LmsExportLanguage,
  profile: LmsExportProfile
): LmsMappableField[] {
  const baseOrder =
    profile.fieldOrder && profile.fieldOrder.length > 0
      ? [...profile.fieldOrder]
      : [...(DEFAULT_CSV_EXPORT_PROFILE.fieldOrder || [])];

  if (lang === "bilingual_columns") {
    const mlExtra: LmsMappableField[] = [
      "questionMl",
      "optionAMl",
      "optionBMl",
      "optionCMl",
      "optionDMl",
    ];
    for (const f of mlExtra) {
      if (!baseOrder.includes(f)) baseOrder.push(f);
    }
  }
  return baseOrder;
}

export function exportToCsv(
  questions: NormalizedExportQuestion[],
  lang: LmsExportLanguage = "en",
  profile: LmsExportProfile = DEFAULT_CSV_EXPORT_PROFILE
): string {
  const fields = getEffectiveFields(lang, profile);
  const headers = fields.map((f) =>
    escapeCsvField(
      sanitizeSpreadsheetCell(
        profile.headers[f] || DEFAULT_CSV_EXPORT_PROFILE.headers[f] || f,
        false
      )
    )
  );

  const lines: string[] = [headers.join(",")];

  for (const q of questions) {
    const row = fields.map((field) => {
      const raw = resolveMappedFieldValue(q, field, lang, profile);
      const isNum = field === "marks" || field === "negativeMarks";
      const safe = sanitizeSpreadsheetCell(String(raw ?? ""), isNum);
      return escapeCsvField(safe);
    });
    lines.push(row.join(","));
  }

  // Strict UTF-8 with BOM (\uFEFF) so Microsoft Excel renders Malayalam cleanly
  return `\uFEFF${lines.join("\r\n")}`;
}

export function exportToXlsxBuffer(
  questions: NormalizedExportQuestion[],
  lang: LmsExportLanguage = "en",
  profile: LmsExportProfile = DEFAULT_CSV_EXPORT_PROFILE
): Uint8Array {
  const fields = getEffectiveFields(lang, profile);
  const headerRow: CellValue[] = fields.map((f) => ({
    text: sanitizeSpreadsheetCell(
      profile.headers[f] || DEFAULT_CSV_EXPORT_PROFILE.headers[f] || f,
      false
    ),
  }));

  const rows: CellValue[][] = [headerRow];
  for (const q of questions) {
    const row: CellValue[] = fields.map((field) => {
      const val = resolveMappedFieldValue(q, field, lang, profile);
      if (typeof val === "number") return val;
      const safe = sanitizeSpreadsheetCell(String(val ?? ""), false);
      return { text: safe };
    });
    rows.push(row);
  }

  return createExcelFileBuffer(rows, {
    creator: "ParikshaPro LMS Export Bridge",
    title: profile.name || "ParikshaPro Questions",
  });
}

function makeDocxParagraph(text: string, bold = false): Paragraph {
  const lines = (text || "").split(/\r?\n/);
  const runs: TextRun[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) {
      runs.push(new TextRun({ text: "", break: 1 }));
    }
    runs.push(
      new TextRun({
        text: line,
        bold,
        font: "Noto Sans Malayalam",
        size: 21,
      })
    );
  });
  return new Paragraph({ children: runs });
}

const TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1" },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1" },
  left: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1" },
  right: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1" },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
};

export async function exportToDocxBuffer(
  questions: NormalizedExportQuestion[],
  template: "classplus_table" | "appx_table",
  lang: LmsExportLanguage = "en"
): Promise<Uint8Array> {
  const children: Array<Paragraph | Table> = [
    new Paragraph({
      children: [
        new TextRun({
          text:
            template === "classplus_table"
              ? "ParikshaPro Export — Classplus Table Template"
              : "ParikshaPro Export — AppX Table Template",
          bold: true,
          font: "Noto Sans Malayalam",
          size: 26,
        }),
      ],
    }),
    new Paragraph({ text: "" }),
  ];

  for (const q of questions) {
    const stem = getStemByLang(q, lang);
    const exp = getExplanationByLang(q, lang);
    const corrSet = new Set(
      q.questionType === "MSQ"
        ? q.correctOptions
        : [q.correctAnswer.trim().toUpperCase() as OptionKey]
    );

    if (template === "classplus_table") {
      const tableRows: TableRow[] = [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 18, type: WidthType.PERCENTAGE },
              children: [makeDocxParagraph(`Question ${q.questionNumber}`, true)],
            }),
            new TableCell({
              width: { size: 62, type: WidthType.PERCENTAGE },
              children: [makeDocxParagraph(stem)],
            }),
            new TableCell({
              width: { size: 20, type: WidthType.PERCENTAGE },
              children: [makeDocxParagraph(q.questionType, true)],
            }),
          ],
        }),
      ];

      if (q.questionType === "MCQ" || q.questionType === "MSQ") {
        OPTION_KEYS.forEach((key) => {
          const optTxt = getOptionByLang(q, key, lang);
          if (!optTxt) return;
          const isCorr = corrSet.has(key);
          tableRows.push(
            new TableRow({
              children: [
                new TableCell({
                  children: [makeDocxParagraph(`Option ${key}`, true)],
                }),
                new TableCell({
                  children: [makeDocxParagraph(optTxt)],
                }),
                new TableCell({
                  children: [
                    makeDocxParagraph(isCorr ? "correct" : "incorrect", isCorr),
                  ],
                }),
              ],
            })
          );
        });
      } else {
        tableRows.push(
          new TableRow({
            children: [
              new TableCell({ children: [makeDocxParagraph("Answer", true)] }),
              new TableCell({
                children: [
                  makeDocxParagraph(
                    q.questionType === "NUMERICAL_VALUE"
                      ? String(q.numericalAnswer?.value ?? q.correctAnswer)
                      : q.correctAnswer
                  ),
                ],
              }),
              new TableCell({ children: [makeDocxParagraph("correct", true)] }),
            ],
          })
        );
      }

      tableRows.push(
        new TableRow({
          children: [
            new TableCell({ children: [makeDocxParagraph("Marks", true)] }),
            new TableCell({
              children: [makeDocxParagraph(`+${q.marksPerCorrect}`)],
            }),
            new TableCell({
              children: [
                makeDocxParagraph(q.penalty > 0 ? `-${q.penalty}` : "0"),
              ],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [makeDocxParagraph("Solution", true)] }),
            new TableCell({ children: [makeDocxParagraph(exp || "—")] }),
            new TableCell({ children: [makeDocxParagraph("")] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [makeDocxParagraph("Type", true)] }),
            new TableCell({ children: [makeDocxParagraph(q.questionType)] }),
            new TableCell({ children: [makeDocxParagraph(q.topic || "")] }),
          ],
        })
      );

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: TABLE_BORDERS,
          rows: tableRows,
        }),
        new Paragraph({ text: "" })
      );
    } else {
      // appx_table (2-column bordered table)
      const pairs: Array<[string, string]> = [
        ["Question", stem],
        ["Type", q.questionType],
      ];
      if (q.questionType === "MCQ" || q.questionType === "MSQ") {
        OPTION_KEYS.forEach((key) => {
          const optTxt = getOptionByLang(q, key, lang);
          if (optTxt) pairs.push([`Option ${key}`, optTxt]);
        });
        pairs.push([
          "Answer",
          q.questionType === "MSQ"
            ? q.correctOptions.join(", ")
            : q.correctAnswer.toUpperCase(),
        ]);
      } else {
        pairs.push([
          "Answer",
          q.questionType === "NUMERICAL_VALUE"
            ? String(q.numericalAnswer?.value ?? q.correctAnswer)
            : q.correctAnswer,
        ]);
      }
      pairs.push(
        ["Solution", exp || "—"],
        ["Positive Marks", String(q.marksPerCorrect)],
        ["Negative Marks", String(q.penalty)]
      );

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: TABLE_BORDERS,
          rows: pairs.map(
            ([label, val]) =>
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 28, type: WidthType.PERCENTAGE },
                    children: [makeDocxParagraph(label, true)],
                  }),
                  new TableCell({
                    width: { size: 72, type: WidthType.PERCENTAGE },
                    children: [makeDocxParagraph(val)],
                  }),
                ],
              })
          ),
        }),
        new Paragraph({ text: "" })
      );
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });

  return Packer.pack(doc, "uint8array");
}

export function exportToPlainText(
  questions: NormalizedExportQuestion[],
  format: "edugorilla_txt" | "teachmania_txt",
  lang: LmsExportLanguage = "en"
): string {
  const blocks: string[] = [];

  for (const q of questions) {
    const stem = getStemByLang(q, lang).replace(/\r?\n/g, " ");
    const exp = getExplanationByLang(q, lang).replace(/\r?\n/g, " ");
    const ansUpper =
      q.questionType === "MSQ"
        ? q.correctOptions.join(",")
        : q.questionType === "NUMERICAL_VALUE"
        ? String(q.numericalAnswer?.value ?? q.correctAnswer)
        : q.correctAnswer.trim().toUpperCase();

    if (format === "edugorilla_txt") {
      const lines = [`[Q] ${stem}`];
      if (q.questionType === "MCQ" || q.questionType === "MSQ") {
        OPTION_KEYS.forEach((k) => {
          const txt = getOptionByLang(q, k, lang).replace(/\r?\n/g, " ");
          if (txt) lines.push(`(${k.toLowerCase()}) ${txt}`);
        });
      }
      lines.push(`[ANS] ${ansUpper}`);
      if (exp) lines.push(`[SOL] ${exp}`);
      blocks.push(lines.join("\n"));
    } else {
      // teachmania_txt: labeled lines, uppercase Answer, no blank lines separating fields
      const lines = [`Question: ${stem}`];
      if (q.questionType === "MCQ" || q.questionType === "MSQ") {
        OPTION_KEYS.forEach((k) => {
          const txt = getOptionByLang(q, k, lang).replace(/\r?\n/g, " ");
          if (txt) lines.push(`(${k.toLowerCase()}) ${txt}`);
        });
      }
      lines.push(`Answer: ${ansUpper}`);
      lines.push(`Solution: ${exp || "N/A"}`);
      blocks.push(lines.join("\n"));
    }
  }

  return blocks.join(format === "edugorilla_txt" ? "\n\n" : "\n");
}

export function exportToMoodleAiken(
  questions: NormalizedExportQuestion[],
  lang: LmsExportLanguage = "en"
): string {
  const blocks: string[] = [];

  for (const q of questions) {
    if (q.questionType !== "MCQ") continue;
    const stem = normalizeSmartTypography(getStemByLang(q, lang))
      .replace(/\r?\n+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const ansLetter = q.correctAnswer.trim().toUpperCase();
    if (!stem || !OPTION_KEYS.includes(ansLetter as OptionKey)) continue;

    const lines = [stem];
    for (const k of OPTION_KEYS) {
      const opt = normalizeSmartTypography(getOptionByLang(q, k, lang))
        .replace(/\r?\n+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (opt) lines.push(`${k}. ${opt}`);
    }
    lines.push(`ANSWER: ${ansLetter}`);
    blocks.push(lines.join("\n"));
  }

  return blocks.join("\n\n");
}

/** Escapes `\` first, then `~`, `=`, `#`, `{`, `}`, `:` for strict Moodle GIFT syntax. */
export function escapeGiftText(raw: string): string {
  return (raw || "")
    .replace(/\\/g, "\\\\")
    .replace(/~/g, "\\~")
    .replace(/=/g, "\\=")
    .replace(/#/g, "\\#")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/:/g, "\\:");
}

export function exportToMoodleGift(
  questions: NormalizedExportQuestion[],
  lang: LmsExportLanguage = "en",
  categoryTitle?: string
): string {
  const blocks: string[] = [
    "// ParikshaPro Universal LMS Export (Moodle GIFT UTF-8)",
    ...(categoryTitle ? [`$CATEGORY: ${escapeGiftText(categoryTitle)}`] : []),
  ];

  for (const q of questions) {
    const title = escapeGiftText(`Q${q.questionNumber}`);
    const stem = escapeGiftText(getStemByLang(q, lang));
    const exp = escapeGiftText(getExplanationByLang(q, lang));

    if (q.questionType === "NUMERICAL_VALUE") {
      const val = q.numericalAnswer?.value ?? Number(q.correctAnswer);
      if (!Number.isFinite(val)) continue;
      const tol = q.numericalAnswer?.tolerance ?? 0;
      const fb = exp ? ` ####${exp}` : "";
      blocks.push(`::${title}::[plain]${stem} {#${val}:${tol}${fb}}`);
      continue;
    }

    if (q.questionType !== "MCQ" && q.questionType !== "MSQ") continue;
    const nonEmptyOpts = OPTION_KEYS.filter((k) =>
      Boolean(getOptionByLang(q, k, lang))
    );
    if (nonEmptyOpts.length < 2) continue;

    if (q.questionType === "MCQ") {
      const corr = q.correctAnswer.trim().toUpperCase();
      const optLines = nonEmptyOpts.map((k) => {
        const optTxt = escapeGiftText(getOptionByLang(q, k, lang));
        if (k === corr) {
          return `  =${optTxt}${exp ? ` #${exp}` : ""}`;
        }
        return `  ~${optTxt}`;
      });
      blocks.push(`::${title}::[plain]${stem} {\n${optLines.join("\n")}\n}`);
    } else {
      // MSQ weighted percentages summing strictly to 100%
      const corrSet = new Set(q.correctOptions);
      const corrKeys = nonEmptyOpts.filter((k) => corrSet.has(k));
      const wrongKeys = nonEmptyOpts.filter((k) => !corrSet.has(k));
      if (corrKeys.length === 0) continue;

      const basePct = Math.floor((10000 / corrKeys.length)) / 100;
      const remainderPct = Number(
        (100 - basePct * (corrKeys.length - 1)).toFixed(2)
      );
      const wrongPenaltyPct =
        wrongKeys.length > 0
          ? -Math.round((100 / Math.max(1, wrongKeys.length)) * 100) / 100
          : 0;

      const optLines = nonEmptyOpts.map((k) => {
        const optTxt = escapeGiftText(getOptionByLang(q, k, lang));
        if (corrSet.has(k)) {
          const idx = corrKeys.indexOf(k);
          const pct = idx === corrKeys.length - 1 ? remainderPct : basePct;
          return `  ~%${pct}%${optTxt}`;
        }
        return `  ~%${wrongPenaltyPct}%${optTxt}`;
      });
      const fb = exp ? `  ####${exp}` : "";
      blocks.push(
        `::${title}::[plain]${stem} {\n${optLines.join("\n")}${
          fb ? `\n${fb}` : ""
        }\n}`
      );
    }
  }

  return blocks.join("\n\n");
}

function wrapCdata(raw: string): string {
  // Never allow literal "]]>" inside CDATA
  const safe = (raw || "").replace(/\]\]>/g, "]]]]><![CDATA[>");
  return `<![CDATA[${safe}]]>`;
}

export function validateMoodleXmlStructure(xml: string): {
  valid: boolean;
  reason?: string;
} {
  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) {
    return {
      valid: false,
      reason: 'XML must start on byte 0 with <?xml version="1.0" encoding="UTF-8"?>.',
    };
  }
  if (!xml.includes("<quiz>") || !xml.trimEnd().endsWith("</quiz>")) {
    return { valid: false, reason: "Missing root <quiz>...</quiz> wrapper." };
  }
  const openCount = (xml.match(/<question\b/g) || []).length;
  const closeCount = (xml.match(/<\/question>/g) || []).length;
  if (openCount !== closeCount) {
    return {
      valid: false,
      reason: `Mismatched <question> tags (${openCount} open vs ${closeCount} close).`,
    };
  }
  return { valid: true };
}

export function exportToMoodleXml(
  questions: NormalizedExportQuestion[],
  lang: LmsExportLanguage = "en",
  categoryName?: string
): string {
  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<quiz>",
  ];

  if (categoryName?.trim()) {
    parts.push(
      `  <question type="category"><category><text>${wrapCdata(
        `$course$/top/${categoryName.trim()}`
      )}</text></category></question>`
    );
  }

  for (const q of questions) {
    const nameText = wrapCdata(`Q${q.questionNumber}`);
    const stemText = wrapCdata(getStemByLang(q, lang));
    const expText = wrapCdata(getExplanationByLang(q, lang));
    const penaltyFraction =
      q.marksPerCorrect > 0 && q.penalty > 0
        ? Number((q.penalty / q.marksPerCorrect).toFixed(4))
        : 0;

    if (q.questionType === "NUMERICAL_VALUE") {
      const val = q.numericalAnswer?.value ?? Number(q.correctAnswer);
      if (!Number.isFinite(val)) continue;
      const tol = q.numericalAnswer?.tolerance ?? 0;
      parts.push(
        `  <question type="numerical">`,
        `    <name><text>${nameText}</text></name>`,
        `    <questiontext format="html"><text>${stemText}</text></questiontext>`,
        `    <generalfeedback format="html"><text>${expText}</text></generalfeedback>`,
        `    <defaultgrade>${q.marksPerCorrect}</defaultgrade>`,
        `    <penalty>${penaltyFraction}</penalty>`,
        `    <answer fraction="100" format="moodle_auto_format">`,
        `      <text>${val}</text>`,
        `      <tolerance>${tol}</tolerance>`,
        `    </answer>`,
        `  </question>`
      );
      continue;
    }

    if (q.questionType !== "MCQ" && q.questionType !== "MSQ") continue;
    const nonEmptyOpts = OPTION_KEYS.filter((k) =>
      Boolean(getOptionByLang(q, k, lang))
    );
    if (nonEmptyOpts.length < 2) continue;

    const isSingle = q.questionType === "MCQ";
    const corrSet = new Set(
      isSingle ? [q.correctAnswer.trim().toUpperCase()] : q.correctOptions
    );
    const corrCount = Math.max(
      1,
      nonEmptyOpts.filter((k) => corrSet.has(k)).length
    );
    const positiveShare = isSingle
      ? 100
      : Number((100 / corrCount).toFixed(4));

    parts.push(
      `  <question type="multichoice">`,
      `    <name><text>${nameText}</text></name>`,
      `    <questiontext format="html"><text>${stemText}</text></questiontext>`,
      `    <generalfeedback format="html"><text>${expText}</text></generalfeedback>`,
      `    <defaultgrade>${q.marksPerCorrect}</defaultgrade>`,
      `    <penalty>${penaltyFraction}</penalty>`,
      `    <single>${isSingle ? "true" : "false"}</single>`,
      `    <shuffleanswers>1</shuffleanswers>`,
      `    <answernumbering>ABCD</answernumbering>`
    );

    for (const k of nonEmptyOpts) {
      const optText = wrapCdata(getOptionByLang(q, k, lang));
      const fraction = corrSet.has(k) ? positiveShare : 0;
      parts.push(
        `    <answer fraction="${fraction}" format="html">`,
        `      <text>${optText}</text>`,
        `    </answer>`
      );
    }

    parts.push(`  </question>`);
  }

  parts.push("</quiz>");
  return parts.join("\n");
}

export function buildExportPreview(
  questions: NormalizedExportQuestion[],
  format: LmsExportFormat,
  lang: LmsExportLanguage,
  profile: LmsExportProfile = DEFAULT_CSV_EXPORT_PROFILE
): string {
  const sample = questions.slice(0, 2);
  if (sample.length === 0) return "No valid questions available for preview.";

  switch (format) {
    case "csv":
    case "xlsx":
      return exportToCsv(sample, lang, profile).replace(/^\uFEFF/, "");
    case "edugorilla_txt":
    case "teachmania_txt":
      return exportToPlainText(sample, format, lang);
    case "moodle_aiken":
      return (
        exportToMoodleAiken(sample, lang) ||
        "No compatible single-choice MCQs in sample preview."
      );
    case "moodle_gift":
      return exportToMoodleGift(sample, lang, profile.name);
    case "moodle_xml":
      return exportToMoodleXml(sample, lang, profile.name);
    case "classplus_table":
    case "appx_table":
      return sample
        .map(
          (q) =>
            `[${format === "classplus_table" ? "3-Col Classplus" : "2-Col AppX"} Table] Q${q.questionNumber}: ${getStemByLang(q, lang).slice(0, 110)}\n  (A) ${getOptionByLang(q, "A", lang)} | (B) ${getOptionByLang(q, "B", lang)}\n  Key: ${q.questionType === "MSQ" ? q.correctOptions.join(",") : q.correctAnswer} | +${q.marksPerCorrect} / -${q.penalty}`
        )
        .join("\n\n");
  }
}
