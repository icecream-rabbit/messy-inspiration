import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { CreativeCanvasElement, CreativeCanvasImageCrop } from '../../types/models';

interface ImageCropModalProps {
  element: CreativeCanvasElement;
  onClose: () => void;
  onApplyCrop: (crop: CreativeCanvasImageCrop | undefined) => void;
}

const DEFAULT_CROP: CreativeCanvasImageCrop = { x: 0, y: 0, width: 1, height: 1 };
const MIN_CROP_SIZE = 0.08;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  element,
  onClose,
  onApplyCrop,
}) => {
  const { t } = useI18n();
  const c = t.creativeCanvas;

  const [crop, setCrop] = useState<CreativeCanvasImageCrop>(
    element.crop ? { ...element.crop } : { ...DEFAULT_CROP }
  );

  const objectUrl = useMemo(() => {
    if (!element.blob) return null;
    return URL.createObjectURL(element.blob);
  }, [element.blob]);

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl]);

  const imgSrc = objectUrl || element.url || '';
  const stageRef = useRef<HTMLDivElement>(null);

  const dragStateRef = useRef<{
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    initial: CreativeCanvasImageCrop;
  } | null>(null);

  const startDrag = (
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se',
    e: React.PointerEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    dragStateRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      initial: { ...crop },
    };
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      const stage = stageRef.current;
      if (!ds || !stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dx = (e.clientX - ds.startX) / rect.width;
      const dy = (e.clientY - ds.startY) / rect.height;
      const init = ds.initial;

      if (ds.mode === 'move') {
        const nextX = clamp(init.x + dx, 0, 1 - init.width);
        const nextY = clamp(init.y + dy, 0, 1 - init.height);
        setCrop({
          x: nextX,
          y: nextY,
          width: init.width,
          height: init.height,
        });
        return;
      }

      let left = init.x;
      let top = init.y;
      let right = init.x + init.width;
      let bottom = init.y + init.height;

      if (ds.mode === 'nw' || ds.mode === 'sw') {
        left = clamp(init.x + dx, 0, right - MIN_CROP_SIZE);
      }
      if (ds.mode === 'ne' || ds.mode === 'se') {
        right = clamp(init.x + init.width + dx, left + MIN_CROP_SIZE, 1);
      }
      if (ds.mode === 'nw' || ds.mode === 'ne') {
        top = clamp(init.y + dy, 0, bottom - MIN_CROP_SIZE);
      }
      if (ds.mode === 'sw' || ds.mode === 'se') {
        bottom = clamp(init.y + init.height + dy, top + MIN_CROP_SIZE, 1);
      }

      setCrop({
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
      });
    };

    const onUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  const isFullFrame =
    crop.x < 0.005 &&
    crop.y < 0.005 &&
    crop.width > 0.99 &&
    crop.height > 0.99;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-xl rounded-2xl bg-[#FAF9F5] dark:bg-[#1E1F1C] border border-[#1E1F1C]/12 dark:border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-[#1E1F1C]/10 dark:border-white/10">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] [overflow-wrap:anywhere]">
              {c.cropModalTitle}
            </h3>
            <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 [overflow-wrap:anywhere]">
              {c.cropModalHint}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={c.cancel}
            className="p-2 rounded-lg text-[#5D5B55] dark:text-[#A8A49B] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 flex items-center justify-center bg-[#EFECE5] dark:bg-[#141513] overflow-auto">
          <div
            ref={stageRef}
            className="relative inline-block select-none touch-none max-w-full max-h-[55vh]"
          >
            {imgSrc && (
              <img
                src={imgSrc}
                alt={element.fileName || element.title || 'Crop preview'}
                draggable={false}
                className="block max-w-full max-h-[55vh] w-auto h-auto object-contain rounded"
              />
            )}

            {/* Shaded outside masks */}
            <div
              className="absolute inset-x-0 top-0 bg-black/50 pointer-events-none"
              style={{ height: `${crop.y * 100}%` }}
            />
            <div
              className="absolute inset-x-0 bottom-0 bg-black/50 pointer-events-none"
              style={{ height: `${(1 - crop.y - crop.height) * 100}%` }}
            />
            <div
              className="absolute left-0 bg-black/50 pointer-events-none"
              style={{
                top: `${crop.y * 100}%`,
                height: `${crop.height * 100}%`,
                width: `${crop.x * 100}%`,
              }}
            />
            <div
              className="absolute right-0 bg-black/50 pointer-events-none"
              style={{
                top: `${crop.y * 100}%`,
                height: `${crop.height * 100}%`,
                width: `${(1 - crop.x - crop.width) * 100}%`,
              }}
            />

            {/* Interactive Crop Box */}
            <div
              onPointerDown={(e) => startDrag('move', e)}
              className="absolute border-2 border-white shadow-[0_0_0_1px_rgba(47,94,78,0.8)] cursor-move touch-none"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
              }}
            >
              {/* Rule of thirds subtle lines */}
              <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-35">
                <div className="border-r border-b border-white/70" />
                <div className="border-r border-b border-white/70" />
                <div className="border-b border-white/70" />
                <div className="border-r border-b border-white/70" />
                <div className="border-r border-b border-white/70" />
                <div className="border-b border-white/70" />
                <div className="border-r border-white/70" />
                <div className="border-r border-white/70" />
                <div />
              </div>

              {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                <button
                  key={corner}
                  type="button"
                  aria-label={`Crop ${corner}`}
                  onPointerDown={(e) => startDrag(corner, e)}
                  className={`absolute w-4 h-4 rounded-full bg-[#2F5E4E] border-2 border-white shadow touch-none ${
                    corner === 'nw'
                      ? '-top-2 -left-2 cursor-nwse-resize'
                      : corner === 'ne'
                        ? '-top-2 -right-2 cursor-nesw-resize'
                        : corner === 'sw'
                          ? '-bottom-2 -left-2 cursor-nesw-resize'
                          : '-bottom-2 -right-2 cursor-nwse-resize'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-t border-[#1E1F1C]/10 dark:border-white/10 bg-white dark:bg-[#232421]">
          <button
            type="button"
            onClick={() => setCrop({ ...DEFAULT_CROP })}
            className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg bg-[#EFECE5] dark:bg-[#2C2D2A] text-[#1E1F1C] dark:text-[#ECEAE4] hover:opacity-90 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{c.cropReset}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-xs rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] cursor-pointer"
            >
              {c.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                onApplyCrop(isFullFrame ? undefined : crop);
                onClose();
              }}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
            >
              {c.cropApply}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
