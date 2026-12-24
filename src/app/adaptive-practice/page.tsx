"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  Award,
  Brain,
  CheckCircle2,
  Clock,
  Flame,
  Gauge,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  TrendingUp,
  User,
  XCircle,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import MathText from "@/components/MathText";
import UpgradeFeatureCard from "@/components/UpgradeFeatureCard";
import { evaluateFeatureAccess } from "@/lib/plan-entitlements";
import {
  DueMicroQuizCard,
  FsrsCardState,
  FsrsRating,
  MasteryBand,
  nextIntervalFsrs5,
  retrievabilityFsrs5,
} from "@/lib/adaptive-engine";
import { getVisiblePresetsForInstitute } from "@/lib/course-scope";
import { getOptionDisplayLines, getQuestionDisplayLines } from "@/lib/bilingual";
import { DEFAULT_INSTITUTE } from "@/lib/sample-data";
import { StudentAnswerValue } from "@/lib/scoring-engine";
import { getActiveInstitute, getSavedPapers } from "@/lib/storage";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import { Institute, OptionKey, Paper, PublicQuizQuestion } from "@/types/schema";

interface TopicMasteryItem {
  topicId: string;
  topicName: string;
  mastery: number;
  band: MasteryBand;
  attempts: number;
  correctCount: number;
}

interface CatQuestionPayload {
  paperId: string;
  topicId: string;
  topicName: string;
  difficultyB: number;
  discriminationA: number;
  question: PublicQuizQuestion;
}

const ADAPTIVE_STUDENT_KEY = "parikshapro_adaptive_student_id_v1";

function ForgettingCurveSvg({ stability }: { stability: number }) {
  const safeS = Math.max(0.5, stability || 3);
  const maxDays = Math.max(10, Math.round(safeS * 2.5));
  const points = Array.from({ length: 21 }, (_, idx) => {
    const day = (idx / 20) * maxDays;
    const r = retrievabilityFsrs5(day, safeS);
    const x = 16 + (idx / 20) * 208;
    const y = 12 + (1 - r) * 64;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  return (
    <svg viewBox="0 0 240 92" className="h-24 w-full">
      <line x1="16" y1="12" x2="16" y2="76" stroke="#CBD5E1" strokeWidth="1" />
      <line x1="16" y1="76" x2="224" y2="76" stroke="#CBD5E1" strokeWidth="1" />
      {/* 90% Target Retention line */}
      <line
        x1="16"
        y1={12 + 0.1 * 64}
        x2="224"
        y2={12 + 0.1 * 64}
        stroke="#F59E0B"
        strokeDasharray="3 3"
        strokeWidth="1"
      />
      <polyline
        fill="none"
        stroke="#2563EB"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
      <text x="20" y="22" fontSize="8" fill="#F59E0B" fontWeight="600">
        90% Target
      </text>
      <text x="155" y="88" fontSize="8" fill="#64748B">
        0 → {maxDays}d (S={safeS.toFixed(1)}d)
      </text>
    </svg>
  );
}

function AbilityGaugeSvg({
  theta,
  percentile,
}: {
  theta: number;
  percentile: number;
}) {
  const norm = Math.max(0, Math.min(1, (theta + 3.5) / 7));
  const angleRad = Math.PI * (1 - norm);
  const cx = 90;
  const cy = 78;
  const r = 56;
  const nx = cx + r * Math.cos(angleRad);
  const ny = cy - r * Math.sin(angleRad);

  return (
    <svg viewBox="0 0 180 96" className="mx-auto h-24 w-44">
      <path
        d="M 34 78 A 56 56 0 0 1 146 78"
        fill="none"
        stroke="#E2E8F0"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <path
        d="M 34 78 A 56 56 0 0 1 146 78"
        fill="none"
        stroke="#2563EB"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={`${(norm * 176).toFixed(1)} 180`}
      />
      <line
        x1={cx}
        y1={cy}
        x2={nx.toFixed(1)}
        y2={ny.toFixed(1)}
        stroke="#0F172A"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy} r="5" fill="#F59E0B" />
      <text
        x="90"
        y="62"
        textAnchor="middle"
        fontSize="13"
        fontWeight="700"
        fill="#2563EB"
      >
        θ {theta >= 0 ? `+${theta.toFixed(2)}` : theta.toFixed(2)}
      </text>
      <text
        x="90"
        y="93"
        textAnchor="middle"
        fontSize="9"
        fontWeight="600"
        fill="#64748B"
      >
        Est. {percentile}th Percentile
      </text>
    </svg>
  );
}

function AdaptivePracticeContent() {
  const searchParams = useSearchParams();
  const initialCourse = searchParams.get("course")?.trim() || "all";
  const initialTab =
    searchParams.get("tab") === "memory" ? "memory" : "cat";

  const [locale] = useUiLocale();
  const tAd = UI_STRINGS[locale].adaptive;
  const [activeTab, setActiveTab] = useState<"cat" | "memory">(initialTab);
  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [savedPapers, setSavedPapers] = useState<Paper[]>([]);
  const [studentId, setStudentId] = useState<string>("GUEST_STUDENT");
  const [courseFilter, setCourseFilter] = useState<string>(initialCourse);
  const [questionCount, setQuestionCount] = useState<5 | 10 | 15>(10);

  // CAT session state
  const [catStarting, setCatStarting] = useState(false);
  const [catSubmitting, setCatSubmitting] = useState(false);
  const [sessionId, setSessionId] = useState<string>("");
  const [sessionEnvelope, setSessionEnvelope] = useState<string>("");
  const [currentItem, setCurrentItem] = useState<CatQuestionPayload | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState<StudentAnswerValue>(undefined);
  const [theta, setTheta] = useState(0);
  const [standardError, setStandardError] = useState(1.0);
  const [percentile, setPercentile] = useState(50);
  const [studentElo, setStudentElo] = useState(1500);
  const [askedCount, setAskedCount] = useState(0);
  const [targetCount, setTargetCount] = useState(10);
  const [catFinished, setCatFinished] = useState(false);
  const [catError, setCatError] = useState("");
  const [lastFeedback, setLastFeedback] = useState<{
    isCorrect: boolean;
    correctDisplayOption: string;
    explanation: string;
  } | null>(null);
  const [masteryMap, setMasteryMap] = useState<Record<string, TopicMasteryItem>>({});
  const [catSummary, setCatSummary] = useState<{
    totalAnswered: number;
    correctCount: number;
    finalTheta: number;
    finalStandardError: number;
    finalPercentile: number;
    finalElo: number;
  } | null>(null);

  // FSRS-5 Due Micro-Quiz state
  const [dueQueue, setDueQueue] = useState<DueMicroQuizCard[]>([]);
  const [allCards, setAllCards] = useState<FsrsCardState[]>([]);
  const [loadingDue, setLoadingDue] = useState(false);
  const [revealedCardId, setRevealedCardId] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string>("");

  const fetchDueData = useCallback(async (sid: string) => {
    setLoadingDue(true);
    try {
      const res = await fetch(
        `/api/adaptive/due?studentId=${encodeURIComponent(sid)}&limit=12`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        dueQueue?: DueMicroQuizCard[];
        allCards?: FsrsCardState[];
        masteryList?: TopicMasteryItem[];
      };
      setDueQueue(data.dueQueue || []);
      setAllCards(data.allCards || []);
      if (Array.isArray(data.masteryList)) {
        const map: Record<string, TopicMasteryItem> = {};
        for (const m of data.masteryList) map[m.topicId] = m;
        setMasteryMap(map);
      }
    } finally {
      setLoadingDue(false);
    }
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      setInstitute(getActiveInstitute());
      setSavedPapers(getSavedPapers());
      let sid = "GUEST_STUDENT";
      try {
        const stored = window.localStorage.getItem(ADAPTIVE_STUDENT_KEY);
        if (stored && stored.trim()) sid = stored.trim();
      } catch {
        // Ignore storage
      }
      setStudentId(sid);
      void fetchDueData(sid);
    });
    return () => cancelAnimationFrame(raf);
  }, [fetchDueData]);

  const visiblePresets = useMemo(
    () => getVisiblePresetsForInstitute(institute, false),
    [institute]
  );

  const handleStudentIdChange = (nextVal: string) => {
    setStudentId(nextVal);
    try {
      window.localStorage.setItem(ADAPTIVE_STUDENT_KEY, nextVal);
    } catch {
      // Ignore
    }
  };

  const handleStartCat = async () => {
    setCatStarting(true);
    setCatError("");
    setLastFeedback(null);
    setCatFinished(false);
    setCatSummary(null);
    setSelectedAnswer(undefined);

    try {
      const res = await fetch("/api/adaptive/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "start",
          instituteId: institute.id,
          institute,
          studentId: studentId.trim() || "GUEST_STUDENT",
          courseId: courseFilter,
          questionCount,
          localPapers: savedPapers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || `Failed to start (${res.status})`);
      }
      setSessionId(data.sessionId);
      setSessionEnvelope(data.sessionEnvelope);
      setCurrentItem(data.nextQuestion);
      setTheta(data.theta ?? 0);
      setStandardError(data.standardError ?? 1);
      setPercentile(data.percentile ?? 50);
      setStudentElo(data.studentElo ?? 1500);
      setAskedCount(0);
      setTargetCount(data.targetCount ?? questionCount);
      if (data.masteryMap) setMasteryMap(data.masteryMap);
    } catch (err) {
      setCatError(
        err instanceof Error ? err.message : "Could not start Adaptive CAT."
      );
    } finally {
      setCatStarting(false);
    }
  };

  const handleSubmitCatAnswer = async () => {
    if (!currentItem || selectedAnswer === undefined || selectedAnswer === "") {
      return;
    }
    setCatSubmitting(true);
    setCatError("");

    try {
      const res = await fetch("/api/adaptive/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "answer",
          instituteId: institute.id,
          institute,
          sessionId,
          sessionEnvelope,
          paperId: currentItem.paperId,
          questionId: currentItem.question.id,
          answer: selectedAnswer,
          localPapers: savedPapers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || `Failed to grade (${res.status})`);
      }
      setSessionEnvelope(data.sessionEnvelope);
      setTheta(data.newTheta);
      setStandardError(data.standardError);
      setPercentile(data.percentile);
      setStudentElo(data.studentElo);
      setAskedCount(data.askedCount);
      if (data.masteryMap) setMasteryMap(data.masteryMap);

      setLastFeedback({
        isCorrect: Boolean(data.isCorrect),
        correctDisplayOption: String(data.correctDisplayOption || ""),
        explanation: String(data.explanation || ""),
      });

      setSelectedAnswer(undefined);
      if (data.finished || !data.nextQuestion) {
        setCatFinished(true);
        setCurrentItem(null);
        setCatSummary(data.summary);
        void fetchDueData(studentId.trim() || "GUEST_STUDENT");
      } else {
        setCurrentItem(data.nextQuestion);
      }
    } catch (err) {
      setCatError(err instanceof Error ? err.message : "Could not submit step.");
    } finally {
      setCatSubmitting(false);
    }
  };

  const handleFsrsGrade = async (card: FsrsCardState, grade: FsrsRating) => {
    setReviewingId(card.itemId);
    setReviewNotice("");
    try {
      const res = await fetch("/api/adaptive/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: studentId.trim() || "GUEST_STUDENT",
          itemId: card.itemId,
          paperId: card.paperId,
          topicId: card.topicId,
          topicName: card.topicName,
          questionPreview: card.questionPreview,
          grade,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Review update failed");

      setReviewNotice(
        `Scheduled "${card.topicName || card.topicId}" for ${data.intervalDays} day(s) (S=${data.nextCard.stability}d).`
      );
      setRevealedCardId(null);
      await fetchDueData(studentId.trim() || "GUEST_STUDENT");
    } catch (err) {
      setReviewNotice(
        err instanceof Error ? err.message : "Could not schedule card."
      );
    } finally {
      setReviewingId(null);
    }
  };

  const masteryList = useMemo(
    () => Object.values(masteryMap).sort((a, b) => a.mastery - b.mastery),
    [masteryMap]
  );

  const avgStability = useMemo(() => {
    if (allCards.length === 0) return 3.2;
    return (
      allCards.reduce((acc, c) => acc + Math.max(0.5, c.stability), 0) /
      allCards.length
    );
  }, [allCards]);

  const adaptiveAccess = evaluateFeatureAccess(institute, "adaptivePractice");
  const isMl = locale === "ml";

  if (!adaptiveAccess.allowed) {
    return (
      <AppShell
        pageTitle={isMl ? "അഡാപ്റ്റീവ് പ്രാക്ടീസ്" : "Adaptive Practice & Memory"}
      >
        <div className="py-8">
          <UpgradeFeatureCard
            feature="adaptivePractice"
            institute={institute}
            customReason={adaptiveAccess.reason}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell pageTitle={tAd.title}>
      <div className="space-y-5">
        {/* Header & Student Scope Bar */}
        <div className="rounded-2xl border border-[#E5E7F5] bg-white p-4 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#1E2240] dark:text-white">
                  {tAd.title}
                </h1>
                <span
                  title="Adaptive difficulty + spaced repetition memory schedule"
                  className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                >
                  <Sparkles className="h-3 w-3" />
                  {tAd.skillGaugeTitle}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-200">
                {tAd.subtitle}
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] p-1 dark:border-[#2A305C] dark:bg-[#131730]">
              <button
                type="button"
                onClick={() => setActiveTab("cat")}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                  activeTab === "cat"
                    ? "bg-white text-indigo-800 shadow-xs dark:bg-[#1E2346] dark:text-white"
                    : "text-slate-600 dark:text-slate-200"
                }`}
              >
                <Gauge className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
                {tAd.title}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("memory")}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                  activeTab === "memory"
                    ? "bg-white text-indigo-800 shadow-xs dark:bg-[#1E2346] dark:text-white"
                    : "text-slate-600 dark:text-slate-200"
                }`}
              >
                <Brain className="h-3.5 w-3.5 text-amber-500" />
                {tAd.tabDailyRevision} ({dueQueue.length})
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-200">
                <User className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
                {isMl ? "വിദ്യാർത്ഥി ഐഡി / രജിസ്റ്റർ നമ്പർ" : "Student Register / ID"}
              </label>
              <input
                type="text"
                value={studentId}
                onChange={(e) => handleStudentIdChange(e.target.value)}
                onBlur={() => void fetchDueData(studentId.trim() || "GUEST_STUDENT")}
                placeholder="e.g., PSC-101"
                className="min-h-[42px] w-full rounded-xl border border-[#E5E7F5] bg-white px-3 text-xs font-semibold uppercase text-[#1E2240] dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-200">
                <Target className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
                {isMl ? "കോഴ്സ് തിരഞ്ഞെടുക്കുക" : "Course"}
              </label>
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[#E5E7F5] bg-white px-3 text-xs font-medium text-[#1E2240] dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white"
              >
                <option value="all">{isMl ? "എല്ലാ കോഴ്സുകളും" : "All Enabled Courses"}</option>
                {visiblePresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-200">
                <Activity className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
                {isMl ? "ചോദ്യങ്ങളുടെ എണ്ണം" : "Number of Questions"}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {([5, 10, 15] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setQuestionCount(cnt)}
                    className={`min-h-[42px] rounded-xl border text-xs font-bold transition ${
                      questionCount === cnt
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-[#E5E7F5] bg-white text-slate-700 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-slate-200"
                    }`}
                  >
                    {cnt} {isMl ? "ചോദ്യങ്ങൾ" : "Qs"}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {activeTab === "cat" ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Adaptive Player */}
            <div className="space-y-4 lg:col-span-8">
              {catError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                  {catError}
                </div>
              )}

              {lastFeedback && (
                <div
                  className={`rounded-2xl border p-4 text-xs ${
                    lastFeedback.isCorrect
                      ? "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-100"
                      : "border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-100"
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    {lastFeedback.isCorrect ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        {isMl
                          ? "ശരിയുത്തരം! നിങ്ങളുടെ നിലവാരം ഉയർന്നു."
                          : "Correct! Difficulty level updated."}
                      </>
                    ) : (
                      <>
                        <XCircle className="h-4 w-4 text-rose-600" />
                        {isMl
                          ? `തെറ്റാണ് — ഇന്നത്തെ റിവിഷൻ പട്ടികയിൽ ചേർത്തു (ശരിയുത്തരം: ${lastFeedback.correctDisplayOption})`
                          : `Wrong — Added to Today's Revision List (Answer: ${lastFeedback.correctDisplayOption})`}
                      </>
                    )}
                  </div>
                  {lastFeedback.explanation && (
                    <div className="mt-1.5 text-[11px] opacity-90">
                      <MathText text={lastFeedback.explanation} />
                    </div>
                  )}
                </div>
              )}

              {catFinished && catSummary ? (
                <div className="rounded-2xl border border-[#E5E7F5] bg-white p-6 dark:border-[#2A305C] dark:bg-[#171B36]">
                  <div className="flex items-center gap-2 text-emerald-600">
                    <Award className="h-5 w-5" />
                    <h2 className="text-base font-bold text-[#1E2240] dark:text-white">
                      {isMl ? "സ്മാർട്ട് പരിശീലനം പൂർത്തിയായി!" : "Smart Practice Complete!"}
                    </h2>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl bg-[#F5F7FF] p-3 dark:bg-[#1E2346]">
                      <p className="text-[11px] text-slate-600 dark:text-slate-200">
                        {isMl ? "ശരിയുത്തരങ്ങൾ" : "Accuracy"}
                      </p>
                      <p className="text-lg font-bold text-[#1E2240] dark:text-white">
                        {catSummary.correctCount}/{catSummary.totalAnswered}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F5F7FF] p-3 dark:bg-[#1E2346]">
                      <p className="text-[11px] text-slate-600 dark:text-slate-200">
                        {tAd.skillGaugeTitle}
                      </p>
                      <p className="text-lg font-bold text-indigo-700 dark:text-indigo-300">
                        {catSummary.finalTheta.toFixed(2)} ±{" "}
                        {catSummary.finalStandardError.toFixed(2)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F5F7FF] p-3 dark:bg-[#1E2346]">
                      <p className="text-[11px] text-slate-600 dark:text-slate-200">
                        {isMl ? "പെർസന്റൈൽ" : "Percentile"}
                      </p>
                      <p className="text-lg font-bold text-emerald-600">
                        {catSummary.finalPercentile}%ile
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F5F7FF] p-3 dark:bg-[#1E2346]">
                      <p className="text-[11px] text-slate-600 dark:text-slate-200">
                        {isMl ? "സ്കോർ പോയിന്റ്" : "Skill Points"}
                      </p>
                      <p className="text-lg font-bold text-amber-600">
                        {catSummary.finalElo}
                      </p>
                    </div>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleStartCat()}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Run Another Adaptive Set
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("memory")}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:text-white"
                    >
                      <Brain className="h-3.5 w-3.5 text-amber-500" />
                      Review Weak Cards ({dueQueue.length})
                    </button>
                  </div>
                </div>
              ) : currentItem ? (
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#0F172A] px-2.5 py-0.5 text-xs font-bold text-white dark:bg-[#2563EB]">
                        Item {askedCount + 1} / {targetCount}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {currentItem.topicName}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-300">
                      b={currentItem.difficultyB.toFixed(2)} · a=
                      {currentItem.discriminationA.toFixed(2)}
                    </span>
                  </div>

                  <div className="font-malayalam text-sm font-medium leading-relaxed text-[#0F172A] dark:text-white">
                    {(() => {
                      const qLines = getQuestionDisplayLines(currentItem.question);
                      return (
                        <>
                          <div>
                            <MathText text={qLines.primary} />
                          </div>
                          {qLines.secondary && (
                            <div className="mt-1 text-slate-600 dark:text-slate-300">
                              <MathText text={qLines.secondary} />
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>

                  {currentItem.question.cbtType === "NUMERICAL_VALUE" ? (
                    <div className="mt-4">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={
                          typeof selectedAnswer === "string" ||
                          typeof selectedAnswer === "number"
                            ? String(selectedAnswer)
                            : ""
                        }
                        onChange={(e) => setSelectedAnswer(e.target.value)}
                        placeholder="Enter numerical value"
                        className="min-h-[44px] w-full max-w-xs rounded-lg border border-[#E2E8F0] px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  ) : (
                    <div className="mt-4 space-y-2">
                      {(["A", "B", "C", "D"] as OptionKey[]).map((optKey) => {
                        const isMsq = currentItem.question.cbtType === "MSQ";
                        const chosenArr = Array.isArray(selectedAnswer)
                          ? selectedAnswer
                          : typeof selectedAnswer === "string" && selectedAnswer
                          ? [selectedAnswer]
                          : [];
                        const active = chosenArr.includes(optKey);
                        const lines = getOptionDisplayLines(
                          currentItem.question,
                          optKey
                        );
                        return (
                          <button
                            key={optKey}
                            type="button"
                            onClick={() => {
                              if (!isMsq) {
                                setSelectedAnswer(optKey);
                              } else {
                                const next = new Set(chosenArr);
                                if (next.has(optKey)) next.delete(optKey);
                                else next.add(optKey);
                                setSelectedAnswer(Array.from(next));
                              }
                            }}
                            className={`flex min-h-[46px] w-full items-start gap-3 rounded-lg border px-3.5 py-2.5 text-left text-xs transition ${
                              active
                                ? "border-[#2563EB] bg-blue-50 text-[#0F172A] ring-1 ring-[#2563EB]/30 dark:bg-blue-500/20 dark:text-white"
                                : "border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
                            }`}
                          >
                            <span
                              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                active
                                  ? "bg-[#2563EB] text-white"
                                  : "bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-white"
                              }`}
                            >
                              {optKey}
                            </span>
                            <div className="font-malayalam flex-1 space-y-0.5 pt-0.5">
                              <div>
                                <MathText text={lines.primary} />
                              </div>
                              {lines.secondary && (
                                <div className="text-slate-600 dark:text-slate-300">
                                  <MathText text={lines.secondary} />
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-5 flex justify-end">
                    <button
                      type="button"
                      disabled={
                        catSubmitting ||
                        selectedAnswer === undefined ||
                        selectedAnswer === "" ||
                        (Array.isArray(selectedAnswer) &&
                          selectedAnswer.length === 0)
                      }
                      onClick={() => void handleSubmitCatAnswer()}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-45 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                    >
                      {catSubmitting && (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      )}
                      Submit &amp; Calibrate Next Item
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                  <Gauge className="mx-auto h-10 w-10 text-[#2563EB]" />
                  <h2 className="mt-3 text-base font-bold text-[#0F172A] dark:text-white">
                    Start IRT 2PL Computer-Adaptive Test
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-300">
                    Each question is selected in real time using Fisher Information
                    around your Bayesian EAP ability score (θ). Answer keys stay
                    100% on the server.
                  </p>
                  <button
                    type="button"
                    disabled={catStarting}
                    onClick={() => void handleStartCat()}
                    className="mt-5 inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-[#0F172A] px-6 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                  >
                    {catStarting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" />
                    )}
                    Launch Adaptive Session ({questionCount} Qs)
                  </button>
                </div>
              )}
            </div>

            {/* Right: Live Ability Gauge + BKT Topic Mastery Bars */}
            <div className="space-y-4 lg:col-span-4">
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs font-bold text-[#0F172A] dark:text-white">
                  <span className="inline-flex items-center gap-1.5">
                    <TrendingUp className="h-4 w-4 text-[#2563EB]" />
                    Live Ability Estimate
                  </span>
                  <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                    Elo {studentElo}
                  </span>
                </div>
                <AbilityGaugeSvg theta={theta} percentile={percentile} />
                <div className="mt-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-300">
                  <span>SE(θ): {standardError.toFixed(2)}</span>
                  <span>Target Stop: ≤ 0.35</span>
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold text-[#0F172A] dark:text-white">
                  <Flame className="h-4 w-4 text-amber-500" />
                  BKT Topic Mastery ({masteryList.length})
                </h3>
                {masteryList.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-slate-500 dark:text-slate-300">
                    Answer adaptive items or review cards to compute live topic mastery probabilities.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {masteryList.map((m) => {
                      const pct = Math.round(m.mastery * 100);
                      const barCls =
                        m.band === "MASTERED"
                          ? "bg-emerald-500"
                          : m.band === "DEVELOPING"
                          ? "bg-[#2563EB]"
                          : "bg-amber-500";
                      return (
                        <div key={m.topicId} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                              {m.topicName}
                            </span>
                            <span className="font-mono font-bold text-[#0F172A] dark:text-white">
                              {pct}% · {m.band}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full transition-all ${barCls}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Today's Memory-Decay Micro-Quiz (FSRS-5) */
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              {reviewNotice && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {reviewNotice}
                </div>
              )}

              {loadingDue ? (
                <div className="flex min-h-[200px] items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Calculating FSRS-5 forgetting curves...
                </div>
              ) : dueQueue.length === 0 ? (
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                  <Brain className="mx-auto h-10 w-10 text-emerald-500" />
                  <h2 className="mt-3 text-base font-bold text-[#0F172A] dark:text-white">
                    Zero Due Concept Reviews Today
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-300">
                    Missed questions from Adaptive CAT automatically enter your FSRS-5 spaced-repetition vault, or you can run an Adaptive CAT quiz now.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("cat")}
                    className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Gauge className="h-4 w-4" />
                    Practice Adaptive CAT
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {dueQueue.map((entry) => {
                    const card = entry.card;
                    const isRevealed = revealedCardId === card.itemId;
                    const projAgain = 1;
                    const projHard = nextIntervalFsrs5(Math.max(0.5, card.stability * 0.8));
                    const projGood = nextIntervalFsrs5(Math.max(1, card.stability * 2.1));
                    const projEasy = nextIntervalFsrs5(Math.max(2, card.stability * 3.0));

                    return (
                      <div
                        key={card.itemId}
                        className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[#2563EB] dark:bg-blue-500/20 dark:text-sky-300">
                            {card.topicName || card.topicId}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                            <Clock className="h-3.5 w-3.5" />
                            Recall Est: {Math.round(entry.retrievability * 100)}% · Stability{" "}
                            {card.stability.toFixed(1)}d
                          </span>
                        </div>

                        <div className="font-malayalam text-sm font-medium text-[#0F172A] dark:text-white">
                          <MathText
                            text={
                              card.questionPreview ||
                              `Concept Recall: ${card.topicName || card.topicId}`
                            }
                          />
                        </div>

                        {!isRevealed ? (
                          <button
                            type="button"
                            onClick={() => setRevealedCardId(card.itemId)}
                            className="mt-3 inline-flex min-h-[40px] items-center rounded-lg border border-[#E2E8F0] bg-slate-50 px-4 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          >
                            Rate Memory Retention →
                          </button>
                        ) : (
                          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {(
                              [
                                {
                                  grade: 1 as FsrsRating,
                                  label: "Again",
                                  sub: `${projAgain}d`,
                                  cls: "border-red-300 bg-red-50 text-red-800 hover:bg-red-100",
                                },
                                {
                                  grade: 2 as FsrsRating,
                                  label: "Hard",
                                  sub: `${projHard}d`,
                                  cls: "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100",
                                },
                                {
                                  grade: 3 as FsrsRating,
                                  label: "Good",
                                  sub: `${projGood}d`,
                                  cls: "border-blue-300 bg-blue-50 text-[#1D4ED8] hover:bg-blue-100",
                                },
                                {
                                  grade: 4 as FsrsRating,
                                  label: "Easy",
                                  sub: `${projEasy}d`,
                                  cls: "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
                                },
                              ] as const
                            ).map((btn) => (
                              <button
                                key={btn.grade}
                                type="button"
                                disabled={reviewingId === card.itemId}
                                onClick={() => void handleFsrsGrade(card, btn.grade)}
                                className={`min-h-[44px] rounded-lg border px-3 py-1.5 text-center text-xs font-bold transition ${btn.cls}`}
                              >
                                <div>{btn.label}</div>
                                <div className="text-[10px] font-medium opacity-80">
                                  ~{btn.sub}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-4 lg:col-span-4">
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-2 text-xs font-bold text-[#0F172A] dark:text-white">
                  FSRS-5 Forgetting Curve
                </h3>
                <ForgettingCurveSvg stability={avgStability} />
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-300">
                  Cards are scheduled dynamically so you review right before recall probability drops below 90%.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function AdaptivePracticePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs text-slate-500">
          Loading Adaptive Practice...
        </div>
      }
    >
      <AdaptivePracticeContent />
    </Suspense>
  );
}
