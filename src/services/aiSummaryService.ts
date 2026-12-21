import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  AiSummarySections,
  AppLanguage,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeCanvasDoc,
  MessageAnnotation,
  SelectableSummarySource,
  SummaryCitation,
  SummaryEpistemicType,
  SummarySectionKey,
  SummarySourceSnapshot,
  SummaryStatement,
} from '../types/models';
import { getTranslations } from '../i18n/I18nContext';
import { getExternalPlatformLabels } from './archiveImporter';
import {
  DEFAULT_BUDDY_ID,
  extractCreativeCanvasText,
  formatAnnotationCategoryTag,
  getEffectiveAnnotationStatus,
  isAnnotationAuthorisedForBuddy,
  isArchiveMessageAuthorisedForBuddy,
  isArchiveWholeAuthorisedForBuddy,
  isCanvasItemAuthorisedForBuddy,
  isChatThreadAuthorisedForBuddy,
  isCreativeCanvasAuthorisedForBuddy,
} from './buddyContextService';
import { assertAiModeAllowed, isAiModeRuntimeAllowed } from './workspaceMode';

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

export interface CollectSummarySourcesOptions {
  creativeCanvases?: CreativeCanvasDoc[];
  messageAnnotations?: MessageAnnotation[];
  buddyId?: string;
}

/**
 * Collects all selectable sources across Messy Space, Creative Canvas, Chat with Buddies,
 * and External AI Archives. Strictly filters all sources by explicit Buddy read permissions
 * so unauthorised items or private annotations NEVER leak into excerpts.
 */
export function collectSelectableSummarySources(
  canvasItems: CanvasItem[],
  chatThreads: ChatThread[],
  archiveRecords: ArchiveRecord[],
  language: AppLanguage = 'zh-TW',
  options?: CollectSummarySourcesOptions
): SelectableSummarySource[] {
  if (!isAiModeRuntimeAllowed()) {
    return [];
  }

  const t = getTranslations(language);
  const svc = t.services;
  const platformLabels = getExternalPlatformLabels(language);
  const buddyId = options?.buddyId ?? DEFAULT_BUDDY_ID;
  const creativeCanvases = options?.creativeCanvases ?? [];
  const messageAnnotations = options?.messageAnnotations ?? [];
  const sources: SelectableSummarySource[] = [];

  const annotationsByKey = new Map<string, MessageAnnotation[]>();
  for (const ann of messageAnnotations) {
    const key = `${ann.targetKind}::${ann.containerId}::${ann.messageId}`;
    const arr = annotationsByKey.get(key) ?? [];
    arr.push(ann);
    annotationsByKey.set(key, arr);
  }

  // 1. Messy Space items (strictly opt-in per item)
  for (const item of canvasItems) {
    const isAuthorised = isCanvasItemAuthorisedForBuddy(item, buddyId);
    const statusTag =
      item.contentStatus && item.contentStatus !== 'current'
        ? ` [${item.contentStatus.toUpperCase()}]`
        : '';

    if (item.type === 'note' || item.type === 'long_note' || item.type === 'url') {
      const bodyParts = [
        item.content?.trim(),
        item.url ? svc.sourceReferenceUrlPrefix(item.url) : '',
      ].filter(Boolean);
      const excerpt = isAuthorised
        ? bodyParts.join('\n') || svc.sourceEmptyNoteExcerpt
        : '';
      sources.push({
        sourceId: `canvas_${item.id}`,
        originalItemId: item.id,
        kind: 'canvas_note',
        title: `${
          item.title?.trim() ||
          (item.type === 'url' ? t.app.quickAddUrlTitle : t.app.unnamedItem)
        }${statusTag}`,
        subtitle: isAuthorised
          ? item.type === 'long_note'
            ? svc.sourceLongNoteSubtitle
            : item.type === 'url'
              ? svc.sourceUrlSubtitle
              : svc.sourceNoteSubtitle
          : svc.sourceArchiveLockReason,
        excerptText: excerpt,
        charCount: excerpt.length,
        isAuthorised,
        lockReason: isAuthorised ? undefined : svc.sourceArchiveLockReason,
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
      const excerpt = isAuthorised
        ? docBody ||
          svc.sourceDocNoPreview(item.fileName || item.title || t.app.unnamedItem)
        : '';
      sources.push({
        sourceId: `canvas_${item.id}`,
        originalItemId: item.id,
        kind: 'canvas_document',
        title: `${item.title?.trim() || item.fileName || t.app.unnamedItem}${statusTag}`,
        subtitle: isAuthorised
          ? item.fileName
            ? svc.sourceDocSubtitle(item.fileName)
            : svc.sourceDocDefaultSubtitle
          : svc.sourceArchiveLockReason,
        excerptText: excerpt,
        charCount: excerpt.length,
        isAuthorised,
        lockReason: isAuthorised ? undefined : svc.sourceArchiveLockReason,
      });
    } else if (item.type === 'image') {
      const imgText = item.content?.trim();
      const displayTitle = item.title?.trim() || item.fileName || t.app.unnamedItem;
      const excerpt = isAuthorised
        ? imgText
          ? svc.sourceImageWithDescExcerpt(displayTitle, imgText)
          : svc.sourceImageNoDescExcerpt(displayTitle)
        : '';
      sources.push({
        sourceId: `canvas_${item.id}`,
        originalItemId: item.id,
        kind: 'canvas_image',
        title: `${displayTitle}${statusTag}`,
        subtitle: isAuthorised
          ? imgText
            ? svc.sourceImageWithDescSubtitle
            : svc.sourceImageNoDescSubtitle
          : svc.sourceArchiveLockReason,
        excerptText: excerpt,
        charCount: excerpt.length,
        isAuthorised,
        lockReason: isAuthorised ? undefined : svc.sourceArchiveLockReason,
      });
    }
  }

  // 1b. Creative Canvases (strictly opt-in per canvas)
  for (const canvas of creativeCanvases) {
    const isAuthorised = isCreativeCanvasAuthorisedForBuddy(canvas, buddyId);
    const extracted = isAuthorised ? extractCreativeCanvasText(canvas) : '';
    const statusTag =
      canvas.contentStatus && canvas.contentStatus !== 'current'
        ? ` [${canvas.contentStatus.toUpperCase()}]`
        : '';
    const excerpt = isAuthorised
      ? extracted || canvas.title
      : '';

    sources.push({
      sourceId: `cc_${canvas.id}`,
      originalItemId: canvas.id,
      kind: 'creative_canvas',
      title: `${canvas.title}${statusTag}`,
      subtitle: isAuthorised
        ? `${t.creativeCanvas.title} · ${canvas.elements.length}`
        : svc.sourceArchiveLockReason,
      excerptText: excerpt,
      charCount: excerpt.length,
      isAuthorised,
      lockReason: isAuthorised ? undefined : svc.sourceArchiveLockReason,
    });
  }

  // 2. Chat with Buddies conversations (strictly opt-in per conversation; private annotations stay hidden)
  for (const thread of chatThreads) {
    if (!thread.messages || thread.messages.length === 0) continue;
    const isAuthorised = isChatThreadAuthorisedForBuddy(thread, buddyId);

    const transcriptLabels: Record<
      AppLanguage,
      { creator: string; buddy: string; attPrefix: string; joiner: string }
    > = {
      en: { creator: 'Creator', buddy: 'Creative Buddy', attPrefix: 'Attachments: ', joiner: ', ' },
      'zh-TW': { creator: '創作者', buddy: '創作夥伴', attPrefix: '附件：', joiner: '、' },
      'zh-CN': { creator: '創作者', buddy: '創作夥伴', attPrefix: '附件：', joiner: '、' },
      ja: { creator: '制作者', buddy: '創作パートナー', attPrefix: '添付：', joiner: '・' },
      ko: { creator: '창작자', buddy: '창작 버디', attPrefix: '첨부: ', joiner: ', ' },
    };
    const tLab = transcriptLabels[language] ?? transcriptLabels['zh-TW'];

    const transcript = isAuthorised
      ? thread.messages
          .map((m) => {
            const speaker = m.role === 'user' ? tLab.creator : tLab.buddy;
            const attNote =
              m.attachments && m.attachments.length > 0
                ? ` [${tLab.attPrefix}${m.attachments.map((a) => a.name).join(tLab.joiner)}]`
                : '';
            const anns = (
              annotationsByKey.get(`chat_message::${thread.id}::${m.id}`) ?? []
            ).filter((ann) => isAnnotationAuthorisedForBuddy(ann, true, buddyId));
            const annText = anns
              .map(
                (a) =>
                  `\n  [Annotation | ${formatAnnotationCategoryTag(a.category)} | ${getEffectiveAnnotationStatus(a).toUpperCase()}]: ${a.content}`
              )
              .join('');
            return `${speaker}${attNote}: ${m.content}${annText}`;
          })
          .join('\n\n')
      : '';

    sources.push({
      sourceId: `chat_${thread.id}`,
      originalItemId: thread.id,
      kind: 'buddy_chat',
      title: thread.title,
      subtitle: isAuthorised
        ? svc.sourceBuddyChatSubtitle(
            thread.messages.length,
            Boolean(thread.isArchived)
          )
        : svc.sourceArchiveLockReason,
      excerptText: transcript,
      charCount: transcript.length,
      isAuthorised,
      lockReason: isAuthorised ? undefined : svc.sourceArchiveLockReason,
    });
  }

  // 3. External AI Archives — strictly respect per-Buddy / per-message `buddyAccess` & non-private annotations!
  for (const record of archiveRecords) {
    const baseMessages = record.editedMessages ?? record.rawMessages;
    const authorisedMessages = baseMessages.filter((msg) =>
      isArchiveMessageAuthorisedForBuddy(record, msg.id, buddyId)
    );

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

    const archiveLabels: Record<
      AppLanguage,
      { notesPrefix: string; user: string; ai: string }
    > = {
      en: { notesPrefix: 'Personal Notes: ', user: 'User', ai: 'External AI' },
      'zh-TW': { notesPrefix: '個人備註：', user: '使用者', ai: '外部 AI' },
      'zh-CN': { notesPrefix: '個人備註：', user: '使用者', ai: '外部 AI' },
      ja: { notesPrefix: '個人メモ：', user: 'ユーザー', ai: '外部 AI' },
      ko: { notesPrefix: '개인 메모: ', user: '사용자', ai: '외부 AI' },
    };
    const aLab = archiveLabels[language] ?? archiveLabels['zh-TW'];

    const transcriptParts: string[] = [];
    if (record.userNotes?.trim() && isArchiveWholeAuthorisedForBuddy(record, buddyId)) {
      transcriptParts.push(`${aLab.notesPrefix}${record.userNotes.trim()}`);
    }
    transcriptParts.push(
      ...authorisedMessages.map((m) => {
        const speaker =
          m.speakerName ?? (m.role === 'user' ? aLab.user : aLab.ai);
        const anns = (
          annotationsByKey.get(`archive_message::${record.id}::${m.id}`) ?? []
        ).filter((ann) => isAnnotationAuthorisedForBuddy(ann, true, buddyId));
        const annText = anns
          .map(
            (a) =>
              `\n  [Annotation | ${formatAnnotationCategoryTag(a.category)} | ${getEffectiveAnnotationStatus(a).toUpperCase()}]: ${a.content}`
          )
          .join('');
        return `${speaker}: ${m.content}${annText}`;
      })
    );
    const excerpt = transcriptParts.join('\n\n');
    const statusTag =
      record.contentStatus && record.contentStatus !== 'current'
        ? ` [${record.contentStatus.toUpperCase()}]`
        : '';

    sources.push({
      sourceId: `archive_${record.id}`,
      originalItemId: record.id,
      kind: 'external_archive',
      title: `${record.editedTitle ?? record.title}${statusTag}`,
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
  signal?: AbortSignal;
}): Promise<AiSummaryRecord> {
  assertAiModeAllowed();
  const {
    selectedSources,
    connection,
    existingSummaries,
    parentSummaryId,
    customTitle,
    language = 'zh-TW',
    signal,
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

  const langInstructionByLang: Record<
    AppLanguage,
    { languageRule: string; suggestedTitle: string; sampleText: string; sampleQuote: string; userPrompt: (n: number, payload: string) => string }
  > = {
    en: {
      languageRule: '5. Write clearly in English matching the UI, without altering quotes from the sources.',
      suggestedTitle: 'Concise title for this summary',
      sampleText: 'Statement text',
      sampleQuote: 'Source quote',
      userPrompt: (n, payload) =>
        `Here are the ${n} selected sources for faithful structured synthesis:\n\n${payload}`,
    },
    'zh-TW': {
      languageRule: '5. 全數使用繁體中文（不得使用簡體中文），保留來源原文節錄不改寫。',
      suggestedTitle: '為這份整合摘要取一個簡潔標題',
      sampleText: '條目內容',
      sampleQuote: '來源原文節錄',
      userPrompt: (n, payload) =>
        `以下為本次選取的 ${n} 項來源資料，請進行忠於原文的結構化整理：\n\n${payload}`,
    },
    'zh-CN': {
      languageRule: '5. 全部使用简体中文，并完整保留来源原文引述不改写。',
      suggestedTitle: '为这份整合摘要取一个简洁标题',
      sampleText: '条目内容',
      sampleQuote: '来源原文摘录',
      userPrompt: (n, payload) =>
        `以下为本次选取的 ${n} 项来源资料，请进行忠于原文的结构化整理：\n\n${payload}`,
    },
    ja: {
      languageRule: '5. 出力は自然な日本語で記述し、引用元テキストの抜粋は改変せずそのまま引用してください。',
      suggestedTitle: 'この要約の簡潔なタイトル',
      sampleText: '要約項目の本文',
      sampleQuote: 'ソースからの原文抜粋',
      userPrompt: (n, payload) =>
        `選択された以下の ${n} 件のソースについて、原文に忠実な構造化要約を作成してください：\n\n${payload}`,
    },
    ko: {
      languageRule: '5. 요약은 자연스러운 한국어로 작성하되, 출처 원문 인용구(quote)는 변형하지 말고 그대로 발췌하세요.',
      suggestedTitle: '이 요약의 간결한 제목',
      sampleText: '요약 진술 내용',
      sampleQuote: '출처 원문 발췌',
      userPrompt: (n, payload) =>
        `원문에 충실한 구조화 요약을 위해 선택한 아래 ${n}개의 출처 자료입니다:\n\n${payload}`,
    },
  };

  const lSpec = langInstructionByLang[language] ?? langInstructionByLang['zh-TW'];

  const systemPrompt =
    language === 'en' || language === 'ja' || language === 'ko'
      ? [
          'You are a structured creative synthesis assistant in Messy Inspiration (NOT a story continuation generator).',
          'Synthesise a grounded summary strictly from the provided SOURCE_ID blocks and obey these rules:',
          '1. Never invent missing character backstories, world rules, timelines, or details; never state speculation as established fact.',
          '2. When sources do not contain enough evidence for a detail, explicitly mark epistemicType as "unknown" and note that it is undecided or lacks evidence.',
          '3. Distinguish source facts ("fact"), AI interpretations ("ai_interpretation"), and open gaps ("unknown").',
          '4. Every "fact" statement MUST include at least one genuine citation whose sourceId matches one of the provided sources and whose quote excerpts the source.',
          lSpec.languageRule,
          '6. Output ONLY a single valid JSON object matching this schema:',
          JSON.stringify(
            {
              suggestedTitle: lSpec.suggestedTitle,
              sections: {
                overall_concept: [
                  {
                    text: lSpec.sampleText,
                    epistemicType: 'fact | ai_interpretation | unknown',
                    citations: [{ sourceId: 'provided SOURCE_ID', quote: lSpec.sampleQuote }],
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
          language === 'zh-CN'
            ? '你是 Messy Inspiration 的结构化创作整理分析助手（非故事续写工具）。'
            : '你是 Messy Inspiration 的結構化創作整理分析助手（非故事續寫工具）。',
          language === 'zh-CN'
            ? '请仅根据用户提供的“已选取来源（SOURCE_ID 区块）”整理创作摘要，必须严格遵守以下准则：'
            : '請僅根據使用者提供的「已選取來源（SOURCE_ID 區塊）」整理創作摘要，必須嚴格遵守以下準則：',
          language === 'zh-CN'
            ? '1. 严禁捏造不存在的角色背景、世界观规则、时间线或设定细节；不可把推测当成既定事实。'
            : '1. 嚴禁捏造不存在的角色背景、世界觀規則、時間線或設定細節；不可把推測當成既定事實。',
          language === 'zh-CN'
            ? '2. 若来源资料不足以确定某项细节，必须明确标记 epistemicType 为 "unknown"，并在文字中说明资料不足或尚未确定。'
            : '2. 若來源資料不足以確定某項細節，必須明確標記 epistemicType 為 "unknown"，並在文字中說明資料不足或尚未確定。',
          language === 'zh-CN'
            ? '3. 区分“来源事实（epistemicType: "fact"）”、“AI 推论与解读（epistemicType: "ai_interpretation"）”与“资料不足 / 尚未确定（epistemicType: "unknown"）”。'
            : '3. 區分「來源事實（epistemicType: "fact"）」、「AI 推論與解讀（epistemicType: "ai_interpretation"）」與「資料不足／尚未確定（epistemicType: "unknown"）」。',
          language === 'zh-CN'
            ? '4. 每一条 fact 都必须附上至少一笔来自上方来源的真实 citations（sourceId 必须完全相符，quote 必须为该来源中的相关原句或片段）。禁止伪造 sourceId。'
            : '4. 每一則 fact 條目都必須附上至少一筆來自上方來源的真實 citations（sourceId 必須完全相符，quote 必須為該來源中的相關原句或片段）。禁止偽造 sourceId。',
          lSpec.languageRule,
          language === 'zh-CN'
            ? '6. 必须仅输出单一合法 JSON 对象，不要包含任何额外说明文字。JSON 格式如下：'
            : '6. 必須僅輸出單一合法 JSON 物件，不要包含任何額外說明文字。JSON 格式如下：',
          JSON.stringify(
            {
              suggestedTitle: lSpec.suggestedTitle,
              sections: {
                overall_concept: [
                  {
                    text: lSpec.sampleText,
                    epistemicType: 'fact | ai_interpretation | unknown',
                    citations: [{ sourceId: 'SOURCE_ID', quote: lSpec.sampleQuote }],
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

  const userPrompt = lSpec.userPrompt(snapshots.length, sourcePayloadText);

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
    assertAiModeAllowed();
    response = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        model: connection.modelIdentifier.trim() || 'default',
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
  } catch (err) {
    if (
      signal?.aborted ||
      (err instanceof Error && (err.name === 'AbortError' || err.name === 'AiModeBlockedError'))
    ) {
      throw err;
    }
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
