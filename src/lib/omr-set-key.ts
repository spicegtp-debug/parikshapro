import { seededShuffle } from "@/lib/exam-integrity";
import { OmrSetCode } from "@/lib/omr-layout";
import { numberToRational, ScorableQuestionInput } from "@/lib/scoring-engine";
import {
  CbtQuestionType,
  ExamPresetSection,
  MsqScoringMode,
  OptionKey,
  PublicQuizQuestion,
  QuestionAnswerKeyEntry,
} from "@/types/schema";

const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];

export type OmrPaperOrderMode = "shuffled_set" | "canonical";

export interface ResolvedOmrRowKey {
  rowIndex: number; // 0-based OMR sheet row index
  questionNumber: number; // 1-based OMR question number
  questionId: string; // canonical Paper question ID
  cbtType: CbtQuestionType;
  sectionId?: string;
  marksPerCorrect: number;
  penaltyNum: number;
  penaltyDen: number;
  msqScoring?: MsqScoringMode;
  displayToCanonical: Record<OptionKey, OptionKey>;
  canonicalToDisplay: Record<OptionKey, OptionKey>;
  canonicalCorrectOption: OptionKey;
  canonicalCorrectOptions: OptionKey[];
  displayCorrectOption: OptionKey;
  displayCorrectOptions: OptionKey[];
  scorableInput: ScorableQuestionInput;
}

/**
 * Deterministically maps each row on a printed A4 OMR sheet (Set A/B/C/D shuffled
 * via `buildShuffledClassroomSets`, OR canonical unshuffled master order) back to
 * the exam's canonical Question IDs and option keys.
 */
export function resolveOmrSetAnswerKey({
  paperId,
  setCode,
  publicQuestions,
  answerKeys,
  sections = [],
  defaultPositiveMark = 1,
  defaultNegativeMark = 0,
  paperOrderMode = "shuffled_set",
}: {
  paperId: string;
  setCode: OmrSetCode;
  publicQuestions: PublicQuizQuestion[];
  answerKeys: Record<string, QuestionAnswerKeyEntry>;
  sections?: ExamPresetSection[];
  defaultPositiveMark?: number;
  defaultNegativeMark?: number;
  paperOrderMode?: OmrPaperOrderMode;
}): ResolvedOmrRowKey[] {
  const orderedAll =
    paperOrderMode === "canonical"
      ? [...publicQuestions]
      : seededShuffle(
          publicQuestions,
          `${paperId}::OFFLINE_SET_${setCode}::questions`
        );

  // Match OmrSheet.tsx objective filter so row indices align 1:1 with printed bubbles
  const objective = orderedAll.filter(
    (q) =>
      (q.questionType || "mcq") === "mcq" && q.cbtType !== "NUMERICAL_VALUE"
  );
  const targetRows = (objective.length > 0 ? objective : orderedAll).slice(
    0,
    200
  );

  const sectionMap = new Map(sections.map((s) => [s.id, s]));
  const defaultNegRational = numberToRational(defaultNegativeMark || 0);

  return targetRows.map((q, rowIndex) => {
    const keyInfo = answerKeys[q.id];
    const secCfg =
      q.sectionId || keyInfo?.sectionId
        ? sectionMap.get(q.sectionId || keyInfo?.sectionId || "")
        : undefined;

    const cbtType: CbtQuestionType =
      keyInfo?.cbtType || q.cbtType || secCfg?.questionType || "MCQ";

    const permutedKeys: OptionKey[] =
      paperOrderMode === "canonical"
        ? [...OPTION_KEYS]
        : seededShuffle(
            OPTION_KEYS,
            `${paperId}::OFFLINE_SET_${setCode}::opts::${q.id}`
          );

    const displayToCanonical: Record<OptionKey, OptionKey> = {
      A: permutedKeys[0] || "A",
      B: permutedKeys[1] || "B",
      C: permutedKeys[2] || "C",
      D: permutedKeys[3] || "D",
    };

    const canonicalToDisplay = {
      A: "A",
      B: "B",
      C: "C",
      D: "D",
    } as Record<OptionKey, OptionKey>;
    for (const disp of OPTION_KEYS) {
      canonicalToDisplay[displayToCanonical[disp]] = disp;
    }

    const rawCanon = (keyInfo?.correctAnswer || "A").trim().toUpperCase();
    const canonicalCorrectOption: OptionKey = OPTION_KEYS.includes(
      rawCanon as OptionKey
    )
      ? (rawCanon as OptionKey)
      : "A";

    const rawCanonList =
      keyInfo?.correctOptions && keyInfo.correctOptions.length > 0
        ? keyInfo.correctOptions
        : [canonicalCorrectOption];
    const canonicalCorrectOptions: OptionKey[] = rawCanonList
      .map((item) => item.trim().toUpperCase())
      .filter((item): item is OptionKey =>
        OPTION_KEYS.includes(item as OptionKey)
      );
    if (canonicalCorrectOptions.length === 0) {
      canonicalCorrectOptions.push(canonicalCorrectOption);
    }

    const displayCorrectOption =
      canonicalToDisplay[canonicalCorrectOption] || canonicalCorrectOption;
    const displayCorrectOptions = canonicalCorrectOptions.map(
      (c) => canonicalToDisplay[c] || c
    );

    const marksPerCorrect =
      keyInfo?.marks ||
      secCfg?.marksPerCorrect ||
      q.marks ||
      defaultPositiveMark ||
      1;

    const penaltyNum =
      typeof keyInfo?.penaltyNum === "number"
        ? keyInfo.penaltyNum
        : typeof secCfg?.penaltyNum === "number"
        ? secCfg.penaltyNum
        : defaultNegRational.num;

    const penaltyDen =
      typeof keyInfo?.penaltyDen === "number" && keyInfo.penaltyDen > 0
        ? keyInfo.penaltyDen
        : typeof secCfg?.penaltyDen === "number" && secCfg.penaltyDen > 0
        ? secCfg.penaltyDen
        : defaultNegRational.den;

    const msqScoring = keyInfo?.msqScoring || secCfg?.msqScoring;
    const sectionId = q.sectionId || keyInfo?.sectionId;

    const scorableInput: ScorableQuestionInput = {
      id: q.id,
      cbtType,
      sectionId,
      marksPerCorrect,
      penaltyNum,
      penaltyDen,
      msqScoring,
      correctOption: canonicalCorrectOption,
      correctOptions: canonicalCorrectOptions,
    };

    return {
      rowIndex,
      questionNumber: rowIndex + 1,
      questionId: q.id,
      cbtType,
      sectionId,
      marksPerCorrect,
      penaltyNum,
      penaltyDen,
      msqScoring,
      displayToCanonical,
      canonicalToDisplay,
      canonicalCorrectOption,
      canonicalCorrectOptions,
      displayCorrectOption,
      displayCorrectOptions,
      scorableInput,
    };
  });
}
