"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, ShieldCheck } from "lucide-react";
import { IntegrityViolationType } from "@/types/schema";

interface LocalFaceProctorProps {
  enabled: boolean;
  requireCamera?: boolean;
  onViolation: (type: IntegrityViolationType, detail: string) => void;
  onStatusChange: (status: {
    active: boolean;
    reason?: string;
    lastFaceCount: number;
  }) => void;
}

const CHECK_INTERVAL_MS = 2000;
const NO_FACE_CONSECUTIVE_LIMIT = 2; // 2 ticks * 2s = 4 consecutive seconds
const LOW_VARIANCE_THRESHOLD = 14;

export default function LocalFaceProctor({
  enabled,
  requireCamera = false,
  onViolation,
  onStatusChange,
}: LocalFaceProctorProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onViolationRef = useRef(onViolation);
  const onStatusRef = useRef(onStatusChange);

  const [badgeState, setBadgeState] = useState<
    "initializing" | "active" | "warning" | "unavailable"
  >("initializing");
  const [badgeMessage, setBadgeMessage] = useState(
    "Starting on-device camera check..."
  );

  useEffect(() => {
    onViolationRef.current = onViolation;
    onStatusRef.current = onStatusChange;
  }, [onViolation, onStatusChange]);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let intervalId: number | null = null;
    let faceDetector: {
      detectForVideo: (
        videoFrame: HTMLVideoElement,
        timestamp: number
      ) => { detections: Array<unknown> };
      close?: () => void;
    } | null = null;

    let consecutiveNoFace = 0;
    let consecutiveObscured = 0;
    let lastMultiFaceWarnMs = 0;

    async function initLocalProctor() {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        const msg = "Camera API not available on this browser.";
        if (!cancelled) {
          setBadgeState("unavailable");
          setBadgeMessage(msg);
          onStatusRef.current({ active: false, reason: msg, lastFaceCount: 0 });
          if (requireCamera) {
            onViolationRef.current("CAMERA_OBSCURED", msg);
          }
        }
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 320 },
            height: { ideal: 240 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = stream;
        await videoEl.play().catch(() => {});

        const vision = await import("@mediapipe/tasks-vision");
        const wasmFileset = await vision.FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm"
        );
        faceDetector = await vision.FaceDetector.createFromOptions(wasmFileset, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.5,
        });

        if (cancelled) {
          faceDetector.close?.();
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        setBadgeState("active");
        setBadgeMessage("On-device AI camera check active (nothing uploaded)");
        onStatusRef.current({ active: true, lastFaceCount: 1 });

        intervalId = window.setInterval(() => {
          const vid = videoRef.current;
          const cvs = canvasRef.current;
          if (!vid || !faceDetector || vid.readyState < 2) return;

          try {
            // Check luminance variance on a small offscreen canvas for covered/black lens
            let isObscured = false;
            if (cvs) {
              const ctx = cvs.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(vid, 0, 0, cvs.width, cvs.height);
                const pixels = ctx.getImageData(
                  0,
                  0,
                  cvs.width,
                  cvs.height
                ).data;
                let minLuma = 255;
                let maxLuma = 0;
                for (let i = 0; i < pixels.length; i += 16) {
                  const luma =
                    0.299 * pixels[i] +
                    0.587 * pixels[i + 1] +
                    0.114 * pixels[i + 2];
                  if (luma < minLuma) minLuma = luma;
                  if (luma > maxLuma) maxLuma = luma;
                }
                if (maxLuma - minLuma < LOW_VARIANCE_THRESHOLD) {
                  isObscured = true;
                }
              }
            }

            if (isObscured) {
              consecutiveObscured += 1;
              if (consecutiveObscured >= 2) {
                consecutiveObscured = 0;
                setBadgeState("warning");
                setBadgeMessage("Camera lens appears covered or dark");
                onViolationRef.current(
                  "CAMERA_OBSCURED",
                  "Camera view covered or black frame detected."
                );
              }
              return;
            }
            consecutiveObscured = 0;

            const result = faceDetector.detectForVideo(vid, performance.now());
            const faceCount = result?.detections?.length || 0;

            if (faceCount === 0) {
              consecutiveNoFace += 1;
              if (consecutiveNoFace >= NO_FACE_CONSECUTIVE_LIMIT) {
                consecutiveNoFace = 0;
                setBadgeState("warning");
                setBadgeMessage("No face visible for 4+ seconds");
                onStatusRef.current({ active: true, lastFaceCount: 0 });
                onViolationRef.current(
                  "NO_FACE_DETECTED",
                  "No face detected for 4+ consecutive seconds."
                );
              }
            } else if (faceCount >= 2) {
              consecutiveNoFace = 0;
              const now = Date.now();
              if (now - lastMultiFaceWarnMs > 6000) {
                lastMultiFaceWarnMs = now;
                setBadgeState("warning");
                setBadgeMessage(`${faceCount} faces detected in camera view`);
                onStatusRef.current({ active: true, lastFaceCount: faceCount });
                onViolationRef.current(
                  "MULTIPLE_FACES_DETECTED",
                  `${faceCount} faces detected simultaneously in camera frame.`
                );
              }
            } else {
              consecutiveNoFace = 0;
              setBadgeState("active");
              setBadgeMessage("On-device AI camera check active");
              onStatusRef.current({ active: true, lastFaceCount: 1 });
            }
          } catch {
            // Keep battery-friendly loop resilient on low-end phones
          }
        }, CHECK_INTERVAL_MS);
      } catch (err) {
        const reason =
          err instanceof Error && err.message
            ? err.message
            : "Camera permission denied or device unsupported.";
        if (!cancelled) {
          setBadgeState("unavailable");
          setBadgeMessage(
            requireCamera
              ? `Camera required: ${reason}`
              : `Camera check unavailable (${reason}) — continuing in fallback mode`
          );
          onStatusRef.current({
            active: false,
            reason,
            lastFaceCount: 0,
          });
          onViolationRef.current("CAMERA_OBSCURED", reason);
        }
      }
    }

    void initLocalProctor();

    return () => {
      cancelled = true;
      if (intervalId !== null) window.clearInterval(intervalId);
      try {
        faceDetector?.close?.();
      } catch {
        // Ignore cleanup errors
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [enabled, requireCamera]);

  if (!enabled) return null;

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900">
      <div className="flex items-center gap-2 min-w-0">
        {badgeState === "warning" || badgeState === "unavailable" ? (
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
        ) : badgeState === "active" ? (
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
        ) : (
          <Camera className="h-4 w-4 shrink-0 text-[#2563EB]" />
        )}
        <span className="truncate font-medium text-[#0F172A] dark:text-slate-100">
          {badgeMessage}
        </span>
      </div>
      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        100% On-Device • No Video Saved
      </span>

      {/* Hidden compact 320x240 video + 64x48 luminance canvas */}
      <video
        ref={videoRef}
        width={320}
        height={240}
        muted
        playsInline
        className="pointer-events-none fixed -left-[9999px] top-0 h-1 w-1 opacity-0"
      />
      <canvas
        ref={canvasRef}
        width={64}
        height={48}
        className="hidden"
      />
    </div>
  );
}
