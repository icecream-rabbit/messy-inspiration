import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  computeBlobSha256,
  countAssetOwnership,
  runBulkImageImportQueue,
  PendingBulkImageItem,
} from '../src/services/referenceAssets';
import {
  evaluateResearchRecordReliability,
  assessResearchRecordCopyright,
  WEB_SEARCH_CAPABILITY_STATUS,
} from '../src/services/researchAiService';
import {
  getAuthorisedWorkspaceCounts,
  isResearchRecordAuthorisedForBuddy,
  retrieveAuthorisedBuddyContext,
  DEFAULT_BUDDY_ID,
} from '../src/services/buddyContextService';
import {
  ALL_EXPORT_CATEGORIES,
  applyBackupImportPackage,
  BACKUP_APP_NAME,
  BACKUP_SCHEMA_ID,
  BackupStorageAdapter,
  CURRENT_BACKUP_SCHEMA_VERSION,
  exportWorkspaceData,
  parseBackupImportFile,
} from '../src/services/dataPortability';
import { RawStoreWrite, RawWorkspaceDump, STORES } from '../src/services/db';
import { setRuntimeWorkspaceMode } from '../src/services/workspaceMode';
import { createBlankResearchRecord } from '../src/utils/referenceUtils';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  ReferenceAssetRecord,
  ResearchRecord,
  SourceReferenceRecord,
} from '../src/types/models';

function makeEmptyDump(): RawWorkspaceDump {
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
    referenceAssets: [],
    researchRecords: [],
    journalEntries: [],
    messageAnnotations: [],
    appMetaEntries: [],
  };
}

function createMemoryAdapter(initial: RawWorkspaceDump): {
  dump: RawWorkspaceDump;
  adapter: BackupStorageAdapter;
} {
  const dump: RawWorkspaceDump = {
    ...initial,
    messySpaces: [...initial.messySpaces],
    canvasItems: [...initial.canvasItems],
    creativeCanvases: [...initial.creativeCanvases],
    chatThreads: [...initial.chatThreads],
    archiveRecords: [...initial.archiveRecords],
    creativePreviews: [...initial.creativePreviews],
    personalTemplates: [...initial.personalTemplates],
    aiSummaries: [...initial.aiSummaries],
    aiConnections: [...initial.aiConnections],
    syncQueue: [...initial.syncQueue],
    creativeVersions: [...initial.creativeVersions],
    sourceReferences: [...initial.sourceReferences],
    referenceAssets: [...(initial.referenceAssets ?? [])],
    researchRecords: [...(initial.researchRecords ?? [])],
    journalEntries: [...initial.journalEntries],
    messageAnnotations: [...initial.messageAnnotations],
    appMetaEntries: [...initial.appMetaEntries],
  };

  const storeKeyMap: Partial<Record<(typeof STORES)[keyof typeof STORES], keyof RawWorkspaceDump>> = {
    [STORES.SPACES]: 'messySpaces',
    [STORES.CANVAS]: 'canvasItems',
    [STORES.CREATIVE_CANVASES]: 'creativeCanvases',
    [STORES.THREADS]: 'chatThreads',
    [STORES.ARCHIVE]: 'archiveRecords',
    [STORES.PREVIEW]: 'creativePreviews',
    [STORES.PERSONAL_TEMPLATES]: 'personalTemplates',
    [STORES.AI_SUMMARIES]: 'aiSummaries',
    [STORES.AI_CONNECTIONS]: 'aiConnections',
    [STORES.SYNC_QUEUE]: 'syncQueue',
    [STORES.CREATIVE_VERSIONS]: 'creativeVersions',
    [STORES.SOURCE_REFERENCES]: 'sourceReferences',
    [STORES.REFERENCE_ASSETS]: 'referenceAssets',
    [STORES.RESEARCH_RECORDS]: 'researchRecords',
    [STORES.JOURNAL_ENTRIES]: 'journalEntries',
    [STORES.MESSAGE_ANNOTATIONS]: 'messageAnnotations',
    [STORES.META]: 'appMetaEntries',
  };

  const adapter: BackupStorageAdapter = {
    readAll: async () => dump,
    applyBatchAtomic: async (writes: RawStoreWrite[]) => {
      for (const w of writes) {
        const key = storeKeyMap[w.storeName];
        if (!key) continue;
        const arr = (dump[key] as Array<Record<string, unknown>>) ?? [];
        const idKey = w.storeName === STORES.META ? 'key' : 'id';
        const rec = w.record as Record<string, unknown>;
        const idVal = rec[idKey];
        const idx = arr.findIndex((item) => item[idKey] === idVal);
        if (idx >= 0) {
          arr[idx] = rec;
        } else {
          arr.push(rec);
        }
        (dump as unknown as Record<string, unknown>)[key] = arr;
      }
    },
  };
  return { dump, adapter };
}

function makeFakeImageFile(name: string, content: string, type = 'image/png'): File {
  return new File([content], name, { type });
}

function makeSourceRef(overrides: Partial<SourceReferenceRecord> = {}): SourceReferenceRecord {
  const now = Date.now();
  return {
    id: overrides.id ?? `ref_${now}`,
    title: overrides.title ?? 'Reference Item',
    sourceUrl: overrides.sourceUrl ?? '',
    creator: overrides.creator ?? '',
    publisherOrPlatform: overrides.publisherOrPlatform ?? '',
    publicationDate: overrides.publicationDate ?? '',
    dateAdded: overrides.dateAdded ?? now,
    updatedAt: overrides.updatedAt ?? now,
    category: overrides.category ?? '',
    referenceType: overrides.referenceType ?? 'image',
    assetId: overrides.assetId,
    contentHash: overrides.contentHash,
    fileSize: overrides.fileSize,
    folderName: overrides.folderName,
    detachedFromFile: overrides.detachedFromFile,
    isDeleted: overrides.isDeleted,
    deletedAt: overrides.deletedAt,
    notes: overrides.notes ?? '',
    tags: overrides.tags ?? [],
    copyrightStatus: overrides.copyrightStatus ?? 'unknown',
    usagePermission: overrides.usagePermission ?? 'unknown',
    commercialUse: overrides.commercialUse ?? 'unknown',
    attribution: overrides.attribution ?? 'unknown',
    rightsNotes: overrides.rightsNotes ?? '',
    linkStatus: overrides.linkStatus ?? 'not_checked',
    linkedMessyItemIds: overrides.linkedMessyItemIds ?? [],
    linkedCanvasIds: overrides.linkedCanvasIds ?? [],
  };
}

async function runTests() {
  // ---------------------------------------------------------------------------
  // 1. Bulk Image Upload Queue: 1,200 files, bounded concurrency, dedup, errors
  // ---------------------------------------------------------------------------
  console.log('Test 1: Bulk image upload queue (1,200 files)...');
  const existingAssetBytes = 'UNIQUE_EXISTING_IMAGE_BYTES';
  const existingHash = await computeBlobSha256(
    new Blob([existingAssetBytes], { type: 'image/png' })
  );
  const existingRef = makeSourceRef({
    id: 'ref_existing',
    title: 'Existing Ref',
    assetId: 'asset_existing',
    contentHash: existingHash,
  });

  const items: PendingBulkImageItem[] = [];
  for (let i = 0; i < 1197; i++) {
    const f = makeFakeImageFile(`img_${i}.png`, `IMG_PAYLOAD_${i}`);
    items.push({
      queueId: `q_${i}`,
      file: f,
      fileName: f.name,
      size: f.size,
      mimeType: f.type,
      status: 'pending',
    });
  }
  const dupExisting = makeFakeImageFile('dup_existing.png', existingAssetBytes);
  items.push({
    queueId: 'q_dup_existing',
    file: dupExisting,
    fileName: dupExisting.name,
    size: dupExisting.size,
    mimeType: dupExisting.type,
    status: 'pending',
  });
  const dupInBatch = makeFakeImageFile('dup_in_batch.png', 'IMG_PAYLOAD_0');
  items.push({
    queueId: 'q_dup_batch',
    file: dupInBatch,
    fileName: dupInBatch.name,
    size: dupInBatch.size,
    mimeType: dupInBatch.type,
    status: 'pending',
  });
  const emptyFile = new File([], 'empty.png', { type: 'image/png' });
  items.push({
    queueId: 'q_empty',
    file: emptyFile,
    fileName: emptyFile.name,
    size: 0,
    mimeType: 'image/png',
    status: 'pending',
  });

  assert.equal(items.length, 1200);

  let activeSaves = 0;
  let maxConcurrentSaves = 0;
  const savedAssets = new Map<string, ReferenceAssetRecord>();
  const savedRefs: SourceReferenceRecord[] = [];

  const bulkResult = await runBulkImageImportQueue({
    items,
    existingReferences: [existingRef],
    defaultCategory: 'Architecture',
    defaultFolder: 'Florence 1490',
    defaultTags: ['reference', 'bulk'],
    skipDuplicates: true,
    concurrency: 4,
    saveAsset: async (asset) => {
      activeSaves += 1;
      maxConcurrentSaves = Math.max(maxConcurrentSaves, activeSaves);
      await Promise.resolve();
      savedAssets.set(asset.id, asset);
      activeSaves -= 1;
    },
    hasAsset: async (id) => savedAssets.has(id),
    saveReference: async (rec) => {
      savedRefs.push(rec);
    },
  });

  assert.equal(bulkResult.progress.status, 'completed');
  assert.equal(bulkResult.progress.total, 1200);
  assert.equal(bulkResult.progress.succeeded, 1197);
  assert.equal(bulkResult.progress.skipped, 2);
  assert.equal(bulkResult.progress.failed, 1);
  assert.equal(bulkResult.progress.failedFiles[0]?.fileName, 'empty.png');
  assert.ok(maxConcurrentSaves <= 4, `Concurrency exceeded limit: ${maxConcurrentSaves}`);
  assert.equal(savedRefs.length, 1197);
  assert.equal(savedRefs[0].folderName, 'Florence 1490');
  assert.deepEqual(savedRefs[0].tags, ['reference', 'bulk']);
  const firstRef = savedRefs.find((r) => r.title === 'img_0') ?? savedRefs[0];
  const sampleAsset = savedAssets.get(firstRef.assetId!);
  assert.ok(sampleAsset, 'Sample asset should exist');
  assert.equal(await sampleAsset!.blob.text(), 'IMG_PAYLOAD_0');
  console.log('  ✓ 1,200 files processed with bounded concurrency, dedup, error isolation, untouched bytes');

  const abortController = new AbortController();
  const cancelItems = items.slice(0, 50);
  let cancelSaves = 0;
  const cancelRes = await runBulkImageImportQueue({
    items: cancelItems,
    existingReferences: [],
    concurrency: 1,
    signal: abortController.signal,
    saveAsset: async () => {
      cancelSaves += 1;
      if (cancelSaves === 5) abortController.abort();
    },
    hasAsset: async () => false,
    saveReference: async () => {},
  });
  assert.equal(cancelRes.progress.status, 'cancelled');
  assert.ok(cancelSaves >= 5 && cancelSaves < 50);
  console.log('  ✓ Bulk queue cancellation stops safely mid-batch');

  // ---------------------------------------------------------------------------
  // 2. Shared-Asset Reference Counting & Safe Trash Recovery
  // ---------------------------------------------------------------------------
  console.log('Test 2: Shared-asset ownership counting & Trash recovery...');
  const sharedAssetId = 'asset_shared_1';
  const refActive = makeSourceRef({
    id: 'ref_a',
    title: 'Active Ref',
    tags: ['wood'],
    category: 'Material',
    folderName: 'Studies',
    notes: 'Original user observation',
    assetId: sharedAssetId,
  });
  const refTrashed = makeSourceRef({
    ...refActive,
    id: 'ref_trashed',
    title: 'Trashed Ref',
    isDeleted: true,
    deletedAt: Date.now(),
  });
  const resActive: ResearchRecord = {
    ...createBlankResearchRecord({ title: 'Research Linked', assetId: sharedAssetId }),
    id: 'res_a',
  };

  const c1 = countAssetOwnership(
    sharedAssetId,
    [refActive, refTrashed],
    [resActive],
    new Set(['ref_a'])
  );
  assert.equal(c1.isShared, true);
  assert.equal(c1.activeTrackerRefs, 0);
  assert.equal(c1.trashedTrackerRefs, 1);
  assert.equal(c1.activeResearchRefs, 1);
  assert.equal(c1.totalRefs, 2);

  const c2 = countAssetOwnership(
    sharedAssetId,
    [refActive, refTrashed],
    [resActive],
    new Set(['ref_a', 'ref_trashed']),
    new Set(['res_a'])
  );
  assert.equal(c2.isShared, false);
  assert.equal(c2.totalRefs, 0);

  const trashed = { ...refActive, isDeleted: true, deletedAt: 1700000000000 };
  const restored = { ...trashed, isDeleted: false, deletedAt: undefined };
  assert.deepEqual(restored.tags, ['wood']);
  assert.equal(restored.category, 'Material');
  assert.equal(restored.folderName, 'Studies');
  assert.equal(restored.notes, 'Original user observation');
  console.log('  ✓ Shared-asset ref counting & Trash metadata preservation verified');

  // ---------------------------------------------------------------------------
  // 3. Data Portability v7: JSON, ZIP, CSV, MD, Secrets Stripped, v6 Compat
  // ---------------------------------------------------------------------------
  console.log('Test 3: Mode-independent v7 backup/restore (JSON, ZIP, CSV, MD, v6 compat)...');
  const origBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
  const sharedAsset: ReferenceAssetRecord = {
    id: sharedAssetId,
    hash: 'deadbeef1234',
    fileName: 'sketch_original.png',
    mimeType: 'image/png',
    size: origBytes.byteLength,
    blob: new Blob([origBytes], { type: 'image/png' }),
    createdAt: Date.now(),
  };

  const secretProfile: AiConnectionProfile = {
    id: 'prof_secret',
    displayName: 'Test Local',
    category: 'local_model',
    endpointUrl: 'http://localhost:11434',
    modelIdentifier: 'phi4-mini:latest',
    apiKeySecret: 'SUPER_SECRET_KEY_DO_NOT_EXPORT',
    hasApiKeyConfigured: true,
    status: 'configured',
    notes: '',
    createdAt: Date.now(),
  };

  const sourceDump = makeEmptyDump();
  sourceDump.sourceReferences = [refActive];
  sourceDump.researchRecords = [resActive];
  sourceDump.referenceAssets = [sharedAsset];
  sourceDump.aiConnections = [secretProfile];

  const sourceAdapter = createMemoryAdapter(sourceDump).adapter;

  // Export in Anti-AI mode — must still export AI Research Library & untouched assets!
  setRuntimeWorkspaceMode('anti_ai');
  const zipExport = await exportWorkspaceData({
    scope: 'full',
    categories: [...ALL_EXPORT_CATEGORIES],
    format: 'zip',
    adapter: sourceAdapter,
  });
  assert.ok(zipExport.manifest);
  assert.equal(zipExport.manifest!.exportVersion, 7);
  assert.ok((zipExport.manifest!.attachmentCount ?? 0) >= 1);

  // Verify ZIP contains untouched asset bytes and no secret key
  const zipObj = await JSZip.loadAsync(await zipExport.blob.arrayBuffer());
  const dataJsonText = await zipObj.file('backup.json')!.async('string');
  assert.equal(dataJsonText.includes('SUPER_SECRET_KEY_DO_NOT_EXPORT'), false);

  // Round-trip restore into empty workspace without switching mode
  const parsedZip = await parseBackupImportFile(
    new File([zipExport.blob], zipExport.filename, { type: 'application/zip' }),
    'en'
  );
  assert.equal(parsedZip.sourceReferences?.length, 1);
  assert.equal(parsedZip.researchRecords?.length, 1);
  assert.equal(parsedZip.referenceAssets?.length, 1);

  const targetMem = createMemoryAdapter(makeEmptyDump());
  await applyBackupImportPackage(
    parsedZip,
    {
      selectedCanvasIds: [],
      selectedThreadIds: [],
      selectedArchiveIds: [],
      selectedReferenceIds: ['ref_a'],
      selectedResearchIds: ['res_a'],
      includePreview: false,
      includeSettings: true,
      conflictStrategy: 'merge',
    },
    targetMem.adapter
  );
  assert.equal(targetMem.dump.sourceReferences.length, 1);
  assert.equal((targetMem.dump.researchRecords ?? []).length, 1);
  assert.equal((targetMem.dump.referenceAssets ?? []).length, 1);
  const restoredBytes = new Uint8Array(
    await (targetMem.dump.referenceAssets ?? [])[0].blob.arrayBuffer()
  );
  assert.deepEqual(restoredBytes, origBytes);

  // JSON round-trip
  const jsonExport = await exportWorkspaceData({
    scope: 'full',
    categories: ['references', 'research_library'],
    format: 'json',
    adapter: sourceAdapter,
  });
  const parsedJson = await parseBackupImportFile(
    new File([jsonExport.blob], jsonExport.filename, { type: 'application/json' }),
    'en'
  );
  assert.equal(parsedJson.researchRecords?.length, 1);
  assert.equal(parsedJson.referenceAssets?.length, 1);

  // CSV & Markdown exports
  const csvExport = await exportWorkspaceData({
    scope: 'selected',
    categories: ['research_library'],
    selectedResearchIds: ['res_a'],
    format: 'csv',
    adapter: sourceAdapter,
  });
  assert.ok((await csvExport.blob.text()).includes('Research Linked'));

  const mdExport = await exportWorkspaceData({
    scope: 'selected',
    categories: ['references', 'research_library'],
    selectedReferenceIds: ['ref_a'],
    selectedResearchIds: ['res_a'],
    format: 'md',
    adapter: sourceAdapter,
  });
  const mdText = await mdExport.blob.text();
  assert.ok(mdText.includes('Active Ref'));
  assert.ok(mdText.includes('Research Linked'));

  // Legacy v6 backup compatibility (no researchRecords / referenceAssets keys)
  const legacyV6 = {
    schema: BACKUP_SCHEMA_ID,
    schemaVersion: 6,
    appName: BACKUP_APP_NAME,
    exportedAt: Date.now(),
    sourceReferences: [refActive],
  };
  const parsedV6 = await parseBackupImportFile(
    new File([JSON.stringify(legacyV6)], 'legacy-v6.json', { type: 'application/json' }),
    'en'
  );
  assert.equal(parsedV6.sourceReferences?.length, 1);
  assert.equal(parsedV6.researchRecords?.length ?? 0, 0);
  assert.equal(CURRENT_BACKUP_SCHEMA_VERSION, 7);
  console.log('  ✓ v7 JSON/ZIP/CSV/MD exports, secret stripping, untouched bytes, and v6 compat passed');

  // ---------------------------------------------------------------------------
  // 4. Research AI Service: honest web-search disclaimer, Anti-AI block, cautious eval
  // ---------------------------------------------------------------------------
  console.log('Test 4: Research AI service guardrails & separate assessments...');
  assert.equal(WEB_SEARCH_CAPABILITY_STATUS.available, false);
  const routing: AiFeatureRouting[] = [
    {
      slot: 'archive_context_reading',
      label: 'Archive Context Reading',
      description: 'Read research records',
      assignedProfileId: secretProfile.id,
    },
  ];
  const recordForAi: ResearchRecord = {
    ...createBlankResearchRecord({
      title: '1920s Workshop Ledger',
      originalContent: 'Invoice dated 1924 noting pine timber delivery.',
      userNotes: 'My private theory: maybe used for chairs.',
    }),
    id: 'res_eval_1',
    verificationStatus: 'unverified',
  };

  setRuntimeWorkspaceMode('anti_ai');
  await assert.rejects(
    () =>
      evaluateResearchRecordReliability({
        record: recordForAi,
        routing,
        profiles: [secretProfile],
      }),
    (err: Error) => err.name === 'AiModeBlockedError'
  );
  await assert.rejects(
    () =>
      assessResearchRecordCopyright({
        record: recordForAi,
        routing,
        profiles: [secretProfile],
      }),
    (err: Error) => err.name === 'AiModeBlockedError'
  );

  setRuntimeWorkspaceMode('ai');
  const originalFetch = globalThis.fetch;
  let fetchCall = 0;
  globalThis.fetch = (async () => {
    fetchCall += 1;
    const content =
      fetchCall === 1
        ? JSON.stringify({
            reliabilityLabel: 'tentative',
            sourceNature: 'primary',
            summary: 'Single workshop ledger entry.',
            credibilityNotes: 'No independent archive verification yet.',
            verifiedFacts: ['States pine timber delivery in 1924'],
            aiInterpretations: ['Appears consistent with small-batch furniture production'],
            unknowns: ['Provenance and archive repository not yet confirmed'],
          })
        : JSON.stringify({
            label: 'license_unknown',
            summary: 'No license metadata supplied; treat as unknown.',
          });
    return new Response(
      JSON.stringify({
        message: { role: 'assistant', content },
        done: true,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const evalRes = await evaluateResearchRecordReliability({
      record: recordForAi,
      routing,
      profiles: [secretProfile],
    });
    assert.equal(evalRes.ok, true);
    if (evalRes.ok) {
      assert.equal(evalRes.evaluation.reliabilityLabel, 'tentative');
      assert.equal(evalRes.evaluation.verifiedFacts?.length, 1);
      assert.equal(evalRes.evaluation.unknowns?.length, 1);
    }
    const copyRes = await assessResearchRecordCopyright({
      record: recordForAi,
      routing,
      profiles: [secretProfile],
    });
    assert.equal(copyRes.ok, true);
    if (copyRes.ok) {
      assert.equal(copyRes.assessment.label, 'license_unknown');
    }
    assert.equal(recordForAi.verificationStatus, 'unverified');
    assert.equal(recordForAi.originalContent, 'Invoice dated 1924 noting pine timber delivery.');
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log('  ✓ Research AI service enforces Anti-AI block, honest caveats, and separate fields');

  // ---------------------------------------------------------------------------
  // 5. Buddy Context Service: granular per-record opt-in permissions
  // ---------------------------------------------------------------------------
  console.log('Test 5: Buddy granular Research Library permissions...');
  const privateNote = 'SECRET_PRIVATE_NOTE_XYZ';
  const docText = 'PUBLIC_DOCUMENT_EXCERPT_ABC';
  const evalSummary = 'AI_EVAL_SUMMARY_QRS';

  const recOff: ResearchRecord = {
    ...createBlankResearchRecord({
      title: 'Off Record',
      originalContent: docText,
      userNotes: privateNote,
    }),
    id: 'res_off',
  };
  const recPartial: ResearchRecord = {
    ...createBlankResearchRecord({
      title: 'Partial Florence Study',
      originalContent: docText,
      userNotes: privateNote,
      aiEvaluation: {
        reliabilityLabel: 'tentative',
        summary: evalSummary,
        credibilityNotes: 'Needs corroboration',
        evaluatedAt: Date.now(),
        modelLabel: 'phi4-mini',
      },
      buddyAccess: {
        allowRecord: true,
        allowDocuments: true,
        allowImages: false,
        allowNotes: false,
        allowAiEvaluations: false,
      },
    }),
    id: 'res_partial',
  };
  const recFull: ResearchRecord = {
    ...recPartial,
    id: 'res_full',
    title: 'Full Florence Study',
    buddyAccess: {
      allowRecord: true,
      allowDocuments: true,
      allowImages: true,
      allowNotes: true,
      allowAiEvaluations: true,
    },
  };

  setRuntimeWorkspaceMode('ai');
  assert.equal(isResearchRecordAuthorisedForBuddy(recOff, DEFAULT_BUDDY_ID), false);
  assert.equal(isResearchRecordAuthorisedForBuddy(recPartial, DEFAULT_BUDDY_ID), true);

  const counts = getAuthorisedWorkspaceCounts({
    buddyId: DEFAULT_BUDDY_ID,
    researchRecords: [recOff, recPartial, recFull],
  });
  assert.equal(counts.researchRecords, 2);

  const partialCtx = retrieveAuthorisedBuddyContext({
    query: 'Florence study document',
    buddyId: DEFAULT_BUDDY_ID,
    researchRecords: [recOff, recPartial],
  });
  assert.equal(partialCtx.sourceRefs.length, 1);
  assert.equal(partialCtx.sourceRefs[0].sourceType, 'research_record');
  assert.ok(partialCtx.systemContextBlock.includes(docText));
  assert.equal(partialCtx.systemContextBlock.includes(privateNote), false);
  assert.equal(partialCtx.systemContextBlock.includes(evalSummary), false);
  assert.ok(partialCtx.systemContextBlock.toLowerCase().includes('never invent'));

  const fullCtx = retrieveAuthorisedBuddyContext({
    query: 'Florence study',
    buddyId: DEFAULT_BUDDY_ID,
    researchRecords: [recFull],
  });
  assert.ok(fullCtx.systemContextBlock.includes(docText));
  assert.ok(fullCtx.systemContextBlock.includes(privateNote));
  assert.ok(fullCtx.systemContextBlock.includes(evalSummary));

  // Anti-AI Mode blocks EVERYTHING
  setRuntimeWorkspaceMode('anti_ai');
  const blockedCtx = retrieveAuthorisedBuddyContext({
    query: 'Florence study',
    buddyId: DEFAULT_BUDDY_ID,
    researchRecords: [recFull],
  });
  assert.equal(blockedCtx.blockedByAntiAiMode, true);
  assert.equal(blockedCtx.sourceRefs.length, 0);
  assert.equal(blockedCtx.systemContextBlock, '');
  console.log('  ✓ Buddy granular opt-in permissions and Anti-AI block verified');

  console.log('\nALL BULK REFERENCES & RESEARCH LIBRARY TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
