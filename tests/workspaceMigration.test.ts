import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearMigrationBatchHistory,
  executeWorkspaceMigration,
  planWorkspaceMigration,
  rollbackMigrationBatch,
  verifyMigrationResult,
} from '../src/services/workspaceMigrationService';
import {
  createBlankReferenceRecord,
  createBlankResearchRecord,
  createDefaultResearchBuddyAccess,
} from '../src/utils/referenceUtils';
import {
  MigrationBatchRecord,
  ReferenceAssetRecord,
  ResearchRecord,
  SourceReferenceRecord,
} from '../src/types/models';

function makeAsset(id: string, hash: string, fileName = 'sample.png'): ReferenceAssetRecord {
  const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  return {
    id,
    hash,
    blob: new Blob([bytes], { type: 'image/png' }),
    mimeType: 'image/png',
    fileName,
    size: bytes.byteLength,
    createdAt: 1700000000000,
  };
}

function makeTrackerRecord(
  idx: number,
  overrides: Partial<SourceReferenceRecord> = {}
): SourceReferenceRecord {
  return createBlankReferenceRecord({
    id: `trk_${idx}`,
    title: `Sample Reference ${idx}`,
    sourceUrl: `https://example.org/doc-${idx}`,
    creator: `Author ${idx}`,
    publisherOrPlatform: 'Archive Press',
    publicationDate: '2024-05-01',
    dateAdded: 1700001000000 + idx * 1000,
    updatedAt: 1700002000000 + idx * 1000,
    category: 'Research',
    referenceType: 'document',
    folderName: 'Project Alpha / Research Notes / Images',
    folderPath: ['Project Alpha', 'Research Notes', 'Images'],
    notes: `Neutral notes for Document ${idx}`,
    tags: ['alpha', 'sample'],
    copyrightStatus: 'creative_commons',
    usagePermission: 'educational_use',
    commercialUse: 'not_allowed',
    attribution: 'required',
    rightsNotes: 'CC BY-NC 4.0',
    linkStatus: 'available',
    linkCheckedAt: 1700003000000,
    linkStatusDetail: 'HTTP 200',
    ...overrides,
  });
}

function makeResearchRecord(
  idx: number,
  overrides: Partial<ResearchRecord> = {}
): ResearchRecord {
  return createBlankResearchRecord({
    id: `res_${idx}`,
    title: `Document ${idx}`,
    sourceUrl: `https://example.org/research-${idx}`,
    sourceName: 'Neutral Repository',
    sourceType: 'article',
    publicationDate: '2023-11-12',
    periodDescribed: '2020-2023',
    authorOrCreator: `Researcher ${idx}`,
    regionContext: 'Region A',
    subject: 'Subject Alpha',
    category: 'Primary Sources',
    folderName: 'Project Alpha / Archive',
    folderPath: ['Project Alpha', 'Archive'],
    tags: ['beta', 'archive'],
    userNotes: `User notes for Document ${idx}`,
    originalContent: `Original excerpt content for Document ${idx}`,
    sourceOriginKind: 'user_import',
    copyrightStatus: 'public_domain',
    licenseDetails: 'Public Domain Mark 1.0',
    attributionText: 'Courtesy of Neutral Repository',
    usagePermission: 'personal_reference_only',
    verificationStatus: 'verified_by_user',
    evidenceStrength: 'well_supported',
    relatedRecordIds: ['rel_a', 'rel_b'],
    buddyAccess: createDefaultResearchBuddyAccess(),
    dateAdded: 1710001000000 + idx * 1000,
    updatedAt: 1710002000000 + idx * 1000,
    ...overrides,
  });
}

async function runTests() {
  console.log('Running Phase 5: Workspace Migration Service tests...');

  // 1. Static & runtime Zero-AI / Anti-AI guarantee (Q1)
  {
    const serviceSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/services/workspaceMigrationService.ts'),
      'utf8'
    );
    for (const forbidden of [
      'aiBuddyService',
      'localModelClient',
      'researchAiService',
      'buddyContextService',
      'apiKey',
    ]) {
      assert.ok(
        !serviceSrc.includes(forbidden),
        `workspaceMigrationService.ts must not reference "${forbidden}"`
      );
    }

    const origFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      throw new Error('Network call forbidden during Anti-AI migration!');
    }) as typeof fetch;

    try {
      const assets = [makeAsset('asset_1', 'a'.repeat(64))];
      const trk = [makeTrackerRecord(1, { assetId: 'asset_1', contentHash: 'a'.repeat(64) })];
      const plan = planWorkspaceMigration({
        direction: 'tracker_to_research',
        sourceTrackerRecords: trk,
        destinationResearchRecords: [],
        referenceAssets: assets,
        duplicatePolicy: 'skip',
        currentMode: 'anti_ai',
      });
      const exec = executeWorkspaceMigration({
        plan,
        sourceTrackerRecords: trk,
        destinationResearchRecords: [],
        existingBatches: [],
        now: 1750000000000,
      });
      const verify = verifyMigrationResult({
        batch: exec.batch,
        sourceTrackerRecords: trk,
        destinationResearchRecords: exec.createdResearchRecords,
        referenceAssets: assets,
      });
      assert.equal(verify.ok, true);
      assert.equal(fetchCalls, 0);
      rollbackMigrationBatch({
        batchId: exec.batch.id,
        existingBatches: exec.allBatches,
        sourceReferences: trk,
        researchRecords: exec.createdResearchRecords,
        now: 1750000005000,
      });
      assert.equal(fetchCalls, 0);
    } finally {
      globalThis.fetch = origFetch;
    }
    console.log('  [PASS] 1. Zero-AI imports & zero-network Anti-AI Mode guarantee (Q1)');
  }

  // 2. 958-record Tracker -> Research 1:1 fidelity, Q4 timestamps, Q5/Q6 folder hierarchy, Buddy off
  {
    const trk958 = Array.from({ length: 958 }, (_, i) =>
      makeTrackerRecord(i + 1, {
        title: `Sample Reference ${i + 1}`,
        sourceUrl: `https://example.org/ref/${i + 1}`,
      })
    );
    const snapshotBefore = JSON.stringify(trk958);
    const migratedAt = 1760000000000;

    const plan = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: trk958,
      destinationResearchRecords: [],
      referenceAssets: [],
      duplicatePolicy: 'skip',
      flattenFolders: false,
      currentMode: 'anti_ai',
    });
    assert.equal(plan.summary.totalSource, 958);
    assert.equal(plan.summary.createCount, 958);

    const exec = executeWorkspaceMigration({
      plan,
      sourceTrackerRecords: trk958,
      destinationResearchRecords: [],
      existingBatches: [],
      now: migratedAt,
    });
    assert.equal(exec.createdResearchRecords.length, 958);
    assert.equal(exec.batch.failedCount, 0);

    // Original source records untouched (copy-first)
    assert.equal(JSON.stringify(trk958), snapshotBefore);

    // Spot-check Q4, Q6, Q2, Buddy invariants
    const first = exec.createdResearchRecords[0];
    assert.equal(first.dateAdded, trk958[0].dateAdded);
    assert.equal(first.updatedAt, trk958[0].updatedAt);
    assert.equal(first.migrationProvenance?.migratedAt, migratedAt);
    assert.deepEqual(first.folderPath, ['Project Alpha', 'Research Notes', 'Images']);
    assert.equal(first.folderName, 'Project Alpha / Research Notes / Images');
    assert.equal(first.migratedExtras?.commercialUse, 'not_allowed');
    assert.equal(first.migratedExtras?.attribution, 'required');
    assert.equal(first.migratedExtras?.linkStatus, 'available');
    assert.equal(first.buddyAccess.allowRecord, false);
    assert.equal(first.buddyAccess.allowDocuments, false);
    assert.equal(first.buddyAccess.allowImages, false);
    assert.equal(first.buddyAccess.allowNotes, false);
    assert.equal(first.buddyAccess.allowAiEvaluations, false);

    const verify = verifyMigrationResult({
      batch: exec.batch,
      sourceTrackerRecords: trk958,
      destinationResearchRecords: exec.createdResearchRecords,
      referenceAssets: [],
    });
    assert.equal(verify.ok, true);
    assert.equal(verify.actualCreated, 958);
    assert.equal(verify.timestampMismatches, 0);
    assert.equal(verify.nonFalseBuddyNewRecords, 0);

    // Check flatten option (Q5)
    const flatPlan = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: [trk958[0]],
      destinationResearchRecords: [],
      referenceAssets: [],
      duplicatePolicy: 'skip',
      flattenFolders: true,
      currentMode: 'anti_ai',
    });
    const flatExec = executeWorkspaceMigration({
      plan: flatPlan,
      sourceTrackerRecords: [trk958[0]],
      destinationResearchRecords: [],
      existingBatches: [],
    });
    assert.equal(flatExec.createdResearchRecords[0].folderName, 'Images');
    assert.deepEqual(flatExec.createdResearchRecords[0].folderPath, [
      'Project Alpha',
      'Research Notes',
      'Images',
    ]);

    console.log('  [PASS] 2. 958-record Tracker -> Research fidelity, Q4/Q5/Q6 & Buddy off');
  }

  // 3. Q2/Q3 Research -> Tracker strips AI fields & round-trips non-AI extras cleanly
  {
    const res = makeResearchRecord(1, {
      aiEvaluation: {
        reliabilityLabel: 'well_supported',
        summary: 'AI summary that must never enter Tracker',
        credibilityNotes: 'Internal AI note',
        modelLabel: 'model-test',
        evaluatedAt: 1710009000000,
      },
      aiCopyrightAssessment: {
        label: 'license_identified',
        summary: 'AI copyright summary that must never enter Tracker',
        modelLabel: 'model-test',
        evaluatedAt: 1710009000000,
      },
      buddyAccess: {
        allowRecord: true,
        allowDocuments: true,
        allowImages: true,
        allowNotes: true,
        allowAiEvaluations: true,
        buddyOverrides: { buddy_a: { allowRecord: false } },
      },
      migratedExtras: {
        commercialUse: 'allowed',
        attribution: 'not_required',
        linkStatus: 'redirected',
        extraFields: {
          customNote: 'keep-me',
          aiEvaluation: 'smuggled-must-be-stripped',
        } as never,
      },
    });

    const planToTracker = planWorkspaceMigration({
      direction: 'research_to_tracker',
      sourceResearchRecords: [res],
      destinationTrackerRecords: [],
      referenceAssets: [],
      duplicatePolicy: 'skip',
      currentMode: 'ai',
    });
    assert.equal(planToTracker.summary.excludedAiFieldRecords, 1);
    assert.ok(planToTracker.items[0].excludedFieldNames.includes('aiEvaluation'));
    assert.ok(planToTracker.items[0].excludedFieldNames.includes('aiCopyrightAssessment'));
    assert.ok(planToTracker.items[0].excludedFieldNames.includes('buddyAccess'));

    const execToTracker = executeWorkspaceMigration({
      plan: planToTracker,
      sourceResearchRecords: [res],
      destinationTrackerRecords: [],
      existingBatches: [],
      now: 1760001000000,
    });
    const trkRec = execToTracker.createdTrackerRecords[0];
    const rawTrk = trkRec as unknown as Record<string, unknown>;
    assert.equal('aiEvaluation' in rawTrk, false);
    assert.equal('aiCopyrightAssessment' in rawTrk, false);
    assert.equal('buddyAccess' in rawTrk, false);
    assert.equal(trkRec.migratedExtras?.periodDescribed, '2020-2023');
    assert.equal(trkRec.migratedExtras?.regionContext, 'Region A');
    assert.equal(trkRec.migratedExtras?.subject, 'Subject Alpha');
    assert.equal(trkRec.migratedExtras?.verificationStatus, 'verified_by_user');
    assert.equal(trkRec.migratedExtras?.evidenceStrength, 'well_supported');
    assert.equal(trkRec.migratedExtras?.extraFields?.customNote, 'keep-me');
    assert.equal(trkRec.migratedExtras?.extraFields?.aiEvaluation, undefined);

    const verifyToTracker = verifyMigrationResult({
      batch: execToTracker.batch,
      sourceResearchRecords: [res],
      destinationTrackerRecords: execToTracker.createdTrackerRecords,
      referenceAssets: [],
    });
    assert.equal(verifyToTracker.ok, true);
    assert.equal(verifyToTracker.forbiddenAiLeaks, 0);

    // Round-trip back Tracker -> Research
    const planBack = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: [trkRec],
      destinationResearchRecords: [],
      referenceAssets: [],
      duplicatePolicy: 'skip',
      currentMode: 'anti_ai',
    });
    const execBack = executeWorkspaceMigration({
      plan: planBack,
      sourceTrackerRecords: [trkRec],
      destinationResearchRecords: [],
      existingBatches: execToTracker.allBatches,
      now: 1760002000000,
    });
    const restoredRes = execBack.createdResearchRecords[0];
    assert.equal(restoredRes.periodDescribed, '2020-2023');
    assert.equal(restoredRes.regionContext, 'Region A');
    assert.equal(restoredRes.subject, 'Subject Alpha');
    assert.equal(restoredRes.originalContent, res.originalContent);
    assert.equal(restoredRes.verificationStatus, 'verified_by_user');
    assert.equal(restoredRes.evidenceStrength, 'well_supported');
    assert.equal(restoredRes.migratedExtras?.extraFields?.customNote, 'keep-me');
    assert.equal(restoredRes.buddyAccess.allowRecord, false);
    assert.equal(restoredRes.buddyAccess.allowAiEvaluations, false);
    console.log('  [PASS] 3. Q2/Q3 AI exclusion & round-trip metadata preservation');
  }

  // 4. Matching rules (never title alone) & non-widening Buddy permissions on update
  {
    const sameTitleSrc = makeTrackerRecord(10, {
      title: 'Shared Title',
      sourceUrl: 'https://example.org/unique-a',
      contentHash: undefined,
    });
    const sameTitleDest = makeResearchRecord(10, {
      title: 'Shared Title',
      sourceUrl: 'https://example.org/unique-b',
      contentHash: undefined,
      buddyAccess: {
        allowRecord: true,
        allowDocuments: false,
        allowImages: false,
        allowNotes: true,
        allowAiEvaluations: false,
      },
    });
    const planNoMatch = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: [sameTitleSrc],
      destinationResearchRecords: [sameTitleDest],
      referenceAssets: [],
      duplicatePolicy: 'skip',
      currentMode: 'ai',
    });
    assert.equal(planNoMatch.items[0].action, 'create');

    // Match by normalized URL & update existing
    const matchingSrc = makeTrackerRecord(11, {
      title: 'Updated Title',
      sourceUrl: 'https://EXAMPLE.ORG/unique-b/',
      notes: 'Updated notes from Tracker',
    });
    const planUpdate = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: [matchingSrc],
      destinationResearchRecords: [sameTitleDest],
      referenceAssets: [],
      duplicatePolicy: 'update_existing',
      currentMode: 'ai',
    });
    assert.equal(planUpdate.items[0].action, 'update');
    assert.equal(planUpdate.items[0].matchReason, 'source_url');

    const execUpdate = executeWorkspaceMigration({
      plan: planUpdate,
      sourceTrackerRecords: [matchingSrc],
      destinationResearchRecords: [sameTitleDest],
      existingBatches: [],
      now: 1760003000000,
    });
    const updated = execUpdate.updatedResearchRecords[0];
    assert.equal(updated.id, sameTitleDest.id);
    assert.equal(updated.title, 'Updated Title');
    assert.equal(updated.buddyAccess.allowRecord, true);
    assert.equal(updated.buddyAccess.allowNotes, true);
    assert.equal(updated.buddyAccess.allowAiEvaluations, false);
    assert.ok(execUpdate.batch.items[0].overwriteSnapshot);
    assert.equal(
      execUpdate.batch.items[0].overwriteSnapshot?.overwrittenFields.title,
      'Shared Title'
    );
    console.log('  [PASS] 4. Dedup never matches title alone; update preserves Buddy permissions & captures Option B snapshot');
  }

  // 5. Selective Rollback: unedited delete, Option B restore, protect edited, preserve shared assets (incl. trashed)
  {
    const sharedAsset = makeAsset('asset_shared', 'b'.repeat(64));
    const trkCreated = makeTrackerRecord(20, {
      assetId: sharedAsset.id,
      contentHash: sharedAsset.hash,
    });
    const trkEditedAfter = makeTrackerRecord(21, {
      sourceUrl: 'https://example.org/edited-after',
    });
    const trkForUpdate = makeTrackerRecord(22, {
      title: 'New Migrated Title',
      sourceUrl: 'https://example.org/preexisting',
      notes: 'Overwritten notes',
    });
    const existingRes = makeResearchRecord(22, {
      title: 'Original Preexisting Title',
      sourceUrl: 'https://example.org/preexisting',
      userNotes: 'Original Preexisting Notes',
      folderName: undefined,
      folderPath: undefined,
    });

    const plan = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: [trkCreated, trkEditedAfter, trkForUpdate],
      destinationResearchRecords: [existingRes],
      referenceAssets: [sharedAsset],
      duplicatePolicy: 'update_existing',
      currentMode: 'anti_ai',
    });
    const exec = executeWorkspaceMigration({
      plan,
      sourceTrackerRecords: [trkCreated, trkEditedAfter, trkForUpdate],
      destinationResearchRecords: [existingRes],
      existingBatches: [],
      now: 1760004000000,
    });

    // Simulate user editing record 21 AFTER migration
    const editedRes21: ResearchRecord = {
      ...exec.createdResearchRecords[1],
      userNotes: 'New user edits that MUST NOT be lost!',
      updatedAt: 1760005000000,
    };

    // Simulate original tracker record 20 moved to Trash (still owns asset!)
    const trkCreatedInTrash: SourceReferenceRecord = {
      ...trkCreated,
      isDeleted: true,
      deletedAt: 1760004500000,
    };

    const allResearch = [
      exec.createdResearchRecords[0],
      editedRes21,
      exec.updatedResearchRecords[0],
    ];
    const rollback = rollbackMigrationBatch({
      batchId: exec.batch.id,
      existingBatches: exec.allBatches,
      sourceReferences: [trkCreatedInTrash, trkEditedAfter, trkForUpdate],
      researchRecords: allResearch,
      now: 1760006000000,
    });

    assert.equal(rollback.batch.status, 'partially_rolled_back');
    assert.deepEqual(rollback.deletedResearchIds, [exec.createdResearchRecords[0].id]);
    assert.deepEqual(rollback.protectedIds, [editedRes21.id]);
    assert.equal(rollback.restoredResearchRecords.length, 1);
    assert.equal(rollback.restoredResearchRecords[0].title, 'Original Preexisting Title');
    assert.equal(rollback.restoredResearchRecords[0].userNotes, 'Original Preexisting Notes');
    // Originally empty folderName restored verbatim and originally undefined folderPath removed cleanly
    assert.equal(rollback.restoredResearchRecords[0].folderName, existingRes.folderName);
    assert.equal(rollback.restoredResearchRecords[0].folderName, '');
    assert.equal(rollback.restoredResearchRecords[0].folderPath, undefined);
    // Shared asset preserved because trashed record still references it
    assert.deepEqual(rollback.orphanSafeAssetIdsToKeep, [sharedAsset.id]);
    assert.deepEqual(rollback.unreferencedAssetIds, []);
    console.log('  [PASS] 5. Selective rollback restores Option B snapshot, protects edited & trashed-asset ownership');
  }

  // 6. Q8 Unlimited history retention & explicit clearMigrationBatchHistory confirmation
  {
    let batches: MigrationBatchRecord[] = [];
    for (let i = 0; i < 30; i++) {
      const trk = makeTrackerRecord(100 + i);
      const p = planWorkspaceMigration({
        direction: 'tracker_to_research',
        sourceTrackerRecords: [trk],
        destinationResearchRecords: [],
        referenceAssets: [],
        duplicatePolicy: 'skip',
        currentMode: 'anti_ai',
      });
      const e = executeWorkspaceMigration({
        plan: p,
        sourceTrackerRecords: [trk],
        destinationResearchRecords: [],
        existingBatches: batches,
        now: 1760000000000 + i * 1000,
      });
      batches = e.allBatches;
    }
    assert.equal(batches.length, 30);

    assert.throws(() =>
      clearMigrationBatchHistory({ existingBatches: batches, confirmed: false })
    );
    const cleared = clearMigrationBatchHistory({
      existingBatches: batches,
      confirmed: true,
    });
    assert.equal(cleared.batches.length, 0);
    assert.equal(cleared.clearedCount, 30);
    console.log('  [PASS] 6. Q8 history retention (30 batches) & explicit clear confirmation');
  }

  // 7. Batch A / Medium #5: Atomic commit rollback on failure
  {
    const { commitAndVerifyWorkspaceMigration } = await import(
      '../src/services/workspaceMigrationService'
    );
    const trk = [makeTrackerRecord(201)];
    const plan = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: trk,
      destinationResearchRecords: [],
      referenceAssets: [],
      duplicatePolicy: 'skip',
      currentMode: 'anti_ai',
    });
    const exec = executeWorkspaceMigration({
      plan,
      sourceTrackerRecords: trk,
      destinationResearchRecords: [],
      existingBatches: [],
      now: 1765000000000,
    });

    const outcome = await commitAndVerifyWorkspaceMigration({
      result: exec,
      sourceTrackerRecords: trk,
      previousTrackerRecords: trk,
      previousResearchRecords: [],
      referenceAssets: [],
      commitAtomic: async () => {
        throw new Error('QuotaExceededError simulated in atomic tx');
      },
      readPersistedState: async () => ({
        sourceReferences: trk,
        researchRecords: [],
        referenceAssets: [],
        migrationBatches: [],
      }),
    });
    assert.equal(outcome.ok, false);
    assert.equal(outcome.atomicUsed, true);
    assert.equal(outcome.partialFailure, false);
    assert.equal(outcome.compensated, true);
    assert.ok(outcome.errorMessage?.includes('no records or batch history were modified'));
    console.log('  [PASS] 7. Batch A: atomic commit abort leaves zero partial records');
  }

  // 8. Batch A / Medium #5: Sequential failure on migrationBatches -> compensation succeeds vs fails
  {
    const { commitAndVerifyWorkspaceMigration } = await import(
      '../src/services/workspaceMigrationService'
    );
    const trk = [makeTrackerRecord(202, { sourceUrl: 'https://example.org/comp-1' })];
    const existingRes = makeResearchRecord(202, {
      title: 'Original Title Before Update',
      sourceUrl: 'https://example.org/comp-1',
    });
    const trkCreate = makeTrackerRecord(203, { sourceUrl: 'https://example.org/comp-2' });
    const plan = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: [trk[0], trkCreate],
      destinationResearchRecords: [existingRes],
      referenceAssets: [],
      duplicatePolicy: 'update_existing',
      currentMode: 'anti_ai',
    });
    const exec = executeWorkspaceMigration({
      plan,
      sourceTrackerRecords: [trk[0], trkCreate],
      destinationResearchRecords: [existingRes],
      existingBatches: [],
      now: 1765001000000,
    });

    // 8a. Compensation succeeds
    let storedResearch: ResearchRecord[] = [existingRes];
    let storedBatches: MigrationBatchRecord[] = [];
    const compOk = await commitAndVerifyWorkspaceMigration({
      result: exec,
      sourceTrackerRecords: [trk[0], trkCreate],
      previousTrackerRecords: [trk[0], trkCreate],
      previousResearchRecords: [existingRes],
      referenceAssets: [],
      saveResearchRecordsBatch: async (recs) => {
        const m = new Map(storedResearch.map((r) => [r.id, r]));
        for (const r of recs) m.set(r.id, r);
        storedResearch = Array.from(m.values());
      },
      deleteResearchRecordsBatch: async (ids) => {
        const set = new Set(ids);
        storedResearch = storedResearch.filter((r) => !set.has(r.id));
      },
      saveMigrationBatches: async () => {
        throw new Error('Failed to write appMeta');
      },
      readPersistedState: async () => ({
        sourceReferences: [trk[0], trkCreate],
        researchRecords: storedResearch,
        referenceAssets: [],
        migrationBatches: storedBatches,
      }),
    });
    assert.equal(compOk.ok, false);
    assert.equal(compOk.compensated, true);
    assert.equal(compOk.partialFailure, false);
    assert.equal(storedResearch.length, 1);
    assert.equal(storedResearch[0].title, 'Original Title Before Update');

    // 8b. Compensation ALSO fails -> explicit partialFailure with batch ID
    const compFail = await commitAndVerifyWorkspaceMigration({
      result: exec,
      sourceTrackerRecords: [trk[0], trkCreate],
      previousTrackerRecords: [trk[0], trkCreate],
      previousResearchRecords: [existingRes],
      referenceAssets: [],
      saveResearchRecordsBatch: async () => {
        // succeed initial write
      },
      deleteResearchRecordsBatch: async () => {
        throw new Error('Delete unavailable during compensation');
      },
      saveMigrationBatches: async () => {
        throw new Error('Failed to write appMeta');
      },
      readPersistedState: async () => ({
        sourceReferences: [trk[0], trkCreate],
        researchRecords: storedResearch,
        referenceAssets: [],
        migrationBatches: storedBatches,
      }),
    });
    assert.equal(compFail.ok, false);
    assert.equal(compFail.partialFailure, true);
    assert.equal(compFail.compensated, false);
    assert.ok(compFail.errorMessage?.includes(exec.batch.id));
    assert.ok(compFail.warnings.some((w) => w.includes(exec.batch.id)));
    console.log('  [PASS] 8. Batch A: sequential batch-history failure compensates or flags partialFailure explicitly');
  }

  // 9. Batch A / Medium #5: Verification re-reads actual persisted storage and catches mismatches
  {
    const { commitAndVerifyWorkspaceMigration } = await import(
      '../src/services/workspaceMigrationService'
    );
    const trk = [makeTrackerRecord(204)];
    const plan = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: trk,
      destinationResearchRecords: [],
      referenceAssets: [],
      duplicatePolicy: 'skip',
      currentMode: 'anti_ai',
    });
    const exec = executeWorkspaceMigration({
      plan,
      sourceTrackerRecords: trk,
      destinationResearchRecords: [],
      existingBatches: [],
      now: 1765002000000,
    });

    // Missing batch entry & tampered timestamp in persisted storage
    const mismatch = await commitAndVerifyWorkspaceMigration({
      result: exec,
      sourceTrackerRecords: trk,
      previousTrackerRecords: trk,
      previousResearchRecords: [],
      referenceAssets: [],
      commitAtomic: async () => {},
      readPersistedState: async () => ({
        sourceReferences: trk,
        researchRecords: [
          { ...exec.createdResearchRecords[0], updatedAt: 999999999 },
        ],
        referenceAssets: [],
        migrationBatches: [], // missing batch!
      }),
    });
    assert.equal(mismatch.ok, false);
    assert.equal(mismatch.persistedBatchFound, false);
    assert.equal(mismatch.verification?.timestampMismatches, 1);
    assert.ok(
      mismatch.verification?.issues.some((i) => i.includes('not found in persisted migration history'))
    );

    // Missing readPersistedState must NOT falsely report ok: true
    const noReader = await commitAndVerifyWorkspaceMigration({
      result: exec,
      sourceTrackerRecords: trk,
      previousTrackerRecords: trk,
      previousResearchRecords: [],
      referenceAssets: [],
      commitAtomic: async () => {},
    });
    assert.equal(noReader.ok, false);
    console.log('  [PASS] 9. Batch A: post-write verification detects persisted storage mismatches');
  }

  // 10. Batch A / Medium #5: Modal reopen state reset guard never interrupts active operations
  {
    const { shouldResetMigrationModalState } = await import(
      '../src/services/workspaceMigrationService'
    );
    assert.equal(
      shouldResetMigrationModalState({ wasOpen: false, isOpen: true, busy: false, trashBusy: false }),
      true
    );
    assert.equal(
      shouldResetMigrationModalState({ wasOpen: true, isOpen: true, busy: false, trashBusy: false }),
      false
    );
    assert.equal(
      shouldResetMigrationModalState({ wasOpen: false, isOpen: false, busy: false, trashBusy: false }),
      false
    );
    assert.equal(
      shouldResetMigrationModalState({ wasOpen: false, isOpen: true, busy: true, trashBusy: false }),
      false
    );
    assert.equal(
      shouldResetMigrationModalState({ wasOpen: false, isOpen: true, busy: false, trashBusy: true }),
      false
    );
    console.log('  [PASS] 10. Batch A: modal reopen state reset guard protects active operations');
  }

  // 11. Batch B-Fix 1: Non-destructive flattenFolders parity & parent-folder recovery across all folder shapes
  {
    const { applyFolderHierarchyPolicy } = await import('../src/services/bulkImportParsers');
    const sources: SourceReferenceRecord[] = [
      createBlankReferenceRecord({
        id: 'trk_flat_nested',
        title: 'Nested Record',
        folderPath: ['Project Alpha', 'Research Notes', 'Images'],
        folderName: 'Project Alpha / Research Notes / Images',
      }),
      createBlankReferenceRecord({
        id: 'trk_flat_legacy',
        title: 'Legacy Flat',
        folderName: 'Studies',
      }),
      createBlankReferenceRecord({
        id: 'trk_flat_root',
        title: 'Root Record',
      }),
      createBlankReferenceRecord({
        id: 'trk_flat_empty',
        title: 'Empty Folder',
        folderName: '   ',
        folderPath: [],
      }),
    ];

    const preservedPlan = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: sources,
      destinationResearchRecords: [],
      referenceAssets: [],
      duplicatePolicy: 'skip',
      flattenFolders: false,
      currentMode: 'anti_ai',
    });

    const pNested = preservedPlan.items.find((i) => i.sourceRecordId === 'trk_flat_nested')!;
    assert.deepEqual(pNested.folderPath, ['Project Alpha', 'Research Notes', 'Images']);
    assert.equal(pNested.folderName, 'Project Alpha / Research Notes / Images');

    const pLegacy = preservedPlan.items.find((i) => i.sourceRecordId === 'trk_flat_legacy')!;
    assert.deepEqual(pLegacy.folderPath, ['Studies']);
    assert.equal(pLegacy.folderName, 'Studies');

    const pRoot = preservedPlan.items.find((i) => i.sourceRecordId === 'trk_flat_root')!;
    assert.equal(pRoot.folderPath, undefined);
    assert.equal(pRoot.folderName, undefined);

    const pEmpty = preservedPlan.items.find((i) => i.sourceRecordId === 'trk_flat_empty')!;
    assert.equal(pEmpty.folderPath, undefined);
    assert.equal(pEmpty.folderName, undefined);

    const flatPlan = planWorkspaceMigration({
      direction: 'tracker_to_research',
      sourceTrackerRecords: sources,
      destinationResearchRecords: [],
      referenceAssets: [],
      duplicatePolicy: 'skip',
      flattenFolders: true,
      currentMode: 'anti_ai',
    });

    const nested = flatPlan.items.find((i) => i.sourceRecordId === 'trk_flat_nested')!;
    assert.deepEqual(
      { folderPath: nested.folderPath, folderName: nested.folderName },
      applyFolderHierarchyPolicy(['Project Alpha', 'Research Notes', 'Images'], true)
    );
    assert.equal(nested.folderName, 'Images');
    assert.deepEqual(nested.folderPath, ['Project Alpha', 'Research Notes', 'Images']);

    const legacy = flatPlan.items.find((i) => i.sourceRecordId === 'trk_flat_legacy')!;
    assert.equal(legacy.folderName, 'Studies');
    assert.deepEqual(legacy.folderPath, ['Studies']);

    const root = flatPlan.items.find((i) => i.sourceRecordId === 'trk_flat_root')!;
    assert.equal(root.folderName, undefined);
    assert.equal(root.folderPath, undefined);

    const empty = flatPlan.items.find((i) => i.sourceRecordId === 'trk_flat_empty')!;
    assert.equal(empty.folderName, undefined);
    assert.equal(empty.folderPath, undefined);

    // Parent-folder recovery test: flattened Research record migrated back with flattenFolders: false
    const flatExec = executeWorkspaceMigration({
      plan: flatPlan,
      sourceTrackerRecords: sources,
      destinationResearchRecords: [],
      existingBatches: [],
    });
    const flattenedNestedRes = flatExec.createdResearchRecords.find(
      (r) => r.title === 'Nested Record'
    )!;
    assert.equal(flattenedNestedRes.folderName, 'Images');
    assert.deepEqual(flattenedNestedRes.folderPath, ['Project Alpha', 'Research Notes', 'Images']);

    const recoverPlan = planWorkspaceMigration({
      direction: 'research_to_tracker',
      sourceResearchRecords: [flattenedNestedRes],
      destinationTrackerRecords: [],
      referenceAssets: [],
      duplicatePolicy: 'keep_both',
      flattenFolders: false,
      currentMode: 'anti_ai',
    });
    const recovered = recoverPlan.items[0];
    assert.deepEqual(recovered.folderPath, ['Project Alpha', 'Research Notes', 'Images']);
    assert.equal(recovered.folderName, 'Project Alpha / Research Notes / Images');

    console.log('  [PASS] 11. Batch B-Fix 1: flattenFolders preserves full folderPath and recovers parent folders');
  }

  // 12. Batch C (C4): countAssetOwnership excludes records being trashed cleanly
  {
    const { countAssetOwnership } = await import('../src/services/referenceAssets');
    const sharedAssetId = 'asset_shared_c4';
    const trkOnly = makeTrackerRecord(301, { assetId: sharedAssetId });
    const resActive = makeResearchRecord(301, { assetId: sharedAssetId });
    const resTrashed = makeResearchRecord(302, {
      assetId: 'asset_trashed_owner_c4',
      isDeleted: true,
      deletedAt: 1700000000000,
    });
    const trkTrashedPeer = makeTrackerRecord(302, { assetId: 'asset_trashed_owner_c4' });

    // Excluding trashed Tracker record still sees active Research owner
    const afterTrashShared = countAssetOwnership(
      sharedAssetId,
      [trkOnly],
      [resActive],
      new Set([trkOnly.id])
    );
    assert.equal(afterTrashShared.isShared, true);
    assert.equal(afterTrashShared.activeTrackerRefs, 0);
    assert.equal(afterTrashShared.activeResearchRefs, 1);

    // Excluding the sole owner reports totalRefs === 0
    const afterTrashSole = countAssetOwnership(
      sharedAssetId,
      [trkOnly],
      [],
      new Set([trkOnly.id])
    );
    assert.equal(afterTrashSole.isShared, false);
    assert.equal(afterTrashSole.totalRefs, 0);

    // Trashed Research peer still protects recovery ownership
    const trashedPeerCheck = countAssetOwnership(
      'asset_trashed_owner_c4',
      [trkTrashedPeer],
      [resTrashed],
      new Set([trkTrashedPeer.id])
    );
    assert.equal(trashedPeerCheck.isShared, true);
    assert.equal(trashedPeerCheck.trashedResearchRefs, 1);

    console.log('  [PASS] 12. Batch C (C4): countAssetOwnership accurately excludes trashed batch IDs and protects active/trashed owners');
  }

  console.log('ALL Phase 5 + Batch A/B/B-Fix 1/C tests passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
