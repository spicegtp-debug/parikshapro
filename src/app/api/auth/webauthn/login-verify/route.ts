import { NextRequest, NextResponse } from "next/server";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import type { AuthenticationResponseJSON } from "@simplewebauthn/browser";
import { verifyServerEnvelope } from "@/lib/server-crypto";
import { listWebAuthnDevices, saveWebAuthnDevice } from "@/lib/webauthn-store";
import type { WebAuthnChallengeClaims } from "@/app/api/auth/webauthn/register-options/route";

export async function POST(request: NextRequest) {
  let body: {
    challengeEnvelope?: string;
    response?: AuthenticationResponseJSON;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid passkey login payload." },
      { status: 400 }
    );
  }

  const claims = verifyServerEnvelope<WebAuthnChallengeClaims>(
    body.challengeEnvelope
  );
  if (!claims || claims.expiresAtMs < Date.now() || !body.response) {
    return NextResponse.json(
      { error: "CHALLENGE_EXPIRED", message: "Passkey login challenge expired or invalid." },
      { status: 400 }
    );
  }

  const devices = await listWebAuthnDevices(claims.userKey);
  const matching = devices.find((d) => d.credId === body.response!.id);
  if (!matching) {
    return NextResponse.json(
      { error: "UNKNOWN_CREDENTIAL", message: "Passkey is not bound to this account." },
      { status: 403 }
    );
  }

  try {
    const verification = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: claims.challenge,
      expectedOrigin: claims.expectedOrigin,
      expectedRPID: claims.rpID,
      requireUserVerification: false,
      credential: {
        id: matching.credId,
        publicKey: new Uint8Array(
          Buffer.from(matching.publicKeyB64Url, "base64url")
        ),
        counter: matching.counter,
        transports: matching.transports,
      },
    });

    if (!verification.verified) {
      return NextResponse.json(
        { error: "AUTH_FAILED", message: "Biometric/Passkey check did not verify." },
        { status: 401 }
      );
    }

    await saveWebAuthnDevice(claims.userKey, {
      ...matching,
      counter: verification.authenticationInfo.newCounter,
      lastUsedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      verified: true,
      userKey: claims.userKey,
      deviceLabel: matching.deviceLabel,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "WEBAUTHN_ERROR",
        message: err instanceof Error ? err.message : "Passkey login failed.",
      },
      { status: 400 }
    );
  }
}
