import { NextRequest, NextResponse } from "next/server";
import { clearWebAuthnDevicesForUser } from "@/lib/webauthn-store";

export async function POST(request: NextRequest) {
  let body: {
    role?: "student" | "teacher" | "owner";
    userId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid reset payload." },
      { status: 400 }
    );
  }

  if (body.role === "student") {
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Only Owners or Admins may reset student device bindings.",
      },
      { status: 403 }
    );
  }

  const userId = (body.userId || "").trim();
  if (!userId) {
    return NextResponse.json(
      { error: "MISSING_USER_ID", message: "Register Number / User ID is required." },
      { status: 400 }
    );
  }

  const clearedCount = await clearWebAuthnDevicesForUser(userId);
  return NextResponse.json({
    ok: true,
    clearedCount,
    message:
      clearedCount > 0
        ? `Cleared ${clearedCount} bound device(s) for ${userId.toUpperCase()}.`
        : `No bound passkey devices were registered for ${userId.toUpperCase()}.`,
  });
}
