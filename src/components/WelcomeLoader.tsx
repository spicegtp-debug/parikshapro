"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

const SPLASH_SESSION_KEY = "parikshapro_splash_seen";
const FADE_DURATION_MS = 450;
const SAFETY_TIMEOUT_MS = 6000;
const FALLBACK_DISMISS_MS = 2800;
const REDUCED_MOTION_DISMISS_MS = 700;
const VIDEO_STALL_CHECK_MS = 2000;

export default function WelcomeLoader() {
  const [hidden, setHidden] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [usePosterFallback, setUsePosterFallback] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [posterSrc, setPosterSrc] = useState("/parikshapro-welcome-loader.jpg");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dismissedRef = useRef(false);
  const fadeTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const stallTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (fadeTimerRef.current !== null) window.clearTimeout(fadeTimerRef.current);
    if (safetyTimerRef.current !== null)
      window.clearTimeout(safetyTimerRef.current);
    if (fallbackTimerRef.current !== null)
      window.clearTimeout(fallbackTimerRef.current);
    if (stallTimerRef.current !== null)
      window.clearTimeout(stallTimerRef.current);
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
    setFadingOut(true);

    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
    }
    fadeTimerRef.current = window.setTimeout(() => {
      setHidden(true);
    }, FADE_DURATION_MS);
  }, [markSessionSeen]);

  const activatePosterFallback = useCallback(() => {
    if (dismissedRef.current) return;
    setUsePosterFallback(true);
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
    }
    fallbackTimerRef.current = window.setTimeout(() => {
      triggerFadeOut();
    }, FALLBACK_DISMISS_MS);
  }, [triggerFadeOut]);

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
        setUsePosterFallback(true);
      });
      fallbackTimerRef.current = window.setTimeout(() => {
        triggerFadeOut();
      }, REDUCED_MOTION_DISMISS_MS);
      safetyTimerRef.current = window.setTimeout(() => {
        triggerFadeOut();
      }, SAFETY_TIMEOUT_MS);

      return () => {
        cancelAnimationFrame(raf);
        clearTimers();
      };
    }

    // Hard 6-second safety cap so splash never blocks the app
    safetyTimerRef.current = window.setTimeout(() => {
      triggerFadeOut();
    }, SAFETY_TIMEOUT_MS);

    const videoEl = videoRef.current;
    if (videoEl) {
      videoEl.muted = true;
      const playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          activatePosterFallback();
        });
      }

      // If video fails to start progressing within 2s (offline/slow), fall back to poster + shimmer
      stallTimerRef.current = window.setTimeout(() => {
        if (
          !dismissedRef.current &&
          videoEl.currentTime === 0 &&
          (videoEl.paused || videoEl.readyState < 2)
        ) {
          activatePosterFallback();
        }
      }, VIDEO_STALL_CHECK_MS);
    }

    return () => {
      clearTimers();
    };
  }, [activatePosterFallback, clearTimers, triggerFadeOut]);

  if (hidden) return null;

  return (
    <div
      id="parikshapro-welcome-loader"
      role="status"
      aria-label="Loading ParikshaPro"
      className={`no-print fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white transition-all duration-[450ms] ease-out ${
        fadingOut
          ? "pointer-events-none scale-[1.02] opacity-0"
          : "scale-100 opacity-100"
      }`}
    >
      {/* Subtle Skip Button */}
      <button
        type="button"
        onClick={triggerFadeOut}
        className="absolute right-4 top-4 z-10 rounded-md px-3 py-1.5 text-xs font-medium text-slate-400 transition hover:text-slate-700 sm:right-6 sm:top-6"
      >
        Skip
      </button>

      {/* Centered Logo Video / Poster Fallback */}
      <div className="relative flex items-center justify-center px-4">
        {usePosterFallback ? (
          <div className="relative overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={posterSrc}
              alt="ParikshaPro — The RankMaker AI Engine"
              onError={() => {
                if (posterSrc === "/parikshapro-welcome-loader.jpg") {
                  setPosterSrc("/parikshapro-welcome-loader.gif");
                } else if (posterSrc !== "/parikshapro-logo.jpg") {
                  setPosterSrc("/parikshapro-logo.jpg");
                }
              }}
              className="h-auto max-h-[88dvh] w-auto max-w-[92vw] object-contain mix-blend-multiply brightness-[1.03] contrast-[1.05]"
            />
            {!reducedMotion && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/45 to-transparent animate-[parikshapro-shimmer_1.6s_ease-in-out_infinite]"
              />
            )}
          </div>
        ) : (
          <video
            ref={videoRef}
            src="/parikshapro-welcome-loader.mp4"
            autoPlay
            muted
            playsInline
            preload="auto"
            poster="/parikshapro-welcome-loader.jpg"
            onEnded={triggerFadeOut}
            onError={activatePosterFallback}
            className="h-auto max-h-[88dvh] w-auto max-w-[92vw] object-contain mix-blend-multiply brightness-[1.03] contrast-[1.05]"
          />
        )}
      </div>

      {/* Ultra-thin Emerald-to-Gold Progress Bar */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 sm:bottom-8">
        <div className="h-[3px] w-40 overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-[#F59E0B] ${
              reducedMotion
                ? "w-full"
                : fadingOut
                ? "w-full transition-all duration-300"
                : "animate-[parikshapro-bar-fill_5.2s_cubic-bezier(0.22,1,0.36,1)_forwards]"
            }`}
          />
        </div>
      </div>
    </div>
  );
}
