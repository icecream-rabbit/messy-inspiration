import React, { useRef, useState } from 'react';
import {
  Check,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  MessageSquarePlus,
  Minus,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  StickyNote,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { CanvasItem, CanvasItemType, MessySpaceDoc, WorkspaceMode } from '../../types/models';
import { normalizeUrl } from '../../utils/formatters';
import { CanvasItemCard, CanvasItemUpdateOptions } from './CanvasItemCard';
import { MobileMessySpace } from './MobileMessySpace';

interface MessySpaceProps {
  workspaceMode?: WorkspaceMode;
  spaces: MessySpaceDoc[];
  activeSpaceId: string;
  onSelectSpace: (spaceId: string) => void;
  onCreateSpace: (title: string) => void;
  onRenameSpace: (spaceId: string, title: string) => void;
  onDeleteSpace: (spaceId: string) => void;
  items: CanvasItem[];
  highlightedItemId: string | null;
  canUndo?: boolean;
  canRedo?: boolean;
  undoRedoNotice?: string | null;
  onUndo?: () => void;
  onRedo?: () => void;
  onBreakCoalesce?: () => void;
  onBeginItemInteraction?: (label?: string) => void;
  onEndItemInteraction?: () => void;
  onCreateItem: (item: CanvasItem) => void;
  onUpdateItem: (item: CanvasItem, options?: CanvasItemUpdateOptions) => void;
  onMoveItemToSpace?: (itemId: string, targetSpaceId: string) => void;
  onDeleteItems: (ids: string[]) => void;
  onSendItemsToChat?: (items: CanvasItem[]) => void;
}

interface MarqueeBox {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export const MessySpace: React.FC<MessySpaceProps> = ({
  workspaceMode = 'anti_ai',
  spaces,
  activeSpaceId,
  onSelectSpace,
  onCreateSpace,
  onRenameSpace,
  onDeleteSpace,
  items,
  highlightedItemId,
  canUndo = false,
  canRedo = false,
  undoRedoNotice = null,
  onUndo = () => {},
  onRedo = () => {},
  onBreakCoalesce = () => {},
  onBeginItemInteraction,
  onEndItemInteraction,
  onCreateItem,
  onUpdateItem,
  onMoveItemToSpace,
  onDeleteItems,
  onSendItemsToChat,
}) => {
  const { t } = useI18n();
  const s = t.space;

  const activeSpace = spaces.find((sp) => sp.id === activeSpaceId) ?? spaces[0] ?? null;
  const effectiveSpaceId = activeSpace?.id ?? '';

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [zoom, setZoom] = useState<number>(1);
  const [isDragOverFiles, setIsDragOverFiles] = useState(false);
  const [urlBarOpen, setUrlBarOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [urlTitle, setUrlTitle] = useState('');
  const [marquee, setMarquee] = useState<MarqueeBox | null>(null);

  const [createSpaceOpen, setCreateSpaceOpen] = useState(false);
  const [newSpaceTitle, setNewSpaceTitle] = useState('');
  const [renamingSpace, setRenamingSpace] = useState(false);
  const [renameSpaceDraft, setRenameSpaceDraft] = useState('');
  const [confirmDeleteSpace, setConfirmDeleteSpace] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  const getNextZIndex = () => {
    if (items.length === 0) return 1;
    return Math.max(...items.map((it) => it.zIndex)) + 1;
  };

  const getViewportDropCoordinates = (offsetStep = 0) => {
    const vp = viewportRef.current;
    if (!vp) {
      return { x: 120 + offsetStep * 24, y: 120 + offsetStep * 24 };
    }
    const centerX = (vp.scrollLeft + vp.clientWidth * 0.22) / zoom;
    const centerY = (vp.scrollTop + vp.clientHeight * 0.2) / zoom;
    return {
      x: Math.max(20, Math.round(centerX + offsetStep * 24)),
      y: Math.max(20, Math.round(centerY + offsetStep * 24)),
    };
  };

  const handleSubmitNewSpace = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = newSpaceTitle.trim() || s.spaceUntitledFallback;
    onCreateSpace(cleaned);
    setNewSpaceTitle('');
    setCreateSpaceOpen(false);
    setSelectedIds([]);
  };

  const handleCommitRenameSpace = () => {
    if (!activeSpace) return;
    const cleaned = renameSpaceDraft.trim();
    if (cleaned) {
      onRenameSpace(activeSpace.id, cleaned);
    }
    setRenamingSpace(false);
  };

  const handleAddNote = (type: 'note' | 'long_note') => {
    if (!effectiveSpaceId) return;
    const pos = getViewportDropCoordinates(items.length % 5);
    const now = Date.now();
    const newItem: CanvasItem = {
      id: `canvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
      spaceId: effectiveSpaceId,
      type,
      title: type === 'long_note' ? s.newLongNoteTitle : s.newNoteTitle,
      content: '',
      tone: type === 'long_note' ? 'paper' : 'sand',
      x: pos.x,
      y: pos.y,
      width: type === 'long_note' ? 320 : 250,
      height: type === 'long_note' ? 280 : 185,
      zIndex: getNextZIndex(),
      createdAt: now,
      updatedAt: now,
      origin: 'user',
    };
    onCreateItem(newItem);
    setSelectedIds([newItem.id]);
  };

  const handleFilesAdded = async (
    fileList: FileList | null,
    forcedType?: 'image' | 'document',
    dropPos?: { x: number; y: number }
  ) => {
    if (!effectiveSpaceId || !fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const isImage =
        forcedType === 'image' ||
        (forcedType !== 'document' && file.type.startsWith('image/'));
      const pos = dropPos
        ? { x: Math.max(16, dropPos.x + i * 28), y: Math.max(16, dropPos.y + i * 28) }
        : getViewportDropCoordinates(i);

      let textPreview: string | undefined;
      if (
        !isImage &&
        (file.type.startsWith('text/') ||
          /\.(txt|md|markdown|json|csv)$/i.test(file.name))
      ) {
        try {
          const text = await file.text();
          textPreview = text.slice(0, 1600);
        } catch {
          textPreview = undefined;
        }
      }

      const now = Date.now() + i;
      const newItem: CanvasItem = {
        id: `canvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
        spaceId: effectiveSpaceId,
        type: isImage ? 'image' : 'document',
        title: file.name,
        content: isImage ? '' : s.docSavedDefault,
        fileName: file.name,
        mimeType: file.type || (isImage ? 'image/png' : 'application/octet-stream'),
        fileSize: file.size,
        blob: file,
        textPreview,
        tone: 'paper',
        x: pos.x,
        y: pos.y,
        width: isImage ? 290 : 270,
        height: isImage ? 250 : 195,
        zIndex: getNextZIndex() + i,
        createdAt: now,
        updatedAt: now,
        origin: 'user',
      };
      onCreateItem(newItem);
      setSelectedIds([newItem.id]);
    }
  };

  const handleSubmitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSpaceId) return;
    const cleaned = normalizeUrl(urlInput);
    if (!cleaned) return;
    const pos = getViewportDropCoordinates(items.length % 4);
    const now = Date.now();
    const newItem: CanvasItem = {
      id: `canvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
      spaceId: effectiveSpaceId,
      type: 'url',
      title: urlTitle.trim() || cleaned.replace(/^https?:\/\//, '').split('/')[0],
      content: '',
      url: cleaned,
      tone: 'clay',
      x: pos.x,
      y: pos.y,
      width: 280,
      height: 150,
      zIndex: getNextZIndex(),
      createdAt: now,
      updatedAt: now,
      origin: 'user',
    };
    onCreateItem(newItem);
    setSelectedIds([newItem.id]);
    setUrlInput('');
    setUrlTitle('');
    setUrlBarOpen(false);
  };

  const handleSelectItem = (id: string, additive: boolean) => {
    setSelectedIds((prev) => {
      if (additive) {
        return prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      }
      return prev.includes(id) && prev.length === 1 ? prev : [id];
    });
  };

  const handleBringToFront = (id: string) => {
    const target = items.find((i) => i.id === id);
    if (!target) return;
    const maxZ = Math.max(...items.map((i) => i.zIndex));
    if (target.zIndex < maxZ) {
      onUpdateItem({ ...target, zIndex: maxZ + 1 }, { recordHistory: true, label: 'reorder' });
    }
  };

  const handleMoveToSpace = (itemId: string, targetSpaceId: string) => {
    if (onMoveItemToSpace) {
      onMoveItemToSpace(itemId, targetSpaceId);
      return;
    }
    const target = items.find((it) => it.id === itemId);
    if (!target) return;
    onUpdateItem(
      { ...target, spaceId: targetSpaceId, updatedAt: Date.now() },
      { recordHistory: true, label: 'move_space' }
    );
  };

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if (!effectiveSpaceId) return;
    if (e.pointerType === 'touch') {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-canvas-item="true"]')) {
        setSelectedIds([]);
      }
      return;
    }

    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-canvas-item="true"]')) return;

    const vp = viewportRef.current;
    if (!vp) return;

    const rect = vp.getBoundingClientRect();
    const startX = (e.clientX - rect.left + vp.scrollLeft) / zoom;
    const startY = (e.clientY - rect.top + vp.scrollTop) / zoom;

    if (!e.shiftKey) {
      setSelectedIds([]);
    }

    const box: MarqueeBox = { startX, startY, currentX: startX, currentY: startY };
    setMarquee(box);

    const handleMove = (moveEvent: PointerEvent) => {
      const cx = (moveEvent.clientX - rect.left + vp.scrollLeft) / zoom;
      const cy = (moveEvent.clientY - rect.top + vp.scrollTop) / zoom;
      setMarquee({ startX, startY, currentX: cx, currentY: cy });
    };

    const handleUp = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);

      const endX = (upEvent.clientX - rect.left + vp.scrollLeft) / zoom;
      const endY = (upEvent.clientY - rect.top + vp.scrollTop) / zoom;

      const minX = Math.min(startX, endX);
      const maxX = Math.max(startX, endX);
      const minY = Math.min(startY, endY);
      const maxY = Math.max(startY, endY);

      if (maxX - minX > 8 && maxY - minY > 8) {
        const hitIds = items
          .filter((it) => {
            const itRight = it.x + it.width;
            const itBottom = it.y + it.height;
            return it.x < maxX && itRight > minX && it.y < maxY && itBottom > minY;
          })
          .map((it) => it.id);
        setSelectedIds(hitIds);
      }

      setMarquee(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleDropOnCanvas = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOverFiles(false);
    if (!effectiveSpaceId) return;

    const vp = viewportRef.current;
    let dropPos: { x: number; y: number } | undefined;
    if (vp) {
      const rect = vp.getBoundingClientRect();
      dropPos = {
        x: Math.round((e.clientX - rect.left + vp.scrollLeft) / zoom),
        y: Math.round((e.clientY - rect.top + vp.scrollTop) / zoom),
      };
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await handleFilesAdded(e.dataTransfer.files, undefined, dropPos);
      return;
    }

    const droppedText = e.dataTransfer.getData('text/plain');
    if (droppedText?.trim()) {
      const now = Date.now();
      const isLink = /^https?:\/\//i.test(droppedText.trim());
      const newItem: CanvasItem = {
        id: `canvas_${now}`,
        spaceId: effectiveSpaceId,
        type: isLink ? 'url' : 'note',
        title: isLink ? s.droppedUrlTitle : s.droppedTextTitle,
        content: isLink ? '' : droppedText.trim(),
        url: isLink ? droppedText.trim() : undefined,
        tone: isLink ? 'clay' : 'sand',
        x: dropPos?.x ?? 120,
        y: dropPos?.y ?? 120,
        width: 260,
        height: 170,
        zIndex: getNextZIndex(),
        createdAt: now,
        updatedAt: now,
      };
      onCreateItem(newItem);
    }
  };

  const selectedItems = items.filter((i) => selectedIds.includes(i.id));

  const triggerCreateType = (type: CanvasItemType) => {
    if (!effectiveSpaceId) return;
    if (type === 'note' || type === 'long_note') handleAddNote(type);
    if (type === 'image') imageInputRef.current?.click();
    if (type === 'document') docInputRef.current?.click();
    if (type === 'url') setUrlBarOpen(true);
  };

  return (
    <div className="flex flex-col h-full min-w-0 bg-[#F6F5F0] dark:bg-[#161715]">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFilesAdded(e.target.files, 'image');
          e.target.value = '';
        }}
      />
      <input
        ref={docInputRef}
        type="file"
        accept=".txt,.md,.markdown,.pdf,.json,.csv,.doc,.docx,text/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFilesAdded(e.target.files, 'document');
          e.target.value = '';
        }}
      />

      {/* Dedicated Google Keep-Inspired Mobile Experience (< md) */}
      <div className="md:hidden flex-1 min-h-0 flex flex-col">
        <MobileMessySpace
          workspaceMode={workspaceMode}
          spaces={spaces}
          activeSpace={activeSpace}
          effectiveSpaceId={effectiveSpaceId}
          items={items}
          highlightedItemId={highlightedItemId}
          canUndo={canUndo}
          canRedo={canRedo}
          undoRedoNotice={undoRedoNotice}
          onUndo={onUndo}
          onRedo={onRedo}
          onBreakCoalesce={onBreakCoalesce}
          onSelectSpace={(id) => {
            setSelectedIds([]);
            onSelectSpace(id);
          }}
          onCreateSpace={onCreateSpace}
          onRenameSpace={onRenameSpace}
          onDeleteSpace={(id) => {
            setSelectedIds([]);
            onDeleteSpace(id);
          }}
          onCreateType={triggerCreateType}
          onUpdateItem={onUpdateItem}
          onDeleteItem={(id) => {
            onDeleteItems([id]);
            setSelectedIds((prev) => prev.filter((x) => x !== id));
          }}
          onMoveToSpace={handleMoveToSpace}
        />

        {/* Mobile URL Creation Bottom Sheet */}
        {urlBarOpen && effectiveSpaceId && (
          <div
            className="fixed inset-0 z-50 bg-black/45 flex flex-col justify-end"
            onClick={() => setUrlBarOpen(false)}
          >
            <form
              onSubmit={handleSubmitUrl}
              onClick={(e) => e.stopPropagation()}
              className="w-full rounded-t-3xl bg-[#FAF9F5] dark:bg-[#1E201D] border-t border-[#1E1F1C]/10 dark:border-white/12 px-5 pt-2.5 pb-7 space-y-3"
            >
              <div className="mx-auto w-10 h-1 rounded-full bg-[#1E1F1C]/20 dark:bg-white/25" />
              <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {s.btnUrl}
              </h3>
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={s.urlPlaceholder}
                aria-label={s.urlAria}
                autoFocus
                className="w-full min-h-[46px] px-3.5 text-sm rounded-xl bg-white dark:bg-[#161715] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
              />
              <input
                type="text"
                value={urlTitle}
                onChange={(e) => setUrlTitle(e.target.value)}
                placeholder={s.urlTitlePlaceholder}
                aria-label={s.urlTitleAria}
                className="w-full min-h-[46px] px-3.5 text-sm rounded-xl bg-white dark:bg-[#161715] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 min-h-[48px] rounded-xl bg-[#2F5E4E] text-white text-sm font-semibold cursor-pointer"
                >
                  {s.addToCanvas}
                </button>
                <button
                  type="button"
                  onClick={() => setUrlBarOpen(false)}
                  className="min-h-[48px] px-4 rounded-xl bg-white dark:bg-[#252723] border border-[#1E1F1C]/12 dark:border-white/12 text-sm text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                >
                  {s.cancel}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Desktop Spatial Canvas Experience (md+) */}
      <div className="hidden md:flex flex-col flex-1 min-h-0 min-w-0">
        {/* Top Workspace Action Bar + Multi-Space Selector */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-3 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-[15px] font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] whitespace-nowrap">
              {s.title}
            </h2>

            {/* Space Dropdown & Inline Controls */}
            <div className="flex flex-wrap items-center gap-1.5">
              {renamingSpace && activeSpace ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={renameSpaceDraft}
                    onChange={(e) => setRenameSpaceDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCommitRenameSpace();
                      if (e.key === 'Escape') setRenamingSpace(false);
                    }}
                    aria-label={s.renameSpace}
                    autoFocus
                    className="px-2.5 py-1 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4] w-40 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCommitRenameSpace}
                    aria-label={s.saveChanges}
                    className="p-1.5 rounded-md bg-[#2F5E4E] text-white cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenamingSpace(false)}
                    aria-label={s.cancel}
                    className="p-1.5 rounded-md text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  {spaces.length > 0 && (
                    <select
                      aria-label={s.spaceSelectAria}
                      value={effectiveSpaceId}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__new_space__') {
                          setCreateSpaceOpen(true);
                          return;
                        }
                        setSelectedIds([]);
                        setConfirmDeleteSpace(false);
                        onSelectSpace(val);
                      }}
                      className="max-w-[200px] px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer focus:outline-none focus:border-[#2F5E4E]"
                    >
                      {spaces.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          {sp.title || s.spaceUntitledFallback}
                        </option>
                      ))}
                      <option value="__new_space__">+ {s.newSpaceOption}</option>
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setCreateSpaceOpen((prev) => !prev);
                      setConfirmDeleteSpace(false);
                    }}
                    title={s.createSpaceTitle}
                    className={`flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      createSpaceOpen
                        ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                        : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{s.newSpaceOption}</span>
                  </button>

                  {activeSpace && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setRenameSpaceDraft(activeSpace.title);
                          setRenamingSpace(true);
                          setConfirmDeleteSpace(false);
                        }}
                        title={s.renameSpace}
                        aria-label={s.renameSpace}
                        className="p-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#5D5B55] dark:text-[#B8B4AB] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSpace((prev) => !prev)}
                        title={s.deleteSpace}
                        aria-label={s.deleteSpace}
                        className="p-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#5D5B55] dark:text-[#B8B4AB] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <span className="hidden lg:inline text-[11px] text-[#75726B] dark:text-[#9D9A93] font-tabular">
                        {s.spaceCountBadge(items.length)}
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Undo/Redo + Creation + Zoom Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Undo / Redo */}
            <div className="flex items-center rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 overflow-hidden">
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                title={`${s.undo} (Ctrl/⌘+Z)`}
                aria-label={s.undo}
                className="p-1.5 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-30 disabled:cursor-default cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                title={`${s.redo} (Ctrl+Y / ⌘+Shift+Z)`}
                aria-label={s.redo}
                className="p-1.5 border-l border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-30 disabled:cursor-default cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="h-4 w-px bg-[#1E1F1C]/12 dark:bg-white/15 mx-0.5 hidden lg:block" />

            <button
              type="button"
              disabled={!effectiveSpaceId}
              onClick={() => triggerCreateType('note')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
            >
              <StickyNote className="w-3.5 h-3.5 text-[#8C6D3F]" />
              <span>{s.btnNote}</span>
            </button>
            <button
              type="button"
              disabled={!effectiveSpaceId}
              onClick={() => triggerCreateType('long_note')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
              <span>{s.btnLongNote}</span>
            </button>
            <button
              type="button"
              disabled={!effectiveSpaceId}
              onClick={() => triggerCreateType('image')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#4C6473] dark:text-[#7DA4B8]" />
              <span>{s.btnImage}</span>
            </button>
            <button
              type="button"
              disabled={!effectiveSpaceId}
              onClick={() => triggerCreateType('document')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#6B5B53] dark:text-[#A8948A]" />
              <span>{s.btnDocument}</span>
            </button>
            <button
              type="button"
              disabled={!effectiveSpaceId}
              onClick={() => setUrlBarOpen((prev) => !prev)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer ${
                urlBarOpen
                  ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                  : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{s.btnUrl}</span>
            </button>

            <div className="h-4 w-px bg-[#1E1F1C]/12 dark:bg-white/15 mx-0.5 hidden lg:block" />

            {/* Zoom Controls */}
            <div className="flex items-center rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 overflow-hidden">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
                title={s.zoomOut}
                aria-label={s.zoomOut}
                className="p-1.5 text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-[11px] font-tabular text-[#4F4D47] dark:text-[#C2BEB5] min-w-[44px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
                title={s.zoomIn}
                aria-label={s.zoomIn}
                className="p-1.5 text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  viewportRef.current?.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
                }}
                title={s.resetView}
                aria-label={s.resetView}
                className="p-1.5 border-l border-[#1E1F1C]/10 dark:border-white/12 text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </header>

        {/* Inline Create Space Bar */}
        {createSpaceOpen && (
          <form
            onSubmit={handleSubmitNewSpace}
            className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-2.5 bg-[#EBF2EF] dark:bg-[#22352E] border-b border-[#2F5E4E]/20 shrink-0"
          >
            <FolderOpen className="w-4 h-4 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
            <input
              type="text"
              value={newSpaceTitle}
              onChange={(e) => setNewSpaceTitle(e.target.value)}
              placeholder={s.spaceNamePlaceholder}
              aria-label={s.createSpaceTitle}
              autoFocus
              className="flex-1 min-w-[180px] px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
            >
              {s.createSpaceBtn}
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateSpaceOpen(false);
                setNewSpaceTitle('');
              }}
              className="px-2.5 py-1.5 text-xs text-[#5D5B55] dark:text-[#B8B4AB] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
            >
              {s.cancel}
            </button>
          </form>
        )}

        {/* Inline Delete Space Confirmation Bar */}
        {confirmDeleteSpace && activeSpace && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 bg-red-50 dark:bg-red-950/35 border-b border-red-200 dark:border-red-900/50 text-xs shrink-0">
            <span className="text-red-900 dark:text-red-200 font-medium">
              {s.confirmDeleteSpacePrompt(
                activeSpace.title || s.spaceUntitledFallback,
                items.length
              )}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onDeleteSpace(activeSpace.id);
                  setConfirmDeleteSpace(false);
                  setSelectedIds([]);
                }}
                className="px-3 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white font-medium cursor-pointer"
              >
                {s.confirmDelete}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteSpace(false)}
                className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {s.cancel}
              </button>
            </div>
          </div>
        )}

        {/* Inline URL Creation Bar */}
        {urlBarOpen && effectiveSpaceId && (
          <form
            onSubmit={handleSubmitUrl}
            className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-2.5 bg-[#EFECE5] dark:bg-[#232421] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0"
          >
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={s.urlPlaceholder}
              aria-label={s.urlAria}
              autoFocus
              className="w-full min-w-0 sm:flex-1 sm:min-w-[180px] px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
            />
            <input
              type="text"
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
              placeholder={s.urlTitlePlaceholder}
              aria-label={s.urlTitleAria}
              className="w-full sm:w-48 px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer"
            >
              {s.addToCanvas}
            </button>
            <button
              type="button"
              onClick={() => setUrlBarOpen(false)}
              aria-label={s.cancelAddUrlAria}
              className="p-1.5 text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* Multi-select Contextual Bar */}
        {selectedItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2 bg-[#EBF2EF] dark:bg-[#22352E] border-b border-[#2F5E4E]/20 text-xs shrink-0">
            <span className="text-[#1E1F1C] dark:text-[#ECEAE4] font-medium font-tabular">
              {s.selectedCountBanner(selectedItems.length)}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {workspaceMode === 'ai' && onSendItemsToChat && (
                <button
                  type="button"
                  onClick={() => onSendItemsToChat(selectedItems)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#2F5E4E] text-white hover:bg-[#264D40] transition-colors cursor-pointer"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  <span>{s.sendSelectedToChat}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onDeleteItems(selectedIds);
                  setSelectedIds([]);
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-[#1C1D1B] border border-red-700/25 dark:border-red-500/40 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{s.deleteSelected}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2 py-1 text-[#5D5B55] dark:text-[#C2BEB5] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                {s.clearSelection}
              </button>
            </div>
          </div>
        )}

        {/* Zero-Spaces Clean Empty State */}
        {!activeSpace ? (
          <div className="flex-1 min-h-0 flex items-center justify-center p-6 canvas-dot-grid">
            <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-sm p-6 space-y-4">
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {s.noSpacesTitle}
                </h3>
                <p className="text-xs sm:text-sm text-[#5C5A54] dark:text-[#B0ACA2] leading-relaxed">
                  {s.noSpacesDesc}
                </p>
              </div>
              <form onSubmit={handleSubmitNewSpace} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newSpaceTitle}
                  onChange={(e) => setNewSpaceTitle(e.target.value)}
                  placeholder={s.spaceNamePlaceholder}
                  aria-label={s.createFirstSpaceBtn}
                  className="flex-1 min-w-[160px] px-3 py-2 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{s.createFirstSpaceBtn}</span>
                </button>
              </form>
            </div>
          </div>
        ) : (
          /* Freeform Spatial Canvas Viewport */
          <div
            ref={viewportRef}
            onPointerDown={handleCanvasPointerDown}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOverFiles(true);
            }}
            onDragLeave={() => setIsDragOverFiles(false)}
            onDrop={(e) => void handleDropOnCanvas(e)}
            className="relative flex-1 min-h-0 overflow-auto canvas-dot-grid"
          >
            {isDragOverFiles && (
              <div className="sticky inset-0 z-50 pointer-events-none flex items-center justify-center bg-[#2F5E4E]/15 border-2 border-dashed border-[#2F5E4E] m-4 rounded-xl h-[calc(100%-2rem)]">
                <div className="bg-white/95 dark:bg-[#232421] px-5 py-3 rounded-lg shadow-sm border border-[#2F5E4E]/25 text-sm font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {s.dropHint}
                </div>
              </div>
            )}

            <div
              style={{
                width: `${2400 * zoom}px`,
                height: `${1800 * zoom}px`,
              }}
              className="relative"
            >
              <div
                style={{
                  width: '2400px',
                  height: '1800px',
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
                className="relative"
              >
                {items.length === 0 && (
                  <div className="absolute left-6 sm:left-12 top-6 sm:top-12 max-w-md rounded-xl bg-white dark:bg-[#2E302C] border border-[#C8C4B8] dark:border-[#555850] shadow-[0_2px_8px_rgba(30,31,28,0.08)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.48)] p-6">
                    <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#F0EEE8]">
                      {s.emptyTitle}
                    </h3>
                    <p className="text-sm text-[#5C5A54] dark:text-[#B0ACA2] leading-relaxed mt-2">
                      {s.emptyDesc}
                    </p>
                  </div>
                )}

                {items.map((item) => (
                  <CanvasItemCard
                    key={item.id}
                    item={item}
                    zoom={zoom}
                    workspaceMode={workspaceMode}
                    isSelected={selectedIds.includes(item.id)}
                    isHighlighted={highlightedItemId === item.id}
                    onSelect={handleSelectItem}
                    onBringToFront={handleBringToFront}
                    onBeginInteraction={onBeginItemInteraction}
                    onEndInteraction={onEndItemInteraction}
                    onUpdate={onUpdateItem}
                    onDelete={(id) => {
                      onDeleteItems([id]);
                      setSelectedIds((prev) => prev.filter((x) => x !== id));
                    }}
                  />
                ))}

                {marquee && (
                  <div
                    style={{
                      left: `${Math.min(marquee.startX, marquee.currentX)}px`,
                      top: `${Math.min(marquee.startY, marquee.currentY)}px`,
                      width: `${Math.abs(marquee.currentX - marquee.startX)}px`,
                      height: `${Math.abs(marquee.currentY - marquee.startY)}px`,
                    }}
                    className="absolute pointer-events-none border border-[#2F5E4E] bg-[#2F5E4E]/10 rounded-xs z-[999]"
                  />
                )}
              </div>
            </div>

            {/* Desktop Transient Undo/Redo Toast */}
            {undoRedoNotice && (
              <div
                role="status"
                className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#1E1F1C] dark:bg-[#ECEAE4] text-white dark:text-[#1E1F1C] text-xs font-medium shadow-lg pointer-events-none"
              >
                {undoRedoNotice}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
