import { NextRequest, NextResponse } from "next/server";
import { OWNER_SESSION_COOKIE, recordOwnerAuditLog } from "@/lib/owner-auth";

export async function POST(request: NextRequest) {
  void recordOwnerAuditLog({
    action: "OWNER_LOGOUT",
    detail: "Signed out of /owner-console.",
  });

  const isHttps =
    process.env.NODE_ENV === "production" ||
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";

  const response = NextResponse.json({ authenticated: false, loggedOut: true });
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
