import { SarvamAIClient, SarvamAIError, SarvamAITimeoutError } from "sarvamai";
import { stripBase64Prefix } from "@/lib/gemini";
import { ExamLanguage } from "@/types/schema";

export interface OcrImageInput {
  data: string;
  mimeType: string;
  fileName?: string;
}

export interface ZeroCostOcrResult {
  extractedText: string;
  modelUsed: string;
  ocrEngine: string;
}

export type SarvamContentType = "printed" | "handwritten" | "mixed";

const GEMINI_OCR_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models";
const OCR_SPACE_ENDPOINT = "https://api.ocr.space/parse/image";

const SARVAM_TIMEOUT_MS = 20000;
const GEMINI_OCR_TIMEOUT_MS = 15000;
const OCR_SPACE_TIMEOUT_MS = 15000;
const OCR_SPACE_MAX_BYTES = 1024 * 1024;

function withRemainingTimeout(deadlineMs: number): AbortSignal {
  const remaining = Math.max(500, deadlineMs - Date.now());
  return AbortSignal.timeout(remaining);
}

function getSarvamLanguageCode(
  language: ExamLanguage,
  categoryId?: string
): string {
  if (language === "English") return "en-IN";
  if (language === "Tamil" || categoryId === "tamil-nadu") return "ta-IN";
  return "ml-IN";
}

function cleanBlockTextForPlainOutput(raw: string): string {
  // Convert HTML table markup returned by Sarvam blocks into legible lines,
  // and strip extraneous markdown/HTML formatting noise while keeping words/lines intact.
  const withTables = raw
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<\/(td|th)>/gi, " | ")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

  return withTables
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/\s*\|\s*\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function makeHttpError(
  message: string,
  status: number
): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

/**
 * Primary OCR using official `sarvamai` SDK (`client.docAi.parse` -> `getStatus` -> `getResults`).
 * Polls every 1s with a hard 20s timeout; falls back cleanly on 402/timeout/error.
 */
async function runSarvamVisionOcr({
  apiKey,
  attachedFiles,
  language,
  categoryId,
  contentType = "mixed",
}: {
  apiKey: string;
  attachedFiles: OcrImageInput[];
  language: ExamLanguage;
  categoryId?: string;
  contentType?: SarvamContentType;
}): Promise<ZeroCostOcrResult> {
  const deadlineMs = Date.now() + SARVAM_TIMEOUT_MS;
  const controller = new AbortController();
  const hardTimer = setTimeout(
    () => controller.abort(new Error("Sarvam Vision OCR timed out after 20s.")),
    SARVAM_TIMEOUT_MS
  );

  try {
    const client = new SarvamAIClient({
      apiSubscriptionKey: apiKey,
      timeoutInSeconds: 20,
      maxRetries: 0,
    });

    const uploadFiles = attachedFiles.map((f, idx) => {
      const cleanB64 = stripBase64Prefix(f.data);
      return {
        data: Buffer.from(cleanB64, "base64"),
        filename: f.fileName || `crop-${idx + 1}.jpg`,
        contentType: f.mimeType || "image/jpeg",
      };
    });

    const startRes = await client.docAi.parse(
      {
        file: uploadFiles,
        language: getSarvamLanguageCode(language, categoryId),
        output_format: "md",
        content_type: contentType,
        model: "sarvam-vision-v1",
      },
      {
        maxRetries: 0,
        timeoutInSeconds: 20,
        abortSignal: controller.signal,
      }
    );

    const jobId = startRes.job_id;
    let status = String(startRes.status || "pending").toLowerCase();

    while (
      status !== "completed" &&
      status !== "partially_completed" &&
      status !== "failed" &&
      status !== "rejected"
    ) {
      if (Date.now() >= deadlineMs) {
        throw makeHttpError("Sarvam Vision OCR timed out after 20s.", 504);
      }
      const sleepMs = Math.min(1000, Math.max(150, deadlineMs - Date.now()));
      await new Promise((resolve) => setTimeout(resolve, sleepMs));

      const statusRes = await client.docAi.getStatus(jobId, undefined, {
        maxRetries: 0,
        timeoutInSeconds: 10,
        abortSignal: controller.signal,
      });
      status = String(statusRes.status || "").toLowerCase();

      if (status === "failed" || status === "rejected") {
        const failDetail =
          statusRes.error?.message ||
          statusRes.error?.code ||
          "Document parse failed.";
        throw makeHttpError(`Sarvam Vision job ${status}: ${failDetail}`, 422);
      }
    }

    if (status !== "completed" && status !== "partially_completed") {
      throw makeHttpError("Sarvam Vision OCR timed out after 20s.", 504);
    }

    const results = await client.docAi.getResults(
      jobId,
      { format: "json" },
      {
        maxRetries: 0,
        timeoutInSeconds: 10,
        abortSignal: controller.signal,
      }
    );

    const extractedParts: string[] = [];
    if (results.type === "digitise" && Array.isArray(results.documents)) {
      for (const docItem of results.documents) {
        const pages = docItem.pages || [];
        for (const page of pages) {
          const blocks = [...(page.blocks || [])].sort(
            (a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0)
          );
          const pageLines = blocks
            .map((b) => (b.text ? cleanBlockTextForPlainOutput(b.text) : ""))
            .filter(Boolean);
          if (pageLines.length > 0) {
            extractedParts.push(pageLines.join("\n"));
          }
        }
      }
    }

    const extractedText = extractedParts.join("\n\n").trim();
    if (!extractedText) {
      throw makeHttpError("No readable text found in selected crop.", 422);
    }

    return {
      extractedText,
      modelUsed: "sarvam-vision-v1",
      ocrEngine: "Sarvam Vision",
    };
  } catch (err) {
    if (err instanceof SarvamAITimeoutError || controller.signal.aborted) {
      throw makeHttpError("Sarvam Vision OCR timed out after 20s.", 504);
    }
    if (err instanceof SarvamAIError) {
      const status = err.statusCode || 502;
      throw makeHttpError(
        `Sarvam Vision (HTTP ${status}): ${err.message}`,
        status
      );
    }
    if (err instanceof Error) {
      const withStatus = err as Error & { status?: number };
      throw makeHttpError(
        withStatus.status
          ? err.message
          : `Sarvam Vision failed: ${err.message}`,
        withStatus.status || 502
      );
    }
    throw makeHttpError("Sarvam Vision failed.", 502);
  } finally {
    clearTimeout(hardTimer);
  }
}

function buildVerbatimGeminiOcrPrompt(
  language: ExamLanguage,
  categoryId?: string
): string {
  const usesMalayalam =
    language === "Malayalam" ||
    (language === "Bilingual" && categoryId !== "tamil-nadu");
  return `Perform strict verbatim OCR on the attached cropped image(s). Transcribe ONLY the exact printed or handwritten text visible in the image(s) line by line. Do NOT summarize, translate, answer questions, invent words, or repeat lines. If no readable text is visible, respond with exactly: NO_READABLE_TEXT${
    usesMalayalam
      ? " Keep Malayalam script (മലയാളം) exact; never substitute Hindi or other Indian scripts."
      : ""
  }`;
}

/**
 * Instant Free Backup OCR via Gemini:
 * Calls gemini-3.5-flash-lite (thinkingLevel: "minimal") first, falling back once to
 * gemini-3.8-flash (thinkingLevel: "low") only on error. Strictly omits thinkingBudget and topK.
 * Enforces a hard 15s timeout with no silent retry loops.
 */
async function runGeminiFreeOcr({
  apiKey,
  attachedFiles,
  language,
  categoryId,
}: {
  apiKey: string;
  attachedFiles: OcrImageInput[];
  language: ExamLanguage;
  categoryId?: string;
}): Promise<ZeroCostOcrResult> {
  const deadlineMs = Date.now() + GEMINI_OCR_TIMEOUT_MS;
  const ocrPrompt = buildVerbatimGeminiOcrPrompt(language, categoryId);
  const models: Array<{
    model: "gemini-3.5-flash-lite" | "gemini-3.8-flash";
    thinkingLevel: "minimal" | "low";
    label: string;
  }> = [
    {
      model: "gemini-3.5-flash-lite",
      thinkingLevel: "minimal",
      label: "Gemini Flash-Lite",
    },
    {
      model: "gemini-3.8-flash",
      thinkingLevel: "low",
      label: "Gemini 3.8 Flash",
    },
  ];

  let lastError: (Error & { status?: number }) | null = null;

  for (const cfg of models) {
    if (Date.now() >= deadlineMs) {
      throw makeHttpError("Gemini Flash-Lite OCR timed out after 15s.", 504);
    }

    try {
      const response = await fetch(
        `${GEMINI_OCR_ENDPOINT}/${cfg.model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  ...attachedFiles.map((f) => ({
                    inlineData: {
                      mimeType: f.mimeType || "image/jpeg",
                      data: stripBase64Prefix(f.data),
                    },
                  })),
                  { text: ocrPrompt },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.05,
              maxOutputTokens: 2048,
              thinkingConfig: {
                thinkingLevel: cfg.thinkingLevel,
              },
            },
          }),
          signal: withRemainingTimeout(deadlineMs),
        }
      );

      const rawText = await response.text();
      let parsed: {
        error?: { code?: number; message?: string; status?: string };
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      } = {};
      if (rawText) {
        try {
          parsed = JSON.parse(rawText) as typeof parsed;
        } catch {
          parsed = {};
        }
      }

      if (!response.ok) {
        const msg =
          parsed.error?.message ||
          rawText.slice(0, 240) ||
          `HTTP ${response.status}`;
        throw makeHttpError(
          `${cfg.label} (HTTP ${response.status}): ${msg}`,
          response.status
        );
      }

      const parts = parsed.candidates?.[0]?.content?.parts || [];
      const extractedText = parts
        .filter((p) => !p.thought && typeof p.text === "string")
        .map((p) => p.text || "")
        .join("")
        .trim();

      if (!extractedText || extractedText === "NO_READABLE_TEXT") {
        throw makeHttpError("No readable text found in selected crop.", 422);
      }

      return {
        extractedText,
        modelUsed: cfg.model,
        ocrEngine: cfg.label,
      };
    } catch (err) {
      const typedErr =
        err instanceof Error
          ? (err as Error & { status?: number })
          : makeHttpError(`${cfg.label} OCR failed.`, 502);
      if (typedErr.name === "TimeoutError" || typedErr.name === "AbortError") {
        typedErr.status = 504;
      }
      lastError = typedErr;
      console.error(`[ZeroCostOCR] ${cfg.label} error:`, typedErr);
      if (typedErr.status === 422 || typedErr.status === 504) {
        throw typedErr;
      }
    }
  }

  throw lastError || makeHttpError("Gemini Flash-Lite OCR failed.", 502);
}

/**
 * Optional Backup OCR: OCR.space (`OCREngine=3`, `language=auto`, payload <= 1 MB).
 */
async function runOcrSpace({
  apiKey,
  attachedFiles,
}: {
  apiKey: string;
  attachedFiles: OcrImageInput[];
}): Promise<ZeroCostOcrResult> {
  const deadlineMs = Date.now() + OCR_SPACE_TIMEOUT_MS;
  const parts: string[] = [];

  for (let i = 0; i < attachedFiles.length; i++) {
    if (Date.now() >= deadlineMs) {
      throw makeHttpError("OCR.space timed out after 15s.", 504);
    }

    const fileItem = attachedFiles[i];
    const cleanB64 = stripBase64Prefix(fileItem.data);
    const approxBytes = Math.floor((cleanB64.length * 3) / 4);
    if (approxBytes > OCR_SPACE_MAX_BYTES) {
      throw makeHttpError(
        `OCR.space E3 (HTTP 413): cutout #${i + 1} (${Math.round(
          approxBytes / 1024
        )} KB) exceeds 1 MB limit.`,
        413
      );
    }

    const form = new FormData();
    form.append("apikey", apiKey);
    form.append(
      "base64Image",
      `data:${fileItem.mimeType || "image/jpeg"};base64,${cleanB64}`
    );
    form.append("OCREngine", "3");
    form.append("language", "auto");

    const response = await fetch(OCR_SPACE_ENDPOINT, {
      method: "POST",
      headers: {
        apikey: apiKey,
      },
      body: form,
      signal: withRemainingTimeout(deadlineMs),
    });

    const rawText = await response.text();
    let json: {
      IsErroredOnProcessing?: boolean;
      ErrorMessage?: string[] | string;
      ErrorDetails?: string;
      ParsedResults?: Array<{ ParsedText?: string }>;
    } = {};
    if (rawText) {
      try {
        json = JSON.parse(rawText) as typeof json;
      } catch {
        json = {};
      }
    }

    if (!response.ok) {
      throw makeHttpError(
        `OCR.space E3 (HTTP ${response.status}): ${rawText.slice(0, 220)}`,
        response.status
      );
    }

    if (json.IsErroredOnProcessing) {
      const errMsg = Array.isArray(json.ErrorMessage)
        ? json.ErrorMessage.join("; ")
        : json.ErrorMessage || json.ErrorDetails || "OCR processing failed.";
      throw makeHttpError(`OCR.space E3 (HTTP 422): ${errMsg}`, 422);
    }

    const pageTexts = (json.ParsedResults || [])
      .map((r) => (r.ParsedText || "").trim())
      .filter(Boolean);
    if (pageTexts.length > 0) {
      parts.push(pageTexts.join("\n"));
    }
  }

  const extractedText = parts.join("\n\n").trim();
  if (!extractedText) {
    throw makeHttpError("No readable text found in selected crop.", 422);
  }

  return {
    extractedText,
    modelUsed: "ocr-space-e3",
    ocrEngine: "OCR.space E3",
  };
}

/**
 * Zero-Cost Hybrid OCR Pipeline:
 *   1. Primary (SARVAM_API_KEY): Sarvam Document AI Parse (`sarvam-vision-v1`, 20s timeout)
 *   2. Instant Free Backup (GEMINI_API_KEY): `gemini-3.5-flash-lite` (15s timeout, no thinkingBudget)
 *   3. Optional Backup (OCR_SPACE_API_KEY): OCR.space (`OCREngine=3`, <= 1 MB)
 */
export async function runZeroCostOcr({
  attachedFiles,
  language,
  categoryId,
  contentType = "mixed",
}: {
  attachedFiles: OcrImageInput[];
  language: ExamLanguage;
  categoryId?: string;
  contentType?: SarvamContentType;
}): Promise<ZeroCostOcrResult> {
  const sarvamKey = process.env.SARVAM_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const ocrSpaceKey = process.env.OCR_SPACE_API_KEY?.trim();

  if (!sarvamKey && !geminiKey && !ocrSpaceKey) {
    throw makeHttpError(
      "No OCR API key is configured. Set SARVAM_API_KEY or GEMINI_API_KEY (free tier).",
      503
    );
  }

  const failureReasons: string[] = [];
  let lastStatus = 502;

  if (sarvamKey) {
    try {
      return await runSarvamVisionOcr({
        apiKey: sarvamKey,
        attachedFiles,
        language,
        categoryId,
        contentType,
      });
    } catch (err) {
      const typed =
        err instanceof Error
          ? (err as Error & { status?: number })
          : makeHttpError("Sarvam Vision failed.", 502);
      lastStatus = typed.status || 502;
      failureReasons.push(typed.message);
      console.error("[ZeroCostOCR] Sarvam Vision failed -> trying backup:", typed);
    }
  }

  if (geminiKey) {
    try {
      return await runGeminiFreeOcr({
        apiKey: geminiKey,
        attachedFiles,
        language,
        categoryId,
      });
    } catch (err) {
      const typed =
        err instanceof Error
          ? (err as Error & { status?: number })
          : makeHttpError("Gemini Flash-Lite failed.", 502);
      lastStatus = typed.status || 502;
      failureReasons.push(typed.message);
      console.error("[ZeroCostOCR] Gemini Flash-Lite failed:", typed);
    }
  }

  if (ocrSpaceKey) {
    try {
      return await runOcrSpace({
        apiKey: ocrSpaceKey,
        attachedFiles,
      });
    } catch (err) {
      const typed =
        err instanceof Error
          ? (err as Error & { status?: number })
          : makeHttpError("OCR.space E3 failed.", 502);
      lastStatus = typed.status || 502;
      failureReasons.push(typed.message);
      console.error("[ZeroCostOCR] OCR.space E3 failed:", typed);
    }
  }

  throw makeHttpError(
    failureReasons.join(" | ") || "All configured OCR engines failed.",
    lastStatus
  );
}
