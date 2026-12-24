import {
  ExamDeliveryMode,
  ExamIntegrityConfig,
  ExamPassage,
  ExamPresetSection,
  ExamTimerMode,
  InstituteBranding,
  IntegrityViolationEvent,
  PublicQuizQuestion,
  QuestionTelemetryItem,
} from "@/types/schema";
import { StudentAnswerValue } from "@/lib/scoring-engine";

const DB_NAME = "parikshapro_offline_vault_v1";
const DB_VERSION = 1;
const STORE_CACHED_EXAMS = "cachedExams";
const STORE_ACTIVE_ATTEMPTS = "activeAttempts";
const STORE_PENDING_SUBMISSIONS = "pendingSubmissions";
const STORE_META = "meta";

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is not available.");
  }
  return subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(u8.byteLength);
  copy.set(u8);
  return copy.buffer;
}

export interface EncryptedBlobPayload {
  alg: "AES-GCM";
  ivB64: string;
  ciphertextB64: string;
}

/**
 * Derives a non-exportable 256-bit AES-GCM key from a server-issued session/pack secret
 * using SHA-256 domain separation (no static client secret hardcoded).
 */
export async function deriveAesGcmKeyFromSecret(
  secret: string,
  saltContext = "parikshapro-vault-aes-v1"
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const enc = new TextEncoder();
  const digest = await subtle.digest(
    "SHA-256",
    toArrayBuffer(enc.encode(`${saltContext}::${secret}`))
  );
  return subtle.importKey(
    "raw",
    digest,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptJsonAesGcm<T>(
  data: T,
  secret: string,
  saltContext?: string
): Promise<EncryptedBlobPayload> {
  const subtle = getSubtle();
  const key = await deriveAesGcmKeyFromSecret(secret, saltContext);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const cipherBuf = await subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plaintext)
  );
  return {
    alg: "AES-GCM",
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptJsonAesGcm<T>(
  encrypted: EncryptedBlobPayload,
  secret: string,
  saltContext?: string
): Promise<T> {
  const subtle = getSubtle();
  const key = await deriveAesGcmKeyFromSecret(secret, saltContext);
  const iv = base64ToBytes(encrypted.ivB64);
  const cipherBytes = base64ToBytes(encrypted.ciphertextB64);
  const plainBuf = await subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(cipherBytes)
  );
  const json = new TextDecoder().decode(plainBuf);
  return JSON.parse(json) as T;
}

export async function computeHmacSha256Hex(
  secret: string,
  message: string
): Promise<string> {
  const subtle = getSubtle();
  const enc = new TextEncoder();
  const key = await subtle.importKey(
    "raw",
    toArrayBuffer(enc.encode(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await subtle.sign(
    "HMAC",
    key,
    toArrayBuffer(enc.encode(message))
  );
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyHmacSha256Hex(
  secret: string,
  message: string,
  expectedHex: string
): Promise<boolean> {
  const actual = await computeHmacSha256Hex(secret, message);
  if (actual.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

export interface IntegrityChainStep {
  seq: number;
  tsMs: number;
  deltaMs: number;
  qId: string;
  answerDigest: string;
  prevHash: string;
  currHash: string;
}

function canonicalChainPayload(step: Omit<IntegrityChainStep, "currHash">): string {
  return `${step.seq}|${step.tsMs}|${step.deltaMs}|${step.qId}|${step.answerDigest}|${step.prevHash}`;
}

async function digestAnswerValue(val: StudentAnswerValue): Promise<string> {
  const subtle = getSubtle();
  const serialized =
    val === undefined || val === null ? "__SKIPPED__" : JSON.stringify(val);
  const buf = await subtle.digest(
    "SHA-256",
    toArrayBuffer(new TextEncoder().encode(serialized))
  );
  return Array.from(new Uint8Array(buf).slice(0, 8))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Appends a tamper-evident HMAC-SHA256 step onto the attempt's monotonic answer log.
 */
export async function appendIntegrityChainStep(
  chain: IntegrityChainStep[],
  secret: string,
  qId: string,
  answer: StudentAnswerValue,
  nowMs = Date.now()
): Promise<IntegrityChainStep[]> {
  const prev = chain[chain.length - 1];
  const seq = prev ? prev.seq + 1 : 1;
  const deltaMs = prev ? Math.max(0, nowMs - prev.tsMs) : 0;
  const prevHash = prev ? prev.currHash : "GENESIS";
  const answerDigest = await digestAnswerValue(answer);
  const body = { seq, tsMs: nowMs, deltaMs, qId, answerDigest, prevHash };
  const currHash = await computeHmacSha256Hex(
    secret,
    canonicalChainPayload(body)
  );
  return [...chain, { ...body, currHash }];
}

/**
 * Recomputes every link of an attempt integrity chain to detect mutated answers,
 * altered timestamps, out-of-order sequences, or inserted/removed steps.
 */
export async function verifyIntegrityChain(
  chain: IntegrityChainStep[],
  secret: string
): Promise<{ valid: boolean; reason?: string; brokenAtSeq?: number }> {
  if (!Array.isArray(chain)) {
    return { valid: false, reason: "Integrity chain missing or non-array." };
  }
  let expectedPrev = "GENESIS";
  let lastTs = -1;

  for (let i = 0; i < chain.length; i++) {
    const step = chain[i];
    if (!step || step.seq !== i + 1) {
      return {
        valid: false,
        reason: `Non-monotonic sequence at index ${i}.`,
        brokenAtSeq: step?.seq ?? i + 1,
      };
    }
    if (step.prevHash !== expectedPrev) {
      return {
        valid: false,
        reason: `Broken chain link at seq ${step.seq}.`,
        brokenAtSeq: step.seq,
      };
    }
    if (lastTs >= 0) {
      if (step.tsMs < lastTs) {
        return {
          valid: false,
          reason: `Backwards clock mutation at seq ${step.seq}.`,
          brokenAtSeq: step.seq,
        };
      }
      if (step.deltaMs !== Math.max(0, step.tsMs - lastTs)) {
        return {
          valid: false,
          reason: `Timestamp delta mismatch at seq ${step.seq}.`,
          brokenAtSeq: step.seq,
        };
      }
    }
    const ok = await verifyHmacSha256Hex(
      secret,
      canonicalChainPayload({
        seq: step.seq,
        tsMs: step.tsMs,
        deltaMs: step.deltaMs,
        qId: step.qId,
        answerDigest: step.answerDigest,
        prevHash: step.prevHash,
      }),
      step.currHash
    );
    if (!ok) {
      return {
        valid: false,
        reason: `Invalid HMAC signature at seq ${step.seq}.`,
        brokenAtSeq: step.seq,
      };
    }
    expectedPrev = step.currHash;
    lastTs = step.tsMs;
  }

  return { valid: true };
}

// ---------- IndexedDB Exam Vault & Sync Queue ----------

export interface CachedOfflineExamPayload {
  paperId: string;
  instituteId: string;
  title: string;
  examTitle: string;
  durationMinutes: number;
  maxMarks: number;
  language: string;
  pattern: string;
  courseId?: string;
  courseName?: string;
  deliveryMode?: ExamDeliveryMode;
  timerMode?: ExamTimerMode;
  sections?: ExamPresetSection[];
  passages?: Record<string, ExamPassage>;
  virtualCalculator?: boolean;
  conditionalBonusUnlock?: { baseCount: number; bonusCount: number };
  positiveMark: number;
  negativeMark: number;
  integrityConfig: ExamIntegrityConfig;
  branding: InstituteBranding;
  publicQuestions: PublicQuizQuestion[]; // Strictly ZERO answer keys / explanations
}

export interface CachedOfflineExamRecord {
  paperId: string;
  title: string;
  questionCount: number;
  durationMinutes: number;
  downloadedAt: string;
  packEnvelope: string;
  vaultSecret: string;
  encrypted: EncryptedBlobPayload;
}

export interface OfflineAttemptState {
  attemptId: string;
  paperId: string;
  studentName: string;
  registerNumber: string;
  phone: string;
  startedAtMs: number;
  expiresAtMs: number;
  vaultSecret: string;
  packEnvelope: string;
  encryptedAnswers: EncryptedBlobPayload;
  integrityChain: IntegrityChainStep[];
  updatedAt: string;
}

export interface PendingOfflineSubmission {
  attemptId: string;
  paperId: string;
  studentName: string;
  registerNumber: string;
  phone: string;
  packEnvelope: string;
  vaultSecret: string;
  encryptedPayload: EncryptedBlobPayload;
  integrityChain: IntegrityChainStep[];
  queuedAt: string;
  retryCount: number;
  lastError?: string;
}

export interface PendingSubmissionPlainPayload {
  paperId: string;
  attemptId: string;
  studentName: string;
  registerNumber: string;
  phone: string;
  answers: Record<string, StudentAnswerValue>;
  questionTelemetry: QuestionTelemetryItem[];
  violations: IntegrityViolationEvent[];
  markedForReviewIds: string[];
  clientTimeTakenSeconds: number;
  startedAtIso: string;
  submittedAtIso: string;
}

export function isOfflineVaultSupported(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "indexedDB" in window &&
    Boolean(window.indexedDB) &&
    Boolean(globalThis.crypto?.subtle)
  );
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isOfflineVaultSupported()) {
      reject(new Error("IndexedDB or Web Crypto is unavailable in this browser mode."));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CACHED_EXAMS)) {
        db.createObjectStore(STORE_CACHED_EXAMS, { keyPath: "paperId" });
      }
      if (!db.objectStoreNames.contains(STORE_ACTIVE_ATTEMPTS)) {
        db.createObjectStore(STORE_ACTIVE_ATTEMPTS, { keyPath: "attemptId" });
      }
      if (!db.objectStoreNames.contains(STORE_PENDING_SUBMISSIONS)) {
        db.createObjectStore(STORE_PENDING_SUBMISSIONS, { keyPath: "attemptId" });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error("Failed to open IndexedDB offline vault."));
  });
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB put failed"));
    });
  } finally {
    db.close();
  }
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openVaultDb();
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) || null);
      req.onerror = () => reject(req.error || new Error("IndexedDB get failed"));
    });
  } finally {
    db.close();
  }
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB delete failed"));
    });
  } finally {
    db.close();
  }
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openVaultDb();
  try {
    return await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
      req.onerror = () => reject(req.error || new Error("IndexedDB getAll failed"));
    });
  } finally {
    db.close();
  }
}

export async function saveCachedOfflineExam(
  payload: CachedOfflineExamPayload,
  vaultSecret: string,
  packEnvelope: string
): Promise<CachedOfflineExamRecord> {
  const encrypted = await encryptJsonAesGcm(
    payload,
    vaultSecret,
    `exam:${payload.paperId}`
  );
  const record: CachedOfflineExamRecord = {
    paperId: payload.paperId,
    title: payload.title,
    questionCount: payload.publicQuestions.length,
    durationMinutes: payload.durationMinutes,
    downloadedAt: new Date().toISOString(),
    packEnvelope,
    vaultSecret,
    encrypted,
  };
  await idbPut(STORE_CACHED_EXAMS, record);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("parikshapro-offline-vault-updated"));
  }
  return record;
}

export async function loadCachedOfflineExam(paperId: string): Promise<{
  record: CachedOfflineExamRecord;
  payload: CachedOfflineExamPayload;
} | null> {
  if (!isOfflineVaultSupported()) return null;
  const record = await idbGet<CachedOfflineExamRecord>(
    STORE_CACHED_EXAMS,
    paperId
  );
  if (!record) return null;
  const payload = await decryptJsonAesGcm<CachedOfflineExamPayload>(
    record.encrypted,
    record.vaultSecret,
    `exam:${record.paperId}`
  );
  return { record, payload };
}

export async function listCachedOfflineExams(): Promise<
  Array<{
    paperId: string;
    title: string;
    questionCount: number;
    durationMinutes: number;
    downloadedAt: string;
  }>
> {
  if (!isOfflineVaultSupported()) return [];
  try {
    const records = await idbGetAll<CachedOfflineExamRecord>(STORE_CACHED_EXAMS);
    return records.map((r) => ({
      paperId: r.paperId,
      title: r.title,
      questionCount: r.questionCount,
      durationMinutes: r.durationMinutes,
      downloadedAt: r.downloadedAt,
    }));
  } catch {
    return [];
  }
}

export async function removeCachedOfflineExam(paperId: string): Promise<void> {
  if (!isOfflineVaultSupported()) return;
  await idbDelete(STORE_CACHED_EXAMS, paperId);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("parikshapro-offline-vault-updated"));
  }
}

export async function saveActiveAttemptEncrypted(params: {
  attemptId: string;
  paperId: string;
  studentName: string;
  registerNumber: string;
  phone: string;
  startedAtMs: number;
  expiresAtMs: number;
  vaultSecret: string;
  packEnvelope: string;
  answers: Record<string, StudentAnswerValue>;
  integrityChain: IntegrityChainStep[];
}): Promise<void> {
  if (!isOfflineVaultSupported()) return;
  const encryptedAnswers = await encryptJsonAesGcm(
    params.answers,
    params.vaultSecret,
    `attempt:${params.attemptId}`
  );
  const rec: OfflineAttemptState = {
    attemptId: params.attemptId,
    paperId: params.paperId,
    studentName: params.studentName,
    registerNumber: params.registerNumber,
    phone: params.phone,
    startedAtMs: params.startedAtMs,
    expiresAtMs: params.expiresAtMs,
    vaultSecret: params.vaultSecret,
    packEnvelope: params.packEnvelope,
    encryptedAnswers,
    integrityChain: params.integrityChain,
    updatedAt: new Date().toISOString(),
  };
  await idbPut(STORE_ACTIVE_ATTEMPTS, rec);
}

export async function queueOfflineSubmission(params: {
  plain: PendingSubmissionPlainPayload;
  vaultSecret: string;
  packEnvelope: string;
  integrityChain: IntegrityChainStep[];
}): Promise<void> {
  const encryptedPayload = await encryptJsonAesGcm(
    params.plain,
    params.vaultSecret,
    `submit:${params.plain.attemptId}`
  );
  const item: PendingOfflineSubmission = {
    attemptId: params.plain.attemptId,
    paperId: params.plain.paperId,
    studentName: params.plain.studentName,
    registerNumber: params.plain.registerNumber,
    phone: params.plain.phone,
    packEnvelope: params.packEnvelope,
    vaultSecret: params.vaultSecret,
    encryptedPayload,
    integrityChain: params.integrityChain,
    queuedAt: new Date().toISOString(),
    retryCount: 0,
  };
  await idbPut(STORE_PENDING_SUBMISSIONS, item);
  await idbDelete(STORE_ACTIVE_ATTEMPTS, params.plain.attemptId).catch(() => {});
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("parikshapro-offline-vault-updated"));
  }
}

export async function getPendingSubmissionCount(): Promise<number> {
  if (!isOfflineVaultSupported()) return 0;
  try {
    const items = await idbGetAll<PendingOfflineSubmission>(
      STORE_PENDING_SUBMISSIONS
    );
    return items.length;
  } catch {
    return 0;
  }
}

export async function flushOfflineSubmissionQueue(): Promise<{
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
}> {
  if (!isOfflineVaultSupported()) {
    return { syncedCount: 0, failedCount: 0, remainingCount: 0 };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const remainingCount = await getPendingSubmissionCount();
    return { syncedCount: 0, failedCount: 0, remainingCount };
  }

  const queue = await idbGetAll<PendingOfflineSubmission>(
    STORE_PENDING_SUBMISSIONS
  );
  let syncedCount = 0;
  let failedCount = 0;

  for (const item of queue) {
    try {
      const plain = await decryptJsonAesGcm<PendingSubmissionPlainPayload>(
        item.encryptedPayload,
        item.vaultSecret,
        `submit:${item.attemptId}`
      );
      const res = await fetch("/api/offline/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...plain,
          packEnvelope: item.packEnvelope,
          integrityChain: item.integrityChain,
        }),
      });

      if (res.ok || res.status === 409) {
        // 200 (synced or already synced idempotently) or 409 duplicate register
        await idbDelete(STORE_PENDING_SUBMISSIONS, item.attemptId);
        syncedCount++;
      } else {
        const text = await res.text().catch(() => "");
        failedCount++;
        await idbPut(STORE_PENDING_SUBMISSIONS, {
          ...item,
          retryCount: item.retryCount + 1,
          lastError: text || `HTTP ${res.status}`,
        });
      }
    } catch (err) {
      failedCount++;
      await idbPut(STORE_PENDING_SUBMISSIONS, {
        ...item,
        retryCount: item.retryCount + 1,
        lastError: err instanceof Error ? err.message : "Network error",
      });
    }
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("parikshapro-offline-vault-updated"));
  }

  const remainingCount = await getPendingSubmissionCount();
  return { syncedCount, failedCount, remainingCount };
}
