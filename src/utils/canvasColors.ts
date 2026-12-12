import { CreativeCanvasBackground, CreativeCanvasDoc } from '../types/models';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HsvColor {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function normalizeHex6(raw: string): string | null {
  const s = raw.trim().toUpperCase();
  const bare = s.startsWith('#') ? s.slice(1) : s;
  if (/^[0-9A-F]{6}$/.test(bare)) return `#${bare}`;
  if (/^[0-9A-F]{3}$/.test(bare)) {
    return `#${bare[0]}${bare[0]}${bare[1]}${bare[1]}${bare[2]}${bare[2]}`;
  }
  return null;
}

export function hexToRgb(hex: string): RgbColor | null {
  const norm = normalizeHex6(hex);
  if (!norm) return null;
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) =>
    clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function rgbToHsv(r: number, g: number, b: number): HsvColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h: Math.round(h), s: Math.round(s), v: Math.round(v) };
}

export function hsvToRgb(h: number, s: number, v: number): RgbColor {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const vn = clamp(v, 0, 100) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;

  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }

  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  if (sn === 0) {
    const val = Math.round(ln * 255);
    return { r: val, g: val, b: val };
  }

  const hue2rgb = (p: number, q: number, tRaw: number) => {
    let t = tRaw;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  };
}

export function hexToRgbaCss(color: string, opacity = 1): string {
  const alpha = clamp(opacity, 0, 1);
  if (alpha >= 0.999) return color;
  const rgb = hexToRgb(color);
  if (!rgb) return color;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number(alpha.toFixed(3))})`;
}

export function parseAnyColorToRgb(color: string): RgbColor | null {
  const fromHex = hexToRgb(color);
  if (fromHex) return fromHex;
  const rgbMatch = color.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i
  );
  if (rgbMatch) {
    return {
      r: clamp(Number(rgbMatch[1]), 0, 255),
      g: clamp(Number(rgbMatch[2]), 0, 255),
      b: clamp(Number(rgbMatch[3]), 0, 255),
    };
  }
  const hslMatch = color.match(
    /^hsla?\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)%\s*,\s*(\d+(?:\.\d+)?)%/i
  );
  if (hslMatch) {
    return hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
  }
  return null;
}

export function getRelativeLuminance(color: string): number {
  const rgb = parseAnyColorToRgb(color);
  if (!rgb) return 1;
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(rgb.r) + 0.7152 * toLin(rgb.g) + 0.0722 * toLin(rgb.b);
}

export function isDarkColor(color?: string): boolean {
  if (!color || color === 'transparent') return false;
  return getRelativeLuminance(color) < 0.22;
}

export function resolveCanvasBackgroundInfo(
  doc: Pick<CreativeCanvasDoc, 'background' | 'backgroundColor'>
): {
  baseColor: string | null;
  isDark: boolean;
  isTransparent: boolean;
  pattern: CreativeCanvasBackground;
  dotRgba: string;
  gridRgba: string;
  lineRgba: string;
} {
  const isTransparent = doc.background === 'transparent';
  let baseColor: string | null = null;
  if (!isTransparent) {
    const explicit = doc.backgroundColor ? normalizeHex6(doc.backgroundColor) : null;
    if (explicit) {
      baseColor = explicit;
    } else if (doc.background === 'dark') {
      baseColor = '#1A1C1A';
    } else if (doc.background === 'warm_paper') {
      baseColor = '#FAF7F0';
    } else if (doc.background === 'lined') {
      baseColor = '#FFFEFA';
    } else {
      baseColor = '#FFFFFF';
    }
  }

  const isDark = baseColor ? isDarkColor(baseColor) : false;

  return {
    baseColor,
    isDark,
    isTransparent,
    pattern: doc.background,
    dotRgba: isDark ? 'rgba(236, 234, 228, 0.16)' : 'rgba(30, 31, 28, 0.18)',
    gridRgba: isDark ? 'rgba(236, 234, 228, 0.08)' : 'rgba(30, 31, 28, 0.08)',
    lineRgba: isDark ? 'rgba(130, 175, 210, 0.16)' : 'rgba(59, 102, 140, 0.16)',
  };
}

export type CanvasBackgroundGroupKey =
  | 'light_neutral'
  | 'neutral_greys'
  | 'dark_tones'
  | 'warm_pastel'
  | 'cool_pastel';

export interface CanvasBackgroundPresetGroup {
  key: CanvasBackgroundGroupKey;
  colors: Array<{ hex: string; name: string }>;
}

/**
 * Comfortable, eye-friendly canvas background palette presets.
 * Deliberately avoids overly bright neon or harsh high-glare pure black combinations.
 */
export const CANVAS_BACKGROUND_PRESET_GROUPS: CanvasBackgroundPresetGroup[] = [
  {
    key: 'light_neutral',
    colors: [
      { hex: '#FFFFFF', name: 'Crisp White' },
      { hex: '#FAF7F0', name: 'Warm Paper' },
      { hex: '#F4F3EE', name: 'Alabaster' },
      { hex: '#F3F5F7', name: 'Cool Mist White' },
      { hex: '#EDEAE2', name: 'Oat Linen' },
    ],
  },
  {
    key: 'neutral_greys',
    colors: [
      { hex: '#E3E5E4', name: 'Soft Stone' },
      { hex: '#D4D6D4', name: 'Pebble Grey' },
      { hex: '#A5AAA6', name: 'Muted Ash' },
      { hex: '#525654', name: 'Graphite' },
      { hex: '#343836', name: 'Charcoal Slate' },
    ],
  },
  {
    key: 'dark_tones',
    colors: [
      { hex: '#1A1C1A', name: 'Moss Charcoal' },
      { hex: '#1B1F26', name: 'Midnight Slate' },
      { hex: '#221E1C', name: 'Warm Espresso' },
      { hex: '#182420', name: 'Deep Forest' },
      { hex: '#1F242D', name: 'Ink Navy' },
    ],
  },
  {
    key: 'warm_pastel',
    colors: [
      { hex: '#FAF1D6', name: 'Butter Cream' },
      { hex: '#F7E7E2', name: 'Blush Clay' },
      { hex: '#F8ECE0', name: 'Apricot Mist' },
      { hex: '#EFE4D4', name: 'Warm Sand' },
      { hex: '#F4E5EE', name: 'Dusty Rose' },
    ],
  },
  {
    key: 'cool_pastel',
    colors: [
      { hex: '#E6EFEA', name: 'Sage Mist' },
      { hex: '#E6EFF6', name: 'Ice Blue' },
      { hex: '#ECE8F4', name: 'Lavender Fog' },
      { hex: '#E3F0EE', name: 'Seafoam' },
      { hex: '#E6ECEF', name: 'Slate Cloud' },
    ],
  },
];

export type ColorPaletteCategoryKey =
  | 'basic'
  | 'neutral'
  | 'pastel'
  | 'warm'
  | 'cool'
  | 'dark';

export const COLOR_PICKER_PALETTES: Record<ColorPaletteCategoryKey, string[]> = {
  basic: [
    '#1E1F1C',
    '#FFFFFF',
    '#2F5E4E',
    '#2B5B84',
    '#9E4739',
    '#C6862C',
    '#6B5B95',
    '#3E7B67',
    '#D9534F',
    '#4A7C59',
    '#5C7CFA',
    '#E07A5F',
  ],
  neutral: [
    '#161715',
    '#2D2F2B',
    '#4F4D47',
    '#74726B',
    '#9D9A91',
    '#C4C1B8',
    '#DFDCD3',
    '#EFECE5',
    '#FAF7F0',
    '#FFFFFF',
    '#64748B',
    '#94A3B8',
  ],
  pastel: [
    '#FAF0CA',
    '#F7E8E4',
    '#E9F2EC',
    '#E6EEF5',
    '#EFE7FB',
    '#FCE7F3',
    '#FEF3C7',
    '#DCFCE7',
    '#DBEAFE',
    '#E0E7FF',
    '#FDE2D8',
    '#E2F1EE',
  ],
  warm: [
    '#7C2D12',
    '#9E4739',
    '#B45309',
    '#C86446',
    '#D97706',
    '#E07A5F',
    '#D4A373',
    '#E9B44C',
    '#F2CC8F',
    '#EA580C',
    '#BE123C',
    '#A16207',
  ],
  cool: [
    '#1E3A5F',
    '#2B5B84',
    '#2F5E4E',
    '#0F766E',
    '#0369A1',
    '#4338CA',
    '#4F6F62',
    '#5B84B1',
    '#6BAF96',
    '#81B29A',
    '#7C9EB2',
    '#6D597A',
  ],
  dark: [
    '#111312',
    '#1A1C1A',
    '#232421',
    '#1E242E',
    '#2A1E24',
    '#182923',
    '#2B2620',
    '#2E294E',
    '#3D405B',
    '#36454F',
    '#4A2C2A',
    '#1F2937',
  ],
};
