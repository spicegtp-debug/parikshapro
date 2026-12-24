"use client";

import jsQR from "jsqr";
import {
  gradeOmrGrayBuffer,
  OmrGrayGradeResult,
} from "@/lib/omr-grader-core";
import {
  computeOmrLayout,
  DecodedOmrQr,
  decodeOmrQr,
  OmrLayout,
  WARP_HEIGHT,
  WARP_WIDTH,
} from "@/lib/omr-layout";

export interface NormalizedCorner {
  x: number; // 0..1
  y: number; // 0..1
}

export interface ScanQualityAssessment {
  blurScore: number;
  meanBrightness: number;
  isBlurry: boolean;
  isTooDark: boolean;
  isGlareHigh: boolean;
  warningMessage: string | null;
}

export interface ProcessedOmrResult {
  autoDetected: boolean;
  corners: [
    NormalizedCorner,
    NormalizedCorner,
    NormalizedCorner,
    NormalizedCorner
  ]; // [TL, TR, BR, BL]
  sourcePreviewUrl: string;
  warpedDataUrl: string;
  decodedQr: DecodedOmrQr | null;
  layoutUsed: OmrLayout;
  grade: OmrGrayGradeResult;
  quality: ScanQualityAssessment;
}

interface CvLike {
  Mat: new (...args: unknown[]) => CvMatLike;
  MatVector: new () => CvMatVectorLike;
  Size: new (w: number, h: number) => unknown;
  Scalar: new (...args: unknown[]) => unknown;
  CV_8UC1: number;
  CV_8UC4: number;
  CV_32FC2: number;
  CV_64F: number;
  COLOR_RGBA2GRAY: number;
  COLOR_GRAY2RGBA: number;
  ADAPTIVE_THRESH_GAUSSIAN_C: number;
  THRESH_BINARY_INV: number;
  RETR_LIST: number;
  CHAIN_APPROX_SIMPLE: number;
  INTER_LINEAR: number;
  BORDER_CONSTANT: number;
  matFromArray: (
    rows: number,
    cols: number,
    type: number,
    arr: number[] | Uint8Array | Uint8ClampedArray
  ) => CvMatLike;
  matFromImageData: (imgData: ImageData) => CvMatLike;
  cvtColor: (src: CvMatLike, dst: CvMatLike, code: number) => void;
  GaussianBlur: (
    src: CvMatLike,
    dst: CvMatLike,
    ksize: unknown,
    sigmaX: number
  ) => void;
  adaptiveThreshold: (
    src: CvMatLike,
    dst: CvMatLike,
    maxValue: number,
    adaptiveMethod: number,
    thresholdType: number,
    blockSize: number,
    C: number
  ) => void;
  findContours: (
    img: CvMatLike,
    contours: CvMatVectorLike,
    hierarchy: CvMatLike,
    mode: number,
    method: number
  ) => void;
  contourArea: (contour: CvMatLike) => number;
  arcLength: (curve: CvMatLike, closed: boolean) => number;
  approxPolyDP: (
    curve: CvMatLike,
    approxCurve: CvMatLike,
    epsilon: number,
    closed: boolean
  ) => void;
  boundingRect: (contour: CvMatLike) => {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  moments: (contour: CvMatLike) => { m00: number; m10: number; m01: number };
  getPerspectiveTransform: (src: CvMatLike, dst: CvMatLike) => CvMatLike;
  warpPerspective: (
    src: CvMatLike,
    dst: CvMatLike,
    M: CvMatLike,
    dsize: unknown,
    flags?: number
  ) => void;
  Laplacian: (src: CvMatLike, dst: CvMatLike, ddepth: number) => void;
  meanStdDev: (src: CvMatLike, mean: CvMatLike, stddev: CvMatLike) => void;
  imshow?: (canvas: HTMLCanvasElement, mat: CvMatLike) => void;
}

interface CvMatLike {
  rows: number;
  cols: number;
  data: Uint8Array;
  data64F: Float64Array;
  roi: (rect: { x: number; y: number; width: number; height: number }) => CvMatLike;
  delete: () => void;
}

interface CvMatVectorLike {
  size: () => number;
  get: (index: number) => CvMatLike;
  delete: () => void;
}

const OPENCV_SCRIPT_URL = "/vendor/opencv-5.0.0.js";
let cvSingletonPromise: Promise<CvLike> | null = null;

/**
 * Lazy-loads the pinned self-hosted OpenCV.js WASM script ONLY when needed.
 * Never statically imports OpenCV into Next.js page chunks.
 */
export function loadOpenCv(
  onStatus?: (message: string) => void
): Promise<CvLike> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("OpenCV scanner requires browser runtime."));
  }

  const win = window as unknown as {
    cv?: (CvLike & { onRuntimeInitialized?: () => void }) | Promise<CvLike>;
  };

  if (win.cv && typeof (win.cv as CvLike).Mat === "function") {
    return Promise.resolve(win.cv as CvLike);
  }

  if (cvSingletonPromise) {
    return cvSingletonPromise;
  }

  cvSingletonPromise = new Promise<CvLike>((resolve, reject) => {
    onStatus?.("Downloading vision engine (~13 MB, cached for future scans)...");

    const handleReadyValue = async (rawCv: unknown) => {
      try {
        let resolved: unknown = rawCv;
        if (
          resolved &&
          typeof (resolved as Promise<unknown>).then === "function"
        ) {
          resolved = await (resolved as Promise<unknown>);
        }
        const cvObj = resolved as CvLike & {
          onRuntimeInitialized?: () => void;
        };
        if (cvObj && typeof cvObj.Mat === "function") {
          win.cv = cvObj;
          onStatus?.("Vision engine ready.");
          resolve(cvObj);
          return;
        }
        if (cvObj) {
          const prevCb = cvObj.onRuntimeInitialized;
          cvObj.onRuntimeInitialized = () => {
            prevCb?.();
            win.cv = cvObj;
            onStatus?.("Vision engine ready.");
            resolve(cvObj);
          };
          return;
        }
        reject(new Error("OpenCV.js initialized without cv namespace."));
      } catch (err) {
        cvSingletonPromise = null;
        reject(err);
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${OPENCV_SCRIPT_URL}"]`
    );
    if (existingScript && win.cv) {
      void handleReadyValue(win.cv);
      return;
    }

    const script = existingScript || document.createElement("script");
    script.src = OPENCV_SCRIPT_URL;
    script.async = true;

    script.onload = () => {
      onStatus?.("Initializing WASM computer vision runtime...");
      void handleReadyValue(win.cv);
    };
    script.onerror = () => {
      cvSingletonPromise = null;
      reject(
        new Error(
          "Could not load OpenCV vision engine (/vendor/opencv-5.0.0.js). Check network or refresh."
        )
      );
    };

    if (!existingScript) {
      document.head.appendChild(script);
    }
  });

  return cvSingletonPromise;
}

function createMatTracker() {
  const refs: Array<{ delete: () => void }> = [];
  return {
    track<T extends { delete: () => void }>(item: T): T {
      refs.push(item);
      return item;
    },
    disposeAll() {
      for (let i = refs.length - 1; i >= 0; i--) {
        try {
          refs[i].delete();
        } catch {
          // Ignore double-delete
        }
      }
      refs.length = 0;
    },
  };
}

export async function sourceToProcessingCanvas(
  source: File | Blob | HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  maxDim = 1800
): Promise<HTMLCanvasElement> {
  let width = 0;
  let height = 0;
  let drawable: CanvasImageSource;
  let objectUrlToRevoke: string | null = null;

  if (source instanceof Blob) {
    objectUrlToRevoke = URL.createObjectURL(source);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode uploaded photo."));
      el.src = objectUrlToRevoke!;
    });
    width = img.naturalWidth || img.width;
    height = img.naturalHeight || img.height;
    drawable = img;
  } else if (source instanceof HTMLVideoElement) {
    width = source.videoWidth;
    height = source.videoHeight;
    drawable = source;
  } else if (source instanceof HTMLImageElement) {
    width = source.naturalWidth || source.width;
    height = source.naturalHeight || source.height;
    drawable = source;
  } else {
    width = source.width;
    height = source.height;
    drawable = source;
  }

  if (width <= 0 || height <= 0) {
    if (objectUrlToRevoke) URL.revokeObjectURL(objectUrlToRevoke);
    throw new Error("Image has zero width or height.");
  }

  const scale = Math.min(1, maxDim / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    if (objectUrlToRevoke) URL.revokeObjectURL(objectUrlToRevoke);
    throw new Error("2D canvas unavailable.");
  }
  ctx.drawImage(drawable, 0, 0, targetW, targetH);

  if (objectUrlToRevoke) {
    URL.revokeObjectURL(objectUrlToRevoke);
  }
  return canvas;
}

function computeQualityFromGray(
  cv: CvLike,
  grayMat: CvMatLike
): ScanQualityAssessment {
  const tracker = createMatTracker();
  try {
    const lap = tracker.track(new cv.Mat());
    const mean = tracker.track(new cv.Mat());
    const stddev = tracker.track(new cv.Mat());
    const grayMean = tracker.track(new cv.Mat());
    const grayStd = tracker.track(new cv.Mat());

    cv.Laplacian(grayMat, lap, cv.CV_64F);
    cv.meanStdDev(lap, mean, stddev);
    cv.meanStdDev(grayMat, grayMean, grayStd);

    const stdVal = stddev.data64F?.[0] ?? 15;
    const blurScore = Number((stdVal * stdVal).toFixed(1));
    const meanBrightness = Number((grayMean.data64F?.[0] ?? 128).toFixed(1));

    const isBlurry = blurScore < 70;
    const isTooDark = meanBrightness < 60;
    const isGlareHigh = meanBrightness > 238;

    let warningMessage: string | null = null;
    if (isBlurry) {
      warningMessage = "Slightly blurry — hold steady for sharper focus.";
    } else if (isTooDark) {
      warningMessage = "Low lighting detected — enable flashlight or move to bright light.";
    } else if (isGlareHigh) {
      warningMessage = "Bright glare detected — tilt phone slightly to avoid reflection.";
    }

    return {
      blurScore,
      meanBrightness,
      isBlurry,
      isTooDark,
      isGlareHigh,
      warningMessage,
    };
  } finally {
    tracker.disposeAll();
  }
}

function detectFourFiducials(
  cv: CvLike,
  grayMat: CvMatLike
): {
  autoDetected: boolean;
  corners: [
    NormalizedCorner,
    NormalizedCorner,
    NormalizedCorner,
    NormalizedCorner
  ];
} {
  const w = grayMat.cols;
  const h = grayMat.rows;
  const areaTotal = w * h;
  const fallback: [
    NormalizedCorner,
    NormalizedCorner,
    NormalizedCorner,
    NormalizedCorner
  ] = [
    { x: 0.08, y: 0.06 },
    { x: 0.92, y: 0.06 },
    { x: 0.92, y: 0.94 },
    { x: 0.08, y: 0.94 },
  ];

  const tracker = createMatTracker();
  try {
    const blurred = tracker.track(new cv.Mat());
    const thresh = tracker.track(new cv.Mat());
    const contours = tracker.track(new cv.MatVector());
    const hierarchy = tracker.track(new cv.Mat());

    cv.GaussianBlur(grayMat, blurred, new cv.Size(5, 5), 0);
    cv.adaptiveThreshold(
      blurred,
      thresh,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY_INV,
      25,
      10
    );

    cv.findContours(
      thresh,
      contours,
      hierarchy,
      cv.RETR_LIST,
      cv.CHAIN_APPROX_SIMPLE
    );

    type Candidate = {
      cx: number;
      cy: number;
      area: number;
      score: number;
    };

    const quads: Record<"TL" | "TR" | "BR" | "BL", Candidate[]> = {
      TL: [],
      TR: [],
      BR: [],
      BL: [],
    };

    const count = contours.size();
    for (let i = 0; i < count; i++) {
      const cnt = tracker.track(contours.get(i));
      const area = cv.contourArea(cnt);
      const frac = area / areaTotal;
      if (frac < 0.00018 || frac > 0.025) continue;

      const peri = cv.arcLength(cnt, true);
      const approx = tracker.track(new cv.Mat());
      cv.approxPolyDP(cnt, approx, 0.04 * peri, true);
      if (approx.rows !== 4) continue;

      const rect = cv.boundingRect(approx);
      const aspect = rect.width / Math.max(1, rect.height);
      if (aspect < 0.65 || aspect > 1.55) continue;

      const rectArea = rect.width * rect.height;
      const fillRatio = area / Math.max(1, rectArea);
      if (fillRatio < 0.65) continue;

      const m = cv.moments(cnt);
      if (m.m00 === 0) continue;
      const cx = m.m10 / m.m00;
      const cy = m.m01 / m.m00;

      // Verify solid dark square interior on grayMat
      const rX = Math.max(0, Math.round(cx - rect.width * 0.25));
      const rY = Math.max(0, Math.round(cy - rect.height * 0.25));
      const rW = Math.max(2, Math.min(w - rX, Math.round(rect.width * 0.5)));
      const rH = Math.max(2, Math.min(h - rY, Math.round(rect.height * 0.5)));
      const roi = tracker.track(grayMat.roi({ x: rX, y: rY, width: rW, height: rH }));
      const mMat = tracker.track(new cv.Mat());
      const sMat = tracker.track(new cv.Mat());
      cv.meanStdDev(roi, mMat, sMat);
      const innerLuma = mMat.data64F?.[0] ?? 255;
      if (innerLuma > 125) continue;

      const normX = cx / w;
      const normY = cy / h;
      const cornerBias =
        normX < 0.45 && normY < 0.45
          ? "TL"
          : normX > 0.55 && normY < 0.45
          ? "TR"
          : normX > 0.55 && normY > 0.55
          ? "BR"
          : normX < 0.45 && normY > 0.55
          ? "BL"
          : null;
      if (!cornerBias) continue;

      // Prefer squares closer to outer corners with crisp fill & high contrast
      const distToCorner =
        cornerBias === "TL"
          ? Math.hypot(normX, normY)
          : cornerBias === "TR"
          ? Math.hypot(1 - normX, normY)
          : cornerBias === "BR"
          ? Math.hypot(1 - normX, 1 - normY)
          : Math.hypot(normX, 1 - normY);
      const score = fillRatio * 2 + (1 - distToCorner) * 1.5 - innerLuma / 255;

      quads[cornerBias].push({ cx: normX, cy: normY, area, score });
    }

    const pickBest = (arr: Candidate[]) =>
      arr.sort((a, b) => b.score - a.score)[0] || null;

    const tl = pickBest(quads.TL);
    const tr = pickBest(quads.TR);
    const br = pickBest(quads.BR);
    const bl = pickBest(quads.BL);

    if (tl && tr && br && bl) {
      return {
        autoDetected: true,
        corners: [
          { x: tl.cx, y: tl.cy },
          { x: tr.cx, y: tr.cy },
          { x: br.cx, y: br.cy },
          { x: bl.cx, y: bl.cy },
        ],
      };
    }
    return { autoDetected: false, corners: fallback };
  } finally {
    tracker.disposeAll();
  }
}

function tryDecodeQrFromWarpedCanvas(
  warpedCanvas: HTMLCanvasElement,
  qrBox: OmrLayout["qrBox"]
): DecodedOmrQr | null {
  const ctx = warpedCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  const pad = 28;
  const x = Math.max(0, Math.floor(qrBox.xPx - pad));
  const y = Math.max(0, Math.floor(qrBox.yPx - pad));
  const w = Math.min(WARP_WIDTH - x, Math.ceil(qrBox.widthPx + pad * 2));
  const h = Math.min(WARP_HEIGHT - y, Math.ceil(qrBox.heightPx + pad * 2));
  if (w <= 10 || h <= 10) return null;

  const imgData = ctx.getImageData(x, y, w, h);
  const pass1 = jsQR(imgData.data, w, h, { inversionAttempts: "attemptBoth" });
  if (pass1?.data) {
    const decoded = decodeOmrQr(pass1.data);
    if (decoded) return decoded;
  }

  // Contrast-boosted binary pass if dim/photocopied sheet missed first pass
  const enhanced = new Uint8ClampedArray(imgData.data);
  for (let i = 0; i < enhanced.length; i += 4) {
    const lum = enhanced[i] * 0.299 + enhanced[i + 1] * 0.587 + enhanced[i + 2] * 0.114;
    const bin = lum < 140 ? 0 : 255;
    enhanced[i] = bin;
    enhanced[i + 1] = bin;
    enhanced[i + 2] = bin;
    enhanced[i + 3] = 255;
  }
  const pass2 = jsQR(enhanced, w, h, { inversionAttempts: "attemptBoth" });
  if (pass2?.data) {
    return decodeOmrQr(pass2.data);
  }
  return null;
}

function warpAndGradeCanvas(
  cv: CvLike,
  procCanvas: HTMLCanvasElement,
  corners: [
    NormalizedCorner,
    NormalizedCorner,
    NormalizedCorner,
    NormalizedCorner
  ],
  initialLayout: OmrLayout,
  allowMsqHint?: boolean
): {
  warpedDataUrl: string;
  decodedQr: DecodedOmrQr | null;
  layoutUsed: OmrLayout;
  grade: OmrGrayGradeResult;
  quality: ScanQualityAssessment;
} {
  const tracker = createMatTracker();
  try {
    const pCtx = procCanvas.getContext("2d", { willReadFrequently: true });
    if (!pCtx) throw new Error("Canvas context missing.");
    const srcImgData = pCtx.getImageData(
      0,
      0,
      procCanvas.width,
      procCanvas.height
    );
    const srcRgba = tracker.track(cv.matFromImageData(srcImgData));
    const srcGray = tracker.track(new cv.Mat());
    cv.cvtColor(srcRgba, srcGray, cv.COLOR_RGBA2GRAY);

    const quality = computeQualityFromGray(cv, srcGray);

    const srcPts = tracker.track(
      cv.matFromArray(4, 1, cv.CV_32FC2, [
        corners[0].x * procCanvas.width,
        corners[0].y * procCanvas.height,
        corners[1].x * procCanvas.width,
        corners[1].y * procCanvas.height,
        corners[2].x * procCanvas.width,
        corners[2].y * procCanvas.height,
        corners[3].x * procCanvas.width,
        corners[3].y * procCanvas.height,
      ])
    );

    const dstPts = tracker.track(
      cv.matFromArray(4, 1, cv.CV_32FC2, [
        initialLayout.fiducials[0].cxPx,
        initialLayout.fiducials[0].cyPx,
        initialLayout.fiducials[1].cxPx,
        initialLayout.fiducials[1].cyPx,
        initialLayout.fiducials[2].cxPx,
        initialLayout.fiducials[2].cyPx,
        initialLayout.fiducials[3].cxPx,
        initialLayout.fiducials[3].cyPx,
      ])
    );

    const transform = tracker.track(cv.getPerspectiveTransform(srcPts, dstPts));
    const warpedRgba = tracker.track(new cv.Mat());
    cv.warpPerspective(
      srcRgba,
      warpedRgba,
      transform,
      new cv.Size(WARP_WIDTH, WARP_HEIGHT),
      cv.INTER_LINEAR
    );

    const warpedCanvas = document.createElement("canvas");
    warpedCanvas.width = WARP_WIDTH;
    warpedCanvas.height = WARP_HEIGHT;
    const wCtx = warpedCanvas.getContext("2d", { willReadFrequently: true });
    if (!wCtx) throw new Error("Could not create warped canvas context.");

    const outImageData = new ImageData(
      new Uint8ClampedArray(warpedRgba.data),
      WARP_WIDTH,
      WARP_HEIGHT
    );
    wCtx.putImageData(outImageData, 0, 0);

    const warpedDataUrl = warpedCanvas.toDataURL("image/jpeg", 0.85);
    const decodedQr = tryDecodeQrFromWarpedCanvas(
      warpedCanvas,
      initialLayout.qrBox
    );

    // If QR specifies an exact questionCount, rebuild canonical layout to match
    const layoutUsed = decodedQr
      ? computeOmrLayout({
          questionCount: decodedQr.questionCount,
          optionCount: 4,
          layoutVersion: decodedQr.layoutVersion,
          rollDigits: initialLayout.rollDigits,
          allowMsq: allowMsqHint ?? initialLayout.allowMsq,
        })
      : initialLayout;

    const warpedGray = tracker.track(new cv.Mat());
    cv.cvtColor(warpedRgba, warpedGray, cv.COLOR_RGBA2GRAY);

    const grayCopy = new Uint8Array(warpedGray.data);
    const grade = gradeOmrGrayBuffer(
      grayCopy,
      WARP_WIDTH,
      WARP_HEIGHT,
      layoutUsed
    );

    return {
      warpedDataUrl,
      decodedQr,
      layoutUsed,
      grade,
      quality,
    };
  } finally {
    tracker.disposeAll();
  }
}

export async function processOmrImage(
  imageSource:
    | File
    | Blob
    | HTMLImageElement
    | HTMLCanvasElement
    | HTMLVideoElement,
  options?: {
    questionCountHint?: number;
    allowMsqHint?: boolean;
    onEngineStatus?: (msg: string) => void;
  }
): Promise<ProcessedOmrResult> {
  const cv = await loadOpenCv(options?.onEngineStatus);
  const procCanvas = await sourceToProcessingCanvas(imageSource, 1800);
  const sourcePreviewUrl = procCanvas.toDataURL("image/jpeg", 0.85);

  const tracker = createMatTracker();
  let detected: ReturnType<typeof detectFourFiducials>;
  try {
    const pCtx = procCanvas.getContext("2d", { willReadFrequently: true });
    if (!pCtx) throw new Error("Canvas context missing.");
    const imgData = pCtx.getImageData(0, 0, procCanvas.width, procCanvas.height);
    const srcRgba = tracker.track(cv.matFromImageData(imgData));
    const srcGray = tracker.track(new cv.Mat());
    cv.cvtColor(srcRgba, srcGray, cv.COLOR_RGBA2GRAY);
    detected = detectFourFiducials(cv, srcGray);
  } finally {
    tracker.disposeAll();
  }

  const initialLayout = computeOmrLayout({
    questionCount: Math.max(1, Math.min(200, options?.questionCountHint || 20)),
    optionCount: 4,
    layoutVersion: "v1",
    rollDigits: 6,
    allowMsq: Boolean(options?.allowMsqHint),
  });

  const warped = warpAndGradeCanvas(
    cv,
    procCanvas,
    detected.corners,
    initialLayout,
    options?.allowMsqHint
  );

  return {
    autoDetected: detected.autoDetected,
    corners: detected.corners,
    sourcePreviewUrl,
    ...warped,
  };
}

export async function warpFromManualCorners(
  imageSource:
    | File
    | Blob
    | HTMLImageElement
    | HTMLCanvasElement
    | HTMLVideoElement,
  corners: [
    NormalizedCorner,
    NormalizedCorner,
    NormalizedCorner,
    NormalizedCorner
  ],
  options?: {
    questionCountHint?: number;
    allowMsqHint?: boolean;
  }
): Promise<ProcessedOmrResult> {
  const cv = await loadOpenCv();
  const procCanvas = await sourceToProcessingCanvas(imageSource, 1800);
  const sourcePreviewUrl = procCanvas.toDataURL("image/jpeg", 0.85);

  const initialLayout = computeOmrLayout({
    questionCount: Math.max(1, Math.min(200, options?.questionCountHint || 20)),
    optionCount: 4,
    layoutVersion: "v1",
    rollDigits: 6,
    allowMsq: Boolean(options?.allowMsqHint),
  });

  const warped = warpAndGradeCanvas(
    cv,
    procCanvas,
    corners,
    initialLayout,
    options?.allowMsqHint
  );

  return {
    autoDetected: false,
    corners,
    sourcePreviewUrl,
    ...warped,
  };
}
