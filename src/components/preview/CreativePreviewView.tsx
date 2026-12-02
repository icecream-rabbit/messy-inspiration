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
    <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 p-3 flex flex-col justify-between gap-2">
      {item.type === 'image' && url ? (
        <div className="h-32 rounded-md overflow-hidden bg-[#ECEAE3] dark:bg-[#232421] border border-[#1E1F1C]/6 dark:border-white/10">
          <img
            src={url}
            alt={item.title || item.fileName || '參考素材'}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      ) : (
        <div className="h-20 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-2.5 text-xs text-[#4F4D47] dark:text-[#C2BEB5] overflow-hidden">
          {item.content || item.textPreview || item.url || '無文字摘要'}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onJump}
          className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] hover:text-[#2F5E4E] dark:hover:text-[#78C4A8] truncate text-left cursor-pointer"
        >
          {item.title || item.fileName || '未命名素材'}
        </button>
        <button
          type="button"
          onClick={onUnlink}
          title="從預覽中移除關聯（不會刪除畫布原素材）"
          className="text-[11px] text-[#7A7770] dark:text-[#9D9A93] hover:text-red-700 dark:hover:text-red-400 shrink-0 cursor-pointer"
        >
          移除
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
      item.id === id ? { ...item, text } : item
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
        f.id === id ? { ...f, ...patch } : f
      ),
    });
  };

  const addFragment = (kind: CreativeFragment['kind']) => {
    const newFrag: CreativeFragment = {
      id: `frag_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      kind,
      name: kind === 'character' ? '尚未命名的角色想法' : '世界觀片段',
      summary: '',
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
    <div className="flex flex-col h-full min-w-0 bg-[#F6F5F0] dark:bg-[#161715]">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            Creative Preview
          </h2>
          <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
            {previewMode === 'original'
              ? '模式一（原文整理）：整理目前累積的創作構想。以下為可自由編輯的預覽（非人工智慧自動分析產生）。'
              : '模式二（AI 摘要整理）：依你選取的來源整理摘要與原文引用，不會覆蓋模式一或任何原始資料。'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Two Distinct Modes Switcher */}
          <div
            role="tablist"
            aria-label="Creative Preview 模式切換"
            className="flex items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10"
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
              <span>原文整理</span>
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
              <span>AI 摘要整理</span>
            </button>
          </div>

          {previewMode === 'original' && (
            <div className="flex items-center gap-3 text-xs text-[#6E6C66] dark:text-[#9D9A93]">
              {justSaved ? (
                <span className="flex items-center gap-1 text-[#2F5E4E] dark:text-[#78C4A8] font-medium">
                  <Check className="w-3.5 h-3.5" />
                  已自動儲存至本機
                </span>
              ) : (
                <span className="font-tabular">
                  上次更新：{formatRelativeOrDate(preview.updatedAt)}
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
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-7">
        <div className="max-w-4xl mx-auto space-y-8">
          {/* 1. Current Creative Concept */}
          <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6">
            <div className="text-xs font-medium text-[#6E6C66] dark:text-[#9D9A93] mb-2">
              目前的創作概念
            </div>
            <input
              type="text"
              value={preview.conceptTitle}
              onChange={(e) => commit({ conceptTitle: e.target.value })}
              placeholder="寫一個暫定標題或一句核心感覺⋯"
              aria-label="創作概念標題"
              className="w-full font-editorial text-2xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-transparent border-b border-transparent hover:border-[#1E1F1C]/12 dark:hover:border-white/15 focus:border-[#2F5E4E] focus:outline-none pb-1.5"
            />
            <textarea
              rows={3}
              value={preview.conceptSummary}
              onChange={(e) => commit({ conceptSummary: e.target.value })}
              placeholder="目前還不需要寫成完整大綱，隨意描述這個構想給你的感覺就好⋯"
              aria-label="創作概念描述"
              className="w-full mt-3 text-[14.5px] leading-relaxed text-[#2D2E2A] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-lg p-3 focus:outline-none focus:border-[#2F5E4E]"
            />
          </section>

          {/* 2. Characters & World Fragments */}
          <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  已有的角色及世界觀資料
                </h3>
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
                  只記錄你現在已經浮現的碎片即可，沒有任何必填欄位。
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => addFragment('character')}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>加入角色片段</span>
                </button>
                <button
                  type="button"
                  onClick={() => addFragment('world')}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>加入世界觀片段</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {preview.fragments.map((frag) => (
                <div
                  key={frag.id}
                  className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={frag.kind}
                      onChange={(e) =>
                        updateFragment(frag.id, {
                          kind: e.target.value as CreativeFragment['kind'],
                        })
                      }
                      aria-label="片段類型"
                      className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/15 rounded px-2 py-0.5 focus:outline-none"
                    >
                      <option value="character">角色片段</option>
                      <option value="world">世界觀片段</option>
                      <option value="other">其他靈感</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeFragment(frag.id)}
                      aria-label="刪除片段"
                      className="p-1 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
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
                    placeholder="名稱或暫定稱呼⋯"
                    className="w-full text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-transparent border-b border-transparent focus:border-[#2F5E4E] focus:outline-none pb-0.5"
                  />
                  <textarea
                    rows={3}
                    value={frag.summary}
                    onChange={(e) =>
                      updateFragment(frag.id, { summary: e.target.value })
                    }
                    placeholder="記下給你的第一印象、矛盾點或氛圍⋯"
                    className="w-full text-xs leading-relaxed text-[#46443F] dark:text-[#D1CEC6] bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 rounded p-2 focus:outline-none focus:border-[#2F5E4E]"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* 3. Established vs. Undecided Side by Side */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96]" />
                  <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    已經確立的內容
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => addListItem('establishedItems', '')}
                  className="text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>新增</span>
                </button>
              </div>
              <div className="space-y-2.5 flex-1">
                {preview.establishedItems.map((item) => (
                  <div key={item.id} className="flex items-start gap-2">
                    <textarea
                      rows={2}
                      value={item.text}
                      onChange={(e) =>
                        updateListItem('establishedItems', item.id, e.target.value)
                      }
                      placeholder="已經確定要保留的方向⋯"
                      className="flex-1 text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-md p-2 focus:outline-none focus:border-[#2F5E4E]"
                    />
                    <button
                      type="button"
                      onClick={() => removeListItem('establishedItems', item.id)}
                      aria-label="刪除條目"
                      className="p-1.5 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#8C6D3F]" />
                  <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    尚未確定的內容
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => addListItem('undecidedItems', '')}
                  className="text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>新增</span>
                </button>
              </div>
              <div className="space-y-2.5 flex-1">
                {preview.undecidedItems.map((item) => (
                  <div key={item.id} className="flex items-start gap-2">
                    <textarea
                      rows={2}
                      value={item.text}
                      onChange={(e) =>
                        updateListItem('undecidedItems', item.id, e.target.value)
                      }
                      placeholder="還在猶豫、留白或待決定的設定⋯"
                      className="flex-1 text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-md p-2 focus:outline-none focus:border-[#2F5E4E]"
                    />
                    <button
                      type="button"
                      onClick={() => removeListItem('undecidedItems', item.id)}
                      aria-label="刪除條目"
                      className="p-1.5 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* 4. Related Images & Materials from Messy Space */}
          <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#4C6473] dark:text-[#7DA4B8]" />
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  相關圖片及素材
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLinkPicker((prev) => !prev)}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {showLinkPicker ? '完成挑選' : '從 Messy Space 挑選素材'}
              </button>
            </div>

            {showLinkPicker && (
              <div className="mb-4 p-3 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 space-y-2">
                <div className="text-xs font-medium text-[#4F4D47] dark:text-[#C2BEB5]">
                  勾選要帶入此預覽的畫布素材：
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                  {canvasItems.map((ci) => {
                    const checked = preview.linkedCanvasItemIds.includes(ci.id);
                    return (
                      <label
                        key={ci.id}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleLinkedCanvasItem(ci.id)}
                          className="accent-[#2F5E4E]"
                        />
                        <span className="truncate text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {ci.title || ci.fileName || '未命名素材'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {linkedCanvasItems.length === 0 ? (
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-3">
                尚未關聯任何圖片或畫布素材，可點擊右上方按鈕從 Messy Space 挑選。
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
          <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96]" />
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  值得繼續探索的問題
                </h3>
              </div>
              <button
                type="button"
                onClick={() => addListItem('openQuestions', '')}
                className="text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增問題</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {preview.openQuestions.map((item) => (
                <div key={item.id} className="flex items-start gap-2">
                  <textarea
                    rows={2}
                    value={item.text}
                    onChange={(e) =>
                      updateListItem('openQuestions', item.id, e.target.value)
                    }
                    placeholder="記下你想繼續與自己或創作夥伴討論的問題⋯"
                    className="flex-1 text-[13px] leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-md p-2.5 focus:outline-none focus:border-[#2F5E4E]"
                  />
                  <button
                    type="button"
                    onClick={() => removeListItem('openQuestions', item.id)}
                    aria-label="刪除問題"
                    className="p-2 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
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
