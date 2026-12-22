import type { CornerPoints, ScanicImageSource } from "scanic";
import { ExamLanguage } from "@/types/schema";

const MAX_SCAN_DIMENSION = 1800;
const SCAN_JPEG_QUALITY = 0.9;
const VISION_MAX_DIM = 1800;
const VISION_JPEG_QUALITY = 0.9;

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith("image/") ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(file.name)
  );
}

/**
 * Applies a gentle grayscale + mild contrast (1.22x) pass on a canvas up to 1800px max dimension.
 * Intentionally avoids harsh binary/black-and-white thresholding so dense Malayalam print,
 * curves, ligatures, and chillu letters stay crisp for Google Cloud Vision OCR.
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

      const maxSide = Math.max(srcWidth, srcHeight);
      const scale =
        maxSide > MAX_SCAN_DIMENSION ? MAX_SCAN_DIMENSION / maxSide : 1;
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

      // Gentle grayscale + mild 1.22x contrast preserving Malayalam diacritics.
      const contrastFactor = 1.22;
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

export function loadImageFileToElement(file: File): Promise<{
  img: HTMLImageElement;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () =>
      resolve({
        img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Could not decode image "${file.name}".`));
    };
    img.src = objectUrl;
  });
}

function getCanvasFromScanicOutput(
  output: HTMLCanvasElement | ImageData | string | null
): HTMLCanvasElement | null {
  if (!output) return null;
  if (typeof HTMLCanvasElement !== "undefined" && output instanceof HTMLCanvasElement) {
    return output;
  }
  return null;
}

export interface ScanicProcessResult {
  scannedFile: File;
  detectedCorners: CornerPoints | null;
}

/**
 * Runs offline `scanic` document edge detection + perspective extraction,
 * falls back to the original image if detection fails, and applies the gentle
 * grayscale + 1.22x contrast filter ready for Malayalam/English OCR.
 */
export async function scanAndEnhanceDocumentFile(
  file: File
): Promise<ScanicProcessResult> {
  if (!isImageFile(file)) {
    return { scannedFile: file, detectedCorners: null };
  }

  let cleanup: (() => void) | null = null;
  try {
    const loaded = await loadImageFileToElement(file);
    cleanup = loaded.cleanup;
    const img = loaded.img;
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;

    let detectedCorners: CornerPoints | null = null;
    let sourceToFilter: CanvasImageSource = img;
    let targetW = srcW;
    let targetH = srcH;

    try {
      const { scanDocument } = await import("scanic");
      const result = await scanDocument(img as ScanicImageSource, {
        mode: "extract",
        output: "canvas",
      });
      if (result.corners) {
        detectedCorners = result.corners;
      }
      const extractedCanvas = getCanvasFromScanicOutput(result.output);
      if (
        result.success &&
        extractedCanvas &&
        extractedCanvas.width >= 120 &&
        extractedCanvas.height >= 120
      ) {
        sourceToFilter = extractedCanvas;
        targetW = extractedCanvas.width;
        targetH = extractedCanvas.height;
      }
    } catch {
      // Fallback gracefully to the un-cropped original image.
    }

    const filtered = await applyCamScannerFilterToCanvas(
      sourceToFilter,
      targetW,
      targetH,
      file.name
    );

    return {
      scannedFile: filtered ?? file,
      detectedCorners,
    };
  } catch {
    return { scannedFile: file, detectedCorners: null };
  } finally {
    cleanup?.();
  }
}

/**
 * Re-flattens an original image file using manually dragged `CornerPoints`
 * from Scanic's corner editor and runs the gentle OCR pre-filter.
 */
export async function extractManualCornersAndEnhance(
  originalFile: File,
  corners: CornerPoints
): Promise<File> {
  const { img, cleanup } = await loadImageFileToElement(originalFile);
  try {
    const { extractDocument } = await import("scanic");
    const result = await extractDocument(img as ScanicImageSource, corners, {
      output: "canvas",
    });
    const extractedCanvas = getCanvasFromScanicOutput(result.output);
    const sourceToFilter: CanvasImageSource =
      result.success && extractedCanvas ? extractedCanvas : img;
    const targetW =
      result.success && extractedCanvas
        ? extractedCanvas.width
        : img.naturalWidth || img.width;
    const targetH =
      result.success && extractedCanvas
        ? extractedCanvas.height
        : img.naturalHeight || img.height;

    const filtered = await applyCamScannerFilterToCanvas(
      sourceToFilter,
      targetW,
      targetH,
      originalFile.name
    );
    return filtered ?? originalFile;
  } finally {
    cleanup();
  }
}

/**
 * Captures a frame from the live webcam <video>, preserves the raw snapshot as a File
 * (for manual corner adjustment), and runs Scanic edge extraction + gentle filter.
 */
export async function captureVideoToScanicDocument(
  video: HTMLVideoElement,
  fileName?: string
): Promise<{
  originalFile: File;
  scannedFile: File;
  detectedCorners: CornerPoints | null;
} | null> {
  if (!video.videoWidth || !video.videoHeight) {
    return null;
  }

  const rawCanvas = document.createElement("canvas");
  rawCanvas.width = video.videoWidth;
  rawCanvas.height = video.videoHeight;
  const ctx = rawCanvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, rawCanvas.width, rawCanvas.height);

  const name = fileName || `scanned-page-${Date.now()}.jpg`;
  const rawBlob = await new Promise<Blob | null>((resolve) =>
    rawCanvas.toBlob(resolve, "image/jpeg", 0.92)
  );
  if (!rawBlob) return null;

  const originalFile = new File([rawBlob], name, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });

  let detectedCorners: CornerPoints | null = null;
  let sourceToFilter: CanvasImageSource = rawCanvas;
  let targetW = rawCanvas.width;
  let targetH = rawCanvas.height;

  try {
    const { scanDocument } = await import("scanic");
    const result = await scanDocument(rawCanvas as ScanicImageSource, {
      mode: "extract",
      output: "canvas",
    });
    if (result.corners) {
      detectedCorners = result.corners;
    }
    const extractedCanvas = getCanvasFromScanicOutput(result.output);
    if (
      result.success &&
      extractedCanvas &&
      extractedCanvas.width >= 120 &&
      extractedCanvas.height >= 120
    ) {
      sourceToFilter = extractedCanvas;
      targetW = extractedCanvas.width;
      targetH = extractedCanvas.height;
    }
  } catch {
    // Fallback to raw webcam frame
  }

  const filtered = await applyCamScannerFilterToCanvas(
    sourceToFilter,
    targetW,
    targetH,
    name
  );

  return {
    originalFile,
    scannedFile: filtered ?? originalFile,
    detectedCorners,
  };
}

function fileToPureBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      resolve(dataUrl.replace(/^data:[^;]+;base64,/i, "").trim());
    };
    reader.onerror = () =>
      reject(new Error(`Failed to read "${file.name}" for OCR.`));
    reader.readAsDataURL(file);
  });
}

const MAX_OCR_PAYLOAD_BYTES = 950 * 1024;

/**
 * Prepares a crisp pure-base64 JPEG (max 1800px, quality 0.90) for zero-cost OCR
 * (Sarvam Vision / Gemini Flash-Lite / OCR.space E3). Steps quality down slightly
 * only if the encoded JPEG exceeds 950 KB so OCR.space's 1 MB limit is always respected.
 */
export async function prepareCropImageForOcr(file: File): Promise<{
  data: string;
  mimeType: "image/jpeg";
  fileName: string;
}> {
  if (
    file.type === "image/jpeg" &&
    file.name.endsWith("-scan.jpg") &&
    file.size <= MAX_OCR_PAYLOAD_BYTES
  ) {
    const pureBase64 = await fileToPureBase64(file);
    return {
      data: pureBase64,
      mimeType: "image/jpeg",
      fileName: file.name,
    };
  }

  const primary = await compressForVisionFallback(file);
  const approxBytes = Math.floor((primary.data.length * 3) / 4);
  if (approxBytes <= MAX_OCR_PAYLOAD_BYTES) {
    return primary;
  }

  return compressWithQualityCap(file, MAX_OCR_PAYLOAD_BYTES);
}

function compressWithQualityCap(
  file: File,
  maxBytes: number
): Promise<{ data: string; mimeType: "image/jpeg"; fileName: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const srcWidth = img.naturalWidth || img.width;
        const srcHeight = img.naturalHeight || img.height;
        const scale = Math.min(
          1,
          VISION_MAX_DIM / Math.max(srcWidth || 1, srcHeight || 1)
        );
        const w = Math.max(1, Math.round(srcWidth * scale));
        const h = Math.max(1, Math.round(srcHeight * scale));

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas unavailable.");
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        for (const q of [0.82, 0.72, 0.62]) {
          const dataUrl = canvas.toDataURL("image/jpeg", q);
          const pure = dataUrl.replace(/^data:[^;]+;base64,/i, "").trim();
          if (Math.floor((pure.length * 3) / 4) <= maxBytes || q === 0.62) {
            resolve({
              data: pure,
              mimeType: "image/jpeg",
              fileName: file.name,
            });
            return;
          }
        }
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Failed to prepare "${file.name}" for OCR.`));
    };
    img.src = objectUrl;
  });
}

/**
 * Produces a crisp JPEG (up to 1800px max dimension, quality 0.90) pure-base64 payload
 * so dense Malayalam print stays sharp for Sarvam / Gemini / OCR.space.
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
          VISION_MAX_DIM / Math.max(srcWidth || 1, srcHeight || 1)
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

        const dataUrl = canvas.toDataURL("image/jpeg", VISION_JPEG_QUALITY);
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
 * like @, ©, €, ~, |, Latin-1 artifacts) so the client can invoke AI Smart Read / Vision fallback.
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
  if (language === "Malayalam") return "mal";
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
