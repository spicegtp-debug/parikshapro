"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  FileUp,
  Loader2,
  RotateCcw,
  Save,
  ScanLine,
  Trash2,
  Trophy,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { toInstituteTitleCase } from "@/lib/format";
import {
  fetchPaperFromFirestore,
  maskPhoneNumber,
  upsertSubmissionForPaper,
} from "@/lib/firestore-service";
import { DEFAULT_INSTITUTE, DEFAULT_SAMPLE_PAPER } from "@/lib/sample-data";
import { Institute, Paper, Submission } from "@/types/schema";

type OmrBubbleChoice = "A" | "B" | "C" | "D" | "UNANSWERED";

interface GradedRow {
  questionNumber: number;
  marked: OmrBubbleChoice;
  correctAnswer: "A" | "B" | "C" | "D";
  status: "correct" | "wrong" | "skipped";
  marksDelta: number;
}

function normalizeMcqAnswer(val: string): "A" | "B" | "C" | "D" {
  const s = val.trim().toUpperCase().replace(/[^A-D]/g, "");
  if (s[0] === "B" || s[0] === "C" || s[0] === "D") return s[0];
  return "A";
}

function ScanOmrContent() {
  const params = useParams<{ paperId: string }>();
  const rawId = params?.paperId;
  const paperId = rawId ? decodeURIComponent(rawId) : "";

  const [paper, setPaper] = useState<Paper>(DEFAULT_SAMPLE_PAPER);
  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [loadingPaper, setLoadingPaper] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [fallbackNotice, setFallbackNotice] = useState("");

  const [gradedRows, setGradedRows] = useState<GradedRow[] | null>(null);
  const [registerNumber, setRegisterNumber] = useState("");
  const [studentName, setStudentName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedSuccess, setSavedSuccess] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [webcamOpen, setWebcamOpen] = useState(false);
  const [webcamReady, setWebcamReady] = useState(false);
  const [webcamError, setWebcamError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!paperId) {
        setNotFound(true);
        setLoadingPaper(false);
        return;
      }
      setLoadingPaper(true);
      const res = await fetchPaperFromFirestore(paperId);
      if (!active) return;
      if (!res) {
        setNotFound(true);
        setLoadingPaper(false);
        return;
      }
      setPaper(res.paper);
      setInstitute(res.institute);
      setNotFound(false);
      setLoadingPaper(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [paperId]);

  const stopWebcamTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setWebcamReady(false);
  }, []);

  useEffect(() => {
    return () => {
      stopWebcamTracks();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl, stopWebcamTracks]);

  const mcqQuestions = useMemo(
    () => paper.questions.filter((q) => (q.questionType || "mcq") === "mcq"),
    [paper.questions]
  );

  const positiveMark =
    paper.markingScheme?.positiveMark ?? paper.positiveMark ?? 1;
  const negativeMark =
    paper.markingScheme?.negativeMark ??
    paper.negativeMark ??
    (paper.pattern === "Kerala PSC" ? 0.33 : 0);

  const handleFilePick = (file: File | undefined | null) => {
    setScanError("");
    setSaveError("");
    setSavedSuccess(false);
    setFallbackNotice("");
    setGradedRows(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setScanError("Please select a valid JPG, PNG, or WebP photo of an OMR sheet.");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const openWebcamModal = async () => {
    setWebcamError("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      cameraInputRef.current?.click();
      return;
    }

    setWebcamOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setWebcamReady(true);
    } catch {
      setWebcamOpen(false);
      stopWebcamTracks();
      cameraInputRef.current?.click();
    }
  };

  const captureWebcamFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setWebcamError("Camera preview not ready yet.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const captured = new File([blob], `omr-scan-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        handleFilePick(captured);
        setWebcamOpen(false);
        stopWebcamTracks();
      },
      "image/jpeg",
      0.92
    );
  };

  const [savedUpdatedExisting, setSavedUpdatedExisting] = useState(false);

  const fileToBase64 = (file: File): Promise<{ base64: string; mimeType: string }> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const base64 = result.includes(",") ? result.split(",")[1] : result;
        resolve({ base64, mimeType: file.type || "image/jpeg" });
      };
      reader.onerror = () => reject(new Error("Could not read image file."));
      reader.readAsDataURL(file);
    });

  const handleAnalyzeOmr = async () => {
    if (!selectedFile) {
      setScanError("Please capture or upload an OMR sheet photo first.");
      return;
    }
    if (mcqQuestions.length === 0) {
      setScanError("This paper has no MCQ questions to match against an OMR sheet.");
      return;
    }

    setScanning(true);
    setScanError("");
    setFallbackNotice("");
    setSaveError("");
    setSavedSuccess(false);
    setSavedUpdatedExisting(false);

    try {
      const answerKey = mcqQuestions.map((q, idx) => ({
        questionNumber: idx + 1,
        questionId: q.id,
        correctAnswer: normalizeMcqAnswer(q.correctAnswer),
        marks: q.marks || positiveMark,
      }));

      const { base64, mimeType } = await fileToBase64(selectedFile);

      const res = await fetch("/api/grade-omr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paperId: paper.id,
          imageBase64: base64,
          mimeType,
          answerKey,
          markingScheme: {
            correct: positiveMark,
            wrong: negativeMark,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.message || data.error || `OMR scan failed (HTTP ${res.status}).`
        );
      }

      setGradedRows((data.results || []) as GradedRow[]);
      if (data.detectedStudentName && !studentName.trim()) {
        setStudentName(String(data.detectedStudentName));
      }
      if (data.detectedRegisterNumber && !registerNumber.trim()) {
        setRegisterNumber(String(data.detectedRegisterNumber));
      }
      if (data.usedFallback && data.fallbackReason) {
        setFallbackNotice(String(data.fallbackReason));
      }
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : "Failed to grade OMR sheet."
      );
    } finally {
      setScanning(false);
    }
  };

  const handleOverrideBubble = (
    qNum: number,
    nextChoice: OmrBubbleChoice
  ) => {
    setSavedSuccess(false);
    setGradedRows((prev) => {
      if (!prev) return prev;
      return prev.map((row) => {
        if (row.questionNumber !== qNum) return row;
        const qDef = mcqQuestions[qNum - 1];
        const qMark = qDef?.marks || positiveMark;
        if (nextChoice === "UNANSWERED") {
          return { ...row, marked: nextChoice, status: "skipped", marksDelta: 0 };
        }
        if (nextChoice === row.correctAnswer) {
          return {
            ...row,
            marked: nextChoice,
            status: "correct",
            marksDelta: qMark,
          };
        }
        return {
          ...row,
          marked: nextChoice,
          status: "wrong",
          marksDelta: negativeMark > 0 ? Number((-negativeMark).toFixed(2)) : 0,
        };
      });
    });
  };

  const computedStats = useMemo(() => {
    if (!gradedRows) {
      return {
        correctCount: 0,
        wrongCount: 0,
        unansweredCount: 0,
        score: 0,
        maxScore: 0,
        accuracyPct: 0,
      };
    }
    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    let scoreSum = 0;
    let maxScore = 0;

    for (const row of gradedRows) {
      const qDef = mcqQuestions[row.questionNumber - 1];
      const qMark = qDef?.marks || positiveMark;
      maxScore += qMark;
      if (row.status === "correct") {
        correctCount++;
        scoreSum += qMark;
      } else if (row.status === "wrong") {
        wrongCount++;
        scoreSum -= negativeMark;
      } else {
        unansweredCount++;
      }
    }

    const attempted = correctCount + wrongCount;
    const accuracyPct =
      attempted > 0 ? Math.round((correctCount / attempted) * 100) : 0;

    return {
      correctCount,
      wrongCount,
      unansweredCount,
      score: Number(scoreSum.toFixed(2)),
      maxScore: Number(maxScore.toFixed(2)),
      accuracyPct,
    };
  }, [gradedRows, mcqQuestions, negativeMark, positiveMark]);

  const handleSaveToLeaderboard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradedRows) return;
    setSaveError("");

    const cleanReg = registerNumber.trim().toUpperCase();
    const cleanName = studentName.trim();
    const cleanPhone = phone.trim();

    if (!cleanReg) {
      setSaveError("Please enter the student's Register Number.");
      return;
    }
    if (!cleanName) {
      setSaveError("Please enter the student's Full Name.");
      return;
    }

    setSaving(true);
    const entry: Submission = {
      id: `omr-${Date.now()}`,
      paperId: paper.id,
      instituteId: paper.instituteId,
      registerNumber: cleanReg,
      name: cleanName,
      phone: cleanPhone,
      maskedPhone: cleanPhone ? maskPhoneNumber(cleanPhone) : "—",
      score: computedStats.score,
      maxScore: computedStats.maxScore,
      correctCount: computedStats.correctCount,
      wrongCount: computedStats.wrongCount,
      skippedCount: computedStats.unansweredCount,
      timeTakenSeconds: (institute.durationMinutes || 15) * 60,
      submittedAt: new Date().toISOString(),
      pattern: `${paper.courseName || paper.pattern} (OMR Scan)`,
    };

    const res = await upsertSubmissionForPaper(paper.id, entry);
    setSaving(false);
    setSavedUpdatedExisting(res.updatedExisting);
    setSavedSuccess(true);
  };

  const resetForNextSheet = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setGradedRows(null);
    setRegisterNumber("");
    setStudentName("");
    setPhone("");
    setScanError("");
    setSaveError("");
    setSavedSuccess(false);
    setFallbackNotice("");
  };

  if (loadingPaper) {
    return (
      <div className="mx-auto flex max-w-4xl items-center justify-center px-4 py-16 text-sm text-slate-500 dark:text-slate-100">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading exam paper &amp; answer key...
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="text-base font-semibold text-[#0F172A] dark:text-white">
            Exam Paper Not Found
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-100">
            Could not locate paper &ldquo;{paperId}&rdquo; for OMR grading.
          </p>
          <Link
            href="/results"
            className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white dark:bg-[#2563EB] dark:hover:bg-blue-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Results
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-100">
            <Link
              href={`/results/${encodeURIComponent(paper.id)}`}
              className="inline-flex items-center gap-1 hover:text-[#0F172A] dark:text-sky-300 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Live Results
            </Link>
            <span>/</span>
            <span>{toInstituteTitleCase(institute.instituteName)}</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
            Mobile OMR Answer Sheet Scanner
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-100">
            {paper.title} • {mcqQuestions.length} MCQs • Marking: +{positiveMark} / -
            {negativeMark}
          </p>
        </div>

        <Link
          href={`/results/${encodeURIComponent(paper.id)}`}
          className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
        >
          <Trophy className="h-3.5 w-3.5 text-[#F59E0B]" />
          View Live Rank List
        </Link>
      </div>

      {/* Hidden inputs for direct mobile rear camera & file picker */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          handleFilePick(e.target.files?.[0]);
          e.target.value = "";
        }}
        className="hidden"
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          handleFilePick(e.target.files?.[0]);
          e.target.value = "";
        }}
        className="hidden"
      />

      {/* Capture / Upload Card */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-lg border border-[#E2E8F0] bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              1. Capture or Upload Filled OMR
            </h2>
            {selectedFile && (
              <button
                type="button"
                onClick={resetForNextSheet}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-100 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>

          {!previewUrl ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-4 py-3 text-sm sm:text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-700"
              >
                <Camera className="h-4 w-4 text-[#F59E0B]" />
                Scan OMR Sheet
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                >
                  <FileUp className="h-3.5 w-3.5 text-[#2563EB] dark:text-sky-300" />
                  Upload Image
                </button>
                <button
                  type="button"
                  onClick={() => void openWebcamModal()}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                >
                  <ScanLine className="h-3.5 w-3.5 text-[#2563EB] dark:text-sky-300" />
                  Live Webcam
                </button>
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-100">
                Hold your phone squarely over the printed ParikshaPro A4 OMR
                sheet in bright light so all Q1–Q{mcqQuestions.length} bubbles
                are visible.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Captured OMR Sheet"
                  className="max-h-72 w-full object-contain bg-slate-900/5"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[44px] rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                >
                  Retake Photo
                </button>
                <button
                  type="button"
                  onClick={() => void handleAnalyzeOmr()}
                  disabled={scanning}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {scanning ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Scanning Bubbles...
                    </>
                  ) : (
                    <>
                      <ScanLine className="h-3.5 w-3.5" />
                      Grade OMR Sheet
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {scanError && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{scanError}</span>
            </div>
          )}

          {fallbackNotice && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800">
              <strong>Demo Mode:</strong> {fallbackNotice}
            </div>
          )}
        </div>

        {/* Visual Review & Save Panel */}
        <div className="space-y-4 lg:col-span-7">
          {!gradedRows ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-lg border border-dashed border-[#E2E8F0] bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
              <div className="mb-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                <ScanLine className="h-6 w-6" />
              </div>
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                Ready to Grade OMR Answer Sheet
              </h2>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-100">
                Snap or upload a filled OMR photo on the left and click{" "}
                <strong className="dark:text-white">Grade OMR Sheet</strong> to detect marked bubbles, review
                green/red/grey accuracy, and save straight to the live Rank List.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Score KPI Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-100">
                    Final Score
                  </span>
                  <p className="mt-1 text-xl font-bold text-[#2563EB] dark:text-sky-300">
                    {computedStats.score} / {computedStats.maxScore}
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/50">
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-200">
                    Correct
                  </span>
                  <p className="mt-1 text-xl font-bold text-emerald-800 dark:text-emerald-300">
                    {computedStats.correctCount}
                  </p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50/70 p-3.5 dark:border-red-800/70 dark:bg-red-950/50">
                  <span className="text-[11px] font-medium text-red-700 dark:text-red-200">
                    Wrong
                  </span>
                  <p className="mt-1 text-xl font-bold text-red-800 dark:text-red-300">
                    {computedStats.wrongCount}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-100/80 p-3.5 dark:border-slate-700 dark:bg-slate-800">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-100">
                    Unanswered
                  </span>
                  <p className="mt-1 text-xl font-bold text-slate-700 dark:text-white">
                    {computedStats.unansweredCount}
                  </p>
                </div>
              </div>

              {/* Visual Review Grid (Green / Red / Grey + 1-tap override) */}
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                      2. Visual Bubble Review
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-100">
                      Tap any bubble (A–D or —) if you need to manually adjust a
                      smudged mark.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] font-semibold">
                    <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200">
                      Green: Correct
                    </span>
                    <span className="rounded border border-red-300 bg-red-50 px-2 py-0.5 text-red-800 dark:border-red-700 dark:bg-red-950/60 dark:text-red-200">
                      Red: Wrong
                    </span>
                    <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-white">
                      Grey: Unanswered
                    </span>
                  </div>
                </div>

                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {gradedRows.map((row) => {
                    const rowStyle =
                      row.status === "correct"
                        ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/40"
                        : row.status === "wrong"
                        ? "border-red-200 bg-red-50/70 dark:border-red-800/70 dark:bg-red-950/40"
                        : "border-slate-200 bg-slate-100/80 dark:border-slate-700 dark:bg-slate-800";

                    return (
                      <div
                        key={row.questionNumber}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs ${rowStyle}`}
                      >
                        <div className="flex items-center gap-2">
                          {row.status === "correct" ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 dark:text-emerald-300" />
                          ) : row.status === "wrong" ? (
                            <XCircle className="h-4 w-4 text-red-600 shrink-0 dark:text-red-300" />
                          ) : (
                            <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-slate-400 shrink-0 dark:border-slate-300" />
                          )}
                          <span className="font-bold text-[#0F172A] dark:text-white">
                            Q{row.questionNumber}
                          </span>
                          <span className="text-[11px] text-slate-600 dark:text-slate-100">
                            Key:{" "}
                            <strong className="text-[#0F172A] dark:text-white">
                              {row.correctAnswer}
                            </strong>
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          {(
                            ["A", "B", "C", "D", "UNANSWERED"] as const
                          ).map((opt) => {
                            const active = row.marked === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  handleOverrideBubble(row.questionNumber, opt)
                                }
                                title={
                                  opt === "UNANSWERED"
                                    ? "Mark Unanswered / Skipped"
                                    : `Set marked bubble to ${opt}`
                                }
                                className={`min-h-[40px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px] rounded border px-1.5 text-xs sm:text-[10px] font-bold transition ${
                                  active
                                    ? row.status === "correct"
                                      ? "border-emerald-700 bg-emerald-600 text-white"
                                      : row.status === "wrong"
                                      ? "border-red-700 bg-red-600 text-white"
                                      : "border-slate-600 bg-slate-600 text-white"
                                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-700"
                                }`}
                              >
                                {opt === "UNANSWERED" ? "—" : opt}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Student Details Confirmation & Save */}
              <form
                onSubmit={(e) => void handleSaveToLeaderboard(e)}
                className="rounded-lg border border-[#E2E8F0] bg-white p-4 space-y-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#0F172A] dark:text-sky-300" />
                  <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                    3. Confirm Student &amp; Save to Live Rank List
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-100">
                      Register Number *
                    </label>
                    <input
                      type="text"
                      required
                      value={registerNumber}
                      onChange={(e) => setRegisterNumber(e.target.value)}
                      placeholder="e.g., KNR-1045"
                      className="min-h-[44px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-base sm:text-xs uppercase text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-100">
                      Student Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="e.g., Athira Menon"
                      className="min-h-[44px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-100">
                      Phone Number (Optional)
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="9847012345"
                      className="min-h-[44px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-300 dark:focus:border-sky-400"
                    />
                  </div>
                </div>

                {saveError && (
                  <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{saveError}</span>
                  </div>
                )}

                {savedSuccess ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                    <div className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      {savedUpdatedExisting ? "Updated" : "Saved"} {studentName} (
                      {registerNumber.toUpperCase()}) with score{" "}
                      {computedStats.score}/{computedStats.maxScore} in Rank List!
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={resetForNextSheet}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Scan Next Sheet
                      </button>
                      <Link
                        href={`/results/${encodeURIComponent(paper.id)}`}
                        className="inline-flex items-center gap-1 rounded-md bg-[#0F172A] px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                      >
                        <Trophy className="h-3.5 w-3.5 text-[#F59E0B]" />
                        View Rank List →
                      </Link>
                    </div>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#0F172A] px-4 py-2.5 text-sm sm:text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-blue-700"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Saving to Rank List...
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4 text-[#F59E0B]" />
                        Save to Rank List ({computedStats.score}/
                        {computedStats.maxScore})
                      </>
                    )}
                  </button>
                )}
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Desktop Live Webcam Modal */}
      {webcamOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 dark:bg-black/75">
          <div className="w-full max-w-lg overflow-hidden rounded-lg border border-[#E2E8F0] bg-white dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-[#0F172A] dark:text-sky-300" />
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                  Capture OMR Sheet Photo
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWebcamOpen(false);
                  stopWebcamTracks();
                }}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-4">
              <div className="relative overflow-hidden rounded-md border border-[#E2E8F0] bg-slate-900">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="aspect-video w-full object-cover"
                />
                {!webcamReady && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-900/70 text-xs text-white">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Starting camera...
                  </div>
                )}
              </div>

              {webcamError && (
                <p className="text-xs text-red-600">{webcamError}</p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWebcamOpen(false);
                    stopWebcamTracks();
                  }}
                  className="rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={captureWebcamFrame}
                  disabled={!webcamReady}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-blue-700"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Capture OMR
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ScanOmrPage() {
  return (
    <AppShell pageTitle="Scan OMR Sheet">
      <Suspense
        fallback={
          <div className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-slate-500 dark:text-slate-100">
            Loading OMR scanner...
          </div>
        }
      >
        <ScanOmrContent />
      </Suspense>
    </AppShell>
  );
}
