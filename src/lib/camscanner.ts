import { ExamLanguage } from "@/types/schema";

const MAX_SCAN_WIDTH = 1400;
const SCAN_JPEG_QUALITY = 0.85;
const VISION_FALLBACK_MAX_DIM = 1024;
const VISION_FALLBACK_QUALITY = 0.62;

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith("image/") ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(file.name)
  );
}

/**
 * Applies a gentle CamScanner-style document enhancement pass on a canvas:
 * resizes to max 1400px width, converts to grayscale, and applies mild contrast (1.25x)
 * without harsh binary thresholding so Malayalam curves and diacritics remain intact.
 */
export function applyCamScannerFilterToCanvas(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  originalName: string
): Promise<File | null> {
  return new Promise((resolve) => {
    try {
      if (!srcWidth || !srcHeight) {
        resolve(null);
        return;
      }

      const scale = srcWidth > MAX_SCAN_WIDTH ? MAX_SCAN_WIDTH / srcWidth : 1;
      const targetWidth = Math.max(1, Math.round(srcWidth * scale));
      const targetHeight = Math.max(1, Math.round(srcHeight * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        resolve(null);
        return;
      }

      // White backdrop prevents dark transparency on PNGs.
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

      const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
      const data = imageData.data;

      // Gentle grayscale + mild 1.25x contrast preserving Malayalam curves/diacritics.
      const contrastFactor = 1.25;
      for (let i = 0; i < data.length; i += 4) {
        const luma =
          0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const adjusted = (luma - 128) * contrastFactor + 128;
        const clamped =
          adjusted <= 0 ? 0 : adjusted >= 255 ? 255 : Math.round(adjusted);
        data[i] = clamped;
        data[i + 1] = clamped;
        data[i + 2] = clamped;
        data[i + 3] = 255;
      }

      ctx.putImageData(imageData, 0, 0);

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(null);
            return;
          }
          const baseName =
            originalName.replace(/\.[^/.]+$/, "").replace(/-scan$/, "") ||
            "page";
          resolve(
            new File([blob], `${baseName}-scan.jpg`, {
              type: "image/jpeg",
              lastModified: Date.now(),
            })
          );
        },
        "image/jpeg",
        SCAN_JPEG_QUALITY
      );
    } catch {
      resolve(null);
    }
  });
}

export function enhanceDocumentImageFile(file: File): Promise<File> {
  if (!isImageFile(file)) {
    return Promise.resolve(file);
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = async () => {
      try {
        const scanned = await applyCamScannerFilterToCanvas(
          img,
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          file.name
        );
        resolve(scanned ?? file);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export function captureVideoToEnhancedScan(
  video: HTMLVideoElement,
  fileName?: string
): Promise<File | null> {
  if (!video.videoWidth || !video.videoHeight) {
    return Promise.resolve(null);
  }
  return applyCamScannerFilterToCanvas(
    video,
    video.videoWidth,
    video.videoHeight,
    fileName || `scanned-page-${Date.now()}.jpg`
  );
}

/**
 * Produces a lightweight (~100-140KB) pure-base64 JPEG for Gemini Vision fallback
 * when Malayalam text or complex layouts need direct visual reading.
 */
export function compressForVisionFallback(file: File): Promise<{
  data: string;
  mimeType: "image/jpeg";
  fileName: string;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const srcWidth = img.naturalWidth || img.width;
        const srcHeight = img.naturalHeight || img.height;
        const scale = Math.min(
          1,
          VISION_FALLBACK_MAX_DIM / Math.max(srcWidth || 1, srcHeight || 1)
        );
        const w = Math.max(1, Math.round(srcWidth * scale));
        const h = Math.max(1, Math.round(srcHeight * scale));

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("Canvas unavailable.");
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        const dataUrl = canvas.toDataURL("image/jpeg", VISION_FALLBACK_QUALITY);
        const pureBase64 = dataUrl.replace(/^data:[^;]+;base64,/i, "").trim();
        resolve({
          data: pureBase64,
          mimeType: "image/jpeg",
          fileName: file.name,
        });
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Failed to prepare "${file.name}" for AI scan.`));
    };

    img.src = objectUrl;
  });
}

/**
 * Heuristic detector for garbled OCR output (e.g., broken Malayalam or dense symbols
 * like @, ©, €, ~, |, Latin-1 artifacts) so the client can attach a compact JPEG for Gemini.
 */
export function isOcrTextGarbled(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 20) return true;

  const nonWhitespace = trimmed.replace(/\s+/g, "");
  if (!nonWhitespace) return true;

  const garbledMatches =
    nonWhitespace.match(/[©€£¥§¶¤~^|\\@#$_*+={}\[\]<>]|[\u00C0-\u024F]/g) ||
    [];
  if (garbledMatches.length >= 4) return true;
  if (garbledMatches.length / nonWhitespace.length > 0.04) return true;

  // Check if meaningful script characters (ASCII letters/digits, Malayalam, Tamil) are < 55%.
  const readableMatches =
    nonWhitespace.match(/[a-zA-Z0-9\u0D00-\u0D7F\u0B80-\u0BFF]/g) || [];
  return readableMatches.length / nonWhitespace.length < 0.55;
}

export function getOcrLanguages(
  language: ExamLanguage,
  categoryId?: string
): string {
  if (language === "English") return "eng";
  if (language === "Tamil") return "tam+eng";
  if (language === "Bilingual" && categoryId === "tamil-nadu") {
    return "tam+eng";
  }
  return "mal+eng";
}

export interface OcrProgressUpdate {
  percent: number;
  label: string;
}

export async function extractTextFromScannedImages(
  files: File[],
  langs: string,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<string> {
  const imageFiles = files.filter((file) => isImageFile(file));
  if (imageFiles.length === 0) return "";

  onProgress?.({ percent: 5, label: "Starting scanner..." });
  const { createWorker } = await import("tesseract.js");

  let activePageIndex = 0;
  const totalPages = imageFiles.length;

  const worker = await createWorker(langs, 1, {
    logger: (msg) => {
      if (!onProgress) return;
      const pagePrefix =
        totalPages > 1 ? ` (Page ${activePageIndex + 1}/${totalPages})` : "";

      if (msg.status === "recognizing text") {
        const pagePct = Math.max(0, Math.min(1, msg.progress || 0));
        const overall = Math.min(
          99,
          Math.max(
            10,
            Math.round(((activePageIndex + pagePct) / totalPages) * 100)
          )
        );
        onProgress({
          percent: overall,
          label: `Scanning text${pagePrefix}... ${overall}%`,
        });
      } else if (
        msg.status === "loading language traineddata" ||
        msg.status === "initializing api" ||
        msg.status === "loading tesseract core"
      ) {
        const prepPct = Math.min(
          18,
          Math.max(6, Math.round((msg.progress || 0) * 18))
        );
        onProgress({
          percent: prepPct,
          label: `Loading ${langs.toUpperCase()} OCR... ${prepPct}%`,
        });
      }
    },
  });

  try {
    const chunks: string[] = [];
    for (let i = 0; i < imageFiles.length; i++) {
      activePageIndex = i;
      const result = await worker.recognize(imageFiles[i]);
      const cleaned = (result.data.text || "")
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (cleaned) {
        chunks.push(
          imageFiles.length > 1 ? `--- Page ${i + 1} ---\n${cleaned}` : cleaned
        );
      }
    }

    onProgress?.({ percent: 100, label: "Scan complete • 100%" });
    return chunks.join("\n\n");
  } finally {
    await worker.terminate().catch(() => {});
  }
}
