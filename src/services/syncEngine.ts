import {
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeCanvasDoc,
  CreativePreviewData,
  MessySpaceDoc,
  SyncConflictItem,
  SyncEntityType,
  SyncQueueEntry,
  SyncServiceConfig,
  SyncState,
} from '../types/models';
import {
  getSyncConflicts,
  getSyncQueueEntries,
  getSyncServiceConfig,
  initializeWorkspaceStorage,
  removeSyncQueueEntries,
  saveArchiveRecord,
  saveCanvasItem,
  saveChatThread,
  saveCreativeCanvas,
  saveCreativePreview,
  saveMessySpace,
  saveSyncConflicts,
  saveSyncServiceConfig,
  updateSyncQueueEntry,
} from './db';

export interface SyncCycleResult {
  state: SyncState;
  pendingCount: number;
  conflicts: SyncConflictItem[];
  lastSyncedAt?: number;
  errorMessage?: string;
}

interface RemoteEntityEnvelope<T = Record<string, unknown>> {
  entityType: SyncEntityType;
  entityId: string;
  updatedAt: number;
  deleted?: boolean;
  data?: T;
}

interface RemoteSyncResponse {
  acknowledgedIds?: string[];
  remoteChanges?: RemoteEntityEnvelope[];
  serverTimestamp?: number;
}

function stripBlobsForTransport(
  entityType: SyncEntityType,
  record: unknown
): unknown {
  if (!record || typeof record !== 'object') return record;
  if (entityType === 'canvas_item') {
    const { blob: _b, ...rest } = record as CanvasItem;
    return rest;
  }
  if (entityType === 'creative_canvas') {
    const cc = record as CreativeCanvasDoc;
    return {
      ...cc,
      elements: cc.elements.map(({ blob: _b, ...el }) => el),
    };
  }
  if (entityType === 'chat_thread') {
    const th = record as ChatThread;
    return {
      ...th,
      messages: th.messages.map((m) => ({
        ...m,
        attachments: m.attachments?.map(({ blob: _b, ...a }) => a),
      })),
    };
  }
  return record;
}

function getRecordTitle(entityType: SyncEntityType, record: unknown): string {
  if (!record || typeof record !== 'object') return entityType;
  const r = record as Record<string, unknown>;
  if (typeof r.title === 'string' && r.title.trim()) return r.title;
  if (typeof r.conceptTitle === 'string' && r.conceptTitle.trim()) {
    return r.conceptTitle;
  }
  return String(r.id ?? entityType);
}

/**
 * Computes current sync status without failing if offline or if no cloud endpoint is configured.
 */
export async function getEffectiveSyncStatus(
  isOnline: boolean
): Promise<SyncCycleResult> {
  const [config, queue, conflicts] = await Promise.all([
    getSyncServiceConfig(),
    getSyncQueueEntries(),
    getSyncConflicts(),
  ]);

  if (!isOnline) {
    return {
      state: 'offline',
      pendingCount: queue.length,
      conflicts,
      lastSyncedAt: config.lastSyncedAt,
    };
  }

  if (!config.enabled || !config.endpointUrl.trim()) {
    return {
      state: 'saved_locally',
      pendingCount: queue.length,
      conflicts,
      lastSyncedAt: config.lastSyncedAt,
    };
  }

  if (config.lastSyncError) {
    return {
      state: 'sync_failed',
      pendingCount: queue.length,
      conflicts,
      lastSyncedAt: config.lastSyncedAt,
      errorMessage: config.lastSyncError,
    };
  }

  return {
    state: queue.length > 0 ? 'saved_locally' : 'synced',
    pendingCount: queue.length,
    conflicts,
    lastSyncedAt: config.lastSyncedAt,
  };
}

let activeSyncPromise: Promise<SyncCycleResult> | null = null;

/**
 * Runs an idempotent, non-destructive synchronization cycle against the user's configured
 * synchronization service. Never discards local data on failure and detects timestamp conflicts.
 */
export async function runSyncCycle(): Promise<SyncCycleResult> {
  if (activeSyncPromise) return activeSyncPromise;

  const promise: Promise<SyncCycleResult> = (async (): Promise<SyncCycleResult> => {
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const [config, queue, existingConflicts] = await Promise.all([
      getSyncServiceConfig(),
      getSyncQueueEntries(),
      getSyncConflicts(),
    ]);

    if (!isOnline) {
      return {
        state: 'offline' as SyncState,
        pendingCount: queue.length,
        conflicts: existingConflicts,
        lastSyncedAt: config.lastSyncedAt,
      };
    }

    if (!config.enabled || !config.endpointUrl.trim()) {
      return {
        state: 'saved_locally' as SyncState,
        pendingCount: queue.length,
        conflicts: existingConflicts,
        lastSyncedAt: config.lastSyncedAt,
      };
    }

    try {
      const workspace = await initializeWorkspaceStorage();

      const lookupRecord = (
        entityType: SyncEntityType,
        entityId: string
      ): unknown => {
        switch (entityType) {
          case 'messy_space':
            return workspace.messySpaces.find((s) => s.id === entityId);
          case 'canvas_item':
            return workspace.canvasItems.find((i) => i.id === entityId);
          case 'creative_canvas':
            return workspace.creativeCanvases.find((c) => c.id === entityId);
          case 'chat_thread':
            return workspace.chatThreads.find((t) => t.id === entityId);
          case 'archive_record':
            return workspace.archiveRecords.find((a) => a.id === entityId);
          case 'creative_preview':
            return workspace.creativePreviews.find((p) => p.id === entityId);
          case 'ai_summary':
            return workspace.aiSummaries.find((s) => s.id === entityId);
        }
      };

      const mutations = queue.map((entry) => ({
        queueId: entry.id,
        entityType: entry.entityType,
        entityId: entry.entityId,
        operation: entry.operation,
        updatedAt: entry.updatedAt,
        payload:
          entry.operation === 'upsert'
            ? stripBlobsForTransport(
                entry.entityType,
                lookupRecord(entry.entityType, entry.entityId)
              )
            : undefined,
      }));

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (config.authTokenSecret) {
        headers.Authorization = `Bearer ${config.authTokenSecret}`;
      }

      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 12000);
      const response = await fetch(config.endpointUrl.trim(), {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          appName: 'Messy Inspiration',
          lastSyncedAt: config.lastSyncedAt ?? 0,
          mutations,
        }),
      });
      window.clearTimeout(timer);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const result = (await response.json()) as RemoteSyncResponse;
      const ackIds = new Set(
        result.acknowledgedIds ?? queue.map((q) => q.id)
      );
      const acknowledgedQueueIds = queue
        .filter((q) => ackIds.has(q.id))
        .map((q) => q.id);

      if (acknowledgedQueueIds.length > 0) {
        await removeSyncQueueEntries(acknowledgedQueueIds);
      }

      // Apply non-conflicting remote changes safely (never overwrite newer local edits!)
      const nextConflicts = [...existingConflicts];
      const pendingSet = new Set(queue.map((q) => q.id));

      for (const remote of result.remoteChanges ?? []) {
        const key = `${remote.entityType}:${remote.entityId}`;
        const localRecord = lookupRecord(remote.entityType, remote.entityId);
        const localUpdatedAt =
          localRecord &&
          typeof localRecord === 'object' &&
          'updatedAt' in localRecord
            ? Number((localRecord as { updatedAt: number }).updatedAt)
            : 0;

        // If local has unacknowledged edits AND remote is newer/different, raise conflict instead of silent overwrite
        if (pendingSet.has(key) && !ackIds.has(key) && localRecord && remote.data) {
          if (!nextConflicts.some((c) => c.id === key)) {
            nextConflicts.push({
              id: key,
              entityType: remote.entityType,
              entityId: remote.entityId,
              title: getRecordTitle(remote.entityType, localRecord),
              localUpdatedAt,
              remoteUpdatedAt: remote.updatedAt,
              localSnapshot: localRecord,
              remoteSnapshot: remote.data,
            });
          }
          continue;
        }

        // Prevent older remote data from overwriting newer local data
        if (localUpdatedAt > remote.updatedAt) {
          continue;
        }

        if (remote.data && !remote.deleted) {
          await applyRemoteRecordSafely(
            remote.entityType,
            remote.data,
            localRecord
          );
        }
      }

      await saveSyncConflicts(nextConflicts);
      const now = Date.now();
      const updatedConfig: SyncServiceConfig = {
        ...config,
        lastSyncedAt: now,
        lastSyncError: undefined,
      };
      await saveSyncServiceConfig(updatedConfig);

      const remainingQueue = await getSyncQueueEntries();
      return {
        state: remainingQueue.length > 0 ? ('saved_locally' as SyncState) : ('synced' as SyncState),
        pendingCount: remainingQueue.length,
        conflicts: nextConflicts,
        lastSyncedAt: now,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      await Promise.all(
        queue.map((q: SyncQueueEntry) =>
          updateSyncQueueEntry({
            ...q,
            attempts: q.attempts + 1,
            lastError: msg,
          })
        )
      );
      await saveSyncServiceConfig({
        ...config,
        lastSyncError: msg,
      });

      return {
        state: 'sync_failed' as SyncState,
        pendingCount: queue.length,
        conflicts: existingConflicts,
        lastSyncedAt: config.lastSyncedAt,
        errorMessage: msg,
      };
    }
  })().finally(() => {
    activeSyncPromise = null;
  });

  activeSyncPromise = promise;
  return promise;
}

async function applyRemoteRecordSafely(
  entityType: SyncEntityType,
  remoteData: unknown,
  localRecord?: unknown
): Promise<void> {
  if (!remoteData || typeof remoteData !== 'object') return;
  switch (entityType) {
    case 'messy_space': {
      await saveMessySpace(remoteData as MessySpaceDoc, { skipQueue: true });
      break;
    }
    case 'canvas_item': {
      const prev = localRecord as CanvasItem | undefined;
      const incoming = remoteData as CanvasItem;
      await saveCanvasItem(
        { ...incoming, blob: incoming.blob ?? prev?.blob },
        { skipQueue: true }
      );
      break;
    }
    case 'creative_canvas': {
      const prev = localRecord as CreativeCanvasDoc | undefined;
      const incoming = remoteData as CreativeCanvasDoc;
      const prevBlobMap = new Map(
        (prev?.elements ?? [])
          .filter((el) => el.blob)
          .map((el) => [el.id, el.blob])
      );
      await saveCreativeCanvas(
        {
          ...incoming,
          elements: (incoming.elements ?? []).map((el) => ({
            ...el,
            blob: el.blob ?? prevBlobMap.get(el.id),
          })),
        },
        { skipQueue: true }
      );
      break;
    }
    case 'chat_thread': {
      await saveChatThread(remoteData as ChatThread, { skipQueue: true });
      break;
    }
    case 'archive_record': {
      await saveArchiveRecord(remoteData as ArchiveRecord, { skipQueue: true });
      break;
    }
    case 'creative_preview': {
      await saveCreativePreview(remoteData as CreativePreviewData, {
        skipQueue: true,
      });
      break;
    }
  }
}

export async function resolveSyncConflict(
  conflictId: string,
  resolution: 'keep_local' | 'keep_remote' | 'keep_both'
): Promise<SyncConflictItem[]> {
  const conflicts = await getSyncConflicts();
  const target = conflicts.find((c) => c.id === conflictId);
  if (!target) return conflicts;

  if (resolution === 'keep_remote') {
    await applyRemoteRecordSafely(
      target.entityType,
      target.remoteSnapshot,
      target.localSnapshot
    );
  } else if (resolution === 'keep_both') {
    const duplicate = structuredClone(target.remoteSnapshot) as Record<
      string,
      unknown
    >;
    duplicate.id = `${String(duplicate.id ?? target.entityId)}_copy_${Date.now()}`;
    if (typeof duplicate.title === 'string') {
      duplicate.title = `${duplicate.title} (Remote Copy)`;
    }
    await applyRemoteRecordSafely(target.entityType, duplicate, undefined);
  }

  const remaining = conflicts.filter((c) => c.id !== conflictId);
  await saveSyncConflicts(remaining);
  return remaining;
}
