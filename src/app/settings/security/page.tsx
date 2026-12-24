"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileUp,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Unlock,
} from "lucide-react";
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import AppShell from "@/components/AppShell";
import UpgradeFeatureCard from "@/components/UpgradeFeatureCard";
import { upsertInstitute } from "@/lib/firestore-service";
import { evaluateFeatureAccess } from "@/lib/plan-entitlements";
import {
  extractPdfFingerprintCandidates,
  extractZeroWidthFingerprints,
} from "@/lib/forensic-watermark";
import { DEFAULT_INSTITUTE } from "@/lib/sample-data";
import { getActiveInstitute } from "@/lib/storage";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";
import { Institute } from "@/types/schema";

interface TraceMatchItem {
  tokenId: string;
  confidence: "CHECKSUM_VERIFIED";
  record: {
    tokenId: string;
    paperId: string;
    paperTitle: string;
    setCode?: string;
    instituteId: string;
    recipientLabel: string;
    exportedBy: string;
    channel: string;
    createdAt: string;
  };
}

export default function SecurityTracerPage() {
  const [locale] = useUiLocale();
  const tSec = UI_STRINGS[locale].security;
  const [institute, setInstitute] = useState<Institute>(DEFAULT_INSTITUTE);
  const [activeTab, setActiveTab] = useState<"tracer" | "passkeys">("tracer");

  // Leak Tracer state
  const [leakedText, setLeakedText] = useState("");
  const [pdfFileName, setPdfFileName] = useState("");
  const [pdfTokens, setPdfTokens] = useState<string[]>([]);
  const [tracing, setTracing] = useState(false);
  const [traceError, setTraceError] = useState("");
  const [extractedTokens, setExtractedTokens] = useState<string[]>([]);
  const [matches, setMatches] = useState<TraceMatchItem[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  // WebAuthn Passkeys & Device Binding state
  const [webAuthnSupported, setWebAuthnSupported] = useState(false);
  const [passkeyUserId, setPasskeyUserId] = useState("");
  const [deviceLabel, setDeviceLabel] = useState("My Primary Exam Device");
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyMessage, setPasskeyMessage] = useState("");
  const [passkeyError, setPasskeyError] = useState("");

  // Reset student device binding
  const [resetStudentId, setResetStudentId] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetResult, setResetResult] = useState("");

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      setInstitute(getActiveInstitute());
      setWebAuthnSupported(browserSupportsWebAuthn());
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const isLeakTrackingOn = institute.leakTrackingEnabled !== false;
  const passkeyMode = institute.singleDevicePasskeyMode || "OPTIONAL";

  const handleToggleLeakTracking = async () => {
    const updated: Institute = {
      ...institute,
      leakTrackingEnabled: !isLeakTrackingOn,
      updatedAt: new Date().toISOString(),
    };
    setInstitute(updated);
    await upsertInstitute(updated);
  };

  const handleChangePasskeyMode = async (nextMode: "OPTIONAL" | "REQUIRED") => {
    const updated: Institute = {
      ...institute,
      singleDevicePasskeyMode: nextMode,
      updatedAt: new Date().toISOString(),
    };
    setInstitute(updated);
    await upsertInstitute(updated);
  };

  const runTraceLookup = async (
    textInput: string,
    extraCandidateTokens: string[]
  ) => {
    setTracing(true);
    setTraceError("");
    setHasSearched(false);
    try {
      const localZw = textInput ? extractZeroWidthFingerprints(textInput) : [];
      const candidates = Array.from(
        new Set([...localZw, ...extraCandidateTokens])
      );

      const res = await fetch("/api/security/fingerprints", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "owner",
          instituteId: institute.id,
          leakedText: textInput,
          candidateTokens: candidates,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || `Trace failed (${res.status})`);
      }
      setExtractedTokens(data.extractedTokens || candidates);
      setMatches(data.matches || []);
      setHasSearched(true);
    } catch (err) {
      setTraceError(
        err instanceof Error ? err.message : "Could not run forensic trace."
      );
    } finally {
      setTracing(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPdfFileName(file.name);
    setTraceError("");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const found = await extractPdfFingerprintCandidates(bytes);
      setPdfTokens(found);
      await runTraceLookup(leakedText, found);
    } catch (err) {
      setTraceError(
        err instanceof Error ? err.message : "Failed to inspect uploaded PDF."
      );
    }
  };

  const handleRegisterPasskey = async () => {
    if (!passkeyUserId.trim()) {
      setPasskeyError("Enter a Register Number or Staff ID first.");
      return;
    }
    setPasskeyBusy(true);
    setPasskeyError("");
    setPasskeyMessage("");
    try {
      const optRes = await fetch("/api/auth/webauthn/register-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: passkeyUserId.trim(),
          displayName: passkeyUserId.trim(),
          instituteId: institute.id,
          singleDeviceLock: passkeyMode === "REQUIRED",
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok) {
        throw new Error(optData.message || `Failed (${optRes.status})`);
      }

      const regResponse = await startRegistration({
        optionsJSON: optData.options,
      });

      const verRes = await fetch("/api/auth/webauthn/register-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeEnvelope: optData.challengeEnvelope,
          response: regResponse,
          deviceLabel: deviceLabel.trim() || "Primary Device",
        }),
      });
      const verData = await verRes.json();
      if (!verRes.ok || !verData.verified) {
        throw new Error(verData.message || "Passkey registration failed.");
      }

      setPasskeyMessage(
        `Passkey registered cleanly for ${passkeyUserId.trim().toUpperCase()} (${verData.deviceLabel}).`
      );
    } catch (err) {
      setPasskeyError(
        err instanceof Error
          ? err.message
          : "Passkey registration cancelled or unavailable."
      );
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleVerifyPasskey = async () => {
    if (!passkeyUserId.trim()) {
      setPasskeyError("Enter the Register Number or Staff ID to verify.");
      return;
    }
    setPasskeyBusy(true);
    setPasskeyError("");
    setPasskeyMessage("");
    try {
      const optRes = await fetch("/api/auth/webauthn/login-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: passkeyUserId.trim(),
          instituteId: institute.id,
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok) {
        throw new Error(optData.message || `Failed (${optRes.status})`);
      }

      const authResponse = await startAuthentication({
        optionsJSON: optData.options,
      });

      const verRes = await fetch("/api/auth/webauthn/login-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeEnvelope: optData.challengeEnvelope,
          response: authResponse,
        }),
      });
      const verData = await verRes.json();
      if (!verRes.ok || !verData.verified) {
        throw new Error(verData.message || "Biometric check failed.");
      }

      setPasskeyMessage(
        `Verified device "${verData.deviceLabel}" for ${verData.userKey}.`
      );
    } catch (err) {
      setPasskeyError(
        err instanceof Error ? err.message : "Passkey authentication failed."
      );
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleResetDeviceBinding = async () => {
    if (!resetStudentId.trim()) return;
    setResetBusy(true);
    setResetResult("");
    try {
      const res = await fetch("/api/auth/webauthn/reset-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "owner",
          userId: resetStudentId.trim(),
        }),
      });
      const data = await res.json();
      setResetResult(data.message || "Device binding cleared.");
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <AppShell pageTitle={tSec.title}>
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Top Header */}
        <div className="flex flex-col gap-3 rounded-2xl border border-[#E5E7F5] bg-white p-5 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              href="/settings"
              className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {UI_STRINGS[locale].common.back}
            </Link>
            <h1 className="text-lg font-bold text-[#1E2240] dark:text-white">
              {tSec.title}
            </h1>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-200">
              {tSec.subtitle}
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[#E5E7F5] bg-[#F5F7FF] p-1 dark:border-[#2A305C] dark:bg-[#131730]">
            <button
              type="button"
              onClick={() => setActiveTab("tracer")}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                activeTab === "tracer"
                  ? "bg-white text-indigo-800 shadow-xs dark:bg-[#1E2346] dark:text-white"
                  : "text-slate-600 dark:text-slate-200"
              }`}
            >
              <Search className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
              {tSec.tracerTab}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("passkeys")}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                activeTab === "passkeys"
                  ? "bg-white text-indigo-800 shadow-xs dark:bg-[#1E2346] dark:text-white"
                  : "text-slate-600 dark:text-slate-200"
              }`}
            >
              <Fingerprint className="h-3.5 w-3.5 text-emerald-600" />
              {tSec.passkeysTab}
            </button>
          </div>
        </div>

        {activeTab === "tracer" ? (
          !evaluateFeatureAccess(institute, "leakTracer").allowed ? (
            <UpgradeFeatureCard
              feature="leakTracer"
              institute={institute}
              customReason={evaluateFeatureAccess(institute, "leakTracer").reason}
            />
          ) : (
          <div className="space-y-4">
            {/* Policy Toggle + Honest Limitation Note */}
            <div className="rounded-2xl border border-[#E5E7F5] bg-white p-4 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#1E2240] dark:text-white">
                    {tSec.autoTraceTitle}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-200">
                    {tSec.autoTraceDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleLeakTracking()}
                  className={`min-h-[40px] rounded-xl px-4 text-xs font-bold transition ${
                    isLeakTrackingOn
                      ? "bg-emerald-600 text-white hover:bg-emerald-700"
                      : "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                  }`}
                >
                  {isLeakTrackingOn
                    ? locale === "ml"
                      ? "സജീവം (ON)"
                      : "On"
                    : locale === "ml"
                    ? "ഓഫ് (OFF)"
                    : "Off"}
                </button>
              </div>

              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {locale === "ml"
                    ? "ഷെയർ ചെയ്ത PDF ഫയലുകളും കോപ്പി ചെയ്ത ടെക്സ്റ്റും ഇത് വഴി പരിശോധിക്കാം."
                    : "Checks shared PDF files and copied text for your hidden center code."}
                </span>
              </div>
            </div>

            {/* Dual Input: PDF Upload + Leaked Text Paste */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#E5E7F5] bg-white p-4 shadow-xs dark:border-[#2A305C] dark:bg-[#171B36]">
                <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[#1E2240] dark:text-white">
                  <FileUp className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
                  {tSec.uploadPdfTitle}
                </h2>
                <p className="mb-3 text-xs text-slate-600 dark:text-slate-200">
                  {tSec.infoHint}
                </p>
                <label className="flex min-h-[110px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800/50">
                  <FileUp className="mb-1.5 h-6 w-6 text-[#2563EB]" />
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-white">
                    {pdfFileName ? `Selected: ${pdfFileName}` : "Choose leaked .pdf file"}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => void handlePdfUpload(e)}
                    className="hidden"
                  />
                </label>
                {pdfTokens.length > 0 && (
                  <p className="mt-2 text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
                    Found candidate PDF token(s): {pdfTokens.join(", ")}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[#0F172A] dark:text-white">
                  <ShieldAlert className="h-4 w-4 text-amber-500" />
                  2. Paste Leaked Telegram / WhatsApp Text
                </h2>
                <p className="mb-2 text-xs text-slate-500 dark:text-slate-300">
                  Extracts hidden zero-width Unicode sequences (checksum-verified, zero false hits on Malayalam chillu letters).
                </p>
                <textarea
                  rows={4}
                  value={leakedText}
                  onChange={(e) => setLeakedText(e.target.value)}
                  placeholder="Paste forwarded question text or Ref: code here..."
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="button"
                  disabled={tracing}
                  onClick={() => void runTraceLookup(leakedText, pdfTokens)}
                  className="mt-2 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB]"
                >
                  {tracing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  Run Forensic Lookup
                </button>
              </div>
            </div>

            {traceError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                {traceError}
              </div>
            )}

            {/* Trace Results */}
            {hasSearched && (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-3 text-sm font-bold text-[#0F172A] dark:text-white">
                  Forensic Trace Result ({matches.length} Verified Match
                  {matches.length === 1 ? "" : "es"})
                </h3>
                {matches.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-300">
                    {extractedTokens.length > 0
                      ? `Extracted token(s) [${extractedTokens.join(", ")}], but none matched an export log owned by "${institute.instituteName}".`
                      : "No valid checksum-verified forensic tokens were found in this PDF or text."}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {matches.map((m) => (
                      <div
                        key={m.tokenId}
                        className="rounded-lg border border-emerald-300 bg-emerald-50/70 p-4 text-xs dark:border-emerald-500/30 dark:bg-emerald-500/15"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                            Token: {m.tokenId}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            <CheckCircle2 className="h-3 w-3" />
                            {m.confidence}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3 text-slate-700 dark:text-slate-200">
                          <div>
                            <strong>Paper:</strong> {m.record.paperTitle}
                            {m.record.setCode ? ` (Set ${m.record.setCode})` : ""}
                          </div>
                          <div>
                            <strong>Exported For:</strong>{" "}
                            {m.record.recipientLabel}
                          </div>
                          <div>
                            <strong>Channel:</strong> {m.record.channel}
                          </div>
                          <div>
                            <strong>Exported By:</strong> {m.record.exportedBy}
                          </div>
                          <div className="sm:col-span-2">
                            <strong>Export Date:</strong>{" "}
                            {new Date(m.record.createdAt).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          )
        ) : (
          /* WebAuthn Passkeys & Single-Device Binding */
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                    Single-Device Passkey Policy
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-300">
                    Keep OPTIONAL so students on older phones or shared PCs are never locked out, or require 1 bound biometric device.
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => void handleChangePasskeyMode("OPTIONAL")}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
                      passkeyMode === "OPTIONAL"
                        ? "bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <Unlock className="h-3.5 w-3.5 text-emerald-600" />
                    Optional (Default)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleChangePasskeyMode("REQUIRED")}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
                      passkeyMode === "REQUIRED"
                        ? "bg-[#0F172A] text-white dark:bg-[#2563EB]"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Required (Single Device)
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-white">
                  <Smartphone className="h-4 w-4 text-[#2563EB]" />
                  Bind / Verify Current Device Passkey
                </h3>
                {!webAuthnSupported && (
                  <p className="mb-3 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">
                    WebAuthn Passkeys are not supported in this browser or context (requires HTTPS or localhost).
                  </p>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Register Number / Staff ID *
                    </label>
                    <input
                      type="text"
                      value={passkeyUserId}
                      onChange={(e) => setPasskeyUserId(e.target.value)}
                      placeholder="e.g., STU-1024"
                      className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] px-3 text-xs uppercase dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Device Label
                    </label>
                    <input
                      type="text"
                      value={deviceLabel}
                      onChange={(e) => setDeviceLabel(e.target.value)}
                      placeholder="e.g., Pixel 8 / Classroom Laptop"
                      className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!webAuthnSupported || passkeyBusy}
                      onClick={() => void handleRegisterPasskey()}
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#2563EB]"
                    >
                      {passkeyBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <KeyRound className="h-3.5 w-3.5" />
                      )}
                      Register Passkey
                    </button>
                    <button
                      type="button"
                      disabled={!webAuthnSupported || passkeyBusy}
                      onClick={() => void handleVerifyPasskey()}
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-slate-50 px-3 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      Verify Passkey
                    </button>
                  </div>

                  {passkeyMessage && (
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      {passkeyMessage}
                    </p>
                  )}
                  {passkeyError && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">
                      {passkeyError}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-white">
                  <RotateCcw className="h-4 w-4 text-amber-500" />
                  Reset Student Device Binding
                </h3>
                <p className="mb-3 text-xs text-slate-500 dark:text-slate-300">
                  If a student lost or changed their phone while Single-Device Passkey lock is active, clear their old hardware credential here.
                </p>
                <div className="space-y-3">
                  <input
                    type="text"
                    value={resetStudentId}
                    onChange={(e) => setResetStudentId(e.target.value)}
                    placeholder="Enter Student Register No (e.g., STU-1024)"
                    className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] px-3 text-xs uppercase dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={resetBusy || !resetStudentId.trim()}
                    onClick={() => void handleResetDeviceBinding()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-amber-600 px-4 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    {resetBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" />
                    )}
                    Reset Student Device Binding
                  </button>
                  {resetResult && (
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      {resetResult}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
