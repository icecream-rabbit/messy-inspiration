import React, { useRef, useState } from 'react';
import {
  FileText,
  Image as ImageIcon,
  Link2,
  MessageSquarePlus,
  Minus,
  Plus,
  RotateCcw,
  StickyNote,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CanvasItem, CanvasItemType } from '../../types/models';
import { normalizeUrl } from '../../utils/formatters';
import { CanvasItemCard } from './CanvasItemCard';

interface MessySpaceProps {
  items: CanvasItem[];
  highlightedItemId: string | null;
  onCreateItem: (item: CanvasItem) => void;
  onUpdateItem: (item: CanvasItem) => void;
  onDeleteItems: (ids: string[]) => void;
  onSendItemsToChat: (items: CanvasItem[]) => void;
}

interface MarqueeBox {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export const MessySpace: React.FC<MessySpaceProps> = ({
  items,
  highlightedItemId,
  onCreateItem,
  onUpdateItem,
  onDeleteItems,
  onSendItemsToChat,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [zoom, setZoom] = useState<number>(1);
  const [isDragOverFiles, setIsDragOverFiles] = useState(false);
  const [urlBarOpen, setUrlBarOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [urlTitle, setUrlTitle] = useState('');
  const [marquee, setMarquee] = useState<MarqueeBox | null>(null);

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
    const centerX = (vp.scrollLeft + vp.clientWidth * 0.28) / zoom;
    const centerY = (vp.scrollTop + vp.clientHeight * 0.22) / zoom;
    return {
      x: Math.max(24, Math.round(centerX + offsetStep * 28)),
      y: Math.max(24, Math.round(centerY + offsetStep * 28)),
    };
  };

  const handleAddNote = (type: 'note' | 'long_note') => {
    const pos = getViewportDropCoordinates(items.length % 5);
    const now = Date.now();
    const newItem: CanvasItem = {
      id: `canvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      title: type === 'long_note' ? '未命名的長篇筆記' : '隨手便條',
      content: '',
      tone: type === 'long_note' ? 'paper' : 'sand',
      x: pos.x,
      y: pos.y,
      width: type === 'long_note' ? 320 : 250,
      height: type === 'long_note' ? 280 : 185,
      zIndex: getNextZIndex(),
      createdAt: now,
      updatedAt: now,
    };
    onCreateItem(newItem);
    setSelectedIds([newItem.id]);
  };

  const handleFilesAdded = async (
    fileList: FileList | null,
    forcedType?: 'image' | 'document',
    dropPos?: { x: number; y: number }
  ) => {
    if (!fileList || fileList.length === 0) return;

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
        type: isImage ? 'image' : 'document',
        title: file.name,
        content: isImage ? '' : '已儲存於本機瀏覽器資料庫',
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
      };
      onCreateItem(newItem);
      setSelectedIds([newItem.id]);
    }
  };

  const handleSubmitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeUrl(urlInput);
    if (!cleaned) return;
    const pos = getViewportDropCoordinates(items.length % 4);
    const now = Date.now();
    const newItem: CanvasItem = {
      id: `canvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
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
      onUpdateItem({ ...target, zIndex: maxZ + 1 });
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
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
        type: isLink ? 'url' : 'note',
        title: isLink ? '拖入的網址靈感' : '拖入的文字片段',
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

      {/* Top Workspace Action Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-[15px] font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] whitespace-nowrap">
            Messy Space
          </h2>
          <span className="text-xs text-[#75726B] dark:text-[#9D9A93] hidden sm:inline truncate">
            自由擺放零散靈感 · 雙擊文字即可修改 · 可拖曳圖片或文件至此處
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => triggerCreateType('note')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
          >
            <StickyNote className="w-3.5 h-3.5 text-[#8C6D3F]" />
            <span>便條</span>
          </button>
          <button
            type="button"
            onClick={() => triggerCreateType('long_note')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
            <span>長篇筆記</span>
          </button>
          <button
            type="button"
            onClick={() => triggerCreateType('image')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#4C6473] dark:text-[#7DA4B8]" />
            <span>上傳圖片</span>
          </button>
          <button
            type="button"
            onClick={() => triggerCreateType('document')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#6B5B53] dark:text-[#A8948A]" />
            <span>上傳文件</span>
          </button>
          <button
            type="button"
            onClick={() => setUrlBarOpen((prev) => !prev)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
              urlBarOpen
                ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>加入網址</span>
          </button>

          <div className="h-4 w-px bg-[#1E1F1C]/12 dark:bg-white/15 mx-1 hidden md:block" />

          {/* Zoom Controls */}
          <div className="flex items-center rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
              title="縮小畫布"
              aria-label="縮小畫布"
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
              title="放大畫布"
              aria-label="放大畫布"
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
              title="重設縮放與視角"
              aria-label="重設縮放與視角"
              className="p-1.5 border-l border-[#1E1F1C]/10 dark:border-white/12 text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Inline URL Creation Bar */}
      {urlBarOpen && (
        <form
          onSubmit={handleSubmitUrl}
          className="flex flex-wrap items-center gap-2 px-5 py-2.5 bg-[#EFECE5] dark:bg-[#232421] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0"
        >
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="貼上參考網址，例如 https://..."
            aria-label="參考網址"
            autoFocus
            className="flex-1 min-w-[220px] px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />
          <input
            type="text"
            value={urlTitle}
            onChange={(e) => setUrlTitle(e.target.value)}
            placeholder="簡短標題（選填）"
            aria-label="網址標題"
            className="w-48 px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer"
          >
            放到畫布上
          </button>
          <button
            type="button"
            onClick={() => setUrlBarOpen(false)}
            aria-label="取消加入網址"
            className="p-1.5 text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </form>
      )}

      {/* Multi-select Contextual Bar */}
      {selectedItems.length > 0 && (
        <div className="flex items-center justify-between gap-3 px-5 py-2 bg-[#EBF2EF] dark:bg-[#22352E] border-b border-[#2F5E4E]/20 text-xs shrink-0">
          <span className="text-[#1E1F1C] dark:text-[#ECEAE4] font-medium font-tabular">
            已選取 {selectedItems.length} 個素材（按住 Shift 點擊或框選空白處可多選）
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSendItemsToChat(selectedItems)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#2F5E4E] text-white hover:bg-[#264D40] transition-colors cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>帶入與夥伴聊天</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteItems(selectedIds);
                setSelectedIds([]);
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-[#1C1D1B] border border-red-700/25 dark:border-red-500/40 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>刪除已選</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2 py-1 text-[#5D5B55] dark:text-[#C2BEB5] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
            >
              取消選取
            </button>
          </div>
        </div>
      )}

      {/* Freeform Spatial Canvas Viewport */}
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
              放開滑鼠即可將圖片、文件或文字加入 Messy Space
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
              <div className="absolute left-12 top-12 max-w-md rounded-xl bg-white/85 dark:bg-[#232421]/95 border border-[#1E1F1C]/10 dark:border-white/10 p-6">
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  這是一塊不需要先整理好的自由畫布
                </h3>
                <p className="text-sm text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed mt-2">
                  你可以先丟下一句話、一張截圖、一份舊文件或一段旋律聯想。點擊上方按鈕，或直接把檔案拖進來即可開始。
                </p>
              </div>
            )}

            {items.map((item) => (
              <CanvasItemCard
                key={item.id}
                item={item}
                zoom={zoom}
                isSelected={selectedIds.includes(item.id)}
                isHighlighted={highlightedItemId === item.id}
                onSelect={handleSelectItem}
                onBringToFront={handleBringToFront}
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
      </div>
    </div>
  );
};
