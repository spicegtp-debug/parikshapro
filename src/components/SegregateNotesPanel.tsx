"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Camera,
  CheckCircle2,
  FileText,
  FolderOpen,
  GripVertical,
  Layers,
  Loader2,
  Plus,
  RotateCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { isImageFile } from "@/lib/camscanner";
import { saveSegregatedNoteToFirestore } from "@/lib/firestore-service";
import { OcrQualityAssessment } from "@/lib/ocr-quality";
import {
  compressNoteImageToJpeg,
  getPdfPageCount,
  isPdfFile,
  renderPdfPagesToJpegs,
} from "@/lib/pdf-client";
import { getActiveInstitute, getOrCreateInstituteId } from "@/lib/storage";
import { getTrialStatus, markTrialPaperGenerated } from "@/lib/trial";
import {
  ExamLanguage,
  ExtractedNotePage,
  NoteExamTag,
  SegregatedNoteDocument,
} from "@/types/schema";

const MAX_QUEUE_PAGES = 8;

interface QueuedNotePage {
  id: string;
  file: File;
  previewUrl: string;
  sizeKb: number;
  extractedText: string;
  quality?: OcrQualityAssessment;
  extractError?: string;
}

const EXAM_TAG_OPTIONS: NoteExamTag[] = [
  "Kerala PSC",
  "SCERT",
  "NEET",
  "KEAM",
  "Plus Two PCM",
  "General",
];

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function SegregateNotesPanel() {
  const router = useRouter();
  const [pages, setPages] = useState<QueuedNotePage[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [expandedTextId, setExpandedTextId] = useState<string | null>(null);

  const [titleHint, setTitleHint] = useState("");
  const [subjectHint, setSubjectHint] = useState("");
  const [selectedTags, setSelectedTags] = useState<NoteExamTag[]>([
    "Kerala PSC",
  ]);
  const [language, setLanguage] = useState<ExamLanguage>("Bilingual");

  // PDF multi-page picker modal
  const [pdfPicker, setPdfPicker] = useState<{
    file: File;
    totalPages: number;
    selectedPages: number[];
  } | null>(null);
  const [renderingPdfMsg, setRenderingPdfMsg] = useState("");

  // Sequential extract + organize state
  const [processing, setProcessing] = useState(false);
  const [statusLabel, setStatusLabel] = useState("");
  const [countdownLabel, setCountdownLabel] = useState("");
  const [error, setError] = useState("");
  const [savedDocId, setSavedDocId] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    const ref = previewUrlsRef;
    return () => {
      ref.current.forEach((url) => URL.revokeObjectURL(url));
      ref.current = [];
    };
  }, []);

  const toggleExamTag = (tag: NoteExamTag) => {
    setSelectedTags((prev) =>
      prev.includes(tag)
        ? prev.length === 1
          ? prev
          : prev.filter((t) => t !== tag)
        : [...prev, tag]
    );
  };

  const appendCompressedImages = async (imageFiles: File[]) => {
    const remainingSlots = MAX_QUEUE_PAGES - pages.length;
    if (remainingSlots <= 0) {
      setError(`Maximum ${MAX_QUEUE_PAGES} pages allowed in one batch.`);
      return;
    }

    const slice = imageFiles.slice(0, remainingSlots);
    if (imageFiles.length > remainingSlots) {
      setError(
        `Added first ${remainingSlots} page(s). Queue limit is ${MAX_QUEUE_PAGES} pages.`
      );
    }

    const newEntries: QueuedNotePage[] = [];
    for (const rawFile of slice) {
      const compressed = await compressNoteImageToJpeg(rawFile, 0);
      const url = URL.createObjectURL(compressed.file);
      previewUrlsRef.current.push(url);
      newEntries.push({
        id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file: compressed.file,
        previewUrl: url,
        sizeKb: compressed.sizeKb,
        extractedText: "",
      });
    }
    setPages((prev) => [...prev, ...newEntries]);
  };

  const handleFilesSelected = async (incoming: FileList | File[] | null) => {
    setError("");
    setSavedDocId(null);
    if (!incoming || incoming.length === 0) return;

    const remainingSlots = MAX_QUEUE_PAGES - pages.length;
    if (remainingSlots <= 0) {
      setError(`Queue already has ${MAX_QUEUE_PAGES} pages.`);
      return;
    }

    const list = Array.from(incoming);
    const pdfs = list.filter((f) => isPdfFile(f));
    const images = list.filter((f) => isImageFile(f));

    if (images.length > 0) {
      await appendCompressedImages(images);
    }

    if (pdfs.length > 0) {
      const firstPdf = pdfs[0];
      try {
        setRenderingPdfMsg(`Reading "${firstPdf.name}" metadata...`);
        const total = await getPdfPageCount(firstPdf);
        setRenderingPdfMsg("");
        if (total === 1) {
          setRenderingPdfMsg("Rendering PDF page 1/1...");
          const jpegs = await renderPdfPagesToJpegs(firstPdf, [1]);
          setRenderingPdfMsg("");
          await appendCompressedImages(jpegs);
        } else {
          const defaultCount = Math.min(total, MAX_QUEUE_PAGES - pages.length);
          setPdfPicker({
            file: firstPdf,
            totalPages: total,
            selectedPages: Array.from(
              { length: Math.max(1, defaultCount) },
              (_, i) => i + 1
            ),
          });
        }
      } catch (err) {
        setRenderingPdfMsg("");
        setError(
          err instanceof Error
            ? `Failed to read PDF: ${err.message}`
            : "Failed to load PDF file."
        );
      }
    }
  };

  const handleConfirmPdfPages = async () => {
    if (!pdfPicker) return;
    const target = pdfPicker;
    const slots = MAX_QUEUE_PAGES - pages.length;
    const chosen = [...target.selectedPages]
      .sort((a, b) => a - b)
      .slice(0, slots);
    if (chosen.length === 0) {
      setError("Select at least 1 PDF page.");
      return;
    }
    setPdfPicker(null);
    setError("");
    try {
      setRenderingPdfMsg(`Rendering PDF page 0/${chosen.length}...`);
      const rendered = await renderPdfPagesToJpegs(
        target.file,
        chosen,
        (done, total) => {
          setRenderingPdfMsg(`Rendering PDF page ${done}/${total}...`);
        }
      );
      await appendCompressedImages(rendered);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to render selected PDF pages."
      );
    } finally {
      setRenderingPdfMsg("");
    }
  };

  const rotatePage90 = async (index: number) => {
    const item = pages[index];
    if (!item || processing) return;
    try {
      const rotated = await compressNoteImageToJpeg(item.file, 90);
      const nextUrl = URL.createObjectURL(rotated.file);
      previewUrlsRef.current.push(nextUrl);
      URL.revokeObjectURL(item.previewUrl);

      setPages((prev) =>
        prev.map((p, i) =>
          i === index
            ? {
                ...p,
                file: rotated.file,
                previewUrl: nextUrl,
                sizeKb: rotated.sizeKb,
                extractedText: "",
                quality: undefined,
                extractError: undefined,
              }
            : p
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rotate page.");
    }
  };

  const movePage = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to || processing) return;
    setPages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
  };

  const removePage = (index: number) => {
    if (processing) return;
    const item = pages[index];
    if (item) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setPages((prev) => prev.filter((_, i) => i !== index));
  };

  const extractSinglePageWithRetry = async (
    page: QueuedNotePage,
    pageIndex: number
  ): Promise<{
    extractedText: string;
    quality: OcrQualityAssessment;
  }> => {
    const institute = getActiveInstitute();
    const trialStatus = getTrialStatus(institute, new Date());
    const { base64, mimeType } = await compressNoteImageToJpeg(page.file, 0);

    const backoffDelaysSec = [4, 7];

    for (let attempt = 0; attempt <= 2; attempt++) {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
      try {
        const res = await fetch("/api/segregate/extract-page", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            imageBase64: base64,
            mimeType,
            pageIndex,
            language,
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
          extractedText?: string;
          quality?: OcrQualityAssessment;
          retryAfterSeconds?: number;
          message?: string;
        } = {};
        if (raw) {
          try {
            data = JSON.parse(raw) as typeof data;
          } catch {
            data = {};
          }
        }

        if (res.status === 429 && attempt < 2) {
          const waitSec = Math.max(
            backoffDelaysSec[attempt],
            Math.min(12, Math.round(data.retryAfterSeconds || backoffDelaysSec[attempt]))
          );
          for (let sec = waitSec; sec >= 1; sec--) {
            setCountdownLabel(
              `Rate limit pause, retrying Page ${pageIndex + 1} in ${sec}s...`
            );
            await sleepMs(1000);
          }
          setCountdownLabel("");
          continue;
        }

        if (!res.ok) {
          throw new Error(
            data.message ||
              `Page ${pageIndex + 1} extraction failed (HTTP ${res.status}).`
          );
        }

        const extractedText = (data.extractedText || "").trim();
        if (!extractedText) {
          throw new Error(`No readable text found on Page ${pageIndex + 1}.`);
        }

        return {
          extractedText,
          quality: data.quality || {
            ok: true,
            noiseRatio: 0,
            wordCount: extractedText.split(/\s+/).length,
            charCount: extractedText.length,
          },
        };
      } finally {
        window.clearTimeout(timeoutId);
      }
    }

    throw new Error(`Page ${pageIndex + 1} failed after rate-limit retries.`);
  };

  const handleReadAndOrganize = async () => {
    if (pages.length === 0) {
      setError("Add 1 to 8 page images or a PDF first.");
      return;
    }

    setError("");
    setCountdownLabel("");
    setSavedDocId(null);
    setProcessing(true);

    try {
      const updatedPages = [...pages];
      const extractedResults: ExtractedNotePage[] = [];

      // Sequential 1-page-per-request OCR loop (avoids Vercel 4.5MB limit & respects 429 backoff)
      for (let idx = 0; idx < updatedPages.length; idx++) {
        const current = updatedPages[idx];
        setStatusLabel(`Reading page ${idx + 1}/${updatedPages.length}...`);

        if (current.extractedText.trim() && current.quality?.ok) {
          extractedResults.push({
            pageIndex: idx,
            text: current.extractedText.trim(),
            qualityOk: true,
            wordCount: current.quality.wordCount,
          });
          continue;
        }

        try {
          const result = await extractSinglePageWithRetry(current, idx);
          updatedPages[idx] = {
            ...current,
            extractedText: result.extractedText,
            quality: result.quality,
            extractError: undefined,
          };
          setPages([...updatedPages]);
          extractedResults.push({
            pageIndex: idx,
            text: result.extractedText,
            qualityOk: result.quality.ok,
            qualityReason: result.quality.reason,
            wordCount: result.quality.wordCount,
          });
        } catch (pageErr) {
          const msg =
            pageErr instanceof Error
              ? pageErr.message
              : `Page ${idx + 1} failed.`;
          updatedPages[idx] = {
            ...current,
            extractError: msg,
          };
          setPages([...updatedPages]);
          throw new Error(msg);
        }
      }

      setCountdownLabel("");
      setStatusLabel(
        `Organizing ${extractedResults.length} pages into Knowledge Vault...`
      );

      const institute = getActiveInstitute();
      const trialStatus = getTrialStatus(institute, new Date());

      const orgRes = await fetch("/api/segregate/organize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pages: extractedResults.map((p) => ({
            pageIndex: p.pageIndex,
            text: p.text,
          })),
          titleHint: titleHint.trim() || undefined,
          subjectHint: subjectHint.trim() || undefined,
          examTagsHint: selectedTags,
          language,
          instituteId: institute.id || getOrCreateInstituteId(),
          email: institute.email || "",
          subscription: {
            ...institute.subscription,
            trialStartedAt: trialStatus.trialStartedAt,
            trialPapersUsed: trialStatus.papersUsed,
          },
        }),
      });

      const orgRaw = await orgRes.text();
      let orgData: Partial<SegregatedNoteDocument> & {
        message?: string;
        error?: string;
      } = {};
      if (orgRaw) {
        try {
          orgData = JSON.parse(orgRaw) as typeof orgData;
        } catch {
          throw new Error(
            `Unexpected server response while organizing (HTTP ${orgRes.status}).`
          );
        }
      }
      if (!orgRes.ok) {
        throw new Error(
          orgData.message ||
            orgData.error ||
            `Organize failed with HTTP ${orgRes.status}.`
        );
      }

      const noteDoc: SegregatedNoteDocument = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        instituteId: institute.id || getOrCreateInstituteId(),
        title:
          orgData.title ||
          titleHint.trim() ||
          `Study Notes (${extractedResults.length} Pages)`,
        subject: orgData.subject || subjectHint.trim() || "General",
        examTags:
          Array.isArray(orgData.examTags) && orgData.examTags.length > 0
            ? orgData.examTags
            : selectedTags,
        language,
        pageCount: extractedResults.length,
        sourcePages: extractedResults,
        topics: orgData.topics || [],
        timeline: orgData.timeline || [],
        glossary: orgData.glossary || [],
        formulas: orgData.formulas || [],
        comparisonTables: orgData.comparisonTables || [],
        mnemonics: orgData.mnemonics || [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveSegregatedNoteToFirestore(noteDoc);
      markTrialPaperGenerated(institute);
      setSavedDocId(noteDoc.id);
      router.push(`/notes/${encodeURIComponent(noteDoc.id)}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to read and segregate pages."
      );
    } finally {
      setProcessing(false);
      setStatusLabel("");
      setCountdownLabel("");
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Multi-Page Uploader & Settings */}
        <div className="space-y-5 rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Multi-Page Study Material Queue
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-300">
                Add up to {MAX_QUEUE_PAGES} images or a multi-page PDF. Zero
                questions generated until you choose topics.
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-[#0F172A] dark:bg-slate-800 dark:text-white">
              {pages.length}/{MAX_QUEUE_PAGES}
            </span>
          </div>

          {/* Hidden Inputs */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              void handleFilesSelected(e.target.files);
              e.target.value = "";
            }}
            className="hidden"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            multiple
            onChange={(e) => {
              void handleFilesSelected(e.target.files);
              e.target.value = "";
            }}
            className="hidden"
          />

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={processing || pages.length >= MAX_QUEUE_PAGES}
              onClick={() => cameraInputRef.current?.click()}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <Camera className="h-4 w-4 text-[#2563EB]" />
              Take Photo
            </button>
            <button
              type="button"
              disabled={processing || pages.length >= MAX_QUEUE_PAGES}
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <Upload className="h-4 w-4 text-[#2563EB]" />
              Images / PDF
            </button>
          </div>

          {renderingPdfMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-medium text-[#2563EB] dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{renderingPdfMsg}</span>
            </div>
          )}

          {/* Optional Metadata Hints */}
          <div className="space-y-3 border-t border-[#E2E8F0] pt-4 dark:border-slate-800">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-200">
                Chapter / Unit Title (Optional)
              </label>
              <input
                type="text"
                value={titleHint}
                onChange={(e) => setTitleHint(e.target.value)}
                placeholder="e.g., Kerala Renaissance / Electrostatics"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-200">
                  Subject
                </label>
                <input
                  type="text"
                  value={subjectHint}
                  onChange={(e) => setSubjectHint(e.target.value)}
                  placeholder="e.g., Physics / History"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-200">
                  Notes Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as ExamLanguage)}
                  className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="Bilingual">Malayalam + English</option>
                  <option value="Malayalam">Malayalam (മലയാളം)</option>
                  <option value="English">English</option>
                  <option value="Tamil">Tamil</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-200">
                Target Exam Tags
              </label>
              <div className="flex flex-wrap gap-1.5">
                {EXAM_TAG_OPTIONS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleExamTag(tag)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        active
                          ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {countdownLabel && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{countdownLabel}</span>
            </div>
          )}

          <button
            type="button"
            disabled={processing || pages.length === 0}
            onClick={() => void handleReadAndOrganize()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-4 py-3 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-blue-600"
          >
            {processing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{statusLabel || "Processing pages..."}</span>
              </>
            ) : (
              <>
                <Layers className="h-4 w-4 text-[#F59E0B]" />
                <span>
                  Read &amp; Segregate {pages.length || 0} Page
                  {pages.length === 1 ? "" : "s"}
                </span>
              </>
            )}
          </button>

          {savedDocId && (
            <Link
              href={`/notes/${encodeURIComponent(savedDocId)}`}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <BookMarked className="h-4 w-4" />
              Open Segregated Notes Workspace →
            </Link>
          )}
        </div>

        {/* Right: Thumbnail Queue Grid */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Queued Textbook &amp; Note Pages
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-300">
                Drag or tap arrows to reorder pages before segregating. Each
                fact cites its page (`P.1`, `P.2`, ...).
              </p>
            </div>
            <Link
              href="/notes"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#2563EB]" />
              Open Knowledge Vault
            </Link>
          </div>

          {pages.length === 0 ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-[#F8FAFC] p-8 text-center dark:border-slate-700 dark:bg-slate-800/40">
              <div className="mb-3 rounded-full bg-blue-50 p-3 text-[#2563EB] dark:bg-blue-500/20 dark:text-sky-300">
                <FileText className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                No pages queued yet
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-300">
                Upload a multi-page textbook PDF or snap 1–8 study note photos.
                ParikshaPro organizes them into Topics, Chronology Timelines,
                Bilingual Glossary, Formula Vault, Comparison Tables &amp;
                Flashcards.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
              >
                <Plus className="h-4 w-4" />
                Select Images or PDF
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {pages.map((item, idx) => {
                const qualityOk = item.quality?.ok;
                const hasExtracted = Boolean(item.extractedText.trim());
                return (
                  <div
                    key={item.id}
                    draggable={!processing}
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null) {
                        movePage(dragIdx, idx);
                        setDragIdx(null);
                      }
                    }}
                    className="flex flex-col overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-800/70"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-200 dark:bg-slate-900">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        alt={`Page ${idx + 1}`}
                        className="h-full w-full object-contain bg-white"
                      />
                      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-[#0F172A]/90 px-2 py-0.5 text-[11px] font-bold text-white">
                        <GripVertical className="h-3 w-3 opacity-70" />
                        P.{idx + 1}
                      </span>
                      <span className="absolute right-2 bottom-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        {item.sizeKb} KB
                      </span>
                    </div>

                    <div className="space-y-2 p-2.5">
                      {/* OCR Quality Badge */}
                      <div className="flex items-center justify-between gap-1">
                        {item.extractError ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-800">
                            <AlertCircle className="h-3 w-3" />
                            Retry Needed
                          </span>
                        ) : hasExtracted && qualityOk ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            Clean ({item.quality?.wordCount || 0}w)
                          </span>
                        ) : hasExtracted ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                            <AlertCircle className="h-3 w-3" />
                            Low Clarity
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                            Queued
                          </span>
                        )}

                        {hasExtracted && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTextId((curr) =>
                                curr === item.id ? null : item.id
                              )
                            }
                            className="text-[11px] font-semibold text-[#2563EB] hover:underline dark:text-sky-300"
                          >
                            {expandedTextId === item.id ? "Hide Text" : "View Text"}
                          </button>
                        )}
                      </div>

                      {expandedTextId === item.id && hasExtracted && (
                        <textarea
                          rows={4}
                          value={item.extractedText}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setPages((prev) =>
                              prev.map((p) =>
                                p.id === item.id
                                  ? { ...p, extractedText: nextVal }
                                  : p
                              )
                            );
                          }}
                          className="font-malayalam w-full rounded border border-slate-300 bg-white p-2 text-[11px] text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        />
                      )}

                      {/* Controls: Move Left / Move Right / Rotate 90 / Delete */}
                      <div className="flex items-center justify-between gap-1 border-t border-slate-200 pt-2 dark:border-slate-700">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0 || processing}
                            onClick={() => movePage(idx, idx - 1)}
                            title="Move earlier"
                            className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === pages.length - 1 || processing}
                            onClick={() => movePage(idx, idx + 1)}
                            title="Move later"
                            className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={processing}
                            onClick={() => void rotatePage90(idx)}
                            title="Rotate 90°"
                            className="flex h-8 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <RotateCw className="h-3 w-3" />
                            90°
                          </button>
                          <button
                            type="button"
                            disabled={processing}
                            onClick={() => removePage(idx)}
                            title="Delete page"
                            className="flex h-8 w-8 items-center justify-center rounded border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-40 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Multi-Page PDF Page Picker Modal */}
      {pdfPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Select PDF Pages to Import
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-300">
                  {pdfPicker.file.name} • {pdfPicker.totalPages} pages total
                  (up to {MAX_QUEUE_PAGES - pages.length} slots free)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPdfPicker(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="my-4 max-h-64 overflow-y-auto">
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
                {Array.from(
                  { length: pdfPicker.totalPages },
                  (_, i) => i + 1
                ).map((pNum) => {
                  const chosen = pdfPicker.selectedPages.includes(pNum);
                  const maxAllowed = MAX_QUEUE_PAGES - pages.length;
                  return (
                    <button
                      key={pNum}
                      type="button"
                      onClick={() => {
                        setPdfPicker((curr) => {
                          if (!curr) return null;
                          if (curr.selectedPages.includes(pNum)) {
                            return {
                              ...curr,
                              selectedPages: curr.selectedPages.filter(
                                (n) => n !== pNum
                              ),
                            };
                          }
                          if (curr.selectedPages.length >= maxAllowed) {
                            return curr;
                          }
                          return {
                            ...curr,
                            selectedPages: [...curr.selectedPages, pNum],
                          };
                        });
                      }}
                      className={`min-h-[40px] rounded-lg border text-xs font-bold transition ${
                        chosen
                          ? "border-[#2563EB] bg-[#2563EB] text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      }`}
                    >
                      P.{pNum}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Selected: {pdfPicker.selectedPages.length} page(s)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPdfPicker(null)}
                  className="min-h-[40px] rounded-lg border border-slate-300 px-3.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pdfPicker.selectedPages.length === 0}
                  onClick={() => void handleConfirmPdfPages()}
                  className="min-h-[40px] rounded-lg bg-[#0F172A] px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB]"
                >
                  Render Selected Pages
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
