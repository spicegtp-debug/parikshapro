"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  GraduationCap,
  Hash,
  Loader2,
  MessageCircle,
  Phone,
  Play,
  RotateCcw,
  Send,
  Trophy,
  User,
  XCircle,
} from "lucide-react";
import MathText from "@/components/MathText";
import {
  getExplanationDisplayLines,
  getOptionDisplayLines,
  getQuestionDisplayLines,
} from "@/lib/bilingual";
import { toInstituteTitleCase } from "@/lib/format";
import {
  checkDuplicateRegisterNumber,
  fetchPaperFromFirestore,
  maskPhoneNumber,
  submitQuizToFirestore,
  subscribeToPaperSubmissions,
} from "@/lib/firestore-service";
import { DEFAULT_BRANDING, DEFAULT_SAMPLE_PAPER } from "@/lib/sample-data";
import { buildShareableQuizUrl, buildWhatsAppShareUrl } from "@/lib/share";
import {
  getActivePaperStrict,
  getBranding,
  getSavedPapers,
  resetLeaderboard,
} from "@/lib/storage";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import {
  InstituteBranding,
  Paper,
  Submission,
} from "@/types/schema";

type QuizStage = "intro" | "running" | "result";

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface QuizRunnerProps {
  paperId?: string;
  standaloneStudentView?: boolean;
}

export default function QuizRunner({
  paperId,
  standaloneStudentView = false,
}: QuizRunnerProps) {
  const [paper, setPaper] = useState<Paper>(DEFAULT_SAMPLE_PAPER);
  const [branding, setBranding] = useState<InstituteBranding>(DEFAULT_BRANDING);
  const [loadingPaper, setLoadingPaper] = useState<boolean>(Boolean(paperId));
  const [notFound, setNotFound] = useState<boolean>(false);

  const [leaderboard, setLeaderboard] = useState<Submission[]>([]);
  const [syncSource, setSyncSource] = useState<"firestore" | "local">("local");

  const [stage, setStage] = useState<QuizStage>("intro");
  const [studentName, setStudentName] = useState("");
  const [registerNumber, setRegisterNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [formError, setFormError] = useState("");
  const [checkingStart, setCheckingStart] = useState(false);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);
  const [totalDurationSeconds, setTotalDurationSeconds] = useState(15 * 60);
  const [latestEntry, setLatestEntry] = useState<Submission | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [locale, setLocale] = useUiLocale();
  const t = UI_STRINGS[locale].quiz;

  useEffect(() => {
    let active = true;

    async function loadPaperAndBrand() {
      if (paperId) {
        setLoadingPaper(true);
        setNotFound(false);
        const res = await fetchPaperFromFirestore(paperId);
        if (!active) return;
        if (!res) {
          setNotFound(true);
          setLoadingPaper(false);
          return;
        }
        setPaper(res.paper);
        setBranding(res.institute);
        const dur =
          (res.paper.durationMinutes || res.institute.durationMinutes || 15) *
          60;
        setSecondsLeft(dur);
        setTotalDurationSeconds(dur);
        setLoadingPaper(false);
      } else {
        const localPaper = getActivePaperStrict() || getSavedPapers()[0] || null;
        const localBrand = getBranding();
        if (!localPaper || localPaper.questions.length === 0) {
          setNotFound(true);
          return;
        }
        setPaper(localPaper);
        setBranding(localBrand);
        const dur = (localBrand.durationMinutes || 15) * 60;
        setSecondsLeft(dur);
        setTotalDurationSeconds(dur);
      }
    }

    void loadPaperAndBrand();

    if (!paperId) {
      const onSync = () => {
        const p = getActivePaperStrict() || getSavedPapers()[0] || null;
        const b = getBranding();
        if (p && p.questions.length > 0) {
          setPaper(p);
          setNotFound(false);
        } else {
          setNotFound(true);
        }
        setBranding(b);
      };
      window.addEventListener("parikshapro-branding-updated", onSync);
      window.addEventListener("parikshapro-paper-updated", onSync);
      return () => {
        active = false;
        window.removeEventListener("parikshapro-branding-updated", onSync);
        window.removeEventListener("parikshapro-paper-updated", onSync);
      };
    }

    return () => {
      active = false;
    };
  }, [paperId]);

  useEffect(() => {
    if (!paper?.id || notFound) return;
    const unsubscribe = subscribeToPaperSubmissions(
      paper.id,
      (entries, source) => {
        setLeaderboard(entries);
        setSyncSource(source);
      }
    );
    return () => unsubscribe();
  }, [paper?.id, notFound]);

  const quizQuestions = useMemo(
    () => paper.questions.filter((q) => (q.questionType || "mcq") === "mcq"),
    [paper.questions]
  );

  const positiveMark =
    paper.markingScheme?.positiveMark ?? paper.positiveMark ?? 1;
  const negativeMark =
    paper.markingScheme?.negativeMark ??
    paper.negativeMark ??
    (paper.pattern === "Kerala PSC" ? 0.33 : 0);
  const markingBadge =
    negativeMark > 0
      ? `+${positiveMark} / -${negativeMark}`
      : `+${positiveMark} / 0`;

  const finalizeQuiz = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);

    let correctCount = 0;
    let wrongCount = 0;
    let skippedCount = 0;
    let totalMaxScore = 0;
    let earnedScore = 0;

    for (const q of quizQuestions) {
      const marks = q.marks || positiveMark;
      totalMaxScore += marks;
      const chosen = answers[q.id];
      if (!chosen) {
        skippedCount++;
      } else if (chosen === q.correctAnswer) {
        correctCount++;
        earnedScore += marks;
      } else {
        wrongCount++;
        earnedScore -= negativeMark;
      }
    }

    const finalScore = Number(earnedScore.toFixed(2));
    const maxScore = Number(totalMaxScore.toFixed(2));
    const timeTaken = Math.max(1, totalDurationSeconds - secondsLeft);
    const cleanPhone = phone.trim();
    const cleanReg = registerNumber.trim().toUpperCase();

    const entry: Submission = {
      id: `attempt-${Date.now()}`,
      paperId: paper.id,
      instituteId: paper.instituteId,
      registerNumber: cleanReg,
      name: studentName.trim() || "Guest Candidate",
      phone: cleanPhone,
      maskedPhone: cleanPhone ? maskPhoneNumber(cleanPhone) : "—",
      score: finalScore,
      maxScore,
      correctCount,
      wrongCount,
      skippedCount,
      timeTakenSeconds: timeTaken,
      submittedAt: new Date().toISOString(),
      pattern: paper.courseName || paper.pattern,
    };

    const { duplicateError, submissionId } = await submitQuizToFirestore(
      paper.id,
      entry
    );

    if (duplicateError) {
      setFormError(duplicateError);
      setStage("intro");
      setSubmitting(false);
      return;
    }

    setLatestEntry({ ...entry, id: submissionId });
    setStage("result");
    setSubmitting(false);
  }, [
    answers,
    negativeMark,
    paper.courseName,
    paper.id,
    paper.instituteId,
    paper.pattern,
    phone,
    positiveMark,
    quizQuestions,
    registerNumber,
    secondsLeft,
    studentName,
    submitting,
    totalDurationSeconds,
  ]);

  useEffect(() => {
    if (stage !== "running") return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setTimeout(() => {
            void finalizeQuiz();
          }, 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [stage, finalizeQuiz]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!studentName.trim()) {
      setFormError("Please enter your full name to begin the exam.");
      return;
    }
    if (!registerNumber.trim()) {
      setFormError("Please enter your Register Number to begin the exam.");
      return;
    }
    if (phone.trim()) {
      const cleanPhone = phone.replace(/\D/g, "");
      if (cleanPhone.length < 8) {
        setFormError(
          "If entering a phone number, please provide at least 8 digits."
        );
        return;
      }
    }
    if (quizQuestions.length === 0) {
      setFormError(
        "This paper has no MCQ questions. Please add MCQs before starting."
      );
      return;
    }

    setCheckingStart(true);
    const isDuplicate = await checkDuplicateRegisterNumber(
      paper.id,
      registerNumber
    );
    setCheckingStart(false);

    if (isDuplicate) {
      setFormError(
        `Register Number "${registerNumber.trim().toUpperCase()}" has already submitted this exam. Duplicate attempts are not allowed.`
      );
      return;
    }

    const durationSecs =
      (paper.durationMinutes || branding.durationMinutes || 15) * 60;
    setTotalDurationSeconds(durationSecs);
    setSecondsLeft(durationSecs);
    setAnswers({});
    setCurrentIdx(0);
    setStage("running");
  };

  const handleRetake = () => {
    setStage("intro");
    setAnswers({});
    setCurrentIdx(0);
    setLatestEntry(null);
    setFormError("");
  };

  const handleCopyUrl = async () => {
    const url = buildShareableQuizUrl(paper, branding);
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2200);
  };

  if (loadingPaper) {
    return (
      <div className="mx-auto flex min-h-[55vh] max-w-4xl flex-col items-center justify-center px-4 py-12 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#0F172A] mb-3 dark:text-sky-300" />
        <p className="text-sm font-medium text-[#0F172A] dark:text-white">
          Loading Mock Test...
        </p>
      </div>
    );
  }

  if (notFound || (standaloneStudentView && paper.isPublished === false)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <AlertCircle className="mx-auto h-8 w-8 text-slate-400 mb-3 dark:text-slate-100" />
          <h1 className="text-base font-semibold text-[#0F172A] dark:text-white">
            {paper.isPublished === false && !notFound
              ? "Mock Test Archived"
              : "Mock Test Not Found"}
          </h1>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-100">
            {paper.isPublished === false && !notFound
              ? "This mock test has been archived by the institute and is currently unavailable."
              : "This quiz link may not be synced to Firestore yet or the paper ID is invalid."}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center rounded-md bg-[#0F172A] px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700"
          >
            Back to Overview
          </Link>
        </div>
      </div>
    );
  }

  const currentQuestion = quizQuestions[currentIdx];
  const whatsAppUrl = buildWhatsAppShareUrl(paper, branding);
  const formattedInstituteName = toInstituteTitleCase(branding.instituteName);
  const shareUrlPath = `/quiz/${paper.id}`;
  const durationMins =
    paper.durationMinutes || branding.durationMinutes || 15;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
      {/* Institute White-Label Banner */}
      <div className="mb-6 rounded-lg border border-[#E2E8F0] bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#E2E8F0] bg-white dark:border-slate-700">
              {branding.whiteLabelMode && branding.logoBase64 ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={branding.logoBase64}
                  alt={formattedInstituteName}
                  className="h-full w-full object-contain p-1"
                />
              ) : branding.whiteLabelMode ? (
                <Building2 className="h-6 w-6 text-[#0F172A]" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src="/parikshapro-logo.jpg"
                  alt="ParikshaPro"
                  className="h-full w-full object-cover scale-[1.8] mix-blend-multiply"
                />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-[#0F172A] sm:text-lg dark:text-white">
                  {formattedInstituteName}
                </h1>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-100">
                  • {t.onlineMockTest}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5 dark:text-slate-100">
                {paper.examTitle || branding.examTitle || paper.title}
              </p>
            </div>
          </div>

          {stage === "running" ? (
            <div
              className={`flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-sm font-bold ${
                secondsLeft <= 60
                  ? "animate-pulse border-red-300 bg-red-50 text-red-700 dark:border-red-700 dark:bg-red-950/60 dark:text-red-200"
                  : secondsLeft <= 180
                  ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              }`}
              title={t.timeLeft}
            >
              <Clock className="h-4 w-4" />
              <span className="font-sans text-[11px] font-semibold uppercase tracking-wide hidden sm:inline">
                {t.timeLeft}:
              </span>
              <span>{formatTimer(secondsLeft)}</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {standaloneStudentView && (
                <div className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setLocale("en")}
                    className={`rounded px-2 py-1 ${
                      locale === "en"
                        ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                        : "text-slate-600 dark:text-slate-100"
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocale("ml")}
                    className={`rounded px-2 py-1 ${
                      locale === "ml"
                        ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                        : "text-slate-600 dark:text-slate-100"
                    }`}
                  >
                    മലയാളം
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#2563EB] hover:bg-blue-50/60 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Link
                  </>
                )}
              </button>
              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {t.shareWhatsApp}
              </a>
              {!standaloneStudentView && (
                <Link
                  href="/paper"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                >
                  <FileText className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
                  {t.viewA4Paper}
                </Link>
              )}
            </div>
          )}
        </div>

        {!standaloneStudentView && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2.5 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-100">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Student URL:{" "}
                <Link
                  href={shareUrlPath}
                  className="font-mono font-medium text-[#2563EB] hover:underline dark:text-sky-300"
                >
                  {shareUrlPath}
                </Link>
              </span>
              <span>•</span>
              <Link
                href={`/results/${encodeURIComponent(paper.id)}`}
                className="font-medium text-[#0F172A] hover:underline dark:text-white"
              >
                View Live Results →
              </Link>
            </div>
            <span>
              {syncSource === "firestore"
                ? "Firestore Live Sync Active"
                : "Local Demo Sync"}
            </span>
          </div>
        )}
      </div>

      {/* STAGE 1: INTRO & STUDENT REGISTRATION */}
      {stage === "intro" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => void handleStart(e)}
            className="space-y-5 rounded-lg border border-[#E2E8F0] bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <h2 className="text-base font-semibold text-[#0F172A] dark:text-white">
                {t.registrationTitle}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-100">
                {t.registrationDesc}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-100">
                  {t.questions}
                </p>
                <p className="text-lg font-semibold text-[#0F172A] dark:text-white">
                  {quizQuestions.length}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-100">
                  {t.duration}
                </p>
                <p className="text-lg font-semibold text-[#0F172A] dark:text-white">
                  {durationMins}m
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-100">
                  {t.marking}
                </p>
                <p className="text-sm font-semibold text-[#2563EB] mt-0.5 dark:text-sky-300">
                  {markingBadge}
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5 dark:text-slate-100">
                  {t.studentNameLabel} *
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400 dark:text-slate-200" />
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder={t.studentNamePlaceholder}
                    className="min-h-[44px] w-full rounded-md border border-[#E2E8F0] pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5 dark:text-slate-100">
                  {t.registerNumberLabel} *
                </label>
                <div className="relative">
                  <Hash className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400 dark:text-slate-200" />
                  <input
                    type="text"
                    required
                    value={registerNumber}
                    onChange={(e) => setRegisterNumber(e.target.value)}
                    placeholder={t.registerNumberPlaceholder}
                    className="min-h-[44px] w-full rounded-md border border-[#E2E8F0] pl-9 pr-3.5 py-2.5 text-base sm:text-sm uppercase text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5 dark:text-slate-100">
                  {t.mobileLabel}
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400 dark:text-slate-200" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t.mobilePlaceholder}
                    className="min-h-[44px] w-full rounded-md border border-[#E2E8F0] pl-9 pr-3.5 py-2.5 text-base sm:text-sm text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
                  />
                </div>
              </div>
            </div>

            {formError && (
              <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={checkingStart}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#0F172A] px-4 py-3 text-sm sm:text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-blue-700"
            >
              {checkingStart ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              {t.startTestBtn}
            </button>
          </form>

          {/* Shared Leaderboard Card */}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#F59E0B]" />
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                  {t.rankList} ({leaderboard.length})
                </h3>
              </div>
              {syncSource === "local" && (
                <button
                  type="button"
                  onClick={() => setLeaderboard(resetLeaderboard(paper.id))}
                  className="text-[11px] font-medium text-slate-400 hover:text-slate-600 dark:text-slate-100 dark:hover:text-white"
                >
                  {t.reset}
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-[360px] overflow-y-auto">
              {leaderboard.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400 dark:text-slate-100">
                  No submissions yet. Be the first to top the rank list!
                </p>
              ) : (
                leaderboard.slice(0, 15).map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          idx === 0
                            ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                            : "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-white"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#0F172A] dark:text-white">
                          {entry.name}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-100">
                          {entry.registerNumber} •{" "}
                          {formatTimer(entry.timeTakenSeconds)}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      <p className="text-xs font-semibold text-[#2563EB] dark:text-sky-300">
                        {entry.score}/{entry.maxScore}
                      </p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-100">
                        {entry.correctCount}✓ {entry.wrongCount}✗
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* STAGE 2: ACTIVE EXAM */}
      {stage === "running" && currentQuestion && (
        <div className="space-y-4">
          {/* Question Number Palette */}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2 dark:text-slate-100">
              <span>
                {t.questionOf}{" "}
                <strong className="text-[#0F172A] dark:text-white">{currentIdx + 1}</strong>{" "}
                {t.of} {quizQuestions.length}
              </span>
              <span>
                {t.answered}:{" "}
                <strong className="text-[#2563EB] dark:text-sky-300">
                  {Object.keys(answers).length}
                </strong>
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quizQuestions.map((q, idx) => {
                const isAnswered = Boolean(answers[q.id]);
                const isCurrent = idx === currentIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`h-8 w-8 rounded-md text-xs font-semibold transition ${
                      isCurrent
                        ? "bg-[#0F172A] text-white dark:bg-white dark:text-[#0F172A]"
                        : isAnswered
                        ? "bg-[#2563EB] text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Question Card */}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between mb-3">
              <span className="rounded bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-0.5 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                Q{currentIdx + 1}
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-100">
                {negativeMark > 0
                  ? `+${currentQuestion.marks || positiveMark} / -${negativeMark}`
                  : `+${currentQuestion.marks || positiveMark}`}
              </span>
            </div>

            {(() => {
              const qLines = getQuestionDisplayLines(currentQuestion);
              return (
                <div className="space-y-1.5">
                  <div className="font-malayalam text-base font-medium text-[#0F172A] sm:text-[17px] dark:text-white">
                    <MathText text={qLines.primary} />
                  </div>
                  {qLines.secondary && (
                    <div className="text-sm text-slate-600 dark:text-slate-100">
                      <MathText text={qLines.secondary} />
                    </div>
                  )}
                </div>
              );
            })()}

            {currentQuestion.diagram_data_url && (
              <div className="my-3 flex justify-center rounded-lg border border-[#E2E8F0] bg-white p-2 dark:border-slate-700">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentQuestion.diagram_data_url}
                  alt={`Question ${currentIdx + 1} diagram`}
                  className="max-h-56 w-auto rounded object-contain bg-white"
                />
              </div>
            )}

            <div className="mt-5 space-y-2.5">
              {(["A", "B", "C", "D"] as const).map((optKey) => {
                const selected = answers[currentQuestion.id] === optKey;
                const optLines = getOptionDisplayLines(currentQuestion, optKey);
                return (
                  <button
                    key={optKey}
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => ({
                        ...prev,
                        [currentQuestion.id]: optKey,
                      }))
                    }
                    className={`font-malayalam flex min-h-[52px] w-full items-center gap-3.5 rounded-lg border p-4 text-left text-base sm:text-sm transition active:scale-[0.99] ${
                      selected
                        ? "border-[#0F172A] bg-slate-50 font-semibold text-[#0F172A] ring-1 ring-[#0F172A] dark:border-sky-400 dark:bg-slate-800 dark:text-white dark:ring-sky-400"
                        : "border-[#E2E8F0] bg-white text-slate-700 hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                        selected
                          ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                          : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-white"
                      }`}
                    >
                      {optKey}
                    </span>
                    <span className="leading-snug min-w-0">
                      <span className="block">
                        <MathText text={optLines.primary} inline />
                      </span>
                      {optLines.secondary && (
                        <span className="block font-sans text-xs font-normal text-slate-600 dark:text-slate-200 mt-0.5">
                          <MathText text={optLines.secondary} inline />
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Sticky Bottom Navigation Footer on Mobile */}
            <div className="sticky bottom-0 z-20 -mx-5 mt-6 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E2E8F0] bg-white/95 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-4 sm:backdrop-blur-none dark:border-slate-700 dark:bg-slate-900/95 sm:dark:bg-transparent">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                >
                  <ChevronLeft className="h-4 w-4" />
                  {t.prev}
                </button>
                {answers[currentQuestion.id] && (
                  <button
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => {
                        const next = { ...prev };
                        delete next[currentQuestion.id];
                        return next;
                      })
                    }
                    className="min-h-[44px] rounded-md border border-[#E2E8F0] px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    {t.clear}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {currentIdx < quizQuestions.length - 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentIdx((i) =>
                        Math.min(quizQuestions.length - 1, i + 1)
                      )
                    }
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                  >
                    {t.next}
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void finalizeQuiz()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-blue-700"
                >
                  <Send className="h-3.5 w-3.5" />
                  {t.submitTest}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STAGE 3: INSTANT SCORECARD & SHARED RANK LIST */}
      {stage === "result" && latestEntry && (
        <div className="space-y-6">
          <div className="rounded-lg border border-[#E2E8F0] bg-[#0F172A] p-6 text-white">
            <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-300 mb-1">
                  {t.scorecardBadge} • {latestEntry.registerNumber}
                </p>
                <h2 className="text-xl font-semibold">{latestEntry.name}</h2>
                <p className="text-xs text-slate-300 mt-1">
                  {paper.courseName || paper.pattern} • {t.completedIn}{" "}
                  {formatTimer(latestEntry.timeTakenSeconds)}
                </p>
              </div>

              <div className="rounded-lg border border-white/15 bg-white/10 px-6 py-4 text-center">
                <p className="text-xs uppercase tracking-wider text-slate-300">
                  {t.netScore}
                </p>
                <p className="text-3xl font-bold text-white">
                  {latestEntry.score}
                  <span className="text-base font-medium text-slate-300">
                    {" "}
                    / {latestEntry.maxScore}
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-md bg-white/10 p-3 border border-white/10">
                <p className="text-xs text-emerald-200">{t.correct}</p>
                <p className="text-xl font-bold text-emerald-300">
                  {latestEntry.correctCount}
                </p>
              </div>
              <div className="rounded-md bg-white/10 p-3 border border-white/10">
                <p className="text-xs text-red-200">
                  {t.wrong} {negativeMark > 0 ? `(-${negativeMark})` : ""}
                </p>
                <p className="text-xl font-bold text-red-300">
                  {latestEntry.wrongCount}
                </p>
              </div>
              <div className="rounded-md bg-white/10 p-3 border border-white/10">
                <p className="text-xs text-slate-300">{t.skipped}</p>
                <p className="text-xl font-bold text-white">
                  {latestEntry.skippedCount}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleRetake}
                className="inline-flex items-center gap-2 rounded-md bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.attemptAgain}
              </button>
              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {t.shareWhatsApp}
              </a>
              {!standaloneStudentView && (
                <Link
                  href="/create"
                  className="inline-flex items-center gap-2 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  {t.generateAnother}
                </Link>
              )}
            </div>
          </div>

          {/* Shared Live Leaderboard */}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#F59E0B]" />
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                  {t.updatedLeaderboard} ({leaderboard.length})
                </h3>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-100">
                {syncSource === "firestore"
                  ? "Live Shared Ranks"
                  : "Local Ranks"}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {leaderboard.slice(0, 20).map((entry, idx) => {
                const isMe =
                  entry.id === latestEntry.id ||
                  entry.registerNumber === latestEntry.registerNumber;
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between rounded-md border px-3.5 py-2.5 ${
                      isMe
                        ? "border-[#2563EB] bg-blue-50/60 dark:border-sky-400 dark:bg-blue-950/50"
                        : "border-[#E2E8F0] bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-800"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          idx === 0
                            ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                            : "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-white"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#0F172A] dark:text-white">
                          {entry.name} {isMe && t.you}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-100">
                          {entry.registerNumber} •{" "}
                          {formatTimer(entry.timeTakenSeconds)} •{" "}
                          {entry.correctCount}✓ {entry.wrongCount}✗
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#2563EB] ml-2 dark:text-sky-300">
                      {entry.score}/{entry.maxScore}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Detailed Solutions */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              {t.detailedSolutions}
            </h3>
            {quizQuestions.map((q, idx) => {
              const chosen = answers[q.id];
              const isCorrect = chosen === q.correctAnswer;
              return (
                <div
                  key={q.id}
                  className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-[#0F172A] dark:text-white">
                      {t.questionOf} {idx + 1}
                    </span>
                    {!chosen ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-100">
                        {t.skipped}
                      </span>
                    ) : isCorrect ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 border border-emerald-200 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t.correct} (+{q.marks || positiveMark})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 border border-red-200 dark:border-red-700 dark:bg-red-950/60 dark:text-red-200">
                        <XCircle className="h-3.5 w-3.5" />
                        {t.wrong}{" "}
                        {negativeMark > 0 ? `(-${negativeMark})` : ""}
                      </span>
                    )}
                  </div>

                  {(() => {
                    const qLines = getQuestionDisplayLines(q);
                    return (
                      <div>
                        <div className="font-malayalam text-sm font-medium text-[#0F172A] dark:text-white">
                          <MathText text={qLines.primary} />
                        </div>
                        {qLines.secondary && (
                          <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-100">
                            <MathText text={qLines.secondary} />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {q.diagram_data_url && (
                    <div className="my-2 flex justify-center rounded border border-[#E2E8F0] bg-white p-1.5 dark:border-slate-700">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={q.diagram_data_url}
                        alt={`Question ${idx + 1} diagram`}
                        className="max-h-44 w-auto rounded object-contain bg-white"
                      />
                    </div>
                  )}

                  <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {(["A", "B", "C", "D"] as const).map((key) => {
                      const isAns = q.correctAnswer === key;
                      const isChosenWrong = chosen === key && !isAns;
                      const optLines = getOptionDisplayLines(q, key);
                      return (
                        <div
                          key={key}
                          className={`font-malayalam rounded border px-3 py-1.5 text-xs flex items-start gap-1 ${
                            isAns
                              ? "border-emerald-300 bg-emerald-50/70 font-semibold text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-100"
                              : isChosenWrong
                              ? "border-red-300 bg-red-50 text-red-900 dark:border-red-700 dark:bg-red-950/50 dark:text-red-100"
                              : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          }`}
                        >
                          <span className="font-semibold shrink-0">({key})</span>
                          <div className="min-w-0">
                            <span className="block">
                              <MathText text={optLines.primary} inline />
                            </span>
                            {optLines.secondary && (
                              <span className="block font-sans text-[11px] font-normal opacity-90">
                                <MathText text={optLines.secondary} inline />
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {(() => {
                    const expLines = getExplanationDisplayLines(q);
                    return (
                      <div className="font-malayalam mt-2.5 rounded-md bg-[#F8FAFC] p-2.5 text-xs text-slate-700 border border-[#E2E8F0] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                        <strong className="text-[#0F172A] dark:text-white">
                          {t.explanation}:
                        </strong>{" "}
                        <MathText text={expLines.primary} inline />
                        {expLines.secondary && (
                          <div className="mt-1 font-sans text-[11px] text-slate-600 dark:text-slate-200">
                            <MathText text={expLines.secondary} inline />
                          </div>
                        )}
                        {Array.isArray(q.solution_steps) &&
                          q.solution_steps.length > 0 && (
                            <ol className="mt-2 list-decimal pl-4 space-y-1 border-t border-[#E2E8F0] pt-1.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-100">
                              {q.solution_steps.map((step, sIdx) => (
                                <li key={sIdx}>
                                  <MathText text={step} inline />
                                </li>
                              ))}
                            </ol>
                          )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
