export const DEFAULT_BRAND_PRIMARY = "#0B132B";

export function normalizeHexColor(value?: string | null): string {
  if (!value) return DEFAULT_BRAND_PRIMARY;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return DEFAULT_BRAND_PRIMARY;
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

/**
 * Extracts the dominant primary brand color from an image (base64 or URL)
 * using an offscreen 64x64 canvas, prioritizing saturated non-white pixels.
 */
export function extractDominantBrandColor(imageSrc: string): Promise<string> {
  if (typeof window === "undefined" || !imageSrc) {
    return Promise.resolve(DEFAULT_BRAND_PRIMARY);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(DEFAULT_BRAND_PRIMARY);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const buckets = new Map<
          string,
          { weight: number; rSum: number; gSum: number; bSum: number; count: number }
        >();

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];

          if (a < 128) continue; // skip transparent
          if (r > 235 && g > 235 && b > 235) continue; // skip white background

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const saturation = max === 0 ? 0 : (max - min) / max;

          // Skip very light low-saturation grays
          if (max > 210 && saturation < 0.15) continue;

          const rq = Math.floor(r / 24);
          const gq = Math.floor(g / 24);
          const bq = Math.floor(b / 24);
          const key = `${rq}-${gq}-${bq}`;

          // Prioritize vivid brand colors over neutral dark grays
          const weight = 1 + saturation * 4;
          const prev = buckets.get(key) || {
            weight: 0,
            rSum: 0,
            gSum: 0,
            bSum: 0,
            count: 0,
          };
          prev.weight += weight;
          prev.rSum += r;
          prev.gSum += g;
          prev.bSum += b;
          prev.count += 1;
          buckets.set(key, prev);
        }

        if (buckets.size === 0) {
          resolve(DEFAULT_BRAND_PRIMARY);
          return;
        }

        let best: {
          weight: number;
          rSum: number;
          gSum: number;
          bSum: number;
          count: number;
        } | null = null;

        for (const entry of buckets.values()) {
          if (!best || entry.weight > best.weight) {
            best = entry;
          }
        }

        if (!best || best.count === 0) {
          resolve(DEFAULT_BRAND_PRIMARY);
          return;
        }

        let rAvg = best.rSum / best.count;
        let gAvg = best.gSum / best.count;
        let bAvg = best.bSum / best.count;

        // Ensure good contrast on white paper / white badge text
        const luminance = (0.299 * rAvg + 0.587 * gAvg + 0.114 * bAvg) / 255;
        if (luminance > 0.72) {
          const factor = 0.72 / luminance;
          rAvg *= factor;
          gAvg *= factor;
          bAvg *= factor;
        }

        resolve(`#${toHex(rAvg)}${toHex(gAvg)}${toHex(bAvg)}`);
      } catch {
        resolve(DEFAULT_BRAND_PRIMARY);
      }
    };
    img.onerror = () => resolve(DEFAULT_BRAND_PRIMARY);
    img.src = imageSrc;
  });
}
