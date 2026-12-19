import React, { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  FileText,
  Link2,
  Lock,
  RotateCw,
  Unlock,
  Unlink,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { useTouchGestures } from '../../hooks/useTouchGestures';
import { CanvasItem, CreativeCanvasElement } from '../../types/models';
import { isDarkColor } from '../../utils/canvasColors';
import { isOpenStrokeShape } from '../../utils/canvasShapes';
import { formatFileSize } from '../../utils/formatters';
import { ShapeElementSvg } from './ShapeSvg';

interface CanvasElementNodeProps {
  element: CreativeCanvasElement;
  linkedMessyItem?: CanvasItem;
  isDarkCanvas: boolean;
  isSelected: boolean;
  zoom: number;
  activeTool: string;
  onPointerDownMove: (e: React.PointerEvent, elementId: string) => void;
  onPointerDownResize: (
    e: React.PointerEvent,
    elementId: string,
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
  ) => void;
  onPointerDownRotate: (e: React.PointerEvent, elementId: string) => void;
  onUpdateElement: (updated: CreativeCanvasElement, recordHistory?: boolean) => void;
  onDetachLinkedToCopy?: (elementId: string) => void;
  onJumpToMessySource?: (messyItemId: string) => void;
  onContextMenuOpen?: (clientX: number, clientY: number, elementId: string) => void;
  onUnlockElement?: (elementId: string) => void;
  onRequestMobileEdit?: (element: CreativeCanvasElement) => void;
}

export const CanvasElementNode: React.FC<CanvasElementNodeProps> = ({
  element,
  linkedMessyItem,
  isDarkCanvas,
  isSelected,
  zoom,
  activeTool,
  onPointerDownMove,
  onPointerDownResize,
  onPointerDownRotate,
  onUpdateElement,
  onDetachLinkedToCopy,
  onJumpToMessySource,
  onContextMenuOpen,
  onUnlockElement,
  onRequestMobileEdit,
}) => {
  const { language, t } = useI18n();
  const c = t.creativeCanvas;
  const [editing, setEditing] = useState(false);

  const isEditableKind =
    element.kind === 'sticky_note' ||
    element.kind === 'text_box' ||
    element.kind === 'shape' ||
    element.kind === 'frame';

  const { touchHandlers } = useTouchGestures({
    targetId: element.id,
    disabled: activeTool !== 'select' || Boolean(element.locked) || editing || !isEditableKind,
    onDoubleTap: () => {
      if (onRequestMobileEdit && typeof window !== 'undefined' && window.innerWidth < 768) {
        onRequestMobileEdit(element);
      } else {
        setEditing(true);
      }
    },
  });

  const effectiveBlob = element.blob ?? linkedMessyItem?.blob;
  const effectiveMime =
    element.mimeType ?? linkedMessyItem?.mimeType ?? effectiveBlob?.type ?? '';

  const objectUrl = useMemo(() => {
    if (!effectiveBlob) return null;
    return URL.createObjectURL(effectiveBlob);
  }, [effectiveBlob]);

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl]);

  useEffect(() => {
    if (element.locked && editing) {
      setEditing(false);
    }
  }, [element.locked, editing]);

  const handleSizeClass = isDarkCanvas
    ? "w-2.5 h-2.5 bg-[#1E201E] border-2 border-[#78C4A8] rounded-xs shadow-xs before:content-[''] before:absolute before:-inset-3"
    : "w-2.5 h-2.5 bg-white border-2 border-[#2F5E4E] rounded-xs shadow-xs before:content-[''] before:absolute before:-inset-3";
  const resizeHandles: Array<{
    key: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
    pos: string;
    cursor: string;
  }> = [
    { key: 'nw', pos: '-top-1.5 -left-1.5', cursor: 'nwse-resize' },
    { key: 'n', pos: '-top-1.5 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
    { key: 'ne', pos: '-top-1.5 -right-1.5', cursor: 'nesw-resize' },
    { key: 'e', pos: 'top-1/2 -translate-y-1/2 -right-1.5', cursor: 'ew-resize' },
    { key: 'se', pos: '-bottom-1.5 -right-1.5', cursor: 'nwse-resize' },
    { key: 's', pos: '-bottom-1.5 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
    { key: 'sw', pos: '-bottom-1.5 -left-1.5', cursor: 'nesw-resize' },
    { key: 'w', pos: 'top-1/2 -translate-y-1/2 -left-1.5', cursor: 'ew-resize' },
  ];

  const isSelectInteractive = activeTool === 'select';
  const isLocked = Boolean(element.locked);
  const textAlignClass =
    element.textAlign === 'center'
      ? 'text-center'
      : element.textAlign === 'right'
        ? 'text-right'
        : 'text-left';
  const textColor =
    element.textColor ??
    (element.kind === 'text_box' && isDarkCanvas ? '#ECEAE4' : '#1E1F1C');
  const fontSize = element.fontSize ?? 14;

  const commitText = (nextText: string) => {
    onUpdateElement(
      { ...element, text: nextText, updatedAt: Date.now() },
      true
    );
  };

  const renderContent = () => {
    if (element.kind === 'frame') {
      return (
        <div
          className="w-full h-full rounded-xl border-2 border-dashed flex flex-col overflow-hidden"
          style={{
            borderColor: element.borderColor ?? (isDarkCanvas ? '#666B63' : '#9D9A91'),
            backgroundColor:
              element.backgroundColor ??
              (isDarkCanvas ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.48)'),
          }}
        >
          <div
            className="px-3 py-1.5 border-b"
            style={{
              borderColor: isDarkCanvas ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)',
            }}
          >
            {editing ? (
              <input
                type="text"
                autoFocus
                value={element.title ?? ''}
                placeholder={c.frameTitlePlaceholder}
                onChange={(e) =>
                  onUpdateElement(
                    { ...element, title: e.target.value, updatedAt: Date.now() },
                    false
                  )
                }
                onBlur={() => setEditing(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setEditing(false);
                }}
                style={{ color: isDarkCanvas ? '#ECEAE4' : '#1E1F1C' }}
                className="w-full bg-transparent text-xs font-semibold focus:outline-none"
              />
            ) : (
              <div
                style={{ color: isDarkCanvas ? '#C2BEB5' : '#4F4D47' }}
                className="text-xs font-semibold truncate"
              >
                {element.title || c.frameTitlePlaceholder}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (element.kind === 'sticky_note') {
      const stickyBg = element.backgroundColor ?? '#FAF0CA';
      const stickyTextColor =
        element.textColor ?? (isDarkColor(stickyBg) ? '#F4F3EE' : '#1E1F1C');
      return (
        <div
          className="w-full h-full rounded-lg shadow-sm border p-3 flex flex-col overflow-hidden"
          style={{
            backgroundColor: stickyBg,
            borderColor:
              element.borderColor ??
              (isDarkColor(stickyBg) ? 'rgba(255,255,255,0.18)' : 'rgba(30,31,28,0.16)'),
            color: stickyTextColor,
          }}
        >
          {editing ? (
            <textarea
              autoFocus
              value={element.text ?? ''}
              placeholder={c.stickyPlaceholder}
              onChange={(e) =>
                onUpdateElement(
                  { ...element, text: e.target.value, updatedAt: Date.now() },
                  false
                )
              }
              onBlur={() => {
                setEditing(false);
                commitText(element.text ?? '');
              }}
              style={{ fontSize: `${fontSize}px`, color: stickyTextColor }}
              className={`w-full h-full resize-none bg-transparent focus:outline-none leading-relaxed ${textAlignClass}`}
            />
          ) : (
            <div
              style={{ fontSize: `${fontSize}px`, color: stickyTextColor }}
              className={`w-full h-full overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed ${textAlignClass}`}
            >
              {element.text || (
                <span className="opacity-45 text-xs">{c.doubleClickToEdit}</span>
              )}
            </div>
          )}
        </div>
      );
    }

    if (element.kind === 'text_box') {
      return (
        <div
          className="w-full h-full p-2 flex flex-col overflow-hidden"
          style={{ color: textColor }}
        >
          {editing ? (
            <textarea
              autoFocus
              value={element.text ?? ''}
              placeholder={c.textPlaceholder}
              onChange={(e) =>
                onUpdateElement(
                  { ...element, text: e.target.value, updatedAt: Date.now() },
                  false
                )
              }
              onBlur={() => {
                setEditing(false);
                commitText(element.text ?? '');
              }}
              style={{ fontSize: `${fontSize}px`, color: textColor }}
              className={`w-full h-full resize-none bg-transparent focus:outline-none leading-relaxed ${textAlignClass}`}
            />
          ) : (
            <div
              style={{ fontSize: `${fontSize}px`, color: textColor }}
              className={`w-full h-full overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed ${textAlignClass}`}
            >
              {element.text || (
                <span className="opacity-45 text-xs">{c.doubleClickToEdit}</span>
              )}
            </div>
          )}
        </div>
      );
    }

    if (element.kind === 'shape') {
      const shapeType = element.shapeType ?? 'rounded_rect';
      const stroke = element.borderColor ?? (isDarkCanvas ? '#78C4A8' : '#2F5E4E');
      const fill =
        element.backgroundColor ?? (isDarkCanvas ? '#272926' : '#FFFFFF');
      const sw = element.strokeWidth ?? 2;
      const fillOpacity = element.fillOpacity ?? 1;
      const styleMode = element.shapeStyleMode ?? 'filled_outline';
      const openOnly = isOpenStrokeShape(shapeType);
      const shapeTextColor =
        element.textColor ??
        (openOnly || styleMode === 'outline' || fillOpacity < 0.45
          ? isDarkCanvas
            ? '#ECEAE4'
            : '#1E1F1C'
          : isDarkColor(fill)
            ? '#F4F3EE'
            : '#1E1F1C');

      return (
        <div className="w-full h-full relative flex items-center justify-center p-3">
          <ShapeElementSvg
            shapeType={shapeType}
            width={element.width}
            height={element.height}
            fillHex={fill}
            fillOpacity={fillOpacity}
            strokeHex={stroke}
            strokeWidth={sw}
            styleMode={styleMode}
          />
          <div className="relative z-10 w-full">
            {editing ? (
              <textarea
                autoFocus
                rows={2}
                value={element.text ?? ''}
                onChange={(e) =>
                  onUpdateElement(
                    { ...element, text: e.target.value, updatedAt: Date.now() },
                    false
                  )
                }
                onBlur={() => {
                  setEditing(false);
                  commitText(element.text ?? '');
                }}
                style={{ fontSize: `${fontSize}px`, color: shapeTextColor }}
                className="w-full resize-none bg-transparent text-center focus:outline-none"
              />
            ) : (
              <div
                style={{ fontSize: `${fontSize}px`, color: shapeTextColor }}
                className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${textAlignClass}`}
              >
                {element.text ?? ''}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (element.kind === 'image') {
      const maskClass =
        element.imageMask === 'circle'
          ? 'rounded-full'
          : element.imageMask === 'rounded_rect'
            ? 'rounded-2xl'
            : 'rounded-lg';
      const flipTransform = `scaleX(${element.flipX ? -1 : 1}) scaleY(${element.flipY ? -1 : 1})`;
      const crop = element.crop;
      const hasCrop = Boolean(
        crop &&
          crop.width > 0.01 &&
          crop.height > 0.01 &&
          (crop.x > 0.005 || crop.y > 0.005 || crop.width < 0.995 || crop.height < 0.995)
      );

      return (
        <div
          className={`w-full h-full ${maskClass} overflow-hidden border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] shadow-xs flex flex-col`}
        >
          {objectUrl ? (
            <div
              className="relative w-full h-full overflow-hidden"
              style={{ transform: flipTransform }}
            >
              {hasCrop && crop ? (
                <img
                  src={objectUrl}
                  alt={element.fileName || element.title || 'Canvas image'}
                  draggable={false}
                  style={{
                    position: 'absolute',
                    left: `${-(crop.x / crop.width) * 100}%`,
                    top: `${-(crop.y / crop.height) * 100}%`,
                    width: `${(1 / crop.width) * 100}%`,
                    height: `${(1 / crop.height) * 100}%`,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    objectFit: 'fill',
                  }}
                  className="select-none"
                />
              ) : (
                <img
                  src={objectUrl}
                  alt={element.fileName || element.title || 'Canvas image'}
                  draggable={false}
                  className="w-full h-full object-contain select-none"
                />
              )}
            </div>
          ) : (
            <div className="w-full h-full flex items-center justify-center p-3 text-xs text-[#6E6C66] dark:text-[#9D9A93] text-center [overflow-wrap:anywhere]">
              {element.fileName || element.title || 'Image'}
            </div>
          )}
        </div>
      );
    }

    if (element.kind === 'file') {
      return (
        <div className="w-full h-full rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] shadow-xs p-3 flex flex-col justify-between overflow-hidden">
          <div className="flex items-start gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                {element.fileName || element.title}
              </div>
              {element.fileSize !== undefined && (
                <div className="text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                  {formatFileSize(element.fileSize, language)}
                </div>
              )}
            </div>
          </div>
          {element.textPreview && (
            <p className="text-[11px] text-[#4F4D47] dark:text-[#C2BEB5] line-clamp-4 whitespace-pre-wrap [overflow-wrap:anywhere] mt-2">
              {element.textPreview}
            </p>
          )}
        </div>
      );
    }

    // linked_material (Linked Material synced from Messy Space, with fallback to snapshot)
    const displayTitle =
      linkedMessyItem?.title ||
      linkedMessyItem?.fileName ||
      element.title ||
      t.app.unnamedItem;
    const displayContent =
      linkedMessyItem?.content ||
      linkedMessyItem?.textPreview ||
      linkedMessyItem?.url ||
      element.text ||
      element.textPreview ||
      '';
    const isImage = effectiveMime.startsWith('image/');
    const sourceMissing = Boolean(element.linkedCanvasItemId && !linkedMessyItem);

    return (
      <div
        className="w-full h-full rounded-xl border shadow-xs p-3 flex flex-col overflow-hidden bg-white dark:bg-[#232421]"
        style={{ borderColor: element.borderColor ?? '#2F5E4E' }}
      >
        <div className="flex items-center justify-between gap-1.5 text-[10px] text-[#2F5E4E] dark:text-[#78C4A8] pb-1.5 mb-1.5 border-b border-[#1E1F1C]/8 dark:border-white/10">
          <span className="flex items-center gap-1 font-medium truncate">
            <Link2 className="w-3 h-3 shrink-0" />
            <span className="truncate">{c.linkedBadge}</span>
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {linkedMessyItem && onJumpToMessySource && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onJumpToMessySource(linkedMessyItem.id);
                }}
                title={c.jumpToSourceBtn}
                className="p-0.5 rounded hover:bg-[#1E1F1C]/8 dark:hover:bg-white/10 cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
            {onDetachLinkedToCopy && !isLocked && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDetachLinkedToCopy(element.id);
                }}
                title={c.detachToCopyBtn}
                className="p-0.5 rounded hover:bg-[#1E1F1C]/8 dark:hover:bg-white/10 cursor-pointer"
              >
                <Unlink className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] truncate mb-1">
          {displayTitle}
        </div>

        {sourceMissing && (
          <div className="text-[10px] text-amber-700 dark:text-amber-300 mb-1">
            {c.sourceRemovedNotice}
          </div>
        )}

        {isImage && objectUrl ? (
          <div className="flex-1 min-h-0 rounded overflow-hidden">
            <img
              src={objectUrl}
              alt={displayTitle}
              draggable={false}
              className="w-full h-full object-contain"
            />
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto text-xs text-[#4F4D47] dark:text-[#C2BEB5] whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed">
            {displayContent}
          </div>
        )}
      </div>
    );
  };

  const inverseScale = zoom > 0 ? Math.min(1.6, 1 / Math.sqrt(zoom)) : 1;

  return (
    <div
      data-cc-element={element.id}
      onPointerDown={(e) => {
        if (!isSelectInteractive) return;
        touchHandlers.onPointerDown(e);
        onPointerDownMove(e, element.id);
      }}
      onPointerMove={touchHandlers.onPointerMove}
      onPointerUp={touchHandlers.onPointerUp}
      onPointerCancel={touchHandlers.onPointerCancel}
      onContextMenu={(e) => {
        if (!isSelectInteractive) return;
        e.preventDefault();
        e.stopPropagation();
        onContextMenuOpen?.(e.clientX, e.clientY, element.id);
      }}
      onDoubleClick={(e) => {
        if (!isSelectInteractive || isLocked) return;
        e.stopPropagation();
        if (isEditableKind) {
          if (onRequestMobileEdit && typeof window !== 'undefined' && window.innerWidth < 768) {
            onRequestMobileEdit(element);
          } else {
            setEditing(true);
          }
        }
      }}
      style={{
        left: `${element.x}px`,
        top: `${element.y}px`,
        width: `${element.width}px`,
        height: `${element.height}px`,
        zIndex: element.zIndex,
        opacity: element.opacity ?? 1,
        transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
        pointerEvents: isSelectInteractive ? 'auto' : 'none',
      }}
      className={`absolute select-none ${
        isSelectInteractive ? (isLocked ? 'cursor-default' : 'cursor-move') : ''
      } ${
        isSelected
          ? isLocked
            ? isDarkCanvas
              ? 'ring-2 ring-amber-400/90 rounded-sm'
              : 'ring-2 ring-amber-600/85 rounded-sm'
            : isDarkCanvas
              ? 'ring-2 ring-[#78C4A8] rounded-sm'
              : 'ring-2 ring-[#2F5E4E] rounded-sm'
          : ''
      }`}
    >
      {renderContent()}

      {isLocked && (
        <div
          className="absolute -top-2.5 right-1.5 z-20 flex items-center gap-1"
          style={{ transform: `scale(${inverseScale})`, transformOrigin: 'top right' }}
        >
          {isSelected && onUnlockElement ? (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onUnlockElement(element.id);
              }}
              title={c.unlockSelected}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-600 text-white text-[10px] font-medium shadow cursor-pointer"
            >
              <Unlock className="w-2.5 h-2.5" />
              <span>{c.unlockSelected}</span>
            </button>
          ) : (
            <span
              title={c.lockedBadge}
              className="w-5 h-5 rounded-full bg-[#1E1F1C]/75 text-white flex items-center justify-center shadow"
            >
              <Lock className="w-2.5 h-2.5" />
            </span>
          )}
        </div>
      )}

      {isSelected && isSelectInteractive && !editing && !isLocked && (
        <>
          {/* Rotate Handle */}
          <div
            data-cc-handle="rotate"
            onPointerDown={(e) => {
              e.stopPropagation();
              onPointerDownRotate(e, element.id);
            }}
            style={{ transform: `translateX(-50%) scale(${inverseScale})` }}
            className={`absolute -top-7 left-1/2 w-5 h-5 rounded-full border flex items-center justify-center shadow-xs cursor-grab active:cursor-grabbing before:content-[''] before:absolute before:-inset-3 ${
              isDarkCanvas
                ? 'bg-[#1E201E] border-[#78C4A8] text-[#78C4A8]'
                : 'bg-white border-[#2F5E4E] text-[#2F5E4E]'
            }`}
            title="Rotate"
          >
            <RotateCw className="w-3 h-3" />
          </div>

          {/* 8 Resize Handles */}
          {resizeHandles.map((h) => (
            <div
              key={h.key}
              data-cc-handle={h.key}
              onPointerDown={(e) => {
                e.stopPropagation();
                onPointerDownResize(e, element.id, h.key);
              }}
              style={{ cursor: h.cursor }}
              className={`absolute ${h.pos} ${handleSizeClass}`}
            />
          ))}
        </>
      )}
    </div>
  );
};
