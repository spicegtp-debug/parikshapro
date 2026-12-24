import { NextRequest, NextResponse } from "next/server";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/browser";
import { verifyServerEnvelope } from "@/lib/server-crypto";
import {
  listWebAuthnDevices,
  saveWebAuthnDevice,
} from "@/lib/webauthn-store";
import type { WebAuthnChallengeClaims } from "@/app/api/auth/webauthn/register-options/route";

export async function POST(request: NextRequest) {
  let body: {
    challengeEnvelope?: string;
    response?: RegistrationResponseJSON;
    deviceLabel?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid registration verification payload." },
      { status: 400 }
    );
  }

  const claims = verifyServerEnvelope<WebAuthnChallengeClaims>(
    body.challengeEnvelope
  );
  if (!claims || claims.expiresAtMs < Date.now() || !body.response) {
    return NextResponse.json(
      { error: "CHALLENGE_EXPIRED", message: "Passkey registration challenge expired or invalid." },
      { status: 400 }
    );
  }

  const existing = await listWebAuthnDevices(claims.userKey);
  if (claims.singleDeviceLock && existing.length >= 1) {
    return NextResponse.json(
      {
        error: "DEVICE_LOCKED",
        message: "Account already bound to another device.",
      },
      { status: 409 }
    );
  }

  try {
    const verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: claims.challenge,
      expectedOrigin: claims.expectedOrigin,
      expectedRPID: claims.rpID,
      requireUserVerification: false,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: "VERIFICATION_FAILED", message: "Passkey registration could not be verified." },
        { status: 400 }
      );
    }

    const { credential, credentialDeviceType, credentialBackedUp } =
      verification.registrationInfo;

    const stored = {
      credId: credential.id,
      userId: claims.userKey,
      instituteId: claims.instituteId,
      publicKeyB64Url: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter,
      transports: credential.transports,
      deviceLabel: (body.deviceLabel || "Bound Passkey Device").trim(),
      credentialDeviceType,
      credentialBackedUp,
      createdAt: new Date().toISOString(),
    };

    await saveWebAuthnDevice(claims.userKey, stored);

    return NextResponse.json({
      verified: true,
      credId: stored.credId,
      deviceLabel: stored.deviceLabel,
      credentialDeviceType: stored.credentialDeviceType,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "WEBAUTHN_ERROR",
        message: err instanceof Error ? err.message : "Passkey verification failed.",
      },
      { status: 400 }
    );
  }
}
