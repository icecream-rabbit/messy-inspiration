import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  classifyAndParseJsonDataset,
  detectCsvColumnMapping,
  detectCsvColumnMappingWithDiagnostics,
  detectNativeBackupPrefix,
  inspectZipArchive,
  isQuarantinedUntrustedKey,
  MAX_BACKUP_JSON_INSPECTION_BYTES,
  parseAndValidateCsv,
  parseCsvTable,
  parseMarkdownDocument,
  readZipEntryBytesSafely,
  readZipEntryTextSafely,
  validateArchiveEntryPath,
  ZIP_SAFETY_LIMITS,
} from '../src/services/bulkImportParsers';
import {
  parseBatchReferenceInput,
  parseBatchResearchInput,
} from '../src/utils/referenceUtils';

/**
 * Helper to build a minimal raw ZIP byte buffer with custom CDFH fields
 * (for testing symlink, encrypted, entry-count, size, and ratio rejections
 * strictly against the pre-extraction Central Directory scanner).
 */
function buildSyntheticRawZip(params: {
  entries: Array<{
    name: string;
    compressedSize: number;
    uncompressedSize: number;
    flags?: number;
    versionMadeBy?: number;
    externalAttr?: number;
  }>;
  declaredEntryCountOverride?: number;
}): Uint8Array {
  const encoder = new TextEncoder();
  const cdChunks: Uint8Array[] = [];
  let cdSize = 0;

  for (const e of params.entries) {
    const nameBytes = encoder.encode(e.name);
    const header = new Uint8Array(46 + nameBytes.byteLength);
    const dv = new DataView(header.buffer);
    dv.setUint32(0, 0x02014b50, true); // CDFH signature
    dv.setUint16(4, e.versionMadeBy ?? 0x031e, true); // Unix
    dv.setUint16(6, 20, true); // version needed
    dv.setUint16(8, e.flags ?? 0, true);
    dv.setUint16(10, 8, true); // deflate
    dv.setUint32(20, e.compressedSize, true);
    dv.setUint32(24, e.uncompressedSize, true);
    dv.setUint16(28, nameBytes.byteLength, true);
    dv.setUint16(30, 0, true); // extra len
    dv.setUint16(32, 0, true); // comment len
    dv.setUint32(38, e.externalAttr ?? 0, true);
    dv.setUint32(42, 0, true); // local header offset
    header.set(nameBytes, 46);
    cdChunks.push(header);
    cdSize += header.byteLength;
  }

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  const count = params.declaredEntryCountOverride ?? params.entries.length;
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, count, true);
  ev.setUint16(10, count, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, 0, true); // cdOffset

  const out = new Uint8Array(cdSize + 22);
  let pos = 0;
  for (const c of cdChunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  out.set(eocd, pos);
  return out;
}

async function runTests() {
  console.log('1. RFC 4180 CSV parser & row validation...');
  const bomCsv =
    '\uFEFFTitle,Source URL,Notes,Tags,Folder\r\n' +
    '"Sample Reference A","https://example.org/doc-001","Line 1\r\nLine 2 with ""quotes""","alpha;beta","Project Alpha / Research Notes"\r\n' +
    '"Missing Url Only","","Simple note","gamma",\r\n' +
    '"","","Row with no identity","",""\r\n' +
    '"Bad Scheme","javascript:alert(1)","Unsafe link","",""\r\n' +
    '"Short Row","https://example.org/short"\r\n';

  const table = parseCsvTable(bomCsv);
  assert.deepEqual(table.headers, ['Title', 'Source URL', 'Notes', 'Tags', 'Folder']);
  assert.equal(table.rows.length, 5);
  assert.equal(table.rows[0][2], 'Line 1\nLine 2 with "quotes"');
  assert.equal(table.rows[1][4], ''); // trailing empty cell preserved
  assert.ok(table.warnings.some((w) => w.includes('2 columns')));

  const mapping = detectCsvColumnMapping(table.headers);
  assert.equal(mapping.title, 0);
  assert.equal(mapping.sourceUrl, 1);
  assert.equal(mapping.notes, 2);
  assert.equal(mapping.tags, 3);
  assert.equal(mapping.folderName, 4);

  const report = parseAndValidateCsv(bomCsv);
  assert.equal(report.totalDataRows, 5);
  assert.equal(report.validRows.length, 3); // Sample Reference A, Missing Url Only, Short Row
  assert.equal(report.invalidRows.length, 2); // missing identity + javascript: scheme
  assert.equal(report.invalidRows[0].errors[0].code, 'missing_identity');
  assert.equal(report.invalidRows[1].errors[0].code, 'invalid_url');

  // Unclosed quote reported cleanly
  const unclosed = parseCsvTable('Title,Notes\n"Document 001","unclosed line');
  assert.ok(unclosed.errors.some((e) => e.code === 'unclosed_quote'));

  // Backward compatibility: referenceUtils reuses multiline-safe CSV parser
  const parsedRefs = parseBatchReferenceInput(
    'Title,Source URL,Notes,Tags\n"Sample Reference A","https://example.org/a","Para 1\nPara 2","tag1;tag2"\n'
  );
  assert.equal(parsedRefs.length, 1);
  assert.equal(parsedRefs[0].title, 'Sample Reference A');
  assert.equal(parsedRefs[0].notes, 'Para 1\nPara 2');
  assert.deepEqual(parsedRefs[0].tags, ['tag1', 'tag2']);

  const parsedResearch = parseBatchResearchInput(
    'Title,Source URL,Original Content,Folder\n"Document 001","https://example.org/doc","Line A\nLine B","Project Alpha"\n'
  );
  assert.equal(parsedResearch.length, 1);
  assert.equal(parsedResearch[0].originalContent, 'Line A\nLine B');
  assert.equal(parsedResearch[0].folderName, 'Project Alpha');
  console.log('   ✓ CSV parser, column detection, validation, and referenceUtils compatibility passed');

  console.log('2. Safe Markdown parser & untrusted frontmatter quarantine...');
  const mdInput = [
    '---',
    'title: Document 001',
    'author: Researcher A',
    'tags: [project-alpha, notes]',
    'id: injected_id',
    'buddyAccess: true',
    'verificationStatus: verified_by_user',
    'aiEvaluation: fake',
    '__proto__: polluted',
    '---',
    '# Heading One',
    '',
    'First paragraph with [Safe Link](https://example.org/safe) and [Bad](javascript:void(0)).',
    '',
    '- Item 1',
    '- [x] Item 2',
    '',
    '```md',
    '# Not A Real Heading',
    '[Ignored In Code](https://example.org/code)',
    '```',
  ].join('\n');

  const md = parseMarkdownDocument(mdInput);
  assert.equal(md.title, 'Document 001');
  assert.equal(md.hasFrontmatter, true);
  assert.equal(md.candidateMetadata.author, 'Researcher A');
  assert.deepEqual(md.candidateMetadata.tags, ['project-alpha', 'notes']);
  assert.equal('id' in md.candidateMetadata, false);
  assert.equal('buddyAccess' in md.candidateMetadata, false);
  assert.equal('verificationStatus' in md.candidateMetadata, false);
  assert.equal('aiEvaluation' in md.candidateMetadata, false);
  assert.ok(md.quarantinedKeys.includes('buddyAccess'));
  assert.ok(md.quarantinedKeys.includes('verificationStatus'));
  assert.ok(md.quarantinedKeys.includes('__proto__'));
  assert.equal(md.headings.length, 1);
  assert.equal(md.headings[0].text, 'Heading One');
  assert.equal(md.paragraphs.length, 1);
  assert.equal(md.lists.length, 1);
  assert.deepEqual(md.lists[0], ['Item 1', 'Item 2']);
  assert.equal(md.links.length, 1);
  assert.equal(md.links[0].url, 'https://example.org/safe');
  console.log('   ✓ Markdown structure preserved and untrusted frontmatter quarantined');

  console.log('3. JSON dataset classifier & native backup distinction...');
  const nativeRes = classifyAndParseJsonDataset(
    JSON.stringify({ appName: 'Messy Inspiration', exportVersion: 7, sourceReferences: [] })
  );
  assert.equal(nativeRes.kind, 'native_backup');
  assert.equal(nativeRes.backupVersion, 7);

  const unsupportedNative = classifyAndParseJsonDataset(
    JSON.stringify({ appName: 'Messy Inspiration', exportVersion: 99 })
  );
  assert.equal(unsupportedNative.kind, 'invalid');

  const genericRaw =
    '{"records":[{"title":"Sample Reference A","url":"https://example.org/1","buddyAccess":{"allowRecord":true},"aiEvaluation":{"summary":"fake"},"__proto__":{"polluted":true}},{"title":"Bad URL","url":"ftp://example.org/file"},123]}';
  const genericRes = classifyAndParseJsonDataset(genericRaw);
  assert.equal(genericRes.kind, 'generic_dataset');
  assert.equal(genericRes.sourceContainerKey, 'records');
  assert.equal(genericRes.validRecords.length, 1);
  assert.equal(genericRes.invalidRecords.length, 2);
  assert.equal('buddyAccess' in genericRes.validRecords[0].data, false);
  assert.equal('aiEvaluation' in genericRes.validRecords[0].data, false);
  assert.ok(genericRes.validRecords[0].quarantinedKeys.includes('buddyAccess'));
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  const singleRes = classifyAndParseJsonDataset(
    JSON.stringify({ title: 'Sample Source B', category: 'Research Notes' })
  );
  assert.equal(singleRes.kind, 'single_record');
  assert.equal(singleRes.validRecords.length, 1);

  assert.equal(classifyAndParseJsonDataset('{broken').kind, 'invalid');
  assert.equal(classifyAndParseJsonDataset('[]').kind, 'invalid');
  assert.equal(classifyAndParseJsonDataset('"just a string"').kind, 'invalid');
  console.log('   ✓ JSON classifier distinguishes native backups vs generic datasets and quarantines unsafe keys');

  console.log('4. Path traversal & entry path validator...');
  const goodPath = validateArchiveEntryPath('Project Alpha/Research Notes/Images/sample.png');
  assert.equal(goodPath.ok, true);
  if (goodPath.ok) {
    assert.deepEqual(goodPath.folderPath, ['Project Alpha', 'Research Notes', 'Images']);
    assert.equal(goodPath.folderName, 'Project Alpha / Research Notes / Images');
    assert.equal(goodPath.fileName, 'sample.png');
  }
  assert.equal(validateArchiveEntryPath('../secret.txt').ok, false);
  assert.equal(validateArchiveEntryPath('Project Alpha/../../evil.txt').ok, false);
  assert.equal(validateArchiveEntryPath('/etc/passwd').ok, false);
  assert.equal(validateArchiveEntryPath('C:/data/file.txt').ok, false);
  assert.equal(validateArchiveEntryPath('folder\\file.txt').ok, false);
  assert.equal(validateArchiveEntryPath('bad\0name.txt').ok, false);
  assert.equal(validateArchiveEntryPath('a/b/c/d/e/f/g/h/i/j/k/l/m/n.txt').ok, false);
  console.log('   ✓ Unsafe path patterns rejected and Q6 folder labels formatted cleanly');

  console.log('5. ZIP archive inspector (generic vs native, Q7 safety limits, malicious entries)...');
  // Generic ZIP with nested hierarchy
  const genericZip = new JSZip();
  genericZip.file('Project Alpha/Research Notes/Images/sample_01.png', new Uint8Array([1, 2, 3, 4]));
  genericZip.file('Project Alpha/Document 001.md', '# Document 001\nNotes here.');
  genericZip.file('Project Alpha/archive.exe', 'binary');
  const genericZipBytes = await genericZip.generateAsync({ type: 'uint8array' });
  const genericReport = await inspectZipArchive(genericZipBytes);
  assert.equal(genericReport.ok, true);
  assert.equal(genericReport.archiveKind, 'generic_archive');
  assert.equal(genericReport.entries.length, 3);
  assert.equal(genericReport.unsupportedCount, 1);
  const imgEntry = genericReport.entries.find((e) => e.fileName === 'sample_01.png');
  assert.ok(imgEntry);
  assert.equal(imgEntry!.folderName, 'Project Alpha / Research Notes / Images');
  assert.deepEqual(imgEntry!.folderPath, ['Project Alpha', 'Research Notes', 'Images']);

  // Native backup ZIP
  const nativeZip = new JSZip();
  nativeZip.file(
    'backup.json',
    JSON.stringify({ appName: 'Messy Inspiration', exportVersion: 7, sourceReferences: [] })
  );
  const nativeZipBytes = await nativeZip.generateAsync({ type: 'uint8array' });
  const nativeZipReport = await inspectZipArchive(nativeZipBytes);
  assert.equal(nativeZipReport.ok, true);
  assert.equal(nativeZipReport.archiveKind, 'native_backup');
  assert.equal(nativeZipReport.backupVersion, 7);

  // Generic ZIP with unrelated backup.json
  const fakeBackupZip = new JSZip();
  fakeBackupZip.file('backup.json', JSON.stringify({ records: [{ title: 'Item 1' }] }));
  const fakeBackupReport = await inspectZipArchive(await fakeBackupZip.generateAsync({ type: 'uint8array' }));
  assert.equal(fakeBackupReport.ok, true);
  assert.equal(fakeBackupReport.archiveKind, 'generic_archive');
  assert.ok(fakeBackupReport.warnings.length > 0);

  // Raw ZIP security rejections (pre-JSZip Central Directory scan)
  const symlinkRaw = buildSyntheticRawZip({
    entries: [
      {
        name: 'Project Alpha/evil_link',
        compressedSize: 10,
        uncompressedSize: 10,
        versionMadeBy: 0x031e,
        externalAttr: 0o120777 << 16, // S_IFLNK
      },
    ],
  });
  const symReport = await inspectZipArchive(symlinkRaw);
  assert.equal(symReport.ok, false);
  assert.ok(symReport.securityViolations.some((v) => v.code === 'symlink_forbidden'));

  const encryptedRaw = buildSyntheticRawZip({
    entries: [
      {
        name: 'Project Alpha/secret.txt',
        compressedSize: 20,
        uncompressedSize: 20,
        flags: 0x0001,
      },
    ],
  });
  const encReport = await inspectZipArchive(encryptedRaw);
  assert.equal(encReport.ok, false);
  assert.ok(encReport.securityViolations.some((v) => v.code === 'encrypted_entry_forbidden'));

  const traversalRaw = buildSyntheticRawZip({
    entries: [{ name: '../escape.txt', compressedSize: 10, uncompressedSize: 10 }],
  });
  const travReport = await inspectZipArchive(traversalRaw);
  assert.equal(travReport.ok, false);
  assert.ok(travReport.securityViolations.some((v) => v.code === 'path_unsafe'));

  const tooManyEntriesRaw = buildSyntheticRawZip({
    entries: [{ name: 'a.txt', compressedSize: 1, uncompressedSize: 1 }],
    declaredEntryCountOverride: ZIP_SAFETY_LIMITS.maxEntries + 1,
  });
  const countReport = await inspectZipArchive(tooManyEntriesRaw);
  assert.equal(countReport.ok, false);
  assert.ok(countReport.securityViolations.some((v) => v.code === 'entry_count_exceeded'));

  const oversizedFileRaw = buildSyntheticRawZip({
    entries: [
      {
        name: 'Project Alpha/huge.bin',
        compressedSize: 20 * 1024 * 1024,
        uncompressedSize: ZIP_SAFETY_LIMITS.maxFileUncompressedBytes + 1,
      },
    ],
  });
  const fileSizeReport = await inspectZipArchive(oversizedFileRaw);
  assert.equal(fileSizeReport.ok, false);
  assert.ok(fileSizeReport.securityViolations.some((v) => v.code === 'file_size_exceeded'));

  const oversizedTotalRaw = buildSyntheticRawZip({
    entries: Array.from({ length: 12 }, (_, idx) => ({
      name: `Project Alpha/part_${idx}.bin`,
      compressedSize: 50 * 1024 * 1024,
      uncompressedSize: 95 * 1024 * 1024,
    })),
  });
  const totalSizeReport = await inspectZipArchive(oversizedTotalRaw);
  assert.equal(totalSizeReport.ok, false);
  assert.ok(totalSizeReport.securityViolations.some((v) => v.code === 'total_size_exceeded'));

  // Compression ratio > 100:1 using real deflated repeating zeros
  const bombZip = new JSZip();
  bombZip.file('Project Alpha/zeros.txt', new Uint8Array(2 * 1024 * 1024));
  const bombBytes = await bombZip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  const bombReport = await inspectZipArchive(bombBytes);
  assert.equal(bombReport.ok, false);
  assert.ok(bombReport.securityViolations.some((v) => v.code === 'compression_ratio_exceeded'));

  // Malformed bytes
  const badZipReport = await inspectZipArchive(new Uint8Array([0, 1, 2, 3, 4]));
  assert.equal(badZipReport.ok, false);
  assert.ok(badZipReport.securityViolations.some((v) => v.code === 'malformed_archive'));

  // Runtime hard byte limit during entry read (defends against spoofed headers)
  const loadedSafe = await JSZip.loadAsync(genericZipBytes);
  const docEntry = loadedSafe.file('Project Alpha/Document 001.md')!;
  const docText = await readZipEntryTextSafely(docEntry, { maxFileUncompressedBytes: 1024 });
  assert.ok(docText.includes('# Document 001'));
  await assert.rejects(
    () => readZipEntryBytesSafely(docEntry, { maxFileUncompressedBytes: 4 }),
    /inflated past the allowed limit/
  );
  console.log('   ✓ ZIP pre-extraction security checks, Q7 limits, and runtime byte cap passed');

  console.log('6. Batch B: single JSZip load, forged zero-uncompressed headers, empty entries, ratio cap & cancellation...');
  const { inspectAndOpenZipArchive, isQuarantinedUntrustedKey } = await import(
    '../src/services/bulkImportParsers'
  );

  // Single JSZip.loadAsync via inspectAndOpenZipArchive
  const originalLoadAsync = JSZip.loadAsync.bind(JSZip);
  let loadAsyncCalls = 0;
  JSZip.loadAsync = ((...args: Parameters<typeof JSZip.loadAsync>) => {
    loadAsyncCalls += 1;
    return originalLoadAsync(...args);
  }) as typeof JSZip.loadAsync;
  try {
    const opened = await inspectAndOpenZipArchive(genericZipBytes);
    assert.equal(opened.report.ok, true);
    assert.ok(opened.zip, 'Validated JSZip handle returned for reuse');
    assert.equal(loadAsyncCalls, 1, 'inspectAndOpenZipArchive calls JSZip.loadAsync exactly once');
  } finally {
    JSZip.loadAsync = originalLoadAsync;
  }

  // Genuine 0-byte stored entry allowed
  const emptyStoredRaw = buildSyntheticRawZip({
    entries: [
      {
        name: 'Project Alpha/empty.txt',
        compressedSize: 0,
        uncompressedSize: 0,
      },
    ],
  });
  // Patch method to 0 (STORE) and verify genuine empty entry passes CD scan
  const emptyStoredCdView = new DataView(emptyStoredRaw.buffer);
  emptyStoredCdView.setUint16(10, 0, true);
  // Real JSZip empty file round-trip
  const emptyZip = new JSZip();
  emptyZip.file('Project Alpha/empty.txt', '');
  const emptyZipBytes = await emptyZip.generateAsync({ type: 'uint8array', compression: 'STORE' });
  const emptyZipReport = await inspectZipArchive(emptyZipBytes);
  assert.equal(emptyZipReport.ok, true);
  assert.equal(emptyZipReport.entries.length, 1);
  assert.equal(emptyZipReport.entries[0].uncompressedSize, 0);

  // Forged compressedSize > 0 with uncompressedSize === 0 (STORE) rejected
  const forgedZeroStoreRaw = buildSyntheticRawZip({
    entries: [
      {
        name: 'Project Alpha/spoofed.bin',
        compressedSize: 128,
        uncompressedSize: 0,
      },
    ],
  });
  new DataView(forgedZeroStoreRaw.buffer).setUint16(10, 0, true);
  const forgedStoreReport = await inspectZipArchive(forgedZeroStoreRaw);
  assert.equal(forgedStoreReport.ok, false);
  assert.ok(forgedStoreReport.securityViolations.some((v) => v.code === 'malformed_archive'));
  assert.ok(forgedStoreReport.securityViolations.some((v) => /zero uncompressed bytes/i.test(v.message)));

  // Forged compressedSize > 2 with uncompressedSize === 0 (DEFLATE) rejected
  const forgedZeroDeflateRaw = buildSyntheticRawZip({
    entries: [
      {
        name: 'Project Alpha/spoofed_deflate.bin',
        compressedSize: 64,
        uncompressedSize: 0,
      },
    ],
  });
  const forgedDeflateReport = await inspectZipArchive(forgedZeroDeflateRaw);
  assert.equal(forgedDeflateReport.ok, false);
  assert.ok(forgedDeflateReport.securityViolations.some((v) => v.code === 'malformed_archive'));

  // Runtime compression ratio check defends against spoofed declared uncompressedSize
  await assert.rejects(
    () =>
      readZipEntryBytesSafely(docEntry, {
        maxFileUncompressedBytes: 10 * 1024,
        expectedCompressedSize: 1,
        maxCompressionRatio: 5,
      }),
    /actual compression ratio/i
  );

  // Runtime AbortSignal cancellation aborts promptly with AbortError
  const abortCtrl = new AbortController();
  abortCtrl.abort();
  await assert.rejects(
    () => readZipEntryBytesSafely(docEntry, { signal: abortCtrl.signal }),
    (err: unknown) => err instanceof Error && err.name === 'AbortError'
  );

  // Expanded untrusted key quarantine catches snake_case & permission/AI variants
  assert.equal(isQuarantinedUntrustedKey('ai_evaluation'), true);
  assert.equal(isQuarantinedUntrustedKey('ai_copyright_assessment'), true);
  assert.equal(isQuarantinedUntrustedKey('buddy_access'), true);
  assert.equal(isQuarantinedUntrustedKey('BuddyPermissions'), true);
  assert.equal(isQuarantinedUntrustedKey('assetId'), true);
  assert.equal(isQuarantinedUntrustedKey('isDeleted'), true);
  assert.equal(isQuarantinedUntrustedKey('archiveShelfNumber'), false);
  console.log('   ✓ Batch B ZIP safety, single-load, ratio/abort checks & quarantine passed');

  console.log('Batch C (C2): Strict CSV header matching, ambiguity warnings & extraFields quarantine...');
  const falsePositiveHeaders = [
    'surname',
    'username',
    'filename',
    'update_flag',
    'validate',
    'resource_id',
    'datasource',
    'author_id',
    'hyperlink_count',
    'content_type',
    'folder_id',
    'platform_version',
    'comment_count',
    'group_id',
    'archive_code',
    'Title',
    'Source URL',
  ];
  const strictDiag = detectCsvColumnMappingWithDiagnostics(falsePositiveHeaders);
  assert.equal(strictDiag.mapping.title, 15);
  assert.equal(strictDiag.mapping.sourceUrl, 16);
  assert.equal(strictDiag.mapping.creator, undefined);
  assert.equal(strictDiag.mapping.sourceName, undefined);
  assert.equal(strictDiag.mapping.publicationDate, undefined);
  assert.equal(strictDiag.mapping.folderName, undefined);
  assert.equal(strictDiag.mapping.category, undefined);
  assert.equal(strictDiag.mapping.notes, undefined);
  assert.equal(strictDiag.mapping.originalContent, undefined);
  assert.equal(strictDiag.unmappedColumns.length, 15);

  const ambiguousCsv =
    'Title,Name,Source URL,archiveShelf,aiEvaluation,buddy_access,author_id\n' +
    '"Document 001","Alt Heading","https://example.org/doc-001","Shelf B2","fake_ai","full","auth_42"\n';
  const ambReport = parseAndValidateCsv(ambiguousCsv);
  assert.equal(ambReport.suggestedMapping.title, 0);
  assert.equal(ambReport.suggestedMapping.sourceUrl, 2);
  assert.equal(ambReport.ambiguousColumns?.length, 1);
  assert.equal(ambReport.ambiguousColumns?.[0].field, 'title');
  assert.ok(ambReport.warnings.some((w) => /multiple csv columns/i.test(w)));
  assert.ok(ambReport.warnings.some((w) => /aiEvaluation/i.test(w)));
  assert.ok(ambReport.warnings.some((w) => /buddy_access/i.test(w)));
  assert.equal(ambReport.validRows.length, 1);
  assert.equal(ambReport.validRows[0].extraFields?.Name, 'Alt Heading');
  assert.equal(ambReport.validRows[0].extraFields?.archiveShelf, 'Shelf B2');
  assert.equal(ambReport.validRows[0].extraFields?.author_id, 'auth_42');
  assert.equal(ambReport.validRows[0].extraFields?.aiEvaluation, undefined);
  assert.equal(ambReport.validRows[0].extraFields?.buddy_access, undefined);
  console.log('   ✓ C2 strict CSV header matching, ambiguity & quarantine passed');

  console.log('Batch C (C3): Oversized backup.json bounded prefix inspection...');
  assert.deepEqual(
    detectNativeBackupPrefix('\uFEFF{"schemaId":"messy-inspiration-backup","exportVersion":7,"appName":"Messy Inspiration"'),
    { isNative: true, backupVersion: 7 }
  );
  assert.deepEqual(
    detectNativeBackupPrefix('{"records":[{"title":"Document 001"}]}'),
    { isNative: false }
  );
  assert.deepEqual(detectNativeBackupPrefix('not json'), { isNative: false });

  // Genuine >32 MB STORE backup.json with native markers -> rejected as native_backup, NOT generic_archive
  const oversizeTarget = MAX_BACKUP_JSON_INSPECTION_BYTES + 1024;
  const nativePrefix = '{"schemaId":"messy-inspiration-backup","exportVersion":7,"appName":"Messy Inspiration","pad":"';
  const nativePayload = new Uint8Array(oversizeTarget);
  nativePayload.fill(0x61); // 'a'
  const prefixBytes = new TextEncoder().encode(nativePrefix);
  nativePayload.set(prefixBytes, 0);
  nativePayload[oversizeTarget - 2] = 0x22; // '"'
  nativePayload[oversizeTarget - 1] = 0x7d; // '}'

  const oversizeNativeZip = new JSZip();
  oversizeNativeZip.file('backup.json', nativePayload, { compression: 'STORE' });
  const oversizeNativeBytes = await oversizeNativeZip.generateAsync({
    type: 'uint8array',
    compression: 'STORE',
  });
  const oversizeNativeReport = await inspectZipArchive(oversizeNativeBytes);
  assert.equal(oversizeNativeReport.ok, false);
  assert.equal(oversizeNativeReport.archiveKind, 'native_backup');
  assert.equal(oversizeNativeReport.backupVersion, 7);
  assert.ok(
    oversizeNativeReport.securityViolations.some((v) => v.code === 'file_size_exceeded')
  );

  // Genuine >32 MB STORE backup.json WITHOUT native markers -> rejected as invalid, NOT generic_archive
  const genericPayload = new Uint8Array(oversizeTarget);
  genericPayload.fill(0x62); // 'b'
  const genericPrefixBytes = new TextEncoder().encode('{"items":"');
  genericPayload.set(genericPrefixBytes, 0);
  genericPayload[oversizeTarget - 2] = 0x22;
  genericPayload[oversizeTarget - 1] = 0x7d;

  const oversizeGenericZip = new JSZip();
  oversizeGenericZip.file('backup.json', genericPayload, { compression: 'STORE' });
  const oversizeGenericBytes = await oversizeGenericZip.generateAsync({
    type: 'uint8array',
    compression: 'STORE',
  });
  const oversizeGenericReport = await inspectZipArchive(oversizeGenericBytes);
  assert.equal(oversizeGenericReport.ok, false);
  assert.equal(oversizeGenericReport.archiveKind, 'invalid');
  assert.ok(
    oversizeGenericReport.securityViolations.some((v) => v.code === 'file_size_exceeded')
  );
  console.log('   ✓ C3 oversized backup.json prefix detection & safe rejection passed');

  console.log('\nALL PHASE 1 + BATCH B + BATCH C PARSER & ARCHIVE INSPECTOR TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
