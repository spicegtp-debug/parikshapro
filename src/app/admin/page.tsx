"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Building2,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Lock,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { toInstituteTitleCase } from "@/lib/format";
import {
  fetchAllInstitutes,
  upsertInstitute,
} from "@/lib/firestore-service";
import {
  buildLicenseWhatsAppInvite,
  buildLicenseWhatsAppUrl,
  createLicenseRecord,
  fetchAllLicenses,
  syncLicenseFromInstituteAction,
} from "@/lib/licenses";
import { DEFAULT_INSTITUTES_SEED } from "@/lib/sample-data";
import {
  getOrCreateInstituteId,
  setActiveInstituteId,
} from "@/lib/storage";
import { applyDemoTrialControl, getTrialStatus } from "@/lib/trial";
import {
  Institute,
  LicenseRecord,
  SubscriptionPlan,
  SubscriptionStatus,
} from "@/types/schema";

const ADMIN_SESSION_KEY = "parikshapro_admin_unlocked_v1";

function getConfiguredAdminPin(): string {
  return (process.env.NEXT_PUBLIC_ADMIN_PIN || "2026").trim();
}

function addDaysToIso(baseIso: string, days: number): string {
  const now = Date.now();
  const parsed = new Date(baseIso).getTime();
  const start = Number.isNaN(parsed) || parsed < now ? now : parsed;
  return new Date(start + days * 24 * 60 * 60 * 1000).toISOString();
}

export default function AdminPage() {
  const [mounted, setMounted] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");

  const [institutes, setInstitutes] = useState<Institute[]>(
    DEFAULT_INSTITUTES_SEED
  );
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [activeInstituteId, setActiveId] = useState<string>("");
  const [nowDate, setNowDate] = useState<Date | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Generate License Key / Onboard Institute Form
  const [showAddForm, setShowAddForm] = useState(true);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newPlan, setNewPlan] = useState<SubscriptionPlan>("monthly");
  const [creatingLicense, setCreatingLicense] = useState(false);
  const [lastCreatedLicense, setLastCreatedLicense] =
    useState<LicenseRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [demoNotice, setDemoNotice] = useState<string>("");

  useEffect(() => {
    let active = true;
    const raf = requestAnimationFrame(() => {
      setMounted(true);
      setNowDate(new Date());
      try {
        if (window.sessionStorage.getItem(ADMIN_SESSION_KEY) === "1") {
          setUnlocked(true);
        }
      } catch {
        // Ignore sessionStorage errors
      }
    });

    async function load() {
      const [instList, licList] = await Promise.all([
        fetchAllInstitutes(),
        fetchAllLicenses(),
      ]);
      if (!active) return;
      setInstitutes(instList);
      setLicenses(licList);
      setActiveId(getOrCreateInstituteId());
    }
    void load();

    const syncLocal = () => {
      setActiveId(getOrCreateInstituteId());
      setNowDate(new Date());
      void Promise.all([fetchAllInstitutes(), fetchAllLicenses()]).then(
        ([iList, lList]) => {
          if (!active) return;
          setInstitutes(iList);
          setLicenses(lList);
        }
      );
    };

    window.addEventListener("parikshapro-institutes-updated", syncLocal);
    window.addEventListener("parikshapro-licenses-updated", syncLocal);
    window.addEventListener("parikshapro-trial-updated", syncLocal);
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("parikshapro-institutes-updated", syncLocal);
      window.removeEventListener("parikshapro-licenses-updated", syncLocal);
      window.removeEventListener("parikshapro-trial-updated", syncLocal);
    };
  }, []);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPinError("");
    const expected = getConfiguredAdminPin();
    if (pinInput.trim() === expected) {
      setUnlocked(true);
      setPinInput("");
      try {
        window.sessionStorage.setItem(ADMIN_SESSION_KEY, "1");
      } catch {
        // Ignore
      }
    } else {
      setPinError("Incorrect Owner Passcode / PIN. Please try again.");
    }
  };

  const handleLockAdmin = () => {
    setUnlocked(false);
    try {
      window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Ignore
    }
  };

  const findLicenseForInstitute = (
    inst: Institute
  ): LicenseRecord | undefined => {
    return licenses.find(
      (l) =>
        (inst.subscription.licenseKey &&
          l.licenseKey.toUpperCase() ===
            inst.subscription.licenseKey.toUpperCase()) ||
        l.instituteId === inst.id ||
        (inst.email &&
          l.ownerEmail &&
          l.ownerEmail.toLowerCase() === inst.email.toLowerCase())
    );
  };

  const summary = useMemo(() => {
    let activePaid = 0;
    let onTrial = 0;
    let expiredOrLocked = 0;

    for (const inst of institutes) {
      const trial = getTrialStatus(inst, nowDate);
      if (inst.subscription.status === "suspended" || trial.isLocked) {
        expiredOrLocked++;
      } else if (inst.subscription.plan === "trial") {
        onTrial++;
      } else {
        activePaid++;
      }
    }

    return {
      total: institutes.length,
      activePaid,
      onTrial,
      expiredOrLocked,
    };
  }, [institutes, nowDate]);

  const filteredInstitutes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return institutes;
    return institutes.filter((inst) => {
      const lic = findLicenseForInstitute(inst);
      const hay = [
        inst.instituteName,
        inst.email || "",
        inst.phone || "",
        inst.subscription.licenseKey || "",
        lic?.licenseKey || "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [institutes, licenses, searchQuery]);

  const handleToggleLock = async (inst: Institute) => {
    const nextStatus: SubscriptionStatus =
      inst.subscription.status === "suspended" ? "active" : "suspended";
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
    await syncLicenseFromInstituteAction(updated);
    setLicenses(await fetchAllLicenses());
  };

  const handlePaidExtension = async (inst: Institute, days: 30 | 365) => {
    const targetPlan: SubscriptionPlan =
      days === 365
        ? "annual"
        : inst.subscription.plan === "annual"
        ? "annual"
        : "monthly";
    const nextValidUntil = addDaysToIso(inst.subscription.validUntil, days);
    const updated: Institute = {
      ...inst,
      subscription: {
        ...inst.subscription,
        plan: targetPlan,
        status: "active",
        validUntil: nextValidUntil,
        maxStudentsPerExam: targetPlan === "annual" ? 500 : 250,
      },
      updatedAt: new Date().toISOString(),
    };
    setInstitutes((prev) =>
      prev.map((item) => (item.id === inst.id ? updated : item))
    );
    await upsertInstitute(updated);
    await syncLicenseFromInstituteAction(updated, {
      upgradePaidPlan: targetPlan,
    });
    setLicenses(await fetchAllLicenses());
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("parikshapro-trial-updated"));
    }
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
        maxStudentsPerExam: plan === "annual" ? 500 : 250,
      },
      updatedAt: new Date().toISOString(),
    };
    setInstitutes((prev) =>
      prev.map((item) => (item.id === inst.id ? updated : item))
    );
    await upsertInstitute(updated);
    await syncLicenseFromInstituteAction(updated, { upgradePaidPlan: plan });
    setLicenses(await fetchAllLicenses());
  };

  const handleGenerateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    setCreatingLicense(true);
    try {
      const { license, institute } = await createLicenseRecord({
        instituteName: newName,
        ownerEmail: newEmail,
        phone: newPhone,
        plan: newPlan,
      });
      setInstitutes((prev) => [institute, ...prev]);
      setLicenses((prev) => [license, ...prev]);
      setLastCreatedLicense(license);
      setNewName("");
      setNewEmail("");
      setNewPhone("");
    } finally {
      setCreatingLicense(false);
    }
  };

  const handleCopyInvite = async (license: LicenseRecord) => {
    const msg = buildLicenseWhatsAppInvite(license);
    await navigator.clipboard.writeText(msg).catch(() => {});
    setCopiedKey(license.licenseKey);
    setTimeout(() => setCopiedKey(null), 2400);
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

  if (!mounted) {
    return (
      <AppShell pageTitle="Super Admin">
        <div className="mx-auto max-w-6xl px-4 py-12 text-center text-xs text-slate-400">
          Loading Super Admin console...
        </div>
      </AppShell>
    );
  }

  if (!unlocked) {
    return (
      <AppShell pageTitle="Super Admin">
        <div className="mx-auto flex min-h-[70vh] max-w-md items-center justify-center px-4 py-10">
          <form
            onSubmit={handlePinSubmit}
            className="w-full space-y-5 rounded-lg border border-[#E2E8F0] bg-white p-6 sm:p-8"
          >
            <div className="flex flex-col items-center text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-lg bg-[#0F172A] text-[#F59E0B]">
                <Lock className="h-5 w-5" />
              </div>
              <h1 className="text-lg font-semibold text-[#0F172A]">
                Super Admin Payment Panel
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                Enter your owner passcode / PIN to manage coaching center
                licenses and payments.
              </p>
            </div>

            <div>
              <label
                htmlFor="admin-pin-input"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Owner Passcode / PIN
              </label>
              <input
                id="admin-pin-input"
                type="password"
                inputMode="numeric"
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter PIN (default: 2026)"
                className="min-h-[44px] w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm tracking-widest text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
              />
            </div>

            {pinError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {pinError}
              </div>
            )}

            <button
              type="submit"
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-md bg-[#0F172A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Unlock className="h-4 w-4 text-[#F59E0B]" />
              Unlock Super Admin
            </button>

            <p className="text-center text-[11px] text-slate-400">
              Configured via <code className="font-mono">NEXT_PUBLIC_ADMIN_PIN</code>{" "}
              (local testing fallback: <code className="font-mono">2026</code>)
            </p>
          </form>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell pageTitle="Super Admin">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
              Super Admin Payment &amp; License Panel
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Generate <code className="font-mono">PP-YYYY-XXXX</code> license
              keys, manage paid coaching plans, and control tenant access.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              {showAddForm ? "Hide License Form" : "Generate License Key"}
            </button>
            <button
              type="button"
              onClick={handleLockAdmin}
              className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Lock className="h-3.5 w-3.5 text-slate-500" />
              Lock
            </button>
          </div>
        </div>

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
            <span className="text-xs font-medium text-slate-500">
              Total Institutes
            </span>
            <p className="mt-1.5 text-2xl font-semibold text-[#0F172A]">
              {summary.total}
            </p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
            <span className="text-xs font-medium text-slate-500">
              Active Paid
            </span>
            <p className="mt-1.5 text-2xl font-semibold text-emerald-700">
              {summary.activePaid}
            </p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
            <span className="text-xs font-medium text-slate-500">
              On 3-Day Trial
            </span>
            <p className="mt-1.5 text-2xl font-semibold text-[#2563EB]">
              {summary.onTrial}
            </p>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
            <span className="text-xs font-medium text-slate-500">Expired</span>
            <p className="mt-1.5 text-2xl font-semibold text-red-700">
              {summary.expiredOrLocked}
            </p>
          </div>
        </div>

        {/* Add New Institute / Generate License Key Form */}
        {showAddForm && (
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#2563EB]" />
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Add New Institute / Generate License Key
              </h2>
            </div>

            <form
              onSubmit={(e) => void handleGenerateLicense(e)}
              className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Institute Name *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Kozhikode Achievers"
                  className="min-h-[44px] sm:min-h-[38px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Owner Email *
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="owner@academy.in"
                  className="min-h-[44px] sm:min-h-[38px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+91 98470 00000"
                  className="min-h-[44px] sm:min-h-[38px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Plan
                </label>
                <select
                  value={newPlan}
                  onChange={(e) =>
                    setNewPlan(e.target.value as SubscriptionPlan)
                  }
                  className="min-h-[44px] sm:min-h-[38px] w-full rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
                >
                  <option value="trial">Trial 3 Days (Free)</option>
                  <option value="monthly">Monthly ₹1,500</option>
                  <option value="annual">Annual ₹12,000</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={creatingLicense}
                  className="flex min-h-[44px] sm:min-h-[38px] w-full items-center justify-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#F59E0B]" />
                  {creatingLicense ? "Generating..." : "Generate License Key"}
                </button>
              </div>
            </form>

            {lastCreatedLicense && (
              <div className="flex flex-col justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50/70 p-3.5 sm:flex-row sm:items-center">
                <div className="space-y-0.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span className="font-semibold text-emerald-950">
                      Generated Key for {lastCreatedLicense.instituteName}:
                    </span>
                    <code className="rounded border border-emerald-300 bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#0F172A]">
                      {lastCreatedLicense.licenseKey}
                    </code>
                  </div>
                  <p className="pl-6 text-[11px] text-emerald-800">
                    Bound to email {lastCreatedLicense.ownerEmail} • Valid until{" "}
                    {new Date(lastCreatedLicense.validUntil).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite(lastCreatedLicense)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                  >
                    {copiedKey === lastCreatedLicense.licenseKey ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied Invite!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy WhatsApp Invite
                      </>
                    )}
                  </button>
                  <a
                    href={buildLicenseWhatsAppUrl(lastCreatedLicense)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Send on WhatsApp
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Institutes & Payments Table */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="flex flex-col justify-between gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Institutes &amp; Payments ({filteredInstitutes.length})
              </h2>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-3 sm:top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search institute, email, or PP-YYYY-XXXX..."
                className="min-h-[44px] sm:min-h-[34px] w-full rounded-md border border-[#E2E8F0] bg-[#F8FAFC] pl-8 pr-3 py-1.5 text-base sm:text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Institute</th>
                  <th className="px-4 py-3">License Key</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Valid Until</th>
                  <th className="px-5 py-3 text-right">Payment Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredInstitutes.map((inst) => {
                  const trial = getTrialStatus(inst, nowDate);
                  const lic = findLicenseForInstitute(inst);
                  const licenseKey =
                    inst.subscription.licenseKey || lic?.licenseKey;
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
                              {inst.email || inst.subtitle || inst.id}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        {licenseKey ? (
                          <div className="flex items-center gap-1.5">
                            <code className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0F172A]">
                              {licenseKey}
                            </code>
                            {lic && (
                              <button
                                type="button"
                                onClick={() => void handleCopyInvite(lic)}
                                title="Copy WhatsApp Invite"
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#2563EB]"
                              >
                                {copiedKey === lic.licenseKey ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                        {lic?.boundDeviceId && (
                          <p className="mt-0.5 font-mono text-[10px] text-emerald-700">
                            Bound ({lic.boundDeviceId.slice(0, 8)})
                          </p>
                        )}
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
                          <option value="trial">Trial (3d)</option>
                          <option value="monthly">Monthly ₹1,500</option>
                          <option value="annual">Annual ₹12,000</option>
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

                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handlePaidExtension(inst, 30)}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                          >
                            <CalendarPlus className="h-3.5 w-3.5 text-[#2563EB]" />
                            +30 Days (Paid)
                          </button>

                          <button
                            type="button"
                            onClick={() => void handlePaidExtension(inst, 365)}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                          >
                            <CalendarPlus className="h-3.5 w-3.5 text-[#F59E0B]" />
                            +365 Days (Paid)
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleToggleLock(inst)}
                            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium ${
                              inst.subscription.status === "suspended"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                : "border-red-200 bg-white text-red-700 hover:bg-red-50"
                            }`}
                          >
                            {inst.subscription.status === "suspended" ? (
                              <>
                                <Unlock className="h-3.5 w-3.5" />
                                Unlock / Activate
                              </>
                            ) : (
                              <>
                                <Lock className="h-3.5 w-3.5" />
                                Suspend / Lock
                              </>
                            )}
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
      </div>
    </AppShell>
  );
}
