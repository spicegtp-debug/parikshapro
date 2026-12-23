"use client";

const PDF_PAGE_MAX_DIM = 1280;
const PDF_PAGE_JPEG_QUALITY = 0.78;

async function getPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }
  return pdfjs;
}

export function isPdfFile(file: File): boolean {
  return (
    file.type === "application/pdf" || /\.pdf$/i.test(file.name || "")
  );
}

export async function getPdfPageCount(file: File): Promise<number> {
  const pdfjs = await getPdfJs();
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const doc = await loadingTask.promise;
  try {
    return doc.numPages;
  } finally {
    await doc.cleanup().catch(() => {});
    await loadingTask.destroy().catch(() => {});
  }
}

export async function renderPdfPagesToJpegs(
  file: File,
  pageNumbers: number[],
  onProgress?: (renderedCount: number, total: number) => void
): Promise<File[]> {
  const pdfjs = await getPdfJs();
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const baseName = file.name.replace(/\.[^/.]+$/, "") || "document";
  const output: File[] = [];

  try {
    const validPages = pageNumbers.filter(
      (n) => Number.isInteger(n) && n >= 1 && n <= pdf.numPages
    );
    for (let i = 0; i < validPages.length; i++) {
      const pageNum = validPages[i];
      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const maxBaseDim = Math.max(baseViewport.width, baseViewport.height, 1);
      const scale = Math.min(2.2, PDF_PAGE_MAX_DIM / maxBaseDim);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Unable to initialize 2D canvas for PDF rendering.");
      }

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      }).promise;

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", PDF_PAGE_JPEG_QUALITY)
      );
      page.cleanup();
      if (!blob) {
        throw new Error(`Failed to render PDF page ${pageNum}.`);
      }
      output.push(
        new File([blob], `${baseName}-p${pageNum}.jpg`, {
          type: "image/jpeg",
          lastModified: Date.now(),
        })
      );
      onProgress?.(i + 1, validPages.length);
    }
    return output;
  } finally {
    await pdf.cleanup().catch(() => {});
    await loadingTask.destroy().catch(() => {});
  }
}

export function compressNoteImageToJpeg(
  file: File,
  rotateDeg = 0
): Promise<{
  file: File;
  base64: string;
  mimeType: "image/jpeg";
  sizeKb: number;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const normDeg = ((rotateDeg % 360) + 360) % 360;
        const swap = normDeg === 90 || normDeg === 270;
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        const rotW = swap ? srcH : srcW;
        const rotH = swap ? srcW : srcH;
        const scale = Math.min(1, PDF_PAGE_MAX_DIM / Math.max(rotW, rotH, 1));
        const targetW = Math.max(1, Math.round(rotW * scale));
        const targetH = Math.max(1, Math.round(rotH * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas unavailable.");

        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.translate(targetW / 2, targetH / 2);
        ctx.rotate((normDeg * Math.PI) / 180);
        const drawW = swap ? targetH : targetW;
        const drawH = swap ? targetW : targetH;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

        const dataUrl = canvas.toDataURL("image/jpeg", PDF_PAGE_JPEG_QUALITY);
        const pureBase64 = dataUrl.replace(/^data:[^;]+;base64,/i, "").trim();

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error(`Failed to compress "${file.name}".`));
              return;
            }
            const baseName = file.name.replace(/\.[^/.]+$/, "") || "note-page";
            const outFile = new File([blob], `${baseName}.jpg`, {
              type: "image/jpeg",
              lastModified: Date.now(),
            });
            resolve({
              file: outFile,
              base64: pureBase64,
              mimeType: "image/jpeg",
              sizeKb: Math.max(1, Math.round(blob.size / 1024)),
            });
          },
          "image/jpeg",
          PDF_PAGE_JPEG_QUALITY
        );
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Could not load "${file.name}".`));
    };
    img.src = objectUrl;
  });
}
