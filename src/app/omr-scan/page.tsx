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
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Flashlight,
  Grid2x2Check,
  Layers,
  Loader2,
  MessageCircle,
  Microscope,
  Move,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import UpgradeFeatureCard from "@/components/UpgradeFeatureCard";
import {
  getEffectiveEnabledExamIds,
  paperMatchesCourseFilter,
} from "@/lib/course-scope";
import { evaluateFeatureAccess } from "@/lib/plan-entitlements";
import { resolvePresetIdAlias } from "@/lib/exam-presets";
import {
  fetchPaperFromFirestore,
  subscribeToPaperSubmissions,
  upsertSubmissionForPaper,
} from "@/lib/firestore-service";
import { sanitizeSpreadsheetCell } from "@/lib/lms-exporters";
import { OmrSetCode } from "@/lib/omr-layout";
import {
  NormalizedCorner,
  ProcessedOmrResult,
  processOmrImage,
  warpFromManualCorners,
} from "@/lib/omr-opencv";
import { OmrPaperOrderMode } from "@/lib/omr-set-key";
import {
  DEFAULT_INSTITUTE,
  DEFAULT_SAMPLE_PAPER,
} from "@/lib/sample-data";
import {
  getActiveInstitute,
  getActivePaper,
  getSavedPapers,
  normalizeRegisterNumber,
} from "@/lib/storage";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import { Institute, OptionKey, Paper, Submission } from "@/types/schema";

interface BatchQueueItem {
  id: string;
  label: string;
  sourceBlob: Blob;
  status: "queued" | "processing" | "scanned" | "saved" | "error";
  errorMessage?: string;
  result?: ProcessedOmrResult;
  manualOverrides: Record<string, string[] | null>;
  rollNo: string;
  studentName: string;
  phone: string;
  setCode: OmrSetCode;
  paperOrderMode: OmrPaperOrderMode;
  gradedSummary?: GradeApiResponse | null;
}

interface RowOverlayItem {
  qIndex: number;
  questionNumber: number;
  questionId: string;
  cbtType: "MCQ" | "MSQ" | "NUMERICAL_VALUE";
  chosenDisplay: OptionKey[];
  masterKeyDisplay: OptionKey[];
  status: "correct" | "wrong" | "partial" | "blank" | "multi";
  earnedScore: number;
  maxScore: number;
}

interface GradeApiResponse {
  ok?: boolean;
  paperId?: string;
  setCode?: OmrSetCode;
  paperOrderMode?: OmrPaperOrderMode;
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  partialCount: number;
  skippedCount: number;
  accuracyPct: number;
  rowOverlays: RowOverlayItem[];
  savedToCloud?: boolean;
  updatedExisting?: boolean;
  submission?: Submission;
  whatsAppTextEn?: string;
  whatsAppTextMl?: string;
  whatsAppParentUrlEn?: string;
  whatsAppParentUrlMl?: string;
}

const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];
const CORNER_LABELS = ["TL", "TR", "BR", "BL"] as const;

function createItemId(): string {
  return `omr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function escapeCsvCell(raw: string): string {
  const escaped = raw.replace(/"/g, '""');
  return /[",\r\n]/.test(escaped) ? `"${escaped}"` : escaped;
}

function OmrScannerContent() {
  const searchParams = useSearchParams();
  const initialPaperId = (searchParams.get("paperId") || "").trim();
  const [locale] = useUiLocale();

  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [allPapers, setAllPapers] = useState<Paper[]>([]);
  const [selectedPaperId, setSelectedPaperId] = useState<string>("");
  const [selectedPaper, setSelectedPaper] = useState<Paper | null>(null);
  const [batchTag, setBatchTag] = useState<string>("");
  const [branchTag, setBranchTag] = useState<string>("");

  const [engineStatus, setEngineStatus] = useState<string>(
    "Vision engine loads on first scan (~13 MB OpenCV WASM, cached locally)"
  );
  const [engineBusy, setEngineBusy] = useState<boolean>(false);

  // Camera state
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // Queue + Active Review state
  const [queue, setQueue] = useState<BatchQueueItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [reviewTab, setReviewTab] = useState<"overlay" | "corners" | "answers">("overlay");
  const [gradingBusy, setGradingBusy] = useState<boolean>(false);
  const [savingBusy, setSavingBusy] = useState<boolean>(false);
  const [duplicatePrompt, setDuplicatePrompt] = useState<{
    rollNo: string;
    message: string;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [sessionSavedCount, setSessionSavedCount] = useState<number>(0);

  // Corner drag + magnifier loupe
  const cornerContainerRef = useRef<HTMLDivElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceImgRef = useRef<HTMLImageElement | null>(null);
  const [draggingCornerIdx, setDraggingCornerIdx] = useState<number | null>(
    null
  );
  const [draftCorners, setDraftCorners] = useState<
    [NormalizedCorner, NormalizedCorner, NormalizedCorner, NormalizedCorner] | null
  >(null);

  // Submissions for selected paper
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [syncSource, setSyncSource] = useState<"firestore" | "local">("local");

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  // Load workspace papers & institute
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const inst = getActiveInstitute();
      setInstitute(inst);

      const saved = getSavedPapers();
      const active = getActivePaper();
      const combinedMap = new Map<string, Paper>();
      if (active) combinedMap.set(active.id, active);
      for (const p of saved) combinedMap.set(p.id, p);
      if (combinedMap.size === 0) {
        combinedMap.set(DEFAULT_SAMPLE_PAPER.id, DEFAULT_SAMPLE_PAPER);
      }
      const list = Array.from(combinedMap.values());
      setAllPapers(list);

      const targetId =
        initialPaperId || active?.id || list[0]?.id || DEFAULT_SAMPLE_PAPER.id;
      setSelectedPaperId(targetId);
      const found = combinedMap.get(targetId) || list[0] || null;
      setSelectedPaper(found);
    });
    return () => cancelAnimationFrame(raf);
  }, [initialPaperId]);

  // If ?paperId= wasn't in localStorage, attempt Firestore fetch
  useEffect(() => {
    if (!selectedPaperId) return;
    const localHit = allPapers.find((p) => p.id === selectedPaperId);
    if (localHit) {
      const raf = requestAnimationFrame(() => setSelectedPaper(localHit));
      return () => cancelAnimationFrame(raf);
    }

    let cancelled = false;
    void fetchPaperFromFirestore(selectedPaperId).then((res) => {
      const loaded = res?.paper;
      if (!cancelled && loaded) {
        setSelectedPaper(loaded);
        setAllPapers((prev) => {
          if (prev.some((p) => p.id === loaded.id)) return prev;
          return [loaded, ...prev];
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedPaperId, allPapers]);

  // Subscribe to live leaderboard submissions for selected paper
  useEffect(() => {
    if (!selectedPaperId) return;
    const unsub = subscribeToPaperSubmissions(selectedPaperId, (entries, src) => {
      setSubmissions(entries);
      setSyncSource(src);
    });
    return () => unsub();
  }, [selectedPaperId]);

  // Scope visible papers to active institute / faculty courses
  const visiblePapers = useMemo(() => {
    const allowedIds = new Set(
      getEffectiveEnabledExamIds(institute, false).map((id) =>
        resolvePresetIdAlias(id)
      )
    );
    if (allowedIds.size === 0) return allPapers;
    const filtered = allPapers.filter((p) => {
      if (p.id === selectedPaperId) return true;
      if (!p.courseId) return true;
      return (
        allowedIds.has(p.courseId) ||
        allowedIds.has(resolvePresetIdAlias(p.courseId)) ||
        paperMatchesCourseFilter(p, "all")
      );
    });
    return filtered.length > 0 ? filtered : allPapers;
  }, [allPapers, institute, selectedPaperId]);

  const activeItem = useMemo(
    () => queue.find((item) => item.id === activeId) || null,
    [queue, activeId]
  );

  // Sync draft corners when switching active scanned sheet
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      if (activeItem?.result) {
        setDraftCorners(activeItem.result.corners);
        setReviewTab(activeItem.result.autoDetected ? "overlay" : "corners");
      } else {
        setDraftCorners(null);
      }
      setDuplicatePrompt(null);
    });
    return () => cancelAnimationFrame(raf);
  }, [activeItem]);

  // Cleanup camera stream on unmount
  const stopCamera = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraError(
        "Live camera access is unavailable in this browser. Use Upload / Batch Photos instead."
      );
      return;
    }

    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      mediaStreamRef.current = stream;
      setCameraActive(true);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack && typeof videoTrack.getCapabilities === "function") {
        const caps = videoTrack.getCapabilities() as { torch?: boolean };
        setTorchSupported(Boolean(caps?.torch));
      }

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera permission denied or unavailable: ${err.message}`
          : "Could not access rear camera."
      );
    }
  };

  const toggleTorch = async () => {
    const track = mediaStreamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      showToast("Flashlight control is not supported on this device.");
    }
  };

  // Call authoritative /api/omr/grade (preview or save)
  const runServerGrade = useCallback(
    async (
      item: BatchQueueItem,
      options?: {
        paper?: Paper | null;
        saveToSubmissions?: boolean;
        overwriteConfirmed?: boolean;
      }
    ): Promise<GradeApiResponse | null> => {
      const targetPaper = options?.paper ?? selectedPaper;
      if (!targetPaper) return null;

      const responsesPayload =
        item.result?.grade.responses.map((r) => ({
          qIndex: r.qIndex,
          chosen: r.chosen,
          status: r.status,
        })) || [];

      const res = await fetch("/api/omr/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "teacher",
          activeStaffId: institute.activeStaffId,
          institute,
          localPaper: targetPaper,
          paperId: targetPaper.id,
          setCode: item.setCode,
          paperOrderMode: item.paperOrderMode,
          rollNo: item.rollNo,
          studentName: item.studentName,
          phone: item.phone,
          batchId: batchTag || undefined,
          branchId: branchTag || undefined,
          responses: responsesPayload,
          manualOverrides: item.manualOverrides,
          saveToSubmissions: Boolean(options?.saveToSubmissions),
          overwriteConfirmed: Boolean(options?.overwriteConfirmed),
        }),
      });

      const data = (await res.json()) as GradeApiResponse & {
        error?: string;
        message?: string;
        preview?: GradeApiResponse;
      };

      if (res.status === 409 && data.error === "DUPLICATE_ROLL_NO") {
        setDuplicatePrompt({
          rollNo: item.rollNo,
          message:
            data.message ||
            `Roll No "${item.rollNo}" already exists for this paper.`,
        });
        return data.preview || null;
      }

      if (!res.ok) {
        throw new Error(data.message || `Grading failed (${res.status})`);
      }

      // Mirror saved submission to client localStorage when saved
      if (options?.saveToSubmissions && data.submission) {
        await upsertSubmissionForPaper(targetPaper.id, data.submission);
      }

      return data;
    },
    [selectedPaper, institute, batchTag, branchTag]
  );

  // Process a single queue item through OpenCV + jsQR + server preview grading
  const scanQueueItem = useCallback(
    async (item: BatchQueueItem, targetPaper: Paper | null) => {
      const qCountHint = targetPaper
        ? targetPaper.questions.filter(
            (q) =>
              (q.questionType || "mcq") === "mcq" &&
              q.cbtType !== "NUMERICAL_VALUE"
          ).length || targetPaper.questions.length
        : 20;

      const allowMsqHint = Boolean(
        targetPaper?.questions.some((q) => q.cbtType === "MSQ") ||
          targetPaper?.markingScheme?.msqScoring
      );

      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: "processing", errorMessage: undefined } : q
        )
      );

      try {
        const res = await processOmrImage(item.sourceBlob, {
          questionCountHint: qCountHint,
          allowMsqHint,
          onEngineStatus: (msg) => setEngineStatus(msg),
        });
        setEngineStatus("OpenCV 5.0 WASM Ready • ₹0 Client Vision");

        // Auto-select matching paper if QR contains another known paperId
        let matchedPaper = targetPaper;
        if (res.decodedQr?.paperId) {
          const qrPaper = allPapers.find((p) => p.id === res.decodedQr?.paperId);
          if (qrPaper) {
            matchedPaper = qrPaper;
            setSelectedPaperId(qrPaper.id);
            setSelectedPaper(qrPaper);
          }
        }

        const detectedSet: OmrSetCode =
          res.decodedQr?.setCode || res.grade.setCode || "A";
        const detectedRoll = res.grade.rollNo || "";
        const normRoll = normalizeRegisterNumber(detectedRoll);
        const existingMatch = normRoll
          ? submissions.find(
              (s) => normalizeRegisterNumber(s.registerNumber) === normRoll
            )
          : undefined;

        const updatedItem: BatchQueueItem = {
          ...item,
          status: "scanned",
          result: res,
          rollNo: detectedRoll,
          studentName: existingMatch?.name || "",
          phone: existingMatch?.phone || "",
          setCode: detectedSet,
          paperOrderMode: "shuffled_set",
          manualOverrides: {},
        };

        let previewGrade: GradeApiResponse | null = null;
        if (matchedPaper) {
          try {
            previewGrade = await runServerGrade(updatedItem, {
              paper: matchedPaper,
              saveToSubmissions: false,
            });
          } catch {
            // Keep scan result visible even if server preview hits course scope warning
          }
        }

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...updatedItem, gradedSummary: previewGrade }
              : q
          )
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to process OMR image.";
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: "error", errorMessage: message }
              : q
          )
        );
      }
    },
    [allPapers, submissions, runServerGrade]
  );

  // Add 1..N blobs sequentially so WASM memory remains flat
  const enqueueBlobs = useCallback(
    async (blobs: Array<{ blob: Blob; label: string }>) => {
      if (blobs.length === 0) return;
      const newItems: BatchQueueItem[] = blobs.map((entry) => ({
        id: createItemId(),
        label: entry.label,
        sourceBlob: entry.blob,
        status: "queued",
        manualOverrides: {},
        rollNo: "",
        studentName: "",
        phone: "",
        setCode: "A",
        paperOrderMode: "shuffled_set",
      }));

      setQueue((prev) => [...newItems, ...prev]);
      setActiveId(newItems[0].id);
      setEngineBusy(true);

      try {
        for (const item of newItems) {
          await scanQueueItem(item, selectedPaper);
        }
      } finally {
        setEngineBusy(false);
      }
    },
    [scanQueueItem, selectedPaper]
  );

  const handleCameraSnap = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      showToast("Camera frame not ready yet.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92)
    );
    if (!blob) return;

    stopCamera();
    await enqueueBlobs([
      { blob, label: `Camera Sheet #${queue.length + 1}` },
    ]);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    const sliced = files.slice(0, 30);
    await enqueueBlobs(
      sliced.map((file, idx) => ({
        blob: file,
        label: file.name || `Upload #${queue.length + idx + 1}`,
      }))
    );
  };

  // Re-grade active sheet whenever overrides, setCode, or orderMode changes
  const refreshActivePreview = useCallback(
    async (nextItem: BatchQueueItem) => {
      setGradingBusy(true);
      try {
        const res = await runServerGrade(nextItem, { saveToSubmissions: false });
        setQueue((prev) =>
          prev.map((q) =>
            q.id === nextItem.id ? { ...nextItem, gradedSummary: res } : q
          )
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not grade sheet.");
      } finally {
        setGradingBusy(false);
      }
    },
    [runServerGrade, showToast]
  );

  const handleToggleOverride = async (
    qIndex: number,
    option: OptionKey | "BLANK"
  ) => {
    if (!activeItem) return;
    const overlayRow = activeItem.gradedSummary?.rowOverlays.find(
      (r) => r.qIndex === qIndex
    );
    const isMsq = overlayRow?.cbtType === "MSQ";
    const key = String(qIndex);

    const currentChosen =
      activeItem.manualOverrides[key] !== undefined
        ? activeItem.manualOverrides[key] || []
        : activeItem.result?.grade.responses[qIndex]?.chosen || [];

    let nextChosen: string[] | null;
    if (option === "BLANK") {
      nextChosen = [];
    } else if (isMsq) {
      const set = new Set(currentChosen);
      if (set.has(option)) set.delete(option);
      else set.add(option);
      nextChosen = Array.from(set);
    } else {
      nextChosen =
        currentChosen.length === 1 && currentChosen[0] === option
          ? []
          : [option];
    }

    const updatedItem: BatchQueueItem = {
      ...activeItem,
      manualOverrides: {
        ...activeItem.manualOverrides,
        [key]: nextChosen,
      },
    };
    setQueue((prev) =>
      prev.map((q) => (q.id === activeItem.id ? updatedItem : q))
    );
    await refreshActivePreview(updatedItem);
  };

  const handleChangeSetOrMode = async (
    nextSet: OmrSetCode,
    nextMode: OmrPaperOrderMode
  ) => {
    if (!activeItem) return;
    const updatedItem: BatchQueueItem = {
      ...activeItem,
      setCode: nextSet,
      paperOrderMode: nextMode,
    };
    setQueue((prev) =>
      prev.map((q) => (q.id === activeItem.id ? updatedItem : q))
    );
    await refreshActivePreview(updatedItem);
  };

  // Manual 4-corner adjustment handlers + live zoom loupe
  const drawMagnifierLoupe = useCallback(
    (corner: NormalizedCorner) => {
      const loupe = loupeCanvasRef.current;
      const img = sourceImgRef.current;
      if (!loupe || !img || !img.complete || img.naturalWidth === 0) return;
      const ctx = loupe.getContext("2d");
      if (!ctx) return;

      const size = loupe.width;
      const cx = corner.x * img.naturalWidth;
      const cy = corner.y * img.naturalHeight;
      const sampleSpan = Math.min(img.naturalWidth, img.naturalHeight) * 0.14;

      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = "#0F172A";
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(
        img,
        cx - sampleSpan / 2,
        cy - sampleSpan / 2,
        sampleSpan,
        sampleSpan,
        0,
        0,
        size,
        size
      );

      // Crosshair at exact corner
      ctx.strokeStyle = "#F59E0B";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(size / 2, 0);
      ctx.lineTo(size / 2, size);
      ctx.moveTo(0, size / 2);
      ctx.lineTo(size, size / 2);
      ctx.stroke();
    },
    []
  );

  const updateCornerFromPointer = (
    idx: number,
    clientX: number,
    clientY: number
  ) => {
    const container = cornerContainerRef.current;
    if (!container || !draftCorners) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = Math.max(0.01, Math.min(0.99, (clientX - rect.left) / rect.width));
    const ny = Math.max(0.01, Math.min(0.99, (clientY - rect.top) / rect.height));
    const nextCorners = [...draftCorners] as [
      NormalizedCorner,
      NormalizedCorner,
      NormalizedCorner,
      NormalizedCorner
    ];
    nextCorners[idx] = { x: nx, y: ny };
    setDraftCorners(nextCorners);
    drawMagnifierLoupe(nextCorners[idx]);
  };

  const handleApplyManualWarp = async () => {
    if (!activeItem || !draftCorners) return;
    setEngineBusy(true);
    try {
      const qCountHint =
        activeItem.result?.decodedQr?.questionCount ||
        selectedPaper?.questions.length ||
        20;
      const allowMsqHint = Boolean(
        selectedPaper?.questions.some((q) => q.cbtType === "MSQ")
      );
      const warped = await warpFromManualCorners(
        activeItem.sourceBlob,
        draftCorners,
        { questionCountHint: qCountHint, allowMsqHint }
      );

      const detectedSet: OmrSetCode =
        warped.decodedQr?.setCode || warped.grade.setCode || activeItem.setCode;
      const updatedItem: BatchQueueItem = {
        ...activeItem,
        result: warped,
        status: "scanned",
        setCode: detectedSet,
        rollNo: warped.grade.rollNo || activeItem.rollNo,
        manualOverrides: {},
      };

      const preview = await runServerGrade(updatedItem, {
        saveToSubmissions: false,
      });
      setQueue((prev) =>
        prev.map((q) =>
          q.id === activeItem.id
            ? { ...updatedItem, gradedSummary: preview }
            : q
        )
      );
      setReviewTab("overlay");
      showToast("Manual 4-corner warp applied and re-graded.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Manual warp failed.");
    } finally {
      setEngineBusy(false);
    }
  };

  const handleSaveSheet = async (overwriteConfirmed = false) => {
    if (!activeItem || !selectedPaper) return;
    if (!activeItem.rollNo.trim()) {
      showToast("Enter Roll Number before saving to Rank List.");
      return;
    }

    setSavingBusy(true);
    setDuplicatePrompt(null);
    try {
      const saved = await runServerGrade(activeItem, {
        saveToSubmissions: true,
        overwriteConfirmed,
      });
      if (!saved) return;

      setSessionSavedCount((c) => c + 1);
      setQueue((prev) =>
        prev.map((q) =>
          q.id === activeItem.id
            ? { ...q, status: "saved", gradedSummary: saved }
            : q
        )
      );
      showToast(
        saved.updatedExisting
          ? `Updated Roll ${activeItem.rollNo} (${saved.score}/${saved.maxScore})`
          : `Saved Roll ${activeItem.rollNo} (${saved.score}/${saved.maxScore})`
      );

      // Auto-advance to next unsaved scanned item in batch queue
      const nextUnsaved = queue.find(
        (q) => q.id !== activeItem.id && q.status === "scanned"
      );
      if (nextUnsaved) {
        setActiveId(nextUnsaved.id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save sheet.");
    } finally {
      setSavingBusy(false);
    }
  };

  const handleRollNoChange = (nextRoll: string) => {
    if (!activeItem) return;
    const clean = nextRoll.toUpperCase();
    const norm = normalizeRegisterNumber(clean);
    const match = norm
      ? submissions.find(
          (s) => normalizeRegisterNumber(s.registerNumber) === norm
        )
      : undefined;

    setDuplicatePrompt(null);
    setQueue((prev) =>
      prev.map((q) =>
        q.id === activeItem.id
          ? {
              ...q,
              rollNo: clean,
              studentName: q.studentName || match?.name || "",
              phone: q.phone || match?.phone || "",
            }
          : q
      )
    );
  };

  const handleExportSessionCsv = () => {
    if (!selectedPaper || submissions.length === 0) return;
    const headers = [
      "Rank",
      "Roll No",
      "Student Name",
      "Source",
      "Set",
      "Score",
      "Max Score",
      "Correct",
      "Wrong",
      "Skipped",
      "Submitted At",
    ];
    const rows = submissions.map((s, idx) => [
      String(idx + 1),
      sanitizeSpreadsheetCell(s.rollNo || s.registerNumber),
      sanitizeSpreadsheetCell(s.name),
      sanitizeSpreadsheetCell(s.source || "ONLINE_QUIZ"),
      sanitizeSpreadsheetCell(s.setCode || "-"),
      sanitizeSpreadsheetCell(String(s.score), true),
      sanitizeSpreadsheetCell(String(s.maxScore), true),
      sanitizeSpreadsheetCell(String(s.correctCount), true),
      sanitizeSpreadsheetCell(String(s.wrongCount), true),
      sanitizeSpreadsheetCell(String(s.skippedCount), true),
      sanitizeSpreadsheetCell(s.submittedAt),
    ]);

    const csv =
      "\uFEFF" +
      [headers, ...rows]
        .map((cols) => cols.map(escapeCsvCell).join(","))
        .join("\r\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedPaper.title.replace(/[^a-zA-Z0-9]+/g, "_")}_OMR_Ranklist.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildRowWhatsAppUrl = (sub: Submission): string => {
    const accuracy =
      sub.correctCount + sub.wrongCount > 0
        ? Math.round(
            (sub.correctCount / (sub.correctCount + sub.wrongCount)) * 100
          )
        : 0;
    const text =
      locale === "ml"
        ? `*${institute.instituteName}* — OMR ഫലം\nപരീക്ഷ: ${selectedPaper?.title || "Exam"}\nവിദ്യാർത്ഥി: ${sub.name} (${sub.rollNo || sub.registerNumber})\nമാർക്ക്: *${sub.score} / ${sub.maxScore}*\nശരി: ${sub.correctCount} | തെറ്റ്: ${sub.wrongCount} | കൃത്യത: ${accuracy}%`
        : `*${institute.instituteName}* — Exam Scorecard\nExam: ${selectedPaper?.title || "Exam"}${sub.setCode ? ` (Set ${sub.setCode})` : ""}\nStudent: ${sub.name} (${sub.rollNo || sub.registerNumber})\nScore: *${sub.score} / ${sub.maxScore}*\nCorrect: ${sub.correctCount} | Wrong: ${sub.wrongCount} | Accuracy: ${accuracy}%`;
    const phoneDigits = (sub.phone || "").replace(/\D/g, "");
    const prefix = phoneDigits.length >= 10 ? phoneDigits : "";
    return `https://wa.me/${prefix}?text=${encodeURIComponent(text)}`;
  };

  const omrAccess = evaluateFeatureAccess(institute, "omrScanner");
  const tOmr = UI_STRINGS[locale].omr;
  const tNav = UI_STRINGS[locale].nav;
  const tHeading = tOmr.title;

  if (!omrAccess.allowed) {
    return (
      <AppShell pageTitle={tOmr.title}>
        <div className="py-8">
          <UpgradeFeatureCard
            feature="omrScanner"
            institute={institute}
            customReason={omrAccess.reason}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell pageTitle={tOmr.title}>
      <div className="space-y-5">
        {/* Top Banner + Engine Status */}
        <div className="flex flex-col gap-3 rounded-2xl border border-[#E5E7F5] bg-white p-4 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-[#1E2240] dark:text-white">
                {tHeading}
              </h1>
              <span
                title={tOmr.alignHint}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
              >
                <Sparkles className="h-3 w-3" />
                {tOmr.alignHint}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-200">
              {engineStatus || tOmr.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedPaper && (
              <>
                <Link
                  href={`/paper?view=omr`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E5E7F5] bg-white px-3 py-2 text-xs font-semibold text-[#1E2240] hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white dark:hover:bg-white/10"
                >
                  <Grid2x2Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
                  {tNav.omrSheets}
                </Link>
                <Link
                  href={`/results/${encodeURIComponent(selectedPaper.id)}`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:from-indigo-700 hover:to-purple-700"
                >
                  <Microscope className="h-3.5 w-3.5" />
                  {tNav.reports} ({submissions.length})
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Toast Notification */}
        {toastMsg && (
          <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {toastMsg}
            </span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              className="rounded p-1 hover:bg-emerald-200/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Exam & Capture Control Strip */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                  Target Question Paper (Master Key Lookup)
                </label>
                <select
                  value={selectedPaperId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedPaperId(id);
                    const found = allPapers.find((p) => p.id === id) || null;
                    setSelectedPaper(found);
                  }}
                  className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {visiblePapers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.questions.length} Qs)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                  Batch Tag (Optional)
                </label>
                <input
                  type="text"
                  value={batchTag}
                  onChange={(e) => setBatchTag(e.target.value)}
                  placeholder="e.g., LDC Morning Batch"
                  className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                  Branch / Center (Optional)
                </label>
                <input
                  type="text"
                  value={branchTag}
                  onChange={(e) => setBranchTag(e.target.value)}
                  placeholder="e.g., Kannur Main"
                  className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-100">
                Capture OMR Sheets
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                Saved this session: {sessionSavedCount}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={engineBusy}
                onClick={cameraActive ? stopCamera : () => void startCamera()}
                className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition ${
                  cameraActive
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "bg-[#2563EB] text-white hover:bg-blue-700"
                } disabled:opacity-50`}
              >
                <Camera className="h-4 w-4" />
                {cameraActive ? "Close Camera" : "Live Camera Snap"}
              </button>

              <label className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#0F172A] bg-[#0F172A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:hover:bg-slate-700">
                <Upload className="h-4 w-4" />
                Upload / Batch (1–30)
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  capture="environment"
                  onChange={(e) => void handleFileUpload(e)}
                  className="hidden"
                />
              </label>
            </div>

            {cameraError && (
              <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                {cameraError}
              </p>
            )}
          </div>
        </div>

        {/* Live Camera Viewfinder with A4 4-Corner Fiducial Overlay */}
        {cameraActive && (
          <div className="overflow-hidden rounded-2xl border border-[#2563EB]/40 bg-slate-950 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-sm">
            <div className="relative mx-auto aspect-[3/4] max-h-[60dvh] w-full max-w-md overflow-hidden rounded-xl bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="h-full w-full object-cover"
              />
              {/* Corner guide overlay */}
              <svg
                viewBox="0 0 300 400"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <rect
                  x="18"
                  y="18"
                  width="264"
                  height="364"
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="1.5"
                  strokeDasharray="6 6"
                  opacity="0.7"
                />
                {/* 4 corner targets */}
                <path
                  d="M18,44 V18 H44 M256,18 H282 V44 M282,356 V382 H256 M44,382 H18 V356"
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-x-3 top-3 rounded-md bg-black/65 px-3 py-1.5 text-center text-[11px] font-medium text-white backdrop-blur-sm">
                Align all 4 black corner squares inside the green brackets
              </div>
            </div>

            <div className="mx-auto mt-3 flex max-w-md items-center justify-center gap-4">
              {torchSupported && (
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  className={`inline-flex min-h-[48px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
                    torchOn
                      ? "bg-[#F59E0B] text-slate-950"
                      : "bg-slate-800 text-white hover:bg-slate-700"
                  }`}
                >
                  <Flashlight className="h-4 w-4" />
                  {torchOn ? "Torch On" : "Torch"}
                </button>
              )}
              <button
                type="button"
                disabled={engineBusy}
                onClick={() => void handleCameraSnap()}
                aria-label="Capture and Check Sheet"
                className="inline-flex h-16 min-w-[64px] items-center justify-center gap-2 rounded-full border-4 border-emerald-200/80 bg-emerald-500 px-6 text-sm font-bold text-slate-950 shadow-lg transition active:scale-95 hover:bg-emerald-400 disabled:opacity-50"
              >
                {engineBusy ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <Camera className="h-6 w-6" />
                )}
                <span>{tOmr.snapGradeBtn}</span>
              </button>
            </div>
          </div>
        )}

        {/* Batch Queue Strip */}
        {queue.length > 0 && (
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] dark:text-white">
                <Layers className="h-3.5 w-3.5 text-[#2563EB]" />
                Scan Queue ({queue.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setQueue([]);
                  setActiveId(null);
                }}
                className="text-[11px] font-medium text-slate-500 hover:text-red-600 dark:text-slate-300"
              >
                Clear Queue
              </button>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {queue.map((item) => {
                const isSelected = item.id === activeId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveId(item.id)}
                    className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                      isSelected
                        ? "border-[#2563EB] bg-blue-50 text-[#0F172A] ring-1 ring-[#2563EB]/30 dark:bg-blue-500/20 dark:text-white"
                        : "border-[#E2E8F0] bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {item.status === "processing" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563EB]" />
                    ) : item.status === "saved" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : item.status === "error" ? (
                      <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
                    ) : (
                      <ScanLine className="h-3.5 w-3.5 text-slate-500" />
                    )}
                    <div>
                      <p className="font-semibold">
                        {item.rollNo ? `Roll ${item.rollNo}` : item.label}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-300">
                        {item.status === "saved"
                          ? `Saved • ${item.gradedSummary?.score ?? 0}/${item.gradedSummary?.maxScore ?? 0}`
                          : item.status === "scanned"
                          ? `Set ${item.setCode} • ${
                              item.result?.autoDetected ? "Auto QR/Corner" : "Manual Corner"
                            }`
                          : item.status}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Sheet Verification Workspace */}
        {activeItem && activeItem.result ? (
          <div className="space-y-4">
            {/* Mobile / Portrait Tablet Review Switcher (< xl) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E5E7F5] bg-white p-2.5 xl:hidden dark:border-[#2A305C] dark:bg-[#171B36]">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setReviewTab("overlay")}
                  className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition ${
                    reviewTab === "overlay"
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
                      : "bg-[#F5F7FF] text-slate-700 dark:bg-[#1E2346] dark:text-slate-200"
                  }`}
                >
                  {tOmr.overlayTab}
                </button>
                <button
                  type="button"
                  onClick={() => setReviewTab("corners")}
                  className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl px-3 text-xs font-semibold transition ${
                    reviewTab === "corners"
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
                      : "bg-[#F5F7FF] text-slate-700 dark:bg-[#1E2346] dark:text-slate-200"
                  }`}
                >
                  <Move className="h-3.5 w-3.5" />
                  {tOmr.cornersTab}
                </button>
                <button
                  type="button"
                  onClick={() => setReviewTab("answers")}
                  className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition ${
                    reviewTab === "answers"
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
                      : "bg-[#F5F7FF] text-slate-700 dark:bg-[#1E2346] dark:text-slate-200"
                  }`}
                >
                  {locale === "ml" ? "ഉത്തരങ്ങളുടെ പട്ടിക" : "Answers List"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Left: Interactive Graded Overlay OR 4-Corner Manual Adjust */}
            <div
              className={`${
                reviewTab === "answers" ? "hidden xl:block" : "block"
              } rounded-2xl border border-[#E5E7F5] bg-white p-4 dark:border-[#2A305C] dark:bg-[#171B36] xl:col-span-6`}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="hidden xl:inline-flex rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] p-1 dark:border-[#2A305C] dark:bg-[#131730]">
                  <button
                    type="button"
                    onClick={() => setReviewTab("overlay")}
                    className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold transition ${
                      reviewTab === "overlay"
                        ? "bg-white text-[#1E2240] shadow-xs dark:bg-[#1E2346] dark:text-white"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {tOmr.overlayTab}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewTab("corners")}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                      reviewTab === "corners"
                        ? "bg-white text-[#1E2240] shadow-xs dark:bg-[#1E2346] dark:text-white"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <Move className="h-3.5 w-3.5" />
                    {tOmr.cornersTab}
                  </button>
                </div>

                {activeItem.result.decodedQr ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                    <Check className="h-3 w-3" />
                    QR Verified • Set {activeItem.result.decodedQr.setCode}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    QR unread — verify Set A–D
                  </span>
                )}
              </div>

              {activeItem.result.quality.warningMessage && (
                <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{activeItem.result.quality.warningMessage}</span>
                </div>
              )}

              {reviewTab !== "corners" ? (
                <div>
                  <div className="relative mx-auto aspect-[1400/1980] w-full max-w-[520px] overflow-hidden rounded-lg border border-slate-300 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeItem.result.warpedDataUrl}
                      alt="Deskewed OMR Sheet"
                      className="h-full w-full object-fill select-none"
                    />
                    <svg
                      viewBox={`0 0 ${activeItem.result.layoutUsed.warpWidth} ${activeItem.result.layoutUsed.warpHeight}`}
                      className="absolute inset-0 h-full w-full"
                    >
                      {activeItem.result.layoutUsed.questions.map((row, idx) => {
                        const graded = activeItem.gradedSummary?.rowOverlays.find(
                          (o) => o.qIndex === idx
                        );
                        const scanRow = activeItem.result?.grade.responses[idx];
                        const chosen =
                          graded?.chosenDisplay ||
                          (scanRow?.chosen as OptionKey[] | null) ||
                          [];
                        const masterKey = graded?.masterKeyDisplay || [];
                        const rowStatus = graded?.status;

                        return (
                          <g key={row.questionNumber}>
                            {row.options.map((opt) => {
                              const label = opt.label as OptionKey;
                              const isChosen = chosen.includes(label);
                              const isMaster = masterKey.includes(label);

                              let strokeColor = "transparent";
                              let strokeWidth = 0;
                              if (isChosen) {
                                if (rowStatus === "correct") {
                                  strokeColor = "#10B981";
                                  strokeWidth = 5;
                                } else if (rowStatus === "wrong") {
                                  strokeColor = "#EF4444";
                                  strokeWidth = 5;
                                } else if (
                                  rowStatus === "multi" ||
                                  scanRow?.status === "MULTIPLE_MARK" ||
                                  scanRow?.status === "LOW_CONFIDENCE"
                                ) {
                                  strokeColor = "#F59E0B";
                                  strokeWidth = 5;
                                } else {
                                  strokeColor = "#2563EB";
                                  strokeWidth = 4;
                                }
                              }

                              return (
                                <g
                                  key={label}
                                  className="cursor-pointer"
                                  onClick={() => void handleToggleOverride(idx, label)}
                                >
                                  <circle
                                    cx={opt.cxPx}
                                    cy={opt.cyPx}
                                    r={opt.rPx + 4}
                                    fill="transparent"
                                    stroke={strokeColor}
                                    strokeWidth={strokeWidth}
                                  />
                                  {isMaster &&
                                    rowStatus !== "correct" &&
                                    rowStatus !== undefined && (
                                      <circle
                                        cx={opt.cxPx}
                                        cy={opt.cyPx}
                                        r={Math.max(4, opt.rPx * 0.36)}
                                        fill="#2563EB"
                                        opacity="0.9"
                                      />
                                    )}
                                </g>
                              );
                            })}
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-3 text-[11px] font-medium text-slate-600 dark:text-slate-200">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                      Correct
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                      Wrong
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" />
                      Master Key
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
                      Multi / Low Conf
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-200">
                    <span>
                      Drag the 4 handles (TL, TR, BR, BL) onto the outer black
                      squares:
                    </span>
                    {draggingCornerIdx !== null && (
                      <canvas
                        ref={loupeCanvasRef}
                        width={96}
                        height={96}
                        className="h-16 w-16 rounded-full border-2 border-[#F59E0B] shadow-md"
                      />
                    )}
                  </div>

                  <div
                    ref={cornerContainerRef}
                    onPointerMove={(e) => {
                      if (draggingCornerIdx !== null) {
                        updateCornerFromPointer(
                          draggingCornerIdx,
                          e.clientX,
                          e.clientY
                        );
                      }
                    }}
                    onPointerUp={() => setDraggingCornerIdx(null)}
                    className="relative mx-auto w-full max-w-[520px] touch-none overflow-hidden rounded-lg border border-slate-300 bg-slate-950"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      ref={sourceImgRef}
                      src={activeItem.result.sourcePreviewUrl}
                      alt="Original OMR Photo"
                      className="block w-full select-none"
                    />
                    {draftCorners && (
                      <>
                        <svg
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          className="pointer-events-none absolute inset-0 h-full w-full"
                        >
                          <polygon
                            points={draftCorners
                              .map((c) => `${c.x * 100},${c.y * 100}`)
                              .join(" ")}
                            fill="rgba(37, 99, 235, 0.12)"
                            stroke="#F59E0B"
                            strokeWidth="0.7"
                          />
                        </svg>
                        {draftCorners.map((c, idx) => (
                          <button
                            key={CORNER_LABELS[idx]}
                            type="button"
                            onPointerDown={(e) => {
                              e.currentTarget.setPointerCapture(e.pointerId);
                              setDraggingCornerIdx(idx);
                              drawMagnifierLoupe(c);
                            }}
                            style={{
                              left: `${c.x * 100}%`,
                              top: `${c.y * 100}%`,
                            }}
                            className="absolute -ml-5 -mt-5 flex h-10 w-10 touch-none cursor-grab items-center justify-center rounded-full border-2 border-white bg-[#2563EB]/90 text-[10px] font-bold text-white shadow-lg active:cursor-grabbing"
                          >
                            {CORNER_LABELS[idx]}
                          </button>
                        ))}
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={engineBusy}
                      onClick={() => void handleApplyManualWarp()}
                      className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {engineBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <RefreshCw className="h-4 w-4" />
                      )}
                      Apply Corner Warp &amp; Re-Read
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftCorners(activeItem.result?.corners || null)
                      }
                      className="inline-flex min-h-[46px] items-center gap-1 rounded-lg border border-[#E2E8F0] px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Right: Metadata, Duplicate Safeguard, Score Breakdown, & 1-Tap Override Grid */}
            <div
              className={`${
                reviewTab === "answers" ? "block" : "hidden xl:block"
              } space-y-4 xl:col-span-6`}
            >
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                    Candidate Verification &amp; Score
                  </h2>
                  {!activeItem.result.grade.rollConfident && (
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                      Verify Roll No
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      Roll Number *
                    </label>
                    <input
                      type="text"
                      value={activeItem.rollNo}
                      onChange={(e) => handleRollNoChange(e.target.value)}
                      placeholder="e.g., 04219"
                      className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-bold uppercase text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      Student Name
                    </label>
                    <input
                      type="text"
                      value={activeItem.studentName}
                      onChange={(e) =>
                        setQueue((prev) =>
                          prev.map((q) =>
                            q.id === activeItem.id
                              ? { ...q, studentName: e.target.value }
                              : q
                          )
                        )
                      }
                      placeholder="Enter student name"
                      className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      Parent Phone (WhatsApp Scorecard)
                    </label>
                    <input
                      type="tel"
                      value={activeItem.phone}
                      onChange={(e) =>
                        setQueue((prev) =>
                          prev.map((q) =>
                            q.id === activeItem.id
                              ? { ...q, phone: e.target.value }
                              : q
                          )
                        )
                      }
                      placeholder="10-digit mobile"
                      className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      Question Set Code
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(["A", "B", "C", "D"] as OmrSetCode[]).map((code) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() =>
                            void handleChangeSetOrMode(
                              code,
                              activeItem.paperOrderMode
                            )
                          }
                          className={`min-h-[44px] rounded-lg border text-xs font-bold transition ${
                            activeItem.setCode === code
                              ? "border-[#2563EB] bg-[#2563EB] text-white"
                              : "border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          }`}
                        >
                          Set {code}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Order mode switch (Shuffled 4-Set vs Master Unshuffled) */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/70">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-200">
                    Key Mapping Mode:
                  </span>
                  <div className="inline-flex rounded-md border border-[#E2E8F0] bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() =>
                        void handleChangeSetOrMode(
                          activeItem.setCode,
                          "shuffled_set"
                        )
                      }
                      className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                        activeItem.paperOrderMode === "shuffled_set"
                          ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      Shuffled Set A–D
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleChangeSetOrMode(
                          activeItem.setCode,
                          "canonical"
                        )
                      }
                      className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                        activeItem.paperOrderMode === "canonical"
                          ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      Master Unshuffled
                    </button>
                  </div>
                </div>

                {/* Live Score Summary */}
                {activeItem.gradedSummary && (
                  <div className="mt-4 grid grid-cols-4 gap-2">
                    <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-2.5 text-center dark:border-blue-500/30 dark:bg-blue-500/15">
                      <p className="text-[10px] font-medium text-blue-700 dark:text-blue-200">
                        Score
                      </p>
                      <p className="text-base font-bold text-[#0F172A] dark:text-white">
                        {activeItem.gradedSummary.score}/
                        {activeItem.gradedSummary.maxScore}
                      </p>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-center dark:border-emerald-500/30 dark:bg-emerald-500/15">
                      <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-200">
                        Correct
                      </p>
                      <p className="text-base font-bold text-emerald-700 dark:text-emerald-300">
                        {activeItem.gradedSummary.correctCount}
                      </p>
                    </div>
                    <div className="rounded-lg border border-red-200 bg-red-50/70 p-2.5 text-center dark:border-red-500/30 dark:bg-red-500/15">
                      <p className="text-[10px] font-medium text-red-700 dark:text-red-200">
                        Wrong
                      </p>
                      <p className="text-base font-bold text-red-700 dark:text-red-300">
                        {activeItem.gradedSummary.wrongCount}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-center dark:border-slate-700 dark:bg-slate-800">
                      <p className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
                        Blank
                      </p>
                      <p className="text-base font-bold text-slate-800 dark:text-white">
                        {activeItem.gradedSummary.skippedCount}
                      </p>
                    </div>
                  </div>
                )}

                {/* Duplicate Roll No Safeguard */}
                {duplicatePrompt && (
                  <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-100">
                    <p className="font-semibold">{duplicatePrompt.message}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={savingBusy}
                        onClick={() => void handleSaveSheet(true)}
                        className="min-h-[40px] rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                      >
                        Confirm Overwrite
                      </button>
                      <button
                        type="button"
                        onClick={() => setDuplicatePrompt(null)}
                        className="min-h-[40px] rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900"
                      >
                        Edit Roll No
                      </button>
                    </div>
                  </div>
                )}

                {/* Save Action */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingBusy || gradingBusy || !selectedPaper}
                    onClick={() => void handleSaveSheet(false)}
                    className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                  >
                    {savingBusy || gradingBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    {activeItem.status === "saved"
                      ? "Update Saved Result"
                      : "Save & Scan Next"}
                  </button>

                  {activeItem.gradedSummary?.whatsAppParentUrlEn && (
                    <a
                      href={
                        locale === "ml"
                          ? activeItem.gradedSummary.whatsAppParentUrlMl
                          : activeItem.gradedSummary.whatsAppParentUrlEn
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[48px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200"
                    >
                      <MessageCircle className="h-4 w-4" />
                      WhatsApp Parent
                    </a>
                  )}
                </div>
              </div>

              {/* 1-Tap Question Override Grid */}
              {activeItem.gradedSummary && (
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="text-xs font-bold text-[#0F172A] dark:text-white">
                      1-Tap Answer Override ({activeItem.gradedSummary.rowOverlays.length}{" "}
                      Items)
                    </h3>
                    <span className="text-[11px] text-slate-500 dark:text-slate-300">
                      Tap any bubble to override scan
                    </span>
                  </div>

                  <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
                    {activeItem.gradedSummary.rowOverlays.map((row) => {
                      const badgeCls =
                        row.status === "correct"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200"
                          : row.status === "wrong"
                          ? "bg-red-100 text-red-800 dark:bg-red-500/25 dark:text-red-200"
                          : row.status === "multi"
                          ? "bg-amber-100 text-amber-900 dark:bg-amber-500/25 dark:text-amber-200"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300";

                      return (
                        <div
                          key={row.qIndex}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 dark:border-slate-800"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex h-6 min-w-[34px] items-center justify-center rounded px-1.5 text-[11px] font-bold ${badgeCls}`}
                            >
                              Q{row.questionNumber}
                            </span>
                            <span className="text-[11px] text-slate-600 dark:text-slate-200">
                              Key:{" "}
                              <strong className="text-[#2563EB] dark:text-sky-300">
                                {row.masterKeyDisplay.join(",")}
                              </strong>
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            {OPTION_KEYS.map((opt) => {
                              const active = row.chosenDisplay.includes(opt);
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() =>
                                    void handleToggleOverride(row.qIndex, opt)
                                  }
                                  className={`h-8 w-8 rounded-md text-xs font-bold transition ${
                                    active
                                      ? row.status === "correct"
                                        ? "bg-emerald-600 text-white"
                                        : row.status === "wrong"
                                        ? "bg-red-600 text-white"
                                        : "bg-[#F59E0B] text-slate-950"
                                      : "border border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                  }`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() =>
                                void handleToggleOverride(row.qIndex, "BLANK")
                              }
                              className="h-8 rounded-md border border-[#E2E8F0] px-2 text-[10px] font-semibold text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                              title="Clear bubble"
                            >
                              Blank
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            </div>
          </div>
        ) : activeItem && activeItem.status === "error" ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-xs text-red-900 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-200">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-bold">Could not scan {activeItem.label}</p>
                <p className="mt-1">{activeItem.errorMessage}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setQueue((prev) => prev.filter((q) => q.id !== activeItem.id))
                }
                className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
            <ScanLine className="mx-auto h-9 w-9 text-[#2563EB]" />
            <h2 className="mt-3 text-sm font-bold text-[#0F172A] dark:text-white">
              Ready for ₹0 Instant OMR Grading
            </h2>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-200">
              Tap <strong>Live Camera Snap</strong> or upload 1–30 filled OMR
              photos. Perspective deskewing, QR Set detection, Roll Number OCR,
              and bubble fill analysis run 100% inside your browser.
            </p>
          </div>
        )}

        {/* Session & Live Cohort Ranklist Table */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Combined Rank List ({submissions.length})
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-300">
                Includes Online Quiz + OMR Camera Scanned sheets •{" "}
                {syncSource === "firestore" ? "Firestore Live" : "Local Sync"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={submissions.length === 0}
                onClick={handleExportSessionCsv}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV (Safe BOM)
              </button>
              {selectedPaper && (
                <Link
                  href={`/results/${encodeURIComponent(selectedPaper.id)}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Forensics
                </Link>
              )}
            </div>
          </div>

          {submissions.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-300">
              No submissions recorded for this paper yet. Scan an OMR sheet above
              to grade and add it to the rank list.
            </p>
          ) : (
            <>
              {/* Mobile Stacked OMR Ranklist Cards (< md) */}
              <div className="divide-y divide-[#E5E7F5] md:hidden dark:divide-[#2A305C]">
                {submissions.slice(0, 50).map((sub, idx) => (
                  <div key={`m-${sub.id}`} className="flex items-center justify-between gap-3 py-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-[#1E2240] dark:text-white truncate">
                        #{idx + 1} • {sub.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {sub.rollNo || sub.registerNumber} •{" "}
                        {sub.source === "OMR_SCAN" ? "OMR" : "Online"}
                        {sub.setCode ? ` Set ${sub.setCode}` : ""} •{" "}
                        <strong className="text-indigo-700 dark:text-indigo-300">
                          {sub.score}/{sub.maxScore}
                        </strong>
                      </p>
                    </div>
                    <a
                      href={buildRowWhatsAppUrl(sub)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Share
                    </a>
                  </div>
                ))}
              </div>

              {/* Desktop / Tablet Table (md+) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-slate-500 dark:border-slate-800 dark:text-slate-200">
                      <th className="py-2 pr-3 font-semibold">Rank</th>
                      <th className="py-2 pr-3 font-semibold">Roll No</th>
                      <th className="py-2 pr-3 font-semibold">Student</th>
                      <th className="py-2 pr-3 font-semibold">Source / Set</th>
                      <th className="py-2 pr-3 font-semibold">Score</th>
                      <th className="py-2 pr-3 font-semibold">C / W / B</th>
                      <th className="py-2 text-right font-semibold">Parent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                    {submissions.slice(0, 50).map((sub, idx) => (
                      <tr key={sub.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3 font-bold text-[#0F172A] dark:text-white">
                          #{idx + 1}
                        </td>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-slate-700 dark:text-slate-200">
                          {sub.rollNo || sub.registerNumber}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-[#0F172A] dark:text-white">
                          {sub.name}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold ${
                              sub.source === "OMR_SCAN"
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200"
                                : "bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-200"
                            }`}
                          >
                            {sub.source === "OMR_SCAN" ? "OMR" : "Online"}
                            {sub.setCode ? ` • Set ${sub.setCode}` : ""}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-bold text-[#2563EB] dark:text-sky-300">
                          {sub.score} / {sub.maxScore}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                          <span className="text-emerald-600 dark:text-emerald-300">
                            {sub.correctCount}
                          </span>{" "}
                          /{" "}
                          <span className="text-red-600 dark:text-red-300">
                            {sub.wrongCount}
                          </span>{" "}
                          / {sub.skippedCount}
                        </td>
                        <td className="py-2.5 text-right">
                          <a
                            href={buildRowWhatsAppUrl(sub)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200"
                          >
                            <MessageCircle className="h-3 w-3" />
                            Share
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function OmrScanPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-medium text-slate-500">
          Loading OMR Scanner...
        </div>
      }
    >
      <OmrScannerContent />
    </Suspense>
  );
}
