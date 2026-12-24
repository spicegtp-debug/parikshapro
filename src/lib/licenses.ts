import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
} from "firebase/firestore";
import {
  getErrorMessage,
  getFirestoreDb,
  stripUndefined,
  withFirestoreTimeout,
} from "@/lib/firebase";
import {
  fetchAllInstitutes,
  upsertInstitute,
  upsertInstituteWithResult,
} from "@/lib/firestore-service";
import { toInstituteTitleCase } from "@/lib/format";
import { DEFAULT_INSTITUTE } from "@/lib/sample-data";
import {
  getActiveInstitute,
  getAllInstitutesLocal,
  getBranding,
  markWorkspaceActivated,
  saveBranding,
  setActiveInstituteId,
} from "@/lib/storage";
import {
  ensureTrialRecord,
  getDeviceFingerprint,
  TRIAL_DURATION_HOURS,
} from "@/lib/trial";
import {
  Institute,
  LicenseRecord,
  SubscriptionPlan,
  SubscriptionStatus,
} from "@/types/schema";

const LICENSES_STORAGE_KEY = "parikshapro_licenses_v1";
const LICENSES_UPDATED_EVENT = "parikshapro-licenses-updated";
const TRIAL_UPDATED_EVENT = "parikshapro-trial-updated";

const KEY_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function normalizeKey(raw: string): string {
  return raw.trim().toUpperCase();
}

function normalizeEmail(raw?: string): string {
  return (raw || "").trim().toLowerCase();
}

export function generateLicenseKeyString(year?: number): string {
  const y = year ?? new Date().getFullYear();
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(Math.random() * KEY_CHARS.length);
    suffix += KEY_CHARS[idx];
  }
  return `PP-${y}-${suffix}`;
}

export function buildLicenseWhatsAppInvite(license: LicenseRecord): string {
  const instName = toInstituteTitleCase(license.instituteName);
  const planLabel =
    license.plan === "annual"
      ? "Annual Pro Plan (₹12,000 / year)"
      : license.plan === "monthly"
      ? "Monthly Pro Plan (₹1,500 / month)"
      : "3-Day Free Trial";
  const validStr = new Date(license.validUntil).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://parikshapro.in";

  return [
    `*ParikshaPro — Academy License Activation*`,
    "",
    `Institute: *${instName}*`,
    `Plan: *${planLabel}*`,
    `License Key: \`${license.licenseKey}\``,
    `Valid Until: *${validStr}*`,
    "",
    `Activate your workspace here:`,
    `${origin}/register?tab=activate&key=${encodeURIComponent(license.licenseKey)}`,
    "",
    `Registered Email: ${license.ownerEmail || "Use your academy email"}`,
    `_Powered by ParikshaPro_`,
  ].join("\n");
}

export function buildLicenseWhatsAppUrl(license: LicenseRecord): string {
  const text = buildLicenseWhatsAppInvite(license);
  const digits = (license.phone || "").replace(/\D/g, "");
  const waPhone =
    digits.length === 10
      ? `91${digits}`
      : digits.length >= 11
      ? digits
      : "";
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}

function readLocalLicenses(): LicenseRecord[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(LICENSES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LicenseRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalLicenses(list: LicenseRecord[]): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(LICENSES_STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent(LICENSES_UPDATED_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function upsertLocalLicense(record: LicenseRecord): void {
  const list = readLocalLicenses();
  const norm = normalizeKey(record.licenseKey);
  const idx = list.findIndex((item) => normalizeKey(item.licenseKey) === norm);
  if (idx >= 0) {
    list[idx] = record;
  } else {
    list.unshift(record);
  }
  writeLocalLicenses(list);
}

async function persistLicenseRecord(
  record: LicenseRecord
): Promise<{ ok: boolean; error?: string }> {
  upsertLocalLicense(record);
  const db = getFirestoreDb();
  if (!db) return { ok: false };

  try {
    await withFirestoreTimeout(
      setDoc(
        doc(db, "licenses", normalizeKey(record.licenseKey)),
        stripUndefined(record),
        { merge: true }
      ),
      5000,
      "Save license key"
    );
    return { ok: true };
  } catch (err) {
    // Keep local license record even if Firestore fails or times out
    return { ok: false, error: getErrorMessage(err) };
  }
}

export async function fetchAllLicenses(): Promise<LicenseRecord[]> {
  const local = readLocalLicenses();
  const db = getFirestoreDb();
  if (!db) return local;

  try {
    const snap = await withFirestoreTimeout(
      getDocs(collection(db, "licenses")),
      5000,
      "Fetch licenses"
    );
    if (snap.empty) return local;

    const map = new Map<string, LicenseRecord>();
    for (const l of local) {
      map.set(normalizeKey(l.licenseKey), l);
    }
    snap.forEach((d) => {
      const data = d.data() as Partial<LicenseRecord>;
      if (!data.licenseKey) return;
      const rec: LicenseRecord = {
        licenseKey: normalizeKey(data.licenseKey),
        instituteId: data.instituteId,
        instituteName: String(data.instituteName || "Coaching Center"),
        ownerEmail: String(data.ownerEmail || ""),
        phone: String(data.phone || ""),
        plan: (data.plan as SubscriptionPlan) || "trial",
        status: (data.status as SubscriptionStatus) || "active",
        createdAt: String(data.createdAt || new Date().toISOString()),
        validUntil: String(data.validUntil || new Date().toISOString()),
        boundDeviceId: String(data.boundDeviceId || ""),
        activatedAt: data.activatedAt,
      };
      map.set(rec.licenseKey, rec);
    });

    const merged = Array.from(map.values()).sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    writeLocalLicenses(merged);
    return merged;
  } catch {
    return local;
  }
}

async function findLicenseRecord(key: string): Promise<LicenseRecord | null> {
  const norm = normalizeKey(key);
  if (!norm) return null;

  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await withFirestoreTimeout(
        getDoc(doc(db, "licenses", norm)),
        5000,
        "Lookup license key"
      );
      if (snap.exists()) {
        const data = snap.data() as LicenseRecord;
        upsertLocalLicense(data);
        return data;
      }
    } catch {
      // Fallback to localStorage
    }
  }

  const local = readLocalLicenses();
  return local.find((l) => normalizeKey(l.licenseKey) === norm) || null;
}

export async function createLicenseRecord({
  instituteName,
  ownerEmail,
  phone,
  plan,
}: {
  instituteName: string;
  ownerEmail: string;
  phone: string;
  plan: SubscriptionPlan;
}): Promise<{ license: LicenseRecord; institute: Institute; cloudError?: string }> {
  const existing = readLocalLicenses();
  let key = generateLicenseKeyString();
  while (existing.some((item) => item.licenseKey === key)) {
    key = generateLicenseKeyString();
  }

  const cleanName = toInstituteTitleCase(instituteName.trim() || "New Academy");
  const cleanEmail = normalizeEmail(ownerEmail);
  const cleanPhone = phone.trim();
  const nowIso = new Date().toISOString();
  const days = plan === "annual" ? 365 : plan === "monthly" ? 30 : 3;
  const validUntil = new Date(
    Date.now() + days * 24 * 60 * 60 * 1000
  ).toISOString();
  const maxStudents = plan === "annual" ? 500 : 250;

  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 22);
  const instId = `inst-${slug || "center"}-${Date.now().toString(36).slice(-4)}`;

  const institute: Institute = {
    id: instId,
    instituteName: cleanName,
    subtitle: "Coaching & Tuition Division",
    phone: cleanPhone,
    email: cleanEmail,
    examTitle: `${cleanName} Mock Test`,
    durationMinutes: 30,
    maxMarks: 100,
    logoBase64: "",
    whiteLabelMode: true,
    subscription: {
      plan,
      status: "active",
      validUntil,
      maxStudentsPerExam: maxStudents,
      ...(plan === "trial" ? { trialStartedAt: nowIso } : {}),
      trialPapersUsed: 0,
      licenseKey: key,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const license: LicenseRecord = {
    licenseKey: key,
    instituteId: instId,
    instituteName: cleanName,
    ownerEmail: cleanEmail,
    phone: cleanPhone,
    plan,
    status: "active",
    createdAt: nowIso,
    validUntil,
    boundDeviceId: "",
  };

  const [instRes, licRes] = await Promise.all([
    upsertInstituteWithResult(institute),
    persistLicenseRecord(license),
  ]);
  const errors = [instRes.error, licRes.error].filter(Boolean) as string[];
  return {
    license,
    institute,
    ...(errors.length > 0 ? { cloudError: errors[0] } : {}),
  };
}

export async function syncLicenseFromInstituteAction(
  inst: Institute,
  options?: { upgradePaidPlan?: SubscriptionPlan }
): Promise<LicenseRecord | null> {
  const existingList = await fetchAllLicenses();
  const match = existingList.find(
    (l) =>
      (inst.subscription.licenseKey &&
        normalizeKey(l.licenseKey) ===
          normalizeKey(inst.subscription.licenseKey)) ||
      l.instituteId === inst.id ||
      (inst.email &&
        l.ownerEmail &&
        normalizeEmail(l.ownerEmail) === normalizeEmail(inst.email))
  );

  if (!match) return null;

  const updated: LicenseRecord = {
    ...match,
    plan: options?.upgradePaidPlan || inst.subscription.plan,
    status: inst.subscription.status,
    validUntil: inst.subscription.validUntil,
  };
  await persistLicenseRecord(updated);
  return updated;
}

export async function activateLicenseKey({
  licenseKey,
  email,
  instituteName,
  phone,
  enabledExamIds,
}: {
  licenseKey: string;
  email: string;
  instituteName?: string;
  phone?: string;
  enabledExamIds?: string[];
}): Promise<{
  ok: boolean;
  message: string;
  license?: LicenseRecord;
  institute?: Institute;
}> {
  const normKey = normalizeKey(licenseKey);
  const normEmail = normalizeEmail(email);

  if (!/^PP-\d{4}-[A-Z0-9]{4}$/.test(normKey)) {
    return {
      ok: false,
      message:
        "Invalid license key format. Expected PP-YYYY-XXXX (e.g., PP-2026-84K9).",
    };
  }
  if (!normEmail || !normEmail.includes("@")) {
    return {
      ok: false,
      message: "Please enter a valid registered email address.",
    };
  }

  const record = await findLicenseRecord(normKey);
  if (!record) {
    return {
      ok: false,
      message: `License key "${normKey}" was not found. Please verify with ParikshaPro Admin.`,
    };
  }

  if (record.status === "suspended") {
    return {
      ok: false,
      message: "This license key is suspended. Please contact ParikshaPro support.",
    };
  }

  const validMs = new Date(record.validUntil).getTime();
  if (record.status === "expired" || (!Number.isNaN(validMs) && validMs < Date.now())) {
    return {
      ok: false,
      message: `License key expired on ${new Date(
        record.validUntil
      ).toLocaleDateString()}. Please renew to unlock.`,
    };
  }

  const fp = getDeviceFingerprint();

  // Enforce email binding if the key was issued to a specific email
  if (record.ownerEmail && normalizeEmail(record.ownerEmail) !== normEmail) {
    return {
      ok: false,
      message: `This license key is registered to "${record.ownerEmail}" and cannot be activated with "${normEmail}".`,
    };
  }

  // Enforce device binding once claimed
  if (record.boundDeviceId && record.boundDeviceId !== fp) {
    return {
      ok: false,
      message:
        "This license key is already bound to another device/institute and cannot be reused.",
    };
  }

  const nowIso = new Date().toISOString();
  const updatedLicense: LicenseRecord = {
    ...record,
    ownerEmail: record.ownerEmail || normEmail,
    boundDeviceId: record.boundDeviceId || fp,
    activatedAt: record.activatedAt || nowIso,
  };
  await persistLicenseRecord(updatedLicense);

  const allInsts = await fetchAllInstitutes();
  const existingInst =
    allInsts.find((i) => i.id === record.instituteId) ||
    allInsts.find(
      (i) => normalizeEmail(i.email) === normalizeEmail(updatedLicense.ownerEmail)
    ) ||
    getActiveInstitute();

  const resolvedName = toInstituteTitleCase(
    instituteName?.trim() ||
      updatedLicense.instituteName ||
      existingInst.instituteName
  );
  const resolvedPhone =
    phone?.trim() || updatedLicense.phone || existingInst.phone || "";
  const instId = record.instituteId || existingInst.id;

  const updatedInst: Institute = {
    ...DEFAULT_INSTITUTE,
    ...existingInst,
    id: instId,
    instituteName: resolvedName,
    email: updatedLicense.ownerEmail,
    phone: resolvedPhone,
    ...(enabledExamIds && enabledExamIds.length > 0
      ? { enabledExamIds, courseOnboardingDismissed: true }
      : {}),
    subscription: {
      ...existingInst.subscription,
      plan: updatedLicense.plan,
      status: "active",
      validUntil: updatedLicense.validUntil,
      maxStudentsPerExam: updatedLicense.plan === "annual" ? 500 : 250,
      deviceFingerprint: fp,
      licenseKey: updatedLicense.licenseKey,
    },
    updatedAt: nowIso,
  };

  await upsertInstitute(updatedInst);
  setActiveInstituteId(updatedInst.id);
  markWorkspaceActivated();

  const currentBrand = getBranding();
  saveBranding({
    ...currentBrand,
    instituteName: updatedInst.instituteName,
    phone: updatedInst.phone,
    email: updatedInst.email,
  });

  if (isBrowser()) {
    window.dispatchEvent(new CustomEvent(TRIAL_UPDATED_EVENT));
  }

  return {
    ok: true,
    message: `License ${updatedLicense.licenseKey} activated (${updatedLicense.plan.toUpperCase()} plan)!`,
    license: updatedLicense,
    institute: updatedInst,
  };
}

export async function registerFreeTrialInstitute({
  instituteName,
  email,
  phone,
  enabledExamIds,
}: {
  instituteName: string;
  email: string;
  phone: string;
  enabledExamIds?: string[];
}): Promise<{
  ok: boolean;
  message: string;
  institute?: Institute;
}> {
  const cleanName = toInstituteTitleCase(instituteName.trim());
  const normEmail = normalizeEmail(email);
  const cleanPhone = phone.trim();

  if (!cleanName) {
    return { ok: false, message: "Please enter your Institute Name." };
  }
  if (!normEmail || !normEmail.includes("@")) {
    return { ok: false, message: "Please enter a valid Institute Email." };
  }
  if (cleanPhone.replace(/\D/g, "").length < 8) {
    return { ok: false, message: "Please enter a valid Contact Phone Number." };
  }

  const fp = getDeviceFingerprint();
  const localInsts = getAllInstitutesLocal();
  const existingEmailInst = localInsts.find(
    (i) => normalizeEmail(i.email) === normEmail
  );

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const trialRecord = ensureTrialRecord(normEmail, nowIso, 0);

  const startMs = new Date(trialRecord.trialStartedAt).getTime();
  const elapsedHours = (nowMs - startMs) / 3600000;
  if (elapsedHours >= TRIAL_DURATION_HOURS || trialRecord.papersUsed >= 5) {
    return {
      ok: false,
      message:
        "A 3-day free trial has already been used on this email or device. Please activate a paid License Key to continue.",
    };
  }

  const validUntil = new Date(
    startMs + TRIAL_DURATION_HOURS * 3600000
  ).toISOString();

  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 22);
  const instId =
    existingEmailInst?.id ||
    `inst-${slug || "trial"}-${nowMs.toString(36).slice(-4)}`;

  const inst: Institute = {
    ...DEFAULT_INSTITUTE,
    ...(existingEmailInst || {}),
    id: instId,
    instituteName: cleanName,
    subtitle: existingEmailInst?.subtitle || "Kerala Coaching Center",
    phone: cleanPhone,
    email: normEmail,
    examTitle: `${cleanName} Mock Test`,
    whiteLabelMode: true,
    ...(enabledExamIds && enabledExamIds.length > 0
      ? { enabledExamIds, courseOnboardingDismissed: true }
      : {}),
    subscription: {
      plan: "trial",
      status: "active",
      validUntil,
      maxStudentsPerExam: 250,
      trialStartedAt: trialRecord.trialStartedAt,
      trialPapersUsed: trialRecord.papersUsed,
      deviceFingerprint: fp,
    },
    createdAt: existingEmailInst?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  await upsertInstitute(inst);
  setActiveInstituteId(inst.id);
  markWorkspaceActivated();

  const currentBrand = getBranding();
  saveBranding({
    ...currentBrand,
    instituteName: inst.instituteName,
    subtitle: inst.subtitle,
    phone: inst.phone,
    email: inst.email,
    examTitle: inst.examTitle,
  });

  if (isBrowser()) {
    window.dispatchEvent(new CustomEvent(TRIAL_UPDATED_EVENT));
  }

  return {
    ok: true,
    message: `3-Day Free Trial activated for ${inst.instituteName}!`,
    institute: inst,
  };
}
