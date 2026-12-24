"use client";

import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { flushOfflineSubmissionQueue } from "@/lib/offline-vault";

export default function PwaServiceWorker() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);

  // Auto-sync pending encrypted offline exam submissions when connectivity returns
  useEffect(() => {
    if (typeof window === "undefined") return;

    const triggerSync = () => {
      if (navigator.onLine) {
        void flushOfflineSubmissionQueue();
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void flushOfflineSubmissionQueue();
      }
    };

    triggerSync();
    window.addEventListener("online", triggerSync);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("online", triggerSync);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Register hand-written /sw.js ONLY in production (prevents dev HMR stale-chunk conflicts)
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      process.env.NODE_ENV !== "production"
    ) {
      return;
    }

    let cancelled = false;
    let refreshing = false;

    const onControllerChange = () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange
    );

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        if (cancelled) return;
        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
        }
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (
              worker.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              setWaitingWorker(worker);
              setDismissed(false);
            }
          });
        });
      })
      .catch(() => {
        // Ignore service worker registration failures in restricted environments
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange
      );
    };
  }, []);

  if (!waitingWorker || dismissed) {
    return null;
  }

  return (
    <div className="fixed bottom-20 right-4 z-[90] flex items-center gap-2 rounded-xl border border-[#2563EB]/30 bg-[#0F172A] px-3.5 py-2.5 text-xs text-white shadow-lg md:bottom-4">
      <span>New version available</span>
      <button
        type="button"
        onClick={() => waitingWorker.postMessage({ type: "SKIP_WAITING" })}
        className="inline-flex items-center gap-1 rounded-md bg-[#2563EB] px-2.5 py-1 font-semibold text-white hover:bg-blue-600"
      >
        <RefreshCw className="h-3 w-3" />
        Refresh
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
        aria-label="Dismiss update notification"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
