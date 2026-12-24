"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BookMarked,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crop,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Image as ImageIcon,
  ImagePlus,
  Languages,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import BilingualAuditDrawer from "@/components/BilingualAuditDrawer";
import DiagramCropModal from "@/components/DiagramCropModal";
import ExamIntegritySettingsModal from "@/components/ExamIntegritySettingsModal";
import FreeFormCropModal from "@/components/FreeFormCropModal";
import LmsExportModal from "@/components/LmsExportModal";
import MathEditor from "@/components/MathEditor";
import MathText from "@/components/MathText";
import SegregateNotesPanel from "@/components/SegregateNotesPanel";
import {
  getExplanationDisplayLines,
  getOptionDisplayLines,
  getQuestionDisplayLines,
} from "@/lib/bilingual";
import { isImageFile, prepareCropImageForOcr } from "@/lib/camscanner";
import { auditPaperDeterministic } from "@/lib/bilingual-audit";
import {
  getVisibleCategoriesForInstitute,
  hasUnconfiguredCourseScope,
} from "@/lib/course-scope";
import { assessOcrTextQuality } from "@/lib/ocr-quality";
import {
  ExamCategoryId,
  getExamPresetById,
} from "@/lib/exam-presets";
import { getDefaultIntegrityConfig } from "@/lib/exam-integrity";
import {
  syncInstituteToFirestore,
  syncPaperToFirestore,
} from "@/lib/firestore-service";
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
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import {
  getActiveInstitute,
  getBranding,
  getOrCreateInstituteId,
  saveActivePaper,
  upsertInstituteLocal,
} from "@/lib/storage";
import {
  CbtQuestionType,
  ExamDeliveryMode,
  ExamIntegrityConfig,
  ExamLanguage,
  ExamPresetSection,
  ExamTimerMode,
  Institute,
  Paper,
  QuestionItem,
  QuestionType,
  SubjectMode,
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

function reconcileCombinedTotalMarks(
  questions: QuestionItem[],
  requestedTotal: number
): QuestionItem[] {
  if (!requestedTotal || requestedTotal <= 0 || questions.length === 0) {
    return questions;
  }
  const cloned = questions.map((q) => ({ ...q }));
  const currentSum = Number(
    cloned.reduce((acc, q) => acc + (Number(q.marks) || 1), 0).toFixed(2)
  );
  let delta = Number((requestedTotal - currentSum).toFixed(2));
  if (Math.abs(delta) < 0.01) return cloned;

  const priorityOrder = cloned
    .map((q, idx) => ({
      idx,
      weight:
        q.questionType === "essay"
          ? 3
          : q.questionType === "short"
          ? 2
          : 1,
    }))
    .sort((a, b) => b.weight - a.weight || b.idx - a.idx);

  for (const item of priorityOrder) {
    if (Math.abs(delta) < 0.01) break;
    const currentMark = Number(cloned[item.idx].marks) || 1;
    if (delta > 0) {
      cloned[item.idx].marks = Number((currentMark + delta).toFixed(2));
      delta = 0;
    } else {
      const maxReducible = Math.max(0, currentMark - 0.5);
      if (maxReducible > 0) {
        const take = Math.min(maxReducible, Math.abs(delta));
        cloned[item.idx].marks = Number((currentMark - take).toFixed(2));
        delta = Number((delta + take).toFixed(2));
      }
    }
  }
  return cloned;
}

type CropModalTarget =
  | { mode: "new"; file: File; queue: File[]; isExtraCutout?: boolean }
  | { mode: "edit"; index: number; file: File };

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
  const [locale] = useUiLocale();
  const tNav = UI_STRINGS[locale].nav;
  const [studioMode, setStudioMode] = useState<"lightning" | "segregate">(
    "lightning"
  );
  const [mobileStudioTab, setMobileStudioTab] = useState<
    "setup" | "questions" | "preview"
  >("setup");
  const [inputMode, setInputMode] = useState<"image" | "text">("image");
  const [paperTitle, setPaperTitle] = useState("");
  const [rawText, setRawText] = useState("");
  const [sourceFiles, setSourceFiles] = useState<File[]>([]);
  const [originalSourceFiles, setOriginalSourceFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<Array<string | null>>([]);
  const [cropModalTarget, setCropModalTarget] = useState<CropModalTarget | null>(
    null
  );
  const [readingArea, setReadingArea] = useState(false);
  const [ocrEngineLabel, setOcrEngineLabel] = useState("");
  const [textDrawerOpen, setTextDrawerOpen] = useState(false);

  const [language, setLanguage] = useState<ExamLanguage>("Malayalam");
  const [categoryId, setCategoryId] = useState<ExamCategoryId>("kerala-psc");
  const [courseId, setCourseId] = useState<string>("psc-ldc");
  const [subjectMode, setSubjectMode] = useState<SubjectMode>("general");
  const [integrityConfig, setIntegrityConfig] = useState<ExamIntegrityConfig>(
    () => getDefaultIntegrityConfig("strict_mock")
  );
  const [integrityModalOpen, setIntegrityModalOpen] = useState(false);
  const [diagramTarget, setDiagramTarget] = useState<{
    questionId: string;
    questionNumber: number;
  } | null>(null);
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
  const [showAllExams, setShowAllExams] = useState(false);
  const [overridesOpen, setOverridesOpen] = useState(false);
  const [lmsExportOpen, setLmsExportOpen] = useState(false);
  const [auditDrawerOpen, setAuditDrawerOpen] = useState(false);

  const initialPreset = getExamPresetById(courseId);
  const [deliveryMode, setDeliveryMode] = useState<ExamDeliveryMode>(
    initialPreset.deliveryMode
  );
  const [timerMode, setTimerMode] = useState<ExamTimerMode>(
    initialPreset.timerMode
  );
  const [virtualCalculator, setVirtualCalculator] = useState<boolean>(
    Boolean(initialPreset.features.virtualCalculator)
  );
  const [conditionalBonusUnlock, setConditionalBonusUnlock] = useState<
    { baseCount: number; bonusCount: number } | undefined
  >(initialPreset.features.conditionalBonusUnlock);
  const [qualifyingPercent, setQualifyingPercent] = useState<string>(
    initialPreset.features.qualifyingPercent
      ? String(initialPreset.features.qualifyingPercent)
      : ""
  );
  const [batchCode, setBatchCode] = useState<string>("");
  const [branchId, setBranchId] = useState<string>("");
  const [batchId, setBatchId] = useState<string>("");
  const [facultyId, setFacultyId] = useState<string>("");
  const [customSections, setCustomSections] = useState<ExamPresetSection[]>(() =>
    (initialPreset.sections || []).map((s) => ({ ...s }))
  );
  const [selectedCbtTypes, setSelectedCbtTypes] = useState<CbtQuestionType[]>(() => {
    const cbtTypes = initialPreset.questionTypes.filter(
      (t): t is CbtQuestionType =>
        t === "MCQ" || t === "MSQ" || t === "NUMERICAL_VALUE"
    );
    return cbtTypes.length > 0 ? cbtTypes : ["MCQ"];
  });

  const activePreset = getExamPresetById(courseId);

  const applyPresetSelection = useCallback((nextCourseId: string) => {
    const preset = getExamPresetById(nextCourseId);
    setCourseId(preset.id);
    setCategoryId(preset.categoryId);
    setSelectedFormats(preset.defaultFormats);
    setMarksPerType((prev) => ({
      ...prev,
      mcq: preset.positiveMark || 1,
    }));
    setCustomTotalMarks("");
    setDeliveryMode(preset.deliveryMode);
    setTimerMode(preset.timerMode);
    setVirtualCalculator(Boolean(preset.features.virtualCalculator));
    setConditionalBonusUnlock(preset.features.conditionalBonusUnlock);
    setQualifyingPercent(
      preset.features.qualifyingPercent
        ? String(preset.features.qualifyingPercent)
        : ""
    );
    setCustomSections((preset.sections || []).map((s) => ({ ...s })));
    const nextCbtTypes = preset.questionTypes.filter(
      (t): t is CbtQuestionType =>
        t === "MCQ" || t === "MSQ" || t === "NUMERICAL_VALUE"
    );
    setSelectedCbtTypes(nextCbtTypes.length > 0 ? nextCbtTypes : ["MCQ"]);
  }, []);

  const toggleCbtType = (cbt: CbtQuestionType) => {
    setSelectedCbtTypes((prev) => {
      if (prev.includes(cbt)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== cbt);
      }
      return [...prev, cbt];
    });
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
  const [readHint, setReadHint] = useState("");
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
  const pendingCropReadRef = useRef<File[]>([]);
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
      const nextInst = getActiveInstitute();
      setActiveInstitute(nextInst);
      setNowDate(new Date());
      setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
      const visCats = getVisibleCategoriesForInstitute(nextInst, showAllExams);
      const flatCourses = visCats.flatMap((c) => c.courses);
      if (
        flatCourses.length > 0 &&
        !flatCourses.some((c) => c.id === courseId)
      ) {
        applyPresetSelection(flatCourses[0].id);
      }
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
  }, [applyPresetSelection, courseId, showAllExams]);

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

  const readCutoutsWithAi = async (
    filesToRead: File[],
    replaceExisting = false
  ): Promise<string> => {
    const imageTargets = filesToRead.filter((f) => isImageFile(f));
    if (imageTargets.length === 0) {
      setReadHint(
        "PDF added. Type or paste key topics inside Check / Edit Text below."
      );
      return "";
    }

    setError("");
    setReadHint("");
    setGeneratedPaper(null);
    if (replaceExisting) {
      setRawText("");
      setOcrEngineLabel("");
    }
    setReadingArea(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 38000);

    try {
      const compactFiles = await Promise.all(
        imageTargets.map((file) => prepareCropImageForOcr(file))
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
        signal: controller.signal,
      });

      const rawBody = await res.text();
      let parsed: {
        extractedText?: string;
        model?: string;
        ocrEngine?: string;
        engineLabel?: string;
        quality?: { ok?: boolean; reason?: string };
        message?: string;
        error?: string;
      } = {};
      if (rawBody) {
        try {
          parsed = JSON.parse(rawBody) as typeof parsed;
        } catch {
          throw new Error(
            `Scan failed (HTTP ${res.status}): unexpected non-JSON server response.`
          );
        }
      }
      if (!res.ok) {
        throw new Error(
          parsed.message ||
            parsed.error ||
            `Scan failed with HTTP ${res.status}.`
        );
      }
      if (!parsed.extractedText?.trim()) {
        throw new Error("No readable text found in selected crop.");
      }

      const cleaned = parsed.extractedText.trim();
      const nextCombined =
        replaceExisting || !rawText.trim()
          ? cleaned
          : `${rawText.trimEnd()}\n\n${cleaned}`;
      setRawText(nextCombined);
      setOcrEngineLabel(
        parsed.ocrEngine || parsed.engineLabel || parsed.model || ""
      );

      const clientQuality = assessOcrTextQuality(nextCombined);
      if (!clientQuality.ok || parsed.quality?.ok === false) {
        setReadHint(
          clientQuality.reason ||
            parsed.quality?.reason ||
            "Scan unclear — crop tighter or retake in bright light"
        );
        setTextDrawerOpen(true);
      }
      return cleaned;
    } catch (err) {
      const message =
        err instanceof Error && err.name === "AbortError"
          ? "Scan timed out — crop tighter or check your connection and tap Read Selected Area."
          : err instanceof Error
          ? err.message
          : "Could not read text from the selected crop.";
      setReadHint(message);
      setError(message);
      setTextDrawerOpen(true);
      return "";
    } finally {
      window.clearTimeout(timeoutId);
      setReadingArea(false);
    }
  };

  const appendProcessedFiles = (processedFiles: File[], originals: File[]) => {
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
    setFilePreviews((prev) => [...prev, ...newPreviews]);
  };

  const handleFilesPick = (
    incoming: FileList | File[] | null | undefined
  ) => {
    setError("");
    setReadHint("");
    setCanRegenerate(false);
    setRateLimited(false);
    if (!incoming || incoming.length === 0) return;

    const list = Array.from(incoming);
    const acceptedImages: File[] = [];
    const acceptedPdfs: File[] = [];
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
      if (isImageFile(file)) {
        acceptedImages.push(file);
      } else {
        acceptedPdfs.push(file);
      }
    }

    if (rejectedMessages.length > 0) {
      setError(rejectedMessages[0]);
    }

    // Clear stale text, previews, and previous paper when starting a new upload or after finishing a paper
    if (generatedPaper !== null || sourceFiles.length === 0) {
      filePreviews.forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
      previewUrlsRef.current = [];
      setSourceFiles([]);
      setOriginalSourceFiles([]);
      setFilePreviews([]);
      setRawText("");
      setOcrEngineLabel("");
      setGeneratedPaper(null);
    }

    if (acceptedPdfs.length > 0) {
      appendProcessedFiles(acceptedPdfs, acceptedPdfs);
      setTextDrawerOpen(true);
      setReadHint(
        "PDF added. Paste or type key topics inside Check / Edit Text below."
      );
    }

    // Auto-open full-screen free-form Crop & Rotate modal before any OCR
    if (acceptedImages.length > 0) {
      pendingCropReadRef.current = [];
      setCropModalTarget({
        mode: "new",
        file: acceptedImages[0],
        queue: acceptedImages.slice(1),
      });
    }
  };

  const handleCropConfirmed = async (
    croppedEnhancedFile: File,
    originalRotatedFile: File
  ) => {
    if (!cropModalTarget) return;
    const target = cropModalTarget;
    setGeneratedPaper(null);
    setError("");
    setReadHint("");

    if (target.mode === "new") {
      const isFirstCutout =
        sourceFiles.length === 0 && pendingCropReadRef.current.length === 0;
      if (isFirstCutout && !target.isExtraCutout) {
        setRawText("");
      }
      appendProcessedFiles([croppedEnhancedFile], [originalRotatedFile]);
      pendingCropReadRef.current.push(croppedEnhancedFile);

      if (target.queue.length > 0) {
        const [nextFile, ...restQueue] = target.queue;
        setCropModalTarget({
          mode: "new",
          file: nextFile,
          queue: restQueue,
        });
        return;
      }

      const batchToRead = [...pendingCropReadRef.current];
      pendingCropReadRef.current = [];
      setCropModalTarget(null);
      await readCutoutsWithAi(batchToRead, isFirstCutout && !target.isExtraCutout);
      return;
    }

    // Editing an existing cropped cutout
    const idx = target.index;
    const oldUrl = filePreviews[idx];
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      previewUrlsRef.current = previewUrlsRef.current.filter(
        (u) => u !== oldUrl
      );
    }
    const nextUrl = URL.createObjectURL(croppedEnhancedFile);
    previewUrlsRef.current.push(nextUrl);

    const updatedSourceList = sourceFiles.map((f, i) =>
      i === idx ? croppedEnhancedFile : f
    );
    setSourceFiles(updatedSourceList);
    setOriginalSourceFiles((prev) =>
      prev.map((f, i) => (i === idx ? originalRotatedFile : f))
    );
    setFilePreviews((prev) => prev.map((u, i) => (i === idx ? nextUrl : u)));
    setCropModalTarget(null);

    await readCutoutsWithAi(updatedSourceList, true);
  };

  const handleCancelCrop = () => {
    const batchToRead = [...pendingCropReadRef.current];
    pendingCropReadRef.current = [];
    setCropModalTarget(null);
    if (batchToRead.length > 0) {
      void readCutoutsWithAi(batchToRead, false);
    }
  };

  const handleAddAnotherCutout = () => {
    for (let i = originalSourceFiles.length - 1; i >= 0; i--) {
      const candidate = originalSourceFiles[i];
      if (candidate && isImageFile(candidate)) {
        pendingCropReadRef.current = [];
        setCropModalTarget({
          mode: "new",
          file: candidate,
          queue: [],
          isExtraCutout: true,
        });
        return;
      }
    }
    cameraInputRef.current?.click();
  };

  const removeSourceFile = (index: number) => {
    const targetUrl = filePreviews[index];
    if (targetUrl) {
      URL.revokeObjectURL(targetUrl);
      previewUrlsRef.current = previewUrlsRef.current.filter(
        (u) => u !== targetUrl
      );
    }
    const remainingCount = sourceFiles.length - 1;
    setSourceFiles((prev) => prev.filter((_, i) => i !== index));
    setOriginalSourceFiles((prev) => prev.filter((_, i) => i !== index));
    setFilePreviews((prev) => prev.filter((_, i) => i !== index));
    setGeneratedPaper(null);
    if (remainingCount <= 0) {
      setRawText("");
      setOcrEngineLabel("");
      setReadHint("");
    }
  };

  const clearAllFiles = () => {
    filePreviews.forEach((url) => {
      if (url) URL.revokeObjectURL(url);
    });
    previewUrlsRef.current = [];
    setSourceFiles([]);
    setOriginalSourceFiles([]);
    setFilePreviews([]);
    setRawText("");
    setOcrEngineLabel("");
    setGeneratedPaper(null);
    setReadHint("");
    setError("");
    setCanRegenerate(false);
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

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92)
    );
    closeCameraModal();
    if (!blob) return;

    if (generatedPaper !== null || sourceFiles.length === 0) {
      filePreviews.forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
      previewUrlsRef.current = [];
      setSourceFiles([]);
      setOriginalSourceFiles([]);
      setFilePreviews([]);
      setRawText("");
      setOcrEngineLabel("");
      setGeneratedPaper(null);
    }
    setError("");
    setReadHint("");

    const capturedFile = new File([blob], `scanned-page-${Date.now()}.jpg`, {
      type: "image/jpeg",
    });
    pendingCropReadRef.current = [];
    setCropModalTarget({
      mode: "new",
      file: capturedFile,
      queue: [],
    });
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
    setMobileStudioTab("preview");
  };

  const runGeneration = async () => {
    setError("");
    setCanRegenerate(false);
    setRateLimited(false);
    setGeneratedPaper(null);

    if (readingArea) {
      setError("Please wait a moment while reading your selected area.");
      return;
    }

    const scannedImages = sourceFiles.filter((file) => isImageFile(file));
    let effectiveText = rawText.trim();

    if (!effectiveText && scannedImages.length === 0) {
      setError(
        inputMode === "image"
          ? "Please upload or crop a textbook photo first, or type notes inside Check / Edit Text."
          : "Please paste Malayalam or English syllabus text/topics (or click a sample topic above)."
      );
      return;
    }

    setLoading(true);
    let currentController: AbortController | null = null;
    let currentTimeoutId: number | null = null;

    try {
      if (!effectiveText && scannedImages.length > 0) {
        setLoadingStatus("1/2 Reading selected area...");
        const extracted = await readCutoutsWithAi(scannedImages, true);
        if (!extracted.trim()) {
          setCanRegenerate(true);
          return;
        }
        effectiveText = extracted.trim();
      }

      if (!effectiveText) {
        setError(
          "No readable text found in selected crop. Please re-crop or edit the text box."
        );
        return;
      }

      if (inputMode === "image" || scannedImages.length > 0) {
        const quality = assessOcrTextQuality(effectiveText);
        if (!quality.ok) {
          setError(
            quality.reason ||
              "Scan unclear — crop tighter or retake in bright light"
          );
          setTextDrawerOpen(true);
          return;
        }
      }

      const BATCH_SIZE = 10;
      const totalBatches = count > 12 ? Math.ceil(count / BATCH_SIZE) : 1;
      const batchGroupId =
        totalBatches > 1
          ? `bg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
          : undefined;

      const combinedQuestions: QuestionItem[] = [];
      let lastReturnedTotalMarks: number | undefined;

      for (let batchIdx = 0; batchIdx < totalBatches; batchIdx++) {
        const batchCount =
          totalBatches === 1
            ? count
            : Math.min(BATCH_SIZE, count - batchIdx * BATCH_SIZE);
        const startQ = batchIdx * BATCH_SIZE + 1;
        const endQ = startQ + batchCount - 1;

        setLoadingStatus(
          totalBatches > 1
            ? `2/2 Generating & verifying ${startQ}–${endQ} of ${count} questions...`
            : "2/2 Generating & verifying questions..."
        );

        currentController = new AbortController();
        currentTimeoutId = window.setTimeout(
          () => currentController?.abort(),
          25000
        );

        const requestBody = {
          language,
          pattern: activePreset.categoryLabel,
          courseId: activePreset.id,
          subjectMode,
          cbtQuestionTypes: selectedFormats.includes("mcq")
            ? selectedCbtTypes
            : undefined,
          instituteId: activeInstitute.id || getOrCreateInstituteId(),
          email: activeInstitute.email || "",
          subscription: {
            ...activeInstitute.subscription,
            trialStartedAt: trialStatus.trialStartedAt,
            trialPapersUsed: trialStatus.papersUsed,
          },
          count: batchCount,
          formats: selectedFormats,
          marksPerType,
          ...(totalBatches === 1 &&
          customTotalMarks.trim() &&
          !Number.isNaN(parsedCustomTotal) &&
          parsedCustomTotal > 0
            ? { totalMarks: parsedCustomTotal }
            : {}),
          ...(batchGroupId ? { batchIndex: batchIdx, batchGroupId } : {}),
          text: effectiveText,
        };

        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
          signal: currentController.signal,
        });

        window.clearTimeout(currentTimeoutId);
        currentTimeoutId = null;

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
                "Upload size exceeded server limit (HTTP 413). Please try fewer pages or smaller files."
              );
              return;
            }
            setCanRegenerate(true);
            setError(
              `Generation failed (HTTP ${res.status}): unexpected non-JSON server response.`
            );
            return;
          }
        }

        if (!res.ok) {
          if (res.status === 413) {
            setError(
              "Upload size exceeded server limit (HTTP 413). Please try fewer pages or smaller files."
            );
            return;
          }
          if (res.status === 429) {
            if (data.rateLimited) {
              setRateLimited(true);
              setCanRegenerate(false);
              setError(
                data.message ||
                  "Daily free demo limit reached. Try the instant Sample Paper below or contact +91 9744311855 for unlimited access."
              );
            } else {
              setCanRegenerate(true);
              setError(
                data.message ||
                  "Rate limited (HTTP 429) — please wait 10 seconds and tap Retry."
              );
            }
            return;
          }
          if (res.status === 403 && data.error === "TRIAL_EXPIRED") {
            setError(
              data.message ||
                "Your 3-day free trial or paper limit has ended. Please upgrade to continue."
            );
            return;
          }
          setCanRegenerate(true);
          setError(
            data.message ||
              data.error ||
              `Generation failed with HTTP ${res.status}.`
          );
          return;
        }

        if (data.usedFallback) {
          setCanRegenerate(true);
          setError(
            "AI generation did not return live questions (fallback blocked). Please check your API keys and tap Retry."
          );
          return;
        }

        const batchQuestions = (data.questions || []) as QuestionItem[];
        if (batchQuestions.length === 0) {
          setCanRegenerate(true);
          setError(
            "AI did not return any verified questions matching the scanned text. Please tap Retry."
          );
          return;
        }

        combinedQuestions.push(...batchQuestions);
        if (typeof data.totalMarks === "number") {
          lastReturnedTotalMarks = data.totalMarks;
        }
      }

      let finalQuestions = combinedQuestions.map((q, idx) => ({
        ...q,
        id: `q-${idx + 1}`,
      }));

      // Assign sectionId sequentially when sections are configured
      if (customSections.length > 0) {
        let cursor = 0;
        const secRanges = customSections.map((sec) => {
          const start = cursor;
          const end = start + Math.max(1, sec.questionCount);
          cursor = end;
          return { sec, start, end };
        });
        finalQuestions = finalQuestions.map((q, idx) => {
          const match =
            secRanges.find((r) => idx >= r.start && idx < r.end) ||
            secRanges[secRanges.length - 1];
          return {
            ...q,
            sectionId: q.sectionId || match.sec.id,
            marks:
              q.marks || match.sec.marksPerCorrect || marksPerType.mcq || 1,
            ...(typeof match.sec.penaltyNum === "number"
              ? { penaltyNum: match.sec.penaltyNum }
              : {}),
            ...(typeof match.sec.penaltyDen === "number"
              ? { penaltyDen: match.sec.penaltyDen }
              : {}),
          };
        });
      }

      const requestedFullTotal =
        customTotalMarks.trim() &&
        !Number.isNaN(parsedCustomTotal) &&
        parsedCustomTotal > 0
          ? parsedCustomTotal
          : undefined;

      if (totalBatches > 1 && requestedFullTotal) {
        finalQuestions = reconcileCombinedTotalMarks(
          finalQuestions,
          requestedFullTotal
        );
      }

      const computedMaxMarks =
        totalBatches === 1 &&
        typeof lastReturnedTotalMarks === "number" &&
        lastReturnedTotalMarks > 0
          ? Number(lastReturnedTotalMarks.toFixed(2))
          : Number(
              finalQuestions
                .reduce((sum, q) => sum + (q.marks || 1), 0)
                .toFixed(2)
            );
      const autoTitle =
        paperTitle.trim() ||
        `${activePreset.name} — ${language} (${finalQuestions.length} Qs)`;

      const filesSummary =
        sourceFiles.length === 1
          ? sourceFiles[0].name
          : sourceFiles.length > 1
          ? `${sourceFiles.length} cutouts (${sourceFiles[0].name} +${
              sourceFiles.length - 1
            } more)`
          : "";

      const uniquePaperId = `paper-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;

      const parsedQual = Number(qualifyingPercent);
      const firstSec = activePreset.sections?.[0];
      const matchedFaculty = (activeInstitute.staffMembers || []).find(
        (m) => m.id === facultyId
      );
      const newPaper: Paper = {
        id: uniquePaperId,
        instituteId: activeInstitute.id || getOrCreateInstituteId(),
        title: autoTitle,
        maxMarks: computedMaxMarks,
        language,
        pattern: activePreset.categoryLabel,
        courseId: activePreset.id,
        courseName: activePreset.name,
        subjectMode,
        questionFormats: selectedFormats,
        deliveryMode,
        timerMode,
        ...(customSections.length > 0 ? { sections: customSections } : {}),
        virtualCalculator,
        ...(conditionalBonusUnlock ? { conditionalBonusUnlock } : {}),
        ...(!Number.isNaN(parsedQual) && parsedQual > 0
          ? { qualifyingPercent: parsedQual }
          : {}),
        ...(batchCode.trim() ? { batchCode: batchCode.trim() } : {}),
        ...(branchId ? { branchId } : {}),
        ...(batchId ? { batchId } : {}),
        ...(facultyId ? { facultyId } : {}),
        ...(matchedFaculty ? { facultyName: matchedFaculty.name } : {}),
        isPublished: true,
        markingScheme: {
          positiveMark: marksPerType.mcq || activePreset.positiveMark,
          negativeMark: activePreset.negativeMark,
          ...(typeof firstSec?.penaltyNum === "number"
            ? { penaltyNum: firstSec.penaltyNum }
            : {}),
          ...(typeof firstSec?.penaltyDen === "number"
            ? { penaltyDen: firstSec.penaltyDen }
            : {}),
          ...(firstSec?.msqScoring ? { msqScoring: firstSec.msqScoring } : {}),
        },
        positiveMark: marksPerType.mcq || activePreset.positiveMark,
        negativeMark: activePreset.negativeMark,
        integrityConfig,
        createdAt: new Date().toISOString(),
        sourceSummary:
          filesSummary ||
          effectiveText.slice(0, 110) +
            (effectiveText.length > 110 ? "..." : ""),
        usedFallback: false,
        questions: finalQuestions,
      };

      const savedLocally = saveActivePaper(newPaper);
      if (!savedLocally) {
        setError(
          "Could not save paper to browser storage (storage quota full). Clear old papers in Question Papers history."
        );
      }
      markTrialPaperGenerated(activeInstitute);
      void syncPaperToFirestore(newPaper, getBranding());
      setGeneratedPaper(newPaper);
      setMobileStudioTab("preview");
    } catch (err) {
      setCanRegenerate(true);
      const message =
        err instanceof Error && err.name === "AbortError"
          ? "Stage 2 timed out (25s). Please tap Retry."
          : err instanceof Error && err.message
          ? err.message
          : "Network error while generating questions. Please tap Retry.";
      setError(message);
    } finally {
      if (currentTimeoutId !== null) {
        window.clearTimeout(currentTimeoutId);
      }
      setLoading(false);
      setLoadingStatus("");
    }
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    void runGeneration();
  };

  const handleAttachDiagram = (dataUrl: string) => {
    if (!diagramTarget || !generatedPaper) return;
    const updatedPaper: Paper = {
      ...generatedPaper,
      questions: generatedPaper.questions.map((q) =>
        q.id === diagramTarget.questionId
          ? { ...q, diagram_data_url: dataUrl, has_diagram: true }
          : q
      ),
    };
    setGeneratedPaper(updatedPaper);
    saveActivePaper(updatedPaper);
    void syncPaperToFirestore(updatedPaper, getBranding());
    setDiagramTarget(null);
  };

  const handleRemoveDiagram = (questionId: string) => {
    if (!generatedPaper) return;
    const updatedPaper: Paper = {
      ...generatedPaper,
      questions: generatedPaper.questions.map((q) => {
        if (q.id !== questionId) return q;
        const next = { ...q };
        delete next.diagram_data_url;
        delete next.has_diagram;
        return next;
      }),
    };
    setGeneratedPaper(updatedPaper);
    saveActivePaper(updatedPaper);
    void syncPaperToFirestore(updatedPaper, getBranding());
  };

  const activeStep: 1 | 2 | 3 = generatedPaper
    ? 3
    : rawText.trim().length > 0
    ? 2
    : sourceFiles.length > 0
    ? 2
    : 1;

  return (
    <AppShell pageTitle={tNav.createPaper}>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        {/* Header */}
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#1E2240] dark:text-white">
              {tNav.createPaper}
            </h1>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-200">
              {locale === "ml"
                ? "പാഠപുസ്തക പേജുകളുടെ ഫോട്ടോയോ നോട്ടുകളോ നൽകി മിനിറ്റുകൾക്കുള്ളിൽ ചോദ്യപേപ്പർ തയ്യാറാക്കാം."
                : "Upload textbook pages, handwritten notes, or syllabus topics to build structured question papers."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleLoadSamplePaper("scert")}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-400/40 dark:bg-indigo-950/60 dark:text-indigo-200 dark:hover:bg-indigo-900/60"
            >
              <BookOpen className="h-3.5 w-3.5" />
              {locale === "ml" ? "സാമ്പിൾ പേപ്പർ നോക്കുക" : "Try Sample Paper"}
            </button>
            <Link
              href="/paper"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5E7F5] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E2240] hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white dark:hover:bg-white/10"
            >
              <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
              {tNav.printablePapers}
            </Link>
          </div>
        </div>

        {/* Simple 3-Step Indicator */}
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-[#E5E7F5] bg-white px-4 py-2.5 text-xs shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
          {[
            { num: 1, label: locale === "ml" ? "1. ഭാഗം തിരഞ്ഞെടുക്കുക" : "1. Crop Area" },
            { num: 2, label: locale === "ml" ? "2. ടെക്സ്റ്റ് പരിശോധിക്കുക" : "2. Check Text" },
            { num: 3, label: locale === "ml" ? "3. പേപ്പർ നിർമ്മിക്കുക" : "3. Create Paper" },
          ].map((step, idx) => {
            const isCurrent = activeStep === step.num;
            const isDone = activeStep > step.num;
            return (
              <React.Fragment key={step.num}>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold transition ${
                    isCurrent
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white"
                      : isDone
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  }`}
                >
                  {isDone && <Check className="h-3 w-3" />}
                  {step.label}
                </span>
                {idx < 2 && (
                  <span className="text-slate-300 dark:text-slate-600">→</span>
                )}
              </React.Fragment>
            );
          })}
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

        {hasUnconfiguredCourseScope(activeInstitute) && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/80 px-4 py-2.5 text-xs text-slate-800 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-slate-100">
            <span>
              <strong>Customize Your Courses:</strong> Showing default Kerala
              core presets. Enable only the exams your institute teaches.
            </span>
            <div className="flex items-center gap-2">
              <Link
                href="/settings?tab=courses"
                className="rounded-md bg-[#2563EB] px-3 py-1 font-semibold text-white hover:bg-blue-700"
              >
                Configure Courses →
              </Link>
              <button
                type="button"
                onClick={() => {
                  const updated = {
                    ...activeInstitute,
                    courseOnboardingDismissed: true,
                    updatedAt: new Date().toISOString(),
                  };
                  upsertInstituteLocal(updated);
                  setActiveInstitute(updated);
                  void syncInstituteToFirestore(updated);
                }}
                className="rounded px-2 py-1 text-slate-500 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-2 gap-1.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setStudioMode("lightning")}
              className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                studioMode === "lightning"
                  ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                  : "bg-slate-50 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
              }`}
            >
              <Zap
                className={`h-4 w-4 ${
                  studioMode === "lightning" ? "text-[#F59E0B]" : "text-slate-500"
                }`}
              />
              <span>Lightning Quiz</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopVoiceDictation();
                setStudioMode("segregate");
              }}
              className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                studioMode === "segregate"
                  ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                  : "bg-slate-50 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
              }`}
            >
              <Layers
                className={`h-4 w-4 ${
                  studioMode === "segregate" ? "text-[#F59E0B]" : "text-slate-500"
                }`}
              />
              <span>Segregate Notes</span>
            </button>
          </div>

          <div className="flex items-center gap-2 px-1">
            <span className="hidden text-[11px] text-slate-500 dark:text-slate-300 md:inline">
              {studioMode === "lightning"
                ? "1-shot exam paper & online quiz generator"
                : "Organize 1–8 study pages into Vault, Flashcards & Revision PDF"}
            </span>
            <Link
              href="/notes"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#2563EB]" />
              <BookMarked className="hidden" />
              <span>Knowledge Vault</span>
            </Link>
          </div>
        </div>

        {studioMode === "segregate" ? (
          <SegregateNotesPanel />
        ) : (
        <div className="space-y-4">
          {/* Mobile Step Switcher (< lg) */}
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#E5E7F5] bg-white p-1.5 lg:hidden dark:border-[#2A305C] dark:bg-[#171B36]">
            {[
              {
                id: "setup" as const,
                label: locale === "ml" ? "1. സെറ്റപ്പ്" : "1. Setup",
              },
              {
                id: "questions" as const,
                label: locale === "ml" ? "2. ചോദ്യങ്ങൾ" : "2. Questions",
              },
              {
                id: "preview" as const,
                label: locale === "ml" ? "3. പ്രിവ്യൂ" : "3. Preview & Export",
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobileStudioTab(tab.id)}
                className={`min-h-[38px] rounded-xl px-2 py-1 text-[11px] font-semibold transition ${
                  mobileStudioTab === tab.id
                    ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-indigo-50 dark:text-slate-200 dark:hover:bg-white/5"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Builder Form */}
          <form
            onSubmit={handleGenerate}
            className={`${
              mobileStudioTab === "setup" ? "block" : "hidden lg:block"
            } space-y-5 rounded-2xl border border-[#E5E7F5] bg-white p-5 dark:border-[#2A305C] dark:bg-[#171B36] lg:col-span-5`}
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
                      <div className="flex items-stretch gap-3 overflow-x-auto pb-1.5">
                        {sourceFiles.map((file, idx) => {
                          const preview = filePreviews[idx];
                          return (
                            <div
                              key={`${file.name}-${file.size}-${idx}`}
                              className="group relative flex w-36 shrink-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs dark:border-slate-700 dark:bg-slate-900"
                            >
                              <div className="relative aspect-[3/4] w-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                                {preview ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={preview}
                                    alt={`Cutout ${idx + 1}: ${file.name}`}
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
                                  Cutout {idx + 1}
                                </span>

                                {/* Small × Remove Button in Top-Right */}
                                <button
                                  type="button"
                                  onClick={() => removeSourceFile(idx)}
                                  aria-label={`Remove Cutout ${idx + 1}`}
                                  title={`Remove Cutout ${idx + 1}`}
                                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shadow-xs transition hover:bg-red-700"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <div className="border-t border-slate-100 p-1.5 dark:border-slate-800">
                                {isImageFile(file) ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCropModalTarget({
                                        mode: "edit",
                                        index: idx,
                                        file: originalSourceFiles[idx] || file,
                                      })
                                    }
                                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2 py-2 text-xs font-semibold text-[#2563EB] transition hover:bg-blue-100 dark:border-sky-500/30 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60"
                                  >
                                    <Crop className="h-3.5 w-3.5 shrink-0" />
                                    <span>Crop / Edit Area</span>
                                  </button>
                                ) : (
                                  <p className="truncate px-1 py-2 text-center text-[11px] font-medium text-[#0F172A] dark:text-slate-100">
                                    {file.name}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {/* Dashed "+ Add More Pages" Tile */}
                        <button
                          type="button"
                          onClick={() => addMoreInputRef.current?.click()}
                          className="flex w-32 shrink-0 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-violet-300 bg-white/80 p-3 text-center text-violet-700 transition hover:border-violet-500 hover:bg-violet-50 dark:border-violet-500/40 dark:bg-slate-900/70 dark:text-violet-300 dark:hover:bg-violet-500/15"
                        >
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                            <Plus className="h-4 w-4" />
                          </div>
                          <span className="text-[11px] font-semibold leading-tight">
                            + Upload Another Page
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Camera Scan + Add Another Cutout Buttons */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => void openScanner()}
                    className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 ${
                      !originalSourceFiles.some((f) => isImageFile(f))
                        ? "sm:col-span-2"
                        : ""
                    }`}
                  >
                    <Camera className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                    <span>
                      {sourceFiles.length > 0
                        ? "Scan New Photo"
                        : "Scan / Take Photo"}
                    </span>
                  </button>

                  {originalSourceFiles.some((f) => isImageFile(f)) && (
                    <button
                      type="button"
                      onClick={handleAddAnotherCutout}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-4 py-2.5 text-xs font-semibold text-violet-800 transition hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-950/60 dark:text-violet-200 dark:hover:bg-violet-900/60"
                    >
                      <Scissors className="h-4 w-4" />
                      <span>+ Add Another Cutout</span>
                    </button>
                  )}
                </div>

                {/* Primary Single-Button Cloud AI Scan Action */}
                {sourceFiles.some((f) => isImageFile(f)) && (
                  <button
                    type="button"
                    disabled={readingArea}
                    onClick={() => void readCutoutsWithAi(sourceFiles, true)}
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    {readingArea ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>1/2 Reading selected area...</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-4 w-4" />
                        <span>Read Selected Area</span>
                      </>
                    )}
                  </button>
                )}

                {readHint && !readingArea && (
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200">
                    {readHint}
                  </p>
                )}

                {/* Collapsible "Check / Edit Text" Box */}
                {(() => {
                  const hasText = rawText.trim().length > 0;
                  const quality = hasText
                    ? assessOcrTextQuality(rawText)
                    : null;
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => setTextDrawerOpen((prev) => !prev)}
                        className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                            Check / Edit Text
                          </span>
                          {hasText && quality?.ok ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Text ready
                            </span>
                          ) : hasText && quality && !quality.ok ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
                              <AlertCircle className="h-3 w-3 text-amber-600 dark:text-amber-300" />
                              Scan unclear — crop tighter or retake in bright
                              light
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500 dark:text-slate-300">
                              Optional review box
                            </span>
                          )}
                          {hasText && ocrEngineLabel && (
                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              OCR: {ocrEngineLabel}
                            </span>
                          )}
                        </div>
                        {textDrawerOpen ? (
                          <ChevronUp className="h-4 w-4 text-slate-500 dark:text-slate-200 shrink-0" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-500 dark:text-slate-200 shrink-0" />
                        )}
                      </button>

                      {textDrawerOpen && (
                        <div className="border-t border-slate-200 p-3 dark:border-slate-700">
                          <MathEditor
                            rows={5}
                            value={rawText}
                            onChange={setRawText}
                            placeholder="Extracted text appears here after you crop and read an area. You can edit text or insert math/chemistry equations with [fx] before generating..."
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}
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
                <option value="Bilingual">Malayalam + English (Bilingual)</option>
              </select>
            </div>

            {/* Categorized Exam Pattern & Course */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-100">
                  3. Exam Pattern &amp; Course Preset
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAllExams((v) => !v)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                      showAllExams
                        ? "border-[#2563EB] bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-sky-300"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {showAllExams ? "Showing All 26+ Exams" : "Show All 26+ Exams"}
                  </button>
                  <Link
                    href="/settings?tab=courses"
                    className="text-[10px] font-semibold text-[#2563EB] hover:underline dark:text-sky-300"
                  >
                    + Enable more
                  </Link>
                </div>
              </div>

              {/* Category Tabs */}
              {(() => {
                const visibleCategories = getVisibleCategoriesForInstitute(
                  activeInstitute,
                  showAllExams
                );
                const resolvedCategory =
                  visibleCategories.find((c) => c.id === categoryId) ||
                  visibleCategories[0];
                return (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mb-3">
                      {visibleCategories.map((cat) => {
                        const selected = cat.id === resolvedCategory?.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setCategoryId(cat.id);
                              if (cat.courses[0]) {
                                applyPresetSelection(cat.courses[0].id);
                              }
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
                      {(resolvedCategory?.courses || []).map((course) => {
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
                  </>
                );
              })()}

              {/* Collapsible Pattern & Delivery Overrides */}
              <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-800/60">
                <button
                  type="button"
                  onClick={() => setOverridesOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-[#0F172A] dark:text-slate-100"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#2563EB]" />
                    Pattern, Delivery &amp; Section Overrides
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-slate-500 dark:text-slate-300">
                    {deliveryMode === "CBT_NTA_PALETTE"
                      ? "NTA CBT"
                      : deliveryMode === "HYBRID"
                      ? "Hybrid"
                      : "OMR/A4"}{" "}
                    • {timerMode === "SECTIONAL_LOCKED" ? "Sectional" : "Global"}
                    {overridesOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </span>
                </button>

                {overridesOpen && (
                  <div className="space-y-3 border-t border-[#E2E8F0] p-3 dark:border-slate-700">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-300 mb-1">
                          Delivery Mode
                        </label>
                        <select
                          value={deliveryMode}
                          onChange={(e) =>
                            setDeliveryMode(e.target.value as ExamDeliveryMode)
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        >
                          <option value="OMR_PRINT">OMR / A4 Print</option>
                          <option value="CBT_NTA_PALETTE">NTA CBT Palette</option>
                          <option value="HYBRID">Hybrid (CBT + Print)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-300 mb-1">
                          Timer Mode
                        </label>
                        <select
                          value={timerMode}
                          onChange={(e) =>
                            setTimerMode(e.target.value as ExamTimerMode)
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        >
                          <option value="GLOBAL">Global Timer</option>
                          <option value="SECTIONAL_LOCKED">Sectional Locked</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-300 mb-1">
                        CBT Question Types
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: "MCQ", label: "MCQ (Single)" },
                            { id: "MSQ", label: "MSQ (Multi-Key)" },
                            { id: "NUMERICAL_VALUE", label: "Numerical (NVT/TITA)" },
                          ] as const
                        ).map((cbt) => {
                          const active = selectedCbtTypes.includes(cbt.id);
                          return (
                            <button
                              key={cbt.id}
                              type="button"
                              onClick={() => toggleCbtType(cbt.id)}
                              className={`rounded border px-2.5 py-1 text-[11px] font-semibold transition ${
                                active
                                  ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                                  : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              }`}
                            >
                              {cbt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-300 mb-1">
                          Batch Code (Optional)
                        </label>
                        <input
                          type="text"
                          value={batchCode}
                          onChange={(e) => setBatchCode(e.target.value)}
                          placeholder="e.g., MORNING-A"
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-300 mb-1">
                          Qualifying Cutoff %
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={qualifyingPercent}
                          onChange={(e) => setQualifyingPercent(e.target.value)}
                          placeholder="None"
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    {((activeInstitute.branches?.length || 0) > 0 ||
                      (activeInstitute.batches?.length || 0) > 0 ||
                      (activeInstitute.staffMembers?.length || 0) > 0) && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {(activeInstitute.branches?.length || 0) > 0 && (
                          <div>
                            <label className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-300 mb-1">
                              Branch
                            </label>
                            <select
                              value={branchId}
                              onChange={(e) => setBranchId(e.target.value)}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                            >
                              <option value="">All / Unassigned</option>
                              {(activeInstitute.branches || []).map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        {(activeInstitute.batches?.length || 0) > 0 && (
                          <div>
                            <label className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-300 mb-1">
                              Batch
                            </label>
                            <select
                              value={batchId}
                              onChange={(e) => setBatchId(e.target.value)}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                            >
                              <option value="">All / Unassigned</option>
                              {(activeInstitute.batches || []).map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        {(activeInstitute.staffMembers?.length || 0) > 0 && (
                          <div>
                            <label className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-300 mb-1">
                              Faculty
                            </label>
                            <select
                              value={facultyId}
                              onChange={(e) => setFacultyId(e.target.value)}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                            >
                              <option value="">Unassigned</option>
                              {(activeInstitute.staffMembers || []).map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-3 pt-1">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={virtualCalculator}
                          onChange={(e) => setVirtualCalculator(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        <span>Virtual Scientific Calculator</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={Boolean(conditionalBonusUnlock)}
                          onChange={(e) =>
                            setConditionalBonusUnlock(
                              e.target.checked
                                ? activePreset.features.conditionalBonusUnlock || {
                                    baseCount: 130,
                                    bonusCount: 12,
                                  }
                                : undefined
                            )
                          }
                          className="rounded border-slate-300"
                        />
                        <span>Conditional Bonus Unlock (BITSAT)</span>
                      </label>
                    </div>

                    {customSections.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-200 pt-2 dark:border-slate-700">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-300">
                            Sections ({customSections.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => applyPresetSelection(activePreset.id)}
                            className="text-[10px] font-semibold text-[#2563EB] hover:underline"
                          >
                            Reset to Preset
                          </button>
                        </div>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {customSections.map((sec, sIdx) => (
                            <div
                              key={sec.id}
                              className="grid grid-cols-12 items-center gap-1.5 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                            >
                              <span className="col-span-6 truncate font-medium text-[#0F172A] dark:text-white">
                                {sec.name}
                              </span>
                              <input
                                type="number"
                                min={1}
                                value={sec.questionCount}
                                onChange={(e) => {
                                  const val = Math.max(1, Number(e.target.value) || 1);
                                  setCustomSections((prev) =>
                                    prev.map((item, i) =>
                                      i === sIdx ? { ...item, questionCount: val } : item
                                    )
                                  );
                                }}
                                title="Question count"
                                className="col-span-2 rounded border border-slate-200 px-1 py-0.5 text-center text-[11px] dark:border-slate-700 dark:bg-slate-800"
                              />
                              <input
                                type="number"
                                step={0.25}
                                value={sec.marksPerCorrect}
                                onChange={(e) => {
                                  const val = Math.max(0.25, Number(e.target.value) || 1);
                                  setCustomSections((prev) =>
                                    prev.map((item, i) =>
                                      i === sIdx ? { ...item, marksPerCorrect: val } : item
                                    )
                                  );
                                }}
                                title="Marks per correct"
                                className="col-span-2 rounded border border-slate-200 px-1 py-0.5 text-center text-[11px] dark:border-slate-700 dark:bg-slate-800"
                              />
                              <input
                                type="number"
                                step={0.25}
                                min={0}
                                value={Number(
                                  ((sec.penaltyNum || 0) / (sec.penaltyDen || 1)).toFixed(2)
                                )}
                                onChange={(e) => {
                                  const val = Math.max(0, Number(e.target.value) || 0);
                                  setCustomSections((prev) =>
                                    prev.map((item, i) =>
                                      i === sIdx
                                        ? {
                                            ...item,
                                            penaltyNum: Math.round(val * 100),
                                            penaltyDen: 100,
                                          }
                                        : item
                                    )
                                  );
                                }}
                                title="Negative marks"
                                className="col-span-2 rounded border border-slate-200 px-1 py-0.5 text-center text-[11px] dark:border-slate-700 dark:bg-slate-800"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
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

              {/* Subject / PCM Numerical Mode */}
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800/70">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    Subject &amp; Solution Mode
                  </span>
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-300">
                    LaTeX &amp; mhchem enabled
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSubjectMode("general")}
                    className={`min-h-[40px] rounded-md border px-2.5 py-1.5 text-left text-xs transition ${
                      subjectMode === "general"
                        ? "border-[#0F172A] bg-[#0F172A] font-semibold text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    }`}
                  >
                    <span className="block leading-tight">Standard / General</span>
                    <span className="block text-[10px] opacity-80">
                      Concise answer + explanation
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubjectMode("pcm_numerical")}
                    className={`min-h-[40px] rounded-md border px-2.5 py-1.5 text-left text-xs transition ${
                      subjectMode === "pcm_numerical"
                        ? "border-[#0F172A] bg-[#0F172A] font-semibold text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    }`}
                  >
                    <span className="block leading-tight">
                      PCM Numerical Studio
                    </span>
                    <span className="block text-[10px] opacity-80">
                      Given → Formula → Steps → Answer
                    </span>
                  </button>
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

            {/* Online Quiz Integrity Shield Mode */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800/70">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Online Quiz Integrity Mode
                </span>
                <button
                  type="button"
                  onClick={() => setIntegrityModalOpen(true)}
                  className="text-[11px] font-semibold text-[#2563EB] dark:text-sky-300 hover:underline"
                >
                  Configure →
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "practice", label: "Practice" },
                    { id: "strict_mock", label: "Strict Mock" },
                    { id: "proctored", label: "Proctored" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setIntegrityConfig(getDefaultIntegrityConfig(m.id))
                    }
                    className={`min-h-[36px] rounded-md border px-2 py-1 text-[11px] font-bold transition ${
                      integrityConfig.mode === m.id
                        ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    }`}
                  >
                    {m.label}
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
                  readingArea ||
                  trialStatus.isLocked ||
                  !subCheck.active
                }
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 px-4 py-3 text-sm sm:text-xs font-semibold text-white shadow-sm transition hover:from-indigo-700 hover:to-purple-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {readingArea ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>1/2 Reading selected area...</span>
                  </>
                ) : loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {loadingStatus || "2/2 Generating & verifying questions..."}
                    </span>
                  </>
                ) : canRegenerate ? (
                  <>
                    <RefreshCw className="h-4 w-4" />
                    <span>
                      Retry Generating Paper ({count} Qs • {effectiveTotalMarks}
                      m)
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
          <div
            className={`${
              mobileStudioTab !== "setup" ? "block" : "hidden lg:block"
            } lg:col-span-7`}
          >
            {!generatedPaper ? (
              <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-lg border border-dashed border-[#E2E8F0] bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
                <div className="mb-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <FilePlus2 className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-[#0F172A] dark:text-slate-100">
                  Ready to Build Your Exam Paper
                </h2>
                <p className="mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-100 leading-relaxed">
                  Upload a photo or paste topics above to generate your exam
                  paper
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
                      {(() => {
                        const audit = auditPaperDeterministic(
                          generatedPaper.questions,
                          false
                        );
                        if (audit.bilingualQuestions === 0) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => setAuditDrawerOpen(true)}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition ${
                              audit.criticalCount > 0
                                ? "border-red-300 bg-red-50 text-red-800"
                                : audit.warningCount > 0
                                ? "border-amber-300 bg-amber-50 text-amber-800"
                                : "border-emerald-300 bg-emerald-50 text-emerald-800"
                            }`}
                          >
                            <Languages className="h-3.5 w-3.5" />
                            {audit.criticalCount === 0 && audit.warningCount === 0
                              ? "Bilingual Verified"
                              : `Parity: ${audit.criticalCount} Crit · ${audit.warningCount} Warn`}
                          </button>
                        );
                      })()}

                      <button
                        type="button"
                        onClick={() => setLmsExportOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                        Export to LMS
                      </button>

                      <Link
                        href={`/paper?paperId=${encodeURIComponent(
                          generatedPaper.id
                        )}`}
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
                  {generatedPaper.questions.map((q, idx) => {
                    const qLines = getQuestionDisplayLines(q);
                    const expLines = getExplanationDisplayLines(q);
                    return (
                      <div
                        key={q.id}
                        className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-[#0F172A] dark:bg-slate-800 dark:text-slate-100">
                            Q{idx + 1}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setDiagramTarget({
                                  questionId: q.id,
                                  questionNumber: idx + 1,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              <ImagePlus className="h-3 w-3" />
                              {q.diagram_data_url
                                ? "Replace Diagram"
                                : "Attach Diagram"}
                            </button>
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#2563EB] dark:bg-blue-500/15 dark:text-blue-300">
                              {formatQuestionTypeLabel(q.questionType)}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-100">
                              {q.marks || 1} Mark{(q.marks || 1) > 1 ? "s" : ""}
                            </span>
                          </div>
                        </div>

                        <div className="font-malayalam space-y-1 text-sm font-medium text-[#0F172A] dark:text-slate-100">
                          <MathText text={qLines.primary} />
                          {qLines.secondary && (
                            <div className="text-xs font-normal text-slate-600 dark:text-slate-300">
                              <MathText text={qLines.secondary} />
                            </div>
                          )}
                        </div>

                        {q.diagram_data_url && (
                          <div className="diagram-print-box mt-2.5 flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-950">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={q.diagram_data_url}
                              alt={`Question ${idx + 1} diagram`}
                              className="max-h-44 w-auto rounded object-contain bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveDiagram(q.id)}
                              className="ml-auto inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
                          </div>
                        )}

                        {(q.questionType || "mcq") === "mcq" ? (
                          <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {(["A", "B", "C", "D"] as const).map((key) => {
                              const isCorrect = q.correctAnswer === key;
                              const optLines = getOptionDisplayLines(q, key);
                              return (
                                <div
                                  key={key}
                                  className={`font-malayalam rounded-lg border px-3 py-1.5 text-xs ${
                                    isCorrect
                                      ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
                                      : "border-slate-200 bg-slate-50/70 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
                                  }`}
                                >
                                  <div className="flex items-start gap-1.5">
                                    <span className="font-bold shrink-0">
                                      ({key})
                                    </span>
                                    <div className="space-y-0.5 min-w-0">
                                      <MathText text={optLines.primary} inline />
                                      {optLines.secondary && (
                                        <div className="text-[11px] font-normal opacity-80">
                                          <MathText
                                            text={optLines.secondary}
                                            inline
                                          />
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200 font-malayalam">
                            <strong className="block text-[11px] uppercase tracking-wider text-emerald-800 dark:text-emerald-300 mb-1">
                              Model Answer Key
                            </strong>
                            <MathText text={q.correctAnswer} />
                          </div>
                        )}

                        <div className="font-malayalam mt-2.5 space-y-1 text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100">
                          <div>
                            <strong className="text-[#0F172A] dark:text-slate-100">
                              Explanation:
                            </strong>{" "}
                            <MathText text={expLines.primary} inline />
                          </div>
                          {expLines.secondary && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-300">
                              <MathText text={expLines.secondary} inline />
                            </div>
                          )}
                          {Array.isArray(q.solution_steps) &&
                            q.solution_steps.length > 0 && (
                              <div className="mt-2 border-t border-slate-200 pt-2 dark:border-slate-700">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] dark:text-sky-300 mb-1">
                                  Step-by-Step Solution
                                </p>
                                <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-100">
                                  {q.solution_steps.map((step, sIdx) => (
                                    <li key={sIdx}>
                                      <MathText text={step} inline />
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            )}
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
        )}
      </div>

      {/* Full-Screen Free-Form Crop & Rotate Modal */}
      <FreeFormCropModal
        open={Boolean(cropModalTarget)}
        file={cropModalTarget?.file ?? null}
        pageNumber={
          cropModalTarget?.mode === "edit"
            ? cropModalTarget.index + 1
            : sourceFiles.length + 1
        }
        onCancel={handleCancelCrop}
        onConfirm={(croppedFile, rotatedOrig) =>
          void handleCropConfirmed(croppedFile, rotatedOrig)
        }
      />

      {/* Attach Diagram Crop Modal for Generated Questions */}
      <DiagramCropModal
        open={Boolean(diagramTarget)}
        questionNumber={diagramTarget?.questionNumber || 1}
        sourceFiles={originalSourceFiles}
        onCancel={() => setDiagramTarget(null)}
        onConfirm={handleAttachDiagram}
      />

      <ExamIntegritySettingsModal
        key={integrityConfig.mode}
        open={integrityModalOpen}
        totalQuestions={count}
        initialConfig={integrityConfig}
        onClose={() => setIntegrityModalOpen(false)}
        onSave={(cfg) => {
          setIntegrityConfig(cfg);
          setIntegrityModalOpen(false);
        }}
      />

      {/* Desktop Live Camera Capture Modal */}
      {cameraModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/60 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#E2E8F0] bg-white pb-[env(safe-area-inset-bottom)] sm:rounded-2xl sm:pb-0 dark:border-slate-700 dark:bg-slate-900">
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
      <LmsExportModal
        open={lmsExportOpen}
        paper={generatedPaper}
        institute={activeInstitute}
        onClose={() => setLmsExportOpen(false)}
      />

      <BilingualAuditDrawer
        open={auditDrawerOpen}
        paper={generatedPaper}
        institute={activeInstitute}
        onUpdateQuestions={(nextQuestions) => {
          if (!generatedPaper) return;
          const updated: Paper = { ...generatedPaper, questions: nextQuestions };
          setGeneratedPaper(updated);
          saveActivePaper(updated);
          void syncPaperToFirestore(updated, getBranding());
        }}
        onClose={() => setAuditDrawerOpen(false)}
      />
    </AppShell>
  );
}
