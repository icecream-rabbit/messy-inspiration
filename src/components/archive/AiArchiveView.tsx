import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileUp,
  Folder,
  FolderKanban,
  Info,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Tag,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  ArchiveFolder,
  ArchiveProject,
  ArchiveRecord,
  ArchiveTag,
  ExternalAiPlatform,
  MessageAnnotation,
} from '../../types/models';
import {
  getExternalPlatformLabels,
  parseExternalAiImportFile,
  parsePlainTextTranscript,
} from '../../services/archiveImporter';
import { filterArchiveRecords } from '../../utils/archiveFilter';
import { formatFullDateTime } from '../../utils/formatters';
import { ArchiveDetailPage } from './ArchiveDetailPage';
import { ArchiveEditPage } from './ArchiveEditPage';
import { ArchiveOrgModal } from './ArchiveOrgModal';
import { buildArchiveSidebarGroups } from './archiveGrouping';

const LIST_PAGE_SIZE = 40;

interface AiArchiveViewProps {
  records: ArchiveRecord[];
  projects: ArchiveProject[];
  folders: ArchiveFolder[];
  tags: ArchiveTag[];
  messageAnnotations?: MessageAnnotation[];
  aiConnections?: AiConnectionProfile[];
  aiFeatureRouting?: AiFeatureRouting[];
  selectedRecordId: string | null;
  onSelectRecord: (id: string) => void;
  onImportRecords: (newRecords: ArchiveRecord[]) => void;
  onUpdateRecord: (record: ArchiveRecord) => void;
  onDeleteRecord: (id: string) => void;
  onCreateProject: (name: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDeleteProject: (id: string, moveToProjectId: string | null) => void;
  onCreateFolder: (name: string, projectId: string | null) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
  onCreateTag: (name: string) => ArchiveTag | null;
  onRenameTag: (id: string, name: string) => void;
  onDeleteTag: (id: string) => void;
  onSaveAnnotation?: (ann: MessageAnnotation) => void;
  onDeleteAnnotation?: (id: string) => void;
  mobileOpenDetailSignal?: number;
}

export const AiArchiveView: React.FC<AiArchiveViewProps> = ({
  records,
  projects,
  folders,
  tags,
  messageAnnotations = [],
  aiConnections = [],
  aiFeatureRouting = [],
  selectedRecordId,
  onSelectRecord,
  onImportRecords,
  onUpdateRecord,
  onDeleteRecord,
  onCreateProject,
  onRenameProject,
  onDeleteProject,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onCreateTag,
  onRenameTag,
  onDeleteTag,
  onSaveAnnotation,
  onDeleteAnnotation,
  mobileOpenDetailSignal = 0,
}) => {
  const { language, t } = useI18n();
  const a = t.archive;
  const org = a.org;
  const platformLabels = useMemo(
    () => getExternalPlatformLabels(language),
    [language]
  );

  // Collapsible archive description (collapsed by default across mobile/tablet/desktop)
  const [showIntroInfo, setShowIntroInfo] = useState(false);

  // Search & Filtering
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const [filterMode, setFilterMode] = useState<'all' | 'starred' | 'archived'>(
    'all'
  );
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);

  // Organization manager modal
  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgModalTab, setOrgModalTab] = useState<
    'projects' | 'folders' | 'tags'
  >('projects');

  const [isEditingMode, setIsEditingMode] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [collapsedProjectKeys, setCollapsedProjectKeys] = useState<
    Record<string, boolean>
  >({});
  const [collapsedFolderKeys, setCollapsedFolderKeys] = useState<
    Record<string, boolean>
  >({});

  const toggleProjectCollapse = (key: string) => {
    setCollapsedProjectKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleFolderCollapse = (projKey: string, folderId: string) => {
    const composite = `${projKey}::${folderId}`;
    setCollapsedFolderKeys((prev) => ({
      ...prev,
      [composite]: !prev[composite],
    }));
  };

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

  // Incremental lazy pagination for large archives
  const [visibleCount, setVisibleCount] = useState(LIST_PAGE_SIZE);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  // Clean up stale filter selections if a project/folder/tag was deleted
  useEffect(() => {
    if (
      projectFilter !== 'all' &&
      projectFilter !== 'ungrouped' &&
      !projects.some((p) => p.id === projectFilter)
    ) {
      setProjectFilter('all');
    }
  }, [projects, projectFilter]);

  useEffect(() => {
    if (
      folderFilter !== 'all' &&
      folderFilter !== 'unfiled' &&
      !folders.some((f) => f.id === folderFilter)
    ) {
      setFolderFilter('all');
    }
  }, [folders, folderFilter]);

  useEffect(() => {
    setSelectedTagIds((prev) =>
      prev.filter((tid) => tags.some((tg) => tg.id === tid))
    );
  }, [tags]);

  const projectsById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );
  const foldersById = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  );
  const tagsById = useMemo(() => new Map(tags.map((tg) => [tg.id, tg])), [tags]);

  // Folders visible in filter dropdown based on selected project
  const scopedFolders = useMemo(() => {
    if (projectFilter === 'all' || projectFilter === 'ungrouped') {
      return folders;
    }
    return folders.filter((f) => !f.projectId || f.projectId === projectFilter);
  }, [folders, projectFilter]);

  const filteredRecords = useMemo(
    () =>
      filterArchiveRecords(records, {
        searchQuery: debouncedSearch,
        statusMode: filterMode,
        projectFilter,
        folderFilter,
        tagIds: selectedTagIds,
        platformLabels,
        projectsById,
        foldersById,
        tagsById,
      }),
    [
      records,
      debouncedSearch,
      filterMode,
      projectFilter,
      folderFilter,
      selectedTagIds,
      platformLabels,
      projectsById,
      foldersById,
      tagsById,
    ]
  );

  // Reset pagination slice when active filters/search change
  useEffect(() => {
    setVisibleCount(LIST_PAGE_SIZE);
  }, [debouncedSearch, filterMode, projectFilter, folderFilter, selectedTagIds]);

  const visibleRecords = useMemo(
    () => filteredRecords.slice(0, visibleCount),
    [filteredRecords, visibleCount]
  );

  const sidebarGroups = useMemo(
    () =>
      buildArchiveSidebarGroups({
        records: visibleRecords,
        projects,
        folders,
      }),
    [visibleRecords, projects, folders]
  );

  const hasMoreRecords = visibleCount < filteredRecords.length;

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !hasMoreRecords) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) =>
            Math.min(filteredRecords.length, prev + LIST_PAGE_SIZE)
          );
        }
      },
      { rootMargin: '140px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreRecords, filteredRecords.length]);

  const activeFilterCount =
    (searchInput.trim() ? 1 : 0) +
    (filterMode !== 'all' ? 1 : 0) +
    (projectFilter !== 'all' ? 1 : 0) +
    (folderFilter !== 'all' ? 1 : 0) +
    selectedTagIds.length;

  const clearAllFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setFilterMode('all');
    setProjectFilter('all');
    setFolderFilter('all');
    setSelectedTagIds([]);
  };

  const toggleTagFilter = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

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

      {/* Compact Header with Collapsible Archive Info & Prominent Import */}
      <header className="px-4 sm:px-6 py-3 sm:py-3.5 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
              {a.title}
            </h2>
            <button
              type="button"
              onClick={() => setShowIntroInfo((prev) => !prev)}
              aria-expanded={showIntroInfo}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-[#EFECE5] dark:bg-[#232421] text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-[#ECEAE4] transition-colors cursor-pointer shrink-0"
            >
              <Info className="w-3 h-3 shrink-0" />
              <span>{a.aboutArchiveBtn}</span>
              {showIntroInfo ? (
                <ChevronUp className="w-3 h-3 shrink-0" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0" />
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
            <button
              type="button"
              onClick={() => {
                setOrgModalTab('projects');
                setOrgModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] transition-colors cursor-pointer shrink-0"
            >
              <FolderKanban className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
              <span>{org.manageBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowImportPanel((prev) => !prev)}
              className="flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white transition-colors cursor-pointer shrink-0 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{a.importBtn}</span>
            </button>
          </div>
        </div>

        {showIntroInfo && (
          <p className="mt-2.5 px-3 py-2 rounded-lg bg-[#EFECE5]/70 dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 text-xs leading-relaxed text-[#5D5B55] dark:text-[#B8B4AC] break-words">
            {a.subtitle}
          </p>
        )}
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
              ? 'md:flex md:w-[300px] lg:w-[335px]'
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

          <div className="p-3 border-b border-[#1E1F1C]/8 dark:border-white/10 space-y-2 shrink-0">
            {/* Search input + Filters toggle */}
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0 flex items-center">
                <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={a.searchPlaceholder}
                  aria-label={a.searchAria}
                  className="w-full min-w-0 pl-8 pr-7 py-2 md:py-1.5 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] focus:outline-none focus:border-[#2F5E4E]"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setDebouncedSearch('');
                    }}
                    aria-label={org.clearFilters}
                    className="absolute right-1.5 p-1 text-[#8A8780] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowFiltersPanel((prev) => !prev)}
                aria-expanded={showFiltersPanel}
                title={org.filtersLabel}
                className={`flex items-center gap-1 px-2.5 py-2 md:py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer shrink-0 ${
                  showFiltersPanel ||
                  projectFilter !== 'all' ||
                  folderFilter !== 'all' ||
                  selectedTagIds.length > 0
                    ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E]/35 text-[#2F5E4E] dark:text-[#88C7B0]'
                    : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/12 text-[#5D5B55] dark:text-[#C2BEB5]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{org.filtersLabel}</span>
              </button>
            </div>

            {/* Status Switcher */}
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

            {/* Collapsible Project / Folder / Multi-Tag Filter Controls */}
            {showFiltersPanel && (
              <div className="pt-1 space-y-2 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 gap-1.5">
                  <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 min-w-0">
                    <FolderKanban className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
                    <select
                      value={projectFilter}
                      onChange={(e) => {
                        setProjectFilter(e.target.value);
                        setFolderFilter('all');
                      }}
                      aria-label={org.projectLabel}
                      className="flex-1 min-w-0 bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none cursor-pointer"
                    >
                      <option value="all">{org.allProjects}</option>
                      <option value="ungrouped">{org.ungroupedProject}</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 min-w-0">
                    <Folder className="w-3.5 h-3.5 text-[#4C6473] dark:text-[#7DA4B8] shrink-0" />
                    <select
                      value={folderFilter}
                      onChange={(e) => setFolderFilter(e.target.value)}
                      aria-label={org.folderLabel}
                      className="flex-1 min-w-0 bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none cursor-pointer"
                    >
                      <option value="all">{org.allFolders}</option>
                      <option value="unfiled">{org.unfiledFolder}</option>
                      {scopedFolders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Tags Filter Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                    <span className="flex items-center gap-1">
                      <Tag className="w-3 h-3" />
                      <span>{org.tagsFilterLabel}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOrgModalTab('tags');
                        setOrgModalOpen(true);
                      }}
                      className="text-[#2F5E4E] dark:text-[#78C4A8] hover:underline cursor-pointer"
                    >
                      {org.renameBtn} / +
                    </button>
                  </div>
                  {tags.length === 0 ? (
                    <p className="text-[11px] text-[#8A8780]">
                      {org.noTagsYet}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tg) => {
                        const active = selectedTagIds.includes(tg.id);
                        return (
                          <button
                            key={tg.id}
                            type="button"
                            onClick={() => toggleTagFilter(tg.id)}
                            className={`px-2 py-0.5 text-[11px] rounded-md border transition-colors cursor-pointer max-w-full wrap-anywhere ${
                              active
                                ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                                : 'bg-white dark:bg-[#232421] text-[#4F4D47] dark:text-[#C2BEB5] border-[#1E1F1C]/12 dark:border-white/12 hover:border-[#2F5E4E]/40'
                            }`}
                          >
                            #{tg.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Active Filters Indicator */}
            {activeFilterCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-[#1E1F1C]/8 dark:border-white/10 text-[11px]">
                <div className="flex flex-wrap items-center gap-1 min-w-0">
                  <span className="text-[#6E6C66] dark:text-[#9D9A93] font-medium">
                    {org.activeFiltersSummary(activeFilterCount)}
                  </span>
                  {projectFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setProjectFilter('all')}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0] cursor-pointer"
                    >
                      <span className="wrap-anywhere">
                        {projectFilter === 'ungrouped'
                          ? org.ungroupedProject
                          : (projectsById.get(projectFilter)?.name ?? '')}
                      </span>
                      <X className="w-2.5 h-2.5 shrink-0" />
                    </button>
                  )}
                  {folderFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setFolderFilter('all')}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0] cursor-pointer"
                    >
                      <span className="wrap-anywhere">
                        {folderFilter === 'unfiled'
                          ? org.unfiledFolder
                          : (foldersById.get(folderFilter)?.name ?? '')}
                      </span>
                      <X className="w-2.5 h-2.5 shrink-0" />
                    </button>
                  )}
                  {selectedTagIds.map((tid) => (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => toggleTagFilter(tid)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0] cursor-pointer"
                    >
                      <span>#{tagsById.get(tid)?.name ?? ''}</span>
                      <X className="w-2.5 h-2.5 shrink-0" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-[#2F5E4E] dark:text-[#78C4A8] hover:underline font-medium cursor-pointer shrink-0"
                >
                  {org.clearFilters}
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#1E1F1C]/6 dark:divide-white/8">
            {filteredRecords.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] wrap-anywhere">
                  {a.noMatchingRecords}
                </p>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                  >
                    {org.clearFilters}
                  </button>
                )}
              </div>
            ) : (
              <>
                {sidebarGroups.map((group) => {
                  const isProjCollapsed = Boolean(collapsedProjectKeys[group.key]);
                  const projectTitle = group.project
                    ? group.project.name
                    : org.ungroupedProject;

                  const renderRecordRow = (
                    rec: ArchiveRecord,
                    nestedInFolder: boolean
                  ) => {
                    const isSelected = activeRecord?.id === rec.id;
                    const displayName = rec.editedTitle ?? rec.title;
                    const msgCount = (rec.editedMessages ?? rec.rawMessages)
                      .length;
                    const recTags = (rec.tagIds ?? [])
                      .map((tid) => tagsById.get(tid))
                      .filter((tg): tg is ArchiveTag => Boolean(tg));

                    return (
                      <div
                        key={rec.id}
                        className={`flex items-start gap-2 pr-4 py-3 md:py-2.5 transition-colors border-t border-[#1E1F1C]/6 dark:border-white/6 ${
                          nestedInFolder ? 'pl-8' : 'pl-5'
                        } ${
                          isSelected
                            ? 'bg-[#EBF2EF]/80 dark:bg-[#22352E]'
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
                            <span>
                              {platformLabels[rec.sourcePlatform ?? 'other']}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{a.detail.totalMessagesCount(msgCount)}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatFullDateTime(rec.createdAt, language)}
                            </span>
                          </div>
                          {recTags.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 mt-1.5">
                              {recTags.slice(0, 3).map((tg) => (
                                <span
                                  key={tg.id}
                                  className="px-1.5 py-0.5 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[10.5px] text-[#2F5E4E] dark:text-[#88C7B0] wrap-anywhere"
                                >
                                  #{tg.name}
                                </span>
                              ))}
                              {recTags.length > 3 && (
                                <span className="text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                                  +{recTags.length - 3}
                                </span>
                              )}
                            </div>
                          )}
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
                            className={`w-4 h-4 ${
                              rec.isStarred ? 'fill-[#B68A45]' : ''
                            }`}
                          />
                        </button>
                      </div>
                    );
                  };

                  return (
                    <section
                      key={group.key}
                      aria-label={projectTitle}
                      className="bg-[#FAF9F5] dark:bg-[#1C1D1B]"
                    >
                      <button
                        type="button"
                        onClick={() => toggleProjectCollapse(group.key)}
                        aria-expanded={!isProjCollapsed}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[#F3F1EA]/90 dark:bg-[#222421] hover:bg-[#EAE7DC] dark:hover:bg-[#292B28] transition-colors cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {isProjCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
                          )}
                          <FolderKanban
                            className={`w-3.5 h-3.5 shrink-0 ${
                              group.project
                                ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                                : 'text-[#7A7770] dark:text-[#9D9A93]'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere leading-snug">
                              {projectTitle}
                            </div>
                            {group.project?.isSourceNameUnidentified && (
                              <div className="text-[10.5px] text-[#7A7770] dark:text-[#9D9A93] wrap-anywhere leading-tight mt-0.5">
                                {org.unidentifiedProjectHint}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] font-tabular shrink-0">
                          {group.totalCount}
                        </span>
                      </button>

                      {!isProjCollapsed && (
                        <div>
                          {group.folderGroups.map((fg) => {
                            const folderId = fg.folder?.id ?? 'unfiled';
                            const folderComposite = `${group.key}::${folderId}`;
                            const isFolderCollapsed = Boolean(
                              collapsedFolderKeys[folderComposite]
                            );
                            const folderTitle =
                              fg.folder?.name ?? org.unfiledFolder;

                            return (
                              <div key={folderComposite}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleFolderCollapse(group.key, folderId)
                                  }
                                  aria-expanded={!isFolderCollapsed}
                                  className="w-full pl-5 pr-3.5 py-2 flex items-center justify-between gap-2 bg-[#F8F7F2] dark:bg-[#1E201D] hover:bg-[#EFECE5] dark:hover:bg-[#262825] border-t border-[#1E1F1C]/6 dark:border-white/6 transition-colors cursor-pointer text-left"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    {isFolderCollapsed ? (
                                      <ChevronRight className="w-3 h-3 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
                                    )}
                                    <Folder className="w-3.5 h-3.5 text-[#4C6473] dark:text-[#7DA4B8] shrink-0" />
                                    <span className="text-[11.5px] font-medium text-[#3F3E3A] dark:text-[#D5D2CA] wrap-anywhere">
                                      {folderTitle}
                                    </span>
                                  </div>
                                  <span className="text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular shrink-0">
                                    {fg.records.length}
                                  </span>
                                </button>
                                {!isFolderCollapsed &&
                                  fg.records.map((rec) =>
                                    renderRecordRow(rec, true)
                                  )}
                              </div>
                            );
                          })}

                          {group.directRecords.map((rec) =>
                            renderRecordRow(rec, false)
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}

                {hasMoreRecords && (
                  <div
                    ref={loadMoreSentinelRef}
                    className="px-4 py-3 text-center space-y-1.5 bg-[#FAF9F5] dark:bg-[#1C1D1B]"
                  >
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                      {a.showingCountOfTotal(
                        visibleRecords.length,
                        filteredRecords.length
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleCount((prev) =>
                          Math.min(
                            filteredRecords.length,
                            prev + LIST_PAGE_SIZE
                          )
                        )
                      }
                      className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] cursor-pointer"
                    >
                      {a.loadMoreBtn(
                        filteredRecords.length - visibleRecords.length
                      )}
                    </button>
                  </div>
                )}
              </>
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
                projects={projects}
                folders={folders}
                tags={tags}
                messageAnnotations={messageAnnotations}
                aiConnections={aiConnections}
                aiFeatureRouting={aiFeatureRouting}
                initialSearchQuery={debouncedSearch}
                onCreateTag={onCreateTag}
                onEnterEditMode={() => setIsEditingMode(true)}
                onUpdateRecord={onUpdateRecord}
                onDeleteRecord={(id) => {
                  setIsEditingMode(false);
                  onDeleteRecord(id);
                  setMobileStage('list');
                }}
                onSaveAnnotation={onSaveAnnotation}
                onDeleteAnnotation={onDeleteAnnotation}
              />
            )}
          </div>
        </div>
      </div>

      {orgModalOpen && (
        <ArchiveOrgModal
          records={records}
          projects={projects}
          folders={folders}
          tags={tags}
          initialTab={orgModalTab}
          onCreateProject={onCreateProject}
          onRenameProject={onRenameProject}
          onDeleteProject={onDeleteProject}
          onCreateFolder={onCreateFolder}
          onRenameFolder={onRenameFolder}
          onDeleteFolder={onDeleteFolder}
          onCreateTag={onCreateTag}
          onRenameTag={onRenameTag}
          onDeleteTag={onDeleteTag}
          onClose={() => setOrgModalOpen(false)}
        />
      )}
    </div>
  );
};
