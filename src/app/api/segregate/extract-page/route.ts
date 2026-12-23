import { NextRequest, NextResponse } from "next/server";
import { stripBase64Prefix } from "@/lib/gemini";
import { sanitizeLatexText } from "@/lib/latex-sanitizer";
import { assessOcrTextQuality } from "@/lib/ocr-quality";
import { checkAndConsumeDemoQuota } from "@/lib/rate-limit";
import { ExamLanguage, InstituteSubscription } from "@/types/schema";

export const maxDuration = 60;

const GEMINI_EXTRACT_MODEL = "gemini-3.5-flash-lite";
const EXTRACT_TIMEOUT_MS = 20_000;

interface ExtractPagePayload {
  imageBase64?: string;
  mimeType?: string;
  pageIndex?: number;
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

export async function POST(request: NextRequest) {
  let payload: ExtractPagePayload;
  try {
    payload = (await request.json()) as ExtractPagePayload;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Invalid request payload." },
      { status: 400 }
    );
  }

  const pageIndex =
    typeof payload.pageIndex === "number" && payload.pageIndex >= 0
      ? Math.floor(payload.pageIndex)
      : 0;
  const rawBase64 = typeof payload.imageBase64 === "string" ? payload.imageBase64 : "";
  const cleanBase64 = stripBase64Prefix(rawBase64);
  if (!cleanBase64) {
    return NextResponse.json(
      {
        error: "MISSING_IMAGE",
        message: `Page ${pageIndex + 1} image data is missing.`,
      },
      { status: 400 }
    );
  }

  const mimeType =
    payload.mimeType === "image/png" || payload.mimeType === "image/webp"
      ? payload.mimeType
      : "image/jpeg";

  const quota = await checkAndConsumeDemoQuota(request, {
    instituteId: payload.instituteId,
    email: payload.email,
    subscription: payload.subscription,
    isOcrOnly: true,
  });
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: "DEMO_RATE_LIMIT",
        rateLimited: true,
        retryAfterSeconds: quota.retryAfterSeconds,
        message: quota.message,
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
          "Page extraction failed (HTTP 503): GEMINI_API_KEY is not configured on the server.",
      },
      { status: 503 }
    );
  }

  const language: ExamLanguage = payload.language || "Bilingual";
  const langInstruction =
    language === "Malayalam"
      ? "Preserve exact Malayalam Unicode script (മലയാളം) and English technical terms as printed."
      : language === "Tamil"
      ? "Preserve exact Tamil Unicode script and English technical terms as printed."
      : "Preserve exact English and Malayalam/regional terminology as printed.";

  const prompt = `Extract ALL readable text verbatim from Page ${
    pageIndex + 1
  } of this textbook/study note image.
STRICT RULES:
1. Transcribe ONLY what is visibly written/printed on the page. Never invent, summarize, or repeat lines.
2. ${langInstruction}
3. Preserve headings (with ##), bullet lists (with -), and tables (with | col |).
4. Format mathematical equations, fractions, powers, roots, and scientific units using KaTeX $...$ (inline) or $$...$$ (display), and chemical formulas/reactions using $\\ce{...}$.
5. Output plain extracted text only (no commentary or code fences).`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_EXTRACT_MODEL}:generateContent?key=${encodeURIComponent(
    geminiApiKey
  )}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EXTRACT_TIMEOUT_MS);

  try {
    const runRequest = async (includeThinkingConfig: boolean) => {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: cleanBase64 } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 3000,
            ...(includeThinkingConfig
              ? { thinkingConfig: { thinkingLevel: "minimal" } }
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

    let attempt = await runRequest(true);
    if (
      attempt.res.status === 400 &&
      /thinking/i.test(attempt.parsed?.error?.message || attempt.rawText)
    ) {
      attempt = await runRequest(false);
    }

    if (attempt.res.status === 429) {
      const retryAfter = attempt.res.headers.get("retry-after") || "4";
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          rateLimited: true,
          pageIndex,
          retryAfterSeconds: Number(retryAfter) || 4,
          message:
            attempt.parsed?.error?.message ||
            "Gemini free-tier rate limit reached for this page.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(Number(retryAfter) || 4) },
        }
      );
    }

    if (!attempt.res.ok) {
      const msg =
        attempt.parsed?.error?.message ||
        attempt.rawText.slice(0, 240) ||
        `HTTP ${attempt.res.status}`;
      console.error(
        `[/api/segregate/extract-page] Page ${pageIndex + 1} error:`,
        msg
      );
      return NextResponse.json(
        {
          error: "EXTRACT_FAILED",
          pageIndex,
          message: `Page ${pageIndex + 1} scan failed (HTTP ${
            attempt.res.status
          }): ${msg}`,
        },
        { status: attempt.res.status >= 400 ? attempt.res.status : 502 }
      );
    }

    const parts = attempt.parsed?.candidates?.[0]?.content?.parts || [];
    const rawExtracted = parts
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("\n")
      .trim();

    const cleanedText = sanitizeLatexText(rawExtracted);
    const quality = assessOcrTextQuality(cleanedText);

    return NextResponse.json({
      pageIndex,
      extractedText: cleanedText,
      quality,
      model: GEMINI_EXTRACT_MODEL,
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    console.error(
      `[/api/segregate/extract-page] Page ${pageIndex + 1} exception:`,
      err
    );
    return NextResponse.json(
      {
        error: isTimeout ? "EXTRACT_TIMEOUT" : "EXTRACT_EXCEPTION",
        pageIndex,
        message: isTimeout
          ? `Page ${pageIndex + 1} timed out after 20s. Please retry.`
          : err instanceof Error
          ? err.message
          : `Failed to extract Page ${pageIndex + 1}.`,
      },
      { status: isTimeout ? 504 : 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
