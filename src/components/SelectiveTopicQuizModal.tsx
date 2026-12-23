"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  FileText,
  GraduationCap,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { getExamPresetById } from "@/lib/exam-presets";
import { syncPaperToFirestore } from "@/lib/firestore-service";
import {
  getActiveInstitute,
  getBranding,
  getOrCreateInstituteId,
  saveActivePaper,
} from "@/lib/storage";
import { getTrialStatus, markTrialPaperGenerated } from "@/lib/trial";
import {
  ExamLanguage,
  Paper,
  QuestionItem,
  QuizDifficultyMix,
  SelectiveQuizFormat,
} from "@/types/schema";

interface SelectiveTopicQuizModalProps {
  open: boolean;
  titleDefault: string;
  sourceLabel: string;
  compiledSourceText: string;
  defaultLanguage?: ExamLanguage;
  onClose: () => void;
}

const QUIZ_COUNTS = [5, 10, 20, 30] as const;

const DIFFICULTY_OPTIONS: Array<{ id: QuizDifficultyMix; label: string }> = [
  { id: "balanced", label: "Balanced Mix" },
  { id: "easy", label: "Easy" },
  { id: "medium", label: "Medium" },
  { id: "hard", label: "Hard" },
];

const STYLE_OPTIONS: Array<{ id: SelectiveQuizFormat; label: string }> = [
  { id: "direct_mcq", label: "Direct MCQ" },
  { id: "statement_i_ii", label: "Statement I & II" },
  { id: "assertion_reason", label: "Assertion-Reason" },
  { id: "match_following", label: "Match the Following" },
  { id: "numerical", label: "Numerical" },
];

const PRESET_CHOICES = [
  { id: "psc-ldc", label: "Kerala PSC" },
  { id: "scert-sslc", label: "SCERT SSLC" },
  { id: "scert-plustwo", label: "Plus Two PCM" },
  { id: "ent-neet", label: "NEET" },
  { id: "ent-keam", label: "KEAM" },
  { id: "cbse-secondary", label: "CBSE" },
];

export default function SelectiveTopicQuizModal(
  props: SelectiveTopicQuizModalProps
) {
  if (!props.open) return null;
  return (
    <SelectiveTopicQuizModalContent
      key={`${props.titleDefault}-${props.sourceLabel}`}
      {...props}
    />
  );
}

function SelectiveTopicQuizModalContent({
  titleDefault,
  sourceLabel,
  compiledSourceText,
  defaultLanguage = "Bilingual",
  onClose,
}: SelectiveTopicQuizModalProps) {
  const [paperTitle, setPaperTitle] = useState(titleDefault);
  const [count, setCount] = useState<number>(10);
  const [difficultyMix, setDifficultyMix] =
    useState<QuizDifficultyMix>("balanced");
  const [selectedStyles, setSelectedStyles] = useState<SelectiveQuizFormat[]>([
    "direct_mcq",
    "statement_i_ii",
  ]);
  const [language, setLanguage] = useState<ExamLanguage>(defaultLanguage);
  const [courseId, setCourseId] = useState<string>("psc-ldc");

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [createdPaper, setCreatedPaper] = useState<Paper | null>(null);

  const toggleStyle = (styleId: SelectiveQuizFormat) => {
    setSelectedStyles((prev) => {
      if (prev.includes(styleId)) {
        return prev.length === 1 ? prev : prev.filter((s) => s !== styleId);
      }
      return [...prev, styleId];
    });
  };

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compiledSourceText.trim()) {
      setError("Please select at least one topic or chapter with content.");
      return;
    }

    setError("");
    setGenerating(true);
    setCreatedPaper(null);

    try {
      const institute = getActiveInstitute();
      const trialStatus = getTrialStatus(institute, new Date());
      const preset = getExamPresetById(courseId);

      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: compiledSourceText,
          language,
          pattern: preset.categoryLabel,
          courseId: preset.id,
          count,
          formats: ["mcq"],
          difficultyMix,
          quizQuestionStyles: selectedStyles,
          subjectMode: selectedStyles.includes("numerical")
            ? "pcm_numerical"
            : "general",
          instituteId: institute.id || getOrCreateInstituteId(),
          email: institute.email || "",
          subscription: {
            ...institute.subscription,
            trialStartedAt: trialStatus.trialStartedAt,
            trialPapersUsed: trialStatus.papersUsed,
          },
        }),
      });

      const raw = await res.text();
      let data: {
        questions?: QuestionItem[];
        totalMarks?: number;
        message?: string;
        error?: string;
      } = {};
      if (raw) {
        try {
          data = JSON.parse(raw) as typeof data;
        } catch {
          throw new Error(`Unexpected response (HTTP ${res.status}).`);
        }
      }
      if (!res.ok) {
        throw new Error(
          data.message || data.error || `Generation failed (HTTP ${res.status}).`
        );
      }

      const questions = (data.questions || []).map((q, idx) => ({
        ...q,
        id: `q-${idx + 1}`,
      }));
      if (questions.length === 0) {
        throw new Error("No verified questions returned from selected notes.");
      }

      const finalPaper: Paper = {
        id: `paper-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        instituteId: institute.id || getOrCreateInstituteId(),
        title:
          paperTitle.trim() ||
          `${titleDefault} (${questions.length} Qs)`,
        maxMarks:
          typeof data.totalMarks === "number"
            ? data.totalMarks
            : questions.reduce((s, q) => s + (q.marks || 1), 0),
        language,
        pattern: preset.categoryLabel,
        courseId: preset.id,
        courseName: preset.name,
        questionFormats: ["mcq"],
        subjectMode: selectedStyles.includes("numerical")
          ? "pcm_numerical"
          : "general",
        isPublished: true,
        markingScheme: {
          positiveMark: preset.positiveMark,
          negativeMark: preset.negativeMark,
        },
        positiveMark: preset.positiveMark,
        negativeMark: preset.negativeMark,
        createdAt: new Date().toISOString(),
        sourceSummary: sourceLabel,
        usedFallback: false,
        questions,
      };

      saveActivePaper(finalPaper);
      markTrialPaperGenerated(institute);
      void syncPaperToFirestore(finalPaper, getBranding());
      setCreatedPaper(finalPaper);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to generate exam paper from notes."
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-3 sm:p-4">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2E8F0] bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
              Selective Topic-to-Quiz Engine
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-300">
              {sourceLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-200 dark:hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleGenerateQuiz} className="space-y-4 p-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#0F172A] dark:text-slate-100">
              Exam / Mock Test Title
            </label>
            <input
              type="text"
              value={paperTitle}
              onChange={(e) => setPaperTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-xs font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                Question Count
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {QUIZ_COUNTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className={`min-h-[40px] rounded-lg border text-xs font-bold transition ${
                      count === n
                        ? "border-[#0F172A] bg-[#0F172A] text-[#F59E0B] dark:border-[#2563EB] dark:bg-[#2563EB] dark:text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                Output Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as ExamLanguage)}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-base sm:text-xs font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="Malayalam">Malayalam (മലയാളം)</option>
                <option value="English">English</option>
                <option value="Bilingual">Malayalam + English (Bilingual)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                Difficulty Mix
              </label>
              <select
                value={difficultyMix}
                onChange={(e) =>
                  setDifficultyMix(e.target.value as QuizDifficultyMix)
                }
                className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-base sm:text-xs font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                Exam Pattern
              </label>
              <select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-base sm:text-xs font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {PRESET_CHOICES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#0F172A] dark:text-slate-100">
              Question Formats (Select 1 or more)
            </label>
            <div className="flex flex-wrap gap-2">
              {STYLE_OPTIONS.map((st) => {
                const active = selectedStyles.includes(st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => toggleStyle(st.id)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-[#2563EB] bg-blue-50 text-[#2563EB] dark:bg-blue-500/20 dark:text-sky-200"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {active && <Check className="h-3.5 w-3.5" />}
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {createdPaper ? (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-700/60 dark:bg-emerald-950/50">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="text-xs font-bold">
                  Created {createdPaper.questions.length} verified questions from
                  selected notes!
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/paper?paperId=${encodeURIComponent(createdPaper.id)}`}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Open A4 Paper &amp; OMR
                </Link>
                <Link
                  href={`/quiz/${encodeURIComponent(createdPaper.id)}`}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-200"
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  Launch Student Mock Test
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={generating}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-blue-600"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating {count} Questions...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-[#F59E0B]" />
                    Generate {count} Questions
                  </>
                )}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
