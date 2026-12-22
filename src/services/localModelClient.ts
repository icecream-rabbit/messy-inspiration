import {
  AiModelErrorCategory,
  AiRequestLifecycleStage,
  AiTimeoutConfig,
  BuddyRequestProgress,
} from '../types/models';
import { assertAiModeAllowed } from './workspaceMode';
import { probeSingleOllamaModelShow } from './aiConnectionManager';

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
  errorName?: string;
  isColdStart?: boolean;
  modelLoadedBefore?: boolean;
  modelLoadedAfter?: boolean;
  loadedModelsCount?: number;
  otherLoadedCount?: number;
  lastProbeStage?: 'model_loading' | 'awaiting_first_response' | null;
  hadReasoningOnly?: boolean;
  note?: string;
}

const MAX_DIAGNOSTIC_ENTRIES = 60;
const diagnosticBuffer: AiDiagnosticLogEntry[] = [];

/**
 * Formats a concise, strictly privacy-safe metadata summary for troubleshooting
 * (never includes prompts, user text, replies, annotations, or API keys).
 */
export function formatDiagnosticSummary(entry: {
  requestId: string;
  stage: AiRequestLifecycleStage;
  errorCategory?: AiModelErrorCategory;
  elapsedMs: number;
  firstByteMs?: number;
  firstTokenMs?: number;
  chunkCount: number;
  httpStatus?: number;
  isColdStart?: boolean;
  modelLoadedAfter?: boolean;
  loadedModelsCount?: number;
  otherLoadedCount?: number;
  hadReasoningOnly?: boolean;
  errorName?: string;
}): string {
  const parts: string[] = [
    `req=${entry.requestId}`,
    `stage=${entry.stage}`,
  ];
  if (entry.errorCategory) parts.push(`category=${entry.errorCategory}`);
  if (entry.errorName) parts.push(`err=${entry.errorName}`);
  if (typeof entry.httpStatus === 'number') parts.push(`http=${entry.httpStatus}`);
  parts.push(`firstByte=${entry.firstByteMs !== undefined ? `${entry.firstByteMs}ms` : '-'}`);
  parts.push(`firstToken=${entry.firstTokenMs !== undefined ? `${entry.firstTokenMs}ms` : '-'}`);
  parts.push(`chunks=${entry.chunkCount}`);
  parts.push(`elapsed=${entry.elapsedMs}ms`);
  if (entry.isColdStart !== undefined) parts.push(`coldStart=${entry.isColdStart ? 'yes' : 'no'}`);
  if (entry.loadedModelsCount !== undefined) {
    parts.push(`loadedModels=${entry.loadedModelsCount}`);
  }
  if (entry.otherLoadedCount !== undefined) {
    parts.push(`otherLoaded=${entry.otherLoadedCount}`);
  }
  if (entry.modelLoadedAfter !== undefined) {
    parts.push(`loadedAfter=${entry.modelLoadedAfter ? 'yes' : 'no'}`);
  }
  if (entry.hadReasoningOnly) parts.push('reasoningOnly=yes');
  return parts.join(' · ');
}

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
    const meta = {
      endpointOrigin: entry.endpointOrigin,
      protocol: entry.protocol,
      streamMode: entry.streamMode,
      firstByteMs: entry.firstByteMs,
      firstTokenMs: entry.firstTokenMs,
      chunkCount: entry.chunkCount,
      httpStatus: entry.httpStatus,
      errorCategory: entry.errorCategory,
      errorName: entry.errorName,
      isColdStart: entry.isColdStart,
      modelLoadedBefore: entry.modelLoadedBefore,
      modelLoadedAfter: entry.modelLoadedAfter,
      loadedModelsCount: entry.loadedModelsCount,
      otherLoadedCount: entry.otherLoadedCount,
      hadReasoningOnly: entry.hadReasoningOnly,
    };
    if (entry.stage === 'failed') {
      console.warn(label, meta);
    } else if (
      entry.stage === 'completed' ||
      entry.stage === 'cancelled' ||
      entry.stage === 'model_loading' ||
      entry.stage === 'awaiting_first_response' ||
      entry.stage === 'request_queued'
    ) {
      if (typeof console.info === 'function') {
        console.info(label, meta);
      }
    } else if (typeof console.debug === 'function') {
      console.debug(label, meta);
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
    (status === 400 || status === 422 || status === 501) &&
    /does not support chat|does not support (?:completion|generate|text generation)|not a chat model|embedding.*model|only supports embedding|cannot generate/.test(
      lower
    )
  ) {
    return 'model_unsupported';
  }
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

function classifyCaughtRuntimeError(
  err: unknown,
  context: { isLocalModel: boolean; hadHeaders: boolean }
): { category: AiModelErrorCategory; errorName?: string; message: string } {
  if (!(err instanceof Error)) {
    return {
      category: context.hadHeaders
        ? 'network_error'
        : context.isLocalModel
          ? 'ollama_unreachable'
          : 'network_error',
      message: 'Network error',
    };
  }
  const errorName = err.name || 'Error';
  const msg = err.message || errorName;
  const lower = msg.toLowerCase();

  const isJsRuntimeError =
    errorName === 'ReferenceError' ||
    errorName === 'RangeError' ||
    errorName === 'SyntaxError' ||
    errorName === 'EvalError' ||
    errorName === 'URIError' ||
    (errorName === 'TypeError' &&
      !/failed to fetch|load failed|network\s*error|network request failed|fetch|aborted|body stream/i.test(
        lower
      ));

  if (isJsRuntimeError) {
    return {
      category: 'runtime_error',
      errorName,
      message: `${errorName}: ${msg.slice(0, 200)}`,
    };
  }

  // If HTTP headers already arrived, the server WAS reachable — stream dropped/reset mid-flight
  if (context.hadHeaders) {
    return {
      category: 'network_error',
      errorName,
      message: `Stream interrupted after connection opened: ${msg.slice(0, 180)}`,
    };
  }

  return {
    category: context.isLocalModel ? 'ollama_unreachable' : 'network_error',
    errorName,
    message: msg,
  };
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
  diagnosticSummary: string;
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
  isColdStart?: boolean;
  modelLoadedAfter?: boolean;
  loadedModelsCount?: number;
  otherLoadedCount?: number;
  hadReasoningOnly?: boolean;
  diagnosticSummary: string;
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
  let modelUnsupportedFromProbe = false;
  let lastProbeStage: 'model_loading' | 'awaiting_first_response' | null = null;
  let isColdStart: boolean | undefined;
  let modelLoadedBefore: boolean | undefined;
  let modelLoadedAfter: boolean | undefined;
  let loadedModelsCount: number | undefined;
  let otherLoadedCount: number | undefined;
  let streamClosedNormally = false;
  let showCapabilityChecked = false;
  let probePollCount = 0;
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
        isColdStart,
        modelLoadedBefore,
        loadedModelsCount,
        otherLoadedCount,
        lastProbeStage,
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
      isColdStart,
      loadedModelsCount,
      otherLoadedCount,
      modelLoaded:
        lastProbeStage === 'awaiting_first_response'
          ? true
          : lastProbeStage === 'model_loading'
            ? false
            : modelLoadedBefore,
      partialText: includePartial
        ? visibleText.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*$/i, '').trim()
        : undefined,
    });
  };

  const failAndLog = (
    errorCategory: AiModelErrorCategory,
    rawDetail: string,
    timedOutAfterMs?: number,
    extra?: { hadReasoningOnly?: boolean; errorName?: string }
  ): ChatCompletionExecutionError => {
    const failedStage: AiRequestLifecycleStage =
      errorCategory === 'request_cancelled' ? 'cancelled' : 'failed';
    stage = failedStage;
    const ms = elapsed();
    const diagnosticSummary = formatDiagnosticSummary({
      requestId,
      stage: failedStage,
      errorCategory,
      elapsedMs: ms,
      firstByteMs,
      firstTokenMs,
      chunkCount,
      httpStatus,
      isColdStart,
      modelLoadedAfter,
      loadedModelsCount,
      otherLoadedCount,
      hadReasoningOnly: extra?.hadReasoningOnly,
      errorName: extra?.errorName,
    });
    recordAiDiagnostic({
      requestId,
      timestamp: Date.now(),
      endpointOrigin: resolved.origin,
      model: params.model,
      protocol: resolved.protocol,
      stage: failedStage,
      streamMode,
      elapsedMs: ms,
      firstByteMs,
      firstTokenMs,
      chunkCount,
      httpStatus,
      errorCategory,
      errorName: extra?.errorName,
      isColdStart,
      modelLoadedBefore,
      modelLoadedAfter,
      loadedModelsCount,
      otherLoadedCount,
      lastProbeStage,
      hadReasoningOnly: extra?.hadReasoningOnly,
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
      isColdStart,
      modelLoadedAfter,
      loadedModelsCount,
      otherLoadedCount,
      hadReasoningOnly: extra?.hadReasoningOnly,
      diagnosticSummary,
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

  // Schedule non-blocking read-only Ollama status probe (and bounded follow-up polls) if headers are slow
  const runHeaderProbe = () => {
    if (controller.signal.aborted || firstByteMs !== undefined) return;
    if (probePollCount >= 12) return;
    probePollCount += 1;

    void (async () => {
      if (controller.signal.aborted || firstByteMs !== undefined) return;
      const probe = await probeOllamaStatus({
        origin: resolved.origin,
        model: params.model,
        timeoutMs: timeouts.statusProbeTimeoutMs,
        signal: controller.signal,
      });
      if (controller.signal.aborted || firstByteMs !== undefined) return;
      if (probe.isOllama) {
        if (probe.modelInstalled === false) {
          modelUnavailableFromProbe = true;
          controller.abort();
          return;
        }
        // Record whether the model was already loaded during the first successful probe
        if (modelLoadedBefore === undefined && probe.modelLoaded !== undefined) {
          modelLoadedBefore = probe.modelLoaded;
          isColdStart = probe.modelLoaded === false;
        }
        // Track loaded model counts honestly (Ollama /api/ps shows memory residency, NOT queue depth)
        if (probe.modelLoaded !== undefined && Array.isArray(probe.loadedModels)) {
          loadedModelsCount = probe.loadedModels.length;
          otherLoadedCount = probe.loadedModels.filter(
            (m) => !modelNamesMatch(m, params.model)
          ).length;
        }
        // Emit honest /api/ps status immediately without waiting for optional /api/show
        if (probe.modelLoaded === false) {
          lastProbeStage = 'model_loading';
          emitProgress('model_loading');
        } else if (probe.modelLoaded === true) {
          // /api/ps proves the model is resident in memory, NOT that the request is confirmed queued.
          lastProbeStage = 'awaiting_first_response';
          emitProgress('awaiting_first_response');
        }
        // One-shot capability check via /api/show if the request is still waiting
        if (!showCapabilityChecked) {
          showCapabilityChecked = true;
          const showInfo = await probeSingleOllamaModelShow({
            origin: resolved.origin,
            model: params.model,
            headers: params.apiKeySecret
              ? { Authorization: `Bearer ${params.apiKeySecret}` }
              : undefined,
            timeoutMs: Math.min(timeouts.statusProbeTimeoutMs || 1500, 1500),
          });
          if (controller.signal.aborted || firstByteMs !== undefined) return;
          if (showInfo?.capability === 'embedding_only') {
            modelUnsupportedFromProbe = true;
            controller.abort();
            return;
          }
        }
        // Re-poll gently while still waiting on headers so model_loading -> awaiting_first_response updates live
        if (!controller.signal.aborted && firstByteMs === undefined && probePollCount < 12) {
          const nextDelay = Math.min(
            Math.max(timeouts.statusProbeDelayMs * 2, 10_000),
            15_000
          );
          probeTimer = globalThis.setTimeout(runHeaderProbe, nextDelay);
        }
      }
    })();
  };

  if (params.isLocalModel && timeouts.statusProbeDelayMs > 0) {
    probeTimer = globalThis.setTimeout(runHeaderProbe, timeouts.statusProbeDelayMs);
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
    const diagnosticSummary = formatDiagnosticSummary({
      requestId,
      stage: 'completed',
      elapsedMs: totalMs,
      firstByteMs,
      firstTokenMs,
      chunkCount,
      httpStatus,
      isColdStart,
      loadedModelsCount,
      otherLoadedCount,
    });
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
      isColdStart,
      modelLoadedBefore,
      loadedModelsCount,
      otherLoadedCount,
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
      diagnosticSummary,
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

    if (modelUnsupportedFromProbe) {
      return failAndLog(
        'model_unsupported',
        `Model "${params.model}" is an embedding-only model and does not support chat generation`
      );
    }

    // Read-only post-failure /api/ps probe on local timeouts/stream drops to record whether
    // Ollama had the model loaded after the failure (no retry of generation request).
    if (
      params.isLocalModel &&
      timeouts.statusProbeDelayMs > 0 &&
      (timeoutReason !== null || firstByteMs !== undefined)
    ) {
      const postProbe = await probeOllamaStatus({
        origin: resolved.origin,
        model: params.model,
        timeoutMs: Math.min(timeouts.statusProbeTimeoutMs || 1500, 1500),
      });
      if (postProbe.isOllama && postProbe.modelLoaded !== undefined) {
        modelLoadedAfter = postProbe.modelLoaded;
        if (Array.isArray(postProbe.loadedModels)) {
          loadedModelsCount = postProbe.loadedModels.length;
          otherLoadedCount = postProbe.loadedModels.filter(
            (m) => !modelNamesMatch(m, params.model)
          ).length;
        }
      }
    }

    const hadReasoningOnly =
      Boolean(reasoningText.trim() || /<think>/i.test(visibleText)) &&
      !visibleText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

    if (timeoutReason) {
      if (timeoutReason === 'first_response') {
        const category: AiModelErrorCategory =
          lastProbeStage === 'model_loading'
            ? 'model_loading_timeout'
            : lastProbeStage === 'awaiting_first_response'
              ? 'first_response_timeout'
              : 'generation_timeout';
        return failAndLog(
          category,
          lastProbeStage === 'awaiting_first_response'
            ? `Model appeared loaded in memory, but no initial response arrived within ${Math.round(timeouts.firstResponseTimeoutMs / 1000)}s (may be evaluating prompt, competing with another request/model, queued, or stalled)`
            : `Timed out waiting for initial response after ${Math.round(timeouts.firstResponseTimeoutMs / 1000)}s`,
          timeouts.firstResponseTimeoutMs
        );
      }
      if (timeoutReason === 'idle_generation') {
        return failAndLog(
          chunkCount === 0 ? 'generation_stalled' : 'generation_timeout',
          chunkCount === 0
            ? `No output received for ${Math.round(timeouts.idleGenerationTimeoutMs / 1000)}s after connection opened`
            : hadReasoningOnly
              ? `Model stopped responding during reasoning after ${Math.round(timeouts.idleGenerationTimeoutMs / 1000)}s`
              : `Generation stopped responding for ${Math.round(timeouts.idleGenerationTimeoutMs / 1000)}s`,
          timeouts.idleGenerationTimeoutMs,
          { hadReasoningOnly }
        );
      }
      return failAndLog(
        'generation_timeout',
        hadReasoningOnly
          ? `Exceeded maximum total timeout of ${Math.round(timeouts.maxTotalTimeoutMs / 1000)}s while the model was still reasoning without emitting a final answer`
          : `Exceeded maximum total timeout of ${Math.round(timeouts.maxTotalTimeoutMs / 1000)}s`,
        timeouts.maxTotalTimeoutMs,
        { hadReasoningOnly }
      );
    }

    const classified = classifyCaughtRuntimeError(err, {
      isLocalModel: params.isLocalModel,
      hadHeaders: firstByteMs !== undefined,
    });
    return failAndLog(classified.category, classified.message, undefined, {
      errorName: classified.errorName,
      hadReasoningOnly: hadReasoningOnly || undefined,
    });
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
