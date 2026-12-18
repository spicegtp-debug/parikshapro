import { NextRequest, NextResponse } from "next/server";
import {
  getServerAdminPin,
  OWNER_SESSION_COOKIE,
  signOwnerSessionToken,
  timingSafePinMatch,
  verifyOwnerSessionToken,
} from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  const configured = Boolean(getServerAdminPin());
  const token = request.cookies.get(OWNER_SESSION_COOKIE)?.value;
  const authenticated = verifyOwnerSessionToken(token);

  return NextResponse.json({
    authenticated,
    configured,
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
    return NextResponse.json(
      { authenticated: false, error: "Invalid owner PIN / passcode." },
      { status: 401 }
    );
  }

  const token = signOwnerSessionToken(expectedPin);
  const response = NextResponse.json({ authenticated: true });

  const isHttps =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";

  response.cookies.set({
    name: OWNER_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24,
  });

  return response;
}

export async function DELETE(request: NextRequest) {
  const isHttps =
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
