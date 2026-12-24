import { NextRequest, NextResponse } from "next/server";
import {
  checkOwnerLoginRateLimit,
  getServerAdminPin,
  hashClientLimitKey,
  OWNER_SESSION_COOKIE,
  recordOwnerAuditLog,
  recordOwnerLoginFailure,
  resetOwnerLoginFailures,
  signOwnerSessionToken,
  timingSafePinMatch,
  verifyOwnerSession,
} from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  const configured = Boolean(getServerAdminPin());
  const { authenticated } = verifyOwnerSession(request);
  const clientKey = hashClientLimitKey(request);
  const limitStatus = await checkOwnerLoginRateLimit(clientKey);

  return NextResponse.json({
    authenticated,
    configured,
    locked: !limitStatus.allowed,
    retryAfterSeconds: limitStatus.retryAfterSeconds,
  });
}

export async function POST(request: NextRequest) {
  const expectedPin = getServerAdminPin();
  if (!expectedPin) {
    return NextResponse.json(
      {
        authenticated: false,
        error: "Server ADMIN_PIN is not configured.",
      },
      { status: 503 }
    );
  }

  const clientKey = hashClientLimitKey(request);
  const limitStatus = await checkOwnerLoginRateLimit(clientKey);
  if (!limitStatus.allowed) {
    return NextResponse.json(
      {
        authenticated: false,
        error: `Too many failed attempts. Try again in ${Math.ceil(
          limitStatus.retryAfterSeconds / 60
        )} minute(s).`,
        retryAfterSeconds: limitStatus.retryAfterSeconds,
      },
      { status: 429 }
    );
  }

  let submittedPin = "";
  try {
    const body = (await request.json()) as { pin?: unknown };
    submittedPin = typeof body.pin === "string" ? body.pin.trim() : "";
  } catch {
    return NextResponse.json(
      { authenticated: false, error: "Invalid request payload." },
      { status: 400 }
    );
  }

  if (!submittedPin || !timingSafePinMatch(submittedPin, expectedPin)) {
    const failState = await recordOwnerLoginFailure(clientKey);
    if (failState.locked) {
      return NextResponse.json(
        {
          authenticated: false,
          error: "Too many failed attempts. Account locked for 15 minutes.",
          retryAfterSeconds: failState.retryAfterSeconds,
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      {
        authenticated: false,
        error: `Invalid owner PIN / passcode. (${failState.attemptsRemaining} attempt${
          failState.attemptsRemaining === 1 ? "" : "s"
        } left)`,
        attemptsRemaining: failState.attemptsRemaining,
      },
      { status: 401 }
    );
  }

  await resetOwnerLoginFailures(clientKey);
  void recordOwnerAuditLog({
    action: "OWNER_LOGIN",
    detail: "Authenticated to /owner-console via server PIN check.",
  });

  const token = signOwnerSessionToken();
  const response = NextResponse.json({ authenticated: true });

  const isHttps =
    process.env.NODE_ENV === "production" ||
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";

  response.cookies.set({
    name: OWNER_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 12,
  });

  return response;
}

export async function DELETE(request: NextRequest) {
  const isHttps =
    process.env.NODE_ENV === "production" ||
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set({
    name: OWNER_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 0,
  });
  return response;
}
