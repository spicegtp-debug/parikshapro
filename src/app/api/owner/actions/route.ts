import { NextRequest, NextResponse } from "next/server";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { getFirestoreDb, stripUndefined, withFirestoreTimeout } from "@/lib/firebase";
import {
  fetchRecentOwnerAuditLogs,
  recordOwnerAuditLog,
  verifyOwnerSession,
} from "@/lib/owner-auth";
import {
  ALL_FEATURE_FLAGS,
  PLAN_TEMPLATES,
} from "@/lib/plan-entitlements";
import { resetInstituteMonthlyUsage } from "@/lib/usage-quota-store";
import { clearWebAuthnDevicesForUser } from "@/lib/webauthn-store";
import {
  Institute,
  InstituteFeatureFlags,
  InstituteQuotas,
  PlanTier,
  SubscriptionStatus,
} from "@/types/schema";

type OwnerActionBody =
  | {
      action: "update_entitlements";
      instituteId: string;
      instituteName?: string;
      instituteSnapshot?: Institute;
      planTier: PlanTier;
      featureFlags: Partial<InstituteFeatureFlags>;
      quotas: Partial<InstituteQuotas>;
    }
  | {
      action: "reset_monthly_usage";
      instituteId: string;
      instituteName?: string;
    }
  | {
      action: "update_trial_and_status";
      instituteId: string;
      instituteName?: string;
      instituteSnapshot?: Institute;
      status?: SubscriptionStatus;
      validUntil?: string;
      extendDays?: number;
      plan?: "trial" | "monthly" | "annual";
    }
  | {
      action: "reset_student_device";
      instituteId: string;
      instituteName?: string;
      studentIdentifier: string;
    }
  | {
      action: "record_audit";
      auditAction: string;
      instituteId?: string;
      instituteName?: string;
      detail: string;
    };

function addDaysFromNowOrBase(baseIso: string | undefined, days: number): string {
  const now = Date.now();
  const parsed = baseIso ? Date.parse(baseIso) : NaN;
  const start = Number.isNaN(parsed) || parsed < now ? now : parsed;
  return new Date(start + days * 24 * 60 * 60 * 1000).toISOString();
}

export async function GET(request: NextRequest) {
  const { authenticated } = verifyOwnerSession(request);
  if (!authenticated) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Owner session required." },
      { status: 401 }
    );
  }
  const logs = await fetchRecentOwnerAuditLogs(50);
  return NextResponse.json({ logs });
}

export async function POST(request: NextRequest) {
  const { authenticated } = verifyOwnerSession(request);
  if (!authenticated) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Owner session required." },
      { status: 401 }
    );
  }

  let body: OwnerActionBody;
  try {
    body = (await request.json()) as OwnerActionBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid owner action payload." },
      { status: 400 }
    );
  }

  const db = getFirestoreDb();

  if (body.action === "record_audit") {
    const entry = await recordOwnerAuditLog({
      action: body.auditAction || "ADMIN_ACTION",
      instituteId: body.instituteId,
      instituteName: body.instituteName,
      detail: body.detail || "Owner action executed",
    });
    return NextResponse.json({ ok: true, auditEntry: entry });
  }

  if (body.action === "update_entitlements") {
    const instId = (body.instituteId || "").trim();
    if (!instId) {
      return NextResponse.json(
        { error: "MISSING_INSTITUTE_ID", message: "instituteId is required." },
        { status: 400 }
      );
    }

    const tier: PlanTier = PLAN_TEMPLATES[body.planTier] ? body.planTier : "custom";
    const template = PLAN_TEMPLATES[tier];
    const cleanFlags: InstituteFeatureFlags = { ...template.flags };
    for (const k of ALL_FEATURE_FLAGS) {
      if (typeof body.featureFlags?.[k] === "boolean") {
        cleanFlags[k] = body.featureFlags[k]!;
      }
    }

    const cleanQuotas: InstituteQuotas = {
      maxStudents: Math.max(
        0,
        Math.round(Number(body.quotas?.maxStudents ?? template.quotas.maxStudents))
      ),
      maxCourses: Math.max(
        0,
        Math.round(Number(body.quotas?.maxCourses ?? template.quotas.maxCourses))
      ),
      maxAiPapersPerMonth: Math.max(
        0,
        Math.round(
          Number(
            body.quotas?.maxAiPapersPerMonth ??
              template.quotas.maxAiPapersPerMonth
          )
        )
      ),
      maxAiAuditsPerMonth: Math.max(
        0,
        Math.round(
          Number(
            body.quotas?.maxAiAuditsPerMonth ??
              template.quotas.maxAiAuditsPerMonth
          )
        )
      ),
    };

    const nowIso = new Date().toISOString();
    let savedToCloud = false;

    if (db) {
      try {
        const ref = doc(db, "institutes", instId);
        const existingSnap = await withFirestoreTimeout(
          getDoc(ref),
          4000,
          "Read institute for entitlements"
        );
        const base = existingSnap.exists()
          ? (existingSnap.data() as Record<string, unknown>)
          : (body.instituteSnapshot as unknown as Record<string, unknown>) || {
              id: instId,
              instituteName: body.instituteName || instId,
            };

        await withFirestoreTimeout(
          setDoc(
            ref,
            stripUndefined({
              ...base,
              id: instId,
              planTier: tier,
              featureFlags: cleanFlags,
              quotas: cleanQuotas,
              updatedAt: nowIso,
              serverUpdatedAt: serverTimestamp(),
            }),
            { merge: true }
          ),
          5000,
          "Update institute entitlements"
        );
        savedToCloud = true;
      } catch (err) {
        return NextResponse.json(
          {
            error: "FIRESTORE_ERROR",
            message:
              err instanceof Error ? err.message : "Failed to save entitlements.",
          },
          { status: 500 }
        );
      }
    }

    const auditEntry = await recordOwnerAuditLog({
      action: "UPDATE_ENTITLEMENTS",
      instituteId: instId,
      instituteName: body.instituteName,
      detail: `Set plan=${tier.toUpperCase()}, papers/mo=${cleanQuotas.maxAiPapersPerMonth || "∞"}, audits/mo=${cleanQuotas.maxAiAuditsPerMonth || "∞"}, flags=${ALL_FEATURE_FLAGS.filter((f) => cleanFlags[f]).join(",")}`,
    });

    return NextResponse.json({
      ok: true,
      savedToCloud,
      planTier: tier,
      featureFlags: cleanFlags,
      quotas: cleanQuotas,
      auditEntry,
    });
  }

  if (body.action === "reset_monthly_usage") {
    const instId = (body.instituteId || "").trim();
    if (!instId) {
      return NextResponse.json(
        { error: "MISSING_INSTITUTE_ID", message: "instituteId is required." },
        { status: 400 }
      );
    }
    const zeroed = await resetInstituteMonthlyUsage(instId);
    const auditEntry = await recordOwnerAuditLog({
      action: "RESET_MONTHLY_USAGE",
      instituteId: instId,
      instituteName: body.instituteName,
      detail: `Reset ${zeroed.periodKey} monthly AI & OMR usage counters to 0.`,
    });
    return NextResponse.json({ ok: true, usage: zeroed, auditEntry });
  }

  if (body.action === "update_trial_and_status") {
    const instId = (body.instituteId || "").trim();
    if (!instId) {
      return NextResponse.json(
        { error: "MISSING_INSTITUTE_ID", message: "instituteId is required." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    let nextValidUntil = body.validUntil;
    if (typeof body.extendDays === "number" && body.extendDays > 0) {
      nextValidUntil = addDaysFromNowOrBase(
        body.instituteSnapshot?.trialEndsAt ||
          body.instituteSnapshot?.subscription?.validUntil,
        body.extendDays
      );
    }

    const nextStatus: SubscriptionStatus =
      body.status ||
      (body.extendDays ? "active" : body.instituteSnapshot?.subscription?.status || "active");

    let savedToCloud = false;
    if (db) {
      try {
        const ref = doc(db, "institutes", instId);
        const snap = await withFirestoreTimeout(
          getDoc(ref),
          4000,
          "Read institute for status"
        );
        const base = snap.exists()
          ? (snap.data() as Institute)
          : body.instituteSnapshot;
        const nextSub = {
          ...(base?.subscription || {
            plan: body.plan || "trial",
            status: nextStatus,
            validUntil: nextValidUntil || nowIso,
            maxStudentsPerExam: 250,
          }),
          ...(body.plan ? { plan: body.plan } : {}),
          status: nextStatus,
          ...(nextValidUntil ? { validUntil: nextValidUntil } : {}),
        };
        await withFirestoreTimeout(
          setDoc(
            ref,
            stripUndefined({
              ...(base || { id: instId, instituteName: body.instituteName || instId }),
              id: instId,
              subscription: nextSub,
              ...(nextValidUntil ? { trialEndsAt: nextValidUntil } : {}),
              updatedAt: nowIso,
            }),
            { merge: true }
          ),
          5000,
          "Update institute status/trial"
        );
        savedToCloud = true;
      } catch (err) {
        return NextResponse.json(
          {
            error: "FIRESTORE_ERROR",
            message: err instanceof Error ? err.message : "Update failed.",
          },
          { status: 500 }
        );
      }
    }

    const auditEntry = await recordOwnerAuditLog({
      action: "UPDATE_TRIAL_STATUS",
      instituteId: instId,
      instituteName: body.instituteName,
      detail: `Updated status=${nextStatus}${
        body.extendDays ? `, extended +${body.extendDays}d` : ""
      }${nextValidUntil ? `, validUntil=${nextValidUntil.slice(0, 10)}` : ""}`,
    });

    return NextResponse.json({
      ok: true,
      savedToCloud,
      status: nextStatus,
      validUntil: nextValidUntil,
      auditEntry,
    });
  }

  if (body.action === "reset_student_device") {
    const cleanId = (body.studentIdentifier || "").trim();
    if (!cleanId) {
      return NextResponse.json(
        {
          error: "MISSING_STUDENT_ID",
          message: "Student Register Number / Email / ID is required.",
        },
        { status: 400 }
      );
    }
    const clearedCount = await clearWebAuthnDevicesForUser(cleanId);
    const auditEntry = await recordOwnerAuditLog({
      action: "RESET_WEBAUTHN_DEVICE",
      instituteId: body.instituteId,
      instituteName: body.instituteName,
      detail: `Reset ${clearedCount} WebAuthn passkey device(s) for "${cleanId.toUpperCase()}".`,
    });
    return NextResponse.json({
      ok: true,
      clearedCount,
      auditEntry,
      message:
        clearedCount > 0
          ? `Reset ${clearedCount} bound device(s) for ${cleanId.toUpperCase()}.`
          : `No active WebAuthn devices registered under "${cleanId.toUpperCase()}".`,
    });
  }

  return NextResponse.json(
    { error: "UNKNOWN_ACTION", message: "Unsupported owner action." },
    { status: 400 }
  );
}
