import {
  AiModelErrorCategory,
  AiRequestLifecycleStage,
  AiTimeoutConfig,
  BuddyRequestProgress,
} from '../types/models';
import { assertAiModeAllowed } from './workspaceMode';

export type ChatEndpointProtocol = 'openai_chat_completions' | 'ollama_native_chat';

export interface AiDiagnosticLogEntry {
  requestId: string;
  timestamp: number;
  endpointOrigin: string;
  model: string;
  protocol: ChatEndpointProtocol;
  stage: AiRequestLifecycleStage;
  streamMode: 'stream' | 'non_stream' | 'unknown';
  elapsedMs: number;
  firstByteMs?: number;
  firstTokenMs?: number;
  chunkCount: number;
  httpStatus?: number;
  errorCategory?: AiModelErrorCategory;
  note?: string;
}

const MAX_DIAGNOSTIC_ENTRIES = 60;
const diagnosticBuffer: AiDiagnosticLogEntry[] = [];

/**
 * Records privacy-safe metadata ONLY (never prompts, user text, replies,
 * annotations, or API keys).
 */
export function recordAiDiagnostic(entry: AiDiagnosticLogEntry): void {
  diagnosticBuffer.push(entry);
  if (diagnosticBuffer.length > MAX_DIAGNOSTIC_ENTRIES) {
    diagnosticBuffer.splice(0, diagnosticBuffer.length - MAX_DIAGNOSTIC_ENTRIES);
  }
  if (typeof console !== 'undefined') {
    const label = `[AI Buddy] ${entry.requestId} ${entry.stage} model=${entry.model} ${entry.elapsedMs}ms`;
    if (entry.stage === 'failed') {
      console.warn(label, {
        endpointOrigin: entry.endpointOrigin,
        protocol: entry.protocol,
        streamMode: entry.streamMode,
        firstByteMs: entry.firstByteMs,
        firstTokenMs: entry.firstTokenMs,
        chunkCount: entry.chunkCount,
        httpStatus: entry.httpStatus,
        errorCategory: entry.errorCategory,
      });
    } else if (typeof console.debug === 'function') {
      console.debug(label, {
        endpointOrigin: entry.endpointOrigin,
        protocol: entry.protocol,
        streamMode: entry.streamMode,
        firstByteMs: entry.firstByteMs,
        firstTokenMs: entry.firstTokenMs,
        chunkCount: entry.chunkCount,
      });
    }
  }
}

export function getAiDiagnostics(): AiDiagnosticLogEntry[] {
  return diagnosticBuffer.slice();
}

export function clearAiDiagnostics(): void {
  diagnosticBuffer.length = 0;
}

export function createRequestId(): string {
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface ResolvedChatEndpoint {
  endpointUrl: string;
  origin: string;
  protocol: ChatEndpointProtocol;
}

export function resolveChatProtocolAndEndpoint(rawUrl: string): ResolvedChatEndpoint {
  const base = rawUrl.trim().replace(/\/+$/, '');
  let origin = base;
  try {
    origin = new URL(base).origin;
  } catch {
    // Keep trimmed base if URL parsing fails; fetch will surface invalid URL
  }

  if (/\/api\/chat$/i.test(base)) {
    return {
      endpointUrl: base,
      origin,
      protocol: 'ollama_native_chat',
    };
  }

  const endpointUrl = /\/chat\/completions$/i.test(base)
    ? base
    : /\/v1$/i.test(base)
      ? `${base}/chat/completions`
      : `${base}/v1/chat/completions`;

  return {
    endpointUrl,
    origin,
    protocol: 'openai_chat_completions',
  };
}

export interface ResolvedTimeouts {
  firstResponseTimeoutMs: number;
  idleGenerationTimeoutMs: number;
  maxTotalTimeoutMs: number;
  statusProbeDelayMs: number;
  statusProbeTimeoutMs: number;
}

export const DEFAULT_LOCAL_TIMEOUTS: ResolvedTimeouts = {
  firstResponseTimeoutMs: 120_000,
  idleGenerationTimeoutMs: 45_000,
  maxTotalTimeoutMs: 300_000,
  statusProbeDelayMs: 4_000,
  statusProbeTimeoutMs: 2_500,
};

export const DEFAULT_REMOTE_TIMEOUTS: ResolvedTimeouts = {
  firstResponseTimeoutMs: 45_000,
  idleGenerationTimeoutMs: 30_000,
  maxTotalTimeoutMs: 120_000,
  statusProbeDelayMs: 0,
  statusProbeTimeoutMs: 0,
};

function clampPositive(value: number | undefined, fallback: number, max?: number): number {
  const candidate =
    typeof value === 'number' && Number.isFinite(value) && value > 0
      ? Math.round(value)
      : fallback;
  return typeof max === 'number' && max > 0 ? Math.min(candidate, max) : candidate;
}

/**
 * Resolves phase-aware timeouts.
 * When a legacy explicit `timeoutMs` is passed without `timeoutConfig`,
 * all phase limits are capped to `timeoutMs` for predictable test/caller behavior.
 */
export function resolveModelTimeouts(params: {
  isLocalModel: boolean;
  timeoutConfig?: AiTimeoutConfig;
  legacyTimeoutMs?: number;
}): ResolvedTimeouts {
  const base = params.isLocalModel ? DEFAULT_LOCAL_TIMEOUTS : DEFAULT_REMOTE_TIMEOUTS;
  const cfg = params.timeoutConfig;
  const legacyCap =
    !cfg && typeof params.legacyTimeoutMs === 'number' && params.legacyTimeoutMs > 0
      ? Math.round(params.legacyTimeoutMs)
      : undefined;

  const maxTotalTimeoutMs = clampPositive(
    cfg?.maxTotalTimeoutMs ?? legacyCap,
    base.maxTotalTimeoutMs
  );
  const firstResponseTimeoutMs = clampPositive(
    cfg?.firstResponseTimeoutMs ?? legacyCap,
    base.firstResponseTimeoutMs,
    maxTotalTimeoutMs
  );
  const idleGenerationTimeoutMs = clampPositive(
    cfg?.idleGenerationTimeoutMs ?? legacyCap,
    base.idleGenerationTimeoutMs,
    maxTotalTimeoutMs
  );
  const statusProbeDelayMs =
    params.isLocalModel && (!legacyCap || legacyCap > base.statusProbeDelayMs)
      ? Math.max(0, cfg?.statusProbeDelayMs ?? base.statusProbeDelayMs)
      : 0;
  const statusProbeTimeoutMs =
    statusProbeDelayMs > 0
      ? clampPositive(cfg?.statusProbeTimeoutMs, base.statusProbeTimeoutMs, firstResponseTimeoutMs)
      : 0;

  return {
    firstResponseTimeoutMs,
    idleGenerationTimeoutMs,
    maxTotalTimeoutMs,
    statusProbeDelayMs,
    statusProbeTimeoutMs,
  };
}

export interface OllamaStatusProbeResult {
  reachable: boolean;
  isOllama: boolean;
  modelInstalled?: boolean;
  modelLoaded?: boolean;
  loadedModels?: string[];
}

function modelNamesMatch(listed: string, requested: string): boolean {
  const a = listed.trim().toLowerCase();
  const b = requested.trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  if (!b.includes(':') && a === `${b}:latest`) return true;
  if (!a.includes(':') && `${a}:latest` === b) return true;
  return false;
}

async function fetchProbeJson(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response | null> {
  if (timeoutMs <= 0 || externalSignal?.aborted) return null;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort, { once: true });
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { method: 'GET', signal: controller.signal });
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Lightweight, read-only Ollama status probe (`/api/ps` and `/api/tags`).
 * Safe against non-Ollama servers (e.g., LM Studio): silently returns `isOllama: false`.
 */
export async function probeOllamaStatus(params: {
  origin: string;
  model: string;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<OllamaStatusProbeResult> {
  const { origin, model, timeoutMs, signal } = params;
  if (!origin || !origin.startsWith('http')) {
    return { reachable: false, isOllama: false };
  }

  const [psRes, tagsRes] = await Promise.all([
    fetchProbeJson(`${origin}/api/ps`, timeoutMs, signal),
    fetchProbeJson(`${origin}/api/tags`, timeoutMs, signal),
  ]);

  if (!psRes && !tagsRes) {
    return { reachable: false, isOllama: false };
  }

  let isOllama = false;
  let modelLoaded: boolean | undefined;
  let loadedModels: string[] | undefined;
  let modelInstalled: boolean | undefined;

  if (psRes?.ok) {
    try {
      const json = (await psRes.json()) as { models?: Array<{ name?: string; model?: string }> };
      if (Array.isArray(json?.models)) {
        isOllama = true;
        loadedModels = json.models
          .map((m) => (m?.name ?? m?.model ?? '').trim())
          .filter(Boolean);
        modelLoaded = loadedModels.some((m) => modelNamesMatch(m, model));
      }
    } catch {
      // ignore non-JSON /api/ps
    }
  }

  if (tagsRes?.ok) {
    try {
      const json = (await tagsRes.json()) as { models?: Array<{ name?: string; model?: string }> };
      if (Array.isArray(json?.models)) {
        isOllama = true;
        const installed = json.models
          .map((m) => (m?.name ?? m?.model ?? '').trim())
          .filter(Boolean);
        modelInstalled = installed.some((m) => modelNamesMatch(m, model));
      }
    } catch {
      // ignore non-JSON /api/tags
    }
  }

  return {
    reachable: true,
    isOllama,
    modelInstalled,
    modelLoaded,
    loadedModels,
  };
}

/**
 * Removes completed `<think>...</think>` blocks when visible answer text exists
 * outside them. Preserves raw text if no outside text exists so nothing is silently lost.
 */
export function finalizeModelReplyText(params: {
  visibleText: string;
  reasoningText: string;
}): {
  content: string;
  hadThinkingOnly: boolean;
} {
  const rawVisible = params.visibleText ?? '';
  const cleaned = rawVisible.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (cleaned) {
    return { content: cleaned, hadThinkingOnly: false };
  }
  const hasOpenThink = /<think>/i.test(rawVisible) && !/<\/think>/i.test(rawVisible);
  const hasAnyReasoning = Boolean(params.reasoningText.trim()) || hasOpenThink || /<think>/i.test(rawVisible);
  if (hasAnyReasoning) {
    return { content: '', hadThinkingOnly: true };
  }
  return { content: rawVisible.trim(), hadThinkingOnly: false };
}

function classifyHttpError(
  status: number,
  detail: string
): AiModelErrorCategory {
  const lower = detail.toLowerCase();
  if (
    status === 404 ||
    /model .*not found|no such model|pull .*model|unknown model/.test(lower)
  ) {
    return 'model_unavailable';
  }
  if (
    /out of memory|\boom\b|insufficient.*memory|cuda.*memory|cannot allocate|not enough memory|resource exhausted|memory layout/.test(
      lower
    )
  ) {
    return 'insufficient_resources';
  }
  if (status === 429 || (status === 503 && /queue|busy|overload|too many/.test(lower))) {
    return 'request_queued_timeout';
  }
  return 'http_error';
}

function extractInlineErrorMessage(payload: Record<string, unknown>): string | null {
  const err = payload.error;
  if (typeof err === 'string' && err.trim()) return err.trim();
  if (err && typeof err === 'object') {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  }
  return null;
}

export interface ChatCompletionExecutionResult {
  ok: true;
  content: string;
  streamMode: 'stream' | 'non_stream';
  requestId: string;
  elapsedMs: number;
  firstByteMs?: number;
  firstTokenMs?: number;
  chunkCount: number;
  finishReason?: string;
}

export interface ChatCompletionExecutionError {
  ok: false;
  requestId: string;
  errorCategory: AiModelErrorCategory;
  rawDetail: string;
  httpStatus?: number;
  elapsedMs: number;
  firstByteMs?: number;
  firstTokenMs?: number;
  chunkCount: number;
  timedOutAfterMs?: number;
}

export interface ExecuteChatCompletionParams {
  endpointUrl: string;
  apiKeySecret?: string;
  model: string;
  messages: Array<{ role: string; content: string }>;
  isLocalModel: boolean;
  timeoutConfig?: AiTimeoutConfig;
  legacyTimeoutMs?: number;
  signal?: AbortSignal;
  onProgress?: (progress: BuddyRequestProgress) => void;
}

function extractDeltaFromChunkObject(
  obj: Record<string, unknown>,
  protocol: ChatEndpointProtocol
): {
  contentDelta: string;
  reasoningDelta: string;
  finishReason?: string;
  done?: boolean;
  inlineError?: string | null;
} {
  const inlineError = extractInlineErrorMessage(obj);
  if (inlineError) {
    return { contentDelta: '', reasoningDelta: '', inlineError };
  }

  if (protocol === 'ollama_native_chat' || (obj.message && typeof obj.message === 'object')) {
    const msg = (obj.message ?? {}) as Record<string, unknown>;
    const contentDelta = typeof msg.content === 'string' ? msg.content : '';
    const reasoningDelta =
      typeof msg.thinking === 'string'
        ? msg.thinking
        : typeof msg.reasoning === 'string'
          ? msg.reasoning
          : '';
    return {
      contentDelta,
      reasoningDelta,
      finishReason: typeof obj.done_reason === 'string' ? obj.done_reason : undefined,
      done: obj.done === true,
    };
  }

  const choices = Array.isArray(obj.choices) ? obj.choices : [];
  const first = (choices[0] ?? {}) as Record<string, unknown>;
  const delta = (first.delta ?? first.message ?? {}) as Record<string, unknown>;
  const contentDelta = typeof delta.content === 'string' ? delta.content : '';
  const reasoningDelta =
    typeof delta.reasoning_content === 'string'
      ? delta.reasoning_content
      : typeof delta.reasoning === 'string'
        ? delta.reasoning
        : typeof delta.thinking === 'string'
          ? delta.thinking
          : '';
  const finishReason =
    typeof first.finish_reason === 'string' ? first.finish_reason : undefined;
  return {
    contentDelta,
    reasoningDelta,
    finishReason,
    done: Boolean(finishReason),
  };
}

/**
 * Executes a single isolated chat completion request against an Ollama or
 * OpenAI-compatible endpoint with streaming progress tracking, non-streaming
 * JSON fallback, read-only Ollama status probing, phase-aware timeouts,
 * safe cancellation, and privacy-safe diagnostic logging.
 *
 * Each invocation owns its own AbortController, timers, and accumulators —
 * zero shared mutable request state exists between requests or browser clients.
 */
export async function executeChatCompletionRequest(
  params: ExecuteChatCompletionParams
): Promise<ChatCompletionExecutionResult | ChatCompletionExecutionError> {
  assertAiModeAllowed();

  const requestId = createRequestId();
  const startedAt = Date.now();
  const resolved = resolveChatProtocolAndEndpoint(params.endpointUrl);
  const timeouts = resolveModelTimeouts({
    isLocalModel: params.isLocalModel,
    timeoutConfig: params.timeoutConfig,
    legacyTimeoutMs: params.legacyTimeoutMs,
  });

  const controller = new AbortController();
  let stage: AiRequestLifecycleStage = 'connecting';
  let streamMode: 'stream' | 'non_stream' | 'unknown' = 'unknown';
  let firstByteMs: number | undefined;
  let firstTokenMs: number | undefined;
  let chunkCount = 0;
  let httpStatus: number | undefined;
  let visibleText = '';
  let reasoningText = '';
  let finishReason: string | undefined;

  let timeoutReason:
    | null
    | 'first_response'
    | 'idle_generation'
    | 'max_total' = null;
  let modelUnavailableFromProbe = false;
  let lastProbeStage: 'model_loading' | 'request_queued' | null = null;
  let streamClosedNormally = false;
  let headersTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
  let idleTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
  let maxTotalTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
  let probeTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

  const elapsed = () => Date.now() - startedAt;

  const emitProgress = (nextStage: AiRequestLifecycleStage, includePartial = false) => {
    const changed = nextStage !== stage;
    stage = nextStage;
    if (changed) {
      recordAiDiagnostic({
        requestId,
        timestamp: Date.now(),
        endpointOrigin: resolved.origin,
        model: params.model,
        protocol: resolved.protocol,
        stage: nextStage,
        streamMode,
        elapsedMs: elapsed(),
        firstByteMs,
        firstTokenMs,
        chunkCount,
        httpStatus,
      });
    }
    params.onProgress?.({
      requestId,
      stage: nextStage,
      modelLabel: params.model,
      startedAt,
      elapsedMs: elapsed(),
      firstByteMs,
      firstTokenMs,
      chunkCount,
      partialText: includePartial
        ? visibleText.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*$/i, '').trim()
        : undefined,
    });
  };

  const failAndLog = (
    errorCategory: AiModelErrorCategory,
    rawDetail: string,
    timedOutAfterMs?: number
  ): ChatCompletionExecutionError => {
    stage = errorCategory === 'request_cancelled' ? 'cancelled' : 'failed';
    const ms = elapsed();
    recordAiDiagnostic({
      requestId,
      timestamp: Date.now(),
      endpointOrigin: resolved.origin,
      model: params.model,
      protocol: resolved.protocol,
      stage,
      streamMode,
      elapsedMs: ms,
      firstByteMs,
      firstTokenMs,
      chunkCount,
      httpStatus,
      errorCategory,
    });
    return {
      ok: false,
      requestId,
      errorCategory,
      rawDetail,
      httpStatus,
      elapsedMs: ms,
      firstByteMs,
      firstTokenMs,
      chunkCount,
      timedOutAfterMs,
    };
  };

  const clearPhaseTimers = () => {
    if (headersTimer !== undefined) {
      globalThis.clearTimeout(headersTimer);
      headersTimer = undefined;
    }
    if (idleTimer !== undefined) {
      globalThis.clearTimeout(idleTimer);
      idleTimer = undefined;
    }
    if (maxTotalTimer !== undefined) {
      globalThis.clearTimeout(maxTotalTimer);
      maxTotalTimer = undefined;
    }
    if (probeTimer !== undefined) {
      globalThis.clearTimeout(probeTimer);
      probeTimer = undefined;
    }
  };

  const resetIdleTimer = () => {
    if (idleTimer !== undefined) {
      globalThis.clearTimeout(idleTimer);
    }
    idleTimer = globalThis.setTimeout(() => {
      timeoutReason = 'idle_generation';
      controller.abort();
    }, timeouts.idleGenerationTimeoutMs);
  };

  const onExternalAbort = () => {
    controller.abort();
  };
  if (params.signal) {
    if (params.signal.aborted) {
      return failAndLog('request_cancelled', 'Cancelled before request started');
    }
    params.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  recordAiDiagnostic({
    requestId,
    timestamp: startedAt,
    endpointOrigin: resolved.origin,
    model: params.model,
    protocol: resolved.protocol,
    stage: 'connecting',
    streamMode,
    elapsedMs: 0,
    chunkCount: 0,
  });
  params.onProgress?.({
    requestId,
    stage: 'connecting',
    modelLabel: params.model,
    startedAt,
    elapsedMs: 0,
    chunkCount: 0,
  });

  // Start bounded phase timers
  headersTimer = globalThis.setTimeout(() => {
    timeoutReason = 'first_response';
    controller.abort();
  }, timeouts.firstResponseTimeoutMs);

  maxTotalTimer = globalThis.setTimeout(() => {
    timeoutReason = 'max_total';
    controller.abort();
  }, timeouts.maxTotalTimeoutMs);

  // Schedule non-blocking read-only Ollama status probe if headers are slow
  if (params.isLocalModel && timeouts.statusProbeDelayMs > 0) {
    probeTimer = globalThis.setTimeout(() => {
      void (async () => {
        if (controller.signal.aborted || firstByteMs !== undefined) return;
        const probe = await probeOllamaStatus({
          origin: resolved.origin,
          model: params.model,
          timeoutMs: timeouts.statusProbeTimeoutMs,
          signal: controller.signal,
        });
        if (controller.signal.aborted || firstByteMs !== undefined) return;
        if (!probe.isOllama) return;
        if (probe.modelInstalled === false) {
          modelUnavailableFromProbe = true;
          controller.abort();
          return;
        }
        if (probe.modelLoaded === false) {
          lastProbeStage = 'model_loading';
          emitProgress('model_loading');
        } else if (probe.modelLoaded === true) {
          lastProbeStage = 'request_queued';
          emitProgress('request_queued');
        }
      })();
    }, timeouts.statusProbeDelayMs);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.apiKeySecret) {
    headers.Authorization = `Bearer ${params.apiKeySecret}`;
  }

  const bodyPayload: Record<string, unknown> = {
    model: params.model,
    messages: params.messages,
    stream: true,
  };

  try {
    assertAiModeAllowed();
    const res = await fetch(resolved.endpointUrl, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify(bodyPayload),
    });

    // Headers received: stop header/probe timers and arm idle generation timer
    httpStatus = res.status;
    firstByteMs = elapsed();
    if (headersTimer !== undefined) {
      globalThis.clearTimeout(headersTimer);
      headersTimer = undefined;
    }
    if (probeTimer !== undefined) {
      globalThis.clearTimeout(probeTimer);
      probeTimer = undefined;
    }

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errText = await res.text();
        if (errText) {
          try {
            const parsedErr = JSON.parse(errText) as Record<string, unknown>;
            const msg = extractInlineErrorMessage(parsedErr);
            if (msg) detail = `HTTP ${res.status}: ${msg.slice(0, 220)}`;
          } catch {
            if (errText.length < 220) detail = `HTTP ${res.status}: ${errText}`;
          }
        }
      } catch {
        // Keep HTTP status detail
      }
      return failAndLog(classifyHttpError(res.status, detail), detail);
    }

    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const looksLikeStream =
      contentType.includes('text/event-stream') ||
      contentType.includes('application/x-ndjson') ||
      contentType.includes('application/ndjson') ||
      (resolved.protocol === 'ollama_native_chat' &&
        !contentType.includes('application/json') &&
        Boolean(res.body));

    const hasReadableStream = Boolean(res.body && typeof res.body.getReader === 'function');

    // Non-streaming JSON response (either server ignored stream:true or non-streaming caller/proxy)
    if (!hasReadableStream || (contentType.includes('application/json') && !looksLikeStream)) {
      streamMode = 'non_stream';
      resetIdleTimer();
      let rawText = '';
      try {
        rawText = await res.text();
      } catch (readErr) {
        if (params.signal?.aborted) {
          return failAndLog('request_cancelled', 'Cancelled while reading response');
        }
        if (timeoutReason) {
          throw readErr;
        }
        return failAndLog('invalid_response', 'Failed to read response body');
      }

      if (!rawText.trim()) {
        return failAndLog('empty_response', 'Empty response body');
      }

      // Handle servers that send SSE/NDJSON text even with application/json header
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        if (rawText.includes('data:') || rawText.includes('\n{')) {
          const lines = rawText.split(/\r?\n/);
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith(':')) continue;
            const jsonStr = trimmed.startsWith('data:')
              ? trimmed.slice(5).trim()
              : trimmed;
            if (!jsonStr || jsonStr === '[DONE]') continue;
            try {
              const obj = JSON.parse(jsonStr) as Record<string, unknown>;
              const delta = extractDeltaFromChunkObject(obj, resolved.protocol);
              if (delta.inlineError) {
                return failAndLog(
                  classifyHttpError(500, delta.inlineError),
                  delta.inlineError
                );
              }
              if (delta.contentDelta) {
                visibleText += delta.contentDelta;
                chunkCount += 1;
              }
              if (delta.reasoningDelta) {
                reasoningText += delta.reasoningDelta;
                chunkCount += 1;
              }
              if (delta.finishReason) finishReason = delta.finishReason;
            } catch {
              // ignore malformed trailing fragments
            }
          }
        } else {
          return failAndLog('invalid_response', 'Response is not valid JSON');
        }
      }

      if (parsed) {
        const delta = extractDeltaFromChunkObject(parsed, resolved.protocol);
        if (delta.inlineError) {
          return failAndLog(
            classifyHttpError(500, delta.inlineError),
            delta.inlineError
          );
        }
        visibleText = delta.contentDelta;
        reasoningText = delta.reasoningDelta;
        finishReason = delta.finishReason;
        if (visibleText || reasoningText) {
          firstTokenMs = elapsed();
          chunkCount = 1;
        }
      }
    } else {
      // Streaming SSE / NDJSON path
      streamMode = 'stream';
      resetIdleTimer();
      emitProgress('generating');
      reader = res.body!.getReader();
      const decoder = new TextDecoder('utf-8');
      let lineBuffer = '';
      let streamDone = false;

      const processLine = (rawLine: string): ChatCompletionExecutionError | null => {
        const trimmed = rawLine.trim();
        if (!trimmed || trimmed.startsWith(':')) return null;

        let jsonStr = trimmed;
        if (trimmed.startsWith('data:')) {
          jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) return null;
          if (jsonStr === '[DONE]') {
            streamDone = true;
            return null;
          }
        }

        let obj: Record<string, unknown>;
        try {
          obj = JSON.parse(jsonStr) as Record<string, unknown>;
        } catch {
          return null;
        }

        const delta = extractDeltaFromChunkObject(obj, resolved.protocol);
        if (delta.inlineError) {
          return failAndLog(
            classifyHttpError(500, delta.inlineError),
            delta.inlineError
          );
        }
        if (delta.finishReason) finishReason = delta.finishReason;
        if (delta.done) streamDone = true;

        if (delta.reasoningDelta) {
          reasoningText += delta.reasoningDelta;
          chunkCount += 1;
          if (firstTokenMs === undefined) firstTokenMs = elapsed();
          if (!visibleText.trim()) {
            emitProgress('thinking');
          }
        }

        if (delta.contentDelta) {
          visibleText += delta.contentDelta;
          chunkCount += 1;
          if (firstTokenMs === undefined) firstTokenMs = elapsed();
          const insideThinkTag =
            /<think>/i.test(visibleText) && !/<\/think>/i.test(visibleText);
          emitProgress(insideThinkTag ? 'thinking' : 'generating', !insideThinkTag);
        }

        return null;
      };

      while (!streamDone) {
        const { value, done } = await reader.read();
        if (done) {
          streamClosedNormally = true;
          break;
        }
        // Every received chunk proves the model/server is alive -> reset idle stall timer!
        resetIdleTimer();
        lineBuffer += decoder.decode(value, { stream: true });
        const lines = lineBuffer.split(/\r?\n/);
        lineBuffer = lines.pop() ?? '';
        for (const line of lines) {
          const inlineErr = processLine(line);
          if (inlineErr) return inlineErr;
          if (streamDone) {
            streamClosedNormally = true;
            break;
          }
        }
      }

      // Flush remaining UTF-8 bytes and trailing line
      lineBuffer += decoder.decode();
      if (lineBuffer.trim()) {
        const inlineErr = processLine(lineBuffer);
        if (inlineErr) return inlineErr;
      }
    }

    const finalized = finalizeModelReplyText({ visibleText, reasoningText });
    if (!finalized.content) {
      return failAndLog(
        finalized.hadThinkingOnly ? 'invalid_response' : 'empty_response',
        finalized.hadThinkingOnly
          ? 'Model finished reasoning without emitting a final answer'
          : 'Model returned an empty response'
      );
    }

    const totalMs = elapsed();
    recordAiDiagnostic({
      requestId,
      timestamp: Date.now(),
      endpointOrigin: resolved.origin,
      model: params.model,
      protocol: resolved.protocol,
      stage: 'completed',
      streamMode,
      elapsedMs: totalMs,
      firstByteMs,
      firstTokenMs,
      chunkCount,
      httpStatus,
    });

    return {
      ok: true,
      content: finalized.content,
      streamMode: streamMode === 'stream' ? 'stream' : 'non_stream',
      requestId,
      elapsedMs: totalMs,
      firstByteMs,
      firstTokenMs,
      chunkCount,
      finishReason,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AiModeBlockedError') {
      throw err;
    }

    if (params.signal?.aborted) {
      return failAndLog('request_cancelled', 'Request cancelled by user');
    }

    if (modelUnavailableFromProbe) {
      return failAndLog(
        'model_unavailable',
        `Model "${params.model}" is not installed on the connected Ollama server`
      );
    }

    if (timeoutReason) {
      if (timeoutReason === 'first_response') {
        const category: AiModelErrorCategory =
          lastProbeStage === 'model_loading'
            ? 'model_loading_timeout'
            : lastProbeStage === 'request_queued'
              ? 'request_queued_timeout'
              : 'generation_timeout';
        return failAndLog(
          category,
          `Timed out waiting for initial response after ${Math.round(timeouts.firstResponseTimeoutMs / 1000)}s`,
          timeouts.firstResponseTimeoutMs
        );
      }
      if (timeoutReason === 'idle_generation') {
        return failAndLog(
          chunkCount === 0 ? 'generation_stalled' : 'generation_timeout',
          chunkCount === 0
            ? `No output received for ${Math.round(timeouts.idleGenerationTimeoutMs / 1000)}s after connection opened`
            : `Generation stopped responding for ${Math.round(timeouts.idleGenerationTimeoutMs / 1000)}s`,
          timeouts.idleGenerationTimeoutMs
        );
      }
      return failAndLog(
        'generation_timeout',
        `Exceeded maximum total timeout of ${Math.round(timeouts.maxTotalTimeoutMs / 1000)}s`,
        timeouts.maxTotalTimeoutMs
      );
    }

    const rawMsg = err instanceof Error ? err.message : 'Network error';
    return failAndLog(
      params.isLocalModel ? 'ollama_unreachable' : 'network_error',
      rawMsg
    );
  } finally {
    clearPhaseTimers();
    if (reader && !streamClosedNormally) {
      try {
        await reader.cancel();
      } catch {
        // reader may already be closed
      }
    }
    if (params.signal) {
      params.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
