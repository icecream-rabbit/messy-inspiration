import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiProviderCategory,
} from '../types/models';

export const AI_PROVIDER_CATEGORY_LABELS: Record<AiProviderCategory, string> = {
  simulated: '內建模擬模式',
  local_model: '本機人工智慧模型',
  open_source: '開源人工智慧服務',
  commercial_api: '商業人工智慧 API',
  custom_compatible: '相容的自訂服務',
};

export const DEFAULT_AI_CONNECTION_PROFILES: AiConnectionProfile[] = [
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
    createdAt: Date.now() - 86400000 * 3,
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
    createdAt: Date.now() - 86400000 * 2,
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
    createdAt: Date.now() - 86400000,
  },
];

export const DEFAULT_AI_FEATURE_ROUTING: AiFeatureRouting[] = [
  {
    slot: 'buddy_chat',
    label: 'Chat with buddies（與夥伴聊天）',
    description: '用於夥伴對話的模型設定；未指定或未啟用時自動維持「模擬模式」。',
    assignedProfileId: null,
  },
  {
    slot: 'inspiration_inquiry',
    label: '畫布靈感延伸提問',
    description: '選取畫布素材後帶入對話時的輔助模型設定。',
    assignedProfileId: null,
  },
  {
    slot: 'archive_context_reading',
    label: '授權外部紀錄脈絡參考',
    description: '僅會讀取你在「AI 對話紀錄庫」中明確勾選授權的對話或單則訊息。',
    assignedProfileId: null,
  },
  {
    slot: 'creative_summary',
    label: 'Creative Preview — AI 摘要整理',
    description: '用於將已選取素材與已授權紀錄整理為附來源引用的結構化摘要；需於上方設定並啟用 AI 連線。',
    assignedProfileId: null,
  },
];

export function normalizeAiFeatureRouting(
  existing?: AiFeatureRouting[]
): AiFeatureRouting[] {
  if (!existing || existing.length === 0) {
    return DEFAULT_AI_FEATURE_ROUTING;
  }
  const existingMap = new Map(existing.map((r) => [r.slot, r]));
  return DEFAULT_AI_FEATURE_ROUTING.map((def) => existingMap.get(def.slot) ?? def);
}

export function createEmptyConnectionProfile(
  partial: Pick<
    AiConnectionProfile,
    'displayName' | 'category' | 'endpointUrl' | 'modelIdentifier' | 'notes'
  > & { apiKeySecret?: string }
): AiConnectionProfile {
  const hasKey = Boolean(partial.apiKeySecret && partial.apiKeySecret.trim().length > 0);
  const hasEndpoint = Boolean(partial.endpointUrl.trim());
  return {
    id: `conn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    displayName: partial.displayName.trim() || '未命名服務連接',
    category: partial.category,
    endpointUrl: partial.endpointUrl.trim(),
    modelIdentifier: partial.modelIdentifier.trim(),
    apiKeySecret: hasKey ? partial.apiKeySecret?.trim() : undefined,
    hasApiKeyConfigured: hasKey,
    keyHintLabel: hasKey ? '已安全儲存於本機（介面遮罩保護）' : '尚未設定金鑰',
    status: hasEndpoint ? 'configured' : 'prototype_unconnected',
    notes: partial.notes.trim(),
    createdAt: Date.now(),
  };
}

export async function testAiConnectionEndpoint(
  profile: AiConnectionProfile
): Promise<{ success: boolean; message: string }> {
  const base = profile.endpointUrl.trim().replace(/\/+$/, '');
  if (!base) {
    return {
      success: false,
      message: '請先填入服務端點 URL 再進行測試。',
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(base);
  } catch {
    return {
      success: false,
      message: '端點 URL 格式不正確，請確認是否包含 http:// 或 https://。',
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
        message: `連線成功（HTTP ${res.status}），端點 ${parsedUrl.origin} 可回應模型清單。`,
      };
    }

    return {
      success: false,
      message: `端點有回應但回傳狀態碼 ${res.status}，請檢查路徑或驗證憑證。`,
    };
  } catch {
    return {
      success: false,
      message:
        '無法從瀏覽器直接連線至該端點（可能是服務未啟動、網路無法觸及或 CORS 限制）。',
    };
  }
}
