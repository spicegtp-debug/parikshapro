import { NextRequest, NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { signServerEnvelope } from "@/lib/server-crypto";
import { assertFeatureEnabled } from "@/lib/usage-quota-store";
import {
  listWebAuthnDevices,
  normalizeWebAuthnUserKey,
} from "@/lib/webauthn-store";

export interface WebAuthnChallengeClaims {
  challenge: string;
  userKey: string;
  instituteId: string;
  rpID: string;
  expectedOrigin: string;
  singleDeviceLock: boolean;
  expiresAtMs: number;
}

function resolveRpContext(request: NextRequest) {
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
  return { rpID, expectedOrigin };
}

export async function POST(request: NextRequest) {
  let body: {
    userId?: string;
    displayName?: string;
    instituteId?: string;
    singleDeviceLock?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid registration options payload." },
      { status: 400 }
    );
  }

  const userKey = normalizeWebAuthnUserKey(body.userId || "");
  const instituteId = (body.instituteId || "").trim() || "default";
  if (!body.userId?.trim()) {
    return NextResponse.json(
      { error: "MISSING_USER_ID", message: "Student / User ID is required." },
      { status: 400 }
    );
  }

  if (instituteId && instituteId !== "default") {
    const gate = await assertFeatureEnabled(instituteId, "webauthnDeviceLock");
    if (!gate.ok) {
      return NextResponse.json(
        {
          error: gate.error,
          feature: "webauthnDeviceLock",
          upgradeHint: gate.upgradeHint,
          message: gate.message,
        },
        { status: gate.status }
      );
    }
  }

  const existingDevices = await listWebAuthnDevices(userKey);
  if (body.singleDeviceLock && existingDevices.length >= 1) {
    return NextResponse.json(
      {
        error: "DEVICE_LOCKED",
        message:
          "Single-device Passkey lock is active and a device is already bound. Ask your Institute Admin to reset device binding if you changed phones.",
      },
      { status: 409 }
    );
  }

  const { rpID, expectedOrigin } = resolveRpContext(request);
  const options = await generateRegistrationOptions({
    rpName: "ParikshaPro",
    rpID,
    userName: userKey,
    userDisplayName: (body.displayName || userKey).trim(),
    attestationType: "none",
    excludeCredentials: existingDevices.map((d) => ({
      id: d.credId,
      transports: d.transports,
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });

  const challengeEnvelope = signServerEnvelope<WebAuthnChallengeClaims>({
    challenge: options.challenge,
    userKey,
    instituteId,
    rpID,
    expectedOrigin,
    singleDeviceLock: Boolean(body.singleDeviceLock),
    expiresAtMs: Date.now() + 5 * 60_000,
  });

  return NextResponse.json({
    options,
    challengeEnvelope,
  });
}
