import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  AiSummarySections,
  AppLanguage,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  SelectableSummarySource,
  SummaryCitation,
  SummaryEpistemicType,
  SummarySectionKey,
  SummarySourceSnapshot,
  SummaryStatement,
} from '../types/models';
import { getTranslations } from '../i18n/I18nContext';
import { getExternalPlatformLabels } from './archiveImporter';

export interface SummarySectionMeta {
  key: SummarySectionKey;
  title: string;
  englishLabel: string;
  description: string;
}

const SECTION_KEYS: SummarySectionKey[] = [
  'overall_concept',
  'main_themes',
  'character_overview',
  'character_relationships',
  'worldbuilding_overview',
  'established_info',
  'undecided_info',
  'timeline',
  'potential_contradictions',
  'open_questions',
  'interesting_connections',
];

export function getSummarySectionMeta(
  language: AppLanguage = 'zh-TW'
): SummarySectionMeta[] {
  const sections = getTranslations(language).preview.mode2.sections;
  const enSections = getTranslations('en').preview.mode2.sections;
  return SECTION_KEYS.map((key) => ({
    key,
    title: sections[key].title,
    englishLabel: enSections[key].title,
    description: sections[key].description,
  }));
}

export const SUMMARY_SECTION_META: SummarySectionMeta[] =
  getSummarySectionMeta('zh-TW');

export function createEmptySummarySections(): AiSummarySections {
  return {
    overall_concept: [],
    main_themes: [],
    character_overview: [],
    character_relationships: [],
    worldbuilding_overview: [],
    established_info: [],
    undecided_info: [],
    timeline: [],
    potential_contradictions: [],
    open_questions: [],
    interesting_connections: [],
  };
}

/**
 * Collects all selectable sources across Messy Space, Chat with Buddies, and External AI Archives.
 * External AI Archives are strictly filtered by per-conversation / per-message `buddyAccess` permissions.
 */
export function collectSelectableSummarySources(
  canvasItems: CanvasItem[],
  chatThreads: ChatThread[],
  archiveRecords: ArchiveRecord[],
  language: AppLanguage = 'zh-TW'
): SelectableSummarySource[] {
  const t = getTranslations(language);
  const svc = t.services;
  const platformLabels = getExternalPlatformLabels(language);
  const sources: SelectableSummarySource[] = [];

  // 1. Messy Space items (notes, long notes, urls, documents, image descriptions/OCR)
  for (const item of canvasItems) {
    if (item.type === 'note' || item.type === 'long_note' || item.type === 'url') {
      const bodyParts = [
        item.content?.trim(),
        item.url ? svc.sourceReferenceUrlPrefix(item.url) : '',
      ].filter(Boolean);
      const excerpt = bodyParts.join('\n') || svc.sourceEmptyNoteExcerpt;
      sources.push({
        sourceId: `canvas_${item.id}`,
        originalItemId: item.id,
        kind: 'canvas_note',
        title:
          item.title?.trim() ||
          (item.type === 'url' ? t.app.quickAddUrlTitle : t.app.unnamedItem),
        subtitle:
          item.type === 'long_note'
            ? svc.sourceLongNoteSubtitle
            : item.type === 'url'
              ? svc.sourceUrlSubtitle
              : svc.sourceNoteSubtitle,
        excerptText: excerpt,
        charCount: excerpt.length,
        isAuthorised: true,
      });
    } else if (item.type === 'document') {
      const docBody = [
        item.textPreview?.trim(),
        item.content &&
        item.content !== '已保存於本機瀏覽器資料庫' &&
        item.content !== '已儲存於本機瀏覽器資料庫' &&
        item.content !== t.space.docSavedDefault
          ? item.content.trim()
          : '',
      ]
        .filter(Boolean)
        .join('\n');
      const excerpt =
        docBody || svc.sourceDocNoPreview(item.fileName || item.title || t.app.unnamedItem);
      sources.push({
        sourceId: `canvas_${item.id}`,
        originalItemId: item.id,
        kind: 'canvas_document',
        title: item.title?.trim() || item.fileName || t.app.unnamedItem,
        subtitle: item.fileName
          ? svc.sourceDocSubtitle(item.fileName)
          : svc.sourceDocDefaultSubtitle,
        excerptText: excerpt,
        charCount: excerpt.length,
        isAuthorised: true,
      });
    } else if (item.type === 'image') {
      const imgText = item.content?.trim();
      const displayTitle = item.title?.trim() || item.fileName || t.app.unnamedItem;
      const excerpt = imgText
        ? svc.sourceImageWithDescExcerpt(displayTitle, imgText)
        : svc.sourceImageNoDescExcerpt(displayTitle);
      sources.push({
        sourceId: `canvas_${item.id}`,
        originalItemId: item.id,
        kind: 'canvas_image',
        title: displayTitle,
        subtitle: imgText ? svc.sourceImageWithDescSubtitle : svc.sourceImageNoDescSubtitle,
        excerptText: excerpt,
        charCount: excerpt.length,
        isAuthorised: true,
      });
    }
  }

  // 2. Chat with Buddies conversations (explicitly opt-in per conversation)
  for (const thread of chatThreads) {
    if (!thread.messages || thread.messages.length === 0) continue;
    const transcript = thread.messages
      .map((m) => {
        const speaker =
          m.role === 'user'
            ? language === 'en'
              ? 'Creator'
              : '創作者'
            : language === 'en'
              ? 'Creative Buddy'
              : '創作夥伴';
        const attNote =
          m.attachments && m.attachments.length > 0
            ? language === 'en'
              ? ` [Attachments: ${m.attachments.map((a) => a.name).join(', ')}]`
              : ` [附件：${m.attachments.map((a) => a.name).join('、')}]`
            : '';
        return `${speaker}${attNote}: ${m.content}`;
      })
      .join('\n\n');

    sources.push({
      sourceId: `chat_${thread.id}`,
      originalItemId: thread.id,
      kind: 'buddy_chat',
      title: thread.title,
      subtitle: svc.sourceBuddyChatSubtitle(
        thread.messages.length,
        Boolean(thread.isArchived)
      ),
      excerptText: transcript,
      charCount: transcript.length,
      isAuthorised: true,
    });
  }

  // 3. External AI Archives — strictly respect explicit buddyAccess authorisation!
  for (const record of archiveRecords) {
    const access = record.buddyAccess;
    const baseMessages = record.editedMessages ?? record.rawMessages;
    const authorisedMessages = !access
      ? []
      : access.allowWholeConversation
        ? baseMessages
        : baseMessages.filter((msg) => Boolean(access.messagePermissions[msg.id]));

    const platformLabel = platformLabels[record.sourcePlatform ?? 'other'];

    if (authorisedMessages.length === 0) {
      // Physically keep excerptText empty so unauthorised content is NEVER sent to AI
      sources.push({
        sourceId: `archive_${record.id}`,
        originalItemId: record.id,
        kind: 'external_archive',
        title: record.editedTitle ?? record.title,
        subtitle: svc.sourceArchiveUnauthorisedSubtitle(platformLabel),
        excerptText: '',
        charCount: 0,
        authorisedMessageCount: 0,
        isAuthorised: false,
        lockReason: svc.sourceArchiveLockReason,
      });
      continue;
    }

    const transcriptParts: string[] = [];
    if (record.userNotes?.trim()) {
      transcriptParts.push(
        language === 'en'
          ? `Personal Notes: ${record.userNotes.trim()}`
          : `個人備註：${record.userNotes.trim()}`
      );
    }
    transcriptParts.push(
      ...authorisedMessages.map((m) => {
        const speaker =
          m.speakerName ??
          (m.role === 'user'
            ? language === 'en'
              ? 'User'
              : '使用者'
            : language === 'en'
              ? 'External AI'
              : '外部 AI');
        return `${speaker}: ${m.content}`;
      })
    );
    const excerpt = transcriptParts.join('\n\n');

    sources.push({
      sourceId: `archive_${record.id}`,
      originalItemId: record.id,
      kind: 'external_archive',
      title: record.editedTitle ?? record.title,
      subtitle: svc.sourceArchiveAuthorisedSubtitle(
        platformLabel,
        authorisedMessages.length
      ),
      excerptText: excerpt,
      charCount: excerpt.length,
      authorisedMessageCount: authorisedMessages.length,
      isAuthorised: true,
    });
  }

  return sources;
}

export function getConfiguredSummaryConnections(
  profiles: AiConnectionProfile[]
): AiConnectionProfile[] {
  return profiles.filter(
    (p) =>
      p.status === 'configured' &&
      p.category !== 'simulated' &&
      p.endpointUrl.trim().length > 0
  );
}

export function getPreferredSummaryConnection(
  profiles: AiConnectionProfile[],
  routing: AiFeatureRouting[]
): AiConnectionProfile | null {
  const configured = getConfiguredSummaryConnections(profiles);
  if (configured.length === 0) return null;

  const route = routing.find((r) => r.slot === 'creative_summary');
  if (route?.assignedProfileId) {
    const matched = configured.find((c) => c.id === route.assignedProfileId);
    if (matched) return matched;
  }

  return configured[0] ?? null;
}

function extractJsonObject(rawText: string, invalidJsonMessage: string): unknown {
  const trimmed = rawText.trim();
  // Strip optional markdown code fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error(invalidJsonMessage);
  }
}

function normalizeEpistemicType(raw: unknown): SummaryEpistemicType {
  if (raw === 'fact' || raw === 'ai_interpretation' || raw === 'unknown') {
    return raw;
  }
  return 'ai_interpretation';
}

function sanitizeGeneratedSections(
  rawObj: Record<string, unknown>,
  validSourceIds: Set<string>
): AiSummarySections {
  const sections = createEmptySummarySections();
  const root =
    rawObj.sections && typeof rawObj.sections === 'object'
      ? (rawObj.sections as Record<string, unknown>)
      : rawObj;

  for (const key of SECTION_KEYS) {
    const arr = root[key];
    if (!Array.isArray(arr)) continue;

    const cleaned: SummaryStatement[] = [];
    arr.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const obj = entry as Record<string, unknown>;
      const text = typeof obj.text === 'string' ? obj.text.trim() : '';
      if (!text) return;

      const rawCitations = Array.isArray(obj.citations) ? obj.citations : [];
      const validCitations: SummaryCitation[] = [];
      for (const c of rawCitations) {
        if (!c || typeof c !== 'object') continue;
        const cObj = c as Record<string, unknown>;
        const sid = typeof cObj.sourceId === 'string' ? cObj.sourceId.trim() : '';
        if (!sid || !validSourceIds.has(sid)) continue;
        const quote =
          typeof cObj.quote === 'string' ? cObj.quote.trim().slice(0, 220) : '';
        validCitations.push({ sourceId: sid, quote });
      }

      let epistemicType = normalizeEpistemicType(obj.epistemicType);
      // Strict grounding enforcement: a statement cannot claim to be a factual source claim without valid citation
      if (epistemicType === 'fact' && validCitations.length === 0) {
        epistemicType = 'ai_interpretation';
      }

      cleaned.push({
        id: `stmt_${key}_${Date.now()}_${idx}_${Math.random()
          .toString(36)
          .slice(2, 5)}`,
        text,
        epistemicType,
        citations: validCitations,
      });
    });

    sections[key] = cleaned;
  }

  return sections;
}

export async function generateGroundedAiSummary(params: {
  selectedSources: SelectableSummarySource[];
  connection: AiConnectionProfile;
  existingSummaries: AiSummaryRecord[];
  parentSummaryId?: string;
  customTitle?: string;
  language?: AppLanguage;
}): Promise<AiSummaryRecord> {
  const {
    selectedSources,
    connection,
    existingSummaries,
    parentSummaryId,
    customTitle,
    language = 'zh-TW',
  } = params;

  const svc = getTranslations(language).services;

  const authorisedSources = selectedSources.filter(
    (s) => s.isAuthorised && s.excerptText.trim().length > 0
  );

  if (authorisedSources.length === 0) {
    throw new Error(svc.summaryNeedSource);
  }

  if (
    connection.status !== 'configured' ||
    connection.category === 'simulated' ||
    !connection.endpointUrl.trim()
  ) {
    throw new Error(svc.summaryNeedConnection);
  }

  const snapshots: SummarySourceSnapshot[] = authorisedSources.map(
    ({ isAuthorised: _auth, lockReason: _reason, ...snap }) => snap
  );

  const sourcePayloadText = snapshots
    .map(
      (s) =>
        `=== SOURCE START ===\nSOURCE_ID: ${s.sourceId}\nTITLE: ${s.title}\nKIND: ${
          s.subtitle || s.kind
        }\nCONTENT:\n${s.excerptText.slice(0, 7000)}\n=== SOURCE END ===`
    )
    .join('\n\n');

  const systemPrompt =
    language === 'en'
      ? [
          'You are a structured creative synthesis assistant in Messy Inspiration (NOT a story continuation generator).',
          'Synthesise a grounded summary strictly from the provided SOURCE_ID blocks and obey these rules:',
          '1. Never invent missing character backstories, world rules, timelines, or details; never state speculation as established fact.',
          '2. When sources do not contain enough evidence for a detail, explicitly mark epistemicType as "unknown" and note that it is undecided or lacks evidence.',
          '3. Distinguish source facts ("fact"), AI interpretations ("ai_interpretation"), and open gaps ("unknown").',
          '4. Every "fact" statement MUST include at least one genuine citation whose sourceId matches one of the provided sources and whose quote excerpts the source.',
          '5. Write clearly in English matching the UI, without altering quotes from the sources.',
          '6. Output ONLY a single valid JSON object matching this schema:',
          JSON.stringify(
            {
              suggestedTitle: 'Concise title for this summary',
              sections: {
                overall_concept: [
                  {
                    text: 'Statement text',
                    epistemicType: 'fact | ai_interpretation | unknown',
                    citations: [{ sourceId: 'provided SOURCE_ID', quote: 'Source quote' }],
                  },
                ],
                main_themes: [],
                character_overview: [],
                character_relationships: [],
                worldbuilding_overview: [],
                established_info: [],
                undecided_info: [],
                timeline: [],
                potential_contradictions: [],
                open_questions: [],
                interesting_connections: [],
              },
            },
            null,
            2
          ),
        ].join('\n')
      : [
          '你是 Messy Inspiration 的結構化創作整理分析助手（非故事續寫工具）。',
          '請僅根據使用者提供的「已選取來源（SOURCE_ID 區塊）」整理創作摘要，必須嚴格遵守以下準則：',
          '1. 嚴禁捏造不存在的角色背景、世界觀規則、時間線或設定細節；不可把推測當成既定事實。',
          '2. 若來源資料不足以確定某項細節，必須明確標記 epistemicType 為 "unknown"，並在文字中說明資料不足或尚未確定。',
          '3. 區分「來源事實（epistemicType: "fact"）」、「AI 推論與解讀（epistemicType: "ai_interpretation"）」與「資料不足／尚未確定（epistemicType: "unknown"）」。',
          '4. 每一則 fact 條目都必須附上至少一筆來自上方來源的真實 citations（sourceId 必須完全相符，quote 必須為該來源中的相關原句或片段）。禁止偽造 sourceId。',
          '5. 全數使用繁體中文（不得使用簡體中文）。',
          '6. 必須僅輸出單一合法 JSON 物件，不要包含任何額外說明文字。JSON 格式如下：',
          JSON.stringify(
            {
              suggestedTitle: '為這份整合摘要取一個簡潔標題',
              sections: {
                overall_concept: [
                  {
                    text: '條目內容',
                    epistemicType: 'fact | ai_interpretation | unknown',
                    citations: [{ sourceId: '提供的SOURCE_ID', quote: '來源原文節錄' }],
                  },
                ],
                main_themes: [],
                character_overview: [],
                character_relationships: [],
                worldbuilding_overview: [],
                established_info: [],
                undecided_info: [],
                timeline: [],
                potential_contradictions: [],
                open_questions: [],
                interesting_connections: [],
              },
            },
            null,
            2
          ),
        ].join('\n');

  const userPrompt =
    language === 'en'
      ? `Here are the ${snapshots.length} selected sources for faithful structured synthesis:\n\n${sourcePayloadText}`
      : `以下為本次選取的 ${snapshots.length} 項來源資料，請進行忠於原文的結構化整理：\n\n${sourcePayloadText}`;

  const base = connection.endpointUrl.trim().replace(/\/+$/, '');
  const endpoint = base.endsWith('/chat/completions')
    ? base
    : base.endsWith('/v1')
      ? `${base}/chat/completions`
      : `${base}/v1/chat/completions`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (connection.apiKeySecret) {
    headers.Authorization = `Bearer ${connection.apiKeySecret}`;
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: connection.modelIdentifier.trim() || 'default',
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
  } catch {
    throw new Error(svc.summaryNetworkError(connection.displayName));
  }

  if (!response.ok) {
    throw new Error(svc.summaryHttpError(response.status));
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content;
  if (!rawContent || !rawContent.trim()) {
    throw new Error(svc.summaryEmptyResponse);
  }

  const parsed = extractJsonObject(
    rawContent,
    svc.summaryInvalidJson
  ) as Record<string, unknown>;
  const validSourceIds = new Set(snapshots.map((s) => s.sourceId));
  const sections = sanitizeGeneratedSections(parsed, validSourceIds);

  const maxVersion = existingSummaries.reduce(
    (max, item) => Math.max(max, item.versionNumber || 1),
    0
  );
  const now = Date.now();
  const modelTitle =
    typeof parsed.suggestedTitle === 'string' && parsed.suggestedTitle.trim()
      ? parsed.suggestedTitle.trim()
      : '';

  return {
    id: `summary_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title:
      customTitle?.trim() ||
      modelTitle ||
      svc.summaryDefaultTitle(maxVersion + 1),
    versionNumber: maxVersion + 1,
    parentSummaryId,
    createdAt: now,
    updatedAt: now,
    isUserEdited: false,
    connectionId: connection.id,
    connectionLabel: connection.displayName,
    modelLabel: connection.modelIdentifier.trim() || connection.displayName,
    sourceSnapshots: snapshots,
    sections,
  };
}
