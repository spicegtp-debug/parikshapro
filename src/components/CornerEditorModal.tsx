"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Crop, Loader2, RotateCcw, X } from "lucide-react";
import type { CornerEditor, CornerPoints } from "scanic";
import { loadImageFileToElement } from "@/lib/camscanner";

interface CornerEditorModalProps {
  open: boolean;
  pageNumber: number;
  originalFile: File | null;
  initialCorners: CornerPoints | null;
  applying: boolean;
  onCancel: () => void;
  onApply: (corners: CornerPoints) => void;
}

export default function CornerEditorModal({
  open,
  pageNumber,
  originalFile,
  initialCorners,
  applying,
  onCancel,
  onApply,
}: CornerEditorModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<CornerEditor | null>(null);
  const onApplyRef = useRef(onApply);
  const onCancelRef = useRef(onCancel);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    onApplyRef.current = onApply;
    onCancelRef.current = onCancel;
  }, [onApply, onCancel]);

  useEffect(() => {
    if (!open || !originalFile) return;

    let cancelled = false;
    let cleanupImage: (() => void) | null = null;
    const hostEl = containerRef.current;

    async function mountEditor() {
      if (!hostEl || !originalFile) return;
      setReady(false);
      setLoadError("");
      hostEl.innerHTML = "";

      try {
        const [{ img, cleanup }, { createCornerEditor }] = await Promise.all([
          loadImageFileToElement(originalFile),
          import("scanic"),
        ]);
        cleanupImage = cleanup;

        if (cancelled || !containerRef.current) return;

        const editor = createCornerEditor({
          container: containerRef.current,
          image: img,
          corners: initialCorners ?? undefined,
          magnifier: {
            enabled: true,
            size: 112,
            zoom: 2.2,
            borderColor: "#2563EB",
          },
          toolbar: { enabled: false },
          nudges: { enabled: false },
          handleHitArea: 48,
          theme: {
            accent: "#2563EB",
            edgeColor: "#2563EB",
            edgeWidth: 2.5,
            handleSize: 22,
            handleHit: 48,
            handleColor: "#FFFFFF",
            handleRingColor: "#2563EB",
          },
          onConfirm: (corners) => {
            onApplyRef.current(corners);
          },
          onCancel: () => {
            onCancelRef.current();
          },
        });

        if (cancelled) {
          editor.destroy();
          return;
        }
        editorRef.current = editor;
        setReady(true);
      } catch {
        if (!cancelled) {
          setLoadError("Could not open corner editor for this image.");
        }
      }
    }

    void mountEditor();

    return () => {
      cancelled = true;
      if (editorRef.current) {
        editorRef.current.destroy();
        editorRef.current = null;
      }
      if (hostEl) {
        hostEl.innerHTML = "";
      }
      cleanupImage?.();
    };
  }, [open, originalFile, initialCorners]);

  if (!open || !originalFile) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/75 p-3 sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Crop className="h-4 w-4 text-[#2563EB] dark:text-sky-300" />
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                Adjust Page {pageNumber} Corners
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-100">
                Drag the 4 corner handles to crop &amp; flatten the page offline
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={applying}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close corner editor"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scanic Interactive Canvas Container */}
        <div className="relative flex-1 overflow-auto bg-slate-950 p-3 flex items-center justify-center min-h-[300px]">
          {!ready && !loadError && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-200">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading corner editor...
            </div>
          )}
          {loadError ? (
            <p className="text-xs text-red-300">{loadError}</p>
          ) : (
            <div
              ref={containerRef}
              className="w-full max-h-[62vh] flex items-center justify-center touch-none select-none"
            />
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            disabled={!ready || applying}
            onClick={() => editorRef.current?.reset()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={applying}
              onClick={onCancel}
              className="min-h-[42px] rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!ready || applying}
              onClick={() => editorRef.current?.confirm()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              {applying ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Flattening...
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Crop &amp; Flatten
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
