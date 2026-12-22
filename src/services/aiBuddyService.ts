import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiModelErrorCategory,
  AiTimeoutConfig,
  AppLanguage,
  ArchiveRecord,
  BuddyContextSourceRef,
  BuddyRequestProgress,
  CanvasItem,
  ChatAttachment,
  ChatMessage,
  ChatThread,
  CreativeCanvasDoc,
  MessageAnnotation,
  MessySpaceDoc,
  ResearchRecord,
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
import { executeChatCompletionRequest } from './localModelClient';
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
    researchRecords?: ResearchRecord[];
  }
): {
  authorisedRecordCount: number;
  authorisedMessageCount: number;
  authorisedCanvasItemCount: number;
  authorisedCreativeCanvasCount: number;
  authorisedAnnotationCount: number;
  authorisedResearchCount: number;
  totalAuthorisedUnits: number;
} {
  const counts = getAuthorisedWorkspaceCounts({
    buddyId: extra?.buddyId ?? DEFAULT_BUDDY_ID,
    canvasItems: extra?.canvasItems,
    creativeCanvases: extra?.creativeCanvases,
    archiveRecords,
    chatThreads: extra?.chatThreads,
    messageAnnotations: extra?.messageAnnotations,
    researchRecords: extra?.researchRecords,
  });
  return {
    authorisedRecordCount: counts.archiveConversations,
    authorisedMessageCount: counts.archiveMessages,
    authorisedCanvasItemCount: counts.messySpaceItems,
    authorisedCreativeCanvasCount: counts.creativeCanvases,
    authorisedAnnotationCount: counts.authorisedAnnotations,
    authorisedResearchCount: counts.researchRecords,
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

function formatBuddyModelErrorMessage(params: {
  language: AppLanguage;
  category: AiModelErrorCategory;
  model: string;
  timedOutAfterMs?: number;
  httpStatus?: number;
}): string {
  const { language, category, model, timedOutAfterMs, httpStatus } = params;
  const secs = timedOutAfterMs ? `${Math.round(timedOutAfterMs / 1000)}s` : '';
  const zhSecs = timedOutAfterMs ? `${Math.round(timedOutAfterMs / 1000)} 秒` : '';
  const jaSecs = timedOutAfterMs ? `${Math.round(timedOutAfterMs / 1000)}秒` : '';
  const koSecs = timedOutAfterMs ? `${Math.round(timedOutAfterMs / 1000)}초` : '';
  const statusLabel = httpStatus ? `HTTP ${httpStatus}` : '';

  const messages: Record<AppLanguage, Record<AiModelErrorCategory, string>> = {
    en: {
      ollama_unreachable:
        'Could not reach your local model server (Ollama / LM Studio). Confirm it is running and allows requests from this browser, then retry.',
      network_error:
        'Network error while contacting the model endpoint. Check the endpoint URL and connection status, then retry.',
      model_unavailable:
        `The selected model ("${model}") is not available on the server. Confirm it is pulled/loaded in Settings → AI Connections, then retry.`,
      model_unsupported:
        `The selected model ("${model}") does not support chat generation (for example, it is an embedding-only model). Open Settings → AI Connections and choose a chat-capable model.`,
      model_loading_timeout:
        `Timed out while the model ("${model}") was still loading into memory${secs ? ` (${secs})` : ''}. Larger models or switching models can take longer on the first run—retry once loading finishes.`,
      first_response_timeout:
        `Model ("${model}") appeared loaded in memory, but no initial response arrived within ${secs || 'the timeout window'}. It may be evaluating the prompt, competing with another active request/model, queued internally, or stalled. Check the diagnostic summary below and retry when ready.`,
      request_queued_timeout:
        `Timed out while waiting in the model server queue${secs ? ` (${secs})` : ''}. Another browser or request may be using the local server—wait for it to finish and retry.`,
      generation_stalled:
        `The model accepted the request ("${model}") but stopped before sending any output${secs ? ` (${secs})` : ''}. Retry or switch to another model.`,
      generation_timeout:
        `Request timed out${secs ? ` after ${secs}` : ''} while waiting for "${model}". Check whether the local model server is busy or still generating, then retry.`,
      request_cancelled: 'Generation was cancelled.',
      invalid_response:
        `Received an incomplete or unsupported response from "${model}" (for example, reasoning ended without a final reply). Try retrying or switching models.`,
      empty_response:
        `The model ("${model}") returned an empty reply. Retry your message or check the selected model.`,
      insufficient_resources:
        `The local model server reported insufficient memory or resources while running "${model}". Try closing other model sessions or switching to a smaller model.`,
      runtime_error:
        'A browser runtime error occurred while processing the model response. Check the diagnostic details below before retrying.',
      http_error:
        `The model server returned an error${statusLabel ? ` (${statusLabel})` : ''}. Check the server status and endpoint settings, then retry.`,
      missing_model:
        'No model is selected for this connection yet. Open Settings → AI Connections to choose a model from your endpoint, then retry.',
      offline_cloud:
        'The selected cloud AI connection requires an internet connection. Your message is saved locally and can be retried when online.',
    },
    'zh-TW': {
      ollama_unreachable:
        '無法連線到本機模型服務（Ollama / LM Studio）。請確認服務正在執行且允許瀏覽器連線後再重試。',
      network_error:
        '連線到模型端點時發生網路錯誤。請確認端點網址與網路狀態後再重試。',
      model_unavailable:
        `模型伺服器找不到所選模型「${model}」。請在「設定 → AI 連線設定」確認模型已安裝並重新選擇。`,
      model_unsupported:
        `所選模型「${model}」不支援對話生成（例如它是僅供向量嵌入使用的 Embedding 模型）。請前往「設定 → AI 連線設定」改選支援對話的模型。`,
      model_loading_timeout:
        `等待模型「${model}」載入記憶體逾時${zhSecs ? `（${zhSecs}）` : ''}。首次載入或切換模型可能需要較久時間，請待載入完成後再重試。`,
      first_response_timeout:
        `模型「${model}」已顯示載入於記憶體中，但在${zhSecs || '等待期間'}內仍未收到任何初始回應。可能原因包括正在處理提示詞（prefill／推理）、與其他模型或請求競爭資源、伺服器內部排隊或卡住。可展開下方診斷資訊確認，稍後再重試。`,
      request_queued_timeout:
        `請求在模型伺服器佇列中等待逾時${zhSecs ? `（${zhSecs}）` : ''}。可能有其他瀏覽器或請求正在佔用本機模型，請稍候再重試。`,
      generation_stalled:
        `模型「${model}」已接收請求，但在${zhSecs || '等待期間'}內未產生任何輸出。請重試或改用其他模型。`,
      generation_timeout:
        `等待模型「${model}」回應逾時${zhSecs ? `（超過 ${zhSecs}）` : ''}。請確認本機模型服務是否忙碌或仍在運算中，然後再重試。`,
      request_cancelled: '已取消此次生成。',
      invalid_response:
        `模型「${model}」回傳的內容格式不完整或無法解析（例如思考流程結束但未輸出最終回覆）。請重試或切換模型。`,
      empty_response:
        `模型「${model}」回傳空白內容。請重試或檢查所選模型狀態。`,
      insufficient_resources:
        `本機模型服務執行「${model}」時回報記憶體或資源不足。請先結束其他佔用資源的對話或改用較小的模型。`,
      runtime_error:
        '處理模型回應時發生瀏覽器執行階段錯誤（Runtime Error）。可展開下方診斷資訊確認細節後再重試。',
      http_error:
        `模型伺服器回傳錯誤${statusLabel ? `（${statusLabel}）` : ''}。請檢查服務狀態與端點設定後再重試。`,
      missing_model:
        '尚未為此連線選擇預設模型。請前往「設定 → AI 連線設定」從下拉選單選擇模型後再重試。',
      offline_cloud:
        '目前選擇的雲端 AI 連線需要網路連線。你的訊息已保存在本機，恢復連線後可重試。',
    },
    'zh-CN': {
      ollama_unreachable:
        '无法连接到本地模型服务（Ollama / LM Studio）。请确认服务正在运行且允许浏览器访问后再重试。',
      network_error:
        '连接到模型端点时发生网络错误。请确认端点地址与网络状态后再重试。',
      model_unavailable:
        `模型服务器未找到所选模型“${model}”。请在“设置 → AI 连接设置”确认模型已安装并重新选择。`,
      model_unsupported:
        `所选模型“${model}”不支持对话生成（例如它是仅用于向量嵌入的 Embedding 模型）。请前往“设置 → AI 连接设置”改选支持对话的模型。`,
      model_loading_timeout:
        `等待模型“${model}”加载到内存超时${zhSecs ? `（${zhSecs}）` : ''}。首次加载或切换模型可能需要更久，请待加载完成后再重试。`,
      first_response_timeout:
        `模型“${model}”已显示加载在内存中，但在${zhSecs || '等待期间'}内仍未收到初始响应。可能正在处理提示词、与其他模型或请求竞争资源、服务器内部排队或卡住。可展开下方诊断信息确认后再重试。`,
      request_queued_timeout:
        `请求在模型服务器队列中等待超时${zhSecs ? `（${zhSecs}）` : ''}。可能有其他浏览器或请求正在占用本地模型，请稍后再重试。`,
      generation_stalled:
        `模型“${model}”已接收请求，但在${zhSecs || '等待期间'}内未产生任何输出。请重试或更换其他模型。`,
      generation_timeout:
        `等待模型“${model}”响应超时${zhSecs ? `（超过 ${zhSecs}）` : ''}。请确认本地模型服务是否忙碌或仍在生成中，然后再重试。`,
      request_cancelled: '已取消本次生成。',
      invalid_response:
        `模型“${model}”返回的响应格式不完整或不受支持（例如推理结束但未输出最终回复）。请重试或切换模型。`,
      empty_response:
        `模型“${model}”返回了空内容。请重试或检查所选模型状态。`,
      insufficient_resources:
        `本地模型服务运行“${model}”时报告内存或资源不足。请先关闭其他占用资源的会话或改用更小的模型。`,
      runtime_error:
        '处理模型响应时发生浏览器运行时错误（Runtime Error）。可展开下方诊断信息确认细节后再重试。',
      http_error:
        `模型服务器返回错误${statusLabel ? `（${statusLabel}）` : ''}。请检查服务状态与端点设置后再重试。`,
      missing_model:
        '尚未为此连接选择默认模型。请前往“设置 → AI 连接设置”从下拉菜单选择模型后再重试。',
      offline_cloud:
        '当前选择的云端 AI 连接需要网络。你的消息已保存在本地，恢复连接后可重试。',
    },
    ja: {
      ollama_unreachable:
        'ローカルモデルサーバー（Ollama / LM Studio）に接続できませんでした。起動状態とブラウザからの接続許可を確認して再試行してください。',
      network_error:
        'モデルエンドポイントへの接続中にネットワークエラーが発生しました。URL と接続状態を確認してください。',
      model_unavailable:
        `選択されたモデル「${model}」がサーバーに見つかりません。「設定 → AI 接続設定」でモデルを確認してください。`,
      model_unsupported:
        `選択されたモデル「${model}」はチャット生成に非対応です（埋め込み専用モデルなど）。「設定 → AI 接続設定」でチャット対応モデルを選択してください。`,
      model_loading_timeout:
        `モデル「${model}」の読み込み待ちがタイムアウトしました${jaSecs ? `（${jaSecs}）` : ''}。初回ロードや切り替えには時間がかかることがあります。`,
      first_response_timeout:
        `モデル「${model}」はメモリ上に読み込まれていますが、${jaSecs || '制限時間'}以内に初期応答が届きませんでした。プロンプト処理中、他モデル・リクエストとの競合、内部キュー待ち、または停止状態の可能性があります。診断情報を確認して再試行してください。`,
      request_queued_timeout:
        `モデルサーバーの待機キューでタイムアウトしました${jaSecs ? `（${jaSecs}）` : ''}。別のブラウザやリクエストが処理中の可能性があります。`,
      generation_stalled:
        `モデル「${model}」はリクエストを受信しましたが、${jaSecs || '一定時間'}出力がありませんでした。再試行するかモデルを切り替えてください。`,
      generation_timeout:
        `モデル「${model}」の応答がタイムアウトしました${jaSecs ? `（${jaSecs}）` : ''}。サーバーの負荷や生成状況を確認して再試行してください。`,
      request_cancelled: '生成をキャンセルしました。',
      invalid_response:
        `モデル「${model}」から不完全または非対応の応答を受信しました。再試行するかモデルを切り替えてください。`,
      empty_response:
        `モデル「${model}」が空の応答を返しました。再試行するかモデルの状態を確認してください。`,
      insufficient_resources:
        `「${model}」の実行中にメモリまたはリソース不足が報告されました。他のセッションを閉じるか、小さいモデルをお試しください。`,
      runtime_error:
        'モデル応答の処理中にブラウザのランタイムエラーが発生しました。下の診断情報を確認してから再試行してください。',
      http_error:
        `モデルサーバーがエラーを返しました${statusLabel ? `（${statusLabel}）` : ''}。サーバー状態と設定を確認して再試行してください。`,
      missing_model:
        'この接続のモデルがまだ選択されていません。「設定 → AI 接続設定」でモデルを選択してから再試行してください。',
      offline_cloud:
        '選択したクラウド AI はインターネット接続が必要です。メッセージはローカルに保存されています。',
    },
    ko: {
      ollama_unreachable:
        '로컬 모델 서버(Ollama / LM Studio)에 연결할 수 없습니다. 서버가 실행 중이며 브라우저 접근이 허용되어 있는지 확인해 주세요.',
      network_error:
        '모델 엔드포인트 연결 중 네트워크 오류가 발생했습니다. URL과 연결 상태를 확인해 주세요.',
      model_unavailable:
        `선택한 모델("${model}")을 서버에서 찾을 수 없습니다. 설정 → AI 연결 설정에서 설치된 모델을 선택해 주세요.`,
      model_unsupported:
        `선택한 모델("${model}")은 채팅 생성을 지원하지 않습니다(예: 임베딩 전용 모델). 설정 → AI 연결 설정에서 채팅 지원 모델을 선택해 주세요.`,
      model_loading_timeout:
        `모델("${model}")을 메모리에 불러오는 중 시간이 초과되었습니다${koSecs ? ` (${koSecs})` : ''}. 첫 실행이나 모델 전환 시 시간이 더 걸릴 수 있습니다.`,
      first_response_timeout:
        `모델("${model}")이 메모리에 로드된 것으로 보이지만 ${koSecs || '제한 시간'} 내에 첫 응답이 도착하지 않았습니다. 프롬프트 처리, 다른 모델/요청과의 경합, 내부 대기 또는 지연 상태일 수 있습니다. 아래 진단 정보를 확인 후 다시 시도해 주세요.`,
      request_queued_timeout:
        `모델 서버 대기열에서 대기 시간이 초과되었습니다${koSecs ? ` (${koSecs})` : ''}. 다른 브라우저나 요청이 로컬 모델을 사용 중일 수 있습니다.`,
      generation_stalled:
        `모델("${model}")이 요청을 받았지만 ${koSecs || '일정 시간'} 동안 출력이 없었습니다. 다시 시도하거나 다른 모델을 선택해 주세요.`,
      generation_timeout:
        `모델("${model}") 응답 대기 시간이 초과되었습니다${koSecs ? ` (${koSecs})` : ''}. 로컬 모델 서버 상태를 확인한 후 다시 시도해 주세요.`,
      request_cancelled: '생성이 취소되었습니다.',
      invalid_response:
        `모델("${model}")에서 불완전하거나 지원되지 않는 응답을 받았습니다. 다시 시도하거나 모델을 변경해 주세요.`,
      empty_response:
        `모델("${model}")이 빈 응답을 반환했습니다. 다시 시도하거나 모델 상태를 확인해 주세요.`,
      insufficient_resources:
        `"${model}" 실행 중 메모리 또는 리소스가 부족하다는 오류가 보고되었습니다. 다른 세션을 닫거나 더 작은 모델을 사용해 주세요.`,
      runtime_error:
        '모델 응답 처리 중 브라우저 런타임 오류가 발생했습니다. 아래 진단 정보를 확인한 뒤 다시 시도해 주세요.',
      http_error:
        `모델 서버에서 오류가 반환되었습니다${statusLabel ? ` (${statusLabel})` : ''}. 서버 상태와 설정을 확인해 주세요.`,
      missing_model:
        '이 연결에 대한 모델이 아직 선택되지 않았습니다. 설정 → AI 연결 설정에서 모델을 선택한 후 다시 시도해 주세요.',
      offline_cloud:
        '선택한 클라우드 AI는 인터넷 연결이 필요합니다. 메시지는 로컬에 저장되어 있습니다.',
    },
  };

  return (messages[language] ?? messages['zh-TW'])[category];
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
  researchRecords?: ResearchRecord[];
  activeThreadId?: string;
  buddyId?: string;
  routing: AiFeatureRouting[];
  profiles: AiConnectionProfile[];
  language?: AppLanguage;
  timeoutMs?: number;
  timeoutConfig?: AiTimeoutConfig;
  onProgress?: (progress: BuddyRequestProgress) => void;
  signal?: AbortSignal;
}): Promise<{
  content: string;
  responseMode: 'mock' | 'connected';
  modelLabel: string;
  deliveryStatus: 'sent' | 'queued_offline' | 'failed_offline';
  retrievedSources: BuddyContextSourceRef[];
  isError?: boolean;
  errorReason?: string;
  errorCategory?: AiModelErrorCategory;
  diagnosticSummary?: string;
  requestId?: string;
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
    researchRecords = [],
    activeThreadId,
    buddyId: explicitBuddyId,
    routing,
    profiles,
    language = 'zh-TW',
    timeoutMs,
    timeoutConfig,
    onProgress,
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
    researchRecords,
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
        sys1: '你是 Messy Inspiration 的创作伙伴，协助用户探索零散的世界观、角色与故事灵感。',
        sys2: '不要强迫用户填写表格或过度整理想法，以温和、具启发性的提问与对话陪伴思考。请严格区分“原始消息”与“用户注记”，并优先采用现行设定；若来源或注记标为过时或错误，不可将其当成现行事实。',
        sentAttachment: '（发送了参考附件）',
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
      const reason = formatBuddyModelErrorMessage({
        language,
        category: 'missing_model',
        model: '',
      });
      return {
        content: reason,
        responseMode: 'connected',
        modelLabel: profile.displayName,
        deliveryStatus: 'failed_offline',
        retrievedSources: contextResult.sourceRefs,
        isError: true,
        errorReason: reason,
        errorCategory: 'missing_model',
      };
    }

    const execRes = await executeChatCompletionRequest({
      endpointUrl: profile.endpointUrl,
      apiKeySecret: profile.apiKeySecret,
      model: chosenModel,
      messages: apiMessages,
      isLocalModel: availability.isLocalModel,
      timeoutConfig: timeoutConfig ?? profile.timeoutConfig,
      legacyTimeoutMs: timeoutMs,
      signal: externalSignal,
      onProgress,
    });

    if (execRes.ok) {
      return {
        content: execRes.content,
        responseMode: 'connected',
        modelLabel: chosenModel,
        deliveryStatus: 'sent',
        retrievedSources: contextResult.sourceRefs,
        requestId: execRes.requestId,
      };
    }

    if (execRes.errorCategory === 'request_cancelled' && externalSignal?.aborted) {
      const abortErr = new Error('Request cancelled');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    const formattedReason = formatBuddyModelErrorMessage({
      language,
      category: execRes.errorCategory,
      model: chosenModel,
      timedOutAfterMs: execRes.timedOutAfterMs,
      httpStatus: execRes.httpStatus,
    });

    return {
      content: formattedReason,
      responseMode: 'connected',
      modelLabel: chosenModel,
      deliveryStatus: 'failed_offline',
      retrievedSources: contextResult.sourceRefs,
      isError: true,
      errorReason: execRes.rawDetail,
      errorCategory: execRes.errorCategory,
      diagnosticSummary: execRes.diagnosticSummary,
      requestId: execRes.requestId,
    };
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
