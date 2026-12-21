import { ExamLanguage } from "@/types/schema";

const MAX_SCAN_WIDTH = 1200;
const SCAN_JPEG_QUALITY = 0.82;

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith("image/") ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(file.name)
  );
}

/**
 * Applies a CamScanner-style document enhancement pass on a canvas:
 * resizes to max 1200px width, converts to grayscale, normalizes paper/ink contrast,
 * and applies light 3x3 sharpening so printed & handwritten text OCRs cleanly.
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
      const pixelCount = targetWidth * targetHeight;
      const luma = new Uint8ClampedArray(pixelCount);
      const histogram = new Uint32Array(256);

      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const y = Math.round(
          0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
        );
        luma[p] = y;
        histogram[y]++;
      }

      // Auto-level percentile stretch (2% ink black, 92% paper white).
      const lowTarget = Math.floor(pixelCount * 0.02);
      const highTarget = Math.floor(pixelCount * 0.92);
      let cumulative = 0;
      let lowLevel = 20;
      let highLevel = 235;
      let foundLow = false;

      for (let bin = 0; bin < 256; bin++) {
        cumulative += histogram[bin];
        if (!foundLow && cumulative >= lowTarget) {
          lowLevel = bin;
          foundLow = true;
        }
        if (cumulative >= highTarget) {
          highLevel = bin;
          break;
        }
      }

      const range = Math.max(24, highLevel - lowLevel);
      const contrastStretched = new Uint8ClampedArray(pixelCount);
      for (let p = 0; p < pixelCount; p++) {
        const normalized = ((luma[p] - lowLevel) * 255) / range;
        // Crisp document S-curve pushing off-white paper toward pure white.
        const boosted = (normalized - 126) * 1.48 + 136;
        contrastStretched[p] =
          boosted <= 0 ? 0 : boosted >= 255 ? 255 : Math.round(boosted);
      }

      // Fast 3x3 sharpening convolution on interior pixels for crisp glyphs.
      for (let y = 0; y < targetHeight; y++) {
        for (let x = 0; x < targetWidth; x++) {
          const p = y * targetWidth + x;
          let sharpened = contrastStretched[p];
          if (x > 0 && x < targetWidth - 1 && y > 0 && y < targetHeight - 1) {
            const center = contrastStretched[p];
            const neighbors =
              contrastStretched[p - 1] +
              contrastStretched[p + 1] +
              contrastStretched[p - targetWidth] +
              contrastStretched[p + targetWidth];
            const val = Math.round(center * 2.6 - neighbors * 0.4);
            sharpened = val <= 0 ? 0 : val >= 255 ? 255 : val;
          }
          const idx = p * 4;
          data[idx] = sharpened;
          data[idx + 1] = sharpened;
          data[idx + 2] = sharpened;
          data[idx + 3] = 255;
        }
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
        const prepPct = Math.min(18, Math.max(6, Math.round((msg.progress || 0) * 18)));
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
