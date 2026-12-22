"use client";

import React, { useEffect, useRef, useState } from "react";
import { ReactCrop, type Crop, type PixelCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import {
  Check,
  Crop as CropIcon,
  Maximize2,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import {
  applyCamScannerFilterToCanvas,
  loadImageFileToElement,
} from "@/lib/camscanner";

interface FreeFormCropModalProps {
  open: boolean;
  file: File | null;
  pageNumber: number;
  onCancel: () => void;
  onConfirm: (croppedEnhancedFile: File, originalRotatedFile: File) => void;
}

const DEFAULT_CROP: Crop = {
  unit: "%",
  x: 8,
  y: 8,
  width: 84,
  height: 84,
};

async function rotateImageFile90(file: File): Promise<File> {
  const { img, cleanup } = await loadImageFileToElement(file);
  try {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const canvas = document.createElement("canvas");
    canvas.width = srcH;
    canvas.height = srcW;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, -srcW / 2, -srcH / 2);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92)
    );
    if (!blob) return file;
    const baseName = file.name.replace(/\.[^/.]+$/, "") || "page";
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } finally {
    cleanup();
  }
}

export default function FreeFormCropModal({
  open,
  file,
  pageNumber,
  onCancel,
  onConfirm,
}: FreeFormCropModalProps) {
  const [workingFile, setWorkingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [crop, setCrop] = useState<Crop>(DEFAULT_CROP);
  const [completedCrop, setCompletedCrop] = useState<PixelCrop | null>(null);
  const [processing, setProcessing] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!open || !file) {
      const rafClear = requestAnimationFrame(() => {
        setWorkingFile(null);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
      });
      return () => cancelAnimationFrame(rafClear);
    }

    const nextUrl = URL.createObjectURL(file);
    const rafSet = requestAnimationFrame(() => {
      setWorkingFile(file);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setCrop(DEFAULT_CROP);
      setCompletedCrop(null);
    });

    return () => {
      cancelAnimationFrame(rafSet);
      URL.revokeObjectURL(nextUrl);
    };
  }, [open, file]);

  if (!open || !file || !previewUrl) return null;

  const handleRotate90 = async () => {
    if (!workingFile || processing) return;
    setProcessing(true);
    try {
      const rotated = await rotateImageFile90(workingFile);
      const nextUrl = URL.createObjectURL(rotated);
      setWorkingFile(rotated);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setCrop(DEFAULT_CROP);
      setCompletedCrop(null);
    } finally {
      setProcessing(false);
    }
  };

  const handleReset = () => {
    setCrop(DEFAULT_CROP);
    const imgEl = imgRef.current;
    if (imgEl && imgEl.width > 0 && imgEl.height > 0) {
      setCompletedCrop({
        unit: "px",
        x: Math.round(imgEl.width * 0.08),
        y: Math.round(imgEl.height * 0.08),
        width: Math.round(imgEl.width * 0.84),
        height: Math.round(imgEl.height * 0.84),
      });
    } else {
      setCompletedCrop(null);
    }
  };

  const handleUseFullPage = async () => {
    if (!workingFile || processing) return;
    setProcessing(true);
    try {
      const { img, cleanup } = await loadImageFileToElement(workingFile);
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const enhanced = await applyCamScannerFilterToCanvas(
          img,
          w,
          h,
          workingFile.name
        );
        onConfirm(enhanced ?? workingFile, workingFile);
      } finally {
        cleanup();
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleScanSelectedArea = async () => {
    if (!workingFile || processing) return;
    const imgEl = imgRef.current;
    if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) {
      await handleUseFullPage();
      return;
    }

    const activeCrop = completedCrop;
    if (!activeCrop || activeCrop.width < 12 || activeCrop.height < 12) {
      await handleUseFullPage();
      return;
    }

    setProcessing(true);
    try {
      const scaleX = imgEl.naturalWidth / imgEl.width;
      const scaleY = imgEl.naturalHeight / imgEl.height;

      const sx = Math.max(0, Math.round(activeCrop.x * scaleX));
      const sy = Math.max(0, Math.round(activeCrop.y * scaleY));
      const sw = Math.max(
        20,
        Math.min(imgEl.naturalWidth - sx, Math.round(activeCrop.width * scaleX))
      );
      const sh = Math.max(
        20,
        Math.min(
          imgEl.naturalHeight - sy,
          Math.round(activeCrop.height * scaleY)
        )
      );

      const cropCanvas = document.createElement("canvas");
      cropCanvas.width = sw;
      cropCanvas.height = sh;
      const ctx = cropCanvas.getContext("2d");
      if (!ctx) {
        await handleUseFullPage();
        return;
      }

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, sw, sh);
      ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, sw, sh);

      const enhanced = await applyCamScannerFilterToCanvas(
        cropCanvas,
        sw,
        sh,
        workingFile.name
      );
      onConfirm(enhanced ?? workingFile, workingFile);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex flex-col bg-slate-950 text-white">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2563EB]/20 text-sky-300">
            <CropIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white truncate">
              Crop Cutout #{pageNumber}
            </h3>
            <p className="text-xs text-slate-200 truncate">
              Drag box over ONLY the article or topic you want
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={processing}
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
          aria-label="Close crop modal"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Interactive Free-Form Crop Area */}
      <div className="flex-1 overflow-auto p-3 sm:p-6 flex items-center justify-center bg-slate-950">
        <div className="max-w-full max-h-full flex items-center justify-center">
          <ReactCrop
            crop={crop}
            onChange={(_crop: PixelCrop, percentCrop: Crop) =>
              setCrop(percentCrop)
            }
            onComplete={(pixelCrop: PixelCrop) => setCompletedCrop(pixelCrop)}
            className="max-h-[68dvh]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={previewUrl}
              alt="Crop selected article area"
              onLoad={(e) => {
                const target = e.currentTarget;
                setCompletedCrop({
                  unit: "px",
                  x: Math.round(target.width * 0.08),
                  y: Math.round(target.height * 0.08),
                  width: Math.round(target.width * 0.84),
                  height: Math.round(target.height * 0.84),
                });
              }}
              className="max-h-[68dvh] max-w-full w-auto object-contain select-none"
            />
          </ReactCrop>
        </div>
      </div>

      {/* Bottom Touch-Friendly Controls */}
      <div className="border-t border-slate-800 bg-slate-900 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={processing}
              onClick={() => void handleRotate90()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
            >
              <RotateCw className="h-4 w-4" />
              Rotate 90°
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={handleReset}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
          </div>

          <div className="flex flex-1 sm:flex-none items-center justify-end gap-2">
            <button
              type="button"
              disabled={processing}
              onClick={() => void handleUseFullPage()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 hover:text-white disabled:opacity-50"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Use Full Page
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => void handleScanSelectedArea()}
              className="inline-flex min-h-[48px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm sm:text-xs font-semibold text-white shadow-sm hover:bg-blue-600 disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              {processing ? "Preparing..." : "Scan Selected Area"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
