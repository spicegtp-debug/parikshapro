"use client";

import React, { useState } from "react";
import { Building2, Layers, Plus, Trash2 } from "lucide-react";
import { getVisiblePresetsForInstitute } from "@/lib/course-scope";
import { upsertInstitute } from "@/lib/firestore-service";
import { upsertInstituteLocal } from "@/lib/storage";
import { Institute, InstituteBatch, InstituteBranch } from "@/types/schema";

interface BranchesBatchesPanelProps {
  institute: Institute;
  onUpdated: (next: Institute) => void;
}

export default function BranchesBatchesPanel({
  institute,
  onUpdated,
}: BranchesBatchesPanelProps) {
  const [branches, setBranches] = useState<InstituteBranch[]>(
    () => institute.branches || []
  );
  const [batches, setBatches] = useState<InstituteBatch[]>(
    () => institute.batches || []
  );
  const [branchInput, setBranchInput] = useState("");
  const [batchInput, setBatchInput] = useState("");
  const [batchBranchId, setBatchBranchId] = useState("");
  const [batchCourseId, setBatchCourseId] = useState("");
  const [saving, setSaving] = useState(false);

  const visibleCourses = getVisiblePresetsForInstitute(institute, false);

  const persist = async (
    nextBranches: InstituteBranch[],
    nextBatches: InstituteBatch[]
  ) => {
    setSaving(true);
    const updated: Institute = {
      ...institute,
      branches: nextBranches,
      batches: nextBatches,
      updatedAt: new Date().toISOString(),
    };
    upsertInstituteLocal(updated);
    onUpdated(updated);
    await upsertInstitute(updated);
    setSaving(false);
  };

  const handleAddBranch = async () => {
    const name = branchInput.trim();
    if (!name) return;
    const id = `br-${Date.now().toString(36).slice(-4)}`;
    const next = [...branches, { id, name }];
    setBranches(next);
    setBranchInput("");
    await persist(next, batches);
  };

  const handleAddBatch = async () => {
    const name = batchInput.trim();
    if (!name) return;
    const id = `bt-${Date.now().toString(36).slice(-4)}`;
    const next: InstituteBatch[] = [
      ...batches,
      {
        id,
        name,
        ...(batchBranchId ? { branchId: batchBranchId } : {}),
        ...(batchCourseId ? { courseId: batchCourseId } : {}),
      },
    ];
    setBatches(next);
    setBatchInput("");
    await persist(branches, next);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Branches */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 mb-3">
          <Building2 className="h-4 w-4 text-[#2563EB]" />
          <div>
            <h3 className="text-xs font-bold text-[#0F172A] dark:text-white">
              Branches / Centers ({branches.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-300">
              Tag exams by campus/branch for Control Tower velocity tracking.
            </p>
          </div>
        </div>

        <div className="flex gap-2 mb-3">
          <input
            type="text"
            value={branchInput}
            onChange={(e) => setBranchInput(e.target.value)}
            placeholder="e.g., Kannur Main Campus"
            className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <button
            type="button"
            disabled={saving || !branchInput.trim()}
            onClick={() => void handleAddBranch()}
            className="inline-flex items-center gap-1 rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>

        {branches.length === 0 ? (
          <p className="text-[11px] text-slate-400">
            No branches configured yet (optional).
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {branches.map((br) => (
              <span
                key={br.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {br.name}
                <button
                  type="button"
                  onClick={() => {
                    const next = branches.filter((b) => b.id !== br.id);
                    setBranches(next);
                    void persist(next, batches);
                  }}
                  className="text-red-500 hover:text-red-700"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Batches */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 mb-3">
          <Layers className="h-4 w-4 text-[#2563EB]" />
          <div>
            <h3 className="text-xs font-bold text-[#0F172A] dark:text-white">
              Student Batches ({batches.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-300">
              Group exams &amp; dropout risk alerts by cohort/batch.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 mb-3">
          <input
            type="text"
            value={batchInput}
            onChange={(e) => setBatchInput(e.target.value)}
            placeholder="Batch Name (e.g. LDC Morning)"
            className="sm:col-span-2 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <select
            value={batchCourseId}
            onChange={(e) => setBatchCourseId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="">Any Course</option>
            {visibleCourses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.shortName}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={saving || !batchInput.trim()}
            onClick={() => void handleAddBatch()}
            className="inline-flex items-center justify-center gap-1 rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Batch
          </button>
        </div>

        {branches.length > 0 && (
          <div className="mb-3">
            <select
              value={batchBranchId}
              onChange={(e) => setBatchBranchId(e.target.value)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">Link to Branch (Optional)</option>
              {branches.map((br) => (
                <option key={br.id} value={br.id}>
                  {br.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {batches.length === 0 ? (
          <p className="text-[11px] text-slate-400">
            No batches configured yet (optional).
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {batches.map((bt) => (
              <span
                key={bt.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {bt.name}
                {bt.courseId && (
                  <span className="text-[9px] text-[#2563EB] dark:text-sky-300">
                    • {bt.courseId}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = batches.filter((b) => b.id !== bt.id);
                    setBatches(next);
                    void persist(branches, next);
                  }}
                  className="text-red-500 hover:text-red-700"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
