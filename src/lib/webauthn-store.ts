import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { getFirestoreDb, stripUndefined, withFirestoreTimeout } from "@/lib/firebase";
import { normalizeRegisterNumber } from "@/lib/storage";

export interface StoredWebAuthnDevice {
  credId: string;
  userId: string;
  instituteId: string;
  publicKeyB64Url: string;
  counter: number;
  transports?: string[];
  deviceLabel: string;
  credentialDeviceType: "singleDevice" | "multiDevice";
  credentialBackedUp: boolean;
  createdAt: string;
  lastUsedAt?: string;
}

declare global {
  var __parikshaproWebAuthnMap: Map<string, Map<string, StoredWebAuthnDevice>> | undefined;
}

function getCredMemMap(): Map<string, Map<string, StoredWebAuthnDevice>> {
  if (!globalThis.__parikshaproWebAuthnMap) {
    globalThis.__parikshaproWebAuthnMap = new Map();
  }
  return globalThis.__parikshaproWebAuthnMap;
}

export function normalizeWebAuthnUserKey(rawUserId: string): string {
  return normalizeRegisterNumber(rawUserId || "") || "USER";
}

export async function listWebAuthnDevices(
  rawUserId: string
): Promise<StoredWebAuthnDevice[]> {
  const userKey = normalizeWebAuthnUserKey(rawUserId);
  const byId = new Map<string, StoredWebAuthnDevice>();

  const mem = getCredMemMap().get(userKey);
  if (mem) {
    for (const [k, v] of mem.entries()) byId.set(k, v);
  }

  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await withFirestoreTimeout(
        getDocs(query(collection(db, "webauthnCredentials", userKey, "devices"), limit(20))),
        4000,
        "Load WebAuthn devices"
      );
      snap.forEach((d) => {
        const data = d.data() as StoredWebAuthnDevice;
        byId.set(d.id, { ...data, credId: d.id, userId: userKey });
      });
    } catch {
      // Keep memory
    }
  }

  return Array.from(byId.values());
}

export async function saveWebAuthnDevice(
  rawUserId: string,
  device: StoredWebAuthnDevice
): Promise<void> {
  const userKey = normalizeWebAuthnUserKey(rawUserId);
  let bucket = getCredMemMap().get(userKey);
  if (!bucket) {
    bucket = new Map();
    getCredMemMap().set(userKey, bucket);
  }
  bucket.set(device.credId, { ...device, userId: userKey });

  const db = getFirestoreDb();
  if (db) {
    try {
      await withFirestoreTimeout(
        setDoc(
          doc(db, "webauthnCredentials", userKey, "devices", device.credId),
          stripUndefined({ ...device, userId: userKey, updatedAt: serverTimestamp() }),
          { merge: true }
        ),
        4000,
        "Save WebAuthn device"
      );
    } catch {
      // Memory fallback
    }
  }
}

export async function clearWebAuthnDevicesForUser(
  rawUserId: string
): Promise<number> {
  const userKey = normalizeWebAuthnUserKey(rawUserId);
  const existing = await listWebAuthnDevices(userKey);
  getCredMemMap().delete(userKey);

  const db = getFirestoreDb();
  if (db) {
    for (const dev of existing) {
      await withFirestoreTimeout(
        deleteDoc(doc(db, "webauthnCredentials", userKey, "devices", dev.credId)),
        3500,
        "Reset WebAuthn device"
      ).catch(() => {});
    }
  }

  return existing.length;
}
