import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeFragment,
  CreativePreviewData,
  PreviewMediaDisplayMode,
  PreviewTextItem,
  WorkspaceMode,
} from '../../types/models';
import { formatRelativeOrDate } from '../../utils/formatters';
import { CreativeAiSummaryMode } from './CreativeAiSummaryMode';

interface CreativePreviewViewProps {
  workspaceMode: WorkspaceMode;
  preview: CreativePreviewData;
  canvasItems: CanvasItem[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
  aiSummaries: AiSummaryRecord[];
  mediaDisplayMode?: PreviewMediaDisplayMode;
  onChangeMediaDisplayMode?: (mode: PreviewMediaDisplayMode) => void;
  onUpdatePreview: (updated: CreativePreviewData) => void;
  onSaveSummary: (summary: AiSummaryRecord) => void;
  onDeleteSummary: (id: string) => void;
  onJumpToCanvasItem: (itemId: string) => void;
  onNavigateToSettings: () => void;
}

/**
 * Multi-line auto-growing title input so long titles never get clipped
 * horizontally on narrow viewports or across English / Traditional Chinese.
 */
const AutoWrapTitleField: React.FC<{
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className: string;
}> = ({ value, onChange, placeholder, ariaLabel, className }) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  const syncHeight = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  useEffect(() => {
    syncHeight();
  }, [value, syncHeight]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncHeight());
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncHeight]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => {
        onChange(e.target.value.replace(/\r?\n/g, ' '));
        syncHeight();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={`resize-none overflow-hidden break-words [writing-mode:horizontal-tb] ${className}`}
    />
  );
};

function useCanvasItemObjectUrl(item: CanvasItem | null): string | null {
  const url = useMemo(() => {
    if (!item || !item.blob || item.type !== 'image') return null;
    return URL.createObjectURL(item.blob);
  }, [item]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  return url;
}

const AlbumImageTile: React.FC<{
  item: CanvasItem;
  onOpenViewer: () => void;
  onUnlink: () => void;
}> = ({ item, onOpenViewer, onUnlink }) => {
  const { t } = useI18n();
  const url = useCanvasItemObjectUrl(item);
  const label = item.title || item.fileName || t.app.unnamedItem;

  return (
    <div className="group relative aspect-[4/3] rounded-lg overflow-hidden bg-[#ECEAE3] dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12">
      <button
        type="button"
        onClick={onOpenViewer}
        aria-label={label}
        title={label}
        className="w-full h-full block cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2F5E4E]"
      >
        {url ? (
          <img
            src={url}
            alt={label}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center p-3 text-xs text-[#6E6C66] dark:text-[#9D9A93] text-center break-words">
            {label}
          </div>
        )}
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onUnlink();
        }}
        title={t.preview.removeMediaLink}
        aria-label={`${t.preview.removeMediaLink}: ${label}`}
        className="absolute top-1.5 right-1.5 p-1.5 rounded-full bg-black/55 hover:bg-red-700 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

const CanvasMediaCard: React.FC<{
  item: CanvasItem;
  onOpenViewer?: () => void;
  onJump: () => void;
  onUnlink: () => void;
}> = ({ item, onOpenViewer, onJump, onUnlink }) => {
  const { t } = useI18n();
  const url = useCanvasItemObjectUrl(item);
  const label = item.title || item.fileName || t.app.unnamedItem;
  const snippet = item.content || item.textPreview || item.url || '';

  return (
    <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 p-3 flex flex-col justify-between gap-2.5 min-w-0">
      {item.type === 'image' && url ? (
        <button
          type="button"
          onClick={onOpenViewer}
          aria-label={label}
          className="h-36 w-full rounded-md overflow-hidden bg-[#ECEAE3] dark:bg-[#232421] border border-[#1E1F1C]/6 dark:border-white/10 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2F5E4E]"
        >
          <img
            src={url}
            alt={label}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        </button>
      ) : (
        <div className="min-h-[76px] max-h-28 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-2.5 text-xs text-[#4F4D47] dark:text-[#C2BEB5] overflow-hidden break-words">
          {snippet || t.preview.noMediaTextPreview}
        </div>
      )}

      <div className="space-y-1.5 min-w-0">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <button
            type="button"
            onClick={onJump}
            className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] hover:text-[#2F5E4E] dark:hover:text-[#78C4A8] break-words text-left cursor-pointer min-w-0 flex-1 leading-snug"
          >
            {label}
          </button>
          <button
            type="button"
            onClick={onUnlink}
            className="text-[11px] text-[#7A7770] dark:text-[#9D9A93] hover:text-red-700 dark:hover:text-red-400 shrink-0 cursor-pointer"
          >
            {t.preview.removeMediaLink}
          </button>
        </div>
        {item.type === 'image' && snippet && (
          <p className="text-[11px] leading-relaxed text-[#6E6C66] dark:text-[#9D9A93] break-words line-clamp-2">
            {snippet}
          </p>
        )}
      </div>
    </div>
  );
};

const ImageLightboxModal: React.FC<{
  items: CanvasItem[];
  activeIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onJump: (itemId: string) => void;
  onUnlink: (itemId: string) => void;
  onClose: () => void;
}> = ({ items, activeIndex, onChangeIndex, onJump, onUnlink, onClose }) => {
  const { t } = useI18n();
  const safeIndex = Math.max(0, Math.min(activeIndex, items.length - 1));
  const currentItem = items[safeIndex] ?? null;
  const imageUrl = useCanvasItemObjectUrl(currentItem);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        onChangeIndex((safeIndex - 1 + items.length) % items.length);
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        onChangeIndex((safeIndex + 1) % items.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [items.length, safeIndex, onChangeIndex, onClose]);

  if (!currentItem) return null;
  const label = currentItem.title || currentItem.fileName || t.app.unnamedItem;
  const description = currentItem.content || currentItem.textPreview || '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-xs text-white"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-white break-words">
            {label}
          </div>
          {items.length > 1 && (
            <div className="text-[11px] text-white/70 font-tabular mt-0.5">
              {t.preview.mediaViewerCount(safeIndex + 1, items.length)}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onJump(currentItem.id);
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-xs font-medium text-white cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.preview.mediaViewerJump}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const targetId = currentItem.id;
              if (items.length <= 1) {
                onClose();
              } else if (safeIndex >= items.length - 1) {
                onChangeIndex(items.length - 2);
              }
              onUnlink(targetId);
            }}
            className="px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-red-700/80 text-xs font-medium text-white cursor-pointer"
          >
            {t.preview.mediaViewerUnlink}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.preview.mediaViewerClose}
            className="p-2 rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        className="flex-1 min-h-0 relative flex items-center justify-center p-4 sm:p-8"
        onClick={onClose}
      >
        {items.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((safeIndex - 1 + items.length) % items.length);
            }}
            aria-label={t.preview.mediaViewerPrev}
            className="absolute left-3 sm:left-6 z-10 p-2.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div
          className="max-w-full max-h-full flex items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={label}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[72vh] w-auto h-auto object-contain rounded-lg shadow-2xl"
            />
          ) : (
            <div className="p-8 rounded-lg bg-white/10 text-sm text-white/80">
              {label}
            </div>
          )}
        </div>

        {items.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((safeIndex + 1) % items.length);
            }}
            aria-label={t.preview.mediaViewerNext}
            className="absolute right-3 sm:right-6 z-10 p-2.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {description && (
        <div
          className="px-4 sm:px-6 py-3 bg-black/60 border-t border-white/10 text-center shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="max-w-3xl mx-auto text-xs sm:text-[13px] leading-relaxed text-white/90 break-words">
            {description}
          </p>
        </div>
      )}
    </div>
  );
};

export const CreativePreviewView: React.FC<CreativePreviewViewProps> = ({
  workspaceMode,
  preview,
  canvasItems,
  chatThreads,
  archiveRecords,
  aiConnections,
  aiFeatureRouting,
  aiSummaries,
  mediaDisplayMode,
  onChangeMediaDisplayMode,
  onUpdatePreview,
  onSaveSummary,
  onDeleteSummary,
  onJumpToCanvasItem,
  onNavigateToSettings,
}) => {
  const { language, t } = useI18n();
  const [previewMode, setPreviewMode] = useState<'original' | 'ai_summary'>(
    'original'
  );
  const effectiveMode: 'original' | 'ai_summary' =
    workspaceMode === 'anti_ai' ? 'original' : previewMode;

  useEffect(() => {
    if (workspaceMode === 'anti_ai' && previewMode !== 'original') {
      setPreviewMode('original');
    }
  }, [workspaceMode, previewMode]);

  const [localMediaMode, setLocalMediaMode] =
    useState<PreviewMediaDisplayMode>('captions');
  const activeMediaMode = mediaDisplayMode ?? localMediaMode;
  const setMediaMode = (mode: PreviewMediaDisplayMode) => {
    setLocalMediaMode(mode);
    onChangeMediaDisplayMode?.(mode);
  };

  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const commit = (next: Partial<CreativePreviewData>) => {
    onUpdatePreview({
      ...preview,
      ...next,
      updatedAt: Date.now(),
    });
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  const updateListItem = (
    key: 'establishedItems' | 'undecidedItems' | 'openQuestions',
    id: string,
    text: string
  ) => {
    const nextList = preview[key].map((item) =>
      item.id === id ? { ...item, text, origin: 'user' as const } : item
    );
    commit({ [key]: nextList });
  };

  const addListItem = (
    key: 'establishedItems' | 'undecidedItems' | 'openQuestions',
    defaultText: string
  ) => {
    const nextItem: PreviewTextItem = {
      id: `${key}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      text: defaultText,
      origin: 'user',
    };
    commit({ [key]: [...preview[key], nextItem] });
  };

  const removeListItem = (
    key: 'establishedItems' | 'undecidedItems' | 'openQuestions',
    id: string
  ) => {
    commit({ [key]: preview[key].filter((item) => item.id !== id) });
  };

  const updateFragment = (id: string, patch: Partial<CreativeFragment>) => {
    commit({
      fragments: preview.fragments.map((f) =>
        f.id === id ? { ...f, ...patch, origin: 'user' as const } : f
      ),
    });
  };

  const addFragment = (kind: CreativeFragment['kind']) => {
    const newFrag: CreativeFragment = {
      id: `frag_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      kind,
      name:
        kind === 'character'
          ? t.preview.fragmentNewCharName
          : t.preview.fragmentNewWorldName,
      summary: '',
      origin: 'user',
    };
    commit({ fragments: [...preview.fragments, newFrag] });
  };

  const removeFragment = (id: string) => {
    commit({ fragments: preview.fragments.filter((f) => f.id !== id) });
  };

  const toggleLinkedCanvasItem = (canvasId: string) => {
    const exists = preview.linkedCanvasItemIds.includes(canvasId);
    const nextIds = exists
      ? preview.linkedCanvasItemIds.filter((id) => id !== canvasId)
      : [...preview.linkedCanvasItemIds, canvasId];
    commit({ linkedCanvasItemIds: nextIds });
  };

  const linkedCanvasItems = useMemo(
    () =>
      canvasItems.filter((item) =>
        preview.linkedCanvasItemIds.includes(item.id)
      ),
    [canvasItems, preview.linkedCanvasItemIds]
  );

  const linkedImageItems = useMemo(
    () => linkedCanvasItems.filter((item) => item.type === 'image' && item.blob),
    [linkedCanvasItems]
  );

  const linkedNonImageItems = useMemo(
    () => linkedCanvasItems.filter((item) => item.type !== 'image' || !item.blob),
    [linkedCanvasItems]
  );

  const openLightboxForItem = (itemId: string) => {
    const idx = linkedImageItems.findIndex((it) => it.id === itemId);
    if (idx >= 0) {
      setLightboxIndex(idx);
    }
  };

  return (
    <div className="flex flex-col h-full min-w-0 max-w-full bg-[#F6F5F0] dark:bg-[#161715] @container [writing-mode:horizontal-tb]">
      <header className="flex flex-col @2xl:flex-row @2xl:items-center @2xl:justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
            {t.preview.title}
          </h2>
          {effectiveMode === 'original' && (
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 break-words">
              {workspaceMode === 'anti_ai'
                ? t.preview.mode1DescAntiAi
                : t.preview.mode1Desc}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 max-w-full shrink-0">
          {/* Two Distinct Modes Switcher (AI Mode only) */}
          {workspaceMode === 'ai' && (
            <div
              role="tablist"
              aria-label={t.preview.switcherAria}
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 max-w-full"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === 'original'}
                onClick={() => setPreviewMode('original')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  effectiveMode === 'original'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{t.preview.mode1Tab}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === 'ai_summary'}
                onClick={() => setPreviewMode('ai_summary')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  effectiveMode === 'ai_summary'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
                <span>{t.preview.mode2Tab}</span>
              </button>
            </div>
          )}

          {effectiveMode === 'original' && (
            <div className="flex items-center gap-3 text-xs text-[#6E6C66] dark:text-[#9D9A93]">
              {justSaved ? (
                <span className="flex items-center gap-1 text-[#2F5E4E] dark:text-[#78C4A8] font-medium">
                  <Check className="w-3.5 h-3.5" />
                  {t.preview.autoSaved}
                </span>
              ) : (
                <span className="font-tabular">
                  {t.preview.lastUpdated(
                    formatRelativeOrDate(preview.updatedAt, language)
                  )}
                </span>
              )}
            </div>
          )}
        </div>
      </header>

      {effectiveMode === 'ai_summary' && workspaceMode === 'ai' ? (
        <CreativeAiSummaryMode
          canvasItems={canvasItems}
          chatThreads={chatThreads}
          archiveRecords={archiveRecords}
          aiConnections={aiConnections}
          aiFeatureRouting={aiFeatureRouting}
          aiSummaries={aiSummaries}
          onSaveSummary={onSaveSummary}
          onDeleteSummary={onDeleteSummary}
          onNavigateToSettings={onNavigateToSettings}
        />
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 sm:py-7">
          <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8 min-w-0">
            {/* 1. Current Creative Concept */}
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 min-w-0">
              <div className="text-xs font-medium text-[#6E6C66] dark:text-[#9D9A93] mb-2 break-words">
                {t.preview.conceptSectionLabel}
              </div>
              <AutoWrapTitleField
                value={preview.conceptTitle}
                onChange={(nextTitle) => {
                  const edited = Array.from(
                    new Set([
                      ...(preview.userEditedFields ?? []),
                      'conceptTitle' as const,
                    ])
                  );
                  commit({
                    conceptTitle: nextTitle,
                    userEditedFields: edited,
                  });
                }}
                placeholder={t.preview.conceptTitlePlaceholder}
                ariaLabel={t.preview.conceptTitleAria}
                className="w-full min-w-0 block font-editorial text-lg sm:text-xl md:text-2xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-transparent border-b border-transparent hover:border-[#1E1F1C]/12 dark:hover:border-white/15 focus:border-[#2F5E4E] focus:outline-none pb-1.5"
              />
              <textarea
                rows={3}
                value={preview.conceptSummary}
                onChange={(e) => {
                  const edited = Array.from(
                    new Set([
                      ...(preview.userEditedFields ?? []),
                      'conceptSummary' as const,
                    ])
                  );
                  commit({
                    conceptSummary: e.target.value,
                    userEditedFields: edited,
                  });
                }}
                placeholder={t.preview.conceptSummaryPlaceholder}
                aria-label={t.preview.conceptSummaryAria}
                className="w-full min-w-0 mt-3 text-[14.5px] leading-relaxed text-[#2D2E2A] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-lg p-3 focus:outline-none focus:border-[#2F5E4E]"
              />
            </section>

            {/* 2. Characters & World Fragments */}
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                    {t.preview.fragmentsTitle}
                  </h3>
                  <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 break-words">
                    {t.preview.fragmentsSubtitle}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 max-w-full shrink-0">
                  <button
                    type="button"
                    onClick={() => addFragment('character')}
                    className="flex items-center gap-1 px-2.5 py-2 md:py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.preview.addCharFragment}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addFragment('world')}
                    className="flex items-center gap-1 px-2.5 py-2 md:py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.preview.addWorldFragment}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {preview.fragments.map((frag) => (
                  <div
                    key={frag.id}
                    className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 p-4 space-y-2 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={frag.kind}
                        onChange={(e) =>
                          updateFragment(frag.id, {
                            kind: e.target.value as CreativeFragment['kind'],
                          })
                        }
                        aria-label={t.preview.fragmentTypeAria}
                        className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/15 rounded px-2 py-1 focus:outline-none max-w-full"
                      >
                        <option value="character">{t.preview.fragmentChar}</option>
                        <option value="world">{t.preview.fragmentWorld}</option>
                        <option value="other">{t.preview.fragmentOther}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => removeFragment(frag.id)}
                        aria-label={t.preview.deleteFragmentAria}
                        className="p-1.5 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <AutoWrapTitleField
                      value={frag.name}
                      onChange={(nextName) =>
                        updateFragment(frag.id, { name: nextName })
                      }
                      placeholder={t.preview.fragmentNamePlaceholder}
                      className="w-full min-w-0 block text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-transparent border-b border-transparent focus:border-[#2F5E4E] focus:outline-none pb-0.5"
                    />
                    <textarea
                      rows={3}
                      value={frag.summary}
                      onChange={(e) =>
                        updateFragment(frag.id, { summary: e.target.value })
                      }
                      placeholder={t.preview.fragmentSummaryPlaceholder}
                      className="w-full min-w-0 text-xs leading-relaxed text-[#46443F] dark:text-[#D1CEC6] bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 rounded p-2 focus:outline-none focus:border-[#2F5E4E]"
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* 3. Established vs. Undecided Side by Side */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 min-w-0">
              <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 flex flex-col min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Layers className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0" />
                    <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                      {t.preview.establishedTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => addListItem('establishedItems', '')}
                    className="text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline flex items-center gap-1 cursor-pointer shrink-0 py-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.preview.addItem}</span>
                  </button>
                </div>
                <div className="space-y-2.5 flex-1 min-w-0">
                  {preview.establishedItems.map((item) => (
                    <div key={item.id} className="flex items-start gap-2 min-w-0">
                      <textarea
                        rows={2}
                        value={item.text}
                        onChange={(e) =>
                          updateListItem(
                            'establishedItems',
                            item.id,
                            e.target.value
                          )
                        }
                        placeholder={t.preview.establishedPlaceholder}
                        className="flex-1 min-w-0 text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-md p-2 focus:outline-none focus:border-[#2F5E4E]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          removeListItem('establishedItems', item.id)
                        }
                        aria-label={t.preview.deleteItemAria}
                        className="p-2 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 flex flex-col min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#8C6D3F] shrink-0" />
                    <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                      {t.preview.undecidedTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => addListItem('undecidedItems', '')}
                    className="text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline flex items-center gap-1 cursor-pointer shrink-0 py-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.preview.addItem}</span>
                  </button>
                </div>
                <div className="space-y-2.5 flex-1 min-w-0">
                  {preview.undecidedItems.map((item) => (
                    <div key={item.id} className="flex items-start gap-2 min-w-0">
                      <textarea
                        rows={2}
                        value={item.text}
                        onChange={(e) =>
                          updateListItem(
                            'undecidedItems',
                            item.id,
                            e.target.value
                          )
                        }
                        placeholder={t.preview.undecidedPlaceholder}
                        className="flex-1 min-w-0 text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-md p-2 focus:outline-none focus:border-[#2F5E4E]"
                      />
                      <button
                        type="button"
                        onClick={() => removeListItem('undecidedItems', item.id)}
                        aria-label={t.preview.deleteItemAria}
                        className="p-2 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* 4. Related Images & Materials from Messy Space */}
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon className="w-4 h-4 text-[#4C6473] dark:text-[#7DA4B8] shrink-0" />
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                    {t.preview.mediaTitle}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {/* Display Mode Switcher: Album Mode (grid) vs Captions Mode (cards) */}
                  <div
                    role="group"
                    aria-label={t.preview.mediaModeAria}
                    className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EFECE5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() => setMediaMode('album')}
                      aria-pressed={activeMediaMode === 'album'}
                      className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        activeMediaMode === 'album'
                          ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                          : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>{t.preview.mediaAlbumMode}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaMode('captions')}
                      aria-pressed={activeMediaMode === 'captions'}
                      className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        activeMediaMode === 'captions'
                          ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                          : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      <span>{t.preview.mediaCaptionsMode}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowLinkPicker((prev) => !prev)}
                    className="px-3 py-2 md:py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer shrink-0"
                  >
                    {showLinkPicker
                      ? t.preview.donePickingBtn
                      : t.preview.pickFromSpaceBtn}
                  </button>
                </div>
              </div>

              {showLinkPicker && (
                <div className="mb-4 p-3 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 space-y-2">
                  <div className="text-xs font-medium text-[#4F4D47] dark:text-[#C2BEB5] break-words">
                    {t.preview.pickFromSpacePrompt}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                    {canvasItems.map((ci) => {
                      const checked = preview.linkedCanvasItemIds.includes(
                        ci.id
                      );
                      return (
                        <label
                          key={ci.id}
                          className="flex items-center gap-2 px-2.5 py-2 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 text-xs cursor-pointer min-w-0"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleLinkedCanvasItem(ci.id)}
                            className="accent-[#2F5E4E] shrink-0"
                          />
                          <span className="break-words text-[#1E1F1C] dark:text-[#ECEAE4]">
                            {ci.title || ci.fileName || t.app.unnamedItem}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {linkedCanvasItems.length === 0 ? (
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-3 break-words">
                  {t.preview.noLinkedMedia}
                </p>
              ) : activeMediaMode === 'album' ? (
                <div className="space-y-4">
                  {linkedImageItems.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
                      {linkedImageItems.map((ci, idx) => (
                        <AlbumImageTile
                          key={ci.id}
                          item={ci}
                          onOpenViewer={() => setLightboxIndex(idx)}
                          onUnlink={() => toggleLinkedCanvasItem(ci.id)}
                        />
                      ))}
                    </div>
                  )}

                  {linkedNonImageItems.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {linkedNonImageItems.map((ci) => (
                        <div
                          key={ci.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 min-w-0"
                        >
                          <button
                            type="button"
                            onClick={() => onJumpToCanvasItem(ci.id)}
                            className="flex items-center gap-2 text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] hover:text-[#2F5E4E] dark:hover:text-[#78C4A8] min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0 text-[#4C6473] dark:text-[#7DA4B8]" />
                            <span className="truncate">
                              {ci.title || ci.fileName || t.app.unnamedItem}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleLinkedCanvasItem(ci.id)}
                            className="text-[11px] text-[#7A7770] dark:text-[#9D9A93] hover:text-red-700 dark:hover:text-red-400 shrink-0 cursor-pointer"
                          >
                            {t.preview.removeMediaLink}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {linkedCanvasItems.map((ci) => (
                    <CanvasMediaCard
                      key={ci.id}
                      item={ci}
                      onOpenViewer={
                        ci.type === 'image' && ci.blob
                          ? () => openLightboxForItem(ci.id)
                          : undefined
                      }
                      onJump={() => onJumpToCanvasItem(ci.id)}
                      onUnlink={() => toggleLinkedCanvasItem(ci.id)}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* 5. Open Questions Worth Exploring */}
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <HelpCircle className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0" />
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                    {t.preview.openQuestionsTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => addListItem('openQuestions', '')}
                  className="text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline flex items-center gap-1 cursor-pointer shrink-0 py-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.preview.addQuestionBtn}</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {preview.openQuestions.map((item) => (
                  <div key={item.id} className="flex items-start gap-2 min-w-0">
                    <textarea
                      rows={2}
                      value={item.text}
                      onChange={(e) =>
                        updateListItem('openQuestions', item.id, e.target.value)
                      }
                      placeholder={
                        workspaceMode === 'anti_ai'
                          ? t.preview.questionPlaceholderAntiAi
                          : t.preview.questionPlaceholder
                      }
                      className="flex-1 min-w-0 text-[13px] leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-md p-2.5 focus:outline-none focus:border-[#2F5E4E]"
                    />
                    <button
                      type="button"
                      onClick={() => removeListItem('openQuestions', item.id)}
                      aria-label={t.preview.deleteQuestionAria}
                      className="p-2 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {lightboxIndex !== null && linkedImageItems.length > 0 && (
        <ImageLightboxModal
          items={linkedImageItems}
          activeIndex={lightboxIndex}
          onChangeIndex={setLightboxIndex}
          onJump={onJumpToCanvasItem}
          onUnlink={toggleLinkedCanvasItem}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
};
