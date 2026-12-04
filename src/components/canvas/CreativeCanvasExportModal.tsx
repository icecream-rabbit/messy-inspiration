import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  CanvasItem,
  CreativeCanvasDoc,
  CreativeCanvasExportArea,
  CreativeCanvasExportFormat,
} from '../../types/models';
import {
  computeExportBounds,
  estimateExportOutput,
  ExportBounds,
  exportCreativeCanvasFile,
} from '../../services/creativeCanvasExport';
import { formatFileSize } from '../../utils/formatters';

interface CreativeCanvasExportModalProps {
  doc: CreativeCanvasDoc;
  messyItems: CanvasItem[];
  viewportSize: { width: number; height: number };
  selectedElementIds: string[];
  selectedStrokeIds: string[];
  selectedConnectionIds: string[];
  initialArea?: CreativeCanvasExportArea;
  onClose: () => void;
}

export const CreativeCanvasExportModal: React.FC<CreativeCanvasExportModalProps> = ({
  doc,
  messyItems,
  viewportSize,
  selectedElementIds,
  selectedStrokeIds,
  selectedConnectionIds,
  initialArea,
  onClose,
}) => {
  const { language, t } = useI18n();
  const c = t.creativeCanvas;

  const [area, setArea] = useState<CreativeCanvasExportArea>(initialArea ?? 'all');
  const [format, setFormat] = useState<CreativeCanvasExportFormat>('png');
  const [scalePreset, setScalePreset] = useState<'1' | '2' | 'custom'>('2');
  const [customScale, setCustomScale] = useState<number>(3);
  const [transparentBg, setTransparentBg] = useState<boolean>(
    doc.background === 'transparent'
  );
  const [customBounds, setCustomBounds] = useState<ExportBounds>(() =>
    computeExportBounds({
      doc,
      area: 'all',
      viewportSize,
      selectedElementIds,
      selectedStrokeIds,
      selectedConnectionIds,
    })
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hasSelection =
    selectedElementIds.length + selectedStrokeIds.length + selectedConnectionIds.length > 0;
  const hasSelectedFrame = doc.elements.some(
    (el) => selectedElementIds.includes(el.id) && el.kind === 'frame'
  );

  const effectiveScale =
    scalePreset === '1' ? 1 : scalePreset === '2' ? 2 : Math.max(0.25, Math.min(8, customScale || 1));

  const bounds = useMemo(
    () =>
      computeExportBounds({
        doc,
        area,
        viewportSize,
        selectedElementIds,
        selectedStrokeIds,
        selectedConnectionIds,
        customBounds,
      }),
    [
      doc,
      area,
      viewportSize,
      selectedElementIds,
      selectedStrokeIds,
      selectedConnectionIds,
      customBounds,
    ]
  );

  const estimate = useMemo(
    () =>
      estimateExportOutput({
        bounds,
        format,
        scale: effectiveScale,
        doc,
      }),
    [bounds, format, effectiveScale, doc]
  );

  const supportsTransparency = format === 'png' || format === 'webp' || format === 'svg';
  const supportsScale = format === 'png' || format === 'jpeg' || format === 'webp' || format === 'pdf';

  const handleDownload = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const { blob, filename } = await exportCreativeCanvasFile({
        doc,
        format,
        bounds,
        scale: effectiveScale,
        transparentBackground: supportsTransparency && transparentBg,
        messyItems,
        language,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : language === 'en'
            ? 'Export failed.'
            : '匯出失敗。'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cc-export-modal-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3
              id="cc-export-modal-title"
              className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              {c.exportTitle}
            </h3>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">{c.exportDesc}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={c.cancel}
            className="p-1.5 rounded-md text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format Selection */}
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
            {c.exportFormatLabel}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs">
            {(
              [
                ['png', c.formatPng],
                ['jpeg', c.formatJpeg],
                ['webp', c.formatWebp],
                ['svg', c.formatSvg],
                ['pdf', c.formatPdf],
                ['json', c.formatJson],
              ] as Array<[CreativeCanvasExportFormat, string]>
            ).map(([fmt, label]) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormat(fmt)}
                className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  format === fmt
                    ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4] font-semibold'
                    : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12 text-[#4F4D47] dark:text-[#C2BEB5]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Export Area Selection (when visual export) */}
        {format !== 'json' && (
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
              {c.exportAreaLabel}
            </label>
            <select
              value={area}
              onChange={(e) => setArea(e.target.value as CreativeCanvasExportArea)}
              aria-label={c.exportAreaLabel}
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              {(
                ['all', 'visible', 'selected', 'selected_frame', 'custom'] as CreativeCanvasExportArea[]
              ).map((a) => (
                <option key={a} value={a}>
                  {c.areas[a]}
                </option>
              ))}
            </select>

            {area === 'selected' && !hasSelection && (
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                {c.noSelectionWarning}
              </p>
            )}
            {area === 'selected_frame' && !hasSelectedFrame && (
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                {c.noFrameWarning}
              </p>
            )}

            {area === 'custom' && (
              <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 p-3 space-y-2 text-xs">
                <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                  {c.customAreaHint}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      ['X', 'x'],
                      ['Y', 'y'],
                      ['W', 'width'],
                      ['H', 'height'],
                    ] as Array<[string, keyof ExportBounds]>
                  ).map(([lbl, field]) => (
                    <label key={field} className="block">
                      <span className="text-[10px] text-[#6E6C66] dark:text-[#9D9A93]">
                        {lbl}
                      </span>
                      <input
                        type="number"
                        value={customBounds[field]}
                        min={field === 'width' || field === 'height' ? 100 : undefined}
                        onChange={(e) =>
                          setCustomBounds((prev) => ({
                            ...prev,
                            [field]: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Resolution Scale */}
        {supportsScale && (
          <div className="space-y-1.5 text-xs">
            <label className="block font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
              {c.resolutionLabel}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['1', c.scale1x],
                  ['2', c.scale2x],
                  ['custom', c.scaleCustom],
                ] as Array<['1' | '2' | 'custom', string]>
              ).map(([preset, lbl]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setScalePreset(preset)}
                  className={`px-3 py-1.5 rounded-md border cursor-pointer ${
                    scalePreset === preset
                      ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                      : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
              {scalePreset === 'custom' && (
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="8"
                  value={customScale}
                  onChange={(e) => setCustomScale(Number(e.target.value) || 1)}
                  className="w-20 px-2 py-1.5 rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular"
                />
              )}
            </div>
          </div>
        )}

        {/* Transparency Toggle */}
        {supportsTransparency && (
          <label className="flex items-center gap-2 text-xs text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer">
            <input
              type="checkbox"
              checked={transparentBg}
              onChange={(e) => setTransparentBg(e.target.checked)}
              className="accent-[#2F5E4E]"
            />
            <span>{c.transparentBgLabel}</span>
          </label>
        )}

        {/* Dimension, Format, Estimated File Size Preview */}
        <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 p-3 text-xs space-y-1 font-tabular text-[#4F4D47] dark:text-[#C2BEB5]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{c.previewDimensions(estimate.widthPx, estimate.heightPx)}</span>
            <span>{c.previewFormat(format.toUpperCase())}</span>
          </div>
          <div>
            {c.previewEstimatedSize(formatFileSize(estimate.estimatedBytes, language))}
          </div>
        </div>

        {estimate.exceedsLargeThreshold && (
          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{c.largeExportWarning}</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 p-3 text-xs text-red-900 dark:text-red-200">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
          >
            {c.cancel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDownload()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{busy ? c.exportingBtn : c.downloadExportBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
