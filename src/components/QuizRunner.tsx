"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertCircle,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudOff,
  Copy,
  Download,
  FileText,
  GraduationCap,
  Hash,
  Loader2,
  Lock,
  MessageCircle,
  Phone,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Trophy,
  User,
  XCircle,
} from "lucide-react";
import CbtExamPlayer from "@/components/CbtExamPlayer";
import ExamIntegrityGuard from "@/components/ExamIntegrityGuard";
import MathText from "@/components/MathText";
import StudentAnalyticsCard from "@/components/StudentAnalyticsCard";
import {
  getExplanationDisplayLines,
  getOptionDisplayLines,
  getQuestionDisplayLines,
} from "@/lib/bilingual";
import { normalizeIntegrityConfig } from "@/lib/exam-integrity";
import { StudentAnswerValue } from "@/lib/scoring-engine";
import { toInstituteTitleCase } from "@/lib/format";
import {
  subscribeToAttemptSessionLock,
  subscribeToPaperSubmissions,
} from "@/lib/firestore-service";
import {
  appendIntegrityChainStep,
  flushOfflineSubmissionQueue,
  getPendingSubmissionCount,
  IntegrityChainStep,
  isOfflineVaultSupported,
  loadCachedOfflineExam,
  queueOfflineSubmission,
  saveActiveAttemptEncrypted,
  saveCachedOfflineExam,
} from "@/lib/offline-vault";
import { DEFAULT_BRANDING } from "@/lib/sample-data";
import { buildShareableQuizUrl, buildWhatsAppShareUrl } from "@/lib/share";
import {
  addLeaderboardEntry,
  getActivePaperStrict,
  getBranding,
  getSavedPapers,
  resetLeaderboard,
} from "@/lib/storage";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import {
  ExamDeliveryMode,
  ExamIntegrityConfig,
  ExamPassage,
  ExamPresetSection,
  ExamTimerMode,
  InstituteBranding,
  IntegrityViolationEvent,
  IntegrityViolationType,
  Paper,
  PublicQuizQuestion,
  QuestionTelemetryItem,
  Submission,
} from "@/types/schema";

const LazyFaceProctor = dynamic(
  () => import("@/components/LocalFaceProctor"),
  { ssr: false }
);

type QuizStage = "intro" | "running" | "result";

interface PublicExamMeta {
  paperId: string;
  instituteId: string;
  title: string;
  examTitle: string;
  durationMinutes: number;
  maxMarks: number;
  language: Paper["language"];
  pattern: string;
  courseId?: string;
  courseName?: string;
  batchCode?: string;
  isPublished: boolean;
  positiveMark: number;
  negativeMark: number;
  deliveryMode?: ExamDeliveryMode;
  timerMode?: ExamTimerMode;
  sections?: ExamPresetSection[];
  virtualCalculator?: boolean;
  conditionalBonusUnlock?: { baseCount: number; bonusCount: number };
  qualifyingPercent?: number;
  questionCount: number;
  integrityConfig: ExamIntegrityConfig;
  branding: InstituteBranding;
}

interface GradedSolutionItem {
  id: string;
  cbtType?: string;
  chosenDisplayOption?: string;
  correctDisplayOption: string;
  correctDisplayOptions?: string[];
  correctNumericAnswer?: { value: number; tolerance?: number };
  isCorrect: boolean;
  isPartial?: boolean;
  earnedScore?: number;
  marks: number;
  explanation: string;
  explanation_ml?: string;
  explanation_en?: string;
  solution_steps?: string[];
}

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
  const [meta, setMeta] = useState<PublicExamMeta | null>(null);
  const [branding, setBranding] = useState<InstituteBranding>(DEFAULT_BRANDING);
  const [loadingPaper, setLoadingPaper] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);

  const [leaderboard, setLeaderboard] = useState<Submission[]>([]);
  const [syncSource, setSyncSource] = useState<"firestore" | "local">("local");

  const [stage, setStage] = useState<QuizStage>("intro");
  const [studentName, setStudentName] = useState("");
  const [registerNumber, setRegisterNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [formError, setFormError] = useState("");
  const [checkingStart, setCheckingStart] = useState(false);

  // Camera privacy consent dialog state (only in proctored + aiCameraProctor)
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const [cameraConsentAccepted, setCameraConsentAccepted] = useState(false);

  // Active exam state (PublicQuizQuestion[] ONLY — ZERO answer keys in client state)
  const [activeQuestions, setActiveQuestions] = useState<PublicQuizQuestion[]>(
    []
  );
  const [activeConfig, setActiveConfig] = useState<ExamIntegrityConfig>(() =>
    normalizeIntegrityConfig()
  );
  const [attemptId, setAttemptId] = useState("");
  const [sessionToken, setSessionToken] = useState("");
  const [startedAtMs, setStartedAtMs] = useState<number>(0);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, StudentAnswerValue>>({});
  const [lockedQuestionIds, setLockedQuestionIds] = useState<string[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);
  const [perQSecondsLeft, setPerQSecondsLeft] = useState<number | null>(null);
  const [totalDurationSeconds, setTotalDurationSeconds] = useState(15 * 60);
  const [attemptSections, setAttemptSections] = useState<ExamPresetSection[] | undefined>(undefined);
  const [attemptPassages, setAttemptPassages] = useState<Record<string, ExamPassage> | undefined>(undefined);
  const [attemptDeliveryMode, setAttemptDeliveryMode] = useState<ExamDeliveryMode>("OMR_PRINT");
  const [attemptTimerMode, setAttemptTimerMode] = useState<ExamTimerMode>("GLOBAL");
  const [sectionDeadlines, setSectionDeadlines] = useState<Record<string, string> | undefined>(undefined);
  const [attemptVirtualCalc, setAttemptVirtualCalc] = useState(false);
  const [attemptBonusUnlock, setAttemptBonusUnlock] = useState<{ baseCount: number; bonusCount: number } | undefined>(undefined);
  const sectionSubmittedAtRef = useRef<Record<string, string>>({});

  // Integrity telemetry & violations
  const [violations, setViolations] = useState<IntegrityViolationEvent[]>([]);
  const [multiSessionConflict, setMultiSessionConflict] = useState(false);
  const [aiCameraStatus, setAiCameraStatus] = useState<{
    active: boolean;
    reason?: string;
  }>({ active: false });

  const telemetryRef = useRef<Map<string, QuestionTelemetryItem>>(new Map());
  const activeQStartMsRef = useRef<number>(0);
  const focusLostAtMsRef = useRef<number | null>(null);
  const autoSubmittedRef = useRef<boolean>(false);

  // Final result state (returned strictly by /api/quiz/submit)
  const [latestEntry, setLatestEntry] = useState<Submission | null>(null);
  const [gradedSolutions, setGradedSolutions] = useState<GradedSolutionItem[]>(
    []
  );
  const [submitting, setSubmitting] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [offlineSupported, setOfflineSupported] = useState(false);
  const [offlineCached, setOfflineCached] = useState(false);
  const [downloadingOffline, setDownloadingOffline] = useState(false);
  const [offlineSealedMessage, setOfflineSealedMessage] = useState("");
  const offlinePackRef = useRef<{
    packEnvelope: string;
    vaultSecret: string;
  } | null>(null);
  const integrityChainRef = useRef<IntegrityChainStep[]>([]);
  const chainPromiseRef = useRef<Promise<void>>(Promise.resolve());

  const [locale, setLocale] = useUiLocale();
  const t = UI_STRINGS[locale].quiz;

  useEffect(() => {
    let active = true;

    async function loadPublicMeta() {
      setLoadingPaper(true);
      setNotFound(false);

      let targetId = paperId || "";
      if (!targetId) {
        const localPaper =
          getActivePaperStrict() || getSavedPapers()[0] || null;
        if (!localPaper || localPaper.questions.length === 0) {
          if (active) {
            setNotFound(true);
            setLoadingPaper(false);
          }
          return;
        }
        targetId = localPaper.id;
        // Register local-only paper on server memory without exposing answers to student state
        await fetch("/api/quiz/register-local", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paper: localPaper }),
        }).catch(() => {});
      }

      try {
        const res = await fetch(
          `/api/quiz/start?paperId=${encodeURIComponent(targetId)}`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const loadedMeta = (await res.json()) as PublicExamMeta;
        if (!active) return;

        const localBrand = getBranding();
        const resolvedBrand =
          !paperId && localBrand.instituteName
            ? localBrand
            : loadedMeta.branding;
        setMeta(loadedMeta);
        setBranding(resolvedBrand);
        setActiveConfig(normalizeIntegrityConfig(loadedMeta.integrityConfig));
        const dur = (loadedMeta.durationMinutes || 15) * 60;
        setSecondsLeft(dur);
        setTotalDurationSeconds(dur);
        setLoadingPaper(false);
        const cached = await loadCachedOfflineExam(targetId).catch(() => null);
        if (active && cached) {
          setOfflineCached(true);
          offlinePackRef.current = {
            packEnvelope: cached.record.packEnvelope,
            vaultSecret: cached.record.vaultSecret,
          };
        }
      } catch {
        const cached = await loadCachedOfflineExam(targetId).catch(() => null);
        if (active && cached) {
          const cp = cached.payload;
          setMeta({
            paperId: cp.paperId,
            instituteId: cp.instituteId,
            title: cp.title,
            examTitle: cp.examTitle,
            durationMinutes: cp.durationMinutes,
            maxMarks: cp.maxMarks,
            language: cp.language as Paper["language"],
            pattern: cp.pattern,
            courseId: cp.courseId,
            courseName: cp.courseName,
            isPublished: true,
            positiveMark: cp.positiveMark,
            negativeMark: cp.negativeMark,
            deliveryMode: cp.deliveryMode,
            timerMode: cp.timerMode,
            sections: cp.sections,
            virtualCalculator: cp.virtualCalculator,
            conditionalBonusUnlock: cp.conditionalBonusUnlock,
            questionCount: cp.publicQuestions.length,
            integrityConfig: cp.integrityConfig,
            branding: cp.branding,
          });
          setBranding(cp.branding);
          setActiveConfig(normalizeIntegrityConfig(cp.integrityConfig));
          const dur = (cp.durationMinutes || 15) * 60;
          setSecondsLeft(dur);
          setTotalDurationSeconds(dur);
          setOfflineCached(true);
          offlinePackRef.current = {
            packEnvelope: cached.record.packEnvelope,
            vaultSecret: cached.record.vaultSecret,
          };
          setLoadingPaper(false);
          return;
        }
        if (active) {
          setNotFound(true);
          setLoadingPaper(false);
        }
      }
    }

    void loadPublicMeta();

    const syncConnectivity = () => {
      setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
      setOfflineSupported(isOfflineVaultSupported());
      void getPendingSubmissionCount().then((c) => setPendingSyncCount(c));
    };
    const rafConn = requestAnimationFrame(syncConnectivity);
    window.addEventListener("online", syncConnectivity);
    window.addEventListener("offline", syncConnectivity);
    window.addEventListener("parikshapro-offline-vault-updated", syncConnectivity);

    if (!paperId) {
      const onSync = () => void loadPublicMeta();
      window.addEventListener("parikshapro-branding-updated", onSync);
      window.addEventListener("parikshapro-paper-updated", onSync);
      return () => {
        active = false;
        cancelAnimationFrame(rafConn);
        window.removeEventListener("online", syncConnectivity);
        window.removeEventListener("offline", syncConnectivity);
        window.removeEventListener("parikshapro-offline-vault-updated", syncConnectivity);
        window.removeEventListener("parikshapro-branding-updated", onSync);
        window.removeEventListener("parikshapro-paper-updated", onSync);
      };
    }
    return () => {
      active = false;
      cancelAnimationFrame(rafConn);
      window.removeEventListener("online", syncConnectivity);
      window.removeEventListener("offline", syncConnectivity);
      window.removeEventListener("parikshapro-offline-vault-updated", syncConnectivity);
    };
  }, [paperId]);

  useEffect(() => {
    if (!meta?.paperId || notFound) return;
    const unsubscribe = subscribeToPaperSubmissions(
      meta.paperId,
      (entries, source) => {
        setLeaderboard(entries);
        setSyncSource(source);
      }
    );
    return () => unsubscribe();
  }, [meta?.paperId, notFound]);

  // Single-device session lock subscription during active exam
  useEffect(() => {
    if (stage !== "running" || !meta?.paperId || !registerNumber || !sessionToken) {
      return;
    }
    return subscribeToAttemptSessionLock(
      meta.paperId,
      registerNumber,
      sessionToken,
      () => {
        setMultiSessionConflict(true);
        setViolations((prev) => {
          if (prev.some((v) => v.type === "MULTI_SESSION_CONFLICT")) return prev;
          return [
            ...prev,
            {
              type: "MULTI_SESSION_CONFLICT",
              timestampIso: new Date().toISOString(),
              elapsedSeconds: Math.max(
                0,
                Math.round((Date.now() - startedAtMs) / 1000)
              ),
              detail: "Exam session opened on another device or tab.",
            },
          ];
        });
      }
    );
  }, [meta?.paperId, registerNumber, sessionToken, stage, startedAtMs]);

  const flushQuestionTime = useCallback((qId: string | undefined) => {
    if (!qId || !activeQStartMsRef.current) return;
    const now = Date.now();
    const delta = Math.max(0, now - activeQStartMsRef.current);
    const existing = telemetryRef.current.get(qId) || {
      questionId: qId,
      timeSpentMs: 0,
      answerChanges: 0,
      focusLossesDuringQuestion: 0,
      answeredDuringFocusLossMs: 0,
    };
    telemetryRef.current.set(qId, {
      ...existing,
      timeSpentMs: existing.timeSpentMs + delta,
    });
    activeQStartMsRef.current = now;
  }, []);

  const navigateToQuestion = useCallback(
    (nextIdx: number) => {
      if (nextIdx < 0 || nextIdx >= activeQuestions.length) return;
      if (activeConfig.noBacktrack && nextIdx < currentIdx) return;
      const currQ = activeQuestions[currentIdx];
      if (currQ && activeConfig.noBacktrack && nextIdx > currentIdx) {
        setLockedQuestionIds((prev) =>
          prev.includes(currQ.id) ? prev : [...prev, currQ.id]
        );
      }
      flushQuestionTime(currQ?.id);
      activeQStartMsRef.current = Date.now();
      setCurrentIdx(nextIdx);
      if (activeConfig.perQuestionTimerSeconds) {
        setPerQSecondsLeft(activeConfig.perQuestionTimerSeconds);
      }
    },
    [
      activeConfig.noBacktrack,
      activeConfig.perQuestionTimerSeconds,
      activeQuestions,
      currentIdx,
      flushQuestionTime,
    ]
  );

  const finalizeQuiz = useCallback(
    async (triggeredByViolation = false, markedIds: string[] = []) => {
      if (submitting || !meta?.paperId) return;
      setSubmitting(true);

      const currQ = activeQuestions[currentIdx];
      flushQuestionTime(currQ?.id);

      const telemetry = activeQuestions.map(
        (q) =>
          telemetryRef.current.get(q.id) || {
            questionId: q.id,
            timeSpentMs: 0,
            answerChanges: 0,
          }
      );

      if (typeof document !== "undefined" && document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }

      try {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          throw new Error("OFFLINE");
        }
        const res = await fetch("/api/quiz/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paperId: meta.paperId,
            attemptId,
            sessionToken,
            studentName: studentName.trim() || "Guest Candidate",
            registerNumber: registerNumber.trim().toUpperCase(),
            phone: phone.trim(),
            answers,
            sectionSubmittedAt: sectionSubmittedAtRef.current,
            markedForReviewIds: markedIds,
            questionTelemetry: telemetry,
            violations,
            autoSubmittedByViolation: triggeredByViolation,
            aiCameraActive: aiCameraStatus.active,
            cameraUnavailableReason: aiCameraStatus.reason,
            clientTimeTakenSeconds: Math.max(
              1,
              totalDurationSeconds - secondsLeft
            ),
          }),
        });

        const raw = await res.text();
        let data: {
          submission?: Submission;
          detailedSolutions?: GradedSolutionItem[];
          message?: string;
          error?: string;
        } = {};
        if (raw) {
          try {
            data = JSON.parse(raw) as typeof data;
          } catch {
            data = {};
          }
        }

        if (!res.ok || !data.submission) {
          setFormError(
            data.message || `Failed to submit exam (HTTP ${res.status}).`
          );
          setStage("intro");
          setSubmitting(false);
          return;
        }

        addLeaderboardEntry(data.submission, meta.paperId);
        setLatestEntry(data.submission);
        setGradedSolutions(data.detailedSolutions || []);
        setStage("result");
      } catch {
        if (offlinePackRef.current && isOfflineVaultSupported()) {
          await chainPromiseRef.current;
          const pack = offlinePackRef.current;
          let chain = integrityChainRef.current;
          if (chain.length === 0) {
            chain = await appendIntegrityChainStep(
              chain,
              pack.vaultSecret,
              "__SUBMIT__",
              null
            );
          }
          await queueOfflineSubmission({
            plain: {
              paperId: meta.paperId,
              attemptId: attemptId || `off_${meta.paperId}_${Date.now()}`,
              studentName: studentName.trim() || "Guest Candidate",
              registerNumber: registerNumber.trim().toUpperCase(),
              phone: phone.trim(),
              answers,
              questionTelemetry: telemetry,
              violations,
              markedForReviewIds: markedIds,
              clientTimeTakenSeconds: Math.max(
                1,
                totalDurationSeconds - secondsLeft
              ),
              startedAtIso: new Date(startedAtMs || Date.now()).toISOString(),
              submittedAtIso: new Date().toISOString(),
            },
            vaultSecret: pack.vaultSecret,
            packEnvelope: pack.packEnvelope,
            integrityChain: chain,
          });
          setOfflineSealedMessage(
            "You are offline. Your answers are AES-GCM encrypted & HMAC-sealed in your device vault and will auto-submit to the Rank List as soon as internet reconnects."
          );
          setStage("intro");
        } else {
          setFormError("Network error while submitting exam. Please try again.");
          setStage("intro");
        }
      } finally {
        setSubmitting(false);
      }
    },
    [
      activeQuestions,
      aiCameraStatus.active,
      aiCameraStatus.reason,
      answers,
      attemptId,
      currentIdx,
      flushQuestionTime,
      meta,
      phone,
      registerNumber,
      secondsLeft,
      sessionToken,
      startedAtMs,
      studentName,
      submitting,
      totalDurationSeconds,
      violations,
    ]
  );

  // Global server-aligned countdown timer
  useEffect(() => {
    if (stage !== "running" || multiSessionConflict) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setTimeout(() => {
            void finalizeQuiz(false);
          }, 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage, multiSessionConflict, finalizeQuiz]);

  // Optional Per-Question Countdown Timer (auto-locks and moves to next question)
  useEffect(() => {
    if (
      stage !== "running" ||
      multiSessionConflict ||
      !activeConfig.perQuestionTimerSeconds
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setPerQSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          const currQ = activeQuestions[currentIdx];
          if (currQ) {
            setLockedQuestionIds((ids) =>
              ids.includes(currQ.id) ? ids : [...ids, currQ.id]
            );
          }
          if (currentIdx < activeQuestions.length - 1) {
            setTimeout(() => navigateToQuestion(currentIdx + 1), 0);
          } else {
            setTimeout(() => void finalizeQuiz(false), 0);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    activeConfig.perQuestionTimerSeconds,
    activeQuestions,
    currentIdx,
    finalizeQuiz,
    multiSessionConflict,
    navigateToQuestion,
    stage,
  ]);

  const beginServerAttempt = async (allowCamera: boolean) => {
    if (!meta?.paperId) return;
    setCheckingStart(true);
    setFormError("");
    setCameraConsentAccepted(allowCamera);

    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        const cached = await loadCachedOfflineExam(meta.paperId).catch(() => null);
        if (!cached) {
          setFormError(
            "You are offline and this exam has not been downloaded to your device vault."
          );
          setCheckingStart(false);
          return;
        }
        offlinePackRef.current = {
          packEnvelope: cached.record.packEnvelope,
          vaultSecret: cached.record.vaultSecret,
        };
        integrityChainRef.current = [];
        const cp = cached.payload;
        setActiveQuestions(cp.publicQuestions);
        setActiveConfig(normalizeIntegrityConfig(cp.integrityConfig));
        setAttemptId(`off_${cp.paperId}_${Date.now()}`);
        setSessionToken(`offline_${Date.now()}`);
        setAttemptDeliveryMode(cp.deliveryMode || "OMR_PRINT");
        setAttemptTimerMode(cp.timerMode || "GLOBAL");
        setAttemptSections(cp.sections);
        setAttemptPassages(cp.passages);
        setSectionDeadlines(undefined);
        setAttemptVirtualCalc(Boolean(cp.virtualCalculator));
        setAttemptBonusUnlock(cp.conditionalBonusUnlock);
        sectionSubmittedAtRef.current = {};
        const dur = (cp.durationMinutes || 15) * 60;
        setTotalDurationSeconds(dur);
        setSecondsLeft(dur);
        setPerQSecondsLeft(cp.integrityConfig.perQuestionTimerSeconds ?? null);
        const now = Date.now();
        setStartedAtMs(now);
        activeQStartMsRef.current = now;
        telemetryRef.current = new Map();
        autoSubmittedRef.current = false;
        setAnswers({});
        setLockedQuestionIds([]);
        setViolations([]);
        setMultiSessionConflict(false);
        setCurrentIdx(0);
        setOfflineSealedMessage("");
        setStage("running");
        setCheckingStart(false);
        return;
      }

      const res = await fetch("/api/quiz/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paperId: meta.paperId,
          studentName: studentName.trim(),
          registerNumber: registerNumber.trim(),
        }),
      });

      const raw = await res.text();
      let data: {
        attemptId?: string;
        sessionToken?: string;
        durationSeconds?: number;
        deliveryMode?: ExamDeliveryMode;
        timerMode?: ExamTimerMode;
        sections?: ExamPresetSection[];
        passages?: Record<string, ExamPassage>;
        sectionDeadlines?: Record<string, string>;
        virtualCalculator?: boolean;
        conditionalBonusUnlock?: { baseCount: number; bonusCount: number };
        integrityConfig?: ExamIntegrityConfig;
        publicQuestions?: PublicQuizQuestion[];
        message?: string;
      } = {};
      if (raw) {
        try {
          data = JSON.parse(raw) as typeof data;
        } catch {
          data = {};
        }
      }

      if (!res.ok || !data.publicQuestions || data.publicQuestions.length === 0) {
        setFormError(
          data.message || `Unable to start exam (HTTP ${res.status}).`
        );
        setCheckingStart(false);
        return;
      }

      const resolvedConfig = normalizeIntegrityConfig(data.integrityConfig);
      if (resolvedConfig.fullscreenRequired && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }

      setActiveQuestions(data.publicQuestions);
      setActiveConfig(resolvedConfig);
      setAttemptId(data.attemptId || "");
      setSessionToken(data.sessionToken || "");
      setAttemptDeliveryMode(data.deliveryMode || "OMR_PRINT");
      setAttemptTimerMode(data.timerMode || "GLOBAL");
      setAttemptSections(data.sections);
      setAttemptPassages(data.passages);
      setSectionDeadlines(data.sectionDeadlines);
      setAttemptVirtualCalc(Boolean(data.virtualCalculator));
      setAttemptBonusUnlock(data.conditionalBonusUnlock);
      sectionSubmittedAtRef.current = {};
      const dur = data.durationSeconds || (meta.durationMinutes || 15) * 60;
      setTotalDurationSeconds(dur);
      setSecondsLeft(dur);
      setPerQSecondsLeft(resolvedConfig.perQuestionTimerSeconds ?? null);

      const now = Date.now();
      setStartedAtMs(now);
      activeQStartMsRef.current = now;
      telemetryRef.current = new Map();
      autoSubmittedRef.current = false;
      integrityChainRef.current = [];
      setOfflineSealedMessage("");
      setAnswers({});
      setLockedQuestionIds([]);
      setViolations([]);
      setMultiSessionConflict(false);
      setCurrentIdx(0);
      setStage("running");

      if (!offlinePackRef.current && isOfflineVaultSupported()) {
        const localPaper =
          getSavedPapers().find((p) => p.id === meta.paperId) || null;
        void fetch("/api/offline/prepare-attempt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paperId: meta.paperId,
            ...(localPaper ? { localPaper } : {}),
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((pack) => {
            if (pack?.packEnvelope && pack?.vaultSecret) {
              offlinePackRef.current = {
                packEnvelope: pack.packEnvelope,
                vaultSecret: pack.vaultSecret,
              };
            }
          })
          .catch(() => {});
      }
    } catch {
      const cached = await loadCachedOfflineExam(meta.paperId).catch(() => null);
      if (cached) {
        offlinePackRef.current = {
          packEnvelope: cached.record.packEnvelope,
          vaultSecret: cached.record.vaultSecret,
        };
        integrityChainRef.current = [];
        const cp = cached.payload;
        setActiveQuestions(cp.publicQuestions);
        setActiveConfig(normalizeIntegrityConfig(cp.integrityConfig));
        setAttemptId(`off_${cp.paperId}_${Date.now()}`);
        setSessionToken(`offline_${Date.now()}`);
        const dur = (cp.durationMinutes || 15) * 60;
        setTotalDurationSeconds(dur);
        setSecondsLeft(dur);
        const now = Date.now();
        setStartedAtMs(now);
        activeQStartMsRef.current = now;
        telemetryRef.current = new Map();
        setAnswers({});
        setCurrentIdx(0);
        setStage("running");
      } else {
        setFormError("Network error while initializing exam session.");
      }
    } finally {
      setCheckingStart(false);
    }
  };

  const handleStartSubmit = async (e: React.FormEvent) => {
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
    if (phone.trim() && phone.replace(/\D/g, "").length < 8) {
      setFormError(
        "If entering a phone number, please provide at least 8 digits."
      );
      return;
    }

    const cfg = normalizeIntegrityConfig(meta?.integrityConfig);
    if (cfg.mode === "proctored" && cfg.aiCameraProctor) {
      setConsentModalOpen(true);
      return;
    }

    await beginServerAttempt(false);
  };

  const handleRecordViolation = useCallback(
    (ev: IntegrityViolationEvent) => {
      setViolations((prev) => [...prev, ev]);
      const currQ = activeQuestions[currentIdx];
      if (currQ && (ev.type === "TAB_SWITCH" || ev.type === "WINDOW_BLUR")) {
        const existing = telemetryRef.current.get(currQ.id) || {
          questionId: currQ.id,
          timeSpentMs: 0,
          answerChanges: 0,
          focusLossesDuringQuestion: 0,
          answeredDuringFocusLossMs: 0,
        };
        telemetryRef.current.set(currQ.id, {
          ...existing,
          focusLossesDuringQuestion:
            (existing.focusLossesDuringQuestion ?? 0) + 1,
        });
      }
    },
    [activeQuestions, currentIdx]
  );

  const handleProctorCameraViolation = useCallback(
    (type: IntegrityViolationType, detail: string) => {
      handleRecordViolation({
        type,
        timestampIso: new Date().toISOString(),
        elapsedSeconds: Math.max(0, Math.round((Date.now() - startedAtMs) / 1000)),
        detail,
      });
    },
    [handleRecordViolation, startedAtMs]
  );

  const handleFocusStateChange = useCallback(
    (focused: boolean) => {
      const currQ = activeQuestions[currentIdx];
      if (!focused) {
        focusLostAtMsRef.current = Date.now();
      } else if (focusLostAtMsRef.current && currQ) {
        const lostMs = Date.now() - focusLostAtMsRef.current;
        focusLostAtMsRef.current = null;
        const existing = telemetryRef.current.get(currQ.id) || {
          questionId: currQ.id,
          timeSpentMs: 0,
          answerChanges: 0,
          focusLossesDuringQuestion: 0,
          answeredDuringFocusLossMs: 0,
        };
        telemetryRef.current.set(currQ.id, {
          ...existing,
          answeredDuringFocusLossMs:
            (existing.answeredDuringFocusLossMs ?? 0) + lostMs,
        });
      }
    },
    [activeQuestions, currentIdx]
  );

  const handleDownloadOfflineExam = async () => {
    if (!meta?.paperId || !offlineSupported || downloadingOffline) return;
    setDownloadingOffline(true);
    setFormError("");
    try {
      const localPaper =
        getSavedPapers().find((p) => p.id === meta.paperId) || null;
      const res = await fetch("/api/offline/prepare-attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paperId: meta.paperId,
          ...(localPaper ? { localPaper } : {}),
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(err.message || `Download failed (HTTP ${res.status})`);
      }
      const data = (await res.json()) as {
        vaultSecret: string;
        packEnvelope: string;
        payload: Parameters<typeof saveCachedOfflineExam>[0];
      };
      await saveCachedOfflineExam(
        data.payload,
        data.vaultSecret,
        data.packEnvelope
      );
      offlinePackRef.current = {
        packEnvelope: data.packEnvelope,
        vaultSecret: data.vaultSecret,
      };
      setOfflineCached(true);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not download offline exam."
      );
    } finally {
      setDownloadingOffline(false);
    }
  };

  const handleManualOfflineSync = async () => {
    setSyncingOffline(true);
    try {
      await flushOfflineSubmissionQueue();
      setPendingSyncCount(await getPendingSubmissionCount());
    } finally {
      setSyncingOffline(false);
    }
  };

  const handleSelectOption = (qId: string, val: StudentAnswerValue) => {
    if (lockedQuestionIds.includes(qId)) return;
    setAnswers((prev) => {
      const previousChoice = prev[qId];
      if (
        previousChoice !== undefined &&
        JSON.stringify(previousChoice) !== JSON.stringify(val)
      ) {
        const existing = telemetryRef.current.get(qId) || {
          questionId: qId,
          timeSpentMs: 0,
          answerChanges: 0,
        };
        telemetryRef.current.set(qId, {
          ...existing,
          answerChanges: existing.answerChanges + 1,
        });
      }
      const next = { ...prev };
      if (val === undefined) {
        delete next[qId];
      } else {
        next[qId] = val;
      }

      if (offlinePackRef.current && meta?.paperId) {
        const pack = offlinePackRef.current;
        const currAttemptId = attemptId || `off_${meta.paperId}`;
        chainPromiseRef.current = chainPromiseRef.current.then(async () => {
          integrityChainRef.current = await appendIntegrityChainStep(
            integrityChainRef.current,
            pack.vaultSecret,
            qId,
            val
          );
          await saveActiveAttemptEncrypted({
            attemptId: currAttemptId,
            paperId: meta.paperId,
            studentName: studentName.trim() || "Candidate",
            registerNumber: registerNumber.trim().toUpperCase() || "OFFLINE",
            phone: phone.trim(),
            startedAtMs: startedAtMs || Date.now(),
            expiresAtMs:
              (startedAtMs || Date.now()) + totalDurationSeconds * 1000,
            vaultSecret: pack.vaultSecret,
            packEnvelope: pack.packEnvelope,
            answers: next,
            integrityChain: integrityChainRef.current,
          }).catch(() => {});
        });
      }

      return next;
    });
  };

  const handleRetake = () => {
    setStage("intro");
    setAnswers({});
    setCurrentIdx(0);
    setLatestEntry(null);
    setGradedSolutions([]);
    setFormError("");
    setViolations([]);
  };

  const sharePaperStub = useMemo<Paper | null>(() => {
    if (!meta) return null;
    return {
      id: meta.paperId,
      instituteId: meta.instituteId,
      title: meta.title,
      examTitle: meta.examTitle,
      durationMinutes: meta.durationMinutes,
      maxMarks: meta.maxMarks,
      language: meta.language,
      pattern: meta.pattern,
      courseName: meta.courseName,
      isPublished: meta.isPublished,
      markingScheme: {
        positiveMark: meta.positiveMark,
        negativeMark: meta.negativeMark,
      },
      createdAt: new Date().toISOString(),
      questions: [],
    };
  }, [meta]);

  const handleCopyUrl = async () => {
    if (!sharePaperStub) return;
    const url = buildShareableQuizUrl(sharePaperStub, branding);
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

  if (notFound || !meta || (standaloneStudentView && meta.isPublished === false)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <AlertCircle className="mx-auto h-8 w-8 text-slate-400 mb-3 dark:text-slate-100" />
          <h1 className="text-base font-semibold text-[#0F172A] dark:text-white">
            {meta?.isPublished === false && !notFound
              ? "Mock Test Archived"
              : "Mock Test Not Found"}
          </h1>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-100">
            {meta?.isPublished === false && !notFound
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

  const currentQuestion = activeQuestions[currentIdx];
  const whatsAppUrl = sharePaperStub
    ? buildWhatsAppShareUrl(sharePaperStub, branding)
    : "#";
  const formattedInstituteName = toInstituteTitleCase(branding.instituteName);
  const shareUrlPath = `/quiz/${meta.paperId}`;
  const durationMins = meta.durationMinutes || branding.durationMinutes || 15;
  const positiveMark = meta.positiveMark ?? 1;
  const negativeMark = meta.negativeMark ?? 0;
  const markingBadge =
    negativeMark > 0
      ? `+${positiveMark} / -${negativeMark}`
      : `+${positiveMark} / 0`;

  const modeLabel =
    activeConfig.mode === "proctored"
      ? "Proctored Exam"
      : activeConfig.mode === "strict_mock"
      ? "Strict Mock"
      : "Practice Mode";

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
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    activeConfig.mode === "proctored"
                      ? "bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/60 dark:text-red-200 dark:border-red-800"
                      : activeConfig.mode === "strict_mock"
                      ? "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800"
                      : "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800"
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  {modeLabel}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5 dark:text-slate-100">
                {meta.examTitle || branding.examTitle || meta.title}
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
                href={`/results/${encodeURIComponent(meta.paperId)}`}
                className="font-medium text-[#0F172A] hover:underline dark:text-white"
              >
                View Live Results &amp; Audit →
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
            onSubmit={(e) => void handleStartSubmit(e)}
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
                  {meta.questionCount}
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

            {activeConfig.mode !== "practice" && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-100">
                <strong className="block mb-1">
                  Exam Integrity Rules ({modeLabel}):
                </strong>
                <ul className="list-disc pl-4 space-y-0.5">
                  {activeConfig.fullscreenRequired && (
                    <li>Stay in fullscreen mode throughout the exam.</li>
                  )}
                  <li>
                    Tab switching, split-screen, or copy/paste triggers strikes
                    (auto-submits at {activeConfig.maxViolations} violations).
                  </li>
                  {activeConfig.perQuestionTimerSeconds && (
                    <li>
                      Per-question limit: {activeConfig.perQuestionTimerSeconds}s
                      {activeConfig.noBacktrack
                        ? " (No backtrack once answered/timed out)"
                        : ""}
                      .
                    </li>
                  )}
                  {activeConfig.aiCameraProctor && (
                    <li>
                      On-device camera check enabled (100% local, zero video
                      recorded or uploaded).
                    </li>
                  )}
                </ul>
              </div>
            )}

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

            {offlineSealedMessage && (
              <div className="flex flex-col gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{offlineSealedMessage}</span>
                </div>
                {pendingSyncCount > 0 && isOnline && (
                  <button
                    type="button"
                    disabled={syncingOffline}
                    onClick={() => void handleManualOfflineSync()}
                    className="self-start rounded-md bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                  >
                    {syncingOffline ? "Syncing..." : "Sync Pending Now"}
                  </button>
                )}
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={!offlineSupported || downloadingOffline}
                onClick={() => void handleDownloadOfflineExam()}
                title={
                  offlineSupported
                    ? "Cache encrypted questions (no answer keys) for offline exams"
                    : "Offline IndexedDB vault is unavailable in private browsing"
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-[#0F172A] hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {downloadingOffline ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : offlineCached ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-[#2563EB]" />
                )}
                {offlineCached
                  ? "Offline Exam Cached (AES-GCM)"
                  : "Download for Offline Exam"}
              </button>

              {pendingSyncCount > 0 && (
                <button
                  type="button"
                  disabled={!isOnline || syncingOffline}
                  onClick={() => void handleManualOfflineSync()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:underline disabled:opacity-50 dark:text-amber-300"
                >
                  <CloudOff className="h-3.5 w-3.5" />
                  {pendingSyncCount} pending sync
                </button>
              )}
            </div>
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
                  onClick={() => setLeaderboard(resetLeaderboard(meta.paperId))}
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

      {/* STAGE 2: ACTIVE EXAM (Protected by ExamIntegrityGuard + Optional LocalFaceProctor) */}
      {stage === "running" && currentQuestion && (
        <ExamIntegrityGuard
          active={stage === "running"}
          config={activeConfig}
          studentName={studentName}
          registerNumber={registerNumber.trim().toUpperCase()}
          phone={phone}
          startedAtMs={startedAtMs}
          multiSessionConflict={multiSessionConflict}
          violations={violations}
          onRecordViolation={handleRecordViolation}
          onFocusStateChange={handleFocusStateChange}
          onAutoSubmit={() => void finalizeQuiz(true)}
        >
          {activeConfig.mode === "proctored" &&
            activeConfig.aiCameraProctor &&
            cameraConsentAccepted && (
              <LazyFaceProctor
                enabled={true}
                requireCamera={Boolean(activeConfig.requireCamera)}
                onViolation={handleProctorCameraViolation}
                onStatusChange={(st) =>
                  setAiCameraStatus({ active: st.active, reason: st.reason })
                }
              />
            )}

          {(attemptDeliveryMode === "CBT_NTA_PALETTE" ||
            attemptDeliveryMode === "HYBRID" ||
            attemptTimerMode === "SECTIONAL_LOCKED" ||
            Boolean(attemptPassages && Object.keys(attemptPassages).length > 0) ||
            attemptVirtualCalc ||
            Boolean(attemptBonusUnlock) ||
            activeQuestions.some(
              (q) =>
                q.cbtType === "MSQ" ||
                q.cbtType === "NUMERICAL_VALUE" ||
                Boolean(q.passageId)
            )) ? (
            <CbtExamPlayer
              questions={activeQuestions}
              sections={attemptSections}
              passages={attemptPassages}
              timerMode={attemptTimerMode}
              sectionDeadlines={sectionDeadlines}
              virtualCalculator={attemptVirtualCalc}
              conditionalBonusUnlock={attemptBonusUnlock}
              integrityConfig={activeConfig}
              currentIdx={currentIdx}
              answers={answers}
              lockedQuestionIds={lockedQuestionIds}
              secondsLeft={secondsLeft}
              perQSecondsLeft={perQSecondsLeft}
              locale={locale}
              onChangeLocale={setLocale}
              onNavigate={navigateToQuestion}
              onUpdateAnswer={handleSelectOption}
              onSectionExpired={(secId) => {
                sectionSubmittedAtRef.current[secId] = new Date().toISOString();
              }}
              onSubmitExam={(markedIds) => void finalizeQuiz(false, markedIds)}
              submitting={submitting}
              isOnline={isOnline}
              pendingSyncCount={pendingSyncCount}
              syncingOffline={syncingOffline}
            />
          ) : (
          <div className="space-y-4">
            {/* Question Number Palette */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-2 dark:text-slate-100">
                <span>
                  {t.questionOf}{" "}
                  <strong className="text-[#0F172A] dark:text-white">
                    {currentIdx + 1}
                  </strong>{" "}
                  {t.of} {activeQuestions.length}
                </span>
                <span>
                  {t.answered}:{" "}
                  <strong className="text-[#2563EB] dark:text-sky-300">
                    {Object.keys(answers).length}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeQuestions.map((q, idx) => {
                  const isAnswered = Boolean(answers[q.id]);
                  const isCurrent = idx === currentIdx;
                  const isLocked =
                    activeConfig.noBacktrack &&
                    (idx < currentIdx || lockedQuestionIds.includes(q.id));
                  return (
                    <button
                      key={q.id}
                      type="button"
                      disabled={Boolean(isLocked)}
                      onClick={() => navigateToQuestion(idx)}
                      className={`h-8 w-8 rounded-md text-xs font-semibold transition ${
                        isCurrent
                          ? "bg-[#0F172A] text-white dark:bg-white dark:text-[#0F172A]"
                          : isLocked
                          ? "bg-slate-200 text-slate-400 cursor-not-allowed dark:bg-slate-800 dark:text-slate-500"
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
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-0.5 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                    Q{currentIdx + 1}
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
                  {activeConfig.noBacktrack && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                      <Lock className="h-3 w-3" />
                      Locked Next
                    </span>
                  )}
                </div>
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
                  const optLines = getOptionDisplayLines(
                    currentQuestion,
                    optKey
                  );
                  return (
                    <button
                      key={optKey}
                      type="button"
                      onClick={() =>
                        handleSelectOption(currentQuestion.id, optKey)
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
                    disabled={
                      currentIdx === 0 || Boolean(activeConfig.noBacktrack)
                    }
                    onClick={() => navigateToQuestion(currentIdx - 1)}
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
                  {currentIdx < activeQuestions.length - 1 && (
                    <button
                      type="button"
                      onClick={() => navigateToQuestion(currentIdx + 1)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                    >
                      {t.next}
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void finalizeQuiz(false)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-blue-700"
                  >
                    {submitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    {t.submitTest}
                  </button>
                </div>
              </div>
            </div>
          </div>
          )}
        </ExamIntegrityGuard>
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
                  {meta.courseName || meta.pattern} • {t.completedIn}{" "}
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

            {typeof latestEntry.passedQualifying === "boolean" && (
              <div
                className={`mt-4 rounded-md border px-3 py-2 text-xs font-bold ${
                  latestEntry.passedQualifying
                    ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                    : "border-red-400/40 bg-red-500/20 text-red-200"
                }`}
              >
                Qualifying Status:{" "}
                {latestEntry.passedQualifying
                  ? "QUALIFIED"
                  : `NOT QUALIFIED (Below ${meta.qualifyingPercent || 33}% cutoff)`}
              </div>
            )}

            {Array.isArray(latestEntry.sectionBreakdown) &&
              latestEntry.sectionBreakdown.length > 1 && (
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {latestEntry.sectionBreakdown.map((sec) => (
                    <div
                      key={sec.sectionId}
                      className="flex items-center justify-between rounded bg-white/10 px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-slate-200">
                        {sec.sectionName}
                      </span>
                      <span className="font-bold text-white">
                        {sec.score}/{sec.maxScore} ({sec.correct}✓ {sec.wrong}✗)
                      </span>
                    </div>
                  ))}
                </div>
              )}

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

          {/* ReScore-style Visual Performance Intelligence */}
          <StudentAnalyticsCard
            paperId={meta.paperId}
            submission={latestEntry}
            cohortSubmissions={leaderboard}
            localPaper={
              getSavedPapers().find((p) => p.id === meta.paperId) || null
            }
            locale={locale}
            instituteName={toInstituteTitleCase(branding.instituteName)}
            examTitle={branding.examTitle || meta.title}
          />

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

          {/* Detailed Solutions (Returned STRICTLY after server submission) */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              {t.detailedSolutions}
            </h3>
            {activeQuestions.map((q, idx) => {
              const sol = gradedSolutions.find((s) => s.id === q.id);
              const qCbtType = sol?.cbtType || q.cbtType || "MCQ";
              const rawAns = answers[q.id];
              const chosenStr =
                sol?.chosenDisplayOption ||
                (Array.isArray(rawAns)
                  ? rawAns.join(", ")
                  : rawAns !== undefined
                  ? String(rawAns)
                  : "");
              const chosenArr = Array.isArray(rawAns)
                ? rawAns
                : sol?.chosenDisplayOption
                ? sol.chosenDisplayOption.split(",").map((s) => s.trim()).filter(Boolean)
                : [];
              const correctOpt = sol?.correctDisplayOption || "A";
              const correctOpts =
                sol?.correctDisplayOptions && sol.correctDisplayOptions.length > 0
                  ? sol.correctDisplayOptions
                  : [correctOpt];
              const isCorrect = Boolean(sol?.isCorrect);
              const isPartial = Boolean(sol?.isPartial);
              const hasAnswer = chosenStr.trim().length > 0;

              return (
                <div
                  key={q.id}
                  className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#0F172A] dark:text-white">
                        {t.questionOf} {idx + 1}
                      </span>
                      {qCbtType !== "MCQ" && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-200">
                          {qCbtType === "NUMERICAL_VALUE" ? "NUMERICAL" : "MSQ"}
                        </span>
                      )}
                    </div>
                    {!hasAnswer ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-100">
                        {t.skipped}
                      </span>
                    ) : isCorrect ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 border border-emerald-200 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t.correct} (+{sol?.earnedScore ?? sol?.marks ?? q.marks ?? positiveMark})
                      </span>
                    ) : isPartial ? (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200">
                        Partial (+{sol?.earnedScore ?? 0})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 border border-red-200 dark:border-red-700 dark:bg-red-950/60 dark:text-red-200">
                        <XCircle className="h-3.5 w-3.5" />
                        {t.wrong}{" "}
                        {typeof sol?.earnedScore === "number" && sol.earnedScore < 0
                          ? `(${sol.earnedScore})`
                          : negativeMark > 0
                          ? `(-${negativeMark})`
                          : ""}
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

                  {qCbtType === "NUMERICAL_VALUE" ? (
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div
                        className={`rounded border px-3 py-2 text-xs ${
                          !hasAnswer
                            ? "border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            : isCorrect
                            ? "border-emerald-300 bg-emerald-50/70 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-100"
                            : "border-red-300 bg-red-50 text-red-900 dark:border-red-700 dark:bg-red-950/50 dark:text-red-100"
                        }`}
                      >
                        <span className="block text-[10px] font-semibold uppercase tracking-wide opacity-75">
                          Your Answer
                        </span>
                        <span className="font-mono text-sm font-bold">
                          {hasAnswer ? chosenStr : "Not Attempted"}
                        </span>
                      </div>
                      <div className="rounded border border-emerald-300 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-100">
                        <span className="block text-[10px] font-semibold uppercase tracking-wide opacity-75">
                          Correct Answer
                        </span>
                        <span className="font-mono text-sm font-bold">
                          {sol?.correctNumericAnswer
                            ? `${sol.correctNumericAnswer.value}${
                                sol.correctNumericAnswer.tolerance &&
                                sol.correctNumericAnswer.tolerance > 0
                                  ? ` (± ${sol.correctNumericAnswer.tolerance})`
                                  : ""
                              }`
                            : sol?.correctDisplayOption || "—"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {(["A", "B", "C", "D"] as const).map((key) => {
                        const isAns =
                          qCbtType === "MSQ"
                            ? correctOpts.includes(key)
                            : correctOpt === key;
                        const isChosen =
                          qCbtType === "MSQ"
                            ? chosenArr.includes(key)
                            : chosenStr === key;
                        const isChosenWrong = isChosen && !isAns;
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
                            <span className="font-semibold shrink-0">
                              ({key}){isChosen ? " ✓" : ""}
                            </span>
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
                  )}

                  {sol && (
                    <div className="font-malayalam mt-2.5 rounded-md bg-[#F8FAFC] p-2.5 text-xs text-slate-700 border border-[#E2E8F0] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                      {(() => {
                        const expLines = getExplanationDisplayLines({
                          id: q.id,
                          question: "",
                          options: q.options,
                          correctAnswer: correctOpt,
                          explanation: sol.explanation,
                          explanation_ml: sol.explanation_ml,
                          explanation_en: sol.explanation_en,
                        });
                        return (
                          <>
                            <strong className="text-[#0F172A] dark:text-white">
                              {t.explanation}:
                            </strong>{" "}
                            <MathText text={expLines.primary} inline />
                            {expLines.secondary && (
                              <div className="mt-1 font-sans text-[11px] text-slate-600 dark:text-slate-200">
                                <MathText text={expLines.secondary} inline />
                              </div>
                            )}
                          </>
                        );
                      })()}
                      {Array.isArray(sol.solution_steps) &&
                        sol.solution_steps.length > 0 && (
                          <ol className="mt-2 list-decimal pl-4 space-y-1 border-t border-[#E2E8F0] pt-1.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-100">
                            {sol.solution_steps.map((step, sIdx) => (
                              <li key={sIdx}>
                                <MathText text={step} inline />
                              </li>
                            ))}
                          </ol>
                        )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Privacy Consent Modal for Opt-In On-Device AI Camera Proctoring */}
      {consentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="mb-3 flex items-center gap-2.5">
              <div className="rounded-lg bg-blue-50 p-2 text-[#2563EB] dark:bg-blue-500/20 dark:text-sky-300">
                <Camera className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                On-Device Camera Check Consent
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-200">
              Your coaching institute enabled <strong>Proctored Exam</strong>{" "}
              camera verification. Face detection runs{" "}
              <strong>100% locally on your device</strong> every ~2 seconds —{" "}
              <strong>no video, audio, or photos are ever uploaded or stored</strong>.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setConsentModalOpen(false);
                  void beginServerAttempt(true);
                }}
                className="min-h-[44px] w-full rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
              >
                I Consent — Enable Local Camera &amp; Start
              </button>
              {!activeConfig.requireCamera && (
                <button
                  type="button"
                  onClick={() => {
                    setConsentModalOpen(false);
                    void beginServerAttempt(false);
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  Continue Without Camera (Fallback)
                </button>
              )}
              <button
                type="button"
                onClick={() => setConsentModalOpen(false)}
                className="text-xs font-medium text-slate-400 hover:text-slate-600 pt-1"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
