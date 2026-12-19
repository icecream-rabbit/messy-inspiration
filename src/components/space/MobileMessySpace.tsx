import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  FileText,
  FolderInput,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  List,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Redo2,
  Search,
  StickyNote,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { useTouchGestures } from '../../hooks/useTouchGestures';
import {
  CanvasItem,
  CanvasItemType,
  MessySpaceDoc,
  WorkspaceMode,
} from '../../types/models';
import { formatFileSize } from '../../utils/formatters';
import { TONE_SURFACE_CLASSES, TONE_SWATCHES } from './toneStyles';
import { MobileNoteEditor } from './MobileNoteEditor';

interface MobileMessySpaceProps {
  workspaceMode: WorkspaceMode;
  spaces: MessySpaceDoc[];
  activeSpace: MessySpaceDoc | null;
  effectiveSpaceId: string;
  items: CanvasItem[];
  highlightedItemId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  undoRedoNotice: string | null;
  onUndo: () => void;
  onRedo: () => void;
  onBreakCoalesce: () => void;
  onSelectSpace: (spaceId: string) => void;
  onCreateSpace: (title: string) => void;
  onRenameSpace: (spaceId: string, title: string) => void;
  onDeleteSpace: (spaceId: string) => void;
  onCreateType: (type: CanvasItemType) => void;
  onUpdateItem: (
    item: CanvasItem,
    options?: { recordHistory?: boolean; coalesceKey?: string; label?: string }
  ) => void;
  onDeleteItem: (id: string) => void;
  onMoveToSpace: (itemId: string, targetSpaceId: string) => void;
}

const ALL_TYPES: CanvasItemType[] = ['note', 'long_note', 'image', 'document', 'url'];

interface MobileNoteCardProps {
  item: CanvasItem;
  layout: 'grid' | 'list';
  isHighlighted: boolean;
  onOpenReader: (item: CanvasItem) => void;
  onOpenEditor: (item: CanvasItem) => void;
  onLongPressActions: (item: CanvasItem) => void;
}

const MobileNoteCard: React.FC<MobileNoteCardProps> = ({
  item,
  layout,
  isHighlighted,
  onOpenReader,
  onOpenEditor,
  onLongPressActions,
}) => {
  const { language, t } = useI18n();
  const s = t.space;

  const objectUrl = useMemo(() => {
    if (!item.blob || item.type !== 'image') return null;
    return URL.createObjectURL(item.blob);
  }, [item.blob, item.type]);

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl]);

  const { touchHandlers, consumeLongPressFlag } = useTouchGestures({
    targetId: item.id,
    onTap: () => onOpenReader(item),
    onDoubleTap: () => onOpenEditor(item),
    onLongPress: () => onLongPressActions(item),
  });

  const tags = item.tags ?? [];
  const metaParts: string[] = [s.cardTypes[item.type]];
  if (item.type === 'document' && item.fileSize) {
    metaParts.push(formatFileSize(item.fileSize, language));
  }
  if (item.type === 'url' && item.url) {
    metaParts.push(item.url.replace(/^https?:\/\//, '').split('/')[0]);
  }

  return (
    <article
      {...touchHandlers}
      onClick={() => {
        if (consumeLongPressFlag()) return;
        // Fallback for non-touch narrow viewports
        if (window.matchMedia('(pointer: fine)').matches) {
          onOpenReader(item);
        }
      }}
      onDoubleClick={() => {
        if (window.matchMedia('(pointer: fine)').matches) {
          onOpenEditor(item);
        }
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenReader(item);
        }
      }}
      className={`rounded-2xl border p-3 flex flex-col gap-2 select-none transition-transform active:scale-[0.985] cursor-pointer overflow-hidden ${
        TONE_SURFACE_CLASSES[item.tone] ?? TONE_SURFACE_CLASSES.paper
      } ${
        isHighlighted
          ? 'ring-2 ring-[#B68A45] dark:ring-[#D9A758]'
          : 'shadow-[0_1px_4px_rgba(30,31,28,0.06)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.4)]'
      }`}
    >
      {objectUrl && (
        <div
          className={`w-full rounded-xl overflow-hidden bg-[#ECEAE3] dark:bg-[#1A1C19] ${
            layout === 'grid' ? 'max-h-36' : 'max-h-44'
          }`}
        >
          <img
            src={objectUrl}
            alt={item.title || s.cardTypes.image}
            className="w-full h-full object-cover pointer-events-none"
          />
        </div>
      )}

      <div className="flex items-start justify-between gap-1.5 min-w-0">
        {item.title ? (
          <h3
            className={`text-[14px] font-semibold leading-snug text-[#1E1F1C] dark:text-[#F0EEE8] min-w-0 ${
              layout === 'grid' ? 'line-clamp-2' : 'line-clamp-1'
            }`}
          >
            {item.title}
          </h3>
        ) : (
          <span className="text-[11px] text-[#6E6B64] dark:text-[#A4A096]">
            {s.cardTypes[item.type]}
          </span>
        )}
        {item.isPinned && (
          <Pin className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] fill-current shrink-0 mt-0.5" />
        )}
      </div>

      {item.content && (
        <p
          className={`text-[13px] leading-relaxed text-[#35342F] dark:text-[#D9D6CE] whitespace-pre-wrap break-words ${
            layout === 'grid' ? 'line-clamp-5' : 'line-clamp-3'
          }`}
        >
          {item.content}
        </p>
      )}

      {item.type === 'document' && item.textPreview && !item.content && (
        <p className="text-[12px] leading-relaxed text-[#4E4C46] dark:text-[#C4C0B7] line-clamp-3 break-words">
          {item.textPreview}
        </p>
      )}

      <div className="pt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#6E6B64] dark:text-[#A4A096]">
        <span className="truncate max-w-full">{metaParts.join(' · ')}</span>
        {tags.length > 0 && (
          <span className="text-[#2F5E4E] dark:text-[#78C4A8] truncate max-w-full">
            {tags.slice(0, layout === 'grid' ? 2 : 4).map((tg) => `#${tg}`).join(' ')}
          </span>
        )}
      </div>
    </article>
  );
};

export const MobileMessySpace: React.FC<MobileMessySpaceProps> = ({
  workspaceMode,
  spaces,
  activeSpace,
  effectiveSpaceId,
  items,
  highlightedItemId,
  canUndo,
  canRedo,
  undoRedoNotice,
  onUndo,
  onRedo,
  onBreakCoalesce,
  onSelectSpace,
  onCreateSpace,
  onRenameSpace,
  onDeleteSpace,
  onCreateType,
  onUpdateItem,
  onDeleteItem,
  onMoveToSpace,
}) => {
  const { t } = useI18n();
  const s = t.space;

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<CanvasItemType | 'all'>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [spaceMenuOpen, setSpaceMenuOpen] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState('');
  const [renamingSpace, setRenamingSpace] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteSpace, setConfirmDeleteSpace] = useState(false);

  const [openEditorState, setOpenEditorState] = useState<{
    itemId: string;
    editing: boolean;
  } | null>(null);
  const [contextItem, setContextItem] = useState<CanvasItem | null>(null);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => (it.tags ?? []).forEach((tg) => set.add(tg)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((it) => {
        if (typeFilter !== 'all' && it.type !== typeFilter) return false;
        if (tagFilter !== 'all' && !(it.tags ?? []).includes(tagFilter)) return false;
        if (!q) return true;
        const haystack = [
          it.title,
          it.content,
          it.url ?? '',
          it.fileName ?? '',
          it.textPreview ?? '',
          ...(it.tags ?? []),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
          return a.isPinned ? -1 : 1;
        }
        return b.updatedAt - a.updatedAt;
      });
  }, [items, query, typeFilter, tagFilter]);

  const pinnedItems = filteredItems.filter((it) => it.isPinned);
  const otherItems = filteredItems.filter((it) => !it.isPinned);

  const editorItem = openEditorState
    ? items.find((it) => it.id === openEditorState.itemId) ?? null
    : null;

  const hasActiveFilters = query.trim() !== '' || typeFilter !== 'all' || tagFilter !== 'all';

  return (
    <div className="flex flex-col h-full min-w-0 overflow-x-hidden bg-[#F6F5F0] dark:bg-[#161715]">
      {/* Compact Sticky Top Search + Undo/Redo + View Toggle */}
      <header className="shrink-0 sticky top-0 z-20 bg-[#FAF9F5]/95 dark:bg-[#1C1D1B]/95 backdrop-blur-xs border-b border-[#1E1F1C]/10 dark:border-white/10 px-3 py-2 space-y-2">
        <div className="flex items-center gap-1.5">
          {/* Search Bar */}
          <div className="flex-1 min-w-0 flex items-center gap-2 px-3 min-h-[44px] rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12">
            <Search className="w-4 h-4 text-[#6E6B64] dark:text-[#9D9A93] shrink-0" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={s.searchPlaceholder}
              aria-label={s.searchPlaceholder}
              className="flex-1 min-w-0 bg-transparent text-[14px] text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8E8A80] dark:placeholder:text-[#78756E] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={s.clearFilters}
                className="p-1 text-[#6E6B64] dark:text-[#9D9A93]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label={s.undo}
            title={s.undo}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-30 shrink-0 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label={s.redo}
            title={s.redo}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-30 shrink-0 cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setLayout((prev) => (prev === 'grid' ? 'list' : 'grid'))}
            aria-label={layout === 'grid' ? s.mobileListView : s.mobileGridView}
            title={layout === 'grid' ? s.mobileListView : s.mobileGridView}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] shrink-0 cursor-pointer"
          >
            {layout === 'grid' ? (
              <List className="w-4 h-4" />
            ) : (
              <LayoutGrid className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Space Switcher + Compact Type/Tag Filters */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
          {spaces.length > 0 && (
            <button
              type="button"
              onClick={() => setSpaceMenuOpen(true)}
              className="shrink-0 min-h-[36px] px-2.5 rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] text-xs font-semibold text-[#2F5E4E] dark:text-[#78C4A8] truncate max-w-[150px] cursor-pointer"
            >
              {activeSpace?.title || s.spaceUntitledFallback} ▾
            </button>
          )}

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as CanvasItemType | 'all')}
            aria-label={s.allTypes}
            className="shrink-0 min-h-[36px] px-2 text-xs rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <option value="all">{s.allTypes}</option>
            {ALL_TYPES.map((tp) => (
              <option key={tp} value={tp}>
                {s.cardTypes[tp]}
              </option>
            ))}
          </select>

          {availableTags.length > 0 && (
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              aria-label={s.allTags}
              className="shrink-0 min-h-[36px] px-2 text-xs rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="all">{s.allTags}</option>
              {availableTags.map((tg) => (
                <option key={tg} value={tg}>
                  #{tg}
                </option>
              ))}
            </select>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setTypeFilter('all');
                setTagFilter('all');
              }}
              className="shrink-0 min-h-[36px] px-2 text-xs font-medium text-[#2F5E4E] dark:text-[#78C4A8] cursor-pointer"
            >
              {s.clearFilters}
            </button>
          )}
        </div>
      </header>

      {/* Main Scrollable Feed */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 pt-3 pb-24 space-y-5">
        {!activeSpace ? (
          <div className="rounded-2xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 p-5 space-y-3 mt-4">
            <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {s.noSpacesTitle}
            </h3>
            <p className="text-sm text-[#5C5A54] dark:text-[#B0ACA2] leading-relaxed">
              {s.noSpacesDesc}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onCreateSpace(newSpaceName.trim() || s.spaceUntitledFallback);
                setNewSpaceName('');
              }}
              className="flex flex-col gap-2"
            >
              <input
                type="text"
                value={newSpaceName}
                onChange={(e) => setNewSpaceName(e.target.value)}
                placeholder={s.spaceNamePlaceholder}
                className="min-h-[44px] px-3 text-sm rounded-xl bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
              <button
                type="submit"
                className="min-h-[46px] px-4 rounded-xl bg-[#2F5E4E] text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{s.createFirstSpaceBtn}</span>
              </button>
            </form>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 p-6 text-center space-y-2 mt-6">
            <p className="text-sm font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
              {hasActiveFilters ? s.noSearchResults : s.emptyTitle}
            </p>
            {!hasActiveFilters && (
              <p className="text-xs text-[#5C5A54] dark:text-[#B0ACA2] leading-relaxed">
                {s.emptyDesc}
              </p>
            )}
          </div>
        ) : (
          <>
            {pinnedItems.length > 0 && (
              <section className="space-y-2">
                <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#6E6B64] dark:text-[#9D9A93]">
                  {s.pinnedSection}
                </h2>
                <div
                  className={
                    layout === 'grid'
                      ? 'grid grid-cols-2 gap-2.5 items-start'
                      : 'flex flex-col gap-2.5'
                  }
                >
                  {pinnedItems.map((item) => (
                    <MobileNoteCard
                      key={item.id}
                      item={item}
                      layout={layout}
                      isHighlighted={highlightedItemId === item.id}
                      onOpenReader={(it) => setOpenEditorState({ itemId: it.id, editing: false })}
                      onOpenEditor={(it) => setOpenEditorState({ itemId: it.id, editing: true })}
                      onLongPressActions={(it) => setContextItem(it)}
                    />
                  ))}
                </div>
              </section>
            )}

            {otherItems.length > 0 && (
              <section className="space-y-2">
                {pinnedItems.length > 0 && (
                  <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#6E6B64] dark:text-[#9D9A93]">
                    {s.otherSection}
                  </h2>
                )}
                <div
                  className={
                    layout === 'grid'
                      ? 'grid grid-cols-2 gap-2.5 items-start'
                      : 'flex flex-col gap-2.5'
                  }
                >
                  {otherItems.map((item) => (
                    <MobileNoteCard
                      key={item.id}
                      item={item}
                      layout={layout}
                      isHighlighted={highlightedItemId === item.id}
                      onOpenReader={(it) => setOpenEditorState({ itemId: it.id, editing: false })}
                      onOpenEditor={(it) => setOpenEditorState({ itemId: it.id, editing: true })}
                      onLongPressActions={(it) => setContextItem(it)}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {/* Transient Undo/Redo Feedback Toast */}
      {undoRedoNotice && !editorItem && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-[#1E1F1C] dark:bg-[#ECEAE4] text-white dark:text-[#1E1F1C] text-xs font-medium shadow-lg pointer-events-none"
        >
          {undoRedoNotice}
        </div>
      )}

      {/* Thumb-Zone Floating Add FAB */}
      {effectiveSpaceId && (
        <button
          type="button"
          onClick={() => setAddSheetOpen(true)}
          aria-label={s.quickAddTitle}
          className="fixed right-4 bottom-5 z-30 min-h-[56px] min-w-[56px] rounded-2xl bg-[#2F5E4E] hover:bg-[#264D40] active:scale-95 text-white shadow-[0_6px_20px_rgba(47,94,78,0.4)] flex items-center justify-center transition-transform cursor-pointer"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}

      {/* Quick-Add Bottom Sheet (All 5 Messy Space item types) */}
      {addSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex flex-col justify-end"
          onClick={() => setAddSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl bg-[#FAF9F5] dark:bg-[#1E201D] border-t border-[#1E1F1C]/10 dark:border-white/12 px-4 pt-2.5 pb-7 space-y-3"
          >
            <div className="mx-auto w-10 h-1 rounded-full bg-[#1E1F1C]/20 dark:bg-white/25" />
            <h3 className="px-2 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {s.quickAddTitle}
            </h3>
            <div className="grid grid-cols-1 gap-1">
              {[
                { type: 'note' as const, icon: StickyNote, label: s.btnNote, color: 'text-[#8C6D3F] dark:text-[#D5B57E]' },
                { type: 'long_note' as const, icon: FileText, label: s.btnLongNote, color: 'text-[#2F5E4E] dark:text-[#78C4A8]' },
                { type: 'image' as const, icon: ImageIcon, label: s.btnImage, color: 'text-[#4C6473] dark:text-[#89B5CC]' },
                { type: 'document' as const, icon: Upload, label: s.btnDocument, color: 'text-[#6B5B53] dark:text-[#BBA79D]' },
                { type: 'url' as const, icon: Link2, label: s.btnUrl, color: 'text-[#2F5E4E] dark:text-[#78C4A8]' },
              ].map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => {
                      setAddSheetOpen(false);
                      onCreateType(opt.type);
                    }}
                    className="min-h-[48px] px-3 flex items-center gap-3 rounded-xl text-[15px] font-medium text-[#1E1F1C] dark:text-[#ECEAE4] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                  >
                    <Icon className={`w-5 h-5 ${opt.color}`} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Long-Press Context Action Sheet */}
      {contextItem && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex flex-col justify-end"
          onClick={() => setContextItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl bg-[#FAF9F5] dark:bg-[#1E201D] border-t border-[#1E1F1C]/10 dark:border-white/12 px-4 pt-2.5 pb-7 space-y-3"
          >
            <div className="mx-auto w-10 h-1 rounded-full bg-[#1E1F1C]/20 dark:bg-white/25" />
            <div className="px-2 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
              {contextItem.title || s.cardTypes[contextItem.type]}
            </div>

            {(contextItem.type === 'note' ||
              contextItem.type === 'long_note' ||
              contextItem.type === 'url') && (
              <div className="px-2 flex items-center gap-3 py-1">
                {TONE_SWATCHES.map((dot) => (
                  <button
                    key={dot.tone}
                    type="button"
                    aria-label={s.toneButtonTitle(s.tones[dot.tone])}
                    onClick={() => {
                      onUpdateItem(
                        { ...contextItem, tone: dot.tone, updatedAt: Date.now() },
                        { recordHistory: true, label: 'change_tone' }
                      );
                      setContextItem(null);
                    }}
                    className={`w-9 h-9 rounded-full border cursor-pointer ${dot.swatchClass} ${
                      contextItem.tone === dot.tone
                        ? 'ring-2 ring-[#2F5E4E] dark:ring-[#78C4A8] ring-offset-2 ring-offset-[#FAF9F5] dark:ring-offset-[#1E201D]'
                        : ''
                    }`}
                  />
                ))}
              </div>
            )}

            <div className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={() => {
                  const target = contextItem;
                  setContextItem(null);
                  setOpenEditorState({ itemId: target.id, editing: true });
                }}
                className="min-h-[48px] px-3 flex items-center gap-3 rounded-xl text-[15px] font-medium text-[#1E1F1C] dark:text-[#ECEAE4] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
                <span>{s.editNote}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onUpdateItem(
                    { ...contextItem, isPinned: !contextItem.isPinned, updatedAt: Date.now() },
                    { recordHistory: true, label: 'toggle_pin' }
                  );
                  setContextItem(null);
                }}
                className="min-h-[48px] px-3 flex items-center gap-3 rounded-xl text-[15px] font-medium text-[#1E1F1C] dark:text-[#ECEAE4] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
              >
                {contextItem.isPinned ? (
                  <PinOff className="w-4 h-4" />
                ) : (
                  <Pin className="w-4 h-4" />
                )}
                <span>{contextItem.isPinned ? s.unpin : s.pin}</span>
              </button>

              {spaces.filter((sp) => sp.id !== contextItem.spaceId).length > 0 && (
                <div className="px-3 py-1.5 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[#6E6B64] dark:text-[#9D9A93]">
                    <FolderInput className="w-3.5 h-3.5" />
                    <span>{s.moveToSpace}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {spaces
                      .filter((sp) => sp.id !== contextItem.spaceId)
                      .map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => {
                            onMoveToSpace(contextItem.id, sp.id);
                            setContextItem(null);
                          }}
                          className="min-h-[38px] px-3 rounded-lg bg-[#EFECE5] dark:bg-[#2A2C28] text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                        >
                          {sp.title || s.spaceUntitledFallback}
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  onDeleteItem(contextItem.id);
                  setContextItem(null);
                }}
                className="min-h-[48px] px-3 flex items-center gap-3 rounded-xl text-[15px] font-medium text-red-700 dark:text-red-400 active:bg-red-500/12 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{s.deleteItem}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Space Switcher & Manager Sheet */}
      {spaceMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex flex-col justify-end"
          onClick={() => {
            setSpaceMenuOpen(false);
            setRenamingSpace(false);
            setConfirmDeleteSpace(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[80dvh] overflow-y-auto rounded-t-3xl bg-[#FAF9F5] dark:bg-[#1E201D] border-t border-[#1E1F1C]/10 dark:border-white/12 px-4 pt-2.5 pb-7 space-y-4"
          >
            <div className="mx-auto w-10 h-1 rounded-full bg-[#1E1F1C]/20 dark:bg-white/25" />

            <div className="space-y-1">
              {spaces.map((sp) => {
                const isCurrent = sp.id === effectiveSpaceId;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => {
                      onSelectSpace(sp.id);
                      setSpaceMenuOpen(false);
                    }}
                    className={`w-full min-h-[46px] px-3 flex items-center justify-between rounded-xl text-sm cursor-pointer ${
                      isCurrent
                        ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8] font-semibold'
                        : 'text-[#1E1F1C] dark:text-[#ECEAE4] active:bg-[#EFECE5] dark:active:bg-white/10'
                    }`}
                  >
                    <span className="truncate">{sp.title || s.spaceUntitledFallback}</span>
                    {isCurrent && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = newSpaceName.trim() || s.spaceUntitledFallback;
                onCreateSpace(cleaned);
                setNewSpaceName('');
                setSpaceMenuOpen(false);
              }}
              className="flex items-center gap-2 pt-2 border-t border-[#1E1F1C]/10 dark:border-white/12"
            >
              <input
                type="text"
                value={newSpaceName}
                onChange={(e) => setNewSpaceName(e.target.value)}
                placeholder={s.spaceNamePlaceholder}
                className="flex-1 min-h-[44px] px-3 text-sm rounded-xl bg-white dark:bg-[#161715] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#2F5E4E] text-white text-sm font-medium shrink-0 cursor-pointer"
              >
                {s.newSpaceOption}
              </button>
            </form>

            {activeSpace && (
              <div className="space-y-2 pt-2 border-t border-[#1E1F1C]/10 dark:border-white/12">
                {renamingSpace ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      autoFocus
                      className="flex-1 min-h-[44px] px-3 text-sm rounded-xl bg-white dark:bg-[#161715] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (renameDraft.trim()) onRenameSpace(activeSpace.id, renameDraft.trim());
                        setRenamingSpace(false);
                      }}
                      className="min-h-[44px] px-3 rounded-xl bg-[#2F5E4E] text-white text-sm font-medium cursor-pointer"
                    >
                      {s.saveChanges}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRenameDraft(activeSpace.title);
                        setRenamingSpace(true);
                      }}
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#252723] border border-[#1E1F1C]/12 dark:border-white/12 text-sm text-[#1E1F1C] dark:text-[#ECEAE4] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                      <span>{s.renameSpace}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSpace((p) => !p)}
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#252723] border border-red-700/25 dark:border-red-500/40 text-sm text-red-700 dark:text-red-400 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>{s.deleteSpace}</span>
                    </button>
                  </div>
                )}

                {confirmDeleteSpace && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 space-y-2">
                    <p className="text-xs text-red-900 dark:text-red-200">
                      {s.confirmDeleteSpacePrompt(
                        activeSpace.title || s.spaceUntitledFallback,
                        items.length
                      )}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteSpace(activeSpace.id);
                          setConfirmDeleteSpace(false);
                          setSpaceMenuOpen(false);
                        }}
                        className="flex-1 min-h-[44px] rounded-xl bg-red-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {s.confirmDelete}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSpace(false)}
                        className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#232421] text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                      >
                        {s.cancel}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full-Screen Focused Mobile Note Reader / Editor */}
      {editorItem && (
        <MobileNoteEditor
          item={editorItem}
          spaces={spaces}
          workspaceMode={workspaceMode}
          initialEditing={openEditorState?.editing ?? false}
          canUndo={canUndo}
          canRedo={canRedo}
          undoRedoNotice={undoRedoNotice}
          onUndo={onUndo}
          onRedo={onRedo}
          onBreakCoalesce={onBreakCoalesce}
          onUpdate={onUpdateItem}
          onDelete={onDeleteItem}
          onMoveToSpace={onMoveToSpace}
          onClose={() => setOpenEditorState(null)}
        />
      )}
    </div>
  );
};
