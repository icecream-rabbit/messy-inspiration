import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiProviderCategory,
  AppLanguage,
} from '../types/models';
import { getTranslations } from '../i18n/I18nContext';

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
  if (language === 'en') {
    return [
      {
        id: 'conn_local_slot',
        displayName: 'Local Model Endpoint (Ollama / LM Studio)',
        category: 'local_model',
        endpointUrl: 'http://localhost:11434/v1',
        modelIdentifier: '',
        hasApiKeyConfigured: false,
        keyHintLabel: 'Local endpoints usually do not need an API key',
        status: 'prototype_unconnected',
        notes: 'For locally hosted OpenAI-compatible endpoints or Ollama.',
        createdAt: now - 86400000 * 3,
        origin: 'demo',
      },
      {
        id: 'conn_open_slot',
        displayName: 'Open-Source / Self-Hosted Inference',
        category: 'open_source',
        endpointUrl: '',
        modelIdentifier: '',
        hasApiKeyConfigured: false,
        keyHintLabel: 'No credentials configured yet',
        status: 'prototype_unconnected',
        notes: 'Reserved for vLLM, TGI, or self-hosted OpenAI-compatible endpoints.',
        createdAt: now - 86400000 * 2,
        origin: 'demo',
      },
      {
        id: 'conn_commercial_slot',
        displayName: 'External Commercial Model API',
        category: 'commercial_api',
        endpointUrl: '',
        modelIdentifier: '',
        hasApiKeyConfigured: false,
        keyHintLabel: 'No API key configured yet',
        status: 'prototype_unconnected',
        notes:
          'Provider-agnostic slot for any compatible Chat Completions endpoint, model, and API key.',
        createdAt: now - 86400000,
        origin: 'demo',
      },
    ];
  }

  return [
    {
      id: 'conn_local_slot',
      displayName: '本機模型端點（Ollama / LM Studio）',
      category: 'local_model',
      endpointUrl: 'http://localhost:11434/v1',
      modelIdentifier: '',
      hasApiKeyConfigured: false,
      keyHintLabel: '本機端點通常不需金鑰',
      status: 'prototype_unconnected',
      notes: '適合在本機運行的 OpenAI 相容端點或 Ollama 服務。',
      createdAt: now - 86400000 * 3,
      origin: 'demo',
    },
    {
      id: 'conn_open_slot',
      displayName: '開源／自架推理服務',
      category: 'open_source',
      endpointUrl: '',
      modelIdentifier: '',
      hasApiKeyConfigured: false,
      keyHintLabel: '尚未設定存取憑證',
      status: 'prototype_unconnected',
      notes: '預留給 vLLM、TGI 或個人自架的 OpenAI 相容端點。',
      createdAt: now - 86400000 * 2,
      origin: 'demo',
    },
    {
      id: 'conn_commercial_slot',
      displayName: '外部商業模型 API',
      category: 'commercial_api',
      endpointUrl: '',
      modelIdentifier: '',
      hasApiKeyConfigured: false,
      keyHintLabel: '尚未設定金鑰',
      status: 'prototype_unconnected',
      notes: '不預設特定廠商，可填入相容的 Chat Completions 端點、模型名稱與金鑰。',
      createdAt: now - 86400000,
      origin: 'demo',
    },
  ];
}

export const DEFAULT_AI_CONNECTION_PROFILES: AiConnectionProfile[] =
  getDefaultAiConnectionProfiles('zh-TW');

export function localizeDemoConnectionProfiles(
  profiles: AiConnectionProfile[],
  language: AppLanguage = 'zh-TW'
): AiConnectionProfile[] {
  const zhDefaults = getDefaultAiConnectionProfiles('zh-TW');
  const enDefaults = getDefaultAiConnectionProfiles('en');
  const targetDefaults = language === 'en' ? enDefaults : zhDefaults;

  const zhServices = getTranslations('zh-TW').services;
  const enServices = getTranslations('en').services;
  const targetServices = getTranslations(language).services;

  const zhById = new Map(zhDefaults.map((p) => [p.id, p]));
  const enById = new Map(enDefaults.map((p) => [p.id, p]));
  const targetById = new Map(targetDefaults.map((p) => [p.id, p]));

  return profiles.map((profile) => {
    let nextKeyHint = profile.keyHintLabel;
    if (
      nextKeyHint === zhServices.connectionKeyStoredHint ||
      nextKeyHint === enServices.connectionKeyStoredHint
    ) {
      nextKeyHint = targetServices.connectionKeyStoredHint;
    } else if (
      nextKeyHint === zhServices.connectionKeyUnsetHint ||
      nextKeyHint === enServices.connectionKeyUnsetHint
    ) {
      nextKeyHint = targetServices.connectionKeyUnsetHint;
    }

    if (profile.origin === 'user') {
      return nextKeyHint !== profile.keyHintLabel
        ? { ...profile, keyHintLabel: nextKeyHint }
        : profile;
    }

    const zhDef = zhById.get(profile.id);
    const enDef = enById.get(profile.id);
    const targetDef = targetById.get(profile.id);

    if (!zhDef || !enDef || !targetDef) {
      return nextKeyHint !== profile.keyHintLabel
        ? { ...profile, keyHintLabel: nextKeyHint }
        : profile;
    }

    const matchesDefaultName =
      profile.displayName === zhDef.displayName ||
      profile.displayName === enDef.displayName;
    const matchesDefaultNotes =
      profile.notes === zhDef.notes || profile.notes === enDef.notes;
    const matchesDefaultSlotKeyHint =
      profile.keyHintLabel === zhDef.keyHintLabel ||
      profile.keyHintLabel === enDef.keyHintLabel;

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

export async function testAiConnectionEndpoint(
  profile: AiConnectionProfile,
  language: AppLanguage = 'zh-TW'
): Promise<{ success: boolean; message: string }> {
  const t = getTranslations(language).services;
  const base = profile.endpointUrl.trim().replace(/\/+$/, '');
  if (!base) {
    return {
      success: false,
      message: t.connectionTestNoUrl,
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(base);
  } catch {
    return {
      success: false,
      message: t.connectionTestInvalidUrl,
    };
  }

  const headers: Record<string, string> = {};
  if (profile.apiKeySecret) {
    headers.Authorization = `Bearer ${profile.apiKeySecret}`;
  }

  const probeUrl = base.endsWith('/v1') ? `${base}/models` : `${base}/v1/models`;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch(probeUrl, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    if (res.ok) {
      return {
        success: true,
        message: t.connectionTestSuccess(res.status, parsedUrl.origin),
      };
    }

    return {
      success: false,
      message: t.connectionTestHttpError(res.status),
    };
  } catch {
    return {
      success: false,
      message: t.connectionTestNetworkError,
    };
  }
}
