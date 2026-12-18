"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Building2,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Inbox,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import {
  buildAdminReplyWhatsAppUrl,
  fetchAllAdminRequests,
  updateAdminRequest,
} from "@/lib/admin-requests";
import {
  fetchAllInstitutes,
  upsertInstitute,
} from "@/lib/firestore-service";
import { toInstituteTitleCase } from "@/lib/format";
import {
  buildLicenseWhatsAppInvite,
  buildLicenseWhatsAppUrl,
  createLicenseRecord,
  fetchAllLicenses,
  syncLicenseFromInstituteAction,
} from "@/lib/licenses";
import { DEFAULT_INSTITUTES_SEED } from "@/lib/sample-data";
import { getTrialStatus } from "@/lib/trial";
import {
  AdminRequest,
  AdminRequestStatus,
  Institute,
  LicenseRecord,
  SubscriptionPlan,
  SubscriptionStatus,
} from "@/types/schema";

type ConsoleTab = "inbox" | "licenses" | "institutes";
type InboxFilter = "all" | "open" | "registrations" | "support";

function addDaysToIso(baseIso: string, days: number): string {
  const now = Date.now();
  const parsed = new Date(baseIso).getTime();
  const start = Number.isNaN(parsed) || parsed < now ? now : parsed;
  return new Date(start + days * 24 * 60 * 60 * 1000).toISOString();
}

export default function OwnerConsolePage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [serverConfigured, setServerConfigured] = useState(true);

  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [verifyingPin, setVerifyingPin] = useState(false);

  const [activeTab, setActiveTab] = useState<ConsoleTab>("inbox");
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>("all");
  const [nowDate, setNowDate] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [requests, setRequests] = useState<AdminRequest[]>([]);
  const [institutes, setInstitutes] = useState<Institute[]>(
    DEFAULT_INSTITUTES_SEED
  );
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);

  // License generator state
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newPlan, setNewPlan] = useState<SubscriptionPlan>("monthly");
  const [creatingLicense, setCreatingLicense] = useState(false);
  const [lastCreatedLicense, setLastCreatedLicense] =
    useState<LicenseRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Search & action feedback
  const [searchQuery, setSearchQuery] = useState("");
  const [approvingReqId, setApprovingReqId] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [reqList, instList, licList] = await Promise.all([
        fetchAllAdminRequests(),
        fetchAllInstitutes(),
        fetchAllLicenses(),
      ]);
      setRequests(reqList);
      setInstitutes(instList);
      setLicenses(licList);
      setNowDate(new Date());
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const res = await fetch("/api/admin/verify", { cache: "no-store" });
        const data = (await res.json()) as {
          authenticated?: boolean;
          configured?: boolean;
        };
        if (!active) return;
        setServerConfigured(data.configured !== false);
        if (data.authenticated) {
          setAuthenticated(true);
          void loadWorkspaceData();
        }
      } catch {
        // Ignore network errors
      } finally {
        if (active) setCheckingAuth(false);
      }
    }
    void checkSession();

    const onLocalSync = () => {
      void loadWorkspaceData();
    };
    window.addEventListener("parikshapro-admin-requests-updated", onLocalSync);
    window.addEventListener("parikshapro-institutes-updated", onLocalSync);
    window.addEventListener("parikshapro-licenses-updated", onLocalSync);
    return () => {
      active = false;
      window.removeEventListener(
        "parikshapro-admin-requests-updated",
        onLocalSync
      );
      window.removeEventListener("parikshapro-institutes-updated", onLocalSync);
      window.removeEventListener("parikshapro-licenses-updated", onLocalSync);
    };
  }, [loadWorkspaceData]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError("");
    setVerifyingPin(true);
    try {
      const res = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinInput }),
      });
      const data = (await res.json()) as {
        authenticated?: boolean;
        error?: string;
      };
      if (!res.ok || !data.authenticated) {
        setPinError(data.error || "Invalid credentials.");
        return;
      }
      setAuthenticated(true);
      setPinInput("");
      await loadWorkspaceData();
    } catch {
      setPinError("Unable to reach verification service.");
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/admin/verify", { method: "DELETE" }).catch(() => {});
    setAuthenticated(false);
    setPinInput("");
  };

  const openRequestsCount = useMemo(
    () =>
      requests.filter(
        (r) =>
          r.status === "pending" ||
          r.status === "open" ||
          r.status === "in_progress"
      ).length,
    [requests]
  );

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (inboxFilter === "open") {
        return req.status !== "resolved";
      }
      if (inboxFilter === "registrations") {
        return req.type === "registration";
      }
      if (inboxFilter === "support") {
        return req.type === "complaint" || req.type === "support";
      }
      return true;
    });
  }, [inboxFilter, requests]);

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

  const handleApproveRegistration = async (req: AdminRequest) => {
    setApprovingReqId(req.id);
    try {
      const plan: SubscriptionPlan = req.planRequested || "monthly";
      const { license, institute } = await createLicenseRecord({
        instituteName: req.instituteName,
        ownerEmail: req.ownerEmail || `${req.phone}@parikshapro.in`,
        phone: req.phone,
        plan,
      });

      const updatedReq = await updateAdminRequest(req.id, {
        status: "resolved",
        licenseKey: license.licenseKey,
      });

      setInstitutes((prev) => [institute, ...prev]);
      setLicenses((prev) => [license, ...prev]);
      setLastCreatedLicense(license);
      if (updatedReq) {
        setRequests((prev) =>
          prev.map((item) => (item.id === req.id ? updatedReq : item))
        );
      }
    } finally {
      setApprovingReqId(null);
    }
  };

  const handleUpdateRequestStatus = async (
    id: string,
    status: AdminRequestStatus
  ) => {
    const updated = await updateAdminRequest(id, { status });
    if (updated) {
      setRequests((prev) =>
        prev.map((item) => (item.id === id ? updated : item))
      );
    }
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
  };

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

  // 1. Auth Checking Skeleton
  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1120] p-4 text-xs text-slate-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#F59E0B]" />
        Verifying session...
      </div>
    );
  }

  // 2. Minimal Dark-Themed PIN Gate (ZERO hints about any default PIN)
  if (!authenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B1120] px-4 py-10">
        <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-[#111827] p-6 sm:p-8 shadow-2xl">
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-[#0F172A] text-[#F59E0B]">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight text-white">
              Owner Console
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Restricted administrative access
            </p>
          </div>

          {!serverConfigured && (
            <div className="mb-4 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Server PIN environment variable is not configured.
              </span>
            </div>
          )}

          <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-4">
            <div>
              <label
                htmlFor="owner-pin-input"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Passcode / PIN
              </label>
              <input
                id="owner-pin-input"
                type="password"
                autoComplete="current-password"
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="••••••••"
                className="min-h-[48px] w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3.5 py-2.5 text-base tracking-widest text-white placeholder:text-slate-600 focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            {pinError && (
              <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{pinError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={verifyingPin}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-3 text-xs font-semibold text-white transition hover:bg-blue-600 disabled:opacity-50"
            >
              {verifyingPin ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Unlock className="h-4 w-4" />
              )}
              {verifyingPin ? "Verifying..." : "Unlock Console"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 3. Authenticated Mobile-First Owner Console
  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 pb-24 lg:pb-10">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0F172A]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-[#1E293B] text-[#F59E0B]">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-white">
                ParikshaPro Owner
              </p>
              <p className="text-[10px] text-slate-400">
                {openRequestsCount} open requests • {summary.total} institutes
              </p>
            </div>
          </div>

          {/* Desktop Top Tabs */}
          <div className="hidden items-center gap-1 rounded-lg border border-slate-800 bg-[#0B1120] p-1 lg:flex">
            {(
              [
                {
                  id: "inbox",
                  label: `Inbox (${openRequestsCount})`,
                  icon: Inbox,
                },
                { id: "licenses", label: "Licenses", icon: KeyRound },
                { id: "institutes", label: "Institutes", icon: Building2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-[#2563EB] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadWorkspaceData()}
              disabled={refreshing}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-[#1E293B] text-slate-300 hover:text-white"
              aria-label="Refresh data"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6">
        {/* TAB 1: INBOX / REQUESTS */}
        {activeTab === "inbox" && (
          <div className="space-y-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Inbox &amp; Support Requests
                </h2>
                <p className="text-xs text-slate-400">
                  Approve academy registrations, issue license keys, and resolve
                  support or complaint tickets.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "open", label: "Pending / Open" },
                    { id: "registrations", label: "Registrations" },
                    { id: "support", label: "Support & Complaints" },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setInboxFilter(pill.id)}
                    className={`min-h-[36px] rounded-md border px-3 py-1 text-xs font-medium transition ${
                      inboxFilter === pill.id
                        ? "border-[#F59E0B] bg-[#F59E0B] text-[#0F172A] font-semibold"
                        : "border-slate-700 bg-[#111827] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredRequests.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-10 text-center">
                <Inbox className="mx-auto mb-2 h-7 w-7 text-slate-600" />
                <p className="text-sm font-medium text-slate-300">
                  No requests in this view
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  New registrations from /register and support tickets from Help /
                  Support appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRequests.map((req) => {
                  const isResolved = req.status === "resolved";
                  return (
                    <div
                      key={req.id}
                      className="rounded-xl border border-slate-800 bg-[#111827] p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                req.type === "registration"
                                  ? "bg-blue-500/20 text-blue-300 border border-blue-500/30"
                                  : req.type === "complaint"
                                  ? "bg-red-500/20 text-red-300 border border-red-500/30"
                                  : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                              }`}
                            >
                              {req.type}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                isResolved
                                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                  : req.status === "in_progress"
                                  ? "bg-purple-500/20 text-purple-300 border border-purple-500/30"
                                  : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                              }`}
                            >
                              {req.status.replace("_", " ")}
                            </span>
                            {req.planRequested && (
                              <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                                Plan: {req.planRequested}
                              </span>
                            )}
                          </div>

                          <h3 className="text-sm font-bold text-white">
                            {toInstituteTitleCase(req.instituteName)}
                          </h3>
                          <p className="font-mono text-[11px] text-slate-400">
                            {req.phone || "No phone"}
                            {req.ownerEmail ? ` • ${req.ownerEmail}` : ""}
                          </p>
                        </div>

                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <Clock className="h-3 w-3" />
                          {new Date(req.createdAt).toLocaleString()}
                        </span>
                      </div>

                      {req.message && (
                        <p className="rounded-lg border border-slate-800 bg-[#0B1120] px-3.5 py-2.5 text-xs text-slate-300 leading-relaxed">
                          {req.message}
                        </p>
                      )}

                      {req.licenseKey && (
                        <div className="inline-flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>Issued Key:</span>
                          <code className="font-mono font-bold text-white">
                            {req.licenseKey}
                          </code>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2 pt-1">
                        {req.type === "registration" && !req.licenseKey && (
                          <button
                            type="button"
                            disabled={approvingReqId === req.id}
                            onClick={() => void handleApproveRegistration(req)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-60"
                          >
                            {approvingReqId === req.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <KeyRound className="h-3.5 w-3.5 text-[#F59E0B]" />
                            )}
                            Approve &amp; Generate License Key
                          </button>
                        )}

                        {!isResolved && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateRequestStatus(
                                  req.id,
                                  "in_progress"
                                )
                              }
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                            >
                              In Progress
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateRequestStatus(
                                  req.id,
                                  "resolved"
                                )
                              }
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Mark Resolved
                            </button>
                          </>
                        )}

                        <a
                          href={buildAdminReplyWhatsAppUrl(req)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Reply via WhatsApp
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: LICENSES */}
        {activeTab === "licenses" && (
          <div className="space-y-5">
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#F59E0B]" />
                <h2 className="text-base font-semibold text-white">
                  Generate New License Key (PP-YYYY-XXXX)
                </h2>
              </div>

              <form
                onSubmit={(e) => void handleGenerateLicense(e)}
                className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Institute Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g., Kozhikode Achievers"
                    className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-base sm:text-xs text-white focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Owner Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="owner@academy.in"
                    className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-base sm:text-xs text-white focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="+91 98470 00000"
                    className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-base sm:text-xs text-white focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Plan
                  </label>
                  <select
                    value={newPlan}
                    onChange={(e) =>
                      setNewPlan(e.target.value as SubscriptionPlan)
                    }
                    className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-base sm:text-xs text-white focus:border-[#2563EB] focus:outline-none"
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
                    className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-60"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-[#F59E0B]" />
                    {creatingLicense ? "Generating..." : "Generate Key"}
                  </button>
                </div>
              </form>

              {lastCreatedLicense && (
                <div className="flex flex-col justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 sm:flex-row sm:items-center">
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span className="font-semibold text-white">
                        {lastCreatedLicense.instituteName}:
                      </span>
                      <code className="rounded border border-emerald-400/40 bg-[#0B1120] px-2.5 py-0.5 font-mono text-xs font-bold text-[#F59E0B]">
                        {lastCreatedLicense.licenseKey}
                      </code>
                    </div>
                    <p className="text-[11px] text-slate-300">
                      Email: {lastCreatedLicense.ownerEmail} • Valid until{" "}
                      {new Date(
                        lastCreatedLicense.validUntil
                      ).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyInvite(lastCreatedLicense)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      {copiedKey === lastCreatedLicense.licenseKey ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copied!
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
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Send on WhatsApp
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Issued Keys List */}
            <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
              <div className="border-b border-slate-800 px-5 py-3.5">
                <h3 className="text-sm font-semibold text-white">
                  Issued Serial Keys ({licenses.length})
                </h3>
              </div>
              {licenses.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No license keys generated yet. Create one above or approve a
                  registration from Inbox.
                </div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {licenses.map((lic) => (
                    <div
                      key={lic.licenseKey}
                      className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="rounded border border-slate-700 bg-[#0B1120] px-2.5 py-0.5 font-mono text-xs font-bold text-[#F59E0B]">
                            {lic.licenseKey}
                          </code>
                          <span className="text-xs font-semibold text-white">
                            {lic.instituteName}
                          </span>
                          <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] uppercase text-slate-300">
                            {lic.plan}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {lic.ownerEmail} •{" "}
                          {lic.boundDeviceId
                            ? `Bound (${lic.boundDeviceId.slice(0, 8)})`
                            : "Unbound"}{" "}
                          • Expires{" "}
                          {new Date(lic.validUntil).toLocaleDateString()}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyInvite(lic)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                        >
                          {copiedKey === lic.licenseKey ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy Invite
                        </button>
                        <a
                          href={buildLicenseWhatsAppUrl(lic)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: INSTITUTES & PAYMENTS */}
        {activeTab === "institutes" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                <span className="text-[11px] font-medium text-slate-400">
                  Total Institutes
                </span>
                <p className="mt-1 text-2xl font-bold text-white">
                  {summary.total}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                <span className="text-[11px] font-medium text-slate-400">
                  Active Paid
                </span>
                <p className="mt-1 text-2xl font-bold text-emerald-400">
                  {summary.activePaid}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                <span className="text-[11px] font-medium text-slate-400">
                  On 3-Day Trial
                </span>
                <p className="mt-1 text-2xl font-bold text-[#60A5FA]">
                  {summary.onTrial}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                <span className="text-[11px] font-medium text-slate-400">
                  Expired / Locked
                </span>
                <p className="mt-1 text-2xl font-bold text-red-400">
                  {summary.expiredOrLocked}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-800 px-5 py-3.5 sm:flex-row sm:items-center">
                <h2 className="text-sm font-semibold text-white">
                  Institutes &amp; License Management ({filteredInstitutes.length})
                </h2>

                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search institute, email, or key..."
                    className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-[#0B1120] pl-9 pr-3 py-2 text-base sm:text-xs text-white focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              <div className="divide-y divide-slate-800">
                {filteredInstitutes.map((inst) => {
                  const trial = getTrialStatus(inst, nowDate);
                  const lic = findLicenseForInstitute(inst);
                  const licenseKey =
                    inst.subscription.licenseKey || lic?.licenseKey;
                  const effectiveStatus =
                    inst.subscription.status === "suspended"
                      ? "suspended"
                      : !trial.isLocked
                      ? "active"
                      : "expired";

                  return (
                    <div
                      key={inst.id}
                      className="flex flex-col justify-between gap-3 p-4 lg:flex-row lg:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {toInstituteTitleCase(inst.instituteName)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                              effectiveStatus === "active"
                                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                                : effectiveStatus === "suspended"
                                ? "border-red-500/30 bg-red-500/15 text-red-300"
                                : "border-amber-500/30 bg-amber-500/15 text-amber-300"
                            }`}
                          >
                            {effectiveStatus === "active" ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <ShieldAlert className="h-3 w-3" />
                            )}
                            {effectiveStatus}
                          </span>
                          <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                            {inst.subscription.plan}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {inst.email || inst.subtitle || inst.id} • Valid until{" "}
                          <span className="font-mono text-slate-300">
                            {new Date(
                              inst.subscription.validUntil
                            ).toLocaleDateString()}
                          </span>
                          {licenseKey && (
                            <>
                              {" "}
                              • Key:{" "}
                              <code className="font-mono text-[#F59E0B]">
                                {licenseKey}
                              </code>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handlePaidExtension(inst, 30)}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                        >
                          <CalendarPlus className="h-3.5 w-3.5 text-[#60A5FA]" />
                          +30 Days (Paid)
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePaidExtension(inst, 365)}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                        >
                          <CalendarPlus className="h-3.5 w-3.5 text-[#F59E0B]" />
                          +365 Days (Paid)
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleLock(inst)}
                          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                            inst.subscription.status === "suspended"
                              ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                              : "border-red-500/30 bg-red-500/15 text-red-300 hover:bg-red-500/25"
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
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile & Tablet Fixed Bottom Navigation Bar (Inbox / Licenses / Institutes) */}
      <nav
        aria-label="Owner Console Navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-[#0F172A]/95 backdrop-blur lg:hidden pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3">
          {(
            [
              {
                id: "inbox",
                label: "Inbox",
                icon: Inbox,
                badge: openRequestsCount,
              },
              { id: "licenses", label: "Licenses", icon: KeyRound, badge: 0 },
              {
                id: "institutes",
                label: "Institutes",
                icon: Building2,
                badge: 0,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex min-h-[58px] flex-col items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold transition ${
                  active ? "text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span
                  className={`relative flex h-7 w-11 items-center justify-center rounded-full ${
                    active ? "bg-[#2563EB] text-white" : ""
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.badge > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F59E0B] px-1 text-[9px] font-bold text-[#0F172A]">
                      {tab.badge}
                    </span>
                  )}
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
