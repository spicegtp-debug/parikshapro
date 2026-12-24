"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Building2,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Inbox,
  KeyRound,
  LayoutGrid,
  LifeBuoy,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  TrendingUp,
  Unlock,
  X,
} from "lucide-react";
import OwnerInspectDrawer from "@/components/OwnerInspectDrawer";
import {
  buildOwnerReminderWhatsAppUrl,
  resolveInstituteEntitlements,
} from "@/lib/plan-entitlements";
import {
  buildAdminReplyWhatsAppUrl,
  fetchAllAdminRequests,
  updateAdminRequestWithResult,
} from "@/lib/admin-requests";
import { getErrorMessage, isFirebaseConfigured } from "@/lib/firebase";
import {
  fetchAllInstitutes,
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
  OwnerAuditLogEntry,
  SubscriptionPlan,
  SubscriptionStatus,
} from "@/types/schema";

type ConsoleView =
  | "home"
  | "inbox"
  | "licenses"
  | "institutes"
  | "support"
  | "revenue"
  | "settings";

type InboxFilter = "all" | "open" | "registrations" | "support";
type InstituteFilter = "all" | "trial" | "expiring3d" | "expired" | "near_quota";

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
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const [activeView, setActiveView] = useState<ConsoleView>("home");
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>("all");
  const [instituteFilter, setInstituteFilter] = useState<InstituteFilter>("all");
  const [nowDate, setNowDate] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [requests, setRequests] = useState<AdminRequest[]>([]);
  const [institutes, setInstitutes] = useState<Institute[]>(
    DEFAULT_INSTITUTES_SEED
  );
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<OwnerAuditLogEntry[]>([]);
  const [inspectingInstituteId, setInspectingInstituteId] = useState<string | null>(null);

  // License generator state
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newPlan, setNewPlan] = useState<SubscriptionPlan>("monthly");
  const [creatingLicense, setCreatingLicense] = useState(false);
  const [lastCreatedLicense, setLastCreatedLicense] =
    useState<LicenseRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copiedOnlyKey, setCopiedOnlyKey] = useState<string | null>(null);

  // Search, approval loading & error banner
  const [searchQuery, setSearchQuery] = useState("");
  const [approvingReqId, setApprovingReqId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [reqList, instList, licList, auditRes] = await Promise.all([
        fetchAllAdminRequests(),
        fetchAllInstitutes(),
        fetchAllLicenses(),
        fetch("/api/owner/actions", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : { logs: [] }))
          .catch(() => ({ logs: [] })),
      ]);
      setRequests(reqList);
      setInstitutes(instList);
      setLicenses(licList);
      if (Array.isArray(auditRes?.logs)) {
        setAuditLogs(auditRes.logs);
      }
      setNowDate(new Date());
    } catch (err) {
      setActionError(`Sync error: ${getErrorMessage(err)}`);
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
          locked?: boolean;
          retryAfterSeconds?: number;
        };
        if (!active) return;
        setServerConfigured(data.configured !== false);
        if (data.locked && typeof data.retryAfterSeconds === "number") {
          setCooldownSeconds(data.retryAfterSeconds);
        }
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

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownSeconds > 0) return;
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
        retryAfterSeconds?: number;
      };
      if (res.status === 429 && typeof data.retryAfterSeconds === "number") {
        setCooldownSeconds(data.retryAfterSeconds);
        setPinError(data.error || "Too many failed attempts.");
        return;
      }
      if (!res.ok || !data.authenticated) {
        setPinError(data.error || "Invalid credentials.");
        return;
      }
      setAuthenticated(true);
      setCooldownSeconds(0);
      setPinInput("");
      await loadWorkspaceData();
    } catch {
      setPinError("Unable to reach verification service.");
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/owner/logout", { method: "POST" }).catch(() => {});
    setAuthenticated(false);
    setPinInput("");
    setActiveView("home");
  };

  const openRequestsCount = useMemo(
    () => requests.filter((r) => r.status !== "resolved").length,
    [requests]
  );

  const openSupportCount = useMemo(
    () =>
      requests.filter(
        (r) =>
          (r.type === "complaint" || r.type === "support") &&
          r.status !== "resolved"
      ).length,
    [requests]
  );

  const supportRequests = useMemo(
    () =>
      requests.filter((r) => r.type === "complaint" || r.type === "support"),
    [requests]
  );

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (inboxFilter === "open") return req.status !== "resolved";
      if (inboxFilter === "registrations") return req.type === "registration";
      if (inboxFilter === "support") {
        return req.type === "complaint" || req.type === "support";
      }
      return true;
    });
  }, [inboxFilter, requests]);

  const summary = useMemo(() => {
    let activePaid = 0;
    let monthlyCount = 0;
    let annualCount = 0;
    let onTrial = 0;
    let expiringSoon = 0;
    let expiring3d = 0;
    let expiredOrLocked = 0;
    let totalAiPapersMonth = 0;
    let totalAiAuditsMonth = 0;

    const nowMs = nowDate ? nowDate.getTime() : 0;

    for (const inst of institutes) {
      const ent = resolveInstituteEntitlements(inst, nowDate);
      totalAiPapersMonth += ent.usage.aiPapersGenerated;
      totalAiAuditsMonth += ent.usage.aiAuditsRun;

      const trial = getTrialStatus(inst, nowDate);
      if (inst.subscription.status === "suspended" || ent.readOnlyGrace || trial.isLocked) {
        expiredOrLocked++;
      } else if (inst.subscription.plan === "trial") {
        onTrial++;
        expiringSoon++;
        if (nowMs > 0) {
          const validMs = new Date(ent.effectiveEndIso || inst.subscription.validUntil).getTime();
          if (!Number.isNaN(validMs)) {
            const daysLeft = (validMs - nowMs) / (1000 * 60 * 60 * 24);
            if (daysLeft >= 0 && daysLeft <= 3) expiring3d++;
          }
        }
      } else {
        activePaid++;
        if (inst.subscription.plan === "annual") annualCount++;
        else monthlyCount++;

        if (nowMs > 0) {
          const validMs = new Date(inst.subscription.validUntil).getTime();
          if (!Number.isNaN(validMs)) {
            const daysLeft = (validMs - nowMs) / (1000 * 60 * 60 * 24);
            if (daysLeft >= 0 && daysLeft <= 7) expiringSoon++;
            if (daysLeft >= 0 && daysLeft <= 3) expiring3d++;
          }
        }
      }
    }

    const estimatedAnnualized = monthlyCount * 1500 * 12 + annualCount * 12000;
    const estimatedMonthly = monthlyCount * 1500 + annualCount * 1000;

    return {
      total: institutes.length,
      activePaid,
      monthlyCount,
      annualCount,
      onTrial,
      expiringSoon,
      expiring3d,
      expiredOrLocked,
      totalAiPapersMonth,
      totalAiAuditsMonth,
      estimatedMonthly,
      estimatedAnnualized,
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
    const nowRef = nowDate;
    const nowMs = nowRef ? nowRef.getTime() : 0;

    return institutes.filter((inst) => {
      const ent = resolveInstituteEntitlements(inst, nowRef);
      const trial = getTrialStatus(inst, nowRef);
      const isExpiredOrGrace =
        inst.subscription.status === "suspended" || ent.readOnlyGrace || trial.isLocked;
      const validMs = new Date(ent.effectiveEndIso || inst.subscription.validUntil).getTime();
      const daysLeft =
        nowMs > 0 && !Number.isNaN(validMs)
          ? (validMs - nowMs) / (1000 * 60 * 60 * 24)
          : 999;
      const paperPct =
        ent.quotas.maxAiPapersPerMonth > 0
          ? ent.usage.aiPapersGenerated / ent.quotas.maxAiPapersPerMonth
          : 0;
      const auditPct =
        ent.quotas.maxAiAuditsPerMonth > 0
          ? ent.usage.aiAuditsRun / ent.quotas.maxAiAuditsPerMonth
          : 0;

      if (instituteFilter === "trial" && inst.subscription.plan !== "trial") {
        return false;
      }
      if (instituteFilter === "expiring3d" && (isExpiredOrGrace || daysLeft > 3 || daysLeft < 0)) {
        return false;
      }
      if (instituteFilter === "expired" && !isExpiredOrGrace) {
        return false;
      }
      if (instituteFilter === "near_quota" && Math.max(paperPct, auditPct) < 0.8) {
        return false;
      }

      if (!q) return true;
      const lic = findLicenseForInstitute(inst);
      const hay = [
        inst.instituteName,
        inst.email || "",
        inst.phone || "",
        inst.planTier || "",
        inst.subscription.licenseKey || "",
        lic?.licenseKey || "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [institutes, licenses, searchQuery, instituteFilter, nowDate]);

  const handleApproveRegistration = async (req: AdminRequest) => {
    setActionError(null);
    setApprovingReqId(req.id);
    try {
      const plan: SubscriptionPlan = req.planRequested || "monthly";
      const {
        license,
        institute,
        cloudError: licenseCloudError,
      } = await createLicenseRecord({
        instituteName: req.instituteName,
        ownerEmail: req.ownerEmail || `${req.phone}@parikshapro.in`,
        phone: req.phone,
        plan,
      });

      const { request: updatedReq, cloudError: reqCloudError } =
        await updateAdminRequestWithResult(
          req.id,
          {
            status: "resolved",
            licenseKey: license.licenseKey,
          },
          req
        );

      setInstitutes((prev) => [
        institute,
        ...prev.filter((item) => item.id !== institute.id),
      ]);
      setLicenses((prev) => [
        license,
        ...prev.filter((item) => item.licenseKey !== license.licenseKey),
      ]);
      setLastCreatedLicense(license);
      setRequests((prev) =>
        prev.map((item) => (item.id === req.id ? updatedReq : item))
      );

      const cloudErrors = [licenseCloudError, reqCloudError].filter(
        Boolean
      ) as string[];
      if (cloudErrors.length > 0) {
        setActionError(
          `Key ${license.licenseKey} was generated locally, but Firestore sync failed: ${cloudErrors[0]}`
        );
      }
    } catch (err) {
      setActionError(
        `Failed to approve registration: ${getErrorMessage(err)}`
      );
    } finally {
      setApprovingReqId(null);
    }
  };

  const handleUpdateRequestStatus = async (
    id: string,
    status: AdminRequestStatus
  ) => {
    setActionError(null);
    try {
      const currentReq = requests.find((r) => r.id === id);
      const { request: updated, cloudError } = await updateAdminRequestWithResult(
        id,
        { status },
        currentReq
      );
      setRequests((prev) =>
        prev.map((item) => (item.id === id ? updated : item))
      );
      if (cloudError) {
        setActionError(`Updated locally, but Firestore sync failed: ${cloudError}`);
      }
    } catch (err) {
      setActionError(`Failed to update request: ${getErrorMessage(err)}`);
    }
  };

  const handleGenerateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    setActionError(null);
    setCreatingLicense(true);
    try {
      const { license, institute, cloudError } = await createLicenseRecord({
        instituteName: newName,
        ownerEmail: newEmail,
        phone: newPhone,
        plan: newPlan,
      });
      setInstitutes((prev) => [
        institute,
        ...prev.filter((item) => item.id !== institute.id),
      ]);
      setLicenses((prev) => [
        license,
        ...prev.filter((item) => item.licenseKey !== license.licenseKey),
      ]);
      setLastCreatedLicense(license);
      setNewName("");
      setNewEmail("");
      setNewPhone("");
      if (cloudError) {
        setActionError(
          `Key ${license.licenseKey} was generated locally, but Firestore sync failed: ${cloudError}`
        );
      }
    } catch (err) {
      setActionError(`Failed to generate license key: ${getErrorMessage(err)}`);
    } finally {
      setCreatingLicense(false);
    }
  };

  const handleCopyKey = async (licenseKey: string) => {
    await navigator.clipboard.writeText(licenseKey).catch(() => {});
    setCopiedOnlyKey(licenseKey);
    setTimeout(() => setCopiedOnlyKey(null), 2400);
  };

  const handleCopyInvite = async (license: LicenseRecord) => {
    const msg = buildLicenseWhatsAppInvite(license);
    await navigator.clipboard.writeText(msg).catch(() => {});
    setCopiedKey(license.licenseKey);
    setTimeout(() => setCopiedKey(null), 2400);
  };

  const handlePaidExtension = async (inst: Institute, days: 30 | 365) => {
    setActionError(null);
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
    try {
      const serverRes = await fetch("/api/owner/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_trial_and_status",
          instituteId: inst.id,
          instituteName: inst.instituteName,
          instituteSnapshot: updated,
          plan: targetPlan,
          status: "active",
          validUntil: nextValidUntil,
        }),
      });
      const serverData = await serverRes.json().catch(() => ({}));
      if (serverData.auditEntry) {
        setAuditLogs((prev) => [serverData.auditEntry, ...prev]);
      }
      await syncLicenseFromInstituteAction(updated, {
        upgradePaidPlan: targetPlan,
      });
      setLicenses(await fetchAllLicenses());
      if (!serverRes.ok && serverData.message) {
        setActionError(`Updated locally, but server sync failed: ${serverData.message}`);
      }
    } catch (err) {
      setActionError(`Failed to extend subscription: ${getErrorMessage(err)}`);
    }
  };

  const handleToggleLock = async (inst: Institute) => {
    setActionError(null);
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
    try {
      const serverRes = await fetch("/api/owner/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_trial_and_status",
          instituteId: inst.id,
          instituteName: inst.instituteName,
          instituteSnapshot: updated,
          status: nextStatus,
        }),
      });
      const serverData = await serverRes.json().catch(() => ({}));
      if (serverData.auditEntry) {
        setAuditLogs((prev) => [serverData.auditEntry, ...prev]);
      }
      await syncLicenseFromInstituteAction(updated);
      setLicenses(await fetchAllLicenses());
      if (!serverRes.ok && serverData.message) {
        setActionError(`Updated locally, but server sync failed: ${serverData.message}`);
      }
    } catch (err) {
      setActionError(`Failed to update status: ${getErrorMessage(err)}`);
    }
  };

  const renderRequestCard = (req: AdminRequest) => {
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
                    ? "border border-blue-500/30 bg-blue-500/20 text-blue-300"
                    : req.type === "complaint"
                    ? "border border-red-500/30 bg-red-500/20 text-red-300"
                    : "border border-amber-500/30 bg-amber-500/20 text-amber-300"
                }`}
              >
                {req.type}
              </span>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  isResolved
                    ? "border border-emerald-500/30 bg-emerald-500/20 text-emerald-300"
                    : req.status === "in_progress"
                    ? "border border-purple-500/30 bg-purple-500/20 text-purple-300"
                    : "border border-amber-500/30 bg-amber-500/20 text-amber-300"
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

        {req.licenseKey && (() => {
          const matchedLic = licenses.find(
            (l) => l.licenseKey.toUpperCase() === req.licenseKey!.toUpperCase()
          );
          const waHref = matchedLic
            ? buildLicenseWhatsAppUrl(matchedLic)
            : buildAdminReplyWhatsAppUrl(req);
          return (
            <div className="flex flex-col justify-between gap-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-300">
                <KeyRound className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                <span className="font-medium text-emerald-200">
                  Generated License Key:
                </span>
                <code className="rounded border border-emerald-400/40 bg-[#0B1120] px-2.5 py-0.5 font-mono text-xs font-bold text-[#F59E0B]">
                  {req.licenseKey}
                </code>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyKey(req.licenseKey!)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  {copiedOnlyKey === req.licenseKey ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied Key!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Key
                    </>
                  )}
                </button>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Send via WhatsApp
                </a>
              </div>
            </div>
          );
        })()}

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
                  void handleUpdateRequestStatus(req.id, "in_progress")
                }
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                In Progress
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleUpdateRequestStatus(req.id, "resolved")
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
  };

  // 1. Auth Checking State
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
            <div className="mb-3 h-14 w-14 overflow-hidden rounded-xl border border-slate-700 bg-white p-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icon-192.png"
                alt="ParikshaPro Owner"
                className="h-full w-full object-contain"
              />
            </div>
            <h1 className="text-lg font-semibold tracking-tight text-white">
              ParikshaPro Owner
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Restricted administrative access
            </p>
          </div>

          {!serverConfigured && (
            <div className="mb-4 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Server PIN environment variable is not configured.</span>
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
                <div>
                  <span>{pinError}</span>
                  {cooldownSeconds > 0 && (
                    <p className="mt-1 font-mono text-[11px] font-bold text-amber-300">
                      Lockout active: retry in {Math.floor(cooldownSeconds / 60)}:
                      {String(cooldownSeconds % 60).padStart(2, "0")}
                    </p>
                  )}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={verifyingPin || cooldownSeconds > 0}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-3 text-xs font-semibold text-white transition hover:bg-blue-600 disabled:opacity-50"
            >
              {verifyingPin ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : cooldownSeconds > 0 ? (
                <Lock className="h-4 w-4" />
              ) : (
                <Unlock className="h-4 w-4" />
              )}
              {cooldownSeconds > 0
                ? `Locked (${cooldownSeconds}s)`
                : verifyingPin
                ? "Verifying..."
                : "Unlock Console"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const menuCards: Array<{
    id: ConsoleView;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    badge: string;
    accentBg: string;
    badgeColor: string;
  }> = [
    {
      id: "inbox",
      title: "Requests & Inbox",
      subtitle: "Pending registrations & complaints",
      icon: Inbox,
      badge: `${openRequestsCount} Pending`,
      accentBg: "bg-[#2563EB]/15 text-[#60A5FA] border-[#2563EB]/30",
      badgeColor:
        openRequestsCount > 0
          ? "bg-[#F59E0B] text-[#0F172A]"
          : "bg-slate-800 text-slate-300",
    },
    {
      id: "licenses",
      title: "License Keys",
      subtitle: "Create & copy PP-YYYY-XXXX keys",
      icon: KeyRound,
      badge: `${licenses.length} Keys`,
      accentBg: "bg-amber-500/15 text-[#F59E0B] border-amber-500/30",
      badgeColor: "bg-slate-800 text-slate-200",
    },
    {
      id: "institutes",
      title: "Coaching Centers",
      subtitle: "Active institutes, +30d / +365d / Suspend",
      icon: Building2,
      badge: `${summary.total} Total`,
      accentBg: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
      badgeColor: "bg-slate-800 text-slate-200",
    },
    {
      id: "support",
      title: "Support Tickets",
      subtitle: "Open complaints & WhatsApp quick reply",
      icon: LifeBuoy,
      badge: `${openSupportCount} Open`,
      accentBg: "bg-rose-500/15 text-rose-400 border-rose-500/30",
      badgeColor:
        openSupportCount > 0
          ? "bg-rose-500 text-white"
          : "bg-slate-800 text-slate-300",
    },
    {
      id: "revenue",
      title: "Revenue / Plans",
      subtitle: "Active, Trial & Expiring summary",
      icon: TrendingUp,
      badge: `${summary.activePaid} Paid`,
      accentBg: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
      badgeColor: "bg-emerald-500/20 text-emerald-300",
    },
    {
      id: "settings",
      title: "Settings / PIN",
      subtitle: "Security status & logout",
      icon: Settings,
      badge: serverConfigured ? "PIN Active" : "Unset",
      accentBg: "bg-slate-700/40 text-slate-300 border-slate-600/50",
      badgeColor: serverConfigured
        ? "bg-emerald-500/20 text-emerald-300"
        : "bg-amber-500/20 text-amber-300",
    },
  ];

  // 3. Authenticated Mobile-First Owner Dashboard App
  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 pb-24 lg:pb-10">
      {/* Header with Official ParikshaPro Logo, Unread Badge, and Lock/Logout */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0F172A]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveView("home")}
            className="flex items-center gap-3 text-left min-w-0"
          >
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-white p-0.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icon-192.png"
                alt="ParikshaPro Owner"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight text-white">
                ParikshaPro Owner
              </p>
              <p className="text-[11px] text-slate-400">
                {summary.activePaid} Paid • {summary.onTrial} Trial
              </p>
            </div>
          </button>

          {/* Desktop Quick Nav */}
          <div className="hidden items-center gap-1 rounded-lg border border-slate-800 bg-[#0B1120] p-1 lg:flex">
            {(
              [
                { id: "home", label: "Menu Grid", icon: LayoutGrid },
                {
                  id: "inbox",
                  label: `Inbox (${openRequestsCount})`,
                  icon: Inbox,
                },
                { id: "licenses", label: "Licenses", icon: KeyRound },
                { id: "institutes", label: "Centers", icon: Building2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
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

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView("inbox")}
              aria-label="Open unread requests"
              className="relative inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <Bell className="h-4 w-4 text-[#F59E0B]" />
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  openRequestsCount > 0
                    ? "bg-[#F59E0B] text-[#0F172A]"
                    : "bg-slate-700 text-slate-300"
                }`}
              >
                {openRequestsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void loadWorkspaceData()}
              disabled={refreshing}
              className="hidden sm:flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-[#1E293B] text-slate-300 hover:text-white"
              aria-label="Refresh data"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
            </button>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              title="Lock / Logout"
              aria-label="Lock / Logout"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 text-xs font-semibold text-red-300 hover:bg-red-500/20"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6">
        {actionError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-950/90 px-4 py-3 text-xs text-red-100 shadow-lg"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <div className="space-y-0.5">
                <p className="font-semibold text-red-100">
                  Sync / Action Warning
                </p>
                <p className="break-words text-red-200">{actionError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="rounded-md p-1 text-red-300 hover:bg-red-500/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Back to Menu Grid bar on sub-views */}
        {activeView !== "home" && (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveView("home")}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-700 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Menu Grid
            </button>
            <button
              type="button"
              onClick={() => void loadWorkspaceData()}
              disabled={refreshing}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-xs font-medium text-slate-300 sm:hidden"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Sync
            </button>
          </div>
        )}

        {/* HOME VIEW: 2x2 / 3x2 MENU GRID */}
        {activeView === "home" && (
          <div className="space-y-5">
            {/* Compact Greeting + Live Pulse */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] p-4 sm:flex-row sm:items-center sm:p-5">
              <div>
                <h1 className="text-base font-bold text-white sm:text-lg">
                  Owner Command Center
                </h1>
                <p className="mt-0.5 text-xs text-slate-400">
                  Manage academy approvals, license keys, renewals, and
                  support tickets from one screen.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                  {summary.activePaid} Paid Active
                </span>
                <span className="rounded-md border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-blue-300">
                  {summary.onTrial} Trial
                </span>
                <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-300">
                  {openRequestsCount} Unread
                </span>
              </div>
            </div>

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
                <span className="text-[10px] font-medium uppercase text-slate-400">
                  Total Institutes
                </span>
                <p className="mt-1 text-xl font-bold text-white">
                  {summary.total}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
                <span className="text-[10px] font-medium uppercase text-slate-400">
                  Active Trials
                </span>
                <p className="mt-1 text-xl font-bold text-[#60A5FA]">
                  {summary.onTrial}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
                <span className="text-[10px] font-medium uppercase text-slate-400">
                  Expiring ≤ 3d
                </span>
                <p className="mt-1 text-xl font-bold text-[#F59E0B]">
                  {summary.expiring3d}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
                <span className="text-[10px] font-medium uppercase text-slate-400">
                  Expired / Grace
                </span>
                <p className="mt-1 text-xl font-bold text-red-400">
                  {summary.expiredOrLocked}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
                <span className="text-[10px] font-medium uppercase text-slate-400">
                  AI Papers (Mo)
                </span>
                <p className="mt-1 text-xl font-bold text-emerald-400">
                  {summary.totalAiPapersMonth}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
                <span className="text-[10px] font-medium uppercase text-slate-400">
                  AI Audits (Mo)
                </span>
                <p className="mt-1 text-xl font-bold text-indigo-300">
                  {summary.totalAiAuditsMonth}
                </p>
              </div>
            </div>

            {/* 2x2 / 3x2 Responsive Touch-Friendly Menu Grid */}
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
              {menuCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setActiveView(card.id)}
                    className="group flex min-h-[146px] flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-4 text-left transition hover:border-[#2563EB] hover:bg-[#161F33] active:scale-[0.99] sm:p-5"
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${card.accentBg}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${card.badgeColor}`}
                      >
                        {card.badge}
                      </span>
                    </div>

                    <div className="mt-4">
                      <p className="text-sm font-bold text-white group-hover:text-[#60A5FA] transition-colors">
                        {card.title}
                      </p>
                      <p className="mt-1 text-[11px] leading-snug text-slate-400">
                        {card.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* INBOX VIEW */}
        {activeView === "inbox" && (
          <div className="space-y-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Requests &amp; Inbox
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
                    className={`min-h-[38px] rounded-md border px-3 py-1 text-xs font-medium transition ${
                      inboxFilter === pill.id
                        ? "border-[#F59E0B] bg-[#F59E0B] font-semibold text-[#0F172A]"
                        : "border-slate-700 bg-[#111827] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {lastCreatedLicense && (
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 sm:flex-row sm:items-center">
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span className="font-semibold text-white">
                      {lastCreatedLicense.instituteName}
                    </span>
                    <code className="rounded border border-emerald-400/40 bg-[#0B1120] px-2.5 py-0.5 font-mono text-xs font-bold text-[#F59E0B]">
                      {lastCreatedLicense.licenseKey}
                    </code>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Plan: {lastCreatedLicense.plan.toUpperCase()} • Valid until{" "}
                    {new Date(
                      lastCreatedLicense.validUntil
                    ).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyKey(lastCreatedLicense.licenseKey)
                    }
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    {copiedOnlyKey === lastCreatedLicense.licenseKey ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied Key!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Key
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
                    Send via WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => setLastCreatedLicense(null)}
                    aria-label="Close generated key banner"
                    className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {filteredRequests.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-10 text-center">
                <Inbox className="mx-auto mb-2 h-7 w-7 text-slate-600" />
                <p className="text-sm font-medium text-slate-300">
                  No requests in this view
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Registrations from /register and Help / Support tickets appear
                  here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRequests.map((req) => renderRequestCard(req))}
              </div>
            )}
          </div>
        )}

        {/* SUPPORT TICKETS VIEW */}
        {activeView === "support" && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Support Tickets &amp; Complaints
              </h2>
              <p className="text-xs text-slate-400">
                Open complaints and assistance tickets submitted by coaching
                centers.
              </p>
            </div>

            {supportRequests.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-10 text-center">
                <LifeBuoy className="mx-auto mb-2 h-7 w-7 text-slate-600" />
                <p className="text-sm font-medium text-slate-300">
                  No complaints or support tickets yet
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {supportRequests.map((req) => renderRequestCard(req))}
              </div>
            )}
          </div>
        )}

        {/* LICENSES VIEW */}
        {activeView === "licenses" && (
          <div className="space-y-5">
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#F59E0B]" />
                <h2 className="text-base font-semibold text-white">
                  Generate License Key (PP-YYYY-XXXX)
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
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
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
                      onClick={() =>
                        void handleCopyKey(lastCreatedLicense.licenseKey)
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      {copiedOnlyKey === lastCreatedLicense.licenseKey ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copied Key!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Key
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyInvite(lastCreatedLicense)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      {copiedKey === lastCreatedLicense.licenseKey ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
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
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Send via WhatsApp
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
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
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
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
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

        {/* COACHING CENTERS / INSTITUTES VIEW */}
        {activeView === "institutes" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-slate-800 px-5 py-3.5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <h2 className="text-sm font-semibold text-white">
                    Coaching Centers ({filteredInstitutes.length})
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

                {/* Filter Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "trial", label: "Active Trials" },
                      { id: "expiring3d", label: "Expiring ≤3d" },
                      { id: "expired", label: "Expired / Grace" },
                      { id: "near_quota", label: "Near Quota (≥80%)" },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setInstituteFilter(pill.id)}
                      className={`min-h-[34px] rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                        instituteFilter === pill.id
                          ? "border-[#F59E0B] bg-[#F59E0B] font-semibold text-[#0F172A]"
                          : "border-slate-700 bg-[#0B1120] text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-slate-800">
                {filteredInstitutes.map((inst) => {
                  const nowRef = nowDate;
                  const ent = resolveInstituteEntitlements(inst, nowRef);
                  const trial = getTrialStatus(inst, nowDate);
                  const lic = findLicenseForInstitute(inst);
                  const licenseKey =
                    inst.subscription.licenseKey || lic?.licenseKey;
                  const endIso = ent.effectiveEndIso || inst.subscription.validUntil;
                  const endMs = new Date(endIso).getTime();
                  const daysLeft =
                    nowRef && !Number.isNaN(endMs)
                      ? (endMs - nowRef.getTime()) / (1000 * 60 * 60 * 24)
                      : 99;

                  const effectiveStatus =
                    inst.subscription.status === "suspended"
                      ? "suspended"
                      : inst.subscription.status === "read_only_grace"
                      ? "read_only_grace"
                      : trial.isLocked
                      ? "expired"
                      : daysLeft <= 3 && daysLeft >= 0
                      ? "expiring_soon"
                      : "active";

                  const papersLimit = ent.quotas.maxAiPapersPerMonth;
                  const papersUsed = ent.usage.aiPapersGenerated;
                  const paperRatio =
                    papersLimit > 0 ? Math.min(1, papersUsed / papersLimit) : 0;

                  const auditsLimit = ent.quotas.maxAiAuditsPerMonth;
                  const auditsUsed = ent.usage.aiAuditsRun;
                  const auditRatio =
                    auditsLimit > 0 ? Math.min(1, auditsUsed / auditsLimit) : 0;

                  return (
                    <div
                      key={inst.id}
                      className="flex flex-col justify-between gap-4 p-4 lg:flex-row lg:items-center"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {toInstituteTitleCase(inst.instituteName)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                              effectiveStatus === "active"
                                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                                : effectiveStatus === "expiring_soon"
                                ? "border-amber-500/30 bg-amber-500/15 text-amber-300"
                                : effectiveStatus === "read_only_grace"
                                ? "border-orange-500/30 bg-orange-500/15 text-orange-300"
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
                            {effectiveStatus.replace("_", " ")}
                          </span>
                          <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-200">
                            {ent.planTier}
                          </span>
                          {!ent.hasExplicitPlan && (
                            <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              Assign Plan
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {inst.email || inst.subtitle || inst.id} • Valid until{" "}
                          <span className="font-mono text-slate-300">
                            {new Date(endIso).toLocaleDateString()}
                          </span>{" "}
                          • {(inst.enabledExamIds || []).length} courses •{" "}
                          {ent.usage.activeStudentsCount || inst.activeStudentsCount || 0}/
                          {ent.quotas.maxStudents || "∞"} students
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

                        {/* Compact AI Quota Bars */}
                        <div className="flex flex-wrap gap-4 pt-1">
                          <div className="w-44 space-y-1">
                            <div className="flex justify-between text-[10px] text-slate-400">
                              <span>AI Papers ({ent.usage.periodKey})</span>
                              <span
                                className={`font-mono font-bold ${
                                  paperRatio >= 1
                                    ? "text-red-400"
                                    : paperRatio >= 0.8
                                    ? "text-[#F59E0B]"
                                    : "text-slate-200"
                                }`}
                              >
                                {papersUsed}/{papersLimit || "∞"}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                              <div
                                className={`h-full rounded-full ${
                                  paperRatio >= 1
                                    ? "bg-red-500"
                                    : paperRatio >= 0.8
                                    ? "bg-[#F59E0B]"
                                    : "bg-[#2563EB]"
                                }`}
                                style={{
                                  width: `${papersLimit > 0 ? Math.round(paperRatio * 100) : 10}%`,
                                }}
                              />
                            </div>
                          </div>

                          <div className="w-44 space-y-1">
                            <div className="flex justify-between text-[10px] text-slate-400">
                              <span>AI Audits</span>
                              <span
                                className={`font-mono font-bold ${
                                  auditRatio >= 1
                                    ? "text-red-400"
                                    : auditRatio >= 0.8
                                    ? "text-[#F59E0B]"
                                    : "text-slate-200"
                                }`}
                              >
                                {auditsUsed}/{auditsLimit || "∞"}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                              <div
                                className={`h-full rounded-full ${
                                  auditRatio >= 1
                                    ? "bg-red-500"
                                    : auditRatio >= 0.8
                                    ? "bg-[#F59E0B]"
                                    : "bg-emerald-500"
                                }`}
                                style={{
                                  width: `${auditsLimit > 0 ? Math.round(auditRatio * 100) : 10}%`,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setInspectingInstituteId(inst.id)}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-600"
                        >
                          <Sliders className="h-3.5 w-3.5" />
                          Inspect &amp; Manage
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePaidExtension(inst, 30)}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                        >
                          <CalendarPlus className="h-3.5 w-3.5 text-[#60A5FA]" />
                          +30d
                        </button>
                        <a
                          href={buildOwnerReminderWhatsAppUrl(inst, "en")}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Remind
                        </a>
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
                            <Unlock className="h-3.5 w-3.5" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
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

        {/* REVENUE / PLANS VIEW */}
        {activeView === "revenue" && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Revenue &amp; Subscription Plans
              </h2>
              <p className="text-xs text-slate-400">
                Live breakdown of Active Paid, Trial, and Expiring Soon coaching
                centers.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                <span className="text-[11px] text-slate-400">
                  Active Paid Centers
                </span>
                <p className="mt-1.5 text-2xl font-bold text-emerald-400">
                  {summary.activePaid}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {summary.monthlyCount} Monthly • {summary.annualCount} Annual
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                <span className="text-[11px] text-slate-400">
                  On 3-Day Trial
                </span>
                <p className="mt-1.5 text-2xl font-bold text-[#60A5FA]">
                  {summary.onTrial}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Follow up via WhatsApp
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                <span className="text-[11px] text-slate-400">
                  Expiring Soon (&le;7d)
                </span>
                <p className="mt-1.5 text-2xl font-bold text-[#F59E0B]">
                  {summary.expiringSoon}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Renewal candidates
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                <span className="text-[11px] text-slate-400">
                  Expired / Locked
                </span>
                <p className="mt-1.5 text-2xl font-bold text-red-400">
                  {summary.expiredOrLocked}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Awaiting payment
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
                <span className="text-xs font-medium text-slate-400">
                  Estimated Monthly Run Rate
                </span>
                <p className="mt-2 text-3xl font-bold text-white">
                  ₹{summary.estimatedMonthly.toLocaleString("en-IN")}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Based on ₹1,500/mo Monthly &amp; ₹12,000/yr Annual active plans
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
                <span className="text-xs font-medium text-slate-400">
                  Estimated Annualized Revenue
                </span>
                <p className="mt-2 text-3xl font-bold text-[#F59E0B]">
                  ₹{summary.estimatedAnnualized.toLocaleString("en-IN")}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Projected yearly recurring across active paid institutes
                </p>
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS / PIN VIEW */}
        {activeView === "settings" && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Settings &amp; Security Status
              </h2>
              <p className="text-xs text-slate-400">
                Server passcode status, Firebase cloud sync, and standalone PWA
                info.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  Server PIN Auth
                </div>
                <p className="text-sm font-bold text-white">
                  {serverConfigured ? "Configured & Active" : "Not Configured"}
                </p>
                <p className="text-[11px] text-slate-500">
                  HTTP-only HMAC signed session
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <Building2 className="h-4 w-4 text-[#60A5FA]" />
                  Firestore Cloud Sync
                </div>
                <p className="text-sm font-bold text-white">
                  {isFirebaseConfigured() ? "Connected" : "Local Fallback"}
                </p>
                <p className="text-[11px] text-slate-500">
                  Collections: institutes, licenses, admin_requests
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <LayoutGrid className="h-4 w-4 text-[#F59E0B]" />
                  Standalone Owner PWA
                </div>
                <p className="text-sm font-bold text-white">PP Owner</p>
                <p className="text-[11px] text-slate-500">
                  Manifest: /manifest-owner.json
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-semibold text-white">
                  Lock Owner Console Session
                </p>
                <p className="text-xs text-slate-400">
                  Clears your HTTP-only admin cookie immediately and returns to
                  the PIN gate.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                <LogOut className="h-4 w-4" />
                Lock / Logout Now
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Read-Only Inspect & Manage Institute Drawer */}
      <OwnerInspectDrawer
        institute={
          inspectingInstituteId
            ? institutes.find((i) => i.id === inspectingInstituteId) || null
            : null
        }
        auditLogs={auditLogs}
        onClose={() => setInspectingInstituteId(null)}
        onInstituteMutated={(updatedInst, auditEntry) => {
          setInstitutes((prev) =>
            prev.map((item) => (item.id === updatedInst.id ? updatedInst : item))
          );
          if (auditEntry) {
            setAuditLogs((prev) => [auditEntry, ...prev]);
          }
        }}
      />

      {/* Mobile & Tablet Fixed Bottom Navigation Bar (Home Grid, Inbox, Licenses, Institutes) */}
      <nav
        aria-label="Owner Console Navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-[#0F172A]/95 backdrop-blur lg:hidden pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4">
          {(
            [
              { id: "home", label: "Home Grid", icon: LayoutGrid, badge: 0 },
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
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveView(tab.id)}
                className={`relative flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold transition ${
                  active ? "text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span
                  className={`relative flex h-7 w-10 items-center justify-center rounded-full ${
                    active ? "bg-[#2563EB] text-white" : ""
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.badge > 0 && (
                    <span className="absolute -right-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F59E0B] px-1 text-[9px] font-bold text-[#0F172A]">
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
