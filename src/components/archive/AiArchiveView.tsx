import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  FileUp,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { ArchiveRecord, ExternalAiPlatform } from '../../types/models';
import {
  getExternalPlatformLabels,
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
  mobileOpenDetailSignal?: number;
}

export const AiArchiveView: React.FC<AiArchiveViewProps> = ({
  records,
  selectedRecordId,
  onSelectRecord,
  onImportRecords,
  onUpdateRecord,
  onDeleteRecord,
  mobileOpenDetailSignal = 0,
}) => {
  const { language, t } = useI18n();
  const a = t.archive;
  const platformLabels = useMemo(
    () => getExternalPlatformLabels(language),
    [language]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'starred' | 'archived'>('all');
  const [isEditingMode, setIsEditingMode] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);

  // Two-stage mobile navigation (< md): Stage 1 = conversation list, Stage 2 = conversation reading view
  const [mobileStage, setMobileStage] = useState<'list' | 'detail'>(() =>
    mobileOpenDetailSignal > 0 ? 'detail' : 'list'
  );

  const prevSignalRef = useRef(mobileOpenDetailSignal);
  useEffect(() => {
    if (mobileOpenDetailSignal !== prevSignalRef.current) {
      prevSignalRef.current = mobileOpenDetailSignal;
      if (mobileOpenDetailSignal > 0) {
        setMobileStage('detail');
        setIsEditingMode(false);
      } else {
        setMobileStage('list');
        setIsEditingMode(false);
      }
    }
  }, [mobileOpenDetailSignal]);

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
      const inPlatform = platformLabels[rec.sourcePlatform ?? 'other']
        .toLowerCase()
        .includes(q);
      const inMessages = rec.rawMessages.some((m) =>
        m.content.toLowerCase().includes(q)
      );
      return inTitle || inNotes || inPlatform || inMessages;
    });
  }, [records, searchQuery, filterMode, platformLabels]);

  const activeRecord =
    filteredRecords.find((r) => r.id === selectedRecordId) ??
    records.find((r) => r.id === selectedRecordId) ??
    filteredRecords[0] ??
    null;

  const handleSelectRecord = (id: string) => {
    setIsEditingMode(false);
    onSelectRecord(id);
    setMobileStage('detail');
  };

  const handleImportFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const allImported: ArchiveRecord[] = [];
    const warnings: string[] = [];

    for (const file of Array.from(files)) {
      const res = await parseExternalAiImportFile(file, importPlatform, language);
      allImported.push(...res.records);
      warnings.push(...res.warnings);
    }

    if (allImported.length > 0) {
      onImportRecords(allImported);
      onSelectRecord(allImported[0].id);
      setIsEditingMode(false);
      setShowImportPanel(false);
      setMobileStage('detail');
      setImportStatusMsg(a.importedCountNotice(allImported.length, warnings[0]));
      window.setTimeout(() => setImportStatusMsg(null), 4000);
    }
  };

  const handleImportPastedText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    const record = parsePlainTextTranscript(
      pasteText,
      pasteTitle,
      importPlatform,
      language
    );
    onImportRecords([record]);
    onSelectRecord(record.id);
    setPasteTitle('');
    setPasteText('');
    setIsEditingMode(false);
    setShowImportPanel(false);
    setMobileStage('detail');
    setImportStatusMsg(a.importedTextNotice);
    window.setTimeout(() => setImportStatusMsg(null), 3500);
  };

  return (
    <div className="flex flex-col h-full min-w-0 max-w-full bg-[#F6F5F0] dark:bg-[#161715]">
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
      <header className="px-4 sm:px-6 py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
              {a.title}
            </h2>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 wrap-anywhere">
              {a.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
            <button
              type="button"
              onClick={() => setShowImportPanel((prev) => !prev)}
              className="flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{a.importBtn}</span>
            </button>
          </div>
        </div>
      </header>

      {importStatusMsg && (
        <div className="px-4 sm:px-6 py-2.5 bg-[#EBF2EF] dark:bg-[#22352E] border-b border-[#2F5E4E]/20 text-xs text-[#2F5E4E] dark:text-[#88C7B0] font-medium shrink-0 wrap-anywhere">
          {importStatusMsg}
        </div>
      )}

      {/* External Import Panel */}
      {showImportPanel && (
        <div className="px-4 sm:px-6 py-4 bg-[#EFECE5] dark:bg-[#232421] border-b border-[#1E1F1C]/12 dark:border-white/12 shrink-0 max-h-[65vh] overflow-y-auto">
          <div className="max-w-4xl mx-auto space-y-4 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                {a.importPanelTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowImportPanel(false)}
                aria-label={a.closeImportAria}
                className="p-2 text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs text-[#4F4D47] dark:text-[#C2BEB5]">
                {a.sourcePlatformLabel}
              </label>
              <select
                value={importPlatform}
                onChange={(e) =>
                  setImportPlatform(e.target.value as ExternalAiPlatform)
                }
                aria-label={a.sourcePlatformAria}
                className="px-3 py-2 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] max-w-full"
              >
                <option value="chatgpt">{platformLabels.chatgpt}</option>
                <option value="claude">{platformLabels.claude}</option>
                <option value="gemini">{platformLabels.gemini}</option>
                <option value="perplexity">{platformLabels.perplexity}</option>
                <option value="other">{platformLabels.other}</option>
              </select>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#FAF9F5] cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
                <span>{a.chooseFilesBtn}</span>
              </button>
            </div>

            <form onSubmit={handleImportPastedText} className="space-y-2.5">
              <input
                type="text"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                placeholder={a.pasteTitlePlaceholder}
                className="w-full min-w-0 px-3 py-2 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={a.pasteBodyPlaceholder}
                className="w-full min-w-0 px-3 py-2 text-xs leading-relaxed rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!pasteText.trim()}
                  className="px-3.5 py-2 text-xs font-medium rounded-md bg-[#2F5E4E] text-white hover:bg-[#264D40] disabled:opacity-40 cursor-pointer"
                >
                  {a.parseAndSaveBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Split Master-Detail Area (Two-stage on mobile < md; side-by-side on md+) */}
      <div className="flex-1 min-h-0 flex min-w-0 relative overflow-x-clip">
        {/* Stage 1 on Mobile / Persistent Left Archive List on Desktop & Tablet */}
        <aside
          aria-label={a.sidebarAria}
          className={`${
            mobileStage === 'list' ? 'flex w-full' : 'hidden'
          } ${
            desktopSidebarOpen
              ? 'md:flex md:w-[290px] lg:w-[320px]'
              : 'md:hidden'
          } shrink-0 border-r border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1C1D1B] flex-col min-h-0 min-w-0`}
        >
          <div className="px-3.5 pt-3 pb-2 border-b border-[#1E1F1C]/8 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-[#4F4D47] dark:text-[#C2BEB5] font-tabular">
              {a.listHeading(filteredRecords.length)}
            </span>

            {/* Collapse button for Desktop & Tablet */}
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen(false)}
              title={a.collapseListTitle}
              aria-label={a.collapseListTitle}
              className="hidden md:flex items-center gap-1 px-2 py-1 text-[11px] rounded hover:bg-[#EFECE5] dark:hover:bg-white/10 text-[#5D5B55] dark:text-[#A8A49B] cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{a.collapseListBtn}</span>
            </button>
          </div>

          <div className="p-3 border-b border-[#1E1F1C]/8 dark:border-white/10 space-y-2.5 shrink-0">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={a.searchPlaceholder}
                aria-label={a.searchAria}
                className="w-full min-w-0 pl-8 pr-3 py-2 md:py-1.5 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] focus:outline-none focus:border-[#2F5E4E]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816]">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`flex-1 py-1.5 md:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                {a.filterAll}
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('starred')}
                className={`flex-1 py-1.5 md:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filterMode === 'starred'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                {a.filterStarred}
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('archived')}
                className={`flex-1 py-1.5 md:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filterMode === 'archived'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                {a.filterArchived}
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#1E1F1C]/6 dark:divide-white/8">
            {filteredRecords.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6E6C66] dark:text-[#9D9A93] wrap-anywhere">
                {a.noMatchingRecords}
              </div>
            ) : (
              filteredRecords.map((rec) => {
                const isSelected = activeRecord?.id === rec.id;
                const displayName = rec.editedTitle ?? rec.title;
                const msgCount = (rec.editedMessages ?? rec.rawMessages).length;
                return (
                  <div
                    key={rec.id}
                    className={`flex items-start gap-2 px-4 py-3.5 md:py-3 transition-colors ${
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
                      <div className="text-[13.5px] md:text-[13px] font-medium text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere leading-snug">
                        {displayName}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-1 font-tabular">
                        <span>{platformLabels[rec.sourcePlatform ?? 'other']}</span>
                        <span aria-hidden="true">·</span>
                        <span>{a.detail.totalMessagesCount(msgCount)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatFullDateTime(rec.createdAt, language)}</span>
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
                      title={rec.isStarred ? a.starRemove : a.starAdd}
                      aria-label={rec.isStarred ? a.starRemove : a.starAdd}
                      className={`p-2 -mr-1 rounded transition-colors cursor-pointer shrink-0 ${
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

        {/* Stage 2 on Mobile / Right Detail & Edit Pane on Desktop & Tablet */}
        <div
          className={`${
            mobileStage === 'detail' ? 'flex w-full' : 'hidden md:flex'
          } flex-1 min-w-0 flex-col min-h-0`}
        >
          {/* Mobile Back to Conversation List bar */}
          <div className="md:hidden px-3 py-2 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsEditingMode(false);
                setMobileStage('list');
              }}
              className="flex items-center gap-1.5 px-2.5 py-2 min-h-[40px] text-xs font-medium rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
              <span>{a.backToListMobile}</span>
            </button>
            <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular shrink-0">
              {a.listHeading(filteredRecords.length)}
            </span>
          </div>

          {!desktopSidebarOpen && (
            <div className="hidden md:flex items-center px-6 pt-3 pb-1 shrink-0">
              <button
                type="button"
                onClick={() => setDesktopSidebarOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#FAF9F5] dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
                <span>{a.expandListBtn(filteredRecords.length)}</span>
              </button>
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-6">
            {!activeRecord ? (
              <div className="max-w-lg mx-auto mt-12 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6 text-center">
                <Archive className="w-6 h-6 text-[#6E6C66] dark:text-[#9D9A93] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                  {a.emptySelectionPrompt}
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
                  setMobileStage('list');
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
