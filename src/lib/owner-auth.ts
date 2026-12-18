import crypto from "node:crypto";

export const OWNER_SESSION_COOKIE = "pp_owner_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours

export function getServerAdminPin(): string | null {
  const pin = process.env.ADMIN_PIN?.trim();
  return pin && pin.length > 0 ? pin : null;
}

function getSigningSecret(adminPin: string): string {
  const explicit = process.env.ADMIN_SESSION_SECRET?.trim();
  if (explicit) return explicit;
  return crypto
    .createHash("sha256")
    .update(`parikshapro-owner-session::${adminPin}`)
    .digest("hex");
}

export function timingSafePinMatch(inputPin: string, expectedPin: string): boolean {
  const a = Buffer.from(inputPin, "utf8");
  const b = Buffer.from(expectedPin, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signOwnerSessionToken(adminPin: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    role: "owner",
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSigningSecret(adminPin))
    .update(encoded)
    .digest("hex");
  return `${encoded}.${sig}`;
}

export function verifyOwnerSessionToken(token?: string | null): boolean {
  const adminPin = getServerAdminPin();
  if (!adminPin || !token) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret(adminPin))
    .update(encoded)
    .digest("hex");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }

  try {
    const raw = Buffer.from(encoded, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as { role?: string; exp?: number };
    const nowSec = Math.floor(Date.now() / 1000);
    return parsed.role === "owner" && typeof parsed.exp === "number" && parsed.exp > nowSec;
  } catch {
    return false;
  }
}
