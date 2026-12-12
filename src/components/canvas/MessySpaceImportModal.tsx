import React, { useMemo, useState } from 'react';
import { Copy, Link2, Search, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { CanvasItem, MessySpaceDoc } from '../../types/models';

interface MessySpaceImportModalProps {
  messyItems: CanvasItem[];
  messySpaces?: MessySpaceDoc[];
  onInsert: (items: CanvasItem[], mode: 'linked' | 'copy') => void;
  onClose: () => void;
}

export const MessySpaceImportModal: React.FC<MessySpaceImportModalProps> = ({
  messyItems,
  messySpaces = [],
  onInsert,
  onClose,
}) => {
  const { t } = useI18n();
  const c = t.creativeCanvas;

  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'linked' | 'copy'>('linked');

  const spaceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const sp of messySpaces) {
      map.set(sp.id, sp.title || t.space.spaceUntitledFallback);
    }
    return map;
  }, [messySpaces, t.space.spaceUntitledFallback]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return messyItems;
    return messyItems.filter((it) => {
      const spaceLabel = it.spaceId ? (spaceNameMap.get(it.spaceId) ?? '') : '';
      return `${it.title} ${it.content} ${it.textPreview ?? ''} ${it.fileName ?? ''} ${spaceLabel}`
        .toLowerCase()
        .includes(q);
    });
  }, [messyItems, query, spaceNameMap]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirm = () => {
    const chosen = messyItems.filter((it) => selectedIds.includes(it.id));
    if (chosen.length === 0) return;
    onInsert(chosen, mode);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cc-messy-import-title"
    >
      <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3
              id="cc-messy-import-title"
              className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              {c.messyImportTitle}
            </h3>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
              {c.messyImportDesc}
            </p>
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

        {/* Linked vs Copy Mode */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setMode('linked')}
            className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
              mode === 'linked'
                ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] ring-1 ring-[#2F5E4E]'
                : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              <Link2 className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
              <span>{c.messyModeLinked}</span>
            </div>
            <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-1 leading-snug">
              {c.messyModeLinkedDesc}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMode('copy')}
            className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
              mode === 'copy'
                ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] ring-1 ring-[#2F5E4E]'
                : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              <Copy className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
              <span>{c.messyModeCopy}</span>
            </div>
            <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-1 leading-snug">
              {c.messyModeCopyDesc}
            </p>
          </button>
        </div>

        {/* Search */}
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={c.messySearchPlaceholder}
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />
        </div>

        {/* Messy Space Cards List */}
        <div className="flex-1 min-h-[160px] overflow-y-auto space-y-1.5 pr-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center">
              {c.noMessyItems}
            </p>
          ) : (
            filtered.map((item) => {
              const checked = selectedIds.includes(item.id);
              const spaceName = item.spaceId ? spaceNameMap.get(item.spaceId) : undefined;
              return (
                <label
                  key={item.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                    checked
                      ? 'bg-[#EBF2EF]/70 dark:bg-[#22352E]/60 border-[#2F5E4E]'
                      : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/8 dark:border-white/10 hover:border-[#1E1F1C]/20'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleId(item.id)}
                    className="mt-0.5 accent-[#2F5E4E]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                        {item.title || item.fileName || t.app.unnamedItem}
                      </span>
                      <span className="text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93] shrink-0">
                        {spaceName ? `${spaceName} · ` : ''}
                        {t.space.cardTypes[item.type]}
                      </span>
                    </div>
                    {(item.content || item.textPreview || item.url) && (
                      <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] truncate mt-0.5">
                        {item.content || item.textPreview || item.url}
                      </p>
                    )}
                  </div>
                </label>
              );
            })
          )}
        </div>

        <div className="flex justify-end gap-2 pt-1 border-t border-[#1E1F1C]/8 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
          >
            {c.cancel}
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={handleConfirm}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white disabled:opacity-45 cursor-pointer"
          >
            {c.insertSelectedBtn(selectedIds.length)}
          </button>
        </div>
      </div>
    </div>
  );
};
