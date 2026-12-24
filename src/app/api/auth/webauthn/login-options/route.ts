import { NextRequest, NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { signServerEnvelope } from "@/lib/server-crypto";
import {
  listWebAuthnDevices,
  normalizeWebAuthnUserKey,
} from "@/lib/webauthn-store";
import type { WebAuthnChallengeClaims } from "@/app/api/auth/webauthn/register-options/route";

export async function POST(request: NextRequest) {
  let body: { userId?: string; instituteId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid authentication options request." },
      { status: 400 }
    );
  }

  const userKey = normalizeWebAuthnUserKey(body.userId || "");
  const devices = await listWebAuthnDevices(userKey);
  if (devices.length === 0) {
    return NextResponse.json(
      {
        error: "NO_PASSKEY",
        message: "No Passkey registered for this ID yet.",
      },
      { status: 404 }
    );
  }

  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "localhost:3000";
  const proto =
    request.headers.get("x-forwarded-proto") ||
    (host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http"
      : "https");
  const rpID = host.split(":")[0] || "localhost";
  const expectedOrigin = `${proto}://${host}`;

  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "preferred",
    allowCredentials: devices.map((d) => ({
      id: d.credId,
      transports: d.transports,
    })),
  });

  const challengeEnvelope = signServerEnvelope<WebAuthnChallengeClaims>({
    challenge: options.challenge,
    userKey,
    instituteId: (body.instituteId || "").trim() || "default",
    rpID,
    expectedOrigin,
    singleDeviceLock: true,
    expiresAtMs: Date.now() + 5 * 60_000,
  });

  return NextResponse.json({
    options,
    challengeEnvelope,
  });
}
