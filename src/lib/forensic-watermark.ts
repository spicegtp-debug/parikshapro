import { PDFDocument } from "pdf-lib";

// 4 invisible base-4 Unicode symbols
const ZW_DIGITS = ["\u200B", "\u200C", "\u200D", "\u2060"] as const;
const ZW_DIGIT_TO_VAL: Record<string, number> = {
  "\u200B": 0,
  "\u200C": 1,
  "\u200D": 2,
  "\u2060": 3,
};

// Distinct start & end markers so natural Malayalam ZWJ (\u200D) outside sentinels is never misread
const START_GUARD = "\u200D\u2060\u200B\u2060\u200D\u200C";
const END_GUARD = "\u200C\u200D\u2060\u200B\u2060\u200D";
const VALID_TOKEN_RE = /^[A-Za-z0-9_-]{6,16}$/;

function computeCrc8(bytes: Uint8Array): number {
  let crc = 0xa5;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
    }
  }
  return crc;
}

function encodeByteBase4(byteVal: number): string {
  const b = byteVal & 0xff;
  return (
    ZW_DIGITS[(b >> 6) & 0x03] +
    ZW_DIGITS[(b >> 4) & 0x03] +
    ZW_DIGITS[(b >> 2) & 0x03] +
    ZW_DIGITS[b & 0x03]
  );
}

function decodeBase4Slice(zwSlice: string): number[] | null {
  if (zwSlice.length === 0 || zwSlice.length % 4 !== 0) return null;
  const out: number[] = [];
  for (let i = 0; i < zwSlice.length; i += 4) {
    const d0 = ZW_DIGIT_TO_VAL[zwSlice[i]];
    const d1 = ZW_DIGIT_TO_VAL[zwSlice[i + 1]];
    const d2 = ZW_DIGIT_TO_VAL[zwSlice[i + 2]];
    const d3 = ZW_DIGIT_TO_VAL[zwSlice[i + 3]];
    if (
      d0 === undefined ||
      d1 === undefined ||
      d2 === undefined ||
      d3 === undefined
    ) {
      return null;
    }
    out.push((d0 << 6) | (d1 << 4) | (d2 << 2) | d3);
  }
  return out;
}

/** Encodes `tokenId` (6-16 ASCII chars) with length byte + CRC-8 checksum into zero-width sequence. */
export function encodeTokenToZeroWidth(tokenId: string): string {
  const clean = tokenId.trim();
  if (!VALID_TOKEN_RE.test(clean)) {
    throw new Error("Token ID must be 6-16 alphanumeric/hyphen/underscore characters.");
  }
  const tokenBytes = new TextEncoder().encode(clean);
  const checksum = computeCrc8(tokenBytes);
  const allBytes = [tokenBytes.length, ...Array.from(tokenBytes), checksum];
  return START_GUARD + allBytes.map(encodeByteBase4).join("") + END_GUARD;
}

/** Extracts checksum-verified `tokenId` values from arbitrary pasted text (Telegram / WhatsApp). */
export function extractZeroWidthFingerprints(text: string): string[] {
  if (!text || typeof text !== "string") return [];
  const found = new Set<string>();
  let searchPos = 0;

  while (searchPos < text.length) {
    const startIdx = text.indexOf(START_GUARD, searchPos);
    if (startIdx === -1) break;
    const payloadStart = startIdx + START_GUARD.length;
    const endIdx = text.indexOf(END_GUARD, payloadStart);
    if (endIdx === -1) break;

    const rawSlice = text.slice(payloadStart, endIdx);
    const bytes = decodeBase4Slice(rawSlice);
    if (bytes && bytes.length >= 3) {
      const len = bytes[0];
      const expectedTotal = 1 + len + 1;
      if (len >= 6 && len <= 16 && bytes.length === expectedTotal) {
        const tokenBytes = new Uint8Array(bytes.slice(1, 1 + len));
        const expectedCrc = bytes[bytes.length - 1];
        if (computeCrc8(tokenBytes) === expectedCrc) {
          const decodedToken = new TextDecoder().decode(tokenBytes);
          if (VALID_TOKEN_RE.test(decodedToken)) {
            found.add(decodedToken);
          }
        }
      }
    }

    searchPos = endIdx + END_GUARD.length;
  }

  return Array.from(found);
}

/**
 * Inserts an invisible checksum-verified fingerprint safely into English, Malayalam,
 * or mixed KaTeX text WITHOUT ever entering `$...$`, `$$...$$`, `\ce{...}`, or
 * inside Malayalam Unicode characters/ligatures (`\u0D00-\u0D7F`).
 */
export function embedZeroWidthFingerprint(
  text: string,
  tokenId: string
): string {
  if (!text) return encodeTokenToZeroWidth(tokenId);
  const zw = encodeTokenToZeroWidth(tokenId);

  // Track math spans and find safe ASCII whitespace/newline outside KaTeX and Indic scripts
  let inBlockMath = false;
  let inInlineMath = false;
  let safeInsertPos = -1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const nextCh = text[i + 1];

    if (ch === "\\" && nextCh === "$") {
      i++;
      continue;
    }
    if (ch === "$" && nextCh === "$") {
      inBlockMath = !inBlockMath;
      i++;
      continue;
    }
    if (ch === "$" && !inBlockMath) {
      inInlineMath = !inInlineMath;
      continue;
    }

    if (inBlockMath || inInlineMath) continue;

    if (ch === " " || ch === "\n") {
      const prevCode = i > 0 ? text.charCodeAt(i - 1) : 0;
      const nextCode = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      const prevIsIndic = prevCode >= 0x0900 && prevCode <= 0x0d7f;
      const nextIsIndic = nextCode >= 0x0900 && nextCode <= 0x0d7f;
      // Place after whitespace when not splitting two Indic characters directly
      if (!(prevIsIndic && nextIsIndic)) {
        safeInsertPos = i + 1;
        // Prefer an early ASCII space/newline around the first sentence/header
        if (i >= 4) break;
      }
    }
  }

  if (safeInsertPos >= 0) {
    return text.slice(0, safeInsertPos) + zw + text.slice(safeInsertPos);
  }
  return `${text}${zw}`;
}

export function generateShortFingerprintToken(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "PP";
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(8));
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/**
 * Embeds a ParikshaPro forensic trace token into PDF Metadata (`Keywords`, `Subject`)
 * using `pdf-lib` without altering visible layout.
 */
export async function embedPdfFingerprintMetadata(
  pdfBytes: Uint8Array,
  options: {
    tokenId: string;
    paperTitle?: string;
    recipientLabel?: string;
  }
): Promise<Uint8Array> {
  const cleanToken = options.tokenId.trim();
  if (!VALID_TOKEN_RE.test(cleanToken)) {
    throw new Error("Invalid fingerprint tokenId.");
  }

  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const existingSubject = pdfDoc.getSubject() || options.paperTitle || "ParikshaPro Exam";
  const markerTag = `ParikshaProTrace:${cleanToken}`;

  pdfDoc.setSubject(`${existingSubject} | Ref:${cleanToken}`);
  pdfDoc.setKeywords([
    markerTag,
    `Ref:${cleanToken}`,
    ...(options.recipientLabel ? [`Recipient:${options.recipientLabel.slice(0, 32)}`] : []),
  ]);
  pdfDoc.setProducer("ParikshaPro Security Engine");

  return pdfDoc.save();
}

/**
 * Scans PDF metadata tags (`Keywords`, `Subject`, `Title`, `Author`, `Producer`) AND
 * raw PDF bytes for `ParikshaProTrace:<token>` / `Ref:<token>` / zero-width tokens.
 */
export async function extractPdfFingerprintCandidates(
  pdfBytes: Uint8Array
): Promise<string[]> {
  const found = new Set<string>();
  const pattern = /(?:ParikshaProTrace|Ref):([A-Za-z0-9_-]{6,16})/g;

  const scanString = (str: string | undefined | null) => {
    if (!str) return;
    for (const m of str.matchAll(pattern)) {
      if (m[1] && VALID_TOKEN_RE.test(m[1])) {
        found.add(m[1]);
      }
    }
    for (const zwTok of extractZeroWidthFingerprints(str)) {
      found.add(zwTok);
    }
  };

  try {
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    scanString(pdfDoc.getKeywords());
    scanString(pdfDoc.getSubject());
    scanString(pdfDoc.getTitle());
    scanString(pdfDoc.getAuthor());
    scanString(pdfDoc.getCreator());
    scanString(pdfDoc.getProducer());
  } catch {
    // Fall back cleanly to raw byte scan below
  }

  // Raw text scan catches uncompressed Info dictionaries or print-to-PDF text streams
  try {
    const latinText = new TextDecoder("latin1").decode(pdfBytes);
    scanString(latinText);
  } catch {
    // Ignore decode failure
  }
  try {
    const utf8Text = new TextDecoder("utf-8", { fatal: false }).decode(pdfBytes);
    scanString(utf8Text);
  } catch {
    // Ignore decode failure
  }

  return Array.from(found);
}
