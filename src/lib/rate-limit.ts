import { NextRequest } from "next/server";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { getFirestoreDb, withFirestoreTimeout } from "@/lib/firebase";
import { OWNER_SESSION_COOKIE, verifyOwnerSessionToken } from "@/lib/owner-auth";
import { InstituteSubscription } from "@/types/schema";

interface LimiterBucket {
  count: number;
  lastRequestMs: number;
  dayKey: string;
}

declare global {
  var __parikshaproDemoLimiter: Map<string, LimiterBucket> | undefined;
}

function getMemoryStore(): Map<string, LimiterBucket> {
  if (!globalThis.__parikshaproDemoLimiter) {
    globalThis.__parikshaproDemoLimiter = new Map<string, LimiterBucket>();
  }
  return globalThis.__parikshaproDemoLimiter;
}

function getCooldownSeconds(): number {
  const parsed = Number(process.env.DEMO_COOLDOWN_SECONDS);
  if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 120) {
    return parsed;
  }
  return 8;
}

function getDailyDemoCap(): number {
  const parsed = Number(process.env.DEMO_DAILY_CAP);
  if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 500) {
    return Math.round(parsed);
  }
  return 5;
}

function getTodayDayKey(): string {
  // Use IST calendar day so Indian coaching demos reset cleanly at midnight IST.
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

function extractClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

function isPaidActiveSubscription(
  sub?: Partial<InstituteSubscription>
): boolean {
  if (!sub) return false;
  if (sub.status !== "active") return false;
  return sub.plan === "monthly" || sub.plan === "annual";
}

export interface DemoRateLimitResult {
  allowed: boolean;
  reason?: "cooldown" | "daily_cap";
  retryAfterSeconds?: number;
  message?: string;
  remainingToday?: number;
}

/**
 * Lightweight server-side cooldown + daily cap guard for demo/non-owner requests.
 * Uses fast in-memory tracking plus optional Firestore persistence (`demo_usage`),
 * falling back cleanly to memory if Firestore is unavailable or times out.
 */
export async function checkAndConsumeDemoQuota(
  request: NextRequest,
  options: {
    instituteId?: string;
    email?: string;
    subscription?: Partial<InstituteSubscription>;
    isOcrOnly?: boolean;
    batchIndex?: number;
    batchGroupId?: string;
  }
): Promise<DemoRateLimitResult> {
  // Authenticated owner console sessions bypass demo rate limits.
  const ownerCookie = request.cookies.get(OWNER_SESSION_COOKIE)?.value;
  if (verifyOwnerSessionToken(ownerCookie)) {
    return { allowed: true };
  }

  // Continuation batches of a single >12-question generation run don't trigger cooldown or double-count daily quota.
  if (
    typeof options.batchIndex === "number" &&
    options.batchIndex > 0 &&
    options.batchIndex <= 10 &&
    typeof options.batchGroupId === "string" &&
    options.batchGroupId.trim().length > 0
  ) {
    return { allowed: true };
  }

  const paidSubscriber = isPaidActiveSubscription(options.subscription);
  const cooldownSeconds = getCooldownSeconds();
  const dailyCap = getDailyDemoCap();
  const dayKey = getTodayDayKey();
  const ip = extractClientIp(request);
  const sessionPart = (
    options.instituteId ||
    options.email ||
    "guest"
  )
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_");
  const safeIp = ip.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const bucketKey = `${dayKey}:${safeIp}:${sessionPart}`;

  const store = getMemoryStore();
  // Prune stale buckets if map grows large in long-running processes.
  if (store.size > 2000) {
    for (const [k, v] of store.entries()) {
      if (v.dayKey !== dayKey) store.delete(k);
    }
  }

  const nowMs = Date.now();
  const existingMem = store.get(bucketKey);
  const bucket: LimiterBucket =
    existingMem && existingMem.dayKey === dayKey
      ? existingMem
      : { count: 0, lastRequestMs: 0, dayKey };

  // 1. Short anti-spam cooldown check (exempt for OCR-only clicks unless hammering)
  if (!options.isOcrOnly && cooldownSeconds > 0 && bucket.lastRequestMs > 0) {
    const elapsedSec = (nowMs - bucket.lastRequestMs) / 1000;
    if (elapsedSec < cooldownSeconds) {
      const waitSec = Math.max(1, Math.ceil(cooldownSeconds - elapsedSec));
      return {
        allowed: false,
        reason: "cooldown",
        retryAfterSeconds: waitSec,
        message: `Please wait ${waitSec}s before generating again — or tap "Try Sample Paper" below for an instant demo.`,
      };
    }
  }

  // OCR-only Smart Read calls don't consume the daily paper generation cap.
  if (options.isOcrOnly) {
    return { allowed: true };
  }

  // 2. Daily demo cap check (only for non-paid/demo requests)
  if (!paidSubscriber) {
    let persistedCount = bucket.count;
    const db = getFirestoreDb();
    const docId = `${dayKey}_${safeIp}_${sessionPart}`.slice(0, 120);

    if (db) {
      try {
        const snap = await withFirestoreTimeout(
          getDoc(doc(db, "demo_usage", docId)),
          2000,
          "Read demo rate limit"
        );
        if (snap.exists()) {
          const data = snap.data() as { count?: unknown; lastRequestMs?: unknown };
          const cloudCount = Number(data.count || 0);
          if (!Number.isNaN(cloudCount) && cloudCount > persistedCount) {
            persistedCount = cloudCount;
          }
          const cloudLastMs = Number(data.lastRequestMs || 0);
          if (
            !Number.isNaN(cloudLastMs) &&
            cooldownSeconds > 0 &&
            cloudLastMs > bucket.lastRequestMs
          ) {
            const elapsedCloud = (nowMs - cloudLastMs) / 1000;
            if (elapsedCloud < cooldownSeconds) {
              const waitSec = Math.max(1, Math.ceil(cooldownSeconds - elapsedCloud));
              return {
                allowed: false,
                reason: "cooldown",
                retryAfterSeconds: waitSec,
                message: `Please wait ${waitSec}s before generating again — or tap "Try Sample Paper" below for an instant demo.`,
              };
            }
          }
        }
      } catch {
        // Fallback smoothly to in-memory counter if Firestore read fails or times out
      }
    }

    if (persistedCount >= dailyCap) {
      bucket.count = persistedCount;
      store.set(bucketKey, bucket);
      return {
        allowed: false,
        reason: "daily_cap",
        remainingToday: 0,
        message:
          "Daily free demo limit reached. Try the instant Sample Paper below or contact +91 9744311855 for unlimited access.",
      };
    }

    bucket.count = persistedCount + 1;
    bucket.lastRequestMs = nowMs;
    store.set(bucketKey, bucket);

    if (db) {
      void withFirestoreTimeout(
        setDoc(
          doc(db, "demo_usage", docId),
          {
            dayKey,
            ip: safeIp,
            session: sessionPart,
            count: bucket.count,
            lastRequestMs: nowMs,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ),
        2000,
        "Update demo rate limit"
      ).catch(() => {});
    }

    return {
      allowed: true,
      remainingToday: Math.max(0, dailyCap - bucket.count),
    };
  }

  bucket.lastRequestMs = nowMs;
  store.set(bucketKey, bucket);
  return { allowed: true };
}
