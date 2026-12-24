import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { getFirestoreDb, stripUndefined, withFirestoreTimeout } from "@/lib/firebase";

export interface DownloadFingerprintRecord {
  tokenId: string;
  paperId: string;
  paperTitle: string;
  setCode?: string;
  instituteId: string;
  recipientLabel: string;
  exportedBy: string;
  channel: "PDF_PRINT" | "PDF_SET_ABCD" | "WHATSAPP_SHARE" | "DIGITAL_COPY" | "PDF_EXPORT";
  createdAt: string;
}

declare global {
  var __parikshaproFingerprintMap: Map<string, DownloadFingerprintRecord> | undefined;
}

function getMemMap(): Map<string, DownloadFingerprintRecord> {
  if (!globalThis.__parikshaproFingerprintMap) {
    globalThis.__parikshaproFingerprintMap = new Map();
  }
  return globalThis.__parikshaproFingerprintMap;
}

export async function saveDownloadFingerprint(
  record: DownloadFingerprintRecord
): Promise<{ savedToCloud: boolean }> {
  getMemMap().set(record.tokenId, record);

  const db = getFirestoreDb();
  if (!db) return { savedToCloud: false };

  try {
    await withFirestoreTimeout(
      setDoc(
        doc(db, "downloadFingerprints", record.tokenId),
        stripUndefined({
          ...record,
          serverCreatedAt: serverTimestamp(),
        })
      ),
      4000,
      "Save forensic download fingerprint"
    );
    return { savedToCloud: true };
  } catch {
    return { savedToCloud: false };
  }
}

export async function lookupDownloadFingerprint(
  tokenId: string
): Promise<DownloadFingerprintRecord | null> {
  const clean = tokenId.trim();
  if (!clean) return null;

  const memHit = getMemMap().get(clean);
  if (memHit) return memHit;

  const db = getFirestoreDb();
  if (!db) return null;

  try {
    const snap = await withFirestoreTimeout(
      getDoc(doc(db, "downloadFingerprints", clean)),
      4000,
      "Lookup forensic fingerprint"
    );
    if (snap.exists()) {
      const rec = snap.data() as DownloadFingerprintRecord;
      getMemMap().set(clean, rec);
      return rec;
    }
  } catch {
    // Ignore
  }
  return null;
}
