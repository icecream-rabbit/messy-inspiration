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
import {
  parseFlexibleTimestamp,
  parseStructuredPlainTextTurns,
  parseTurnArray,
  unescapeLiteralNewlines,
} from '../utils/conversationFormatter';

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
  return parseFlexibleTimestamp(val, fallback);
}

function tableObjectToMarkdown(obj: Record<string, unknown>): string | null {
  const rawHeaders = Array.isArray(obj.headers)
    ? obj.headers
    : Array.isArray(obj.columns)
      ? obj.columns
      : null;
  const rawRows = Array.isArray(obj.rows) ? obj.rows : null;
  if (!rawHeaders || !rawRows || rawHeaders.length === 0) return null;
  const headers = rawHeaders.map((h) => String(h ?? '').trim().replace(/(?<!\\)\|/g, '\\|'));
  const colCount = headers.length;
  const lines = [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
  ];
  for (const row of rawRows) {
    if (Array.isArray(row)) {
      const cells = Array.from({ length: colCount }, (_, idx) =>
        String(row[idx] ?? '').trim().replace(/(?<!\\)\|/g, '\\|')
      );
      lines.push(`| ${cells.join(' | ')} |`);
    } else if (row && typeof row === 'object') {
      const rObj = row as Record<string, unknown>;
      const cells = headers.map((h) =>
        String(rObj[h] ?? '').trim().replace(/(?<!\\)\|/g, '\\|')
      );
      lines.push(`| ${cells.join(' | ')} |`);
    }
  }
  return lines.join('\n');
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => extractTextFromContent(part))
      .filter(Boolean)
      .join('\n\n');
  }
  if (content && typeof content === 'object') {
    const obj = content as Record<string, unknown>;
    const contentType =
      typeof obj.content_type === 'string'
        ? obj.content_type.toLowerCase()
        : typeof obj.type === 'string'
          ? obj.type.toLowerCase()
          : '';
    if (contentType === 'table' || (Array.isArray(obj.headers) && Array.isArray(obj.rows))) {
      const tbl = tableObjectToMarkdown(obj);
      if (tbl) return tbl;
    }
    if (contentType === 'code' || (typeof obj.code === 'string' && !obj.text)) {
      const lang = typeof obj.language === 'string' ? obj.language.trim() : '';
      const code =
        typeof obj.code === 'string'
          ? obj.code
          : typeof obj.text === 'string'
            ? obj.text
            : '';
      if (code) return `\`\`\`${lang}\n${code}\n\`\`\``;
    }
    if (Array.isArray(obj.parts)) {
      const partsJoined = extractTextFromContent(obj.parts);
      if (partsJoined) return partsJoined;
    }
    if (typeof obj.markdown === 'string') return obj.markdown;
    if (typeof obj.text === 'string') return obj.text;
    if (typeof obj.content === 'string') return obj.content;
    if (typeof obj.value === 'string') return obj.value;
    if (typeof obj.result === 'string') return obj.result;
  }
  return '';
}

function collectMappingNodesInOrder(
  mapping: Record<string, Record<string, unknown>>,
  currentNodeId?: unknown
): Array<Record<string, unknown>> {
  // Prefer walking the active branch backwards from current_node when available
  if (typeof currentNodeId === 'string' && mapping[currentNodeId]) {
    const ordered: Array<Record<string, unknown>> = [];
    const visited = new Set<string>();
    let cursor: string | undefined = currentNodeId;
    while (cursor && mapping[cursor] && !visited.has(cursor)) {
      visited.add(cursor);
      const node: Record<string, unknown> = mapping[cursor];
      ordered.push(node);
      cursor = typeof node.parent === 'string' ? node.parent : undefined;
    }
    ordered.reverse();
    if (ordered.length > 0) return ordered;
  }
  return Object.values(mapping);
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
  const usedBranchOrder =
    typeof conv.current_node === 'string' && Boolean(mapping[conv.current_node]);
  const nodes = collectMappingNodesInOrder(mapping, conv.current_node);
  const messages: ArchiveMessage[] = [];
  const baseTime = toTimestampMs(conv.create_time, Date.now());

  nodes.forEach((node, idx) => {
    const msg = node.message as Record<string, unknown> | undefined;
    if (!msg) return;
    const author = (msg.author as Record<string, unknown> | undefined)?.role;
    const role = normalizeRole(author);
    if (role === 'system') return;

    const rawText = extractTextFromContent(msg.content);
    const text = unescapeLiteralNewlines(rawText);
    if (!text.trim()) return;

    const meta = msg.metadata as Record<string, unknown> | undefined;
    const modelName =
      typeof meta?.model_slug === 'string' && meta.model_slug.trim()
        ? meta.model_slug.trim()
        : typeof msg.model === 'string' && msg.model.trim()
          ? msg.model.trim()
          : undefined;

    messages.push({
      id: typeof msg.id === 'string' ? msg.id : makeMessageId(idx),
      role,
      speakerName:
        role === 'user'
          ? getTranslations(language).archive.detail.speakerUser
          : platformLabels[platformHint],
      modelName,
      content: text,
      timestamp: toTimestampMs(msg.create_time, baseTime + idx * 1000),
    });
  });

  if (!usedBranchOrder) {
    messages.sort((a, b) => a.timestamp - b.timestamp);
  }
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

  const dataObj =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : undefined;

  const rawList =
    (Array.isArray(obj.chat_messages) && obj.chat_messages) ||
    (Array.isArray(obj.messages) && obj.messages) ||
    (Array.isArray(obj.conversation) && obj.conversation) ||
    (Array.isArray(obj.turns) && obj.turns) ||
    (Array.isArray(obj.contents) && obj.contents) ||
    (Array.isArray(obj.history) && obj.history) ||
    (Array.isArray(obj.dialogue) && obj.dialogue) ||
    (Array.isArray(obj.entries) && obj.entries) ||
    (Array.isArray(obj.records) && obj.records) ||
    (dataObj && Array.isArray(dataObj.messages) && dataObj.messages) ||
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
    const text = unescapeLiteralNewlines(
      extractTextFromContent(
        item.say ??
          item.markdown ??
          item.text ??
          item.content ??
          item.parts ??
          item.message ??
          item.body
      )
    );
    if (!text.trim()) return;

    const modelName =
      typeof item.model === 'string' && item.model.trim()
        ? item.model.trim()
        : typeof item.modelName === 'string' && item.modelName.trim()
          ? item.modelName.trim()
          : undefined;

    messages.push({
      id: typeof item.id === 'string' ? item.id : makeMessageId(idx),
      role,
      speakerName:
        typeof item.speakerName === 'string'
          ? item.speakerName
          : role === 'user'
            ? getTranslations(language).archive.detail.speakerUser
            : platformLabels[platform],
      modelName,
      content: text,
      timestamp: toTimestampMs(
        item.time ?? item.created_at ?? item.timestamp ?? item.createdAt,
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
  const baseTime = Date.now();
  const parsedTurns = parseStructuredPlainTextTurns(rawText, baseTime, {
    userLabel: getTranslations(language).archive.detail.speakerUser,
    assistantLabel: platformLabels[platform],
  });

  const messages: ArchiveMessage[] = parsedTurns.map((turn, idx) => ({
    id: turn.id ?? makeMessageId(idx),
    role: turn.role,
    speakerName: turn.speakerName,
    modelName: turn.modelName,
    content: turn.content,
    timestamp: turn.timestamp ?? baseTime + idx * 1000,
  }));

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

        // Handle top-level JSON array of message turns: [{ role: 'Prompt'|'Response', say, time, model }]
        if (records.length === 0) {
          const platformLabels = getExternalPlatformLabels(language);
          const now = Date.now();
          const turnList = parseTurnArray(parsed, now, {
            userLabel: getTranslations(language).archive.detail.speakerUser,
            assistantLabel: platformLabels[platform],
          });
          if (turnList && turnList.length > 0) {
            const messages: ArchiveMessage[] = turnList.map((turn, idx) => ({
              id: turn.id ?? makeMessageId(idx),
              role: turn.role,
              speakerName:
                turn.speakerName ||
                (turn.role === 'user'
                  ? getTranslations(language).archive.detail.speakerUser
                  : platformLabels[platform]),
              modelName: turn.modelName,
              content: turn.content,
              timestamp: turn.timestamp ?? now + idx * 1000,
            }));
            const firstModel = turnList.find((tr) => tr.modelName)?.modelName;
            const createdAt = messages[0]?.timestamp ?? now;
            const updatedAt = messages[messages.length - 1]?.timestamp ?? now;
            records.push({
              id: makeRecordId(baseTitle),
              schemaVersion: 2,
              title: baseTitle,
              createdAt,
              updatedAt,
              importedAt: now,
              sourcePlatform: platform,
              originalFormat: 'json',
              origin: 'imported',
              isStarred: false,
              isArchived: false,
              raw_json: { turns: parsed },
              providerMeta: {
                category: 'commercial_api',
                providerName: platformLabels[platform],
                modelLabel: firstModel || `${platformLabels[platform]} JSON`,
              },
              rawMessages: messages,
              readPermissions: {},
              buddyAccess: {
                allowWholeConversation: false,
                messagePermissions: {},
              },
            });
          }
        }
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const containerContext = extractContainerProjectContext(obj, platform);
        const dataContainer =
          obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
            ? (obj.data as Record<string, unknown>)
            : undefined;
        const convList = Array.isArray(obj.conversations)
          ? obj.conversations
          : Array.isArray(obj.items)
            ? obj.items
            : dataContainer && Array.isArray(dataContainer.conversations)
              ? dataContainer.conversations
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
