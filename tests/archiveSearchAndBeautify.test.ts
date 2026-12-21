import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  beautifyArchiveRecord,
  conservativelyFormatPlainText,
  verifyWordingPreserved,
} from '../src/services/archiveBeautifier';
import {
  countSearchMatches,
  escapeRegExp,
  findArchiveSearchMatches,
  splitTextBySearchQuery,
  stepSearchMatchIndex,
} from '../src/utils/archiveSearch';
import {
  HighlightedPlainText,
  ReadableMessageBody,
} from '../src/components/shared/ReadableMessageBody';
import { ArchiveRecord } from '../src/types/models';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

function makeRecord(overrides: Partial<ArchiveRecord>): ArchiveRecord {
  const baseTime = Date.UTC(2026, 11, 15, 10, 0, 0);
  return {
    id: 'rec_test_1',
    schemaVersion: 2,
    title: 'Test Conversation',
    createdAt: baseTime,
    updatedAt: baseTime,
    importedAt: baseTime,
    sourcePlatform: 'other',
    originalFormat: 'json',
    isStarred: false,
    projectId: 'proj_alpha',
    folderId: 'folder_notes',
    tagIds: ['tag_history', 'tag_italy'],
    providerMeta: {
      category: 'commercial_api',
      providerName: 'Imported AI',
      modelLabel: 'custom-model',
    },
    rawMessages: [
      {
        id: 'm1',
        role: 'user',
        speakerName: 'User',
        content: 'Tell me about Florence.',
        timestamp: baseTime,
      },
      {
        id: 'm2',
        role: 'assistant',
        speakerName: 'Imported AI',
        modelName: 'model-v2',
        content: 'Florence is a historic city in Tuscany.',
        timestamp: baseTime + 1000,
      },
    ],
    readPermissions: { conn_1: true, conn_2: false },
    buddyAccess: {
      allowWholeConversation: false,
      messagePermissions: { m1: true, m2: false },
      buddyWholePermissions: { conn_1: true },
      buddyMessagePermissions: { conn_2: { m2: true } },
    },
    ...overrides,
  };
}

function build29FlorenceRecord(): ArchiveRecord {
  const baseTime = Date.UTC(2026, 11, 16, 9, 0, 0);
  // 10 occurrences in user turns + 19 occurrences in assistant turns = 29 exact matches
  // Includes mixed casing ("Florence", "florence", "FLORENCE") across paragraphs, bullets, quotes, code
  return makeRecord({
    id: 'rec_florence_29',
    title: 'Florence Research Notes',
    originalFormat: 'json',
    rawMessages: [
      {
        id: 'f1',
        role: 'user',
        speakerName: 'User',
        content:
          'I am planning a study trip to Florence. Can you compare Florence architecture with early florence guilds, Florence banking, and **Florence** literary salons?', // 5
        timestamp: baseTime,
      },
      {
        id: 'f2',
        role: 'assistant',
        speakerName: 'Imported AI',
        modelName: 'claude-sonnet',
        content: [
          '## Renaissance Florence Overview', // 1 (total 6)
          'Florence grew around the Arno River. Many travelers describe FLORENCE as an open-air archive.', // 2 (total 8)
          '- Guilds of Florence shaped trade', // 1 (total 9)
          '- Markets in florence funded painters', // 1 (total 10)
          '- Libraries of Florence preserved manuscripts', // 1 (total 11)
          '> "Every corner of Florence recalls a workshop or poet."', // 1 (total 12)
          '```ts',
          'const city = "Florence";', // 1 (total 13)
          'const tag = "florence-notes";', // 1 (total 14)
          '```',
          'In short, Florence connects art, politics, and florence trade routes with Florence diplomacy.', // 3 (total 17)
        ].join('\n\n'),
        timestamp: baseTime + 2000,
      },
      {
        id: 'f3',
        role: 'user',
        speakerName: 'User',
        content:
          'Great! What about Florence in winter vs Florence in spring, especially Florence museums, florence food, and FLORENCE bridges?', // 5 (total 22)
        timestamp: baseTime + 4000,
      },
      {
        id: 'f4',
        role: 'assistant',
        speakerName: 'Imported AI',
        modelName: 'claude-sonnet',
        content:
          'Winter in Florence is calm; spring in Florence is lively. Visit Florence galleries early, try florence pastries, walk past Florence piazzas, admire FLORENCE domes, and review Florence maps before dusk.', // 7 (total 29)
        timestamp: baseTime + 6000,
      },
    ],
  });
}

async function run() {
  await test('1. 29 occurrences of "Florence" are all counted, rendered as <mark>, and navigable 1..29', () => {
    const rec = build29FlorenceRecord();
    const turns = rec.rawMessages.map((m) => ({
      key: m.id,
      role: m.role,
      content: m.content,
    }));

    const matches = findArchiveSearchMatches(turns, 'Florence');
    assert.equal(matches.length, 29, 'Expected exactly 29 matches of Florence');

    // Step through 0..28 and verify wrap-around both ways
    let idx = 0;
    const visited = new Set<number>([idx]);
    for (let step = 0; step < 28; step++) {
      idx = stepSearchMatchIndex(idx, matches.length, 'next');
      visited.add(idx);
    }
    assert.equal(visited.size, 29, 'Every single occurrence 0..28 must be individually reachable');
    assert.equal(idx, 28, '29th match should be index 28 (displayed as 29 / 29)');
    assert.equal(stepSearchMatchIndex(28, 29, 'next'), 0, 'Next from last wraps to 0');
    assert.equal(stepSearchMatchIndex(0, 29, 'prev'), 28, 'Prev from first wraps to 28');

    // Render all turns with shared counterRef and verify exact 29 <mark> nodes & single active match
    const activeTarget = 17; // 18 / 29
    const counter = { current: 0 };
    const rendered = turns
      .map((t) =>
        renderToStaticMarkup(
          React.createElement(ReadableMessageBody, {
            content: t.content,
            highlightQuery: 'Florence',
            activeMatchGlobalIndex: activeTarget,
            matchCounterRef: counter,
          })
        )
      )
      .join('\n');

    const markIndices = [...rendered.matchAll(/data-search-match-index="(\d+)"/g)].map((m) =>
      Number(m[1])
    );
    assert.equal(markIndices.length, 29, 'Rendered DOM must contain exactly 29 <mark> highlights');
    assert.deepEqual(
      markIndices,
      Array.from({ length: 29 }, (_, i) => i),
      'Match indices must be strictly contiguous 0..28'
    );

    const activeMarks = [...rendered.matchAll(/data-active-match="true"/g)];
    assert.equal(activeMarks.length, 1, 'Exactly one highlight must be marked active');
    assert.match(rendered, /bg-orange-400/, 'Light mode active highlight style present');
    assert.match(rendered, /dark:bg-amber-300/, 'Dark mode active highlight style present');
    assert.match(rendered, /bg-amber-200\/90/, 'Light mode inactive highlight style present');
    assert.match(rendered, /dark:bg-amber-500\/35/, 'Dark mode inactive highlight style present');
  });

  await test('2. Search spans user & AI messages, handles regex chars, multi-word phrases, and clear state', () => {
    const rec = build29FlorenceRecord();
    const matches = findArchiveSearchMatches(
      rec.rawMessages.map((m) => ({ key: m.id, role: m.role, content: m.content })),
      'Florence'
    );
    const userCount = matches.filter((m) => m.role === 'user').length;
    const aiCount = matches.filter((m) => m.role === 'assistant').length;
    assert.equal(userCount, 10);
    assert.equal(aiCount, 19);

    // Special regex metacharacters must match literally without throwing
    const specialText = 'Use C++ (draft)? Check [a+b] costs $100.00 \\path\\file ^end*';
    assert.equal(escapeRegExp('C++ (draft)?'), 'C\\+\\+ \\(draft\\)\\?');
    assert.equal(countSearchMatches(specialText, 'C++'), 1);
    assert.equal(countSearchMatches(specialText, '(draft)?'), 1);
    assert.equal(countSearchMatches(specialText, '[a+b]'), 1);
    assert.equal(countSearchMatches(specialText, '$100.00'), 1);
    assert.equal(countSearchMatches(specialText, '\\path\\file'), 1);
    assert.equal(countSearchMatches(specialText, '^end*'), 1);

    // Multi-word phrase search
    assert.equal(countSearchMatches('Open air archive in Florence, open air gallery.', 'open air'), 2);

    // Clearing search produces zero <mark> elements
    const clearedHtml = renderToStaticMarkup(
      React.createElement(ReadableMessageBody, {
        content: 'Florence appears here and Florence appears again.',
        highlightQuery: '   ',
      })
    );
    assert.doesNotMatch(clearedHtml, /<mark/);
    assert.deepEqual(splitTextBySearchQuery('Florence', ''), [{ text: 'Florence', isMatch: false }]);
  });

  await test('3. Structured JSON import preserves headings, paragraphs, bullets, quotes, tables, and code blocks', () => {
    const rec = makeRecord({
      originalFormat: 'json',
      raw_json: {
        source: 'non-openai-export',
        conversation_id: 'conv_99',
        custom_meta: { platform: 'claude' },
      },
      rawMessages: [
        {
          id: 'j1',
          role: 'user',
          speakerName: 'Creator',
          content: 'Explain harbor fog with a quick code sample.',
          timestamp: 1000,
        },
        {
          id: 'j2',
          role: 'assistant',
          speakerName: 'Claude',
          modelName: 'claude-4',
          content: [
            '# Fog Formation',
            'Warm humid air drifts across cold coastal water.',
            '- Dew point drops\n- Micro droplets condense',
            '> Always observe wind direction first.',
            '| Condition | Visibility | Notes |\n| :--- | :---: | ---: |\n| Light mist | 1200m | |\n| Dense fog | 150m | Harbor closed |',
            '```python',
            'def dew_point(t, rh):',
            '    return t - ((100 - rh) / 5)',
            '```',
          ].join('\n\n'),
          timestamp: 2000,
        },
      ],
    });

    const beautified = beautifyArchiveRecord(rec);
    assert.equal(beautified.provenance, 'structured_source');
    assert.equal(beautified.sourceFormat, 'json');
    assert.equal(beautified.hasUncertainFormatting, false);
    assert.equal(beautified.stats.headingsCount, 1);
    assert.equal(beautified.stats.listsCount, 1);
    assert.equal(beautified.stats.quotesCount, 1);
    assert.equal(beautified.stats.tablesCount, 1);
    assert.equal(beautified.stats.codeBlocksCount, 1);
    assert.equal(beautified.turns[1].modelName, 'claude-4');
    assert.equal(beautified.turns[1].content, rec.rawMessages[1].content);

    // Render and verify semantic table headers, alignments, empty cell preservation & search highlights inside cells
    const html = renderToStaticMarkup(
      React.createElement(ReadableMessageBody, {
        content: beautified.turns[1].content,
        highlightQuery: 'Harbor',
      })
    );
    assert.match(html, /<table /);
    assert.match(html, /<th[^>]*scope="col"[^>]*>Condition<\/th>/);
    assert.match(html, /text-center/);
    assert.match(html, /text-right/);
    assert.match(html, /\u00A0/, 'Empty cell must be preserved cleanly without collapsing columns');
    assert.equal((html.match(/<mark/g) ?? []).length, 1, 'Search inside table cell must highlight match');
    assert.match(html, /overflow-x-auto/, 'Table must live inside a contained horizontal scroll wrapper');
  });

  await test('4. TXT import with hard-to-distinguish headings stays conservative without inventing structure', () => {
    const ambiguousTxt = [
      'A quiet harbor morning arrived earlier than expected.',
      'Nobody spoke yet',
      'The fishermen carried lanterns across wet timber boards.',
      'Maybe later',
      'Wait until the mist clears before setting out to sea.',
    ].join('\n');

    const rec = makeRecord({
      originalFormat: 'txt',
      raw_json: undefined,
      rawMessages: [
        {
          id: 't1',
          role: 'assistant',
          speakerName: 'AI',
          content: ambiguousTxt,
          timestamp: 1000,
        },
      ],
    });

    const beautified = beautifyArchiveRecord(rec);
    assert.equal(beautified.provenance, 'reconstructed_plaintext');
    assert.equal(beautified.stats.headingsCount, 0, 'Must NOT invent headings for ambiguous adjacent lines');
    assert.equal(beautified.hasUncertainFormatting, true, 'Should honestly flag uncertain plain-text layout');
    assert.equal(
      verifyWordingPreserved(ambiguousTxt, beautified.turns[0].content),
      true,
      'Wording must remain 100% preserved'
    );
  });

  await test('5. TXT import recovers numbered lists (1., 1、, １．, (1)) and bullets (-, •, ・) losslessly', () => {
    const listTxt = [
      '準備清單：',
      '・筆記本與鋼筆',
      '• 港口地圖',
      '- 雨衣',
      '',
      '行程步驟：',
      '1、抵達北岸碼頭',
      '２．紀錄潮汐時間',
      '(3) 與守塔人訪談',
    ].join('\n');

    const { formatted, stats } = conservativelyFormatPlainText(listTxt);
    assert.ok(stats.headingsCount >= 2, 'Short colon-ending list intros should be recovered as headings');
    assert.equal(stats.listsCount, 2, 'Both bullet and numbered lists should be detected');
    assert.match(formatted, /### 準備清單：/);
    assert.match(formatted, /- 筆記本與鋼筆/);
    assert.match(formatted, /- 港口地圖/);
    assert.match(formatted, /- 雨衣/);
    assert.match(formatted, /1\. 抵達北岸碼頭/);
    assert.match(formatted, /2\. 紀錄潮汐時間/);
    assert.match(formatted, /3\. 與守塔人訪談/);
    assert.equal(
      verifyWordingPreserved(listTxt, formatted),
      true,
      'Every single character of wording must remain intact'
    );
  });

  await test('6. Structured table in source preserves headers, rows, empty cells, and column relationships', () => {
    const tableSrc = [
      '| Character | Role | First Scene | Notes |',
      '| --- | --- | --- | --- |',
      '| Lin | Archivist | Harbor Pier | |',
      '| Sara | Captain | Old Lighthouse | Knows Florence |',
      '| Ren | Cartographer | | Carries brass compass |',
    ].join('\n');

    const rec = makeRecord({
      originalFormat: 'json',
      rawMessages: [
        {
          id: 'tbl_src_1',
          role: 'assistant',
          speakerName: 'Imported AI',
          content: tableSrc,
          timestamp: 1000,
        },
      ],
    });
    const beautified = beautifyArchiveRecord(rec);
    assert.equal(beautified.stats.tablesCount, 1);
    assert.equal(beautified.turns[0].content, tableSrc);
    const html = renderToStaticMarkup(
      React.createElement(ReadableMessageBody, {
        content: beautified.turns[0].content,
        highlightQuery: 'Florence',
      })
    );
    assert.equal((html.match(/<th /g) ?? []).length, 4);
    assert.equal((html.match(/<tr /g) ?? []).length, 4); // 1 header + 3 data rows
    assert.equal((html.match(/<td /g) ?? []).length, 12);
    assert.equal((html.match(/<mark/g) ?? []).length, 1);
  });

  await test('7. Flattened TXT tables (pipe, tab, and strictly aligned columns) reconstruct accurately', () => {
    const pipeTxt = [
      'City | Region | Highlight',
      'Florence | Tuscany | Duomo',
      'Venice | Veneto | ',
      'Kyoto | Kansai | Fushimi Inari',
    ].join('\n');
    const pipeRes = conservativelyFormatPlainText(pipeTxt);
    assert.equal(pipeRes.stats.tablesCount, 1);
    assert.equal(pipeRes.stats.ambiguousTablesPreserved, 0);
    assert.equal(verifyWordingPreserved(pipeTxt, pipeRes.formatted), true);
    const pipeHtml = renderToStaticMarkup(
      React.createElement(ReadableMessageBody, { content: pipeRes.formatted })
    );
    assert.match(pipeHtml, /<table /);
    assert.equal((pipeHtml.match(/<th /g) ?? []).length, 3);
    assert.equal((pipeHtml.match(/<td /g) ?? []).length, 9);

    const tabTxt = [
      'Name\tAge\tCity',
      'Alice\t29\tFlorence',
      'Bob\t34\t',
      'Cora\t41\tTaipei',
    ].join('\n');
    const tabRes = conservativelyFormatPlainText(tabTxt);
    assert.equal(tabRes.stats.tablesCount, 1);
    assert.equal(verifyWordingPreserved(tabTxt, tabRes.formatted), true);

    const alignedTxt = [
      'Item      Qty   Location',
      'Lantern   2     North Pier',
      'Rope      5     Boathouse',
      'Compass   1     Tower Room',
    ].join('\n');
    const alignedRes = conservativelyFormatPlainText(alignedTxt);
    assert.equal(alignedRes.stats.tablesCount, 1);
    assert.equal(verifyWordingPreserved(alignedTxt, alignedRes.formatted), true);
  });

  await test('8. Ambiguous aligned or inconsistent pipe/tab text is NOT converted into a fake table', () => {
    const inconsistentPipes = [
      'Alpha | Beta | Gamma',
      'One | Two',
      'Four | Five | Six | Seven',
    ].join('\n');
    const pipeAttempt = conservativelyFormatPlainText(inconsistentPipes);
    assert.equal(pipeAttempt.stats.tablesCount, 0, 'Inconsistent pipe rows must NOT become a table');
    assert.equal(pipeAttempt.stats.ambiguousTablesPreserved, 1);
    assert.equal(pipeAttempt.formatted, inconsistentPipes, 'Original ambiguous lines must stay verbatim');

    const unevenSpaces = [
      'Morning walk    by the harbor dock',
      'Later  tea with friends near the old gate',
      'Night rain       quietly covered the roofs',
    ].join('\n');
    const spaceAttempt = conservativelyFormatPlainText(unevenSpaces);
    assert.equal(spaceAttempt.stats.tablesCount, 0, 'Unevenly spaced lines must NOT become a table');
    assert.equal(spaceAttempt.stats.ambiguousTablesPreserved, 1);
    assert.equal(spaceAttempt.formatted, unevenSpaces, 'Original uneven text must remain untouched');
  });

  await test('9. Very long messages wrap safely without dropping characters', () => {
    const longParagraph = 'Florence_archive_long_token_'.repeat(120) + 'FINAL_SENTINEL_WORD';
    const rec = makeRecord({
      originalFormat: 'txt',
      raw_json: undefined,
      rawMessages: [
        {
          id: 'long1',
          role: 'assistant',
          speakerName: 'Assistant',
          content: longParagraph,
          timestamp: 1000,
        },
      ],
    });
    const beautified = beautifyArchiveRecord(rec);
    assert.equal(beautified.turns[0].content, longParagraph);

    const html = renderToStaticMarkup(
      React.createElement(ReadableMessageBody, {
        content: beautified.turns[0].content,
        highlightQuery: 'FINAL_SENTINEL_WORD',
      })
    );
    assert.match(html, /wrap-anywhere/);
    assert.match(html, /min-w-0/);
    assert.match(html, /max-w-full/);
    assert.match(html, /FINAL_SENTINEL_WORD/);
    assert.match(html, /<mark/);
  });

  await test('10. Traditional Chinese, English, and mixed-language content preserves wording and highlights accurately', () => {
    const mixed = [
      '第一章 霧港與 Florence 的通信',
      '',
      '在這段筆記裡，我們同時記錄了 English phrases 與「繁體中文」的細節，例如 harbor mist 和 Florence 舊檔案。',
      '',
      '｜「每一封來自 Florence 的信件都帶著海鹽味。」',
    ].join('\n');

    const { formatted, stats } = conservativelyFormatPlainText(mixed);
    assert.equal(stats.headingsCount, 1);
    assert.equal(stats.quotesCount, 1);
    assert.equal(verifyWordingPreserved(mixed, formatted), true);
    assert.equal(countSearchMatches(formatted, 'Florence'), 3);
    assert.equal(countSearchMatches(formatted, '繁體中文'), 1);
    assert.equal(countSearchMatches(formatted, 'harbor mist'), 1);
  });

  await test('11 & 12. Switching between Original/Raw and Beautified views works and Search highlights in BOTH', () => {
    const rec = makeRecord({
      originalFormat: 'txt',
      raw_json: undefined,
      rawMessages: [
        {
          id: 'sw1',
          role: 'user',
          speakerName: 'User',
          content: '重點筆記：\n・Florence 圖書館\n・Florence 老橋',
          timestamp: 1000,
        },
      ],
    });

    const beautified = beautifyArchiveRecord(rec);
    // Original/Raw rendered via HighlightedPlainText
    const rawHtml = renderToStaticMarkup(
      React.createElement(HighlightedPlainText, {
        text: rec.rawMessages[0].content,
        highlightQuery: 'Florence',
        activeMatchGlobalIndex: 1,
      })
    );
    // Beautified rendered via ReadableMessageBody
    const beautifiedHtml = renderToStaticMarkup(
      React.createElement(ReadableMessageBody, {
        content: beautified.turns[0].content,
        highlightQuery: 'Florence',
        activeMatchGlobalIndex: 1,
      })
    );

    assert.equal((rawHtml.match(/<mark/g) ?? []).length, 2, 'Raw view highlights both matches');
    assert.equal((beautifiedHtml.match(/<mark/g) ?? []).length, 2, 'Beautified view highlights both matches');
    assert.equal((rawHtml.match(/data-active-match="true"/g) ?? []).length, 1);
    assert.equal((beautifiedHtml.match(/data-active-match="true"/g) ?? []).length, 1);
    assert.match(beautifiedHtml, /<ul /, 'Beautified view renders semantic unordered list');
  });

  await test('13. Mobile, Tablet, and Desktop responsive layout guards including wide tables', () => {
    const src = fs.readFileSync('src/components/archive/ArchiveDetailPage.tsx', 'utf8');
    // Toolbar, search bar, and transcript cards must wrap and clamp safely across viewports
    assert.match(src, /md:sticky md:top-0/);
    assert.match(src, /min-w-\[160px\]/);
    assert.match(src, /flex flex-wrap items-center gap-2/);
    assert.match(src, /wrap-anywhere/);
    assert.match(src, /max-w-full/);
    assert.doesNotMatch(src, /dangerouslySetInnerHTML/);
    // Ensure AiArchiveView passes initialSearchQuery down
    const viewSrc = fs.readFileSync('src/components/archive/AiArchiveView.tsx', 'utf8');
    assert.match(viewSrc, /initialSearchQuery=\{debouncedSearch\}/);

    // Wide 7-column table renders inside a contained horizontal scroll wrapper without clipping columns
    const wideTable = [
      '| Col1 | Col2 | Col3 | Col4 | Col5 | Col6 | Col7 |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      '| Florence | Tuscany | 1420 | Dome | Brunelleschi | Brick | Landmark |',
    ].join('\n');
    const wideHtml = renderToStaticMarkup(
      React.createElement(ReadableMessageBody, { content: wideTable })
    );
    assert.match(wideHtml, /w-full max-w-full overflow-x-auto/);
    assert.equal((wideHtml.match(/<th /g) ?? []).length, 7, 'No columns may be hidden');
    assert.equal((wideHtml.match(/<td /g) ?? []).length, 7, 'All cell values must remain accessible');
  });

  await test('14. Original rawMessages, editedMessages, raw_json, IDs, folders, tags, and Buddy permissions remain unchanged', () => {
    const rec = makeRecord({
      originalFormat: 'txt',
      raw_json: { exportTool: 'custom-v3', originalHash: 'abc123' },
      editedTitle: 'Working Copy Title',
      editedMessages: [
        {
          id: 'm1',
          role: 'user',
          speakerName: 'User',
          content: 'Edited wording for Florence.\n・Item A\n・Item B\nA | B | C\n1 | 2 | 3\n4 | 5 | 6',
          timestamp: 1000,
        },
      ],
    });
    const beforeSnapshot = JSON.stringify(rec);

    const beautified = beautifyArchiveRecord(rec, { sourceVersion: 'raw' });
    const updatedRecord: ArchiveRecord = { ...rec, beautifiedData: beautified };

    // Original object untouched
    assert.equal(JSON.stringify(rec), beforeSnapshot);
    // Updated object preserves every critical field identically
    assert.equal(updatedRecord.id, rec.id);
    assert.equal(updatedRecord.projectId, rec.projectId);
    assert.equal(updatedRecord.folderId, rec.folderId);
    assert.deepEqual(updatedRecord.tagIds, rec.tagIds);
    assert.deepEqual(updatedRecord.rawMessages, rec.rawMessages);
    assert.deepEqual(updatedRecord.editedMessages, rec.editedMessages);
    assert.deepEqual(updatedRecord.raw_json, rec.raw_json);
    assert.deepEqual(updatedRecord.readPermissions, rec.readPermissions);
    assert.deepEqual(updatedRecord.buddyAccess, rec.buddyAccess);
    assert.ok(updatedRecord.beautifiedData);
    assert.equal(updatedRecord.beautifiedData?.sourceVersionUsed, 'raw');
  });

  console.log(`\nALL ${passed} TESTS PASSED`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
