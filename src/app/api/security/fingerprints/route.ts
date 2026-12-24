import { NextRequest, NextResponse } from "next/server";
import {
  DownloadFingerprintRecord,
  lookupDownloadFingerprint,
  saveDownloadFingerprint,
} from "@/lib/fingerprint-store";
import {
  extractZeroWidthFingerprints,
  generateShortFingerprintToken,
} from "@/lib/forensic-watermark";
import { assertFeatureEnabled } from "@/lib/usage-quota-store";

interface IssueFingerprintBody {
  role?: "student" | "teacher" | "owner";
  paperId?: string;
  paperTitle?: string;
  setCode?: string;
  instituteId?: string;
  recipientLabel?: string;
  exportedBy?: string;
  channel?: DownloadFingerprintRecord["channel"];
}

export async function POST(request: NextRequest) {
  let body: IssueFingerprintBody;
  try {
    body = (await request.json()) as IssueFingerprintBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid fingerprint request." },
      { status: 400 }
    );
  }

  if (body.role === "student") {
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Only authenticated Owners, Admins, or Faculty may issue forensic fingerprints.",
      },
      { status: 403 }
    );
  }

  const paperId = (body.paperId || "").trim();
  const instituteId = (body.instituteId || "").trim();
  if (!paperId || !instituteId) {
    return NextResponse.json(
      { error: "MISSING_FIELDS", message: "paperId and instituteId are required." },
      { status: 400 }
    );
  }

  const gate = await assertFeatureEnabled(instituteId, "leakTracer", undefined, true);
  if (!gate.ok) {
    return NextResponse.json(
      {
        error: gate.error,
        feature: "leakTracer",
        upgradeHint: gate.upgradeHint,
        message: gate.message,
      },
      { status: gate.status }
    );
  }

  const tokenId = generateShortFingerprintToken();
  const record: DownloadFingerprintRecord = {
    tokenId,
    paperId,
    paperTitle: (body.paperTitle || "Untitled Exam").trim(),
    ...(body.setCode ? { setCode: body.setCode.trim() } : {}),
    instituteId,
    recipientLabel: (body.recipientLabel || "Institute Export").trim(),
    exportedBy: (body.exportedBy || "Admin / Faculty").trim(),
    channel: body.channel || "PDF_PRINT",
    createdAt: new Date().toISOString(),
  };

  const { savedToCloud } = await saveDownloadFingerprint(record);

  return NextResponse.json({
    ok: true,
    tokenId,
    shortRef: `Ref:${tokenId}`,
    savedToCloud,
    record,
  });
}

export async function GET(request: NextRequest) {
  const role = request.nextUrl.searchParams.get("role") || "";
  const instituteId = request.nextUrl.searchParams.get("instituteId")?.trim() || "";
  const tokenId = request.nextUrl.searchParams.get("tokenId")?.trim() || "";

  if (role === "student") {
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Leak Tracer access is restricted to Owners and Admins.",
      },
      { status: 403 }
    );
  }

  if (!instituteId || !tokenId) {
    return NextResponse.json(
      {
        error: "MISSING_PARAMS",
        message: "instituteId and tokenId are required.",
      },
      { status: 400 }
    );
  }

  const gate = await assertFeatureEnabled(instituteId, "leakTracer");
  if (!gate.ok) {
    return NextResponse.json(
      {
        error: gate.error,
        feature: "leakTracer",
        upgradeHint: gate.upgradeHint,
        message: gate.message,
      },
      { status: gate.status }
    );
  }

  const rec = await lookupDownloadFingerprint(tokenId);
  if (!rec || rec.instituteId !== instituteId) {
    return NextResponse.json({
      found: false,
      confidence: "NOT_FOUND",
      record: null,
    });
  }

  return NextResponse.json({
    found: true,
    confidence: "CHECKSUM_VERIFIED",
    record: rec,
  });
}

export async function PUT(request: NextRequest) {
  let body: {
    role?: "student" | "teacher" | "owner";
    instituteId?: string;
    leakedText?: string;
    candidateTokens?: string[];
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid trace payload." },
      { status: 400 }
    );
  }

  if (body.role === "student") {
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Leak Tracer access is restricted to Owners and Admins.",
      },
      { status: 403 }
    );
  }

  const instituteId = (body.instituteId || "").trim();
  if (!instituteId) {
    return NextResponse.json(
      { error: "MISSING_INSTITUTE", message: "instituteId is required." },
      { status: 400 }
    );
  }

  const gate = await assertFeatureEnabled(instituteId, "leakTracer");
  if (!gate.ok) {
    return NextResponse.json(
      {
        error: gate.error,
        feature: "leakTracer",
        upgradeHint: gate.upgradeHint,
        message: gate.message,
      },
      { status: gate.status }
    );
  }

  const textTokens = body.leakedText
    ? extractZeroWidthFingerprints(body.leakedText)
    : [];
  const manualRefMatches = body.leakedText
    ? Array.from(
        body.leakedText.matchAll(/(?:ParikshaProTrace|Ref):([A-Za-z0-9_-]{6,16})/g)
      ).map((m) => m[1])
    : [];

  const allTokens = Array.from(
    new Set([
      ...textTokens,
      ...manualRefMatches,
      ...(Array.isArray(body.candidateTokens) ? body.candidateTokens : []),
    ])
  );

  const matches: Array<{
    tokenId: string;
    confidence: "CHECKSUM_VERIFIED";
    record: DownloadFingerprintRecord;
  }> = [];

  for (const tok of allTokens) {
    const rec = await lookupDownloadFingerprint(tok);
    if (rec && rec.instituteId === instituteId) {
      matches.push({
        tokenId: tok,
        confidence: "CHECKSUM_VERIFIED",
        record: rec,
      });
    }
  }

  return NextResponse.json({
    extractedTokens: allTokens,
    matches,
  });
}
