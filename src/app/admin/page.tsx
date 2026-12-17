"use client";

import React, { useEffect, useState } from "react";
import {
  Building2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { toInstituteTitleCase } from "@/lib/format";
import {
  fetchAllInstitutes,
  upsertInstitute,
} from "@/lib/firestore-service";
import { DEFAULT_INSTITUTES_SEED } from "@/lib/sample-data";
import {
  getOrCreateInstituteId,
  setActiveInstituteId,
} from "@/lib/storage";
import { applyDemoTrialControl, getTrialStatus } from "@/lib/trial";
import {
  Institute,
  SubscriptionPlan,
  SubscriptionStatus,
} from "@/types/schema";

function addDaysToIso(baseIso: string, days: number): string {
  const now = Date.now();
  const parsed = new Date(baseIso).getTime();
  const start = Number.isNaN(parsed) || parsed < now ? now : parsed;
  return new Date(start + days * 24 * 60 * 60 * 1000).toISOString();
}

export default function AdminPage() {
  const [institutes, setInstitutes] = useState<Institute[]>(
    DEFAULT_INSTITUTES_SEED
  );
  const [activeInstituteId, setActiveId] = useState<string>("");
  const [nowDate, setNowDate] = useState<Date | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  const [newName, setNewName] = useState("");
  const [newSubtitle, setNewSubtitle] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newPlan, setNewPlan] = useState<SubscriptionPlan>("monthly");
  const [newMaxStudents, setNewMaxStudents] = useState<number>(300);
  const [demoNotice, setDemoNotice] = useState<string>("");

  useEffect(() => {
    let active = true;
    const raf = requestAnimationFrame(() => setNowDate(new Date()));
    async function load() {
      const list = await fetchAllInstitutes();
      if (!active) return;
      setInstitutes(list);
      setActiveId(getOrCreateInstituteId());
    }
    void load();

    const syncLocal = () => {
      setActiveId(getOrCreateInstituteId());
      setNowDate(new Date());
    };
    window.addEventListener("parikshapro-institutes-updated", syncLocal);
    window.addEventListener("parikshapro-trial-updated", syncLocal);
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-institutes-updated", syncLocal);
      window.removeEventListener("parikshapro-trial-updated", syncLocal);
    };
  }, []);

  const handleToggleStatus = async (inst: Institute) => {
    const nextStatus: SubscriptionStatus =
      inst.subscription.status === "active" ? "suspended" : "active";
    const updated: Institute = {
      ...inst,
      subscription: {
        ...inst.subscription,
        status: nextStatus,
      },
      updatedAt: new Date().toISOString(),
    };
    setInstitutes((prev) =>
      prev.map((item) => (item.id === inst.id ? updated : item))
    );
    await upsertInstitute(updated);
  };

  const handleExtendValidity = async (inst: Institute, days: number) => {
    const nextValidUntil = addDaysToIso(inst.subscription.validUntil, days);
    const updated: Institute = {
      ...inst,
      subscription: {
        ...inst.subscription,
        status:
          inst.subscription.status === "expired"
            ? "active"
            : inst.subscription.status,
        validUntil: nextValidUntil,
      },
      updatedAt: new Date().toISOString(),
    };
    setInstitutes((prev) =>
      prev.map((item) => (item.id === inst.id ? updated : item))
    );
    await upsertInstitute(updated);
  };

  const handlePlanChange = async (
    inst: Institute,
    plan: SubscriptionPlan
  ) => {
    const updated: Institute = {
      ...inst,
      subscription: {
        ...inst.subscription,
        plan,
      },
      updatedAt: new Date().toISOString(),
    };
    setInstitutes((prev) =>
      prev.map((item) => (item.id === inst.id ? updated : item))
    );
    await upsertInstitute(updated);
  };

  const handleDemoTrialAction = async (
    action: "reset_trial" | "expire_time" | "max_papers" | "activate_annual",
    label: string
  ) => {
    const target =
      institutes.find((item) => item.id === activeInstituteId) || institutes[0];
    if (!target) return;
    const updated = await applyDemoTrialControl(target, action);
    setInstitutes((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("parikshapro-trial-updated"));
    }
    setDemoNotice(
      `Applied "${label}" to ${toInstituteTitleCase(updated.instituteName)}.`
    );
    setTimeout(() => setDemoNotice(""), 3500);
  };

  const handleSwitchWorkspace = (id: string) => {
    setActiveInstituteId(id);
    setActiveId(id);
  };

  const handleAddInstitute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    const slug = newName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 24);
    const id = `inst-${slug || "center"}-${Date.now().toString(36).slice(-4)}`;
    const defaultDays =
      newPlan === "annual" ? 365 : newPlan === "monthly" ? 30 : 14;

    const created: Institute = {
      id,
      instituteName: toInstituteTitleCase(newName.trim()),
      subtitle: newSubtitle.trim() || "Kerala Coaching Division",
      phone: newPhone.trim(),
      examTitle: `${toInstituteTitleCase(newName.trim())} Mock Test`,
      durationMinutes: 30,
      maxMarks: 100,
      logoBase64: "",
      whiteLabelMode: true,
      subscription: {
        plan: newPlan,
        status: "active",
        validUntil: new Date(
          Date.now() + defaultDays * 24 * 60 * 60 * 1000
        ).toISOString(),
        maxStudentsPerExam: Math.max(50, newMaxStudents),
      },
      createdAt: new Date().toISOString(),
    };

    setInstitutes((prev) => [created, ...prev]);
    await upsertInstitute(created);
    setNewName("");
    setNewSubtitle("");
    setNewPhone("");
    setShowAddForm(false);
  };

  return (
    <AppShell pageTitle="Admin">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
              Owner Admin Panel
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Manage coaching center tenants, subscription plans, and access
              controls.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            {showAddForm ? "Close Form" : "Add Institute"}
          </button>
        </div>

        {/* Reset / Activate Trial (Demo Admin) Controls */}
        {(() => {
          const currentInst =
            institutes.find((item) => item.id === activeInstituteId) ||
            institutes[0];
          if (!currentInst) return null;
          const currentTrial = getTrialStatus(currentInst, nowDate);
          return (
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 space-y-3">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#2563EB]" />
                    <h2 className="text-sm font-semibold text-[#0F172A]">
                      Reset / Activate Trial (Demo Admin)
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Active Workspace:{" "}
                    <strong className="text-[#0F172A]">
                      {toInstituteTitleCase(currentInst.instituteName)}
                    </strong>{" "}
                    • Status:{" "}
                    <span className="font-semibold uppercase text-[#0F172A]">
                      {currentTrial.isLocked ? "LOCKED" : currentTrial.state}
                    </span>{" "}
                    • {currentTrial.hoursLeft} hrs left •{" "}
                    {currentTrial.papersUsed}/{currentTrial.papersLimit} papers
                  </p>
                </div>
                {demoNotice && (
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {demoNotice}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleDemoTrialAction(
                      "reset_trial",
                      "Reset 3-Day Trial (0/5)"
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#2563EB]" />
                  Reset 3-Day Trial (0/5 Papers)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleDemoTrialAction(
                      "max_papers",
                      "Simulate 5/5 Paper Limit Lock"
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Lock: 5/5 Papers Used
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleDemoTrialAction(
                      "expire_time",
                      "Simulate 72h Trial Expired Lock"
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Lock: 72h Trial Expired
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleDemoTrialAction(
                      "activate_annual",
                      "Activate Annual Pro Plan"
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#F59E0B]" />
                  Activate Annual Pro (Unlock)
                </button>
              </div>
            </div>
          );
        })()}

        {/* Add Institute Form */}
        {showAddForm && (
          <form
            onSubmit={(e) => void handleAddInstitute(e)}
            className="rounded-lg border border-[#E2E8F0] bg-white p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Onboard New Coaching Center
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Institute Name *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Thrissur Rankers Academy"
                  className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Location / Subtitle
                </label>
                <input
                  type="text"
                  value={newSubtitle}
                  onChange={(e) => setNewSubtitle(e.target.value)}
                  placeholder="Swaraj Round, Thrissur"
                  className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Plan
                </label>
                <select
                  value={newPlan}
                  onChange={(e) =>
                    setNewPlan(e.target.value as SubscriptionPlan)
                  }
                  className="w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                >
                  <option value="trial">Trial (3 Days / 5 Papers)</option>
                  <option value="monthly">Monthly (30 Days)</option>
                  <option value="annual">Annual (365 Days)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Max Students / Exam
                </label>
                <input
                  type="number"
                  min={50}
                  max={5000}
                  value={newMaxStudents}
                  onChange={(e) =>
                    setNewMaxStudents(Number(e.target.value) || 250)
                  }
                  className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Contact Phone
                </label>
                <input
                  type="text"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+91 98470 00000"
                  className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
              <div className="flex items-end justify-end">
                <button
                  type="submit"
                  className="rounded-md bg-[#0F172A] px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Create Institute Tenant
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Institutes Table */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="border-b border-[#E2E8F0] px-5 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Institutes ({institutes.length})
              </h2>
            </div>
            <span className="text-[11px] text-slate-500">
              Active Workspace ID:{" "}
              <code className="font-mono text-[#0F172A]">
                {activeInstituteId}
              </code>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Institute</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Valid Until</th>
                  <th className="px-4 py-3">Capacity</th>
                  <th className="px-5 py-3 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {institutes.map((inst) => {
                  const trial = getTrialStatus(inst, nowDate);
                  const isWorkspaceActive = inst.id === activeInstituteId;
                  const effectiveStatus =
                    inst.subscription.status === "suspended"
                      ? "suspended"
                      : !trial.isLocked
                      ? "active"
                      : "expired";

                  return (
                    <tr
                      key={inst.id}
                      className="transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-start gap-2.5">
                          <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[#0F172A]">
                                {toInstituteTitleCase(inst.instituteName)}
                              </span>
                              {isWorkspaceActive && (
                                <span className="text-[10px] font-semibold text-[#2563EB]">
                                  • Current
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500">
                              {inst.subtitle || inst.id}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <select
                          value={inst.subscription.plan}
                          onChange={(e) =>
                            void handlePlanChange(
                              inst,
                              e.target.value as SubscriptionPlan
                            )
                          }
                          aria-label={`Plan for ${inst.instituteName}`}
                          className="rounded border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium capitalize text-[#0F172A]"
                        >
                          <option value="trial">Trial</option>
                          <option value="monthly">Monthly</option>
                          <option value="annual">Annual</option>
                        </select>
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium capitalize ${
                            effectiveStatus === "active"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : effectiveStatus === "suspended"
                              ? "border-red-200 bg-red-50 text-red-800"
                              : "border-amber-200 bg-amber-50 text-amber-800"
                          }`}
                        >
                          {effectiveStatus === "active" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <ShieldAlert className="h-3 w-3" />
                          )}
                          {effectiveStatus}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 font-mono text-slate-600">
                        {new Date(
                          inst.subscription.validUntil
                        ).toLocaleDateString()}
                      </td>

                      <td className="px-4 py-3.5 text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-slate-400" />
                          {inst.subscription.maxStudentsPerExam}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(inst)}
                            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium ${
                              inst.subscription.status === "active"
                                ? "border-red-200 bg-white text-red-700 hover:bg-red-50"
                                : "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
                            }`}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {inst.subscription.status === "active"
                              ? "Suspend"
                              : "Activate"}
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleExtendValidity(inst, 30)}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                          >
                            <CalendarPlus className="h-3.5 w-3.5 text-slate-500" />
                            +30d
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleExtendValidity(inst, 365)}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                          >
                            <CalendarPlus className="h-3.5 w-3.5 text-slate-500" />
                            +365d
                          </button>

                          {!isWorkspaceActive && (
                            <button
                              type="button"
                              onClick={() => handleSwitchWorkspace(inst.id)}
                              className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#2563EB] hover:bg-blue-50"
                            >
                              Use
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
