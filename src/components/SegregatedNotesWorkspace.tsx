"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  Clock,
  Edit3,
  FileText,
  Flame,
  GraduationCap,
  Layers,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Shuffle,
  Sparkles,
  Table2,
  Trash2,
} from "lucide-react";
import MathText from "@/components/MathText";
import SelectiveTopicQuizModal from "@/components/SelectiveTopicQuizModal";
import { normalizeHexColor } from "@/lib/brand-color";
import { saveSegregatedNoteToFirestore } from "@/lib/firestore-service";
import { toInstituteTitleCase } from "@/lib/format";
import { DEFAULT_BRANDING } from "@/lib/sample-data";
import { getBranding } from "@/lib/storage";
import {
  InstituteBranding,
  NoteExamTag,
  NotePoint,
  SegregatedNoteDocument,
} from "@/types/schema";

interface FlashcardItem {
  id: string;
  category: string;
  front: string;
  back: string;
  pageRef: string;
}

const ALL_EXAM_TAGS: NoteExamTag[] = [
  "Kerala PSC",
  "SCERT",
  "NEET",
  "KEAM",
  "Plus Two PCM",
  "General",
];

function matchesQuery(text: string | undefined, q: string): boolean {
  if (!q.trim()) return true;
  return (text || "").toLowerCase().includes(q.trim().toLowerCase());
}

export default function SegregatedNotesWorkspace({
  initialNote,
}: {
  initialNote: SegregatedNoteDocument;
}) {
  const [note, setNote] = useState<SegregatedNoteDocument>(initialNote);
  const [branding, setBranding] = useState<InstituteBranding>(DEFAULT_BRANDING);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  const [viewMode, setViewMode] = useState<
    "workspace" | "print_pdf" | "flashcards"
  >("workspace");
  const [sectionTab, setSectionTab] = useState<
    "all" | "topics" | "timeline" | "glossary" | "formulas" | "tables" | "tips"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [highYieldOnly, setHighYieldOnly] = useState(false);

  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>(() =>
    initialNote.topics.map((t) => t.id)
  );
  const [quizModalOpen, setQuizModalOpen] = useState(false);

  // Inline point editing state
  const [editingPointKey, setEditingPointKey] = useState<string | null>(null);
  const [draftPointText, setDraftPointText] = useState("");
  const [draftPointPageRef, setDraftPointPageRef] = useState("P.1");

  // Flashcard viewer state
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const nextIdRef = useRef(1);
  const [shuffledOrder, setShuffledOrder] = useState<number[] | null>(null);

  useEffect(() => {
    const syncBrand = () => setBranding(getBranding());
    syncBrand();
    window.addEventListener("parikshapro-branding-updated", syncBrand);
    return () =>
      window.removeEventListener("parikshapro-branding-updated", syncBrand);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? "" : curr));
    }, 2600);
  };

  const persistNote = async (nextNote: SegregatedNoteDocument, msg = "Saved to Vault") => {
    setNote(nextNote);
    setSaving(true);
    try {
      await saveSegregatedNoteToFirestore(nextNote);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const toggleTopicSelection = (topicId: string) => {
    setSelectedTopicIds((prev) =>
      prev.includes(topicId)
        ? prev.filter((id) => id !== topicId)
        : [...prev, topicId]
    );
  };

  const compiledSelectedText = useMemo(() => {
    const activeTopics = note.topics.filter((t) =>
      selectedTopicIds.includes(t.id)
    );
    const chosenTopics = activeTopics.length > 0 ? activeTopics : note.topics;

    const lines: string[] = [
      `Chapter: ${note.title} (${note.subject})`,
      ...chosenTopics.map((topic) => {
        const subLines = topic.subtopics
          .map((sub) => {
            const pts = sub.points
              .map((p) => `- [${p.pageRef}] ${p.text}`)
              .join("\n");
            return `  ${sub.heading}:\n${pts}`;
          })
          .join("\n");
        return `## ${topic.heading}\n${subLines}`;
      }),
    ];

    if (note.formulas.length > 0) {
      lines.push(
        "## Formulas:\n" +
          note.formulas
            .map(
              (f) =>
                `- ${f.label}: ${f.latex} (${f.variablesNote}) [${f.pageRef}]`
            )
            .join("\n")
      );
    }
    if (note.glossary.length > 0) {
      lines.push(
        "## Key Terms:\n" +
          note.glossary
            .slice(0, 12)
            .map((g) => `- ${g.term}: ${g.definition} [${g.pageRef}]`)
            .join("\n")
      );
    }
    return lines.join("\n\n");
  }, [note, selectedTopicIds]);

  const flashcards = useMemo<FlashcardItem[]>(() => {
    const items: FlashcardItem[] = [];
    note.glossary.forEach((g, idx) => {
      items.push({
        id: `fc-gl-${idx}`,
        category: "Glossary",
        front: g.term,
        back: g.definition,
        pageRef: g.pageRef,
      });
    });
    note.formulas.forEach((f, idx) => {
      items.push({
        id: `fc-fm-${idx}`,
        category: "Formula Vault",
        front: f.label,
        back: `${f.latex}\n\n${f.variablesNote}`.trim(),
        pageRef: f.pageRef,
      });
    });
    note.timeline.forEach((t, idx) => {
      items.push({
        id: `fc-tl-${idx}`,
        category: "Chronology",
        front: `${t.yearOrDate} — What happened?`,
        back: `${t.event}${t.significance ? `\n\nSignificance: ${t.significance}` : ""}`,
        pageRef: t.pageRef,
      });
    });
    note.topics.forEach((topic, tIdx) => {
      topic.subtopics.forEach((sub, sIdx) => {
        sub.points
          .filter((pt) => pt.highYield)
          .forEach((pt, pIdx) => {
            items.push({
              id: `fc-hy-${tIdx}-${sIdx}-${pIdx}`,
              category: `High-Yield • ${topic.heading}`,
              front: `${sub.heading} — Key Fact`,
              back: pt.text,
              pageRef: pt.pageRef,
            });
          });
      });
    });
    return items;
  }, [note]);

  const orderedFlashcards = useMemo(() => {
    if (!shuffledOrder || shuffledOrder.length !== flashcards.length) {
      return flashcards;
    }
    return shuffledOrder.map((i) => flashcards[i]).filter(Boolean);
  }, [flashcards, shuffledOrder]);

  const activeFlashcard = orderedFlashcards[cardIndex] || orderedFlashcards[0];

  const handleToggleExamTag = (tag: NoteExamTag) => {
    const nextTags = note.examTags.includes(tag)
      ? note.examTags.length === 1
        ? note.examTags
        : note.examTags.filter((t) => t !== tag)
      : [...note.examTags, tag];
    setNote({ ...note, examTags: nextTags });
  };

  const handleTogglePointHighYield = (
    tIdx: number,
    sIdx: number,
    pIdx: number
  ) => {
    const nextTopics = note.topics.map((topic, ti) =>
      ti !== tIdx
        ? topic
        : {
            ...topic,
            subtopics: topic.subtopics.map((sub, si) =>
              si !== sIdx
                ? sub
                : {
                    ...sub,
                    points: sub.points.map((pt, pi) =>
                      pi !== pIdx ? pt : { ...pt, highYield: !pt.highYield }
                    ),
                  }
            ),
          }
    );
    void persistNote({ ...note, topics: nextTopics }, "High-yield updated");
  };

  const handleSavePointEdit = (tIdx: number, sIdx: number, pIdx: number) => {
    const cleaned = draftPointText.trim();
    if (!cleaned) return;
    const nextTopics = note.topics.map((topic, ti) =>
      ti !== tIdx
        ? topic
        : {
            ...topic,
            subtopics: topic.subtopics.map((sub, si) =>
              si !== sIdx
                ? sub
                : {
                    ...sub,
                    points: sub.points.map((pt, pi) =>
                      pi !== pIdx
                        ? pt
                        : {
                            ...pt,
                            text: cleaned,
                            pageRef: draftPointPageRef.trim() || pt.pageRef,
                          }
                    ),
                  }
            ),
          }
    );
    setEditingPointKey(null);
    void persistNote({ ...note, topics: nextTopics }, "Point updated");
  };

  const handleDeletePoint = (tIdx: number, sIdx: number, pIdx: number) => {
    const nextTopics = note.topics.map((topic, ti) =>
      ti !== tIdx
        ? topic
        : {
            ...topic,
            subtopics: topic.subtopics.map((sub, si) =>
              si !== sIdx
                ? sub
                : {
                    ...sub,
                    points: sub.points.filter((_, pi) => pi !== pIdx),
                  }
            ),
          }
    );
    void persistNote({ ...note, topics: nextTopics }, "Point deleted");
  };

  const handleAddPoint = (tIdx: number, sIdx: number) => {
    const seq = nextIdRef.current++;
    const newPt: NotePoint = {
      id: `pt-custom-${seq}`,
      text: "New revision point (click edit to customize)...",
      pageRef: "P.1",
      highYield: false,
    };
    const nextTopics = note.topics.map((topic, ti) =>
      ti !== tIdx
        ? topic
        : {
            ...topic,
            subtopics: topic.subtopics.map((sub, si) =>
              si !== sIdx ? sub : { ...sub, points: [...sub.points, newPt] }
            ),
          }
    );
    const pIdx = note.topics[tIdx].subtopics[sIdx].points.length;
    setNote({ ...note, topics: nextTopics });
    setEditingPointKey(`${tIdx}-${sIdx}-${pIdx}`);
    setDraftPointText(newPt.text);
    setDraftPointPageRef("P.1");
  };

  const handleAddTopic = () => {
    const seq = nextIdRef.current++;
    const newId = `topic-custom-${seq}`;
    const nextTopics = [
      ...note.topics,
      {
        id: newId,
        heading: `Topic ${note.topics.length + 1}`,
        subtopics: [
          {
            id: `sub-custom-${seq}`,
            heading: "Key Points",
            points: [
              {
                id: `pt-custom-${seq}-1`,
                text: "Add study note point here...",
                pageRef: "P.1",
                highYield: false,
              },
            ],
          },
        ],
      },
    ];
    setSelectedTopicIds((prev) => [...prev, newId]);
    void persistNote({ ...note, topics: nextTopics }, "Topic added");
  };

  const brandPrimary = normalizeHexColor(branding.brandColor);

  const filteredTopics = useMemo(() => {
    return note.topics
      .map((topic) => {
        const subtopics = topic.subtopics
          .map((sub) => {
            const points = sub.points.filter((pt) => {
              if (highYieldOnly && !pt.highYield) return false;
              return (
                matchesQuery(pt.text, searchQuery) ||
                matchesQuery(sub.heading, searchQuery) ||
                matchesQuery(topic.heading, searchQuery)
              );
            });
            return { ...sub, points };
          })
          .filter((sub) => sub.points.length > 0);
        return { ...topic, subtopics };
      })
      .filter((topic) => topic.subtopics.length > 0);
  }, [note.topics, searchQuery, highYieldOnly]);

  const printA4Notes = () => {
    setViewMode("print_pdf");
    setTimeout(() => {
      window.print();
    }, 150);
  };

  return (
    <div
      className="mx-auto max-w-6xl space-y-5"
      style={{ "--brand-primary": brandPrimary } as React.CSSProperties}
    >
      {/* Top Action Header (hidden when printing) */}
      <div className="no-print space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/notes"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              title="Back to Knowledge Vault"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <input
                type="text"
                value={note.title}
                onChange={(e) => setNote({ ...note, title: e.target.value })}
                className="font-malayalam w-full bg-transparent text-base font-bold text-[#0F172A] focus:outline-none focus:underline dark:text-white sm:text-lg"
              />
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-300">
                <input
                  type="text"
                  value={note.subject}
                  onChange={(e) =>
                    setNote({ ...note, subject: e.target.value })
                  }
                  className="w-36 rounded border border-transparent bg-transparent px-1 py-0.5 font-medium hover:border-slate-300 focus:border-[#2563EB] focus:outline-none"
                />
                <span>•</span>
                <span>{note.pageCount} Source Pages</span>
                <span>•</span>
                <span>{note.topics.length} Topics</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void persistNote(note)}
              disabled={saving}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5 text-[#2563EB]" />
              )}
              Save
            </button>
            <button
              type="button"
              onClick={printA4Notes}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <Printer className="h-3.5 w-3.5" />
              A4 Revision PDF
            </button>
            <button
              type="button"
              onClick={() => {
                setCardIndex(0);
                setCardFlipped(false);
                setViewMode((m) =>
                  m === "flashcards" ? "workspace" : "flashcards"
                );
              }}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "flashcards"
                  ? "border-[#2563EB] bg-blue-50 text-[#2563EB] dark:bg-blue-500/20 dark:text-sky-200"
                  : "border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Flashcards ({flashcards.length})
            </button>
            <button
              type="button"
              onClick={() => setQuizModalOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              <GraduationCap className="h-4 w-4 text-[#F59E0B]" />
              Quiz ({selectedTopicIds.length || note.topics.length} Topics)
            </button>
          </div>
        </div>

        {/* Exam Tags + View Mode Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300 mr-1">
              Exam Tags:
            </span>
            {ALL_EXAM_TAGS.map((tag) => {
              const active = note.examTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleToggleExamTag(tag)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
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

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { id: "workspace", label: "Interactive Notes" },
                { id: "print_pdf", label: "A4 Preview" },
                { id: "flashcards", label: "Flashcards" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  viewMode === tab.id
                    ? "bg-white text-[#0F172A] shadow-2xs dark:bg-slate-700 dark:text-white"
                    : "text-slate-600 hover:text-[#0F172A] dark:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* FLASHCARDS MODE */}
      {viewMode === "flashcards" && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Active Recall Flashcards
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-300">
                Built from Glossary, Formulas, Timeline dates &amp; High-Yield
                facts with page citations.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const idxs = flashcards.map((_, i) => i);
                  for (let i = idxs.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
                  }
                  setShuffledOrder(idxs);
                  setCardIndex(0);
                  setCardFlipped(false);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <Shuffle className="h-3.5 w-3.5" />
                Shuffle
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Flashcard Sheet
              </button>
            </div>
          </div>

          {activeFlashcard ? (
            <div className="no-print mx-auto max-w-2xl space-y-4">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setCardFlipped((f) => !f)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setCardFlipped((f) => !f);
                  }
                }}
                className="cursor-pointer rounded-2xl border-2 border-[#E2E8F0] bg-white p-8 shadow-sm transition hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900 min-h-[260px] flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#2563EB] dark:bg-blue-500/20 dark:text-sky-200">
                    {activeFlashcard.category}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-[#0F172A] dark:bg-slate-800 dark:text-slate-100">
                    [{activeFlashcard.pageRef}]
                  </span>
                </div>

                <div className="my-6 text-center font-malayalam">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {cardFlipped ? "Answer / Explanation" : "Prompt / Term (Tap to Flip)"}
                  </p>
                  <div className="text-base sm:text-lg font-semibold text-[#0F172A] dark:text-white">
                    <MathText
                      text={
                        cardFlipped
                          ? activeFlashcard.back
                          : activeFlashcard.front
                      }
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    Card {cardIndex + 1} of {orderedFlashcards.length}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#2563EB] dark:text-sky-300">
                    <RotateCcw className="h-3.5 w-3.5" />
                    Tap to flip
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={cardIndex === 0}
                  onClick={() => {
                    setCardIndex((i) => Math.max(0, i - 1));
                    setCardFlipped(false);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-semibold text-[#0F172A] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => setCardFlipped((f) => !f)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#0F172A] px-5 text-xs font-semibold text-white dark:bg-[#2563EB]"
                >
                  {cardFlipped ? "Show Front" : "Reveal Answer"}
                </button>
                <button
                  type="button"
                  disabled={cardIndex >= orderedFlashcards.length - 1}
                  onClick={() => {
                    setCardIndex((i) =>
                      Math.min(orderedFlashcards.length - 1, i + 1)
                    );
                    setCardFlipped(false);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-semibold text-[#0F172A] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  Next
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center text-xs text-slate-500">
              No glossary, formula, timeline, or high-yield flashcards available
              in this note yet.
            </div>
          )}

          {/* Printable Cut-Out Flashcards Sheet (always white for print) */}
          <div className="hidden print:block bg-white text-slate-900 p-4">
            <h2 className="text-base font-bold border-b border-slate-300 pb-2 mb-3">
              {toInstituteTitleCase(branding.instituteName)} — {note.title} (Flashcards)
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {orderedFlashcards.map((fc) => (
                <div
                  key={fc.id}
                  className="question-block rounded border border-dashed border-slate-400 p-3 text-xs"
                >
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 mb-1">
                    <span>{fc.category}</span>
                    <span>[{fc.pageRef}]</span>
                  </div>
                  <div className="font-bold text-slate-900 mb-1.5">
                    <MathText text={fc.front} />
                  </div>
                  <div className="border-t border-slate-200 pt-1.5 text-slate-800">
                    <MathText text={fc.back} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* BRANDED A4 REVISION NOTES PDF PREVIEW & PRINT SHEET */}
      {viewMode === "print_pdf" && (
        <div className="space-y-4">
          <div className="no-print flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-200">
              A4 Revision Notes Print Preview (always prints crisp black-on-white)
            </span>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
            >
              <Printer className="h-4 w-4" />
              Print / Save A4 PDF
            </button>
          </div>

          <div className="a4-sheet mx-auto max-w-[210mm] rounded-lg border border-slate-200 bg-white p-6 text-slate-900 shadow-xs sm:p-8 print:border-0 print:p-0 print:shadow-none">
            {/* White-Label Header */}
            <div
              className="mb-5 border-b-2 pb-3"
              style={{ borderColor: "var(--brand-primary)" }}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                  {branding.whiteLabelMode && branding.logoBase64 ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={branding.logoBase64}
                      alt={branding.instituteName}
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <Building2
                      className="h-7 w-7"
                      style={{ color: "var(--brand-primary)" }}
                    />
                  )}
                </div>
                <div className="flex-1 text-center">
                  <h1
                    className="text-lg font-extrabold tracking-tight"
                    style={{ color: "var(--brand-primary)" }}
                  >
                    {toInstituteTitleCase(branding.instituteName)}
                  </h1>
                  {branding.subtitle && (
                    <p className="text-[11px] text-slate-600">
                      {branding.subtitle}
                    </p>
                  )}
                  <p
                    className="mt-1 inline-block rounded px-2.5 py-0.5 text-xs font-bold text-white"
                    style={{ backgroundColor: "var(--brand-primary)" }}
                  >
                    {note.title} — Revision Notes
                  </p>
                </div>
                <div className="text-right text-[11px] text-slate-600">
                  <p className="font-bold text-slate-900">{note.subject}</p>
                  <p>{note.examTags.join(" • ")}</p>
                </div>
              </div>
            </div>

            {/* Topic Tree */}
            <div className="space-y-4">
              {note.topics.map((topic, tIdx) => (
                <div key={topic.id} className="question-block space-y-2">
                  <h2
                    className="border-b border-slate-200 pb-1 text-sm font-bold"
                    style={{ color: "var(--brand-primary)" }}
                  >
                    {tIdx + 1}. {topic.heading}
                  </h2>
                  <div className="space-y-2 pl-2">
                    {topic.subtopics.map((sub, sIdx) => (
                      <div key={sub.id || sIdx}>
                        <h3 className="text-xs font-bold text-slate-800 mb-1">
                          {sub.heading}
                        </h3>
                        <ul className="list-disc space-y-1 pl-4 text-xs text-slate-800 font-malayalam">
                          {sub.points.map((pt, pIdx) => (
                            <li key={pt.id || pIdx}>
                              {pt.highYield && (
                                <strong className="mr-1 text-amber-700">
                                  ★
                                </strong>
                              )}
                              <MathText text={pt.text} inline />{" "}
                              <span className="text-[10px] font-semibold text-slate-500">
                                [{pt.pageRef}]
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Chronology Timeline */}
            {note.timeline.length > 0 && (
              <div className="question-block mt-5 border-t border-slate-200 pt-3">
                <h2
                  className="text-xs font-bold uppercase tracking-wider mb-2"
                  style={{ color: "var(--brand-primary)" }}
                >
                  Chronology &amp; Key Dates
                </h2>
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-left">
                      <th className="border border-slate-300 px-2 py-1">
                        Year / Date
                      </th>
                      <th className="border border-slate-300 px-2 py-1">
                        Event &amp; Significance
                      </th>
                      <th className="border border-slate-300 px-2 py-1 w-14">
                        Ref
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {note.timeline.map((item, idx) => (
                      <tr key={item.id || idx}>
                        <td className="border border-slate-300 px-2 py-1 font-bold">
                          {item.yearOrDate}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 font-malayalam">
                          <MathText text={item.event} inline />
                          {item.significance && (
                            <span className="block text-[11px] text-slate-600">
                              <MathText text={item.significance} inline />
                            </span>
                          )}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-center text-[11px]">
                          {item.pageRef}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Formula Vault */}
            {note.formulas.length > 0 && (
              <div className="question-block mt-5 border-t border-slate-200 pt-3">
                <h2
                  className="text-xs font-bold uppercase tracking-wider mb-2"
                  style={{ color: "var(--brand-primary)" }}
                >
                  Formula Vault
                </h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {note.formulas.map((f, idx) => (
                    <div
                      key={f.id || idx}
                      className="rounded border border-slate-300 bg-slate-50 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between font-bold text-slate-900 mb-1">
                        <span>{f.label}</span>
                        <span className="text-[10px] text-slate-500">
                          [{f.pageRef}]
                        </span>
                      </div>
                      <div className="py-1">
                        <MathText text={f.latex} />
                      </div>
                      {f.variablesNote && (
                        <p className="text-[11px] text-slate-600">
                          <MathText text={f.variablesNote} inline />
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Glossary */}
            {note.glossary.length > 0 && (
              <div className="question-block mt-5 border-t border-slate-200 pt-3">
                <h2
                  className="text-xs font-bold uppercase tracking-wider mb-2"
                  style={{ color: "var(--brand-primary)" }}
                >
                  Bilingual Glossary
                </h2>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-xs">
                  {note.glossary.map((g, idx) => (
                    <div
                      key={g.id || idx}
                      className="rounded border border-slate-200 px-2.5 py-1.5 font-malayalam"
                    >
                      <strong>{g.term}:</strong>{" "}
                      <MathText text={g.definition} inline />{" "}
                      <span className="text-[10px] text-slate-500">
                        [{g.pageRef}]
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Comparison Tables */}
            {note.comparisonTables.length > 0 && (
              <div className="mt-5 space-y-3 border-t border-slate-200 pt-3">
                {note.comparisonTables.map((tbl, idx) => (
                  <div key={tbl.id || idx} className="question-block">
                    <h3 className="text-xs font-bold text-slate-900 mb-1">
                      {tbl.title}{" "}
                      <span className="text-[10px] text-slate-500">
                        [{tbl.pageRef}]
                      </span>
                    </h3>
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100">
                          {tbl.headers.map((h, hi) => (
                            <th
                              key={hi}
                              className="border border-slate-300 px-2 py-1 text-left"
                            >
                              <MathText text={h} inline />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {tbl.rows.map((row, ri) => (
                          <tr key={ri}>
                            {row.map((cell, ci) => (
                              <td
                                key={ci}
                                className="border border-slate-300 px-2 py-1 font-malayalam"
                              >
                                <MathText text={cell} inline />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}

            {/* Print Watermark */}
            <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-2.5 text-[10px] text-slate-400">
              <span>Powered by ParikshaPro</span>
              <span>{toInstituteTitleCase(branding.instituteName)}</span>
            </div>
          </div>
        </div>
      )}

      {/* INTERACTIVE TEACHER WORKSPACE */}
      {viewMode === "workspace" && (
        <div className="no-print space-y-5">
          {/* Search, High-Yield Toggle & Section Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[240px]">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search points, formulas, terms..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-base sm:text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <button
                type="button"
                onClick={() => setHighYieldOnly((v) => !v)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  highYieldOnly
                    ? "border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-950/60 dark:text-amber-200"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                <Flame className="h-3.5 w-3.5 text-amber-500" />
                High-Yield Only
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: "All Sections" },
                  { id: "topics", label: `Topics (${note.topics.length})` },
                  { id: "timeline", label: `Timeline (${note.timeline.length})` },
                  { id: "glossary", label: `Glossary (${note.glossary.length})` },
                  { id: "formulas", label: `Formulas (${note.formulas.length})` },
                  {
                    id: "tables",
                    label: `Tables (${note.comparisonTables.length})`,
                  },
                  { id: "tips", label: `AI Tips (${note.mnemonics.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSectionTab(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    sectionTab === tab.id
                      ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* 1. TOPICS TREE */}
          {(sectionTab === "all" || sectionTab === "topics") && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#0F172A] dark:text-white">
                    <Layers className="h-4 w-4 text-[#2563EB]" />
                    Segregated Topic Tree
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedTopicIds(
                        selectedTopicIds.length === note.topics.length
                          ? []
                          : note.topics.map((t) => t.id)
                      )
                    }
                    className="text-xs font-semibold text-[#2563EB] hover:underline dark:text-sky-300"
                  >
                    {selectedTopicIds.length === note.topics.length
                      ? "Deselect All"
                      : "Select All for Quiz"}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAddTopic}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Topic
                </button>
              </div>

              {filteredTopics.map((topic) => {
                const origTIdx = note.topics.findIndex((t) => t.id === topic.id);
                const checked = selectedTopicIds.includes(topic.id);

                return (
                  <div
                    key={topic.id}
                    className={`rounded-xl border bg-white p-4 transition dark:bg-slate-900 ${
                      checked
                        ? "border-[#2563EB]/60 ring-1 ring-[#2563EB]/20"
                        : "border-[#E2E8F0] dark:border-slate-800"
                    }`}
                  >
                    <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                      <label className="flex cursor-pointer items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTopicSelection(topic.id)}
                          className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]"
                        />
                        <span className="font-malayalam text-sm font-bold text-[#0F172A] dark:text-white">
                          {topic.heading}
                        </span>
                      </label>
                      {note.topics.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            void persistNote(
                              {
                                ...note,
                                topics: note.topics.filter(
                                  (t) => t.id !== topic.id
                                ),
                              },
                              "Topic removed"
                            )
                          }
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title="Delete topic"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-4">
                      {topic.subtopics.map((sub, sIdx) => {
                        const origSIdx =
                          origTIdx !== -1
                            ? note.topics[origTIdx].subtopics.findIndex(
                                (s) => s.heading === sub.heading
                              )
                            : sIdx;
                        const resolvedSIdx = origSIdx !== -1 ? origSIdx : sIdx;

                        return (
                          <div key={sub.id || sIdx} className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                                {sub.heading}
                              </h3>
                              {origTIdx !== -1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAddPoint(origTIdx, resolvedSIdx)
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline dark:text-sky-300"
                                >
                                  <Plus className="h-3 w-3" />
                                  Add Point
                                </button>
                              )}
                            </div>

                            <div className="space-y-2">
                              {sub.points.map((pt, pIdx) => {
                                const origPIdx =
                                  origTIdx !== -1
                                    ? note.topics[origTIdx].subtopics[
                                        resolvedSIdx
                                      ].points.findIndex(
                                        (op) =>
                                          op.id === pt.id || op.text === pt.text
                                      )
                                    : pIdx;
                                const resolvedPIdx =
                                  origPIdx !== -1 ? origPIdx : pIdx;
                                const editKey = `${origTIdx}-${resolvedSIdx}-${resolvedPIdx}`;
                                const isEditing = editingPointKey === editKey;

                                return (
                                  <div
                                    key={pt.id || pIdx}
                                    className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800/70"
                                  >
                                    {isEditing ? (
                                      <div className="space-y-2">
                                        <textarea
                                          rows={2}
                                          value={draftPointText}
                                          onChange={(e) =>
                                            setDraftPointText(e.target.value)
                                          }
                                          className="font-malayalam w-full rounded border border-slate-300 bg-white p-2 text-base sm:text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                                        />
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <input
                                            type="text"
                                            value={draftPointPageRef}
                                            onChange={(e) =>
                                              setDraftPointPageRef(
                                                e.target.value
                                              )
                                            }
                                            placeholder="P.1"
                                            className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-[#0F172A]"
                                          />
                                          <div className="flex gap-2">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setEditingPointKey(null)
                                              }
                                              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:text-slate-200"
                                            >
                                              Cancel
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleSavePointEdit(
                                                  origTIdx,
                                                  resolvedSIdx,
                                                  resolvedPIdx
                                                )
                                              }
                                              className="inline-flex items-center gap-1 rounded bg-[#2563EB] px-3 py-1 text-xs font-semibold text-white"
                                            >
                                              <Check className="h-3.5 w-3.5" />
                                              Save
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="flex items-start justify-between gap-2.5">
                                        <div className="font-malayalam flex-1 text-xs sm:text-[13px] text-[#0F172A] dark:text-slate-100 leading-relaxed">
                                          <MathText text={pt.text} inline />
                                        </div>
                                        <div className="flex shrink-0 items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleTogglePointHighYield(
                                                origTIdx,
                                                resolvedSIdx,
                                                resolvedPIdx
                                              )
                                            }
                                            title="Toggle High-Yield flag"
                                            className={`rounded p-1 transition ${
                                              pt.highYield
                                                ? "bg-amber-100 text-amber-700"
                                                : "text-slate-400 hover:bg-slate-200"
                                            }`}
                                          >
                                            <Flame className="h-3.5 w-3.5" />
                                          </button>
                                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-[#0F172A] dark:bg-slate-700 dark:text-white">
                                            {pt.pageRef}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingPointKey(editKey);
                                              setDraftPointText(pt.text);
                                              setDraftPointPageRef(pt.pageRef);
                                            }}
                                            className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-[#2563EB]"
                                            title="Edit point"
                                          >
                                            <Edit3 className="h-3.5 w-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleDeletePoint(
                                                origTIdx,
                                                resolvedSIdx,
                                                resolvedPIdx
                                              )
                                            }
                                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                            title="Delete point"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 2. CHRONOLOGY TIMELINE */}
          {(sectionTab === "all" || sectionTab === "timeline") &&
            note.timeline.length > 0 && (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-[#0F172A] dark:text-white">
                  <Clock className="h-4 w-4 text-[#2563EB]" />
                  Chronology &amp; Timeline
                </h2>
                <div className="space-y-2">
                  {note.timeline
                    .filter(
                      (item) =>
                        matchesQuery(item.yearOrDate, searchQuery) ||
                        matchesQuery(item.event, searchQuery) ||
                        matchesQuery(item.significance, searchQuery)
                    )
                    .map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800/70"
                      >
                        <div className="flex items-start gap-3 flex-1 min-w-[200px]">
                          <span className="shrink-0 rounded-md bg-[#0F172A] px-2.5 py-1 text-xs font-bold text-[#F59E0B] dark:bg-[#2563EB] dark:text-white">
                            {item.yearOrDate}
                          </span>
                          <div className="font-malayalam text-xs text-[#0F172A] dark:text-slate-100">
                            <div className="font-semibold">
                              <MathText text={item.event} inline />
                            </div>
                            {item.significance && (
                              <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                                <MathText text={item.significance} inline />
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-[#0F172A] dark:bg-slate-700 dark:text-white">
                          {item.pageRef}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}

          {/* 3. BILINGUAL GLOSSARY */}
          {(sectionTab === "all" || sectionTab === "glossary") &&
            note.glossary.length > 0 && (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-[#0F172A] dark:text-white">
                  <BookOpen className="h-4 w-4 text-[#2563EB]" />
                  Bilingual Glossary &amp; Terms
                </h2>
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {note.glossary
                    .filter(
                      (g) =>
                        matchesQuery(g.term, searchQuery) ||
                        matchesQuery(g.definition, searchQuery)
                    )
                    .map((g, idx) => (
                      <div
                        key={g.id || idx}
                        className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-slate-700 dark:bg-slate-800/70 font-malayalam"
                      >
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                            {g.term}
                          </span>
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-[#0F172A] dark:bg-slate-700 dark:text-white">
                            {g.pageRef}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-200">
                          <MathText text={g.definition} inline />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

          {/* 4. FORMULA VAULT */}
          {(sectionTab === "all" || sectionTab === "formulas") &&
            note.formulas.length > 0 && (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-[#0F172A] dark:text-white">
                  <FileText className="h-4 w-4 text-[#2563EB]" />
                  Formula &amp; Reaction Vault
                </h2>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {note.formulas
                    .filter(
                      (f) =>
                        matchesQuery(f.label, searchQuery) ||
                        matchesQuery(f.latex, searchQuery) ||
                        matchesQuery(f.variablesNote, searchQuery)
                    )
                    .map((f, idx) => (
                      <div
                        key={f.id || idx}
                        className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-slate-700 dark:bg-slate-800/70"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                            {f.label}
                          </span>
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-[#0F172A] dark:bg-slate-700 dark:text-white">
                            {f.pageRef}
                          </span>
                        </div>
                        <div className="rounded bg-white p-2 text-sm text-[#0F172A] border border-slate-200 dark:border-slate-600 dark:bg-slate-900 dark:text-white">
                          <MathText text={f.latex} />
                        </div>
                        {f.variablesNote && (
                          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                            <MathText text={f.variablesNote} inline />
                          </p>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            )}

          {/* 5. COMPARISON TABLES */}
          {(sectionTab === "all" || sectionTab === "tables") &&
            note.comparisonTables.length > 0 && (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-[#0F172A] dark:text-white">
                  <Table2 className="h-4 w-4 text-[#2563EB]" />
                  Comparison Tables
                </h2>
                <div className="space-y-4">
                  {note.comparisonTables.map((tbl, idx) => (
                    <div key={tbl.id || idx} className="overflow-x-auto">
                      <div className="mb-1.5 flex items-center justify-between">
                        <h3 className="text-xs font-bold text-[#0F172A] dark:text-white">
                          {tbl.title}
                        </h3>
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-[#0F172A] dark:bg-slate-700 dark:text-white">
                          {tbl.pageRef}
                        </span>
                      </div>
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-800">
                            {tbl.headers.map((h, hi) => (
                              <th
                                key={hi}
                                className="border border-slate-200 px-3 py-2 text-left font-bold text-[#0F172A] dark:border-slate-700 dark:text-white"
                              >
                                <MathText text={h} inline />
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {tbl.rows.map((row, ri) => (
                            <tr key={ri}>
                              {row.map((cell, ci) => (
                                <td
                                  key={ci}
                                  className="border border-slate-200 px-3 py-2 font-malayalam text-slate-700 dark:border-slate-700 dark:text-slate-100"
                                >
                                  <MathText text={cell} inline />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </div>
            )}

          {/* 6. AI STUDY TIPS & MNEMONICS (Clearly separated from source facts) */}
          {(sectionTab === "all" || sectionTab === "tips") &&
            note.mnemonics.length > 0 && (
              <div className="rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/60 p-4 dark:border-amber-700/60 dark:bg-amber-950/30">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-1.5 text-sm font-bold text-amber-950 dark:text-amber-200">
                    <Sparkles className="h-4 w-4 text-amber-600" />
                    AI Study Tips &amp; Mnemonics
                  </h2>
                  <span className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-300">
                    AI-Generated Memory Aid (Separate from Source Facts)
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {note.mnemonics.map((mn, idx) => (
                    <div
                      key={mn.id || idx}
                      className="rounded-lg border border-amber-200 bg-white p-3 text-xs dark:border-amber-800/50 dark:bg-slate-900"
                    >
                      <span className="mb-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                        {mn.linkedTopic || "Recall Tip"}
                      </span>
                      <div className="font-malayalam text-slate-800 dark:text-slate-100">
                        <MathText text={mn.tip} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </div>
      )}

      {/* Selective Topic-to-Quiz Engine Modal */}
      <SelectiveTopicQuizModal
        open={quizModalOpen}
        titleDefault={`${note.title} — Quiz`}
        sourceLabel={`${selectedTopicIds.length || note.topics.length} selected topic(s) from "${note.title}"`}
        compiledSourceText={compiledSelectedText}
        defaultLanguage={note.language || "Bilingual"}
        onClose={() => setQuizModalOpen(false)}
      />

      {toast && (
        <div className="no-print fixed bottom-20 right-4 z-50 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white shadow-lg md:bottom-6 dark:bg-[#2563EB]">
          {toast}
        </div>
      )}
    </div>
  );
}
