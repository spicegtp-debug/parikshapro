"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Fingerprint,
  Loader2,
  Lock,
  MessageCircle,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Unlock,
  X,
} from "lucide-react";
import { toInstituteTitleCase } from "@/lib/format";
import {
  ALL_FEATURE_FLAGS,
  buildOwnerReminderWhatsAppUrl,
  FEATURE_FLAG_META,
  PLAN_TEMPLATES,
  resolveInstituteEntitlements,
} from "@/lib/plan-entitlements";
import {
  Institute,
  InstituteFeatureFlags,
  InstituteQuotas,
  OwnerAuditLogEntry,
  PlanTier,
  SubscriptionStatus,
} from "@/types/schema";

interface OwnerInspectDrawerProps {
  institute: Institute | null;
  auditLogs: OwnerAuditLogEntry[];
  onClose: () => void;
  onInstituteMutated: (updated: Institute, auditEntry?: OwnerAuditLogEntry) => void;
}

export default function OwnerInspectDrawer({
  institute,
  auditLogs,
  onClose,
  onInstituteMutated,
}: OwnerInspectDrawerProps) {
  const [planTier, setPlanTier] = useState<PlanTier>("founding");
  const [flags, setFlags] = useState<InstituteFeatureFlags>(
    PLAN_TEMPLATES.founding.flags
  );
  const [quotas, setQuotas] = useState<InstituteQuotas>(
    PLAN_TEMPLATES.founding.quotas
  );
  const [customDate, setCustomDate] = useState("");
  const [waLang, setWaLang] = useState<"en" | "ml">("en");
  const [resetStudentId, setResetStudentId] = useState("");

  const [savingEnt, setSavingEnt] = useState(false);
  const [savingTrial, setSavingTrial] = useState(false);
  const [resettingUsage, setResettingUsage] = useState(false);
  const [confirmResetUsage, setConfirmResetUsage] = useState(false);
  const [resettingDevice, setResettingDevice] = useState(false);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!institute) return;
    const raf = requestAnimationFrame(() => {
      const ent = resolveInstituteEntitlements(institute);
      setPlanTier(ent.planTier);
      setFlags(ent.featureFlags);
      setQuotas(ent.quotas);
      const iso = ent.effectiveEndIso || institute.subscription.validUntil || "";
      setCustomDate(iso ? iso.slice(0, 10) : "");
      setConfirmResetUsage(false);
      setResetStudentId("");
      setNotice(null);
    });
    return () => cancelAnimationFrame(raf);
  }, [institute]);

  if (!institute) return null;

  const ent = resolveInstituteEntitlements(institute);

  const handleTemplateSelect = (nextTier: PlanTier) => {
    setPlanTier(nextTier);
    const tpl = PLAN_TEMPLATES[nextTier];
    if (tpl) {
      setFlags({ ...tpl.flags });
      setQuotas({ ...tpl.quotas });
    }
  };

  const handleSaveEntitlements = async () => {
    setSavingEnt(true);
    setNotice(null);
    try {
      const res = await fetch("/api/owner/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_entitlements",
          instituteId: institute.id,
          instituteName: institute.instituteName,
          instituteSnapshot: institute,
          planTier,
          featureFlags: flags,
          quotas,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || `Save failed (${res.status})`);
      }
      const nextInst: Institute = {
        ...institute,
        planTier: data.planTier,
        featureFlags: data.featureFlags,
        quotas: data.quotas,
        updatedAt: new Date().toISOString(),
      };
      onInstituteMutated(nextInst, data.auditEntry);
      setNotice({
        type: "ok",
        text: `Saved ${data.planTier.toUpperCase()} entitlements & quotas.`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to save entitlements.",
      });
    } finally {
      setSavingEnt(false);
    }
  };

  const handleResetMonthlyUsage = async () => {
    setResettingUsage(true);
    setNotice(null);
    try {
      const res = await fetch("/api/owner/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset_monthly_usage",
          instituteId: institute.id,
          instituteName: institute.instituteName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Reset failed");
      const nextInst: Institute = {
        ...institute,
        usage: data.usage,
        updatedAt: new Date().toISOString(),
      };
      onInstituteMutated(nextInst, data.auditEntry);
      setConfirmResetUsage(false);
      setNotice({ type: "ok", text: "Monthly usage counters reset to 0." });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Could not reset counters.",
      });
    } finally {
      setResettingUsage(false);
    }
  };

  const handleTrialStatusUpdate = async (params: {
    extendDays?: number;
    status?: SubscriptionStatus;
    validUntil?: string;
  }) => {
    setSavingTrial(true);
    setNotice(null);
    try {
      const res = await fetch("/api/owner/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_trial_and_status",
          instituteId: institute.id,
          instituteName: institute.instituteName,
          instituteSnapshot: institute,
          ...params,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Update failed");
      const nextInst: Institute = {
        ...institute,
        subscription: {
          ...institute.subscription,
          status: data.status || institute.subscription.status,
          validUntil: data.validUntil || institute.subscription.validUntil,
        },
        ...(data.validUntil ? { trialEndsAt: data.validUntil } : {}),
        updatedAt: new Date().toISOString(),
      };
      if (data.validUntil) setCustomDate(data.validUntil.slice(0, 10));
      onInstituteMutated(nextInst, data.auditEntry);
      setNotice({ type: "ok", text: "Updated trial/status successfully." });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Update failed.",
      });
    } finally {
      setSavingTrial(false);
    }
  };

  const handleResetDevice = async () => {
    if (!resetStudentId.trim()) return;
    setResettingDevice(true);
    setNotice(null);
    try {
      const res = await fetch("/api/owner/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset_student_device",
          instituteId: institute.id,
          instituteName: institute.instituteName,
          studentIdentifier: resetStudentId.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Device reset failed");
      onInstituteMutated(institute, data.auditEntry);
      setResetStudentId("");
      setNotice({ type: "ok", text: data.message || "Device binding reset." });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Could not reset device.",
      });
    } finally {
      setResettingDevice(false);
    }
  };

  const instituteLogs = auditLogs.filter((l) => l.instituteId === institute.id);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/65 sm:items-stretch backdrop-blur-xs">
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border-l border-slate-800 bg-[#0B1120] pb-[env(safe-area-inset-bottom)] text-slate-100 shadow-2xl sm:h-full sm:max-h-full sm:rounded-none sm:pb-0">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 shrink-0 text-[#60A5FA]" />
              <h2 className="truncate text-base font-bold text-white">
                {toInstituteTitleCase(institute.instituteName)}
              </h2>
              {!ent.hasExplicitPlan && (
                <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  Assign Plan
                </span>
              )}
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-slate-400">
              ID: {institute.id} • {institute.email || "No email"} •{" "}
              {institute.phone || "No phone"}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {notice && (
            <div
              className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                notice.type === "ok"
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                  : "border-red-500/40 bg-red-500/15 text-red-200"
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice.text}</span>
            </div>
          )}

          {/* 1. Plan Template + 6 Feature Flags */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-[#F59E0B]" />
                <h3 className="text-sm font-bold text-white">
                  Plan Template &amp; Feature Flags
                </h3>
              </div>

              <select
                value={planTier}
                onChange={(e) =>
                  handleTemplateSelect(e.target.value as PlanTier)
                }
                className="min-h-[38px] rounded-lg border border-slate-700 bg-[#0B1120] px-3 text-xs font-semibold text-white"
              >
                {(Object.keys(PLAN_TEMPLATES) as PlanTier[]).map((t) => (
                  <option key={t} value={t}>
                    {PLAN_TEMPLATES[t].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ALL_FEATURE_FLAGS.map((flag) => {
                const enabled = flags[flag];
                const meta = FEATURE_FLAG_META[flag];
                return (
                  <button
                    key={flag}
                    type="button"
                    onClick={() =>
                      setFlags((prev) => ({ ...prev, [flag]: !prev[flag] }))
                    }
                    className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition ${
                      enabled
                        ? "border-emerald-500/40 bg-emerald-500/10 text-white"
                        : "border-slate-800 bg-[#0B1120] text-slate-400"
                    }`}
                  >
                    <div className="pr-2">
                      <p className="text-xs font-semibold">{meta.label}</p>
                      <p className="text-[10px] opacity-75 line-clamp-1">
                        {meta.description}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${
                        enabled
                          ? "bg-emerald-500 text-slate-950"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {enabled ? "ON" : "OFF"}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Quotas */}
            <div className="border-t border-slate-800 pt-3">
              <p className="mb-2 text-xs font-semibold text-slate-300">
                Quota Overrides (0 = Unlimited)
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(
                  [
                    { key: "maxStudents", label: "Max Students" },
                    { key: "maxCourses", label: "Max Courses" },
                    { key: "maxAiPapersPerMonth", label: "AI Papers / Mo" },
                    { key: "maxAiAuditsPerMonth", label: "AI Audits / Mo" },
                  ] as const
                ).map((q) => (
                  <div key={q.key}>
                    <label className="mb-1 block text-[10px] text-slate-400">
                      {q.label}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={quotas[q.key]}
                      onChange={(e) =>
                        setQuotas((prev) => ({
                          ...prev,
                          [q.key]: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="min-h-[38px] w-full rounded-lg border border-slate-700 bg-[#0B1120] px-2.5 text-xs font-bold text-white"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={savingEnt}
                onClick={() => void handleSaveEntitlements()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-50"
              >
                {savingEnt ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Plan, Flags &amp; Quotas
              </button>

              {!confirmResetUsage ? (
                <button
                  type="button"
                  onClick={() => setConfirmResetUsage(true)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#F59E0B]" />
                  Reset This Month&apos;s Counters
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={resettingUsage}
                    onClick={() => void handleResetMonthlyUsage()}
                    className="min-h-[38px] rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950"
                  >
                    {resettingUsage ? "Resetting..." : "Confirm Reset"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetUsage(false)}
                    className="min-h-[38px] rounded-lg border border-slate-700 px-2.5 text-xs text-slate-300"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* 2. Trial, Grace Mode & WhatsApp Reminder */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-3.5">
            <div className="flex items-center gap-2">
              <CalendarPlus className="h-4 w-4 text-[#60A5FA]" />
              <h3 className="text-sm font-bold text-white">
                Trial Extension, Grace Mode &amp; WhatsApp Reminder
              </h3>
            </div>

            <div className="flex flex-wrap gap-2">
              {([7, 14, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  disabled={savingTrial}
                  onClick={() =>
                    void handleTrialStatusUpdate({
                      extendDays: days,
                      status: "active",
                    })
                  }
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-700 bg-[#1E293B] px-3 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  +{days} Days
                </button>
              ))}

              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-slate-700 bg-[#0B1120] px-2.5 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={savingTrial || !customDate}
                  onClick={() =>
                    void handleTrialStatusUpdate({
                      validUntil: new Date(`${customDate}T23:59:59Z`).toISOString(),
                    })
                  }
                  className="min-h-[38px] rounded-lg border border-slate-700 bg-[#1E293B] px-3 text-xs font-semibold text-white"
                >
                  Set Expiry
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingTrial}
                  onClick={() => void handleTrialStatusUpdate({ status: "active" })}
                  className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-3 text-xs font-semibold ${
                    institute.subscription.status === "active"
                      ? "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                      : "border-slate-700 bg-[#0B1120] text-slate-300"
                  }`}
                >
                  <Unlock className="h-3.5 w-3.5" />
                  Active
                </button>
                <button
                  type="button"
                  disabled={savingTrial}
                  onClick={() =>
                    void handleTrialStatusUpdate({ status: "read_only_grace" })
                  }
                  className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-3 text-xs font-semibold ${
                    institute.subscription.status === "read_only_grace"
                      ? "border-amber-500 bg-amber-500/20 text-amber-300"
                      : "border-slate-700 bg-[#0B1120] text-slate-300"
                  }`}
                >
                  Read-Only Grace
                </button>
                <button
                  type="button"
                  disabled={savingTrial}
                  onClick={() =>
                    void handleTrialStatusUpdate({ status: "suspended" })
                  }
                  className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-3 text-xs font-semibold ${
                    institute.subscription.status === "suspended"
                      ? "border-red-500 bg-red-500/20 text-red-300"
                      : "border-slate-700 bg-[#0B1120] text-slate-300"
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  Suspended
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWaLang((l) => (l === "en" ? "ml" : "en"))}
                  className="min-h-[38px] rounded-lg border border-slate-700 bg-[#0B1120] px-2.5 text-[11px] font-bold text-slate-200"
                >
                  {waLang === "en" ? "EN" : "മലയാളം"}
                </button>
                <a
                  href={buildOwnerReminderWhatsAppUrl(institute, waLang)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp Reminder
                </a>
              </div>
            </div>
          </section>

          {/* 3. WebAuthn Single-Device Passkey Reset */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <Fingerprint className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">
                WebAuthn Single-Device Binding Reset
              </h3>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={resetStudentId}
                onChange={(e) => setResetStudentId(e.target.value)}
                placeholder="Student Register No / Email / ID..."
                className="min-h-[40px] flex-1 rounded-lg border border-slate-700 bg-[#0B1120] px-3 text-xs text-white"
              />
              <button
                type="button"
                disabled={resettingDevice || !resetStudentId.trim()}
                onClick={() => void handleResetDevice()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {resettingDevice ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                Reset Device Lock
              </button>
            </div>
          </section>

          {/* 4. Read-Only Support View & Audit Trail */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#60A5FA]" />
              <h3 className="text-sm font-bold text-white">
                Read-Only Institute Support Summary
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
              <div className="rounded-lg bg-[#0B1120] p-2.5">
                <p className="text-[10px] text-slate-400">Monthly Usage ({ent.usage.periodKey})</p>
                <p className="mt-0.5 font-mono font-bold text-white">
                  {ent.usage.aiPapersGenerated}/{ent.quotas.maxAiPapersPerMonth || "∞"} Papers •{" "}
                  {ent.usage.aiAuditsRun}/{ent.quotas.maxAiAuditsPerMonth || "∞"} Audits
                </p>
              </div>
              <div className="rounded-lg bg-[#0B1120] p-2.5">
                <p className="text-[10px] text-slate-400">Branches / Batches</p>
                <p className="mt-0.5 font-mono font-bold text-white">
                  {(institute.branches || []).length} Branches •{" "}
                  {(institute.batches || []).length} Batches
                </p>
              </div>
              <div className="rounded-lg bg-[#0B1120] p-2.5">
                <p className="text-[10px] text-slate-400">Last Activity</p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-200">
                  {institute.lastActivityAt || institute.updatedAt
                    ? new Date(
                        institute.lastActivityAt || institute.updatedAt!
                      ).toLocaleString()
                    : "Not recorded"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px]">
              <span className="rounded border border-slate-700 bg-[#0B1120] px-2 py-0.5 text-slate-300">
                Passkey Mode: {institute.singleDevicePasskeyMode || "OPTIONAL"}
              </span>
              <span className="rounded border border-slate-700 bg-[#0B1120] px-2 py-0.5 text-slate-300">
                Leak Tracking: {institute.leakTrackingEnabled !== false ? "ON" : "OFF"}
              </span>
              <span className="rounded border border-slate-700 bg-[#0B1120] px-2 py-0.5 text-slate-300">
                Bilingual Parity Policy:{" "}
                {institute.bilingualParityPolicy === "BLOCK_CRITICAL"
                  ? "BLOCK_CRITICAL"
                  : "WARN_ONLY"}
              </span>
            </div>

            <div>
              <p className="mb-1 text-[11px] font-semibold text-slate-400">
                Enabled Courses ({(institute.enabledExamIds || []).length}):
              </p>
              <div className="flex flex-wrap gap-1">
                {(institute.enabledExamIds || ["default-kerala-core"]).map((cid) => (
                  <span
                    key={cid}
                    className="rounded bg-blue-500/15 px-2 py-0.5 font-mono text-[10px] text-blue-300"
                  >
                    {cid}
                  </span>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-800 pt-2.5">
              <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                <Activity className="h-3.5 w-3.5" />
                Recent Admin Audit Trail ({instituteLogs.length})
              </p>
              {instituteLogs.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  No admin actions recorded for this institute yet.
                </p>
              ) : (
                <div className="max-h-36 space-y-1.5 overflow-y-auto">
                  {instituteLogs.slice(0, 12).map((log) => (
                    <div
                      key={log.id}
                      className="rounded border border-slate-800 bg-[#0B1120] px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between text-slate-400">
                        <span className="font-mono font-bold text-[#F59E0B]">
                          {log.action}
                        </span>
                        <span className="text-[10px]">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-200">{log.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
