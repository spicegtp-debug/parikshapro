"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  CloudOff,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import {
  flushOfflineSubmissionQueue,
  getPendingSubmissionCount,
  listCachedOfflineExams,
} from "@/lib/offline-vault";
import { useUiLocale } from "@/lib/ui-i18n";

interface CachedExamCard {
  paperId: string;
  title: string;
  questionCount: number;
  durationMinutes: number;
  downloadedAt: string;
}

export default function OfflineFallbackPage() {
  const router = useRouter();
  const [locale, setLocale] = useUiLocale();
  const [cachedExams, setCachedExams] = useState<CachedExamCard[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>("");

  const refreshVault = async () => {
    const [exams, pending] = await Promise.all([
      listCachedOfflineExams(),
      getPendingSubmissionCount(),
    ]);
    setCachedExams(exams);
    setPendingCount(pending);
  };

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      void refreshVault();
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleRetryOrSync = async () => {
    setSyncing(true);
    setStatusMsg("");
    try {
      const res = await flushOfflineSubmissionQueue();
      await refreshVault();
      if (res.syncedCount > 0) {
        setStatusMsg(
          locale === "ml"
            ? `${res.syncedCount} പരീക്ഷാ ഉത്തരങ്ങൾ വിജയകരമായി സിങ്ക് ചെയ്തു.`
            : `Synced ${res.syncedCount} pending exam submission(s).`
        );
      } else if (typeof navigator !== "undefined" && navigator.onLine) {
        router.push("/");
      } else {
        setStatusMsg(
          locale === "ml"
            ? "ഇന്റർനെറ്റ് കണക്ഷൻ ഇപ്പോഴും ലഭ്യമല്ല."
            : "Still offline. Open a downloaded exam below or retry when connected."
        );
      }
    } finally {
      setSyncing(false);
    }
  };

  const isMl = locale === "ml";

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-10 dark:bg-slate-950">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
                <WifiOff className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-[#0F172A] dark:text-white">
                  {isMl ? "നിങ്ങൾ ഇപ്പോൾ ഓഫ്‌ലൈൻ ആണ്" : "You Are Currently Offline"}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-300">
                  {isMl
                    ? "ഡൗൺലോഡ് ചെയ്ത മോക്ക് ടെസ്റ്റുകൾ ഇന്റർനെറ്റ് ഇല്ലാതെ തന്നെ എഴുതാം."
                    : "Downloaded exams can still be taken securely offline with encrypted local storage."}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setLocale(isMl ? "en" : "ml")}
              className="rounded-md border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              {isMl ? "EN" : "മലയാളം"}
            </button>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleRetryOrSync()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#2563EB] dark:hover:bg-blue-600"
            >
              {syncing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {isMl ? "കണക്ഷൻ വീണ്ടും ശ്രമിക്കുക" : "Retry Connection & Sync"}
            </button>

            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                <CloudOff className="h-4 w-4" />
                {isMl
                  ? `${pendingCount} ഉത്തരങ്ങൾ സിങ്ക് ചെയ്യാനുണ്ട്`
                  : `${pendingCount} sealed submission(s) waiting to sync`}
              </span>
            )}
          </div>

          {statusMsg && (
            <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              {statusMsg}
            </p>
          )}
        </div>

        {/* Encrypted Offline Exam Vault List */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="inline-flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-white">
              <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
              {isMl ? "ഓഫ്‌ലൈൻ പരീക്ഷാ വോൾട്ട്" : "Cached Offline Exam Vault"}
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-300">
              AES-GCM Encrypted
            </span>
          </div>

          {cachedExams.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-300">
              {isMl
                ? "ഓഫ്‌ലൈൻ പരീക്ഷകളൊന്നും ഇതുവരെ ഡൗൺലോഡ് ചെയ്തിട്ടില്ല."
                : "No offline exams downloaded on this device yet. Open Mock Tests while online to download."}
            </p>
          ) : (
            <div className="space-y-3">
              {cachedExams.map((exam) => (
                <div
                  key={exam.paperId}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-[#E2E8F0] p-3.5 dark:border-slate-800 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-malayalam text-sm font-bold text-[#0F172A] dark:text-white">
                      {exam.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-300">
                      {exam.questionCount} Qs • {exam.durationMinutes} min
                    </p>
                  </div>
                  <Link
                    href={`/quiz/${encodeURIComponent(exam.paperId)}?offline=1`}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {isMl ? "പരീക്ഷ ആരംഭിക്കുക" : "Open Offline Exam"}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
