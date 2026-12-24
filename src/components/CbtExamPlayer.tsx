"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Calculator,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CloudOff,
  LayoutGrid,
  Lock,
  RefreshCw,
  Send,
  Sparkles,
  Wifi,
  X,
} from "lucide-react";
import MathText from "@/components/MathText";
import NumericalKeypadInput from "@/components/NumericalKeypadInput";
import VirtualCalculator from "@/components/VirtualCalculator";
import { getOptionDisplayLines, getQuestionDisplayLines } from "@/lib/bilingual";
import { StudentAnswerValue } from "@/lib/scoring-engine";
import { UI_STRINGS, UiLocale } from "@/lib/ui-i18n";
import {
  ExamIntegrityConfig,
  ExamPassage,
  ExamPresetSection,
  ExamTimerMode,
  PublicQuizQuestion,
} from "@/types/schema";

interface CbtExamPlayerProps {
  questions: PublicQuizQuestion[];
  sections?: ExamPresetSection[];
  passages?: Record<string, ExamPassage>;
  timerMode?: ExamTimerMode;
  sectionDeadlines?: Record<string, string>;
  virtualCalculator?: boolean;
  conditionalBonusUnlock?: { baseCount: number; bonusCount: number };
  integrityConfig: ExamIntegrityConfig;
  currentIdx: number;
  answers: Record<string, StudentAnswerValue>;
  lockedQuestionIds: string[];
  secondsLeft: number;
  perQSecondsLeft: number | null;
  locale: UiLocale;
  onChangeLocale: (loc: UiLocale) => void;
  onNavigate: (idx: number) => void;
  onUpdateAnswer: (qId: string, val: StudentAnswerValue) => void;
  onSectionExpired?: (sectionId: string) => void;
  onSubmitExam: (markedForReviewIds: string[]) => void;
  submitting: boolean;
  isOnline?: boolean;
  pendingSyncCount?: number;
  syncingOffline?: boolean;
}

function formatClock(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.max(0, seconds % 60);
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(
      2,
      "0"
    )}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function isAnswerFilled(val: StudentAnswerValue): boolean {
  if (val === null || val === undefined) return false;
  if (Array.isArray(val)) return val.length > 0;
  return String(val).trim().length > 0;
}

export default function CbtExamPlayer({
  questions,
  sections,
  passages,
  timerMode = "GLOBAL",
  sectionDeadlines,
  virtualCalculator = false,
  conditionalBonusUnlock,
  integrityConfig,
  currentIdx,
  answers,
  lockedQuestionIds,
  secondsLeft,
  perQSecondsLeft,
  locale,
  onChangeLocale,
  onNavigate,
  onUpdateAnswer,
  onSectionExpired,
  onSubmitExam,
  submitting,
  isOnline = true,
  pendingSyncCount = 0,
  syncingOffline = false,
}: CbtExamPlayerProps) {
  const [visitedIds, setVisitedIds] = useState<string[]>(() =>
    questions[0] ? [questions[0].id] : []
  );
  const [markedIds, setMarkedIds] = useState<string[]>([]);
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [bonusUnlocked, setBonusUnlocked] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [mobilePassageOpen, setMobilePassageOpen] = useState(true);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [sectionSecsLeft, setSectionSecsLeft] = useState<number | null>(null);

  const normalizedSections = useMemo<ExamPresetSection[]>(() => {
    if (Array.isArray(sections) && sections.length > 0) {
      return sections;
    }
    return [
      {
        id: "main",
        name: "All Questions",
        questionCount: questions.length,
        marksPerCorrect: 1,
        penaltyNum: 0,
        penaltyDen: 1,
      },
    ];
  }, [sections, questions.length]);

  const activeSection = normalizedSections[activeSectionIdx] || normalizedSections[0];

  const markVisited = (qId: string | undefined) => {
    if (!qId) return;
    setVisitedIds((prev) => (prev.includes(qId) ? prev : [...prev, qId]));
  };

  // Track active section countdown when timerMode === 'SECTIONAL_LOCKED'
  useEffect(() => {
    if (timerMode !== "SECTIONAL_LOCKED" || !activeSection) {
      const raf = requestAnimationFrame(() => setSectionSecsLeft(null));
      return () => cancelAnimationFrame(raf);
    }
    const deadlineIso = sectionDeadlines?.[activeSection.id];
    const computeRemaining = () => {
      if (deadlineIso) {
        return Math.max(
          0,
          Math.floor((Date.parse(deadlineIso) - Date.now()) / 1000)
        );
      }
      return (activeSection.durationMinutes || 20) * 60;
    };
    const initRaf = requestAnimationFrame(() =>
      setSectionSecsLeft(computeRemaining())
    );

    const timer = window.setInterval(() => {
      setSectionSecsLeft((prev) => {
        const nextVal = deadlineIso
          ? computeRemaining()
          : Math.max(0, (prev ?? 0) - 1);
        if (nextVal <= 0) {
          window.clearInterval(timer);
          onSectionExpired?.(activeSection.id);
          if (activeSectionIdx < normalizedSections.length - 1) {
            const nextSecIdx = activeSectionIdx + 1;
            const nextSec = normalizedSections[nextSecIdx];
            setActiveSectionIdx(nextSecIdx);
            const firstInNext = questions.findIndex(
              (q) => q.sectionId === nextSec.id
            );
            if (firstInNext !== -1) {
              markVisited(questions[firstInNext].id);
              onNavigate(firstInNext);
            }
          } else {
            onSubmitExam(markedIds);
          }
          return 0;
        }
        return nextVal;
      });
    }, 1000);
    return () => {
      cancelAnimationFrame(initRaf);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerMode, activeSection?.id, activeSectionIdx]);

  // Palette summary counts across all unlocked questions
  const summaryCounts = useMemo(() => {
    let notVisited = 0;
    let notAnswered = 0;
    let answered = 0;
    let markedOnly = 0;
    let answeredMarked = 0;

    for (const q of questions) {
      if (q.isBonus && !bonusUnlocked) continue;
      const visited = visitedIds.includes(q.id);
      const ans = isAnswerFilled(answers[q.id]);
      const marked = markedIds.includes(q.id);

      if (!visited && !ans && !marked) notVisited++;
      else if (ans && marked) answeredMarked++;
      else if (marked) markedOnly++;
      else if (ans) answered++;
      else notAnswered++;
    }
    return { notVisited, notAnswered, answered, markedOnly, answeredMarked };
  }, [questions, bonusUnlocked, visitedIds, answers, markedIds]);

  const currentQuestion = questions[currentIdx];
  if (!currentQuestion) return null;

  const isBonusQuestion = Boolean(currentQuestion.isBonus);
  const baseQuestions = questions.filter((q) => !q.isBonus);
  const allBaseAnswered = conditionalBonusUnlock
    ? baseQuestions
        .slice(0, conditionalBonusUnlock.baseCount)
        .every((q) => isAnswerFilled(answers[q.id]))
    : false;

  const currentPassage =
    currentQuestion.passageId && passages
      ? passages[currentQuestion.passageId]
      : undefined;

  const cbtType = currentQuestion.cbtType || "MCQ";
  const currentAns = answers[currentQuestion.id];
  const isLocked =
    lockedQuestionIds.includes(currentQuestion.id) ||
    (bonusUnlocked && !isBonusQuestion);

  const visibleIndicesForSection = questions
    .map((q, idx) => ({ q, idx }))
    .filter(({ q }) => {
      if (q.isBonus && !bonusUnlocked) return false;
      if (bonusUnlocked && !q.isBonus) return false;
      if (normalizedSections.length <= 1) return true;
      if (!q.sectionId) return activeSectionIdx === 0;
      return q.sectionId === activeSection.id;
    });

  const goToIndex = (nextIdx: number) => {
    const targetQ = questions[nextIdx];
    if (!targetQ) return;
    if (integrityConfig.noBacktrack && nextIdx < currentIdx) return;
    if (bonusUnlocked && !targetQ.isBonus) return;
    markVisited(targetQ.id);
    if (targetQ.sectionId && timerMode !== "SECTIONAL_LOCKED") {
      const secIdx = normalizedSections.findIndex(
        (s) => s.id === targetQ.sectionId
      );
      if (secIdx !== -1) setActiveSectionIdx(secIdx);
    }
    onNavigate(nextIdx);
  };

  const goNextInScope = () => {
    const pos = visibleIndicesForSection.findIndex(
      (item) => item.idx === currentIdx
    );
    if (pos !== -1 && pos < visibleIndicesForSection.length - 1) {
      goToIndex(visibleIndicesForSection[pos + 1].idx);
    } else if (
      timerMode !== "SECTIONAL_LOCKED" &&
      activeSectionIdx < normalizedSections.length - 1
    ) {
      const nextSecIdx = activeSectionIdx + 1;
      setActiveSectionIdx(nextSecIdx);
      const nextFirst = questions.findIndex(
        (q) => q.sectionId === normalizedSections[nextSecIdx].id
      );
      if (nextFirst !== -1) goToIndex(nextFirst);
    }
  };

  const handleSaveAndNext = () => {
    // Save keeps current answer & removes review flag if answered
    setMarkedIds((prev) => prev.filter((id) => id !== currentQuestion.id));
    goNextInScope();
  };

  const handleMarkForReviewAndNext = () => {
    setMarkedIds((prev) =>
      prev.includes(currentQuestion.id) ? prev : [...prev, currentQuestion.id]
    );
    goNextInScope();
  };

  const handleClearResponse = () => {
    if (isLocked) return;
    onUpdateAnswer(currentQuestion.id, undefined);
    setMarkedIds((prev) => prev.filter((id) => id !== currentQuestion.id));
  };

  const toggleMsqOption = (optKey: string) => {
    if (isLocked) return;
    const currArr = Array.isArray(currentAns)
      ? currentAns
      : typeof currentAns === "string" && currentAns.trim()
      ? currentAns.split(",")
      : [];
    const nextArr = currArr.includes(optKey)
      ? currArr.filter((k) => k !== optKey)
      : [...currArr, optKey].sort();
    onUpdateAnswer(currentQuestion.id, nextArr.length > 0 ? nextArr : undefined);
  };

  const qLines = getQuestionDisplayLines(currentQuestion);

  return (
    <div className="space-y-3 pb-24 lg:pb-4">
      {/* Top Sticky CBT Bar: Timer + Section Tabs + Calc + Palette Button + Language */}
      <div className="sticky top-0 z-20 rounded-xl border border-[#E5E7F5] bg-white/95 p-3 backdrop-blur-md shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]/95">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Section Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {normalizedSections.map((sec, idx) => {
              const isAct = idx === activeSectionIdx && !bonusUnlocked;
              const lockedOther =
                timerMode === "SECTIONAL_LOCKED" && idx !== activeSectionIdx;
              return (
                <button
                  key={sec.id}
                  type="button"
                  disabled={lockedOther || bonusUnlocked}
                  onClick={() => {
                    if (lockedOther || bonusUnlocked) return;
                    setActiveSectionIdx(idx);
                    const firstIdx = questions.findIndex(
                      (q) => q.sectionId === sec.id && !q.isBonus
                    );
                    if (firstIdx !== -1) goToIndex(firstIdx);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-bold transition ${
                    isAct
                      ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                      : lockedOther || bonusUnlocked
                      ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed dark:border-slate-800 dark:bg-slate-800/50"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  }`}
                >
                  {lockedOther && <Lock className="h-3 w-3" />}
                  <span>{sec.name}</span>
                </button>
              );
            })}

            {/* BITSAT Conditional Bonus Unlock Button */}
            {conditionalBonusUnlock && !bonusUnlocked && (
              <button
                type="button"
                disabled={!allBaseAnswered}
                onClick={() => {
                  const firstBonus = questions.findIndex((q) => q.isBonus);
                  if (firstBonus !== -1) {
                    setBonusUnlocked(true);
                    markVisited(questions[firstBonus].id);
                    onNavigate(firstBonus);
                  }
                }}
                title={
                  allBaseAnswered
                    ? `Unlock ${conditionalBonusUnlock.bonusCount} Bonus Questions`
                    : `Answer all ${conditionalBonusUnlock.baseCount} base questions to unlock bonus`
                }
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-900 disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                Bonus ({conditionalBonusUnlock.bonusCount})
              </button>
            )}
          </div>

          {/* Right Controls: Global Timer / Connectivity Pill / Calc / Palette Button / Lang Toggle */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold ${
                secondsLeft <= 120
                  ? "border-rose-300 bg-rose-50 text-rose-700 animate-pulse"
                  : "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-950/60 dark:text-indigo-200"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {formatClock(secondsLeft)}
            </span>
            <button
              type="button"
              onClick={() => setMobilePaletteOpen(true)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5E7F5] bg-[#F5F7FF] px-2.5 py-1 text-xs font-bold text-[#1E2240] lg:hidden dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
              <span>
                {currentIdx + 1}/{questions.length}
              </span>
            </button>
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold ${
                syncingOffline
                  ? "border-blue-200 bg-blue-50 text-[#2563EB] dark:border-blue-500/30 dark:bg-blue-500/20 dark:text-sky-200"
                  : !isOnline
                  ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200"
                  : pendingSyncCount > 0
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200"
              }`}
            >
              {syncingOffline ? (
                <>
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  Syncing...
                </>
              ) : !isOnline ? (
                <>
                  <CloudOff className="h-3 w-3" />
                  Offline Mode • Saved Locally ({pendingSyncCount} pending)
                </>
              ) : pendingSyncCount > 0 ? (
                <>
                  <CloudOff className="h-3 w-3" />
                  Online • {pendingSyncCount} pending
                </>
              ) : (
                <>
                  <Wifi className="h-3 w-3" />
                  Online • Synced
                </>
              )}
            </span>

            {timerMode === "SECTIONAL_LOCKED" && sectionSecsLeft !== null && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs font-bold ${
                  sectionSecsLeft <= 60
                    ? "border-red-300 bg-red-50 text-red-700 animate-pulse"
                    : "border-amber-300 bg-amber-50 text-amber-900"
                }`}
              >
                <Lock className="h-3 w-3" />
                Sec Timer: {formatClock(sectionSecsLeft)}
              </span>
            )}

            {virtualCalculator && (
              <button
                type="button"
                onClick={() => setCalcOpen((c) => !c)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-bold transition ${
                  calcOpen
                    ? "border-[#2563EB] bg-blue-50 text-[#2563EB]"
                    : "border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                }`}
              >
                <Calculator className="h-3.5 w-3.5" />
                Calculator
              </button>
            )}

            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onChangeLocale("en")}
                className={`rounded px-2 py-1 ${
                  locale === "en"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 dark:text-slate-200"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onChangeLocale("ml")}
                className={`rounded px-2 py-1 ${
                  locale === "ml"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 dark:text-slate-200"
                }`}
              >
                ML
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main CBT Grid: Question (+ Split Passage) on Left, NTA 5-State Palette on Right */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Question (+ Passage Split Pane on Desktop / Collapsible Drawer on Mobile) */}
        <div className="space-y-3 lg:col-span-8">
          <div
            className={`grid grid-cols-1 gap-3 ${
              currentPassage ? "md:grid-cols-12" : ""
            }`}
          >
            {/* Shared Passage Pane */}
            {currentPassage && (
              <div className="rounded-lg border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-slate-900 md:col-span-5">
                <button
                  type="button"
                  onClick={() => setMobilePassageOpen((p) => !p)}
                  className="flex w-full items-center justify-between border-b border-slate-100 px-4 py-2.5 text-left text-xs font-bold text-[#0F172A] dark:border-slate-800 dark:text-white md:cursor-default"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-[#2563EB]" />
                    {currentPassage.title || "Reference Passage"}
                  </span>
                  <span className="md:hidden">
                    {mobilePassageOpen ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </span>
                </button>
                <div
                  className={`${
                    mobilePassageOpen ? "block" : "hidden md:block"
                  } max-h-72 md:max-h-[460px] overflow-y-auto p-4 text-xs leading-relaxed text-slate-700 dark:text-slate-100 font-malayalam`}
                >
                  <MathText text={currentPassage.content} />
                  {currentPassage.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={currentPassage.imageUrl}
                      alt={currentPassage.title || "Passage visual"}
                      className="mt-3 max-h-52 w-auto rounded border border-slate-200 bg-white object-contain"
                    />
                  )}
                </div>
              </div>
            )}

            {/* Question Card */}
            <div
              className={`rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 ${
                currentPassage ? "md:col-span-7" : ""
              }`}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#0F172A] px-2.5 py-0.5 text-xs font-bold text-white dark:bg-[#2563EB]">
                    Q{currentIdx + 1}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {cbtType === "NUMERICAL_VALUE"
                      ? "Numerical Value"
                      : cbtType === "MSQ"
                      ? "Multiple Select (MSQ)"
                      : "Single Choice MCQ"}
                  </span>
                  {perQSecondsLeft !== null && (
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs font-bold ${
                        perQSecondsLeft <= 10
                          ? "bg-red-100 text-red-700 animate-pulse"
                          : "bg-blue-50 text-[#2563EB]"
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {perQSecondsLeft}s
                    </span>
                  )}
                </div>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                  {activeSection.marksPerCorrect || currentQuestion.marks || 1}m
                  {activeSection.penaltyNum > 0 &&
                  cbtType !== "NUMERICAL_VALUE"
                    ? ` • -${activeSection.penaltyNum}/${activeSection.penaltyDen}`
                    : ""}
                </span>
              </div>

              <div className="font-malayalam space-y-1.5 overflow-x-auto max-w-full text-sm sm:text-base font-medium text-[#0F172A] dark:text-white">
                <MathText text={qLines.primary} />
                {qLines.secondary && (
                  <div className="text-xs sm:text-sm font-normal text-slate-600 dark:text-slate-200">
                    <MathText text={qLines.secondary} />
                  </div>
                )}
              </div>

              {currentQuestion.diagram_data_url && (
                <div className="my-3 flex justify-center rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentQuestion.diagram_data_url}
                    alt={`Question ${currentIdx + 1} diagram`}
                    className="max-h-52 w-auto rounded object-contain bg-white"
                  />
                </div>
              )}

              {/* Answer Input Area by Question Type */}
              <div className="mt-4">
                {cbtType === "NUMERICAL_VALUE" ? (
                  <NumericalKeypadInput
                    value={
                      currentAns !== undefined && currentAns !== null
                        ? String(currentAns)
                        : ""
                    }
                    disabled={isLocked}
                    onChange={(val) =>
                      onUpdateAnswer(
                        currentQuestion.id,
                        val.trim() ? val : undefined
                      )
                    }
                  />
                ) : cbtType === "MSQ" ? (
                  <div className="space-y-2">
                    {(["A", "B", "C", "D"] as const).map((optKey) => {
                      const selectedArr = Array.isArray(currentAns)
                        ? currentAns
                        : typeof currentAns === "string"
                        ? currentAns.split(",")
                        : [];
                      const checked = selectedArr.includes(optKey);
                      const optLines = getOptionDisplayLines(
                        currentQuestion,
                        optKey
                      );
                      return (
                        <button
                          key={optKey}
                          type="button"
                          disabled={isLocked}
                          onClick={() => toggleMsqOption(optKey)}
                          className={`font-malayalam flex min-h-[48px] w-full items-center gap-3 rounded-lg border p-3.5 text-left text-sm transition ${
                            checked
                              ? "border-[#2563EB] bg-blue-50/70 font-semibold text-[#0F172A] dark:border-sky-400 dark:bg-blue-950/40 dark:text-white"
                              : "border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          }`}
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border text-xs font-bold ${
                              checked
                                ? "border-[#2563EB] bg-[#2563EB] text-white"
                                : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800"
                            }`}
                          >
                            {checked ? <Check className="h-3.5 w-3.5" /> : optKey}
                          </span>
                          <span className="min-w-0">
                            <MathText text={optLines.primary} inline />
                            {optLines.secondary && (
                              <span className="block text-xs font-normal text-slate-500 dark:text-slate-300">
                                <MathText text={optLines.secondary} inline />
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(["A", "B", "C", "D"] as const).map((optKey) => {
                      const selected = currentAns === optKey;
                      const optLines = getOptionDisplayLines(
                        currentQuestion,
                        optKey
                      );
                      return (
                        <button
                          key={optKey}
                          type="button"
                          disabled={isLocked}
                          onClick={() =>
                            onUpdateAnswer(currentQuestion.id, optKey)
                          }
                          className={`font-malayalam flex min-h-[48px] w-full items-center gap-3 rounded-lg border p-3.5 text-left text-sm transition ${
                            selected
                              ? "border-[#0F172A] bg-slate-50 font-semibold text-[#0F172A] ring-1 ring-[#0F172A] dark:border-sky-400 dark:bg-slate-800 dark:text-white dark:ring-sky-400"
                              : "border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          }`}
                        >
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                              selected
                                ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                                : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-white"
                            }`}
                          >
                            {optKey}
                          </span>
                          <span className="min-w-0">
                            <MathText text={optLines.primary} inline />
                            {optLines.secondary && (
                              <span className="block text-xs font-normal text-slate-500 dark:text-slate-300">
                                <MathText text={optLines.secondary} inline />
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Desktop/Tablet Inline Action Controls (lg+) */}
              <div className="mt-5 hidden lg:flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      currentIdx === 0 || Boolean(integrityConfig.noBacktrack)
                    }
                    onClick={() => goToIndex(currentIdx - 1)}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#E5E7F5] bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    {locale === "ml" ? "മുമ്പത്തെ" : "Prev"}
                  </button>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={handleClearResponse}
                    className="min-h-[40px] rounded-xl border border-[#E5E7F5] bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-indigo-50 disabled:opacity-40 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-slate-200"
                  >
                    {locale === "ml" ? "ഉത്തരം മായ്ക്കുക" : "Clear Answer"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleMarkForReviewAndNext}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-violet-300 bg-violet-50 px-3 text-xs font-bold text-violet-800 hover:bg-violet-100 dark:border-violet-700 dark:bg-violet-950/60 dark:text-violet-200"
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    {locale === "ml"
                      ? "വീണ്ടും നോക്കാൻ അടയാളപ്പെടുത്തുക"
                      : "Save for Review & Next"}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAndNext}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    {locale === "ml" ? "സേവ് ചെയ്ത് അടുത്തതിലേക്ക്" : "Save & Next"}
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right (Desktop lg+) OR Slide-Up Sheet (< lg when mobilePaletteOpen): Question Palette + Submit */}
        <div
          className={`${
            mobilePaletteOpen
              ? "fixed inset-0 z-50 flex items-end bg-[#0F1226]/60 backdrop-blur-xs lg:static lg:inset-auto lg:z-auto lg:block lg:bg-transparent lg:backdrop-blur-none"
              : "hidden lg:block"
          } space-y-3 lg:col-span-4`}
          onClick={() => {
            if (mobilePaletteOpen) setMobilePaletteOpen(false);
          }}
        >
          <div
            className="max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl border border-[#E5E7F5] bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl lg:max-h-none lg:rounded-2xl lg:pb-4 lg:shadow-none dark:border-[#2A305C] dark:bg-[#171B36]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-200">
                {locale === "ml" ? "ചോദ്യങ്ങളുടെ പട്ടിക" : "Questions"} ({activeSection.name})
              </h3>
              <button
                type="button"
                onClick={() => setMobilePaletteOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-200"
                aria-label="Close palette"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 5-State Status Legend */}
            <div className="mb-3 grid grid-cols-2 gap-1.5 text-[11px] font-medium">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-emerald-600 text-[10px] font-bold text-white">
                  {summaryCounts.answered}
                </span>
                <span className="text-slate-700 dark:text-slate-200">
                  {UI_STRINGS[locale].quiz.answered}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-rose-600 text-[10px] font-bold text-white">
                  {summaryCounts.notAnswered}
                </span>
                <span className="text-slate-700 dark:text-slate-200">
                  {locale === "ml" ? "ഉത്തരം നൽകാത്തവ" : "Not Answered"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-slate-200 text-[10px] font-bold text-slate-700">
                  {summaryCounts.notVisited}
                </span>
                <span className="text-slate-700 dark:text-slate-200">
                  {locale === "ml" ? "തുറക്കാത്തവ" : "Not Seen"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-violet-600 text-[10px] font-bold text-white">
                  {summaryCounts.markedOnly}
                </span>
                <span className="text-slate-700 dark:text-slate-200">
                  {locale === "ml" ? "വീണ്ടും നോക്കാൻ" : "Marked Review"}
                </span>
              </div>
              <div className="col-span-2 flex items-center gap-1.5">
                <span className="relative inline-flex h-5 w-5 items-center justify-center rounded bg-violet-600 text-[10px] font-bold text-white">
                  {summaryCounts.answeredMarked}
                  <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-1 ring-white" />
                </span>
                <span className="text-slate-700 dark:text-slate-200">
                  {locale === "ml"
                    ? "ഉത്തരം നൽകിയവ & വീണ്ടും നോക്കാൻ"
                    : "Answered & Marked for Review"}
                </span>
              </div>
            </div>

            {/* Numbered Palette Grid */}
            <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              {visibleIndicesForSection.map(({ q, idx }) => {
                const visited = visitedIds.includes(q.id);
                const ans = isAnswerFilled(answers[q.id]);
                const marked = markedIds.includes(q.id);
                const isCurrent = idx === currentIdx;
                const lockedBtn =
                  integrityConfig.noBacktrack &&
                  (idx < currentIdx || lockedQuestionIds.includes(q.id));

                let stateClasses =
                  "bg-slate-200 text-slate-700 hover:bg-slate-300";
                if (ans && marked) {
                  stateClasses = "bg-violet-600 text-white";
                } else if (marked) {
                  stateClasses = "bg-violet-600 text-white";
                } else if (ans) {
                  stateClasses = "bg-emerald-600 text-white";
                } else if (visited) {
                  stateClasses = "bg-rose-600 text-white";
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={Boolean(lockedBtn)}
                    onClick={() => goToIndex(idx)}
                    className={`relative h-9 w-9 rounded-lg text-xs font-bold transition ${stateClasses} ${
                      isCurrent ? "ring-2 ring-indigo-600 ring-offset-1 dark:ring-white" : ""
                    } ${lockedBtn ? "opacity-50 cursor-not-allowed" : ""}`}
                  >
                    {idx + 1}
                    {ans && marked && (
                      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-1 ring-white" />
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmModalOpen(true)}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {UI_STRINGS[locale].quiz.submitTest}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Fixed Thumb-Zone Bottom Action Bar (< lg) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E7F5] bg-white/95 px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden dark:border-[#2A305C] dark:bg-[#171B36]/95">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
          <button
            type="button"
            disabled={currentIdx === 0 || Boolean(integrityConfig.noBacktrack)}
            onClick={() => goToIndex(currentIdx - 1)}
            className="inline-flex min-h-[48px] items-center justify-center gap-1 rounded-xl border border-[#E5E7F5] bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
            {locale === "ml" ? "മുമ്പത്തെ" : "Prev"}
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={handleClearResponse}
            className="min-h-[48px] rounded-xl border border-[#E5E7F5] bg-white px-3 text-xs font-semibold text-slate-600 disabled:opacity-40 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-slate-200"
          >
            {locale === "ml" ? "മായ്ക്കുക" : "Clear"}
          </button>
          <button
            type="button"
            onClick={handleSaveAndNext}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
          >
            <span>{locale === "ml" ? "സേവ് & അടുത്തത്" : "Save & Next"}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Virtual Calculator Modal */}
      {virtualCalculator && (
        <VirtualCalculator open={calcOpen} onClose={() => setCalcOpen(false)} />
      )}

      {/* Submit Confirmation Modal */}
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1226]/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#E5E7F5] bg-white p-5 shadow-2xl dark:border-[#2A305C] dark:bg-[#171B36]">
            <div className="flex items-center justify-between border-b border-[#E5E7F5] pb-3 dark:border-[#2A305C]">
              <h3 className="text-sm font-bold text-[#1E2240] dark:text-white">
                {locale === "ml" ? "ടെസ്റ്റ് സമർപ്പിക്കണോ?" : "Finish & Submit Test?"}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="my-4 space-y-2 text-xs">
              <div className="flex justify-between rounded-xl bg-emerald-50 px-3 py-2 font-semibold text-emerald-900">
                <span>{UI_STRINGS[locale].quiz.answered}</span>
                <span>{summaryCounts.answered + summaryCounts.answeredMarked}</span>
              </div>
              <div className="flex justify-between rounded-xl bg-violet-50 px-3 py-2 font-semibold text-violet-900">
                <span>{locale === "ml" ? "വീണ്ടും നോക്കാൻ" : "Marked for Review"}</span>
                <span>{summaryCounts.markedOnly + summaryCounts.answeredMarked}</span>
              </div>
              <div className="flex justify-between rounded-xl bg-rose-50 px-3 py-2 font-semibold text-rose-900">
                <span>{locale === "ml" ? "ഉത്തരം നൽകാത്തവ" : "Unanswered"}</span>
                <span>{summaryCounts.notAnswered + summaryCounts.notVisited}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="min-h-[40px] rounded-xl border border-[#E5E7F5] px-4 text-xs font-semibold text-slate-700 dark:border-[#2A305C] dark:text-slate-200"
              >
                {locale === "ml" ? "തിരികെ പോവുക" : "Keep Checking"}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setConfirmModalOpen(false);
                  onSubmitExam(markedIds);
                }}
                className="min-h-[40px] rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 text-xs font-bold text-white hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50"
              >
                {submitting
                  ? locale === "ml"
                    ? "സമർപ്പിക്കുന്നു..."
                    : "Submitting..."
                  : UI_STRINGS[locale].quiz.submitTest}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
