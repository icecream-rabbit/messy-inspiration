import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  countSearchMatches,
  findArchiveSearchMatches,
  splitTextBySearchQuery,
  stepSearchMatchIndex,
} from '../src/utils/archiveSearch';
import {
  analyzeReplacementSafety,
  buildReplaceAllPreview,
  classifyTableLine,
  findReplaceMatchesInScope,
  getScopedTextItems,
  replaceAllMatchesInScope,
  replaceSingleMatchInScope,
  restoreReplaceHistoryEntry,
  sanitizeReplacementForTableCell,
} from '../src/utils/archiveReplace';
import { beautifyArchiveRecord } from '../src/services/archiveBeautifier';
import {
  HighlightedPlainText,
  ReadableMessageBody,
} from '../src/components/shared/ReadableMessageBody';
import { ArchiveRecord, MessageAnnotation } from '../src/types/models';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

function makeRichRecord(): ArchiveRecord {
  const baseTime = Date.UTC(2026, 11, 18, 9, 30, 0);
  const rawMessages = [
    {
      id: 'msg_1',
      role: 'user' as const,
      speakerName: 'User',
      content: 'Compare Florence vs florence in C++ (draft)? and $100.00 notes.',
      timestamp: baseTime,
    },
    {
      id: 'msg_2',
      role: 'assistant' as const,
      speakerName: 'Claude',
      content: [
        '### 佛羅倫斯 Florence 筆記',
        '',
        '這是一段關於 **Florence** 與 florence 的比較：',
        '',
        '- 第一項：Florence 歷史',
        '  - 子項目：文藝復興 Florence 藝術',
        '- 第二項：預算 [a+b] = $100.00',
        '',
        '> 引用：Florence 位於托斯卡尼。',
        '',
        '| 城市 | 關鍵字 | 備註 |',
        '| --- | --- | --- |',
        '| Florence | 文藝復興 | 必去 |',
        '| Roma | 古羅馬 | 備選 |',
        '',
        '```ts',
        'const city = "Florence";',
        'const expr = "C++ (draft)?";',
        '```',
      ].join('\n'),
      timestamp: baseTime + 60_000,
    },
  ];
  const rawJson: Record<string, unknown> = { messages: rawMessages, source: 'claude_export' };
  const baseRecord: ArchiveRecord = {
    id: 'rec_toolbar_1',
    schemaVersion: 2,
    title: 'Florence Trip Planning',
    createdAt: baseTime,
    updatedAt: baseTime,
    importedAt: baseTime,
    sourcePlatform: 'claude',
    originalFormat: 'json',
    isStarred: true,
    projectId: 'proj_travel',
    folderId: 'folder_italy',
    tagIds: ['tag_florence', 'tag_plan'],
    userNotes: '個人筆記：確認 Florence 住宿與 C++ 參考資料。',
    raw_json: rawJson,
    buddyAccess: {
      allowWholeConversation: false,
      messagePermissions: { msg_2: true },
      buddyWholePermissions: { buddy_alpha: true },
    },
    readPermissions: {
      wholeArchiveAuthorised: false,
      msg_2: true,
    },
    providerMeta: {
      category: 'commercial_api',
      providerName: 'Claude',
      modelLabel: 'claude-test',
    },
    rawMessages,
  };
  baseRecord.beautifiedData = beautifyArchiveRecord(baseRecord, {
    sourceVersion: 'raw',
    userLabel: 'User',
    assistantLabel: 'Claude',
    systemLabel: 'System',
  });
  return baseRecord;
}

function makeAnnotations(recordId: string): MessageAnnotation[] {
  const now = Date.UTC(2026, 11, 18, 10, 0, 0);
  return [
    {
      id: 'ann_this_1',
      targetKind: 'archive_message',
      containerId: recordId,
      messageId: 'msg_2',
      category: 'personal_note',
      content: '註記：Florence 博物館要先訂票',
      visibilityMode: 'inherit',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'ann_other_record',
      targetKind: 'archive_message',
      containerId: 'rec_unrelated_999',
      messageId: 'msg_x',
      category: 'personal_note',
      content: '其他對話：Florence 不可被修改',
      visibilityMode: 'private',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'ann_chat_thread',
      targetKind: 'chat_message',
      containerId: recordId,
      messageId: 'msg_2',
      category: 'personal_note',
      content: '聊天室訊息：Florence 不可被修改',
      visibilityMode: 'private',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

// 1. Persistent Toolbar & UI Structure Checks
test('persistent toolbar integrates Search & Replace across all viewports without duplicate bars', () => {
  const detailSrc = fs.readFileSync(
    'src/components/archive/ArchiveDetailPage.tsx',
    'utf8'
  );
  const aiArchiveSrc = fs.readFileSync(
    'src/components/archive/AiArchiveView.tsx',
    'utf8'
  );
  const replaceEngineSrc = fs.readFileSync(
    'src/utils/archiveReplace.ts',
    'utf8'
  );

  // Scroll container check in AiArchiveView (single scrollable pane)
  assert.match(aiArchiveSrc, /flex-1 min-h-0 overflow-y-auto/);

  // Toolbar is sticky on ALL viewports (no md:sticky restriction)
  const toolbarMatch = detailSrc.match(/role="toolbar"[\s\S]{0,250}className="([^"]+)"/);
  assert.ok(toolbarMatch, 'role="toolbar" must exist');
  assert.ok(toolbarMatch[1].includes('sticky top-0'), 'Toolbar must use sticky top-0 on all viewports');
  assert.ok(!toolbarMatch[1].includes('md:sticky'), 'Toolbar must not restrict sticky to md+');

  // Integrated Search input, Aa case toggle, Replace toggle, and counter exist inside toolbar
  const toolbarBlockEnd = detailSrc.indexOf('Reserved Summary Feature Notice');
  assert.ok(toolbarBlockEnd > 0);
  const toolbarBlock = detailSrc.slice(0, toolbarBlockEnd);
  assert.ok(toolbarBlock.includes('data-testid="archive-search-input"'));
  assert.ok(toolbarBlock.includes('data-testid="archive-search-counter"'));
  assert.ok(toolbarBlock.includes('data-testid="archive-search-case-toggle"'));
  assert.ok(toolbarBlock.includes('data-testid="archive-replace-toggle"'));
  assert.ok(toolbarBlock.includes('data-testid="archive-replace-panel"'));
  assert.ok(toolbarBlock.includes('data-testid="archive-replace-confirm"'));
  assert.ok(toolbarBlock.includes('max-h-[45dvh] overflow-y-auto'), 'Replace panel must bound mobile height');

  // Old duplicate search bar removed from transcript card
  const searchInputOccurrences = detailSrc.match(/placeholder=\{rx\.searchPlaceholder\}/g) ?? [];
  assert.equal(searchInputOccurrences.length, 1, 'Search input must appear exactly once (inside persistent toolbar)');

  // Nested competing sticky removed from Selection Mode bar
  assert.ok(!detailSrc.includes('md:sticky md:top-[56px]'), 'Selection Mode bar must not compete as nested sticky');

  // All existing toolbar actions preserved
  for (const token of [
    'd.edit',
    'd.copy',
    'handleExportRecord',
    'd.archive',
    'd.delete',
    'd.addNote',
    'rx.rebeautifyBtn',
    'd.summaryReserved',
    'd.selectMessages',
    'd.star',
  ]) {
    assert.ok(toolbarBlock.includes(token), `Toolbar must preserve existing action: ${token}`);
  }

  // Case sensitive prop forwarded to transcript renderers
  assert.equal(
    (detailSrc.match(/caseSensitive=\{caseSensitive\}/g) ?? []).length,
    3,
    'All 3 transcript highlight renderers must receive caseSensitive'
  );

  // Zero browser dialogs, zero HTML injection, zero AI API calls in replace engine
  assert.ok(!/window\.(alert|confirm|prompt)\s*\(/.test(detailSrc));
  assert.ok(!detailSrc.includes('dangerouslySetInnerHTML'));
  assert.ok(!/fetch\(|@google\/genai|aiBeautifier|ollama|openai/i.test(replaceEngineSrc));
});

// 2. Traditional Chinese copy check
test('zh-TW Find & Replace labels contain clean Traditional Chinese without Simplified regressions', () => {
  const detailSrc = fs.readFileSync('src/components/archive/ArchiveDetailPage.tsx', 'utf8');
  const twStart = detailSrc.indexOf("if (lang === 'zh-TW')");
  const cnStart = detailSrc.indexOf("if (lang === 'zh-CN')");
  assert.ok(twStart > 0 && cnStart > twStart);
  const twSection = detailSrc.slice(twStart, cnStart);
  for (const simp of ['替换', '撤销', '区分大小写', '恢复原始内容', '个人笔记与批注']) {
    assert.ok(!twSection.includes(simp), `zh-TW section must not contain Simplified Chinese "${simp}"`);
  }
  for (const trad of ['取代', '復原', '區分大小寫', '還原為原始內容', '個人筆記與註記']) {
    assert.ok(twSection.includes(trad), `zh-TW section must include Traditional Chinese "${trad}"`);
  }
});

// 3. Case-insensitive default vs case-sensitive matching & highlighting
test('search supports case-insensitive default and exact case-sensitive toggle with SSR highlights', () => {
  const text = 'Florence and florence and FLORENCE';
  assert.equal(countSearchMatches(text, 'Florence'), 3);
  assert.equal(countSearchMatches(text, 'Florence', { caseSensitive: true }), 1);

  const insensParts = splitTextBySearchQuery(text, 'Florence');
  assert.equal(insensParts.filter((p) => p.isMatch).length, 3);

  const sensParts = splitTextBySearchQuery(text, 'Florence', { caseSensitive: true });
  assert.equal(sensParts.filter((p) => p.isMatch).length, 1);

  const htmlInsens = renderToStaticMarkup(
    React.createElement(HighlightedPlainText, {
      text,
      highlightQuery: 'Florence',
      activeMatchGlobalIndex: 1,
      matchCounterRef: { current: 0 },
    })
  );
  assert.equal((htmlInsens.match(/data-search-match-index=/g) ?? []).length, 3);
  assert.ok(htmlInsens.includes('data-search-match-index="1" data-active-match="true"'));

  const htmlSens = renderToStaticMarkup(
    React.createElement(HighlightedPlainText, {
      text,
      highlightQuery: 'Florence',
      activeMatchGlobalIndex: 0,
      matchCounterRef: { current: 0 },
      caseSensitive: true,
    })
  );
  assert.equal((htmlSens.match(/data-search-match-index=/g) ?? []).length, 1);

  const mdHtmlSens = renderToStaticMarkup(
    React.createElement(ReadableMessageBody, {
      content: '| City | Note |\n| --- | --- |\n| Florence | florence |',
      presentationMode: 'beautified',
      highlightQuery: 'Florence',
      activeMatchGlobalIndex: 0,
      matchCounterRef: { current: 0 },
      caseSensitive: true,
    })
  );
  assert.equal((mdHtmlSens.match(/data-search-match-index=/g) ?? []).length, 1);
  assert.equal(stepSearchMatchIndex(0, 3, 'prev'), 2);
  assert.equal(stepSearchMatchIndex(2, 3, 'next'), 0);
});

// 4. Literal special characters & mixed Traditional Chinese / English
test('literal matching handles regex special characters and mixed Traditional Chinese / English safely', () => {
  const record = makeRichRecord();
  const items = getScopedTextItems(record, 'conversation');
  for (const query of ['C++', '(draft)?', '[a+b]', '$100.00', '佛羅倫斯 Florence']) {
    const matches = findReplaceMatchesInScope(items, query);
    assert.ok(matches.length >= 1, `Expected literal match for ${query}`);
    assert.ok(matches.every((m) => m.matchText === query));
  }
  const found = findArchiveSearchMatches(
    record.rawMessages.map((m) => ({ key: m.id, role: m.role, content: m.content })),
    'C++ (draft)?'
  );
  assert.equal(found.length, 2);
});

// 5. Single Replace + cursor advancement (even when replacement contains search text)
test('single replace modifies only the active occurrence and advances cursor past inserted text', () => {
  const record = makeRichRecord();
  const originalRawJson = record.raw_json;
  const originalMsg1 = record.rawMessages[0].content;

  const res = replaceSingleMatchInScope({
    record,
    scope: 'conversation',
    findText: 'florence',
    replaceText: 'Florence-New',
    matchIndex: 0,
    caseSensitive: false,
  });

  assert.equal(res.replacementsCount, 1);
  assert.ok(res.historyEntry);
  assert.equal(res.updatedRecord.raw_json, originalRawJson, 'raw_json must stay immutable');
  assert.equal(res.updatedRecord.rawMessages[0].content, originalMsg1, 'rawMessages must stay immutable');
  assert.ok(res.updatedRecord.editedMessages, 'working copy editedMessages must be created');
  assert.equal(
    res.updatedRecord.editedMessages[0].content,
    'Compare Florence-New vs florence in C++ (draft)? and $100.00 notes.'
  );
  // Replacement "Florence-New" contains "florence"; cursor must advance to the second occurrence!
  assert.equal(res.nextActiveMatchIndex, 1);
});

// 6. Replace All preview, counts, affectedIds, and atomic replace
test('replace all preview reports exact counts, affected IDs, sample snippets, and executes atomically', () => {
  const record = makeRichRecord();
  const preview = buildReplaceAllPreview(record, 'conversation', 'Florence', 'Firenze', {
    caseSensitive: true,
  });
  assert.equal(preview.totalMatches, 8); // msg_1 (1) + msg_2 heading, bold, list, nested, quote, table, code (7) = 8
  assert.equal(preview.replaceableCount, preview.totalMatches);
  assert.deepEqual(preview.affectedIds.sort(), ['msg_1', 'msg_2']);
  assert.ok(preview.sampleSnippets.length === 4);
  assert.ok(preview.sampleSnippets[0].after.includes('Firenze'));

  const applied = replaceAllMatchesInScope({
    record,
    scope: 'conversation',
    findText: 'Florence',
    replaceText: 'Firenze',
    caseSensitive: true,
  });
  assert.equal(applied.replacementsCount, preview.totalMatches);
  assert.equal(
    countSearchMatches(
      applied.updatedRecord.editedMessages!.map((m) => m.content).join('\n'),
      'Florence',
      { caseSensitive: true }
    ),
    0
  );
  // Lowercase "florence" untouched because caseSensitive: true
  assert.equal(
    countSearchMatches(
      applied.updatedRecord.editedMessages!.map((m) => m.content).join('\n'),
      'florence',
      { caseSensitive: true }
    ),
    2
  );
  // Structural Markdown intact
  const msg2 = applied.updatedRecord.editedMessages![1].content;
  assert.ok(msg2.includes('### 佛羅倫斯 Firenze 筆記'));
  assert.ok(msg2.includes('  - 子項目：文藝復興 Firenze 藝術'));
  assert.ok(msg2.includes('> 引用：Firenze 位於托斯卡尼。'));
  assert.ok(msg2.includes('| Firenze | 文藝復興 | 必去 |'));
  assert.ok(msg2.includes('```ts\nconst city = "Firenze";'));
});

// 7. Table delimiter safety: escape raw pipes, collapse newlines, skip separator rows
test('table safety escapes raw pipes, collapses newlines, skips separator rows, and flags Markdown syntax', () => {
  assert.equal(sanitizeReplacementForTableCell('A | B\nC'), 'A \\| B C');
  assert.equal(sanitizeReplacementForTableCell('already \\| escaped'), 'already \\| escaped');

  const tableLines = [
    '| Col1 | Col2 |',
    '| --- | --- |',
    '| Val1 | Val2 |',
  ];
  assert.equal(classifyTableLine(tableLines, 0), 'table_row');
  assert.equal(classifyTableLine(tableLines, 1), 'separator');
  assert.equal(classifyTableLine(tableLines, 2), 'table_row');

  const rec = makeRichRecord();
  rec.rawMessages = [
    {
      id: 'tbl_1',
      role: 'assistant',
      speakerName: 'AI',
      content: '| A | B |\n| --- | --- |\n| --- | --- |\n| cell | value |',
      timestamp: Date.now(),
    },
  ];
  const sepPreview = buildReplaceAllPreview(rec, 'conversation', '---', '===', {});
  assert.equal(sepPreview.totalMatches, 4);
  assert.equal(sepPreview.replaceableCount, 0);
  assert.equal(sepPreview.safety.hasTableSeparatorSkip, true);
  assert.ok(sepPreview.safety.warnings.length >= 1);

  const pipePreview = buildReplaceAllPreview(rec, 'conversation', 'cell', 'x | y\nz', {});
  assert.equal(pipePreview.safety.hasTablePipeRisk, true);
  assert.equal(pipePreview.safety.hasNewlineInTableRisk, true);

  const pipeApplied = replaceAllMatchesInScope({
    record: rec,
    scope: 'conversation',
    findText: 'cell',
    replaceText: 'x | y\nz',
  });
  assert.equal(pipeApplied.escapedTablePipes, true);
  assert.ok(pipeApplied.updatedRecord.editedMessages![0].content.includes('| x \\| y z | value |'));

  // Markdown syntax risk detection (heading prefix)
  const headingMatches = findReplaceMatchesInScope(
    [{ id: 'h1', targetKind: 'message', text: '### Title' }],
    '###'
  );
  const headingSafety = analyzeReplacementSafety(headingMatches, 'plain');
  assert.equal(headingSafety.hasMarkdownSyntaxRisk, true);
});

// 8. Scope isolation: beautified & notes scopes never touch unrelated data or rawMessages
test('beautified and notes scopes are strictly isolated from rawMessages, raw_json, and unrelated records', () => {
  const record = makeRichRecord();
  const annotations = makeAnnotations(record.id);
  const origRawSnapshot = JSON.stringify(record.rawMessages);
  const origRawJson = record.raw_json;

  // Beautified scope
  const bRes = replaceAllMatchesInScope({
    record,
    annotations,
    scope: 'beautified',
    findText: 'Florence',
    replaceText: 'Firenze',
    caseSensitive: true,
  });
  assert.ok(bRes.replacementsCount > 0);
  assert.equal(JSON.stringify(bRes.updatedRecord.rawMessages), origRawSnapshot);
  assert.equal(bRes.updatedRecord.raw_json, origRawJson);
  assert.equal(bRes.updatedRecord.editedMessages, undefined);
  assert.equal(bRes.updatedRecord.userNotes, record.userNotes);

  // Notes scope (only THIS record's userNotes + archive_message annotations)
  const nItems = getScopedTextItems(record, 'notes', annotations);
  assert.deepEqual(
    nItems.map((i) => i.id).sort(),
    ['__user_notes__', 'ann_this_1']
  );

  const nRes = replaceAllMatchesInScope({
    record,
    annotations,
    scope: 'notes',
    findText: 'Florence',
    replaceText: 'Firenze',
    caseSensitive: true,
  });
  assert.equal(nRes.replacementsCount, 2);
  assert.equal(nRes.updatedRecord.userNotes, '個人筆記：確認 Firenze 住宿與 C++ 參考資料。');
  assert.equal(nRes.updatedAnnotations.length, 1);
  assert.equal(nRes.updatedAnnotations[0].id, 'ann_this_1');
  assert.equal(nRes.updatedAnnotations[0].content, '註記：Firenze 博物館要先訂票');
  assert.equal(JSON.stringify(nRes.updatedRecord.rawMessages), origRawSnapshot);
  assert.equal(nRes.updatedRecord.raw_json, origRawJson);
});

// 9. Metadata, IDs, timestamps, speakers, roles, and Buddy permissions preserved
test('replace preserves all metadata, IDs, timestamps, roles, speakers, and Buddy permissions', () => {
  const record = makeRichRecord();
  const res = replaceAllMatchesInScope({
    record,
    scope: 'conversation',
    findText: 'Florence',
    replaceText: 'Firenze',
  });
  const u = res.updatedRecord;
  assert.equal(u.id, record.id);
  assert.equal(u.projectId, record.projectId);
  assert.equal(u.folderId, record.folderId);
  assert.deepEqual(u.tagIds, record.tagIds);
  assert.deepEqual(u.buddyAccess, record.buddyAccess);
  assert.deepEqual(u.readPermissions, record.readPermissions);
  assert.equal(u.editedMessages!.length, record.rawMessages.length);
  for (let i = 0; i < u.editedMessages!.length; i++) {
    assert.equal(u.editedMessages![i].id, record.rawMessages[i].id);
    assert.equal(u.editedMessages![i].role, record.rawMessages[i].role);
    assert.equal(u.editedMessages![i].speakerName, record.rawMessages[i].speakerName);
    assert.equal(u.editedMessages![i].timestamp, record.rawMessages[i].timestamp);
  }
});

// 10. Exact Undo restoration across all 3 scopes (incl. prior manual edits)
test('Undo restores exact previous snapshot across conversation, beautified, and notes scopes', () => {
  // 10a: First replace creates editedMessages -> Undo removes editedMessages cleanly
  const recA = makeRichRecord();
  const step1 = replaceAllMatchesInScope({
    record: recA,
    scope: 'conversation',
    findText: 'Florence',
    replaceText: 'Firenze',
  });
  assert.ok(step1.updatedRecord.editedMessages);
  const undone1 = restoreReplaceHistoryEntry(step1.updatedRecord, step1.historyEntry!);
  assert.equal(undone1.restoredRecord.editedMessages, undefined);
  assert.deepEqual(undone1.restoredRecord.rawMessages, recA.rawMessages);

  // 10b: Prior manual edit exists -> second replace -> Undo restores exact manual edit!
  const withManualEdit: ArchiveRecord = {
    ...recA,
    editedMessages: recA.rawMessages.map((m, i) =>
      i === 0 ? { ...m, content: `MANUAL_EDIT: ${m.content}` } : { ...m }
    ),
  };
  const step2 = replaceSingleMatchInScope({
    record: withManualEdit,
    scope: 'conversation',
    findText: 'Florence',
    replaceText: 'Firenze',
    matchIndex: 0,
    caseSensitive: true,
  });
  assert.ok(step2.updatedRecord.editedMessages![0].content.includes('MANUAL_EDIT:'));
  assert.ok(step2.updatedRecord.editedMessages![0].content.includes('Firenze'));
  const undone2 = restoreReplaceHistoryEntry(step2.updatedRecord, step2.historyEntry!);
  assert.equal(
    undone2.restoredRecord.editedMessages![0].content,
    withManualEdit.editedMessages![0].content
  );

  // 10c: Beautified Undo
  const bOrig = JSON.stringify(recA.beautifiedData);
  const bStep = replaceAllMatchesInScope({
    record: recA,
    scope: 'beautified',
    findText: 'Florence',
    replaceText: 'Firenze',
  });
  assert.notEqual(JSON.stringify(bStep.updatedRecord.beautifiedData), bOrig);
  const bUndo = restoreReplaceHistoryEntry(bStep.updatedRecord, bStep.historyEntry!);
  assert.equal(JSON.stringify(bUndo.restoredRecord.beautifiedData), bOrig);

  // 10d: Notes & annotations Undo
  const anns = makeAnnotations(recA.id);
  const nStep = replaceAllMatchesInScope({
    record: recA,
    annotations: anns,
    scope: 'notes',
    findText: 'Florence',
    replaceText: 'Firenze',
  });
  const nUndo = restoreReplaceHistoryEntry(nStep.updatedRecord, nStep.historyEntry!);
  assert.equal(nUndo.restoredRecord.userNotes, recA.userNotes);
  assert.equal(nUndo.annotationsToRestore.length, 1);
  assert.equal(nUndo.annotationsToRestore[0].content, '註記：Florence 博物館要先訂票');
});

// 11. Graceful empty notes & missing beautifiedData handling
test('handles empty notes scope and missing beautifiedData safely without throwing', () => {
  const rec = makeRichRecord();
  delete rec.userNotes;
  delete rec.beautifiedData;
  assert.deepEqual(getScopedTextItems(rec, 'notes', []), []);
  assert.deepEqual(getScopedTextItems(rec, 'beautified', []), []);
  const preview = buildReplaceAllPreview(rec, 'beautified', 'Florence', 'Firenze');
  assert.equal(preview.totalMatches, 0);
  assert.equal(preview.replaceableCount, 0);
});

// 12. Highlight count refresh after replace & Undo across Original / Beautified views
test('search highlight count updates immediately after replace and restores after Undo', () => {
  const rec = makeRichRecord();
  const beforeCount = countSearchMatches(rec.rawMessages.map((m) => m.content).join('\n'), 'Florence', {
    caseSensitive: true,
  });
  assert.ok(beforeCount > 0);

  const applied = replaceAllMatchesInScope({
    record: rec,
    scope: 'conversation',
    findText: 'Florence',
    replaceText: 'Firenze',
    caseSensitive: true,
  });
  const afterHtml = renderToStaticMarkup(
    React.createElement(HighlightedPlainText, {
      text: applied.updatedRecord.editedMessages!.map((m) => m.content).join('\n'),
      highlightQuery: 'Florence',
      activeMatchGlobalIndex: 0,
      matchCounterRef: { current: 0 },
      caseSensitive: true,
    })
  );
  assert.equal((afterHtml.match(/data-search-match-index=/g) ?? []).length, 0);

  const afterNewHtml = renderToStaticMarkup(
    React.createElement(HighlightedPlainText, {
      text: applied.updatedRecord.editedMessages!.map((m) => m.content).join('\n'),
      highlightQuery: 'Firenze',
      activeMatchGlobalIndex: 0,
      matchCounterRef: { current: 0 },
      caseSensitive: true,
    })
  );
  assert.equal((afterNewHtml.match(/data-search-match-index=/g) ?? []).length, beforeCount);

  const restored = restoreReplaceHistoryEntry(applied.updatedRecord, applied.historyEntry!);
  const restoredCount = countSearchMatches(
    (restored.restoredRecord.editedMessages ?? restored.restoredRecord.rawMessages)
      .map((m) => m.content)
      .join('\n'),
    'Florence',
    { caseSensitive: true }
  );
  assert.equal(restoredCount, beforeCount);
});

console.log(`\nALL ${passed} TESTS PASSED`);
