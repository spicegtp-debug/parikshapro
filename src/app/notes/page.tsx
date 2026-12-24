"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookMarked,
  BookOpen,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Layers,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import LmsExportModal from "@/components/LmsExportModal";
import SelectiveTopicQuizModal from "@/components/SelectiveTopicQuizModal";
import { getVisiblePresetsForInstitute } from "@/lib/course-scope";
import {
  deleteSegregatedNote,
  fetchSegregatedNotesForInstitute,
} from "@/lib/firestore-service";
import { getActiveInstitute, getActivePaperStrict } from "@/lib/storage";
import { NoteExamTag, Paper, SegregatedNoteDocument } from "@/types/schema";

const ALL_TAG_FILTERS: Array<"All" | NoteExamTag> = [
  "All",
  "Kerala PSC",
  "SCERT",
  "NEET",
  "KEAM",
  "Plus Two PCM",
  "General",
];

export default function KnowledgeVaultPage() {
  const [notes, setNotes] = useState<SegregatedNoteDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [fromCloud, setFromCloud] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTag, setActiveTag] = useState<"All" | NoteExamTag>("All");
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [megaModalOpen, setMegaModalOpen] = useState(false);
  const [exportPaper, setExportPaper] = useState<Paper | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [visibleTags, setVisibleTags] =
    useState<Array<"All" | NoteExamTag>>(ALL_TAG_FILTERS);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const res = await fetchSegregatedNotesForInstitute();
      const inst = getActiveInstitute();
      const enabledPresets = getVisiblePresetsForInstitute(inst, false);
      const enabledIds = new Set(enabledPresets.map((p) => p.id));
      const dynamicTags = new Set<"All" | NoteExamTag>(["All", "General"]);
      if (enabledIds.has("kerala-psc-omr")) dynamicTags.add("Kerala PSC");
      if (enabledIds.has("ktet-cat1") || enabledIds.has("kerala-psc-omr")) {
        dynamicTags.add("SCERT");
      }
      if (enabledIds.has("neet-ug")) dynamicTags.add("NEET");
      if (enabledIds.has("keam-engg") || enabledIds.has("keam-bpharm")) {
        dynamicTags.add("KEAM");
      }
      if (
        enabledIds.has("jee-main-p1") ||
        enabledIds.has("jee-advanced") ||
        enabledIds.has("keam-engg") ||
        enabledIds.has("neet-ug")
      ) {
        dynamicTags.add("Plus Two PCM");
      }
      for (const note of res.notes) {
        for (const tag of note.examTags) dynamicTags.add(tag);
      }
      const orderedTags = ALL_TAG_FILTERS.filter((t) => dynamicTags.has(t));

      if (!cancelled) {
        setNotes(res.notes);
        setFromCloud(res.fromCloud);
        setVisibleTags(orderedTags);
        setLoading(false);
      }
    };
    void load();

    const onUpdated = () => {
      void load();
    };
    window.addEventListener("parikshapro-notes-updated", onUpdated);
    window.addEventListener("parikshapro-institutes-updated", onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("parikshapro-notes-updated", onUpdated);
      window.removeEventListener("parikshapro-institutes-updated", onUpdated);
    };
  }, []);

  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      if (activeTag !== "All" && !n.examTags.includes(activeTag)) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          n.title.toLowerCase().includes(q) ||
          n.subject.toLowerCase().includes(q) ||
          n.topics.some((t) => t.heading.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [notes, activeTag, searchQuery]);

  const toggleNoteSelect = (noteId: string) => {
    setSelectedNoteIds((prev) =>
      prev.includes(noteId)
        ? prev.filter((id) => id !== noteId)
        : [...prev, noteId]
    );
  };

  const selectedChapters = useMemo(
    () => notes.filter((n) => selectedNoteIds.includes(n.id)),
    [notes, selectedNoteIds]
  );

  const mergedMegaText = useMemo(() => {
    return selectedChapters
      .map((chapter) => {
        const topicsText = chapter.topics
          .map((t) => {
            const subText = t.subtopics
              .map((s) =>
                s.points.map((p) => `- [${p.pageRef}] ${p.text}`).join("\n")
              )
              .join("\n");
            return `### ${t.heading}\n${subText}`;
          })
          .join("\n");
        const formulasText =
          chapter.formulas.length > 0
            ? `\nFormulas:\n${chapter.formulas
                .map((f) => `- ${f.label}: ${f.latex}`)
                .join("\n")}`
            : "";
        return `## Chapter: ${chapter.title} (${chapter.subject})\n${topicsText}${formulasText}`;
      })
      .join("\n\n")
      .slice(0, 12000);
  }, [selectedChapters]);

  const handleDeleteNote = async (noteId: string) => {
    const { remaining } = await deleteSegregatedNote(noteId);
    setNotes(remaining);
    setSelectedNoteIds((prev) => prev.filter((id) => id !== noteId));
    setConfirmDeleteId(null);
  };

  return (
    <AppShell pageTitle="Knowledge Vault">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="flex items-center gap-2">
              <FolderOpen className="h-5 w-5 text-[#2563EB]" />
              <h1 className="text-lg font-bold text-[#0F172A] dark:text-white">
                Institute Knowledge Vault
              </h1>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-200">
                {fromCloud ? "Cloud + Local Synced" : "Local Workspace"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">
              Saved segregated chapters with A4 revision PDFs, flashcards, and
              multi-chapter Mega Revision Mock Test merging.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setExportPaper(getActivePaperStrict())}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              Export to LMS
            </button>
            <Link
              href="/create"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              <Plus className="h-4 w-4" />
              Segregate New Pages
            </Link>
          </div>
        </div>

        {/* Mega Revision Merge Bar (active when 2+ chapters selected) */}
        {selectedChapters.length >= 2 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2563EB]/40 bg-blue-50/90 px-4 py-3 dark:border-sky-500/40 dark:bg-blue-950/60">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 text-[#2563EB] dark:text-sky-300 shrink-0" />
              <div className="text-xs">
                <span className="font-bold text-[#0F172A] dark:text-white">
                  {selectedChapters.length} chapters selected
                </span>{" "}
                <span className="text-slate-600 dark:text-slate-200">
                  ({selectedChapters.map((c) => c.title).join(", ")})
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedNoteIds([])}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setMegaModalOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
              >
                <GraduationCap className="h-4 w-4 text-[#F59E0B]" />
                Merge into Mega Revision Mock Test
              </button>
            </div>
          </div>
        )}

        {/* Search & Exam Tag Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search saved chapters, subjects, or topics..."
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {visibleTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setActiveTag(tag)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  activeTag === tag
                    ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        {/* Chapters Grid */}
        {loading ? (
          <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading Knowledge Vault...
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
            <BookMarked className="mb-3 h-8 w-8 text-slate-400" />
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
              {notes.length === 0
                ? "Your Knowledge Vault is empty"
                : "No chapters match your search/filter"}
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-300">
              Switch to &quot;Segregate Notes&quot; in Create Paper to turn
              multi-page textbook photos or PDFs into organized notes,
              flashcards, and A4 revision handouts.
            </p>
            <Link
              href="/create"
              className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white dark:bg-[#2563EB]"
            >
              <Layers className="h-4 w-4 text-[#F59E0B]" />
              Go to Segregate Notes
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredNotes.map((item) => {
              const checked = selectedNoteIds.includes(item.id);
              const totalPoints = item.topics.reduce(
                (sum, t) =>
                  sum +
                  t.subtopics.reduce((sSum, s) => sSum + s.points.length, 0),
                0
              );

              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between rounded-xl border bg-white p-4 transition dark:bg-slate-900 ${
                    checked
                      ? "border-[#2563EB] ring-1 ring-[#2563EB]/30"
                      : "border-[#E2E8F0] dark:border-slate-800"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex cursor-pointer items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleNoteSelect(item.id)}
                          aria-label={`Select ${item.title} for Mega Revision`}
                          className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#2563EB]"
                        />
                        <div className="min-w-0">
                          <h3 className="font-malayalam text-sm font-bold text-[#0F172A] dark:text-white leading-snug">
                            {item.title}
                          </h3>
                          <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-300">
                            {item.subject} • {item.pageCount} pages
                          </p>
                        </div>
                      </label>

                      {confirmDeleteId === item.id ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleDeleteNote(item.id)}
                            className="rounded bg-red-600 px-2 py-1 text-[10px] font-bold text-white"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded border border-slate-300 px-1.5 py-1 text-[10px] text-slate-600 dark:text-slate-200"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title="Delete chapter"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {item.examTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#F8FAFC] p-2 text-center text-[11px] dark:bg-slate-800/70">
                      <div>
                        <span className="block font-bold text-[#0F172A] dark:text-white">
                          {item.topics.length}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-300">
                          Topics
                        </span>
                      </div>
                      <div>
                        <span className="block font-bold text-[#0F172A] dark:text-white">
                          {totalPoints}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-300">
                          Points
                        </span>
                      </div>
                      <div>
                        <span className="block font-bold text-[#0F172A] dark:text-white">
                          {item.formulas.length + item.glossary.length}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-300">
                          Terms/Form.
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <Link
                      href={`/notes/${encodeURIComponent(item.id)}`}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Open Notes &amp; PDF
                    </Link>
                    <Link
                      href={`/notes/${encodeURIComponent(item.id)}`}
                      className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      title="Flashcards & Quiz"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Mega Revision Mock Test Modal */}
      <SelectiveTopicQuizModal
        open={megaModalOpen}
        titleDefault={`Mega Revision Mock Test (${selectedChapters.length} Chapters)`}
        sourceLabel={`Merged ${selectedChapters.length} chapters: ${selectedChapters
          .map((c) => c.title)
          .join(" + ")}`}
        compiledSourceText={mergedMegaText}
        defaultLanguage={selectedChapters[0]?.language || "Bilingual"}
        onClose={() => setMegaModalOpen(false)}
      />

      <LmsExportModal
        open={Boolean(exportPaper)}
        paper={exportPaper}
        onClose={() => setExportPaper(null)}
      />
    </AppShell>
  );
}
