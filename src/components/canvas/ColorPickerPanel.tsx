import React, { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  COLOR_PICKER_PALETTES,
  ColorPaletteCategoryKey,
  HsvColor,
  clamp,
  hexToRgb,
  hexToRgbaCss,
  hslToRgb,
  hsvToRgb,
  normalizeHex6,
  rgbToHex,
  rgbToHsl,
  rgbToHsv,
} from '../../utils/canvasColors';

interface ColorPickerPanelProps {
  color: string;
  onChangeColor: (hex: string) => void;
  opacity?: number;
  onChangeOpacity?: (alpha: number) => void;
  showOpacity?: boolean;
  savedColors?: string[];
  onSaveCustomColor?: (hex: string) => void;
  onRemoveCustomColor?: (hex: string) => void;
  compact?: boolean;
}

const PALETTE_KEYS: ColorPaletteCategoryKey[] = [
  'basic',
  'neutral',
  'pastel',
  'warm',
  'cool',
  'dark',
];

export const ColorPickerPanel: React.FC<ColorPickerPanelProps> = ({
  color,
  onChangeColor,
  opacity = 1,
  onChangeOpacity,
  showOpacity = false,
  savedColors,
  onSaveCustomColor,
  onRemoveCustomColor,
  compact = false,
}) => {
  const { t } = useI18n();
  const c = t.creativeCanvas;
  const cp = c.colorPicker;

  const safeHex = normalizeHex6(color) ?? '#2F5E4E';
  const initialRgb = hexToRgb(safeHex) ?? { r: 47, g: 94, b: 78 };

  const [hsv, setHsv] = useState<HsvColor>(() =>
    rgbToHsv(initialRgb.r, initialRgb.g, initialRgb.b)
  );
  const [hexDraft, setHexDraft] = useState<string>(safeHex);
  const [inputMode, setInputMode] = useState<'hex' | 'rgb' | 'hsl'>('hex');
  const [paletteTab, setPaletteTab] = useState<ColorPaletteCategoryKey>('basic');

  const lastEmittedHexRef = useRef<string>(safeHex);
  const fieldRef = useRef<HTMLDivElement>(null);

  // Sync external color updates without clobbering hue when dragging at S=0 or V=0
  useEffect(() => {
    const norm = normalizeHex6(color);
    if (!norm) return;
    setHexDraft(norm);
    if (norm !== lastEmittedHexRef.current) {
      const rgb = hexToRgb(norm);
      if (rgb) {
        setHsv((prev) => {
          const next = rgbToHsv(rgb.r, rgb.g, rgb.b);
          if (next.s === 0) return { ...next, h: prev.h };
          return next;
        });
      }
      lastEmittedHexRef.current = norm;
    }
  }, [color]);

  const emitFromHsv = (nextHsv: HsvColor) => {
    setHsv(nextHsv);
    const rgb = hsvToRgb(nextHsv.h, nextHsv.s, nextHsv.v);
    const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
    lastEmittedHexRef.current = hex;
    setHexDraft(hex);
    onChangeColor(hex);
  };

  const emitFromRgb = (r: number, g: number, b: number) => {
    const hex = rgbToHex(r, g, b);
    const nextHsv = rgbToHsv(clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255));
    setHsv((prev) => (nextHsv.s === 0 ? { ...nextHsv, h: prev.h } : nextHsv));
    lastEmittedHexRef.current = hex;
    setHexDraft(hex);
    onChangeColor(hex);
  };

  const handleFieldPointer = (clientX: number, clientY: number) => {
    const el = fieldRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = clamp(((clientX - rect.left) / Math.max(1, rect.width)) * 100, 0, 100);
    const v = clamp((1 - (clientY - rect.top) / Math.max(1, rect.height)) * 100, 0, 100);
    emitFromHsv({ h: hsv.h, s: Math.round(s), v: Math.round(v) });
  };

  const startFieldDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    handleFieldPointer(e.clientX, e.clientY);
    const onMove = (me: PointerEvent) => handleFieldPointer(me.clientX, me.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const currentRgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
  const currentHsl = rgbToHsl(currentRgb.r, currentRgb.g, currentRgb.b);
  const pureHueRgb = hsvToRgb(hsv.h, 100, 100);
  const pureHueCss = rgbToHex(pureHueRgb.r, pureHueRgb.g, pureHueRgb.b);

  const commitHexDraft = (raw: string) => {
    const norm = normalizeHex6(raw);
    if (norm) {
      const rgb = hexToRgb(norm);
      if (rgb) {
        const nextHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        setHsv((prev) => (nextHsv.s === 0 ? { ...nextHsv, h: prev.h } : nextHsv));
      }
      lastEmittedHexRef.current = norm;
      setHexDraft(norm);
      onChangeColor(norm);
    } else {
      setHexDraft(safeHex);
    }
  };

  return (
    <div className="space-y-2.5 text-xs select-none">
      {/* 2D Saturation / Value Spectrum Field */}
      <div
        ref={fieldRef}
        role="slider"
        tabIndex={0}
        aria-label={cp.spectrumLabel}
        aria-valuetext={`${safeHex} (${Math.round(hsv.s)}%, ${Math.round(hsv.v)}%)`}
        onPointerDown={startFieldDrag}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 3;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            emitFromHsv({ ...hsv, s: clamp(hsv.s + step, 0, 100) });
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            emitFromHsv({ ...hsv, s: clamp(hsv.s - step, 0, 100) });
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            emitFromHsv({ ...hsv, v: clamp(hsv.v + step, 0, 100) });
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            emitFromHsv({ ...hsv, v: clamp(hsv.v - step, 0, 100) });
          }
        }}
        style={{
          backgroundColor: pureHueCss,
          backgroundImage:
            'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #FFFFFF, transparent)',
        }}
        className={`relative w-full ${
          compact ? 'h-32' : 'h-36'
        } rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 cursor-crosshair touch-none overflow-hidden focus-visible:outline-2 focus-visible:outline-[#2F5E4E]`}
      >
        <div
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            backgroundColor: safeHex,
          }}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)] pointer-events-none"
        />
      </div>

      {/* Preview Swatch + Hue & Opacity Sliders */}
      <div className="flex items-center gap-2.5">
        {/* Live Preview with checkerboard transparency backing */}
        <div
          className="relative w-9 h-9 rounded-lg border border-[#1E1F1C]/18 dark:border-white/18 shrink-0 overflow-hidden"
          style={{
            backgroundImage:
              'conic-gradient(#D8D6CF 90deg, #FFFFFF 90deg 180deg, #D8D6CF 180deg 270deg, #FFFFFF 270deg)',
            backgroundSize: '10px 10px',
          }}
          title={`${safeHex} (${Math.round(opacity * 100)}%)`}
        >
          <div
            className="absolute inset-0"
            style={{ backgroundColor: hexToRgbaCss(safeHex, showOpacity ? opacity : 1) }}
          />
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          {/* Hue Slider */}
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={360}
              value={hsv.h}
              onChange={(e) => emitFromHsv({ ...hsv, h: Number(e.target.value) })}
              aria-label={cp.hueLabel}
              style={{
                background:
                  'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
              }}
              className="w-full h-3 rounded-full appearance-none cursor-pointer border border-black/15 dark:border-white/15 accent-white touch-none"
            />
          </div>

          {/* Opacity Slider (when supported) */}
          {showOpacity && onChangeOpacity && (
            <div className="flex items-center gap-2">
              <div
                className="relative flex-1 h-3 rounded-full border border-black/15 dark:border-white/15 overflow-hidden flex items-center"
                style={{
                  backgroundImage:
                    'conic-gradient(#D8D6CF 90deg, #FFFFFF 90deg 180deg, #D8D6CF 180deg 270deg, #FFFFFF 270deg)',
                  backgroundSize: '8px 8px',
                }}
              >
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: `linear-gradient(to right, transparent, ${safeHex})`,
                  }}
                />
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={1}
                  value={Math.round(clamp(opacity, 0.05, 1) * 100)}
                  onChange={(e) => onChangeOpacity(Number(e.target.value) / 100)}
                  aria-label={c.opacityLabel}
                  className="relative w-full h-full opacity-90 cursor-pointer accent-[#2F5E4E] bg-transparent touch-none"
                />
              </div>
              <span className="font-tabular text-[10.5px] w-8 text-right text-[#4F4D47] dark:text-[#C2BEB5]">
                {Math.round(clamp(opacity, 0.05, 1) * 100)}%
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Format Switcher + Manual Inputs (HEX / RGB / HSL) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-md bg-[#EFECE5] dark:bg-[#171816] p-0.5 text-[10.5px]">
            {(['hex', 'rgb', 'hsl'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setInputMode(mode)}
                className={`px-2 py-0.5 rounded uppercase font-medium cursor-pointer transition-colors ${
                  inputMode === mode
                    ? 'bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-2xs'
                    : 'text-[#6E6C66] dark:text-[#9D9A93]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {onSaveCustomColor && (
            <button
              type="button"
              onClick={() => onSaveCustomColor(safeHex)}
              title={c.saveColorBtn}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8] hover:opacity-90 text-[10.5px] font-medium cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>{c.saveColorBtn}</span>
            </button>
          )}
        </div>

        {inputMode === 'hex' && (
          <div className="flex items-center gap-1.5">
            <label className="text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93] w-9 shrink-0">
              HEX
            </label>
            <input
              type="text"
              value={hexDraft}
              onChange={(e) => {
                const v = e.target.value;
                setHexDraft(v);
                const norm = normalizeHex6(v);
                if (norm) commitHexDraft(norm);
              }}
              onBlur={() => commitHexDraft(hexDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitHexDraft(hexDraft);
              }}
              maxLength={7}
              aria-label="HEX"
              className="flex-1 min-w-0 px-2 py-1 rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 font-mono text-[11px] uppercase text-[#1E1F1C] dark:text-[#ECEAE4]"
            />
          </div>
        )}

        {inputMode === 'rgb' && (
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['R', currentRgb.r, (v: number) => emitFromRgb(v, currentRgb.g, currentRgb.b)],
                ['G', currentRgb.g, (v: number) => emitFromRgb(currentRgb.r, v, currentRgb.b)],
                ['B', currentRgb.b, (v: number) => emitFromRgb(currentRgb.r, currentRgb.g, v)],
              ] as const
            ).map(([lbl, val, setter]) => (
              <label
                key={lbl}
                className="flex items-center gap-1 px-1.5 py-1 rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15"
              >
                <span className="text-[10px] font-semibold text-[#6E6C66] dark:text-[#9D9A93]">
                  {lbl}
                </span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={val}
                  onChange={(e) => setter(clamp(Number(e.target.value) || 0, 0, 255))}
                  aria-label={`RGB ${lbl}`}
                  className="w-full min-w-0 bg-transparent font-tabular text-[11px] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                />
              </label>
            ))}
          </div>
        )}

        {inputMode === 'hsl' && (
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                [
                  'H',
                  currentHsl.h,
                  360,
                  (v: number) => {
                    const rgb = hslToRgb(v, currentHsl.s, currentHsl.l);
                    emitFromRgb(rgb.r, rgb.g, rgb.b);
                  },
                ],
                [
                  'S',
                  currentHsl.s,
                  100,
                  (v: number) => {
                    const rgb = hslToRgb(currentHsl.h, v, currentHsl.l);
                    emitFromRgb(rgb.r, rgb.g, rgb.b);
                  },
                ],
                [
                  'L',
                  currentHsl.l,
                  100,
                  (v: number) => {
                    const rgb = hslToRgb(currentHsl.h, currentHsl.s, v);
                    emitFromRgb(rgb.r, rgb.g, rgb.b);
                  },
                ],
              ] as const
            ).map(([lbl, val, maxVal, setter]) => (
              <label
                key={lbl}
                className="flex items-center gap-1 px-1.5 py-1 rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15"
              >
                <span className="text-[10px] font-semibold text-[#6E6C66] dark:text-[#9D9A93]">
                  {lbl}
                </span>
                <input
                  type="number"
                  min={0}
                  max={maxVal}
                  value={val}
                  onChange={(e) => setter(clamp(Number(e.target.value) || 0, 0, maxVal))}
                  aria-label={`HSL ${lbl}`}
                  className="w-full min-w-0 bg-transparent font-tabular text-[11px] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                />
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Categorized Preset Palettes (optional shortcuts, not restrictions) */}
      <div className="space-y-1.5 pt-1 border-t border-[#1E1F1C]/10 dark:border-white/10">
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {PALETTE_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setPaletteTab(key)}
              className={`px-2 py-0.5 rounded text-[10.5px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                paletteTab === key
                  ? 'bg-[#2F5E4E] text-white font-medium'
                  : 'bg-[#EFECE5] dark:bg-[#171816] text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#E4E0D6] dark:hover:bg-white/10'
              }`}
            >
              {cp.palettes[key]}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-6 gap-1.5">
          {COLOR_PICKER_PALETTES[paletteTab].map((hex) => {
            const active = safeHex === hex.toUpperCase();
            return (
              <button
                key={hex}
                type="button"
                onClick={() => commitHexDraft(hex)}
                style={{ backgroundColor: hex }}
                title={hex}
                aria-label={hex}
                className={`h-6 rounded-md border cursor-pointer transition-transform active:scale-95 ${
                  active
                    ? 'ring-2 ring-[#2F5E4E] dark:ring-[#78C4A8] ring-offset-1 border-[#1E1F1C]'
                    : 'border-black/20 dark:border-white/20'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Saved Custom Colours */}
      {savedColors && (
        <div className="space-y-1.5 pt-1 border-t border-[#1E1F1C]/10 dark:border-white/10">
          <div className="text-[10.5px] font-medium text-[#6E6C66] dark:text-[#9D9A93]">
            {c.savedColorsLabel}
          </div>
          {savedColors.length === 0 ? (
            <p className="text-[10.5px] text-[#8A8780]">{c.noSavedColors}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {savedColors.map((hex) => (
                <div key={hex} className="relative group">
                  <button
                    type="button"
                    onClick={() => commitHexDraft(hex)}
                    style={{ backgroundColor: hex }}
                    title={hex}
                    aria-label={hex}
                    className={`w-6 h-6 rounded-md border cursor-pointer ${
                      safeHex === hex.toUpperCase()
                        ? 'ring-2 ring-[#2F5E4E] dark:ring-[#78C4A8] border-[#1E1F1C]'
                        : 'border-black/20 dark:border-white/20'
                    }`}
                  />
                  {onRemoveCustomColor && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveCustomColor(hex);
                      }}
                      aria-label={`Remove ${hex}`}
                      className="hidden group-hover:flex absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-black/80 text-white items-center justify-center cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
