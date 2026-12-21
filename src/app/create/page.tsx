"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { CornerPoints } from "scanic";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Crop,
  Eye,
  FilePlus2,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  ScanLine,
  Trash2,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import CornerEditorModal from "@/components/CornerEditorModal";
import {
  captureVideoToScanicDocument,
  compressForVisionFallback,
  extractManualCornersAndEnhance,
  extractTextFromScannedImages,
  getOcrLanguages,
  isImageFile,
  isOcrTextGarbled,
  scanAndEnhanceDocumentFile,
} from "@/lib/camscanner";
import {
  EXAM_CATEGORIES,
  ExamCategoryId,
  getCategoryById,
  getExamPresetById,
} from "@/lib/exam-presets";
import { syncPaperToFirestore } from "@/lib/firestore-service";
import {
  DEFAULT_INSTITUTE,
  DEFAULT_SAMPLE_PAPER,
  SAMPLE_SCERT_SSLC_ML_PAPER,
} from "@/lib/sample-data";
import { buildShareableQuizUrl, buildWhatsAppShareUrl } from "@/lib/share";
import {
  getSubscriptionDisplayState,
  isSubscriptionActive,
} from "@/lib/subscription";
import { getTrialStatus, markTrialPaperGenerated } from "@/lib/trial";
import {
  getActiveInstitute,
  getBranding,
  getOrCreateInstituteId,
  saveActivePaper,
} from "@/lib/storage";
import {
  ExamLanguage,
  Institute,
  Paper,
  QuestionItem,
  QuestionType,
} from "@/types/schema";

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function getSpeechLocaleForLanguage(lang: ExamLanguage): string {
  if (lang === "English") return "en-IN";
  if (lang === "Tamil") return "ta-IN";
  return "ml-IN"; // Malayalam & Bilingual
}

const QUESTION_COUNTS = [5, 10, 25, 50, 100] as const;

const FORMAT_OPTIONS: Array<{
  id: QuestionType;
  label: string;
  hint: string;
  defaultMark: number;
}> = [
  {
    id: "mcq",
    label: "MCQ (Objective)",
    hint: "4 options (A-D)",
    defaultMark: 1,
  },
  {
    id: "fill_blank",
    label: "Fill in the Blanks",
    hint: "Sentence + blank",
    defaultMark: 1,
  },
  {
    id: "short",
    label: "Short Answer",
    hint: "Default 2 marks",
    defaultMark: 2,
  },
  {
    id: "essay",
    label: "Long Answer / Essay",
    hint: "Default 5 marks",
    defaultMark: 5,
  },
];

function formatQuestionTypeLabel(qType?: QuestionType): string {
  if (qType === "fill_blank") return "Fill in the Blank";
  if (qType === "short") return "Short Answer";
  if (qType === "essay") return "Long / Essay";
  return "MCQ";
}

const SAMPLE_PROMPTS = [
  {
    label: "കേരള നവോത്ഥാനം (PSC)",
    language: "Malayalam" as ExamLanguage,
    categoryId: "kerala-psc" as ExamCategoryId,
    courseId: "psc-ldc",
    text: "കേരള നവോത്ഥാന നായകർ: ശ്രീനാരായണ ഗുരു (അരുവിപ്പുറം ശിവപ്രതിഷ്ഠ 1888, എസ്.എൻ.ഡി.പി യോഗം 1903), അയ്യങ്കാളി (വില്ലുവണ്ടി സമരം 1893, സാധുജന പരിപാലന സംഘം 1907, കല്ലുമാല സമരം 1915), ചട്ടമ്പി സ്വാമികൾ, വൈകുണ്ഠ സ്വാമികൾ, വാഗ്ഭടാനന്ദൻ, സഹോദരൻ അയ്യപ്പൻ.",
  },
  {
    label: "SCERT SSLC Science",
    language: "Malayalam" as ExamLanguage,
    categoryId: "school-tuition" as ExamCategoryId,
    courseId: "scert-sslc",
    text: "പ്രകാശസംശ്ലേഷണം (Photosynthesis - Light Reaction in Grana, Dark Reaction / Calvin Cycle in Stroma), ഹരിതഗൃഹ പ്രഭാവം (Greenhouse Effect), ഓമിന്റെ നിയമം (Ohm's Law V = IR), മനുഷ്യശരീരത്തിലെ അന്തഃസ്രാവി ഗ്രന്ഥികൾ (Pituitary, Thyroid).",
  },
  {
    label: "CBSE Class 10 Science",
    language: "English" as ExamLanguage,
    categoryId: "cbse-icse" as ExamCategoryId,
    courseId: "cbse-secondary",
    text: "Chemical Reactions and Equations (Balanced equations, Oxidation & Reduction), Ohm's Law & Series/Parallel Resistors, Photosynthesis & Cellular Respiration in Mitochondria, Human Eye & Refraction through Prism.",
  },
  {
    label: "NEET / JEE Physics & Chem",
    language: "English" as ExamLanguage,
    categoryId: "entrance" as ExamCategoryId,
    courseId: "ent-neet",
    text: "Uniformly accelerated motion (nth second displacement), Cis-trans geometrical isomerism in But-2-ene, Photosystem I & II in Thylakoid membrane, First Law of Thermodynamics.",
  },
  {
    label: "SSC / RRB Polity & Science",
    language: "English" as ExamLanguage,
    categoryId: "national-exams" as ExamCategoryId,
    courseId: "cg-ssc",
    text: "Indian Constitution Amendments (42nd, 44th, 61st, 86th), RBI Monetary Policy tools (Repo, Reverse Repo, SDF, SLR), Speed-Distance-Time train problems, Common chemical compounds (Washing Soda, Baking Soda).",
  },
  {
    label: "TNPSC Unit 8 & திருக்குறள்",
    language: "Tamil" as ExamLanguage,
    categoryId: "tamil-nadu" as ExamCategoryId,
    courseId: "tn-tnpsc",
    text: "திருக்குறள் (அறத்துப்பால், பொருட்பால், இன்பத்துப்பால் - 133 அதிகாரங்கள்), தமிழ்நாட்டில் சுயமரியாதை இயக்கம் (தந்தை பெரியார் 1925), இந்திய அரசியலமைப்பு பிரிவு 17 தீண்டாமை ஒழிப்பு, சமச்சீர் கல்வி அறிவியல்.",
  },
];

export default function CreatePage() {
  const [inputMode, setInputMode] = useState<"image" | "text">("image");
  const [paperTitle, setPaperTitle] = useState("");
  const [rawText, setRawText] = useState("");
  const [sourceFiles, setSourceFiles] = useState<File[]>([]);
  const [originalSourceFiles, setOriginalSourceFiles] = useState<File[]>([]);
  const [detectedCornersList, setDetectedCornersList] = useState<
    Array<CornerPoints | null>
  >([]);
  const [filePreviews, setFilePreviews] = useState<Array<string | null>>([]);
  const [compressingFiles, setCompressingFiles] = useState(false);
  const [editingCornerIndex, setEditingCornerIndex] = useState<number | null>(
    null
  );
  const [applyingCorners, setApplyingCorners] = useState(false);
  const [smartReading, setSmartReading] = useState(false);

  const [language, setLanguage] = useState<ExamLanguage>("Malayalam");
  const [categoryId, setCategoryId] = useState<ExamCategoryId>("kerala-psc");
  const [courseId, setCourseId] = useState<string>("psc-ldc");
  const [count, setCount] = useState<number>(5);
  const [selectedFormats, setSelectedFormats] = useState<QuestionType[]>([
    "mcq",
  ]);
  const [marksPerType, setMarksPerType] = useState<Record<QuestionType, number>>({
    mcq: 1,
    fill_blank: 1,
    short: 2,
    essay: 5,
  });
  const [customTotalMarks, setCustomTotalMarks] = useState<string>("");

  const activeCategory = getCategoryById(categoryId);
  const activePreset = getExamPresetById(courseId);

  const applyPresetSelection = (nextCourseId: string) => {
    const preset = getExamPresetById(nextCourseId);
    setCourseId(preset.id);
    setSelectedFormats(preset.defaultFormats);
    setMarksPerType((prev) => ({
      ...prev,
      mcq: preset.positiveMark || 1,
    }));
    setCustomTotalMarks("");
  };

  const toggleFormat = (fmt: QuestionType) => {
    setSelectedFormats((prev) => {
      if (prev.includes(fmt)) {
        if (prev.length === 1) return prev; // Keep at least one format active
        return prev.filter((item) => item !== fmt);
      }
      return [...prev, fmt];
    });
  };

  const estimatedTotalMarks = Number(
    Array.from({ length: count }, (_, idx) => {
      const fmt = selectedFormats[idx % selectedFormats.length] || "mcq";
      return marksPerType[fmt] || 1;
    })
      .reduce((acc, m) => acc + m, 0)
      .toFixed(2)
  );
  const parsedCustomTotal = Number(customTotalMarks);
  const effectiveTotalMarks =
    customTotalMarks.trim() && !Number.isNaN(parsedCustomTotal) && parsedCustomTotal > 0
      ? parsedCustomTotal
      : estimatedTotalMarks;

  const [loading, setLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState("");
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatusLabel, setOcrStatusLabel] = useState("");
  const [ocrHint, setOcrHint] = useState("");
  const [error, setError] = useState("");
  const [canRegenerate, setCanRegenerate] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [generatedPaper, setGeneratedPaper] = useState<Paper | null>(null);
  const [activeInstitute, setActiveInstitute] =
    useState<Institute>(DEFAULT_INSTITUTE);
  const [nowDate, setNowDate] = useState<Date | null>(null);

  // Camera / Document Scanner & Multi-page input refs
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const addMoreInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlsRef = useRef<string[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraReady, setCameraReady] = useState(false);

  // Voice Dictation (Web Speech API) state
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState("");

  useEffect(() => {
    const sync = () => {
      setActiveInstitute(getActiveInstitute());
      setNowDate(new Date());
      setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
    };
    const raf = requestAnimationFrame(sync);
    window.addEventListener("parikshapro-institutes-updated", sync);
    window.addEventListener("parikshapro-branding-updated", sync);
    window.addEventListener("parikshapro-trial-updated", sync);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-institutes-updated", sync);
      window.removeEventListener("parikshapro-branding-updated", sync);
      window.removeEventListener("parikshapro-trial-updated", sync);
    };
  }, []);

  const stopCameraTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const stopVoiceDictation = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimText("");
  }, []);

  // Cleanup camera, preview URLs & speech recognition on unmount
  useEffect(() => {
    const urlsRef = previewUrlsRef;
    return () => {
      stopCameraTracks();
      stopVoiceDictation();
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current = [];
    };
  }, [stopCameraTracks, stopVoiceDictation]);

  // Keep SpeechRecognition language synced if user changes Output Language
  useEffect(() => {
    if (isListening && recognitionRef.current) {
      stopVoiceDictation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  const subCheck = isSubscriptionActive(activeInstitute.subscription, nowDate);
  const subState = getSubscriptionDisplayState(
    activeInstitute.subscription,
    nowDate
  );
  const trialStatus = getTrialStatus(activeInstitute, nowDate);

  const runOcrForFiles = async (
    filesToScan: File[],
    replaceExisting = false
  ) => {
    const imageTargets = filesToScan.filter((f) => isImageFile(f));
    if (imageTargets.length === 0) {
      setOcrHint(
        "PDF uploaded. Please paste or type key points in the text box below (browser OCR supports JPG/PNG images)."
      );
      return;
    }

    setOcrRunning(true);
    setOcrHint("");
    setOcrProgress(5);
    setOcrStatusLabel("Starting scanner...");

    try {
      const langs = getOcrLanguages(language, categoryId);
      const extracted = await extractTextFromScannedImages(
        imageTargets,
        langs,
        ({ percent, label }) => {
          setOcrProgress(percent);
          setOcrStatusLabel(label);
        }
      );

      if (!extracted.trim() || isOcrTextGarbled(extracted)) {
        setOcrHint(
          extracted.trim()
            ? "Text may contain broken curves — tap AI Smart Read for instant cloud OCR, or generate directly (compact ~120KB scan attaches automatically)."
            : "Could not detect clear printed text offline. Tap AI Smart Read or Adjust Corners."
        );
      }

      if (!extracted.trim()) {
        return;
      }

      setRawText((prev) => {
        if (replaceExisting || !prev.trim()) {
          return extracted;
        }
        return `${prev.trimEnd()}\n\n${extracted}`;
      });
    } catch {
      setOcrHint(
        "Browser OCR could not read this page cleanly. Tap AI Smart Read or type notes below."
      );
    } finally {
      setOcrRunning(false);
    }
  };

  const handleAiSmartRead = async () => {
    const imageTargets = sourceFiles.filter((f) => isImageFile(f));
    if (imageTargets.length === 0) return;

    setError("");
    setOcrHint("");
    setSmartReading(true);
    try {
      const compactFiles = await Promise.all(
        imageTargets.map((file) => compressForVisionFallback(file))
      );
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "ocr",
          language,
          courseId: activePreset.id,
          files: compactFiles,
        }),
      });
      const rawBody = await res.text();
      let parsed: { extractedText?: string; message?: string; error?: string } =
        {};
      if (rawBody) {
        try {
          parsed = JSON.parse(rawBody) as typeof parsed;
        } catch {
          throw new Error("Server busy — tap AI Smart Read again");
        }
      }
      if (!res.ok || !parsed.extractedText?.trim()) {
        throw new Error(
          parsed.message || parsed.error || "Could not read page via AI Smart Read."
        );
      }
      setRawText(parsed.extractedText.trim());
      setOcrHint("");
    } catch (err) {
      setOcrHint(
        err instanceof Error
          ? err.message
          : "AI Smart Read unavailable right now."
      );
    } finally {
      setSmartReading(false);
    }
  };

  const appendProcessedFiles = (
    processedFiles: File[],
    originals: File[],
    corners: Array<CornerPoints | null>
  ) => {
    const newPreviews: Array<string | null> = processedFiles.map((file) => {
      if (isImageFile(file)) {
        const url = URL.createObjectURL(file);
        previewUrlsRef.current.push(url);
        return url;
      }
      return null;
    });

    setSourceFiles((prev) => [...prev, ...processedFiles]);
    setOriginalSourceFiles((prev) => [...prev, ...originals]);
    setDetectedCornersList((prev) => [...prev, ...corners]);
    setFilePreviews((prev) => [...prev, ...newPreviews]);
  };

  const handleFilesPick = async (
    incoming: FileList | File[] | null | undefined
  ) => {
    setError("");
    setOcrHint("");
    if (!incoming || incoming.length === 0) return;

    const list = Array.from(incoming);
    const rawAcceptedFiles: File[] = [];
    const rejectedMessages: string[] = [];

    for (const file of list) {
      const isValidType =
        isImageFile(file) || file.type === "application/pdf";
      if (!isValidType) {
        rejectedMessages.push(
          `"${file.name}" is not a supported image or PDF file.`
        );
        continue;
      }
      if (file.size > 25 * 1024 * 1024) {
        rejectedMessages.push(`"${file.name}" exceeds the 25 MB limit.`);
        continue;
      }
      rawAcceptedFiles.push(file);
    }

    if (rejectedMessages.length > 0) {
      setError(rejectedMessages[0]);
    }

    if (rawAcceptedFiles.length === 0) return;

    setCompressingFiles(true);
    let processedFiles: File[] = [];
    try {
      const results = await Promise.all(
        rawAcceptedFiles.map((file) => scanAndEnhanceDocumentFile(file))
      );
      processedFiles = results.map((r) => r.scannedFile);
      const corners = results.map((r) => r.detectedCorners);
      appendProcessedFiles(processedFiles, rawAcceptedFiles, corners);
    } finally {
      setCompressingFiles(false);
    }

    if (processedFiles.length > 0) {
      await runOcrForFiles(processedFiles, false);
    }
  };

  const handleApplyManualCorners = useCallback(
    async (corners: CornerPoints) => {
      if (editingCornerIndex === null) return;
      const idx = editingCornerIndex;
      const originalFile = originalSourceFiles[idx];
      if (!originalFile) {
        setEditingCornerIndex(null);
        return;
      }

      setApplyingCorners(true);
      try {
        const updatedScan = await extractManualCornersAndEnhance(
          originalFile,
          corners
        );
        const oldUrl = filePreviews[idx];
        if (oldUrl) {
          URL.revokeObjectURL(oldUrl);
          previewUrlsRef.current = previewUrlsRef.current.filter(
            (u) => u !== oldUrl
          );
        }
        const nextUrl = URL.createObjectURL(updatedScan);
        previewUrlsRef.current.push(nextUrl);

        const updatedSourceList = sourceFiles.map((f, i) =>
          i === idx ? updatedScan : f
        );
        setSourceFiles(updatedSourceList);
        setDetectedCornersList((prev) =>
          prev.map((c, i) => (i === idx ? corners : c))
        );
        setFilePreviews((prev) => prev.map((u, i) => (i === idx ? nextUrl : u)));
        setEditingCornerIndex(null);

        await runOcrForFiles(updatedSourceList, true);
      } finally {
        setApplyingCorners(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editingCornerIndex, originalSourceFiles, filePreviews, sourceFiles, language, categoryId]
  );

  const removeSourceFile = (index: number) => {
    const targetUrl = filePreviews[index];
    if (targetUrl) {
      URL.revokeObjectURL(targetUrl);
      previewUrlsRef.current = previewUrlsRef.current.filter(
        (u) => u !== targetUrl
      );
    }
    setSourceFiles((prev) => prev.filter((_, i) => i !== index));
    setOriginalSourceFiles((prev) => prev.filter((_, i) => i !== index));
    setDetectedCornersList((prev) => prev.filter((_, i) => i !== index));
    setFilePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const clearAllFiles = () => {
    filePreviews.forEach((url) => {
      if (url) URL.revokeObjectURL(url);
    });
    previewUrlsRef.current = [];
    setSourceFiles([]);
    setOriginalSourceFiles([]);
    setDetectedCornersList([]);
    setFilePreviews([]);
    setOcrHint("");
  };

  const openScanner = async () => {
    setError("");
    setCameraError("");

    const isMobileTouch =
      typeof window !== "undefined" &&
      navigator.maxTouchPoints > 0 &&
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    if (isMobileTouch || !navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }

    setCameraModalOpen(true);
    setCameraReady(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
        setCameraReady(true);
      }
    } catch {
      setCameraError(
        "Could not access webcam. Allow camera permission or use Browse / Mobile Camera below."
      );
    }
  };

  const closeCameraModal = () => {
    stopCameraTracks();
    setCameraModalOpen(false);
    setCameraError("");
  };

  const captureCameraPage = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    setCompressingFiles(true);
    let scannedResult: Awaited<
      ReturnType<typeof captureVideoToScanicDocument>
    > = null;
    try {
      scannedResult = await captureVideoToScanicDocument(
        video,
        `scanned-page-${Date.now()}.jpg`
      );
      if (scannedResult) {
        appendProcessedFiles(
          [scannedResult.scannedFile],
          [scannedResult.originalFile],
          [scannedResult.detectedCorners]
        );
      }
    } finally {
      setCompressingFiles(false);
      closeCameraModal();
    }

    if (scannedResult) {
      await runOcrForFiles([scannedResult.scannedFile], false);
    }
  };

  const toggleVoiceDictation = () => {
    if (isListening) {
      stopVoiceDictation();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = getSpeechLocaleForLanguage(language);

    recognition.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || "";
        if (res.isFinal) {
          finalChunk += transcript;
        } else {
          interimChunk += transcript;
        }
      }

      if (finalChunk.trim()) {
        setRawText((prev) => {
          const trimmedPrev = prev.trimEnd();
          const trimmedChunk = finalChunk.trim();
          return trimmedPrev ? `${trimmedPrev} ${trimmedChunk}` : trimmedChunk;
        });
      }
      setInterimText(interimChunk.trim());
    };

    recognition.onerror = () => {
      stopVoiceDictation();
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimText("");
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      stopVoiceDictation();
    }
  };

  const handleLoadSamplePaper = (kind?: "scert" | "psc") => {
    setError("");
    setCanRegenerate(false);
    setRateLimited(false);

    const chosenKind =
      kind ?? (categoryId === "kerala-psc" ? "psc" : "scert");
    const template =
      chosenKind === "psc" ? DEFAULT_SAMPLE_PAPER : SAMPLE_SCERT_SSLC_ML_PAPER;

    const loadedPaper: Paper = {
      ...template,
      id: `sample-${chosenKind}-${Date.now()}`,
      instituteId: activeInstitute.id || getOrCreateInstituteId(),
      createdAt: new Date().toISOString(),
      questions: template.questions.map((q) => ({
        ...q,
        options: { ...q.options },
      })),
    };

    saveActivePaper(loadedPaper);
    void syncPaperToFirestore(loadedPaper, getBranding());
    setGeneratedPaper(loadedPaper);
  };

  const runGeneration = async () => {
    setError("");
    setCanRegenerate(false);
    setRateLimited(false);

    if (ocrRunning) {
      setError("Please wait a moment while text scanning completes.");
      return;
    }

    const scannedImages = sourceFiles.filter((file) => isImageFile(file));
    const shouldAttachCompactScan =
      scannedImages.length > 0 &&
      (!rawText.trim() || isOcrTextGarbled(rawText));

    if (!rawText.trim() && !shouldAttachCompactScan) {
      setError(
        inputMode === "image"
          ? "Please scan/upload a textbook photo to extract text, or type study notes below."
          : "Please paste Malayalam or English syllabus text/topics (or click a sample topic above)."
      );
      return;
    }

    setLoading(true);
    setLoadingStatus(
      shouldAttachCompactScan ? "Reading page..." : "Generating questions..."
    );

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 30000);

    try {
      const attachedFiles = shouldAttachCompactScan
        ? await Promise.all(
            scannedImages.map((file) => compressForVisionFallback(file))
          )
        : [];

      if (shouldAttachCompactScan) {
        setLoadingStatus("Generating questions...");
      }

      const requestBody = {
        language,
        pattern: activePreset.categoryLabel,
        courseId: activePreset.id,
        instituteId: activeInstitute.id || getOrCreateInstituteId(),
        email: activeInstitute.email || "",
        subscription: {
          ...activeInstitute.subscription,
          trialStartedAt: trialStatus.trialStartedAt,
          trialPapersUsed: trialStatus.papersUsed,
        },
        count,
        formats: selectedFormats,
        marksPerType,
        ...(customTotalMarks.trim() &&
        !Number.isNaN(parsedCustomTotal) &&
        parsedCustomTotal > 0
          ? { totalMarks: parsedCustomTotal }
          : {}),
        text: rawText.trim(),
        ...(attachedFiles.length > 0 ? { files: attachedFiles } : {}),
      };

      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      const rawResponseText = await res.text();
      let data: {
        questions?: QuestionItem[];
        totalMarks?: number;
        usedFallback?: boolean;
        rateLimited?: boolean;
        message?: string;
        error?: string;
      } = {};

      if (rawResponseText) {
        try {
          data = JSON.parse(rawResponseText) as typeof data;
        } catch {
          if (res.status === 413) {
            setError(
              "Upload size exceeded server limit. Please try fewer pages or smaller PDF files."
            );
            return;
          }
          setCanRegenerate(true);
          setError("Server busy — tap to regenerate");
          return;
        }
      }

      if (!res.ok) {
        if (res.status === 413) {
          setError(
            "Upload size exceeded server limit. Please try fewer pages or smaller PDF files."
          );
          return;
        }
        if (res.status === 429 || data.rateLimited) {
          setRateLimited(true);
          setCanRegenerate(false);
          setError(
            data.message ||
              "Daily free demo limit reached. Try the instant Sample Paper below or contact +91 9744311855 for unlimited access."
          );
          return;
        }
        if (res.status === 403 && data.error === "TRIAL_EXPIRED") {
          setError(
            data.message ||
              "Your 3-day free trial or paper limit has ended. Please upgrade to continue."
          );
          return;
        }
        if (res.status === 400 && data.error) {
          setError(data.error);
          return;
        }
        setCanRegenerate(true);
        setError("Server busy — tap to regenerate");
        return;
      }

      const questions = (data.questions || []) as QuestionItem[];
      if (questions.length === 0) {
        setCanRegenerate(true);
        setError("Server busy — tap to regenerate");
        return;
      }
      const computedMaxMarks =
        typeof data.totalMarks === "number" && data.totalMarks > 0
          ? Number(data.totalMarks.toFixed(2))
          : Number(
              questions.reduce((sum, q) => sum + (q.marks || 1), 0).toFixed(2)
            );
      const autoTitle =
        paperTitle.trim() ||
        `${activePreset.name} — ${language} (${questions.length} Qs)`;

      const filesSummary =
        sourceFiles.length === 1
          ? sourceFiles[0].name
          : sourceFiles.length > 1
          ? `${sourceFiles.length} pages (${sourceFiles[0].name} +${
              sourceFiles.length - 1
            } more)`
          : "";

      const newPaper: Paper = {
        id: `paper-${Date.now()}`,
        instituteId: activeInstitute.id || getOrCreateInstituteId(),
        title: autoTitle,
        maxMarks: computedMaxMarks,
        language,
        pattern: activePreset.categoryLabel,
        courseId: activePreset.id,
        courseName: activePreset.name,
        questionFormats: selectedFormats,
        isPublished: true,
        markingScheme: {
          positiveMark: marksPerType.mcq || activePreset.positiveMark,
          negativeMark: activePreset.negativeMark,
        },
        positiveMark: marksPerType.mcq || activePreset.positiveMark,
        negativeMark: activePreset.negativeMark,
        createdAt: new Date().toISOString(),
        sourceSummary:
          filesSummary ||
          rawText.trim().slice(0, 110) + (rawText.length > 110 ? "..." : ""),
        usedFallback: Boolean(data.usedFallback),
        questions,
      };

      saveActivePaper(newPaper);
      markTrialPaperGenerated(activeInstitute);
      void syncPaperToFirestore(newPaper, getBranding());
      setGeneratedPaper(newPaper);
    } catch {
      setCanRegenerate(true);
      setError("Server busy — tap to regenerate");
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
      setLoadingStatus("");
    }
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    void runGeneration();
  };

  return (
    <AppShell pageTitle="Create Paper">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        {/* Header */}
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A] dark:text-slate-100">
              Create Paper
            </h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-100">
              Upload textbook pages, handwritten notes, or syllabus topics to
              build structured question papers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleLoadSamplePaper("scert")}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#2563EB]/30 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#2563EB] transition hover:bg-blue-100 dark:border-sky-400/40 dark:bg-blue-950/60 dark:text-sky-200 dark:hover:bg-blue-900/60"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Try Sample Paper
            </button>
            <Link
              href="/paper"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
            >
              <FileText className="h-4 w-4 text-slate-500 dark:text-slate-100" />
              View Active Paper
            </Link>
          </div>
        </div>

        {/* Contextual Subscription Grace / Expired Banner */}
        {trialStatus.isLocked || !subCheck.active ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/60 dark:text-red-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                <strong>Trial / Subscription Ended:</strong>{" "}
                {trialStatus.reason || subCheck.reason}
              </span>
            </div>
            <Link
              href="/settings?tab=billing"
              className="rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              Renew Subscription →
            </Link>
          </div>
        ) : trialStatus.state === "trial" ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <span>
                <strong>Free Trial:</strong> {trialStatus.hoursLeft} hrs left •{" "}
                {trialStatus.papersUsed} / {trialStatus.papersLimit} papers
                used (ends {subState.validUntilLabel}).
              </span>
            </div>
            <Link
              href="/settings?tab=billing"
              className="rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              Upgrade to Pro Plan →
            </Link>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Builder Form */}
          <form
            onSubmit={handleGenerate}
            className="space-y-5 rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
          >
            {/* Input Mode Tabs */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-100 mb-2">
                1. Source Material Input
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopVoiceDictation();
                    setInputMode("image");
                  }}
                  className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                    inputMode === "image"
                      ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/30 border border-transparent"
                      : "bg-violet-50 text-violet-700 border border-violet-200 hover:bg-violet-100"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/camera-scan-icon.png"
                    className="w-6 h-6 object-contain shrink-0"
                    alt="Scan"
                  />
                  <span>Image / PDF Page</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode("text")}
                  className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                      inputMode === "text"
                        ? "border-[#0F172A] bg-[#0F172A] text-white shadow-sm dark:border-sky-400 dark:bg-[#2563EB]"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 dark:hover:text-white"
                  }`}
                >
                  <BookOpen
                    className={`h-4 w-4 shrink-0 ${
                      inputMode === "text" ? "text-[#F59E0B]" : "text-[#2563EB]"
                    }`}
                  />
                  <span>Syllabus / Notes Text</span>
                </button>
              </div>
            </div>

            {inputMode === "image" ? (
              <div className="space-y-3">
                {/* Hidden rear-camera input for mobile & tablet browsers (appends each photo) */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    void handleFilesPick(e.target.files);
                    e.target.value = "";
                  }}
                  className="hidden"
                />

                {/* Hidden multi-file picker for "+ Add More Pages" */}
                <input
                  ref={addMoreInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  multiple
                  onChange={(e) => {
                    void handleFilesPick(e.target.files);
                    e.target.value = "";
                  }}
                  className="hidden"
                />

                {/* Dashed Upload Box (supports drop, initial browse, or horizontal thumbnail strip) */}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleFilesPick(e.dataTransfer.files);
                  }}
                  className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 transition hover:border-violet-400 dark:border-slate-700 dark:bg-slate-800/60"
                >
                  {sourceFiles.length === 0 ? (
                    <label className="flex cursor-pointer flex-col items-center justify-center px-3 py-4 text-center">
                      <div className="mb-3 rounded-full bg-violet-100 p-3 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
                        <ImageIcon className="h-6 w-6" />
                      </div>
                      <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                        Drop textbook photos or PDF pages here
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-100">
                        Supports JPG, PNG, or PDF (Malayalam / English printed
                        or handwritten notes)
                      </p>
                      <span className="mt-4 rounded-lg bg-[#0F172A] px-4 py-1.5 text-xs font-semibold text-white dark:bg-[#2563EB]">
                        Browse Files
                      </span>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        multiple
                        onChange={(e) => {
                          void handleFilesPick(e.target.files);
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                    </label>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                            Drop textbook photos or PDF pages here (
                            {sourceFiles.length}{" "}
                            {sourceFiles.length === 1 ? "page" : "pages"} added)
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-100">
                            Supports JPG, PNG, or PDF (Malayalam / English
                            printed or handwritten notes)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={clearAllFiles}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15"
                        >
                          <Trash2 className="h-3 w-3" />
                          Clear All
                        </button>
                      </div>

                      {/* Horizontal Thumbnail Preview Strip */}
                      <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5">
                        {sourceFiles.map((file, idx) => {
                          const preview = filePreviews[idx];
                          return (
                            <div
                              key={`${file.name}-${file.size}-${idx}`}
                              className="group relative flex w-28 shrink-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs dark:border-slate-700 dark:bg-slate-900"
                            >
                              <div className="relative aspect-[3/4] w-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                                {preview ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={preview}
                                    alt={`Page ${idx + 1}: ${file.name}`}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex flex-col items-center justify-center p-2 text-center text-red-600 dark:text-red-400">
                                    <FileText className="mb-1 h-7 w-7" />
                                    <span className="text-[10px] font-bold uppercase">
                                      PDF
                                    </span>
                                  </div>
                                )}

                                {/* Page Number Badge */}
                                <span className="absolute left-1.5 top-1.5 rounded bg-[#0F172A]/85 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  Page {idx + 1}
                                </span>

                                {/* Small × Remove Button in Top-Right */}
                                <button
                                  type="button"
                                  onClick={() => removeSourceFile(idx)}
                                  aria-label={`Remove Page ${idx + 1}`}
                                  title={`Remove Page ${idx + 1}`}
                                  className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white shadow-xs transition hover:bg-red-700"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>

                              <div className="border-t border-slate-100 px-2 py-1.5 dark:border-slate-800 space-y-1">
                                <p className="truncate text-[10px] font-medium text-[#0F172A] dark:text-slate-100">
                                  {file.name}
                                </p>
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[9px] text-slate-400 dark:text-slate-200">
                                    {(file.size / 1024).toFixed(0)} KB
                                  </span>
                                  {isImageFile(file) && (
                                    <button
                                      type="button"
                                      onClick={() => setEditingCornerIndex(idx)}
                                      className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-[#2563EB] hover:bg-blue-50 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700"
                                      title="Adjust corners & flatten offline"
                                    >
                                      <Crop className="h-2.5 w-2.5" />
                                      Crop
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {/* Dashed "+ Add More Pages" Tile */}
                        <button
                          type="button"
                          onClick={() => addMoreInputRef.current?.click()}
                          className="flex w-28 shrink-0 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-violet-300 bg-white/80 p-3 text-center text-violet-700 transition hover:border-violet-500 hover:bg-violet-50 dark:border-violet-500/40 dark:bg-slate-900/70 dark:text-violet-300 dark:hover:bg-violet-500/15"
                        >
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                            <Plus className="h-4 w-4" />
                          </div>
                          <span className="text-[11px] font-semibold leading-tight">
                            + Add More Pages
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Continuous Camera Scan Button */}
                <button
                  type="button"
                  onClick={() => void openScanner()}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Camera className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  <span>
                    {sourceFiles.length > 0
                      ? "Scan / Take Another Photo"
                      : "Scan / Take Photo"}
                  </span>
                </button>

                {/* Live Browser OCR Progress Bar */}
                {ocrRunning && (
                  <div className="rounded-lg border border-violet-200 bg-violet-50/80 p-3 dark:border-violet-500/30 dark:bg-violet-950/40">
                    <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-violet-800 dark:text-violet-200">
                      <span className="inline-flex items-center gap-1.5">
                        <ScanLine className="h-3.5 w-3.5 animate-pulse" />
                        {ocrStatusLabel || "Scanning text..."}
                      </span>
                      <span>{ocrProgress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-violet-200/80 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 transition-all duration-200"
                        style={{ width: `${Math.max(4, ocrProgress)}%` }}
                      />
                    </div>
                  </div>
                )}

                {ocrHint && !ocrRunning && (
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200">
                    {ocrHint}
                  </p>
                )}

                {/* Extracted & Editable Study Notes Box */}
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-100">
                      Extracted Text (Review &amp; Edit)
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {rawText.trim() && (
                        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-200">
                          {rawText.trim().length} chars
                        </span>
                      )}
                      {sourceFiles.some((f) => isImageFile(f)) && (
                        <>
                          <button
                            type="button"
                            disabled={ocrRunning || smartReading}
                            onClick={() => void runOcrForFiles(sourceFiles, true)}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#2563EB] hover:bg-blue-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Re-scan ({getOcrLanguages(language, categoryId)})
                          </button>
                          <button
                            type="button"
                            disabled={ocrRunning || smartReading}
                            onClick={() => void handleAiSmartRead()}
                            className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-50 dark:border-violet-500/40 dark:bg-violet-950/60 dark:text-violet-200 dark:hover:bg-violet-900/60"
                            title="Run cloud Vision OCR (Qwen 3.8 / Gemini) for hard handwritten or Malayalam layouts"
                          >
                            {smartReading ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Eye className="h-3 w-3" />
                            )}
                            {smartReading ? "Reading..." : "AI Smart Read"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={5}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Scanned textbook text appears here automatically (you can edit or add extra instructions before generating)..."
                    className="font-malayalam w-full rounded-xl border border-slate-300 bg-white p-3 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_PROMPTS.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => {
                        setRawText(sample.text);
                        setLanguage(sample.language);
                        setCategoryId(sample.categoryId);
                        applyPresetSelection(sample.courseId);
                      }}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-[#2563EB] hover:bg-blue-50 hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 dark:hover:text-blue-400"
                    >
                      + {sample.label}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <textarea
                    rows={6}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Paste or dictate Malayalam / English / Tamil SCERT textbook paragraphs, class notes, or syllabus topics here..."
                    className={`font-malayalam w-full rounded-xl border bg-white p-3.5 pb-14 text-base sm:text-sm text-[#0F172A] transition focus:outline-none dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 ${
                      isListening
                        ? "border-red-500 ring-2 ring-red-500/25"
                        : "border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700"
                    }`}
                  />

                  {/* Bottom-left Listening status / browser hint */}
                  <div className="pointer-events-none absolute bottom-3 left-3.5 flex items-center gap-2 max-w-[72%]">
                    {isListening ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-700 border border-red-200">
                        <span className="h-2 w-2 rounded-full bg-red-600 animate-pulse" />
                        <span className="truncate">
                          Listening ({getSpeechLocaleForLanguage(language)})
                          {interimText ? `: ${interimText}` : "..."}
                        </span>
                      </span>
                    ) : !speechSupported ? (
                      <span
                        title="Voice input supported on Chrome/Edge/Safari"
                        className="pointer-events-auto text-[10px] text-slate-400 dark:text-slate-200"
                      >
                        Voice input supported on Chrome/Edge/Safari
                      </span>
                    ) : null}
                  </div>

                  {/* Circular Voice Dictation Mic Button (44px touch target) */}
                  {speechSupported && (
                    <button
                      type="button"
                      onClick={toggleVoiceDictation}
                      aria-label={
                        isListening
                          ? "Stop voice dictation"
                          : "Start voice dictation"
                      }
                      title={
                        isListening
                          ? "Stop listening"
                          : `Dictate notes (${getSpeechLocaleForLanguage(
                              language
                            )})`
                      }
                      className={`absolute bottom-2.5 right-2.5 flex h-11 w-11 items-center justify-center rounded-full border transition ${
                        isListening
                          ? "border-red-500 bg-red-600 text-white animate-pulse"
                          : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 hover:border-[#0F172A] hover:bg-[#0F172A] hover:text-white dark:border-slate-600 dark:bg-slate-700 dark:text-white dark:hover:bg-[#2563EB]"
                      }`}
                    >
                      {isListening ? (
                        <MicOff className="h-5 w-5" />
                      ) : (
                        <Mic className="h-5 w-5" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Paper Title */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-100 mb-1.5">
                Paper Title (Optional)
              </label>
              <input
                type="text"
                value={paperTitle}
                onChange={(e) => setPaperTitle(e.target.value)}
                placeholder="e.g., LDC RankMaker Unit Test - 04"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base sm:text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
              />
            </div>

            {/* Language Dropdown */}
            <div>
              <label
                htmlFor="language-select"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-100 mb-2"
              >
                <Languages className="h-3.5 w-3.5" />
                2. Output Language
              </label>
              <select
                id="language-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value as ExamLanguage)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm font-semibold text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="Malayalam">Malayalam (മലയാളം)</option>
                <option value="English">English</option>
                <option value="Tamil">Tamil (தமிழ்)</option>
                <option value="Bilingual">Bilingual (Regional + English)</option>
              </select>
            </div>

            {/* Categorized Exam Pattern & Course */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-100 mb-2">
                3. Exam Pattern &amp; Course Preset
              </label>

              {/* Category Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mb-3">
                {EXAM_CATEGORIES.map((cat) => {
                  const selected = cat.id === categoryId;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCategoryId(cat.id);
                        applyPresetSelection(cat.courses[0].id);
                      }}
                      className={`rounded-xl border px-3 py-2 text-left transition ${
                        selected
                          ? "border-[#0F172A] bg-[#0F172A] text-white shadow-xs dark:border-[#2563EB] dark:bg-[#2563EB]"
                          : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                      }`}
                    >
                      <p className="text-xs font-bold leading-tight">
                        {cat.label}
                      </p>
                      <p
                        className={`text-[10px] mt-0.5 leading-tight ${
                          selected
                            ? "text-[#F59E0B]"
                            : "text-slate-500 dark:text-slate-100"
                        }`}
                      >
                        {cat.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Course Options within Category */}
              <div className="grid grid-cols-1 gap-2">
                {activeCategory.courses.map((course) => {
                  const isCourseActive = course.id === activePreset.id;
                  return (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => applyPresetSelection(course.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        isCourseActive
                          ? "border-[#2563EB] bg-blue-50/70 ring-1 ring-[#2563EB] dark:bg-blue-500/15"
                          : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F172A] dark:text-slate-100 sm:text-sm">
                          {course.name}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            course.negativeMark > 0
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                              : "bg-blue-100 text-[#2563EB] dark:bg-blue-500/20 dark:text-blue-300"
                          }`}
                        >
                          {course.shortBadge}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-100 leading-snug">
                        {course.difficultySummary}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Question Format & Marks Selection */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-100">
                  4. Question Format &amp; Marks
                </label>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-100">
                  Select 1 or mix formats
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {FORMAT_OPTIONS.map((fmt) => {
                  const checked = selectedFormats.includes(fmt.id);
                  return (
                    <div
                      key={fmt.id}
                      className={`rounded-lg border p-2.5 transition ${
                        checked
                          ? "border-[#0F172A] bg-[#F8FAFC] dark:border-[#2563EB] dark:bg-slate-800"
                          : "border-[#E2E8F0] bg-white dark:border-slate-700 dark:bg-slate-900"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleFormat(fmt.id)}
                          className="flex min-h-[44px] items-center gap-2.5 text-left flex-1 min-w-0"
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                                : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800"
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[2.5]" />}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold text-[#0F172A] dark:text-slate-100 leading-tight">
                              {fmt.label}
                            </span>
                            <span className="block text-[10px] text-slate-500 dark:text-slate-100 mt-0.5">
                              {fmt.hint}
                            </span>
                          </span>
                        </button>
                      </div>

                      {checked && (
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2 dark:border-slate-700">
                          <span className="text-[10px] font-medium text-slate-600 dark:text-slate-100">
                            Mark / Question
                          </span>
                          <input
                            type="number"
                            min={0.5}
                            max={50}
                            step={0.5}
                            value={marksPerType[fmt.id]}
                            onChange={(e) => {
                              const nextVal = Math.max(
                                0.5,
                                Number(e.target.value) || fmt.defaultMark
                              );
                              setMarksPerType((prev) => ({
                                ...prev,
                                [fmt.id]: nextVal,
                              }));
                            }}
                            aria-label={`Marks per ${fmt.label} question`}
                            className="min-h-[38px] w-20 rounded border border-[#E2E8F0] bg-white px-2 py-1 text-right text-base sm:text-xs font-semibold text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Total Marks Customizable Input */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/70">
                <div>
                  <label
                    htmlFor="custom-total-marks"
                    className="block text-xs font-semibold text-[#0F172A] dark:text-slate-100"
                  >
                    Total Marks
                  </label>
                  <span className="text-[10px] text-slate-500 dark:text-slate-100">
                    Auto-sum: {estimatedTotalMarks} marks (or enter custom total)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="custom-total-marks"
                    type="number"
                    min={1}
                    max={1000}
                    value={customTotalMarks}
                    placeholder={String(estimatedTotalMarks)}
                    onChange={(e) => setCustomTotalMarks(e.target.value)}
                    className="min-h-[44px] w-24 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right text-base sm:text-xs font-bold text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                  />
                  {customTotalMarks.trim() && (
                    <button
                      type="button"
                      onClick={() => setCustomTotalMarks("")}
                      className="text-[11px] font-medium text-[#2563EB] dark:text-sky-300 hover:underline"
                    >
                      Auto
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Question Count */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-100 mb-2">
                5. Question Count ({effectiveTotalMarks} Total Marks)
              </label>
              <div className="grid grid-cols-5 gap-2">
                {QUESTION_COUNTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className={`min-h-[44px] rounded-lg border py-2 text-xs font-bold transition ${
                      count === n
                        ? "border-[#0F172A] bg-[#0F172A] text-[#F59E0B] dark:border-[#2563EB] dark:bg-[#2563EB] dark:text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div
                className={`space-y-2.5 rounded-xl border p-3 text-xs ${
                  rateLimited
                    ? "border-blue-200 bg-blue-50 text-slate-900 dark:border-sky-500/40 dark:bg-blue-950/60 dark:text-slate-100"
                    : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-100"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2">
                    <AlertCircle
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        rateLimited
                          ? "text-[#2563EB] dark:text-sky-300"
                          : "text-amber-600 dark:text-amber-300"
                      }`}
                    />
                    <span className="font-medium leading-relaxed">{error}</span>
                  </div>
                  {canRegenerate && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void runGeneration()}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Regenerate
                    </button>
                  )}
                </div>

                {rateLimited && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleLoadSamplePaper("scert")}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Try Sample Paper (20m SSLC)
                    </button>
                    <a
                      href="https://wa.me/919744311855?text=Hi%2C%20I%20would%20like%20unlimited%20access%20for%20ParikshaPro."
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
                    >
                      WhatsApp +91 9744311855
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* Sticky bottom bar on mobile, static inline button on tablet/desktop */}
            <div className="sticky bottom-[58px] z-20 -mx-5 border-t border-[#E2E8F0] bg-white/95 px-5 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 md:static md:mx-0 md:border-t-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
              <button
                type="submit"
                disabled={
                  loading ||
                  compressingFiles ||
                  ocrRunning ||
                  trialStatus.isLocked ||
                  !subCheck.active
                }
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#0F172A] px-4 py-3 text-sm sm:text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-blue-600"
              >
                {compressingFiles ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Enhancing scan...</span>
                  </>
                ) : ocrRunning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{ocrStatusLabel || `Scanning text... ${ocrProgress}%`}</span>
                  </>
                ) : loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {loadingStatus || `Generating ${count} Questions...`}
                    </span>
                  </>
                ) : (
                  <>
                    <FilePlus2 className="h-4 w-4" />
                    <span>
                      Generate Question Paper ({count} Qs •{" "}
                      {effectiveTotalMarks}m)
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Output Preview Panel */}
          <div className="lg:col-span-7">
            {!generatedPaper ? (
              <div className="flex h-full min-h-[460px] flex-col items-center justify-center rounded-lg border border-dashed border-[#E2E8F0] bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
                <div className="mb-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <FilePlus2 className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-[#0F172A] dark:text-slate-100">
                  Ready to Build Your Exam Paper
                </h2>
                <p className="mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-100 leading-relaxed">
                  Upload a textbook page or paste syllabus topics on the left to
                  generate structured questions ready for A4 print, OMR sheets,
                  and online mock tests.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleLoadSamplePaper("scert")}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Try SCERT SSLC Sample (20 Marks)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSamplePaper("psc")}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                  >
                    Try Kerala PSC Sample
                  </button>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800/70">
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                      Document Extraction
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-100">
                      Reads printed &amp; handwritten study notes
                    </p>
                  </div>
                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800/70">
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                      Preset Rules
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-100">
                      Kerala PSC, Tuition, CBSE/ICSE, Entrance &amp; National
                    </p>
                  </div>
                  <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800/70">
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                      Print &amp; Online
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-100">
                      1-click A4 PDF, OMR sheet &amp; timed quiz
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Success Header & Next Actions */}
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="rounded-md bg-emerald-50 p-2 text-emerald-700 border border-emerald-200 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" />
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                          {generatedPaper.questions.length} Questions Generated
                          &amp; Saved
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-100">
                          {generatedPaper.courseName || generatedPaper.pattern} •{" "}
                          {generatedPaper.language} •{" "}
                          {generatedPaper.maxMarks ||
                            generatedPaper.questions.reduce(
                              (s, q) => s + (q.marks || 1),
                              0
                            )}{" "}
                          Marks
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Link
                        href="/paper"
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Edit &amp; Print A4 PDF
                      </Link>
                      <Link
                        href={`/quiz/${generatedPaper.id}`}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#2563EB] hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700"
                      >
                        <GraduationCap className="h-3.5 w-3.5" />
                        Open /quiz/{generatedPaper.id}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-100 break-all">
                      Share URL: {buildShareableQuizUrl(generatedPaper)}
                    </span>
                    <a
                      href={buildWhatsAppShareUrl(generatedPaper, getBranding())}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      Share on WhatsApp →
                    </a>
                  </div>
                </div>

                {/* Questions Preview List */}
                <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
                  {generatedPaper.questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-[#0F172A] dark:bg-slate-800 dark:text-slate-100">
                          Q{idx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#2563EB] dark:bg-blue-500/15 dark:text-blue-300">
                            {formatQuestionTypeLabel(q.questionType)}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-100">
                            {q.marks || 1} Mark{(q.marks || 1) > 1 ? "s" : ""}
                          </span>
                        </div>
                      </div>

                      <p className="font-malayalam whitespace-pre-line text-sm font-medium text-[#0F172A] dark:text-slate-100">
                        {q.question}
                      </p>

                      {(q.questionType || "mcq") === "mcq" ? (
                        <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {(["A", "B", "C", "D"] as const).map((key) => {
                            const isCorrect = q.correctAnswer === key;
                            return (
                              <div
                                key={key}
                                className={`font-malayalam rounded-lg border px-3 py-1.5 text-xs ${
                                  isCorrect
                                    ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
                                    : "border-slate-200 bg-slate-50/70 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
                                }`}
                              >
                                <span className="font-bold mr-1.5">
                                  ({key})
                                </span>
                                {q.options[key]}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200 font-malayalam">
                          <strong className="block text-[11px] uppercase tracking-wider text-emerald-800 dark:text-emerald-300 mb-1">
                            Model Answer Key
                          </strong>
                          {q.correctAnswer}
                        </div>
                      )}

                      <p className="font-malayalam mt-2.5 text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100">
                        <strong className="text-[#0F172A] dark:text-slate-100">
                          Explanation:
                        </strong>{" "}
                        {q.explanation}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Offline Scanic Manual Corner Adjustment Modal */}
      <CornerEditorModal
        open={editingCornerIndex !== null}
        pageNumber={(editingCornerIndex ?? 0) + 1}
        originalFile={
          editingCornerIndex !== null
            ? originalSourceFiles[editingCornerIndex] ?? null
            : null
        }
        initialCorners={
          editingCornerIndex !== null
            ? detectedCornersList[editingCornerIndex] ?? null
            : null
        }
        applying={applyingCorners}
        onCancel={() => setEditingCornerIndex(null)}
        onApply={(corners) => void handleApplyManualCorners(corners)}
      />

      {/* Desktop Live Camera Capture Modal */}
      {cameraModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4">
          <div className="w-full max-w-lg overflow-hidden rounded-lg border border-[#E2E8F0] bg-white dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-[#0F172A] dark:text-white" />
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                  Scan Textbook / Notes Page
                </h3>
              </div>
              <button
                type="button"
                onClick={closeCameraModal}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label="Close camera"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {cameraError ? (
                <div className="rounded-md border border-red-200 bg-red-50 p-4 text-xs text-red-700 space-y-2">
                  <p>{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      closeCameraModal();
                      cameraInputRef.current?.click();
                    }}
                    className="rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Use File / Device Picker
                  </button>
                </div>
              ) : (
                <div className="relative overflow-hidden rounded-md border border-[#E2E8F0] bg-[#0F172A] aspect-[4/3] flex items-center justify-center">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="h-full w-full object-cover"
                  />
                  {!cameraReady && (
                    <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-300">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Starting camera...
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeCameraModal}
                  className="rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                {!cameraError && (
                  <button
                    type="button"
                    disabled={!cameraReady}
                    onClick={() => void captureCameraPage()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Capture Page
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
