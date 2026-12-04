import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Plus,
  Sparkles,
  Trash2,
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
  PreviewTextItem,
} from '../../types/models';
import { formatRelativeOrDate } from '../../utils/formatters';
import { CreativeAiSummaryMode } from './CreativeAiSummaryMode';

interface CreativePreviewViewProps {
  preview: CreativePreviewData;
  canvasItems: CanvasItem[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
  aiSummaries: AiSummaryRecord[];
  onUpdatePreview: (updated: CreativePreviewData) => void;
  onSaveSummary: (summary: AiSummaryRecord) => void;
  onDeleteSummary: (id: string) => void;
  onJumpToCanvasItem: (itemId: string) => void;
  onNavigateToSettings: () => void;
}

const CanvasMediaCard: React.FC<{
  item: CanvasItem;
  onJump: () => void;
  onUnlink: () => void;
}> = ({ item, onJump, onUnlink }) => {
  const { t } = useI18n();
  const url = useMemo(() => {
    if (!item.blob || item.type !== 'image') return null;
    return URL.createObjectURL(item.blob);
  }, [item.blob, item.type]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  return (
    <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 p-3 flex flex-col justify-between gap-2 min-w-0">
      {item.type === 'image' && url ? (
        <div className="h-32 rounded-md overflow-hidden bg-[#ECEAE3] dark:bg-[#232421] border border-[#1E1F1C]/6 dark:border-white/10">
          <img
            src={url}
            alt={item.title || item.fileName || t.app.unnamedItem}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      ) : (
        <div className="h-20 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-2.5 text-xs text-[#4F4D47] dark:text-[#C2BEB5] overflow-hidden wrap-anywhere">
          {item.content || item.textPreview || item.url || t.preview.noMediaTextPreview}
        </div>
      )}

      <div className="flex items-start justify-between gap-2 min-w-0">
        <button
          type="button"
          onClick={onJump}
          className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] hover:text-[#2F5E4E] dark:hover:text-[#78C4A8] wrap-anywhere text-left cursor-pointer min-w-0 flex-1"
        >
          {item.title || item.fileName || t.app.unnamedItem}
        </button>
        <button
          type="button"
          onClick={onUnlink}
          className="text-[11px] text-[#7A7770] dark:text-[#9D9A93] hover:text-red-700 dark:hover:text-red-400 shrink-0 cursor-pointer"
        >
          {t.preview.removeMediaLink}
        </button>
      </div>
    </div>
  );
};

export const CreativePreviewView: React.FC<CreativePreviewViewProps> = ({
  preview,
  canvasItems,
  chatThreads,
  archiveRecords,
  aiConnections,
  aiFeatureRouting,
  aiSummaries,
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
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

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

  const linkedCanvasItems = canvasItems.filter((item) =>
    preview.linkedCanvasItemIds.includes(item.id)
  );

  return (
    <div className="flex flex-col h-full min-w-0 max-w-full bg-[#F6F5F0] dark:bg-[#161715]">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
            {t.preview.title}
          </h2>
          <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 wrap-anywhere">
            {previewMode === 'original'
              ? t.preview.mode1Desc
              : t.preview.mode2Desc}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 max-w-full">
          {/* Two Distinct Modes Switcher */}
          <div
            role="tablist"
            aria-label={t.preview.switcherAria}
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 max-w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={previewMode === 'original'}
              onClick={() => setPreviewMode('original')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                previewMode === 'original'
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
              aria-selected={previewMode === 'ai_summary'}
              onClick={() => setPreviewMode('ai_summary')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                previewMode === 'ai_summary'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
              <span>{t.preview.mode2Tab}</span>
            </button>
          </div>

          {previewMode === 'original' && (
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

      {previewMode === 'ai_summary' ? (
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
              <div className="text-xs font-medium text-[#6E6C66] dark:text-[#9D9A93] mb-2 wrap-anywhere">
                {t.preview.conceptSectionLabel}
              </div>
              <input
                type="text"
                value={preview.conceptTitle}
                onChange={(e) => {
                  const edited = Array.from(
                    new Set([...(preview.userEditedFields ?? []), 'conceptTitle' as const])
                  );
                  commit({
                    conceptTitle: e.target.value,
                    userEditedFields: edited,
                  });
                }}
                placeholder={t.preview.conceptTitlePlaceholder}
                aria-label={t.preview.conceptTitleAria}
                className="w-full min-w-0 font-editorial text-xl sm:text-2xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-transparent border-b border-transparent hover:border-[#1E1F1C]/12 dark:hover:border-white/15 focus:border-[#2F5E4E] focus:outline-none pb-1.5"
              />
              <textarea
                rows={3}
                value={preview.conceptSummary}
                onChange={(e) => {
                  const edited = Array.from(
                    new Set([...(preview.userEditedFields ?? []), 'conceptSummary' as const])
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
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                    {t.preview.fragmentsTitle}
                  </h3>
                  <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 wrap-anywhere">
                    {t.preview.fragmentsSubtitle}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 max-w-full">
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
                    <input
                      type="text"
                      value={frag.name}
                      onChange={(e) =>
                        updateFragment(frag.id, { name: e.target.value })
                      }
                      placeholder={t.preview.fragmentNamePlaceholder}
                      className="w-full min-w-0 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-transparent border-b border-transparent focus:border-[#2F5E4E] focus:outline-none pb-0.5"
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
                    <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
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
                    <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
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
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon className="w-4 h-4 text-[#4C6473] dark:text-[#7DA4B8] shrink-0" />
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                    {t.preview.mediaTitle}
                  </h3>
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

              {showLinkPicker && (
                <div className="mb-4 p-3 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 space-y-2">
                  <div className="text-xs font-medium text-[#4F4D47] dark:text-[#C2BEB5] wrap-anywhere">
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
                          <span className="wrap-anywhere text-[#1E1F1C] dark:text-[#ECEAE4]">
                            {ci.title || ci.fileName || t.app.unnamedItem}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {linkedCanvasItems.length === 0 ? (
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-3 wrap-anywhere">
                  {t.preview.noLinkedMedia}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {linkedCanvasItems.map((ci) => (
                    <CanvasMediaCard
                      key={ci.id}
                      item={ci}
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
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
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
                      placeholder={t.preview.questionPlaceholder}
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
    </div>
  );
};
