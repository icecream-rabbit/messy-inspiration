const SAVED_PALETTE_KEY = 'messy_creative_palette_v1';

export const DEFAULT_CUSTOM_PALETTE: string[] = [
  '#2F5E4E',
  '#E07A5F',
  '#F2CC8F',
  '#3D405B',
  '#81B29A',
  '#D4A373',
];

export function normalizeHexColor(color: string): string {
  const c = color.trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(c)) return c;
  if (/^#[0-9A-F]{3}$/.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  }
  return color.trim();
}

export function loadSavedCustomColors(): string[] {
  try {
    const raw = window.localStorage.getItem(SAVED_PALETTE_KEY);
    if (!raw) return DEFAULT_CUSTOM_PALETTE;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(
        (x): x is string => typeof x === 'string' && /^#[0-9a-fA-F]{6}$/.test(x)
      );
      return valid.length > 0 ? valid.slice(0, 18) : DEFAULT_CUSTOM_PALETTE;
    }
  } catch {
    // ignore storage read issues
  }
  return DEFAULT_CUSTOM_PALETTE;
}

export function saveCustomColor(color: string): string[] {
  const normalized = normalizeHexColor(color);
  const current = loadSavedCustomColors();
  const next = [normalized, ...current.filter((c) => c !== normalized)].slice(0, 18);
  try {
    window.localStorage.setItem(SAVED_PALETTE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota issues
  }
  return next;
}

export function removeCustomColor(color: string): string[] {
  const normalized = normalizeHexColor(color);
  const next = loadSavedCustomColors().filter((c) => c !== normalized);
  try {
    window.localStorage.setItem(SAVED_PALETTE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function colorDistanceSq(
  a: [number, number, number],
  b: [number, number, number]
): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

/**
 * Lightweight client-side dominant colour extraction via quantized 64x64 sampling.
 * Does not mutate or upload the user's image blob.
 */
export async function extractDominantColorsFromBlob(
  blob?: Blob,
  imageUrl?: string,
  maxColors = 6
): Promise<string[]> {
  if (!blob && !imageUrl) return [];
  const src = blob ? URL.createObjectURL(blob) : (imageUrl as string);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      if (!blob) el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load error'));
      el.src = src;
    });

    const sampleSize = 64;
    const canvas = document.createElement('canvas');
    canvas.width = sampleSize;
    canvas.height = sampleSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, sampleSize, sampleSize);

    const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;
    const buckets = new Map<
      string,
      { rSum: number; gSum: number; bSum: number; count: number; score: number }
    >();

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 120) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // Quantize to 24-step buckets (approx 11 bins per channel)
      const qr = Math.round(r / 24) * 24;
      const qg = Math.round(g / 24) * 24;
      const qb = Math.round(b / 24) * 24;
      const key = `${qr},${qg},${qb}`;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chromaBoost = 1 + (maxC - minC) / 140;
      const existing = buckets.get(key);
      if (existing) {
        existing.rSum += r;
        existing.gSum += g;
        existing.bSum += b;
        existing.count += 1;
        existing.score += chromaBoost;
      } else {
        buckets.set(key, {
          rSum: r,
          gSum: g,
          bSum: b,
          count: 1,
          score: chromaBoost,
        });
      }
    }

    const sorted = Array.from(buckets.values()).sort((a, b) => b.score - a.score);
    const chosenRgb: Array<[number, number, number]> = [];
    const results: string[] = [];

    for (const bucket of sorted) {
      const avg: [number, number, number] = [
        bucket.rSum / bucket.count,
        bucket.gSum / bucket.count,
        bucket.bSum / bucket.count,
      ];
      const tooClose = chosenRgb.some((prev) => colorDistanceSq(prev, avg) < 2200);
      if (tooClose) continue;
      chosenRgb.push(avg);
      results.push(rgbToHex(avg[0], avg[1], avg[2]));
      if (results.length >= maxColors) break;
    }

    return results;
  } catch {
    return [];
  } finally {
    if (blob) {
      URL.revokeObjectURL(src);
    }
  }
}
