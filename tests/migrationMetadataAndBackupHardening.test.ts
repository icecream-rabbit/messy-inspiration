import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  applyBackupImportPackage,
  BackupStorageAdapter,
  CURRENT_BACKUP_SCHEMA_VERSION,
  exportWorkspaceData,
  parseBackupImportFile,
} from '../src/services/dataPortability';
import { RawStoreWrite, RawWorkspaceDump, STORES } from '../src/services/db';
import {
  computeDeterministicDigest,
  createMigrationOverwriteSnapshot,
  mergeResearchBuddyAccessNonWidening,
  MIGRATION_BATCHES_META_KEY,
  MIGRATION_METADATA_LIMITS,
  sanitizeFolderPath,
  sanitizeResearchRecordForRestore,
  sanitizeSourceReferenceForRestore,
  validateMigrationBatches,
  validateMigrationOverwriteSnapshot,
  validateMigrationProvenance,
  validateResearchMigratedExtras,
  validateSourceReferenceMigratedExtras,
} from '../src/services/migrationMetadata';
import {
  MigrationBatchRecord,
  ResearchRecord,
  SourceReferenceRecord,
} from '../src/types/models';
import {
  createBlankReferenceRecord,
  createBlankResearchRecord,
} from '../src/utils/referenceUtils';

// ---------------------------------------------------------------------------
// In-Memory Storage Adapter (strictly isolated — zero real IndexedDB touched)
// ---------------------------------------------------------------------------

function createMemoryAdapter(initial: Partial<RawWorkspaceDump> = {}): {
  adapter: BackupStorageAdapter;
  dump: RawWorkspaceDump;
} {
  const dump: RawWorkspaceDump = {
    messySpaces: [...(initial.messySpaces ?? [])],
    canvasItems: [...(initial.canvasItems ?? [])],
    creativeCanvases: [...(initial.creativeCanvases ?? [])],
    chatThreads: [...(initial.chatThreads ?? [])],
    archiveRecords: [...(initial.archiveRecords ?? [])],
    creativePreviews: [...(initial.creativePreviews ?? [])],
    personalTemplates: [...(initial.personalTemplates ?? [])],
    aiSummaries: [...(initial.aiSummaries ?? [])],
    aiConnections: [...(initial.aiConnections ?? [])],
    creativeVersions: [...(initial.creativeVersions ?? [])],
    sourceReferences: [...(initial.sourceReferences ?? [])],
    researchRecords: [...(initial.researchRecords ?? [])],
    referenceAssets: [...(initial.referenceAssets ?? [])],
    journalEntries: [...(initial.journalEntries ?? [])],
    messageAnnotations: [...(initial.messageAnnotations ?? [])],
    syncQueue: [...(initial.syncQueue ?? [])],
    appMetaEntries: [...(initial.appMetaEntries ?? [])],
  };

  const storeKeyMap: Record<string, keyof RawWorkspaceDump> = {
    [STORES.SPACES]: 'messySpaces',
    [STORES.CANVAS]: 'canvasItems',
    [STORES.CREATIVE_CANVASES]: 'creativeCanvases',
    [STORES.THREADS]: 'chatThreads',
    [STORES.ARCHIVE]: 'archiveRecords',
    [STORES.PREVIEW]: 'creativePreviews',
    [STORES.PERSONAL_TEMPLATES]: 'personalTemplates',
    [STORES.AI_SUMMARIES]: 'aiSummaries',
    [STORES.AI_CONNECTIONS]: 'aiConnections',
    [STORES.CREATIVE_VERSIONS]: 'creativeVersions',
    [STORES.SOURCE_REFERENCES]: 'sourceReferences',
    [STORES.RESEARCH_RECORDS]: 'researchRecords',
    [STORES.REFERENCE_ASSETS]: 'referenceAssets',
    [STORES.JOURNAL_ENTRIES]: 'journalEntries',
    [STORES.MESSAGE_ANNOTATIONS]: 'messageAnnotations',
    [STORES.SYNC_QUEUE]: 'syncQueue',
    [STORES.META]: 'appMetaEntries',
  };

  const adapter: BackupStorageAdapter = {
    readAll: async () => structuredClone(dump),
    applyBatchAtomic: async (writes: RawStoreWrite[]) => {
      for (const w of writes) {
        const key = storeKeyMap[w.storeName];
        if (!key) continue;
        const arr = dump[key] as Array<Record<string, unknown>>;
        const idField = w.storeName === STORES.META ? 'key' : 'id';
        const rec = w.record as Record<string, unknown>;
        const idx = arr.findIndex((item) => item[idField] === rec[idField]);
        if (idx >= 0) {
          arr[idx] = rec;
        } else {
          arr.push(rec);
        }
      }
    },
  };

  return { adapter, dump };
}

function getMeta(dump: RawWorkspaceDump, key: string): unknown {
  return dump.appMetaEntries.find((e) => e.key === key)?.value;
}

async function blobToFile(blob: Blob, name: string): Promise<File> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return bytesToFile(bytes, name, blob.type || 'application/octet-stream');
}

function bytesToFile(
  bytes: Uint8Array,
  name: string,
  type = 'application/zip'
): File {
  const buf = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  return new File([buf], name, { type });
}

function buildMinimalZipWithCdFlag(params: {
  fileName: string;
  content: Uint8Array;
  flags?: number;
  externalAttr?: number;
  overrideUncompressedSize?: number;
  overrideCompressedSize?: number;
}): Uint8Array {
  const nameBytes = new TextEncoder().encode(params.fileName);
  const compressed = params.content;
  const uncompressedSize = params.overrideUncompressedSize ?? params.content.byteLength;
  const compressedSize = params.overrideCompressedSize ?? compressed.byteLength;
  const flags = params.flags ?? 0;
  const externalAttr = params.externalAttr ?? 0;

  // Local file header (30 + nameLen + dataLen)
  const lfhSize = 30 + nameBytes.length;
  const cdOffset = lfhSize + compressed.length;
  const cdSize = 46 + nameBytes.length;
  const total = cdOffset + cdSize + 22;

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);

  // Local File Header
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, flags, true);
  view.setUint16(8, 0, true); // store
  view.setUint32(18, compressedSize, true);
  view.setUint32(22, uncompressedSize, true);
  view.setUint16(26, nameBytes.length, true);
  out.set(nameBytes, 30);
  out.set(compressed, lfhSize);

  // Central Directory File Header
  view.setUint32(cdOffset, 0x02014b50, true);
  view.setUint16(cdOffset + 4, (3 << 8) | 20, true); // Unix made-by
  view.setUint16(cdOffset + 6, 20, true);
  view.setUint16(cdOffset + 8, flags, true);
  view.setUint16(cdOffset + 10, 0, true);
  view.setUint32(cdOffset + 20, compressedSize, true);
  view.setUint32(cdOffset + 24, uncompressedSize, true);
  view.setUint16(cdOffset + 28, nameBytes.length, true);
  view.setUint32(cdOffset + 38, externalAttr, true);
  view.setUint32(cdOffset + 42, 0, true);
  out.set(nameBytes, cdOffset + 46);

  // End of Central Directory
  const eocd = cdOffset + cdSize;
  view.setUint32(eocd, 0x06054b50, true);
  view.setUint16(eocd + 8, 1, true);
  view.setUint16(eocd + 10, 1, true);
  view.setUint32(eocd + 12, cdSize, true);
  view.setUint32(eocd + 16, cdOffset, true);

  return out;
}

function makeSelectAll(pkg: Awaited<ReturnType<typeof parseBackupImportFile>>, strategy: 'merge' | 'skip' | 'replace') {
  return {
    selectedSpaceIds: (pkg.messySpaces ?? []).map((s) => s.id),
    selectedCanvasIds: pkg.canvasItems.map((i) => i.id),
    selectedCreativeCanvasIds: (pkg.creativeCanvases ?? []).map((c) => c.id),
    selectedThreadIds: pkg.chatThreads.map((t) => t.id),
    selectedArchiveIds: pkg.archiveRecords.map((a) => a.id),
    selectedReferenceIds: (pkg.sourceReferences ?? []).map((r) => r.id),
    selectedResearchIds: (pkg.researchRecords ?? []).map((r) => r.id),
    selectedJournalIds: (pkg.journalEntries ?? []).map((j) => j.id),
    includePreview: true,
    includeSettings: true,
    conflictStrategy: strategy,
  };
}

// ---------------------------------------------------------------------------
// Test Runner
// ---------------------------------------------------------------------------

async function runTests() {
  console.log('Running Phase 2: Additive Models, Validators & Backup Hardening tests...');

  // 1. Deterministic SHA-256 Digest
  {
    const a = computeDeterministicDigest({ b: 2, a: 1, nested: { y: true, x: 'Document 001' } });
    const b = computeDeterministicDigest({ nested: { x: 'Document 001', y: true }, a: 1, b: 2 });
    const c = computeDeterministicDigest({ nested: { x: 'Document 002', y: true }, a: 1, b: 2 });
    assert.match(a, /^[a-f0-9]{64}$/);
    assert.equal(a, b, 'digest must be key-order independent');
    assert.notEqual(a, c, 'digest must change when content changes');
    const d1 = computeDeterministicDigest({ blob: new Blob(['alpha'], { type: 'text/plain' }) });
    const d2 = computeDeterministicDigest({ blob: new Blob(['alpha'], { type: 'text/plain' }) });
    assert.equal(d1, d2, 'digest must handle Blob deterministically without hanging');
    console.log('  [PASS] 1. Deterministic SHA-256 content digest');
  }

  // 2. Strict Whitelist Validation, Enum Validation & Prototype-Pollution Protection
  {
    const warnings: string[] = [];
    assert.deepEqual(
      sanitizeFolderPath(['Project Alpha', 'Research Notes', 'Images'], warnings),
      ['Project Alpha', 'Research Notes', 'Images']
    );
    assert.equal(sanitizeFolderPath(['Project Alpha', '..', 'Secret'], warnings), undefined);
    assert.equal(sanitizeFolderPath(['Project\\Alpha'], warnings), undefined);
    assert.equal(sanitizeFolderPath(['C:', 'Docs'], warnings), undefined);
    assert.equal(
      sanitizeFolderPath(Array.from({ length: 15 }, (_, i) => `Lvl${i}`), warnings),
      undefined
    );

    const pollutedProv = JSON.parse(
      `{"batchId":"batch_001","sourceWorkspace":"source_reference_tracker","sourceRecordId":"ref_001","direction":"tracker_to_research","migratedAt":1700000005000,"unknownField":"x","__proto__":{"polluted":true}}`
    );
    const prov = validateMigrationProvenance(pollutedProv, warnings);
    assert.ok(prov);
    assert.equal(prov.batchId, 'batch_001');
    assert.equal((prov as unknown as Record<string, unknown>).unknownField, undefined);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);

    // Invalid enum rejected in tracker extras; Q3 fields hard-stripped everywhere
    const trackerExtrasRaw = JSON.parse(
      `{"periodDescribed":"1990s","verificationStatus":"bogus_enum","evidenceStrength":"well_supported","sourceOriginKind":"user_import","aiEvaluation":{"summary":"MUST BE STRIPPED"},"aiCopyrightAssessment":{"label":"license_unknown"},"buddyAccess":{"allowRecord":true},"extraFields":{"noteKey":"Sample value","aiEvaluation":"STRIP_ME","buddyAccess":true,"__proto__":{"evil":1}}}`
    );
    const trackerExtras = validateSourceReferenceMigratedExtras(trackerExtrasRaw, warnings);
    assert.ok(trackerExtras);
    assert.equal(trackerExtras.periodDescribed, '1990s');
    assert.equal(trackerExtras.verificationStatus, undefined, 'invalid enum rejected');
    assert.equal(trackerExtras.evidenceStrength, 'well_supported');
    assert.equal(trackerExtras.sourceOriginKind, 'user_import');
    assert.equal('aiEvaluation' in trackerExtras, false, 'Q3 strips aiEvaluation');
    assert.equal('aiCopyrightAssessment' in trackerExtras, false, 'Q3 strips aiCopyrightAssessment');
    assert.equal('buddyAccess' in trackerExtras, false, 'Q3 strips buddyAccess');
    assert.deepEqual(trackerExtras.extraFields, { noteKey: 'Sample value' });

    // Research extras validate VALID_COMMERCIAL / VALID_ATTRIBUTION / VALID_LINK_STATUS
    const researchExtras = validateResearchMigratedExtras(
      {
        commercialUse: 'requires_permission',
        attribution: 'not_valid',
        linkStatus: 'available',
        detachedFromFile: false,
        extraFields: { aiEvaluation: 'STRIP_ME', customTag: 'Archive' },
      },
      warnings
    );
    assert.ok(researchExtras);
    assert.equal(researchExtras.commercialUse, 'requires_permission');
    assert.equal(researchExtras.attribution, undefined);
    assert.equal(researchExtras.linkStatus, 'available');
    assert.equal(researchExtras.detachedFromFile, false);
    assert.deepEqual(researchExtras.extraFields, { customTag: 'Archive' });

    // Top-level SourceReferenceRecord restore sanitizer strips injected AI fields
    const tamperedRef = {
      ...createBlankReferenceRecord({ id: 'ref_tampered', title: 'Sample Reference A' }),
      aiEvaluation: { summary: 'FORBIDDEN' },
      aiCopyrightAssessment: { label: 'license_unknown' },
      buddyAccess: { allowRecord: true },
    } as unknown as SourceReferenceRecord;
    const cleanedRef = sanitizeSourceReferenceForRestore(tamperedRef, warnings);
    assert.equal('aiEvaluation' in cleanedRef, false);
    assert.equal('aiCopyrightAssessment' in cleanedRef, false);
    assert.equal('buddyAccess' in cleanedRef, false);

    console.log('  [PASS] 2. Strict whitelist, enum & Q3/prototype-pollution protection');
  }

  // 3. Rollback Option B Compact Overwrite Snapshot Helper & Validator
  {
    const warnings: string[] = [];
    const existing = {
      id: 'res_001',
      title: 'Original Title',
      userNotes: 'Original note',
      attachmentBlob: new Blob(['binary-data'], { type: 'image/png' }),
      aiEvaluation: { summary: 'AI text' },
      unchangedField: 'Should not appear',
      updatedAt: 1700000001000,
    };

    const built = createMigrationOverwriteSnapshot({
      targetRecordId: 'res_001',
      targetWorkspace: 'research_library',
      existingRecord: existing,
      overwrittenKeys: ['title', 'userNotes', 'folderName', 'attachmentBlob'],
      baseUpdatedAt: 1700000001000,
      capturedAt: 1700000009000,
    });
    assert.ok(built.snapshot);
    assert.equal(built.snapshot.snapshotVersion, 1);
    assert.deepEqual(Object.keys(built.snapshot.overwrittenFields).sort(), [
      'folderName',
      'title',
      'userNotes',
    ]);
    assert.deepEqual(built.snapshot.hadOriginalFieldKeys, ['title', 'userNotes']);
    assert.equal('unchangedField' in built.snapshot.overwrittenFields, false);
    assert.equal('attachmentBlob' in built.snapshot.overwrittenFields, false);
    assert.ok(built.snapshot.byteSize > 0 && built.snapshot.byteSize < MIGRATION_METADATA_LIMITS.maxOverwriteSnapshotBytes);

    const validated = validateMigrationOverwriteSnapshot(built.snapshot, warnings);
    assert.deepEqual(validated, built.snapshot);

    // Reject oversized single-field snapshot (must NOT silently truncate!)
    const hugeSingle = createMigrationOverwriteSnapshot({
      targetRecordId: 'res_002',
      targetWorkspace: 'research_library',
      existingRecord: { title: 'x'.repeat(MIGRATION_METADATA_LIMITS.maxOverwriteSnapshotBytes + 100) },
      overwrittenKeys: ['title'],
      baseUpdatedAt: 1000,
    });
    assert.equal(hugeSingle.snapshot, undefined);

    // Reject oversized multi-field snapshot (> 64 KB combined)
    const hugeMulti = createMigrationOverwriteSnapshot({
      targetRecordId: 'res_003',
      targetWorkspace: 'research_library',
      existingRecord: {
        title: 'a'.repeat(40_000),
        userNotes: 'b'.repeat(40_000),
      },
      overwrittenKeys: ['title', 'userNotes'],
      baseUpdatedAt: 1000,
    });
    assert.equal(hugeMulti.snapshot, undefined);

    // Reject AI/permission fields inside Tracker snapshot (Q3)
    const trackerSnap = createMigrationOverwriteSnapshot({
      targetRecordId: 'ref_001',
      targetWorkspace: 'source_reference_tracker',
      existingRecord: {
        title: 'Sample Source B',
        aiEvaluation: 'FORBIDDEN',
        buddyAccess: 'FORBIDDEN',
      },
      overwrittenKeys: ['title', 'aiEvaluation', 'buddyAccess'],
      baseUpdatedAt: 1000,
    });
    assert.ok(trackerSnap.snapshot);
    assert.deepEqual(Object.keys(trackerSnap.snapshot.overwrittenFields), ['title']);

    // Reject tampered snapshot containing base64/blob key
    const tamperedSnap = validateMigrationOverwriteSnapshot(
      {
        ...built.snapshot,
        overwrittenFields: { title: 'Safe', base64: 'AAAA' },
      },
      warnings
    );
    assert.ok(tamperedSnap);
    assert.deepEqual(Object.keys(tamperedSnap.overwrittenFields), ['title']);

    console.log('  [PASS] 3. Rollback Option B compact overwrite snapshots');
  }

  // 4. JSON & ZIP Round-Trip with Additive Fields & migration_batches
  {
    const sampleRef: SourceReferenceRecord = createBlankReferenceRecord({
      id: 'ref_alpha',
      title: 'Sample Reference A',
      sourceUrl: 'https://example.org/doc-001',
      folderPath: ['Project Alpha', 'Research Notes', 'Images'],
      folderName: 'Project Alpha / Research Notes / Images',
      linkedResearchRecordId: 'res_alpha',
      dateAdded: 1700000000100,
      updatedAt: 1700000000200,
      migrationProvenance: {
        batchId: 'batch_alpha',
        sourceWorkspace: 'research_library',
        sourceRecordId: 'res_alpha',
        direction: 'research_to_tracker',
        migratedAt: 1700000099000,
        originalDateAdded: 1700000000100,
        originalUpdatedAt: 1700000000200,
        migratedInMode: 'anti_ai',
        schemaVersion: 1,
      },
      migratedExtras: {
        periodDescribed: '2020s',
        regionContext: 'Region North',
        subject: 'Sample Topic',
        verificationStatus: 'unverified',
        extraFields: { externalTag: 'Catalog A' },
      },
    });

    const sampleResearch: ResearchRecord = createBlankResearchRecord({
      id: 'res_alpha',
      title: 'Sample Source B',
      sourceUrl: 'https://example.org/source-b',
      folderPath: ['Project Alpha', 'Research Notes'],
      folderName: 'Project Alpha / Research Notes',
      linkedSourceReferenceId: 'ref_alpha',
      dateAdded: 1700000000300,
      updatedAt: 1700000000400,
      buddyAccess: {
        allowRecord: false,
        allowDocuments: false,
        allowImages: false,
        allowNotes: false,
        allowAiEvaluations: false,
      },
      migrationProvenance: {
        batchId: 'batch_alpha',
        sourceWorkspace: 'source_reference_tracker',
        sourceRecordId: 'ref_alpha',
        direction: 'tracker_to_research',
        migratedAt: 1700000099500,
        originalDateAdded: 1700000000300,
        originalUpdatedAt: 1700000000400,
        migratedInMode: 'anti_ai',
        schemaVersion: 1,
      },
      migratedExtras: {
        commercialUse: 'unknown',
        attribution: 'required',
        linkStatus: 'available',
        detachedFromFile: false,
      },
    });

    const snap = createMigrationOverwriteSnapshot({
      targetRecordId: 'res_alpha',
      targetWorkspace: 'research_library',
      existingRecord: { title: 'Prior Sample Title', updatedAt: 1700000000050 },
      overwrittenKeys: ['title'],
      baseUpdatedAt: 1700000000050,
      capturedAt: 1700000099500,
    }).snapshot!;

    const sampleBatch: MigrationBatchRecord = {
      id: 'batch_alpha',
      direction: 'tracker_to_research',
      createdAt: 1700000099000,
      completedAt: 1700000099600,
      createdInMode: 'anti_ai',
      status: 'completed',
      flattenFolders: false,
      sourceCount: 1,
      createdCount: 0,
      updatedCount: 1,
      skippedCount: 0,
      failedCount: 0,
      items: [
        {
          sourceRecordId: 'ref_alpha',
          destinationRecordId: 'res_alpha',
          direction: 'tracker_to_research',
          action: 'updated',
          sourceContentDigest: computeDeterministicDigest({ title: 'Sample Reference A' }),
          destinationUpdatedAtAtMigration: 1700000000400,
          overwriteSnapshot: snap,
        },
      ],
    };

    const src = createMemoryAdapter({
      sourceReferences: [sampleRef],
      researchRecords: [sampleResearch],
      appMetaEntries: [
        { key: 'workspace_mode', value: 'anti_ai' },
        { key: MIGRATION_BATCHES_META_KEY, value: [sampleBatch] },
      ],
    });

    for (const fmt of ['json', 'zip'] as const) {
      const exported = await exportWorkspaceData({
        scope: 'full',
        categories: [],
        format: fmt,
        language: 'en',
        adapter: src.adapter,
      });
      assert.equal(exported.manifest?.counts.migrationBatches, 1);

      const file = await blobToFile(exported.blob, exported.filename);
      const parsed = await parseBackupImportFile(file, 'en');
      assert.equal(parsed.migrationBatches?.length, 1);
      assert.deepEqual(parsed.migrationBatches?.[0], sampleBatch);

      const dst = createMemoryAdapter();
      await applyBackupImportPackage(parsed, makeSelectAll(parsed, 'merge'), dst.adapter);

      const restoredRef = dst.dump.sourceReferences[0];
      assert.deepEqual(restoredRef.folderPath, sampleRef.folderPath);
      assert.equal(restoredRef.linkedResearchRecordId, 'res_alpha');
      assert.deepEqual(restoredRef.migrationProvenance, sampleRef.migrationProvenance);
      assert.deepEqual(restoredRef.migratedExtras, sampleRef.migratedExtras);
      assert.equal(restoredRef.dateAdded, 1700000000100, `${fmt} preserves ref dateAdded`);
      assert.equal(restoredRef.updatedAt, 1700000000200, `${fmt} preserves ref updatedAt`);

      const restoredRes = (dst.dump.researchRecords ?? [])[0];
      assert.deepEqual(restoredRes.folderPath, sampleResearch.folderPath);
      assert.deepEqual(restoredRes.migrationProvenance, sampleResearch.migrationProvenance);
      assert.deepEqual(restoredRes.migratedExtras, sampleResearch.migratedExtras);
      assert.equal(restoredRes.dateAdded, 1700000000300, `${fmt} preserves research dateAdded`);
      assert.equal(restoredRes.updatedAt, 1700000000400, `${fmt} preserves research updatedAt`);

      const restoredBatches = validateMigrationBatches(
        getMeta(dst.dump, MIGRATION_BATCHES_META_KEY)
      );
      assert.equal(restoredBatches.length, 1);
      assert.deepEqual(restoredBatches[0].items[0].overwriteSnapshot, snap);
    }

    console.log('  [PASS] 4. JSON & ZIP round-trip (additive fields + migration_batches + Option B snapshot)');
  }

  // 5. Legacy v1–v7 Compatibility & Q8 History Retention
  {
    const localBatch: MigrationBatchRecord = {
      id: 'batch_local_keep',
      direction: 'tracker_to_research',
      createdAt: 1700000010000,
      createdInMode: 'anti_ai',
      status: 'completed',
      sourceCount: 1,
      createdCount: 1,
      updatedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      items: [],
    };
    const dst = createMemoryAdapter({
      appMetaEntries: [{ key: MIGRATION_BATCHES_META_KEY, value: [localBatch] }],
    });

    for (const version of [1, 2, 3, 4, 5, 6, 7]) {
      const legacyBundle = {
        appName: 'Messy Inspiration',
        ...(version === 1 ? {} : { exportVersion: version }),
        exportedAt: '2026-01-01T00:00:00.000Z',
        scope: 'full',
        categories: ['canvas', 'references'],
        canvasItems: [],
        chatThreads: [],
        archiveRecords: [],
        sourceReferences: [
          {
            id: `ref_v${version}`,
            title: `Legacy Reference v${version}`,
            sourceUrl: '',
            creator: '',
            publisherOrPlatform: '',
            publicationDate: '',
            dateAdded: 1700000000000 + version,
            updatedAt: 1700000000500 + version,
            category: '',
            referenceType: 'document',
            notes: '',
            tags: [],
            copyrightStatus: 'unknown',
            usagePermission: 'unknown',
            commercialUse: 'unknown',
            attribution: 'unknown',
            rightsNotes: '',
            linkStatus: 'not_checked',
            linkedMessyItemIds: [],
            linkedCanvasIds: [],
          },
        ],
      };
      const file = new File([JSON.stringify(legacyBundle)], `legacy-v${version}.json`, {
        type: 'application/json',
      });
      const parsed = await parseBackupImportFile(file, 'en');
      assert.equal(parsed.schemaVersion, version);
      assert.equal(parsed.sourceReferences?.length, 1);
      await applyBackupImportPackage(parsed, makeSelectAll(parsed, 'merge'), dst.adapter);
    }

    assert.equal(dst.dump.sourceReferences.length, 7);
    const retainedBatches = getMeta(dst.dump, MIGRATION_BATCHES_META_KEY) as MigrationBatchRecord[];
    assert.equal(retainedBatches.length, 1, 'Q8: legacy backup without batches never wipes local history');
    assert.equal(retainedBatches[0].id, 'batch_local_keep');
    assert.equal(CURRENT_BACKUP_SCHEMA_VERSION, 7);

    console.log('  [PASS] 5. Legacy v1–v7 compatibility & Q8 history retention');
  }

  // 6. Buddy Permission Non-Widening on Merge & Replace
  {
    const localRec = createBlankResearchRecord({
      id: 'res_perm',
      title: 'Local Record',
      dateAdded: 1700000001000,
      updatedAt: 1700000002000,
      buddyAccess: {
        allowRecord: true,
        allowDocuments: false,
        allowImages: false,
        allowNotes: false,
        allowAiEvaluations: false,
        buddyOverrides: {
          buddy_alpha: { allowNotes: false },
        },
      },
    });

    const incomingWidening = {
      ...localRec,
      title: 'Updated From Backup',
      dateAdded: 1700000009999,
      updatedAt: 1700000005000, // newer!
      buddyAccess: {
        allowRecord: true,
        allowDocuments: true,
        allowImages: true,
        allowNotes: true,
        allowAiEvaluations: true,
        buddyOverrides: {
          buddy_alpha: { allowNotes: true },
          buddy_beta: { allowRecord: true, allowAiEvaluations: true },
        },
      },
    };

    for (const strategy of ['merge', 'replace'] as const) {
      const dst = createMemoryAdapter({ researchRecords: [localRec] });
      const bundle = {
        appName: 'Messy Inspiration',
        exportVersion: 7,
        exportedAt: '2026-12-01T00:00:00.000Z',
        scope: 'full',
        categories: ['research_library'],
        canvasItems: [],
        chatThreads: [],
        archiveRecords: [],
        researchRecords: [incomingWidening],
      };
      const file = new File([JSON.stringify(bundle)], 'widening-attempt.json', {
        type: 'application/json',
      });
      const parsed = await parseBackupImportFile(file, 'en');
      await applyBackupImportPackage(parsed, makeSelectAll(parsed, strategy), dst.adapter);
      const after = (dst.dump.researchRecords ?? [])[0];
      assert.equal(after.buddyAccess.allowRecord, true, 'local true preserved');
      assert.equal(after.buddyAccess.allowDocuments, false, `${strategy} must not widen allowDocuments`);
      assert.equal(after.buddyAccess.allowImages, false, `${strategy} must not widen allowImages`);
      assert.equal(after.buddyAccess.allowNotes, false, `${strategy} must not widen allowNotes`);
      assert.equal(after.buddyAccess.allowAiEvaluations, false, `${strategy} must not widen allowAiEvaluations`);
      assert.equal(after.buddyAccess.buddyOverrides?.buddy_alpha?.allowNotes, false);
      assert.equal(after.buddyAccess.buddyOverrides?.buddy_beta, undefined, 'no injected override');
    }

    // Missing local buddyAccess defaults strictly to all false
    const mergedSafe = mergeResearchBuddyAccessNonWidening(undefined, incomingWidening.buddyAccess);
    assert.deepEqual(mergedSafe, {
      allowRecord: false,
      allowDocuments: false,
      allowImages: false,
      allowNotes: false,
      allowAiEvaluations: false,
    });

    // Non-boolean truthy strings normalized to false
    const coerced = sanitizeResearchRecordForRestore({
      ...localRec,
      buddyAccess: { allowRecord: 'yes', allowNotes: 1 } as unknown as ResearchRecord['buddyAccess'],
    });
    assert.equal(coerced.buddyAccess.allowRecord, false);
    assert.equal(coerced.buddyAccess.allowNotes, false);

    console.log('  [PASS] 6. Buddy permission non-widening (merge & replace)');
  }

  // 7. Timestamp Preservation & Separate migrationProvenance.migratedAt Handling
  {
    const localRef = createBlankReferenceRecord({
      id: 'ref_ts',
      title: 'Document 001',
      dateAdded: 1600000000000,
      updatedAt: 1650000000000,
      migrationProvenance: {
        batchId: 'batch_1',
        sourceWorkspace: 'research_library',
        sourceRecordId: 'res_ts',
        direction: 'research_to_tracker',
        migratedAt: 1700000000000,
      },
    });
    const incomingSameTimeNewerProv: SourceReferenceRecord = {
      ...localRef,
      linkedResearchRecordId: 'res_ts_v2',
      dateAdded: 1799999999999, // must NOT overwrite original dateAdded
      updatedAt: 1650000000000, // unchanged original updatedAt
      migrationProvenance: {
        batchId: 'batch_2',
        sourceWorkspace: 'research_library',
        sourceRecordId: 'res_ts_v2',
        direction: 'research_to_tracker',
        migratedAt: 1750000000000, // newer migration action timestamp
      },
    };

    const dst = createMemoryAdapter({ sourceReferences: [localRef] });
    const bundle = {
      appName: 'Messy Inspiration',
      exportVersion: 7,
      exportedAt: '2026-12-01T00:00:00.000Z',
      scope: 'full',
      categories: ['references'],
      canvasItems: [],
      chatThreads: [],
      archiveRecords: [],
      sourceReferences: [incomingSameTimeNewerProv],
    };
    const file = new File([JSON.stringify(bundle)], 'prov-update.json', {
      type: 'application/json',
    });
    const parsed = await parseBackupImportFile(file, 'en');
    const report = await applyBackupImportPackage(
      parsed,
      makeSelectAll(parsed, 'merge'),
      dst.adapter
    );
    assert.equal(report.updated, 1);
    const saved = dst.dump.sourceReferences[0];
    assert.equal(saved.dateAdded, 1600000000000, 'original dateAdded preserved verbatim');
    assert.equal(saved.updatedAt, 1650000000000, 'original updatedAt preserved verbatim');
    assert.equal(saved.migrationProvenance?.migratedAt, 1750000000000, 'newer migratedAt recorded separately');
    assert.equal(saved.linkedResearchRecordId, 'res_ts_v2');

    // Merge with strictly newer updatedAt still preserves original dateAdded
    const incomingNewerContent: SourceReferenceRecord = {
      ...localRef,
      title: 'Document 001 (Revised)',
      dateAdded: 1799999999999,
      updatedAt: 1680000000000,
    };
    const bundle2 = { ...bundle, sourceReferences: [incomingNewerContent] };
    const parsed2 = await parseBackupImportFile(
      new File([JSON.stringify(bundle2)], 'newer.json', { type: 'application/json' }),
      'en'
    );
    await applyBackupImportPackage(parsed2, makeSelectAll(parsed2, 'merge'), dst.adapter);
    assert.equal(dst.dump.sourceReferences[0].dateAdded, 1600000000000);
    assert.equal(dst.dump.sourceReferences[0].updatedAt, 1680000000000);

    console.log('  [PASS] 7. Timestamp preservation & separate migrationProvenance.migratedAt');
  }

  // 8. ZIP Security Checks Applied to Native Backup Restoration
  {
    // 8a. Path traversal entry in ZIP rejected
    const traversalZip = new JSZip();
    traversalZip.file(
      'backup.json',
      JSON.stringify({
        appName: 'Messy Inspiration',
        exportVersion: 7,
        exportedAt: '2026-12-01T00:00:00.000Z',
        scope: 'full',
        categories: [],
        canvasItems: [],
        chatThreads: [],
        archiveRecords: [],
      })
    );
    traversalZip.file('../escape.txt', 'bad');
    const traversalBytes = await traversalZip.generateAsync({ type: 'uint8array' });
    await assert.rejects(
      () => parseBackupImportFile(bytesToFile(traversalBytes, 'bad-traversal.zip'), 'en'),
      /security check|path traversal/i
    );

    // 8b. Symbolic link bit in ZIP Central Directory rejected
    const symlinkBytes = buildMinimalZipWithCdFlag({
      fileName: 'backup.json',
      content: new TextEncoder().encode('{}'),
      externalAttr: (0o120777 << 16) >>> 0, // S_IFLNK
    });
    await assert.rejects(
      () => parseBackupImportFile(bytesToFile(symlinkBytes, 'symlink.zip'), 'en'),
      /security check|symbolic link/i
    );

    // 8c. Encrypted entry flag in ZIP Central Directory rejected
    const encryptedBytes = buildMinimalZipWithCdFlag({
      fileName: 'backup.json',
      content: new TextEncoder().encode('{}'),
      flags: 0x0001,
    });
    await assert.rejects(
      () => parseBackupImportFile(bytesToFile(encryptedBytes, 'encrypted.zip'), 'en'),
      /security check|encrypted/i
    );

    // 8d. Excessive compression ratio (zip bomb header) rejected
    const bombBytes = buildMinimalZipWithCdFlag({
      fileName: 'backup.json',
      content: new Uint8Array([1, 2, 3, 4]),
      overrideCompressedSize: 4,
      overrideUncompressedSize: 4 * 1000, // 1000:1 > 100:1
    });
    await assert.rejects(
      () => parseBackupImportFile(bytesToFile(bombBytes, 'ratio.zip'), 'en'),
      /security check|ratio/i
    );

    // 8e. Unsafe blobAssetKey inside valid ZIP backup.json rejected
    const badKeyZip = new JSZip();
    badKeyZip.file(
      'backup.json',
      JSON.stringify({
        appName: 'Messy Inspiration',
        exportVersion: 7,
        exportedAt: '2026-12-01T00:00:00.000Z',
        scope: 'full',
        categories: ['references'],
        canvasItems: [],
        chatThreads: [],
        archiveRecords: [],
        sourceReferences: [
          {
            ...createBlankReferenceRecord({ id: 'ref_bad_key', title: 'Sample' }),
            hasBinaryBlob: true,
            blobAssetKey: '../../secret.bin',
          },
        ],
      })
    );
    const badKeyBytes = await badKeyZip.generateAsync({ type: 'uint8array' });
    await assert.rejects(
      () => parseBackupImportFile(bytesToFile(badKeyBytes, 'bad-key.zip'), 'en'),
      /unsafe asset path|path traversal/i
    );

    console.log('  [PASS] 8. ZIP security checks on native backup restoration');
  }

  // 9. Batch A / Medium #3: conflictStrategy === 'skip' restores new migration batch IDs without overwriting existing ones
  {
    const existingBatch: MigrationBatchRecord = {
      id: 'batch_existing_local',
      direction: 'tracker_to_research',
      createdAt: 1700000100000,
      createdInMode: 'anti_ai',
      status: 'completed',
      sourceCount: 1,
      createdCount: 1,
      updatedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      items: [],
    };
    const conflictingIncomingBatch: MigrationBatchRecord = {
      ...existingBatch,
      status: 'rolled_back',
      rolledBackAt: 1700000999000,
      sourceCount: 99,
    };
    const newIncomingBatch: MigrationBatchRecord = {
      id: 'batch_new_from_backup',
      direction: 'research_to_tracker',
      createdAt: 1700000200000,
      createdInMode: 'ai',
      status: 'completed',
      sourceCount: 2,
      createdCount: 2,
      updatedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      items: [],
    };

    const makeBundleFile = (batches: MigrationBatchRecord[], name: string) =>
      new File(
        [
          JSON.stringify({
            appName: 'Messy Inspiration',
            exportVersion: 7,
            exportedAt: '2026-12-01T00:00:00.000Z',
            scope: 'full',
            categories: ['references'],
            canvasItems: [],
            chatThreads: [],
            archiveRecords: [],
            migrationBatches: batches,
          }),
        ],
        name,
        { type: 'application/json' }
      );

    // 9a. Existing ID only -> preserved untouched
    const dstExistingOnly = createMemoryAdapter({
      appMetaEntries: [{ key: MIGRATION_BATCHES_META_KEY, value: [existingBatch] }],
    });
    const parsedExisting = await parseBackupImportFile(
      makeBundleFile([conflictingIncomingBatch], 'existing-batch.json'),
      'en'
    );
    await applyBackupImportPackage(
      parsedExisting,
      makeSelectAll(parsedExisting, 'skip'),
      dstExistingOnly.adapter
    );
    const afterExisting = getMeta(dstExistingOnly.dump, MIGRATION_BATCHES_META_KEY) as MigrationBatchRecord[];
    assert.equal(afterExisting.length, 1);
    assert.equal(afterExisting[0].status, 'completed');
    assert.equal(afterExisting[0].sourceCount, 1);

    // 9b. New ID only -> restored
    const dstNewOnly = createMemoryAdapter({ appMetaEntries: [] });
    const parsedNew = await parseBackupImportFile(
      makeBundleFile([newIncomingBatch], 'new-batch.json'),
      'en'
    );
    await applyBackupImportPackage(
      parsedNew,
      makeSelectAll(parsedNew, 'skip'),
      dstNewOnly.adapter
    );
    const afterNew = getMeta(dstNewOnly.dump, MIGRATION_BATCHES_META_KEY) as MigrationBatchRecord[];
    assert.equal(afterNew.length, 1);
    assert.equal(afterNew[0].id, 'batch_new_from_backup');

    // 9c. Mixed existing + new -> existing preserved untouched, new added
    const dstMixed = createMemoryAdapter({
      appMetaEntries: [{ key: MIGRATION_BATCHES_META_KEY, value: [existingBatch] }],
    });
    const parsedMixed = await parseBackupImportFile(
      makeBundleFile([conflictingIncomingBatch, newIncomingBatch], 'mixed-batches.json'),
      'en'
    );
    await applyBackupImportPackage(
      parsedMixed,
      makeSelectAll(parsedMixed, 'skip'),
      dstMixed.adapter
    );
    const afterMixed = getMeta(dstMixed.dump, MIGRATION_BATCHES_META_KEY) as MigrationBatchRecord[];
    assert.equal(afterMixed.length, 2, 'Q8: retains both existing and newly restored batches');
    const keptLocal = afterMixed.find((b) => b.id === 'batch_existing_local')!;
    const addedNew = afterMixed.find((b) => b.id === 'batch_new_from_backup')!;
    assert.equal(keptLocal.status, 'completed', 'skip must NOT overwrite existing batch');
    assert.equal(keptLocal.sourceCount, 1);
    assert.equal(addedNew.direction, 'research_to_tracker');

    console.log('  [PASS] 9. Batch A: conflictStrategy="skip" restores new migration batches and preserves existing');
  }

  console.log('ALL Phase 2 tests passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
