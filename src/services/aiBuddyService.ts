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
  const defaultUserSpeaker = language === 'en' ? 'User' : '使用者';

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
    const notice =
      language === 'en'
        ? `Cloud AI (${availability.profile.displayName}) requires an internet connection and is currently unavailable offline. Your message has been saved locally and can be retried once you reconnect.`
        : `雲端 AI（${availability.profile.displayName}）需要網路連線，目前離線無法傳送。你的訊息已安全保存在本機，恢復連線後可隨時重試。`;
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

    const systemPromptParts =
      language === 'en'
        ? [
            'You are a creative companion in Messy Inspiration, helping the user explore scattered worldbuilding, characters, and story fragments.',
            'Never force the user to fill out forms or tidy up prematurely; support their thinking with gentle, thought-provoking questions and dialogue.',
          ]
        : [
            '你是 Messy Inspiration 的創作夥伴，協助使用者探索零散的世界觀、角色與故事靈感。',
            '不要強迫使用者填寫表格或過度整理想法，以溫和、具啟發性的提問與對話陪伴思考。',
          ];

    if (authorisedContext.length > 0) {
      const contextText = authorisedContext
        .map((ctx) => {
          const prefix =
            language === 'en'
              ? `[Authorised Reference Record: ${ctx.recordTitle}]`
              : `[已授權參考紀錄：${ctx.recordTitle}]`;
          return (
            `${prefix}\n` +
            ctx.messages
              .slice(-6)
              .map((m) => `${m.speaker}: ${m.content}`)
              .join('\n')
          );
        })
        .join('\n\n');
      systemPromptParts.push(
        language === 'en'
          ? `Below are excerpts from external AI conversations explicitly authorised by the user for read-only context:\n${contextText}`
          : `以下是使用者明確授權你讀取的外部 AI 對話紀錄片段（僅供參考，不得更動）：\n${contextText}`
      );
    }

    const apiMessages = [
      { role: 'system', content: systemPromptParts.join('\n\n') },
      ...history.slice(-12).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      {
        role: 'user',
        content: userText || (language === 'en' ? '(Sent attachment)' : '（傳送了參考附件）'),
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
      const reason =
        err instanceof Error ? err.message : language === 'en' ? 'Connection failed' : '連線失敗';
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
  const contextNote =
    authorisedContext.length > 0 &&
    /紀錄|之前|授權|外部|archive|record|authoris/i.test(userText)
      ? language === 'en'
        ? `\n\n(Detected ${authorisedContext.length} authorised external archive snippet(s): "${authorisedContext
            .map((c) => c.recordTitle)
            .join(', ')}". They can be referenced as context when a live model is connected.)`
        : `\n\n（偵測到你目前授權了 ${authorisedContext.length} 筆外部紀錄片段「${authorisedContext
            .map((c) => c.recordTitle)
            .join('、')}」，未來連接模型或於對話中可作為參考脈絡。）`
      : '';

  return {
    content: `${baseReply}${contextNote}`,
    responseMode: 'mock',
    modelLabel: t.services.buddyMockLabel,
    deliveryStatus: 'sent',
  };
}
