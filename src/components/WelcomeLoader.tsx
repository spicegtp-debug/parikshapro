"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { UI_STRINGS, useUiLocale } from "@/lib/ui-i18n";

const SPLASH_SESSION_KEY = "parikshapro_splash_seen";
const SPLASH_DURATION_MS = 4000;
const FADE_DURATION_MS = 450;
const SAFETY_TIMEOUT_MS = 5500;
const REDUCED_MOTION_HOLD_MS = 1400;

export default function WelcomeLoader() {
  const [locale] = useUiLocale();
  const tCommon = UI_STRINGS[locale].common;
  const [hidden, setHidden] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [useImageFallback, setUseImageFallback] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [fallbackSrc, setFallbackSrc] = useState(
    "/parikshapro-welcome-loader.jpg"
  );
  const [mediaFilter, setMediaFilter] = useState<string>(
    "brightness(1.09) contrast(1.16)"
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dismissedRef = useRef(false);
  const fadeTimerRef = useRef<number | null>(null);
  const mainTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (fadeTimerRef.current !== null) window.clearTimeout(fadeTimerRef.current);
    if (mainTimerRef.current !== null) window.clearTimeout(mainTimerRef.current);
    if (safetyTimerRef.current !== null)
      window.clearTimeout(safetyTimerRef.current);
  }, []);

  const markSessionSeen = useCallback(() => {
    try {
      sessionStorage.setItem(SPLASH_SESSION_KEY, "1");
      document.documentElement.setAttribute("data-splash-seen", "1");
    } catch {
      // Ignore restricted storage environments
    }
  }, []);

  const triggerFadeOut = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    markSessionSeen();

    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    setFadingOut(true);

    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
    }
    fadeTimerRef.current = window.setTimeout(() => {
      setHidden(true);
    }, FADE_DURATION_MS);
  }, [markSessionSeen]);

  const handleVideoLoadedData = useCallback(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    videoEl.playbackRate = 1.0;

    try {
      const w = videoEl.videoWidth;
      const h = videoEl.videoHeight;
      if (!w || !h) return;

      const sampleCanvas = document.createElement("canvas");
      sampleCanvas.width = 16;
      sampleCanvas.height = 16;
      const ctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      // Sample top-left video perimeter pixel to crush any off-white tint to #FFFFFF.
      ctx.drawImage(videoEl, 0, 0, 16, 16, 0, 0, 16, 16);
      const pixel = ctx.getImageData(4, 4, 1, 1).data;
      const minChannel = Math.min(pixel[0], pixel[1], pixel[2]);
      if (minChannel >= 225 && minChannel < 255) {
        const tunedBrightness = Number(
          Math.min(1.16, Math.max(1.09, (255 / minChannel) * 1.04)).toFixed(3)
        );
        setMediaFilter(`brightness(${tunedBrightness}) contrast(1.16)`);
      }
    } catch {
      // Keep default white-point CSS filter if canvas sampling is unavailable.
    }
  }, []);

  useEffect(() => {
    let alreadySeen = false;
    try {
      alreadySeen = sessionStorage.getItem(SPLASH_SESSION_KEY) === "1";
    } catch {
      alreadySeen = false;
    }

    if (alreadySeen) {
      const raf = requestAnimationFrame(() => {
        dismissedRef.current = true;
        setHidden(true);
      });
      return () => cancelAnimationFrame(raf);
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      const raf = requestAnimationFrame(() => {
        setReducedMotion(true);
        setUseImageFallback(true);
      });
      mainTimerRef.current = window.setTimeout(() => {
        triggerFadeOut();
      }, REDUCED_MOTION_HOLD_MS);
      safetyTimerRef.current = window.setTimeout(() => {
        setHidden(true);
      }, SAFETY_TIMEOUT_MS);

      return () => {
        cancelAnimationFrame(raf);
        clearTimers();
      };
    }

    // Lock splash display to 4 full seconds on mount (only Skip dismisses earlier)
    mainTimerRef.current = window.setTimeout(() => {
      triggerFadeOut();
    }, SPLASH_DURATION_MS);

    // Hard 5.5s safety fallback guarantees cleanup after fade-out
    safetyTimerRef.current = window.setTimeout(() => {
      markSessionSeen();
      setFadingOut(true);
      setHidden(true);
    }, SAFETY_TIMEOUT_MS);

    const videoEl = videoRef.current;
    if (videoEl) {
      videoEl.muted = true;
      videoEl.playbackRate = 1.0;
      const playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          setUseImageFallback(true);
        });
      }
    }

    return () => {
      clearTimers();
    };
  }, [clearTimers, markSessionSeen, triggerFadeOut]);

  if (hidden) return null;

  return (
    <div
      id="parikshapro-welcome-loader"
      role="status"
      aria-label="Loading ParikshaPro"
      className={`no-print fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white transition-opacity duration-[450ms] ease-out ${
        fadingOut ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      {/* Subtle Skip Button */}
      <button
        type="button"
        onClick={triggerFadeOut}
        className="font-malayalam absolute right-4 top-4 z-10 rounded-full border border-indigo-100 bg-indigo-50/70 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 sm:right-6 sm:top-6"
      >
        {tCommon.skip}
      </button>

      {/* Seamless Pure-White Video / Static Fallback */}
      <div className="relative flex items-center justify-center bg-white px-4">
        {useImageFallback ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={fallbackSrc}
            alt="ParikshaPro — The RankMaker AI Engine"
            style={{ filter: mediaFilter }}
            onError={() => {
              if (fallbackSrc === "/parikshapro-welcome-loader.jpg") {
                setFallbackSrc("/parikshapro-welcome-loader.gif");
              } else if (fallbackSrc !== "/parikshapro-logo.jpg") {
                setFallbackSrc("/parikshapro-logo.jpg");
              }
            }}
            className="welcome-media-seamless block h-auto max-h-[88dvh] w-auto max-w-[92vw] object-contain"
          />
        ) : (
          <video
            ref={videoRef}
            src="/parikshapro-welcome-loader.mp4"
            autoPlay
            muted
            playsInline
            preload="auto"
            style={{ filter: mediaFilter }}
            onLoadedData={handleVideoLoadedData}
            onError={() => setUseImageFallback(true)}
            className="welcome-media-seamless block h-auto max-h-[88dvh] w-auto max-w-[92vw] object-contain"
          />
        )}
      </div>

      {/* Warm Workspace Status + Indigo-Violet-Teal Progress Bar */}
      <div className="fixed bottom-6 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 sm:bottom-8">
        <p className="font-malayalam text-xs font-semibold text-indigo-700">
          {tCommon.loadingWorkspace}
        </p>
        <div className="h-[4px] w-48 overflow-hidden rounded-full bg-indigo-100">
          <div
            className={`h-full rounded-full bg-gradient-to-r from-indigo-600 via-violet-500 to-teal-400 ${
              reducedMotion
                ? "w-full transition-opacity duration-[450ms]"
                : "animate-[parikshapro-bar-fill_4s_linear_forwards]"
            }`}
          />
        </div>
      </div>
    </div>
  );
}
