"use client";

import React, { useEffect, useRef, useState } from "react";
import { ReactCrop, type Crop, type PixelCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import {
  Check,
  ImagePlus,
  RotateCcw,
  RotateCw,
  Shapes,
  X,
} from "lucide-react";
import { loadImageFileToElement } from "@/lib/camscanner";

interface DiagramCropModalProps {
  open: boolean;
  questionNumber: number;
  sourceFiles: File[];
  onCancel: () => void;
  onConfirm: (diagramDataUrl: string) => void;
}

const DEFAULT_CROP: Crop = {
  unit: "%",
  x: 15,
  y: 15,
  width: 70,
  height: 50,
};

const MAX_DIAGRAM_DIM = 800;
const DIAGRAM_JPEG_QUALITY = 0.8;
const MAX_DIAGRAM_DATA_URL_LEN = 135_000;

async function rotateFile90(file: File): Promise<File> {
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
      canvas.toBlob(resolve, "image/jpeg", 0.9)
    );
    if (!blob) return file;
    return new File([blob], file.name, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } finally {
    cleanup();
  }
}

export default function DiagramCropModal({
  open,
  questionNumber,
  sourceFiles,
  onCancel,
  onConfirm,
}: DiagramCropModalProps) {
  const imageSources = sourceFiles.filter((f) => f.type.startsWith("image/"));
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [workingFile, setWorkingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [crop, setCrop] = useState<Crop>(DEFAULT_CROP);
  const [completedCrop, setCompletedCrop] = useState<PixelCrop | null>(null);
  const [processing, setProcessing] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const activeSourceFile =
    uploadedFile ?? imageSources[selectedIndex] ?? imageSources[0] ?? null;

  useEffect(() => {
    if (!open) {
      const rafReset = requestAnimationFrame(() => {
        setUploadedFile(null);
        setSelectedIndex(0);
        setWorkingFile(null);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
      });
      return () => cancelAnimationFrame(rafReset);
    }

    if (!activeSourceFile) return;

    const url = URL.createObjectURL(activeSourceFile);
    const rafSet = requestAnimationFrame(() => {
      setWorkingFile(activeSourceFile);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setCrop(DEFAULT_CROP);
      setCompletedCrop(null);
    });
    return () => {
      cancelAnimationFrame(rafSet);
      URL.revokeObjectURL(url);
    };
  }, [open, activeSourceFile]);

  if (!open) return null;

  const handleRotate90 = async () => {
    if (!workingFile || processing) return;
    setProcessing(true);
    try {
      const rotated = await rotateFile90(workingFile);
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
        x: Math.round(imgEl.width * 0.15),
        y: Math.round(imgEl.height * 0.15),
        width: Math.round(imgEl.width * 0.7),
        height: Math.round(imgEl.height * 0.5),
      });
    } else {
      setCompletedCrop(null);
    }
  };

  const handleAttachDiagram = async () => {
    const imgEl = imgRef.current;
    if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) return;

    setProcessing(true);
    try {
      const activeCrop =
        completedCrop && completedCrop.width >= 10 && completedCrop.height >= 10
          ? completedCrop
          : {
              unit: "px" as const,
              x: 0,
              y: 0,
              width: imgEl.width,
              height: imgEl.height,
            };

      const scaleX = imgEl.naturalWidth / imgEl.width;
      const scaleY = imgEl.naturalHeight / imgEl.height;
      const sx = Math.max(0, Math.round(activeCrop.x * scaleX));
      const sy = Math.max(0, Math.round(activeCrop.y * scaleY));
      const sw = Math.max(
        16,
        Math.min(imgEl.naturalWidth - sx, Math.round(activeCrop.width * scaleX))
      );
      const sh = Math.max(
        16,
        Math.min(
          imgEl.naturalHeight - sy,
          Math.round(activeCrop.height * scaleY)
        )
      );

      // Compress diagram <= 800px JPEG (quality 0.80), stepping down if needed to stay Firestore-safe
      for (const [maxDim, quality] of [
        [MAX_DIAGRAM_DIM, DIAGRAM_JPEG_QUALITY],
        [640, 0.72],
        [480, 0.65],
      ] as const) {
        const outScale = Math.min(1, maxDim / Math.max(sw, sh));
        const dw = Math.max(1, Math.round(sw * outScale));
        const dh = Math.max(1, Math.round(sh * outScale));

        const canvas = document.createElement("canvas");
        canvas.width = dw;
        canvas.height = dh;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, dw, dh);
        ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, dw, dh);

        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        if (dataUrl.length <= MAX_DIAGRAM_DATA_URL_LEN || maxDim === 480) {
          onConfirm(dataUrl);
          return;
        }
      }
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex flex-col bg-slate-950 text-white">
      {/* Hidden Diagram Upload Input */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) setUploadedFile(picked);
          e.target.value = "";
        }}
        className="hidden"
      />

      {/* Top Header */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F59E0B]/20 text-[#F59E0B]">
            <Shapes className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white truncate">
              Attach Diagram to Q{questionNumber}
            </h3>
            <p className="text-xs text-slate-300 truncate">
              Crop only the figure, circuit, geometry diagram, or chemical
              structure
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
          aria-label="Close diagram cropper"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Page Switcher + Upload Custom Diagram */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-4 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {imageSources.map((src, idx) => (
            <button
              key={`${src.name}-${idx}`}
              type="button"
              onClick={() => {
                setUploadedFile(null);
                setSelectedIndex(idx);
              }}
              className={`rounded px-2.5 py-1 font-medium ${
                !uploadedFile && selectedIndex === idx
                  ? "bg-[#2563EB] text-white"
                  : "bg-slate-800 text-slate-300 hover:text-white"
              }`}
            >
              Source Page {idx + 1}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => uploadInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-100 hover:bg-slate-700"
        >
          <ImagePlus className="h-3.5 w-3.5 text-[#F59E0B]" />
          Upload Diagram Image
        </button>
      </div>

      {/* Interactive Crop Area */}
      <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-slate-950">
        {previewUrl ? (
          <ReactCrop
            crop={crop}
            onChange={(_pixel: PixelCrop, percent: Crop) => setCrop(percent)}
            onComplete={(pixel: PixelCrop) => setCompletedCrop(pixel)}
            className="max-h-[64dvh]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={previewUrl}
              alt={`Diagram source for Q${questionNumber}`}
              onLoad={(e) => {
                const t = e.currentTarget;
                setCompletedCrop({
                  unit: "px",
                  x: Math.round(t.width * 0.15),
                  y: Math.round(t.height * 0.15),
                  width: Math.round(t.width * 0.7),
                  height: Math.round(t.height * 0.5),
                });
              }}
              className="max-h-[64dvh] max-w-full w-auto object-contain select-none"
            />
          </ReactCrop>
        ) : (
          <div className="max-w-sm rounded-xl border border-dashed border-slate-700 bg-slate-900 p-8 text-center space-y-3">
            <Shapes className="mx-auto h-8 w-8 text-[#F59E0B]" />
            <p className="text-sm font-medium text-white">
              No source photo loaded in this tab
            </p>
            <p className="text-xs text-slate-300">
              Upload a photo of your textbook figure, circuit, or chemical
              structure to crop and attach it to Q{questionNumber}.
            </p>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-600"
            >
              <ImagePlus className="h-4 w-4" />
              Choose Diagram Photo
            </button>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="border-t border-slate-800 bg-slate-900 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!previewUrl || processing}
              onClick={() => void handleRotate90()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-45"
            >
              <RotateCw className="h-4 w-4" />
              Rotate 90°
            </button>
            <button
              type="button"
              disabled={!previewUrl || processing}
              onClick={handleReset}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-45"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
          </div>

          <button
            type="button"
            disabled={!previewUrl || processing}
            onClick={() => void handleAttachDiagram()}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-45"
          >
            <Check className="h-4 w-4" />
            {processing ? "Attaching..." : `Attach Diagram to Q${questionNumber}`}
          </button>
        </div>
      </div>
    </div>
  );
}
