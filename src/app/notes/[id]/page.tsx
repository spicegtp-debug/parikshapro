"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import AppShell from "@/components/AppShell";
import SegregatedNotesWorkspace from "@/components/SegregatedNotesWorkspace";
import { fetchSegregatedNoteById } from "@/lib/firestore-service";
import { SegregatedNoteDocument } from "@/types/schema";

function NoteDetailContent() {
  const params = useParams<{ id: string }>();
  const rawId = params?.id;
  const noteId = rawId ? decodeURIComponent(rawId) : "";

  const [note, setNote] = useState<SegregatedNoteDocument | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!noteId) {
        setLoading(false);
        return;
      }
      const res = await fetchSegregatedNoteById(noteId);
      if (!cancelled) {
        setNote(res.note);
        setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [noteId]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500 dark:text-slate-200">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading segregated notes...
      </div>
    );
  }

  if (!note) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <AlertCircle className="mx-auto mb-3 h-8 w-8 text-amber-500" />
        <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
          Note Not Found
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">
          Could not locate note &quot;{noteId}&quot; in your local workspace or
          Knowledge Vault.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Link
            href="/notes"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white dark:bg-[#2563EB]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Knowledge Vault
          </Link>
          <Link
            href="/create"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-white"
          >
            Segregate New Pages
          </Link>
        </div>
      </div>
    );
  }

  return <SegregatedNotesWorkspace initialNote={note} />;
}

export default function NoteDetailPage() {
  return (
    <AppShell pageTitle="Segregated Notes Studio">
      <div className="mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-6">
        <Suspense
          fallback={
            <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading workspace...
            </div>
          }
        >
          <NoteDetailContent />
        </Suspense>
      </div>
    </AppShell>
  );
}
