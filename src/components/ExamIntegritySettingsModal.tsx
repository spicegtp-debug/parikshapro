"use client";

import React, { useState } from "react";
import {
  Camera,
  Clock,
  Info,
  Lock,
  ShieldCheck,
  Shuffle,
  X,
} from "lucide-react";
import {
  getDefaultIntegrityConfig,
  normalizeIntegrityConfig,
} from "@/lib/exam-integrity";
import {
  ExamIntegrityConfig,
  ExamIntegrityMode,
} from "@/types/schema";

interface ExamIntegritySettingsModalProps {
  open: boolean;
  totalQuestions: number;
  initialConfig?: ExamIntegrityConfig;
  onClose: () => void;
  onSave: (config: ExamIntegrityConfig) => void;
}

export default function ExamIntegritySettingsModal({
  open,
  totalQuestions,
  initialConfig,
  onClose,
  onSave,
}: ExamIntegritySettingsModalProps) {
  const [config, setConfig] = useState<ExamIntegrityConfig>(() =>
    normalizeIntegrityConfig(initialConfig)
  );

  if (!open) return null;

  const selectMode = (mode: ExamIntegrityMode) => {
    const preset = getDefaultIntegrityConfig(mode);
    setConfig((prev) => ({
      ...preset,
      questionPoolSize: prev.questionPoolSize,
    }));
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-3 sm:p-4">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E2E8F0] bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
            <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
              Exam Integrity Shield Pro — Settings
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-[#0F172A] dark:hover:bg-slate-800"
            aria-label="Close integrity settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {/* 3-Mode Selector */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-300">
              Integrity Mode
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  {
                    id: "practice",
                    title: "Practice",
                    desc: "Relaxed mode, no fullscreen or tab strikes.",
                  },
                  {
                    id: "strict_mock",
                    title: "Strict Mock",
                    desc: "Fullscreen, shuffle, watermark, tab-switch limit.",
                  },
                  {
                    id: "proctored",
                    title: "Proctored Exam",
                    desc: "Strict + per-Q timer, no-backtrack & AI camera.",
                  },
                ] as const
              ).map((m) => {
                const active = config.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => selectMode(m.id)}
                    className={`rounded-lg border p-3 text-left transition ${
                      active
                        ? "border-[#0F172A] bg-[#0F172A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                        : "border-slate-200 bg-slate-50 text-[#0F172A] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    }`}
                  >
                    <p className="font-bold">{m.title}</p>
                    <p
                      className={`mt-1 text-[11px] leading-snug ${
                        active
                          ? "text-slate-200"
                          : "text-slate-500 dark:text-slate-300"
                      }`}
                    >
                      {m.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Core Guard Options */}
          {config.mode !== "practice" && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-slate-700 dark:bg-slate-800/60">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#0F172A] dark:text-slate-100">
                    Auto-Submit Strike Limit
                  </label>
                  <select
                    value={config.maxViolations}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        maxViolations: Number(e.target.value) || 3,
                      })
                    }
                    className="min-h-[38px] w-full rounded border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                  >
                    {[2, 3, 5, 8].map((n) => (
                      <option key={n} value={n}>
                        {n} violations
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 font-semibold text-[#0F172A] dark:text-slate-100">
                    <Shuffle className="h-3.5 w-3.5 text-[#2563EB]" />
                    Question Pool Sampling
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={totalQuestions}
                    value={config.questionPoolSize || ""}
                    placeholder={`All (${totalQuestions} Qs)`}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setConfig({
                        ...config,
                        questionPoolSize:
                          val > 0 && val < totalQuestions ? val : undefined,
                      });
                    }}
                    className="min-h-[38px] w-full rounded border border-slate-300 bg-white px-2.5 text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.fullscreenRequired}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        fullscreenRequired: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                  Enforce Fullscreen Mode
                </label>

                <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.blockCopyPaste}
                    onChange={(e) =>
                      setConfig({ ...config, blockCopyPaste: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                  Block Copy / Paste / Shortcuts
                </label>

                <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.shuffleQuestions}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        shuffleQuestions: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                  Seeded Question Shuffle
                </label>

                <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.shuffleOptions}
                    onChange={(e) =>
                      setConfig({ ...config, shuffleOptions: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                  Seeded Option (A–D) Shuffle
                </label>

                <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.watermarkEnabled}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        watermarkEnabled: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                  Dynamic Student Watermark
                </label>

                <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={Boolean(config.noBacktrack)}
                    onChange={(e) =>
                      setConfig({ ...config, noBacktrack: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                  <Lock className="h-3.5 w-3.5 text-slate-500" />
                  No-Backtrack Lock
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 dark:border-slate-700 sm:grid-cols-2">
                <div>
                  <label className="mb-1 flex items-center gap-1 font-semibold text-[#0F172A] dark:text-slate-100">
                    <Clock className="h-3.5 w-3.5 text-[#2563EB]" />
                    Per-Question Timer (sec)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    step={5}
                    value={config.perQuestionTimerSeconds || ""}
                    placeholder="Off (Global timer only)"
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setConfig({
                        ...config,
                        perQuestionTimerSeconds: v >= 10 ? v : undefined,
                      });
                    }}
                    className="min-h-[38px] w-full rounded border border-slate-300 bg-white px-2.5 text-xs text-[#0F172A] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                {config.mode === "proctored" && (
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-slate-100">
                      <input
                        type="checkbox"
                        checked={Boolean(config.aiCameraProctor)}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            aiCameraProctor: e.target.checked,
                          })
                        }
                        className="h-4 w-4 accent-[#2563EB]"
                      />
                      <Camera className="h-3.5 w-3.5 text-[#2563EB]" />
                      On-Device AI Face Detection (₹0)
                    </label>
                    {config.aiCameraProctor && (
                      <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 pl-6">
                        <input
                          type="checkbox"
                          checked={!config.requireCamera}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              requireCamera: !e.target.checked,
                            })
                          }
                          className="h-3.5 w-3.5 accent-[#2563EB]"
                        />
                        Allow graceful fallback on low-end phones
                      </label>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Browser Proctoring Limits Tooltip / Notice */}
          <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-[11px] text-slate-700 dark:border-sky-800/60 dark:bg-blue-950/40 dark:text-slate-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-sky-300" />
            <span>
              <strong>Browser Proctoring Scope:</strong> Integrity Shield detects
              tab/app switches, split-screen resizing, fullscreen exits,
              duplicate logins, timing anomalies, and webcam face counts (when
              enabled). Browser sandboxes cannot physically detect an external
              phone held outside webcam view — use{" "}
              <em>Per-Question Timer + No-Backtrack</em> or{" "}
              <em>Shuffled Offline Sets A–D</em> for high-stakes exams.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onSave(normalizeIntegrityConfig(config))}
              className="min-h-[40px] rounded-lg bg-[#0F172A] px-5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
            >
              Save Integrity Mode
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
