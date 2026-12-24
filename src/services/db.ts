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
  MessageAnnotation,
  MessySpaceDoc,
  MigrationBatchRecord,
  PersonalTemplateDoc,
  PreviewMediaDisplayMode,
  ReferenceAssetRecord,
  ResearchRecord,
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
  MIGRATION_BATCHES_META_KEY,
  validateMigrationBatches,
} from './migrationMetadata';
import {
  createDemoArchiveRecords,
  createDemoCanvasItems,
  createDemoChatThreads,
  createDemoCreativeCanvases,
  createDemoCreativePreview,
  createDemoMessySpaces,
  DEFAULT_SPACE_ID,
  localizeDemoArchiveRecords,
  localizeDemoCanvasItems,
  localizeDemoChatThreads,
  localizeDemoCreativeCanvases,
  localizeDemoCreativePreview,
  localizeDemoMessySpaces,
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
import { resolveAndAssignArchiveProjects } from './archiveProjectResolver';

export const DB_NAME = 'messy-inspiration-db';
/**
 * Safe incremental schema version: preserves all existing stores and records.
 * v4 adds creativeCanvases and syncQueue stores.
 * v5 adds creativeVersions, sourceReferences, and journalEntries stores without altering existing data.
 * v6 adds messySpaces and personalTemplates stores non-destructively.
 * v7 adds messageAnnotations store non-destructively without altering existing records.
 * v8 adds referenceAssets (content-addressed shared blobs) and researchRecords (AI Research Library) non-destructively.
 */
const DB_VERSION = 8;

export const STORES = {
  SPACES: 'messySpaces',
  CANVAS: 'canvasItems',
  CREATIVE_CANVASES: 'creativeCanvases',
  THREADS: 'chatThreads',
  ARCHIVE: 'archiveRecords',
  PREVIEW: 'creativePreview',
  PERSONAL_TEMPLATES: 'personalTemplates',
  AI_SUMMARIES: 'aiSummaries',
  AI_CONNECTIONS: 'aiConnections',
  SYNC_QUEUE: 'syncQueue',
  CREATIVE_VERSIONS: 'creativeVersions',
  SOURCE_REFERENCES: 'sourceReferences',
  REFERENCE_ASSETS: 'referenceAssets',
  RESEARCH_RECORDS: 'researchRecords',
  JOURNAL_ENTRIES: 'journalEntries',
  MESSAGE_ANNOTATIONS: 'messageAnnotations',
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
      if (!db.objectStoreNames.contains(STORES.SPACES)) {
        db.createObjectStore(STORES.SPACES, { keyPath: 'id' });
      }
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
      if (!db.objectStoreNames.contains(STORES.PERSONAL_TEMPLATES)) {
        db.createObjectStore(STORES.PERSONAL_TEMPLATES, { keyPath: 'id' });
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
      if (!db.objectStoreNames.contains(STORES.REFERENCE_ASSETS)) {
        db.createObjectStore(STORES.REFERENCE_ASSETS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.RESEARCH_RECORDS)) {
        db.createObjectStore(STORES.RESEARCH_RECORDS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.JOURNAL_ENTRIES)) {
        db.createObjectStore(STORES.JOURNAL_ENTRIES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.MESSAGE_ANNOTATIONS)) {
        db.createObjectStore(STORES.MESSAGE_ANNOTATIONS, { keyPath: 'id' });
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
  const legacyRawJson = (
    record as ArchiveRecord & { rawJson?: Record<string, unknown> }
  ).rawJson;

  return {
    ...record,
    schemaVersion: record.schemaVersion ?? 2,
    isArchived: Boolean(record.isArchived),
    sourcePlatform: record.sourcePlatform ?? 'other',
    originalFormat: record.originalFormat ?? 'seed',
    importedAt: record.importedAt ?? record.createdAt,
    tagIds: Array.isArray(record.tagIds) ? record.tagIds : [],
    buddyAccess: existingBuddyAccess,
    raw_json: record.raw_json ?? legacyRawJson,
  };
}

export const DEFAULT_VERSION_HISTORY_CONFIG: VersionHistoryConfig = {
  autoSnapshotEnabled: false,
  triggerMode: 'on_significant_edit',
  intervalMinutes: 15,
  maxAutoSnapshots: 30,
};

const LS_ACTIVE_SPACE_KEY = 'messy_active_space_id';
const LS_ACTIVE_CC_KEY = 'messy_active_creative_canvas_id';
const LS_ACTIVE_PREVIEW_KEY = 'messy_active_preview_id';

function readLocalActiveId(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

export function writeLocalActiveId(
  workspace: 'messy_space' | 'creative_canvas' | 'preview',
  id: string
): void {
  const key =
    workspace === 'messy_space'
      ? LS_ACTIVE_SPACE_KEY
      : workspace === 'creative_canvas'
        ? LS_ACTIVE_CC_KEY
        : LS_ACTIVE_PREVIEW_KEY;
  try {
    if (id) {
      localStorage.setItem(key, id);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage failures
  }
}

function normalizeCreativePreview(preview: CreativePreviewData): CreativePreviewData {
  return {
    ...preview,
    canonKind: preview.canonKind ?? (preview.id === 'preview_main' ? 'main_canon' : 'custom'),
    customSections: Array.isArray(preview.customSections) ? preview.customSections : [],
    fragments: (preview.fragments ?? []).map((f) => ({
      ...f,
      relationKind: f.relationKind ?? 'independent',
    })),
    establishedItems: (preview.establishedItems ?? []).map((it) => ({
      ...it,
      relationKind: it.relationKind ?? 'independent',
    })),
    undecidedItems: (preview.undecidedItems ?? []).map((it) => ({
      ...it,
      relationKind: it.relationKind ?? 'independent',
    })),
    openQuestions: (preview.openQuestions ?? []).map((it) => ({
      ...it,
      relationKind: it.relationKind ?? 'independent',
    })),
  };
}

export interface InitialWorkspaceData {
  messySpaces: MessySpaceDoc[];
  activeSpaceId: string;
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  activeCreativeCanvasId: string;
  chatThreads: ChatThread[];
  chatFolders: ChatFolder[];
  chatTags: ChatTag[];
  archiveRecords: ArchiveRecord[];
  archiveProjects: ArchiveProject[];
  archiveFolders: ArchiveFolder[];
  archiveTags: ArchiveTag[];
  creativePreviews: CreativePreviewData[];
  activePreviewId: string;
  personalTemplates: PersonalTemplateDoc[];
  previewMediaMode: PreviewMediaDisplayMode;
  aiSummaries: AiSummaryRecord[];
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
  creativeVersions: CreativeVersionSnapshot[];
  versionHistoryConfig: VersionHistoryConfig;
  sourceReferences: SourceReferenceRecord[];
  referenceAssets: ReferenceAssetRecord[];
  researchRecords: ResearchRecord[];
  journalEntries: CreativeJournalEntry[];
  messageAnnotations: MessageAnnotation[];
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
    migratedSpacesMeta,
    seededPreviewMeta,
    languageMeta,
    existingSpaces,
    existingCanvas,
    existingCreativeCanvases,
    existingThreads,
    existingArchive,
    existingPreviews,
    existingConnections,
  ] = await Promise.all([
    getByKey<{ key: string; value: boolean }>(STORES.META, 'seeded_v1'),
    getByKey<{ key: string; value: boolean }>(STORES.META, 'seeded_creative_canvas_v1'),
    getByKey<{ key: string; value: boolean }>(STORES.META, 'migrated_spaces_v1'),
    getByKey<{ key: string; value: boolean }>(STORES.META, 'seeded_preview_v1'),
    getByKey<{ key: string; value: AppLanguage }>(STORES.META, 'app_language'),
    getAllFromStore<MessySpaceDoc>(STORES.SPACES),
    getAllFromStore<CanvasItem>(STORES.CANVAS),
    getAllFromStore<CreativeCanvasDoc>(STORES.CREATIVE_CANVASES),
    getAllFromStore<ChatThread>(STORES.THREADS),
    getAllFromStore<ArchiveRecord>(STORES.ARCHIVE),
    getAllFromStore<CreativePreviewData>(STORES.PREVIEW),
    getAllFromStore<AiConnectionProfile>(STORES.AI_CONNECTIONS),
  ]);

  const activeLanguage: AppLanguage = languageMeta?.value ?? fallbackLanguage;

  const hasAnyExistingData =
    existingSpaces.length > 0 ||
    existingCanvas.length > 0 ||
    existingThreads.length > 0 ||
    existingArchive.length > 0 ||
    existingPreviews.length > 0;

  if (!seededMeta?.value && !hasAnyExistingData) {
    await seedInitialDemoDataIfEmpty(activeLanguage);
  } else {
    const migrationWrites: Promise<void>[] = [];

    if (!seededCreativeCanvasMeta?.value && existingCreativeCanvases.length === 0) {
      const demoCreative = createDemoCreativeCanvases(activeLanguage);
      demoCreative.forEach((cc) => migrationWrites.push(putInStore(STORES.CREATIVE_CANVASES, cc)));
      migrationWrites.push(
        putInStore(STORES.META, { key: 'seeded_creative_canvas_v1', value: true })
      );
    } else if (!seededCreativeCanvasMeta?.value && existingCreativeCanvases.length > 0) {
      migrationWrites.push(
        putInStore(STORES.META, { key: 'seeded_creative_canvas_v1', value: true })
      );
    }

    if (!migratedSpacesMeta?.value && existingSpaces.length === 0) {
      const defaultSpaces = createDemoMessySpaces(activeLanguage);
      const targetSpaceId = defaultSpaces[0]?.id ?? DEFAULT_SPACE_ID;
      defaultSpaces.forEach((sp) => migrationWrites.push(putInStore(STORES.SPACES, sp)));
      existingCanvas.forEach((item) => {
        if (!item.spaceId) {
          migrationWrites.push(putInStore(STORES.CANVAS, { ...item, spaceId: targetSpaceId }));
        }
      });
      migrationWrites.push(
        putInStore(STORES.META, { key: 'migrated_spaces_v1', value: true })
      );
    } else if (!migratedSpacesMeta?.value && existingSpaces.length > 0) {
      const fallbackSpaceId = existingSpaces[0].id;
      existingCanvas.forEach((item) => {
        if (!item.spaceId) {
          migrationWrites.push(putInStore(STORES.CANVAS, { ...item, spaceId: fallbackSpaceId }));
        }
      });
      migrationWrites.push(
        putInStore(STORES.META, { key: 'migrated_spaces_v1', value: true })
      );
    }

    if (!seededPreviewMeta?.value && existingPreviews.length === 0) {
      migrationWrites.push(putInStore(STORES.PREVIEW, createDemoCreativePreview(activeLanguage)));
      migrationWrites.push(
        putInStore(STORES.META, { key: 'seeded_preview_v1', value: true })
      );
    } else if (!seededPreviewMeta?.value && existingPreviews.length > 0) {
      migrationWrites.push(
        putInStore(STORES.META, { key: 'seeded_preview_v1', value: true })
      );
    }

    if (migrationWrites.length > 0) {
      await Promise.all(migrationWrites);
    }
  }

  const [
    messySpacesRaw,
    canvasItemsRaw,
    creativeCanvases,
    chatThreads,
    archiveRecords,
    previewList,
    personalTemplates,
    aiSummaries,
    aiConnections,
    creativeVersions,
    sourceReferences,
    referenceAssets,
    researchRecords,
    journalEntries,
    messageAnnotations,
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
    getAllFromStore<MessySpaceDoc>(STORES.SPACES),
    getAllFromStore<CanvasItem>(STORES.CANVAS),
    getAllFromStore<CreativeCanvasDoc>(STORES.CREATIVE_CANVASES),
    getAllFromStore<ChatThread>(STORES.THREADS),
    getAllFromStore<ArchiveRecord>(STORES.ARCHIVE),
    getAllFromStore<CreativePreviewData>(STORES.PREVIEW),
    getAllFromStore<PersonalTemplateDoc>(STORES.PERSONAL_TEMPLATES),
    getAllFromStore<AiSummaryRecord>(STORES.AI_SUMMARIES),
    getAllFromStore<AiConnectionProfile>(STORES.AI_CONNECTIONS),
    getAllFromStore<CreativeVersionSnapshot>(STORES.CREATIVE_VERSIONS),
    getAllFromStore<SourceReferenceRecord>(STORES.SOURCE_REFERENCES),
    getAllFromStore<ReferenceAssetRecord>(STORES.REFERENCE_ASSETS),
    getAllFromStore<ResearchRecord>(STORES.RESEARCH_RECORDS),
    getAllFromStore<CreativeJournalEntry>(STORES.JOURNAL_ENTRIES),
    getAllFromStore<MessageAnnotation>(STORES.MESSAGE_ANNOTATIONS),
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

  const messySpaces = localizeDemoMessySpaces(messySpacesRaw, activeLanguage).sort(
    (a, b) => a.createdAt - b.createdAt
  );
  const defaultSpaceFallbackId = messySpaces[0]?.id ?? '';
  const canvasItems = localizeDemoCanvasItems(canvasItemsRaw, activeLanguage)
    .map((it) =>
      !it.spaceId && defaultSpaceFallbackId ? { ...it, spaceId: defaultSpaceFallbackId } : it
    )
    .sort((a, b) => a.zIndex - b.zIndex);

  const sortedCanvases = localizeDemoCreativeCanvases(
    creativeCanvases,
    activeLanguage
  ).sort((a, b) => b.updatedAt - a.updatedAt);

  const sortedPreviews = previewList
    .map((p) => normalizeCreativePreview(localizeDemoCreativePreview(p, activeLanguage)))
    .sort((a, b) => b.updatedAt - a.updatedAt);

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

  const savedSpaceId = readLocalActiveId(LS_ACTIVE_SPACE_KEY);
  const activeSpaceId = messySpaces.some((s) => s.id === savedSpaceId)
    ? savedSpaceId
    : messySpaces[0]?.id ?? '';

  const savedCcId = readLocalActiveId(LS_ACTIVE_CC_KEY);
  const activeCreativeCanvasId = sortedCanvases.some((c) => c.id === savedCcId)
    ? savedCcId
    : sortedCanvases[0]?.id ?? '';

  const savedPreviewId = readLocalActiveId(LS_ACTIVE_PREVIEW_KEY);
  const activePreviewId = sortedPreviews.some((p) => p.id === savedPreviewId)
    ? savedPreviewId
    : sortedPreviews[0]?.id ?? '';

  const normalizedArchiveRecords = archiveRecords.map(normalizeArchiveRecord);
  const existingArchiveProjects = Array.isArray(projectsMeta?.value)
    ? projectsMeta.value
    : [];
  const projectRecovery = resolveAndAssignArchiveProjects({
    records: normalizedArchiveRecords,
    existingProjects: existingArchiveProjects,
    language: activeLanguage,
    assignmentMode: 'migrated',
  });
  if (
    projectRecovery.changedRecords.length > 0 ||
    projectRecovery.projectsChanged
  ) {
    const recoveryWrites: Promise<void>[] = projectRecovery.changedRecords.map(
      (rec) => putInStore(STORES.ARCHIVE, rec)
    );
    if (projectRecovery.projectsChanged) {
      recoveryWrites.push(
        putInStore(STORES.META, {
          key: 'archive_projects',
          value: projectRecovery.projects,
        })
      );
    }
    await Promise.all(recoveryWrites);
  }

  return {
    messySpaces,
    activeSpaceId,
    canvasItems,
    creativeCanvases: sortedCanvases,
    activeCreativeCanvasId,
    chatThreads: localizeDemoChatThreads(
      chatThreads.map(normalizeChatThread),
      activeLanguage
    ).sort((a, b) => b.updatedAt - a.updatedAt),
    chatFolders: Array.isArray(chatFoldersMeta?.value) ? chatFoldersMeta.value : [],
    chatTags: Array.isArray(chatTagsMeta?.value) ? chatTagsMeta.value : [],
    archiveRecords: localizeDemoArchiveRecords(
      projectRecovery.records,
      activeLanguage
    ).sort((a, b) => b.createdAt - a.createdAt),
    archiveProjects: projectRecovery.projects,
    archiveFolders: Array.isArray(foldersMeta?.value) ? foldersMeta.value : [],
    archiveTags: Array.isArray(tagsMeta?.value) ? tagsMeta.value : [],
    creativePreviews: sortedPreviews,
    activePreviewId,
    personalTemplates: personalTemplates.sort((a, b) => b.updatedAt - a.updatedAt),
    previewMediaMode: previewMediaModeMeta?.value ?? cachedPreviewMode,
    aiSummaries: aiSummaries.sort((a, b) => b.updatedAt - a.updatedAt),
    aiConnections: localizeDemoConnectionProfiles(rawConnections, activeLanguage),
    aiFeatureRouting: normalizeAiFeatureRouting(routingMeta?.value, activeLanguage),
    creativeVersions: creativeVersions.sort((a, b) => b.createdAt - a.createdAt),
    versionHistoryConfig: versionConfigMeta?.value
      ? { ...DEFAULT_VERSION_HISTORY_CONFIG, ...versionConfigMeta.value }
      : DEFAULT_VERSION_HISTORY_CONFIG,
    sourceReferences: sourceReferences.sort((a, b) => b.dateAdded - a.dateAdded),
    referenceAssets,
    researchRecords: researchRecords.sort((a, b) => b.dateAdded - a.dateAdded),
    journalEntries: journalEntries.sort(
      (a, b) => Number(b.isPinned) - Number(a.isPinned) || b.entryTimestamp - a.entryTimestamp
    ),
    messageAnnotations: messageAnnotations.sort((a, b) => b.updatedAt - a.updatedAt),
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
  messySpaces: MessySpaceDoc[];
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  creativePreviews: CreativePreviewData[];
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
}): Promise<{
  messySpaces: MessySpaceDoc[];
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  creativePreviews: CreativePreviewData[];
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
}> {
  const { language } = params;
  const nextSpaces = localizeDemoMessySpaces(params.messySpaces, language);
  const nextCanvas = localizeDemoCanvasItems(params.canvasItems, language);
  const nextCreativeCanvases = localizeDemoCreativeCanvases(
    params.creativeCanvases,
    language
  );
  const nextThreads = localizeDemoChatThreads(params.chatThreads, language);
  const nextArchive = localizeDemoArchiveRecords(params.archiveRecords, language);
  const nextPreviews = params.creativePreviews.map((p) =>
    p.id === 'preview_main' ? localizeDemoCreativePreview(p, language) : p
  );
  const nextConnections = localizeDemoConnectionProfiles(
    params.aiConnections,
    language
  );
  const nextRouting = normalizeAiFeatureRouting(
    params.aiFeatureRouting,
    language
  );

  const writes: Promise<void>[] = [];
  nextSpaces.forEach((sp, idx) => {
    if (sp !== params.messySpaces[idx] && sp.origin === 'demo') {
      writes.push(putInStore(STORES.SPACES, sp));
    }
  });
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
  nextPreviews.forEach((pv, idx) => {
    if (pv !== params.creativePreviews[idx] && pv.origin === 'demo') {
      writes.push(putInStore(STORES.PREVIEW, pv));
    }
  });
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
    messySpaces: nextSpaces,
    canvasItems: nextCanvas,
    creativeCanvases: nextCreativeCanvases,
    chatThreads: nextThreads,
    archiveRecords: nextArchive,
    creativePreviews: nextPreviews,
    aiConnections: nextConnections,
    aiFeatureRouting: nextRouting,
  };
}

async function seedInitialDemoDataIfEmpty(
  language: AppLanguage = 'zh-TW'
): Promise<void> {
  const demoSpaces = createDemoMessySpaces(language);
  const demoCanvas = createDemoCanvasItems(language);
  const demoCreativeCanvases = createDemoCreativeCanvases(language);
  const demoThreads = createDemoChatThreads(language);
  const demoArchive = createDemoArchiveRecords(language);
  const demoPreview = createDemoCreativePreview(language);
  const defaultConnections = getDefaultAiConnectionProfiles(language);
  const defaultRouting = getDefaultAiFeatureRouting(language);

  await Promise.all([
    ...demoSpaces.map((sp) => putInStore(STORES.SPACES, sp)),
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
    putInStore(STORES.META, { key: 'migrated_spaces_v1', value: true }),
    putInStore(STORES.META, { key: 'seeded_preview_v1', value: true }),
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
    clearStore(STORES.SPACES),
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
    clearStore(STORES.REFERENCE_ASSETS),
    clearStore(STORES.RESEARCH_RECORDS),
    clearStore(STORES.JOURNAL_ENTRIES),
    clearStore(STORES.MESSAGE_ANNOTATIONS),
    putInStore(STORES.META, { key: 'archive_projects', value: [] }),
    putInStore(STORES.META, { key: 'archive_folders', value: [] }),
    putInStore(STORES.META, { key: 'archive_tags', value: [] }),
    putInStore(STORES.META, { key: 'chat_folders', value: [] }),
    putInStore(STORES.META, { key: 'chat_tags', value: [] }),
  ]);
  writeLocalActiveId('messy_space', DEFAULT_SPACE_ID);
  writeLocalActiveId('creative_canvas', 'cc_demo_harbor');
  writeLocalActiveId('preview', 'preview_main');
  await seedInitialDemoDataIfEmpty(activeLanguage);
}

export type ClearFeatureTarget =
  | 'messy_space'
  | 'creative_canvas'
  | 'creative_preview'
  | 'personal_templates'
  | 'versions'
  | 'references'
  | 'research_library'
  | 'journal'
  | 'chat'
  | 'archive';

export interface ClearFeatureRequest {
  feature: ClearFeatureTarget;
  itemId?: string;
}

export interface ClearDataReport {
  mode: 'feature' | 'all';
  feature?: ClearFeatureTarget;
  itemId?: string;
  deletedCounts: Record<string, number>;
  totalDeleted: number;
}

function notifySyncQueueChangedSafe(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('messy-sync-queue-updated'));
  }
}

async function pruneSyncQueueByPredicate(
  predicate: (entry: SyncQueueEntry) => boolean
): Promise<number> {
  const entries = await getAllFromStore<SyncQueueEntry>(STORES.SYNC_QUEUE);
  const toDelete = entries.filter(predicate);
  if (toDelete.length === 0) return 0;
  await Promise.all(toDelete.map((entry) => deleteFromStore(STORES.SYNC_QUEUE, entry.id)));
  notifySyncQueueChangedSafe();
  return toDelete.length;
}

/**
 * Clears user-created records for a single selected feature (or a single item
 * within Messy Space, Creative Canvas, Creative Preview, or Personal Templates)
 * without touching other workspaces, app settings, built-in presets, or PWA caches.
 */
export async function clearFeatureDataExplicit(
  request: ClearFeatureRequest
): Promise<ClearDataReport> {
  const { feature, itemId } = request;
  const deletedCounts: Record<string, number> = {};

  switch (feature) {
    case 'messy_space': {
      const [spaces, items] = await Promise.all([
        getAllFromStore<MessySpaceDoc>(STORES.SPACES),
        getAllFromStore<CanvasItem>(STORES.CANVAS),
      ]);
      if (itemId) {
        const sortedSpaces = [...spaces].sort((a, b) => a.createdAt - b.createdAt);
        const fallbackSpaceId = sortedSpaces[0]?.id ?? '';
        const targetSpace = spaces.find((s) => s.id === itemId);
        const matchingItems = items.filter(
          (it) => (it.spaceId ?? fallbackSpaceId) === itemId
        );
        const matchingItemIds = new Set(matchingItems.map((it) => it.id));

        const ops: Promise<void>[] = [];
        if (targetSpace) {
          ops.push(deleteFromStore(STORES.SPACES, itemId));
          deletedCounts.messySpaces = 1;
        } else {
          deletedCounts.messySpaces = 0;
        }
        matchingItems.forEach((it) => ops.push(deleteFromStore(STORES.CANVAS, it.id)));
        deletedCounts.canvasItems = matchingItems.length;

        await Promise.all(ops);
        await pruneSyncQueueByPredicate(
          (e) =>
            (e.entityType === 'messy_space' && e.entityId === itemId) ||
            (e.entityType === 'canvas_item' && matchingItemIds.has(e.entityId))
        );

        const remainingSpaces = sortedSpaces.filter((s) => s.id !== itemId);
        if (readLocalActiveId(LS_ACTIVE_SPACE_KEY) === itemId) {
          writeLocalActiveId('messy_space', remainingSpaces[0]?.id ?? '');
        }
      } else {
        await Promise.all([clearStore(STORES.SPACES), clearStore(STORES.CANVAS)]);
        deletedCounts.messySpaces = spaces.length;
        deletedCounts.canvasItems = items.length;
        await pruneSyncQueueByPredicate(
          (e) => e.entityType === 'messy_space' || e.entityType === 'canvas_item'
        );
        writeLocalActiveId('messy_space', '');
      }
      break;
    }

    case 'creative_canvas': {
      const canvases = await getAllFromStore<CreativeCanvasDoc>(
        STORES.CREATIVE_CANVASES
      );
      if (itemId) {
        const exists = canvases.some((c) => c.id === itemId);
        if (exists) {
          await deleteFromStore(STORES.CREATIVE_CANVASES, itemId);
        }
        deletedCounts.creativeCanvases = exists ? 1 : 0;
        await pruneSyncQueueByPredicate(
          (e) => e.entityType === 'creative_canvas' && e.entityId === itemId
        );
        if (readLocalActiveId(LS_ACTIVE_CC_KEY) === itemId) {
          const remaining = canvases
            .filter((c) => c.id !== itemId)
            .sort((a, b) => b.updatedAt - a.updatedAt);
          writeLocalActiveId('creative_canvas', remaining[0]?.id ?? '');
        }
      } else {
        await clearStore(STORES.CREATIVE_CANVASES);
        deletedCounts.creativeCanvases = canvases.length;
        await pruneSyncQueueByPredicate(
          (e) => e.entityType === 'creative_canvas'
        );
        writeLocalActiveId('creative_canvas', '');
      }
      break;
    }

    case 'creative_preview': {
      const [previews, summaries] = await Promise.all([
        getAllFromStore<CreativePreviewData>(STORES.PREVIEW),
        getAllFromStore<AiSummaryRecord>(STORES.AI_SUMMARIES),
      ]);
      if (itemId) {
        const exists = previews.some((p) => p.id === itemId);
        if (exists) {
          await deleteFromStore(STORES.PREVIEW, itemId);
        }
        deletedCounts.creativePreviews = exists ? 1 : 0;
        await pruneSyncQueueByPredicate(
          (e) => e.entityType === 'creative_preview' && e.entityId === itemId
        );
        if (readLocalActiveId(LS_ACTIVE_PREVIEW_KEY) === itemId) {
          const remaining = previews
            .filter((p) => p.id !== itemId)
            .sort((a, b) => b.updatedAt - a.updatedAt);
          writeLocalActiveId('preview', remaining[0]?.id ?? '');
        }
      } else {
        await Promise.all([
          clearStore(STORES.PREVIEW),
          clearStore(STORES.AI_SUMMARIES),
        ]);
        deletedCounts.creativePreviews = previews.length;
        deletedCounts.aiSummaries = summaries.length;
        await pruneSyncQueueByPredicate(
          (e) =>
            e.entityType === 'creative_preview' || e.entityType === 'ai_summary'
        );
        writeLocalActiveId('preview', '');
      }
      break;
    }

    case 'personal_templates': {
      const templates = await getAllFromStore<PersonalTemplateDoc>(
        STORES.PERSONAL_TEMPLATES
      );
      if (itemId) {
        const exists = templates.some((t) => t.id === itemId);
        if (exists) {
          await deleteFromStore(STORES.PERSONAL_TEMPLATES, itemId);
        }
        deletedCounts.personalTemplates = exists ? 1 : 0;
      } else {
        await clearStore(STORES.PERSONAL_TEMPLATES);
        deletedCounts.personalTemplates = templates.length;
      }
      break;
    }

    case 'versions': {
      const versions = await getAllFromStore<CreativeVersionSnapshot>(
        STORES.CREATIVE_VERSIONS
      );
      await clearStore(STORES.CREATIVE_VERSIONS);
      deletedCounts.creativeVersions = versions.length;
      await pruneSyncQueueByPredicate((e) => e.entityType === 'creative_version');
      break;
    }

    case 'references': {
      const [refs, research] = await Promise.all([
        getAllFromStore<SourceReferenceRecord>(STORES.SOURCE_REFERENCES),
        getAllFromStore<ResearchRecord>(STORES.RESEARCH_RECORDS),
      ]);
      const researchAssetIds = new Set(
        research.map((rec) => rec.assetId).filter(Boolean) as string[]
      );
      const assetsToRemove = Array.from(
        new Set(
          refs
            .map((r) => r.assetId)
            .filter((id): id is string => Boolean(id && !researchAssetIds.has(id)))
        )
      );
      await Promise.all([
        clearStore(STORES.SOURCE_REFERENCES),
        ...assetsToRemove.map((id) => deleteFromStore(STORES.REFERENCE_ASSETS, id)),
      ]);
      deletedCounts.sourceReferences = refs.length;
      await pruneSyncQueueByPredicate((e) => e.entityType === 'source_reference');
      break;
    }

    case 'research_library': {
      const [research, refs] = await Promise.all([
        getAllFromStore<ResearchRecord>(STORES.RESEARCH_RECORDS),
        getAllFromStore<SourceReferenceRecord>(STORES.SOURCE_REFERENCES),
      ]);
      const trackerAssetIds = new Set(
        refs.map((r) => r.assetId).filter(Boolean) as string[]
      );
      const assetsToRemove = Array.from(
        new Set(
          research
            .map((r) => r.assetId)
            .filter((id): id is string => Boolean(id && !trackerAssetIds.has(id)))
        )
      );
      await Promise.all([
        clearStore(STORES.RESEARCH_RECORDS),
        ...assetsToRemove.map((id) => deleteFromStore(STORES.REFERENCE_ASSETS, id)),
      ]);
      deletedCounts.researchRecords = research.length;
      await pruneSyncQueueByPredicate((e) => e.entityType === 'research_record');
      break;
    }

    case 'journal': {
      const entries = await getAllFromStore<CreativeJournalEntry>(
        STORES.JOURNAL_ENTRIES
      );
      await clearStore(STORES.JOURNAL_ENTRIES);
      deletedCounts.journalEntries = entries.length;
      await pruneSyncQueueByPredicate((e) => e.entityType === 'journal_entry');
      break;
    }

    case 'chat': {
      const [threads, annotations] = await Promise.all([
        getAllFromStore<ChatThread>(STORES.THREADS),
        getAllFromStore<MessageAnnotation>(STORES.MESSAGE_ANNOTATIONS),
      ]);
      const chatAnnotations = annotations.filter((a) => a.targetKind === 'chat_message');
      await Promise.all([
        clearStore(STORES.THREADS),
        ...chatAnnotations.map((a) => deleteFromStore(STORES.MESSAGE_ANNOTATIONS, a.id)),
        putInStore(STORES.META, { key: 'chat_folders', value: [] }),
        putInStore(STORES.META, { key: 'chat_tags', value: [] }),
      ]);
      deletedCounts.chatThreads = threads.length;
      deletedCounts.messageAnnotations = chatAnnotations.length;
      const chatAnnIds = new Set(chatAnnotations.map((a) => a.id));
      await pruneSyncQueueByPredicate(
        (e) =>
          e.entityType === 'chat_thread' ||
          (e.entityType === 'message_annotation' && chatAnnIds.has(e.entityId))
      );
      break;
    }

    case 'archive': {
      const [records, annotations] = await Promise.all([
        getAllFromStore<ArchiveRecord>(STORES.ARCHIVE),
        getAllFromStore<MessageAnnotation>(STORES.MESSAGE_ANNOTATIONS),
      ]);
      const archiveAnnotations = annotations.filter(
        (a) => a.targetKind === 'archive_message'
      );
      await Promise.all([
        clearStore(STORES.ARCHIVE),
        ...archiveAnnotations.map((a) => deleteFromStore(STORES.MESSAGE_ANNOTATIONS, a.id)),
        putInStore(STORES.META, { key: 'archive_projects', value: [] }),
        putInStore(STORES.META, { key: 'archive_folders', value: [] }),
        putInStore(STORES.META, { key: 'archive_tags', value: [] }),
      ]);
      deletedCounts.archiveRecords = records.length;
      deletedCounts.messageAnnotations = archiveAnnotations.length;
      const archiveAnnIds = new Set(archiveAnnotations.map((a) => a.id));
      await pruneSyncQueueByPredicate(
        (e) =>
          e.entityType === 'archive_record' ||
          (e.entityType === 'message_annotation' && archiveAnnIds.has(e.entityId))
      );
      break;
    }
  }

  const totalDeleted = Object.values(deletedCounts).reduce(
    (sum, n) => sum + n,
    0
  );
  return {
    mode: 'feature',
    feature,
    itemId,
    deletedCounts,
    totalDeleted,
  };
}

/**
 * Clears all personal user-created data across all Messy Inspiration workspaces
 * while preserving application settings (theme, language, workspace mode, notices),
 * AI connection setup, seeding flags (so demo data does not silently return),
 * built-in templates/presets, and Service Worker offline caches.
 */
export async function clearAllUserDataExplicit(): Promise<ClearDataReport> {
  const [
    spaces,
    canvasItems,
    creativeCanvases,
    previews,
    personalTemplates,
    threads,
    archiveRecords,
    aiSummaries,
    creativeVersions,
    sourceReferences,
    researchRecords,
    journalEntries,
    messageAnnotations,
  ] = await Promise.all([
    getAllFromStore<MessySpaceDoc>(STORES.SPACES),
    getAllFromStore<CanvasItem>(STORES.CANVAS),
    getAllFromStore<CreativeCanvasDoc>(STORES.CREATIVE_CANVASES),
    getAllFromStore<CreativePreviewData>(STORES.PREVIEW),
    getAllFromStore<PersonalTemplateDoc>(STORES.PERSONAL_TEMPLATES),
    getAllFromStore<ChatThread>(STORES.THREADS),
    getAllFromStore<ArchiveRecord>(STORES.ARCHIVE),
    getAllFromStore<AiSummaryRecord>(STORES.AI_SUMMARIES),
    getAllFromStore<CreativeVersionSnapshot>(STORES.CREATIVE_VERSIONS),
    getAllFromStore<SourceReferenceRecord>(STORES.SOURCE_REFERENCES),
    getAllFromStore<ResearchRecord>(STORES.RESEARCH_RECORDS),
    getAllFromStore<CreativeJournalEntry>(STORES.JOURNAL_ENTRIES),
    getAllFromStore<MessageAnnotation>(STORES.MESSAGE_ANNOTATIONS),
  ]);

  await Promise.all([
    clearStore(STORES.SPACES),
    clearStore(STORES.CANVAS),
    clearStore(STORES.CREATIVE_CANVASES),
    clearStore(STORES.PREVIEW),
    clearStore(STORES.PERSONAL_TEMPLATES),
    clearStore(STORES.THREADS),
    clearStore(STORES.ARCHIVE),
    clearStore(STORES.AI_SUMMARIES),
    clearStore(STORES.CREATIVE_VERSIONS),
    clearStore(STORES.SOURCE_REFERENCES),
    clearStore(STORES.REFERENCE_ASSETS),
    clearStore(STORES.RESEARCH_RECORDS),
    clearStore(STORES.JOURNAL_ENTRIES),
    clearStore(STORES.MESSAGE_ANNOTATIONS),
    clearStore(STORES.SYNC_QUEUE),
    putInStore(STORES.META, { key: 'archive_projects', value: [] }),
    putInStore(STORES.META, { key: 'archive_folders', value: [] }),
    putInStore(STORES.META, { key: 'archive_tags', value: [] }),
    putInStore(STORES.META, { key: 'chat_folders', value: [] }),
    putInStore(STORES.META, { key: 'chat_tags', value: [] }),
    putInStore(STORES.META, { key: 'sync_conflicts', value: [] }),
    // Keep seeded/migrated flags true so cleared workspaces stay empty until user creates content or explicitly resets to sample data
    putInStore(STORES.META, { key: 'seeded_v1', value: true }),
    putInStore(STORES.META, { key: 'seeded_creative_canvas_v1', value: true }),
    putInStore(STORES.META, { key: 'migrated_spaces_v1', value: true }),
    putInStore(STORES.META, { key: 'seeded_preview_v1', value: true }),
  ]);

  writeLocalActiveId('messy_space', '');
  writeLocalActiveId('creative_canvas', '');
  writeLocalActiveId('preview', '');
  notifySyncQueueChangedSafe();

  const deletedCounts: Record<string, number> = {
    messySpaces: spaces.length,
    canvasItems: canvasItems.length,
    creativeCanvases: creativeCanvases.length,
    creativePreviews: previews.length,
    personalTemplates: personalTemplates.length,
    chatThreads: threads.length,
    archiveRecords: archiveRecords.length,
    aiSummaries: aiSummaries.length,
    creativeVersions: creativeVersions.length,
    sourceReferences: sourceReferences.length,
    researchRecords: researchRecords.length,
    journalEntries: journalEntries.length,
    messageAnnotations: messageAnnotations.length,
  };

  const totalDeleted = Object.values(deletedCounts).reduce(
    (sum, n) => sum + n,
    0
  );

  return {
    mode: 'all',
    deletedCounts,
    totalDeleted,
  };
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

// Messy Space CRUD
export async function saveMessySpace(
  space: MessySpaceDoc,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.SPACES, space);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('messy_space', space.id, 'upsert', space.updatedAt);
  }
}

export async function deleteMessySpace(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.SPACES, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('messy_space', id, 'delete');
  }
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

export async function deleteCreativePreview(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.PREVIEW, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('creative_preview', id, 'delete');
  }
}

// Private Local Personal Templates CRUD (strictly local by default; never auto-uploaded)
export async function savePersonalTemplate(
  template: PersonalTemplateDoc
): Promise<void> {
  await putInStore(STORES.PERSONAL_TEMPLATES, {
    ...template,
    isPrivateLocal: true,
  });
}

export async function deletePersonalTemplate(id: string): Promise<void> {
  await deleteFromStore(STORES.PERSONAL_TEMPLATES, id);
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

export async function saveSourceReferencesBatch(
  refs: SourceReferenceRecord[],
  options?: SaveOptions
): Promise<void> {
  if (refs.length === 0) return;
  await applyRawStoreBatchAtomic(
    refs.map((record) => ({ storeName: STORES.SOURCE_REFERENCES, record }))
  );
  if (!options?.skipQueue) {
    for (const ref of refs) {
      await enqueueSyncMutation('source_reference', ref.id, 'upsert', ref.updatedAt);
    }
  }
}

export async function deleteSourceReferencesBatch(
  ids: string[],
  options?: SaveOptions
): Promise<void> {
  if (ids.length === 0) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.SOURCE_REFERENCES, 'readwrite');
    const store = tx.objectStore(STORES.SOURCE_REFERENCES);
    for (const id of ids) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  if (!options?.skipQueue) {
    for (const id of ids) {
      await enqueueSyncMutation('source_reference', id, 'delete');
    }
  }
}

export async function getAllSourceReferences(): Promise<SourceReferenceRecord[]> {
  return getAllFromStore<SourceReferenceRecord>(STORES.SOURCE_REFERENCES);
}

// Content-Addressed Shared Reference Assets CRUD
export async function saveReferenceAsset(asset: ReferenceAssetRecord): Promise<void> {
  await putInStore(STORES.REFERENCE_ASSETS, asset);
}

export async function saveReferenceAssetsBatch(
  assets: ReferenceAssetRecord[]
): Promise<void> {
  if (assets.length === 0) return;
  await applyRawStoreBatchAtomic(
    assets.map((record) => ({ storeName: STORES.REFERENCE_ASSETS, record }))
  );
}

export async function getReferenceAsset(id: string): Promise<ReferenceAssetRecord | undefined> {
  return getByKey<ReferenceAssetRecord>(STORES.REFERENCE_ASSETS, id);
}

export async function hasReferenceAsset(id: string): Promise<boolean> {
  const existing = await getByKey<ReferenceAssetRecord>(STORES.REFERENCE_ASSETS, id);
  return Boolean(existing);
}

export async function getAllReferenceAssets(): Promise<ReferenceAssetRecord[]> {
  return getAllFromStore<ReferenceAssetRecord>(STORES.REFERENCE_ASSETS);
}

export async function deleteReferenceAsset(id: string): Promise<void> {
  await deleteFromStore(STORES.REFERENCE_ASSETS, id);
}

export async function deleteReferenceAssetsBatch(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.REFERENCE_ASSETS, 'readwrite');
    const store = tx.objectStore(STORES.REFERENCE_ASSETS);
    for (const id of ids) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// AI Mode Research Library CRUD
export async function saveResearchRecord(
  record: ResearchRecord,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.RESEARCH_RECORDS, record);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('research_record', record.id, 'upsert', record.updatedAt);
  }
}

export async function deleteResearchRecord(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.RESEARCH_RECORDS, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('research_record', id, 'delete');
  }
}

export async function saveResearchRecordsBatch(
  records: ResearchRecord[],
  options?: SaveOptions
): Promise<void> {
  if (records.length === 0) return;
  await applyRawStoreBatchAtomic(
    records.map((record) => ({ storeName: STORES.RESEARCH_RECORDS, record }))
  );
  if (!options?.skipQueue) {
    for (const rec of records) {
      await enqueueSyncMutation('research_record', rec.id, 'upsert', rec.updatedAt);
    }
  }
}

export async function deleteResearchRecordsBatch(
  ids: string[],
  options?: SaveOptions
): Promise<void> {
  if (ids.length === 0) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.RESEARCH_RECORDS, 'readwrite');
    const store = tx.objectStore(STORES.RESEARCH_RECORDS);
    for (const id of ids) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  if (!options?.skipQueue) {
    for (const id of ids) {
      await enqueueSyncMutation('research_record', id, 'delete');
    }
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

export async function getAllResearchRecords(): Promise<ResearchRecord[]> {
  return getAllFromStore<ResearchRecord>(STORES.RESEARCH_RECORDS);
}

export async function getMigrationBatches(): Promise<MigrationBatchRecord[]> {
  const meta = await getByKey<{ key: string; value: unknown }>(
    STORES.META,
    MIGRATION_BATCHES_META_KEY
  );
  return validateMigrationBatches(meta?.value);
}

export async function saveMigrationBatches(
  batches: MigrationBatchRecord[]
): Promise<void> {
  const clean = validateMigrationBatches(batches);
  await putInStore(STORES.META, {
    key: MIGRATION_BATCHES_META_KEY,
    value: clean,
  });
}

export interface AtomicWorkspaceMigrationParams {
  trackerRecords?: SourceReferenceRecord[];
  researchRecords?: ResearchRecord[];
  deletedTrackerIds?: string[];
  deletedResearchIds?: string[];
  migrationBatches: MigrationBatchRecord[];
  skipQueue?: boolean;
}

/**
 * Commits Tracker puts/deletes, Research puts/deletes, and `migration_batches`
 * metadata inside a SINGLE IndexedDB multi-store readwrite transaction.
 * If any operation fails (including QuotaExceededError), the entire
 * transaction aborts so destination records and migration history never drift.
 */
export async function applyWorkspaceMigrationAtomic(
  params: AtomicWorkspaceMigrationParams
): Promise<void> {
  const trackerRecords = params.trackerRecords ?? [];
  const researchRecords = params.researchRecords ?? [];
  const deletedTrackerIds = params.deletedTrackerIds ?? [];
  const deletedResearchIds = params.deletedResearchIds ?? [];
  const cleanBatches = validateMigrationBatches(params.migrationBatches);

  const storeSet = new Set<string>([STORES.META]);
  if (trackerRecords.length > 0 || deletedTrackerIds.length > 0) {
    storeSet.add(STORES.SOURCE_REFERENCES);
  }
  if (researchRecords.length > 0 || deletedResearchIds.length > 0) {
    storeSet.add(STORES.RESEARCH_RECORDS);
  }
  const storeNames = Array.from(storeSet);
  const db = await openDatabase();

  await new Promise<void>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(storeNames, 'readwrite');
    } catch (err) {
      reject(err);
      return;
    }

    let aborted = false;

    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      const err = tx.error;
      if (err && (err.name === 'QuotaExceededError' || /quota/i.test(err.message))) {
        window.dispatchEvent(new CustomEvent('messy-storage-quota-error'));
        reject(new StorageQuotaError(err.message));
        return;
      }
      reject(err ?? new Error('Atomic workspace migration transaction failed'));
    };
    tx.onabort = () => {
      if (!aborted) {
        aborted = true;
        reject(tx.error ?? new Error('Atomic workspace migration transaction aborted'));
      }
    };

    try {
      if (trackerRecords.length > 0 || deletedTrackerIds.length > 0) {
        const trackerStore = tx.objectStore(STORES.SOURCE_REFERENCES);
        for (const id of deletedTrackerIds) trackerStore.delete(id);
        for (const rec of trackerRecords) trackerStore.put(rec);
      }
      if (researchRecords.length > 0 || deletedResearchIds.length > 0) {
        const researchStore = tx.objectStore(STORES.RESEARCH_RECORDS);
        for (const id of deletedResearchIds) researchStore.delete(id);
        for (const rec of researchRecords) researchStore.put(rec);
      }
      const metaStore = tx.objectStore(STORES.META);
      metaStore.put({
        key: MIGRATION_BATCHES_META_KEY,
        value: cleanBatches,
      });
    } catch (err) {
      aborted = true;
      try {
        tx.abort();
      } catch {
        // transaction may already be aborted
      }
      reject(err);
    }
  });

  if (!params.skipQueue) {
    for (const id of deletedTrackerIds) {
      await enqueueSyncMutation('source_reference', id, 'delete');
    }
    for (const rec of trackerRecords) {
      await enqueueSyncMutation('source_reference', rec.id, 'upsert', rec.updatedAt);
    }
    for (const id of deletedResearchIds) {
      await enqueueSyncMutation('research_record', id, 'delete');
    }
    for (const rec of researchRecords) {
      await enqueueSyncMutation('research_record', rec.id, 'upsert', rec.updatedAt);
    }
  }
}

// Message Annotations CRUD (stored separately, never mutates raw imported dialogues)
export async function saveMessageAnnotation(
  annotation: MessageAnnotation,
  options?: SaveOptions
): Promise<void> {
  await putInStore(STORES.MESSAGE_ANNOTATIONS, annotation);
  if (!options?.skipQueue) {
    await enqueueSyncMutation(
      'message_annotation',
      annotation.id,
      'upsert',
      annotation.updatedAt
    );
  }
}

export async function deleteMessageAnnotation(
  id: string,
  options?: SaveOptions
): Promise<void> {
  await deleteFromStore(STORES.MESSAGE_ANNOTATIONS, id);
  if (!options?.skipQueue) {
    await enqueueSyncMutation('message_annotation', id, 'delete');
  }
}

// ---------------------------------------------------------------------------
// Mode-Independent Raw Backup Dump & Atomic Multi-Store Restore Helpers
// ---------------------------------------------------------------------------

export interface RawWorkspaceDump {
  messySpaces: MessySpaceDoc[];
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  creativePreviews: CreativePreviewData[];
  personalTemplates: PersonalTemplateDoc[];
  aiSummaries: AiSummaryRecord[];
  aiConnections: AiConnectionProfile[];
  syncQueue: SyncQueueEntry[];
  creativeVersions: CreativeVersionSnapshot[];
  sourceReferences: SourceReferenceRecord[];
  referenceAssets?: ReferenceAssetRecord[];
  researchRecords?: ResearchRecord[];
  journalEntries: CreativeJournalEntry[];
  messageAnnotations: MessageAnnotation[];
  appMetaEntries: Array<{ key: string; value: unknown }>;
}

export interface RawStoreWrite {
  storeName: (typeof STORES)[keyof typeof STORES];
  record: unknown;
}

/**
 * Reads ALL 17 IndexedDB object stores directly without seeding, localizing,
 * mutating records, or filtering by active workspace mode.
 */
export async function readAllRawWorkspaceStores(): Promise<RawWorkspaceDump> {
  const [
    messySpaces,
    canvasItems,
    creativeCanvases,
    chatThreads,
    archiveRecords,
    creativePreviews,
    personalTemplates,
    aiSummaries,
    aiConnections,
    syncQueue,
    creativeVersions,
    sourceReferences,
    referenceAssets,
    researchRecords,
    journalEntries,
    messageAnnotations,
    appMetaEntries,
  ] = await Promise.all([
    getAllFromStore<MessySpaceDoc>(STORES.SPACES),
    getAllFromStore<CanvasItem>(STORES.CANVAS),
    getAllFromStore<CreativeCanvasDoc>(STORES.CREATIVE_CANVASES),
    getAllFromStore<ChatThread>(STORES.THREADS),
    getAllFromStore<ArchiveRecord>(STORES.ARCHIVE),
    getAllFromStore<CreativePreviewData>(STORES.PREVIEW),
    getAllFromStore<PersonalTemplateDoc>(STORES.PERSONAL_TEMPLATES),
    getAllFromStore<AiSummaryRecord>(STORES.AI_SUMMARIES),
    getAllFromStore<AiConnectionProfile>(STORES.AI_CONNECTIONS),
    getAllFromStore<SyncQueueEntry>(STORES.SYNC_QUEUE),
    getAllFromStore<CreativeVersionSnapshot>(STORES.CREATIVE_VERSIONS),
    getAllFromStore<SourceReferenceRecord>(STORES.SOURCE_REFERENCES),
    getAllFromStore<ReferenceAssetRecord>(STORES.REFERENCE_ASSETS),
    getAllFromStore<ResearchRecord>(STORES.RESEARCH_RECORDS),
    getAllFromStore<CreativeJournalEntry>(STORES.JOURNAL_ENTRIES),
    getAllFromStore<MessageAnnotation>(STORES.MESSAGE_ANNOTATIONS),
    getAllFromStore<{ key: string; value: unknown }>(STORES.META),
  ]);

  return {
    messySpaces,
    canvasItems,
    creativeCanvases,
    chatThreads,
    archiveRecords,
    creativePreviews,
    personalTemplates,
    aiSummaries,
    aiConnections,
    syncQueue,
    creativeVersions,
    sourceReferences,
    referenceAssets,
    researchRecords,
    journalEntries,
    messageAnnotations,
    appMetaEntries,
  };
}

/**
 * Executes a staged list of writes inside a SINGLE IndexedDB multi-store
 * readwrite transaction so any failure aborts and rolls back all changes.
 */
export async function applyRawStoreBatchAtomic(
  writes: RawStoreWrite[]
): Promise<void> {
  if (writes.length === 0) return;

  const storeNames = Array.from(new Set(writes.map((w) => w.storeName)));
  const db = await openDatabase();

  await new Promise<void>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(storeNames, 'readwrite');
    } catch (err) {
      reject(err);
      return;
    }

    let aborted = false;

    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      const err = tx.error;
      if (err && (err.name === 'QuotaExceededError' || /quota/i.test(err.message))) {
        window.dispatchEvent(new CustomEvent('messy-storage-quota-error'));
        reject(new StorageQuotaError(err.message));
        return;
      }
      reject(err ?? new Error('Atomic restore transaction failed'));
    };
    tx.onabort = () => {
      if (!aborted) {
        aborted = true;
        reject(tx.error ?? new Error('Atomic restore transaction aborted'));
      }
    };

    try {
      for (const write of writes) {
        const store = tx.objectStore(write.storeName);
        store.put(write.record);
      }
    } catch (err) {
      aborted = true;
      try {
        tx.abort();
      } catch {
        // transaction may already be aborted
      }
      reject(err);
    }
  });
}
