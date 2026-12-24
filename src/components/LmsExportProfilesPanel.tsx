"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  FileSpreadsheet,
  Languages,
  Plus,
  Trash2,
} from "lucide-react";
import { DEFAULT_CSV_EXPORT_PROFILE } from "@/lib/lms-exporters";
import { upsertInstitute } from "@/lib/firestore-service";
import { upsertInstituteLocal } from "@/lib/storage";
import {
  BilingualParityPolicy,
  Institute,
  LmsExportProfile,
  LmsMappableField,
} from "@/types/schema";

interface LmsExportProfilesPanelProps {
  institute: Institute;
  onUpdated: (next: Institute) => void;
}

const MAPPABLE_FIELDS: Array<{ id: LmsMappableField; label: string }> = [
  { id: "type", label: "Question Type" },
  { id: "question", label: "Question Stem (EN)" },
  { id: "questionMl", label: "Question Stem (ML)" },
  { id: "optionA", label: "Option A (EN)" },
  { id: "optionB", label: "Option B (EN)" },
  { id: "optionC", label: "Option C (EN)" },
  { id: "optionD", label: "Option D (EN)" },
  { id: "correctAnswer", label: "Correct Answer Key" },
  { id: "marks", label: "Positive Marks" },
  { id: "negativeMarks", label: "Negative Marks" },
  { id: "topic", label: "Topic / Section" },
  { id: "difficulty", label: "Difficulty" },
  { id: "explanation", label: "Explanation / Solution" },
];

export default function LmsExportProfilesPanel({
  institute,
  onUpdated,
}: LmsExportProfilesPanelProps) {
  const [profiles, setProfiles] = useState<LmsExportProfile[]>(
    () => institute.lmsExportProfiles || []
  );
  const [policy, setPolicy] = useState<BilingualParityPolicy>(
    () => institute.bilingualParityPolicy || "WARN_ONLY"
  );
  const [name, setName] = useState("");
  const [answerFormat, setAnswerFormat] =
    useState<LmsExportProfile["answerFormat"]>("letter");
  const [negativeSignFormat, setNegativeSignFormat] =
    useState<LmsExportProfile["negativeSignFormat"]>("positive_abs");
  const [headers, setHeaders] = useState<Partial<Record<LmsMappableField, string>>>(
    () => ({ ...DEFAULT_CSV_EXPORT_PROFILE.headers })
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");

  const persist = async (
    nextProfiles: LmsExportProfile[],
    nextPolicy: BilingualParityPolicy
  ) => {
    setSaving(true);
    setSavedNotice("");
    const updated: Institute = {
      ...institute,
      lmsExportProfiles: nextProfiles,
      bilingualParityPolicy: nextPolicy,
      updatedAt: new Date().toISOString(),
    };
    upsertInstituteLocal(updated);
    onUpdated(updated);
    await upsertInstitute(updated);
    setSaving(false);
    setSavedNotice("Saved LMS & Bilingual Parity settings.");
    setTimeout(() => setSavedNotice(""), 2500);
  };

  const handleCreateProfile = async () => {
    if (!name.trim()) return;
    const newProfile: LmsExportProfile = {
      id: `lms-${Date.now().toString(36).slice(-5)}`,
      name: name.trim(),
      headers,
      fieldOrder: DEFAULT_CSV_EXPORT_PROFILE.fieldOrder,
      answerFormat,
      negativeSignFormat,
    };
    const next = [...profiles, newProfile];
    setProfiles(next);
    setName("");
    await persist(next, policy);
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Bilingual Parity Enforcement Policy */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-[#2563EB] dark:border-slate-700 dark:bg-slate-800">
              <Languages className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                Bilingual Semantic Parity Guardrail
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-300">
                Choose whether CRITICAL Malayalam ↔ English mismatches warn teachers
                or block publishing/LMS export until fixed or overridden.
              </p>
            </div>
          </div>

          <select
            value={policy}
            onChange={(e) => {
              const nextPolicy = e.target.value as BilingualParityPolicy;
              setPolicy(nextPolicy);
              void persist(profiles, nextPolicy);
            }}
            className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="WARN_ONLY">Warn Only (Default — Never Blocks)</option>
            <option value="BLOCK_CRITICAL">
              Block Publish / LMS Export on CRITICAL Mismatch
            </option>
          </select>
        </div>
      </div>

      {/* Custom Column Mapper Builder */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 mb-3">
          <FileSpreadsheet className="h-4 w-4 text-[#2563EB]" />
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              Custom LMS Column Mapper Profiles ({profiles.length} saved)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-300">
              Map ParikshaPro fields to your app&apos;s exact CSV/Excel column headers,
              answer key format, and negative mark style.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 mb-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Profile Name (e.g. Custom Academy App CSV)"
            className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <select
            value={answerFormat}
            onChange={(e) =>
              setAnswerFormat(e.target.value as LmsExportProfile["answerFormat"])
            }
            className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="letter">Answer Format: Letter (A / B / C / D)</option>
            <option value="number">Answer Format: Number (1 / 2 / 3 / 4)</option>
            <option value="text">Answer Format: Full Option Text</option>
          </select>
          <select
            value={negativeSignFormat}
            onChange={(e) =>
              setNegativeSignFormat(
                e.target.value as LmsExportProfile["negativeSignFormat"]
              )
            }
            className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="positive_abs">Negative Mark Style: 0.33 (Abs)</option>
            <option value="signed_negative">Negative Mark Style: -0.33 (Signed)</option>
            <option value="fraction">Negative Mark Style: 1/3 (Fraction)</option>
          </select>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 mb-4">
          {MAPPABLE_FIELDS.map((f) => (
            <div key={f.id}>
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-300 mb-0.5">
                {f.label} Header
              </label>
              <input
                type="text"
                value={headers[f.id] || ""}
                onChange={(e) =>
                  setHeaders((prev) => ({ ...prev, [f.id]: e.target.value }))
                }
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              {savedNotice}
            </span>
          ) : (
            <span />
          )}

          <button
            type="button"
            disabled={saving || !name.trim()}
            onClick={() => void handleCreateProfile()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB]"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Column Mapper Profile
          </button>
        </div>

        {profiles.length > 0 && (
          <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-bold text-[#0F172A] dark:text-white">
              Saved Profiles
            </h3>
            {profiles.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/70"
              >
                <div>
                  <span className="font-bold text-[#0F172A] dark:text-white">
                    {p.name}
                  </span>
                  <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-300">
                    Answer: {p.answerFormat} • Neg: {p.negativeSignFormat}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = profiles.filter((item) => item.id !== p.id);
                    setProfiles(next);
                    void persist(next, policy);
                  }}
                  className="text-red-500 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
