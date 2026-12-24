import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { getFirestoreDb, stripUndefined, withFirestoreTimeout } from "@/lib/firebase";
import { fetchInstituteFromFirestore } from "@/lib/firestore-service";
import {
  evaluateFeatureAccess,
  evaluateQuotaAvailable,
  getCurrentUsagePeriodKey,
  normalizeUsageCounters,
  QuotaMetric,
  resolveInstituteEntitlements,
} from "@/lib/plan-entitlements";
import { FeatureFlagKey, Institute, InstituteUsageCounters } from "@/types/schema";

declare global {
  var __parikshaproUsageMem: Map<string, InstituteUsageCounters> | undefined;
}

function getUsageMemMap(): Map<string, InstituteUsageCounters> {
  if (!globalThis.__parikshaproUsageMem) {
    globalThis.__parikshaproUsageMem = new Map();
  }
  return globalThis.__parikshaproUsageMem;
}

function memUsageKey(instituteId: string, periodKey: string): string {
  return `${instituteId}::${periodKey}`;
}

export async function getEffectiveInstituteServer(
  instituteId?: string,
  fallbackInstitute?: Partial<Institute> | null
): Promise<Partial<Institute> | null> {
  if (instituteId) {
    const cloud = await fetchInstituteFromFirestore(instituteId).catch(() => null);
    if (cloud) return cloud;
  }
  return fallbackInstitute || null;
}

/**
 * Checks feature entitlement + read-only grace mode on server API routes.
 */
export async function assertFeatureEnabled(
  instituteId: string | undefined,
  flag: FeatureFlagKey,
  fallbackInstitute?: Partial<Institute> | null,
  requireWriteAccess = false
): Promise<{
  ok: true;
  institute: Partial<Institute> | null;
} | {
  ok: false;
  status: 403;
  error: string;
  message: string;
  upgradeHint?: string;
}> {
  const inst = await getEffectiveInstituteServer(instituteId, fallbackInstitute);
  if (!inst) {
    // Allow legacy local-only tests if no institute context was sent
    return { ok: true, institute: null };
  }

  const now = new Date();
  const check = evaluateFeatureAccess(inst, flag, now);
  if (!check.allowed) {
    return {
      ok: false,
      status: 403,
      error: check.errorCode || "FEATURE_LOCKED",
      message: check.reason || "Feature disabled for this institute plan.",
      upgradeHint: check.upgradeHint,
    };
  }

  if (requireWriteAccess) {
    const ent = resolveInstituteEntitlements(inst, now);
    if (ent.readOnlyGrace) {
      return {
        ok: false,
        status: 403,
        error: "READ_ONLY_GRACE",
        message:
          "Your institute plan is in Read-Only Grace mode. Existing papers and results remain viewable, but new exports and AI generation require renewal.",
        upgradeHint: "Renew or extend your institute plan to restore full access.",
      };
    }
  }

  return { ok: true, institute: inst };
}

export async function assertCanMutateContent(
  instituteId: string | undefined,
  fallbackInstitute?: Partial<Institute> | null
): Promise<{ ok: true; institute: Partial<Institute> | null } | {
  ok: false;
  status: 403;
  error: "READ_ONLY_GRACE" | "SUSPENDED";
  message: string;
}> {
  const inst = await getEffectiveInstituteServer(instituteId, fallbackInstitute);
  if (!inst) return { ok: true, institute: null };
  const ent = resolveInstituteEntitlements(inst, new Date());
  if (ent.suspended) {
    return {
      ok: false,
      status: 403,
      error: "SUSPENDED",
      message: "Institute workspace is suspended. Contact ParikshaPro support.",
    };
  }
  if (ent.readOnlyGrace) {
    return {
      ok: false,
      status: 403,
      error: "READ_ONLY_GRACE",
      message:
        "Workspace is in Read-Only Grace mode. Existing papers and results stay safe, while new generations, exports, and publishes require plan renewal.",
    };
  }
  return { ok: true, institute: inst };
}

/**
 * Atomically checks quota against monthly limits (`YYYY-MM` IST) and increments counter
 * in Firestore `institutes/{instituteId}/usage/{periodKey}` (+ mirrors onto `institutes/{instituteId}.usage`).
 */
export async function checkAndConsumeQuota(
  instituteId: string | undefined,
  metric: QuotaMetric,
  amount = 1,
  fallbackInstitute?: Partial<Institute> | null,
  currentEntityCount?: number
): Promise<
  | { allowed: true; used: number; limit: number; periodKey: string }
  | {
      allowed: false;
      status: 429;
      error: "QUOTA_EXCEEDED";
      metric: QuotaMetric;
      used: number;
      limit: number;
      message: string;
    }
> {
  const now = new Date();
  const periodKey = getCurrentUsagePeriodKey(now);
  const inst = await getEffectiveInstituteServer(instituteId, fallbackInstitute);
  const ent = resolveInstituteEntitlements(inst, now);

  if (!instituteId) {
    return { allowed: true, used: 0, limit: 0, periodKey };
  }

  const db = getFirestoreDb();
  const key = memUsageKey(instituteId, periodKey);

  if (db) {
    try {
      const usageRef = doc(db, "institutes", instituteId, "usage", periodKey);
      const instRef = doc(db, "institutes", instituteId);

      const txRes = await runTransaction(db, async (tx) => {
        const usageSnap = await tx.get(usageRef);
        const rawUsage = usageSnap.exists()
          ? (usageSnap.data() as Partial<InstituteUsageCounters>)
          : ent.usage;
        const curr = normalizeUsageCounters(rawUsage, periodKey);

        const check = evaluateQuotaAvailable(
          ent.quotas,
          curr,
          metric,
          amount,
          currentEntityCount
        );
        if (!check.allowed) {
          return {
            allowed: false as const,
            used: check.used,
            limit: check.limit,
          };
        }

        const next: InstituteUsageCounters = {
          ...curr,
          ...(metric === "aiPapersGenerated"
            ? { aiPapersGenerated: curr.aiPapersGenerated + amount }
            : {}),
          ...(metric === "aiAuditsRun"
            ? { aiAuditsRun: curr.aiAuditsRun + amount }
            : {}),
          ...(metric === "omrScansGraded"
            ? { omrScansGraded: curr.omrScansGraded + amount }
            : {}),
          updatedAt: new Date().toISOString(),
        };

        tx.set(
          usageRef,
          stripUndefined({ ...next, serverUpdatedAt: serverTimestamp() }),
          { merge: true }
        );
        tx.set(
          instRef,
          stripUndefined({
            usage: next,
            lastActivityAt: next.updatedAt,
          }),
          { merge: true }
        );

        return {
          allowed: true as const,
          used:
            metric === "aiPapersGenerated"
              ? next.aiPapersGenerated
              : metric === "aiAuditsRun"
              ? next.aiAuditsRun
              : metric === "omrScansGraded"
              ? next.omrScansGraded
              : check.used,
          limit: check.limit,
        };
      });

      if (!txRes.allowed) {
        return {
          allowed: false,
          status: 429,
          error: "QUOTA_EXCEEDED",
          metric,
          used: txRes.used,
          limit: txRes.limit,
          message: `Monthly quota reached for ${metric} (${txRes.used}/${txRes.limit}). Request a quota increase or upgrade plan.`,
        };
      }

      getUsageMemMap().set(key, {
        ...ent.usage,
        ...(metric === "aiPapersGenerated"
          ? { aiPapersGenerated: txRes.used }
          : {}),
        ...(metric === "aiAuditsRun" ? { aiAuditsRun: txRes.used } : {}),
        ...(metric === "omrScansGraded" ? { omrScansGraded: txRes.used } : {}),
        periodKey,
      });

      return {
        allowed: true,
        used: txRes.used,
        limit: txRes.limit,
        periodKey,
      };
    } catch {
      // Fall through cleanly to memory fallback if Firestore isn't reachable
    }
  }

  // Memory fallback (offline / local test environment)
  const memCurr = normalizeUsageCounters(
    getUsageMemMap().get(key) || ent.usage,
    periodKey
  );
  const check = evaluateQuotaAvailable(
    ent.quotas,
    memCurr,
    metric,
    amount,
    currentEntityCount
  );
  if (!check.allowed) {
    return {
      allowed: false,
      status: 429,
      error: "QUOTA_EXCEEDED",
      metric,
      used: check.used,
      limit: check.limit,
      message: `Monthly quota reached for ${metric} (${check.used}/${check.limit}).`,
    };
  }

  const nextMem: InstituteUsageCounters = {
    ...memCurr,
    ...(metric === "aiPapersGenerated"
      ? { aiPapersGenerated: memCurr.aiPapersGenerated + amount }
      : {}),
    ...(metric === "aiAuditsRun"
      ? { aiAuditsRun: memCurr.aiAuditsRun + amount }
      : {}),
    ...(metric === "omrScansGraded"
      ? { omrScansGraded: memCurr.omrScansGraded + amount }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  getUsageMemMap().set(key, nextMem);

  return {
    allowed: true,
    used: check.used + amount,
    limit: check.limit,
    periodKey,
  };
}

export async function resetInstituteMonthlyUsage(
  instituteId: string,
  periodKey = getCurrentUsagePeriodKey()
): Promise<InstituteUsageCounters> {
  const zeroed: InstituteUsageCounters = {
    periodKey,
    aiPapersGenerated: 0,
    aiAuditsRun: 0,
    omrScansGraded: 0,
    updatedAt: new Date().toISOString(),
  };
  getUsageMemMap().set(memUsageKey(instituteId, periodKey), zeroed);

  const db = getFirestoreDb();
  if (db) {
    try {
      await withFirestoreTimeout(
        setDoc(
          doc(db, "institutes", instituteId, "usage", periodKey),
          stripUndefined({ ...zeroed, serverUpdatedAt: serverTimestamp() }),
          { merge: true }
        ),
        4000,
        "Reset monthly usage doc"
      );
      await withFirestoreTimeout(
        setDoc(
          doc(db, "institutes", instituteId),
          stripUndefined({ usage: zeroed, updatedAt: zeroed.updatedAt }),
          { merge: true }
        ),
        4000,
        "Reset mirrored institute usage"
      );
    } catch {
      // Ignore offline failure
    }
  }

  return zeroed;
}

export async function fetchInstituteCurrentUsage(
  instituteId: string
): Promise<InstituteUsageCounters> {
  const periodKey = getCurrentUsagePeriodKey();
  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await withFirestoreTimeout(
        getDoc(doc(db, "institutes", instituteId, "usage", periodKey)),
        3500,
        "Fetch current usage"
      );
      if (snap.exists()) {
        return normalizeUsageCounters(
          snap.data() as Partial<InstituteUsageCounters>,
          periodKey
        );
      }
    } catch {
      // Fallback
    }
  }
  return normalizeUsageCounters(
    getUsageMemMap().get(memUsageKey(instituteId, periodKey)),
    periodKey
  );
}
