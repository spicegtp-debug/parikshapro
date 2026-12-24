"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArchiveRestore,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Loader2,
  MoreVertical,
  Play,
  Share2,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { EXAM_CATEGORIES, getExamPresetById } from "@/lib/exam-presets";
import { ExamLanguage, Paper } from "@/types/schema";

export function downloadPaperAnswerKey(paper: Paper): void {
  const lines: string[] = [
    `${paper.title}`,
    `Preset: ${paper.courseName || paper.pattern} | Language: ${paper.language} | Questions: ${paper.questions.length}`,
    `Marking: +${paper.markingScheme?.positiveMark ?? paper.positiveMark ?? 1} / -${
      paper.markingScheme?.negativeMark ?? paper.negativeMark ?? 0
    }`,
    "=".repeat(64),
    "",
  ];

  paper.questions.forEach((q, idx) => {
    const qType = q.questionType || "mcq";
    lines.push(`Q${idx + 1}. [${qType.toUpperCase()} | ${q.marks || 1}m] ${q.question}`);
    if (qType === "mcq") {
      lines.push(`Answer: (${q.correctAnswer}) ${q.options[q.correctAnswer as keyof typeof q.options] || ""}`);
    } else {
      lines.push(`Model Answer: ${q.correctAnswer}`);
    }
    if (q.explanation) {
      lines.push(`Explanation / Rubric: ${q.explanation}`);
    }
    lines.push("");
  });

  const blob = new Blob([lines.join("\n")], {
    type: "text/plain;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const slug = paper.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  a.href = url;
  a.download = `${slug || "parikshapro"}-answer-key.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface MoreMenuProps {
  paper: Paper;
  onRename: (paper: Paper) => void;
  onDuplicate: (paper: Paper) => void;
  onToggleArchive: (paper: Paper) => void;
  onDownloadKey: (paper: Paper) => void;
  onExportLms?: (paper: Paper) => void;
  onRequestDelete: (paper: Paper) => void;
  buttonClassName?: string;
}

export function PaperMoreMenuButton({
  paper,
  onRename,
  onDuplicate,
  onToggleArchive,
  onDownloadKey,
  onExportLms,
  onRequestDelete,
  buttonClassName = "",
}: MoreMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const toggleMenu = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) {
      const menuW = 216;
      const menuH = 224;
      const left = Math.max(
        12,
        Math.min(window.innerWidth - menuW - 12, rect.right - menuW)
      );
      const top =
        rect.bottom + menuH + 12 > window.innerHeight
          ? Math.max(12, rect.top - menuH - 6)
          : rect.bottom + 6;
      setPos({ top, left });
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const isArchived = paper.isPublished === false;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggleMenu}
        aria-label={`More actions for ${paper.title}`}
        aria-expanded={open}
        className={`inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded border border-[#E2E8F0] bg-white text-slate-600 hover:bg-slate-50 hover:text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 dark:hover:text-white ${buttonClassName}`}
      >
        <MoreVertical className="h-3.5 w-3.5" />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            style={{ top: pos.top, left: pos.left }}
            className="fixed z-50 w-54 overflow-hidden rounded-lg border border-[#E2E8F0] bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onRename(paper);
              }}
              className="flex min-h-[38px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Edit3 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
              Rename / Edit Details
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onDuplicate(paper);
              }}
              className="flex min-h-[38px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
              Duplicate
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onToggleArchive(paper);
              }}
              className="flex min-h-[38px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {isArchived ? (
                <>
                  <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Set Active (Unarchive)
                </>
              ) : (
                <>
                  <Archive className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  Archive Paper
                </>
              )}
            </button>

            {paper.questions.length > 0 && onExportLms && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onExportLms(paper);
                }}
                className="flex min-h-[38px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Export to Your App / LMS
              </button>
            )}

            {paper.questions.length > 0 && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onDownloadKey(paper);
                }}
                className="flex min-h-[38px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5 text-[#2563EB] dark:text-sky-300" />
                Download Answer Key
              </button>
            )}

            <div className="my-1 border-t border-[#E2E8F0] dark:border-slate-800" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onRequestDelete(paper);
              }}
              className="flex min-h-[38px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Paper
            </button>
          </div>
        </>
      )}
    </>
  );
}

interface PrimaryActionsProps {
  paper: Paper;
  copiedPaperId: string | null;
  onOpenA4: (paper: Paper) => void;
  onLaunchQuiz: (paper: Paper) => void;
  onShare: (paper: Paper) => void;
  onRename: (paper: Paper) => void;
  onDuplicate: (paper: Paper) => void;
  onToggleArchive: (paper: Paper) => void;
  onDownloadKey: (paper: Paper) => void;
  onExportLms?: (paper: Paper) => void;
  onRequestDelete: (paper: Paper) => void;
}

export function PaperPrimaryActionsBar({
  paper,
  copiedPaperId,
  onOpenA4,
  onLaunchQuiz,
  onShare,
  onRename,
  onDuplicate,
  onToggleArchive,
  onDownloadKey,
  onExportLms,
  onRequestDelete,
}: PrimaryActionsProps) {
  return (
    <div className="flex flex-wrap md:flex-nowrap items-center justify-end gap-1.5 whitespace-nowrap">
      <button
        type="button"
        onClick={() => onOpenA4(paper)}
        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
      >
        <FileText className="h-3.5 w-3.5 text-slate-500 dark:text-slate-100" />
        Open A4
      </button>

      <button
        type="button"
        onClick={() => onLaunchQuiz(paper)}
        disabled={paper.isPublished === false}
        title={
          paper.isPublished === false
            ? "Unarchive paper before launching student quiz"
            : "Launch timed mock test"
        }
        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#2563EB] hover:bg-blue-50/60 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700"
      >
        <Play className="h-3.5 w-3.5" />
        Launch Quiz
      </button>

      <Link
        href={`/results/${encodeURIComponent(paper.id)}`}
        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
      >
        <Trophy className="h-3.5 w-3.5 text-[#F59E0B]" />
        Results
      </Link>

      <button
        type="button"
        onClick={() => onShare(paper)}
        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        title={`/quiz/${paper.id}`}
      >
        {copiedPaperId === paper.id ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-600" />
            Copied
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
        buttonClassName="shrink-0"
        onRename={onRename}
        onDuplicate={onDuplicate}
        onToggleArchive={onToggleArchive}
        onDownloadKey={onDownloadKey}
        onExportLms={onExportLms}
        onRequestDelete={onRequestDelete}
      />
    </div>
  );
}

export function DeletePaperModal({
  paper,
  deleting,
  onCancel,
  onConfirm,
}: {
  paper: Paper | null;
  deleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!paper) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/55 p-4">
      <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 border border-red-200 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-400">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                Delete this question paper?
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-100">
                Delete this question paper? This cannot be undone.
              </p>
              <p className="mt-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                {paper.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close delete confirmation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="min-h-[42px] rounded-md border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {deleting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            {deleting ? "Deleting..." : "Delete Paper"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function RenamePaperModal({
  paper,
  onCancel,
  onSave,
}: {
  paper: Paper | null;
  onCancel: () => void;
  onSave: (updates: {
    title: string;
    courseId: string;
    courseName: string;
    pattern: string;
    language: ExamLanguage;
  }) => void;
}) {
  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState("psc-ldc");
  const [language, setLanguage] = useState<ExamLanguage>("Malayalam");

  useEffect(() => {
    if (!paper) return;
    const raf = requestAnimationFrame(() => {
      setTitle(paper.title);
      setCourseId(paper.courseId || "psc-ldc");
      setLanguage(paper.language);
    });
    return () => cancelAnimationFrame(raf);
  }, [paper]);

  if (!paper) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const preset = getExamPresetById(courseId);
    onSave({
      title: title.trim(),
      courseId: preset.id,
      courseName: preset.name,
      pattern: preset.categoryLabel,
      language,
    });
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/55 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-lg border border-[#E2E8F0] bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Edit3 className="h-4 w-4 text-[#2563EB] dark:text-sky-300" />
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              Rename / Edit Paper Details
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-100">
              Paper Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-100">
              Exam Preset
            </label>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {EXAM_CATEGORIES.map((cat) => (
                <optgroup key={cat.id} label={cat.label}>
                  {cat.courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-100">
              Language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as ExamLanguage)}
              className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="Malayalam">Malayalam</option>
              <option value="English">English</option>
              <option value="Tamil">Tamil</option>
              <option value="Bilingual">Bilingual</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[42px] rounded-md border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function PaperToast({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="no-print fixed bottom-20 right-4 z-50 flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0F172A] px-4 py-2.5 text-xs font-semibold text-white shadow-lg md:bottom-6 md:right-6"
    >
      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
      <span>{message}</span>
    </div>
  );
}
