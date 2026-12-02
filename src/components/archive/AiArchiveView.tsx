import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  FileUp,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import { ArchiveRecord, ExternalAiPlatform } from '../../types/models';
import {
  EXTERNAL_PLATFORM_LABELS,
  parseExternalAiImportFile,
  parsePlainTextTranscript,
} from '../../services/archiveImporter';
import { formatFullDateTime } from '../../utils/formatters';
import { ArchiveDetailPage } from './ArchiveDetailPage';
import { ArchiveEditPage } from './ArchiveEditPage';

interface AiArchiveViewProps {
  records: ArchiveRecord[];
  selectedRecordId: string | null;
  onSelectRecord: (id: string) => void;
  onImportRecords: (newRecords: ArchiveRecord[]) => void;
  onUpdateRecord: (record: ArchiveRecord) => void;
  onDeleteRecord: (id: string) => void;
}

export const AiArchiveView: React.FC<AiArchiveViewProps> = ({
  records,
  selectedRecordId,
  onSelectRecord,
  onImportRecords,
  onUpdateRecord,
  onDeleteRecord,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'starred' | 'archived'>('all');
  const [isEditingMode, setIsEditingMode] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // External Import Panel state
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importPlatform, setImportPlatform] =
    useState<ExternalAiPlatform>('chatgpt');
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [importStatusMsg, setImportStatusMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (filterMode === 'starred' && !rec.isStarred) return false;
      if (filterMode === 'archived' && !rec.isArchived) return false;
      if (filterMode === 'all' && rec.isArchived) return false;

      if (!q) return true;
      const inTitle = (rec.editedTitle ?? rec.title).toLowerCase().includes(q);
      const inNotes = (rec.userNotes ?? '').toLowerCase().includes(q);
      const inPlatform = EXTERNAL_PLATFORM_LABELS[rec.sourcePlatform ?? 'other']
        .toLowerCase()
        .includes(q);
      const inMessages = rec.rawMessages.some((m) =>
        m.content.toLowerCase().includes(q)
      );
      return inTitle || inNotes || inPlatform || inMessages;
    });
  }, [records, searchQuery, filterMode]);

  const activeRecord =
    filteredRecords.find((r) => r.id === selectedRecordId) ??
    records.find((r) => r.id === selectedRecordId) ??
    filteredRecords[0] ??
    null;

  const handleSelectRecord = (id: string) => {
    setIsEditingMode(false);
    setMobileDrawerOpen(false);
    onSelectRecord(id);
  };

  const handleImportFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const allImported: ArchiveRecord[] = [];
    const warnings: string[] = [];

    for (const file of Array.from(files)) {
      const res = await parseExternalAiImportFile(file, importPlatform);
      allImported.push(...res.records);
      warnings.push(...res.warnings);
    }

    if (allImported.length > 0) {
      onImportRecords(allImported);
      onSelectRecord(allImported[0].id);
      setIsEditingMode(false);
      setShowImportPanel(false);
      setImportStatusMsg(
        `已成功匯入 ${allImported.length} 筆外部對話紀錄${
          warnings.length > 0 ? `（${warnings[0]}）` : ''
        }。`
      );
      window.setTimeout(() => setImportStatusMsg(null), 4000);
    }
  };

  const handleImportPastedText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    const record = parsePlainTextTranscript(
      pasteText,
      pasteTitle,
      importPlatform
    );
    onImportRecords([record]);
    onSelectRecord(record.id);
    setPasteTitle('');
    setPasteText('');
    setIsEditingMode(false);
    setShowImportPanel(false);
    setImportStatusMsg('已完整保存匯入的外部對話文字紀錄。');
    window.setTimeout(() => setImportStatusMsg(null), 3500);
  };

  return (
    <div className="flex flex-col h-full min-w-0 bg-[#F6F5F0] dark:bg-[#161715]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.txt,.md,application/json,text/plain"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleImportFile(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Header */}
      <header className="px-6 py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              AI 對話紀錄庫（外部平台匯入）
            </h2>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
              專用於保存從 ChatGPT、Claude、Gemini、Perplexity 等外部平台匯入的對話，與「Chat with buddies」完全分開管理。
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="md:hidden flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
              <span>對話列表 ({filteredRecords.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowImportPanel((prev) => !prev)}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>匯入外部 AI 對話</span>
            </button>
          </div>
        </div>
      </header>

      {importStatusMsg && (
        <div className="px-6 py-2.5 bg-[#EBF2EF] dark:bg-[#22352E] border-b border-[#2F5E4E]/20 text-xs text-[#2F5E4E] dark:text-[#88C7B0] font-medium shrink-0">
          {importStatusMsg}
        </div>
      )}

      {/* External Import Drawer */}
      {showImportPanel && (
        <div className="px-6 py-4 bg-[#EFECE5] dark:bg-[#232421] border-b border-[#1E1F1C]/12 dark:border-white/12 shrink-0">
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                匯入外部 AI 平台對話（支援 JSON / TXT）
              </h3>
              <button
                type="button"
                onClick={() => setShowImportPanel(false)}
                aria-label="關閉匯入面板"
                className="p-1 text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs text-[#4F4D47] dark:text-[#C2BEB5]">
                來源平台：
              </label>
              <select
                value={importPlatform}
                onChange={(e) =>
                  setImportPlatform(e.target.value as ExternalAiPlatform)
                }
                aria-label="來源 AI 平台"
                className="px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              >
                <option value="chatgpt">ChatGPT</option>
                <option value="claude">Claude</option>
                <option value="gemini">Gemini</option>
                <option value="perplexity">Perplexity</option>
                <option value="other">其他 AI 平台</option>
              </select>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#FAF9F5] cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
                <span>選擇匯出檔 (.json / .txt)</span>
              </button>
            </div>

            <form onSubmit={handleImportPastedText} className="space-y-2.5">
              <input
                type="text"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                placeholder="或直接貼上純文字對話：輸入對話標題（選填）"
                className="w-full px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'貼上外部對話文字，例如：\nUser: 角色在雨夜會帶著什麼？\nClaude: 他也許只帶著一張沒有收件人的車票。'}
                className="w-full px-3 py-2 text-xs leading-relaxed rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!pasteText.trim()}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] text-white hover:bg-[#264D40] disabled:opacity-40 cursor-pointer"
                >
                  解析並保存原始對話
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Split Master-Detail Area */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Mobile Drawer Backdrop */}
        {mobileDrawerOpen && (
          <div
            className="md:hidden fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Secondary Archive Sidebar (Collapsible on desktop/tablet, Drawer on mobile) */}
        <aside
          aria-label="外部對話紀錄列表"
          className={`${
            mobileDrawerOpen
              ? 'fixed inset-y-0 left-0 z-50 w-[85vw] max-w-[320px] flex shadow-xl'
              : 'hidden'
          } ${
            desktopSidebarOpen
              ? 'md:static md:flex md:w-[300px] lg:w-[320px] md:z-auto md:shadow-none'
              : 'md:hidden'
          } shrink-0 border-r border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1C1D1B] flex-col min-h-0`}
        >
          <div className="px-3.5 pt-3 pb-2 border-b border-[#1E1F1C]/8 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-[#4F4D47] dark:text-[#C2BEB5]">
              對話紀錄列表 ({filteredRecords.length})
            </span>

            {/* Collapse button for Desktop & Tablet */}
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen(false)}
              title="收合紀錄列表欄"
              aria-label="收合紀錄列表欄"
              className="hidden md:flex items-center gap-1 px-2 py-1 text-[11px] rounded hover:bg-[#EFECE5] dark:hover:bg-white/10 text-[#5D5B55] dark:text-[#A8A49B] cursor-pointer"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
              <span>收合</span>
            </button>

            {/* Close button for Mobile Drawer */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              title="關閉對話列表"
              aria-label="關閉對話列表"
              className="md:hidden p-1 rounded text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 border-b border-[#1E1F1C]/8 dark:border-white/10 space-y-2.5 shrink-0">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋標題、平台或原始內容⋯"
                aria-label="搜尋對話紀錄庫"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] focus:outline-none focus:border-[#2F5E4E]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816]">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                全部
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('starred')}
                className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filterMode === 'starred'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                已收藏
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('archived')}
                className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filterMode === 'archived'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                已封存
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#1E1F1C]/6 dark:divide-white/8">
            {filteredRecords.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6E6C66] dark:text-[#9D9A93]">
                沒有符合條件的外部對話紀錄
              </div>
            ) : (
              filteredRecords.map((rec) => {
                const isSelected = activeRecord?.id === rec.id;
                const displayName = rec.editedTitle ?? rec.title;
                return (
                  <div
                    key={rec.id}
                    className={`flex items-start gap-2 px-4 py-3 transition-colors ${
                      isSelected
                        ? 'bg-[#EBF2EF]/75 dark:bg-[#22352E]'
                        : 'hover:bg-white/70 dark:hover:bg-white/5'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectRecord(rec.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="text-[13px] font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                        {displayName}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-1 font-tabular">
                        <span>
                          {EXTERNAL_PLATFORM_LABELS[rec.sourcePlatform ?? 'other']}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatFullDateTime(rec.createdAt)}</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateRecord({
                          ...rec,
                          isStarred: !rec.isStarred,
                          updatedAt: Date.now(),
                        })
                      }
                      title={rec.isStarred ? '取消收藏' : '加入收藏'}
                      aria-label={rec.isStarred ? '取消收藏' : '加入收藏'}
                      className={`p-1 rounded transition-colors cursor-pointer ${
                        rec.isStarred
                          ? 'text-[#B68A45]'
                          : 'text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                      }`}
                    >
                      <Star
                        className={`w-4 h-4 ${rec.isStarred ? 'fill-[#B68A45]' : ''}`}
                      />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Detail / Edit Pane (expands automatically when secondary sidebar is collapsed) */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          {!desktopSidebarOpen && (
            <div className="hidden md:flex items-center px-6 pt-3 pb-1 shrink-0">
              <button
                type="button"
                onClick={() => setDesktopSidebarOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#FAF9F5] dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
                <span>展開對話紀錄列表 ({filteredRecords.length})</span>
              </button>
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          {!activeRecord ? (
            <div className="max-w-lg mx-auto mt-12 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6 text-center">
              <Archive className="w-6 h-6 text-[#6E6C66] dark:text-[#9D9A93] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                請從左側選擇一筆外部對話紀錄，或點擊右上方匯入新的對話
              </p>
            </div>
          ) : isEditingMode ? (
            <ArchiveEditPage
              key={`edit_${activeRecord.id}`}
              record={activeRecord}
              onSaveAndReturn={(updated) => {
                onUpdateRecord(updated);
                setIsEditingMode(false);
              }}
              onCancelReturn={() => setIsEditingMode(false)}
            />
          ) : (
            <ArchiveDetailPage
              key={`read_${activeRecord.id}`}
              record={activeRecord}
              onEnterEditMode={() => setIsEditingMode(true)}
              onUpdateRecord={onUpdateRecord}
              onDeleteRecord={(id) => {
                setIsEditingMode(false);
                onDeleteRecord(id);
              }}
            />
          )}
          </div>
        </div>
      </div>
    </div>
  );
};
