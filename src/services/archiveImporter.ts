import {
  AppLanguage,
  ArchiveMessage,
  ArchiveRecord,
  ExternalAiPlatform,
} from '../types/models';
import { getTranslations } from '../i18n/I18nContext';
import {
  ArchiveContainerProjectContext,
  buildRawJsonSnapshot,
  extractContainerProjectContext,
  extractSourceProjectFromRawJson,
} from './archiveProjectResolver';

export function getExternalPlatformLabels(
  language: AppLanguage = 'zh-TW'
): Record<ExternalAiPlatform, string> {
  return getTranslations(language).archive.platforms;
}

export const EXTERNAL_PLATFORM_LABELS: Record<ExternalAiPlatform, string> =
  getExternalPlatformLabels('zh-TW');

interface ParsedImportResult {
  records: ArchiveRecord[];
  warnings: string[];
}

function makeMessageId(index: number): string {
  return `ext_msg_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`;
}

function makeRecordId(seedHint?: string): string {
  const clean = seedHint
    ? seedHint.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)
    : '';
  return `ext_arch_${clean ? `${clean}_` : ''}${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

function normalizeRole(rawRole: unknown): 'user' | 'assistant' | 'system' {
  const r = String(rawRole ?? '').toLowerCase();
  if (r === 'user' || r === 'human' || r === 'creator' || r === 'prompt') {
    return 'user';
  }
  if (r === 'system') return 'system';
  return 'assistant';
}

function toTimestampMs(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val < 10_000_000_000 ? Math.round(val * 1000) : Math.round(val);
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallback;
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') {
          const obj = part as Record<string, unknown>;
          if (typeof obj.text === 'string') return obj.text;
          if (typeof obj.content === 'string') return obj.content;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (content && typeof content === 'object') {
    const obj = content as Record<string, unknown>;
    if (Array.isArray(obj.parts)) {
      return extractTextFromContent(obj.parts);
    }
    if (typeof obj.text === 'string') return obj.text;
  }
  return '';
}

function parseChatGptConversation(
  conv: Record<string, unknown>,
  platformHint: ExternalAiPlatform,
  language: AppLanguage = 'zh-TW',
  containerContext?: ArchiveContainerProjectContext
): ArchiveRecord | null {
  const mapping = conv.mapping as Record<string, Record<string, unknown>> | undefined;
  if (!mapping || typeof mapping !== 'object') return null;

  const platformLabels = getExternalPlatformLabels(language);
  const nodes = Object.values(mapping);
  const messages: ArchiveMessage[] = [];
  const baseTime = toTimestampMs(conv.create_time, Date.now());

  nodes.forEach((node, idx) => {
    const msg = node.message as Record<string, unknown> | undefined;
    if (!msg) return;
    const author = (msg.author as Record<string, unknown> | undefined)?.role;
    const role = normalizeRole(author);
    if (role === 'system') return;

    const text = extractTextFromContent(msg.content);
    if (!text.trim()) return;

    messages.push({
      id: typeof msg.id === 'string' ? msg.id : makeMessageId(idx),
      role,
      speakerName:
        role === 'user'
          ? getTranslations(language).archive.detail.speakerUser
          : platformLabels[platformHint],
      content: text,
      timestamp: toTimestampMs(msg.create_time, baseTime + idx * 1000),
    });
  });

  messages.sort((a, b) => a.timestamp - b.timestamp);
  if (messages.length === 0) return null;

  const defaultChatGptTitles: Record<AppLanguage, string> = {
    en: 'Imported ChatGPT Conversation',
    'zh-TW': '匯入的 ChatGPT 對話',
    'zh-CN': '导入的 ChatGPT 对话',
    ja: 'インポートされた ChatGPT 会話',
    ko: '가져온 ChatGPT 대화',
  };
  const now = Date.now();
  const title =
    typeof conv.title === 'string' && conv.title.trim()
      ? conv.title.trim()
      : defaultChatGptTitles[language] ?? defaultChatGptTitles['zh-TW'];

  const resolvedPlatform: ExternalAiPlatform =
    platformHint === 'other' ? 'chatgpt' : platformHint;
  const sourceConversationId =
    typeof conv.id === 'string'
      ? conv.id
      : typeof conv.conversation_id === 'string'
        ? conv.conversation_id
        : undefined;
  const sourceProject = extractSourceProjectFromRawJson(
    conv,
    resolvedPlatform,
    containerContext
  );
  const raw_json = buildRawJsonSnapshot(conv, containerContext?.defaultProject);

  return {
    id: makeRecordId(sourceConversationId),
    schemaVersion: 2,
    title,
    createdAt: baseTime,
    updatedAt: toTimestampMs(conv.update_time, now),
    importedAt: now,
    sourcePlatform: resolvedPlatform,
    originalFormat: 'json',
    origin: 'imported',
    isStarred: false,
    isArchived: false,
    sourceConversationId,
    sourceProject,
    raw_json,
    providerMeta: {
      category: 'commercial_api',
      providerName: platformLabels[resolvedPlatform],
      modelLabel:
        typeof conv.default_model_slug === 'string'
          ? conv.default_model_slug
          : 'ChatGPT Export',
    },
    rawMessages: messages,
    readPermissions: {},
    buddyAccess: {
      allowWholeConversation: false,
      messagePermissions: {},
    },
  };
}

function parseGenericJsonConversation(
  obj: Record<string, unknown>,
  fallbackTitle: string,
  platform: ExternalAiPlatform,
  language: AppLanguage = 'zh-TW',
  containerContext?: ArchiveContainerProjectContext
): ArchiveRecord | null {
  if (obj.mapping && typeof obj.mapping === 'object') {
    return parseChatGptConversation(obj, platform, language, containerContext);
  }

  const rawList =
    (Array.isArray(obj.chat_messages) && obj.chat_messages) ||
    (Array.isArray(obj.messages) && obj.messages) ||
    (Array.isArray(obj.conversation) && obj.conversation) ||
    (Array.isArray(obj.turns) && obj.turns) ||
    (Array.isArray(obj.contents) && obj.contents) ||
    null;

  if (!rawList) return null;

  const platformLabels = getExternalPlatformLabels(language);
  const baseTime = toTimestampMs(
    obj.created_at ?? obj.createdAt ?? obj.create_time,
    Date.now()
  );

  const messages: ArchiveMessage[] = [];

  rawList.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const item = entry as Record<string, unknown>;
    const role = normalizeRole(item.role ?? item.sender ?? item.author);
    const text = extractTextFromContent(
      item.text ?? item.content ?? item.parts ?? item.message
    );
    if (!text.trim()) return;

    messages.push({
      id: typeof item.id === 'string' ? item.id : makeMessageId(idx),
      role,
      speakerName:
        typeof item.speakerName === 'string'
          ? item.speakerName
          : role === 'user'
            ? getTranslations(language).archive.detail.speakerUser
            : platformLabels[platform],
      content: text,
      timestamp: toTimestampMs(
        item.created_at ?? item.timestamp ?? item.createdAt,
        baseTime + idx * 1000
      ),
    });
  });

  if (messages.length === 0) return null;

  const title =
    (typeof obj.name === 'string' && obj.name.trim()) ||
    (typeof obj.title === 'string' && obj.title.trim()) ||
    fallbackTitle;

  const now = Date.now();
  const sourceConversationId =
    typeof obj.uuid === 'string'
      ? obj.uuid
      : typeof obj.id === 'string'
        ? obj.id
        : undefined;
  const sourceProject = extractSourceProjectFromRawJson(
    obj,
    platform,
    containerContext
  );
  const raw_json = buildRawJsonSnapshot(obj, containerContext?.defaultProject);

  return {
    id: makeRecordId(sourceConversationId),
    schemaVersion: 2,
    title,
    createdAt: baseTime,
    updatedAt: now,
    importedAt: now,
    sourcePlatform: platform,
    originalFormat: 'json',
    origin: 'imported',
    isStarred: false,
    isArchived: false,
    sourceConversationId,
    sourceProject,
    raw_json,
    providerMeta: {
      category: 'commercial_api',
      providerName: platformLabels[platform],
      modelLabel:
        typeof obj.model === 'string'
          ? obj.model
          : `${platformLabels[platform]} Export`,
    },
    rawMessages: messages,
    readPermissions: {},
    buddyAccess: {
      allowWholeConversation: false,
      messagePermissions: {},
    },
  };
}

export function parsePlainTextTranscript(
  rawText: string,
  title: string,
  platform: ExternalAiPlatform,
  language: AppLanguage = 'zh-TW'
): ArchiveRecord {
  const platformLabels = getExternalPlatformLabels(language);
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const speakerRegex =
    /^(User|Human|You|Me|使用者|用户|你|ユーザー|あなた|사용자|나|Assistant|AI|ChatGPT|Claude|Gemini|Perplexity|Model|模型|助手|アシスタント|어시스턴트)\s*[:：]\s*(.*)$/i;

  const messages: ArchiveMessage[] = [];
  let currentRole: 'user' | 'assistant' = 'user';
  let currentSpeaker = getTranslations(language).archive.detail.speakerUser;
  let buffer: string[] = [];
  const baseTime = Date.now();

  const flush = () => {
    const content = buffer.join('\n').trim();
    if (!content) return;
    messages.push({
      id: makeMessageId(messages.length),
      role: currentRole,
      speakerName: currentSpeaker,
      content,
      timestamp: baseTime + messages.length * 1000,
    });
    buffer = [];
  };

  for (const line of lines) {
    const match = line.match(speakerRegex);
    if (match) {
      flush();
      const rawSpeaker = match[1];
      const lower = rawSpeaker.toLowerCase();
      if (['user', 'human', 'you', 'me', '使用者', '用户', '你', 'ユーザー', 'あなた', '사용자', '나'].includes(lower)) {
        currentRole = 'user';
        currentSpeaker = rawSpeaker;
      } else {
        currentRole = 'assistant';
        currentSpeaker = rawSpeaker;
      }
      if (match[2]) buffer.push(match[2]);
    } else {
      buffer.push(line);
    }
  }
  flush();

  if (messages.length === 0 && rawText.trim()) {
    messages.push({
      id: makeMessageId(0),
      role: 'assistant',
      speakerName: platformLabels[platform],
      content: rawText.trim(),
      timestamp: baseTime,
    });
  }

  const now = Date.now();
  const txtTitleFallback: Record<AppLanguage, (p: string) => string> = {
    en: (p) => `Imported ${p} Transcript`,
    'zh-TW': (p) => `匯入的 ${p} 文字紀錄`,
    'zh-CN': (p) => `导入的 ${p} 文本记录`,
    ja: (p) => `インポートされた ${p} テキスト記録`,
    ko: (p) => `가져온 ${p} 텍스트 기록`,
  };
  return {
    id: makeRecordId(),
    schemaVersion: 2,
    title:
      title.trim() ||
      (txtTitleFallback[language] ?? txtTitleFallback['zh-TW'])(platformLabels[platform]),
    createdAt: now,
    updatedAt: now,
    importedAt: now,
    sourcePlatform: platform,
    originalFormat: 'txt',
    origin: 'imported',
    isStarred: false,
    isArchived: false,
    providerMeta: {
      category: 'commercial_api',
      providerName: platformLabels[platform],
      modelLabel: 'TXT Transcript Import',
    },
    rawMessages: messages,
    readPermissions: {},
    buddyAccess: {
      allowWholeConversation: false,
      messagePermissions: {},
    },
  };
}

export function parseExternalAiImportText(
  text: string,
  fileName: string,
  platform: ExternalAiPlatform,
  language: AppLanguage = 'zh-TW'
): ParsedImportResult {
  const fileFallbackByLang: Record<AppLanguage, string> = {
    en: 'Imported Conversation',
    'zh-TW': '匯入對話',
    'zh-CN': '导入对话',
    ja: 'インポートした会話',
    ko: '가져온 대화',
  };
  const baseTitle =
    fileName.replace(/\.(json|txt|md)$/i, '') ||
    (fileFallbackByLang[language] ?? fileFallbackByLang['zh-TW']);
  const warnings: string[] = [];

  if (
    /\.json$/i.test(fileName) ||
    text.trim().startsWith('{') ||
    text.trim().startsWith('[')
  ) {
    try {
      const parsed = JSON.parse(text) as unknown;
      const records: ArchiveRecord[] = [];

      if (Array.isArray(parsed)) {
        parsed.forEach((item, idx) => {
          if (item && typeof item === 'object') {
            const rec = parseGenericJsonConversation(
              item as Record<string, unknown>,
              `${baseTitle} #${idx + 1}`,
              platform,
              language
            );
            if (rec) records.push(rec);
          }
        });
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const containerContext = extractContainerProjectContext(obj, platform);
        const convList = Array.isArray(obj.conversations)
          ? obj.conversations
          : Array.isArray(obj.items)
            ? obj.items
            : null;
        if (convList) {
          convList.forEach((item, idx) => {
            if (item && typeof item === 'object') {
              const rec = parseGenericJsonConversation(
                item as Record<string, unknown>,
                `${baseTitle} #${idx + 1}`,
                platform,
                language,
                containerContext
              );
              if (rec) records.push(rec);
            }
          });
        } else {
          const rec = parseGenericJsonConversation(
            obj,
            baseTitle,
            platform,
            language,
            containerContext
          );
          if (rec) records.push(rec);
        }
      }

      if (records.length > 0) {
        return { records, warnings };
      }

      const warnNoArray: Record<AppLanguage, string> = {
        en: 'JSON did not contain a standard conversation array; saved as plain-text transcript.',
        'zh-TW': 'JSON 結構未包含標準對話陣列，已改用純文字片段解析保存。',
        'zh-CN': 'JSON 结构未包含标准对话数组，已改用纯文本片段解析保存。',
        ja: 'JSON に標準的な会話配列が含まれていなかったため、プレーンテキスト記録として保存しました。',
        ko: 'JSON에 표준 대화 배열이 없어 일반 텍스트 기록으로 변환하여 저장했습니다.',
      };
      warnings.push(warnNoArray[language] ?? warnNoArray['zh-TW']);
    } catch {
      const warnInvalidJson: Record<AppLanguage, string> = {
        en: 'JSON parse failed; saved using plain-text transcript parser.',
        'zh-TW': 'JSON 解析失敗，已改用純文字逐行解析保存。',
        'zh-CN': 'JSON 解析失败，已改用纯文本逐行解析保存。',
        ja: 'JSON の解析に失敗したため、プレーンテキストとして行ごとに解析して保存しました。',
        ko: 'JSON 구문 분석에 실패하여 일반 텍스트 줄 단위 파서로 저장했습니다.',
      };
      warnings.push(warnInvalidJson[language] ?? warnInvalidJson['zh-TW']);
    }
  }

  return {
    records: [parsePlainTextTranscript(text, baseTitle, platform, language)],
    warnings,
  };
}

export async function parseExternalAiImportFile(
  file: File,
  platform: ExternalAiPlatform,
  language: AppLanguage = 'zh-TW'
): Promise<ParsedImportResult> {
  const text = await file.text();
  return parseExternalAiImportText(text, file.name, platform, language);
}
