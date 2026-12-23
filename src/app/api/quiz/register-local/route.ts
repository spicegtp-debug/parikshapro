import { NextRequest, NextResponse } from "next/server";
import { registerServerLocalPaper } from "@/lib/server-paper-store";
import { Paper } from "@/types/schema";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { paper?: Paper };
    if (!body?.paper || !body.paper.id || !Array.isArray(body.paper.questions)) {
      return NextResponse.json(
        { error: "Invalid paper payload." },
        { status: 400 }
      );
    }
    registerServerLocalPaper(body.paper);
    return NextResponse.json({ ok: true, id: body.paper.id });
  } catch {
    return NextResponse.json(
      { error: "Failed to register paper on server." },
      { status: 400 }
    );
  }
}
