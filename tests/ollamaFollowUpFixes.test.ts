import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nProvider } from '../src/i18n/I18nContext';
import { ChatPanel } from '../src/components/chat/ChatPanel';
import {
  clearAiDiagnostics,
  executeChatCompletionRequest,
  formatDiagnosticSummary,
  getAiDiagnostics,
} from '../src/services/localModelClient';
import { generateBuddyResponse } from '../src/services/aiBuddyService';
import {
  classifyModelCapabilities,
  fetchEndpointModels,
} from '../src/services/aiConnectionManager';
import { setRuntimeWorkspaceMode } from '../src/services/workspaceMode';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiRequestLifecycleStage,
  BuddyRequestProgress,
  ChatThread,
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
    modelIdentifier: 'qwen3:4b',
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

function makeSseStream(chunks: string[], delayMs = 0): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const chunk of chunks) {
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

function sseLine(obj: Record<string, unknown>): string {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

// ---------------------------------------------------------------------------
// 1. Qwen cold-start delayed model loading + warm follow-up + no auto-retry
// ---------------------------------------------------------------------------
test('1. Simulated Qwen cold-start transitions to model_loading with isColdStart=true and warm follow-up succeeds without auto-retry', async () => {
  setRuntimeWorkspaceMode('ai');
  clearAiDiagnostics();
  const origFetch = globalThis.fetch;
  let postCount = 0;
  let modelLoadedNow = false;
  const coldProgress: BuddyRequestProgress[] = [];

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    if (href.endsWith('/api/ps')) {
      return new Response(
        JSON.stringify({
          models: modelLoadedNow ? [{ name: 'qwen3:4b' }] : [],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (href.endsWith('/api/tags')) {
      return new Response(
        JSON.stringify({ models: [{ name: 'qwen3:4b' }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (href.endsWith('/api/show')) {
      return new Response(
        JSON.stringify({
          capabilities: ['completion', 'thinking', 'tools'],
          details: { family: 'qwen3', families: ['qwen3'], parameter_size: '4B' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }

    postCount += 1;
    if (postCount === 1) {
      // Simulate cold load timeout (no auto-retry!)
      return await new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      });
    }
    // Second request (now model is loaded) succeeds quickly
    return new Response(
      makeSseStream([
        sseLine({ choices: [{ delta: { reasoning: 'Thinking...' } }] }),
        sseLine({ choices: [{ delta: { content: 'Warm Qwen reply' }, finish_reason: 'stop' }] }),
        'data: [DONE]\n\n',
      ]),
      { status: 200, headers: { 'content-type': 'text/event-stream' } }
    );
  }) as typeof fetch;

  try {
    const first = await generateBuddyResponse({
      userText: 'PRIVATE_COLD_PROMPT',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ apiKeySecret: 'SECRET_KEY_1' })],
      language: 'en',
      timeoutConfig: {
        firstResponseTimeoutMs: 140,
        idleGenerationTimeoutMs: 140,
        maxTotalTimeoutMs: 400,
        statusProbeDelayMs: 15,
        statusProbeTimeoutMs: 80,
      },
      onProgress: (p) => coldProgress.push(p),
    });

    assert.equal(postCount, 1, 'must NOT auto-retry failed generation request');
    assert.equal(first.isError, true);
    assert.equal(first.errorCategory, 'model_loading_timeout');
    assert.ok(coldProgress.some((p) => p.stage === 'model_loading' && p.isColdStart === true));
    assert.ok(first.diagnosticSummary?.includes('coldStart=yes'));
    assert.ok(first.diagnosticSummary?.includes('loadedAfter=no'));
    assert.ok(!first.diagnosticSummary?.includes('PRIVATE_COLD_PROMPT'));
    assert.ok(!first.diagnosticSummary?.includes('SECRET_KEY_1'));

    // Now model is warm/loaded in Ollama; second request succeeds
    modelLoadedNow = true;
    const second = await generateBuddyResponse({
      userText: 'Warm prompt',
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
        statusProbeTimeoutMs: 80,
      },
    });
    assert.equal(second.isError, undefined);
    assert.equal(second.content, 'Warm Qwen reply');
    assert.equal(postCount, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 2. Runtime errors, reasoning-only max_total timeout, and mid-stream drops
// ---------------------------------------------------------------------------
test('2. Runtime errors, mid-stream drops, and reasoning-only timeouts are classified distinctly', async () => {
  setRuntimeWorkspaceMode('ai');
  clearAiDiagnostics();
  const origFetch = globalThis.fetch;

  try {
    // 2a. Non-fetch JS TypeError -> runtime_error (NOT ollama_unreachable)
    globalThis.fetch = (async () => {
      throw new TypeError("Cannot read properties of undefined (reading 'foo')");
    }) as typeof fetch;

    const rtErr = await generateBuddyResponse({
      userText: 'runtime err test',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile()],
      language: 'en',
    });
    assert.equal(rtErr.isError, true);
    assert.equal(rtErr.errorCategory, 'runtime_error');
    assert.ok(rtErr.diagnosticSummary?.includes('category=runtime_error'));
    assert.ok(rtErr.diagnosticSummary?.includes('err=TypeError'));

    // 2b. Mid-stream network drop after headers -> network_error (NOT ollama_unreachable)
    globalThis.fetch = (async (url: string | URL | Request) => {
      const href = String(url);
      if (href.endsWith('/api/ps')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen3:4b' }] }), { status: 200 });
      }
      if (href.endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen3:4b' }] }), { status: 200 });
      }
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(sseLine({ choices: [{ delta: { content: 'Partial' } }] })));
          controller.error(new TypeError('network error'));
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as typeof fetch;

    const midDrop = await executeChatCompletionRequest({
      endpointUrl: 'http://localhost:11434/v1',
      model: 'qwen3:4b',
      messages: [{ role: 'user', content: 'hi' }],
      isLocalModel: true,
      timeoutConfig: {
        firstResponseTimeoutMs: 500,
        idleGenerationTimeoutMs: 500,
        maxTotalTimeoutMs: 1000,
        statusProbeDelayMs: 50,
        statusProbeTimeoutMs: 100,
      },
    });
    assert.equal(midDrop.ok, false);
    if (!midDrop.ok) {
      assert.equal(midDrop.errorCategory, 'network_error');
      assert.equal(midDrop.modelLoadedAfter, true, 'post-failure /api/ps probe should record modelLoadedAfter');
      assert.ok(midDrop.diagnosticSummary.includes('loadedAfter=yes'));
    }

    // 2c. Reasoning-only stream hitting max_total timeout flags hadReasoningOnly=true
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith('/api/ps')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen3:4b' }] }), { status: 200 });
      }
      if (href.endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen3:4b' }] }), { status: 200 });
      }
      let timer: ReturnType<typeof setInterval> | undefined;
      const stop = () => {
        if (timer) {
          clearInterval(timer);
          timer = undefined;
        }
      };
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const enc = new TextEncoder();
          init?.signal?.addEventListener(
            'abort',
            () => {
              stop();
              try {
                controller.error(new Error('Aborted'));
              } catch {
                // already closed
              }
            },
            { once: true }
          );
          timer = setInterval(() => {
            try {
              controller.enqueue(enc.encode(sseLine({ choices: [{ delta: { reasoning: 'still thinking ' } }] })));
            } catch {
              stop();
            }
          }, 25);
        },
        cancel() {
          stop();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as typeof fetch;

    const reasoningTimeout = await executeChatCompletionRequest({
      endpointUrl: 'http://localhost:11434/v1',
      model: 'qwen3:4b',
      messages: [{ role: 'user', content: 'think forever' }],
      isLocalModel: true,
      timeoutConfig: {
        firstResponseTimeoutMs: 500,
        idleGenerationTimeoutMs: 500,
        maxTotalTimeoutMs: 160,
        statusProbeDelayMs: 50,
        statusProbeTimeoutMs: 80,
      },
    });
    assert.equal(reasoningTimeout.ok, false);
    if (!reasoningTimeout.ok) {
      assert.equal(reasoningTimeout.errorCategory, 'generation_timeout');
      assert.equal(reasoningTimeout.hadReasoningOnly, true);
      assert.ok(reasoningTimeout.diagnosticSummary.includes('reasoningOnly=yes'));
    }

    // Sanity check diagnostic formatter contains zero user text
    const summary = formatDiagnosticSummary({
      requestId: 'req_test',
      stage: 'failed',
      errorCategory: 'runtime_error',
      elapsedMs: 123,
      chunkCount: 0,
      errorName: 'TypeError',
    });
    assert.ok(summary.includes('category=runtime_error'));
    assert.ok(getAiDiagnostics().length > 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 3 & 4. Actual ChatPanel component renders Stop button across ALL active stages
// ---------------------------------------------------------------------------
function renderBuddyPanel(params: {
  isSending: boolean;
  stage?: AiRequestLifecycleStage;
  isColdStart?: boolean;
  activeThreadIdProp?: string;
  isSidebarMode?: boolean;
}): string {
  const thread: ChatThread = {
    id: 'th_main',
    title: 'Worldbuilding chat',
    messages: [
      {
        id: 'm1',
        role: 'user',
        content: 'Tell me about the harbor town',
        createdAt: Date.now() - 10_000,
      },
    ],
    createdAt: Date.now() - 20_000,
    updatedAt: Date.now() - 10_000,
  };
  const noop = () => {};
  const progress: BuddyRequestProgress | undefined =
    params.isSending && params.stage
      ? {
          requestId: 'req_ui_1',
          stage: params.stage,
          modelLabel: 'qwen3:4b',
          startedAt: Date.now() - 5_000,
          elapsedMs: 5_000,
          chunkCount: params.stage === 'generating' ? 4 : 0,
          isColdStart: params.isColdStart,
          partialText: params.stage === 'generating' ? 'Misty stone harbor...' : undefined,
        }
      : undefined;

  return renderToStaticMarkup(
    React.createElement(I18nProvider, {
      language: 'en',
      onChangeLanguage: noop,
      children: React.createElement(ChatPanel, {
        threads: [thread],
        folders: [],
        tags: [],
        activeThreadId: params.activeThreadIdProp ?? thread.id,
        onSelectThread: noop,
        onCreateThread: noop,
        onRenameThread: noop,
        onToggleStarThread: noop,
        onMoveThreadToFolder: noop,
        onToggleThreadTag: noop,
        onCreateFolder: () => null,
        onRenameFolder: noop,
        onDeleteFolder: noop,
        onCreateTag: () => null,
        onRenameTag: noop,
        onDeleteTag: noop,
        onToggleArchiveThread: noop,
        onDeleteThread: noop,
        onSendMessage: noop,
        onClearThreadMessages: noop,
        onRetryOfflineMessage: noop,
        onCancelRequest: noop,
        activeRequestProgress: progress,
        isSending: params.isSending,
        connectionMode: 'connected',
        connectedModelLabel: 'qwen3:4b',
        isOnline: true,
        isLocalBuddyModel: true,
        authorisedArchiveSummary: {
          authorisedRecordCount: 0,
          authorisedMessageCount: 0,
        },
        isSidebarMode: params.isSidebarMode ?? false,
      }),
    })
  );
}

test('3. Actual ChatPanel component renders composer Stop button and status Stop button when sending (full view and sidebar)', async () => {
  const fullHtml = renderBuddyPanel({ isSending: true, stage: 'generating', isSidebarMode: false });
  assert.ok(fullHtml.includes('data-testid="buddy-stop-btn"'), 'composer Stop button must render in full ChatPanel');
  assert.ok(fullHtml.includes('data-testid="buddy-status-stop-btn"'), 'status bubble Stop button must render in full ChatPanel');
  assert.ok(fullHtml.includes('Stop generating response'), 'Stop button must have accessible aria-label');
  assert.ok(fullHtml.includes('Misty stone harbor...'), 'partial streaming preview renders alongside Stop button');

  const sidebarHtml = renderBuddyPanel({ isSending: true, stage: 'thinking', isSidebarMode: true });
  assert.ok(sidebarHtml.includes('data-testid="buddy-stop-btn"'), 'composer Stop button must render in sidebar ChatPanel');
  assert.ok(sidebarHtml.includes('data-testid="buddy-status-stop-btn"'), 'status bubble Stop button must render in sidebar ChatPanel');

  // Even if activeThreadId prop were empty, fallback to activeThread.id keeps Stop button accessible
  const fallbackIdHtml = renderBuddyPanel({
    isSending: true,
    stage: 'connecting',
    activeThreadIdProp: '',
  });
  assert.ok(fallbackIdHtml.includes('data-testid="buddy-stop-btn"'), 'Stop button must still render with fallback thread id');

  // Idle state hides Stop buttons and shows Send button again
  const idleHtml = renderBuddyPanel({ isSending: false });
  assert.ok(!idleHtml.includes('data-testid="buddy-stop-btn"'), 'composer Stop button must hide when idle');
  assert.ok(!idleHtml.includes('data-testid="buddy-status-stop-btn"'), 'status Stop button must hide when idle');
  assert.ok(idleHtml.includes('Send'), 'Send button returns when generation stops');
});

test('4. Stop button renders across every active request lifecycle stage and cold-start hint appears during model_loading', async () => {
  const activeStages: AiRequestLifecycleStage[] = [
    'connecting',
    'model_loading',
    'awaiting_first_response',
    'request_queued',
    'thinking',
    'generating',
  ];
  for (const stage of activeStages) {
    const html = renderBuddyPanel({
      isSending: true,
      stage,
      isColdStart: stage === 'model_loading',
    });
    assert.ok(
      html.includes('data-testid="buddy-stop-btn"'),
      `composer Stop button must be visible during stage=${stage}`
    );
    assert.ok(
      html.includes('data-testid="buddy-status-stop-btn"'),
      `status Stop button must be visible during stage=${stage}`
    );
    if (stage === 'model_loading') {
      assert.ok(
        html.includes('First request after startup or switching models may take longer'),
        'cold-start guidance hint should render during model_loading'
      );
    }
  }

  // Verify App.tsx resolves activeThreadId safely for both ChatPanel instances
  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('const resolvedActiveThreadId ='), 'App.tsx should resolve activeThreadId against chatThreads');
  assert.ok(appSrc.includes('pendingBuddyThreads[resolvedActiveThreadId]'), 'App.tsx passes resolved isSending state');
  assert.ok(appSrc.includes('min-h-0 min-w-0'), 'Full ChatPanel wrapper enforces flex min-h-0');
});

// ---------------------------------------------------------------------------
// 5, 6, 7. Embedding-only vs chat vs unknown capability filtering (no hardcoding)
// ---------------------------------------------------------------------------
test('5, 6, 7. Capability classification separates embedding-only models from chat models and handles unknown metadata safely', async () => {
  // Authoritative capabilities array (Ollama 0.6.4+)
  assert.equal(classifyModelCapabilities({ capabilities: ['completion', 'thinking', 'tools'] }), 'chat');
  assert.equal(classifyModelCapabilities({ capabilities: ['completion'] }), 'chat');
  assert.equal(classifyModelCapabilities({ capabilities: ['embedding'] }), 'embedding_only');

  // Generic encoder-only families (works for nomic-embed, mxbai-embed, bge-m3, custom names)
  assert.equal(classifyModelCapabilities({ details: { family: 'bert', families: ['bert'] } }), 'embedding_only');
  assert.equal(classifyModelCapabilities({ details: { family: 'nomic-bert', families: ['nomic-bert'] } }), 'embedding_only');
  assert.equal(classifyModelCapabilities({ details: { family: 'xlm-roberta' } }), 'embedding_only');

  // OpenAI-compatible / LM Studio type metadata
  assert.equal(classifyModelCapabilities({ type: 'embeddings' }), 'embedding_only');
  assert.equal(classifyModelCapabilities({ type: 'llm' }), 'chat');

  // Unknown metadata -> safe fallback ('unknown', never blindly assumed chat)
  assert.equal(classifyModelCapabilities({}), 'unknown');
  assert.equal(classifyModelCapabilities({ details: { family: 'custom-arch' } }), 'unknown');

  // End-to-end dynamic discovery with /api/show capability probing
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    if (href.endsWith('/v1/models')) {
      return new Response(
        JSON.stringify({
          data: [
            { id: 'phi4-mini:latest' },
            { id: 'qwen3:4b' },
            { id: 'bge-m3:latest' },
            { id: 'nomic-embed-text:latest' },
            { id: 'experimental-local:v1' },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (href.endsWith('/api/show')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string };
      if (body.model === 'phi4-mini:latest') {
        return new Response(JSON.stringify({ capabilities: ['completion', 'tools'] }), { status: 200 });
      }
      if (body.model === 'qwen3:4b') {
        return new Response(JSON.stringify({ capabilities: ['completion', 'thinking'] }), { status: 200 });
      }
      if (body.model === 'bge-m3:latest') {
        return new Response(JSON.stringify({ capabilities: ['embedding'] }), { status: 200 });
      }
      if (body.model === 'nomic-embed-text:latest') {
        return new Response(
          JSON.stringify({ details: { family: 'nomic-bert', families: ['nomic-bert'] } }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ details: { family: 'custom-unverified' } }), { status: 200 });
    }
    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  try {
    const res = await fetchEndpointModels(
      { endpointUrl: 'http://localhost:11434/v1', category: 'local_model' },
      'en',
      2000
    );
    assert.equal(res.success, true);
    assert.deepEqual(res.chatModels, ['phi4-mini:latest', 'qwen3:4b']);
    assert.deepEqual(res.embeddingModels, ['bge-m3:latest', 'nomic-embed-text:latest']);
    assert.deepEqual(res.unknownCapabilityModels, ['experimental-local:v1']);
    assert.equal(res.models.length, 5, 'all models remain preserved in discovery list for future features');
  } finally {
    globalThis.fetch = origFetch;
  }

  // Verify SettingsView UI excludes embedding_only models from selectable chat options
  const settingsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/settings/SettingsView.tsx'),
    'utf8'
  );
  assert.ok(settingsSrc.includes("capability === 'embedding_only'"));
  assert.ok(settingsSrc.includes('embeddingOnlyWarning'));
  assert.ok(settingsSrc.includes('embeddingModelsHeading'));
});

// ---------------------------------------------------------------------------
// 8. Unsupported chat model errors (HTTP 400 & /api/show) and LM Studio fallback
// ---------------------------------------------------------------------------
test('8. HTTP 400 non-chat model returns model_unsupported and LM Studio without /api/show continues working cleanly', async () => {
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;

  try {
    // 8a. Any non-chat model returning HTTP 400 "does not support chat"
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: { message: 'some-embed-model:latest does not support chat' } }),
        { status: 400, headers: { 'content-type': 'application/json' } }
      )) as typeof fetch;

    const unsupported = await generateBuddyResponse({
      userText: 'hello',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'some-embed-model:latest' })],
      language: 'en',
    });
    assert.equal(unsupported.isError, true);
    assert.equal(unsupported.errorCategory, 'model_unsupported');
    assert.ok(unsupported.content.toLowerCase().includes('does not support chat'));

    // 8b. /api/show probe detecting embedding-only model during slow header wait aborts fast
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith('/api/ps')) {
        return new Response(JSON.stringify({ models: [] }), { status: 200 });
      }
      if (href.endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'any-embed:v2' }] }), { status: 200 });
      }
      if (href.endsWith('/api/show')) {
        return new Response(JSON.stringify({ capabilities: ['embedding'] }), { status: 200 });
      }
      return await new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      });
    }) as typeof fetch;

    const probeBlocked = await generateBuddyResponse({
      userText: 'hello',
      attachments: [],
      history: [],
      archiveRecords: [],
      routing: makeRouting(),
      profiles: [makeProfile({ modelIdentifier: 'any-embed:v2' })],
      language: 'en',
      timeoutConfig: {
        firstResponseTimeoutMs: 2000,
        idleGenerationTimeoutMs: 500,
        maxTotalTimeoutMs: 3000,
        statusProbeDelayMs: 15,
        statusProbeTimeoutMs: 200,
      },
    });
    assert.equal(probeBlocked.isError, true);
    assert.equal(probeBlocked.errorCategory, 'model_unsupported');

    // 8c. LM Studio (/v1/models only, /api/show returns 404) stays selectable via unknown fallback
    globalThis.fetch = (async (url: string | URL | Request) => {
      const href = String(url);
      if (href.endsWith('/v1/models')) {
        return new Response(
          JSON.stringify({ data: [{ id: 'lmstudio-community/llama-3.2' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    const lmStudio = await fetchEndpointModels(
      { endpointUrl: 'http://127.0.0.1:1234/v1', category: 'local_model' },
      'en',
      2000
    );
    assert.equal(lmStudio.success, true);
    assert.deepEqual(lmStudio.models, ['lmstudio-community/llama-3.2']);
    assert.deepEqual(lmStudio.unknownCapabilityModels, ['lmstudio-community/llama-3.2']);
    assert.deepEqual(lmStudio.embeddingModels, []);
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 9. Honest waiting vs HTTP 429/503 queue busy + otherLoadedCount tracking
// ---------------------------------------------------------------------------
test('9. Resident model timeout reports first_response_timeout with otherLoadedCount; HTTP 429/503 reports request_queued_timeout', async () => {
  setRuntimeWorkspaceMode('ai');
  clearAiDiagnostics();
  const origFetch = globalThis.fetch;

  try {
    // 9a. /api/ps shows BOTH phi4-mini and qwen3:4b loaded, headers time out -> honest first_response_timeout (NOT request_queued_timeout)
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith('/api/ps')) {
        return new Response(
          JSON.stringify({ models: [{ name: 'phi4-mini:latest' }, { name: 'qwen3:4b' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (href.endsWith('/api/tags')) {
        return new Response(
          JSON.stringify({ models: [{ name: 'phi4-mini:latest' }, { name: 'qwen3:4b' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (href.endsWith('/api/show')) {
        return new Response(JSON.stringify({ capabilities: ['completion', 'thinking'] }), { status: 200 });
      }
      return await new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      });
    }) as typeof fetch;

    const progressSeen: BuddyRequestProgress[] = [];
    const residentTimeout = await executeChatCompletionRequest({
      endpointUrl: 'http://localhost:11434/v1',
      model: 'qwen3:4b',
      messages: [{ role: 'user', content: 'hi' }],
      isLocalModel: true,
      timeoutConfig: {
        firstResponseTimeoutMs: 130,
        idleGenerationTimeoutMs: 130,
        maxTotalTimeoutMs: 400,
        statusProbeDelayMs: 15,
        statusProbeTimeoutMs: 80,
      },
      onProgress: (p) => progressSeen.push(p),
    });
    assert.equal(residentTimeout.ok, false);
    if (!residentTimeout.ok) {
      assert.equal(residentTimeout.errorCategory, 'first_response_timeout');
      assert.equal(residentTimeout.loadedModelsCount, 2);
      assert.equal(residentTimeout.otherLoadedCount, 1);
      assert.ok(residentTimeout.diagnosticSummary.includes('otherLoaded=1'));
      assert.ok(residentTimeout.diagnosticSummary.includes('loadedModels=2'));
    }
    assert.ok(progressSeen.some((p) => p.stage === 'awaiting_first_response' && p.otherLoadedCount === 1));
    assert.ok(!progressSeen.some((p) => p.stage === 'request_queued'));

    // 9b. Explicit HTTP 429 or 503 busy -> request_queued_timeout (confirmed server busy signal)
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: 'server busy, queue full' } }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;

    const serverBusy = await executeChatCompletionRequest({
      endpointUrl: 'http://localhost:11434/v1',
      model: 'qwen3:4b',
      messages: [{ role: 'user', content: 'hi' }],
      isLocalModel: true,
    });
    assert.equal(serverBusy.ok, false);
    if (!serverBusy.ok) {
      assert.equal(serverBusy.errorCategory, 'request_queued_timeout');
    }

    // 9c. ChatPanel renders honest awaiting_first_response hint + other-model-loaded note
    const html = renderToStaticMarkup(
      React.createElement(I18nProvider, {
        language: 'en',
        onChangeLanguage: () => {},
        children: React.createElement(ChatPanel, {
          threads: [
            {
              id: 't1',
              title: 'Test',
              messages: [{ id: 'm1', role: 'user', content: 'Hi', createdAt: Date.now() }],
              createdAt: Date.now(),
              updatedAt: Date.now(),
            },
          ],
          folders: [],
          tags: [],
          activeThreadId: 't1',
          onSelectThread: () => {},
          onCreateThread: () => {},
          onRenameThread: () => {},
          onToggleStarThread: () => {},
          onMoveThreadToFolder: () => {},
          onToggleThreadTag: () => {},
          onCreateFolder: () => null,
          onRenameFolder: () => {},
          onDeleteFolder: () => {},
          onCreateTag: () => null,
          onRenameTag: () => {},
          onDeleteTag: () => {},
          onToggleArchiveThread: () => {},
          onDeleteThread: () => {},
          onSendMessage: () => {},
          onClearThreadMessages: () => {},
          onCancelRequest: () => {},
          isSending: true,
          activeRequestProgress: {
            requestId: 'req_honest',
            stage: 'awaiting_first_response',
            modelLabel: 'qwen3:4b',
            startedAt: Date.now() - 3000,
            elapsedMs: 3000,
            chunkCount: 0,
            modelLoaded: true,
            loadedModelsCount: 2,
            otherLoadedCount: 1,
          },
          connectionMode: 'connected',
          connectedModelLabel: 'qwen3:4b',
          isOnline: true,
          isLocalBuddyModel: true,
          authorisedArchiveSummary: { authorisedRecordCount: 0, authorisedMessageCount: 0 },
        }),
      })
    );
    assert.ok(html.includes('Model loaded'));
    assert.ok(html.includes('1 other model currently loaded in memory'));
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 10. Simultaneous Phi+Phi and Phi+Qwen (simulated independent browser calls)
// ---------------------------------------------------------------------------
test('10. Simulated simultaneous Phi+Phi and Phi+Qwen keep isolated progress and distinct diagnostics', async () => {
  setRuntimeWorkspaceMode('ai');
  clearAiDiagnostics();
  const origFetch = globalThis.fetch;

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    if (href.endsWith('/api/ps')) {
      return new Response(
        JSON.stringify({ models: [{ name: 'phi4-mini:latest' }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (href.endsWith('/api/tags')) {
      return new Response(
        JSON.stringify({ models: [{ name: 'phi4-mini:latest' }, { name: 'qwen3:4b' }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (href.endsWith('/api/show')) {
      return new Response(JSON.stringify({ capabilities: ['completion'] }), { status: 200 });
    }
    const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string; messages?: Array<{ content: string }> };
    const tag = body.messages?.[body.messages.length - 1]?.content ?? '';
    const delay = body.model === 'qwen3:4b' ? 50 : 15;
    await new Promise((r) => setTimeout(r, delay));
    return new Response(
      makeSseStream([
        sseLine({ choices: [{ delta: { content: `${body.model}:${tag}` }, finish_reason: 'stop' }] }),
        'data: [DONE]\n\n',
      ]),
      { status: 200, headers: { 'content-type': 'text/event-stream' } }
    );
  }) as typeof fetch;

  try {
    // 10a. Simultaneous Phi + Phi
    const [phiA, phiB] = await Promise.all([
      executeChatCompletionRequest({
        endpointUrl: 'http://localhost:11434/v1',
        model: 'phi4-mini:latest',
        messages: [{ role: 'user', content: 'A' }],
        isLocalModel: true,
      }),
      executeChatCompletionRequest({
        endpointUrl: 'http://localhost:11434/v1',
        model: 'phi4-mini:latest',
        messages: [{ role: 'user', content: 'B' }],
        isLocalModel: true,
      }),
    ]);
    assert.equal(phiA.ok, true);
    assert.equal(phiB.ok, true);
    if (phiA.ok && phiB.ok) {
      assert.equal(phiA.content, 'phi4-mini:latest:A');
      assert.equal(phiB.content, 'phi4-mini:latest:B');
      assert.notEqual(phiA.requestId, phiB.requestId);
    }

    // 10b. Simultaneous Phi + Qwen (Qwen observes phi4-mini loaded as otherLoaded=1 if delayed)
    const qwenStages: BuddyRequestProgress[] = [];
    const [phiRes, qwenRes] = await Promise.all([
      executeChatCompletionRequest({
        endpointUrl: 'http://localhost:11434/v1',
        model: 'phi4-mini:latest',
        messages: [{ role: 'user', content: 'FAST' }],
        isLocalModel: true,
        timeoutConfig: {
          firstResponseTimeoutMs: 500,
          idleGenerationTimeoutMs: 500,
          maxTotalTimeoutMs: 1000,
          statusProbeDelayMs: 20,
          statusProbeTimeoutMs: 80,
        },
      }),
      executeChatCompletionRequest({
        endpointUrl: 'http://localhost:11434/v1',
        model: 'qwen3:4b',
        messages: [{ role: 'user', content: 'SLOW' }],
        isLocalModel: true,
        timeoutConfig: {
          firstResponseTimeoutMs: 500,
          idleGenerationTimeoutMs: 500,
          maxTotalTimeoutMs: 1000,
          statusProbeDelayMs: 15,
          statusProbeTimeoutMs: 80,
        },
        onProgress: (p) => qwenStages.push(p),
      }),
    ]);
    assert.equal(phiRes.ok, true);
    assert.equal(qwenRes.ok, true);
    if (phiRes.ok && qwenRes.ok) {
      assert.equal(phiRes.content, 'phi4-mini:latest:FAST');
      assert.equal(qwenRes.content, 'qwen3:4b:SLOW');
    }
    assert.ok(qwenStages.some((p) => p.stage === 'model_loading' && p.otherLoadedCount === 1));
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 11. Cancel during model_loading, awaiting_first_response, and generating
// ---------------------------------------------------------------------------
test('11. Cancellation succeeds cleanly during model_loading, awaiting_first_response, and generating', async () => {
  setRuntimeWorkspaceMode('ai');
  const origFetch = globalThis.fetch;

  try {
    // Helper to test abort right after a given stage appears
    const testCancelAtStage = async (
      targetStage: 'model_loading' | 'awaiting_first_response' | 'generating',
      loaded: boolean
    ) => {
      const controller = new AbortController();
      globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
        const href = String(url);
        if (href.endsWith('/api/ps')) {
          return new Response(
            JSON.stringify({ models: loaded ? [{ name: 'qwen3:4b' }] : [] }),
            { status: 200 }
          );
        }
        if (href.endsWith('/api/tags')) {
          return new Response(
            JSON.stringify({ models: [{ name: 'qwen3:4b' }] }),
            { status: 200 }
          );
        }
        if (href.endsWith('/api/show')) {
          return new Response(JSON.stringify({ capabilities: ['completion'] }), { status: 200 });
        }
        if (targetStage === 'generating') {
          const stream = new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(new TextEncoder().encode(sseLine({ choices: [{ delta: { content: 'hi ' } }] })));
              init?.signal?.addEventListener('abort', () => {
                try {
                  c.error(new Error('Aborted'));
                } catch {
                  // already closed
                }
              });
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          });
        }
        return await new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
        });
      }) as typeof fetch;

      const res = await executeChatCompletionRequest({
        endpointUrl: 'http://localhost:11434/v1',
        model: 'qwen3:4b',
        messages: [{ role: 'user', content: 'cancel test' }],
        isLocalModel: true,
        signal: controller.signal,
        timeoutConfig: {
          firstResponseTimeoutMs: 2000,
          idleGenerationTimeoutMs: 2000,
          maxTotalTimeoutMs: 4000,
          statusProbeDelayMs: 15,
          statusProbeTimeoutMs: 80,
        },
        onProgress: (p) => {
          if (p.stage === targetStage) {
            controller.abort();
          }
        },
      });
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.errorCategory, 'request_cancelled', `expected request_cancelled at ${targetStage}`);
      }
    };

    await testCancelAtStage('model_loading', false);
    await testCancelAtStage('awaiting_first_response', true);
    await testCancelAtStage('generating', true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

async function run() {
  for (const item of queue) {
    try {
      await item.fn();
      console.log(`PASS ${item.name}`);
      passed += 1;
    } catch (err) {
      console.error(`FAIL ${item.name}`);
      console.error(err);
      failed += 1;
    }
  }
  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void run();
