import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  Database,
  Download,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { getBulkAndMigrationCopy } from '../../i18n/bulkAndMigrationCopy';
import {
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeCanvasDoc,
  CreativeJournalEntry,
  CreativePreviewData,
  CreativeVersionSnapshot,
  ExportCategory,
  ExportFormat,
  ExportScope,
  ImportConflictStrategy,
  LegalNoticeState,
  MessySpaceDoc,
  PersonalTemplateDoc,
  ResearchRecord,
  SourceReferenceRecord,
  StorageHealthInfo,
  SyncServiceConfig,
  WorkspaceMode,
} from '../../types/models';
import {
  ALL_EXPORT_CATEGORIES,
  applyBackupImportPackage,
  BackupConflictReport,
  exportWorkspaceData,
  ImportSummaryReport,
  inspectBackupConflicts,
  parseBackupImportFile,
  ParsedBackupPackage,
} from '../../services/dataPortability';
import {
  ClearDataReport,
  getSyncServiceConfig,
  saveSyncServiceConfig,
} from '../../services/db';
import { isLocalEndpointUrl } from '../../services/aiBuddyService';
import { getLegalNoticeBundle } from '../../services/legalNotices';
import { SyncCycleResult } from '../../services/syncEngine';
import {
  formatFileSize,
  formatFullDateTime,
  formatRelativeOrDate,
} from '../../utils/formatters';
import { PWAInstallButton } from '../layout/PWAInstallButton';
import { ClearDataModal } from './ClearDataModal';

interface DataManagementSectionProps {
  workspaceMode: WorkspaceMode;
  messySpaces: MessySpaceDoc[];
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  creativePreviews: CreativePreviewData[];
  aiSummariesCount?: number;
  messageAnnotationsCount?: number;
  personalTemplates: PersonalTemplateDoc[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  creativeVersions: CreativeVersionSnapshot[];
  sourceReferences: SourceReferenceRecord[];
  researchRecords?: ResearchRecord[];
  journalEntries: CreativeJournalEntry[];
  storageHealth: StorageHealthInfo;
  syncResult: SyncCycleResult;
  onRequestPersistentStorage: () => Promise<void>;
  onTriggerSyncNow: () => Promise<void>;
  onResolveSyncConflict: (
    conflictId: string,
    resolution: 'keep_local' | 'keep_remote' | 'keep_both'
  ) => Promise<void>;
  onDataChanged: () => Promise<void>;
  onResetDemoData: () => Promise<void>;
  legalNoticeState: LegalNoticeState | null;
  onUpdateLegalNoticeState: (patch: Partial<LegalNoticeState>) => Promise<void> | void;
}

export const DataManagementSection: React.FC<DataManagementSectionProps> = ({
  workspaceMode,
  messySpaces,
  canvasItems,
  creativeCanvases,
  creativePreviews,
  aiSummariesCount = 0,
  messageAnnotationsCount = 0,
  personalTemplates,
  chatThreads,
  archiveRecords,
  creativeVersions,
  sourceReferences,
  researchRecords = [],
  journalEntries,
  storageHealth,
  syncResult,
  onRequestPersistentStorage,
  onTriggerSyncNow,
  onResolveSyncConflict,
  onDataChanged,
  onResetDemoData,
  legalNoticeState,
  onUpdateLegalNoticeState,
}) => {
  const { language, t } = useI18n();
  const d = t.settings.data;
  const migrationCopy = getBulkAndMigrationCopy(language).migration;
  const noticeBundle = getLegalNoticeBundle(language);

  // Cloud sync configuration state
  const [syncConfig, setSyncConfig] = useState<SyncServiceConfig>({
    enabled: false,
    endpointUrl: '',
    hasAuthTokenConfigured: false,
    autoSyncOnReconnect: true,
  });
  const [pendingTokenEdit, setPendingTokenEdit] = useState('');
  const [syncConfigSavedMsg, setSyncConfigSavedMsg] = useState(false);
  const [remoteSyncConsentAck, setRemoteSyncConsentAck] = useState(
    Boolean(legalNoticeState?.remoteSyncConsentAt)
  );
  const [remoteSyncConsentError, setRemoteSyncConsentError] = useState(false);

  useEffect(() => {
    void getSyncServiceConfig().then(setSyncConfig);
  }, []);

  useEffect(() => {
    if (legalNoticeState?.remoteSyncConsentAt) {
      setRemoteSyncConsentAck(true);
      setRemoteSyncConsentError(false);
    }
  }, [legalNoticeState?.remoteSyncConsentAt]);

  // Export state — strictly mode-independent (never reset on workspaceMode switch!)
  const [exportScope, setExportScope] = useState<ExportScope>('full');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('zip');
  const [exportCategories, setExportCategories] = useState<ExportCategory[]>(() => [
    ...ALL_EXPORT_CATEGORIES,
  ]);
  const [exportIncludeSecrets, setExportIncludeSecrets] = useState(false);

  const [selExportSpaces, setSelExportSpaces] = useState<string[]>([]);
  const [selExportCanvas, setSelExportCanvas] = useState<string[]>([]);
  const [selExportCreativeCanvas, setSelExportCreativeCanvas] = useState<string[]>([]);
  const [selExportPreviews, setSelExportPreviews] = useState<string[]>([]);
  const [selExportPersonalTemplates, setSelExportPersonalTemplates] = useState<string[]>([]);
  const [selExportChat, setSelExportChat] = useState<string[]>([]);
  const [selExportArchive, setSelExportArchive] = useState<string[]>([]);
  const [selExportVersions, setSelExportVersions] = useState<string[]>([]);
  const [selExportReferences, setSelExportReferences] = useState<string[]>([]);
  const [selExportResearch, setSelExportResearch] = useState<string[]>([]);
  const [selExportJournal, setSelExportJournal] = useState<string[]>([]);
  const [exportBusy, setExportBusy] = useState(false);

  // Import state — strictly mode-independent
  const importInputRef = useRef<HTMLInputElement>(null);
  const [parsedImport, setParsedImport] = useState<ParsedBackupPackage | null>(null);
  const [importConflictReport, setImportConflictReport] =
    useState<BackupConflictReport | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [selImportSpaces, setSelImportSpaces] = useState<string[]>([]);
  const [selImportCanvas, setSelImportCanvas] = useState<string[]>([]);
  const [selImportCreativeCanvas, setSelImportCreativeCanvas] = useState<string[]>([]);
  const [selImportPreviews, setSelImportPreviews] = useState<string[]>([]);
  const [selImportPersonalTemplates, setSelImportPersonalTemplates] = useState<string[]>([]);
  const [selImportChat, setSelImportChat] = useState<string[]>([]);
  const [selImportArchive, setSelImportArchive] = useState<string[]>([]);
  const [selImportVersions, setSelImportVersions] = useState<string[]>([]);
  const [selImportReferences, setSelImportReferences] = useState<string[]>([]);
  const [selImportResearch, setSelImportResearch] = useState<string[]>([]);
  const [selImportJournal, setSelImportJournal] = useState<string[]>([]);
  const [importIncludePreview, setImportIncludePreview] = useState(true);
  const [importIncludeAiSummaries, setImportIncludeAiSummaries] = useState(true);
  const [importIncludeAnnotations, setImportIncludeAnnotations] = useState(true);
  const [importIncludeSyncQueue, setImportIncludeSyncQueue] = useState(false);
  const [importIncludeSettings, setImportIncludeSettings] = useState(true);
  const [conflictStrategy, setConflictStrategy] =
    useState<ImportConflictStrategy>('merge');
  const [confirmReplaceAck, setConfirmReplaceAck] = useState(false);
  const [importReport, setImportReport] = useState<ImportSummaryReport | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  // Reset & Clear Data state
  const [confirmReset, setConfirmReset] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearFeedbackMsg, setClearFeedbackMsg] = useState<string | null>(null);

  const toggleCategory = (cat: ExportCategory) => {
    setExportCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleIdInList = (
    id: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    singleOnly: boolean
  ) => {
    if (singleOnly) {
      setter([id]);
    } else {
      setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
    }
  };

  const clearOtherExportSelections = (except: string) => {
    if (except !== 'spaces') setSelExportSpaces([]);
    if (except !== 'canvas') setSelExportCanvas([]);
    if (except !== 'creative_canvas') setSelExportCreativeCanvas([]);
    if (except !== 'previews') setSelExportPreviews([]);
    if (except !== 'personal_templates') setSelExportPersonalTemplates([]);
    if (except !== 'chat') setSelExportChat([]);
    if (except !== 'archive') setSelExportArchive([]);
    if (except !== 'versions') setSelExportVersions([]);
    if (except !== 'references') setSelExportReferences([]);
    if (except !== 'research_library') setSelExportResearch([]);
    if (except !== 'journal') setSelExportJournal([]);
  };

  const requiresRemoteSyncConsent =
    syncConfig.enabled &&
    Boolean(syncConfig.endpointUrl.trim()) &&
    !isLocalEndpointUrl(syncConfig.endpointUrl);

  const handleSaveSyncSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      requiresRemoteSyncConsent &&
      !legalNoticeState?.remoteSyncConsentAt &&
      !remoteSyncConsentAck
    ) {
      setRemoteSyncConsentError(true);
      return;
    }
    setRemoteSyncConsentError(false);
    if (requiresRemoteSyncConsent && !legalNoticeState?.remoteSyncConsentAt) {
      await onUpdateLegalNoticeState({ remoteSyncConsentAt: Date.now() });
    }
    const tokenTrimmed = pendingTokenEdit.trim();
    const nextConfig: SyncServiceConfig = {
      ...syncConfig,
      endpointUrl: syncConfig.endpointUrl.trim(),
      authTokenSecret: tokenTrimmed || syncConfig.authTokenSecret,
      hasAuthTokenConfigured: Boolean(tokenTrimmed || syncConfig.hasAuthTokenConfigured),
    };
    await saveSyncServiceConfig(nextConfig);
    setSyncConfig(nextConfig);
    setPendingTokenEdit('');
    setSyncConfigSavedMsg(true);
    window.setTimeout(() => setSyncConfigSavedMsg(false), 2200);
  };

  const handleRunExport = async () => {
    setExportBusy(true);
    try {
      const selectiveItemCats: ExportCategory[] = ALL_EXPORT_CATEGORIES.filter(
        (c) => c !== 'settings' && c !== 'sync_queue' && c !== 'ai_summaries'
      );

      const activeCats: ExportCategory[] =
        exportScope === 'full'
          ? [...ALL_EXPORT_CATEGORIES]
          : exportScope === 'single' || exportScope === 'selected'
            ? selectiveItemCats
            : exportCategories;

      const { blob, filename } = await exportWorkspaceData({
        scope: exportScope,
        categories: activeCats,
        format: exportFormat,
        includeSecrets: exportIncludeSecrets,
        selectedSpaceIds: selExportSpaces,
        selectedCanvasIds: selExportCanvas,
        selectedCreativeCanvasIds: selExportCreativeCanvas,
        selectedPreviewIds: selExportPreviews,
        selectedPersonalTemplateIds: selExportPersonalTemplates,
        selectedThreadIds: selExportChat,
        selectedArchiveIds: selExportArchive,
        selectedVersionIds: selExportVersions,
        selectedReferenceIds: selExportReferences,
        selectedResearchIds: selExportResearch,
        selectedJournalIds: selExportJournal,
        language,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportBusy(false);
    }
  };

  const handleFileChosenForImport = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportError(null);
    setImportReport(null);
    setImportConflictReport(null);
    setConfirmReplaceAck(false);

    try {
      const pkg = await parseBackupImportFile(files[0], language);
      const conflicts = await inspectBackupConflicts(pkg);
      setParsedImport(pkg);
      setImportConflictReport(conflicts);
      setSelImportSpaces((pkg.messySpaces ?? []).map((s) => s.id));
      setSelImportCanvas(pkg.canvasItems.map((i) => i.id));
      setSelImportCreativeCanvas((pkg.creativeCanvases ?? []).map((cc) => cc.id));
      const importPreviewList =
        pkg.creativePreviews && pkg.creativePreviews.length > 0
          ? pkg.creativePreviews
          : pkg.creativePreview
            ? [pkg.creativePreview]
            : [];
      setSelImportPreviews(importPreviewList.map((p) => p.id));
      setSelImportPersonalTemplates((pkg.personalTemplates ?? []).map((tp) => tp.id));
      setSelImportChat(pkg.chatThreads.map((tItem) => tItem.id));
      setSelImportArchive(pkg.archiveRecords.map((a) => a.id));
      setSelImportVersions((pkg.creativeVersions ?? []).map((v) => v.id));
      setSelImportReferences((pkg.sourceReferences ?? []).map((r) => r.id));
      setSelImportResearch((pkg.researchRecords ?? []).map((r) => r.id));
      setSelImportJournal((pkg.journalEntries ?? []).map((j) => j.id));
      setImportIncludePreview(importPreviewList.length > 0);
      setImportIncludeAiSummaries(Boolean(pkg.aiSummaries?.length));
      setImportIncludeAnnotations(Boolean(pkg.messageAnnotations?.length));
      setImportIncludeSyncQueue(false);
      setImportIncludeSettings(
        Boolean(
          pkg.appearance ||
            pkg.appLanguage ||
            pkg.previewMediaMode ||
            pkg.versionHistoryConfig ||
            pkg.legalNoticeState ||
            pkg.syncServiceConfig ||
            pkg.aiConnections?.length ||
            pkg.aiFeatureRouting?.length
        )
      );
    } catch (err) {
      setParsedImport(null);
      setImportConflictReport(null);
      setImportError(
        err instanceof Error ? err.message : t.services.importParseError
      );
    }
  };

  const handleExecuteImport = async () => {
    if (!parsedImport) return;
    if (conflictStrategy === 'replace' && !confirmReplaceAck) return;

    setImportBusy(true);
    setImportError(null);
    try {
      const summary = await applyBackupImportPackage(parsedImport, {
        selectedSpaceIds: selImportSpaces,
        selectedCanvasIds: selImportCanvas,
        selectedCreativeCanvasIds: selImportCreativeCanvas,
        selectedPreviewIds: selImportPreviews,
        selectedPersonalTemplateIds: selImportPersonalTemplates,
        selectedThreadIds: selImportChat,
        selectedArchiveIds: selImportArchive,
        selectedVersionIds: selImportVersions,
        selectedReferenceIds: selImportReferences,
        selectedResearchIds: selImportResearch,
        selectedJournalIds: selImportJournal,
        includePreview: importIncludePreview,
        includeAiSummaries: importIncludeAiSummaries,
        includeAnnotations: importIncludeAnnotations,
        includeSyncQueue: importIncludeSyncQueue,
        includeSettings: importIncludeSettings,
        conflictStrategy,
      });
      await onDataChanged();
      setImportReport(summary);
      setParsedImport(null);
      setImportConflictReport(null);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : t.services.importFailed
      );
    } finally {
      setImportBusy(false);
    }
  };

  const totalExportSelectedCount =
    selExportSpaces.length +
    selExportCanvas.length +
    selExportCreativeCanvas.length +
    selExportPreviews.length +
    selExportPersonalTemplates.length +
    selExportChat.length +
    selExportArchive.length +
    selExportVersions.length +
    selExportReferences.length +
    selExportResearch.length +
    selExportJournal.length;

  const usagePercent = Math.min(100, Math.round(storageHealth.usageRatio * 100));

  const categoryChoices: Array<[ExportCategory, string, number | null]> = [
    ['canvas', d.catCanvas, messySpaces.length + canvasItems.length],
    ['creative_canvas', d.catCreativeCanvas, creativeCanvases.length],
    ['chat', d.catChat, chatThreads.length],
    ['archive', d.catArchive, archiveRecords.length],
    ['annotations', d.catAnnotations, messageAnnotationsCount],
    ['preview', d.catPreview, creativePreviews.length],
    ['ai_summaries', d.catAiSummaries, aiSummariesCount],
    ['personal_templates', d.catPersonalTemplates, personalTemplates.length],
    ['versions', d.catVersions, creativeVersions.length],
    ['references', d.catReferences, sourceReferences.length],
    ['research_library', t.nav.researchLibrary, researchRecords.length],
    ['journal', d.catJournal, journalEntries.length],
    ['settings', d.catSettings, null],
    ['sync_queue', d.catSyncQueue, syncResult.pendingCount],
  ];

  const excludedCategoryLabels = categoryChoices
    .filter(([cat]) => !exportCategories.includes(cat))
    .map(([, label]) => label);

  const scrollToDataSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const shortLabel = (raw: string) => raw.split(/[（(]/)[0].trim();

  return (
    <div className="space-y-3.5 sm:space-y-6">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,.txt,.zip,application/json,text/plain,application/zip"
        className="hidden"
        onChange={(e) => {
          void handleFileChosenForImport(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Compact Mobile Section Jump Bar (safe navigation only — never skips confirmations) */}
      <nav
        aria-label={d.dbTitle}
        className="md:hidden flex flex-nowrap items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5"
      >
        <button
          type="button"
          onClick={() => scrollToDataSection('data-section-clear')}
          className="flex items-center gap-1 whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-red-700/25 dark:border-red-500/30 bg-red-50/80 dark:bg-red-950/30 text-red-800 dark:text-red-300 cursor-pointer"
        >
          <Trash2 className="w-3 h-3 shrink-0" />
          <span>{d.clearDataBtn}</span>
        </button>
        <button
          type="button"
          onClick={() => scrollToDataSection('data-section-storage')}
          className="flex items-center gap-1 whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#4F4D47] dark:text-[#C2BEB5] cursor-pointer"
        >
          <Database className="w-3 h-3 shrink-0" />
          <span>{shortLabel(d.dbTitle)}</span>
        </button>
        <button
          type="button"
          onClick={() => scrollToDataSection('data-section-sync')}
          className="flex items-center gap-1 whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#4F4D47] dark:text-[#C2BEB5] cursor-pointer"
        >
          <Cloud className="w-3 h-3 shrink-0" />
          <span>{shortLabel(d.syncTitle)}</span>
        </button>
        <button
          type="button"
          onClick={() => scrollToDataSection('data-section-import')}
          className="flex items-center gap-1 whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#4F4D47] dark:text-[#C2BEB5] cursor-pointer"
        >
          <Upload className="w-3 h-3 shrink-0" />
          <span>{shortLabel(d.importBtn)}</span>
        </button>
        <button
          type="button"
          onClick={() => scrollToDataSection('data-section-export')}
          className="flex items-center gap-1 whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#4F4D47] dark:text-[#C2BEB5] cursor-pointer"
        >
          <Download className="w-3 h-3 shrink-0" />
          <span>{d.exportBtn}</span>
        </button>
      </nav>

      {/* Local Storage Summary & Quota Health */}
      <section
        id="data-section-storage"
        className="scroll-mt-3 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 sm:p-6 space-y-3 sm:space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Database className="w-4 h-4 shrink-0 text-[#2F5E4E] dark:text-[#6BAF96]" />
            <h3 className="text-sm sm:text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {d.dbTitle}
            </h3>
          </div>
          <div className="w-full sm:w-44">
            <PWAInstallButton />
          </div>
        </div>
        <p className="text-xs text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed">
          {workspaceMode === 'anti_ai' ? d.dbDescAntiAi : d.dbDesc}
        </p>
        <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/8 px-3 py-2 leading-relaxed">
          {d.offlineNoticeDistinction}
        </p>

        {workspaceMode === 'ai' ? (
          <div className="grid grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statSpaces}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {messySpaces.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statCanvas}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {canvasItems.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statCreativeCanvas}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {creativeCanvases.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statPreviews}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {creativePreviews.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statPersonalTemplates}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {personalTemplates.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statChats}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {chatThreads.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statArchive}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {archiveRecords.length}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statSpaces}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {messySpaces.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statCanvas}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {canvasItems.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statCreativeCanvas}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {creativeCanvases.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statPreviews}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {creativePreviews.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statPersonalTemplates}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {personalTemplates.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statVersions}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {creativeVersions.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statReferences}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {sourceReferences.length}
              </div>
            </div>
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-2 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] leading-tight text-[#6E6C66] dark:text-[#9D9A93]">
                {d.statJournal}
              </div>
              <div className="text-base sm:text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
                {journalEntries.length}
              </div>
            </div>
          </div>
        )}

        {/* Browser Storage Quota & Persistent Storage */}
        <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
              <HardDrive className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
              <span>{d.storageTitle}</span>
            </div>
            {storageHealth.persisted ? (
              <span className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8]">
                {d.storagePersistedTag}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void onRequestPersistentStorage()}
                className="text-[11px] px-2.5 py-1 rounded border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                {d.storageRequestPersistBtn}
              </button>
            )}
          </div>

          {storageHealth.quotaBytes > 0 ? (
            <>
              <div className="h-2 w-full rounded-full bg-[#E5E0D5] dark:bg-[#2A2C29] overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    storageHealth.isLowSpace
                      ? 'bg-amber-600'
                      : 'bg-[#2F5E4E] dark:bg-[#6BAF96]'
                  }`}
                  style={{ width: `${Math.max(2, usagePercent)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                <span>
                  {d.storageUsageLabel(
                    formatFileSize(storageHealth.usedBytes, language),
                    formatFileSize(storageHealth.quotaBytes, language)
                  )}
                </span>
                <span>{usagePercent}%</span>
              </div>
            </>
          ) : (
            <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
              {d.storageUnknownLabel}
            </div>
          )}

          {storageHealth.isLowSpace && (
            <div className="flex items-start gap-2 rounded-md bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-900 p-2.5 text-[11.5px] text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{t.sync.storageLowWarning}</span>
            </div>
          )}
        </div>
      </section>

      {/* Optional Cloud Sync Configuration & Conflict Resolution */}
      <section
        id="data-section-sync"
        className="scroll-mt-3 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 sm:p-6 space-y-3 sm:space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 shrink-0 text-[#2F5E4E] dark:text-[#6BAF96]" />
              <h3 className="text-sm sm:text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {d.syncTitle}
              </h3>
            </div>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1 leading-relaxed">
              {d.syncDesc}
            </p>
          </div>
          <button
            type="button"
            disabled={!syncConfig.enabled || !syncConfig.endpointUrl.trim() || syncResult.state === 'syncing'}
            onClick={() => void onTriggerSyncNow()}
            className="flex items-center gap-1.5 self-start px-3 py-1.5 text-xs font-medium rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-45 cursor-pointer shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${syncResult.state === 'syncing' ? 'animate-spin' : ''}`}
            />
            <span>{syncResult.state === 'syncing' ? d.syncSyncingBtn : d.syncNowBtn}</span>
          </button>
        </div>

        <form onSubmit={(e) => void handleSaveSyncSettings(e)} className="space-y-3 text-xs">
          <label className="flex items-center gap-2 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
            <input
              type="checkbox"
              checked={syncConfig.enabled}
              onChange={(e) =>
                setSyncConfig((prev) => ({ ...prev, enabled: e.target.checked }))
              }
              className="accent-[#2F5E4E]"
            />
            <span className="font-medium">{d.syncEnableLabel}</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                {d.syncEndpointLabel}
              </label>
              <input
                type="text"
                value={syncConfig.endpointUrl}
                onChange={(e) =>
                  setSyncConfig((prev) => ({ ...prev, endpointUrl: e.target.value }))
                }
                placeholder={d.syncEndpointPlaceholder}
                className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                {d.syncTokenLabel}
              </label>
              <input
                type="password"
                autoComplete="off"
                value={pendingTokenEdit}
                onChange={(e) => setPendingTokenEdit(e.target.value)}
                placeholder={
                  syncConfig.hasAuthTokenConfigured
                    ? d.syncTokenConfiguredPlaceholder
                    : d.syncTokenPlaceholder
                }
                className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-[#4F4D47] dark:text-[#C2BEB5]">
            <input
              type="checkbox"
              checked={syncConfig.autoSyncOnReconnect}
              onChange={(e) =>
                setSyncConfig((prev) => ({
                  ...prev,
                  autoSyncOnReconnect: e.target.checked,
                }))
              }
              className="accent-[#2F5E4E]"
            />
            <span>{d.syncAutoReconnectLabel}</span>
          </label>

          {requiresRemoteSyncConsent && (
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 p-3 space-y-2">
              <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {noticeBundle.consent.remoteSyncTitle}
              </div>
              <p className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed">
                {noticeBundle.consent.remoteSyncDesc}
              </p>
              {legalNoticeState?.remoteSyncConsentAt ? (
                <div className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {noticeBundle.consent.consentRecordedLabel(
                      formatFullDateTime(legalNoticeState.remoteSyncConsentAt, language)
                    )}
                  </span>
                </div>
              ) : (
                <label className="flex items-start gap-2 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                  <input
                    type="checkbox"
                    checked={remoteSyncConsentAck}
                    onChange={(e) => {
                      setRemoteSyncConsentAck(e.target.checked);
                      if (e.target.checked) setRemoteSyncConsentError(false);
                    }}
                    className="mt-0.5 accent-[#2F5E4E]"
                  />
                  <span className="text-[11.5px] leading-relaxed">
                    {noticeBundle.consent.remoteSyncCheckbox}
                  </span>
                </label>
              )}
              {remoteSyncConsentError && (
                <div className="text-[11px] text-amber-800 dark:text-amber-300">
                  {noticeBundle.consent.remoteSyncRequiredHint}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
              {syncResult.pendingCount > 0 && (
                <span>{t.sync.pendingCount(syncResult.pendingCount)} · </span>
              )}
              {syncResult.lastSyncedAt && (
                <span>
                  {d.syncLastSyncedLabel(
                    formatRelativeOrDate(syncResult.lastSyncedAt, language)
                  )}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {syncConfigSavedMsg && (
                <span className="text-[11px] text-[#2F5E4E] dark:text-[#78C4A8] flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                </span>
              )}
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium cursor-pointer"
              >
                {d.syncSaveBtn}
              </button>
            </div>
          </div>
        </form>

        {syncResult.errorMessage && (
          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{syncResult.errorMessage}</span>
          </div>
        )}

        {syncResult.conflicts.length > 0 && (
          <div className="rounded-lg bg-amber-50/80 dark:bg-amber-950/35 border border-amber-300/70 dark:border-amber-800/70 p-4 space-y-3">
            <div>
              <div className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                {d.syncConflictsTitle(syncResult.conflicts.length)}
              </div>
              <p className="text-[11px] text-amber-900/85 dark:text-amber-300/90 mt-0.5">
                {d.syncConflictsDesc}
              </p>
            </div>

            <div className="space-y-2">
              {syncResult.conflicts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                      {c.title}
                    </div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular wrap-anywhere">
                      {c.entityType} · {formatRelativeOrDate(c.localUpdatedAt, language)} vs{' '}
                      {formatRelativeOrDate(c.remoteUpdatedAt, language)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onResolveSyncConflict(c.id, 'keep_local')}
                      className="px-2.5 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] cursor-pointer"
                    >
                      {d.keepLocal}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onResolveSyncConflict(c.id, 'keep_remote')}
                      className="px-2.5 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] cursor-pointer"
                    >
                      {d.keepRemote}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onResolveSyncConflict(c.id, 'keep_both')}
                      className="px-2.5 py-1 rounded bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer"
                    >
                      {d.keepBoth}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Import Data & Restore */}
      <section
        id="data-section-import"
        className="scroll-mt-3 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 sm:p-6 space-y-3 sm:space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {d.importTitle}
            </h3>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 leading-relaxed">
              {d.importDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="flex items-center gap-1.5 self-start sm:self-auto px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{d.importBtn}</span>
          </button>
        </div>

        {importError && (
          <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 p-3 text-xs text-red-900 dark:text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{importError}</span>
          </div>
        )}

        {importReport && (
          <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 p-3 text-xs text-[#2F5E4E] dark:text-[#88C7B0] space-y-1 font-tabular">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                {d.importReport(
                  importReport.added,
                  importReport.updated,
                  importReport.skipped
                )}
              </span>
            </div>
            {importReport.secretsPreservedLocalCount > 0 && (
              <div className="text-[11px] pl-6 opacity-90">
                {d.backupSecretsPreservedNote(importReport.secretsPreservedLocalCount)}
              </div>
            )}
            <div className="text-[11px] pl-6 opacity-85">
              {d.backupModeUnchangedNote}
            </div>
          </div>
        )}

        {parsedImport && (
          <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {d.importVerifiedHeader(parsedImport.format.toUpperCase())}
              </div>
              <button
                type="button"
                onClick={() => {
                  setParsedImport(null);
                  setImportConflictReport(null);
                }}
                className="text-xs text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                {d.cancelImport}
              </button>
            </div>

            {/* Backup Manifest Metadata */}
            <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 px-3 py-2 text-[11px] text-[#5D5B55] dark:text-[#A8A49B] font-tabular">
              {parsedImport.exportedAt && (
                <span>
                  {d.backupManifestDate(
                    formatFullDateTime(new Date(parsedImport.exportedAt).getTime(), language)
                  )}
                </span>
              )}
              <span>{d.backupManifestSchema(parsedImport.schemaVersion)}</span>
              {parsedImport.appVersion && (
                <span>{d.backupManifestAppVer(parsedImport.appVersion)}</span>
              )}
              {parsedImport.sourceWorkspaceMode && (
                <span>
                  {d.backupManifestSourceMode(
                    parsedImport.sourceWorkspaceMode === 'anti_ai' ? 'Anti-AI' : 'AI'
                  )}
                </span>
              )}
              {importConflictReport && (
                <span className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {d.backupManifestConflicts(
                    importConflictReport.totalNew,
                    importConflictReport.totalConflicts
                  )}
                </span>
              )}
            </div>

            {parsedImport.includesSecrets && (
              <div className="rounded-md bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-900 p-2.5 text-[11px] text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{d.backupSecretsIncludedWarning}</span>
              </div>
            )}

            {parsedImport.unsupportedCategories.length > 0 && (
              <div className="rounded-md bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-900 p-2.5 text-[11px] text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {d.backupUnsupportedWarning(parsedImport.unsupportedCategories.join(', '))}
                </span>
              </div>
            )}

            {importConflictReport && importConflictReport.referenceWarnings.length > 0 && (
              <div className="rounded-md bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/70 p-2.5 text-[11px] text-amber-900 dark:text-amber-200 space-y-1">
                <div className="font-medium">
                  {d.backupReferenceWarningTitle(importConflictReport.referenceWarnings.length)}
                </div>
                <ul className="list-disc pl-4 space-y-0.5 opacity-90">
                  {importConflictReport.referenceWarnings.slice(0, 5).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Mode-Independent Item Selectors Across Both Modes */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
                  {d.importCanvasLabel(
                    selImportCanvas.length,
                    parsedImport.canvasItems.length
                  )}
                </div>
                {parsedImport.canvasItems.map((it) => (
                  <label key={it.id} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selImportCanvas.includes(it.id)}
                      onChange={() =>
                        toggleIdInList(it.id, selImportCanvas, setSelImportCanvas, false)
                      }
                      className="accent-[#2F5E4E]"
                    />
                    <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                      {it.title || it.fileName || it.id}
                    </span>
                  </label>
                ))}
              </div>

              {(parsedImport.creativeCanvases?.length ?? 0) > 0 && (
                <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
                    {d.importCreativeCanvasLabel(
                      selImportCreativeCanvas.length,
                      parsedImport.creativeCanvases?.length ?? 0
                    )}
                  </div>
                  {(parsedImport.creativeCanvases ?? []).map((cc) => (
                    <label key={cc.id} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selImportCreativeCanvas.includes(cc.id)}
                        onChange={() =>
                          toggleIdInList(
                            cc.id,
                            selImportCreativeCanvas,
                            setSelImportCreativeCanvas,
                            false
                          )
                        }
                        className="accent-[#2F5E4E]"
                      />
                      <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                        {cc.title}
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {parsedImport.chatThreads.length > 0 && (
                <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
                    {d.importChatLabel(
                      selImportChat.length,
                      parsedImport.chatThreads.length
                    )}
                  </div>
                  {parsedImport.chatThreads.map((th) => (
                    <label key={th.id} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selImportChat.includes(th.id)}
                        onChange={() =>
                          toggleIdInList(th.id, selImportChat, setSelImportChat, false)
                        }
                        className="accent-[#2F5E4E]"
                      />
                      <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                        {th.title}
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {parsedImport.archiveRecords.length > 0 && (
                <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
                    {d.importArchiveLabel(
                      selImportArchive.length,
                      parsedImport.archiveRecords.length
                    )}
                  </div>
                  {parsedImport.archiveRecords.map((a) => (
                    <label key={a.id} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selImportArchive.includes(a.id)}
                        onChange={() =>
                          toggleIdInList(a.id, selImportArchive, setSelImportArchive, false)
                        }
                        className="accent-[#2F5E4E]"
                      />
                      <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                        {a.title}
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {(parsedImport.creativeVersions?.length ?? 0) > 0 && (
                <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
                    {d.importVersionsLabel(parsedImport.creativeVersions?.length ?? 0)}
                  </div>
                  {(parsedImport.creativeVersions ?? []).map((v) => (
                    <label key={v.id} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selImportVersions.includes(v.id)}
                        onChange={() =>
                          toggleIdInList(v.id, selImportVersions, setSelImportVersions, false)
                        }
                        className="accent-[#2F5E4E]"
                      />
                      <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                        {v.title}
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {(parsedImport.sourceReferences?.length ?? 0) > 0 && (
                <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
                    {d.importReferencesLabel(parsedImport.sourceReferences?.length ?? 0)}
                  </div>
                  {(parsedImport.sourceReferences ?? []).map((r) => (
                    <label key={r.id} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selImportReferences.includes(r.id)}
                        onChange={() =>
                          toggleIdInList(
                            r.id,
                            selImportReferences,
                            setSelImportReferences,
                            false
                          )
                        }
                        className="accent-[#2F5E4E]"
                      />
                      <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                        {r.title || r.sourceUrl || r.id}
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {(parsedImport.researchRecords?.length ?? 0) > 0 && (
                <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
                      {t.nav.researchLibrary} ({parsedImport.researchRecords?.length ?? 0})
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setSelImportResearch((parsedImport.researchRecords ?? []).map((r) => r.id))
                        }
                        className="text-[#4C6473] dark:text-[#8EB6CC] hover:underline cursor-pointer"
                      >
                        {migrationCopy.selectAllResearch}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelImportResearch([])}
                        className="text-[#6E6C66] dark:text-[#9D9A93] hover:underline cursor-pointer"
                      >
                        {migrationCopy.deselectAllResearch}
                      </button>
                    </div>
                  </div>
                  {(parsedImport.researchRecords ?? []).map((r) => (
                    <label key={r.id} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selImportResearch.includes(r.id)}
                        onChange={() =>
                          toggleIdInList(
                            r.id,
                            selImportResearch,
                            setSelImportResearch,
                            false
                          )
                        }
                        className="accent-[#4C6473]"
                      />
                      <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                        {r.title || r.sourceUrl || r.id}
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {(parsedImport.journalEntries?.length ?? 0) > 0 && (
                <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
                    {d.importJournalLabel(parsedImport.journalEntries?.length ?? 0)}
                  </div>
                  {(parsedImport.journalEntries ?? []).map((j) => (
                    <label key={j.id} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selImportJournal.includes(j.id)}
                        onChange={() =>
                          toggleIdInList(j.id, selImportJournal, setSelImportJournal, false)
                        }
                        className="accent-[#2F5E4E]"
                      />
                      <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                        {j.title || j.id}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-tabular text-[#4F4D47] dark:text-[#C2BEB5]">
              {parsedImport.messySpaces && parsedImport.messySpaces.length > 0 && (
                <span>{d.importSpacesLabel(parsedImport.messySpaces.length)}</span>
              )}
              {(parsedImport.creativePreviews?.length || parsedImport.creativePreview) && (
                <span>
                  {d.importPreviewsLabel(
                    parsedImport.creativePreviews?.length ?? (parsedImport.creativePreview ? 1 : 0)
                  )}
                </span>
              )}
              {parsedImport.personalTemplates && parsedImport.personalTemplates.length > 0 && (
                <span>{d.importPersonalTemplatesLabel(parsedImport.personalTemplates.length)}</span>
              )}
              {parsedImport.aiSummaries && parsedImport.aiSummaries.length > 0 && (
                <span>{d.importAiSummariesLabel(parsedImport.aiSummaries.length)}</span>
              )}
              {parsedImport.messageAnnotations && parsedImport.messageAnnotations.length > 0 && (
                <span>{d.importAnnotationsLabel(parsedImport.messageAnnotations.length)}</span>
              )}
              {parsedImport.aiConnections && parsedImport.aiConnections.length > 0 && (
                <span>{d.importConnectionsLabel(parsedImport.aiConnections.length)}</span>
              )}
              {parsedImport.syncQueue && parsedImport.syncQueue.length > 0 && (
                <span>{d.importSyncQueueLabel(parsedImport.syncQueue.length)}</span>
              )}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
              {(parsedImport.creativePreviews?.length || parsedImport.creativePreview) && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                  <input
                    type="checkbox"
                    checked={importIncludePreview}
                    onChange={(e) => setImportIncludePreview(e.target.checked)}
                    className="accent-[#2F5E4E]"
                  />
                  <span>{d.importIncludePreview}</span>
                </label>
              )}
              {parsedImport.aiSummaries && parsedImport.aiSummaries.length > 0 && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                  <input
                    type="checkbox"
                    checked={importIncludeAiSummaries}
                    onChange={(e) => setImportIncludeAiSummaries(e.target.checked)}
                    className="accent-[#2F5E4E]"
                  />
                  <span>{d.importIncludeAiSummaries}</span>
                </label>
              )}
              {parsedImport.messageAnnotations && parsedImport.messageAnnotations.length > 0 && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                  <input
                    type="checkbox"
                    checked={importIncludeAnnotations}
                    onChange={(e) => setImportIncludeAnnotations(e.target.checked)}
                    className="accent-[#2F5E4E]"
                  />
                  <span>{d.importIncludeAnnotations}</span>
                </label>
              )}
              {parsedImport.syncQueue && parsedImport.syncQueue.length > 0 && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                  <input
                    type="checkbox"
                    checked={importIncludeSyncQueue}
                    onChange={(e) => setImportIncludeSyncQueue(e.target.checked)}
                    className="accent-[#2F5E4E]"
                  />
                  <span>{d.importIncludeSyncQueue}</span>
                </label>
              )}
              {(parsedImport.appearance ||
                parsedImport.appLanguage ||
                parsedImport.previewMediaMode ||
                parsedImport.versionHistoryConfig ||
                parsedImport.legalNoticeState ||
                parsedImport.syncServiceConfig ||
                parsedImport.aiConnections?.length ||
                parsedImport.aiFeatureRouting?.length) && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                  <input
                    type="checkbox"
                    checked={importIncludeSettings}
                    onChange={(e) => setImportIncludeSettings(e.target.checked)}
                    className="accent-[#2F5E4E]"
                  />
                  <span>{d.importIncludeSettings}</span>
                </label>
              )}
            </div>

            <div className="text-[11px] text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed">
              {d.backupModeUnchangedNote}
            </div>

            <div className="pt-3 border-t border-[#1E1F1C]/10 dark:border-white/10 space-y-2">
              <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {d.conflictHeading}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <label className="flex items-start gap-2 p-2.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 cursor-pointer">
                  <input
                    type="radio"
                    name="conflict_strategy"
                    checked={conflictStrategy === 'merge'}
                    onChange={() => {
                      setConflictStrategy('merge');
                      setConfirmReplaceAck(false);
                    }}
                    className="mt-0.5 accent-[#2F5E4E]"
                  />
                  <div>
                    <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {d.conflictMergeTitle}
                    </div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {d.conflictMergeDesc}
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2 p-2.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 cursor-pointer">
                  <input
                    type="radio"
                    name="conflict_strategy"
                    checked={conflictStrategy === 'skip'}
                    onChange={() => {
                      setConflictStrategy('skip');
                      setConfirmReplaceAck(false);
                    }}
                    className="mt-0.5 accent-[#2F5E4E]"
                  />
                  <div>
                    <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {d.conflictSkipTitle}
                    </div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {d.conflictSkipDesc}
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2 p-2.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 cursor-pointer">
                  <input
                    type="radio"
                    name="conflict_strategy"
                    checked={conflictStrategy === 'replace'}
                    onChange={() => setConflictStrategy('replace')}
                    className="mt-0.5 accent-[#2F5E4E]"
                  />
                  <div>
                    <div className="font-medium text-red-700 dark:text-red-400">
                      {d.conflictReplaceTitle}
                    </div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {d.conflictReplaceDesc}
                    </div>
                  </div>
                </label>
              </div>

              {conflictStrategy === 'replace' && (
                <label className="flex items-center gap-2 p-2.5 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-900 dark:text-red-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmReplaceAck}
                    onChange={(e) => setConfirmReplaceAck(e.target.checked)}
                    className="accent-red-700"
                  />
                  <span>{d.conflictReplaceAck}</span>
                </label>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={
                  importBusy ||
                  (conflictStrategy === 'replace' && !confirmReplaceAck)
                }
                onClick={() => void handleExecuteImport()}
                className="px-4 py-2 text-xs font-medium rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white disabled:opacity-40 cursor-pointer"
              >
                {importBusy ? d.importingBtn : d.executeImportBtn}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Export Data & Full Backup */}
      <section
        id="data-section-export"
        className="scroll-mt-3 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 sm:p-6 space-y-3 sm:space-y-4"
      >
        <div>
          <h3 className="text-sm sm:text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            {d.exportTitle}
          </h3>
          <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 leading-relaxed">
            {d.exportDesc}
          </p>
        </div>

        <p className="text-[11px] text-[#2F5E4E] dark:text-[#78C4A8] rounded-lg bg-[#EBF2EF]/70 dark:bg-[#22352E]/60 border border-[#2F5E4E]/20 px-3 py-2 leading-relaxed">
          {d.modeIndependentNote}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
              {d.exportScopeLabel}
            </label>
            <select
              value={exportScope}
              onChange={(e) => {
                setExportScope(e.target.value as ExportScope);
                clearOtherExportSelections('none');
              }}
              aria-label={d.exportScopeLabel}
              className="w-full px-3 py-2 rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="full">{d.exportScopeFull}</option>
              <option value="category">{d.exportScopeCategory}</option>
              <option value="selected">{d.exportScopeSelected}</option>
              <option value="single">{d.exportScopeSingle}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
              {d.exportFormatLabel}
            </label>
            <select
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
              aria-label={d.exportFormatLabel}
              className="w-full px-3 py-2 rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="zip">{d.exportFormatZip}</option>
              <option value="json">{d.exportFormatJson}</option>
              <option value="txt">{d.exportFormatTxt}</option>
            </select>
          </div>
        </div>

        {exportScope === 'full' && (
          <div className="p-3 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 text-[11.5px] text-[#4F4D47] dark:text-[#C2BEB5] space-y-2">
            <div>
              {d.fullBackupSummary(ALL_EXPORT_CATEGORIES.length, ALL_EXPORT_CATEGORIES.length)}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-tabular text-[#6E6C66] dark:text-[#9D9A93]">
              {categoryChoices.map(([cat, label, count]) => (
                <span key={cat}>
                  {label}
                  {count !== null ? ` (${count})` : ''}
                </span>
              ))}
            </div>
          </div>
        )}

        {exportScope === 'category' && (
          <div className="p-3 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 text-xs space-y-2.5">
            <div className="flex flex-wrap gap-3">
              {categoryChoices.map(([cat, label, count]) => (
                <label key={cat} className="flex items-center gap-1.5 cursor-pointer font-tabular">
                  <input
                    type="checkbox"
                    checked={exportCategories.includes(cat)}
                    onChange={() => toggleCategory(cat)}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {label}
                    {count !== null ? ` (${count})` : ''}
                  </span>
                </label>
              ))}
            </div>
            {excludedCategoryLabels.length > 0 && (
              <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                {d.selectiveExcludedNote(excludedCategoryLabels.join(', '))}
              </div>
            )}
          </div>
        )}

        {(exportScope === 'single' || exportScope === 'selected') && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {d.statSpaces}
              </div>
              {messySpaces.map((sp) => (
                <label key={sp.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportSpaces.includes(sp.id)}
                    onChange={() => {
                      if (exportScope === 'single') clearOtherExportSelections('spaces');
                      toggleIdInList(
                        sp.id,
                        selExportSpaces,
                        setSelExportSpaces,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {sp.title}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {t.nav.messySpace}
              </div>
              {canvasItems.map((it) => (
                <label key={it.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportCanvas.includes(it.id)}
                    onChange={() => {
                      if (exportScope === 'single') clearOtherExportSelections('canvas');
                      toggleIdInList(
                        it.id,
                        selExportCanvas,
                        setSelExportCanvas,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {it.title || it.fileName || it.id}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {t.nav.creativeCanvas}
              </div>
              {creativeCanvases.map((cc) => (
                <label key={cc.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportCreativeCanvas.includes(cc.id)}
                    onChange={() => {
                      if (exportScope === 'single') {
                        clearOtherExportSelections('creative_canvas');
                      }
                      toggleIdInList(
                        cc.id,
                        selExportCreativeCanvas,
                        setSelExportCreativeCanvas,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {cc.title}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {t.nav.creativePreview}
              </div>
              {creativePreviews.map((pv) => (
                <label key={pv.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportPreviews.includes(pv.id)}
                    onChange={() => {
                      if (exportScope === 'single') clearOtherExportSelections('previews');
                      toggleIdInList(
                        pv.id,
                        selExportPreviews,
                        setSelExportPreviews,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {pv.conceptTitle || pv.id}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {d.catPersonalTemplates}
              </div>
              {personalTemplates.map((tp) => (
                <label key={tp.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportPersonalTemplates.includes(tp.id)}
                    onChange={() => {
                      if (exportScope === 'single') {
                        clearOtherExportSelections('personal_templates');
                      }
                      toggleIdInList(
                        tp.id,
                        selExportPersonalTemplates,
                        setSelExportPersonalTemplates,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {tp.title}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {t.nav.chatWithBuddies}
              </div>
              {chatThreads.map((th) => (
                <label key={th.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportChat.includes(th.id)}
                    onChange={() => {
                      if (exportScope === 'single') clearOtherExportSelections('chat');
                      toggleIdInList(
                        th.id,
                        selExportChat,
                        setSelExportChat,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {th.title}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {t.nav.archive}
              </div>
              {archiveRecords.map((a) => (
                <label key={a.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportArchive.includes(a.id)}
                    onChange={() => {
                      if (exportScope === 'single') clearOtherExportSelections('archive');
                      toggleIdInList(
                        a.id,
                        selExportArchive,
                        setSelExportArchive,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {a.title}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {t.nav.versions}
              </div>
              {creativeVersions.map((v) => (
                <label key={v.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportVersions.includes(v.id)}
                    onChange={() => {
                      if (exportScope === 'single') clearOtherExportSelections('versions');
                      toggleIdInList(
                        v.id,
                        selExportVersions,
                        setSelExportVersions,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {v.title}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {t.nav.references}
              </div>
              {sourceReferences.map((r) => (
                <label key={r.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportReferences.includes(r.id)}
                    onChange={() => {
                      if (exportScope === 'single') clearOtherExportSelections('references');
                      toggleIdInList(
                        r.id,
                        selExportReferences,
                        setSelExportReferences,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {r.title || r.sourceUrl || r.id}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {t.nav.researchLibrary}
                </div>
                {exportScope !== 'single' && researchRecords.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSelExportResearch(researchRecords.map((r) => r.id))}
                      className="text-[#4C6473] dark:text-[#8EB6CC] hover:underline cursor-pointer"
                    >
                      {migrationCopy.selectAllResearch}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelExportResearch([])}
                      className="text-[#6E6C66] dark:text-[#9D9A93] hover:underline cursor-pointer"
                    >
                      {migrationCopy.deselectAllResearch}
                    </button>
                  </div>
                )}
              </div>
              {researchRecords.map((r) => (
                <label key={r.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportResearch.includes(r.id)}
                    onChange={() => {
                      if (exportScope === 'single') clearOtherExportSelections('research_library');
                      toggleIdInList(
                        r.id,
                        selExportResearch,
                        setSelExportResearch,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#4C6473]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {r.title || r.sourceUrl || r.id}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {t.nav.journal}
              </div>
              {journalEntries.map((j) => (
                <label key={j.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportJournal.includes(j.id)}
                    onChange={() => {
                      if (exportScope === 'single') clearOtherExportSelections('journal');
                      toggleIdInList(
                        j.id,
                        selExportJournal,
                        setSelExportJournal,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {j.title || j.id}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Explicit Opt-in Credential Export Safeguard */}
        {exportFormat !== 'txt' &&
          (exportScope === 'full' ||
            (exportScope === 'category' && exportCategories.includes('settings'))) && (
          <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 p-3 space-y-2 text-xs">
            <label className="flex items-start gap-2 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
              <input
                type="checkbox"
                checked={exportIncludeSecrets}
                onChange={(e) => setExportIncludeSecrets(e.target.checked)}
                className="mt-0.5 accent-amber-700"
              />
              <span>{d.includeSecretsLabel}</span>
            </label>
            {exportIncludeSecrets ? (
              <div className="flex items-start gap-2 rounded-md bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-900 p-2 text-[11px] text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{d.includeSecretsWarning}</span>
              </div>
            ) : (
              <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] pl-5">
                {d.secretsRedactedNote}
              </div>
            )}
          </div>
        )}

        <div className="pt-1 sm:pt-2">
          <button
            type="button"
            disabled={
              exportBusy ||
              ((exportScope === 'single' || exportScope === 'selected') &&
                totalExportSelectedCount === 0) ||
              (exportScope === 'category' && exportCategories.length === 0)
            }
            onClick={() => void handleRunExport()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportBusy ? d.exportingBtn : d.exportBtn}</span>
          </button>
        </div>
      </section>

      {/* Clear Workspace Data & Reset (Safely Separated Entry Point) */}
      <section
        id="data-section-clear"
        className="scroll-mt-3 rounded-xl bg-white dark:bg-[#232421] border border-red-700/18 dark:border-red-500/25 p-3.5 sm:p-6 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 shrink-0 text-red-700 dark:text-red-400" />
              <h3 className="text-sm sm:text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {d.clearData.modalTitle}
              </h3>
            </div>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1 leading-relaxed">
              {d.clearData.modalSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!confirmReset ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setClearFeedbackMsg(null);
                    setClearModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3.5 py-2 text-xs font-medium rounded-lg border border-red-700/30 dark:border-red-500/35 bg-red-50/70 dark:bg-red-950/25 text-red-800 dark:text-red-300 hover:bg-red-100/80 dark:hover:bg-red-950/45 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{d.clearDataBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 text-xs rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>{d.resetBtn}</span>
                </button>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-red-800 dark:text-red-300">
                  {d.resetConfirmPrompt}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void onResetDemoData();
                    setConfirmReset(false);
                  }}
                  className="px-2.5 py-1.5 rounded bg-red-700 text-white cursor-pointer"
                >
                  {d.resetConfirmBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1.5 rounded bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 cursor-pointer"
                >
                  {d.resetCancelBtn}
                </button>
              </div>
            )}
          </div>
        </div>

        {clearFeedbackMsg && (
          <div className="rounded-lg bg-[#2F5E4E]/10 dark:bg-[#78C4A8]/15 border border-[#2F5E4E]/25 dark:border-[#78C4A8]/25 px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#2F5E4E] dark:text-[#9FD8C2]">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{clearFeedbackMsg}</span>
          </div>
        )}
      </section>

      <ClearDataModal
        open={clearModalOpen}
        workspaceMode={workspaceMode}
        messySpaces={messySpaces}
        canvasItems={canvasItems}
        creativeCanvases={creativeCanvases}
        creativePreviews={creativePreviews}
        aiSummariesCount={aiSummariesCount}
        personalTemplates={personalTemplates}
        chatThreads={chatThreads}
        archiveRecords={archiveRecords}
        creativeVersions={creativeVersions}
        sourceReferences={sourceReferences}
        researchRecords={researchRecords}
        journalEntries={journalEntries}
        onClose={() => setClearModalOpen(false)}
        onCleared={async (report: ClearDataReport) => {
          await onDataChanged();
          setClearFeedbackMsg(
            report.mode === 'all'
              ? d.clearData.successAll(report.totalDeleted)
              : d.clearData.successFeature(report.totalDeleted)
          );
        }}
      />
    </div>
  );
};
