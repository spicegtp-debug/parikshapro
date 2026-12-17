import { upsertInstitute } from "@/lib/firestore-service";
import { getActiveInstitute, upsertInstituteLocal } from "@/lib/storage";
import { isSubscriptionActive } from "@/lib/subscription";
import { Institute, InstituteSubscription } from "@/types/schema";

export const TRIAL_DURATION_HOURS = 72; // 3 days
export const TRIAL_MAX_PAPERS = 5;

const DEVICE_FP_KEY = "parikshapro_trial_device_fp_v1";
const TRIAL_RECORDS_KEY = "parikshapro_trial_records_v1";
const TRIAL_UPDATED_EVENT = "parikshapro-trial-updated";

export interface TrialRecord {
  email: string;
  deviceFingerprint: string;
  trialStartedAt: string;
  papersUsed: number;
}

export interface TrialStatusResult {
  state: "trial" | "active" | "expired";
  hoursLeft: number;
  papersUsed: number;
  papersLimit: number;
  isLocked: boolean;
  reason?: string;
  trialStartedAt: string;
  deviceFingerprint: string;
  email: string;
}

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function normalizeEmail(email?: string): string {
  return (email || "director@kannurpsc.in").trim().toLowerCase();
}

function hashString(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fp_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function getDeviceFingerprint(): string {
  if (!isBrowser()) return "fp_server";
  try {
    const existing = window.localStorage.getItem(DEVICE_FP_KEY);
    if (existing) return existing;

    const signals = [
      navigator.userAgent || "",
      navigator.language || "",
      `${window.screen?.width || 0}x${window.screen?.height || 0}`,
      Intl.DateTimeFormat().resolvedOptions().timeZone || "",
      String(navigator.hardwareConcurrency || 0),
    ].join("|");
    const fp = hashString(signals);
    window.localStorage.setItem(DEVICE_FP_KEY, fp);
    return fp;
  } catch {
    return "fp_fallback";
  }
}

function readTrialRecords(): Record<string, TrialRecord> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(TRIAL_RECORDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, TrialRecord>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeTrialRecords(records: Record<string, TrialRecord>): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(TRIAL_RECORDS_KEY, JSON.stringify(records));
    window.dispatchEvent(new CustomEvent(TRIAL_UPDATED_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function getTrialRecordKey(email: string, fp: string): string {
  return `${normalizeEmail(email)}::${fp}`;
}

export function ensureTrialRecord(
  email?: string,
  defaultStartedAt?: string,
  defaultPapersUsed?: number
): TrialRecord {
  const normEmail = normalizeEmail(email);
  const fp = getDeviceFingerprint();

  if (!isBrowser()) {
    return {
      email: normEmail,
      deviceFingerprint: fp,
      trialStartedAt: defaultStartedAt || "2026-12-17T17:10:00.000Z",
      papersUsed: defaultPapersUsed ?? 1,
    };
  }

  const records = readTrialRecords();
  const key = getTrialRecordKey(normEmail, fp);

  // Soft device lock: also match by email OR device fingerprint if one already exists
  let existing = records[key];
  if (!existing) {
    existing = Object.values(records).find(
      (r) => r.email === normEmail || r.deviceFingerprint === fp
    ) as TrialRecord;
  }

  if (existing) {
    return existing;
  }

  const created: TrialRecord = {
    email: normEmail,
    deviceFingerprint: fp,
    trialStartedAt: defaultStartedAt || new Date().toISOString(),
    papersUsed: defaultPapersUsed ?? 0,
  };
  records[key] = created;
  writeTrialRecords(records);
  return created;
}

export function evaluateTrialSubscription(
  subscription?: Partial<InstituteSubscription> | null,
  now?: Date | null,
  email?: string,
  localRecord?: TrialRecord | null
): TrialStatusResult {
  const normEmail = normalizeEmail(email);
  const fp = localRecord?.deviceFingerprint || subscription?.deviceFingerprint || "fp_server";
  const trialStartedAt =
    localRecord?.trialStartedAt ||
    subscription?.trialStartedAt ||
    "2026-12-17T17:10:00.000Z";
  const papersUsed = Math.max(
    localRecord?.papersUsed ?? 0,
    subscription?.trialPapersUsed ?? 0
  );

  // Check suspended first
  if (subscription?.status === "suspended") {
    return {
      state: "expired",
      hoursLeft: 0,
      papersUsed,
      papersLimit: TRIAL_MAX_PAPERS,
      isLocked: true,
      reason: "Institute account is suspended. Contact ParikshaPro Admin.",
      trialStartedAt,
      deviceFingerprint: fp,
      email: normEmail,
    };
  }

  // Active Paid Plan (Monthly or Annual)
  if (
    subscription?.plan === "monthly" ||
    subscription?.plan === "annual"
  ) {
    const check = isSubscriptionActive(subscription, now);
    if (check.active) {
      let hoursLeft = 720;
      if (now && subscription.validUntil) {
        const exp = new Date(subscription.validUntil).getTime();
        if (!Number.isNaN(exp)) {
          hoursLeft = Math.max(0, Math.ceil((exp - now.getTime()) / 3600000));
        }
      }
      return {
        state: "active",
        hoursLeft,
        papersUsed,
        papersLimit: TRIAL_MAX_PAPERS,
        isLocked: false,
        trialStartedAt,
        deviceFingerprint: fp,
        email: normEmail,
      };
    }

    return {
      state: "expired",
      hoursLeft: 0,
      papersUsed,
      papersLimit: TRIAL_MAX_PAPERS,
      isLocked: true,
      reason: check.reason || "Your paid subscription has expired.",
      trialStartedAt,
      deviceFingerprint: fp,
      email: normEmail,
    };
  }

  // Free Trial Plan (72 hours OR 5 papers max, whichever comes first)
  if (subscription?.status === "expired") {
    return {
      state: "expired",
      hoursLeft: 0,
      papersUsed,
      papersLimit: TRIAL_MAX_PAPERS,
      isLocked: true,
      reason: "Your 3-day free trial has expired.",
      trialStartedAt,
      deviceFingerprint: fp,
      email: normEmail,
    };
  }

  let hoursLeft = TRIAL_DURATION_HOURS;
  if (now) {
    const startMs = new Date(trialStartedAt).getTime();
    if (!Number.isNaN(startMs)) {
      const elapsedHours = (now.getTime() - startMs) / 3600000;
      hoursLeft = Math.max(0, Math.ceil(TRIAL_DURATION_HOURS - elapsedHours));
    }
    if (subscription?.validUntil) {
      const validMs = new Date(subscription.validUntil).getTime();
      if (!Number.isNaN(validMs)) {
        const validHours = Math.max(
          0,
          Math.ceil((validMs - now.getTime()) / 3600000)
        );
        hoursLeft = Math.min(hoursLeft, validHours);
      }
    }
  }

  if (papersUsed >= TRIAL_MAX_PAPERS) {
    return {
      state: "expired",
      hoursLeft: now ? hoursLeft : 0,
      papersUsed,
      papersLimit: TRIAL_MAX_PAPERS,
      isLocked: true,
      reason: `Trial limit reached (${papersUsed}/${TRIAL_MAX_PAPERS} free papers generated).`,
      trialStartedAt,
      deviceFingerprint: fp,
      email: normEmail,
    };
  }

  if (now && hoursLeft <= 0) {
    return {
      state: "expired",
      hoursLeft: 0,
      papersUsed,
      papersLimit: TRIAL_MAX_PAPERS,
      isLocked: true,
      reason: "Your 72-hour (3-day) free trial period has ended.",
      trialStartedAt,
      deviceFingerprint: fp,
      email: normEmail,
    };
  }

  return {
    state: "trial",
    hoursLeft,
    papersUsed,
    papersLimit: TRIAL_MAX_PAPERS,
    isLocked: false,
    trialStartedAt,
    deviceFingerprint: fp,
    email: normEmail,
  };
}

export function getTrialStatus(
  institute?: Institute | null,
  now?: Date | null
): TrialStatusResult {
  const target = institute || getActiveInstitute();
  const record = isBrowser()
    ? ensureTrialRecord(
        target.email,
        target.subscription?.trialStartedAt || target.createdAt,
        target.subscription?.trialPapersUsed ?? 0
      )
    : null;

  return evaluateTrialSubscription(
    target.subscription,
    now === undefined ? (isBrowser() ? new Date() : null) : now,
    target.email,
    record
  );
}

export function markTrialPaperGenerated(institute?: Institute | null): TrialStatusResult {
  const target = institute || getActiveInstitute();
  const fp = getDeviceFingerprint();
  const normEmail = normalizeEmail(target.email);
  const currentRecord = ensureTrialRecord(
    normEmail,
    target.subscription?.trialStartedAt || target.createdAt,
    target.subscription?.trialPapersUsed ?? 0
  );

  const nextUsed = currentRecord.papersUsed + 1;
  const records = readTrialRecords();
  const key = getTrialRecordKey(normEmail, fp);
  const updatedRecord: TrialRecord = {
    ...currentRecord,
    email: normEmail,
    deviceFingerprint: fp,
    papersUsed: nextUsed,
  };
  records[key] = updatedRecord;
  writeTrialRecords(records);

  const updatedInstitute: Institute = {
    ...target,
    subscription: {
      ...target.subscription,
      trialStartedAt: updatedRecord.trialStartedAt,
      trialPapersUsed: nextUsed,
      deviceFingerprint: fp,
    },
    updatedAt: new Date().toISOString(),
  };

  upsertInstituteLocal(updatedInstitute);
  void upsertInstitute(updatedInstitute);

  return evaluateTrialSubscription(
    updatedInstitute.subscription,
    isBrowser() ? new Date() : null,
    normEmail,
    updatedRecord
  );
}

export async function applyDemoTrialControl(
  institute: Institute,
  action: "reset_trial" | "expire_time" | "max_papers" | "activate_annual"
): Promise<Institute> {
  const fp = getDeviceFingerprint();
  const normEmail = normalizeEmail(institute.email);
  const records = readTrialRecords();
  const key = getTrialRecordKey(normEmail, fp);

  const nowMs = Date.now();
  let nextSub: InstituteSubscription = { ...institute.subscription };

  if (action === "reset_trial") {
    const startIso = new Date(nowMs).toISOString();
    const validIso = new Date(
      nowMs + TRIAL_DURATION_HOURS * 3600000
    ).toISOString();
    nextSub = {
      plan: "trial",
      status: "active",
      validUntil: validIso,
      maxStudentsPerExam: 250,
      trialStartedAt: startIso,
      trialPapersUsed: 0,
      deviceFingerprint: fp,
    };
    records[key] = {
      email: normEmail,
      deviceFingerprint: fp,
      trialStartedAt: startIso,
      papersUsed: 0,
    };
  } else if (action === "expire_time") {
    const oldStart = new Date(nowMs - 80 * 3600000).toISOString();
    const oldValid = new Date(nowMs - 8 * 3600000).toISOString();
    nextSub = {
      ...nextSub,
      plan: "trial",
      status: "expired",
      validUntil: oldValid,
      trialStartedAt: oldStart,
      deviceFingerprint: fp,
    };
    records[key] = {
      email: normEmail,
      deviceFingerprint: fp,
      trialStartedAt: oldStart,
      papersUsed: records[key]?.papersUsed ?? nextSub.trialPapersUsed ?? 1,
    };
  } else if (action === "max_papers") {
    const startIso = nextSub.trialStartedAt || new Date(nowMs).toISOString();
    nextSub = {
      ...nextSub,
      plan: "trial",
      status: "active",
      trialStartedAt: startIso,
      trialPapersUsed: TRIAL_MAX_PAPERS,
      deviceFingerprint: fp,
    };
    records[key] = {
      email: normEmail,
      deviceFingerprint: fp,
      trialStartedAt: startIso,
      papersUsed: TRIAL_MAX_PAPERS,
    };
  } else {
    nextSub = {
      plan: "annual",
      status: "active",
      validUntil: new Date(nowMs + 365 * 24 * 3600000).toISOString(),
      maxStudentsPerExam: 500,
      trialStartedAt: nextSub.trialStartedAt,
      trialPapersUsed: nextSub.trialPapersUsed ?? 0,
      deviceFingerprint: fp,
    };
  }

  writeTrialRecords(records);

  const updated: Institute = {
    ...institute,
    subscription: nextSub,
    updatedAt: new Date().toISOString(),
  };
  await upsertInstitute(updated);
  return updated;
}
