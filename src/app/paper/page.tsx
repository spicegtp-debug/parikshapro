"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  Building2,
  Check,
  Columns2,
  Copy,
  Edit3,
  Eye,
  FileKey2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Grid2x2Check,
  ImagePlus,
  Languages,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  RotateCcw,
  Rows3,
  Save,
  ScanLine,
  Share2,
  ShieldCheck,
  Shuffle,
  Trash2,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import BilingualAuditDrawer from "@/components/BilingualAuditDrawer";
import BrandingModal from "@/components/BrandingModal";
import DiagramCropModal from "@/components/DiagramCropModal";
import ExamIntegritySettingsModal from "@/components/ExamIntegritySettingsModal";
import LmsExportModal from "@/components/LmsExportModal";
import MathEditor from "@/components/MathEditor";
import MathText from "@/components/MathText";
import OmrSheet from "@/components/OmrSheet";
import ShuffledSetsPrintView from "@/components/ShuffledSetsPrintView";
import {
  DeletePaperModal,
  downloadPaperAnswerKey,
  PaperMoreMenuButton,
  PaperPrimaryActionsBar,
  PaperToast,
  RenamePaperModal,
} from "@/components/PaperActionsControl";
import {
  formatPairedText,
  getExplanationDisplayLines,
  getOptionDisplayLines,
  getQuestionDisplayLines,
  hasStructuredBilingualFields,
} from "@/lib/bilingual";
import { normalizeHexColor } from "@/lib/brand-color";
import { auditPaperDeterministic } from "@/lib/bilingual-audit";
import { toInstituteTitleCase } from "@/lib/format";
import { embedZeroWidthFingerprint } from "@/lib/forensic-watermark";
import {
  buildShareableQuizUrl,
  buildWhatsAppShareUrl,
} from "@/lib/share";
import { DEFAULT_BRANDING, DEFAULT_INSTITUTE, DEFAULT_SAMPLE_PAPER } from "@/lib/sample-data";
import {
  duplicateSavedPaper,
  findSavedPaperById,
  getActiveInstitute,
  getActivePaperStrict,
  getBranding,
  getSavedPapers,
  saveActivePaper,
  updateSavedPaper,
} from "@/lib/storage";
import {
  deletePaperFromFirestoreAndLocal,
  fetchPaperFromFirestore,
  syncPaperToFirestore,
} from "@/lib/firestore-service";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import {
  CbtQuestionType,
  ExamIntegrityConfig,
  ExamPaper,
  ExamPassage,
  Institute,
  InstituteBranding,
  OptionKey,
  QuestionItem,
  QuestionType,
} from "@/types/schema";

function PaperPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedPaperId = searchParams.get("paperId")?.trim() || "";
  const requestedView = searchParams.get("view")?.trim() || "";

  const [paper, setPaper] = useState<ExamPaper>(DEFAULT_SAMPLE_PAPER);
  const [loadingPaper, setLoadingPaper] = useState(true);
  const [notFoundPaperId, setNotFoundPaperId] = useState<string | null>(null);
  const [noSavedPapers, setNoSavedPapers] = useState(false);
  const [savedPapers, setSavedPapers] = useState<ExamPaper[]>([]);
  const [branding, setBranding] = useState<InstituteBranding>(DEFAULT_BRANDING);
  const [mode, setMode] = useState<"student" | "teacher" | "omr" | "sets">(
    "student"
  );
  const [columns, setColumns] = useState<1 | 2>(1);
  const [integrityModalOpen, setIntegrityModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftQuestion, setDraftQuestion] = useState<QuestionItem | null>(null);
  const [diagramTarget, setDiagramTarget] = useState<{
    questionId: string;
    questionNumber: number;
  } | null>(null);
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPaperId, setCopiedPaperId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<ExamPaper | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamPaper | null>(null);
  const [deletingPaper, setDeletingPaper] = useState(false);
  const [passageDrawerOpen, setPassageDrawerOpen] = useState(false);
  const [editingPassageId, setEditingPassageId] = useState<string | null>(null);
  const [passageTitleDraft, setPassageTitleDraft] = useState("");
  const [passageContentDraft, setPassageContentDraft] = useState("");
  const [lmsExportOpen, setLmsExportOpen] = useState(false);
  const [auditDrawerOpen, setAuditDrawerOpen] = useState(false);
  const [activeInstitute, setActiveInstitute] =
    useState<Institute>(DEFAULT_INSTITUTE);
  const [traceToken, setTraceToken] = useState<string>("");
  const [toastMsg, setToastMsg] = useState("");
  const [locale] = useUiLocale();
  const tNav = UI_STRINGS[locale].nav;

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? "" : curr));
    }, 2800);
  };

  useEffect(() => {
    let cancelled = false;

    const resolvePaper = async () => {
      const papers = getSavedPapers();
      setSavedPapers(papers);
      setBranding(getBranding());
      setActiveInstitute(getActiveInstitute());
      if (requestedView === "omr") {
        setMode("omr");
      }

      if (requestedPaperId) {
        const activeStrict = getActivePaperStrict();
        const localMatch =
          (activeStrict?.id === requestedPaperId ? activeStrict : null) ||
          findSavedPaperById(requestedPaperId);
        if (localMatch && localMatch.questions.length > 0) {
          saveActivePaper(localMatch, false);
          if (!cancelled) {
            setPaper(localMatch);
            setNotFoundPaperId(null);
            setNoSavedPapers(false);
            setLoadingPaper(false);
          }
          return;
        }

        const cloudRes = await fetchPaperFromFirestore(requestedPaperId);
        if (cancelled) return;
        if (cloudRes?.paper && cloudRes.paper.questions.length > 0) {
          saveActivePaper(cloudRes.paper, false);
          setPaper(cloudRes.paper);
          setBranding(cloudRes.institute);
          setNotFoundPaperId(null);
          setNoSavedPapers(false);
          setLoadingPaper(false);
          return;
        }

        setNotFoundPaperId(requestedPaperId);
        setNoSavedPapers(false);
        setLoadingPaper(false);
        return;
      }

      const activeStrict = getActivePaperStrict();
      const chosen = activeStrict || papers[0] || null;
      if (chosen && chosen.questions.length > 0) {
        setPaper(chosen);
        setNotFoundPaperId(null);
        setNoSavedPapers(false);
      } else {
        setNotFoundPaperId(null);
        setNoSavedPapers(true);
      }
      setLoadingPaper(false);
    };

    const raf = requestAnimationFrame(() => {
      void resolvePaper();
    });

    const onSync = () => {
      void resolvePaper();
    };
    window.addEventListener("parikshapro-branding-updated", onSync);
    window.addEventListener("parikshapro-paper-updated", onSync);
    window.addEventListener("parikshapro-papers-updated", onSync);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-branding-updated", onSync);
      window.removeEventListener("parikshapro-paper-updated", onSync);
      window.removeEventListener("parikshapro-papers-updated", onSync);
    };
  }, [requestedPaperId, requestedView]);

  const totalMarksCalculated = paper.questions.reduce(
    (sum, q) => sum + (q.marks || 1),
    0
  );

  const startEdit = (q: QuestionItem) => {
    setEditingId(q.id);
    setDraftQuestion({
      ...q,
      options: { ...q.options },
      ...(q.correctOptions ? { correctOptions: [...q.correctOptions] } : {}),
      ...(q.numericalAnswer ? { numericalAnswer: { ...q.numericalAnswer } } : {}),
    });
  };

  const handleSavePassage = () => {
    const content = passageContentDraft.trim();
    if (!content) return;
    const nextId = editingPassageId || `passage-${Date.now()}`;
    const existing = paper.passages || {};
    const nextPassages: Record<string, ExamPassage> = {
      ...existing,
      [nextId]: {
        id: nextId,
        title: passageTitleDraft.trim() || `Passage ${Object.keys(existing).length + 1}`,
        content,
      },
    };
    const updatedPaper: ExamPaper = { ...paper, passages: nextPassages };
    setPaper(updatedPaper);
    saveActivePaper(updatedPaper);
    void syncPaperToFirestore(updatedPaper, branding);
    setEditingPassageId(null);
    setPassageTitleDraft("");
    setPassageContentDraft("");
    showToast("Passage saved");
  };

  const handleDeletePassage = (passageId: string) => {
    const nextPassages = { ...(paper.passages || {}) };
    delete nextPassages[passageId];
    const updatedPaper: ExamPaper = {
      ...paper,
      passages: nextPassages,
      questions: paper.questions.map((q) =>
        q.passageId === passageId ? { ...q, passageId: undefined } : q
      ),
    };
    setPaper(updatedPaper);
    saveActivePaper(updatedPaper);
    void syncPaperToFirestore(updatedPaper, branding);
    if (editingPassageId === passageId) {
      setEditingPassageId(null);
      setPassageTitleDraft("");
      setPassageContentDraft("");
    }
    showToast("Passage deleted");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraftQuestion(null);
  };

  const saveEdit = () => {
    if (!draftQuestion) return;
    let syncedQuestion: QuestionItem = { ...draftQuestion };
    if (hasStructuredBilingualFields(syncedQuestion)) {
      const optKeys = ["A", "B", "C", "D"] as const;
      const syncedOptions = { ...syncedQuestion.options };
      if (
        syncedQuestion.options_ml?.length === 4 &&
        syncedQuestion.options_en?.length === 4
      ) {
        optKeys.forEach((k, i) => {
          syncedOptions[k] = formatPairedText(
            syncedQuestion.options_ml?.[i],
            syncedQuestion.options_en?.[i]
          );
        });
      }
      syncedQuestion = {
        ...syncedQuestion,
        question: formatPairedText(
          syncedQuestion.question_ml,
          syncedQuestion.question_en
        ),
        options: syncedOptions,
        answer: syncedQuestion.correctAnswer,
        explanation: formatPairedText(
          syncedQuestion.explanation_ml,
          syncedQuestion.explanation_en
        ),
      };
    }

    const updatedPaper: ExamPaper = {
      ...paper,
      questions: paper.questions.map((q) =>
        q.id === syncedQuestion.id ? syncedQuestion : q
      ),
    };
    setPaper(updatedPaper);
    saveActivePaper(updatedPaper);
    void syncPaperToFirestore(updatedPaper, branding);
    setEditingId(null);
    setDraftQuestion(null);
  };

  const deleteQuestion = (id: string) => {
    if (paper.questions.length <= 1) return;
    const updatedPaper: ExamPaper = {
      ...paper,
      questions: paper.questions.filter((q) => q.id !== id),
    };
    setPaper(updatedPaper);
    saveActivePaper(updatedPaper);
    void syncPaperToFirestore(updatedPaper, branding);
    if (editingId === id) cancelEdit();
  };

  const handleAttachDiagram = (dataUrl: string) => {
    if (!diagramTarget) return;
    const updatedPaper: ExamPaper = {
      ...paper,
      questions: paper.questions.map((q) =>
        q.id === diagramTarget.questionId
          ? { ...q, diagram_data_url: dataUrl, has_diagram: true }
          : q
      ),
    };
    setPaper(updatedPaper);
    saveActivePaper(updatedPaper);
    void syncPaperToFirestore(updatedPaper, branding);
    if (draftQuestion && draftQuestion.id === diagramTarget.questionId) {
      setDraftQuestion({
        ...draftQuestion,
        diagram_data_url: dataUrl,
        has_diagram: true,
      });
    }
    setDiagramTarget(null);
    showToast("Diagram attached");
  };

  const handleRemoveDiagram = (questionId: string) => {
    const updatedPaper: ExamPaper = {
      ...paper,
      questions: paper.questions.map((q) => {
        if (q.id !== questionId) return q;
        const next = { ...q };
        delete next.diagram_data_url;
        delete next.has_diagram;
        return next;
      }),
    };
    setPaper(updatedPaper);
    saveActivePaper(updatedPaper);
    void syncPaperToFirestore(updatedPaper, branding);
    if (draftQuestion && draftQuestion.id === questionId) {
      const nextDraft = { ...draftQuestion };
      delete nextDraft.diagram_data_url;
      delete nextDraft.has_diagram;
      setDraftQuestion(nextDraft);
    }
    showToast("Diagram removed");
  };

  const addBlankQuestion = () => {
    const newQ: QuestionItem = {
      id: `custom-${Date.now()}`,
      questionType: "mcq",
      marks: 1,
      question: "പുതിയ ചോദ്യം ഇവിടെ ടൈപ്പ് ചെയ്യുക / Type new question here...",
      options: {
        A: "Option A",
        B: "Option B",
        C: "Option C",
        D: "Option D",
      },
      correctAnswer: "A",
      explanation: "Add explanation or SCERT reference note here.",
    };
    const updatedPaper: ExamPaper = {
      ...paper,
      questions: [...paper.questions, newQ],
    };
    setPaper(updatedPaper);
    saveActivePaper(updatedPaper);
    void syncPaperToFirestore(updatedPaper, branding);
    startEdit(newQ);
  };

  const loadSamplePaper = () => {
    setPaper(DEFAULT_SAMPLE_PAPER);
    setNotFoundPaperId(null);
    setNoSavedPapers(false);
    saveActivePaper(DEFAULT_SAMPLE_PAPER);
    void syncPaperToFirestore(DEFAULT_SAMPLE_PAPER, branding);
    cancelEdit();
    router.replace(`/paper?paperId=${encodeURIComponent(DEFAULT_SAMPLE_PAPER.id)}`);
  };

  const issueTraceToken = async (
    channel: "PDF_PRINT" | "PDF_SET_ABCD" | "WHATSAPP_SHARE" | "DIGITAL_COPY",
    recipientLabel: string
  ): Promise<string> => {
    if (activeInstitute.leakTrackingEnabled === false) return "";
    try {
      const res = await fetch("/api/security/fingerprints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "owner",
          paperId: paper.id,
          paperTitle: paper.title,
          instituteId: activeInstitute.id,
          recipientLabel,
          exportedBy: branding.instituteName || "Institute Admin",
          channel,
        }),
      });
      if (!res.ok) return "";
      const data = (await res.json()) as { tokenId?: string };
      if (data.tokenId) {
        setTraceToken(data.tokenId);
        return data.tokenId;
      }
    } catch {
      // Non-blocking fallback
    }
    return "";
  };

  const handlePrint = async () => {
    cancelEdit();
    await issueTraceToken("PDF_PRINT", branding.instituteName || "Print Export");
    setTimeout(() => {
      window.print();
    }, 90);
  };

  const handleCopyWatermarkedText = async () => {
    const token = await issueTraceToken(
      "DIGITAL_COPY",
      branding.instituteName || "Digital Text Copy"
    );
    const bodyLines = paper.questions
      .map((q, idx) => {
        const qLine = `${idx + 1}. ${q.question}`;
        if ((q.questionType || "mcq") !== "mcq") return qLine;
        return `${qLine}\n  (A) ${q.options.A}\n  (B) ${q.options.B}\n  (C) ${q.options.C}\n  (D) ${q.options.D}`;
      })
      .join("\n\n");
    const rawText = `${branding.instituteName} — ${paper.title}\n\n${bodyLines}`;
    const finalText = token
      ? embedZeroWidthFingerprint(rawText, token)
      : rawText;
    await navigator.clipboard.writeText(finalText).catch(() => {});
    showToast(
      token
        ? `Copied traced exam text (Ref: ${token})`
        : "Copied exam text to clipboard"
    );
  };

  const handleCopyShareLink = async (targetPaper: ExamPaper = paper) => {
    void syncPaperToFirestore(targetPaper, branding);
    const url = buildShareableQuizUrl(targetPaper, branding);
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiedLink(true);
    setCopiedPaperId(targetPaper.id);
    showToast("Quiz link copied");
    setTimeout(() => {
      setCopiedLink(false);
      setCopiedPaperId(null);
    }, 2500);
  };

  const handleOpenSavedPaper = (target: ExamPaper) => {
    saveActivePaper(target, false);
    setPaper(target);
    setNotFoundPaperId(null);
    setNoSavedPapers(false);
    cancelEdit();
    setHistoryOpen(false);
    router.replace(`/paper?paperId=${encodeURIComponent(target.id)}`);
  };

  const handleDuplicatePaper = (id: string) => {
    const copied = duplicateSavedPaper(id);
    if (copied) {
      setPaper(copied);
      setNotFoundPaperId(null);
      setNoSavedPapers(false);
      setSavedPapers(getSavedPapers());
      void syncPaperToFirestore(copied, branding);
      cancelEdit();
      showToast("Paper duplicated");
      router.replace(`/paper?paperId=${encodeURIComponent(copied.id)}`);
    }
  };

  const handleToggleArchivePaper = (target: ExamPaper) => {
    const nextPublished = target.isPublished === false;
    const updated = updateSavedPaper(target.id, { isPublished: nextPublished });
    if (updated) {
      setSavedPapers(getSavedPapers());
      if (paper.id === updated.id) setPaper(updated);
      void syncPaperToFirestore(updated, branding);
      showToast(nextPublished ? "Paper set active" : "Paper archived");
    }
  };

  const handleSaveRenamePaper = (updates: {
    title: string;
    courseId: string;
    courseName: string;
    pattern: string;
    language: ExamPaper["language"];
  }) => {
    if (!renameTarget) return;
    const updated = updateSavedPaper(renameTarget.id, updates);
    if (updated) {
      setSavedPapers(getSavedPapers());
      if (paper.id === updated.id) setPaper(updated);
      void syncPaperToFirestore(updated, branding);
      showToast("Paper details updated");
    }
    setRenameTarget(null);
  };

  const handleConfirmDeletePaper = async () => {
    if (!deleteTarget) return;
    setDeletingPaper(true);
    try {
      const { remaining } = await deletePaperFromFirestoreAndLocal(
        deleteTarget.id
      );
      setSavedPapers(remaining);
      const nextActive = getActivePaperStrict() || remaining[0] || null;
      if (nextActive) {
        setPaper(nextActive);
        setNotFoundPaperId(null);
        setNoSavedPapers(false);
        router.replace(`/paper?paperId=${encodeURIComponent(nextActive.id)}`);
      } else {
        setNoSavedPapers(true);
        setNotFoundPaperId(null);
        router.replace("/paper");
      }
      cancelEdit();
      setDeleteTarget(null);
      showToast("Paper deleted");
    } finally {
      setDeletingPaper(false);
    }
  };

  const whatsAppUrl = buildWhatsAppShareUrl(paper, branding);

  const mcqQuestions = paper.questions.filter(
    (q) => (q.questionType || "mcq") === "mcq"
  );

  if (loadingPaper) {
    return (
      <AppShell pageTitle="Question Papers">
        <div className="mx-auto flex min-h-[55vh] max-w-4xl flex-col items-center justify-center px-4 py-12 text-center">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-[#0F172A] dark:text-sky-300" />
          <p className="text-sm font-medium text-[#0F172A] dark:text-white">
            Loading Question Paper...
          </p>
        </div>
      </AppShell>
    );
  }

  if (notFoundPaperId || noSavedPapers) {
    return (
      <AppShell pageTitle={tNav.printablePapers}>
        <div className="mx-auto max-w-lg px-4 py-16 text-center">
          <div className="rounded-2xl border border-[#E5E7F5] bg-white p-8 dark:border-[#2A305C] dark:bg-[#171B36]">
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-amber-500" />
            <h1 className="text-base font-bold text-[#1E2240] dark:text-white">
              {notFoundPaperId
                ? locale === "ml"
                  ? "ആവശ്യപ്പെട്ട ചോദ്യപേപ്പർ കണ്ടെത്തിയില്ല"
                  : "Question Paper Not Found"
                : locale === "ml"
                ? "സേവ് ചെയ്ത ചോദ്യപേപ്പറുകൾ ഇല്ല"
                : "No Question Paper Selected"}
            </h1>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-100">
              {notFoundPaperId
                ? locale === "ml"
                  ? `"${notFoundPaperId}" എന്ന പേപ്പർ കണ്ടെത്താനായില്ല.`
                  : `Could not locate saved paper "${notFoundPaperId}".`
                : locale === "ml"
                ? "പുതിയ ടെസ്റ്റ് ഉണ്ടാക്കാം അല്ലെങ്കിൽ സാമ്പിൾ പേപ്പർ തുറക്കാം."
                : "Create a new test or open the sample paper."}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <Link
                href="/create"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white hover:from-indigo-700 hover:to-violet-700"
              >
                <Plus className="h-3.5 w-3.5" />
                {tNav.createPaper}
              </Link>
              <button
                type="button"
                onClick={loadSamplePaper}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7F5] bg-white px-4 py-2 text-xs font-medium text-[#1E2240] hover:bg-indigo-50 dark:border-[#2A305C] dark:bg-[#1E2346] dark:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {locale === "ml" ? "സാമ്പിൾ പേപ്പർ തുറക്കുക" : "Load Sample Paper"}
              </button>
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell pageTitle={tNav.printablePapers}>
      {/* My Exams Pill Switcher: Printable Papers | Online Tests */}
      <div className="no-print border-b border-[#E5E7F5] bg-[#F5F7FF] px-4 py-2 sm:px-6 dark:border-[#2A305C] dark:bg-[#131730]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-[#E5E7F5] bg-white p-1 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
            <Link
              href="/paper"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1 text-xs font-semibold text-white shadow-xs"
            >
              <FileText className="h-3.5 w-3.5" />
              {tNav.printablePapers}
            </Link>
            <Link
              href="/quiz?portal=1"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold text-slate-600 transition hover:text-indigo-900 dark:text-slate-200 dark:hover:text-white"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              {tNav.onlineTests}
            </Link>
          </div>
        </div>
      </div>

      {/* Teacher Control Bar */}
      <div className="no-print sticky top-14 z-10 border-b border-[#E5E7F5] bg-white dark:border-[#2A305C] dark:bg-[#171B36]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6">
          {/* Left: Paper Modes */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] p-0.5 dark:border-[#2A305C] dark:bg-[#131730]">
              <button
                type="button"
                onClick={() => setMode("student")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  mode === "student"
                    ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white"
                    : "text-slate-600 hover:text-indigo-900 dark:text-slate-100 dark:hover:text-white"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                {locale === "ml" ? "വിദ്യാർത്ഥി കോപ്പി" : "Student Copy"}
              </button>
              <button
                type="button"
                onClick={() => setMode("teacher")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  mode === "teacher"
                    ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white"
                    : "text-slate-600 hover:text-indigo-900 dark:text-slate-100 dark:hover:text-white"
                }`}
              >
                <FileKey2 className="h-3.5 w-3.5" />
                {locale === "ml" ? "അധ്യാപക കോപ്പി (ഉത്തരം സഹിതം)" : "Teacher Copy"}
              </button>
              <button
                type="button"
                onClick={() => setMode("omr")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  mode === "omr"
                    ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white"
                    : "text-slate-600 hover:text-indigo-900 dark:text-slate-100 dark:hover:text-white"
                }`}
              >
                <Grid2x2Check className="h-3.5 w-3.5" />
                {tNav.omrSheets} (A4)
              </button>
              <button
                type="button"
                onClick={() => setMode("sets")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  mode === "sets"
                    ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white"
                    : "text-slate-600 hover:text-indigo-900 dark:text-slate-100 dark:hover:text-white"
                }`}
                title="Generate 4 Shuffled Sets (A / B / C / D)"
              >
                <Shuffle className="h-3.5 w-3.5" />
                {locale === "ml" ? "സെറ്റുകൾ A–D" : "Sets A–D"}
              </button>
            </div>

            {mode !== "omr" && mode !== "sets" && (
              <div className="inline-flex rounded-md border border-[#E2E8F0] bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setColumns(1)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition ${
                    columns === 1
                      ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                      : "text-slate-600 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-700"
                  }`}
                  title="Single-column A4 sheet"
                >
                  <Rows3 className="h-3.5 w-3.5" />
                  1-Col
                </button>
                <button
                  type="button"
                  onClick={() => setColumns(2)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition ${
                    columns === 2
                      ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                      : "text-slate-600 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-700"
                  }`}
                  title="Two-column A4 exam sheet"
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  2-Col
                </button>
              </div>
            )}
          </div>

          {/* Right: Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHistoryOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                historyOpen
                  ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                  : "border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Saved ({savedPapers.length})
            </button>

            <button
              type="button"
              onClick={() => setBrandModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <Building2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
              Brand
            </button>

            {mode !== "omr" && mode !== "sets" && (
              <>
                <button
                  type="button"
                  onClick={addBlankQuestion}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                >
                  <Plus className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
                  Add Q
                </button>
                <button
                  type="button"
                  onClick={() => setPassageDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                  title="Manage Comprehension / Case Study Passages"
                >
                  <BookOpen className="h-3.5 w-3.5 text-[#2563EB]" />
                  Passages ({Object.keys(paper.passages || {}).length})
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setMode("sets")}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              title="Generate 4 Shuffled Sets (A / B / C / D) for offline classrooms"
            >
              <Shuffle className="h-3.5 w-3.5 text-[#2563EB]" />
              Generate 4 Shuffled Sets (A / B / C / D)
            </button>

            <button
              type="button"
              onClick={() => setIntegrityModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              title="Configure online exam anti-cheat & proctoring mode"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              {paper.integrityConfig?.mode === "proctored"
                ? "Proctored"
                : paper.integrityConfig?.mode === "practice"
                ? "Practice"
                : "Strict Mock"}
            </button>

            <button
              type="button"
              onClick={loadSamplePaper}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              title="Reset to 5-question Kerala PSC sample"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
              Sample
            </button>

            <button
              type="button"
              onClick={() => void handleCopyShareLink(paper)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#2563EB] hover:bg-blue-50/60 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copied!
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </>
              )}
            </button>

            <PaperMoreMenuButton
              paper={paper}
              onRename={(p) => setRenameTarget(p)}
              onDuplicate={(p) => handleDuplicatePaper(p.id)}
              onToggleArchive={(p) => handleToggleArchivePaper(p)}
              onDownloadKey={(p) => {
                downloadPaperAnswerKey(p);
                showToast("Answer key downloaded");
              }}
              onExportLms={() => setLmsExportOpen(true)}
              onRequestDelete={(p) => setDeleteTarget(p)}
            />

            {(() => {
              const audit = auditPaperDeterministic(paper.questions, false);
              if (audit.bilingualQuestions === 0) return null;
              return (
                <button
                  type="button"
                  onClick={() => setAuditDrawerOpen(true)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition ${
                    audit.criticalCount > 0
                      ? "border-red-300 bg-red-50 text-red-800 hover:bg-red-100"
                      : audit.warningCount > 0
                      ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                      : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  }`}
                  title="Stage 1 + Stage 2 Bilingual Semantic Parity Auditor"
                >
                  <Languages className="h-3.5 w-3.5" />
                  {audit.criticalCount === 0 && audit.warningCount === 0
                    ? "Parity Verified"
                    : `Parity: ${audit.criticalCount} Crit · ${audit.warningCount} Warn`}
                </button>
              );
            })()}

            <button
              type="button"
              onClick={() => setLmsExportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              title="Export to Classplus, AppX, Moodle, EduGorilla, CSV or Excel"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              Export LMS
            </button>

            <Link
              href={`/omr-scan?paperId=${encodeURIComponent(paper.id)}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-200 dark:hover:bg-blue-500/25"
              title="Open Zero-Cost OpenCV Phone Camera OMR Scanner"
            >
              <ScanLine className="h-3.5 w-3.5" />
              Scan OMR
            </Link>

            <button
              type="button"
              onClick={() => void handleCopyWatermarkedText()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              title="Copy questions with invisible zero-width leak-tracer fingerprint"
            >
              <Copy className="h-3.5 w-3.5 text-emerald-600" />
              Copy Traced Text
            </button>

            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </a>

            <Link
              href={`/quiz/${paper.id}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <GraduationCap className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
              Quiz
            </Link>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              <Printer className="h-3.5 w-3.5" />
              {mode === "omr" ? "Print OMR A4" : "Print / Download A4 PDF"}
            </button>
          </div>
        </div>

        {/* Collapsible Saved Paper History Panel */}
        {historyOpen && (
          <div className="border-t border-slate-200 bg-slate-50/90 px-4 py-4 dark:border-slate-800 dark:bg-slate-900/95 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-7xl">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                    Saved Paper History
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-100">
                    Open, duplicate, or manage previously generated exam papers
                    stored in your browser.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDuplicatePaper(paper.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
                  >
                    <Copy className="h-3.5 w-3.5 text-[#F59E0B]" />
                    Save Current as Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryOpen(false)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {savedPapers.map((item) => {
                  const isActive = item.id === paper.id;
                  const isArchived = item.isPublished === false;
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
                        isActive
                          ? "border-[#2563EB] bg-blue-50/50 ring-1 ring-[#2563EB]/30 dark:bg-blue-500/15"
                          : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-slate-600"
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100 line-clamp-2">
                            {item.title}
                          </p>
                          <div className="flex shrink-0 items-center gap-1">
                            {isArchived && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                Archived
                              </span>
                            )}
                            {isActive && (
                              <span className="rounded-full bg-[#2563EB] px-2 py-0.5 text-[10px] font-bold text-white">
                                Active
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {item.courseName || item.pattern} • {item.language} •{" "}
                          {item.questions.length} Qs
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 pt-2.5">
                        <PaperPrimaryActionsBar
                          paper={item}
                          copiedPaperId={copiedPaperId}
                          onOpenA4={(p) => handleOpenSavedPaper(p)}
                          onLaunchQuiz={(p) => {
                            saveActivePaper(p, false);
                            void syncPaperToFirestore(p, branding);
                            router.push(`/quiz/${encodeURIComponent(p.id)}`);
                          }}
                          onShare={(p) => void handleCopyShareLink(p)}
                          onRename={(p) => setRenameTarget(p)}
                          onDuplicate={(p) => handleDuplicatePaper(p.id)}
                          onToggleArchive={(p) => handleToggleArchivePaper(p)}
                          onDownloadKey={(p) => {
                            downloadPaperAnswerKey(p);
                            showToast("Answer key downloaded");
                          }}
                          onRequestDelete={(p) => setDeleteTarget(p)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main A4 Sheet Container */}
      <div className="mx-auto w-full max-w-[230mm] px-3 py-6 sm:px-6 print:max-w-none print:p-0">
        {/* Print Mode Toggle Bar right above A4 preview */}
        {mode !== "omr" && mode !== "sets" && (
          <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-xs">
              <Printer className="h-4 w-4 text-slate-500 dark:text-slate-100" />
              <span className="font-semibold text-[#0F172A] dark:text-slate-100">
                A4 Print Mode:
              </span>
            </div>
            <div className="inline-flex flex-wrap rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMode("student")}
                className={`min-h-[44px] sm:min-h-0 rounded px-3 py-1.5 text-xs font-semibold transition ${
                  mode === "student"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
                }`}
              >
                Student Copy (Questions Only)
              </button>
              <button
                type="button"
                onClick={() => setMode("teacher")}
                className={`min-h-[44px] sm:min-h-0 rounded px-3 py-1.5 text-xs font-semibold transition ${
                  mode === "teacher"
                    ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                    : "text-slate-600 hover:text-[#0F172A] dark:text-slate-100 dark:hover:text-white"
                }`}
              >
                Teacher Copy (With Answer Key &amp; Marking Scheme)
              </button>
            </div>
          </div>
        )}

        {mode === "sets" ? (
          <ShuffledSetsPrintView
            paper={paper}
            branding={branding}
            onClose={() => setMode("student")}
          />
        ) : mode === "omr" ? (
          <div className="space-y-4">
            <div className="no-print mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#4F46E5] text-white">
                  <ScanLine className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    Mobile OMR Answer Sheet Scanner
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-100">
                    Snap filled student OMR sheets after the exam to auto-grade
                    bubbles and push scores to the Rank List.
                  </p>
                </div>
              </div>
              <Link
                href={`/results/${encodeURIComponent(paper.id)}/scan`}
                onClick={() => void syncPaperToFirestore(paper, branding)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
              >
                <ScanLine className="h-3.5 w-3.5 text-[#F59E0B]" />
                Scan OMR Sheet
              </Link>
            </div>
            <OmrSheet paper={paper} branding={branding} />
          </div>
        ) : (
        <div
          className="a4-sheet mx-auto min-h-[297mm] w-full max-w-[210mm] rounded-lg border-2 bg-white p-6 text-slate-900 shadow-sm sm:p-[13mm] print:border-0"
          style={
            {
              "--brand-primary": normalizeHexColor(branding.brandColor),
              borderColor: "var(--brand-primary)",
            } as React.CSSProperties
          }
        >
          {/* Institute White-Label Header */}
          <div
            className="border-b-2 pb-3.5 mb-4"
            style={{ borderColor: "var(--brand-primary)" }}
          >
            <div className="flex items-center justify-between gap-4">
              {/* Left Logo */}
              <div
                className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white"
                style={{ borderColor: "var(--brand-primary)" }}
              >
                {branding.whiteLabelMode && branding.logoBase64 ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={branding.logoBase64}
                    alt={branding.instituteName}
                    className="h-full w-full object-contain p-0.5"
                  />
                ) : branding.whiteLabelMode ? (
                  <Building2
                    className="h-8 w-8"
                    style={{ color: "var(--brand-primary)" }}
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src="/parikshapro-logo.jpg"
                    alt="ParikshaPro"
                    className="h-full w-full object-cover"
                  />
                )}
              </div>

              {/* Center Institute & Exam Info */}
              <div className="flex-1 text-center">
                <h1
                  className="text-xl font-extrabold tracking-tight sm:text-2xl"
                  style={{ color: "var(--brand-primary)" }}
                >
                  {toInstituteTitleCase(branding.instituteName)}
                </h1>
                {branding.subtitle && (
                  <p className="text-xs text-slate-600 mt-0.5">
                    {branding.subtitle}
                  </p>
                )}
                {branding.phone && (
                  <p className="text-[11px] font-medium text-slate-500">
                    Contact: {branding.phone}
                  </p>
                )}
                <p
                  className="mt-1.5 inline-block rounded-md px-3 py-0.5 text-xs font-bold text-white"
                  style={{ backgroundColor: "var(--brand-primary)" }}
                >
                  {branding.examTitle || paper.title}
                </p>
              </div>

              {/* Right Badge */}
              <div className="hidden w-28 shrink-0 text-right sm:block">
                <div
                  className="rounded-lg border px-2 py-1.5 text-center"
                  style={{ borderColor: "var(--brand-primary)" }}
                >
                  <p className="text-[10px] font-semibold uppercase text-slate-500">
                    {paper.courseName ? "Course" : "Pattern"}
                  </p>
                  <p
                    className="text-[11px] font-bold leading-tight"
                    style={{ color: "var(--brand-primary)" }}
                  >
                    {paper.courseName || paper.pattern}
                  </p>
                </div>
              </div>
            </div>

            {/* Exam Metadata Strip */}
            <div
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#0F172A] print:bg-transparent"
              style={{ borderColor: "var(--brand-primary)" }}
            >
              <span>Duration: {branding.durationMinutes} Minutes</span>
              <span>
                Max Marks: {paper.maxMarks || totalMarksCalculated || branding.maxMarks}
              </span>
              <span>Questions: {paper.questions.length}</span>
              <span>
                {(paper.negativeMark ?? (paper.pattern === "Kerala PSC" ? 0.33 : 0)) > 0
                  ? `Marking: +${paper.positiveMark ?? 1} / -${paper.negativeMark ?? 0.33}`
                  : paper.pattern === "Kerala SCERT" ||
                    paper.pattern === "SCERT / School" ||
                    paper.pattern === "School Tuition" ||
                    paper.pattern === "CBSE / ICSE"
                  ? "Board / Tuition Marking (No Neg)"
                  : `Marking: +${paper.positiveMark ?? 1} (No Neg)`}
              </span>
            </div>

            {/* Candidate Info Line (Student Mode) or Teacher Marking Scheme Header */}
            {mode === "student" ? (
              <div className="mt-2.5 grid grid-cols-2 gap-4 text-xs text-slate-700">
                <div className="border-b border-dotted border-slate-400 pb-1">
                  Name: ____________________________________
                </div>
                <div className="border-b border-dotted border-slate-400 pb-1 text-right">
                  Reg No / Roll No: ______________________
                </div>
              </div>
            ) : (
              <div className="mt-2.5 space-y-2">
                <div
                  className="rounded-md border bg-slate-50 px-3 py-1.5 text-center text-xs font-bold uppercase tracking-wider"
                  style={{
                    borderColor: "var(--brand-primary)",
                    color: "var(--brand-primary)",
                  }}
                >
                  Teacher Copy — With Answer Key &amp; Marking Scheme
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-700">
                  <span className="font-semibold text-[#0F172A]">
                    Marking Scheme:
                  </span>
                  <div className="flex flex-wrap gap-2.5">
                    {(
                      [
                        { key: "mcq", label: "MCQ" },
                        { key: "fill_blank", label: "Fill in Blanks" },
                        { key: "short", label: "Short Answer" },
                        { key: "essay", label: "Long / Essay" },
                      ] as const
                    ).map(({ key, label }) => {
                      const items = paper.questions.filter(
                        (q) => (q.questionType || "mcq") === key
                      );
                      if (items.length === 0) return null;
                      const marksSum = items.reduce(
                        (acc, q) => acc + (q.marks || 1),
                        0
                      );
                      return (
                        <span key={key} className="font-medium">
                          {label}: {items.length} Q ({marksSum}m)
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Questions List */}
          <div
            className={
              columns === 2
                ? "print-two-col md:columns-2 md:gap-7 space-y-4"
                : "space-y-4"
            }
          >
            {paper.questions.map((q, idx) => {
              const isEditing = editingId === q.id && draftQuestion !== null;
              const qType = q.questionType || "mcq";

              return (
                <div
                  key={q.id}
                  className="question-block group relative rounded-lg border border-transparent p-2 transition hover:border-slate-200 hover:bg-slate-50/60 print:border-0 print:p-0 print:hover:bg-transparent"
                >
                  {isEditing && draftQuestion ? (
                    <div className="no-print space-y-3 rounded-xl border-2 border-[#2563EB] bg-white p-4 shadow-md">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#2563EB]">
                          Editing Question {idx + 1}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="text-[11px] font-semibold text-slate-600">
                            Format:
                            <select
                              value={draftQuestion.questionType || "mcq"}
                              onChange={(e) => {
                                const nextFmt = e.target.value as QuestionType;
                                setDraftQuestion({
                                  ...draftQuestion,
                                  questionType: nextFmt,
                                  ...(nextFmt !== "mcq"
                                    ? { cbtType: undefined }
                                    : { cbtType: draftQuestion.cbtType || "MCQ" }),
                                });
                              }}
                              className="ml-1.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                            >
                              <option value="mcq">Objective / CBT</option>
                              <option value="fill_blank">Fill in the Blank</option>
                              <option value="short">Short Answer</option>
                              <option value="essay">Long / Essay</option>
                            </select>
                          </label>
                          {(draftQuestion.questionType || "mcq") === "mcq" && (
                            <label className="text-[11px] font-semibold text-slate-600">
                              CBT Mode:
                              <select
                                value={draftQuestion.cbtType || "MCQ"}
                                onChange={(e) => {
                                  const nextCbt = e.target.value as CbtQuestionType;
                                  setDraftQuestion({
                                    ...draftQuestion,
                                    cbtType: nextCbt,
                                    ...(nextCbt === "MSQ" &&
                                    (!draftQuestion.correctOptions ||
                                      draftQuestion.correctOptions.length === 0)
                                      ? {
                                          correctOptions: [
                                            (["A", "B", "C", "D"].includes(
                                              draftQuestion.correctAnswer
                                            )
                                              ? draftQuestion.correctAnswer
                                              : "A") as OptionKey,
                                          ],
                                        }
                                      : {}),
                                    ...(nextCbt === "NUMERICAL_VALUE" &&
                                    !draftQuestion.numericalAnswer
                                      ? {
                                          numericalAnswer: {
                                            value:
                                              Number(draftQuestion.correctAnswer) ||
                                              0,
                                            tolerance: 0,
                                            isIntegerOnly: false,
                                          },
                                        }
                                      : {}),
                                  });
                                }}
                                className="ml-1.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                              >
                                <option value="MCQ">MCQ (Single)</option>
                                <option value="MSQ">MSQ (Multi-Key)</option>
                                <option value="NUMERICAL_VALUE">
                                  Numerical (NVT/TITA)
                                </option>
                              </select>
                            </label>
                          )}
                          {Object.keys(paper.passages || {}).length > 0 && (
                            <label className="text-[11px] font-semibold text-slate-600">
                              Passage:
                              <select
                                value={draftQuestion.passageId || ""}
                                onChange={(e) =>
                                  setDraftQuestion({
                                    ...draftQuestion,
                                    passageId: e.target.value || undefined,
                                  })
                                }
                                className="ml-1.5 max-w-[140px] rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                              >
                                <option value="">None</option>
                                {Object.values(paper.passages || {}).map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.title || p.id}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          {Array.isArray(paper.sections) &&
                            paper.sections.length > 0 && (
                              <label className="text-[11px] font-semibold text-slate-600">
                                Section:
                                <select
                                  value={draftQuestion.sectionId || ""}
                                  onChange={(e) =>
                                    setDraftQuestion({
                                      ...draftQuestion,
                                      sectionId: e.target.value || undefined,
                                    })
                                  }
                                  className="ml-1.5 max-w-[140px] rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                                >
                                  <option value="">Auto</option>
                                  {paper.sections.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                          <label className="text-[11px] font-semibold text-slate-600">
                            Marks:
                            <input
                              type="number"
                              min={0.5}
                              step={0.5}
                              max={50}
                              value={draftQuestion.marks || 1}
                              onChange={(e) =>
                                setDraftQuestion({
                                  ...draftQuestion,
                                  marks: Math.max(0.5, Number(e.target.value) || 1),
                                })
                              }
                              className="ml-1.5 w-14 rounded border border-slate-300 px-1.5 py-0.5 text-xs"
                            />
                          </label>
                        </div>
                      </div>

                      {hasStructuredBilingualFields(draftQuestion) ? (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <MathEditor
                            rows={3}
                            label="Question (Malayalam)"
                            value={draftQuestion.question_ml || ""}
                            onChange={(val) =>
                              setDraftQuestion({
                                ...draftQuestion,
                                question_ml: val,
                              })
                            }
                          />
                          <MathEditor
                            rows={3}
                            label="Question (English)"
                            value={draftQuestion.question_en || ""}
                            onChange={(val) =>
                              setDraftQuestion({
                                ...draftQuestion,
                                question_en: val,
                              })
                            }
                          />
                        </div>
                      ) : (
                        <MathEditor
                          rows={3}
                          label="Question Text"
                          value={draftQuestion.question}
                          onChange={(val) =>
                            setDraftQuestion({
                              ...draftQuestion,
                              question: val,
                            })
                          }
                        />
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Question Diagram (Optional)
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDiagramTarget({
                                questionId: draftQuestion.id,
                                questionNumber: idx + 1,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:border-[#2563EB] hover:text-[#2563EB]"
                          >
                            <ImagePlus className="h-3.5 w-3.5" />
                            {draftQuestion.diagram_data_url
                              ? "Replace Diagram"
                              : "Attach Diagram"}
                          </button>
                          {draftQuestion.diagram_data_url && (
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveDiagram(draftQuestion.id)
                              }
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
                          )}
                        </div>
                      </div>

                      {(draftQuestion.questionType || "mcq") === "mcq" &&
                      draftQuestion.cbtType === "NUMERICAL_VALUE" ? (
                        <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
                          <div>
                            <label className="block text-[10px] font-semibold uppercase text-slate-600 mb-1">
                              Exact Numeric Answer
                            </label>
                            <input
                              type="number"
                              step="any"
                              value={draftQuestion.numericalAnswer?.value ?? 0}
                              onChange={(e) => {
                                const val = Number(e.target.value) || 0;
                                setDraftQuestion({
                                  ...draftQuestion,
                                  correctAnswer: String(val),
                                  numericalAnswer: {
                                    ...(draftQuestion.numericalAnswer || {}),
                                    value: val,
                                  },
                                });
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold uppercase text-slate-600 mb-1">
                              Tolerance (±)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={draftQuestion.numericalAnswer?.tolerance ?? 0}
                              onChange={(e) => {
                                const tol = Math.max(0, Number(e.target.value) || 0);
                                setDraftQuestion({
                                  ...draftQuestion,
                                  numericalAnswer: {
                                    value:
                                      draftQuestion.numericalAnswer?.value ?? 0,
                                    ...(draftQuestion.numericalAnswer || {}),
                                    tolerance: tol,
                                  },
                                });
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                            />
                          </div>
                          <div className="flex items-end pb-1">
                            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                              <input
                                type="checkbox"
                                checked={Boolean(
                                  draftQuestion.numericalAnswer?.isIntegerOnly
                                )}
                                onChange={(e) =>
                                  setDraftQuestion({
                                    ...draftQuestion,
                                    numericalAnswer: {
                                      value:
                                        draftQuestion.numericalAnswer?.value ?? 0,
                                      ...(draftQuestion.numericalAnswer || {}),
                                      isIntegerOnly: e.target.checked,
                                    },
                                  })
                                }
                              />
                              Integer Only
                            </label>
                          </div>
                        </div>
                      ) : (draftQuestion.questionType || "mcq") === "mcq" ? (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {(["A", "B", "C", "D"] as const).map((optKey, optIdx) => {
                            const isMsq = draftQuestion.cbtType === "MSQ";
                            const msqArr = draftQuestion.correctOptions || [];
                            const isSelectedKey = isMsq
                              ? msqArr.includes(optKey)
                              : draftQuestion.correctAnswer === optKey;
                            return (
                            <div
                              key={optKey}
                              className="flex items-start gap-1.5"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (isMsq) {
                                    const exists = msqArr.includes(optKey);
                                    const nextArr = exists
                                      ? msqArr.length > 1
                                        ? msqArr.filter((k) => k !== optKey)
                                        : msqArr
                                      : [...msqArr, optKey].sort();
                                    setDraftQuestion({
                                      ...draftQuestion,
                                      correctOptions: nextArr as OptionKey[],
                                      correctAnswer: nextArr[0] || "A",
                                    });
                                  } else {
                                    setDraftQuestion({
                                      ...draftQuestion,
                                      correctAnswer: optKey,
                                    });
                                  }
                                }}
                                className={`mt-1 h-7 w-7 shrink-0 rounded-md text-xs font-bold ${
                                  isSelectedKey
                                    ? "bg-emerald-600 text-white"
                                    : "bg-slate-200 text-slate-700"
                                }`}
                                title={
                                  isMsq
                                    ? "Toggle correct option (MSQ)"
                                    : "Set as correct answer"
                                }
                              >
                                {optKey}
                              </button>
                              {draftQuestion.options_ml?.length === 4 &&
                              draftQuestion.options_en?.length === 4 ? (
                                <div className="w-full space-y-1">
                                  <input
                                    type="text"
                                    value={draftQuestion.options_ml[optIdx] || ""}
                                    onChange={(e) => {
                                      const nextMl = [
                                        ...(draftQuestion.options_ml || ["", "", "", ""]),
                                      ];
                                      nextMl[optIdx] = e.target.value;
                                      setDraftQuestion({
                                        ...draftQuestion,
                                        options_ml: nextMl,
                                      });
                                    }}
                                    placeholder="Malayalam"
                                    className="font-malayalam min-h-[36px] sm:min-h-0 w-full rounded-md border border-slate-300 px-2 py-1 text-base sm:text-xs focus:border-[#2563EB] focus:outline-none"
                                  />
                                  <input
                                    type="text"
                                    value={draftQuestion.options_en[optIdx] || ""}
                                    onChange={(e) => {
                                      const nextEn = [
                                        ...(draftQuestion.options_en || ["", "", "", ""]),
                                      ];
                                      nextEn[optIdx] = e.target.value;
                                      setDraftQuestion({
                                        ...draftQuestion,
                                        options_en: nextEn,
                                      });
                                    }}
                                    placeholder="English"
                                    className="min-h-[36px] sm:min-h-0 w-full rounded-md border border-slate-300 px-2 py-1 text-base sm:text-xs focus:border-[#2563EB] focus:outline-none"
                                  />
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  value={draftQuestion.options[optKey]}
                                  onChange={(e) =>
                                    setDraftQuestion({
                                      ...draftQuestion,
                                      options: {
                                        ...draftQuestion.options,
                                        [optKey]: e.target.value,
                                      },
                                    })
                                  }
                                  className="font-malayalam min-h-[40px] sm:min-h-0 w-full rounded-md border border-slate-300 px-2.5 py-1 text-base sm:text-xs focus:border-[#2563EB] focus:outline-none"
                                />
                              )}
                            </div>
                          );})}
                        </div>
                      ) : (
                        <MathEditor
                          rows={2}
                          label="Model Answer Key"
                          value={draftQuestion.correctAnswer}
                          onChange={(val) =>
                            setDraftQuestion({
                              ...draftQuestion,
                              correctAnswer: val,
                            })
                          }
                        />
                      )}

                      <div>
                        {draftQuestion.explanation_ml !== undefined &&
                        draftQuestion.explanation_en !== undefined ? (
                          <div className="space-y-2">
                            <span className="block text-[11px] font-semibold text-slate-600">
                              Explanation / Marking Rubric
                            </span>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <MathEditor
                                rows={2}
                                label="Malayalam Explanation"
                                value={draftQuestion.explanation_ml || ""}
                                onChange={(val) =>
                                  setDraftQuestion({
                                    ...draftQuestion,
                                    explanation_ml: val,
                                  })
                                }
                                placeholder="Malayalam explanation"
                              />
                              <MathEditor
                                rows={2}
                                label="English Explanation"
                                value={draftQuestion.explanation_en || ""}
                                onChange={(val) =>
                                  setDraftQuestion({
                                    ...draftQuestion,
                                    explanation_en: val,
                                  })
                                }
                                placeholder="English explanation"
                              />
                            </div>
                          </div>
                        ) : (
                          <MathEditor
                            rows={2}
                            label="Explanation / Marking Rubric"
                            value={draftQuestion.explanation}
                            onChange={(val) =>
                              setDraftQuestion({
                                ...draftQuestion,
                                explanation: val,
                              })
                            }
                          />
                        )}
                      </div>

                      {Array.isArray(draftQuestion.solution_steps) &&
                        draftQuestion.solution_steps.length > 0 && (
                          <MathEditor
                            rows={4}
                            label="PCM Step-by-Step Solution (1 step per line)"
                            value={draftQuestion.solution_steps.join("\n")}
                            onChange={(val) =>
                              setDraftQuestion({
                                ...draftQuestion,
                                solution_steps: val
                                  .split("\n")
                                  .map((line) => line.trim())
                                  .filter(Boolean),
                              })
                            }
                          />
                        )}

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={saveEdit}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          <Save className="h-3.5 w-3.5" />
                          Save Changes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      {/* Hover Edit Controls */}
                      <div className="no-print float-right ml-2 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() =>
                            setDiagramTarget({
                              questionId: q.id,
                              questionNumber: idx + 1,
                            })
                          }
                          className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:border-[#2563EB] hover:text-[#2563EB]"
                          title={
                            q.diagram_data_url
                              ? "Replace diagram"
                              : "Attach diagram"
                          }
                        >
                          <ImagePlus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(q)}
                          className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:border-[#2563EB] hover:text-[#2563EB]"
                          title="Inline edit question"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {paper.questions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => deleteQuestion(q.id)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-red-300 hover:text-red-600"
                            title="Delete question"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Passage Block if linked and first question in consecutive group */}
                      {q.passageId &&
                        paper.passages?.[q.passageId] &&
                        (idx === 0 ||
                          paper.questions[idx - 1]?.passageId !== q.passageId) && (
                          <div className="mb-3 rounded-lg border border-slate-300 bg-slate-50/90 p-3 text-xs text-slate-800 print:bg-transparent">
                            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              {paper.passages[q.passageId].title || "Comprehension Passage"}
                            </p>
                            <div className="leading-relaxed">
                              <MathText text={paper.passages[q.passageId].content} />
                            </div>
                          </div>
                        )}

                      <div className="flex items-start gap-2.5">
                        <span
                          className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded px-1 text-[11px] font-bold text-white"
                          style={{ backgroundColor: "var(--brand-primary)" }}
                        >
                          {idx + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          {(() => {
                            const qLines = getQuestionDisplayLines(q);
                            return (
                              <div className="font-malayalam text-[13px] font-medium text-[#0F172A]">
                                <MathText text={qLines.primary} inline />
                                {(mode === "teacher" ||
                                  paper.pattern === "Kerala SCERT" ||
                                  paper.pattern === "SCERT / School" ||
                                  paper.pattern === "School Tuition" ||
                                  paper.pattern === "CBSE / ICSE" ||
                                  qType !== "mcq" ||
                                  (q.marks !== undefined && q.marks !== 1)) && (
                                  <span className="ml-2 text-[11px] font-semibold text-slate-500">
                                    ({q.marks || 1} mark
                                    {(q.marks || 1) === 1 ? "" : "s"})
                                  </span>
                                )}
                                {qLines.secondary && (
                                  <div className="mt-1 font-sans text-[12px] font-normal text-slate-700">
                                    <MathText text={qLines.secondary} />
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {q.diagram_data_url && (
                            <div className="diagram-print-box my-2 flex items-start justify-center rounded border border-slate-200 bg-white p-1.5 print:border-slate-300">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={q.diagram_data_url}
                                alt={`Question ${idx + 1} diagram`}
                                className="max-h-[55mm] w-auto object-contain bg-white"
                              />
                            </div>
                          )}

                          {qType === "mcq" && q.cbtType === "NUMERICAL_VALUE" ? (
                            mode === "student" ? (
                              <div className="mt-2 rounded border border-dashed border-slate-300 px-2.5 py-1.5 text-xs text-slate-600">
                                Numerical Answer: [ ____________________ ]
                              </div>
                            ) : (
                              <div className="mt-2 rounded border border-emerald-300 bg-emerald-50/70 px-2.5 py-1.5 text-xs text-emerald-950 font-mono">
                                <strong>Numerical Answer:</strong>{" "}
                                {q.numericalAnswer
                                  ? `${q.numericalAnswer.value}${
                                      q.numericalAnswer.tolerance &&
                                      q.numericalAnswer.tolerance > 0
                                        ? ` (± ${q.numericalAnswer.tolerance})`
                                        : ""
                                    }`
                                  : q.correctAnswer}
                              </div>
                            )
                          ) : qType === "mcq" ? (
                            <div
                              className={`mt-1.5 grid gap-x-4 gap-y-1 ${
                                columns === 2
                                  ? "grid-cols-1"
                                  : "grid-cols-1 sm:grid-cols-2"
                              }`}
                            >
                              {(["A", "B", "C", "D"] as const).map((optKey) => {
                                const isAns =
                                  mode === "teacher" &&
                                  (q.cbtType === "MSQ" &&
                                  Array.isArray(q.correctOptions)
                                    ? q.correctOptions.includes(optKey)
                                    : q.correctAnswer === optKey);
                                const optLines = getOptionDisplayLines(
                                  q,
                                  optKey
                                );
                                return (
                                  <div
                                    key={optKey}
                                    className={`font-malayalam text-xs rounded px-1.5 py-0.5 flex items-start gap-1 ${
                                      isAns
                                        ? "bg-emerald-100 font-bold text-emerald-950 border border-emerald-400"
                                        : "text-slate-800"
                                    }`}
                                  >
                                    <span className="font-bold shrink-0">
                                      ({optKey})
                                    </span>
                                    <div className="min-w-0">
                                      <span className="block leading-snug">
                                        <MathText text={optLines.primary} inline />
                                        {!optLines.secondary && isAns && " ✓"}
                                      </span>
                                      {optLines.secondary && (
                                        <span className="block font-sans text-[11px] font-normal text-slate-600 leading-snug">
                                          <MathText
                                            text={optLines.secondary}
                                            inline
                                          />
                                          {isAns && " ✓"}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : qType === "fill_blank" ? (
                            mode === "student" ? (
                              !q.question.includes("_") ? (
                                <div className="mt-2 pt-0.5 text-xs text-slate-600">
                                  Ans: __________________________________________
                                </div>
                              ) : null
                            ) : (
                              <div className="mt-2 rounded border border-emerald-300 bg-emerald-50/70 px-2.5 py-1.5 text-xs text-emerald-950 font-malayalam">
                                <strong>Answer:</strong>{" "}
                                <MathText text={q.correctAnswer} inline />
                              </div>
                            )
                          ) : mode === "student" ? (
                            <div className="mt-2 space-y-2.5 pt-1">
                              {Array.from({
                                length: qType === "essay" ? 4 : 2,
                              }).map((_, lineIdx) => (
                                <div
                                  key={lineIdx}
                                  className="h-4 border-b border-dotted border-slate-300"
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="mt-2 rounded border border-emerald-300 bg-emerald-50/70 p-2 text-xs text-emerald-950 font-malayalam">
                              <strong>Model Answer:</strong>{" "}
                              <MathText text={q.correctAnswer} />
                            </div>
                          )}

                          {mode === "teacher" && (
                            <div
                              className="font-malayalam mt-2 rounded border-l-2 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700"
                              style={{ borderLeftColor: "var(--brand-primary)" }}
                            >
                              {(() => {
                                const expLines = getExplanationDisplayLines(q);
                                return (
                                  <>
                                    <strong className="text-[#0F172A]">
                                      {qType === "mcq"
                                        ? `Answer (${q.correctAnswer}): `
                                        : "Rubric: "}
                                    </strong>
                                    <MathText text={expLines.primary} inline />
                                    {expLines.secondary && (
                                      <div className="mt-0.5 font-sans text-[10.5px] text-slate-600">
                                        <MathText
                                          text={expLines.secondary}
                                          inline
                                        />
                                      </div>
                                    )}
                                    {Array.isArray(q.solution_steps) &&
                                      q.solution_steps.length > 0 && (
                                        <ol className="mt-1.5 list-decimal pl-4 space-y-0.5 text-[11px] text-slate-800 border-t border-slate-200 pt-1">
                                          {q.solution_steps.map((step, sIdx) => (
                                            <li key={sIdx}>
                                              <MathText text={step} inline />
                                            </li>
                                          ))}
                                        </ol>
                                      )}
                                  </>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Answer Key Summary Table in Teacher Mode */}
          {mode === "teacher" && mcqQuestions.length > 0 && (
            <div
              className="question-block mt-6 rounded-lg border bg-slate-50 p-3"
              style={{ borderColor: "var(--brand-primary)" }}
            >
              <h3
                className="text-xs font-bold uppercase tracking-wider mb-2"
                style={{ color: "var(--brand-primary)" }}
              >
                Quick Answer Key Summary
              </h3>
              <div className="flex flex-wrap gap-2">
                {paper.questions.map((q, i) =>
                  (q.questionType || "mcq") === "mcq" ? (
                    <span
                      key={q.id}
                      className="rounded border bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0F172A]"
                      style={{ borderColor: "var(--brand-primary)" }}
                    >
                      Q{i + 1}:{" "}
                      <strong style={{ color: "var(--brand-primary)" }}>
                        {q.correctAnswer}
                      </strong>
                    </span>
                  ) : null
                )}
              </div>
            </div>
          )}

          {/* Subtle Print Footer Watermark */}
          <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-3 text-[10px] text-slate-400">
            <div className="flex items-center gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/parikshapro-logo.jpg"
                alt="ParikshaPro"
                className="h-3.5 w-3.5 rounded-xs object-cover opacity-75"
              />
              <span>
                {traceToken
                  ? embedZeroWidthFingerprint("Powered by ParikshaPro", traceToken)
                  : "Powered by ParikshaPro"}
              </span>
            </div>
            <div className="flex items-center gap-3">
              {traceToken && (
                <span className="font-mono text-[9px] opacity-60">
                  Ref:{traceToken}
                </span>
              )}
              <span>{toInstituteTitleCase(branding.instituteName)}</span>
            </div>
          </div>
        </div>
        )}

        {/* Bottom CTA */}
        <div className="no-print mx-auto mt-6 flex max-w-[210mm] items-center justify-between rounded-lg border border-[#E2E8F0] bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-100">
            <Copy className="h-4 w-4 text-slate-400" />
            <span>
              Want a new question set? Create one from another textbook page or
              topic.
            </span>
          </div>
          <Link
            href="/create"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
          >
            <Plus className="h-3.5 w-3.5" />
            New Paper
          </Link>
        </div>
      </div>

      <BrandingModal
        open={brandModalOpen}
        onClose={() => setBrandModalOpen(false)}
      />

      <RenamePaperModal
        paper={renameTarget}
        onCancel={() => setRenameTarget(null)}
        onSave={handleSaveRenamePaper}
      />

      <DeletePaperModal
        paper={deleteTarget}
        deleting={deletingPaper}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDeletePaper()}
      />

      <DiagramCropModal
        open={Boolean(diagramTarget)}
        questionNumber={diagramTarget?.questionNumber || 1}
        sourceFiles={[]}
        onCancel={() => setDiagramTarget(null)}
        onConfirm={handleAttachDiagram}
      />

      <ExamIntegritySettingsModal
        key={paper.id}
        open={integrityModalOpen}
        totalQuestions={paper.questions.length}
        initialConfig={paper.integrityConfig}
        onClose={() => setIntegrityModalOpen(false)}
        onSave={(cfg: ExamIntegrityConfig) => {
          const updated: ExamPaper = { ...paper, integrityConfig: cfg };
          setPaper(updated);
          saveActivePaper(updated);
          void syncPaperToFirestore(updated, branding);
          setIntegrityModalOpen(false);
          showToast(`Integrity mode set to ${cfg.mode}`);
        }}
      />

      <PaperToast message={toastMsg} />

      <LmsExportModal
        open={lmsExportOpen}
        paper={paper}
        institute={activeInstitute}
        onClose={() => setLmsExportOpen(false)}
      />

      <BilingualAuditDrawer
        open={auditDrawerOpen}
        paper={paper}
        institute={activeInstitute}
        onUpdateQuestions={(nextQuestions) => {
          const updatedPaper: ExamPaper = { ...paper, questions: nextQuestions };
          setPaper(updatedPaper);
          saveActivePaper(updatedPaper);
          void syncPaperToFirestore(updatedPaper, branding);
          showToast("Updated bilingual question parity");
        }}
        onClose={() => setAuditDrawerOpen(false)}
      />

      {passageDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#2563EB]" />
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Comprehension / Case Study Passages
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPassageDrawerOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* Passage Editor */}
              <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-800/70">
                <p className="text-xs font-bold text-[#0F172A] dark:text-white">
                  {editingPassageId ? "Edit Passage" : "Add New Passage"}
                </p>
                <input
                  type="text"
                  value={passageTitleDraft}
                  onChange={(e) => setPassageTitleDraft(e.target.value)}
                  placeholder="Passage Title (e.g., RC Passage 1 / CLAT Legal Case)"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                />
                <MathEditor
                  rows={4}
                  label="Passage Content (Supports LaTeX & Malayalam)"
                  value={passageContentDraft}
                  onChange={setPassageContentDraft}
                  placeholder="Paste reading comprehension, data interpretation notes, or legal scenario..."
                />
                <div className="flex items-center justify-end gap-2">
                  {editingPassageId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPassageId(null);
                        setPassageTitleDraft("");
                        setPassageContentDraft("");
                      }}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-600 dark:text-slate-200"
                    >
                      Cancel Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSavePassage}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {editingPassageId ? "Update Passage" : "Save Passage"}
                  </button>
                </div>
              </div>

              {/* Saved Passages */}
              <div className="space-y-2">
                {Object.values(paper.passages || {}).length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-300">
                    No passages added yet. Add a passage above, then link questions
                    to it via inline question edit.
                  </p>
                ) : (
                  Object.values(paper.passages || {}).map((p) => (
                    <div
                      key={p.id}
                      className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                          {p.title || p.id}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPassageId(p.id);
                              setPassageTitleDraft(p.title || "");
                              setPassageContentDraft(p.content);
                            }}
                            className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePassage(p.id)}
                            className="rounded border border-red-200 px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                      <div className="text-xs text-slate-700 dark:text-slate-200 max-h-28 overflow-y-auto">
                        <MathText text={p.content} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function PaperPage() {
  return (
    <Suspense
      fallback={
        <AppShell pageTitle="Question Papers">
          <div className="mx-auto flex min-h-[55vh] max-w-4xl items-center justify-center px-4 py-12 text-sm text-slate-500 dark:text-slate-100">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading Question Paper...
          </div>
        </AppShell>
      }
    >
      <PaperPageContent />
    </Suspense>
  );
}
