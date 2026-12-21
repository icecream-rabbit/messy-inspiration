import {
  ArchiveBeautifiedData,
  ArchiveMessage,
  ArchiveRecord,
  MessageAnnotation,
} from '../types/models';
import { buildSearchRegex, normalizeSearchQuery } from './archiveSearch';

export type ArchiveReplaceScope = 'conversation' | 'beautified' | 'notes';

export interface ReplaceSafetyAnalysis {
  hasTablePipeRisk: boolean;
  hasTableSeparatorSkip: boolean;
  hasMarkdownSyntaxRisk: boolean;
  hasNewlineInTableRisk: boolean;
  affectedTableCells: number;
  skippedSeparatorMatches: number;
  markdownSyntaxMatches: number;
  warnings: string[];
}

export interface ReplaceMatchLocation {
  targetId: string;
  targetKind: 'message' | 'beautified_turn' | 'user_notes' | 'annotation';
  start: number;
  end: number;
  matchText: string;
  inTableRow: boolean;
  inTableSeparator: boolean;
  touchesMarkdownSyntax: boolean;
  excerpt: string;
}

export interface ReplaceAllPreview {
  scope: ArchiveReplaceScope;
  findText: string;
  replaceText: string;
  caseSensitive: boolean;
  totalMatches: number;
  replaceableCount: number;
  affectedIds: string[];
  safety: ReplaceSafetyAnalysis;
  sampleSnippets: Array<{
    targetId: string;
    before: string;
    after: string;
  }>;
}

export interface ReplaceHistoryEntry {
  id: string;
  timestamp: number;
  scope: ArchiveReplaceScope;
  findText: string;
  replaceText: string;
  caseSensitive: boolean;
  replacementsCount: number;
  affectedIds: string[];
  // Exact immutable snapshots captured immediately before applying replacement
  prevEditedMessages?: ArchiveMessage[];
  hadEditedMessages?: boolean;
  prevBeautifiedData?: ArchiveBeautifiedData;
  prevUserNotes?: string;
  prevAnnotations?: MessageAnnotation[];
}

export interface ScopedTextItem {
  id: string;
  targetKind: ReplaceMatchLocation['targetKind'];
  text: string;
}

function getLineInfoAtOffset(text: string, offset: number): {
  lineStart: number;
  lineEnd: number;
  lineText: string;
  lineIndex: number;
  allLines: string[];
} {
  const normalized = text;
  const lineStart = normalized.lastIndexOf('\n', Math.max(0, offset - 1)) + 1;
  const nextNl = normalized.indexOf('\n', offset);
  const lineEnd = nextNl >= 0 ? nextNl : normalized.length;
  const lineText = normalized.slice(lineStart, lineEnd);
  const allLines = normalized.split('\n');
  const lineIndex = normalized.slice(0, lineStart).split('\n').length - 1;
  return { lineStart, lineEnd, lineText, lineIndex, allLines };
}

function isPipeSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const inner = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed;
  const stripped = inner.endsWith('|') && !inner.endsWith('\\|') ? inner.slice(0, -1) : inner;
  const cells = stripped.split('|').map((c) => c.trim());
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c.replace(/\s+/g, '')));
}

/**
 * Checks whether the given line index belongs to a Markdown GFM table (header,
 * separator, or body data row).
 */
export function classifyTableLine(
  allLines: string[],
  lineIndex: number
): 'separator' | 'table_row' | 'none' {
  const line = allLines[lineIndex] ?? '';
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes('|')) return 'none';
  if (isPipeSeparatorLine(trimmed)) return 'separator';

  // Header row (next line is separator)
  if (lineIndex + 1 < allLines.length && isPipeSeparatorLine(allLines[lineIndex + 1])) {
    return 'table_row';
  }
  // Walk upward to see if we're in body rows directly beneath a separator
  let cursor = lineIndex - 1;
  while (cursor >= 0) {
    const prevTrim = allLines[cursor].trim();
    if (!prevTrim || !prevTrim.includes('|')) break;
    if (isPipeSeparatorLine(prevTrim)) return 'table_row';
    cursor -= 1;
  }
  return 'none';
}

function checkTouchesMarkdownSyntax(
  lineText: string,
  localStart: number,
  localEnd: number
): boolean {
  const matchText = lineText.slice(localStart, localEnd);
  const trimmedLine = lineText.trim();
  // Explicit delimiter tokens inside the match itself
  if (/(```|\*\*|__|~~|`|\||\]\()/.test(matchText)) return true;
  // Heading prefix (`### `)
  const headingMatch = lineText.match(/^(\s*#{1,6}\s+)/);
  if (headingMatch && localStart < headingMatch[1].length) return true;
  // List marker prefix (`- `, `* `, `1. `)
  const listMatch = lineText.match(/^(\s*(?:[-*•]|\d+[.)])\s+)/);
  if (listMatch && localStart < listMatch[1].length) return true;
  // Blockquote marker (`> `)
  const quoteMatch = lineText.match(/^(\s*>\s+)/);
  if (quoteMatch && localStart < quoteMatch[1].length) return true;
  // Fenced code delimiter line
  if (/^```/.test(trimmedLine)) return true;
  // Table pipe boundary character directly matched
  if (trimmedLine.includes('|') && matchText.includes('|')) return true;
  return false;
}

/**
 * Escapes unescaped pipe characters (`|`) and collapses newlines when inserting
 * replacement text inside a Markdown table cell so column count and neighboring
 * cells remain intact.
 */
export function sanitizeReplacementForTableCell(replacement: string): string {
  const singleLine = replacement.replace(/\r?\n/g, ' ');
  return singleLine.replace(/(?<!\\)\|/g, '\\|');
}

function buildExcerpt(text: string, start: number, end: number): string {
  const left = Math.max(0, start - 22);
  const right = Math.min(text.length, end + 22);
  const prefix = left > 0 ? '…' : '';
  const suffix = right < text.length ? '…' : '';
  return `${prefix}${text.slice(left, right).replace(/\n/g, ' ↵ ')}${suffix}`;
}

/**
 * Returns the exact list of text containers targeted by the selected editing scope.
 * Strictly isolated to the active record — never touches unrelated conversations,
 * and never exposes rawMessages/raw_json for mutation.
 */
export function getScopedTextItems(
  record: ArchiveRecord,
  scope: ArchiveReplaceScope,
  annotations: MessageAnnotation[] = []
): ScopedTextItem[] {
  if (scope === 'conversation') {
    const working = record.editedMessages ?? record.rawMessages;
    return working.map((msg) => ({
      id: msg.id,
      targetKind: 'message' as const,
      text: msg.content ?? '',
    }));
  }
  if (scope === 'beautified') {
    if (!record.beautifiedData) return [];
    return record.beautifiedData.turns.map((turn) => ({
      id: turn.key,
      targetKind: 'beautified_turn' as const,
      text: turn.content ?? '',
    }));
  }
  // scope === 'notes' — personal notes + annotations belonging strictly to THIS archive record
  const items: ScopedTextItem[] = [];
  if (typeof record.userNotes === 'string' && record.userNotes.length > 0) {
    items.push({
      id: '__user_notes__',
      targetKind: 'user_notes',
      text: record.userNotes,
    });
  }
  for (const ann of annotations) {
    if (ann.targetKind === 'archive_message' && ann.containerId === record.id) {
      items.push({
        id: ann.id,
        targetKind: 'annotation',
        text: ann.content ?? '',
      });
    }
  }
  return items;
}

/**
 * Finds all literal matches inside the selected scope along with structural safety metadata.
 */
export function findReplaceMatchesInScope(
  items: ScopedTextItem[],
  findText: string,
  options?: { caseSensitive?: boolean }
): ReplaceMatchLocation[] {
  const regexTemplate = buildSearchRegex(findText, {
    caseSensitive: options?.caseSensitive,
  });
  if (!regexTemplate) return [];

  const matches: ReplaceMatchLocation[] = [];
  for (const item of items) {
    const text = item.text;
    if (!text) continue;
    const regex = new RegExp(regexTemplate.source, regexTemplate.flags);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex += 1;
        continue;
      }
      const start = m.index;
      const end = start + m[0].length;
      const info = getLineInfoAtOffset(text, start);
      const tableKind = classifyTableLine(info.allLines, info.lineIndex);
      const localStart = start - info.lineStart;
      const localEnd = Math.min(info.lineText.length, end - info.lineStart);
      const touchesMarkdownSyntax =
        item.targetKind !== 'user_notes' &&
        checkTouchesMarkdownSyntax(info.lineText, localStart, localEnd);

      matches.push({
        targetId: item.id,
        targetKind: item.targetKind,
        start,
        end,
        matchText: m[0],
        inTableRow: tableKind === 'table_row',
        inTableSeparator: tableKind === 'separator',
        touchesMarkdownSyntax,
        excerpt: buildExcerpt(text, start, end),
      });
    }
  }
  return matches;
}

/**
 * Analyzes whether replacing matches with `replaceText` could affect Markdown
 * syntax, table delimiters, or table separator rows.
 */
export function analyzeReplacementSafety(
  matches: ReplaceMatchLocation[],
  replaceText: string
): ReplaceSafetyAnalysis {
  const hasRawPipe = /(?<!\\)\|/.test(replaceText);
  const hasNewline = /\r?\n/.test(replaceText);
  let affectedTableCells = 0;
  let skippedSeparatorMatches = 0;
  let markdownSyntaxMatches = 0;

  for (const m of matches) {
    if (m.inTableSeparator) {
      skippedSeparatorMatches += 1;
      continue;
    }
    if (m.inTableRow) affectedTableCells += 1;
    if (m.touchesMarkdownSyntax) markdownSyntaxMatches += 1;
  }

  const hasTablePipeRisk = affectedTableCells > 0 && hasRawPipe;
  const hasNewlineInTableRisk = affectedTableCells > 0 && hasNewline;
  const hasTableSeparatorSkip = skippedSeparatorMatches > 0;
  const hasMarkdownSyntaxRisk = markdownSyntaxMatches > 0;

  const warnings: string[] = [];
  if (hasTablePipeRisk) {
    warnings.push(
      'Replacement contains "|" inside table cells. Pipes will be safely escaped as "\\|" so table columns stay aligned.'
    );
  }
  if (hasNewlineInTableRisk) {
    warnings.push(
      'Replacement contains line breaks inside table cells. Line breaks will be replaced with spaces inside tables to preserve row structure.'
    );
  }
  if (hasTableSeparatorSkip) {
    warnings.push(
      `${skippedSeparatorMatches} match(es) inside Markdown table separator rows (| --- |) will be skipped to protect table formatting.`
    );
  }
  if (hasMarkdownSyntaxRisk) {
    warnings.push(
      `${markdownSyntaxMatches} match(es) touch Markdown syntax (headings, lists, quotes, code fences, links, or pipes). Review carefully after replacing.`
    );
  }

  return {
    hasTablePipeRisk,
    hasTableSeparatorSkip,
    hasMarkdownSyntaxRisk,
    hasNewlineInTableRisk,
    affectedTableCells,
    skippedSeparatorMatches,
    markdownSyntaxMatches,
    warnings,
  };
}

/**
 * Generates a non-mutating preview of Replace All across the chosen scope.
 */
export function buildReplaceAllPreview(
  record: ArchiveRecord,
  scope: ArchiveReplaceScope,
  findText: string,
  replaceText: string,
  options?: { caseSensitive?: boolean; annotations?: MessageAnnotation[] }
): ReplaceAllPreview {
  const cleanedFind = normalizeSearchQuery(findText);
  const items = getScopedTextItems(record, scope, options?.annotations ?? []);
  const matches = findReplaceMatchesInScope(items, cleanedFind, {
    caseSensitive: options?.caseSensitive,
  });
  const safety = analyzeReplacementSafety(matches, replaceText);
  const replaceableMatches = matches.filter((m) => !m.inTableSeparator);
  const affectedIds = Array.from(new Set(replaceableMatches.map((m) => m.targetId)));

  const itemMap = new Map(items.map((it) => [it.id, it.text]));
  const sampleSnippets = replaceableMatches.slice(0, 4).map((m) => {
    const text = itemMap.get(m.targetId) ?? '';
    const effectiveReplacement = m.inTableRow
      ? sanitizeReplacementForTableCell(replaceText)
      : replaceText;
    const left = Math.max(0, m.start - 18);
    const right = Math.min(text.length, m.end + 18);
    const prefix = left > 0 ? '…' : '';
    const suffix = right < text.length ? '…' : '';
    return {
      targetId: m.targetId,
      before: `${prefix}${text.slice(left, right).replace(/\n/g, ' ↵ ')}${suffix}`,
      after: `${prefix}${text.slice(left, m.start).replace(/\n/g, ' ↵ ')}${effectiveReplacement.replace(/\n/g, ' ↵ ')}${text.slice(m.end, right).replace(/\n/g, ' ↵ ')}${suffix}`,
    };
  });

  return {
    scope,
    findText: cleanedFind,
    replaceText,
    caseSensitive: Boolean(options?.caseSensitive),
    totalMatches: matches.length,
    replaceableCount: replaceableMatches.length,
    affectedIds,
    safety,
    sampleSnippets,
  };
}

function deepCloneMessages(msgs: ArchiveMessage[]): ArchiveMessage[] {
  return msgs.map((m) => ({
    ...m,
    attachmentNames: m.attachmentNames ? [...m.attachmentNames] : undefined,
  }));
}

function deepCloneBeautifiedData(data: ArchiveBeautifiedData): ArchiveBeautifiedData {
  return {
    ...data,
    stats: { ...data.stats },
    aiModelMeta: data.aiModelMeta ? { ...data.aiModelMeta } : undefined,
    warnings: data.warnings ? [...data.warnings] : undefined,
    turns: data.turns.map((t) => ({
      ...t,
      attachmentNames: t.attachmentNames ? [...t.attachmentNames] : undefined,
      tableSourceMaps: t.tableSourceMaps
        ? t.tableSourceMaps.map((tm) => ({
            ...tm,
            headers: [...tm.headers],
            rows: tm.rows.map((r) => ({
              ...r,
              cells: [...r.cells],
              sourceLineIndices: r.sourceLineIndices ? [...r.sourceLineIndices] : undefined,
            })),
          }))
        : undefined,
      wordingAudit: t.wordingAudit ? { ...t.wordingAudit } : undefined,
    })),
  };
}

function cloneAnnotationsForRecord(
  recordId: string,
  annotations: MessageAnnotation[]
): MessageAnnotation[] {
  return annotations
    .filter((a) => a.targetKind === 'archive_message' && a.containerId === recordId)
    .map((a) => ({ ...a }));
}

export interface ReplaceApplyResult {
  updatedRecord: ArchiveRecord;
  updatedAnnotations: MessageAnnotation[];
  replacementsCount: number;
  affectedIds: string[];
  skippedSeparators: number;
  escapedTablePipes: boolean;
  historyEntry: ReplaceHistoryEntry | null;
  nextActiveMatchIndex: number;
}

/**
 * Replaces a single literal match at `matchIndex` within the selected scope.
 * Never mutates `rawMessages`, `raw_json`, IDs, timestamps, speakers, roles,
 * project/folder/tag assignments, or Buddy permissions.
 */
export function replaceSingleMatchInScope(params: {
  record: ArchiveRecord;
  annotations?: MessageAnnotation[];
  scope: ArchiveReplaceScope;
  findText: string;
  replaceText: string;
  matchIndex: number;
  caseSensitive?: boolean;
}): ReplaceApplyResult {
  const { record, scope, findText, replaceText, matchIndex, caseSensitive } = params;
  const annotations = params.annotations ?? [];
  const cleanedFind = normalizeSearchQuery(findText);
  const items = getScopedTextItems(record, scope, annotations);
  const matches = findReplaceMatchesInScope(items, cleanedFind, { caseSensitive });

  if (matches.length === 0 || matchIndex < 0 || matchIndex >= matches.length) {
    return {
      updatedRecord: record,
      updatedAnnotations: [],
      replacementsCount: 0,
      affectedIds: [],
      skippedSeparators: 0,
      escapedTablePipes: false,
      historyEntry: null,
      nextActiveMatchIndex: -1,
    };
  }

  const target = matches[matchIndex];
  if (target.inTableSeparator) {
    return {
      updatedRecord: record,
      updatedAnnotations: [],
      replacementsCount: 0,
      affectedIds: [],
      skippedSeparators: 1,
      escapedTablePipes: false,
      historyEntry: null,
      nextActiveMatchIndex:
        matches.length > 1 ? (matchIndex + 1) % matches.length : -1,
    };
  }

  const effectiveReplacement = target.inTableRow
    ? sanitizeReplacementForTableCell(replaceText)
    : replaceText;
  const escapedTablePipes =
    target.inTableRow && effectiveReplacement !== replaceText;

  const historyEntry: ReplaceHistoryEntry = {
    id: `rpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    scope,
    findText: cleanedFind,
    replaceText: effectiveReplacement,
    caseSensitive: Boolean(caseSensitive),
    replacementsCount: 1,
    affectedIds: [target.targetId],
    hadEditedMessages: Boolean(record.editedMessages),
    prevEditedMessages: record.editedMessages
      ? deepCloneMessages(record.editedMessages)
      : undefined,
    prevBeautifiedData: record.beautifiedData
      ? deepCloneBeautifiedData(record.beautifiedData)
      : undefined,
    prevUserNotes: record.userNotes,
    prevAnnotations: cloneAnnotationsForRecord(record.id, annotations),
  };

  let updatedRecord: ArchiveRecord = record;
  let updatedAnnotations: MessageAnnotation[] = [];

  if (scope === 'conversation') {
    const base = deepCloneMessages(record.editedMessages ?? record.rawMessages);
    const nextEdited = base.map((msg) =>
      msg.id === target.targetId
        ? {
            ...msg,
            content:
              msg.content.slice(0, target.start) +
              effectiveReplacement +
              msg.content.slice(target.end),
          }
        : msg
    );
    updatedRecord = {
      ...record,
      editedMessages: nextEdited,
      updatedAt: Date.now(),
    };
  } else if (scope === 'beautified' && record.beautifiedData) {
    const cloned = deepCloneBeautifiedData(record.beautifiedData);
    cloned.turns = cloned.turns.map((turn) =>
      turn.key === target.targetId
        ? {
            ...turn,
            content:
              turn.content.slice(0, target.start) +
              effectiveReplacement +
              turn.content.slice(target.end),
          }
        : turn
    );
    updatedRecord = {
      ...record,
      beautifiedData: cloned,
    };
  } else if (scope === 'notes') {
    if (target.targetKind === 'user_notes') {
      const prev = record.userNotes ?? '';
      updatedRecord = {
        ...record,
        userNotes:
          prev.slice(0, target.start) +
          effectiveReplacement +
          prev.slice(target.end),
        updatedAt: Date.now(),
      };
    } else if (target.targetKind === 'annotation') {
      const existing = annotations.find((a) => a.id === target.targetId);
      if (existing) {
        updatedAnnotations = [
          {
            ...existing,
            content:
              existing.content.slice(0, target.start) +
              effectiveReplacement +
              existing.content.slice(target.end),
            updatedAt: Date.now(),
          },
        ];
      }
    }
  }

  // Recompute remaining matches after replacement to advance cursor cleanly
  const nextAnnotations =
    updatedAnnotations.length > 0
      ? annotations.map(
          (a) => updatedAnnotations.find((u) => u.id === a.id) ?? a
        )
      : annotations;
  const remainingItems = getScopedTextItems(updatedRecord, scope, nextAnnotations);
  const remainingMatches = findReplaceMatchesInScope(remainingItems, cleanedFind, {
    caseSensitive,
  });

  let nextActiveMatchIndex = -1;
  if (remainingMatches.length > 0) {
    // Advance past the newly inserted replacement text inside the same message
    const afterOffset = target.start + effectiveReplacement.length;
    const targetOrderIdx = items.findIndex((it) => it.id === target.targetId);
    const candidateIdx = remainingMatches.findIndex((rm) => {
      const rmOrderIdx = remainingItems.findIndex((it) => it.id === rm.targetId);
      if (rmOrderIdx > targetOrderIdx) return true;
      if (rmOrderIdx === targetOrderIdx && rm.start >= afterOffset) return true;
      return false;
    });
    nextActiveMatchIndex = candidateIdx >= 0 ? candidateIdx : 0;
  }

  return {
    updatedRecord,
    updatedAnnotations,
    replacementsCount: 1,
    affectedIds: [target.targetId],
    skippedSeparators: 0,
    escapedTablePipes,
    historyEntry,
    nextActiveMatchIndex,
  };
}

/**
 * Replaces every safe literal match inside the selected scope in a single atomic update.
 * Skips Markdown table separator rows and escapes pipes inside table cells.
 */
export function replaceAllMatchesInScope(params: {
  record: ArchiveRecord;
  annotations?: MessageAnnotation[];
  scope: ArchiveReplaceScope;
  findText: string;
  replaceText: string;
  caseSensitive?: boolean;
}): ReplaceApplyResult {
  const { record, scope, findText, replaceText, caseSensitive } = params;
  const annotations = params.annotations ?? [];
  const cleanedFind = normalizeSearchQuery(findText);
  const items = getScopedTextItems(record, scope, annotations);
  const matches = findReplaceMatchesInScope(items, cleanedFind, { caseSensitive });

  const replaceable = matches.filter((m) => !m.inTableSeparator);
  const skippedSeparators = matches.length - replaceable.length;
  if (replaceable.length === 0) {
    return {
      updatedRecord: record,
      updatedAnnotations: [],
      replacementsCount: 0,
      affectedIds: [],
      skippedSeparators,
      escapedTablePipes: false,
      historyEntry: null,
      nextActiveMatchIndex: -1,
    };
  }

  // Group matches by targetId and apply in reverse offset order to preserve indices
  const byTarget = new Map<string, ReplaceMatchLocation[]>();
  for (const m of replaceable) {
    const arr = byTarget.get(m.targetId) ?? [];
    arr.push(m);
    byTarget.set(m.targetId, arr);
  }

  let escapedTablePipes = false;
  const applyToText = (targetId: string, original: string): string => {
    const list = byTarget.get(targetId);
    if (!list || list.length === 0) return original;
    const sorted = [...list].sort((a, b) => b.start - a.start);
    let out = original;
    for (const m of sorted) {
      const effective = m.inTableRow
        ? sanitizeReplacementForTableCell(replaceText)
        : replaceText;
      if (m.inTableRow && effective !== replaceText) {
        escapedTablePipes = true;
      }
      out = out.slice(0, m.start) + effective + out.slice(m.end);
    }
    return out;
  };

  const affectedIds = Array.from(byTarget.keys());
  const historyEntry: ReplaceHistoryEntry = {
    id: `rpl_all_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    scope,
    findText: cleanedFind,
    replaceText,
    caseSensitive: Boolean(caseSensitive),
    replacementsCount: replaceable.length,
    affectedIds,
    hadEditedMessages: Boolean(record.editedMessages),
    prevEditedMessages: record.editedMessages
      ? deepCloneMessages(record.editedMessages)
      : undefined,
    prevBeautifiedData: record.beautifiedData
      ? deepCloneBeautifiedData(record.beautifiedData)
      : undefined,
    prevUserNotes: record.userNotes,
    prevAnnotations: cloneAnnotationsForRecord(record.id, annotations),
  };

  let updatedRecord: ArchiveRecord = record;
  const updatedAnnotations: MessageAnnotation[] = [];

  if (scope === 'conversation') {
    const base = deepCloneMessages(record.editedMessages ?? record.rawMessages);
    const nextEdited = base.map((msg) =>
      byTarget.has(msg.id) ? { ...msg, content: applyToText(msg.id, msg.content) } : msg
    );
    updatedRecord = {
      ...record,
      editedMessages: nextEdited,
      updatedAt: Date.now(),
    };
  } else if (scope === 'beautified' && record.beautifiedData) {
    const cloned = deepCloneBeautifiedData(record.beautifiedData);
    cloned.turns = cloned.turns.map((turn) =>
      byTarget.has(turn.key)
        ? { ...turn, content: applyToText(turn.key, turn.content) }
        : turn
    );
    updatedRecord = {
      ...record,
      beautifiedData: cloned,
    };
  } else if (scope === 'notes') {
    if (byTarget.has('__user_notes__')) {
      updatedRecord = {
        ...record,
        userNotes: applyToText('__user_notes__', record.userNotes ?? ''),
        updatedAt: Date.now(),
      };
    }
    for (const ann of annotations) {
      if (byTarget.has(ann.id)) {
        updatedAnnotations.push({
          ...ann,
          content: applyToText(ann.id, ann.content),
          updatedAt: Date.now(),
        });
      }
    }
  }

  return {
    updatedRecord,
    updatedAnnotations,
    replacementsCount: replaceable.length,
    affectedIds,
    skippedSeparators,
    escapedTablePipes,
    historyEntry,
    nextActiveMatchIndex: -1,
  };
}

/**
 * Restores the exact snapshot stored in a ReplaceHistoryEntry without affecting
 * `rawMessages`, `raw_json`, metadata, or permissions.
 */
export function restoreReplaceHistoryEntry(
  record: ArchiveRecord,
  entry: ReplaceHistoryEntry
): {
  restoredRecord: ArchiveRecord;
  annotationsToRestore: MessageAnnotation[];
} {
  let restoredRecord: ArchiveRecord = { ...record };

  if (entry.scope === 'conversation') {
    if (entry.hadEditedMessages && entry.prevEditedMessages) {
      restoredRecord = {
        ...record,
        editedMessages: deepCloneMessages(entry.prevEditedMessages),
        updatedAt: Date.now(),
      };
    } else {
      const next = { ...record };
      delete next.editedMessages;
      restoredRecord = { ...next, updatedAt: Date.now() };
    }
  } else if (entry.scope === 'beautified') {
    if (entry.prevBeautifiedData) {
      restoredRecord = {
        ...record,
        beautifiedData: deepCloneBeautifiedData(entry.prevBeautifiedData),
      };
    } else {
      const next = { ...record };
      delete next.beautifiedData;
      restoredRecord = next;
    }
  } else if (entry.scope === 'notes') {
    restoredRecord = {
      ...record,
      userNotes: entry.prevUserNotes,
      updatedAt: Date.now(),
    };
  }

  return {
    restoredRecord,
    annotationsToRestore: entry.prevAnnotations
      ? entry.prevAnnotations.map((a) => ({ ...a }))
      : [],
  };
}
