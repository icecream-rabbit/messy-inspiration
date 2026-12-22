import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiProviderCategory,
  AppLanguage,
  DiscoveredModelInfo,
  ModelChatCapability,
} from '../types/models';
import { getTranslations } from '../i18n/I18nContext';
import { assertAiModeAllowed } from './workspaceMode';

export function getAiProviderCategoryLabels(
  language: AppLanguage = 'zh-TW'
): Record<AiProviderCategory, string> {
  return getTranslations(language).settings.connections.categories;
}

export const AI_PROVIDER_CATEGORY_LABELS: Record<AiProviderCategory, string> =
  getAiProviderCategoryLabels('zh-TW');

export function getDefaultAiConnectionProfiles(
  language: AppLanguage = 'zh-TW'
): AiConnectionProfile[] {
  const now = Date.now();

  const COPY: Record<
    AppLanguage,
    {
      localName: string;
      localKey: string;
      localNotes: string;
      openName: string;
      openKey: string;
      openNotes: string;
      commName: string;
      commKey: string;
      commNotes: string;
    }
  > = {
    en: {
      localName: 'Local Model Endpoint (Ollama / LM Studio)',
      localKey: 'Local endpoints usually do not need an API key',
      localNotes: 'For locally hosted OpenAI-compatible endpoints or Ollama.',
      openName: 'Open-Source / Self-Hosted Inference',
      openKey: 'No credentials configured yet',
      openNotes: 'Reserved for vLLM, TGI, or self-hosted OpenAI-compatible endpoints.',
      commName: 'External Commercial Model API',
      commKey: 'No API key configured yet',
      commNotes:
        'Provider-agnostic slot for any compatible Chat Completions endpoint, model, and API key.',
    },
    'zh-TW': {
      localName: '本機模型端點（Ollama / LM Studio）',
      localKey: '本機端點通常不需金鑰',
      localNotes: '適合在本機運行的 OpenAI 相容端點或 Ollama 服務。',
      openName: '開源／自架推理服務',
      openKey: '尚未設定存取憑證',
      openNotes: '預留給 vLLM、TGI 或個人自架的 OpenAI 相容端點。',
      commName: '外部商業模型 API',
      commKey: '尚未設定金鑰',
      commNotes: '不預設特定廠商，可填入相容的 Chat Completions 端點、模型名稱與金鑰。',
    },
    'zh-CN': {
      localName: '本地模型端点（Ollama / LM Studio）',
      localKey: '本地端点通常无需密钥',
      localNotes: '适用于本地运行的 OpenAI 兼容端点或 Ollama 服务。',
      openName: '开源 / 自建推理服务',
      openKey: '尚未配置访问凭证',
      openNotes: '预留给 vLLM、TGI 或个人自建的 OpenAI 兼容端点。',
      commName: '外部商业模型 API',
      commKey: '尚未配置密钥',
      commNotes: '不绑定特定厂商，可填入兼容的 Chat Completions 端点、模型名称与密钥。',
    },
    ja: {
      localName: 'ローカルモデルエンドポイント（Ollama / LM Studio）',
      localKey: 'ローカルエンドポイントは通常 API キー不要です',
      localNotes: 'ローカル実行の OpenAI 互換エンドポイントや Ollama 向け。',
      openName: 'オープンソース／セルフホスト推論',
      openKey: '認証情報はまだ設定されていません',
      openNotes: 'vLLM、TGI、または個人セルフホストの OpenAI 互換エンドポイント用。',
      commName: '外部商用モデル API',
      commKey: 'API キーはまだ設定されていません',
      commNotes: '特定のベンダーを前提とせず、互換 Chat Completions エンドポイントとキーを設定できます。',
    },
    ko: {
      localName: '로컬 모델 엔드포인트 (Ollama / LM Studio)',
      localKey: '로컬 엔드포인트는 보통 API 키가 필요하지 않습니다',
      localNotes: '로컬에서 실행하는 OpenAI 호환 엔드포인트 또는 Ollama용입니다.',
      openName: '오픈소스 / 자체 호스팅 추론 서버',
      openKey: '인증 정보가 아직 설정되지 않았습니다',
      openNotes: 'vLLM, TGI 또는 개인 자체 호스팅 OpenAI 호환 엔드포인트용입니다.',
      commName: '외부 상용 모델 API',
      commKey: 'API 키가 아직 설정되지 않았습니다',
      commNotes: '특정 공급자에 종속되지 않으며 호환되는 Chat Completions 엔드포인트와 키를 입력할 수 있습니다.',
    },
  };

  const c = COPY[language] ?? COPY['zh-TW'];

  return [
    {
      id: 'conn_local_slot',
      displayName: c.localName,
      category: 'local_model',
      endpointUrl: 'http://localhost:11434/v1',
      modelIdentifier: '',
      hasApiKeyConfigured: false,
      keyHintLabel: c.localKey,
      status: 'prototype_unconnected',
      notes: c.localNotes,
      createdAt: now - 86400000 * 3,
      origin: 'demo',
    },
    {
      id: 'conn_open_slot',
      displayName: c.openName,
      category: 'open_source',
      endpointUrl: '',
      modelIdentifier: '',
      hasApiKeyConfigured: false,
      keyHintLabel: c.openKey,
      status: 'prototype_unconnected',
      notes: c.openNotes,
      createdAt: now - 86400000 * 2,
      origin: 'demo',
    },
    {
      id: 'conn_commercial_slot',
      displayName: c.commName,
      category: 'commercial_api',
      endpointUrl: '',
      modelIdentifier: '',
      hasApiKeyConfigured: false,
      keyHintLabel: c.commKey,
      status: 'prototype_unconnected',
      notes: c.commNotes,
      createdAt: now - 86400000,
      origin: 'demo',
    },
  ];
}

export const DEFAULT_AI_CONNECTION_PROFILES: AiConnectionProfile[] =
  getDefaultAiConnectionProfiles('zh-TW');

const ALL_LANGUAGES: AppLanguage[] = ['zh-TW', 'zh-CN', 'en', 'ja', 'ko'];

export function localizeDemoConnectionProfiles(
  profiles: AiConnectionProfile[],
  language: AppLanguage = 'zh-TW'
): AiConnectionProfile[] {
  const defaultsByLang = ALL_LANGUAGES.map((lang) => ({
    lang,
    byId: new Map(getDefaultAiConnectionProfiles(lang).map((p) => [p.id, p])),
    services: getTranslations(lang).services,
  }));

  const targetEntry =
    defaultsByLang.find((entry) => entry.lang === language) ?? defaultsByLang[0];

  const allStoredHints = new Set(defaultsByLang.map((e) => e.services.connectionKeyStoredHint));
  const allUnsetHints = new Set(defaultsByLang.map((e) => e.services.connectionKeyUnsetHint));

  return profiles.map((profile) => {
    let nextKeyHint = profile.keyHintLabel;
    if (nextKeyHint && allStoredHints.has(nextKeyHint)) {
      nextKeyHint = targetEntry.services.connectionKeyStoredHint;
    } else if (nextKeyHint && allUnsetHints.has(nextKeyHint)) {
      nextKeyHint = targetEntry.services.connectionKeyUnsetHint;
    }

    if (profile.origin === 'user') {
      return nextKeyHint !== profile.keyHintLabel
        ? { ...profile, keyHintLabel: nextKeyHint }
        : profile;
    }

    const targetDef = targetEntry.byId.get(profile.id);
    if (!targetDef) {
      return nextKeyHint !== profile.keyHintLabel
        ? { ...profile, keyHintLabel: nextKeyHint }
        : profile;
    }

    const knownDefs = defaultsByLang
      .map((e) => e.byId.get(profile.id))
      .filter((d): d is AiConnectionProfile => Boolean(d));

    const matchesDefaultName = knownDefs.some((d) => d.displayName === profile.displayName);
    const matchesDefaultNotes = knownDefs.some((d) => d.notes === profile.notes);
    const matchesDefaultSlotKeyHint = knownDefs.some((d) => d.keyHintLabel === profile.keyHintLabel);

    return {
      ...profile,
      origin: 'demo',
      displayName: matchesDefaultName ? targetDef.displayName : profile.displayName,
      notes: matchesDefaultNotes ? targetDef.notes : profile.notes,
      keyHintLabel: matchesDefaultSlotKeyHint ? targetDef.keyHintLabel : nextKeyHint,
    };
  });
}

export function getDefaultAiFeatureRouting(
  language: AppLanguage = 'zh-TW'
): AiFeatureRouting[] {
  const slots = getTranslations(language).settings.connections.slots;
  return [
    {
      slot: 'buddy_chat',
      label: slots.buddy_chat.label,
      description: slots.buddy_chat.desc,
      assignedProfileId: null,
    },
    {
      slot: 'inspiration_inquiry',
      label: slots.inspiration_inquiry.label,
      description: slots.inspiration_inquiry.desc,
      assignedProfileId: null,
    },
    {
      slot: 'archive_context_reading',
      label: slots.archive_context_reading.label,
      description: slots.archive_context_reading.desc,
      assignedProfileId: null,
    },
    {
      slot: 'creative_summary',
      label: slots.creative_summary.label,
      description: slots.creative_summary.desc,
      assignedProfileId: null,
    },
  ];
}

export const DEFAULT_AI_FEATURE_ROUTING: AiFeatureRouting[] =
  getDefaultAiFeatureRouting('zh-TW');

export function normalizeAiFeatureRouting(
  existing?: AiFeatureRouting[],
  language: AppLanguage = 'zh-TW'
): AiFeatureRouting[] {
  const defaults = getDefaultAiFeatureRouting(language);
  if (!existing || existing.length === 0) {
    return defaults;
  }
  const existingMap = new Map(existing.map((r) => [r.slot, r]));
  return defaults.map((def) => {
    const prev = existingMap.get(def.slot);
    return prev
      ? { ...def, assignedProfileId: prev.assignedProfileId }
      : def;
  });
}

export function createEmptyConnectionProfile(
  partial: Pick<
    AiConnectionProfile,
    'displayName' | 'category' | 'endpointUrl' | 'modelIdentifier' | 'notes'
  > & { apiKeySecret?: string },
  language: AppLanguage = 'zh-TW'
): AiConnectionProfile {
  const t = getTranslations(language).services;
  const hasKey = Boolean(partial.apiKeySecret && partial.apiKeySecret.trim().length > 0);
  const hasEndpoint = Boolean(partial.endpointUrl.trim());
  return {
    id: `conn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    displayName: partial.displayName.trim() || t.connectionUnnamed,
    category: partial.category,
    endpointUrl: partial.endpointUrl.trim(),
    modelIdentifier: partial.modelIdentifier.trim(),
    apiKeySecret: hasKey ? partial.apiKeySecret?.trim() : undefined,
    hasApiKeyConfigured: hasKey,
    keyHintLabel: hasKey ? t.connectionKeyStoredHint : t.connectionKeyUnsetHint,
    status: hasEndpoint ? 'configured' : 'prototype_unconnected',
    notes: partial.notes.trim(),
    createdAt: Date.now(),
    origin: 'user',
  };
}

export interface EndpointModelDiscoveryResult {
  success: boolean;
  models: string[];
  modelDetails?: DiscoveredModelInfo[];
  chatModels?: string[];
  embeddingModels?: string[];
  unknownCapabilityModels?: string[];
  source?: 'openai_models' | 'ollama_tags';
  status?: number;
  message?: string;
}

const CHAT_CAPABILITY_TOKENS = new Set([
  'completion',
  'chat',
  'tools',
  'vision',
  'thinking',
  'generate',
  'text-generation',
]);

const EMBEDDING_CAPABILITY_TOKENS = new Set(['embedding', 'embeddings']);

/** Encoder-only GGUF architecture families that cannot perform chat generation. */
const ENCODER_ONLY_FAMILIES = new Set([
  'bert',
  'nomic-bert',
  'jina-bert-v2',
  'xlm-roberta',
  'roberta',
  'bge',
  'mpnet',
  'modernbert',
  'qwen3-embedding',
]);

interface RawModelMeta {
  id: string;
  capabilities?: string[];
  families?: string[];
  family?: string;
  type?: string;
  parameterSize?: string;
}

/**
 * Classifies whether a model supports chat/generation, is embedding-only,
 * or has unknown capability (safe fallback — never guesses blindly).
 */
export function classifyModelCapabilities(meta: {
  capabilities?: string[];
  family?: string;
  families?: string[];
  type?: string;
  details?: { family?: string; families?: string[]; parameter_size?: string };
}): ModelChatCapability {
  const caps = (meta.capabilities ?? [])
    .map((c) => String(c).trim().toLowerCase())
    .filter(Boolean);

  if (caps.length > 0) {
    if (caps.some((c) => CHAT_CAPABILITY_TOKENS.has(c))) {
      return 'chat';
    }
    if (caps.every((c) => EMBEDDING_CAPABILITY_TOKENS.has(c))) {
      return 'embedding_only';
    }
    if (caps.some((c) => EMBEDDING_CAPABILITY_TOKENS.has(c))) {
      return 'embedding_only';
    }
  }

  const rawType = typeof meta.type === 'string' ? meta.type.trim().toLowerCase() : '';
  if (rawType === 'embeddings' || rawType === 'embedding') {
    return 'embedding_only';
  }
  if (rawType === 'llm' || rawType === 'chat' || rawType === 'vlm') {
    return 'chat';
  }

  const families = new Set<string>();
  const addFamily = (f?: string) => {
    if (typeof f === 'string' && f.trim()) families.add(f.trim().toLowerCase());
  };
  addFamily(meta.family);
  addFamily(meta.details?.family);
  (meta.families ?? []).forEach(addFamily);
  (meta.details?.families ?? []).forEach(addFamily);

  if (families.size > 0) {
    const familyList = Array.from(families);
    if (familyList.every((f) => ENCODER_ONLY_FAMILIES.has(f))) {
      return 'embedding_only';
    }
  }

  return 'unknown';
}

function extractModelEntriesFromPayload(payload: unknown): RawModelMeta[] {
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  const byId = new Map<string, RawModelMeta>();

  const register = (entry: unknown) => {
    if (typeof entry === 'string' && entry.trim()) {
      const id = entry.trim();
      if (!byId.has(id)) byId.set(id, { id });
      return;
    }
    if (!entry || typeof entry !== 'object') return;
    const rec = entry as Record<string, unknown>;
    const rawId = rec.id ?? rec.name ?? rec.model;
    if (typeof rawId !== 'string' || !rawId.trim()) return;
    const id = rawId.trim();
    const details =
      rec.details && typeof rec.details === 'object'
        ? (rec.details as Record<string, unknown>)
        : undefined;
    const capabilities = Array.isArray(rec.capabilities)
      ? rec.capabilities.map((c) => String(c))
      : undefined;
    const families = Array.isArray(details?.families)
      ? details.families.map((f) => String(f))
      : Array.isArray(rec.families)
        ? rec.families.map((f) => String(f))
        : undefined;
    const family =
      typeof details?.family === 'string'
        ? details.family
        : typeof rec.family === 'string'
          ? rec.family
          : undefined;
    const type = typeof rec.type === 'string' ? rec.type : undefined;
    const parameterSize =
      typeof details?.parameter_size === 'string' ? details.parameter_size : undefined;

    const existing = byId.get(id);
    byId.set(id, {
      id,
      capabilities: capabilities ?? existing?.capabilities,
      families: families ?? existing?.families,
      family: family ?? existing?.family,
      type: type ?? existing?.type,
      parameterSize: parameterSize ?? existing?.parameterSize,
    });
  };

  if (Array.isArray(obj.data)) obj.data.forEach(register);
  if (Array.isArray(obj.models)) obj.models.forEach(register);

  return Array.from(byId.values());
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 5000,
  options?: { method?: 'GET' | 'POST'; body?: string }
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: options?.method ?? 'GET',
      headers,
      body: options?.body,
      signal: controller.signal,
    });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Queries Ollama's read-only `/api/show` metadata endpoint to inspect real model
 * capabilities (e.g., `completion` / `thinking` vs `embedding`).
 * Safely returns `null` for non-Ollama servers such as LM Studio.
 */
export async function probeSingleOllamaModelShow(params: {
  origin: string;
  model: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}): Promise<DiscoveredModelInfo | null> {
  const { origin, model, headers = {}, timeoutMs = 2500 } = params;
  if (!origin || !origin.startsWith('http') || !model.trim()) return null;
  try {
    const res = await fetchJsonWithTimeout(
      `${origin}/api/show`,
      { 'Content-Type': 'application/json', ...headers },
      timeoutMs,
      {
        method: 'POST',
        body: JSON.stringify({ model: model.trim() }),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      capabilities?: string[];
      details?: { family?: string; families?: string[]; parameter_size?: string };
    };
    const capabilities = Array.isArray(json?.capabilities)
      ? json.capabilities.map((c) => String(c))
      : undefined;
    const families = Array.isArray(json?.details?.families)
      ? json.details.families.map((f) => String(f))
      : json?.details?.family
        ? [json.details.family]
        : undefined;
    const capability = classifyModelCapabilities({
      capabilities,
      details: json?.details,
    });
    return {
      id: model.trim(),
      capability,
      capabilities,
      families,
      parameterSize:
        typeof json?.details?.parameter_size === 'string'
          ? json.details.parameter_size
          : undefined,
    };
  } catch {
    return null;
  }
}

function partitionDiscoveredModels(details: DiscoveredModelInfo[]): {
  chatModels: string[];
  embeddingModels: string[];
  unknownCapabilityModels: string[];
} {
  const chatModels: string[] = [];
  const embeddingModels: string[] = [];
  const unknownCapabilityModels: string[] = [];
  for (const item of details) {
    if (item.capability === 'chat') {
      chatModels.push(item.id);
    } else if (item.capability === 'embedding_only') {
      embeddingModels.push(item.id);
    } else {
      unknownCapabilityModels.push(item.id);
    }
  }
  return { chatModels, embeddingModels, unknownCapabilityModels };
}

async function enrichModelsWithCapabilities(params: {
  origin: string;
  entries: RawModelMeta[];
  headers: Record<string, string>;
  shouldProbeOllamaShow: boolean;
  timeoutMs: number;
}): Promise<DiscoveredModelInfo[]> {
  const { origin, entries, headers, shouldProbeOllamaShow, timeoutMs } = params;
  const initialDetails: DiscoveredModelInfo[] = entries.map((entry) => {
    const families = entry.families ?? (entry.family ? [entry.family] : undefined);
    return {
      id: entry.id,
      capability: classifyModelCapabilities({
        capabilities: entry.capabilities,
        family: entry.family,
        families: entry.families,
        type: entry.type,
      }),
      capabilities: entry.capabilities,
      families,
      parameterSize: entry.parameterSize,
    };
  });

  if (!shouldProbeOllamaShow || initialDetails.length === 0) {
    return initialDetails;
  }

  // Probe unknown models via Ollama /api/show with bounded concurrency so we never overload the server
  const probeTimeout = Math.min(2500, Math.max(800, Math.round(timeoutMs * 0.6)));
  const maxProbes = Math.min(initialDetails.length, 24);
  const enriched = initialDetails.slice();

  // First test the first unknown model to confirm whether /api/show exists on this server
  const firstUnknownIdx = enriched.findIndex(
    (item, idx) => idx < maxProbes && item.capability === 'unknown'
  );
  if (firstUnknownIdx < 0) {
    return enriched;
  }
  const firstShow = await probeSingleOllamaModelShow({
    origin,
    model: enriched[firstUnknownIdx].id,
    headers,
    timeoutMs: probeTimeout,
  });
  if (!firstShow) {
    // Non-Ollama server (e.g. LM Studio) or /api/show disabled — keep safe fallback metadata
    return enriched;
  }
  enriched[firstUnknownIdx] = {
    ...enriched[firstUnknownIdx],
    ...firstShow,
    capability:
      firstShow.capability !== 'unknown'
        ? firstShow.capability
        : enriched[firstUnknownIdx].capability,
  };

  const remainingIndices: number[] = [];
  for (let i = 0; i < maxProbes; i++) {
    if (i !== firstUnknownIdx && enriched[i].capability === 'unknown') {
      remainingIndices.push(i);
    }
  }

  const concurrency = 3;
  for (let i = 0; i < remainingIndices.length; i += concurrency) {
    const batch = remainingIndices.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map((idx) =>
        probeSingleOllamaModelShow({
          origin,
          model: enriched[idx].id,
          headers,
          timeoutMs: probeTimeout,
        })
      )
    );
    results.forEach((showRes, offset) => {
      const targetIdx = batch[offset];
      if (!showRes) return;
      enriched[targetIdx] = {
        ...enriched[targetIdx],
        ...showRes,
        capability:
          showRes.capability !== 'unknown'
            ? showRes.capability
            : enriched[targetIdx].capability,
      };
    });
  }

  return enriched;
}

/**
 * Discovers real model IDs and capabilities from an OpenAI-compatible `/v1/models`
 * endpoint (LM Studio, Ollama, vLLM, etc.) with automatic fallback to Ollama's
 * `/api/tags` and read-only `/api/show` capability probing.
 * Never invents or hardcodes model names.
 */
export async function fetchEndpointModels(
  profile: Pick<AiConnectionProfile, 'endpointUrl' | 'apiKeySecret'> & {
    category?: AiConnectionProfile['category'];
  },
  language: AppLanguage = 'zh-TW',
  timeoutMs = 5000
): Promise<EndpointModelDiscoveryResult> {
  assertAiModeAllowed();
  const t = getTranslations(language).services;
  const base = profile.endpointUrl.trim().replace(/\/+$/, '');
  if (!base) {
    return {
      success: false,
      models: [],
      message: t.connectionTestNoUrl,
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(base);
  } catch {
    return {
      success: false,
      models: [],
      message: t.connectionTestInvalidUrl,
    };
  }

  const headers: Record<string, string> = {};
  if (profile.apiKeySecret) {
    headers.Authorization = `Bearer ${profile.apiKeySecret}`;
  }

  const isLocalHost =
    profile.category === 'local_model' ||
    ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].includes(
      parsedUrl.hostname.toLowerCase()
    );

  const openaiModelsUrl = base.endsWith('/chat/completions')
    ? base.replace(/\/chat\/completions$/, '/models')
    : base.endsWith('/models')
      ? base
      : base.endsWith('/v1')
        ? `${base}/models`
        : `${base}/v1/models`;

  const ollamaTagsUrl = `${parsedUrl.origin}/api/tags`;

  let lastHttpStatus: number | undefined;

  const finalizeResult = async (
    entries: RawModelMeta[],
    source: 'openai_models' | 'ollama_tags',
    status: number
  ): Promise<EndpointModelDiscoveryResult> => {
    const modelDetails = await enrichModelsWithCapabilities({
      origin: parsedUrl.origin,
      entries,
      headers,
      shouldProbeOllamaShow: source === 'ollama_tags' || isLocalHost,
      timeoutMs,
    });
    const parts = partitionDiscoveredModels(modelDetails);
    return {
      success: true,
      models: modelDetails.map((d) => d.id),
      modelDetails,
      ...parts,
      source,
      status,
      message: t.connectionTestSuccess(status, parsedUrl.origin),
    };
  };

  try {
    const res = await fetchJsonWithTimeout(openaiModelsUrl, headers, timeoutMs);
    lastHttpStatus = res.status;
    if (res.ok) {
      let entries: RawModelMeta[] = [];
      try {
        const json = (await res.json()) as unknown;
        entries = extractModelEntriesFromPayload(json);
      } catch {
        entries = [];
      }
      if (entries.length > 0) {
        return await finalizeResult(entries, 'openai_models', res.status);
      }
      // If /v1/models responded 200 with empty list, also probe Ollama's /api/tags
      try {
        const ollamaRes = await fetchJsonWithTimeout(ollamaTagsUrl, headers, timeoutMs);
        if (ollamaRes.ok) {
          const ollamaJson = (await ollamaRes.json()) as unknown;
          const ollamaEntries = extractModelEntriesFromPayload(ollamaJson);
          if (ollamaEntries.length > 0) {
            return await finalizeResult(ollamaEntries, 'ollama_tags', ollamaRes.status);
          }
        }
      } catch {
        // Keep the valid 200 response from openaiModelsUrl with empty model list
      }
      return {
        success: true,
        models: [],
        modelDetails: [],
        chatModels: [],
        embeddingModels: [],
        unknownCapabilityModels: [],
        source: 'openai_models',
        status: res.status,
        message: t.connectionTestSuccess(res.status, parsedUrl.origin),
      };
    }
  } catch {
    // Fall through to Ollama native tags check before returning network error
  }

  // Fallback for native Ollama servers when /v1/models fails or returns non-200
  try {
    const ollamaRes = await fetchJsonWithTimeout(ollamaTagsUrl, headers, timeoutMs);
    lastHttpStatus = ollamaRes.status;
    if (ollamaRes.ok) {
      let ollamaEntries: RawModelMeta[] = [];
      try {
        const ollamaJson = (await ollamaRes.json()) as unknown;
        ollamaEntries = extractModelEntriesFromPayload(ollamaJson);
      } catch {
        ollamaEntries = [];
      }
      return await finalizeResult(ollamaEntries, 'ollama_tags', ollamaRes.status);
    }
  } catch {
    // Handled below
  }

  if (typeof lastHttpStatus === 'number') {
    return {
      success: false,
      models: [],
      status: lastHttpStatus,
      message: t.connectionTestHttpError(lastHttpStatus),
    };
  }

  return {
    success: false,
    models: [],
    message: t.connectionTestNetworkError,
  };
}

export async function testAiConnectionEndpoint(
  profile: AiConnectionProfile,
  language: AppLanguage = 'zh-TW'
): Promise<{
  success: boolean;
  message: string;
  models?: string[];
  modelDetails?: DiscoveredModelInfo[];
  chatModels?: string[];
  embeddingModels?: string[];
  unknownCapabilityModels?: string[];
  source?: 'openai_models' | 'ollama_tags';
}> {
  assertAiModeAllowed();
  const result = await fetchEndpointModels(profile, language, 5000);
  return {
    success: result.success,
    message: result.message ?? '',
    models: result.models,
    modelDetails: result.modelDetails,
    chatModels: result.chatModels,
    embeddingModels: result.embeddingModels,
    unknownCapabilityModels: result.unknownCapabilityModels,
    source: result.source,
  };
}

