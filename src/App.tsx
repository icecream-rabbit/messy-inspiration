import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Menu, MessageSquare, PanelRightOpen, WifiOff, X } from 'lucide-react';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  AppLanguage,
  AppearanceMode,
  ArchiveFolder,
  ArchiveProject,
  ArchiveRecord,
  ArchiveTag,
  BuddyRequestProgress,
  CanvasItem,
  CanvasItemType,
  ChatAttachment,
  ChatFolder,
  ChatMessage,
  ChatTag,
  ChatThread,
  CreativeCanvasDoc,
  CreativeFragment,
  CreativeJournalEntry,
  CreativePreviewData,
  CreativeVersionSnapshot,
  LegalNoticeDocId,
  LegalNoticeState,
  MessageAnnotation,
  MessySpaceDoc,
  MigrationBatchRecord,
  NavigationView,
  PersonalTemplateDoc,
  PreviewMediaDisplayMode,
  RecentActivityItem,
  ReferenceAssetRecord,
  ResearchRecord,
  SearchHit,
  SettingsSection,
  SourceReferenceRecord,
  StorageHealthInfo,
  VersionHistoryConfig,
  VersionTargetKind,
  WorkspaceMode,
} from './types/models';
import {
  MessySpaceHistoryState,
  breakHistoryCoalesce,
  createMessySpaceHistory,
  dropLastSnapshotIfUnchanged,
  getHistoryCounts,
  pushHistorySnapshot,
  redoMessySpace,
  undoMessySpace,
} from './services/messySpaceHistory';
import {
  deleteAiConnectionProfile,
  deleteAiSummary,
  deleteArchiveRecord,
  deleteCanvasItem,
  deleteChatThread,
  deleteCreativeCanvas,
  deleteCreativePreview,
  deleteCreativeVersionSnapshot,
  deleteJournalEntry,
  deleteMessageAnnotation,
  deleteMessySpace,
  deletePersonalTemplate,
  deleteReferenceAssetsBatch,
  deleteResearchRecordsBatch,
  deleteSourceReference,
  deleteSourceReferencesBatch,
  applyWorkspaceMigrationAtomic,
  estimateLocalStorageHealth,
  getAllReferenceAssets,
  getAllResearchRecords,
  getAllSourceReferences,
  getMigrationBatches,
  hasReferenceAsset,
  getSyncServiceConfig,
  initializeWorkspaceStorage,
  requestPersistentStorage,
  resetToDemoDataExplicit,
  saveAiConnectionProfile,
  saveAiFeatureRouting,
  saveAiSummary,
  saveAppLanguage,
  saveAppearanceMode,
  saveArchiveFolders,
  saveArchiveProjects,
  saveArchiveRecord,
  saveArchiveTags,
  saveCanvasItem,
  saveChatFolders,
  saveChatTags,
  saveChatThread,
  saveCreativeCanvas,
  saveCreativePreview,
  saveCreativeVersionSnapshot,
  saveJournalEntry,
  saveLegalNoticeState,
  saveMessageAnnotation,
  saveMessySpace,
  saveMigrationBatches,
  savePersonalTemplate,
  savePreviewMediaMode,
  saveReferenceAsset,
  saveReferenceAssetsBatch,
  saveResearchRecord,
  saveResearchRecordsBatch,
  saveSourceReference,
  saveSourceReferencesBatch,
  saveVersionHistoryConfig,
  saveWorkspaceModePreference,
  syncDemoRecordsForLanguage,
  writeLocalActiveId,
} from './services/db';
import {
  CURRENT_NOTICE_VERSION,
  readCachedLegalNoticeState,
} from './services/legalNotices';
import { resolveAndAssignArchiveProjects } from './services/archiveProjectResolver';
import {
  getHtmlLangTag,
  getIntlLocale,
  isSupportedLanguage,
  suggestInitialLanguageFromBrowser,
} from './utils/formatters';
import {
  resolveInitialWorkspaceMode,
  setRuntimeWorkspaceMode,
} from './services/workspaceMode';
import {
  serializeCanvasItemSnapshot,
  serializeCreativeCanvasSnapshot,
  serializeCreativePreviewSnapshot,
} from './utils/textDiff';
import {
  checkBuddyConnectionAvailability,
  generateBuddyResponse,
  getBuddyPermissionSummary,
} from './services/aiBuddyService';
import { DEFAULT_BUDDY_ID } from './services/buddyContextService';
import {
  getEffectiveSyncStatus,
  resolveSyncConflict,
  runSyncCycle,
  SyncCycleResult,
} from './services/syncEngine';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { SyncStatusBadge } from './components/layout/SyncStatusBadge';
import { MessySpace } from './components/space/MessySpace';
import { CreativeCanvasView } from './components/canvas/CreativeCanvasView';
import { ChatPanel } from './components/chat/ChatPanel';
import { AiArchiveView } from './components/archive/AiArchiveView';
import { CreativePreviewView } from './components/preview/CreativePreviewView';
import { CreativeVersionHistoryView } from './components/versions/CreativeVersionHistoryView';
import { SourceReferenceTrackerView } from './components/references/SourceReferenceTrackerView';
import { ResearchLibraryView } from './components/research/ResearchLibraryView';
import { CreativeProcessJournalView } from './components/journal/CreativeProcessJournalView';
import { WelcomeNoticeModal } from './components/notices/WelcomeNoticeModal';
import { SettingsView } from './components/settings/SettingsView';

function readInitialCachedTheme(): AppearanceMode {
  try {
    const cached = localStorage.getItem('messy_inspiration_theme');
    if (cached === 'light' || cached === 'dark' || cached === 'system') {
      return cached;
    }
  } catch {
    // Ignore storage read issues
  }
  return 'system';
}

function readInitialCachedLanguage(): AppLanguage {
  try {
    const cached = localStorage.getItem('messy_inspiration_lang');
    if (isSupportedLanguage(cached)) {
      return cached;
    }
  } catch {
    // Ignore storage read issues
  }
  return suggestInitialLanguageFromBrowser();
}

function readInitialRightChatOpen(): boolean {
  if (typeof window === 'undefined') return true;
  return window.innerWidth >= 1024;
}

function readInitialCachedPreviewMediaMode(): PreviewMediaDisplayMode {
  try {
    const cached = localStorage.getItem('messy_preview_media_mode');
    if (cached === 'album' || cached === 'captions') {
      return cached;
    }
  } catch {
    // Ignore storage read issues
  }
  return 'captions';
}

const ARCHIVE_TAG_COLORS = [
  '#2F5E4E',
  '#4C6473',
  '#8C6D3F',
  '#6E5A7A',
  '#8A5248',
  '#3B6B68',
];

interface WorkspaceShellProps {
  onSyncLanguageFromDb: (lang: AppLanguage) => void;
}

const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  onSyncLanguageFromDb,
}) => {
  const { language, t } = useI18n();
  const [isLoading, setIsLoading] = useState(true);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(
    () => resolveInitialWorkspaceMode().mode
  );
  const [activeView, setActiveView] = useState<NavigationView>('messy_space');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [rightChatOpen, setRightChatOpen] = useState(readInitialRightChatOpen);
  const [appearance, setAppearance] = useState<AppearanceMode>(
    readInitialCachedTheme
  );

  const isOnline = useOnlineStatus();
  const [messySpaces, setMessySpaces] = useState<MessySpaceDoc[]>([]);
  const [activeSpaceId, setActiveSpaceId] = useState<string>('');
  const [canvasItems, setCanvasItems] = useState<CanvasItem[]>([]);
  const canvasItemsRef = useRef<CanvasItem[]>(canvasItems);
  canvasItemsRef.current = canvasItems;
  const spaceHistoryRef = useRef<MessySpaceHistoryState>(createMessySpaceHistory());
  const [spaceHistoryCounts, setSpaceHistoryCounts] = useState({
    canUndo: false,
    canRedo: false,
  });
  const [spaceUndoRedoNotice, setSpaceUndoRedoNotice] = useState<string | null>(null);
  const spaceNoticeTimerRef = useRef<number | null>(null);
  const [creativeCanvases, setCreativeCanvases] = useState<CreativeCanvasDoc[]>([]);
  const [activeCreativeCanvasId, setActiveCreativeCanvasId] = useState<string>('');
  const [chatThreads, setChatThreads] = useState<ChatThread[]>([]);
  const [chatFolders, setChatFolders] = useState<ChatFolder[]>([]);
  const [chatTags, setChatTags] = useState<ChatTag[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('');
  const [archiveRecords, setArchiveRecords] = useState<ArchiveRecord[]>([]);
  const [archiveProjects, setArchiveProjects] = useState<ArchiveProject[]>([]);
  const archiveProjectsRef = useRef<ArchiveProject[]>(archiveProjects);
  archiveProjectsRef.current = archiveProjects;
  const [archiveFolders, setArchiveFolders] = useState<ArchiveFolder[]>([]);
  const [archiveTags, setArchiveTags] = useState<ArchiveTag[]>([]);
  const [selectedArchiveId, setSelectedArchiveId] = useState<string | null>(null);
  const [creativePreviews, setCreativePreviews] = useState<CreativePreviewData[]>([]);
  const [activePreviewId, setActivePreviewId] = useState<string>('');
  const [personalTemplates, setPersonalTemplates] = useState<PersonalTemplateDoc[]>([]);
  const [previewMediaMode, setPreviewMediaMode] = useState<PreviewMediaDisplayMode>(
    readInitialCachedPreviewMediaMode
  );
  const [aiSummaries, setAiSummaries] = useState<AiSummaryRecord[]>([]);
  const [aiConnections, setAiConnections] = useState<AiConnectionProfile[]>([]);
  const [aiFeatureRouting, setAiFeatureRouting] = useState<AiFeatureRouting[]>([]);
  const [messageAnnotations, setMessageAnnotations] = useState<MessageAnnotation[]>([]);
  const [creativeVersions, setCreativeVersions] = useState<CreativeVersionSnapshot[]>([]);
  const [versionHistoryConfig, setVersionHistoryConfig] = useState<VersionHistoryConfig>({
    autoSnapshotEnabled: false,
    triggerMode: 'on_significant_edit',
    intervalMinutes: 5,
    maxAutoSnapshots: 20,
  });
  const [sourceReferences, setSourceReferences] = useState<SourceReferenceRecord[]>([]);
  const [referenceAssets, setReferenceAssets] = useState<ReferenceAssetRecord[]>([]);
  const [researchRecords, setResearchRecords] = useState<ResearchRecord[]>([]);
  const [migrationBatches, setMigrationBatches] = useState<MigrationBatchRecord[]>([]);
  const [journalEntries, setJournalEntries] = useState<CreativeJournalEntry[]>([]);
  const [defaultSettingsSection, setDefaultSettingsSection] =
    useState<SettingsSection>('appearance');
  const [defaultNoticeDoc, setDefaultNoticeDoc] =
    useState<LegalNoticeDocId>('privacy');
  const [settingsSectionJumpNonce, setSettingsSectionJumpNonce] = useState(0);
  const [legalNoticeState, setLegalNoticeState] = useState<LegalNoticeState | null>(
    readCachedLegalNoticeState
  );
  const [welcomeModalOpen, setWelcomeModalOpen] = useState(false);

  const [syncResult, setSyncResult] = useState<SyncCycleResult>(() => ({
    state: isOnline ? 'saved_locally' : 'offline',
    pendingCount: 0,
    conflicts: [],
  }));
  const [storageHealth, setStorageHealth] = useState<StorageHealthInfo>({
    usedBytes: 0,
    quotaBytes: 0,
    usageRatio: 0,
    isLowSpace: false,
  });
  const [quotaErrorAlert, setQuotaErrorAlert] = useState(false);
  const [lowSpaceDismissed, setLowSpaceDismissed] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedCanvasId, setHighlightedCanvasId] = useState<string | null>(null);
  const [highlightedVersionId, setHighlightedVersionId] = useState<string | null>(null);
  const [highlightedJournalId, setHighlightedJournalId] = useState<string | null>(null);
  const [archiveJumpNonce, setArchiveJumpNonce] = useState(0);
  const [chatPrefill, setChatPrefill] = useState<string>('');
  const [pendingBuddyThreads, setPendingBuddyThreads] = useState<Record<string, boolean>>({});
  const [buddyProgressByThread, setBuddyProgressByThread] = useState<
    Record<string, BuddyRequestProgress>
  >({});
  const pendingBuddyThreadsRef = useRef<Record<string, boolean>>({});
  const buddyAbortControllersRef = useRef<Record<string, AbortController>>({});
  const buddyRequestTokensRef = useRef<Record<string, string>>({});

  const cancelBuddyThreadRequest = useCallback((threadId: string) => {
    const ctrl = buddyAbortControllersRef.current[threadId];
    if (ctrl) {
      ctrl.abort();
      delete buddyAbortControllersRef.current[threadId];
    }
    delete buddyRequestTokensRef.current[threadId];
    delete pendingBuddyThreadsRef.current[threadId];
    setPendingBuddyThreads((prev) => {
      if (!prev[threadId]) return prev;
      const next = { ...prev };
      delete next[threadId];
      return next;
    });
    setBuddyProgressByThread((prev) => {
      if (!prev[threadId]) return prev;
      const next = { ...prev };
      delete next[threadId];
      return next;
    });
  }, []);

  const cancelAllBuddyRequests = useCallback(() => {
    Object.values(buddyAbortControllersRef.current).forEach((ctrl) => ctrl.abort());
    buddyAbortControllersRef.current = {};
    buddyRequestTokensRef.current = {};
    pendingBuddyThreadsRef.current = {};
    setPendingBuddyThreads({});
    setBuddyProgressByThread({});
  }, []);

  const quickImageInputRef = useRef<HTMLInputElement>(null);
  const quickDocInputRef = useRef<HTMLInputElement>(null);
  const syncedLangRef = useRef<AppLanguage | null>(null);
  const latestWorkspaceRef = useRef({
    messySpaces,
    canvasItems,
    creativeCanvases,
    chatThreads,
    archiveRecords,
    creativePreviews,
    aiConnections,
    aiFeatureRouting,
  });
  latestWorkspaceRef.current = {
    messySpaces,
    canvasItems,
    creativeCanvases,
    chatThreads,
    archiveRecords,
    creativePreviews,
    aiConnections,
    aiFeatureRouting,
  };

  const activeCreativePreview = useMemo(
    () =>
      creativePreviews.find((p) => p.id === activePreviewId) ??
      creativePreviews[0] ??
      null,
    [creativePreviews, activePreviewId]
  );

  const activeSpaceCanvasItems = useMemo(() => {
    if (!activeSpaceId) return [];
    const fallbackId = messySpaces[0]?.id ?? '';
    return canvasItems.filter((it) => (it.spaceId ?? fallbackId) === activeSpaceId);
  }, [canvasItems, activeSpaceId, messySpaces]);

  // Apply Appearance Mode (Light / Dark / System Default) to document root
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const isDark =
        appearance === 'dark' || (appearance === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', isDark);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [appearance]);

  // Sync HTML lang attribute and document title with selected language
  useEffect(() => {
    document.documentElement.lang = getHtmlLangTag(language);
    document.title = `${t.app.name} — ${t.app.tagline}`;
  }, [language, t.app.name, t.app.tagline]);

  const refreshStorageHealth = useCallback(async () => {
    const info = await estimateLocalStorageHealth();
    setStorageHealth(info);
  }, []);

  const refreshSyncStatus = useCallback(async () => {
    const status = await getEffectiveSyncStatus(isOnline);
    setSyncResult(status);
  }, [isOnline]);

  const handleTriggerSyncNow = useCallback(async () => {
    setSyncResult((prev) => ({ ...prev, state: 'syncing' }));
    const result = await runSyncCycle();
    setSyncResult(result);
    if (result.state === 'synced') {
      const fresh = await initializeWorkspaceStorage(readInitialCachedLanguage());
      setMessySpaces(fresh.messySpaces);
      setCanvasItems(fresh.canvasItems);
      setCreativeCanvases(fresh.creativeCanvases);
      setChatThreads(fresh.chatThreads);
      setArchiveRecords(fresh.archiveRecords);
      setCreativePreviews(fresh.creativePreviews);
      setMessageAnnotations(fresh.messageAnnotations);
    }
  }, []);

  const handleResolveSyncConflict = useCallback(
    async (
      conflictId: string,
      resolution: 'keep_local' | 'keep_remote' | 'keep_both'
    ) => {
      const remaining = await resolveSyncConflict(conflictId, resolution);
      setSyncResult((prev) => ({ ...prev, conflicts: remaining }));
      const fresh = await initializeWorkspaceStorage(readInitialCachedLanguage());
      setMessySpaces(fresh.messySpaces);
      setCanvasItems(fresh.canvasItems);
      setCreativeCanvases(fresh.creativeCanvases);
      setChatThreads(fresh.chatThreads);
      setArchiveRecords(fresh.archiveRecords);
      setCreativePreviews(fresh.creativePreviews);
      setMessageAnnotations(fresh.messageAnnotations);
    },
    []
  );

  const handleRequestPersistentStorage = useCallback(async () => {
    await requestPersistentStorage();
    await refreshStorageHealth();
  }, [refreshStorageHealth]);

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await initializeWorkspaceStorage(readInitialCachedLanguage());
      setMessySpaces(data.messySpaces);
      setActiveSpaceId((prev) =>
        data.messySpaces.some((sp) => sp.id === prev) ? prev : data.activeSpaceId
      );
      setCanvasItems(data.canvasItems);
      setCreativeCanvases(data.creativeCanvases);
      setActiveCreativeCanvasId((prev) =>
        data.creativeCanvases.some((cc) => cc.id === prev)
          ? prev
          : data.activeCreativeCanvasId
      );
      setChatThreads(data.chatThreads);
      setChatFolders(data.chatFolders);
      setChatTags(data.chatTags);
      setActiveThreadId((prev) =>
        data.chatThreads.some((th) => th.id === prev)
          ? prev
          : data.chatThreads[0]?.id ?? ''
      );
      setArchiveRecords(data.archiveRecords);
      setArchiveProjects(data.archiveProjects);
      setArchiveFolders(data.archiveFolders);
      setArchiveTags(data.archiveTags);
      setSelectedArchiveId((prev) =>
        data.archiveRecords.some((a) => a.id === prev)
          ? prev
          : data.archiveRecords[0]?.id ?? null
      );
      setCreativePreviews(data.creativePreviews);
      setActivePreviewId((prev) =>
        data.creativePreviews.some((pv) => pv.id === prev) ? prev : data.activePreviewId
      );
      setPersonalTemplates(data.personalTemplates);
      setPreviewMediaMode(data.previewMediaMode);
      setAiSummaries(data.aiSummaries);
      setAiConnections(data.aiConnections);
      setAiFeatureRouting(data.aiFeatureRouting);
      setMessageAnnotations(data.messageAnnotations);
      setCreativeVersions(data.creativeVersions);
      setVersionHistoryConfig(data.versionHistoryConfig);
      setSourceReferences(data.sourceReferences);
      setReferenceAssets(data.referenceAssets);
      setResearchRecords(data.researchRecords);
      setMigrationBatches(await getMigrationBatches());
      setJournalEntries(data.journalEntries);
      setWorkspaceMode(data.workspaceMode);
      setRuntimeWorkspaceMode(data.workspaceMode);
      setAppearance(data.appearance);
      setLegalNoticeState(data.legalNoticeState);
      if (
        !data.legalNoticeState?.welcomeDismissedAt ||
        data.legalNoticeState.noticeVersion !== CURRENT_NOTICE_VERSION
      ) {
        setWelcomeModalOpen(true);
      }
      syncedLangRef.current = data.appLanguage;
      onSyncLanguageFromDb(data.appLanguage);
      await refreshStorageHealth();
      await refreshSyncStatus();
    } finally {
      setIsLoading(false);
    }
  }, [onSyncLanguageFromDb, refreshStorageHealth, refreshSyncStatus]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Listen to storage quota errors and sync queue updates
  useEffect(() => {
    const onQueueUpdated = () => {
      void refreshSyncStatus();
      void refreshStorageHealth();
    };
    const onQuotaError = () => {
      setQuotaErrorAlert(true);
      void refreshStorageHealth();
    };
    window.addEventListener('messy-sync-queue-updated', onQueueUpdated);
    window.addEventListener('messy-storage-quota-error', onQuotaError);
    return () => {
      window.removeEventListener('messy-sync-queue-updated', onQueueUpdated);
      window.removeEventListener('messy-storage-quota-error', onQuotaError);
    };
  }, [refreshSyncStatus, refreshStorageHealth]);

  // Auto-sync when connectivity restores (if user configured & enabled sync endpoint)
  useEffect(() => {
    if (!isOnline) {
      void refreshSyncStatus();
      return;
    }
    void getSyncServiceConfig().then((cfg) => {
      if (cfg.enabled && cfg.endpointUrl.trim() && cfg.autoSyncOnReconnect) {
        void handleTriggerSyncNow();
      } else {
        void refreshSyncStatus();
      }
    });
  }, [isOnline, handleTriggerSyncNow, refreshSyncStatus]);

  // Re-localize unmodified demo records smoothly when user switches interface language
  useEffect(() => {
    if (isLoading || syncedLangRef.current === language) return;
    let cancelled = false;
    const targetLanguage = language;
    const snapshot = latestWorkspaceRef.current;

    void syncDemoRecordsForLanguage({
      language: targetLanguage,
      messySpaces: snapshot.messySpaces,
      canvasItems: snapshot.canvasItems,
      creativeCanvases: snapshot.creativeCanvases,
      chatThreads: snapshot.chatThreads,
      archiveRecords: snapshot.archiveRecords,
      creativePreviews: snapshot.creativePreviews,
      aiConnections: snapshot.aiConnections,
      aiFeatureRouting: snapshot.aiFeatureRouting,
    }).then((synced) => {
      if (cancelled) return;
      syncedLangRef.current = targetLanguage;

      const spacesById = new Map(synced.messySpaces.map((sp) => [sp.id, sp]));
      setMessySpaces((prev) =>
        prev.map((existing) =>
          existing.origin === 'user' || existing.origin === 'imported'
            ? existing
            : (spacesById.get(existing.id) ?? existing)
        )
      );

      const canvasById = new Map(synced.canvasItems.map((it) => [it.id, it]));
      setCanvasItems((prev) =>
        prev
          .map((existing) =>
            existing.origin === 'user' || existing.origin === 'imported'
              ? existing
              : (canvasById.get(existing.id) ?? existing)
          )
          .sort((a, b) => a.zIndex - b.zIndex)
      );

      const ccById = new Map(synced.creativeCanvases.map((cc) => [cc.id, cc]));
      setCreativeCanvases((prev) =>
        prev
          .map((existing) =>
            existing.origin === 'user' || existing.origin === 'imported'
              ? existing
              : (ccById.get(existing.id) ?? existing)
          )
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );

      const threadsById = new Map(synced.chatThreads.map((th) => [th.id, th]));
      setChatThreads((prev) =>
        prev
          .map((existing) =>
            existing.origin === 'user'
              ? existing
              : (threadsById.get(existing.id) ?? existing)
          )
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );

      const archiveById = new Map(synced.archiveRecords.map((ar) => [ar.id, ar]));
      setArchiveRecords((prev) =>
        prev
          .map((existing) =>
            existing.origin === 'imported' || existing.origin === 'user'
              ? existing
              : (archiveById.get(existing.id) ?? existing)
          )
          .sort((a, b) => b.createdAt - a.createdAt)
      );

      const previewById = new Map(synced.creativePreviews.map((pv) => [pv.id, pv]));
      setCreativePreviews((prev) =>
        prev.map((existing) =>
          existing.origin === 'user' || existing.origin === 'imported'
            ? existing
            : (previewById.get(existing.id) ?? existing)
        )
      );

      const connById = new Map(synced.aiConnections.map((c) => [c.id, c]));
      setAiConnections((prev) =>
        prev.map((existing) =>
          existing.origin === 'user'
            ? existing
            : (connById.get(existing.id) ?? existing)
        )
      );
      setAiFeatureRouting(synced.aiFeatureRouting);
    });

    return () => {
      cancelled = true;
    };
  }, [language, isLoading]);

  const handleChangeAppearance = useCallback((mode: AppearanceMode) => {
    setAppearance(mode);
    void saveAppearanceMode(mode);
  }, []);

  const handleUpdateLegalNoticeState = useCallback(
    async (patch: Partial<LegalNoticeState>) => {
      const next: LegalNoticeState = {
        ...(legalNoticeState ?? { noticeVersion: CURRENT_NOTICE_VERSION }),
        ...patch,
        noticeVersion: patch.noticeVersion ?? CURRENT_NOTICE_VERSION,
      };
      setLegalNoticeState(next);
      await saveLegalNoticeState(next);
    },
    [legalNoticeState]
  );

  const handleDismissWelcomeNotice = useCallback(() => {
    setWelcomeModalOpen(false);
    void handleUpdateLegalNoticeState({
      noticeVersion: CURRENT_NOTICE_VERSION,
      welcomeDismissedAt: Date.now(),
    });
  }, [handleUpdateLegalNoticeState]);

  // Messy Space Multi-Space Handlers
  const handleSelectSpace = useCallback((spaceId: string) => {
    setActiveSpaceId(spaceId);
    writeLocalActiveId('messy_space', spaceId);
  }, []);

  const handleCreateSpace = useCallback(
    (title: string): string => {
      const now = Date.now();
      const space: MessySpaceDoc = {
        id: `space_${now}_${Math.random().toString(36).slice(2, 6)}`,
        title: title.trim() || t.space.spaceUntitledFallback,
        createdAt: now,
        updatedAt: now,
        origin: 'user',
      };
      setMessySpaces((prev) => [...prev, space]);
      setActiveSpaceId(space.id);
      writeLocalActiveId('messy_space', space.id);
      void saveMessySpace(space);
      return space.id;
    },
    [t.space.spaceUntitledFallback]
  );

  const handleRenameSpace = useCallback((spaceId: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const now = Date.now();
    setMessySpaces((prev) =>
      prev.map((sp) => {
        if (sp.id !== spaceId) return sp;
        const updated: MessySpaceDoc = {
          ...sp,
          title: trimmed,
          origin: sp.origin === 'demo' ? 'user' : sp.origin,
          updatedAt: now,
        };
        void saveMessySpace(updated);
        return updated;
      })
    );
  }, []);

  const handleDeleteSpace = useCallback(
    (spaceId: string) => {
      const remainingSpaces = messySpaces.filter((sp) => sp.id !== spaceId);
      setMessySpaces(remainingSpaces);
      if (activeSpaceId === spaceId) {
        const nextId = remainingSpaces[0]?.id ?? '';
        setActiveSpaceId(nextId);
        writeLocalActiveId('messy_space', nextId);
      }
      void deleteMessySpace(spaceId);

      // Delete only items belonging to the deleted Messy Space
      const removedItemIds = canvasItems
        .filter((it) => it.spaceId === spaceId)
        .map((it) => it.id);
      if (removedItemIds.length > 0) {
        const removeSet = new Set(removedItemIds);
        setCanvasItems((prev) => prev.filter((it) => !removeSet.has(it.id)));
        removedItemIds.forEach((id) => {
          void deleteCanvasItem(id);
        });
      }
      // Reset history so deleted space items cannot reappear as orphaned records
      spaceHistoryRef.current = createMessySpaceHistory();
      setSpaceHistoryCounts({ canUndo: false, canRedo: false });
    },
    [messySpaces, activeSpaceId, canvasItems]
  );

  // Messy Space History Helpers
  const syncSpaceHistoryCounts = useCallback(() => {
    const counts = getHistoryCounts(spaceHistoryRef.current);
    setSpaceHistoryCounts({ canUndo: counts.canUndo, canRedo: counts.canRedo });
  }, []);

  const flashSpaceHistoryNotice = useCallback((message: string) => {
    setSpaceUndoRedoNotice(message);
    if (spaceNoticeTimerRef.current !== null) {
      window.clearTimeout(spaceNoticeTimerRef.current);
    }
    spaceNoticeTimerRef.current = window.setTimeout(() => {
      setSpaceUndoRedoNotice(null);
      spaceNoticeTimerRef.current = null;
    }, 1800);
  }, []);

  const handleBreakSpaceCoalesce = useCallback(() => {
    spaceHistoryRef.current = breakHistoryCoalesce(spaceHistoryRef.current);
  }, []);

  const handleBeginSpaceInteraction = useCallback(
    (label?: string) => {
      spaceHistoryRef.current = pushHistorySnapshot(
        spaceHistoryRef.current,
        canvasItemsRef.current,
        { label }
      );
      syncSpaceHistoryCounts();
    },
    [syncSpaceHistoryCounts]
  );

  const handleEndSpaceInteraction = useCallback(() => {
    spaceHistoryRef.current = dropLastSnapshotIfUnchanged(
      spaceHistoryRef.current,
      canvasItemsRef.current
    );
    syncSpaceHistoryCounts();
  }, [syncSpaceHistoryCounts]);

  const handleUndoMessySpace = useCallback(() => {
    const result = undoMessySpace(spaceHistoryRef.current, canvasItemsRef.current);
    if (!result) return;
    spaceHistoryRef.current = result.state;
    canvasItemsRef.current = result.items;
    setCanvasItems(result.items);
    result.diff.toSave.forEach((it) => {
      void saveCanvasItem(it);
    });
    result.diff.toDeleteIds.forEach((id) => {
      void deleteCanvasItem(id);
    });
    syncSpaceHistoryCounts();
    flashSpaceHistoryNotice(t.space.undoneNotice);
  }, [syncSpaceHistoryCounts, flashSpaceHistoryNotice, t.space.undoneNotice]);

  const handleRedoMessySpace = useCallback(() => {
    const result = redoMessySpace(spaceHistoryRef.current, canvasItemsRef.current);
    if (!result) return;
    spaceHistoryRef.current = result.state;
    canvasItemsRef.current = result.items;
    setCanvasItems(result.items);
    result.diff.toSave.forEach((it) => {
      void saveCanvasItem(it);
    });
    result.diff.toDeleteIds.forEach((id) => {
      void deleteCanvasItem(id);
    });
    syncSpaceHistoryCounts();
    flashSpaceHistoryNotice(t.space.redoneNotice);
  }, [syncSpaceHistoryCounts, flashSpaceHistoryNotice, t.space.redoneNotice]);

  // Desktop Keyboard Shortcuts for Messy Space Undo / Redo
  useEffect(() => {
    if (activeView !== 'messy_space') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndoMessySpace();
      } else if ((key === 'z' && e.shiftKey) || (key === 'y' && e.ctrlKey)) {
        e.preventDefault();
        handleRedoMessySpace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, handleUndoMessySpace, handleRedoMessySpace]);

  // Canvas Item Handlers
  const handleCreateCanvasItem = useCallback(
    (item: CanvasItem) => {
      const assignedItem: CanvasItem = item.spaceId
        ? item
        : { ...item, spaceId: activeSpaceId || messySpaces[0]?.id || undefined };
      spaceHistoryRef.current = pushHistorySnapshot(
        spaceHistoryRef.current,
        canvasItemsRef.current,
        { label: 'create_item' }
      );
      const next = [...canvasItemsRef.current, assignedItem];
      canvasItemsRef.current = next;
      setCanvasItems(next);
      void saveCanvasItem(assignedItem);
      syncSpaceHistoryCounts();
    },
    [activeSpaceId, messySpaces, syncSpaceHistoryCounts]
  );

  const handleUpdateCanvasItem = useCallback(
    (
      updated: CanvasItem,
      options?: { recordHistory?: boolean; coalesceKey?: string; label?: string }
    ) => {
      const shouldRecord = options?.recordHistory !== false;
      if (shouldRecord) {
        spaceHistoryRef.current = pushHistorySnapshot(
          spaceHistoryRef.current,
          canvasItemsRef.current,
          { label: options?.label ?? 'update_item', coalesceKey: options?.coalesceKey }
        );
        syncSpaceHistoryCounts();
      }
      const next = canvasItemsRef.current.map((it) => (it.id === updated.id ? updated : it));
      canvasItemsRef.current = next;
      setCanvasItems(next);
      void saveCanvasItem(updated);
    },
    [syncSpaceHistoryCounts]
  );

  const handleMoveCanvasItemToSpace = useCallback(
    (itemId: string, targetSpaceId: string) => {
      const target = canvasItemsRef.current.find((it) => it.id === itemId);
      if (!target || target.spaceId === targetSpaceId) return;
      spaceHistoryRef.current = pushHistorySnapshot(
        spaceHistoryRef.current,
        canvasItemsRef.current,
        { label: 'move_item_space' }
      );
      const updated: CanvasItem = {
        ...target,
        spaceId: targetSpaceId,
        updatedAt: Date.now(),
      };
      const next = canvasItemsRef.current.map((it) => (it.id === itemId ? updated : it));
      canvasItemsRef.current = next;
      setCanvasItems(next);
      void saveCanvasItem(updated);
      syncSpaceHistoryCounts();
    },
    [syncSpaceHistoryCounts]
  );

  const handleDeleteCanvasItems = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      spaceHistoryRef.current = pushHistorySnapshot(
        spaceHistoryRef.current,
        canvasItemsRef.current,
        { label: 'delete_items' }
      );
      const idSet = new Set(ids);
      const next = canvasItemsRef.current.filter((it) => !idSet.has(it.id));
      canvasItemsRef.current = next;
      setCanvasItems(next);
      ids.forEach((id) => {
        void deleteCanvasItem(id);
      });
      syncSpaceHistoryCounts();
    },
    [syncSpaceHistoryCounts]
  );

  // Creative Canvas Handlers
  const handleSelectCreativeCanvas = useCallback((id: string) => {
    setActiveCreativeCanvasId(id);
    writeLocalActiveId('creative_canvas', id);
  }, []);

  const handleCreateCreativeCanvas = useCallback((canvas: CreativeCanvasDoc) => {
    setCreativeCanvases((prev) => [canvas, ...prev]);
    setActiveCreativeCanvasId(canvas.id);
    writeLocalActiveId('creative_canvas', canvas.id);
    void saveCreativeCanvas(canvas);
  }, []);

  const handleSaveCreativeCanvas = useCallback(async (canvas: CreativeCanvasDoc) => {
    setCreativeCanvases((prev) =>
      prev.map((cv) => (cv.id === canvas.id ? canvas : cv))
    );
    await saveCreativeCanvas(canvas);
  }, []);

  const handleDeleteCreativeCanvas = useCallback(
    (id: string) => {
      const remaining = creativeCanvases.filter((cv) => cv.id !== id);
      setCreativeCanvases(remaining);
      if (activeCreativeCanvasId === id) {
        const nextId = remaining[0]?.id ?? '';
        setActiveCreativeCanvasId(nextId);
        writeLocalActiveId('creative_canvas', nextId);
      }
      void deleteCreativeCanvas(id);
    },
    [creativeCanvases, activeCreativeCanvasId]
  );

  // Private Local Personal Templates Handlers
  const handleSavePersonalTemplate = useCallback((tpl: PersonalTemplateDoc) => {
    const safeTpl: PersonalTemplateDoc = { ...tpl, isPrivateLocal: true };
    setPersonalTemplates((prev) => {
      const exists = prev.some((x) => x.id === safeTpl.id);
      const next = exists
        ? prev.map((x) => (x.id === safeTpl.id ? safeTpl : x))
        : [safeTpl, ...prev];
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
    void savePersonalTemplate(safeTpl);
  }, []);

  const handleDeletePersonalTemplate = useCallback((id: string) => {
    setPersonalTemplates((prev) => prev.filter((x) => x.id !== id));
    void deletePersonalTemplate(id);
  }, []);

  // Quick Add from Left Sidebar
  const ensureTargetSpaceId = useCallback((): string => {
    if (activeSpaceId && messySpaces.some((s) => s.id === activeSpaceId)) {
      return activeSpaceId;
    }
    if (messySpaces[0]) return messySpaces[0].id;
    return handleCreateSpace(t.space.spaceUntitledFallback);
  }, [activeSpaceId, messySpaces, handleCreateSpace, t.space.spaceUntitledFallback]);

  const handleQuickCreateInspiration = async (type: CanvasItemType) => {
    if (type === 'image') {
      quickImageInputRef.current?.click();
      return;
    }
    if (type === 'document') {
      quickDocInputRef.current?.click();
      return;
    }

    const targetSpaceId = ensureTargetSpaceId();
    const now = Date.now();
    const maxZ = canvasItems.length > 0 ? Math.max(...canvasItems.map((i) => i.zIndex)) : 0;
    const offset = (canvasItems.length % 5) * 28;

    const newItem: CanvasItem = {
      id: `canvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
      spaceId: targetSpaceId,
      origin: 'user',
      type,
      title:
        type === 'long_note'
          ? t.app.quickAddLongNoteTitle
          : type === 'url'
            ? t.app.quickAddUrlTitle
            : t.app.quickAddNoteTitle,
      content: '',
      url: type === 'url' ? 'https://' : undefined,
      tone: type === 'url' ? 'clay' : type === 'long_note' ? 'paper' : 'sand',
      x: 100 + offset,
      y: 90 + offset,
      width: type === 'long_note' ? 320 : 260,
      height: type === 'long_note' ? 270 : 180,
      zIndex: maxZ + 1,
      createdAt: now,
      updatedAt: now,
    };

    handleCreateCanvasItem(newItem);
    setActiveView('messy_space');
    setHighlightedCanvasId(newItem.id);
    window.setTimeout(() => setHighlightedCanvasId(null), 2400);
  };

  const handleQuickFileUpload = async (
    files: FileList | null,
    kind: 'image' | 'document'
  ) => {
    if (!files || files.length === 0) return;
    const targetSpaceId = ensureTargetSpaceId();
    const maxZ = canvasItems.length > 0 ? Math.max(...canvasItems.map((i) => i.zIndex)) : 0;

    let latestId: string | null = null;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      let textPreview: string | undefined;
      if (
        kind === 'document' &&
        (file.type.startsWith('text/') || /\.(txt|md|json|csv)$/i.test(file.name))
      ) {
        try {
          textPreview = (await file.text()).slice(0, 1600);
        } catch {
          textPreview = undefined;
        }
      }
      const now = Date.now() + i;
      const newItem: CanvasItem = {
        id: `canvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
        spaceId: targetSpaceId,
        origin: 'user',
        type: kind,
        title: file.name,
        content: kind === 'image' ? '' : t.space.docSavedDefault,
        fileName: file.name,
        mimeType: file.type || (kind === 'image' ? 'image/png' : 'application/octet-stream'),
        fileSize: file.size,
        blob: file,
        textPreview,
        tone: 'paper',
        x: 110 + i * 32,
        y: 100 + i * 32,
        width: kind === 'image' ? 290 : 270,
        height: kind === 'image' ? 250 : 195,
        zIndex: maxZ + 1 + i,
        createdAt: now,
        updatedAt: now,
      };
      latestId = newItem.id;
      handleCreateCanvasItem(newItem);
    }

    setActiveView('messy_space');
    if (latestId) {
      setHighlightedCanvasId(latestId);
      window.setTimeout(() => setHighlightedCanvasId(null), 2400);
    }
  };

  // Chat with Buddies Handlers (strictly separated from External AI Archive)
  const handleCreateThread = useCallback(() => {
    const now = Date.now();
    const timeStr = new Date(now).toLocaleTimeString(
      getIntlLocale(language),
      {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }
    );
    const newThread: ChatThread = {
      id: `thread_${now}_${Math.random().toString(36).slice(2, 5)}`,
      origin: 'user',
      title: `${t.chat.newThreadPrefix} ${timeStr}`,
      isTitleEdited: true,
      messages: [],
      createdAt: now,
      updatedAt: now,
      isArchived: false,
    };
    setChatThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThread.id);
    void saveChatThread(newThread);
  }, [language, t.chat.newThreadPrefix]);

  const handleRenameThread = useCallback((id: string, newTitle: string) => {
    setChatThreads((prev) =>
      prev.map((th) => {
        if (th.id !== id) return th;
        const updated: ChatThread = {
          ...th,
          title: newTitle,
          isTitleEdited: true,
          updatedAt: Date.now(),
        };
        void saveChatThread(updated);
        return updated;
      })
    );
  }, []);

  const handleToggleArchiveThread = useCallback((id: string, archive: boolean) => {
    setChatThreads((prev) =>
      prev.map((th) => {
        if (th.id !== id) return th;
        // Idempotent status toggle — preserves exact ID, messages, star, folder, and tags
        if (Boolean(th.isArchived) === archive) return th;
        const updated: ChatThread = {
          ...th,
          isArchived: archive,
          archivedAt: archive ? Date.now() : undefined,
        };
        void saveChatThread(updated);
        return updated;
      })
    );
  }, []);

  const handleToggleStarThread = useCallback((id: string) => {
    setChatThreads((prev) =>
      prev.map((th) => {
        if (th.id !== id) return th;
        const updated: ChatThread = {
          ...th,
          isStarred: !Boolean(th.isStarred),
        };
        void saveChatThread(updated);
        return updated;
      })
    );
  }, []);

  const handleMoveThreadToFolder = useCallback(
    (id: string, folderId: string | null) => {
      const targetFolderId = folderId || null;
      setChatThreads((prev) =>
        prev.map((th) => {
          if (th.id !== id) return th;
          // Idempotent folder move — preserves exact ID, messages, star, tags, and archive state
          if ((th.folderId ?? null) === targetFolderId) return th;
          const updated: ChatThread = {
            ...th,
            folderId: targetFolderId,
          };
          void saveChatThread(updated);
          return updated;
        })
      );
    },
    []
  );

  const handleToggleThreadTag = useCallback((id: string, tagId: string) => {
    setChatThreads((prev) =>
      prev.map((th) => {
        if (th.id !== id) return th;
        const existing = th.tagIds ?? [];
        const nextTags = existing.includes(tagId)
          ? existing.filter((tid) => tid !== tagId)
          : Array.from(new Set([...existing, tagId]));
        const updated: ChatThread = {
          ...th,
          tagIds: nextTags,
        };
        void saveChatThread(updated);
        return updated;
      })
    );
  }, []);

  const handleCreateChatFolder = useCallback(
    (name: string): ChatFolder | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const existing = chatFolders.find(
        (f) => f.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (existing) return existing;
      const now = Date.now();
      const created: ChatFolder = {
        id: `cfolder_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        createdAt: now,
        updatedAt: now,
      };
      const next = [...chatFolders, created];
      setChatFolders(next);
      void saveChatFolders(next);
      return created;
    },
    [chatFolders]
  );

  const handleRenameChatFolder = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    setChatFolders((prev) => {
      const duplicate = prev.some(
        (f) => f.id !== id && f.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) return prev;
      const next = prev.map((f) =>
        f.id === id ? { ...f, name: trimmed, updatedAt: now } : f
      );
      void saveChatFolders(next);
      return next;
    });
  }, []);

  const handleDeleteChatFolder = useCallback(
    (id: string, moveToFolderId: string | null = null) => {
      const targetId =
        moveToFolderId && moveToFolderId !== id ? moveToFolderId : null;
      setChatFolders((prev) => {
        const next = prev.filter((f) => f.id !== id);
        void saveChatFolders(next);
        return next;
      });
      // Never delete Buddy conversations when deleting a folder
      setChatThreads((prev) =>
        prev.map((th) => {
          if (th.folderId !== id) return th;
          const updated: ChatThread = {
            ...th,
            folderId: targetId,
          };
          void saveChatThread(updated);
          return updated;
        })
      );
    },
    []
  );

  const handleCreateChatTag = useCallback(
    (name: string): ChatTag | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const existing = chatTags.find(
        (tg) => tg.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (existing) return existing;
      const now = Date.now();
      const created: ChatTag = {
        id: `ctag_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        color: ARCHIVE_TAG_COLORS[chatTags.length % ARCHIVE_TAG_COLORS.length],
        createdAt: now,
        updatedAt: now,
      };
      const next = [...chatTags, created];
      setChatTags(next);
      void saveChatTags(next);
      return created;
    },
    [chatTags]
  );

  const handleRenameChatTag = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    setChatTags((prev) => {
      const duplicate = prev.some(
        (tg) => tg.id !== id && tg.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) return prev;
      const next = prev.map((tg) =>
        tg.id === id ? { ...tg, name: trimmed, updatedAt: now } : tg
      );
      void saveChatTags(next);
      return next;
    });
  }, []);

  const handleDeleteChatTag = useCallback((id: string) => {
    setChatTags((prev) => {
      const next = prev.filter((tg) => tg.id !== id);
      void saveChatTags(next);
      return next;
    });
    setChatThreads((prev) =>
      prev.map((th) => {
        if (!th.tagIds?.includes(id)) return th;
        const updated: ChatThread = {
          ...th,
          tagIds: th.tagIds.filter((tid) => tid !== id),
        };
        void saveChatThread(updated);
        return updated;
      })
    );
  }, []);

  const handleDeleteThread = useCallback(
    (id: string) => {
      cancelBuddyThreadRequest(id);
      setChatThreads((prev) => {
        const next = prev.filter((th) => th.id !== id);
        if (activeThreadId === id && next.length > 0) {
          setActiveThreadId(next[0].id);
        }
        return next;
      });
      void deleteChatThread(id);
    },
    [activeThreadId, cancelBuddyThreadRequest]
  );

  const handleSaveMessageAnnotation = useCallback((ann: MessageAnnotation) => {
    setMessageAnnotations((prev) => {
      const exists = prev.some((x) => x.id === ann.id);
      return exists ? prev.map((x) => (x.id === ann.id ? ann : x)) : [...prev, ann];
    });
    void saveMessageAnnotation(ann);
  }, []);

  const handleDeleteMessageAnnotation = useCallback((id: string) => {
    setMessageAnnotations((prev) => prev.filter((x) => x.id !== id));
    void deleteMessageAnnotation(id);
  }, []);

  const handleToggleThreadBuddyAccess = useCallback(
    (threadId: string, allow: boolean) => {
      setChatThreads((prev) =>
        prev.map((th) => {
          if (th.id !== threadId) return th;
          const updated: ChatThread = {
            ...th,
            buddyAccess: {
              allowAllBuddies: allow,
              buddyPermissions: {},
            },
            updatedAt: Date.now(),
          };
          void saveChatThread(updated);
          return updated;
        })
      );
    },
    []
  );

  const handleSendMessage = useCallback(
    (threadId: string, text: string, attachments: ChatAttachment[]) => {
      if (pendingBuddyThreadsRef.current[threadId]) return;
      pendingBuddyThreadsRef.current[threadId] = true;
      setPendingBuddyThreads((prev) => ({ ...prev, [threadId]: true }));

      const now = Date.now();
      const userMsg: ChatMessage = {
        id: `msg_${now}_u`,
        origin: 'user',
        role: 'user',
        content: text,
        createdAt: now,
        attachments: attachments.length > 0 ? attachments : undefined,
      };

      const targetThread = chatThreads.find((th) => th.id === threadId);
      const historySnapshot = targetThread?.messages ?? [];

      setChatThreads((prev) =>
        prev.map((thread) => {
          if (thread.id !== threadId) return thread;
          const isFirstMessage = thread.messages.length === 0;
          const autoTitle =
            isFirstMessage && text
              ? text.slice(0, 18) + (text.length > 18 ? '⋯' : '')
              : thread.title;
          const updatedThread: ChatThread = {
            ...thread,
            title: autoTitle,
            isTitleEdited: thread.isTitleEdited || (isFirstMessage && Boolean(text)),
            messages: [...thread.messages, userMsg],
            updatedAt: now,
          };
          void saveChatThread(updatedThread);
          return updatedThread;
        })
      );

      const controller = new AbortController();
      const requestToken = `br_${now}_${Math.random().toString(36).slice(2, 6)}`;
      buddyAbortControllersRef.current[threadId] = controller;
      buddyRequestTokensRef.current[threadId] = requestToken;

      void (async () => {
        try {
          const result = await generateBuddyResponse({
            userText: text,
            attachments,
            history: historySnapshot,
            archiveRecords,
            researchRecords,
            messySpaces,
            canvasItems,
            creativeCanvases,
            chatThreads,
            messageAnnotations,
            activeThreadId: threadId,
            routing: aiFeatureRouting,
            profiles: aiConnections,
            language,
            signal: controller.signal,
            onProgress: (progress) => {
              if (
                controller.signal.aborted ||
                buddyRequestTokensRef.current[threadId] !== requestToken
              ) {
                return;
              }
              setBuddyProgressByThread((prev) => ({
                ...prev,
                [threadId]: progress,
              }));
            },
          });
          if (
            controller.signal.aborted ||
            buddyRequestTokensRef.current[threadId] !== requestToken
          ) {
            return;
          }

          setChatThreads((prev) =>
            prev.map((thread) => {
              if (thread.id !== threadId) return thread;
              const updatedMessages = thread.messages.map((m) =>
                m.id === userMsg.id
                  ? {
                      ...m,
                      deliveryStatus: result.deliveryStatus,
                    }
                  : m
              );
              const aiMsg: ChatMessage = {
                id: `msg_${Date.now()}_a`,
                origin: 'user',
                role: 'assistant',
                content: result.content,
                createdAt: Date.now(),
                isSimulated: result.responseMode === 'mock',
                responseMode: result.responseMode,
                modelLabel: result.modelLabel,
                deliveryStatus: result.deliveryStatus,
                isError: result.isError,
                errorReason: result.errorReason,
                errorCategory: result.errorCategory,
                diagnosticSummary: result.diagnosticSummary,
                retryPromptText: result.isError ? text : undefined,
                retrievedSources:
                  result.retrievedSources.length > 0
                    ? result.retrievedSources
                    : undefined,
              };
              const updatedThread: ChatThread = {
                ...thread,
                messages: [...updatedMessages, aiMsg],
                updatedAt: Date.now(),
              };
              void saveChatThread(updatedThread);
              return updatedThread;
            })
          );
        } catch (err) {
          if (
            controller.signal.aborted ||
            buddyRequestTokensRef.current[threadId] !== requestToken ||
            (err instanceof Error &&
              (err.name === 'AbortError' || err.name === 'AiModeBlockedError'))
          ) {
            return;
          }
          const fallbackErr =
            err instanceof Error ? err.message : 'Unexpected error';
          setChatThreads((prev) =>
            prev.map((thread) => {
              if (thread.id !== threadId) return thread;
              const aiMsg: ChatMessage = {
                id: `msg_${Date.now()}_err`,
                origin: 'user',
                role: 'assistant',
                content: fallbackErr,
                createdAt: Date.now(),
                responseMode: 'connected',
                deliveryStatus: 'failed_offline',
                isError: true,
                errorReason: fallbackErr,
                errorCategory: 'runtime_error',
                diagnosticSummary: `stage=failed · category=runtime_error · err=${err instanceof Error ? err.name : 'UnknownError'}`,
                retryPromptText: text,
              };
              const updatedThread: ChatThread = {
                ...thread,
                messages: [...thread.messages, aiMsg],
                updatedAt: Date.now(),
              };
              void saveChatThread(updatedThread);
              return updatedThread;
            })
          );
        } finally {
          if (buddyRequestTokensRef.current[threadId] === requestToken) {
            if (buddyAbortControllersRef.current[threadId] === controller) {
              delete buddyAbortControllersRef.current[threadId];
            }
            delete buddyRequestTokensRef.current[threadId];
            delete pendingBuddyThreadsRef.current[threadId];
            setPendingBuddyThreads((prev) => {
              if (!prev[threadId]) return prev;
              const next = { ...prev };
              delete next[threadId];
              return next;
            });
            setBuddyProgressByThread((prev) => {
              if (!prev[threadId]) return prev;
              const next = { ...prev };
              delete next[threadId];
              return next;
            });
          }
        }
      })();
    },
    [
      chatThreads,
      archiveRecords,
      researchRecords,
      messySpaces,
      canvasItems,
      creativeCanvases,
      messageAnnotations,
      aiFeatureRouting,
      aiConnections,
      language,
    ]
  );

  const handleRetryOfflineMessage = useCallback(
    (threadId: string, messageId: string) => {
      if (pendingBuddyThreadsRef.current[threadId]) return;
      const targetThread = chatThreads.find((th) => th.id === threadId);
      const idx = targetThread?.messages.findIndex((m) => m.id === messageId) ?? -1;
      if (!targetThread || idx < 0) return;
      const targetMsg = targetThread.messages[idx];
      const promptText =
        targetMsg.role === 'assistant'
          ? targetMsg.retryPromptText ?? ''
          : targetMsg.content;
      if (!promptText && (!targetMsg.attachments || targetMsg.attachments.length === 0)) {
        return;
      }
      const historySnapshot = targetThread.messages
        .slice(0, idx)
        .filter((m) => !m.isError);

      pendingBuddyThreadsRef.current[threadId] = true;
      setPendingBuddyThreads((prev) => ({ ...prev, [threadId]: true }));

      const controller = new AbortController();
      const requestToken = `br_retry_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      buddyAbortControllersRef.current[threadId] = controller;
      buddyRequestTokensRef.current[threadId] = requestToken;

      void (async () => {
        try {
          const result = await generateBuddyResponse({
            userText: promptText,
            attachments: targetMsg.attachments ?? [],
            history: historySnapshot,
            archiveRecords,
            researchRecords,
            messySpaces,
            canvasItems,
            creativeCanvases,
            chatThreads,
            messageAnnotations,
            activeThreadId: threadId,
            routing: aiFeatureRouting,
            profiles: aiConnections,
            language,
            signal: controller.signal,
            onProgress: (progress) => {
              if (
                controller.signal.aborted ||
                buddyRequestTokensRef.current[threadId] !== requestToken
              ) {
                return;
              }
              setBuddyProgressByThread((prev) => ({
                ...prev,
                [threadId]: progress,
              }));
            },
          });
          if (
            controller.signal.aborted ||
            buddyRequestTokensRef.current[threadId] !== requestToken
          ) {
            return;
          }

          setChatThreads((prev) =>
            prev.map((thread) => {
              if (thread.id !== threadId) return thread;
              const baseMessages =
                targetMsg.role === 'assistant' && targetMsg.isError
                  ? thread.messages.filter((m) => m.id !== messageId)
                  : thread.messages.map((m) =>
                      m.id === messageId
                        ? {
                            ...m,
                            deliveryStatus: result.deliveryStatus,
                          }
                        : m
                    );
              const aiMsg: ChatMessage = {
                id: `msg_${Date.now()}_retry`,
                origin: 'user',
                role: 'assistant',
                content: result.content,
                createdAt: Date.now(),
                isSimulated: result.responseMode === 'mock',
                responseMode: result.responseMode,
                modelLabel: result.modelLabel,
                deliveryStatus: result.deliveryStatus,
                isError: result.isError,
                errorReason: result.errorReason,
                errorCategory: result.errorCategory,
                diagnosticSummary: result.diagnosticSummary,
                retryPromptText: result.isError ? promptText : undefined,
                retrievedSources:
                  result.retrievedSources.length > 0
                    ? result.retrievedSources
                    : undefined,
              };
              const updatedThread: ChatThread = {
                ...thread,
                messages: [...baseMessages, aiMsg],
                updatedAt: Date.now(),
              };
              void saveChatThread(updatedThread);
              return updatedThread;
            })
          );
        } catch (err) {
          if (
            controller.signal.aborted ||
            buddyRequestTokensRef.current[threadId] !== requestToken ||
            (err instanceof Error &&
              (err.name === 'AbortError' || err.name === 'AiModeBlockedError'))
          ) {
            return;
          }
          const fallbackErr =
            err instanceof Error ? err.message : 'Unexpected error';
          setChatThreads((prev) =>
            prev.map((thread) => {
              if (thread.id !== threadId) return thread;
              const baseMessages =
                targetMsg.role === 'assistant' && targetMsg.isError
                  ? thread.messages.filter((m) => m.id !== messageId)
                  : thread.messages;
              const aiMsg: ChatMessage = {
                id: `msg_${Date.now()}_retry_err`,
                origin: 'user',
                role: 'assistant',
                content: fallbackErr,
                createdAt: Date.now(),
                responseMode: 'connected',
                deliveryStatus: 'failed_offline',
                isError: true,
                errorReason: fallbackErr,
                errorCategory: 'runtime_error',
                diagnosticSummary: `stage=failed · category=runtime_error · err=${err instanceof Error ? err.name : 'UnknownError'}`,
                retryPromptText: promptText,
              };
              const updatedThread: ChatThread = {
                ...thread,
                messages: [...baseMessages, aiMsg],
                updatedAt: Date.now(),
              };
              void saveChatThread(updatedThread);
              return updatedThread;
            })
          );
        } finally {
          if (buddyRequestTokensRef.current[threadId] === requestToken) {
            if (buddyAbortControllersRef.current[threadId] === controller) {
              delete buddyAbortControllersRef.current[threadId];
            }
            delete buddyRequestTokensRef.current[threadId];
            delete pendingBuddyThreadsRef.current[threadId];
            setPendingBuddyThreads((prev) => {
              if (!prev[threadId]) return prev;
              const next = { ...prev };
              delete next[threadId];
              return next;
            });
            setBuddyProgressByThread((prev) => {
              if (!prev[threadId]) return prev;
              const next = { ...prev };
              delete next[threadId];
              return next;
            });
          }
        }
      })();
    },
    [
      chatThreads,
      archiveRecords,
      researchRecords,
      messySpaces,
      canvasItems,
      creativeCanvases,
      messageAnnotations,
      aiFeatureRouting,
      aiConnections,
      language,
    ]
  );

  const handleClearThreadMessages = useCallback(
    (threadId: string) => {
      cancelBuddyThreadRequest(threadId);
      setChatThreads((prev) =>
        prev.map((thread) => {
          if (thread.id !== threadId) return thread;
          const cleared: ChatThread = {
            ...thread,
            messages: [],
            updatedAt: Date.now(),
          };
          void saveChatThread(cleared);
          return cleared;
        })
      );
    },
    [cancelBuddyThreadRequest]
  );

  const handleSendItemsToChat = useCallback(
    (selected: CanvasItem[]) => {
      if (workspaceMode !== 'ai') return;
      const summaryLines = selected.map((it) => {
        const body = it.content || it.textPreview || it.url || it.fileName || '';
        const trimmed = body.length > 140 ? `${body.slice(0, 140)}⋯` : body;
        return `[${it.title || t.app.unnamedItem}] ${trimmed}`;
      });
      setChatPrefill(
        `${t.app.canvasToChatPrefillHeader}\n${summaryLines.join('\n')}`
      );
      setRightChatOpen(true);
    },
    [t.app.canvasToChatPrefillHeader, t.app.unnamedItem, workspaceMode]
  );

  // External Archive Handlers
  const handleImportExternalArchiveRecords = useCallback(
    (newRecords: ArchiveRecord[]) => {
      const resolution = resolveAndAssignArchiveProjects({
        records: newRecords,
        existingProjects: archiveProjectsRef.current,
        language,
        assignmentMode: 'imported',
      });
      if (resolution.projectsChanged) {
        archiveProjectsRef.current = resolution.projects;
        setArchiveProjects(resolution.projects);
        void saveArchiveProjects(resolution.projects);
      }
      setArchiveRecords((prev) => [...resolution.records, ...prev]);
      resolution.records.forEach((rec) => {
        void saveArchiveRecord(rec);
      });
    },
    [language]
  );

  const handleUpdateArchiveRecord = useCallback((updated: ArchiveRecord) => {
    setArchiveRecords((prev) =>
      prev.map((r) => (r.id === updated.id ? updated : r))
    );
    void saveArchiveRecord(updated);
  }, []);

  const handleBulkUpdateArchiveRecords = useCallback(
    (updatedRecords: ArchiveRecord[]) => {
      if (updatedRecords.length === 0) return;
      const byId = new Map(updatedRecords.map((rec) => [rec.id, rec]));
      setArchiveRecords((prev) => prev.map((r) => byId.get(r.id) ?? r));
      updatedRecords.forEach((rec) => {
        void saveArchiveRecord(rec);
      });
    },
    []
  );

  const handleDeleteArchiveRecord = useCallback(
    (id: string) => {
      setArchiveRecords((prev) => {
        const next = prev.filter((r) => r.id !== id);
        if (selectedArchiveId === id) {
          setSelectedArchiveId(next[0]?.id ?? null);
        }
        return next;
      });
      void deleteArchiveRecord(id);
    },
    [selectedArchiveId]
  );

  // Archive Projects, Folders & Tags Handlers (non-destructive)
  const handleCreateArchiveProject = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    const project: ArchiveProject = {
      id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      origin: 'user',
      createdAt: now,
      updatedAt: now,
    };
    setArchiveProjects((prev) => {
      const next = [...prev, project];
      archiveProjectsRef.current = next;
      void saveArchiveProjects(next);
      return next;
    });
  }, []);

  const handleRenameArchiveProject = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    setArchiveProjects((prev) => {
      const next = prev.map((p) =>
        p.id === id
          ? {
              ...p,
              name: trimmed,
              isSourceNameUnidentified: false,
              isManuallyRenamed: true,
              updatedAt: now,
            }
          : p
      );
      archiveProjectsRef.current = next;
      void saveArchiveProjects(next);
      return next;
    });
  }, []);

  const handleDeleteArchiveProject = useCallback(
    (id: string, moveToProjectId: string | null) => {
      const targetProjectId = moveToProjectId && moveToProjectId !== id ? moveToProjectId : null;
      setArchiveProjects((prev) => {
        const next = prev.filter((p) => p.id !== id);
        archiveProjectsRef.current = next;
        void saveArchiveProjects(next);
        return next;
      });
      setArchiveFolders((prev) => {
        let changed = false;
        const next = prev.map((f) => {
          if (f.projectId !== id) return f;
          changed = true;
          return { ...f, projectId: targetProjectId, updatedAt: Date.now() };
        });
        if (changed) void saveArchiveFolders(next);
        return next;
      });
      // Never delete conversations when deleting a project — reassign or make ungrouped
      // Mark projectAssignmentOrigin as 'manual' so startup recovery does not resurrect the deleted Project.
      setArchiveRecords((prev) =>
        prev.map((rec) => {
          if (rec.projectId !== id) return rec;
          const updated: ArchiveRecord = {
            ...rec,
            projectId: targetProjectId,
            folderId: targetProjectId ? rec.folderId : null,
            projectAssignmentOrigin: 'manual',
            updatedAt: Date.now(),
          };
          void saveArchiveRecord(updated);
          return updated;
        })
      );
    },
    []
  );

  const handleCreateArchiveFolder = useCallback(
    (name: string, projectId: string | null) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const now = Date.now();
      const folder: ArchiveFolder = {
        id: `fld_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        projectId: projectId || null,
        createdAt: now,
        updatedAt: now,
      };
      setArchiveFolders((prev) => {
        const next = [...prev, folder];
        void saveArchiveFolders(next);
        return next;
      });
    },
    []
  );

  const handleRenameArchiveFolder = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    setArchiveFolders((prev) => {
      const next = prev.map((f) =>
        f.id === id ? { ...f, name: trimmed, updatedAt: now } : f
      );
      void saveArchiveFolders(next);
      return next;
    });
  }, []);

  const handleDeleteArchiveFolder = useCallback((id: string) => {
    setArchiveFolders((prev) => {
      const next = prev.filter((f) => f.id !== id);
      void saveArchiveFolders(next);
      return next;
    });
    // Never delete conversations when deleting a folder
    setArchiveRecords((prev) =>
      prev.map((rec) => {
        if (rec.folderId !== id) return rec;
        const updated: ArchiveRecord = {
          ...rec,
          folderId: null,
          updatedAt: Date.now(),
        };
        void saveArchiveRecord(updated);
        return updated;
      })
    );
  }, []);

  const handleCreateArchiveTag = useCallback(
    (name: string): ArchiveTag | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const existing = archiveTags.find(
        (tg) => tg.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (existing) return existing;
      const now = Date.now();
      const created: ArchiveTag = {
        id: `tag_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        color: ARCHIVE_TAG_COLORS[archiveTags.length % ARCHIVE_TAG_COLORS.length],
        createdAt: now,
        updatedAt: now,
      };
      const next = [...archiveTags, created];
      setArchiveTags(next);
      void saveArchiveTags(next);
      return created;
    },
    [archiveTags]
  );

  const handleRenameArchiveTag = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    setArchiveTags((prev) => {
      const next = prev.map((tg) =>
        tg.id === id ? { ...tg, name: trimmed, updatedAt: now } : tg
      );
      void saveArchiveTags(next);
      return next;
    });
  }, []);

  const handleDeleteArchiveTag = useCallback((id: string) => {
    setArchiveTags((prev) => {
      const next = prev.filter((tg) => tg.id !== id);
      void saveArchiveTags(next);
      return next;
    });
    setArchiveRecords((prev) =>
      prev.map((rec) => {
        if (!rec.tagIds?.includes(id)) return rec;
        const updated: ArchiveRecord = {
          ...rec,
          tagIds: rec.tagIds.filter((tid) => tid !== id),
          updatedAt: Date.now(),
        };
        void saveArchiveRecord(updated);
        return updated;
      })
    );
  }, []);

  // Creative Preview Multi-Project & Timeline Isolation Handlers
  const handleSelectPreview = useCallback((id: string) => {
    setActivePreviewId(id);
    writeLocalActiveId('preview', id);
  }, []);

  const handleCreatePreview = useCallback((created: CreativePreviewData) => {
    setCreativePreviews((prev) => [created, ...prev]);
    setActivePreviewId(created.id);
    writeLocalActiveId('preview', created.id);
    void saveCreativePreview(created);
  }, []);

  const handleUpdateCreativePreview = useCallback((updated: CreativePreviewData) => {
    setCreativePreviews((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p))
    );
    void saveCreativePreview(updated);
  }, []);

  const handleDeletePreview = useCallback(
    (id: string) => {
      const remaining = creativePreviews.filter((p) => p.id !== id);
      setCreativePreviews(remaining);
      if (activePreviewId === id) {
        const nextId = remaining[0]?.id ?? '';
        setActivePreviewId(nextId);
        writeLocalActiveId('preview', nextId);
      }
      void deleteCreativePreview(id);
    },
    [creativePreviews, activePreviewId]
  );

  const handlePropagateSharedPreviewItem = useCallback(
    (
      sharedGroupId: string,
      payload: {
        kind: 'fragment' | 'established' | 'undecided' | 'open_question';
        sourcePreviewId: string;
        name?: string;
        summary?: string;
        fragmentKind?: CreativeFragment['kind'];
        text?: string;
      }
    ) => {
      if (!sharedGroupId) return;
      const now = Date.now();
      setCreativePreviews((prev) =>
        prev.map((pv) => {
          // Only update peer previews that explicitly contain matching shared items
          if (pv.id === payload.sourcePreviewId) return pv;
          let touched = false;
          let nextFragments = pv.fragments;
          let nextEstablished = pv.establishedItems;
          let nextUndecided = pv.undecidedItems;
          let nextQuestions = pv.openQuestions;

          if (payload.kind === 'fragment') {
            nextFragments = pv.fragments.map((f) => {
              if (f.relationKind === 'shared' && f.sharedGroupId === sharedGroupId) {
                touched = true;
                return {
                  ...f,
                  name: payload.name ?? f.name,
                  summary: payload.summary ?? f.summary,
                  kind: payload.fragmentKind ?? f.kind,
                };
              }
              return f;
            });
          } else if (payload.kind === 'established') {
            nextEstablished = pv.establishedItems.map((it) => {
              if (it.relationKind === 'shared' && it.sharedGroupId === sharedGroupId) {
                touched = true;
                return { ...it, text: payload.text ?? it.text };
              }
              return it;
            });
          } else if (payload.kind === 'undecided') {
            nextUndecided = pv.undecidedItems.map((it) => {
              if (it.relationKind === 'shared' && it.sharedGroupId === sharedGroupId) {
                touched = true;
                return { ...it, text: payload.text ?? it.text };
              }
              return it;
            });
          } else if (payload.kind === 'open_question') {
            nextQuestions = pv.openQuestions.map((it) => {
              if (it.relationKind === 'shared' && it.sharedGroupId === sharedGroupId) {
                touched = true;
                return { ...it, text: payload.text ?? it.text };
              }
              return it;
            });
          }

          if (!touched) return pv;
          const updated: CreativePreviewData = {
            ...pv,
            fragments: nextFragments,
            establishedItems: nextEstablished,
            undecidedItems: nextUndecided,
            openQuestions: nextQuestions,
            updatedAt: now,
          };
          void saveCreativePreview(updated);
          return updated;
        })
      );
    },
    []
  );

  const handleChangePreviewMediaMode = useCallback(
    (mode: PreviewMediaDisplayMode) => {
      setPreviewMediaMode(mode);
      void savePreviewMediaMode(mode);
    },
    []
  );

  // Creative Preview Mode 2 (AI Summary) Handlers
  const handleSaveAiSummary = useCallback((summary: AiSummaryRecord) => {
    setAiSummaries((prev) => {
      const exists = prev.some((s) => s.id === summary.id);
      const next = exists
        ? prev.map((s) => (s.id === summary.id ? summary : s))
        : [summary, ...prev];
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
    void saveAiSummary(summary);
  }, []);

  const handleDeleteAiSummary = useCallback((id: string) => {
    setAiSummaries((prev) => prev.filter((s) => s.id !== id));
    void deleteAiSummary(id);
  }, []);

  // Settings Handlers
  const handleSaveAiConnection = useCallback(
    (profile: AiConnectionProfile) => {
      const prevProfile = latestWorkspaceRef.current.aiConnections.find(
        (c) => c.id === profile.id
      );
      const buddyRoute = latestWorkspaceRef.current.aiFeatureRouting.find(
        (r) => r.slot === 'buddy_chat'
      );
      if (
        prevProfile &&
        buddyRoute?.assignedProfileId === profile.id &&
        (prevProfile.modelIdentifier !== profile.modelIdentifier ||
          prevProfile.endpointUrl !== profile.endpointUrl ||
          prevProfile.status !== profile.status)
      ) {
        cancelAllBuddyRequests();
      }
      setAiConnections((prev) => {
        const exists = prev.some((c) => c.id === profile.id);
        return exists
          ? prev.map((c) => (c.id === profile.id ? profile : c))
          : [...prev, profile];
      });
      void saveAiConnectionProfile(profile);
    },
    [cancelAllBuddyRequests]
  );

  const handleDeleteAiConnection = useCallback(
    (id: string) => {
      const buddyRoute = latestWorkspaceRef.current.aiFeatureRouting.find(
        (r) => r.slot === 'buddy_chat'
      );
      if (buddyRoute?.assignedProfileId === id) {
        cancelAllBuddyRequests();
      }
      setAiConnections((prev) => prev.filter((c) => c.id !== id));
      void deleteAiConnectionProfile(id);
    },
    [cancelAllBuddyRequests]
  );

  const handleUpdateAiRouting = useCallback(
    (routing: AiFeatureRouting[]) => {
      const prevBuddyId = latestWorkspaceRef.current.aiFeatureRouting.find(
        (r) => r.slot === 'buddy_chat'
      )?.assignedProfileId;
      const nextBuddyId = routing.find((r) => r.slot === 'buddy_chat')?.assignedProfileId;
      if (prevBuddyId !== nextBuddyId) {
        cancelAllBuddyRequests();
      }
      setAiFeatureRouting(routing);
      void saveAiFeatureRouting(routing);
    },
    [cancelAllBuddyRequests]
  );

  const handleResetDemoData = useCallback(async () => {
    cancelAllBuddyRequests();
    await resetToDemoDataExplicit(language);
    await loadWorkspace();
  }, [cancelAllBuddyRequests, language, loadWorkspace]);

  // Dual Workspace Mode Switcher & Hard Mode Enforcement
  // Switching modes changes AI access only — never deletes, recreates, duplicates, or resets saved data or permissions.
  const handleChangeWorkspaceMode = useCallback(
    (nextMode: WorkspaceMode) => {
      setRuntimeWorkspaceMode(nextMode);
      if (nextMode === 'anti_ai') {
        cancelAllBuddyRequests();
      }
    setWorkspaceMode(nextMode);
    void saveWorkspaceModePreference(nextMode);
    if (nextMode === 'anti_ai') {
      setRightChatOpen(false);
      setChatPrefill('');
      setActiveView((curr) =>
        curr === 'chat' || curr === 'archive' || curr === 'research_library'
          ? 'messy_space'
          : curr
      );
    } else {
      setActiveView((curr) =>
        curr === 'versions' || curr === 'references' || curr === 'journal'
          ? 'messy_space'
          : curr
      );
    }
  }, [cancelAllBuddyRequests]);

  useEffect(() => {
    setRuntimeWorkspaceMode(workspaceMode);
    if (workspaceMode === 'anti_ai') {
      if (rightChatOpen) setRightChatOpen(false);
      if (
        activeView === 'chat' ||
        activeView === 'archive' ||
        activeView === 'research_library'
      ) {
        setActiveView('messy_space');
      }
    } else if (
      activeView === 'versions' ||
      activeView === 'references' ||
      activeView === 'journal'
    ) {
      setActiveView('messy_space');
    }
  }, [workspaceMode, activeView, rightChatOpen]);

  // Anti-AI Feature 1: Creative Version History Handlers (Zero AI, Offline-First)
  const pruneExcessAutoSnapshots = useCallback(
    async (allSnapshots: CreativeVersionSnapshot[], maxAuto: number) => {
      const autoOnes = allSnapshots
        .filter((s) => s.snapshotType === 'auto')
        .sort((a, b) => a.createdAt - b.createdAt);
      if (autoOnes.length <= maxAuto) return allSnapshots;
      const toRemove = autoOnes.slice(0, autoOnes.length - maxAuto);
      const removeIds = new Set(toRemove.map((s) => s.id));
      await Promise.all(toRemove.map((s) => deleteCreativeVersionSnapshot(s.id)));
      return allSnapshots.filter((s) => !removeIds.has(s.id));
    },
    []
  );

  const handleCreateVersionSnapshot = useCallback(
    async (params: {
      title: string;
      changeDescription: string;
      targetKind: VersionTargetKind;
      targetId: string;
      customText?: string;
    }): Promise<CreativeVersionSnapshot> => {
      const now = Date.now();
      let plainTextSnapshot = params.customText ?? '';
      let structuredPayload: string | undefined;
      let targetTitle = params.title || t.versions.targetKinds.custom_text;

      if (params.targetKind === 'creative_preview') {
        const targetPreview =
          creativePreviews.find((p) => p.id === params.targetId) ??
          activeCreativePreview;
        if (targetPreview) {
          const ser = serializeCreativePreviewSnapshot(targetPreview);
          plainTextSnapshot = ser.plainText;
          structuredPayload = ser.structuredPayload;
          targetTitle = ser.targetTitle;
        }
      } else if (params.targetKind === 'messy_space_note') {
        const item = canvasItems.find((c) => c.id === params.targetId);
        if (item) {
          const ser = serializeCanvasItemSnapshot(item);
          plainTextSnapshot = ser.plainText;
          structuredPayload = ser.structuredPayload;
          targetTitle = ser.targetTitle;
        }
      } else if (params.targetKind === 'creative_canvas') {
        const doc = creativeCanvases.find((c) => c.id === params.targetId);
        if (doc) {
          const ser = serializeCreativeCanvasSnapshot(doc);
          plainTextSnapshot = ser.plainText;
          structuredPayload = ser.structuredPayload;
          targetTitle = ser.targetTitle;
        }
      }

      const defaultTitle = `${targetTitle} · ${new Date(now).toLocaleTimeString(
        getIntlLocale(language),
        { hour: '2-digit', minute: '2-digit', hour12: false }
      )}`;

      const snapshot: CreativeVersionSnapshot = {
        id: `ver_${now}_${Math.random().toString(36).slice(2, 6)}`,
        title: params.title.trim() || defaultTitle,
        changeDescription: params.changeDescription.trim(),
        targetKind: params.targetKind,
        targetId: params.targetId,
        targetTitle,
        snapshotType: 'manual',
        plainTextSnapshot,
        structuredPayload,
        createdAt: now,
      };

      await saveCreativeVersionSnapshot(snapshot);
      setCreativeVersions((prev) => [snapshot, ...prev]);
      return snapshot;
    },
    [
      creativePreviews,
      activeCreativePreview,
      canvasItems,
      creativeCanvases,
      language,
      t.versions.targetKinds.custom_text,
    ]
  );

  const handleSaveVersionHistoryConfig = useCallback(
    async (next: VersionHistoryConfig) => {
      setVersionHistoryConfig(next);
      await saveVersionHistoryConfig(next);
      const pruned = await pruneExcessAutoSnapshots(
        creativeVersions,
        next.maxAutoSnapshots
      );
      if (pruned.length !== creativeVersions.length) {
        setCreativeVersions(pruned);
      }
    },
    [creativeVersions, pruneExcessAutoSnapshots]
  );

  const handleDuplicateVersionSnapshot = useCallback(
    async (snap: CreativeVersionSnapshot) => {
      const now = Date.now();
      const copy: CreativeVersionSnapshot = {
        ...snap,
        id: `ver_${now}_${Math.random().toString(36).slice(2, 6)}`,
        title: `${snap.title} ${t.versions.duplicateSuffix}`,
        snapshotType: 'manual',
        createdAt: now,
      };
      await saveCreativeVersionSnapshot(copy);
      setCreativeVersions((prev) => [copy, ...prev]);
    },
    [t.versions.duplicateSuffix]
  );

  const handleDeleteVersionSnapshot = useCallback(async (id: string) => {
    setCreativeVersions((prev) => prev.filter((s) => s.id !== id));
    await deleteCreativeVersionSnapshot(id);
  }, []);

  const handleRestoreVersionSnapshot = useCallback(
    async (snap: CreativeVersionSnapshot) => {
      const now = Date.now();

      if (snap.targetKind === 'creative_preview') {
        const targetPreview =
          creativePreviews.find((p) => p.id === snap.targetId) ??
          activeCreativePreview;
        if (!targetPreview) return;

        // Safety rule: backup current live state BEFORE overwriting
        const liveSer = serializeCreativePreviewSnapshot(targetPreview);
        const backup: CreativeVersionSnapshot = {
          id: `ver_backup_${now}_${Math.random().toString(36).slice(2, 6)}`,
          title: t.versions.preRestoreBackupTitle(liveSer.targetTitle),
          changeDescription: t.versions.preRestoreBackupDesc(snap.title),
          targetKind: 'creative_preview',
          targetId: targetPreview.id,
          targetTitle: liveSer.targetTitle,
          snapshotType: 'pre_restore_backup',
          plainTextSnapshot: liveSer.plainText,
          structuredPayload: liveSer.structuredPayload,
          createdAt: now,
        };
        await saveCreativeVersionSnapshot(backup);
        setCreativeVersions((prev) => [backup, ...prev]);

        const restored: CreativePreviewData = snap.structuredPayload
          ? {
              ...(JSON.parse(snap.structuredPayload) as CreativePreviewData),
              id: targetPreview.id,
              updatedAt: now + 1,
            }
          : {
              ...targetPreview,
              conceptSummary: snap.plainTextSnapshot,
              updatedAt: now + 1,
            };
        setCreativePreviews((prev) =>
          prev.map((p) => (p.id === restored.id ? restored : p))
        );
        setActivePreviewId(restored.id);
        writeLocalActiveId('preview', restored.id);
        await saveCreativePreview(restored);
        return;
      }

      if (snap.targetKind === 'messy_space_note') {
        const liveItem = canvasItems.find((c) => c.id === snap.targetId);
        let backupSnap: CreativeVersionSnapshot | null = null;
        if (liveItem) {
          const liveSer = serializeCanvasItemSnapshot(liveItem);
          backupSnap = {
            id: `ver_backup_${now}_${Math.random().toString(36).slice(2, 6)}`,
            title: t.versions.preRestoreBackupTitle(liveSer.targetTitle),
            changeDescription: t.versions.preRestoreBackupDesc(snap.title),
            targetKind: 'messy_space_note',
            targetId: liveItem.id,
            targetTitle: liveSer.targetTitle,
            snapshotType: 'pre_restore_backup',
            plainTextSnapshot: liveSer.plainText,
            structuredPayload: liveSer.structuredPayload,
            createdAt: now,
          };
          await saveCreativeVersionSnapshot(backupSnap);
          setCreativeVersions((prev) => [backupSnap!, ...prev]);
        }

        if (snap.structuredPayload) {
          const parsed = JSON.parse(snap.structuredPayload) as Omit<CanvasItem, 'blob'>;
          const restored: CanvasItem = {
            ...parsed,
            blob: liveItem?.blob,
            updatedAt: now + 1,
          };
          setCanvasItems((prev) =>
            liveItem
              ? prev.map((it) => (it.id === restored.id ? restored : it))
              : [...prev, restored]
          );
          await saveCanvasItem(restored);
        }
        return;
      }

      if (snap.targetKind === 'creative_canvas') {
        const liveDoc = creativeCanvases.find((cc) => cc.id === snap.targetId);
        if (liveDoc) {
          const liveSer = serializeCreativeCanvasSnapshot(liveDoc);
          const backupSnap: CreativeVersionSnapshot = {
            id: `ver_backup_${now}_${Math.random().toString(36).slice(2, 6)}`,
            title: t.versions.preRestoreBackupTitle(liveSer.targetTitle),
            changeDescription: t.versions.preRestoreBackupDesc(snap.title),
            targetKind: 'creative_canvas',
            targetId: liveDoc.id,
            targetTitle: liveSer.targetTitle,
            snapshotType: 'pre_restore_backup',
            plainTextSnapshot: liveSer.plainText,
            structuredPayload: liveSer.structuredPayload,
            createdAt: now,
          };
          await saveCreativeVersionSnapshot(backupSnap);
          setCreativeVersions((prev) => [backupSnap, ...prev]);
        }

        if (snap.structuredPayload) {
          const parsed = JSON.parse(snap.structuredPayload) as CreativeCanvasDoc;
          const liveBlobMap = new Map(
            (liveDoc?.elements ?? [])
              .filter((el) => el.blob)
              .map((el) => [el.id, el.blob])
          );
          const restoredDoc: CreativeCanvasDoc = {
            ...parsed,
            elements: parsed.elements.map((el) => ({
              ...el,
              blob: el.blob ?? liveBlobMap.get(el.id),
            })),
            updatedAt: now + 1,
          };
          setCreativeCanvases((prev) =>
            liveDoc
              ? prev.map((cc) => (cc.id === restoredDoc.id ? restoredDoc : cc))
              : [restoredDoc, ...prev]
          );
          await saveCreativeCanvas(restoredDoc);
        }
      }
    },
    [
      creativePreviews,
      activeCreativePreview,
      canvasItems,
      creativeCanvases,
      t.versions,
    ]
  );

  // Optional Configurable Auto-Snapshot Runner (Anti-AI Mode only, local & zero-AI)
  const latestVersionsRef = useRef(creativeVersions);
  latestVersionsRef.current = creativeVersions;
  const latestPreviewRef = useRef(activeCreativePreview);
  latestPreviewRef.current = activeCreativePreview;

  const captureAutoPreviewSnapshot = useCallback(async () => {
    const previewDoc = latestPreviewRef.current;
    if (!previewDoc) return;
    const ser = serializeCreativePreviewSnapshot(previewDoc);
    const latestForPreview = latestVersionsRef.current.find(
      (s) => s.targetKind === 'creative_preview' && s.targetId === previewDoc.id
    );
    if (latestForPreview && latestForPreview.plainTextSnapshot === ser.plainText) {
      return;
    }
    const now = Date.now();
    const autoSnap: CreativeVersionSnapshot = {
      id: `ver_auto_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${ser.targetTitle} · ${new Date(now).toLocaleTimeString(
        getIntlLocale(language),
        { hour: '2-digit', minute: '2-digit', hour12: false }
      )}`,
      changeDescription: '',
      targetKind: 'creative_preview',
      targetId: previewDoc.id,
      targetTitle: ser.targetTitle,
      snapshotType: 'auto',
      plainTextSnapshot: ser.plainText,
      structuredPayload: ser.structuredPayload,
      createdAt: now,
    };
    await saveCreativeVersionSnapshot(autoSnap);
    const combined = [autoSnap, ...latestVersionsRef.current];
    const pruned = await pruneExcessAutoSnapshots(
      combined,
      versionHistoryConfig.maxAutoSnapshots
    );
    setCreativeVersions(pruned);
  }, [language, pruneExcessAutoSnapshots, versionHistoryConfig.maxAutoSnapshots]);

  useEffect(() => {
    if (
      isLoading ||
      workspaceMode !== 'anti_ai' ||
      !versionHistoryConfig.autoSnapshotEnabled
    ) {
      return;
    }
    if (versionHistoryConfig.triggerMode === 'on_significant_edit') {
      if (!activeCreativePreview) return;
      const timer = window.setTimeout(() => {
        void captureAutoPreviewSnapshot();
      }, 15000);
      return () => window.clearTimeout(timer);
    }
    const intervalMs = Math.max(1, versionHistoryConfig.intervalMinutes) * 60_000;
    const id = window.setInterval(() => {
      void captureAutoPreviewSnapshot();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [
    isLoading,
    workspaceMode,
    versionHistoryConfig.autoSnapshotEnabled,
    versionHistoryConfig.triggerMode,
    versionHistoryConfig.intervalMinutes,
    activeCreativePreview?.updatedAt,
    captureAutoPreviewSnapshot,
  ]);

  // Anti-AI Feature 2: Source & Reference Tracker Handlers
  const handleSaveSourceReference = useCallback(
    async (record: SourceReferenceRecord) => {
      setSourceReferences((prev) => {
        const exists = prev.some((r) => r.id === record.id);
        const next = exists
          ? prev.map((r) => (r.id === record.id ? record : r))
          : [record, ...prev];
        return next.sort((a, b) => b.dateAdded - a.dateAdded);
      });
      await saveSourceReference(record);
    },
    []
  );

  const handleDeleteSourceReference = useCallback(async (id: string) => {
    setSourceReferences((prev) => prev.filter((r) => r.id !== id));
    await deleteSourceReference(id);
  }, []);

  const handleSaveSourceReferencesBatch = useCallback(
    async (records: SourceReferenceRecord[]) => {
      if (records.length === 0) return;
      await saveSourceReferencesBatch(records);
      const incomingMap = new Map(records.map((r) => [r.id, r]));
      setSourceReferences((prev) => {
        const merged = prev.map((r) => incomingMap.get(r.id) ?? r);
        const existingIds = new Set(prev.map((r) => r.id));
        const additions = records.filter((r) => !existingIds.has(r.id));
        return [...additions, ...merged].sort((a, b) => b.dateAdded - a.dateAdded);
      });
      await refreshStorageHealth();
    },
    [refreshStorageHealth]
  );

  const handleDeleteSourceReferencesBatch = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      await deleteSourceReferencesBatch(ids);
      const idSet = new Set(ids);
      setSourceReferences((prev) => prev.filter((r) => !idSet.has(r.id)));
      await refreshStorageHealth();
    },
    [refreshStorageHealth]
  );

  const handleSaveReferenceAsset = useCallback(
    async (asset: ReferenceAssetRecord) => {
      await saveReferenceAsset(asset);
      setReferenceAssets((prev) => {
        const exists = prev.some((a) => a.id === asset.id);
        return exists
          ? prev.map((a) => (a.id === asset.id ? asset : a))
          : [asset, ...prev];
      });
    },
    []
  );

  const handleSaveReferenceAssetsBatch = useCallback(
    async (assets: ReferenceAssetRecord[]) => {
      if (assets.length === 0) return;
      await saveReferenceAssetsBatch(assets);
      const incomingMap = new Map(assets.map((a) => [a.id, a]));
      setReferenceAssets((prev) => {
        const merged = prev.map((a) => incomingMap.get(a.id) ?? a);
        const existingIds = new Set(prev.map((a) => a.id));
        const additions = assets.filter((a) => !existingIds.has(a.id));
        return [...additions, ...merged];
      });
      await refreshStorageHealth();
    },
    [refreshStorageHealth]
  );

  const handleHasReferenceAsset = useCallback(async (assetId: string) => {
    return hasReferenceAsset(assetId);
  }, []);

  const handleDeleteReferenceAssetsBatch = useCallback(
    async (assetIds: string[]) => {
      if (assetIds.length === 0) return;
      await deleteReferenceAssetsBatch(assetIds);
      const idSet = new Set(assetIds);
      setReferenceAssets((prev) => prev.filter((a) => !idSet.has(a.id)));
      await refreshStorageHealth();
    },
    [refreshStorageHealth]
  );

  // AI Mode: Dedicated Research Library Handlers
  const handleSaveResearchRecord = useCallback(async (record: ResearchRecord) => {
    await saveResearchRecord(record);
    setResearchRecords((prev) => {
      const exists = prev.some((r) => r.id === record.id);
      const next = exists
        ? prev.map((r) => (r.id === record.id ? record : r))
        : [record, ...prev];
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
    await refreshStorageHealth();
  }, [refreshStorageHealth]);

  const handleSaveResearchRecordsBatch = useCallback(
    async (records: ResearchRecord[]) => {
      if (records.length === 0) return;
      await saveResearchRecordsBatch(records);
      const incomingMap = new Map(records.map((r) => [r.id, r]));
      setResearchRecords((prev) => {
        const merged = prev.map((r) => incomingMap.get(r.id) ?? r);
        const existingIds = new Set(prev.map((r) => r.id));
        const additions = records.filter((r) => !existingIds.has(r.id));
        return [...additions, ...merged].sort((a, b) => b.updatedAt - a.updatedAt);
      });
      await refreshStorageHealth();
    },
    [refreshStorageHealth]
  );

  const handleSaveMigrationBatches = useCallback(
    async (batches: MigrationBatchRecord[]) => {
      await saveMigrationBatches(batches);
      setMigrationBatches(batches);
    },
    []
  );

  const handleReadPersistedMigrationState = useCallback(async () => {
    const [refs, research, assets, batches] = await Promise.all([
      getAllSourceReferences(),
      getAllResearchRecords(),
      getAllReferenceAssets(),
      getMigrationBatches(),
    ]);
    return {
      sourceReferences: refs,
      researchRecords: research,
      referenceAssets: assets,
      migrationBatches: batches,
    };
  }, []);

  const handleCommitMigrationAtomic = useCallback(
    async (payload: {
      trackerRecords?: SourceReferenceRecord[];
      researchRecords?: ResearchRecord[];
      deletedTrackerIds?: string[];
      deletedResearchIds?: string[];
      migrationBatches: MigrationBatchRecord[];
    }) => {
      await applyWorkspaceMigrationAtomic(payload);
      const [refs, research, batches] = await Promise.all([
        getAllSourceReferences(),
        getAllResearchRecords(),
        getMigrationBatches(),
      ]);
      setSourceReferences(refs.sort((a, b) => b.dateAdded - a.dateAdded));
      setResearchRecords(research.sort((a, b) => b.updatedAt - a.updatedAt));
      setMigrationBatches(batches);
      await refreshStorageHealth();
    },
    [refreshStorageHealth]
  );

  const handleDeleteResearchRecordsBatch = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      await deleteResearchRecordsBatch(ids);
      const idSet = new Set(ids);
      setResearchRecords((prev) => prev.filter((r) => !idSet.has(r.id)));
      await refreshStorageHealth();
    },
    [refreshStorageHealth]
  );

  // Anti-AI Feature 3: Manual Creative Process Journal Handlers
  const handleSaveJournalEntry = useCallback(
    async (entry: CreativeJournalEntry) => {
      setJournalEntries((prev) => {
        const exists = prev.some((e) => e.id === entry.id);
        const next = exists
          ? prev.map((e) => (e.id === entry.id ? entry : e))
          : [entry, ...prev];
        return next.sort((a, b) => b.entryTimestamp - a.entryTimestamp);
      });
      await saveJournalEntry(entry);
    },
    []
  );

  const handleDeleteJournalEntry = useCallback(async (id: string) => {
    setJournalEntries((prev) => prev.filter((e) => e.id !== id));
    await deleteJournalEntry(id);
  }, []);

  const buddyConnectionStatus = useMemo(
    () => {
      void workspaceMode;
      return checkBuddyConnectionAvailability(aiFeatureRouting, aiConnections, isOnline);
    },
    [workspaceMode, aiFeatureRouting, aiConnections, isOnline]
  );

  const authorisedArchiveSummary = useMemo(
    () => {
      void workspaceMode;
      return getBuddyPermissionSummary(archiveRecords, {
        buddyId: buddyConnectionStatus.profile?.id ?? DEFAULT_BUDDY_ID,
        canvasItems,
        creativeCanvases,
        researchRecords,
        chatThreads,
        messageAnnotations,
      });
    },
    [
      workspaceMode,
      archiveRecords,
      buddyConnectionStatus.profile?.id,
      canvasItems,
      creativeCanvases,
      researchRecords,
      chatThreads,
      messageAnnotations,
    ]
  );

  // Search Results across Workspace (strictly mode-aware)
  const searchResults = useMemo<SearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const hits: SearchHit[] = [];

    canvasItems.forEach((item) => {
      const hay = `${item.title} ${item.content} ${item.textPreview ?? ''} ${
        item.url ?? ''
      }`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          id: `hit_canvas_${item.id}`,
          title: item.title || item.fileName || t.app.unnamedItem,
          snippet: item.content || item.textPreview || item.url || '',
          view: 'messy_space',
          viewLabel: t.nav.viewLabels.messySpace,
          targetId: item.id,
        });
      }
    });

    creativeCanvases.forEach((cc) => {
      const textHit = cc.elements.find((el) =>
        `${el.title ?? ''} ${el.text ?? ''}`.toLowerCase().includes(q)
      );
      if (cc.title.toLowerCase().includes(q) || textHit) {
        hits.push({
          id: `hit_cc_${cc.id}`,
          title: cc.title,
          snippet: textHit?.text ?? textHit?.title ?? '',
          view: 'creative_canvas',
          viewLabel: t.nav.viewLabels.creativeCanvas,
          targetId: cc.id,
        });
      }
    });

    if (workspaceMode === 'ai') {
      chatThreads.forEach((thread) => {
        const msgMatch = thread.messages.find((m) =>
          m.content.toLowerCase().includes(q)
        );
        if (thread.title.toLowerCase().includes(q) || msgMatch) {
          hits.push({
            id: `hit_chat_${thread.id}`,
            title: thread.title,
            snippet: msgMatch?.content ?? '',
            view: 'chat',
            viewLabel: t.nav.viewLabels.chat,
            targetId: thread.id,
          });
        }
      });

      archiveRecords.forEach((rec) => {
        const msgMatch = rec.rawMessages.find((m) =>
          m.content.toLowerCase().includes(q)
        );
        const displayTitle = rec.editedTitle ?? rec.title;
        if (
          displayTitle.toLowerCase().includes(q) ||
          (rec.userNotes ?? '').toLowerCase().includes(q) ||
          msgMatch
        ) {
          hits.push({
            id: `hit_arch_${rec.id}`,
            title: displayTitle,
            snippet: msgMatch?.content ?? rec.userNotes ?? '',
            view: 'archive',
            viewLabel: t.nav.viewLabels.archive,
            targetId: rec.id,
          });
        }
      });
    } else {
      creativeVersions.forEach((ver) => {
        if (
          ver.title.toLowerCase().includes(q) ||
          ver.changeDescription.toLowerCase().includes(q) ||
          ver.plainTextSnapshot.toLowerCase().includes(q)
        ) {
          hits.push({
            id: `hit_ver_${ver.id}`,
            title: ver.title,
            snippet: ver.changeDescription || ver.plainTextSnapshot,
            view: 'versions',
            viewLabel: t.nav.viewLabels.versions,
            targetId: ver.id,
          });
        }
      });

      sourceReferences.forEach((ref) => {
        if (
          ref.title.toLowerCase().includes(q) ||
          ref.creator.toLowerCase().includes(q) ||
          ref.publisherOrPlatform.toLowerCase().includes(q) ||
          ref.notes.toLowerCase().includes(q) ||
          ref.sourceUrl.toLowerCase().includes(q)
        ) {
          hits.push({
            id: `hit_ref_${ref.id}`,
            title: ref.title || ref.sourceUrl || t.references.unnamedRef,
            snippet: ref.notes || ref.sourceUrl,
            view: 'references',
            viewLabel: t.nav.viewLabels.references,
            targetId: ref.id,
          });
        }
      });

      journalEntries.forEach((entry) => {
        if (
          entry.title.toLowerCase().includes(q) ||
          entry.body.toLowerCase().includes(q) ||
          entry.tags.some((tg) => tg.toLowerCase().includes(q))
        ) {
          hits.push({
            id: `hit_jrn_${entry.id}`,
            title:
              entry.title ||
              new Date(entry.entryTimestamp).toLocaleDateString(getIntlLocale(language)),
            snippet: entry.body,
            view: 'journal',
            viewLabel: t.nav.viewLabels.journal,
            targetId: entry.id,
          });
        }
      });
    }

    creativePreviews.forEach((pv) => {
      const inPreview =
        pv.conceptTitle.toLowerCase().includes(q) ||
        pv.conceptSummary.toLowerCase().includes(q) ||
        pv.fragments.some(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            f.summary.toLowerCase().includes(q)
        ) ||
        (pv.customSections ?? []).some(
          (sec) =>
            sec.title.toLowerCase().includes(q) ||
            sec.content.toLowerCase().includes(q)
        );
      if (inPreview) {
        hits.push({
          id: `hit_preview_${pv.id}`,
          title: pv.conceptTitle || t.nav.creativePreview,
          snippet: pv.conceptSummary,
          view: 'preview',
          viewLabel: t.nav.viewLabels.preview,
          targetId: pv.id,
        });
      }
    });

    return hits.slice(0, 12);
  }, [
    workspaceMode,
    searchQuery,
    canvasItems,
    creativeCanvases,
    chatThreads,
    archiveRecords,
    creativeVersions,
    sourceReferences,
    journalEntries,
    creativePreviews,
    language,
    t.app.unnamedItem,
    t.nav.creativePreview,
    t.nav.viewLabels,
    t.references.unnamedRef,
  ]);

  // Recent Activity Items (strictly mode-aware)
  const recentItems = useMemo<RecentActivityItem[]>(() => {
    const all: RecentActivityItem[] = [
      ...canvasItems.map((it) => ({
        id: it.id,
        title: it.title || it.fileName || t.app.unnamedItem,
        view: 'messy_space' as NavigationView,
        subtitle: t.nav.viewLabels.messySpace,
        updatedAt: it.updatedAt,
        targetId: it.id,
      })),
      ...creativeCanvases.map((cc) => ({
        id: cc.id,
        title: cc.title,
        view: 'creative_canvas' as NavigationView,
        subtitle: t.nav.viewLabels.creativeCanvas,
        updatedAt: cc.updatedAt,
        targetId: cc.id,
      })),
    ];

    if (workspaceMode === 'ai') {
      all.push(
        ...chatThreads.map((th) => ({
          id: th.id,
          title: th.title,
          view: 'chat' as NavigationView,
          subtitle: t.nav.viewLabels.chat,
          updatedAt: th.updatedAt,
          targetId: th.id,
        })),
        ...archiveRecords.map((ar) => ({
          id: ar.id,
          title: ar.editedTitle ?? ar.title,
          view: 'archive' as NavigationView,
          subtitle: t.nav.viewLabels.archive,
          updatedAt: ar.updatedAt,
          targetId: ar.id,
        }))
      );
    } else {
      all.push(
        ...creativeVersions.map((ver) => ({
          id: ver.id,
          title: ver.title,
          view: 'versions' as NavigationView,
          subtitle: t.nav.viewLabels.versions,
          updatedAt: ver.createdAt,
          targetId: ver.id,
        })),
        ...sourceReferences.map((ref) => ({
          id: ref.id,
          title: ref.title || ref.sourceUrl || t.references.unnamedRef,
          view: 'references' as NavigationView,
          subtitle: t.nav.viewLabels.references,
          updatedAt: ref.updatedAt,
          targetId: ref.id,
        })),
        ...journalEntries.map((entry) => ({
          id: entry.id,
          title:
            entry.title ||
            new Date(entry.entryTimestamp).toLocaleDateString(getIntlLocale(language)),
          view: 'journal' as NavigationView,
          subtitle: t.nav.viewLabels.journal,
          updatedAt: entry.updatedAt,
          targetId: entry.id,
        }))
      );
    }

    creativePreviews.forEach((pv) => {
      all.push({
        id: pv.id,
        title: pv.conceptTitle || t.nav.creativePreview,
        view: 'preview',
        subtitle: t.nav.viewLabels.preview,
        updatedAt: pv.updatedAt,
        targetId: pv.id,
      });
    });

    return all.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 7);
  }, [
    workspaceMode,
    canvasItems,
    creativeCanvases,
    chatThreads,
    archiveRecords,
    creativeVersions,
    sourceReferences,
    journalEntries,
    creativePreviews,
    language,
    t.app.unnamedItem,
    t.nav.creativePreview,
    t.nav.viewLabels,
    t.references.unnamedRef,
  ]);

  const jumpToTarget = (view: NavigationView, targetId: string) => {
    setActiveView(view);
    if (view === 'messy_space') {
      const targetItem = canvasItems.find((it) => it.id === targetId);
      if (targetItem?.spaceId && targetItem.spaceId !== activeSpaceId) {
        setActiveSpaceId(targetItem.spaceId);
        writeLocalActiveId('messy_space', targetItem.spaceId);
      }
      setHighlightedCanvasId(targetId);
      window.setTimeout(() => setHighlightedCanvasId(null), 2400);
    } else if (view === 'creative_canvas') {
      setActiveCreativeCanvasId(targetId);
      writeLocalActiveId('creative_canvas', targetId);
    } else if (view === 'preview') {
      if (creativePreviews.some((p) => p.id === targetId)) {
        setActivePreviewId(targetId);
        writeLocalActiveId('preview', targetId);
      }
    } else if (view === 'chat') {
      setActiveThreadId(targetId);
    } else if (view === 'archive') {
      setSelectedArchiveId(targetId);
      setArchiveJumpNonce((n) => n + 1);
    } else if (view === 'versions') {
      setHighlightedVersionId(targetId);
    } else if (view === 'journal') {
      setHighlightedJournalId(targetId);
    }
  };

  if (isLoading) {
    return (
      <div className="h-[100dvh] w-screen flex items-center justify-center bg-[#F6F5F0] dark:bg-[#161715] text-[#4F4D47] dark:text-[#C2BEB5] text-sm px-4 text-center">
        {t.app.loadingWorkspace}
      </div>
    );
  }

  const showRightChatColumn =
    workspaceMode === 'ai' && rightChatOpen && activeView !== 'chat';

  // Keep activeThreadId aligned with ChatPanel's fallback so isSending & Stop button
  // always reflect the thread actually displayed to the user.
  const resolvedActiveThreadId = chatThreads.some((th) => th.id === activeThreadId)
    ? activeThreadId
    : chatThreads[0]?.id ?? '';

  const activeViewLabel =
    activeView === 'messy_space'
      ? t.nav.viewLabels.messySpace
      : activeView === 'creative_canvas'
        ? t.nav.viewLabels.creativeCanvas
        : activeView === 'chat'
          ? t.nav.viewLabels.chat
          : activeView === 'archive'
            ? t.nav.viewLabels.archive
            : activeView === 'preview'
              ? t.nav.viewLabels.preview
              : activeView === 'versions'
                ? t.nav.viewLabels.versions
                : activeView === 'references'
                  ? t.nav.viewLabels.references
                  : activeView === 'research_library'
                    ? t.nav.viewLabels.research_library
                    : activeView === 'journal'
                      ? t.nav.viewLabels.journal
                      : t.nav.viewLabels.settings;

  return (
    <div className="h-[100dvh] w-screen flex overflow-hidden bg-[#F6F5F0] dark:bg-[#161715] text-[#1E1F1C] dark:text-[#ECEAE4]">
      <input
        ref={quickImageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleQuickFileUpload(e.target.files, 'image');
          e.target.value = '';
        }}
      />
      <input
        ref={quickDocInputRef}
        type="file"
        accept=".txt,.md,.markdown,.pdf,.json,.csv,.doc,.docx,text/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleQuickFileUpload(e.target.files, 'document');
          e.target.value = '';
        }}
      />

      {/* Column 1: Left Navigation Sidebar (Inline on md+, Drawer on < md) */}
      <LeftSidebar
        workspaceMode={workspaceMode}
        activeView={activeView}
        onSelectView={(view) => {
          if (view === 'settings') {
            setDefaultSettingsSection('appearance');
            setSettingsSectionJumpNonce((n) => n + 1);
          }
          if (view === 'archive') {
            setArchiveJumpNonce(0);
          }
          setActiveView(view);
        }}
        collapsed={leftCollapsed}
        onToggleCollapse={() => setLeftCollapsed((prev) => !prev)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchResults={searchResults}
        onSelectSearchResult={(hit) => {
          jumpToTarget(hit.view, hit.targetId);
          setSearchQuery('');
        }}
        recentItems={recentItems}
        onSelectRecentItem={(recent) =>
          jumpToTarget(recent.view, recent.targetId)
        }
        onQuickCreateInspiration={(type) => void handleQuickCreateInspiration(type)}
        syncState={syncResult.state}
        syncPendingCount={syncResult.pendingCount}
        syncConflictCount={syncResult.conflicts.length}
        onOpenSyncSettings={() => {
          setDefaultSettingsSection('data');
          setSettingsSectionJumpNonce((n) => n + 1);
          setActiveView('settings');
        }}
        onOpenNotices={() => {
          setDefaultNoticeDoc('privacy');
          setDefaultSettingsSection('notices');
          setSettingsSectionJumpNonce((n) => n + 1);
          setActiveView('settings');
        }}
      />

      {/* Column 2: Center Main Workspace */}
      <main className="flex-1 min-w-0 h-full relative flex flex-col overflow-hidden">
        {/* Compact Mobile Header (< md) */}
        <div className="md:hidden h-12 px-3 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label={t.app.openNavDrawerAria}
              className="p-2 -ml-1 rounded-md text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
              {activeViewLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="w-8">
              <SyncStatusBadge
                state={syncResult.state}
                pendingCount={syncResult.pendingCount}
                conflictCount={syncResult.conflicts.length}
                compact={true}
                onClick={() => {
                  setDefaultSettingsSection('data');
                  setSettingsSectionJumpNonce((n) => n + 1);
                  setActiveView('settings');
                }}
              />
            </div>

            {workspaceMode === 'ai' && activeView !== 'chat' && (
              <button
                type="button"
                onClick={() => setRightChatOpen((prev) => !prev)}
                aria-label={t.app.openChatSidebarTitle}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#232421] text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#2D2F2B] cursor-pointer shrink-0"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
                <span>{t.nav.chatWithBuddiesSub}</span>
              </button>
            )}
          </div>
        </div>

        {/* Non-blocking Storage Quota Warning */}
        {(quotaErrorAlert || (storageHealth.isLowSpace && !lowSpaceDismissed)) && (
          <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-950 dark:text-amber-200 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {quotaErrorAlert ? t.sync.storageQuotaError : t.sync.storageLowWarning}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setQuotaErrorAlert(false);
                setLowSpaceDismissed(true);
              }}
              aria-label={t.sync.close}
              className="p-1 rounded hover:bg-amber-200/50 dark:hover:bg-amber-800/40 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Non-intrusive Offline-First Privacy Indicator */}
        {!isOnline && (
          <div className="px-4 py-1.5 bg-[#EFECE5] dark:bg-[#222420] border-b border-[#1E1F1C]/10 dark:border-white/10 text-xs text-[#3C3B36] dark:text-[#D5D1C8] flex items-center gap-2 shrink-0">
            <WifiOff className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
            <span className="font-medium shrink-0">{t.sync.offlineBannerTitle}</span>
            <span className="text-[#5D5B55] dark:text-[#A8A49B] truncate">
              {t.sync.offlineBannerDesc}
            </span>
          </div>
        )}

        {/* Active View Area */}
        <div className="flex-1 min-h-0 relative flex flex-col overflow-hidden">
          {activeView === 'messy_space' && (
            <MessySpace
              workspaceMode={workspaceMode}
              spaces={messySpaces}
              activeSpaceId={activeSpaceId}
              onSelectSpace={handleSelectSpace}
              onCreateSpace={handleCreateSpace}
              onRenameSpace={handleRenameSpace}
              onDeleteSpace={handleDeleteSpace}
              items={activeSpaceCanvasItems}
              highlightedItemId={highlightedCanvasId}
              canUndo={spaceHistoryCounts.canUndo}
              canRedo={spaceHistoryCounts.canRedo}
              undoRedoNotice={spaceUndoRedoNotice}
              onUndo={handleUndoMessySpace}
              onRedo={handleRedoMessySpace}
              onBreakCoalesce={handleBreakSpaceCoalesce}
              onBeginItemInteraction={handleBeginSpaceInteraction}
              onEndItemInteraction={handleEndSpaceInteraction}
              onCreateItem={handleCreateCanvasItem}
              onUpdateItem={handleUpdateCanvasItem}
              onMoveItemToSpace={handleMoveCanvasItemToSpace}
              onDeleteItems={handleDeleteCanvasItems}
              onSendItemsToChat={
                workspaceMode === 'ai' ? handleSendItemsToChat : undefined
              }
            />
          )}

          {activeView === 'creative_canvas' && (
            <CreativeCanvasView
              workspaceMode={workspaceMode}
              canvases={creativeCanvases}
              activeCanvasId={activeCreativeCanvasId}
              messyItems={canvasItems}
              messySpaces={messySpaces}
              personalTemplates={personalTemplates}
              onSavePersonalTemplate={handleSavePersonalTemplate}
              onDeletePersonalTemplate={handleDeletePersonalTemplate}
              onSelectCanvas={handleSelectCreativeCanvas}
              onCreateCanvas={handleCreateCreativeCanvas}
              onSaveCanvas={handleSaveCreativeCanvas}
              onDeleteCanvas={handleDeleteCreativeCanvas}
              onJumpToMessyItem={(itemId) => jumpToTarget('messy_space', itemId)}
            />
          )}

          {workspaceMode === 'ai' && activeView === 'chat' && (
            <div className="flex-1 min-h-0 min-w-0 flex bg-[#F6F5F0] dark:bg-[#161715]">
              <div className="w-full h-full min-h-0 min-w-0">
                <ChatPanel
                  threads={chatThreads}
                  folders={chatFolders}
                  tags={chatTags}
                  activeThreadId={resolvedActiveThreadId}
                  onSelectThread={setActiveThreadId}
                  onCreateThread={handleCreateThread}
                  onRenameThread={handleRenameThread}
                  onToggleStarThread={handleToggleStarThread}
                  onMoveThreadToFolder={handleMoveThreadToFolder}
                  onToggleThreadTag={handleToggleThreadTag}
                  onCreateFolder={handleCreateChatFolder}
                  onRenameFolder={handleRenameChatFolder}
                  onDeleteFolder={handleDeleteChatFolder}
                  onCreateTag={handleCreateChatTag}
                  onRenameTag={handleRenameChatTag}
                  onDeleteTag={handleDeleteChatTag}
                  onToggleArchiveThread={handleToggleArchiveThread}
                  onDeleteThread={handleDeleteThread}
                  onSendMessage={handleSendMessage}
                  onClearThreadMessages={handleClearThreadMessages}
                  onRetryOfflineMessage={handleRetryOfflineMessage}
                  onCancelRequest={cancelBuddyThreadRequest}
                  activeRequestProgress={buddyProgressByThread[resolvedActiveThreadId]}
                  isSending={Boolean(pendingBuddyThreads[resolvedActiveThreadId])}
                  connectionMode={buddyConnectionStatus.mode}
                  connectedModelLabel={
                    buddyConnectionStatus.profile?.modelIdentifier ||
                    buddyConnectionStatus.profile?.displayName
                  }
                  isOnline={isOnline}
                  isLocalBuddyModel={buddyConnectionStatus.isLocalModel}
                  authorisedArchiveSummary={authorisedArchiveSummary}
                  canvasItems={canvasItems}
                  creativeCanvases={creativeCanvases}
                  archiveRecords={archiveRecords}
                  researchRecords={researchRecords}
                  messageAnnotations={messageAnnotations}
                  aiConnections={aiConnections}
                  activeBuddyId={buddyConnectionStatus.profile?.id ?? DEFAULT_BUDDY_ID}
                  onSaveAnnotation={handleSaveMessageAnnotation}
                  onDeleteAnnotation={handleDeleteMessageAnnotation}
                  onToggleThreadBuddyAccess={handleToggleThreadBuddyAccess}
                  prefillPrompt={chatPrefill}
                  onConsumePrefill={() => setChatPrefill('')}
                  isSidebarMode={false}
                />
              </div>
            </div>
          )}

          {workspaceMode === 'ai' && activeView === 'archive' && (
            <AiArchiveView
              records={archiveRecords}
              projects={archiveProjects}
              folders={archiveFolders}
              tags={archiveTags}
              messageAnnotations={messageAnnotations}
              aiConnections={aiConnections}
              aiFeatureRouting={aiFeatureRouting}
              selectedRecordId={selectedArchiveId}
              onSelectRecord={setSelectedArchiveId}
              onImportRecords={handleImportExternalArchiveRecords}
              onUpdateRecord={handleUpdateArchiveRecord}
              onDeleteRecord={handleDeleteArchiveRecord}
              onCreateProject={handleCreateArchiveProject}
              onRenameProject={handleRenameArchiveProject}
              onDeleteProject={handleDeleteArchiveProject}
              onCreateFolder={handleCreateArchiveFolder}
              onRenameFolder={handleRenameArchiveFolder}
              onDeleteFolder={handleDeleteArchiveFolder}
              onCreateTag={handleCreateArchiveTag}
              onRenameTag={handleRenameArchiveTag}
              onDeleteTag={handleDeleteArchiveTag}
              onSaveAnnotation={handleSaveMessageAnnotation}
              onDeleteAnnotation={handleDeleteMessageAnnotation}
              mobileOpenDetailSignal={archiveJumpNonce}
            />
          )}

          {activeView === 'preview' && (
            <CreativePreviewView
              workspaceMode={workspaceMode}
              previews={creativePreviews}
              activePreviewId={activePreviewId}
              canvasItems={canvasItems}
              creativeCanvases={creativeCanvases}
              messySpaces={messySpaces}
              chatThreads={chatThreads}
              archiveRecords={archiveRecords}
              messageAnnotations={messageAnnotations}
              aiConnections={aiConnections}
              aiFeatureRouting={aiFeatureRouting}
              aiSummaries={aiSummaries}
              personalTemplates={personalTemplates}
              mediaDisplayMode={previewMediaMode}
              onChangeMediaDisplayMode={handleChangePreviewMediaMode}
              onSelectPreview={handleSelectPreview}
              onCreatePreview={handleCreatePreview}
              onUpdatePreview={handleUpdateCreativePreview}
              onDeletePreview={handleDeletePreview}
              onPropagateSharedItem={handlePropagateSharedPreviewItem}
              onSavePersonalTemplate={handleSavePersonalTemplate}
              onDeletePersonalTemplate={handleDeletePersonalTemplate}
              onSaveSummary={handleSaveAiSummary}
              onDeleteSummary={handleDeleteAiSummary}
              onJumpToCanvasItem={(itemId) => jumpToTarget('messy_space', itemId)}
              onNavigateToSettings={() => {
                setDefaultSettingsSection(
                  workspaceMode === 'ai' ? 'connections' : 'experience'
                );
                setActiveView('settings');
              }}
            />
          )}

          {workspaceMode === 'anti_ai' && activeView === 'versions' && (
            <CreativeVersionHistoryView
              snapshots={creativeVersions}
              config={versionHistoryConfig}
              creativePreviews={creativePreviews}
              activePreviewId={activePreviewId}
              canvasItems={canvasItems}
              creativeCanvases={creativeCanvases}
              highlightedSnapshotId={highlightedVersionId}
              onCreateSnapshot={handleCreateVersionSnapshot}
              onSaveConfig={handleSaveVersionHistoryConfig}
              onRestoreSnapshot={handleRestoreVersionSnapshot}
              onDuplicateSnapshot={handleDuplicateVersionSnapshot}
              onDeleteSnapshot={handleDeleteVersionSnapshot}
            />
          )}

          {workspaceMode === 'ai' && activeView === 'research_library' && (
            <ResearchLibraryView
              records={researchRecords}
              referenceAssets={referenceAssets}
              sourceReferences={sourceReferences}
              workspaceMode={workspaceMode}
              migrationBatches={migrationBatches}
              aiRouting={aiFeatureRouting}
              aiProfiles={aiConnections}
              onSaveRecord={handleSaveResearchRecord}
              onSaveRecordsBatch={handleSaveResearchRecordsBatch}
              onSaveSourceReferencesBatch={handleSaveSourceReferencesBatch}
              onDeleteSourceReferencesBatch={handleDeleteSourceReferencesBatch}
              onDeleteRecordsBatch={handleDeleteResearchRecordsBatch}
              onSaveMigrationBatches={handleSaveMigrationBatches}
              onCommitMigrationAtomic={handleCommitMigrationAtomic}
              onReadPersistedMigrationState={handleReadPersistedMigrationState}
              onSaveReferenceAsset={handleSaveReferenceAsset}
              onSaveReferenceAssetsBatch={handleSaveReferenceAssetsBatch}
              onHasReferenceAsset={handleHasReferenceAsset}
              onDeleteReferenceAssetsBatch={handleDeleteReferenceAssetsBatch}
            />
          )}

          {workspaceMode === 'anti_ai' && activeView === 'references' && (
            <SourceReferenceTrackerView
              references={sourceReferences}
              referenceAssets={referenceAssets}
              researchRecords={researchRecords}
              workspaceMode={workspaceMode}
              migrationBatches={migrationBatches}
              storageHealth={storageHealth}
              canvasItems={canvasItems}
              creativeCanvases={creativeCanvases}
              isOnline={isOnline}
              onSaveReference={handleSaveSourceReference}
              onSaveReferencesBatch={handleSaveSourceReferencesBatch}
              onSaveResearchRecordsBatch={handleSaveResearchRecordsBatch}
              onDeleteResearchRecordsBatch={handleDeleteResearchRecordsBatch}
              onSaveMigrationBatches={handleSaveMigrationBatches}
              onCommitMigrationAtomic={handleCommitMigrationAtomic}
              onReadPersistedMigrationState={handleReadPersistedMigrationState}
              onDeleteReference={handleDeleteSourceReference}
              onDeleteReferencesBatch={handleDeleteSourceReferencesBatch}
              onSaveReferenceAsset={handleSaveReferenceAsset}
              onSaveReferenceAssetsBatch={handleSaveReferenceAssetsBatch}
              onHasReferenceAsset={handleHasReferenceAsset}
              onDeleteReferenceAssetsBatch={handleDeleteReferenceAssetsBatch}
              onJumpToMessyItem={(itemId) => jumpToTarget('messy_space', itemId)}
              onJumpToCreativeCanvas={(canvasId) =>
                jumpToTarget('creative_canvas', canvasId)
              }
            />
          )}

          {workspaceMode === 'anti_ai' && activeView === 'journal' && (
            <CreativeProcessJournalView
              entries={journalEntries}
              canvasItems={canvasItems}
              creativeCanvases={creativeCanvases}
              creativeVersions={creativeVersions}
              sourceReferences={sourceReferences}
              highlightedEntryId={highlightedJournalId}
              onSaveEntry={handleSaveJournalEntry}
              onDeleteEntry={handleDeleteJournalEntry}
              onJumpToMessyItem={(itemId) => jumpToTarget('messy_space', itemId)}
              onJumpToCreativeCanvas={(canvasId) =>
                jumpToTarget('creative_canvas', canvasId)
              }
              onJumpToVersion={(snapshotId) =>
                jumpToTarget('versions', snapshotId)
              }
              onJumpToReference={(refId) => jumpToTarget('references', refId)}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              workspaceMode={workspaceMode}
              onChangeWorkspaceMode={handleChangeWorkspaceMode}
              appearance={appearance}
              onChangeAppearance={handleChangeAppearance}
              aiConnections={aiConnections}
              aiFeatureRouting={aiFeatureRouting}
              onSaveConnection={handleSaveAiConnection}
              onDeleteConnection={handleDeleteAiConnection}
              onUpdateFeatureRouting={handleUpdateAiRouting}
              archiveRecords={archiveRecords}
              onUpdateArchiveRecord={handleUpdateArchiveRecord}
              onBulkUpdateArchiveRecords={handleBulkUpdateArchiveRecords}
              messySpaces={messySpaces}
              canvasItems={canvasItems}
              creativeCanvases={creativeCanvases}
              creativePreviews={creativePreviews}
              messageAnnotations={messageAnnotations}
              onUpdateCanvasItem={handleUpdateCanvasItem}
              onUpdateCreativeCanvas={handleSaveCreativeCanvas}
              onSaveAnnotation={handleSaveMessageAnnotation}
              onDeleteAnnotation={handleDeleteMessageAnnotation}
              aiSummariesCount={aiSummaries.length}
              personalTemplates={personalTemplates}
              chatThreads={chatThreads}
              creativeVersions={creativeVersions}
              sourceReferences={sourceReferences}
              researchRecords={researchRecords}
              journalEntries={journalEntries}
              storageHealth={storageHealth}
              syncResult={syncResult}
              onRequestPersistentStorage={handleRequestPersistentStorage}
              onTriggerSyncNow={handleTriggerSyncNow}
              onResolveSyncConflict={handleResolveSyncConflict}
              onDataChanged={loadWorkspace}
              onResetDemoData={handleResetDemoData}
              defaultSection={defaultSettingsSection}
              defaultNoticeDoc={defaultNoticeDoc}
              sectionJumpNonce={settingsSectionJumpNonce}
              legalNoticeState={legalNoticeState}
              onUpdateLegalNoticeState={handleUpdateLegalNoticeState}
              onOpenWelcomeModal={() => setWelcomeModalOpen(true)}
            />
          )}

          {/* Reopen Right Chat Trigger when collapsed on tablet/desktop (AI Mode only) */}
          {workspaceMode === 'ai' && !rightChatOpen && activeView !== 'chat' && (
            <button
              type="button"
              onClick={() => setRightChatOpen(true)}
              title={t.app.openChatSidebarTitle}
              className="hidden md:flex absolute right-4 bottom-4 z-20 items-center gap-2 px-3.5 py-2 rounded-lg bg-[#2F5E4E] text-white text-xs font-medium shadow-md hover:bg-[#264D40] transition-colors cursor-pointer"
            >
              <PanelRightOpen className="w-4 h-4" />
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{t.app.openChatSidebarBtn}</span>
            </button>
          )}
        </div>
      </main>

      {/* Column 3: Collapsible Right Chat Panel (AI Mode only) */}
      {showRightChatColumn && (
        <>
          <div
            className="fixed inset-0 z-30 bg-black/40 lg:hidden"
            onClick={() => setRightChatOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 right-0 z-40 w-full max-w-[100vw] sm:w-[390px] sm:max-w-[92vw] lg:static lg:z-auto lg:w-[380px] xl:w-[420px] shrink-0 h-full border-l border-[#1E1F1C]/10 dark:border-white/10 flex flex-col shadow-xl lg:shadow-none bg-[#FAF9F5] dark:bg-[#1C1D1B]">
            <ChatPanel
              threads={chatThreads}
              folders={chatFolders}
              tags={chatTags}
              activeThreadId={resolvedActiveThreadId}
              onSelectThread={setActiveThreadId}
              onCreateThread={handleCreateThread}
              onRenameThread={handleRenameThread}
              onToggleStarThread={handleToggleStarThread}
              onMoveThreadToFolder={handleMoveThreadToFolder}
              onToggleThreadTag={handleToggleThreadTag}
              onCreateFolder={handleCreateChatFolder}
              onRenameFolder={handleRenameChatFolder}
              onDeleteFolder={handleDeleteChatFolder}
              onCreateTag={handleCreateChatTag}
              onRenameTag={handleRenameChatTag}
              onDeleteTag={handleDeleteChatTag}
              onToggleArchiveThread={handleToggleArchiveThread}
              onDeleteThread={handleDeleteThread}
              onSendMessage={handleSendMessage}
              onClearThreadMessages={handleClearThreadMessages}
              onRetryOfflineMessage={handleRetryOfflineMessage}
              onCancelRequest={cancelBuddyThreadRequest}
              activeRequestProgress={buddyProgressByThread[resolvedActiveThreadId]}
              isSending={Boolean(pendingBuddyThreads[resolvedActiveThreadId])}
              connectionMode={buddyConnectionStatus.mode}
              connectedModelLabel={
                buddyConnectionStatus.profile?.modelIdentifier ||
                buddyConnectionStatus.profile?.displayName
              }
              isOnline={isOnline}
              isLocalBuddyModel={buddyConnectionStatus.isLocalModel}
              authorisedArchiveSummary={authorisedArchiveSummary}
              canvasItems={canvasItems}
              creativeCanvases={creativeCanvases}
              archiveRecords={archiveRecords}
              researchRecords={researchRecords}
              messageAnnotations={messageAnnotations}
              aiConnections={aiConnections}
              activeBuddyId={buddyConnectionStatus.profile?.id ?? DEFAULT_BUDDY_ID}
              onSaveAnnotation={handleSaveMessageAnnotation}
              onDeleteAnnotation={handleDeleteMessageAnnotation}
              onToggleThreadBuddyAccess={handleToggleThreadBuddyAccess}
              prefillPrompt={chatPrefill}
              onConsumePrefill={() => setChatPrefill('')}
              isSidebarMode={true}
              onCollapseSidebar={() => setRightChatOpen(false)}
            />
          </div>
        </>
      )}
      {/* First-Use & Updated Privacy/Terms/Backup Notice Modal */}
      <WelcomeNoticeModal
        isOpen={welcomeModalOpen}
        isVersionUpdate={Boolean(
          legalNoticeState?.welcomeDismissedAt &&
            legalNoticeState.noticeVersion !== CURRENT_NOTICE_VERSION
        )}
        onDismiss={handleDismissWelcomeNotice}
        onOpenDocument={(docId) => {
          handleDismissWelcomeNotice();
          setDefaultNoticeDoc(docId);
          setDefaultSettingsSection('notices');
          setSettingsSectionJumpNonce((n) => n + 1);
          setActiveView('settings');
        }}
      />
    </div>
  );
};

export default function App() {
  const [appLanguage, setAppLanguage] = useState<AppLanguage>(
    readInitialCachedLanguage
  );

  const handleChangeLanguage = useCallback((lang: AppLanguage) => {
    setAppLanguage(lang);
    void saveAppLanguage(lang);
  }, []);

  return (
    <I18nProvider language={appLanguage} onChangeLanguage={handleChangeLanguage}>
      <WorkspaceShell onSyncLanguageFromDb={setAppLanguage} />
    </I18nProvider>
  );
}
