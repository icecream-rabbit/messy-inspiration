import {
  AnnotationCategory,
  ArchiveMessage,
  ArchiveRecord,
  BuddyContextSourceRef,
  CanvasItem,
  ChatThread,
  ContentStatus,
  CreativeCanvasDoc,
  MessageAnnotation,
  MessySpaceDoc,
  ResourceBuddyAccess,
} from '../types/models';
import { isAiModeRuntimeAllowed } from './workspaceMode';

export const DEFAULT_BUDDY_ID = 'default_buddy';

export interface RetrieveBuddyContextParams {
  buddyId?: string;
  query: string;
  messySpaces?: MessySpaceDoc[];
  canvasItems?: CanvasItem[];
  creativeCanvases?: CreativeCanvasDoc[];
  archiveRecords?: ArchiveRecord[];
  chatThreads?: ChatThread[];
  messageAnnotations?: MessageAnnotation[];
  activeThreadId?: string;
  maxSources?: number;
  maxChars?: number;
}

export interface RetrievedAnnotationEntry {
  annotation: MessageAnnotation;
  effectiveStatus: ContentStatus;
}

export interface RetrievedContextUnit {
  ref: BuddyContextSourceRef;
  score: number;
  structuredText: string;
  outdatedOrIncorrectFindings: string[];
  matchedAnnotations: RetrievedAnnotationEntry[];
}

export interface BuddyRetrievedContext {
  blockedByAntiAiMode: boolean;
  buddyId: string;
  units: RetrievedContextUnit[];
  sourceRefs: BuddyContextSourceRef[];
  systemContextBlock: string;
  conflictWarnings: string[];
  counts: AuthorisedWorkspaceSummaryCounts;
}

export interface AuthorisedWorkspaceSummaryCounts {
  messySpaceItems: number;
  creativeCanvases: number;
  archiveConversations: number;
  archiveMessages: number;
  chatThreads: number;
  authorisedAnnotations: number;
  privateHiddenAnnotations: number;
  totalAuthorisedUnits: number;
}

// ---------------------------------------------------------------------------
// 1. Authoritative Data-Layer Permission Enforcement (Opt-In Only)
// ---------------------------------------------------------------------------

export function isResourceAuthorisedForBuddy(
  access: ResourceBuddyAccess | undefined,
  buddyId: string = DEFAULT_BUDDY_ID
): boolean {
  if (!access) return false;
  if (
    access.buddyPermissions &&
    Object.prototype.hasOwnProperty.call(access.buddyPermissions, buddyId)
  ) {
    return Boolean(access.buddyPermissions[buddyId]);
  }
  return Boolean(access.allowAllBuddies);
}

export function isCanvasItemAuthorisedForBuddy(
  item: CanvasItem,
  buddyId: string = DEFAULT_BUDDY_ID
): boolean {
  if (!isAiModeRuntimeAllowed()) return false;
  return isResourceAuthorisedForBuddy(item.buddyAccess, buddyId);
}

export function isCreativeCanvasAuthorisedForBuddy(
  canvas: CreativeCanvasDoc,
  buddyId: string = DEFAULT_BUDDY_ID
): boolean {
  if (!isAiModeRuntimeAllowed()) return false;
  return isResourceAuthorisedForBuddy(canvas.buddyAccess, buddyId);
}

export function isChatThreadAuthorisedForBuddy(
  thread: ChatThread,
  buddyId: string = DEFAULT_BUDDY_ID
): boolean {
  if (!isAiModeRuntimeAllowed()) return false;
  return isResourceAuthorisedForBuddy(thread.buddyAccess, buddyId);
}

export function isArchiveWholeAuthorisedForBuddy(
  record: ArchiveRecord,
  buddyId: string = DEFAULT_BUDDY_ID
): boolean {
  if (!isAiModeRuntimeAllowed()) return false;
  const access = record.buddyAccess;
  if (!access) return false;
  if (
    access.buddyWholePermissions &&
    Object.prototype.hasOwnProperty.call(access.buddyWholePermissions, buddyId)
  ) {
    return Boolean(access.buddyWholePermissions[buddyId]);
  }
  return Boolean(access.allowWholeConversation);
}

export function isArchiveMessageAuthorisedForBuddy(
  record: ArchiveRecord,
  messageId: string,
  buddyId: string = DEFAULT_BUDDY_ID
): boolean {
  if (!isAiModeRuntimeAllowed()) return false;
  const access = record.buddyAccess;
  if (!access) return false;

  const perBuddyMsgs = access.buddyMessagePermissions?.[buddyId];
  if (
    perBuddyMsgs &&
    Object.prototype.hasOwnProperty.call(perBuddyMsgs, messageId)
  ) {
    return Boolean(perBuddyMsgs[messageId]);
  }

  if (
    access.buddyWholePermissions &&
    Object.prototype.hasOwnProperty.call(access.buddyWholePermissions, buddyId)
  ) {
    return Boolean(access.buddyWholePermissions[buddyId]);
  }

  if (access.allowWholeConversation) {
    return true;
  }

  return Boolean(access.messagePermissions?.[messageId]);
}

export function isAnnotationAuthorisedForBuddy(
  annotation: MessageAnnotation,
  parentMessageAuthorised: boolean,
  buddyId: string = DEFAULT_BUDDY_ID
): boolean {
  if (!isAiModeRuntimeAllowed()) return false;
  // Private annotations NEVER leak even if the parent message is authorised.
  if (annotation.visibilityMode === 'private') {
    return false;
  }
  // Unauthorized parent messages NEVER leak through an annotation.
  if (!parentMessageAuthorised) {
    return false;
  }
  if (annotation.visibilityMode === 'inherit') {
    return true;
  }
  // 'custom' per-Buddy override
  return isResourceAuthorisedForBuddy(annotation.buddyAccess, buddyId);
}

export function getEffectiveAnnotationStatus(
  annotation: MessageAnnotation
): ContentStatus {
  if (annotation.contentStatus) return annotation.contentStatus;
  if (annotation.category === 'outdated') return 'outdated';
  if (annotation.category === 'incorrect') return 'incorrect';
  if (annotation.category === 'needs_review') return 'needs_review';
  return 'current';
}

export function formatAnnotationCategoryTag(category: AnnotationCategory): string {
  switch (category) {
    case 'outdated':
      return 'Outdated';
    case 'incorrect':
      return 'Incorrect';
    case 'important':
      return 'Important';
    case 'needs_review':
      return 'Needs Review';
    case 'additional_context':
      return 'Additional Context';
    case 'personal_note':
      return 'Personal Note';
  }
}

// ---------------------------------------------------------------------------
// 2. Content Extraction Helpers
// ---------------------------------------------------------------------------

export function extractCanvasItemText(item: CanvasItem): string {
  const parts: string[] = [];
  if (item.title.trim()) parts.push(item.title.trim());
  if (item.content.trim()) parts.push(item.content.trim());
  if (item.textPreview?.trim()) parts.push(item.textPreview.trim());
  if (item.url?.trim() && item.url.trim() !== 'https://') parts.push(`URL: ${item.url.trim()}`);
  if (item.fileName?.trim() && item.fileName.trim() !== item.title.trim()) {
    parts.push(`File: ${item.fileName.trim()}`);
  }
  return parts.join('\n').trim();
}

export function extractCreativeCanvasText(canvas: CreativeCanvasDoc): string {
  const sortedElements = [...(canvas.elements ?? [])].sort(
    (a, b) => a.y - b.y || a.x - b.x || a.zIndex - b.zIndex
  );
  const lines: string[] = [];
  for (const el of sortedElements) {
    const title = el.title?.trim();
    const text = el.text?.trim();
    const preview = el.textPreview?.trim();
    const url = el.url?.trim();
    const labelParts = [title, text, preview, url].filter(Boolean);
    if (labelParts.length > 0) {
      lines.push(`[${el.kind}] ${labelParts.join(' — ')}`);
    }
  }
  for (const conn of canvas.connections ?? []) {
    if (conn.label?.trim()) {
      lines.push(`[connection] ${conn.label.trim()}`);
    }
  }
  return lines.join('\n').trim();
}

// ---------------------------------------------------------------------------
// 3. Multilingual Tokenization & Relevance Scoring (Zero External Vector DB)
// ---------------------------------------------------------------------------

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'is',
  'are',
  'was',
  'were',
  'be',
  'to',
  'of',
  'in',
  'on',
  'at',
  'for',
  'with',
  'by',
  'about',
  'what',
  'who',
  'when',
  'where',
  'why',
  'how',
  'can',
  'you',
  'tell',
  'me',
  'my',
  'this',
  'that',
  'please',
  'do',
  'does',
  'did',
]);

export function tokenizeForRelevance(text: string): string[] {
  const normalized = text.toLowerCase().trim();
  if (!normalized) return [];

  const tokens = new Set<string>();
  // Latin / alphanumeric words
  const latinMatches = normalized.match(/[a-z0-9_-]{2,}/g) ?? [];
  for (const word of latinMatches) {
    if (!STOP_WORDS.has(word)) tokens.add(word);
  }

  // CJK characters & bigrams (Chinese, Japanese Kanji/Kana, Korean Hangul)
  const cjkChunks =
    normalized.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]{2,}/g) ?? [];
  for (const chunk of cjkChunks) {
    tokens.add(chunk);
    for (let i = 0; i < chunk.length - 1; i++) {
      tokens.add(chunk.slice(i, i + 2));
    }
  }

  return Array.from(tokens);
}

function scoreTextRelevance(
  query: string,
  queryTokens: string[],
  haystack: string,
  status: ContentStatus,
  updatedAt: number,
  now: number
): number {
  const lowerHay = haystack.toLowerCase();
  const cleanQuery = query.trim().toLowerCase();

  let tokenHits = 0;
  for (const tok of queryTokens) {
    if (lowerHay.includes(tok)) {
      tokenHits += tok.length >= 4 ? 3 : 2;
    }
  }

  const exactPhraseBoost =
    cleanQuery.length >= 4 && lowerHay.includes(cleanQuery) ? 8 : 0;

  // Mild baseline score when query is conversational/broad ("summarize", "what do we have", etc.)
  const basePresence = queryTokens.length === 0 ? 1 : 0.25;
  const rawMatch = tokenHits + exactPhraseBoost + basePresence;

  // Status preference: current > needs_review/unverified > outdated/incorrect
  const statusMultiplier =
    status === 'current'
      ? 1.25
      : status === 'needs_review' || status === 'unverified'
        ? 0.95
        : 0.78;

  // Slight recency tie-breaker (up to +0.5 for items updated within 7 days)
  const ageDays = Math.max(0, (now - updatedAt) / (1000 * 60 * 60 * 24));
  const recencyBoost = Math.max(0, 0.5 - ageDays * 0.02);

  return rawMatch * statusMultiplier + recencyBoost;
}

// ---------------------------------------------------------------------------
// 4. Summary Counts Helper (Multi-Workspace)
// ---------------------------------------------------------------------------

export function getAuthorisedWorkspaceCounts(params: {
  buddyId?: string;
  canvasItems?: CanvasItem[];
  creativeCanvases?: CreativeCanvasDoc[];
  archiveRecords?: ArchiveRecord[];
  chatThreads?: ChatThread[];
  messageAnnotations?: MessageAnnotation[];
}): AuthorisedWorkspaceSummaryCounts {
  if (!isAiModeRuntimeAllowed()) {
    return {
      messySpaceItems: 0,
      creativeCanvases: 0,
      archiveConversations: 0,
      archiveMessages: 0,
      chatThreads: 0,
      authorisedAnnotations: 0,
      privateHiddenAnnotations: 0,
      totalAuthorisedUnits: 0,
    };
  }

  const buddyId = params.buddyId ?? DEFAULT_BUDDY_ID;
  const canvasItems = params.canvasItems ?? [];
  const creativeCanvases = params.creativeCanvases ?? [];
  const archiveRecords = params.archiveRecords ?? [];
  const chatThreads = params.chatThreads ?? [];
  const messageAnnotations = params.messageAnnotations ?? [];

  const messySpaceCount = canvasItems.filter((it) =>
    isCanvasItemAuthorisedForBuddy(it, buddyId)
  ).length;

  const creativeCanvasCount = creativeCanvases.filter((cc) =>
    isCreativeCanvasAuthorisedForBuddy(cc, buddyId)
  ).length;

  let archiveConversations = 0;
  let archiveMessages = 0;
  const archiveMsgAuthMap = new Map<string, boolean>();

  for (const rec of archiveRecords) {
    const msgs = rec.editedMessages ?? rec.rawMessages;
    let convAuthCount = 0;
    for (const msg of msgs) {
      const ok = isArchiveMessageAuthorisedForBuddy(rec, msg.id, buddyId);
      archiveMsgAuthMap.set(`${rec.id}::${msg.id}`, ok);
      if (ok) convAuthCount++;
    }
    if (convAuthCount > 0) {
      archiveConversations++;
      archiveMessages += convAuthCount;
    }
  }

  const authorisedThreadIds = new Set<string>();
  for (const th of chatThreads) {
    if (isChatThreadAuthorisedForBuddy(th, buddyId)) {
      authorisedThreadIds.add(th.id);
    }
  }

  let authorisedAnnotations = 0;
  let privateHiddenAnnotations = 0;

  for (const ann of messageAnnotations) {
    const parentAuthorised =
      ann.targetKind === 'archive_message'
        ? Boolean(archiveMsgAuthMap.get(`${ann.containerId}::${ann.messageId}`))
        : authorisedThreadIds.has(ann.containerId);

    if (isAnnotationAuthorisedForBuddy(ann, parentAuthorised, buddyId)) {
      authorisedAnnotations++;
    } else if (parentAuthorised && ann.visibilityMode === 'private') {
      privateHiddenAnnotations++;
    }
  }

  return {
    messySpaceItems: messySpaceCount,
    creativeCanvases: creativeCanvasCount,
    archiveConversations,
    archiveMessages,
    chatThreads: authorisedThreadIds.size,
    authorisedAnnotations,
    privateHiddenAnnotations,
    totalAuthorisedUnits:
      messySpaceCount +
      creativeCanvasCount +
      archiveConversations +
      authorisedThreadIds.size,
  };
}

// ---------------------------------------------------------------------------
// 5. Unified Context Retrieval & Prompt Assembly
// ---------------------------------------------------------------------------

export function retrieveAuthorisedBuddyContext(
  params: RetrieveBuddyContextParams
): BuddyRetrievedContext {
  const buddyId = params.buddyId ?? DEFAULT_BUDDY_ID;
  const counts = getAuthorisedWorkspaceCounts({
    buddyId,
    canvasItems: params.canvasItems,
    creativeCanvases: params.creativeCanvases,
    archiveRecords: params.archiveRecords,
    chatThreads: params.chatThreads,
    messageAnnotations: params.messageAnnotations,
  });

  if (!isAiModeRuntimeAllowed()) {
    return {
      blockedByAntiAiMode: true,
      buddyId,
      units: [],
      sourceRefs: [],
      systemContextBlock: '',
      conflictWarnings: [],
      counts,
    };
  }

  const now = Date.now();
  const maxSources = params.maxSources ?? 8;
  const maxChars = params.maxChars ?? 8500;
  const queryTokens = tokenizeForRelevance(params.query);

  const spaceNameMap = new Map(
    (params.messySpaces ?? []).map((sp) => [sp.id, sp.title])
  );

  // Index annotations by `${targetKind}::${containerId}::${messageId}`
  const annotationsByKey = new Map<string, MessageAnnotation[]>();
  for (const ann of params.messageAnnotations ?? []) {
    const key = `${ann.targetKind}::${ann.containerId}::${ann.messageId}`;
    const list = annotationsByKey.get(key) ?? [];
    list.push(ann);
    annotationsByKey.set(key, list);
  }

  const candidates: RetrievedContextUnit[] = [];

  // A. Messy Space Items (strict opt-in per item)
  for (const item of params.canvasItems ?? []) {
    if (!isCanvasItemAuthorisedForBuddy(item, buddyId)) continue;
    const body = extractCanvasItemText(item);
    if (!body) continue;

    const status: ContentStatus = item.contentStatus ?? 'current';
    const spaceLabel = item.spaceId ? spaceNameMap.get(item.spaceId) : undefined;
    const score = scoreTextRelevance(
      params.query,
      queryTokens,
      `${item.title} ${body} ${spaceLabel ?? ''}`,
      status,
      item.updatedAt,
      now
    );

    const hasStatusWarning = status === 'outdated' || status === 'incorrect';
    const warnings = hasStatusWarning
      ? [
          `Messy Space item "${item.title || item.id}" is marked ${status.toUpperCase()} (do not treat as current truth without checking newer sources).`,
        ]
      : [];

    const structuredText = [
      `[SOURCE: Messy Space Item | Title: "${item.title || item.fileName || item.id}"${spaceLabel ? ` | Space: "${spaceLabel}"` : ''} | Status: ${status.toUpperCase()} | Updated: ${new Date(item.updatedAt).toISOString()}]`,
      hasStatusWarning
        ? `NOTE: This item has status "${status}". Present as historical/superseded unless corroborated by current material.`
        : null,
      body.slice(0, 1400),
    ]
      .filter(Boolean)
      .join('\n');

    candidates.push({
      ref: {
        id: `ctx_space_${item.id}`,
        sourceType: 'messy_space_item',
        sourceId: item.id,
        title: item.title || item.fileName || item.id,
        subtitle: spaceLabel,
        contentStatus: status,
        matchedAnnotationCount: 0,
        hasOutdatedOrIncorrectWarning: hasStatusWarning,
        excerptPreview: body.slice(0, 140),
        updatedAt: item.updatedAt,
      },
      score,
      structuredText,
      outdatedOrIncorrectFindings: warnings,
      matchedAnnotations: [],
    });
  }

  // B. Creative Canvases (strict opt-in per canvas; extracts text/notes on canvas without leaking un-authorized Messy Space items)
  for (const canvas of params.creativeCanvases ?? []) {
    if (!isCreativeCanvasAuthorisedForBuddy(canvas, buddyId)) continue;
    const body = extractCreativeCanvasText(canvas);
    const status: ContentStatus = canvas.contentStatus ?? 'current';
    const combinedText = body || `[Creative Canvas title: ${canvas.title}]`;
    const score = scoreTextRelevance(
      params.query,
      queryTokens,
      `${canvas.title} ${combinedText}`,
      status,
      canvas.updatedAt,
      now
    );

    const hasStatusWarning = status === 'outdated' || status === 'incorrect';
    const warnings = hasStatusWarning
      ? [
          `Creative Canvas "${canvas.title}" is marked ${status.toUpperCase()}.`,
        ]
      : [];

    const structuredText = [
      `[SOURCE: Creative Canvas | Title: "${canvas.title}" | Status: ${status.toUpperCase()} | Updated: ${new Date(canvas.updatedAt).toISOString()}]`,
      hasStatusWarning
        ? `NOTE: This canvas has status "${status}". Present as historical/superseded unless corroborated.`
        : null,
      combinedText.slice(0, 1800),
    ]
      .filter(Boolean)
      .join('\n');

    candidates.push({
      ref: {
        id: `ctx_cc_${canvas.id}`,
        sourceType: 'creative_canvas',
        sourceId: canvas.id,
        title: canvas.title,
        subtitle: `${canvas.elements.length} elements`,
        contentStatus: status,
        matchedAnnotationCount: 0,
        hasOutdatedOrIncorrectWarning: hasStatusWarning,
        excerptPreview: combinedText.slice(0, 140),
        updatedAt: canvas.updatedAt,
      },
      score,
      structuredText,
      outdatedOrIncorrectFindings: warnings,
      matchedAnnotations: [],
    });
  }

  // C. AI Conversation Archive & External Imports (per-message permissions + annotations + status)
  for (const rec of params.archiveRecords ?? []) {
    const msgs = rec.editedMessages ?? rec.rawMessages;
    const authorisedMsgs: ArchiveMessage[] = msgs.filter((m) =>
      isArchiveMessageAuthorisedForBuddy(rec, m.id, buddyId)
    );
    if (authorisedMsgs.length === 0) continue;

    const recordStatus: ContentStatus = rec.contentStatus ?? 'current';
    const displayTitle = rec.editedTitle ?? rec.title;
    const isExternalImport =
      rec.origin === 'imported' ||
      Boolean(rec.sourcePlatform && rec.sourcePlatform !== 'other') ||
      Boolean(rec.sourceConversationId);

    const msgEntries: string[] = [];
    const matchedAnnotations: RetrievedAnnotationEntry[] = [];
    const warnings: string[] = [];
    let hiddenPrivateCount = 0;

    if (recordStatus === 'outdated' || recordStatus === 'incorrect') {
      warnings.push(
        `Archived conversation "${displayTitle}" is marked ${recordStatus.toUpperCase()}.`
      );
    }

    // Score each authorised message + its authorised annotations when a conversation is long
    const scoredMsgs = authorisedMsgs.map((m, idx) => {
      const anns =
        annotationsByKey.get(`archive_message::${rec.id}::${m.id}`) ?? [];
      const authorisedAnns = anns.filter((ann) =>
        isAnnotationAuthorisedForBuddy(ann, true, buddyId)
      );
      hiddenPrivateCount += anns.filter(
        (ann) => ann.visibilityMode === 'private'
      ).length;

      const annHay = authorisedAnns.map((a) => a.content).join(' ');
      const msgStatus: ContentStatus = authorisedAnns.some(
        (a) => getEffectiveAnnotationStatus(a) === 'incorrect'
      )
        ? 'incorrect'
        : authorisedAnns.some(
              (a) => getEffectiveAnnotationStatus(a) === 'outdated'
            )
          ? 'outdated'
          : recordStatus;

      const msgScore = scoreTextRelevance(
        params.query,
        queryTokens,
        `${m.content} ${annHay}`,
        msgStatus,
        m.timestamp || rec.updatedAt,
        now
      );

      return {
        msg: m,
        idx,
        authorisedAnns,
        msgStatus,
        msgScore,
      };
    });

    const selectedMsgs =
      scoredMsgs.length <= 10
        ? scoredMsgs
        : [...scoredMsgs]
            .sort((a, b) => b.msgScore - a.msgScore || b.idx - a.idx)
            .slice(0, 10)
            .sort((a, b) => a.idx - b.idx);

    const combinedHaystackParts: string[] = [displayTitle];

    if (
      rec.userNotes?.trim() &&
      isArchiveWholeAuthorisedForBuddy(rec, buddyId)
    ) {
      combinedHaystackParts.push(rec.userNotes.trim());
      msgEntries.push(`[Archive User Notes] ${rec.userNotes.trim()}`);
    }

    for (const item of selectedMsgs) {
      const { msg, authorisedAnns } = item;
      const speaker = msg.speakerName || msg.role;
      combinedHaystackParts.push(msg.content);

      const hasOutdatedAnn = authorisedAnns.some(
        (a) =>
          a.category === 'outdated' ||
          getEffectiveAnnotationStatus(a) === 'outdated'
      );
      const hasIncorrectAnn = authorisedAnns.some(
        (a) =>
          a.category === 'incorrect' ||
          getEffectiveAnnotationStatus(a) === 'incorrect'
      );

      const statusFlag = hasIncorrectAnn
        ? ' [MARKED INCORRECT BY USER ANNOTATION — DO NOT ASSERT AS CURRENT FACT]'
        : hasOutdatedAnn
          ? ' [MARKED OUTDATED BY USER ANNOTATION — HISTORICAL ONLY]'
          : '';

      msgEntries.push(
        `[ORIGINAL MESSAGE | ${speaker}${statusFlag}]: ${msg.content}`
      );

      for (const ann of authorisedAnns) {
        const effStatus = getEffectiveAnnotationStatus(ann);
        matchedAnnotations.push({ annotation: ann, effectiveStatus: effStatus });
        combinedHaystackParts.push(ann.content);
        const catTag = formatAnnotationCategoryTag(ann.category);
        msgEntries.push(
          `  -> [USER ANNOTATION | Category: ${catTag} | Status: ${effStatus.toUpperCase()}]: ${ann.content}`
        );
        if (effStatus === 'outdated' || effStatus === 'incorrect') {
          warnings.push(
            `Message in "${displayTitle}" (${speaker}) is annotated ${catTag.toUpperCase()}: "${ann.content}"`
          );
        }
      }
    }

    const totalArchiveScore = scoreTextRelevance(
      params.query,
      queryTokens,
      combinedHaystackParts.join(' '),
      recordStatus,
      rec.updatedAt,
      now
    );

    const hasWarning =
      warnings.length > 0 ||
      recordStatus === 'outdated' ||
      recordStatus === 'incorrect';

    const sourceType = isExternalImport ? 'external_import' : 'archive_record';
    const platformLabel = rec.sourcePlatform
      ? `${rec.sourcePlatform.toUpperCase()}`
      : 'Archive';

    const structuredText = [
      `[SOURCE: ${isExternalImport ? 'External Import' : 'AI Conversation Archive'} (${platformLabel}) | Title: "${displayTitle}" | Authorised Messages: ${authorisedMsgs.length}/${msgs.length} | Status: ${recordStatus.toUpperCase()} | Updated: ${new Date(rec.updatedAt).toISOString()}]`,
      rec.sourceProject?.sourceProjectName
        ? `Source Project: ${rec.sourceProject.sourceProjectName}`
        : null,
      msgEntries.join('\n').slice(0, 2600),
    ]
      .filter(Boolean)
      .join('\n');

    candidates.push({
      ref: {
        id: `ctx_arch_${rec.id}`,
        sourceType,
        sourceId: rec.id,
        title: displayTitle,
        subtitle: `${authorisedMsgs.length}/${msgs.length} msgs · ${platformLabel}`,
        contentStatus: recordStatus,
        matchedAnnotationCount: matchedAnnotations.length,
        hiddenPrivateAnnotationCount: hiddenPrivateCount,
        hasOutdatedOrIncorrectWarning: hasWarning,
        excerptPreview: authorisedMsgs[0]?.content.slice(0, 140),
        updatedAt: rec.updatedAt,
      },
      score: totalArchiveScore,
      structuredText,
      outdatedOrIncorrectFindings: warnings,
      matchedAnnotations,
    });
  }

  // D. Other Buddy Chat Threads (only when explicitly authorised via buddyAccess)
  for (const thread of params.chatThreads ?? []) {
    if (thread.id === params.activeThreadId) continue;
    if (!isChatThreadAuthorisedForBuddy(thread, buddyId)) continue;
    if (thread.messages.length === 0) continue;

    const status: ContentStatus = thread.contentStatus ?? 'current';
    const msgEntries: string[] = [];
    const matchedAnnotations: RetrievedAnnotationEntry[] = [];
    const warnings: string[] = [];
    let hiddenPrivateCount = 0;

    const recentMsgs = thread.messages.slice(-8);
    const haystackParts: string[] = [thread.title];

    for (const msg of recentMsgs) {
      const anns =
        annotationsByKey.get(`chat_message::${thread.id}::${msg.id}`) ?? [];
      const authorisedAnns = anns.filter((ann) =>
        isAnnotationAuthorisedForBuddy(ann, true, buddyId)
      );
      hiddenPrivateCount += anns.filter(
        (ann) => ann.visibilityMode === 'private'
      ).length;

      const hasIncorrectAnn = authorisedAnns.some(
        (a) =>
          a.category === 'incorrect' ||
          getEffectiveAnnotationStatus(a) === 'incorrect'
      );
      const hasOutdatedAnn = authorisedAnns.some(
        (a) =>
          a.category === 'outdated' ||
          getEffectiveAnnotationStatus(a) === 'outdated'
      );
      const statusFlag = hasIncorrectAnn
        ? ' [MARKED INCORRECT BY USER ANNOTATION]'
        : hasOutdatedAnn
          ? ' [MARKED OUTDATED BY USER ANNOTATION]'
          : '';

      haystackParts.push(msg.content);
      msgEntries.push(`[ORIGINAL MESSAGE | ${msg.role}${statusFlag}]: ${msg.content}`);

      for (const ann of authorisedAnns) {
        const effStatus = getEffectiveAnnotationStatus(ann);
        matchedAnnotations.push({ annotation: ann, effectiveStatus: effStatus });
        haystackParts.push(ann.content);
        const catTag = formatAnnotationCategoryTag(ann.category);
        msgEntries.push(
          `  -> [USER ANNOTATION | Category: ${catTag} | Status: ${effStatus.toUpperCase()}]: ${ann.content}`
        );
        if (effStatus === 'outdated' || effStatus === 'incorrect') {
          warnings.push(
            `Message in Buddy chat "${thread.title}" is annotated ${catTag.toUpperCase()}: "${ann.content}"`
          );
        }
      }
    }

    const score = scoreTextRelevance(
      params.query,
      queryTokens,
      haystackParts.join(' '),
      status,
      thread.updatedAt,
      now
    );

    candidates.push({
      ref: {
        id: `ctx_chat_${thread.id}`,
        sourceType: 'chat_thread',
        sourceId: thread.id,
        title: thread.title,
        subtitle: `${thread.messages.length} msgs`,
        contentStatus: status,
        matchedAnnotationCount: matchedAnnotations.length,
        hiddenPrivateAnnotationCount: hiddenPrivateCount,
        hasOutdatedOrIncorrectWarning:
          warnings.length > 0 ||
          status === 'outdated' ||
          status === 'incorrect',
        excerptPreview: recentMsgs[recentMsgs.length - 1]?.content.slice(0, 140),
        updatedAt: thread.updatedAt,
      },
      score,
      structuredText: [
        `[SOURCE: Authorised Buddy Chat Thread | Title: "${thread.title}" | Status: ${status.toUpperCase()}]`,
        msgEntries.join('\n').slice(0, 1800),
      ].join('\n'),
      outdatedOrIncorrectFindings: warnings,
      matchedAnnotations,
    });
  }

  // Filter / Rank Candidates cleanly within context budget
  // When queryTokens exist, prioritize items with actual keyword matches when available,
  // while still keeping top recent items if nothing matched keywords cleanly.
  const ranked = [...candidates].sort(
    (a, b) => b.score - a.score || b.ref.updatedAt - a.ref.updatedAt
  );

  // If query has specific keywords and at least one candidate clearly matched (> 1.5),
  // prefer relevant matches first instead of flooding the prompt with unrelated items.
  const hasStrongKeywordMatch =
    queryTokens.length > 0 && ranked.some((c) => c.score >= 2.0);
  const filtered = hasStrongKeywordMatch
    ? ranked.filter((c) => c.score >= 1.2).slice(0, maxSources)
    : ranked.slice(0, maxSources);

  const selectedUnits: RetrievedContextUnit[] = [];
  let charBudget = 0;

  for (const unit of filtered) {
    if (
      selectedUnits.length > 0 &&
      charBudget + unit.structuredText.length > maxChars
    ) {
      continue;
    }
    selectedUnits.push(unit);
    charBudget += unit.structuredText.length;
  }

  const conflictWarnings = Array.from(
    new Set(selectedUnits.flatMap((u) => u.outdatedOrIncorrectFindings))
  );

  const systemContextBlock =
    selectedUnits.length === 0
      ? ''
      : [
          '=== AUTHORISED CREATIVE WORKSPACE CONTEXT ===',
          'Rules for reading these authorised materials:',
          '1. Distinguish [ORIGINAL MESSAGE] from [USER ANNOTATION]. Never confuse user notes/corrections with the original AI/user message.',
          '2. Prefer [Status: CURRENT] sources over [OUTDATED], [INCORRECT], [NEEDS_REVIEW], or [UNVERIFIED] content.',
          '3. When a message or item is marked OUTDATED or INCORRECT (either by item status or user annotation), DO NOT state the outdated/incorrect claim as current fact. Explain clearly that it is marked outdated/incorrect and rely on the user annotation or current sources.',
          '4. If unresolved contradictions exist across authorised sources, explicitly flag the conflict instead of silently picking one side.',
          '5. Never fabricate access to unauthorised materials.',
          '',
          ...selectedUnits.map((u) => u.structuredText),
          conflictWarnings.length > 0
            ? `\n[DETECTED STATUS / ANNOTATION WARNINGS]:\n${conflictWarnings
                .map((w) => `- ${w}`)
                .join('\n')}`
            : '',
          '=== END AUTHORISED CONTEXT ===',
        ]
          .filter(Boolean)
          .join('\n\n');

  return {
    blockedByAntiAiMode: false,
    buddyId,
    units: selectedUnits,
    sourceRefs: selectedUnits.map((u) => u.ref),
    systemContextBlock,
    conflictWarnings,
    counts,
  };
}
