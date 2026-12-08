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
  CanvasItem,
  ChatFolder,
  ChatTag,
  ChatThread,
  CreativeCanvasDoc,
  CreativeJournalEntry,
  CreativePreviewData,
  CreativeVersionSnapshot,
  LegalNoticeState,
  PreviewMediaDisplayMode,
  SourceReferenceRecord,
  StorageHealthInfo,
  SyncConflictItem,
  SyncEntityType,
  SyncQueueEntry,
  SyncServiceConfig,
  VersionHistoryConfig,
  WorkspaceMode,
} from '../types/models';
import {
  getDefaultAiConnectionProfiles,
  getDefaultAiFeatureRouting,
  localizeDemoConnectionProfiles,
  normalizeAiFeatureRouting,
} from './aiConnectionManager';
import {
  createDemoArchiveRecords,
  createDemoCanvasItems,
  createDemoChatThreads,
  createDemoCreativeCanvases,
  createDemoCreativePreview,
  localizeDemoArchiveRecords,
  localizeDemoCanvasItems,
  localizeDemoChatThreads,
  localizeDemoCreativeCanvases,
  localizeDemoCreativePreview,
} from './demoData';
import {
  resolveInitialWorkspaceMode,
  setRuntimeWorkspaceMode,
  writeCachedWorkspaceMode,
} from './workspaceMode';
import {
  readCachedLegalNoticeState,
  writeCachedLegalNoticeState,
} from './legalNotices';

export const DB_NAME = 'messy-inspiration-db';
/**
 * Safe incremental schema version: preserves all existing stores and records.
 * v4 adds creativeCanvases and syncQueue stores.
 * v5 adds creativeVersions, sourceReferences, and journalEntries stores without altering existing data.
 */
const DB_VERSION = 5;

export const STORES = {
  CANVAS: 'canvasItems',
  CREATIVE_CANVASES: 'creativeCanvases',
  THREADS: 'chatThreads',
  ARCHIVE: 'archiveRecords',
  PREVIEW: 'creativePreview',
  AI_SUMMARIES: 'aiSummaries',
  AI_CONNECTIONS: 'aiConnections',
  SYNC_QUEUE: 'syncQueue',
  CREATIVE_VERSIONS: 'creativeVersions',
  SOURCE_REFERENCES: 'sourceReferences',
  JOURNAL_ENTRIES: 'journalEntries',
  META: 'appMeta',
} as const;

export class StorageQuotaError extends Error {
  constructor(message = 'Local browser storage quota exceeded') {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      // Only create stores if they don't already exist — never delete or clear existing stores!
      if (!db.objectStoreNames.contains(STORES.CANVAS)) {
        db.createObjectStore(STORES.CANVAS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.CREATIVE_CANVASES)) {
        db.createObjectStore(STORES.CREATIVE_CANVASES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.THREADS)) {
        db.createObjectStore(STORES.THREADS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.ARCHIVE)) {
        db.createObjectStore(STORES.ARCHIVE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.PREVIEW)) {
        db.createObjectStore(STORES.PREVIEW, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.AI_SUMMARIES)) {
        db.createObjectStore(STORES.AI_SUMMARIES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.AI_CONNECTIONS)) {
        db.createObjectStore(STORES.AI_CONNECTIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.SYNC_QUEUE)) {
        db.createObjectStore(STORES.SYNC_QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.CREATIVE_VERSIONS)) {
        db.createObjectStore(STORES.CREATIVE_VERSIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.SOURCE_REFERENCES)) {
        db.createObjectStore(STORES.SOURCE_REFERENCES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.JOURNAL_ENTRIES)) {
        db.createObjectStore(STORES.JOURNAL_ENTRIES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.META)) {
        db.createObjectStore(STORES.META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

function getAllFromStore<T>(storeName: string): Promise<T[]> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result as T[]);
        req.onerror = () => reject(req.error);
      })
  );
}

function getByKey<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
      })
  );
}

function putInStore<T>(storeName: string, value: T): Promise<void> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.put(value);
        req.onsuccess = () => resolve();
        req.onerror = () => {
          const err = req.error;
          if (err && (err.name === 'QuotaExceededError' || /quota/i.test(err.message))) {
            window.dispatchEvent(new CustomEvent('messy-storage-quota-error'));
            reject(new StorageQuotaError(err.message));
            return;
          }
          reject(err);
        };
      })
  );
}

function deleteFromStore(storeName: string, key: IDBValidKey): Promise<void> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      })
  );
}

function clearStore(storeName: string): Promise<void> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      })
  );
}

/**
 * Non-destructive record normalization for existing v1 records on load.
 */
function normalizeChatThread(thread: ChatThread): ChatThread {
  return {
    ...thread,
    isStarred: Boolean(thread.isStarred),
    folderId: thread.folderId ?? null,
    tagIds: Array.isArray(thread.tagIds) ? thread.tagIds : [],
    isArchived: Boolean(thread.isArchived),
    messages: (thread.messages ?? []).map((m) => ({
      ...m,
      responseMode: m.responseMode ?? (m.role === 'assistant' ? 'mock' : undefined),
    })),
  };
}

function normalizeArchiveRecord(record: ArchiveRecord): ArchiveRecord {
  const existingBuddyAccess = record.buddyAccess ?? {
    allowWholeConversation: Object.values(record.readPermissions ?? {}).some(Boolean),
    messagePermissions: {},
  };

  return {
    ...record,
    schemaVersion: record.schemaVersion ?? 2,
    isArchived: Boolean(record.isArchived),
    sourcePlatform: record.sourcePlatform ?? 'other',
    originalFormat: record.originalFormat ?? 'seed',
    importedAt: record.importedAt ?? record.createdAt,
    tagIds: Array.isArray(record.tagIds) ? record.tagIds : [],
    buddyAccess: existingBuddyAccess,
  };
}

export const DEFAULT_VERSION_HISTORY_CONFIG: VersionHistoryConfig = {
  autoSnapshotEnabled: false,
  triggerMode: 'on_significant_edit',
  intervalMinutes: 15,
  maxAutoSnapshots: 30,
};

export interface InitialWorkspaceData {
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  chatThreads: ChatThread[];
  chatFolders: ChatFolder[];
  chatTags: ChatTag[];
  archiveRecords: ArchiveRecord[];
  archiveProjects: ArchiveProject[];
  archiveFolders: ArchiveFolder[];
  archiveTags: ArchiveTag[];
  creativePreview: CreativePreviewData;
  previewMediaMode: PreviewMediaDisplayMode;
  aiSummaries: AiSummaryRecord[];
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
  creativeVersions: CreativeVersionSnapshot[];
  versionHistoryConfig: VersionHistoryConfig;
  sourceReferences: SourceReferenceRecord[];
  journalEntries: CreativeJournalEntry[];
  appearance: AppearanceMode;
  appLanguage: AppLanguage;
  workspaceMode: WorkspaceMode;
  legalNoticeState: LegalNoticeState | null;
}

export async function initializeWorkspaceStorage(
  fallbackLanguage: AppLanguage = 'zh-TW'
): Promise<InitialWorkspaceData> {
  const [
    seededMeta,
    seededCreativeCanvasMeta,
    languageMeta,
    existingCanvas,
    existingCreativeCanvases,
    existingThreads,
    existingArchive,
    existingPreviews,
    existingConnections,
  ] = await Promise.all([
    getByKey<{ key: string; value: boolean }>(STORES.META, 'seeded_v1'),
    getByKey<{ key: string; value: boolean }>(STORES.META, 'seeded_creative_canvas_v1'),
    getByKey<{ key: string; value: AppLanguage }>(STORES.META, 'app_language'),
    getAllFromStore<CanvasItem>(STORES.CANVAS),
    getAllFromStore<CreativeCanvasDoc>(STORES.CREATIVE_CANVASES),
    getAllFromStore<ChatThread>(STORES.THREADS),
    getAllFromStore<ArchiveRecord>(STORES.ARCHIVE),
    getAllFromStore<CreativePreviewData>(STORES.PREVIEW),
    getAllFromStore<AiConnectionProfile>(STORES.AI_CONNECTIONS),
  ]);

  const activeLanguage: AppLanguage = languageMeta?.value ?? fallbackLanguage;

  const hasAnyExistingData =
    existingCanvas.length > 0 ||
    existingThreads.length > 0 ||
    existingArchive.length > 0 ||
    existingPreviews.length > 0;

  if (!seededMeta?.value && !hasAnyExistingData) {
    await seedInitialDemoDataIfEmpty(activeLanguage);
  } else if (!seededCreativeCanvasMeta?.value && existingCreativeCanvases.length === 0) {
    const demoCreative = createDemoCreativeCanvases(activeLanguage);
    await Promise.all([
      ...demoCreative.map((cc) => putInStore(STORES.CREATIVE_CANVASES, cc)),
      putInStore(STORES.META, { key: 'seeded_creative_canvas_v1', value: true }),
    ]);
  }

  const [
    canvasItems,
    creativeCanvases,
    chatThreads,
    archiveRecords,
    previewList,
    aiSummaries,
    aiConnections,
    creativeVersions,
    sourceReferences,
    journalEntries,
    routingMeta,
    appearanceMeta,
    workspaceModeMeta,
    versionConfigMeta,
    projectsMeta,
    foldersMeta,
    tagsMeta,
    chatFoldersMeta,
    chatTagsMeta,
    previewMediaModeMeta,
    legalNoticeMeta,
  ] = await Promise.all([
    getAllFromStore<CanvasItem>(STORES.CANVAS),
    getAllFromStore<CreativeCanvasDoc>(STORES.CREATIVE_CANVASES),
    getAllFromStore<ChatThread>(STORES.THREADS),
    getAllFromStore<ArchiveRecord>(STORES.ARCHIVE),
    getAllFromStore<CreativePreviewData>(STORES.PREVIEW),
    getAllFromStore<AiSummaryRecord>(STORES.AI_SUMMARIES),
    getAllFromStore<AiConnectionProfile>(STORES.AI_CONNECTIONS),
    getAllFromStore<CreativeVersionSnapshot>(STORES.CREATIVE_VERSIONS),
    getAllFromStore<SourceReferenceRecord>(STORES.SOURCE_REFERENCES),
    getAllFromStore<CreativeJournalEntry>(STORES.JOURNAL_ENTRIES),
    getByKey<{ key: string; value: AiFeatureRouting[] }>(
      STORES.META,
      'ai_feature_routing'
    ),
    getByKey<{ key: string; value: AppearanceMode }>(
      STORES.META,
      'appearance_mode'
    ),
    getByKey<{ key: string; value: WorkspaceMode }>(
      STORES.META,
      'workspace_mode'
    ),
    getByKey<{ key: string; value: VersionHistoryConfig }>(
      STORES.META,
      'version_history_config'
    ),
    getByKey<{ key: string; value: ArchiveProject[] }>(
      STORES.META,
      'archive_projects'
    ),
    getByKey<{ key: string; value: ArchiveFolder[] }>(
      STORES.META,
      'archive_folders'
    ),
    getByKey<{ key: string; value: ArchiveTag[] }>(
      STORES.META,
      'archive_tags'
    ),
    getByKey<{ key: string; value: ChatFolder[] }>(
      STORES.META,
      'chat_folders'
    ),
    getByKey<{ key: string; value: ChatTag[] }>(
      STORES.META,
      'chat_tags'
    ),
    getByKey<{ key: string; value: PreviewMediaDisplayMode }>(
      STORES.META,
      'preview_media_mode'
    ),
    getByKey<{ key: string; value: LegalNoticeState }>(
      STORES.META,
      'legal_notice_state'
    ),
  ]);

  const rawPreview = previewList[0] ?? createDemoCreativePreview(activeLanguage);
  const rawConnections =
    aiConnections.length > 0 ? aiConnections : existingConnections;

  let cachedPreviewMode: PreviewMediaDisplayMode = 'captions';
  try {
    const lsMode = localStorage.getItem('messy_preview_media_mode');
    if (lsMode === 'album' || lsMode === 'captions') cachedPreviewMode = lsMode;
  } catch {
    // ignore storage read issues
  }

  const resolvedMode = resolveInitialWorkspaceMode({
    dbSavedMode: workspaceModeMeta?.value ?? null,
  });
  if (
    resolvedMode.hasExplicitUserPreference &&
    (workspaceModeMeta?.value === 'ai' || workspaceModeMeta?.value === 'anti_ai')
  ) {
    writeCachedWorkspaceMode(workspaceModeMeta.value);
  }
  setRuntimeWorkspaceMode(resolvedMode.mode);

  return {
    canvasItems: localizeDemoCanvasItems(canvasItems, activeLanguage).sort(
      (a, b) => a.zIndex - b.zIndex
    ),
    creativeCanvases: localizeDemoCreativeCanvases(
      creativeCanvases,
      activeLanguage
    ).sort((a, b) => b.updatedAt - a.updatedAt),
    chatThreads: localizeDemoChatThreads(
      chatThreads.map(normalizeChatThread),
      activeLanguage
    ).sort((a, b) => b.updatedAt - a.updatedAt),
    chatFolders: Array.isArray(chatFoldersMeta?.value) ? chatFoldersMeta.value : [],
    chatTags: Array.isArray(chatTagsMeta?.value) ? chatTagsMeta.value : [],
    archiveRecords: localizeDemoArchiveRecords(
      archiveRecords.map(normalizeArchiveRecord),
      activeLanguage
    ).sort((a, b) => b.createdAt - a.createdAt),
    archiveProjects: Array.isArray(projectsMeta?.value) ? projectsMeta.value : [],
    archiveFolders: Array.isArray(foldersMeta?.value) ? foldersMeta.value : [],
    archiveTags: Array.isArray(tagsMeta?.value) ? tagsMeta.value : [],
    creativePreview: localizeDemoCreativePreview(rawPreview, activeLanguage),
    previewMediaMode: previewMediaModeMeta?.value ?? cachedPreviewMode,
    aiSummaries: aiSummaries.sort((a, b) => b.updatedAt - a.updatedAt),
    aiConnections: localizeDemoConnectionProfiles(rawConnections, activeLanguage),
    aiFeatureRouting: normalizeAiFeatureRouting(routingMeta?.value, activeLanguage),
    creativeVersions: creativeVersions.sort((a, b) => b.createdAt - a.createdAt),
    versionHistoryConfig: versionConfigMeta?.value
      ? { ...DEFAULT_VERSION_HISTORY_CONFIG, ...versionConfigMeta.value }
      : DEFAULT_VERSION_HISTORY_CONFIG,
    sourceReferences: sourceReferences.sort((a, b) => b.dateAdded - a.dateAdded),
    journalEntries: journalEntries.sort(
      (a, b) => Number(b.isPinned) - Number(a.isPinned) || b.entryTimestamp - a.entryTimestamp
    ),
    appearance: appearanceMeta?.value ?? 'system',
    appLanguage: activeLanguage,
    workspaceMode: resolvedMode.mode,
    legalNoticeState: legalNoticeMeta?.value ?? readCachedLegalNoticeState(),
  };
}

/**
 * Re-localizes ONLY unmodified application-provided demo records in memory and
 * persists those exact records in place without creating duplicates or touching
 * user-created or externally imported records.
 */
export async function syncDemoRecordsForLanguage(params: {
  language: AppLanguage;
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  creativePreview: CreativePreviewData | null;
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
}): Promise<{
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  creativePreview: CreativePreviewData | null;
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
}> {
  const { language } = params;
  const nextCanvas = localizeDemoCanvasItems(params.canvasItems, language);
  const nextCreativeCanvases = localizeDemoCreativeCanvases(
    params.creativeCanvases,
    language
  );
  const nextThreads = localizeDemoChatThreads(params.chatThreads, language);
  const nextArchive = localizeDemoArchiveRecords(params.archiveRecords, language);
  const nextPreview = params.creativePreview
    ? localizeDemoCreativePreview(params.creativePreview, language)
    : null;
  const nextConnections = localizeDemoConnectionProfiles(
    params.aiConnections,
    language
  );
  const nextRouting = normalizeAiFeatureRouting(
    params.aiFeatureRouting,
    language
  );

  const writes: Promise<void>[] = [];
  nextCanvas.forEach((item, idx) => {
    if (item !== params.canvasItems[idx] && item.origin === 'demo') {
      writes.push(putInStore(STORES.CANVAS, item));
    }
  });
  nextCreativeCanvases.forEach((cc, idx) => {
    if (cc !== params.creativeCanvases[idx] && cc.origin === 'demo') {
      writes.push(putInStore(STORES.CREATIVE_CANVASES, cc));
    }
  });
  nextThreads.forEach((thread, idx) => {
    if (thread !== params.chatThreads[idx] && thread.origin === 'demo') {
      writes.push(putInStore(STORES.THREADS, thread));
    }
  });
  nextArchive.forEach((rec, idx) => {
    if (rec !== params.archiveRecords[idx] && rec.origin === 'demo') {
      writes.push(putInStore(STORES.ARCHIVE, rec));
    }
  });
  if (nextPreview && nextPreview !== params.creativePreview) {
    writes.push(putInStore(STORES.PREVIEW, nextPreview));
  }
  nextConnections.forEach((conn, idx) => {
    if (conn !== params.aiConnections[idx] && conn.origin === 'demo') {
      writes.push(putInStore(STORES.AI_CONNECTIONS, conn));
    }
  });
  writes.push(
    putInStore(STORES.META, { key: 'ai_feature_routing', value: nextRouting })
  );

  await Promise.all(writes);

  return {
    canvasItems: nextCanvas,
    creativeCanvases: nextCreativeCanvases,
    chatThreads: nextThreads,
    archiveRecords: nextArchive,
    creativePreview: nextPreview,
    aiConnections: nextConnections,
    aiFeatureRouting: nextRouting,
  };
}

async function seedInitialDemoDataIfEmpty(
  language: AppLanguage = 'zh-TW'
): Promise<void> {
  const demoCanvas = createDemoCanvasItems(language);
  const demoCreativeCanvases = createDemoCreativeCanvases(language);
  const demoThreads = createDemoChatThreads(language);
  const demoArchive = createDemoArchiveRecords(language);
  const demoPreview = createDemoCreativePreview(language);
  const defaultConnections = getDefaultAiConnectionProfiles(language);
  const defaultRouting = getDefaultAiFeatureRouting(language);

  await Promise.all([
    ...demoCanvas.map((item) => putInStore(STORES.CANVAS, item)),
    ...demoCreativeCanvases.map((cc) => putInStore(STORES.CREATIVE_CANVASES, cc)),
    ...demoThreads.map((thread) => putInStore(STORES.THREADS, thread)),
    ...demoArchive.map((rec) => putInStore(STORES.ARCHIVE, rec)),
    putInStore(STORES.PREVIEW, demoPreview),
    ...defaultConnections.map((conn) => putInStore(STORES.AI_CONNECTIONS, conn)),
    putInStore(STORES.META, {
      key: 'ai_feature_routing',
      value: defaultRouting,
    }),
    putInStore(STORES.META, { key: 'seeded_v1', value: true }),
    putInStore(STORES.META, { key: 'seeded_creative_canvas_v1', value: true }),
  ]);
}

/**
 * Only called when the user explicitly confirms resetting to demo data inside Settings.
 */
export async function resetToDemoDataExplicit(
  language?: AppLanguage
): Promise<void> {
  const languageMeta = language
    ? undefined
    : await getByKey<{ key: string; value: AppLanguage }>(
        STORES.META,
        'app_language'
      );
  const activeLanguage: AppLanguage = language ?? languageMeta?.value ?? 'zh-TW';

  await Promise.all([
    clearStore(STORES.CANVAS),
    clearStore(STORES.CREATIVE_CANVASES),
    clearStore(STORES.THREADS),
    clearStore(STORES.ARCHIVE),
    clearStore(STORES.PREVIEW),
    clearStore(STORES.AI_SUMMARIES),
    clearStore(STORES.AI_CONNECTIONS),
    clearStore(STORES.SYNC_QUEUE),
    clearStore(STORES.CREATIVE_VERSIONS),
    clearStore(STORES.SOURCE_REFERENCES),
    clearStore(STORES.JOURNAL_ENTRIES),
    putInStore(STORES.META, { key: 'archive_projects', value: [] }),
    putInStore(STORES.META, { key: 'archive_folders', value: [] }),
    putInStore(STORES.META, { key: 'archive_tags', value: [] }),
    putInStore(STORES.META, { key: 'chat_folders', value: [] }),
    putInStore(STORES.META, { key: 'chat_tags', value: [] }),
  ]);
  await seedInitialDemoDataIfEmpty(activeLanguage);
}

// Persistent Sync Outbox Queue Helpers
export async function enqueueSyncMutation(
  entityType: SyncEntityType,
  entityId: string,
  operation: 'upsert' | 'delete',
  updatedAt = Date.now()
): Promise<void> {
  const id = `${entityType}:${entityId}`;
  const existing = await getByKey<SyncQueueEntry>(STORES.SYNC_QUEUE, id);
  const entry: SyncQueueEntry = {
    id,
    entityType,
    entityId,
    operation,
    updatedAt,
    attempts: existing?.attempts ?? 0,
    lastError: existing?.lastError,
  };
  await putInStore(STORES.SYNC_QUEUE, entry);
  window.dispatchEvent(new CustomEvent('messy-sync-queue-updated'));
}

export async function getSyncQueueEntries(): Promise<SyncQueueEntry[]> {
  const entries = await getAllFromStore<SyncQueueEntry>(STORES.SYNC_QUEUE);
  return entries.sort((a, b) => a.updatedAt - b.updatedAt);
}

export async function updateSyncQueueEntry(entry: SyncQueueEntry): Promise<void> {
  await putInStore(STORES.SYNC_QUEUE, entry);
  window.dispatchEvent(new CustomEvent('messy-sync-queue-updated'));
}

export async function removeSyncQueueEntries(ids: string[]): Promise<void> {
  await Promise.all(ids.map((id) => deleteFromStore(STORES.SYNC_QUEUE, id)));
  window.dispatchEvent(new CustomEvent('messy-sync-queue-updated'));
}

export async function clearSyncQueue(): Promise<void> {
  await clearStore(STORES.SYNC_QUEUE);
  window.dispatchEvent(new CustomEvent('messy-sync-queue-updated'));
}

// Sync Service Config & Conflicts
const DEFAULT_SYNC_CONFIG: SyncServiceConfig = {
  enabled: false,
  endpointUrl: '',
  hasAuthTokenConfigured: false,
  autoSyncOnReconnect: true,
};

export async function getSyncServiceConfig(): Promise<SyncServiceConfig> {
  const meta = await getByKey<{ key: string; value: SyncServiceConfig }>(
    STORES.META,
    'sync_service_config'
  );
  return meta?.value ? { ...DEFAULT_SYNC_CONFIG, ...meta.value } : DEFAULT_SYNC_CONFIG;
}

export async function saveSyncServiceConfig(config: SyncServiceConfig): Promise<void> {
  await putInStore(STORES.META, { key: 'sync_service_config', value: config });
}

export async function getSyncConflicts(): Promise<SyncConflictItem[]> {
  const meta = await getByKey<{ key: string; value: SyncConflictItem[] }>(
    STORES.META,
    'sync_conflicts'
  );
  return meta?.value ?? [];
}

export async function saveSyncConflicts(conflicts: SyncConflictItem[]): Promise<void> {
  await putInStore(STORES.META, { key: 'sync_conflicts', value: conflicts });
}

// Local Storage Quota & Persistence Diagnostics
export async function estimateLocalStorageHealth(): Promise<StorageHealthInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return {
      usedBytes: 0,
      quotaBytes: 0,
      usageRatio: 0,
      isLowSpace: false,
    };
  }
  try {
    const estimate = await navigator.storage.estimate();
    const usedBytes = estimate.usage ?? 0;
    const quotaBytes = estimate.quota ?? 0;
    const usageRatio = quotaBytes > 0 ? usedBytes / quotaBytes : 0;
    const persisted = navigator.storage.persisted
      ? await navigator.storage.persisted()
      : undefined;
    return {
      usedBytes,
      quotaBytes,
      usageRatio,
      isLowSpace: quotaBytes > 0 && usageRatio >= 0.8,
      persisted,
    };
  } catch {
    return {
      usedBytes: 0,
      quotaBytes: 0,
      usageRatio: 0,
      isLowSpace: false,
    };
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export interface SaveOptions {
  skipQueue?: boolean;
}

// Canvas Item CRUD
export async function saveCanvasItem(
  item: CanvasItem,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.CANVAS, item);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('canvas_item', item.id, 'upsert', item.updatedAt);
  }
}

export async function deleteCanvasItem(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.CANVAS, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('canvas_item', id, 'delete');
  }
}

// Creative Canvas CRUD
export async function saveCreativeCanvas(
  canvas: CreativeCanvasDoc,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.CREATIVE_CANVASES, canvas);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('creative_canvas', canvas.id, 'upsert', canvas.updatedAt);
  }
}

export async function deleteCreativeCanvas(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.CREATIVE_CANVASES, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('creative_canvas', id, 'delete');
  }
}

// Chat Thread CRUD
export async function saveChatThread(
  thread: ChatThread,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.THREADS, thread);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('chat_thread', thread.id, 'upsert', thread.updatedAt);
  }
}

export async function deleteChatThread(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.THREADS, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('chat_thread', id, 'delete');
  }
}

// External Archive Record CRUD
export async function saveArchiveRecord(
  record: ArchiveRecord,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.ARCHIVE, record);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('archive_record', record.id, 'upsert', record.updatedAt);
  }
}

export async function deleteArchiveRecord(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.ARCHIVE, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('archive_record', id, 'delete');
  }
}

// Creative Preview CRUD
export async function saveCreativePreview(
  preview: CreativePreviewData,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.PREVIEW, preview);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('creative_preview', preview.id, 'upsert', preview.updatedAt);
  }
}

// Creative Preview Mode 2 (AI Summary) CRUD — strictly separate from Mode 1 and original sources
export async function saveAiSummary(
  summary: AiSummaryRecord,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.AI_SUMMARIES, summary);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('ai_summary', summary.id, 'upsert', summary.updatedAt);
  }
}

export async function deleteAiSummary(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.AI_SUMMARIES, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('ai_summary', id, 'delete');
  }
}

// AI Connection Profiles & Routing CRUD
export async function saveAiConnectionProfile(
  profile: AiConnectionProfile
): Promise<void> {
  await putInStore(STORES.AI_CONNECTIONS, profile);
}

export async function deleteAiConnectionProfile(id: string): Promise<void> {
  await deleteFromStore(STORES.AI_CONNECTIONS, id);
}

export async function saveAiFeatureRouting(
  routing: AiFeatureRouting[]
): Promise<void> {
  await putInStore(STORES.META, { key: 'ai_feature_routing', value: routing });
}

// Appearance Preference
export async function saveAppearanceMode(mode: AppearanceMode): Promise<void> {
  await putInStore(STORES.META, { key: 'appearance_mode', value: mode });
  try {
    localStorage.setItem('messy_inspiration_theme', mode);
  } catch {
    // Ignore localStorage quota issues
  }
}

// Language Preference
export async function saveAppLanguage(language: AppLanguage): Promise<void> {
  await putInStore(STORES.META, { key: 'app_language', value: language });
  try {
    localStorage.setItem('messy_inspiration_lang', language);
  } catch {
    // Ignore localStorage quota issues
  }
}

// Archive Organization (Projects, Folders, Tags)
export async function saveArchiveProjects(
  projects: ArchiveProject[]
): Promise<void> {
  await putInStore(STORES.META, { key: 'archive_projects', value: projects });
}

export async function saveArchiveFolders(
  folders: ArchiveFolder[]
): Promise<void> {
  await putInStore(STORES.META, { key: 'archive_folders', value: folders });
}

export async function saveArchiveTags(tags: ArchiveTag[]): Promise<void> {
  await putInStore(STORES.META, { key: 'archive_tags', value: tags });
}

// Chat with Buddies Organization (Folders & Tags — strictly separate from External Archive)
export async function saveChatFolders(folders: ChatFolder[]): Promise<void> {
  await putInStore(STORES.META, { key: 'chat_folders', value: folders });
}

export async function saveChatTags(tags: ChatTag[]): Promise<void> {
  await putInStore(STORES.META, { key: 'chat_tags', value: tags });
}

// Creative Preview Related Images & Materials Display Preference
export async function savePreviewMediaMode(
  mode: PreviewMediaDisplayMode
): Promise<void> {
  await putInStore(STORES.META, { key: 'preview_media_mode', value: mode });
  try {
    localStorage.setItem('messy_preview_media_mode', mode);
  } catch {
    // Ignore localStorage quota issues
  }
}

// Workspace Mode Explicit User Preference (never called automatically on first boot)
export async function saveWorkspaceModePreference(
  mode: WorkspaceMode
): Promise<void> {
  setRuntimeWorkspaceMode(mode);
  writeCachedWorkspaceMode(mode);
  await putInStore(STORES.META, { key: 'workspace_mode', value: mode });
}

// Creative Version History CRUD & Config
export async function saveCreativeVersionSnapshot(
  snapshot: CreativeVersionSnapshot,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.CREATIVE_VERSIONS, snapshot);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('creative_version', snapshot.id, 'upsert', snapshot.createdAt);
  }
}

export async function deleteCreativeVersionSnapshot(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.CREATIVE_VERSIONS, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('creative_version', id, 'delete');
  }
}

export async function saveVersionHistoryConfig(
  config: VersionHistoryConfig
): Promise<void> {
  await putInStore(STORES.META, { key: 'version_history_config', value: config });
}

// Source & Reference Tracker CRUD
export async function saveSourceReference(
  ref: SourceReferenceRecord,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.SOURCE_REFERENCES, ref);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('source_reference', ref.id, 'upsert', ref.updatedAt);
  }
}

export async function deleteSourceReference(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.SOURCE_REFERENCES, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('source_reference', id, 'delete');
  }
}

// Manual Creative Process Journal CRUD
export async function saveJournalEntry(
  entry: CreativeJournalEntry,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.JOURNAL_ENTRIES, entry);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('journal_entry', entry.id, 'upsert', entry.updatedAt);
  }
}

export async function deleteJournalEntry(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.JOURNAL_ENTRIES, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('journal_entry', id, 'delete');
  }
}

export async function saveLegalNoticeState(state: LegalNoticeState): Promise<void> {
  writeCachedLegalNoticeState(state);
  await putInStore(STORES.META, { key: 'legal_notice_state', value: state });
}
