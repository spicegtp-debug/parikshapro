import { NextRequest, NextResponse } from "next/server";
import { fetchInstituteFromFirestore } from "@/lib/firestore-service";
import {
  repairEscapedLatexControlChars,
  sanitizeLatexText,
} from "@/lib/latex-sanitizer";
import { checkAndConsumeDemoQuota } from "@/lib/rate-limit";
import { evaluateTrialSubscription } from "@/lib/trial";
import {
  ExamLanguage,
  InstituteSubscription,
  NoteComparisonTable,
  NoteExamTag,
  NoteFormulaItem,
  NoteGlossaryItem,
  NoteMnemonicItem,
  NotePoint,
  NoteSubtopic,
  NoteTimelineItem,
  NoteTopic,
} from "@/types/schema";

export const maxDuration = 60;

const GEMINI_ORGANIZE_MODEL = "gemini-3.5-flash-lite";
const ORGANIZE_TIMEOUT_MS = 45_000;

const VALID_EXAM_TAGS: NoteExamTag[] = [
  "Kerala PSC",
  "SCERT",
  "NEET",
  "KEAM",
  "Plus Two PCM",
  "General",
];

interface OrganizePayload {
  pages?: Array<{ pageIndex: number; text: string }>;
  titleHint?: string;
  subjectHint?: string;
  examTagsHint?: NoteExamTag[];
  language?: ExamLanguage;
  instituteId?: string;
  email?: string;
  subscription?: Partial<InstituteSubscription>;
}

interface GeminiRestResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
  };
}

function escapeInvalidJsonBackslashes(jsonStr: string): string {
  return jsonStr.replace(/\\([^"\\/bfnrtu])/g, "\\\\$1");
}

function parseJsonObjectSafe(rawText: string): Record<string, unknown> {
  let cleaned = rawText.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    cleaned = fenced[1].trim();
  }
  const attempts = [cleaned, escapeInvalidJsonBackslashes(cleaned)];
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = cleaned.slice(firstBrace, lastBrace + 1);
    attempts.push(sliced, escapeInvalidJsonBackslashes(sliced));
  }

  for (const candidate of attempts) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }
  throw new Error("Model response did not contain a valid JSON object.");
}

function cleanStr(val: unknown): string {
  if (typeof val !== "string") return "";
  return sanitizeLatexText(repairEscapedLatexControlChars(val.trim()));
}

function normalizePageRef(raw: unknown, fallbackPageCount: number): string {
  const txt = typeof raw === "string" ? raw.trim() : "";
  const match = txt.match(/(\d+)/);
  if (match) {
    const n = Math.max(1, Math.min(fallbackPageCount, Number(match[1])));
    return `P.${n}`;
  }
  return "P.1";
}

function normalizeExamTags(
  rawTags: unknown,
  fallbackHints?: NoteExamTag[]
): NoteExamTag[] {
  const picked: NoteExamTag[] = [];
  if (Array.isArray(rawTags)) {
    for (const item of rawTags) {
      const val = String(item || "").trim();
      const matched = VALID_EXAM_TAGS.find(
        (tag) => tag.toLowerCase() === val.toLowerCase()
      );
      if (matched && !picked.includes(matched)) {
        picked.push(matched);
      }
    }
  }
  if (picked.length > 0) return picked;
  if (Array.isArray(fallbackHints) && fallbackHints.length > 0) {
    return fallbackHints.filter((t) => VALID_EXAM_TAGS.includes(t));
  }
  return ["General"];
}

export async function POST(request: NextRequest) {
  let payload: OrganizePayload;
  try {
    payload = (await request.json()) as OrganizePayload;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid request payload." },
      { status: 400 }
    );
  }

  let subscriptionToCheck = payload.subscription;
  let resolvedEmail = payload.email;
  if (payload.instituteId) {
    const cloudInst = await fetchInstituteFromFirestore(payload.instituteId);
    if (cloudInst?.subscription) {
      subscriptionToCheck = cloudInst.subscription;
      resolvedEmail = cloudInst.email || resolvedEmail;
    }
  }
  if (subscriptionToCheck) {
    const gate = evaluateTrialSubscription(
      subscriptionToCheck,
      new Date(),
      resolvedEmail
    );
    if (gate.isLocked) {
      return NextResponse.json(
        {
          error: "TRIAL_EXPIRED",
          message:
            gate.reason ||
            "Your 3-day free trial or usage limit has expired. Please upgrade to continue.",
        },
        { status: 403 }
      );
    }
  }

  const validPages = Array.isArray(payload.pages)
    ? payload.pages
        .map((p, idx) => ({
          pageIndex:
            typeof p?.pageIndex === "number" && p.pageIndex >= 0
              ? Math.floor(p.pageIndex)
              : idx,
          text: typeof p?.text === "string" ? p.text.trim() : "",
        }))
        .filter((p) => p.text.length > 0)
    : [];

  if (validPages.length === 0) {
    return NextResponse.json(
      {
        error: "MISSING_PAGES",
        message: "At least one extracted page with text is required to organize.",
      },
      { status: 400 }
    );
  }

  const rateLimit = await checkAndConsumeDemoQuota(request, {
    instituteId: payload.instituteId,
    email: resolvedEmail || payload.email,
    subscription: subscriptionToCheck,
    isOcrOnly: false,
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: "DEMO_RATE_LIMIT",
        rateLimited: true,
        retryAfterSeconds: rateLimit.retryAfterSeconds,
        message: rateLimit.message,
      },
      { status: 429 }
    );
  }

  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiApiKey) {
    return NextResponse.json(
      {
        error: "MISSING_API_KEY",
        message:
          "Organization failed (HTTP 503): GEMINI_API_KEY is not configured on the server.",
      },
      { status: 503 }
    );
  }

  const language: ExamLanguage = payload.language || "Bilingual";
  const pageCount = validPages.length;
  const combinedPagesText = validPages
    .map((p, i) => `--- PAGE ${i + 1} ---\n${p.text.slice(0, 4500)}`)
    .join("\n\n")
    .slice(0, 26000);

  const languageRule =
    language === "Malayalam"
      ? "Write headings and notes in pure Malayalam Unicode (മലയാളം), preserving essential English technical terms in parentheses where helpful."
      : language === "Bilingual"
      ? "Preserve Malayalam and English terminology cleanly (include Malayalam-English glossary definitions where both appear in the source)."
      : language === "Tamil"
      ? "Write headings and notes in Tamil Unicode, preserving English technical terms where helpful."
      : "Write clear academic English notes while preserving exact terms from the scanned source.";

  const prompt = `You are ParikshaPro Knowledge Architect. Synthesize ALL scanned pages into ONE deeply organized study document JSON.
STRICT GROUNDING RULES:
1. Base EVERY point, timeline date, glossary term, formula, and comparison table STRICTLY on the provided pages ONLY.
2. Tag EVERY point, timeline item, glossary item, formula, and comparison table with exact "pageRef" (e.g., "P.1", "P.2") pointing to the page where that fact appeared.
3. Mark key exam-critical facts with "highYield": true (roughly 30-45% of points).
4. Keep "mnemonics" strictly for optional memory hooks and ALWAYS include "isAiTip": true so teachers see they are AI study tips separated from source facts.
5. Format math equations/units in KaTeX $...$ and chemical formulas/reactions in $\\ce{...}$. Double-escape JSON backslashes (\\\\frac, \\\\ce).
6. ${languageRule}
7. Allowed examTags ONLY: ["Kerala PSC", "SCERT", "NEET", "KEAM", "Plus Two PCM", "General"].
${payload.titleHint ? `Title hint: ${payload.titleHint}\n` : ""}${
    payload.subjectHint ? `Subject hint: ${payload.subjectHint}\n` : ""
  }
Return ONLY raw JSON matching this exact structure:
{
  "title": "Concise chapter/unit title",
  "subject": "Subject name (e.g. Physics / Modern History / Biology)",
  "examTags": ["Kerala PSC"],
  "topics": [
    {
      "id": "topic-1",
      "heading": "Main Topic Heading",
      "subtopics": [
        {
          "heading": "Subtopic Heading",
          "points": [
            { "text": "Concise crisp exam point with $...$ or $\\\\ce{...}$ if needed", "pageRef": "P.1", "highYield": true }
          ]
        }
      ]
    }
  ],
  "timeline": [
    { "yearOrDate": "1888", "event": "Event name", "significance": "Exam relevance", "pageRef": "P.1" }
  ],
  "glossary": [
    { "term": "Term (ML / EN)", "definition": "Exact concise definition from source", "pageRef": "P.2" }
  ],
  "formulas": [
    { "label": "Formula / Law Name", "latex": "$$x = \\\\frac{-b \\\\pm \\\\sqrt{b^2-4ac}}{2a}$$", "variablesNote": "Meaning of symbols and SI units", "pageRef": "P.2" }
  ],
  "comparisonTables": [
    { "title": "Comparison Title", "headers": ["Aspect", "Item A", "Item B"], "rows": [["Row 1", "...", "..."]], "pageRef": "P.1" }
  ],
  "mnemonics": [
    { "tip": "Short memory acronym or recall hook", "linkedTopic": "Main Topic Heading", "isAiTip": true }
  ]
}

If a section (e.g. timeline or formulas or comparisonTables) has no relevant content in the scanned pages, return [] for that array — never fabricate fake dates or formulas.

SOURCE PAGES:
${combinedPagesText}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_ORGANIZE_MODEL}:generateContent?key=${encodeURIComponent(
    geminiApiKey
  )}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ORGANIZE_TIMEOUT_MS);

  try {
    const runFetch = async (includeThinkingConfig: boolean) => {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
            maxOutputTokens: 6500,
            ...(includeThinkingConfig
              ? { thinkingConfig: { thinkingLevel: "low" } }
              : {}),
          },
        }),
      });
      const rawText = await res.text();
      let parsed: GeminiRestResponse | null = null;
      try {
        parsed = rawText ? (JSON.parse(rawText) as GeminiRestResponse) : null;
      } catch {
        parsed = null;
      }
      return { res, rawText, parsed };
    };

    let attempt = await runFetch(true);
    if (
      attempt.res.status === 400 &&
      /thinking/i.test(attempt.parsed?.error?.message || attempt.rawText)
    ) {
      attempt = await runFetch(false);
    }

    if (attempt.res.status === 429) {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          rateLimited: true,
          retryAfterSeconds: 8,
          message:
            attempt.parsed?.error?.message ||
            "High demand right now — please wait a few seconds and retry Organize Notes.",
        },
        { status: 429 }
      );
    }

    if (!attempt.res.ok) {
      const msg =
        attempt.parsed?.error?.message ||
        attempt.rawText.slice(0, 240) ||
        `HTTP ${attempt.res.status}`;
      console.error("[/api/segregate/organize] Error:", msg);
      return NextResponse.json(
        {
          error: "ORGANIZE_FAILED",
          message: `Note segregation failed (HTTP ${attempt.res.status}): ${msg}`,
        },
        { status: attempt.res.status >= 400 ? attempt.res.status : 502 }
      );
    }

    const parts = attempt.parsed?.candidates?.[0]?.content?.parts || [];
    const rawJsonText = parts
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("")
      .trim();

    if (!rawJsonText) {
      throw new Error("Model returned an empty response.");
    }

    const obj = parseJsonObjectSafe(rawJsonText);

    const topics: NoteTopic[] = Array.isArray(obj.topics)
      ? obj.topics
          .map((rawTopic, tIdx): NoteTopic | null => {
            const t = rawTopic as Record<string, unknown> | null;
            if (!t) return null;
            const heading = cleanStr(t.heading) || `Topic ${tIdx + 1}`;
            const subtopics: NoteSubtopic[] = Array.isArray(t.subtopics)
              ? t.subtopics
                  .map((rawSub, sIdx): NoteSubtopic | null => {
                    const s = rawSub as Record<string, unknown> | null;
                    if (!s) return null;
                    const subHeading =
                      cleanStr(s.heading) || `Section ${sIdx + 1}`;
                    const points: NotePoint[] = Array.isArray(s.points)
                      ? s.points
                          .map((rawPt, pIdx): NotePoint | null => {
                            const pt = rawPt as Record<string, unknown> | null;
                            if (!pt) return null;
                            const text = cleanStr(pt.text);
                            if (!text) return null;
                            return {
                              id: `pt-${tIdx + 1}-${sIdx + 1}-${pIdx + 1}`,
                              text,
                              pageRef: normalizePageRef(pt.pageRef, pageCount),
                              highYield: Boolean(pt.highYield),
                            };
                          })
                          .filter((x): x is NotePoint => x !== null)
                      : [];
                    if (points.length === 0) return null;
                    return {
                      id: `sub-${tIdx + 1}-${sIdx + 1}`,
                      heading: subHeading,
                      points,
                    };
                  })
                  .filter((x): x is NoteSubtopic => x !== null)
              : [];

            if (subtopics.length === 0) return null;
            return {
              id:
                typeof t.id === "string" && t.id.trim()
                  ? t.id.trim()
                  : `topic-${tIdx + 1}`,
              heading,
              subtopics,
            };
          })
          .filter((x): x is NoteTopic => x !== null)
      : [];

    if (topics.length === 0) {
      throw new Error("Could not extract structured topics from the provided pages.");
    }

    const timeline: NoteTimelineItem[] = Array.isArray(obj.timeline)
      ? obj.timeline
          .map((item, idx): NoteTimelineItem | null => {
            const rec = item as Record<string, unknown> | null;
            if (!rec) return null;
            const yearOrDate = cleanStr(rec.yearOrDate);
            const event = cleanStr(rec.event);
            if (!yearOrDate || !event) return null;
            return {
              id: `tl-${idx + 1}`,
              yearOrDate,
              event,
              significance: cleanStr(rec.significance),
              pageRef: normalizePageRef(rec.pageRef, pageCount),
            };
          })
          .filter((x): x is NoteTimelineItem => x !== null)
      : [];

    const glossary: NoteGlossaryItem[] = Array.isArray(obj.glossary)
      ? obj.glossary
          .map((item, idx): NoteGlossaryItem | null => {
            const rec = item as Record<string, unknown> | null;
            if (!rec) return null;
            const term = cleanStr(rec.term);
            const definition = cleanStr(rec.definition);
            if (!term || !definition) return null;
            return {
              id: `gl-${idx + 1}`,
              term,
              definition,
              pageRef: normalizePageRef(rec.pageRef, pageCount),
            };
          })
          .filter((x): x is NoteGlossaryItem => x !== null)
      : [];

    const formulas: NoteFormulaItem[] = Array.isArray(obj.formulas)
      ? obj.formulas
          .map((item, idx): NoteFormulaItem | null => {
            const rec = item as Record<string, unknown> | null;
            if (!rec) return null;
            const label = cleanStr(rec.label);
            const latex = cleanStr(rec.latex);
            if (!label || !latex) return null;
            return {
              id: `fm-${idx + 1}`,
              label,
              latex,
              variablesNote: cleanStr(rec.variablesNote),
              pageRef: normalizePageRef(rec.pageRef, pageCount),
            };
          })
          .filter((x): x is NoteFormulaItem => x !== null)
      : [];

    const comparisonTables: NoteComparisonTable[] = Array.isArray(
      obj.comparisonTables
    )
      ? obj.comparisonTables
          .map((item, idx): NoteComparisonTable | null => {
            const rec = item as Record<string, unknown> | null;
            if (!rec) return null;
            const title = cleanStr(rec.title);
            const headers = Array.isArray(rec.headers)
              ? rec.headers.map((h) => cleanStr(h)).filter(Boolean)
              : [];
            const rows = Array.isArray(rec.rows)
              ? rec.rows
                  .map((r) =>
                    Array.isArray(r) ? r.map((cell) => cleanStr(cell)) : []
                  )
                  .filter((r) => r.length > 0)
              : [];
            if (!title || headers.length === 0 || rows.length === 0) return null;
            return {
              id: `tbl-${idx + 1}`,
              title,
              headers,
              rows,
              pageRef: normalizePageRef(rec.pageRef, pageCount),
            };
          })
          .filter((x): x is NoteComparisonTable => x !== null)
      : [];

    const mnemonics: NoteMnemonicItem[] = Array.isArray(obj.mnemonics)
      ? obj.mnemonics
          .map((item, idx): NoteMnemonicItem | null => {
            const rec = item as Record<string, unknown> | null;
            if (!rec) return null;
            const tip = cleanStr(rec.tip);
            if (!tip) return null;
            return {
              id: `mn-${idx + 1}`,
              tip,
              linkedTopic: cleanStr(rec.linkedTopic) || topics[0]?.heading || "",
              isAiTip: true,
            };
          })
          .filter((x): x is NoteMnemonicItem => x !== null)
      : [];

    return NextResponse.json({
      title:
        cleanStr(obj.title) ||
        cleanStr(payload.titleHint) ||
        `Segregated Study Notes (${pageCount} Pages)`,
      subject:
        cleanStr(obj.subject) || cleanStr(payload.subjectHint) || "General",
      examTags: normalizeExamTags(obj.examTags, payload.examTagsHint),
      language,
      pageCount,
      topics,
      timeline,
      glossary,
      formulas,
      comparisonTables,
      mnemonics,
      model: GEMINI_ORGANIZE_MODEL,
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    console.error("[/api/segregate/organize] Exception:", err);
    return NextResponse.json(
      {
        error: isTimeout ? "ORGANIZE_TIMEOUT" : "ORGANIZE_FAILED",
        message: isTimeout
          ? "Organizing notes timed out after 45s. Please try again."
          : err instanceof Error
          ? err.message
          : "Failed to segregate notes.",
      },
      { status: isTimeout ? 504 : 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
