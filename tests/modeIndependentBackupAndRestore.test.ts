import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_EXPORT_CATEGORIES,
  applyBackupImportPackage,
  BACKUP_APP_NAME,
  BACKUP_SCHEMA_ID,
  BackupStorageAdapter,
  CURRENT_BACKUP_SCHEMA_VERSION,
  exportWorkspaceData,
  inspectBackupConflicts,
  parseBackupImportFile,
} from '../src/services/dataPortability';
import { RawStoreWrite, RawWorkspaceDump, STORES } from '../src/services/db';
import {
  DEFAULT_BUDDY_ID,
  isAnnotationAuthorisedForBuddy,
  isArchiveMessageAuthorisedForBuddy,
  isCanvasItemAuthorisedForBuddy,
  isChatThreadAuthorisedForBuddy,
  isCreativeCanvasAuthorisedForBuddy,
  retrieveAuthorisedBuddyContext,
} from '../src/services/buddyContextService';
import {
  setRuntimeWorkspaceMode,
} from '../src/services/workspaceMode';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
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
  MessageAnnotation,
  MessySpaceDoc,
  PersonalTemplateDoc,
  SourceReferenceRecord,
  SyncConflictItem,
  SyncQueueEntry,
  SyncServiceConfig,
  VersionHistoryConfig,
  WorkspaceMode,
} from '../src/types/models';

// ---------------------------------------------------------------------------
// Minimal in-memory localStorage & fetch guard for Node test runtime
// ---------------------------------------------------------------------------
const memoryLocalStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => memoryLocalStorage.get(key) ?? null,
    setItem: (key: string, val: string) => {
      memoryLocalStorage.set(key, String(val));
    },
    removeItem: (key: string) => {
      memoryLocalStorage.delete(key);
    },
    clear: () => {
      memoryLocalStorage.clear();
    },
    key: (index: number) => Array.from(memoryLocalStorage.keys())[index] ?? null,
    get length() {
      return memoryLocalStorage.size;
    },
  },
  configurable: true,
  writable: true,
});

let fetchCallCount = 0;
globalThis.fetch = (async () => {
  fetchCallCount += 1;
  throw new Error('Unexpected outbound fetch during backup/restore test');
}) as typeof fetch;

// ---------------------------------------------------------------------------
// Minimal test harness
// ---------------------------------------------------------------------------
let passed = 0;
let failed = 0;
const queue: Array<{ name: string; fn: () => Promise<void> }> = [];

function test(name: string, fn: () => Promise<void>) {
  queue.push({ name, fn });
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(
      `${msg}\n  Expected: ${JSON.stringify(expected)}\n  Actual:   ${JSON.stringify(actual)}`
    );
  }
}

function assertDeepEqual<T>(actual: T, expected: T, msg: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(`${msg}\n  Expected: ${b}\n  Actual:   ${a}`);
  }
}

// ---------------------------------------------------------------------------
// Transactional in-memory BackupStorageAdapter (mirrors IndexedDB 15 stores)
// ---------------------------------------------------------------------------
function createEmptyDump(): RawWorkspaceDump {
  return {
    messySpaces: [],
    canvasItems: [],
    creativeCanvases: [],
    chatThreads: [],
    archiveRecords: [],
    creativePreviews: [],
    personalTemplates: [],
    aiSummaries: [],
    aiConnections: [],
    syncQueue: [],
    creativeVersions: [],
    sourceReferences: [],
    journalEntries: [],
    messageAnnotations: [],
    appMetaEntries: [],
  };
}

function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (typeof Blob !== 'undefined' && value instanceof Blob) return value;
  if (Array.isArray(value)) return value.map((v) => cloneValue(v)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    out[key] = cloneValue((value as Record<string, unknown>)[key]);
  }
  return out as T;
}

class InMemoryTransactionalDb implements BackupStorageAdapter {
  private dump: RawWorkspaceDump;
  public failOnWriteIndex: number | null = null;
  public lastBatchWriteKeys: Array<{ storeName: string; key: string }> = [];

  constructor(initial?: RawWorkspaceDump) {
    this.dump = initial ? cloneValue(initial) : createEmptyDump();
  }

  public snapshot(): RawWorkspaceDump {
    return cloneValue(this.dump);
  }

  public setMeta(key: string, value: unknown): void {
    const idx = this.dump.appMetaEntries.findIndex((e) => e.key === key);
    const entry = { key, value: cloneValue(value) };
    if (idx >= 0) this.dump.appMetaEntries[idx] = entry;
    else this.dump.appMetaEntries.push(entry);
  }

  public getMeta<T>(key: string): T | undefined {
    const hit = this.dump.appMetaEntries.find((e) => e.key === key);
    return hit ? (cloneValue(hit.value) as T) : undefined;
  }

  public async readAll(): Promise<RawWorkspaceDump> {
    return cloneValue(this.dump);
  }

  public async applyBatchAtomic(writes: RawStoreWrite[]): Promise<void> {
    const backup = cloneValue(this.dump);
    this.lastBatchWriteKeys = [];
    try {
      const upsertById = <T extends { id: string }>(arr: T[], record: T) => {
        const idx = arr.findIndex((r) => r.id === record.id);
        if (idx >= 0) arr[idx] = cloneValue(record);
        else arr.push(cloneValue(record));
      };

      for (let i = 0; i < writes.length; i += 1) {
        if (this.failOnWriteIndex !== null && i === this.failOnWriteIndex) {
          throw new Error(`Simulated mid-transaction write failure at index ${i}`);
        }
        const { storeName, record } = writes[i];
        const recObj = record as { id?: string; key?: string };
        this.lastBatchWriteKeys.push({
          storeName,
          key: String(recObj.key ?? recObj.id ?? ''),
        });
        switch (storeName) {
          case STORES.SPACES:
            upsertById(this.dump.messySpaces, record as MessySpaceDoc);
            break;
          case STORES.CANVAS:
            upsertById(this.dump.canvasItems, record as CanvasItem);
            break;
          case STORES.CREATIVE_CANVASES:
            upsertById(this.dump.creativeCanvases, record as CreativeCanvasDoc);
            break;
          case STORES.THREADS:
            upsertById(this.dump.chatThreads, record as ChatThread);
            break;
          case STORES.ARCHIVE:
            upsertById(this.dump.archiveRecords, record as ArchiveRecord);
            break;
          case STORES.PREVIEW:
            upsertById(this.dump.creativePreviews, record as CreativePreviewData);
            break;
          case STORES.PERSONAL_TEMPLATES:
            upsertById(this.dump.personalTemplates, record as PersonalTemplateDoc);
            break;
          case STORES.AI_SUMMARIES:
            upsertById(this.dump.aiSummaries, record as AiSummaryRecord);
            break;
          case STORES.AI_CONNECTIONS:
            upsertById(this.dump.aiConnections, record as AiConnectionProfile);
            break;
          case STORES.SYNC_QUEUE:
            upsertById(this.dump.syncQueue, record as SyncQueueEntry);
            break;
          case STORES.CREATIVE_VERSIONS:
            upsertById(this.dump.creativeVersions, record as CreativeVersionSnapshot);
            break;
          case STORES.SOURCE_REFERENCES:
            upsertById(this.dump.sourceReferences, record as SourceReferenceRecord);
            break;
          case STORES.JOURNAL_ENTRIES:
            upsertById(this.dump.journalEntries, record as CreativeJournalEntry);
            break;
          case STORES.MESSAGE_ANNOTATIONS:
            upsertById(this.dump.messageAnnotations, record as MessageAnnotation);
            break;
          case STORES.META: {
            const entry = record as { key: string; value: unknown };
            this.setMeta(entry.key, entry.value);
            break;
          }
          default:
            throw new Error(`Unknown store: ${String(storeName)}`);
        }
      }
    } catch (err) {
      // Atomic rollback: restore pre-transaction snapshot identically
      this.dump = backup;
      throw err;
    }
  }
}

function buildFullSelectionFromPkg(
  pkg: Awaited<ReturnType<typeof parseBackupImportFile>>,
  conflictStrategy: 'merge' | 'skip' | 'replace' = 'merge'
) {
  return {
    selectedSpaceIds: pkg.messySpaces?.map((s) => s.id),
    selectedCanvasIds: pkg.canvasItems.map((c) => c.id),
    selectedCreativeCanvasIds: pkg.creativeCanvases?.map((cc) => cc.id),
    selectedThreadIds: pkg.chatThreads.map((t) => t.id),
    selectedArchiveIds: pkg.archiveRecords.map((a) => a.id),
    selectedPreviewIds: pkg.creativePreviews?.map((p) => p.id),
    selectedPersonalTemplateIds: pkg.personalTemplates?.map((tp) => tp.id),
    selectedVersionIds: pkg.creativeVersions?.map((v) => v.id),
    selectedReferenceIds: pkg.sourceReferences?.map((r) => r.id),
    selectedJournalIds: pkg.journalEntries?.map((j) => j.id),
    includePreview: true,
    includeAiSummaries: true,
    includeAnnotations: true,
    includeSyncQueue: true,
    includeSettings: true,
    conflictStrategy,
  };
}

function createRichFixtureDump(mode: WorkspaceMode): RawWorkspaceDump {
  const t0 = 1700000000000;
  const imgBlob = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
    type: 'image/png',
  });
  const docBlob = new Blob(['Harbor notes binary payload'], { type: 'text/plain' });
  const ccBlob = new Blob(['Creative canvas sketch bytes'], { type: 'application/octet-stream' });
  const refBlob = new Blob(['Reference cover bytes'], { type: 'image/jpeg' });

  const space: MessySpaceDoc = {
    id: 'space_harbor',
    title: 'Harbor Notes',
    description: 'Main workspace',
    createdAt: t0,
    updatedAt: t0 + 100,
    origin: 'user',
  };

  const canvasItems: CanvasItem[] = [
    {
      id: 'item_public',
      spaceId: space.id,
      type: 'note',
      title: 'Public lighthouse note',
      content: 'Authorized for default buddy only',
      tone: 'sand',
      x: 10,
      y: 20,
      width: 240,
      height: 160,
      zIndex: 1,
      createdAt: t0,
      updatedAt: t0 + 200,
      origin: 'user',
      blob: imgBlob,
      fileName: 'lighthouse.png',
      mimeType: 'image/png',
      buddyAccess: {
        allowAllBuddies: false,
        buddyPermissions: {
          [DEFAULT_BUDDY_ID]: true,
          conn_secret: false,
        },
      },
      contentStatus: 'current',
    },
    {
      id: 'item_private',
      spaceId: space.id,
      type: 'long_note',
      title: 'Private draft',
      content: 'Never share with any buddy',
      tone: 'paper',
      x: 300,
      y: 40,
      width: 260,
      height: 200,
      zIndex: 2,
      createdAt: t0,
      updatedAt: t0 + 250,
      origin: 'user',
      buddyAccess: { allowAllBuddies: false },
      contentStatus: 'needs_review',
    },
  ];

  const creativeCanvases: CreativeCanvasDoc[] = [
    {
      id: 'cc_map',
      title: 'Harbor District Map',
      background: 'grid',
      viewport: { x: 0, y: 0, zoom: 1 },
      elements: [
        {
          id: 'el_img_1',
          kind: 'image',
          x: 50,
          y: 50,
          width: 200,
          height: 150,
          rotation: 0,
          zIndex: 1,
          fileName: 'map.bin',
          mimeType: 'application/octet-stream',
          blob: ccBlob,
        },
      ],
      strokes: [],
      connections: [],
      createdAt: t0,
      updatedAt: t0 + 300,
      origin: 'user',
      buddyAccess: {
        allowAllBuddies: true,
        buddyPermissions: { conn_secret: false },
      },
      contentStatus: 'current',
    },
  ];

  const chatThreads: ChatThread[] = [
    {
      id: 'thread_1',
      title: 'Brainstorming Tide Clock',
      createdAt: t0,
      updatedAt: t0 + 400,
      origin: 'user',
      folderId: 'cf_1',
      tagIds: ['ct_1'],
      isStarred: true,
      contentStatus: 'current',
      buddyAccess: {
        allowAllBuddies: false,
        buddyPermissions: { [DEFAULT_BUDDY_ID]: true },
      },
      messages: [
        {
          id: 'cm_1',
          role: 'user',
          content: 'What drives the harbor fog bell?',
          createdAt: t0 + 10,
          attachments: [
            {
              id: 'att_1',
              name: 'fog.txt',
              mimeType: 'text/plain',
              size: 27,
              kind: 'document',
              blob: docBlob,
            },
          ],
        },
        {
          id: 'cm_2',
          role: 'assistant',
          content: 'A brass pendulum linked to low tide.',
          createdAt: t0 + 20,
          modelLabel: 'local-test',
        },
      ],
    },
  ];

  const archiveRecords: ArchiveRecord[] = [
    {
      id: 'arch_1',
      schemaVersion: 2,
      title: 'Imported ChatGPT Sea Lore',
      createdAt: t0,
      updatedAt: t0 + 500,
      importedAt: t0 + 50,
      sourcePlatform: 'chatgpt',
      originalFormat: 'json',
      origin: 'imported',
      isStarred: true,
      projectId: 'proj_1',
      folderId: 'af_1',
      tagIds: ['at_1'],
      raw_json: { source: 'chatgpt', mapping: { root: { id: 'root' } } },
      providerMeta: {
        category: 'commercial_api',
        providerName: 'OpenAI',
        modelLabel: 'gpt-4o',
      },
      rawMessages: [
        {
          id: 'am_1',
          role: 'user',
          content: 'Describe the mist bell.',
          timestamp: t0 + 100,
        },
        {
          id: 'am_2',
          role: 'assistant',
          content: 'It rings three times before a storm.',
          timestamp: t0 + 110,
        },
      ],
      readPermissions: { [DEFAULT_BUDDY_ID]: false },
      buddyAccess: {
        allowWholeConversation: false,
        messagePermissions: { am_1: true, am_2: false },
        buddyWholePermissions: { conn_secret: false },
        buddyMessagePermissions: {
          [DEFAULT_BUDDY_ID]: { am_1: true, am_2: false },
          conn_secret: { am_1: false, am_2: false },
        },
      },
      contentStatus: 'current',
      userNotes: 'Verified lore note',
    },
  ];

  const messageAnnotations: MessageAnnotation[] = [
    {
      id: 'ann_public',
      targetKind: 'archive_message',
      containerId: 'arch_1',
      messageId: 'am_1',
      category: 'important',
      content: 'Inherits am_1 permission',
      visibilityMode: 'inherit',
      createdAt: t0,
      updatedAt: t0 + 600,
    },
    {
      id: 'ann_private',
      targetKind: 'archive_message',
      containerId: 'arch_1',
      messageId: 'am_1',
      category: 'personal_note',
      content: 'Strictly private author note',
      visibilityMode: 'private',
      createdAt: t0,
      updatedAt: t0 + 610,
    },
    {
      id: 'ann_custom',
      targetKind: 'chat_message',
      containerId: 'thread_1',
      messageId: 'cm_2',
      category: 'additional_context',
      content: 'Visible only to default buddy',
      visibilityMode: 'custom',
      buddyAccess: {
        allowAllBuddies: false,
        buddyPermissions: { [DEFAULT_BUDDY_ID]: true, conn_secret: false },
      },
      createdAt: t0,
      updatedAt: t0 + 620,
    },
  ];

  const creativePreviews: CreativePreviewData[] = [
    {
      id: 'preview_main',
      conceptTitle: 'Mist Harbor',
      conceptSummary: 'A harbor wrapped in fog and unfinished stories.',
      fragments: [{ id: 'frag_1', kind: 'character', name: 'Mina', summary: 'Bell keeper' }],
      establishedItems: [{ id: 'est_1', text: 'Fog rolls in at dawn.' }],
      undecidedItems: [{ id: 'und_1', text: 'Origin of the brass bell.' }],
      openQuestions: [{ id: 'oq_1', text: 'Who wrote the ledger?' }],
      linkedCanvasItemIds: ['item_public'],
      updatedAt: t0 + 700,
      origin: 'user',
    },
  ];

  const aiSummaries: AiSummaryRecord[] = [
    {
      id: 'sum_1',
      title: 'Harbor Summary v1',
      versionNumber: 1,
      createdAt: t0,
      updatedAt: t0 + 710,
      isUserEdited: false,
      connectionId: 'conn_secret',
      connectionLabel: 'Custom API',
      modelLabel: 'test-model',
      sourceSnapshots: [],
      sections: {
        overall_concept: [],
        main_themes: [],
        character_overview: [],
        character_relationships: [],
        worldbuilding_overview: [],
        established_info: [],
        undecided_info: [],
        timeline: [],
        potential_contradictions: [],
        open_questions: [],
        interesting_connections: [],
      },
    },
  ];

  const personalTemplates: PersonalTemplateDoc[] = [
    {
      id: 'tpl_1',
      scope: 'creative_preview',
      title: 'Harbor Scene Template',
      isPrivateLocal: true,
      payloadJson: '{"sections":["mood"]}',
      createdAt: t0,
      updatedAt: t0 + 720,
    },
  ];

  const creativeVersions: CreativeVersionSnapshot[] = [
    {
      id: 'ver_1',
      title: 'Draft v1',
      changeDescription: 'Initial manual snapshot',
      targetKind: 'creative_preview',
      targetId: 'preview_main',
      targetTitle: 'Mist Harbor',
      snapshotType: 'manual',
      plainTextSnapshot: 'Mist Harbor draft 1',
      createdAt: t0 + 730,
    },
  ];

  const sourceReferences: SourceReferenceRecord[] = [
    {
      id: 'ref_1',
      title: 'Old Lighthouse Photo',
      sourceUrl: 'https://example.org/lighthouse',
      creator: 'Archive Photographer',
      publisherOrPlatform: 'Public Library',
      publicationDate: '1923',
      dateAdded: t0,
      updatedAt: t0 + 740,
      category: 'architecture',
      referenceType: 'photograph',
      imageBlob: refBlob,
      imageFileName: 'cover.jpg',
      imageMimeType: 'image/jpeg',
      notes: 'Good stone texture',
      tags: ['stone'],
      copyrightStatus: 'public_domain',
      usagePermission: 'personal_use',
      commercialUse: 'allowed',
      attribution: 'not_required',
      rightsNotes: '',
      linkStatus: 'not_checked',
      linkedMessyItemIds: ['item_public'],
      linkedCanvasIds: ['cc_map'],
    },
  ];

  const journalEntries: CreativeJournalEntry[] = [
    {
      id: 'jrn_1',
      title: 'Rainy Day Breakthrough',
      entryTimestamp: t0 + 750,
      createdAt: t0 + 750,
      updatedAt: t0 + 760,
      category: 'initial_idea',
      tags: ['mood'],
      body: 'Keep magic subtle and grounded.',
      isPinned: true,
      linkedMessyItemIds: ['item_public'],
      linkedCanvasIds: ['cc_map'],
      linkedVersionIds: ['ver_1'],
      linkedReferenceIds: ['ref_1'],
    },
  ];

  const aiConnections: AiConnectionProfile[] = [
    {
      id: 'conn_secret',
      displayName: 'Remote Endpoint',
      category: 'commercial_api',
      endpointUrl: 'https://api.example.invalid/v1',
      modelIdentifier: 'model-x',
      apiKeySecret: 'sk-SUPER-SECRET-KEY-12345',
      hasApiKeyConfigured: true,
      status: 'configured',
      notes: 'Secret key must be stripped by default',
      createdAt: t0,
      origin: 'user',
    },
  ];

  const syncQueue: SyncQueueEntry[] = [
    {
      id: 'canvas_item:item_public',
      entityType: 'canvas_item',
      entityId: 'item_public',
      operation: 'upsert',
      updatedAt: t0 + 800,
      attempts: 0,
    },
  ];

  const chatFolders: ChatFolder[] = [{ id: 'cf_1', name: 'Harbor', createdAt: t0, updatedAt: t0 }];
  const chatTags: ChatTag[] = [{ id: 'ct_1', name: 'Bell', createdAt: t0, updatedAt: t0 }];
  const archiveProjects: ArchiveProject[] = [
    { id: 'proj_1', name: 'Sea Lore', createdAt: t0, updatedAt: t0 },
  ];
  const archiveFolders: ArchiveFolder[] = [{ id: 'af_1', name: 'Myths', createdAt: t0, updatedAt: t0 }];
  const archiveTags: ArchiveTag[] = [{ id: 'at_1', name: 'Fog', createdAt: t0, updatedAt: t0 }];
  const aiFeatureRouting: AiFeatureRouting[] = [
    {
      slot: 'buddy_chat',
      label: 'Buddy Chat',
      description: 'Chat routing',
      assignedProfileId: 'conn_secret',
    },
  ];
  const versionHistoryConfig: VersionHistoryConfig = {
    autoSnapshotEnabled: true,
    triggerMode: 'interval',
    intervalMinutes: 10,
    maxAutoSnapshots: 20,
  };
  const syncServiceConfig: SyncServiceConfig = {
    enabled: true,
    endpointUrl: 'https://sync.example.invalid',
    authTokenSecret: 'tok-ULTRA-SECRET-SYNC-999',
    hasAuthTokenConfigured: true,
    autoSyncOnReconnect: false,
  };
  const syncConflicts: SyncConflictItem[] = [
    {
      id: 'conf_1',
      entityType: 'canvas_item',
      entityId: 'item_public',
      title: 'Public lighthouse note',
      localUpdatedAt: t0 + 10,
      remoteUpdatedAt: t0 + 20,
      localSnapshot: {},
      remoteSnapshot: {},
    },
  ];

  return {
    messySpaces: [space],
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
    journalEntries,
    messageAnnotations,
    appMetaEntries: [
      { key: 'workspace_mode', value: mode },
      { key: 'appearance_mode', value: 'dark' },
      { key: 'app_language', value: 'en' },
      { key: 'preview_media_mode', value: 'album' },
      { key: 'version_history_config', value: versionHistoryConfig },
      { key: 'legal_notice_state', value: { noticeVersion: '1.0', welcomeDismissedAt: t0 } },
      { key: 'chat_folders', value: chatFolders },
      { key: 'chat_tags', value: chatTags },
      { key: 'archive_projects', value: archiveProjects },
      { key: 'archive_folders', value: archiveFolders },
      { key: 'archive_tags', value: archiveTags },
      { key: 'ai_feature_routing', value: aiFeatureRouting },
      { key: 'sync_service_config', value: syncServiceConfig },
      { key: 'sync_conflicts', value: syncConflicts },
      { key: 'seeded_v1', value: true },
    ],
  };
}

function makeJsonFile(blob: Blob, filename: string): Promise<File> {
  return blob.text().then((txt) => new File([txt], filename, { type: 'application/json' }));
}

// ---------------------------------------------------------------------------
// Scenario A: Full Backup in Anti-AI Mode
// ---------------------------------------------------------------------------
test('Scenario A: Full Backup in Anti-AI Mode includes all 13 categories and strips secrets', async () => {
  setRuntimeWorkspaceMode('anti_ai');
  const db = new InMemoryTransactionalDb(createRichFixtureDump('anti_ai'));

  const result = await exportWorkspaceData({
    scope: 'full',
    categories: [], // Even if caller passes empty list, full backup MUST include all 13 categories
    format: 'json',
    language: 'en',
    adapter: db,
  });

  const text = await result.blob.text();
  const parsed = JSON.parse(text);

  assertEqual(parsed.schemaId, BACKUP_SCHEMA_ID, 'schemaId matches');
  assertEqual(parsed.exportVersion, CURRENT_BACKUP_SCHEMA_VERSION, 'exportVersion is v6');
  assertEqual(parsed.appName, BACKUP_APP_NAME, 'appName matches');
  assert(Boolean(parsed.manifest), 'manifest exists');
  assertDeepEqual(
    parsed.manifest.includedCategories,
    [...ALL_EXPORT_CATEGORIES],
    'all 13 categories included in Anti-AI Mode'
  );
  assertEqual(parsed.manifest.excludedCategories.length, 0, 'no excluded categories');
  assertEqual(parsed.manifest.sourceWorkspaceMode, 'anti_ai', 'source mode recorded informationally');
  assertEqual(parsed.manifest.includesSecrets, false, 'secrets excluded by default');
  assertEqual(parsed.manifest.redactedSecretsCount, 2, 'redacted both apiKeySecret and authTokenSecret');
  assert(!text.includes('sk-SUPER-SECRET-KEY-12345'), 'API key secret absent from JSON');
  assert(!text.includes('tok-ULTRA-SECRET-SYNC-999'), 'sync auth token absent from JSON');
  assertEqual(parsed.aiConnections[0].hasApiKeyConfigured, false, 'hasApiKeyConfigured reset when redacted');
  assertEqual(parsed.syncServiceConfig.hasAuthTokenConfigured, false, 'hasAuthTokenConfigured reset when redacted');
  assert(parsed.manifest.excludedRuntimeArtifacts.includes('internal_seed_flags'), 'seed flags listed as excluded');
  assert(parsed.manifest.excludedRuntimeArtifacts.includes('api_keys_and_sync_tokens'), 'secrets listed as excluded');

  // Verify ALL stores present
  assertEqual(parsed.messySpaces.length, 1, 'messySpaces included');
  assertEqual(parsed.canvasItems.length, 2, 'canvasItems included');
  assertEqual(parsed.creativeCanvases.length, 1, 'creativeCanvases included');
  assertEqual(parsed.chatThreads.length, 1, 'chatThreads included in Anti-AI Mode');
  assertEqual(parsed.archiveRecords.length, 1, 'archiveRecords included in Anti-AI Mode');
  assertEqual(parsed.messageAnnotations.length, 3, 'messageAnnotations included');
  assertEqual(parsed.creativePreviews.length, 1, 'creativePreviews included');
  assertEqual(parsed.aiSummaries.length, 1, 'aiSummaries included in Anti-AI Mode');
  assertEqual(parsed.personalTemplates.length, 1, 'personalTemplates included');
  assertEqual(parsed.creativeVersions.length, 1, 'creativeVersions included');
  assertEqual(parsed.sourceReferences.length, 1, 'sourceReferences included');
  assertEqual(parsed.journalEntries.length, 1, 'journalEntries included');
  assertEqual(parsed.syncQueue.length, 1, 'syncQueue included');
  assertEqual(parsed.aiConnections.length, 1, 'aiConnections included');
  assertEqual(parsed.appearance, 'dark', 'portable appearance included');
  assertEqual(parsed.appLanguage, 'en', 'portable appLanguage included');
  assertEqual(parsed.previewMediaMode, 'album', 'portable previewMediaMode included');
  assertEqual(parsed.versionHistoryConfig.intervalMinutes, 10, 'versionHistoryConfig included');
  assertEqual(parsed.legalNoticeState.noticeVersion, '1.0', 'legalNoticeState included');
  assertEqual(parsed.syncConflicts.length, 1, 'syncConflicts included');
});

// ---------------------------------------------------------------------------
// Scenario B: Full Backup in AI Mode matches Anti-AI Mode coverage
// ---------------------------------------------------------------------------
test('Scenario B: Full Backup in AI Mode has identical category & record coverage', async () => {
  setRuntimeWorkspaceMode('anti_ai');
  const antiDb = new InMemoryTransactionalDb(createRichFixtureDump('anti_ai'));
  const antiRes = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'json',
    adapter: antiDb,
  });

  setRuntimeWorkspaceMode('ai');
  const aiDb = new InMemoryTransactionalDb(createRichFixtureDump('ai'));
  const aiRes = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'json',
    adapter: aiDb,
  });

  assertDeepEqual(
    aiRes.manifest!.includedCategories,
    antiRes.manifest!.includedCategories,
    'included categories match identically'
  );
  assertDeepEqual(
    aiRes.manifest!.counts,
    antiRes.manifest!.counts,
    'all 19 manifest counts match identically across modes'
  );
  assertEqual(aiRes.manifest!.sourceWorkspaceMode, 'ai', 'AI source mode recorded');
  assertEqual(aiRes.manifest!.redactedSecretsCount, 2, 'AI backup also strips both secrets by default');
});

// ---------------------------------------------------------------------------
// Scenario B2: Opt-in credential export works only when explicitly requested
// ---------------------------------------------------------------------------
test('Opt-in includeSecrets: true preserves secrets and marks manifest.includesSecrets', async () => {
  setRuntimeWorkspaceMode('ai');
  const db = new InMemoryTransactionalDb(createRichFixtureDump('ai'));
  const res = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'json',
    includeSecrets: true,
    adapter: db,
  });

  const text = await res.blob.text();
  const parsed = JSON.parse(text);
  assertEqual(parsed.manifest.includesSecrets, true, 'manifest marks secrets included');
  assertEqual(parsed.manifest.redactedSecretsCount, 0, 'zero secrets redacted');
  assertEqual(
    parsed.aiConnections[0].apiKeySecret,
    'sk-SUPER-SECRET-KEY-12345',
    'API key retained only on explicit opt-in'
  );
  assertEqual(
    parsed.syncServiceConfig.authTokenSecret,
    'tok-ULTRA-SECRET-SYNC-999',
    'sync token retained only on explicit opt-in'
  );
});

// ---------------------------------------------------------------------------
// Scenario C: Cross-Mode Restore (AI -> Anti-AI and Anti-AI -> AI)
// ---------------------------------------------------------------------------
test('Scenario C: Cross-mode restore never changes active mode or triggers AI requests', async () => {
  const beforeFetches = fetchCallCount;

  // Export in AI Mode
  setRuntimeWorkspaceMode('ai');
  const aiSource = new InMemoryTransactionalDb(createRichFixtureDump('ai'));
  const aiExport = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'json',
    adapter: aiSource,
  });
  const aiFile = await makeJsonFile(aiExport.blob, aiExport.filename);

  // Restore into DB while Anti-AI Mode is active
  setRuntimeWorkspaceMode('anti_ai');
  const antiTarget = new InMemoryTransactionalDb();
  antiTarget.setMeta('workspace_mode', 'anti_ai');
  const pkgFromAi = await parseBackupImportFile(aiFile, 'en');
  const report1 = await applyBackupImportPackage(
    pkgFromAi,
    buildFullSelectionFromPkg(pkgFromAi, 'merge'),
    antiTarget
  );

  assertEqual(report1.workspaceModeUnchanged, true, 'report confirms mode unchanged');
  assertEqual(antiTarget.getMeta<WorkspaceMode>('workspace_mode'), 'anti_ai', 'stored workspace_mode stays anti_ai');
  assert(
    !antiTarget.lastBatchWriteKeys.some((w) => w.storeName === STORES.META && w.key === 'workspace_mode'),
    'applyBatchAtomic never writes workspace_mode'
  );
  const restoredAnti = antiTarget.snapshot();
  assertEqual(restoredAnti.chatThreads.length, 1, 'chatThreads restored in Anti-AI Mode');
  assertEqual(restoredAnti.archiveRecords.length, 1, 'archiveRecords restored in Anti-AI Mode');
  assertEqual(restoredAnti.aiSummaries.length, 1, 'aiSummaries restored in Anti-AI Mode');
  assertEqual(restoredAnti.messageAnnotations.length, 3, 'annotations restored in Anti-AI Mode');
  assertEqual(restoredAnti.creativeVersions.length, 1, 'versions restored');
  assertEqual(restoredAnti.sourceReferences.length, 1, 'references restored');
  assertEqual(restoredAnti.journalEntries.length, 1, 'journal restored');
  assertEqual(restoredAnti.syncQueue.length, 1, 'syncQueue restored');

  // Verify binary blobs survived JSON round-trip
  assert(restoredAnti.canvasItems.find((i) => i.id === 'item_public')?.blob instanceof Blob, 'CanvasItem blob restored');
  assert(restoredAnti.creativeCanvases[0].elements[0].blob instanceof Blob, 'CreativeCanvas blob restored');
  assert(restoredAnti.chatThreads[0].messages[0].attachments?.[0].blob instanceof Blob, 'ChatAttachment blob restored');
  assert(restoredAnti.sourceReferences[0].imageBlob instanceof Blob, 'SourceReference blob restored');

  // Now reverse direction: export in Anti-AI Mode, restore into AI Mode DB with replace strategy
  setRuntimeWorkspaceMode('anti_ai');
  const antiExport = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'json',
    adapter: antiTarget,
  });
  const antiFile = await makeJsonFile(antiExport.blob, antiExport.filename);

  setRuntimeWorkspaceMode('ai');
  const aiTarget = new InMemoryTransactionalDb();
  aiTarget.setMeta('workspace_mode', 'ai');
  const pkgFromAnti = await parseBackupImportFile(antiFile, 'en');
  await applyBackupImportPackage(
    pkgFromAnti,
    buildFullSelectionFromPkg(pkgFromAnti, 'replace'),
    aiTarget
  );
  assertEqual(aiTarget.getMeta<WorkspaceMode>('workspace_mode'), 'ai', 'stored workspace_mode stays ai even on replace');
  assertEqual(aiTarget.snapshot().creativeVersions.length, 1, 'creativeVersions restored into AI Mode');
  assertEqual(aiTarget.snapshot().sourceReferences.length, 1, 'sourceReferences restored into AI Mode');
  assertEqual(aiTarget.snapshot().journalEntries.length, 1, 'journalEntries restored into AI Mode');
  assertEqual(fetchCallCount, beforeFetches, 'zero outbound AI calls during backup/restore');
});

// ---------------------------------------------------------------------------
// Scenario D: Selective Backup across both modes + static UI check
// ---------------------------------------------------------------------------
test('Scenario D: Selective Backup includes mixed-mode categories and DataManagementSection has no mode filtering', async () => {
  const sourceDb = new InMemoryTransactionalDb(createRichFixtureDump('anti_ai'));

  for (const mode of ['anti_ai', 'ai'] as const) {
    setRuntimeWorkspaceMode(mode);
    const res = await exportWorkspaceData({
      scope: 'selected',
      categories: ['canvas', 'chat', 'versions', 'annotations'],
      selectedCanvasIds: ['item_public'],
      selectedThreadIds: ['thread_1'],
      selectedVersionIds: ['ver_1'],
      format: 'json',
      adapter: sourceDb,
    });
    const parsed = JSON.parse(await res.blob.text());
    assertDeepEqual(
      parsed.manifest.includedCategories,
      ['canvas', 'chat', 'versions', 'annotations'],
      `exact selected categories exported in ${mode} mode`
    );
    assert(parsed.manifest.excludedCategories.includes('archive'), 'archive marked excluded');
    assert(parsed.manifest.excludedCategories.includes('journal'), 'journal marked excluded');
    assertEqual(parsed.canvasItems.length, 1, 'only selected canvas item exported');
    assertEqual(parsed.canvasItems[0].id, 'item_public', 'correct canvas item exported');
    assertEqual(parsed.chatThreads.length, 1, 'selected chat thread exported even in Anti-AI Mode');
    assertEqual(parsed.creativeVersions.length, 1, 'selected version exported even in AI Mode');
    assertEqual(parsed.archiveRecords.length, 0, 'unselected archive omitted');
    assertEqual(parsed.journalEntries, undefined, 'unselected journal omitted');
  }

  // Static check on DataManagementSection.tsx export/import handlers & UI to guarantee zero mode filtering/reset
  const uiPath = path.resolve(process.cwd(), 'src/components/settings/DataManagementSection.tsx');
  const uiSrc = fs.readFileSync(uiPath, 'utf8');
  assert(
    !uiSrc.includes('useEffect(() => {\n    if (workspaceMode'),
    'no workspaceMode reset effect in DataManagementSection'
  );
  const exportImportStart = uiSrc.indexOf('data-section-import');
  assert(exportImportStart > 0, 'data-section-import exists in DataManagementSection');
  const exportImportSlice = uiSrc.slice(exportImportStart, uiSrc.indexOf('data-section-clear'));
  assert(
    !/\bworkspaceMode\b/.test(exportImportSlice),
    'export and import UI sections never branch on active workspaceMode'
  );
  assert(
    uiSrc.includes('ALL_EXPORT_CATEGORIES'),
    'DataManagementSection consumes canonical ALL_EXPORT_CATEGORIES'
  );
});

// ---------------------------------------------------------------------------
// Scenario E: Permissions Preservation & Runtime Enforcement
// ---------------------------------------------------------------------------
test('Scenario E: Buddy Read Permissions and annotation visibility survive restore without widening', async () => {
  setRuntimeWorkspaceMode('ai');
  const source = new InMemoryTransactionalDb(createRichFixtureDump('ai'));
  const exp = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'json',
    adapter: source,
  });
  const pkg = await parseBackupImportFile(await makeJsonFile(exp.blob, exp.filename), 'en');
  const target = new InMemoryTransactionalDb();
  target.setMeta('workspace_mode', 'anti_ai');
  await applyBackupImportPackage(pkg, buildFullSelectionFromPkg(pkg), target);

  const srcDump = source.snapshot();
  const dstDump = target.snapshot();

  assertDeepEqual(
    dstDump.canvasItems.find((i) => i.id === 'item_public')?.buddyAccess,
    srcDump.canvasItems.find((i) => i.id === 'item_public')?.buddyAccess,
    'canvas buddyAccess preserved byte-for-byte'
  );
  assertDeepEqual(
    dstDump.creativeCanvases[0].buddyAccess,
    srcDump.creativeCanvases[0].buddyAccess,
    'creative canvas buddyAccess preserved byte-for-byte'
  );
  assertDeepEqual(
    dstDump.chatThreads[0].buddyAccess,
    srcDump.chatThreads[0].buddyAccess,
    'chat thread buddyAccess preserved byte-for-byte'
  );
  assertDeepEqual(
    dstDump.archiveRecords[0].buddyAccess,
    srcDump.archiveRecords[0].buddyAccess,
    'archive record buddyAccess preserved byte-for-byte'
  );
  assertDeepEqual(
    dstDump.messageAnnotations.map((a) => ({
      id: a.id,
      visibilityMode: a.visibilityMode,
      buddyAccess: a.buddyAccess,
    })),
    srcDump.messageAnnotations.map((a) => ({
      id: a.id,
      visibilityMode: a.visibilityMode,
      buddyAccess: a.buddyAccess,
    })),
    'annotation visibility modes & buddyAccess preserved'
  );

  // Runtime enforcement in Anti-AI Mode: blocked
  setRuntimeWorkspaceMode('anti_ai');
  const antiCtx = retrieveAuthorisedBuddyContext({
    query: 'lighthouse bell',
    buddyId: DEFAULT_BUDDY_ID,
    canvasItems: dstDump.canvasItems,
    creativeCanvases: dstDump.creativeCanvases,
    archiveRecords: dstDump.archiveRecords,
    chatThreads: dstDump.chatThreads,
    messageAnnotations: dstDump.messageAnnotations,
    activeThreadId: 'other_thread',
  });
  assertEqual(antiCtx.blockedByAntiAiMode, true, 'Anti-AI Mode flag blocks Buddy retrieval after restore');
  assertEqual(antiCtx.units.length, 0, 'Anti-AI Mode returns zero context units after restore');
  assertEqual(antiCtx.sourceRefs.length, 0, 'Anti-AI Mode returns zero source refs after restore');

  // Runtime enforcement in AI Mode: only explicitly authorized items readable
  setRuntimeWorkspaceMode('ai');
  const pub = dstDump.canvasItems.find((i) => i.id === 'item_public')!;
  const priv = dstDump.canvasItems.find((i) => i.id === 'item_private')!;
  assertEqual(isCanvasItemAuthorisedForBuddy(pub, DEFAULT_BUDDY_ID), true, 'default buddy allowed on item_public');
  assertEqual(isCanvasItemAuthorisedForBuddy(pub, 'conn_secret'), false, 'conn_secret denied on item_public');
  assertEqual(isCanvasItemAuthorisedForBuddy(priv, DEFAULT_BUDDY_ID), false, 'private note remains denied');
  assertEqual(isCreativeCanvasAuthorisedForBuddy(dstDump.creativeCanvases[0], DEFAULT_BUDDY_ID), true, 'cc allowed for default');
  assertEqual(isCreativeCanvasAuthorisedForBuddy(dstDump.creativeCanvases[0], 'conn_secret'), false, 'cc denied for conn_secret');
  assertEqual(isChatThreadAuthorisedForBuddy(dstDump.chatThreads[0], DEFAULT_BUDDY_ID), true, 'thread allowed for default');
  assertEqual(isChatThreadAuthorisedForBuddy(dstDump.chatThreads[0], 'conn_secret'), false, 'thread denied for conn_secret');
  assertEqual(isArchiveMessageAuthorisedForBuddy(dstDump.archiveRecords[0], 'am_1', DEFAULT_BUDDY_ID), true, 'am_1 allowed');
  assertEqual(isArchiveMessageAuthorisedForBuddy(dstDump.archiveRecords[0], 'am_2', DEFAULT_BUDDY_ID), false, 'am_2 denied');
  const privAnn = dstDump.messageAnnotations.find((a) => a.id === 'ann_private')!;
  const custAnn = dstDump.messageAnnotations.find((a) => a.id === 'ann_custom')!;
  assertEqual(isAnnotationAuthorisedForBuddy(privAnn, true, DEFAULT_BUDDY_ID), false, 'private annotation remains hidden');
  assertEqual(isAnnotationAuthorisedForBuddy(custAnn, true, DEFAULT_BUDDY_ID), true, 'custom annotation visible to default buddy');
  assertEqual(isAnnotationAuthorisedForBuddy(custAnn, true, 'conn_secret'), false, 'custom annotation hidden from conn_secret');
});

// ---------------------------------------------------------------------------
// Scenario F: Existing Data & Conflicts (skip / merge / replace + secret preserve)
// ---------------------------------------------------------------------------
test('Scenario F: Conflicts respect skip/merge/replace, protect local secrets, and preserve unrelated records', async () => {
  setRuntimeWorkspaceMode('ai');
  const incomingSource = new InMemoryTransactionalDb(createRichFixtureDump('ai'));
  const exp = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'json',
    includeSecrets: false, // backup omits secrets
    adapter: incomingSource,
  });
  const pkg = await parseBackupImportFile(await makeJsonFile(exp.blob, exp.filename), 'en');

  const createTargetWithExisting = () => {
    const base = createRichFixtureDump('anti_ai');
    // Modify item_public locally to be NEWER with stricter permissions
    base.canvasItems[0].title = 'Local Newer Title';
    base.canvasItems[0].updatedAt = 9999999999999;
    base.canvasItems[0].buddyAccess = { allowAllBuddies: false };
    // Keep unrelated record
    base.canvasItems.push({
      id: 'item_unrelated',
      spaceId: 'space_harbor',
      type: 'note',
      title: 'Unrelated local note',
      content: 'Must stay untouched',
      tone: 'clay',
      x: 1,
      y: 2,
      width: 200,
      height: 150,
      zIndex: 5,
      createdAt: 100,
      updatedAt: 200,
    });
    // Local secrets already configured
    base.aiConnections[0].apiKeySecret = 'sk-LOCAL-KEY-PRESERVE';
    const syncEntry = base.appMetaEntries.find((e) => e.key === 'sync_service_config');
    if (syncEntry) {
      (syncEntry.value as SyncServiceConfig).authTokenSecret = 'tok-LOCAL-SYNC-PRESERVE';
    }
    return new InMemoryTransactionalDb(base);
  };

  // Conflict inspection
  const inspectDb = createTargetWithExisting();
  const conflictReport = await inspectBackupConflicts(pkg, inspectDb);
  assert(conflictReport.totalConflicts > 0, 'detects existing conflicts');
  assertEqual(conflictReport.byCategory.canvasItems.conflicts, 2, '2 conflicting canvas items');

  // SKIP
  const skipDb = createTargetWithExisting();
  const skipRes = await applyBackupImportPackage(pkg, buildFullSelectionFromPkg(pkg, 'skip'), skipDb);
  assert(skipRes.skipped > 0, 'records skipped');
  assertEqual(skipDb.snapshot().canvasItems.find((i) => i.id === 'item_public')?.title, 'Local Newer Title', 'skip keeps local');
  assert(skipDb.snapshot().canvasItems.some((i) => i.id === 'item_unrelated'), 'unrelated kept on skip');
  assertEqual(skipDb.snapshot().aiConnections[0].apiKeySecret, 'sk-LOCAL-KEY-PRESERVE', 'local API key kept on skip');

  // MERGE
  const mergeDb = createTargetWithExisting();
  // Make item_private OLDER locally so merge updates it, while checking buddyAccess preserved
  const mBase = mergeDb.snapshot();
  mBase.canvasItems[1].updatedAt = 1;
  mBase.canvasItems[1].title = 'Old Private Title';
  const mergeTarget = new InMemoryTransactionalDb(mBase);
  const mergeRes = await applyBackupImportPackage(pkg, buildFullSelectionFromPkg(pkg, 'merge'), mergeTarget);
  assertEqual(mergeTarget.snapshot().canvasItems.find((i) => i.id === 'item_public')?.title, 'Local Newer Title', 'merge keeps newer local edit');
  assertEqual(mergeTarget.snapshot().canvasItems.find((i) => i.id === 'item_private')?.title, 'Private draft', 'merge updates older record');
  assert(mergeTarget.snapshot().canvasItems.some((i) => i.id === 'item_unrelated'), 'unrelated kept on merge');
  assertEqual(mergeTarget.snapshot().aiConnections[0].apiKeySecret, 'sk-LOCAL-KEY-PRESERVE', 'local API key preserved when backup omits it');
  assertEqual(mergeRes.secretsPreservedLocalCount, 2, 'both local secrets counted as preserved');

  // REPLACE
  const replaceDb = createTargetWithExisting();
  const replaceRes = await applyBackupImportPackage(pkg, buildFullSelectionFromPkg(pkg, 'replace'), replaceDb);
  assertEqual(replaceDb.snapshot().canvasItems.find((i) => i.id === 'item_public')?.title, 'Public lighthouse note', 'replace overwrites matching ID');
  assert(replaceDb.snapshot().canvasItems.some((i) => i.id === 'item_unrelated'), 'unrelated record NEVER deleted on replace');
  assertEqual(replaceDb.snapshot().aiConnections[0].apiKeySecret, 'sk-LOCAL-KEY-PRESERVE', 'local API key preserved on replace when backup omits it');
  assertEqual(
    replaceDb.getMeta<SyncServiceConfig>('sync_service_config')?.authTokenSecret,
    'tok-LOCAL-SYNC-PRESERVE',
    'local sync token preserved on replace when backup omits it'
  );
  assertEqual(replaceRes.secretsPreservedLocalCount, 2, 'both preserved secrets reported');
});

// ---------------------------------------------------------------------------
// Scenario G: Backward Compatibility (legacy v3/v4 + ZIP round-trip)
// ---------------------------------------------------------------------------
test('Scenario G: Parses legacy v3/v4 JSON without manifest and round-trips v6 ZIP', async () => {
  const legacyV3 = {
    exportVersion: 3,
    exportedAt: '2025-05-01T12:00:00.000Z',
    appName: 'Messy Inspiration',
    scope: 'full',
    categories: ['canvas', 'preview', 'chat'],
    canvasItems: [
      {
        id: 'legacy_item',
        type: 'note',
        title: 'Legacy Note',
        content: 'Old backup content',
        tone: 'paper',
        x: 0,
        y: 0,
        width: 200,
        height: 150,
        zIndex: 1,
        createdAt: 1000,
        updatedAt: 1000,
        hasBinaryBlob: false,
      },
    ],
    creativePreview: {
      id: 'preview_legacy',
      conceptTitle: 'Old Concept',
      conceptSummary: 'Single-object preview format',
      fragments: [],
      establishedItems: [],
      undecidedItems: [],
      openQuestions: [],
      linkedCanvasItemIds: [],
      updatedAt: 1000,
    },
    chatThreads: [
      {
        id: 'legacy_thread',
        title: 'Legacy Chat',
        createdAt: 1000,
        updatedAt: 1000,
        messages: [{ id: 'lm_1', role: 'user', content: 'Hello', createdAt: 1000 }],
      },
    ],
    archiveRecords: [],
  };

  const legacyFile = new File([JSON.stringify(legacyV3)], 'legacy-v3.json', {
    type: 'application/json',
  });
  const parsedLegacy = await parseBackupImportFile(legacyFile, 'en');
  assertEqual(parsedLegacy.schemaVersion, 3, 'legacy schemaVersion preserved');
  assert(Boolean(parsedLegacy.manifest), 'manifest synthesized for legacy v3');
  assertEqual(parsedLegacy.creativePreviews?.length, 1, 'single creativePreview normalized into array');
  assertEqual(parsedLegacy.creativePreviews?.[0].id, 'preview_legacy', 'legacy preview ID preserved');

  const db = new InMemoryTransactionalDb();
  await applyBackupImportPackage(parsedLegacy, buildFullSelectionFromPkg(parsedLegacy), db);
  assertEqual(db.snapshot().canvasItems.length, 1, 'legacy canvas item restored');
  assertEqual(db.snapshot().creativePreviews.length, 1, 'legacy preview restored');
  assertEqual(db.snapshot().chatThreads.length, 1, 'legacy chat restored');

  // ZIP round-trip with binary assets
  const zipSource = new InMemoryTransactionalDb(createRichFixtureDump('ai'));
  const zipExport = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'zip',
    adapter: zipSource,
  });
  const zipFile = new File([await zipExport.blob.arrayBuffer()], zipExport.filename, {
    type: 'application/zip',
  });
  const parsedZip = await parseBackupImportFile(zipFile, 'en');
  assertEqual(parsedZip.format, 'zip', 'detected zip format');
  assertEqual(parsedZip.parseWarnings.length, 0, 'zero missing asset warnings in clean ZIP');
  assert(parsedZip.canvasItems.find((i) => i.id === 'item_public')?.blob instanceof Blob, 'ZIP canvas blob restored');
  assert(parsedZip.creativeCanvases?.[0].elements[0].blob instanceof Blob, 'ZIP creative canvas blob restored');
  assert(parsedZip.sourceReferences?.[0].imageBlob instanceof Blob, 'ZIP reference blob restored');
});

// ---------------------------------------------------------------------------
// Scenario H: Invalid / Malformed / Prototype Pollution / Atomic Rollback
// ---------------------------------------------------------------------------
test('Scenario H: Rejects invalid files, sanitizes dangerous keys, warns on unknown categories, rolls back atomically', async () => {
  // 1. Malformed JSON
  let failedMalformed = false;
  try {
    await parseBackupImportFile(new File(['{bad json'], 'broken.json', { type: 'application/json' }), 'en');
  } catch {
    failedMalformed = true;
  }
  assert(failedMalformed, 'malformed JSON rejected');

  // 2. Invalid appName
  let failedAppName = false;
  try {
    await parseBackupImportFile(
      new File([JSON.stringify({ appName: 'Other App', exportVersion: 6 })], 'wrong.json', {
        type: 'application/json',
      }),
      'en'
    );
  } catch {
    failedAppName = true;
  }
  assert(failedAppName, 'wrong appName rejected');

  // 3. Unsupported future schema version
  let failedFuture = false;
  try {
    await parseBackupImportFile(
      new File([JSON.stringify({ appName: BACKUP_APP_NAME, exportVersion: 99 })], 'future.json', {
        type: 'application/json',
      }),
      'en'
    );
  } catch (err) {
    failedFuture = /99/.test(String(err));
  }
  assert(failedFuture, 'unsupported future schema version rejected with version number');

  // 4. Non-array collection field rejected
  let failedType = false;
  try {
    await parseBackupImportFile(
      new File(
        [JSON.stringify({ appName: BACKUP_APP_NAME, exportVersion: 6, canvasItems: 'not-an-array' })],
        'badtype.json',
        { type: 'application/json' }
      ),
      'en'
    );
  } catch {
    failedType = true;
  }
  assert(failedType, 'non-array field rejected');

  // 5. Prototype pollution stripped + unknown category warning + corrupted base64 warning
  const rawWithExtras =
    '{"appName":"Messy Inspiration","exportVersion":6,"exportedAt":"2026-01-01T00:00:00.000Z","scope":"full","categories":["canvas","future_cat"],"futureField":[1],"__proto__":{"polluted":true},"canvasItems":[{"id":"bad_blob_item","type":"note","title":"T","content":"C","tone":"paper","x":0,"y":0,"width":100,"height":100,"zIndex":1,"createdAt":1,"updatedAt":1,"hasBinaryBlob":true,"blobAssetKey":"bad_key"}],"chatThreads":[],"archiveRecords":[],"blobs":{"bad_key":{"mimeType":"image/png","base64":"!!!NOT_BASE64!!!"}}}';
  const parsedWarn = await parseBackupImportFile(
    new File([rawWithExtras], 'extras.json', { type: 'application/json' }),
    'en'
  );
  assertEqual(({} as { polluted?: boolean }).polluted, undefined, 'Object.prototype not polluted');
  assert(parsedWarn.unsupportedCategories.includes('futureField'), 'unknown top-level key flagged');
  assert(parsedWarn.unsupportedCategories.includes('future_cat'), 'unknown category entry flagged');
  assert(parsedWarn.parseWarnings.some((w) => /base64/i.test(w)), 'corrupted base64 recorded as warning');

  // 6. Mid-transaction write failure triggers COMPLETE atomic rollback
  const source = new InMemoryTransactionalDb(createRichFixtureDump('ai'));
  const exp = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'json',
    adapter: source,
  });
  const pkg = await parseBackupImportFile(await makeJsonFile(exp.blob, exp.filename), 'en');

  const target = new InMemoryTransactionalDb();
  target.setMeta('workspace_mode', 'anti_ai');
  target.failOnWriteIndex = 3; // Fail partway through the multi-store batch
  const beforeSnapshot = JSON.stringify(target.snapshot());

  let threw = false;
  try {
    await applyBackupImportPackage(pkg, buildFullSelectionFromPkg(pkg, 'merge'), target);
  } catch (err) {
    threw = /Simulated mid-transaction/.test(String(err));
  }
  assert(threw, 'mid-batch failure surfaced error');
  assertEqual(
    JSON.stringify(target.snapshot()),
    beforeSnapshot,
    'database state rolled back 100% identically after mid-write failure'
  );
});

// ---------------------------------------------------------------------------
// Scenario I: Repeated Backup & Restore (no loss, duplication, or drift)
// ---------------------------------------------------------------------------
test('Scenario I: Repeated export -> restore -> switch mode -> re-export produces zero drift', async () => {
  setRuntimeWorkspaceMode('anti_ai');
  const db1 = new InMemoryTransactionalDb(createRichFixtureDump('anti_ai'));
  const exp1 = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'json',
    adapter: db1,
  });
  const pkg1 = await parseBackupImportFile(await makeJsonFile(exp1.blob, exp1.filename), 'en');

  setRuntimeWorkspaceMode('ai');
  const db2 = new InMemoryTransactionalDb();
  db2.setMeta('workspace_mode', 'ai');
  await applyBackupImportPackage(pkg1, buildFullSelectionFromPkg(pkg1, 'merge'), db2);

  // Restore the SAME backup a second time into db2 to ensure zero duplication
  await applyBackupImportPackage(pkg1, buildFullSelectionFromPkg(pkg1, 'merge'), db2);

  const exp2 = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'json',
    adapter: db2,
  });

  assertDeepEqual(exp2.manifest!.counts, exp1.manifest!.counts, 'all manifest counts identical after repeated round-trip');
  assertDeepEqual(
    db2.snapshot().archiveRecords[0].buddyAccess,
    db1.snapshot().archiveRecords[0].buddyAccess,
    'archive permissions unchanged after repeated round-trip'
  );
  assertDeepEqual(
    db2.snapshot().canvasItems.map((i) => ({ id: i.id, buddyAccess: i.buddyAccess })),
    db1.snapshot().canvasItems.map((i) => ({ id: i.id, buddyAccess: i.buddyAccess })),
    'canvas items and permissions unchanged without duplication'
  );
  assertEqual(db2.getMeta<WorkspaceMode>('workspace_mode'), 'ai', 'active workspace mode stayed ai throughout');
});

// ---------------------------------------------------------------------------
// Execute queue
// ---------------------------------------------------------------------------
(async () => {
  for (const item of queue) {
    try {
      await item.fn();
      console.log(`  PASS  ${item.name}`);
      passed += 1;
    } catch (err) {
      console.error(`  FAIL  ${item.name}`);
      console.error(`        ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
      failed += 1;
    }
  }
  console.log(`\nMode-Independent Backup & Restore Tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})();
