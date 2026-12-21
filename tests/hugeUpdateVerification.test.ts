import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  formatArchiveRecordAsJson,
  formatArchiveRecordAsTxt,
  parseFlexibleTimestamp,
  resolveReadableArchiveTranscript,
  sanitizeExportFilename,
} from '../src/utils/conversationFormatter';
import { copyTextToClipboard } from '../src/utils/clipboard';
import { parseExternalAiImportText } from '../src/services/archiveImporter';
import { fetchEndpointModels, testAiConnectionEndpoint } from '../src/services/aiConnectionManager';
import { generateBuddyResponse } from '../src/services/aiBuddyService';
import {
  createEmptySummarySections,
  getSummarySectionMeta,
} from '../src/services/aiSummaryService';
import { setRuntimeWorkspaceMode } from '../src/services/workspaceMode';
import { AiConnectionProfile, ArchiveRecord } from '../src/types/models';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

const sampleJsonTurnArray = JSON.stringify([
  {
    role: 'Prompt',
    say: '@web search 地球如何形成？先有地、再有海、最後才到空？\\n請用一些一般人易懂的詞語解釋',
    time: '08/12/2026, 00:01:51',
  },
  {
    role: 'Response',
    model: 'gpt-6-mini',
    say: '其實，地球的形成並不是簡單的「先有地、再有海、最後才有天空」。\\n\\n更準確的說法是：\\n\\n1. 先形成地球\\n2. 出現早期大氣層\\n3. 地表逐漸冷卻',
    time: '08/12/2026, 00:01:53',
  },
]);

const sampleHeadingTxt = [
  '## Prompt:',
  '13/12/2026, 23:48:13',
  '',
  '選擇題',
  '',
  '## Response:',
  '13/12/2026, 23:48:14 · gpt-6-mini',
  '',
  '來！你是想玩一般選擇題、知識問答，還是角色／世界觀相關的選擇題？',
  '',
  '## Prompt:',
  '13/12/2026, 23:48:48',
  '',
  '你覺得那個名字比較好？為什麼？',
  '1 席拉亞',
  '2 瑟拉雅',
].join('\n');

async function runAll() {
  setRuntimeWorkspaceMode('ai');
  // 1. Flexible timestamp parser
  await test('parses DD/MM/YYYY, HH:mm:ss timestamps accurately', () => {
    const ts = parseFlexibleTimestamp('08/12/2026, 00:01:51', 0);
    const d = new Date(ts);
    assert.equal(d.getFullYear(), 2026);
    assert.equal(d.getMonth(), 11); // December (0-indexed)
    assert.equal(d.getDate(), 8);
    assert.equal(d.getHours(), 0);
    assert.equal(d.getMinutes(), 1);
    assert.equal(d.getSeconds(), 51);
  });

  // 2. JSON turn-array import (even when uploaded with .txt extension!)
  await test('imports top-level JSON turn arrays as json format with decoded newlines & model metadata', () => {
    const result = parseExternalAiImportText(
      sampleJsonTurnArray,
      'ChatGPT-解釋地球形成順序-20261215-0143.txt',
      'chatgpt',
      'zh-TW'
    );
    assert.equal(result.records.length, 1);
    const rec = result.records[0];
    assert.equal(rec.originalFormat, 'json');
    assert.equal(rec.rawMessages.length, 2);
    assert.equal(rec.rawMessages[0].role, 'user');
    assert.equal(rec.rawMessages[1].role, 'assistant');
    assert.equal(rec.rawMessages[1].modelName, 'gpt-6-mini');
    assert.ok(!rec.rawMessages[1].content.includes('\\n\\n'), 'Should decode literal \\n\\n');
    assert.ok(rec.rawMessages[1].content.includes('\n\n'), 'Should contain real paragraph breaks');
    assert.ok(rec.raw_json, 'Should preserve original raw_json');
  });

  // 3. Markdown heading TXT import (## Prompt: / ## Response:)
  await test('parses ## Prompt: / ## Response: TXT transcripts with timestamps and model metadata', () => {
    const result = parseExternalAiImportText(
      sampleHeadingTxt,
      'quiz-export.txt',
      'chatgpt',
      'zh-TW'
    );
    assert.equal(result.records.length, 1);
    const rec = result.records[0];
    assert.equal(rec.originalFormat, 'txt');
    assert.equal(rec.rawMessages.length, 3);
    assert.equal(rec.rawMessages[0].role, 'user');
    assert.equal(rec.rawMessages[0].content, '選擇題');
    assert.equal(rec.rawMessages[1].role, 'assistant');
    assert.equal(rec.rawMessages[1].modelName, 'gpt-6-mini');
    assert.ok(!rec.rawMessages[1].content.includes('23:48:14'), 'Timestamp should be metadata, not body');
    assert.equal(rec.rawMessages[2].role, 'user');
    assert.ok(rec.rawMessages[2].content.includes('1 席拉亞'));
  });

  // 4. Non-destructive render-time decoding of legacy mislabeled records
  await test('decodes legacy single-blob JSON stored as TXT without mutating rawMessages', () => {
    const legacyRecord: ArchiveRecord = {
      id: 'legacy_1',
      schemaVersion: 2,
      title: 'ChatGPT-解釋地球形成順序-20261215-0143',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
      sourcePlatform: 'chatgpt',
      originalFormat: 'txt', // wrongly stored previously
      isStarred: false,
      providerMeta: {
        category: 'commercial_api',
        providerName: 'ChatGPT',
        modelLabel: 'TXT Transcript Import',
      },
      rawMessages: [
        {
          id: 'blob_msg_1',
          role: 'assistant',
          content: sampleJsonTurnArray,
          timestamp: 1700000000000,
        },
      ],
      readPermissions: {},
      buddyAccess: {
        allowWholeConversation: false,
        messagePermissions: {},
      },
    };

    const resolved = resolveReadableArchiveTranscript(legacyRecord, legacyRecord.rawMessages, {
      userLabel: '使用者',
      assistantLabel: 'ChatGPT',
    });
    assert.equal(resolved.detectedFormat, 'json');
    assert.equal(resolved.wasDecodedAtRender, true);
    assert.equal(resolved.turns.length, 2);
    assert.equal(resolved.turns[0].sourceMessageId, 'blob_msg_1');
    assert.equal(resolved.turns[0].isPrimaryTurnForSource, true);
    assert.equal(resolved.turns[1].isPrimaryTurnForSource, false);
    assert.equal(resolved.turns[1].modelName, 'gpt-6-mini');
    assert.ok(!resolved.turns[1].content.includes('\\n\\n'));
    // Original rawMessages MUST remain completely untouched
    assert.equal(legacyRecord.rawMessages.length, 1);
    assert.equal(legacyRecord.rawMessages[0].content, sampleJsonTurnArray);
    assert.equal(legacyRecord.originalFormat, 'txt');
  });

  // 5. TXT export readability
  await test('exports archive conversation as clean readable TXT document with real paragraph breaks', () => {
    const rec: ArchiveRecord = {
      id: 'exp_1',
      schemaVersion: 2,
      title: 'Earth Formation',
      createdAt: Date.parse('2026-12-08T00:01:51Z'),
      updatedAt: Date.parse('2026-12-08T00:01:53Z'),
      sourcePlatform: 'chatgpt',
      originalFormat: 'txt',
      isStarred: false,
      userNotes: 'Good intro explanation.',
      providerMeta: {
        category: 'commercial_api',
        providerName: 'ChatGPT',
        modelLabel: 'gpt-6-mini',
      },
      rawMessages: [
        {
          id: 'm_blob',
          role: 'assistant',
          content: sampleJsonTurnArray,
          timestamp: Date.parse('2026-12-08T00:01:51Z'),
        },
      ],
      readPermissions: {},
    };
    const txt = formatArchiveRecordAsTxt(rec, {
      userLabel: 'User',
      assistantLabel: 'ChatGPT',
      platformLabel: 'ChatGPT',
      notesHeading: 'Notes',
    });
    assert.ok(txt.includes('Earth Formation'));
    assert.ok(txt.includes('Format: JSON'));
    assert.ok(txt.includes('gpt-6-mini'));
    assert.ok(txt.includes('Notes:\nGood intro explanation.'));
    assert.ok(!txt.includes('"role": "Prompt"'), 'TXT export must not dump raw JSON');
    assert.ok(!txt.includes('\\n\\n'), 'TXT export must use real newlines');
    assert.equal(sanitizeExportFilename('Earth: Formation / 2026', 'txt'), 'Earth_-Formation-_-2026.txt');
  });

  // 6. JSON export validity & re-importability
  await test('exports valid re-importable JSON preserving raw data and project metadata', () => {
    const rec: ArchiveRecord = {
      id: 'exp_json_1',
      schemaVersion: 2,
      title: 'Worldbuilding Q&A',
      createdAt: 1700000000000,
      updatedAt: 1700000005000,
      sourcePlatform: 'chatgpt',
      originalFormat: 'json',
      isStarred: true,
      sourceProject: {
        platform: 'chatgpt',
        sourceProjectId: 'g-p-123',
        sourceProjectName: 'Harbor Novel',
      },
      providerMeta: {
        category: 'commercial_api',
        providerName: 'ChatGPT',
        modelLabel: 'gpt-6-mini',
      },
      rawMessages: [
        { id: 'u1', role: 'user', content: 'Tell me about mist.', timestamp: 1700000000000 },
        { id: 'a1', role: 'assistant', modelName: 'gpt-6-mini', content: 'Mist wraps the harbor.\n\nQuiet streets.', timestamp: 1700000001000 },
      ],
      readPermissions: { u1: true },
      buddyAccess: { allowWholeConversation: false, messagePermissions: { u1: true } },
    };
    const jsonStr = formatArchiveRecordAsJson(rec);
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    assert.equal(parsed.exportFormat, 'messy-inspiration-archive-record');
    assert.equal(parsed.detectedFormat, 'json');
    assert.ok(Array.isArray(parsed.conversations));
    const reimported = parseExternalAiImportText(jsonStr, sanitizeExportFilename(rec.title, 'json'), 'chatgpt', 'en');
    assert.equal(reimported.records.length, 1);
    assert.equal(reimported.records[0].originalFormat, 'json');
    assert.equal(reimported.records[0].rawMessages.length, 2);
    assert.equal(reimported.records[0].rawMessages[1].modelName, 'gpt-6-mini');
  });

  // 7. Dynamic model discovery: OpenAI-compatible /v1/models (LM Studio / Ollama / vLLM)
  await test('discovers real models from /v1/models without inventing names', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: [{ id: 'phi4-mini:latest' }, { id: 'qwen2.5:7b' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    try {
      const res = await fetchEndpointModels({ endpointUrl: 'http://localhost:11434/v1' }, 'en');
      assert.equal(res.success, true);
      assert.equal(res.source, 'openai_models');
      assert.deepEqual(res.models, ['phi4-mini:latest', 'qwen2.5:7b']);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  // 8. Dynamic model discovery: Ollama /api/tags fallback + empty/error handling
  await test('falls back to Ollama /api/tags and returns empty list honestly on failure', async () => {
    const origFetch = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (url: string | URL | Request) => {
      const urlStr = String(url);
      calls.push(urlStr);
      if (urlStr.endsWith('/v1/models')) {
        return new Response('Not Found', { status: 404 });
      }
      return new Response(
        JSON.stringify({ models: [{ name: 'llama3.2:latest' }, { name: 'gemma3:4b' }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const res = await testAiConnectionEndpoint(
        {
          id: 'p1',
          displayName: 'Ollama',
          category: 'local_model',
          endpointUrl: 'http://localhost:11434',
          modelIdentifier: '',
          hasApiKeyConfigured: false,
          status: 'configured',
          notes: '',
          createdAt: Date.now(),
        },
        'en'
      );
      assert.equal(res.success, true);
      assert.equal(res.source, 'ollama_tags');
      assert.deepEqual(res.models, ['llama3.2:latest', 'gemma3:4b']);
      assert.ok(calls.some((u) => u.endsWith('/api/tags')));

      // Network failure -> empty models, no invented names
      globalThis.fetch = (async () => {
        throw new Error('ECONNREFUSED');
      }) as typeof fetch;
      const failRes = await fetchEndpointModels({ endpointUrl: 'http://localhost:1234/v1' }, 'en');
      assert.equal(failRes.success, false);
      assert.deepEqual(failRes.models, []);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  // 9. Buddy generation loading/error/timeout/missing-model states
  await test('generateBuddyResponse validates missing model, handles HTTP error, and aborts on timeout', async () => {
    const baseProfile: AiConnectionProfile = {
      id: 'buddy_local',
      displayName: 'Local Ollama',
      category: 'local_model',
      endpointUrl: 'http://localhost:11434/v1',
      modelIdentifier: '',
      hasApiKeyConfigured: false,
      status: 'configured',
      notes: '',
      createdAt: Date.now(),
    };
    const routing = [
      { slot: 'buddy_chat' as const, label: 'Chat', description: '', assignedProfileId: 'buddy_local' },
    ];

    // Missing model
    const noModel = await generateBuddyResponse({
      userText: 'hi',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing,
      profiles: [baseProfile],
      language: 'en',
    });
    assert.equal(noModel.isError, true);
    assert.equal(noModel.deliveryStatus, 'failed_offline');

    const withModel = { ...baseProfile, modelIdentifier: 'phi4-mini:latest' };
    const origFetch = globalThis.fetch;

    // HTTP 500 failure returns explicit retryable error (NOT silent mock echo!)
    globalThis.fetch = (async () => new Response('Model crashed', { status: 500 })) as typeof fetch;
    try {
      const errRes = await generateBuddyResponse({
        userText: 'hello',
        attachments: [],
        history: [],
        archiveRecords: [],
        routing,
        profiles: [withModel],
        language: 'en',
      });
      assert.equal(errRes.isError, true);
      assert.equal(errRes.responseMode, 'connected');
      assert.ok(errRes.content.includes('HTTP 500'));
    } finally {
      globalThis.fetch = origFetch;
    }

    // Timeout abort
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      return await new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('Aborted'));
        });
      });
    }) as typeof fetch;
    try {
      const timeoutRes = await generateBuddyResponse({
        userText: 'slow request',
        attachments: [],
        history: [],
        archiveRecords: [],
        routing,
        profiles: [withModel],
        language: 'en',
        timeoutMs: 30,
      });
      assert.equal(timeoutRes.isError, true);
      assert.ok(timeoutRes.content.toLowerCase().includes('timed out'));
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  // 10. Clipboard safety + Archive permissions dropdown + Creative Preview AI Summary regression
  await test('clipboard helper fails gracefully, Archive permissions stay collapsible, and AI Summary stays intact', async () => {
    const okNoEnv = await copyTextToClipboard('clean message text');
    assert.equal(typeof okNoEnv, 'boolean');

    // Verify Creative Preview AI Summary structure is completely intact
    const sections = createEmptySummarySections();
    const meta = getSummarySectionMeta('zh-TW');
    assert.equal(meta.length, 11);
    assert.ok(Object.prototype.hasOwnProperty.call(sections, 'overall_concept'));
    assert.ok(Object.prototype.hasOwnProperty.call(sections, 'potential_contradictions'));

    // Verify ArchiveDetailPage renders collapsible Buddy permissions dropdown
    const archiveSrc = fs.readFileSync('src/components/archive/ArchiveDetailPage.tsx', 'utf-8');
    assert.ok(archiveSrc.includes('buddyPermsOpen'), 'Should have collapsible permission state');
    assert.ok(archiveSrc.includes('aria-expanded={buddyPermsOpen}'), 'Should expose aria-expanded');
    assert.ok(archiveSrc.includes('resolveReadableArchiveTranscript'), 'Should decode blobs non-destructively');
    assert.ok(archiveSrc.includes('ReadableMessageBody'), 'Should render readable markdown body');
  });

  console.log(`\nALL ${passed} TESTS PASSED`);
}

runAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
