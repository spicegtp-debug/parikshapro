"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Lock,
  Maximize2,
  ShieldAlert,
} from "lucide-react";
import {
  ExamIntegrityConfig,
  IntegrityViolationEvent,
  IntegrityViolationType,
} from "@/types/schema";

interface ExamIntegrityGuardProps {
  active: boolean;
  config: ExamIntegrityConfig;
  studentName: string;
  registerNumber: string;
  phone?: string;
  startedAtMs: number;
  multiSessionConflict: boolean;
  violations: IntegrityViolationEvent[];
  onRecordViolation: (event: IntegrityViolationEvent) => void;
  onFocusStateChange?: (focused: boolean) => void;
  onAutoSubmit: () => void;
  children: React.ReactNode;
}

export default function ExamIntegrityGuard({
  active,
  config,
  studentName,
  registerNumber,
  phone = "",
  startedAtMs,
  multiSessionConflict,
  violations,
  onRecordViolation,
  onFocusStateChange,
  onAutoSubmit,
  children,
}: ExamIntegrityGuardProps) {
  const isRelaxed = config.mode === "practice";
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [watermarkOffset, setWatermarkOffset] = useState({ x: 8, y: 12 });
  const [liveTimeLabel, setLiveTimeLabel] = useState(() =>
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  );
  const [strikeBanner, setStrikeBanner] = useState("");

  const lastFocusLossMsRef = useRef(0);
  const initialSizeRef = useRef<{ w: number; h: number } | null>(null);
  const autoSubmitTriggeredRef = useRef(false);
  const hadFullscreenRef = useRef(false);

  const emitViolation = useCallback(
    (type: IntegrityViolationType, detail: string) => {
      if (!active || isRelaxed) return;
      const nowMs = Date.now();
      const elapsedSeconds = Math.max(
        0,
        Math.round((nowMs - startedAtMs) / 1000)
      );
      const ev: IntegrityViolationEvent = {
        type,
        timestampIso: new Date(nowMs).toISOString(),
        elapsedSeconds,
        detail,
      };
      onRecordViolation(ev);

      const nextCount = violations.length + 1;
      setStrikeBanner(
        `Warning ${nextCount}/${config.maxViolations} — ${detail}. Switching apps or leaving fullscreen will auto-submit your exam.`
      );

      if (
        nextCount >= config.maxViolations &&
        !autoSubmitTriggeredRef.current
      ) {
        autoSubmitTriggeredRef.current = true;
        setTimeout(() => onAutoSubmit(), 250);
      }
    },
    [
      active,
      config.maxViolations,
      isRelaxed,
      onAutoSubmit,
      onRecordViolation,
      startedAtMs,
      violations.length,
    ]
  );

  const requestEnterFullscreen = useCallback(async () => {
    if (typeof document === "undefined") return;
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        hadFullscreenRef.current = true;
        setIsFullscreen(true);
      }
    } catch {
      // Some iOS mobile browsers disallow programmatic fullscreen; continue cleanly
      setIsFullscreen(true);
    }
  }, []);

  // Attempt initial fullscreen on strict/proctored start
  useEffect(() => {
    if (!active || isRelaxed || !config.fullscreenRequired) return;
    const raf = requestAnimationFrame(() => {
      const hasFs = Boolean(document.fullscreenElement);
      setIsFullscreen(hasFs || !document.documentElement.requestFullscreen);
      if (hasFs) hadFullscreenRef.current = true;
    });
    return () => cancelAnimationFrame(raf);
  }, [active, config.fullscreenRequired, isRelaxed]);

  // Moving dynamic student watermark timer
  useEffect(() => {
    if (!active || !config.watermarkEnabled) return;
    const timer = window.setInterval(() => {
      setWatermarkOffset({
        x: Math.floor(Math.random() * 24),
        y: Math.floor(Math.random() * 28),
      });
      setLiveTimeLabel(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    }, 6500);
    return () => window.clearInterval(timer);
  }, [active, config.watermarkEnabled]);

  // Anti-cheat listeners (visibilitychange, blur, split-screen resize, fullscreen, copy/shortcut blocks)
  useEffect(() => {
    if (!active || isRelaxed) return;

    initialSizeRef.current = {
      w: window.innerWidth,
      h: window.innerHeight,
    };

    const handleVisibility = () => {
      if (document.hidden) {
        lastFocusLossMsRef.current = Date.now();
        onFocusStateChange?.(false);
        emitViolation("TAB_SWITCH", "Tab or app switched away from exam");
      } else {
        onFocusStateChange?.(true);
      }
    };

    const handleBlur = () => {
      onFocusStateChange?.(false);
      const now = Date.now();
      if (now - lastFocusLossMsRef.current < 1400) return;
      lastFocusLossMsRef.current = now;
      emitViolation("WINDOW_BLUR", "Exam window lost focus");
    };

    const handleFocus = () => {
      onFocusStateChange?.(true);
    };

    const handleResize = () => {
      const base = initialSizeRef.current;
      if (!base) return;
      const wRatio = window.innerWidth / Math.max(1, base.w);
      const hRatio = window.innerHeight / Math.max(1, base.h);
      // Detect sudden desktop/split-screen/floating window shrinkage (< 72% area)
      if ((wRatio < 0.72 || hRatio < 0.65) && !document.fullscreenElement) {
        const now = Date.now();
        if (now - lastFocusLossMsRef.current > 2500) {
          lastFocusLossMsRef.current = now;
          emitViolation(
            "SPLIT_SCREEN_RESIZE",
            "Split-screen or resized window detected"
          );
        }
      }
    };

    const handleFullscreenChange = () => {
      if (!config.fullscreenRequired) return;
      const nowFs = Boolean(document.fullscreenElement);
      setIsFullscreen(nowFs);
      if (nowFs) {
        hadFullscreenRef.current = true;
      } else if (hadFullscreenRef.current) {
        emitViolation("FULLSCREEN_EXIT", "Exited fullscreen exam mode");
      }
    };

    const handleBlockClipboard = (e: ClipboardEvent | MouseEvent) => {
      if (!config.blockCopyPaste) return;
      e.preventDefault();
      if (e.type === "copy" || e.type === "cut") {
        emitViolation("COPY_SHORTCUT", "Copy/cut attempt blocked");
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!config.blockCopyPaste) return;
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const isBlockedShortcut =
        e.key === "F12" ||
        (mod && ["c", "v", "x", "a", "u", "s", "p"].includes(key)) ||
        (mod && e.shiftKey && ["i", "j", "c"].includes(key));

      if (isBlockedShortcut) {
        e.preventDefault();
        emitViolation(
          "COPY_SHORTCUT",
          `Blocked shortcut (${mod ? "Ctrl/Cmd+" : ""}${e.key.toUpperCase()})`
        );
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("resize", handleResize);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("copy", handleBlockClipboard);
    document.addEventListener("cut", handleBlockClipboard);
    document.addEventListener("paste", handleBlockClipboard);
    document.addEventListener("contextmenu", handleBlockClipboard);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("copy", handleBlockClipboard);
      document.removeEventListener("cut", handleBlockClipboard);
      document.removeEventListener("paste", handleBlockClipboard);
      document.removeEventListener("contextmenu", handleBlockClipboard);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    active,
    config.blockCopyPaste,
    config.fullscreenRequired,
    emitViolation,
    isRelaxed,
    onFocusStateChange,
  ]);

  const cleanPhoneDigits = phone.replace(/\D/g, "");
  const last4 = cleanPhoneDigits ? cleanPhoneDigits.slice(-4) : "0000";
  const watermarkText = `${studentName || "Candidate"} • ${last4} • ${registerNumber} • ${liveTimeLabel}`;

  return (
    <div
      className={`relative ${
        !isRelaxed && config.blockCopyPaste ? "select-none" : ""
      }`}
    >
      {/* Strike Warning Banner */}
      {!isRelaxed && (strikeBanner || violations.length > 0) && (
        <div
          role="alert"
          className={`mb-3 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-semibold ${
            violations.length >= Math.max(1, config.maxViolations - 1)
              ? "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/70 dark:text-red-200"
              : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-200"
          }`}
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {strikeBanner ||
              `Integrity Alerts: ${violations.length}/${config.maxViolations}`}
          </span>
        </div>
      )}

      {/* Main Protected Question Surface + Moving Student Watermark */}
      <div className="relative overflow-hidden rounded-lg">
        {children}

        {!isRelaxed && config.watermarkEnabled && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 overflow-hidden opacity-[0.075] dark:opacity-[0.09] transition-all duration-1000"
            style={{
              transform: `translate(${watermarkOffset.x}px, ${watermarkOffset.y}px)`,
            }}
          >
            <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <pattern
                  id="pp-student-watermark"
                  width="360"
                  height="150"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(-24)"
                >
                  <text
                    x="10"
                    y="60"
                    fill="currentColor"
                    fontSize="13"
                    fontWeight="700"
                    letterSpacing="0.06em"
                    className="text-slate-900 dark:text-white"
                  >
                    {watermarkText}
                  </text>
                </pattern>
              </defs>
              <rect
                width="100%"
                height="100%"
                fill="url(#pp-student-watermark)"
              />
            </svg>
          </div>
        )}
      </div>

      {/* Fullscreen Enforcement Auto-Pause Overlay */}
      {!isRelaxed &&
        config.fullscreenRequired &&
        !isFullscreen &&
        !multiSessionConflict && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/85 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-xl border border-slate-700 bg-white p-6 text-center shadow-2xl dark:bg-slate-900">
              <Maximize2 className="mx-auto mb-3 h-8 w-8 text-[#2563EB]" />
              <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                Fullscreen Required to Continue
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                This exam runs in {config.mode === "proctored" ? "Proctored" : "Strict Mock"}{" "}
                mode. Stay in fullscreen until you submit. Strikes:{" "}
                <strong>
                  {violations.length}/{config.maxViolations}
                </strong>
              </p>
              <button
                type="button"
                onClick={() => void requestEnterFullscreen()}
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#2563EB]"
              >
                <Maximize2 className="h-4 w-4" />
                Enter Fullscreen &amp; Resume Exam
              </button>
            </div>
          </div>
        )}

      {/* Single-Device Session Lock Conflict Overlay */}
      {multiSessionConflict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-red-950/90 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-red-400/50 bg-white p-6 text-center shadow-2xl dark:bg-slate-900">
            <AlertTriangle className="mx-auto mb-3 h-9 w-9 text-red-600" />
            <h3 className="text-base font-bold text-red-700 dark:text-red-300">
              Session Opened on Another Device
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              Your Register Number ({registerNumber}) was opened on a second
              browser tab or device. This conflict has been logged as{" "}
              <code className="font-mono font-bold">MULTI_SESSION_CONFLICT</code>
              .
            </p>
            <div className="mt-5 flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Exam Paused — Submit or close other session</span>
            </div>
            <button
              type="button"
              onClick={onAutoSubmit}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
            >
              Submit Current Progress Now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
