import {
  FeatureFlagKey,
  Institute,
  InstituteBranding,
  InstituteFeatureFlags,
  InstituteQuotas,
  InstituteUsageCounters,
  PlanTier,
} from "@/types/schema";

export const ALL_FEATURE_FLAGS: FeatureFlagKey[] = [
  "omrScanner",
  "lmsExport",
  "bilingualDeepAudit",
  "adaptivePractice",
  "leakTracer",
  "webauthnDeviceLock",
  "whiteLabel",
];

export const FEATURE_FLAG_META: Record<
  FeatureFlagKey,
  { label: string; description: string; upgradeHint: string }
> = {
  omrScanner: {
    label: "Camera OMR Scanner",
    description: "Zero-cost phone camera OpenCV OMR grading & Set A-D evaluation.",
    upgradeHint: "Upgrade to Pro or Enterprise to unlock Camera OMR Scanning.",
  },
  lmsExport: {
    label: "Universal LMS Export",
    description: "Export papers to Classplus, AppX, Moodle XML/GIFT, Excel & DOCX.",
    upgradeHint: "Upgrade to Pro or Enterprise to unlock Universal LMS Exports.",
  },
  bilingualDeepAudit: {
    label: "Bilingual Deep AI Audit",
    description: "Stage-2 Gemini semantic verification for ML <-> EN translation parity.",
    upgradeHint: "Upgrade to Pro or Enterprise to unlock Bilingual Deep AI Audits.",
  },
  adaptivePractice: {
    label: "Adaptive CAT & FSRS-5",
    description: "IRT 2PL computer-adaptive testing, BKT mastery & FSRS-5 memory queue.",
    upgradeHint: "Upgrade to Pro or Enterprise to unlock Adaptive Practice & FSRS-5.",
  },
  leakTracer: {
    label: "Anti-Leak Forensic Tracer",
    description: "Zero-width Unicode & PDF metadata watermarking + Leak Tracer lookup.",
    upgradeHint: "Upgrade to Enterprise or Founding Pilot to unlock Leak Tracer.",
  },
  webauthnDeviceLock: {
    label: "Passkey Device Lock",
    description: "Hardware WebAuthn single-device biometric binding for student exams.",
    upgradeHint: "Upgrade to Enterprise or Founding Pilot to unlock WebAuthn Device Lock.",
  },
  whiteLabel: {
    label: "White-Label Brand Swap",
    description: "Show your coaching center's logo & name in the app header and browser tab.",
    upgradeHint: "Upgrade plan to show your own logo in the app header.",
  },
};

export interface PlanTemplateConfig {
  label: string;
  flags: InstituteFeatureFlags;
  quotas: InstituteQuotas;
}

export const PLAN_TEMPLATES: Record<PlanTier, PlanTemplateConfig> = {
  trial: {
    label: "3-Day Trial (Full Pilot)",
    flags: {
      omrScanner: true,
      lmsExport: true,
      bilingualDeepAudit: true,
      adaptivePractice: true,
      leakTracer: true,
      webauthnDeviceLock: true,
      whiteLabel: false,
    },
    quotas: {
      maxStudents: 100,
      maxCourses: 6,
      maxAiPapersPerMonth: 10,
      maxAiAuditsPerMonth: 15,
    },
  },
  founding: {
    label: "Founding Pilot",
    flags: {
      omrScanner: true,
      lmsExport: true,
      bilingualDeepAudit: true,
      adaptivePractice: true,
      leakTracer: true,
      webauthnDeviceLock: true,
      whiteLabel: true,
    },
    quotas: {
      maxStudents: 350,
      maxCourses: 12,
      maxAiPapersPerMonth: 60,
      maxAiAuditsPerMonth: 80,
    },
  },
  basic: {
    label: "Basic Tuition Plan",
    flags: {
      omrScanner: false,
      lmsExport: true,
      bilingualDeepAudit: false,
      adaptivePractice: false,
      leakTracer: false,
      webauthnDeviceLock: false,
      whiteLabel: false,
    },
    quotas: {
      maxStudents: 150,
      maxCourses: 4,
      maxAiPapersPerMonth: 25,
      maxAiAuditsPerMonth: 0,
    },
  },
  pro: {
    label: "Pro Academy Plan",
    flags: {
      omrScanner: true,
      lmsExport: true,
      bilingualDeepAudit: true,
      adaptivePractice: true,
      leakTracer: false,
      webauthnDeviceLock: false,
      whiteLabel: true,
    },
    quotas: {
      maxStudents: 500,
      maxCourses: 15,
      maxAiPapersPerMonth: 100,
      maxAiAuditsPerMonth: 100,
    },
  },
  enterprise: {
    label: "Enterprise Campus",
    flags: {
      omrScanner: true,
      lmsExport: true,
      bilingualDeepAudit: true,
      adaptivePractice: true,
      leakTracer: true,
      webauthnDeviceLock: true,
      whiteLabel: true,
    },
    quotas: {
      maxStudents: 0, // Unlimited
      maxCourses: 0,
      maxAiPapersPerMonth: 500,
      maxAiAuditsPerMonth: 500,
    },
  },
  custom: {
    label: "Custom Entitlement",
    flags: {
      omrScanner: true,
      lmsExport: true,
      bilingualDeepAudit: true,
      adaptivePractice: true,
      leakTracer: true,
      webauthnDeviceLock: true,
      whiteLabel: true,
    },
    quotas: {
      maxStudents: 300,
      maxCourses: 10,
      maxAiPapersPerMonth: 80,
      maxAiAuditsPerMonth: 80,
    },
  },
};

export type QuotaMetric =
  | "aiPapersGenerated"
  | "aiAuditsRun"
  | "omrScansGraded"
  | "maxCourses"
  | "maxStudents";

/** Consistent YYYY-MM period key in IST (UTC+05:30). */
export function getCurrentUsagePeriodKey(now?: Date | null): string {
  const ref = now instanceof Date ? now : new Date();
  const istMs = ref.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(istMs);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function normalizeUsageCounters(
  usage?: Partial<InstituteUsageCounters> | null,
  periodKey = "current"
): InstituteUsageCounters {
  if (!usage || (periodKey !== "current" && usage.periodKey !== periodKey)) {
    return {
      periodKey: periodKey === "current" ? usage?.periodKey || "current" : periodKey,
      aiPapersGenerated: 0,
      aiAuditsRun: 0,
      omrScansGraded: 0,
      activeStudentsCount: usage?.activeStudentsCount || 0,
      updatedAt: usage?.updatedAt,
    };
  }
  return {
    periodKey: usage.periodKey || periodKey,
    aiPapersGenerated: Math.max(0, Number(usage.aiPapersGenerated || 0)),
    aiAuditsRun: Math.max(0, Number(usage.aiAuditsRun || 0)),
    omrScansGraded: Math.max(0, Number(usage.omrScansGraded || 0)),
    activeStudentsCount: Math.max(0, Number(usage.activeStudentsCount || 0)),
    updatedAt: usage.updatedAt,
  };
}

export interface ResolvedEntitlements {
  hasExplicitPlan: boolean;
  planTier: PlanTier;
  featureFlags: InstituteFeatureFlags;
  quotas: InstituteQuotas;
  usage: InstituteUsageCounters;
  readOnlyGrace: boolean;
  suspended: boolean;
  effectiveEndIso: string;
}

/**
 * Backward-compatible entitlement resolver:
 * Legacy institute documents missing `planTier`/`featureFlags`/`quotas`
 * default smoothly to full Founding Pilot access so existing centers never break.
 */
export function resolveInstituteEntitlements(
  institute?: Partial<Institute> | null,
  now?: Date | null
): ResolvedEntitlements {
  const periodKey =
    now instanceof Date
      ? getCurrentUsagePeriodKey(now)
      : institute?.usage?.periodKey || "current";
  const hasExplicitPlan = Boolean(
    institute?.planTier || institute?.featureFlags || institute?.quotas
  );

  const inferredTier: PlanTier =
    institute?.planTier ||
    (institute?.subscription?.plan === "annual"
      ? "enterprise"
      : institute?.subscription?.plan === "monthly"
      ? "pro"
      : "founding");

  // Legacy docs default to pilot/full access flags unless explicitly configured
  const template = hasExplicitPlan
    ? PLAN_TEMPLATES[inferredTier] || PLAN_TEMPLATES.founding
    : PLAN_TEMPLATES.founding;

  const featureFlags: InstituteFeatureFlags = {
    ...template.flags,
    ...(institute?.featureFlags || {}),
  };

  const quotas: InstituteQuotas = {
    ...template.quotas,
    ...(institute?.quotas || {}),
  };

  const usage = normalizeUsageCounters(institute?.usage, periodKey);
  const subStatus = institute?.subscription?.status;
  const effectiveEndIso =
    institute?.trialEndsAt || institute?.subscription?.validUntil || "";
  const endMs = Date.parse(effectiveEndIso);
  const isPastExpiry =
    now instanceof Date && !Number.isNaN(endMs) && endMs < now.getTime();

  const suspended = subStatus === "suspended";
  const readOnlyGrace =
    subStatus === "read_only_grace" ||
    subStatus === "expired" ||
    (hasExplicitPlan && isPastExpiry && subStatus !== "active");

  return {
    hasExplicitPlan,
    planTier: inferredTier,
    featureFlags,
    quotas,
    usage,
    readOnlyGrace,
    suspended,
    effectiveEndIso,
  };
}

export function isInstituteReadOnlyGrace(
  institute?: Partial<Institute> | null,
  now?: Date | null
): boolean {
  const resolved = resolveInstituteEntitlements(institute, now);
  return resolved.readOnlyGrace || resolved.suspended;
}

/**
 * Checks whether an institute has paid/authorized white-label entitlement.
 * Default ON for active pro/enterprise/founding/custom tiers (plus legacy
 * monthly/annual active accounts), and OFF for trial/basic/expired/suspended
 * unless explicitly enabled in Owner Console.
 */
export function hasWhiteLabelEntitlement(
  institute?: Partial<Institute> | null,
  now?: Date | null
): boolean {
  if (!institute) return false;
  const subStatus = institute.subscription?.status;
  if (
    subStatus === "expired" ||
    subStatus === "suspended" ||
    subStatus === "read_only_grace"
  ) {
    return false;
  }

  const ent = resolveInstituteEntitlements(institute, now);
  if (ent.suspended || ent.readOnlyGrace) {
    return false;
  }

  if (institute.featureFlags?.whiteLabel === false) {
    return false;
  }
  if (institute.featureFlags?.whiteLabel === true) {
    return true;
  }

  if (
    institute.planTier &&
    ["pro", "enterprise", "founding", "custom"].includes(institute.planTier)
  ) {
    return true;
  }

  const subPlan = institute.subscription?.plan;
  if ((subPlan === "monthly" || subPlan === "annual") && subStatus === "active") {
    return true;
  }

  return false;
}

/**
 * Returns true only when BOTH the institute's Show My Brand toggle is ON
 * AND the institute holds active paid/authorized white-label access.
 */
export function isWhiteLabelActive(
  institute?: Partial<Institute> | null,
  branding?: Partial<InstituteBranding> | null,
  now?: Date | null
): boolean {
  const showBrand = Boolean(
    branding?.whiteLabelMode ?? institute?.whiteLabelMode
  );
  if (!showBrand) return false;
  return hasWhiteLabelEntitlement(institute, now);
}

export function evaluateFeatureAccess(
  institute: Partial<Institute> | null | undefined,
  flag: FeatureFlagKey,
  now?: Date | null
): {
  allowed: boolean;
  reason?: string;
  errorCode?: "FEATURE_LOCKED" | "READ_ONLY_GRACE" | "SUSPENDED";
  upgradeHint?: string;
} {
  const ent = resolveInstituteEntitlements(institute, now);
  if (ent.suspended) {
    return {
      allowed: false,
      errorCode: "SUSPENDED",
      reason: "Institute account is suspended. Contact ParikshaPro support.",
      upgradeHint: "Contact ParikshaPro support to reactivate your workspace.",
    };
  }
  if (!ent.featureFlags[flag]) {
    const meta = FEATURE_FLAG_META[flag];
    return {
      allowed: false,
      errorCode: "FEATURE_LOCKED",
      reason: `${meta.label} is not enabled on your current ${ent.planTier.toUpperCase()} plan.`,
      upgradeHint: meta.upgradeHint,
    };
  }
  return { allowed: true };
}

export function evaluateQuotaAvailable(
  quotas: InstituteQuotas,
  usage: InstituteUsageCounters,
  metric: QuotaMetric,
  amount = 1,
  currentEntityCount?: number
): { allowed: boolean; used: number; limit: number } {
  let used = 0;
  let limit = 0;

  if (metric === "aiPapersGenerated") {
    used = usage.aiPapersGenerated;
    limit = quotas.maxAiPapersPerMonth;
  } else if (metric === "aiAuditsRun") {
    used = usage.aiAuditsRun;
    limit = quotas.maxAiAuditsPerMonth;
  } else if (metric === "maxCourses") {
    used = currentEntityCount ?? 0;
    limit = quotas.maxCourses;
  } else if (metric === "maxStudents") {
    used = currentEntityCount ?? usage.activeStudentsCount ?? 0;
    limit = quotas.maxStudents;
  } else {
    used = usage.omrScansGraded;
    limit = 0; // OMR count tracked without blocking unless future cap configured
  }

  // 0 or negative limit means Unlimited
  if (!limit || limit <= 0) {
    return { allowed: true, used, limit: 0 };
  }

  return {
    allowed: used + amount <= limit,
    used,
    limit,
  };
}

export function buildOwnerReminderWhatsAppUrl(
  institute: Institute,
  lang: "en" | "ml" = "en"
): string {
  const name = institute.instituteName || "Academy";
  const endStr = new Date(
    institute.trialEndsAt || institute.subscription.validUntil
  ).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const text =
    lang === "ml"
      ? `നമസ്കാരം *${name}* ടീം,\n\nനിങ്ങളുടെ ParikshaPro പ്ലാൻ (${endStr}) അവസാനിക്കാറായിരിക്കുന്നു. തടസ്സമില്ലാതെ AI ചോദ്യപേപ്പറുകളും OMR റാങ്ക് ലിസ്റ്റും തുടരാൻ ദയവായി പുതുക്കുക. സഹായത്തിന് മറുപടി അയക്കൂ.`
      : `Hi *${name}* team,\n\nYour ParikshaPro workspace access is valid until *${endStr}*. Let us know if you would like to extend your pilot or upgrade your plan to keep AI paper generation, OMR scanning, and live mock tests active.`;

  const digits = (institute.phone || "").replace(/\D/g, "");
  const waPhone =
    digits.length === 10
      ? `91${digits}`
      : digits.length >= 11
      ? digits
      : "";
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}
