import { NextRequest, NextResponse } from "next/server";
import {
  computeBilingualHash,
  deriveStatusFromIssues,
  resolveBilingualSides,
  runDeterministicParityCheck,
} from "@/lib/bilingual-audit";
import {
  getEffectiveEnabledExamIds,
} from "@/lib/course-scope";
import { resolvePresetIdAlias } from "@/lib/exam-presets";
import {
  GEMINI_MODEL_CHAIN,
  isTransientOverloadError,
  sleep,
  TRANSIENT_RETRY_DELAY_MS,
} from "@/lib/gemini";
import {
  assertFeatureEnabled,
  checkAndConsumeQuota,
} from "@/lib/usage-quota-store";
import {
  BilingualAuditIssue,
  BilingualAuditIssueType,
  BilingualAuditStatus,
  Institute,
  QuestionItem,
} from "@/types/schema";

export const maxDuration = 60;

interface AuditRequestBody {
  role?: "owner" | "admin" | "faculty" | "student";
  courseId?: string;
  activeStaffId?: string;
  institute?: Institute;
  questions?: QuestionItem[];
  force?: boolean;
}

const VALID_ISSUE_TYPES: BilingualAuditIssueType[] = [
  "NEGATION_DROP",
  "NUMBER_OR_UNIT_DRIFT",
  "ENTITY_OR_TERM_MISMATCH",
  "OPTION_SWAP_OR_DRIFT",
  "ANSWER_KEY_CONFLICT",
  "AMBIGUOUS_TRANSLATION",
];

const AUDIT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    results: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          qId: { type: "STRING" },
          status: { type: "STRING", enum: ["PASS", "WARNING", "CRITICAL"] },
          issues: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                field: {
                  type: "STRING",
                  enum: ["stem", "A", "B", "C", "D", "explanation"],
                },
                type: {
                  type: "STRING",
                  enum: [
                    "NEGATION_DROP",
                    "NUMBER_OR_UNIT_DRIFT",
                    "ENTITY_OR_TERM_MISMATCH",
                    "OPTION_SWAP_OR_DRIFT",
                    "ANSWER_KEY_CONFLICT",
                    "AMBIGUOUS_TRANSLATION",
                  ],
                },
                severity: { type: "STRING", enum: ["WARNING", "CRITICAL"] },
                summary: { type: "STRING" },
                suggestedFixEn: { type: "STRING" },
                suggestedFixMl: { type: "STRING" },
              },
              required: ["field", "type", "severity", "summary"],
            },
          },
        },
        required: ["qId", "status", "issues"],
      },
    },
  },
  required: ["results"],
};

async function callGeminiAuditBatch(
  apiKey: string,
  batch: Array<{
    qId: string;
    stemEn: string;
    stemMl: string;
    optionsEn: string[];
    optionsMl: string[];
    correctAnswer: string;
    expEn: string;
    expMl: string;
  }>
): Promise<{
  results: Array<{
    qId: string;
    status: BilingualAuditStatus;
    issues: BilingualAuditIssue[];
  }>;
  modelUsed: string;
}> {
  // Prefer cost-tier Flash-Lite first, fall back to gemini-3.8-flash
  const modelOrder = [
    ...GEMINI_MODEL_CHAIN.filter((m) => m.includes("lite")),
    ...GEMINI_MODEL_CHAIN.filter((m) => !m.includes("lite")),
  ];

  const prompt = `Audit these bilingual English <-> Malayalam exam questions strictly for semantic translation parity blunders:
- NEGATION_DROP (missing NOT/except/incorrect polarity)
- NUMBER_OR_UNIT_DRIFT (years, values, %, units, chemical formulas)
- ENTITY_OR_TERM_MISMATCH (wrong person/place/concept)
- OPTION_SWAP_OR_DRIFT (option A-D mismatched between EN and ML)
- ANSWER_KEY_CONFLICT (key matches one language but not the other)
- AMBIGUOUS_TRANSLATION (broken grammar altering meaning)

If EN and ML mean the exact same thing with correct answer alignment, return status PASS with an empty issues array. Keep summaries under 18 words.

Items:
${JSON.stringify(batch)}`;

  let lastError: unknown = new Error("Gemini audit failed.");

  for (const modelName of modelOrder) {
    const isLite = modelName.includes("lite");
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 2400,
              responseMimeType: "application/json",
              responseSchema: AUDIT_RESPONSE_SCHEMA,
              thinkingConfig: {
                thinkingLevel: isLite ? "minimal" : "low",
              },
            },
          }),
          signal: AbortSignal.timeout(25000),
        });

        const text = await res.text();
        if (!res.ok) {
          const err = new Error(
            `HTTP ${res.status}: ${text.slice(0, 220)}`
          ) as Error & { status?: number };
          err.status = res.status;
          throw err;
        }

        const parsedPayload = JSON.parse(text) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
          }>;
        };
        const rawText = (
          parsedPayload.candidates?.[0]?.content?.parts || []
        )
          .filter((p) => !p.thought && typeof p.text === "string")
          .map((p) => p.text || "")
          .join("")
          .trim();

        const cleaned = rawText
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();

        const out = JSON.parse(cleaned) as {
          results?: Array<{
            qId?: string;
            status?: string;
            issues?: Array<Record<string, unknown>>;
          }>;
        };

        const normalizedResults = (out.results || []).map((r) => {
          const cleanIssues: BilingualAuditIssue[] = (r.issues || []).map(
            (iss) => {
              const rawField = String(iss.field || "stem");
              const field: BilingualAuditIssue["field"] =
                rawField === "A" ||
                rawField === "B" ||
                rawField === "C" ||
                rawField === "D" ||
                rawField === "explanation" ||
                rawField === "stem"
                  ? rawField
                  : "general";
              const rawType = String(iss.type || "AMBIGUOUS_TRANSLATION");
              const type: BilingualAuditIssueType = VALID_ISSUE_TYPES.includes(
                rawType as BilingualAuditIssueType
              )
                ? (rawType as BilingualAuditIssueType)
                : "AMBIGUOUS_TRANSLATION";
              const severity: BilingualAuditIssue["severity"] =
                iss.severity === "CRITICAL" ? "CRITICAL" : "WARNING";
              return {
                field,
                type,
                severity,
                summary: String(iss.summary || "Semantic discrepancy detected."),
                ...(typeof iss.suggestedFixEn === "string" &&
                iss.suggestedFixEn.trim()
                  ? { suggestedFixEn: iss.suggestedFixEn.trim() }
                  : {}),
                ...(typeof iss.suggestedFixMl === "string" &&
                iss.suggestedFixMl.trim()
                  ? { suggestedFixMl: iss.suggestedFixMl.trim() }
                  : {}),
              };
            }
          );
          const status: BilingualAuditStatus = deriveStatusFromIssues(
            cleanIssues
          );
          return {
            qId: String(r.qId || ""),
            status,
            issues: cleanIssues,
          };
        });

        return { results: normalizedResults, modelUsed: modelName };
      } catch (err) {
        lastError = err;
        if (attempt === 0 && isTransientOverloadError(err)) {
          await sleep(TRANSIENT_RETRY_DELAY_MS);
          continue;
        }
        break;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("AI bilingual audit failed.");
}

export async function POST(request: NextRequest) {
  let body: AuditRequestBody;
  try {
    body = (await request.json()) as AuditRequestBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid audit request payload." },
      { status: 400 }
    );
  }

  if (body.role === "student") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Students cannot run bilingual audit endpoints." },
      { status: 403 }
    );
  }

  // Enforce institute & faculty course scoping when provided
  if (body.institute && body.courseId) {
    const scopedInst: Institute = {
      ...body.institute,
      ...(body.activeStaffId ? { activeStaffId: body.activeStaffId } : {}),
    };
    const allowedIds = new Set(
      getEffectiveEnabledExamIds(scopedInst, false).map((id) =>
        resolvePresetIdAlias(id)
      )
    );
    const normCourse = resolvePresetIdAlias(body.courseId);
    if (
      allowedIds.size > 0 &&
      !allowedIds.has(body.courseId) &&
      !allowedIds.has(normCourse) &&
      body.role !== "owner"
    ) {
      return NextResponse.json(
        {
          error: "COURSE_SCOPE_DENIED",
          message: "Course is outside your assigned faculty scope.",
        },
        { status: 403 }
      );
    }
  }

  const questions = Array.isArray(body.questions) ? body.questions : [];
  if (questions.length === 0) {
    return NextResponse.json({
      results: [],
      skippedCachedCount: 0,
      aiProcessedCount: 0,
      modelUsed: "deterministic",
    });
  }

  const force = Boolean(body.force);
  const deterministicMap = new Map<
    string,
    ReturnType<typeof runDeterministicParityCheck>
  >();
  const toVerifyWithAi: Array<{
    qId: string;
    stemEn: string;
    stemMl: string;
    optionsEn: string[];
    optionsMl: string[];
    correctAnswer: string;
    expEn: string;
    expMl: string;
  }> = [];

  let skippedCachedCount = 0;

  for (const q of questions) {
    const det = runDeterministicParityCheck(q, true);
    deterministicMap.set(q.id, det);
    const sides = resolveBilingualSides(q);
    if (!sides.isBilingual) {
      continue;
    }
    if (!force && q.parityAuditHash === det.hash && q.parityAuditStatus) {
      skippedCachedCount++;
      continue;
    }
    toVerifyWithAi.push({
      qId: q.id,
      stemEn: sides.stemEn,
      stemMl: sides.stemMl,
      optionsEn: sides.optsEn,
      optionsMl: sides.optsMl,
      correctAnswer: q.correctAnswer,
      expEn: sides.expEn,
      expMl: sides.expMl,
    });
  }

  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const aiMap = new Map<
    string,
    { status: BilingualAuditStatus; issues: BilingualAuditIssue[] }
  >();
  let usedModel = "deterministic";
  let partialError: string | undefined;

  if (geminiApiKey && toVerifyWithAi.length > 0) {
    // Stage-2 AI Deep Audit Gate (does NOT charge for cached hits or pure Stage-1 ₹0 checks)
    const flagGate = await assertFeatureEnabled(
      body.institute?.id,
      "bilingualDeepAudit",
      body.institute,
      true
    );
    if (!flagGate.ok) {
      return NextResponse.json(
        {
          error: flagGate.error,
          feature: "bilingualDeepAudit",
          upgradeHint: flagGate.upgradeHint,
          message: flagGate.message,
        },
        { status: flagGate.status }
      );
    }
    const quotaGate = await checkAndConsumeQuota(
      body.institute?.id,
      "aiAuditsRun",
      1,
      body.institute
    );
    if (!quotaGate.allowed) {
      return NextResponse.json(
        {
          error: quotaGate.error,
          metric: quotaGate.metric,
          used: quotaGate.used,
          limit: quotaGate.limit,
          message: quotaGate.message,
        },
        { status: quotaGate.status }
      );
    }

    const BATCH_SIZE = 8;
    for (let i = 0; i < toVerifyWithAi.length; i += BATCH_SIZE) {
      const batch = toVerifyWithAi.slice(i, i + BATCH_SIZE);
      try {
        const res = await callGeminiAuditBatch(geminiApiKey, batch);
        usedModel = res.modelUsed;
        for (const r of res.results) {
          if (r.qId) aiMap.set(r.qId, { status: r.status, issues: r.issues });
        }
      } catch (err) {
        partialError =
          err instanceof Error ? err.message : "AI audit batch failed";
        break;
      }
    }
  } else if (!geminiApiKey && toVerifyWithAi.length > 0) {
    partialError =
      "GEMINI_API_KEY not configured; returned deterministic parity checks only.";
  }

  const nowIso = new Date().toISOString();
  const finalResults = questions.map((q) => {
    const det = deterministicMap.get(q.id)!;
    const hash = computeBilingualHash(q);

    if (
      !force &&
      q.parityAuditHash === hash &&
      Array.isArray(q.parityAuditIssues) &&
      q.parityAuditStatus
    ) {
      return {
        qId: q.id,
        hash,
        status: deriveStatusFromIssues(q.parityAuditIssues, q.parityDismissed),
        issues: q.parityAuditIssues,
        auditedAt: q.parityAuditedAt || nowIso,
        source: "cached" as const,
      };
    }

    const aiOut = aiMap.get(q.id);
    const mergedIssues: BilingualAuditIssue[] = [...det.issues];
    if (aiOut) {
      for (const aiIss of aiOut.issues) {
        const dup = mergedIssues.some(
          (m) => m.field === aiIss.field && m.type === aiIss.type
        );
        if (!dup) mergedIssues.push(aiIss);
      }
    }

    return {
      qId: q.id,
      hash,
      status: deriveStatusFromIssues(mergedIssues, q.parityDismissed),
      issues: mergedIssues,
      auditedAt: nowIso,
      source: aiOut ? ("ai+deterministic" as const) : ("deterministic" as const),
    };
  });

  return NextResponse.json({
    results: finalResults,
    skippedCachedCount,
    aiProcessedCount: aiMap.size,
    modelUsed: usedModel,
    ...(partialError ? { warning: partialError } : {}),
  });
}
