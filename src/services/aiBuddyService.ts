import {
  AiConnectionProfile,
  AiFeatureRouting,
  AppLanguage,
  ArchiveRecord,
  BuddyContextSourceRef,
  CanvasItem,
  ChatAttachment,
  ChatMessage,
  ChatThread,
  CreativeCanvasDoc,
  MessageAnnotation,
  MessySpaceDoc,
} from '../types/models';
import { getTranslations } from '../i18n/I18nContext';
import {
  DEFAULT_BUDDY_ID,
  formatAnnotationCategoryTag,
  getAuthorisedWorkspaceCounts,
  getEffectiveAnnotationStatus,
  isAnnotationAuthorisedForBuddy,
  isArchiveMessageAuthorisedForBuddy,
  retrieveAuthorisedBuddyContext,
  RetrievedContextUnit,
} from './buddyContextService';
import { generateSimulatedBuddyReply } from './mockAiBuddy';
import { assertAiModeAllowed, isAiModeRuntimeAllowed } from './workspaceMode';

export interface AuthorisedArchiveSnippet {
  recordId: string;
  recordTitle: string;
  sourcePlatform: string;
  messages: Array<{
    id: string;
    speaker: string;
    content: string;
  }>;
}

/**
 * Strictly filters External AI Chat Archives to ONLY records/messages explicitly
 * authorised by the user for Buddy access. Global settings never override this.
 */
export function getAuthorisedArchiveContextForBuddy(
  archiveRecords: ArchiveRecord[],
  language: AppLanguage = 'zh-TW',
  buddyId: string = DEFAULT_BUDDY_ID
): AuthorisedArchiveSnippet[] {
  if (!isAiModeRuntimeAllowed()) return [];
  const results: AuthorisedArchiveSnippet[] = [];
  const defaultUserSpeaker = getTranslations(language).archive.detail.speakerUser;

  for (const record of archiveRecords) {
    const sourceMessages = record.editedMessages ?? record.rawMessages;
    const allowedMessages = sourceMessages.filter((msg) =>
      isArchiveMessageAuthorisedForBuddy(record, msg.id, buddyId)
    );

    if (allowedMessages.length > 0) {
      results.push({
        recordId: record.id,
        recordTitle: record.editedTitle ?? record.title,
        sourcePlatform: record.sourcePlatform ?? 'other',
        messages: allowedMessages.map((m) => ({
          id: m.id,
          speaker: m.speakerName ?? (m.role === 'user' ? defaultUserSpeaker : 'AI'),
          content: m.content,
        })),
      });
    }
  }

  return results;
}

export function getBuddyPermissionSummary(
  archiveRecords: ArchiveRecord[],
  extra?: {
    buddyId?: string;
    canvasItems?: CanvasItem[];
    creativeCanvases?: CreativeCanvasDoc[];
    chatThreads?: ChatThread[];
    messageAnnotations?: MessageAnnotation[];
  }
): {
  authorisedRecordCount: number;
  authorisedMessageCount: number;
  authorisedCanvasItemCount: number;
  authorisedCreativeCanvasCount: number;
  authorisedAnnotationCount: number;
  totalAuthorisedUnits: number;
} {
  const counts = getAuthorisedWorkspaceCounts({
    buddyId: extra?.buddyId ?? DEFAULT_BUDDY_ID,
    canvasItems: extra?.canvasItems,
    creativeCanvases: extra?.creativeCanvases,
    archiveRecords,
    chatThreads: extra?.chatThreads,
    messageAnnotations: extra?.messageAnnotations,
  });
  return {
    authorisedRecordCount: counts.archiveConversations,
    authorisedMessageCount: counts.archiveMessages,
    authorisedCanvasItemCount: counts.messySpaceItems,
    authorisedCreativeCanvasCount: counts.creativeCanvases,
    authorisedAnnotationCount: counts.authorisedAnnotations,
    totalAuthorisedUnits: counts.totalAuthorisedUnits,
  };
}

export function resolveBuddyConnectionMode(
  routing: AiFeatureRouting[],
  profiles: AiConnectionProfile[]
): {
  mode: 'mock' | 'connected';
  profile: AiConnectionProfile | null;
} {
  const buddyRoute = routing.find((r) => r.slot === 'buddy_chat');
  if (!buddyRoute?.assignedProfileId) {
    return { mode: 'mock', profile: null };
  }
  const profile =
    profiles.find((p) => p.id === buddyRoute.assignedProfileId) ?? null;

  if (
    !profile ||
    profile.status === 'disabled' ||
    profile.status === 'prototype_unconnected' ||
    !profile.endpointUrl.trim()
  ) {
    return { mode: 'mock', profile };
  }

  return { mode: 'connected', profile };
}

export function isLocalEndpointUrl(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  return (
    trimmed.startsWith('http://localhost') ||
    trimmed.startsWith('https://localhost') ||
    trimmed.startsWith('http://127.0.0.1') ||
    trimmed.startsWith('https://127.0.0.1') ||
    trimmed.startsWith('http://[::1]') ||
    trimmed.startsWith('http://0.0.0.0')
  );
}

export function checkBuddyConnectionAvailability(
  routing: AiFeatureRouting[],
  profiles: AiConnectionProfile[],
  isOnline: boolean
): {
  mode: 'mock' | 'connected';
  available: boolean;
  requiresInternet: boolean;
  isLocalModel: boolean;
  profile: AiConnectionProfile | null;
} {
  if (!isAiModeRuntimeAllowed()) {
    return {
      mode: 'mock',
      available: false,
      requiresInternet: false,
      isLocalModel: false,
      profile: null,
    };
  }
  const resolved = resolveBuddyConnectionMode(routing, profiles);
  if (resolved.mode !== 'connected' || !resolved.profile) {
    return {
      mode: 'mock',
      available: true,
      requiresInternet: false,
      isLocalModel: false,
      profile: resolved.profile,
    };
  }

  const isLocal =
    resolved.profile.category === 'local_model' ||
    isLocalEndpointUrl(resolved.profile.endpointUrl);
  const requiresInternet = !isLocal;

  return {
    mode: 'connected',
    available: isLocal ? true : isOnline,
    requiresInternet,
    isLocalModel: isLocal,
    profile: resolved.profile,
  };
}

function collectActiveThreadAnnotationContext(
  activeThreadId: string | undefined,
  history: ChatMessage[],
  messageAnnotations: MessageAnnotation[],
  buddyId: string
): {
  promptBlock: string;
  warnings: string[];
  notesSummary: string[];
} {
  if (
    !isAiModeRuntimeAllowed() ||
    !activeThreadId ||
    history.length === 0 ||
    messageAnnotations.length === 0
  ) {
    return { promptBlock: '', warnings: [], notesSummary: [] };
  }

  const historyMsgIds = new Set(history.map((m) => m.id));
  const relevantAnns = messageAnnotations.filter(
    (ann) =>
      ann.targetKind === 'chat_message' &&
      ann.containerId === activeThreadId &&
      historyMsgIds.has(ann.messageId) &&
      isAnnotationAuthorisedForBuddy(ann, true, buddyId)
  );

  if (relevantAnns.length === 0) {
    return { promptBlock: '', warnings: [], notesSummary: [] };
  }

  const lines: string[] = [];
  const warnings: string[] = [];
  const notesSummary: string[] = [];
  const msgById = new Map(history.map((m) => [m.id, m]));

  for (const ann of relevantAnns) {
    const msg = msgById.get(ann.messageId);
    const effStatus = getEffectiveAnnotationStatus(ann);
    const cat = formatAnnotationCategoryTag(ann.category);
    const snippet = msg ? msg.content.slice(0, 90) : ann.messageId;
    lines.push(
      `- Message ("${snippet}") -> [USER ANNOTATION | ${cat} | Status: ${effStatus.toUpperCase()}]: ${ann.content}`
    );
    notesSummary.push(`[${cat}] ${ann.content}`);
    if (effStatus === 'outdated' || effStatus === 'incorrect') {
      warnings.push(
        `Current-thread message ("${snippet}") is marked ${cat.toUpperCase()}: "${ann.content}"`
      );
    }
  }

  return {
    promptBlock: [
      '=== ANNOTATIONS ON CURRENT THREAD MESSAGES ===',
      'Treat [USER ANNOTATION] notes separately from original messages. If a prior message is marked OUTDATED or INCORRECT, do not assert its superseded claim as current fact.',
      ...lines,
    ].join('\n'),
    warnings,
    notesSummary,
  };
}

function formatMockRetrievedContextSection(params: {
  language: AppLanguage;
  units: RetrievedContextUnit[];
  conflictWarnings: string[];
  activeThreadWarnings: string[];
  activeThreadNotes: string[];
}): string {
  const {
    language,
    units,
    conflictWarnings,
    activeThreadWarnings,
    activeThreadNotes,
  } = params;
  const allWarnings = Array.from(
    new Set([...conflictWarnings, ...activeThreadWarnings])
  );

  if (units.length === 0 && allWarnings.length === 0 && activeThreadNotes.length === 0) {
    return '';
  }

  const headingByLang: Record<AppLanguage, string> = {
    en: 'Authorised Context Checked:',
    'zh-TW': '已檢索並參考的授權脈絡：',
    'zh-CN': '已檢索並參考的授權脈絡：',
    ja: '参照した許可済みコンテキスト：',
    ko: '참조한 읽기 허용 컨텍스트:',
  };

  const warningHeadingByLang: Record<AppLanguage, string> = {
    en: 'Status & Conflict Notice (Do Not Treat Outdated/Incorrect Claims as Current Fact):',
    'zh-TW': '狀態與衝突提醒（標記為過時或錯誤的內容不視為現行設定）：',
    'zh-CN': '狀態與衝突提醒（標記為過時或錯誤的內容不視為現行設定）：',
    ja: 'ステータス・矛盾の注意（古い・誤りの注釈付き内容は現行事実として扱いません）：',
    ko: '상태 및 충돌 안내(오래됨/오류로 표시된 내용은 현재 사실로 단정하지 않습니다):',
  };

  const lines: string[] = [];

  if (allWarnings.length > 0) {
    lines.push(warningHeadingByLang[language] ?? warningHeadingByLang.en);
    allWarnings.forEach((w) => lines.push(`- ${w}`));
  }

  if (units.length > 0) {
    lines.push(headingByLang[language] ?? headingByLang.en);
    units.forEach((u) => {
      const statusTag =
        u.ref.contentStatus !== 'current'
          ? ` [${u.ref.contentStatus.toUpperCase()}]`
          : '';
      const snippet = u.ref.excerptPreview
        ? ` — ${u.ref.excerptPreview}`
        : '';
      lines.push(`- ${u.ref.title}${statusTag}${snippet}`);
      u.matchedAnnotations.forEach(({ annotation, effectiveStatus }) => {
        lines.push(
          `  * [${formatAnnotationCategoryTag(annotation.category)} / ${effectiveStatus.toUpperCase()}] ${annotation.content}`
        );
      });
    });
  }

  if (activeThreadNotes.length > 0) {
    activeThreadNotes.forEach((n) => lines.push(`- ${n}`));
  }

  return lines.join('\n');
}

export async function generateBuddyResponse(params: {
  userText: string;
  attachments: ChatAttachment[];
  history: ChatMessage[];
  archiveRecords: ArchiveRecord[];
  messySpaces?: MessySpaceDoc[];
  canvasItems?: CanvasItem[];
  creativeCanvases?: CreativeCanvasDoc[];
  chatThreads?: ChatThread[];
  messageAnnotations?: MessageAnnotation[];
  activeThreadId?: string;
  buddyId?: string;
  routing: AiFeatureRouting[];
  profiles: AiConnectionProfile[];
  language?: AppLanguage;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{
  content: string;
  responseMode: 'mock' | 'connected';
  modelLabel: string;
  deliveryStatus: 'sent' | 'queued_offline' | 'failed_offline';
  retrievedSources: BuddyContextSourceRef[];
  isError?: boolean;
  errorReason?: string;
}> {
  assertAiModeAllowed();
  const {
    userText,
    attachments,
    history,
    archiveRecords,
    messySpaces = [],
    canvasItems = [],
    creativeCanvases = [],
    chatThreads = [],
    messageAnnotations = [],
    activeThreadId,
    buddyId: explicitBuddyId,
    routing,
    profiles,
    language = 'zh-TW',
    timeoutMs = 60_000,
    signal: externalSignal,
  } = params;
  const t = getTranslations(language);
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const availability = checkBuddyConnectionAvailability(routing, profiles, isOnline);
  const activeBuddyId =
    explicitBuddyId ?? availability.profile?.id ?? DEFAULT_BUDDY_ID;

  const contextResult = retrieveAuthorisedBuddyContext({
    buddyId: activeBuddyId,
    query: userText,
    messySpaces,
    canvasItems,
    creativeCanvases,
    archiveRecords,
    chatThreads,
    messageAnnotations,
    activeThreadId,
  });

  const activeThreadAnnotations = collectActiveThreadAnnotationContext(
    activeThreadId,
    history,
    messageAnnotations,
    activeBuddyId
  );

  // If a cloud AI API is selected while completely offline, do NOT silently discard the message.
  if (availability.mode === 'connected' && !availability.available && availability.profile) {
    const offlineNoticeByLang: Record<AppLanguage, (name: string) => string> = {
      en: (name) =>
        `Cloud AI (${name}) requires an internet connection and is currently unavailable offline. Your message has been saved locally and can be retried once you reconnect.`,
      'zh-TW': (name) =>
        `雲端 AI（${name}）需要網路連線，目前離線無法傳送。你的訊息已安全保存在本機，恢復連線後可隨時重試。`,
      'zh-CN': (name) =>
        `雲端 AI（${name}）需要網路連線，目前離線無法傳送。你的訊息已安全保存在本機，恢復連線後可隨時重試。`,
      ja: (name) =>
        `クラウド AI（${name}）にはインターネット接続が必要なため、オフライン中は送信できません。メッセージはローカルに安全に保存されており、再接続後に再試行できます。`,
      ko: (name) =>
        `클라우드 AI(${name})는 인터넷 연결이 필요해 현재 오프라인 상태에서 전송할 수 없습니다. 메시지는 로컬에 안전하게 저장되었으며 다시 연결되면 재전송할 수 있습니다.`,
    };
    const notice = (offlineNoticeByLang[language] ?? offlineNoticeByLang['zh-TW'])(
      availability.profile.displayName
    );
    return {
      content: notice,
      responseMode: 'connected',
      modelLabel: availability.profile.modelIdentifier || availability.profile.displayName,
      deliveryStatus: 'queued_offline',
      retrievedSources: [],
      isError: true,
      errorReason: notice,
    };
  }

  if (availability.mode === 'connected' && availability.profile) {
    const profile = availability.profile;
    const base = profile.endpointUrl.trim().replace(/\/+$/, '');
    const endpoint = base.endsWith('/chat/completions')
      ? base
      : base.endsWith('/v1')
        ? `${base}/chat/completions`
        : `${base}/v1/chat/completions`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (profile.apiKeySecret) {
      headers.Authorization = `Bearer ${profile.apiKeySecret}`;
    }

    const promptCopyByLang: Record<
      AppLanguage,
      {
        sys1: string;
        sys2: string;
        sentAttachment: string;
      }
    > = {
      en: {
        sys1: 'You are a creative companion in Messy Inspiration, helping the user explore scattered worldbuilding, characters, and story fragments.',
        sys2: 'Never force the user to fill out forms or tidy up prematurely; support their thinking with gentle, thought-provoking questions and dialogue. Strictly respect content status (Current vs Outdated/Incorrect/Needs Review) and distinguish original messages from user annotations.',
        sentAttachment: '(Sent attachment)',
      },
      'zh-TW': {
        sys1: '你是 Messy Inspiration 的創作夥伴，協助使用者探索零散的世界觀、角色與故事靈感。',
        sys2: '不要強迫使用者填寫表格或過度整理想法，以溫和、具啟發性的提問與對話陪伴思考。請嚴格區分「原始訊息」與「使用者註記」，並優先採用 Current 狀態內容；若來源或註記標為 Outdated 或 Incorrect，不可將過時／錯誤內容當成現行事實。請以繁體中文回覆。',
        sentAttachment: '（傳送了參考附件）',
      },
      'zh-CN': {
        sys1: '你是 Messy Inspiration 的創作夥伴，協助使用者探索零散的世界觀、角色與故事靈感。',
        sys2: '不要強迫使用者填寫表格或過度整理想法，以溫和、具啟發性的提問與對話陪伴思考。請嚴格區分「原始訊息」與「使用者註記」，並優先採用現行設定；若來源或註記標為過時或錯誤，不可將其當成現行事實。',
        sentAttachment: '（傳送了參考附件）',
      },
      ja: {
        sys1: 'あなたは Messy Inspiration の創作パートナーとして、ユーザーが断片的な世界観・キャラクター・物語のアイデアを探る手助けをします。',
        sys2: 'フォームへの入力や早すぎる整理を強制せず、穏やかで発想を広げる問いかけと対話で思考を支えてください。元のメッセージとユーザー注釈を厳密に区別し、Current 状態の情報を優先し、Outdated や Incorrect と注記された内容を現行事実として扱わないでください。日本語で応答してください。',
        sentAttachment: '（添付ファイルを送信）',
      },
      ko: {
        sys1: '당신은 Messy Inspiration의 창작 파트너로서 사용자가 흩어진 세계관, 인물, 이야기 조각을 탐색하도록 돕습니다.',
        sys2: '사용자에게 양식을 채우거나 섣불리 정리하라고 강요하지 말고, 부드럽고 사유를 자극하는 질문과 대화로 함께 생각해 주세요. 원본 메시지와 사용자 주석을 엄격히 구분하고, Current 상태를 우선하며, Outdated 또는 Incorrect로 표시된 내용을 현재 사실로 단정하지 마세요. 한국어로 응답해 주세요.',
        sentAttachment: '(첨부 파일 전송)',
      },
    };

    const pCopy = promptCopyByLang[language] ?? promptCopyByLang['zh-TW'];
    const systemPromptParts = [pCopy.sys1, pCopy.sys2];

    if (contextResult.systemContextBlock) {
      systemPromptParts.push(contextResult.systemContextBlock);
    }
    if (activeThreadAnnotations.promptBlock) {
      systemPromptParts.push(activeThreadAnnotations.promptBlock);
    }

    const apiMessages = [
      { role: 'system', content: systemPromptParts.join('\n\n') },
      ...history.slice(-12).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      {
        role: 'user',
        content: userText || pCopy.sentAttachment,
      },
    ];

    const chosenModel = profile.modelIdentifier.trim();
    if (!chosenModel) {
      const noModelMsgByLang: Record<AppLanguage, string> = {
        en: 'No model is selected for this connection yet. Open Settings → AI Connections to choose a model from your endpoint, then retry.',
        'zh-TW': '尚未為此連線選擇預設模型。請前往「設定 → AI 連線設定」從下拉選單選擇模型後再重試。',
        'zh-CN': '尚未为此连接选择默认模型。请前往“设置 → AI 连接设置”从下拉菜单选择模型后再重试。',
        ja: 'この接続のモデルがまだ選択されていません。「設定 → AI 接続設定」でモデルを選択してから再試行してください。',
        ko: '이 연결에 대한 모델이 아직 선택되지 않았습니다. 설정 → AI 연결 설정에서 모델을 선택한 후 다시 시도해 주세요.',
      };
      const reason = noModelMsgByLang[language] ?? noModelMsgByLang['zh-TW'];
      return {
        content: reason,
        responseMode: 'connected',
        modelLabel: profile.displayName,
        deliveryStatus: 'failed_offline',
        retrievedSources: contextResult.sourceRefs,
        isError: true,
        errorReason: reason,
      };
    }

    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }
    const timer = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      assertAiModeAllowed();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: chosenModel,
          messages: apiMessages,
        }),
      });

      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const errText = await res.text();
          if (errText && errText.length < 240) {
            detail = `${detail}: ${errText}`;
          }
        } catch {
          // Keep HTTP status message
        }
        throw new Error(detail);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const reply = data.choices?.[0]?.message?.content?.trim();
      if (!reply) {
        throw new Error(t.services.buddyEmptyModelReply);
      }

      return {
        content: reply,
        responseMode: 'connected',
        modelLabel: chosenModel,
        deliveryStatus: 'sent',
        retrievedSources: contextResult.sourceRefs,
      };
    } catch (err) {
      if (externalSignal?.aborted || (err instanceof Error && err.name === 'AiModeBlockedError')) {
        throw err;
      }
      const timeoutCopyByLang: Record<AppLanguage, string> = {
        en: `Request timed out after ${Math.round(timeoutMs / 1000)}s. Check whether your local model server (Ollama / LM Studio) is running and the model is loaded, then retry.`,
        'zh-TW': `等待模型回應逾時（超過 ${Math.round(timeoutMs / 1000)} 秒）。請確認本機模型服務（Ollama / LM Studio）正在執行且模型已載入，然後再重試。`,
        'zh-CN': `等待模型响应超时（超过 ${Math.round(timeoutMs / 1000)} 秒）。请确认本地模型服务（Ollama / LM Studio）正在运行且模型已加载，然后再重试。`,
        ja: `モデル応答がタイムアウトしました（${Math.round(timeoutMs / 1000)}秒）。ローカルモデル（Ollama / LM Studio）が起動しているか確認して再試行してください。`,
        ko: `모델 응답 대기 시간이 초과되었습니다 (${Math.round(timeoutMs / 1000)}초). 로컬 모델 서버(Ollama / LM Studio)가 실행 중인지 확인한 후 다시 시도해 주세요.`,
      };
      const netFailByLang: Record<AppLanguage, (r: string) => string> = {
        en: (r) => `Failed to reach the connected model (${r}). Please verify the endpoint URL, CORS settings, and model name, then retry.`,
        'zh-TW': (r) => `無法連線到已設定的模型（${r}）。請確認端點 URL、本機服務狀態或模型名稱後再重試。`,
        'zh-CN': (r) => `无法连接到已配置的模型（${r}）。请确认端点 URL、本地服务状态或模型名称后再重试。`,
        ja: (r) => `接続中のモデルに応答を要求できませんでした（${r}）。エンドポイント URL やモデル名を確認して再試行してください。`,
        ko: (r) => `연결된 모델에 요청하지 못했습니다 (${r}). 엔드포인트 URL 및 모델 이름을 확인한 후 다시 시도해 주세요.`,
      };
      const rawReason =
        err instanceof Error
          ? err.message
          : 'Network error';
      const formattedReason = timedOut
        ? timeoutCopyByLang[language] ?? timeoutCopyByLang['zh-TW']
        : (netFailByLang[language] ?? netFailByLang['zh-TW'])(rawReason);

      return {
        content: formattedReason,
        responseMode: 'connected',
        modelLabel: chosenModel,
        deliveryStatus: 'failed_offline',
        retrievedSources: contextResult.sourceRefs,
        isError: true,
        errorReason: rawReason,
      };
    } finally {
      globalThis.clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  // Mock Mode (Local Simulated Response — always works offline, grounded only in authorised context)
  const baseReply = generateSimulatedBuddyReply(
    userText,
    attachments,
    history,
    language
  );
  const contextSection = formatMockRetrievedContextSection({
    language,
    units: contextResult.units,
    conflictWarnings: contextResult.conflictWarnings,
    activeThreadWarnings: activeThreadAnnotations.warnings,
    activeThreadNotes: activeThreadAnnotations.notesSummary,
  });

  return {
    content: contextSection ? `${contextSection}\n\n${baseReply}` : baseReply,
    responseMode: 'mock',
    modelLabel: t.services.buddyMockLabel,
    deliveryStatus: 'sent',
    retrievedSources: contextResult.sourceRefs,
  };
}
