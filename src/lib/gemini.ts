export const GEMINI_MODEL_CHAIN = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
] as const;

export const TRANSIENT_RETRY_DELAY_MS = 1500;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isTransientOverloadError(err: unknown): boolean {
  if (err && typeof err === "object") {
    const record = err as { status?: unknown; code?: unknown; message?: unknown };
    const status = Number(record.status ?? record.code);
    if (status === 503 || status === 429) return true;
  }
  const msg = (
    err instanceof Error ? err.message : String(err || "")
  ).toLowerCase();
  return (
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("high demand") ||
    msg.includes("service unavailable") ||
    msg.includes("overloaded") ||
    msg.includes("rate limit") ||
    msg.includes("resource exhausted")
  );
}

/** Strips any `data:<mime>;base64,` prefix so only pure base64 remains. */
export function stripBase64Prefix(raw: string): string {
  return raw.replace(/^data:[^;]+;base64,/i, "").trim();
}
