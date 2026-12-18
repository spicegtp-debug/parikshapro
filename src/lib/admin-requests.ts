import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  setDoc,
} from "firebase/firestore";
import {
  getErrorMessage,
  getFirestoreDb,
  stripUndefined,
  withFirestoreTimeout,
} from "@/lib/firebase";
import { toInstituteTitleCase } from "@/lib/format";
import {
  AdminRequest,
  AdminRequestStatus,
  AdminRequestType,
  SubscriptionPlan,
} from "@/types/schema";

const ADMIN_REQUESTS_KEY = "parikshapro_admin_requests_v1";
const ADMIN_REQUESTS_EVENT = "parikshapro-admin-requests-updated";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function readLocalRequests(): AdminRequest[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(ADMIN_REQUESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AdminRequest[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalRequests(list: AdminRequest[]): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(ADMIN_REQUESTS_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent(ADMIN_REQUESTS_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function upsertLocalRequest(req: AdminRequest): void {
  const list = readLocalRequests();
  const idx = list.findIndex((item) => item.id === req.id);
  if (idx >= 0) {
    list[idx] = req;
  } else {
    list.unshift(req);
  }
  writeLocalRequests(list);
}

export async function submitAdminRequest({
  type,
  instituteName,
  ownerEmail,
  phone,
  planRequested,
  message,
  status,
}: {
  type: AdminRequestType;
  instituteName: string;
  ownerEmail?: string;
  phone: string;
  planRequested?: SubscriptionPlan;
  message?: string;
  status?: AdminRequestStatus;
}): Promise<AdminRequest> {
  const nowIso = new Date().toISOString();
  const id = `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const record: AdminRequest = {
    id,
    type,
    status: status || (type === "registration" ? "pending" : "open"),
    instituteName: toInstituteTitleCase(instituteName.trim() || "Academy"),
    ownerEmail: (ownerEmail || "").trim().toLowerCase(),
    phone: phone.trim(),
    planRequested,
    message: (message || "").trim(),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  upsertLocalRequest(record);

  const db = getFirestoreDb();
  if (db) {
    try {
      await withFirestoreTimeout(
        setDoc(doc(db, "admin_requests", record.id), stripUndefined(record), {
          merge: true,
        }),
        5000,
        "Submit request"
      );
    } catch {
      // Keep local request intact if offline/unconfigured
    }
  }

  return record;
}

export async function fetchAllAdminRequests(): Promise<AdminRequest[]> {
  const local = readLocalRequests();
  const db = getFirestoreDb();
  if (!db) {
    return local.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  try {
    const q = query(
      collection(db, "admin_requests"),
      orderBy("createdAt", "desc")
    );
    const snap = await withFirestoreTimeout(
      getDocs(q),
      5000,
      "Fetch admin requests"
    );
    if (snap.empty) return local;

    const map = new Map<string, AdminRequest>();
    for (const item of local) {
      map.set(item.id, item);
    }
    snap.forEach((d) => {
      const data = d.data() as Partial<AdminRequest>;
      const rec: AdminRequest = {
        id: String(data.id || d.id),
        type: (data.type as AdminRequestType) || "support",
        status: (data.status as AdminRequestStatus) || "open",
        instituteName: String(data.instituteName || "Coaching Center"),
        ownerEmail: data.ownerEmail || "",
        phone: String(data.phone || ""),
        planRequested: data.planRequested,
        message: data.message || "",
        licenseKey: data.licenseKey,
        createdAt: String(data.createdAt || new Date().toISOString()),
        updatedAt: data.updatedAt,
      };
      map.set(rec.id, rec);
    });

    const merged = Array.from(map.values()).sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    writeLocalRequests(merged);
    return merged;
  } catch {
    return local.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
}

export async function updateAdminRequestWithResult(
  id: string,
  patch: Partial<Pick<AdminRequest, "status" | "licenseKey" | "message">>,
  baseRequest?: AdminRequest
): Promise<{ request: AdminRequest; cloudError?: string }> {
  const list = readLocalRequests();
  const existing = list.find((r) => r.id === id) || baseRequest;
  const updated: AdminRequest = {
    ...(existing || {
      id,
      type: "support",
      status: "open",
      instituteName: "Institute",
      phone: "",
      createdAt: new Date().toISOString(),
    }),
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  upsertLocalRequest(updated);

  const db = getFirestoreDb();
  if (!db) {
    return { request: updated };
  }

  try {
    await withFirestoreTimeout(
      setDoc(doc(db, "admin_requests", id), stripUndefined(updated), {
        merge: true,
      }),
      5000,
      "Update request status"
    );
    return { request: updated };
  } catch (err) {
    return { request: updated, cloudError: getErrorMessage(err) };
  }
}

export async function updateAdminRequest(
  id: string,
  patch: Partial<Pick<AdminRequest, "status" | "licenseKey" | "message">>
): Promise<AdminRequest | null> {
  const { request } = await updateAdminRequestWithResult(id, patch);
  return request;
}

export function buildAdminReplyWhatsAppUrl(req: AdminRequest): string {
  const instName = toInstituteTitleCase(req.instituteName);
  const digits = (req.phone || "").replace(/\D/g, "");
  const waPhone =
    digits.length === 10
      ? `91${digits}`
      : digits.length > 10
      ? digits
      : "";

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://parikshapro.in";

  let lines: string[];
  if (req.type === "registration" && req.licenseKey) {
    lines = [
      `Hello *${instName}* team,`,
      "",
      `Your ParikshaPro license key is ready:`,
      `License Key: *${req.licenseKey}*`,
      `Activate here: ${origin}/register?tab=activate&key=${encodeURIComponent(
        req.licenseKey
      )}`,
      "",
      `— ParikshaPro Support`,
    ];
  } else if (req.type === "registration") {
    lines = [
      `Hello *${instName}* team,`,
      "",
      `Thank you for registering with *ParikshaPro*! Let us know if you need help activating your ${
        req.planRequested || "trial"
      } workspace.`,
      "",
      `— ParikshaPro Support`,
    ];
  } else {
    lines = [
      `Hello *${instName}* team,`,
      "",
      `Regarding your ParikshaPro ${req.type} request (${req.id.slice(-6)}): we have reviewed your message and are here to assist you.`,
      "",
      `— ParikshaPro Support`,
    ];
  }

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(lines.join("\n"))}`;
}
