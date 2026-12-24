import crypto from "node:crypto";

declare global {
  var __parikshaproServerSecretKey: string | undefined;
}

function getServerRootKey(): string {
  const configured =
    process.env.OFFLINE_HMAC_SECRET ||
    process.env.WEBAUTHN_CHALLENGE_SECRET ||
    process.env.ADMIN_PIN ||
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY;

  if (configured && configured.trim().length >= 8) {
    return crypto
      .createHash("sha256")
      .update(`parikshapro-server-root-v5::${configured.trim()}`)
      .digest("hex");
  }

  if (!globalThis.__parikshaproServerSecretKey) {
    globalThis.__parikshaproServerSecretKey = crypto
      .randomBytes(32)
      .toString("hex");
  }
  return globalThis.__parikshaproServerSecretKey;
}

export function signServerEnvelope<T extends object>(payload: T): string {
  const json = JSON.stringify(payload);
  const bodyB64 = Buffer.from(json, "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getServerRootKey())
    .update(bodyB64)
    .digest("base64url");
  return `${bodyB64}.${sig}`;
}

export function verifyServerEnvelope<T extends object>(
  token: string | undefined | null
): T | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [bodyB64, sigB64] = parts;
  if (!bodyB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac("sha256", getServerRootKey())
    .update(bodyB64)
    .digest();

  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sigB64, "base64url");
  } catch {
    return null;
  }

  if (expectedSig.length !== actualSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

  try {
    const raw = Buffer.from(bodyB64, "base64url").toString("utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function computeHmacSha256Server(
  secret: string,
  message: string
): Promise<string> {
  return crypto.createHmac("sha256", secret).update(message, "utf8").digest("hex");
}

export function generateServerAttemptSecret(): string {
  return crypto.randomBytes(32).toString("base64url");
}
