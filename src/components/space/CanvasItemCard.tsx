import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FileText,
  GripHorizontal,
  Link2,
  Maximize2,
  Palette,
  Pencil,
  Pin,
  Shield,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { useTouchGestures } from '../../hooks/useTouchGestures';
import { CanvasItem, ContentStatus, WorkspaceMode } from '../../types/models';
import {
  DEFAULT_BUDDY_ID,
  isResourceAuthorisedForBuddy,
} from '../../services/buddyContextService';
import { formatFileSize, normalizeUrl } from '../../utils/formatters';
import { TONE_SURFACE_CLASSES, TONE_SWATCHES } from './toneStyles';

export interface CanvasItemUpdateOptions {
  recordHistory?: boolean;
  coalesceKey?: string;
  label?: string;
}

interface CanvasItemCardProps {
  item: CanvasItem;
  zoom: number;
  workspaceMode?: WorkspaceMode;
  isSelected: boolean;
  isHighlighted: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onBringToFront: (id: string) => void;
  onBeginInteraction?: (label?: string) => void;
  onEndInteraction?: () => void;
  onUpdate: (updated: CanvasItem, options?: CanvasItemUpdateOptions) => void;
  onDelete: (id: string) => void;
}

export const CanvasItemCard: React.FC<CanvasItemCardProps> = ({
  item,
  zoom,
  workspaceMode = 'anti_ai',
  isSelected,
  isHighlighted,
  onSelect,
  onBringToFront,
  onBeginInteraction,
  onEndInteraction,
  onUpdate,
  onDelete,
}) => {
  const { language, t } = useI18n();
  const s = t.space;

  const [isEditing, setIsEditing] = useState(false);
  const [tonePickerOpen, setTonePickerOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState(item.title);
  const [draftContent, setDraftContent] = useState(item.content);
  const [draftUrl, setDraftUrl] = useState(item.url ?? '');
  const [imageLoadError, setImageLoadError] = useState(false);

  const cardRef = useRef<HTMLDivElement>(null);

  const { touchHandlers } = useTouchGestures({
    targetId: item.id,
    disabled: isEditing,
    onDoubleTap: () => setIsEditing(true),
  });

  useEffect(() => {
    setDraftTitle(item.title);
    setDraftContent(item.content);
    setDraftUrl(item.url ?? '');
  }, [item.title, item.content, item.url]);

  const objectUrl = useMemo(() => {
    if (!item.blob) return null;
    return URL.createObjectURL(item.blob);
  }, [item.blob]);

  useEffect(() => {
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  const commitEdits = () => {
    setIsEditing(false);
    const cleanedUrl = item.type === 'url' ? normalizeUrl(draftUrl) : item.url;
    if (
      draftTitle !== item.title ||
      draftContent !== item.content ||
      cleanedUrl !== item.url
    ) {
      onUpdate({
        ...item,
        title: draftTitle,
        content: draftContent,
        url: cleanedUrl,
        updatedAt: Date.now(),
        origin: 'user',
      });
    }
  };

  const handleStartDrag = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, [data-resize-handle="true"]')) {
      return;
    }

    e.stopPropagation();
    onBringToFront(item.id);
    onSelect(item.id, e.shiftKey);

    const startX = e.clientX;
    const startY = e.clientY;
    const initialX = item.x;
    const initialY = item.y;
    let moved = false;
    let historyStarted = false;

    const handleMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startX) / zoom;
      const dy = (moveEvent.clientY - startY) / zoom;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        moved = true;
      }
      if (!moved) return;
      if (!historyStarted) {
        historyStarted = true;
        onBeginInteraction?.('move');
      }
      onUpdate(
        {
          ...item,
          x: Math.max(8, Math.round(initialX + dx)),
          y: Math.max(8, Math.round(initialY + dy)),
        },
        { recordHistory: false }
      );
    };

    const handleUp = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      if (moved) {
        const dx = (upEvent.clientX - startX) / zoom;
        const dy = (upEvent.clientY - startY) / zoom;
        onUpdate(
          {
            ...item,
            x: Math.max(8, Math.round(initialX + dx)),
            y: Math.max(8, Math.round(initialY + dy)),
            updatedAt: Date.now(),
          },
          { recordHistory: false }
        );
        onEndInteraction?.();
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleStartResize = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onBringToFront(item.id);
    onBeginInteraction?.('resize');

    const startX = e.clientX;
    const startY = e.clientY;
    const initialW = item.width;
    const initialH = item.height;

    const handleMove = (moveEvent: PointerEvent) => {
      const dw = (moveEvent.clientX - startX) / zoom;
      const dh = (moveEvent.clientY - startY) / zoom;
      onUpdate(
        {
          ...item,
          width: Math.max(200, Math.round(initialW + dw)),
          height: Math.max(120, Math.round(initialH + dh)),
        },
        { recordHistory: false }
      );
    };

    const handleUp = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      const dw = (upEvent.clientX - startX) / zoom;
      const dh = (upEvent.clientY - startY) / zoom;
      onUpdate(
        {
          ...item,
          width: Math.max(200, Math.round(initialW + dw)),
          height: Math.max(120, Math.round(initialH + dh)),
          updatedAt: Date.now(),
        },
        { recordHistory: false }
      );
      onEndInteraction?.();
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const supportsTone =
    item.type === 'note' || item.type === 'long_note' || item.type === 'url';

  return (
    <div
      ref={cardRef}
      data-canvas-item="true"
      onPointerDown={(e) => {
        touchHandlers.onPointerDown(e);
        // On touchscreens, only initiate card drag from the top handle bar so card text scrolling stays natural
        if (e.pointerType === 'touch') {
          onBringToFront(item.id);
          onSelect(item.id, false);
          return;
        }
        handleStartDrag(e);
      }}
      onPointerMove={touchHandlers.onPointerMove}
      onPointerUp={touchHandlers.onPointerUp}
      onPointerCancel={touchHandlers.onPointerCancel}
      onDoubleClick={(e) => {
        e.stopPropagation();
        setIsEditing(true);
      }}
      style={{
        left: `${item.x}px`,
        top: `${item.y}px`,
        width: `${item.width}px`,
        height: `${item.height}px`,
        zIndex: item.zIndex,
      }}
      className={`group absolute flex flex-col rounded-xl border transition-shadow ${
        TONE_SURFACE_CLASSES[item.tone] ?? TONE_SURFACE_CLASSES.paper
      } ${
        isSelected
          ? 'ring-2 ring-[#2F5E4E] dark:ring-[#78C4A8] shadow-[0_8px_22px_rgba(30,31,28,0.15)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.62)]'
          : isHighlighted
            ? 'ring-2 ring-[#B68A45] dark:ring-[#D9A758] shadow-[0_8px_22px_rgba(30,31,28,0.15)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.62)]'
            : 'shadow-[0_2px_8px_rgba(30,31,28,0.08),0_1px_2px_rgba(30,31,28,0.04)] hover:shadow-[0_6px_16px_rgba(30,31,28,0.12),0_2px_4px_rgba(30,31,28,0.06)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.48),0_1px_3px_rgba(0,0,0,0.32)] dark:hover:shadow-[0_8px_22px_rgba(0,0,0,0.6),0_2px_6px_rgba(0,0,0,0.4)]'
      }`}
    >
      {/* Card Top Handle Bar (touch-none so touch drag works smoothly) */}
      <div
        onPointerDown={handleStartDrag}
        className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5 border-b border-[#1E1F1C]/12 dark:border-white/14 cursor-grab active:cursor-grabbing touch-none"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-[#6E6B64] dark:text-[#A8A49B] shrink-0" />
          <span className="text-[11px] font-medium text-[#5C5A54] dark:text-[#B0ACA2] truncate">
            {s.cardTypes[item.type]}
          </span>
          {item.isPinned && (
            <Pin className="w-3 h-3 text-[#2F5E4E] dark:text-[#78C4A8] fill-current shrink-0" />
          )}
        </div>

        <div className="flex items-center gap-1 opacity-100 md:opacity-85 md:group-hover:opacity-100 transition-opacity relative">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onUpdate(
                { ...item, isPinned: !item.isPinned, updatedAt: Date.now() },
                { recordHistory: true, label: 'toggle_pin' }
              );
            }}
            title={item.isPinned ? s.unpin : s.pin}
            aria-label={item.isPinned ? s.unpin : s.pin}
            className={`p-1 rounded hover:bg-[#1E1F1C]/8 dark:hover:bg-white/12 cursor-pointer ${
              item.isPinned
                ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                : 'text-[#5C5A54] dark:text-[#B0ACA2] hover:text-[#1E1F1C] dark:hover:text-white'
            }`}
          >
            <Pin className={`w-3.5 h-3.5 ${item.isPinned ? 'fill-current' : ''}`} />
          </button>
          {supportsTone && !isEditing && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setTonePickerOpen((prev) => !prev);
                }}
                title={s.tonePaletteAria}
                aria-label={s.tonePaletteAria}
                className="p-1 rounded hover:bg-[#1E1F1C]/8 dark:hover:bg-white/12 text-[#5C5A54] dark:text-[#B0ACA2] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                <Palette className="w-3.5 h-3.5" />
              </button>

              {tonePickerOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 top-7 z-30 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white dark:bg-[#2A2C28] border border-[#C8C4B8] dark:border-[#555850] shadow-lg"
                >
                  {TONE_SWATCHES.map((dot) => {
                    const toneLabel = s.tones[dot.tone];
                    return (
                      <button
                        key={dot.tone}
                        type="button"
                        title={s.toneButtonTitle(toneLabel)}
                        aria-label={s.toneButtonTitle(toneLabel)}
                        onClick={() => {
                          onUpdate({ ...item, tone: dot.tone, updatedAt: Date.now() });
                          setTonePickerOpen(false);
                        }}
                        className={`w-4 h-4 rounded-full border cursor-pointer ${dot.swatchClass} ${
                          item.tone === dot.tone
                            ? 'ring-2 ring-[#2F5E4E] dark:ring-[#78C4A8] ring-offset-1 ring-offset-white dark:ring-offset-[#2A2C28] scale-110'
                            : ''
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}

          {isEditing ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                commitEdits();
              }}
              title={s.finishEdit}
              aria-label={s.finishEdit}
              className="p-1 rounded hover:bg-[#2F5E4E]/15 text-[#2F5E4E] dark:text-[#6BAF96] cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsEditing(true);
              }}
              title={s.editContent}
              aria-label={s.editContent}
              className="p-1 rounded hover:bg-[#1E1F1C]/8 dark:hover:bg-white/12 text-[#5C5A54] dark:text-[#B0ACA2] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(item.id);
            }}
            title={s.deleteItem}
            aria-label={s.deleteItem}
            className="p-1 rounded hover:bg-red-500/12 text-[#5C5A54] dark:text-[#B0ACA2] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Card Body */}
      <div className="flex-1 min-h-0 flex flex-col p-3 overflow-hidden">
        {isEditing ? (
          <div className="flex-1 min-h-0 flex flex-col gap-2">
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder={s.titlePlaceholder}
              aria-label={s.titleAria}
              className="w-full text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-white/75 dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 rounded px-2 py-1 focus:outline-none focus:border-[#2F5E4E]"
            />
            {item.type === 'url' && (
              <input
                type="url"
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
                placeholder="https://..."
                aria-label={s.urlAria}
                className="w-full text-xs text-[#2F5E4E] dark:text-[#78C4A8] bg-white/75 dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 rounded px-2 py-1 focus:outline-none focus:border-[#2F5E4E]"
              />
            )}
            <textarea
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              placeholder={s.contentPlaceholder}
              aria-label={s.contentAria}
              className="flex-1 min-h-0 w-full resize-none text-[13px] leading-relaxed text-[#2B2C28] dark:text-[#ECEAE4] bg-white/75 dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 rounded p-2 focus:outline-none focus:border-[#2F5E4E]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={commitEdits}
                className="px-2.5 py-1 text-xs font-medium rounded bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer"
              >
                {s.saveChanges}
              </button>
            </div>
          </div>
        ) : (
          <>
            {item.title && (
              <h3 className="text-[14px] font-semibold text-[#1E1F1C] dark:text-[#F0EEE8] leading-snug mb-1.5 shrink-0 truncate">
                {item.title}
              </h3>
            )}

            {item.type === 'image' && (
              <div className="flex-1 min-h-0 flex flex-col gap-2">
                <div className="flex-1 min-h-0 rounded-lg overflow-hidden bg-[#ECEAE3] dark:bg-[#1D1F1C] border border-[#1E1F1C]/12 dark:border-white/14 flex items-center justify-center">
                  {objectUrl && !imageLoadError ? (
                    <img
                      src={objectUrl}
                      alt={item.title || item.fileName || s.cardTypes.image}
                      referrerPolicy="no-referrer"
                      onError={() => setImageLoadError(true)}
                      className="w-full h-full object-contain select-none pointer-events-none"
                    />
                  ) : (
                    <div className="p-3 text-center text-xs text-[#5C5A54] dark:text-[#B0ACA2]">
                      {s.imageFallback}
                    </div>
                  )}
                </div>
                {item.content && (
                  <p className="text-xs text-[#4E4C46] dark:text-[#C4C0B7] line-clamp-2 shrink-0">
                    {item.content}
                  </p>
                )}
              </div>
            )}

            {item.type === 'document' && (
              <div className="flex-1 min-h-0 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#F4F2EC] dark:bg-[#1F211E] border border-[#1E1F1C]/12 dark:border-white/14 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#F0EEE8] truncate">
                        {item.fileName || item.title}
                      </div>
                      <div className="text-[11px] text-[#5C5A54] dark:text-[#B0ACA2] font-tabular">
                        {formatFileSize(item.fileSize, language)}
                      </div>
                    </div>
                  </div>
                  {objectUrl && (
                    <a
                      href={objectUrl}
                      download={item.fileName || 'document'}
                      onClick={(e) => e.stopPropagation()}
                      title={s.downloadDoc}
                      className="p-1.5 rounded hover:bg-[#1E1F1C]/8 dark:hover:bg-white/10 text-[#4F4D47] dark:text-[#C8C4BB] shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
                {item.textPreview ? (
                  <div className="flex-1 min-h-0 overflow-y-auto text-xs leading-relaxed text-[#3A3834] dark:text-[#D7D4CC] whitespace-pre-wrap bg-[#FAF9F6] dark:bg-[#1F211E] rounded p-2 border border-[#1E1F1C]/10 dark:border-white/12">
                    {item.textPreview}
                  </div>
                ) : (
                  item.content && (
                    <p className="text-xs text-[#4E4C46] dark:text-[#C4C0B7] overflow-y-auto">
                      {item.content}
                    </p>
                  )
                )}
              </div>
            )}

            {item.type === 'url' && (
              <div className="flex-1 min-h-0 flex flex-col justify-between gap-2">
                {item.content && (
                  <p className="text-xs leading-relaxed text-[#45433E] dark:text-[#C8C4BB] overflow-y-auto">
                    {item.content}
                  </p>
                )}
                {item.url && (
                  <a
                    href={normalizeUrl(item.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white/85 dark:bg-[#1F211E] hover:bg-white dark:hover:bg-[#272A26] border border-[#1E1F1C]/14 dark:border-white/16 text-xs text-[#265243] dark:text-[#7ECBB0] font-medium transition-colors shrink-0"
                  >
                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.url}</span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                )}
              </div>
            )}

            {(item.type === 'note' || item.type === 'long_note') && (
              <div className="flex-1 min-h-0 overflow-y-auto text-[13px] leading-relaxed text-[#262723] dark:text-[#E4E1D9] whitespace-pre-wrap select-text">
                {item.content || (
                  <span className="text-[#6E6B64] dark:text-[#A4A096] italic">
                    {s.emptyNoteHint}
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Card Footer: Buddy Read Opt-In & Content Status (AI Version only) */}
      {workspaceMode === 'ai' && (() => {
        const isBuddyAllowed = isResourceAuthorisedForBuddy(
          item.buddyAccess,
          DEFAULT_BUDDY_ID
        );
        const currentStatus: ContentStatus = item.contentStatus ?? 'current';
        return (
          <div className="px-3 pr-7 py-1.5 border-t border-[#1E1F1C]/8 dark:border-white/10 flex items-center justify-between gap-1.5 text-[10.5px] shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUpdate({
                  ...item,
                  buddyAccess: {
                    allowAllBuddies: !isBuddyAllowed,
                    buddyPermissions: {},
                  },
                  updatedAt: Date.now(),
                });
              }}
              title={
                isBuddyAllowed
                  ? t.buddyContext.permissions.buddyReadOn
                  : t.buddyContext.permissions.buddyReadOff
              }
              aria-label={
                isBuddyAllowed
                  ? t.buddyContext.permissions.buddyReadOn
                  : t.buddyContext.permissions.buddyReadOff
              }
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer min-w-0 truncate ${
                isBuddyAllowed
                  ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8] font-medium'
                  : 'text-[#6E6C66] dark:text-[#9D9A93] hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10'
              }`}
            >
              {isBuddyAllowed ? (
                <Shield className="w-3 h-3 shrink-0" />
              ) : (
                <ShieldOff className="w-3 h-3 shrink-0" />
              )}
              <span className="truncate">
                {isBuddyAllowed
                  ? t.buddyContext.permissions.buddyReadOn
                  : t.buddyContext.permissions.buddyReadOff}
              </span>
            </button>

            <select
              value={currentStatus}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                e.stopPropagation();
                const nextStatus = e.target.value as ContentStatus;
                onUpdate({
                  ...item,
                  contentStatus: nextStatus,
                  contentStatusUpdatedAt: Date.now(),
                  updatedAt: Date.now(),
                });
              }}
              aria-label={t.buddyContext.contentStatusLabel}
              className={`max-w-[110px] px-1.5 py-0.5 text-[10.5px] rounded border bg-white/75 dark:bg-[#1F211E] cursor-pointer focus:outline-none ${
                currentStatus === 'outdated' || currentStatus === 'incorrect'
                  ? 'border-amber-400/70 text-amber-800 dark:text-amber-300'
                  : 'border-[#1E1F1C]/12 dark:border-white/14 text-[#4F4D47] dark:text-[#C2BEB5]'
              }`}
            >
              {(
                ['current', 'outdated', 'incorrect', 'needs_review', 'unverified'] as ContentStatus[]
              ).map((st) => (
                <option key={st} value={st}>
                  {t.buddyContext.contentStatuses[st]}
                </option>
              ))}
            </select>
          </div>
        );
      })()}

      {/* Bottom-Right Resize Handle */}
      <div
        data-resize-handle="true"
        onPointerDown={handleStartResize}
        title={s.resizeHandleTitle}
        className="absolute right-1 bottom-1 w-6 h-6 sm:w-5 sm:h-5 flex items-center justify-center cursor-nwse-resize touch-none text-[#6E6B64] dark:text-[#A8A49B] opacity-75 md:opacity-55 md:group-hover:opacity-100 transition-opacity"
      >
        <Maximize2 className="w-3 h-3 rotate-90" />
      </div>
    </div>
  );
};
