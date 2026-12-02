import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  AppearanceMode,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativePreviewData,
} from '../types/models';
import {
  DEFAULT_AI_CONNECTION_PROFILES,
  DEFAULT_AI_FEATURE_ROUTING,
  normalizeAiFeatureRouting,
} from './aiConnectionManager';
import {
  createDemoArchiveRecords,
  createDemoCanvasItems,
  createDemoChatThreads,
  createDemoCreativePreview,
} from './demoData';

export const DB_NAME = 'messy-inspiration-db';
/**
 * Safe incremental schema version: preserves all existing stores and records.
 */
const DB_VERSION = 3;

export const STORES = {
  CANVAS: 'canvasItems',
  THREADS: 'chatThreads',
  ARCHIVE: 'archiveRecords',
  PREVIEW: 'creativePreview',
  AI_SUMMARIES: 'aiSummaries',
  AI_CONNECTIONS: 'aiConnections',
  META: 'appMeta',
} as const;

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
        req.onerror = () => reject(req.error);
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
    buddyAccess: existingBuddyAccess,
  };
}

export interface InitialWorkspaceData {
  canvasItems: CanvasItem[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  creativePreview: CreativePreviewData;
  aiSummaries: AiSummaryRecord[];
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
  appearance: AppearanceMode;
}

export async function initializeWorkspaceStorage(): Promise<InitialWorkspaceData> {
  const seededMeta = await getByKey<{ key: string; value: boolean }>(
    STORES.META,
    'seeded_v1'
  );

  // Check if any store already has user data before seeding
  const [
    existingCanvas,
    existingThreads,
    existingArchive,
    existingPreviews,
    existingConnections,
  ] = await Promise.all([
    getAllFromStore<CanvasItem>(STORES.CANVAS),
    getAllFromStore<ChatThread>(STORES.THREADS),
    getAllFromStore<ArchiveRecord>(STORES.ARCHIVE),
    getAllFromStore<CreativePreviewData>(STORES.PREVIEW),
    getAllFromStore<AiConnectionProfile>(STORES.AI_CONNECTIONS),
  ]);

  const hasAnyExistingData =
    existingCanvas.length > 0 ||
    existingThreads.length > 0 ||
    existingArchive.length > 0 ||
    existingPreviews.length > 0;

  if (!seededMeta?.value && !hasAnyExistingData) {
    await seedInitialDemoDataIfEmpty();
  }

  const [
    canvasItems,
    chatThreads,
    archiveRecords,
    previewList,
    aiSummaries,
    aiConnections,
    routingMeta,
    appearanceMeta,
  ] = await Promise.all([
    getAllFromStore<CanvasItem>(STORES.CANVAS),
    getAllFromStore<ChatThread>(STORES.THREADS),
    getAllFromStore<ArchiveRecord>(STORES.ARCHIVE),
    getAllFromStore<CreativePreviewData>(STORES.PREVIEW),
    getAllFromStore<AiSummaryRecord>(STORES.AI_SUMMARIES),
    getAllFromStore<AiConnectionProfile>(STORES.AI_CONNECTIONS),
    getByKey<{ key: string; value: AiFeatureRouting[] }>(
      STORES.META,
      'ai_feature_routing'
    ),
    getByKey<{ key: string; value: AppearanceMode }>(
      STORES.META,
      'appearance_mode'
    ),
  ]);

  const creativePreview = previewList[0] ?? createDemoCreativePreview();

  return {
    canvasItems: canvasItems.sort((a, b) => a.zIndex - b.zIndex),
    chatThreads: chatThreads
      .map(normalizeChatThread)
      .sort((a, b) => b.updatedAt - a.updatedAt),
    archiveRecords: archiveRecords
      .map(normalizeArchiveRecord)
      .sort((a, b) => b.createdAt - a.createdAt),
    creativePreview,
    aiSummaries: aiSummaries.sort((a, b) => b.updatedAt - a.updatedAt),
    aiConnections:
      aiConnections.length > 0 ? aiConnections : existingConnections,
    aiFeatureRouting: normalizeAiFeatureRouting(routingMeta?.value),
    appearance: appearanceMeta?.value ?? 'system',
  };
}

async function seedInitialDemoDataIfEmpty(): Promise<void> {
  const demoCanvas = createDemoCanvasItems();
  const demoThreads = createDemoChatThreads();
  const demoArchive = createDemoArchiveRecords();
  const demoPreview = createDemoCreativePreview();

  await Promise.all([
    ...demoCanvas.map((item) => putInStore(STORES.CANVAS, item)),
    ...demoThreads.map((thread) => putInStore(STORES.THREADS, thread)),
    ...demoArchive.map((rec) => putInStore(STORES.ARCHIVE, rec)),
    putInStore(STORES.PREVIEW, demoPreview),
    ...DEFAULT_AI_CONNECTION_PROFILES.map((conn) =>
      putInStore(STORES.AI_CONNECTIONS, conn)
    ),
    putInStore(STORES.META, {
      key: 'ai_feature_routing',
      value: DEFAULT_AI_FEATURE_ROUTING,
    }),
    putInStore(STORES.META, { key: 'seeded_v1', value: true }),
  ]);
}

/**
 * Only called when the user explicitly confirms resetting to demo data inside Settings.
 */
export async function resetToDemoDataExplicit(): Promise<void> {
  await Promise.all([
    clearStore(STORES.CANVAS),
    clearStore(STORES.THREADS),
    clearStore(STORES.ARCHIVE),
    clearStore(STORES.PREVIEW),
    clearStore(STORES.AI_SUMMARIES),
    clearStore(STORES.AI_CONNECTIONS),
  ]);
  await seedInitialDemoDataIfEmpty();
}

// Canvas Item CRUD
export async function saveCanvasItem(item: CanvasItem): Promise<void> {
  await putInStore(STORES.CANVAS, item);
}

export async function deleteCanvasItem(id: string): Promise<void> {
  await deleteFromStore(STORES.CANVAS, id);
}

// Chat Thread CRUD
export async function saveChatThread(thread: ChatThread): Promise<void> {
  await putInStore(STORES.THREADS, thread);
}

export async function deleteChatThread(id: string): Promise<void> {
  await deleteFromStore(STORES.THREADS, id);
}

// External Archive Record CRUD
export async function saveArchiveRecord(record: ArchiveRecord): Promise<void> {
  await putInStore(STORES.ARCHIVE, record);
}

export async function deleteArchiveRecord(id: string): Promise<void> {
  await deleteFromStore(STORES.ARCHIVE, id);
}

// Creative Preview CRUD
export async function saveCreativePreview(
  preview: CreativePreviewData
): Promise<void> {
  await putInStore(STORES.PREVIEW, preview);
}

// Creative Preview Mode 2 (AI Summary) CRUD — strictly separate from Mode 1 and original sources
export async function saveAiSummary(summary: AiSummaryRecord): Promise<void> {
  await putInStore(STORES.AI_SUMMARIES, summary);
}

export async function deleteAiSummary(id: string): Promise<void> {
  await deleteFromStore(STORES.AI_SUMMARIES, id);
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
