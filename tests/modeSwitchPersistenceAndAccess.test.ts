import fs from 'node:fs';
import path from 'node:path';
import {
  fetchEndpointModels,
  testAiConnectionEndpoint,
} from '../src/services/aiConnectionManager';
import {
  listEligibleBeautifyProfiles,
  runAiAssistedBeautification,
} from '../src/services/aiBeautifierService';
import {
  checkBuddyConnectionAvailability,
  generateBuddyResponse,
  getAuthorisedArchiveContextForBuddy,
} from '../src/services/aiBuddyService';
import {
  collectSelectableSummarySources,
  generateGroundedAiSummary,
} from '../src/services/aiSummaryService';
import {
  DEFAULT_BUDDY_ID,
  getAuthorisedWorkspaceCounts,
  isAnnotationAuthorisedForBuddy,
  isArchiveMessageAuthorisedForBuddy,
  isCanvasItemAuthorisedForBuddy,
  isChatThreadAuthorisedForBuddy,
  isCreativeCanvasAuthorisedForBuddy,
  retrieveAuthorisedBuddyContext,
} from '../src/services/buddyContextService';
import {
  AiModeBlockedError,
  readCachedWorkspaceMode,
  resolveInitialWorkspaceMode,
  setRuntimeWorkspaceMode,
  WORKSPACE_MODE_STORAGE_KEY,
  writeCachedWorkspaceMode,
} from '../src/services/workspaceMode';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeCanvasDoc,
  CreativePreviewData,
  MessageAnnotation,
  MessySpaceDoc,
} from '../src/types/models';

// ---------------------------------------------------------------------------
// Minimal in-memory localStorage shim for Node test runtime
// ---------------------------------------------------------------------------
const memoryStore = new Map<string, string>();
const localStorageShim = {
  getItem: (key: string) => memoryStore.get(key) ?? null,
  setItem: (key: string, val: string) => {
    memoryStore.set(key, String(val));
  },
  removeItem: (key: string) => {
    memoryStore.delete(key);
  },
  clear: () => {
    memoryStore.clear();
  },
  key: (index: number) => Array.from(memoryStore.keys())[index] ?? null,
  get length() {
    return memoryStore.size;
  },
};
Object.defineProperty(globalThis, 'localStorage', {
  value: localStorageShim,
  configurable: true,
  writable: true,
});

// Track fetch invocations to prove zero outbound requests occur in Anti-AI Mode
let fetchCallCount = 0;
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
  fetchCallCount += 1;
  void args;
  throw new Error('Unexpected real fetch invocation during unit test');
}) as typeof fetch;

let passed = 0;
let failed = 0;
const asyncQueue: Array<{ name: string; fn: () => Promise<void> }> = [];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message}\n  Expected: ${JSON.stringify(expected)}\n  Actual:   ${JSON.stringify(actual)}`
    );
  }
}

function deepSnapshot<T>(value: T): string {
  return JSON.stringify(value);
}

function test(name: string, fn: () => void): void {
  try {
    fetchCallCount = 0;
    memoryStore.clear();
    setRuntimeWorkspaceMode('ai');
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}`);
    console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  }
}

function testAsync(name: string, fn: () => Promise<void>): void {
  asyncQueue.push({ name, fn });
}

// ---------------------------------------------------------------------------
// Realistic multi-workspace fixture spanning every audited domain
// ---------------------------------------------------------------------------
function buildWorkspaceFixture() {
  const messySpaces: MessySpaceDoc[] = [
    {
      id: 'space_harbor',
      title: 'Mist Harbor Notes',
      createdAt: 1000,
      updatedAt: 2000,
      origin: 'user',
    },
  ];

  const canvasItems: CanvasItem[] = [
    {
      id: 'item_auth',
      spaceId: 'space_harbor',
      origin: 'user',
      type: 'note',
      title: 'Bell Tower Rule',
      content: 'The harbor bell rings three times during thick fog.',
      tone: 'paper',
      x: 10,
      y: 20,
      width: 240,
      height: 160,
      zIndex: 1,
      contentStatus: 'current',
      buddyAccess: {
        allowAllBuddies: false,
        buddyPermissions: { [DEFAULT_BUDDY_ID]: true, buddy_other: false },
      },
      createdAt: 1000,
      updatedAt: 2500,
    },
    {
      id: 'item_private',
      spaceId: 'space_harbor',
      origin: 'user',
      type: 'long_note',
      title: 'Private Ending Outline',
      content: 'Secret twist kept strictly offline and unauthorized for AI.',
      tone: 'paper',
      x: 280,
      y: 20,
      width: 240,
      height: 160,
      zIndex: 2,
      contentStatus: 'needs_review',
      buddyAccess: {
        allowAllBuddies: false,
        buddyPermissions: {},
      },
      createdAt: 1100,
      updatedAt: 2600,
    },
  ];

  const creativeCanvases: CreativeCanvasDoc[] = [
    {
      id: 'cc_auth',
      origin: 'user',
      title: 'Harbor Wharf Map',
      background: 'grid',
      viewport: { x: 0, y: 0, zoom: 1 },
      elements: [
        {
          id: 'el_1',
          kind: 'text_box',
          title: 'North Pier',
          text: 'Lantern makers gather on North Pier before dawn.',
          x: 40,
          y: 40,
          width: 200,
          height: 90,
          rotation: 0,
          zIndex: 1,
        },
      ],
      strokes: [],
      connections: [],
      contentStatus: 'current',
      buddyAccess: { allowAllBuddies: true },
      createdAt: 1200,
      updatedAt: 2700,
    },
    {
      id: 'cc_unauth',
      origin: 'user',
      title: 'Unshared Draft Board',
      background: 'plain_white',
      viewport: { x: 0, y: 0, zoom: 1 },
      elements: [
        {
          id: 'el_2',
          kind: 'text_box',
          title: 'Draft Only',
          text: 'Should never be read by any Buddy.',
          x: 10,
          y: 10,
          width: 150,
          height: 60,
          rotation: 0,
          zIndex: 1,
        },
      ],
      strokes: [],
      connections: [],
      buddyAccess: { allowAllBuddies: false },
      createdAt: 1300,
      updatedAt: 2800,
    },
  ];

  const creativePreview: CreativePreviewData = {
    id: 'preview_main',
    conceptTitle: 'Mist Harbor Chronicles',
    conceptSummary: 'Quiet harbor town where unfinished pasts cross paths.',
    fragments: [],
    establishedItems: [],
    undecidedItems: [],
    openQuestions: [],
    linkedCanvasItemIds: [],
    updatedAt: 3000,
    origin: 'user',
  };

  const chatThreads: ChatThread[] = [
    {
      id: 'thread_1',
      origin: 'user',
      title: 'Lantern Symbolism',
      folderId: 'cf_1',
      tagIds: ['ct_1'],
      isStarred: true,
      isArchived: false,
      messages: [
        {
          id: 'tm_u1',
          origin: 'user',
          role: 'user',
          content: 'Why do lantern makers avoid brass lamps?',
          createdAt: 1500,
        },
        {
          id: 'tm_a1',
          origin: 'user',
          role: 'assistant',
          content: 'Salt air corrodes brass quickly, so glass and iron last longer.',
          responseMode: 'connected',
          modelLabel: 'phi4-mini:latest',
          createdAt: 1550,
        },
      ],
      buddyAccess: { allowAllBuddies: true },
      createdAt: 1500,
      updatedAt: 1550,
    },
    {
      id: 'thread_private',
      origin: 'user',
      title: 'Unshared Buddy Thread',
      messages: [
        {
          id: 'tm_p1',
          origin: 'user',
          role: 'user',
          content: 'Do not share this brainstorm with summaries or other threads.',
          createdAt: 1600,
        },
      ],
      buddyAccess: { allowAllBuddies: false },
      createdAt: 1600,
      updatedAt: 1600,
    },
  ];

  const archiveRecords: ArchiveRecord[] = [
    {
      id: 'arch_imported',
      schemaVersion: 2,
      origin: 'imported',
      title: 'Harbor Architecture Research',
      sourcePlatform: 'chatgpt',
      originalFormat: 'json',
      isStarred: true,
      folderId: 'af_1',
      tagIds: ['at_1'],
      sourceProject: {
        sourceProjectId: 'proj_harbor',
        sourceProjectName: 'Mist Harbor',
        platform: 'chatgpt',
        detectedFrom: 'gizmo_id',
      },
      providerMeta: {
        category: 'commercial_api',
        providerName: 'ChatGPT',
        modelLabel: 'Export',
      },
      readPermissions: {},
      userNotes: 'Cross-check tide tables later.',
      raw_json: { id: 'orig_conv_1', gizmo_id: 'proj_harbor' },
      rawMessages: [
        {
          id: 'am_allowed',
          role: 'user',
          speakerName: 'Creator',
          content: 'How were stone breakwaters built in misty harbors?',
          timestamp: 1700,
        },
        {
          id: 'am_blocked',
          role: 'assistant',
          speakerName: 'ChatGPT',
          content: 'Restricted paragraph not granted to Buddy.',
          timestamp: 1750,
        },
      ],
      buddyAccess: {
        allowWholeConversation: false,
        messagePermissions: { am_allowed: true, am_blocked: false },
      },
      createdAt: 1700,
      updatedAt: 1800,
    },
  ];

  const messageAnnotations: MessageAnnotation[] = [
    {
      id: 'ann_inherit',
      targetKind: 'archive_message',
      containerId: 'arch_imported',
      messageId: 'am_allowed',
      category: 'additional_context',
      content: 'Breakwaters in this setting use basalt blocks.',
      contentStatus: 'current',
      visibilityMode: 'inherit',
      createdAt: 1900,
      updatedAt: 1900,
    },
    {
      id: 'ann_private',
      targetKind: 'archive_message',
      containerId: 'arch_imported',
      messageId: 'am_allowed',
      category: 'personal_note',
      content: 'PERSONAL DIARY NOTE — NEVER EXPOSE TO AI',
      visibilityMode: 'private',
      createdAt: 1910,
      updatedAt: 1910,
    },
    {
      id: 'ann_custom_other_buddy',
      targetKind: 'archive_message',
      containerId: 'arch_imported',
      messageId: 'am_allowed',
      category: 'important',
      content: 'ONLY FOR buddy_other — HIDDEN FROM DEFAULT BUDDY',
      visibilityMode: 'custom',
      buddyAccess: {
        allowAllBuddies: false,
        buddyPermissions: { buddy_other: true, [DEFAULT_BUDDY_ID]: false },
      },
      createdAt: 1920,
      updatedAt: 1920,
    },
    {
      id: 'ann_inherit_blocked_parent',
      targetKind: 'archive_message',
      containerId: 'arch_imported',
      messageId: 'am_blocked',
      category: 'important',
      content: 'HIDDEN BECAUSE PARENT MESSAGE IS UNAUTHORIZED',
      visibilityMode: 'inherit',
      createdAt: 1930,
      updatedAt: 1930,
    },
  ];

  const profiles: AiConnectionProfile[] = [
    {
      id: 'conn_local_1',
      origin: 'user',
      displayName: 'Local Ollama',
      category: 'local_model',
      endpointUrl: 'http://localhost:11434/v1',
      modelIdentifier: 'phi4-mini:latest',
      hasApiKeyConfigured: false,
      status: 'configured',
      notes: 'Local server',
      createdAt: 1000,
    },
  ];

  const routing: AiFeatureRouting[] = [
    {
      slot: 'buddy_chat',
      label: 'Buddy Chat',
      description: '',
      assignedProfileId: 'conn_local_1',
    },
    {
      slot: 'archive_context_reading',
      label: 'Archive Reading',
      description: '',
      assignedProfileId: 'conn_local_1',
    },
    {
      slot: 'creative_summary',
      label: 'Creative Summary',
      description: '',
      assignedProfileId: 'conn_local_1',
    },
  ];

  return {
    messySpaces,
    canvasItems,
    creativeCanvases,
    creativePreview,
    chatThreads,
    archiveRecords,
    messageAnnotations,
    profiles,
    routing,
  };
}

// ---------------------------------------------------------------------------
// Scenario A: AI Mode -> Anti-AI Mode
// ---------------------------------------------------------------------------
testAsync('Scenario A: AI Mode -> Anti-AI Mode preserves all data & blocks every AI retrieval/execution path', async () => {
  fetchCallCount = 0;
  setRuntimeWorkspaceMode('ai');
  const fx = buildWorkspaceFixture();
  const snapshotBefore = deepSnapshot(fx);

  // Confirm authorized access works in AI Mode
  const aiCtx = retrieveAuthorisedBuddyContext({
    buddyId: DEFAULT_BUDDY_ID,
    query: 'harbor bell breakwater lantern',
    messySpaces: fx.messySpaces,
    canvasItems: fx.canvasItems,
    creativeCanvases: fx.creativeCanvases,
    archiveRecords: fx.archiveRecords,
    chatThreads: fx.chatThreads,
    messageAnnotations: fx.messageAnnotations,
  });
  assertEqual(aiCtx.blockedByAntiAiMode, false, 'AI Mode should allow authorized context retrieval');
  assert(aiCtx.units.length >= 3, 'AI Mode should retrieve authorized Space, Canvas, Archive, and Thread items');
  assertEqual(
    listEligibleBeautifyProfiles(fx.profiles, fx.routing).length,
    1,
    'AI Mode lists configured beautify profile'
  );
  assertEqual(
    checkBuddyConnectionAvailability(fx.routing, fx.profiles, true).available,
    true,
    'AI Mode marks local Buddy connection available'
  );

  // Switch to Anti-AI Mode
  setRuntimeWorkspaceMode('anti_ai');

  // 1. All stored records and permissions remain byte-for-byte identical
  assertEqual(deepSnapshot(fx), snapshotBefore, 'No records or permissions may mutate when entering Anti-AI Mode');

  // 2. Context retrieval & permission helpers are blocked at service layer
  const blockedCtx = retrieveAuthorisedBuddyContext({
    buddyId: DEFAULT_BUDDY_ID,
    query: 'harbor bell breakwater lantern',
    messySpaces: fx.messySpaces,
    canvasItems: fx.canvasItems,
    creativeCanvases: fx.creativeCanvases,
    archiveRecords: fx.archiveRecords,
    chatThreads: fx.chatThreads,
    messageAnnotations: fx.messageAnnotations,
  });
  assertEqual(blockedCtx.blockedByAntiAiMode, true, 'retrieveAuthorisedBuddyContext must flag blockedByAntiAiMode');
  assertEqual(blockedCtx.units.length, 0, 'retrieveAuthorisedBuddyContext must return zero units');
  assertEqual(blockedCtx.systemContextBlock, '', 'systemContextBlock must be empty in Anti-AI Mode');
  assertEqual(
    getAuthorisedArchiveContextForBuddy(fx.archiveRecords, 'en', DEFAULT_BUDDY_ID).length,
    0,
    'getAuthorisedArchiveContextForBuddy must return empty in Anti-AI Mode'
  );
  assertEqual(
    collectSelectableSummarySources(fx.canvasItems, fx.chatThreads, fx.archiveRecords, 'en', {
      creativeCanvases: fx.creativeCanvases,
      messageAnnotations: fx.messageAnnotations,
    }).length,
    0,
    'collectSelectableSummarySources must return empty in Anti-AI Mode'
  );
  assertEqual(
    getAuthorisedWorkspaceCounts({
      buddyId: DEFAULT_BUDDY_ID,
      canvasItems: fx.canvasItems,
      creativeCanvases: fx.creativeCanvases,
      archiveRecords: fx.archiveRecords,
      chatThreads: fx.chatThreads,
      messageAnnotations: fx.messageAnnotations,
    }).totalAuthorisedUnits,
    0,
    'getAuthorisedWorkspaceCounts must report 0 in Anti-AI Mode'
  );
  assertEqual(
    listEligibleBeautifyProfiles(fx.profiles, fx.routing).length,
    0,
    'listEligibleBeautifyProfiles must return empty in Anti-AI Mode'
  );
  assertEqual(
    checkBuddyConnectionAvailability(fx.routing, fx.profiles, true).available,
    false,
    'checkBuddyConnectionAvailability must return available=false in Anti-AI Mode'
  );

  // 3. Every AI execution entry point is physically blocked with zero fetch calls
  let buddyBlocked = false;
  try {
    await generateBuddyResponse({
      userText: 'Read my notes',
      attachments: [],
      history: [],
      archiveRecords: fx.archiveRecords,
      canvasItems: fx.canvasItems,
      routing: fx.routing,
      profiles: fx.profiles,
      language: 'en',
    });
  } catch (err) {
    buddyBlocked = err instanceof AiModeBlockedError;
  }
  assert(buddyBlocked, 'generateBuddyResponse must throw AiModeBlockedError in Anti-AI Mode');

  let summaryBlocked = false;
  try {
    await generateGroundedAiSummary({
      selectedSources: [
        {
          sourceId: 'canvas_item_auth',
          originalItemId: 'item_auth',
          kind: 'canvas_note',
          title: 'Bell Tower Rule',
          subtitle: 'Note',
          excerptText: 'The harbor bell rings three times.',
          charCount: 34,
          isAuthorised: true,
        },
      ],
      connection: fx.profiles[0],
      existingSummaries: [],
      language: 'en',
    });
  } catch (err) {
    summaryBlocked = err instanceof AiModeBlockedError;
  }
  assert(summaryBlocked, 'generateGroundedAiSummary must throw AiModeBlockedError in Anti-AI Mode');

  const beautifyRes = await runAiAssistedBeautification({
    record: fx.archiveRecords[0],
    profile: fx.profiles[0],
    language: 'en',
  });
  assertEqual(beautifyRes.ok, false, 'runAiAssistedBeautification must fail in Anti-AI Mode');
  assertEqual(beautifyRes.errorKind, 'anti_ai_blocked', 'Beautifier errorKind must be anti_ai_blocked');

  let fetchModelsBlocked = false;
  try {
    await fetchEndpointModels(fx.profiles[0], 'en');
  } catch (err) {
    fetchModelsBlocked = err instanceof AiModeBlockedError;
  }
  assert(fetchModelsBlocked, 'fetchEndpointModels must throw AiModeBlockedError in Anti-AI Mode');

  let testConnBlocked = false;
  try {
    await testAiConnectionEndpoint(fx.profiles[0], 'en');
  } catch (err) {
    testConnBlocked = err instanceof AiModeBlockedError;
  }
  assert(testConnBlocked, 'testAiConnectionEndpoint must throw AiModeBlockedError in Anti-AI Mode');

  assertEqual(fetchCallCount, 0, 'Zero outbound fetch calls may occur in Anti-AI Mode');
});

// ---------------------------------------------------------------------------
// Scenario B: Anti-AI Mode -> AI Mode
// ---------------------------------------------------------------------------
test('Scenario B: Anti-AI Mode -> AI Mode restores only explicitly authorized access without widening permissions', () => {
  const fx = buildWorkspaceFixture();
  const snapshotBefore = deepSnapshot(fx);

  setRuntimeWorkspaceMode('anti_ai');
  setRuntimeWorkspaceMode('ai');

  assertEqual(deepSnapshot(fx), snapshotBefore, 'Returning to AI Mode must not alter any data or permissions');

  const ctx = retrieveAuthorisedBuddyContext({
    buddyId: DEFAULT_BUDDY_ID,
    query: 'harbor bell breakwater lantern secret diary',
    messySpaces: fx.messySpaces,
    canvasItems: fx.canvasItems,
    creativeCanvases: fx.creativeCanvases,
    archiveRecords: fx.archiveRecords,
    chatThreads: fx.chatThreads,
    messageAnnotations: fx.messageAnnotations,
  });

  // Authorized content is restored
  assert(ctx.systemContextBlock.includes('harbor bell rings three times'), 'Authorized Space item restored');
  assert(ctx.systemContextBlock.includes('Lantern makers gather'), 'Authorized Creative Canvas restored');
  assert(ctx.systemContextBlock.includes('stone breakwaters'), 'Authorized Archive message restored');
  assert(ctx.systemContextBlock.includes('basalt blocks'), 'Inherit annotation on authorized message restored');
  assert(ctx.systemContextBlock.includes('Salt air corrodes brass'), 'Authorized Buddy thread restored');

  // Unauthorized content and private/custom annotations stay strictly excluded
  assert(!ctx.systemContextBlock.includes('Secret twist'), 'Unauthorized Space item stays hidden');
  assert(!ctx.systemContextBlock.includes('Should never be read'), 'Unauthorized Creative Canvas stays hidden');
  assert(!ctx.systemContextBlock.includes('Restricted paragraph'), 'Unauthorized Archive message stays hidden');
  assert(!ctx.systemContextBlock.includes('PERSONAL DIARY NOTE'), 'Private annotation stays hidden');
  assert(!ctx.systemContextBlock.includes('ONLY FOR buddy_other'), 'Other-buddy custom annotation stays hidden');
  assert(!ctx.systemContextBlock.includes('PARENT MESSAGE IS UNAUTHORIZED'), 'Annotation on unauthorized message stays hidden');
  assert(!ctx.systemContextBlock.includes('Do not share this brainstorm'), 'Unauthorized Buddy thread stays hidden');
  assertEqual(fetchCallCount, 0, 'Switching to AI Mode triggers zero automatic AI requests');
});

// ---------------------------------------------------------------------------
// Scenario C: Repeated mode switching
// ---------------------------------------------------------------------------
test('Scenario C: Repeated switching (10 cycles) causes zero loss, duplication, or permission drift', () => {
  const fx = buildWorkspaceFixture();
  const initialSnapshot = deepSnapshot(fx);
  const initialCounts = getAuthorisedWorkspaceCounts({
    buddyId: DEFAULT_BUDDY_ID,
    canvasItems: fx.canvasItems,
    creativeCanvases: fx.creativeCanvases,
    archiveRecords: fx.archiveRecords,
    chatThreads: fx.chatThreads,
    messageAnnotations: fx.messageAnnotations,
  });

  for (let i = 0; i < 10; i++) {
    setRuntimeWorkspaceMode('anti_ai');
    const antiCounts = getAuthorisedWorkspaceCounts({
      buddyId: DEFAULT_BUDDY_ID,
      canvasItems: fx.canvasItems,
      creativeCanvases: fx.creativeCanvases,
      archiveRecords: fx.archiveRecords,
      chatThreads: fx.chatThreads,
      messageAnnotations: fx.messageAnnotations,
    });
    assertEqual(antiCounts.totalAuthorisedUnits, 0, `Cycle ${i + 1}: Anti-AI counts must be 0`);

    setRuntimeWorkspaceMode('ai');
    const aiCounts = getAuthorisedWorkspaceCounts({
      buddyId: DEFAULT_BUDDY_ID,
      canvasItems: fx.canvasItems,
      creativeCanvases: fx.creativeCanvases,
      archiveRecords: fx.archiveRecords,
      chatThreads: fx.chatThreads,
      messageAnnotations: fx.messageAnnotations,
    });
    assertEqual(
      deepSnapshot(aiCounts),
      deepSnapshot(initialCounts),
      `Cycle ${i + 1}: AI counts must match initial counts identically`
    );
  }

  assertEqual(deepSnapshot(fx), initialSnapshot, 'All data, IDs, metadata, and permissions remain identical after 10 cycles');
  assertEqual(fetchCallCount, 0, 'Zero automatic AI requests across 10 mode-switch cycles');
});

// ---------------------------------------------------------------------------
// Scenario D: Refresh & restart mode persistence resolution
// ---------------------------------------------------------------------------
test('Scenario D: Workspace mode persistence resolution respects DB > localStorage > env default > anti_ai', () => {
  // Fresh user with no saved mode defaults to anti_ai
  memoryStore.clear();
  const fresh = resolveInitialWorkspaceMode({ envOverride: {} });
  assertEqual(fresh.mode, 'anti_ai', 'Fresh default must be anti_ai');
  assertEqual(fresh.hasExplicitUserPreference, false, 'Fresh default is not an explicit user preference');

  // Cached localStorage mode persists across restart
  writeCachedWorkspaceMode('ai');
  assertEqual(readCachedWorkspaceMode(), 'ai', 'localStorage stores ai mode');
  const fromCache = resolveInitialWorkspaceMode({ envOverride: { VITE_DEFAULT_WORKSPACE_MODE: 'anti_ai' } });
  assertEqual(fromCache.mode, 'ai', 'localStorage cache overrides deployment default');
  assertEqual(fromCache.hasExplicitUserPreference, true, 'Cache counts as explicit preference');

  // DB appMeta['workspace_mode'] overrides localStorage cache
  const fromDb = resolveInitialWorkspaceMode({
    dbSavedMode: 'anti_ai',
    cachedSavedMode: 'ai',
    envOverride: { VITE_DEFAULT_WORKSPACE_MODE: 'ai' },
  });
  assertEqual(fromDb.mode, 'anti_ai', 'IndexedDB appMeta overrides localStorage cache and env default');
  assertEqual(fromDb.hasExplicitUserPreference, true, 'DB value counts as explicit preference');

  // Single mode-independent storage key
  assertEqual(
    memoryStore.get(WORKSPACE_MODE_STORAGE_KEY),
    'ai',
    'Mode stored in single canonical workspace key'
  );
});

// ---------------------------------------------------------------------------
// Scenario E: Unauthorized access blocked in BOTH modes at service layer
// ---------------------------------------------------------------------------
test('Scenario E: Unauthorized resources and annotations are blocked in BOTH Anti-AI Mode and AI Mode', () => {
  const fx = buildWorkspaceFixture();
  const unauthItem = fx.canvasItems[1];
  const unauthCanvas = fx.creativeCanvases[1];
  const unauthThread = fx.chatThreads[1];
  const archive = fx.archiveRecords[0];
  const privateAnn = fx.messageAnnotations[1];
  const otherBuddyAnn = fx.messageAnnotations[2];

  for (const mode of ['anti_ai', 'ai'] as const) {
    setRuntimeWorkspaceMode(mode);
    assertEqual(isCanvasItemAuthorisedForBuddy(unauthItem, DEFAULT_BUDDY_ID), false, `${mode}: unauthorized Space item blocked`);
    assertEqual(isCreativeCanvasAuthorisedForBuddy(unauthCanvas, DEFAULT_BUDDY_ID), false, `${mode}: unauthorized Creative Canvas blocked`);
    assertEqual(isChatThreadAuthorisedForBuddy(unauthThread, DEFAULT_BUDDY_ID), false, `${mode}: unauthorized Chat Thread blocked`);
    assertEqual(isArchiveMessageAuthorisedForBuddy(archive, 'am_blocked', DEFAULT_BUDDY_ID), false, `${mode}: unauthorized Archive message blocked`);
    assertEqual(isAnnotationAuthorisedForBuddy(privateAnn, true, DEFAULT_BUDDY_ID), false, `${mode}: private annotation blocked even on authorized parent`);
    assertEqual(isAnnotationAuthorisedForBuddy(otherBuddyAnn, true, DEFAULT_BUDDY_ID), false, `${mode}: custom other-buddy annotation blocked`);
  }
});

// ---------------------------------------------------------------------------
// Scenario F: Existing data compatibility & non-destructive architecture
// ---------------------------------------------------------------------------
test('Scenario F: Single shared IndexedDB, non-destructive migrations, abort handling, and localized mode note', () => {
  const dbSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/db.ts'), 'utf8');
  assert(
    dbSrc.includes("export const DB_NAME = 'messy-inspiration-db';") &&
      dbSrc.includes('const DB_VERSION = 7;'),
    'Single shared DB_NAME and incremental DB_VERSION = 7'
  );
  // Every createObjectStore in onupgradeneeded must be guarded non-destructively
  const upgradeMatch = dbSrc.match(/request\.onupgradeneeded\s*=\s*\(\)\s*=>\s*\{([\s\S]*?)\n\s*\};/);
  assert(Boolean(upgradeMatch), 'onupgradeneeded handler exists');
  const upgradeBody = upgradeMatch![1];
  assert(
    !upgradeBody.includes('deleteObjectStore') && !upgradeBody.includes('.clear('),
    'onupgradeneeded must never delete or clear object stores'
  );
  assert(
    dbSrc.includes('record.raw_json ?? legacyRawJson') &&
      dbSrc.includes('const existingBuddyAccess = record.buddyAccess ??'),
    'normalizeArchiveRecord preserves legacy rawJson and infers buddyAccess only when absent'
  );
  assert(
    dbSrc.includes('if (!seededMeta?.value && !hasAnyExistingData)'),
    'seedInitialDemoDataIfEmpty never overwrites existing user data'
  );

  // App.tsx mode switch sets runtime guard synchronously, aborts in-flight Buddy calls, and never clears DB
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  const switchMatch = appSrc.match(/const handleChangeWorkspaceMode = useCallback\(([\s\S]*?)\n\s*\}, \[cancelAllBuddyRequests\]\);/);
  assert(Boolean(switchMatch), 'handleChangeWorkspaceMode exists in App.tsx');
  const switchBody = switchMatch![1];
  const cancelAllMatch = appSrc.match(/const cancelAllBuddyRequests = useCallback\(([\s\S]*?)\n\s*\}, \[\]\);/);
  assert(Boolean(cancelAllMatch), 'cancelAllBuddyRequests helper exists in App.tsx');
  const cancelAllBody = cancelAllMatch![1];
  assert(
    switchBody.indexOf('setRuntimeWorkspaceMode(nextMode);') !== -1 &&
      switchBody.indexOf('setRuntimeWorkspaceMode(nextMode);') < switchBody.indexOf('setWorkspaceMode(nextMode);'),
    'setRuntimeWorkspaceMode runs synchronously before setWorkspaceMode'
  );
  assert(
    switchBody.includes('cancelAllBuddyRequests()') &&
      cancelAllBody.includes('buddyAbortControllersRef.current') &&
      cancelAllBody.includes('ctrl.abort()'),
    'Switching to Anti-AI Mode aborts in-flight AI Buddy requests'
  );
  assert(
    !switchBody.includes('clearAllUserDataExplicit') && !switchBody.includes('resetToDemoDataExplicit') && !switchBody.includes('clearStore'),
    'Mode switching never clears or resets database'
  );
  assert(
    appSrc.includes('[workspaceMode, aiFeatureRouting, aiConnections, isOnline]') &&
      appSrc.includes('workspaceMode,\n      archiveRecords,'),
    'Derived connection status and permission summary memos depend on workspaceMode'
  );

  // All 5 locales explicitly communicate that switching modes changes AI access, not saved content
  const localeFiles = ['en.ts', 'zhTW.ts', 'zhCN.ts', 'ja.ts', 'ko.ts'];
  for (const file of localeFiles) {
    const content = fs.readFileSync(path.resolve(process.cwd(), 'src/i18n', file), 'utf8');
    const expMatch = content.match(/experience:\s*\{[\s\S]{0,400}desc:\s*'([^']+)'/);
    assert(Boolean(expMatch && expMatch[1].length > 20), `${file} includes experience.desc explanation`);
  }
});

// ---------------------------------------------------------------------------
// Pre-aborted signal propagation test
// ---------------------------------------------------------------------------
testAsync('Abort propagation: pre-aborted AbortSignal cancels Buddy fetch without returning fake reply', async () => {
  fetchCallCount = 0;
  setRuntimeWorkspaceMode('ai');
  const fx = buildWorkspaceFixture();
  const controller = new AbortController();
  controller.abort();

  let aborted = false;
  try {
    await generateBuddyResponse({
      userText: 'Hello after mode switch',
      attachments: [],
      history: [],
      archiveRecords: fx.archiveRecords,
      routing: fx.routing,
      profiles: fx.profiles,
      language: 'en',
      signal: controller.signal,
    });
  } catch {
    aborted = true;
  }
  assert(aborted, 'Pre-aborted Buddy request must reject cleanly instead of returning a reply');
});

async function runAll() {
  for (const item of asyncQueue) {
    try {
      fetchCallCount = 0;
      memoryStore.clear();
      setRuntimeWorkspaceMode('ai');
      await item.fn();
      passed++;
      console.log(`PASS: ${item.name}`);
    } catch (err) {
      failed++;
      console.error(`FAIL: ${item.name}`);
      console.error(err instanceof Error ? err.stack ?? err.message : String(err));
    }
  }

  globalThis.fetch = originalFetch;
  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

void runAll();
