import { ArchiveMessage, ArchiveRecord } from '../types/models';

export interface ParsedTranscriptTurn {
  id?: string;
  role: 'user' | 'assistant' | 'system';
  speakerName?: string;
  modelName?: string;
  content: string;
  timestamp?: number;
}

export interface DisplayArchiveTurn {
  /** Stable React key */
  key: string;
  /** Original ArchiveMessage ID used for permissions, selection & annotations */
  sourceMessageId: string;
  /** True only for the first decoded turn derived from a single source message */
  isPrimaryTurnForSource: boolean;
  /** Turn index (1-based) in the displayed transcript */
  turnNumber: number;
  role: 'user' | 'assistant' | 'system';
  speakerName: string;
  modelName?: string;
  timestamp: number;
  content: string;
  attachmentNames?: string[];
}

export interface ResolvedArchiveTranscript {
  turns: DisplayArchiveTurn[];
  detectedFormat: 'json' | 'txt' | 'seed';
  wasDecodedAtRender: boolean;
}

const USER_ROLE_TOKENS = new Set([
  'user',
  'human',
  'creator',
  'prompt',
  'you',
  'me',
  '使用者',
  '用户',
  '你',
  'ユーザー',
  'あなた',
  '사용자',
  '나',
]);

export function normalizeTranscriptRole(
  rawRole: unknown
): 'user' | 'assistant' | 'system' {
  const token = String(rawRole ?? '')
    .trim()
    .toLowerCase();
  if (USER_ROLE_TOKENS.has(token)) return 'user';
  if (token === 'system') return 'system';
  return 'assistant';
}

/**
 * Parses flexible timestamps including Unix seconds/ms, ISO-8601,
 * and DD/MM/YYYY, HH:mm:ss (common in exported ChatGPT transcripts).
 */
export function parseFlexibleTimestamp(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val < 10_000_000_000 ? Math.round(val * 1000) : Math.round(val);
  }
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;

  // DD/MM/YYYY, HH:mm:ss (or with slashes/dashes, optional seconds)
  const dmyMatch = trimmed.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[,\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const hour = Number(dmyMatch[4] ?? 0);
    const minute = Number(dmyMatch[5] ?? 0);
    const secondVal = Number(dmyMatch[6] ?? 0);
    // Treat as DD/MM/YYYY unless second > 12 (then MM/DD/YYYY)
    const day = second > 12 ? second : first;
    const month = second > 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const d = new Date(year, month - 1, day, hour, minute, secondVal);
      if (!Number.isNaN(d.getTime())) return d.getTime();
    }
  }

  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) return parsed;
  return fallback;
}

/**
 * Unescapes double-escaped literal newline/tab sequences (e.g. `\\n\\n`)
 * when present in JSON-stringified or flattened transcript text.
 */
export function unescapeLiteralNewlines(text: string): string {
  if (!text) return '';
  const normalized = text.replace(/\r\n/g, '\n');
  if (
    !normalized.includes('\\n') &&
    !normalized.includes('\\r\\n') &&
    !normalized.includes('\\t')
  ) {
    return normalized;
  }
  // Keep literal escape sequences untouched inside explicit fenced code blocks
  const segments = normalized.split(/(```[\s\S]*?```)/g);
  return segments
    .map((seg) => {
      if (seg.startsWith('```') && seg.endsWith('```')) return seg;
      return seg
        .replace(/\\r\\n/g, '\n')
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t');
    })
    .join('');
}

function structuredTableObjectToMarkdown(obj: Record<string, unknown>): string | null {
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
      const rowObj = row as Record<string, unknown>;
      const cells = headers.map((h) =>
        String(rowObj[h] ?? '').trim().replace(/(?<!\\)\|/g, '\\|')
      );
      lines.push(`| ${cells.join(' | ')} |`);
    }
  }
  return lines.join('\n');
}

function extractRichPartText(part: unknown): string {
  if (typeof part === 'string') return part;
  if (!part || typeof part !== 'object') return '';
  const pObj = part as Record<string, unknown>;
  const partType = typeof pObj.type === 'string' ? pObj.type.toLowerCase() : '';

  if (partType === 'table' || (Array.isArray(pObj.headers) && Array.isArray(pObj.rows))) {
    const tbl = structuredTableObjectToMarkdown(pObj);
    if (tbl) return tbl;
  }
  if (partType === 'code' || (typeof pObj.code === 'string' && !pObj.text)) {
    const lang = typeof pObj.language === 'string' ? pObj.language.trim() : '';
    const code = typeof pObj.code === 'string' ? pObj.code : typeof pObj.text === 'string' ? pObj.text : '';
    if (code) return `\`\`\`${lang}\n${code}\n\`\`\``;
  }
  if (typeof pObj.markdown === 'string') return pObj.markdown;
  if (typeof pObj.text === 'string') return pObj.text;
  if (typeof pObj.content === 'string') return pObj.content;
  if (Array.isArray(pObj.content)) {
    return pObj.content.map(extractRichPartText).filter(Boolean).join('\n\n');
  }
  if (typeof pObj.value === 'string') return pObj.value;
  return '';
}

function extractTurnText(item: Record<string, unknown>): string {
  const candidates = [
    item.say,
    item.markdown,
    item.text,
    item.content,
    item.parts,
    item.message,
    item.body,
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.length > 0) return val;
    if (Array.isArray(val)) {
      const joined = val.map(extractRichPartText).filter(Boolean).join('\n\n');
      if (joined) return joined;
    }
    if (val && typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      const tbl = structuredTableObjectToMarkdown(obj);
      if (tbl) return tbl;
      if (Array.isArray(obj.parts)) {
        const partsText = obj.parts.map(extractRichPartText).filter(Boolean).join('\n\n');
        if (partsText) return partsText;
      }
      if (typeof obj.markdown === 'string') return obj.markdown;
      if (typeof obj.text === 'string') return obj.text;
      if (typeof obj.code === 'string') {
        const lang = typeof obj.language === 'string' ? obj.language.trim() : '';
        return `\`\`\`${lang}\n${obj.code}\n\`\`\``;
      }
    }
  }
  return '';
}

/**
 * Checks whether an object looks like a single message turn entry
 * (e.g., `{ role: "Prompt", say: "...", time: "..." }`).
 */
export function isMessageTurnObject(val: unknown): val is Record<string, unknown> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const obj = val as Record<string, unknown>;
  // Exclude full conversation wrapper objects
  if (
    obj.mapping ||
    Array.isArray(obj.messages) ||
    Array.isArray(obj.chat_messages) ||
    Array.isArray(obj.conversation) ||
    Array.isArray(obj.turns) ||
    Array.isArray(obj.contents)
  ) {
    return false;
  }
  const hasRole =
    typeof obj.role === 'string' ||
    typeof obj.sender === 'string' ||
    typeof obj.author === 'string';
  const hasBody =
    typeof obj.say === 'string' ||
    typeof obj.text === 'string' ||
    typeof obj.content === 'string' ||
    Array.isArray(obj.content) ||
    typeof obj.message === 'string' ||
    typeof obj.body === 'string';
  return hasRole && hasBody;
}

/**
 * Parses a JSON array of message turns (e.g. `[{ role: "Prompt", say: "...", time: "..." }]`).
 * Returns null if the parsed value is not a turn array.
 */
export function parseTurnArray(
  parsed: unknown,
  fallbackBaseTime: number = Date.now(),
  defaults?: { userLabel?: string; assistantLabel?: string }
): ParsedTranscriptTurn[] | null {
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  const turnObjects = parsed.filter(isMessageTurnObject);
  if (turnObjects.length === 0) return null;
  // Require at least half the items (or all items if small) to look like message turns
  if (turnObjects.length < Math.ceil(parsed.length * 0.5)) return null;

  const userLabel = defaults?.userLabel ?? 'User';
  const assistantLabel = defaults?.assistantLabel ?? 'Assistant';

  const turns: ParsedTranscriptTurn[] = [];
  turnObjects.forEach((item, idx) => {
    const rawRole = item.role ?? item.sender ?? item.author;
    const role = normalizeTranscriptRole(rawRole);
    const rawText = extractTurnText(item);
    const cleaned = unescapeLiteralNewlines(rawText).trim();
    if (!cleaned) return;

    const modelName =
      typeof item.model === 'string' && item.model.trim()
        ? item.model.trim()
        : typeof item.modelName === 'string' && item.modelName.trim()
          ? item.modelName.trim()
          : undefined;

    const speakerName =
      typeof item.speakerName === 'string' && item.speakerName.trim()
        ? item.speakerName.trim()
        : role === 'user'
          ? userLabel
          : role === 'system'
            ? 'System'
            : modelName
              ? `${assistantLabel}`
              : assistantLabel;

    const rawTime =
      item.time ?? item.timestamp ?? item.created_at ?? item.createdAt;
    const timestamp = parseFlexibleTimestamp(
      rawTime,
      fallbackBaseTime + idx * 1000
    );

    turns.push({
      id: typeof item.id === 'string' ? item.id : undefined,
      role,
      speakerName,
      modelName,
      content: cleaned,
      timestamp,
    });
  });

  return turns.length > 0 ? turns : null;
}

/**
 * Attempts to parse a raw string as a JSON turn array.
 * Handles both strict JSON arrays and slightly trimmed JSON blocks.
 */
export function tryParseJsonTurnArrayString(
  rawText: string,
  fallbackBaseTime: number = Date.now(),
  defaults?: { userLabel?: string; assistantLabel?: string }
): ParsedTranscriptTurn[] | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return null;

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      return parseTurnArray(parsed, fallbackBaseTime, defaults);
    }
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const list =
        (Array.isArray(obj.messages) && obj.messages) ||
        (Array.isArray(obj.turns) && obj.turns) ||
        (Array.isArray(obj.chat_messages) && obj.chat_messages) ||
        null;
      if (list) {
        return parseTurnArray(list, fallbackBaseTime, defaults);
      }
      if (isMessageTurnObject(obj)) {
        return parseTurnArray([obj], fallbackBaseTime, defaults);
      }
    }
  } catch {
    return null;
  }
  return null;
}

const HEADING_SPEAKER_RE =
  /^#{1,3}\s*(Prompt|Response|User|Human|You|Me|Assistant|AI|ChatGPT|Claude|Gemini|Perplexity|Model|使用者|用户|你|模型|助手|ユーザー|あなた|アシスタント|사용자|나|어시스턴트)\s*[:：]?\s*(.*)$/i;

const PLAIN_SPEAKER_RE =
  /^(Prompt|Response|User|Human|You|Me|使用者|用户|你|ユーザー|あなた|사용자|나|Assistant|AI|ChatGPT|Claude|Gemini|Perplexity|Model|模型|助手|アシスタント|어시스턴트)\s*[:：]\s*(.*)$/i;

const META_TIME_LINE_RE =
  /^(\d{1,2}[/-]\d{1,2}[/-]\d{4}(?:[,\sT]+\d{1,2}:\d{2}(?::\d{2})?)?|\d{4}-\d{2}-\d{2}(?:[T\s]+\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?)(?:\s*[·•|—-]\s*(.+))?$/;

/**
 * Parses structured plain-text transcripts such as:
 *   ## Prompt:
 *   13/12/2026, 23:48:13
 *
 *   Question text...
 *
 *   ## Response:
 *   13/12/2026, 23:48:14 · gpt-6-mini
 *
 *   Answer text...
 */
export function parseStructuredPlainTextTurns(
  rawText: string,
  fallbackBaseTime: number = Date.now(),
  defaults?: { userLabel?: string; assistantLabel?: string }
): ParsedTranscriptTurn[] {
  const userLabel = defaults?.userLabel ?? 'User';
  const assistantLabel = defaults?.assistantLabel ?? 'Assistant';
  const normalizedText = rawText.replace(/\r\n/g, '\n');
  const lines = normalizedText.split('\n');

  const turns: ParsedTranscriptTurn[] = [];
  let hasStarted = false;
  let awaitingMetaLine = false;
  let currentRole: 'user' | 'assistant' | 'system' = 'user';
  let currentSpeaker = userLabel;
  let currentModel: string | undefined;
  let currentTimestamp: number | undefined;
  let buffer: string[] = [];

  const flush = () => {
    const content = buffer.join('\n').trim();
    if (!content) {
      buffer = [];
      return;
    }
    turns.push({
      role: currentRole,
      speakerName: currentSpeaker,
      modelName: currentModel,
      content,
      timestamp: currentTimestamp ?? fallbackBaseTime + turns.length * 1000,
    });
    buffer = [];
    currentModel = undefined;
    currentTimestamp = undefined;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const headingMatch = trimmed.match(HEADING_SPEAKER_RE);
    const plainMatch = !headingMatch ? line.match(PLAIN_SPEAKER_RE) : null;
    const match = headingMatch ?? plainMatch;

    if (match) {
      if (hasStarted || buffer.some((l) => l.trim().length > 0)) {
        flush();
      }
      hasStarted = true;
      const rawSpeaker = match[1];
      const lower = rawSpeaker.toLowerCase();
      currentRole = normalizeTranscriptRole(rawSpeaker);
      if (lower === 'prompt') {
        currentSpeaker = userLabel;
      } else if (lower === 'response') {
        currentSpeaker = assistantLabel;
      } else {
        currentSpeaker = rawSpeaker;
      }
      currentModel = undefined;
      currentTimestamp = undefined;
      const inlineRemainder = match[2]?.trim() ?? '';
      if (inlineRemainder) {
        const inlineMeta = inlineRemainder.match(META_TIME_LINE_RE);
        if (inlineMeta && !inlineMeta[2]) {
          currentTimestamp = parseFlexibleTimestamp(
            inlineMeta[1],
            fallbackBaseTime + turns.length * 1000
          );
          awaitingMetaLine = false;
        } else {
          buffer.push(match[2]);
          awaitingMetaLine = false;
        }
      } else {
        awaitingMetaLine = true;
      }
      continue;
    }

    if (awaitingMetaLine) {
      if (!trimmed) continue;
      const metaMatch = trimmed.match(META_TIME_LINE_RE);
      if (metaMatch) {
        currentTimestamp = parseFlexibleTimestamp(
          metaMatch[1],
          fallbackBaseTime + turns.length * 1000
        );
        if (metaMatch[2]?.trim()) {
          currentModel = metaMatch[2].trim();
        }
        awaitingMetaLine = false;
        continue;
      }
      awaitingMetaLine = false;
    }

    buffer.push(line);
  }

  flush();
  return turns;
}

/**
 * Resolves an ArchiveRecord's messages for clean human reading & TXT export
 * WITHOUT mutating `record.rawMessages`, `record.editedMessages`, or `record.raw_json`.
 *
 * Handles already-imported records where an entire JSON array or `## Prompt:` /
 * `## Response:` transcript was accidentally stored inside a single message bubble.
 */
export function resolveReadableArchiveTranscript(
  record: ArchiveRecord,
  displayMessages: ArchiveMessage[],
  options?: {
    userLabel?: string;
    assistantLabel?: string;
    systemLabel?: string;
  }
): ResolvedArchiveTranscript {
  const userLabel = options?.userLabel ?? 'User';
  const assistantLabel =
    options?.assistantLabel ?? record.providerMeta?.providerName ?? 'Assistant';
  const systemLabel = options?.systemLabel ?? 'System';

  let detectedFormat: 'json' | 'txt' | 'seed' =
    record.originalFormat ?? 'json';
  let wasDecodedAtRender = false;
  const turns: DisplayArchiveTurn[] = [];

  for (const msg of displayMessages) {
    const rawContent = msg.content ?? '';
    const trimmed = rawContent.trim();

    // 1. Check if this single message contains an embedded JSON turn array
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const jsonTurns = tryParseJsonTurnArrayString(trimmed, msg.timestamp, {
        userLabel,
        assistantLabel,
      });
      if (jsonTurns && jsonTurns.length > 0) {
        detectedFormat = 'json';
        wasDecodedAtRender = true;
        jsonTurns.forEach((turn, idx) => {
          turns.push({
            key: `${msg.id}__decoded_${idx}`,
            sourceMessageId: msg.id,
            isPrimaryTurnForSource: idx === 0,
            turnNumber: turns.length + 1,
            role: turn.role,
            speakerName:
              turn.speakerName ||
              (turn.role === 'user'
                ? userLabel
                : turn.role === 'system'
                  ? systemLabel
                  : assistantLabel),
            modelName: turn.modelName,
            timestamp: turn.timestamp ?? msg.timestamp + idx * 1000,
            content: turn.content,
            attachmentNames: idx === 0 ? msg.attachmentNames : undefined,
          });
        });
        continue;
      }
    }

    // 2. Check if this message contains unparsed `## Prompt:` / `## Response:` blocks
    const looksLikeHeadingTranscript =
      /^#{1,3}\s*(Prompt|Response|User|Assistant|使用者|助手)\s*[:：]?/im.test(
        rawContent
      );
    if (looksLikeHeadingTranscript) {
      const txtTurns = parseStructuredPlainTextTurns(rawContent, msg.timestamp, {
        userLabel,
        assistantLabel,
      });
      if (txtTurns.length >= 2 || (txtTurns.length === 1 && txtTurns[0].content !== trimmed)) {
        wasDecodedAtRender = true;
        txtTurns.forEach((turn, idx) => {
          turns.push({
            key: `${msg.id}__txt_${idx}`,
            sourceMessageId: msg.id,
            isPrimaryTurnForSource: idx === 0,
            turnNumber: turns.length + 1,
            role: turn.role,
            speakerName:
              turn.speakerName ||
              (turn.role === 'user' ? userLabel : assistantLabel),
            modelName: turn.modelName,
            timestamp: turn.timestamp ?? msg.timestamp + idx * 1000,
            content: turn.content,
            attachmentNames: idx === 0 ? msg.attachmentNames : undefined,
          });
        });
        continue;
      }
    }

    // 3. Normal already-structured message (decode literal \n or \t when exported from JSON strings)
    const hasEscapedNewlines =
      rawContent.includes('\\n') || rawContent.includes('\\r\\n');
    const decodedBody =
      detectedFormat === 'json' && hasEscapedNewlines
        ? unescapeLiteralNewlines(rawContent)
        : rawContent.replace(/\r\n/g, '\n');

    turns.push({
      key: msg.id,
      sourceMessageId: msg.id,
      isPrimaryTurnForSource: true,
      turnNumber: turns.length + 1,
      role: msg.role,
      speakerName:
        msg.speakerName ||
        (msg.role === 'user'
          ? userLabel
          : msg.role === 'system'
            ? systemLabel
            : assistantLabel),
      modelName: msg.modelName,
      timestamp: msg.timestamp,
      content: decodedBody,
      attachmentNames: msg.attachmentNames,
    });
  }

  return {
    turns,
    detectedFormat,
    wasDecodedAtRender,
  };
}

/**
 * Formats a single ArchiveRecord as a clean, readable plain-text document.
 * Never mutates the original record.
 */
export function formatArchiveRecordAsTxt(
  record: ArchiveRecord,
  options?: {
    userLabel?: string;
    assistantLabel?: string;
    systemLabel?: string;
    platformLabel?: string;
    notesHeading?: string;
    formatDate?: (ts: number) => string;
  }
): string {
  const sourceMessages = record.editedMessages ?? record.rawMessages;
  const resolved = resolveReadableArchiveTranscript(record, sourceMessages, {
    userLabel: options?.userLabel,
    assistantLabel: options?.assistantLabel,
    systemLabel: options?.systemLabel,
  });
  const formatDate =
    options?.formatDate ?? ((ts: number) => new Date(ts).toISOString().replace('T', ' ').slice(0, 19));
  const title = record.editedTitle || record.title;
  const platformLabel =
    options?.platformLabel ?? record.sourcePlatform ?? 'other';

  const lines: string[] = [
    title,
    '='.repeat(Math.max(24, Math.min(60, title.length + 4))),
    `Platform: ${platformLabel} | Format: ${resolved.detectedFormat.toUpperCase()} | Messages: ${resolved.turns.length}`,
    `Imported: ${formatDate(record.importedAt ?? record.createdAt)}`,
  ];

  if (record.sourceProject?.sourceProjectName) {
    lines.push(`Project: ${record.sourceProject.sourceProjectName}`);
  }
  if (record.userNotes?.trim()) {
    lines.push('');
    lines.push(`${options?.notesHeading ?? 'Notes'}:`);
    lines.push(record.userNotes.trim());
  }

  lines.push('-'.repeat(48));

  resolved.turns.forEach((turn) => {
    const roleLabel =
      turn.role === 'user'
        ? options?.userLabel ?? 'User'
        : turn.role === 'system'
          ? options?.systemLabel ?? 'System'
          : turn.speakerName || options?.assistantLabel || 'Assistant';
    const metaParts = [
      roleLabel,
      `#${turn.turnNumber}`,
      formatDate(turn.timestamp),
      turn.modelName,
    ].filter(Boolean);
    lines.push('');
    lines.push(metaParts.join(' · '));
    lines.push(turn.content.trim());
    lines.push('');
  });

  return lines.join('\n').trimEnd() + '\n';
}

/**
 * Serializes a single ArchiveRecord as valid, re-importable JSON
 * preserving original rawMessages, raw_json, sourceProject, notes, and permissions.
 */
export function formatArchiveRecordAsJson(record: ArchiveRecord): string {
  const sourceMessages = record.editedMessages ?? record.rawMessages;
  const resolved = resolveReadableArchiveTranscript(record, sourceMessages);
  const payload = {
    exportFormat: 'messy-inspiration-archive-record',
    exportVersion: 1,
    exportedAt: new Date().toISOString(),
    detectedFormat: resolved.detectedFormat,
    record,
    conversations: [
      {
        id: record.sourceConversationId ?? record.id,
        title: record.editedTitle || record.title,
        created_at: record.createdAt,
        updated_at: record.updatedAt,
        messages: resolved.turns.map((turn) => ({
          id: turn.sourceMessageId,
          role: turn.role,
          speakerName: turn.speakerName,
          model: turn.modelName,
          content: turn.content,
          timestamp: turn.timestamp,
        })),
      },
    ],
  };
  return JSON.stringify(payload, null, 2);
}

export function sanitizeExportFilename(rawTitle: string, ext: 'txt' | 'json'): string {
  const cleaned = (rawTitle || 'conversation')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '-')
    .slice(0, 64);
  return `${cleaned || 'conversation'}.${ext}`;
}

