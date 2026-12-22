import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearAiDiagnostics,
  executeChatCompletionRequest,
  finalizeModelReplyText,
  getAiDiagnostics,
  resolveChatProtocolAndEndpoint,
  resolveModelTimeouts,
} from '../src/services/localModelClient';
import { generateBuddyResponse } from '../src/services/aiBuddyService';
import { AiModeBlockedError, setRuntimeWorkspaceMode } from '../src/services/workspaceMode';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  BuddyRequestProgress,
} from '../src/types/models';

let passed = 0;
let failed = 0;
const queue: Array<{ name: string; fn: () => Promise<void> }> = [];

function test(name: string, fn: () => Promise<void>) {
  queue.push({ name, fn });
}

function makeProfile(overrides: Partial<AiConnectionProfile> = {}): AiConnectionProfile {
  return {
    id: 'local_ollama',
    displayName: 'Local Ollama',
    category: 'local_model',
    endpointUrl: 'http://localhost:11434/v1',
    modelIdentifier: 'phi4-mini:latest',
    hasApiKeyConfigured: false,
    status: 'configured',
    notes: '',
    createdAt: Date.now(),
    ...overrides,
  };
}

function makeRouting(profileId = 'local_ollama'): AiFeatureRouting[] {
  return [
    {
      slot: 'buddy_chat',
      label: 'Buddy Chat',
      description: '',
      assignedProfileId: profileId,
    },
  ];
}

function makeSseStream(
  chunks: string[],
  delayMs = 0,
  signal?: AbortSignal
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for (const chunk of chunks) {
          if (signal?.aborted) {
            controller.error(new Error('Aborted'));
            return;
          }
          if (delayMs > 0) {
            await new Promise<void>((resolve, reject) => {
              const t = setTimeout(resolve, delayMs);
              signal?.addEventListener(
                'abort',
                () => {
                  clearTimeout(t);
                  reject(new Error('Aborted'));
                },
                { once: true }
              );
            });
          }
          controller.enqueue(encoder.encode(chunk));
        }
        controller.close();
      } catch (err) {
        try {
          controller.error(err);
        } catch {
          // already closed
        }
      }
    },
  });
}

function sseLine(obj: Record<string, unknown>): string {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

// ---------------------------------------------------------------------------
// 1. Single browser + phi4-mini:latest succeeds via SSE streaming
// ---------------------------------------------------------------------------
test('1. Single browser + phi4-mini:latest succeeds via streaming SSE and records privacy-safe diagnostics', async () => {
  setRuntimeWorkspaceMode('ai');
  clearAiDiagnostics();
  const origFetch = globalThis.fetch;
  const stages: string[] = [];

  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    assert.equal(body.stream, true, 'requests stream: true by default');
    assert.equal(body.model, 'phi4-mini:latest');
    const stream = makeSseStream([
      sseLine({ choices: [{ delta: { content: 'Hello ' } }] }),
      sseLine({ choices: [{ delta: { content: 'harbor!' }, finish_reason: 'stop' }] }),
      'data: [DONE]\n\n',
    ]);
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream; charset=utf-8' },
    });
  }) as typeof fetch;

  try {
    const res = await generateBuddyResponse({
      userText: 'PRIVATE_SECRET_PROMPT_XYZ',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ apiKeySecret: 'SECRET_API_KEY_999' })],
      language: 'en',
      onProgress: (p: BuddyRequestProgress) => stages.push(p.stage),
    });

    assert.equal(res.isError, undefined);
    assert.equal(res.deliveryStatus, 'sent');
    assert.equal(res.content, 'Hello harbor!');
    assert.equal(res.modelLabel, 'phi4-mini:latest');
    assert.ok(stages.includes('connecting'));
    assert.ok(stages.includes('generating'));

    // Diagnostics MUST NOT contain user text, reply, or API keys
    const logs = JSON.stringify(getAiDiagnostics());
    assert.ok(!logs.includes('PRIVATE_SECRET_PROMPT_XYZ'), 'diagnostics must not log prompt');
    assert.ok(!logs.includes('SECRET_API_KEY_999'), 'diagnostics must not log API key');
    assert.ok(!logs.includes('Hello harbor!'), 'diagnostics must not log reply text');
    assert.ok(logs.includes('phi4-mini:latest'), 'diagnostics includes model name');
    assert.ok(logs.includes('completed'), 'diagnostics includes completed stage');
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 2. Single browser + qwen3:4b thinking/reasoning stream & incomplete thinking handling
// ---------------------------------------------------------------------------
test('2. Single browser + qwen3:4b handles reasoning chunks as progress and flags thinking-only replies clearly', async () => {
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;
  const stages: string[] = [];

  // Case A: reasoning chunks followed by clean visible answer (plus inline <think> stripping)
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const stream = makeSseStream(
      [
        sseLine({ choices: [{ delta: { reasoning: 'Considering the harbor mist...' } }] }),
        sseLine({ choices: [{ delta: { reasoning_content: ' Checking characters.' } }] }),
        sseLine({ choices: [{ delta: { content: 'Try asking Mina about ' } }] }),
        sseLine({ choices: [{ delta: { content: 'the brass bell.' }, finish_reason: 'stop' }] }),
        'data: [DONE]\n\n',
      ],
      10,
      init?.signal ?? undefined
    );
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    });
  }) as typeof fetch;

  try {
    const okRes = await generateBuddyResponse({
      userText: 'Ideas for Mina?',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'qwen3:4b' })],
      language: 'en',
      onProgress: (p) => stages.push(p.stage),
    });

    assert.equal(okRes.deliveryStatus, 'sent');
    assert.equal(okRes.content, 'Try asking Mina about the brass bell.');
    assert.ok(stages.includes('thinking'), 'reasoning chunks reported as thinking stage');
    assert.ok(stages.includes('generating'), 'visible chunks reported as generating stage');

    // Case B: thinking-only output with NO final answer returns invalid_response (NOT empty silent failure)
    globalThis.fetch = (async () => {
      const stream = makeSseStream([
        sseLine({ choices: [{ delta: { reasoning: 'Still thinking...' }, finish_reason: 'length' }] }),
        'data: [DONE]\n\n',
      ]);
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as typeof fetch;

    const incompleteRes = await generateBuddyResponse({
      userText: 'Long question',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'qwen3:4b' })],
      language: 'en',
    });

    assert.equal(incompleteRes.isError, true);
    assert.equal(incompleteRes.errorCategory, 'invalid_response');
    assert.ok(incompleteRes.content.toLowerCase().includes('reasoning'));

    // Helper unit check for inline <think>...</think>
    const stripped = finalizeModelReplyText({
      visibleText: '<think>draft thought</think>\n\nFinal clean answer.',
      reasoningText: '',
    });
    assert.equal(stripped.content, 'Final clean answer.');
    assert.equal(stripped.hadThinkingOnly, false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 3 & 4. Two independent browsers sharing one Ollama server without state corruption
// ---------------------------------------------------------------------------
test('3 & 4. Two independent browser clients share one queued Ollama endpoint without corrupting state', async () => {
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;
  let active = 0;
  let maxConcurrent = 0;
  let nextSlot = Promise.resolve();

  // Simulates single-GPU Ollama serial queue (processes one POST at a time)
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const reqBody = JSON.parse(String(init?.body ?? '{}'));
    const userMsg = String(reqBody.messages?.[reqBody.messages.length - 1]?.content ?? '');

    let release!: () => void;
    const prev = nextSlot;
    nextSlot = new Promise<void>((resolve) => {
      release = resolve;
    });

    await prev;
    active += 1;
    maxConcurrent = Math.max(maxConcurrent, active);
    try {
      const stream = makeSseStream(
        [
          sseLine({ choices: [{ delta: { content: `Reply for [${userMsg}]` }, finish_reason: 'stop' }] }),
          'data: [DONE]\n\n',
        ],
        25,
        init?.signal ?? undefined
      );
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    } finally {
      active -= 1;
      release();
    }
  }) as typeof fetch;

  try {
    const profile = makeProfile();
    const routing = makeRouting();
    const progressA: string[] = [];
    const progressB: string[] = [];

    const [browser1, browser2] = await Promise.all([
      generateBuddyResponse({
        userText: 'BROWSER_1',
        attachments: [],
        history: [],
        archiveRecords: [],
        routing,
        profiles: [profile],
        language: 'en',
        onProgress: (p) => progressA.push(p.requestId),
      }),
      generateBuddyResponse({
        userText: 'BROWSER_2',
        attachments: [],
        history: [],
        archiveRecords: [],
        routing,
        profiles: [profile],
        language: 'en',
        onProgress: (p) => progressB.push(p.requestId),
      }),
    ]);

    assert.equal(browser1.content, 'Reply for [BROWSER_1]');
    assert.equal(browser2.content, 'Reply for [BROWSER_2]');
    assert.notEqual(browser1.requestId, browser2.requestId, 'distinct request IDs');
    assert.equal(maxConcurrent, 1, 'simulated Ollama queue serialized both browser requests');
    assert.ok(progressA.every((id) => id === browser1.requestId));
    assert.ok(progressB.every((id) => id === browser2.requestId));
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 5. Waiting on a resident model reports honest awaiting_first_response (NOT false queue claim)
// ---------------------------------------------------------------------------
test('5. Waiting on a loaded model transitions to honest awaiting_first_response via /api/ps probe and succeeds', async () => {
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;
  const stages: string[] = [];

  globalThis.fetch = (async (url: string | URL | Request) => {
    const href = String(url);
    if (href.endsWith('/api/ps')) {
      return new Response(
        JSON.stringify({ models: [{ name: 'phi4-mini:latest' }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (href.endsWith('/api/tags')) {
      return new Response(
        JSON.stringify({ models: [{ name: 'phi4-mini:latest' }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    // Hold main POST headers past probe delay (simulating prefill / contention / internal wait)
    await new Promise((r) => setTimeout(r, 90));
    return new Response(
      makeSseStream([
        sseLine({ choices: [{ delta: { content: 'Finished after waiting!' }, finish_reason: 'stop' }] }),
        'data: [DONE]\n\n',
      ]),
      { status: 200, headers: { 'content-type': 'text/event-stream' } }
    );
  }) as typeof fetch;

  try {
    const res = await generateBuddyResponse({
      userText: 'Waiting test',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile()],
      language: 'en',
      timeoutConfig: {
        firstResponseTimeoutMs: 500,
        idleGenerationTimeoutMs: 500,
        maxTotalTimeoutMs: 1000,
        statusProbeDelayMs: 20,
        statusProbeTimeoutMs: 200,
      },
      onProgress: (p) => stages.push(p.stage),
    });

    assert.equal(res.isError, undefined);
    assert.equal(res.content, 'Finished after waiting!');
    assert.ok(
      stages.includes('awaiting_first_response'),
      `expected awaiting_first_response in ${stages.join(',')}`
    );
    assert.ok(
      !stages.includes('request_queued'),
      'must NOT emit confirmed request_queued when /api/ps only proves model residency'
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 6. Actively generating slow model is NOT prematurely classified as stalled
// ---------------------------------------------------------------------------
test('6. Actively streaming slow model exceeds idleGenerationTimeoutMs in total without stalling', async () => {
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;

  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    // 5 chunks spaced 40ms apart = ~200ms total > idleGenerationTimeoutMs (100ms)
    const stream = makeSseStream(
      [
        sseLine({ choices: [{ delta: { content: 'One ' } }] }),
        sseLine({ choices: [{ delta: { content: 'two ' } }] }),
        sseLine({ choices: [{ delta: { content: 'three ' } }] }),
        sseLine({ choices: [{ delta: { content: 'four ' } }] }),
        sseLine({ choices: [{ delta: { content: 'five.' }, finish_reason: 'stop' }] }),
        'data: [DONE]\n\n',
      ],
      40,
      init?.signal ?? undefined
    );
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    });
  }) as typeof fetch;

  try {
    const res = await generateBuddyResponse({
      userText: 'Slow steady stream',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'qwen3:4b' })],
      language: 'en',
      timeoutConfig: {
        firstResponseTimeoutMs: 300,
        idleGenerationTimeoutMs: 100, // much shorter than total 200ms duration!
        maxTotalTimeoutMs: 1000,
        statusProbeDelayMs: 0,
      },
    });

    assert.equal(res.isError, undefined);
    assert.equal(res.content, 'One two three four five.');
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 7. Genuinely stalled, loading-timeout, and missing-model states classify cleanly
// ---------------------------------------------------------------------------
test('7. Classifies generation_stalled, model_loading_timeout, model_unavailable, and insufficient_resources', async () => {
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;

  try {
    // 7a. Headers open, zero tokens arrive -> generation_stalled
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const never = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener('abort', () => {
            try {
              controller.error(new Error('Aborted'));
            } catch {
              // ignore
            }
          });
        },
      });
      return new Response(never, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as typeof fetch;

    const stalled = await generateBuddyResponse({
      userText: 'hang after headers',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'qwen3:4b' })],
      language: 'en',
      timeoutConfig: {
        firstResponseTimeoutMs: 300,
        idleGenerationTimeoutMs: 60,
        maxTotalTimeoutMs: 500,
        statusProbeDelayMs: 0,
      },
    });
    assert.equal(stalled.isError, true);
    assert.equal(stalled.errorCategory, 'generation_stalled');

    // 7b. /api/ps reports model NOT loaded + headers time out -> model_loading_timeout
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith('/api/ps')) {
        return new Response(JSON.stringify({ models: [{ name: 'other:7b' }] }), { status: 200 });
      }
      if (href.endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen3:4b' }] }), { status: 200 });
      }
      return await new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      });
    }) as typeof fetch;

    const loadTimeout = await generateBuddyResponse({
      userText: 'cold load timeout',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'qwen3:4b' })],
      language: 'en',
      timeoutConfig: {
        firstResponseTimeoutMs: 120,
        idleGenerationTimeoutMs: 120,
        maxTotalTimeoutMs: 500,
        statusProbeDelayMs: 15,
        statusProbeTimeoutMs: 100,
      },
    });
    assert.equal(loadTimeout.isError, true);
    assert.equal(loadTimeout.errorCategory, 'model_loading_timeout');

    // 7c. /api/tags confirms model is NOT installed -> fast model_unavailable
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith('/api/ps')) {
        return new Response(JSON.stringify({ models: [] }), { status: 200 });
      }
      if (href.endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'phi4-mini:latest' }] }), { status: 200 });
      }
      return await new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      });
    }) as typeof fetch;

    const missing = await generateBuddyResponse({
      userText: 'uninstalled model',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'qwen3:4b' })],
      language: 'en',
      timeoutConfig: {
        firstResponseTimeoutMs: 2000,
        idleGenerationTimeoutMs: 500,
        maxTotalTimeoutMs: 3000,
        statusProbeDelayMs: 15,
        statusProbeTimeoutMs: 200,
      },
    });
    assert.equal(missing.isError, true);
    assert.equal(missing.errorCategory, 'model_unavailable');

    // 7d. HTTP 500 OOM -> insufficient_resources
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: 'CUDA out of memory' } }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;

    const oom = await generateBuddyResponse({
      userText: 'oom test',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'qwen3:4b' })],
      language: 'en',
    });
    assert.equal(oom.isError, true);
    assert.equal(oom.errorCategory, 'insufficient_resources');
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 8. Cancelling one request does NOT cancel another independent request
// ---------------------------------------------------------------------------
test('8. Cancelling one request leaves another concurrent request unaffected', async () => {
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;

  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    const text = String(body.messages?.[body.messages.length - 1]?.content ?? '');
    if (text === 'CANCEL_ME') {
      return await new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      });
    }
    return new Response(
      makeSseStream(
        [sseLine({ choices: [{ delta: { content: 'Still succeeded!' }, finish_reason: 'stop' }] }), 'data: [DONE]\n\n'],
        30,
        init?.signal ?? undefined
      ),
      { status: 200, headers: { 'content-type': 'text/event-stream' } }
    );
  }) as typeof fetch;

  try {
    const c1 = new AbortController();
    const c2 = new AbortController();
    setTimeout(() => c1.abort(), 15);

    const p1 = generateBuddyResponse({
      userText: 'CANCEL_ME',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile()],
      language: 'en',
      signal: c1.signal,
    }).then(
      () => 'resolved',
      (err) => (err instanceof Error && err.name === 'AbortError' ? 'aborted' : 'other')
    );

    const p2 = generateBuddyResponse({
      userText: 'KEEP_ME',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile()],
      language: 'en',
      signal: c2.signal,
    });

    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(r1, 'aborted');
    assert.equal(r2.deliveryStatus, 'sent');
    assert.equal(r2.content, 'Still succeeded!');
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 9. Switching models does not reuse stale response state (unit + App.tsx check)
// ---------------------------------------------------------------------------
test('9. Switching models uses distinct model state and App.tsx cancels stale active Buddy requests', async () => {
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;

  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: `Answered by ${body.model}` } }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const rPhi = await generateBuddyResponse({
      userText: 'Q',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'phi4-mini:latest' })],
      language: 'en',
    });
    const rQwen = await generateBuddyResponse({
      userText: 'Q',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'qwen3:4b' })],
      language: 'en',
    });
    assert.equal(rPhi.content, 'Answered by phi4-mini:latest');
    assert.equal(rQwen.content, 'Answered by qwen3:4b');
    assert.notEqual(rPhi.requestId, rQwen.requestId);

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('buddyRequestTokensRef'), 'App.tsx guards responses by request token');
    assert.ok(appSrc.includes('cancelBuddyThreadRequest'), 'App.tsx provides thread-scoped cancel helper');
    assert.ok(appSrc.includes('cancelAllBuddyRequests'), 'App.tsx cancels active requests on model/mode switch');
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 10. Explicit retry does not duplicate previous messages
// ---------------------------------------------------------------------------
test('10. Retry replaces failed assistant error bubble cleanly without duplicating user prompts', async () => {
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(
    appSrc.includes('thread.messages.filter((m) => m.id !== messageId)'),
    'handleRetryOfflineMessage removes failed assistant error bubble before appending retry reply'
  );
  assert.ok(
    appSrc.includes('if (pendingBuddyThreadsRef.current[threadId]) return;'),
    'guards against duplicate concurrent submissions in the same thread'
  );
});

// ---------------------------------------------------------------------------
// 11. Streaming NDJSON (/api/chat), split UTF-8 CJK bytes, & non-streaming JSON
// ---------------------------------------------------------------------------
test('11. Handles native Ollama /api/chat NDJSON, split UTF-8 CJK chunks, and non-streaming JSON', async () => {
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;

  try {
    // Protocol resolver check
    assert.equal(
      resolveChatProtocolAndEndpoint('http://localhost:11434/api/chat').protocol,
      'ollama_native_chat'
    );
    assert.equal(
      resolveChatProtocolAndEndpoint('http://localhost:11434').endpointUrl,
      'http://localhost:11434/v1/chat/completions'
    );

    // Split multi-byte UTF-8 CJK NDJSON stream
    const encoder = new TextEncoder();
    const fullBytes = encoder.encode(
      `${JSON.stringify({ message: { thinking: '思考中' }, done: false })}\n` +
        `${JSON.stringify({ message: { content: '海港霧氣' }, done: false })}\n` +
        `${JSON.stringify({ message: { content: '慢慢散開。' }, done: true, done_reason: 'stop' })}\n`
    );
    // Split right in the middle of a multi-byte UTF-8 character!
    const mid = Math.floor(fullBytes.length / 2);
    const splitStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(fullBytes.slice(0, mid));
        controller.enqueue(fullBytes.slice(mid));
        controller.close();
      },
    });

    globalThis.fetch = (async () =>
      new Response(splitStream, {
        status: 200,
        headers: { 'content-type': 'application/x-ndjson' },
      })) as typeof fetch;

    const ndjsonRes = await executeChatCompletionRequest({
      endpointUrl: 'http://localhost:11434/api/chat',
      model: 'qwen3:4b',
      messages: [{ role: 'user', content: 'hi' }],
      isLocalModel: true,
    });
    assert.equal(ndjsonRes.ok, true);
    if (ndjsonRes.ok) {
      assert.equal(ndjsonRes.content, '海港霧氣慢慢散開。');
      assert.equal(ndjsonRes.streamMode, 'stream');
    }

    // Legacy non-streaming JSON response fallback
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'Non-stream reply' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )) as typeof fetch;

    const nonStreamRes = await executeChatCompletionRequest({
      endpointUrl: 'http://localhost:11434/v1',
      model: 'phi4-mini:latest',
      messages: [{ role: 'user', content: 'hi' }],
      isLocalModel: true,
    });
    assert.equal(nonStreamRes.ok, true);
    if (nonStreamRes.ok) {
      assert.equal(nonStreamRes.content, 'Non-stream reply');
      assert.equal(nonStreamRes.streamMode, 'non_stream');
    }

    // Timeout resolver checks
    const localDef = resolveModelTimeouts({ isLocalModel: true });
    assert.equal(localDef.firstResponseTimeoutMs, 120_000);
    assert.equal(localDef.idleGenerationTimeoutMs, 45_000);
    assert.equal(localDef.maxTotalTimeoutMs, 300_000);

    const legacyCap = resolveModelTimeouts({ isLocalModel: true, legacyTimeoutMs: 500 });
    assert.equal(legacyCap.firstResponseTimeoutMs, 500);
    assert.equal(legacyCap.idleGenerationTimeoutMs, 500);
    assert.equal(legacyCap.maxTotalTimeoutMs, 500);
    assert.equal(legacyCap.statusProbeDelayMs, 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 12. Anti-AI Mode blocks AI execution with zero network calls
// ---------------------------------------------------------------------------
test('12. Anti-AI Mode continues to block execution with zero outbound fetch calls', async () => {
  setRuntimeWorkspaceMode('anti_ai');
  const origFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    throw new Error('Should never fetch in Anti-AI Mode');
  }) as typeof fetch;

  try {
    let blocked = false;
    try {
      await generateBuddyResponse({
        userText: 'Test in anti-AI mode',
        attachments: [],
        history: [],
        archiveRecords: [],
        routing: makeRouting(),
        profiles: [makeProfile()],
        language: 'en',
      });
    } catch (err) {
      blocked = err instanceof AiModeBlockedError;
    }
    assert.equal(blocked, true, 'must throw AiModeBlockedError');
    assert.equal(calls, 0, 'zero fetch calls in Anti-AI Mode');
  } finally {
    globalThis.fetch = origFetch;
    setRuntimeWorkspaceMode('ai');
  }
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
  console.log(`\nOllama Reliability & Concurrency Tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})();
