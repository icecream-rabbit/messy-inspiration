import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Download,
  Edit3,
  Link2,
  Pin,
  PinOff,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  CanvasItem,
  CreativeCanvasDoc,
  CreativeJournalEntry,
  CreativeVersionSnapshot,
  JournalCategory,
  SourceReferenceRecord,
} from '../../types/models';
import { formatRelativeOrDate, getIntlLocale } from '../../utils/formatters';

interface CreativeProcessJournalViewProps {
  entries: CreativeJournalEntry[];
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  creativeVersions: CreativeVersionSnapshot[];
  sourceReferences: SourceReferenceRecord[];
  highlightedEntryId?: string | null;
  onSaveEntry: (entry: CreativeJournalEntry) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onJumpToMessyItem: (itemId: string) => void;
  onJumpToCreativeCanvas: (canvasId: string) => void;
  onJumpToVersion: (snapshotId: string) => void;
  onJumpToReference: (refId: string) => void;
}

function toDatetimeLocalValue(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function createEmptyEntry(): CreativeJournalEntry {
  const now = Date.now();
  return {
    id: `journal_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title: '',
    entryTimestamp: now,
    createdAt: now,
    updatedAt: now,
    category: undefined,
    tags: [],
    body: '',
    isPinned: false,
    linkedMessyItemIds: [],
    linkedCanvasIds: [],
    linkedVersionIds: [],
    linkedReferenceIds: [],
  };
}

export const CreativeProcessJournalView: React.FC<
  CreativeProcessJournalViewProps
> = ({
  entries,
  canvasItems,
  creativeCanvases,
  creativeVersions,
  sourceReferences,
  highlightedEntryId,
  onSaveEntry,
  onDeleteEntry,
  onJumpToMessyItem,
  onJumpToCreativeCanvas,
  onJumpToVersion,
  onJumpToReference,
}) => {
  const { language, t } = useI18n();
  const j = t.journal;

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | JournalCategory>(
    'all'
  );
  const [tagFilter, setTagFilter] = useState('all');
  const [pinnedOnly, setPinnedOnly] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(
    () => entries[0]?.id ?? null
  );
  const [editingEntry, setEditingEntry] = useState<CreativeJournalEntry | null>(
    null
  );
  const [tagDraft, setTagDraft] = useState('');
  const [pendingDelete, setPendingDelete] =
    useState<CreativeJournalEntry | null>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (highlightedEntryId) {
      setSelectedId(highlightedEntryId);
      setEditingEntry(null);
    }
  }, [highlightedEntryId]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    entries.forEach((e) => e.tags.forEach((tg) => tg.trim() && set.add(tg.trim())));
    return Array.from(set).sort();
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...entries]
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.entryTimestamp - a.entryTimestamp;
      })
      .filter((entry) => {
        if (pinnedOnly && !entry.isPinned) return false;
        if (categoryFilter !== 'all' && entry.category !== categoryFilter) {
          return false;
        }
        if (tagFilter !== 'all' && !entry.tags.includes(tagFilter)) return false;
        if (!q) return true;
        return (
          entry.title.toLowerCase().includes(q) ||
          entry.body.toLowerCase().includes(q) ||
          entry.tags.some((tg) => tg.toLowerCase().includes(q))
        );
      });
  }, [entries, searchQuery, categoryFilter, tagFilter, pinnedOnly]);

  const selectedEntry = useMemo(
    () => entries.find((e) => e.id === selectedId) ?? null,
    [entries, selectedId]
  );

  const handleInsertPrompt = (promptText: string) => {
    if (!editingEntry) return;
    const insertion = `## ${promptText}\n`;
    const textarea = bodyTextareaRef.current;
    if (!textarea) {
      const prefix = editingEntry.body.trim() ? `${editingEntry.body.trimEnd()}\n\n` : '';
      setEditingEntry({
        ...editingEntry,
        body: `${prefix}${insertion}`,
      });
      return;
    }
    const start = textarea.selectionStart ?? editingEntry.body.length;
    const end = textarea.selectionEnd ?? start;
    const before = editingEntry.body.slice(0, start);
    const after = editingEntry.body.slice(end);
    const spacer = before.length > 0 && !before.endsWith('\n') ? '\n\n' : '';
    const nextBody = `${before}${spacer}${insertion}${after}`;
    setEditingEntry({ ...editingEntry, body: nextBody });
    window.requestAnimationFrame(() => {
      textarea.focus();
      const cursor = before.length + spacer.length + insertion.length;
      textarea.setSelectionRange(cursor, cursor);
    });
  };

  const handleExport = (fmt: 'json' | 'md' | 'txt') => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const sorted = [...entries].sort((a, b) => b.entryTimestamp - a.entryTimestamp);
    let content = '';
    let mime = 'text/plain;charset=utf-8';
    const locale = getIntlLocale(language);

    if (fmt === 'json') {
      content = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          appName: 'Messy Inspiration',
          journalEntries: sorted,
        },
        null,
        2
      );
      mime = 'application/json;charset=utf-8';
    } else if (fmt === 'md') {
      content = sorted
        .map((e) => {
          const lines: string[] = [
            `# ${e.title || new Date(e.entryTimestamp).toLocaleString(locale)}`,
            `*Date:* ${new Date(e.entryTimestamp).toLocaleString(locale)}${
              e.category ? ` · *Category:* ${j.categories[e.category]}` : ''
            }`,
          ];
          if (e.tags.length > 0) lines.push(`*Tags:* ${e.tags.join(', ')}`);
          lines.push('', e.body);
          return lines.join('\n');
        })
        .join('\n\n---\n\n');
      mime = 'text/markdown;charset=utf-8';
    } else {
      content = sorted
        .map((e) => {
          const lines: string[] = [
            `${e.title || new Date(e.entryTimestamp).toLocaleString(locale)}`,
            `${new Date(e.entryTimestamp).toLocaleString(locale)}${
              e.category ? ` | ${j.categories[e.category]}` : ''
            }`,
            '----------------------------------------',
            e.body,
          ];
          return lines.join('\n');
        })
        .join('\n\n========================================\n\n');
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `creative-process-journal-${dateStamp}.${fmt}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const renderAssociationBadges = (entry: CreativeJournalEntry, interactive: boolean) => {
    const messy = canvasItems.filter((c) => entry.linkedMessyItemIds.includes(c.id));
    const canvases = creativeCanvases.filter((cc) =>
      entry.linkedCanvasIds.includes(cc.id)
    );
    const versions = creativeVersions.filter((v) =>
      entry.linkedVersionIds.includes(v.id)
    );
    const refs = sourceReferences.filter((r) =>
      entry.linkedReferenceIds.includes(r.id)
    );

    if (
      messy.length === 0 &&
      canvases.length === 0 &&
      versions.length === 0 &&
      refs.length === 0
    ) {
      return null;
    }

    return (
      <div className="flex flex-wrap gap-1.5">
        {messy.map((m) =>
          interactive ? (
            <button
              key={m.id}
              type="button"
              onClick={() => onJumpToMessyItem(m.id)}
              className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[11px] text-[#2F5E4E] dark:text-[#88C7B0] hover:underline cursor-pointer"
            >
              {m.title || m.fileName || m.id}
            </button>
          ) : (
            <span
              key={m.id}
              className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[10.5px]"
            >
              {m.title || m.fileName || m.id}
            </span>
          )
        )}
        {canvases.map((cc) =>
          interactive ? (
            <button
              key={cc.id}
              type="button"
              onClick={() => onJumpToCreativeCanvas(cc.id)}
              className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[11px] text-[#4C6473] dark:text-[#8EB6CC] hover:underline cursor-pointer"
            >
              {cc.title}
            </button>
          ) : (
            <span
              key={cc.id}
              className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[10.5px]"
            >
              {cc.title}
            </span>
          )
        )}
        {versions.map((vItem) =>
          interactive ? (
            <button
              key={vItem.id}
              type="button"
              onClick={() => onJumpToVersion(vItem.id)}
              className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[11px] text-[#8C6D3F] dark:text-[#D5B57B] hover:underline cursor-pointer"
            >
              {vItem.title}
            </button>
          ) : (
            <span
              key={vItem.id}
              className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[10.5px]"
            >
              {vItem.title}
            </span>
          )
        )}
        {refs.map((ref) =>
          interactive ? (
            <button
              key={ref.id}
              type="button"
              onClick={() => onJumpToReference(ref.id)}
              className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[11px] text-[#6E5A7A] dark:text-[#B99EC9] hover:underline cursor-pointer"
            >
              {ref.title || ref.sourceUrl || ref.id}
            </button>
          ) : (
            <span
              key={ref.id}
              className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[10.5px]"
            >
              {ref.title || ref.sourceUrl || ref.id}
            </span>
          )
        )}
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col bg-[#F6F5F0] dark:bg-[#161715] overflow-hidden">
      {/* Header */}
      <header className="px-4 sm:px-6 py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
              <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {j.title}
              </h2>
            </div>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1">
              {j.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
            <button
              type="button"
              disabled={entries.length === 0}
              onClick={() => handleExport('md')}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{j.exportMdBtn}</span>
            </button>
            <button
              type="button"
              disabled={entries.length === 0}
              onClick={() => handleExport('txt')}
              className="px-2.5 py-1.5 rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] disabled:opacity-40 cursor-pointer"
            >
              {j.exportTxtBtn}
            </button>
            <button
              type="button"
              disabled={entries.length === 0}
              onClick={() => handleExport('json')}
              className="px-2.5 py-1.5 rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] disabled:opacity-40 cursor-pointer"
            >
              {j.exportJsonBtn}
            </button>
            <button
              type="button"
              onClick={() => {
                setTagDraft('');
                setEditingEntry(createEmptyEntry());
              }}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{j.newEntryBtn}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="px-4 sm:px-6 py-2.5 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 flex flex-wrap items-center gap-2 text-xs shrink-0">
        <div className="relative flex-1 min-w-[190px]">
          <Search className="w-3.5 h-3.5 text-[#7A7770] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={j.searchPlaceholder}
            className="w-full pl-8 pr-3 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) =>
            setCategoryFilter(e.target.value as 'all' | JournalCategory)
          }
          className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
        >
          <option value="all">{j.filterCategoryAll}</option>
          {(Object.keys(j.categories) as JournalCategory[]).map((cat) => (
            <option key={cat} value={cat}>
              {j.categories[cat]}
            </option>
          ))}
        </select>

        {allTags.length > 0 && (
          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <option value="all">{j.filterTagAll}</option>
            {allTags.map((tg) => (
              <option key={tg} value={tg}>
                #{tg}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => setPinnedOnly((p) => !p)}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md border cursor-pointer ${
            pinnedOnly
              ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
              : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]'
          }`}
        >
          <Pin className="w-3 h-3" />
          <span>{j.pinnedOnlyToggle}</span>
        </button>

        {(searchQuery || categoryFilter !== 'all' || tagFilter !== 'all' || pinnedOnly) && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setCategoryFilter('all');
              setTagFilter('all');
              setPinnedOnly(false);
            }}
            className="text-[11px] text-[#2F5E4E] dark:text-[#88C7B0] hover:underline cursor-pointer"
          >
            {j.clearFilters}
          </button>
        )}

        <span className="ml-auto text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
          {j.countLabel(filteredEntries.length, entries.length)}
        </span>
      </div>

      {/* Main Split Body */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left List */}
        <aside className="w-full lg:w-[340px] xl:w-[380px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1C1D1B] overflow-y-auto p-3 sm:p-4 space-y-2.5 max-h-[38vh] lg:max-h-none">
          {entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#1E1F1C]/15 dark:border-white/15 p-5 text-center space-y-2">
              <BookOpen className="w-7 h-7 mx-auto text-[#7A7770]" />
              <div className="text-sm font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {j.emptyTitle}
              </div>
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
                {j.emptyDesc}
              </p>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center">
              {j.noMatches}
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const isSelected = selectedId === entry.id && !editingEntry;
              return (
                <div
                  key={entry.id}
                  onClick={() => {
                    setEditingEntry(null);
                    setSelectedId(entry.id);
                  }}
                  className={`rounded-xl border p-3.5 cursor-pointer transition-colors space-y-1.5 ${
                    isSelected
                      ? 'bg-[#EBF2EF]/75 dark:bg-[#22352E]/65 border-[#2F5E4E] dark:border-[#6BAF96]'
                      : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/10 dark:border-white/10 hover:border-[#2F5E4E]/45'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                        {entry.title ||
                          new Date(entry.entryTimestamp).toLocaleDateString(
                            getIntlLocale(language)
                          )}
                      </div>
                      <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                        {formatRelativeOrDate(entry.entryTimestamp, language)}
                        {entry.category
                          ? ` · ${j.categories[entry.category]}`
                          : ''}
                      </div>
                    </div>
                    {entry.isPinned && (
                      <span className="px-1.5 py-0.5 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[10px] font-medium text-[#2F5E4E] dark:text-[#88C7B0] shrink-0">
                        {j.pinnedBadge}
                      </span>
                    )}
                  </div>

                  {entry.body && (
                    <p className="text-xs text-[#4F4D47] dark:text-[#C2BEB5] line-clamp-2">
                      {entry.body}
                    </p>
                  )}

                  {entry.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {entry.tags.map((tg) => (
                        <span key={tg}>#{tg}</span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </aside>

        {/* Right Reader / Manual Editor */}
        <section className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6">
          {editingEntry ? (
            <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {entries.some((e) => e.id === editingEntry.id)
                    ? j.editorEditTitle
                    : j.editorCreateTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingEntry(null)}
                  className="p-1 text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {j.fieldTitle}
                  </label>
                  <input
                    type="text"
                    value={editingEntry.title}
                    onChange={(e) =>
                      setEditingEntry({ ...editingEntry, title: e.target.value })
                    }
                    placeholder={j.fieldTitlePlaceholder}
                    className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {j.fieldTimestamp}
                  </label>
                  <input
                    type="datetime-local"
                    value={toDatetimeLocalValue(editingEntry.entryTimestamp)}
                    onChange={(e) => {
                      const parsed = new Date(e.target.value).getTime();
                      if (!Number.isNaN(parsed)) {
                        setEditingEntry({
                          ...editingEntry,
                          entryTimestamp: parsed,
                        });
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {j.fieldCategory}
                  </label>
                  <select
                    value={editingEntry.category ?? ''}
                    onChange={(e) =>
                      setEditingEntry({
                        ...editingEntry,
                        category: e.target.value
                          ? (e.target.value as JournalCategory)
                          : undefined,
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  >
                    <option value="">{j.fieldCategoryNone}</option>
                    {(Object.keys(j.categories) as JournalCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {j.categories[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {j.fieldTags}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const clean = tagDraft.trim();
                          if (clean && !editingEntry.tags.includes(clean)) {
                            setEditingEntry({
                              ...editingEntry,
                              tags: [...editingEntry.tags, clean],
                            });
                            setTagDraft('');
                          }
                        }
                      }}
                      placeholder={j.fieldTagsPlaceholder}
                      className="flex-1 px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = tagDraft.trim();
                        if (clean && !editingEntry.tags.includes(clean)) {
                          setEditingEntry({
                            ...editingEntry,
                            tags: [...editingEntry.tags, clean],
                          });
                          setTagDraft('');
                        }
                      }}
                      className="px-2.5 py-1.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
                    >
                      {j.addTagBtn}
                    </button>
                  </div>
                </div>
              </div>

              {editingEntry.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {editingEntry.tags.map((tg) => (
                    <span
                      key={tg}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29]"
                    >
                      <Tag className="w-3 h-3" />
                      <span>{tg}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingEntry({
                            ...editingEntry,
                            tags: editingEntry.tags.filter((x) => x !== tg),
                          })
                        }
                        className="hover:text-red-600 cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Optional Manual Prompts */}
              <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-2">
                <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {j.promptsTitle}
                </div>
                <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                  {j.promptsDesc}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {j.promptsList.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleInsertPrompt(prompt)}
                      className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#2F5E4E] dark:text-[#88C7B0] hover:bg-[#EBF2EF] dark:hover:bg-[#22352E] cursor-pointer text-[11px]"
                    >
                      + {prompt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {j.fieldBody}
                </label>
                <textarea
                  ref={bodyTextareaRef}
                  rows={10}
                  value={editingEntry.body}
                  onChange={(e) =>
                    setEditingEntry({ ...editingEntry, body: e.target.value })
                  }
                  placeholder={j.fieldBodyPlaceholder}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[13px] leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
                />
              </div>

              {/* Associations with Messy Space, Creative Canvas, Versions & References */}
              <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  <Link2 className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
                  <span>{j.associationsTitle}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {j.assocMessyLabel}
                    </div>
                    {canvasItems.length === 0 ? (
                      <div className="text-[11px] text-[#8A8780]">{j.noItemsAvailable}</div>
                    ) : (
                      canvasItems.map((it) => (
                        <label key={it.id} className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editingEntry.linkedMessyItemIds.includes(it.id)}
                            onChange={(e) =>
                              setEditingEntry({
                                ...editingEntry,
                                linkedMessyItemIds: e.target.checked
                                  ? [...editingEntry.linkedMessyItemIds, it.id]
                                  : editingEntry.linkedMessyItemIds.filter(
                                      (x) => x !== it.id
                                    ),
                              })
                            }
                            className="accent-[#2F5E4E]"
                          />
                          <span className="truncate">
                            {it.title || it.fileName || it.id}
                          </span>
                        </label>
                      ))
                    )}
                  </div>

                  <div className="max-h-28 overflow-y-auto space-y-1">
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {j.assocCanvasLabel}
                    </div>
                    {creativeCanvases.length === 0 ? (
                      <div className="text-[11px] text-[#8A8780]">{j.noItemsAvailable}</div>
                    ) : (
                      creativeCanvases.map((cc) => (
                        <label key={cc.id} className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editingEntry.linkedCanvasIds.includes(cc.id)}
                            onChange={(e) =>
                              setEditingEntry({
                                ...editingEntry,
                                linkedCanvasIds: e.target.checked
                                  ? [...editingEntry.linkedCanvasIds, cc.id]
                                  : editingEntry.linkedCanvasIds.filter(
                                      (x) => x !== cc.id
                                    ),
                              })
                            }
                            className="accent-[#2F5E4E]"
                          />
                          <span className="truncate">{cc.title}</span>
                        </label>
                      ))
                    )}
                  </div>

                  <div className="max-h-28 overflow-y-auto space-y-1">
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {j.assocVersionLabel}
                    </div>
                    {creativeVersions.length === 0 ? (
                      <div className="text-[11px] text-[#8A8780]">{j.noItemsAvailable}</div>
                    ) : (
                      creativeVersions.map((ver) => (
                        <label key={ver.id} className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editingEntry.linkedVersionIds.includes(ver.id)}
                            onChange={(e) =>
                              setEditingEntry({
                                ...editingEntry,
                                linkedVersionIds: e.target.checked
                                  ? [...editingEntry.linkedVersionIds, ver.id]
                                  : editingEntry.linkedVersionIds.filter(
                                      (x) => x !== ver.id
                                    ),
                              })
                            }
                            className="accent-[#2F5E4E]"
                          />
                          <span className="truncate">{ver.title}</span>
                        </label>
                      ))
                    )}
                  </div>

                  <div className="max-h-28 overflow-y-auto space-y-1">
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {j.assocReferenceLabel}
                    </div>
                    {sourceReferences.length === 0 ? (
                      <div className="text-[11px] text-[#8A8780]">{j.noItemsAvailable}</div>
                    ) : (
                      sourceReferences.map((ref) => (
                        <label key={ref.id} className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editingEntry.linkedReferenceIds.includes(ref.id)}
                            onChange={(e) =>
                              setEditingEntry({
                                ...editingEntry,
                                linkedReferenceIds: e.target.checked
                                  ? [...editingEntry.linkedReferenceIds, ref.id]
                                  : editingEntry.linkedReferenceIds.filter(
                                      (x) => x !== ref.id
                                    ),
                              })
                            }
                            className="accent-[#2F5E4E]"
                          />
                          <span className="truncate">
                            {ref.title || ref.sourceUrl || ref.id}
                          </span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                  <input
                    type="checkbox"
                    checked={editingEntry.isPinned}
                    onChange={(e) =>
                      setEditingEntry({
                        ...editingEntry,
                        isPinned: e.target.checked,
                      })
                    }
                    className="accent-[#2F5E4E]"
                  />
                  <span>{j.pinBtn}</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingEntry(null)}
                    className="px-3.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                  >
                    {j.cancelBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const saved: CreativeJournalEntry = {
                        ...editingEntry,
                        updatedAt: Date.now(),
                      };
                      setEditingEntry(null);
                      setSelectedId(saved.id);
                      void onSaveEntry(saved);
                    }}
                    className="px-4 py-1.5 rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium cursor-pointer"
                  >
                    {j.saveEntryBtn}
                  </button>
                </div>
              </div>
            </div>
          ) : selectedEntry ? (
            <article className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                      {selectedEntry.title ||
                        new Date(selectedEntry.entryTimestamp).toLocaleDateString(
                          getIntlLocale(language)
                        )}
                    </h3>
                    {selectedEntry.isPinned && (
                      <span className="px-2 py-0.5 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[10.5px] font-medium text-[#2F5E4E] dark:text-[#88C7B0]">
                        {j.pinnedBadge}
                      </span>
                    )}
                    {selectedEntry.category && (
                      <span className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[10.5px] text-[#4F4D47] dark:text-[#C2BEB5]">
                        {j.categories[selectedEntry.category]}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1 font-tabular">
                    {new Date(selectedEntry.entryTimestamp).toLocaleString(
                      getIntlLocale(language)
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      void onSaveEntry({
                        ...selectedEntry,
                        isPinned: !selectedEntry.isPinned,
                        updatedAt: Date.now(),
                      })
                    }
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                  >
                    {selectedEntry.isPinned ? (
                      <>
                        <PinOff className="w-3.5 h-3.5" />
                        <span>{j.unpinBtn}</span>
                      </>
                    ) : (
                      <>
                        <Pin className="w-3.5 h-3.5" />
                        <span>{j.pinBtn}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTagDraft('');
                      setEditingEntry({ ...selectedEntry });
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{j.editBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(selectedEntry)}
                    className="p-1.5 text-[#7A7770] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                    aria-label={j.deleteBtn}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedEntry.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-xs text-[#6E6C66] dark:text-[#9D9A93]">
                  {selectedEntry.tags.map((tg) => (
                    <span
                      key={tg}
                      className="px-2 py-0.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10"
                    >
                      #{tg}
                    </span>
                  ))}
                </div>
              )}

              <div className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] pt-2 border-t border-[#1E1F1C]/8 dark:border-white/8">
                {selectedEntry.body || '—'}
              </div>

              {renderAssociationBadges(selectedEntry, true)}
            </article>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center gap-3 text-xs text-[#6E6C66] dark:text-[#9D9A93]">
              <p>{j.selectOrCreateHint}</p>
              <button
                type="button"
                onClick={() => {
                  setTagDraft('');
                  setEditingEntry(createEmptyEntry());
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{j.newEntryBtn}</span>
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {j.confirmDeletePrompt(
                  pendingDelete.title ||
                    new Date(pendingDelete.entryTimestamp).toLocaleDateString()
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
              >
                {j.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  const delId = pendingDelete.id;
                  setPendingDelete(null);
                  if (selectedId === delId) setSelectedId(null);
                  void onDeleteEntry(delId);
                }}
                className="px-3.5 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white font-medium cursor-pointer"
              >
                {j.confirmDeleteBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
