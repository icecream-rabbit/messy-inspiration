import {
  AiConnectionProfile,
  AiFeatureRouting,
  AppLanguage,
  ArchiveRecord,
  ChatAttachment,
  ChatMessage,
} from '../types/models';
import { getTranslations } from '../i18n/I18nContext';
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
  language: AppLanguage = 'zh-TW'
): AuthorisedArchiveSnippet[] {
  const results: AuthorisedArchiveSnippet[] = [];
  const defaultUserSpeaker = getTranslations(language).archive.detail.speakerUser;

  for (const record of archiveRecords) {
    const access = record.buddyAccess;
    if (!access) continue;

    const sourceMessages = record.editedMessages ?? record.rawMessages;
    const allowedMessages = access.allowWholeConversation
      ? sourceMessages
      : sourceMessages.filter((msg) => Boolean(access.messagePermissions[msg.id]));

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

export function getBuddyPermissionSummary(archiveRecords: ArchiveRecord[]): {
  authorisedRecordCount: number;
  authorisedMessageCount: number;
} {
  const snippets = getAuthorisedArchiveContextForBuddy(archiveRecords);
  const authorisedMessageCount = snippets.reduce(
    (sum, item) => sum + item.messages.length,
    0
  );
  return {
    authorisedRecordCount: snippets.length,
    authorisedMessageCount,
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

export async function generateBuddyResponse(params: {
  userText: string;
  attachments: ChatAttachment[];
  history: ChatMessage[];
  archiveRecords: ArchiveRecord[];
  routing: AiFeatureRouting[];
  profiles: AiConnectionProfile[];
  language?: AppLanguage;
}): Promise<{
  content: string;
  responseMode: 'mock' | 'connected';
  modelLabel: string;
  deliveryStatus: 'sent' | 'queued_offline';
}> {
  assertAiModeAllowed();
  const {
    userText,
    attachments,
    history,
    archiveRecords,
    routing,
    profiles,
    language = 'zh-TW',
  } = params;
  const t = getTranslations(language);
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const availability = checkBuddyConnectionAvailability(routing, profiles, isOnline);
  const authorisedContext = getAuthorisedArchiveContextForBuddy(archiveRecords, language);

  // If a cloud AI API is selected while completely offline, do NOT silently discard the message.
  if (availability.mode === 'connected' && !availability.available && availability.profile) {
    const offlineNoticeByLang: Record<AppLanguage, (name: string) => string> = {
      en: (name) =>
        `Cloud AI (${name}) requires an internet connection and is currently unavailable offline. Your message has been saved locally and can be retried once you reconnect.`,
      'zh-TW': (name) =>
        `雲端 AI（${name}）需要網路連線，目前離線無法傳送。你的訊息已安全保存在本機，恢復連線後可隨時重試。`,
      'zh-CN': (name) =>
        `云端 AI（${name}）需要网络连接，当前离线无法发送。你的消息已安全保存在本地，恢复连接后可随时重试。`,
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
      responseMode: 'mock',
      modelLabel: t.services.buddyMockFallbackLabel,
      deliveryStatus: 'queued_offline',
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
        refPrefix: (title: string) => string;
        refIntro: (text: string) => string;
        sentAttachment: string;
      }
    > = {
      en: {
        sys1: 'You are a creative companion in Messy Inspiration, helping the user explore scattered worldbuilding, characters, and story fragments.',
        sys2: 'Never force the user to fill out forms or tidy up prematurely; support their thinking with gentle, thought-provoking questions and dialogue.',
        refPrefix: (title) => `[Authorised Reference Record: ${title}]`,
        refIntro: (text) =>
          `Below are excerpts from external AI conversations explicitly authorised by the user for read-only context:\n${text}`,
        sentAttachment: '(Sent attachment)',
      },
      'zh-TW': {
        sys1: '你是 Messy Inspiration 的創作夥伴，協助使用者探索零散的世界觀、角色與故事靈感。',
        sys2: '不要強迫使用者填寫表格或過度整理想法，以溫和、具啟發性的提問與對話陪伴思考。請以繁體中文回覆。',
        refPrefix: (title) => `[已授權參考紀錄：${title}]`,
        refIntro: (text) =>
          `以下是使用者明確授權你讀取的外部 AI 對話紀錄片段（僅供參考，不得更動）：\n${text}`,
        sentAttachment: '（傳送了參考附件）',
      },
      'zh-CN': {
        sys1: '你是 Messy Inspiration 的创作伙伴，协助用户探索零散的世界观、角色与故事灵感。',
        sys2: '不要强迫用户填写表格或过早整理想法，以温和、具启发性的提问与对话陪伴思考。请使用简体中文回复。',
        refPrefix: (title) => `[已授权参考记录：${title}]`,
        refIntro: (text) =>
          `以下是用户明确授权你读取的外部 AI 对话记录片段（仅供参考，不可更改）：\n${text}`,
        sentAttachment: '（发送了参考附件）',
      },
      ja: {
        sys1: 'あなたは Messy Inspiration の創作パートナーとして、ユーザーが断片的な世界観・キャラクター・物語のアイデアを探る手助けをします。',
        sys2: 'フォームへの入力や早すぎる整理を強制せず、穏やかで発想を広げる問いかけと対話で思考を支えてください。日本語で応答してください。',
        refPrefix: (title) => `[読み取り許可済み参照記録：${title}]`,
        refIntro: (text) =>
          `以下はユーザーが読み取りを明示的に許可した外部 AI 会話記録の抜粋です（参照専用・変更不可）：\n${text}`,
        sentAttachment: '（添付ファイルを送信）',
      },
      ko: {
        sys1: '당신은 Messy Inspiration의 창작 파트너로서 사용자가 흩어진 세계관, 인물, 이야기 조각을 탐색하도록 돕습니다.',
        sys2: '사용자에게 양식을 채우거나 섣불리 정리하라고 강요하지 말고, 부드럽고 사유를 자극하는 질문과 대화로 함께 생각해 주세요. 한국어로 응답해 주세요.',
        refPrefix: (title) => `[읽기 허용된 참고 기록: ${title}]`,
        refIntro: (text) =>
          `아래는 사용자가 읽기 전용으로 명시적으로 허용한 외부 AI 대화 발췌본입니다(수정 불가):\n${text}`,
        sentAttachment: '(첨부 파일 전송)',
      },
    };

    const pCopy = promptCopyByLang[language] ?? promptCopyByLang['zh-TW'];
    const systemPromptParts = [pCopy.sys1, pCopy.sys2];

    if (authorisedContext.length > 0) {
      const contextText = authorisedContext
        .map((ctx) => {
          const prefix = pCopy.refPrefix(ctx.recordTitle);
          return (
            `${prefix}\n` +
            ctx.messages
              .slice(-6)
              .map((m) => `${m.speaker}: ${m.content}`)
              .join('\n')
          );
        })
        .join('\n\n');
      systemPromptParts.push(pCopy.refIntro(contextText));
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

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: profile.modelIdentifier || 'default',
          messages: apiMessages,
        }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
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
        modelLabel: profile.modelIdentifier || profile.displayName,
        deliveryStatus: 'sent',
      };
    } catch (err) {
      const failFallbackByLang: Record<AppLanguage, string> = {
        en: 'Connection failed',
        'zh-TW': '連線失敗',
        'zh-CN': '连接失败',
        ja: '接続に失敗しました',
        ko: '연결 실패',
      };
      const reason =
        err instanceof Error ? err.message : failFallbackByLang[language] ?? failFallbackByLang['zh-TW'];
      const fallback = generateSimulatedBuddyReply(
        userText,
        attachments,
        history,
        language
      );
      return {
        content: `${t.services.buddyFallbackPrefix(reason)}\n\n${fallback}`,
        responseMode: 'mock',
        modelLabel: t.services.buddyMockFallbackLabel,
        deliveryStatus: 'queued_offline',
      };
    }
  }

  // Mock Mode (Local Simulated Response — always works offline)
  const baseReply = generateSimulatedBuddyReply(
    userText,
    attachments,
    history,
    language
  );
  const contextNoteByLang: Record<AppLanguage, (count: number, titles: string) => string> = {
    en: (count, titles) =>
      `\n\n(Detected ${count} authorised external archive snippet(s): "${titles}". They can be referenced as context when a live model is connected.)`,
    'zh-TW': (count, titles) =>
      `\n\n（偵測到你目前授權了 ${count} 筆外部紀錄片段「${titles}」，未來連接模型或於對話中可作為參考脈絡。）`,
    'zh-CN': (count, titles) =>
      `\n\n（检测到你当前授权了 ${count} 条外部记录片段“${titles}”，未来连接模型或对话中可作为参考脉络。）`,
    ja: (count, titles) =>
      `\n\n（現在 ${count} 件の読み取り許可済み外部記録「${titles}」が利用可能です。実モデル接続時の会話で参照文脈として活用できます。）`,
    ko: (count, titles) =>
      `\n\n(현재 읽기 허용된 외부 기록 ${count}건 「${titles}」이(가) 감지되었습니다. 실제 AI 모델 연결 시 대화 맥락으로 참고할 수 있습니다.)`,
  };
  const joiner = language === 'zh-TW' || language === 'zh-CN' ? '、' : language === 'ja' ? '・' : ', ';
  const contextNote =
    authorisedContext.length > 0 &&
    /紀錄|记录|之前|授權|授权|外部|許可|記録|허용|기록|archive|record|authoris/i.test(userText)
      ? (contextNoteByLang[language] ?? contextNoteByLang['zh-TW'])(
          authorisedContext.length,
          authorisedContext.map((c) => c.recordTitle).join(joiner)
        )
      : '';

  return {
    content: `${baseReply}${contextNote}`,
    responseMode: 'mock',
    modelLabel: t.services.buddyMockLabel,
    deliveryStatus: 'sent',
  };
}
