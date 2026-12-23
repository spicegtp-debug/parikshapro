import { OptionKey, PublicQuizQuestion, QuestionItem } from "@/types/schema";

const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];

export interface PairedDisplayLines {
  primary: string;
  secondary: string;
}

export function formatPairedText(ml?: string, en?: string): string {
  const parts = [ml?.trim(), en?.trim()].filter((s): s is string => Boolean(s));
  return parts.join("\n");
}

export function hasStructuredBilingualFields(q: QuestionItem): boolean {
  return Boolean(q.question_ml?.trim() && q.question_en?.trim());
}

export function getQuestionDisplayLines(
  q: QuestionItem | PublicQuizQuestion
): PairedDisplayLines {
  if (q.question_ml?.trim() && q.question_en?.trim()) {
    return {
      primary: q.question_ml.trim(),
      secondary: q.question_en.trim(),
    };
  }
  return {
    primary: q.question,
    secondary: "",
  };
}

export function getOptionDisplayLines(
  q: QuestionItem | PublicQuizQuestion,
  optKey: OptionKey
): PairedDisplayLines {
  const idx = OPTION_KEYS.indexOf(optKey);
  const mlOpt = idx >= 0 ? q.options_ml?.[idx]?.trim() : "";
  const enOpt = idx >= 0 ? q.options_en?.[idx]?.trim() : "";
  if (mlOpt && enOpt) {
    return { primary: mlOpt, secondary: enOpt };
  }
  return {
    primary: q.options[optKey] || mlOpt || enOpt || "",
    secondary: "",
  };
}

export function getExplanationDisplayLines(q: QuestionItem): PairedDisplayLines {
  if (q.explanation_ml?.trim() && q.explanation_en?.trim()) {
    return {
      primary: q.explanation_ml.trim(),
      secondary: q.explanation_en.trim(),
    };
  }
  return {
    primary: q.explanation,
    secondary: "",
  };
}
