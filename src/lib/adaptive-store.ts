import crypto from "node:crypto";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import {
  AdaptiveItem,
  AdaptiveResponseRecord,
  BktParams,
  FsrsCardState,
  MasteryBand,
} from "@/lib/adaptive-engine";
import { getFirestoreDb, stripUndefined, withFirestoreTimeout } from "@/lib/firebase";
import { normalizeRegisterNumber } from "@/lib/storage";

export interface StudentTopicMasteryRecord {
  studentKey: string;
  topicId: string;
  topicName: string;
  mastery: number;
  band: MasteryBand;
  attempts: number;
  correctCount: number;
  updatedAt: string;
}

export interface AdaptiveCatSessionRecord {
  sessionId: string;
  studentKey: string;
  courseId?: string;
  targetCount: number;
  minQuestions: number;
  theta: number;
  standardError: number;
  percentile: number;
  studentElo: number;
  askedIds: string[];
  topicCounts: Record<string, number>;
  history: AdaptiveResponseRecord[];
  itemsPool: Array<AdaptiveItem & { paperId: string; cbtType?: string }>;
  finished: boolean;
  createdAt: string;
}

declare global {
  var __parikshaproCatSessions: Map<string, AdaptiveCatSessionRecord> | undefined;
  var __parikshaproMasteryMap: Map<string, Map<string, StudentTopicMasteryRecord>> | undefined;
  var __parikshaproReviewCardsMap: Map<string, Map<string, FsrsCardState>> | undefined;
}

function getCatSessionMap(): Map<string, AdaptiveCatSessionRecord> {
  if (!globalThis.__parikshaproCatSessions) {
    globalThis.__parikshaproCatSessions = new Map();
  }
  return globalThis.__parikshaproCatSessions;
}

function getMasteryMemMap(): Map<string, Map<string, StudentTopicMasteryRecord>> {
  if (!globalThis.__parikshaproMasteryMap) {
    globalThis.__parikshaproMasteryMap = new Map();
  }
  return globalThis.__parikshaproMasteryMap;
}

function getReviewCardsMemMap(): Map<string, Map<string, FsrsCardState>> {
  if (!globalThis.__parikshaproReviewCardsMap) {
    globalThis.__parikshaproReviewCardsMap = new Map();
  }
  return globalThis.__parikshaproReviewCardsMap;
}

export function normalizeStudentKey(studentIdOrReg: string): string {
  const clean = normalizeRegisterNumber(studentIdOrReg || "");
  return clean || "GUEST_STUDENT";
}

export function saveCatSession(session: AdaptiveCatSessionRecord): void {
  getCatSessionMap().set(session.sessionId, session);
}

export function getCatSession(sessionId: string): AdaptiveCatSessionRecord | null {
  return getCatSessionMap().get(sessionId) || null;
}

export function newAdaptiveSessionId(): string {
  return `cat_${crypto.randomBytes(10).toString("hex")}`;
}

export async function loadStudentTopicMastery(
  studentKey: string
): Promise<Record<string, StudentTopicMasteryRecord>> {
  const norm = normalizeStudentKey(studentKey);
  const out: Record<string, StudentTopicMasteryRecord> = {};

  const mem = getMasteryMemMap().get(norm);
  if (mem) {
    for (const [k, v] of mem.entries()) out[k] = v;
  }

  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await withFirestoreTimeout(
        getDocs(query(collection(db, "studentMastery", norm, "topics"), limit(100))),
        4000,
        "Load student mastery"
      );
      snap.forEach((d) => {
        const data = d.data() as StudentTopicMasteryRecord;
        out[d.id] = { ...data, topicId: d.id, studentKey: norm };
      });
    } catch {
      // Memory fallback
    }
  }
  return out;
}

export async function saveStudentTopicMastery(
  studentKey: string,
  record: StudentTopicMasteryRecord
): Promise<void> {
  const norm = normalizeStudentKey(studentKey);
  let bucket = getMasteryMemMap().get(norm);
  if (!bucket) {
    bucket = new Map();
    getMasteryMemMap().set(norm, bucket);
  }
  bucket.set(record.topicId, record);

  const db = getFirestoreDb();
  if (db) {
    try {
      await withFirestoreTimeout(
        setDoc(
          doc(db, "studentMastery", norm, "topics", record.topicId),
          stripUndefined({ ...record, serverUpdatedAt: serverTimestamp() }),
          { merge: true }
        ),
        4000,
        "Save student topic mastery"
      );
    } catch {
      // Keep memory copy
    }
  }
}

export async function loadStudentReviewCards(
  studentKey: string
): Promise<FsrsCardState[]> {
  const norm = normalizeStudentKey(studentKey);
  const byId = new Map<string, FsrsCardState>();

  const mem = getReviewCardsMemMap().get(norm);
  if (mem) {
    for (const [k, v] of mem.entries()) byId.set(k, v);
  }

  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await withFirestoreTimeout(
        getDocs(query(collection(db, "reviewCards", norm, "items"), limit(250))),
        4000,
        "Load review cards"
      );
      snap.forEach((d) => {
        const data = d.data() as FsrsCardState;
        byId.set(d.id, { ...data, itemId: d.id });
      });
    } catch {
      // Memory fallback
    }
  }

  return Array.from(byId.values());
}

export async function getStudentReviewCard(
  studentKey: string,
  itemId: string
): Promise<FsrsCardState | null> {
  const norm = normalizeStudentKey(studentKey);
  const mem = getReviewCardsMemMap().get(norm)?.get(itemId);
  if (mem) return mem;

  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await withFirestoreTimeout(
        getDoc(doc(db, "reviewCards", norm, "items", itemId)),
        3500,
        "Get review card"
      );
      if (snap.exists()) {
        return { ...(snap.data() as FsrsCardState), itemId };
      }
    } catch {
      // Ignore
    }
  }
  return null;
}

export async function saveStudentReviewCard(
  studentKey: string,
  card: FsrsCardState
): Promise<void> {
  const norm = normalizeStudentKey(studentKey);
  let bucket = getReviewCardsMemMap().get(norm);
  if (!bucket) {
    bucket = new Map();
    getReviewCardsMemMap().set(norm, bucket);
  }
  bucket.set(card.itemId, card);

  const db = getFirestoreDb();
  if (db) {
    try {
      await withFirestoreTimeout(
        setDoc(
          doc(db, "reviewCards", norm, "items", card.itemId),
          stripUndefined({ ...card, updatedAt: serverTimestamp() }),
          { merge: true }
        ),
        4000,
        "Save review card"
      );
    } catch {
      // Keep memory copy
    }
  }
}

export type { BktParams };
