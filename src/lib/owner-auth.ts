import crypto from "node:crypto";
import { NextRequest } from "next/server";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { getFirestoreDb, stripUndefined, withFirestoreTimeout } from "@/lib/firebase";
import { OwnerAuditLogEntry } from "@/types/schema";

export const OWNER_SESSION_COOKIE = "pp_owner_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_MAX_ATTEMPTS = 5;

export interface OwnerAuthLimitRecord {
  failedCount: number;
  firstFailedAtMs: number;
  lockedUntilMs: number;
  updatedAtIso: string;
}

export interface OwnerSessionClaims {
  role: "super_admin";
  iat: number;
  exp: number;
}

declare global {
  var __parikshaproOwnerEphemeralSecret: string | undefined;
  var __parikshaproOwnerSecretWarned: boolean | undefined;
  var __parikshaproOwnerAuthLimits: Map<string, OwnerAuthLimitRecord> | undefined;
  var __parikshaproOwnerAuditLog: OwnerAuditLogEntry[] | undefined;
}

function getAuthLimitMemMap(): Map<string, OwnerAuthLimitRecord> {
  if (!globalThis.__parikshaproOwnerAuthLimits) {
    globalThis.__parikshaproOwnerAuthLimits = new Map();
  }
  return globalThis.__parikshaproOwnerAuthLimits;
}

function getAuditLogMemList(): OwnerAuditLogEntry[] {
  if (!globalThis.__parikshaproOwnerAuditLog) {
    globalThis.__parikshaproOwnerAuditLog = [];
  }
  return globalThis.__parikshaproOwnerAuditLog;
}

export function getServerAdminPin(): string | null {
  const pin = process.env.ADMIN_PIN?.trim();
  return pin && pin.length > 0 ? pin : null;
}

function getSessionSigningSecret(): string {
  const explicit =
    process.env.OWNER_SESSION_SECRET?.trim() ||
    process.env.ADMIN_SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 16) {
    return explicit;
  }

  // Never hardcode a static secret: generate an ephemeral CSPRNG secret on the server
  if (!globalThis.__parikshaproOwnerEphemeralSecret) {
    globalThis.__parikshaproOwnerEphemeralSecret = crypto
      .randomBytes(32)
      .toString("hex");
    if (!globalThis.__parikshaproOwnerSecretWarned) {
      globalThis.__parikshaproOwnerSecretWarned = true;
      console.warn(
        "[ParikshaPro Security] OWNER_SESSION_SECRET env var is not set; using an ephemeral per-instance server signing secret. Set OWNER_SESSION_SECRET in deployment environment variables for persistent sessions across cold starts."
      );
    }
  }
  return globalThis.__parikshaproOwnerEphemeralSecret;
}

/**
 * Constant-time PIN verification: hashes both inputs to fixed 32-byte SHA-256 buffers
 * before `crypto.timingSafeEqual`, preventing length-based timing side channels.
 */
export function timingSafePinMatch(
  inputPin: string,
  expectedPin: string
): boolean {
  const hashA = crypto
    .createHash("sha256")
    .update(String(inputPin || ""), "utf8")
    .digest();
  const hashB = crypto
    .createHash("sha256")
    .update(String(expectedPin || ""), "utf8")
    .digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function signOwnerSessionToken(nowSecOverride?: number): string {
  const nowSec = nowSecOverride ?? Math.floor(Date.now() / 1000);
  const payload: OwnerSessionClaims = {
    role: "super_admin",
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSessionSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyOwnerSessionToken(
  token?: string | null,
  nowSecOverride?: number
): boolean {
  const adminPin = getServerAdminPin();
  if (!adminPin || !token || typeof token !== "string") return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSigningSecret())
    .update(encoded)
    .digest();

  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(providedSig, "base64url");
  } catch {
    return false;
  }

  if (
    actualSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(actualSig, expectedSig)
  ) {
    return false;
  }

  try {
    const raw = Buffer.from(encoded, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as { role?: string; exp?: number };
    const nowSec = nowSecOverride ?? Math.floor(Date.now() / 1000);
    return (
      (parsed.role === "super_admin" || parsed.role === "owner") &&
      typeof parsed.exp === "number" &&
      parsed.exp > nowSec
    );
  } catch {
    return false;
  }
}

export function verifyOwnerSession(request: NextRequest): {
  authenticated: boolean;
} {
  const token = request.cookies.get(OWNER_SESSION_COOKIE)?.value;
  return { authenticated: verifyOwnerSessionToken(token) };
}

export function hashClientLimitKey(request?: NextRequest): string {
  const forwarded = request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request?.headers.get("x-real-ip")?.trim();
  const rawIdentifier = forwarded || realIp || "global_owner_bucket";
  return crypto
    .createHash("sha256")
    .update(`owner-auth-limit-v1::${rawIdentifier}`)
    .digest("hex")
    .slice(0, 32);
}

async function readAuthLimitRecord(
  clientKey: string
): Promise<OwnerAuthLimitRecord | null> {
  const mem = getAuthLimitMemMap().get(clientKey);
  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await withFirestoreTimeout(
        getDoc(doc(db, "ownerAuthLimits", clientKey)),
        3500,
        "Read owner auth limit"
      );
      if (snap.exists()) {
        const data = snap.data() as OwnerAuthLimitRecord;
        getAuthLimitMemMap().set(clientKey, data);
        return data;
      }
    } catch {
      // Fail safe to in-memory record without leaking error details
    }
  }
  return mem || null;
}

async function writeAuthLimitRecord(
  clientKey: string,
  record: OwnerAuthLimitRecord
): Promise<void> {
  getAuthLimitMemMap().set(clientKey, record);
  const db = getFirestoreDb();
  if (db) {
    try {
      await withFirestoreTimeout(
        setDoc(doc(db, "ownerAuthLimits", clientKey), {
          ...record,
          serverUpdatedAt: serverTimestamp(),
        }),
        3500,
        "Write owner auth limit"
      );
    } catch {
      // Fail safe without throwing stack traces
    }
  }
}

export async function checkOwnerLoginRateLimit(
  clientKey: string,
  nowMs = Date.now()
): Promise<{
  allowed: boolean;
  retryAfterSeconds: number;
  failedCount: number;
}> {
  const rec = await readAuthLimitRecord(clientKey);
  if (!rec) {
    return { allowed: true, retryAfterSeconds: 0, failedCount: 0 };
  }

  if (rec.lockedUntilMs > nowMs) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((rec.lockedUntilMs - nowMs) / 1000)
      ),
      failedCount: rec.failedCount,
    };
  }

  // Expired window resets automatically
  if (nowMs - rec.firstFailedAtMs > LOCKOUT_WINDOW_MS) {
    return { allowed: true, retryAfterSeconds: 0, failedCount: 0 };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    failedCount: rec.failedCount,
  };
}

export async function recordOwnerLoginFailure(
  clientKey: string,
  nowMs = Date.now()
): Promise<{
  locked: boolean;
  retryAfterSeconds: number;
  attemptsRemaining: number;
}> {
  const existing = await readAuthLimitRecord(clientKey);
  const windowActive =
    existing && nowMs - existing.firstFailedAtMs <= LOCKOUT_WINDOW_MS;

  const failedCount = windowActive ? existing.failedCount + 1 : 1;
  const firstFailedAtMs = windowActive ? existing.firstFailedAtMs : nowMs;
  const locked = failedCount >= LOCKOUT_MAX_ATTEMPTS;
  const lockedUntilMs = locked ? nowMs + LOCKOUT_WINDOW_MS : 0;

  const nextRec: OwnerAuthLimitRecord = {
    failedCount,
    firstFailedAtMs,
    lockedUntilMs,
    updatedAtIso: new Date(nowMs).toISOString(),
  };

  await writeAuthLimitRecord(clientKey, nextRec);

  return {
    locked,
    retryAfterSeconds: locked ? Math.ceil(LOCKOUT_WINDOW_MS / 1000) : 0,
    attemptsRemaining: Math.max(0, LOCKOUT_MAX_ATTEMPTS - failedCount),
  };
}

export async function resetOwnerLoginFailures(clientKey: string): Promise<void> {
  const resetRec: OwnerAuthLimitRecord = {
    failedCount: 0,
    firstFailedAtMs: 0,
    lockedUntilMs: 0,
    updatedAtIso: new Date().toISOString(),
  };
  await writeAuthLimitRecord(clientKey, resetRec);
}

export async function recordOwnerAuditLog(params: {
  action: string;
  instituteId?: string;
  instituteName?: string;
  detail: string;
}): Promise<OwnerAuditLogEntry> {
  const entry: OwnerAuditLogEntry = {
    id: `audit_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    action: params.action,
    instituteId: params.instituteId,
    instituteName: params.instituteName,
    detail: params.detail,
    actor: "super_admin",
    createdAt: new Date().toISOString(),
  };

  const mem = getAuditLogMemList();
  mem.unshift(entry);
  if (mem.length > 200) mem.length = 200;

  const db = getFirestoreDb();
  if (db) {
    try {
      await withFirestoreTimeout(
        setDoc(
          doc(db, "ownerAuditLog", entry.id),
          stripUndefined({ ...entry, serverCreatedAt: serverTimestamp() })
        ),
        3500,
        "Record owner audit log"
      );
    } catch {
      // Non-blocking audit persistence
    }
  }

  return entry;
}

export async function fetchRecentOwnerAuditLogs(
  maxEntries = 40
): Promise<OwnerAuditLogEntry[]> {
  const byId = new Map<string, OwnerAuditLogEntry>();
  for (const item of getAuditLogMemList()) {
    byId.set(item.id, item);
  }

  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await withFirestoreTimeout(
        getDocs(
          query(
            collection(db, "ownerAuditLog"),
            orderBy("createdAt", "desc"),
            limit(maxEntries)
          )
        ),
        4000,
        "Load owner audit logs"
      );
      snap.forEach((d) => {
        const data = d.data() as OwnerAuditLogEntry;
        byId.set(d.id, { ...data, id: d.id });
      });
    } catch {
      // Memory fallback
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, maxEntries);
}
