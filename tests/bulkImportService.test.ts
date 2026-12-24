import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  buildBulkImportPlan,
  BulkImportExistingState,
  BulkImportStorageAdapter,
  executeBulkImportPlan,
  formatBulkImportErrorReportCsv,
  formatBulkImportErrorReportJson,
  parseNativeResearchMarkdownExport,
  parseNativeTrackerMarkdownExport,
} from '../src/services/bulkImportService';
import { computeBlobSha256 } from '../src/services/referenceAssets';
import {
  ReferenceAssetRecord,
  ResearchRecord,
  SourceReferenceRecord,
} from '../src/types/models';
import {
  createBlankReferenceRecord,
  createBlankResearchRecord,
  exportReferencesToMarkdown,
  exportResearchRecordsToMarkdown,
} from '../src/utils/referenceUtils';

function createMemoryImportAdapter(
  initial: Partial<BulkImportExistingState> = {}
): {
  adapter: BulkImportStorageAdapter;
  state: BulkImportExistingState;
  batchWriteCounts: { refs: number; research: number; assets: number };
} {
  const state: BulkImportExistingState = {
    sourceReferences: [...(initial.sourceReferences ?? [])],
    researchRecords: [...(initial.researchRecords ?? [])],
    referenceAssets: [...(initial.referenceAssets ?? [])],
  };
  const batchWriteCounts = { refs: 0, research: 0, assets: 0 };

  const adapter: BulkImportStorageAdapter = {
    readExisting: async () => ({
      sourceReferences: [...state.sourceReferences],
      researchRecords: [...state.researchRecords],
      referenceAssets: [...state.referenceAssets],
    }),
    saveSourceReferencesBatch: async (records) => {
      batchWriteCounts.refs += 1;
      for (const r of records) {
        const idx = state.sourceReferences.findIndex((x) => x.id === r.id);
        if (idx >= 0) state.sourceReferences[idx] = r;
        else state.sourceReferences.push(r);
      }
    },
    saveResearchRecordsBatch: async (records) => {
      batchWriteCounts.research += 1;
      for (const r of records) {
        const idx = state.researchRecords.findIndex((x) => x.id === r.id);
        if (idx >= 0) state.researchRecords[idx] = r;
        else state.researchRecords.push(r);
      }
    },
    saveReferenceAssetsBatch: async (assets) => {
      batchWriteCounts.assets += 1;
      for (const a of assets) {
        const idx = state.referenceAssets.findIndex((x) => x.id === a.id);
        if (idx >= 0) state.referenceAssets[idx] = a;
        else state.referenceAssets.push(a);
      }
    },
  };

  return { adapter, state, batchWriteCounts };
}

function bytesToFile(bytes: Uint8Array, name: string, type = 'application/zip'): File {
  const buf = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  return new File([buf], name, { type });
}

async function runTests() {
  console.log('Running Phase 3: Unified Bulk Import Service tests...');

  // 1. CRITICAL ACCEPTANCE TEST: 958-record native Tracker Markdown export -> 958 individual ResearchRecords
  {
    const syntheticRecords: SourceReferenceRecord[] = [];
    for (let i = 1; i <= 958; i++) {
      const folderGroup = i % 3 === 0 ? 'Project Alpha / Research Notes / Images' : 'Project Alpha / Documents';
      syntheticRecords.push(
        createBlankReferenceRecord({
          id: `ref_synth_${i}`,
          title: `Document ${String(i).padStart(3, '0')}`,
          sourceUrl: `https://example.org/records/${i}`,
          creator: `Author ${i % 10}`,
          publisherOrPlatform: 'example.org',
          publicationDate: '2025-05-01',
          category: 'Sample Category',
          folderName: folderGroup,
          referenceType: i % 2 === 0 ? 'article' : 'image',
          tags: ['alpha', `grp_${i % 5}`],
          copyrightStatus: 'creative_commons',
          usagePermission: 'educational_use',
          commercialUse: 'requires_permission',
          attribution: 'required',
          rightsNotes: 'Sample license note',
          linkStatus: 'available',
          notes:
            i === 42
              ? 'Intro line\n\n## 2. Subheading Inside Notes\nDetail paragraph.\n\n```\n## 99. Code Block Heading\n```'
              : `Notes for Document ${String(i).padStart(3, '0')}.`,
          dateAdded: 1700000000000 + i,
          updatedAt: 1700000500000 + i,
        })
      );
    }

    const exportedMd = exportReferencesToMarkdown(syntheticRecords);
    const mdFile = new File([exportedMd], 'tracker-export-958.md', {
      type: 'text/markdown',
    });

    const mem = createMemoryImportAdapter();
    const plan = await buildBulkImportPlan(
      [{ file: mdFile }],
      {
        destination: 'research_library',
        duplicatePolicy: 'skip',
        chunkSize: 100,
      },
      mem.adapter
    );

    assert.equal(plan.nativeMarkdownExports.length, 1);
    const mdSummary = plan.nativeMarkdownExports[0];
    assert.equal(mdSummary.format, 'native_tracker_markdown');
    assert.equal(mdSummary.declaredRecordCount, 958);
    assert.equal(mdSummary.parsedRecordCount, 958);
    assert.equal(mdSummary.countMismatch, false);
    assert.equal(mdSummary.validRecordCount, 958);
    assert.equal(mdSummary.invalidRecordCount, 0);
    assert.equal(mdSummary.expectedDestinationCount, 958);
    assert.equal(plan.totalCandidateRecords, 958);
    assert.equal(plan.createCount, 958);

    const exec = await executeBulkImportPlan({ plan, adapter: mem.adapter });
    assert.equal(exec.status, 'completed');
    assert.equal(exec.succeeded, 958);
    assert.equal(exec.created, 958);
    assert.equal(exec.invalid, 0);
    assert.equal(exec.failed, 0);
    assert.equal(mem.state.researchRecords.length, 958, 'Must produce exactly 958 individual ResearchRecords');
    assert.ok(mem.batchWriteCounts.research >= 10, 'Uses chunked batch writes');

    // Verify record #42 kept internal subheadings inside userNotes without splitting falsely
    const rec42 = mem.state.researchRecords.find((r) => r.title === 'Document 042');
    assert.ok(rec42);
    assert.ok(rec42.userNotes.includes('## 2. Subheading Inside Notes'));
    assert.ok(rec42.userNotes.includes('## 99. Code Block Heading'));
    assert.deepEqual(rec42.folderPath, ['Project Alpha', 'Research Notes', 'Images']);
    assert.equal(rec42.folderName, 'Project Alpha / Research Notes / Images');
    assert.equal(rec42.verificationStatus, 'unverified');
    assert.equal(rec42.sourceOriginKind, 'user_import');
    assert.deepEqual(rec42.buddyAccess, {
      allowRecord: false,
      allowDocuments: false,
      allowImages: false,
      allowNotes: false,
      allowAiEvaluations: false,
    });
    assert.equal(rec42.migratedExtras?.commercialUse, 'requires_permission');
    assert.equal(rec42.migratedExtras?.attribution, 'required');
    assert.equal(rec42.migratedExtras?.linkStatus, 'available');

    console.log('  [PASS] 1. CRITICAL 958-record native Tracker Markdown -> 958 individual ResearchRecords');
  }

  // 2. Native Markdown count mismatch + partial invalid record isolation
  {
    const mdMismatch = [
      '# Source & Reference Export',
      '',
      'Exported: 2026-01-01T00:00:00.000Z',
      'Records: 5',
      '',
      '---',
      '',
      '## 1. Valid Sample A',
      '- **Source URL**: https://example.org/a',
      '- **Type**: article',
      '- **Rights**: copyright=unknown, permission=unknown, commercial=unknown, attribution=unknown',
      '',
      '## 2. Invalid Url Sample',
      '- **Source URL**: javascript:alert(1)',
      '- **Type**: website',
      '- **Rights**: copyright=unknown, permission=unknown, commercial=unknown, attribution=unknown',
      '',
    ].join('\n');

    const parsed = parseNativeTrackerMarkdownExport(mdMismatch, 'mismatch.md');
    assert.equal(parsed.detected, true);
    assert.equal(parsed.declaredRecordCount, 5);
    assert.equal(parsed.parsedRecordCount, 2);
    assert.equal(parsed.countMismatch, true);
    assert.equal(parsed.records[0].isValid, true);
    assert.equal(parsed.records[1].isValid, false);

    const mem = createMemoryImportAdapter();
    const plan = await buildBulkImportPlan(
      [{ file: new File([mdMismatch], 'mismatch.md', { type: 'text/markdown' }) }],
      { destination: 'research_library' },
      mem.adapter
    );
    const res = await executeBulkImportPlan({ plan, adapter: mem.adapter });
    assert.equal(res.created, 1);
    assert.equal(res.invalid, 1);
    assert.equal(res.errors.length, 1);
    assert.ok(formatBulkImportErrorReportCsv(res).includes('Invalid Url Sample'));
    assert.ok(JSON.parse(formatBulkImportErrorReportJson(res)).counts.invalid === 1);

    console.log('  [PASS] 2. Native Markdown count mismatch, invalid isolation & error reports');
  }

  // 3. Native Research Library Markdown -> Tracker strictly excludes AI sections (Q3)
  {
    const resRec = createBlankResearchRecord({
      id: 'res_md_1',
      title: 'Sample Source B',
      sourceUrl: 'https://example.org/b',
      userNotes: 'My manual note',
      originalContent: 'Original excerpt text',
      aiEvaluation: {
        reliabilityLabel: 'well_supported',
        summary: 'SECRET AI EVALUATION TEXT',
        credibilityNotes: 'Should never enter Tracker',
        modelLabel: 'model-test',
        evaluatedAt: 1700000000000,
      },
    });
    const resMd = exportResearchRecordsToMarkdown([resRec]);
    const parsedRes = parseNativeResearchMarkdownExport(resMd, 'research.md');
    assert.equal(parsedRes.detected, true);
    assert.equal(parsedRes.records.length, 1);
    assert.equal(parsedRes.records[0].hasExcludedAiSection, true);

    const mem = createMemoryImportAdapter();
    const plan = await buildBulkImportPlan(
      [{ file: new File([resMd], 'research.md', { type: 'text/markdown' }) }],
      { destination: 'source_reference_tracker' },
      mem.adapter
    );
    const exec = await executeBulkImportPlan({ plan, adapter: mem.adapter });
    assert.equal(exec.created, 1);
    const trackerRec = mem.state.sourceReferences[0];
    assert.equal(trackerRec.notes.includes('SECRET AI EVALUATION TEXT'), false);
    assert.equal('aiEvaluation' in trackerRec, false);
    assert.equal(trackerRec.migratedExtras?.originalContent, 'Original excerpt text');

    console.log('  [PASS] 3. Native Research Markdown -> Tracker excludes AI sections (Q3)');
  }

  // 4. Attachment matching: existing asset vs accompanying batch binary vs missing
  {
    const existingBytes = new Blob(['existing-binary-sample'], { type: 'image/png' });
    const existingHash = await computeBlobSha256(existingBytes);
    const existingAsset: ReferenceAssetRecord = {
      id: `asset_${existingHash}`,
      hash: existingHash,
      blob: existingBytes,
      mimeType: 'image/png',
      fileName: 'existing.png',
      size: existingBytes.size,
      createdAt: 1700000000000,
    };

    const batchBytes = new Blob(['batch-binary-sample'], { type: 'image/png' });
    const batchHash = await computeBlobSha256(batchBytes);
    const batchFile = new File([batchBytes], 'batch-sample.png', { type: 'image/png' });

    const mdWithRefs = exportReferencesToMarkdown([
      createBlankReferenceRecord({
        id: 'ref_att_1',
        title: 'Matched Existing',
        imageFileName: 'existing.png',
        contentHash: existingHash,
      }),
      createBlankReferenceRecord({
        id: 'ref_att_2',
        title: 'Matched In Batch',
        imageFileName: 'batch-sample.png',
        contentHash: batchHash,
      }),
      createBlankReferenceRecord({
        id: 'ref_att_3',
        title: 'Missing Binary',
        imageFileName: 'absent.png',
        contentHash: 'deadbeef'.repeat(8),
      }),
    ]);

    const mem = createMemoryImportAdapter({ referenceAssets: [existingAsset] });
    const plan = await buildBulkImportPlan(
      [
        { file: new File([mdWithRefs], 'with-assets.md', { type: 'text/markdown' }) },
        { file: batchFile },
      ],
      { destination: 'research_library', duplicatePolicy: 'keep_both' },
      mem.adapter
    );

    const existingItem = plan.items.find((i) => i.title === 'Matched Existing');
    const batchItem = plan.items.find((i) => i.title === 'Matched In Batch');
    const missingItem = plan.items.find((i) => i.title === 'Missing Binary');
    assert.equal(existingItem?.attachmentStatus, 'matched_existing');
    assert.equal(batchItem?.attachmentStatus, 'matched_in_batch');
    assert.equal(missingItem?.attachmentStatus, 'missing');

    const exec = await executeBulkImportPlan({ plan, adapter: mem.adapter });
    const missingSaved = mem.state.researchRecords.find((r) => r.title === 'Missing Binary');
    assert.equal(missingSaved?.assetId, undefined, 'Never fabricate missing asset');
    assert.equal(exec.reusedAssetCount >= 1, true);
    assert.equal(exec.createdAssetCount, 1);

    console.log('  [PASS] 4. Attachment SHA-256 matching (existing, in-batch, missing)');
  }

  // 5. Generic ZIP hierarchy (Q5/Q6), flatten toggle, security rejection (Q7), native backup detection
  {
    const zip = new JSZip();
    zip.file(
      'Project Alpha/Research Notes/doc-001.md',
      '---\ntitle: Doc One\nbuddyAccess: true\n---\n# Doc One\nSample body.'
    );
    zip.file('Project Alpha/Images/sample.png', new Uint8Array([137, 80, 78, 71, 1, 2, 3]));
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });

    const mem = createMemoryImportAdapter();
    const planHierarchy = await buildBulkImportPlan(
      [{ file: bytesToFile(zipBytes, 'bundle.zip') }],
      { destination: 'research_library', flattenFolders: false },
      mem.adapter
    );
    const mdItem = planHierarchy.items.find((i) => i.sourceFileName === 'doc-001.md');
    assert.deepEqual(mdItem?.folderPath, ['Project Alpha', 'Research Notes']);
    assert.equal(mdItem?.folderName, 'Project Alpha / Research Notes');
    assert.ok(mdItem?.warnings.some((w) => w.includes('buddyAccess')));

    const planFlat = await buildBulkImportPlan(
      [{ file: bytesToFile(zipBytes, 'bundle.zip') }],
      { destination: 'research_library', flattenFolders: true },
      mem.adapter
    );
    const mdFlat = planFlat.items.find((i) => i.sourceFileName === 'doc-001.md');
    assert.deepEqual(mdFlat?.folderPath, ['Project Alpha', 'Research Notes']);
    assert.equal(mdFlat?.folderName, 'Research Notes');

    // Unsafe traversal ZIP rejected cleanly
    const badZip = new JSZip();
    badZip.file('../evil.md', 'bad');
    const badBytes = await badZip.generateAsync({ type: 'uint8array' });
    const badPlan = await buildBulkImportPlan(
      [{ file: bytesToFile(badBytes, 'evil.zip') }],
      { destination: 'research_library' },
      mem.adapter
    );
    assert.ok(badPlan.securityViolations.length > 0);
    assert.equal(badPlan.items.length, 0);

    // Native backup ZIP detected (not silently flattened into records)
    const nativeZip = new JSZip();
    nativeZip.file(
      'backup.json',
      JSON.stringify({ appName: 'Messy Inspiration', exportVersion: 7, scope: 'full', categories: [] })
    );
    const nativeBytes = await nativeZip.generateAsync({ type: 'uint8array' });
    const nativePlan = await buildBulkImportPlan(
      [{ file: bytesToFile(nativeBytes, 'backup.zip') }],
      { destination: 'research_library' },
      mem.adapter
    );
    assert.equal(nativePlan.nativeBackupDetected?.kind, 'native_backup_zip');
    assert.equal(nativePlan.items.length, 0);

    console.log('  [PASS] 5. Generic ZIP hierarchy, flatten, Q7 rejection & native backup detection');
  }

  // 6. Duplicate policies (skip / keep_both / update_existing) & Buddy permission non-widening
  {
    const existingResearch = createBlankResearchRecord({
      id: 'res_existing_dup',
      title: 'Existing Sample',
      sourceUrl: 'https://example.org/dup-url',
      buddyAccess: {
        allowRecord: true,
        allowDocuments: false,
        allowImages: false,
        allowNotes: false,
        allowAiEvaluations: false,
      },
    });
    const csvInput =
      'Title,Source URL,Notes\n"Different Title Same URL","https://example.org/dup-url","Updated notes"\n"Existing Sample","https://example.org/unique-url","Same title different URL must NOT be duplicate"\n';
    const csvFile = new File([csvInput], 'dups.csv', { type: 'text/csv' });

    const memSkip = createMemoryImportAdapter({ researchRecords: [existingResearch] });
    const planSkip = await buildBulkImportPlan(
      [{ file: csvFile }],
      { destination: 'research_library', duplicatePolicy: 'skip' },
      memSkip.adapter
    );
    assert.equal(planSkip.duplicateCount, 1, 'Matches URL, NOT title alone');
    assert.equal(planSkip.skipCount, 1);
    assert.equal(planSkip.createCount, 1);

    const memUpdate = createMemoryImportAdapter({ researchRecords: [existingResearch] });
    const planUpdate = await buildBulkImportPlan(
      [{ file: csvFile }],
      { destination: 'research_library', duplicatePolicy: 'update_existing' },
      memUpdate.adapter
    );
    const execUpdate = await executeBulkImportPlan({ plan: planUpdate, adapter: memUpdate.adapter });
    assert.equal(execUpdate.updated, 1);
    assert.equal(execUpdate.created, 1);
    const updated = memUpdate.state.researchRecords.find((r) => r.id === 'res_existing_dup');
    assert.equal(updated?.buddyAccess.allowRecord, true);
    assert.equal(updated?.buddyAccess.allowNotes, false, 'Must NOT widen Buddy permissions on update');

    console.log('  [PASS] 6. Duplicate policies (skip/update_existing/keep_both) & non-widening permissions');
  }

  // 7. Cancellation via AbortController
  {
    const controller = new AbortController();
    const bigMd = exportReferencesToMarkdown(
      Array.from({ length: 120 }, (_, i) =>
        createBlankReferenceRecord({
          id: `ref_c_${i}`,
          title: `Cancel Sample ${i}`,
          sourceUrl: `https://example.org/c/${i}`,
        })
      )
    );
    const mem = createMemoryImportAdapter();
    const plan = await buildBulkImportPlan(
      [{ file: new File([bigMd], 'cancel.md', { type: 'text/markdown' }) }],
      { destination: 'research_library', chunkSize: 10, concurrency: 1 },
      mem.adapter
    );

    const res = await executeBulkImportPlan({
      plan,
      adapter: mem.adapter,
      signal: controller.signal,
      onProgress: (snap) => {
        if (snap.processed >= 5) controller.abort();
      },
    });
    assert.equal(res.status, 'cancelled');
    assert.ok(res.processed < 120, 'Cancellation stopped batch early');

    console.log('  [PASS] 7. Cancellation stops import cleanly mid-batch');
  }

  // 8. Batch A / High #1: First chunk write failure does NOT poison flush chain or silently drop later chunks
  {
    const records = Array.from({ length: 12 }, (_, i) =>
      createBlankReferenceRecord({
        id: `ref_f1_${i}`,
        title: `First Fail Sample ${i + 1}`,
        sourceUrl: `https://example.org/f1/${i + 1}`,
      })
    );
    const mdFile = new File([exportReferencesToMarkdown(records)], 'first-fail.md', {
      type: 'text/markdown',
    });
    const mem = createMemoryImportAdapter();
    let callNum = 0;
    const seenIds = new Set<string>();
    let duplicateWrites = 0;
    const failingAdapter: BulkImportStorageAdapter = {
      ...mem.adapter,
      saveResearchRecordsBatch: async (batch) => {
        callNum += 1;
        for (const r of batch) {
          if (seenIds.has(r.title)) duplicateWrites += 1;
          seenIds.add(r.title);
        }
        if (callNum === 1) {
          throw new Error('Simulated first chunk failure');
        }
        await mem.adapter.saveResearchRecordsBatch(batch);
      },
    };
    const plan = await buildBulkImportPlan(
      [{ file: mdFile }],
      { destination: 'research_library', chunkSize: 4, concurrency: 1 },
      failingAdapter
    );
    const res = await executeBulkImportPlan({ plan, adapter: failingAdapter });
    assert.equal(res.status, 'partial');
    assert.equal(res.failed, 4, 'First failed chunk reported as failed');
    assert.equal(res.succeeded, 8, 'Later chunks still persisted cleanly');
    assert.equal(res.created, 8);
    assert.equal(res.processed, 12);
    assert.equal(mem.state.researchRecords.length, 8);
    assert.equal(duplicateWrites, 0, 'Zero duplicate writes');
    console.log('  [PASS] 8. Batch A: first chunk write failure recovers cleanly with accurate counts');
  }

  // 9. Batch A / High #1: Later chunk write failure keeps earlier persisted records intact
  {
    const records = Array.from({ length: 12 }, (_, i) =>
      createBlankReferenceRecord({
        id: `ref_f2_${i}`,
        title: `Later Fail Sample ${i + 1}`,
        sourceUrl: `https://example.org/f2/${i + 1}`,
      })
    );
    const mdFile = new File([exportReferencesToMarkdown(records)], 'later-fail.md', {
      type: 'text/markdown',
    });
    const mem = createMemoryImportAdapter();
    let callNum = 0;
    const failingAdapter: BulkImportStorageAdapter = {
      ...mem.adapter,
      saveResearchRecordsBatch: async (batch) => {
        callNum += 1;
        if (callNum === 2) {
          throw new Error('Simulated later chunk failure');
        }
        await mem.adapter.saveResearchRecordsBatch(batch);
      },
    };
    const plan = await buildBulkImportPlan(
      [{ file: mdFile }],
      { destination: 'research_library', chunkSize: 4, concurrency: 1 },
      failingAdapter
    );
    const res = await executeBulkImportPlan({ plan, adapter: failingAdapter });
    assert.equal(res.status, 'partial');
    assert.equal(res.succeeded, 8);
    assert.equal(res.failed, 4);
    assert.equal(res.processed, 12);
    assert.equal(mem.state.researchRecords.length, 8);
    console.log('  [PASS] 9. Batch A: later chunk write failure preserves earlier chunks');
  }

  // 10. Batch A / High #1: QuotaExceededError stops import cleanly and never counts unpersisted records as succeeded
  {
    const records = Array.from({ length: 15 }, (_, i) =>
      createBlankReferenceRecord({
        id: `ref_q_${i}`,
        title: `Quota Sample ${i + 1}`,
        sourceUrl: `https://example.org/q/${i + 1}`,
      })
    );
    const mdFile = new File([exportReferencesToMarkdown(records)], 'quota.md', {
      type: 'text/markdown',
    });
    const mem = createMemoryImportAdapter();
    let callNum = 0;
    const quotaAdapter: BulkImportStorageAdapter = {
      ...mem.adapter,
      saveResearchRecordsBatch: async (batch) => {
        callNum += 1;
        if (callNum === 2) {
          const err = new Error('Quota exceeded');
          err.name = 'QuotaExceededError';
          throw err;
        }
        await mem.adapter.saveResearchRecordsBatch(batch);
      },
    };
    const plan = await buildBulkImportPlan(
      [{ file: mdFile }],
      { destination: 'research_library', chunkSize: 5, concurrency: 1 },
      quotaAdapter
    );
    const res = await executeBulkImportPlan({ plan, adapter: quotaAdapter });
    assert.equal(res.status, 'partial');
    assert.equal(res.quotaExceeded, true);
    assert.equal(res.succeeded, 5);
    assert.equal(res.failed, 5);
    assert.equal(callNum, 2, 'Stopped further writes after QuotaExceededError');
    assert.equal(mem.state.researchRecords.length, 5);
    assert.ok(res.warnings.some((w) => /quota/i.test(w)));
    console.log('  [PASS] 10. Batch A: QuotaExceededError halts cleanly with accurate persisted/failed counts');
  }

  // 11. Batch A / High #1: Asset save failure after earlier asset succeeds blocks dangling record references
  {
    const b1 = new Blob(['asset-sample-one-bytes'], { type: 'image/png' });
    const b2 = new Blob(['asset-sample-two-bytes'], { type: 'image/png' });
    const f1 = new File([b1], 'sample-one.png', { type: 'image/png' });
    const f2 = new File([b2], 'sample-two.png', { type: 'image/png' });

    const mem = createMemoryImportAdapter();
    const assetAdapter: BulkImportStorageAdapter = {
      ...mem.adapter,
      saveReferenceAssetsBatch: async (assets) => {
        let saved = 0;
        for (const a of assets) {
          if (a.fileName === 'sample-two.png') {
            throw new Error(
              `Asset "${a.fileName}" failed after ${saved} of ${assets.length} saved sequentially`
            );
          }
          await mem.adapter.saveReferenceAssetsBatch([a]);
          saved += 1;
        }
      },
    };

    const plan = await buildBulkImportPlan(
      [{ file: f1 }, { file: f2 }],
      { destination: 'research_library', chunkSize: 2, concurrency: 1 },
      assetAdapter
    );
    const res = await executeBulkImportPlan({ plan, adapter: assetAdapter });
    assert.equal(res.status, 'failed');
    assert.equal(res.succeeded, 0, 'Records referencing failed asset batch must NOT report success');
    assert.equal(res.failed, 2);
    assert.equal(res.failedAssetCount, 2);
    assert.equal(res.createdAssetCount, 0);
    assert.equal(mem.state.researchRecords.length, 0, 'No dangling ResearchRecords written');
    assert.ok(res.errors.some((e) => e.reason.includes('sequentially')));
    console.log('  [PASS] 11. Batch A: asset save failure blocks dangling records and reports honestly');
  }

  // 12. Batch A / High #1: Cancellation during pending writes preserves invariant
  {
    const controller = new AbortController();
    const records = Array.from({ length: 20 }, (_, i) =>
      createBlankReferenceRecord({
        id: `ref_cp_${i}`,
        title: `Cancel Pending ${i + 1}`,
        sourceUrl: `https://example.org/cp/${i + 1}`,
      })
    );
    const mem = createMemoryImportAdapter();
    let flushCount = 0;
    const slowAdapter: BulkImportStorageAdapter = {
      ...mem.adapter,
      saveResearchRecordsBatch: async (batch) => {
        flushCount += 1;
        controller.abort(); // abort while write is pending
        await mem.adapter.saveResearchRecordsBatch(batch);
      },
    };
    const plan = await buildBulkImportPlan(
      [{ file: new File([exportReferencesToMarkdown(records)], 'cancel-pending.md', { type: 'text/markdown' }) }],
      { destination: 'research_library', chunkSize: 5, concurrency: 1 },
      slowAdapter
    );
    const res = await executeBulkImportPlan({
      plan,
      adapter: slowAdapter,
      signal: controller.signal,
    });
    assert.equal(res.status, 'cancelled');
    assert.equal(flushCount, 1);
    assert.equal(res.processed, res.succeeded + res.skipped + res.invalid + res.failed);
    assert.equal(res.succeeded, mem.state.researchRecords.length);
    console.log('  [PASS] 12. Batch A: cancellation during pending write keeps persisted counts exact');
  }

  // 13. Batch A / Medium #1: Service-layer blocks plans with securityViolations or unsafe paths
  {
    const safeRec = createBlankReferenceRecord({
      id: 'ref_sec_ok',
      title: 'Valid Doc',
      sourceUrl: 'https://example.org/ok',
    });
    const mem = createMemoryImportAdapter();
    const mixedPlan = await buildBulkImportPlan(
      [{ file: new File([exportReferencesToMarkdown([safeRec])], 'ok.md', { type: 'text/markdown' }) }],
      { destination: 'research_library' },
      mem.adapter
    );
    mixedPlan.securityViolations.push({
      code: 'path_unsafe',
      entryPath: '../evil.md',
      message: 'Path traversal blocked',
    });

    await assert.rejects(
      () => executeBulkImportPlan({ plan: mixedPlan, adapter: mem.adapter }),
      /service-layer security check/i
    );
    assert.equal(mem.state.researchRecords.length, 0, 'Must NOT execute valid items when violations exist');

    // Tampered relativePath on an otherwise clean plan
    const tamperedPlan = await buildBulkImportPlan(
      [{ file: new File([exportReferencesToMarkdown([safeRec])], 'ok2.md', { type: 'text/markdown' }) }],
      { destination: 'research_library' },
      mem.adapter
    );
    tamperedPlan.items[0].relativePath = '../../outside/tampered.md';
    await assert.rejects(
      () => executeBulkImportPlan({ plan: tamperedPlan, adapter: mem.adapter }),
      /unsafe path/i
    );
    assert.equal(mem.state.researchRecords.length, 0);
    console.log('  [PASS] 13. Batch A: service-layer security check blocks bypassed/tampered plans');
  }

  // 14. Batch B / High #2: Single JSZip.loadAsync, single binary inflation, exact zipBytesInflated & cancellation
  {
    const imgBytes = new Uint8Array(4096);
    for (let i = 0; i < imgBytes.length; i++) imgBytes[i] = (i * 31) % 256;
    const imgHash = await computeBlobSha256(new Blob([imgBytes], { type: 'image/png' }));
    const refMd = exportReferencesToMarkdown([
      createBlankReferenceRecord({
        id: 'ref_zip_match',
        title: 'Matched From Batch',
        contentHash: imgHash,
      }),
    ]);

    const zip = new JSZip();
    zip.file('Project Alpha/Media/sample.png', imgBytes);
    zip.file('Project Alpha/tracker.md', refMd);
    const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });

    let loadAsyncCount = 0;
    let streamOpenCountForPng = 0;
    const origLoadAsync = JSZip.loadAsync.bind(JSZip);
    JSZip.loadAsync = (async (...args: Parameters<typeof JSZip.loadAsync>) => {
      loadAsyncCount += 1;
      const loaded = await origLoadAsync(...args);
      const pngEntry = loaded.file('Project Alpha/Media/sample.png') as
        | (JSZip.JSZipObject & { internalStream?: (...a: unknown[]) => unknown })
        | null;
      if (pngEntry && typeof pngEntry.internalStream === 'function') {
        const origStream = pngEntry.internalStream.bind(pngEntry);
        pngEntry.internalStream = (...sArgs: unknown[]) => {
          streamOpenCountForPng += 1;
          return origStream(...sArgs);
        };
      }
      return loaded;
    }) as typeof JSZip.loadAsync;

    try {
      const mem = createMemoryImportAdapter();
      const plan = await buildBulkImportPlan(
        [{ file: bytesToFile(zipBytes, 'single-inflate.zip') }],
        { destination: 'research_library' },
        mem.adapter
      );
      assert.equal(loadAsyncCount, 1, 'JSZip.loadAsync must run only once per archive');
      assert.equal(streamOpenCountForPng, 1, 'Binary PNG entry must be inflated only once');
      const expectedTotalBytes = imgBytes.byteLength + new TextEncoder().encode(refMd).byteLength;
      assert.equal(
        plan.zipBytesInflated,
        expectedTotalBytes,
        'zipBytesInflated must match exact unique uncompressed bytes processed'
      );
      const matchedItem = plan.items.find((i) => i.title === 'Matched From Batch');
      assert.equal(matchedItem?.attachmentStatus, 'matched_in_batch');
      assert.equal(matchedItem?.payload.binaryHash, imgHash.toLowerCase());
    } finally {
      JSZip.loadAsync = origLoadAsync;
    }

    // Cancellation during planning releases state and throws AbortError
    const cancelCtrl = new AbortController();
    cancelCtrl.abort();
    const memCancel = createMemoryImportAdapter();
    await assert.rejects(
      () =>
        buildBulkImportPlan(
          [{ file: bytesToFile(zipBytes, 'cancel-plan.zip') }],
          { destination: 'research_library' },
          memCancel.adapter,
          cancelCtrl.signal
        ),
      (err: unknown) => err instanceof Error && err.name === 'AbortError'
    );

    // Failed binary extraction is NOT retried a second time in pass 2
    let failStreamCount = 0;
    const origLoadAsync2 = JSZip.loadAsync.bind(JSZip);
    JSZip.loadAsync = (async (...args: Parameters<typeof JSZip.loadAsync>) => {
      const loaded = await origLoadAsync2(...args);
      const pngEntry = loaded.file('Project Alpha/Media/sample.png') as
        | (JSZip.JSZipObject & { internalStream?: (...a: unknown[]) => unknown })
        | null;
      if (pngEntry) {
        pngEntry.internalStream = () => {
          failStreamCount += 1;
          const handlers: Record<string, (arg?: unknown) => void> = {};
          return {
            on(ev: string, cb: (arg?: unknown) => void) {
              handlers[ev] = cb;
            },
            pause() {},
            resume() {
              handlers.error?.(new Error('Simulated corrupt deflate stream'));
            },
          };
        };
      }
      return loaded;
    }) as typeof JSZip.loadAsync;
    try {
      const memFail = createMemoryImportAdapter();
      const failPlan = await buildBulkImportPlan(
        [{ file: bytesToFile(zipBytes, 'corrupt-stream.zip') }],
        { destination: 'research_library' },
        memFail.adapter
      );
      assert.equal(failStreamCount, 1, 'Failed extraction must NOT retry inflating a second time');
      const failedImg = failPlan.items.find((i) => i.sourceFileName === 'sample.png');
      assert.equal(failedImg?.isValid, false);
      assert.ok(failedImg?.invalidReason?.includes('Simulated corrupt deflate stream'));
    } finally {
      JSZip.loadAsync = origLoadAsync2;
    }

    console.log('  [PASS] 14. Batch B: single JSZip load, single binary inflation, exact accounting, failure & cancel safety');
  }

  // 15. Batch B-Fix 1: Non-destructive flattenFolders preserves full folderPath across nested, flat, root & empty folders
  {
    const records = [
      { title: 'Nested Doc', sourceUrl: 'https://example.org/f1', folderPath: ['Project Alpha', 'Research Notes', 'Images'] },
      { title: 'Legacy Flat', sourceUrl: 'https://example.org/f2', folderName: 'Studies' },
      { title: 'Root Doc', sourceUrl: 'https://example.org/f3' },
      { title: 'Empty Folder Doc', sourceUrl: 'https://example.org/f4', folderName: '   ', folderPath: [] },
    ];
    const jsonFile = new File([JSON.stringify(records)], 'folders.json', { type: 'application/json' });
    const mem = createMemoryImportAdapter();

    const preservedPlan = await buildBulkImportPlan(
      [{ file: jsonFile }],
      { destination: 'research_library', flattenFolders: false },
      mem.adapter
    );
    const flatPlan = await buildBulkImportPlan(
      [{ file: jsonFile }],
      { destination: 'research_library', flattenFolders: true },
      mem.adapter
    );

    const pNested = preservedPlan.items.find((i) => i.title === 'Nested Doc');
    assert.deepEqual(pNested?.folderPath, ['Project Alpha', 'Research Notes', 'Images']);
    assert.equal(pNested?.folderName, 'Project Alpha / Research Notes / Images');

    const pLegacy = preservedPlan.items.find((i) => i.title === 'Legacy Flat');
    assert.deepEqual(pLegacy?.folderPath, ['Studies']);
    assert.equal(pLegacy?.folderName, 'Studies');

    const pRoot = preservedPlan.items.find((i) => i.title === 'Root Doc');
    assert.equal(pRoot?.folderPath, undefined);
    assert.equal(pRoot?.folderName, undefined);

    const pEmpty = preservedPlan.items.find((i) => i.title === 'Empty Folder Doc');
    assert.equal(pEmpty?.folderPath, undefined);
    assert.equal(pEmpty?.folderName, undefined);

    const fNested = flatPlan.items.find((i) => i.title === 'Nested Doc');
    assert.deepEqual(
      fNested?.folderPath,
      ['Project Alpha', 'Research Notes', 'Images'],
      'Parent folder names must remain preserved in folderPath when flattening'
    );
    assert.equal(fNested?.folderName, 'Images');

    const fLegacy = flatPlan.items.find((i) => i.title === 'Legacy Flat');
    assert.deepEqual(fLegacy?.folderPath, ['Studies']);
    assert.equal(fLegacy?.folderName, 'Studies');

    const fRoot = flatPlan.items.find((i) => i.title === 'Root Doc');
    assert.equal(fRoot?.folderPath, undefined);
    assert.equal(fRoot?.folderName, undefined);

    const fEmpty = flatPlan.items.find((i) => i.title === 'Empty Folder Doc');
    assert.equal(fEmpty?.folderPath, undefined);
    assert.equal(fEmpty?.folderName, undefined);

    // Recoverability check: re-importing flattened record preserves full original hierarchy
    const reimportExec = await executeBulkImportPlan({ plan: flatPlan, adapter: mem.adapter });
    assert.equal(reimportExec.created, 4);
    const savedNested = mem.state.researchRecords.find((r) => r.title === 'Nested Doc')!;
    assert.equal(savedNested.folderName, 'Images');
    assert.deepEqual(savedNested.folderPath, ['Project Alpha', 'Research Notes', 'Images']);

    console.log('  [PASS] 15. Batch B-Fix 1: flattenFolders preserves full folderPath and recovers parent folders');
  }

  // 16. Batch B / Medium #4: Generic JSON preserves recognized metadata, timestamps, contentHash, and safe extraFields while blocking AI/permission injection
  {
    const validHash = 'a'.repeat(64);
    const isoAdded = '2024-03-10T12:00:00.000Z';
    const numericUpdated = 1712000000000;

    const hostileJson = [
      {
        id: 'spoofed_id_999',
        assetId: 'spoofed_asset',
        isDeleted: true,
        buddyAccess: { allowRecord: true, allowNotes: true },
        buddy_permissions: { allowAiEvaluations: true },
        aiEvaluation: { summary: 'Injected AI text' },
        ai_copyright_assessment: { risk: 'low' },
        migrationProvenance: { batchId: 'fake' },
        title: 'Sample Reference A',
        sourceUrl: 'https://example.org/meta-test',
        creator: 'Archivist One',
        publisherOrPlatform: 'example.org',
        copyrightStatus: 'creative_commons',
        usagePermission: 'educational_use',
        commercialUse: 'not_allowed',
        attribution: 'required',
        rightsNotes: 'Tracker rights note text',
        licenseDetails: 'CC BY-NC 4.0',
        attributionText: 'Credit: Archivist One',
        contentHash: validHash.toUpperCase(),
        dateAdded: isoAdded,
        updatedAt: numericUpdated,
        archiveBox: 'Box 12',
        editionNumber: 3,
        verifiedLocally: true,
        customLabels: ['folio', 'verified'],
        nestedTrap: { aiEvaluation: { score: 10 }, buddyAccess: { allowRecord: true } },
        arrTrap: [{ aiCopyrightAssessment: 'injected' }],
      },
      {
        title: { evilObject: true },
        sourceUrl: 'https://example.org/malformed-fields',
        notes: { notAString: 123 },
        contentHash: 'not-a-sha256',
        dateAdded: 'not-a-date',
        updatedAt: -50,
      },
    ];
    const jsonFile = new File([JSON.stringify(hostileJson)], 'generic-meta.json', {
      type: 'application/json',
    });

    // Test destination: Research Library
    const memRes = createMemoryImportAdapter();
    const resPlan = await buildBulkImportPlan(
      [{ file: jsonFile }],
      { destination: 'research_library' },
      memRes.adapter
    );
    const resExec = await executeBulkImportPlan({ plan: resPlan, adapter: memRes.adapter });
    assert.equal(resExec.created, 2);

    const savedRes = memRes.state.researchRecords.find((r) => r.title === 'Sample Reference A')!;
    assert.ok(savedRes);
    assert.notEqual(savedRes.id, 'spoofed_id_999');
    assert.equal(savedRes.assetId, undefined);
    assert.equal(savedRes.isDeleted, undefined);
    assert.equal(savedRes.buddyAccess.allowRecord, false);
    assert.equal(savedRes.buddyAccess.allowNotes, false);
    assert.equal(savedRes.buddyAccess.allowAiEvaluations, false);
    assert.equal(savedRes.aiEvaluation, undefined);
    assert.equal(savedRes.aiCopyrightAssessment, undefined);
    assert.equal(savedRes.copyrightStatus, 'creative_commons');
    assert.equal(savedRes.usagePermission, 'educational_use');
    assert.equal(savedRes.licenseDetails, 'CC BY-NC 4.0');
    assert.equal(savedRes.attributionText, 'Credit: Archivist One');
    assert.equal(savedRes.contentHash, validHash);
    assert.equal(savedRes.dateAdded, Date.parse(isoAdded));
    assert.equal(savedRes.updatedAt, numericUpdated);
    assert.equal(savedRes.migratedExtras?.commercialUse, 'not_allowed');
    assert.equal(savedRes.migratedExtras?.attribution, 'required');
    assert.equal(savedRes.migratedExtras?.extraFields?.archiveBox, 'Box 12');
    assert.equal(savedRes.migratedExtras?.extraFields?.editionNumber, 3);
    assert.equal(savedRes.migratedExtras?.extraFields?.verifiedLocally, true);
    assert.deepEqual(savedRes.migratedExtras?.extraFields?.customLabels, ['folio', 'verified']);
    assert.equal(savedRes.migratedExtras?.extraFields?.rightsNotes, 'Tracker rights note text');
    assert.equal(savedRes.migratedExtras?.extraFields?.nestedTrap, undefined);
    assert.equal(savedRes.migratedExtras?.extraFields?.arrTrap, undefined);

    const malformedRes = memRes.state.researchRecords.find(
      (r) => r.sourceUrl === 'https://example.org/malformed-fields'
    )!;
    assert.ok(malformedRes);
    assert.ok(!malformedRes.title.includes('[object Object]'));
    assert.ok(!malformedRes.userNotes.includes('[object Object]'));
    assert.equal(malformedRes.contentHash, undefined);

    // Test destination: Source & Reference Tracker (Q3 hard enforcement)
    const memTrk = createMemoryImportAdapter();
    const trkPlan = await buildBulkImportPlan(
      [{ file: jsonFile }],
      { destination: 'source_reference_tracker' },
      memTrk.adapter
    );
    const trkExec = await executeBulkImportPlan({ plan: trkPlan, adapter: memTrk.adapter });
    assert.equal(trkExec.created, 2);

    const savedTrk = memTrk.state.sourceReferences.find((r) => r.title === 'Sample Reference A')!;
    assert.ok(savedTrk);
    assert.notEqual(savedTrk.id, 'spoofed_id_999');
    assert.equal('aiEvaluation' in savedTrk, false);
    assert.equal('aiCopyrightAssessment' in savedTrk, false);
    assert.equal('buddyAccess' in savedTrk, false);
    assert.equal(savedTrk.copyrightStatus, 'creative_commons');
    assert.equal(savedTrk.usagePermission, 'educational_use');
    assert.equal(savedTrk.commercialUse, 'not_allowed');
    assert.equal(savedTrk.attribution, 'required');
    assert.equal(savedTrk.rightsNotes, 'Tracker rights note text');
    assert.equal(savedTrk.migratedExtras?.licenseDetails, 'CC BY-NC 4.0');
    assert.equal(savedTrk.migratedExtras?.attributionText, 'Credit: Archivist One');
    assert.equal(savedTrk.contentHash, validHash);
    assert.equal(savedTrk.dateAdded, Date.parse(isoAdded));
    assert.equal(savedTrk.updatedAt, numericUpdated);
    assert.equal(savedTrk.migratedExtras?.extraFields?.archiveBox, 'Box 12');
    assert.equal(savedTrk.migratedExtras?.extraFields?.nestedTrap, undefined);
    assert.equal(savedTrk.migratedExtras?.extraFields?.arrTrap, undefined);

    const firstPlanItem = trkPlan.items[0];
    assert.ok(firstPlanItem.warnings.some((w) => /aiEvaluation|ai_copyright_assessment/i.test(w)));
    assert.ok(firstPlanItem.warnings.some((w) => /nestedTrap/i.test(w)));
    assert.ok(firstPlanItem.warnings.some((w) => /arrTrap/i.test(w)));

    console.log('  [PASS] 16. Batch B: generic JSON metadata, timestamps, contentHash, extraFields & Q3/permission quarantine');
  }

  // 17. Batch C (C1): Fresh persisted-state reconciliation in executeBulkImportPlan
  {
    const mem = createMemoryImportAdapter();
    const file = new File(
      [
        JSON.stringify([
          { title: 'Sample Reference A', sourceUrl: 'https://example.org/c1-skip' },
        ]),
      ],
      'c1.json',
      { type: 'application/json' }
    );

    // 17a. Skip policy: matching record persisted AFTER preview -> skipped (no duplicate)
    const skipPlan = await buildBulkImportPlan(
      [{ file }],
      { destination: 'source_reference_tracker', duplicatePolicy: 'skip' },
      mem.adapter
    );
    assert.equal(skipPlan.items[0].expectedAction, 'create');
    mem.state.sourceReferences.push({
      id: 'trk_after_preview',
      title: 'Already Persisted',
      sourceUrl: 'https://example.org/c1-skip',
      creator: '',
      publisherOrPlatform: '',
      publicationDate: '',
      dateAdded: 1700000000000,
      updatedAt: 1700000000000,
      category: '',
      referenceType: 'website',
      notes: 'Persisted concurrently',
      tags: [],
      copyrightStatus: 'unknown',
      usagePermission: 'unknown',
      commercialUse: 'unknown',
      attribution: 'unknown',
      rightsNotes: '',
      linkStatus: 'not_checked',
      linkedMessyItemIds: [],
      linkedCanvasIds: [],
    });
    const skipExec = await executeBulkImportPlan({ plan: skipPlan, adapter: mem.adapter });
    assert.equal(skipExec.created, 0);
    assert.equal(skipExec.skipped, 1);
    assert.equal(mem.state.sourceReferences.length, 1);
    assert.ok(skipExec.warnings.some((w) => /persisted after preview/i.test(w)));

    // 17b. Update policy: matching record persisted AFTER preview -> updated in place
    const memUpd = createMemoryImportAdapter();
    const updPlan = await buildBulkImportPlan(
      [{ file }],
      { destination: 'source_reference_tracker', duplicatePolicy: 'update_existing' },
      memUpd.adapter
    );
    memUpd.state.sourceReferences.push({
      id: 'trk_concurrent_upd',
      title: 'Older Title',
      sourceUrl: 'https://example.org/c1-skip',
      creator: '',
      publisherOrPlatform: '',
      publicationDate: '',
      dateAdded: 1700000000000,
      updatedAt: 1700000000000,
      category: '',
      referenceType: 'website',
      notes: '',
      tags: ['existing-tag'],
      copyrightStatus: 'unknown',
      usagePermission: 'unknown',
      commercialUse: 'unknown',
      attribution: 'unknown',
      rightsNotes: '',
      linkStatus: 'not_checked',
      linkedMessyItemIds: [],
      linkedCanvasIds: [],
    });
    const updExec = await executeBulkImportPlan({ plan: updPlan, adapter: memUpd.adapter });
    assert.equal(updExec.created, 0);
    assert.equal(updExec.updated, 1);
    assert.equal(memUpd.state.sourceReferences.length, 1);
    assert.equal(memUpd.state.sourceReferences[0].title, 'Sample Reference A');
    assert.equal(memUpd.state.sourceReferences[0].dateAdded, 1700000000000);

    // 17c. Update target moved to Trash AFTER preview -> skipped (never silently edits Trash)
    const memTrash = createMemoryImportAdapter();
    memTrash.state.sourceReferences.push({
      id: 'trk_will_trash',
      title: 'Active At Preview',
      sourceUrl: 'https://example.org/c1-skip',
      creator: '',
      publisherOrPlatform: '',
      publicationDate: '',
      dateAdded: 1700000000000,
      updatedAt: 1700000000000,
      category: '',
      referenceType: 'website',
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
    });
    const trashPlan = await buildBulkImportPlan(
      [{ file }],
      { destination: 'source_reference_tracker', duplicatePolicy: 'update_existing' },
      memTrash.adapter
    );
    assert.equal(trashPlan.items[0].expectedAction, 'update');
    memTrash.state.sourceReferences[0] = {
      ...memTrash.state.sourceReferences[0],
      isDeleted: true,
      deletedAt: 1700000100000,
    };
    const trashExec = await executeBulkImportPlan({ plan: trashPlan, adapter: memTrash.adapter });
    assert.equal(trashExec.updated, 0);
    assert.equal(trashExec.skipped, 1);
    assert.equal(memTrash.state.sourceReferences[0].title, 'Active At Preview');

    // 17d. Matched existing asset removed AFTER preview -> assetId cleared with warning
    const memAsset = createMemoryImportAdapter();
    const assetHash = 'b'.repeat(64);
    memAsset.state.referenceAssets.push({
      id: `asset_${assetHash}`,
      hash: assetHash,
      blob: new Blob(['bytes'], { type: 'text/plain' }),
      mimeType: 'text/plain',
      fileName: 'sample.txt',
      size: 5,
      createdAt: 1700000000000,
    });
    const assetJsonFile = new File(
      [
        JSON.stringify([
          { title: 'Document 001', sourceUrl: 'https://example.org/c1-asset', contentHash: assetHash },
        ]),
      ],
      'c1-asset.json',
      { type: 'application/json' }
    );
    const assetPlan = await buildBulkImportPlan(
      [{ file: assetJsonFile }],
      { destination: 'source_reference_tracker' },
      memAsset.adapter
    );
    assert.equal(assetPlan.items[0].attachmentStatus, 'matched_existing');
    memAsset.state.referenceAssets.length = 0; // simulate deletion after preview
    const assetExec = await executeBulkImportPlan({ plan: assetPlan, adapter: memAsset.adapter });
    assert.equal(assetExec.created, 1);
    assert.equal(memAsset.state.sourceReferences[0].assetId, undefined);
    assert.ok(assetExec.warnings.some((w) => /no longer present/i.test(w)));

    console.log('  [PASS] 17. Batch C (C1): fresh persisted-state reconciliation for skip/update/trash/missing-asset');
  }

  // 18. Batch C (C2): CSV safe extraFields preserved & restricted keys quarantined through service
  {
    const mem = createMemoryImportAdapter();
    const csvFile = new File(
      [
        'Title,Name,Source URL,archiveBox,aiEvaluation,buddyAccess\n' +
          '"Document 001","Alt Name","https://example.org/csv-c2","Shelf 4","bad_ai","all_true"\n',
      ],
      'c2.csv',
      { type: 'text/csv' }
    );
    const plan = await buildBulkImportPlan(
      [{ file: csvFile }],
      { destination: 'research_library' },
      mem.adapter
    );
    const exec = await executeBulkImportPlan({ plan, adapter: mem.adapter });
    assert.equal(exec.created, 1);
    const rec = mem.state.researchRecords[0];
    assert.equal(rec.title, 'Document 001');
    assert.equal(rec.migratedExtras?.extraFields?.Name, 'Alt Name');
    assert.equal(rec.migratedExtras?.extraFields?.archiveBox, 'Shelf 4');
    assert.equal(rec.migratedExtras?.extraFields?.aiEvaluation, undefined);
    assert.equal(rec.migratedExtras?.extraFields?.buddyAccess, undefined);
    assert.equal(rec.buddyAccess?.allowRecord, false);
    assert.equal(rec.buddyAccess?.allowNotes, false);
    assert.equal(rec.buddyAccess?.allowDocuments, false);
    assert.equal(rec.buddyAccess?.allowImages, false);
    assert.equal(rec.buddyAccess?.allowAiEvaluations, false);
    assert.ok(exec.warnings.some((w) => /multiple csv columns/i.test(w)));
    assert.ok(exec.warnings.some((w) => /aiEvaluation/i.test(w)));
    console.log('  [PASS] 18. Batch C (C2): CSV extraFields preserved & Q3 quarantined in bulkImportService');
  }

  // 19. Batch C (C3): Oversized native backup.json ZIP flagged & blocked from execution
  {
    const { MAX_BACKUP_JSON_INSPECTION_BYTES } = await import('../src/services/bulkImportParsers');
    const size = MAX_BACKUP_JSON_INSPECTION_BYTES + 256;
    const payload = new Uint8Array(size);
    payload.fill(0x78);
    const prefix = new TextEncoder().encode(
      '{"appName":"Messy Inspiration","schemaId":"messy-inspiration-backup","exportVersion":7,"pad":"'
    );
    payload.set(prefix, 0);
    payload[size - 2] = 0x22;
    payload[size - 1] = 0x7d;

    const zip = new JSZip();
    zip.file('backup.json', payload, { compression: 'STORE' });
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
    const safeBuf = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    const file = new File([safeBuf], 'oversized-native.zip', { type: 'application/zip' });
    const mem = createMemoryImportAdapter();
    const plan = await buildBulkImportPlan(
      [{ file }],
      { destination: 'source_reference_tracker' },
      mem.adapter
    );
    assert.equal(plan.nativeBackupDetected?.kind, 'native_backup_zip');
    assert.equal(plan.nativeBackupDetected?.backupVersion, 7);
    assert.equal(plan.detectedFormats.native_backup_zip, 1);
    assert.equal(plan.detectedFormats.generic_zip, undefined);
    assert.ok(plan.securityViolations.some((v) => v.code === 'file_size_exceeded'));
    await assert.rejects(
      () => executeBulkImportPlan({ plan, adapter: mem.adapter }),
      /security check/i
    );
    console.log('  [PASS] 19. Batch C (C3): oversized native backup.json ZIP rejected and blocked from generic import');
  }

  console.log('ALL Phase 3 + Batch A/B/C tests passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
