import {
  AiConnectionProfile,
  AiFeatureRouting,
  ArchiveRecord,
  ChatAttachment,
  ChatMessage,
} from '../types/models';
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
  archiveRecords: ArchiveRecord[]
): AuthorisedArchiveSnippet[] {
  const results: AuthorisedArchiveSnippet[] = [];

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
          speaker: m.speakerName ?? (m.role === 'user' ? '使用者' : 'AI'),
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

export async function generateBuddyResponse(params: {
  userText: string;
  attachments: ChatAttachment[];
  history: ChatMessage[];
  archiveRecords: ArchiveRecord[];
  routing: AiFeatureRouting[];
  profiles: AiConnectionProfile[];
}): Promise<{
  content: string;
  responseMode: 'mock' | 'connected';
  modelLabel: string;
}> {
  const { userText, attachments, history, archiveRecords, routing, profiles } =
    params;
  const resolved = resolveBuddyConnectionMode(routing, profiles);
  const authorisedContext = getAuthorisedArchiveContextForBuddy(archiveRecords);

  if (resolved.mode === 'connected' && resolved.profile) {
    const profile = resolved.profile;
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

    const systemPromptParts = [
      '你是 Messy Inspiration 的創作夥伴，協助使用者探索零散的世界觀、角色與故事靈感。',
      '不要強迫使用者填寫表格或過度整理想法，以溫和、具啟發性的提問與對話陪伴思考。',
    ];

    if (authorisedContext.length > 0) {
      const contextText = authorisedContext
        .map(
          (ctx) =>
            `[已授權參考紀錄：${ctx.recordTitle}]\n` +
            ctx.messages
              .slice(-6)
              .map((m) => `${m.speaker}: ${m.content}`)
              .join('\n')
        )
        .join('\n\n');
      systemPromptParts.push(
        `以下是使用者明確授權你讀取的外部 AI 對話紀錄片段（僅供參考，不得更動）：\n${contextText}`
      );
    }

    const apiMessages = [
      { role: 'system', content: systemPromptParts.join('\n\n') },
      ...history.slice(-12).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: 'user', content: userText || '（傳送了參考附件）' },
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
        throw new Error('模型未回傳文字內容');
      }

      return {
        content: reply,
        responseMode: 'connected',
        modelLabel: profile.modelIdentifier || profile.displayName,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : '連線失敗';
      const fallback = generateSimulatedBuddyReply(userText, attachments, history);
      return {
        content:
          `【已連接模式連線失敗（${reason}），以下改由模擬模式提供替代回覆】\n\n` +
          fallback,
        responseMode: 'mock',
        modelLabel: 'Mock Mode（連線異常備援）',
      };
    }
  }

  // Mock Mode (Local Simulated Response)
  const baseReply = generateSimulatedBuddyReply(userText, attachments, history);
  const contextNote =
    authorisedContext.length > 0 &&
    /紀錄|之前|授權|外部|archive/i.test(userText)
      ? `\n\n（偵測到你目前授權了 ${authorisedContext.length} 筆外部紀錄片段「${authorisedContext
          .map((c) => c.recordTitle)
          .join('、')}」，未來連接模型或於對話中可作為參考脈絡。）`
      : '';

  return {
    content: `${baseReply}${contextNote}`,
    responseMode: 'mock',
    modelLabel: '模擬模式（本地創作夥伴）',
  };
}
